"""Models the supply crate and what it can hold -> sol/loot0.blend. The guns it can hold are the guns' own models.

Model space is the game's (x, y up, +z to the camera), in metres; the pieces are laid the way they are drawn: seen
from above. Each item carries its parts' material names (lootmat.py paints them)."""
import random
from collections import Counter
from gunkit import *
from mathutils import noise
from paths import WORK as S
import lootstencil

bpy.ops.wm.read_factory_settings(use_empty=True)
rnd = random.Random(7)


# ── shapes gunkit does not have ─────────────────────────────────────────────
def soft(mat, c, s, r, puff=0., cuts=6):
    """A stuffed box: corners rounded by `r`, each face swollen by `puff` in its middle."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    h = V(s) / 2
    for v in bm.verts:
        q = v.co.copy()
        # More of the grid goes to the rounded rims than to the flat middles.
        p = V([math.copysign(abs(q[i]) ** .7, q[i]) * h[i] for i in range(3)])
        inner = V([max(-h[i] + r, min(h[i] - r, p[i])) for i in range(3)])
        d = p - inner
        if d.length > 1e-9:
            p = inner + d.normalized() * r
        u = V([p[i] / h[i] for i in range(3)])
        for i in range(3):
            j, k = (i + 1) % 3, (i + 2) % 3
            if abs(q[i]) > .999:
                p[i] += math.copysign(puff * max(0, 1 - u[j] ** 2) * max(0, 1 - u[k] ** 2), q[i])
        v.co = V(c) + p
    return add(bm, mat, smooth=70)


def band(mat, pts, w, t, x=0, smooth=2):
    """Webbing `w` wide and `t` thick laid along the points (z, y) at `x`."""
    p = [V((0, y, z)) for z, y in pts]
    for _ in range(smooth):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q += [a.lerp(b, .25), a.lerp(b, .75)]
        p = q + [p[-1]]
    bm = bmesh.new()
    rows = []
    for i, a in enumerate(p):
        d = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        n = V((0, d.z, -d.y))
        rows.append([bm.verts.new(a + V((x + sx * w / 2, 0, 0)) + n * k * t) for sx, k in ((-1, 0), (-1, 1), (1, 1), (1, 0))])
    for a, b in zip(rows, rows[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return add(bm, mat)


def plate(mat, pts, y, h, b=.0014, seg=1):
    """An outline (x, z) lying flat, `h` thick, its foot at `y`."""
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x, y, z)) for x, z in pts])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for g in r['geom']:
        if isinstance(g, bmesh.types.BMVert):
            g.co.y = y + h
    return add(bm, mat, b, seg)


def sweep(mat, path, section, b=0., y=0.):
    """A cross-section (across, up) carried along a path (x, z) on the ground."""
    p = [V((x, 0, z)) for x, z in path]
    bm = bmesh.new()
    rows = []
    for i, a in enumerate(p):
        d = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        side = V((d.z, 0, -d.x))
        rows.append([bm.verts.new(a + side * u + V((0, y + v, 0))) for u, v in section])
    n = len(section)
    for a, c in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], c[(i + 1) % n], c[i]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return add(bm, mat, b)


def rounded(w, h, r, n=3):
    """A rounded rectangle as a cross-section, its foot at 0."""
    out = []
    for cx, cy, a0 in ((w / 2 - r, r, -90), (w / 2 - r, h - r, 0), (-w / 2 + r, h - r, 90), (-w / 2 + r, r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out


def crust(mat, pr, M, seg, grow, cover, freq, seed):
    """Ice grown on a turned body: a skin over the profile (z, r) that stands up to `grow` proud of it where noise says so, and lies under it elsewhere."""
    bm = bmesh.new()
    rows = []
    for z, r in pr:
        row = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            p = V((math.cos(a), math.sin(a), 0))
            at = M @ V((p.x * r, p.y * r, z))
            n = noise.fractal(at * freq + V((seed, 0, 0)), 1., 2., 3)
            k2 = max(-.35, min(1, (n + cover(at)) * 1.6))
            row.append(bm.verts.new(M @ V((p.x * (r + grow * k2), p.y * (r + grow * k2), z))))
        rows.append(row)
    for a, c in zip(rows, rows[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], c[(i + 1) % seg], c[i]))
    return add(bm, mat, smooth=80)


def fit(item, size):
    """Scales an item so that the longer side of its footprint is `size`, and stands it on the ground in the middle."""
    parts = [o for o in PARTS if o['gun'] == item]
    co = [v.co for o in parts for v in o.data.vertices]
    lo, hi = [min(c[i] for c in co) for i in range(3)], [max(c[i] for c in co) for i in range(3)]
    k = size / max(hi[0] - lo[0], hi[1] - lo[1])
    at = V(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
    for o in parts:
        o['fit'] = (k, at.x, at.y, at.z)   # the materials lay their stencils in the size the item was drawn in
        for v in o.data.vertices:
            v.co = (v.co - at) * k


# ── the crate: 1.2 × 0.8 × 0.7 m, as the simulation's box ───────────────────
def crate():
    """One long side, one end and a skid; the other half is this one turned round, painted once. The lid is its own item."""
    CUR[0] = 'crate'
    t = .022
    for x in (.43,):
        bx('woodZ', (x, .03, 0), (.10, .06, .74), .006)
    # Boards, a hair out of line with one another, then the frame and its brace over them.
    ys = [.056, .200, .345, .490, .632]
    for a, b in zip(ys, ys[1:]):
        bx('woodX', (rnd.uniform(-.002, .002), (a + b) / 2, .352 + rnd.uniform(-.002, .002)), (1.12, b - a - .006, t), .004)
        bx('woodZ', (.552 + rnd.uniform(-.002, .002), (a + b) / 2, 0), (t, b - a - .006, .70), .004)
    z = .352 + t
    for y in (.103, .588):
        bx('woodX', (0, y, z), (1.17, .088, t), .004)
    for x in (-.541, .541):
        bx('woodY', (x, .345, z), (.088, .392, t), .004)
    ang = math.atan2(.392, .99)
    bx('woodB', (0, .345, z - .001), (1.02, .080, t), .004, (0, 0, ang))
    x = .552 + t
    for y in (.103, .588):
        bx('woodZ', (x, y, 0), (t, .088, .77), .004)
    for zz in (-.341, .341):
        bx('woodY', (x, .345, zz), (t, .392, .088), .004)
    # Steel: corner straps, two toggle latches, a swing handle on the end.
    for y in (.103, .588):
        bx('crateSteel', (.552, y, .3875), (.090, .060, .005), .001)
        bx('crateSteel', (.5875, y, .352), (.005, .060, .090), .001)
        bx('crateSteel', (-.552, y, .3875), (.090, .060, .005), .001)
        bx('crateSteel', (.5875, y, -.352), (.005, .060, .090), .001)
    for x in (-.30, .30):
        bx('crateSteel', (x, .575, .3885), (.075, .075, .006), .0015)
        bx('crateSteel', (x, .600, .3945), (.040, .080, .006), .0015, (.05, 0, 0))
        bx('crateSteel', (x, .655, .3925), (.075, .030, .010), .0015)
        wire('crateSteel', [(x - .022, .585, .397), (x - .022, .652, .399), (x + .022, .652, .399), (x + .022, .585, .397)], .0035, 6, False, 1)
    for zz in (-.13, .13):
        bx('crateSteel', (.587, .425, zz), (.008, .085, .055), .0015)
        cyl('crateSteel', -.022, .022, .013, 0, 0, 10, M=axis((.590, .425, zz), (0, 0, 1)))
    wire('crateSteel', [(.592, .425, -.13), (.594, .350, -.125), (.595, .345, 0), (.594, .350, .125), (.592, .425, .13)], .0085, 8, False, 2)
    CUR[0] = 'crateLid'
    w = .782 / 5
    for i in range(5):
        bx('lidX', (rnd.uniform(-.003, .003), .6575 + rnd.uniform(-.0015, .0015), -.391 + w * (i + .5)), (1.178, .034, w - .005), .004)
    for x in (-.515, .515):
        bx('lidZ', (x, .686, 0), (.095, .024, .782), .004)
        for zz in (-.345, .345):
            bx('crateSteel', (x + math.copysign(.047, x), .672, zz), (.006, .046, .060), .001)
            bx('crateSteel', (x + math.copysign(.018, x), .6985, zz), (.060, .003, .060), .0008)


# ── medic's bag (heal) ──────────────────────────────────────────────────────
def heal():
    CUR[0] = 'heal'
    soft('medCloth', (0, .092, 0), (.42, .18, .285), .050, .010, 7)
    # The seam where the lid zips on, and piping either side of it.
    loop = [(x, z) for x, z in ((.165, .143), (.208, .095), (.208, -.095), (.165, -.143), (-.165, -.143), (-.208, -.095), (-.208, .095), (-.165, .143))]
    for y, r, m in ((.118, .0055, 'zip'), (.128, .0035, 'medEdge'), (.108, .0035, 'medEdge')):
        wire(m, [(x * 1.018, y, z * 1.022) for x, z in loop], r, 6, True, 2)
    # Front pocket with its flap.
    soft('medCloth', (0, .070, .152), (.235, .105, .060), .022, .006, 4)
    soft('medCloth', (0, .108, .158), (.245, .040, .064), .016, .002, 3)
    # Two webbing straps over the lid, buckled at the front.
    for x in (-.155, .155):
        band('webbing', [(.146, .022), (.158, .060), (.156, .140), (.120, .188), (0, .199), (-.120, .188), (-.152, .140), (-.146, .022)], .034, .004, x)
        bx('buckle', (x, .083, .166), (.044, .030, .012), .003)
        bx('buckle', (x, .062, .167), (.026, .018, .010), .003)
        bx('webbing', (x, .040, .166), (.030, .036, .004), .001, (-.2, 0, 0))
    # Carrying handle, folded back.
    band('webbing', [(-.112, .196), (-.120, .212), (-.090, .222), (-.060, .214)], .150, .006, 0, 2)
    # The cross: a sewn patch, off-white on green (not the red cross emblem).
    a, b = .098, .033
    plate('cross', [(-b, -a), (b, -a), (b, -b), (a, -b), (a, b), (b, b), (b, a), (-b, a), (-b, b), (-a, b), (-a, -b), (-b, -b)], .196, .0065, .0022, 2)
    # A rolled bandage in a loop on the side.
    lathe('gauze', [(-.050, .010), (-.052, .034), (-.048, .037), (.048, .037), (.052, .034), (.050, .010)], seg=16, M=axis((.236, .062, 0), (0, 0, 1)))
    lathe('gauze', [(-.0505, 0), (-.0505, .012), (.0505, .012), (.0505, 0)], seg=10, M=axis((.236, .062, 0), (0, 0, 1)))
    for z in (-.022, .022):
        ring('webbing', z - .009, z + .009, .0395, .036, 0, 0, 16, .001, axis((.236, .062, 0), (0, 0, 1)))
    fit('heal', .46)


def cartridge(M, seg=8, link=True):
    """A belted round lying along M's z, its base at 0: brass case, copper jacket, red tracer tip, a link round its waist."""
    lathe('brass', [(0, 0), (0, .0104), (.066, .0100), (.078, .0068), (.090, .0066)], seg=seg, M=M)
    lathe('copper', [(.089, .0060), (.104, .0056)], seg=seg, M=M)
    lathe('redTip', [(.104, .0057), (.116, .0040), (.127, 0)], seg=seg, M=M)
    if link:
        lathe('link', [(.016, .0115), (.030, .0115)], seg=seg, M=M)
        lathe('link', [(.046, .0113), (.056, .0113)], seg=seg, M=M)


# ── ammunition can (damage) ─────────────────────────────────────────────────
def damage():
    CUR[0] = 'damage'
    L, W, H, t = .300, .162, .172, .007
    for s in (-1, 1):
        bx('can', (0, H / 2, s * (W / 2 - t / 2)), (L, H, t), .002)
        bx('can', (s * (L / 2 - t / 2), H / 2, 0), (t, H, W), .002)
        # Pressed panels, the red band of a tracer lot round the can, the rolled rim.
        bx('can', (0, .058, s * (W / 2 + .001)), (L * .80, .070, .005), .0022)
        bx('redPaint', (0, .124, s * (W / 2 + .0008)), (L + .004, .034, .003), .0008)
        bx('redPaint', (s * (L / 2 + .0008), .124, 0), (.003, .034, W + .004), .0008)
        bx('can', (0, H - .002, s * W / 2), (L + .010, .010, .010), .003)
        bx('can', (s * L / 2, H - .002, 0), (.010, .010, W + .010), .003)
    bx('void', (0, .10, 0), (L - .012, .004, W - .012), 0)
    # The lid stands open at the back, its gasket and the carrying handle showing.
    M = Matrix.Translation((0, H, -W / 2 - .004)) @ Matrix.Rotation(math.radians(-112), 4, 'X')
    first = len(PARTS)
    bx('can', (0, .008, W / 2), (L + .012, .010, W + .014), .003)
    for s in (-1, 1):
        bx('can', (0, .001, W / 2 + s * (W / 2 + .004)), (L + .012, .018, .006), .002)
        bx('can', (s * (L / 2 + .003), .001, W / 2), (.006, .018, W + .014), .002)
        bx('gasket', (0, .0015, W / 2 + s * (W / 2 - .010)), (L - .014, .006, .010), .002)
        bx('gasket', (s * (L / 2 - .012), .0015, W / 2), (.010, .006, W - .014), .002)
    wire('link', [(-.050, .014, W / 2), (-.050, .030, W / 2), (.050, .030, W / 2), (.050, .014, W / 2)], .0045, 8, False, 2)
    B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4()   # model space to Blender's
    for o in PARTS[first:]:
        o.data.transform(B @ M @ B.inverted())
    # The latch hanging open on the front.
    bx('link', (0, .122, W / 2 + .010), (.050, .060, .006), .002, (.12, 0, 0))
    wire('link', [(-.020, .150, W / 2 + .008), (-.020, .186, W / 2 + .018), (.020, .186, W / 2 + .018), (.020, .150, W / 2 + .008)], .003, 6, False, 1)
    # The belt: folded in the can, over its end and down.
    path = [(-.128 + .0232 * i, .176 + .006 * math.sin(i * 1.3)) for i in range(12)]
    path += [(.151, .186), (.172, .172), (.181, .150), (.185, .126), (.187, .102), (.189, .078), (.194, .054), (.207, .033), (.227, .018), (.250, .012)]
    for i, (x, y) in enumerate(path):
        cartridge(Matrix.Translation((x, y, -.064 + .003 * math.sin(i * 2.1))) @ Matrix.Rotation(.03 * math.sin(i * 1.7), 4, 'Y'))
    fit('damage', .46)


# ── two magazines taped together (fire rate) ────────────────────────────────
def attackSpeed():
    CUR[0] = 'attackSpeed'
    T = .026

    def mag(M):
        """A curved 30-round magazine lying on its side, feed lips toward -z."""
        first = len(PARTS)
        n = 9
        mid = lambda u: (.046 * u * u, -.125 + .235 * u)
        L = [(mid(k / n)[0] - .031, mid(k / n)[1]) for k in range(n + 1)]
        R = [(mid(k / n)[0] + .031, mid(k / n)[1]) for k in range(n + 1)]
        plate('mag', L + R[::-1], 0, T, .003, 2)
        for off in (-.014, .014):   # pressed ribs along its curve
            rib = [(mid(k / n)[0] + off, mid(k / n)[1]) for k in range(3, n)]
            sweep('mag', rib, [(-.0035, 0), (-.0022, .0022), (.0022, .0022), (.0035, 0)], 0, T - .0003)
        x, z = mid(1)
        plate('magBase', [(x - .037, z - .004), (x + .037, z + .004), (x + .036, z + .016), (x - .038, z + .008)], -.002, T + .004, .002)
        for k in range(2):   # rounds showing between the lips
            c = -.1335 - .0125 * k
            at = axis((-.032 + .005 * k, T / 2 + (.004 if k else -.002), c), (1, 0, .05))
            lathe('brass', [(0, 0), (0, .0068), (.038, .0066), (.044, .0046), (.048, .0045)], seg=9, M=at)
            lathe('copper', [(.047, .0042), (.056, .0030), (.064, 0)], seg=9, M=at)
        for s in (0, 1):
            bx('mag', (-.012, T * s + (.0015 if s == 0 else -.0015), -.134), (.030, .003, .022), .0008)
        B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))).to_4x4()
        for o in PARTS[first:]:
            o.data.transform(B @ M @ B.inverted())

    mag(Matrix.Translation((-.046, 0, .020)))
    mag(Matrix.Translation((.050, 0, -.020)) @ Matrix.Rotation(math.pi, 4, 'Y'))
    # Tape wound round both, twice: each turn a little askew.
    for z, tilt in ((-.036, .06), (.036, -.05)):
        for k in range(3):
            bx('tape', (.002, T / 2, z + (k - 1) * .006), (.1500 + .0012 * k, T + .0052 + .0012 * k, .018), .004, (0, tilt + (k - 1) * .02, 0), None, 2)
    bx('tape', (.056, T + .0040, -.030), (.030, .0014, .016), .0004, (0, .35, .05))
    fit('attackSpeed', .44)


# ── light sticks (XP) ───────────────────────────────────────────────────────
def xpGain():
    CUR[0] = 'xpGain'
    r = .0185
    for i, (x, y, a) in enumerate(((-.040, .020, .11), (0, .020, -.03), (.041, .020, -.13), (-.020, .054, .02), (.021, .054, -.08))):
        M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Translation((0, 0, rnd.uniform(-.010, .010)))
        lathe('chem', [(-.128, .006), (-.126, r * .82), (-.118, r), (.108, r), (.112, r * .92)], seg=14, M=M)
        lathe('chemCap', [(.106, r * .9), (.106, r * 1.16), (.112, r * 1.22), (.132, r * 1.22), (.139, r * 1.02), (.143, r * .5), (.143, 0)], seg=14, M=M)
        bx('chemCap', tuple(M @ V((0, 0, .150))), (.007, .020, .020), .002, (0, a, 0))
        wire('chemCap', [tuple(M @ V(p)) for p in ((0, 0, .154), (0, .004, .170), (.010, .004, .178), (.017, .002, .168))], .0032, 6, False, 2)
    # A canvas strap round them, buckled on top, and the lot's paper tag on a string.
    P = [(-.066, .004), (-.070, .030), (-.050, .070), (-.022, .0775), (.022, .0775), (.052, .070), (.071, .030), (.066, .004), (0, -.001)]
    for z in (-.008,):
        bm = bmesh.new()
        rows = []
        for k, dz in ((1, -.019), (1.05, -.017), (1.05, .017), (1, .019)):
            rows.append([bm.verts.new((x * k, y + (.004 if k > 1 and y > .05 else 0), z + dz)) for x, y in P])
        for a, c in zip(rows, rows[1:]):
            for i in range(len(P)):
                bm.faces.new((a[i], a[(i + 1) % len(P)], c[(i + 1) % len(P)], c[i]))
        add(bm, 'webbing')
    ring('link', -.0025, .0025, .017, .0125, 0, 0, 14, .0008, axis((0, .083, -.008), (0, 1, 0)))
    wire('string', [(.040, .076, .008), (.062, .064, .040), (.088, .030, .052)], .0014, 5, False, 2)
    bx('tag', (.104, .020, .064), (.034, .0014, .052), .0004, (.25, .5, -.5))
    fit('xpGain', .44)


# ── horseshoe magnet ────────────────────────────────────────────────────────
def magnet():
    CUR[0] = 'magnet'
    R, zc = .112, .060
    arc = [(-R * math.cos(math.pi * k / 18), zc + R * math.sin(math.pi * k / 18)) for k in range(19)]
    sec = rounded(.074, .060, .010)
    sweep('redEnamel', [(-R, -.075), (-R, -.02), *arc, (R, -.02), (R, -.075)], sec)
    for s in (-1, 1):
        # The bare poles, ground flat, a step smaller than the paint over them.
        sweep('pole', [(s * R, -.070), (s * R, -.168)], [(u * .955, v * .955 + .0014) for u, v in sec], .0014)
    # What it caught on the way: nails, a nut, two spent cases.
    for p, q, r in (((-.158, .026, -.177), (-.012, .034, -.190), .0052), ((-.118, .050, -.176), (-.086, .058, -.236), .0050), ((.062, .022, -.178), (.176, .034, -.186), .0052), ((.104, .050, -.176), (.128, .058, -.240), .0050)):
        d = (V(q) - V(p)).normalized()
        rod('nail', p, q, r, 7)
        cyl('nail', 0, .004, .0115, 0, 0, 10, .0010, axis(p, d))
        lathe('nail', [(0, r), (.014, 0)], seg=7, M=axis(q, d))
    lathe('nail', [(-.007, .0085), (-.007, .0180), (.007, .0180), (.007, .0085), (-.007, .0085)], seg=6, M=axis((-.126, .067, -.140), (.1, 1, .2)), flat=True)
    for p, d in (((.134, .070, -.128), (-.75, .05, -.6)), ((.092, .012, -.182), (-.95, .1, -.22))):
        lathe('brass', [(0, 0), (0, .0100), (.004, .0104), (.005, .0086), (.008, .0102), (.046, .0098), (.052, .0076), (.062, .0074), (.062, .0058), (.040, .0050)], seg=10, M=axis(p, d))
    fit('magnet', .42)


# ── the cold: a frosted CO2 bottle (freeze) ─────────────────────────────────
def freeze():
    CUR[0] = 'freeze'
    y = .108
    M = axis((-.215, y, 0), (1, 0, 0))
    body = [(0, 0), (0, .060), (.008, .068), (.020, .072), (.030, .078), (.285, .078), (.310, .073), (.335, .058), (.350, .036), (.358, .026), (.372, .026)]
    lathe('cryoPaint', body, seg=26, M=M)
    for z in (.052, .262):
        ring('cryoBand', z - .008, z + .008, .0795, .076, 0, 0, 26, .001, M)
    # Valve, its lever and pin, the gauge, the hose to the horn.
    lathe('valve', [(.366, 0), (.366, .021), (.372, .024), (.388, .024), (.392, .019), (.420, .019), (.424, .014), (.424, 0)], seg=14, M=M)
    bx('leverRed', (.222, y + .040, 0), (.112, .008, .024), .002, (0, 0, .16))
    bx('valve', (.222, y + .024, 0), (.090, .008, .020), .002, (0, 0, -.06))
    cyl('valve', 0, .012, .019, 0, 0, 16, .0015, axis((.192, y + .012, .016), (.1, .55, .85)))
    lathe('dial', [(.0122, 0), (.0122, .0155)], seg=14, M=axis((.192, y + .012, .016), (.1, .55, .85)))
    wire('hose', [(.196, y - .004, .010), (.236, y - .010, .046), (.224, y - .030, .104), (.140, y - .030, .118), (.060, y - .026, .112)], .0095, 8, False, 3)
    lathe('hose', [(0, .011), (.010, .015), (.026, .015), (.120, .030), (.126, .030), (.126, .024), (.060, .012), (.030, 0)], seg=14, M=axis((.074, y - .026, .113), (-1, -.02, .03)))
    # Rime: thick underneath and round the cold neck, thin on the shoulders, and icicles where it drips.
    skin = [(.004, .062), (.014, .0715), (.030, .078)] + [(.030 + .255 * k / 13, .078) for k in range(1, 14)] + [(.300, .0755), (.315, .070), (.330, .061), (.342, .048), (.354, .030), (.366, .027), (.378, .026), (.392, .025)]
    low = lambda p: .62 * max(-1, min(1, (y - .012 - p.y) / .055)) + (.75 if p.x > .118 else 0) + (.30 if p.x < -.195 else 0) - .16
    crust('rime', skin, M, 34, .0125, low, 21, 3.1)
    for k in range(13):
        x = -.190 + .030 * k + rnd.uniform(-.008, .008)
        z = rnd.uniform(-.034, .034)
        h = rnd.uniform(.022, .062) * (1 if k % 3 else .6)
        top = y - math.sqrt(max(0, .080 ** 2 - z * z)) + .004
        lathe('ice', [(0, .0085), (h * .35, .0052), (h * .75, .0022), (h, 0)], seg=6, M=axis((x, top, z), (rnd.uniform(-.06, .06), -1, rnd.uniform(-.06, .06))))
    fit('freeze', .48)


# ── rank: a field manual with sergeant's chevrons (level up) ────────────────
def levelUp():
    CUR[0] = 'levelUp'
    w, d, h = .250, .330, .046
    soft('leather', (0, .005, 0), (w + .016, .010, d + .014), .0048, 0, 4)
    soft('leather', (0, h, 0), (w + .016, .011, d + .014), .0052, .0012, 5)
    bx('paper', (.004, h / 2 + .001, 0), (w - .008, h - .006, d - .006), .002)
    lathe('leather', [(-d / 2 - .006, 0), (-d / 2 - .006, h * .52), (-d / 2 - .002, h * .56), (d / 2 + .002, h * .56), (d / 2 + .006, h * .52), (d / 2 + .006, 0)], seg=14, M=axis((-w / 2, h / 2 + .002, 0), (0, 0, 1)))
    top = h + .0058
    # Stitched felt ground, then the brass: three stripes climbing, a star over them.
    plate('felt', [(-.092, .118), (-.092, -.040), (0, -.134), (.092, -.040), (.092, .118), (0, .040)][::-1], top - .001, .0035, .0010)
    for k in range(3):
        z = -.052 + .050 * k
        plate('insignia', [(-.080, z + .066), (-.080, z + .036), (0, z - .040), (.080, z + .036), (.080, z + .066), (0, z - .010)][::-1], top + .002, .0085, .0026, 2)
    star = [(math.sin(math.pi * i / 5) * (.026 if i % 2 == 0 else .0108), -.104 + .008 - math.cos(math.pi * i / 5) * (.026 if i % 2 == 0 else .0108)) for i in range(10)]
    plate('insignia', star[::-1], top + .002, .0080, .0016)
    # Dog tags on their chain, thrown over the corner.
    for x, z, a, y in ((.082, .128, .5, top + .0015), (.098, .146, 1.0, top + .0045)):
        c, s = math.cos(a), math.sin(a)
        out = [(math.cos(t) * .0125 + (.0165 if math.cos(t) > 0 else -.0165), math.sin(t) * .0145) for t in [2 * math.pi * k / 14 for k in range(14)]]
        plate('tagSteel', [(x + u * c - v * s, z + u * s + v * c) for u, v in out][::-1], y, .0022, .0008)
    chain = [(.068, .118), (.040, .142), (-.010, .150), (-.060, .140), (-.098, .152), (-.126, .130)]
    wire('tagSteel', [(x, top + .0020, z) for x, z in chain], .0021, 6, False, 2)
    fit('levelUp', .46)


for f in (crate, heal, damage, attackSpeed, xpGain, magnet, freeze, levelUp):
    f()
lootstencil.draw()
tris = Counter()
for o in PARTS:
    tris[o['gun']] += sum(len(p.vertices) - 2 for p in o.data.polygons)
print(dict(tris))
print(sorted({o['mat'] for o in PARTS}))
bpy.ops.wm.save_as_mainfile(filepath=S + '/sol/loot0.blend')
