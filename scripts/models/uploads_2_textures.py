import bpy,sys; from paths import WORK as S
for f in('m1','m2','m3','m4','m5'):
    bpy.ops.wm.open_mainfile(filepath=S+f'/sol/{f}.blend')
    for o in bpy.data.objects:
        if o.type=='MESH': print('T',f,o.name,len(o.data.polygons),[m.name for m in o.data.materials],[u.name for u in o.data.uv_layers])
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        for n in m.node_tree.nodes:
            if n.type=='TEX_IMAGE' and n.image: print('T',f,m.name,n.image.name,n.image.size[:],[l.to_socket.name for l in n.outputs[0].links],[l.to_node.type for l in n.outputs[0].links])
    for i in bpy.data.images:
        if i.size[0]: p=f'{S}/tex/mon/{f}__{i.name.split(".")[0]}.png'; i.filepath_raw=p; i.file_format='PNG'; i.save()
