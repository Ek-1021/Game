import bpy,bmesh,math,random
from mathutils import Vector,Matrix,Quaternion,noise
from mathutils.bvhtree import BVHTree
V=Vector; G=[]   # all gear parts
def tree(names,side=0):
    dg=bpy.context.evaluated_depsgraph_get(); vs=[];fs=[]
    for n in names:
        e=bpy.data.objects[n].evaluated_get(dg); me=e.to_mesh(); k=len(vs); vs+=[e.matrix_world@v.co for v in me.vertices]; fs+=[[i+k for i in p.vertices] for p in me.polygons]
    if side: fs=[f for f in fs if all(vs[i].x*side>-.004 for i in f)]
    return BVHTree.FromPolygons(vs,fs)
def obj(name,bm,mat,bone,smooth=True):
    me=bpy.data.meshes.new(name); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    for p in me.polygons: p.use_smooth=smooth
    o['mat']=mat; o['bone']=bone; G.append(o); return o
def mod(o,t,**k):
    m=o.modifiers.new(t,t)
    for a,b in k.items(): setattr(m,a,b)
    return o
def bev(o,w=.003,s=2,ang=.6): return mod(o,'BEVEL',width=w,segments=s,limit_method='ANGLE',angle_limit=ang,harden_normals=False)
def solid(o,t,off=1): return mod(o,'SOLIDIFY',thickness=t,offset=off,use_even_offset=False)
def sub(o,n=1): return mod(o,'SUBSURF',levels=n,render_levels=n)
def grid(name,pts,mat,bone,closed=False,flip=False):
    bm=bmesh.new(); R=[[bm.verts.new(p) for p in r] for r in pts]; n=len(R[0])
    for a,b in zip(R,R[1:]):
        for i in range(n if closed else n-1):
            q=[a[i],a[(i+1)%n],b[(i+1)%n],b[i]]; bm.faces.new(q[::-1] if flip else q)
    bm.faces.ensure_lookup_table(); uv=bm.loops.layers.uv.new('Param'); k=0; H=len(R)-1; Wn=n if closed else n-1
    for j in range(H):
        for i in range(Wn):
            q=[(i/Wn,j/H),((i+1)/Wn,j/H),((i+1)/Wn,(j+1)/H),(i/Wn,(j+1)/H)]; q=q[::-1] if flip else q
            for l,c in zip(bm.faces[k].loops,q): l[uv].uv=c
            k+=1
    me=bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    for p in me.polygons: p.use_smooth=True
    o['mat']=mat;o['bone']=bone; G.append(o); return o
def blur(a,n,closed=False):
    H,W=len(a),len(a[0])
    for _ in range(n):
        b=[r[:] for r in a]
        for j in range(H):
            for i in range(W):
                s=[a[j][i]]*2
                for dj,di in((0,1),(0,-1),(1,0),(-1,0)):
                    jj=j+dj; ii=i+di
                    if closed: ii%=W
                    if 0<=jj<H and 0<=ii<W: s.append(a[jj][ii])
                b[j][i]=sum(s)/len(s)
        a=b
    return a
def drape(T,org,dirs,off,nblur=2,closed=False,far=.6,default=None,minkeep=True):
    # org[j][i] axis point, dirs[j][i] outward unit; distance to surface from outside, blurred, never below the surface
    raw=[]
    for ro,rd in zip(org,dirs):
        r=[]
        for o,d in zip(ro,rd):
            h=T.ray_cast(o+d*far,-d); r.append((h[0]-o).dot(d) if h[0] else default)
        raw.append(r)
    ok=[x for r in raw for x in r if x is not None]; m=sum(ok)/len(ok); raw=[[m if x is None else x for x in r] for r in raw]
    b=blur(raw,nblur,closed)
    if minkeep:
        for _ in range(3): b=blur([[max(x,y) for x,y in zip(p,q)] for p,q in zip(b,raw)],1,closed)
        lift=max(0,max(y-x for p,q in zip(b,raw) for x,y in zip(p,q))*.6)
    else: lift=0
    return [[o+d*(x+off+lift*.5) for o,d,x in zip(ro,rd,r)] for ro,rd,r in zip(org,dirs,b)]
def frame(loc,fwd,up=(0,0,1)):  # box local: x right, y = outward(fwd), z up
    y=V(fwd).normalized(); z=V(up); x=y.cross(z).normalized(); z=x.cross(y).normalized(); return Matrix.Translation(loc)@Matrix((x,y,z)).transposed().to_4x4()
def box(name,size,M,mat,bone,b=.004,seg=2,puff=0,cuts=0,taper=0,wr=0):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    if cuts: bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=cuts,use_grid_fill=True)
    sx,sy,sz=size; sd=random.random()*50
    for v in bm.verts:
        c=v.co.copy(); q=c*2
        if puff:
            k=1+puff*((1-q.x**2)*(1-q.y**2)+(1-q.y**2)*(1-q.z**2)+(1-q.x**2)*(1-q.z**2))-puff*.5*(q.x**2*q.z**2+q.x**2*q.y**2+q.z**2*q.y**2)
            c=c*k
        t=1-taper*(c.z+.5); p=V((c.x*sx*t,c.y*sy,c.z*sz))
        if wr: p+=p.normalized()*wr*(noise.noise(p*28+V((sd,0,0)))+.5*noise.noise(p*60+V((0,sd,0))))
        v.co=p
    o=obj(name,bm,mat,bone); o.data.transform(M)
    if b: bev(o,b,seg)
    return o
def prism(name,prof,w,M,mat,bone,b=.002,seg=2,axis='x'):  # profile in (y,z), extruded along x by w
    bm=bmesh.new(); f=bm.faces.new([bm.verts.new((-w/2,y,z)) for y,z in prof]); r=bmesh.ops.extrude_face_region(bm,geom=[f])
    for v in [g for g in r['geom'] if isinstance(g,bmesh.types.BMVert)]: v.co.x=w/2
    o=obj(name,bm,mat,bone); o.data.transform(M)
    if b: bev(o,b,seg,.5)
    return o
def tube(name,path,r,mat,bone,seg=8,closed=False,caps=True,smooth=2):
    p=[V(x) for x in path]
    for _ in range(smooth):  # Chaikin
        q=[] if closed else [p[0]]
        for a,b in zip(p,p[1:]+([p[0]] if closed else [])): q+=[a.lerp(b,.25),a.lerp(b,.75)]
        if not closed: q.append(p[-1])
        p=q
    n=len(p); rows=[]; prev=None
    for i in range(n):
        t=(p[(i+1)%n]-p[i-1]) if closed else (p[min(i+1,n-1)]-p[max(i-1,0)]); t.normalize()
        u=(prev-t*prev.dot(t)) if prev else t.orthogonal(); u.normalize(); prev=u; w=t.cross(u); rr=r(i/(n-1)) if callable(r) else r
        rows.append([p[i]+(u*math.cos(a)+w*math.sin(a))*rr for a in [2*math.pi*k/seg for k in range(seg)]])
    if closed: rows.append(rows[0])
    o=grid(name,rows,mat,bone,closed=True)
    if caps and not closed:
        bm=bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
        for k in (0,(n-1)*seg): bm.faces.new([bm.verts[k+i] for i in range(seg)])
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free()
        for pl in o.data.polygons: pl.use_smooth=True
    if closed:
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6); bm.to_mesh(o.data); bm.free()
    return o
def lathe(name,prof,M,mat,bone,seg=20,b=0):  # prof (r, y) along local -y..+y axis
    rows=[[V((r*math.cos(a),y,r*math.sin(a))) for a in [2*math.pi*k/seg for k in range(seg)]] for r,y in prof]
    o=grid(name,rows,mat,bone,closed=True); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.transform(M)
    for p in o.data.polygons: p.use_smooth=True
    if b: bev(o,b,2,.5)
    return o
def ribbon(name,pts,nor,w,t,mat,bone):  # flat strap along pts with outward normals
    P=[V(p) for p in pts]; rows=[]
    for i,p in enumerate(P):
        d=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized(); s=d.cross(V(nor[i])).normalized(); rows.append([p-s*w/2,p,p+s*w/2])
    o=grid(name,rows,mat,bone); solid(o,t,0); return o
def spline(keys,x):  # smooth interpolation over sorted (x,y)
    if x<=keys[0][0]: return keys[0][1]
    for (a,p),(b,q) in zip(keys,keys[1:]):
        if x<=b: t=(x-a)/(b-a); t=t*t*(3-2*t); return p+(q-p)*t
    return keys[-1][1]
