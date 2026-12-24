# stage 2: every piece of kit, fitted to the body by ray casting -> gear.blend
import sys,os; from kit import *
from paths import WORK as S; bpy.ops.wm.open_mainfile(filepath=S+'/sol/body.blend'); random.seed(7)
bo=bpy.data.objects['Boots']; su=bpy.data.objects['Suit']  # trouser hem worn over the boot shaft
for v in su.data.vertices:
    p=su.matrix_world@v.co
    if p.z<.27:
        k=min(1,(.27-p.z)/.09); c=V((math.copysign(.186,p.x),-.012,p.z)); d=p-c; d.z=0; v.co=su.matrix_world.inverted()@(p+d.normalized()*.013*k)
su.data.update(); bpy.context.view_layer.update(); T=tree(['Body','Suit']); TL,TR=tree(['Suit'],1),tree(['Suit'],-1); TH=tree(['Body']); 
rad=math.radians; X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1))
SP,HP,HD='Spine2','Hips','Head'
def yat(T,x,z,front=True):
    d=V((0,-1 if front else 1,0)); h=T.ray_cast(V((x,0,z))+d*.6,-d); return h[0].y
# ── plate carrier ─────────────────────────────────────────
def plate(name,front):
    s=-1 if front else 1; z0,z1=1.105,(1.468 if front else 1.485); n,m=15,17; O=[];D=[]
    for j in range(m):
        z=z0+(z1-z0)*j/(m-1); w=spline([(0,.138),(.08,.150),(.62,.146),(.84,.112),(1,.088)],j/(m-1)); O.append([V((w*(2*i/(n-1)-1),0,z)) for i in range(n)]); D.append([V((0,s,0))]*n)
    p=drape(T,O,D,.010,14); o=grid(name,p,'carrier',SP,flip=front); solid(o,.030); bev(o,.009,2,.7); return p
pf=plate('PlateFront',True); pb=plate('PlateBack',False)
def fy(x,z): # front face of the front plate
    j=min(range(len(pf)),key=lambda j:abs(pf[j][0].z-z)); i=min(range(len(pf[j])),key=lambda i:abs(pf[j][i].x-x)); return pf[j][i].y-.030
def by(x,z):
    j=min(range(len(pb)),key=lambda j:abs(pb[j][0].z-z)); i=min(range(len(pb[j])),key=lambda i:abs(pb[j][i].x-x)); return pb[j][i].y+.030
C=V((0,-.02,0))
for sx in(1,-1):  # cummerbund, two layers
    O=[];D=[]
    for j in range(7):
        z=1.125+.15*j/6; O.append([C+Z*z]*15); D.append([V((sx*math.cos(a),math.sin(a),0)) for a in [rad(-50+105*i/14) for i in range(15)]])
    o=grid('Cummer',drape(T,O,D,.010,6,far=.255),'carrier','Spine1',flip=sx>0); solid(o,.012); bev(o,.004,2,.7)
    O=[];D=[]  # shoulder strap with pad
    for j in range(19):
        a=rad(-62+128*j/18); O.append([V((sx*(.092+.004*math.cos(a)+dx),-.012,1.42)) for dx in(-.030,-.015,0,.015,.030)]); D.append([V((0,math.sin(a),math.cos(a)))]*5)
    p=drape(T,O,D,.006,3,far=.175); o=grid('ShoulderStrap',p,'carrier',SP,flip=sx<0); solid(o,.018); bev(o,.005,2,.7)
    q=[[c+(c-r[2])*(-.35) for c in r] for r in p[3:-4]]; o=grid('ShoulderWeb',[[c+Z*.020 for c in r] for r in q],'webbing',SP,flip=sx<0); solid(o,.003)
    M=frame(V((sx*.092,fy(sx*.085,1.45)+.002,1.448)),(0,-1,.25)); box('QRBuckle',(.046,.012,.034),M,'polymer',SP,.003); box('QRSlot',(.026,.014,.007),M@Matrix.Translation((0,.001,.004)),'black',SP,.001,1)
# admin panel, name tape, patch, chem light, tourniquet
box('Admin',(.165,.020,.082),frame(V((0,fy(0,1.40)-.006,1.398)),(0,-1,.10)),'pouch',SP,.006,2,.03,3,0,.0015)
box('Tape',(.115,.003,.024),frame(V((0,fy(0,1.40)-.0185,1.415)),(0,-1,.10)),'tape',SP,.001,1)
box('Patch',(.052,.004,.052),frame(V((-.043,fy(0,1.40)-.018,1.376)),(0,-1,.10)),'patch',SP,.004)
lathe('Chem',[(0,-.045),(.005,-.044),(.0055,.03),(.004,.036),(.004,.045),(0,.046)],Matrix.Translation((.060,fy(.06,1.38)-.022,1.372))@Matrix.Rotation(rad(90),4,'X')@Matrix.Rotation(rad(8),4,'Y'),'chem',SP,10)
# three magazine pouches with magazines
for i,x in enumerate((-.082,0,.082)):
    y=fy(x,1.18); f=(x*1.6,-1,.03); M=frame(V((x,y-.016,1.166)),f); box('MagPouch',(.076,.036,.122),M,'pouch',SP,.006,2,.03,3,0,.0016)
    box('MagWeb',(.079,.040,.022),M@Matrix.Translation((0,0,.012)),'webbing',SP,.003); 
    if i!=1 or True:
        box('Mag',(.064,.021,.090),M@Matrix.Translation((0,-.001,.070))@Matrix.Rotation(rad(3),4,'X'),'polymer',SP,.004); box('MagBase',(.068,.026,.014),M@Matrix.Translation((0,-.002,.118))@Matrix.Rotation(rad(3),4,'X'),'polymer',SP,.004)
        for k in range(3): box('MagRib',(.058,.0235,.004),M@Matrix.Translation((0,-.001,.078+k*.012)),'polymer',SP,.0015,1)
        ribbon('MagBungee',[M@V((0,.021,.02)),M@V((0,.026,.09)),M@V((0,.024,.128)),M@V((0,.004,.129)),M@V((0,-.014,.120))],[M.to_3x3()@V(q) for q in((0,1,0),(0,1,.1),(0,.7,.7),(0,0,1),(0,-.5,1))],.013,.003,'webbing',SP); box('BungeeTab',(.017,.006,.026),M@Matrix.Translation((0,.024,.100)),'accent',SP,.002)
# side: radio with antenna (left), first aid (right), utility
def side(ang,z,r=.262): d=V((math.cos(ang),math.sin(ang),0)); h=T.ray_cast(C+Z*z+d*r,-d); return h[0]+d*.026,d
p,d=side(rad(-12),1.20); M=frame(p+d*.018,d); box('RadioPouch',(.066,.044,.125),M,'pouch',SP,.007,2,.03,3,0,.0015); box('Radio',(.056,.034,.070),M@Matrix.Translation((0,0,.085)),'polymer',SP,.004)
lathe('RadioKnob',[(0,0),(.008,0),(.0085,.012),(.0065,.014),(0,.014)],M@Matrix.Translation((.014,.006,.120))@Matrix.Rotation(rad(90),4,'X'),'black',SP,12)
A=M@V((-.016,-.004,.12)); tube('Antenna',[A,A+V((.0,.01,.09)),A+V((.004,.03,.19)),A+V((.012,.07,.29))],lambda t:.0055*(1-t*.55),'rubber',SP,8)
tube('PTTCable',[A+V((-.012,-.004,-.004)),A+V((-.03,-.035,.05)),V((.125,fy(.12,1.36)+.004,1.36)),V((.120,fy(.12,1.44)-.004,1.455)),V((.105,-.085,1.545)),V((.098,-.060,1.61)),V((.090,-.045,1.65))],.0028,'rubber',SP,6)
box('PTT',(.030,.017,.046),frame(V((.108,fy(.10,1.44)-.008,1.43)),(.35,-1,.1)),'polymer',SP,.004); lathe('PTTBtn',[(0,-.004),(.009,-.004),(.0095,.002),(0,.003)],frame(V((.111,fy(.10,1.44)-.018,1.434)),(.35,-1,.1)),'black',SP,12)
p,d=side(math.pi-rad(-10),1.19); M=frame(p+d*.022,d); box('Medic',(.105,.050,.125),M,'pouch','Spine1',.010,2,.05,4,0,.002); box('MedFlap',(.109,.056,.045),M@Matrix.Translation((0,.001,.045)),'pouch','Spine1',.008,2,.03,3); box('MedPatch',(.036,.003,.036),M@Matrix.Translation((0,.031,.040)),'medic','Spine1',.002)
# ── backpack ─────────────────────────────────────────────
b0=by(0,1.3)-.028; K=lambda x,y,z:V((x,b0+y,z))
box('Pack',(.285,.135,.390),frame(K(0,.066,1.290),(0,1,0)),'pack',SP,.022,3,.07,7,.10,.0045)
box('PackPocket',(.215,.060,.190),frame(K(0,.152,1.205),(0,1,.06)),'pack',SP,.014,3,.08,6,.06,.004); box('PackPocket2',(.200,.040,.110),frame(K(0,.138,1.370),(0,1,.14)),'pack',SP,.012,3,.08,5,.08,.003)
box('PackLid',(.275,.150,.050),frame(K(0,.072,1.487),(0,1,.1)),'pack',SP,.016,3,.10,5,.05,.003)
for z,yy in((1.335,.186),(1.20,.212)):
    for sx in(1,-1): ribbon('PackStrap',[K(sx*.135,.005,z),K(sx*.156,.06,z),K(sx*.146,.125,z-.004),K(sx*.105,yy-.018,z-.008),K(sx*.03,yy-.002,z-.010)],[(sx,0,0),(sx,0,0),(sx,.5,0),(sx*.3,1,0),(0,1,0)],.022,.003,'webbing',SP); box('StrapBuckle',(.030,.010,.027),frame(K(sx*.108,yy-.012,z-.008),(sx*.42,1,0)),'polymer',SP,.003)
for sx in(1,-1): ribbon('LidStrap',[K(sx*.075,.02,1.515),K(sx*.075,.09,1.520),K(sx*.076,.148,1.492),K(sx*.077,.166,1.43),K(sx*.078,.168,1.36)],[(0,0,1),(0,.1,1),(0,.8,.7),(0,1,.1),(0,1,0)],.020,.003,'webbing',SP); box('LidBuckle',(.027,.010,.024),frame(K(sx*.077,.171,1.405),(0,1,0)),'polymer',SP,.003)
def roll(name,c,L,r,mat): # rolled mat / poncho along x
    seg=22; prof=[(0,-L/2),(r*.35,-L/2-.002),(r*.4,-L/2+.004),(r*.72,-L/2-.001),(r*.76,-L/2+.004),(r*.97,-L/2+.001),(r,-L/2+.012)]; prof=prof+[(r*(1+.03*math.sin(k*1.9)),-L/2+.012+(L-.024)*k/9) for k in range(1,9)]+[(a,-b) for a,b in prof[::-1]]
    o=lathe(name,prof,Matrix.Translation(c)@Matrix.Rotation(rad(90),4,'Z'),mat,SP,seg)
    for v in o.data.vertices: q=v.co-c; q.x=0; v.co+=q.normalized()*.004*noise.noise(v.co*25) if q.length>.01 else V()
roll('Bedroll',K(0,.085,1.058),.35,.050,'poncho')
for sx in(1,-1):
    c=K(sx*.095,.085,1.058); ribbon('RollStrap',[c+V((0,math.sin(a),math.cos(a)))*.0535 for a in [2*math.pi*i/20 for i in range(21)]],[(0,math.sin(a),math.cos(a)) for a in [2*math.pi*i/20 for i in range(21)]],.022,.003,'webbing',SP)
lathe('Bottle',[(0,-.105),(.030,-.103),(.035,-.095),(.035,.045),(.030,.058),(.017,.068),(.017,.080),(.019,.081),(.019,.102),(0,.104)],Matrix.Translation(K(-.178,.075,1.215))@Matrix.Rotation(rad(90),4,'X'),'steel',SP,18); box('BottlePouch',(.082,.082,.130),frame(K(-.178,.075,1.170),(-1,0,0)),'pouch',SP,.016,3,.05,3,0,.001)
tube('GrabHandle',[K(-.035,.012,1.512),K(-.03,.010,1.545),K(.03,.010,1.545),K(.035,.012,1.512)],.006,'webbing',SP,8)
# ── belt, pouches, holster ───────────────────────────────
def ring(name,c,z0,z1,off,th,mat,bone,n=40,tr=T,far=.24,bl=3,ax=None):
    O=[];D=[]
    for j in range(4): O.append([c(z0+(z1-z0)*j/3)]*n); D.append([V((math.cos(a),math.sin(a),0)) for a in [2*math.pi*i/n for i in range(n)]])
    o=grid(name,drape(tr,O,D,off,bl,True,far),mat,bone,closed=True); solid(o,th); bev(o,.002,1,.7); return o
ring('Belt',lambda z:V((0,-.025,z)),1.020,1.066,.006,.007,'webbing',HP)
def hip(ang,z,r=.24): d=V((math.cos(ang),math.sin(ang),0)); c=V((0,-.025,z)); h=T.ray_cast(c+d*r,-d); return h[0]+d*.014,d
p,d=hip(rad(-90),1.043); M=frame(p+d*.003,d); box('Buckle',(.062,.013,.042),M,'steel',HP,.004); box('BuckleIn',(.036,.015,.022),M,'black',HP,.003)
for a in(-52,-34):
    p,d=hip(rad(a),1.035); M=frame(p+d*.014,d); box('PistolMag',(.036,.026,.088),M,'pouch',HP,.005,2,.03,2); box('PMag',(.028,.018,.05),M@Matrix.Translation((0,0,.045)),'steel',HP,.003)
p,d=hip(rad(22),1.0); M=frame(p+d*.030,d); box('Dump',(.125,.058,.150),M,'pouch',HP,.014,3,.08,5,-.05,.004); box('DumpFlap',(.130,.064,.050),M@Matrix.Translation((0,.001,.058)),'pouch',HP,.010,2,.05,3)
p,d=hip(rad(128),1.015); M=frame(p+d*.026,d); box('Util',(.100,.050,.105),M,'pouch',HP,.010,2,.06,4,0,.003); box('UtilFlap',(.104,.056,.040),M@Matrix.Translation((0,.001,.038)),'pouch',HP,.008,2,.04,3)
# drop holster on the right thigh
RL=lambda z:V((-.112-.04*(.967-z)/.444,.004-.034*(.967-z)/.444,z)); d=V((-1,-.10,0)).normalized()
h=T.ray_cast(RL(.80)+d*.3,-d)[0]; M=frame(h+d*.012,d); box('HolPlate',(.085,.010,.170),M,'polymer','RightUpLeg',.004)
N=M@Matrix.Translation((.004,.026,.0))@Matrix.Rotation(rad(-6),4,'Y'); prism('Holster',[(-.030,.055),(.040,.060),(.040,.020),(.020,-.005),(.018,-.110),(-.028,-.110)],.034,N@Matrix.Rotation(rad(90),4,'Z')@Matrix.Rotation(0,4,'X'),'polymer','RightUpLeg',.006,2)
pg=N@Matrix.Rotation(rad(90),4,'Z'); prism('PistolSlide',[(-.026,.055),(-.026,.078),(.012,.082),(.012,.055)],.026,pg,'gun','RightUpLeg',.003); prism('PistolGrip',[(.006,.060),(.012,.092),(.090,.112),(.100,.082),(.045,.066),(.040,.055)],.028,pg,'polymer','RightUpLeg',.005)
for z in(.835,.755): ring('ThighStrap',lambda z:RL(z)+V((0,0,0)),z,z+.028,.004,.004,'webbing','RightUpLeg',28,tr=TR,far=.2)
box('HolDrop',(.045,.006,.17),frame(h+d*.004+Z*.150+V((.012,0,0)),V((-1,-.10,.12))),'webbing','RightUpLeg',.002)
# ── knee pads ────────────────────────────────────────────
for sx,sd in((1,'Left'),(-1,'Right')):
    kx,ky,kz=.152*sx,-.03,.505; O=[];D=[]
    for j in range(11):
        t=j/10; z=kz-.082+.168*t; w=.060*(1-.38*abs(2*t-1)**3); O.append([V((kx+0*w,ky+.02,z)) for i in range(11)]); D.append([V((math.sin(a),-math.cos(a),0)) for a in [rad(68*(1-.3*abs(2*t-1)**3)*(2*i/10-1)) for i in range(11)]])
    q=drape(T,O,D,.006,4,far=.16); o=grid('KneePad',q,'pouch',sd+'Leg',flip=False); solid(o,.013); bev(o,.005,2,.7)
    O2=[[V((kx,ky+.02,kz-.062+.126*j/8))]*9 for j in range(9)]; D2=[[V((math.sin(a),-math.cos(a),0)) for a in [rad(50*(1-.42*abs(2*j/8-1)**2.5)*(2*i/8-1)) for i in range(9)]] for j in range(9)]
    base=drape(T,O2,D2,.022,5,far=.16); q2=[[p+D2[j][i]*.012*max(0,1-((2*i/8-1)**2+(2*j/8-1)**2)*.6) for i,p in enumerate(r)] for j,r in enumerate(base)]
    o=grid('KneeShell',q2,'polymer',sd+'Leg'); solid(o,.008); bev(o,.003,2,.7)
    for jj in(2,4,6): tube('KneeRib',[p+D2[jj][i+1]*.0075 for i,p in enumerate(q2[jj][1:-1])],.0036,'polymer',sd+'Leg',6,smooth=1)
    for z in(.556,.440): ring('KneeStrap',lambda z,kx=kx:V((kx+(.004*sx if z<.5 else -.004*sx),-.022,z)),z,z+.024,.004,.004,'webbing',sd+('UpLeg' if z>.5 else 'Leg'),26,tr=TL if sx>0 else TR,far=.2)
# ── boots: laces, cuff, lugged sole ──────────────────────
TB=tree(['Boots']); bo=bpy.data.objects['Boots']; W=[bo.matrix_world@v.co for v in bo.data.vertices]; print('boot',[round(min(v[i] for v in W),3) for i in range(3)],[round(max(v[i] for v in W),3) for i in range(3)])
for sx,sd in((1,'Left'),(-1,'Right')):
    pts=[V((v.x,v.y)) for v in W if v.x*sx>0 and v.z<.05]; c=sum(pts,V((0,0)))/len(pts); n=30; out=[]
    for i in range(n):
        a=2*math.pi*i/n; dd=V((math.cos(a),math.sin(a))); w=.10; best=0
        while not best: best=max([(p-c).length for p in pts if (p-c).length>1e-4 and (p-c).normalized().dot(dd)>math.cos(w)],default=0); w*=1.5
        out.append(c+dd*(best+.003))
    out=[(out[i-1]+out[i]*2+out[(i+1)%n])/4 for i in range(n)]
    rows=[[V((p.x,p.y,z)) for p in [c+(q-c)*k for q in out]] for k,z in((.0,.002),(.93,.002),(1,.006),(1.0,.020),(.985,.028),(.90,.030))]; o=grid('Sole',rows,'rubber',sd+'Foot',closed=True,flip=True)
    for i in range(0,n,2):
        a,b=out[i],out[(i+1)%n]; m_=(a+b)/2; nn=(m_-c).normalized(); box('Lug',(.016,.010,.016),frame(V((m_.x,m_.y,.009))-V((nn.x,nn.y,0))*.002,(nn.x,nn.y,0)),'rubber',sd+'Foot',.002,1)
    fx=.196*sx
    for k in range(6):
        t=k/5; y0=-.150+.085*t; z0=.075+.075*t; r=[]
        for s in(-1,-.5,0,.5,1):
            for flip in(1,):
                o_=V((fx+s*.024,y0+.05,z0-.05)); dv=V((s*.35,-.72,.72)).normalized(); h=TB.ray_cast(o_+dv*.2,-dv); r.append((h[0] if h[0] else o_+dv*.05)+dv*.003+V((0,0,s*.004*(1 if k%2 else -1))))
        tube('Lace',r,.0026,'lace',sd+'Foot',6,smooth=1)
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/gear_a.blend'); print('parts',len(G))
