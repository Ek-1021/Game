"""What the army left behind: its vehicles, tents and gear on the page `army` (things.py paints it, army.py builds the shapes).

Bodies are described here once and used twice, as in vehicles.py. Everything of cloth or painted steel is `paint`: the game gives
it olive, sand or the pale canvas of a field hospital. No maker's name, no nation's mark: only stencilled numbers."""
import numpy as np
from PIL import ImageFont
from scipy import ndimage as nd

from street import FONT, bare, chips, write
from tex import lin, mix, step
from things import CHROME, GLASS, LANG, MATT, Draw, K, view

STENCIL = '#a59f8c'


def army(name, w, h, fine=1.0, words=False):
    return view(name, w, h, fine, 'army', words)


# lines of the bodies: x across, y up, z forward --------------------------------
class APC:
    """An eight-wheeled carrier: 7.6 m long, 2.76 wide, its hull 2.16 high, on tyres 1.16 across."""
    z = (-3.75, 3.85)
    half_w, tall = 1.40, 2.25
    z0 = -3.80
    wheels, r = (2.42, 1.10, -.72, -2.04), .58


class PATROL:
    """A four-wheeled armoured car: 5.4 m long, 2.36 wide, 2.3 high."""
    z = (-2.60, 2.80)
    half_w, tall = 1.20, 2.40
    z0 = -2.65
    wheels, r = (1.78, -1.52), .58
    sill, arch_r = .66, .72
    cowl, roof = 1.42, (.86, -2.42)       # foot of the windscreen; the roof's ends


class TRUCK:
    """A cab-over lorry with a canvas tilt: 7.4 m long, 2.5 wide."""
    z = (-3.70, 3.70)
    wheels, r = (2.72, -1.35, -2.63), .56
    cab, bed = (1.86, 3.70), (-3.70, 1.60)
    half_w, floor, tall, top = 1.24, 1.18, 2.72, 2.98


# hands -------------------------------------------------------------------------
def camo(d, much=1.0):
    """Two soft-edged tones over the paint, darker and lighter."""
    f = d.big * .75 + d.mid * .25
    d.col = d.col * (1 - .50 * much * step(.535, .56, f) + .34 * much * step(.44, .415, f))[..., None]
    return d


def bolts(d, pts, r=.012, tone=.75):
    for x, y in pts:
        d.height = d.height + .008 * d.disc(x, y, r)
        d.col = d.col * (1 - (1 - tone) * np.clip(d.disc(x, y, r * 1.9) - d.disc(x, y, r), 0, 1) * .8)[..., None]


def slab(d, x0, y0, x1, y1, deep=.012, every=.0, r=.012):
    """A plate bolted on."""
    m = d.rect(x0, y0, x1, y1, r)
    d.height = d.height + deep * m
    d.col = d.col * (1 - .55 * np.clip(d.rect(x0, y0, x1, y1, r, .012) - m, 0, 1))[..., None]
    if every:
        n, k = max(2, round((x1 - x0) / every) + 1), .035
        bolts(d, [(x, y) for x in np.linspace(x0 + k, x1 - k, n) for y in (y0 + k, y1 - k)])


def grille(d, x0, y0, x1, y1, n, down=False):
    """Slots of a radiator or an engine deck."""
    d.put(d.rect(x0, y0, x1, y1, .01), '#0a0a09', MATT, -.02)
    for k in range(n):
        t = (k + .5) / n
        a, b = ((x0 + (x1 - x0) * t, y0), (x0 + (x1 - x0) * t, y1)) if down else ((x0, y0 + (y1 - y0) * t), (x1, y0 + (y1 - y0) * t))
        w = (x1 - x0 if down else y1 - y0) / n * .52
        m = d.line([a, b], w)
        d.col = mix(d.col, np.array([.10, .10, .10]), m)
        d.share = np.maximum(d.share, m)
        d.height = d.height + .016 * m


def port(d, x0, y0, x1, y1):
    """Glass a hand thick, in a bolted frame."""
    slab(d, x0 - .05, y0 - .05, x1 + .05, y1 + .05, .014, .16)
    d.pane([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], .02, .014)


def weathered(d, rust=.40, mud=.55, dust=.16):
    d.rust(rust)
    d.dust(mud * step(.55, .10, (d.Y - d.Y.min()) + (d.mid - .5) * .35) + .28 * step(.45, .85, d.run) + dust, '#5b5140')
    return d


def loose(d, n, seed, x, y):
    d.leaves(n, lambda r: (r.uniform(*x), r.uniform(*y)), seed)


# the carrier -------------------------------------------------------------------
@army('apc_side', 7.70, 2.25, .72)
def apc_side():
    d = camo(Draw(APC.z0, 2.25, 7.70, 2.25, 601))
    low = step(1.235, 1.215, d.Y)
    d.put(low, '#17150f', MATT)
    d.seam([(-3.8, 1.23), (3.9, 1.23)], .014, .8)
    d.seam([(-3.8, 1.365), (3.9, 1.365)], .010, .5)
    for z in (-2.95, -1.95, -.80, .35):
        slab(d, z + .03, 1.43, z + (1.08 if z < 0 else .95), 2.02, .014, .32)
    for z in (-1.50, -.36, .80):
        port(d, z - .11, 1.76, z + .11, 1.86)
    slab(d, 1.48, 1.44, 2.32, 1.95, .010, .26)
    grille(d, 1.56, 1.52, 2.24, 1.87, 7)
    d.put(np.clip(1 - np.hypot((d.X - 1.55) / .75, (d.Y - 1.80) / .30), 0, 1) * .8, '#14120f', MATT)      # soot of the exhaust
    for z in (-3.35, 2.62):
        for y in (1.55, 1.80):
            d.put(d.rect(z - .09, y - .012, z + .09, y + .012, .008), '#4b4a44', CHROME - .06, .02)             # steps
    d.put(chips(d, write(d, '417', -2.42, 1.62, .24), None, .70), STENCIL, .1)
    d.lamp(3.28, 1.42, 3.44, 1.52, '#a5672c', .02)
    d.worn = np.maximum(d.worn, .55 * step(1.5, 1.2, d.Y))
    d.rust(.36)
    d.dust(.80 * step(1.62, 1.18, d.Y + (d.mid - .5) * .5) * (d.Y > 1.2) + .30 * step(.45, .85, d.run) + .14, '#5b5140')
    return d


@army('apc_top', 7.70, 2.80, .72)
def apc_top():
    """From above: forward is right, the carrier's right side is down (its x runs up the page)."""
    d = camo(Draw(APC.z0, 1.40, 7.70, 2.80, 602))
    # strewn with grit where men walk
    d.height = d.height + .004 * step(.56, .62, d.fine) * step(1.06, 1.02, np.abs(d.Y)) * (d.X < 2.2)
    for y in (-1.09, 1.09):
        d.seam([(-3.8, y), (2.35, y)], .012, .6)
    for x in (-3.62, -1.02, .62, 2.36):
        d.seam([(x, -1.1), (x, 1.1)], .012, .6)
        bolts(d, [(x - .06, y) for y in np.linspace(-1.0, 1.0, 9)])
    # the engine's deck, front right
    slab(d, 1.02, -1.02, 2.28, -.14, .012, .30)
    grille(d, 1.12, -.92, 1.66, -.24, 8, True)
    grille(d, 1.76, -.92, 2.18, -.24, 6, True)
    # two hatches over the men's bench, with their hinges
    for s in (-1, 1):
        x0, x1, y0, y1 = -2.98, -1.34, .06 * s, .82 * s
        a, b = min(y0, y1), max(y0, y1)
        slab(d, x0, a, x1, b, .022, .40)
        d.seam([(x0, a), (x1, a), (x1, b), (x0, b), (x0, a)], .014, .7)
        for x in (-2.72, -1.60):
            d.put(d.rect(x - .07, y1 - .05, x + .07, y1 + .05, .01), '#3a3a35', .14, .02)
        d.put(d.line([(-2.30, .30 * s), (-2.02, .30 * s)], .028), '#1b1b19', .14, .02)
    # nose: the board that keeps the bow wave off, bolts, a tow rope laid over it
    slab(d, 2.55, -.92, 3.55, .92, .016, .36)
    d.seam([(3.62, -1.2), (3.62, 1.2)], .012, .6)
    t = np.linspace(0, 1, 26)
    rope = [(2.72 + .56 * np.sin(q * np.pi) + .02 * np.sin(q * 21), -.80 + 1.55 * q) for q in t]
    d.put(d.line([(x + .02, y - .02) for x, y in rope], .05) * .6, '#0f0e0c')
    d.put(d.line(rope, .034), mix(lin('#4a4641'), lin('#6a4a34'), step(.4, .7, d.mid)), .16, .016)
    d.put(chips(d, write(d, '417', -3.32, .0, .22), None, .72), STENCIL, .1)
    d.worn = np.maximum(d.worn, .35)
    d.rust(.26)
    d.dust(.16 + .55 * step(.46, .85, d.big * .5 + d.mid * .5) + .4 * step(.90, 1.08, np.abs(d.Y)) * step(.4, .7, d.mid), '#6a6150')
    loose(d, 34, 6, (-3.6, 3.4), (-1.1, 1.1))
    return d


@army('apc_front', 2.80, 2.25, .72)
def apc_front():
    d = camo(Draw(-1.40, 2.25, 2.80, 2.25, 603))
    slab(d, -.70, .72, .70, 1.12, .014, .28)
    for x in (-.92, .92):
        d.put(d.disc(x, .92, .075), '#1b1a17', MATT, -.01)
        d.put(d.disc(x, .92, .045), '#5e4634', .1, .02)
    return weathered(d, .42, .9, .24)


@army('apc_rear', 2.80, 2.25, .72)
def apc_rear():
    d = camo(Draw(-1.40, 2.25, 2.80, 2.25, 604))
    d.put(step(.62, .58, d.Y), '#17150f', MATT)
    slab(d, -.88, .66, .88, 1.98, .020, .44)
    d.seam([(-.88, .66), (.88, .66), (.88, 1.98), (-.88, 1.98), (-.88, .66)], .020, .8)
    d.seam([(-.40, .80), (.40, .80), (.40, 1.80), (-.40, 1.80), (-.40, .80)], .014, .7)
    port(d, -.12, 1.52, .12, 1.64)
    d.put(d.rect(.22, 1.18, .33, 1.32, .01), '#161513', .14, .03)
    for x in (-.62, .62):
        d.put(d.rect(x - .09, .60, x + .09, .74, .02), '#3b3a35', .14, .03)
    for x in (-1.14, 1.14):
        d.lamp(x - .10, 1.46, x + .10, 1.56, '#6e1d18', .03)
        d.lamp(x - .10, 1.60, x + .10, 1.67, '#a5672c', .02)
    d.put(chips(d, write(d, '417', -.63, 1.55, .15), None, .70), STENCIL, .1)
    return weathered(d, .45, .8)


@army('army_wheel', 1.24, 1.24, .9)
def army_wheel():
    """A cross-country tyre on a bolted rim, seen square on."""
    d = bare(Draw(-.62, .62, 1.24, 1.24, 605), '#22211f', .10, .5)
    q, a = np.hypot(d.X, d.Y), np.arctan2(d.Y, d.X)
    lug = step(-.15, .15, np.sin(a * 22 + step(.46, .62, q) * 1.2))
    d.height = d.height + .022 * lug * step(.45, .49, q)
    d.col = d.col * (1 - .55 * (1 - lug) * step(.45, .49, q))[..., None]
    for r in (.36, .40):
        d.height = d.height + .008 * np.exp(-((q - r) / .010) ** 2)
    m = step(.335, .325, q)
    d.col = mix(d.col, np.array([.105, .105, .105]) * (.7 + .6 * d.mid)[..., None], m)
    d.share = np.maximum(d.share, m)
    d.put(step(.012, .004, np.abs(q - .33)), '#0b0b0a', MATT, -.01)
    d.height = d.height - .05 * step(.24, .20, q) + .06 * step(.115, .10, q)
    d.put(np.exp(-((q - .225) / .02) ** 2) * .7, '#0d0c0b')
    for k in range(10):
        t = k * np.pi / 5
        d.put(d.disc(.275 * np.cos(t), .275 * np.sin(t), .017), '#4a4640', .14, .02)
        d.put(d.disc(.15 * np.cos(t), .15 * np.sin(t), .012), '#4a4640', .14, .02)
    d.rust(.55)
    d.dust(.32 + .5 * step(.35, .75, d.mid), '#5d5342', .85)
    return d


# the armoured car ----------------------------------------------------------------
@army('patrol_side', 5.50, 2.40, .80)
def patrol_side():
    b = PATROL
    d = camo(Draw(b.z0, 2.40, 5.50, 2.40, 611), .9)
    for z in b.wheels:
        q = np.hypot(d.X - z, d.Y - b.r)
        d.rubber(step(b.arch_r + .07, b.arch_r + .05, q), .02, '#1a1a18')
        d.worn = np.maximum(d.worn, .7 * np.exp(-np.clip(q - b.arch_r, 0, None) / .05))
    d.put(step(.60, .56, d.Y), '#17150f', MATT)
    # two doors, their thick panes, hinges and grab handles
    for x0, x1 in ((.08, .98), (-.92, -.02)):
        d.seam([(x0, .72), (x1, .72), (x1, 2.06), (x0, 2.06), (x0, .72)], .016, .8)
        slab(d, x0 + .05, .80, x1 - .05, 1.38, .014, .28)
        port(d, x0 + .17, 1.60, x1 - .17, 1.90)
        for y in (.95, 1.85):
            d.put(d.rect(x1 - .02, y - .06, x1 + .05, y + .06, .01), '#2b2a26', .14, .025)
        d.put(d.rect(x0 + .09, 1.42, x0 + .24, 1.47, .01), '#3d3b36', .14, .03)
    port(d, -2.05, 1.64, -1.42, 1.88)
    slab(d, -2.34, .82, -2.30 + .02, 1.40)
    grille(d, 1.62, 1.44, 2.28, 1.56, 3)
    d.seam([(1.42, .9), (1.42, 1.60)], .012, .6)
    d.lamp(2.60, 1.20, 2.74, 1.30, '#a5672c', .02)
    for z in (.10, -.90):
        d.put(d.rect(z, .60, z + .82, .655, .01), '#24231f', .12, .03)
    d.put(chips(d, write(d, '063', -2.17, 1.50, .16), None, .70), STENCIL, .1)
    return weathered(d, .36, .85)


@army('patrol_top', 5.50, 2.40, .80)
def patrol_top():
    b = PATROL
    d = camo(Draw(b.z0, 1.20, 5.50, 2.40, 612), .9)
    # bonnet: its lid, slots, catches
    d.seam([(2.70, -.86), (1.50, -.90), (1.50, .90), (2.70, .86), (2.70, -.86)], .014, .7)
    for s in (-1, 1):
        grille(d, 1.78, min(.20 * s, .62 * s), 2.30, max(.20 * s, .62 * s), 6, True)
        bolts(d, [(x, .82 * s) for x in (1.6, 2.1, 2.6)], .02)
    # the screen in two panes
    for y0, y1 in ((-.88, -.04), (.04, .88)):
        d.pane([(1.36, y0), (1.36, y1), (.92, y1 * .95), (.92, y0 * .95)], .03, .035, ((1.42, (y0 + y1) / 2 - .2, .10, .46),))
        y = (y0 + y1) / 2 - .2
        d.rubber(d.line([(1.40, y), (1.18, y + .34)], .014), .012, '#0c0c0c')
    for x in (.84, -.98, -2.38):
        d.seam([(x, -1), (x, 1)], .012, .6)
    for y in (-.93, .93):
        d.seam([(.84, y), (-2.4, y)], .012, .6)
    # the gunner's ring, and the hatches behind him
    q = np.hypot(d.X + .10, d.Y)
    d.height = d.height + .02 * step(.50, .48, q)
    d.put(step(.018, .006, np.abs(q - .50)), '#0c0b0a', MATT, -.01)
    bolts(d, [(-.10 + .44 * np.cos(a), .44 * np.sin(a)) for a in np.arange(12) * np.pi / 6], .014)
    for s in (-1, 1):
        a, c = min(.08 * s, .72 * s), max(.08 * s, .72 * s)
        slab(d, -2.18, a, -1.18, c, .020, .32)
        d.seam([(-2.18, a), (-1.18, a), (-1.18, c), (-2.18, c), (-2.18, a)], .012, .7)
    d.height = d.height + .004 * step(.56, .62, d.fine) * (d.X < .8)
    d.rust(.26)
    d.dust(.16 + .5 * step(.46, .85, d.big * .5 + d.mid * .5), '#6a6150')
    loose(d, 22, 9, (-2.4, 2.6), (-.95, .95))
    return d


@army('patrol_front', 2.40, 2.40, .80)
def patrol_front():
    d = camo(Draw(-1.20, 2.40, 2.40, 2.40, 613), .9)
    grille(d, -.56, 1.04, .56, 1.44, 9, True)
    for s in (-1, 1):
        d.rubber(d.disc(.84 * s, 1.22, .145), .01)
        q = np.hypot(d.X - .84 * s, d.Y - 1.22)
        d.put(d.disc(.84 * s, 1.22, .118), mix(lin('#8d8a80'), lin('#3b3a37'), np.clip(q / .12, 0, 1) * .8), CHROME, .01)
        d.lamp(min(.98 * s, 1.10 * s), 1.02, max(.98 * s, 1.10 * s), 1.08, '#a5672c', .02)
    d.put(step(.97, .95, d.Y) * step(.56, .60, d.Y), '#2a2925', .14, .04)
    bolts(d, [(x, y) for x in np.linspace(-1.0, 1.0, 9) for y in (.64, .90)], .016)
    for x in (-.55, .55):
        d.put(d.rect(x - .08, .60, x + .08, .78, .03), '#57462f', .12, .03)
    d.put(chips(d, write(d, '063', .0, .77, .13), None, .72), STENCIL, .1)
    return weathered(d, .42, .8)


@army('patrol_rear', 2.40, 2.40, .80)
def patrol_rear():
    d = camo(Draw(-1.20, 2.40, 2.40, 2.40, 614), .9)
    d.seam([(-.52, .74), (.52, .74), (.52, 2.06), (-.52, 2.06), (-.52, .74)], .018, .8)
    port(d, -.22, 1.62, .22, 1.84)
    d.put(d.rect(-.42, 1.20, -.28, 1.26, .01), '#3d3b36', .14, .03)
    for x in (-.96, .96):
        d.lamp(x - .08, 1.08, x + .08, 1.20, '#6e1d18', .03)
        d.lamp(x - .08, 1.24, x + .08, 1.32, '#a5672c', .02)
    d.put(step(.70, .67, d.Y) * step(.50, .53, d.Y), '#2a2925', .14, .03)
    return weathered(d, .44, .85)


# the lorry ------------------------------------------------------------------------
@army('truck_side', 1.94, 1.90, .80)
def truck_side():
    d = camo(Draw(1.80, 2.80, 1.94, 1.90, 621), .9)
    d.seam([(2.10, 1.02), (3.36, 1.02), (3.36, 1.90), (3.22, 2.58), (2.10, 2.58), (2.10, 1.02)], .014, .8)
    d.pane([(2.22, 1.92), (3.24, 1.92), (3.12, 2.48), (2.22, 2.48)], .04)
    d.put(d.rect(2.18, 1.70, 2.36, 1.76, .01), '#23221f', .14, .03)
    q = np.hypot(d.X - 2.72, d.Y - .56)
    d.rubber(step(.74, .72, q), .014, '#191917')
    d.height = d.height + .008 * step(1.62, 1.64, d.Y) * step(1.70, 1.68, d.Y)
    d.lamp(3.46, 1.40, 3.60, 1.50, '#a5672c', .02)
    d.put(chips(d, write(d, '228', 2.72, 1.50, .17), None, .72), STENCIL, .1)
    return weathered(d, .42, .8)


@army('truck_front', 2.50, 1.90, .80)
def truck_front():
    d = camo(Draw(-1.25, 2.80, 2.50, 1.90, 622), .9)
    d.pane([(-1.06, 1.94), (1.06, 1.94), (1.02, 2.56), (-1.02, 2.56)], .05, .024, ((-.5, 1.92, .12, .56), (.45, 1.92, .12, .56)))
    d.rubber(d.rect(-.02, 1.92, .02, 2.58), .01)
    grille(d, -.62, 1.40, .62, 1.72, 6)
    for x in (-.90, .90):
        d.rubber(d.disc(x, 1.36, .13), .01)
        d.put(d.disc(x, 1.36, .105), '#77746a', CHROME, .01)
    d.put(step(1.20, 1.18, d.Y), '#2a2925', .14, .04)
    d.put(chips(d, write(d, '228', .0, 1.05, .13), None, .72), STENCIL, .1)
    return weathered(d, .45, .6)


@army('truck_top', 1.94, 2.50, .70)
def truck_top():
    d = camo(Draw(1.80, 1.25, 1.94, 2.50, 623), .9)
    q = np.hypot(d.X - 2.66, d.Y + .45)
    d.height = d.height + .02 * step(.36, .34, q)
    d.put(step(.016, .006, np.abs(q - .36)), '#0c0b0a', MATT, -.01)
    for y in (-.9, -.2, .3, .9):
        d.height = d.height + .008 * np.exp(-((d.Y - y) / .03) ** 2)
    d.rust(.30)
    d.dust(.2 + .5 * step(.46, .85, d.mid), '#6a6150')
    loose(d, 8, 4, (1.9, 3.5), (-1.1, 1.1))
    return d


@army('truck_bed', 5.34, .62, .80)
def truck_bed():
    """The dropside: pressed ribs, latches, chassis shadow under it."""
    d = camo(Draw(-3.72, .62, 5.34, .62, 624), .9)
    for x in np.arange(-3.6, 1.7, .44):
        d.height = d.height + .012 * np.exp(-((d.X - x) / .03) ** 2)
    for x in (-2.0, -.2):
        d.seam([(x, 0), (x, .62)], .014, .8)
    d.seam([(-3.72, .05), (1.62, .05)], .02, .8)
    for x in (-3.4, -2.2, -1.8, -.4, 0, 1.3):
        d.put(d.rect(x - .03, .40, x + .03, .56, .01), '#2f2d28', .14, .03)
    return weathered(d, .5, .7)


# cloth ----------------------------------------------------------------------------
def cloth(d, weave=.0016):
    """Heavy canvas: a weave, folds that run down, stains left by water."""
    fold = nd.gaussian_filter1d(d.run, .05 * K, axis=1)
    d.height = d.height + weave * (np.sin(d.X * 420) * np.sin(d.Y * 420)) + .020 * (fold - .5)
    d.col = d.col * (1 + .34 * (fold - .5) + .16 * (d.big - .5) + .10 * (d.fine - .5))[..., None]
    return d


def stained(d, much=.5):
    d.put(step(.60, .62, d.big * .4 + d.mid * .6) * step(.70, .64, d.big * .4 + d.mid * .6) * .30 * much, '#3c362b')     # tide marks
    d.dust(.55 * much * step(.50, .82, d.run) + .22 * step(.55, .8, d.mid), '#5a5243', .6)
    return d


def patch(d, x, y, w, h):
    m = d.rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, .01)
    d.col = d.col * (1 - .22 * m)[..., None]
    d.height = d.height + .004 * m
    d.put(np.clip(d.rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, .01, .008) - m, 0, 1) * .5, '#1c1914')


@army('canvas', 3.20, 3.20, .62)
def canvas():
    d = cloth(Draw(0, 3.20, 3.20, 3.20, 631))
    for x in (.8, 1.6, 2.4):
        d.seam([(x, 0), (x, 3.2)], .012, 0)
        d.height = d.height + .004 * step(.05, .045, np.abs(d.X - x))
    patch(d, 2.0, 2.1, .30, .22)
    stained(d, .8)
    loose(d, 14, 14, (.1, 3.1), (.1, 3.1))
    return d


@army('net', 3.20, 3.20, .72)
def net():
    """A camouflage net garnished with strips of cloth: seen from above it looks closed."""
    d = Draw(0, 3.20, 3.20, 3.20, 632)
    d.col = d.col * .32
    r = np.random.default_rng(12)
    for k in range(520):
        x, y, a, q = r.uniform(0, 3.2), r.uniform(0, 3.2), r.uniform(0, 6.3), r.uniform(.07, .15)
        c, s = np.cos(a), np.sin(a)
        pts = [(x + (u * c - v * s) * q, y + (u * s + v * c) * q) for u, v in ((-1.1, -.2), (-.4, .42), (.1, .12), (.8, .5), (1.1, -.1), (.3, -.42), (-.3, -.2))]
        m = d.poly(pts)
        d.col = mix(d.col, np.ones(3) * .125 * r.uniform(.45, 1.7), m)
        d.height = d.height + .012 * m
    for t in np.arange(0, 3.2, .16):
        for q in (d.X, d.Y):
            d.put(step(.007, .003, np.abs(q - t)) * .45, '#15140f', MATT)
    d.dust(.12 + .25 * step(.5, .8, d.mid), '#5a5243')
    return d


@army('tent_side', 7.20, 1.80, .62)
def tent_side():
    """A long wall: three windows with their flaps rolled up, a sod cloth along the ground."""
    d = cloth(Draw(-3.60, 1.80, 7.20, 1.80, 641))
    for x in (-3.55, -1.2, 1.2, 3.55):
        d.seam([(x, 0), (x, 1.8)], .014, 0)
        d.height = d.height + .006 * step(.06, .05, np.abs(d.X - x))
    for x in (-2.4, 0, 2.4):
        m = d.rect(x - .42, .78, x + .42, 1.36, .03)
        d.put(m, '#0c0c0b', MATT, -.02)
        grid = np.maximum(step(.010, .004, np.abs((d.X + 9) % .06 - .03)), step(.010, .004, np.abs(d.Y % .06 - .03)))
        d.put(m * grid * .5, '#35332c')
        roll = d.rect(x - .47, 1.38, x + .47, 1.50, .04)
        d.col = d.col * (1 + .5 * roll * np.sin((d.Y - 1.38) / .12 * np.pi))[..., None]
        d.height = d.height + .05 * roll
        for q in (-.3, .3):
            d.put(d.rect(x + q - .015, 1.33, x + q + .015, 1.54), '#2a261f', .1, .01)
    d.put(step(.16, .13, d.Y) * .6, '#2f2a22')
    d.seam([(-3.6, .15), (3.6, .15)], .010, 0)
    patch(d, -1.2, .55, .34, .26)
    stained(d, .9)
    d.dust(.9 * step(.42, .02, d.Y + (d.mid - .5) * .3), '#5b5140')
    return d


@army('tent_roof', 7.20, 3.10, .62)
def tent_roof():
    """One slope: the ridge is at the top."""
    d = cloth(Draw(-3.60, 3.10, 7.20, 3.10, 642))
    for x in (-3.52, -2.4, -1.2, 0, 1.2, 2.4, 3.52):
        d.seam([(x, 0), (x, 3.1)], .014, 0)
        d.height = d.height + .008 * step(.06, .05, np.abs(d.X - x))
        d.col = d.col * (1 + .18 * step(.07, .05, np.abs(d.X - x)))[..., None]
    for y in (.10, 2.98):
        d.seam([(-3.6, y), (3.6, y)], .014, 0)
    for x in np.arange(-3.4, 3.5, .425):                       # eyelets of the eaves
        d.put(d.disc(x, .05, .022), '#5a584f', .5, .006)
    # water stood in the hollows between the poles
    for x in (-1.8, 1.8, .6):
        q = np.hypot((d.X - x) / .8, (d.Y - .75) / .42) + (d.mid - .5) * .8
        d.put(step(1, .5, q) * .42, '#2d2a20')
    patch(d, 1.9, 1.9, .42, .32)
    patch(d, -2.9, 1.2, .26, .26)
    stained(d, 1.0)
    loose(d, 34, 8, (-3.5, 3.5), (.1, 3.0))
    return d


@army('tent_end', 5.40, 3.10, .62)
def tent_end():
    """The gable: a doorway whose flaps hang open a little, dark behind them."""
    d = cloth(Draw(-2.70, 3.10, 5.40, 3.10, 643))
    m = d.poly([(-.62, 0), (.52, 0), (.34, 1.0), (.10, 2.06), (-.12, 2.06), (-.40, 1.1)], .02)
    d.put(m, '#080807', MATT, -.03)
    d.seam([(-.95, 0), (-.95, 2.14), (.95, 2.14), (.95, 0)], .016, 0)
    for y in (.35, .85, 1.35, 1.80):
        for x in (-.86, .86):
            d.put(d.rect(x - .05, y - .012, x + .05, y + .012), '#241f18', .1, .01)
    for x in (-1.8, 1.8):
        d.seam([(x, 0), (x, 2.3)], .012, 0)
    d.put(d.rect(-.16, 2.34, .16, 2.60, .02), '#0c0c0b', MATT, -.01)
    stained(d, .9)
    d.dust(.9 * step(.46, .02, d.Y + (d.mid - .5) * .3), '#5b5140')
    return d


@army('sheet_cover', 2.10, .90, .9)
def sheet_cover():
    """A grey sheet drawn over a stretcher; whoever lies under it is tied down with two straps."""
    d = Draw(-1.05, .45, 2.10, .90, 645)
    cloth(d, 0)
    d.put(np.ones_like(d.X), lin('#6d6a62') * (.75 + .55 * d.mid + .2 * (d.big - .5))[..., None], .08)
    for x in (-.38, .42):
        d.put(d.rect(x - .035, -.5, x + .035, .5), '#2b2923', .12, .006)
    d.put(step(.60, .78, d.mid * .6 + d.big * .4) * step(.5, .15, np.hypot(d.X - .55, d.Y)) * .75, '#3a211a')
    d.dust(.25 * step(.5, .8, d.run) + .1, '#57503f')
    return d


# barriers ---------------------------------------------------------------------------
@army('gabion', 1.07, 1.40, .9)
def gabion():
    """One cell of an earth-filled basket: felt behind a welded grid."""
    d = bare(Draw(-.535, 1.40, 1.07, 1.40, 651), '#75694f', .06, .25)
    d.height = d.height + .014 * (d.big - .5)
    grid = np.maximum(step(.0075, .004, np.abs((d.X + .535) % .0764 - .0382)), step(.0075, .004, np.abs(d.Y % .0764 - .0382)))
    d.col = d.col * (1 + .22 * (d.mid - .5) - .10 * nd.gaussian_filter(grid, 4))[..., None]
    d.put(grid * .62, mix(lin('#a19d8c'), lin('#6b4a34'), step(.54, .70, d.mid)), .3, .004)
    for x in (-.52, .52):
        d.put(step(.022, .012, np.abs(d.X - x)) * (.5 + .5 * np.sin(d.Y * 90)), '#77705f', .3, .014)
    d.put(step(.56, .8, d.run) * .5, '#4a3f2e')
    d.dust(.7 * step(.30, .02, d.Y) + .1, '#554a38')
    return d


@army('sandbag', .62, .36, 1.0)
def sandbag():
    d = bare(Draw(-.31, .18, .62, .36, 652), '#7a6d54', .06, .4)
    d.height = d.height + .0022 * np.sin(d.X * 300) * np.sin(d.Y * 300)
    d.col = d.col * (1 + .10 * np.sin(d.X * 300) * np.sin(d.Y * 300))[..., None]
    for x in (-.285, .285):
        d.seam([(x, -.2), (x, .2)], .008, 0)
    d.put(step(.58, .76, d.mid) * .45, '#4b4130')
    d.put(step(.62, .70, d.fine * .4 + d.big * .6) * .4, '#565844')
    return d


@army('blast_wall', 1.50, 2.44, .75)
def blast_wall():
    """A slab of precast concrete: lifting eyes, a hazard band gone grey, a number sprayed through a stencil."""
    d = bare(Draw(-.75, 2.44, 1.50, 2.44, 653), '#7b776d', .06, .55)
    r = np.random.default_rng(8)
    for _ in range(70):
        d.put(d.disc(r.uniform(-.75, .75), r.uniform(0, 2.44), r.uniform(.004, .012)), '#3e3b35', MATT, -.006)
    for y in (.80, 1.62):
        d.seam([(-.75, y), (.75, y)], .006, 0)
    k = np.floor((d.X + d.Y + 9) / .20).astype(int) % 2
    band = d.rect(-.75, 1.72, .75, 1.98)
    d.put(chips(d, band * (k == 0), None, .60), '#8f7a35', .10, .001)
    d.put(chips(d, band * (k == 1), None, .60), '#25231f', .10, .001)
    d.put(chips(d, write(d, 'B-12', 0, 1.32, .26), None, .66), '#2a2824', .08)
    d.put(step(.50, .82, d.run) * step(.4, 1.6, d.Y) * .6, '#3a372f')
    for x, y in ((-.42, 1.05), (-.28, .92), (-.05, 1.12), (.22, .96), (.44, 1.42)):                     # it was shot at
        d.put(d.disc(x, y, .055) * step(.35, .55, d.fine + .1), '#99927f', MATT, -.012)
        d.put(d.disc(x, y, .022), '#1c1a17', MATT, -.02)
    chip = step(.60, .66, d.fine * .4 + d.mid * .6 + .30 * step(.07, 0, .75 - np.abs(d.X)))
    d.put(chip, '#928b7c', MATT, -.012)
    d.dust(.8 * step(.40, .03, d.Y) + .08, '#514837')
    return d


@army('boom', 3.70, .13, 1.0)
def boom():
    d = bare(Draw(0, .13, 3.70, .13, 654), '#a59f92', .14, .3)
    k = np.floor(d.X / .37).astype(int) % 2
    d.put(chips(d, (k == 1) * 1.0, None, .68), '#74372a', .14)
    d.put(step(.62, .70, d.fine * .5 + d.mid * .5) * .8, '#3a332c')
    d.dust(.24, '#56503f')
    return d


# gear --------------------------------------------------------------------------------
@army('crate', 1.10, .42, 1.0)
def crate():
    """An ammunition box of planks: battens, rope handles, a stencil."""
    d = Draw(-.55, .42, 1.10, .42, 661)
    g = nd.gaussian_filter1d(d.fine, .06 * K, axis=1)
    d.col = d.col * (.8 + 1.0 * (g - g.mean()) / g.std() * .16 + .1)[..., None]
    for y in (.14, .28):
        d.seam([(-.55, y), (.55, y)], .007, 0)
    for x in (-.42, .42):
        slab(d, x - .045, 0, x + .045, .42, .014, 0, .004)
        bolts(d, [(x, y) for y in (.06, .21, .36)], .009)
    d.put(chips(d, write(d, '5.56 · 1200', 0, .27, .062), None, .74), '#a59c80', .1)
    d.put(chips(d, write(d, '88-341', 0, .12, .055), None, .74), '#a59c80', .1)
    d.put(step(.62, .74, d.mid * .5 + d.fine * .5) * .6, '#5d4a34')
    d.dust(.3 * step(.5, .8, d.run) + .15, '#5b5140')
    return d


@army('jerry', .38, .48, 1.0)
def jerry():
    d = Draw(-.19, .48, .38, .48, 662)
    for q in ([(-.13, .06), (.13, .38)], [(.13, .06), (-.13, .38)]):
        d.height = d.height + .012 * nd.gaussian_filter(d.line(q, .03), 4)
    d.seam([(-.15, .03), (.15, .03), (.15, .42), (-.15, .42), (-.15, .03)], .008, .6)
    d.rust(.55)
    d.dust(.25, '#5b5140')
    return d


@army('gen_side', 1.90, 1.05, .9)
def gen_side():
    """A generator's hood: a door, louvres, its panel of dead dials."""
    d = Draw(-.95, 1.05, 1.90, 1.05, 663)
    slab(d, -.88, .14, -.10, .94, .010, .36)
    d.seam([(-.88, .14), (-.10, .14), (-.10, .94), (-.88, .94), (-.88, .14)], .012, .7)
    grille(d, -.78, .30, -.22, .78, 8)
    slab(d, .06, .46, .86, .94, .012, .40)
    d.put(d.rect(.12, .52, .80, .88, .01), '#1c1c1a', .14, .006)
    for x in (.24, .42, .60):
        d.put(d.disc(x, .76, .062), '#8b887c', CHROME, .01)
        d.put(d.disc(x, .76, .050), '#26251f', GLASS, .002)
        d.put(d.line([(x, .76), (x + .025, .79)], .008), '#a59f8c')
    for x in (.20, .32, .44, .56, .68):
        d.put(d.disc(x, .60, .020), ('#6e1d18', '#43413a', '#43413a', '#a5672c', '#43413a')[round((x - .20) / .12)], .5, .01)
    y = d.poly([(.32, .16), (.60, .16), (.46, .40)], .01)
    d.put(chips(d, y, None, .70), '#9a8238', .2)
    d.put(y * d.line([(.47, .36), (.44, .27), (.485, .27), (.455, .19)], .016), '#141210')
    d.put(step(.10, .07, d.Y), '#201f1b', .12)
    return weathered(d, .5, .5)


@army('gen_end', .90, 1.05, .9)
def gen_end():
    d = Draw(-.45, 1.05, .90, 1.05, 664)
    grille(d, -.34, .26, .34, .90, 9)
    d.put(step(.10, .07, d.Y), '#201f1b', .12)
    return weathered(d, .5, .5)


@army('flood', .64, .44, 1.0)
def flood():
    """A floodlight's face, off."""
    d = bare(Draw(-.32, .22, .64, .44, 665), '#1d1d1b', .12)
    m = d.rect(-.27, -.17, .27, .17, .03)
    rib = .5 + .5 * np.sin(d.X * 150)
    d.put(m, mix(lin('#4c4b45'), lin('#8f8c80'), rib * .5 + d.mid * .5), .88, -.006)
    d.put(m * step(.45, .85, d.mid) * .5, '#4b4538', .12)
    return d


@army('flood_lit', .64, .44, 1.0)
def flood_lit():
    d = Draw(-.32, .22, .64, .44, 666)
    q = np.exp(-(d.X / .24) ** 2 - (d.Y / .16) ** 2)
    d.col = (.22 + .34 * q)[..., None] * (1 + .10 * np.sin(d.X * 150))[..., None] * np.ones(3)
    return d


@army('toilet_door', 1.10, 2.10, .8)
def toilet_door():
    d = Draw(-.55, 2.10, 1.10, 2.10, 667)
    d.height = d.height + .02 * step(.42, .40, np.abs(d.X)) * step(.16, .18, d.Y) * step(1.98, 1.96, d.Y)
    d.seam([(-.46, .10), (.46, .10), (.46, 2.0), (-.46, 2.0), (-.46, .10)], .016, 0)
    grille(d, -.30, 1.74, .30, 1.90, 4)
    d.put(d.rect(.30, .98, .40, 1.12, .01), '#24231f', .14, .02)
    d.put(d.disc(.35, 1.17, .024), '#6e2a1f', .3)
    d.put(chips(d, write(d, 'WC', 0, 1.42, .17), None, .74), '#a09b8c', .1)
    d.put(step(.60, .74, d.run) * .5, '#4b4334')
    d.dust(.6 * step(.5, .05, d.Y) + .12, '#5b5140')
    return d


@army('toilet_side', 1.10, 2.10, .8)
def toilet_side():
    d = Draw(-.55, 2.10, 1.10, 2.10, 668)
    for x in np.arange(-.42, .45, .14):
        d.height = d.height + .016 * np.exp(-((d.X - x) / .03) ** 2) * step(.2, .24, d.Y) * step(1.7, 1.66, d.Y)
    grille(d, -.34, 1.80, .34, 1.96, 4)
    d.put(step(.56, .74, d.run) * .5, '#4b4334')
    d.dust(.7 * step(.5, .05, d.Y) + .12, '#5b5140')
    return d


@army('case_1', .76, .52, 1.0)
def case_1():
    """A suitcase from a better day: straps, brass corners."""
    d = Draw(-.38, .26, .76, .52, 671)
    d.col = d.col * (.9 + .5 * (d.fine - .5))[..., None]
    for x in (-.20, .20):
        d.put(d.rect(x - .024, -.3, x + .024, .3), '#2e2118', .16, .008)
        d.put(d.rect(x - .034, .05, x + .034, .11, .01), '#77694a', .84, .012)
    for x in (-.36, .36):
        for y in (-.24, .24):
            d.put(d.disc(x, y, .06), '#6b5d40', .82, .008)
    d.put(step(.60, .72, d.mid) * .5, '#33291f')
    d.dust(.3, '#5f5644')
    return d


@army('case_2', .76, .52, 1.0)
def case_2():
    """A hard-shell trolley."""
    d = Draw(-.38, .26, .76, .52, 672)
    for x in np.arange(-.30, .31, .10):
        d.height = d.height + .014 * np.exp(-((d.X - x) / .018) ** 2) * step(.22, .20, np.abs(d.Y))
    d.seam([(-.38, 0), (.38, 0)], .006, 0)
    d.put(d.rect(-.05, .09, .05, .13, .01), '#8d897c', .84, .008)
    d.put(step(.66, .72, d.fine) * .5, '#8c877a')
    d.dust(.3 + .3 * step(.5, .8, d.mid), '#5f5644')
    return d


@army('radio', .46, .30, 1.0)
def radio():
    d = Draw(-.23, .15, .46, .30, 673)
    d.put(d.rect(-.21, -.13, -.02, .13, .01), '#191917', .14, .004)
    for y in np.arange(-.10, .11, .026):
        d.put(d.rect(-.19, y - .005, -.04, y + .005), '#050505', MATT, -.004)
    d.put(d.rect(.02, .03, .20, .11, .006), '#20241f', GLASS, .002)
    for x in (.05, .11, .17):
        d.put(d.disc(x, -.06, .024), '#3a3933', .3, .012)
    d.dust(.2, '#5f5644')
    return d


@army('map', .90, .62, 1.0)
def map_():
    """A street plan pinned to the table: the ring drawn round this place, roads crossed out."""
    d = bare(Draw(-.45, .31, .90, .62, 674), '#8f8873', .06, .2)
    r = np.random.default_rng(4)
    for x in (-.36, -.22, -.05, .10, .25, .38):
        d.put(d.line([(x, -.3), (x + r.uniform(-.03, .03), .3)], .012) * .8, '#5f5a4c')
    for y in (-.22, -.08, .07, .20):
        d.put(d.line([(-.45, y), (.45, y + r.uniform(-.03, .03))], .012) * .8, '#5f5a4c')
    q = np.hypot(d.X - .02, d.Y - .02)
    d.put(step(.010, .004, np.abs(q - .13)), '#6e2418')
    for x, y in ((-.28, .13), (.31, -.14), (-.13, -.15), (.24, .20)):
        for a in ((-1, -1, 1, 1), (-1, 1, 1, -1)):
            d.put(d.line([(x + a[0] * .03, y + a[1] * .03), (x + a[2] * .03, y + a[3] * .03)], .009), '#6e2418')
    for x in (-.15, .15):
        d.seam([(x, -.31), (x, .31)], .004, 0)
    d.dust(.18 * step(.4, .8, d.mid), '#5f5644')
    return d


# boards with words -------------------------------------------------------------------
def board(seed, back='#8f8a7b', rim='#2a2823'):
    d = bare(Draw(-.65, .425, 1.30, .85, seed), back, .12, .22)
    d.put(1 - d.rect(-.62, -.395, .62, .395, .02), rim, .14)
    return d


def aged(d):
    d.worn = np.maximum(d.worn, .5)
    m = step(.70, .735, d.fine * .45 + d.mid * .55)
    d.put(m, mix(lin('#3b2418'), lin('#6f452c'), d.fine), .05, -.002)
    d.put(step(.5, .82, d.run) * .5, '#4b4231')
    for x in (-.56, .56):
        for y in (-.34, .34):
            d.put(d.disc(x, y, .018), '#4a4640', .4, .006)
    d.dust(.18, '#57503f')
    return d


def fit(d, text, y, h, tone, wide=1.10):
    """Letters `h` tall, or as tall as the line leaves room for. Small ones keep more of their paint."""
    h = min(h, h * wide * K / ImageFont.truetype(FONT, int(h * K * 1.35)).getlength(text))
    d.put(chips(d, write(d, text, 0, y, h), None, .74 if h > .1 else .84), tone, .12)


SAY = {
    'tr': dict(stop=('DUR', 'ASKERİ KONTROL', 'MOTORU KAPAT · KİMLİK GÖSTER'), evac=('TAHLİYE BÖLGESİ', 'SIRAYA GİRİN', 'KİŞİ BAŞI TEK ÇANTA'),
               triage=('SAĞLIK KONTROLÜ', 'ISIRIK VARSA BİLDİR',), closed=('YOL KAPALI', 'KARANTİNA HATTI', 'YAKLAŞMA · ATEŞ AÇILIR')),
    'en': dict(stop=('STOP', 'MILITARY CHECKPOINT', 'ENGINE OFF · SHOW ID'), evac=('EVACUATION ZONE', 'WAIT IN LINE', 'ONE BAG PER PERSON'),
               triage=('MEDICAL CHECK', 'REPORT ANY BITE'), closed=('ROAD CLOSED', 'QUARANTINE LINE', 'KEEP OUT · WE WILL FIRE')),
}


@army('sign_stop', 1.30, .85, 1.0, words=True)
def sign_stop():
    a, b, c = SAY[LANG[0]]['stop']
    d = board(681, '#9a9484')
    d.put(d.rect(-.62, -.02, .62, .395, .0), '#6b2c20', .14)
    fit(d, a, .19, .27, '#b5af9f')
    fit(d, b, -.13, .115, '#1d1b17')
    fit(d, c, -.30, .070, '#1d1b17')
    return aged(d)


@army('sign_evac', 1.30, .85, 1.0, words=True)
def sign_evac():
    a, b, c = SAY[LANG[0]]['evac']
    d = board(682, '#3d4a4c')
    fit(d, a, .25, .14, '#b5af9f')
    d.put(chips(d, np.maximum(d.rect(-.30, -.035, .12, .055), d.poly([(.10, -.115), (.10, .135), (.32, .01)])), None, .74), '#a99a5c', .12)
    fit(d, b, -.19, .095, '#b5af9f')
    fit(d, c, -.32, .070, '#b5af9f')
    return aged(d)


@army('sign_triage', 1.30, .85, 1.0, words=True)
def sign_triage():
    a, b = SAY[LANG[0]]['triage']
    d = board(683, '#9a9484')
    fit(d, a, .24, .14, '#24333a')
    for y, tone in ((.08, '#5a6a4a'), (-.02, '#a08a3c'), (-.12, '#74372a')):               # where to send whom
        d.put(chips(d, d.rect(-.42, y - .036, .42, y + .036, .006), None, .72), tone, .14)
    fit(d, b, -.28, .085, '#74372a')
    return aged(d)


@army('sign_closed', 1.30, .85, 1.0, words=True)
def sign_closed():
    a, b, c = SAY[LANG[0]]['closed']
    d = board(684, '#a08a3c')
    k = np.floor((d.X + d.Y + 9) / .13).astype(int) % 2
    d.put(np.maximum(d.rect(-.62, .29, .62, .395), d.rect(-.62, -.395, .62, -.29)) * (k == 0), '#1d1b17', .14)
    fit(d, a, .15, .17, '#1d1b17')
    fit(d, b, -.04, .10, '#1d1b17')
    fit(d, c, -.19, .075, '#5b2016')
    return aged(d)
