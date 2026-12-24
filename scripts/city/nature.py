"""What grows, or did: trees, dead trees, bushes. Part of props.py. Sprays of leaves are flat cards from the page leaves.py paints.

A card is a six-cornered piece of it rather than a square, so that the crown's shadow, which knows nothing of leaves, comes out
ragged too. All of a crown's cards look to the light the way the crown does, not each its own way, or it would glitter."""
import math

import bmesh
import numpy as np
from mathutils import Matrix, noise

from bl_mesh import V
from leaves import VIEWS

NATURE = {}


def grows(**flags):
    def add(f):
        def grown(s):
            f(s)
            s.pos = [[(x, max(-.02, y), z) for x, y, z in t] for t in s.pos]         # nothing grows downwards
        NATURE[f.__name__] = (dict(span=1.1, floor=.34, **flags), grown)
        return f
    return add


def skin(s, r, name='bark', whole=False):
    """Bark for a tube r thick: a trunk wears the page's whole width, a branch a strip of it, there and back."""
    x0, y0, w, h = VIEWS[name]
    part = min(1, max(.10, math.pi * r / h))
    a, b = s.r.uniform(0, max(.01, (1 - part) * h)), s.r.uniform(0, .6)

    def at(q, run):
        x = (b + run) % (2 * w)
        x = min(x, 2 * w - x)
        y = q * h if whole else a + (1 - abs(2 * q - 1)) * part * h
        return x0 + .01 + x * .985, y0 + .008 + y * .98
    return at


def limb(s, pts, r0, r1, seg=6, name='bark', whole=False, flare=0.0, tint='#ffffff', soften=1, **k):
    s.tube(pts, lambda t: (r0 + (r1 - r0) * t) * (1 + flare * math.exp(-t * 14)), seg, 'leaves', tint, soften, caps=False, skin=skin(s, r0, name, whole), **k)


def frame(n, roll):
    """Two directions across n."""
    n = V(n).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    c, q = math.cos(roll), math.sin(roll)
    return n, u * c + v * q, v * c - u * q


def card(s, view, at, n, size, aim, tint='#ffffff', bow=.16, when=None, two=False):
    """A spray whose middle is at `at` and which looks along n."""
    x0, y0, w, h = VIEWS[view]
    n, u, v = frame(n, s.r.uniform(0, 6.28))
    bm, ring, where = bmesh.new(), [], {}
    for i in range(6):
        a = (i + .5) / 6 * 2 * math.pi
        x, y = math.cos(a) * .515, math.sin(a) * .515
        p = V(at) + (u * x + v * y) * size - n * (bow * size * (x * x * 4 - .4))
        b = bm.verts.new(p)
        where[tuple(b.co)] = (x0 + (.5 + x) * w, y0 + (.5 - y) * h)
        ring.append(b)
    for q in ((0, 1, 4, 5), (1, 2, 3, 4)):
        bm.faces.new([ring[i] for i in q])
    s.add(bm, 'leaves', tint, soft=89, close=False, two=two, look=lambda c, m: [where[tuple(p)] for p in c], aim=aim, when=int(s.r.integers(1, 128)) if when is None else when)


def bough(s, view, root, d, up, length, aim, rows, droop=.25, tint='#ffffff', when=None, two=False):
    """A spray that starts at `root` and hangs over along d. `rows`: (how far along 0..1, half its width 0..1) of its outline."""
    x0, y0, w, h = VIEWS[view]
    k = length / w
    d = V(d).normalized()
    side = d.cross(V(up)).normalized()
    up = side.cross(d).normalized()
    bm, R, where = bmesh.new(), [], {}
    for t, q in rows:
        row = []
        for g in (-1, 0, 1) if q > .2 else (-1, 1):
            p = V(root) + d * t * length + side * g * q * h / 2 * k + V((0, -1, 0)) * droop * length * t * t - up * (.10 * length * q * abs(g))
            b = bm.verts.new(p)
            where[tuple(b.co)] = (x0 + t * w, y0 + h / 2 + g * q * h / 2)
            row.append(b)
        R.append(row)
    for a, b in zip(R, R[1:]):
        if len(a) == len(b):
            for i in range(len(a) - 1):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        elif len(a) < len(b):
            bm.faces.new((a[0], b[1], b[0]))
            bm.faces.new((a[0], a[1], b[1]))
            bm.faces.new((a[1], b[2], b[1]))
        else:
            bm.faces.new((b[0], a[0], a[1]))
            bm.faces.new((b[0], a[1], b[1]))
            bm.faces.new((b[1], a[1], a[2]))
    bm.normal_update()
    if sum((f.normal * f.calc_area() for f in bm.faces), V((0, 0, 0))).dot(up) < 0:
        for f in bm.faces:
            f.normal_flip()
    s.add(bm, 'leaves', tint, soft=89, close=False, two=two, look=lambda c, m: [where[tuple(p)] for p in c], aim=aim, when=int(s.r.integers(1, 128)) if when is None else when)


def even(n, r, low=-1.0):
    """n even directions over the sphere above y = low."""
    i = np.arange(n) + .5
    y = 1 - (1 - low) * i / n
    a = i * 2.399963 + r.uniform(0, 6.28)
    q = np.sqrt(np.clip(1 - y * y, 0, 1))
    return [V(p) for p in np.stack([np.cos(a) * q, y, np.sin(a) * q], -1)]


def crown(s, clusters, views, per=16, size=1.1, flat=1.0, low=-.42):
    """Leaves round each cluster (centre, radius); none where they would be inside another."""
    whole = sum((c * r for c, r in clusters), V((0, 0, 0))) / sum(r for _, r in clusters)
    for j, (c, r) in enumerate(clusters):
        aim = lambda p, c=c: (p - c).normalized() * .8 + (p - whole).normalized() * .7 + V((0, .45, 0))
        shade = s.r.uniform(.86, 1.06)
        for d in even(5, s.r, -.2):                                           # the dark inside: the first to go
            card(s, views[0], c + V((d.x * r, d.y * r * flat, d.z * r)) * .52, d * .5 + V((0, 1, 0)), size * 1.25, aim, tint='#5e5e58', bow=.10, when=127)
        for d in even(per, s.r, low):
            p = c + V((d.x * r, d.y * r * flat, d.z * r)) * s.r.uniform(.84, 1.0)
            if any((V(((p - o).x, (p - o).y / flat, (p - o).z))).length < q * .74 for i, (o, q) in enumerate(clusters) if i != j):
                continue
            n = d + V(s.r.normal(0, .18, 3)) + V((0, .80, 0))
            g = np.clip(shade * s.r.uniform(.88, 1.08), 0, 1)
            card(s, views[s.r.integers(len(views))], p, n, size * s.r.uniform(.85, 1.12), aim, tint='#%02x%02x%02x' % tuple(int(255 * g * k) for k in (1, 1, .97)))


def twigs(s, pts, d, n, r, k=5, name='dead'):
    """The last of a branch: thin wood, not cards, whose shadow would be a paddle."""
    for i in range(k):
        p = V(pts[min(len(pts) - 1, i * len(pts) // k)])
        a = s.r.uniform(0, 6.28)
        e = (V(d) + V((math.cos(a), s.r.uniform(-.1, .6), math.sin(a))) * s.r.uniform(.5, 1.1)).normalized()
        m = p + e * n * s.r.uniform(.35, .5)
        f = (e + V(s.r.normal(0, .35, 3)) + V((0, .25, 0))).normalized()
        far = m + f * n * s.r.uniform(.35, .6)
        limb(s, [p, m, far] if name == 'dead' else [p, far], min(r, .016), .004, 3, name, soften=0)      # (a living one is seldom seen)
        if i % 2:
            m = m if name == 'dead' else p.lerp(far, .45)
            limb(s, [m, m + (e + V(s.r.normal(0, .7, 3))).normalized() * n * .4], .009, .004, 3, name, soften=0)


def boughs(s, base, clusters, r):
    """Limbs from the fork into every cluster, sagging a little, and forking into twigs: the crown can lose its leaves
    (cutaway.ts), and then this is the tree."""
    for e, size in clusters:
        d = (e - base).normalized()
        tip = e + d * size * .35
        mid = base.lerp(e, .5) + V((0, -.10 * (e - base).length, 0)) + V(s.r.normal(0, .06, 3))
        limb(s, [base - V((0, .06, 0)), mid, e, tip], r, .010, 5, soften=1)
        # Two strong side branches, then the thin wood.
        for q in (.45, .75):
            a = s.r.uniform(0, 6.28)
            p = mid.lerp(e, q)
            out = (d + V((math.cos(a), .25, math.sin(a))) * .9).normalized()
            end = p + out * size * s.r.uniform(.62, .80)
            limb(s, [p, p.lerp(end, .5) + V(s.r.normal(0, .04, 3)), end], r * .42, .007, 4, soften=0)
            twigs(s, [p.lerp(end, .55), end], out, size * .42, .013, 2, 'bark')
        twigs(s, [e, tip], d, size * .55, .014, 3, 'bark')


@grows()
def tree_1(s):
    """A lime tree: a round crown of several heads."""
    top = V((.05, 1.75, .02))
    limb(s, [(0, -.02, 0), (.03, .55, -.02), (-.01, 1.15, .01), top], .150, .115, 9, whole=True, flare=.42, soften=1)
    c = [(V((.05, 3.75, 0)), 1.05)]
    for i in range(5):
        a = i / 5 * 6.283 + s.r.uniform(-.25, .25)
        d = s.r.uniform(.85, 1.08)
        c.append((V((math.cos(a) * d, s.r.uniform(2.65, 3.3), math.sin(a) * d)), s.r.uniform(.78, .98)))
    boughs(s, top, c, .075)
    crown(s, c, ['broad_1', 'broad_1', 'broad_2'], 16, 1.08, .92)


@grows()
def tree_2(s):
    """A cedar gone thin at the bottom: whorls of drooping boughs round a straight stem."""
    H = 5.0
    limb(s, [(0, -.02, 0), (.02, 1.2, .01), (-.02, 3.0, -.01), (.0, H - .25, 0)], .135, .02, 8, whole=True, flare=.4)
    y, k = 1.35, 0
    while y < H - .2:
        t = (y - 1.35) / (H - 1.55)
        n = max(4, round(9 - 5.5 * t))
        L = 1.55 * (1 - t) ** .75 + .36
        for i in range(n):
            a = (i + .5 * (k % 2)) / n * 6.283 + s.r.uniform(-.22, .22)
            d = V((math.cos(a), .10 + .55 * t, math.sin(a)))
            g = s.r.uniform(.86, 1.05) * (.84 + .18 * t)
            bough(s, 'fir_1' if s.r.random() < .5 else 'fir_2', V((0, y + s.r.uniform(-.07, .07), 0)) + d * .04, d, (0, 1, 0), L * s.r.uniform(.86, 1.08), lambda p: V((p.x, .55 * abs(p.x) + .55 * abs(p.z) + .35, p.z)),
                  ((.0, .12), (.35, .92), (.78, .86), (1.0, .08)), .20 * (1 - t) + .05, tint='#%02x%02x%02x' % ((min(255, int(255 * g)),) * 3))
            if i % 2 == 0:                                                     # the wood of every other one
                e = V((0, y, 0)) + d * L * .80 + V((0, -.12 * L, 0))
                limb(s, [(0, y, 0), V((0, y, 0)) + d * L * .42, e], .026 * (1 - .5 * t), .005, 3, soften=0)
        y += .36 - .10 * t
        k += 1
    for a in (0, 2.1, 4.2):                                                   # the tip
        bough(s, 'fir_1', (0, H - .42, 0), (math.cos(a) * .45, 1, math.sin(a) * .45), (-math.cos(a), .45, -math.sin(a)), .55, lambda p: V((p.x, .5, p.z)), ((.0, .12), (.35, .92), (.78, .86), (1.0, .08)), .0, two=False)


@grows()
def tree_3(s):
    """A plane tree: forks low, spreads wide, half turned already."""
    top = V((.05, 1.65, 0))
    limb(s, [(0, -.02, 0), (-.03, .6, .02), (.02, 1.15, 0), top], .172, .135, 9, whole=True, flare=.40)
    c = [(V((-1.15, 3.45, .35)), 1.05), (V((1.1, 3.55, -.35)), 1.08), (V((.15, 3.65, 1.0)), .98), (V((0, 3.8, -.95)), .95), (V((.1, 4.15, .05)), 1.0)]
    boughs(s, top, c, .090)
    crown(s, c, ['lobed'], 18, 1.16, .66, -.45)


def bare(s, at, d, n, r, depth, seg=6, tips=None):
    """A dead branch and what grows from it."""
    at, d = V(at), V(d).normalized()
    pts, p, q = [at], at, d.copy()
    for i in range(3):
        q = (q + V(s.r.normal(0, .16, 3))).normalized()
        p = p + q * n / 3
        pts.append(p.copy())
    limb(s, pts, r, r * .58, seg, 'dead', soften=0)
    if depth == 0:
        if tips:
            twigs(s, pts[1:], q, tips, r * .5)
        return
    for i in range(2 if depth > 1 else 3):
        a = s.r.uniform(0, 6.28)
        k = V((math.cos(a), .15, math.sin(a))) * s.r.uniform(.45, .85)
        bare(s, pts[-1] if i < 2 else pts[2], q + k, n * s.r.uniform(.58, .74), r * .56, depth - 1, max(3, seg - 1), tips)


@grows()
def deadtree_1(s):
    limb(s, [(0, -.02, 0), (.03, .7, .02), (-.02, 1.4, 0), (.05, 2.0, .02)], .150, .105, 8, 'dead', True, .42)
    for a, y, n in ((.4, 2.0, 1.15), (2.6, 1.98, 1.05), (4.5, 1.9, .95), (1.4, 1.5, .7)):
        bare(s, (.04, y - .06, .01), (math.cos(a) * .75, .85, math.sin(a) * .75), n, .068, 1, 5, .75)


@grows()
def deadtree_2(s):
    """Snapped: the stump splintered, the rest of the trunk lying beside it."""
    limb(s, [(0, -.02, 0), (.02, .5, 0), (.05, 1.18, 0)], .185, .160, 9, 'dead', True, .30, soften=0)
    for i in range(9):                                                        # splinters
        a = i / 9 * 6.283
        h = s.r.uniform(.10, .42)
        p = V((.05 + math.cos(a) * .115, 1.10, math.sin(a) * .115))
        s.box((.085, h + .10, .035), p + V((0, h / 2, 0)), (0, -a + math.pi / 2, s.r.uniform(-.1, .1)), 'wood', '#c9b79c', jag=.012, drop=lambda c, m: m.y < -.9)
    limb(s, [(.52, .17, .33), (.50, .165, 1.1), (.51, .15, 1.9), (.49, .14, 2.72)], .165, .130, 8, 'dead', True, soften=0)
    for z, w, y in ((.33, .15, .17), (2.72, .12, .14)):                        # its broken ends
        s.lathe([(0, .02), (w, 0)], 8, (.505, y, z), (math.pi / 2 if z > 1 else -math.pi / 2, 0, 0), 'rubble', '#b8a58a')
    limb(s, [(.55, .13, 1.3), (.85, .10, 1.55), (1.15, .05, 1.75)], .05, .018, 5, 'dead', soften=0)
    limb(s, [(.45, .12, 2.0), (.18, .08, 2.25), (-.05, .04, 2.45)], .045, .016, 5, 'dead', soften=0)
    for at, d in (((1.0, .07, 1.62), (.8, 0, .5)), ((.10, .06, 2.32), (-.8, 0, .55))):
        twigs(s, [at], d, .5, .014, 4)
    for x, z in ((.9, .8), (.2, 1.2), (-.5, .5)):
        card(s, 'dry', (x, .03, z), (0, 1, 0), s.r.uniform(.45, .6), None, bow=0, when=0)
    s.pos = [[(x, max(.006, y), z) for x, y, z in t] for t in s.pos]


@grows()
def deadtree_3(s):
    """Leaning, one side broken off."""
    limb(s, [(0, -.02, 0), (.10, .7, .03), (.34, 1.5, .09), (.62, 2.15, .18)], .155, .100, 8, 'dead', True, .42)
    for a, y, n in ((.2, 1.0, 1.15), (1.9, .95, .95), (5.0, .75, .85)):
        bare(s, (.60, 1.35 + y * .78, .17), (math.cos(a) * .8, .80, math.sin(a) * .8), n, .066, 1, 5, .75)


def shrub(s, view, R, H, n, tint='#ffffff', at=(0, 0, 0), size=.62):
    o = V(at)
    for i in range(6):
        a = i * 1.047 + s.r.uniform(-.3, .3)
        limb(s, [o, o + V((math.cos(a) * R * .35, H * .45, math.sin(a) * R * .35)), o + V((math.cos(a) * R * .7, H * .75, math.sin(a) * R * .7))], .016, .007, 3, soften=0)
    ph = s.r.random(2) * 9
    aim = lambda p: V((p.x - o.x, (p.y - o.y) * .9 + .30, p.z - o.z))
    for d in even(n, s.r, .02):
        k = .80 + .34 * noise.noise((d.x * 1.7 + ph[0], d.y, d.z * 1.7 + ph[1]))
        g = s.r.uniform(.84, 1.06)
        card(s, view, o + V((d.x * R * k, .10 + d.y * H * k, d.z * R * k)), d + V(s.r.normal(0, .20, 3)) + V((0, .60, 0)), size * s.r.uniform(.85, 1.15), aim, tint='#%02x%02x%02x' % ((min(255, int(255 * g)),) * 3), when=0)


@grows()
def bush_1(s):
    shrub(s, 'bush_1', .52, .62, 19)


@grows()
def bush_2(s):
    shrub(s, 'bush_1', .50, .58, 15, at=(-.14, 0, .06))
    shrub(s, 'bush_1', .34, .42, 9, at=(.42, 0, -.16), size=.5)


@grows()
def bush_3(s):
    """Gone dry."""
    shrub(s, 'bush_2', .56, .60, 18)
    for i in range(3):
        a = i * 2.1 + .6
        twigs(s, [(math.cos(a) * .12, .30, math.sin(a) * .12)], (math.cos(a) * .4, .9, math.sin(a) * .4), .5, .010, 3)


def tuft(s, view, at, size, turn=0.0):
    """Weeds: three cards that lean apart, so that they are a tuft from above as well."""
    x0, y0, w, h = VIEWS[view]
    for k in range(3):
        a = turn + k * 2.094
        out, across = V((math.sin(a), 0, math.cos(a))), V((math.cos(a), 0, -math.sin(a)))
        bm = bmesh.new()
        ps = [(-.30, 0), (.30, 0), (.50, .9), (-.50, .9)]
        vs = [bm.verts.new(V(at) + (across * x + V((0, .80, 0)) * y + out * y * .62) * size) for x, y in ps]
        where = {tuple(b.co): (x0 + (.5 + x * .98) * w, y0 + h - .006 - y / .9 * h * .98) for b, (x, y) in zip(vs, ps)}
        bm.faces.new(vs)
        s.add(bm, 'leaves', soft=30, close=False, two=True, look=lambda c, m, where=where: [where[tuple(p)] for p in c], aim=lambda p: V((0, 1, .35)), when=0)
