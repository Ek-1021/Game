"""The army's big machines (props.py builds them with the rest): the helicopter on its pad, the tank, the container that serves as
headquarters, the hospital's tent, a windsock. Bodies and pictures: hangar_views.py, page `hangar`."""
import math

import numpy as np

from army import DARK, IN, OLIVE, PLAIN, TIMBER, bag, bundle, can, gun, hood, plate_no, ring, rope, skin, tent, tent_roof
from bl_mesh import V, place
from hangar_views import HELI, TANK
from props import CON, STEEL, on, only, piece, wall


# the helicopter ----------------------------------------------------------------------
def body(w, low, top):
    """Its cross-section, from the keel up: flat below, upright walls, rounded shoulders."""
    h = top - low
    return [(w * .52, low), (w * .86, low + .05 * h), (w * .985, low + .17 * h), (w, low + .45 * h), (w * .97, low + .76 * h), (w * .84, low + .93 * h), (w * .56, top)]


def strip(s, view, length, chord, at, turn, droop, y=0.0, n=8, twist=.0):
    """A rotor blade lying out from its hub along x before it is turned; it hangs under its own weight."""
    old, s.T = s.T, s.T @ place(at, (0, turn, 0))
    dip = lambda q: -droop * (q / length) ** 2.1

    def fn(side):
        def f(u, v):
            x, t = .55 + u * (length - .55), v - .5
            a = twist * (1 - u)
            c = chord * (.55 if u == 0 else 1)
            return V((x, y + dip(x) + side * .030 * (1 - (2 * t) ** 2) + math.sin(a) * t * c, -side * math.cos(a) * t * c))
        return f
    k = 6.60 / length
    for side in (1, -1):
        s.sheet(fn(side), n, 2, 'hangar', two=False, soft=50, look=lambda c, m: [on(view, min(6.59, p.x * k), .21 + max(-.2, min(.2, p.z * .42 / chord))) for p in c])
    s.T = old


@piece(span=1.0)
def helicopter(s):
    """Down on its three wheels, its cabin door slid open, the blades hanging."""
    b = HELI
    look = skin(b, 'heli', end=lambda p: on('heli_side', p.x + 3.4, 3.05 - p.y * .55))
    s.loft([[(x, y, z) for x, y in ring(body(w, lo, hi))] for z, w, lo, hi in b.lines], 'hangar', end='hangar', soft=38, tag='paint', look=look)
    # the engines side by side under their cowls, the gearbox between them
    cowl = lambda w, top: [(w, 2.36), (w, 2.36 + (top - 2.36) * .55), (w * .82, 2.36 + (top - 2.36) * .90), (w * .5, top)]
    rows = [(2.42, .52, 2.44), (2.05, .74, 2.66), (1.45, .90, 2.90), (.20, .95, 3.00), (-1.30, .95, 2.98), (-2.10, .86, 2.84), (-2.75, .62, 2.62), (-3.30, .36, 2.42)]
    s.loft([[(x, y, z) for x, y in ring(cowl(w, h))] for z, w, h in rows], 'hangar', end='hangar', soft=38, tag='paint', look=look)
    for q in (-1, 1):
        # intakes in front, exhausts behind, black with soot
        s.lathe([(.23, 0), (.25, .05), (.20, .07), (.17, .02), (0, -.02)], 12, (q * .58, 2.66, 1.92), (math.pi / 2 - .15, 0, 0), 'metal', '#12110f')
        s.tube([(q * .72, 2.68, -1.75), (q * .84, 2.70, -2.20), (q * 1.04, 2.72, -2.52)], lambda t: .24 - .03 * t, 10, tint='#2a2119')
        s.lathe([(0, 0), (.17, 0)], 10, (q * 1.045, 2.72, -2.53), (math.pi / 2, 0, -q * .7), 'metal', '#060505', two=True)
        # main wheels on their struts
        s.bar((q * .96, 1.02, 2.62), (q * 1.30, .42, 2.30), .11, tint=PLAIN, tag='paint')
        s.tube([(q * 1.02, 1.55, 2.62), (q * 1.28, .95, 2.42), (q * 1.32, .36, 2.28)], .052, 7, tint=STEEL)
        wheel(s, q * 1.42, 2.28, .33, .22)
        # the gunner's weapon, swung out of its window
        gun(s, (q * 1.24, 1.44, 1.30), q * .10, -.16, .85)
        s.bar((q * 1.06, 1.36, 1.56), (q * 1.24, 1.30, 1.56), .06, tint=DARK)
        # step under the door, lamps, the aerials' wire along the boom
        s.box((.16, .04, 1.50), (q * 1.16, .50, 0), layer='metal', tint=DARK, bevel=.01)
        rope(s, (q * .62, 2.10, -3.55), (q * .56, 2.32, -5.0), (q * .32, 2.30, -7.1), r=.010, tint=DARK)
        s.lathe([(.055, 0), (.05, .05), (0, .07)], 7, (q * 1.09, 1.02, 3.02), (0, 0, -q * math.pi / 2), 'metal', '#5c1b16' if q > 0 else '#1c4a35')
    # tail: fin swept up, the plane across it, its rotor, the little wheel
    fin = lambda y, z0, z1, t: [(0, y, z1), (t, y, z1 - (z1 - z0) * .3), (t * .8, y, z0 + (z1 - z0) * .3), (0, y, z0), (-t * .8, y, z0 + (z1 - z0) * .3), (-t, y, z1 - (z1 - z0) * .3)]
    s.loft([fin(1.74, -7.95, -6.55, .20), fin(2.30, -8.05, -6.85, .16), fin(3.80, -8.62, -7.86, .10), fin(3.92, -8.60, -8.02, .05)], 'hangar', end='hangar', soft=40, tag='paint',
           look=lambda c, n: [on('heli_side', p.z + 9.9, 3.05 - (p.y - 1.70) * .62) for p in c])
    s.box((3.90, .07, .82), (0, 2.02, -7.30), (.05, 0, 0), 'hangar', bevel=.03, tag='paint', look=lambda c, n: [on('heli_top', p.x + 3.0, 1.2 - p.z) for p in c])
    s.tube([(.10, 3.62, -8.20), (.40, 3.62, -8.20)], .085, 8, tint=DARK)
    for k in range(4):
        a = .55 + k * math.pi / 2
        old, s.T = s.T, s.T @ place((.40, 3.62, -8.20), (a, 0, 0))
        s.box((.035, 1.42, .20), (0, .80, 0), (0, .16, 0), 'hangar', bevel=.012, look=lambda c, n: [on('heli_blade', 4.7 + (p.y + .7) * 1.2, .21 - p.z) for p in c])
        s.T = old
    s.bar((0, 1.62, -6.15), (0, .30, -6.55), .09, tint=PLAIN, tag='paint')
    wheel(s, 0, -6.58, .22, .15)
    # mast, hub, blades
    s.lathe([(.34, 2.94), (.30, 3.04), (.14, 3.10), (.12, 3.46), (.30, 3.48), (.32, 3.60), (.16, 3.66), (.10, 3.74), (0, 3.75)], 12, (0, 0, .30), tint=DARK)
    for k in range(4):
        a = .62 + k * math.pi / 2
        s.bar((0, 3.54, .30), (.98 * math.cos(a), 3.53, .30 - .98 * math.sin(a)), .13, .09, tint='#3a372f', ends=True)
        s.bar((.16 * math.cos(a + .5), 3.16, .30 - .16 * math.sin(a + .5)), (.46 * math.cos(a + .3), 3.50, .30 - .46 * math.sin(a + .3)), .035, tint=STEEL)
        strip(s, 'heli_blade', 6.85, .50, (0, 3.54, .30), a, (.95, .62, .84, .70)[k], twist=.14)
    # nose: probe, wipers' boss, searchlight; the winch over the door
    for q in (-1, 1):
        s.bar((q * .34, 1.40, 4.80), (q * .34, 1.44, 5.42), .022, tint=STEEL)
    s.lathe([(.13, .10), (.13, 0), (.10, -.03), (0, -.03)], 10, (.30, .56, 3.40), tint='#8d8a80')
    s.tube([(1.02, 2.60, .72), (1.34, 2.60, .72)], .13, 9, tint=PLAIN, tag='paint')
    rope(s, (1.32, 2.50, .72), (1.32, 1.86, .72), r=.010, tint=STEEL)
    s.tube([(1.32, 1.86, .72), (1.36, 1.80, .72), (1.32, 1.74, .72)], .018, 5, tint=DARK)
    plate_no(s, 'heli_side', b, -5.65, 1.74, .98, .30, lambda y: .405)
    plate_no(s, 'heli_side', b, 1.56, 1.02, .52, .34, lambda y: 1.108)


def wheel(s, x, z, r, w, seg=14):
    """A smooth tyre on a small hub."""
    s.lathe([(0, -w * .30), (r * .45, -w * .30), (r * .52, -w * .46), (r * .82, -w * .5), (r, -w * .24), (r, w * .24), (r * .82, w * .5), (r * .52, w * .46), (r * .45, w * .30), (0, w * .30)], seg, (x, r, z), (0, 0, math.pi / 2),
            'metal', '#24221f')
    for q in (-1, 1):
        s.lathe([(r * .40, 0), (r * .30, .02), (0, .03)], 8, (x + q * w * .30, r, z), (0, 0, -q * math.pi / 2), 'metal', '#77736a')


# the tank ----------------------------------------------------------------------------------
@piece(span=1.0)
def tank(s):
    """Dug in where it ran dry: turret turned aside, the commander's hatch open, his kit in the basket."""
    b = TANK
    look = skin(b, 'tank', 1.40, end=lambda p: on('tank_front', p.x + 1.75, max(.01, 1.40 - p.y)))
    top = b.deck
    # hull between the tracks, and the deck that covers them
    hull = lambda lo, hi, w: [(w * .9, lo), (w, lo + .12), (w, hi)]
    s.loft([[(x, y, z) for x, y in ring(hull(lo, hi, 1.06))] for z, lo, hi in ((3.42, .86, 1.02), (3.00, .48, 1.16), (-3.05, .48, 1.30), (-3.38, .74, 1.30))], 'hangar', end='hangar', soft=24, tag='paint', look=look)
    deck = lambda lo, hi: [(1.73, lo), (1.75, lo + .03), (1.75, hi - .03), (1.70, hi)]
    s.loft([[(x, y, z) for x, y in ring(deck(lo, hi))] for z, lo, hi in ((3.44, .98, 1.04), (2.36, 1.12, 1.32), (2.10, 1.12, top), (-3.30, 1.12, top), (-3.42, 1.14, 1.30))], 'hangar', end='hangar', soft=24, tag='paint', look=look)
    for q in (-1, 1):
        # skirts: seven plates, one bent outward, one lost
        for k in range(7):
            z = -3.45 + (k + .5) * 6.9 / 7
            if (q, k) == (1, 1):
                continue
            thick = .10 if k > 4 else .035
            out = .07 if (q, k) == (-1, 2) else 0
            s.box((thick, .70, .965), (q * (1.755 + out * .4), .79, z), (0, 0, q * out), 'hangar', bevel=.012, tag='paint',
                  look=lambda c, n, z=z: [on('tank_side', p.z + z + 3.45, 1.40 - (p.y + .79)) for p in c])
        # track: round the drive wheel, along the ground, up to the idler, back under the deck
        path = [(-2.95, 1.02), (-3.32, .92), (-3.42, .70), (-3.30, .48), (-2.60, .035), (-1.2, .03), (0, .03), (1.2, .03), (2.62, .035), (3.18, .40), (3.36, .66), (3.26, .90), (2.95, 1.02), (0, .98)]
        run = [0]
        for (z0, y0), (z1, y1) in zip(path, path[1:] + path[:1]):
            run.append(run[-1] + math.hypot(z1 - z0, y1 - y0))
        for i, ((z0, y0), (z1, y1)) in enumerate(zip(path, path[1:] + path[:1])):
            if i >= 12:
                continue                                       # under the deck nobody sees it
            n = max(1, math.ceil((run[i + 1] - run[i]) / 1.7))
            for m in range(n):
                p, r = V((q * 1.41, y0 + (y1 - y0) * m / n, z0 + (z1 - z0) * m / n)), V((q * 1.41, y0 + (y1 - y0) * (m + 1) / n, z0 + (z1 - z0) * (m + 1) / n))
                L, start = (r - p).length, (run[i] + (run[i + 1] - run[i]) * m / n) % .16
                d = (r - p).normalized()
                nrm = V((0, d.z, -d.y)) * -1                    # outward: the loop runs clockwise seen from the left
                at = lambda u, v, p=p, d=d, L=L, nrm=nrm, h=0: p + d * (u * L) + V(((v - .5) * .58, 0, 0)) + nrm * h
                s.box((.58, .06, L + .03), tuple((p + r) / 2), (math.atan2(-(r.y - p.y), r.z - p.z), 0, 0), 'hangar',
                      look=lambda c, n, L=L, st=start: [on('track', min(1.91, max(.01, a.z + L / 2 + st)), a.x + .29) for a in c])
        for z in b.wheels:
            s.lathe([(b.r, -.16), (b.r, .16), (b.r * .80, .19), (b.r * .74, .13), (b.r * .34, .12), (b.r * .28, .20), (0, .20)], 12, (q * 1.41, b.r + .04, z), (0, 0, -q * math.pi / 2), 'metal', '#37332a')
        for z, y, r in ((-3.02, .72, .30), (2.98, .70, .30)):
            s.lathe([(0, -.20), (r, -.20), (r, .20), (0, .20)], 14, (q * 1.41, y, z), (0, 0, math.pi / 2), 'metal', '#3a342b')
        # fenders' boxes, lamps, hooks
        s.box((.44, .22, 1.10), (q * 1.44, top + .11, -1.75), layer='metal', tint=PLAIN, bevel=.02, tag='paint')
        s.lathe([(.085, 0), (.085, .06), (.06, .05), (0, .05)], 9, (q * .86, 1.16, 3.20), (1.1, 0, 0), 'metal', '#a5a196')
        s.bar((q * .74, 1.20, 3.14), (q * .98, 1.34, 3.10), .025, tint=DARK)
        s.tube([(q * .62, .72, 3.34), (q * .62, .66, 3.52), (q * .62, .78, 3.58), (q * .62, .86, 3.46)], .035, 5, tint=DARK)
    # tow cable along the left of the deck, a log across the back
    rope(s, (-1.58, top + .03, 1.9), (-1.62, top + .05, .4), (-1.55, top + .03, -1.0), (-1.30, top + .04, -2.2), r=.026, tint='#4c463c', seg=5)
    s.tube([(-1.35, 1.24, -3.56), (1.35, 1.24, -3.56)], .13, 8, 'wood', TIMBER)
    # the turret, aside
    old, s.T = s.T, place((0, top, .05), (0, .52, 0))
    plan = lambda k, y: [(x * k, y, z * k) for x, z in ((.52, 2.02), (1.38, .92), (1.48, .20), (1.46, -1.05), (1.18, -1.95), (-1.18, -1.95), (-1.46, -1.05), (-1.48, .20), (-1.38, .92), (-.52, 2.02))]

    def shell(c, n):
        if n.y > .6 or n.y < -.6:
            return [on('turret_top', p.z + 2.2, 1.5 - p.x) for p in c]
        if abs(n.x) > .45:
            return [on('turret_side', p.z + 2.2, 1.0 - p.y) for p in c]
        return [on('turret_side', p.x + 1.2, 1.0 - p.y) for p in c]
    s.lathe([(1.12, 0), (1.12, .10)], 18, tint=DARK)
    s.loft([plan(.93, .07), plan(1.0, .30), plan(.985, .52), plan(.86, .86)][::-1], 'hangar', end='hangar', soft=24, tag='paint', look=shell)
    # mantlet, gun with its fume extractor
    s.box((.86, .50, .46), (0, .46, 1.94), layer='metal', tint=PLAIN, bevel=.08, tag='paint')
    s.tube([(0, .48, 2.10), (0, .51, 2.7)], .125, 10, tint=PLAIN, tag='paint')
    s.tube([(0, .505, 2.6), (0, .59, 4.0), (0, .66, 5.35)], .082, 10, tint=PLAIN, tag='paint')
    s.tube([(0, .551, 3.35), (0, .557, 3.45), (0, .592, 4.05), (0, .598, 4.15)], lambda t: .128 if .1 < t < .9 else .085, 10, tint=PLAIN, tag='paint')
    s.lathe([(.10, 0), (.10, .14), (.062, .14), (.062, .02), (0, .02)], 10, (0, .655, 5.24), (math.pi / 2 - .055, 0, 0), 'metal', '#23211c')
    # cupolas: the commander's open, the loader's with its gun
    for x, z, r, up in ((.52, -.28, .36, True), (-.56, -.28, .34, False)):
        s.lathe([(r + .06, .84), (r + .06, .95), (r, .99), (r - .06, .99), (r - .06, .88), (0, .88)], 14, (x, 0, z), tint=PLAIN, tag='paint')
        if up:
            s.lathe([(0, .885), (r - .07, .885)][::-1], 14, (x, 0, z), tint='#0b0a09')
            s.lathe([(0, 0), (r - .02, 0), (r - .02, .05), (r - .08, .08), (0, .09)], 12, (x, 1.00, z - r - .02), (-1.25, 0, 0), 'metal', PLAIN, tag='paint')
        else:
            s.lathe([(r - .07, .99), (r - .10, 1.03), (0, 1.05)], 12, (x, 0, z), tint=PLAIN, tag='paint')
        for a in np.arange(6) * math.pi / 3 + .3:
            s.box((.13, .07, .06), (x + (r + .08) * math.sin(a), .95, z + (r + .08) * math.cos(a)), (0, a, 0), 'metal', DARK, bevel=.01)
    gun(s, (-.56, 1.22, .22), .25, .06, .95)
    s.bar((-.56, 1.0, .10), (-.56, 1.16, .16), .06, tint=DARK)
    # gunner's sight in its armoured box, the crosswind mast, smoke launchers
    s.box((.40, .30, .46), (.62, .97, .56), layer='metal', tint=PLAIN, bevel=.03, tag='paint')
    s.box((.26, .16, .02), (.62, .98, .795), layer='metal', tint='#18201f')
    s.bar((.0, .86, -1.50), (.0, 1.42, -1.50), .035, tint=DARK)
    for q in (-1, 1):
        for k in range(4):
            p = V((q * (1.20 - .03 * k), .58 + .10 * (k % 2), 1.02 - .13 * k))
            s.tube([p, p + V((q * .17, .10, .13))], .045, 6, tint=DARK)
        s.lathe([(.05, .84), (.05, .98), (.025, 1.04)], 6, (q * .95, 0, -1.55), tint=DARK)
        rope(s, (q * .95, 1.02, -1.55), (q * .98, 2.0, -1.62), (q * 1.04, 2.9, -1.90), r=.011, tint=DARK)
    # the basket behind: rails, bedrolls, cans
    for y in (.30, .56, .80):
        s.tube([(-1.16, y, -1.9), (-1.20, y, -2.46), (1.20, y, -2.46), (1.16, y, -1.9)], .018, 5, tint=OLIVE, caps=False)
    for x in (-1.2, -.6, 0, .6, 1.2):
        s.bar((x, .28, -2.46), (x, .80, -2.46), .025, tint=OLIVE)
    s.box((2.36, .02, .56), (0, .29, -2.18), layer='metal', tint=OLIVE)
    bundle(s, (-1.05, .46, -2.20), (-.10, .46, -2.24), .16)
    bundle(s, (.02, .44, -2.16), (.72, .44, -2.26), .14)
    bundle(s, (-.90, .74, -2.20), (.10, .73, -2.18), .13)
    can(s, (.95, .30, -2.20), .2)
    s.box((.46, .30, .60), (-.70, 1.01, -1.42), (0, .10, 0), 'army', bevel=.012, tag='paint', look=wall('crate', .60, .16))
    s.T = old
    plate_no(s, 'tank_side', b, -2.45, .80, .72, .40, lambda y: 1.782, tall=1.40)


# headquarters, the hospital, the pad -----------------------------------------------------------
@piece(span=1.6)
def container(s):
    """Six metres of container with a door, a window and an aerial; sandbags along it."""
    W, H, D = 6.06, 2.58, 2.44
    front = lambda c, n: [on('cont_side', p.x + 3.03, 2.60 - (p.y + .10 + H / 2)) for p in c]
    back = lambda c, n: [on('cont_side', 3.03 - p.x, 2.60 - (p.y + .10 + H / 2)) for p in c]
    ends = lambda c, n: [on('cont_end', p.z * (1 if n.x < 0 else -1) + 1.22, 2.60 - (p.y + .10 + H / 2)) for p in c]
    s.box((W, H, D), (0, .10 + H / 2, 0), layer='hangar', tag='paint', drop=lambda c, n: abs(n.y) > .9, look=lambda c, n: ends(c, n) if abs(n.x) > .9 else front(c, n) if n.z > 0 else back(c, n))
    s.box((W, .05, D), (0, .10 + H, 0), layer='sheet', tint=PLAIN, tag='paint')
    for x in (-1, 1):
        for z in (-1, 1):
            s.box((.18, H + .06, .18), (x * (W / 2 - .06), .10 + H / 2, z * (D / 2 - .06)), layer='metal', tint=PLAIN, bevel=.015, tag='paint')
            s.box((.30, .10, .30), (x * (W / 2 - .30), .05, z * (D / 2 - .30)), layer='concrete', tint=CON)
    for y in (.20, H + .02):
        for z in (-1, 1):
            s.box((W - .3, .16, .10), (0, y, z * (D / 2 - .01)), layer='metal', tint=PLAIN, tag='paint')
    # a step, an awning over the door, the cooler on the roof
    s.box((1.10, .16, .50), (-1.35, .08, D / 2 + .30), layer='wood', tint=TIMBER, bevel=.01)
    s.sheet(lambda u, v: V((-2.05 + 1.40 * u, 2.62 - .42 * v - .05 * math.sin(math.pi * u) * v, D / 2 + .03 + 1.05 * v)), 5, 3, 'army', two=True, soft=60, tag='paint', look=lambda c, n: [on('canvas', p.x + 2.5, p.z) for p in c])
    for x in (-2.03, -.67):
        s.bar((x, 1.55, D / 2 + .04), (x, 2.20, D / 2 + 1.06), .028, tint=STEEL)
    old, s.T = s.T, place((1.70, .10 + H - .06, -.25), (0, math.pi / 2, 0))
    hood(s, .80, .62, 1.10, .06)
    s.T = old
    # aerials: a mast with its stays, a dish
    s.tube([(-2.55, .3, -1.36), (-2.55, 4.9, -1.36)], .040, 7, tint=STEEL)
    s.tube([(-2.55, 4.8, -1.36), (-2.55, 6.1, -1.36)], .018, 5, tint=STEEL)
    for y, w in ((4.70, .55), (4.45, .75), (4.20, .95)):
        s.bar((-2.55 - w / 2, y, -1.36), (-2.55 + w / 2, y, -1.36), .022, tint=STEEL)
    for p in ((-1.2, 2.72, .9), (-2.9, 2.72, 1.0), (-.6, 2.72, -1.0)):
        rope(s, (-2.55, 4.1, -1.36), p, r=.009, tint=DARK)
    s.lathe([(0, 0), (.26, .05), (.46, .17), (.45, .19), (.25, .08), (0, .03)], 14, (.20, 3.30, .30), (.95, .7, 0), 'metal', '#a9a598', soft=70)
    s.tube([(.20, 2.66, .10), (.20, 3.26, .24)], .035, 6, tint=STEEL)
    for k in range(5):
        bag(s, .62 + k * .56, 0, D / 2 + .30)
        if k < 4:
            bag(s, .90 + k * .56, .17, D / 2 + .28)


@piece(span=1.6)
def tent_3(s):
    """The field hospital's: the sign of first aid sewn to both slopes of the roof."""
    tent(s)
    for q in (-1, 1):
        f = tent_roof(q)
        s.sheet(lambda u, v, f=f: f(.5 + (u - .5) * 1.86 / 7.32, .20 + v * .62) + V((q * .012, .022, 0)), 4, 3, 'hangar', soft=70,
                look=lambda c, n, q=q: [on('medic', min(1.89, max(.01, -q * p.z + .95)), min(1.89, max(.01, .03 + (abs(p.x) - .50) / (1 - .20 - .18) / 2.80 * 1.84))) for p in c])
    for x in (-1, 1):                                                          # lamps at the way in
        s.bar((x * 1.25, 0, 3.95), (x * 1.25, 1.95, 3.95), .05, layer='wood', tint=TIMBER)
        s.lathe([(0, 0), (.09, 0), (.10, .16), (.05, .20), (0, .20)], 8, (x * 1.25, 1.78, 4.06), tint='#b9b3a0')


@piece(span=1.0)
def windsock(s):
    """Tells the pilot where the wind is from."""
    s.lathe([(.34, 0), (.32, .16), (0, .16)], 10, layer='concrete', tint=CON)
    s.tube([(0, .1, 0), (0, 4.3, 0)], lambda t: .055 - .02 * t, 8, tint=STEEL)
    s.lathe([(.30, 0), (.31, .03), (.29, .03)], 12, (0, 4.05, .06), (math.pi / 2, 0, .0), 'metal', STEEL)
    for k in range(5):
        z0, z1 = .08 + k * .36, .08 + (k + 1) * .36
        r = lambda z: .29 - .075 * (z - .08)
        y = lambda z: 4.05 - .13 * (z - .08) ** 2
        s.tube([(0, y(z0), z0), (0, y((z0 + z1) / 2), (z0 + z1) / 2), (0, y(z1), z1)], lambda t, a=r(z0), b=r(z1): a + (b - a) * t, 12, 'cloth', '#a5522e' if k % 2 == 0 else '#c9c3b2', caps=False, two=True)
