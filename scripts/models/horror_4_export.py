import sys,os; from togame import *
kind=sys.argv[1]; bpy.ops.wm.open_mainfile(filepath=f'{S}/sol/hl_{kind}.blend'); arm=bpy.data.objects['Rig']; o=bpy.data.objects['Low']; parts=WALK+(['belly'] if kind=='exploder' else []); ex={'Belly':{'belly':1}} if kind=='exploder' else {}; piv={}
if kind=='exploder':
    # what follows the belly follows only it
    g=o.vertex_groups['Belly'].index
    for v in o.data.vertices:
        be=next((e for e in v.groups if e.group==g),None); w=0
        if be: be.weight=w=min(1,be.weight*1.5)   # full at the crown of the belly, so its beat shows
        if w>0:
            r=[e for e in v.groups if e.group!=g and o.vertex_groups[e.group].name.startswith('mixamorig')]; s_=sum(e.weight for e in r) or 1
            for e in r: e.weight=e.weight/s_*(1-w)
    # a scrap lying on the belly goes with the belly
    from mathutils.kdtree import KDTree
    B=o.vertex_groups['Belly']; wt={v.index:next((e.weight for e in v.groups if e.group==g),0) for v in o.data.vertices}; on=[i for i,w in wt.items() if w>.6]; kd=KDTree(len(on)); [kd.insert(o.data.vertices[i].co,i) for i in on]; kd.balance(); n_=0
    for v in o.data.vertices:
        if wt[v.index]<.5 and v.co.y<bpy.context.scene['belly'][1]:
            q,i,d=kd.find(v.co)
            if d<.022:
                B.add([v.index],wt[i],'REPLACE'); n_+=1
                r=[e for e in v.groups if e.group!=g and o.vertex_groups[e.group].name.startswith('mixamorig')]; s_=sum(e.weight for e in r) or 1
                for e in r: e.weight=e.weight/s_*(1-wt[i])
    print('MOVED',n_)
    bc=V(bpy.context.scene['belly']); z=[v.co.z for v in o.data.vertices]; H={'exploder':1.74}[kind]; k=H/(max(z)-min(z)); p=(G@bc+V((0,-min(z),0)))*k; piv={'belly':(0,p.y,p.z*.4)}
for g in[g for g in o.vertex_groups if not g.name.startswith('mixamorig') and g.name!='Belly']: o.vertex_groups.remove(g)
export(f'{S}/snm/{kind}.snm',arm,[o],parts,height={'runner':1.80,'exploder':1.74}[kind],lods=(8000,2900,1300),extra=ex,pivots=piv)
