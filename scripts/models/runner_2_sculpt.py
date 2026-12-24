# the Runner, sculpted: starved, ribs and spine out, one flank torn open, mouth split to the ears -> hr_runner.blend
import sys,os; from sculpt import *
from paths import WORK as S; bpy.ops.wm.open_mainfile(filepath=S+'/sol/h_runner.blend'); O=bpy.data.objects; arm=O['Rig']; b=Body(O['Body'],arm,2); J=b.J; p=b.p
def limb(sd):
    A,F,H=J[sd+'Arm'][0],J[sd+'ForeArm'][0],J[sd+'Hand'][0]; U,K,N=J[sd+'UpLeg'][0],J[sd+'Leg'][0],J[sd+'Foot'][0]
    b.thin(A,F,[sd+'Arm'],[(0,.94),(.25,.80),(.65,.72),(.92,.88),(1,.95)]); b.thin(F,H,[sd+'ForeArm'],[(0,.95),(.25,.86),(.6,.76),(1,.80)]); b.thin(U,K,[sd+'UpLeg'],[(0,.80),(.3,.68),(.65,.62),(.9,.84),(1,.90)]); b.thin(K,N,[sd+'Leg'],[(0,.90),(.25,.72),(.6,.66),(1,.82)])
limb('Left'); limb('Right'); zN,zS,zH=J['Neck'][0][2],J['Spine'][0][2],J['Hips'][0][2]; tor=b.w('Hips','Spine','Spine1','Spine2'); trunk=np.clip(b.w('Hips','Spine','Spine1','Spine2','Neck'),0,1); x,y,z=b.p.T
# waist drawn in, belly hollow under the ribs, neck thin
wz=bell(z,zS+.07,.11)*trunk; b.p[:,0]*=1-.20*wz; ax=J['Spine1'][0][1]; b.p[:,1]=ax+(b.p[:,1]-ax)*(1-.10*wz); b.p[:,1]+=.050*bell(z,zS+.06,.10)*trunk*ss(-(y-ax),0,.09)*bell(x,0,.13)
hz=bell(z,zH-.02,.10)*np.clip(b.w('Hips','LeftUpLeg','RightUpLeg'),0,1); b.p[:,0]*=1-.12*hz; b.p[:,1]=lerp(b.p[:,1],ax+(b.p[:,1]-ax)*.80,hz); nk=b.w('Neck'); ny=J['Neck'][0][1]*.5+J['Head'][0][1]*.5; b.p[:,0]*=1-.20*nk; b.p[:,1]=ny+(b.p[:,1]-ny)*(1-.18*nk); b.norm(); x,y,z=b.p.T
th=np.arctan2(x,-(y-ax-.005)); front=np.cos(th); side=np.abs(np.sin(th))
# ribs: slanting down from the back to the breastbone
zr=z+.052*front*np.where(front>0,1,.55); rib=np.cos(2*np.pi*zr/.0375); rm=ss(z,zS+.10,zS+.17)*(1-ss(z,zN-.10,zN-.035))*tor*(1-bell(x,0,.022)*(front>0))*(1-bell(x,0,.030)*(front<0)); rm=rm*np.clip(1-.55*b.w('LeftShoulder','RightShoulder','LeftArm','RightArm'),0,1)*(1-.45*(front<-.2)*ss(z,zN-.20,zN-.10)); ribh=(np.sign(rib)*np.abs(rib)**.7)*.0052*rm; b.disp(ribh)
# collar bones, shoulder blades, hips, breastbone, backbone knobs
def seg(a,c,w):
    a,c=np.array(a,float),np.array(c,float); d=c-a; t=np.clip((b.p-a)@d/(d@d),0,1); return np.exp(-(np.linalg.norm(b.p-a-np.outer(t,d),axis=1)/w)**2)
for s_,sd in((1,'Left'),(-1,'Right')):
    sh=J[sd+'Arm'][0]; k=seg((s_*.018,-.085+ax,zN-.045),(sh[0]*.86,sh[1]-.050,sh[2]+.030),.013); b.disp(k*.011-seg((s_*.03,-.085+ax,zN-.015),(sh[0]*.7,sh[1]-.045,sh[2]+.058),.018)*.010*(z>zN-.05))
    b.disp(seg((s_*.060,ax+.085,zN-.055),(s_*.085,ax+.090,zN-.200),.016)*.012*(front<.1)); b.disp(seg((s_*.095,ax-.055,zH+.045),(s_*.135,ax+.005,zH+.085),.020)*.012)
    e=J[sd+'ForeArm'][0]; kn=J[sd+'Leg'][0]; b.disp(np.exp(-(np.linalg.norm(b.p-(e+np.array([0,.020,0])),axis=1)/.026)**2)*.008); b.disp(np.exp(-(np.linalg.norm(b.p-(kn+np.array([0,-.030,0])),axis=1)/.036)**2)*.010)
b.disp(bell(x,0,.012)*(front>.3)*ss(z,zS+.15,zS+.2)*(1-ss(z,zN-.07,zN-.03))*-.004)
# sinew: long strands down the limbs and the neck
def strands(a,c,groups,amp,f=60):
    a,c=np.array(a),np.array(c); u=(c-a)/np.linalg.norm(c-a); t=(b.p-a)@u; r=b.p-a-np.outer(t,u); q=r*f/60+np.outer(t,u)*.10; return (ridge(q,34,2,3)-.35)*amp*np.clip(b.w(*groups),0,1)
b.norm(); h=0
for sd in('Left','Right'):
    A,F,H_=J[sd+'Arm'][0],J[sd+'ForeArm'][0],J[sd+'Hand'][0]; h=h+strands(A,F,[sd+'Arm'],.0050)+strands(F,H_,[sd+'ForeArm'],.0050)+strands(J[sd+'UpLeg'][0],J[sd+'Leg'][0],[sd+'UpLeg'],.0060)+strands(J[sd+'Leg'][0],J[sd+'Foot'][0],[sd+'Leg'],.0055)
    m=J[sd+'HandMiddle1'][0]; h=h+strands(H_,m,[sd+'Hand'],.0030)
h=h+strands(J['Neck'][0],J['Head'][0],['Neck'],.0065); h=h+(ridge(b.p*np.array([1,1,.35]),26,2,9)-.4)*.0030*tor; b.disp(h); b.norm()
# head: sunken sockets, no nose, cheeks torn back
ey=O['Eyes']; ec={s_:np.mean([v.co[:] for v in ey.data.vertices if v.co.x*s_>0],axis=0) for s_ in(1,-1)}; hd=np.clip(b.w('Head'),0,1); x,y,z=b.p.T; sock=0
for s_ in(1,-1): d=np.linalg.norm((b.p-ec[s_])*np.array([1,.55,1.15]),axis=1); sock=sock+np.exp(-((d-.021)/.013)**2)+(d<.021)*0; 
sock=np.clip(sock,0,1)*hd*(y<ec[1][1]+.03); b.p[:,1]+=sock*.0085
mz=np.mean([v.co.z for v in O['Teeth'].data.vertices]); T=np.array([v.co[:] for v in O['Teeth'].data.vertices]); my=T[:,1].min(); nz=(ec[1][2]*.42+(mz+.035)*.58); nose=np.exp(-((x/.022)**2+((z-nz)/.026)**2))*hd*(y<my+.02); b.p[:,1]+=nose*.019; b.p[:,2]+=nose*.004
cz=mz+.004; ch=0
for s_ in(1,-1): ch=ch+seg((s_*.030,my+.004,cz-.002),(s_*.057,my+.062,cz+.024),.0115)*hd*(x*s_>.018)
ch=np.clip(ch*1.3,0,1); b.norm(); b.disp(-ch*.011); b.norm(); b.disp(-ss(np.abs(x),.045,.065)*hd*bell(z,cz+.040,.020)*.006*(y<my+.09))
cr=hd*ss(z,ec[1][2]+.005,ec[1][2]+.075)*ss(y,ec[1][1]+.055,ec[1][1]+.17); b.p[:,1]+=cr*.040; b.p[:,2]+=cr*.006; b.p[:,0]*=1-.10*cr
# torn flank: skin gone, ribs bare
b.norm(); x,y,z=b.p.T; fc=np.array([.118,ax-.045,zS+.215]); fd=np.linalg.norm((b.p-fc)*np.array([.6,.8,1.0]),axis=1); fn=fbm(b.p,38,3,21); wound=ss(.085+.050*(fn-.5)-fd,0,.010)*tor*(x>0); back=np.linalg.norm((b.p-np.array([-.085,ax+.095,zN-.17]))*np.array([1,.7,.8]),axis=1); w2=ss(.042+.045*(fbm(b.p,45,3,5)-.5)-back,0,.008)*tor; lp=J['RightUpLeg'][0]*.45+J['RightLeg'][0]*.55; w3=ss(.036+.05*(fbm(b.p,42,3,8)-.5)-np.linalg.norm((b.p-lp-np.array([-.02,-.05,0]))*np.array([1,1,.55]),axis=1),0,.008)*np.clip(b.w('RightUpLeg','RightLeg'),0,1)*0
W=np.clip(wound+w2,0,1); b.disp(-W*.0085); bone=wound*ss(rib,.15,.6)*rm; b.disp(bone*.0075); b.norm()
b.disp((fbm(b.p,150,2,2)-.5)*.0016)
# paint masks
x,y,z=b.p.T; ha=np.clip(b.w(*[g for g in b.W if 'Hand' in g]),0,1); dark=0
for sd in('Left','Right'):
    F,H_=J[sd+'ForeArm'][0],J[sd+'Hand'][0]; t=(b.p-F)@(H_-F)/((H_-F)@(H_-F)); dark=dark+np.clip(b.w(sd+'ForeArm'),0,1)*ss(t+.35*(fbm(b.p,22,3,4)-.5),.25,1.0); K,N=J[sd+'Leg'][0],J[sd+'Foot'][0]; t=(b.p-K)@(N-K)/((N-K)@(N-K)); dark=dark+np.clip(b.w(sd+'Leg'),0,1)*ss(t+.35*(fbm(b.p,22,3,6)-.5),.35,1.05)+np.clip(b.w(sd+'Foot',sd+'ToeBase'),0,1)
dark=np.clip(dark+ha,0,1); mouthd=np.linalg.norm((b.p-np.array([0,my,mz-.012]))*np.array([.75,.7,.62]),axis=1); drip=ss(.055+.050*(fbm(b.p*np.array([1,1,.22]),48,3,12)-.5)-mouthd,0,.022)*np.clip(b.w('Head','Neck'),0,1)*(y<my+.075)
b.attr('scalp',np.clip(b.w('Head','Neck'),0,1)*np.maximum(ss(z,ec[1][2]+.012,ec[1][2]+.045),ss(y,ec[1][1]+.06,ec[1][1]+.09))); b.attr('wound',np.clip(W+ch*1.0,0,1)); b.attr('bone',bone); b.attr('dark',np.clip(dark*.9+sock*.85+nose*.35,0,1)); b.attr('blood',np.clip(drip*.9+ha*ss(fbm(b.p,30,3,15),.48,.60)*.8+ss(.050-fd+.085,0,.05)*tor*(x>0)*ss(fbm(b.p*np.array([1,1,.25]),40,3,19),.42,.58)*.85,0,1)); b.attr('cav',np.clip(.5-ribh*60,0,1)*0+np.clip(-ribh*170,0,1)); b.push(); O['Body']['mat']='hide'
# spikes down the back
TB=tree([O['Body']]); zs=np.linspace(J['Head'][0][2]-.015,zH+.02,17)
for i,zz in enumerate(zs):
    h=TB.ray_cast(V((0,.6,zz)),V((0,-1,0)))
    if not h[0]: continue
    t=i/(len(zs)-1); L=.020+.062*math.exp(-((t-.32)/.20)**2)+.012*(i%2); g='Neck' if zz>zN else 'Spine2' if zz>J['Spine2'][0][2] else 'Spine1' if zz>J['Spine1'][0][2] else 'Spine' if zz>zS else 'Hips'
    horn(f'Spike{i}',h[0]-V((0,.012,0)),V((0,1,.42)),V((0,0,-1)),L+.012,.0105+.004*math.exp(-((t-.32)/.2)**2),'spike','mixamorig:'+g,6,4,.72)
def tipof(group,d):
    m=b.W.get(group); i=np.where(m>.5)[0]; q=b.p[i]@np.array(d); k=i[np.argsort(q)[-14:]]; return b.p[k].mean(0)
for sd,s_ in(('Left',1),('Right',-1)):
    e=J[sd+'ForeArm'][0]; h=TB.ray_cast(V(e)+V((0,.3,0)),V((0,-1,0))); up=(V(J[sd+'Arm'][0])-V(e)).normalized(); horn('Elbow'+sd,h[0]-V((0,.010,0)),V((0,1,0))+up*.5,up,.060,.0125,'spike',f'mixamorig:{sd}ForeArm',6,4,.8)
    for z_ in(0,1): c=V((s_*(.075+.030*z_),0,zN-.075-.055*z_)); h=TB.ray_cast(V((c.x,.6,c.z)),V((0,-1,0))); horn(f'Blade{sd}{z_}',h[0]-V((0,.010,0)),V((s_*.35,1,.35)),V((0,0,-1)),.046-.012*z_,.0100,'spike','mixamorig:Spine2',5,3,.8)
    hn=J[sd+'Hand'][0]; ac=J[sd+'HandIndex1'][0]-J[sd+'HandPinky1'][0]; md=J[sd+'HandMiddle1'][0]-hn; pn=V(np.cross(md,ac)*(1 if s_>0 else -1)).normalized(); pn=-pn if pn.z>0 else pn
    for f in('Thumb','Index','Middle','Ring','Pinky'):
        n=max(i for i in(1,2,3,4) if f'{sd}Hand{f}{i}' in J and (b.W.get(f'{sd}Hand{f}{i}',np.zeros(1))>.5).sum()>10); g=f'{sd}Hand{f}{n}'; d=J[g][1]-J[g][0]; d=d/np.linalg.norm(d); tp=tipof(g,d); L={'Thumb':.066,'Index':.092,'Middle':.100,'Ring':.092,'Pinky':.074}[f]; horn('Claw'+sd+f,V(tp)-V(d)*.013,V(d)-pn*.15,pn,L+.010,.0098,'claw','mixamorig:'+g,6,4,.78)
    ft=np.clip(b.w(sd+'ToeBase',sd+'Foot'),0,1)>.5; q=b.p[ft]; x0,x1=q[:,0].min(),q[:,0].max(); fy=q[:,1].min(); q=q[q[:,1]<fy+.10]
    for i in range(5):
        c=x0+(x1-x0)*(i+.5)/5; r=q[np.abs(q[:,0]-c)<(x1-x0)*.11]
        if len(r)<5: continue
        k=r[r[:,1].argmin()]; horn(f'Toe{sd}{i}',V(k)+V((0,.010,.004)),V((0,-1,.12)),V((0,0,-1)),.040,.0072,'claw',f'mixamorig:{sd}ToeBase',5,3,.8)
# needle teeth along both gums
up=T[T[:,2]>mz]; lo=T[T[:,2]<=mz]
for nm,A,sg in(('U',up,-1),('L',lo,1)):
    cy=A[:,1].max(); 
    for i in range(13):
        a=(i/12-.5)*2.35; d=np.array([math.sin(a),-math.cos(a)]); r=(A[:,:2]-np.array([0,cy-.03]))@d; k=A[np.abs(np.arctan2(A[:,0],-(A[:,1]-cy+.03))-a)<.12]
        if len(k)<4: continue
        e=k[((k[:,:2]-np.array([0,cy-.03]))@d).argsort()[-20:]].mean(0); z0=(k[:,2].max() if sg<0 else k[:,2].min())*.45+k[:,2].mean()*.55; L=.019+.010*(i%3==1)+.004*((i*7)%3); horn(f'Tooth{nm}{i}',(e[0],e[1]+.001,z0),(d[0]*.10,d[1]*.10,sg),(0,1,0),L,.0036,'tooth','mixamorig:Head',4,2,.8)
O['Teeth']['mat']='gum'; O['Tongue']['mat']='gum'; O['Eyes']['mat']='eye'; O['Eyes']['c0'],O['Eyes']['c1']=[tuple(ec[q]) for q in(1,-1)]; O['Pants']['mat']='denim'
# torn denim: thinned with the thighs, hem ripped away
P=Body(O['Pants'],arm,2)
for sd in('Left','Right'): U,K=J[sd+'UpLeg'][0],J[sd+'Leg'][0]; P.thin(U,K,[sd+'UpLeg'],[(0,.86),(.3,.80),(.65,.80),(1,.92)]); P.thin(K,J[sd+'Foot'][0],[sd+'Leg'],[(0,.92),(.4,.85),(1,.9)])
hz=bell(P.p[:,2],zH-.02,.10); P.p[:,0]*=1-.09*hz; P.p[:,1]=lerp(P.p[:,1],ax+(P.p[:,1]-ax)*.86,hz); P.norm()
for _ in range(2):   # keep it outside the skin
    for i,q in enumerate(P.p):
        c,n,_i,d=TB.find_nearest(V(q)); s_=(V(q)-c).dot(n)
        if s_<.006: P.p[i]=np.array(c+n*.007)
    P.smooth(np.ones(len(P.p)),1,.3)
P.norm(); P.disp((ridge(P.p*np.array([1,1,.6]),16,3,2)-.4)*.006); P.push(); bm=bmesh.new(); bm.from_mesh(P.me); bm.verts.ensure_lookup_table(); zz=P.p[:,2]; kz=J['LeftLeg'][0][2]; cut=zz<kz+np.where(P.p[:,0]>0,-.085,.045)+.20*(fbm(P.p*np.array([1,1,.45]),20,3,31)-.5); hole=fbm(P.p,17,3,77)>.665; bmesh.ops.delete(bm,geom=[f for f in bm.faces if all(cut[v.index] or hole[v.index] for v in f.verts)],context='FACES'); bm.to_mesh(P.me); bm.free()
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/hr_runner.blend'); print('OK',len(O),{o.name:len(o.data.polygons) for o in O if o.type=='MESH' and len(o.data.polygons)>200})
