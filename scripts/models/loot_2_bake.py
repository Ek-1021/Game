"""loot0.blend -> one atlas shared by the crate and everything in it, baked -> sol/loot1.blend, sol/loot_*.png. args: size"""
import math
import sys
import time
import bpy
import bmesh
import lootmat
from paths import WORK as S

SIZE = int(sys.argv[1])
T0 = time.time()
bpy.ops.wm.open_mainfile(filepath=S + '/sol/loot0.blend')
sc, vl = bpy.context.scene, bpy.context.view_layer
# How much of the atlas a square metre gets. The crate is large and seen whole; the loot is drawn larger than life.
K = {'crate': .80, 'crateLid': .95, 'heal': 1.15, 'damage': 1.10, 'attackSpeed': 1.30, 'xpGain': 1.20, 'magnet': 1.15, 'freeze': 1.15, 'levelUp': 1.05}
HIDDEN = {'g_void': .2, 'g_gasket': .6}   # hardly ever seen
objs = [o for o in bpy.data.objects if o.type == 'MESH']
lootmat.apply(objs)
groups, J = {}, {}
for o in objs:
    groups.setdefault(o['gun'], []).append(o.name)


def pick(l):
    bpy.ops.object.select_all(action='DESELECT')
    for o in l:
        o.select_set(True)
    vl.objects.active = l[0]


for g in K:
    pick([bpy.data.objects[n] for n in groups[g]])
    bpy.ops.object.join()
    o = J[g] = bpy.context.object
    o.name = g
    m = o.modifiers.new('w', 'WEIGHTED_NORMAL')
    m.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier='w')
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='Atlas')

pick(list(J.values()))
bpy.context.tool_settings.use_uv_select_sync = True
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=.2, correct_aspect=False, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale()
for g, o in J.items():
    bm = bmesh.from_edit_mesh(o.data)
    uv = bm.loops.layers.uv['Atlas']
    small = {i: HIDDEN[m.name] for i, m in enumerate(o.data.materials) if m and m.name in HIDDEN}
    for f in bm.faces:
        k = K[g] * small.get(f.material_index, 1)
        for l in f.loops:
            l[uv].uv = l[uv].uv * k
    bmesh.update_edit_mesh(o.data)
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0028, shape_method='CONCAVE')
bpy.ops.object.mode_set(mode='OBJECT')
print('packed', round(time.time() - T0), flush=True)

sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.use_denoising = False
w = bpy.data.worlds.new('w')
sc.world = w
w.light_settings.distance = .10
nodes = {}
for m in {m for o in J.values() for m in o.data.materials}:
    t = m.node_tree
    x = t.nodes.new('ShaderNodeTexImage')
    t.nodes.active = x
    x.select = True
    nodes[m] = (t, x, next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'), t.nodes['Principled BSDF'])


def bake(name, typ, key=None, spp=4, data=True, size=SIZE):
    """Bakes one map: `key` names the material input it is read from; 'mask' is white wherever an item has its surface."""
    i = bpy.data.images.new(name, size, size, alpha=False)
    i.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    for t, x, out, p in nodes.values():
        x.image = i
        if key:
            e = t.nodes.new('ShaderNodeEmission')
            q = p.inputs.get(key)
            if not q:
                pass
            elif q.links:
                t.links.new(q.links[0].from_socket, e.inputs[0])
            else:
                v = q.default_value
                e.inputs[0].default_value = tuple(v) if hasattr(v, '__len__') else (v, v, v, 1)
            t.links.new(e.outputs[0], out.inputs[0])
        else:
            t.links.new(p.outputs[0], out.inputs[0])
    sc.cycles.samples = spp
    # No margin: each item's would be painted over its neighbours. The export grows the borders, by the mask.
    sc.render.bake.margin = 0
    for n, o in enumerate(J.values()):
        # Each by itself, so that none shades another; the crate with its other half and its lid on.
        for q in J.values():
            q.hide_render = q is not o and not (typ == 'AO' and {q.name, o.name} == {'crate', 'crateLid'})
        half.hide_render = not (typ == 'AO' and o.name in ('crate', 'crateLid'))
        pick([o])
        bpy.ops.object.bake(type=typ, use_clear=n == 0)
    i.filepath_raw = f'{S}/sol/loot_{name}.png'
    i.file_format = 'PNG'
    i.save()
    print('bake', name, round(time.time() - T0), flush=True)


half = J['crate'].copy()   # the crate's other half, only there to shade this one
half.rotation_euler.z = math.pi
sc.collection.objects.link(half)
bake('col', 'EMIT', 'Base Color', 6, False)
bake('nor', 'NORMAL', None, 6)
bake('rough', 'EMIT', 'Roughness', 2, True, SIZE // 2)
bake('metal', 'EMIT', 'Metallic', 2, True, SIZE // 2)
bake('ao', 'AO', None, 16, True, SIZE // 2)
bake('mask', 'EMIT', 'mask', 1)
bake('mask2', 'EMIT', 'mask', 1, True, SIZE // 2)
bpy.data.objects.remove(half)
bpy.ops.wm.save_as_mainfile(filepath=S + '/sol/loot1.blend')
print('DONE')
