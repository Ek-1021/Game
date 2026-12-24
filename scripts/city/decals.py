"""Two pages of decals, 8x8 m each: python decals.py [marks|stains]

A decal is built like the surfaces in tex.py (a height field, a material, then the years), but on its own small canvas
that knows how much of the ground it covers. Everything is painted four times too fine and averaged down, colour and
normal weighted by coverage, then packed into a page. Lengths are metres, colours linear, y runs down the picture."""
import json
import sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from tex import WORK, lin, mix, srgb, step

PAGE, PPM, Q = 1024, 128, 4
MARKS, STAINS = {}, {}
# What the city says, in each of the game's languages. A line of the two-line one comes with its place (m from the left).
WORDS = {
    'en': dict(stop='STOP', gone=(('NO ONE', .22), ('LEFT', .50)), shelter=('SHELTER', .86), inside='STAY INSIDE', quarantine='QUARANTINE', missing='MISSING'),
    'tr': dict(stop='DUR', gone=(('KİMSE', .32), ('KALMADI', .12)), shelter=('SIĞINAK', 1.0), inside='GECE ÇIKMA', quarantine='KARANTİNA', missing='KAYIP'),
}
SAY = dict(WORDS['en'])


def picture(page, w, h, seed, **kw):
    """Registers a painter for a picture `w` x `h` metres; kw goes on to the painter (its variant)."""
    def reg(f):
        page[kw.pop('name', f.__name__)] = (f, w, h, seed, kw)
        return f
    return reg


class D:
    """One decal: colour `c`, height `h` (m) and coverage `a` on a canvas of w x h metres."""

    def __init__(s, w, h, seed):
        s.W, s.H, s.ppm = round(w * PPM) * Q, round(h * PPM) * Q, PPM * Q
        s.w, s.hh = s.W / s.ppm, s.H / s.ppm
        s.r = np.random.default_rng(seed)
        s.y, s.x = (np.mgrid[0:s.H, 0:s.W] + .5) / s.ppm
        s.fx, s.fy = np.fft.rfftfreq(s.W, 1 / s.ppm)[None], np.fft.fftfreq(s.H, 1 / s.ppm)[:, None]
        s.clear()

    def clear(s):
        s.c, s.h, s.a = np.zeros((s.H, s.W, 3)), np.zeros((s.H, s.W)), np.zeros((s.H, s.W))

    def sheet(s):
        """An empty canvas of the same size, sharing the dice: for things that lie on top."""
        t = D.__new__(D)
        t.__dict__.update(s.__dict__)
        t.clear()
        return t

    # noise ------------------------------------------------------------------
    def fbm(s, wave, beta=2.2, sx=1, sy=1):
        """Cloudy noise 0..1 (mean .5) with features up to `wave` metres; sx, sy > 1 draw it out along x or y."""
        k = np.hypot(s.fx * sx, s.fy * sy) * wave
        amp = np.maximum(k, .3) ** (-beta / 2 - .5) * (1 - np.exp(-(k * 1.3) ** 4)) * (k > 0)
        v = np.fft.irfft2(np.fft.rfft2(s.r.standard_normal((s.H, s.W))) * amp, s=(s.H, s.W))
        return np.clip(.5 + (v - v.mean()) / (v.std() + 1e-12) * .19, 0, 1)

    def curve(s, wave, beta=2.2):
        """One line of noise along x."""
        k = np.fft.rfftfreq(s.W, 1 / s.ppm) * wave
        amp = np.maximum(k, .3) ** (-beta / 2 - .5) * (1 - np.exp(-(k * 1.3) ** 4)) * (k > 0)
        v = np.fft.irfft(np.fft.rfft(s.r.standard_normal(s.W)) * amp, s.W)
        return np.clip(.5 + (v - v.mean()) / (v.std() + 1e-12) * .19, 0, 1)

    def blur(s, a, m):
        q = m * s.ppm
        return nd.gaussian_filter(a, (q, q) + (0,) * (a.ndim - 2), mode='nearest') if q > .2 else a

    def shift(s, a, dx, dy):
        """Reads `a` shifted by dx, dy metres."""
        j, i = np.mgrid[0:s.H, 0:s.W]
        return nd.map_coordinates(a, [j + dy * s.ppm, i + dx * s.ppm], order=1, mode='grid-wrap')

    def cells(s, spacing, jitter=1.0, warp=0, wave=.3):
        """Scattered cells: (nearest distance, second distance, index, count) in metres."""
        nx, ny = int(s.w / spacing) + 4, int(s.hh / spacing) + 4
        g = np.stack(np.meshgrid(np.arange(nx), np.arange(ny)), -1).reshape(-1, 2) - 1.5
        p = (g + (s.r.random(g.shape) - .5) * jitter) * spacing
        x, y = (s.x + (s.fbm(wave) - .5) * warp, s.y + (s.fbm(wave) - .5) * warp) if warp else (s.x, s.y)
        d, i = cKDTree(p).query(np.stack([x, y], -1).reshape(-1, 2), k=2, workers=2)
        d, i = d.reshape(s.H, s.W, 2), i.reshape(s.H, s.W, 2)
        return d[..., 0], d[..., 1], i[..., 0], len(p)

    def per(s, index, count):
        return s.r.random(count)[index]

    def each(s, a, index, count):
        """The mean of `a` over each cell, as a picture: whole chunks then share one fate."""
        n = np.maximum(np.bincount(index.ravel(), minlength=count), 1)
        return (np.bincount(index.ravel(), np.broadcast_to(a, index.shape).ravel(), count) / n)[index]

    def track(s, lines, reach=.25):
        """Distance to the nearest of `lines` [(points, half width)] and, there, the line's half width and its number."""
        P, W, I = [], [], []
        for k, (pts, wd) in enumerate(lines):
            pts = np.asarray(pts, float)
            seg = np.hypot(*np.diff(pts, axis=0).T)
            t = np.concatenate([[0], np.cumsum(seg)])
            u = np.linspace(0, t[-1], max(2, int(t[-1] * s.ppm * .8)))
            P.append(np.stack([np.interp(u, t, pts[:, 0]), np.interp(u, t, pts[:, 1])], -1))
            W.append(np.interp(u, t, np.broadcast_to(wd, len(pts))))
            I.append(np.full(len(u), k))
        P, W, I = np.concatenate(P), np.concatenate(W), np.concatenate(I)
        d, i = cKDTree(P).query(np.stack([s.x, s.y], -1).reshape(-1, 2), distance_upper_bound=reach, workers=2)
        miss = i == len(P)
        i[miss], d[miss] = 0, reach
        return d.reshape(s.H, s.W), W[i].reshape(s.H, s.W), I[i].reshape(s.H, s.W)

    # laying things down -----------------------------------------------------
    def lay(s, k, col, h=None):
        """Puts `col` on top with coverage k; h, if given, replaces the height there."""
        k = np.clip(k, 0, 1)
        a = k + s.a * (1 - k)
        t = np.where(a > 1e-6, k / np.maximum(a, 1e-6), 0)
        s.c, s.a = mix(s.c, col, t), a
        if h is not None:
            s.h = mix(s.h, h, k)

    def drop(s, t, dirt='#17161a', reach=.012, dark=.55, lift=True):
        """Lays another sheet on this one, with the dark of its contact round it."""
        near = np.maximum(s.blur(t.a, reach), s.blur(t.a, reach * .4))
        s.lay(np.clip(near * 1.5, 0, 1) * dark, lin(dirt))
        s.lay(t.a, t.c, (s.h if lift else 0) + t.h)

    def stamp(s, cx, cy, ang, half, f, pile=True):
        """Paints f(u, v) → (coverage, colour, height) in a window round (cx, cy), turned by `ang`."""
        q = s.ppm
        x0, x1 = max(0, int((cx - half) * q)), min(s.W, int((cx + half) * q) + 1)
        y0, y1 = max(0, int((cy - half) * q)), min(s.H, int((cy + half) * q) + 1)
        if x0 >= x1 or y0 >= y1:
            return
        x, y = s.x[y0:y1, x0:x1] - cx, s.y[y0:y1, x0:x1] - cy
        ca, sa = np.cos(ang), np.sin(ang)
        k, col, h = f(x * ca + y * sa, -x * sa + y * ca)
        w = np.s_[y0:y1, x0:x1]
        old = s.a[w]
        a = k + old * (1 - k)
        t = np.where(a > 1e-6, k / np.maximum(a, 1e-6), 0)
        base = s.h[w] * .6 if pile else 0
        s.c[w], s.a[w], s.h[w] = mix(s.c[w], col, t), a, mix(s.h[w], base + h, k)

    # light ------------------------------------------------------------------
    def hollow(s, h=None, spans=((.008, 60), (.03, 24), (.09, 9))):
        h = s.h if h is None else h
        a = np.zeros_like(h)
        for m, g in spans:
            a += np.clip(s.blur(h, m) - h, 0, None) * g
        return 1 - np.exp(-a)

    def rim(s):
        """Distance (m) to the picture's border."""
        return np.minimum(np.minimum(s.x, s.w - s.x), np.minimum(s.y, s.hh - s.y))

    def done(s, ao=.5, strength=1.0, steep=1.8, guard=(1, 1, 1, 1)):
        """Averages down to the page's scale: colour, normal xy, coverage. guard: which sides (l, r, t, b) must fade out."""
        c = s.c * (1 - ao * s.hollow(spans=((.008, 60), (.03, 24), (.10, 14))))[..., None]
        dx, dy = np.gradient(s.h, axis=1) * s.ppm * strength, np.gradient(s.h, axis=0) * s.ppm * strength
        g = np.hypot(dx, dy)
        lim = np.tanh(g / steep) * steep / np.maximum(g, 1e-9)
        dx, dy = dx * lim, dy * lim
        q = 1 / np.sqrt(1 + dx * dx + dy * dy)
        n = np.stack([-dx * q, -dy * q], -1)
        far = np.full_like(s.h, 9.)
        for on, e in zip(guard, (s.x, s.w - s.x, s.y, s.hh - s.y)):
            far = np.minimum(far, e) if on else far
        a = np.clip(s.a, 0, 1) * step(1.2 / PPM, 4 / PPM, far)
        w = a[..., None] + 1e-5
        small = lambda v: v.reshape(s.H // Q, Q, s.W // Q, Q, -1).mean((1, 3))
        aw = small(w)
        return small(c * w) / aw, small(n * w) / aw, small(a[..., None])[..., 0]


# shared pieces ---------------------------------------------------------------
def jag(r, pts, rough=.17, fine=.012):
    """A broken line through pts: every stretch is bent aside at its middle, again and again."""
    pts = np.asarray(pts, float)
    while np.hypot(*np.diff(pts, axis=0).T).max() > fine:
        a, b = pts[:-1], pts[1:]
        d = b - a
        t = r.uniform(.35, .65, (len(a), 1))
        m = a + d * t + np.stack([-d[:, 1], d[:, 0]], -1) * r.uniform(-1, 1, (len(a), 1)) * rough
        out = np.empty((len(pts) + len(m), 2))
        out[0::2], out[1::2] = pts, m
        pts = out
    return pts


def along(r, n, wave):
    """Noise 0..1 over n points, features `wave` points long."""
    v = nd.gaussian_filter1d(r.standard_normal(n + 8 * int(wave) + 8), wave)[4 * int(wave) + 4:][:n]
    return np.clip(.5 + v / (v.std() + 1e-9) * .25, 0, 1)


def fracture(d, start, ends, wide, forks=5, loops=2, rough=.17, spread=(.35, 1.0), reach=(.12, .4)):
    """A crack that runs through `ends`, forks at sharp angles and closes round islands. → [(points, half width)]"""
    r = d.r
    main = jag(r, [start, *ends], rough)
    n = len(main)
    w = wide * (.35 + 1.1 * along(r, n, 14) ** 1.3) * np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * .10), .12, 1)
    lines = [(main, w)]
    for k in range(forks):
        i = int(r.uniform(.12, .88) * n)
        t = main[min(n - 1, i + 6)] - main[max(0, i - 6)]
        a = np.arctan2(t[1], t[0]) + (0 if r.random() < .6 else np.pi) + r.choice([-1, 1]) * r.uniform(*spread)
        L, p, q = r.uniform(*reach), main[i], [main[i]]
        for _ in range(2 + int(L > .25)):
            a += r.normal(0, .35)
            p = p + np.array([np.cos(a), np.sin(a)]) * L / 3
            q.append(p)
        b = jag(r, q, rough)
        wb = w[i] * r.uniform(.4, .85) * np.linspace(1, .12, len(b)) ** .7 * (.5 + along(r, len(b), 9))
        lines.append((b, wb))
        if r.random() < .5 and len(b) > 12:
            j = len(b) // 2
            t = b[j + 3] - b[j - 3]
            a2 = np.arctan2(t[1], t[0]) + r.choice([-1, 1]) * r.uniform(.6, 1.2)
            e = jag(r, [b[j], b[j] + np.array([np.cos(a2), np.sin(a2)]) * L * r.uniform(.3, .6)], rough)
            lines.append((e, wb[j] * np.linspace(.8, .1, len(e))))
    for k in range(loops):
        i = int(r.uniform(.1, .7) * n)
        j = min(n - 2, i + int(r.uniform(.10, .22) * n))
        m = (main[i] + main[j]) / 2
        t = main[j] - main[i]
        m = m + np.array([-t[1], t[0]]) * r.choice([-1, 1]) * r.uniform(.25, .5)
        b = jag(r, [main[i], m, main[j]], rough)
        lines.append((b, wide * r.uniform(.25, .6) * (.4 + along(r, len(b), 9))))
    return lines


def grain(d, size=.020):
    """Asphalt's stones: (how much a stone shows 0..1, its tone, its colour)."""
    a, b, i, n = d.cells(size, 1.0)
    stone = step(0, .008, (b - a) * .5) * step(size * .75, size * .3, a)
    tone, warm = d.per(i, n), d.per(i, n)
    col = mix(mix(lin('#4c4c4f'), lin('#7b7873'), tone), lin('#6b5f50'), step(.8, .95, warm))
    return stone, tone, col


def soil(d, dark='#28241f', light='#554d42'):
    """Damp dirt with sand in it."""
    c = mix(lin(dark), lin(light), step(.25, .8, d.fbm(.12, 1.5)))
    return c * (.8 + .4 * d.fbm(.012, 1.2))[..., None]


def rock(r, size, col, rise=.7, flat=.5):
    """An angular stone for stamp(): planes cut from a lump, so its faces catch the light."""
    k = r.integers(5, 9)
    th = np.sort((np.arange(k) + r.uniform(-.35, .35, k)) / k * 2 * np.pi)
    off = size * r.uniform(.6, 1.0, k)
    sl = r.uniform(.7, 1.6, k) * rise
    top, tx, ty = size * flat * r.uniform(.6, 1.1), *r.uniform(-.25, .25, 2)
    tint = r.uniform(.85, 1.15, k + 1)
    stretch = r.uniform(.65, 1.0)

    def f(u, v):
        v = v / stretch
        z = np.stack([(o - u * np.cos(t) - v * np.sin(t)) * s for t, o, s in zip(th, off, sl)] + [top + u * tx + v * ty])
        i = z.argmin(0)
        z = z.min(0)
        speck = .92 + .16 * r.random(u.shape)
        return (z > 0) * 1., col * (tint[i] * speck)[..., None], np.maximum(z, 0)
    return f


STONES = ['#6a665f', '#5b5852', '#77716a', '#4d4b49', '#6d6252']


def gravel(d, n, size, where, cols=STONES, rise=.7, flat=.5, fade=None):
    """Scatters n stones with radii from `size` (lo, hi; mostly small) where the density picture `where` allows."""
    t, r = d.sheet(), d.r
    lo, hi = size
    got = 0
    for _ in range(n * 40):
        if got >= n:
            break
        x, y = r.uniform(.03, d.w - .03), r.uniform(.03, d.hh - .03)
        if r.random() > where[int(y * d.ppm), int(x * d.ppm)]:
            continue
        got += 1
        s = lo + (hi - lo) * r.random() ** 3
        c = lin(cols[r.integers(len(cols))]) * r.uniform(.7, 1.2)
        t.stamp(x, y, r.uniform(0, 7), s * 1.6, rock(r, s, c, rise, flat))
    return t


def blob(d, rx, ry, rough=.35, wave=.5, cx=None, cy=None):
    """A ragged round area as a signed distance-like value: < 0 inside, in metres."""
    x, y = d.x - (d.w / 2 if cx is None else cx), d.y - (d.hh / 2 if cy is None else cy)
    r = np.hypot(x / rx, y / ry)
    return (r - 1) * min(rx, ry) + ((d.fbm(wave) - .5) * rough + (d.fbm(wave * .3) - .5) * rough * .45) * min(rx, ry)


# leaves -------------------------------------------------------------------
LEAF = ['#40362c', '#4a4034', '#322b25', '#524a3e', '#4b4743', '#3a322b']


def leaf(r, size, col, kind='plane', curl=1.0):
    """A dead leaf for stamp(): `plane` and `ivy` are lobed, `long` is simple. Tip along +u."""
    if kind == 'plane':
        lobes = [(0, 1.0), (.95, .88), (-.95, .88), (1.9, .62), (-1.9, .62)]
        sharp, body = 1.9, .40
    else:
        lobes = [(0, 1.0), (1.0, .80), (-1.0, .80), (2.05, .60), (-2.05, .60)]
        sharp, body = 1.35, .50
    lobes = [(a + r.normal(0, .08), s * r.uniform(.85, 1.1)) for a, s in lobes]
    tilt, bend, phase = r.uniform(-.25, .25, 2) * curl, r.uniform(.2, .9) * curl, r.uniform(0, 7)
    gone = r.random() < .25
    ga, gw = r.uniform(-2.5, 2.5), r.uniform(.2, .5)

    def f(u, v):
        if kind == 'long':
            t = np.clip((u / size + 1) / 2, 0, 1)
            wd = size * .42 * np.sin(np.pi * t ** .85) ** .85
            wd = wd * (1 + .06 * np.sin(u * 700 + phase))
            m = (np.abs(v) < wd) & (np.abs(u) < size)
            vein = np.exp(-(v / .0022) ** 2) + .4 * (np.sin((u - np.abs(v) * .8) * 430) > .8)
            e = 1 - np.abs(v) / np.maximum(wd, 1e-4)
        else:
            rr, th = np.hypot(u, v), np.arctan2(v, u)
            rad = np.full_like(rr, body * .8)
            vein = np.zeros_like(rr)
            for a, s in lobes:
                da = np.abs((th - a + np.pi) % (2 * np.pi) - np.pi)
                rad = np.maximum(rad, s * np.maximum(np.exp(-(da * sharp) ** 1.15), 0))
                vein = np.maximum(vein, np.exp(-(rr * np.sin(np.minimum(da, 1.5)) / .0020) ** 2) * (da < 1))
            rad = rad * (1 + .05 * np.sin(th * 23 + phase)) * step(np.pi, 2.6, np.abs(th)) ** .5
            if gone:
                rad = rad * (1 - .6 * np.exp(-((th - ga) / gw) ** 2))
            m = rr < rad * size
            e = 1 - rr / np.maximum(rad * size, 1e-4)
        z = .004 + size * (tilt[0] * u / size + tilt[1] * v / size) * .5 + bend * (u * u + v * v) / size * .5 + np.abs(v) * .18 * curl
        z = z + .002 * np.sin(u * 160 + phase) * np.sin(v * 190)
        tone = (.82 + .22 * np.sin(u * 90 + phase) * np.sin(v * 70 + 2 * phase)) * (1 - .30 * step(.35, 0, e))
        c = col * (tone * (1 + .22 * np.clip(vein, 0, 1)))[..., None]
        return m * 1., c, np.maximum(z, .002)
    return f


def leaves(d, n, where, size=(.03, .06), cols=LEAF, kinds=('plane', 'long', 'long')):
    t, r = d.sheet(), d.r
    got = 0
    for _ in range(n * 60):
        if got >= n:
            break
        x, y = r.uniform(.07, d.w - .07), r.uniform(.07, d.hh - .07)
        if r.random() > where[int(y * d.ppm), int(x * d.ppm)]:
            continue
        got += 1
        s = r.uniform(*size)
        t.stamp(x, y, r.uniform(0, 7), s * 1.1, leaf(r, s, lin(cols[r.integers(len(cols))]) * r.uniform(.6, 1.2), kinds[r.integers(len(kinds))]))
    return t


# MARKS ======================================================================
def broken_road(d, lines, lost=.9, lip=.055, deep=.020):
    """The road round cracks: gaps with dirt in them, crumbs broken from the lips, stones laid bare beside them."""
    far, w, _ = d.track(lines, .22)
    stone, tone, peb = grain(d)
    far = far + (d.fbm(.018, 1.2) - .5) * .007
    a, b, i, n = d.cells(.034, 1, warp=.012, wave=.05)
    chunk = d.each(far - w * 1.15, i, n) < d.per(i, n) ** 2.5 * .035 * lost - .004
    chunk = chunk * (w > .0035) * step(-.001, .0015, b - a + .001)
    gap = step(.0015, -.0015, far - w)
    bare = step(lip, .0, far - w + (d.fbm(.09, 1.6) - .5) * .09) * np.clip(w / .009, .25, 1)
    # lips: tar gone, stones showing pale
    d.lay(bare * (.18 + .62 * stone) * .85, mix(lin('#4d4a46'), peb * 1.12, stone), -bare * .0025 + stone * .0018)
    # sunk towards the crack
    d.h = d.h - np.exp(-(far / .03) ** 2) * .006 * np.clip(w / .008, 0, 1)
    crumb = mix(lin('#38342e'), peb * .85, stone * .8)
    d.lay(chunk * .96, crumb, -.011 + stone * .004 + tone * stone * .002)
    earth = soil(d, '#1a1816', '#443d34')
    fill = step(.45, .75, d.fbm(.25, 1.8))
    d.lay(gap * .98, mix(lin('#0f0e0e'), earth, fill * .75), -deep * (1 - .5 * fill))
    return far, w


@picture(MARKS, 3.0, 1.1, 101, name='crack_1', path=[(.10, .72), (.75, .50), (1.35, .62), (2.05, .38), (2.90, .30)], wide=.0125, forks=9, loops=3)
@picture(MARKS, 3.0, 1.1, 112, name='crack_2', path=[(.10, .28), (.55, .47), (1.20, .42), (1.65, .70), (2.35, .66), (2.90, .86)], wide=.0095, forks=12, loops=2)
@picture(MARKS, 3.0, 1.1, 123, name='crack_3', path=[(.10, .55), (.95, .66), (1.50, .47), (2.10, .60), (2.90, .52)], wide=.0165, forks=7, loops=4)
def crack(d, path, wide, forks, loops):
    lines = fracture(d, path[0], path[1:], wide, forks, loops)
    broken_road(d, lines)
    # Crumbs that came out of it lie beside it.
    far, _, _ = d.track(lines[:1], .22)
    d.drop(gravel(d, 60, (.004, .012), step(.13, .0, far) * .8), dark=.35, reach=.006)
    return d.done(ao=.5, strength=1.5)


@picture(MARKS, 2.0, 2.0, 131)
def crazed_1(d):
    e = blob(d, .86, .84, .55, .8)
    soft = step(.10, -.30, e)
    stone, tone, peb = grain(d)
    a, b, i, n = d.cells(.165, 1.25, warp=.018, wave=.05)
    gap = (b - a) + (d.fbm(.025, 1.4) - .5) * .010
    wide = .002 + .020 * step(.10, 1, soft) * step(.25, .8, d.fbm(.35, 1.8))
    main = step(wide + .002, wide - .002, gap) * step(.02, .22, soft + (d.per(i, n) - .5) * .12)
    a2, b2, j, m = d.cells(.07, .9, warp=.03, wave=.08)
    hair = step(.0045, .001, b2 - a2) * step(.55, .7, d.each(d.fbm(.4), i, n)) * soft
    out = d.each(soft, i, n)
    lost = (out * .55 + d.per(i, n) * .8 > 1.16)
    chip = (d.each(gap, j, m) < .016) * (d.per(j, m) < .28) * (soft > .35)
    tilt = (d.per(i, n) - .5) * .010 + (d.x - d.each(d.x, i, n)) * (d.per(i, n) - .5) * .12 + (d.y - d.each(d.y, i, n)) * (d.per(i, n) - .5) * .12
    bowl = -.035 * soft + tilt * soft
    dome = -step(.03, .0, gap) * .004
    dust = step(.35, .8, d.fbm(.35, 1.9))
    plate = mix(mix(lin('#434346'), peb, stone * .55), lin('#5c564b'), dust * .45) * (.80 + .38 * d.per(i, n))[..., None]
    d.lay(soft * .88, plate, bowl + dome + stone * .0015)
    earth = soil(d)
    d.lay(np.maximum(chip * .95, 0), mix(lin('#38332b'), peb * .8, stone * .6), bowl - .012 + stone * .003)
    d.lay(np.maximum(main * .97, hair * .85), mix(lin('#131211'), earth, step(.4, .7, d.fbm(.3)) * .7), bowl - .020)
    d.lay(lost * 1., earth, bowl - .028 + d.fbm(.02, 1.3) * .006)
    d.drop(gravel(d, 260, (.005, .02), np.clip(lost * 1. + main * .25 + soft * .03, 0, 1)), dark=.4, reach=.007)
    return d.done(ao=.6, strength=1.4)


@picture(MARKS, 1.6, 1.2, 141, name='pothole_1', rx=.54, ry=.36, wet=0)
@picture(MARKS, 1.6, 1.2, 155, name='pothole_2', rx=.60, ry=.40, wet=1)
def pothole(d, rx, ry, wet):
    stone, tone, peb = grain(d)
    e = blob(d, rx, ry, .75, .55)
    # The top breaks in chunks, so the outline goes cell by cell.
    a, b, i, n = d.cells(.085, 1, warp=.04, wave=.1)
    a2, b2, j, m = d.cells(.03, 1, warp=.012, wave=.04)
    edge = d.each(e, i, n) * .55 + d.each(e, j, m) * .45
    hole = edge < 0
    inner = (d.each(e, j, m) * .5 + e * .5 + (d.fbm(.12) - .5) * .10) < -.10 - .05 * d.fbm(.4)
    dist = nd.distance_transform_edt(hole) / d.ppm
    out = nd.distance_transform_edt(~hole) / d.ppm
    deep = nd.distance_transform_edt(inner) / d.ppm
    # Crazed, sinking ground round it, and cracks running out.
    ring = step(.17, .0, out + (d.fbm(.2) - .5) * .16)
    gap = step(.010, .004, (b - a) + (d.fbm(.02) - .5) * .008) * ring * step(.13, .02, out + (d.per(i, n) - .5) * .10)
    lines = []
    for k in range(7):
        t = k / 7 * 6.283 + d.r.uniform(-.3, .3)
        p = np.array([d.w / 2 + rx * .8 * np.cos(t), d.hh / 2 + ry * .8 * np.sin(t)])
        q = p + np.array([np.cos(t + d.r.normal(0, .4)), np.sin(t + d.r.normal(0, .4))]) * d.r.uniform(.15, .32)
        L = jag(d.r, [p, q])
        lines.append((L, np.linspace(.008, .001, len(L)) * (.5 + along(d.r, len(L), 8))))
    far, w, _ = d.track(lines, .1)
    run = step(.0015, -.0015, far - w + (d.fbm(.02) - .5) * .004)
    d.lay(ring * (.35 + .55 * stone), mix(lin('#54514c'), peb * 1.25, stone * .8), -ring * .010 + stone * .0015)
    d.lay(np.maximum(gap, run) * .96, soil(d, '#141211', '#3a342b'), -.022)
    # First step down: the worn course is 4 cm thick, its broken side shows stones in tar.
    side = step(.020, .0, dist)
    shelf = mix(mix(lin('#2f2d2c'), peb * .8, stone * .75), lin('#4f473a'), d.fbm(.2) * .5)
    z = -.032 * step(0, .016, dist) - .006 + stone * .004 + (d.fbm(.05, 1.4) - .5) * .008
    d.lay(hole * 1., mix(shelf, lin('#1d1c1c'), side * .55), z)
    # Second step: into the bed.
    bowl = .030 * step(0, .022, deep) + .030 * step(.0, .22, deep)
    earth = soil(d, '#211d19', '#4b4338')
    z2 = z - bowl + (d.fbm(.04, 1.4) - .5) * .010
    d.lay(inner * 1., mix(earth, lin('#1a1714'), step(.025, 0, deep) * .55), z2)
    if wet:
        # Fine silt, dried in the lowest place.
        s = step(.12, .2, deep + (d.fbm(.15) - .5) * .06)
        d.lay(s * .85, lin('#4a4339') * (.8 + .35 * d.fbm(.1))[..., None], d.blur(z2, .02))
        a3, b3, _, _ = d.cells(.05, 1, warp=.01, wave=.05)
        c3 = step(.0045, .0015, b3 - a3) * step(.6, 1, s)
        d.lay(c3 * .7, lin('#251f18'))
        d.h -= c3 * .003
    d.drop(gravel(d, 240, (.006, .030), np.clip(inner * .8 * (1 - .75 * wet * (deep > .14)) + hole * .25, 0, 1), rise=.9), dark=.6, reach=.010)
    d.drop(gravel(d, 90, (.004, .015), (~hole) * step(.22, .0, out) * .7), dark=.35, reach=.006)
    return d.done(ao=.85, strength=1.5, steep=2.6)


@picture(MARKS, 2.4, 1.5, 161, name='patch_1', old=0)
@picture(MARKS, 2.4, 1.5, 172, name='patch_2', old=1)
def patch(d, old):
    stone, tone, peb = grain(d, .015 if not old else .019)
    r = d.r
    # A saw-cut box, hands not quite straight; the old one was cut in two goes.
    turn = r.uniform(-.02, .02)
    x, y = d.x - d.w / 2, d.y - d.hh / 2
    x, y = x + y * turn + (d.fbm(.9) - .5) * .05, y - x * turn + (d.fbm(.9) - .5) * .05
    ax, ay = 1.03, .60
    e = np.maximum(np.abs(x) - ax, np.abs(y) - ay)
    if old:
        e = np.minimum(np.maximum(np.abs(x + .28) - .74, np.abs(y) - ay), np.maximum(np.abs(x - .55) - .50, np.abs(y - .10) - .47))
    e = e + (d.fbm(.10, 2.6) - .5) * .014
    ins = step(.004, -.004, e)
    tone2 = d.fbm(.9, 1.9)
    base = mix(lin('#242528'), lin('#2f3033'), tone2) if not old else mix(lin('#303134'), lin('#3f3f41'), tone2)
    col = mix(base, peb * (.7 if not old else .95), stone * (.20 if not old else .36) * (.5 + d.fbm(.3)))
    # Roller laps and a lean band where the mix ran out.
    lap = (d.fbm(.5, 2, sx=6) - .5)
    col = col * (1 + lap * .30)[..., None]
    open_ = step(.62, .72, d.fbm(.4, 1.7) * .75 + d.fbm(.04, 1.2) * .25) * ins
    col = mix(col, lin('#1b1b1c'), open_ * .5 * (1 - stone))
    z = ins * (.007 if not old else -.004) + stone * .0022 - open_ * .003 + (d.fbm(.5) - .5) * .006
    d.lay(ins * .97, col, z)
    # The tar poured along the joint: a hand's width, uneven, run over in places.
    band = np.abs(e + (d.fbm(.5) - .5) * .05) - (.006 + .056 * d.fbm(.45, 3.4)) + (d.fbm(.07, 3.4) - .5) * .008
    tar = step(.002, -.002, band) * step(.22, .27, d.fbm(.5, 3))
    if old:
        tar = tar * (.30 + .70 * step(.40, .55, d.fbm(.40, 1.9) * .6 + d.fbm(.03, 1.4) * .4))
    dull = d.fbm(.12, 1.8)
    d.lay(tar * .94, mix(lin('#131315'), lin('#232326'), dull) * (1 + .35 * old), .005 * step(.0, -.014, band) + .004 + (d.fbm(.12, 3) - .5) * .004)
    if old:
        lines = fracture(d, (.22, .40), [(.80, .62), (1.25, .55), (1.75, .95), (2.2, 1.15)], .0085, 9, 3)
        lines += fracture(d, (.85, 1.35), [(.80, 1.0), (.95, .62), (.90, .2)], .006, 6, 1)
        t = d.sheet()
        broken_road(t, lines, lip=.035)
        k = t.a * step(.07, .0, e)
        d.lay(k, t.c, d.h + t.h)
        # The corner that has let go.
        q = blob(d, .20, .16, .9, .3, 1.98, 1.02)
        a, b, i, n = d.cells(.045, 1, warp=.015, wave=.05)
        lost = d.each(q, i, n) < 0
        dist = nd.distance_transform_edt(lost) / d.ppm
        d.lay(lost * 1., mix(soil(d, '#22201c', '#443e36'), lin('#161413'), step(.02, 0, dist) * .6), -.024 * step(0, .012, dist) + d.fbm(.03) * .005)
        d.drop(gravel(d, 70, (.005, .018), np.clip(lost + step(.12, .0, q) * .15, 0, 1)), dark=.5, reach=.008)
        d.lay(ins * step(.5, .85, d.fbm(.6, 1.8)) * .16, lin('#5a554c'))
    else:
        # A tyre has crossed it, and grit lies along its lee side.
        d.lay(step(.10, .0, e) * step(-.12, .02, e) * step(.55, .8, d.fbm(.3, 1.6)) * .55, soil(d, '#4a4338', '#665d4e'))
        d.drop(gravel(d, 60, (.004, .010), step(.05, .0, np.abs(e)) * .6), dark=.3, reach=.005)
    return d.done(ao=.45, strength=1.5)


@picture(MARKS, .9, .9, 181)
def manhole(d):
    x, y = d.x - .45, d.y - .45
    rr, th = np.hypot(x, y), np.arctan2(y, x)
    # Concrete collar, cracked and chipped, cut into the road.
    e = rr - .405 + (d.fbm(.12, 1.7) - .5) * .040
    ring = step(.003, -.003, e)
    con = mix(lin('#4c4944'), lin('#625e57'), d.fbm(.2, 1.8)) * (.85 + .3 * d.fbm(.012, 1.1))[..., None]
    con = mix(con, lin('#39352e'), step(.5, .8, d.fbm(.16)) * .6)
    h = ring * (.004 + (d.fbm(.03) - .5) * .003)
    d.lay(ring * .97, con, h)
    lines = []
    for t in (.35, 1.9, 3.3, 4.1, 5.4):
        L = jag(d.r, [(.45 + .29 * np.cos(t), .45 + .29 * np.sin(t)), (.45 + .42 * np.cos(t + .12), .45 + .42 * np.sin(t + .12))], .2)
        lines.append((L, .0028 * (.5 + along(d.r, len(L), 6))))
    far, w, _ = d.track(lines, .05)
    d.lay(step(.001, -.001, far - w) * ring * .95, lin('#1a1816'), h - .008)
    d.lay(step(.018, .004, np.abs(e)) * .55, soil(d, '#221f1b', '#453f34'))
    # Iron: a frame, a slot, a lid with raised ribs and a chequer in it.
    iron = mix(lin('#2c2b2c'), lin('#443f3b'), d.fbm(.10, 1.6))
    iron = mix(iron, lin('#4b3527'), step(.52, .75, d.fbm(.09, 1.5)) * .65)
    frame = step(.0015, -.0015, rr - .300)
    d.lay(frame * 1., iron, .007 + 0 * h)
    slot = step(.0055, .0035, np.abs(rr - .272))
    lid = step(.001, -.001, rr - .267)
    u, v = (x + y) / 2 ** .5, (y - x) / 2 ** .5
    g = .040
    cu, cv = (u / g) % 1 - .5, (v / g) % 1 - .5
    flip = ((np.floor(u / g) + np.floor(v / g)) % 2) > 0
    along_, across = np.where(flip, cu, cv), np.where(flip, cv, cu)
    stud = step(1.05, .80, (along_ / .44) ** 2 + (across / .17) ** 2) * step(.206, .202, rr)
    ribs = step(.0065, .0045, np.abs(rr - .218)) + step(.0065, .0045, np.abs(rr - .256))
    spoke = step(.0065, .0045, np.abs(((th / (2 * np.pi) * 16) % 1 - .5) * 2 * np.pi / 16 * rr)) * (rr > .218) * (rr < .256)
    raised = np.clip(stud + ribs + spoke, 0, 1)
    pick = np.zeros_like(rr)
    for s in (-1, 1):
        pick = np.maximum(pick, step(.0015, -.0015, np.hypot(np.maximum(np.abs(x) - .020, 0), y - s * .150) - .0125))
    raised = raised * (1 - step(.03, .024, np.hypot(np.maximum(np.abs(x) - .02, 0), np.abs(y) - .150)))
    worn = step(.30, .7, d.fbm(.22, 1.8))
    c = mix(iron * .72, soil(d, '#1f1c19', '#40392e'), .55 * (1 - raised))
    c = mix(c, mix(iron * 1.25, lin('#6d6b68'), worn * .75), raised)
    d.lay(lid * 1., c, .004 + raised * .0055 + (d.fbm(.02) - .5) * .001)
    d.lay(np.maximum(slot, pick), mix(lin('#0c0b0b'), soil(d, '#1c1814', '#3b3327'), step(.45, .6, d.fbm(.12)) * .7 * (1 - pick)), -.012)
    return d.done(ao=.55, strength=1.25)


@picture(MARKS, .9, .5, 191)
def drain(d):
    x, y = d.x - .45, d.y - .25
    box = lambda a, b: np.maximum(np.abs(x) - a, np.abs(y) - b)
    e = box(.405, .205) + (d.fbm(.10, 1.6) - .5) * .030
    con = mix(lin('#4a4742'), lin('#605c55'), d.fbm(.2, 1.8)) * (.85 + .3 * d.fbm(.012, 1.1))[..., None]
    con = mix(con, lin('#35312a'), step(.45, .8, d.fbm(.14)) * .7)
    d.lay(step(.003, -.003, e) * .97, con, .003 + (d.fbm(.03) - .5) * .003)
    d.lay(step(.016, .003, np.abs(e)) * .5, soil(d, '#221f1b', '#453f34'))
    iron = mix(lin('#2d2c2d'), lin('#454341'), d.fbm(.08, 1.6))
    iron = mix(iron, lin('#4d3728'), step(.5, .72, d.fbm(.07, 1.5)) * .7)
    fr = step(.001, -.001, box(.335, .150))
    d.lay(fr * 1., iron, .003 + 0 * x)
    d.lay(step(.004, .002, np.abs(box(.318, .133))), lin('#0f0e0d'), -.006)
    pit = 0. * x
    for sx in (-1, 1):
        u = x - sx * .152
        k = ((u + .1375) / .0275)
        slot = np.maximum(np.abs((k % 1) - .5) * .0275 - .0082, 0)
        inside = (np.abs(u) < .1375)
        pit = np.maximum(pit, step(.001, -.001, np.hypot(slot, np.maximum(np.abs(y) - .095, 0)) - .0015) * inside)
    bars = step(0, -.002, box(.314, .129)) * (1 - pit)
    d.lay(bars, mix(iron * .85, lin('#6b6864'), step(.4, .8, d.fbm(.15)) * .5), .004 + 0 * x)
    clog = step(.40, .62, d.fbm(.22, 1.8))
    mud = soil(d, '#1b1712', '#453a2a')
    d.lay(pit * 1., mix(lin('#090808'), mud, clog * .85), mix(-.045, -.008, clog) + d.fbm(.02) * .004)
    d.lay(step(.62, .78, d.fbm(.2, 1.7)) * step(.02, -.04, box(.33, .15)) * .8, mud, .004 + d.fbm(.02) * .005)
    heap = step(.25, -.05, np.hypot(x + .18, (y - .05) * 1.3) - .08) * .9 + step(.05, -.02, box(.36, .17)) * .18
    d.drop(leaves(d, 46, heap * step(.0, .05, -e), (.022, .042)), dark=.6, reach=.010)
    return d.done(ao=.55, strength=1.2)


@picture(MARKS, 4.0, .4, 201)
def seal_1(d):
    r = d.r
    a = jag(r, [(.10, .22), (.9, .13), (1.7, .26), (2.5, .17), (3.2, .25), (3.9, .15)], .10, .06)
    s = nd.gaussian_filter1d(a, 1.6, axis=0, mode='nearest')
    w = .024 + .016 * along(r, len(s), 3)
    w[0] = w[-1] = .010
    b = jag(r, [s[len(s) // 3], s[len(s) // 3] + (.10, .10), s[len(s) // 3] + (.24, .16)], .1, .06)
    far, wd, _ = d.track([(s, w), (b, np.linspace(.024, .010, len(b)))], .2)
    e = far - wd * (.55 + .9 * d.fbm(.30, 2.4)) + (d.fbm(.05, 3) - .5) * .010
    k = step(.003, -.003, e)
    wear = step(.24, .36, d.fbm(.3, 1.7) * .75 + d.fbm(.02, 1.2) * .25)
    tar = mix(lin('#131315'), lin('#28282b'), d.fbm(.12, 1.7))
    tar = mix(tar, lin('#4a453d'), step(.6, .85, d.fbm(.25, 1.6)) * .4)
    d.lay(step(.030, .0, e) * .30, lin('#26262a'))
    d.lay(k * (.35 + .62 * wear), tar, step(0, -.014, e) * .006 + (d.fbm(.12, 3) - .5) * .004)
    # The crack has opened again down the middle.
    c = jag(r, s[4:len(s) // 2], .15)
    f2, w2, _ = d.track([(c, .0035 * along(r, len(c), 10))], .1)
    d.lay(step(.001, -.001, f2 - w2) * .9, lin('#0b0b0b'), d.h - .010)
    return d.done(ao=.3, strength=1.6)


@picture(MARKS, 2.0, .36, 206, name='joint_1', open_=.55, weed=26)
@picture(MARKS, 2.0, .36, 217, name='joint_2', open_=.30, weed=9)
def joint(d, open_, weed):
    """The seam between two poured slabs, end to end so that seams join up: crumbled edges, earth in the gap, weeds."""
    r = d.r
    n = d.W
    mid = d.hh / 2
    ends = np.clip(np.minimum(d.x[0], d.w - d.x[0]) / .12, 0, 1)
    off = mid + (d.curve(.5) - .5) * .012 * ends
    e = np.abs(d.y - off[None])
    # Edges have broken away in bites, more here than there.
    a, b, i, m = d.cells(.05, 1.2, warp=.012, wave=.05)
    bite = d.each(e + (d.fbm(.45, 1.8) - .5) * .13 * ends[None], i, m) < .012 + .020 * open_
    bite = bite & (d.fbm(.6, 1.6) < .35 + .45 * open_)
    gap = .0055 + .004 * d.fbm(.3, 1.6)
    k = np.maximum(step(gap + .002, gap - .002, e), d.blur(bite * 1., .0022))
    d.lay(step(.09, .0, e + (d.fbm(.10, 1.5) - .5) * .06) * .34, lin('#3b362f'))
    d.lay(k * .96, soil(d, '#1b1815', '#3d362d'), -.012 * k + (d.fbm(.02) - .5) * .003)
    d.drop(gravel(d, 60, (.003, .009), k * .8), dark=.35, reach=.005)
    for part in (0, 1):
        t = d.sheet()
        for _ in range(weed):
            x = r.uniform(.12, d.w - .12)
            y = off[int(x * d.ppm)]
            for _ in range(r.integers(3, 9)):
                L = r.uniform(.03, .11) * (1.1 - .3 * part)
                blade(t, x + r.normal(0, .012), y + r.normal(0, .005), r.uniform(0, 6.3), L, r.uniform(.0018, .0036), lin(BLADE[r.integers(len(BLADE))]) * r.uniform(.6, 1.1), r.normal(0, .8), r.uniform(.1, .3))
        d.drop(t, dark=.5, reach=.007)
    return d.done(ao=.4, strength=1.3, steep=1.2, guard=(0, 0, 1, 1))


@picture(MARKS, 1.2, 1.2, 211, name='oil_1', spots=9, big=.36)
@picture(MARKS, 1.2, 1.2, 224, name='oil_2', spots=22, big=.22)
def oil(d, spots, big):
    stone, tone, _ = grain(d)
    a = 0 * d.x
    r = d.r
    seep = d.fbm(.35, 1.9)
    for k in range(spots):
        s = big if k == 0 else big * (.05 + .34 * r.random() ** 2.5)
        t, q = r.uniform(0, 7), 0 if k == 0 else r.uniform(.3, 1) ** .7 * .42
        cx, cy = .6 + q * np.cos(t), .6 + q * np.sin(t)
        e = np.hypot(d.x - cx, (d.y - cy) * r.uniform(1, 1.5)) - s * (.45 + 1.1 * seep) + (d.fbm(.03, 1.3) - .5) * .012
        # Soaked in the middle, a dry tide line at the rim.
        soak = step(.008, -.004, e) * (.42 + .50 * step(-.02, -s * .75, e)) + step(.05, 0, e) * .16
        tide = np.exp(-((e + .006) / .006) ** 2) * .18
        a = 1 - (1 - a) * (1 - np.clip(soak + tide, 0, 1) * r.uniform(.7, 1))
    a = a * (.86 + .3 * (d.fbm(.02, 1.2) - .3)) * (1 - .30 * stone * tone)
    d.lay(np.clip(a, 0, .93) * step(.0, .06, d.rim()), mix(lin('#151517'), lin('#262320'), d.fbm(.3)), stone * .0012)
    return d.done(ao=0, strength=1.0)


@picture(MARKS, 4.0, .5, 231)
def skid(d):
    stone, tone, _ = grain(d)
    k = 0 * d.x
    wob = lambda a, b, c: a + b * np.sin(d.x * .8 + c) + (d.curve(2)[None] - .5) * .01
    for mid, hw, x0, x1, power in ((wob(.17, .035, .5), .085, .08, 3.92, .98), (wob(.345, .03, 2.6), .080, .55, 3.35, .72)):
        v = (d.y - mid) / hw
        band = step(1.04, .94, np.abs(v) + (d.fbm(.02, 1.2) - .5) * .10)
        ribs = 1 - .62 * np.clip(sum(np.exp(-((v - g) / .055) ** 2) for g in (-.52, 0, .52)), 0, 1)
        shoulder = .74 + .4 * step(.35, .95, np.abs(v))
        # It bites late, lets go, bites again.
        run = step(x0, x0 + 1.1, d.x) * step(x1, x1 - .30, d.x)
        judder = .78 + .34 * (d.curve(.35, 1.5)[None] - .3)
        k = np.maximum(k, band * ribs * shoulder * run * judder * power)
    dry = .50 + .65 * step(.15, .75, stone * .7 + d.fbm(.03, 1.2) * .5)
    d.lay(np.clip(k * dry, 0, .85), lin('#151517'))
    return d.done(ao=0)


@picture(MARKS, 1.6, 1.6, 241, name='leaves')
def dead_leaves(d):
    e = blob(d, .62, .52, .9, .7)
    where = step(.16, -.35, e) ** 1.5 + step(.25, .0, e) * .05
    d.lay(step(.10, -.4, e) * step(.35, .7, d.fbm(.15, 1.6)) * .55, soil(d, '#221d17', '#40372a'), d.fbm(.03) * .003)
    crumbs = leaves(d, 260, where, (.007, .016), kinds=('long', 'ivy'))
    d.drop(crumbs, dark=.3, reach=.005)
    d.drop(leaves(d, 105, where, (.028, .060)), dark=.65, reach=.012)
    d.drop(leaves(d, 75, where, (.030, .068)), dark=.65, reach=.012)
    # A twig or two.
    for _ in range(4):
        x, y, a = d.r.uniform(.4, 1.2), d.r.uniform(.4, 1.2), d.r.uniform(0, 3.1)
        L = jag(d.r, [(x, y), (x + np.cos(a) * .2, y + np.sin(a) * .2)], .10, .03)
        far, w, _ = d.track([(L, np.linspace(.0042, .0018, len(L)))], .05)
        d.lay(step(.02, 0, far) * .35, lin('#17161a'))
        d.lay(step(.0005, -.0005, far - w), lin('#4a3d30'), d.h + .010 * np.sqrt(np.clip(1 - (far / .006) ** 2, 0, 1)))
    return d.done(ao=.45, strength=1.1, steep=1.4)


BLADE = ['#6d6549', '#5a5540', '#7a705a', '#4c4a36', '#565039']


def blade(d, x, y, ang, length, wide, col, bend, rise=.05):
    """One blade of grass from its root: tapered, bent, brighter along its lit half."""
    n = 14
    t = np.linspace(0, 1, n)
    a = ang + bend * t ** 1.4
    px, py = x + np.cumsum(np.cos(a)) * length / n, y + np.sin(a).cumsum() * length / n
    q = d.ppm
    m = wide * 2 + 2 / q
    x0, x1 = max(0, int((px.min() - m) * q)), min(d.W, int((px.max() + m) * q) + 1)
    y0, y1 = max(0, int((py.min() - m) * q)), min(d.H, int((py.max() + m) * q) + 1)
    if x0 >= x1 or y0 >= y1:
        return
    w = np.s_[y0:y1, x0:x1]
    X, Y = d.x[w][..., None], d.y[w][..., None]
    ax, ay, bx, by = px[:-1], py[:-1], px[1:], py[1:]
    dx, dy = bx - ax, by - ay
    u = np.clip(((X - ax) * dx + (Y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    ex, ey = X - ax - u * dx, Y - ay - u * dy
    dd = np.hypot(ex, ey)
    i = dd.argmin(-1)
    pick = lambda v: np.take_along_axis(v, i[..., None], -1)[..., 0]
    dist, s = pick(dd), (i + pick(u)) / (n - 1)
    side = np.sign(pick(ex) * np.take(-dy, i) + pick(ey) * np.take(dx, i))
    half = wide * np.sin(np.pi * np.clip(s * .82 + .14, 0, 1)) ** .8
    k = step(.0004, -.0004, dist - half)
    k = k * (k >= 0)
    c = col * ((.62 + .55 * s) * (1 + .16 * side) * (1 - .35 * np.exp(-(dist / .0012) ** 2)))[..., None]
    h = .004 + rise * np.sin(np.pi * s * .8) * length + (half - dist) * .5
    old = d.a[w]
    al = k + old * (1 - k)
    tt = np.where(al > 1e-6, k / np.maximum(al, 1e-6), 0)
    d.c[w], d.a[w], d.h[w] = mix(d.c[w], c, tt), al, mix(d.h[w], np.maximum(h, d.h[w] * .5 + h * .5), k)


@picture(MARKS, .7, .7, 251, name='weeds_1', tufts=((.35, .36, 1.0, 95), (.20, .44, .55, 30), (.50, .27, .6, 34)), broad=5)
@picture(MARKS, .7, .7, 263, name='weeds_2', tufts=((.27, .33, .75, 46), (.43, .37, .85, 58), (.54, .43, .45, 22), (.15, .30, .4, 16)), broad=11)
def weeds(d, tufts, broad):
    r = d.r
    pts = sorted((x, y) for x, y, _, _ in tufts)
    lines = fracture(d, (.05, pts[0][1] + r.uniform(-.05, .05)), [*pts, (.65, pts[-1][1] + r.uniform(-.06, .06))], .009, 5, 1, reach=(.05, .16))
    broken_road(d, lines, lip=.03)
    near = sum(step(.16 * s, 0, np.hypot(d.x - x, d.y - y)) for x, y, s, _ in tufts)
    d.lay(np.clip(near, 0, 1) * step(.25, .6, d.fbm(.08, 1.5)) * .85, soil(d, '#211d18', '#443c31'), d.fbm(.03) * .006)
    # Broad leaves flat on the ground, then the grass over them, the old straw lowest.
    t = d.sheet()
    for _ in range(broad):
        x, y, s, _ = tufts[r.integers(len(tufts))]
        a, L = r.uniform(0, 6.3), r.uniform(.035, .065) * (.6 + .5 * s)
        t.stamp(x + np.cos(a) * L * 1.1, y + np.sin(a) * L * 1.1, a, L * 1.2, leaf(r, L, lin(['#4a4a36', '#555038', '#4d4436'][r.integers(3)]) * r.uniform(.8, 1.2), 'long', .7))
    d.drop(t, dark=.6, reach=.010)
    for part in (0, 1, 2):
        t = d.sheet()
        for x, y, s, n in tufts:
            for _ in range(n // 3):
                a = r.uniform(0, 6.3)
                L = s * r.uniform(.09, .27) * (1.15 - .25 * part)
                col = lin(BLADE[r.integers(len(BLADE))]) * r.uniform(.6, 1.15)
                blade(t, x + r.normal(0, .016) * s, y + r.normal(0, .012) * s, a, L, r.uniform(.0022, .0048), col, r.normal(0, .8), r.uniform(.1, .3))
        d.drop(t, dark=.55, reach=.009)
    return d.done(ao=.35, strength=.8, steep=1.0)


@picture(MARKS, 2.0, 2.0, 271)
def dust(d):
    stone, tone, _ = grain(d)
    e = blob(d, .80, .62, .95, .9)
    thick = step(.20, -.75, e)
    # Laid down by wind: long low ripples, thin where the road's stones stand up.
    wind = d.shift(d.fbm(.16, 2.4, sx=.45, sy=1.6), (d.fbm(.8) - .5) * .25, 0)
    k = thick * 1.55 + (d.fbm(.22, 1.6) - .5) * .7 * step(0, .4, thick) + (wind - .5) * .45 * step(0, .3, thick)
    k = k - (1 - np.clip(k, 0, 1)) * (stone * .35 + (d.fbm(.02, 1.2) - .5) * .5) * step(0, .25, thick)
    k = d.blur(np.clip(k * .92, 0, 1), .006) * step(.02, .30, d.rim())
    sand = mix(lin('#48433a'), lin('#5b5449'), d.fbm(.4, 1.8)) * (.86 + .28 * d.fbm(.012, 1.0))[..., None]
    sand = sand * (.88 + .24 * wind)[..., None]
    d.lay(k * .86, sand, k * .003 + (d.blur(wind, .008) - .5) * .007 * k)
    d.drop(gravel(d, 130, (.003, .010), k * .5), dark=.3, reach=.005)
    return d.done(ao=.15, strength=1.2)


@picture(MARKS, 1.8, 1.8, 281)
def rubble_scatter(d):
    e = blob(d, .62, .55, .9, .7, .92, .86)
    where = step(.28, -.45, e) ** 2.2
    d.lay(step(.15, -.4, e) * step(.32, .7, d.fbm(.14, 1.5)) * .8, mix(soil(d, '#3c3832', '#625c52'), lin('#6f6a61'), step(.6, .85, d.fbm(.2)) * .6), d.fbm(.02, 1.3) * .004)
    grey = ['#57544e', '#4c4a45', '#625f59', '#403f3c', '#533e36', '#4a3831']
    d.drop(gravel(d, 900, (.003, .010), where + step(.33, .1, e) * .04, grey), dark=.35, reach=.005)
    d.drop(gravel(d, 190, (.009, .034), where, grey, .8, .55), dark=.6, reach=.010)
    # Lumps: concrete, and corners of brick with mortar still on them.
    t, r = d.sheet(), d.r
    for k in range(22):
        a, q = r.uniform(0, 6.3), r.random() ** .8 * .50
        x, y, s = .92 + q * np.cos(a) * 1.1, .86 + q * np.sin(a), r.uniform(.028, .062)
        if k % 2:
            t.stamp(x, y, r.uniform(0, 7), s * 1.7, rock(r, s, lin(grey[r.integers(3)]) * r.uniform(.8, 1.15), .9, .6))
        else:
            t.stamp(x, y, r.uniform(0, 7), s * 1.9, half_brick(r, s))
    d.drop(t, dark=.75, reach=.016)
    return d.done(ao=.5, strength=1.2, steep=2.0)


def half_brick(r, s):
    """A broken brick for stamp(): one square end, one jagged; lime on one side."""
    L, B = s * r.uniform(1.1, 1.6), s * r.uniform(.6, .75)
    ph, cut, lime = r.uniform(0, 7), r.uniform(-.5, .5), r.random() < .6
    col = lin(['#513c34', '#5a443b', '#483630'][r.integers(3)]) * r.uniform(.8, 1.1)

    def f(u, v):
        end = L * .75 + cut * v + .10 * s * np.sin(v / s * 7 + ph) + .05 * s * np.sin(v / s * 17 + 2 * ph)
        e = np.minimum(np.minimum(u + L, end - u), B - np.abs(v)) + .0015 * np.sin(u * 300 + ph) * np.sin(v * 260)
        z = np.clip(e * 3.2, 0, s * .8) + .002 * np.sin(u * 130 + ph) * np.sin(v * 110)
        pale = lime * step(.25, .5, np.sin(u / s * 2.1 + ph) * .5 + .3 + .3 * np.sin(v / s * 5 + ph))
        c = mix(col * (.88 + .24 * r.random(u.shape))[..., None], lin('#686359'), pale * .7)
        return step(0, .0015, e), c * (.75 + .3 * step(0, .012, e))[..., None], z
    return f


# litter -------------------------------------------------------------------
def crumple(d, deep=1.0):
    """Paper that was folded, rained on and dried: a few straight creases and slow waves between them."""
    z = (d.blur(d.fbm(.16, 3.2), .004) - .5) * .022
    for _ in range(9):
        t, x, y = d.r.uniform(0, np.pi), d.r.uniform(.2, d.w - .2), d.r.uniform(.2, d.hh - .2)
        s = (d.x - x) * np.cos(t) + (d.y - y) * np.sin(t) + (d.fbm(.3, 3) - .5) * .02
        z = z + np.minimum(np.abs(s), .06) * d.r.choice([-1, 1]) * d.r.uniform(.04, .13)
    return z * deep


def sheet_of(d, cx, cy, ang, w, h, col, print_=None, fold=None, crease=1.0, torn=.004):
    """A piece of paper or card on its own canvas; print_(u, v) → how dark the ink is."""
    t = d.sheet()
    ca, sa = np.cos(ang), np.sin(ang)
    x, y = d.x - cx, d.y - cy
    u, v = x * ca + y * sa, -x * sa + y * ca
    e = np.maximum(np.abs(u) - w / 2, np.abs(v) - h / 2) + (d.fbm(.05, 1.5) - .5) * torn
    z = crumple(d, deep=crease)
    c = np.broadcast_to(col, d.c.shape) * (.80 + .36 * d.fbm(.10, 1.8))[..., None]
    c = mix(c, lin('#4b443a'), step(.50, .78, d.fbm(.14, 1.7)) * .55)
    if print_:
        c = mix(c, lin('#2f2f31'), np.clip(print_(u, v), 0, 1) * .70 * step(.25, .5, d.fbm(.06)))
    if fold:
        # A corner turned over: its back is plain and it throws a line of dark.
        n, o = np.array([np.cos(fold), np.sin(fold)]), .32 * (w + h) / 2
        s = u * n[0] + v * n[1] - o
        back = (s < 0) & (s > -.045) & (np.maximum(np.abs(u - 2 * s * n[0]) - w / 2, np.abs(v - 2 * s * n[1]) - h / 2) < 0)
        e = np.maximum(e, s)
        c = mix(c, np.asarray(col) * .82, back * 1.)
        c = c * (1 - .45 * np.exp(-((s + .048) / .005) ** 2) * (s < -.045))[..., None]
        z = z + back * .006
    k = step(.0012, -.0012, e)
    t.lay(k, c, .003 + z + 0 * x)
    return t


def lines_of_print(cols=1, w=.2, h=.28, head=.05):
    """Ink of a printed page: a headline, a picture and rows of words."""
    def f(u, v):
        inside = (np.abs(u) < w * .43) & (np.abs(v) < h * .45)
        cu = ((u / (w * .86) + .5) * cols) % 1
        row = np.abs(((v / .016) % 1) - .5) < .25
        word = np.sin(u * 260 + np.floor(v / .016) * 2.4) + np.sin(u * 121 + np.floor(v / .016) * 5.1) > -.9
        text = row & word & (cu > .05) & (cu < .95) & (v > -h * .45 + head)
        title = (np.abs(v + h * .45 - head * .45) < head * .26) & (np.sin(u * 160) > -.75)
        photo = (cu > .05) & (cu < .95) & (u < 0) & (np.abs(v - h * .08) < h * .13)
        return inside * (np.where(photo, .75, text * .55 + title * 1.))
    return f


@picture(MARKS, 1.6, 1.6, 291)
def litter(d):
    r = d.r
    d.lay(step(.0, -.5, blob(d, .7, .6, 1.0, .6)) * step(.4, .75, d.fbm(.15, 1.6)) * .5, soil(d))
    grey, news, card = lin('#7a766d'), lin('#6b675e'), lin('#494136')
    d.drop(sheet_of(d, .62, .58, .35, .40, .29, news, lines_of_print(4, .40, .29, .045), 2.5, 1.4), dark=.6)
    d.drop(sheet_of(d, .85, .72, -.5, .30, .40, news * .9, lines_of_print(3, .30, .40, .05), .9, 1.6), dark=.6)
    d.drop(sheet_of(d, 1.18, .47, 1.15, .21, .297, grey, lines_of_print(1, .21, .297, .03), None, 1.0), dark=.55)
    d.drop(sheet_of(d, .40, 1.05, -1.0, .21, .297, grey * .85, lines_of_print(1, .21, .297, .03), -.7, 1.7), dark=.6)
    d.drop(sheet_of(d, 1.15, 1.22, .15, .148, .21, grey * .95, None, 3.6, 2.2), dark=.6)
    # Cardboard: torn from a box, flutes showing where the top ply is gone.
    for cx, cy, a, w, h in ((.88, 1.10, .5, .34, .21), (.30, .55, -.3, .15, .10), (1.33, .90, 1.9, .12, .17)):
        t = sheet_of(d, cx, cy, a, w, h, card, None, None, .5, .030)
        u = (d.x - cx) * np.cos(a) + (d.y - cy) * np.sin(a)
        bare = step(.55, .60, d.fbm(.14, 1.7))
        t.c = mix(t.c, card * (1.12 + .28 * np.sin(u * 900))[..., None], bare)
        t.h = t.h * .7 + .004 + bare * (np.sin(u * 900) * .0008 - .0015)
        t.c = t.c * (1 - .35 * step(.5, .75, d.fbm(.12)))[..., None]
        d.drop(t, dark=.7, reach=.014)
    # Balled paper.
    for cx, cy, s in ((.68, .93, .036), (1.22, .78, .028), (.52, .33, .024)):
        t = d.sheet()
        for _ in range(16):
            t.stamp(cx + r.normal(0, s * .4), cy + r.normal(0, s * .4), r.uniform(0, 7), s * 1.4, rock(r, s * r.uniform(.4, .8), grey * r.uniform(.7, 1.1), 1.0, .7), pile=False)
        d.drop(t, dark=.7, reach=.012)
    for cx, cy, a, tint in ((.98, .36, .5, '#7c7e80'), (.55, 1.27, 2.0, '#565c62')):
        t = d.sheet()
        t.stamp(cx, cy, a, .09, can(r, lin(tint)))
        d.drop(t, dark=.7, reach=.010)
    # Cigarette ends, a bottle top, scraps.
    t = d.sheet()
    for _ in range(9):
        t.stamp(r.uniform(.3, 1.3), r.uniform(.3, 1.3), r.uniform(0, 7), .02, stub(lin('#8a857a')))
    for _ in range(26):
        s = r.uniform(.006, .020)
        t.stamp(r.uniform(.2, 1.4), r.uniform(.2, 1.4), r.uniform(0, 7), s * 1.6, rock(r, s, [grey, card, news][r.integers(3)] * r.uniform(.7, 1.1), .15, .15))
    d.drop(t, dark=.5, reach=.006)
    return d.done(ao=.35, strength=1.1, steep=1.5)


def stub(col):
    def f(u, v):
        m = step(.0005, -.0005, np.maximum(np.abs(u) - .013, np.abs(v) - .0036))
        return m, np.where((u > .004)[..., None], lin('#6b533b'), col), .006 * np.sqrt(np.clip(1 - (v / .0037) ** 2, 0, 1))
    return f


def can(r, paint):
    """A drinks can trodden flat: bare rims, dull faded paint, creased across the middle."""
    ph = r.uniform(0, 7)

    def f(u, v):
        waist = .030 + .006 * np.cos(u * 60 + ph) - .004 * np.cos(u * 25)
        e = np.maximum(np.abs(v) - waist, np.abs(u) - .058)
        end = np.abs(u) > .049
        fold = np.sin(u * 210 + ph + v * 60) * np.sin(v * 95 + u * 45)
        z = .010 * np.sqrt(np.clip(1 - (v / .036) ** 2, 0, 1)) + .0035 * fold * ~end
        c = np.where(end[..., None], lin('#85858a'), paint) * (.8 + .3 * fold)[..., None]
        band = (np.abs(v - .006) < .008) & ~end
        c = np.where(band[..., None], c * .6 + lin('#8b867b') * .25, c)
        c = mix(c, lin('#4a3a2e'), step(.3, .8, np.sin(u * 77 + 2 * ph) * np.sin(v * 140 + ph)) * .5)
        return step(.0008, -.0008, e), c, z
    return f


# road paint -----------------------------------------------------------------
def road_paint(d, inside, wear=.5, tracks=None, white='#858178'):
    """Paint where `inside` (m, > 0 inside) that years of tyres have eaten: gone from the stones' tops first, then in
    flakes; a grey ghost stays in the pores. wear 0 … 1."""
    stone, tone, _ = grain(d, .017)
    e = inside + (d.fbm(.035, 1.5) - .5) * .010
    k = step(-.0015, .0015, e)
    a, b, i, n = d.cells(.05, 1.1, warp=.012, wave=.05)
    flake = d.per(i, n)
    thick = 1.12 - wear * .75 + (d.fbm(.60, 2.0, .7, 1.8) - .5) * .95 + (d.fbm(.07, 1.3, .7, 2.2) - .5) * .85
    if tracks is not None:
        thick = thick - tracks * .55
    thick = thick - (1 - step(0, .03, inside)) * .22
    body = step(.22, .62, thick - stone * (.30 + .50 * tone))
    body = body * (1 - (flake + thick * .75 < .62)) * (1 - .8 * step(.0055, .0015, (b - a) + (d.fbm(.02) - .5) * .006) * step(1.0, .55, thick))
    ghost = (.10 + .20 * step(-.1, .5, thick)) * (1 - .5 * stone)
    lines = []
    span = max(d.w, d.hh)
    for _ in range(max(2, int(span * 1.6))):
        x, y, t = d.r.uniform(0, d.w), d.r.uniform(0, d.hh), d.r.uniform(-.5, .5) + (np.pi / 2 if d.w > d.hh else 0)
        L = d.r.uniform(.25, .7)
        v = np.array([np.cos(t), np.sin(t)]) * L / 2
        q = jag(d.r, [(x - v[0], y - v[1]), (x, y + d.r.normal(0, .02)), (x + v[0], y + v[1])], .2)
        lines.append((q, .0055 * (.3 + along(d.r, len(q), 9)) * np.sin(np.linspace(.1, 3.04, len(q)))))
    far, w, _ = d.track(lines, .06)
    crack_ = step(.0015, -.0015, far - w + (d.fbm(.015) - .5) * .004)
    body = body * (1 - step(.010, .0, far - w) * step(.35, .6, d.fbm(.05)))
    grime = d.fbm(.35, 1.8)
    col = mix(lin(white), lin('#5f5b52'), step(.42, .85, grime)) * (.84 + .32 * d.fbm(.06, 1.5))[..., None]
    if tracks is not None:
        col = col * (1 - .35 * tracks)[..., None]
    d.lay(k * np.maximum(ghost, body * .93), col, k * body * .0022)
    d.lay(crack_ * k * .85, lin('#19181a'), d.h * 0 - .006)
    return d.done(ao=.15, strength=1.4)


def box_in(d, x0, y0, x1, y1):
    return np.minimum(np.minimum(d.x - x0, x1 - d.x), np.minimum(d.y - y0, y1 - d.y))


@picture(MARKS, .16, 3.0, 301, name='line', wear=.50, m=.022)
@picture(MARKS, .55, 2.7, 312, name='bar', wear=.60, m=.030)
@picture(MARKS, .14, 5.0, 323, name='bay', wear=.62, m=.020)
def strip(d, wear, m):
    wave = (d.fbm(1.2)[:, :1] - .5) * .010
    tr = None
    if d.w > .4:
        tr = np.exp(-((d.y - .85) / .28) ** 2) + np.exp(-((d.y - 2.05) / .28) ** 2) * .8
    return road_paint(d, box_in(d, m + wave, m + .02, d.w - m + wave, d.hh - m - .02), wear, tr)


def solid(d, outer, holes=()):
    """Signed distance (m, > 0 inside) of a polygon with holes."""
    im = Image.new('1', (d.W, d.H))
    dr = ImageDraw.Draw(im)
    px = lambda poly: [(x * d.ppm, y * d.ppm) for x, y in poly]
    for poly in outer:
        dr.polygon(px(poly), fill=1)
    for poly in holes:
        dr.polygon(px(poly), fill=0)
    m = np.asarray(im)
    return (nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)) / d.ppm


@picture(MARKS, 1.0, 2.6, 331)
def arrow(d):
    a = [[(.425, 2.54), (.425, 1.02), (.10, 1.02), (.50, .06), (.90, 1.02), (.575, 1.02), (.575, 2.54)]]
    return road_paint(d, solid(d, a), .52, np.exp(-((d.x - .50) / .22) ** 2) * step(.3, .7, d.fbm(1.0)))


@picture(MARKS, 2.0, 1.3, 341)
def stop(d):
    tr = np.exp(-((d.x - .42) / .20) ** 2) * .8 + np.exp(-((d.x - 1.62) / .20) ** 2) * .9
    return road_paint(d, solid(d, *(DUR() if SAY['stop'] == 'DUR' else STOP())), .46, tr)


def STOP():
    s, h, t, b = .125, .150, .07, 1.23
    w = .39
    S_ = [(.11, t), (w - .11, t), (w, .19), (w, .40), (w - s, .40), (w - s, .25), (w - .15, t + h), (.15, t + h), (s, .25), (s, .50), (.16, .575),
          (w - .11, .575), (w, .69), (w, 1.11), (w - .11, b), (.11, b), (0, 1.11), (0, .90), (s, .90), (s, 1.05), (.15, b - h), (w - .15, b - h),
          (w - s, 1.05), (w - s, .80), (w - .16, .725), (.11, .725), (0, .61), (0, .19)]
    T_ = [(0, t), (.43, t), (.43, t + h), (.215 + s / 2, t + h), (.215 + s / 2, b), (.215 - s / 2, b), (.215 - s / 2, t + h), (0, t + h)]
    O = [(.11, t), (w - .11, t), (w, .19), (w, 1.11), (w - .11, b), (.11, b), (0, 1.11), (0, .19)]
    Oi = [(.15, t + h), (w - .15, t + h), (w - s, .25), (w - s, 1.05), (w - .15, b - h), (.15, b - h), (s, 1.05), (s, .25)]
    P = [(0, t), (w - .11, t), (w, .19), (w, .66), (w - .11, .78), (s, .78), (s, b), (0, b)]
    Pi = [(s, t + h), (w - .15, t + h), (w - s, .25), (w - s, .59), (w - .15, .63), (s, .63)]
    at = lambda q, x: [(px + x, py) for px, py in q]
    return [at(S_, .075), at(T_, .555), at(O, 1.075), at(P, 1.555)], [at(Oi, 1.075), at(Pi, 1.555)]


def DUR():
    s, t, b = .150, .07, 1.23
    D_ = [(.08, t), (.42, t), (.60, .27), (.60, 1.03), (.42, b), (.08, b)]
    Di = [(.08 + s, t + s), (.36, t + s), (.60 - s, .33), (.60 - s, .97), (.36, b - s), (.08 + s, b - s)]
    U = [(.74, t), (.74 + s, t), (.74 + s, .99), (.95, b - s), (1.05, b - s), (1.11, .99), (1.11, t), (1.26, t), (1.26, 1.04), (1.10, b), (.90, b), (.74, 1.04)]
    R_ = [(1.40, t), (1.76, t), (1.92, .24), (1.92, .56), (1.79, .71), (1.93, b), (1.765, b), (1.635, .75), (1.55, .75), (1.55, b), (1.40, b)]
    Ri = [(1.55, t + s), (1.70, t + s), (1.77, .30), (1.77, .52), (1.70, .75 - s), (1.55, .75 - s)]
    return [D_, U, R_], [Di, Ri]


def floor_left(d, spacing, wild=.85):
    """What the diggers left of a floor: a ragged piece that has broken along its own cracks. < 0 inside, in metres."""
    x, y = np.abs(d.x - d.w / 2) - d.w * .36, np.abs(d.y - d.hh / 2) - d.hh * .34
    e = np.maximum(x, y) + (d.fbm(.9, 2.0) - .5) * wild
    a, b, i, n = d.cells(spacing, 1.2, warp=.03, wave=.12)
    a2, b2, j, m = d.cells(spacing * .28, 1.1, warp=.012, wave=.05)
    e = d.each(e, i, n) * .75 + d.each(e, j, m) * .25
    return np.maximum(e, .05 - d.rim())


def slab_dirt(d, gone, reach=.10):
    """Earth creeps in over the broken edge."""
    near = d.blur(gone * 1., reach * .5)
    k = step(.30, .75, near + (d.fbm(.10, 1.5) - .5) * .55) * (1 - gone)
    d.lay(k * .85, lin('#3a332b') * (.75 + .5 * d.fbm(.02, 1.2))[..., None], d.h + k * .002)


@picture(MARKS, 2.6, 2.0, 351)
def slab_1(d):
    """The tiled floor of a kitchen that is no more."""
    r = d.r
    e = floor_left(d, .30)
    screed = e < .06
    grit = d.fbm(.010, 1.0)
    d.lay(screed * 1., mix(lin('#55514a'), lin('#6b665d'), d.fbm(.25, 1.8)) * (.75 + .5 * grit)[..., None], .010 * step(.06, .045, e) + (d.fbm(.02, 1.2) - .5) * .003)
    T = .20
    u, v = d.x / T, d.y / T
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    n = i + j * 64
    fate, tone = r.random(4096)[n % 4096], r.random(4096)[(n * 7 + 3) % 4096]
    # A tile goes as a whole, or a corner of it.
    mean = d.each(e, n, 4096)
    a, b, q, m = d.cells(.13, 1.2)
    lost = (mean + (fate - .5) * .16 > -.045) | ((fate > .72) & (r.random(m)[q] > .45)) | (e > .02)
    fu, fv = np.abs(u - i - .5), np.abs(v - j - .5)
    joint = step(.5 - .012, .5 - .024, np.maximum(fu, fv) + (d.fbm(.02) - .5) * .008)
    tile = joint * (1 - lost)
    pale, dark = lin('#8b8578'), lin('#5e4c43')
    col = np.where(((i + j) % 2 == 0)[..., None], pale, dark) * (.82 + .30 * tone)[..., None] * (.86 + .28 * d.fbm(.15, 1.7))[..., None]
    crack_ = step(.0035, .001, b - a) * (fate > .45)
    col = mix(col, lin('#26221e'), crack_ * .8)
    grime = step(.40, .80, d.fbm(.45, 1.9) * .7 + d.fbm(.05, 1.3) * .3)
    col = mix(col, lin('#453e35'), grime * .62)
    d.lay(tile, col, .020 + (tone - .5) * .003 - crack_ * .003)
    slab_dirt(d, e >= .06)
    return d.done(ao=.8, strength=1.0)


# STAINS =====================================================================
def runs(d, wave, reach, soft=2.2, cut_=(.40, .90)):
    """Water that ran down from the top: every thread with its own strength and length, straying a little as it goes."""
    x = d.x + (d.blur(d.fbm(.7, 3.2, 1, 1.6), .01) - .5) * .10 * step(0, 1.2, d.y)
    i = (x * d.ppm - .5) % (d.W - 1)
    at = lambda v: np.interp(i, np.arange(d.W), v)
    much, far = step(*cut_, at(d.curve(wave, soft))), at(d.curve(wave * 2.2, 2.4))
    v = np.clip(d.y / (reach * (.30 + 1.25 * far)), 0, 1.6)
    return much * np.exp(-(v * 1.3) ** 1.8)


@picture(STAINS, 1.2, 2.0, 401, name='streak_1', kind='ends')
@picture(STAINS, 1.2, 2.0, 412, name='streak_2', kind='curtain')
@picture(STAINS, 1.2, 2.0, 423, name='streak_3', kind='leak')
def streak(d, kind):
    y, u = d.y / d.hh, d.x / d.w
    drift = (d.blur(d.fbm(.8, 3, 1, 2), .01) - .5) * .10
    side = step(.0, .16, np.minimum(u, 1 - u) + drift * .5)
    if kind == 'ends':
        # A sill sheds its water at its two ends.
        env = np.exp(-(np.abs(u - .17 + drift) / (.075 + .07 * y)) ** 1.6) * 1.05 + np.exp(-(np.abs(u - .82 + drift) / (.10 + .09 * y)) ** 1.6) * .85 + .20 * step(.35, .0, y)
    elif kind == 'curtain':
        env = (.45 + .75 * step(.30, .75, d.fbm(.45, 2, 1, 4)))
    else:
        env = np.exp(-(np.abs(u - .48 + drift * 1.8) / (.09 + .15 * y)) ** 1.7) * 1.25 + .06
    body = runs(d, .34, 1.7, 2.6, (.25, .85)) * .55 + np.exp(-(y / .42) ** 1.5) * .35
    k = 1 - (1 - body) * (1 - runs(d, .10, 1.4) * .55) * (1 - runs(d, .035, 1.1, 1.9) * .42)
    k = k * env * side * step(1, .62, y)
    # Rough plaster holds the dirt in its grain; the start under the sill is ragged.
    k = k * (.55 + .90 * d.fbm(.014, 1.1)) * (.62 + .76 * d.fbm(.10, 1.7, 1, 1.8))
    k = np.clip(k * 1.12, 0, .86) * step(.012, .070 + .10 * d.curve(.12)[None], d.y + (d.fbm(.02) - .5) * .02)
    col = mix(lin('#4b453b'), lin('#26231f'), step(.10, .65, k))
    col = mix(col, lin('#3d3d31'), step(.5, .8, d.fbm(.25)) * .5)
    d.lay(k, col)
    if kind == 'leak':
        # Lime washed out of the wall dries pale beside the wet way, and a little iron comes with it.
        off = u - .48 + drift * 1.8
        edge = np.exp(-((np.abs(off) - .10 - .10 * y) / .035) ** 2) * step(.06, .22, y) * step(.9, .45, y)
        d.lay(edge * step(.40, .75, d.fbm(.05, 1.5, 1, 4)) * .55, lin('#948e81'))
        core = np.exp(-(off / (.035 + .03 * y)) ** 2) * step(.75, .1, y) * step(.02, .06, y)
        d.lay(core * step(.35, .7, d.fbm(.05, 1.6, 1, 5)) * .45, lin('#46362b'))
    return d.done(ao=0)


@picture(STAINS, .6, 1.6, 431)
def rust_1(d):
    m = .30 + (d.blur(d.fbm(.9, 3.2, 1, 1.4), .01) - .5) * .07
    src = np.hypot((d.x - .30) / 1.0, (d.y - .13) / .85)
    spread = np.abs(d.x - m)
    long = np.exp(-(spread / (.055 + .085 * step(.0, .9, d.y))) ** 2) * step(1.56, .20, d.y) * step(.09, .15, d.y)
    k = long * (.42 + .75 * runs(d, .07, 2.6, 2.0, (.3, .8)) + .45 * runs(d, .022, 2.0, 1.8)) * (.65 + .7 * d.fbm(.08, 1.6, 1, 4))
    spot = step(.115, .01, src + (d.fbm(.08, 1.6) - .5) * .07)
    k = np.clip((k + spot * .9) * (.72 + .55 * d.fbm(.02, 1.2)), 0, .9)
    col = mix(lin('#5e4637'), lin('#3f2a1f'), step(.2, .8, k))
    d.lay(k, col)
    # What rusts: the stub of a bracket and two bolts.
    for x, y in ((.265, .115), (.335, .118)):
        r = np.hypot(d.x - x, d.y - y)
        d.lay(step(.013, .010, r), lin('#33241d') * (.7 + .6 * d.fbm(.01, 1))[..., None], .010 * np.sqrt(np.clip(1 - (r / .013) ** 2, 0, 1)))
    b = np.maximum(np.abs(d.x - .30) - .055, np.abs(d.y - .115) - .021)
    d.lay(step(.002, -.001, b) * (np.hypot(d.x - .265, d.y - .115) > .013) * (np.hypot(d.x - .335, d.y - .118) > .013),
          mix(lin('#3b2a21'), lin('#2b2624'), d.fbm(.03, 1.3)), .005 + 0 * d.x)
    return d.done(ao=.4)


@picture(STAINS, 1.8, 2.2, 441, name='soot_1', lean=0, high=1.0)
@picture(STAINS, 1.8, 2.2, 452, name='soot_2', lean=.22, high=.82)
def soot(d, lean, high):
    t = np.clip((d.hh - .03 - d.y) / (d.hh - .10) / high, 0, 1.4)
    lick = d.shift(d.fbm(.45, 2.8, 1, 2.4), (d.blur(d.fbm(.9, 3.4), .02) - .5) * .18, 0)
    wisp = d.shift(d.fbm(.13, 2.2, 1, 3.0), (d.blur(d.fbm(.5, 3.4), .02) - .5) * .12, 0)
    # The smoke rolls up as one body and thins; its edge frays, its middle stays shut.
    rise = t * (1 - (lick - .5) * .75 * step(.05, .6, t))
    half = .56 + .24 * rise ** 1.1 + (lick - .5) * .42 * step(0, .5, t) + (wisp - .5) * .10
    x = np.abs(d.x - .9 - lean * t ** 1.5)
    core = np.exp(-(x / np.maximum(half, .2)) ** mix(6., 2.4, step(0, .65, t)))
    up = np.exp(-(np.clip(rise, 0, 2) / .70) ** 2.0)
    k = core * up * (1 + (wisp - .5) * .60 * step(.1, .8, t))
    grainy = .5 + .5 * step(.2, .7, d.fbm(.012, 1.0))
    k = k * 1.06 * (1 - (1 - grainy) * .55 * (1 - k))
    k = np.clip(k, 0, .96) * step(.004, .030, d.hh - d.y + (d.fbm(.04) - .5) * .02) * step(.0, .14, np.minimum(np.minimum(d.x, d.w - d.x), d.y))
    col = mix(lin('#40382f'), lin('#141314'), step(.10, .66, k))
    col = col * (.85 + .35 * d.fbm(.05, 1.5))[..., None]
    d.lay(k, col, (d.fbm(.03, 1.5) - .5) * .003 * k)
    # Nearest the flames the coat has blistered and come off; what shows is burnt grey, not black.
    a, b, i, n = d.cells(.045, 1.1, warp=.02, wave=.06)
    heat = step(.42, .02, t) * core
    off = d.each(heat * .55 + (d.fbm(.22, 1.7) - .5) * 1.1, i, n) > .56
    off = off & (heat > .05)
    rim = nd.distance_transform_edt(off) / d.ppm
    grey = mix(lin('#4b4742'), lin('#25221f'), d.fbm(.08, 1.5))
    d.lay(off * .75 * step(.02, .05, d.hh - d.y), grey, -.004 * step(0, .004, rim) + (d.fbm(.02, 1.2) - .5) * .002)
    return d.done(ao=.35)


@picture(STAINS, 4.0, .8, 461)
def grime(d):
    """Runs on from its right side to its left; the wall's foot is its lower edge."""
    up = d.hh - d.y
    line = .20 + .50 * (d.curve(1.3, 2.2)[None] - .42) + .30 * (d.fbm(.25, 1.7) - .5) + .16 * (d.fbm(.05, 1.4) - .5)
    line = np.maximum(line, .05)
    damp = step(line * 1.7 + .10, line * .1, up) ** 1.4
    splash = step(.50, .72, d.fbm(.022, 1.3) * .62 + step(.62, .0, up) * .42) * step(.70, .15, up)
    run = step(.5, .8, d.fbm(.10, 1.6, 1, 6)) * step(.74, .25, up) * .30
    k = np.clip(damp * .82 + splash * .34 + run * (.3 + damp), 0, 1) * (.72 + .5 * d.fbm(.02, 1.1))
    # Tide marks: where the damp stopped, dirt and salt stay in a line.
    tide = np.exp(-((up - line * 1.05) / .010) ** 2) * .30 * step(.35, .6, d.fbm(.4))
    k = np.clip(k + tide, 0, .93) * step(.79, .60, up)
    col = mix(lin('#4a4338'), lin('#2a2620'), step(.2, .85, damp * (.6 + .8 * d.fbm(.2))))
    col = mix(col, lin('#5a5245'), step(.10, .0, up + (d.fbm(.08) - .5) * .10) * .55)
    d.lay(k, col)
    salt = np.exp(-((up - line * 1.18) / .018) ** 2) * step(.48, .7, d.fbm(.05, 1.3)) * .35
    d.lay(salt, lin('#8a8478'))
    d.h = (d.fbm(.03, 1.4) - .5) * .004 * d.a
    return d.done(ao=0, guard=(0, 0, 1, 0))


def bricks(d, seed_shift=0.):
    """Rough brickwork behind plaster: (height below the wall's face, colour)."""
    course, long = .078, .225
    row = np.floor(d.y / course)
    wob = (d.fbm(.12) - .5) * .008
    x = d.x + (row % 2) * long / 2 + seed_shift + wob
    u, v = (x % long), (d.y + wob) % course
    e = np.minimum(np.minimum(u, long - u), np.minimum(v, course - v)) + (d.fbm(.02, 1.4) - .5) * .008
    joint = step(.0085, .0045, e)
    i = (row * 37 + np.floor(x / long) * 11).astype(int) % 97
    tone, hue = d.r.random(97)[i], d.r.random(97)[i]
    col = mix(mix(lin('#463630'), lin('#5d473e'), tone), lin('#57504a'), step(.7, .95, hue) * .7)
    col = col * (.78 + .44 * d.fbm(.03, 1.3))[..., None]
    grey = lin('#66625a') * (.75 + .5 * d.fbm(.02, 1.2))[..., None]
    c = mix(col, grey, joint)
    h = -joint * .007 + (tone - .5) * .004 + (d.fbm(.02, 1.4) - .5) * .003
    # Lumps of render still gripping the brick.
    left = step(.60, .66, d.fbm(.16, 1.6) * .7 + d.fbm(.03, 1.3) * .3)
    return mix(h, h * .3 + .006, left), mix(c, grey * 1.08, left)


@picture(STAINS, 1.6, 1.3, 471, name='fallen_1', rx=.62, ry=.44)
@picture(STAINS, 1.25, 1.55, 482, name='fallen_2', rx=.42, ry=.56)
@picture(STAINS, 1.3, 1.1, 493, name='fallen_3', rx=.46, ry=.34)
def fallen(d, rx, ry):
    e = blob(d, rx, ry, .85, .6)
    a, b, i, n = d.cells(.10, 1.2, warp=.02, wave=.08)
    a2, b2, j, m = d.cells(.030, 1.1, warp=.010, wave=.03)
    big, small = d.each(e, i, n), d.each(e, j, m)
    out = big * .6 + small * .4
    skim = (out + (d.fbm(.25, 1.6) - .5) * .10) < .035
    hole = (out < -.055)
    din = nd.distance_transform_edt(hole) / d.ppm
    skd = nd.distance_transform_edt(skim) / d.ppm
    # Cracks that will let the next piece go.
    lines, r = [], d.r
    for k in range(7):
        t = k / 7 * 6.283 + r.uniform(-.35, .35)
        p = np.array([d.w / 2 + rx * .9 * np.cos(t), d.hh / 2 + ry * .9 * np.sin(t)])
        a0 = t + r.normal(0, .5)
        L = jag(r, [p, p + np.array([np.cos(a0), np.sin(a0)]) * r.uniform(.10, .24)])
        lines.append((L, np.linspace(.0045, .0008, len(L)) * (.5 + along(r, len(L), 8))))
    far, w, _ = d.track(lines, .1)
    d.lay(step(.0012, -.0012, far - w + (d.fbm(.02) - .5) * .003) * .92, lin('#1d1b19'), -.008)
    # Under the paint: grey render, sandy, with a pale broken lip.
    render = mix(lin('#5d5a54'), lin('#747069'), d.fbm(.18, 1.7)) * (.80 + .4 * d.fbm(.010, 1.0))[..., None]
    render = mix(render, lin('#45413a'), step(.5, .8, d.fbm(.15)) * .5)
    d.lay(skim * 1., mix(render, lin('#8f897d'), step(.010, .002, skd) * .7), -.004 * step(0, .003, skd) + (d.fbm(.012, 1.1) - .5) * .003)
    bh, bc = bricks(d)
    deep = -.026 * step(0, .008, din) + bh
    edge = step(.016, .004, din)
    d.lay(hole * 1., mix(bc, lin('#7d776c') * (.7 + .6 * d.fbm(.012, 1.1))[..., None], edge * .85), deep)
    # Shut in under the upper lip, and dust lying on the lower one.
    above = hole & ~(d.shift(hole * 1., 0, -.030) > .5)
    soft = d.blur(above * 1., .007) * hole
    d.c = d.c * (1 - .62 * np.clip(soft * 1.2, 0, 1))[..., None]
    low = hole & ~(d.shift(hole * 1., 0, .016) > .5)
    d.lay(low * .7 * step(.35, .6, d.fbm(.05)), lin('#6e685d') * (.8 + .4 * d.fbm(.01, 1))[..., None])
    # Lime and brick dust washed down the wall below it.
    below = d.fbm(.05, 1.6, 1, 6)
    reach = step(.0, .02, e) * step(.17, .02, e) * (d.y > d.hh / 2) * step(.45, .75, below) * .35 * (1 - skim)
    d.lay(reach, lin('#857d70'))
    return d.done(ao=.60, strength=1.3, steep=2.4)


@picture(STAINS, .8, 2.2, 501, name='wallcrack_1', path=[(.30, .08), (.36, .50), (.52, .82), (.44, 1.25), (.55, 1.70), (.50, 2.12)], wide=.0085)
@picture(STAINS, .8, 2.2, 512, name='wallcrack_2', path=[(.68, .08), (.60, .30), (.60, .52), (.42, .60), (.40, .95), (.26, 1.05), (.27, 1.45), (.16, 1.60), (.14, 2.12)], wide=.0065)
def wallcrack(d, path, wide):
    lines = fracture(d, path[0], path[1:], wide, 9, 2, rough=.15, reach=(.10, .32))
    far, w, _ = d.track(lines, .2)
    far = far + (d.fbm(.02, 1.4) - .5) * .004
    a, b, i, n = d.cells(.040, 1.2, warp=.01, wave=.04)
    lost = (d.each(far - w, i, n) < d.per(i, n) ** 3 * .045 - .006) & (w > .0022)
    a2, b2, j, m = d.cells(.085, 1.2, warp=.02, wave=.06)
    lost |= (d.each(far - w, j, m) < .018) & (d.per(j, m) < .13) & (w > .003)
    rim = nd.distance_transform_edt(lost) / d.ppm
    # Damp follows the crack and leaves the wall beside it darker.
    seep = step(.075, .0, far + (d.fbm(.12, 1.7, 1, 2) - .5) * .09) * .38
    d.lay(seep * np.clip(w / .004, .2, 1), lin('#3b352d'))
    render = mix(lin('#65615a'), lin('#827c72'), d.fbm(.08, 1.6)) * (.8 + .4 * d.fbm(.010, 1.0))[..., None]
    d.lay(lost * 1., render, -.010 * step(0, .006, rim) + (d.fbm(.015, 1.2) - .5) * .003)
    bh, bc = bricks(d)
    deep = lost & (rim > .020)
    d.lay(deep * 1., bc, -.018 + bh)
    # One side stands a little proud of the other.
    d.h += .0025 * np.exp(-(far / .02) ** 2)
    gap = step(.0014, -.0014, far - w)
    d.lay(gap * .98, mix(lin('#0f0e0e'), lin('#2c2721'), step(.5, .8, d.fbm(.08))), -.026)
    return d.done(ao=.55, strength=1.3, steep=2.2)


@picture(STAINS, 1.2, 1.0, 521)
def bullets(d):
    r = d.r
    render = mix(lin('#847e74'), lin('#a29c90'), d.fbm(.05, 1.6)) * (.82 + .36 * d.fbm(.008, 1.0))[..., None]
    bh, bc = bricks(d)
    pts = []
    for k in range(200):
        # A burst that climbed to the right, and strays.
        if len(pts) >= 17:
            break
        t = r.random()
        p = np.array([.18 + t * .80, .74 - t * .44]) + r.normal(0, .055 if len(pts) < 11 else .17, 2)
        if .09 < p[0] < 1.11 and .09 < p[1] < .91 and all(np.hypot(*(p - q)) > .100 for q in pts):
            pts.append(p)
    lines = []
    for x, y in pts:
        R = r.uniform(.034, .078)
        th, rr = np.arctan2(d.y - y, d.x - x), np.hypot(d.x - x, d.y - y)
        # Spalled plaster breaks along flat scallops, not in a circle.
        k = r.integers(7, 10)
        ang = np.arange(k) / k * 6.283 + r.uniform(-.25, .25, k)
        off = R * r.uniform(.70, 1.05, k)
        poly = np.max([rr * np.cos(th - q) - o for q, o in zip(ang, off)], axis=0) + (d.fbm(.035, 3) - .5) * .020
        inside = step(.0008, -.0008, poly)
        dust = step(.055, .0, poly) * .30 * step(.3, .7, d.fbm(.03, 1.4))
        d.lay(dust, lin('#847e73'))
        dish = -np.clip(-poly / R, 0, 1) ** .5 * R * .30 + (d.fbm(.02, 2) - .5) * .003
        shown = R > .062
        c = render if not shown else mix(render, bc, step(.35, .55, -poly / R))
        d.lay(inside, c, dish)
        hole = np.hypot(d.x - x - r.normal(0, .003), d.y - y) - r.uniform(.0065, .0105) + (d.fbm(.012, 1.4) - .5) * .004
        d.lay(step(.006, -.001, hole) * .55, lin('#2c2824'))
        d.lay(step(.0008, -.0008, hole), lin('#0b0a0a'), -R * .34 - .020)
        for _ in range(r.integers(1, 4)):
            t = r.uniform(0, 6.3)
            L = jag(r, [(x + R * .8 * np.cos(t), y + R * .8 * np.sin(t)), (x + R * 2.1 * np.cos(t + .2), y + R * 2.1 * np.sin(t + .2))], .15, .008)
            lines.append((L, np.linspace(.0022, .0006, len(L))))
    far, w, _ = d.track(lines, .05)
    d.lay(step(.0008, -.0008, far - w) * .85, lin('#24211e'), d.h - .004)
    return d.done(ao=.32, strength=1.25, steep=2.0)


IVY = ['#4e4433', '#5a4d3a', '#463f30', '#504c36', '#62533f', '#3f372b', '#574f3b']


@picture(STAINS, 1.6, 2.6, 531, name='ivy_1', roots=(.45, .75, .95, 1.2), n=520)
@picture(STAINS, 1.6, 2.6, 542, name='ivy_2', roots=(.35, .60, 1.25), n=360)
def ivy(d, roots, n):
    r, stems = d.r, []

    def grow(x, y, a, length, w, depth):
        pts = [(x, y)]
        for _ in range(int(length / .04)):
            a += r.normal(0, .30) + (-np.pi / 2 - a) * .10
            x, y = x + np.cos(a) * .04, y + np.sin(a) * .04
            if not (.10 < x < d.w - .10 and y > .12):
                break
            pts.append((x, y))
            if depth and r.random() < .17:
                grow(x, y, a + r.choice([-1, 1]) * r.uniform(.5, 1.1), length * r.uniform(.25, .55), w * .6, depth - 1)
        if len(pts) > 2:
            stems.append((np.array(pts), np.linspace(w, w * .3, len(pts))))

    for x in roots:
        grow(x, d.hh - .015, -np.pi / 2 + r.normal(0, .15), r.uniform(1.5, 2.5), .0075, 2)
    far, w, _ = d.track(stems, .12)
    # The wall behind is dirty, and scarred by roots that have let go.
    d.lay(step(.10, .0, far) * step(.3, .7, d.fbm(.12, 1.6)) * .42, lin('#2b2721'))
    hairs = step(.012, .004, far - w) * step(.58, .66, d.fbm(.012, 1.1))
    d.lay(hairs * .7, lin('#3a3027'))
    round_ = np.sqrt(np.clip(1 - (far / np.maximum(w, 1e-4)) ** 2, 0, 1))
    bark = mix(lin('#3a3028'), lin('#5a4e42'), d.fbm(.03, 1.4)) * (.6 + .5 * round_)[..., None]
    d.lay(step(.0008, -.0008, far - w), bark, .004 + round_ * w * 1.4)
    P = np.concatenate([q for q, _ in stems])
    bare = d.fbm(.5, 1.9)
    for layer in range(3):
        t, got = d.sheet(), 0
        for _ in range(n * 8):
            if got >= n // 3:
                break
            x, y = P[r.integers(len(P))] + r.normal(0, .045, 2)
            if not (.07 < x < d.w - .07 and .06 < y < d.hh - .05):
                continue
            # Dead patches have dropped theirs; the foot keeps most.
            if bare[int(y * d.ppm), int(x * d.ppm)] + .16 * (y / d.hh) < r.uniform(.42, .62):
                continue
            got += 1
            s = r.uniform(.022, .050) * (.8 + .35 * y / d.hh)
            col = lin(IVY[r.integers(len(IVY))]) * r.uniform(.55, 1.25)
            t.stamp(x, y, np.pi / 2 + r.normal(0, .55), s * 1.1, leaf(r, s, col, 'ivy' if r.random() < .8 else 'long', r.uniform(.5, 1.3)))
        d.drop(t, dirt='#1a1815', dark=.62, reach=.012)
    return d.done(ao=.45, strength=1.1, steep=1.4)


# letters by hand ------------------------------------------------------------
def ell(cx, cy, rx, ry, a0, a1, n=9):
    t = np.linspace(a0, a1, n)
    return [(cx + rx * np.cos(q), cy + ry * np.sin(q)) for q in t]


def dot(x, y=-.24):
    return [(x - .02, y), (x + .02, y + .015)]


# Strokes in the order a hand makes them, in a box 1 high; a leading 'c' marks a curve.
HOOK = lambda x: ['c', (x, 1.0), (x + .01, 1.10), (x + .10, 1.16), (x + .05, 1.27), (x - .10, 1.27)]
S_ = ['c', (.55, .13), (.40, .01), (.18, .02), (.04, .18), (.12, .39), (.38, .53), (.56, .72), (.48, .93), (.26, 1.0), (.02, .90)]
C_ = ['c', (.54, .17), (.38, .01), (.16, .06), (.02, .33), (.02, .68), (.16, .95), (.38, 1.0), (.55, .84)]
G_ = [['c', (.56, .17), (.38, .01), (.16, .06), (.02, .33), (.02, .68), (.16, .95), (.38, 1.0), (.57, .84), (.58, .58)], [(.60, .57), (.33, .57)]]
P_ = [[(0, 0), (0, 1)], ['c', (0, .01), (.36, .02), (.52, .24), (.38, .48), (0, .53)]]
LETTERS = {
    'K': [[(0, 0), (0, 1)], [(.54, 0), (.02, .56)], [(.18, .42), (.60, 1)]],
    'I': [[(0, 0), (0, 1)]],
    'İ': [[(0, 0), (0, 1)], dot(0)],
    'M': [[(0, 1), (.06, 0), (.37, .62), (.68, 0), (.74, 1)]],
    'S': [S_], 'Ş': [S_, HOOK(.28)], 'C': [C_], 'Ç': [C_, HOOK(.30)], 'G': G_,
    'Ğ': [*G_, ['c', (.10, -.29), (.18, -.17), (.31, -.13), (.44, -.18), (.50, -.30)]],
    'E': [[(.50, 0), (0, .01), (0, 1), (.53, .99)], [(0, .49), (.42, .47)]],
    'A': [[(0, 1), (.30, 0), (.61, 1)], [(.11, .66), (.51, .64)]],
    'L': [[(0, 0), (0, 1), (.50, .99)]],
    'D': [[(0, 0), (0, 1)], ['c', (0, 0), (.32, .04), (.56, .28), (.57, .68), (.34, .95), (0, 1)]],
    'N': [[(0, 1), (0, 0), (.55, 1), (.55, 0)]],
    'Ö': [['c', *ell(.30, .50, .31, .50, -1.7, 4.75, 13)], dot(.16), dot(.45)],
    'O': [['c', *ell(.30, .50, .31, .50, -1.7, 4.75, 13)]],
    'B': [[(0, 0), (0, 1)], ['c', (0, 0), (.34, .03), (.45, .23), (.32, .44), (0, .49)], ['c', (0, .49), (.40, .53), (.54, .75), (.38, .97), (0, 1)]],
    'T': [[(0, .01), (.62, 0)], [(.31, 0), (.31, 1)]],
    'Y': [[(0, 0), (.30, .50), (.60, 0)], [(.30, .50), (.30, 1)]],
    'P': P_, 'R': [*P_, [(.22, .52), (.57, 1)]],
    'H': [[(0, 0), (0, 1)], [(.54, 0), (.55, 1)], [(0, .50), (.54, .47)]],
    'F': [[(.50, 0), (0, .01), (0, 1)], [(0, .49), (.40, .47)]],
    'U': [['c', (0, 0), (.01, .62), (.12, .93), (.30, 1.0), (.48, .92), (.57, .62), (.57, 0)]],
    'Q': [['c', *ell(.30, .50, .31, .50, -1.7, 4.75, 13)], [(.36, .70), (.64, 1.06)]],
}


def bend(pts, n=60):
    """A smooth curve through the points."""
    p = np.asarray(pts, float)
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for a, b, c, e in zip(p[:-3], p[1:-2], p[2:-1], p[3:]):
        t = np.linspace(0, 1, max(4, n // len(pts)), endpoint=False)[:, None]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t ** 2 + (3 * b - a - 3 * c + e) * t ** 3))
    return np.concatenate([*out, p[-2:-1]])


def letters(r, text, x, y, h, gap=.31, wide=1.0, loose=1.0):
    """Strokes of a word whose first letter stands at x, its top at y, letters h high. loose: how unsteady the hand is."""
    out = []
    for ch in text:
        if ch == ' ':
            x += h * .42 * wide
            continue
        k, turn = 1 + r.normal(0, .045) * loose, r.normal(0, .035) * loose
        sx, dy = wide * (1 + r.normal(0, .05) * loose), r.normal(0, .030) * loose * h
        strokes = LETTERS[ch]
        right = max(p[0] for q in strokes for p in q if p != 'c')
        for q in strokes:
            curve = q[0] == 'c'
            p = np.asarray(q[1:] if curve else q, float)
            if curve:
                p = bend(p)
            elif len(p) > 2:
                # A can doesn't stop at a corner: it swings round it.
                p = np.concatenate([[p[0]], *[bend([a * .88 + b * .12, b * 1.0, b * .88 + c * .12], 12) for a, b, c in zip(p[:-2], p[1:-1], p[2:])], [p[-1]]]) if loose else p
            p = p + r.normal(0, .014, (1, 2)) * loose
            q2 = np.stack([x + p[:, 0] * h * k * sx - (p[:, 1] - .5) * turn * h, y + dy + p[:, 1] * h * k + p[:, 0] * turn * h], -1)
            out.append(q2)
        x += (right * sx * k + gap * wide * (1 + r.normal(0, .15) * loose)) * h
    return out, x


def spray(d, strokes, w, col, drips=.5, fade=.92, mist=1.0):
    """Paint from a can along the strokes: a soft-edged line, wet where the hand was slow, mist round it, runs below."""
    r, k, wet = d.r, np.zeros_like(d.a), []
    speck = d.r.random((d.H // 2 + 1, d.W // 2 + 1)).repeat(2, 0).repeat(2, 1)[:d.H, :d.W]
    for pts in strokes:
        seg = np.hypot(*np.diff(pts, axis=0).T)
        t = np.concatenate([[0], np.cumsum(seg)])
        n = max(3, int(t[-1] * d.ppm * .7))
        u = np.linspace(0, t[-1], n)
        sway = [(along(r, n, max(8, min(n, .10 * d.ppm))) - .5) * w * .7 for _ in (0, 1)]
        p = np.stack([np.interp(u, t, pts[:, 0]) + sway[0], np.interp(u, t, pts[:, 1]) + sway[1]], -1)
        ww = w * (.80 + .40 * along(r, n, 40))
        flow = .72 + .36 * along(r, n, 50) + .22 * np.exp(-(u / .04) ** 2)
        m = w * 4
        x0, x1 = max(0, int((p[:, 0].min() - m) * d.ppm)), min(d.W, int((p[:, 0].max() + m) * d.ppm))
        y0, y1 = max(0, int((p[:, 1].min() - m) * d.ppm)), min(d.H, int((p[:, 1].max() + m) * d.ppm))
        s = np.s_[y0:y1, x0:x1]
        dist, i = cKDTree(p).query(np.stack([d.x[s], d.y[s]], -1).reshape(-1, 2), workers=2)
        dist, i = dist.reshape(d.x[s].shape), i.reshape(d.x[s].shape)
        q = dist / ww[i]
        a = step(1.22, .55, q) * flow[i]
        halo = np.exp(-(q / 1.9) ** 2) * mist
        a = np.clip(a + halo * .10 + (speck[s] < halo * .085) * .55 * (q > .8), 0, 1)
        k[s] = 1 - (1 - k[s]) * (1 - a)
        for _ in range(r.poisson(drips * max(.4, t[-1] / .5))):
            j = n - 1 if r.random() < .4 else int(r.integers(n))
            wet.append((p[j, 0] + r.normal(0, w * .25), p[j, 1], min(r.exponential(.13) + .03, .55)))
    for x, y, L in wet:
        L = min(L, d.hh - .03 - y)
        if L < .03:
            continue
        n = max(4, int(L * 80))
        q = np.stack([x + (along(r, n, 6) - .5) * .004, np.linspace(y, y + L, n)], -1)
        s = np.s_[:, max(0, int((x - .03) * d.ppm)):int((x + .03) * d.ppm)]
        dist, i = cKDTree(np.stack([np.interp(np.linspace(0, 1, n * 8), np.linspace(0, 1, n), q[:, c]) for c in (0, 1)], -1)).query(
            np.stack([d.x[s], d.y[s]], -1).reshape(-1, 2), workers=2)
        dist, v = dist.reshape(d.x[s].shape), i.reshape(d.x[s].shape) / (n * 8)
        ww = .0030 + .0022 * np.exp(-((v - 1) / .10) ** 2)
        k[s] = 1 - (1 - k[s]) * (1 - step(ww + .0010, ww - .0008, dist) * (.95 - .30 * v * (v < .93)))
    # Sun, rain and flaking plaster have had some of it since.
    worn = step(.60, .70, d.fbm(.045, 1.4) * .55 + d.fbm(.45, 1.9) * .45)
    k = k * (1 - .85 * worn) * (.84 + .30 * (d.fbm(.012, 1.0) - .3)) * fade
    c = lin(col) * (.86 + .28 * d.fbm(.15, 1.7))[..., None]
    d.lay(np.clip(k, 0, .97), c)
    return d


@picture(STAINS, 2.65, 1.35, 601)
def graffiti_1(d):
    (one, x1), (two, x2) = SAY['gone']
    a, _ = letters(d.r, one, x1, .20, .40)
    b, _ = letters(d.r, two, x2, .80, .41)
    return spray(d, a + b, .029, '#19191b', .6).done(ao=0)


@picture(STAINS, 2.5, 1.15, 612)
def graffiti_2(d):
    a, _ = letters(d.r, SAY['shelter'][0], .12, .24, .42, wide=SAY['shelter'][1])
    r = d.r
    y = .92
    arrow_ = [np.array([(.25, y + .02), (.9, y - .015), (2.00, y)]), np.array([(1.72, y - .15), (2.03, y), (1.75, y + .16)])]
    return spray(d, a + arrow_, .031, '#b9b4a7', .5, .97).done(ao=0)


@picture(STAINS, 2.8, .85, 623)
def graffiti_3(d):
    a, _ = letters(d.r, SAY['inside'], .12, .15, .40, gap=.32, wide=.80)
    return spray(d, a, .027, '#52302a', .8, .95).done(ao=0)


@picture(STAINS, 1.35, 1.35, 634)
def graffiti_4(d):
    """The searchers' mark: a cross on the house, and in its arms what they found."""
    r = d.r
    X = [np.array([(.16, .14), (.70, .66), (1.21, 1.18)]), np.array([(1.20, .13), (.66, .70), (.15, 1.20)])]
    tally = [np.array([(x + r.normal(0, .006), .57 + r.normal(0, .01)), (x + r.normal(0, .010), .77 + r.normal(0, .012))]) for x in (.16, .215, .27, .325)]
    tally += [np.array([(.12, .74), (.375, .60)])]
    tally += [np.array([(x, .59), (x + .008, .77)]) for x in (1.05, 1.115)]
    nil = [bend(ell(.68, 1.08, .065, .10, -1.7, 4.8, 13))]
    top = [np.array([(.58, .27), (.78, .265)]), np.array([(.68, .17), (.68, .37)])]
    spray(d, X, .033, '#54332a', .8)
    return spray(d, tally + nil + top, .016, '#54332a', .35).done(ao=0)


@picture(STAINS, 1.95, .55, 645)
def graffiti_5(d):
    a, _ = letters(d.r, 'SON NÖBET', .10, .17, .25)
    return spray(d, a, .017, '#17171a', .45, .93).done(ao=0)


@picture(STAINS, 2.6, 2.0, 652)
def slab_2(d):
    """A piece of concrete floor, broken off all round, its own cracks run through it."""
    r = d.r
    e = floor_left(d, .50, .60)
    whole = step(.0, -.006, e)
    din = nd.distance_transform_edt(e < 0) / d.ppm
    base = mix(lin('#6a675f'), lin('#7f7b71'), d.fbm(.7, 1.9)) * (.80 + .40 * d.fbm(.012, 1.0))[..., None]
    base = mix(base, lin('#4a463e'), step(.45, .85, d.fbm(.30, 1.8)) * .60)
    # The lip has crumbled: coarse stones show in the break.
    lip = step(.045, .010, din + (d.fbm(.04, 1.4) - .5) * .05)
    a, b, i, n = d.cells(.022, 1.1)
    stones = mix(lin('#4f4a43'), lin('#8a8478'), r.random(n)[i]) * (.7 + .5 * step(0, .006, b - a))[..., None]
    base = mix(base, stones, lip * .85)
    d.lay(whole, base, .022 * step(0, .03, din) + lip * (r.random(n)[i] - .5) * .006)
    lines = []
    for p, q in (((.35, .45), (2.2, 1.55)), ((1.75, .30), (1.15, 1.75))):
        m = (np.array(p) + q) / 2 + r.normal(0, .12, 2)
        lines += fracture(d, p, [m, q], .008, 4, 1)
    far, w, _ = d.track(lines, .1)
    k = step(.0015, -.0015, far - w + (d.fbm(.02) - .5) * .003) * whole
    d.lay(k * .92, lin('#1c1a18'), .004)
    # Where the wall stood, a line of mortar and brick dust.
    line = step(.075, .05, np.abs(d.y - .52 + (d.fbm(.5) - .5) * .03)) * step(.42, .55, d.fbm(.12, 1.5)) * whole
    d.lay(line * .7, mix(lin('#7c4f40'), lin('#8d877a'), d.fbm(.05, 1.4)), d.h + .003)
    slab_dirt(d, e >= 0, .07)
    return d.done(ao=.7, strength=1.0)


# paper on walls ---------------------------------------------------------------
def poster(d, w, h, ang, col, ink, torn=.006, away=None):
    """A sheet pasted to the wall: ink(t, u, v) draws on it; away(u, v) < 0 is what has been torn off."""
    x, y = d.x - d.w / 2, d.y - d.hh / 2
    ca, sa = np.cos(ang), np.sin(ang)
    u, v = x * ca + y * sa, -x * sa + y * ca
    e = np.maximum(np.abs(u) - w / 2, np.abs(v) - h / 2) + (d.fbm(.03, 1.5) - .5) * torn
    lift = np.zeros_like(u)
    if away is not None:
        g = away(u, v) + (d.fbm(.05, 1.4) - .5) * .05 + (d.fbm(.30, 2) - .5) * .14
        e = np.maximum(e, -g)
        lift = step(.022, .0, g)
    t = d.sheet()
    k = step(.0008, -.0008, e)
    c = np.broadcast_to(lin(col), t.c.shape) * (.86 + .26 * d.fbm(.12, 1.8))[..., None]
    c = ink(c, u, v)
    # Rain has run through it, the paste has bubbled, the edges are brown.
    wet = step(.52, .80, d.fbm(.10, 1.7, 1, 5))
    c = mix(c, lin('#4d4334'), wet * .45 + step(.45, .85, d.fbm(.22, 1.8)) * .30)
    c = mix(c, lin('#463a2b'), step(.030, .0, -e) * .40)
    c = mix(c, lin('#8d877b'), lift * .75)
    bubbles = d.blur(d.fbm(.06, 2.4, 1, 1.6), .003)
    z = .002 + (bubbles - .5) * .0025 + lift * .004
    t.lay(k, c, z)
    d.drop(t, dark=.55, reach=.007)
    return u, v, e


def type_(d, text, u, v, h, mid, top, half, gap=.26, wide=1.0):
    """Printed capitals, centred on `mid`: strokes of one width, square to the page."""
    s, x = letters(np.random.default_rng(1), text, 0, 0, h, gap, wide, 0)
    span = x - gap * wide * h
    s = [q + np.array([mid - span / 2, top]) for q in s]
    P = np.concatenate([np.stack([np.interp(np.linspace(0, 1, 160), np.linspace(0, 1, len(q)), q[:, c]) for c in (0, 1)], -1) for q in s])
    dist, _ = cKDTree(P).query(np.stack([u, v], -1).reshape(-1, 2), distance_upper_bound=h, workers=2)
    return step(half + .0007, half - .0007, dist.reshape(u.shape))


def rows(d, u, v, x0, x1, y0, y1, pitch, weight=.42):
    """Lines of words too small to read."""
    n = np.floor((v - y0) / pitch)
    r = np.random.default_rng(9)
    ends = r.uniform(.72, 1, 200)[np.clip(n, 0, 199).astype(int)]
    f = ((v - y0) / pitch) % 1
    words = np.sin(u * 230 + n * 2.4) + np.sin(u * 137 + n * 5.1) + .8 * np.sin(u * 611 + n) > -1.05
    return (np.abs(f - .5) < weight / 2) * words * (u > x0) * (u < x0 + (x1 - x0) * ends) * (v > y0) * (v < y1) * 1.


@picture(STAINS, .6, .85, 701)
def notice_1(d):
    def ink(c, u, v):
        band = step(-.302, -.300, v) * step(-.178, -.180, v) * step(.240, .238, np.abs(u))
        c = mix(c, lin('#4a2f29'), band * .92)
        c = mix(c, lin('#a19b8e'), type_(d, SAY['quarantine'], u, v, .062, 0, -.266, .0062, .26, .92 if len(SAY['quarantine']) < 10 else .80) * band * .95)
        c = mix(c, lin('#2b2a2b'), rows(d, u, v, -.215, .215, -.150, .000, .030, .46) * .85)
        c = mix(c, lin('#35332f'), rows(d, u, v, -.215, .205, .020, .200, .018, .38) * .75)
        seal = np.abs(np.hypot(u - .13, v - .275) - .042) < .004
        c = mix(c, lin('#4a2f29'), (seal | (np.hypot(u - .13, v - .275) < .022)) * step(.3, .6, d.fbm(.04)) * .75)
        frame = np.abs(np.maximum(np.abs(u) - .240, np.abs(v) - .345)) < .0022
        return mix(c, lin('#3a3733'), frame * .6)
    poster(d, .52, .76, -.025, '#87816f', ink, away=lambda u, v: (.255 - u) * .62 + (.42 - v) * .75 - .085)
    return d.done(ao=.3, strength=1.1)


@picture(STAINS, .45, .6, 712)
def notice_2(d):
    def ink(c, u, v):
        c = mix(c, lin('#1f1e20'), type_(d, SAY['missing'], u, v, .066, 0, -.228, .0072, .30, 1.0 if len(SAY['missing']) < 6 else .82) * .92)
        px, py = u / .098, (v + .020) / .105
        box = step(1.02, 1.0, np.maximum(np.abs(px), np.abs(py)))
        # A copy of a copy of a photograph: nothing left but the outline of someone.
        head = np.hypot(px / .34, (py + .26) / .44) - 1
        body = np.hypot(px / .82, (py - 1.08) / .72) - 1
        who = step(.24, -.16, np.minimum(head, body) + (d.fbm(.05) - .5) * .35)
        pic = mix(np.broadcast_to(lin('#6f6b64'), c.shape), lin('#2c2a2b'), who * .9)
        pic = pic * (.75 + .5 * d.fbm(.008, 1.1))[..., None] * (1 + .10 * np.sin(v * 900))[..., None]
        c = mix(c, pic, box * .92)
        return mix(c, lin('#333131'), rows(d, u, v, -.150, .150, .110, .235, .025, .44) * .8)
    poster(d, .37, .52, .04, '#8b8679', ink, away=lambda u, v: (u + .185) * .7 + (v + .26) * .7 - .035)
    # Tape at the corners.
    for sx, sy, a in ((.150, -.235, .7), (-.03, .255, .05)):
        x, y = d.x - d.w / 2 - sx, d.y - d.hh / 2 - sy
        p, q = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a)
        k = step(.001, -.001, np.maximum(np.abs(p) - .042, np.abs(q) - .012))
        d.lay(k * .62, lin('#6d6450'), d.h + .001)
    return d.done(ao=.3, strength=1.1)


@picture(STAINS, 1.05, 1.05, 727)
def notice_3(d):
    """Years of bills one over another, most of each torn off."""
    # width, height, place, turn, paper, ink, what is left of it: a ragged piece round (u, v), so wide and so high
    sheets = [(.50, .68, -.14, -.02, .02, '#5d584e', '#3b3836', (0, 0, .40, .50)),
              (.46, .60, .18, .05, -.05, '#746d5e', '#43332d', (.05, .06, .26, .34)),
              (.42, .58, -.12, .08, .03, '#4c4843', '#7a7466', (-.04, .08, .22, .28)),
              (.42, .58, .02, -.10, -.03, '#857e6f', '#2c2b2c', (.02, -.08, .25, .22)),
              (.30, .42, .20, -.16, .08, '#7b7463', '#343231', (.02, -.05, .16, .17)),
              (.30, .42, -.20, .20, -.06, '#8a8374', '#3a2d29', (-.02, .06, .14, .13))]
    for q, (w, h, px, py, a, col, inkc, (cu, cv, ru, rv)) in enumerate(sheets):
        def ink(c, u, v):
            c = mix(c, lin(inkc), rows(d, u, v, -w * .42, w * .42, h * .02, h * .42, .036, .5) * .7)
            title = (np.abs(u) < w * .42) & (np.abs(v + h * .30) < h * .11)
            return mix(c, lin(inkc), title * (.85 if q % 2 == 0 else (np.sin(u * 105 + q) + np.sin(u * 47) > -.5) * .85))
        frayed = d.fbm(.26, 2.5)
        x, y = d.x, d.y
        d.x, d.y = x - px, y - py
        poster(d, w, h, a, col, ink, .008, lambda u, v: (1.15 - np.hypot((u - cu) / ru, (v - cv) / rv) + (frayed - .5) * 1.1) * .16)
        d.x, d.y = x, y
    return d.done(ao=.35, strength=1.2)


# PAGES ======================================================================
def paint(job):
    page, name, lang = job
    SAY.update(WORDS[lang])
    f, w, h, seed, kw = dict(marks=MARKS, stains=STAINS)[page][name]
    return f(D(w, h, seed), **kw)


def pack(sizes, gap=8):
    """Places rectangles {name: (w, h)} on the page without turning them: largest free corner first, many orders tried."""
    r = np.random.default_rng(5)
    names = list(sizes)
    for trial in range(4000):
        key = {n: max(sizes[n]) * r.uniform(.6, 1.4) + r.uniform(.2, .8) * min(sizes[n]) for n in names} if trial else {n: max(sizes[n]) for n in names}
        free, at = [(gap // 2, gap // 2, PAGE, PAGE)], {}
        for n in sorted(names, key=lambda n: -key[n]):
            w, h = sizes[n][0] + gap, sizes[n][1] + gap
            fit = [(min(a[2] - a[0] - w, a[3] - a[1] - h), a[1], a[0]) for a in free if a[2] - a[0] >= w and a[3] - a[1] >= h]
            if not fit:
                break
            _, y, x = min(fit)
            at[n] = (x, y)
            cut = []
            for x0, y0, x1, y1 in free:
                if x >= x1 or x + w <= x0 or y >= y1 or y + h <= y0:
                    cut.append((x0, y0, x1, y1))
                    continue
                cut += [q for q in ((x0, y0, x, y1), (x + w, y0, x1, y1), (x0, y0, x1, y), (x0, y + h, x1, y1)) if q[2] > q[0] and q[3] > q[1]]
            cut = list(set(cut))
            free = [a for a in cut if not any(b != a and b[0] <= a[0] and b[1] <= a[1] and b[2] >= a[2] and b[3] >= a[3] for b in cut)]
        else:
            return at
    raise SystemExit('the pictures do not fit on the page')


def trim(name, both):
    """Cuts away the empty border, so the page holds only what is painted: the same piece in each language."""
    if name in SEAMLESS:
        return both
    a = np.max([a for _, _, a in both], 0)
    ys, xs = np.where(a.max(1) > .012)[0], np.where(a.max(0) > .012)[0]
    s = np.s_[max(0, ys[0] - 1):ys[-1] + 2, max(0, xs[0] - 1):xs[-1] + 2]
    return [(c[s], n[s], a[s]) for c, n, a in both]


def write(page):
    book = dict(marks=MARKS, stains=STAINS)[page]
    jobs = [(page, n, lang) for n in book for lang in (LANGS if n in SPOKEN else LANGS[:1])]
    with Pool(3) as pool:
        painted = dict(zip(jobs, pool.map(paint, jobs, chunksize=1)))
    done = {n: trim(n, [painted[j] for j in jobs if j[1] == n]) for n in book}
    sizes = {n: v[0][2].shape[::-1] for n, v in done.items()}
    print(sizes, sum((w + 8) * (h + 8) for w, h in sizes.values()) / PAGE ** 2, flush=True)
    at = pack(sizes)
    for k, lang in enumerate(LANGS):
        lay(f'{page}-{lang}', page, at, {n: v[min(k, len(v) - 1)] for n, v in done.items()})


def lay(file, page, at, done):
    c, n, a = np.zeros((PAGE, PAGE, 3)), np.zeros((PAGE, PAGE, 2)), np.zeros((PAGE, PAGE))
    index = {}
    for name, (x, y) in sorted(at.items()):
        dc, dn, da = done[name]
        h, w = da.shape
        s = np.s_[y:y + h, x:x + w]
        c[s], n[s], a[s] = dc, dn, da
        if name in SEAMLESS:
            # It runs on past its sides, so that filtering at the seam finds itself.
            for k in range(1, 4):
                for side, src in ((x - k, w - k), (x + w - 1 + k, k - 1)):
                    c[y:y + h, side], n[y:y + h, side], a[y:y + h, side] = dc[:, src], dn[:, src], da[:, src]
            for k in range(1, 4):
                c[y + h - 1 + k, x - 3:x + w + 3], a[y + h - 1 + k, x - 3:x + w + 3] = c[y + h - 1, x - 3:x + w + 3], a[y + h - 1, x - 3:x + w + 3]
        index[name] = dict(x=x, y=y, w=w, h=h, mw=round(w / PPM, 4), mh=round(h / PPM, 4))
    # Where nothing lies, the nearest colour spreads, so no mipmap mixes in a stranger.
    j, i = nd.distance_transform_edt(a < .04, return_distances=False, return_indices=True)
    c = c[j, i]
    empty = a < .04
    soft = nd.gaussian_filter(c, (2, 2, 0))
    c = np.where(empty[..., None], soft, c)
    n = np.where((a < .004)[..., None], 0, n)
    Image.fromarray((srgb(c) * 255 + .5).astype('uint8')).save(f'{WORK}/{file}_col.png')
    Image.fromarray((np.concatenate([n * .5 + .5, a[..., None]], -1).clip(0, 1) * 255 + .5).astype('uint8')).save(f'{WORK}/{file}_nrm.png')
    with open(f'{WORK}/{page}.json', 'w') as f:
        f.write('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in index.items()) + '\n}\n')
    print(file, len(index), 'pictures,', round(sum(v['w'] * v['h'] for v in index.values()) / PAGE ** 2 * 100), '% of the page')


SEAMLESS = {'grime'}
# Pictures with words in them are painted once for each language; the rest of the page is the same in both.
SPOKEN = {'stop', 'graffiti_1', 'graffiti_2', 'graffiti_3', 'notice_1', 'notice_2'}
LANGS = tuple(WORDS)

if __name__ == '__main__':
    for page in sys.argv[1:] or ('marks', 'stains'):
        write(page)
