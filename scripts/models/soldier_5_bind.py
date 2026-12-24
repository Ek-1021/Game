# stage 5: apply everything, bind to the skeleton, one character mesh + one gun -> rigged.blend
import bpy
from mathutils import Matrix
from paths import WORK as S; bpy.ops.wm.open_mainfile(filepath=S+'/sol/mat.blend')
arm=bpy.data.objects['Rig']; dg=bpy.context.evaluated_depsgraph_get(); sc=bpy.context.scene; P='mixamorig:'
def baked(o):
    e=o.evaluated_get(dg); me=bpy.data.meshes.new_from_object(e,preserve_all_data_layers=True,depsgraph=dg); me.transform(o.matrix_world); n=bpy.data.objects.new(o.name+'_f',me); sc.collection.objects.link(n)
    if not n.vertex_groups:
        for g in o.vertex_groups: n.vertex_groups.new(name=g.name)
    return n
char=[];gun=[]
for o in list(bpy.data.objects):
    if o.type!='MESH': continue
    n=baked(o); bones={b.name for b in arm.data.bones}
    if 'mat' in o:
        if 'gun' in o: n.vertex_groups.clear(); gun.append(n); continue
        n.vertex_groups.clear(); b=o['bone']; w={b:1.0}
        if b=='Neck': w={'Neck':.55,'Spine2':.45}
        for k,x in w.items(): n.vertex_groups.new(name=P+k).add(range(len(n.data.vertices)),x,'REPLACE')
    else:
        for g in list(n.vertex_groups):
            if g.name not in bones: n.vertex_groups.remove(g)
    char.append(n)
for o in list(bpy.data.objects):
    if o.type=='MESH' and o not in char and o not in gun: bpy.data.objects.remove(o)
def join(l,name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in l:
        o.select_set(True)
        if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    bpy.context.view_layer.objects.active=l[0]; bpy.ops.object.join(); o=bpy.context.object; o.name=name; return o
c=join(char,'Soldier'); g=join(gun,'Rifle'); c.parent=arm; m=c.modifiers.new('Armature','ARMATURE'); m.object=arm
# drop every face nobody can see: 32 rays per face, all blocked close by, and so are all its neighbours
import bmesh,math; from mathutils import Vector; from mathutils.bvhtree import BVHTree
bm=bmesh.new(); bm.from_mesh(c.data); bm.faces.ensure_lookup_table(); T=BVHTree.FromBMesh(bm); ga=math.pi*(3-5**.5); D=[]
for i in range(48): z=1-2*(i+.5)/48; q=(1-z*z)**.5; D.append(Vector((q*math.cos(i*ga),q*math.sin(i*ga),z)))
hid=set(); body=next(i for i,m in enumerate(c.data.materials) if m.name=='w_Body')
for f in bm.faces:
    o=f.calc_center_median(); n=f.normal; seen=False
    for d in D:
        if d.dot(n)>.12 and T.ray_cast(o+n*.0006,d,1.2)[0] is None: seen=True; break
    if not seen: hid.add(f)
kill=[f for f in hid if all(g in hid for v in f.verts for g in v.link_faces)]; print('hidden',len(hid),'removed',len(kill),'of',len(bm.faces)); bmesh.ops.delete(bm,geom=kill,context='FACES'); bm.to_mesh(c.data); bm.free()
# hold the soles on the ground
z=min(v.co.z for v in c.data.vertices); print('lowest',z); d=Matrix.Translation((0,0,-z)); c.data.transform(d); arm.data.transform(d)
print('soldier tris',sum(len(p.vertices)-2 for p in c.data.polygons),'rifle',sum(len(p.vertices)-2 for p in g.data.polygons),[m.name for m in c.data.materials])
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/rigged.blend')
