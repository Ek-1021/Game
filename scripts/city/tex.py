"""Tools for painting seamless surfaces with numpy: everything wraps, so every picture tiles.

A surface is built the way the real one was: a height field, what it is made of, then what the years did to it. Colours are
linear while they are worked on and written as sRGB. Lengths are metres: `P` knows how many pixels a metre is."""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.environ.get('CITY_WORK', os.path.join(ROOT, '.models', 'city'))
OUT = os.path.join(ROOT, 'src', 'assets', 'city')
os.makedirs(WORK, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


def lin(h):
    """'#rrggbb' as linear rgb."""
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    """a → b by k; k may be a picture and a, b colours or pictures of colour."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    if np.ndim(k) == 2 and (a.ndim in (1, 3) or b.ndim in (1, 3)):
        k = k[..., None]
    return a + (b - a) * k


class P:
    """One picture: `n` pixels square, `size` metres wide, seeded."""

    def __init__(s, n, size, seed):
        s.n, s.size, s.ppm = n, size, n / size
        s.r = np.random.default_rng(seed)
        f = np.fft.fftfreq(n) * n
        s.k = np.hypot(f[:, None], np.fft.rfftfreq(n) * n)
        s.y, s.x = np.mgrid[0:n, 0:n] / n * size

    # noise ------------------------------------------------------------------
    def fbm(s, wave, beta=2.2, low=None):
        """Cloudy noise 0..1 (mean .5): features up to `wave` metres, rougher the smaller beta is."""
        top = s.size / wave
        w = np.fft.rfft2(s.r.standard_normal((s.n, s.n)))
        amp = np.where(s.k >= max(1, top * .5), np.maximum(s.k, 1) ** (-beta / 2 - .5), 0) * (1 - np.exp(-(s.k / top) ** 4))
        if low is not None:
            amp = amp * np.exp(-(s.k * low / s.size) ** 2)
        v = np.fft.irfft2(w * amp, s=(s.n, s.n))
        v = (v - v.mean()) / v.std()
        return np.clip(.5 + v * .19, 0, 1)

    def white(s):
        return s.r.random((s.n, s.n))

    def blur(s, a, m):
        """Gaussian blur of `m` metres."""
        q = m * s.ppm
        return nd.gaussian_filter(a, (q, q) + (0,) * (np.ndim(a) - 2), mode='wrap') if q > .2 else a

    def warp(s, a, dx, dy):
        """Reads `a` shifted by dx, dy metres."""
        j, i = np.mgrid[0:s.n, 0:s.n]
        c = [(j + dy * s.ppm) % s.n, (i + dx * s.ppm) % s.n]
        if a.ndim == 3:
            return np.stack([nd.map_coordinates(a[..., q], c, order=1, mode='grid-wrap') for q in range(a.shape[2])], -1)
        return nd.map_coordinates(a, c, order=1, mode='grid-wrap')

    # cells ------------------------------------------------------------------
    def cells(s, spacing, jitter=1.0, k=2, warp=0, wave=.3):
        """Scattered cells about `spacing` metres apart: (nearest distance, second distance, index) in metres."""
        m = max(2, int(round(s.size / spacing)))
        g = np.stack(np.meshgrid(np.arange(m), np.arange(m), indexing='ij'), -1).reshape(-1, 2) + .5
        p = ((g + (s.r.random(g.shape) - .5) * jitter) / m * s.size) % s.size
        q = np.stack([s.y, s.x], -1)
        if warp:
            q = q + (np.stack([s.fbm(wave), s.fbm(wave)], -1) - .5) * warp
        d, i = cKDTree(p, boxsize=s.size).query(q.reshape(-1, 2) % s.size, k=k, workers=4)
        return d[:, 0].reshape(s.n, s.n), d[:, 1].reshape(s.n, s.n), i[:, 0].reshape(s.n, s.n), len(p)

    def per(s, index, count):
        """A random number 0..1 for each cell."""
        return s.r.random(count)[index]

    # lines ------------------------------------------------------------------
    def far(s, mask):
        """Distance (m) to the nearest set pixel, across the edges too."""
        q = min(s.n // 2, int(.6 * s.ppm))
        big = np.pad(~mask.astype(bool), q, mode='wrap')
        return nd.distance_transform_edt(big)[q:-q, q:-q] / s.ppm

    def draw(s, lines, width=1):
        """Polylines [(x, y), …] in metres as a mask, wrapped over the edges."""
        im = Image.new('L', (s.n, s.n))
        d = ImageDraw.Draw(im)
        for L in lines:
            a = np.asarray(L) * s.ppm
            lo, hi = np.floor(a.min(0) / s.n), np.floor(a.max(0) / s.n)
            for ox in range(int(lo[0]), int(hi[0]) + 1):
                for oy in range(int(lo[1]), int(hi[1]) + 1):
                    d.line([tuple(v) for v in a - np.array([ox, oy]) * s.n], fill=255, width=width)
        return np.asarray(im) > 0

    def crack(s, x, y, ang, length, wander=.35, seg=.05, fork=.05, depth=2):
        """A crack: a path that wanders and forks. Returns polylines."""
        pts, out, a = [(x, y)], [], ang
        n = max(2, int(length / seg))
        for i in range(n):
            a += s.r.normal(0, wander) + (ang - a) * .12
            x, y = x + np.cos(a) * seg, y + np.sin(a) * seg
            pts.append((x, y))
            if depth and s.r.random() < fork:
                out += s.crack(x, y, a + s.r.choice([-1, 1]) * s.r.uniform(.5, 1.2), length * (1 - i / n) * s.r.uniform(.25, .6), wander, seg, fork, depth - 1)
        return [pts] + out

    # light ------------------------------------------------------------------
    def normal(s, h):
        """The slope of a height field (m) as a normal; y runs down the picture."""
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s.ppm / 2
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s.ppm / 2
        q = 1 / np.sqrt(1 + dx * dx + dy * dy)
        return np.stack([-dx * q, -dy * q, q], -1)

    def hollow(s, h, spans=((.01, 60), (.04, 22), (.12, 8))):
        """How shut in each point is (0 open … 1), from the height around it at several spans (m, strength per m)."""
        a = np.zeros_like(h)
        for m, g in spans:
            a += np.clip(s.blur(h, m) - h, 0, None) * g
        return 1 - np.exp(-a)


def save(name, p, colour, height, out=1024, strength=1.0, ao=None, water=None, calm=0):
    """Writes the pair the game reads: name_col.webp, and name_nrm.jpg (red, green: normal; blue: height 0..1).
    `calm` 0..1 softens the colour's fine contrast, so that bodies stand out on the ground."""
    n = p.normal(height * strength)
    lo, hi = np.percentile(height, .5), np.percentile(height, 99.5)
    h = np.clip((height - lo) / max(1e-9, hi - lo), 0, 1) if water is None else water
    if ao is not None:
        colour = colour * (1 - ao)[..., None]
    if calm:
        # From the game's height single stones are specks: draw them towards what surrounds them (a hand's breadth).
        colour = colour + (np.stack([p.blur(colour[..., k], .07) for k in range(3)], -1) - colour) * calm
    q = p.n // out
    small = lambda a: a.reshape(out, q, out, q, -1).mean((1, 3))
    c, n, h = small(colour), small(n), small(h[..., None])
    im = Image.fromarray((srgb(c) * 255 + .5).astype('uint8'))
    m = Image.fromarray((np.concatenate([n[..., :2] * .5 + .5, h], -1).clip(0, 1) * 255 + .5).astype('uint8'))
    im.save(f'{WORK}/{name}_col.png')
    m.save(f'{WORK}/{name}_nrm.png')
    print(name, 'mean', '#%02x%02x%02x' % tuple((srgb(c.mean((0, 1))) * 255 + .5).astype(int)))
    return c, n, h


def look(names, out, light=(-.55, -.45, .7), tile=1, amb=.35):
    """A contact sheet: each surface lit from one side, to judge it before the game does."""
    L = np.array(light) / np.linalg.norm(light)
    row = []
    for name in names:
        c = np.asarray(Image.open(f'{WORK}/{name}_col.png'), float) / 255
        c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
        m = np.asarray(Image.open(f'{WORK}/{name}_nrm.png'), float) / 255
        xy = m[..., :2] * 2 - 1
        z = np.sqrt(np.clip(1 - (xy ** 2).sum(-1), 0, 1))
        d = np.clip(xy[..., 0] * L[0] + xy[..., 1] * L[1] + z * L[2], 0, 1)
        v = srgb(c * (amb + d * 1.6)[..., None])
        row.append(np.tile(v, (tile, tile, 1)))
    im = Image.fromarray((np.concatenate(row, 1) * 255).astype('uint8'))
    im.save(out)
