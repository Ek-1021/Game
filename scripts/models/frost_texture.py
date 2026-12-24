"""Paints the ice that creeps in from the screen's edges while a freeze lasts -> src/assets/models/frost.webp.

A strip that repeats along x; its first row lies on the screen's edge. Window frost: ferns of ice that start on the
edge, bend as they grow and throw out leaves at sixty degrees, with smaller barbs on those. They grow all at once and
each tip stops where it meets ice that is already there, so they fill the glass without lying over one another.
Red: when the ice gets to this point (0 first, 255 last). Green: how much of it there is. Blue: its relief, lit from
one side, so that it looks grown and not painted. Usage: frost_texture.py <out.webp> [preview.png]"""
import heapq
import math
import sys
import numpy as np
from PIL import Image, ImageDraw

W, H, K = 1024, 448, 3   # the strip, and how much larger it is drawn before it is scaled down
rnd = np.random.default_rng(47)
#        step, speed, first width, distance between its leaves, how wide it keeps clear of others
LEVELS = ((3.2, 1.0, 5.4, 12.5, 2), (2.6, .62, 2.9, 5.2, 1), (2.2, .42, 1.8, 0, 0))
taken = np.zeros((H, W), np.int32)
segs = []   # (when, x0, y0, x1, y1, width, strength), in strip pixels
heap = []
arms = 0


def sprout(t, x, y, a, length, bend, level, strength, root):
    """Queues a new arm of ice: it starts at (x, y) at time `t`, heading `a`. Arms of one fern share a `root` near their start."""
    global arms
    arms += 1
    heapq.heappush(heap, (t, arms, dict(id=arms, x=x, y=y, a=a, left=length, all=length, bend=bend, level=level, s=strength, root=root, leaf=LEVELS[level][3] * .5, side=1)))


for count, lo, hi, late in ((9, .55, .98, 0), (15, .22, .52, 8), (34, .06, .20, 14)):
    for k in range(count):
        lean = rnd.normal(0, .38)
        sprout(late * rnd.random(), W * (k + rnd.uniform(-.36, .36)) / count, 0, lean, H * rnd.uniform(lo, hi), -lean * rnd.uniform(.001, .006) + rnd.normal(0, .0022), 0, 1., 0)
while heap:
    t, _, q = heapq.heappop(heap)
    step, speed, w0, gap, clear = LEVELS[q['level']]
    u = 1 - q['left'] / q['all']
    q['a'] += q['bend'] * step + rnd.normal(0, .014)
    nx, ny = q['x'] + math.sin(q['a']) * step, q['y'] + math.cos(q['a']) * step
    if ny < -2 or ny >= H - 1:
        continue
    # Ice in the way, other than the arm it has just left: it ends here.
    ahead = taken[int(max(0, q['y'] + math.cos(q['a']) * step * 1.9)) % H, int(q['x'] + math.sin(q['a']) * step * 1.9) % W]
    grown = q['all'] - q['left']
    if ahead not in (0, q['id']) and not (ahead == q['root'] and grown < 9):
        continue
    segs.append((t, q['x'], q['y'], nx, ny, w0 * (1 - .72 * u), q['s'] * (1 - .3 * u)))
    cy, cx = int(max(0, ny)), int(nx) % W
    for dy in range(-clear, clear + 1):
        for dx in range(-clear, clear + 1):
            if 0 <= cy + dy < H and taken[cy + dy, (cx + dx) % W] == 0:
                taken[cy + dy, (cx + dx) % W] = q['id']
    q['x'], q['y'], q['left'] = nx, ny, q['left'] - step
    q['leaf'] -= step
    if gap and q['leaf'] <= 0:
        q['leaf'] += gap * rnd.uniform(.85, 1.2)
        # Leaves are longest a third of the way up and shorten to the tip, so each fern ends in a point.
        reach = q['all'] * (.46 if q['level'] == 0 else .36) * math.sin(math.pi * min(1, (u * .92 + .08) ** .6)) * rnd.uniform(.7, 1.1)
        for side in (-1, 1):
            if reach > 6:
                sprout(t + rnd.uniform(1, 5), nx, ny, q['a'] + side * (math.pi / 3 + rnd.normal(0, .04)), reach, -side * .0022, q['level'] + 1, q['s'] * .9, q['id'])
    if q['left'] > 0:
        arms += 1
        heapq.heappush(heap, (t + step / speed, arms, q))

last = max(s[0] for s in segs)
when = Image.new('F', (W * K, H * K), 1e9)
ice = Image.new('F', (W * K, H * K), 0)
dw, di = ImageDraw.Draw(when), ImageDraw.Draw(ice)
# Latest first, so that what grew first lies on top.
for t, x0, y0, x1, y1, w, s in sorted(segs, key=lambda q: -q[0]):
    for ox in (-W, 0, W):
        a, b = (x0 + ox) * K, (x1 + ox) * K
        if max(a, b) < -20 or min(a, b) > W * K + 20:
            continue
        dw.line((a, y0 * K, b, y1 * K), fill=float(t), width=max(1, round((w + 5) * K * .5)))
        di.line((a, y0 * K, b, y1 * K), fill=float(s), width=max(1, round(w * K * .5)))
small = lambda im, f: np.asarray(im.resize((W, H), f), np.float32)
ice = small(ice, Image.BOX)
when_a = small(when, Image.NEAREST).copy()


def tiled_noise(cells, seed, octaves=4):
    """Smooth noise 0..1 that repeats along x."""
    r = np.random.default_rng(seed)
    out = np.zeros((H, W), np.float32)
    amp, tot = 1., 0.
    for o in range(octaves):
        n = cells * 2 ** o
        g = r.random((max(2, n // 2) + 1, n), np.float32)
        g = np.concatenate([g, g[:, :1]], 1)
        im = Image.fromarray(g, 'F').resize((W + W // n, H), Image.BICUBIC)
        out += amp * np.asarray(im, np.float32)[:, :W]
        tot += amp
        amp *= .55
    return np.clip(out / tot, 0, 1)


# Between the ferns, a glaze that breaks up toward the picture: plates of thin ice with bright seams.
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
pts = np.stack([rnd.uniform(0, W, 520), rnd.uniform(-10, H, 520)], 1)
near = np.full((2, H, W), 1e9, np.float32)
for ox in (-W, 0, W):
    for px, py in pts:
        if px + ox < -70 or px + ox > W + 70:
            continue
        x0, x1 = int(max(0, px + ox - 80)), int(min(W, px + ox + 80))
        y0, y1 = int(max(0, py - 80)), int(min(H, py + 80))
        if x0 >= x1 or y0 >= y1:
            continue
        d = np.hypot(xx[y0:y1, x0:x1] - px - ox, yy[y0:y1, x0:x1] - py)
        a, b = near[0, y0:y1, x0:x1], near[1, y0:y1, x0:x1]
        b[:] = np.where(d < a, a, np.minimum(b, d))
        a[:] = np.minimum(a, d)
seam = np.clip(1 - (near[1] - near[0]) / 2.6, 0, 1)
rough = tiled_noise(16, 5)
deep = yy / H
glaze = np.clip(1.02 - deep * 1.85 + (rough - .5) * .9, 0, 1) ** 1.25
thin = glaze * (.24 + .22 * tiled_noise(64, 9, 3) + .26 * seam)


def blur(a, kernel):
    """Smooths across x (which wraps) and y (which does not)."""
    n = len(kernel) // 2
    a = sum(k * np.roll(a, i - n, 1) for i, k in enumerate(kernel))
    p = np.pad(a, ((n, n), (0, 0)), 'edge')
    return sum(k * p[i:i + H] for i, k in enumerate(kernel))


# A fern is a leaf of thin ice with its veins standing out, not a drawing in lines.
bell = np.exp(-np.linspace(-2, 2, 17) ** 2)
leaf = np.clip(blur(ice, tuple(bell / bell.sum())) * 1.5, 0, 1)
total = np.clip(np.maximum(np.maximum(ice * 1.05, leaf * .62), thin) + ice * thin * .3, 0, 1)

# When the glaze comes: with the ferns nearest to it.
t_edge = deep * last * .86 + (rough - .5) * last * .22
arrival = np.where(when_a < 1e8, np.minimum(when_a, last), np.clip(t_edge, 0, last)) / last
soft = blur(arrival, (1 / 3, 1 / 3, 1 / 3))

# Relief: the ice's own height, lit from the upper left.
h = blur(total, (.06, .24, .4, .24, .06))
gx = np.roll(h, -1, 1) - np.roll(h, 1, 1)
gy = np.gradient(h, axis=0) * 2
relief = np.clip(.5 + (gx * .55 + gy * .8) * 1.25, 0, 1)

out = np.stack([np.clip(soft, 0, 1), total, relief], -1)
Image.fromarray((out * 255 + .5).astype(np.uint8)).save(sys.argv[1], quality=76, method=6)
print('segments', len(segs), 'covered', round(float((total > .3).mean()), 3))
if len(sys.argv) > 2:
    a = np.clip(total, 0, 1)[..., None] * .85
    col = np.array([.62, .72, .82]) + (np.array([.97, .985, 1.]) - np.array([.62, .72, .82])) * np.clip(relief * 1.3 - .2, 0, 1)[..., None]
    back = np.full((H, W, 3), (.10, .11, .13))
    Image.fromarray((np.clip(back * (1 - a) + col * a, 0, 1) * 255).astype(np.uint8)).save(sys.argv[2])
