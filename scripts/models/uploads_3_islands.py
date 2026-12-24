import bpy,sys,numpy as np; from PIL import Image,ImageDraw
from paths import WORK as S; BASE={'m1':'file1','m2':'file26','m3':'file1','m4':'file1','m5':'file1'}
for f in BASE:
    bpy.ops.wm.open_mainfile(filepath=S+f'/sol/{f}.blend'); N=1024; lab=Image.new('I',(N,N),0); d=ImageDraw.Draw(lab); cnt=0; info=[]
    for o in bpy.data.objects:
        if o.type!='MESH': continue
        me=o.data; uv=me.uv_layers[0].data; key={}; par=list(range(len(me.polygons)))
        def fi(a):
            while par[a]!=a: par[a]=par[par[a]]; a=par[a]
            return a
        for p in me.polygons:
            for l in p.loop_indices:
                k=(round(uv[l].uv.x,4),round(uv[l].uv.y,4)); 
                if k in key: par[fi(p.index)]=fi(key[k])
                else: key[k]=p.index
        g={}; [g.setdefault(fi(p.index),[]).append(p) for p in me.polygons]
        for ps in g.values():
            cnt+=1; pts=[]
            for p in ps:
                q=[(uv[l].uv.x*N,(1-uv[l].uv.y)*N) for l in p.loop_indices]; pts+=q; d.polygon(q,fill=cnt,outline=cnt)
            c=np.mean(pts,0); vg={}
            for p in ps[:50]:
                for v in p.vertices:
                    for e in me.vertices[v].groups: n=o.vertex_groups[e.group].name.split(':')[-1]; vg[n]=vg.get(n,0)+e.weight
            info.append((cnt,o.name,len(ps),max(vg,key=vg.get) if vg else '',c))
    np.save(f'{S}/tex/mon/{f}_lab.npy',np.array(lab,dtype=np.int32)); im=Image.open(f'{S}/tex/mon/{f}__{BASE[f]}.png').convert('RGB').resize((N,N)); d=ImageDraw.Draw(im)
    for c,n,k,b,p in info:
        if k>=6: d.text((p[0]-6,p[1]-5),str(c),fill=(0,255,255),stroke_width=2,stroke_fill=(0,0,0),font_size=20)
    im.save(f'{S}/tex/{f}_isl.png'); print('I',f,'; '.join(f'{c}:{b}({k})' for c,n,k,b,p in info if k>=6))
