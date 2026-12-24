"""small modelling kit in the game's gun space: x left, y up, z to the muzzle (m). Parts carry a material name."""
import bpy,bmesh,math
from mathutils import Vector as V,Matrix,Euler
PARTS=[]; CUR=['?']
def toB(p): return V((p[0],-p[2],p[1]))
def add(bm,mat,b=0,seg=1,smooth=50,ang=35):
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if b:
        es=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>math.radians(ang)]
        if es: bmesh.ops.bevel(bm,geom=es,offset=b,offset_type='OFFSET',segments=seg,profile=.5,affect='EDGES',clamp_overlap=True)
    for v in bm.verts: v.co=toB(v.co)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); me=bpy.data.meshes.new(mat); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(mat,me); bpy.context.scene.collection.objects.link(o)
    for p in me.polygons: p.use_smooth=True
    me.set_sharp_from_angle(angle=math.radians(smooth)); o['mat']=mat; o['gun']=CUR[0]; PARTS.append(o); return o
def xf(bm,c,rot):
    M=Matrix.Translation(c)@Euler(rot,'XYZ').to_matrix().to_4x4(); bmesh.ops.transform(bm,matrix=M,verts=bm.verts)
def bx(mat,c,s,b=.0014,rot=(0,0,0),taper=None,seg=1):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts:
        k=1
        if taper: k=1+(taper-1)*(v.co.z+.5)
        v.co=V((v.co.x*s[0]*k,v.co.y*s[1]*k,v.co.z*s[2]))
    xf(bm,c,rot); return add(bm,mat,b,seg)
def prof(mat,pts,w,b=.0014,x=0,seg=1,sym=True,rot=(0,0,0),c=(0,0,0)):   # side outline (z,y), extruded w wide along x
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new((-w/2+x,y,z)) for z,y in pts]); r=bmesh.ops.extrude_face_region(bm,geom=[f])
    for g in r['geom']:
        if isinstance(g,bmesh.types.BMVert): g.co.x=w/2+x
    if any(rot) or any(c): xf(bm,c,rot)
    return add(bm,mat,b,seg)
def lathe(mat,pr,y=0,x=0,seg=20,M=None,b=0,z=0,flat=False):   # profile (z,r) round an axis along z
    bm=bmesh.new(); rows=[]
    for zz,r in pr:
        rows.append([bm.verts.new((x+math.cos(a)*r,y+math.sin(a)*r,zz+z)) for a in [2*math.pi*(k+.5)/seg for k in range(seg)]] if r>1e-6 else [bm.verts.new((x,y,zz+z))])
    for a,c in zip(rows,rows[1:]):
        for i in range(seg):
            j=(i+1)%seg
            if len(a)==1 and len(c)==1: continue
            if len(a)==1: bm.faces.new((a[0],c[i],c[j]))
            elif len(c)==1: bm.faces.new((a[i],a[j],c[0]))
            else: bm.faces.new((a[i],a[j],c[j],c[i]))
    for r in(rows[0],rows[-1]):
        if len(r)>1: bm.faces.new(r)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if M is not None: bmesh.ops.transform(bm,matrix=M,verts=bm.verts)
    return add(bm,mat,b,1,smooth=30 if flat else 45)
def cyl(mat,z0,z1,r,y=0,x=0,seg=20,ch=.0012,M=None,r2=None):
    r2=r if r2 is None else r2; ch=min(ch,abs(z1-z0)*.4,r*.5); return lathe(mat,[(z0,r-ch),(z0+ch,r),(z1-ch,r2),(z1,r2-ch)],y,x,seg,M)
def ring(mat,z0,z1,ro,ri,y=0,x=0,seg=20,ch=.001,M=None): return lathe(mat,[(z0,ri),(z0,ro-ch),(z0+ch,ro),(z1-ch,ro),(z1,ro-ch),(z1,ri),(z0,ri)],y,x,seg,M)
def bore(z,r,y=0,x=0,d=.02,seg=16): return lathe('void',[(z-d,0),(z-d,r),(z+.0002,r)],y,x,seg)
def axis(p,d):  # matrix taking z to direction d at p
    return Matrix.Translation(p)@V((0,0,1)).rotation_difference(V(d).normalized()).to_matrix().to_4x4()
def rod(mat,p,q,r,seg=10,ch=.0006):
    p,q=V(p),V(q); return cyl(mat,0,(q-p).length,r,0,0,seg,ch,axis(p,q-p))
def screw(p,d,r=.0032,h=.0012,mat='steel'): return lathe(mat,[(0,r),(h*.7,r),(h,r*.8),(h,r*.45),(h*.35,r*.42),(h*.35,0)],seg=12,M=axis(p,d))
def wire(mat,pts,r,seg=8,closed=False,smooth=2):
    p=[V(x) for x in pts]
    for _ in range(smooth):
        q=[] if closed else [p[0]]
        for a,b in zip(p,p[1:]+([p[0]] if closed else [])): q+=[a.lerp(b,.25),a.lerp(b,.75)]
        if not closed: q.append(p[-1])
        p=q
    bm=bmesh.new(); n=len(p); rows=[]; prev=None
    for i in range(n):
        t=((p[(i+1)%n]-p[i-1]) if closed else (p[min(i+1,n-1)]-p[max(i-1,0)])).normalized(); u=(prev-t*prev.dot(t)) if prev else t.orthogonal(); u.normalize(); prev=u; w=t.cross(u)
        rows.append([bm.verts.new(p[i]+(u*math.cos(a)+w*math.sin(a))*r) for a in [2*math.pi*k/seg for k in range(seg)]])
    for a,b in zip(rows,rows[1:]+([rows[0]] if closed else [])):
        for i in range(seg): bm.faces.new((a[i],a[(i+1)%seg],b[(i+1)%seg],b[i]))
    if not closed: bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    return add(bm,mat)
def rail(mat,z0,z1,y,w=.0212,x=0,M=None):   # picatinny: base with slots every 10 mm, y = its foot
    bx(mat,(x,y+.002,(z0+z1)/2),(w*.72,.004,z1-z0),.0004); n=int((z1-z0)/.010); s=(z1-z0)/n
    for i in range(n): prof_x(mat,[(-w*.36,y+.0035),(-w/2,y+.0062),(-w*.4,y+.0092),(w*.4,y+.0092),(w/2,y+.0062),(w*.36,y+.0035)],z0+s*i+s*.0,z0+s*i+s*.54,x)
def prof_x(mat,pts,z0,z1,x=0,b=0):   # cross-section (x,y) run along z
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new((a+x,y,z0)) for a,y in pts]); r=bmesh.ops.extrude_face_region(bm,geom=[f])
    for g in r['geom']:
        if isinstance(g,bmesh.types.BMVert): g.co.z=z1
    return add(bm,mat,b)
def grip(mat,top,h=.092,rake=.33,d=.040,w=.026,b=.006,tex=True):   # pistol grip: top = its top-back corner
    x,y,z=top; f=math.tan(rake); P=[(z+.002,y),(z+d+.004,y),(z+d+.001-f*h*.35,y-h*.35),(z+d*.96-f*h*.62,y-h*.62),(z+d*.98-f*h,y-h),(z-f*h-.004,y-h),(z-f*h*.6-.003,y-h*.6),(z-f*h*.22-.001,y-h*.22)]
    prof(mat,P,w,b,x,3); bx(mat,(x,y-h-.0008,z+d*.47-f*h),(w*.9,.003,d*.92),.0008)
    if tex:
        for s in(-1,1):
            for i in range(5): t=.24+.12*i; bx(mat,(x+s*(w/2),y-h*t,z+d*.46-f*h*t),(.0014,.0035,d*.62),.0004)
def guard(mat,z0,z1,y,dep=.030,t=.0028,w=.009):   # trigger guard loop from z0 (rear) to z1 (front), hanging below y
    P=[(z0,y),(z0+.004,y-dep*.72),(z0+.012,y-dep),(z1-.010,y-dep),(z1-.002,y-dep*.75),(z1,y)]; n=len(P); I=[]
    c=V(((z0+z1)/2,y-dep*.45)); 
    for a in P: v=V(a)-c; I.append(tuple(c+v*(1-t/v.length*1.1)))
    I[0]=(z0+t,y); I[-1]=(z1-t,y); prof(mat,P+I[::-1],w,.0007)
def trigger(mat,z,y): prof(mat,[(z,y),(z+.007,y),(z+.005,y-.008),(z+.0065,y-.016),(z+.010,y-.023),(z+.0065,y-.0235),(z+.002,y-.016),(z+.0005,y-.008)],.006,.0008)
