"""Cuts Eren's sheet of achievement badges into the game's files.

Reads   scripts/badges/sheet.jpg    fifty badges, eight in a row, in the order of
                                    src/achievements/definitions.ts, each over its id
        scripts/badges/lock.png     the lock and the question mark of the plates
        scripts/badges/question.png that stand in for a badge not earned yet
Writes  src/assets/badges/<id>.webp         the badge on a clear ground
        src/assets/badges/<id>-locked.webp  the same outline as a dull plate, with a
                                            lock over it: the picture stays hidden

Run:  python3 scripts/badges/cut_badges.py   (needs numpy, scipy and Pillow)
"""
import re
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / "src" / "assets" / "badges"
SIZE = 192
COLUMNS = 8
#: How far a pixel must be from the sheet's ground to belong to a badge, and the least a badge covers (px).
APART = 18
LEAST = 8000
#: The plate's rim (px), its metal (tint over the badge's own light and shade) and its field.
RIM = 13
METAL = np.array([0.50, 0.54, 0.62])
FIELD = np.array([39, 44, 54])
#: Badges whose picture reaches over the rim: their plates borrow the outline of one that keeps inside.
PLAIN_OUTLINE = {
    **dict.fromkeys(("winNight", "longWalk", "crates", "round", "gunRace", "powderKeg"), "magnet"),
    **dict.fromkeys(("rush", "soClose"), "crateGun"),
}


def ids_and_secrets() -> tuple[list[str], set[str]]:
    text = (ROOT / "src" / "achievements" / "definitions.ts").read_text()
    defs = text[text.index("const DEFS = [") : text.index("] as const satisfies")]
    ids = re.findall(r"\bid: '(\w+)'", defs)
    return ids, {re.search(r"id: '(\w+)'", line)[1] for line in defs.splitlines() if "hidden: true" in line}


def cut(sheet: np.ndarray) -> list[tuple[np.ndarray, np.ndarray]]:
    """Every badge as (colours, alpha) on a SIZE square, in reading order."""
    ground = np.median(sheet[:15].reshape(-1, 3), 0)
    apart = nd.binary_opening(np.abs(sheet - ground).max(2) > APART, iterations=2)
    labels, _ = nd.label(apart)
    # A badge at the sheet's edge has less ground around it than its square asks for.
    whole = np.pad(sheet, ((SIZE, SIZE), (SIZE, SIZE), (0, 0)), mode="edge")
    found = []
    for i, where in enumerate(nd.find_objects(labels), start=1):
        own = labels[where] == i
        if own.sum() < LEAST:
            continue
        # A dark field can touch the ground through a gap in the rim: closed before its holes are filled.
        own = nd.binary_fill_holes(nd.binary_closing(np.pad(own, 8), iterations=5))
        own = nd.binary_erosion(own, iterations=1)[8:-8, 8:-8]
        y, x = where[0].start, where[1].start
        h, w = own.shape
        if max(h, w) > SIZE - 2:
            y, x, own = y + max(0, h - SIZE + 2) // 2, x + max(0, w - SIZE + 2) // 2, own[: SIZE - 2, : SIZE - 2]
            h, w = own.shape
        top, left = (SIZE - h) // 2, (SIZE - w) // 2
        alpha = np.zeros((SIZE, SIZE))
        alpha[top : top + h, left : left + w] = own
        colour = whole[y - top + SIZE : y - top + 2 * SIZE, x - left + SIZE : x - left + 2 * SIZE]
        found.append((y + h / 2, x + w / 2, colour, nd.gaussian_filter(alpha, 0.7)))
    found.sort(key=lambda f: f[0])
    rows = [sorted(found[i : i + COLUMNS], key=lambda f: f[1]) for i in range(0, len(found), COLUMNS)]
    return [(c, a) for row in rows for _, _, c, a in row]


def plate(colour: np.ndarray, alpha: np.ndarray, mark: Image.Image) -> np.ndarray:
    """The badge's outline as a dull plate with `mark` on it."""
    depth = nd.distance_transform_edt(alpha > 0.5)
    light = nd.gaussian_filter(colour.mean(2), 0.6)[..., None]
    # Coloured metals and grey ones end up alike.
    light = light / max(1.0, float(np.median(light[(depth > 3) & (depth < RIM - 3)]))) * 128
    rim = np.clip(light, 40, 190) * METAL
    inner = np.clip((depth - RIM) / 9, 0, 1)[..., None]
    down = np.linspace(1.12, 0.88, SIZE)[:, None, None]
    field = FIELD * down * (0.62 + 0.38 * inner)
    into = np.clip(depth - RIM + 0.5, 0, 1)[..., None]
    out = rim * (1 - into) + field * into
    k = np.asarray(mark.resize((SIZE, SIZE), Image.LANCZOS)).astype(float)
    a = k[..., 3:] / 255
    shade = nd.shift(nd.gaussian_filter(a[..., 0], 2.2), (2.5, 0.6))[..., None] * 0.55
    out = out * (1 - shade)
    return out * (1 - a) + k[..., :3] * 0.92 * a


def save(name: str, colour: np.ndarray, alpha: np.ndarray, quality: int) -> int:
    rgba = np.dstack([np.clip(colour, 0, 255), np.clip(alpha, 0, 1) * 255]).round().astype(np.uint8)
    path = OUT / f"{name}.webp"
    Image.fromarray(rgba, "RGBA").save(path, quality=quality, method=6)
    return path.stat().st_size


def main() -> None:
    ids, secret = ids_and_secrets()
    sheet = np.asarray(Image.open(HERE / "sheet.jpg").convert("RGB")).astype(float)
    badges = cut(sheet)
    if len(badges) != len(ids):
        raise SystemExit(f"cut_badges: {len(badges)} badges on the sheet, {len(ids)} achievements")
    marks = {k: Image.open(HERE / f"{k}.png").convert("RGBA") for k in ("lock", "question")}
    by_id = dict(zip(ids, badges))
    OUT.mkdir(parents=True, exist_ok=True)
    total = [0, 0]
    for name, (colour, alpha) in by_id.items():
        total[0] += save(name, colour, alpha, 86)
        c, a = by_id[PLAIN_OUTLINE.get(name, name)]
        total[1] += save(f"{name}-locked", plate(c, a, marks["question" if name in secret else "lock"]), a, 78)
    print(f"{len(ids)} badges, {total[0] // 1024} KB, and their plates, {total[1] // 1024} KB")


if __name__ == "__main__":
    main()
