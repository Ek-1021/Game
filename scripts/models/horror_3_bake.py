# sculpt -> game mesh: decimated copy, one atlas, detail baked from the sculpt. args kind size
import sys,os,time; from sculpt import *; import hmat; from PIL import Image,ImageFilter
from paths import WORK as S; kind,SIZE=sys.argv[1],int(sys.argv[2]); T0=time.time(); bpy.ops.wm.open_mainfile(filepath=f'{S}/sol/hr_{kind}.blend'); hmat.dress(kind); O=bpy.data.objects; arm=O['Rig']; vl=bpy.context.view_layer; sc=bpy.context.scene
def only(*o): bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in o]; vl.objects.active=o[0]
TRI={'runner':{'Body':4300,'Pants':750,'Tongue':50},'exploder':{'Body':4300,'Suit':1650,'Shirt':700,'Teeth':200,'Tongue':40}}[kind]
if kind=='runner': bpy.data.objects.remove(O['Teeth'])
hi=[o for o in O if o.type=='MESH']; small=[o for o in hi if o.name.startswith(('Spike','Elbow','Blade','Claw','Toe','Tooth'))]; groups={}
if small: 
    for o in small: groups.setdefault(o['mat'],[]).append(o.name)
    for m,ns_ in groups.items():
        l=[O[n] for n in ns_]; only(*l); bpy.ops.object.join(); l[0].name='S_'+m; l[0].data.name='S_'+m
hi=[o for o in O if o.type=='MESH']; cloth=[o for o in hi if o['mat'] in('denim','suit','shirt')]; TC=tree(cloth); LO={}
for h in hi:
    only(h); bpy.ops.object.duplicate(); l=vl.objects.active; l.name='L_'+h.name; LO[h]=l; l.modifiers.clear()
    if h.name=='Body':   # nothing under the clothes
        bm=bmesh.new(); bm.from_mesh(l.data); cov=set()
        for v in bm.verts:
            q=TC.ray_cast(v.co+v.normal*-.004,v.normal,.040)
            if q[0]: cov.add(v)
        for _ in range(7): cov={v for v in cov if all(e.other_vert(v) in cov for e in v.link_edges)}
        bmesh.ops.delete(bm,geom=[f for f in bm.faces if all(v in cov for v in f.verts)],context='FACES'); bm.to_mesh(l.data); bm.free()
        g=l.vertex_groups.new(name='dens'); gi={x.index:x.name for x in l.vertex_groups}
        for v in l.data.vertices:
            w=sum(e.weight for e in v.groups if any(q in gi[e.group] for q in('Head','Hand'))); g.add([v.index],1-.75*min(1,w),'REPLACE')
    if h.name in TRI:
        n=sum(len(p.vertices)-2 for p in l.data.polygons)
        if n>TRI[h.name]:
            m=l.modifiers.new('d','DECIMATE'); m.ratio=TRI[h.name]/n; m.use_collapse_triangulate=True
            if h.name=='Body': m.vertex_group='dens'; m.vertex_group_factor=1.0
            bpy.ops.object.modifier_apply(modifier='d')
    for p in l.data.polygons: p.use_smooth=True
    print(h.name,'->',sum(len(p.vertices)-2 for p in l.data.polygons),flush=True)
lo=list(LO.values())
for l in lo:
    while l.data.uv_layers: l.data.uv_layers.remove(l.data.uv_layers[0])
    l.data.uv_layers.new(name='Atlas')
only(*lo); bpy.context.tool_settings.use_uv_select_sync=True; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=0,area_weight=.3,correct_aspect=False,scale_to_bounds=False); bpy.ops.uv.average_islands_scale()
hz=arm.data.bones['mixamorig:Head'].head_local.z
for l in lo:
    bm=bmesh.from_edit_mesh(l.data); uv=bm.loops.layers.uv['Atlas']; dl=bm.verts.layers.deform.active; hg={g.index for g in l.vertex_groups if 'Head' in g.name}
    vis=l.name[2:]
    # an island is scaled as one: by its first face
    seen=set()
    for f in bm.faces:
        if f in seen: continue
        st=[f]; isl=[]; seen.add(f)
        while st:
            a=st.pop(); isl.append(a)
            for lp in a.loops:
                for o2 in lp.edge.link_loops:
                    if o2.face not in seen and {tuple(round(q,5) for q in x[uv].uv) for x in(lp,lp.link_loop_next)}=={tuple(round(q,5) for q in x[uv].uv) for x in(o2,o2.link_loop_next)}: seen.add(o2.face); st.append(o2.face)
        z=sum(a.calc_center_median().z for a in isl)/len(isl); k=1.75 if vis=='Body' and z>hz+.01 else {'Eyes':1.6,'Tongue':.8,'Teeth':.9,'S_spike':.9,'S_tooth':1.1}.get(vis,1)
        for a in isl:
            for lp in a.loops: lp[uv].uv=lp[uv].uv*k
    bmesh.update_edit_mesh(l.data)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True,scale=True,margin_method='FRACTION',margin=.0022,shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print('uv',round(time.time()-T0),flush=True)
sc.render.engine='CYCLES'; sc.cycles.device='CPU'; sc.cycles.use_denoising=False; w=bpy.data.worlds.new('w'); sc.world=w; w.light_settings.distance=.09
LM=bpy.data.materials.new('low'); LM.use_nodes=True; ti=LM.node_tree.nodes.new('ShaderNodeTexImage'); LM.node_tree.nodes.active=ti
for l in lo: l.data.materials.clear(); l.data.materials.append(LM); l.data.uv_layers.active_index=0
def go(name,typ,out=None,spp=4,non=True,size=SIZE):
    i=bpy.data.images.new(name,size,size,alpha=False); i.colorspace_settings.name='Non-Color' if non else 'sRGB'; ti.image=i; first=True; sc.cycles.samples=spp; sc.render.bake.margin=5
    for m in{m for h in hi for m in h.data.materials}:
        t=m.node_tree; ot=next(n for n in t.nodes if n.type=='OUTPUT_MATERIAL'); p=t.nodes['Principled BSDF']
        if out:
            e=t.nodes.get('EM') or t.nodes.new('ShaderNodeEmission'); e.name='EM'
            if out=='col':
                q=p.inputs['Base Color']
                if q.links: t.links.new(q.links[0].from_socket,e.inputs[0])
                else: e.inputs[0].default_value=q.default_value
            else: t.links.new(t.nodes['GLOW'].outputs[0],e.inputs[0])
            t.links.new(e.outputs[0],ot.inputs[0])
        else: t.links.new(p.outputs[0],ot.inputs[0])
    for h,l in LO.items():
        if typ=='AO': [setattr(x,'hide_render',True) for x in hi]; only(l); bpy.ops.object.bake(type='AO',use_clear=first)
        else:
            [setattr(x,'hide_render',x is not h) for x in hi]; [setattr(x,'hide_render',x is not l) for x in lo]; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); l.select_set(True); vl.objects.active=l
            bpy.ops.object.bake(type=typ,use_clear=first,use_selected_to_active=True,cage_extrusion=.014,max_ray_distance=.040)
        first=False
    [setattr(x,'hide_render',False) for x in hi+lo]; i.filepath_raw=f'{S}/sol/h_{kind}_{name}.png'; i.file_format='PNG'; i.save(); print('bake',name,round(time.time()-T0),flush=True)
go('col','EMIT','col',5,False); go('glow','EMIT','glow',3); go('nor','NORMAL',None,5); go('ao','AO',None,20,True,SIZE//2)
A=lambda n,m='RGB':Image.open(f'{S}/sol/h_{kind}_{n}.png').convert(m); ao=np.asarray(A('ao','L').filter(ImageFilter.GaussianBlur(1)).resize((SIZE,SIZE),Image.LANCZOS)).astype(np.float32)[...,None]/255; c=np.asarray(A('col')).astype(np.float32); g=np.asarray(A('glow','L')).astype(np.float32)[...,None]/255; nb=np.asarray(A('nor').filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32)/255*2-1; wb=np.asarray(A('nor').filter(ImageFilter.GaussianBlur(4))).astype(np.float32)/255*2-1
cav=lambda q,h:(np.roll(q[...,0],-h,1)-np.roll(q[...,0],h,1))-(np.roll(q[...,1],-h,0)-np.roll(q[...,1],h,0))   # ridge > 0, valley < 0
cv=np.clip(cav(nb,2)*1.1+cav(wb,5)*1.5,-1,1)[...,None]; skin=(1-np.clip(g*4,0,1)); c=c*np.maximum(.35+.65*ao,g)*(1+skin*np.where(cv>0,cv*.55,cv*.75)); c=np.where(g>.05,c,255*np.power(np.clip(c/255,0,1),1.0)*1.12); Image.fromarray(np.clip(c,0,255).astype(np.uint8)).save(f'{S}/snm/{kind}_col.webp',quality=84,method=6)
ns=768; n=np.asarray(A('nor').resize((ns,ns),Image.LANCZOS)).copy(); n[...,2]=np.asarray(A('glow','L').resize((ns,ns),Image.LANCZOS)); Image.fromarray(n).save(f'{S}/snm/{kind}_nrm.jpg',quality=88,subsampling=0)
[bpy.data.objects.remove(h) for h in hi]; only(*lo); bpy.ops.object.join(); vl.objects.active.name='Low'; bpy.ops.wm.save_as_mainfile(filepath=f'{S}/sol/hl_{kind}.blend'); print('DONE',round(time.time()-T0))
