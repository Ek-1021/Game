"""The army's big machines on the page `hangar`: a helicopter, a tank, a container used as a command post, and the sign of a
field hospital (hangar.py builds the shapes). Colours, stencils and wear are those of army_views.py: no maker, no nation."""
import numpy as np

from army_views import STENCIL, bolts, camo, grille, loose, port, slab, weathered
from street import bare, chips, write
from tex import lin, mix, step
from things import CHROME, MATT, Draw, K, view


def big(name, w, h, fine=1.0):
    return view(name, w, h, fine, 'hangar')


class HELI:
    """A troop helicopter: 13.2 m from nose to fin, its cabin 2.2 wide and 2.42 high, engines and mast above."""
    z = (-8.10, 5.10)
    z0, half_w, tall = -8.10, 1.20, 3.10
    door = (-.95, .95)                     # the cabin's, slid open
    # z → (half width, belly, shoulder of the roof)
    lines = ((5.10, .34, .80, 1.14), (4.88, .62, .66, 1.36), (4.42, .86, .56, 1.52), (3.92, .98, .50, 1.64), (3.45, 1.05, .47, 1.99),
             (2.95, 1.08, .46, 2.34), (2.30, 1.10, .45, 2.42), (.95, 1.10, .45, 2.44), (-.95, 1.10, .45, 2.44), (-1.95, 1.08, .47, 2.44),
             (-2.70, .92, .68, 2.42), (-3.50, .66, 1.00, 2.36), (-4.60, .46, 1.28, 2.28), (-6.20, .33, 1.52, 2.20), (-7.45, .24, 1.70, 2.14))


class TANK:
    """A main battle tank: hull 6.9 m, 3.5 wide over the skirts; turret 1.36 to 2.30 high."""
    z0, half_w = -3.45, 1.75
    deck, wheels, r = 1.36, (-2.30, -1.38, -.46, .46, 1.38, 2.30), .34


# the helicopter ----------------------------------------------------------------------
def riveted(d, xs, ys, pitch=.09):
    """Rows of rivets beside the joints of its sheets."""
    for x in xs:
        d.seam([(x, -9), (x, 9)], .008, .3)
        d.height = d.height + .003 * step(.012, .004, np.abs(np.abs(d.X - x) - .035)) * step(.2, .8, np.sin(d.Y / pitch * 2 * np.pi))
    for y in ys:
        d.seam([(-9, y), (9, y)], .008, .3)
        d.height = d.height + .003 * step(.012, .004, np.abs(np.abs(d.Y - y) - .035)) * step(.2, .8, np.sin(d.X / pitch * 2 * np.pi))


@big('heli_side', 13.20, 3.10, .60)
def heli_side():
    b = HELI
    d = camo(Draw(b.z0, 3.10, 13.20, 3.10, 701), .7)
    riveted(d, (-7.0, -6.1, -5.2, -4.3, -3.4, -2.6, -2.0, 2.18, 3.6), (1.30,))
    # the cabin, open: benches of cloth in the dark, a net on the far wall
    x0, x1 = b.door
    d.seam([(x0, .56), (x1, .56), (x1, 2.20), (x0, 2.20), (x0, .56)], .03, .8)
    d.put(d.rect(x0, .56, x1, 2.20, .05), '#080807', MATT, -.03)
    for x in np.arange(-.72, .9, .48):
        d.put(d.rect(x - .19, 1.02, x + .19, 1.72, .05) * .8, '#3a3527', .05, .01)
        d.put(d.rect(x - .19, .92, x + .19, 1.03, .03) * .9, '#4a4332', .05, .02)
    d.put(d.rect(x0, .56, x1, .62), '#4e4a3e', .14, .02)
    # the door, slid back over the wall, with its two windows and rail
    d.seam([(-2.62, .62), (-1.02, .62), (-1.02, 2.16), (-2.62, 2.16), (-2.62, .62)], .014, .8)
    for x in (-2.22, -1.46):
        d.pane([(x - .28, 1.46), (x + .28, 1.46), (x + .28, 2.00), (x - .28, 2.00)], .09)
    d.put(d.rect(-2.7, 2.225, .98, 2.27, .01), '#22211d', .14, .03)
    # the gunner's window and the pilots' door
    d.pane([(1.22, 1.46), (1.92, 1.46), (1.92, 2.02), (1.22, 2.02)], .06)
    d.seam([(2.30, .72), (3.30, .72), (3.42, 1.50), (3.02, 2.24), (2.30, 2.24), (2.30, .72)], .014, .8)
    d.pane([(2.40, 1.42), (3.36, 1.42), (2.98, 2.14), (2.40, 2.14)], .07)
    d.pane([(3.52, .98), (4.30, .98), (4.42, 1.30), (3.62, 1.36)], .10)                 # the window at their feet
    d.put(d.rect(2.42, 1.22, 2.60, 1.27, .01), '#25241f', .14, .03)
    for x in (2.05, -3.05):
        d.put(d.rect(x - .10, .84, x + .10, .88, .01), '#25241f', .14, .03)                    # steps
    # engine cowls, their louvres; soot of the exhausts back along the boom
    d.seam([(-2.7, 2.46), (2.3, 2.46)], .016, .6)
    grille(d, -1.55, 2.58, -.55, 2.90, 7, True)
    slab(d, .15, 2.55, 1.35, 2.94, .008, .24)
    d.put(np.clip(1 - np.hypot((d.X + 3.2) / 1.7, (d.Y - 2.50) / .40), 0, 1) * .85, '#12100d', MATT)
    d.put(chips(d, write(d, '26051', -5.65, 1.74, .22), None, .74), '#1d1c17', .1)
    d.put(chips(d, write(d, 'K-7', 1.56, 1.02, .24), None, .74), '#1d1c17', .1)
    d.put(d.rect(-6.72, 1.4, -6.60, 2.3) * chips(d, d.rect(-9, 0, 9, 4), None, .7), '#8a6a2a', .1)
    weathered(d, .16, .35, .10)
    return d


@big('heli_top', 13.20, 2.40, .60)
def heli_top():
    """From above, forward to the right. The windscreen lies here too: that is how the camera meets it."""
    b = HELI
    d = camo(Draw(b.z0, 1.20, 13.20, 2.40, 702), .7)
    riveted(d, (-7.0, -6.1, -5.2, -4.3, -3.4, -2.6, 2.20, 2.72), (0,))
    for s in (-1, 1):
        d.pane([(3.98, .06 * s), (3.90, .82 * s), (3.12, .86 * s), (2.98, .06 * s)], .06, .028, ((4.02, .34 * s, .14, .62),))
        d.rubber(d.line([(3.96, .30 * s), (3.40, .52 * s)], .018), .014, '#0c0c0c')
        d.pane([(2.86, .16 * s), (2.86, .72 * s), (2.34, .72 * s), (2.34, .16 * s)], .06)
        d.seam([(2.2, 1.0 * s), (-2.6, 1.0 * s)], .010, .5)
    d.seam([(4.05, 0), (4.95, 0)], .010, .5)
    d.seam([(4.12, -.8), (4.12, .8)], .012, .6)
    # deck of the engines: walkways of grit, oil coolers, filler caps
    for s in (-1, 1):
        d.put(d.rect(-2.3, min(.12 * s, .58 * s), 1.9, max(.12 * s, .58 * s), .02) * .5, '#17160f', .06, .003)
        bolts(d, [(x, .66 * s) for x in np.arange(-2.3, 2.2, .32)], .012)
    grille(d, -2.42, -.34, -1.84, .34, 7, True)
    d.put(np.clip(1 - np.hypot((d.X + 3.3) / 1.5, (np.abs(d.Y) - .55) / .42), 0, 1) * .8, '#12100d', MATT)
    d.rust(.12)
    d.dust(.12 + .42 * step(.46, .85, d.big * .5 + d.mid * .5), '#6a6150')
    loose(d, 40, 21, (-7.5, 4.6), (-.9, .9))
    return d


@big('heli_blade', 6.60, .42, .40)
def heli_blade():
    d = bare(Draw(0, .21, 6.60, .42, 703), '#24241f', .12, .35)
    d.put(d.rect(5.95, -.3, 6.40, .3) * chips(d, d.rect(-1, -1, 9, 1), None, .7), '#8f7328', .1)
    d.put(step(.14, .17, d.Y) * step(.3, .7, d.mid) * .55, '#55534b', .3)                          # its leading edge, worn
    d.dust(.18 + .3 * step(.5, .9, d.mid), '#6a6150')
    return d


# the tank ----------------------------------------------------------------------------------
@big('tank_side', 6.90, 1.40, .80)
def tank_side():
    """The skirt: seven plates, the first ones thick; mud from the tracks. What is under it is the track's own."""
    d = camo(Draw(TANK.z0, 1.40, 6.90, 1.40, 711))
    for x in np.linspace(-3.45, 3.45, 8)[1:-1]:
        d.seam([(x, 0), (x, 1.12)], .022, .9)
    for x in np.linspace(-3.45, 3.45, 8)[:-1]:
        bolts(d, [(x + .12, y) for y in (.98, .62)] + [(x + .86, y) for y in (.98, .62)], .022)
        d.put(d.rect(x + .42, 1.02, x + .58, 1.07, .01), '#23221d', .14, .03)
    for x in (1.48, 2.47):
        slab(d, x + .05, .52, x + .93, 1.08, .03, .3)
    d.seam([(-3.5, 1.13), (3.5, 1.13)], .02, .8)
    d.put(chips(d, write(d, '91', -2.45, .80, .30), None, .70), STENCIL, .1)
    d.lamp(3.24, 1.20, 3.38, 1.29, '#a5672c', .02)
    return weathered(d, .42, 1.0, .20)


@big('tank_top', 6.90, 3.50, .68)
def tank_top():
    d = camo(Draw(TANK.z0, 1.75, 6.90, 3.50, 712))
    for y in (-1.10, 1.10):
        d.seam([(-3.4, y), (3.4, y)], .016, .7)
    for x in np.arange(-3.0, 3.3, .86):
        for s in (-1, 1):
            d.seam([(x, 1.12 * s), (x, 1.74 * s)], .010, .5)
    # the engine: two fans, louvres, a filler cap
    d.seam([(-1.62, -1.1), (-1.62, 1.1)], .02, .8)
    for s in (-1, 1):
        q = np.hypot(d.X + 2.72, d.Y - .52 * s)
        d.put(step(.41, .40, q), '#0b0b0a', MATT, -.02)
        a = np.arctan2(d.Y - .52 * s, d.X + 2.72)
        d.put(step(.40, .39, q) * step(.55, .75, np.abs(np.sin(a * 6))) * .9, '#3c3a34', .14, .01)
        d.put(step(.02, .008, np.abs(q - .22)) + step(.12, .11, q), '#4a473f', .14, .02)
        grille(d, -2.12, min(.12 * s, 1.0 * s), -1.72, max(.12 * s, 1.0 * s), 5, True)
    d.height = d.height + .004 * step(.56, .62, d.fine) * (np.abs(d.Y) < 1.08) * (d.X > -1.6)
    # the driver's hatch and glacis
    q = np.hypot((d.X - 2.02) / 1.1, d.Y - .0)
    d.height = d.height + .03 * step(.36, .34, q)
    d.put(step(.02, .008, np.abs(q - .36)), '#0c0b0a', MATT, -.01)
    slab(d, 2.48, -.96, 3.30, .96, .016, .34)
    d.put(np.clip(1 - np.hypot((d.X + 3.3) / .8, (d.Y - .9) / .5), 0, 1) * .8, '#12100d', MATT)
    d.worn = np.maximum(d.worn, .3)
    d.rust(.26)
    d.dust(.18 + .5 * step(.46, .85, d.big * .5 + d.mid * .5) + .35 * (np.abs(d.Y) > 1.1), '#6a6150')
    loose(d, 40, 22, (-3.3, 3.2), (-1.6, 1.6))
    return d


@big('tank_front', 3.50, 1.40, .72)
def tank_front():
    """Both ends: tow hooks, lamps, a row of spare track links."""
    d = camo(Draw(-1.75, 1.40, 3.50, 1.40, 713))
    for x in (-.86, .86):
        d.put(d.rect(x - .10, .52, x + .10, .72, .03), '#4a3f30', .14, .04)
        d.lamp(x - .12, 1.04, x + .12, 1.18, '#8d8a80', .02)
    for x in np.arange(-.52, .6, .26):
        d.put(d.rect(x - .115, .62, x + .115, .98, .02), '#2c2925', .14, .03)
        d.put(d.disc(x, .80, .04), '#0c0b0a', MATT, -.02)
    return weathered(d, .45, 1.0, .22)


@big('turret_top', 4.40, 3.00, .72)
def turret_top():
    d = camo(Draw(-2.20, 1.50, 4.40, 3.00, 714))
    d.seam([(-1.05, -1.4), (-1.05, 1.4)], .014, .6)
    d.seam([(1.12, -1.0), (1.12, 1.0)], .014, .6)
    for x, y, r in ((-.28, .52, .38), (-.28, -.56, .36)):
        q = np.hypot(d.X - x, d.Y - y)
        d.put(step(.022, .008, np.abs(q - r)), '#0c0b0a', MATT, -.01)
        bolts(d, [(x + (r + .07) * np.cos(a), y + (r + .07) * np.sin(a)) for a in np.arange(12) * np.pi / 6], .014)
    for y in (-.95, .95):
        slab(d, .10, min(y, y * .55), .98, max(y, y * .55), .018, .3)
    grille(d, -1.92, -.70, -1.30, .70, 9)
    d.height = d.height + .004 * step(.56, .62, d.fine)
    d.put(chips(d, write(d, '91', 1.42, .0, .34), None, .74), STENCIL, .1)
    d.rust(.24)
    d.dust(.16 + .5 * step(.46, .85, d.big * .5 + d.mid * .5), '#6a6150')
    loose(d, 22, 23, (-2, 2), (-1.2, 1.2))
    return d


@big('turret_side', 4.40, 1.00, .80)
def turret_side():
    d = camo(Draw(-2.20, 1.00, 4.40, 1.00, 715))
    for x in (.42, 1.08):
        d.seam([(x, 0), (x + .10, 1)], .016, .8)
    slab(d, -1.95, .16, -.95, .80, .02, .3)
    slab(d, -.82, .16, .28, .80, .02, .3)
    d.put(d.rect(-1.62, .46, -1.28, .50, .01), '#23221d', .14, .03)
    d.put(chips(d, write(d, '91', -.27, .48, .32), None, .70), STENCIL, .1)
    return weathered(d, .32, .2, .18)


@big('track', 1.92, .58, .85)
def track():
    """Links 16 cm long, two rubber pads on each, polished where they met the road."""
    d = bare(Draw(0, .29, 1.92, .58, 716), '#2b2824', .16, .8)
    u = (d.X / .16) % 1
    d.put(step(.10, .04, u) + step(.90, .96, u), '#070706', MATT, -.03)
    for s in (-1, 1):
        m = step(.16, .22, u) * step(.84, .78, u) * step(.05, .06, d.Y * s) * step(.235, .225, d.Y * s)
        d.put(m, '#171614', MATT, .025)
    m = step(.03, .02, np.abs(d.Y)) * step(.2, .3, u) * step(.8, .7, u)
    d.put(m, '#6f6a60', CHROME - .1, .04)
    d.rust(.5)
    d.dust(.30 + .5 * step(.4, .8, d.mid), '#5d5342', .85)
    return d


# the container and the hospital's sign ----------------------------------------------------------
def ribs(d, y0, y1, pitch=.28):
    k = np.abs((d.X / pitch) % 1 - .5) * 2
    on = step(y0 - .01, y0 + .02, d.Y) * step(y1 + .01, y1 - .02, d.Y)
    d.height = d.height + .035 * step(.30, .62, k) * on
    d.col = d.col * (1 - .30 * on * np.exp(-((k - .46) / .13) ** 2))[..., None]


@big('cont_side', 6.06, 2.60, .52)
def cont_side():
    """Turned into a command post: a door and a window were cut into the ribs."""
    d = Draw(-3.03, 2.60, 6.06, 2.60, 721)
    ribs(d, .20, 2.42)
    slab(d, -1.92, .16, -.78, 2.34, .03, .5)
    d.seam([(-1.80, .20), (-.90, .20), (-.90, 2.22), (-1.80, 2.22), (-1.80, .20)], .018, .8)
    port(d, -1.55, 1.42, -1.15, 1.86)
    d.put(d.rect(-1.04, 1.06, -.96, 1.22, .01), '#2b2a26', .14, .04)
    slab(d, .55, 1.02, 1.95, 2.02, .03, .4)
    d.pane([(.68, 1.14), (1.82, 1.14), (1.82, 1.90), (.68, 1.90)], .02)
    for x in np.arange(.80, 1.8, .16):
        d.put(d.rect(x - .012, 1.12, x + .012, 1.92), '#33312b', .14, .03)
    d.put(chips(d, write(d, 'HQ-1', 2.44, 2.22, .20), None, .72), STENCIL, .1)
    return weathered(d, .55, .5, .14)


@big('cont_end', 2.44, 2.60, .56)
def cont_end():
    """Two doors with their four bars."""
    d = Draw(-1.22, 2.60, 2.44, 2.60, 722)
    d.seam([(0, .12), (0, 2.48)], .03, .8)
    for x in (-.86, -.34, .34, .86):
        d.put(d.rect(x - .024, .14, x + .024, 2.46), '#6a665c', .16, .04)
        for y in (.32, 1.2, 2.26):
            d.put(d.rect(x - .06, y - .04, x + .06, y + .04, .01), '#3a3832', .14, .05)
    for x in (-.60, .60):
        d.put(d.rect(x - .28, 1.10, x + .28, 1.16, .01), '#4a473f', .15, .05)
    return weathered(d, .6, .6, .14)


@big('medic', 1.90, 1.90, .60)
def medic():
    """First aid's own sign: a white cross on green, sewn on the canvas."""
    d = bare(Draw(-.95, .95, 1.90, 1.90, 731), '#1d5a43', .06, .2)
    d.height = d.height + .0016 * np.sin(d.X * 420) * np.sin(d.Y * 420)
    m = np.maximum(d.rect(-.22, -.68, .22, .68), d.rect(-.68, -.22, .68, .22))
    d.put(chips(d, m, None, .85), '#c9c5b6', .05, .002)
    d.seam([(-.90, -.90), (.90, -.90), (.90, .90), (-.90, .90), (-.90, -.90)], .010, 0)
    d.dust(.10 + .45 * step(.5, .85, d.run) + .2 * step(.55, .8, d.mid), '#5a5243', .6)
    return d
