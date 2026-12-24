"""Blender tools for the city's openings: small modelling helpers, worn materials, and a straight-on render of what a wall sees.

Space while modelling: x right, z up, y into the wall (the camera looks along +y; y = 0 is the front of the frame). Metres.
Each material gives a colour, a normal, a gloss and how opaque it is; `shoot` renders them as plain light, once as colour
(times soft occlusion) and once as normal + gloss."""
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Euler, Vector as V, noise

sys.path.append(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'models'))
from nodes import N  # noqa: E402
from tex import WORK, lin, srgb  # noqa: E402,F401

MATS = {}


def L(h):
    return tuple(float(v) for v in lin(h))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    return np.random.default_rng(5)


# materials ------------------------------------------------------------------
def once(f):
    """One material per name and picture."""
    def g(name, *a, **k):
        return name if name in MATS else f(name, *a, **k)
    return g


class Mat(N):
    def __init__(s, name):
        s.m = bpy.data.materials.new(name)
        super().__init__(s.m)
        s.seed = s.n('ObjectInfo').outputs['Random']
        off = s.n('VectorMath', operation='SCALE')
        off.inputs[0].default_value = (37, 23, 51)
        s.set(off.inputs['Scale'], s.seed)
        add = s.n('VectorMath', operation='ADD')
        s.set(add.inputs[0], s.obj())
        s.set(add.inputs[1], off.outputs[0])
        s.p3 = add.outputs[0]          # own coordinates, different for every object
        geo = s.n('NewGeometry')
        s.at, s.nor = geo.outputs['Position'], geo.outputs['Normal']

    def scaled(s, v, k):
        x = s.n('VectorMath', operation='MULTIPLY')
        s.set(x.inputs[0], v)
        x.inputs[1].default_value = k
        return x.outputs[0]

    def cloud(s, scale, det=4, rough=.6, stretch=None, world=False, dist=0):
        v = s.at if world else s.p3
        return s.noise(scale, det, rough, s.scaled(v, stretch) if stretch else v, dist)

    def mul(s, a, b):
        return s.math('MULTIPLY', a, b)

    def tint(s, c, k):
        """Colour times a number."""
        x = s.n('VectorMath', operation='SCALE')
        s.set(x.inputs[0], c)
        s.set(x.inputs['Scale'], k)
        return x.outputs[0]

    def done(s, col, nor=None, gloss=0.0, alpha=None, ao=.14, floor=.30, fade=2.0, solid=None):
        """`fade`: how fast the dark swallows what lies deeper in the wall; `solid`: opacity in the normal picture."""
        if ao:
            k = s.step(s.ao(ao), 0, 1)
            col = s.tint(col, s.math('ADD', floor, s.mul(k, 1 - floor)))
        deep = s.math('MAXIMUM', s.math('SUBTRACT', s.xyz(s.at)[1], .10), 0)
        col = s.tint(col, s.math('EXPONENT', s.mul(deep, -fade)))
        x, _, z = s.xyz(nor or s.nor)
        enc = s.n('CombineXYZ')
        s.set(enc.inputs[0], s.math('MULTIPLY_ADD', x, .5, .5))
        s.set(enc.inputs[1], s.math('MULTIPLY_ADD', z, -.5, .5))
        s.set(enc.inputs[2], gloss)
        s.out = {}
        for key, v, a in (('col', col, alpha), ('nrm', enc.outputs[0], solid)):
            e = s.n('Emission')
            s.set(e.inputs[0], v)
            sh = e.outputs[0]
            if a is not None:
                m = s.n('MixShader')
                s.set(m.inputs[0], a)
                s.t.links.new(s.n('BsdfTransparent').outputs[0], m.inputs[1])
                s.t.links.new(sh, m.inputs[2])
                sh = m.outputs[0]
            s.out[key] = sh
        s.end = next(n for n in s.t.nodes if n.type == 'OUTPUT_MATERIAL')
        MATS[s.m.name] = s
        return s.m.name


@once
def painted(name, c, under='#6b5a45', peel=.4, dirt=.45, gloss=.35, grain=True, wearedge=.7):
    """Paint over wood (or metal): sun-bleached, flaking first at the edges and low down, dirty in the corners."""
    s = Mat(name)
    c, u = L(c), L(under)
    tone = s.cloud(5, 4)
    base = s.mix(s.step(tone, .3, .7), s.tint(c, .78), s.tint(c, 1.12))
    base = s.tint(base, s.math('MULTIPLY_ADD', s.seed, .22, .89))
    fine = s.cloud(60, 3, .7, (.12, 1, 1)) if grain else s.cloud(70, 3, .7)
    wood = s.mix(s.step(fine, .3, .7), s.tint(u, .55), s.tint(u, 1.2))
    f = s.cloud(17, 6, .68, (.45, 1, 1) if grain else None)
    f = s.math('ADD', f, s.mul(s.edge(.012), .55 * wearedge))
    f = s.math('ADD', f, s.mul(s.math('SUBTRACT', s.cloud(2.2, 2), .5), .5))
    cut = .80 - peel * .38
    m = s.step(f, cut, cut + .025)
    lip = s.math('SUBTRACT', s.step(f, cut - .035, cut), m)
    col = s.mix(m, base, wood)
    col = s.mix(s.mul(lip, .5), col, s.tint(c, 1.45))
    run = s.step(s.cloud(13, 5, .6, (1, 1, .13), True), .46, .75)
    grime = s.math('ADD', s.mul(run, .55), s.mul(s.step(s.ao(.07), .95, .3), .9), clamp=True)
    col = s.mix(s.mul(grime, dirt), col, L('#2a251f'))
    h = s.math('SUBTRACT', s.mul(fine, .25), m)
    return s.done(col, s.bump(h, .004, .7), s.mul(gloss, s.math('MULTIPLY_ADD', s.math('MAXIMUM', m, grime), -.75, 1)))


@once
def wood(name, c, dirt=.4, gloss=.12, calm=0.0):
    """Bare old wood: grain along the piece's own x."""
    s = Mat(name)
    c = L(c)
    g = s.cloud(34, 5, .65, (.05, 1, 1), dist=.6)
    b = s.cloud(9, 3, .6, (.12, 1, 1))
    col = s.mix(s.step(g, .36, .62), s.tint(c, .32 + .45 * calm), s.tint(c, 1.25 - .2 * calm))
    col = s.mix(s.mul(s.step(b, .5, .8), .5), col, s.tint(L('#8c8579'), .8))
    col = s.tint(col, s.math('MULTIPLY_ADD', s.seed, .5, .75))
    split = s.step(s.cloud(30, 3, .5, (.025, 1, 1)), .36, .32)
    col = s.mix(s.mul(split, .8 * (1 - calm)), col, (.01, .008, .006))
    col = s.mix(s.mul(s.step(s.cloud(6, 5), .5, .75), dirt), col, L('#332c24'))
    return s.done(col, s.bump(s.math('SUBTRACT', g, split), .005, .7), gloss)


@once
def metal(name, c, rust=.35, gloss=.4, dirt=.4, groove=0.0):
    s = Mat(name)
    c = L(c)
    col = s.mix(s.step(s.cloud(4, 4), .3, .7), s.tint(c, .8), s.tint(c, 1.12))
    f = s.math('ADD', s.cloud(14, 6, .7), s.math('ADD', s.mul(s.edge(.012), .5), s.mul(s.math('SUBTRACT', s.cloud(1.8, 2), .5), .6)))
    f = s.math('ADD', f, s.mul(s.step(s.ao(.05), .9, .3), .08))
    cut = .84 - rust * .4
    m = s.step(f, cut, cut + .07)
    r = s.mix(s.step(s.cloud(38, 4, .7), .35, .65), L('#33241b'), L('#5c4030'))
    col = s.mix(m, col, r)
    run = s.step(s.cloud(15, 4, .6, (1, 1, .08), True), .5, .75)
    col = s.mix(s.mul(run, dirt), col, L('#2b2620'))
    if groove:                                         # dirt keeps to the flanks of the slats
        flank = s.step(s.math('ABSOLUTE', s.xyz(s.nor)[1]), .96, .62)
        col = s.mix(s.mul(flank, groove), col, L('#211f1d'))
    return s.done(col, s.bump(s.mul(m, s.cloud(60, 3)), .003, .6), s.mul(gloss, s.math('MULTIPLY_ADD', m, -.8, 1)))


@once
def cloth(name, c, dirt=.4, light=0.0):
    s = Mat(name)
    c = L(c)
    col = s.mix(s.step(s.cloud(3, 4), .3, .7), s.tint(c, .8), s.tint(c, 1.1))
    col = s.mix(s.mul(s.step(s.cloud(7, 5, .65), .5, .75), dirt), col, L('#352d23'))
    ny = s.math('ABSOLUTE', s.xyz(s.nor)[1])          # folds: the flanks turn away from the window
    col = s.tint(col, s.math('MULTIPLY_ADD', s.step(ny, .2, 1), .45, .55))
    return s.done(col, s.bump(s.cloud(90, 2), .002, .4), 0, fade=1.2)


@once
def glass(name, dirt=.45, shine=.55, sky=('#0d1115', '#3a434b'), film='#6d675c', edge=True, street=1.0):
    """A pane at night: the sky's grey in it, the room's dark behind it, dust from the rain."""
    s = Mat(name)
    g = s.n('TexCoord').outputs['Generated']
    gx, _, gz = s.xyz(g)
    wave = s.cloud(1.1, 3, .55, (.7, 1, 1.5))
    # The houses across the road, black against the sky; no two panes hang quite true, so the line jumps between them.
    x, _, z = s.xyz(s.at)
    z = s.math('ADD', z, s.math('ADD', s.mul(s.seed, .16), s.mul(wave, .10)))
    near = s.n('CombineXYZ')
    s.set(near.inputs[0], s.math('SNAP', s.math('ADD', x, s.mul(s.seed, .05)), .19 * street))
    line = s.math('MULTIPLY_ADD', s.noise(3.1, 1, .5, near.outputs[0]), 1.1 * street, .16 * street)
    up = s.step(s.math('SUBTRACT', z, line), 0, .02)
    t = s.math('ADD', s.math('ADD', s.mul(wave, .9), s.mul(z, .28)), s.mul(s.seed, .16))
    refl = s.mix(up, L(sky[0]), s.mix(s.step(t, .35, 1.15), s.tint(L(sky[1]), .55), L(sky[1])))
    d = s.math('ADD', s.mul(s.step(s.cloud(5, 6, .62), .48, .80), .45), s.mul(s.step(s.cloud(22, 4, .6, (1, 1, .06), True), .5, .72), .5))
    if edge:
        q = s.math('MINIMUM', s.math('MINIMUM', gx, s.math('SUBTRACT', 1, gx)), s.math('MINIMUM', gz, s.math('SUBTRACT', 1.05, gz)))
        q = s.math('ADD', q, s.mul(s.math('SUBTRACT', s.cloud(9, 5, .65), .5), .22))
        d = s.math('ADD', d, s.step(q, .13, -.02))
    d = s.mul(s.math('MINIMUM', d, 1), dirt)
    col = s.mix(d, refl, L(film))
    a = s.math('ADD', shine, s.mul(d, 1 - shine), clamp=True)
    return s.done(col, s.bump(wave, .02, .15), s.math('MULTIPLY_ADD', d, -.75, 1), a, ao=.05, floor=.55, fade=0)


@once
def dark(name, c='#1d1b1a', fade=2.2):
    """Things in the room behind."""
    s = Mat(name)
    c = L(c)
    col = s.mix(s.step(s.cloud(3, 5), .3, .7), s.tint(c, .6), s.tint(c, 1.15))
    return s.done(col, None, 0, ao=.30, floor=.25, fade=fade)


@once
def flat(name, c, gloss=0.0, ao=.1):
    s = Mat(name)
    return s.done(s.tint(L(c), s.math('MULTIPLY_ADD', s.cloud(12, 3), .5, .75)), None, gloss, ao=ao)


@once
def char(name):
    """Burnt wood: black, cracked into scales, grey ash on the ridges."""
    s = Mat(name)
    x = s.n('TexVoronoi', feature='DISTANCE_TO_EDGE')
    s.set(x.inputs['Vector'], s.scaled(s.p3, (.6, 1, 1)))
    x.inputs['Scale'].default_value = 26
    gap = s.step(x.outputs[0], .10, .0)
    col = s.mix(s.step(s.cloud(20, 5, .7), .45, .75), L('#1d1a18'), L('#4a443f'))
    col = s.mix(s.step(s.cloud(4, 5, .65), .56, .70), col, L('#756d63'))
    col = s.mix(s.mul(gap, .8), col, (.004, .0035, .003))
    return s.done(col, s.bump(s.math('SUBTRACT', s.mul(s.cloud(40, 4), .4), gap), .006, .8), .05)


@once
def picture(name, im, dirt=.35, gloss=.03, lit=False):
    """A PIL picture (rgba) on a sheet's uv."""
    s = Mat(name)
    a = np.asarray(im.convert('RGBA'), np.float32)[::-1] / 255
    b = bpy.data.images.new(name, im.width, im.height, alpha=True)
    b.alpha_mode = 'CHANNEL_PACKED'
    b.pixels.foreach_set(a.ravel())
    b.pack()
    t = s.n('TexImage', image=b)
    s.set(t.inputs[0], s.n('UVMap').outputs[0])
    col = t.outputs[0]
    if lit:
        return s.done(col, None, 0, ao=0, fade=0)
    col = s.tint(col, s.math('MULTIPLY_ADD', s.cloud(4, 4), .5, .75))
    col = s.mix(s.mul(s.step(s.cloud(6, 5, .65), .45, .75), dirt), col, L('#3a3126'))
    return s.done(col, s.bump(s.cloud(9, 3), .015, .5), gloss, t.outputs[1], ao=.05, solid=t.outputs[1], fade=.6)


# shapes ---------------------------------------------------------------------
def put(bm, mat, at=(0, 0, 0), rot=(0, 0, 0), smooth=40, bevel=0, seg=2):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .6]
        if es:
            bmesh.ops.bevel(bm, geom=es, offset=bevel, offset_type='OFFSET', segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)
    me = bpy.data.meshes.new(mat)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(mat, me)
    bpy.context.scene.collection.objects.link(o)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(smooth))
    w = o.modifiers.new('w', 'WEIGHTED_NORMAL')      # flat faces stay flat, the light runs over the bevels
    w.keep_sharp = True
    o.location, o.rotation_euler = at, rot
    me.materials.append(MATS[mat].m)
    return o


def box(mat, at, size, rot=(0, 0, 0), bevel=.004, turn=False, warp=0, cuts=0):
    """A box by its centre. Its own x is the grain; `turn`: a post, grain up."""
    bm = bmesh.new()
    sx, sy, sz = size
    if turn:
        sx, sz = sz, sx
        rot = (rot[0], rot[1] + math.pi / 2, rot[2])
    bmesh.ops.create_cube(bm, size=1)
    if cuts:
        es = [e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) > .5]
        bmesh.ops.subdivide_edges(bm, edges=es, cuts=cuts, use_grid_fill=True)
    sd = float(np.random.default_rng(abs(hash((round(at[0], 3), round(at[2], 3)))) % 99999).random() * 90)
    for v in bm.verts:
        v.co = V((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        if warp:
            v.co += V((0, noise.noise((v.co.x * 2.5 + sd, 0, 7)), noise.noise((v.co.x * 2.2 + sd, 3, 0)))) * warp
            if abs(v.co.x) > sx * .49:
                v.co.x += noise.noise((v.co.z * 30 + sd, v.co.x, 1)) * .03
    return put(bm, mat, at, rot, 40, min(bevel, min(size) * .4))


def frame(mat, x0, z0, x1, z1, w, y, d, bevel=.006, bottom=None, top=None):
    """Four bars round an opening; posts run through."""
    b, t = bottom or w, top or w
    out = [box(mat, (x, y + d / 2, (z0 + z1) / 2), (w, d, z1 - z0), bevel=bevel, turn=True) for x in (x0 + w / 2, x1 - w / 2)]
    out.append(box(mat, ((x0 + x1) / 2, y + d / 2 + .002, z0 + b / 2), (x1 - x0 - 2 * w, d, b), bevel=bevel))
    out.append(box(mat, ((x0 + x1) / 2, y + d / 2 + .002, z1 - t / 2), (x1 - x0 - 2 * w, d, t), bevel=bevel))
    return out


def poly(mat, pts, y, thick=.004, rot=(0, 0, 0), bevel=0, about=None):
    """An outline (x, z) as a thin plate, turned about its middle."""
    c = np.mean(pts, 0) if about is None else about
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new((x - c[0], 0, z - c[1])) for x, z in pts])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in r['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.y = thick
    return put(bm, mat, (c[0], y, c[1]), rot, 30, bevel)


def sheet(mat, x0, z0, x1, z1, fn, nx=60, nz=40, keep=None, smooth=70):
    """A surface over a rectangle: fn(u, v) → (x, y, z) offset, u right, v up; keep(u, v) cuts holes and ragged edges."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    g = {}
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / nz
            d = fn(u, v)
            g[i, j] = bm.verts.new((x0 + (x1 - x0) * u + d[0], d[1], z0 + (z1 - z0) * v + d[2]))
    for j in range(nz):
        for i in range(nx):
            if keep and not keep((i + .5) / nx, (j + .5) / nz):
                continue
            f = bm.faces.new((g[i, j], g[i + 1, j], g[i + 1, j + 1], g[i, j + 1]))
            for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uv].uv = (a / nx, b / nz)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    return put(bm, mat, smooth=smooth)


def rod(mat, pts, r, seg=8, soft=2):
    p = [V(q) for q in pts]
    for _ in range(soft):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q += [a.lerp(b, .25), a.lerp(b, .75)]
        p = q + [p[-1]]
    bm, rows, prev = bmesh.new(), [], None
    for i in range(len(p)):
        t = (p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]).normalized()
        u = (prev - t * prev.dot(t)) if prev else t.orthogonal()
        u.normalize()
        prev, w = u, t.cross(u)
        rows.append([bm.verts.new(p[i] + (u * math.cos(a) + w * math.sin(a)) * r) for a in np.linspace(0, 2 * math.pi, seg, False)])
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1])
    return put(bm, mat, smooth=60)


def disc(mat, at, r, d=.01, seg=16):
    return rod(mat, [at, (at[0], at[1] + d, at[2])], r, seg, 0)


# the picture ----------------------------------------------------------------
def shoot(name, w, h, pw, ph, ss=2, spp=int(os.environ.get('SPP', 24))):
    """What a w × h metre wall opening shows, pw × ph pixels: writes the colour (linear) and normal + gloss as one .npy."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('c')
    cam.type, cam.ortho_scale, cam.clip_end = 'ORTHO', max(w, h), 50
    o = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(o)
    o.location, o.rotation_euler = (w / 2, -4, h / 2), (math.pi / 2, 0, 0)
    sc.camera = o
    r = sc.render
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage = 'CYCLES', pw * ss, ph * ss, 100
    # the exact rectangle: pixels need not be square to the last half millimetre
    ax, ay = w / (pw * ss), h / (ph * ss)
    r.pixel_aspect_x, r.pixel_aspect_y = (max(1, ax / ay), max(1, ay / ax))
    cam.ortho_scale = max(w, h) if pw != ph else w
    cy = sc.cycles
    cy.device, cy.samples, cy.use_denoising, cy.max_bounces, cy.transparent_max_bounces = 'CPU', spp, False, 0, 24
    cy.use_adaptive_sampling = False
    cy.pixel_filter_type, cy.filter_width = 'BLACKMAN_HARRIS', 1.2
    r.threads_mode, r.threads = 'FIXED', int(os.environ.get('THREADS', 4))
    r.image_settings.file_format, r.image_settings.color_depth = 'OPEN_EXR', '32'
    sc.view_settings.view_transform = 'Raw'
    out = []
    for mode in ('col', 'nrm'):
        for m in MATS.values():
            m.t.links.new(m.out[mode], m.end.inputs[0])
        r.filepath = f'/tmp/kit/_{name}_{mode}.exr'
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(r.filepath)
        im.colorspace_settings.name = 'Non-Color'
        a = np.empty(pw * ph * ss * ss * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(ph * ss, pw * ss, 4)[::-1, :, :3]
        out.append(a.reshape(ph, ss, pw, ss, 3).mean((1, 3)))
        os.remove(r.filepath)
    return np.concatenate(out, -1)
