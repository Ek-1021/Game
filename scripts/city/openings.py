"""Windows, shopfronts, doors and signs: real models, rendered straight on into two atlas pages.
python openings.py windows|fronts [names…]   (names: only those are rendered again, the rest is kept)."""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from bl_tools import (WORK, MATS, L, srgb, reset, shoot, box, frame, poly, sheet, rod, disc, V, noise,
                      painted, wood, metal, cloth, glass, dark, flat, char, picture)

RAW = f'{WORK}/raw'
os.makedirs(RAW, exist_ok=True)
ITEMS = {}


def item(page, w, h):
    def add(f):
        ITEMS[f.__name__] = (page, w, h, f)
        return f
    return add


# shared pieces --------------------------------------------------------------
def room(w, h, deep=1.5, wall='#4a443d', fade=1.5):
    """The room behind: just enough to see that it is one."""
    dark('room', wall, fade)
    dark('floor', '#2c2520', fade)
    dark('thing', '#38302a', fade * .9)
    y = deep / 2 + .10
    box('room', (w / 2, deep + .12, h / 2), (w + .4, .02, h + .4), bevel=0)
    for x in (-.02, w + .02):
        box('room', (x, y, h / 2), (.02, deep, h + .4), bevel=0)
    box('floor', (w / 2, y, -.02), (w, deep, .02), bevel=0)
    box('room', (w / 2, y, h + .02), (w, deep, .02), bevel=0)


def folds(r, n=7, amp=.03, sway=0.0):
    """Curtain folds, uneven, a little fuller towards the hem."""
    ph, k = r.random(4) * 9, n * 2 * math.pi

    def f(u, v):
        uu = u + .035 * math.sin(u * 9 + ph[0]) + .02 * math.sin(v * 3 + ph[1])
        a = amp * (.65 + .35 * (1 - v)) * (.6 + .4 * math.sin(u * 11 + ph[2]))
        return sway * (1 - v) ** 2 * math.sin(v * 2 + 1), a * math.sin(uu * k + ph[3]) + .3 * a * math.sin(uu * k * 2.3), .008 * math.sin(uu * k)
    return f


def casement(mat, w, h, sashes=2, vent=0.0, bar=True, y=.012):
    """Outer frame, sashes, weather bars. Returns the glass openings (x0, z0, x1, z1)."""
    dark('seal', '#0b0a09', 0)
    frame(mat, 0, 0, w, h, .055, 0, .08, .008, bottom=.06)
    top = h - .055
    out = []
    if vent:
        box(mat, (w / 2, .035, h - vent), (w - .11, .07, .06), bevel=.008)
        out.append(sash(mat, .055, h - vent + .03, w - .055, top, y))
        top = h - vent - .03
    a = (w - .11) / sashes
    for i in range(sashes):
        x0 = .055 + a * i
        out.append(sash(mat, x0, .06, x0 + a, top, y))
        if bar:
            box(mat, (x0 + a / 2, y - .008, .095), (a - .05, .035, .028), rot=(.35, 0, 0), bevel=.007)
    return out


def sash(mat, x0, z0, x1, z1, y, w=.058):
    g = .005
    frame('seal', x0, z0, x1, z1, .03, y + .03, .01, 0)
    frame(mat, x0 + g, z0 + g, x1 - g, z1 - g, w - g, y, .045, .007)
    q = w - .002
    return x0 + q, z0 + q, x1 - q, z1 - q


def pane(mat, p, y=.040, tilt=0):
    x0, z0, x1, z1 = p
    return box(mat, ((x0 + x1) / 2, y, (z0 + z1) / 2), (x1 - x0, .004, z1 - z0), rot=(tilt, 0, tilt), bevel=0)


def rays(r, p, c, n):
    """The rim of a pane cut by n uneven rays from c: [(angle, rim point, corner after it or None)]."""
    x0, z0, x1, z1 = p
    a = np.sort((np.arange(n) + r.uniform(-.38, .38, n)) / n * 2 * math.pi)

    def rim(t):
        dx, dz = math.cos(t), math.sin(t)
        k = min(((x1 if dx > 0 else x0) - c[0]) / dx if abs(dx) > 1e-6 else 1e9, ((z1 if dz > 0 else z0) - c[1]) / dz if abs(dz) > 1e-6 else 1e9)
        return np.array([c[0] + dx * k, c[1] + dz * k])
    corners = [(math.atan2(z - c[1], x - c[0]) % (2 * math.pi), np.array([x, z])) for x in (x0, x1) for z in (z0, z1)]
    out = []
    for i in range(n):
        t0, t1 = a[i] % (2 * math.pi), a[(i + 1) % n] % (2 * math.pi)
        if t1 < t0:
            t1 += 2 * math.pi
        mid = [q for t, q in sorted(((t + (2 * math.pi if t < t0 else 0)), tuple(q)) for t, q in corners) if t0 < t < t1]
        out.append((rim(t0), [np.array(q) for q in mid], rim(t1)))
    return out


def cracked(r, mat, p, c, n=11, y=.040, hole=.0, edge='#7d858b'):
    """A pane struck at c but still in its frame: every splinter lies a hair off true, so each mirrors another bit of sky."""
    flat('line', edge, .5, 0)
    flat('gap', '#07080a', 0, 0)
    c = np.array(c, float)
    ring = [r.uniform(.10, .30), r.uniform(.45, .72)]
    wob = [[k * r.uniform(.75, 1.25) for _ in range(n)] for k in ring]
    for i, (a, mid, b) in enumerate(rays(r, p, c, n)):
        at = lambda k, e, j: c + (e - c) * wob[k][j % n]
        cells = [[c, at(0, a, i), at(0, b, i + 1)]] if not hole else []
        cells.append([at(0, a, i), at(1, a, i), at(1, b, i + 1), at(0, b, i + 1)])
        cells.append([at(1, a, i), a, *mid, b, at(1, b, i + 1)])
        for q in cells:
            if r.random() < hole * .35:
                continue
            m = np.mean(q, 0)
            poly(mat, [m + (v - m) * .994 for v in q], y + r.uniform(0, .003), .003, rot=(r.uniform(-.03, .03), 0, r.uniform(-.03, .03)))
        for s, e in ((c if not hole else at(0, a, i), a), (at(0, a, i), at(0, b, i + 1)), (at(1, a, i), at(1, b, i + 1))):
            if e is not a and r.random() < .3:
                continue
            rod('line', [(s[0], y - .001, s[1]), ((s[0] + e[0]) / 2 + r.normal(0, .006), y - .001, (s[1] + e[1]) / 2 + r.normal(0, .006)), (e[0], y - .001, e[1])], .0018, 4, 0)
    if not hole:
        disc('gap', (c[0], y - .003, c[1]), .012, .002, 9)


def shards(r, mat, p, y=.040, reach=(.10, .55), n=13, drop=.22, edge='#7d858b'):
    """What stays in the putty when a pane has gone: teeth, long and short."""
    x0, z0, x1, z1 = p
    flat('line', edge, .5, 0)
    c = np.array([(x0 + x1) / 2 + r.uniform(-.08, .08), (z0 + z1) / 2 + r.uniform(-.1, .2)])
    for a, mid, b in rays(r, p, c, n):
        if r.random() < drop:
            continue
        k, t = r.uniform(*reach), r.uniform(.2, .8)
        base = a + (b - a) * t
        tip = base + (c - base) * k
        side = a + (c - a) * k * r.uniform(.0, .45)
        k2 = k * r.uniform(.15, .55)
        side2 = b + (c - b) * k2
        cut = [b, side2, tip, side, a] if r.random() < .6 else [b, side2, tip, a]
        poly(mat, [a, *mid, *cut[:-1]], y + r.uniform(0, .004), .004, rot=(r.uniform(-.05, .05), 0, r.uniform(-.05, .05)))
        for s, e in zip(cut, cut[1:]):          # the fracture catches what light there is
            if r.random() < .7:
                rod('line', [(s[0], y - .001, s[1]), (e[0], y - .001, e[1])], .0020, 4, 0)


def nails(r, mat, at, y, n=2, dx=.0, dz=.035):
    for i in range(n):
        disc(mat, (at[0] + r.uniform(-.01, .01) + dx * (i - .5), y, at[1] + dz * (i - (n - 1) / 2) + r.uniform(-.006, .006)), .0062, .006, 8)


def font(size, name='/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'):
    return ImageFont.truetype(name, size)


def newsprint(r, w=420, h=560, head='SON HABER'):
    """One page of an old paper: a headline, columns of grey lines, a dark photograph."""
    im = Image.new('RGBA', (w, h), (148, 140, 120, 255))
    d = ImageDraw.Draw(im)
    ink = (52, 49, 45, 255)
    d.text((w // 2, 14), head, ink, font(54), anchor='ma')
    d.line([(18, 78), (w - 18, 78)], ink, 3)
    d.rectangle([20, 92, 20 + w * .52, 92 + h * .28], (70, 67, 62, 255))
    d.ellipse([60, 120, 130, 240], (104, 99, 90, 255))
    y0 = 92 + h * .31
    for c in range(4):
        x = 20 + c * (w - 40) / 4
        for y in np.arange(y0 if c < 2 else 96 if c == 3 else y0, h - 16, 11):
            if r.random() < .93:
                d.line([(x, y), (x + (w - 40) / 4 * r.uniform(.72, .9), y)], (86, 82, 75, 255), 5)
    return im.filter(ImageFilter.GaussianBlur(.8))


def torn(r, im, amount=.05):
    """Ragged, torn edges in a picture's alpha."""
    w, h = im.size
    rag = lambda n: np.interp(np.arange(n), np.linspace(0, n, 14), r.random(14) * amount * min(w, h) * 2) + r.random(n) * 3
    a = np.ones((h, w), bool)
    x, y = np.arange(w)[None], np.arange(h)[:, None]
    a &= (x > rag(h)[:, None] * .5) & (w - x > rag(h)[:, None]) & (y > rag(w)[None] * .4) & (h - y > rag(w)[None])
    im = im.copy()
    im.putalpha(Image.fromarray((a * 255).astype('uint8')))
    return im


def paper(r, name, im, x, z, w, h, y, turn=0.0, curl=.02, dirt=.4):
    picture(name, im, dirt)
    c, s = math.cos(turn), math.sin(turn)
    k = r.random() * 9

    def fn(u, v):
        dx, dz = (u - .5) * w, (v - .5) * h
        lift = curl * (max(0, u - .75) * 3 + max(0, .2 - v) * 3) + .0008 * math.sin(u * 14 + k) * math.sin(v * 9)
        return dx * c - dz * s - dx, -lift, dx * s + dz * c - dz
    return sheet(name, x - w / 2, z - h / 2, x + w / 2, z + h / 2, fn, 16, 16)


# windows --------------------------------------------------------------------
@item('windows', 1.2, 1.6)
def win_1(w, h, r):
    """Whole: plastic frame gone grey, the night sky in dusty panes."""
    painted('frame', '#a09c91', '#7c776c', .12, .75, .4, False)
    glass('glass', .75, .72)
    cloth('net', '#6f6a60', .3)
    room(w, h)
    sheet('net', .05, .05, w - .05, h - .05, lambda u, v: (0, .16 + .02 * math.sin(u * 60 + math.sin(v * 3)), 0), 90, 6)
    for p in casement('frame', w, h):
        pane('glass', p)


@item('windows', 1.2, 1.6)
def win_2(w, h, r):
    """A curtain half drawn, one hook gone."""
    painted('frame', '#54412f', '#75654f', .45, .5, .3)
    glass('glass', .45, .20)
    cloth('curtain', '#a3967f', .4)
    room(w, h)
    box('thing', (.95, 1.2, .5), (.6, .5, 1.3), bevel=.01)
    f = folds(r, 6, .032, .05)
    sheet('curtain', .02, -.05, .60, h - .02, lambda u, v: (f(u, v)[0], .15 + f(u, v)[1], -.10 * max(0, u - .7) * v * 3), 80, 20)
    g = folds(r, 3, .03, -.02)
    sheet('curtain', 1.0, -.05, 1.19, h - .02, lambda u, v: (g(u, v)[0], .15 + g(u, v)[1], 0), 40, 20)
    for p in casement('frame', w, h, vent=.42):
        pane('glass', p)


@item('windows', 1.2, 1.6)
def win_3(w, h, r):
    """One pane struck by a stone and still standing."""
    painted('frame', '#676d70', '#8a7d68', .5, .55, .35)
    glass('glass', .55, .62)
    glass('splinter', .45, .62, edge=False)
    room(w, h)
    a, b = casement('frame', w, h)
    cracked(r, 'splinter', a, (.33, .98), 12)
    pane('glass', b)


@item('windows', 1.2, 1.6)
def win_4(w, h, r):
    """Broken: teeth of glass in the putty, the room open behind."""
    painted('frame', '#8c8472', '#6d5a43', .62, .55, .3)
    glass('splinter', .55, .60, ('#1a2026', '#59646c'), edge=False)
    room(w, h, fade=1.1)
    box('thing', (.28, 1.1, .75), (.42, .4, 1.5), bevel=.01)
    box('room', (.85, 1.55, .72), (.02, .1, 1.5), bevel=.01)
    a, b = casement('frame', w, h)
    shards(r, 'splinter', a, reach=(.10, .62))
    shards(r, 'splinter', b, reach=(.06, .40), drop=.35)


@item('windows', 1.2, 1.6)
def win_5(w, h, r):
    """Boarded up in a hurry."""
    painted('frame', '#7d7668', '#6d5a43', .55, .6, .3)
    wood('plank', '#6e5f4c', .4)
    wood('plank2', '#59503f', .4)
    metal('nail', '#4a4643', .5)
    glass('splinter', .5, .55, edge=False)
    room(w, h, fade=1.8)
    for p in casement('frame', w, h):
        shards(r, 'splinter', p, reach=(.1, .5), drop=.4)
    for i, (z, a, x, l, t) in enumerate([(.24, .035, .60, 1.17, .17), (.59, -.075, .61, 1.16, .15), (.97, .11, .585, 1.14, .16), (1.33, -.03, .60, 1.17, .145)]):
        y = -.022 - .008 * (i % 2)
        box('plank2' if i == 1 else 'plank', (x, y, z), (l, .026, t), rot=(0, -a, 0), bevel=.005, warp=.012, cuts=14)
        for s in (-1, 1):
            nails(r, 'nail', (x + s * (l / 2 - .05), z + s * (l / 2 - .05) * math.tan(a)), y - .020, 2, dz=t * .5)


@item('windows', 1.2, 1.6)
def win_6(w, h, r):
    """Somebody is home: a lamp, a thin curtain, a plant and a chair back on the sill side."""
    painted('frame', '#6b5e4c', '#75654f', .35, .6, .3)
    n = 640
    yy, xx = np.mgrid[0:n, 0:n * 3 // 4] / n * h
    a = Image.new('L', (n * 3 // 4, n))
    d = ImageDraw.Draw(a)
    s = n / h
    P = lambda x, z: (x * s, (h - z) * s)
    # a plant in its pot
    d.polygon([P(.24, .06), P(.46, .06), P(.49, .30), P(.21, .30)], fill=255)
    for ang, ln, wd in [(100, .62, .045), (78, .70, .05), (55, .55, .05), (125, .52, .05), (145, .38, .04), (38, .40, .045), (90, .48, .05)]:
        t = np.linspace(0, 1, 12)
        ar = math.radians(ang)
        cx = .35 + np.cos(ar) * ln * t
        cz = .28 + np.sin(ar) * ln * t - .22 * t ** 2 * abs(math.cos(ar)) * 1.4
        nx, nz = -math.sin(ar), math.cos(ar)
        q = wd * np.sin(np.pi * np.clip(t * .92 + .05, 0, 1)) ** .8
        d.polygon([P(x + nx * k, z + nz * k) for x, z, k in zip(cx, cz, q)] + [P(x - nx * k, z - nz * k) for x, z, k in list(zip(cx, cz, q))[::-1]], fill=255)
    # the back of a chair
    for x in (.80, 1.04):
        d.line([P(x, 0), P(x + .01, .64)], 255, int(.035 * s))
    for z in (.60, .47, .34):
        d.line([P(.80, z), P(1.05, z + .01)], 255, int(.04 * s))
    sil = np.asarray(a.filter(ImageFilter.GaussianBlur(5)), float) / 255
    sil2 = np.asarray(a.filter(ImageFilter.GaussianBlur(22)), float) / 255
    u, z = xx, h - yy
    lamp = np.exp(-((u - .72) ** 2 / .22 + (z - 1.02) ** 2 / .42))
    ph = u * 58 + 1.6 * np.sin(u * 7 + 1) + .5 * np.sin(z * 2.3)
    pleat = .80 + .20 * np.sin(ph) * (.5 + .5 * np.sin(u * 17 + 2)) + .06 * np.sin(ph * 2.1 + z)
    k = (.16 + .95 * lamp) * pleat * (1 - .80 * sil) * (1 - .15 * sil2)
    k *= 1 - .45 * np.clip((.16 - z) / .16, 0, 1)
    c = np.array(L('#f3cd8c'))[None, None] * k[..., None] + np.array(L('#a8752f'))[None, None] * (.10 * pleat * (1 - .8 * sil))[..., None]
    picture('light', Image.fromarray((srgb(np.clip(c, 0, 1)) * 255).astype('uint8')), lit=True)
    sheet('light', 0, 0, w, h, lambda u, v: (0, .10, 0), 1, 1)
    glass('glass', .30, .05, film='#4a3f2e')
    for p in casement('frame', w, h):
        pane('glass', p)


@item('windows', 1.2, 1.6)
def win_7(w, h, r):
    """Taped against the blast, papered over against being seen."""
    painted('frame', '#948e80', '#7a6a54', .38, .6, .35)
    glass('glass', .6, .60)
    flat('tape', '#7f7762', .15, .02)
    room(w, h)
    heads = ['SON HABER', 'SALGIN', 'KARANTİNA', 'GECE GAZETESİ', 'ŞEHİR KAPANDI']
    for k, p in enumerate(casement('frame', w, h)):
        pane('glass', p)
        x0, z0, x1, z1 = p
        m = ((x0 + x1) / 2, (z0 + z1) / 2)
        ln = math.hypot(x1 - x0, z1 - z0)
        an = math.atan2(z1 - z0, x1 - x0)
        for s in (-1, 1):
            box('tape', (m[0], .034 - .001 * (s + 1), m[1]), (ln * .985, .0015, .040), rot=(0, s * an, r.uniform(-.004, .004)), bevel=0)
        for i in range(2):
            im = torn(r, newsprint(r, head=heads[(i + 2 * k) % 5]), .04)
            paper(r, f'news{k}{i}', im, m[0] + r.uniform(-.02, .02), z0 + .19 + .36 * i + r.uniform(-.02, .02), .42, .50, .046 + .004 * i, r.uniform(-.09, .09), 0)
        # paste keeps the paper flat on the inside; one sheet hangs outside on its tape
    im = torn(r, newsprint(r, head='KARANTİNA'), .06)
    paper(r, 'newsout', im, .90, .40, .34, .46, .022, -.16, .010)


@item('windows', 1.2, 1.6)
def win_8(w, h, r):
    """Burnt out."""
    char('char')
    glass('splinter', .9, .8, ('#0a0908', '#1c1a18'), film='#1b1815', edge=False)
    room(w, h, wall='#2a2420', fade=1.3)
    char('beam')
    box('beam', (.5, .8, .55), (1.5, .09, .11), rot=(0, .62, .2), bevel=.01, warp=.03, cuts=10)
    box('beam', (.9, 1.1, .5), (1.2, .08, .09), rot=(0, -.95, 0), bevel=.01, warp=.03, cuts=10)
    frame('char', 0, 0, w, h, .058, 0, .08, .012, bottom=.07)
    # what is left of the sashes
    box('char', (w / 2 - .05, .035, .80), (.065, .05, 1.48), rot=(0, .035, 0), bevel=.012, turn=True, warp=.012, cuts=10)
    box('char', (.085, .035, .80), (.05, .05, 1.45), bevel=.012, turn=True, warp=.008, cuts=8)
    box('char', (.30, .035, .10), (.45, .05, .06), bevel=.012, warp=.012, cuts=8)
    box('char', (.93, .045, .33), (.62, .045, .05), rot=(0, -.55, 0), bevel=.012, warp=.016, cuts=8)
    shards(r, 'splinter', (.11, .13, .50, 1.5), reach=(.04, .16), drop=.45, edge='#3a3835')


@item('windows', 1.5, 1.7)
def office_1(w, h, r):
    """Curtain wall, whole: two tall lights over a spandrel."""
    metal('alu', '#6f7276', .10, .55, .5)
    glass('glass', .55, .80, ('#0e1317', '#46515a'))
    dark('blind', '#4e4c48', .8)
    room(w, h)
    curtain_wall(w, h)
    for p in LIGHTS(w, h):
        pane('glass', p, .05, r.uniform(-.006, .006))


def LIGHTS(w, h, m=.055, sill=.42):
    """The four panes of an office bay: two tall, two low."""
    x = w / 2
    return [(m, sill + m / 2, x - m / 2, h - m), (x + m / 2, sill + m / 2, w - m, h - m), (m, m, x - m / 2, sill - m / 2), (x + m / 2, m, w - m, sill - m / 2)]


def curtain_wall(w, h, m=.055, sill=.42):
    flat('rubber', '#121314', .1)
    frame('rubber', .03, .03, w - .03, h - .03, .04, .035, .02, 0)
    box('rubber', (w / 2, .045, h / 2), (.075, .02, h), bevel=0, turn=True)
    box('rubber', (w / 2, .045, sill), (w, .02, .075), bevel=0)
    frame('alu', 0, 0, w, h, m, 0, .09, .008)
    box('alu', (w / 2, .036, h / 2), (m, .09, h - 2 * m), bevel=.008, turn=True)
    for x in (w * .25 + m / 4, w * .75 - m / 4):
        box('alu', (x, .040, sill), (w / 2 - m * 1.5, .08, m), bevel=.008)


def blinds(r, mat, x0, z0, x1, z1, y, drop, slope=0.0, gone=.05):
    """Slats on two cords; `drop`: how far it hangs, `slope`: one cord let go."""
    n = int((z1 - z0) * drop / .034)
    for i in range(n):
        if r.random() < gone:
            continue
        k = i / max(1, n - 1)
        z = z1 - .02 - i * .034
        a = slope * k ** 2 + r.normal(0, .010) + (r.normal(0, .12) if r.random() < .06 else 0)
        box(mat, ((x0 + x1) / 2 + r.normal(0, .003), y + r.uniform(0, .004), z + slope * k ** 2 * .22), ((x1 - x0) * .98, .028, .0025), rot=(.75 + r.normal(0, .10), -a, 0), bevel=0)
    for x in (.18, .82):
        rod('cord', [(x0 + (x1 - x0) * x, y - .016, z1), (x0 + (x1 - x0) * x, y - .016, z1 - n * .034)], .003, 5, 0)


@item('windows', 1.5, 1.7)
def office_2(w, h, r):
    """Blinds that nobody straightens any more."""
    metal('alu', '#6f7276', .10, .55, .5)
    glass('glass', .40, .20, ('#0e1317', '#46515a'))
    cloth('slat', '#a39d90', .5)
    flat('cord', '#5a564d')
    room(w, h)
    curtain_wall(w, h)
    a, b, c, d = LIGHTS(w, h)
    blinds(r, 'slat', *a, .115, 1.0, -.02)
    blinds(r, 'slat', *b, .115, .62, .30, .10)
    for p in (a, b, c, d):
        pane('glass', p, .05)


@item('windows', 1.5, 1.7)
def office_3(w, h, r):
    """Toughened glass, shattered: one light gone, one crazed."""
    metal('alu', '#6a6d71', .16, .55, .55)
    glass('glass', .6, .70, ('#0e1317', '#46515a'))
    glass('splinter', .45, .66, ('#12171b', '#5a656d'), edge=False)
    room(w, h, fade=1.1)
    box('thing', (1.0, 1.0, .25), (.9, .5, .75), bevel=.01)
    curtain_wall(w, h)
    a, b, c, d = LIGHTS(w, h)
    cracked(r, 'splinter', a, (.42, 1.12), 15, .05, .75)
    shards(r, 'splinter', b, .05, (.05, .45), 15, .25)
    pane('glass', c, .05)
    cracked(r, 'splinter', d, (1.05, .20), 9, .05)


@item('windows', 1.5, 1.7)
def office_4(w, h, r):
    """Empty: frame, dark, a ceiling panel hanging inside."""
    metal('alu', '#62656a', .22, .5, .6)
    glass('splinter', .6, .66, ('#12171b', '#4a545c'), edge=False)
    room(w, h, 2.0, fade=.95)
    dark('panel', '#6b675e', 1.0)
    flat('cord', '#2a2826')
    box('panel', (.45, .75, 1.42), (.6, .6, .02), rot=(.35, .75, .3), bevel=.004)
    box('thing', (1.15, 1.2, .35), (.7, .6, .72), bevel=.01)
    rod('cord', [(1.02, .5, 1.75), (1.0, .5, 1.45), (1.06, .5, 1.25), (1.0, .5, 1.12)], .006, 6)
    rod('cord', [(1.12, .6, 1.75), (1.16, .6, 1.5), (1.10, .6, 1.36)], .006, 6)
    curtain_wall(w, h)
    for p, q in zip(LIGHTS(w, h), ((.02, .14), (.02, .10), (.05, .5), (.03, .3))):
        shards(r, 'splinter', p, .05, q, 11, .5)


def balcony(mat, w, h):
    """Balcony door on the left, window over a solid panel on the right. Returns (door light, door panel, window light)."""
    dark('seal', '#0b0a09', 0)
    frame(mat, 0, 0, w, h, .055, 0, .08, .008, bottom=.05)
    x = .78
    box(mat, (x, .035, h / 2), (.06, .07, h - .10), bevel=.008, turn=True)
    return x


@item('windows', 1.6, 2.3)
def balcony_1(w, h, r):
    """Balcony door and window, whole, net curtain behind."""
    painted('frame', '#98948a', '#77705f', .22, .7, .4, False)
    painted('panel', '#8b867a', '#77705f', .25, .8, .35, False)
    metal('handle', '#55565a', .3, .5)
    glass('glass', .7, .55)
    cloth('curtain', '#7a7264', .4)
    room(w, h)
    f = folds(r, 9, .025)
    sheet('curtain', .85, .8, w - .04, h - .03, lambda u, v: (f(u, v)[0], .15 + f(u, v)[1], 0), 90, 12)
    x = balcony('frame', w, h)
    x0, z0, x1, z1 = sash('frame', .055, .05, x - .03, h - .055, .012, .075)
    box('frame', ((x0 + x1) / 2, .035, .78), (x1 - x0, .045, .07), bevel=.007)
    box('panel', ((x0 + x1) / 2, .042, (z0 + .745) / 2), (x1 - x0, .012, .745 - z0), bevel=0)
    frame('panel', x0 + .06, z0 + .06, x1 - .06, .69, .022, .028, .012, .008)
    pane('glass', (x0, .815, x1, z1))
    box('handle', (x1 + .036, -.004, 1.08), (.028, .012, .16), bevel=.005, turn=True)
    rod('handle', [(x1 + .036, -.012, 1.10), (x1 + .036, -.045, 1.10), (x1 - .06, -.045, 1.095)], .010, 8, 1)
    box('panel', ((x + w) / 2, .05, .42), (w - x - .06, .02, .74), bevel=.004)
    box('frame', ((x + w) / 2, .036, .80), (w - x - .085, .07, .06), bevel=.008)
    pane('glass', sash('frame', x + .03, .83, w - .055, h - .055, .012))


@item('windows', 1.6, 2.3)
def balcony_2(w, h, r):
    """Smashed: the door hangs open, a torn curtain is out in the wind."""
    painted('frame', '#7f7869', '#6d5a43', .58, .6, .3)
    painted('panel', '#776f60', '#6d5a43', .5, .75, .3)
    glass('splinter', .55, .60, ('#1a2026', '#59646c'), edge=False)
    cloth('curtain', '#8a7f6b', .6)
    room(w, h, 1.9, fade=1.0)
    box('thing', (.25, 1.6, 1.0), (.5, .4, 1.9), bevel=.01)
    x = balcony('frame', w, h)
    # the leaf, opened inwards: seen narrower, darker
    for o in door_leaf('frame', 'panel', .62, h - .11):
        o.location = V((.06, .07, .05)) + (o.location @ rot_z(.62))
        o.rotation_euler.z += .62
    box('panel', ((x + w) / 2, .05, .42), (w - x - .06, .02, .74), bevel=.004)
    box('frame', ((x + w) / 2, .036, .80), (w - x - .085, .07, .06), bevel=.008)
    p = sash('frame', x + .03, .83, w - .055, h - .055, .012)
    shards(r, 'splinter', p, reach=(.08, .5), drop=.3)
    n = lambda *q: noise.noise(q)
    edge = r.random(40)

    def hang(u, v):
        d = 1 - v
        fold = .040 * (.35 + .9 * d) * math.sin(u * 21 + 4 * n(u * 2, v * 1.2, 3) + 2.5 * d) + .05 * n(u * 3, v * 2.5, 9) * d
        x = .30 * d ** 1.5 + .06 * math.sin(d * 6) * d + .08 * (u - .5) * d + .03 * n(u * 2, v * 3, 1)
        return x, .02 - .13 * (1 - math.exp(-d * 4)) + fold, -.10 * u * d + .05 * math.sin(d * 5 + u * 3)

    def rag(u, v):
        hem = .05 + .16 * float(np.interp(u * 39, range(40), edge)) + .30 * max(0, 1 - abs(u - .38 - .1 * v) / .05) + .16 * max(0, 1 - abs(u - .74) / .04)
        return v > hem and not (abs(u - .52 - .12 * (v - .6)) < .035 * math.sin(max(0, min(1, (v - .42) / .3)) * math.pi))
    sheet('curtain', .42, .50, .98, 2.24, hang, 110, 150, rag)


def rot_z(a):
    from mathutils import Matrix
    return Matrix.Rotation(-a, 3, 'Z')


def door_leaf(mat, panel, w, h):
    out = frame(mat, 0, 0, w, h, .08, 0, .045, .007)
    out.append(box(mat, (w / 2, .0225, .74), (w - .16, .045, .07), bevel=.007))
    out.append(box(panel, (w / 2, .025, .40), (w - .16, .012, .62), bevel=0))
    return out


def frosted(name, dirt):
    return glass(name, dirt, .93, ('#4b5251', '#6a716f'), '#59523f')


@item('windows', .6, .6)
def bath_1(w, h, r):
    painted('frame', '#98948a', '#77705f', .25, .75, .4, False)
    frosted('glass', .8)
    pane('glass', casement('frame', w, h, 1, bar=False)[0])


@item('windows', .6, .6)
def bath_2(w, h, r):
    painted('frame', '#7a7061', '#6d5a43', .6, .7, .3)
    frosted('glass', .8)
    frosted('splinter', .5)
    room(w, h, .6, fade=2)
    p = casement('frame', w, h, 1, bar=False)[0]
    shards(r, 'splinter', p, reach=(.25, .75), n=9, drop=.2)


# shopfronts -----------------------------------------------------------------
def pillar_frame(mat, w, h, m=.09, top=.12, foot=.10):
    dark('seal', '#0b0a09', 0)
    frame(mat, 0, 0, w, h, m, 0, .10, .010, bottom=foot, top=top)


@item('fronts', 4.2, 2.5)
def shop_1(w, h, r):
    """The shutter is down; somebody has been at its corner with a bar."""
    metal('frame', '#5f6062', .45, .3, .6)
    metal('slat', '#7b7e80', .52, .35, .55, .75)
    metal('box', '#6c6e70', .38, .35, .6)
    metal('hasp', '#3f3b38', .6, .3)
    glass('glass', .7, .5)
    room(w, h, 1.6, fade=1.3)
    pane('glass', (.1, .1, 2.9, 2.1), .16)
    frame('frame', 0, 0, w, h, .09, 0, .12, .010, bottom=.03, top=.05)
    box('box', (w / 2, .03, h - .19), (w - .06, .14, .30), bevel=.012)
    dents = [(r.uniform(.05, .95), r.uniform(.1, .9), r.uniform(.10, .28), r.uniform(.010, .035)) for _ in range(9)] + [(.33, .22, .30, .05), (.70, .36, .24, .05)]
    H = h - .36
    pitch = .088

    def slats(u, v):
        x, z = (u * (w - .18)), v * H
        t = (z / pitch) % 1
        y = .075 - .017 * math.sin(math.pi * min(1, t / .82)) ** .7 if t < .82 else .078
        for a, b, q, d in dents:
            k = ((u - a) * (w - .18) / q) ** 2 + ((v - b) * H / q) ** 2
            y += d * math.exp(-k * 1.6) * (1 if d > .012 else -1)
        # the bent corner: slats dragged out and up, the lowest the most
        c = max(0, (u - .66) / .34) ** 1.5 * max(0, 1 - v / .42) ** 1.35
        lift = .62 * c + .02 * math.sin(u * 40) * c
        droop = -.012 * math.sin(u * math.pi) * (1 - v)
        return -.05 * c, y - .10 * min(1, c * 2.2) - .02 * math.sin(v * 60 + u * 8) * c, lift + droop
    sheet('slat', .09, .015, w - .09, .015 + H, slats, 100, 340, smooth=45)
    rail = [(.10 + (w - .20) * u, .05 - .12 * min(1, max(0, (u - .66) / .34) ** 1.5 * 2.2), .035 + .60 * max(0, (u - .66) / .34) ** 1.5) for u in np.linspace(0, 1, 30)]
    rod('frame', rail, .020, 8, 0)
    box('hasp', (.55, .035, .10), (.16, .03, .07), bevel=.008)
    box('hasp', (.55, .015, .055), (.06, .035, .075), bevel=.008)


def shelf_unit(mat, at, w, h, d, rot, goods=None, r=None):
    """A shop shelf as five boards, moved as one."""
    from mathutils import Euler, Matrix
    M = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()
    for c, sz in [((x, 0, h / 2), (.03, d, h)) for x in (-w / 2, w / 2)] + [((0, 0, h * k), (w, d, .03)) for k in (.03, .34, .65, .97)]:
        p = M @ V(c)
        box(mat, tuple(p), sz, rot, .004)
    if goods:
        for k in (.03, .34, .65):
            for x in np.arange(-w / 2 + .12, w / 2 - .1, .17):
                if r.random() < .5:
                    q = r.uniform(.10, .22)
                    box(goods, tuple(M @ V((x, -.02, h * k + .015 + q / 2))), (r.uniform(.09, .14), .12, q), rot, .004)


def shopfront(mat, w, h, cols, sill=.42, head=1.98, m=.06, door=None):
    """Posts at `cols`, a panelled foot, a transom. Returns the panes, left to right, low ones then the fanlights."""
    pillar_frame(mat, w, h, .08, .09, .05)
    xs = [.08] + cols + [w - .08]
    low, high = [], []
    for x in cols:
        box(mat, (x, .045, h / 2), (m, .09, h - .14), bevel=.008, turn=True)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        a, b = a + (m / 2 if i else 0), b - (m / 2 if i < len(xs) - 2 else 0)
        box(mat, ((a + b) / 2, .048, head), (b - a, .08, m), bevel=.008)
        high.append((a, head + m / 2, b, h - .09))
        if i != door:
            box(mat, ((a + b) / 2, .048, sill), (b - a, .08, m), bevel=.008)
            box('foot', ((a + b) / 2, .065, (sill + .02) / 2), (b - a, .02, sill - .03), bevel=0)
            low.append((a, sill + m / 2, b, head - m / 2))
        else:
            low.append((a, .05, b, head - m / 2))
    return low, high


def shop_leaf(mat, x0, x1, z1, hinge, angle, y=.05):
    """A glazed shop door, turned about its hinge; positive opens inwards. Returns (matrix, pane outline)."""
    from mathutils import Matrix
    lw = x1 - x0 - .01
    parts = frame(mat, 0, 0, lw, z1 - .06, .07, 0, .045, .007, bottom=.16)
    parts.append(box('grip', (lw - .10, -.04, 1.02), (.028, .028, .5), bevel=.006, turn=True))
    if hinge == 'right':
        for o in parts:
            o.location.x = lw - o.location.x
    M = Matrix.Translation((x0 if hinge == 'left' else x1, y, .055)) @ Matrix.Rotation(angle if hinge == 'left' else -angle, 4, 'Z') @ (Matrix() if hinge == 'left' else Matrix.Translation((-lw, 0, 0)))
    return parts, M, (.07, .16, lw - .07, z1 - .13)


def turn(objs, M):
    import bpy
    bpy.context.view_layer.update()
    for o in objs:
        o.matrix_world = M @ o.matrix_world


def made(f, *a, **k):
    """The objects a call makes."""
    import bpy
    old = set(bpy.data.objects)
    f(*a, **k)
    return [o for o in bpy.data.objects if o not in old]


@item('fronts', 4.2, 2.5)
def shop_2(w, h, r):
    """Looted: the windows out, the door ajar, a shelf on its side in the dark."""
    painted('frame', '#6a6256', '#4d4238', .45, .6, .35)
    painted('foot', '#7c776c', '#5d5145', .45, .8, .25)
    metal('grip', '#6b6b69', .3, .4)
    glass('splinter', .6, .60, ('#1a2026', '#59646c'), edge=False)
    dark('shelf', '#6e655a', .75)
    dark('goods', '#857a69', .8)
    room(w, h, 2.2, '#544c43', .95)
    shelf_unit('shelf', (.95, 1.35, .32), 1.5, 1.7, .4, (0, 1.22, .25), 'goods', r)
    shelf_unit('shelf', (2.35, 1.9, 0), 1.0, 1.75, .35, (0, 0, 0), 'goods', r)
    for i in range(9):
        q = r.uniform(.10, .24)
        box('goods', (r.uniform(.3, 2.8), r.uniform(.4, .8), .45 + q / 2 - r.uniform(0, .1)), (q * 1.3, .15, q), (0, r.uniform(-.6, .6), r.uniform(0, 1)), .005)
    low, high = shopfront('frame', w, h, [1.52, 2.98], door=2)
    shards(r, 'splinter', low[0], .05, (.04, .26), 21, .30)
    shards(r, 'splinter', low[1], .05, (.03, .34), 19, .35)
    cracked(r, 'splinter', high[0], (.75, 2.2), 11, .05)
    shards(r, 'splinter', high[1], .05, (.1, .7), 11, .3)
    pane('splinter', high[2], .05)
    a, b = low[2][0], low[2][2]
    parts, M, p = shop_leaf('frame', a, b, low[2][3], 'right', .85)
    parts += made(shards, r, 'splinter', p, .022, (.05, .45), 13, .2)
    turn(parts, M)


@item('fronts', 4.2, 2.5)
def shop_3(w, h, r):
    """Boarded with whatever sheets there were."""
    painted('frame', '#6f7275', '#5a5047', .35, .6, .4, False)
    painted('foot', '#77736a', '#5d5145', .45, .8, .25)
    wood('ply', '#85745a', .5, calm=.8)
    wood('ply2', '#6d6151', .65, calm=.7)
    wood('ply3', '#8c8068', .6, calm=.8)
    wood('batten', '#5b4e3d', .4)
    metal('screw', '#3d3936', .6)
    glass('glass', .7, .45)
    glass('splinter', .6, .5, edge=False)
    room(w, h, 1.4, fade=1.6)
    low, high = shopfront('frame', w, h, [1.42, 2.80], sill=.36)
    for i, p in enumerate(low):
        shards(r, 'splinter', p, .05, (.05, .5), 13, .3) if i != 1 else pane('glass', p, .05)
    for p in high:
        pane('glass', p, .05)
    boards = [('ply', .74, 1.17, 1.24, 1.70, .012, -.012), ('ply2', 2.06, 1.24, 1.22, 1.62, -.035, -.020), ('ply3', 3.38, 1.08, 1.16, 1.42, .025, -.012), ('ply2', 3.46, 2.02, 1.05, .52, -.05, -.030), ('batten', 1.42, 1.72, 2.55, .12, .055, -.036), ('batten', 1.55, .72, 2.35, .11, -.03, -.036)]
    for m, x, z, a, b, t, y in boards:
        thin = m == 'batten'
        # plywood grain runs up the sheet
        o = box(m, (x, y, z), (a, .018, b) if thin else (b, .012, a), rot=(0, t if thin else t + math.pi / 2, 0), bevel=.003, warp=.006, cuts=10)
        for u in ((-.47, .47) if thin else (-.46, 0, .46)):
            for v in ((0,) if thin else (-.46, -.1, .30, .46)):
                if r.random() < .85:
                    dx, dz = u * a, v * b
                    disc('screw', (x + dx * math.cos(t) + dz * math.sin(t), y - .016, z - dx * math.sin(t) + dz * math.cos(t)), .008, .008, 7)
    # one corner of the middle sheet has been prised off
    poly('seal', [(2.42, .44), (2.70, .44), (2.70, .66)], -.032, .002)


# The words of the street in each of the game's languages. A sign: its letters, then how they sit on its board (x: where the
# first stands, None: centred; skip: fallen off; tilt: hanging crooked).
WORDS = {
    'en': dict(
        closed=[('CLOSED', 60), ('UNTIL FURTHER', 34), ('NOTICE', 34)], warning=[('WARNING', 64), ('INFECTED AREA', 32)], missing=[('MISSING', 70)],
        water=[('NO WATER', 60), ('NO POWER', 40)], news='LAST EDITION', empty=[('EMPTY', 54)],
        sign_1=('GROCER', dict(x=None, gap=.045)), sign_2=('PHARMACY', dict(gap=.055, skip=(2, 6), tilt={4: .16})),
        sign_3=('BAKERY', dict(gap=.07, x=.42, skip=(5,))), sign_4=('BARBER', dict(gap=.09)),
        sign_5=('DINER', dict(gap=.24, skip=(2,), tilt={3: .38, 1: -.05})), sign_6=('STATIONERY', dict(gap=.02, x=.24, skip=(9,)))),
    'tr': dict(
        closed=[('KAPALIYIZ', 60), ('İKİNCİ BİR', 34), ('EMRE KADAR', 34)], warning=[('DİKKAT', 64), ('SALGIN BÖLGESİ', 32)], missing=[('KAYIP', 70)],
        water=[('SU YOK', 60), ('ELEKTRİK YOK', 40)], news='SON HABER', empty=[('BİNA BOŞ', 54)],
        sign_1=('BAKKAL', dict(x=None, gap=.045)), sign_2=('ECZANE', dict(gap=.16, skip=(2, 5), tilt={4: .16})),
        sign_3=('FIRIN', dict(gap=.10, x=.55, skip=(4,))), sign_4=('BERBER', dict(gap=.09)),
        sign_5=('LOKANTA', dict(gap=.11, skip=(3,), tilt={5: .38, 1: -.05})), sign_6=('KIRTASİYE', dict(gap=.05, x=.42, skip=(8,)))),
}
LANGS = tuple(WORDS)
SAY = dict(WORDS['en'])


def notice(r, lines, w=300, h=400, paper=(158, 152, 136), ink=(46, 44, 42)):
    im = Image.new('RGBA', (w, h), (*paper, 255))
    d = ImageDraw.Draw(im)
    y = 40
    for t, size in lines:
        f = font(size)
        while d.textlength(t, f) > w - 24:
            size -= 2
            f = font(size)
        d.text((w // 2, y), t, (*ink, 255), f, anchor='ma')
        y += int(size * 1.35)
    while y < h - 30:
        d.line([(34, y), (w - r.integers(34, 110), y)], tuple(int(q * .6 + 40) for q in ink) + (255,), 6)
        y += 20
    return torn(r, im, .025)


@item('fronts', 4.2, 2.5)
def shop_4(w, h, r):
    """Shut the ordinary way, and never opened again."""
    metal('frame', '#6d6e6e', .22, .6, .5)
    painted('foot', '#6f6b63', '#5d5145', .3, .85, .3)
    metal('grip', '#7b7b78', .3, .4)
    glass('glass', .66, .32, ('#0e1216', '#3f4951'), street=2.1)
    dark('shelf', '#7a7064', .7)
    dark('goods', '#94887a', .7)
    room(w, h, 1.8, '#5a5248', .85)
    shelf_unit('shelf', (.75, 1.5, 0), 1.2, 1.7, .35, (0, 0, 0), 'goods', r)
    shelf_unit('shelf', (3.5, 1.5, 0), 1.1, 1.7, .35, (0, 0, .1), 'goods', r)
    low, high = shopfront('frame', w, h, [1.62, 2.58], door=1)
    for p in high:
        pane('glass', p, .05, r.uniform(-.004, .004))
    pane('glass', low[0], .05)
    pane('glass', low[2], .05)
    parts, M, p = shop_leaf('frame', low[1][0] + .005, low[1][2] - .005, low[1][3], 'left', 0, .02)
    parts += [pane('glass', p, .022)]
    turn(parts, M)
    paper(r, 'n1', notice(r, SAY['closed']), 2.10, 1.42, .30, .40, .030, .05, .008)
    paper(r, 'n2', notice(r, SAY['warning'], paper=(150, 141, 112)), 3.02, 1.32, .30, .42, .034, -.06, .008)
    paper(r, 'n3', notice(r, SAY['missing'], 260, 340), 3.42, 1.24, .24, .32, .034, .09, .010)
    paper(r, 'n4', notice(r, SAY['water'], 300, 220), .52, 1.62, .34, .24, .034, .03, .006)
    im = newsprint(r, head=SAY['news'])
    paper(r, 'n5', torn(r, im, .04), 1.25, .72, .38, .50, .034, -.10, .010)


# doors ----------------------------------------------------------------------
def wrought(mat, x0, z0, x1, z1, y, n=4):
    """Bars with a ring between each two, as on every entrance here."""
    xs = np.linspace(x0, x1, n + 1)
    for x in xs[1:-1]:
        rod(mat, [(x, y, z0), (x, y, z1)], .009, 6, 0)
    for z in (z0 + (z1 - z0) * .30, z0 + (z1 - z0) * .70):
        box(mat, ((x0 + x1) / 2, y, z), (x1 - x0, .012, .022), bevel=.003)
    c = (z0 + z1) / 2
    q = (x1 - x0) / n * .46
    for a, b in zip(xs, xs[1:]):
        for z in (c - q * 1.05, c + q * 1.05):
            rod(mat, [((a + b) / 2 + math.cos(t) * q, y, z + math.sin(t) * q) for t in np.linspace(0, 2 * math.pi, 15)], .007, 5, 0)


def entrance(w, h, leaf=1.0, head=2.06):
    """Frame of an apartment door: a leaf, a side light, a fanlight."""
    pillar_frame('frame', w, h, .06, .06, .04)
    box('frame', (leaf, .05, (head + .04) / 2), (.05, .10, head - .04), bevel=.007, turn=True)
    box('frame', (w / 2, .05, head), (w - .12, .10, .05), bevel=.007)
    return (.06, .04, leaf - .025, head - .025), (leaf + .025, .04, w - .06, head - .025), (.06, head + .025, w - .06, h - .06)


def door_parts(w, h, low=.72):
    a = frame('leaf', 0, 0, w, h, .085, 0, .05, .008, bottom=.12)
    a.append(box('leaf', (w / 2, .025, low), (w - .17, .05, .07), bevel=.007))
    a.append(box('panel', (w / 2, .030, (low + .08) / 2), (w - .17, .012, low - .15), bevel=0))
    a += frame('panel', .13, .17, w - .13, low - .08, .022, .018, .014, .008)
    a.append(box('grip', (w - .043, -.006, 1.04), (.035, .012, .20), bevel=.004, turn=True))
    a += [rod('grip', [(w - .043, -.012, 1.06), (w - .043, -.05, 1.06), (w - .17, -.05, 1.055)], .011, 8, 1)]
    return a, (.085, low + .035, w - .085, h - .085)


def door_stuff():
    painted('frame', '#4f4a43', '#6b5140', .30, .5, .4, False)
    painted('leaf', '#5b564d', '#6b5140', .34, .5, .4, False)
    painted('panel', '#555048', '#6b5140', .36, .6, .35, False)
    metal('grip', '#8a8780', .3, .4)
    metal('iron', '#3b3835', .45, .3)


@item('fronts', 1.5, 2.4)
def door_1(w, h, r):
    """The way into a block of flats, still shut."""
    door_stuff()
    glass('glass', .7, .60)
    room(w, h, 1.2)
    a, b, c = entrance(w, h)
    pane('glass', b, .06)
    pane('glass', c, .06)
    wrought('iron', b[0], b[1], b[2], b[3], .035, 2)
    wrought('iron', c[0], c[1], c[2], c[3], .035, 7)
    parts, p = door_parts(a[2] - a[0] - .012, a[3] - a[1] - .012)
    parts.append(pane('glass', p, .035))
    parts += made(wrought, 'iron', *p, .012, 4)
    from mathutils import Matrix
    turn(parts, Matrix.Translation((a[0] + .006, .015, a[1] + .006)))
    paper(r, 'n1', notice(r, SAY['empty'], 260, 300), .52, 1.42, .22, .26, .018, .06, .006)


@item('fronts', 1.5, 2.4)
def door_2(w, h, r):
    """Broken in, then blocked from inside with what was at hand."""
    door_stuff()
    wood('plank', '#6e5f4c', .4)
    wood('plank2', '#584d3d', .4)
    metal('nail', '#4a4643', .5)
    glass('splinter', .6, .60, ('#1a2026', '#59646c'), edge=False)
    dark('ward', '#64594b', .7)
    room(w, h, 1.3, fade=1.1)
    box('ward', (.62, .55, .72), (1.05, .4, 1.35), rot=(0, .05, .10), bevel=.012)
    for z in (.42, .86):
        box('ward', (.60, .335, z), (.92, .02, .36), rot=(0, .05, .10), bevel=.010)
    a, b, c = entrance(w, h)
    shards(r, 'splinter', b, .06, (.05, .4), 11, .25)
    cracked(r, 'splinter', c, (.55, 2.2), 11, .06)
    wrought('iron', b[0], b[1], b[2], b[3], .035, 2)
    parts, p = door_parts(a[2] - a[0] - .012, a[3] - a[1] - .012)
    parts += made(shards, r, 'splinter', p, .035, (.05, .35), 13, .3)
    parts += made(wrought, 'iron', *p, .012, 4)
    from mathutils import Matrix
    # off its upper hinge: leaning into the hall, one corner on the step
    turn(parts, Matrix.Translation((a[0] + .035, .03, a[1] - .0)) @ Matrix.Rotation(.055, 4, 'Y') @ Matrix.Rotation(.42, 4, 'Z'))
    for i, (z, t, x, l, q) in enumerate([(.62, .10, .74, 1.38, .15), (1.18, -.13, .76, 1.36, .17), (1.72, .05, .73, 1.40, .14)]):
        y = -.03 - .012 * (i % 2)
        box('plank2' if i == 1 else 'plank', (x, y, z), (l, .028, q), rot=(0, -t, 0), bevel=.005, warp=.012, cuts=14)
        for s in (-1, 1):
            nails(r, 'nail', (x + s * (l / 2 - .06), z + s * (l / 2 - .06) * math.tan(t)), y - .021, 2, dz=q * .5)


@item('fronts', 1.0, 2.2)
def service_1(w, h, r):
    """Steel door of a back entrance."""
    metal('frame', '#5a5c5d', .42, .5, .6)
    metal('leaf', '#6b6e70', .55, .45, .7)
    metal('grip', '#8a8780', .3, .4)
    dark('seal', '#0b0a09', 0)
    box('seal', (w / 2, .09, h / 2), (w, .01, h), bevel=0)
    frame('frame', 0, 0, w, h, .065, 0, .09, .008, bottom=.035)
    dent = [(.30, .28, .20, .025), (.62, .60, .13, .018), (.55, .18, .16, .02), (.40, .82, .10, .010)]

    def skin(u, v):
        y = .03
        for a, b, q, d in dent:
            y += d * math.exp(-(((u - a) * .86) ** 2 + ((v - b) * 2.1) ** 2) / q ** 2 * 2)
        # two pressed panels
        for lo, hi in ((.07, .40), (.62, .94)):
            e = min(u - .13, .87 - u, (v - lo) * 2.4, (hi - v) * 2.4)
            y += .010 * max(0, min(1, e / .025))
        return 0, y, 0
    sheet('leaf', .071, .042, w - .071, h - .071, skin, 80, 180, smooth=50)
    for i in range(7):
        box('leaf', (w / 2, .028, 1.05 + i * .035), (.44, .022, .022), rot=(.7, 0, r.normal(0, .015)), bevel=.003)
    frame('leaf', .25, 1.02, .75, 1.30, .025, .012, .03, .005)
    box('grip', (.845, .018, 1.00), (.045, .014, .22), bevel=.005, turn=True)
    rod('grip', [(.845, .015, 1.03), (.845, -.03, 1.03), (.72, -.03, 1.025)], .011, 8, 1)
    for z in (.30, 1.1, 1.9):
        rod('frame', [(.068, .012, z - .06), (.068, .012, z + .06)], .013, 8, 0)
    box('frame', (.845, .012, 1.32), (.10, .02, .06), bevel=.006)


# signs ----------------------------------------------------------------------
FONTS = {'plain': '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf', 'serif': '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', 'round': '/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf',
         'wide': '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'}


def letters(text, mat, w, z, cap, y, thick, face='plain', gap=.05, skip=(), ghost=None, tilt=None, bevel=.004, x=None, shift=0.0):
    """Raised or painted letters, `cap` high, centred; `skip`: fallen off, leaving `ghost` on the board."""
    import bpy
    import bmesh
    from bl_tools import put
    f = ImageFont.truetype(FONTS[face], 1000)
    box_ = f.getbbox('H', anchor='ls')
    k = cap / -box_[1]
    adv = [f.getlength(c) * k + gap for c in text]
    at = (x if x is not None else (w - sum(adv) + gap) / 2) + shift
    bf = bpy.data.fonts.load(FONTS[face], check_existing=True)
    for i, (c, a) in enumerate(zip(text, adv)):
        here, at = at, at + a
        m, t = (ghost, .0008) if i in skip else (mat, thick)
        if m is None or c == ' ':
            continue
        cu = bpy.data.curves.new('t', 'FONT')
        cu.body, cu.font, cu.size, cu.extrude, cu.resolution_u = c, bf, 1, 0, 6
        o = bpy.data.objects.new('t', cu)
        bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(o)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        # Blender sizes a font by its own box, so measure the letter against the drawn one
        want = f.getbbox(c, anchor='ls')
        ys = [v.co.y for v in bm.verts]
        q = (want[3] - want[1]) * k / (max(ys) - min(ys))
        for v in bm.verts:
            v.co = V((v.co.x * q, 0, v.co.y * q))
        r_ = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
        for v in r_['geom']:
            if isinstance(v, bmesh.types.BMVert):
                v.co.y = -t
        put(bm, m, (here, y, z), (0, (tilt or {}).get(i, 0), 0), 30, bevel if t > .01 else 0)


def board(mat, w, h, y=.02, edge=.035, rim='rim'):
    box(mat, (w / 2, y + .01, h / 2), (w - .01, .02, h - .01), bevel=0)
    frame(rim, 0, 0, w, h, edge, 0, .05, .008)


@item('fronts', 4.0, .65)
def sign_1(w, h, r):
    """The grocer: paint on tin, by hand, thirty summers ago."""
    metal('rim', '#5c5a57', .5, .4)
    painted('tin', '#8d8468', '#5a4334', .42, .5, .3, False)
    painted('ink', '#38424d', '#857c64', .50, .4, .3, False)
    painted('ink2', '#6b4a40', '#857c64', .50, .4, .3, False)
    board('tin', w, h)
    text, how = SAY['sign_1']
    letters(text, 'ink2', w, .155, .34, .0195, .0010, 'serif', shift=.015, **how)
    letters(text, 'ink', w, .165, .34, .0185, .0012, 'serif', **how)
    for x in (.40, 3.60):
        poly('ink', [(x + math.cos(t) * .13, h / 2 + math.sin(t) * .13) for t in np.linspace(0, 2 * math.pi, 8, False)], .0185, .001)


@item('fronts', 4.0, .65)
def sign_2(w, h, r):
    """The pharmacy: box letters, two of them on the pavement by now."""
    metal('rim', '#6a6b6b', .3, .4)
    painted('tin', '#a09c90', '#6a6257', .22, .75, .4, False)
    metal('letter', '#4d5a63', .30, .4, .5)
    flat('ghost', '#7d786c', .1, 0)
    flat('hole', '#141312')
    board('tin', w, h)
    text, how = SAY['sign_2']
    letters(text, 'letter', w, .13, .38, .018, .055, 'plain', ghost='ghost', bevel=.007, **how)


@item('fronts', 4.0, .65)
def sign_3(w, h, r):
    """The baker: a light box, its face cracked open on the dead tubes."""
    metal('rim', '#54504b', .45, .4)
    painted('face', '#a29778', '#8d8468', .12, .7, .5, False)
    painted('ink', '#594433', '#9a9074', .34, .4, .4, False)
    painted('back', '#8d8a82', '#5a4334', .25, .7, .3, False)
    flat('tube', '#a9aba6', .8)
    metal('cap', '#77746e', .3)
    dark('seal', '#0b0a09', 0)
    box('back', (w / 2, .15, h / 2), (w, .02, h), bevel=0)
    for z in (.20, .45):
        rod('tube', [(2.35, .11, z), (3.75, .11, z)] if z < .3 else [(2.45, .11, z), (3.15, .11, z), (3.72, .10, z - .14)], .019, 10, 0)
        box('cap', (2.36, .11, z), (.05, .05, .05), bevel=.005)
    hole = [(2.62, .035), (2.70, .20), (2.58, .30), (2.80, .40), (2.95, .615), (3.52, .615), (3.42, .47), (3.60, .36), (3.45, .22), (3.55, .035)]
    poly('face', [(.03, .03), hole[0], hole[1], hole[2], hole[3], hole[4], (.03, .615)], .020, .006)
    poly('face', [hole[9], (w - .03, .03), (w - .03, .615), hole[5], hole[6], hole[7], hole[8]], .020, .006)
    text, how = SAY['sign_3']
    letters(text, 'ink', w, .14, .37, .0195, .0015, 'round', **how)
    frame('rim', 0, 0, w, h, .035, 0, .16, .008)


@item('fronts', 4.0, .65)
def sign_4(w, h, r):
    """The barber: stripes at both ends."""
    metal('rim', '#4c4a48', .5, .35)
    painted('tin', '#3e4953', '#6a5a4a', .36, .5, .35, False)
    painted('ink', '#a89f8b', '#3c464f', .42, .5, .35, False)
    painted('dull', '#614b47', '#3c464f', .42, .5, .35, False)
    board('tin', w, h)
    text, how = SAY['sign_4']
    letters(text, 'ink', w, .16, .33, .0195, .0012, 'wide', **how)
    for x0 in (.06, w - .50):
        for i in range(6):
            a = x0 + i * .075
            poly('ink' if i % 2 else 'dull', [(a, .035), (a + .065, .035), (a + .105, .615), (a + .04, .615)], .0195, .001)


@item('fronts', 4.0, .65)
def sign_5(w, h, r):
    """The diner: wooden board, tin letters gone to rust, one hanging."""
    wood('plank', '#5a4a39', .4)
    metal('rim', '#4b4744', .55, .3)
    metal('letter', '#8a8272', .56, .45)
    flat('ghost', '#7a6650', .05, 0)
    metal('nail', '#4a4643', .5)
    for i in range(4):
        box('plank', (w / 2, .025 + .003 * (i % 2), .085 + .16 * i), (w - .02, .024, .152), bevel=.005, warp=.006, cuts=16)
    frame('rim', 0, 0, w, h, .03, 0, .05, .007)
    text, how = SAY['sign_5']
    letters(text, 'letter', w, .15, .34, .012, .030, 'serif', ghost='ghost', bevel=.005, **how)
    for x in (.12, 1.35, 2.65, 3.88):
        nails(r, 'nail', (x, h / 2), .006, 4, dz=.16)


@item('fronts', 4.0, .65)
def sign_6(w, h, r):
    """The stationer: painted panel, a sheet of it torn away."""
    metal('rim', '#5e5f60', .4, .4)
    painted('tin', '#7d8184', '#5a4334', .34, .6, .35, False)
    painted('ink', '#2f3238', '#777b7e', .44, .5, .35, False)
    painted('back', '#4e463c', '#5a4334', .5, .5, .1)
    metal('strut', '#5a5148', .6)
    box('back', (w / 2, .07, h / 2), (w, .02, h), bevel=0)
    for x in (.4, 1.4, 2.4, 3.4):
        box('strut', (x, .05, h / 2), (.04, .03, h), bevel=.004, turn=True)
    poly('tin', [(.02, .02), (3.30, .02), (3.42, .20), (3.36, .34), (3.62, .47), (3.70, .63), (.02, .63)], .018, .004)
    poly('tin', [(3.44, .02), (w - .02, .02), (w - .02, .30), (3.60, .16)], .030, .004, rot=(.0, .05, 0))
    text, how = SAY['sign_6']
    letters(text, 'ink', w, .15, .32, .0175, .0012, 'plain', **how)
    frame('rim', 0, 0, w, h, .03, 0, .06, .007)


def pack_fronts():
    g, o = GAP, GAP // 2
    at = {}
    W, H = pixels('shop_1')
    for i in range(4):
        at[f'shop_{i + 1}'] = (o + (i % 2) * (W + g), o + (i // 2) * (H + g), W, H)
    y = o + 2 * (H + g)
    w, h = pixels('sign_1')
    for i in range(5):
        at[f'sign_{i + 1}'] = (o, y + i * (h + g), w, h)
    x = o + w + g
    for n in ('door_1', 'door_2', 'service_1'):
        dw, dh = pixels(n)
        at[n] = (x, y, dw, dh)
        x += dw + g
    at['sign_6'] = (o + w + g, y + pixels('door_1')[1] + g, w, h)
    assert all(a + c <= 1024 and b + d <= 1024 for a, b, c, d in at.values()), at
    return at


# pages ----------------------------------------------------------------------
PAGES = {'windows': 8, 'fronts': 9}
GAP = 8


def pack(page):
    """Shelves of pictures: {name: (x, y, w, h)} in pixels of the 1024 page."""
    if page == 'windows':
        rows = [[f'win_{i}' for i in range(1, 7)], ['win_7', 'win_8', 'office_1', 'office_2', 'office_3'], ['office_4', 'balcony_1', 'balcony_2', 'bath_1', 'bath_2']]
        at, y = {}, GAP // 2
        for row in rows:
            x, tall = GAP // 2, 0
            for n in row:
                w, h = pixels(n)
                at[n] = (x, y, w, h)
                x, tall = x + w + GAP, max(tall, h)
            assert x <= 1024
            y += tall + GAP
        return at
    return pack_fronts()


def pixels(n):
    page, w, h, _ = ITEMS[n]
    k = 1024 / PAGES[page]
    return round(w * k), round(h * k)


# Pictures with words in them are made once for each language.
SPOKEN = {'shop_4', 'door_1', *(f'sign_{i}' for i in range(1, 7))}


def raw(n, lang):
    return f'{RAW}/{n}-{lang}.npy' if n in SPOKEN else f'{RAW}/{n}.npy'


def render(n):
    page, w, h, f = ITEMS[n]
    for lang in LANGS if n in SPOKEN else LANGS[:1]:
        SAY.update(WORDS[lang])
        reset()
        f(w, h, np.random.default_rng(sum(map(ord, n)) * 7))
        np.save(raw(n, lang), shoot(n, w, h, *pixels(n)))


def page(name):
    at = pack(name)
    if any(n in SPOKEN for n in at):
        for lang in LANGS:
            lay(f'{name}-{lang}', name, at, lang)
    else:
        lay(name, name, at, LANGS[0])


def lay(file, name, at, lang):
    """Puts the renders on their page and grows each edge into the gap, so mipmaps never pull in a neighbour."""
    img = np.zeros((1024, 1024, 6), np.float32)
    img[..., :3], img[..., 3:] = np.array(L('#4a4743')), (.5, .5, 0)
    who = np.full((1024, 1024), 1e9)
    yy, xx = np.mgrid[0:1024, 0:1024]
    meta = {}
    for n, (x, y, w, h) in at.items():
        p = raw(n, lang)
        if not os.path.exists(p):
            continue
        a = np.load(p)
        cx, cy = np.clip(xx, x, x + w - 1), np.clip(yy, y, y + h - 1)
        d = np.maximum(abs(xx - cx), abs(yy - cy))
        m = (d < who) & (d <= 24)
        img[m] = a[cy - y, cx - x][m]
        who[m] = d[m]
        meta[n] = {'x': x, 'y': y, 'w': w, 'h': h, 'mw': ITEMS[n][1], 'mh': ITEMS[n][2]}
    col = Image.fromarray((srgb(img[..., :3]) * 255 + .5).astype('uint8'))
    nrm = Image.fromarray((img[..., 3:].clip(0, 1) * 255 + .5).astype('uint8'))
    for im, k in ((col, 'col'), (nrm, 'nrm')):
        im.save(f'{WORK}/_{file}_{k}.png')
        os.replace(f'{WORK}/_{file}_{k}.png', f'{WORK}/{file}_{k}.png')
    with open(f'{WORK}/_{name}.json', 'w') as f:
        json.dump(meta, f, indent=1)
    os.replace(f'{WORK}/_{name}.json', f'{WORK}/{name}.json')


if __name__ == '__main__':
    for which in sys.argv[1:2] or ('windows', 'fronts'):
        for n in sys.argv[2:] or [n for n, i in ITEMS.items() if i[0] == which]:
            render(n)
            print(n, flush=True)
        page(which)
