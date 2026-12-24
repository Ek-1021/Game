import bpy,sys,os,math; from nodes import N; from gunmat import L
def attr(k,n): x=k.n('Attribute',attribute_name=n); return x.outputs['Fac']
def ramp(k,v,stops):
    r=k.n('ValToRGB'); e=r.color_ramp.elements
    while len(e)<len(stops): e.new(.5)
    for i,(p,c) in enumerate(stops): e[i].position=p; e[i].color=(*L(c),1)
    k.set(r.inputs[0],v); return r.outputs[0]
def tex(k,path,uv='UVMap'): i=k.n('TexImage'); i.image=bpy.data.images.load(path); u=k.n('UVMap',uv_map=uv); k.set(i.inputs[0],u.outputs[0]); return i.outputs[0]
def glowout(k,v): g=k.n('Math',operation='ADD'); g.name='GLOW'; k.set(g.inputs[0],v); g.inputs[1].default_value=0
HIDE={'runner':[(.0,'070906'),(.25,'171f11'),(.5,'2c3b20'),(.75,'49592f'),(1,'7b8458')],'exploder':[(.0,'0a0b06'),(.25,'232915'),(.5,'424b26'),(.75,'656c38'),(1,'93925c')]}
def make(kind,mat,o):
    m=bpy.data.materials.new(f'h_{mat}'); k=N(m); P=k.p; rough=.6
    if mat=='hide':
        t=tex(k,bpy.data.objects['Body']['diff']); bw=k.n('RGBToBW'); k.set(bw.inputs[0],t); v=k.math('MULTIPLY',bw.outputs[0],1.5); sc=attr(k,'scalp'); v=k.math('ADD',k.math('MULTIPLY',v,k.math('SUBTRACT',1,sc)),k.math('MULTIPLY',sc,.50)); n=k.noise(14,6,.62); v=k.math('ADD',v,k.math('MULTIPLY',k.math('SUBTRACT',n,.5),.95)); v=k.math('SUBTRACT',v,k.math('MULTIPLY',attr(k,'cav'),.34)); c=ramp(k,v,HIDE[kind])
        vein=k.math('SUBTRACT',1,k.math('MULTIPLY',k.math('ABSOLUTE',k.math('SUBTRACT',k.noise(9,2,.5,None,1.6),.5)),34),clamp=True); vein=k.math('MULTIPLY',vein,k.step(k.noise(5,2),.45,.62)); c=k.mix(k.math('MULTIPLY',vein,.45),c,L('1c2620') if kind=='runner' else L('4a2416'))
        spot=k.step(k.noise(48,3,.6),.62,.74); c=k.mix(k.math('MULTIPLY',spot,.5),c,L('2a2413')); d=k.math('MULTIPLY',attr(k,'dark'),1,clamp=True); c=k.mix(k.math('MULTIPLY',d,.80),c,L('12130e')); 
        w=attr(k,'wound'); fl=ramp(k,k.noise(60,4,.65,None,.6),[(.25,'180504'),(.5,'47100b'),(.7,'74231a'),(.9,'93564a')]); c=k.mix(w,c,fl); c=k.mix(k.math('MULTIPLY',attr(k,'bone'),.95),c,ramp(k,k.noise(40,3),[(.3,'6d5c3c'),(.7,'c6b98f')]))
        c=k.mix(k.math('MULTIPLY',attr(k,'blood'),.9),c,ramp(k,k.noise(35,3),[(.3,'150403'),(.7,'3f0f0a')])); g=0.0
        if kind=='exploder':
            b=attr(k,'boil'); q=k.noise(38,4,.6); core=ramp(k,k.math('ADD',b,k.math('MULTIPLY',k.math('SUBTRACT',q,.5),.40)),[(.0,'3a1a0c'),(.25,'7c2a0e'),(.55,'b8420f'),(.82,'e0701c'),(1,'f2a040')]); c=k.mix(k.step(b,.02,.30),c,core); cr=attr(k,'crack'); c=k.mix(cr,c,L('ff7a2a')); g=k.math('MAXIMUM',k.math('MULTIPLY',k.step(k.math('ADD',b,k.math('MULTIPLY',k.math('SUBTRACT',q,.5),.30)),.25,1.15),.8),k.math('MULTIPLY',cr,.8))
        glowout(k,g); b1=k.bump(k.noise(420,3,.6),.0010,.5); b1=k.bump(k.noise(90,4,.6),.0022,.6,b1); b1=k.bump(vein,.0010,.35,b1); b1=k.bump(fl_h(k),.004,1,b1) if False else b1; k.set(P.inputs['Normal'],b1)
    elif mat in('denim','suit','shirt'):
        if mat=='denim': base=ramp(k,k.noise(9,5,.65),[(.3,'161d28'),(.5,'2a3748'),(.75,'4c5a6a')]); 
        else: t=tex(k,o['diff']); h=k.n('RGBToBW'); k.set(h.inputs[0],t); base=ramp(k,k.math('MULTIPLY',h.outputs[0],1.9 if mat=='suit' else 1.0),[(0,'0d1116'),(.4,'27323c'),(1,'5a6670')] if mat=='suit' else [(0,'1d1a14'),(.5,'5f5748'),(1,'948a72')])
        e=k.edge(.004); base=k.mix(k.math('MULTIPLY',k.step(e,.06,.2),.35),base,L('7a7f80')); base=k.mix(k.math('MULTIPLY',k.step(k.noise(7,5,.7),.48,.72),.65),base,L('231c12')); base=k.mix(k.math('MULTIPLY',k.step(k.noise(5,4,.65,None,.4),.56,.68),.85),base,L('2b0a07')); c=base; rough=.92; glowout(k,0.0); b1=k.bump(k.noise(700,2),.0010,.8); b1=k.bump(k.noise(24,3),.006,.6,b1); k.set(P.inputs['Normal'],b1)
    elif mat=='spike': tp=attr(k,'tip'); c=ramp(k,k.math('ADD',tp,k.math('MULTIPLY',k.math('SUBTRACT',k.noise(60,4,.7),.5),.5)),[(.05,'2a1710'),(.3,'6b5a3c'),(.65,'b9ab82'),(1,'d8cfae')]); glowout(k,0.0); k.set(P.inputs['Normal'],k.bump(k.noise(160,3),.0012,.7))
    elif mat=='claw': tp=attr(k,'tip'); c=ramp(k,k.math('ADD',tp,k.math('MULTIPLY',k.math('SUBTRACT',k.noise(80,3),.5),.4)),[(.05,'0c0a08'),(.5,'2b221a'),(.85,'6d5c42'),(1,'a4946f')]); rough=.35; glowout(k,0.0)
    elif mat=='tooth': tp=attr(k,'tip'); c=ramp(k,k.math('ADD',tp,k.math('MULTIPLY',k.math('SUBTRACT',k.noise(120,2),.5),.4)),[(0,'4a1a10'),(.3,'8b7648'),(.9,'d2c698')]); rough=.35; glowout(k,0.0)
    elif mat=='gum': c=ramp(k,k.noise(70,3),[(.3,'1a0505'),(.7,'5a1a16')]); rough=.35; glowout(k,0.0)
    elif mat=='eye': 
        d=None
        for q in('c0','c1'):
            v=k.n('VectorMath',operation='DISTANCE'); k.set(v.inputs[0],k.obj()); v.inputs[1].default_value=tuple(o[q]); d=v.outputs['Value'] if d is None else k.math('MINIMUM',d,v.outputs['Value'])
        f=k.math('SUBTRACT',1,k.step(d,.0065,.0125) if kind=='runner' else k.step(d,.005,.0105)); c=k.mix(f,L('1a120a'),L('ffd76a') if kind=='runner' else L('ff9a3c')); glowout(k,f); rough=.2
    if hasattr(c,'node'): k.set(P.inputs['Base Color'],c)
    else: P.inputs['Base Color'].default_value=(*c,1)
    P.inputs['Roughness'].default_value=rough; return m
def dress(kind):
    M={}
    for o in bpy.data.objects:
        if o.type!='MESH' or 'mat' not in o: continue
        t=o['mat']; M[t]=M.get(t) or make(kind,t,o); o.data.materials.clear(); o.data.materials.append(M[t])
    return M
if __name__=='__main__':   # look at it: kind out views res asp spp
    from paths import WORK as S; kind=sys.argv[1]; bpy.ops.wm.open_mainfile(filepath=f'{S}/sol/hr_{kind}.blend'); M=dress(kind)
    for m in M.values():
        k=m.node_tree; g=k.nodes.get('GLOW'); p=k.nodes['Principled BSDF']
        if g: k.links.new(g.outputs[0],p.inputs['Emission Strength']); 
        q=p.inputs['Base Color']
        if q.links: k.links.new(q.links[0].from_socket,p.inputs['Emission Color'])
        else: p.inputs['Emission Color'].default_value=q.default_value
    bpy.ops.wm.save_as_mainfile(filepath=f'{S}/sol/hv_{kind}.blend')
