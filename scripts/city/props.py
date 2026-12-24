"""What stands in the streets → .models/city/props.bin. python props.py [names…]: builds all, or the named ones into part.bin.

File space is the game's: x right, y up, z forward (a car's nose). Collision shapes: src/sim/prop-shapes.ts."""
import json
import math
import sys

import bpy  # noqa: F401  (first: it brings bmesh)
import bmesh
import numpy as np

from mathutils import Matrix

from bl_mesh import Piece, V, check, place, write
from tex import WORK
from things import PAGE, PPM
from vehicles import HATCH, SEDAN, VAN

PIECES = {}
SIZE = PAGE / PPM                     # metres the page of things covers
VIEW = json.load(open(f'{WORK}/things.json'))


def piece(**flags):
    def add(f):
        PIECES[f.__name__] = (flags, f)
        return f
    return add


# cars -------------------------------------------------------------------------
def on(view, x, y):
    """Place on the page of a point `x` metres from the left and `y` from the top of a view."""
    m = VIEW[view]
    out = []
    for o, w, q, k in ((m['x'], m['w'], x, m['mw']), (m['y'], m['h'], y, m['mh'])):
        # The page repeats, and the file holds only ±10.9 m: what lies near its far end is counted back from there.
        out.append((o + q / k * w) / PPM - (SIZE if (o + w) / PPM > 10.4 else 0))
    return tuple(out)


def projected(b, front='car_front', name=None, side=None, drop=0.0):
    """Each face shows the view it faces most. `drop`: how far the body has come down."""
    name = name or b.name
    z0 = b.z[0] - .02

    def look(c, n):
        if abs(n.x) > .62 and abs(n.x) > abs(n.z):
            return [on(side or f'{name}_side', p.z - z0, b.tall - p.y - drop) for p in c]
        if n.y > .42 or n.y < -.8:
            return [on(f'{name}_top', p.z - z0, (b.half_w if b is VAN else .90) - p.x) for p in c]
        if n.z > 0:
            return [on(front, p.x + b.half_w, b.tall - p.y - drop) for p in c]
        return [on(f'{name}_rear', p.x + b.half_w, b.tall - p.y - drop) for p in c]
    return look


def van_section(b, z):
    w, belt, top, low = b.half(z), b.belt(z), b.top(z), b.arch(z)
    flare = .012 if low > b.sill else 0
    if max(z - b.z[1], b.z[0] - z) > -.10:
        p = [(w - .10, .31), (w - .012, .38), (w, .60), (w - .010, .68), (w - .012, belt)]
    else:
        p = [(w - .05, low), (w - .015 + flare, low + .03), (w + flare * .4, max(.62, low + .045)), (w, max(.80, low + .07)), (w - .008, belt)]
    if z <= b.roof[0]:
        return p + [(w - .012, belt + .06), (w - .070, top - .125), (w - .150, top - .030), (0, top)]
    if z < b.cowl:
        k = (z - b.cowl) / (b.roof[0] - b.cowl)
        lo, hi = van_section(b, b.cowl), van_section(b, b.roof[0])
        p += [(q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k) for q, r in zip(lo[5:], hi[5:])]
        p[5] = (w - .012, belt + .06 * k + .01)
        return p
    return p + [(w - .035, belt + (top - belt) * .45), (w - .095, belt + (top - belt) * .72), (.45, top - .008), (0, top)]


def section(b, z):
    """Half a cross-section at z, from under the sill up to the middle of the roof."""
    if b is VAN:
        return van_section(b, z)
    w, belt, top, low = b.half(z), b.belt(z), b.top(z), b.arch(z)
    a, c = b.roof
    flare = .012 if low > b.sill else 0
    if max(z - b.z[1], b.z[0] - z) > -.12:                      # the ends: a bumper, and the lamps above it
        p = [(w - .10, .27), (w - .015, .335), (w, .55), (w - .012, .645), (w - .030, belt)]
    else:
        p = [(w - .05, low), (w - .018 + flare, low + .03), (w + flare * .4, max(.55, low + .045)), (w - .004, max(.70, low + .06) if z < 1.95 else .66), (w - .030, belt)]
    if a >= z >= c:                                            # roof
        p += [(w - .085, belt + .028), (.615, top - .062), (.545, top - .018), (0, top)]
    elif b.cowl > z > a or c > z > b.deck:                      # the slope of a screen: between its two ends
        z1, z0 = (b.cowl, a) if z > a else (b.deck, c)
        k = (z - z1) / (z0 - z1)
        lo, hi = section(b, z1), section(b, z0)
        p += [(q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k) for q, r in zip(lo[5:], hi[5:])]
        p[5] = (w - .085, belt + .028)
    else:                                                       # bonnet and boot
        p += [(w - .075, belt + .020), (w - .13, belt + (top - belt) * .55 + .008), (.42, top - .008), (0, top)]
    return p


def stations(b, extra=()):
    z = {b.z[1], b.z[1] - .07, 1.94, b.cowl, b.roof[0], .02, -.30, b.roof[1], b.deck, b.z[0] + .10, b.z[0], *extra}
    for c, r in b.arches:
        z |= {c + r * math.cos(a) for a in np.linspace(0, math.pi, 7)}
    z = sorted(z, reverse=True)
    out = [z[0]]
    for q in z[1:]:                                             # an arch's end that lies next to another line gives way to it
        if out[-1] - q > .045 or q in (b.z[0],):
            out.append(q)
    return out


def outward(bm, way=1):
    """Turns every face of a body away from the line through its middle (or towards it). A roof on open windows hangs on nothing."""
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        if f.normal.dot(V((c.x, c.y - .62, c.z if abs(f.normal.z) > .8 else 0))) * way < 0:
            f.normal_flip()


def shell(s, b, bumper=.56, hole=None, move=None, inside=None, **views):
    """The body: cross-sections from nose to tail, and a face at each end. `hole(z, j)`: no face there (j counts up from the sill);
    `inside(z, j)`: seen from within as well."""
    bm, rows = bmesh.new(), []
    for z in stations(b):
        half = section(b, z)
        row = []
        for x, y in [(-x, y) for x, y in half] + half[-2::-1]:
            q = z
            for end, way in ((b.z[1], 1), (b.z[0], -1)):        # above the bumpers the ends stand back; seen from above they bow
                reach = max(0, 1 - abs(z - end) / .30)
                q -= way * reach * ((.055 if y > bumper else .13 if y < .30 else 0) + .045 * (x / .8) ** 2)
            row.append(bm.verts.new((x, y, q)))
        rows.append(row)
    m = len(rows[0]) - 1
    zs = stations(b)
    within = []
    for a, c, z0, z1 in zip(rows, rows[1:], zs, zs[1:]):
        for i in range(m):
            z, j = (z0 + z1) / 2, min(i, m - 1 - i)
            if hole and hole(z, j):
                continue
            f = bm.faces.new((a[i], c[i], c[i + 1], a[i + 1]))
            if inside and inside(z, j):
                within.append([v.co.copy() for v in f.verts])
    for row, way in ((rows[0], 1), (rows[-1], -1)):
        for i in range(m // 2):
            q = (row[i], row[i + 1], row[m - i - 1], row[m - i]) if i < m // 2 - 1 else (row[i], row[i + 1], row[m - i])
            bm.faces.new(q[::-way])
    outward(bm)
    if move:
        for v in bm.verts:
            v.co = move(v.co)
    s.add(bm, 'things', look=projected(b, **views), soft=38, close=False)
    if within:
        bm = bmesh.new()
        for q in within:
            bm.faces.new([bm.verts.new(move(p) if move else p) for p in q])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        outward(bm, -1)
        s.add(bm, 'inner', '#4a3a30', soft=38, close=False)


def arches(s, b, drop=0.0):
    """Dark inside of the wheel arches."""
    for c, r in b.arches:
        a = np.linspace(-.35, math.pi + .35, 7)
        for side in (-1, 1):
            x = side * (b.half(c) - .03)
            rows = [[(x - side * d, max(.12, b.axle_y - drop + r * math.sin(t)), c + r * math.cos(t)) for t in a] for d in (0, .30)]
            bm = bmesh.new()
            v = [[bm.verts.new(p) for p in row] for row in rows]
            for i in range(len(a) - 1):
                q = (v[0][i], v[0][i + 1], v[1][i + 1], v[1][i])
                bm.faces.new(q if side > 0 else q[::-1])
            bm.faces.new(v[1] if side < 0 else v[1][::-1])
            bm.normal_update()
            up = next(f for f in bm.faces if len(f.verts) == 4 and abs(f.normal.y) > .5)
            if up.normal.y > 0:
                bmesh.ops.reverse_faces(bm, faces=bm.faces)
            s.add(bm, 'inner', '#2a2723', soft=50, close=False)


def wheel(s, x, z, r=.31, width=.19, flat=0.0, face='wheel_1', turn=0.0, seg=14, layer='things'):
    """A wheel at (x, z), its outside away from the middle of the car. `flat`: how far the tyre has given way."""
    side = 1 if x > 0 else -1
    a = np.linspace(0, 2 * math.pi, seg, False) + s.r.uniform(0, 1)
    c, q = math.cos(turn), math.sin(turn)
    y0 = r * (1 - flat)

    def at(d, rr, t):
        y = y0 + rr * math.sin(t)
        bulge = 0
        if y < 0:
            bulge, y = (-y) * .5, 0
        w, l = d + (bulge if d > 0 else -bulge), rr * math.cos(t)
        return (x + side * (w * c - l * q * .0), y, z + l * c + side * w * q)
    bm = bmesh.new()
    where = {}
    rings = []
    for d, rr in ((width / 2 - .035, .17), (width / 2, .215), (width / 2, r - .025), (width / 2 - .03, r), (-width / 2, r)) if r > .25 else ((width / 2 - .05, .16), (width / 2, .20), (width / 2, r), (-width / 2, r)):
        ring = []
        for t in a:
            v = bm.verts.new(at(d, rr, t))
            where[v] = (rr * math.cos(t), rr * math.sin(t))
            ring.append(v)
        rings.append(ring)
    hub = bm.verts.new(at(width / 2 - .025, 0, 0))
    where[hub] = (0, 0)
    half = VIEW[face]['mw'] / 2
    k = (.31 if half > .3 else .215) / r
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((hub, rings[0][i], rings[0][j]))
        for u, w in zip(rings, rings[1:]):
            bm.faces.new((u[i], w[i], w[j], u[j]))
    bm.normal_update()
    if sum(f.normal.x * f.calc_area() for f in bm.faces if abs(f.normal.x) > .7) * side < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    pos = {tuple(round(q, 5) for q in v.co): where[v] for v in bm.verts}
    s.add(bm, layer, look=lambda cs, n: [on(face, half + u * k, half - w * k) for u, w in (pos[tuple(round(q, 5) for q in p)] for p in cs)], soft=40, close=False)


def mirrors(s, b, z=.80):
    for side in (-1, 1):
        x = side * (b.half(z) + .030)
        s.box((.135, .10, .075), (x, .955, z), (0, side * .2, 0), 'metal', '#2c2c2c', bevel=.015)
        s.bar((x - side * .02, .925, z), (x - side * .11, .885, z), .035, layer='metal', tint='#2c2c2c')


def car(s, b, flats=(0, 0, 0, 0), face='wheel_1'):
    shell(s, b)
    arches(s, b)
    # what keeps the sun from shining through underneath
    s.box((1.40, .04, b.z[1] - b.z[0] - .16), (0, .28, sum(b.z) / 2), layer='inner', tint='#1c1a18')
    k = 0
    for c, _ in b.arches:
        for side in (-1, 1):
            wheel(s, side * .745, c, flat=flats[k], face=face, turn=0)
            k += 1
    mirrors(s, b)


def van(s, view, flats, face):
    b = VAN
    shell(s, b, .61, front='van_front', side=view)
    arches(s, b)
    s.box((1.62, .04, 4.68), (0, .33, 0), layer='inner', tint='#1c1a18')
    k = 0
    for c, _ in b.arches:
        for side in (-1, 1):
            wheel(s, side * .81, c, r=.34, width=.21, flat=flats[k], face=face)
            k += 1
    for side in (-1, 1):
        s.box((.10, .24, .09), (side * .967, 1.38, 1.60), (0, side * .25, 0), 'metal', '#2c2c2c', bevel=.02)
        s.bar((side * .95, 1.33, 1.60), (side * .89, 1.30, 1.56), .03, layer='metal', tint='#2c2c2c')


@piece()
def van_1(s):
    van(s, 'van_side', (0, 0, .15, 0), 'wheel_1')


@piece()
def van_2(s):
    van(s, 'bus_side', (.17, 0, 0, 0), 'wheel_1')


@piece()
def burnt(s):
    """What a fire left: no glass, no tyres, the roof sunk, the seats down to their frames."""
    b, down = SEDAN, .095
    bend = lambda p: (p.x + .012 * math.sin(p.z * 5 + p.y * 7), p.y - down - (.055 * math.exp(-((p.z + .2) / .45) ** 2) * (1 - (p.x / .75) ** 2) if p.y > 1.2 else 0)
                      + (.018 * math.sin(p.z * 9 + p.x * 4) if p.y > .75 else 0), p.z + .010 * math.sin(p.x * 6 + p.y * 9))
    a, c = b.roof
    screen = lambda z: a < z < b.cowl or b.deck < z < c
    hole = lambda z, j: (j >= 6 and screen(z)) or (j == 5 and -1.02 < z < .72)
    shell(s, b, hole=hole, move=lambda p: V(bend(p)), inside=lambda z, j: b.deck < z < b.cowl, front='burnt_front', name='burnt', drop=down)
    arches(s, b, down)
    for q in (-1, 1):
        # the pillar between the doors
        s.bar((q * .775, .80, -.275), (q * .61, 1.24, -.275), .07, .05, 'metal', '#5a3a2a')
        for low, high in ((.99, .36), (-1.44, -.79)):              # and those beside the screens
            s.bar((q * .725, .80, low), (q * .595, 1.262, high), .06, .06, 'metal', '#5a3a2a')
    s.box((1.60, .05, 4.0), (0, .20, 0), layer='inner', tint='#2a221d')
    s.box((1.36, .30, .20), (0, .64, .84), (.25, 0, 0), 'inner', '#231e1b', bevel=.03)
    s.box((1.36, .50, .06), (0, .60, -1.10), (-.2, 0, 0), 'metal', '#4a3226')
    for x in (-.34, .34):
        s.box((.46, .10, .46), (x, .40, .10), (-.12, 0, 0), 'metal', '#6a4532', bevel=.03)
        s.box((.44, .56, .07), (x, .70, -.20), (-.28, 0, 0), 'metal', '#6a4532', bevel=.03)
    s.lathe([(.165, -.012), (.185, 0), (.165, .012)], 10, (-.34, .80, .56), (-1.0, 0, 0), 'metal', '#3a2a22', two=True)
    for z, _ in b.arches:
        for q in (-1, 1):
            wheel(s, q * .745, z, r=.215, width=.17, face='rim', seg=12)


@piece()
def sedan(s):
    car(s, SEDAN, (0, .16, 0, 0))


@piece()
def hatch(s):
    car(s, HATCH, (0, 0, .18, 0), 'wheel_2')


# street furniture ---------------------------------------------------------------
STEEL, CAST, GALV = '#a9aba6', '#4b4f50', '#d2d2cb'


def wall(view, w, top, sides=None):
    """Each upright face shows the view as one reads it from outside; other faces are left to `sides`."""
    def look(c, n):
        a = (lambda p: p.x) if n.z > .7 else (lambda p: -p.x) if n.z < -.7 else (lambda p: -p.z) if n.x > 0 else (lambda p: p.z)
        return [on(view, a(p) + w / 2, top - p.y) for p in c]
    return look


def flat(view, w, h, u=lambda p: p.x, v=lambda p: p.y):
    """A view laid on by two coordinates, its middle at 0, 0."""
    return lambda c, n: [on(view, u(p) + w / 2, h / 2 - v(p)) for p in c]


def round_(view, w, top, x=0.0, z=0.0, k=1.0):
    """Half way round shows the whole view, the other half its mirror image."""
    def look(c, n):
        mid = math.atan2(sum(p.x for p in c) / 3 - x, sum(p.z for p in c) / 3 - z)
        side = 1 if mid >= 0 else -1
        out = []
        for p in c:
            r = math.hypot(p.x - x, p.z - z)
            a = math.atan2(p.x - x, p.z - z) * side if r > 1e-4 else abs(mid)
            if a < -math.pi / 2:                      # the seam at the back, reached from the other side
                a += 2 * math.pi
            out.append(on(view, min(max(a, 0), math.pi) / math.pi * w, (top - p.y) * k))
        return out
    return look


def only(test):
    """For `drop`: keeps the faces that pass."""
    return lambda c, n: not test(c, n)


def bolts(s, r, y, n=4, size=.028, at=(0, 0)):
    for k in range(n):
        a = (k + .5) * 2 * math.pi / n
        s.box((size, .030, size), (at[0] + r * math.cos(a), y, at[1] + r * math.sin(a)), (0, a, 0), 'metal', GALV, drop=lambda c, m: m.y < -.9)


def hatch_door(s, x, y, z, w, h):
    """The little door in the foot of a lamp post."""
    s.box((w, h, .012), (x, y, z), layer='metal', tint='#83867f', bevel=.004, drop=lambda c, m: m.z < -.9)


def flyer(s, i, y, r, turn):
    """A notice bent round a post, one corner loose."""
    def fn(u, v):
        a = turn + (u - .5) * .20 / r
        out = r + .003 + .05 * max(0, u + v - 1.5) ** 1.5
        return (out * math.sin(a), y + (v - .5) * .28, out * math.cos(a))
    at = {}
    def keep(u, v):
        p = fn(u, v)
        at[tuple(round(q, 4) for q in p)] = (u, v)
        return p
    s.sheet(keep, 4, 2, 'things', two=False, look=lambda c, n: [on('flyers', .24 * i + .02 + .20 * at[tuple(round(q, 4) for q in p)][0], .32 - .28 * at[tuple(round(q, 4) for q in p)][1]) for p in c])


@piece()
def lamp_1(s):
    """A road lamp: round steel post, bent arm, its head like a cobra's."""
    s.lathe([(.165, 0), (.165, .022), (0, .022)], 10, layer='metal', tint=GALV)
    bolts(s, .135, .036)
    s.lathe([(.098, .02), (.094, .95), (.080, 1.02), (.078, 1.06)], 10, tint=STEEL)
    s.lathe([(.074, 1.04), (.058, 3.6), (.044, 5.45)], 8, tint=STEEL)
    s.lathe([(.058, 5.38), (.058, 5.46), (0, 5.50)], 8, tint='#888b88')
    hatch_door(s, 0, .60, .094, .11, .34)
    s.tube([(0, 5.36, 0), (0, 5.78, .10), (0, 5.93, .62), (0, 5.93, 1.34)], lambda t: .040 - .008 * t, 6, tint=STEEL, soften=1)
    s.bar((0, 5.20, .05), (0, 5.84, .42), .022, tint=STEEL)
    head = []
    for z, w, up, down in ((1.26, .045, 5.965, 5.885), (1.36, .085, 5.985, 5.860), (1.50, .145, 5.990, 5.835), (1.72, .150, 5.975, 5.830), (1.86, .115, 5.935, 5.835), (1.92, .055, 5.895, 5.845)):
        m = (up + down) / 2
        head.append([(-w, m, z), (-w * .72, up - .012, z), (0, up, z), (w * .72, up - .012, z), (w, m, z), (w * .86, down, z), (-w * .86, down, z)])
    s.loft(head, 'metal', '#b4b6b1', end='metal', soft=50)
    s.box((.23, .03, .40), (0, 5.823, 1.64), layer='things', bevel=.012, look=flat('lens', .34, .70, v=lambda p: p.z), drop=lambda c, n: n.y > .9)
    flyer(s, 0, 1.62, .072, .5)


@piece()
def lamp_2(s):
    """A newer one: square post, straight arm, a flat head."""
    s.box((.34, .024, .34), (0, .012, 0), layer='metal', tint=GALV, bevel=.006)
    bolts(s, .19, .038)
    s.loft([[(x * k, y, z * k) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, k in ((.02, .078), (1.4, .070), (6.0, .042))], 'metal', '#b6b7b1', end='metal')
    s.box((.17, .30, .12), (0, 1.22, .13), layer='metal', tint='#7d807d', bevel=.01)
    s.box((.15, .28, .01), (0, 1.22, .194), layer='things', tag='paint', look=flat('cabinet', .40, .56, lambda p: p.x * 2.4, lambda p: p.y * 1.9), drop=only(lambda c, n: n.z > .9))
    s.tube([(.03, 1.38, .13), (.05, 1.6, .09), (.045, 2.2, .062)], .012, 4, tint='#202122')
    s.bar((0, 5.90, 0), (0, 6.10, 1.32), .058, .070, tint='#b6b7b1')
    s.box((.30, .070, .66), (0, 6.115, 1.62), (-.02, 0, 0), 'metal', '#8f9291', bevel=.018)
    for k in range(5):
        s.box((.26, .024, .020), (0, 6.160, 1.40 + k * .075), layer='metal', tint='#8f9291', drop=lambda c, n: n.y < -.9)
    s.box((.24, .014, .54), (0, 6.075, 1.63), (-.02, 0, 0), 'things', look=flat('lens', .34, .70, v=lambda p: p.z), drop=lambda c, n: n.y > .9)
    flyer(s, 1, 1.75, .072, 0)


@piece()
def lamp_3(s):
    """The lantern of parks and squares, cast iron."""
    s.lathe([(.20, 0), (.20, .05), (.17, .09), (.155, .13), (.145, .42), (.125, .50), (.10, .54), (.112, .58), (.088, .64), (.060, .70)], 10, tint=CAST)
    s.lathe([(.056, .68), (.050, 2.2), (.044, 3.56)], 10, tint=CAST)
    for y, r in ((1.05, .070), (2.45, .064)):
        s.lathe([(r - .02, y - .035), (r, y), (r - .02, y + .035)], 10, tint=CAST)
    s.bar((-.24, 3.40, 0), (.24, 3.40, 0), .024, tint=CAST, ends=True)
    s.lathe([(.044, 3.52), (.10, 3.64), (.05, 3.72), (.05, 3.80), (.16, 3.86), (.16, 3.885)], 10, tint=CAST)
    low, high, y0, y1 = .115, .175, 3.885, 4.30
    for k in range(4):                                         # panes, and the ribs between them
        M = Matrix.Rotation(k * math.pi / 2, 4, 'Y')
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(M @ V(p)) for p in ((-low, y0, low), (low, y0, low), (high, y1, high), (-high, y1, high))])
        N = M.inverted()
        s.add(bm, 'things', look=lambda c, n: [on('lens', .17 + (N @ p).x * .9, .35 - ((N @ p).y - 4.09) * 1.5) for p in c], close=False)
        s.bar(M @ V((low, y0, low)), M @ V((high, y1, high)), .022, tint=CAST)
    s.loft([[(x * r, y, z * r) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for y, r in ((4.285, .200), (4.32, .215), (4.42, .110), (4.50, .055))], 'metal', CAST, end='metal', soft=20)
    s.lathe([(.040, 4.49), (.030, 4.55), (.042, 4.585), (0, 4.66)], 8, tint=CAST)
    flyer(s, 2, 1.55, .056, 0)


def glowing(s, view, size, at, rot=(0, 0, 0)):
    s.box(size, at, rot, 'things', look=flat('lit', .34, .70, v=lambda p: p.z), drop=lambda c, n: n.y > .9)


@piece(ground=False)
def lit_1(s):
    glowing(s, 'lit', (.22, .034, .39), (0, 5.8205, 1.64))


@piece(ground=False)
def lit_2(s):
    glowing(s, 'lit', (.23, .018, .53), (0, 6.0735, 1.63), (-.02, 0, 0))


@piece(ground=False)
def lit_3(s):
    low, high, y0, y1 = .117, .177, 3.90, 4.285
    for k in range(4):
        M = Matrix.Rotation(k * math.pi / 2, 4, 'Y')
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(M @ V(p)) for p in ((-low + .012, y0, low), (low - .012, y0, low), (high - .012, y1, high), (-high + .012, y1, high))])
        N = M.inverted()
        s.add(bm, 'things', look=lambda c, n: [on('lit', .17 + (N @ p).x * .8, .35 - ((N @ p).y - 4.09) * 1.4) for p in c], close=False)


def signal_head(s, at, turn=0.0, board=False):
    """Three dead lamps under their hoods."""
    x, y, z = at
    M = Matrix.Translation(V(at)) @ Matrix.Rotation(turn, 4, 'Y')
    old, s.T = s.T, s.T @ M
    if board:
        s.box((.52, 1.10, .012), (0, 0, -.02), layer='metal', tint='#26282a')
    s.box((.31, .87, .20), layer='metal', tint='#2b2d2f', bevel=.022, drop=lambda c, n: n.z > .9)
    s.box((.31, .87, .20), layer='things', bevel=.022, look=flat('signal', .32, .88), drop=only(lambda c, n: n.z > .9))
    for k in (1, 0, -1):
        def hood(u, v, k=k):
            a = math.pi * (-.12 + 1.24 * u)
            return (-.118 * math.cos(a), k * .27 + .118 * math.sin(a) - .03 * v, .098 + v * (.17 - .07 * (1 - math.sin(max(0, min(math.pi, a))))))
        s.sheet(hood, 6, 1, 'metal', '#222426')
    s.T = old


@piece()
def signal_1(s):
    """At the kerb."""
    s.lathe([(.16, 0), (.16, .022), (0, .022)], 10, tint=GALV)
    bolts(s, .13, .036)
    s.lathe([(.070, .02), (.062, 1.5), (.056, 3.04), (.066, 3.05), (.05, 3.09), (0, 3.10)], 10, tint='#969992')
    for y in (2.30, 2.80):
        s.bar((0, y, .03), (0, y, .13), .05, .03, tint='#2b2d2f')
        s.lathe([(.068, y - .025), (.074, y), (.068, y + .025)], 10, tint='#2b2d2f')
    signal_head(s, (0, 2.55, .22))
    s.box((.12, .20, .08), (0, 1.12, .095), layer='metal', tint='#8a7437', bevel=.012)      # what one pressed to cross
    s.lathe([(.030, 0), (.026, .014), (0, .016)], 8, (0, 1.09, .134), (math.pi / 2, 0, 0), tint='#5a5c5c')
    flyer(s, 0, 1.68, .062, math.pi)


@piece()
def signal_2(s):
    """On a mast that reaches over the road."""
    s.box((.40, .026, .40), (0, .013, 0), layer='metal', tint=GALV, bevel=.006)
    bolts(s, .23, .040)
    s.lathe([(.102, .02), (.096, 1.0), (.082, 1.06), (.072, 4.58), (.078, 4.60), (0, 4.64)], 10, tint='#969992')
    hatch_door(s, 0, .62, .098, .12, .36)
    s.tube([(0, 4.28, 0), (0, 4.44, .7), (0, 4.50, 1.6), (0, 4.50, 2.72)], lambda t: .058 - .018 * t, 7, tint='#969992', soften=1)
    s.lathe([(.090, 4.20), (.096, 4.28), (.090, 4.36)], 10, tint='#7c7f7a')
    s.bar((0, 3.62, .06), (0, 4.43, 1.0), .034, tint='#969992')
    s.bar((0, 4.50, 2.34), (0, 4.36, 2.34), .05, tint='#2b2d2f')
    signal_head(s, (0, 3.92, 2.42), board=True)
    signal_head(s, (0, 2.62, .23))
    for y in (2.36, 2.86):
        s.bar((0, y, .05), (0, y, .14), .05, .03, tint='#2b2d2f')
    s.box((.030, .30, .92), (0, 4.50, 1.30), (.03, 0, 0), 'metal', '#5d7383', bevel=.006)     # a street sign nobody can read any more
    s.tube([(0, 4.42, 2.3), (.02, 4.30, 2.0), (-.02, 4.28, 1.5), (0, 4.40, 1.0)], .010, 4, tint='#17181a', soften=1)


@piece()
def barrier(s):
    """A concrete road barrier, two metres of it."""
    prof = [(.31, 0), (.31, .075), (.265, .24), (.125, .80), (.095, .835)]
    ring = [(x, y) for x, y in prof] + [(-x, y) for x, y in reversed(prof)]
    zs = [-1.0, -.965, -.45, .1, .6, .965, 1.0]
    rows = []
    for z in zs:
        end = abs(z) > .99
        rows.append([(x * (.94 if end else 1), y - (.018 if end and y > .5 else 0) + (s.r.uniform(-.012, .004) if y > .7 else 0), z) for x, y in ring])
    # a corner knocked off
    for i in (0, 1):
        for j in (3, 4, 5):
            x, y, z = rows[i][j]
            rows[i][j] = (x * .9, y - (.17 if i == 0 else .05), z)
    bm = bmesh.new()
    R = [[bm.verts.new(p) for p in row] for row in rows]
    n = len(ring)
    for a, b in zip(R, R[1:]):
        for j in range(n - 1):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    outward(bm)
    side = lambda c, m: abs(m.x) > .5 and c.y < .81
    top = bm.copy()
    s.add(bm, 'things', close=False, soft=34, look=lambda c, m: [on('barrier', 1.02 + p.z * (-1 if m.x > 0 else 1), .92 - p.y) for p in c], drop=only(side))
    s.add(top, 'concrete', '#77746c', close=False, soft=34, drop=side)
    for row, q in ((rows[0], -1), (rows[-1], 1)):
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(p) for p in row])
        bm.normal_update()
        if next(iter(bm.faces)).normal.z * q < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
        s.add(bm, 'rubble' if q < 0 else 'concrete', '#77746c', close=False)
    for z in (-.55, .55):
        s.tube([(0, .80, z - .09), (0, .895, z - .05), (0, .895, z + .05), (0, .80, z + .09)], .010, 4, tint='#6b4632', caps=False)


def cone(s, bend=None):
    s.box((.40, .035, .40), (0, .0175, 0), layer='things', bevel=.03, look=flat('cone_foot', .42, .42, v=lambda p: p.z), drop=lambda c, n: n.y < -.9)
    rows = [(.150, .035), (.128, .15), (.100, .30), (.080, .42), (.064, .50), (.050, .58), (.024, .705)]
    s.lathe(rows, 12, layer='things', tint='#ffffff', look=round_('cone', .48, .72), bend=bend)
    s.lathe([(.024, .705), (.016, .700), (.012, .62)], 8, layer='inner', tint='#1a1614', bend=bend)


@piece()
def cone_1(s):
    cone(s, lambda p: (p.x + .02 * (p.y / .7) ** 2, p.y, p.z))


@piece()
def cone_2(s):
    """Run over: on its side, squashed."""
    lie = .30                                            # half its foot's width holds it up
    s.T = place((0, .196, -.25), (math.pi / 2 - lie + .06, .0, .0))
    cone(s, lambda p: (p.x * (1 + .25 * p.y), p.y, p.z * (1 - .35 * math.sin(min(1, p.y / .55) * math.pi) ** 2)))


@piece()
def bench(s):
    """Cast sides, five boards; one of them has come off at one end."""
    for x in (-.70, .70):
        s.tube([(x, 0, .27), (x, .22, .235), (x, .40, .26), (x, .435, .20)], .022, 5, tint=CAST, soften=1)
        s.tube([(x, 0, -.27), (x, .20, -.20), (x, .43, -.21), (x, .62, -.27), (x, .84, -.33)], .024, 5, tint=CAST, soften=1)
        s.bar((x, .425, .25), (x, .425, -.21), .035, .045, tint=CAST, ends=True)
        s.tube([(x, .42, .24), (x, .60, .24), (x, .64, .16), (x, .63, -.26)], .018, 5, tint=CAST, soften=1)
        for z in (.27, -.27):
            s.box((.07, .02, .10), (x, .01, z), layer='metal', tint=CAST, drop=lambda c, n: n.y < -.9)
        s.bar((x, .16, .23), (x, .16, -.21), .020, tint=CAST)
    boards = [((0, .462, .215), (0, 0, 0)), ((0, .465, .085), (0, 0, 0)), ((.02, .36, -.045), (0, .10, -.16)), ((0, .615, -.245), (-1.29, 0, 0)), ((0, .760, -.292), (-1.29, 0, 0))]
    for k, (at, rot) in enumerate(boards):
        def look(c, n, k=k):
            if abs(n.y) > .7:
                return [on('planks', .93 + p.x, .72 - (.144 * k + .072 + p.z)) for p in c]
            if abs(n.z) > .7:
                return [on('planks', .93 + p.x, .72 - (.144 * k + .072 + p.y)) for p in c]
            return [on('planks', .93 + p.y, .72 - (.144 * k + .072 + p.z)) for p in c]
        s.box((1.76, .034, .112), at, rot, 'things', bevel=.008, cuts=1, look=look, bend=lambda p: (p.x, p.y - .012 * math.cos(p.x * 1.7), p.z))


@piece()
def hydrant(s):
    skin = lambda x=0, z=0, k=1.0: dict(layer='things', tint='#ffffff', tag='paint', look=round_('hydrant', .36, .80, x, z, k))
    s.lathe([(.165, 0), (.165, .035), (.120, .045), (.108, .10), (.104, .50), (.128, .52), (.128, .565), (.112, .58), (.100, .65), (.066, .715), (.030, .74), (0, .745)], 14, **skin())
    s.lathe([(.034, .73), (.034, .775), (0, .78)], 5, tint='#7d7f7c')
    for k in range(6):
        a = k * math.pi / 3
        s.box((.022, .024, .022), (.147 * math.cos(a), .045, .147 * math.sin(a)), layer='metal', tint=GALV, drop=lambda c, n: n.y < -.9)
        s.box((.018, .018, .018), (.119 * math.cos(a), .572, .119 * math.sin(a)), layer='metal', tint=GALV, drop=lambda c, n: n.y < -.9)
    for rot, r, out in (((0, 0, -math.pi / 2), .048, .175), ((0, 0, math.pi / 2), .048, .175), ((math.pi / 2, 0, 0), .066, .195)):
        s.lathe([(r, .08), (r, out - .045), (r + .012, out - .040), (r + .012, out - .008), (r * .5, out), (0, out)], 8, (0, .415, 0), rot, **skin(k=.6))
    s.tube([(.10, .47, .06), (.12, .36, .12), (.05, .32, .175), (.02, .37, .20)], .006, 4, tint='#4b4d4c', soften=1)


@piece()
def booth(s):
    """Where one paid for parking."""
    s.box((2.0, .15, 2.0), (0, .075, 0), layer='concrete', tint='#8d897f', bevel=.02, drop=lambda c, n: n.y < -.9)
    for view, turn in (('booth_door', 0), ('booth_window', math.pi / 2), ('booth_window', math.pi), ('booth_broken', -math.pi / 2)):
        M = Matrix.Rotation(turn, 4, 'Y')
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(V(p)) for p in ((-.84, .15, .835), (.84, .15, .835), (.84, 2.27, .835), (-.84, 2.27, .835))])
        s.add(bm, 'things', M=M, look=wall(view, 1.72, 2.31), close=False, tag='paint')
    for x in (-.83, .83):
        for z in (-.83, .83):
            s.box((.075, 2.14, .075), (x, 1.21, z), layer='metal', tint='#8b8e8a', bevel=.01, drop=lambda c, n: abs(n.y) > .9)
    s.box((.62, .035, .20), (-.39, 1.07, .92), layer='metal', tint='#a3a59f', bevel=.006)                          # the counter
    # the roof: a tray with a rim, what the wind left in it
    s.box((2.26, .10, 2.26), (0, 2.31, 0), layer='metal', tint='#a3a59f', bevel=.018)
    s.box((2.14, .012, 2.14), (0, 2.366, 0), layer='roof', tint='#8a857a', drop=lambda c, n: n.y < .9)
    for q in (-1, 1):
        s.box((2.26, .05, .045), (0, 2.38, q * 1.107), layer='metal', tint='#a3a59f', drop=lambda c, n: n.y < -.9)
        s.box((.045, .05, 2.17), (q * 1.107, 2.38, 0), layer='metal', tint='#a3a59f', drop=lambda c, n: n.y < -.9)
    s.box((.62, .26, .36), (-.42, 2.50, -.45), (0, .06, 0), 'metal', '#c4c4ba', bevel=.015, drop=lambda c, n: n.y < -.9)
    s.lathe([(.135, 0), (.125, .012), (0, .006)], 10, (-.32, 2.63, -.45), tint='#232527')
    s.box((1.22, .32, .05), (0, 2.555, .72), (-.06, 0, 0), 'metal', '#878b8b', bevel=.006, drop=lambda c, n: n.z > .9)
    s.box((1.22, .32, .052), (0, 2.555, .721), (-.06, 0, 0), 'things', look=flat('booth_sign', 1.24, .34), drop=only(lambda c, n: n.z > .9))
    for x in (-.45, .45):
        s.bar((x, 2.37, .50), (x, 2.60, .69), .025, tint=STEEL)


def build(names=None):
    out = []
    for n, (flags, f) in PIECES.items():
        if names is None or n in names:
            s = Piece(n, **{**dict(ground=True, wall=False), **flags})
            f(s)
            out.append(s.done())
            print(f'{n} {len(s.pos)}', end='  ', flush=True)
    print()
    return out


if __name__ == '__main__':
    names = sys.argv[1:] or None
    path = f'{WORK}/part.bin' if names else f'{WORK}/props.bin'
    write(build(names), path, scale=1 / 5000)               # (street lamps are six metres tall)
    count, bad, head = check(path)
    print(path, len(count), 'pieces', sum(count.values()), 'triangles', head['vertices'], 'vertices')
    print('BAD' if bad else 'check: fine', *bad, sep='\n  ' if bad else ' ')
    sys.exit(bool(bad))
