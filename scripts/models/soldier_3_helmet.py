# stage 3: helmet, night vision, headset, scarf, rifle -> gear.blend
import sys,os; from kit import *
from paths import WORK as S; bpy.ops.wm.open_mainfile(filepath=S+'/sol/gear_a.blend'); random.seed(11)
rad=math.radians; X,Y,Z=V((1,0,0)),V((0,1,0)),V((0,0,1)); HD='Head'; SP='Spine2'; H=tree(['Body'])
_e=bpy.data.objects['Body'].evaluated_get(bpy.context.evaluated_depsgraph_get()); hb=[_e.matrix_world@v.co for v in _e.data.vertices]; hb=[v for v in hb if v.z>1.60 and abs(v.x)<.13]; top=max(v.z for v in hb); print('head top',round(top,3),'x',max(v.x for v in hb if v.z>1.70),'y',min(v.y for v in hb if v.z>1.72),max(v.y for v in hb if v.z>1.68))
C=V((0,-.060,1.695)); A,B,E_=.103,.131,.124  # helmet half axes
def sh(th,ph,k=0):  # th azimuth (0 = front, + = left), ph elevation from the rim up; k = extra shell thickness
    c,s=math.cos(ph),math.sin(ph); a,b,e=A+k,B+k,E_+k; sq=lambda v:math.copysign(abs(v)**.92,v); return C+V((a*sq(math.sin(th))*c,-b*sq(math.cos(th))*c,e*s))
def rim(th): # rim height: brow, high cut over the ears, low nape
    z=spline([(0,1.744),(rad(38),1.746),(rad(62),1.752),(rad(82),1.758),(rad(104),1.742),(rad(124),1.690),(rad(150),1.664),(rad(180),1.660)],abs(math.atan2(math.sin(th),math.cos(th)))); return math.asin(max(-.6,min(.95,(z-C.z)/E_)))
n,m=56,14
o=grid('Helmet',[[sh(2*math.pi*i/n,rim(2*math.pi*i/n)+(math.pi/2-rim(2*math.pi*i/n))*(j/m)*.995) for i in range(n)] for j in range(m+1)],'helmet',HD,closed=True); solid(o,.010); bev(o,.003,2,.7)
tube('RimTrim',[sh(2*math.pi*i/72,rim(2*math.pi*i/72),.005) for i in range(72)],.0058,'rubber',HD,8,closed=True,smooth=0)
def patch(name,t0,t1,p0,p1,k,th,mat,nu=9,nv=5,b=.0015):
    g=[[sh(rad(t0+(t1-t0)*i/(nu-1)),rad(p0+(p1-p0)*j/(nv-1)),k) for i in range(nu)] for j in range(nv)]; o=grid(name,g,mat,HD); solid(o,th); bev(o,b,1,.6); return o
for s in(1,-1):
    patch('Rail',s*48,s*122,31,41,.0105,.0065,'polymer',13,4); patch('RailSlot',s*54,s*116,34,38,.0165,.0012,'black',13,3,.0004)
    for t in(58,110): c=sh(rad(s*t),rad(36),.0165); nn=(c-C).normalized(); lathe('RailBolt',[(0,-.003),(.0042,-.003),(.0046,.0012),(0,.0018)],Matrix.Translation(c)@nn.to_track_quat('Y','Z').to_matrix().to_4x4(),'steel',HD,8)
    patch('VelcroSide',s*20,s*70,48,66,.0105,.0014,'velcro',9,5); 
patch('VelcroTop',-60,60,74,84,.0105,.0014,'velcro',9,3); patch('VelcroBack',150,210,30,58,.0105,.0014,'velcro',9,6)
# night vision, folded up
P=sh(0,rad(38),.012); M=frame(P,(0,-1,.55)); box('Shroud',(.040,.012,.052),M,'polymer',HD,.004); box('ShroudIn',(.022,.016,.030),M,'black',HD,.002,1)
box('NVArm',(.020,.034,.018),M@Matrix.Translation((0,.018,.012)),'polymer',HD,.003); Q=frame(P+V((0,-.042,.032)),(0,-1,.18)); box('NVBridge',(.074,.020,.020),Q,'polymer',HD,.004)
for s in(1,-1):
    R=Matrix.Translation(P+V((s*.0345,-.050,.060)))@Matrix.Rotation(rad(-78),4,'X')@Matrix.Rotation(rad(s*4),4,'Z')
    R=R@Matrix.Scale(.86,4); lathe('NVTube',[(0,-.046),(.0125,-.046),(.0155,-.044),(.0175,-.034),(.0175,-.012),(.0190,-.010),(.0190,.004),(.0170,.006),(.0170,.024),(.0215,.028),(.0215,.050),(.0195,.053),(.0175,.050),(.0165,.046),(0,.046)],R,'nvg',HD,18)
    lathe('NVLens',[(0,.0485),(.010,.0480),(.0165,.0465)],R,'lens',HD,18); lathe('NVEye',[(0,-.0468),(.0110,-.0463)],R,'lens',HD,14); lathe('NVRing',[(.0192,-.008),(.0206,-.007),(.0206,.001),(.0192,.002)],R,'black',HD,18)
c=sh(rad(180),rad(16),.011); M=frame(c+V((0,.012,0)),(0,1,.12)); box('Counter',(.078,.030,.052),M,'pouch',HD,.008,2,.04,3); box('Batt',(.050,.012,.030),M@Matrix.Translation((0,.018,0)),'polymer',HD,.004)
c=sh(rad(180),rad(72),.012); box('Strobe',(.030,.046,.016),frame(c+Z*.004,(0,1,-.35),(0,.35,1)),'polymer',HD,.005); box('StrobeLed',(.016,.018,.005),frame(c+Z*.012+Y*.002,(0,1,-.35),(0,.35,1)),'chem',HD,.002)
tube('NVCable',[P+V((.02,-.03,.02)),sh(rad(18),rad(52),.014),sh(rad(60),rad(76),.014),sh(rad(150),rad(66),.014),sh(rad(172),rad(38),.014),sh(rad(176),rad(22),.018)],.0022,'rubber',HD,6)
# headset, boom mic, chin strap
for s in(1,-1):
    c=V((s*.092,-.043,1.688)); M=frame(c,(s,0,.04)); box('EarPad',(.062,.020,.080),M@Matrix.Translation((0,-.010,0)),'black',HD,.009,3); box('EarCup',(.056,.022,.074),M@Matrix.Translation((0,.008,0)),'tan',HD,.010,3,.05,3); box('EarPanel',(.034,.004,.044),M@Matrix.Translation((0,.020,.002)),'polymer',HD,.004); 
    tube('EarArm',[c+V((s*.014,0,.034)),c+V((s*.020,-.004,.055)),sh(rad(s*85),rad(36),.018)],.0036,'steel',HD,8)
    box('EarMount',(.020,.010,.018),frame(sh(rad(s*85),rad(36),.020),(s,0,.5)),'polymer',HD,.003)
    pts=[];nor=[]; K=[V(q) for q in((.080,-.052,1.752),(.079,-.060,1.700),(.072,-.070,1.650),(.058,-.092,1.612),(.036,-.122,1.588),(.0,-.140,1.578))]
    for t in range(16): # strap in front of the ear, along the jaw, under the chin
        u=t/15*5; i=min(4,int(u)); q=K[i].lerp(K[i+1],u-i); q=V((q.x*s,q.y,q.z)); c=V((0,-.05-.045*t/15,1.700-.02*t/15)); d=(q-c).normalized(); h=H.ray_cast(q+d*.12,-d); g_=h[0] if h[0] and (h[0]-q).length<.05 else q; pts.append(g_+d*.0035); nor.append(d)
    for _ in range(2): pts=[pts[0]]+[(x+y*2+z)/4 for x,y,z in zip(pts,pts[1:],pts[2:])]+[pts[-1]]
    ribbon('ChinStrap',pts,nor,.015,.0024,'webbing',HD); chin=pts[-1]
box('ChinCup',(.042,.010,.026),frame(chin+V((0,-.002,-.001)),(0,-.55,-.8),(0,-1,.6)),'polymer',HD,.004)
tube('Boom',[V((.097,-.062,1.664)),V((.094,-.100,1.640)),V((.074,-.150,1.622)),V((.046,-.186,1.622))],.0022,'black',HD,6); box('Mic',(.012,.022,.012),frame(V((.040,-.189,1.622)),(-.8,-.5,0)),'black',HD,.004)
# hair under the helmet goes
ho=bpy.data.objects['Hair']; bm=bmesh.new(); bm.from_mesh(ho.data); MW=ho.matrix_world; kill=[]
for v in bm.verts:
    p=MW@v.co-C; th=math.atan2(p.x,-p.y); 
    if p.z+C.z>C.z+E_*math.sin(rim(th))+.004: v.co=MW.inverted()@(C+V((p.x*.90,p.y*.90,p.z*.86)))
kill=[f for f in bm.faces if any((MW@v.co).y<-.066 for v in f.verts) or all((MW@v.co).z>C.z+E_*math.sin(rim(math.atan2((MW@v.co-C).x,-(MW@v.co-C).y)))+.016 for v in f.verts)]; bmesh.ops.delete(bm,geom=kill,context='FACES'); bm.to_mesh(ho.data); bm.free()
# scarf: two wound layers with ridged diagonal folds, bunch at the front
def scarf(k,z0,R0,r0,sd,drop):
    nu,nv=96,30; rows=[]
    for j in range(nv):
        b=2*math.pi*j/nv; row=[]
        for i in range(nu):
            a=2*math.pi*i/nu; fr=max(0,-math.sin(a)); q=V((math.cos(a),math.sin(a),0)); c=V((0,-.030-.018*fr**2,z0-drop*fr**3+.012*math.sin(a+sd)))+V((q.x*R0,q.y*R0*1.02,0))
            r=r0*(1+.55*fr**4)*(1+.10*math.sin(3*a+sd)); f=b*2.5+1.6*math.sin(a+sd)+1.1*math.sin(2*a+sd*2); fold=1-abs(math.sin(f+1.3*noise.noise(V((q.x*1.8,q.y*1.8,sd)))))**.8; fine=noise.noise(V((q.x*3.2,q.y*3.2,b*.9+sd)))
            rr=r*(1+.34*fold**1.5-.12+.16*fine); row.append(c+q*rr*math.cos(b)*.80+Z*rr*math.sin(b)*1.05)
        rows.append(row)
    rows.append(rows[0]); o=grid('Scarf',rows,'scarf','Neck',closed=True); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth=True
scarf(0,1.530,.088,.026,.3,.030); scarf(1,1.502,.108,.027,2.1,.050)
g=[] # hanging triangle
for j in range(15):
    t=j/14; w=.088*(1-t)**.75+.004; r=[]
    for i in range(15):
        u=2*i/14-1; y=-.158-.020*math.sin(t*2.2)-.010*(1-u*u)+.006*math.sin(u*9+t*3)*(1-t*.5)+.005*noise.noise(V((u*3,t*4,1))); r.append(V((u*w+.012*t,y,1.500-.092*t)))
    g.append(r)
o=grid('ScarfTail',g,'scarf',SP); solid(o,.004,0)
# ── rifle: local -y forward, bore on z=0, right hand on the grip ─────────
R0=len(G); I=Matrix.Identity(4); W='Gun'; TT=lambda x,y,z:Matrix.Translation((x,y,z))
prism('Upper',[(.012,-.017),(.012,.016),(.004,.022),(-.196,.022),(-.200,.016),(-.200,-.017)],.034,I,'gunpaint',W,.003)
prism('Lower',[(.010,-.016),(-.196,-.016),(-.199,-.066),(-.128,-.070),(-.122,-.040),(-.050,-.038),(-.020,-.046),(.006,-.040)],.026,I,'gunpaint',W,.003)
prism('Magwell',[(-.120,-.052),(-.202,-.050),(-.204,-.078),(-.118,-.080)],.032,I,'gunpaint',W,.004)
prism('Grip',[(-.022,-.042),(.012,-.040),(.040,-.128),(.036,-.136),(.004,-.134),(-.004,-.120),(-.010,-.082)],.029,I,'polymer',W,.007,3)
for k in range(4): box('GripRib',(.0305,.026,.004),TT(0,.008+k*.0065,-.074-k*.014)@Matrix.Rotation(rad(-18),4,'X'),'black',W,.0015,1)
tube('Guard',[V((0,-.118,-.050)),V((0,-.112,-.072)),V((0,-.060,-.076)),V((0,-.024,-.070)),V((0,-.016,-.050))],.0035,'gunpaint',W,6); prism('Trigger',[(-.058,-.040),(-.050,-.040),(-.052,-.054),(-.062,-.066),(-.065,-.064),(-.059,-.052)],.007,I,'steel',W,.001,1)
mp=[]; mb=[]
for k in range(9): t=k/8; y=-.133-.030*t*t*1.35; z=-.066-.150*t; mp.append((y,z)); mb.append((y-.062,z+.012*t))
prism('GunMag',mp+mb[::-1],.023,I,'tan',W,.004,2); prism('GunMagBase',[(mp[-1][0]+.006,mp[-1][1]+.004),(mb[-1][0]-.004,mb[-1][1]+.004),(mb[-1][0]-.003,mb[-1][1]-.012),(mp[-1][0]+.007,mp[-1][1]-.012)],.029,I,'polymer',W,.003)
for k in range(3): y=-.150-.030*(.35+.2*k)**2*1.35-k*.002; box('GunMagRib',(.0255,.050,.004),TT(0,y-.012,-.118-k*.030)@Matrix.Rotation(rad(6+4*k),4,'X'),'tan',W,.0015,1)
oc=lambda r,sq=.72:[(r*math.cos(rad(22.5+45*i)),r*math.sin(rad(22.5+45*i))) for i in range(8)]
bm=bmesh.new(); ra=[bm.verts.new((x,-.201,z)) for x,z in oc(.0235)]; rb=[bm.verts.new((x,-.505,z)) for x,z in oc(.0225)]
for i in range(8): bm.faces.new((ra[i],ra[(i+1)%8],rb[(i+1)%8],rb[i]))
bm.faces.new(ra); bm.faces.new(rb); bev(obj('Handguard',bm,'gunpaint',W),.002,2,.4)
for side in((1,0),(-1,0),(0,-1),(.7071,-.7071),(-.7071,-.7071)):
    for k in range(6): box('MLok',(.0072,.0025,.034),Matrix.Translation((side[0]*.0212,-.238-k*.046,side[1]*.0212))@frame(V((0,0,0)),(side[0],0,side[1]),(0,1,0)),'black',W,.0015,1)
for k in range(47): box('Pic',(.021,.0052,.0062),TT(0,-.012-k*.0104,.0262),'gunpaint',W,.0008,1)
box('RailBase',(.0165,.49,.006),TT(0,-.252,.0215),'gunpaint',W,.0008,1)
lathe('Barrel',[(0,-.60),(.0085,-.60),(.0085,-.505),(.011,-.50),(0,-.50)],I,'steel',W,16)
lathe('Suppressor',[(0,-.742),(.006,-.742),(.0075,-.738),(.0165,-.740),(.0190,-.736),(.0190,-.72),(.0182,-.718),(.0182,-.714),(.0190,-.712),(.0190,-.600),(.0165,-.594),(.0165,-.578),(.0125,-.574),(0,-.574)],I,'suppressor',W,24)
lathe('BufferTube',[(0,.012),(.0145,.012),(.0145,.150),(0,.151)],TT(0,0,-.004),'gunpaint',W,16); lathe('CastleNut',[(.0145,.014),(.0185,.014),(.0185,.022),(.0145,.022)],TT(0,0,-.004),'steel',W,14)
prism('Stock',[(.062,.014),(.180,.018),(.196,.014),(.198,-.108),(.186,-.112),(.172,-.080),(.120,-.030),(.062,-.026)],.034,I,'polymer',W,.006,3); prism('StockCut',[(.112,-.030),(.166,-.066),(.172,-.040),(.150,-.026)],.036,I,'black',W,.002,1); prism('ButtPad',[(.194,.016),(.204,.012),(.206,-.108),(.194,-.112)],.036,I,'rubber',W,.004)
box('Eject',(.003,.056,.014),TT(-.0172,-.098,.004),'steel',W,.001,1); box('BoltFwd',(.012,.018,.012),TT(-.021,-.030,.006),'steel',W,.004); box('Charge',(.040,.012,.007),TT(0,.016,.018),'steel',W,.002); box('MagRel',(.004,.010,.010),TT(-.0145,-.112,-.036),'steel',W,.001,1); box('Selector',(.004,.020,.006),TT(.0155,-.018,-.028),'steel',W,.001,1); box('BoltCatch',(.004,.012,.024),TT(.0150,-.120,-.026),'steel',W,.001,1)
# scope with cantilever mount, small red dot on top
lathe('Scope',[(0,.010),(.0185,.010),(.0215,.006),(.0215,-.030),(.0175,-.038),(.0150,-.044),(.0150,-.150),(.0165,-.156),(.0215,-.172),(.0225,-.176),(.0225,-.212),(.0205,-.214),(.0195,-.208),(0,-.206)],TT(0,-.010,.066),'gun',W,22); lathe('ScopeFront',[(0,-.2065),(.0193,-.2068)],TT(0,-.010,.066),'lens',W,18); lathe('ScopeBack',[(0,.0106),(.0165,.0106)],TT(0,-.010,.066),'lens',W,18)
for y in(-.070,-.130): lathe('ScopeRing',[(.0150,y-.008),(.0192,y-.008),(.0192,y+.008),(.0150,y+.008)],TT(0,0,.066),'gun',W,18); box('MountLeg',(.022,.014,.032),TT(0,y,.044),'gun',W,.002)
box('MountBase',(.026,.090,.010),TT(0,-.100,.033),'gun',W,.002); lathe('TurretTop',[(0,0),(.0105,0),(.0110,.016),(.0095,.019),(0,.019)],TT(0,-.102,.078)@Matrix.Rotation(rad(90),4,'X'),'gun',W,14); lathe('TurretSide',[(0,0),(.0100,0),(.0104,.014),(0,.016)],TT(-.013,-.102,.066)@Matrix.Rotation(rad(90),4,'Z'),'gun',W,14)
box('DotBase',(.022,.030,.010),TT(0,-.060,.0905),'polymer',W,.002); box('DotHood',(.024,.005,.022),TT(0,-.070,.105),'polymer',W,.003); box('DotLens',(.017,.0056,.014),TT(0,-.070,.106),'lens',W,.002)
# laser box, light, foregrip, sling
box('Laser',(.034,.062,.022),TT(0,-.440,.041),'tan',W,.003); lathe('LaserEye',[(0,-.002),(.006,-.002),(.006,.002)],TT(-.009,-.472,.043),'lens',W,12); lathe('LaserEye2',[(0,-.002),(.006,-.002),(.006,.002)],TT(.009,-.472,.043),'lens',W,12)
lathe('Light',[(0,-.052),(.0125,-.052),(.0135,-.050),(.0135,-.032),(.0105,-.026),(.0105,.040),(0,.042)],TT(.034,-.440,.006),'gun',W,16); lathe('LightLens',[(0,-.0525),(.0118,-.0525)],TT(.034,-.440,.006),'lens',W,14); box('LightMount',(.014,.024,.012),TT(.025,-.430,.004),'gun',W,.002)
lathe('VGrip',[(0,-.086),(.0125,-.086),(.0145,-.080),(.0130,-.050),(.0135,-.012),(.0155,-.004),(.0155,0),(0,0)],TT(0,-.350,-.021)@Matrix.Rotation(rad(-90),4,'X')@Matrix.Rotation(rad(180),4,'X'),'polymer',W,14)
bpy.data.objects.new('GunRoot',None)
for o in G[R0:]: o['gun']=1
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/gear.blend')
dg=bpy.context.evaluated_depsgraph_get(); print('tris gear',sum(len(p.vertices)-2 for o in bpy.data.objects if 'mat' in o for p in o.evaluated_get(dg).data.polygons),'parts',sum('mat' in o for o in bpy.data.objects))
