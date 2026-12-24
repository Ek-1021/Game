# guns1.blend -> static .snm files + atlas textures
import bpy,numpy as np; from PIL import Image,ImageFilter; from paths import WORK as S; from rigid import write
bpy.ops.wm.open_mainfile(filepath=S+'/sol/guns1.blend')
for f,n in {'pistol':['pistol'],'rifle':['rifle','rifle_mag'],'rifleDrum':['rifle','rifle_drum'],'shotgun':['shotgun'],'sniper':['sniper'],'minigun':['minigun'],'rocket':['rocket'],'flamethrower':['flamethrower'],'flamePack':['flamePack'],'rocketShell':['rocketShell']}.items(): write(f'{S}/snm/gun_{f}.snm',n)
r=lambda n,s:Image.open(f'{S}/sol/guns_{n}.png').convert('RGB').resize((s,s),Image.LANCZOS); W=Image.open(f'{S}/sol/guns_col.png').width
ao=np.asarray(Image.open(f'{S}/sol/guns_ao.png').convert('L').filter(ImageFilter.GaussianBlur(.8)).resize((W,W),Image.LANCZOS)).astype(np.float32)[...,None]/255; c=np.asarray(r('col',W)).astype(np.float32)*(.45+.55*ao); Image.fromarray(np.clip(c,0,255).astype(np.uint8)).save(S+'/snm/guns_col.webp',quality=86,method=6)
s=W//2; n=np.asarray(r('nor',s)).copy(); n[...,2]=0; Image.fromarray(n).save(S+'/snm/guns_nrm.jpg',quality=90,subsampling=0); m=np.zeros((s,s,3),np.uint8); m[...,0]=np.asarray(r('ao',s))[...,0]; m[...,1]=np.asarray(r('rough',s))[...,0]; m[...,2]=np.asarray(r('metal',s))[...,0]; Image.fromarray(m).save(S+'/snm/guns_orm.jpg',quality=78,subsampling=0)
