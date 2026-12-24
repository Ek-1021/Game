"""The vehicles' page (vehicles_col/_nrm.png + vehicles.json): each body painted flat from its side, top, front and rear.
python vehicles.py [views…]

Bodies are described once, here, and used twice: the pictures place their windows, doors and lamps by the same lines that
props.py builds the shape from. Game space: x across, y up, z forward, metres. In the detail picture blue is gloss, and about
.45 means paint, which takes the car's colour in the game; rust, dirt, rubber and glass keep their own."""
import json
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

from tex import P, WORK, lin, mix, srgb, step

PPM, SS, PAGE, GAP = 84, 4, 1024, 8
K = PPM * SS
PAINT, GLASS, MATT, CHROME = .45, .96, .06, .84
# Pictures show a car of this grey (linear). The game multiplies the paint by the car's colour over it (material.ts, PAINT_GREY),
# so where paint meets rust or rubber the two are alike in brightness and no pale line appears between them.
USUAL = np.array([.125, .125, .125])


def curve(*p):
    """A line through (z, value) points, given from the nose to the tail."""
    a = np.array(sorted(p), float)
    return lambda z: float(np.interp(z, a[:, 0], a[:, 1]))


class Body:
    """Lines of a car along its length. `arches`: (centre z, radius); `glass`: side windows as (z, y) outlines."""
    axle_y = .31
    half_w, tall = .92, 1.47              # what its views show: this far to each side, this high

    def __init__(s, **k):
        s.__dict__.update(k)

    def arch(s, z):
        """Height of the body's lower edge."""
        y = s.sill
        for c, r in s.arches:
            if abs(z - c) < r:
                y = max(y, s.axle_y + (r * r - (z - c) ** 2) ** .5)
        return y


NOSE = dict(half=[(2.16, .80), (2.08, .815), (1.9, .84), (1.5, .86), (.9, .87)],
            belt=[(2.16, .735), (2.08, .75), (1.9, .78), (1.5, .815), (1.0, .855), (.3, .885)],
            top=[(2.16, .765), (2.08, .785), (1.95, .825), (1.5, .878), (1.0, .925), (.36, 1.375), (.1, 1.41)])

SEDAN = Body(
    name='sedan', z=(-2.16, 2.16), sill=.22, arches=((1.30, .385), (-1.32, .385)), roof=(.36, -.80), cowl=1.0, deck=-1.46,
    half=curve(*NOSE['half'], (-1.0, .87), (-1.7, .86), (-2.0, .84), (-2.16, .805)),
    belt=curve(*NOSE['belt'], (-.7, .905), (-1.5, .925), (-2.0, .905), (-2.16, .85)),
    top=curve(*NOSE['top'], (-.35, 1.415), (-.80, 1.375), (-1.46, .965), (-1.7, .955), (-2.04, .93), (-2.16, .88)),
    glass=([(.80, .935), (.375, 1.285), (-.235, 1.305), (-.235, .945)],
           [(-.315, .945), (-.315, 1.305), (-.76, 1.275), (-1.04, 1.06), (-1.04, .955)],
           [(-1.09, .957), (-1.09, 1.035), (-1.19, .96)]),
    doors=([(.86, .90), (.86, .50), (.79, .30), (-.24, .28), (-.275, .60), (-.275, 1.34)],
           [(-.275, .30), (-.90, .28), (-.955, .50), (-1.06, .78), (-1.065, .95), (-.80, 1.30)]),
    handles=(-.13, -.90), tank=(-1.60, .74))

HATCH = Body(
    name='hatch', z=(-1.96, 2.16), sill=.22, arches=((1.30, .385), (-1.20, .385)), roof=(.36, -1.40), cowl=1.0, deck=-1.80,
    half=curve(*NOSE['half'], (-1.0, .87), (-1.6, .86), (-1.85, .835), (-1.96, .81)),
    belt=curve(*NOSE['belt'], (-.7, .905), (-1.5, .925), (-1.96, .90)),
    top=curve(*NOSE['top'], (-.45, 1.435), (-1.40, 1.40), (-1.80, .99), (-1.90, .972), (-1.96, .962)),
    glass=([(.80, .935), (.375, 1.29), (-.385, 1.325), (-.385, .95)],
           [(-.465, .95), (-.465, 1.325), (-1.13, 1.305), (-1.22, .965)],
           [(-1.30, .97), (-1.22, 1.29), (-1.42, 1.26), (-1.62, .985)]),
    doors=([(.86, .90), (.86, .50), (.79, .30), (-.39, .28), (-.425, .60), (-.425, 1.355)],),
    handles=(-.28,), tank=(-1.52, .76))


VAN = Body(
    name='van', z=(-2.41, 2.41), sill=.27, arches=((1.55, .42), (-1.55, .42)), axle_y=.34, half_w=1.0, tall=2.12,
    roof=(1.16, -2.33), cowl=1.86, deck=-2.41,
    half=curve((2.41, .875), (2.30, .905), (2.0, .935), (1.5, .95), (-2.2, .95), (-2.41, .925)),
    belt=curve((2.41, .97), (2.30, 1.0), (1.86, 1.10), (1.2, 1.15), (-2.41, 1.15)),
    top=curve((2.41, 1.02), (2.30, 1.06), (1.86, 1.175), (1.16, 1.98), (.9, 2.03), (.3, 2.055), (-2.0, 2.055), (-2.33, 2.03), (-2.41, 1.97)))


# the picture -----------------------------------------------------------------
class Draw:
    """One view in metres: `left`, `top` are the coordinates of its upper left corner; x runs right, y up."""

    def __init__(s, left, top, w, h, seed):
        s.left, s.up, s.w, s.h = left, top, w, h
        s.px = round(w * PPM), round(h * PPM)
        s.nx, s.ny = s.px[0] * SS, s.px[1] * SS
        p = P(2048, 2048 / K, seed)
        cut = lambda a: a[:s.ny, :s.nx]
        s.big, s.mid, s.fine = cut(p.fbm(1.4)), cut(p.fbm(.40, 2.0)), cut(p.fbm(.09, 1.7))
        run = p.fbm(.10, 1.6)
        run = nd.gaussian_filter1d(run, .16 * K, axis=0, mode='wrap')
        s.run = cut(np.clip(.5 + (run - run.mean()) / run.std() * .19, 0, 1))
        s.Y, s.X = np.mgrid[0:s.ny, 0:s.nx] / K
        s.X, s.Y = s.X + left, top - s.Y
        s.col = USUAL * (.86 + .22 * (s.big - .5) + .10 * (s.fine - .5))[..., None]
        s.share = np.ones((s.ny, s.nx))          # how much of what shows is paint
        s.gloss = np.full((s.ny, s.nx), MATT)    # of what is not
        s.height = np.zeros((s.ny, s.nx))
        s.worn = np.zeros((s.ny, s.nx))          # where rust likes to start

    def at(s, pts):
        return [((x - s.left) * K, (s.up - y) * K) for x, y in pts]

    def poly(s, pts, r=0.0, grow=0.0):
        """Filled outline as 0..1, corners rounded by about r, grown by `grow` metres."""
        im = Image.new('L', (s.nx, s.ny))
        ImageDraw.Draw(im).polygon(s.at(pts), fill=255)
        a = np.asarray(im, np.float32) / 255
        if r:
            a = step(.42, .58, nd.gaussian_filter(a, r * K * .6))
        if grow:
            d = nd.distance_transform_edt(a < .5) if grow > 0 else -nd.distance_transform_edt(a >= .5)
            a = np.clip(grow * K - d + .5, 0, 1)
        return a

    def rect(s, x0, y0, x1, y1, r=0.0, grow=0.0):
        return s.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], r, grow)

    def line(s, pts, w):
        im = Image.new('L', (s.nx, s.ny))
        ImageDraw.Draw(im).line(s.at(pts), fill=255, width=max(1, round(w * K)), joint='curve')
        return np.asarray(im, np.float32) / 255

    def disc(s, x, y, r):
        return np.clip((r - np.hypot(s.X - x, s.Y - y)) * K + .5, 0, 1)

    def put(s, m, colour, gloss=None, raised=0.0):
        s.col = mix(s.col, lin(colour) if isinstance(colour, str) else colour, m)
        if gloss is not None:
            m = np.clip(m, 0, 1)
            bare = (1 - s.share) * (1 - m)
            s.gloss = (s.gloss * bare + gloss * m) / np.maximum(bare + m, 1e-6)
            s.share = s.share * (1 - m)
        s.height = s.height + raised * m

    # what cars are made of
    def seam(s, pts, w=.009, worn=.5):
        m = s.line(pts, w)
        s.put(m * .92, '#0b0a09', MATT, -.005)
        s.worn = np.maximum(s.worn, worn * np.exp(-nd.distance_transform_edt(m < .5) / K / .03))

    def rubber(s, m, raised=.006, tone='#1b1b1b'):
        s.put(m, mix(lin(tone), lin('#3b3935'), step(.45, .8, s.mid) * .6), .14, raised)

    def pane(s, pts, r=.03, seal=.016, wipers=(), heat=False, chrome=False):
        """A window: seal, dusty glass that mirrors a dull sky, cleaner where the wipers went."""
        s.rubber(s.poly(pts, r, seal), .003, '#8d8d8a' if chrome else '#121212')
        m = s.poly(pts, r)
        ys = [y for _, y in pts]
        up = np.clip((s.Y - min(ys)) / (max(ys) - min(ys)), 0, 1)
        c = mix(lin('#090b0d'), lin('#1f272c'), np.clip(up * .8 + (s.big - .5) * .8, 0, 1))
        edge = np.exp(-nd.distance_transform_edt(m > .5) / K / .045)
        dust = np.clip(.14 + .45 * step(.35, .95, s.mid * .4 + s.big * .6) + .55 * edge + .30 * (s.run - .5), 0, 1)
        for x, y, a, b in wipers:
            q = np.hypot(s.X - x, s.Y - y)
            dust *= 1 - .72 * step(a, a + .02, q) * step(b + .012, b - .008, q)
        c = mix(c, lin('#4f4a40'), dust * .62)
        s.put(m, c, GLASS - .62 * dust, -.007)
        if heat:
            for k in range(1, 9):
                y = min(ys) + (max(ys) - min(ys)) * k / 9
                s.put(m * s.line([(-9, y), (9, y)], .004) * .35, '#7d4a2f')

    def lamp(s, x0, y0, x1, y1, tone, ribs=.035, r=.015):
        s.rubber(s.rect(x0, y0, x1, y1, r, .014), .003)
        m = s.rect(x0, y0, x1, y1, r)
        rib = .5 + .5 * np.sin(s.X / ribs * 2 * np.pi)
        s.put(m, mix(lin(tone) * .55, lin(tone), rib * .7 + s.mid * .3), .80, .004)
        s.put(m * step(.45, .85, s.mid) * .55, '#5d5548', .2)

    # what the years did
    def rust(s, much=.5, where=None):
        w = s.worn if where is None else np.maximum(s.worn, where)
        f = s.mid * .55 + s.fine * .45 + w * .30
        cut = .92 - .26 * much
        on = s.share > .5
        m = step(cut, cut + .035, f) * on
        halo = step(cut - .09, cut, f) * on * (1 - m)
        s.put(halo * .55, '#8b6a4c')
        s.put(m, mix(lin('#3b2418'), lin('#80492a'), step(.3, .75, s.fine)), .05, -.0012)
        # it runs down from there
        bleed = nd.uniform_filter1d(m, int(.20 * K), axis=0, origin=-int(.10 * K) + 1) * step(.4, .8, s.run)
        s.put(np.clip(bleed * 1.3, 0, .6) * (1 - m) * on, '#7a4f33')

    def dust(s, m, tone='#6f6554', most=.8):
        # (glass keeps less of it)
        m = np.clip(m, 0, most) * (1 - .62 * (s.gloss > .5) * (1 - s.share))
        s.put(m, mix(lin(tone) * .8, lin(tone) * 1.1, s.fine), .12)

    def leaves(s, n, where, seed):
        r = np.random.default_rng(seed)
        for _ in range(n):
            x, y = where(r)
            a, q = r.uniform(0, 6.3), r.uniform(.022, .042)
            c, d = np.cos(a), np.sin(a)
            pts = [(x + (u * c - v * d) * q, y + (u * d + v * c) * q) for u, v in ((-1, 0), (-.35, .42), (.4, .36), (1, 0), (.35, -.4), (-.4, -.36))]
            s.put(s.poly([(px + .006, py - .006) for px, py in pts]) * .5, '#14110d')
            s.put(s.poly(pts), ['#6b4a26', '#7d5e2f', '#54401f', '#4a3a26'][r.integers(4)], .1, .002)

    def burn(s, up=0.0):
        """A fire went over it: no paint, soot, rust and ash; every seam and hole stays."""
        paint = s.share
        k = np.clip(s.col.mean(-1) / USUAL.mean(), .3, 1.05) * paint + .34 * (1 - paint)
        c = mix(lin('#1e1a17'), lin('#4b2e20'), step(.30, .62, s.mid))
        c = mix(c, lin('#83583e'), step(.50, .80, s.big * .45 + s.fine * .55) * .75)
        c = mix(c, lin('#7d7469'), np.clip(step(.58, .90, s.mid * .45 + s.big * .40 + s.fine * .15) * (.20 + .50 * up), 0, .6))
        soot = step(.40, .72, 1 - s.big * .8 - s.mid * .2) * .75
        s.col = mix(c, lin('#141210'), soot) * k[..., None]
        s.share[:], s.gloss[:] = 0, .04
        s.height += .003 * (s.fine - .5) + .006 * (s.mid - .5)

    def out(s):
        """(colour, detail) at the page's size."""
        h = nd.gaussian_filter(s.height, 1.1)
        dy, dx = np.gradient(h, 1 / K)
        q = 1 / np.sqrt(1 + dx * dx + dy * dy)
        near = sum(np.clip(nd.gaussian_filter(h, m * K) - h, 0, None) * g for m, g in ((.008, 60), (.03, 26)))
        col = s.col * np.exp(-near)[..., None]
        # The game takes the values about PAINT for paint: gloss keeps clear of them.
        gloss = np.where(s.gloss < PAINT, np.minimum(s.gloss, .20), np.maximum(s.gloss, .76))
        a = np.dstack([col, -dx * q * .5 + .5, -dy * q * .5 + .5, s.share * PAINT + (1 - s.share) * gloss])
        return a.reshape(s.px[1], SS, s.px[0], SS, 6).mean((1, 3))


VIEWS = {}


def view(name, w, h):
    def add(f):
        VIEWS[name] = (w, h, f)
        return f
    return add


def car_side(b, seed, burnt=False):
    z0, z1 = b.z[0] - .02, b.z[1] + .02
    d = Draw(z0, 1.47, z1 - z0, 1.47, seed)
    rear = b.z[0]
    # plastic: bumpers round the corners, the strip along the doors, the sill
    d.put(step(.33, .29, d.Y), '#24221f', .1)
    for x0, x1, up in ((1.80, 2.3, .555), (rear - .1, rear + .33, .575)):
        d.rubber(d.rect(x0, .30, x1, up, .02), .012, '#26262a')
    for c, r in b.arches:
        q = np.hypot(d.X - c, d.Y - b.axle_y)
        d.rubber(step(r + .016, r + .008, q), .008, '#141414')
        d.worn = np.maximum(d.worn, .75 * np.exp(-np.clip(q - r, 0, None) / .035) * (d.Y > .3))
    d.rubber(d.rect(rear + .33, .515, b.arches[1][0] - b.arches[1][1] - .02, .565) + d.rect(b.arches[1][0] + b.arches[1][1] + .02, .515, b.arches[0][0] - b.arches[0][1] - .02, .565) + d.rect(b.arches[0][0] + b.arches[0][1] + .02, .515, 1.80, .565), .009)
    # pressed line along the shoulder
    d.height = d.height + .006 * step(.785, .80, d.Y) * step(.86, .82, d.Y)
    for q in b.doors:
        d.seam(q)
    d.seam([(1.0, .88), (.93, .70), (.915, .60)], .008, .3)
    d.seam([(rear + .02, .30), (rear + .36, .58)][1:] + [(rear + .36, .86)], .007, .2)
    for q in b.glass:
        d.pane(q, .022)
    for x in b.handles:
        d.put(d.rect(x - .085, .775, x + .085, .83, .012), '#0f0f0f', .1, -.006)
        d.put(d.rect(x - .075, .795, x + .08, .822, .008), '#77746c', CHROME - .1, .012)
    x, y = b.tank
    d.seam([(x - .075, y - .07), (x + .075, y - .07), (x + .075, y + .07), (x - .075, y + .07), (x - .075, y - .07)], .006, .7)
    d.lamp(1.86, .60, 1.95, .70, '#a5672c', .02)
    d.lamp(rear + .02, .64, rear + .15, .80, '#6e1d18', .03)
    if burnt:
        d.burn()
        return d
    low = step(.55, .22, d.Y)
    d.worn = np.maximum(d.worn, .55 * low)
    d.rust(.34)
    d.dust(.75 * step(.62, .24, d.Y + (d.mid - .5) * .35) + .30 * step(.45, .85, d.run) * step(1.0, .5, d.Y) + .15, '#51493c')
    return d


def car_top(b, seed, leaves=26, burnt=False):
    """Seen from above: forward is right, the car's right side is down."""
    z0, z1 = b.z[0] - .02, b.z[1] + .02
    d = Draw(z0, .90, z1 - z0, 1.80, seed)
    a, c = b.roof
    side = np.abs(d.Y)
    d.rubber(step(2.075, 2.09, d.X), .0, '#26262a')
    d.rubber(step(b.z[0] + .075, b.z[0] + .06, d.X), .0, '#26262a')
    # bonnet: its edges, two pressed ribs, the slots before the screen
    for q in ([(2.02, -.62), (1.04, -.70)], [(2.02, .62), (1.04, .70)], [(2.02, -.62), (2.05, 0), (2.02, .62)]):
        d.seam(q, .010, .55)
    for y in (-.34, .34):
        d.height = d.height + .008 * np.exp(-((d.Y - y * (1 - .1 * (2 - d.X))) / .022) ** 2) * step(1.12, 1.25, d.X) * step(1.95, 1.8, d.X)
    d.rubber(d.rect(.975, -.70, 1.075, .70, .02), -.004, '#131313')
    for y in np.arange(-.55, .56, .05):
        d.put(d.rect(1.005, y - .016, 1.05, y + .016), '#050505', MATT, -.006)
    d.pane([(.955, -.70), (.955, .70), (a + .045, .555), (a + .045, -.555)], .03, .02, ((1.0, .30, .10, .60), (1.0, -.38, .10, .60)))
    for y, t in ((.30, -.42), (-.38, -.47)):
        d.rubber(d.line([(1.0, y), (.965, y + t * .4), (.93, y + t)], .013), .012, '#0c0c0c')
    # rear screen and boot (a hatchback's screen is its tailgate)
    e = b.deck
    d.pane([(c - .05, -.545), (c - .05, .545), (e + .04, .66), (e + .04, -.66)], .03, .02)
    for k in range(1, 8):
        x = c - .05 + (e - c + .09) * k / 8
        d.put(d.line([(x, -.52), (x, .52)], .004) * .4, '#7d4a2f')
    if b.name == 'sedan':
        for q in ([(e - .05, -.70), (-2.06, -.64)], [(e - .05, .70), (-2.06, .64)], [(e - .05, -.70), (e - .05, .70)]):
            d.seam(q, .010, .5)
    # roof: gutters, soft ribs
    for y in (-.565, .565):
        d.seam([(a - .01, y), (c + .01, y)], .010, .55)
    for y in (-.30, 0, .30):
        d.height = d.height + .004 * np.exp(-((d.Y - y) / .03) ** 2) * step(c + .12, c + .25, d.X) * step(a - .10, a - .22, d.X)
    if burnt:
        d.burn(1.0)
        return d
    flat = np.where((d.X > 1.08) | (d.X < e) | ((d.X < a) & (d.X > c)), 1.0, .0)
    d.rust(.40, .30 * flat * step(.55, .85, d.big))
    # dust lies on what is level, thicker where nothing washes it off
    film = .16 + .46 * step(.30, .95, d.big * .65 + d.mid * .35) + .14 * step(.35, .9, d.fine) * step(.4, .8, d.mid)
    # rain has run it together towards the edges
    film += .22 * step(.50, .80, side) + .20 * np.exp(-np.abs(d.X - 1.12) / .10) + .20 * np.exp(-np.abs(d.X - c) / .08)
    d.dust(flat * film, '#5d5548', .66)
    lie = lambda r: ((r.normal(1.02, .10), r.uniform(-.68, .68)) if r.random() < .5 else (r.uniform(b.z[0] + .1, 1.9), r.uniform(-.75, .75)))
    d.leaves(leaves, lie, seed)
    return d


def car_front(seed, burnt=False):
    d = Draw(-.92, 1.47, 1.84, 1.47, seed)
    d.rubber(d.rect(-.84, .30, .84, .555, .03), .012, '#26262a')
    d.put(d.rect(-.45, .325, .45, .39, .01), '#080808', MATT, -.012)
    d.put(step(.29, .27, d.Y), '#1a1816', .1)
    # grille between the lamps
    d.rubber(d.rect(-.37, .59, .37, .735, .015), -.010, '#0a0a0a')
    for y in (.608, .633, .658, .683, .708):
        d.put(d.rect(-.36, y - .004, .36, y + .004), '#4b4945', .5, .008)
    d.put(d.rect(-.045, .635, .045, .69, .01), '#8d8a83', CHROME, .010)
    for q in (-1, 1):
        x0, x1 = sorted((q * .40, q * .665))
        d.lamp(x0, .59, x1, .74, '#a9aaa2', .03)
        d.put(d.disc(q * .53, .665, .052) * .6, '#d6d4c8', .85, .003)
        x0, x1 = sorted((q * .69, q * .775))
        d.lamp(x0, .59, x1, .74, '#a5672c', .02)
    d.put(d.rect(-.26, .42, .26, .525, .008), '#b9b3a3', .3, .005)
    d.put(d.rect(-.26, .42, .26, .525, .008) * step(.35, .7, d.mid) * .8, '#5f5444', .1)
    if burnt:
        d.burn()
        return d
    d.rust(.35)
    d.dust(.65 * step(.62, .24, d.Y + (d.mid - .5) * .35) + .12, '#5c5243')
    return d


def car_rear(b, seed, burnt=False):
    d = Draw(-.92, 1.47, 1.84, 1.47, seed)
    d.rubber(d.rect(-.84, .30, .84, .575, .03), .012, '#26262a')
    d.put(step(.29, .27, d.Y), '#1a1816', .1)
    if b.name == 'sedan':
        for q in (-1, 1):
            x0, x1 = sorted((q * .43, q * .775))
            d.lamp(x0, .64, x1, .80, '#6e1d18', .04)
            x0, x1 = sorted((q * .43, q * .52))
            d.lamp(x0, .645, x1, .70, '#a9a79b', .03, .006)
        d.seam([(-.66, .90), (-.64, .615), (.64, .615), (.66, .90)], .010, .5)
        plate = (.655, .765)
    else:
        d.pane([(-.60, .985), (-.50, 1.33), (.50, 1.33), (.60, .985)], .03, .02)
        for q in (-1, 1):
            x0, x1 = sorted((q * .665, q * .79))
            d.lamp(x0, .62, x1, .90, '#6e1d18', .03)
        d.seam([(-.64, 1.36), (-.65, .90), (-.60, .60), (.60, .60), (.65, .90), (.64, 1.36)], .010, .5)
        plate = (.68, .79)
    d.rubber(d.rect(-.31, plate[0] - .02, .31, plate[1] + .03, .015), -.006, '#17171a')
    d.put(d.rect(-.26, plate[0], .26, plate[1], .008), '#b9b3a3', .3, .004)
    d.put(d.rect(-.26, plate[0], .26, plate[1], .008) * step(.35, .7, d.mid) * .8, '#5f5444', .1)
    d.put(d.disc(0, plate[1] + .06, .014), '#55534e', .7, .004)
    if burnt:
        d.burn()
        return d
    d.rust(.40)
    d.dust(.75 * step(.75, .26, d.Y + (d.mid - .5) * .4) + .12, '#5c5243')
    return d


def van_side(b, seed, windows):
    z0, z1 = b.z[0] - .02, b.z[1] + .02
    d = Draw(z0, b.tall, z1 - z0, b.tall, seed)
    rear = b.z[0]
    d.put(step(.38, .34, d.Y), '#24221f', .1)
    for x0, x1, up in ((2.02, 2.6, .60), (rear - .1, rear + .22, .60)):
        d.rubber(d.rect(x0, .33, x1, up, .02), .012, '#26262a')
    for c, r in b.arches:
        q = np.hypot(d.X - c, d.Y - b.axle_y)
        d.rubber(step(r + .02, r + .010, q), .008, '#141414')
        d.worn = np.maximum(d.worn, .8 * np.exp(-np.clip(q - r, 0, None) / .04) * (d.Y > .35))
    for x0, x1 in ((rear + .24, -1.99), (-1.11, 1.11)):
        d.rubber(d.rect(x0, .70, x1, .76), .009)
    # pressed lines: one under the windows, and the panels of a van without them
    for y in (1.13, 1.90):
        d.height = d.height + .006 * step(y - .012, y, d.Y) * step(y + .03, y + .015, d.Y)
    d.seam([(1.02, .36), (.98, .60), (.98, 1.94)], .010, .5)                      # behind the driver's door
    d.seam([(1.98, .72), (1.93, 1.08)], .010, .3)
    d.seam([(-.42, .36), (-.42, 1.92), (.93, 1.92), (.93, .36)], .010, .5)        # the sliding door and its rail
    d.rubber(d.rect(-2.2, 1.195, -.46, 1.225, .005), -.005, '#1b1a19')
    d.pane([(1.70, 1.205), (1.14, 1.845), (1.05, 1.845), (1.05, 1.205)], .03, .02)
    if windows:
        for x0, x1 in ((-.34, .85), (-1.38, -.50), (-2.24, -1.46)):
            d.pane([(x0, 1.28), (x1, 1.28), (x1, 1.82), (x0, 1.82)], .05, .02)
    else:
        for x0, x1 in ((-.34, .85), (-1.38, -.50), (-2.24, -1.46)):
            m = d.rect(x0, 1.28, x1, 1.84, .06)
            d.height = d.height - .010 * nd.gaussian_filter(m, 4)
    for x, y in ((1.09, 1.06), (.82, 1.06)):
        d.put(d.rect(x - .02, y - .035, x + .16, y + .02, .012), '#0f0f0f', .1, -.006)
        d.put(d.rect(x - .01, y - .012, x + .15, y + .014, .008), '#5b5953', CHROME - .15, .012)
    d.seam([(-1.82, .86), (-1.64, .86), (-1.64, 1.02), (-1.82, 1.02), (-1.82, .86)], .007, .7)
    d.lamp(2.13, .74, 2.24, .86, '#a5672c', .02)
    d.lamp(rear + .02, .82, rear + .11, 1.12, '#6e1d18', .03)
    d.worn = np.maximum(d.worn, .5 * step(.70, .28, d.Y))
    d.rust(.42)
    d.dust(.75 * step(.85, .30, d.Y + (d.mid - .5) * .5) + .34 * step(.45, .85, d.run) * step(2.1, 1.2, d.Y) + .15, '#51493c')
    return d


def van_top(b, seed):
    z0, z1 = b.z[0] - .02, b.z[1] + .02
    d = Draw(z0, 1.0, z1 - z0, 2.0, seed)
    a, side = b.roof[0], np.abs(d.Y)
    d.rubber(step(2.30, 2.315, d.X), .0, '#26262a')
    d.seam([(2.26, -.70), (2.0, -.80), (1.93, -.80), (1.93, .80), (2.0, .80), (2.26, .70)], .010, .5)
    d.rubber(d.rect(1.835, -.74, 1.905, .74, .02), -.004, '#131313')
    d.pane([(1.81, -.80), (1.81, .80), (a + .05, .74), (a + .05, -.74)], .04, .022, ((1.86, .34, .10, .62), (1.86, -.42, .10, .62)))
    for y, t in ((.34, -.46), (-.42, -.52)):
        d.rubber(d.line([(1.86, y), (1.82, y + t * .4), (1.79, y + t)], .014), .012, '#0c0c0c')
    # ribs pressed across the roof, gutters along it
    for x in np.arange(-2.1, .9, .30):
        d.height = d.height + .010 * np.exp(-((d.X - x) / .035) ** 2) * step(.76, .70, side)
    for y in (-.845, .845):
        d.seam([(a, y), (b.z[0], y)], .012, .6)
    d.put(d.rect(.25, -.16, .55, .16, .03), '#6f6e6a', .3, .02)
    d.seam([(.25, -.16), (.55, -.16), (.55, .16), (.25, .16), (.25, -.16)], .008, .4)
    flat = np.where((d.X > 1.92) | (d.X < a), 1.0, .0)
    d.rust(.46, .34 * flat * step(.5, .85, d.big) + .2 * step(.70, .84, side))
    rib = np.zeros_like(d.X)
    for x in np.arange(-1.95, .9, .30):
        rib = np.maximum(rib, np.exp(-((d.X - x) / .07) ** 2))
    d.dust(flat * (.18 + .42 * step(.30, .95, d.big * .65 + d.mid * .35) + .16 * rib + .20 * step(.60, .85, side)), '#5d5548', .66)
    d.leaves(34, lambda r: ((r.normal(1.87, .06), r.uniform(-.75, .75)) if r.random() < .35 else (r.uniform(-2.3, 1.0), r.uniform(-.85, .85))), seed)
    return d


def van_front(seed):
    d = Draw(-1.0, 2.12, 2.0, 2.12, seed)
    d.rubber(d.rect(-.95, .33, .95, .60, .03), .014, '#26262a')
    d.put(d.rect(-.50, .37, .50, .45, .01), '#080808', MATT, -.012)
    d.put(step(.34, .32, d.Y), '#1a1816', .1)
    d.rubber(d.rect(-.46, .66, .46, .92, .02), -.012, '#0a0a0a')
    for y in np.arange(.69, .91, .042):
        d.put(d.rect(-.45, y - .007, .45, y + .007), '#3c3b38', .4, .010)
    d.put(d.disc(0, .79, .045), '#8d8a83', CHROME, .012)
    for q in (-1, 1):
        x0, x1 = sorted((q * .50, q * .74))
        d.lamp(x0, .67, x1, .91, '#a9aaa2', .03, .03)
        d.put(d.disc(q * .62, .79, .085) * .5, '#d6d4c8', .85, .003)
        x0, x1 = sorted((q * .765, q * .86))
        d.lamp(x0, .67, x1, .91, '#a5672c', .02)
    d.put(d.rect(-.26, .47, .26, .575, .008), '#b9b3a3', .3, .005)
    d.put(d.rect(-.26, .47, .26, .575, .008) * step(.35, .7, d.mid) * .8, '#5f5444', .1)
    d.rust(.35)
    d.dust(.65 * step(.80, .30, d.Y + (d.mid - .5) * .35) + .12, '#5c5243')
    return d


def van_rear(seed):
    d = Draw(-1.0, 2.12, 2.0, 2.12, seed)
    d.rubber(d.rect(-.95, .33, .95, .60, .03), .014, '#26262a')
    d.put(step(.34, .32, d.Y), '#1a1816', .1)
    d.seam([(0, .60), (0, 2.0)], .012, .6)
    d.seam([(-.80, .60), (-.80, 1.95), (.80, 1.95), (.80, .60)], .010, .5)
    for q in (-1, 1):
        x0, x1 = sorted((q * .09, q * .71))
        d.pane([(x0, 1.28), (x1, 1.28), (x1, 1.80), (x0, 1.80)], .05, .02)
        x0, x1 = sorted((q * .825, q * .915))
        d.lamp(x0, .76, x1, 1.12, '#6e1d18', .03)
        for y in (.80, 1.70):
            d.put(d.rect(min(q * .78, q * .83), y - .04, max(q * .78, q * .83), y + .04, .008), '#2c2b29', .3, .012)
        x0, x1 = sorted((q * .06, q * .72))
        d.height = d.height - .008 * nd.gaussian_filter(d.rect(x0, .72, x1, 1.16, .05), 4)
    d.rubber(d.rect(.05, 1.0, .10, 1.16, .01), .014)
    d.put(d.rect(-.62, .80, -.14, .91, .008), '#b9b3a3', .3, .005)
    d.put(d.rect(-.62, .80, -.14, .91, .008) * step(.35, .7, d.mid) * .8, '#5f5444', .1)
    d.rust(.42)
    d.dust(.8 * step(1.1, .35, d.Y + (d.mid - .5) * .5) + .14, '#5c5243')
    return d


def wheel(seed, steel=True):
    """A wheel from outside, 0.66 m across."""
    d = Draw(-.35, .35, .70, .70, seed)
    q, a = np.hypot(d.X, d.Y), np.arctan2(d.Y, d.X)
    d.share[:] = 0
    d.col[:] = mix(lin('#1c1b1a'), lin('#38342e'), step(.35, .8, d.mid)[..., None] * .8)
    d.height = .004 * (np.sin(a * 60) > .2) * step(.285, .295, q) + .003 * np.exp(-((q - .245) / .006) ** 2)
    rim = step(.212, .206, q)
    d.put(rim, mix(lin('#45443f'), lin('#6d6a62'), d.mid[..., None]), .35, -.004)
    d.height -= .02 * step(.195, .15, q) * step(.05, .09, q)
    for k in range(10 if steel else 5):
        t = k * 2 * np.pi / (10 if steel else 5)
        d.put(d.disc(np.cos(t) * .145, np.sin(t) * .145, .019 if steel else .036), '#080706', MATT, -.010)
    d.put(step(.062, .055, q), '#5c5a55', .5, .010)
    for k in range(4):
        d.put(d.disc(np.cos(k * np.pi / 2 + .4) * .083, np.sin(k * np.pi / 2 + .4) * .083, .011), '#6d6a63', .5, .008)
    m = step(.60, .68, d.mid * .5 + d.fine * .5 + .08) * rim
    d.put(m, mix(lin('#3b2418'), lin('#74452a'), d.fine[..., None]), .05)
    d.dust(.18 + .35 * step(.5, .85, d.mid), '#4d463a', .5)
    return d


def rim(seed):
    """A bare, burnt wheel, 0.43 m across."""
    d = Draw(-.25, .25, .50, .50, seed)
    q, a = np.hypot(d.X, d.Y), np.arctan2(d.Y, d.X)
    d.height = -.02 * step(.195, .15, q) * step(.05, .09, q)
    for k in range(10):
        d.put(d.disc(np.cos(k * np.pi / 5) * .145, np.sin(k * np.pi / 5) * .145, .019), '#080706', MATT, -.010)
    d.put(step(.062, .055, q) * .5, '#5c5a55', None, .010)
    d.burn()
    return d


for _b, _s in ((SEDAN, 11), (HATCH, 23)):
    _w = _b.z[1] - _b.z[0] + .04
    view(f'{_b.name}_side', _w, 1.47)(lambda b=_b, s=_s: car_side(b, s))
    view(f'{_b.name}_top', _w, 1.80)(lambda b=_b, s=_s: car_top(b, s + 1))
    view(f'{_b.name}_rear', 1.84, 1.47)(lambda b=_b, s=_s: car_rear(b, s + 2))
view('burnt_side', 4.36, 1.47)(lambda: car_side(SEDAN, 51, True))
view('burnt_top', 4.36, 1.80)(lambda: car_top(SEDAN, 52, 0, True))
view('burnt_front', 1.84, 1.47)(lambda: car_front(53, True))
view('burnt_rear', 1.84, 1.47)(lambda: car_rear(SEDAN, 54, True))
view('van_side', 4.86, 2.12)(lambda: van_side(VAN, 61, False))
view('bus_side', 4.86, 2.12)(lambda: van_side(VAN, 62, True))
view('van_top', 4.86, 2.0)(lambda: van_top(VAN, 63))
view('van_front', 2.0, 2.12)(lambda: van_front(64))
view('van_rear', 2.0, 2.12)(lambda: van_rear(65))
view('car_front', 1.84, 1.47)(lambda: car_front(31))
view('wheel_1', .70, .70)(lambda: wheel(41))
view('wheel_2', .70, .70)(lambda: wheel(42, False))
view('rim', .50, .50)(lambda: rim(43))


# the page --------------------------------------------------------------------
def layout():
    """{name: (x, y, w, h)} in pixels, on shelves, tallest first."""
    at, x, y, tall = {}, GAP // 2, GAP // 2, 0
    for n, (w, h, _) in sorted(VIEWS.items(), key=lambda q: (-round(q[1][1] * PPM), -q[1][0])):
        w, h = round(w * PPM), round(h * PPM)
        if x + w + GAP // 2 > PAGE:
            x, y, tall = GAP // 2, y + tall + GAP, 0
        at[n] = (x, y, w, h)
        x, tall = x + w + GAP, max(tall, h)
    assert y + tall + GAP // 2 <= PAGE, 'the page is full'
    return at


def render(n):
    np.save(f'{WORK}/raw/v_{n}.npy', VIEWS[n][2]().out().astype(np.float32))
    return n


def main(names):
    raw = f'{WORK}/raw'
    os.makedirs(raw, exist_ok=True)
    with Pool(3) as pool:
        for n in pool.imap_unordered(render, names or list(VIEWS)):
            print(n, end=' ', flush=True)
    print()
    img, who = np.zeros((PAGE, PAGE, 6), np.float32), np.full((PAGE, PAGE), 1e9)
    img[..., :3], img[..., 3:] = lin('#77736b'), (.5, .5, .1)
    yy, xx = np.mgrid[0:PAGE, 0:PAGE]
    meta = {}
    for n, (x, y, w, h) in layout().items():
        meta[n] = dict(x=x, y=y, w=w, h=h, mw=VIEWS[n][0], mh=VIEWS[n][1])
        if not os.path.exists(f'{raw}/v_{n}.npy'):
            continue
        a = np.load(f'{raw}/v_{n}.npy')
        cx, cy = np.clip(xx, x, x + w - 1), np.clip(yy, y, y + h - 1)
        q = np.maximum(abs(xx - cx), abs(yy - cy))
        m = (q < who) & (q <= 24)
        img[m], who[m] = a[cy - y, cx - x][m], q[m]
    Image.fromarray((srgb(img[..., :3]) * 255 + .5).astype('uint8')).save(f'{WORK}/vehicles_col.png')
    Image.fromarray((img[..., 3:].clip(0, 1) * 255 + .5).astype('uint8')).save(f'{WORK}/vehicles_nrm.png')
    json.dump(meta, open(f'{WORK}/vehicles.json', 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])
