"""The city's surfaces: python surfaces.py [names…] paints them, each seamless. See README.md."""
import sys
import numpy as np
from scipy import ndimage as nd
from PIL import Image, ImageDraw
from tex import P, lin, mix, step, save

N = 2048
SURFACES = {}


def surface(f):
    SURFACES[f.__name__] = f
    return f


# Helpers -------------------------------------------------------------------
def aim(c, ao, want):
    """Brings the mean colour, dirt in the hollows included, to `want`."""
    return c * (lin(want) / (c * (1 - ao)[..., None]).mean((0, 1)))


def seams(p, i):
    """Distance (m) to the nearest border between cells of the index picture `i`."""
    return p.far((i != np.roll(i, 1, 0)) | (i != np.roll(i, 1, 1)))


def plates(p, spacing, sway=.35):
    """Index picture of angular plates, as a brittle sheet breaks: straight borders, a little bent. Returns (index, count)."""
    _, _, i, n = p.cells(spacing, 1)
    q = spacing * sway
    dy, dx = (((p.fbm(spacing, 2.6, low=spacing * .10) - .5) * q * p.ppm).round().astype(int) for _ in 'yx')
    y, x = np.mgrid[0:p.n, 0:p.n]
    return i[(y + dy) % p.n, (x + dx) % p.n], n


def snapped(field, i, home):
    """`field` averaged over each cell of `i` (cells cut at the borders of `home`), so that its zero line turns in sharp corners."""
    lab = i.astype(np.int64) * (home.max() + 1) + home
    size = np.bincount(lab.ravel())
    return (np.bincount(lab.ravel(), field.ravel()) / np.maximum(size, 1))[lab]


def break_line(p, a, b, rough):
    """The way a fracture runs from a to b: straight bits with sharp turns at every scale."""
    pts = np.array([a, b], float)
    while np.hypot(*(pts[1] - pts[0])) > .012:
        d = np.diff(pts, axis=0)
        t = p.r.uniform(.35, .65, (len(d), 1))
        off = p.r.normal(0, rough, (len(d), 1)) * np.stack([-d[:, 1], d[:, 0]], -1)
        m = pts[:-1] + d * t + off
        pts = np.insert(pts, np.arange(1, len(pts)), m, axis=0)
    return pts


def fracture(p, x, y, ang, length, wide, rough=.16, fork=.5, depth=2):
    """A jagged crack as [(polyline, half widths)…]: it turns in angles, thins out to its ends and forks at the turns."""
    n = max(2, int(round(length / p.r.uniform(.22, .38))))
    a, at, out = ang, np.array([x, y], float), []
    knots = [at]
    for i in range(n):
        a = ang + p.r.normal(0, .42)
        at = at + np.array([np.cos(a), np.sin(a)]) * length / n * p.r.uniform(.6, 1.4)
        knots.append(at)
        if depth and p.r.random() < fork:
            out += fracture(p, *at, a + p.r.choice([-1, 1]) * p.r.uniform(.6, 1.3), length * p.r.uniform(.15, .4), wide * .6, rough, fork * .6, depth - 1)
    way = np.concatenate([break_line(p, *q, rough)[:-1] for q in zip(knots, knots[1:])])
    t = np.linspace(0, 1, len(way))
    w = wide * np.minimum(1, 5 * (1 - t)) * (np.minimum(1, 5 * t) if depth == 2 else 1) * p.r.uniform(.55, 1.3, len(way))
    return [(way, w)] + out


def open_cracks(p, cracks):
    """(distance to the nearest crack, its half width there), in metres."""
    top = max(w.max() for _, w in cracks)
    im = Image.new('L', (p.n, p.n))
    d = ImageDraw.Draw(im)
    for way, w in cracks:
        a = way * p.ppm
        for u, v, s in zip(a, a[1:], w):
            o = np.floor(u / p.n) * p.n
            ink = int(20 + 235 * s / top)
            for ox in (0, p.n, -p.n):
                for oy in (0, p.n, -p.n):
                    q = np.array([u - o + (ox, oy), v - o + (ox, oy)])
                    if q.max() > -2 and q.min() < p.n + 2:
                        d.line([tuple(q[0]), tuple(q[1])], fill=ink)
    m = np.asarray(im)
    q = int(.3 * p.ppm)
    big = np.pad(m, q, mode='wrap')
    far, at = nd.distance_transform_edt(big == 0, return_indices=True)
    cut = slice(q, -q)
    return far[cut, cut] / p.ppm, (big[at[0], at[1]][cut, cut] - 20.) / 235 * top + 1e-4


def heap(p, h, ids, x, y, rx, ry, tall, first=0, lean=.25, sides=(4, 7), box=False, sink=.25, grain=None):
    """Drops broken pieces on `h`: each is cut by random planes, lies a little tilted and hides what is under it.

    `ids` gets the number of the piece on top (first, first + 1, …). A box keeps square corners and one broken end."""
    j = np.arange(p.n)
    for k in range(len(x)):
        R = int(np.ceil(np.hypot(rx[k], ry[k]) * p.ppm * 1.1)) + 1
        cx, cy = x[k] * p.ppm, y[k] * p.ppm
        ii, jj = np.arange(int(cx) - R, int(cx) + R + 1), np.arange(int(cy) - R, int(cy) + R + 1)
        u, v = np.meshgrid((ii - cx) / p.ppm, (jj - cy) / p.ppm)
        t = p.r.uniform(0, 2 * np.pi)
        u, v = u * np.cos(t) + v * np.sin(t), v * np.cos(t) - u * np.sin(t)
        a, b, H = rx[k], ry[k], tall[k]
        top = H * (1 + p.r.normal(0, lean) * u / a + p.r.normal(0, lean) * v / b)
        z = np.minimum(top, H * (1.25 + p.r.normal(0, lean * 2.5) * u / a + p.r.normal(0, lean * 2.5) * v / b)) if not box else top
        if box:
            cuts = [(0, 1), (np.pi / 2, 1), (-np.pi / 2, 1), (np.pi + p.r.uniform(-.5, .5), p.r.uniform(.5, .95))]
        else:
            m = p.r.integers(*sides)
            cuts = [((q + p.r.uniform(-.35, .35)) * 2 * np.pi / m, p.r.uniform(.62, 1)) for q in range(m)]
        for g, d in cuts:
            steep = p.r.uniform(6, 14) if box else p.r.uniform(1.2, 6)
            z = np.minimum(z, (d - np.cos(g) * u / a - np.sin(g) * v / b) * steep * H)
        w = np.ix_(jj % p.n, ii % p.n)
        under = h[w]
        z = z + (np.median(under[R // 2:-R // 2, R // 2:-R // 2]) if R > 3 else under[R, R]) - sink * H
        if grain is not None:
            z = z + grain[w] * min(1, H / .03)
        over = z > under
        h[w] = np.where(over, z, under)
        ids[w] = np.where(over, first + k, ids[w])


def splat(p, h, c, x, y, z, col):
    """Points (metres) with colours; the highest at each pixel wins."""
    at = (np.floor(y * p.ppm).astype(int) % p.n) * p.n + np.floor(x * p.ppm).astype(int) % p.n
    keep = z > h.reshape(-1)[at]
    at, z, col = at[keep], z[keep], col[keep]
    o = np.argsort(z)
    h.reshape(-1)[at[o]] = z[o]
    c.reshape(-1, 3)[at[o]] = col[o]


def blades(p, h, c, x, y, ang, length, rise, wide, root, tip, bend=.35):
    """Blades (or straws, where rise is small) as arcs that grow from x, y and droop."""
    n = len(x)
    t = np.linspace(0, 1, int(length.max() * p.ppm * 1.1) + 2)[None]
    s, l = (p.r.normal(0, bend, n) * length)[:, None], length[:, None]
    ca, sa = np.cos(ang)[:, None], np.sin(ang)[:, None]
    u, v = l * t, s * t * t
    z0 = h[(y * p.ppm).astype(int) % p.n, (x * p.ppm).astype(int) % p.n][:, None]
    z = z0 + .002 + rise[:, None] * np.sin(t * p.r.uniform(1.5, 2.7, n)[:, None])
    shade = p.r.uniform(.75, 1.25, n)[:, None, None]
    col = (root[:, None] + (tip - root)[:, None] * t[..., None]) * shade
    lanes = max(1, int(np.ceil(wide * p.ppm)))
    for q in range(lanes):
        o = ((q + .5) / lanes - .5) * wide * (1 - t ** 3)
        splat(p, h, c, (x[:, None] + ca * u - sa * (v + o)).ravel(), (y[:, None] + sa * u + ca * (v + o)).ravel(),
              (z - abs(o) * .3).ravel(), (col * (1 - .25 * (q % 2))).reshape(-1, 3))


def leaves(p, h, c, x, y, size, cols):
    """Curled dead leaves lying about."""
    u, v = np.meshgrid(np.linspace(-1, 1, 44), np.linspace(-1, 1, 30))
    u, v = u.ravel(), v.ravel()
    out = np.abs(v) < (1 - np.abs(u) ** 1.7) * (.80 + .20 * np.sin(u * 16))
    u, v = u[out], v[out]
    for k in range(len(x)):
        a, L = p.r.uniform(0, 7), size[k]
        w, curl, roll = p.r.uniform(.3, .55), p.r.uniform(.05, .35), p.r.normal(0, .15)
        z = h[int(y[k] * p.ppm) % p.n, int(x[k] * p.ppm) % p.n] + .004 + L * (curl * v * v * .6 + .12 * u * u + roll * u * .5) + np.abs(v) * .002
        lx, ly = u * L, v * L * w + u * u * L * roll
        rib = np.where(np.abs(v) < .09, .72, 1) * np.where(np.abs(np.sin((u * 9 + np.abs(v) * 4))) < .2, .86, 1)
        splat(p, h, c, x[k] + lx * np.cos(a) - ly * np.sin(a), y[k] + lx * np.sin(a) + ly * np.cos(a), z, cols[k] * rib[:, None])


def scatter(p, count, chance):
    """`count` places, denser where the picture `chance` (0..1) is high."""
    q = p.r.random((count * 8, 2)) * p.size
    ok = chance[(q[:, 1] * p.ppm).astype(int), (q[:, 0] * p.ppm).astype(int)] > p.r.random(len(q)) * chance.max()
    q = q[ok][:count]
    return q[:, 0], q[:, 1]


def tints(p, n, colours, weights=None, spread=.15):
    """n colours drawn from a handful, each a little lighter or darker."""
    w = None if weights is None else np.array(weights) / sum(weights)
    return np.array([lin(q) for q in colours])[p.r.choice(len(colours), n, p=w)] * (1 + p.r.normal(0, spread, (n, 1))).clip(.5, 1.6)


# Surfaces ------------------------------------------------------------------
@surface
def asphalt():
    """8 m of old road: stones in tar, worn pale by wheels, crazed where the ground gave way, crumbling in places."""
    p = P(N, 8, 11)
    d, d2, i, n = p.cells(.022, 1.0)
    stone = step(.0, .010, (d2 - d) * .5) * step(.016, .006, d)
    tone, warm = p.per(i, n), p.per(i, n)
    h = stone * (.0010 + .0012 * tone)
    worn = step(.36, .70, p.fbm(1.6, 2.2) * .6 + p.fbm(.4) * .4)
    base = mix(lin('#303237'), lin('#3f4146'), p.fbm(1.2))
    pebble = mix(mix(lin('#55565a'), lin('#7c7a76'), tone), lin('#6e6354'), step(.8, .95, warm))
    c = mix(base, pebble, stone * (.14 + .56 * worn))
    c = c * (.80 + .40 * p.fbm(.35, 1.8))[..., None]
    # Ravelling: the top layer came away in thin angular scabs.
    _, _, j, m = p.cells(.075, 1, warp=.05, wave=.06)
    loss = (p.fbm(1.0, 1.8) + (p.per(j, m) - .5) * .22 > .72).astype(float)
    loss = p.blur(loss, .003)
    h -= loss * .008
    c = mix(c, c * .66 + pebble * .16, loss)
    # Crazing: plates of the road over soft ground, big ones broken into small.
    soft = step(.50, .66, p.fbm(1.9, 2.2))
    j, m = plates(p, .30)
    j2, m2 = plates(p, .13)
    vary = p.fbm(.25, 1.6)
    ragged = (p.fbm(.05, 1.8) - .5) * .008
    far = seams(p, j)
    wide = (.0065 * vary + .0035) * soft + 1e-5
    big = step(wide, wide * .3, far + ragged * .6) * step(.02, .25, soft)
    far2 = seams(p, j2)
    very = step(.60, .74, p.fbm(1.1, 2.0) * .6 + soft * .25 + .1)
    wide = .0055 * vary + .002
    small = step(wide, wide * .3, far2 + ragged * .5) * very
    h += (p.per(j, m) - .5) * .008 * soft + (p.per(j2, m2) - .5) * .005 * very
    crumb = np.maximum(step(.034, .0, far + ragged * 2.5) * soft * vary, step(.018, 0, far2 + ragged) * very * .8)
    # Thin cracks on their own, short and many, so none is remembered.
    lines = []
    for x, y in p.r.random((26, 2)) * 8:
        lines += fracture(p, x, y, p.r.choice([.15, 1.7]) + p.r.normal(0, .5), p.r.uniform(.5, 1.5), p.r.uniform(.003, .0055))
    far, wide = open_cracks(p, lines)
    lone = step(wide * 1.25, wide * .4, far + ragged * .5)
    crumb = np.maximum(crumb, step(.022, 0, far + ragged * 2) * step(0, .003, wide) * .6)
    gaps = np.maximum(np.maximum(big, small), lone)
    h -= gaps * .014 + crumb * .0035
    c = mix(c, c * .62 + pebble * .12 + lin('#453e34') * .10, crumb * .9)
    c = mix(c, lin('#101011'), gaps * .92)
    c = mix(c, lin('#625a4d'), step(.02, .35, p.hollow(h, ((.02, 26), (.09, 12)))) * .38 * (1 - gaps))
    # Loose grit, oil, and the wash of years.
    d, _, i, n = p.cells(.06, 1)
    grit = step(.0075, .004, d) * (p.per(i, n) > .80) * step(.35, .6, p.fbm(1.0))
    h += grit * .005
    c = mix(c, lin('#86827a') * (.6 + .6 * p.per(i, n))[..., None], grit * .75)
    c = c * (1 - .34 * step(.58, .78, p.fbm(.9, 2.2)))[..., None]
    c = mix(c, lin('#77726a'), step(.56, .85, p.fbm(1.4, 1.6)) * .17)
    ao = p.hollow(h) * .55
    return p, aim(c, ao, '#3d3e41'), h, dict(ao=ao, strength=1.25)


def arris(p, e, i, n, share, reach):
    """Bits knocked off an edge: whole cells of `i` that touch it (e: distance to the edge) are gone, as sharp-cornered notches."""
    near = nd.minimum(e, i, np.arange(n))
    return ((near < reach) & (p.r.random(n) < share))[i].astype(float)


@surface
def pavement():
    """4 m of cast concrete slabs, 1 m each: sunk and tilted, broken through, chipped edges, dirt and dead moss in the joints."""
    p = P(N, 4, 21)
    wx, wy = (p.fbm(.5) - .5) * .010, (p.fbm(.5) - .5) * .010
    X, Y = p.x + wx, p.y + wy
    u, v = X % 1, Y % 1
    slab = (Y // 1).astype(int) % 4 * 4 + (X // 1).astype(int) % 4
    e = np.minimum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    k = p.r.random((4, 16))
    order = np.array([9, 3, 12, 6, 1, 14, 5, 10, 13, 8, 11, 2, 4, 7, 0, 15])
    tone = (order / 15)[slab]
    h = (k[0][slab] - .5) * .016 + (u - .5) * (k[1][slab] - .5) * .022 + (v - .5) * (k[2][slab] - .5) * .022
    hue = k[3][slab]
    # Slabs broken through: each cut is a jagged line, the parts settle by themselves.
    shard, _ = plates(p, .050)
    rag = (p.fbm(.22, 1.9) - .5) * .10
    part = np.zeros_like(slab)
    for s, cuts in {1: [(.55, .5, .5), (.75, .6, 1.9)], 4: [(.4, .45, 1.35)], 7: [(.76, .26, .75)], 10: [(.78, .72, 2.2)],
                    13: [(.3, .3, 2.3)], 15: [(.62, .5, 1.75), (.6, .62, .25)], 8: [(.2, .8, .75)]}.items():
        for q, (cx, cy, a) in enumerate(cuts):
            dist = (u - cx) * np.sin(a) - (v - cy) * np.cos(a) + np.roll(rag, (377 * (s + q), 211 * q + 97 * s), (0, 1))
            over = (slab == s) & (snapped(dist, shard, slab) > 0)
            # A later cut stops at the first one.
            over &= (part > 0) if q % 2 else True
            h += over * (p.r.uniform(.003, .008) * p.r.choice([-1, 1]) + dist * p.r.normal(0, .012))
            part = part + over * 2 ** q
    gap = seams(p, part + slab * 8)
    crack = step(.0048, .0012, gap + (p.fbm(.10, 1.6) - .5) * .011) * (gap < e - .004)
    edge = np.minimum(e, gap + .003)
    # Hairlines.
    lines = []
    for x, y, a, L in [(2.2, .15, 1.2, .7), (.1, 2.35, -.2, .8), (3.2, 2.3, 1.0, .8), (1.3, 3.75, -.7, .6), (2.75, 3.2, 2.0, .6), (.35, 1.3, .4, .5)]:
        lines += fracture(p, x, y, a, L, .0022)
    far, wide = open_cracks(p, lines)
    hair = step(wide * 1.3, wide * .3, far)
    # Chips, small and large.
    i, n = plates(p, .030)
    chip = arris(p, edge, i, n, .34, .008)
    i, n = plates(p, .085)
    big = arris(p, edge, i, n, .08, .008)
    corner = np.maximum(np.minimum(u, 1 - u), np.minimum(v, 1 - v))
    big = np.maximum(big, arris(p, corner, i, n, .30, .03))
    lost = p.blur(np.maximum(chip * .45, big), .0022)
    joint = np.maximum(step(.010, .005, e + (p.fbm(.05, 1.3) - .5) * .004), crack)
    round_ = step(.022, 0, edge)
    rough = p.fbm(.02, .9)
    h -= round_ * .0022 + lost * (.004 + .010 * step(.07, 0, edge) + .003 * p.fbm(.03, 1.6)) + joint * .013 + hair * .004
    h += (rough - .5) * .0014
    # Pits: uneven in size, in some slabs only.
    pits = 0
    for sp, r, share in ((.030, .0030, .30), (.075, .0065, .22)):
        d, _, i, n = p.cells(sp, 1, warp=.01, wave=.02)
        pits = np.maximum(pits, step(1, .5, d / (r * (.35 + p.per(i, n)))) * (p.per(i, n) < share * step(.35, .7, p.fbm(.5))))
    h -= pits * .003
    # Colour: slabs of several batches, sand and stones showing where the skin wore off.
    c = mix(lin('#4d4b48'), lin('#7f7b72'), tone * .66 + .17)
    c = mix(c, lin('#766a5b') * (.7 + .5 * tone)[..., None], step(.62, .80, hue) * .3)
    c = mix(c, lin('#5b5b59') * (.7 + .5 * tone)[..., None], step(.30, .15, hue) * .3)
    c = c * (.72 + .56 * p.fbm(.30, 1.7))[..., None] * (.93 + .14 * p.white())[..., None]
    d, d2, i, n = p.cells(.012, 1)
    skin = step(.55, .75, p.fbm(.45, 1.6))
    c = mix(c, mix(lin('#4a4641'), lin('#918b80'), p.per(i, n)), skin * step(.0065, .003, d) * .55)
    h -= skin * .0012
    c = mix(c, lin('#3f3a32'), step(.5, .78, p.fbm(1.0, 1.9)) * .5)
    c = mix(c, lin('#8d887d'), step(.66, .9, p.fbm(.7, 1.9)) * .25)
    c = mix(c, lin('#7d7566') * (.55 + .7 * p.fbm(.03, 1))[..., None], lost * .5)
    c = mix(c, lin('#2f2d2a'), pits * .6)
    c = c * (1 - .30 * step(.10, 0, e) * p.fbm(.25, 1.6))[..., None]
    dirt = mix(lin('#231f1a'), lin('#443b2e'), p.fbm(.05, 1.4))
    c = mix(c, dirt, np.maximum(joint, hair * .8) * .93)
    # Earth washed out over the joints; moss, nearly dead, holds on in some of it.
    wash = step(.055, 0, e + (p.fbm(.09, 1.4) - .5) * .09) * step(.42, .66, p.fbm(.7, 2))
    c = mix(c, dirt * 1.45, wash * .72)
    moss = step(.040, 0, e + (p.fbm(.05, 1.1) - .5) * .07) * step(.57, .70, p.fbm(.6, 1.9))
    c = mix(c, mix(lin('#26251a'), lin('#47432c'), p.fbm(.018, .8)), moss * .85)
    h += moss * .006 * p.fbm(.016, .7) + wash * .004 * rough
    ao = p.hollow(h) * .6
    return p, aim(c, ao, '#5a564f'), h, dict(ao=ao, strength=1.3)


@surface
def plaza():
    """4 m of old andesite paving, 0.8 x 0.4 m in running bond: worn faces, dirt-filled joints, some stones replaced."""
    p = P(N, 4, 31)
    X, Y = p.x + (p.fbm(.3) - .5) * .012, p.y + (p.fbm(.3) - .5) * .012
    row = (Y // .4).astype(int) % 10
    slip = p.r.uniform(-.025, .025, 10)
    X = X + (row % 2) * .4 + slip[row]
    u, v = X % .8, Y % .4
    s = row * 5 + (X // .8).astype(int) % 5
    e = np.minimum(np.minimum(u, .8 - u), np.minimum(v, .4 - v))
    k = p.r.random((6, 50))
    q = lambda a: k[a][s]
    h = (q(0) - .5) * .009 + (u / .8 - .5) * (q(1) - .5) * .013 + (v / .4 - .5) * (q(2) - .5) * .010
    # The odd stone has cracked across.
    rag = (p.fbm(.14, 1.9) - .5) * .08
    a = (q(3) - .5) * 1.2
    cut = (u - .8 * (.3 + .4 * q(4))) * np.cos(a) + (v - .2) * np.sin(a) + rag
    cracked = q(5) > .84
    shard, _ = plates(p, .040)
    part = cracked & (snapped(cut, shard, s) > 0)
    gap = seams(p, s * 2 + part)
    h += part * (.004 + cut * .02)
    edge = np.minimum(e, gap + .003)
    wide = .0055 + .0045 * p.fbm(.5)
    joint = np.maximum(step(wide * 1.3, wide * .7, e + (p.fbm(.04, 1.2) - .5) * .005), step(.0045, .0015, gap + (p.fbm(.08) - .5) * .006) * (gap < e - .004))
    i, n = plates(p, .028)
    chip = arris(p, edge, i, n, .22, .010)
    i, n = plates(p, .070)
    chip = np.maximum(chip * .5, arris(p, edge, i, n, .07, .010))
    chip = p.blur(chip, .002)
    h -= step(.028, 0, edge) ** 2 * .004 + chip * (.003 + .008 * step(.06, 0, edge))
    # Faces: fine saw lines on some, bush-hammer pits on others, worn smooth in the middle.
    worn = step(.02, .14, e) * step(.35, .6, p.fbm(.6))
    saw = np.sin((v + (p.fbm(.4) - .5) * .003) * 2 * np.pi / .012) * .00022 * (k[3][s] > .45)
    d, _, i, n = p.cells(.013, 1)
    peck = step(.0055, .001, d) * p.per(i, n) * (k[3][s] <= .45)
    h += (saw - peck * .0016) * (1 - worn * .7) + (p.fbm(.05, 1.3) - .5) * .0016
    # Andesite: grey with violet, brown or blue in it, dark and pale crystals.
    kinds = np.array([lin(t) for t in ('#6d6a65', '#605e5b', '#716a61', '#626361', '#68635f', '#74716a')])
    c = kinds[p.r.integers(0, 6, 50)][s] * (.88 + .24 * q(4))[..., None]
    fresh = np.isin(s, [3, 17, 26, 39, 45])
    c = mix(c, lin('#8f8a7e'), fresh * .2)
    c = c * (.82 + .36 * p.fbm(.22, 1.7))[..., None]
    grain = p.blur(p.white(), .0022)
    grain = (grain - .5) / grain.std()
    c = c * (1 + .08 * grain.clip(-2, 2))[..., None]
    c = mix(c, c * .6, peck * .7)
    c = mix(c, c * 1.22 + .006, worn * .55)
    c = mix(c, lin('#8a8476') * (.6 + .6 * p.fbm(.03, 1))[..., None], chip * .45)
    # Dirt: along the joints, in stains, in the low corners.
    dirt = mix(lin('#25211c'), lin('#4a4236'), p.fbm(.04, 1.4))
    c = mix(c, lin('#3b362e'), step(.48, .80, p.fbm(.8, 1.9)) * .55)
    c = c * (1 - .38 * step(.045, 0, e + (p.fbm(.08, 1.4) - .5) * .05))[..., None]
    mortar = step(.50, .60, p.fbm(.35, 1.9))
    c = mix(c, mix(dirt, lin('#5c564b'), mortar * .7), joint * .95)
    h -= joint * (.011 - .006 * mortar) - joint * p.fbm(.015, .8) * .003
    wash = step(.05, 0, e + (p.fbm(.09, 1.4) - .5) * .09) * step(.50, .72, p.fbm(.7, 2))
    c = mix(c, dirt * 1.5, wash * .65)
    c = mix(c, lin('#2c2a28'), step(.70, .78, p.fbm(.5, 2.1)) * .35)
    ao = p.hollow(h) * .6
    return p, aim(c, ao, '#54514b'), h, dict(ao=ao, strength=1.2)


def earth(p, damp):
    """Trodden ground: (height, colour); `damp` 0..1 is where it is dark and fine."""
    clod, crumb = p.fbm(.12, 1.3), p.fbm(.03, .9)
    h = (p.fbm(1.6, 2.4) - .5) * .05 + (clod - .5) * .016 + (crumb - .5) * .007
    c = mix(lin('#645642'), lin('#453a2e'), damp)
    c = c * (.66 + .68 * clod)[..., None] * (.72 + .56 * crumb)[..., None] * (.9 + .2 * p.white())[..., None]
    return h, c


@surface
def dirt():
    """5 m of trodden earth: hard patches, dried mud that cracked, gravel and stones pressed in."""
    p = P(N, 5, 41)
    h, c = earth(p, step(.30, .74, p.fbm(1.0, 1.7)))
    # Trodden hard: pressed flat and pale, with scuffs.
    hard = step(.48, .66, p.fbm(.9, 1.7))
    scuff = p.fbm(.05, 1.1)
    h = mix(h, p.blur(h, .05) + (scuff - .5) * .003, hard * .85)
    c = mix(c, lin('#6d604c') * (.72 + .3 * scuff + .26 * p.fbm(.4))[..., None], hard * .65)
    # Mud that dried: plates with curled rims, split again into smaller ones.
    mud = step(.50, .60, p.fbm(1.3, 2.0) + (p.fbm(.15) - .5) * .12)
    i, n = plates(p, .17)
    i2, n2 = plates(p, .075)
    f1, f2 = seams(p, i), seams(p, i2)
    w1, w2 = .0025 + .0050 * p.fbm(.3), .0012 + .0036 * p.fbm(.2)
    gap = np.maximum(step(w1, w1 * .5, f1), step(w2, w2 * .4, f2) * (p.per(i, n) > .35)) * step(.25, .7, mud)
    face = mix(lin('#6f624d'), lin('#574b3b'), p.per(i, n)) * (.72 + .36 * p.fbm(.08, 1.5) + .2 * p.per(i2, n2))[..., None]
    lie = (p.per(i, n) - .5) * .008 + step(.035, .006, f1) * .006
    h = mix(h, p.blur(h, .08) + lie + (p.fbm(.02, 1) - .5) * .002, mud * .92) - gap * .014
    c = mix(mix(c, face, mud * .85), lin('#1d1813'), gap * .9)
    # Stones: a dust of grit, gravel in drifts, some fists.
    ids = np.full((N, N), -1)
    drift = step(.35, .8, p.fbm(.9, 1.8)) * (1 - .8 * mud) * (1 - .5 * hard) + .08
    first, cols = 0, []
    for count, lo, hi, sink in ((14000, .003, .007, .3), (5200, .006, .014, .4), (900, .013, .028, .5), (90, .026, .050, .55)):
        x, y = scatter(p, count, drift)
        r = lo + (hi - lo) * p.r.random(len(x)) ** 2
        heap(p, h, ids, x, y, r, r * p.r.uniform(.6, .95, len(x)), r * p.r.uniform(.6, 1.0, len(x)), first, sides=(5, 9), sink=sink)
        cols.append(tints(p, len(x), ['#7d7465', '#686259', '#8b8272', '#5a5047', '#75644e'], spread=.22))
        first += len(x)
    cols = np.concatenate(cols)
    on = ids >= 0
    stone = cols[ids] * (.75 + .5 * p.fbm(.02, 1))[..., None]
    c = np.where(on[..., None], mix(stone, c, .2), c)
    # Dry stalks and scraps.
    m = 700
    x, y = scatter(p, m, 1 - hard * .9)
    straw = tints(p, m, ['#7f7050', '#5b4c36', '#8c7d5c'])
    blades(p, h, c, x, y, p.r.uniform(0, 7, m), p.r.uniform(.02, .10, m), np.full(m, .003), .003, straw * .8, straw, .25)
    c = c * (1 - .25 * step(.55, .8, p.fbm(1.0, 2)))[..., None]
    ao = p.hollow(h) * .65
    return p, aim(c, ao, '#4d4438'), h, dict(ao=ao, strength=1.0, calm=.15)


@surface
def grass():
    """5 m of lawn nobody waters: olive and straw tufts, matted dead grass, bare earth, old leaves."""
    p = P(N, 5, 51)
    thick = step(.30, .62, p.fbm(.9, 1.7))
    ground, c = earth(p, p.fbm(1.0, 2))
    h = ground.copy()
    ids = np.full((N, N), -1)
    x, y = scatter(p, 1500, 1.02 - thick)
    r = p.r.uniform(.003, .012, len(x))
    heap(p, h, ids, x, y, r, r * .8, r * .8, sides=(5, 9))
    cols = tints(p, len(x), ['#7d7465', '#686259', '#5a5047'])
    c = np.where((ids >= 0)[..., None], cols[ids], c)
    # Matted dead grass lies over nearly everything.
    m = 26000
    x, y = scatter(p, m, thick * .8 + .22)
    m = len(x)
    straw = tints(p, m, ['#6f6547', '#584e38', '#83764f', '#4a452f'], spread=.2)
    lay = p.fbm(.6, 2)[(y * p.ppm).astype(int), (x * p.ppm).astype(int)] * 14
    blades(p, h, c, x, y, lay + p.r.normal(0, .9, m), p.r.uniform(.04, .13, m), p.r.uniform(.002, .012, m), .0035, straw * .75, straw)
    # Tufts: each leans its own way and has its own colour.
    t = 1500
    tx, ty = scatter(p, t, thick + .03)
    t = len(tx)
    size = p.r.uniform(.03, .10, t) * (1 + (p.r.random(t) > .9) * .5)
    dry = np.clip(p.fbm(1.2, 1.8)[(ty * p.ppm).astype(int), (tx * p.ppm).astype(int)] * 2.4 - .62 + p.r.normal(0, .22, t), 0, 1)
    live, dead = tints(p, t, ['#504f33', '#49482e', '#5a5437'], spread=.14), tints(p, t, ['#8f7f54', '#7a6b48', '#a08e66'], spread=.14)
    each = (28 + 420 * size).astype(int)
    who = np.repeat(np.arange(t), each)
    m = len(who)
    # Some tufts stand as rosettes, most are combed one way by wind and feet.
    comb = p.r.uniform(.2, .95, t)
    a = p.r.uniform(0, 2 * np.pi, m)
    off = size[who] * np.sqrt(p.r.random(m)) * .55
    k = np.clip(dry[who] + p.r.normal(0, .22, m), 0, 1)[:, None]
    col = live[who] * (1 - k) + dead[who] * k
    long = size[who] * p.r.uniform(.7, 1.9, m)
    lean = (p.fbm(1.0)[(ty * p.ppm).astype(int), (tx * p.ppm).astype(int)] * 16 + p.r.normal(0, .8, t))[who]
    way = np.where(p.r.random(m) < comb[who], lean + p.r.normal(0, .55, m), a + p.r.normal(0, .5, m))
    x = tx[who] + np.cos(a) * off + np.cos(lean) * long * .15
    y = ty[who] + np.sin(a) * off + np.sin(lean) * long * .15
    blades(p, h, c, x, y, way, long, long * p.r.uniform(.35, .9, m), .0048, col * .42, col * 1.15)
    m = 330
    x, y = p.r.random((2, m)) * 5
    leaves(p, h, c, x, y, p.r.uniform(.024, .052, m), tints(p, m, ['#5e4731', '#6f5739', '#46362a', '#7d6847'], spread=.2))
    deep = h - ground
    ao = np.clip(p.hollow(h, ((.010, 16), (.035, 14), (.10, 8))), 0, 1) * .85
    c = c * (.86 + .28 * p.fbm(.8, 1.9))[..., None]
    # Lit as a mat of blades, not as cliffs: only part of the height goes into the slopes.
    return p, aim(c, ao, '#4a4a34'), ground + deep * .16, dict(ao=ao, strength=1.0, calm=.1)


@surface
def rubble():
    """5 m where a house came down: concrete and brick in every size, mortar dust between, splintered wood."""
    p = P(N, 5, 61)
    grit = p.fbm(.02, .8)
    h = (p.fbm(1.0, 2.2) - .5) * .10 + (p.fbm(.12, 1.5) - .5) * .02 + (grit - .5) * .003
    c = mix(lin('#4d473d'), lin('#726c5f'), p.fbm(.5, 1.7)) * (.7 + .6 * grit)[..., None]
    ids = np.full((N, N), -1)
    rough = (p.fbm(.04, 1.3) - .5) * .006
    first, cols = 0, []
    even = np.ones((N, N))

    def drop(count, lo, hi, colours, weights, flat=(.35, .8), power=2, low=0, **o):
        """Pieces of radius lo…hi; `low` keeps them in the hollows between the big ones."""
        nonlocal first
        chance = even if not low else np.clip(1 - low * step(.0, .05, h - p.blur(h, .12)), .03, 1)
        x, y = scatter(p, count, chance)
        r = lo + (hi - lo) * p.r.random(len(x)) ** power
        heap(p, h, ids, x, y, r, r * p.r.uniform(.55, .95, len(x)), r * p.r.uniform(*flat, len(x)), first, grain=rough, **o)
        cols.append(tints(p, len(x), colours, weights, .20))
        first += len(x)

    grey, gw = ['#77736a', '#69665f', '#858074', '#5b5852', '#7f7565'], [4, 3, 2, 2, 2]
    clay = ['#67493d', '#705446', '#5a4237', '#75594a']
    drop(9000, .004, .010, grey + clay, gw + [.5] * 4)
    drop(700, .05, .11, grey, gw, (.35, .7), 1, lean=.7, sink=.25)
    # Bricks and halves of bricks, half buried by what fell later.
    m = 110
    x, y = scatter(p, m, even)
    heap(p, h, ids, x, y, p.r.uniform(.045, .098, m), np.full(m, .046), p.r.uniform(.04, .07, m), first, lean=.55, box=True, sink=.35, grain=rough)
    cols.append(tints(p, m, clay, spread=.18))
    first += m
    drop(330, .08, .15, grey, gw, (.35, .6), 1, lean=.6, sink=.12)
    drop(3600, .018, .055, grey + clay, gw + [.35] * 4, (.4, .9), low=.85, lean=.7)
    drop(8000, .008, .022, grey + clay, gw + [.5] * 4, (.4, .9), low=.93, lean=.6)
    drop(16000, .003, .009, grey + clay, gw + [.5] * 4, low=.96)
    cols = np.concatenate(cols)
    top = cols[ids] * (.72 + .56 * p.fbm(.05, 1.3))[..., None]
    # Broken faces show sand and stones; bricks keep mortar on them.
    d, _, i, n = p.cells(.011, 1)
    top = mix(top, mix(lin('#4b4843'), lin('#97907f'), p.per(i, n)), step(.005, .002, d) * .28)
    c = np.where((ids >= 0)[..., None], top, c)
    face = seams(p, ids)
    c = mix(c, c * 1.22 + .01, step(.012, .003, face) * step(0, .004, h - p.blur(h, .02)) * (ids >= 0) * .8)
    # Dust settles on what looks up.
    up = p.normal(h)[..., 2]
    dust = mix(lin('#6f6759'), lin('#847c6c'), p.fbm(.3)) * (.8 + .4 * grit)[..., None]
    c = mix(c, dust, step(.80, .99, up) * step(.25, .75, p.fbm(.35, 1.7)) * .62)
    # Laths and splinters.
    for count, lo, hi, wide in ((70, .10, .34, .016), (420, .03, .12, .005)):
        x, y = p.r.random((2, count)) * 5
        wood = tints(p, count, ['#5a4a38', '#6f5f4a', '#463a2d', '#776a57'], spread=.2)
        blades(p, h, c, x, y, p.r.uniform(0, 7, count), p.r.uniform(lo, hi, count), p.r.uniform(.01, .05, count), wide, wood * .9, wood, .03)
    c = c * (.86 + .28 * p.fbm(.9, 2))[..., None]
    ao = p.hollow(h, ((.008, 40), (.03, 26), (.10, 14))) * .92
    return p, aim(c, ao, '#4b463f'), h, dict(ao=ao, strength=1.0, calm=.25)


@surface
def concrete():
    """4 m of cast concrete: faint boards of the formwork, blowholes, hairlines, water stains, skin gone in places."""
    p = P(N, 4, 71)
    b = .25
    Y = p.y + (p.fbm(1.5) - .5) * .006
    row = (Y // b).astype(int) % 16
    v = Y % b
    k = p.r.random((4, 16))
    e = np.minimum(v, b - v)
    fin = step(.004, .001, e) * step(.42, .62, p.fbm(.5, 1.9))
    wood = p.warp(np.repeat(p.r.random((N, 1)), N, 1), 0 * p.x, (p.fbm(.9) - .5) * .03)
    wood = nd.gaussian_filter1d(wood, 1.5, axis=0, mode='wrap')
    h = (k[0][row] - .5) * .0030 + fin * .0022 + (wood - .5) * .0011 + (p.fbm(.04, 1.1) - .5) * .0016 + (p.fbm(.6) - .5) * .004
    c = mix(lin('#6f6b64'), lin('#827d74'), k[1][row] * .55 + p.fbm(.8, 1.9) * .45)
    c = c * (.80 + .40 * p.fbm(.28, 1.6))[..., None] * (.94 + .12 * p.white())[..., None] * (.95 + .10 * wood)[..., None]
    c = mix(c, c * .72, step(.010, .0, e) * .35)
    # Blowholes, in swarms.
    pits = 0
    for sp, r, share in ((.022, .0022, .40), (.055, .0055, .30), (.15, .010, .22)):
        d, _, i, n = p.cells(sp, 1, warp=.012, wave=.03)
        pits = np.maximum(pits, step(1, .55, d / (r * (.35 + p.per(i, n)))) * (p.per(i, n) < share * step(.38, .68, p.fbm(.7, 1.8))))
    h -= pits * .004
    c = mix(c, lin('#35322e'), pits * .55)
    # The skin has flaked off: sand and stones.
    i, n = plates(p, .035)
    bare = p.blur((p.fbm(.55, 2.3) + (p.per(i, n) - .5) * .07 > .80).astype(float), .002)
    d, d2, i, n = p.cells(.019, 1, warp=.006, wave=.02)
    stone = step(.0, .005, (d2 - d) * .5) * (p.per(i, n) > .25)
    agg = mix(lin('#575350'), lin('#9a9284'), p.per(i, n)) * (.85 + .3 * p.white())[..., None]
    h += bare * (stone * .003 * p.per(i, n) - .005)
    c = mix(c, mix(lin('#676157'), agg, stone * .8), bare * .8)
    # Hairlines, as a loose net and alone.
    i, n = plates(p, .42)
    net = step(.0020, .0005, seams(p, i)) * step(.52, .66, p.fbm(.5, 1.8))
    lines = []
    for x, y in p.r.random((9, 2)) * 4:
        lines += fracture(p, x, y, p.r.choice([.1, 1.6]) + p.r.normal(0, .4), p.r.uniform(.3, .75), .0020)
    far, wide = open_cracks(p, lines)
    hair = np.maximum(net * .7, step(wide * 1.3, wide * .3, far))
    h -= hair * .003
    c = mix(c, lin('#2e2b27'), hair * .6)
    c = c * (1 - .16 * step(.018, 0, far + (p.fbm(.05) - .5) * .02))[..., None]
    # Water: broad stains, and thin runs down the picture.
    stain = p.fbm(.9, 1.9)
    c = c * (1 - .26 * step(.52, .72, stain))[..., None]
    c = c * (1 - .16 * step(.03, .0, np.abs(stain - .56)))[..., None]
    f = np.fft.fft2(p.white() - .5)
    q = np.fft.fftfreq(N) * N
    run = np.real(np.fft.ifft2(f * np.exp(-(q[:, None] / 3.) ** 2 - (q[None] / 90) ** 2) * (np.abs(q[None]) > 3)))
    run = run / run.std()
    c = c * (1 - .055 * run.clip(-1.5, 2.5) * step(.35, .65, p.fbm(1.1)))[..., None]
    c = mix(c, lin('#8f897d'), step(.60, .85, p.fbm(.7, 1.7)) * .30)
    ao = p.hollow(h) * .6
    return p, aim(c, ao, '#77726a'), h, dict(ao=ao, strength=1.3)


if __name__ == '__main__':
    for name in sys.argv[1:] or SURFACES:
        p, c, h, o = SURFACES[name]()
        save(name, p, c, h, **o)
