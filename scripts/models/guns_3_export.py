# guns1.blend -> static .snm files + atlas textures
import sys,os,json,struct; import bpy,numpy as np; from PIL import Image,ImageFilter; from paths import WORK as S
bpy.ops.wm.open_mainfile(filepath=S+'/sol/guns1.blend')
def write(out,names):
    seen={};P=[];N=[];U=[];I=[]
    for n in names:
        me=bpy.data.objects[n].data; me.calc_loop_triangles(); cn=me.corner_normals; uv=me.uv_layers[0].data
        for t in me.loop_triangles:
            for l,vi in zip(t.loops,t.vertices):
                c=me.vertices[vi].co; q=cn[l].vector; u=uv[l].uv; k=(n,vi,round(q.x,2),round(q.y,2),round(q.z,2),round(u.x,4),round(u.y,4))
                if k not in seen: seen[k]=len(P); P.append((c.x,c.z,-c.y)); N.append((q.x,q.z,-q.y,0)); U.append((u.x,1-u.y))
                I.append(seen[k])
    X=np.array(P,np.float32); lo,hi=X.min(0),X.max(0); blob=bytearray(); L={'vertices':len(X),'indices':len(I),'wide':False}
    def put(name,a):
        while len(blob)%4: blob.append(0)
        L[name]=len(blob); blob.extend(a.tobytes())
    q=np.clip(np.round((X-lo)/(hi-lo)*65535),0,65535).astype(np.uint16); put('position',np.concatenate([q,np.zeros((len(q),1),np.uint16)],1)); put('normal',np.clip(np.round(np.array(N)*127),-127,127).astype(np.int8)); put('uv',np.round(np.clip(np.array(U),0,1)*65535).astype(np.uint16)); put('index',np.array(I,np.uint16))
    j=json.dumps({'format':1,'parts':[],'min':[float(round(v,5)) for v in lo],'max':[float(round(v,5)) for v in hi],'lods':[L]},separators=(',',':')).encode(); j+=b' '*(-len(j)%4); open(out,'wb').write(b'SNM1'+struct.pack('<I',len(j))+j+bytes(blob)); print(os.path.basename(out),len(I)//3,'tris',len(X),'verts',(8+len(j)+len(blob))//1024,'KB',[round(float(v),3) for v in(*lo,*hi)])
for f,n in {'pistol':['pistol'],'rifle':['rifle','rifle_mag'],'rifleDrum':['rifle','rifle_drum'],'shotgun':['shotgun'],'sniper':['sniper'],'minigun':['minigun'],'rocket':['rocket'],'flamethrower':['flamethrower'],'flamePack':['flamePack'],'rocketShell':['rocketShell']}.items(): write(f'{S}/snm/gun_{f}.snm',n)
r=lambda n,s:Image.open(f'{S}/sol/guns_{n}.png').convert('RGB').resize((s,s),Image.LANCZOS); W=Image.open(f'{S}/sol/guns_col.png').width
ao=np.asarray(Image.open(f'{S}/sol/guns_ao.png').convert('L').filter(ImageFilter.GaussianBlur(.8)).resize((W,W),Image.LANCZOS)).astype(np.float32)[...,None]/255; c=np.asarray(r('col',W)).astype(np.float32)*(.45+.55*ao); Image.fromarray(np.clip(c,0,255).astype(np.uint8)).save(S+'/snm/guns_col.webp',quality=86,method=6)
s=W//2; n=np.asarray(r('nor',s)).copy(); n[...,2]=0; Image.fromarray(n).save(S+'/snm/guns_nrm.jpg',quality=90,subsampling=0); m=np.zeros((s,s,3),np.uint8); m[...,0]=np.asarray(r('ao',s))[...,0]; m[...,1]=np.asarray(r('rough',s))[...,0]; m[...,2]=np.asarray(r('metal',s))[...,0]; Image.fromarray(m).save(S+'/snm/guns_orm.jpg',quality=78,subsampling=0)
