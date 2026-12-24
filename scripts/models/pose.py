# procedural animation: two-bone ik for legs and both hands on the rifle
import bpy,math
from mathutils import Vector as V,Matrix,Quaternion,noise
P='mixamorig:'; rad=math.radians
class Rig:
    def __init__(s,arm):
        s.a=arm; s.B={b.name.split(':')[-1]:b for b in arm.data.bones}; s.p={b.name.split(':')[-1]:b for b in arm.pose.bones}; s.rest={k:b.matrix_local.copy() for k,b in s.B.items()}; s.order=[]
        def rec(b): s.order.append(b.name.split(':')[-1]); [rec(c) for c in b.children]
        [rec(b) for b in arm.data.bones if not b.parent]
        s.head={k:b.head_local.copy() for k,b in s.B.items()}; s.par={k:(b.parent.name.split(':')[-1] if b.parent else None) for k,b in s.B.items()}
        for b in arm.pose.bones: b.rotation_mode='QUATERNION'
        for sd in('Left','Right'):  # hand frames: finger direction and palm normal at rest
            h=s.head[sd+'Hand']; mid=s.head[sd+'HandMiddle1']; d=(mid-h).normalized(); ac=(s.head[sd+'HandIndex1']-s.head[sd+'HandPinky1']).normalized(); n=d.cross(ac)*(1 if sd=='Left' else -1); n=(n-d*n.dot(d)).normalized()
            if n.z>0: n=-n
            setattr(s,sd+'H',(d,n))
    def begin(s): s.R={k:Quaternion() for k in s.order}; s.root=V((0,0,0))  # R: world-space rotation delta from rest, per bone, added on top of the parent
    def rot(s,k,ax,deg): s.R[k]=Quaternion(V(ax),rad(deg))@s.R[k]
    def fk(s):
        s.W={};s.H={}
        for k in s.order:
            p=s.par[k]
            if p is None: s.H[k]=s.head[k]+s.root; s.W[k]=s.R[k]
            else: s.H[k]=s.H[p]+s.W[p]@(s.head[k]-s.head[p]); s.W[k]=s.W[p]@s.R[k]
    def setw(s,k,Q): s.R[k]=s.W[s.par[k]].inverted()@Q; s.fk()   # set world delta
    def ik(s,a,b,c,tgt,pole):
        A=s.H[a]; l1=(s.head[b]-s.head[a]).length; l2=(s.head[c]-s.head[b]).length; d=tgt-A; L=min(d.length,(l1+l2)*.998); u=d.normalized(); pv=(pole-u*pole.dot(u)).normalized(); x=(l1*l1-l2*l2+L*L)/(2*L); y=math.sqrt(max(0,l1*l1-x*x)); mid=A+u*x+pv*y; end=A+u*L
        def aim(k,frm,to,rp,wp):  # rotate rest frame (direction, pole) to world frame
            def fr(d,p): d=d.normalized(); p=(p-d*p.dot(d)).normalized(); return Matrix((d,p,d.cross(p))).transposed()
            s.setw(k,(fr(to,wp)@fr(frm,rp).inverted()).to_quaternion())
        r1,r2=s.head[b]-s.head[a],s.head[c]-s.head[b]; bend=(r1.normalized()-r2.normalized()); rp=(bend if bend.length>.02 else V(pole))
        aim(a,r1,mid-A,rp,pv); aim(b,r2,end-mid,rp,pv); return end
    def hand(s,sd,d,n):  # orient a hand: finger direction d, palm normal n (world)
        r,q=getattr(s,sd+'H'); fr=lambda d,p:Matrix((d.normalized(),(p-d.normalized()*p.dot(d.normalized())).normalized(),d.normalized().cross((p-d.normalized()*p.dot(d.normalized())).normalized()))).transposed(); s.setw(sd+'Hand',(fr(d,n)@fr(r,q).inverted()).to_quaternion())
        f=sd+'ForeArm'; ax=(s.H[sd+'Hand']-s.H[f]).normalized(); q0=s.W[f].inverted()@s.W[sd+'Hand']; w0=s.W[sd+'Hand'].copy(); rel=s.W[sd+'Hand']@s.W[f].inverted(); tw=2*math.atan2(V((rel.x,rel.y,rel.z)).dot(ax),rel.w); tw=(tw+math.pi)%(2*math.pi)-math.pi; s.setw(f,Quaternion(ax,tw*.55)@s.W[f]); s.setw(sd+'Hand',w0)
    def curl(s,sd,f,degs,side=0):
        for i,g in enumerate(degs):
            k=f'{sd}Hand{f}{i+1}'; dr=(s.B[k].tail_local-s.B[k].head_local).normalized(); n=getattr(s,sd+'H')[1]; ax=dr.cross(n).normalized(); s.R[k]=Quaternion(ax,rad(g))@s.R[k]
    def apply(s,f=None):
        s.fk()
        for k in s.order:
            rm=s.rest[k]; q=rm.to_quaternion(); pb=s.p[k]; pb.rotation_quaternion=q.inverted()@s.R[k]@q
            if s.par[k] is None: pb.location=rm.to_3x3().inverted()@s.root
            if f is not None:
                pb.keyframe_insert('rotation_quaternion',frame=f)
                if s.par[k] is None: pb.keyframe_insert('location',frame=f)
# rifle frame: local -y forward, z up. returns world matrix from muzzle direction (yaw, pitch deg), roll and grip position
def gunm(pos,yaw=0,pitch=0,roll=0): return Matrix.Translation(pos)@Matrix.Rotation(rad(yaw),4,'Z')@Matrix.Rotation(rad(-pitch),4,'X')@Matrix.Rotation(rad(roll),4,'Y')
def hold(r,G,lh=1.0):
    R3=G.to_3x3(); g=G@V((0,.012,-.070))      # right hand round the pistol grip
    d=(R3@V((.10,-1,-.42))).normalized(); n=(R3@V((1,.12,0))).normalized(); wr=g-d*.082-n*.026+R3@V((0,0,.012))
    r.ik('RightArm','RightForeArm','RightHand',wr,V((-.55,.35,-1))); r.hand('Right',d,n)
    r.curl('Right','Index',(18,22,14)); [r.curl('Right',f,(58,66,42)) for f in('Middle','Ring','Pinky')]; r.curl('Right','Thumb',(8,18,24))
    q=G@V((0,-.350,-.045)); d2=(R3@V((-.42,-1,.10))).normalized(); n2=(R3@V((-.55,.05,.85))).normalized(); wl=q-d2*.090-n2*.030+R3@V((.018,0,-.004))
    r.ik('LeftArm','LeftForeArm','LeftHand',wl,V((.50,.20,-1))); r.hand('Left',d2,n2); [r.curl('Left',f,(48,58,38)) for f in('Index','Middle','Ring','Pinky')]; r.curl('Left','Thumb',(6,14,20))
def legs(r,foot):  # foot: side -> (offset from rest ankle, pitch deg, yaw deg)
    for sd,(o,pit,yaw) in foot.items():
        s=1 if sd=='Left' else -1; t=r.head[sd+'Foot']+V(o); r.ik(sd+'UpLeg',sd+'Leg',sd+'Foot',t,V((.16*s,-1,0))); r.setw(sd+'Foot',Quaternion(V((0,0,1)),rad(yaw))@Quaternion(V((1,0,0)),rad(pit)))
def cyc(t): return math.sin(2*math.pi*t),math.cos(2*math.pi*t)
def stand(r,t,aim):  # t 0..1 breathing loop, aim 0 low ready .. 1 shouldered
    b,_=cyc(t); r.begin(); r.root=V((-.012+.004*b,.012,-.050+.004*b)); r.rot('Hips',(0,0,1),-24); r.rot('Hips',(1,0,0),3); r.rot('Spine',(1,0,0),4+.8*b); r.rot('Spine1',(1,0,0),5+1.0*b); r.rot('Spine2',(1,0,0),1+4*aim); r.rot('Spine2',(0,0,1),6); r.rot('LeftShoulder',(0,1,0),-6*aim); r.rot('RightShoulder',(0,1,0),8*aim); r.fk()
    r.rot('Neck',(0,0,1),9); r.rot('Head',(0,0,1),9); r.rot('Neck',(1,0,0),-4+4*aim); r.rot('Head',(1,0,0),-6+5*aim+.6*b); r.rot('Head',(0,1,0),-9*aim); r.fk()
    legs(r,{'Left':((-.045,-.170,0),0,6),'Right':((.02,.150,0),0,-38)})
    lo=gunm(V((-.105,-.245,1.205+.006*b)),14,-34,-8); hi=gunm(V((-.092,-.300,1.505+.004*b)),0,0,0); q=lo.to_quaternion().slerp(hi.to_quaternion(),aim); G=Matrix.Translation(lo.translation.lerp(hi.translation,aim))@q.to_matrix().to_4x4(); hold(r,G); return G
def walk(r,t,run=0):  # t 0..1 one full stride
    s,c=cyc(t); s2,c2=cyc(2*t); r.begin(); st=.30+.24*run; lift=.10+.13*run; r.root=V((.018*s,0,-.040-.03*run+(.014+.016*run)*c2)); r.rot('Hips',(0,0,1),-9*c*(1+.3*run)); r.rot('Hips',(0,1,0),2.4*s); r.rot('Spine',(1,0,0),6+7*run); r.rot('Spine1',(1,0,0),5+4*run); r.rot('Spine2',(0,0,1),9*c); r.rot('Spine',(0,1,0),-2*s); r.fk(); r.rot('Neck',(1,0,0),-5-5*run); r.rot('Head',(1,0,0),-4-5*run); r.fk()
    f={}
    for sd,ph in(('Left',0),('Right',.5)):
        u=(t+ph)%1; duty=.60-.18*run
        if u<duty: k=u/duty; y=-st+2*st*k; z=0; pit=(14*(1-k/.15) if k<.15 else 0) if k<.6 else -34*((k-.6)/.4)**1.5; z=.055*((k-.6)/.4)**1.5 if k>.6 else 0
        else: k=(u-duty)/(1-duty); e=k*k*(3-2*k); y=st-2*st*e; z=.055*(1-k)**2+lift*math.sin(math.pi*k)**1.1*(1-.35*k); pit=-34*(1-k)**1.2+14*k**2
        f[sd]=((-.055*(1 if sd=='Left' else -1),y,z),pit,0)
    legs(r,f); G=gunm(V((-.095+.010*s,-.250+.006*c2,1.215+.010*c2-.02*run)),18+3*s,-30+2*c2,-10+2*s); hold(r,G); return G
def fire(r,t):  # four shots per loop: sharp kick, soft return
    u=(t*4)%1; k=math.exp(-u*5)*(1-math.exp(-u*60)); stand(r,.25,1); r.rot('Spine2',(1,0,0),-1.6*k); r.rot('Head',(1,0,0),1.2*k); r.fk(); G=gunm(V((-.092,-.300+.020*k,1.505+.004+.004*k)),.5*k,1.5*k,0); hold(r,G); return G
CL={'Fire':(fire,24),'Idle':(lambda r,t:stand(r,t,0),75),'Aim':(lambda r,t:stand(r,t,1),75),'Walk':(lambda r,t:walk(r,t,0),30),'Run':(lambda r,t:walk(r,t,1),20)}
