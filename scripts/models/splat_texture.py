"""Paints what fights leave on the ground -> src/assets/models/splats.webp. Usage: splat_texture.py <out.webp> [preview.png]

One page of 1024 px. Upper half, eight places of 256 px: four splashes of blood, two pools of acid, two spots of soot.
Lower half, two places of 512 px: what a blast leaves, and the ground cracked by a Tank's fists. The game knows the places by
their number (src/render/fx/decals.ts) and gives the colour. Alpha: how much of the ground is covered. Grey: the tone, .5 is the
colour as it is, less is darker, more puts a pale shine on it (wet blood, ash, a crack's broken edge).

Seen from above under a turned light, so nothing here is lit from one side. Everything is drawn three times too large."""
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'city'))
from decals import along, jag

K = 3


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Place:
    """A square of the page: x, y from -.5 to .5, the dice, cloudy noise."""

    def __init__(s, px, seed):
        s.n, s.r = px * K, np.random.default_rng(seed)
        s.y, s.x = (np.mgrid[0:s.n, 0:s.n] + .5) / s.n - .5
        s.d, s.a = np.hypot(s.x, s.y), np.arctan2(s.y, s.x)

    def fbm(s, wave, beta=2.2):
        f = np.hypot(np.fft.rfftfreq(s.n, 1 / s.n)[None], np.fft.fftfreq(s.n, 1 / s.n)[:, None]) * wave
        amp = np.maximum(f, .3) ** (-beta / 2 - .5) * (1 - np.exp(-(f * 1.3) ** 4)) * (f > 0)
        v = np.fft.irfft2(np.fft.rfft2(s.r.standard_normal((s.n, s.n))) * amp, s=(s.n, s.n))
        return np.clip(.5 + v / v.std() * .19, 0, 1)

    def drops(s, items, wx, wy):
        """How deep it stands where drops (x, y, radius, how far drawn out, which way) run together."""
        f = np.zeros((s.n, s.n))
        for x, y, r, long, way in items:
            m = int(r * long * 2.6 * s.n) + 3
            i, j = int((x + .5) * s.n), int((y + .5) * s.n)
            box = np.s_[max(0, j - m):max(0, min(s.n, j + m)), max(0, i - m):max(0, min(s.n, i + m))]
            u, v = s.x[box] + wx[box] - x, s.y[box] + wy[box] - y
            c, q = math.cos(way), math.sin(way)
            f[box] += np.exp(-.693 * (((u * c + v * q) / (r * long)) ** 2 + ((v * c - u * q) / r) ** 2)) * 1.0
        return f

    def lines(s, items):
        """Broken lines (points, half widths) drawn full."""
        im = Image.new('L', (s.n, s.n))
        d = ImageDraw.Draw(im)
        for p, w in items:
            q = (np.asarray(p) + .5) * s.n
            for (x0, y0), (x1, y1), h in zip(q[:-1], q[1:], np.broadcast_to(w, len(q)) * s.n):
                d.line((x0, y0, x1, y1), fill=255, width=max(1, round(2 * h)))
                if h > 1.5:
                    d.ellipse((x1 - h, y1 - h, x1 + h, y1 + h), fill=255)
        return np.asarray(im, float) / 255


def spilt(s, core, arms, spray, far=.47):
    """The drops of something thrown on the ground: a pool, arms that run out of it, and spray."""
    r, out = s.r, []
    for _ in range(core):
        a, q = r.uniform(0, 6.283), abs(r.normal(0, .075))
        out.append((q * math.cos(a), q * math.sin(a), r.uniform(.07, .125), 1, 0))
    for _ in range(arms):
        a, end = r.uniform(0, 6.283), r.uniform(.24, far - .04)
        w, t = r.uniform(.012, .026), .10
        while t < end:
            out.append((t * math.cos(a), t * math.sin(a), w * r.uniform(.75, 1.15) * (1.1 - .75 * t / end), 1.7, a))
            t += w * 1.1
            a += r.normal(0, .035)
            if r.random() < .13:
                t += r.uniform(.02, .05)                                       # it breaks off
        out.append((end * math.cos(a), end * math.sin(a), w * r.uniform(.8, 1.3), 1.25, a))
    for _ in range(spray):
        a, q = r.uniform(0, 6.283), min(far, .17 + abs(r.normal(0, .15)))
        out.append((q * math.cos(a), q * math.sin(a), min(.016, .0035 * math.exp(r.normal(.35, .55))), r.uniform(1, 2.3), a + r.normal(0, .15)))
    return out


def blood(s):
    wx, wy = (s.fbm(.11) - .5) * .055, (s.fbm(.11) - .5) * .055
    f = s.drops(spilt(s, 7, int(s.r.integers(9, 15)), 110), wx, wy)
    there = step(.46, .56, f)
    thick = step(.5, 2.2, f) * .7 + .3 * s.fbm(.13)
    rim = step(.46, .56, f) * (1 - step(.58, .90, f))
    shine = step(.62, .86, s.fbm(.12, 2.0)) * step(.8, 1.7, f) * (.4 + .6 * step(.4, .7, s.fbm(.022, 1.6)))
    cover = there * np.clip(.66 + .36 * thick, 0, .96)
    tone = .50 - .16 * thick - .13 * rim + .20 * shine + .07 * (s.fbm(.03, 1.6) - .5)
    return tone, cover


def acid(s):
    wx, wy = (s.fbm(.16) - .5) * .05, (s.fbm(.16) - .5) * .05
    f = s.drops(spilt(s, 9, 7, 46, .45), wx, wy)
    there = step(.45, .56, f)
    rim = there * (1 - step(.60, 1.05, f))
    cover = there * (.34 + .22 * s.fbm(.12)) + .55 * rim
    for _ in range(60):                                                       # it boils
        a, q, w = s.r.uniform(0, 6.283), abs(s.r.normal(0, .11)), s.r.uniform(.006, .021)
        e = np.hypot(s.x - q * math.cos(a), s.y - q * math.sin(a)) / w
        inside = there * (1 - step(.92, 1.02, e))
        cover = cover * (1 - .55 * inside) + there * .75 * np.exp(-((e - .95) / .16) ** 2)
    return np.full_like(cover, .5) + .06 * rim, np.clip(cover, 0, 1)


def rays(s, n, soft):
    """Noise that runs outward: 0..1 by direction, a little by distance."""
    k = max(64, n)
    ring = np.tile(along(s.r, k, soft), 3)
    ring = (ring + ring[::-1]) / 2                                            # it meets itself
    at = (s.a / 6.283185 + .5) * k + k + (s.fbm(.2) - .5) * 3
    v = np.interp(at, np.arange(3 * k), ring)
    return np.clip(.5 + (v - v.mean()) / (v.std() + 1e-9) * .24, 0, 1)


def specks(s, n, lo, hi, small, big):
    items = []
    for _ in range(n):
        a, q = s.r.uniform(0, 6.283), s.r.uniform(lo, hi)
        items.append((q * math.cos(a), q * math.sin(a), s.r.uniform(small, big), s.r.uniform(1, 1.8), s.r.uniform(0, 3.14)))
    z = np.zeros((s.n, s.n))
    return step(.4, .6, s.drops(items, z, z))


def soot(s):
    """Where something burnt on the ground: patches, thickest in the middle."""
    e = s.d + (s.fbm(.30) - .5) * .30
    c = 1 - step(.12, .45, e)
    g = s.fbm(.05, 1.6)
    cover = np.clip(c * (.75 + .65 * g), 0, .92) * (1 - step(.42, .49, s.d))
    ash = step(.62, .72, s.fbm(.045, 1.4)) * step(.25, .7, c)
    cover = np.maximum(cover, .8 * specks(s, 26, .18, .43, .003, .008))
    return .44 + .10 * g + .17 * ash, cover


def blast(s):
    """A blast's: black thrown outward in rays, swept thin in the middle, grit and ash all round."""
    far = .20 + .22 * rays(s, 90, 2.2) + .20 * rays(s, 260, 1.6)
    c = 1 - step(.04, 1.0, s.d / far)
    fine = rays(s, 520, 1.3)
    g = s.fbm(.030, 1.5)
    cover = c ** .42 * (.80 + .45 * (fine - .5) * step(.05, .22, s.d) + .30 * (g - .5))
    cover *= 1 - .22 * (1 - step(.02, .11, s.d + (s.fbm(.1) - .5) * .06))
    cover = np.clip(cover, 0, .93) * (1 - step(.44, .495, s.d))
    ash = step(.60, .70, s.fbm(.022, 1.3)) * step(.10, .20, s.d) * step(.05, .4, c)
    grit = specks(s, 150, .12, .46, .0018, .0055)
    pale = specks(s, 90, .06, .40, .0020, .0050)
    cover = np.maximum(np.maximum(cover, .85 * grit), .75 * pale)
    return np.clip(.38 + .12 * g + .15 * ash - .10 * grit + .42 * pale, 0, 1), cover


def cracked(s):
    """The street under a Tank's fists: a crushed middle, cracks running out of it, plates between them."""
    r, items, arms = s.r, [], 9
    turn = r.uniform(0, 6.283)
    ways = [turn + (i + r.uniform(-.28, .28)) / arms * 6.283 for i in range(arms)]

    def go(x, y, a, length, w, depth):
        p = [np.array([x, y])]
        for _ in range(4):
            a += r.normal(0, .20)
            p.append(p[-1] + np.array([math.cos(a), math.sin(a)]) * length / 4)
        q = jag(r, p, .16, .006)
        wide = w * np.linspace(1, .10, len(q)) ** .8 * (.55 + .9 * along(r, len(q), 8))
        items.append((q, wide))
        if depth:
            for _ in range(int(r.integers(1, 4))):
                i = int(r.uniform(.2, .8) * len(q))
                go(*q[i], a + r.choice([-1, 1]) * r.uniform(.45, 1.0), length * r.uniform(.25, .5), wide[i] * .75, depth - 1)
        return q

    mains = [go(.035 * math.cos(a), .035 * math.sin(a), a, r.uniform(.32, .42), r.uniform(.0036, .0062), 2) for a in ways]
    for k, share in ((.16, .85), (.36, .65), (.62, .35)):                     # rings of plates, broken off here and there
        for i in range(arms):
            if r.random() < share:
                a, b = mains[i], mains[(i + 1) % arms]
                p, q = a[int(k * r.uniform(.8, 1.2) * len(a))], b[int(k * r.uniform(.8, 1.2) * len(b))]
                m = (p + q) / 2 * r.uniform(1.0, 1.15)
                e = jag(r, [p, m, q], .13, .006)
                items.append((e, .0030 * (1 - .5 * k) * (.5 + along(r, len(e), 7))))
    for _ in range(26):                                                       # the crushed middle
        a, q = r.uniform(0, 6.283), abs(r.normal(0, .045))
        b = a + r.uniform(1.2, 5)
        items.append((jag(r, [(q * math.cos(a), q * math.sin(a)), (.07 * math.cos(b), .07 * math.sin(b))], .2, .006), r.uniform(.0015, .0030)))
    gap = s.lines(items)
    edge = np.clip(nd.gaussian_filter(gap, 6) * 4.5, 0, 1) * (1 - gap)      # chipped along the cracks
    chips = edge * step(.40, .55, s.fbm(.03, 1.5))
    sunk = (1 - step(.02, .17, s.d + (s.fbm(.09) - .5) * .09)) * .42
    powder = (1 - step(.05, .34, s.d + (s.fbm(.16) - .5) * .22)) * .24 * (.5 + s.fbm(.03, 1.5))
    cover = np.maximum.reduce([gap * .96, chips * .80, sunk, powder])
    tone = np.where(gap > .5, .42, np.where(chips * .80 > np.maximum(sunk, powder), .92, np.where(sunk > powder, .55, .80)))
    grit = specks(s, 120, .03, .36, .0016, .0048) * (1 - gap)
    return nd.gaussian_filter(tone, 1.2) * (1 - grit) + .95 * grit, np.maximum(cover, .7 * grit)


PLACES = [(blood, 256, 0, 0, 11), (blood, 256, 256, 0, 23), (blood, 256, 512, 0, 31), (blood, 256, 768, 0, 47),
          (acid, 256, 0, 256, 5), (acid, 256, 256, 256, 9), (soot, 256, 512, 256, 3), (soot, 256, 768, 256, 8),
          (blast, 512, 0, 512, 2), (cracked, 512, 512, 512, 6)]

page = np.zeros((1024, 1024, 2))
for f, px, x, y, seed in PLACES:
    s = Place(px, seed)
    tone, cover = f(s)
    # Nothing may reach the edge of its place: the smaller sizes of the picture would mix it with its neighbour.
    cover = np.clip(cover, 0, 1) * (1 - step(.470, .492, np.maximum(abs(s.x), abs(s.y))))
    small = lambda a: a.reshape(px, K, px, K).mean((1, 3))
    c = small(cover)
    page[y:y + px, x:x + px, 0] = np.where(c > .01, small(tone * cover) / np.maximum(c, 1e-6), .5)
    page[y:y + px, x:x + px, 1] = c
    print(f.__name__, 'covers', round(float(c.mean()), 3))
grey = (np.clip(page[..., 0], 0, 1) * 255 + .5).astype(np.uint8)
alpha = (page[..., 1] * 255 + .5).astype(np.uint8)
Image.fromarray(np.dstack([grey, grey, grey, alpha])).save(sys.argv[1], quality=72, alpha_quality=80, method=6, exact=True)
print(os.path.getsize(sys.argv[1]) // 1024, 'KB')
if len(sys.argv) > 2:
    im = np.asarray(Image.open(sys.argv[1]).convert('RGBA'), float) / 255
    lin = lambda h: (np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255) ** 2.2
    tint = np.zeros((1024, 1024, 3))
    tint[:256] = lin('2a3b19')
    tint[256:512, :512] = lin('19a89c')
    tint[256:512, 512:] = tint[512:, :512] = lin('15120f')
    tint[512:, 512:] = lin('0c0d0f')
    ground = np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/assets/city/plaza_col.webp')).convert('RGB').resize((1024, 1024)), float) / 255
    ground = ground ** 2.2
    t, a = im[..., :1], im[..., 3:]
    col = tint * np.minimum(1, t * 2) + np.maximum(0, t * 2 - 1) * .16
    out = ground * (1 - a) + col * a
    out[256:512, :512] = (ground + tint * t * 2 * a)[256:512, :512]
    Image.fromarray((np.clip(out * 1.5, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(sys.argv[2])
