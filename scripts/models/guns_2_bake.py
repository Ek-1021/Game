# guns0.blend -> one shared atlas, baked; one static .snm per gun. args: size
import sys,os,math,time,json,struct; import bpy,bmesh,numpy as np; import gunmat; from mathutils import Vector as V,Matrix
from paths import WORK as S; SIZE=int(sys.argv[1]); T0=time.time(); bpy.ops.wm.open_mainfile(filepath=S+'/sol/guns0.blend'); sc=bpy.context.scene; vl=bpy.context.view_layer
K={'pistol':1.9,'rifle':1.35,'rifle_mag':1.2,'rifle_drum':1.0,'shotgun':1.1,'sniper':1.0,'minigun':.85,'rocket':.75,'flamethrower':1.05,'flamePack':.55,'rocketShell':.8}
ob=[o for o in bpy.data.objects if o.type=='MESH']; gunmat.apply(ob); J={}; GR={}
for o in ob: GR.setdefault(o['gun'],[]).append(o.name)
for g in K:
    l=[bpy.data.objects[n] for n in GR[g]]; bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in l]; vl.objects.active=l[0]; bpy.ops.object.join(); o=bpy.context.object; o.name=g; J[g]=o
    m=o.modifiers.new('w','WEIGHTED_NORMAL'); m.keep_sharp=True; bpy.ops.object.modifier_apply(modifier='w')
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in J.values()]; vl.objects.active=J['pistol']
for o in J.values():
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='Atlas')
bpy.context.tool_settings.use_uv_select_sync=True; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=0,area_weight=.2,correct_aspect=False,scale_to_bounds=False); bpy.ops.uv.average_islands_scale()
for g,o in J.items():
    bm=bmesh.from_edit_mesh(o.data); uv=bm.loops.layers.uv['Atlas']; vi=[i for i,m in enumerate(o.data.materials) if m and m.name in('g_void','g_glass','g_lens')]
    for f in bm.faces:
        k=K[g]*(.45 if f.material_index in vi else 1)
        for l in f.loops: l[uv].uv=l[uv].uv*k
    bmesh.update_edit_mesh(o.data)
bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=.0012,shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print('packed',round(time.time()-T0),flush=True)
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.use_denoising=False; w=bpy.data.worlds.new('w'); sc.world=w; w.light_settings.distance=.05; mats={m for o in J.values() for m in o.data.materials}; nd={}
for m in mats: t=m.node_tree; x=t.nodes.new('ShaderNodeTexImage'); t.nodes.active=x; x.select=True; nd[m]=(t,x,next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL'),t.nodes['Principled BSDF'])
# apart from each other, so no gun shades another
for i,o in enumerate(J.values()): o.location.x=i*3
def go(name,typ,key=None,spp=4,non=True,size=SIZE):
    i=bpy.data.images.new(name,size,size,alpha=False); i.colorspace_settings.name='Non-Color' if non else 'sRGB'
    for m,(t,x,out,p) in nd.items():
        x.image=i
        if key:
            e=t.nodes.new('ShaderNodeEmission'); q=p.inputs[key]
            if q.links: t.links.new(q.links[0].from_socket,e.inputs[0])
            else: v=q.default_value; e.inputs[0].default_value=tuple(v) if hasattr(v,'__len__') else (v,v,v,1)
            t.links.new(e.outputs[0],out.inputs[0])
        else: t.links.new(p.outputs[0],out.inputs[0])
    sc.cycles.samples=spp; sc.render.bake.margin=5; first=True
    for o in J.values():
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active=o; bpy.ops.object.bake(type=typ,use_clear=first); first=False
    i.filepath_raw=f'{S}/sol/guns_{name}.png'; i.file_format='PNG'; i.save(); print('bake',name,round(time.time()-T0),flush=True)
go('col','EMIT','Base Color',4,False); go('nor','NORMAL',None,5); go('rough','EMIT','Roughness',2,True,SIZE//2); go('metal','EMIT','Metallic',2,True,SIZE//2); go('ao','AO',None,12,True,SIZE//2)
for o in J.values(): o.location.x=0
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/guns1.blend'); print('DONE')
