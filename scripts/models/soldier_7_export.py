# soldier -> game skinned model: fingers closed, one atlas (soldier on top 4/5, eyes/brows/hair/lashes below)
import sys,os; from togame import *; from pose import Rig
bpy.ops.wm.open_mainfile(filepath=S+'/sol/atlas.blend'); arm=bpy.data.objects['Rig']; s,f=(bpy.data.objects[n] for n in('Soldier','SoldierFine')); vl=bpy.context.view_layer
r=Rig(arm); r.begin()
for g,c in(('Index',(30,34,20)),('Middle',(56,64,42)),('Ring',(58,66,42)),('Pinky',(58,66,42)),('Thumb',(8,18,24))): r.curl('Right',g,c)
for g,c in(('Index',(50,58,38)),('Middle',(52,60,40)),('Ring',(54,62,40)),('Pinky',(54,62,40)),('Thumb',(6,14,20))): r.curl('Left',g,c)
r.apply(); vl.update(); dg=bpy.context.evaluated_depsgraph_get()
fr=lambda d,n:(lambda d,n:Matrix((d,n,d.cross(n))).transposed())(d.normalized(),(n-d.normalized()*n.dot(d.normalized())).normalized())
B=lambda v:G@v
Q={}
for sd,k,d,n in(('Right','R',V((.10,-.42,1)),V((1,0,-.12))),('Left','L',V((-.42,.10,1)),V((-.55,.85,-.05)))):
    a,b=getattr(r,sd+'H'); Q[k]=fr(d,n)@fr(B(a),B(b)).inverted(); print('HANDQ',k,[round(x,4) for x in Q[k].to_quaternion()])
gd=fr(V((-.10,-.42,1)),V((-1,0,-.12)))@fr(V((-.42,.10,1)),V((-.55,.85,-.05))).inverted(); q=gd.to_quaternion(); print('LEFT_GRIP_TURN xyzw',[round(x,5) for x in(q.x,q.y,q.z,q.w)])
ob=[]
for o in(s,f):
    me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); n=bpy.data.objects.new(o.name+'G',me); n.matrix_world=o.matrix_world; bpy.context.scene.collection.objects.link(n)
    for g in o.vertex_groups: n.vertex_groups.new(name=g.name)
    ob.append(n)
s2,f2=ob
def keep(o,k):
    for l in [l.name for l in o.data.uv_layers if l.name!=k]: o.data.uv_layers.remove(o.data.uv_layers[l])
keep(s2,'Atlas'); keep(f2,'UVMap')
for l in s2.data.uv_layers[0].data: l.uv=(l.uv.x,.2+.8*l.uv.y)     # v up: the soldier's atlas is the top 4/5
Qd={'Eyes':0,'Brows':.25,'Hair':.5,'Lashes':.75}; u=f2.data.uv_layers[0].data
for p in f2.data.polygons:
    q0=Qd[f2.data.materials[p.material_index].name]
    for l in p.loop_indices: c=u[l].uv; u[l].uv=(q0+.25*min(.996,max(.004,c[0]%1.00001)),.2*min(.996,max(.004,c[1]%1.00001)))
# the fine parts keep their polygons: decimate the soldier on his own
def lite(o,t):
    n=sum(len(p.vertices)-2 for p in o.data.polygons)
    if n>t: bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active=o; m=o.modifiers.new('d','DECIMATE'); m.ratio=t/n; m.use_collapse_triangulate=True; bpy.ops.object.modifier_apply(modifier='d')
    print(o.name,n,'->',sum(len(p.vertices)-2 for p in o.data.polygons))
lite(s2,int(sys.argv[1])); lite(f2,int(sys.argv[2]))
for o in(s,f): o.hide_set(True)
zs=[(o.matrix_world@v.co).z for o in(s2,f2) for v in o.data.vertices]; H=lambda n:G@(arm.matrix_world@next(b for b in arm.data.bones if b.name.endswith(':'+n)).head_local)
print('height',max(zs)-min(zs),{n:[round(x,3) for x in H(n)-V((0,min(zs),0))] for n in('Hips','Spine','Neck','LeftArm','LeftForeArm','LeftHand','LeftUpLeg','LeftLeg','LeftFoot')})
k=float(sys.argv[3])
export(S+'/snm/soldier.snm',arm,[s2,f2],SURV,scale=k,lods=(10**9,int(sys.argv[4])),fit={'upper':.28,'fore':.26,'shoulder':(.2,1.42,0),'rest':{'torso':(0,1.02,0),'head':(0,1.5,0)}} if k else None,handq=Q,pivots={'torso':(0,1.02,0),'head':(0,1.5,0)})
