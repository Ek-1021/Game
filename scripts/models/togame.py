"""Mixamo-boned blend -> .snm (game skinned model).
bind-pose mesh is kept; every game part gets a 3x4 bind matrix that takes it to the part's own rest frame (limb hanging along -y)."""
import bpy,sys,json,struct,math,numpy as np
from mathutils import Vector as V,Matrix,Quaternion
from paths import WORK as S
G=Matrix(((1,0,0),(0,0,1),(0,-1,0)))   # blender -> game axes (x, z, -y)
CORE={'Hips':{'pelvis':1},'Spine':{'pelvis':.45,'torso':.55},'Spine1':{'torso':1},'Spine2':{'torso':1},'Neck':{'torso':.45,'head':.55},'Head':{'head':1}}
def partmap(name,extra):
    n=name.split(':')[-1]
    if n in extra: return extra[n]
    if n in CORE: return CORE[n]
    for sd,s in(('Left','L'),('Right','R')):
        if n.startswith(sd):
            r=n[len(sd):]
            if r=='Shoulder': return {'torso':.72,'upperArm'+s:.28}
            if r=='Arm' or r.startswith('ArmTwist') : return {'upperArm'+s:1}
            if r.startswith('ForeArm'): return {'forearm'+s:1}
            if r.startswith('Hand'): return {'hand'+s:1}
            if r=='UpLeg': return {'thigh'+s:1}
            if r=='Leg': return {'shin'+s:1}
            if r.startswith(('Foot','Toe')): return {'foot'+s:1}
    return None
PARENT={'pelvis':None,'torso':'pelvis','head':'torso','upperArmR':'torso','forearmR':'upperArmR','upperArmL':'torso','forearmL':'upperArmL','handR':'forearmR','handL':'forearmL','thighR':'pelvis','shinR':'thighR','thighL':'pelvis','shinL':'thighL','footR':'shinR','footL':'shinL','jaw':'head','sac':'torso','belly':'torso'}
WALK=['pelvis','torso','head','upperArmR','forearmR','upperArmL','forearmL','thighR','shinR','thighL','shinL','handR','handL','footR','footL']
SURV=['pelvis','torso','head','upperArmR','forearmR','handR','upperArmL','forearmL','handL','thighR','shinR','thighL','shinL','footR','footL']
def minrot(d,to=V((0,-1,0))): return d.normalized().rotation_difference(to).to_matrix()
def export(out,arm,meshes,parts,height=None,scale=None,lods=(4500,2000),extra={},pivots={},fit=None,handq=None,pre=None,groups=None,maxw=4):
    vl=bpy.context.view_layer; pn=lambda n:next((b for b in arm.data.bones if b.name.split(':')[-1]==n),None); MA=arm.matrix_world
    H=lambda n:G@(MA@pn(n).head_local)
    zs=[(o.matrix_world@v.co).z for o in meshes for v in o.data.vertices]; k=scale or height/(max(zs)-min(zs)); z0=min(zs)
    off=V((0,-z0,0)); J=lambda n:(H(n)+off)*k
    # joints of the bind pose (model space, scaled)
    h={'pelvis':J('Hips'),'torso':J('Spine'),'head':J('Neck')}
    for sd,s in(('Left','L'),('Right','R')):
        h.update({'upperArm'+s:J(sd+'Arm'),'forearm'+s:J(sd+'ForeArm'),'hand'+s:J(sd+'Hand'),'thigh'+s:J(sd+'UpLeg'),'shin'+s:J(sd+'Leg'),'foot'+s:J(sd+'Foot')})
    for n,p in pivots.items(): h[n]=V(p)
    lin={p:Matrix.Identity(3) for p in parts}; rest={}
    for s in 'LR':
        a,f,w=h['upperArm'+s],h['forearm'+s],h['hand'+s]; t,kn,an=h['thigh'+s],h['shin'+s],h['foot'+s]
        l=[(f-a).length,(w-f).length,(kn-t).length,(an-kn).length]; tl=list(l)
        if fit: tl[0],tl[1]=fit['upper'],fit['fore']
        def bone(d,L0,L1): R=minrot(d); return Matrix.Diagonal((1,L1/L0,1))@R
        lin['upperArm'+s]=bone(f-a,l[0],tl[0]); lin['forearm'+s]=bone(w-f,l[1],tl[1]); lin['thigh'+s]=bone(kn-t,l[2],l[2]); lin['shin'+s]=bone(an-kn,l[3],l[3])
        lin['hand'+s]=(handq[s] if handq else minrot(w-f)); lin['foot'+s]=Matrix.Identity(3)
        rest['upperArm'+s]=a.copy(); rest['forearm'+s]=a+V((0,-tl[0],0)); rest['hand'+s]=a+V((0,-tl[0]-tl[1],0))
        rest['thigh'+s]=t.copy(); rest['shin'+s]=t+V((0,-l[2],0)); rest['foot'+s]=t+V((0,-l[2]-l[3],0))
    for p in parts: rest.setdefault(p,h[p].copy())
    if fit: 
        for p,v in fit['rest'].items(): rest[p]=V(v); 
        for s,x in(('R',-1),('L',1)):
            a=V((fit['shoulder'][0]*x,fit['shoulder'][1],fit['shoulder'][2])); rest['upperArm'+s]=a; rest['forearm'+s]=a+V((0,-fit['upper'],0)); rest['hand'+s]=a+V((0,-fit['upper']-fit['fore'],0))
    # feet flat on the ground: lift everything by what straightening the legs lost
    dy=h['footL'].y-rest['footL'].y
    if not fit:
        for p in parts: rest[p]=rest[p]+V((0,dy,0))
    P=[]
    for p in parts:
        par=PARENT[p]; piv=rest[p]-(rest[par] if par else V((0,0,0))); L=lin[p]; t=-(L@h[p]); b=[L[r][c] for r in range(3) for c in range(3)]
        P.append({'name':p,'parent':parts.index(par) if par else -1,'pivot':[round(v,5) for v in piv],'bind':[round(v,6) for v in(L[0][0],L[0][1],L[0][2],t.x,L[1][0],L[1][1],L[1][2],t.y,L[2][0],L[2][1],L[2][2],t.z)]})
    head={'format':1,'parts':P,'rest':{p:[round(v,4) for v in rest[p]] for p in parts},'lods':[]}; blob=bytearray(); bbox=None
    for li,T in enumerate(lods):
        obs=[]
        for o in meshes:
            c=o.copy(); c.data=o.data.copy(); bpy.context.scene.collection.objects.link(c); c.modifiers.clear(); obs.append(c)
        tot=sum(len(p.vertices)-2 for o in obs for p in o.data.polygons)
        V0=[];N0=[];U0=[];W0=[];I0=[];F0=[]; base=0
        for o in obs:
            n=sum(len(p.vertices)-2 for p in o.data.polygons)
            if tot>T:
                bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); vl.objects.active=o; m=o.modifiers.new('d','DECIMATE'); m.ratio=T/tot; m.use_collapse_triangulate=True; bpy.ops.object.modifier_apply(modifier='d')
            me=o.data; me.calc_loop_triangles(); uv=me.uv_layers[0].data; MW=o.matrix_world; NM=MW.to_3x3().inverted().transposed(); vg=[partmap(g.name,extra) for g in o.vertex_groups]; seen={}
            wv=[]
            for v in me.vertices:
                w={}
                for e in v.groups:
                    m_=vg[e.group]
                    if m_:
                        for p,f in m_.items(): 
                            if p in parts: w[p]=w.get(p,0)+e.weight*f
                if not w: w={'pelvis':1}
                w=sorted(w.items(),key=lambda x:-x[1])[:maxw]; s_=sum(x[1] for x in w); wv.append([(parts.index(p),x/s_) for p,x in w if x/s_>.004])
            pv=[(G@(MW@v.co)+off)*k for v in me.vertices]; cn=me.corner_normals; idx=[]
            for t in me.loop_triangles:
                for l,vi in zip(t.loops,t.vertices):
                    nn=(G@(NM@V(cn[l].vector))).normalized(); u=uv[l].uv; key=(vi,round(nn.x,2),round(nn.y,2),round(nn.z,2),round(u.x,4),round(u.y,4))
                    if key not in seen: seen[key]=base+len(seen); V0.append(pv[vi][:]); N0.append(nn[:]); U0.append((u.x,1-u.y)); W0.append(wv[vi]); F0.append((o.name.split('.')[0],vi))
                    idx.append(seen[key])
            base=len(V0); I0+=idx; bpy.data.objects.remove(o)
        X=np.array(V0,np.float32); 
        if bbox is None: lo,hi=X.min(0),X.max(0); bbox=(lo,hi); head['min']=[float(round(v,5)) for v in lo]; head['max']=[float(round(v,5)) for v in hi]
        lo,hi=[np.array(head[q],np.float32) for q in('min','max')]
        q=np.clip(np.round((X-lo)/(hi-lo)*65535),0,65535).astype(np.uint16); q=np.concatenate([q,np.zeros((len(q),1),np.uint16)],1)
        nn=np.concatenate([np.clip(np.round(np.array(N0)*127),-127,127),np.zeros((len(N0),1))],1).astype(np.int8)
        U=np.array(U0,np.float32); U=np.where((U<0)|(U>1),U%1.0,U); uu=np.round(U*65535).astype(np.uint16)
        si=np.zeros((len(W0),4),np.uint8); sw=np.zeros((len(W0),4),np.uint8)
        for i,w in enumerate(W0):
            ws=[int(round(x*255)) for _,x in w]; ws[0]+=255-sum(ws)
            for j,(p,_) in enumerate(w): si[i,j]=p; sw[i,j]=ws[j]
        ind=np.array(I0,np.uint16 if len(X)<65536 else np.uint32); L={'vertices':len(X),'indices':len(ind),'wide':bool(ind.dtype==np.uint32)}
        def put(name,a):
            while len(blob)%4: blob.append(0)
            L[name]=len(blob); blob.extend(a.tobytes())
        put('position',q); put('normal',nn); put('uv',uu); put('skinIndex',si); put('skinWeight',sw); put('index',ind)
        if groups: L['groups']=groups(I0,F0)
        head['lods'].append(L); print('LOD',out.split('/')[-1],li,'tris',len(ind)//3,'verts',len(X))
    j=json.dumps(head,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    open(out,'wb').write(b'SNM1'+struct.pack('<I',len(j))+j+bytes(blob)); print('SNM',out,8+len(j)+len(blob),{p:head['rest'][p] for p in('pelvis','torso','head','upperArmR','forearmR','handR','thighR','shinR','footR')}); return head
