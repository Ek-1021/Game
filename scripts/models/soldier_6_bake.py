# stage 6: one atlas per model, bake colour / normal / AO-rough-metal -> tex pngs + atlas.blend
import bpy,bmesh,sys,time,math
import numpy as np
from paths import WORK as S; SIZE=int(sys.argv[1]); bpy.ops.wm.open_mainfile(filepath=S+'/sol/rigged.blend'); sc=bpy.context.scene; vl=bpy.context.view_layer
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.use_denoising=False
w=bpy.data.worlds.new('w'); sc.world=w; w.light_settings.distance=.10
FINE={'Brows','Hair','Lashes','Eyes'}; T0=time.time()
def only(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active=o
s=bpy.data.objects['Soldier']; only(s); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.context.tool_settings.mesh_select_mode=(False,False,True)
bm=bmesh.from_edit_mesh(s.data); fi={i for i,m in enumerate(s.data.materials) if m.name in FINE}
for f in bm.faces: f.select=f.material_index in fi
bmesh.update_edit_mesh(s.data); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT'); fine=next(o for o in vl.objects if o.name.startswith('Soldier.')); fine.name='SoldierFine'
def atlas(o,margin):
    only(o); me=o.data; src=me.uv_layers['UVMap']; at=me.uv_layers.new(name='Atlas'); n=len(me.loops); a=np.empty(n*2,np.float32); src.data.foreach_get('uv',a); at.data.foreach_set('uv',a); me.uv_layers.active=at; at.active_render=True
    keep={i for i,m in enumerate(me.materials) if m.name.startswith('w_')}
    bpy.ops.object.mode_set(mode='EDIT'); bpy.context.tool_settings.use_uv_select_sync=True; bm=bmesh.from_edit_mesh(me)
    for f in bm.faces: f.select=f.material_index not in keep
    bmesh.update_edit_mesh(me); bpy.ops.uv.smart_project(angle_limit=math.radians(62),island_margin=0.0,area_weight=.3,correct_aspect=False,scale_to_bounds=False)
    bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bm=bmesh.from_edit_mesh(me); uv=bm.loops.layers.uv['Atlas']
    for f in bm.faces:
        nm=me.materials[f.material_index].name; z=f.calc_center_median().z; k=1
        if nm=='w_Body': k=2.3 if z>1.5 else 1.4
        elif nm in('scarf','patch','tape','helmet','lens','chem','medic'): k=1.35
        if k!=1:
            for l in f.loops: l[uv].uv=l[uv].uv*k
    bmesh.update_edit_mesh(me); bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=margin,shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print('atlas',o.name,round(time.time()-T0),'s',flush=True)
def bake(o,tag,size):
    only(o); mats=[m for m in o.data.materials]; o.data.uv_layers.active=o.data.uv_layers['Atlas']
    def img(n,non=True):
        i=bpy.data.images.new(tag+n,size,size,alpha=False,float_buffer=False); i.colorspace_settings.name='Non-Color' if non else 'sRGB'; return i
    nd={}
    for m in mats:
        t=m.node_tree; x=t.nodes.new('ShaderNodeTexImage'); t.nodes.active=x; x.select=True; out=next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL'); nd[m]=(t,x,out,t.nodes['Principled BSDF'])
    def go(name,typ,wire=None,spp=4,non=True):
        i=img(name,non)
        if name=='_ao': i.scale(size//2,size//2)
        for m,(t,x,out,p) in nd.items():
            x.image=i
            if wire:
                e=t.nodes.new('ShaderNodeEmission'); src=wire(t,p); 
                if hasattr(src,'node'): t.links.new(src,e.inputs[0])
                else: e.inputs[0].default_value=src
                t.links.new(e.outputs[0],out.inputs[0])
            else: t.links.new(p.outputs[0],out.inputs[0])
        sc.cycles.samples=spp; sc.render.bake.margin=6; bpy.ops.object.bake(type=typ,use_clear=True); i.filepath_raw=f'{S}/sol/{tag}{name}.png'; i.file_format='PNG'; i.save(); print('bake',tag,name,round(time.time()-T0),'s',flush=True)
    def val(k):
        def f(t,p):
            q=p.inputs[k]
            if q.links: return q.links[0].from_socket
            v=q.default_value; return tuple(v) if hasattr(v,"__len__") else (v,v,v,1)
        return f
    go('_col','EMIT',val('Base Color'),4,False); go('_rough','EMIT',val('Roughness'),2); go('_metal','EMIT',val('Metallic'),2); go('_nor','NORMAL',None,6); go('_ao','AO',None,8)
    for m,(t,x,out,p) in nd.items(): t.links.new(p.outputs[0],out.inputs[0])
g=bpy.data.objects['Rifle']; atlas(g,.0025); atlas(s,.0011); bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/atlas.blend')
bake(g,'rifle',SIZE//2); bake(s,'soldier',SIZE); print('DONE')
