import bpy,os,sys,addon_utils; from paths import MPFB
def init():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    d=os.path.join(bpy.utils.user_resource('EXTENSIONS',path='user_default',create=True)); os.makedirs(d,exist_ok=True)
    l=os.path.join(d,'mpfb')
    if not os.path.exists(l): os.symlink(MPFB,l)
    if not any(r.module=='user_default' for r in bpy.context.preferences.extensions.repos): bpy.context.preferences.extensions.repos.new(name='User Default',module='user_default')
    addon_utils.modules_refresh(); m=addon_utils.enable('bl_ext.user_default.mpfb',default_set=True); return m
