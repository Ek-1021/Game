# pose one uploaded monster with my own ik walk and save it: args fbx out.blend phase height
import sys,os; from pose import *
f,out,ph,H=sys.argv[1],sys.argv[2],float(sys.argv[3]),float(sys.argv[4]); lean=float(sys.argv[5]) if len(sys.argv)>5 else 12
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.fbx(filepath=f); arm=next(o for o in bpy.data.objects if o.type=='ARMATURE'); arm.animation_data_clear()
for b in arm.pose.bones: b.matrix_basis=Matrix()
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active=arm; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
ms=[o for o in bpy.data.objects if o.type=='MESH']; z=max((o.matrix_world@v.co).z for o in ms for v in o.data.vertices); k=H/z; arm.data.transform(Matrix.Scale(k,4)); [o.data.transform(Matrix.Scale(k,4)) for o in ms]; bpy.context.view_layer.update()
old=Rig.__init__
r=Rig.__new__(Rig); r.a=arm; r.B={b.name.split(':')[-1]:b for b in arm.data.bones}; r.p={b.name.split(':')[-1]:b for b in arm.pose.bones}; r.rest={k:b.matrix_local.copy() for k,b in r.B.items()}; r.order=[]
def rec(b): r.order.append(b.name.split(':')[-1]); [rec(c) for c in b.children]
[rec(b) for b in arm.data.bones if not b.parent]; r.head={k:b.head_local.copy() for k,b in r.B.items()}; r.par={k:(b.parent.name.split(':')[-1] if b.parent else None) for k,b in r.B.items()}
for b in arm.pose.bones: b.rotation_mode='QUATERNION'
print(os.path.basename(f),'forward',(r.B['LeftToeBase'].tail_local-r.head['LeftFoot'])[:] if 'LeftToeBase' in r.B else '')
leg=r.head['LeftUpLeg'].z-r.head['LeftFoot'].z; s,c=cyc(ph); r.begin(); r.root=V((.03*s,0,-.07*leg)); r.rot('Hips',(0,0,1),-8*c); r.rot('Hips',(0,1,0),4*s); r.rot('Spine',(1,0,0),lean*.5); r.rot('Spine1',(1,0,0),lean*.4); r.rot('Spine2',(1,0,0),lean*.3); r.rot('Spine2',(0,0,1),10*c); r.rot('Spine1',(0,1,0),5); r.fk(); r.rot('Neck',(1,0,0),-lean*.5); r.rot('Head',(1,0,0),-lean*.3); r.rot('Head',(0,1,0),-12); r.fk()
st=.30*leg; f_={}
for sd,p0 in(('Left',0),('Right',.5)):
    u=(ph+p0)%1
    if u<.6: k=u/.6; y=-st+2*st*k; z=.05*max(0,(k-.6)/.4)**1.5; pit=-28*max(0,(k-.6)/.4)**1.5
    else: k=(u-.6)/.4; y=st-2*st*k*k*(3-2*k); z=.05*(1-k)**2+.07*math.sin(math.pi*k); pit=-28*(1-k)
    f_[sd]=((0,y,z),pit,8 if sd=='Left' else -8)
legs(r,f_)
for sd,sx in(('Left',1),('Right',-1)):
    A=r.H[sd+'Arm']; L=(r.head[sd+'ForeArm']-r.head[sd+'Arm']).length+(r.head[sd+'Hand']-r.head[sd+'ForeArm']).length; up=.05 if sd=='Left' else -.42
    r.ik(sd+'Arm',sd+'ForeArm',sd+'Hand',A+V((sx*.18,-.74,up)).normalized()*L*(.86 if sd=='Left' else .82),V((sx*.8,.2,-.6)))
    for fg in('Index','Middle','Ring','Pinky'):
        for i,gx in enumerate((18,26,20)):
            n=f'{sd}Hand{fg}{i+1}'
            if n in r.B: d=(r.B[n].tail_local-r.B[n].head_local).normalized(); r.R[n]=Quaternion(d.cross(V((0,0,-1))).normalized(),rad(gx))
r.apply(); bpy.context.view_layer.update(); bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=out)
