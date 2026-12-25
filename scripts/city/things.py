"""The painted pages: drawn views of what stands in the streets (`things`) and of what the army left there (`army`), each page one
picture (things_col/_nrm.png + things.json). python things.py [views…] paints all of them, or only the named ones.

A view is registered with `view(name, width, height)` in metres and returns a `Draw`. One with words on it is painted once for each
language (`words=True`; `LANG` says which), and then its page comes out once for each. In the detail picture blue is gloss, and
about .45 means paint, which takes the colour the game gives the thing; rust, dirt, rubber and glass keep their own."""
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

from tex import P, WORK, lin, mix, srgb, step

PPM, SS, PAGE, GAP = 84, 4, 1024, 8
K = PPM * SS
PAINT, GLASS, MATT, CHROME = .45, .96, .06, .84
# Pictures show a car of this grey (linear). The game multiplies the paint by the car's colour over it (material.ts, PAINT_GREY),
# so where paint meets rust or rubber the two are alike in brightness and no pale line appears between them.
USUAL = np.array([.125, .125, .125])


# the picture -----------------------------------------------------------------
class Draw:
    """One view in metres: `left`, `top` are the coordinates of its upper left corner; x runs right, y up."""

    def __init__(s, left, top, w, h, seed):
        s.left, s.up, s.w, s.h = left, top, w, h
        s.px = round(w * PPM), round(h * PPM)
        s.nx, s.ny = s.px[0] * SS, s.px[1] * SS
        p = P(2048, 2048 / K, seed)
        cut = lambda a: np.pad(a, ((0, max(0, s.ny - 2048)), (0, max(0, s.nx - 2048))), 'wrap')[:s.ny, :s.nx]     # (it tiles)
        s.big, s.mid, s.fine = cut(p.fbm(1.4)), cut(p.fbm(.40, 2.0)), cut(p.fbm(.09, 1.7))
        run = p.fbm(.10, 1.6)
        run = nd.gaussian_filter1d(run, .16 * K, axis=0, mode='wrap')
        s.run = cut(np.clip(.5 + (run - run.mean()) / run.std() * .19, 0, 1))
        s.Y, s.X = np.mgrid[0:s.ny, 0:s.nx] / K
        s.X, s.Y = s.X + left, top - s.Y
        s.col = USUAL * (.86 + .22 * (s.big - .5) + .10 * (s.fine - .5))[..., None]
        s.share = np.ones((s.ny, s.nx))          # how much of what shows is paint
        s.gloss = np.full((s.ny, s.nx), MATT)    # of what is not
        s.height = np.zeros((s.ny, s.nx))
        s.worn = np.zeros((s.ny, s.nx))          # where rust likes to start

    def at(s, pts):
        return [((x - s.left) * K, (s.up - y) * K) for x, y in pts]

    def poly(s, pts, r=0.0, grow=0.0):
        """Filled outline as 0..1, corners rounded by about r, grown by `grow` metres."""
        im = Image.new('L', (s.nx, s.ny))
        ImageDraw.Draw(im).polygon(s.at(pts), fill=255)
        a = np.asarray(im, np.float32) / 255
        if r:
            a = step(.42, .58, nd.gaussian_filter(a, r * K * .6))
        if grow:
            d = nd.distance_transform_edt(a < .5) if grow > 0 else -nd.distance_transform_edt(a >= .5)
            a = np.clip(grow * K - d + .5, 0, 1)
        return a

    def rect(s, x0, y0, x1, y1, r=0.0, grow=0.0):
        return s.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r, grow)

    def line(s, pts, w):
        im = Image.new('L', (s.nx, s.ny))
        ImageDraw.Draw(im).line(s.at(pts), fill=255, width=max(1, round(w * K)), joint='curve')
        return np.asarray(im, np.float32) / 255

    def disc(s, x, y, r):
        return np.clip((r - np.hypot(s.X - x, s.Y - y)) * K + .5, 0, 1)

    def put(s, m, colour, gloss=None, raised=0.0):
        s.col = mix(s.col, lin(colour) if isinstance(colour, str) else colour, m)
        if gloss is not None:
            m = np.clip(m, 0, 1)
            bare = (1 - s.share) * (1 - m)
            s.gloss = (s.gloss * bare + gloss * m) / np.maximum(bare + m, 1e-6)
            s.share = s.share * (1 - m)
        s.height = s.height + raised * m

    # what cars are made of
    def seam(s, pts, w=.009, worn=.5):
        m = s.line(pts, w)
        s.put(m * .92, '#0b0a09', MATT, -.005)
        s.worn = np.maximum(s.worn, worn * np.exp(-nd.distance_transform_edt(m < .5) / K / .03))

    def rubber(s, m, raised=.006, tone='#1b1b1b'):
        s.put(m, mix(lin(tone), lin('#3b3935'), step(.45, .8, s.mid) * .6), .14, raised)

    def pane(s, pts, r=.03, seal=.016, wipers=(), heat=False, chrome=False):
        """A window: seal, dusty glass that mirrors a dull sky, cleaner where the wipers went."""
        s.rubber(s.poly(pts, r, seal), .003, '#8d8d8a' if chrome else '#121212')
        m = s.poly(pts, r)
        ys = [y for _, y in pts]
        up = np.clip((s.Y - min(ys)) / (max(ys) - min(ys)), 0, 1)
        c = mix(lin('#090b0d'), lin('#1f272c'), np.clip(up * .8 + (s.big - .5) * .8, 0, 1))
        edge = np.exp(-nd.distance_transform_edt(m > .5) / K / .045)
        dust = np.clip(.14 + .45 * step(.35, .95, s.mid * .4 + s.big * .6) + .55 * edge + .30 * (s.run - .5), 0, 1)
        for x, y, a, b in wipers:
            q = np.hypot(s.X - x, s.Y - y)
            dust *= 1 - .72 * step(a, a + .02, q) * step(b + .012, b - .008, q)
        c = mix(c, lin('#4f4a40'), dust * .62)
        s.put(m, c, GLASS - .62 * dust, -.007)
        if heat:
            for k in range(1, 9):
                y = min(ys) + (max(ys) - min(ys)) * k / 9
                s.put(m * s.line([(-9, y), (9, y)], .004) * .35, '#7d4a2f')

    def lamp(s, x0, y0, x1, y1, tone, ribs=.035, r=.015):
        s.rubber(s.rect(x0, y0, x1, y1, r, .014), .003)
        m = s.rect(x0, y0, x1, y1, r)
        rib = .5 + .5 * np.sin(s.X / ribs * 2 * np.pi)
        s.put(m, mix(lin(tone) * .55, lin(tone), rib * .7 + s.mid * .3), .80, .004)
        s.put(m * step(.45, .85, s.mid) * .55, '#5d5548', .2)

    # what the years did
    def rust(s, much=.5, where=None):
        w = s.worn if where is None else np.maximum(s.worn, where)
        f = s.mid * .55 + s.fine * .45 + w * .30
        cut = .92 - .26 * much
        on = s.share > .5
        m = step(cut, cut + .035, f) * on
        halo = step(cut - .09, cut, f) * on * (1 - m)
        s.put(halo * .55, '#8b6a4c')
        s.put(m, mix(lin('#3b2418'), lin('#80492a'), step(.3, .75, s.fine)), .05, -.0012)
        # it runs down from there
        bleed = nd.uniform_filter1d(m, int(.20 * K), axis=0, origin=-int(.10 * K) + 1) * step(.4, .8, s.run)
        s.put(np.clip(bleed * 1.3, 0, .6) * (1 - m) * on, '#7a4f33')

    def dust(s, m, tone='#6f6554', most=.8):
        # (glass keeps less of it)
        m = np.clip(m, 0, most) * (1 - .62 * (s.gloss > .5) * (1 - s.share))
        s.put(m, mix(lin(tone) * .8, lin(tone) * 1.1, s.fine), .12)

    def leaves(s, n, where, seed):
        r = np.random.default_rng(seed)
        for _ in range(n):
            x, y = where(r)
            a, q = r.uniform(0, 6.3), r.uniform(.022, .042)
            c, d = np.cos(a), np.sin(a)
            pts = [(x + (u * c - v * d) * q, y + (u * d + v * c) * q) for u, v in ((-1, 0), (-.35, .42), (.4, .36), (1, 0), (.35, -.4), (-.4, -.36))]
            s.put(s.poly([(px + .006, py - .006) for px, py in pts]) * .5, '#14110d')
            s.put(s.poly(pts), ['#6b4a26', '#7d5e2f', '#54401f', '#4a3a26'][r.integers(4)], .1, .002)

    def burn(s, up=0.0):
        """A fire went over it: no paint, soot, rust and ash; every seam and hole stays."""
        paint = s.share
        k = np.clip(s.col.mean(-1) / USUAL.mean(), .3, 1.05) * paint + .34 * (1 - paint)
        c = mix(lin('#1e1a17'), lin('#4b2e20'), step(.30, .62, s.mid))
        c = mix(c, lin('#83583e'), step(.50, .80, s.big * .45 + s.fine * .55) * .75)
        c = mix(c, lin('#7d7469'), np.clip(step(.58, .90, s.mid * .45 + s.big * .40 + s.fine * .15) * (.20 + .50 * up), 0, .6))
        soot = step(.40, .72, 1 - s.big * .8 - s.mid * .2) * .75
        s.col = mix(c, lin('#141210'), soot) * k[..., None]
        s.share[:], s.gloss[:] = 0, .04
        s.height += .003 * (s.fine - .5) + .006 * (s.mid - .5)

    def out(s):
        """(colour, detail) at the page's size."""
        h = nd.gaussian_filter(s.height, 1.1)
        dy, dx = np.gradient(h, 1 / K)
        q = 1 / np.sqrt(1 + dx * dx + dy * dy)
        near = sum(np.clip(nd.gaussian_filter(h, m * K) - h, 0, None) * g for m, g in ((.008, 60), (.03, 26)))
        col = s.col * np.exp(-near)[..., None]
        # The game takes the values about PAINT for paint: gloss keeps clear of them.
        gloss = np.where(s.gloss < PAINT, np.minimum(s.gloss, .20), np.maximum(s.gloss, .76))
        a = np.dstack([col, -dx * q * .5 + .5, -dy * q * .5 + .5, s.share * PAINT + (1 - s.share) * gloss])
        return a.reshape(s.px[1], SS, s.px[0], SS, 6).mean((1, 3))


VIEWS = {}
LANGS = ('tr', 'en')
LANG = [LANGS[0]]                     # the language being painted


def view(name, w, h, fine=1.0, page='things', words=False):
    """`fine`: how much of the page's sharpness this view needs."""
    def add(f):
        VIEWS[name] = (w, h, f, fine, page, words)
        return f
    return add


# the page --------------------------------------------------------------------
def layout(page):
    """{name: (x, y, w, h)} in pixels: tallest first, each into the lowest gap it fits in along the skyline."""
    at, sky = {}, [(0, 0, PAGE)]                      # (x, y, width) of what is still open above
    size = {n: (round(w * PPM * k), round(h * PPM * k)) for n, (w, h, _, k, p, _) in VIEWS.items() if p == page}
    for n, (w, h) in sorted(size.items(), key=lambda q: (-q[1][1], -q[1][0], q[0])):
        W, H = w + GAP, h + GAP
        best = None
        for i, (x, _, _) in enumerate(sky):
            if x + W > PAGE:
                break
            y, k, left = 0, i, W
            while left > 0:
                y, left, k = max(y, sky[k][1]), left - sky[k][2], k + 1
            if y + H <= PAGE and (best is None or (y, x) < best):
                best = (y, x)
        assert best, f'the page is full: {n}'
        y, x = best
        at[n] = (x + GAP // 2, y + GAP // 2, w, h)
        cut = []
        for a, b, c in sky:
            if a < x:
                cut.append((a, b, min(c, x - a)))
            if a + c > x + W:
                cut.append((max(a, x + W), b, a + c - max(a, x + W)))
        sky = sorted(cut + [(x, y + H, W)])
    return at


def raw(n, lang):
    return f'{WORK}/raw/v_{n}{"-" + lang if lang else ""}.npy'


def render(job):
    n, lang = job
    LANG[0] = lang or LANGS[0]
    a = VIEWS[n][2]().out().astype(np.float32)
    w, h = layout(VIEWS[n][4])[n][2:]
    if a.shape[:2] != (h, w):
        a = np.dstack([np.asarray(Image.fromarray(a[..., i]).resize((w, h), Image.Resampling.BOX)) for i in range(6)])
    np.save(raw(n, lang), a)
    return n


def compose(page, lang):
    """Lays the views out; each lends its edge to the gap around it."""
    places = layout(page)
    img, who = np.zeros((PAGE, PAGE, 6), np.float32), np.full((PAGE, PAGE), 1e9)
    img[..., :3], img[..., 3:] = lin('#77736b'), (.5, .5, .1)
    yy, xx = np.mgrid[0:PAGE, 0:PAGE]
    for n, (x, y, w, h) in places.items():
        file = raw(n, lang if VIEWS[n][5] else None)
        if not os.path.exists(file):
            continue
        a = np.load(file)
        cx, cy = np.clip(xx, x, x + w - 1), np.clip(yy, y, y + h - 1)
        q = np.maximum(abs(xx - cx), abs(yy - cy))
        m = (q < who) & (q <= 24)
        img[m], who[m] = a[cy - y, cx - x][m], q[m]
    file = f'{WORK}/{page}{"-" + lang if lang else ""}'
    Image.fromarray((srgb(img[..., :3]) * 255 + .5).astype('uint8')).save(f'{file}_col.png')
    Image.fromarray((img[..., 3:].clip(0, 1) * 255 + .5).astype('uint8')).save(f'{file}_nrm.png')
    json.dump({n: dict(x=x, y=y, w=w, h=h, mw=VIEWS[n][0], mh=VIEWS[n][1]) for n, (x, y, w, h) in places.items()}, open(f'{WORK}/{page}.json', 'w'), indent=1)


def main(names):
    os.makedirs(f'{WORK}/raw', exist_ok=True)
    names = names or list(VIEWS)
    with Pool(3) as pool:
        for n in pool.imap_unordered(render, [(n, lang) for n in names for lang in (LANGS if VIEWS[n][5] else (None,))]):
            print(n, end=' ', flush=True)
    print()
    for page in sorted({VIEWS[n][4] for n in names}):
        spoken = any(v[5] for v in VIEWS.values() if v[4] == page)
        for lang in LANGS if spoken else (None,):
            compose(page, lang)


if __name__ == '__main__':
    import things                   # (the one the views register with: this file runs as __main__)
    import army_views               # noqa: F401
    import hangar_views             # noqa: F401
    import street                   # noqa: F401
    import vehicles                 # noqa: F401
    things.main(sys.argv[1:])
