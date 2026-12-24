import bpy,sys,os; from nodes import N
def L(h): return tuple((lambda c:c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in(0,2,4))
#        base, wear colour, rough, metal, metal where worn, wear amount, bump kind, dirt
D={'slide':('2b2d31','8d9197',.42,.75,1,.75,'fine',.25),'poly':('26282a','55585a',.78,0,0,.30,'grain',.25),'poly2':('1b1c1e','4b4d50',.72,0,0,.35,'grain',.25),'stipple':('1f2123','3f4143',.92,0,0,.2,'stipple',.35),
 'steel':('3a3c40','9a9ea3',.38,.85,1,.85,'fine',.35),'alu':('2a2c2f','a9aaac',.50,.55,1,.60,'fine',.30),'blued':('23252a','868b93',.40,.80,1,.70,'fine',.30),'barrel':('2c2927','7d7a78',.36,.9,1,.6,'fine',.35),
 'tan':('6d5637','a08a63',.74,0,0,.45,'grain',.45),'sand':('9a8461','d6c5a0',.72,0,0,.55,'paint',.45),'desert':('a27c50','d3b485',.66,0,0,.50,'paint',.50),'olive':('585b37','8f9166',.62,.0,.85,.60,'paint',.50),'green':('4c5f3c','8b8f7a',.60,.0,.9,.65,'paint',.45),
 'rubber':('17171a','3a3a3c',.90,0,0,.25,'grain',.30),'brass':('9a7432','d9b566',.32,1,1,.6,'fine',.25),'shell':('7e1f17','a9473a',.55,0,0,.3,'grain',.2),'red':('8f1d14','b9564a',.5,0,.8,.55,'paint',.4),'dot':('d23a22','e46a50',.4,0,0,.1,'grain',.1),'yellow':('c79a1c','6d6a58',.6,0,.3,.55,'paint',.35),'white':('c9c6ba','d8d5c8',.6,0,0,.1,'grain',.1),
 'burnt':('3a3230','8f7a6a',.45,.9,1,.6,'burnt',.55),'strap':('3d3a2a','6b6750',.95,0,0,.3,'weave',.4),'canvas':('4a452f','726c4e',.95,0,0,.3,'weave',.45),'void':('050506','050506',.95,0,0,0,'none',0),'glass':('10202a','10202a',.08,0,0,0,'none',0),'lens':('1c4a5c','2a6a80',.06,.0,0,0,'none',0)}
def make(name):
    c,w,ro,me,wm,wa,kind,dirt=D[name]; m=bpy.data.materials.new('g_'+name); k=N(m); c,w=L(c),L(w); base=c; rough=ro; metal=me; P=k.p
    if kind!='none':
        n=k.noise(26,5,.65); base=k.mix(k.math('MULTIPLY',k.step(n,.35,.75),.35),c,tuple(x*.62 for x in c)); n2=k.noise(6,3,.6); base=k.mix(k.math('MULTIPLY',k.step(n2,.45,.8),.20),base,tuple(min(1,x*1.5+.01) for x in c))
        e=k.edge(.0022); s=k.noise(75,4,.7); ed=k.math('MULTIPLY',k.step(k.math('ADD',e,k.math('MULTIPLY',k.math('SUBTRACT',s,.5),.26)),.08,.18),wa); scr=k.math('MULTIPLY',k.step(k.noise(170,2,.6,None,3),.69,.74),.30*wa); ed=k.math('MAXIMUM',ed,scr)
        if kind=='burnt': h=k.step(k.noise(9,2,.5),.4,.7); base=k.mix(k.math('MULTIPLY',h,.5),base,L('4d3a5e')); base=k.mix(k.math('MULTIPLY',k.step(k.noise(14,3),.55,.75),.5),base,L('8a5a2c'))
        base=k.mix(ed,base,w); ao=k.ao(.018); base=k.mix(k.math('MULTIPLY',k.step(ao,.95,.25),.65),base,(.012,.011,.010)); base=k.mix(k.math('MULTIPLY',k.step(k.noise(11,6,.7),.55,.80),dirt),base,(.105,.082,.055))
        metal=k.math('ADD',me,k.math('MULTIPLY',ed,max(0,wm-me)),clamp=True); rough=k.math('ADD',ro,k.math('MULTIPLY',k.math('SUBTRACT',n,.5),.38),clamp=True)
        b=k.n('Bevel',samples=6); b.inputs[0].default_value=.0012; nor=b.outputs[0]
        if kind=='grain': nor=k.bump(k.noise(900,2),.0003,.6,nor)
        elif kind=='stipple': nor=k.bump(k.noise(520,1),.0011,1,nor)
        elif kind=='weave': nor=k.bump(k.noise(420,2),.0012,.9,nor)
        elif kind=='paint': nor=k.bump(k.noise(240,3),.0004,.6,nor); nor=k.bump(ed,.0005,-.6,nor)
        else: nor=k.bump(k.noise(500,2),.0002,.5,nor)
        k.set(P.inputs['Normal'],nor)
    k.set(P.inputs['Base Color'],base); k.set(P.inputs['Metallic'],metal); k.set(P.inputs['Roughness'],rough); return m
def apply(objs):
    M={}
    for o in objs:
        t=o['mat']; M[t]=M.get(t) or make(t); o.data.materials.clear(); o.data.materials.append(M[t])
    return M
