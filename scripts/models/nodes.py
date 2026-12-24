import bpy,math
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
