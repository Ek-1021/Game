"""Pictures of kit pieces, read back from the file: python bl_preview.py <kit.bin> <out.png> <view> names…  (view: game | near)"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector as V

from bl_mesh import LAYERS, read
from tex import OUT, WORK, lin

FLAT = dict(asphalt='3d3e41', pavement='625e57', plaza='6a675f', dirt='4d4438', grass='474a33', rubble='5b564d', concrete='77726a', brick='6a4a3e', plaster='8f887b', panels='716d66', roof='3f3f42', tiles='6e6b64',
            parquet='54402f', inner='77756a', metal='63666a', sheet='66696c', things='5a6470', leaves='5a5a38', army='5a5646', hangar='5a5646')
SIZE = dict(asphalt=8, pavement=4, plaza=4, dirt=5, grass=5, rubble=5, concrete=4, brick=4, plaster=6, panels=6, roof=6, tiles=3, parquet=3, inner=4, metal=2, sheet=2, things=12.190476, leaves=4, army=12.190476, hangar=12.190476)


def surface(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    p = t.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value = .55 if name in ('metal', 'sheet') else .85
    c = t.nodes.new('ShaderNodeVertexColor')
    c.layer_name = 'Col'
    mix = t.nodes.new('ShaderNodeVectorMath')
    mix.operation = 'MULTIPLY'
    t.links.new(c.outputs[0], mix.inputs[1])
    # as painted, or else as the game has it
    page = 'army-' + os.environ.get('SAY', 'tr') if name == 'army' else name
    files = next((q for q in ((f'{WORK}/{page}_col.png', f'{WORK}/{page}_nrm.png'), (f'{OUT}/{page}_col.webp', f'{OUT}/{page}_nrm.jpg')) if os.path.exists(q[0])), None)
    if files:
        files = dict(zip(('col', 'nrm'), files))
        uv, sc = t.nodes.new('ShaderNodeUVMap'), t.nodes.new('ShaderNodeVectorMath')
        sc.operation = 'MULTIPLY'
        sc.inputs[1].default_value = (1 / SIZE[name], -1 / SIZE[name], 1)
        t.links.new(uv.outputs[0], sc.inputs[0])
        for k in ('col', 'nrm'):
            x = t.nodes.new('ShaderNodeTexImage')
            x.image = bpy.data.images.load(files[k])
            t.links.new(sc.outputs[0], x.inputs[0])
            if k == 'col':
                t.links.new(x.outputs[0], mix.inputs[0])
                if name in ('things', 'army', 'hangar'):        # as the game does: the car's colour where the paint is
                    y, q = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeSeparateColor')
                    y.image = bpy.data.images.load(files['nrm'])
                    y.image.colorspace_settings.name = 'Non-Color'
                    t.links.new(sc.outputs[0], y.inputs[0])
                    t.links.new(y.outputs[0], q.inputs[0])
                    ramp = t.nodes.new('ShaderNodeValToRGB')
                    paint = (*(lin(os.environ.get('PAINT', '3e5465')) * 8), 1)
                    e = ramp.color_ramp.elements
                    e[0].position, e[1].position, e[0].color, e[1].color = .20, .74, (1, 1, 1, 1), (1, 1, 1, 1)
                    for at in (.32, .60):
                        e.new(at).color = paint
                    t.links.new(q.outputs[2], ramp.inputs[0])
                    dye = t.nodes.new('ShaderNodeVectorMath')
                    dye.operation = 'MULTIPLY'
                    t.links.new(x.outputs[0], dye.inputs[0])
                    t.links.new(ramp.outputs[0], dye.inputs[1])
                    t.links.new(dye.outputs[0], mix.inputs[0])
            else:
                x.image.colorspace_settings.name = 'Non-Color'
                s, a, n = t.nodes.new('ShaderNodeSeparateColor'), t.nodes.new('ShaderNodeCombineColor'), t.nodes.new('ShaderNodeNormalMap')
                inv = t.nodes.new('ShaderNodeMath')
                inv.operation, inv.inputs[0].default_value = 'SUBTRACT', 1
                t.links.new(x.outputs[0], s.inputs[0])
                t.links.new(s.outputs[0], a.inputs[0])
                t.links.new(s.outputs[1], inv.inputs[1])
                t.links.new(inv.outputs[0], a.inputs[1])
                a.inputs[2].default_value = 1
                t.links.new(a.outputs[0], n.inputs['Color'])
                t.links.new(n.outputs[0], p.inputs['Normal'])
    else:
        mix.inputs[0].default_value = tuple(lin(FLAT.get(name, '808080')))
    t.links.new(mix.outputs[0], p.inputs['Base Color'])
    # the game does not draw backs, so neither does this
    geo, two, out = t.nodes.new('ShaderNodeNewGeometry'), t.nodes.new('ShaderNodeMixShader'), t.nodes['Material Output']
    t.links.new(geo.outputs['Backfacing'], two.inputs[0])
    if name == 'leaves' and files:              # nothing is there where the page is empty
        y, q, gone, any_ = (t.nodes.new(k) for k in ('ShaderNodeTexImage', 'ShaderNodeSeparateColor', 'ShaderNodeMath', 'ShaderNodeMath'))
        y.image = bpy.data.images.load(files['nrm'])
        y.image.colorspace_settings.name = 'Non-Color'
        gone.operation, gone.inputs[1].default_value, any_.operation = 'LESS_THAN', .5, 'MAXIMUM'
        for a, b in ((sc.outputs[0], y.inputs[0]), (y.outputs[0], q.inputs[0]), (q.outputs[2], gone.inputs[0]), (gone.outputs[0], any_.inputs[0]), (geo.outputs['Backfacing'], any_.inputs[1]), (any_.outputs[0], two.inputs[0])):
            t.links.new(a, b)
    t.links.new(p.outputs[0], two.inputs[1])
    t.links.new(t.nodes.new('ShaderNodeBsdfTransparent').outputs[0], two.inputs[2])
    t.links.new(two.outputs[0], out.inputs[0])
    return m


def main():
    path, out, view, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    h, p, n, c, l, u, idx = read(path)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    mats = {i: surface(k) for i, k in enumerate(LAYERS) if k in FLAT and i in set(l.tolist())}
    order = list(mats)
    names = names or list(h['pieces'])
    wall = names[0].startswith(('balcony', 'ac_split', 'awning', 'pipe', 'canopy', 'sill'))
    ROW = float(os.environ.get('ROW', 8))
    x, low, back, box = 0, 0, 0, []
    for k in names:
        m = h['pieces'][k]
        (v0, vn), (i0, im) = m['v'], m['i']
        t = idx[i0:i0 + im].reshape(-1, 3)
        q = p[v0:v0 + vn]
        w = m['max'][0] - m['min'][0]
        if x and x + w > ROW:                 # next row: nearer on the ground, lower on a wall
            x, low, back = 0, low - 1.9, back + 1.9
        lift = low if wall else .3 - m['min'][1] if m['min'][1] < -.01 else 0
        here = (x - m['min'][0], 0 if wall else -back - m['max'][2], lift)
        me = bpy.data.meshes.new(k)
        me.from_pydata([(a, -b, z) for a, z, b in q + n[v0:v0 + vn] * .003], [], t.tolist())     # (the two sides of a cloth apart)
        for i in order:
            me.materials.append(mats[i])
        me.polygons.foreach_set('material_index', [order.index(int(l[v0 + a[0]])) for a in t])
        me.polygons.foreach_set('use_smooth', [True] * len(t))
        uv = me.uv_layers.new(name='UVMap')
        uv.data.foreach_set('uv', u[v0:v0 + vn][t.ravel()].ravel())
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        col.data.foreach_set('color', np.c_[c[v0:v0 + vn][t.ravel()], np.ones(im)].ravel())
        me.normals_split_custom_set([(a, -b, z) for a, z, b in n[v0:v0 + vn][t.ravel()]])
        o = bpy.data.objects.new(k, me)
        o.location = here
        box += [V((here[0] + a, here[1] - b, here[2] + z)) for a in (m['min'][0], m['max'][0]) for b in (m['min'][2], m['max'][2]) for z in (m['min'][1], m['max'][1])]
        sc.collection.objects.link(o)
        x += w + .35
    g = bpy.data.materials.new('g')
    g.use_nodes = True
    g.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.10, .098, .092, 1)
    g.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
    f = low - 1 if wall else 0
    planes = [[(-40, -40, f), (40, -40, f), (40, 40, f), (-40, 40, f)]]
    if wall:
        planes.append([(-40, .001, -9), (40, .001, -9), (40, .001, 30), (-40, .001, 30)])
    for q in planes:
        me = bpy.data.meshes.new('g')
        me.from_pydata(q, [], [(0, 1, 2, 3)])
        me.materials.append(g)
        sc.collection.objects.link(bpy.data.objects.new('g', me))
    for e, a, k, size in ((3.2, (.85, .25, -.55), (1, .96, .9), 2), ):
        s = bpy.data.lights.new('s', 'SUN')
        s.energy, s.color, s.angle = e, k, .05
        o = bpy.data.objects.new('s', s)
        o.rotation_euler = (math.radians(42), 0, math.radians(-38))
        sc.collection.objects.link(o)
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.42, .5, .62, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .75
    down = math.radians(58 if view == 'game' else 30)
    cam = bpy.data.cameras.new('c')
    o = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(o)
    turn = float(os.environ.get('TURN', 0 if view == 'game' else .35))
    d = V((-math.sin(turn) * math.cos(down), -math.cos(turn) * math.cos(down), math.sin(down)))
    R = d.to_track_quat('Z', 'Y').to_matrix()
    q = np.array([R.transposed() @ v for v in box])
    lo, up = q.min(0), q.max(0)
    width, tall = (up - lo)[:2] + .3
    o.location = R @ V((*(lo + up)[:2] / 2, 30))
    o.rotation_euler = R.to_euler()
    cam.type, cam.ortho_scale = 'ORTHO', max(width, tall)
    sc.camera = o
    r = sc.render
    r.engine = 'CYCLES'
    r.resolution_x = int(os.environ.get('W', 1500))
    r.resolution_y = int(r.resolution_x * tall / width)
    sc.cycles.samples = int(os.environ.get('RAYS', 24))
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = 3, 32
    sc.view_settings.view_transform = 'Standard'
    r.filepath = out
    bpy.ops.render.render(write_still=True)


main()
