"""Street furniture and what lies about: their views on the page of things (things.py paints them, props.py builds the shapes).

Round things show half their way round, from the front (left of the view) to the back; the other half is its mirror image, so
nothing jumps where the two meet."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd

from tex import lin, mix, step
from things import CHROME, GLASS, MATT, Draw, K, view

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def bare(d, tone, gloss=.08, vary=.5):
    """Nothing painted: a plain stuff of this colour."""
    c = lin(tone) * (1 + vary * (.6 * (d.mid - .5) + .4 * (d.big - .5) + .3 * (d.fine - .5)))[..., None]
    d.col, d.share[:], d.gloss[:] = c, 0, gloss
    return d


def chips(d, m, tone, cut=.62, soft=.03):
    """Coat `m` comes off in flakes; what is left of it."""
    return m * (1 - step(cut, cut + soft, d.mid * .45 + d.fine * .40 + d.big * .25))


def write(d, text, x, y, h, m=1.0):
    """Coverage of a line of text, its middle at (x, y), letters h tall."""
    im = Image.new('L', (d.nx, d.ny))
    f = ImageFont.truetype(FONT, int(h * K * 1.35))
    ImageDraw.Draw(im).text(((x - d.left) * K, (d.up - y) * K), text, font=f, fill=255, anchor='mm')
    return np.asarray(im, np.float32) / 255 * m


# in the road ------------------------------------------------------------------
@view('barrier', 2.04, .92)
def barrier():
    d = bare(Draw(-1.02, .92, 2.04, .92, 101), '#77746c', .05, .7)
    # old warning bands: every other slanted field, white and a red gone brown
    k = np.floor((d.X + d.Y * .55 + 5) / .34).astype(int) % 2
    band = step(.36, .375, d.Y) * step(.73, .715, d.Y)
    d.put(chips(d, band * (k == 0), None, .60), '#a9a497', .10, .001)
    d.put(chips(d, band * (k == 1), None, .57), '#74402c', .10, .001)
    # air holes of the casting, broken edges, a patch
    r = np.random.default_rng(5)
    for _ in range(46):
        d.put(d.disc(r.uniform(-1, 1), r.uniform(.08, .88), r.uniform(.003, .009)), '#3b3833', MATT, -.004)
    chip = step(.60, .66, d.fine * .4 + d.mid * .6 + .30 * step(.10, .0, np.minimum(d.Y - .06, .84 - d.Y)) + .22 * step(.06, 0, 1.0 - np.abs(d.X)))
    d.put(chip, '#8d877a', MATT, -.012)
    d.put(step(.70, .78, d.run) * step(.86, .55, d.Y) * .55, '#3c3831')
    # scraped by tyres and bumpers
    for y, x0, x1 in ((.30, -.75, .15), (.34, -.6, .3), (.27, .2, .9), (.52, .35, .8)):
        d.put(nd.gaussian_filter(d.line([(x0, y), (x1, y + .02)], .02), 3) * step(.35, .6, d.fine) * .75, '#1d1c1b')
    for x in (-.55, .55):                                    # where the forks go
        d.put(d.rect(x - .16, -.01, x + .16, .075, .01), '#0a0908', MATT, -.02)
        d.put(step(.05, .0, np.abs(d.X - x)) * step(.86, .3, d.Y) * step(.35, .7, d.run) * .6, '#6b4128')
    d.dust(.75 * step(.32, .04, d.Y + (d.mid - .5) * .2) + .12, '#4f473a')
    return d


@view('cone', .48, .72)
def cone():
    d = bare(Draw(0, .72, .48, .72, 111), '#9a4c28', .16, .35)
    d.put(step(.30, .7, d.big * .6 + d.mid * .4) * .35, '#a7704e')     # bleached
    for y0, y1 in ((.30, .42), (.50, .58)):
        d.put(chips(d, d.rect(-1, y0, 1, y1), None, .66), '#aca798', .30, .001)
    d.put(step(.64, .70, d.fine * .5 + d.mid * .5) * .8, '#3a332c')
    d.put(step(.55, .8, d.run) * .5, '#4a4137')
    d.dust(.65 * step(.26, .0, d.Y) + .16, '#4c4337')
    return d


@view('cone_foot', .42, .42)
def cone_foot():
    d = bare(Draw(-.21, .21, .42, .42, 112), '#2a2826', .12)
    d.dust(.30 + .5 * step(.4, .8, d.mid), '#5a5142', .7)
    return d


# on posts ---------------------------------------------------------------------
@view('signal', .32, .88)
def signal():
    """Three dead lamps in a black case."""
    d = bare(Draw(-.16, .44, .32, .88, 121), '#1a1b1c', .14, .4)
    for y in (.137, -.137):
        d.seam([(-.2, y), (.2, y)], .008, 0)
    for y, tone, lit in ((.27, '#3a1613', '#6a2a22'), (0, '#3d2f15', '#6e5527'), (-.27, '#12291f', '#26483a')):
        d.rubber(d.disc(0, y, .118), .004, '#0d0d0d')
        q = np.hypot(d.X, d.Y - y)
        m = d.disc(0, y, .100)
        grid = .5 + .25 * (np.sin(d.X * 330) + np.sin(d.Y * 330))
        d.put(m, mix(lin(tone), lin(lit), np.clip(.55 - q * 6 + (d.Y - y) * 3.5 + grid * .35, 0, 1)), .86, .010)
        d.put(m * np.clip(.25 + .8 * step(.4, .9, d.mid) + .4 * step(.05, -.10, d.Y - y), 0, .85), '#4a453a', .12)
    # one lens has been shot out
    m = d.poly([(-.05, .03), (.02, .075), (.07, .02), (.045, -.05), (-.02, -.07), (-.075, -.02)])
    d.put(m, '#050505', MATT, -.02)
    for a in np.linspace(.3, 6.0, 8):
        d.put(d.line([(np.cos(a) * .05, np.sin(a) * .05), (np.cos(a + .1) * .1, np.sin(a + .1) * .1)], .003), '#9a9a90', GLASS)
    d.dust(.18 + .3 * step(.5, .9, d.run), '#58503f')
    return d


@view('lens', .34, .70)
def lens():
    """The glass a street lamp shines through, seen from below."""
    d = bare(Draw(-.17, .35, .34, .70, 122), '#5b5a54', .82, .3)
    d.height = d.height + .003 * np.sin(d.X * 210) * np.sin(d.Y * 210)
    d.put((.5 + .5 * np.sin(d.X * 210) * np.sin(d.Y * 210)) * .5, '#a19f94')
    d.put(np.clip(.25 + step(.35, .9, d.mid), 0, .8) * step(.05, .20, np.abs(d.Y)), '#433d32', .12)
    return d


@view('lit', .34, .70)
def lit():
    """The same glass with the lamp on: all paint, so the game gives it the lamp's colour."""
    d = Draw(-.17, .35, .34, .70, 125)
    q = np.exp(-(d.X / .13) ** 2 - (d.Y / .26) ** 2)
    d.col = (.16 + .30 * q)[..., None] * (1 + .10 * np.sin(d.X * 210) * np.sin(d.Y * 210))[..., None] * np.ones(3)
    return d


@view('cabinet', .40, .56)
def cabinet():
    """The door of a switch box."""
    d = Draw(-.20, .28, .40, .56, 123)
    d.seam([(-.17, -.25), (.17, -.25), (.17, .25), (-.17, .25), (-.17, -.25)], .008, .8)
    d.rubber(d.rect(.09, -.03, .14, .05, .008), .008)
    y = d.poly([(-.085, .035), (.045, .035), (-.02, .15)], .004)
    d.put(chips(d, y, None, .70), '#a08a3c', .2)
    d.put(y * d.line([(-.018, .125), (-.032, .085), (-.008, .085), (-.022, .05)], .010), '#141210')
    d.rust(.62)
    d.dust(.3 * step(.5, .9, d.run) + .16, '#4d4538')
    return d


@view('flyers', .72, .34)
def flyers():
    """Three notices, each .24 wide, taped up long ago."""
    d = bare(Draw(0, .34, .72, .34, 124), '#8f887a', .06, .3)
    ink = '#2b2926'
    for i, head in enumerate(('?', '+', '!')):
        x = .12 + i * .24
        d.put(write(d, head, x, .255, .085) * .85, ('#5b2a24', '#5b2a24', ink)[i])
        if i == 0:                                            # someone's face
            d.put(d.rect(x - .055, .10, x + .055, .21) * .8, '#5c574d')
            d.put(d.disc(x, .165, .024) + step(.0, .002, .10 + .035 - d.Y) * d.rect(x - .045, .10, x + .045, .14, .02), '#35312b')
        for k in range(3 if i == 0 else 7):
            y = (.082 if i == 0 else .19) - k * .023
            d.put(d.rect(x - .085, y, x + (.085, .05, .07)[(k + i) % 3], y + .008) * step(.25, .5, d.fine) * .8, ink)
    d.put(step(.48, .8, d.run) * .55, '#5a4a35')
    d.put(step(.60, .75, d.mid) * .4, '#4b4030')
    return d


# benches, booths --------------------------------------------------------------
@view('planks', 1.86, .72)
def planks():
    """Five boards one above another, .144 each: weathered, split, some varnish left."""
    d = bare(Draw(-.93, .72, 1.86, .72, 131), '#6a5844', .08, .3)
    g = d.fine[:, :].copy()
    g = nd.gaussian_filter1d(g, .10 * K, axis=1, mode='wrap')
    g = np.clip(.5 + (g - g.mean()) / g.std() * .22, 0, 1)
    k = np.clip((d.Y / .144).astype(int), 0, 4)
    tone = np.array([lin(c) for c in ('#6d5b46', '#5d4c3a', '#75664f', '#55483a', '#695440')])[k]
    d.col = tone * (.62 + .76 * g)[..., None]
    d.height = d.height + .004 * g
    d.put(step(.66, .70, g) * .8, '#241c14', MATT, -.003)
    d.put(chips(d, np.ones_like(g), None, .42, .10) * .55, '#4a2f1e', .22)
    edge = np.minimum(d.Y % .144, .144 - d.Y % .144)
    d.put(step(.010, .002, edge) * .8, '#1b150f', MATT, -.006)
    for x in (-.74, .74):
        for y in np.arange(5) * .144 + .072:
            d.put(d.disc(x, y, .012), '#4d3322', .3, .002)
            d.put(step(.0, .05, .05 - np.abs(d.X - x - .01)) * step(0, .03, .03 - np.abs(d.Y - y)) * .4, '#3b2416')
    d.put(step(.62, .8, d.mid) * .45, '#53574a')                 # lichen
    d.dust(.18, '#5b5344')
    return d


def booth(seed, kind):
    d = Draw(-.86, 2.16, 1.72, 2.16, seed)
    for x in (-.84, .84):
        d.seam([(x, 0), (x, 2.2)], .012, .7)
    if kind != 'door':
        d.seam([(-.86, .86), (.86, .86)], .012, .8)
        for x in np.arange(-.70, .78, .14):                      # pressed panels
            d.height = d.height + .010 * np.exp(-((d.X - x) / .02) ** 2) * step(.80, .76, d.Y) * step(.08, .12, d.Y)
        d.rubber(d.rect(-.80, .93, .80, 2.02, .02), .010, '#2b2b2a')
    for x0, x1 in ((-.75, -.03), (.03, .75)) if kind != 'door' else ((-.75, -.05),):
        if kind == 'broken' and x0 > 0:
            d.put(d.rect(x0, .98, x1, 1.97), '#050505', MATT, -.02)
            r = np.random.default_rng(3)
            for side in range(4):                                # what is left in the frame
                for t in np.arange(0, 1, .16):
                    n, w = r.uniform(.02, .10) if r.random() < .6 else r.uniform(.12, .34), r.uniform(.05, .10)
                    (px, py), (qx, qy), (ix, iy) = (((x0 + t * .72, .98), (x0 + t * .72 + w * 1.6, .98), (x0 + t * .72 + w, .98 + n)), ((x0 + t * .72, 1.97), (x0 + t * .72 + w * 1.6, 1.97), (x0 + t * .72 + w, 1.97 - n * .6)),
                                                   ((x0, .98 + t), (x0, .98 + t + w * 1.6), (x0 + n * .7, .98 + t + w)), ((x1, .98 + t), (x1, .98 + t + w * 1.6), (x1 - n * .7, .98 + t + w)))[side]
                    d.put(d.poly([(px, py), (qx, qy), (ix, iy)]), mix(lin('#1c2221'), lin('#3a413d'), d.mid), GLASS, .004)
            continue
        d.pane([(x0, .98), (x1, .98), (x1, 1.97), (x0, 1.97)], .02, .012)
    if kind == 'door':
        d.seam([(.02, .02), (.02, 2.06), (.78, 2.06), (.78, .02)], .014, .9)
        d.pane([(.12, 1.10), (.68, 1.10), (.68, 1.92), (.12, 1.92)], .03, .02)
        d.rubber(d.rect(.07, .92, .19, .97, .01), .014)
        for y in (.30, .60):
            d.height = d.height + .008 * np.exp(-((d.Y - y) / .02) ** 2) * d.rect(.10, 0, .70, 1)
        d.rubber(d.rect(-.80, .93, -.0, 1.0, .01), .006, '#2b2b2a')
    if kind == 'window':
        d.put(chips(d, d.rect(-.62, .36, -.10, .62, .01), None, .72), '#8f8a7c', .1)
        for k, w in enumerate((.42, .30, .38)):
            d.put(d.rect(-.57, .55 - k * .07, -.57 + w, .575 - k * .07) * step(.3, .5, d.fine) * .8, '#33302a')
    d.rust(.60)
    d.dust(.75 * step(.55, .05, d.Y + (d.mid - .5) * .4) + .35 * step(.5, .9, d.run) + .14, '#51493c')
    return d


view('booth_window', 1.72, 2.16, .72)(lambda: booth(141, 'window'))
view('booth_broken', 1.72, 2.16, .72)(lambda: booth(142, 'broken'))
view('booth_door', 1.72, 2.16, .72)(lambda: booth(143, 'door'))


@view('booth_sign', 1.24, .34)
def booth_sign():
    d = bare(Draw(-.62, .17, 1.24, .34, 144), '#2f4152', .25, .3)
    d.put(d.rect(-.60, -.15, .60, .15, .01) - d.rect(-.58, -.13, .58, .13, .01), '#a5a295', .2)
    d.put(chips(d, d.rect(-.54, -.11, -.32, .11, .02), None, .75), '#b0ac9e', .2)
    d.put(chips(d, write(d, 'P', -.43, 0, .15), None, .8), '#263442', .2)
    d.put(chips(d, write(d, '0 – 24', .14, 0, .13), None, .70), '#b0ac9e', .2)
    d.put(step(.60, .66, d.fine * .4 + d.mid * .6), '#6a4129', MATT)
    d.dust(.2 + .4 * step(.5, .9, d.run), '#51493c')
    return d


@view('hydrant', .36, .80)
def hydrant():
    d = Draw(0, .80, .36, .80, 151)
    d.rust(.80, .25 * step(.6, .8, d.big) + .5 * step(.10, .0, d.Y))
    d.put(step(.68, .72, d.fine * .5 + d.mid * .5) * .7, '#33251d', MATT)
    d.dust(.6 * step(.20, .0, d.Y) + .22 * step(.5, .9, d.run) + .08, '#4d4538')
    return d


# junk -------------------------------------------------------------------------
@view('dump_side', 1.80, 1.02)
def dump_side():
    d = Draw(-.90, 1.10, 1.80, 1.02, 161)
    for x in np.arange(-.60, .61, .30):
        d.height = d.height + .020 * np.exp(-((d.X - x) / .035) ** 2) * step(.98, .94, d.Y) * step(.16, .20, d.Y)
        d.worn = np.maximum(d.worn, .35 * np.exp(-((d.X - x) / .03) ** 2))
    d.rubber(d.rect(-.92, .98, .92, 1.06), .010, '#25292a')
    d.seam([(-.9, .97), (.9, .97)], .012, .8)
    d.put(chips(d, write(d, '1100 L', .45, .30, .07), None, .7), '#9a968a', .15)
    # somebody's hand with a spray can
    for q in ([(-.55, .45), (-.45, .72), (-.34, .45), (-.26, .74)], [(-.18, .70), (-.18, .46), (.0, .44), (.0, .72), (-.18, .70)], [(.12, .46), (.10, .74), (.26, .60), (.12, .58), (.30, .42)]):
        d.put(nd.gaussian_filter(d.line(q, .030), 2.5) * .85, '#8c8a80')
    d.put(step(.62, .85, d.run) * step(1.0, .5, d.Y) * .7, '#1d1915', .30)     # what ran out of it
    d.rust(.66, .5 * step(.30, .10, d.Y))
    d.dust(.6 * step(.35, .10, d.Y) + .16, '#4d4538')
    return d


@view('dump_end', 1.10, 1.02, .8)
def dump_end():
    d = Draw(-.55, 1.10, 1.10, 1.02, 162)
    d.rubber(d.rect(-.6, .98, .6, 1.06), .010, '#25292a')
    d.seam([(-.6, .97), (.6, .97)], .012, .8)
    for y in (.40, .70):
        d.height = d.height + .016 * np.exp(-((d.Y - y) / .03) ** 2)
    d.rust(.66, .5 * step(.30, .10, d.Y))
    d.dust(.6 * step(.35, .10, d.Y) + .18, '#4d4538')
    return d


@view('dump_lid', 1.80, 1.10, .8)
def dump_lid():
    d = bare(Draw(-.90, .55, 1.80, 1.10, 163), '#23272a', .18, .4)
    d.seam([(0, -.6), (0, .6)], .016, 0)
    for q in (-1, 1):
        for x in (.22, .45, .68):
            d.height = d.height + .012 * np.exp(-((d.X - q * x) / .03) ** 2) * step(.46, .42, np.abs(d.Y))
        d.rubber(d.rect(min(q * .30, q * .60), -.53, max(q * .30, q * .60), -.48, .01), .016, '#15181a')
    d.dust(.22 + .55 * step(.35, .9, d.big * .5 + d.mid * .5), '#5d5548', .75)
    d.leaves(26, lambda r: (r.uniform(-.85, .85), r.uniform(-.5, .5)), 7)
    return d


@view('barrel', .96, .90)
def barrel():
    d = Draw(0, .90, .96, .90, 171)
    for y in (.02, .30, .60, .88):
        d.height = d.height + .012 * np.exp(-((d.Y - y) / .014) ** 2)
        d.worn = np.maximum(d.worn, .5 * np.exp(-((d.Y - y) / .03) ** 2))
    d.rust(.95, .55 * step(.55, .8, d.big))
    hot = step(.42, .86, d.Y + (d.mid - .5) * .35)
    d.put(hot, mix(lin('#2a1d17'), lin('#6b4330'), step(.35, .8, d.mid)), .05)
    d.put(hot * step(.45, .75, d.big * .6 + d.run * .4) * .8, '#12100e', .04)
    for x, y in ((.12, .16), (.34, .16), (.60, .16), (.84, .16), (.22, .45), (.48, .45), (.72, .45)):     # air for the fire
        d.put(d.disc(x, y, .030), '#0a0503', MATT, -.02)
        d.put(np.exp(-np.clip(np.hypot(d.X - x, d.Y - y) - .03, 0, None) / .03) * .7 * (1 - d.disc(x, y, .03)), '#171210')
    d.dust(.4 * step(.15, .0, d.Y) + .08, '#4d4538')
    return d


@view('bag', .96, .96)
def bag():
    """Black plastic, crumpled: the folds are what one sees of it."""
    d = bare(Draw(-.48, .48, .96, .96, 172), '#131415', .84, .3)
    r = np.random.default_rng(9)
    h = np.zeros_like(d.X)
    for _ in range(170):
        x, y, a, w, n = r.uniform(-.5, .5), r.uniform(-.5, .5), r.uniform(0, np.pi), r.uniform(.008, .022), r.uniform(.05, .22)
        if r.random() < .6:
            a = np.arctan2(y, x) + r.normal(0, .35)              # most run towards the knot
        u, v = (d.X - x) * np.cos(a) + (d.Y - y) * np.sin(a), -(d.X - x) * np.sin(a) + (d.Y - y) * np.cos(a)
        h += r.choice((-1, 1)) * np.exp(-(v / w) ** 2 - (u / n) ** 2)
    d.height = d.height + .0055 * h
    d.put(np.clip(h * .5, 0, 1) * .5, '#34373a')
    d.dust(.10 + .45 * step(.5, .9, d.big * .5 + d.mid * .5), '#4d473b', .6)
    return d


@view('papers', 1.26, .52)
def papers():
    """Two sheets of newspaper (.42 each) and a flattened box."""
    d = bare(Draw(0, .52, 1.26, .52, 173), '#8e8878', .06, .3)
    for i in range(2):
        x0 = .42 * i
        d.put(d.rect(x0 + .03, .42, x0 + .39 - .1 * i, .47) * step(.25, .4, d.fine), '#2a2824')
        d.put(d.rect(x0 + .03 + .2 * i, .24, x0 + .20 + .19 * i, .40) * (.55 + .4 * d.mid), '#4c4942')
        for c in range(3):
            for k in range(20):
                y = .40 - k * .019
                a = x0 + .03 + c * .123
                if (y > .235 and (c < 1.4) == (i == 0)) or y < .03:
                    continue
                d.put(d.rect(a, y, a + (.112 if k % 6 else .06), y + .008) * step(.2, .5, d.fine) * .55, '#3a3731')
    d.put(d.rect(.84, 0, 1.3, .6), mix(lin('#6d5438'), lin('#836848'), d.mid), .06)
    d.put(d.rect(.84, .255, 1.3, .268) * .7, '#3f2f1e', MATT, -.002)
    d.put(d.rect(.84, .235, 1.3, .29) * step(.45, .5, d.mid) * .5, '#8c7c5e', .3)
    d.put(np.clip(step(.45, .8, d.run) * .5 + step(.55, .8, d.mid) * .4, 0, .7), '#4d3f2d')
    d.height = d.height + .010 * (d.mid - .5)
    return d


@view('pool', 1.15, 1.15)
def pool():
    """Rain that has stood in a fountain for months: dark, a dull sky in it, a skin of dust and algae in places."""
    d = bare(Draw(0, 1.15, 1.15, 1.15, 181), '#1b1f1a', .92, .10)
    d.put(step(.30, .80, d.big) * .6, '#2c2f28', .92)
    d.put(step(.56, .74, d.mid * .6 + d.big * .4) * .75, '#454430', .78)
    d.put(step(.70, .84, d.fine * .4 + d.mid * .6) * .5, '#676049', .78)
    d.height[:] = .0010 * d.mid
    return d
