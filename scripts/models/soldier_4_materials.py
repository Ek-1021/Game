# stage 4: procedural, bakeable materials on everything -> mat.blend
import bpy,sys,math
from mathutils import Matrix
from paths import WORK as S; bpy.ops.wm.open_mainfile(filepath=S+'/sol/gear.blend')
for o in bpy.data.objects:   # metric uv for weaves
    if 'mat' in o and o.type=='MESH':
        me=o.data; u=me.uv_layers.get('Metric') or me.uv_layers.new(name='Metric')
        for p in me.polygons:
            n=p.normal; ax=max(range(3),key=lambda i:abs(n[i])); a,b=((1,2),(0,2),(0,1))[ax]
            for l in p.loop_indices: c=me.vertices[me.loops[l].vertex_index].co; u.data[l].uv=(c[a],c[b])
class N:  # tiny node dsl
    def __init__(s,m): m.use_nodes=True; s.t=m.node_tree; s.p=s.t.nodes['Principled BSDF']; s.c=None
    def n(s,t,**k):
        x=s.t.nodes.new('ShaderNode'+t)
        for a,b in k.items(): setattr(x,a,b)
        return x
    def set(s,i,v):
        if hasattr(v,'node') or hasattr(v,'is_output'): s.t.links.new(v,i)
        elif isinstance(v,tuple) and len(v)==3 and i.type=='RGBA': i.default_value=(*v,1)
        else: i.default_value=v
    def math(s,op,a,b=0,c=0,clamp=False):
        x=s.n('Math',operation=op,use_clamp=clamp)
        for i,v in zip(x.inputs,(a,b,c)): s.set(i,v)
        return x.outputs[0]
    def mix(s,f,a,b,mode='MIX'):
        x=s.n('Mix',data_type='RGBA',blend_type=mode,clamp_factor=True); I=[i for i in x.inputs if i.enabled]; s.set(I[0],f); s.set(I[1],a); s.set(I[2],b); return [o for o in x.outputs if o.enabled][0]
    def obj(s):
        if not s.c: s.c=s.n('TexCoord').outputs['Object']
        return s.c
    def noise(s,scale,det=3,rough=.55,vec=None,dist=0): x=s.n('TexNoise'); s.set(x.inputs['Vector'],vec or s.obj()); x.inputs['Scale'].default_value=scale; x.inputs['Detail'].default_value=det; x.inputs['Roughness'].default_value=rough; x.inputs['Distortion'].default_value=dist; return x.outputs[0]
    def step(s,v,a,b): x=s.n('MapRange',interpolation_type='SMOOTHSTEP'); s.set(x.inputs[0],v); x.inputs[1].default_value=a; x.inputs[2].default_value=b; return x.outputs[0]
    def xyz(s,v): x=s.n('SeparateXYZ'); s.set(x.inputs[0],v); return x.outputs
    def ao(s,d=.03): x=s.n('AmbientOcclusion',samples=6); x.inputs['Distance'].default_value=d; return x.outputs['AO']
    def edge(s,r=.004):
        b=s.n('Bevel',samples=6); b.inputs[0].default_value=r; g=s.n('NewGeometry'); d=s.n('VectorMath',operation='DOT_PRODUCT'); s.set(d.inputs[0],b.outputs[0]); s.set(d.inputs[1],g.outputs['Normal']); return s.math('SUBTRACT',1,d.outputs['Value'])
    def weave(s,f):  # over-under threads in metric uv, f threads per metre
        u=s.n('UVMap',uv_map='Metric').outputs[0]; x,y,_=s.xyz(u); a=s.math('SINE',s.math('MULTIPLY',x,f*math.pi*2)); b=s.math('SINE',s.math('MULTIPLY',y,f*math.pi*2)); return s.math('ADD',s.math('MULTIPLY',a,b),0)
    def bump(s,h,dist,st=1,nor=None):
        x=s.n('Bump'); x.inputs['Strength'].default_value=st; x.inputs['Distance'].default_value=dist; s.set(x.inputs['Height'],h)
        if nor: s.set(x.inputs['Normal'],nor)
        return x.outputs[0]
def camo(k,v=None,sc=1.0):
    A,B,C,D=(.300,.235,.150),(.155,.120,.072),(.105,.105,.062),(.050,.038,.026)
    a=k.step(k.noise(9*sc,3,.6,v,.8),.50,.53); b=k.step(k.noise(13*sc,3,.6,v,1.2),.56,.585); c=k.step(k.noise(19*sc,2,.5,v,1.5),.64,.66)
    return k.mix(c,k.mix(b,k.mix(a,A,B),C),D)
MUD=(.115,.085,.055)
def grime(k,col,amt=.5,cav=.55,d=.03):
    ao=k.ao(d); col=k.mix(k.math('MULTIPLY',k.step(ao,.95,.25),cav),col,(.022,.018,.013)); n=k.noise(7,6,.65); return k.mix(k.math('MULTIPLY',k.step(n,.52,.78),amt),col,MUD),ao
M={}
def cloth(name,col,f=420,rough=.88,webr=None,cam=False,amt=.42,wst=.0005):
    m=bpy.data.materials.new(name); k=N(m); base=camo(k) if cam else col; v=k.noise(3.2,4); base=k.mix(k.math('MULTIPLY',k.step(v,.3,.75),.35),base,(col[0]*.62,col[1]*.62,col[2]*.60)) if not cam else base
    w=k.weave(f); base=k.mix(k.math('MULTIPLY',k.step(w,.2,-.7),.30),base,(0.01,.009,.007)); h=k.math('MULTIPLY',w,.5); nor=k.bump(h,wst,1,None); wr=k.noise(26,4,.6,None,.6); nor=k.bump(wr,.006,.55,nor)
    if webr:  # sewn webbing rows
        x,y,z=k.xyz(k.obj()); fz=k.math('FRACT',k.math('DIVIDE',z,.0385)); band=k.math('MULTIPLY',k.step(fz,.10,.15),k.step(fz,.78,.73)); wdt=k.math('ABSOLUTE',k.math('ADD',x,k.math('MULTIPLY',y,1.0 if webr==2 else 0))); fx=k.math('FRACT',k.math('DIVIDE',wdt,.0385)); st=k.step(k.math('ABSOLUTE',k.math('SUBTRACT',fx,.5)),.07,.03); st=k.math('MULTIPLY',st,band)
        base=k.mix(k.math('MULTIPLY',band,.45),base,(col[0]*1.25,col[1]*1.22,col[2]*1.15)); base=k.mix(k.math('MULTIPLY',st,.65),base,(col[0]*.35,col[1]*.35,col[2]*.35)); hh=k.math('SUBTRACT',band,k.math('MULTIPLY',st,.75)); nor=k.bump(hh,.0045,1,nor); gp=k.step(fz,.08,.02); base=k.mix(k.math('MULTIPLY',gp,.5),base,(.015,.013,.01))
    e=k.edge(.005); base=k.mix(k.math('MULTIPLY',k.step(e,.03,.22),.45),base,(min(1,col[0]*2.1),min(1,col[1]*2.05),min(1,col[2]*2))); base,ao=grime(k,base,amt); k.set(k.p.inputs['Base Color'],base); k.set(k.p.inputs['Normal'],nor); k.set(k.p.inputs['Roughness'],rough); k.p.inputs['Specular IOR Level'].default_value=.25; M[name]=m
def hard(name,col,wear,rough=.55,metal=0,wm=0,amt=.25,wa=.9,spec=.4,er=.0025):
    m=bpy.data.materials.new(name); k=N(m); n=k.noise(22,5,.65); base=k.mix(k.math('MULTIPLY',k.step(n,.35,.75),.4),col,tuple(c*.6 for c in col)); e=k.edge(er); s=k.noise(60,4,.7); ed=k.math('MULTIPLY',k.step(k.math('ADD',e,k.math('MULTIPLY',k.math('SUBTRACT',s,.5),.22)),.07,.16),wa); scr=k.math('MULTIPLY',k.step(k.noise(150,2,.6,None,3),.70,.74),.25*wa); ed=k.math('MAXIMUM',ed,scr); base=k.mix(ed,base,wear); base,ao=grime(k,base,amt,.6,.02)
    k.set(k.p.inputs['Base Color'],base); k.set(k.p.inputs['Metallic'],k.math('ADD',metal,k.math('MULTIPLY',ed,wm),clamp=True)); k.set(k.p.inputs['Roughness'],k.math('ADD',rough,k.math('MULTIPLY',k.math('SUBTRACT',n,.5),.35),clamp=True)); k.p.inputs['Specular IOR Level'].default_value=spec
    b=k.n('Bevel',samples=6); b.inputs[0].default_value=er; k.set(k.p.inputs['Normal'],k.bump(k.noise(480,2),.0004,.5,b.outputs[0])); M[name]=m
COY=(.205,.142,.078); OD=(.098,.098,.056)
cloth('carrier',COY,webr=2); cloth('pouch',(.190,.130,.070)); cloth('webbing',(.125,.088,.048),900,wst=.0004,amt=.3); cloth('pack',OD,380,webr=None,amt=.5); cloth('poncho',(.075,.080,.050),300,amt=.6); cloth('velcro',(.085,.068,.042),1100,amt=.3); cloth('tape',(.030,.030,.026),700,amt=.2); cloth('accent',(.36,.085,.030),800,amt=.25); cloth('helmet',COY,430,cam=True,amt=.35,wst=.0003); cloth('lace',(.05,.038,.025),900)
cloth('medic',(.24,.035,.025),700,amt=.3)
hard('polymer',(.022,.021,.020),(.11,.10,.09),.58); hard('black',(.006,.006,.006),(.03,.03,.03),.7,wa=.2); hard('rubber',(.016,.015,.014),(.05,.045,.04),.85,amt=.6); hard('steel',(.30,.29,.28),(.62,.60,.57),.38,1,0,.35); hard('gun',(.020,.020,.022),(.42,.41,.40),.42,.5,.5); hard('gunpaint',(.205,.150,.088),(.035,.034,.034),.55,0,.7,.3,.95); hard('suppressor',(.110,.082,.052),(.05,.05,.05),.5,.2,.6,.4); hard('tan',(.225,.165,.098),(.10,.075,.048),.62,0,0,.35,.7); hard('nvg',(.028,.028,.029),(.20,.19,.18),.5,0,.2)
m=bpy.data.materials.new('lens'); k=N(m); fr=k.n('LayerWeight'); k.set(k.p.inputs['Base Color'],k.mix(k.noise(30,2),(.004,.030,.030),(.030,.012,.045))); k.p.inputs['Roughness'].default_value=.06; k.p.inputs['Specular IOR Level'].default_value=.9; k.p.inputs['Metallic'].default_value=.4; M['lens']=m
m=bpy.data.materials.new('chem'); k=N(m); k.p.inputs['Base Color'].default_value=(.75,.20,.03,1); k.p.inputs['Roughness'].default_value=.3; k.p.inputs['Emission Color'].default_value=(1,.28,.04,1); k.p.inputs['Emission Strength'].default_value=.6; M['chem']=m
# scarf: faded brick shemagh with a woven check
m=bpy.data.materials.new('scarf'); k=N(m); u=k.n('UVMap',uv_map='Param').outputs[0]; x,y,_=k.xyz(u); fx=k.math('MULTIPLY',x,46); fy=k.math('MULTIPLY',y,15); a=k.math('ABSOLUTE',k.math('SUBTRACT',k.math('FRACT',fx),.5)); b=k.math('ABSOLUTE',k.math('SUBTRACT',k.math('FRACT',fy),.5)); d=k.math('ADD',a,b); pat=k.math('MULTIPLY',k.step(d,.36,.44),k.step(k.noise(35,3),.30,.45)); base=k.mix(k.math('MULTIPLY',pat,.85),(.245,.060,.030),(.042,.020,.016)); base=k.mix(k.math('MULTIPLY',k.step(k.noise(5,4),.45,.75),.4),base,(.36,.16,.09)); w=k.weave(520); base=k.mix(k.math('MULTIPLY',k.step(w,.2,-.7),.25),base,(.02,.01,.008)); base,_=grime(k,base,.3,.75,.035); k.set(k.p.inputs['Base Color'],base); k.set(k.p.inputs['Normal'],k.bump(k.noise(45,4,.6,None,1),.004,.6,k.bump(w,.0006,1))); k.p.inputs['Roughness'].default_value=.95; k.p.inputs['Specular IOR Level'].default_value=.15; M['scarf']=m
# shoulder / chest patch: crescent over a watch tower
m=bpy.data.materials.new('patch'); k=N(m); po=bpy.data.objects['Patch'].data; pv=[v.co for v in po.vertices]; x0,x1,z0,z1=min(v.x for v in pv),max(v.x for v in pv),min(v.z for v in pv),max(v.z for v in pv); pu=po.uv_layers.get('Param') or po.uv_layers.new(name='Param')
for l in po.loops: q=po.vertices[l.vertex_index].co; pu.data[l.index].uv=((q.x-x0)/(x1-x0),(q.z-z0)/(z1-z0))
x,z,_=k.xyz(k.n('UVMap',uv_map='Param').outputs[0])
def disc(cx,cz,r,s=.02): return k.step(k.math('SQRT',k.math('ADD',k.math('POWER',k.math('SUBTRACT',x,cx),2),k.math('POWER',k.math('SUBTRACT',z,cz),2))),r+s,r)
rect=lambda x0,x1,z0,z1:k.math('MULTIPLY',k.math('MULTIPLY',k.step(x,x0-.01,x0+.01),k.step(x,x1+.01,x1-.01)),k.math('MULTIPLY',k.step(z,z0-.01,z0+.01),k.step(z,z1+.01,z1-.01)))
moon=k.math('SUBTRACT',disc(.60,.64,.24),disc(.70,.70,.21),clamp=True); tower=k.math('MAXIMUM',k.math('MAXIMUM',rect(.27,.31,.16,.50),rect(.43,.47,.16,.50)),k.math('MAXIMUM',rect(.22,.52,.50,.66),k.math('MAXIMUM',rect(.18,.56,.70,.75),rect(.29,.45,.30,.34)))); mark=k.math('MAXIMUM',moon,tower); frm=k.math('SUBTRACT',1,rect(.07,.93,.07,.93)); base=k.mix(mark,(.030,.032,.028),(.42,.33,.20)); base=k.mix(frm,base,(.30,.075,.030)); w=k.weave(900); base,_=grime(k,base,.25); k.set(k.p.inputs['Base Color'],base); k.set(k.p.inputs['Normal'],k.bump(k.math('ADD',k.math('MULTIPLY',w,.3),mark),.0008,1)); k.p.inputs['Roughness'].default_value=.9; M['patch']=m
for o in bpy.data.objects:
    if 'mat' in o: o.data.materials.clear(); o.data.materials.append(M[o['mat']])
# worn clothes: keep the photographic folds, replace the colours
def retint(oname,fn,rough,spec=.2):
    o=bpy.data.objects[oname]; me=o.data; u=me.uv_layers[0].name; m=bpy.data.materials.new('w_'+oname); k=N(m); old=o.data.materials[0].node_tree.nodes; i=k.n('TexImage',image=old['diff'].image); k.set(i.inputs[0],k.n('UVMap',uv_map=u).outputs[0]); base,nor=fn(k,i,old); k.set(k.p.inputs['Base Color'],base); k.set(k.p.inputs['Roughness'],rough); k.p.inputs['Specular IOR Level'].default_value=spec
    if nor: k.set(k.p.inputs['Normal'],nor)
    me.materials.clear(); me.materials.append(m)
    mt=me.uv_layers.get('Metric') or me.uv_layers.new(name='Metric')
    for p in me.polygons:
        n=p.normal; ax=max(range(3),key=lambda i:abs(n[i])); a,b=((1,2),(0,2),(0,1))[ax]
        for l in p.loop_indices: c=me.vertices[me.loops[l].vertex_index].co; mt.data[l].uv=(c[a],c[b])
    me.uv_layers.active=me.uv_layers[0]
def texnor(k,old,uv,st):
    if 'nor' not in old: return None
    j=k.n('TexImage',image=old['nor'].image); k.set(j.inputs[0],k.n('UVMap',uv_map=uv).outputs[0]); q=k.n('NormalMap',uv_map=uv); q.inputs[0].default_value=st; k.set(q.inputs[1],j.outputs[0]); return q.outputs[0]
def suit(k,i,old):
    g=k.n('RGBToBW'); k.set(g.inputs[0],i.outputs[0]); L=g.outputs[0]; x,y,z=k.xyz(k.obj()); up=k.step(z,1.055,1.070); f=k.math('ADD',k.math('MULTIPLY',L,k.math('ADD',k.math('MULTIPLY',up,5.2),5.6)),.36); cam=camo(k,None,.9); torso=k.math('MULTIPLY',up,k.step(k.math('ABSOLUTE',x),.215,.195)); col=k.mix(torso,cam,(.150,.115,.070)); gr=k.n('CombineXYZ'); [k.set(q,f) for q in gr.inputs]; col=k.mix(1.0,col,gr.outputs[0],'MULTIPLY')
    w=k.weave(330); col=k.mix(k.math('MULTIPLY',k.step(w,.2,-.7),.22),col,(.02,.017,.012)); mud=k.math('MULTIPLY',k.step(k.math('ADD',z,k.math('MULTIPLY',k.math('SUBTRACT',k.noise(9,5),.5),.55)),.42,.10),.75); col=k.mix(mud,col,(.085,.062,.042)); col,_=grime(k,col,.38,.6,.05); return col,k.bump(w,.0005,.9,texnor(k,old,'UVMap',1.25))
retint('Suit',suit,.92)
def boots(k,i,old):
    g=k.n('RGBToBW'); k.set(g.inputs[0],i.outputs[0]); n=k.noise(14,5); x,y,z=k.xyz(k.obj()); col=k.mix(k.step(n,.35,.7),(.165,.110,.064),(.095,.062,.036)); toe=k.step(y,-.165,-.195); col=k.mix(k.math('MULTIPLY',toe,.7),col,(.045,.034,.024)); seam=k.step(k.math('ABSOLUTE',k.math('SUBTRACT',y,-.180)),.004,.0015); col=k.mix(k.math('MULTIPLY',seam,.8),col,(.02,.015,.01)); mud=k.math('MULTIPLY',k.step(k.math('ADD',z,k.math('MULTIPLY',k.math('SUBTRACT',k.noise(22,5),.5),.12)),.09,.02),.8); col=k.mix(mud,col,(.080,.058,.040)); col,_=grime(k,col,.35,.7,.03); nn=k.bump(k.math('MULTIPLY',seam,-1),.003,1,k.bump(k.noise(120,4),.002,.5)); return col,nn
retint('Boots',boots,.82)
def gloves(k,i,old):
    s=k.n('SeparateColor',mode='HSV'); k.set(s.inputs[0],i.outputs[0]); sat=k.step(s.outputs[1],.35,.6); w=k.weave(420); col=k.mix(sat,(.150,.108,.062),(.024,.022,.020)); col=k.mix(k.math('MULTIPLY',k.step(w,.2,-.7),.25),col,(.01,.01,.01)); col,_=grime(k,col,.35,.6,.02); return col,k.bump(k.noise(70,4,.6,None,.5),.003,.5,k.bump(w,.0005,1))
retint('Gloves',gloves,.85)
def skin(k,i,old):
    c=k.mix(1.0,i.outputs[0],(.86,.70,.60),'MULTIPLY'); x,y,z=k.xyz(k.obj()); d=k.math('MULTIPLY',k.step(k.noise(16,6,.65,None,.6),.50,.72),.42); c=k.mix(d,c,(.085,.052,.034)); c=k.mix(k.math('MULTIPLY',k.step(k.noise(55,4),.55,.75),.16),c,(.30,.08,.05)); ao=k.ao(.02); c=k.mix(k.math('MULTIPLY',k.step(ao,.9,.3),.5),c,(.09,.035,.022)); return c,k.bump(k.noise(420,3),.0006,.55,k.bump(k.noise(90,3),.0010,.4))
retint('Body',skin,.50,.42); bpy.data.objects['Body'].data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Subsurface Weight'].default_value=0
for n,t in(('Eyes',(.78,.74,.70)),('Brows',(.38,.32,.28)),('Hair',(.40,.34,.30)),('Lashes',(.5,.5,.5))):
    m=bpy.data.objects[n].data.materials[0]; k=N(m); i=m.node_tree.nodes['diff']; k.set(i.inputs[0],k.n('UVMap',uv_map='UVMap').outputs[0]); k.set(k.p.inputs['Base Color'],k.mix(1.0,i.outputs[0],t,'MULTIPLY')); k.p.inputs['Roughness'].default_value=.12 if n=='Eyes' else .75
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/mat.blend')
for o in bpy.data.objects:
    if 'gun' in o: o.matrix_world=Matrix.Translation((-.95,-.05,1.35))@Matrix.Rotation(math.radians(0),4,'Z')
bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/q.blend')
