# the Exploder, sculpted: bloated to bursting, boils glowing with the gas inside, overalls split open -> hr_exploder.blend
import sys,os; from sculpt import *
from paths import WORK as S; bpy.ops.wm.open_mainfile(filepath=S+'/sol/h_exploder.blend'); O=bpy.data.objects; arm=O['Rig']; b=Body(O['Body'],arm,2); J=b.J; suit=Body(O['Suit'],arm,1); shirt=Body(O['Shirt'],arm,1); rng=np.random.RandomState(11)
zS,zN,zH=J['Spine'][0][2],J['Neck'][0][2],J['Hips'][0][2]; ax=J['Spine1'][0][1]; BC=np.array([0,ax-.075,zS+.055])
def swell(B):   # the gas: everything round the middle pushed out from the belly's centre
    d=(B.p-BC)*np.array([1,1,.92]); r=np.linalg.norm(d,axis=1); m=np.clip(B.w('Hips','Spine','Spine1','Spine2','LeftUpLeg','RightUpLeg'),0,1); fr=ss(-(B.p[:,1]-ax),-.13,.10); k=bell(B.p[:,2],BC[2],.20)*m; u=d/np.maximum(r,1e-4)[:,None]; B.p=B.p+u*(k*(.030+.075*fr))[:,None]; hp=bell(B.p[:,2],zN-.02,.09)*np.clip(B.w('Spine2','Neck','LeftShoulder','RightShoulder'),0,1)*(B.p[:,1]>ax); B.p[:,1]+=hp*.035; B.p[:,2]+=hp*.020
for B in(b,suit,shirt): swell(B)
for sd in('Left','Right'):   # arms and shins too thin for the rest of it
    A,F,H=J[sd+'Arm'][0],J[sd+'ForeArm'][0],J[sd+'Hand'][0]; b.thin(A,F,[sd+'Arm'],[(0,1),(.4,.90),(1,.86)]); b.thin(F,H,[sd+'ForeArm'],[(0,.86),(.5,.80),(1,.92)])
b.norm(); T0=tree([O['Body']])
def hit(o,d,far=.37): h=T0.ray_cast(V(o)+V(d).normalized()*far,-V(d).normalized()); return (np.array(h[0]),np.array(h[1])) if h[0] else None
B_=[]   # boils: centre, radius
def boil(o,d,r,top=9):
    h=hit(o,d)
    if h and h[0][2]>top: return
    if h and all(np.linalg.norm(h[0]-q[0])>(r+q[1])*.80 for q in B_): B_.append((h[0],r,h[1]))
bz=BC[2]
for o,d,r in(((0,0,bz),(.42,-1,.10),.082),((0,0,bz),(-.62,-1,-.18),.070),((0,0,bz),(-.12,-1,.62),.056),((0,0,bz),(-.95,-.55,.42),.060),((0,0,bz),(1,-.35,-.05),.064),((0,0,bz),(.12,-1,-.52),.050),((0,ax,zN-.16),(-.42,-1,.1),.046),((0,ax,zN-.10),(.5,-1,.25),.036),((0,ax,zN-.14),(.30,1,.25),.075),((0,ax,zN-.20),(-.55,1,.12),.062),((0,ax,bz+.03),(.35,1,0),.050),((0,ax,bz+.02),(-.7,1,-.1),.040),((0,ax,zN-.05),(-.75,.5,.7),.040),((0,J['Neck'][0][1],zN+.045),(1,-.35,.0),.020),(tuple(J['LeftArm'][0]*.45+J['LeftForeArm'][0]*.55),(.6,-.6,.8),.026),(tuple(J['RightForeArm'][0]*.6+J['RightHand'][0]*.4),(-.4,-.8,.6),.021)): boil(o,d,r)
while len(B_)<46:
    d=rng.normal(size=3); d[1]-=.35; o=(0,ax if d[1]>0 else 0,rng.uniform(bz-.13,zN-.05)); boil(o,d,float(rng.uniform(.012,.030)),zN-.03)
bo=np.zeros(len(b.p)); crack=np.zeros(len(b.p)); rim=np.zeros(len(b.p)); h=np.zeros(len(b.p)); wob=fbm(b.p,30,3,3)-.5
for c,r,n in B_:
    d=np.linalg.norm(b.p-c,axis=1)*(1+.35*wob); q=d/r; dome=np.sqrt(np.clip(1-q*q,0,1)); h=np.maximum(h,dome*r*.62); rim=np.maximum(rim,bell(q,1.12,.16)*min(r*.12,.006)); bo=np.maximum(bo,np.clip(1.05*(1-q**2.4),0,1))
    crack=np.maximum(crack,ss(1.9-q,0,.9)*(q>.95)*(r>.028))
h=h+rim; b.disp(h); b.norm()
belly=np.exp(-(np.linalg.norm((b.p-BC-np.array([0,-.10,0]))*np.array([1,1,.95]),axis=1)/.20)**4); str_=(ridge(np.stack([np.arctan2(b.p[:,0],-(b.p[:,1]-ax))*.20,b.p[:,2]*.30,b.p[:,1]*0],1),40,3,6)); b.disp(np.clip(str_-.62,0,1)*-.010*ss(np.linalg.norm(b.p-BC,axis=1),.1,.16)*np.clip(b.w('Hips','Spine','Spine1','Spine2'),0,1)*(1-ss(bo,0,.2))); b.disp((fbm(b.p,130,2,2)-.5)*.0020)
folds=np.clip(b.w('Neck'),0,1); b.disp(np.cos(2*np.pi*b.p[:,2]/.030)*.0035*folds*(1-ss(bo,0,.2))); b.norm(); x,y,z=b.p.T
vn=np.abs(fbm(b.p,26,3,40)*2-1); crk=crack*(1-ss(vn,.02,.085)); mz=np.mean([v.co.z for v in O['Teeth'].data.vertices]); my=min(v.co.y for v in O['Teeth'].data.vertices); dr=np.linalg.norm((b.p-np.array([0,my,mz-.02]))*np.array([.9,.7,.5]),axis=1)
ha=np.clip(b.w(*[g for g in b.W if 'Hand' in g],'LeftFoot','RightFoot','LeftToeBase','RightToeBase'),0,1); ec={s_:np.mean([v.co[:] for v in O['Eyes'].data.vertices if v.co.x*s_>0],axis=0) for s_ in(1,-1)}; sock=sum(np.exp(-((np.linalg.norm(b.p-ec[s_],axis=1)-.020)/.012)**2) for s_ in(1,-1))
red=ss(crack,0,1)*.35+np.clip(str_-.55,0,1)*1.1*belly
b.attr('boil',bo); b.attr('crack',np.clip(crk,0,1)); b.attr('wound',np.clip(red,0,.75)); b.attr('bone',0*bo); b.attr('cav',np.clip(rim*0+folds*(np.cos(2*np.pi*z/.030)<-.3)*.8,0,1)); b.attr('dark',np.clip(ha*.8+sock*.8,0,1)); b.attr('blood',np.clip(ss(.050+.05*(fbm(b.p*np.array([1,1,.2]),46,3,12)-.5)-dr,0,.02)*np.clip(b.w('Head','Neck'),0,1),0,1)); b.push()
g=O['Body'].vertex_groups.new(name='Belly'); 
for i in np.where(belly>.02)[0]: g.add([int(i)],float(belly[i]),'REPLACE')
O['Body']['mat']='hide'; TB=tree([O['Body']])
# clothes: kept off the skin, then ripped where the belly and the boils came through
for B,key in((shirt,.006),(suit,.012)):
    for _ in range(3):
        for i,q in enumerate(B.p):
            c,n,_i,d=TB.find_nearest(V(q)); s_=(V(q)-c).dot(n)
            if s_<key: B.p[i]=np.array(c+n*(key+.002))
        B.smooth(np.ones(len(B.p)),1,.25)
    B.norm(); B.disp((ridge(B.p*np.array([1,1,.6]),14,3,2)-.4)*.008); x,y,z=B.p.T; f=fbm(B.p,22,3,31)-.5; f2=fbm(B.p,48,2,9)-.5
    e=np.sqrt((x/.235)**2+((z-(BC[2]+.035))/.215)**2)+f*.55+f2*.25; cut=(e<1)&(y<ax-.01); e2=np.sqrt(((x-.05)/.15)**2+((z-(zN-.15))/.13)**2)+f*.7+f2*.3; cut|=(e2<1)&(y>ax+.02)
    for c,r,n in B_: 
        if r>.028: cut|=np.linalg.norm(B.p-c,axis=1)<r*1.12+f*.05
    hem=J['LeftLeg'][0][2]*.52+J['LeftFoot'][0][2]*.48
    if B is suit: cut|=z<hem+np.where(x>0,.0,-.06)+.10*f+.06*f2
    else: cut|=(np.abs(x)>np.abs(J['LeftArm'][0][0])+.09+.14*f)
    cut|=fbm(B.p,15,3,70)>.70; B.push(); bm=bmesh.new(); bm.from_mesh(B.me); bmesh.ops.delete(bm,geom=[q for q in bm.faces if sum(cut[v.index] for v in q.verts)>=3],context='FACES'); bm.to_mesh(B.me); bm.free()
    gb=B.o.vertex_groups.new(name='Belly'); bl=np.array([v.co[:] for v in B.me.vertices]); w=np.exp(-(np.linalg.norm((bl-BC-np.array([0,-.10,0]))*np.array([1,1,.95]),axis=1)/.20)**4)
    for i in np.where(w>.02)[0]: gb.add([int(i)],float(w[i]),'REPLACE')
O['Suit']['mat']='suit'; O['Shirt']['mat']='shirt'; O['Teeth']['mat']='tooth'; O['Tongue']['mat']='gum'; O['Eyes']['mat']='eye'; O['Eyes']['c0'],O['Eyes']['c1']=[tuple(ec[q]) for q in(1,-1)]
a=O['Teeth'].data.attributes.new('tip','FLOAT','POINT'); a.data.foreach_set('value',[.55]*len(O['Teeth'].data.vertices)); bpy.context.scene['belly']=[float(q) for q in BC]
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/hr_exploder.blend'); print('OK',len(B_),{o.name:len(o.data.polygons) for o in O if o.type=='MESH' and len(o.data.polygons)>200})
