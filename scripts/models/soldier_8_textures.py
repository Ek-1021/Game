# soldier atlas for the game: bake on top (4/5), eyes brows hair lashes in the strip below; col webp with alpha, nrm(rg)+glow, orm
import glob; from PIL import Image,ImageChops,ImageFilter,ImageEnhance; import numpy as np
from paths import WORK; S=WORK+'/'; D=S+'mh/data/'; Image.MAX_IMAGE_PIXELS=None; O=S+'snm/'
def strip(W):
    q=W//4; out=Image.new('RGBA',(W,q))
    for i,(p,t) in enumerate((('eyes/materials/grey_eye.png',(.78,.74,.70)),('eyebrows/eyebrow001/eyebrow001.png',(.38,.32,.28)),('hair/short02/short02_diffuse.png',(.46,.38,.32)),(glob.glob(D+'eyelashes/eyelashes02/*.png')[0].replace(D,''),(.5,.5,.5)))):
        im=Image.open(D+p).convert('RGBA').resize((q,q),Image.LANCZOS); a=im.split()[3]; k=[Image.new('L',(q,q),round(255*(v**(1/2.2)))) for v in t]; rgb=ImageChops.multiply(im.convert('RGB'),Image.merge('RGB',k))
        if i==0: a=Image.new('L',(q,q),255)
        rgb.putalpha(a); out.paste(rgb,(i*q,0))
    return out
r=lambda n:Image.open(f'{S}sol/soldier_{n}.png')
W=1536; H=W*5//4
ao=r('ao').convert('L').filter(ImageFilter.GaussianBlur(1.2)).resize((W,W),Image.LANCZOS)
c=np.asarray(r('col').convert('RGB').resize((W,W),Image.LANCZOS)).astype(np.float32)/255; a=np.asarray(ao).astype(np.float32)[...,None]/255
c=c*(.45+.55*a)                                                     # contact shade kept in the colour: the game has no ambient occlusion map pass on weak phones
im=Image.new('RGBA',(W,H)); b=Image.fromarray((np.clip(c,0,1)*255).astype(np.uint8)).convert('RGBA'); im.paste(b,(0,0)); im.paste(strip(W),(0,W)); im.save(O+'soldier_col.webp',quality=86,method=6,exact=True)
w=1024; h=w*5//4; n=np.asarray(r('nor').convert('RGB').resize((w,w),Image.LANCZOS)).copy(); n[...,2]=0; full=np.zeros((h,w,3),np.uint8); full[...,:2]=128; full[:w]=n; Image.fromarray(full).save(O+'soldier_nrm.jpg',quality=90,subsampling=0)
w=512; h=w*5//4; m=np.zeros((h,w,3),np.uint8); m[:]=(255,190,0); m[:w,:,0]=np.asarray(ao.resize((w,w))); m[:w,:,1]=np.asarray(r('rough').convert('L').resize((w,w),Image.LANCZOS)); m[:w,:,2]=np.asarray(r('metal').convert('L').resize((w,w),Image.LANCZOS)); m[w:,:w//4,1]=70; Image.fromarray(m).save(O+'soldier_orm.jpg',quality=88,subsampling=0)
