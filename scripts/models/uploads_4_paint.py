"""recolour the uploaded zombies to the game's palette: toxic green hide, dried dark blood, muted cloth; pack normal(rg)+glow(b)"""
import sys,numpy as np; from PIL import Image,ImageFilter
from paths import WORK as S; M=S+'/tex/mon/'
def load(n,sz): return np.asarray(Image.open(M+n+'.png').convert('RGBA').resize((sz,sz),Image.LANCZOS)).astype(np.float32)/255
def labs(f,ids,sz,grow=5,soft=1.2):
    a=np.load(M+f+'_lab.npy'); m=Image.fromarray((np.isin(a,ids)*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(grow)).resize((sz,sz),Image.BILINEAR).filter(ImageFilter.GaussianBlur(soft)); return np.asarray(m).astype(np.float32)[...,None]/255
def lum(c): return (c[...,:3]*np.array([.3,.59,.11])).sum(-1,keepdims=True)
def ramp(L,stops):
    xs=[s[0] for s in stops]; cs=np.array([[int(s[1][i:i+2],16)/255 for i in(0,2,4)] for s in stops]); return np.stack([np.interp(L[...,0],xs,cs[:,i]) for i in range(3)],-1)
def blood(c,k=3.2,t=.10): r=c[...,0:1]-np.maximum(c[...,1:2],c[...,2:3]); return np.clip((r-t)*k,0,1)
def mix(a,b,m): return a*(1-m)+b*m
HIDE=[(0,'070b05'),(.18,'16240f'),(.38,'2c4620'),(.6,'46692d'),(.8,'648441'),(1,'93a868')]
DARKH=[(0,'060905'),(.2,'14200e'),(.42,'27401d'),(.66,'3e5e2a'),(.85,'5a7a3c'),(1,'84995c')]
PALE=[(0,'080b06'),(.2,'1c2a14'),(.45,'41582c'),(.7,'6f8748'),(.88,'93a566'),(1,'b7be8c')]
DRY=[(0,'070303'),(.2,'1c0907'),(.5,'3d120d'),(1,'5e2117')]
def norm(l,lo,hi): return np.clip((l-lo)/(hi-lo),0,1)
def skin(c,R,lo=.03,hi=.85,keep=.18,bl=.85,g=1.0):
    L=norm(lum(c),lo,hi)**g; out=ramp(L,R); ch=c[...,:3]-lum(c); out=np.clip(out+ch*keep,0,1); ll=lum(out); out=np.clip((ll+(out-ll)*.68)*np.array([1.0,.93,.92])*.9,0,1); return mix(out,ramp(norm(lum(c),.0,.6),DRY),blood(c)*bl)
def grade(c,tint,sat,gain): l=lum(c); return np.clip((l+(c[...,:3]-l)*sat)*np.array(tint)*gain,0,1)
def dryblood(c,o,k=.8): return mix(o,ramp(norm(lum(c),0,.6),DRY),blood(c)*k)
def disc(sz,x,y,r,soft=.35):  # uv of the sheet, 0..1, y down
    yy,xx=np.mgrid[0:sz,0:sz]/sz; d=np.hypot(xx-x,yy-y)/r; return np.clip((1-d)/soft,0,1)[...,None].astype(np.float32)
def finish(name,col,alpha,nrm,glow,sz,nsz):
    # bleed colours past the island borders so mipmaps stay clean
    out=S+'/snm/'; im=Image.fromarray((np.clip(col,0,1)*255).astype(np.uint8))
    if alpha is not None:
        a=Image.fromarray((np.clip(alpha,0,1)*255).astype(np.uint8)); im=im.convert('RGBA'); im.putalpha(a); im.save(out+name+'_col.webp',quality=84,method=6,exact=True)
    else: im.save(out+name+'_col.webp',quality=84,method=6)
    n=Image.fromarray((np.clip(nrm,0,1)*255).astype(np.uint8)).resize((nsz,nsz),Image.LANCZOS); n=np.asarray(n).copy(); g=Image.fromarray((np.clip(glow,0,1)*255).astype(np.uint8)[...,0]).resize((nsz,nsz),Image.LANCZOS); n[...,2]=np.asarray(g); Image.fromarray(n).save(out+name+'_nrm.jpg',quality=86,subsampling=0); im.convert('RGB').resize((640,640)).save(S+f'/tex/p_{name}.png')
def nstr(n,k): n=n.copy(); n[...,:2]=np.clip((n[...,:2]-.5)*k+.5,0,1); return n[...,:3]
def m1(sz=1024):
    c=load('m1__file1',sz); o5=load('m1__file5',sz); al=c[...,3]; c=np.where(al[...,None]<.5,o5,c); c[...,3]=1
    out=grade(c,(.86,.84,.76),.7,.92); hair=labs('m1',[5,17,18,24,27,28,29,30,31],sz); out=mix(out,ramp(norm(lum(c),.1,.85),[(0,'0d0b08'),(.4,'3a3324'),(.75,'6e6246'),(1,'93865f')]),hair)
    sk=labs('m1',[1,3,4,14,10,7,2,6,9,13,11,12],sz); pink=np.clip((c[...,0:1]-c[...,1:2]-.14)*5,0,1)*np.clip((c[...,2:3]-c[...,1:2]-.04)*9,0,1); s=skin(c,HIDE,.05,.80,.12,.9,1.15); s=mix(s,grade(c,(.5,.42,.40),.4,.8),pink); out=mix(out,s,sk)
    shirt=labs('m1',[49,50,51,52,53,36],sz); out=mix(out,dryblood(c,grade(c,(.72,.70,.60),.45,.95),.9),shirt); trousers=labs('m1',[32,33,34,37],sz); out=mix(out,dryblood(c,grade(c,(.95,.92,.95),.6,1.25),.6),trousers)
    eye=labs('m1',[19],sz,1,.6); out=mix(out,ramp(1-disc(sz,.333,.061,.035),[(0,'fff6b0'),(.5,'e8d860'),(1,'8f8a3a')]),eye); finish('walkerA',out,al,load('m1__file3',sz)[...,:3],eye*.9,sz,512)
def m2(sz=1024):
    c=load('m2__file26',sz); al=c[...,3]; o=load('m2__file20',sz); c=np.where(al[...,None]<.5,o,c); out=grade(c,(.95,.95,1),.85,1.12); sk=labs('m2',[13,14,15,16,17],sz); s=skin(c,HIDE,.03,.72,.30,.85,1.0); out=mix(out,s,sk)
    out=dryblood(c,out,.6); jk=labs('m2',[1,2,20,21,22,23,24,25],sz); out=mix(out,grade(c,(1.25,1.12,1.0),1.0,1.35),jk); jn=labs('m2',[10],sz); out=mix(out,grade(c,(.92,.98,1.08),.8,1.15),jn)
    e=np.maximum(disc(sz,.1605,.2735,.0085),disc(sz,.2155,.2735,.0085)); out=mix(out,np.ones_like(out)*np.array([1,.93,.55]),e); finish('walkerB',out,al,load('m2__file21',sz)[...,:3],e,sz,512)
def m3(sz=1024):
    c=load('m3__file1',sz); al=c[...,3]; o=load('m3__file4',sz); c=np.where(al[...,None]<.5,o,c); out=grade(c,(.9,.92,1),.8,1.1); sk=labs('m3',[1,2,3,4,5,6,7,8,9],sz); s=skin(c,PALE,.04,.80,.10,.75,1.25); vein=blood(c,5,.12)*labs('m3',[3],sz); s=mix(s,np.array([.10,.62,.58]),vein*.9); out=mix(out,s,sk)
    sac=labs('m3',[17,30,31,32,33,34,35,18],sz); L=norm(lum(c),.05,.6); gut=ramp(L,[(0,'041210'),(.3,'0b3230'),(.6,'14766d'),(.85,'2cc4b6'),(1,'9ff5ea')]); out=mix(out,gut,sac); hollow=blood(c,4,.12)*labs('m3',[2],sz); out=mix(out,ramp(L,[(0,'03100f'),(.4,'0d4642'),(1,'1f9488')]),hollow*.8)
    eye=labs('m3',[12],sz,1,.6); out=mix(out,np.ones_like(out)*np.array([.72,1,.95]),eye); teeth=labs('m3',[13,14,15,16,20,21,22,23,24,25,26,27,28,29],sz); out=mix(out,grade(c,(.86,.82,.62),.8,1.0),teeth)
    glow=np.maximum(eye*.95,np.maximum(sac*(.04+.75*L**2.2),vein*.55)); glow=np.maximum(glow,hollow*.35*L); finish('spitter',out,al,load('m3__file2',sz)[...,:3],glow,sz,512)
def m4(sz=1024):
    c=load('m4__file1',sz); hi=c[...,0:1]-c[...,2:3]; orange=np.clip((hi-.10)*5,0,1)*np.clip((c[...,1:2]-c[...,2:3]-.03)*9,0,1); purple=np.clip((c[...,2:3]-c[...,1:2]-.035)*14,0,1)*np.clip((c[...,0:1]-c[...,1:2]-.0)*12,0,1); out=grade(c,(.95,.95,1),.7,1.0)
    body=labs('m4',[8,9,10,11,13,14,7,12],sz); s=skin(c,DARKH,.05,.78,.05,0,1.1); reds=np.clip((c[...,0:1]-c[...,1:2]*1.9-.08)*4,0,1); s=mix(s,ramp(norm(lum(c),0,.6),DRY),reds*.55); canvas=ramp(norm(lum(c),.03,.62),[(0,'0a0806'),(.35,'2c251a'),(.7,'574a34'),(1,'857454')]); out=mix(out,mix(s,canvas,np.clip(purple*1.2,0,1)*labs('m4',[10,11],sz)),body)
    head=labs('m4',[15,32,33],sz); out=mix(out,skin(c,HIDE,.03,.62,.05,.6,1.0),head); tr=labs('m4',[2,4],sz); t=dryblood(c,grade(c,(.74,.72,.62),.45,1.0),.7); out=mix(out,t,tr)
    shoe=labs('m4',[1,5],sz); out=mix(out,ramp(norm(lum(c),.05,.95),[(0,'090807'),(.5,'2f2820'),(1,'75684f')]),shoe); eye=labs('m4',[16,17],sz,1,.6); out=mix(out,np.ones_like(out)*np.array([1,.82,.35]),eye); finish('tank',out,None,load('m4__file2',sz)[...,:3],eye*.95,sz,1024)
def m5(sz=1024):
    c=load('m5__file1',sz); al=c[...,3]; o=load('m5__file7',sz); c=np.where(al[...,None]<.5,o,c); out=grade(c,(.95,.97,1),.85,1.15); sk=labs('m5',[1,2,4,5,6,15,16],sz); s=skin(c,HIDE,.05,.86,.12,0,1.35); reds=np.clip((c[...,0:1]-c[...,1:2]*1.75-.05)*4,0,1); s=mix(s,ramp(norm(lum(c),0,.6),[(0,'0a0303'),(.3,'2e0a08'),(.7,'6a1610'),(1,'8f3020')]),reds*.9); out=mix(out,s,sk)
    wood=labs('m5',[3],sz); out=mix(out,grade(c,(.62,.56,.52),.6,.9),wood); cloth=labs('m5',[29,30],sz); out=mix(out,grade(c,(.62,.42,.42),.95,.95),cloth); e=np.maximum(disc(sz,.503,.951,.012),disc(sz,.552,.951,.012))*0
    rune=load('m5__file3',sz)[...,:3].max(-1,keepdims=True); glow=np.clip(rune*1.4,0,1); out=mix(out,np.ones_like(out)*np.array([.95,.35,.12]),glow); mouth=labs('m5',[7],sz); out=mix(out,grade(c,(1.0,.5,.4),1,.9),mouth); finish('boss',out,al,load('m5__file4',sz)[...,:3],np.maximum(glow,mouth*.0),sz,1024)
globals()[sys.argv[1]](int(sys.argv[2]) if len(sys.argv)>2 else 1024)
