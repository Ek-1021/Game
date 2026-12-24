# stage 1: anatomical body, skin, eyes, base clothes, skeleton -> body.blend
import sys,os,glob
import mhinit,bpy; mhinit.init()
from bl_ext.user_default.mpfb.services.humanservice import HumanService as H
from bl_ext.user_default.mpfb.services.targetservice import TargetService as T
from paths import WORK as S; D=S+'/mh/data/'; from paths import MPFB; MP=MPFB+'/data/targets/'
m=T.get_default_macro_info_dict(); m.update(gender=1.0,age=.56,muscle=.80,weight=.55,proportions=.78,height=.56); m['race']=dict(asian=.08,caucasian=.92,african=0.0)
b=H.create_human(macro_detail_dict=m); b.name='Body'
for t,w in (('head/head-square',.45),('chin/chin-width-incr',.35),('chin/chin-prominent-incr',.25),('cheek/l-cheek-bones-incr',.4),('cheek/r-cheek-bones-incr',.4),('eyebrows/eyebrows-trans-down',.35),('nose/nose-hump-incr',.3),('neck/neck-scale-horiz-incr',.25),('mouth/mouth-scale-horiz-incr',.15)):
    f=glob.glob(MP+t+'.target.gz')
    if f: T.load_target(b,f[0],weight=w)
    else: print('no target',t)
def mat(o,name,diff,nor=None,rough=.8,alpha=False,tint=None,rtex=None,ns=1.0):
    M=bpy.data.materials.new(name); M.use_nodes=True; n=M.node_tree.nodes; l=M.node_tree.links; p=n['Principled BSDF']; p.inputs['Roughness'].default_value=rough
    i=n.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(diff); i.name='diff'; l.new(i.outputs[0],p.inputs['Base Color'])
    if alpha: l.new(i.outputs[1],p.inputs['Alpha'])
    if nor:
        j=n.new('ShaderNodeTexImage'); j.image=bpy.data.images.load(nor); j.image.colorspace_settings.name='Non-Color'; j.name='nor'; k=n.new('ShaderNodeNormalMap'); k.inputs[0].default_value=ns; l.new(j.outputs[0],k.inputs[1]); l.new(k.outputs[0],p.inputs['Normal'])
    o.data.materials.clear(); o.data.materials.append(M); return M
arm=H.add_builtin_rig(b,'mixamo'); arm.name='Rig'
skin=sys.argv[1] if len(sys.argv)>1 else 'jartur69_middleage_slavic_male_with_genitals_and_beard'
sk=[x for x in glob.glob(D+f'skins/{skin}/*.png') if 'thumb' not in x and 'NRM' not in x and 'SPEC' not in x][0]; mat(b,'Skin',sk,rough=.52)
def add(kind,name,label,file=None,**k):
    f=glob.glob(D+f'{kind}/{name}/*.mhclo'); o=H.add_mhclo_asset(f[0],b,asset_type=k.pop('t','Clothes'),subdiv_levels=0,material_type='NONE'); o.name=label
    d=k.pop('diff',None) or [x for x in sorted(glob.glob(D+f'{kind}/{name}/*.png')) if not any(q in x.lower() for q in('norm','nrm','_ao','spec','rough','bump','disp'))][0]
    n=[x for x in glob.glob(D+f'{kind}/{name}/*.png') if 'norm' in x.lower()]; mat(o,label,d,n[0] if n else None,**k); return o
add('eyes','low-poly','Eyes',diff=D+'eyes/materials/grey_eye.png',t='Eyes',rough=.15,alpha=True)
add('eyebrows','eyebrow001','Brows',t='Eyebrows',alpha=True); add('eyelashes','eyelashes02','Lashes',t='Eyelashes',alpha=True)
add('hair','short02','Hair',t='Hair',alpha=True)
add('clothes','male_casualsuit01','Suit',rough=.9)
add('clothes','toigo_ankle_boots_male','Boots',rough=.6); add('clothes','learning_mma_fighting_gloves','Gloves',rough=.8)
for o in bpy.data.objects: print(o.name,o.type,o.parent and o.parent.name,[round(x,2) for x in o.dimensions],len(o.data.polygons) if o.type=='MESH' else len(o.data.bones),[(x.name,x.type) for x in o.modifiers],[u.name for u in o.data.uv_layers] if o.type=='MESH' else '')
bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=S+'/sol/body.blend')
