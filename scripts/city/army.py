"""What the army left in the streets: carriers, barriers, tents, gear (props.py builds them with the rest).

The bodies' lines and all their pictures are in army_views.py, on the page `army`. Everything tagged `paint` takes the colour
the game gives the piece. Collision shapes: src/sim/prop-shapes.ts."""
import math

import bmesh
import numpy as np
from mathutils import Matrix, noise

from army_views import APC, PATROL, TRUCK
from bl_mesh import V, place
from props import CAST, CON, CORE, GALV, STEEL, bolts, flat, lump, on, only, piece, wall

PLAIN = '#f2f0e8'                                     # steel that is painted: the game says in what colour
DARK, OLIVE, ROPE, TIMBER = '#26251f', '#6b6a55', '#8d8470', '#8b7a60'
IN = '#1b1a16'


def skin(body, name, tall=None, half=None, end=None):
    """Each face of a hull shows the view it faces most (`<name>_side/_top/_front/_rear`); `end(p)`: the place for both ends instead."""
    tall, half = tall or body.tall, half or body.half_w

    def look(c, n):
        if abs(n.x) > .55 and abs(n.x) > abs(n.z):
            return [on(f'{name}_side', p.z - body.z0, tall - p.y) for p in c]
        if n.y > .42 or n.y < -.7:
            return [on(f'{name}_top', p.z - body.z0, half - p.x) for p in c]
        if end:
            return [end(p) for p in c]
        return [on(f'{name}_front' if n.z > 0 else f'{name}_rear', p.x + half, tall - p.y) for p in c]
    return look


def plate_no(s, view, body, z, y, w, h, x_at, tall=None, layer='hangar'):
    """Both sides of a body show the same picture, so on its left the number would read backwards: a plate screwed on there, with
    its number the right way round. `x_at(y)`: how far out the wall is."""
    tall = tall or body.tall
    n, m = w / 2, h / 2
    s.sheet(lambda u, v: V((x_at(y - m + h * v) + .012, y - m + h * v, z + n - w * u)), 1, 1, layer, two=False, tag='paint',
            look=lambda c, k: [on(view, 2 * z - p.z - body.z0, tall - p.y) for p in c])


def ring(half):
    """A whole cross-section from its right half, given from the bottom up."""
    return [(x, y) for x, y in half] + [(-x, y) for x, y in half[::-1]]


def tyre(s, x, z, r, width, flat=0.0, seg=18):
    """A cross-country wheel, its outside away from the middle. The face is a picture, the tread has shoulders."""
    side = 1 if x > 0 else -1
    k = .62 / r
    y0 = r * (1 - flat)
    prof = [(width / 2 - .10, 0), (width / 2 - .09, .34 / k), (width / 2 - .01, .42 / k), (width / 2, r - .07), (width / 2 - .05, r), (-width / 2 + .05, r), (-width / 2, r - .08), (-width / 2, .3 / k)]
    a = np.linspace(0, 2 * math.pi, seg, False) + s.r.uniform(0, 1)
    bm, rows, where = bmesh.new(), [], {}
    for d, q in prof:
        row = []
        for t in a[:1] if q == 0 else a:
            y, w = y0 + q * math.sin(t), d
            if y < 0:                                         # it gives way under the weight
                w += math.copysign(-y * .7, d) if abs(d) > width / 2 - .06 else 0
                y = 0
            v = bm.verts.new((x + side * w, y, z + q * math.cos(t)))
            where[tuple(round(e, 4) for e in v.co)] = (q * k * math.cos(t), q * k * math.sin(t))
            row.append(v)
        rows.append(row)
    for u, w in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            f = (u[0], w[i], w[j]) if len(u) == 1 else (u[i], w[i], w[j], u[j])
            bm.faces.new(f if side > 0 else f[::-1])
    bm.normal_update()
    if rows and sum(f.normal.x for f in bm.faces if len(f.verts) == 3) * side < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    s.add(bm, 'army', look=lambda c, n: [on('army_wheel', .62 + u, .62 - v) for u, v in (where[tuple(round(e, 4) for e in p)] for p in c)], soft=44, close=False, tag='paint')


def rope(s, *pts, r=.012, tint=ROPE, seg=3):
    s.tube(pts, r, seg, tint=tint, caps=False)


def can(s, at, turn=0.0):
    """A jerrycan."""
    M = place(at, (0, turn, 0))
    old, s.T = s.T, s.T @ M
    s.box((.35, .44, .16), (0, .22, 0), layer='army', bevel=.03, tag='paint', look=wall('jerry', .38, .46))
    s.box((.22, .035, .03), (-.03, .46, 0), layer='metal', tint=OLIVE)
    s.lathe([(.035, .43), (.035, .48), (0, .48)], 6, (.12, 0, 0), layer='metal', tint=DARK)
    s.T = old


def bundle(s, p, q, r):
    """A tarpaulin rolled up and strapped."""
    s.tube([p, V(p).lerp(V(q), .5) + V((0, -.02, 0)), q], r, 7, 'cloth', OLIVE)
    for t in (.2, .8):
        a, b = V(p).lerp(V(q), t - .02), V(p).lerp(V(q), t + .02)
        s.tube([a, b], r + .012, 7, 'cloth', DARK)


def gun(s, at, turn, up=0.0, k=1.0):
    """A machine gun on its cradle, muzzle towards +z before it is turned."""
    old, s.T = s.T, s.T @ place(at, (-up, turn, 0)) @ Matrix.Scale(k, 4)
    s.box((.11, .15, .62), (0, 0, 0), layer='metal', tint=DARK, bevel=.015)
    s.tube([(0, .01, .30), (0, .01, 1.22)], .030, 6, tint=DARK)
    s.tube([(0, .01, .34), (0, .01, .72)], .046, 6, tint='#33322c')
    s.tube([(0, .01, 1.20), (0, .01, 1.34)], .042, 6, tint=DARK)
    s.box((.20, .20, .30), (-.17, -.02, .02), layer='metal', tint=OLIVE, bevel=.01)
    s.box((.05, .14, .05), (0, -.12, .05), layer='metal', tint=DARK)
    s.T = old


# vehicles -----------------------------------------------------------------------
@piece(span=1.0)
def apc(s):
    """Eight wheels, a boat's nose, a remote gun; left with one tyre flat and a roof hatch open."""
    b = APC
    look = skin(b, 'apc')
    full = lambda low=.52, w=1.38, x=1.09, top=2.16, lip=1.22: [(.84, low), (.88, lip - .02), (w - .07, lip), (w, lip + .15), (x, top - .02), (x - .07, top)]
    rows = [(3.85, [(.62, 1.14), (.78, 1.20), (.98, 1.23), (1.03, 1.30), (.96, 1.37), (.88, 1.39)]),
            (3.52, [(.74, .86), (.84, 1.18), (1.16, 1.22), (1.24, 1.37), (1.05, 1.53), (.97, 1.55)]),
            (3.10, [(.80, .56), (.88, 1.20), (1.31, 1.22), (1.38, 1.37), (1.14, 1.75), (1.05, 1.78)]),
            (2.34, full()), (.60, full()), (-1.60, full()), (-3.58, full()), (-3.75, [(.84, .60), (.88, 1.20), (1.29, 1.22), (1.36, 1.37), (1.10, 2.06), (1.03, 2.09)])]
    s.loft([[(x, y, z) for x, y in ring(h)] for z, h in rows], 'army', end='army', soft=26, tag='paint', look=look)
    for z, f in zip(b.wheels, (.0, .12, 0, 0)):
        for q in (-1, 1):
            tyre(s, q * 1.16, z, b.r, .40, f if q > 0 else .02)
            s.box((.34, .16, .16), (q * .90, .62, z), layer='metal', tint=DARK)
    # headlights in their cages, hooks
    for q in (-1, 1):
        s.box((.30, .22, .24), (q * .93, 1.60, 3.42), layer='metal', tint=PLAIN, bevel=.02, tag='paint')
        for x in (-.07, .07):
            s.lathe([(.058, 0), (.058, .02), (0, .012)], 8, (q * .93 + x, 1.61, 3.54), (math.pi / 2, 0, 0), 'metal', '#b5b2a6')
        for x in (-.13, 0, .13):
            s.bar((q * .93 + x, 1.49, 3.60), (q * .93 + x, 1.74, 3.58), .018, tint=DARK)
        s.tube([(q * .55, .80, 3.34), (q * .55, .74, 3.50), (q * .55, .86, 3.58), (q * .55, .96, 3.52)], .030, 5, tint=DARK)
        # mirrors on stalks
        s.bar((q * 1.05, 1.76, 2.95), (q * 1.24, 2.10, 3.02), .022, tint=DARK)
        s.box((.17, .24, .05), (q * 1.26, 2.12, 3.02), (0, q * .3, 0), 'metal', DARK, bevel=.012)
    # the driver's hatch and his periscopes, front left
    s.lathe([(.33, 2.14), (.33, 2.20), (.29, 2.235), (0, 2.25)], 12, (.55, 0, 1.72), layer='metal', tint=PLAIN, tag='paint')
    for a in (-.6, 0, .6):
        s.box((.16, .09, .08), (.55 + .43 * math.sin(a), 2.20, 1.72 + .43 * math.cos(a)), (0, a, 0), 'metal', DARK, bevel=.01)
    # the commander's cupola, its lid thrown back
    s.lathe([(.42, 2.14), (.42, 2.24), (.36, 2.30), (.31, 2.30), (.31, 2.17), (0, 2.17)], 14, (.52, 0, .66), layer='metal', tint=PLAIN, tag='paint')
    s.lathe([(0, 2.172), (.30, 2.172)][::-1], 14, (.52, .004, .66), layer='metal', tint='#0d0c0a')
    s.lathe([(0, 0), (.33, 0), (.33, .04), (.28, .07), (0, .08)], 12, (.52, 2.30, .28), (-1.15, 0, 0), 'metal', PLAIN, tag='paint')
    # the remote station
    s.lathe([(.46, 2.15), (.46, 2.21), (.34, 2.25), (.30, 2.40), (0, 2.40)], 14, (-.30, 0, -.10), layer='metal', tint=PLAIN, tag='paint')
    old, s.T = s.T, place((-.30, 2.40, -.10), (0, -.42, 0))
    s.box((.50, .10, .56), (0, .05, 0), layer='metal', tint=PLAIN, bevel=.02, tag='paint')
    for x in (-.22, .22):
        s.box((.05, .34, .34), (x, .24, .04), layer='metal', tint=PLAIN, bevel=.015, tag='paint')
    s.box((.20, .22, .30), (.36, .30, .06), layer='metal', tint=DARK, bevel=.02)
    s.lathe([(.06, 0), (.06, .02), (0, .01)], 8, (.36, .32, .215), (math.pi / 2, 0, 0), 'metal', '#5c6664')
    gun(s, (0, .33, .16), 0, -.07, 1.15)
    s.T = old
    # smoke launchers on the shoulders
    for q in (-1, 1):
        for k in range(3):
            p = V((q * (.98 + .02 * k), 2.10, .98 + .15 * k))
            s.tube([p, p + V((q * .13, .13, .15))], .042, 6, tint=DARK)
    # men's hatches: one shut, one open
    for x, z, up in ((.44, -1.35, 0), (-.44, -1.35, 1.9)):
        if up:
            s.box((.70, .012, 1.56), (x, 2.172, -2.16), layer='metal', tint='#0b0a09', drop=only(lambda c, n: n.y > .9))
            s.box((.74, .05, 1.62), (x - .37 - .37 * math.cos(up - math.pi / 2) * .35, 2.17 + .35, -2.16), (0, 0, 1.25), 'army', bevel=.012, tag='paint', look=flat('canvas', 3, 3, lambda p: p.x, lambda p: p.z))
        else:
            s.box((.74, .05, 1.62), (x, 2.185, -2.16), layer='army', bevel=.012, tag='paint', look=lambda c, n: [on('apc_top', p.z - 2.16 - b.z0, b.half_w - (p.x + x)) for p in c])
    # what the crew tied on
    bundle(s, (-1.13, 2.16, -3.1), (-1.13, 2.16, -1.5), .13)
    bundle(s, (1.0, 2.28, -3.35), (-.1, 2.28, -3.35), .12)
    s.box((.46, .30, .60), (.86, 2.31, -1.02), (0, .06, 0), 'army', bevel=.012, tag='paint', look=wall('crate', .60, .16))
    for k in range(2):
        can(s, (1.02, 2.15, -.42 + k * .20), math.pi / 2)
    for x, z, h in ((-.92, -3.40, 1.5), (.92, -.02, 1.1)):
        s.lathe([(.05, 2.12), (.05, 2.24), (.025, 2.30)], 6, (x, 0, z), tint=DARK)
        rope(s, (x, 2.28, z), (x + .02, 2.3 + h * .6, z - .06), (x + .06, 2.3 + h, z - .22), r=.011, tint=DARK)
    # the ramp's step and lamps behind
    s.box((1.5, .10, .22), (0, .56, -3.84), layer='metal', tint=DARK, bevel=.02)


@piece(span=1.0)
def patrol(s):
    """An armoured car, its driver's door left open."""
    b = PATROL
    look = skin(b, 'patrol')

    def low(z):
        y = b.sill
        for c in b.wheels:
            if abs(z - c) < b.arch_r:
                y = max(y, b.r + math.sqrt(b.arch_r ** 2 - (z - c) ** 2))
        return y
    zs = {2.80, 2.70, 1.42, .86, .5, -.4, -2.42, -2.60}
    for c in b.wheels:
        zs |= {c + b.arch_r * math.cos(a) for a in np.linspace(0, math.pi, 7)}
    out = []
    for z in sorted(zs, reverse=True):
        if not out or out[-1] - z > .05:
            out.append(z)
    rows = []
    for z in out:
        y, end = low(z), z > 2.75 or z < -2.55
        w = 1.10 - (.06 if end else 0)
        if z >= b.cowl:                                         # the bonnet
            t = 1.46 + .12 * (2.80 - z) / 1.38
            h = [(w - .06, y), (w, y + .05), (w + .02, max(1.12, y + .10)), (w - .02, max(1.36, y + .14)), (.92, t - .01), (.86, t)]
        else:
            k = min(1, (b.cowl - z) / (b.cowl - b.roof[0]))
            t = 1.58 + (2.30 - 1.58) * k
            x = 1.04 - .10 * k
            h = [(w - .06, y), (w, y + .05), (w + .05, max(1.12, y + .10)), (w + .05, 1.42), (x, t - .03), (x - .06, t)]
            if end:
                h = [(a - .03, c) for a, c in h]
        rows.append([(x, y, z) for x, y in ring(h)])
    s.loft(rows, 'army', end='army', soft=26, tag='paint', look=look)
    # under it: frame, axles, dark arches
    s.box((1.30, .30, 5.0), (0, .62, .05), layer='inner', tint=IN)
    for z, f in zip(b.wheels, (.10, 0)):
        s.tube([(-.9, b.r, z), (.9, b.r, z)], .09, 6, tint=DARK)
        s.box((2.04, .05, 1.30), (0, 1.27, z), layer='inner', tint=IN)
        for q in (-1, 1):
            tyre(s, q * .99, z, b.r, .36, f if q < 0 else .02)
            # mudguard lips
            a = np.linspace(.12, math.pi - .12, 7)
            s.loft([[(q * x, b.r + (b.arch_r + o) * math.sin(t), z + (b.arch_r + o) * math.cos(t)) for x, o in ((1.08, 0), (1.22, .0), (1.22, .05), (1.08, .06))] for t in a], 'metal', DARK, end='metal')
    # bumper with its winch, tow eyes, bull bar
    s.box((2.10, .26, .20), (0, .78, 2.86), layer='army', bevel=.03, look=lambda c, n: [on('patrol_front', p.x + 1.2, 2.40 - .78 - p.y) for p in c])
    for x in (-.5, .5):
        s.bar((x, .86, 2.98), (x, 1.50, 2.94), .055, tint=DARK)
    for y in (1.12, 1.48):
        s.tube([(-.86, y - .1, 2.92), (-.66, y, 2.96), (.66, y, 2.96), (.86, y - .1, 2.92)], .030, 6, tint=DARK)
    # roof: the gunner's shield, his gun, a hatch lid
    s.lathe([(.54, 2.28), (.54, 2.36), (.47, 2.38), (.47, 2.30)], 16, (0, 0, -.10), layer='metal', tint=PLAIN, tag='paint')
    s.lathe([(.47, 2.31), (0, 2.31)], 14, (0, 0, -.10), layer='metal', tint='#0b0a09')
    old, s.T = s.T, place((0, 2.36, -.10), (0, .55, 0))
    for x0, z0, x1, z1 in ((-.62, .20, -.36, .56), (-.36, .56, -.10, .60), (.10, .60, .36, .56), (.36, .56, .62, .20)):
        s.loft([[(x0, .02, z0), (x0 * .97, .52, z0 * .97), (x0 * .97, .52, z0 * .97 - .025), (x0, .02, z0 - .025)], [(x1, .02, z1), (x1 * .97, .52, z1 * .97), (x1 * .97, .52, z1 * .97 - .025), (x1, .02, z1 - .025)]], 'metal', PLAIN, end='metal', tag='paint')
    gun(s, (0, .26, .46), 0, .10)
    s.T = old
    s.box((.62, .045, .98), (.40, 2.325, -1.68), layer='army', bevel=.012, tag='paint', look=lambda c, n: [on('patrol_top', p.z - 1.68 - b.z0, 1.2 - p.x - .40) for p in c])
    # the open door: a slab of steel a hand thick
    x, z = 1.13, .98
    old, s.T = s.T, place((x, 0, z), (0, -1.05, 0))
    s.box((.09, 1.30, .88), (.0, 1.38, -.45), layer='army', bevel=.015, tag='paint', look=lambda c, n: [on('patrol_side', p.z - .45 + .98 - b.z0, 2.40 - 1.38 - p.y) for p in c])
    s.T = old
    s.box((.015, 1.26, .84), (1.146, 1.40, .53), layer='metal', tint='#0b0a09', drop=only(lambda c, n: n.x > .9))
    # what hangs on it
    for q in (-1, 1):
        s.box((.05, .30, .20), (q * 1.30, 1.72, 1.30), (0, q * .25, 0), 'metal', DARK, bevel=.015)
        s.bar((q * 1.06, 1.62, 1.26), (q * 1.28, 1.70, 1.30), .028, tint=DARK)
    old, s.T = s.T, place((-.62, 1.22, -2.68), (0, math.pi / 2, 0))
    tyre(s, .02, 0, .50, .24, seg=14)
    s.T = old
    can(s, (.62, 1.0, -2.72), 0)
    bundle(s, (-.80, 2.40, -1.2), (-.80, 2.40, -2.2), .11)
    rope(s, (.80, 2.28, -2.25), (.82, 3.0, -2.3), (.88, 3.7, -2.5), r=.011, tint=DARK)


@piece(span=1.0)
def truck(s):
    """A lorry with its canvas up, the back flap loose."""
    b = TRUCK
    z0, z1 = b.cab

    def look(c, n):
        if abs(n.x) > .6:
            return [on('truck_side', p.z - 1.80, 2.80 - p.y) for p in c]
        if n.y > .5 or n.y < -.8:
            return [on('truck_top', p.z - 1.80, 1.25 - p.x) for p in c]
        return [on('truck_front', p.x + 1.25, 2.80 - p.y) for p in c]
    rows = [(z1, [(1.10, 1.00), (1.17, 1.08), (1.20, 1.84), (1.14, 1.90), (1.10, 1.92)]), (z1 - .10, [(1.14, .92), (1.24, .98), (1.24, 1.86), (1.18, 2.06), (1.10, 2.10)]),
            (z1 - .42, [(1.14, .92), (1.24, .98), (1.24, 1.88), (1.12, 2.62), (1.02, 2.70)]), (z0 + .30, [(1.14, .92), (1.24, .98), (1.24, 1.88), (1.12, 2.66), (1.02, 2.74)]), (z0, [(1.14, .92), (1.24, .98), (1.24, 1.88), (1.12, 2.62), (1.02, 2.70)])]
    s.loft([[(x, y, z) for x, y in ring(h)] for z, h in rows], 'army', end='army', soft=28, tag='paint', look=look)
    # frame, tank, wheels
    s.box((.86, .26, 7.0), (0, .86, -.1), layer='metal', tint=IN)
    s.box((2.3, .30, .22), (0, .78, 3.66), layer='army', bevel=.03, look=lambda c, n: [on('truck_front', (p.x + 1.25) * .35 + .1, 2.80 - 1.08 - p.y * .4) for p in c])
    for z, twin in zip(b.wheels, (False, True, True)):
        s.tube([(-1, b.r, z), (1, b.r, z)], .09, 6, tint=DARK)
        for q in (-1, 1):
            tyre(s, q * (.98 if twin else 1.0), z, b.r, .46 if twin else .32, .13 if (q, twin) == (1, False) else .02, seg=16)
    s.tube([(.86, .80, .20), (.86, .80, 1.15)], .27, 9, tint=OLIVE)
    s.box((.40, .46, .62), (-.92, .78, .72), layer='metal', tint=DARK, bevel=.02)
    for q in (-1, 1):
        a = np.linspace(.25, math.pi - .25, 5)
        s.loft([[(q * x, b.r + .70 * math.sin(t), 2.72 + .72 * math.cos(t)) for x in (.80, 1.26)] + [(q * x, b.r + .74 * math.sin(t), 2.72 + .76 * math.cos(t)) for x in (1.26, .80)] for t in a], 'metal', DARK, end='metal')
        s.box((.07, .40, .22), (q * 1.42, 2.02, 3.42), (0, q * .2, 0), 'metal', DARK, bevel=.02)
        s.bar((q * 1.18, 2.24, 3.34), (q * 1.42, 2.18, 3.42), .025, tint=DARK)
    s.tube([(-1.06, 1.0, 1.70), (-1.06, 2.86, 1.70), (-1.10, 2.98, 1.62)], .06, 7, tint=DARK)
    # the bed and its sides
    a0, a1 = b.bed
    bed = lambda c, n: [on('truck_bed', p.z - (a0 + a1) / 2 * -1 * 0 + (a1 - a0) / 2 + .02, .31 - p.y) for p in c] if abs(n.x) > .7 else [on('truck_bed', p.x + 1.3, .31 - p.y) for p in c]
    s.box((2.46, .60, a1 - a0), (0, b.floor + .30, (a0 + a1) / 2), layer='army', tag='paint', look=bed, drop=lambda c, n: abs(n.y) > .9)
    s.box((2.40, .06, a1 - a0 - .04), (0, b.floor, (a0 + a1) / 2), layer='wood', tint=TIMBER)
    # canvas over five hoops, sagging between them
    nz, na = 20, 10

    def tilt(u, v):
        z = a0 + .04 + u * (a1 - a0 - .06)
        t = v * math.pi
        sag = .5 - .5 * math.cos(u * 5 * 2 * math.pi)
        x, y = -math.cos(t), math.sin(t) ** .45 if 0 < t < math.pi else 0
        x = math.copysign(abs(x) ** .42, x)
        base = b.floor + .50
        return V((x * (1.25 - .035 * sag * math.sin(t)), base + (b.top - base) * y - .055 * sag * math.sin(t) ** 2, z))
    s.sheet(tilt, nz, na, 'army', two=False, soft=60, tag='paint', look=canvas_on(lambda p: p.z + 4, lambda p: p.y + abs(p.x)))
    # back: open dark, one flap hanging
    def end(k, z):
        return lambda u, v: V((lambda p: (p.x * (1 - v) * .97, b.floor + .5 + (p.y - b.floor - .5) * (1 - v) * .98, z))(tilt(k, u if k else 1 - u)))
    s.sheet(end(0, a0 + .16), na, 1, 'metal', '#0a0908', two=True)
    s.sheet(end(1, a1 - .04), na, 1, 'army', tag='paint', two=True, look=canvas_on(lambda p: p.x + 1.4, lambda p: p.y + 1))
    s.sheet(lambda u, v: V((-1.18 + u * 1.25, b.floor + .62 + v * 1.12 * (1 - .10 * u), a0 - .02 - .10 * math.sin(u * 6) * (1 - v) - .10 * (1 - v))), 5, 3, 'army', tag='paint', soft=60, look=canvas_on(lambda p: p.x + 1.4, lambda p: p.y))


def canvas_on(u, v, view='canvas', size=3.2, scale=1.0):
    """Plain cloth by two coordinates; each face lies wholly on the picture, turned back where it would run off it."""
    def fold(q):
        q = q % (2 * size)
        return min(size - .02, max(.02, q if q < size else 2 * size - q))

    def look(c, n):
        return [on(view, fold(u(p) * scale), fold(v(p) * scale)) for p in c]
    return look


# in the road --------------------------------------------------------------------
def angle(s, p, q, w=.15, t=.014, tint='#75604e'):
    """An L-section of rolled steel from p to q, its inner corner up."""
    p, q = V(p), V(q)
    d = (q - p).normalized()
    side = d.cross(V((0, 1, 0))).normalized()
    up = side.cross(d)
    for e in ((side + up).normalized(), (up - side).normalized()):
        o = e.cross(d).normalized() * t
        bm = bmesh.new()
        r = [[bm.verts.new(a + g) for g in (V((0, 0, 0)), e * w, e * w + o, o)] for a in (p, q)]
        for i in range(4):
            bm.faces.new((r[0][i], r[0][(i + 1) % 4], r[1][(i + 1) % 4], r[1][i]))
        bm.faces.new(r[0])
        bm.faces.new(r[1])
        s.add(bm, 'metal', tint)


def hedgehog(s, turn, tint):
    """Three crossed angles of steel, 2.0 m long: whichever way it is pushed it stands on three feet."""
    L, c = 2.0, V((0, .60, 0))
    for k in range(3):
        a = turn + k * 2 * math.pi / 3
        d = V((math.cos(a) * math.sqrt(2 / 3), math.sqrt(1 / 3), math.sin(a) * math.sqrt(2 / 3)))
        side = V((math.cos(a + math.pi / 2), 0, math.sin(a + math.pi / 2))) * .06
        angle(s, c + side - d * L / 2, c + side + d * L / 2, tint=tint)
        foot = c + side - d * L / 2
        s.box((.26, .02, .26), (foot.x, .012, foot.z), (0, a, 0), 'metal', tint)
        e = c + side + d * .02
        s.box((.30, .02, .30), tuple(e + V((0, .10, 0))), (.5 * math.sin(a), a, .5 * math.cos(a)), 'metal', tint)


@piece()
def hedgehog_1(s):
    hedgehog(s, .3, '#8a6a52')


@piece()
def hedgehog_2(s):
    """Tied to its neighbour with wire."""
    hedgehog(s, 1.1, '#75706a')
    s.tube([(-.42, .95, .30), (-.10, .62, .16), (.20, .70, -.05), (.50, 1.05, -.1)], .016, 4, tint='#6b5a4c', soften=1)


def tooth(s, broken=False):
    """A dragon's tooth: a truncated pyramid of poured concrete on its foot."""
    rows = []
    for y, w in ((0, .52), (.14, .52), (.18, .45), (.62, .30), (.96, .19), (1.0, .165)):
        rows.append([(x * w, y, z * w) for x, z in ((-1, -1), (-.86, -1), (.86, -1), (1, -1), (1, 1), (.86, 1), (-.86, 1), (-1, 1))])
    if broken:
        rows = rows[:5]
        rows[-1] = [(x + s.r.uniform(-.03, .03), .80 + .10 * x / .19 + s.r.uniform(-.05, .05), z) for x, _, z in rows[-1]]
    s.loft(rows, 'concrete', CON, end='rubble' if broken else 'concrete', soft=30, drop=lambda c, n: n.y < -.9)
    if broken:
        for x, z in ((-.08, .06), (.09, -.07)):
            s.tube([(x, .72, z), (x * 1.3, 1.0, z * 1.4), (x * 2.4, 1.14, z * 2)], .015, 4, tint='#7a5a45')
        lump(s, (.30, .16, .24), (.48, .08, .40), 6, 'concrete')
    else:
        s.tube([(-.07, .98, 0), (-.06, 1.07, 0), (.06, 1.07, 0), (.07, .98, 0)], .015, 4, tint='#7a5a45', caps=False)


@piece()
def tooth_1(s):
    tooth(s)


@piece()
def tooth_2(s):
    tooth(s, True)


@piece()
def blast_wall(s):
    """A slab 2.4 m tall on a foot like an upturned T."""
    w = .745
    prof = [(.45, 0), (.45, .15), (.22, .36), (.13, .56), (.095, 2.38), (.07, 2.42)]
    half = [(z, y) for z, y in prof]
    pts = half + [(-z, y) for z, y in half[::-1]]
    s.loft([[(x, y, z) for z, y in pts] for x in (-w, w)], 'army', end='army', soft=30, look=wall('blast_wall', 1.50, 2.44), drop=lambda c, n: n.y < -.9)
    for x in (-.42, .42):
        s.tube([(x - .06, 2.40, 0), (x - .05, 2.50, 0), (x + .05, 2.50, 0), (x + .06, 2.40, 0)], .015, 4, tint='#7a5a45', caps=False)


def gabions(s, n, slump=None):
    """Baskets of earth in a row along x, each 1.06 m wide."""
    W, H, D = 1.06, 1.37, 1.04
    for k in range(n):
        x = (k - (n - 1) / 2) * W
        tall = H * (.62 if k == slump else 1)
        bulge = .05 + s.r.uniform(0, .02)
        bm = bmesh.new()
        m = 4
        cols = [(-.5, -.5), (-.17, -.5), (.17, -.5), (.5, -.5), (.5, -.17), (.5, .17), (.5, .5), (.17, .5), (-.17, .5), (-.5, .5), (-.5, .17), (-.5, -.17)]
        rows = []
        for j in range(m + 1):
            y = tall * j / m
            o = 1 + bulge * math.sin(math.pi * min(1, j / m * 1.1)) ** 1 * 1.0
            row = []
            for a, c in cols:
                lean = .10 * (j / m) if k == slump else 0
                row.append(bm.verts.new((x + a * W * (o if abs(c) == .5 and abs(a) < .4 else 1) + 0, y + s.r.uniform(-.015, .015) * (j == m), c * D * (o if abs(a) < .4 else 1) + lean)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for i in range(12):
                bm.faces.new((a[i], b[i], b[(i + 1) % 12], a[(i + 1) % 12]))
        ends = lambda c, nn: (abs(nn.x) > .8 and ((nn.x > 0 and k < n - 1) or (nn.x < 0 and k > 0)) and slump not in (k, k + 1, k - 1))
        s.add(bm, 'army', soft=40, close=False, drop=ends, look=lambda c, nn, x=x, tall=tall: [on('gabion', min(1.06, max(.01, (p.x - x if abs(nn.z) > .7 else p.z) + .535)), 1.40 - p.y * (1.38 / tall if tall == H else 1)) for p in c])
        # earth, heaped a little
        g, bm = 5, bmesh.new()
        lean = .10 if k == slump else 0
        P = [[bm.verts.new((x + (i / g - .5) * (W - .02), tall - .05 + .12 * math.sin(math.pi * i / g) * math.sin(math.pi * j / g) + s.r.uniform(-.02, .03), (j / g - .5) * (D - .02) + lean)) for i in range(g + 1)] for j in range(g + 1)]
        for j in range(g):
            for i in range(g):
                bm.faces.new((P[j][i], P[j + 1][i], P[j + 1][i + 1], P[j][i + 1]))
        s.add(bm, 'dirt', '#b3a48a', close=False, soft=60)
    # the wire that pins one to the next stands up a little
    for k in range(n + 1):
        x = (k - n / 2) * W
        for z in (-D / 2, D / 2):
            s.tube([(x, 0, z), (x, H * (.6 if slump is not None and k == slump + (slump > 0) else 1) + .05, z)], .015, 4, tint='#8b887a', caps=False)


@piece()
def gabion_1(s):
    gabions(s, 3)


@piece()
def gabion_2(s):
    """The last basket has burst and let its earth go."""
    gabions(s, 3, 2)
    for i in range(7):
        lump(s, (.34, .16, .30), (1.0 + s.r.uniform(-.4, .5), .06, .66 + s.r.uniform(-.1, .22)), 6, 'dirt', tint='#b3a48a')


def bag(s, x, y, z, turn=0.0, k=1.0, tip=0.0):
    """A sandbag, .56 × .15 × .32: a pillow that sags where nothing holds it."""
    L, H, D = .56 * k, .155, .32 * k
    bm = bmesh.new()
    seg = [(-.5, .34, .55), (-.36, .86, .97), (.36, .86, .97), (.5, .34, .55)]
    rows = []
    for u, h, w in seg:
        h *= s.r.uniform(.92, 1.06)
        rows.append([bm.verts.new((u * L, a * H / 2 * h, c * D / 2 * w)) for a, c in ((-1, -.6), (0, -1), (1, -.55), (1, .55), (0, 1), (-1, .6))])
    for a, b in zip(rows, rows[1:]):
        for i in range(5):                                   # (its underside is never seen)
            bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])
    s.add(bm, 'army', M=place((x, y + H / 2, z), (tip, turn, s.r.uniform(-.04, .04))), soft=75, close=False,
          look=lambda c, n: [on('sandbag', min(.61, max(.01, p.x / k + .31)), min(.35, max(.01, (p.z if abs(n.y) > .5 else p.y) / k + .18))) for p in c], tint=('#ffffff', '#ece4d4', '#d8d2c4')[s.r.integers(3)])


def bagged(s, path, courses, gap=None):
    """Courses of bags laid in bond along `path(t)` → (x, z, heading), t in metres from 0 to its length."""
    at, length = path
    for c in range(courses):
        off = .27 * (c % 2)
        n = int((length - off + .05) / .54)
        for i in range(n):
            t = off + .27 + i * .54
            if gap and gap(t, c):
                continue
            x, z, a = at(t)
            bag(s, x + s.r.uniform(-.02, .02), c * .142, z + s.r.uniform(-.015, .015), a + s.r.uniform(-.06, .06))


def straight(L):
    return (lambda t: (t - L / 2, 0, 0)), L


@piece()
def sandbags_1(s):
    """A breastwork, two bags thick at its foot."""
    at, L = straight(2.18)
    for dz, top in ((-.15, 6), (.17, 4)):
        bagged(s, ((lambda t, dz=dz: (t - L / 2, dz, 0)), L), top, lambda t, c: c == 5 and (t < .5 or t > 1.4))
    bag(s, .75, 0, .47, .4)


@piece()
def sandbags_2(s):
    """A curved nest for a gun: open behind."""
    R = 1.35
    at = lambda t: (R * math.sin(t / R - 1.25), R * math.cos(t / R - 1.25) - .55, t / R - 1.25)
    L = 2.5 * R
    bagged(s, (at, L), 6, lambda t, c: c == 5 and abs(t - L / 2) < .55)
    bagged(s, ((lambda t: ((R + .30) * math.sin(t / (R + .3) - 1.2), (R + .30) * math.cos(t / (R + .3) - 1.2) - .55, t / (R + .3) - 1.2)), 2.4 * (R + .3)), 3)
    gun(s, (0, .98, .72), .15, .04)
    for x, z in ((-.25, .52), (.25, .52), (0, 1.0)):
        s.bar((x, .74, z), (0, .92, .74), .03, tint=DARK)
    s.box((.40, .20, .22), (.55, .10, .02), (0, .3, 0), 'army', tag='paint', bevel=.01, look=wall('crate', .4, .21))


@piece()
def razor_1(s):
    """Three metres of concertina wire, its coils pulled apart, held by two pickets."""
    L, R, turns, seg = 3.0, .43, 13, 11
    pts = []
    for i in range(turns * seg + 1):
        t = i / (turns * seg)
        a = 2 * math.pi * t * turns
        wob = 1 + .05 * noise.noise((t * 9, 0, 3))
        pts.append(((t - .5) * L + .07 * math.sin(a * .5), max(.02, R * wob + R * wob * math.sin(a) * .98), R * wob * math.cos(a)))
    for k in range(turns):                                   # (one length of wire would run off the picture)
        s.tube(pts[k * seg:(k + 1) * seg + 1], .0165, 3, tint='#a3a196', caps=False)
    for x in (-1.2, 1.15):
        s.bar((x, 0, .02), (x + .04, 1.05, 0), .045, tint='#7a5a45', ends=True)


@piece(span=.5)
def boom_gate(s):
    """A road barrier: its post, the arm standing half open."""
    s.box((.44, .10, .44), (0, .05, 0), layer='concrete', tint=CON, bevel=.02)
    s.box((.26, .92, .30), (0, .56, 0), layer='metal', tint='#8f8a78', bevel=.02)
    for y in (.30, .60):
        s.box((.27, .07, .31), (0, y, 0), layer='metal', tint='#6b3a2c')
    M = place((0, .96, .19), (0, 0, 1.02))
    s.box((3.66, .11, .055), (1.74, 0, 0), layer='army', look=lambda c, n: [on('boom', min(3.69, max(.01, p.x + 1.83)), .065 - p.y * .9) for p in c], bevel=.012)
    turn(s, M, 'army')
    s.box((.42, .30, .16), tuple(M @ V((-.32, 0, 0))), (0, 0, 1.02), 'metal', DARK, bevel=.02)
    s.lathe([(.07, 0), (.07, .10), (0, .10)], 8, (0, .96, .13), (math.pi / 2, 0, 0), tint=GALV)


def turn(s, M, layer):
    """Moves the faces last added (the run of `layer` at the end)."""
    from bl_mesh import LI
    k = len(s.pos)
    while k and s.lay[k - 1] == LI[layer]:
        k -= 1
        s.pos[k] = [tuple(M @ V(p)) for p in s.pos[k]]


@piece()
def crowd_1(s):
    """A crowd-control fence, 2.3 m."""
    fence(s)


@piece()
def crowd_2(s):
    """One that a crowd did go through: its bars bent."""
    fence(s, .10)


def fence(s, bent=0.0):
    b = lambda x, y: (x, y, bent * math.exp(-((x - .2) / .5) ** 2) * math.sin(y * 2.6))
    s.tube([(-1.12, .16, 0), (-1.12, 1.0, 0), (-1.02, 1.09, 0), *[b(x, 1.09) for x in (-.4, .2, .6)], (1.02, 1.09, 0), (1.12, 1.0, 0), (1.12, .16, 0)], .021, 5, tint=GALV, soften=0)
    s.tube([(-1.12, .20, 0), *[b(x, .20) for x in (-.4, .2, .6)], (1.12, .20, 0)], .018, 4, tint=GALV)
    for x in np.linspace(-1.0, 1.0, 14):
        s.tube([b(x, .20), b(x, .65), b(x, 1.09)], .0165, 3, tint=GALV, caps=False)
    for x in (-.86, .86):
        s.box((.05, .02, .62), (x, .012, 0), layer='metal', tint=GALV)
        s.bar((x, 0, 0), (x, .22, 0), .035, tint=GALV)


# the camp -------------------------------------------------------------------------
TW, TL, EAVE, RIDGE = 2.70, 3.60, 1.72, 3.02          # half its width and length, the heights of its eaves and ridge


def sag(z):
    return .06 * (.5 - .5 * math.cos((z / TL * 1.5 + .5) * 2 * math.pi))


def tent_roof(q, worn=0.0):
    """One slope: u along the ridge, v from the eaves up."""
    def roof(u, v):
        z = (u - .5) * 2 * (TL + .06) * -q
        x = TW + .10 - v * (TW + .10)
        y = EAVE - .06 + (RIDGE - EAVE + .06) * v - sag(z) * (.4 + math.sin(math.pi * v) * 1.3) - worn * max(0, 1 - ((z - 1.4) / 1.0) ** 2) * v
        return V((q * x, y, z))
    return roof


def tent(s, worn=0.0):
    """A squad tent 5.4 × 7.2 m along z. Its roof hangs a little between the poles; ropes and pegs hold it out."""
    n = 12
    for q in (-1, 1):
        s.sheet(tent_roof(q, worn), n, 5, 'army', soft=70, tag='paint', look=lambda c, m: [on('tent_roof', min(7.19, max(.01, p.z + 3.6)), min(3.09, max(.01, math.hypot(p.x, (RIDGE - EAVE) / TW * p.x)))) for p in c])

        def side(u, v, q=q):
            z = (u - .5) * 2 * TL * -q
            return V((q * (TW + .05 * math.sin(math.pi * v) * math.sin(z * 2.2) + .06 * (1 - v)), (EAVE - .03 - sag(z) * .4) * v, z))
        s.sheet(side, n, 3, 'army', soft=70, tag='paint', look=lambda c, m: [on('tent_side', min(7.19, max(.01, p.z + 3.6)), 1.79 - p.y) for p in c])
        # the end wall
        def gable(u, v, q=q):
            x = (u - .5) * 2 * TW * q
            top = EAVE + (RIDGE - EAVE) * (1 - abs(x) / TW) - .02
            return V((x, top * v, q * (TL + .05 * math.sin(math.pi * v) * math.cos(x * 2))))
        s.sheet(gable, 8, 4, 'army', soft=70, tag='paint', look=lambda c, m: [on('tent_end', p.x + 2.7, 3.09 - p.y) for p in c])
    for z in (-3.0, -1.0, 1.0, 3.0):
        for q in (-1, 1):
            rope(s, (q * (TW + .06), EAVE - .06, z), (q * (TW + .95), .06, z + s.r.uniform(-.1, .1)))
            s.bar((q * (TW + .98), 0, z), (q * (TW + .92), .15, z), .035, layer='wood', tint=TIMBER)
    for q in (-1, 1):
        s.tube([(0, RIDGE - .1, q * TL), (0, RIDGE + .10, q * TL)], .03, 5, tint=OLIVE)
        rope(s, (0, RIDGE, q * TL), (.0, .30, q * (TL + 1.0)))


@piece(span=1.6)
def tent_1(s):
    tent(s)
    for z, x in ((2.3, TW + .25), (-.4, TW + .24)):                # a few bags on its skirt
        for k in range(3):
            bag(s, x, 0, z + k * .58, math.pi / 2)


@piece(span=1.6)
def tent_2(s):
    """One pole has gone: the roof hangs."""
    tent(s, .34)
    for k in range(3):
        bag(s, -(TW + .25), 0, -2.2 + k * .58, math.pi / 2)


def stretcher(s, kind):
    """A folding cot, 1.95 × .70, .42 m high. 0 bare, 1 with a blanket thrown back, 2 with someone under a sheet."""
    for q in (-1, 1):
        s.tube([(-.98, .40, q * .33), (.98, .40, q * .33)], .022, 5, tint=GALV)
        for x in (-.70, .70):
            s.bar((x, 0, q * .33), (x, .40, -q * .33 * .2), .030, tint=STEEL)
    s.sheet(lambda u, v: V(((.5 - u) * 1.90, .405 - .035 * math.sin(math.pi * v), (v - .5) * .66)), 4, 3, 'army', tag='paint', two=False, look=canvas_on(lambda p: p.x + 1, lambda p: p.z + 1))
    if kind == 0:
        s.box((.30, .09, .46), (-.78, .45, 0), (0, .06, 0), 'cloth', '#a59f8f', bevel=.035)
    elif kind == 1:
        s.box((.30, .09, .46), (-.78, .45, 0), (0, .1, 0), 'cloth', '#a59f8f', bevel=.035)
        s.sheet(lambda u, v: V((.95 - u * 1.15, .425 + .03 * abs(math.sin(u * 9 + v * 4)) + .05 * (u > .9), (v - .5) * .84 - .06)) + V((0, -.16 * max(0, abs(v - .5) - .36) / .14, 0)), 7, 6, 'army', two=True, look=canvas_on(lambda p: p.x + 1, lambda p: p.z + 1), tint='#77725f')
    else:
        def body(u, v):
            x, w = (.5 - u) * 1.96, (v - .5) * .86
            head = math.exp(-((x + .72) / .13) ** 2 - (w / .12) ** 2) * .15
            trunk = math.exp(-(w / .20) ** 2) * (.17 if x < .15 else .11) * min(1, (1.0 - abs(x)) * 4)
            feet = math.exp(-((x - .84) / .08) ** 2 - (w / .15) ** 2) * .11
            return V((x, .415 + max(head, trunk, feet) - .20 * max(0, abs(v - .5) - .38) / .12, w))
        s.sheet(body, 12, 8, 'army', two=True, look=lambda c, n: [on('sheet_cover', min(2.09, max(.01, 1.05 + p.x)), min(.89, max(.01, .45 - p.z))) for p in c], tint='#8d9478')


@piece()
def cot_1(s):
    stretcher(s, 0)


@piece()
def cot_2(s):
    stretcher(s, 1)


@piece()
def cot_3(s):
    stretcher(s, 2)


def desk(s):
    """A folding table 1.5 × .7 with a map, a radio, a mug and papers."""
    s.box((1.50, .035, .70), (0, .74, 0), layer='wood', tint=TIMBER, bevel=.006)
    for x in (-.62, .62):
        for q in (-1, 1):
            s.bar((x, 0, q * .30), (x * .9, .72, -q * .26), .030, tint=STEEL)
    s.box((.88, .006, .60), (-.22, .762, .01), (0, .08, 0), 'army', look=flat('map', .90, .62, v=lambda p: -p.z), drop=only(lambda c, n: n.y > .9))
    s.box((.44, .28, .20), (.50, .90, -.12), (0, -.2, 0), 'army', tag='paint', bevel=.012, look=wall('radio', .46, .15))
    rope(s, (.64, 1.03, -.16), (.68, 1.5, -.2), r=.011, tint=DARK)
    s.lathe([(.04, .76), (.045, .85), (.036, .85), (.034, .78), (0, .78)], 8, (.30, 0, .22), tint='#7c7c70')
    for x, z, a in ((.48, .20, .4), (.62, .12, -.3)):
        s.box((.21, .004, .29), (x, .764, z), (0, a, 0), 'cloth', '#c9c3b2', drop=only(lambda c, n: n.y > .9))


@piece()
def desk_1(s):
    desk(s)
    s.lathe([(0, .44), (.18, .44), (.18, .47), (0, .47)], 8, (-.3, 0, .72), layer='wood', tint=TIMBER)
    for a in (0, 2.1, 4.2):
        s.bar((-.3 + .16 * math.cos(a), 0, .72 + .16 * math.sin(a)), (-.3 + .08 * math.cos(a), .44, .72 + .08 * math.sin(a)), .026, tint=STEEL)


@piece()
def desk_2(s):
    """Someone left it in a hurry: tipped over, papers about."""
    old, s.T = s.T, place((0, .35, 0), (1.45, 0, 0))
    s.box((1.50, .035, .70), (0, .20, 0), layer='wood', tint=TIMBER, bevel=.006)
    for x in (-.62, .62):
        for q in (-1, 1):
            s.bar((x, -.46, q * .26), (x * .9, .18, -q * .24), .030, tint=STEEL)
    s.T = old
    for k in range(7):
        s.box((.21, .004, .29), (s.r.uniform(-.8, .8), .008 + k * .003, s.r.uniform(.35, .95)), (0, s.r.uniform(0, 6), 0), 'cloth', '#c9c3b2', drop=only(lambda c, n: n.y > .9))


CW = 2.10                                               # half a canopy


@piece(span=1.6)
def canopy_1(s):
    """The roof of an open tent, 4.2 m square; its posts are `canopy_posts`."""
    roofed(s, 'canvas', 2.25, 3.0)


@piece(span=1.6)
def canopy_2(s):
    """A camouflage net on the same posts."""
    roofed(s, 'net', 2.30, 2.62, .22)


def roofed(s, view, low, high, wave=.05):
    def fn(u, v):
        x, z = (u - .5) * 2, (.5 - v) * 2
        k = max(abs(x), abs(z))
        y = high + (low - high) * k ** (1.1 if view == 'canvas' else 1.6)
        y -= .10 * (1 - max(0, min(abs(x), abs(z))) ** 2) * (k > .9) + wave * math.sin(x * 5.2 + z * 1.7) * math.cos(z * 4.4) * (1 - k ** 4)
        grow = 1 + (.06 if view == 'canvas' else .10 + .05 * math.sin(x * 9 + z * 7)) * (k > .99)
        return V((x * CW * grow, y, z * CW * grow))
    s.sheet(fn, 10, 10, 'army', tag='paint', soft=60, look=canvas_on(lambda p: p.x + 2.4, lambda p: p.z + 2.4, view, scale=.66 if view == 'canvas' else .8))
    if view == 'canvas':                                   # its valance
        for k in range(4):
            a = k * math.pi / 2
            c, q = math.cos(a), math.sin(a)
            def hang(u, v, c=c, q=q):
                x, z = (u - .5) * 2 * CW * 1.06, CW * 1.06 + .02 * math.sin(u * 30) * (1 - v)
                y = low - .10 * (1 - abs(u - .5) * 2) ** 0 * (1 - (abs(u - .5) * 2) ** 2) - .24 * (1 - v) * (1 + .18 * math.sin(u * 44))
                return V((x * c + z * q, y, z * c - x * q))
            s.sheet(hang, 10, 1, 'army', tag='paint', soft=60, look=canvas_on(lambda p: p.x + p.z + 4, lambda p: p.y))


@piece(span=1.0)
def canopy_posts(s):
    for x in (-1, 1):
        for z in (-1, 1):
            s.tube([(x * 1.98, 0, z * 1.98), (x * 1.98, 2.30, z * 1.98)], .036, 6, tint=STEEL)
            s.box((.18, .02, .18), (x * 1.98, .012, z * 1.98), layer='metal', tint=STEEL)
            bag(s, x * 1.98 + .12, .015, z * 1.98, .4 * x)


@piece()
def crates_1(s):
    """Ammunition, stacked in a hurry."""
    k = lambda x, y, z, a=0.0, up=0.0: s.box((1.06, .36, .44), (x, y + .18, z), (up, a, 0), 'army', bevel=.012, tag='paint', look=crated)
    k(-.0, 0, -.48, .02)
    k(.02, 0, 0, -.03)
    k(-.03, 0, .47, .05)
    k(.03, .36, -.44, -.05)
    k(-.05, .36, .04, .10)
    k(.05, .72, -.30, .22)


def crated(c, n):
    a = (lambda p: p.x) if abs(n.z) > .7 or abs(n.y) > .7 else (lambda p: p.z * 1.4)
    b = (lambda p: p.z * .85) if abs(n.y) > .7 else (lambda p: p.y)
    return [on('crate', a(p) + .55, .21 - b(p)) for p in c]


@piece(span=1.0)
def crates_2(s):
    """A pallet under a tarpaulin, roped down, one corner open."""
    for x in (-.5, 0, .5):
        s.box((.10, .10, 1.10), (x, .05, 0), layer='wood', tint=TIMBER)
    for z in np.linspace(-.5, .5, 6):
        s.box((1.24, .022, .13), (0, .111, z), layer='wood', tint=TIMBER)
    for y in (.13, .50):
        for z in (-.30, .20):
            s.box((1.06, .36, .44), (.02, y + .18, z), (0, s.r.uniform(-.03, .03), 0), 'army', bevel=.012, tag='paint', look=crated)

    def tarp(u, v):
        x, z = (u - .5) * 2.5, (.5 - v) * 2.3
        a, c = max(0, abs(x) - .62), max(0, abs(z) - .56)
        down = a + c
        y = .98 + .03 * noise.noise((x * 3, z * 3, 2)) - down * .98
        return V((math.copysign(min(abs(x), .62 + .10 * min(1, a * 2)), x) + .02 * math.sin(z * 9) * (a > 0), max(.10, y), math.copysign(min(abs(z), .56 + .10 * min(1, c * 2)), z) + .02 * math.sin(x * 9) * (c > 0)))
    s.sheet(tarp, 14, 12, 'army', tag='paint', keep=lambda u, v: not (u > .62 and v < .30), soft=50, look=canvas_on(lambda p: p.x + p.y * .5 + 2, lambda p: p.z + p.y * .5 + 2), tint='#d9d2c2')
    for z in (-.28, .26):
        rope(s, (-.76, .12, z), (-.66, 1.0, z), (0, 1.03, z), (.62, 1.0, z) if z < 0 else (.30, 1.01, z), (.76, .12, z) if z < 0 else (.5, .9, z + .1), r=.015)


@piece()
def crates_3(s):
    """Cans of fuel, a drum, one knocked over."""
    for i, (x, z, a) in enumerate(((-.42, -.20, 0), (-.40, .02, .1), (-.44, .24, -.05), (0, -.18, .1), (.02, .06, 0))):
        can(s, (x, 0, z), a)
    s.lathe([(.29, 0), (.30, .02), (.30, .28), (.312, .30), (.30, .32), (.30, .56), (.312, .58), (.30, .60), (.30, .86), (.29, .88), (.27, .87), (0, .865)], 14, (.52, 0, -.10), layer='metal', tint=PLAIN, tag='paint')
    old, s.T = s.T, place((.15, .09, .52), (math.pi / 2, .5, 0))
    can(s, (0, -.2, 0))
    s.T = old


def hood(s, w=.86, h=1.0, d=1.84, y=.10):
    """A generator's box: long sides along z."""
    def look(c, n):
        if abs(n.x) > .7:
            return [on('gen_side', (-p.z if n.x > 0 else p.z) / d * 1.86 + .95, 1.03 - (p.y + h / 2) * 1.0) for p in c]
        if abs(n.z) > .7:
            return [on('gen_end', p.x + .45, 1.03 - (p.y + h / 2)) for p in c]
        return [on('gen_side', .16 + (p.z + d / 2) / d * .6, .06 + (p.x + w / 2) * .04) for p in c]
    s.box((w, h, d), (0, y + h / 2, 0), layer='army', bevel=.035, tag='paint', look=look)


@piece()
def generator(s):
    """On skids, its exhaust sooty, a cable run off it."""
    for x in (-.36, .36):
        s.box((.10, .10, 2.05), (x, .05, 0), layer='metal', tint=DARK, bevel=.015)
    hood(s)
    s.tube([(.20, 1.08, -.62), (.20, 1.34, -.62), (.20, 1.40, -.74)], .045, 7, tint='#4a3a30')
    s.lathe([(.15, 1.10), (.15, 1.15), (.10, 1.17), (0, 1.17)], 10, (-.15, 0, .35), tint=DARK)
    s.tube([(0, 1.08, .75), (0, 1.17, .70), (0, 1.17, .55), (0, 1.08, .50)], .022, 5, tint=DARK, caps=False)
    s.tube([(.46, .30, .5), (.60, .06, .62), (.72, .02, .95), (.60, .02, 1.30), (.35, .02, 1.36)], .020, 4, tint=DARK, soften=1)


@piece(span=.8)
def light_tower(s):
    """Four floods on a mast 5.6 m high, on a trailer with its own engine."""
    s.box((1.02, .09, 2.3), (0, .46, 0), layer='metal', tint=OLIVE, bevel=.015)
    hood(s, .84, .78, 1.40, .50)
    for q in (-1, 1):
        s.box((.24, .05, .74), (q * .70, .80, -.02), layer='metal', tint=OLIVE, bevel=.02)
        old, s.T = s.T, place((0, 0, -.02))
        tyre(s, q * .68, 0, .34, .20, seg=12)
        s.T = old
        for z in (-1.05, 1.05):                                   # outriggers
            s.bar((q * .45, .46, z), (q * 1.05, .46, z), .06, tint=STEEL)
            s.bar((q * 1.05, .02, z), (q * 1.05, .56, z), .045, tint=STEEL)
            s.box((.20, .02, .20), (q * 1.05, .012, z), layer='metal', tint=STEEL)
    s.tube([(0, .46, 1.15), (0, .42, 1.75)], .035, 6, tint=OLIVE)
    s.lathe([(.05, .02), (.05, .42)], 6, (0, 0, 1.55), tint=STEEL)
    z = -.98
    for y0, y1, r in ((.45, 2.3, .062), (2.2, 4.0, .050), (3.9, 5.45, .038)):
        s.tube([(0, y0, z), (0, y1, z)], r, 8, tint=STEEL)
        s.lathe([(r + .015, y1 - .05), (r + .015, y1 + .01), (r - .01, y1 + .02)], 8, (0, 0, z), tint=DARK)
    s.box((1.56, .06, .07), (0, 5.44, z), layer='metal', tint=STEEL)
    for M in floods():
        s.add(cube((.62, .42, .13)), 'army', M=M, look=lambda c, n: [on('flood', p.x + .32, .22 - p.y) for p in c] if n.z > .7 else [on('flood', .02, .02) for _ in c])
    rope(s, (.05, 5.2, z), (.10, 3.2, z - .10), (.05, 1.2, z - .02), r=.015, tint=DARK)


def floods():
    """Where the four lamps hang, looking forward and down."""
    return [place((x, 5.44 + y, -.98 + .13), (.62, x * .32, 0)) for x in (-.42, .42) for y in (-.24, .24)]


def cube(size):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = V(v.co[i] * size[i] for i in range(3))
    return bm


@piece(ground=False)
def light_tower_lit(s):
    """The lamps' glass over the dead one when they burn."""
    for M in floods():
        s.add(cube((.58, .38, .14)), 'army', M=M, drop=only(lambda c, n: n.z > .9), look=lambda c, n: [on('flood_lit', p.x + .32, .22 - p.y) for p in c])


@piece(span=1.2)
def watchtower(s):
    """A lookout of timber and steel: legs, a boarded box with sandbags, a tin roof."""
    foot, head, deck = 1.10, .92, 2.55
    for x in (-1, 1):
        for z in (-1, 1):
            s.bar((x * foot, 0, z * foot), (x * head, deck + 1.95, z * head), .12, layer='wood', tint=TIMBER)
            s.box((.30, .05, .30), (x * foot, .025, z * foot), layer='concrete', tint=CON)
    for a in range(4):                                             # crossed braces
        c, q = round(math.cos(a * math.pi / 2)), round(math.sin(a * math.pi / 2))
        T = lambda x, y, z: (x * c + z * q, y, z * c - x * q)
        if a != 2:                                                  # (the ladder's side stays open)
            s.bar(T(-foot * .98, .35, foot * .99), T(head * 1.03, deck - .2, head * 1.05), .035, .10, 'wood', TIMBER)
            s.bar(T(foot * .98, .35, foot * .99), T(-head * 1.03, deck - .2, head * 1.05), .035, .10, 'wood', TIMBER)
        for k in range(4):                                          # boards of the box
            s.box((2.05, .20, .035), T(0, deck + .16 + k * .215, 1.02), (0, a * math.pi / 2, s.r.uniform(-.012, .012)), 'wood', TIMBER)
    s.box((2.16, .06, 2.16), (0, deck, 0), layer='wood', tint=TIMBER)
    for side in (0, 1):
        for i in range(3):
            bag(s, *((-.60 + i * .58, deck + .90, 1.02) if side == 0 else (1.02, deck + .90, -.55 + i * .58)), math.pi / 2 * side)
    s.box((2.62, .035, 2.62), (0, deck + 2.02, 0), (.07, 0, .02), 'sheet', '#8a8578')
    for z in (-.8, .8):
        s.bar((-1.25, deck + 1.96 - z * .06, z), (1.25, deck + 1.98 - z * .06, z), .08, layer='wood', tint=TIMBER)
    for x in (-.24, .24):
        s.bar((x, 0, -1.55), (x, deck + .35, -1.06), .055, layer='wood', tint=TIMBER)
    for k in range(8):
        t = (k + .7) / 8.4
        s.bar((-.26, t * (deck + .35), -1.55 + .49 * t), (.26, t * (deck + .35), -1.55 + .49 * t), .040, layer='wood', tint=TIMBER, ends=True)
    # a searchlight at the rail
    s.lathe([(0, 0), (.13, .02), (.17, .20), (.15, .20), (0, .17)], 10, (-.55, deck + 1.30, 1.08), (1.9, -.3, 0), tint=DARK)
    s.bar((-.55, deck + .95, 1.02), (-.55, deck + 1.25, 1.05), .035, tint=DARK)


def sign(s, view, posts=True):
    """A board 1.3 × .85 on two posts in tubs of concrete."""
    s.box((1.30, .85, .03), (0, 1.32, .03), (-.05, 0, 0), 'army', look=lambda c, n: [on(view, p.x + .65, .425 - p.y) for p in c] if n.z > .7 else [on(view, .01, .01) for _ in c])
    for x in (-.52, .52):
        s.bar((x, .10, 0), (x, 1.80, 0), .05, tint=GALV, ends=True)
        s.lathe([(.20, 0), (.19, .22), (0, .22)], 8, (x, 0, 0), layer='concrete', tint=CON)


def signed(k):
    def f(s):
        sign(s, 'sign_' + k)
    f.__name__ = 'sign_' + k
    piece()(f)


for k in ('stop', 'evac', 'triage', 'closed'):
    signed(k)


@piece()
def toilet(s):
    """A plastic cabin."""
    s.box((1.08, .08, 1.08), (0, .04, 0), layer='metal', tint=DARK)
    s.box((1.04, 2.02, 1.04), (0, 1.09, 0), layer='army', bevel=.03, tag='paint', drop=lambda c, n: abs(n.y) > .9,
          look=lambda c, n: [on('toilet_door', p.x + .55, 1.04 - p.y) for p in c] if n.z > .7 else [on('toilet_side', (p.x if abs(n.z) > .7 else p.z) + .55, 1.04 - p.y) for p in c])
    s.lathe([(.80, 0), (.76, .10), (0, .20)], 4, (0, 2.08, 0), (0, math.pi / 4, 0), 'metal', '#a9a598', soft=20, tag='paint')
    s.tube([(-.38, 2.0, -.38), (-.38, 2.42, -.38)], .05, 6, tint=DARK)


def case(s, view, at, size=(.70, .46, .22), rot=(0, 0, 0), tint='#ffffff'):
    a, b, c = size
    s.box(size, at, rot, 'army', tint, bevel=.03, tag='paint', look=lambda p3, n: [on(view, *((p.x / a * .70 + .38, .26 - p.y / b * .46) if abs(n.z) > .7 else (p.x / a * .7 + .38, .26 - p.z / c * .12) if abs(n.y) > .7 else (.05 + p.z * .3, .26 - p.y / b * .46))) for p in p3])


@piece()
def luggage_1(s):
    """What people were told to leave."""
    case(s, 'case_1', (-.30, .23, 0), rot=(0, .3, 0))
    case(s, 'case_2', (.38, .33, -.05), (.44, .66, .26), (0, -.25, 0))
    s.box((.46, .34, .30), (.02, .17, .38), (0, .5, 0), 'cloth', '#5a4638', bevel=.09)


@piece()
def luggage_2(s):
    case(s, 'case_2', (0, .13, 0), (.70, .26, .46), (0, .4, 0))
    case(s, 'case_1', (.04, .36, .02), (.60, .20, .42), (0, .1, 0))
    case(s, 'case_1', (.72, .12, .30), (.62, .20, .42), (0, 1.1, .06))
    s.box((.40, .30, .26), (-.55, .15, .34), (0, -.4, 0), 'cloth', '#46505a', bevel=.08)


@piece()
def luggage_3(s):
    """One burst open: clothes, a shoe, a toy bear."""
    case(s, 'case_1', (0, .10, 0), (.70, .18, .46), (0, .2, 0))
    s.box((.70, .06, .46), (-.10, .30, -.36), (-1.15, .2, 0), 'cloth', '#4a3b30', bevel=.02)
    for x, z, t in ((.05, .05, '#8a8271'), (-.16, -.02, '#5b4a48'), (.55, .30, '#4d5560'), (.20, .56, '#85705a')):
        s.box((.36, .09, .26), (x, .20 if abs(x) < .3 and z < .2 else .06, z), (.05, x * 5, .06), 'cloth', t, bevel=.04)
    for p, r in (((-.50, .10, .42), .095), ((-.50, .235, .42), .070), ((-.555, .295, .42), .028), ((-.445, .295, .42), .028), ((-.60, .13, .47), .04), ((-.40, .13, .47), .04), ((-.56, .035, .52), .045), ((-.44, .035, .52), .045)):
        s.lathe([(0, -r), (r * .75, -r * .66), (r, 0), (r * .75, r * .66), (0, r)], 7, p, layer='cloth', tint='#8a6a48', soft=70)

