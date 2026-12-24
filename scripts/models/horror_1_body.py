# stage 1 of my own two zombies: anatomy, clothes, long limbs -> h_<name>.blend
import sys,os,glob,math
import mhinit,bpy,bmesh; mhinit.init(); from mathutils import Vector as V,Matrix
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
from paths import WORK as S; D=S+'/mh/data/'; from paths import MPFB; MP=MPFB+'/data/targets/'; X='expression/units/caucasian/'; name=sys.argv[1]
C={'runner':dict(gender=1.0,age=.68,muscle=.62,weight=.10,proportions=.35,height=.52),'exploder':dict(gender=1.0,age=.66,muscle=.30,weight=1.0,proportions=.20,height=.44)}[name]
LR=lambda t,w:[(t.replace('#','l'),w),(t.replace('#','r'),w)]
TG={'runner':[('stomach/stomach-tone-incr',.6),('stomach/stomach-pregnant-decr',1),('torso/measure-waist-circ-decr',.8),('torso/torso-vshape-incr',.5),('torso/torso-scale-depth-incr',.25),('neck/neck-scale-vert-incr',.8),('head/head-oval',.3),('head/head-scale-vert-incr',.35),('chin/chin-jaw-drop-incr',.9),('chin/chin-prognathism-incr',.35),(X+'mouth-open',1.0),(X+'mouth-retraction',.5),(X+'mouth-upward-retraction',.8),('mouth/mouth-scale-horiz-incr',.7),(X+'nose-compression',.8),(X+'eyebrows-left-down',.9),(X+'eyebrows-right-down',.9),('nose/nose-scale-vert-decr',.6),('nose/nose-scale-depth-decr',.8)]+LR('cheek/#-cheek-volume-decr',1)+LR('cheek/#-cheek-bones-incr',.9)+LR('cheek/#-cheek-inner-decr',.8)+LR('eyes/#-eye-push2-in',.7)+LR('arms/#-lowerarm-muscle-incr',.5)+LR('arms/#-upperarm-shoulder-muscle-incr',.5),
 'exploder':[('stomach/stomach-pregnant-incr',1),('stomach/stomach-tone-decr',1),('torso/torso-scale-depth-incr',.5),('neck/neck-scale-vert-decr',1),('neck/neck-scale-horiz-incr',.8),('neck/neck-scale-depth-incr',.7),('neck/neck-double-incr',1),('head/head-fat-incr',.9),('head/head-round',.5),(X+'mouth-open',.45),(X+'mouth-depression',.5),(X+'eye-left-slit',.4),(X+'eyebrows-left-inner-up',.7),(X+'eyebrows-right-inner-up',.7)]+LR('cheek/#-cheek-volume-incr',.8)+LR('eyes/#-eye-bag-incr',1)+LR('arms/#-lowerarm-fat-decr',.8)}[name]
m=T.get_default_macro_info_dict(); m.update(C); m['race']=dict(asian=.05,caucasian=.95,african=0.0); b=H.create_human(macro_detail_dict=m); b.name='Body'
for t,w in TG:
    f=glob.glob(MP+t+'.target.gz')
    if f: T.load_target(b,f[0],weight=w)
    else: print('no target',t)
arm=H.add_builtin_rig(b,'mixamo'); arm.name='Rig'
def add(kind,n,label,t='Clothes'):
    f=glob.glob(D+f'{kind}/{n}/*.mhclo'); o=H.add_mhclo_asset(f[0],b,asset_type=t,subdiv_levels=0,material_type='NONE'); o.name=label
    d=[x for x in sorted(glob.glob(D+f'{kind}/{n}/*.png')) if not any(q in x.lower() for q in('norm','nrm','_ao','spec','rough','bump','disp','thumb'))]; nr=[x for x in glob.glob(D+f'{kind}/{n}/*.png') if 'norm' in x.lower()]
    o['diff']=d[0] if d else ''; o['nor']=nr[0] if nr else ''; return o
add('eyes','low-poly','Eyes','Eyes'); add('teeth','teeth_base','Teeth','Teeth'); add('tongue','tongue01','Tongue','Tongue')
if name=='runner': add('clothes','cortu_cargo_pants','Pants')
else: add('clothes','male_worksuit01','Suit'); add('clothes','elvs_crude_t-shirt_male','Shirt')
sk={'runner':'mindfront_aksel_skin','exploder':'mindfront_aksel_skin'}[name]; b['diff']=[x for x in glob.glob(D+f'skins/{sk}/*.png') if not any(q in x for q in('thumb','NRM','SPEC'))][0]
# bake targets, drop helper geometry
for o in [b]+[x for x in bpy.data.objects if x.type=='MESH' and x is not b]:
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    if o.data.shape_keys: bpy.ops.object.shape_key_remove(all=True,apply_mix=True)
    for md in list(o.modifiers):
        if md.type!='ARMATURE':
            if md.type=='MASK': o.modifiers.remove(md)
            else:
                try: bpy.ops.object.modifier_apply(modifier=md.name)
                except Exception as e: print(o.name,md.name,e); o.modifiers.remove(md)
gi={g.index:g.name for g in b.vertex_groups}; kill={v.index for v in b.data.vertices if any(gi[g.group].startswith(('helper','joint','Helper','Joint')) for g in v.groups)}; bm=bmesh.new(); bm.from_mesh(b.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm,geom=[bm.verts[i] for i in kill],context='VERTS'); bm.to_mesh(b.data); bm.free()
# stretch the limbs in the pose, then make that the rest
if name=='runner':
    P={p.name.split(':')[-1]:p for p in arm.pose.bones}
    for p in arm.pose.bones: p.bone.inherit_scale='NONE'
    for sd in('Left','Right'):
        for n,l,w in(('Arm',1.08,1),('ForeArm',1.24,.96),('Hand',1.16,1.05),('UpLeg',.97,1),('Leg',1.04,.95),('Foot',1.16,1),('ToeBase',1.25,1.05)): P[sd+n].scale=(w,l,w)
        for f in('Thumb','Index','Middle','Ring','Pinky'):
            for i in(1,2,3):
                if sd+f'Hand{f}{i}' in P: P[sd+f'Hand{f}{i}'].scale=(1.05,1.45 if f!='Thumb' else 1.25,1.05)
    bpy.context.view_layer.update()
    for o in [x for x in bpy.data.objects if x.type=='MESH']:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
        for md in list(o.modifiers):
            if md.type=='ARMATURE': bpy.ops.object.modifier_apply(modifier=md.name)
        md=o.modifiers.new('Armature','ARMATURE'); md.object=arm
    bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True); bpy.context.view_layer.objects.active=arm; bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(); bpy.ops.object.mode_set(mode='OBJECT')
for o in bpy.data.objects: print(o.name,o.type,[round(x,2) for x in o.dimensions],len(o.data.polygons) if o.type=='MESH' else len(o.data.bones),[round(x,2) for x in o.location],[u.name for u in o.data.uv_layers] if o.type=='MESH' else '')
bpy.ops.wm.save_as_mainfile(filepath=f'{S}/sol/h_{name}.blend')
