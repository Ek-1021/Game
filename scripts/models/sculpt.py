"""vertex-level sculpting helpers on numpy arrays (blender space: z up, front -y, his left +x)"""
import bpy,bmesh,math,numpy as np
from mathutils import Vector as V,Matrix
from mathutils.bvhtree import BVHTree
_R=np.random.RandomState(5).rand(64,64,64).astype(np.float32)
def vnoise(p,f,seed=0):
    q=p*f+seed*13.7+100; i=np.floor(q).astype(int); t=q-i; t=t*t*(3-2*t); o=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1): o=o+_R[(i[:,0]+a)&63,(i[:,1]+b)&63,(i[:,2]+c)&63]*(t[:,0] if a else 1-t[:,0])*(t[:,1] if b else 1-t[:,1])*(t[:,2] if c else 1-t[:,2])
    return o
def fbm(p,f,n=4,seed=0): s=0;a=1;k=0
def fbm(p,f,n=4,seed=0):
    s=0;a=1;k=0
    for j in range(n): s=s+vnoise(p,f*2**j,seed+j)*a; k+=a; a*=.5
    return s/k
def ridge(p,f,n=3,seed=0): return 1-np.abs(fbm(p,f,n,seed)*2-1)*2.2
def ss(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def bell(x,c,w): return np.exp(-((x-c)/w)**2)
def lerp(a,b,t): return a+(b-a)*t
class Body:
    def __init__(s,o,arm,levels=1):
        s.o=o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; o.modifiers.clear()
        if levels: m=o.modifiers.new('s','SUBSURF'); m.levels=levels; m.render_levels=levels; bpy.ops.object.modifier_apply(modifier='s')
        s.me=o.data; n=len(s.me.vertices); s.p=np.empty(n*3,np.float32); s.me.vertices.foreach_get('co',s.p); s.p=s.p.reshape(-1,3).astype(np.float64); s.gn=[g.name.split(':')[-1] for g in o.vertex_groups]; s.J={b.name.split(':')[-1]:(np.array(b.head_local),np.array(b.tail_local)) for b in arm.data.bones}
        s.W={g:np.zeros(n,np.float32) for g in s.gn}
        for v in s.me.vertices:
            for g in v.groups: s.W[s.gn[g.group]][v.index]=g.weight
        B=[g.name.split(':')[-1] for g in o.vertex_groups if g.name.startswith('mixamorig')]; t=sum(s.W[g] for g in B); 
        for g in B: s.W[g]=s.W[g]/np.maximum(t,1e-4)
        s.norm()
    def w(s,*ns): return sum((s.W[n] for n in ns if n in s.W),np.zeros(len(s.p)))
    def norm(s): s.push(); s.me.update(); a=np.empty(len(s.p)*3,np.float32); s.me.vertices.foreach_get('normal',a); s.n=a.reshape(-1,3).astype(np.float64); return s.n
    def push(s): s.me.vertices.foreach_set('co',s.p.astype(np.float32).ravel()); s.me.update()
    def disp(s,h): s.p=s.p+s.n*np.asarray(h)[:,None]
    def smooth(s,mask,it=3,k=.5):
        E=np.empty(len(s.me.edges)*2,np.int32); s.me.edges.foreach_get('vertices',E); E=E.reshape(-1,2); n=len(s.p); d=np.bincount(E.ravel(),minlength=n)[:,None]
        for _ in range(it):
            a=np.zeros((n,3)); np.add.at(a,E[:,0],s.p[E[:,1]]); np.add.at(a,E[:,1],s.p[E[:,0]]); s.p=s.p+(a/np.maximum(d,1)-s.p)*k*mask[:,None]
    def thin(s,a,b,groups,prof):   # shrink round the bone a->b; prof: (t, scale)
        d=b-a; L=np.linalg.norm(d); u=d/L; t=(s.p-a)@u/L; r=s.p-a-np.outer((s.p-a)@u,u); k=np.interp(t,[x[0] for x in prof],[x[1] for x in prof]); s.p=s.p-r*((1-k)*s.w(*groups))[:,None]; return t
    def attr(s,name,v):
        a=s.me.attributes.get(name) or s.me.attributes.new(name,'FLOAT','POINT'); a.data.foreach_set('value',np.asarray(v,np.float32))
def mesh(name,vs,fs,mat,group=None,smooth=True):
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in vs],[],fs); me.validate(); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); o['mat']=mat
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth=smooth
    if group: g=o.vertex_groups.new(name=group); g.add(range(len(vs)),1,'REPLACE')
    return o
def horn(name,p,d,bend,L,r,mat,group,seg=6,rings=4,flat=1.0,v0=0):   # curved tapering spike from p along d, curling toward bend
    p,d,b=V(p),V(d).normalized(),V(bend); b=(b-d*b.dot(d)); b=b.normalized() if b.length>1e-6 else d.orthogonal().normalized(); vs=[]; fs=[]
    for i in range(rings):
        t=i/rings; a=t*.95; c=p+d*(L*math.sin(a)/.95)+b*(L*(1-math.cos(a))/.95); tan=(d*math.cos(a)+b*math.sin(a)); n=(b*math.cos(a)-d*math.sin(a)); s=tan.cross(n); rr=r*(1-t)**.75
        for k in range(seg): q=2*math.pi*k/seg; vs.append(c+n*(math.cos(q)*rr)+s*(math.sin(q)*rr*flat))
    vs.append(p+d*(L*math.sin(.95)/.95)+b*(L*(1-math.cos(.95))/.95))
    for i in range(rings-1):
        for k in range(seg): j=(k+1)%seg; fs.append((i*seg+k,i*seg+j,(i+1)*seg+j,(i+1)*seg+k))
    for k in range(seg): fs.append(((rings-1)*seg+k,(rings-1)*seg+(k+1)%seg,len(vs)-1))
    o=mesh(name,vs,fs,mat,group); a=o.data.attributes.new('tip','FLOAT','POINT'); a.data.foreach_set('value',[min(1,(i//seg)/rings) for i in range(len(vs)-1)]+[1.0]); return o
def tree(objs):
    vs=[];fs=[]
    for o in objs: b=len(vs); vs+=[o.matrix_world@v.co for v in o.data.vertices]; fs+=[[b+i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(vs,fs)
