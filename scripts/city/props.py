"""What stands in the streets → .models/city/props.bin. python props.py [names…]: builds all, or the named ones into part.bin.

File space is the game's: x right, y up, z forward (a car's nose). Collision shapes: src/sim/prop-shapes.ts."""
import json
import math
import sys

import bpy  # noqa: F401  (first: it brings bmesh)
import bmesh
import numpy as np

from bl_mesh import Piece, V, check, write
from tex import WORK
from vehicles import HATCH, PAGE, PPM, SEDAN, VAN

PIECES = {}
SIZE = PAGE / PPM                     # metres the vehicles' page covers
VIEW = json.load(open(f'{WORK}/vehicles.json'))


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
    s.add(bm, 'vehicles', look=projected(b, **views), soft=38, close=False)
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


def wheel(s, x, z, r=.31, width=.19, flat=0.0, face='wheel_1', turn=0.0, seg=14, layer='vehicles'):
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
    write(build(names), path)
    count, bad, head = check(path)
    print(path, len(count), 'pieces', sum(count.values()), 'triangles', head['vertices'], 'vertices')
    print('BAD' if bad else 'check: fine', *bad, sep='\n  ' if bad else ' ')
    sys.exit(bool(bad))
