import sys,os; from togame import *
f=sys.argv[1]
C={'m1':('walkerA',1.70,WALK,(4400,1900,900),{}),'m2':('walkerB',1.80,WALK,(4400,1900,900),{}),
 'm3':('spitter',1.86,WALK+['jaw','sac'],(5200,2300,1100),{'JawDowm':{'jaw':1},'JawUp':{'head':1}}),
 'm4':('tank',1.70,WALK,(6500,3000,1500),{}),'m5':('boss',1.78,WALK,(9000,4500),{})}[f]
bpy.ops.wm.open_mainfile(filepath=S+f'/sol/{f}.blend'); arm=next(o for o in bpy.data.objects if o.type=='ARMATURE'); ms=[o for o in bpy.data.objects if o.type=='MESH']
names=[b.name.split(':')[-1] for b in arm.data.bones]; un=[n for n in names if partmap(n,C[4]) is None]; print('UNMAPPED',f,un)
ex=dict(C[4])
for n in un:   # hang unknown bones on their nearest mapped ancestor
    b=next(b for b in arm.data.bones if b.name.split(':')[-1]==n); p=b.parent
    while p and partmap(p.name.split(':')[-1],ex) is None: p=p.parent
    ex[n]=partmap(p.name.split(':')[-1],ex) if p else {'pelvis':1}
piv={}
if f=='m3':
    b=next(b for b in arm.data.bones if 'JawDowm' in b.name); H=G@(arm.matrix_world@b.head_local); print('JAW',H[:])
    zs=[(o.matrix_world@v.co).z for o in ms for v in o.data.vertices]; k=1.86/(max(zs)-min(zs)); o_=V((0,-min(zs),0)); piv={'jaw':((H+o_)*k)[:],'sac':(0,1.30,.13)}
export(f'{S}/snm/{C[0]}.snm',arm,ms,C[2],height=C[1],lods=C[3],extra=ex,pivots=piv)
