"""Walls, roofs and floors indoors: python walls.py [names…] paints them, each seamless.

The picture's down is the world's down on a wall, so rain, rust and soot all run that way."""
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from tex import P, lin, mix, step, save

N = 2048
SURFACES = {}


def surface(f):
    SURFACES[f.__name__] = f
    return f


# what all of them share --------------------------------------------------------
def settle(c, target):
    """Shifts a finished colour so that its average is `target`: tints in the game rely on it."""
    return c * (lin(target) / c.mean((0, 1)))


def calm(c, hue, k):
    """Pulls every colour k of the way to one hue, its brightness kept."""
    w = np.array([.21, .72, .07])
    return mix(c, (c @ w)[..., None] * lin(hue) / (lin(hue) @ w), k)


def grain(p, wx, wy, beta=2.4):
    """Noise 0..1 stretched to about wx by wy metres: brush marks, rain, wood."""
    f = np.fft.fftfreq(p.n) * p.n / p.size
    g = np.fft.rfftfreq(p.n) * p.n / p.size
    q = (g[None, :] * wx) ** 2 + (f[:, None] * wy) ** 2
    amp = (.25 + q) ** (-beta / 2)
    amp[0, 0] = 0
    v = np.fft.irfft2(np.fft.rfft2(p.r.standard_normal((p.n, p.n))) * amp, s=(p.n, p.n))
    return np.clip(.5 + (v - v.mean()) / v.std() * .19, 0, 1)


def fall(p, source, length, width=.03):
    """What `source` lets run down the wall: thins out over `length` metres. 1 is a full stain."""
    t = np.arange(p.n) / p.ppm
    k = np.exp(-t / length) / (1 - np.exp(-p.size / length))
    a = np.fft.irfft(np.fft.rfft(source, axis=0) * np.fft.rfft(k)[:, None], n=p.n, axis=0)
    return 1 - np.exp(-np.clip(a, 0, None) / p.ppm / width)


def near(p, x, y):
    """Offsets (dx, dy) in metres from a point, the short way round."""
    s = p.size
    return (p.x - x + s / 2) % s - s / 2, (p.y - y + s / 2) % s - s / 2


def spots(p, grid, lo, hi, keep=1.0, tall=(.7, 1.5), even=False):
    """Round-ish places spread evenly, `lo` to `hi` metres in radius: depth inside (m, negative outside) and their list.
    `keep` is the share of places used; `even` keeps every other one whatever happens."""
    out, found = np.full((p.n, p.n), -9.0), []
    cell = p.size / grid
    for j in range(grid):
        for i in range(grid):
            x, y = (i + p.r.uniform(.15, .85)) * cell, (j + p.r.uniform(.15, .85)) * cell
            r, q, a = lo + (hi - lo) * p.r.random() ** 1.7, p.r.uniform(*tall), p.r.uniform(-.5, .5)
            if p.r.random() > keep and not (even and (i + j) % 2):
                continue
            dx, dy = near(p, x, y)
            u, v = dx * np.cos(a) + dy * np.sin(a), (dy * np.cos(a) - dx * np.sin(a)) / q
            out = np.maximum(out, r - np.hypot(u, v))
            found.append((x, y, r))
    return out, found


def ragged(p, big=.30, bits=((.20, .10), (.07, .045)), fine=.02):
    """Added to a depth it breaks the edge the way plaster breaks: in lumps with corners, then in crumbs."""
    a = (p.fbm(.6, 2.2) - .5) * big + (p.fbm(.05, 1.6) - .5) * fine
    for size, much in bits:
        _, _, i, n = p.cells(size, 1, warp=size * .35, wave=size)
        a += (p.per(i, n) - .5) * much
    return a


def bond(p, rows, cols, joint=.010, wobble=.012):
    """Running bond. Depth inside each brick (m, from the joint's middle), its number, count, and where in it we are (0..1)."""
    ch, cw = p.size / rows, p.size / cols
    x, y = p.x + (p.fbm(.6) - .5) * wobble, p.y + (p.fbm(1.0) - .5) * wobble * 1.6
    row = np.floor(y / ch).astype(int)
    v = y - row * ch
    row %= rows
    x = x + (row % 2) * cw / 2 + ((p.r.random(rows) - .5) * .022)[row]
    col = np.floor(x / cw).astype(int)
    u = x - col * cw
    i, n = row * cols + col % cols, rows * cols
    skew = (p.r.random((3, n)) - .5) * .004
    a = np.abs(u - cw / 2 + skew[0][i]) - (cw - joint) / 2 + .006
    b = np.abs(v - ch / 2 + skew[1][i]) - (ch - joint) / 2 + .006
    d = -(np.hypot(np.clip(a, 0, None), np.clip(b, 0, None)) + np.minimum(np.maximum(a, b), 0) - .006)
    return d, i, n, u / cw, v / ch


def stairs(p, x, y, steps, ch, cw, side=1, loose=.006):
    """A crack that climbs down a brick wall through its joints: along half a brick, down a course, now and then through one."""
    pts = [(x, y)]
    for _ in range(steps):
        dx, dy = side * cw / 2 * p.r.choice([1, 1, 1, 2]), ch * p.r.choice([1, 1, 2])
        if p.r.random() > .2:
            pts += [(x + dx * .5, y + p.r.normal(0, loose)), (x + dx + p.r.normal(0, loose), y), (x + dx + p.r.normal(0, loose), y + dy * .5)]
        x, y = x + dx, y + dy
        pts.append((x, y))
    return [pts]


def cracks(p, lines, wide, rough=.6):
    """Lines → (how open each point is 0..1, distance to the crack in metres). They run out thin, forks thinner still."""
    im = Image.new('L', (p.n, p.n))
    pen = ImageDraw.Draw(im)
    for L in lines:
        a = np.asarray(L) * p.ppm
        top = 255 if len(a) > 14 else 170
        for q in range(len(a) - 1):
            o = np.floor(a[q] / p.n) * p.n
            for ox, oy in {(0, 0), *[(int(v[0]), int(v[1])) for v in [np.floor(a[q + 1] / p.n) * p.n - o]]}:
                pen.line([tuple(a[q] - o - (ox, oy)), tuple(a[q + 1] - o - (ox, oy))], fill=int(top * (1 - .75 * (q / len(a)) ** 1.5)))
    v = np.pad(np.asarray(im), p.n // 8, mode='wrap')
    far, at = nd.distance_transform_edt(v == 0, return_indices=True)
    k = slice(p.n // 8, -(p.n // 8))
    thin = v[at[0], at[1]][k, k] / 255
    far = far[k, k] / p.ppm
    w = wide * thin * (.35 + 1.3 * p.fbm(.4))
    return step(w, w * .4, far + (p.fbm(.03) - .5) * wide * rough) * step(.1, .4, thin), far


def clouds(p, c, much=.3, wave=.5, beta=1.9):
    return c * (1 - much / 2 + much * p.fbm(wave, beta))[..., None]


BRICKS = ['#6d4337', '#744a3b', '#5b3b35', '#7b5747', '#4b3634', '#694a40', '#7a4f3e', '#604239']


def bricks(p, i, n, u):
    """Fired clay, no two alike; some scorched at one end."""
    pal = np.array([lin(b) for b in BRICKS])
    c = calm(pal[p.r.integers(0, len(pal), n)][i], '#6f4d3f', .75) * (.76 + .54 * p.per(i, n))[..., None]
    end = np.abs(u - (p.per(i, n) > .5))
    c = mix(c, lin('#332b2b'), step(.75, .1, end + (p.fbm(.05) - .5) * .5) * (p.per(i, n) > .72) * .65)
    return c * (.74 + .52 * p.fbm(.05, 1.5))[..., None]


# walls -----------------------------------------------------------------------
@surface
def brick():
    """4 m of old brickwork: 56 courses of 16, spalled by frost, its mortar washed out, sooted and salted."""
    p = P(N, 4, 31)
    R, C = 56, 16
    d, i, n, u, v = bond(p, R, C)
    chip = np.clip(p.fbm(.07, 1.6) - .56, 0, 1) * .055 + (p.fbm(.02, 1.4) - .5) * .003
    e = d - chip
    face = step(-.0005, .0035, e)
    k = p.r.random((6, n))[:, i]
    # Faces: each set a little deeper or prouder, rough from the wire.
    skin = p.fbm(.02, 1.2)
    h = face * (.010 + (k[0] - .5) * .005 + (u - .5) * (k[1] - .5) * .005) + (skin - .5) * .0016 * face
    c = bricks(p, i, n, u)
    a, _, j, m = p.cells(.016, 1)
    pit = step(.0045, .001, a) * (p.per(j, m) > .62) * face
    h -= pit * .0022
    c = mix(c, c * .45, pit)
    # Frost takes the fired skin off: the raw clay behind it is paler and rough.
    soft = step(.42, .70, p.fbm(1.1, 2.2))
    off = step(.0, .035, p.fbm(.13, 1.8) - .80 + .26 * (k[2] > .80) + .13 * soft + (k[3] - .5) * .10) * face
    h -= off * (.005 + .006 * p.fbm(.05, 1.4))
    raw = mix(lin('#846656'), lin('#6b4f44'), p.fbm(.04, 1.3))
    c = mix(c, raw, off * .8)
    # Mortar: sandy, crumbled deep in places, patched and smeared in others.
    wash = step(.40, .72, p.fbm(.7, 2.0))
    sand = p.fbm(.015, 1.0)
    mortar = mix(lin('#777166'), lin('#575249'), p.fbm(.25, 1.8)) * (.72 + .56 * sand)[..., None]
    bed = -.001 - wash * (.004 + .012 * p.fbm(.05, 1.6)) + sand * .002
    h = np.where(face > 0, h * face + bed * (1 - face), bed)
    c = mix(mix(mortar, lin('#2f2b27'), wash * .62), c, face)
    smear = step(.68, .76, p.fbm(1.3, 2.3)) * step(.020, .004, d + (p.fbm(.05, 1.5) - .5) * .022)
    c = mix(c, lin('#7f7a70') * (.8 + .4 * sand)[..., None], smear * .75)
    h = mix(h, .0105 + sand * .001, smear * .8)
    # Bricks that fell out, or half out.
    gone = (k[4] > .986) * step(.0, .004, d + (p.fbm(.03) - .5) * .004)
    h -= gone * .035
    c = mix(c, lin('#231d1b') * (.7 + .9 * p.fbm(.04, 1.4))[..., None], gone * .92)
    # The wall moved: cracks step down through the joints.
    ch, cw = 4 / R, 4 / C
    lines = stairs(p, .5, 4 * ch, 11, ch, cw) + stairs(p, 2.25, 34 * ch, 8, ch, cw, -1) + stairs(p, 3.1, 14 * ch, 7, ch, cw)
    gap, far = cracks(p, lines, .010, 1.0)
    h -= gap * .014
    c = mix(c, lin('#1d1918'), gap * .85)
    # Soot in broad curtains, salt where the damp comes out, rain below what sticks out.
    soot = step(.44, .82, p.fbm(1.6, 2.4) * .62 + grain(p, .10, 1.2) * .38)
    c = mix(c, lin('#2d2929'), soot * .55)
    damp = step(.64, .78, p.fbm(1.0, 2.1) + (k[5] - .5) * .08)
    salt = damp * step(.40, .75, p.fbm(.05, 1.3)) * (.55 + .45 * face)
    c = mix(c, lin('#918d85'), salt * .50)
    c = mix(c, lin('#948d83'), fall(p, salt * step(.60, .8, grain(p, .03, .8)), .16, .05) * .28)
    c = c * (1 - .28 * fall(p, gone + gap * .5, .35, .02) * grain(p, .02, .5) * 1.6)[..., None]
    c = mix(c, lin('#4b443c'), step(.05, .5, p.hollow(h, ((.012, 60), (.05, 14)))) * .35)
    c = settle(c, '#6a4a3e')
    # Old brick is greyer than fired clay on its own.
    c = mix(c, (c @ np.array([.21, .72, .07]))[..., None] * lin('#c6beb6') / lin('#c0c0c0'), .32)
    return p, c, h, dict(ao=p.hollow(h) * .62, strength=1.1)


@surface
def plaster():
    """6 m of painted render on brick: hollow patches fallen away in layers (paint, render, brick), cracked, blistered, rained on."""
    p = P(N, 6, 41)
    R, C = 84, 24
    # Where it came off.
    depth, holes = spots(p, 3, .07, .20, .30, even=True)
    f = depth + ragged(p)
    g = depth + ragged(p, .34, ((.12, .08), (.05, .03)), .02)
    small, _ = spots(p, 7, .02, .08, .45)
    small = small + ragged(p, .10, ((.05, .04),), .015)
    bare = step(.02, .028, f)
    undercoat = np.maximum(step(-.075, -.069, g), step(0, .006, small))
    undercoat = np.maximum(undercoat, bare)
    # Paint: rolled on twice, faded, thin where the rain hits it.
    paint = mix(lin('#a59e91'), lin('#8d877b'), p.fbm(2.0, 2.3))
    paint = clouds(p, paint, .22, .5)
    paint = mix(paint, lin('#b0aa9d'), step(.55, .80, grain(p, .5, 1.6)) * .35)
    old = mix(lin('#7d786e'), lin('#87817a'), p.fbm(.2))
    ghost = step(.60, .66, p.fbm(.35, 1.7)) * step(.45, .7, p.fbm(2.2))
    paint = mix(paint, old, ghost * .40)
    h = (p.fbm(1.0, 2.6) - .5) * .010 + (p.fbm(.025, 1.0) - .5) * .0016 - ghost * .0006
    c = paint
    # Render under it: grey, sandy.
    sand = p.fbm(.022, 1.0)
    render = clouds(p, mix(lin('#79746b'), lin('#625e57'), p.fbm(.3)), .4, .10, 1.4) * (.8 + .4 * sand)[..., None]
    c = mix(c, render, undercoat)
    h -= undercoat * (.0022 - sand * .0014)
    # And brick under that, with crumbs of render still on it.
    d, i, n, u, v = bond(p, R, C)
    face = step(-.001, .004, d - np.clip(p.fbm(.07, 1.6) - .6, 0, 1) * .05)
    b = mix(bricks(p, i, n, u), lin('#6b645b'), .52)
    b = mix(lin('#6f6a61') * (.7 + .6 * sand)[..., None], b, face)
    stuck = step(.56, .62, p.fbm(.11, 1.6)) * .85
    b = mix(b, render * .95, stuck)
    c = mix(c, b, bare)
    low = -.018 + face * .007 * (1 - stuck) + (p.per(i, n) - .5) * .004 + stuck * .007 + sand * .002
    h = mix(h, low, bare)
    # The broken edge of the render is pale and fresh.
    lip = step(.020, .0, np.abs(f - .012)) * (1 - bare)
    c = mix(c, lin('#8d887e'), lip * .5)
    # Hollow plaster cracks round its holes, and along the courses behind it.
    lines = []
    for x, y, r in holes:
        for _ in range(p.r.integers(0, 3)):
            a = p.r.uniform(0, 2 * np.pi)
            lines += p.crack(x + np.cos(a) * r * .8, y + np.sin(a) * r * .8, a, p.r.uniform(.4, 1.3), .32, .04, .05)
    lines += stairs(p, .6, 1.2, 9, .0714 * 2, .25, 1, .022) + stairs(p, 4.9, 3.4, 9, .0714 * 2, .25, -1, .022)
    lines += p.crack(2.9, .1, 1.5, 1.9, .25, .05, .05) + p.crack(1.2, 4.9, .15, 2.4, .25, .05, .05) + p.crack(5.3, 5.2, 1.7, 1.8)
    gap, far = cracks(p, lines, .011, .8)
    a, b2, _, _ = p.cells(.24, .95, warp=.10, wave=.2)
    craze = step(.0075, .002, b2 - a) * step(.60, .74, p.fbm(1.5, 2.2)) * (1 - undercoat)
    # Paint curls back from the cracks.
    flake = step(.030, .022, far + (p.fbm(.08, 1.5) - .5) * .09) * (1 - undercoat)
    c = mix(c, render, flake * .85)
    h -= flake * .0018
    h -= gap * .009 * (1 - bare * .7) + craze * .003
    c = mix(c, lin('#2c2824'), gap * .80 * (1 - bare * .7))
    c = mix(c, lin('#4b463f'), craze * .55)
    # Blisters: the paint lets go in scabs.
    w, w2, j, m = p.cells(.055, 1, warp=.03, wave=.05)
    where = step(.56, .74, p.fbm(1.1, 2.0)) * (1 - undercoat)
    lost = (p.per(j, m) < where * .55) * step(.002, .006, w2 - w)
    puff = step(.024, .0, w) * (p.per(j, m) < where * .7)
    h += puff * .0035 - lost * .0022
    c = mix(c, render * 1.05, lost * .8)
    c = mix(c, lin('#b1aa9d'), puff * (1 - lost) * .16)
    # Rain: grey curtains, dark drips off every edge.
    veil = grain(p, .07, 1.8)
    c = mix(c, lin('#4d4841'), step(.52, .88, veil * .55 + p.fbm(2.4, 2.4) * .45) * .55)
    ledge = np.clip(np.roll(undercoat, -3, 0) - undercoat, 0, 1) + np.clip(np.roll(bare, 4, 0) - bare, 0, 1) * 1.5
    run = fall(p, ledge * step(.45, .75, grain(p, .02, .25)), .40, .012) * step(.25, .7, grain(p, .025, .9))
    c = mix(c, lin('#423c35'), run * .52 * (1 - bare * .7))
    c = mix(c, lin('#4a443b'), step(.05, .45, p.hollow(h, ((.02, 40), (.08, 10)))) * .32)
    return p, settle(c, '#8f887b'), h, dict(ao=p.hollow(h, ((.012, 45), (.05, 18), (.15, 6))) * .62, strength=1.25)


@surface
def panels():
    """6 m of precast facade: four panels of 3 m, washed-out pebbles in a smooth cast rim, stained from every joint."""
    p = P(N, 6, 51)
    wx, wy = (p.fbm(1.0) - .5) * .008, (p.fbm(1.0) - .5) * .008
    u, v = (p.x + wx) % 3, (p.y + wy) % 3
    iu, iv = np.floor((p.x + wx) / 3).astype(int) % 2, np.floor((p.y + wy) / 3).astype(int) % 2
    k = p.r.random((6, 2, 2))[:, iv, iu]
    ex, ey = np.minimum(u, 3 - u), np.minimum(v, 3 - v)
    chip = np.clip(p.fbm(.16, 1.7) - .60, 0, 1) * .16
    e = np.minimum(ex, ey) - chip
    joint = step(.016, .010, e)
    rim = step(.150, .140, np.minimum(ex, ey) + (p.fbm(.05) - .5) * .008)
    # Smooth cast concrete at the rim, stones in the field.
    c = mix(lin('#827e76'), lin('#66625c'), k[0])
    c = clouds(p, c, .34, .5)
    h = (p.fbm(.8) - .5) * .004 + (p.fbm(.02, 1.0) - .5) * .0008
    d, d2, i, n = p.cells(.026, 1.0)
    stone = step(0, .008, (d2 - d) * .5) * (1 - rim)
    tone, hue = p.per(i, n), p.per(i, n)
    pebble = mix(mix(lin('#5f5c57'), lin('#918c83'), tone ** 1.3), lin('#75675a'), step(.80, .95, hue) * .7)
    field = 1 - rim
    # Upright ribs cast into the field, their crests hammered off here and there.
    t = np.abs(((u - .15) / .15) % 1 - .5) * 2 + (p.fbm(.08, 2.0) - .5) * .08
    worn = step(.64, .70, p.fbm(.6, 1.9) * .75 + p.fbm(.10, 1.8) * .25)
    rib = step(.36, .60, t) * (1 - worn * .7) * field
    c = mix(c, c * .74, field * (1 - stone))
    c = mix(c, pebble * (.86 + .28 * k[1])[..., None], stone * (.24 + .24 * worn))
    c = c * (1 - .10 * field * (1 - rib) + .04 * rib)[..., None]
    h += field * (-.011 + stone * (.0008 + .0012 * tone)) + rib * .006
    # Chamfer, joint and the old sealant in it, split and hanging out.
    h -= step(.035, .012, e) * .005 + joint * .022
    seal = joint * step(.30, .42, p.fbm(.45, 1.8))
    h += seal * (.010 + .004 * p.fbm(.05))
    c = mix(c, lin('#8a857b'), step(.030, .018, e) * (1 - joint) * .35)
    c = mix(c, mix(lin('#191817'), mix(lin('#3b3936'), lin('#575349'), p.fbm(.25)), seal), joint)
    # Holes of the formwork ties, some plugged; rust from what was left in them.
    hole, plug, bleed = (np.zeros_like(h) for _ in range(3))
    for a in (0, 3):
        for b in (0, 3):
            for tx in (.62, 1.5, 2.38):
                for ty in (.75, 2.25):
                    dx, dy = near(p, a + tx + p.r.normal(0, .012), b + ty + p.r.normal(0, .012))
                    r = np.hypot(dx, dy) + (p.fbm(.03, 1.5) - .5) * .008 if p.r.random() < .5 else np.hypot(dx, dy)
                    m = step(.024, .019, r)
                    if p.r.random() < .38:
                        plug = np.maximum(plug, step(.036, .031, r))
                    else:
                        hole = np.maximum(hole, m)
                        bleed = np.maximum(bleed, m * (p.r.random() < .5))
                        plug = np.maximum(plug, step(.05, .03, r) * .35)
    c = mix(c, lin('#8b867c'), plug * .7)
    h = mix(h, .001, plug * .7) - hole * .030
    c = mix(c, lin('#1c1a18'), hole * .95)
    # Corners and edges knocked off, down to the steel.
    depth = np.full_like(h, -9.0)
    bars = []
    for sx, sy, r in [(3.02, 2.90, .17), (.10, 5.95, .13), (4.45, 3.03, .15), (5.93, 1.55, .12), (1.55, .05, .11), (2.2, 4.55, .10), (3.05, 4.9, .10), (4.0, 1.2, .09)]:
        dx, dy = near(p, sx, sy)
        q = p.r.uniform(.6, 1.0)
        depth = np.maximum(depth, r - np.hypot(dx * q, dy))
        if r > .105:
            o = p.r.uniform(-.03, .03)
            bars += [[(sx - .5, sy + o), (sx + .5, sy + o + .01)]] if p.r.random() < .5 else [[(sx + o, sy - .5), (sx + o - .01, sy + .5)]]
    f = depth + ragged(p, .16, ((.09, .07), (.035, .03)), .02)
    spall = step(.0, .010, f)
    broken = clouds(p, mix(lin('#8b867b'), lin('#69645c'), p.fbm(.08, 1.4)), .5, .03, 1.1)
    c = mix(c, broken, spall)
    h = mix(h, -.014 - np.clip(f, 0, .08) * .22 + (p.fbm(.05, 1.3) - .5) * .014, spall)
    far = p.far(p.draw(bars, 1))
    bar = step(.0085, .006, far) * step(.035, .05, f)
    h = np.where(bar > 0, np.maximum(h, -.014 + np.sqrt(np.clip(1 - (far / .009) ** 2, 0, 1)) * .008), h)
    c = mix(c, mix(lin('#352b27'), lin('#4c4039'), p.fbm(.03, 1.3)), bar)
    halo = step(.03, .008, far) * step(.02, .05, f) * .5
    c = mix(c, lin('#5a5049'), halo * (1 - bar))
    # Hair cracks.
    lines = p.crack(3.3, .2, 1.3, 1.5, .25) + p.crack(1.0, 3.2, 1.8, 1.6, .25) + p.crack(4.3, 4.0, .4, 1.4, .3) + p.crack(.3, 2.2, -.3, 1.2, .3) + p.crack(5.0, 5.7, -1.2, 1.3)
    gap, _ = cracks(p, lines, .010)
    gap = gap * (1 - joint)
    h -= gap * .007
    c = mix(c, lin('#2a2725'), gap * .8)
    # Water comes out of the level joints and runs: black where it stays wet, limy where it dries.
    lip = step(.03, .012, np.abs(((p.y + wy + 1.5) % 3) - 1.5))
    wet = fall(p, lip * step(.42, .85, grain(p, .10, .6)), 1.1, .0045) * step(.32, .72, grain(p, .07, 2.2))
    c = mix(c, lin('#2f2c29'), wet * .86 * (1 - joint))
    c = mix(c, lin('#a19b8f'), fall(p, lip * step(.70, .8, grain(p, .05, .5)), .35, .03) * step(.35, .7, grain(p, .02, .7)) * .50)
    c = mix(c, lin('#45413b'), step(.55, .85, p.fbm(1.8, 2.4) * .6 + grain(p, .12, 1.5) * .4) * .60)
    # Rust.
    run = fall(p, bleed + bar * .6, .38, .020) * step(.18, .6, grain(p, .015, .7))
    c = mix(c, lin('#5a483c'), run * .62)
    c = mix(c, lin('#4b463e'), step(.05, .5, p.hollow(h, ((.02, 34), (.09, 8)))) * .3)
    return p, settle(c, '#716d66'), h, dict(ao=p.hollow(h, ((.012, 40), (.05, 14), (.15, 5))) * .62, strength=1.1)


# roof ------------------------------------------------------------------------
@surface
def roof():
    """6 m of flat roof: six rolls of felt lapped and tarred, blistered, patched, puddled and dried a hundred times."""
    p = P(N, 6, 61)
    y = p.y + (p.fbm(1.4, 2.6) - .5) * .06
    s = np.floor(y).astype(int) % 6
    v = y - np.floor(y)
    # Slate grit pressed in bitumen, every roll from another year; two of them end on this stretch.
    ends, after = np.array([9, 4.2, 9, 9, 1.3, 9]), np.array([0, .34, 0, 0, -.30, 0])
    dx = np.where(ends[s] < 6, (p.x + (p.fbm(.5) - .5) * .03 - ends[s] + 3) % 6 - 3, 9)
    tone = np.array([.55, .22, .95, .40, .70, .10])[s] + after[s] * (dx > 0) * (dx < 3)
    d, _, i, n = p.cells(.013, 1)
    grit = p.per(i, n)
    felt = mix(lin('#303133'), lin('#646567'), np.clip(tone, 0, 1))
    c = felt * (.60 + .80 * grit)[..., None]
    c = clouds(p, c, .40, .30, 1.8)
    h = (p.fbm(1.8, 2.8) - .5) * .020 + step(.006, .001, d) * .0009
    # Silver paint against the sun, most of it long flaked off.
    a, b, j, m = p.cells(.07, 1, warp=.05, wave=.08)
    hold = p.fbm(1.0, 2.0) * .7 + p.fbm(.10, 1.5) * .3 + (p.per(j, m) - .5) * .10
    silver = step(.53, .56, hold) * np.array([0, .9, 0, .12, 0, .8])[s] * step(.02, .06, np.minimum(v, 1 - v) + (p.fbm(.2) - .5) * .06)
    c = mix(c, mix(lin('#77787a'), lin('#5b5c5e'), p.fbm(.25, 1.6)) * (.82 + .36 * grit)[..., None], silver * .75)
    h += silver * .0008
    # Where feet and hail rubbed the grit off, the bitumen is bare.
    rub = step(.60, .68, p.fbm(.9, 1.9) * .7 + p.fbm(.08, 1.4) * .3)
    c = mix(c, lin('#252527') * (.85 + .3 * p.fbm(.05))[..., None], rub * .75)
    h -= rub * .0009
    # Each roll lies over the one below it, and has crept into folds.
    h += step(.80, .96, v) * .003 + step(.985, .999, v) * .005
    fold = step(.022, .0, np.abs(grain(p, .35, .9, 3.0) - .5)) * step(.50, .62, p.fbm(1.0, 2.4))
    h += p.blur(fold, .008) * .007
    c = mix(c, c * 1.35, p.blur(fold, .006) * .6)
    # Hot tar pressed out of every seam.
    bleed = .012 + .055 * np.clip(p.fbm(.40, 1.8) - .32, 0, 1) + np.clip(p.fbm(.12, 1.6) - .58, 0, 1) * .30
    seam = np.where(v < .5, v, (1 - v) * 1.6)
    tar = step(bleed, bleed - .008, seam)
    tar = np.maximum(tar, step(bleed * .8, bleed * .8 - .008, np.abs(dx) + .004))
    # Patches torched on, never square to anything; the last one a long strip over a bad seam.
    ring = np.zeros_like(h)
    for px, py, w, t, a, shade in [(1.95, 1.50, .85, .55, .10, .95), (4.75, .52, .46, .66, -.14, .2), (3.45, 3.48, 1.05, .46, -.06, .05), (.45, 4.62, .52, .74, .16, .6), (4.55, 5.02, 1.9, .24, .02, .45)]:
        qx, qy = near(p, px, py)
        qx, qy = qx * np.cos(a) + qy * np.sin(a), qy * np.cos(a) - qx * np.sin(a)
        r = np.minimum(w / 2 - np.abs(qx), t / 2 - np.abs(qy)) + (p.fbm(.2) - .5) * .016
        r = np.minimum(r, (w / 2 + t / 2 - np.abs(qx) - np.abs(qy)) * .7 - .03)
        on = step(0, .005, r)
        c = mix(c, clouds(p, mix(lin('#2f3032'), lin('#626364'), shade) * (.62 + .76 * grit)[..., None], .4, .25), on * .92)
        h += on * .005
        tar = tar * (1 - on * .9)
        w2 = .012 + .075 * np.clip(p.fbm(.22, 1.7) - .42, 0, 1)
        ring = np.maximum(ring, step(w2, w2 - .007, np.abs(r + .008)))
    tar = np.maximum(tar, ring)
    # Mastic trowelled over whatever leaked, thick, dragged one way.
    drag = p.fbm(.35, 2.2) * .70 + grain(p, .30, .05, 2.2) * .30
    leak, _ = spots(p, 4, .08, .30, .50, (.35, .8))
    mastic = step(.0, .012, leak + (drag - .5) * .50 - .02)
    tar = np.maximum(tar, mastic * .96)
    h += mastic * (.003 + .010 * (grain(p, .4, .014, 2.0) - .5))
    # Blisters: steam lifted the felt; the biggest have split.
    split = []
    dome, foot = np.zeros_like(h), np.zeros_like(h)
    for j in range(30):
        gx, gy = j % 6 + p.r.uniform(.1, .9), j // 6 * 1.2 + p.r.uniform(0, 1.1)
        r, q, a = p.r.uniform(.04, .09) if j % 3 else p.r.uniform(.11, .20), p.r.uniform(.6, 1), p.r.uniform(0, 3)
        qx, qy = near(p, gx, gy)
        t = np.hypot(qx * np.cos(a) + qy * np.sin(a), (qy * np.cos(a) - qx * np.sin(a)) / q) / r + (p.fbm(.25) - .5) * .5
        dome = np.maximum(dome, np.clip(1 - t * t, 0, 1) ** .8 * r * .20)
        foot = np.maximum(foot, np.exp(-((t - 1.10) / .12) ** 2) * min(1, r / .12))
        if r > .15:
            split += p.crack(gx - r * .5, gy, p.r.uniform(-.5, .5), r * 1.1, .30, .02, .12, 1)
    h += dome
    c = mix(c, c * 1.5, np.clip(dome / .022, 0, 1) * .6)
    c = mix(c, lin('#232324'), foot * .60)
    # Tar over it all: black, wrinkled, dusted.
    c = mix(c, lin('#151517') * (.75 + .8 * p.fbm(.08, 1.6))[..., None], tar * .93)
    h += tar * (.0025 + .0025 * p.fbm(.04, 1.6))
    # Sun-cracked bitumen, and the cracks that let the rain in.
    a, b, _, _ = p.cells(.085, .95, warp=.03, wave=.08)
    croc = step(.0075, .002, b - a) * step(.58, .72, p.fbm(1.2, 2.0))
    lines = p.crack(.2, 2.45, .10, 2.1, .28, .04) + p.crack(3.4, 4.40, -.1, 1.7, .30, .04) + p.crack(2.4, 5.45, .15, 1.5, .28, .04) + p.crack(5.4, 1.9, 1.4, 1.6, .28, .04)
    gap, _ = cracks(p, lines + split, .011)
    h -= croc * .003 + gap * .008
    c = mix(c, lin('#171718'), np.maximum(gap, croc * .7) * .88)
    # Puddles that dried: a film of silt, crazed where it lay deepest, a tide line for each time.
    low = p.fbm(2.4, 3.4) - .03 + (p.fbm(.25, 2.2) - .5) * .05 - np.clip(dome / .02, 0, 1) * .10 - tar * .010
    silt = step(.600, .625, low)
    mud = mix(lin('#6c655f'), lin('#504b47'), p.fbm(.20, 1.6)) * (.85 + .3 * grit)[..., None]
    c = mix(c, mud, silt * (.30 + .34 * step(.62, .78, low) + .20 * (p.fbm(.08, 1.5) - .5)))
    a, b, _, _ = p.cells(.045, 1, warp=.02, wave=.05)
    c = mix(c, lin('#2f2d2b'), step(.005, .0015, b - a) * step(.70, .76, low) * .6)
    for t, w, much in ((.602, .0050, .80), (.620, .0026, .45), (.645, .0036, .60), (.668, .0022, .35), (.700, .0040, .50)):
        faint = much * step(.22, .55, p.fbm(.6))
        c = mix(c, lin('#8f8a7f'), np.exp(-((low - t) / w) ** 2) * faint)
        c = mix(c, lin('#1f1f20'), np.exp(-((low - t + w * 2.6) / (w * 1.6)) ** 2) * faint * .7)
    # Dust and grit lie against whatever stops them.
    lee = step(.05, .4, p.hollow(h, ((.02, 40), (.08, 20), (.2, 6)))) * (1 - gap)
    c = mix(c, lin('#5e5a53'), lee * step(.40, .70, p.fbm(.8)) * .40)
    d, _, j, m = p.cells(.05, 1)
    stone = step(.012, .008, d * (1 + p.per(j, m))) * (p.per(j, m) < .08 + .4 * lee + .2 * silt)
    c = mix(c, mix(lin('#8a857b'), lin('#4c4945'), p.per(j, m)), stone * .85)
    h += stone * .005
    # A little dull moss where seams stay wet.
    wet = step(.52, .62, low) * step(.12, .03, seam)
    moss = step(.54, .62, p.fbm(.06, 1.4) * .6 + p.fbm(.6) * .4) * wet
    c = mix(c, mix(lin('#36372c'), lin('#4a4938'), p.fbm(.02, 1.0)), moss * .85)
    h += moss * .006 * p.fbm(.03, 1.2)
    c = c * (1 - .30 * step(.55, .85, p.fbm(1.7, 2.2)))[..., None]
    return p, settle(c, '#404143'), h, dict(ao=p.hollow(h, ((.012, 45), (.05, 20), (.15, 6))) * .6, strength=1.35)


# indoors -----------------------------------------------------------------------
@surface
def tiles():
    """3 m of kitchen floor, 30 cm tiles: broken like plates, some gone with the trowel's combing left in the bed."""
    p = P(N, 3, 71)
    g, m = .3, 10
    x, y = p.x + (p.fbm(1.0) - .5) * .004, p.y + (p.fbm(1.0) - .5) * .004
    ix, iy = np.floor(x / g).astype(int) % m, np.floor(y / g).astype(int) % m
    u, v = x % g, y % g
    i, n = iy * m + ix, m * m
    k = p.r.random((10, n))
    e = np.minimum(np.minimum(u, g - u), np.minimum(v, g - v))
    # Rays from where something fell split a tile into pieces that sit unevenly.
    hit = k[0] < .34
    ox, oy = u - g * (.2 + .6 * k[1][i]), v - g * (.2 + .6 * k[2][i])
    wa, wb = (p.fbm(.12, 2.6) - .5) * .030, (p.fbm(.12, 2.6) - .5) * .030
    ang = (np.arctan2(oy + wa, ox + wb) / (2 * np.pi)) % 1
    rays = np.sort((np.arange(5) + p.r.uniform(-.38, .38, (n, 5))) / 5 % 1, 1)
    dist, piece = np.full_like(ox, 9.0), np.zeros_like(i)
    for q in range(5):
        a = rays[:, q][i]
        turn = np.abs((ang - a + .5) % 1 - .5) * 2 * np.pi
        dist = np.minimum(dist, np.hypot(ox, oy) * np.where(turn < 1.5, np.sin(np.minimum(turn, 1.5)), 9))
        piece += ang > a
    piece = i * 5 + piece % 5
    rnd = p.r.random((4, n * 5))
    split = step(.0035, .0012, dist) * hit[i]
    gone_tile = np.zeros(n, bool)
    gone_tile[[3, 4, 14, 27, 58, 62, 72, 86, 95]] = True
    lost = np.where(gone_tile[i], 1.0, (hit[i] & (rnd[0][piece] < .17)) * 1.0)
    chip = np.clip(p.fbm(.05, 1.6) - .60, 0, 1) * .05
    joint = step(.0042, .0026, e - chip)
    # Glaze: mottled stone pattern, no two batches the same; one spare from another shop.
    c = mix(lin('#86817a'), lin('#716c64'), k[3][i])
    c = mix(c, lin('#655c50'), (k[4][i] > .93) * .8)
    vein = step(.035, .0, np.abs(p.fbm(.22, 2.0) - .5))
    c = clouds(p, c, .30, .10, 1.5)
    c = mix(c, lin('#8f8a80'), vein * .28)
    d, _, j, q = p.cells(.012, 1)
    c = mix(c, lin('#4f4b46'), step(.0035, .001, d) * (p.per(j, q) > .75) * .55)
    h = .008 + (u / g - .5) * (k[5][i] - .5) * .003 + (v / g - .5) * (k[6][i] - .5) * .003 + (k[7][i] - .5) * .0014
    h += hit[i] * ((rnd[1][piece] - .5) * .003 + ox * (rnd[2][piece] - .5) * .03 + oy * (rnd[3][piece] - .5) * .03)
    h -= step(.008, .002, e) * .0010
    grout = mix(lin('#4a453d'), lin('#5f594f'), p.fbm(.3))
    c = mix(c, grout, joint)
    h = mix(h, .0055, joint) - split * .004
    c = mix(c, lin('#28241f'), split * .92)
    # The bed: ridges of the notched trowel, dust between them.
    turn = p.r.uniform(0, np.pi, n)[i]
    comb = .5 + .5 * np.sin(((x * np.cos(turn) + y * np.sin(turn)) + (p.fbm(.2) - .5) * .02) * 2 * np.pi / .0165)
    comb = comb * step(.30, .5, p.fbm(.12, 1.6))
    bed = mix(lin('#5b564d'), lin('#857f73'), comb * .8) * (.75 + .5 * p.fbm(.02, 1.1))[..., None]
    c = mix(c, bed, lost)
    h = mix(h, -.001 + comb * .0022 + p.fbm(.03, 1.2) * .001, lost)
    # Shards and crumbs kicked about.
    d, d2, j, q = p.cells(.030, 1, warp=.01, wave=.03)
    by = p.blur(lost, .05)
    bit = step(.0012, .003, d2 - d) * step(.013, .010, d * (.75 + p.per(j, q))) * (p.per(j, q) < .02 + by * .55)
    c = mix(c, mix(lin('#8d887e'), lin('#544f48'), p.per(j, q)), bit)
    h += bit * .005
    # Grime: trodden into joints, spread by feet, wiped by nobody.
    film = p.fbm(.9, 2.2) * .6 + p.fbm(.12, 1.6) * .4
    c = mix(c, lin('#48423a'), step(.36, .72, film) * .62 * (1 - lost * .5))
    c = mix(c, lin('#3a342d'), step(.040, .0, e + (p.fbm(.06) - .5) * .04) * .42 * (1 - lost))
    for fx, fy, a in [(.35, .5, .3), (.62, .95, .35), (.72, 1.6, .15), (1.02, 2.15, .3), (2.35, .4, 2.6), (2.0, .85, 2.5), (2.05, 1.5, 2.8), (1.7, 2.75, 2.7), (2.65, 2.3, 1.1)]:
        dx, dy = near(p, fx, fy)
        t, w = dx * np.sin(a) + dy * np.cos(a), dx * np.cos(a) - dy * np.sin(a)
        sole = np.maximum(1 - ((t + .05) / .085) ** 2 - (w / .046) ** 2, 1 - ((t - .085) / .042) ** 2 - (w / .036) ** 2)
        tread = step(.25, .6, .5 + .5 * np.sin(t * 2 * np.pi / .017))
        c = mix(c, lin('#2f2a24'), step(0, .25, sole + (p.fbm(.04, 1.4) - .5) * .7) * (.45 + .55 * tread) * .46 * (1 - lost))
    dust = step(.52, .80, p.fbm(1.3, 1.9))
    c = mix(c, lin('#7f7768') * (.85 + .3 * p.fbm(.02, 1.0))[..., None], dust * .38)
    c = mix(c, lin('#3b352d'), step(.05, .5, p.hollow(h, ((.008, 120), (.03, 40)))) * .35)
    return p, settle(c, '#6e6b64'), h, dict(ao=p.hollow(h, ((.006, 110), (.025, 45), (.08, 12))) * .6, strength=1.1)


@surface
def parquet():
    """3 m of herringbone oak, blocks of 7 x 35 cm: varnish gone where people walked, cupped and black where water stood."""
    p = P(N, 3, 81)
    K = 5
    w = 3 / 30 / np.sqrt(2)
    a, b = (p.x + p.y) / np.sqrt(2) / w, (p.y - p.x) / np.sqrt(2) / w
    i, j = np.floor(a).astype(int), np.floor(b).astype(int)
    q = (i - j) % (2 * K)
    flat = q < K
    # Along (0..K) and across (0..1) each block, and its middle, which names it.
    along = np.where(flat, q + a - i, 2 * K - 1 - q + b - j)
    across = np.where(flat, b - j, a - i)
    ma = np.where(flat, i - q + K / 2, i + .5)
    mb = np.where(flat, j + .5, j + q - 2 * K + 1 + K / 2)
    mx, my = (ma - mb) * w / np.sqrt(2) % 3, (ma + mb) * w / np.sqrt(2) % 3
    key = np.round(mx * 200).astype(int) % 600 * 600 + np.round(my * 200).astype(int) % 600
    _, i = np.unique(key, return_inverse=True)
    i = i.reshape(p.n, p.n)
    n = i.max() + 1
    k = p.r.random((9, n))
    edge = np.minimum(np.minimum(along, K - along), np.minimum(across, 1 - across)) * w
    # Oak: long grain read out of one big plank, a different piece of it for each block.
    plank = np.stack([grain(p, .30, .006, 1.8), grain(p, .5, .020, 2.2)], -1)
    py, px = (across * w + k[0][i] * 3) * p.ppm, (along * w + k[1][i] * 3) * p.ppm
    figure = plank[py.astype(int) % p.n, px.astype(int) % p.n]
    pore, band = figure[..., 0], figure[..., 1]
    c = mix(lin('#6b4f38'), lin('#4c3626'), k[2][i])
    c = mix(c, lin('#5f3f2d'), (k[3][i] > .7) * .6)
    c = c * (.62 + .76 * band)[..., None]
    c = mix(c, c * .50, step(.60, .80, pore) * .7)
    # Water stood here: black in the middle, a pale line where it dried.
    stood = p.fbm(1.0, 2.6) + (p.fbm(.10, 1.6) - .5) * .06 + (k[4][i] - .5) * .05
    wet = step(.62, .70, stood)
    h = (k[5][i] - .5) * .0016 + (across - .5) * (k[6][i] - .5) * .003 - step(.60, .80, pore) * .0004
    h += wet * ((across - .5) ** 2 * 4 - .4) * .0035
    # Blocks that are out, and some lying loose where they were.
    out = (k[7] < .022 + .10 * (np.bincount(i.ravel(), wet.ravel(), n) / np.bincount(i.ravel(), minlength=n) > .5))[i]
    up = ((k[8] > .965)[i]) & ~out
    h += up * (.004 + (along / K - .5) * .010)
    gap = step(.0030, .0010, edge - np.clip(p.fbm(.06, 2.0) - .66, 0, 1) * .03 - up * .0015)
    # Varnish: whole near the walls, gone in the middle where the wood greyed.
    walked = step(.42, .66, p.fbm(1.3, 2.2) * .75 + p.fbm(.08, 1.5) * .25)
    bare = mix(lin('#6f6352'), lin('#584c3e'), k[2][i]) * (.70 + .60 * band)[..., None]
    c = mix(c, bare, walked * .62)
    peel = step(.030, .012, np.abs(p.fbm(1.3, 2.2) - .5) + p.fbm(.05, 1.3) * .02)
    c = mix(c, c * 1.25, peel * .3)
    c = mix(c, lin('#231a14') * (.7 + .8 * band)[..., None], wet * .66)
    c = mix(c, lin('#8a7a63'), np.exp(-((stood - .612) / .008) ** 2) * .40)
    c = mix(c, lin('#17120e'), gap * .92)
    h -= gap * .005
    # Under a missing block: old black glue on grey screed.
    glue = step(.40, .60, p.fbm(.05, 1.5))
    under = mix(lin('#5e574c'), lin('#241f1b'), glue) * (.75 + .5 * p.fbm(.02, 1.1))[..., None]
    hole = out * step(.0, .002, edge)
    c = mix(c, under, hole)
    h = mix(h, -.013 + glue * .001, hole)
    # Scratches of dragged furniture.
    lines = []
    for _ in range(26):
        x, y, t, L = *p.r.uniform(0, 3, 2), p.r.normal(.6, .5), p.r.uniform(.12, .7)
        lines.append([(x + np.cos(t + s * .25) * L * s, y + np.sin(t + s * .25) * L * s) for s in np.linspace(0, 1, 9)])
    scr = step(.0025, .0008, p.far(p.draw(lines, 1))) * step(.35, .55, p.fbm(.15)) * (1 - hole)
    c = mix(c, lin('#8a7a66'), scr * .5)
    h -= scr * .0005
    # Dust and plaster crumbs.
    dust = step(.48, .82, p.fbm(1.1, 1.8))
    c = mix(c, lin('#7b7263') * (.8 + .4 * p.fbm(.015, 1.0))[..., None], dust * .42 * (1 - hole * .6))
    d, d2, j, m = p.cells(.035, 1, warp=.012, wave=.03)
    bit = step(.011, .008, d * (.6 + 1.4 * p.per(j, m))) * (p.per(j, m) < .03 + .10 * dust)
    c = mix(c, mix(lin('#8c8577'), lin('#5b5348'), p.per(j, m)), bit * .9)
    h += bit * .004
    c = c * (1 - .24 * step(.5, .85, p.fbm(.8, 2.2)))[..., None]
    c = calm(c, '#54402f', .5)
    return p, settle(c, '#54402f'), h, dict(ao=p.hollow(h, ((.006, 110), (.025, 40), (.08, 12))) * .6, strength=1.1)


@surface
def inner():
    """4 m of papered wall: lengths of 50 cm coming off in tongues, plaster behind, damp from above, black mould."""
    p = P(N, 4, 97)
    g = .5
    x = p.x + (p.fbm(1.5) - .5) * .006
    s, u = np.floor(x / g).astype(int) % 8, x % g
    k = p.r.random((3, 8))
    seam = np.minimum(u, g - u)
    # Paper: a pressed stripe and a small sprig, nearly faded away.
    fade = step(.25, .75, p.fbm(1.2, 2.2))
    t = u % .125 - .0625
    stripe = step(.034, .031, np.abs(t))
    r = (p.y + (np.floor(u / .125) % 2) * .0625) % .125 - .0625
    leaf = np.maximum(step(1, .7, np.abs(t) / .020 + np.abs(r) / .040) * step(.45, .65, np.abs(t) / .020 + np.abs(r) / .040), step(1, .6, np.hypot(t, r) / .006))
    c = mix(lin('#8b887c'), lin('#7e7b70'), k[0][s])
    c = c * (1 - (stripe * .13 + leaf * stripe * .20) * (1 - .65 * fade))[..., None]
    c = clouds(p, c, .20, .7)
    h = (p.fbm(1.0) - .5) * .006 + (p.fbm(.012, .8) - .5) * .0005 + leaf * .0003
    # Where it has torn: long tongues down each length, always ragged.
    depth, _ = spots(p, 3, .10, .34, .9, (1.3, 2.6))
    open_ = step(.05, .0, seam) * step(.55, .75, p.fbm(.6)) * .10
    f = depth + (grain(p, .12, .45, 3.0) - .5) * .50 + (p.fbm(.08, 2.4) - .5) * .05 + open_ + (p.per(s, 8) - .5) * .10
    torn = step(.0, .004, f)
    back = step(-.020, -.017, f + (p.fbm(.10, 2.4) - .5) * .05) * (1 - torn)
    lift = step(-.075, -.0, f) * (1 - torn)
    h += lift ** 2 * .010 * (.4 + 1.2 * p.fbm(.15))
    c = mix(c, lin('#a5a196'), back * .75)
    c = mix(c, lin('#9a968a'), lift * (1 - back) * .25)
    # Plaster behind: paste in brushed arcs, scraps of paper left on, holes in it.
    sand = p.fbm(.02, 1.1)
    wall = clouds(p, mix(lin('#77726a'), lin('#635f58'), p.fbm(.5)), .35, .09, 1.5)
    brushed = grain(p, .012, .22, 2.0)
    wall = mix(wall, lin('#5b5448'), step(.55, .8, brushed) * .45)
    scrap = step(.63, .66, p.fbm(.09, 1.6)) * torn
    wall = mix(wall, lin('#96928a'), scrap * .7)
    c = mix(c, wall, torn)
    h = mix(h, -.004 + sand * .0008 + scrap * .001, torn)
    f2 = depth - .21 + ragged(p, .22, ((.10, .10), (.04, .04)), .02)
    deep = step(.0, .006, f2) * torn
    rough = clouds(p, mix(lin('#5a554e'), lin('#48433d'), p.fbm(.1)), .6, .03, 1.2)
    c = mix(c, rough, deep)
    h -= deep * (.009 + .005 * p.fbm(.05, 1.4))
    # Seams open, edges stand off.
    slit = step(.0022, .0008, seam) * (1 - torn)
    h += step(.020, .0, seam) * .0022 * step(.4, .7, p.fbm(.35)) * (1 - torn) - slit * .002
    c = mix(c, lin('#49453d'), slit * .75)
    # Bubbles and creases where the paste let go.
    crease = step(.014, .0, np.abs(grain(p, .10, .6) - .5)) * step(.52, .7, p.fbm(.8)) * (1 - torn)
    h += crease * .003
    c = mix(c, lin('#97948a'), crease * .22)
    lines = p.crack(.4, .5, 1.3, 1.5, .3) + p.crack(2.7, 2.2, 1.9, 1.4, .3) 
    gap, _ = cracks(p, lines, .007)
    h -= gap * .005
    c = mix(c, lin('#2e2a25'), gap * .75)
    # Damp: brown tide lines, one inside the other, then what ran down from them.
    d = p.fbm(1.5, 2.8) + (p.fbm(.10, 1.6) - .5) * .05 + (grain(p, .12, .9) - .5) * .10
    c = mix(c, lin('#5f5747'), step(.53, .66, d) * .42)
    for t, w, much in ((.53, .006, .55), (.565, .005, .35), (.61, .007, .45)):
        c = mix(c, lin('#4b402f'), np.exp(-((d - t) / w) ** 2) * much * step(.25, .5, p.fbm(.4)))
    run = fall(p, np.exp(-((d - .53) / .006) ** 2) * step(.55, .8, grain(p, .025, .3)), .30, .020)
    c = mix(c, lin('#4c4334'), run * step(.3, .7, grain(p, .015, .6)) * .40)
    thick = step(.55, .80, d + (p.fbm(.25, 1.8) - .5) * .30)
    mould = step(.62, .74, p.fbm(.030, 1.3) + thick * .16 - .10) * thick
    c = mix(c, lin('#33312b'), mould * .62)
    c = mix(c, lin('#4e493f'), step(.5, .85, p.fbm(1.2, 2.0)) * .38)
    c = mix(c, lin('#3f3a32'), step(.05, .5, p.hollow(h, ((.012, 60), (.05, 14)))) * .30)
    return p, settle(c, '#77756a'), h, dict(ao=p.hollow(h, ((.008, 70), (.03, 26), (.10, 8))) * .62, strength=1.2)


# metal -----------------------------------------------------------------------
RUST = ['#382a25', '#554037', '#6a5345']


def rusty(p):
    """Rust: dark scale, brown bloom, paler dust, grained."""
    a, b = p.fbm(.05, 1.5), p.fbm(.012, 1.0)
    c = mix(mix(lin(RUST[0]), lin(RUST[1]), step(.3, .6, a)), lin(RUST[2]), step(.55, .8, a * .5 + b * .5))
    return c * (.70 + .60 * b)[..., None], a, b


def scratches(p, count, lo, hi, lean=0, spread=1.2):
    out = []
    for _ in range(count):
        x, y, t, L = *p.r.uniform(0, p.size, 2), p.r.normal(lean, spread), p.r.uniform(lo, hi)
        bend = p.r.normal(0, .10)
        out.append([(x + np.cos(t + q * bend) * L * q, y + np.sin(t + q * bend) * L * q) for q in np.linspace(0, 1, 7)])
    return out


@surface
def metal():
    """2 m of painted steel sheet: chips rusted through, rust run down from them, scratched by everything that passed."""
    p = P(N, 2, 101)
    c = clouds(p, np.broadcast_to(lin('#74777b'), (N, N, 3)), .22, .6)
    c = mix(c, lin('#888a8c'), step(.45, .8, grain(p, .25, .8)) * .35)
    c = c * (.95 + .10 * p.fbm(.006, .8))[..., None]
    h = (p.fbm(.8, 3.0) - .5) * .010 + (p.fbm(.008, 1.0) - .5) * .00012
    dents, _ = spots(p, 5, .03, .12, .5)
    h -= np.clip(dents, 0, 1) ** 1.3 * .16
    rust, a, b = rusty(p)
    # Chips: big scabs in a few places, a scatter of small ones round them, and long stretches where the paint has held.
    held = step(.66, .50, p.blur(p.fbm(1.0, 2.4), .02))
    f = (p.fbm(.30, 2.0) - .745) * .22 + ragged(p, .02, ((.045, .018), (.016, .010)), .008) - held * .045
    chips = step(.0, .002, f)
    tiny, _ = spots(p, 24, .001, .009, .35)
    tiny = step(.0, .0015, tiny + (p.fbm(.012, 1.4) - .5) * .004 - np.maximum(step(.62, .45, p.fbm(.5)), held) * .006)
    chip = np.maximum(chips, tiny)
    primer = step(-.0070, -.0055, f + (p.fbm(.02, 1.5) - .5) * .012) * (1 - chip)
    c = mix(c, lin('#8d8c89'), primer * .65)
    c = mix(c, rust, chip)
    core = step(.012, .03, f)
    c = mix(c, lin('#2c211d'), core * .5 * (a > .45))
    h += chip * (-.0006 + b * .0012) + step(-.012, -.001, f) * (1 - chips) * .0007
    # Rust creeps under the paint round a chip and bleeds down.
    stain = p.blur(chip, .012) * (1 - chip)
    c = mix(c, lin('#5d4a3e'), np.clip(stain * 1.3, 0, 1) * .55)
    run = fall(p, chip * step(.45, .8, grain(p, .012, .1)), .16, .012) * step(.25, .7, grain(p, .008, .4)) * (1 - chip)
    c = mix(c, lin('#5b4639'), run * .58)
    # Scratches: fine and pale, a few to bare steel, the old ones brown.
    fine = p.far(p.draw(scratches(p, 230, .03, .30, .2, .6), 1))
    c = mix(c, lin('#979a9c'), step(.0016, .0004, fine) * step(.35, .6, p.fbm(.12)) * .45)
    deep = p.far(p.draw(scratches(p, 18, .06, .45, .15, .35), 1))
    cut = step(.0024, .0008, deep + (p.fbm(.02) - .5) * .002)
    c = mix(c, mix(lin('#9b9c9d'), rust, step(.46, .52, p.fbm(1.5, 3))), cut * .75 * step(.3, .5, p.fbm(.15)))
    h -= cut * .0006
    # Dust and grime, rained into streaks.
    c = mix(c, lin('#4a4845'), step(.45, .85, grain(p, .05, .7) * .6 + p.fbm(.9) * .4) * .50)
    c = mix(c, lin('#77736b'), step(.55, .85, p.fbm(.5, 1.7)) * .22)
    return p, settle(c, '#63666a'), h, dict(ao=p.hollow(h, ((.006, 150), (.02, 40))) * .5, strength=1.6)


@surface
def sheet():
    """2 m of roller shutter: slats of 10 cm hooked into each other, dented, rusted along every hook."""
    p = P(N, 2, 111)
    g = .10
    dents, found = spots(p, 3, .08, .30, .8, (.5, .9))
    push = np.clip(p.blur(np.clip(dents, 0, 1), .03) / .2, 0, 1)
    y = p.y + push * .012 * np.sin(p.x * 2 * np.pi / 2 * 3) + (p.fbm(1.2) - .5) * .004
    s, v = np.floor(y / g).astype(int) % 20, (y % g) / g
    # A slat: a flat belly, rounded into the hook at its foot.
    belly = np.clip(1 - np.abs((v - .46) / .46) ** 3.2, 0, 1) ** .7
    hook = step(.90, .93, v) * step(1.0, .985, v)
    h = belly * .012 + hook * .004 + (p.per(s, 20) - .5) * .002
    h -= push * .030 + (p.fbm(.5, 2.6) - .5) * .008
    groove = step(.055, .02, v) + step(.965, .985, v)
    c = mix(lin('#777a7d'), lin('#686b6e'), p.per(s, 20))
    c = clouds(p, c, .24, .5)
    c = mix(c, lin('#8b8d8e'), step(.5, .8, grain(p, .6, .02)) * .28)
    # Rust starts in the hook where the water sits, and climbs.
    rust, a, b = rusty(p)
    foot = np.minimum(v, 1 - v) * g
    sick = p.fbm(.7, 2.0) * .65 + grain(p, .25, .04, 2.0) * .35
    f = .030 * step(.40, .85, sick) * 1.5 - foot + (p.fbm(.05, 1.6) - .5) * .020 + (p.fbm(.012, 1.3) - .5) * .008 - .006
    scab, _ = spots(p, 5, .005, .06, .5, (.4, .8))
    f = np.maximum(f, scab + (p.fbm(.05, 1.6) - .5) * .05 + (p.fbm(.012, 1.3) - .5) * .01 - .004)
    eaten = step(.0, .003, f)
    lift = step(-.008, -.001, f) * (1 - eaten)
    c = mix(c, lin('#8f8f8d'), lift * .4)
    c = mix(c, rust, eaten * .92)
    h += eaten * (b - .5) * .0014 + lift * .0006
    c = mix(c, lin('#5b4a40'), np.clip(p.blur(eaten, .010) * 1.2, 0, 1) * (1 - eaten) * .45)
    run = fall(p, eaten * step(.50, .85, grain(p, .012, .08)), .10, .014) * step(.25, .7, grain(p, .010, .3)) * (1 - eaten)
    c = mix(c, lin('#5a463a'), run * .52)
    # Dirt lies on top of each slat and is washed off its belly.
    c = mix(c, lin('#3a3734'), step(.40, .02, v + (p.fbm(.10, 1.6) - .5) * .35) * .50)
    c = mix(c, lin('#262423'), np.clip(groove, 0, 1) * .80)
    c = mix(c, lin('#45433f'), step(.48, .85, grain(p, .07, .9) * .6 + p.fbm(.9) * .4) * .50)
    cut = step(.0022, .0008, p.far(p.draw(scratches(p, 16, .05, .4, 1.3, .4), 1))) * step(.03, .3, belly)
    c = mix(c, mix(lin('#989a9b'), rust, step(.46, .52, p.fbm(1.5, 3))), cut * .6)
    return p, settle(c, '#66696c'), h, dict(ao=p.hollow(h, ((.008, 60), (.03, 26))) * .62, strength=1.0)


if __name__ == '__main__':
    for name in sys.argv[1:] or SURFACES:
        p, c, h, o = SURFACES[name]()
        save(name, p, c, h, **o)
