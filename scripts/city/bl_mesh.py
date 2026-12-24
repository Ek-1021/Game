"""Building one game piece out of parts. File space: x right, y up, z towards the viewer. Metres.

A part is a bmesh with a layer (material) per face; `Piece.add` gives it world-sized uv by box projection in the part's own
space, so grain and courses turn with it. `Piece.done` bakes occlusion with rays and splits what has to be split."""
import json
import math
import os

import bpy  # noqa: F401  (first: it brings bmesh and mathutils)
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector as V, noise
from mathutils.bvhtree import BVHTree

from tex import lin

HERE = os.path.dirname(os.path.abspath(__file__))
LAYERS = [l['name'] for l in json.load(open(os.path.join(HERE, 'layers.json')))['layers']]
LI = {n: i for i, n in enumerate(LAYERS)}
RUST, IRON = '#8a6a55', '#6f6b66'


def place(at=(0, 0, 0), rot=(0, 0, 0)):
    return Matrix.Translation(at) @ Euler(rot, 'XYZ').to_matrix().to_4x4()


def along(p, q):
    """Takes the y axis from p towards q."""
    p, q = V(p), V(q)
    return Matrix.Translation(p) @ V((0, 1, 0)).rotation_difference((q - p).normalized()).to_matrix().to_4x4(), (q - p).length


def dirs(n):
    """Even directions over the sphere."""
    i = np.arange(n) + .5
    y = 1 - 2 * i / n
    a = i * 2.399963
    q = np.sqrt(1 - y * y)
    return np.stack([np.cos(a) * q, y, np.sin(a) * q], -1)


class Piece:
    def __init__(s, name, ground=True, wall=False, span=.7, floor=.30):
        s.name, s.ground, s.wall, s.span, s.floor = name, ground, wall, span, floor
        s.r = np.random.default_rng(sum((i + 3) * ord(c) for i, c in enumerate(name)))
        s.pos, s.uv, s.lay, s.col, s.soft, s.tag = [], [], [], [], [], []     # per triangle (3 corners)
        s.aim, s.when = [], []
        s.T = Matrix.Identity(4)

    # parts --------------------------------------------------------------
    def add(s, bm, layer=None, tint='#ffffff', M=None, soft=48, drop=None, tag=None, two=False, close=True, shade=None, uv=None, grain=None, thin=.10, look=None, off=None, aim=None, when=0):
        """`tint`: a colour, or one per layer; `drop(centre, normal)`: faces not wanted; `two`: both sides of a sheet;
        `look(corners, normal)`: the corners' places on a page of pictures (things.py), in metres of the page;
        `aim(point)`: the way a corner looks to the light, in place of its face's own; `when` 0..127: a leaf's turn to go when
        its tree is thinned out (cutaway.ts; 0 stays); `off`: where on its surface the part begins (else anywhere, so that no two look alike)."""
        if layer is not None:
            for f in bm.faces:
                f.material_index = LI['concrete' if layer in ('wood', 'cloth') else layer]
        if close:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()
        if drop:
            gone = [f for f in bm.faces if drop(f.calc_center_median(), f.normal)]
            bmesh.ops.delete(bm, geom=gone, context='FACES')
        bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='EAR_CLIP')
        M = s.T @ (M or Matrix.Identity(4))
        start = s.r.uniform(0, 2, 2)
        off = start if off is None else off
        if grain is None and layer == 'wood':
            size = [max(v.co[i] for v in bm.verts) - min(v.co[i] for v in bm.verts) for i in range(3)]
            grain = int(np.argmax(size))
        j = s.r.uniform(.92, 1.06)
        tints = {}
        for f in bm.faces:
            if f.calc_area() < 2e-7:
                continue
            n, c = f.normal, [l.vert.co for l in f.loops]
            if look:
                t, off = look(c, n), (0, 0)
            elif uv:
                t = [uv(p) for p in c]
                if max(a[0] for a in t) - min(a[0] for a in t) > uv.wrap / 2:
                    t = [(a[0] + (uv.wrap if a[0] < uv.wrap / 2 else 0), a[1]) for a in t]
                if hasattr(uv, 'skin'):
                    t, off = [uv.skin(*a) for a in t], (0, 0)
            else:
                a = max(range(3), key=lambda i: abs(n[i]))
                g = 1 if n[a] > 0 else -1
                if grain is not None:          # stretched along the board, the stains of concrete are the grain of wood
                    c2 = [V([q * (thin if i == grain else 1.0) for i, q in enumerate(p)]) for p in c]
                else:
                    c2 = [p * .3 for p in c] if layer == 'cloth' else c    # drawn large, its stains go soft
                t = [(-g * p.z, -p.y) if a == 0 else (p.x, g * p.z) if a == 1 else (g * p.x, -p.y) for p in c2]
            k = f.material_index
            if k not in tints:
                h = tint if isinstance(tint, str) else tint.get(LAYERS[k], '#ffffff')
                tints[k] = np.clip(np.array(lin(h)) * j, 0, 1)
            w = [M @ p for p in c]
            sh = [shade(p) for p in c] if shade else (1, 1, 1)
            for turn in ((0, 1, 2), (2, 1, 0))[:2 if two else 1]:
                s.pos.append([tuple(w[i]) for i in turn])
                s.uv.append([(t[i][0] + off[0], t[i][1] + off[1]) for i in turn])
                s.col.append([tints[k] * sh[i] for i in turn])
                s.lay.append(k)
                s.soft.append(soft)
                s.tag.append(tag)
                s.aim.append([tuple(V(aim(w[i])).normalized()) for i in turn] if aim else None)
                s.when.append(when)
        bm.free()

    def box(s, size, at=(0, 0, 0), rot=(0, 0, 0), layer='concrete', tint='#ffffff', bevel=.0, cuts=0, bend=None, drop=None, jag=0, foot=False, **k):
        """By its centre, or with `foot` by the middle of its underside. `bend(p)` moves points after the cuts along the longest side."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = V((v.co.x * size[0], (v.co.y + (.5 if foot else 0)) * size[1], v.co.z * size[2]))
            if jag:
                v.co += V(s.r.uniform(-jag, jag, 3))
        if cuts:
            a = int(np.argmax(size))
            es = [e for e in bm.edges if abs(e.verts[0].co[a] - e.verts[1].co[a]) > size[a] * .6]
            bmesh.ops.subdivide_edges(bm, edges=es, cuts=cuts, use_grid_fill=True)
        if bevel:
            es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .6]
            bmesh.ops.bevel(bm, geom=es, offset=min(bevel, min(size) * .45), segments=1, profile=.5, affect='EDGES', clamp_overlap=True)
        if bend:
            for v in bm.verts:
                v.co = V(bend(v.co))
        s.add(bm, layer, tint, place(at, rot), drop=drop, **k)

    def bar(s, p, q, w=.02, d=None, layer='metal', tint=IRON, turn=0, ends=False, **k):
        """A straight square bar from p to q."""
        M, n = along(p, q)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        d = d or w
        for v in bm.verts:
            v.co = V((v.co.x * w, (v.co.y + .5) * n, v.co.z * d))
        s.add(bm, layer, tint, M @ Matrix.Rotation(turn, 4, 'Y'), drop=None if ends else lambda c, m: abs(m.y) > .9, **k)

    def tube(s, pts, r, seg=6, layer='metal', tint=IRON, soften=0, caps=True, skin=None, **k):
        """A round bar along points; r may be a function of 0..1. `skin(way round 0..1, metres along)`: place on a page."""
        p = [V(q) for q in pts]
        for _ in range(soften):
            q = [p[0]]
            for a, b in zip(p, p[1:]):
                q += [a.lerp(b, .25), a.lerp(b, .75)]
            p = q + [p[-1]]
        bm, rows, prev, run, n = bmesh.new(), [], None, 0, len(p)
        where = {}
        for i in range(n):
            t = (p[min(i + 1, n - 1)] - p[max(i - 1, 0)]).normalized()
            u = (prev - t * prev.dot(t)) if prev else t.orthogonal()
            u.normalize()
            prev, w = u, t.cross(u)
            run += (p[i] - p[i - 1]).length if i else 0
            rr = r(i / (n - 1)) if callable(r) else r
            row = []
            for a in range(seg):
                an = 2 * math.pi * a / seg
                v = bm.verts.new(p[i] + (u * math.cos(an) + w * math.sin(an)) * rr)
                where[tuple(v.co)] = (a / seg if skin else a / seg * 2 * math.pi * rr, run)
                row.append(v)
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for i in range(seg):
                bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
        if caps:
            bm.faces.new(rows[0])
            bm.faces.new(rows[-1])
        uv = lambda c: where[tuple(c)]
        uv.wrap = 2 * math.pi * (r(0) if callable(r) else r)
        if skin:
            uv.wrap, uv.skin = 1, skin
        s.add(bm, layer, tint, soft=70, uv=uv, **k)

    def lathe(s, prof, seg=12, at=(0, 0, 0), rot=(0, 0, 0), layer='metal', tint=IRON, soft=48, bend=None, two=False, **k):
        """Turns (r, y) about the y axis; r = 0 closes it."""
        bm, rows = bmesh.new(), []
        for r, y in prof:
            rows.append([bm.verts.new((0, y, 0))] if r < 1e-6 else [bm.verts.new((r * math.cos(a), y, r * math.sin(a))) for a in np.linspace(0, 2 * math.pi, seg, False)])
        for a, b in zip(rows, rows[1:]):
            for i in range(seg):
                j = (i + 1) % seg
                if len(a) == 1:
                    bm.faces.new((a[0], b[i], b[j]))
                elif len(b) == 1:
                    bm.faces.new((a[i], b[0], a[j]))
                else:
                    bm.faces.new((a[i], b[i], b[j], a[j]))
        if bend:
            for v in bm.verts:
                v.co = V(bend(v.co))
        # an open profile runs up the outside (and down the inside), so its faces are right as they come
        s.add(bm, layer, tint, place(at, rot), soft, two=two, close=max(prof[0][0], prof[-1][0]) < 1e-6, **k)

    def loft(s, rows, layer='concrete', tint='#ffffff', at=(0, 0, 0), rot=(0, 0, 0), ends=True, end='rubble', drop=None, soft=30, ring=True, **k):
        """Skins a row of profiles (each a list of points). `layer`: one name or strip(i, j) → name."""
        bm = bmesh.new()
        R = [[bm.verts.new(p) for p in row] for row in rows]
        m = len(R[0])
        for i in range(len(R) - 1):
            for j in range(m if ring else m - 1):
                q = (R[i][j], R[i + 1][j], R[i + 1][(j + 1) % m], R[i][(j + 1) % m])
                f = bm.faces.new(q)
                f.material_index = LI[layer if isinstance(layer, str) else layer(i, j)]
        if ends:
            for row in (R[0], R[-1]):
                bm.faces.new(row).material_index = LI[end]
        s.add(bm, None, tint, place(at, rot), soft, drop, close=ends, **k)

    def plate(s, pts, t, at=(0, 0, 0), rot=(0, 0, 0), layer='concrete', side='rubble', tint='#ffffff', rough=0.0, under=None, soft=24, **k):
        """A broken plate: outline (x, z) at y = 0, `t` thick downwards. `rough` breaks its sides into ridges."""
        c = np.array(pts, float)
        mid = c.mean(0)
        out = (c - mid) / np.maximum(np.linalg.norm(c - mid, axis=1), 1e-6)[:, None]
        n = len(c)
        bm = bmesh.new()
        ring = lambda q, y: [bm.verts.new((a, yy, b)) for (a, b), yy in zip(q, y)]
        rows = [ring(c, np.zeros(n))]
        if rough:
            rows.append(ring(c + out * s.r.uniform(-.5, 1, (n, 1)) * rough, -t * s.r.uniform(.25, .75, n)))
        rows.append(ring(c + out * s.r.uniform(-1, .6, (n, 1)) * rough, np.full(n, -t)))
        for a, b in zip(rows, rows[1:]):
            for i in range(n):
                j = (i + 1) % n
                if s.r.random() < .5:
                    fs = [(a[i], a[j], b[j]), (a[i], b[j], b[i])]
                else:
                    fs = [(a[i], a[j], b[i]), (a[j], b[j], b[i])]
                for f in fs:
                    bm.faces.new(f).material_index = LI[side]
        bm.faces.new(rows[0]).material_index = LI[layer]
        bm.faces.new(rows[-1]).material_index = LI[under or layer]
        s.add(bm, None, tint, place(at, rot), soft, **k)

    def sheet(s, fn, nx, ny, layer='inner', tint='#ffffff', keep=None, two=True, soft=70, cut=None, stripe=None, **k):
        """Cloth or bent tin: fn(u, v) → point; keep(u, v) drops cells, cut(u, v) < 0 is torn away along its true line. Front: u × v points at you.
        `stripe(i)`: tint of column i."""
        bm = bmesh.new()
        g = [[bm.verts.new(fn(i / nx, j / ny)) for i in range(nx + 1)] for j in range(ny + 1)]
        level = [[cut(i / nx, j / ny) if cut else 1 for i in range(nx + 1)] for j in range(ny + 1)]
        mids = {}

        def edge(a, b):                       # where the tear crosses this side of a cell
            q = (min(a, b), max(a, b))
            if q not in mids:
                (i, j), (m, n) = q
                f0, f1 = level[j][i], level[n][m]
                t = min(.96, max(.04, f0 / (f0 - f1)))
                mids[q] = bm.verts.new(fn((i + (m - i) * t) / nx, (j + (n - j) * t) / ny))
            return mids[q]
        for j in range(ny):
            for i in range(nx):
                if keep is not None and not keep((i + .5) / nx, (j + .5) / ny):
                    continue
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                f = []
                for a, b in zip(q, q[1:] + q[:1]):
                    fa, fb = level[a[1]][a[0]], level[b[1]][b[0]]
                    if fa > 0:
                        f.append(g[a[1]][a[0]])
                    if (fa > 0) != (fb > 0):
                        f.append(edge(a, b))
                if len(f) > 2:
                    bm.faces.new(f).tag = bool(stripe and stripe(i))
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        if stripe:                            # the darker stripes are a part of their own
            for on, c in ((True, tint[1]), (False, tint[0])):
                b2 = bm.copy()
                for a, b in zip(b2.faces, bm.faces):
                    a.tag = b.tag
                bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.tag != on], context='FACES')
                s.add(b2, layer, c, soft=soft, two=two, close=False, **k)
            bm.free()
            return
        s.add(bm, layer, tint, soft=soft, two=two, close=False, **k)

    # finish -------------------------------------------------------------
    def done(s, rays=128):
        P = np.array(s.pos)                      # t, 3, 3
        n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
        area = np.linalg.norm(n, axis=1)
        unit = n / np.maximum(area, 1e-12)[:, None]
        # Normals: every face round a point that is not across a sharp edge, weighted by size, so bevels round big flats.
        key = {}
        ids = np.zeros((len(P), 3), int)
        for t in range(len(P)):
            for c in range(3):
                ids[t, c] = key.setdefault((tuple(np.round(P[t, c], 4)), s.lay[t] if s.soft[t] < 30 else -1), len(key))
        near = [[] for _ in key]
        for t in range(len(P)):
            for c in range(3):
                near[ids[t, c]].append(t)
        N3 = np.zeros_like(P)
        for t in range(len(P)):
            lim = math.cos(math.radians(s.soft[t]))
            for c in range(3):
                q = near[ids[t, c]]
                v = sum((n[o] for o in q if unit[o] @ unit[t] > lim), np.zeros(3))
                N3[t, c] = v / max(np.linalg.norm(v), 1e-12)
            if s.aim[t]:
                N3[t] = s.aim[t]
        # Occlusion: rays from every corner, down counts less than up: the sky is the light.
        flat = P.reshape(-1, 3)
        vs = [V(p) for p in flat]
        fs = [(i * 3, i * 3 + 1, i * 3 + 2) for i in range(len(P))]
        for on, quad in ((s.ground, [(-9, 0, -9), (-9, 0, 9), (9, 0, 9), (9, 0, -9)]), (s.wall, [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)])):
            if on:
                k = len(vs)
                vs += [V(q) for q in quad]
                fs += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
        tree = BVHTree.FromPolygons(vs, fs)
        D = dirs(rays)
        ao, seen = np.ones(len(flat)), {}
        for i, (p, m) in enumerate(zip(flat, N3.reshape(-1, 3))):
            u = unit[i // 3]
            k = tuple(np.round(np.r_[p * 500, u * 8]).astype(int))
            if k not in seen:
                c = D @ u
                w = np.clip(c, 0, None) * np.where(D[:, 1] < 0, .45, 1)
                full = (np.clip(c, 0, None)).sum()
                mid = P[i // 3].mean(0)
                a = V(p + u * .006 + (mid - p) * .06)
                got = 0
                for d, ww in zip(D, w):
                    if ww > 0:
                        h = tree.ray_cast(a, V(d), s.span)
                        got += ww * (1 if h[0] is None else .6 * (h[3] / s.span) ** 1.5)
                seen[k] = got / full
            ao[i] = seen[k]
        ao = s.floor + (1 - s.floor) * np.clip(ao * 1.08, 0, 1) ** .9
        col = np.array(s.col).reshape(-1, 3) * ao[:, None]
        # Dirt lies unevenly.
        sd = len(s.name) * 7.3
        col *= np.array([.93 + .22 * noise.noise(V(p) * 1.7 + V((sd, 0, 0))) + .10 * noise.noise(V(p) * 6 + V((0, sd, 0))) for p in flat])[:, None]
        s.out = dict(pos=flat, nor=N3.reshape(-1, 3), col=np.clip(col, 0, 1), uv=np.array(s.uv).reshape(-1, 2), lay=np.repeat(s.lay, 3), when=np.repeat(s.when, 3), tag=[t for t in s.tag for _ in range(3)])
        return s


# the file -------------------------------------------------------------------
def write(pieces, path, scale=1 / 6000, uv_scale=1 / 3000):
    blocks = {k: [] for k in ('p', 'n', 'c', 'u', 'i')}
    head, nv, ni = {}, 0, 0
    for s in pieces:
        o = s.out
        p = np.round(o['pos'] / scale).astype(int)
        n = np.c_[np.round(o['nor'] * 127).astype(int), o['when']]
        c = np.c_[np.round(np.sqrt(o['col']) * 255).astype(int), o['lay']]
        u = np.round(o['uv'] / uv_scale).astype(int)
        # tagged vertices last, in one run
        tag = np.array([1 if t else 0 for t in o['tag']])
        rows, inv = np.unique(np.c_[tag, p, n, c, u], axis=0, return_inverse=True)      # columns: 0, 1-3, 4-7, 8-11, 12-13
        tri = inv.reshape(-1, 3)
        q = rows[:, 1:4][tri]
        ok = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]).astype(float), axis=1) * scale ** 2 > 2e-7
        tri = tri[ok]
        used = np.unique(tri)
        tri = np.searchsorted(used, tri)
        rows = rows[used]
        assert abs(rows[:, 1:4]).max() < 32767 and abs(rows[:, 12:14]).max() < 32767 and len(rows) < 65536, s.name
        blocks['p'].append(np.c_[rows[:, 1:4], np.zeros(len(rows), int)].astype('<i2'))
        blocks['n'].append(rows[:, 4:8].astype('i1'))
        blocks['c'].append(rows[:, 8:12].astype('u1'))
        blocks['u'].append(rows[:, 12:14].astype('<i2'))
        blocks['i'].append(tri.astype('<u2').ravel())
        m = {'v': [nv, len(rows)], 'i': [ni, tri.size], 'min': [round(float(x) * scale, 4) for x in rows[:, 1:4].min(0)], 'max': [round(float(x) * scale, 4) for x in rows[:, 1:4].max(0)]}
        t = int(rows[:, 0].sum())
        if t:
            m['tint'] = [[len(rows) - t, t]]
        head[s.name] = m
        nv, ni = nv + len(rows), ni + tri.size
    h = json.dumps({'scale': scale, 'uvScale': uv_scale, 'vertices': nv, 'indices': ni, 'pieces': head}, separators=(',', ':')).encode()
    h += b' ' * (-(len(h) + 8) % 4)
    with open(path + '.tmp', 'wb') as f:
        f.write(b'SNK1' + np.uint32(len(h)).tobytes() + h)
        for k in blocks:
            f.write(np.concatenate(blocks[k]).tobytes())
    os.replace(path + '.tmp', path)


def read(path):
    """(header, positions, normals, colours, layers, uv, indices), in metres and linear colour."""
    b = open(path, 'rb').read()
    assert b[:4] == b'SNK1'
    n = int(np.frombuffer(b, '<u4', 1, 4)[0])
    h = json.loads(b[8:8 + n])
    at, nv = 8 + n, h['vertices']
    assert at % 4 == 0
    take = lambda t, c, q: (np.frombuffer(b, t, c * q, at).reshape(c, q))
    p = take('<i2', nv, 4); at += nv * 8
    m = take('i1', nv, 4); at += nv * 4
    c = take('u1', nv, 4); at += nv * 4
    u = take('<i2', nv, 2); at += nv * 4
    i = take('<u2', h['indices'], 1)[:, 0]; at += h['indices'] * 2
    assert at == len(b), 'length'
    return h, p[:, :3] * h['scale'], m[:, :3] / 127, (c[:, :3] / 255) ** 2, c[:, 3].astype(int), u * h['uvScale'], i


def check(path):
    """Counts, bounds, winding against normals, no degenerate triangle. Returns {name: triangles}."""
    h, p, n, c, l, u, idx = read(path)
    out, bad, ev, ei = {}, [], 0, 0
    for name, m in h['pieces'].items():
        (v0, vn), (i0, im) = m['v'], m['i']
        if v0 != ev or i0 != ei or im % 3:
            bad.append((name, 'ranges'))
        ev, ei = v0 + vn, i0 + im
        t = idx[i0:i0 + im].astype(int).reshape(-1, 3)
        if t.max() >= vn or len(np.unique(t)) != vn:
            bad.append((name, 'indices'))
        q = p[v0:v0 + vn]
        if abs(q.min(0) - m['min']).max() > 2e-4 or abs(q.max(0) - m['max']).max() > 2e-4:
            bad.append((name, 'bounds'))
        g = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]])
        a = np.linalg.norm(g, axis=1)
        if a.min() < 1e-7:
            bad.append((name, 'degenerate', int((a < 1e-7).sum())))
        w = (g[:, None] / a[:, None, None] * n[v0:v0 + vn][t]).sum(-1)
        w = w[l[v0 + t[:, 0]] != LI['leaves']]          # (a leaf looks to the light the way its crown does)
        if len(w) and w.min() < .2:
            bad.append((name, 'winding', int((w.min(1) < .2).sum()), float(w.min())))
        ln = np.linalg.norm(n[v0:v0 + vn], axis=1)
        if abs(ln - 1).max() > .03:
            bad.append((name, 'normal length'))
        for a0, an in m.get('tint', []):
            if a0 + an > vn or not an:
                bad.append((name, 'tint'))
        out[name] = len(t)
    if ev != h['vertices'] or ei != h['indices']:
        bad.append(('file', 'totals'))
    return out, bad, h
