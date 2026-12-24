"""Paints the page of everything that grows: sprays of leaves, needles, twigs, weeds, and bark. python leaves.py

The page is 4 m wide and does not repeat. Blue of the detail picture says where there is a leaf (above .5) and where one looks
through. Leaves are drawn a little larger than life: from the game's camera a real one would be a pixel."""
import json
import math
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from tex import WORK, lin, srgb, step

SIZE, PAGE, FINE = 4.0, 1024, 2                 # metres, pixels, how much larger it is painted
PPM = PAGE * FINE / SIZE
# name: (x, y, w, h) on the page (m)
VIEWS = {
    'broad_1': (0, 0, 1, 1), 'broad_2': (1, 0, 1, 1), 'lobed': (2, 0, 1, 1), 'dry': (3, 0, 1, 1),
    'fir_1': (0, 1, 1.3, .95), 'fir_2': (1.3, 1, 1.3, .95),
    'bush_1': (0, 2, .95, .95), 'bush_2': (.95, 2, .95, .95), 'weeds': (1.95, 2.1, 1.0, .9), 'straw': (2.97, 2.1, 1.0, .9),
    'bark': (0, 3.03, 2.5, .95), 'dead': (2.55, 3.03, 1.43, .95),
}


class Spray:
    """A piece of the page being painted: colour, slope, and what is covered."""

    def __init__(s, name, seed):
        s.w, s.h = VIEWS[name][2:]
        s.r = np.random.default_rng(seed)
        W, H = round(s.w * PPM), round(s.h * PPM)
        s.col, s.nrm, s.a = np.zeros((H, W, 3)), np.zeros((H, W, 2)), np.zeros((H, W))
        s.y, s.x = np.mgrid[0:H, 0:W] / PPM

    def window(s, x, y, q):
        j0, j1 = max(0, int((y - q) * PPM)), min(s.a.shape[0], int((y + q) * PPM) + 2)
        i0, i1 = max(0, int((x - q) * PPM)), min(s.a.shape[1], int((x + q) * PPM) + 2)
        return slice(j0, j1), slice(i0, i1)

    def leaf(s, x, y, ang, L, W, colour, shape='broad', lit=1.0, tilt=.32, holes=0.0, curl=0.0):
        """One leaf that starts at (x, y) and points along `ang`; its shadow falls on what is already there."""
        cx, cy = x + math.cos(ang) * L / 2, y + math.sin(ang) * L / 2
        w = s.window(cx, cy, L * .85)
        X, Y = s.x[w] - x, s.y[w] - y
        if X.size == 0:
            return
        c, q = math.cos(ang), math.sin(ang)
        u, v = (X * c + Y * q) / L, (-X * q + Y * c) / L          # along, across
        v = v + curl * (u - .5) ** 2
        t = np.clip(u, 0, 1)
        if shape == 'broad':                                      # a heart drawn out to a tip
            edge = W * np.sin(np.pi * t ** .62) ** .8 * (1 - .28 * t) + .012 * np.sin(t * 40) * (t > .15)
            d = edge - abs(v)
        elif shape == 'oval':
            d = W * np.sin(np.pi * t ** .85) ** .75 - abs(v)
        else:                                                     # five lobes, like a plane tree's
            a, r = np.arctan2(v, u - .30), np.hypot(u - .30, v)
            lobes = .27 + .24 * np.abs(np.cos(a * 1.5)) ** 1.3 * (abs(a) < 2.35) + .05 * np.cos(a * 9)
            d = (lobes - r) * W * 1.9
        inside = step(-.012, .012, d) * (u > -.02) * (u < 1.02)
        if holes:
            for _ in range(s.r.poisson(holes * 5)):              # eaten: bites from the edge, a hole or two
                hu, hv, hr = s.r.uniform(.2, .95), s.r.normal(0, W * .7), s.r.uniform(.03, .10)
                inside = inside * step(hr - .012, hr + .012, np.hypot(u - hu, v - hv))
        shadow = nd.gaussian_filter(np.roll(inside, (3, 2), (0, 1)), 3)
        s.col[w] *= (1 - .42 * shadow)[..., None]
        rib = np.exp(-(v / .018) ** 2) * (t < .95)
        veins = .5 + .5 * np.cos((u * 1.0 - abs(v) * .9) * 46)
        k = lit * (1 + .20 * np.sign(v) * .5 + .10 * (veins - .5) + .30 * rib - .22 * step(.75, 1.0, 1 - np.clip(d / .10, 0, 1)))
        colour = np.asarray(colour) * k[..., None]
        m = inside[..., None]
        s.col[w] = s.col[w] * (1 - m) + colour * m
        tx, ty = s.r.normal(0, tilt, 2)
        fold = np.tanh(v / .05) * .32
        n = np.stack([tx - q * fold + c * (t - .5) * .5, ty + c * fold + q * (t - .5) * .5], -1)
        s.nrm[w] = s.nrm[w] * (1 - m) + n * m
        s.a[w] = np.maximum(s.a[w], inside)

    def stroke(s, lines, width, colour, lit=1.0, round_=.5):
        """Twigs, needles, blades: polylines in metres, drawn in one colour. `width` in metres, or one per line."""
        k = 2
        H, W = s.a.shape
        im = Image.new('L', (W * k, H * k))
        d = ImageDraw.Draw(im)
        for i, L in enumerate(lines):
            w = width[i] if isinstance(width, (list, np.ndarray)) else width
            p = [(x * PPM * k, y * PPM * k) for x, y in L]
            d.line(p, fill=255, width=max(1, round(w * PPM * k)), joint='curve')
        m = np.asarray(im.resize((W, H), Image.Resampling.BOX), float) / 255
        s.col *= (1 - .3 * nd.gaussian_filter(np.roll(m, (3, 2), (0, 1)), 2.5))[..., None]
        soft = nd.gaussian_filter(m, 1.2)
        g = np.stack([-nd.sobel(soft, 1), -nd.sobel(soft, 0)], -1) * round_
        s.col = s.col * (1 - m[..., None]) + np.asarray(colour) * lit * m[..., None]
        s.nrm = s.nrm * (1 - m[..., None]) + np.clip(g, -.8, .8) * m[..., None]
        s.a = np.maximum(s.a, m)

    def out(s):
        """Colour runs on under what is cut away, or small sizes of the picture would have dark rims."""
        k = s.a[..., None] ** 2
        fill, q = np.zeros_like(s.col), np.zeros_like(k)
        for sig in (3, 9, 27, 80):
            c = nd.gaussian_filter(s.col * k, (sig, sig, 0))
            b = nd.gaussian_filter(k, (sig, sig, 0))
            now = c / np.maximum(b, 1e-6)
            w = np.clip(b * 6, 0, 1) * (1 - q)
            fill, q = fill + now * w, q + w
        fill = fill / np.maximum(q, 1e-6)
        col = s.col * s.a[..., None] + fill * (1 - s.a[..., None])
        col = col * .80 + (col.mean(-1, keepdims=True) * lin('#8d8672') / lin('#8d8672').mean()) * .20      # years of dust
        return np.dstack([col, .5 + .5 * np.clip(s.nrm, -.95, .95), s.a])


def tone(r, a, b, spread=.16):
    """A colour somewhere between two, lighter or darker."""
    k = r.random()
    return (lin(a) * (1 - k) + lin(b) * k) * r.uniform(1 - spread, 1 + spread)


def broad(seed, shape='broad', n=120, L=(.125, .185), W=.36, a='#4c5a2c', b='#6b7038', turned=.10, reach=.44, wood='#4a4034'):
    """A spray seen from outside the crown: twigs from the middle, leaves in layers, the lower ones in shade."""
    s = Spray('broad_1', seed)
    r = s.r
    twigs = []
    for i in range(9):
        t = i / 9 * 2 * math.pi + r.uniform(-.3, .3)
        q = r.uniform(.30, .43)
        twigs.append([(.5, .5), (.5 + math.cos(t) * q * .5 + r.uniform(-.03, .03), .5 + math.sin(t) * q * .5 + r.uniform(-.03, .03)), (.5 + math.cos(t) * q, .5 + math.sin(t) * q)])
    s.stroke(twigs, .008, lin(wood))
    edge = [r.uniform(.72, 1.0) for _ in range(11)]
    for i in range(n):
        k = i / n
        t = r.uniform(0, 2 * math.pi)
        far = np.interp(t / (2 * math.pi) * 11, range(12), edge + edge[:1])
        q = reach * far * math.sqrt(r.random()) * (1 - .18 * k)
        x, y = .5 + math.cos(t) * q, .5 + math.sin(t) * q
        size = r.uniform(*L)
        out = t + r.normal(0, .75)
        x, y = x - math.cos(out) * size * .5, y - math.sin(out) * size * .5
        x, y = min(max(x, .03), .97), min(max(y, .03), .97)
        end = (x + math.cos(out) * size, y + math.sin(out) * size)
        if not (.012 < end[0] < .988 and .012 < end[1] < .988):
            continue
        c = tone(r, '#8a7434', '#7d5a30') if r.random() < turned else tone(r, a, b)
        s.leaf(x, y, out, size, W * r.uniform(.85, 1.1), c, shape, .50 + .55 * k, holes=.25 if r.random() < .15 else 0, curl=r.normal(0, .25))
    return s.out()


def fallen(seed):
    """Loose leaves on the ground, blown together a little."""
    s = Spray('dry', seed)
    r = s.r
    for i in range(34):
        t, q = r.uniform(0, 2 * math.pi), .40 * math.sqrt(r.random()) * (.55 + .45 * abs(math.sin(i * 1.7)))
        a = r.uniform(0, 2 * math.pi)
        x, y = .5 + math.cos(t) * q - math.cos(a) * .05, .5 + math.sin(t) * q - math.sin(a) * .05
        c = tone(r, '#6d4f2d', '#8f6f3c') if r.random() < .75 else tone(r, '#5b3f28', '#77603a')
        s.leaf(x, y, a, r.uniform(.075, .125), .34 * r.uniform(.8, 1.1), c, 'broad' if r.random() < .6 else 'lobed', r.uniform(.7, 1.05), holes=.3 if r.random() < .3 else 0, curl=r.normal(0, .5))
    return s.out()


def bush(seed, a, b, turned):
    s = Spray('bush_1', seed)
    r = s.r
    m = .475
    s.stroke([[(m, m), (m + math.cos(t) * .38, m + math.sin(t) * .38)] for t in r.uniform(0, 6.28, 16)], .007, lin('#4d4236'))
    for i in range(230):
        k = i / 230
        t, q = r.uniform(0, 6.283), .42 * math.sqrt(r.random()) * (1 - .1 * k)
        q *= .86 + .14 * math.sin(t * 5 + seed)
        size, out = r.uniform(.065, .105), t + r.normal(0, .9)
        x, y = m + math.cos(t) * q, m + math.sin(t) * q
        if not (.10 < x < .85 and .10 < y < .85):
            continue
        s.leaf(x, y, out, size, .30, tone(r, '#8f7a3c', '#74552f') if r.random() < turned else tone(r, a, b), 'oval', .48 + .58 * k, tilt=.4)
    return s.out()


def fir(seed):
    """A cedar's bough: grows from the left edge's middle to the right, side shoots thick with needles."""
    s = Spray('fir_1', seed)
    r = s.r
    y0 = s.h / 2
    stem = lambda t: (.02 + t * 1.20, y0 + .05 * math.sin(t * 3 + seed))
    s.stroke([[stem(t) for t in np.linspace(0, 1, 9)]], .016, lin('#4b3f33'))
    shoots = []
    # Few and far apart: from the play camera a finer branch is one flat leaf.
    for i in range(17):
        t = .05 + .90 * (i + r.uniform(-.25, .25)) / 17
        side = 1 if i % 2 else -1
        n = .43 * math.sin(math.pi * min(1, .24 + t * .78)) ** .8 * r.uniform(.62, 1.05)
        shoots.append((t, side, n))
    shoots.append((.95, 0, .16))
    r.shuffle(shoots)
    for j, (t, side, n) in enumerate(shoots):
        x, y = stem(t)
        ang = side * r.uniform(.62, 1.05)
        m = max(3, int(n / .012))
        needles, wood = [], []
        px, py = x, y
        pts = [(px, py)]
        for i in range(m):
            ang *= .988
            px, py = px + math.cos(ang) * n / m, py + math.sin(ang) * n / m
            pts.append((px, py))
            for q in (-1, 1, r.choice([-1, 1])):
                a = ang + q * r.uniform(.45, 1.0)
                l = r.uniform(.040, .066) * (1 - .45 * i / m)
                needles.append([(px, py), (px + math.cos(a) * l, py + math.sin(a) * l)])
        k = j / len(shoots)
        half = len(needles) // 2
        s.stroke(needles[:half], .0062, tone(r, '#2f3f2c', '#3b4a33'), .60 + .35 * k)
        s.stroke([pts], .006, lin('#574838'), .9)
        s.stroke(needles[half:], .0058, tone(r, '#46573a', '#566443'), .75 + .40 * k)
    return s.out()


def weeds(seed, a, b, n=70, name='weeds'):
    """A tuft: grows up from the middle of the lower edge."""
    s = Spray(name, seed)
    r = s.r
    for i in range(n):
        x0 = .5 + r.normal(0, .10)
        lean, tall = r.normal(0, .34), r.uniform(.38, .84)
        p = [(x0 + lean * tall * t ** 1.7, s.h - .005 - tall * (t - .12 * abs(lean) * t * t)) for t in np.linspace(0, 1, 9)]
        c = tone(r, a, b, .25)
        for q, w in enumerate((.013, .010, .006)):                  # thinner towards its tip
            s.stroke([p[q * 3 if q else 0:q * 3 + 4 if q < 2 else 9]], w, c, .55 + .5 * i / n)
    return s.out()


def bark(seed, name, ridge, furrow, moss, cracks):
    """Runs along x: up the trunk. Across it meets itself."""
    x0, y0, w, h = VIEWS[name]
    W, H = round(w * PPM), round(h * PPM)
    r = np.random.default_rng(seed)
    def noise(lx, ly):
        """Smooth noise with features lx along and ly across (m), that closes across."""
        a = nd.gaussian_filter(r.standard_normal((H, W)), (ly * PPM, lx * PPM), mode=('wrap', 'nearest'))
        return (a - a.mean()) / a.std()
    n = noise(.06, .0085) + .5 * noise(.03, .0045) + .35 * noise(.16, .03)
    plates = step(-.5, .55, n) if cracks == 'plates' else step(-1.3, .9, n)
    if cracks == 'plates':                                         # the ridges are broken across too
        plates = plates * (1 - .75 * step(1.0, 1.6, noise(.006, .022)))
    height = plates * .012 + noise(.008, .003) * .0008 + noise(.05, .02) * .0012
    gx, gy = np.gradient(height * PPM, axis=1), (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * PPM / 2
    q = 1 / np.sqrt(1 + gx * gx + gy * gy)
    col = lin(furrow) * (1 - plates[..., None]) + lin(ridge) * plates[..., None]
    col = col * (1 + .12 * noise(.02, .006) + .10 * noise(.3, .12)).clip(.5, 1.6)[..., None]
    m = step(.7, 1.9, noise(.12, .07)) * moss
    col = col * (1 - m[..., None]) + lin('#5c5f42') * (.6 + .5 * plates[..., None]) * m[..., None]
    return np.dstack([col, .5 - .5 * gx * q, .5 - .5 * gy * q, np.ones((H, W))])


PAINT = {
    'broad_1': lambda: broad(3), 'broad_2': lambda: broad(8, a='#475229', b='#5f6533', turned=.16),
    'lobed': lambda: broad(12, 'lobed', 74, (.17, .25), .40, '#5a5f2f', '#7a7338', .22), 'dry': lambda: fallen(21),
    'fir_1': lambda: fir(1), 'fir_2': lambda: fir(4),
    'bush_1': lambda: bush(2, '#48542e', '#606a3b', .06), 'bush_2': lambda: bush(9, '#6b6335', '#85743f', .4),
    'weeds': lambda: weeds(6, '#5a6034', '#7a7644'), 'straw': lambda: weeds(7, '#8f7f56', '#a8976b', 60, 'straw'),
    'bark': lambda: bark(3, 'bark', '#6d6458', '#2f2923', .5, 'plates'), 'dead': lambda: bark(4, 'dead', '#8d8578', '#554c42', .12, 'strips'),
}


def paint(n):
    a = PAINT[n]().astype(np.float32)
    H, W = a.shape[0] // FINE, a.shape[1] // FINE
    k = a[..., 5:6]                                                 # colour and slope by what is there, or edges go dark
    keep = np.concatenate([a[..., :5], np.ones_like(k)], -1)[:H * FINE, :W * FINE].reshape(H, FINE, W, FINE, 6).mean((1, 3))
    keep[..., 5] = k[:H * FINE, :W * FINE, 0].reshape(H, FINE, W, FINE).mean((1, 3))
    np.save(f'{WORK}/raw/leaf_{n}.npy', keep)
    return n


def main(names):
    from multiprocessing import Pool
    import os
    os.makedirs(f'{WORK}/raw', exist_ok=True)
    with Pool(4) as pool:
        for n in pool.imap_unordered(paint, names or sorted(PAINT, key=lambda n: -n.startswith(('fir', 'weeds', 'straw')))):
            print(n, end=' ', flush=True)
    print()
    page = np.zeros((PAGE, PAGE, 6), np.float32)
    page[..., :3], page[..., 3:5] = lin('#5a5a38'), .5
    for n, (x, y, w, h) in VIEWS.items():
        f = f'{WORK}/raw/leaf_{n}.npy'
        if os.path.exists(f):
            a = np.load(f)
            i, j = round(x * PAGE / SIZE), round(y * PAGE / SIZE)
            a = a[:PAGE - j, :PAGE - i]
            page[j:j + a.shape[0], i:i + a.shape[1]] = a
    Image.fromarray((srgb(page[..., :3]) * 255 + .5).astype('uint8')).save(f'{WORK}/leaves_col.png')
    Image.fromarray((page[..., 3:].clip(0, 1) * 255 + .5).astype('uint8')).save(f'{WORK}/leaves_nrm.png')
    json.dump({n: dict(x=v[0], y=v[1], w=v[2], h=v[3]) for n, v in VIEWS.items()}, open(f'{WORK}/leaves.json', 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])
