"""The city's 3D pieces → .models/city/kit.bin. python kit.py [names…]: builds all (or just checks how the named ones look with bl_preview.py)."""
import math
import sys

import numpy as np

from bl_mesh import LI, Piece, V, check, noise, write
from tex import WORK

PIECES = {}
DARK = '#26241f'
RUST, IRON, GREY = '#a07a62', '#77736d', '#c9c6c0'
CON, CORE = '#f0ebe2', '#e6dfd4'
WOOD, PLASTIC = '#e6cbad', '#ffffff'        # both on the concrete picture: see `grain` in bl_mesh


def piece(group, **flags):
    def add(f):
        PIECES[f.__name__] = (group, flags, f)
        return f
    return add


def series(name, group, count, **flags):
    """name_1 … name_n from one function of (piece, i)."""
    def add(f):
        for i in range(1, count + 1):
            PIECES[f'{name}_{i}'] = (group, flags, lambda s, i=i: f(s, i))
        return f
    return add


# shared parts ---------------------------------------------------------------
def wander(r, n, lo, hi, rough=.5):
    """A jagged line: n values between lo and hi, long moves with short ones on top."""
    a = np.interp(np.arange(n), np.linspace(0, n - 1, max(3, n // 3)), r.random(max(3, n // 3)))
    a = a * (1 - rough) + r.random(n) * rough
    a = (a - a.min()) / max(1e-6, np.ptp(a))
    return lo + a * (hi - lo)


def rebar(s, p, d, n, bend=.4, r=.011, seg=4, drop=.5):
    """A bar that leaves p towards d for n metres and gives way downwards."""
    p, d = V(p), V(d).normalized()
    pts, side = [p - d * .04], V((s.r.normal(0, 1), 0, s.r.normal(0, 1))) * bend * .35
    q, k = p.copy(), max(2, int(n / .17) + 1)
    for i in range(k):
        q = q + d * (n / k)
        pts.append(q.copy())
        d = (d + (V((0, -drop, 0)) + side) * (n / k) * 2.2 * s.r.uniform(.3, 1.7)).normalized()
    s.tube(pts, r, seg, 'metal', RUST, soften=0)


def slab(s, x0, x1, d, t, n=13, chips=4, at=(0, 0, 0), layer='concrete', tint=CON, big=.09, y=0.0, slope=0.0):
    """A slab standing out of the wall, its top at y; the front edge knocked about."""
    xs = np.linspace(x0, x1, n)
    xs[1:-1] += s.r.uniform(-.3, .3, n - 2) * (x1 - x0) / n
    hit = set(s.r.choice(np.arange(n), chips, replace=False).tolist())
    rows = []
    for i, x in enumerate(xs):
        a, b = (s.r.uniform(.35, 1) * big, s.r.uniform(.35, .85) * min(big, t * .8)) if i in hit else (.012, .010)
        c = s.r.uniform(0, .02) if i in hit else 0
        f = y - slope * d
        rows.append([(x, y, 0), (x, f, d - a), (x, f - b, d - c), (x, f - t + .012, d), (x, f - t, d - .014), (x, y - t, 0)])
    s.loft(rows, lambda i, j: 'rubble' if j == 1 and (i in hit or i + 1 in hit) else layer, {layer: tint, 'rubble': CORE}, at, end=layer, drop=lambda c, m: m.z < -.9 and c.z < .001)


def lump(s, size, at, n=6, layer='concrete', rot=None, rough=.18, tint=CON):
    """A cheap piece of broken slab."""
    a = np.sort((np.arange(n) + s.r.uniform(-.35, .35, n)) / n * 2 * math.pi)
    k = s.r.uniform(.65, 1.1, n)
    pts = [(math.cos(t) * q * size[0] / 2, math.sin(t) * q * size[2] / 2) for t, q in zip(a, k)]
    rot = rot if rot is not None else s.r.uniform(-.7, .7, 3)
    s.plate(pts, size[1], at, tuple(rot), layer, tint={layer: tint, 'rubble': CORE, 'brick': CORE}, rough=rough * min(size), side='rubble')


def brick(s, at, rot, k=1.0, tint='#ded2c6'):
    s.box((.20 * k, .075, .095), at, tuple(rot), 'brick', tint, jag=.006, soft=20)


def outline(r, w, d, n, jag=.16):
    """A broken plate's outline: still the square it was, with corners gone and bites taken."""
    a = np.sort((np.arange(n) + r.uniform(-.42, .42, n)) / n * 2 * math.pi)
    bite = set(r.choice(np.arange(n), max(1, n // 5), replace=False).tolist())
    p = []
    for i, t in enumerate(a):
        c, q = math.cos(t), math.sin(t)
        k = min(1 / max(abs(c), abs(q)), 1.28) / 2 * r.uniform(1 - jag * 1.6, 1) * (r.uniform(.68, .82) if i in bite else 1)
        p.append((c * k * w, q * k * d))
    return p


# facade: z = 0 is the wall ---------------------------------------------------
RAIL = '#8a8780'
CLOTH = '#fffaf0'


def railing(s, x0, x1, d, h=.98, step=.125, gone=(), bent=(), sides=True, tint=RAIL):
    """Flat top rail, square bars, a foot rail; both returns to the wall."""
    z = d - .06
    top = [(x0, h, .0), (x0, h, z), (x1, h, z), (x1, h, 0)] if sides else [(x0, h, z), (x1, h, z)]
    for a, b in zip(top, top[1:]):
        s.bar(a, b, .045, .022, tint=tint, ends=True, turn=0 if a[0] == b[0] else math.pi / 2)
        s.bar((a[0], .09, a[2]), (b[0], .09, b[2]), .022, .022, tint=tint)
    for x in (x0, x1):
        s.bar((x, 0, z), (x, h, z), .034, tint=tint)

    def upright(p, i):
        if i in gone:
            return
        if i in bent:
            b = s.r.uniform(-.10, .10)
            m = (p[0] + b, .52, p[2] + s.r.uniform(.03, .10))
            s.bar((p[0], .09, p[2]), m, .015, tint=tint)
            s.bar(m, (p[0], h, p[2]), .015, tint=tint)
        else:
            s.bar((p[0], .09, p[2]), (p[0], h, p[2]), .015, tint=tint)
    n = int(round((x1 - x0) / step))
    for i in range(1, n):
        upright((x0 + (x1 - x0) * i / n, 0, z), i)
    if sides:
        m = int(round(z / step))
        for k, x in enumerate((x0, x1)):
            for i in range(1, m):
                upright((x, 0, z * i / m), 100 + 50 * k + i)


@piece('facade', ground=False, wall=True)
def balcony_rail_1(s):
    slab(s, -1.2, 1.2, .95, .15, 13, 4)
    railing(s, -1.16, 1.16, .95, gone=(6,), bent=(5, 12))


@piece('facade', ground=False, wall=True)
def balcony_rail_2(s):
    """A solid parapet, plaster off in places, a coping and a short rail on it."""
    slab(s, -1.2, 1.2, .95, .15, 11, 2)
    t, h = .10, .78
    skin = {'plaster': '#fbf6ec'}
    for x in (-1.15, 1.15):
        s.box((t, h, .85), (x, 0, .425), layer='plaster', tint=skin['plaster'], foot=True, bevel=.008, cuts=1, drop=lambda c, m: abs(m.y) > .9 or m.z < -.9)
    s.box((2.4, h, t), (0, 0, .90), layer='plaster', tint=skin['plaster'], foot=True, bevel=.008, cuts=5, drop=lambda c, m: abs(m.y) > .9)
    s.box((2.46, .05, .16), (0, h, .90), layer='concrete', tint=CON, foot=True, bevel=.012)
    for x in (-1.15, 1.15):
        s.box((.16, .05, .82), (x, h, .41), layer='concrete', tint=CON, foot=True, bevel=.012, drop=lambda c, m: m.z < -.9)
    for x in (-1.1, -.37, .37, 1.1):
        s.bar((x, h + .04, .90), (x, 1.02, .90), .025, tint=RAIL)
    s.tube([(-1.15, 1.02, .02), (-1.15, 1.02, .87), (-1.12, 1.02, .90), (.2, 1.02, .90), (.75, .97, .915), (1.12, 1.02, .90), (1.15, 1.02, .87), (1.15, 1.02, .02)], .022, 6, tint=RAIL)


@piece('facade', ground=False, wall=True)
def balcony_broken(s):
    n = 15
    xs = np.linspace(-1.2, 1.2, n)
    z = np.interp(xs, [-1.2, -.35, .05, .5, 1.2], [.95, .93, .55, .26, .12]) + s.r.uniform(-.09, .05, n)
    z[:5] = .95
    z = np.clip(z, .08, .95)
    low = np.clip(z + np.where(xs > -.4, s.r.uniform(-.14, .10, n), 0), .06, .95)
    mid = np.clip(z + np.where(xs > -.4, s.r.uniform(-.02, .14, n), 0), .08, .97)
    rows = [[(x, 0, 0), (x, 0, a), (x, -.02 - .10 * s.r.random() * (x > -.4), m), (x, -.15, b), (x, -.15, 0)] for x, a, m, b in zip(xs, z, mid, low)]
    s.loft(rows, lambda i, j: 'rubble' if j in (1, 2) and i > 3 else 'concrete', {'concrete': CON, 'rubble': CORE}, end='concrete', drop=lambda c, m: m.z < -.9 and c.z < .001, soft=25)
    for x in (-.22, -.02, .18, .40, .62, .85, 1.05):
        a = float(np.interp(x, xs, z))
        rebar(s, (x, -.08, a - .03), (s.r.normal(0, .12), .02, 1), min(.95 - a, .75) * s.r.uniform(.6, 1.15) + .08, .5, .010, drop=.9)
    # two of the long bars still span the gap
    s.tube([(-.35, -.08, .82), (0, -.10, .80), (.35, -.19, .74), (.70, -.42, .72)], .009, 5, tint=RUST)
    # the rail: standing on the left, hanging on the right
    h, x0, z1 = .98, -1.16, .89
    s.bar((x0, h, 0), (x0, h, z1), .045, .022, tint=RAIL, ends=True)
    s.bar((x0, .09, 0), (x0, .09, z1), .022, tint=RAIL)
    for i in range(1, 7):
        s.bar((x0, .09, z1 * i / 7), (x0, h, z1 * i / 7), .015, tint=RAIL)
    for x in (x0, -.45):
        s.bar((x, 0, z1), (x, h, z1), .034, tint=RAIL)
    path = lambda u, y: V((x0 + 2.05 * u, y - .95 * max(0, u - .36) ** 1.35 * 1.35, z1 + .30 * max(0, u - .4)))
    up = lambda u: V((.55 * max(0, u - .36), 1 - .35 * max(0, u - .36), .20 * max(0, u - .4))).normalized()
    k = [0, .36, .55, .75, 1]
    for a, b in zip(k, k[1:]):
        s.bar(path(a, 0) + up(a) * h, path(b, 0) + up(b) * h, .022, .045, tint=RAIL, ends=True)
        s.bar(path(a, 0) + up(a) * .09, path(b, 0) + up(b) * .09, .022, tint=RAIL)
    for i in range(1, 17):
        u = i / 16
        if i in (9, 13):
            continue
        s.bar(path(u, 0) + up(u) * .09, path(u, 0) + up(u) * (h if i != 11 else .55), .015, tint=RAIL)


@piece('facade', ground=False, wall=True)
def ac_split(s):
    """An outdoor unit on its bracket. y = 0: the bracket."""
    w, h, d, z = .82, .56, .30, .14
    c = z + d / 2
    s.box((w, h, d), (0, .03, c), layer='metal', tint='#ffffff', foot=True, bevel=.018)
    s.box((w + .012, .022, d + .012), (0, .03 + h - .012, c), layer='metal', tint='#ffffff', foot=True, bevel=.008)
    # fan: a dark well, blades, a wire guard
    fx, fy, f = -.12, .31, z + d
    s.lathe([(.235, .012), (.225, .016), (.205, .002)], 13, (fx, fy, f), (math.pi / 2, 0, 0), 'metal', '#dedad0', soft=60, two=True)
    s.lathe([(.21, .003), (0, .003)], 13, (fx, fy, f), (math.pi / 2, 0, 0), 'metal', '#1c1b1a')
    for i in range(3):
        a = i * 2.094 + .4
        s.box((.17, .085, .003), (fx + math.cos(a) * .10, fy + math.sin(a) * .10, f + .008), (.0, .0, a), 'metal', '#5a5853', drop=lambda c, m: m.z < .5)
    for i in range(4):
        a = i * math.pi / 4 + .2
        s.bar((fx - math.cos(a) * .22, fy - math.sin(a) * .22, f + .020), (fx + math.cos(a) * .22, fy + math.sin(a) * .22, f + .020), .006, tint='#8d8a84')
    s.box((.16, .40, .008), (.29, .10, f), layer='metal', tint='#d2cdc2', foot=True, bevel=.004)
    s.box((.012, .10, .07), (w / 2 + .004, .12, c), layer='metal', tint=DARK, foot=True)
    for x in (-.28, .28):
        s.bar((x, .012, .0), (x, .012, z + d + .02), .035, .035, tint=RUST, ends=True)
        s.bar((x, -.24, .012), (x, .0, z + d - .06), .022, tint=RUST)
        s.box((.035, .30, .012), (x, -.27, .008), layer='metal', tint=RUST, foot=True)
    s.tube([(w / 2, .17, c), (w / 2 + .07, .16, c), (w / 2 + .09, .05, c - .04), (w / 2 + .05, -.18, .06), (w / 2 + .03, -.42, .03)], .017, 6, 'metal', '#d9d3c6')
    s.tube([(.1, .03, c), (.1, -.05, c - .02), (.14, -.30, .05), (.12, -.62, .04)], .009, 5, 'metal', '#8b867c')


def awning(s, w=4.2, out=1.0, h=.55, tears=(), sag=.17, front=.16, hang=False, stripes=True):
    """Tube frame and cloth. y from 0 (the valance's hem) to 0.55 at the wall."""
    v = front                                     # the front bar hangs this high; the valance below it
    n = 5
    xs = np.linspace(-w / 2 + .04, w / 2 - .04, n)
    top = lambda u: V((0, h + (v - h) * u, out * u))
    bent = {n - 2: -.045, n - 1: -.11} if hang else {}
    for i, x in enumerate(xs):
        b = bent.get(i, 0)
        s.bar((x, h - .03, .01), (x, v - .02 + b, out - .02), .026, tint=IRON)
        s.bar((x, .12, .012), (x, h - .03, .012), .022, tint=IRON)
        s.bar((x, .12, .012), (x, (h + v) / 2 - .06, out * .5), .018, tint=IRON)
    s.bar((-w / 2 + .03, h - .03, .014), (w / 2 - .03, h - .03, .014), .026, tint=IRON, ends=True)
    q = [(-w / 2 + .03, v - .02, out - .02)] + [(xs[i], v - .02 + b, out - .02) for i, b in bent.items()] + ([] if hang else [(w / 2 - .03, v - .02, out - .02)])
    for a, b in zip(q, q[1:]):
        s.bar(a, b, .028, tint=IRON, ends=True)
    ph = s.r.random(3) * 9

    def cloth(u, k):
        x = -w / 2 + w * u
        d = 1 - k                                 # 0 at the wall, 1 at the front bar
        bay = abs(math.sin((u * (n - 1)) * math.pi))
        p = top(d)
        y = p.y + .012 - sag * bay ** .8 * math.sin(d * math.pi) ** .8 * (.7 + .6 * noise.noise((u * 5, 3, ph[0]))) + .015 * noise.noise((u * 9, d * 4, ph[1]))
        for i, b in bent.items():
            y += b * d * max(0, 1 - abs(x - xs[i]) / 1.0)
        return x, y, p.z + .01

    def cut(u, k):                                # < 0 where it is torn
        if not tears:
            return 1
        return min(abs((u - a + .25 * b * (1 - k - c) / e) / b) + abs((1 - k - c) / e) - 1 - .7 * noise.noise((u * 40, k * 11, 2)) for a, c, b, e in tears)
    s.sheet(cloth, 20, 6, 'cloth', (CLOTH, '#a9a59d') if stripes else CLOTH, cut=cut, stripe=(lambda i: i % 2) if stripes else None, tag='tint', soft=60, two=False)
    # The underside, coarse and below every sag of the cloth: it is what throws the shadow.
    def under(u, k):
        x, y, z = cloth(1 - u, k)
        d = 1 - k
        base = top(d).y + sum(b * d * max(0, 1 - abs(x - xs[i])) for i, b in bent.items())
        return x, base - sag * 1.3 * math.sin(d * math.pi) ** .8 - .02, z
    s.sheet(under, 8, 5, 'cloth', '#b5aea2', cut=lambda u, k: cut(1 - u, k), tag='tint', soft=60, two=False)
    hem = s.r.uniform(0, .055, 60)

    def valance(u, k):
        x, y, z = cloth(u, 0)
        y0 = y - (.145 - hem[int(u * 58)]) * (1 - k)
        return x, max(.0, y0), z + .012 + .02 * (1 - k) * math.sin(u * 60 + ph[2])
    s.sheet(valance, 20, 1, 'cloth', (CLOTH, '#a9a59d') if stripes else '#efe8da', lambda u, k: cut(u, 0) > 0 and noise.noise((u * 13, 7, ph[2])) < .42, tag='tint', soft=60, two=False, stripe=(lambda i: i % 2) if stripes else None)


@piece('facade', ground=False, wall=True)
def awning_1(s):
    awning(s, tears=[(.68, .55, .055, .50), (.27, .8, .02, .35)])


@piece('facade', ground=False, wall=True)
def awning_2(s):
    """One bay torn away, its cloth hanging."""
    awning(s, tears=[(.38, .80, .17, .85), (.88, .3, .03, .4)], sag=.21, stripes=False)
    for x, w, n in ((-.78, .16, .34), (-.50, .24, .40), (-.20, .10, .26)):    # what is left of it, in rags
        s.sheet(lambda u, k: (x + w * (u - .5) * (.35 + .65 * k) + .05 * (1 - k), .36 - n * (1 - k), .52 + .05 * math.sin(u * 4 + x * 9) + .09 * (1 - k) * k), 2, 3, 'cloth', '#d8d2c6', tag='tint', two=False)


@piece('facade', ground=False, wall=True)
def awning_3(s):
    """A strut has gone and the right end is down."""
    awning(s, tears=[(.16, .6, .035, .5), (.52, .35, .022, .45), (.90, .85, .07, .55)], sag=.21, hang=True)


@piece('facade', ground=False, wall=True, span=.3)
def pipe(s):
    """A metre of drainpipe; they stack."""
    z, r = .085, .05
    s.tube([(0, 0, z), (0, 1, z)], r, 8, 'metal', '#d6d3cc', caps=False)
    s.lathe([(r, .0), (r + .011, .006), (r + .011, .085), (r, .095)], 8, (0, .90, z), layer='metal', tint='#c4c0b8')
    s.lathe([(r + .001, -.016), (r + .009, 0), (r + .001, .016)], 8, (0, .45, z), layer='metal', tint=RUST)
    s.box((.03, .034, .045), (0, .45, .022), layer='metal', tint=RUST)
    s.box((.07, .09, .008), (0, .45, .005), layer='metal', tint=RUST)


@piece('facade', ground=False, wall=True)
def canopy(s):
    """A concrete hood over a door. y = 0: its underside at the wall."""
    slab(s, -1.2, 1.2, .8, .13, 12, 4, (0, .17, 0), slope=.05, big=.13)
    s.box((2.4, .05, .06), (0, .17, .03), layer='concrete', tint=CON, foot=True, bevel=.015)
    for x in (-.95, .95):
        s.box((.12, .16, .50), (x, -.04, .25), layer='concrete', tint=CON, bevel=.01, bend=lambda p: (p.x, p.y if p.y > 0 else p.y * (1 - (p.z + .25) * 1.7), p.z), drop=lambda c, m: m.z < -.9)
    for x in (-.62, -.40, .31):
        rebar(s, (x, .06, .74), (s.r.normal(0, .3), .0, 1), .13, .8, .008, 4, drop=2)
    # tin flashing, lifting at one end
    s.sheet(lambda u, k: (-1.1 + 2.0 * u, .186 + .012 + .10 * max(0, u - .8) ** 1.2 * (1 - k) - .035 * (1 - k), .05 + .30 * (1 - k)), 6, 2, 'sheet', '#ffffff', two=False)


@piece('facade', ground=False, wall=True, span=.3)
def sill(s):
    slab(s, -.7, .7, .12, .055, 11, 4, (0, .08, 0), tint='#fbf6ec', slope=.12, big=.045)
    s.box((1.30, .03, .08), (0, .0, .04), layer='concrete', tint='#d8d2c6', foot=True, drop=lambda c, m: m.z < -.9 or m.y > .9)


# ruin -----------------------------------------------------------------------
@series('edge', 'ruin', 4, ground=False, wall=False)
def edge(s, k):
    """Two metres of a floor that broke off."""
    lo, hi = [(.10, .42), (.18, .60), (.10, .30), (.25, .58)][k - 1]
    n, t = 15, .22
    xs = np.linspace(-1, 1, n)
    xs[1:-1] += s.r.uniform(-.35, .35, n - 2) * 2 / n
    z = wander(s.r, n, lo, hi, .45)
    z[0], z[-1] = s.r.uniform(.2, .32, 2)
    skin = .045                                   # screed and tiles let go before the slab does
    a, b, c, d = (np.clip(z + s.r.uniform(-u, v, n), .06, .62) for u, v in ((.13, -.03), (.02, .02), (.02, .09), (.12, .03)))
    a = np.minimum(a, b - .015)
    ya = -skin * .9
    rows = [[(x, 0, 0), (x, 0, p), (x, ya, p + .008), (x, ya - .004, q), (x, -t * s.r.uniform(.42, .68), r), (x, -t, w), (x, -t, 0)] for x, p, q, r, w in zip(xs, a, b, c, d)]
    s.loft(rows, lambda i, j: {0: 'tiles' if k % 2 else 'parquet', 1: 'concrete', 2: 'rubble', 3: 'rubble', 4: 'rubble', 5: 'plaster'}.get(j, 'concrete'),
           {'tiles': '#e8e2d6', 'parquet': '#d8cdbd', 'concrete': CON, 'rubble': CORE, 'plaster': '#e4ded2'}, drop=lambda q, m: m.z < -.9 and q.z < .001, soft=22)
    for x in np.linspace(-.85, .85, 7) + s.r.uniform(-.07, .07, 7):
        if s.r.random() < .82:
            rebar(s, (x, -t * .62, float(np.interp(x, xs, np.minimum(c, d))) - .02), (s.r.normal(0, .18), s.r.uniform(-.1, .1), 1), s.r.uniform(.10, .46), .7, .010, 4, drop=s.r.uniform(.2, 1.3))


@series('top', 'ruin', 4, ground=False, wall=False)
def top(s, k):
    """The broken head of a wall: brick stepping up, plaster ending lower, a mortar bed on every step."""
    shape = [[.55, .62, .40, .30, .20, .12, .25, .42], [1.25, 1.0, .72, .80, .45, .30, .18, .12], [.15, .22, .50, .95, 1.10, .70, .35, .20], [.30, .18, .12, .28, .60, .52, .85, .60]][k - 1]
    d = .125
    xs = [-1.0]
    while xs[-1] < .88:
        xs.append(min(1.0, xs[-1] + s.r.uniform(.12, .27)))
    xs[-1] = 1.0
    prof = []
    for a, b in zip(xs, xs[1:]):
        h = round(float(np.interp((a + b) / 2, np.linspace(-1, 1, 8), shape)) / .095) * .095 + .01
        h = max(.10, h)
        g = s.r.uniform(-.022, .022, 2)
        prof += [(a + .010 * s.r.random(), h + g[0]), (b - .010 * s.r.random(), h + g[1])]
    # core
    n = len(prof)
    e = s.r.uniform(-.020, .004, (n, 2))
    rows = [[(x, 0, d - .018), (x, y, d - .018 + a), (x, y + s.r.uniform(-.02, .025), s.r.uniform(-.03, .03)), (x, y, -d + .018 - b), (x, 0, -d + .018)] for (x, y), (a, b) in zip(prof, e)]
    s.loft(rows, lambda i, j: 'brick' if j in (0, 3) or i % 2 else 'rubble', {'brick': '#e2d6ca', 'rubble': CORE}, end='brick', drop=lambda q, m: m.y < -.9 and q.y < .001, soft=22)
    # plaster on both faces, up to a line of its own
    for g in (1, -1):
        m = 13
        x = np.linspace(-1, 1, m)
        lim = np.interp(x, *zip(*[(a, b) for a, b in prof]))
        y = np.minimum(lim - .015, np.interp(x, np.linspace(-1, 1, 8), shape) * s.r.uniform(.45, .85) + s.r.uniform(-.06, .10, m))
        y = np.maximum(y, .05)
        s.loft([[(a, 0, g * (d - .02)), (a, b, g * (d - .02)), (a, b - .006, g * d), (a, 0, g * d)] for a, b in zip(x, y)], 'plaster', '#fbf6ec', end='plaster', soft=25,
               drop=lambda q, w: (w.y < -.9 and q.y < .001) or abs(q.z) < d - .019, tag='tint')
    # loose bricks still sitting on it, a bar or two
    for i in s.r.choice(np.arange(n // 2), 2, replace=False):
        (a, h), (b, h2) = prof[2 * i], prof[2 * i + 1]
        brick(s, ((a + b) / 2, (h + h2) / 2 + .04, s.r.uniform(-.03, .03)), (0, s.r.uniform(-.5, .5), s.r.uniform(-.1, .1)))
    if k in (2, 4):
        i = max(range(0, n, 2), key=lambda i: prof[i][1])
        x, h = (prof[i][0] + prof[i + 1][0]) / 2, prof[i][1]
        rebar(s, (x, h - .03, .03), (.15, 1, .1), .42, .5, .011, 4, drop=1.6)
        rebar(s, (x + .05, h - .03, -.04), (-.1, 1, -.1), .30, .5, .011, 4, drop=1.2)


@series('chunk', 'ruin', 6)
def chunk(s, k):
    """Lumps: three of slab, two of brickwork, one with its tiles still on."""
    if k in (1, 2, 3, 6):
        w, d, t = [(.85, .62, .20), (.55, .48, .22), (.36, .30, .18), 0, 0, (.62, .55, .16)][k - 1]
        rot = [(.10, .3, -.16), (-.42, 1.0, .20), (.2, .5, .55), 0, 0, (.32, .2, .10)][k - 1]
        s.plate(outline(s.r, w, d, 8 if k < 3 else 7, .16), t, (0, t * .92 + .04, 0), rot, 'tiles' if k == 6 else 'concrete', 'rubble', {'concrete': CON, 'rubble': CORE, 'tiles': '#ece6da'}, rough=.055, under='concrete')
        M = V((0, t * .5, 0))
        for i in range([3, 2, 1, 0, 0, 2][k - 1]):
            a = s.r.uniform(-.6, .6) + (0 if i % 2 else math.pi)
            rebar(s, M + V((math.cos(a) * w * .38, 0, math.sin(a) * d * .38)), (math.cos(a), .15, math.sin(a)), s.r.uniform(.14, .34), .8, .009, 4, drop=.7)
    else:
        # brickwork: courses, half bond, mortar between, the outline stepped
        n, rows = (3, 4) if k == 4 else (2, 3)
        s.T = __import__('bl_mesh').place((0, .02, 0), (-1.25, .4, .12) if k == 4 else (.12, -.5, .35))
        L, H, D = .205, .085, .20
        for j in range(rows):
            lo, hi = (0 if j < rows - 1 else 1), n - (1 if j in (0, rows - 1) and k == 4 else 0)
            for i in range(lo, hi):
                x = (i - n / 2 + (.5 if j % 2 else 0) + .5) * L
                s.box((L - .012, H - .012, D + s.r.uniform(-.012, .012)), (x, (j + .5) * H, 0), layer='brick', tint='#e6dace', jag=.005, bevel=.006 if k == 5 else 0, soft=20)
            s.box((L * (hi - lo) - .02, H * .98, D - .028), (((lo + hi) / 2 - n / 2 + (.5 if j % 2 else 0)) * L, (j + .5) * H + H * .06, 0), layer='rubble', tint='#ffffff', jag=.006, soft=20)
    ground(s)


def ground(s, sink=.0):
    """Lets a tumbled piece rest on y = 0."""
    p = np.array(s.pos)
    p[..., 1] -= p[..., 1].min() + sink
    if sink:
        p[..., 1] = np.maximum(p[..., 1], 0)
    s.pos = [[tuple(c) for c in t] for t in p]


@series('slab', 'ruin', 3)
def slab_(s, k):
    """Floor plates that came down."""
    w, d, rot = [(2.2, 1.5, (.05, 0, .10)), (1.6, 1.25, (-.20, 0, -.05)), (1.2, .95, (.03, .3, -.26))][k - 1]
    t = .16
    o = outline(s.r, w, d, 13, .10)
    s.plate(o, t, (0, .3, 0), rot, ['parquet', 'concrete', 'tiles'][k - 1], 'rubble', {'concrete': CON, 'rubble': CORE, 'tiles': '#e8e2d6', 'parquet': '#d2c6b6'}, rough=.07, under='concrete')
    M = __import__('bl_mesh').place((0, .3, 0), rot)
    for x, z in o:
        if s.r.random() < .62:
            v = V((x, 0, z)).normalized()
            q = M @ V((x * .93, -t * .55, z * .93))
            rebar(s, q, (v.x, .05, v.z), s.r.uniform(.15, .5), .7, .011, 4, drop=s.r.uniform(.1, 1.0))
    p = np.array(s.pos)
    p[..., 1] = np.maximum(p[..., 1] - np.percentile(p[..., 1], 1.5), 0)
    s.pos = [[tuple(c) for c in t] for t in p]


@series('rebar', 'ruin', 3)
def rebar_(s, k):
    """A column's bars standing out of what is left of it."""
    n, h, w = [(6, .75, .13), (4, 1.1, .10), (8, .5, .16)][k - 1]
    lean = V((s.r.uniform(-.3, .3), 1, s.r.uniform(-.3, .3)))
    lump(s, (w * 2 + .16, .13, w * 2 + .14), (0, .10, 0), 7, rot=(0, .3, 0), rough=.3)
    for i in range(n):
        a = i / n * 2 * math.pi + .4
        x, z = math.cos(a) * w, math.sin(a) * w
        hh = h * s.r.uniform(.55, 1)
        v = V((x, 0, z))
        pts = [(x, .02, z)]
        q, d = V(pts[0]), V((0, 1, 0))
        for j in range(4):
            d = (d + (lean - V((0, 1, 0))) * .35 + v * .7 * j / 3 + V(s.r.normal(0, .10, 3))).normalized()
            if j == 3 and s.r.random() < .5:
                d = (d + v.normalized() * 1.2 + V((0, -.8, 0))).normalized()
            q = q + d * hh / 4
            pts.append(tuple(q))
        s.tube(pts, .012, 4, tint=RUST)
    for y in ((.24,) if k == 3 else (.22, .40)):  # stirrups
        c = [(math.cos(a) * w * 1.12 + lean.x * y * .3, y + .02 * math.sin(a * 2), math.sin(a) * w * 1.12 + lean.z * y * .3) for a in np.linspace(.4, 2 * math.pi + .4, 7)]
        s.tube(c, .008, 3, tint=RUST)
    s.pos = [[(x, max(0, y), z) for x, y, z in t] for t in s.pos]


@series('heap', 'ruin', 2)
def heap(s, k):
    """What a wall turns into."""
    R, H = [(1.3, .62), (1.05, .74)][k - 1]
    n, rings = 14, 4
    ph = s.r.random(3) * 9
    shape = lambda a: R * (.80 + .20 * noise.noise((math.cos(a) * 1.3 + ph[0], math.sin(a) * 1.3, 0)) + .06 * math.sin(a * 5))
    hill = lambda x, z: max(0, H * max(0, 1 - math.hypot(x, z) / shape(math.atan2(z, x))) ** 1.15 * (1 + .5 * noise.noise((x * 2.1 + ph[1], z * 2.1, 1))))
    import bmesh
    bm = bmesh.new()
    rows = []
    for j in range(1, rings + 1):
        row = []
        for i in range(n):
            a = (i + .5 * (j % 2)) / n * 2 * math.pi
            q = shape(a) * j / rings * (1 + s.r.uniform(-.07, .07) * (j < rings))
            x, z = math.cos(a) * q, math.sin(a) * q
            row.append(bm.verts.new((x, 0 if j == rings else hill(x, z) + s.r.uniform(-.03, .05), z)))
        rows.append(row)
    c = bm.verts.new((0, H * .95, 0))
    for i in range(n):
        bm.faces.new((c, rows[0][(i + 1) % n], rows[0][i]))
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.normal_update()
    if c.normal.y < 0:
        for f in bm.faces:
            f.normal_flip()
    s.add(bm, 'rubble', '#f2ece2', soft=30, close=False)
    for i in range(9):
        a, q = s.r.uniform(0, 2 * math.pi), R * math.sqrt(s.r.uniform(.02, .75))
        x, z = math.cos(a) * q, math.sin(a) * q
        w = s.r.uniform(.24, .60) * (1.15 - q / R * .5)
        lump(s, (w, s.r.uniform(.10, .18), w * s.r.uniform(.6, .95)), (x, hill(x, z) + .07, z), 6, s.r.choice(['concrete', 'concrete', 'plaster']), (z / R * .7 + s.r.normal(0, .3), s.r.uniform(0, 6), -x / R * .7 + s.r.normal(0, .3)))
    for i in range(13):
        a, q = s.r.uniform(0, 2 * math.pi), R * math.sqrt(s.r.uniform(.05, .95))
        x, z = math.cos(a) * q, math.sin(a) * q
        brick(s, (x, hill(x, z) + .035, z), s.r.uniform(-.6, .6, 3) + np.array([0, s.r.uniform(0, 3), 0]))
    for i in range(3):
        a = s.r.uniform(0, 2 * math.pi)
        x, z = math.cos(a) * R * .3, math.sin(a) * R * .3
        rebar(s, (x, hill(x, z), z), (math.cos(a) * .9, .9, math.sin(a) * .9), s.r.uniform(.45, .75), .7, .011, 4, drop=1.0)
    s.box((1.25, .035, .10), (R * .12, H * .72, R * .25), (.28, .7, -.42), 'wood', WOOD, cuts=2, jag=.008)
    if k == 1:
        s.box((.95, .03, .12), (-R * .40, H * .5, R * .05), (.1, 2.2, .45), 'wood', WOOD, cuts=1, jag=.008)
    p = np.array(s.pos)
    p[..., 1] = np.maximum(p[..., 1], 0)
    s.pos = [[tuple(c) for c in t] for t in p]


# roof -----------------------------------------------------------------------
@piece('roof')
def ac_roof(s):
    w, h, d, y = 1.2, .80, 1.0, .10
    for x in (-.42, .42):
        s.box((.10, y, d + .10), (x, 0, 0), layer='concrete', tint='#cfc9be', foot=True)
    PAINT = '#f1eee6'
    s.box((w, h, d), (0, y, 0), layer='metal', tint=PAINT, foot=True, bevel=.02, drop=lambda c, m: m.y > .95)
    # the lid: a square that turns into the fan's round mouth
    import bmesh
    n, r, t = 16, .37, y + h
    bm = bmesh.new()
    sq, ci, lip, well = [], [], [], []
    for i in range(n):
        a = i / n * 2 * math.pi + math.pi / 4
        c, q = math.cos(a), math.sin(a)
        k = 1 / max(abs(c), abs(q))
        sq.append(bm.verts.new((c * k * (w / 2 - .02), t, q * k * (d / 2 - .02))))
        ci.append(bm.verts.new((c * (r + .035), t, q * (r + .035))))
        lip.append(bm.verts.new((c * r, t + .07, q * r)))
        well.append(bm.verts.new((c * (r - .02), t - .16, q * (r - .02))))
    for A, B in ((sq, ci), (ci, lip), (lip, well)):
        for i in range(n):
            bm.faces.new((A[i], B[i], B[(i + 1) % n], A[(i + 1) % n]))
    bm.faces.new(well[::-1]).material_index = 0
    for f in bm.faces:
        f.material_index = LI['metal'] if len(f.verts) > 4 else LI['metal']
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    if bm.faces[0].normal.y < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    s.add(bm, None, {'metal': PAINT}, close=False)
    for i in range(4):
        a = i * math.pi / 2 + .3
        s.box((.27, .006, .13), (math.cos(a) * .19, t - .07, math.sin(a) * .19), (.38 * math.cos(0), -a, 0), 'metal', '#6d6a64', two=False)
    s.lathe([(.075, -.03), (.075, .035), (0, .045)], 8, (0, t - .06, 0), tint='#8a867e')
    for q in (.22,):                          # the guard, pressed in on one side
        ring = [(math.cos(a) * q, t + .078 - .04 * max(0, math.cos(a - .8)) * q / .25, math.sin(a) * q) for a in np.linspace(0, 2 * math.pi, 11)]
        s.tube(ring, .007, 3, tint='#a8a49b', caps=False)
    for i in range(4):
        a = i * math.pi / 4 + .2
        s.bar((-math.cos(a) * r, t + .075, -math.sin(a) * r), (math.cos(a) * r, t + .075, math.sin(a) * r), .010, tint='#a8a49b')
    # coil louvres on the front, a service panel hanging by one screw
    for i in range(7):
        s.box((.62, .012, .035), (-.22, y + .12 + i * .092, d / 2 + .008), (.6, 0, s.r.normal(0, .012)), 'metal', '#b9b5ab', drop=lambda c, m: m.z < -.5 or abs(m.x) > .9)
    s.box((.64, .66, .006), (-.22, y + .395, d / 2 + .001), layer='metal', tint='#2c2a27', drop=lambda c, m: m.z < .5)
    s.box((.36, .58, .014), (.385, y + .37, d / 2 + .035), (-.07, .10, -.13), 'metal', '#d9d4c8', bevel=.005)
    s.tube([(w / 2, .32, .2), (w / 2 + .14, .30, .2), (w / 2 + .18, .06, .22), (w / 2 + .20, .03, .52)], .028, 6, 'concrete', '#cfc8ba', soften=1)


@piece('roof', span=.4)
def vent_pipe(s):
    tint = '#d3cfc6'
    s.lathe([(.20, 0), (.19, .02), (.09, .07), (.075, .10)], 10, tint='#b0aba1', layer='metal')
    s.lathe([(.068, .05), (.068, .72), (.060, .72)], 10, bend=lambda p: (p.x + .03 * p.y ** 2, p.y, p.z), tint=tint)
    for i in range(3):
        a = i * 2.1
        s.bar((.016 + math.cos(a) * .066, .68, math.sin(a) * .066), (.02 + math.cos(a) * .085, .80, math.sin(a) * .085), .012, tint=IRON)
    s.lathe([(0, .88), (.05, .865), (.145, .79), (.14, .782), (0, .83)], 10, (.02, 0, 0), (.08, 0, -.06), tint=tint)


@piece('roof', span=.4)
def vent_mushroom(s):
    s.box((.62, .22, .62), (0, 0, 0), layer='concrete', tint=CON, foot=True, bevel=.02)
    s.lathe([(.22, .20), (.21, .42), (.24, .42)], 12, tint='#bdb8ae', layer='metal')
    s.lathe([(0, .60), (.12, .585), (.26, .53), (.335, .44), (.335, .40), (.30, .40), (.22, .47), (0, .49)], 14, (0, 0, 0), (.05, 0, .07), 'metal', '#d8d4ca', soft=40,
            bend=lambda p: (p.x, p.y - .10 * max(0, 1 - ((p.x - .20) ** 2 + (p.z - .12) ** 2) / .022), p.z))


@piece('roof')
def duct(s):
    """Sheet duct: up out of the roof, over, along on feet, the far end crushed."""
    w, h = .40, .32
    path = [(-1.25, .0, 0), (-1.25, .34, 0), (-1.17, .47, 0), (-1.02, .52, 0), (-.40, .52, 0), (.35, .52, 0), (.80, .48, 0), (1.25, .30, 0)]
    tilt = [0, 0, math.pi / 4, math.pi / 2, math.pi / 2, math.pi / 2, math.pi / 2 + .25, math.pi / 2 + .45]
    rows = []
    for i, ((x, y, z), a) in enumerate(zip(path, tilt)):
        n = V((-math.cos(a), math.sin(a), 0))     # across the duct, upwards on the level run
        q = .55 if i == len(path) - 1 else .97 if i == 4 else 1
        c = V((x, y, z))
        rows.append([c + n * h / 2 * q + V((0, 0, -w / 2)), c + n * h / 2 * q * (.8 if q < .9 else 1) + V((0, 0, w / 2)), c - n * h / 2 + V((0, 0, w / 2)), c - n * h / 2 + V((0, 0, -w / 2))])
    s.loft(rows, 'metal', '#e6e3dc', ends=True, end='metal', soft=35)
    for i in (1, 3, 4, 5, 6):                     # flanges
        x, y, z = path[i]
        s.box((.030, h + .055, w + .055), (x, y, z), (0, 0, math.pi / 2 - tilt[i]), 'metal', '#c9c5bc', bevel=0)
    s.box((.56, .07, .56), (-1.25, 0, 0), layer='concrete', tint=CON, foot=True, bevel=.012)
    for x in (-.55, .45):
        for z in (-.17, .17):
            s.bar((x, 0, z), (x, .36, z), .032, tint=RUST)
        s.bar((x, .355, -.23), (x, .355, .23), .036, tint=RUST, ends=True)
        s.box((.16, .04, .56), (x, 0, 0), layer='concrete', tint='#d5cfc4', foot=True)
    s.box((.36, .012, .30), (-.02, .688, .0), (.02, .12, .015), 'sheet', '#a8a298', bevel=.004)


@piece('roof')
def skylight(s):
    w, d, h, rise = 1.5, 1.2, .30, .34
    t = .11
    for z in (-1, 1):
        s.box((w, h, t), (0, 0, z * (d - t) / 2), layer='concrete', tint=CON, foot=True, bevel=.012)
        s.box((t, h, d - 2 * t), (z * (w - t) / 2, 0, 0), layer='concrete', tint=CON, foot=True, bevel=.012)
    s.box((w - .1, .01, d - .1), (0, .05, 0), layer='metal', tint='#121211', drop=lambda c, m: m.y < .5)
    A = '#bab6ad'
    top = h + rise
    x1, z1 = w / 2 - .04, d / 2 - .04
    s.bar((-x1, top, 0), (x1, top, 0), .05, tint=A, ends=True)
    for z in (-z1, z1):
        s.bar((-x1, h + .015, z), (x1, h + .015, z), .045, tint=A, ends=True)
    xs = np.linspace(-x1, x1, 4)
    for i, x in enumerate(xs):
        for z in (-z1, z1):
            if i == 2 and z > 0:                  # this one has dropped in
                s.bar((x, top - .02, .03), (x - .16, .12, z * .55), .032, tint=A, ends=True)
                continue
            s.bar((x, h + .02, z), (x, top, 0), .032, tint=A)
    G = '#5d6a74'
    m = lambda u, v, g: V((-x1 + 2 * x1 * u, h + .035 + (rise - .02) * v, g * z1 * (1 - v)))
    glass = [(-1, [(.02, .02), (.32, .02), (.32, .97), (.02, .97)]), (-1, [(.35, .02), (.65, .02), (.65, .30), (.52, .55), (.44, .22), (.35, .62)]), (-1, [(.68, .02), (.98, .02), (.98, .97), (.86, .97), (.80, .45), (.68, .72)]),
             (1, [(.02, .02), (.32, .02), (.32, .97), (.20, .97), (.17, .50), (.02, .68)]), (1, [(.35, .02), (.50, .02), (.35, .40)]), (1, [(.98, .02), (.98, .80), (.90, .35), (.80, .02)])]
    import bmesh
    for g, q in glass:
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(m(u, v, g)) for u, v in q])
        s.add(bm, 'metal', G, two=True, close=False)
    s.box((.30, .02, .24), (.32, .10, .16), (.5, .4, .3), 'metal', G)


@piece('roof', span=1.0)
def stairhouse(s):
    """The hut where the stairs come out: a door left open, the roof's lip broken."""
    w, h, t = 2.6, 2.2, .18
    P = '#f6f1e8'
    dx0, dx1, dh = -.35, .60, 1.98               # the doorway
    side = lambda size, at, **k: s.box(size, at, layer='plaster', tint=P, foot=True, drop=lambda c, m: abs(m.y) > .9, tag='tint', **k)
    side((w, h, t), (0, 0, -(w - t) / 2), cuts=2)
    side((t, h, w - 2 * t), (-(w - t) / 2, 0, 0), cuts=2)
    side((t, h, w - 2 * t), ((w - t) / 2, 0, 0), cuts=2)
    z = (w - t) / 2
    side((dx0 + w / 2, h, t), ((dx0 - w / 2) / 2, 0, z), cuts=2)
    side((w / 2 - dx1, h, t), ((dx1 + w / 2) / 2, 0, z), cuts=2)
    s.box((dx1 - dx0, h - dh, t), ((dx0 + dx1) / 2, dh, z), layer='plaster', tint=P, foot=True, tag='tint')
    s.box((w - .3, .01, w - .3), (0, .012, 0), layer='concrete', tint='#3a3733', drop=lambda c, m: m.y < .5)
    s.box((w - .3, .01, w - .3), (0, h - .02, 0), layer='concrete', tint='#2a2825', drop=lambda c, m: m.y > -.5)
    # roof slab with a chipped rim, a gutter lip, tar on top
    n = 12
    r = 1.44
    pts = []
    for i in range(4):
        a, b = [(-r, -r), (r, -r), (r, r), (-r, r)][i], [(r, -r), (r, r), (-r, r), (-r, -r)][i]
        for j in range(4):
            u = (j + (s.r.uniform(-.25, .25) if j else 0)) / 4
            q = np.array(a) + (np.array(b) - np.array(a)) * u
            pts.append(tuple(q * (1 - (s.r.uniform(.01, .055) if s.r.random() < .4 else 0))))
    pts[8] = (r - .22, r - .05)
    pts.insert(8, (r - .03, r - .24))
    s.plate(pts, .16, (0, h + .16, 0), layer='concrete', side='concrete', tint=CON, soft=20)
    s.box((2 * r - .22, .035, 2 * r - .22), (-.02, h + .155, -.02), layer='roof', tint='#f2eee6', foot=True, bevel=.02, drop=lambda c, m: m.y < -.9)
    # door frame, the leaf ajar and bent
    F, D = '#8d8a83', '#a9a69d'
    for x in (dx0 + .025, dx1 - .025):
        s.box((.05, dh, .10), (x, 0, z + .06), layer='metal', tint=F, foot=True)
    s.box((dx1 - dx0, .05, .10), ((dx0 + dx1) / 2, dh - .05, z + .06), layer='metal', tint=F, foot=True)
    s.box((dx1 - dx0 + .3, .12, .35), ((dx0 + dx1) / 2, 0, w / 2 + .17), layer='concrete', tint=CON, foot=True, bevel=.015)
    from bl_mesh import place
    keep = s.T
    s.T = place((dx0 + .05, .125, w / 2 + .01), (0, -1.05, 0))
    lw = dx1 - dx0 - .10
    s.box((lw, dh - .16, .045), (lw / 2, 0, 0), layer='metal', tint=D, foot=True, cuts=3, bend=lambda p: (p.x, p.y, p.z + .10 * max(0, p.y - 1.1) ** 2 * max(0, p.x + .2)))
    for y in (.22, 1.02):
        s.box((lw - .22, .62, .012), (lw / 2, y, .024), layer='metal', tint='#95928a', foot=True, drop=lambda c, m: m.z < -.5)
        s.box((lw - .22, .62, .012), (lw / 2, y, -.024), layer='metal', tint='#95928a', foot=True, drop=lambda c, m: m.z > .5)
    s.bar((lw - .09, .92, .03), (lw - .09, .92, .085), .02, tint=IRON)
    s.bar((lw - .10, .92, .08), (lw - .22, .92, .08), .02, tint=IRON, ends=True)
    s.T = keep
    # louvre on the side
    s.box((.03, .42, .55), (-w / 2 - .005, 1.45, .35), layer='metal', tint='#3b3936', foot=True)
    for i in range(5):
        s.box((.05, .010, .55), (-w / 2 - .02, 1.49 + i * .08, .35), (0, 0, .55), 'metal', GREY)
    s.tube([(w / 2 + .05, 2.18, .9), (w / 2 + .05, .22, .9), (w / 2 + .16, .10, .9), (w / 2 + .30, .06, .92)], .038, 7, tint='#c2beb5')


@piece('roof')
def solar_heater(s):
    """Two flat collectors and a tank lying above them, as on every roof here."""
    a = math.radians(36)
    ca, sa = math.cos(a), math.sin(a)
    x0, L_ = .52, 1.75
    foot, head = V((0, .22, .92)), V((0, .22 + sa * L_, .92 - ca * L_))
    from bl_mesh import place
    for g in (-1, 1):
        s.T = place((g * x0, (foot.y + head.y) / 2, (foot.z + head.z) / 2), (a, 0, 0))
        s.box((.96, .085, L_), (0, 0, 0), layer='metal', tint='#d2cfc7', bevel=.010)
        s.box((.885, .010, L_ - .075), (0, .0405, 0), layer='metal', tint='#39424a', drop=lambda c, m: m.y < .5, cuts=1)
        for i in (-1, 0, 1):
            s.box((.012, .004, L_ - .09), (i * .22, .0475, 0), layer='metal', tint='#5a636a', drop=lambda c, m: m.y < .5)
        if g > 0:                                 # this one was hit
            for b, n in ((.2, .34), (1.4, .28), (2.3, .40), (3.6, .30), (4.7, .36), (5.6, .25)):
                q = V((-.10 + math.cos(b) * n, .049, .25 + math.sin(b) * n))
                s.bar((-.10, .049, .25), q, .010, .002, tint='#b9bfc2')
            s.lathe([(.05, .0485), (0, .0485)], 7, (-.10, 0, .25), tint='#101112')
    s.T = place()
    # tank
    ty, tz, r = head.y + .22, head.z - .12, .27
    s.lathe([(0, -.98), (.17, -.975), (r - .02, -.955), (r, -.925), (r, -.35), (r, .35), (r, .925), (r - .02, .955), (.17, .975), (0, .98)], 12, (0, ty, tz), (0, 0, math.pi / 2), 'metal', '#fbf8f0')
    for x in (-.55, .55):
        s.lathe([(r + .008, -.022), (r + .008, .022)], 12, (x, ty, tz), (0, 0, math.pi / 2), tint=RUST, soft=60)
    # stand
    for x in (-.88, .88):
        s.bar((x, 0, tz), (x, ty - .10, tz), .038, tint=RUST)
        s.bar((x, 0, .92), (x, foot.y - .03, .92), .038, tint=RUST)
        s.bar((x, .05, tz), (x, foot.y - .06, .90), .030, tint=RUST)
        s.bar((x, foot.y - .06, .94), (x, head.y - .05, head.z), .034, tint=RUST)
    s.bar((-.88, .45, tz), (.88, ty - .25, tz), .024, .010, tint=RUST)
    s.bar((-.92, ty - r - .015, tz), (.92, ty - r - .015, tz), .036, tint=RUST, ends=True)
    # pipes, one shaken loose
    s.tube([(1.0, foot.y + .03, .88), (1.10, foot.y + .02, .84), (1.12, .60, .2), (1.10, ty - .12, tz + .06), (.96, ty - .12, tz)], .020, 6, tint='#a59a88')
    s.tube([(-.96, ty + .05, tz), (-1.08, ty + .02, tz + .05), (-1.14, .70, tz + .20), (-1.20, .05, tz + .32), (-1.12, .025, .3)], .018, 6, 'concrete', '#6f6a61')


@piece('roof')
def water_tank(s):
    r, y, h = .55, .62, 1.15
    s.lathe([(0, y), (r, y), (r + .012, y + .012), (r, y + .03), (r, y + .36), (r + .014, y + .39), (r, y + .42), (r, y + .77), (r + .014, y + .80), (r, y + .83), (r, y + h - .02), (r + .015, y + h), (r - .02, y + h + .02), (.12, y + h + .13), (0, y + h + .13)],
            13, layer='metal', tint='#e9e5dc', soft=40, bend=lambda p: (p.x * (1 - .10 * math.exp(-((p.y - 1.15) ** 2 + (math.atan2(p.z, p.x) - .9) ** 2) / .08)), p.y, p.z * (1 - .10 * math.exp(-((p.y - 1.15) ** 2 + (math.atan2(p.z, p.x) - .9) ** 2) / .08))))
    s.lathe([(.20, y + h + .10), (.20, y + h + .165), (.18, y + h + .175), (0, y + h + .18)], 10, (.10, -.02, .12), (.10, 0, .06), 'metal', '#c8c3b8')
    q = r * .78
    c = [(-q, -q), (q, -q), (q, q), (-q, q)]
    for (a, b), (d, e) in zip(c, c[1:] + c[:1]):
        s.bar((a, 0, b), (a, y, b), .05, tint=RUST)
        s.box((.13, .02, .13), (a, 0, b), layer='metal', tint=RUST, foot=True)
        s.bar((a, y - .03, b), (d, y - .03, e), .05, tint=RUST)
        s.bar((a, .06, b), (d, y - .10, e), .024, .010, tint=RUST)
    s.tube([(r - .03, y + .12, 0), (r + .13, y + .12, 0), (r + .17, y + .02, 0), (r + .17, .06, 0), (r + .30, .03, .05), (r + .62, .03, .10)], .024, 5, tint='#8f8a80')
    s.tube([(-.2, y + h + .05, -.38), (-.2, y + h + .20, -.38), (-.2, y + h + .22, -.60), (-.2, y + .5, -.62), (-.2, .02, -.62)], .018, 5, tint='#8f8a80')


@piece('roof', span=.5)
def dish(s):
    s.box((.42, .09, .42), (0, 0, 0), layer='concrete', tint=CON, foot=True, bevel=.012)
    s.tube([(0, .05, 0), (0, .62, 0)], .028, 7, tint=RUST)
    from bl_mesh import place
    s.T = place((0, .70, .05), (math.radians(52), .3, 0))
    R = .46
    s.lathe([(0, 0), (.16, .016), (.31, .060), (R, .132)], 16, layer='metal', tint='#f4f1ea', soft=60, two=True,
            bend=lambda p: (p.x, p.y + .07 * max(0, 1 - ((p.x - .36) ** 2 + (p.z + .22) ** 2) / .05), p.z * 1.08))
    s.lathe([(R - .004, .128), (R + .008, .131), (R + .004, .142)], 16, layer='metal', tint='#d6d2c8', soft=60, two=True, bend=lambda p: (p.x, p.y + .07 * max(0, 1 - ((p.x - .36) ** 2 + (p.z + .22) ** 2) / .05), p.z * 1.08))
    s.box((.16, .07, .16), (0, -.045, 0), layer='metal', tint=IRON, bevel=.01)
    s.bar((0, .02, R * 1.0), (0, .44, .16), .018, tint=IRON)
    s.lathe([(.022, 0), (.028, .03), (.028, .10), (0, .11)], 7, (0, .50, .10), (math.pi - .35, 0, 0), 'metal', '#dad6cc')
    s.T = place()
    s.tube([(.02, .6, .02), (.06, .35, .05), (.05, .10, .10), (.20, .015, .30), (.55, .012, .38)], .008, 4, 'concrete', '#4a4742')


@piece('roof', span=.4)
def antenna(s):
    """An old television aerial, half its rods lost, leaning on one stay."""
    s.box((.30, .10, .30), (0, 0, 0), layer='concrete', tint=CON, foot=True, bevel=.012)
    lean = lambda y: V((.055 * y + .012 * y * y, y, .02 * y))
    s.tube([lean(y) for y in (.05, .8, 1.6, 2.3)], .018, 6, tint=RUST)
    for y, n, ln, a0 in ((2.12, 8, .92, .25), (1.62, 5, .62, -.5)):
        c = lean(y)
        d = V((math.cos(a0), .05 if n == 8 else -.10, math.sin(a0)))
        o = V((-math.sin(a0), 0, math.cos(a0)))
        s.bar(c - d * ln * .5, c + d * ln * .5, .018, tint='#b4b0a7', ends=True)
        for i in range(n):
            if (n, i) in ((8, 4), (5, 2)):
                continue
            t, q = (i / (n - 1) - .5) * ln * .96, .30 - .012 * i
            k = .10 if (n, i) in ((8, 1), (5, 4)) else 0
            for g in (-1, 1):
                m = c + d * t
                s.bar(m, m + o * g * q + V((0, -k * (g > 0) * 1.6, 0)), .011, tint='#c4c0b6')
    for g in ((-.75, .02, .45), (.70, .02, .55)):
        s.bar(lean(1.45), g, .006, tint=IRON)


@piece('roof', span=.6)
def chimney(s):
    h, w = 1.22, .70
    n = 9
    prof = [(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2), (-w / 2, w / 2)]
    ys = np.r_[0, np.sort(s.r.uniform(.1, h - .1, 3)), h]
    s.loft([[(x * (1 + .008 * s.r.normal()), y, z * (1 + .008 * s.r.normal())) for x, z in prof] for y in ys], 'brick', '#f0e6da', ends=False)
    p = np.array(s.pos)                           # an open loft may come out inside out
    if (np.cross(p[0, 1] - p[0, 0], p[0, 2] - p[0, 0]) @ (p[0].mean(0) * (1, 0, 1))) < 0:
        s.pos, s.uv, s.col = ([t[::-1] for t in q] for q in (s.pos, s.uv, s.col))
    # render left on the lower part
    for rot in range(4):
        m = 7
        x = np.linspace(-w / 2 - .012, w / 2 + .012, m)
        y = wander(s.r, m, .12, .62, .5)
        a = rot * math.pi / 2
        s.loft([[(q, 0, w / 2), (q, v, w / 2 - .004), (q, v - .008, w / 2 + .014), (q, 0, w / 2 + .014)] for q, v in zip(x, y)], 'plaster', '#f2ece2', rot=(0, a, 0), end='plaster', drop=lambda c, k: k.z < -.8 or k.y < -.9, soft=25)
    o = [(-.43, -.43), (0, -.44), (.43, -.43), (.44, .05), (.43, .27), (.25, .43), (-.1, .42), (-.43, .43)]
    s.plate(o, .11, (0, h + .11, 0), side='concrete', tint=CON, soft=20, rough=.012)
    s.box((.34, .02, .34), (0, h + .105, 0), layer='metal', tint='#0f0e0e', foot=True, drop=lambda c, m: m.y < .5)
    for x, z in ((-.19, 0), (.19, 0)):
        s.box((.05, .14, .42), (x, h + .10, z), layer='brick', tint='#cfc3b6', foot=True, jag=.004)
    for z in (-.19, .19):
        s.box((.34, .14, .05), (0, h + .10, z), layer='brick', tint='#cfc3b6', foot=True, jag=.004)
    s.lathe([(.10, .10), (.092, .40), (.115, .42), (.10, .43), (.075, .42), (.07, .15)], 9, (-.06, h, .03), (.03, 0, .06), 'brick', '#f2dccb', soft=60)
    brick(s, (.52, .05, .30), (.1, .6, 0))
    brick(s, (.42, .045, .50), (0, 2.1, .1))


@piece('roof', span=.4)
def roof_junk(s):
    """A pallet, a bucket, a chair that somebody used to smoke on."""
    from bl_mesh import place
    W = WOOD
    s.T = place((-.45, .0, -.05), (0, .22, 0))
    for z in (-.38, 0, .38):
        s.box((1.15, .022, .10), (0, 0, z), layer='wood', tint=W, foot=True)
        for x in (-.5, 0, .5):
            s.box((.12, .08, .10), (x, .022, z), layer='wood', tint='#c4ab90', foot=True, drop=lambda c, m: abs(m.y) > .9)
    for i, x in enumerate(np.linspace(-.53, .53, 7)):
        if i != 4:
            s.box((.10, .020, .92), (x, .102 + (.012 if i == 5 else 0), 0), (0 if i != 5 else .03, s.r.normal(0, .02), 0), 'wood', W, foot=True, jag=.004)
    s.T = place((-.62, .125, .10), (0, .5, 0))
    s.lathe([(.105, 0), (.145, .27), (.155, .275), (.150, .285), (.135, .27), (.10, .02), (0, .02)], 11, layer='metal', tint='#d6d3ca', soft=60)
    s.tube([(math.cos(a) * .15, .27 - .16 * math.sin(a), math.sin(a) * .15) for a in np.linspace(0, math.pi, 6)], .006, 4, tint=IRON)
    # moulded chair on its back
    s.T = place((.62, .06, .22), (-1.45, -.7, .10))
    k = len(s.pos)
    chair_body(s, '#eeeae0')
    s.T = place()
    rest(s, k)


def rest(s, k):
    """Sets the parts added since `k` down on y = 0."""
    low = min(c[1] for t in s.pos[k:] for c in t)
    s.pos[k:] = [[(x, y - low, z) for x, y, z in t] for t in s.pos[k:]]


def chair_body(s, tint, layer='plaster'):
    """The white plastic garden chair, standing on y = 0, facing +z."""
    s.box((.44, .025, .42), (0, .42, 0), layer=layer, tint=tint, foot=True, bevel=.008, cuts=2, bend=lambda p: (p.x, p.y - .02 * (1 - (p.x / .22) ** 2), p.z))
    for x in (-.19, .19):
        s.bar((x * 1.12, 0, .21), (x, .43, .17), .045, .03, layer, tint, ends=True)
        s.bar((x * 1.15, 0, -.25), (x, .43, -.17), .045, .03, layer, tint, ends=True)
    for x in np.linspace(-.17, .17, 5):
        s.bar((x, .44, -.19), (x * 1.08, .80, -.29), .048, .014, layer, tint)
    s.box((.46, .07, .022), (0, .79, -.295), (-.25, 0, 0), layer, tint, foot=True, bevel=.008)


# indoors: seen from above when a house is cut open ----------------------------
DUST = '#cfc4b3'
OLD = '#a88f74'                                   # darker, varnished wood
STUFF = ('#c9bfae', '#8b8478', '#a39a8c', '#77808a', '#9b8672', '#b8b2a6')


def goods(s, w, d, at, n, tall=(.08, .24), gone=.35, lie=.15):
    """Tins, books and boxes along a board, some gone, some on their side."""
    for i in range(n):
        if s.r.random() < gone:
            continue
        h, a = s.r.uniform(*tall), w / n * s.r.uniform(.6, .95)
        x = at[0] + (i + .5) / n * w - w / 2
        turn = math.pi / 2 if s.r.random() < lie else 0
        s.box((a, h, d * s.r.uniform(.5, .85)), (x, at[1] + (a / 2 if turn else 0), at[2] + s.r.uniform(-.03, .03)), (0, s.r.normal(0, .2), turn), 'concrete', str(s.r.choice(STUFF)), foot=not turn, drop=lambda c, m: m.y < -.9)


def shelf_frame(s, w, h, d, levels, fallen=()):
    for x in (-w / 2 + .015, w / 2 - .015):
        s.box((.03, h, d), (x, 0, 0), layer='wood', tint=OLD, foot=True)
    s.box((w - .06, h - .04, .012), (0, .02, -d / 2 + .008), layer='wood', tint='#8f7a62', foot=True)
    for i, y in enumerate(levels):
        if i in fallen:
            s.box((w - .08, .025, d - .03), (.03, y - .10, .0), (0, 0, .26), 'wood', OLD)
        else:
            s.box((w - .06, .025, d - .02), (0, y, 0), layer='wood', tint=DUST if y > h - .1 else OLD, foot=True)


@piece('indoor', span=.5)
def shelf(s):
    w, h, d = 1.2, 1.36, .36
    shelf_frame(s, w, h, d, (.06, .40, .74, 1.05, 1.33), (2,))
    goods(s, 1.05, d, (0, .085, 0), 6)
    goods(s, 1.05, d, (0, 1.075, 0), 7, gone=.45)
    goods(s, 1.0, d, (0, 1.355, 0), 4, (.05, .08), .5, 0)


@piece('indoor', span=.5)
def shelf_fallen(s):
    from bl_mesh import place
    w, h, d = 1.2, 1.52, .36
    s.T = place((0, .20, .74), (-1.42, .06, .05))
    shelf_frame(s, w, h, d, (.06, .44, .82, 1.18, 1.49), (1, 3))
    s.T = place()
    rest(s, 0)
    for i in range(9):
        q = s.r.uniform(.10, .22, 3) * (1, .6, 1)
        s.box(q, (s.r.uniform(-.8, .8), 0, s.r.choice([s.r.uniform(.85, 1.15), s.r.uniform(-1.0, -.8)])), (0, s.r.uniform(0, 3), 0), 'concrete', str(s.r.choice(STUFF)), foot=True, drop=lambda c, m: m.y < -.9)


@piece('indoor', span=.6)
def counter(s):
    """A shop counter with a till knocked over on it."""
    w, h, d = 1.9, .98, .62
    s.box((w - .10, h - .05, d - .08), (0, 0, 0), layer='wood', tint='#b39a7d', foot=True, cuts=1, drop=lambda c, m: abs(m.y) > .9)
    s.box((w, .05, d), (0, h - .05, 0), layer='wood', tint=DUST, foot=True, bevel=.010)
    for i in range(3):
        s.box((.52, .68, .018), ((i - 1) * .59, .14, d / 2 - .034), (0, 0, .06 if i == 2 else 0), 'wood', OLD, foot=True)
    s.box((.38, .20, .34), (-.42, h + .10, .02), (.0, .5, 1.45), 'metal', '#8f8d86', bevel=.012)
    s.box((.34, .06, .30), (-.02, h, .10), (0, .2, 0), 'metal', '#6b6964', foot=True)
    s.lathe([(.045, 0), (.05, .12), (.04, .13), (0, .13)], 8, (.55, h, -.08), tint='#b7b1a5')
    for i in range(4):
        s.box((.20, .004, .28), (.30 + .13 * i, h + .001 + .004 * i, .12 - .03 * i), (0, s.r.uniform(-1, 1), 0), 'concrete', '#ffffff', foot=True, drop=lambda c, m: m.y < -.9)


def legs(s, w, d, h, t=.05, layer='wood', tint=OLD, skip=()):
    for i, (x, z) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
        if i not in skip:
            s.bar((x * (w / 2 - t), 0, z * (d / 2 - t)), (x * (w / 2 - t), h, z * (d / 2 - t)), t, None, layer, tint)


@piece('indoor', span=.6)
def table(s):
    w, h, d = 1.3, .75, .8
    s.box((w, .035, d), (0, h - .035, 0), layer='wood', tint=DUST, foot=True, bevel=.008)
    legs(s, w, d, h - .03, .055)
    for z in (-1, 1):
        s.box((w - .14, .08, .02), (0, h - .115, z * (d / 2 - .05)), layer='wood', tint=OLD, foot=True)
        s.box((.02, .08, d - .14), (z * (w / 2 - .05), h - .115, 0), layer='wood', tint=OLD, foot=True)
    s.lathe([(.07, 0), (.125, .024), (.12, .028), (.07, .010), (0, .012)], 10, (.22, h, .10), layer='concrete', tint='#ffffff')
    s.lathe([(.07, 0), (.125, .024), (.12, .028), (.07, .010), (0, .012)], 10, (-.35, h, -.14), (.0, 0, .12), 'concrete', '#e2ddd2')
    s.lathe([(.032, 0), (.036, .09), (.030, .09), (.028, .01), (0, .01)], 8, (.02, h + .035, -.02), (0, .4, 1.55), 'metal', '#c0c4c4')
    def rag(u, v):                                # a cloth, half over the edge
        q = max(0, .40 - v) / .40
        x = -.30 + (u - .5) * .50 + .03 * math.sin(v * 6)
        return x, h + .022 + .016 * math.sin(u * 11 + v * 6) - .27 * q, d / 2 + .015 + .02 * q * math.sin(u * 14) if q else d / 2 + .015 - .42 * (v - .4) / .6
    s.sheet(rag, 6, 5, 'cloth', '#b9b3a8', two=False)


def wood_chair(s):
    w, h = .42, .45
    s.box((w, .03, w), (0, h - .03, 0), layer='wood', tint='#bfa588', foot=True, bevel=.006)
    legs(s, w, w, h - .02, .035)
    for x in (-1, 1):
        s.bar((x * (w / 2 - .02), h, -w / 2 + .03), (x * (w / 2 - .02), .93, -w / 2 - .06), .034, None, 'wood', OLD, ends=True)
    for y in (.58, .72, .87):
        s.bar((-w / 2 + .02, y, -w / 2 + .03 - (y - h) * .19), (w / 2 - .02, y, -w / 2 + .03 - (y - h) * .19), .016, .055, 'wood', OLD, turn=math.pi / 2)
    for z in (-1, 1):
        s.bar((-w / 2 + .035, .2, z * (w / 2 - .035)), (w / 2 - .035, .2, z * (w / 2 - .035)), .02, None, 'wood', OLD)


@piece('indoor', span=.4)
def chair_fallen(s):
    from bl_mesh import place
    s.T = place((0, .2, 0), (-1.72, .5, .06))
    wood_chair(s)
    s.T = place()
    rest(s, 0)


@piece('indoor', span=.6)
def bed(s):
    """A double bed: slipped mattress, a blanket half on the floor."""
    w, d = 1.45, 2.02
    s.box((w, .24, d), (0, .10, 0), layer='wood', tint='#9a8268', foot=True, drop=lambda c, m: abs(m.y) > .9)
    s.box((w + .06, .95, .06), (0, 0, -d / 2 - .03), layer='wood', tint=OLD, foot=True, bevel=.012)
    s.box((w + .06, .50, .05), (0, 0, d / 2 + .025), layer='wood', tint=OLD, foot=True, bevel=.012)
    from bl_mesh import place
    s.T = place((.10, .27, .02), (0, .035, 0))
    lump_ = lambda x, z: .018 * noise.noise((x * 3, z * 3, 4)) - .05 * math.exp(-((x - .1) ** 2 + (z + .1) ** 2) / .12)
    s.box((w - .04, .20, d - .08), (0, .10, 0), layer='cloth', tint='#ded6c8', bevel=.035, cuts=4, bend=lambda p: (p.x, p.y + (lump_(p.x, p.z) if p.y > 0 else 0), p.z), drop=lambda c, m: m.y < -.95)
    for x, a in ((-.34, .12), (.30, -.25)):
        s.box((.56, .13, .36), (x, .24, -.74), (.12, a, 0), 'cloth', '#f0eadf', bevel=.045)
    s.T = place()

    def blanket(u, v):
        z, x = 1.02 - 1.25 * v + .10 * math.sin(u * 5), -.45 + 1.62 * u
        y = .555 + .05 * noise.noise((u * 4, v * 4, 2)) + .022 * math.sin(u * 15 + v * 7)
        if x > .84:                               # over the side and out on the floor
            q = x - .84
            y, x = max(.02 + .02 * abs(math.sin(v * 14)), .54 - q * 1.9), .84 + max(0, q - .24) * 1.0 + .03 * math.sin(v * 11)
        return x, y, z
    s.sheet(blanket, 11, 7, 'cloth', '#8d8f93', soft=70, two=False)


@piece('indoor', span=.6)
def sofa(s):
    """Two and a half seats; one cushion slit and pulled out."""
    C, C2 = '#a09a8e', '#8c867b'
    w, d = 1.95, .86
    s.box((w, .30, d - .04), (0, .07, 0), layer='cloth', tint=C2, foot=True, bevel=.03)
    s.box((w - .30, .56, .22), (0, .30, -d / 2 + .12), (-.13, 0, 0), 'cloth', C, foot=True, bevel=.05, cuts=2, bend=lambda p: (p.x, p.y - .03 * math.sin(p.x * 3 + 1) * (p.y > 0), p.z))
    for x in (-1, 1):
        s.box((.20, .56, d), (x * (w / 2 - .10), .05, 0), layer='cloth', tint=C, foot=True, bevel=.05)
    s.box((.76, .15, .60), (-.39, .36, .08), (0, .02, 0), 'cloth', C, foot=True, bevel=.04)
    s.box((.76, .15, .60), (.46, .42, .24), (.30, -.28, .10), 'cloth', C, foot=True, bevel=.04)
    s.box((.40, .13, .38), (-.62, .50, -.10), (-.9, .3, .1), 'cloth', '#c2baab', foot=True, bevel=.045)
    # the stuffing
    for x, z in ((.18, .10), (.27, .02), (.15, -.04)):
        s.lathe([(.08, 0), (.07, .03), (0, .07)], 6, (x, .37, z), (.2, x * 9, .1), 'cloth', '#fffaf0')
    rest(s, 0)


@piece('indoor', span=.6)
def desk(s):
    w, h, d = 1.5, .74, .72
    s.box((w, .035, d), (0, h - .035, 0), layer='wood', tint=DUST, foot=True, bevel=.006)
    s.box((.42, h - .04, d - .06), (w / 2 - .23, 0, 0), layer='wood', tint='#b39a7d', foot=True, drop=lambda c, m: abs(m.y) > .9)
    s.box((.03, h - .04, d - .06), (-w / 2 + .04, 0, 0), layer='wood', tint='#b39a7d', foot=True)
    s.box((w - .5, .40, .018), (-.20, h - .44, -d / 2 + .06), layer='wood', tint=OLD, foot=True)
    for i in range(3):                            # drawers, one out
        o = .26 if i == 1 else 0
        s.box((.38, .20, .022), (w / 2 - .23, .06 + i * .215, d / 2 - .02 + o), layer='wood', tint=OLD, foot=True)
        s.bar((w / 2 - .29, .165 + i * .215, d / 2 + .005 + o), (w / 2 - .17, .165 + i * .215, d / 2 + .005 + o), .014, tint=IRON, ends=True)
        if o:
            for x in (-.17, .17):
                s.box((.014, .14, o), (w / 2 - .23 + x, .30, d / 2 - .03 + o / 2), layer='wood', tint=OLD, foot=True)
            s.box((.34, .012, o), (w / 2 - .23, .295, d / 2 - .03 + o / 2), layer='wood', tint='#7d6a55', foot=True)
    # the screen on its face, papers
    s.box((.50, .32, .035), (-.25, h + .035, -.02), (1.42, .35, 0), 'metal', '#3e3d3b', bevel=.008)
    s.box((.05, .16, .02), (-.30, h + .06, -.12), (.6, .35, 0), 'metal', '#3e3d3b')
    s.box((.42, .022, .15), (.02, h, .22), (0, -.2, 0), 'metal', '#4a4845', foot=True)
    for i in range(5):
        s.box((.21, .003, .297), (.42 + s.r.normal(0, .12), h + .0015 * i, -.08 + s.r.normal(0, .09)), (0, s.r.uniform(-1, 1), 0), 'concrete', '#ffffff', foot=True, drop=lambda c, m: m.y < -.9)


@piece('indoor', span=.6)
def cabinet(s):
    """A chest with its doors hanging and a drawer gone."""
    w, h, d = 1.05, 1.10, .48
    s.box((w, h - .03, .015), (0, 0, -d / 2 + .01), layer='wood', tint='#7d6a55', foot=True)
    for x in (-1, 1):
        s.box((.028, h - .03, d), (x * (w / 2 - .014), 0, 0), layer='wood', tint=OLD, foot=True)
    s.box((w + .04, .035, d + .03), (0, h - .035, .005), layer='wood', tint=DUST, foot=True, bevel=.010)
    for y in (.06, .42, .76):
        s.box((w - .05, .022, d - .03), (0, y, 0), layer='wood', tint='#94806a', foot=True)
    s.box((w - .02, .10, .02), (0, 0, d / 2 - .03), layer='wood', tint=OLD, foot=True)
    from bl_mesh import place
    s.T = place((-w / 2 + .01, .11, d / 2 + .008), (0, -1.25, 0))
    s.box((w / 2 - .02, .62, .02), (w / 4, 0, 0), layer='wood', tint='#b39a7d', foot=True)
    s.box((w / 2 - .14, .46, .010), (w / 4, .08, .012), layer='wood', tint=OLD, foot=True)
    s.T = place((w / 2 - .01, .06, d / 2 + .008), (.05, .55, -.09))
    s.box((w / 2 - .02, .62, .02), (-w / 4, 0, 0), layer='wood', tint='#b39a7d', foot=True)
    s.box((w / 2 - .14, .46, .010), (-w / 4, .08, .012), layer='wood', tint=OLD, foot=True)
    s.T = place()
    s.box((w / 2 - .03, .25, .022), (-w / 4 + .01, .79, d / 2 + .003), layer='wood', tint='#b39a7d', foot=True)
    s.box((w / 2 - .10, .20, .30), (.30, 0, d / 2 + .32), (0, .5, 0), 'wood', OLD, foot=True, drop=lambda c, m: m.y > .9)
    s.box((w / 2 - .12, .01, .28), (.30, .02, d / 2 + .32), (0, .5, 0), 'wood', '#6d5c49', foot=True, drop=lambda c, m: m.y < .5)
    goods(s, .9, d, (0, .085, -.02), 4)
    s.lathe([(.05, 0), (.085, .07), (.075, .18), (.04, .22), (.055, .25), (.035, .22), (0, .18)], 9, (-.28, h, -.02), layer='concrete', tint='#b7b1a5')
    s.box((.26, .20, .02), (.20, h + .015, .04), (1.45, .4, 0), 'wood', '#8a765f', foot=True)


@piece('indoor', span=.5)
def box_pile(s):
    """Cardboard: stacked, crushed, one open."""
    K, K2 = '#d9b994', '#c4a785'

    def carton(w, h, d, at, a=0, tint=K, crush=0.0, open_=False):
        from bl_mesh import place
        keep = s.T
        s.T = place(at, (0, a, 0))
        s.box((w, h, d), layer='concrete', tint=tint, foot=True, cuts=1 if crush else 0, bend=(lambda p: (p.x * (1 + .06 * (p.y < .01)), p.y * (1 - crush * (.5 + .5 * math.sin(p.x * 7 + 1 + p.z * 5))), p.z)) if crush else None,
              drop=lambda c, m: m.y < -.9 or (open_ and m.y > .9))
        if open_:
            s.box((w - .01, .01, d - .01), (0, h * .55, 0), layer='concrete', tint='#54483a', foot=True, drop=lambda c, m: m.y < .5)
            for x in (-1, 1):
                s.box((d * .42, .006, d - .02), (x * (w / 2 + d * .15), h - .045, 0), (0, 0, x * -.75), 'concrete', tint)
                s.box((w - .02, .006, d * .42), (0, h - .02, x * (d / 2 + d * .18)), (x * .4, 0, 0), 'concrete', tint)
        elif not crush:
            s.box((w * 1.002, .003, .055), (0, h, 0), layer='concrete', tint='#b7a98f', foot=True, drop=lambda c, m: m.y < -.5)
        s.T = keep
    carton(.62, .42, .46, (-.35, 0, -.12), .12)
    carton(.50, .36, .40, (.28, 0, -.20), -.22, K2, .25)
    carton(.46, .34, .38, (-.30, .42, -.10), -.28, K2)
    carton(.44, .32, .36, (.22, 0, .36), .55, K, 0, True)
    carton(.34, .24, .28, (-.36, 0, .42), .9, K2)
    carton(.32, .22, .30, (.30, .30, -.22), .3, K)
    s.box((.70, .006, .5), (.72, .003, .15), (0, .5, 0), 'concrete', K2, foot=True, drop=lambda c, m: m.y < -.5)


def slim(s, share=.46, smooth=48):
    """Collapses a finished piece to about `share` of its triangles: from the game's camera a
    piece is 20 to 120 pixels tall. Surfaces, tints and picture coordinates come along."""
    import bmesh, bpy
    o = s.out
    n = len(o['pos']) // 3
    if n < 70 or s.name.startswith('awning'):      # (striped cloth: its bands are its corners' tints)
        return s
    pos, back = np.unique(np.round(o['pos'], 4), axis=0, return_inverse=True)
    tri = back.reshape(-1, 3)
    ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    # Two faces on the same three corners (seen from both sides) cannot share them.
    key = np.sort(tri, 1)
    _, first = np.unique(key, axis=0, return_index=True)
    twin = np.ones(n, bool)
    twin[first] = False
    extra = np.flatnonzero(twin & ok)
    tri[extra] = len(pos) + np.arange(len(extra) * 3).reshape(-1, 3)
    pos = np.concatenate([pos, np.round(o['pos'], 4).reshape(-1, 3, 3)[extra].reshape(-1, 3)])
    faces = np.flatnonzero(ok)
    me = bpy.data.meshes.new('slim')
    me.from_pydata(pos.tolist(), [], tri[faces].tolist())
    corner = (faces[:, None] * 3 + np.arange(3)).ravel()
    lay, tag = np.asarray(o['lay']), np.array([1 if t else 0 for t in o['tag']])
    me.uv_layers.new(name='uv').data.foreach_set('uv', o['uv'][corner].astype('f4').ravel())
    me.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', np.c_[o['col'][corner], np.ones(len(corner))].astype('f4').ravel())
    kinds, which = np.unique(np.c_[lay, tag][faces * 3], axis=0, return_inverse=True)
    for k in range(len(kinds)):
        me.materials.append(bpy.data.materials.new(f'm{k}'))
    me.polygons.foreach_set('material_index', which.ravel().astype('i4'))
    ob = bpy.data.objects.new('slim', me)
    bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE')
    m.ratio = share
    m.use_collapse_triangulate = True
    w = ob.modifiers.new('t', 'TRIANGULATE')
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(ev)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    uv, col = bm.loops.layers.uv['uv'], bm.loops.layers.float_color['tint']
    out = {k: [] for k in ('pos', 'nor', 'col', 'lay', 'uv', 'tag')}
    limit = np.cos(np.radians(smooth))
    for f in bm.faces:
        if f.calc_area() < 1e-6:
            continue
        for l in f.loops:
            q = np.zeros(3)
            for g in l.vert.link_faces:
                if g.normal.dot(f.normal) > limit:
                    q += np.array(g.normal) * g.calc_area()
            q /= np.linalg.norm(q)
            lay_, tag_ = kinds[f.material_index]
            out['pos'].append(l.vert.co[:]), out['nor'].append(q), out['col'].append(l[col][:3]), out['uv'].append(l[uv].uv[:])
            out['lay'].append(lay_), out['tag'].append(tag_)
    bm.free()
    bpy.data.objects.remove(ob)
    s.out = {k: np.array(v) for k, v in out.items()}
    s.out['col'] = s.out['col'].clip(0, 1)
    if s.ground or s.name.startswith('awning'):
        s.out['pos'][:, 1] = np.maximum(s.out['pos'][:, 1], 0)
    return s


GROUPS = ('facade', 'ruin', 'roof', 'indoor')


def build(names=None):
    out = []
    for g in GROUPS:
        for n, (group, flags, f) in PIECES.items():
            if group == g and (names is None or n in names):
                s = Piece(n, **{**dict(ground=True, wall=False), **flags})
                f(s)
                if s.ground or n.startswith('awning'):      # nothing under the floor, or under the awning's hem
                    s.pos = [[(x, max(0, y), z) for x, y, z in t] for t in s.pos]
                out.append(slim(s.done()))
                print(f'{n} {len(s.pos)}', end='  ', flush=True)
    print()
    return out


if __name__ == '__main__':
    names = sys.argv[1:] or None
    path = '/tmp/kit/part.bin' if names else f'{WORK}/kit.bin'
    write(build(names), path)
    count, bad, head = check(path)
    print(path, len(count), 'pieces', sum(count.values()), 'triangles', head['vertices'], 'vertices')
    print('BAD' if bad else 'check: fine', *bad, sep='\n  ' if bad else ' ')
    sys.exit(bool(bad))
