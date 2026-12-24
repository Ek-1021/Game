"""What the crate and the loot are made of: painted wood that has worn to bare boards, webbing, enamel, frost …
The plain metals, paints and plastics are the guns' (gunmat.py)."""
import math
import bpy
import gunmat
from gunmat import L
from nodes import N
from paths import WORK as S

#   base, wear colour, rough, metal, metal where worn, wear amount, bump kind, dirt
gunmat.D.update({
    'crateSteel': ('4a4b49', '8d8a84', .55, .55, .9, .8, 'fine', .85),
    'can': ('565c38', '9a9a86', .58, 0, .7, .75, 'paint', .5),
    'redPaint': ('a32a1c', '8b8a78', .55, 0, .6, .6, 'paint', .3),
    'gasket': ('1d1d1e', '3a3a3c', .92, 0, 0, .1, 'grain', .2),
    'link': ('33353a', '7d8086', .45, .7, 1, .6, 'fine', .2),
    'brass': ('b98a35', 'e6c878', .30, .75, .8, .5, 'fine', .2),
    'copper': ('a85a2e', 'd98f5e', .32, .75, .8, .4, 'fine', .1),
    'redTip': ('c22a1a', 'd9664e', .5, 0, 0, .3, 'paint', .1),
    'mag': ('8d7a58', 'c4b48e', .66, 0, 0, .7, 'paint', .4),
    'magBase': ('5c4f3a', '8f8062', .7, 0, 0, .5, 'grain', .4),
    'buckle': ('1f2022', '55585a', .6, 0, 0, .5, 'grain', .2),
    'zip': ('17181a', '6d6f72', .6, .3, .6, .4, 'grain', .2),
    'chemCap': ('24262a', '5a5d60', .55, 0, 0, .4, 'grain', .2),
    'string': ('b7a883', 'cfc2a0', .95, 0, 0, .1, 'weave', .2),
    'tag': ('b9a274', 'd8c79c', .9, 0, 0, .3, 'grain', .3),
    'redEnamel': ('b01f17', '8b8884', .34, 0, .75, .95, 'paint', .55),
    'pole': ('a4a6a8', 'dfe1e2', .30, .55, .55, .7, 'fine', .25),
    'nail': ('6d6b68', 'a9a7a2', .45, .6, .8, .6, 'fine', .5),
    'cryoBand': ('2b4a63', 'a9b4ba', .5, 0, .6, .5, 'paint', .2),
    'valve': ('8d8a80', 'd2cfc6', .35, .55, .7, .6, 'fine', .3),
    'leverRed': ('8f1d14', 'b9564a', .5, 0, .8, .5, 'paint', .2),
    'hose': ('1b1c1f', '3c3d40', .85, 0, 0, .3, 'grain', .2),
    'felt': ('20261a', '3a4230', .98, 0, 0, .2, 'weave', .2),
    'insignia': ('d29a33', 'f6dd95', .26, .55, .55, .7, 'fine', .25),
    'tagSteel': ('9fa2a5', 'dadcdd', .30, .6, .6, .5, 'fine', .2),
})
WEBBING = ('5a5638', '7b7654')


def facing(k, axis, sign=0):
    """1 where the surface faces along model axis `axis` (0 x, 1 y up, 2 z), either way unless `sign` says which."""
    n = k.xyz(k.n('NewGeometry').outputs['Normal'])
    v = (n[0], n[2], k.math('MULTIPLY', n[1], -1))[axis]
    v = k.math('ABSOLUTE', v) if sign == 0 else k.math('MULTIPLY', v, sign)
    return k.step(v, .6, .8)


def spot(k, fit=(1., 0., 0., 0.)):
    """Model-space x, y, z of the point being painted, in the size it was drawn in (`fit`: loot.py's scale and shift)."""
    o = k.xyz(k.obj())
    p = [k.math('ADD', k.math('DIVIDE', o[i], fit[0]), fit[1 + i]) for i in range(3)] if fit[0] != 1 else o
    return p[0], p[2], k.math('MULTIPLY', p[1], -1)


def stencil(k, name, u, v, w, h):
    """The mask tex/loot_<name>.png, `w` × `h` metres, laid with its middle at u = v = 0. Returns its three channels."""
    c = k.n('CombineXYZ')
    k.set(c.inputs[0], k.math('ADD', k.math('DIVIDE', u, w), .5))
    k.set(c.inputs[1], k.math('ADD', k.math('DIVIDE', v, h), .5))
    im = bpy.data.images.load(f'{S}/tex/loot_{name}.png', check_existing=True)
    im.colorspace_settings.name = 'Non-Color'
    t = k.n('TexImage', image=im, extension='CLIP')
    k.set(t.inputs[0], c.outputs[0])
    s = k.n('SeparateColor')
    k.set(s.inputs[0], t.outputs[0])
    return s.outputs


def finish(k, m, base, rough, metal=0., nor=None):
    k.set(k.p.inputs['Base Color'], base)
    k.set(k.p.inputs['Roughness'], rough)
    k.set(k.p.inputs['Metallic'], metal)
    if nor:
        k.set(k.p.inputs['Normal'], nor)
    return m


def start(name):
    m = bpy.data.materials.new('g_' + name)
    return m, N(m)


def grain(k, axis, turn=0.):
    """Wood grain running along a model axis, each board's its own: (streaks, growth rings, a number per board)."""
    x, y, z = spot(k)
    own = k.n('NewGeometry').outputs['Random Per Island']
    if turn:
        c, s = math.cos(turn), math.sin(turn)
        x, y = k.math('ADD', k.math('MULTIPLY', x, c), k.math('MULTIPLY', y, s)), k.math('SUBTRACT', k.math('MULTIPLY', y, c), k.math('MULTIPLY', x, s))
    p = [x, y, z]
    v = k.n('CombineXYZ')
    for i in range(3):
        k.set(v.inputs[i], k.math('ADD', k.math('MULTIPLY', p[i], .055 if i == axis else 1), k.math('MULTIPLY', own, 3.7 + i)))
    fine = k.noise(150, 4, .65, v.outputs[0], .4)
    rings = k.noise(26, 3, .6, v.outputs[0], 1.6)
    return fine, rings, own


def wood(name, axis, turn=0.):
    """Olive paint over pine: thin along the grain, gone at the edges and where hands and boots go."""
    m, k = start(name)
    fine, rings, own = grain(k, axis, turn)
    x, y, z = spot(k)
    bare = k.mix(rings, L('6b4c2c'), L('b08a57'))
    bare = k.mix(k.math('MULTIPLY', k.step(fine, .52, .75), .55), bare, L('3f2a18'))
    paint = k.mix(k.math('MULTIPLY', k.step(fine, .45, .8), .45), L('59643a'), L('3a4326'))
    paint = k.mix(k.math('MULTIPLY', own, .40), paint, L('6d7449'))
    paint = k.mix(k.math('MULTIPLY', k.step(k.noise(5, 4, .6), .45, .75), .45), paint, L('767a55'))   # bleached by the sun
    # Stencils and nail heads, where this board carries them.
    side, end, lid = stencil(k, 'side', x, k.math('SUBTRACT', y, .35), 1.2, .7), stencil(k, 'end', k.math('MULTIPLY', z, -1), k.math('SUBTRACT', y, .35), .8, .7), stencil(k, 'lid', x, k.math('MULTIPLY', z, -1), 1.2, .8)
    faces = (facing(k, 2, 1), facing(k, 0, 1), facing(k, 1, 1))
    on = lambda ch: k.math('ADD', k.math('ADD', k.math('MULTIPLY', side[ch], faces[0]), k.math('MULTIPLY', end[ch], faces[1])), k.math('MULTIPLY', lid[ch], faces[2]), clamp=True)
    ink, nail = on(0), on(1)
    ink = k.math('MULTIPLY', ink, k.step(k.noise(55, 4, .7), .30, .46))   # the brush skipped
    yellow = k.mix(faces[2], L('cfc7a2'), L('e2b935'))
    paint = k.mix(k.math('MULTIPLY', ink, .93), paint, yellow)
    # Worn through: along the edges, in streaks along the grain, in a few scuffs.
    e = k.edge(.009)
    worn = k.step(k.math('ADD', k.math('MULTIPLY', e, 1.1), k.math('MULTIPLY', k.math('SUBTRACT', fine, .5), .55)), .10, .24)
    scuff = k.math('MULTIPLY', k.step(k.noise(9, 5, .7), .62, .70), k.step(fine, .38, .60))
    worn = k.math('MAXIMUM', worn, scuff)
    base = k.mix(k.math('MULTIPLY', worn, .92), paint, bare)
    ao = k.ao(.05)
    base = k.mix(k.math('MULTIPLY', k.step(ao, .95, .30), .72), base, (.014, .012, .008))
    base = k.mix(k.math('MULTIPLY', k.step(k.noise(7, 5, .7), .52, .80), .35), base, L('4a3a26'))
    low = k.step(y, .20, .02)   # street dirt splashed up its foot
    base = k.mix(k.math('MULTIPLY', low, .45), base, L('3b3226'))
    base = k.mix(nail, base, L('5a4535'))
    rough = k.math('ADD', .74, k.math('MULTIPLY', worn, .14))
    nor = k.bump(fine, .0016, .8)
    nor = k.bump(rings, .0014, .5, nor)
    nor = k.bump(worn, .0012, -.5, nor)
    nor = k.bump(nail, .0020, .8, nor)
    return finish(k, m, base, rough, k.math('MULTIPLY', nail, .5), nor)


def cloth(name, base, light, threads=620, dirt=.35):
    """Woven cloth: threads that catch the light, rubbed pale on its rims, dirt in its folds."""
    m, k = start(name)
    x, y, z = spot(k)
    w = 2 * math.pi * threads
    s = lambda v: k.math('SINE', k.math('MULTIPLY', v, w))
    weave = k.math('ADD', k.math('MULTIPLY', s(k.math('ADD', x, k.math('MULTIPLY', y, .5))), s(k.math('ADD', z, k.math('MULTIPLY', y, .5)))), k.math('MULTIPLY', k.noise(900, 2), .8))
    c = k.mix(k.math('MULTIPLY', k.step(k.noise(9, 4, .65), .40, .75), .55), L(base), L(light))
    c = k.mix(k.math('MULTIPLY', k.step(k.edge(.010), .03, .20), .40), c, L(light))
    c = k.mix(k.math('MULTIPLY', k.step(weave, .3, -.6), .35), c, tuple(v * .5 for v in L(base)))
    c = k.mix(k.math('MULTIPLY', k.step(k.ao(.03), .95, .25), .70), c, tuple(v * .12 for v in L(base)))
    c = k.mix(k.math('MULTIPLY', k.step(k.noise(14, 5, .7), .55, .80), dirt), c, L('5a4a34'))
    nor = k.bump(weave, .0012, .55)
    nor = k.bump(k.noise(24, 3, .6), .006, .35, nor)
    return finish(k, m, c, .95, 0., nor)


def letter(m, mask, colour):
    """Lays a mask's paint over whatever a finished material has for a colour."""
    k = N(m)
    q = k.p.inputs['Base Color']
    k.set(q, k.mix(mask(k), q.links[0].from_socket if q.links else tuple(q.default_value)[:3], colour))
    return m


def frost(name, thick):
    """Rime: hoar crystals, white where it stands up, a cold grey-blue in its hollows. Kept clear of the spit's turquoise."""
    m, k = start(name)
    n = k.noise(120, 5, .75)
    c = k.mix(k.step(n, .30, .70), L('9fb4c6'), L('f1f6fa'))
    c = k.mix(k.math('MULTIPLY', k.step(k.ao(.025), .95, .35), .55), c, L('6f8aa2'))
    spark = k.step(k.noise(420, 2, .6), .66, .74)
    c = k.mix(spark, c, (.98, .99, 1.))
    nor = k.bump(n, .0045 if thick else .0015, .9)
    nor = k.bump(k.noise(420, 2), .0012, .8, nor)
    return finish(k, m, c, k.math('SUBTRACT', .62, k.math('MULTIPLY', spark, .40)), 0., nor)


def build(name, fit):
    if name in ('woodX', 'lidX'):
        return wood(name, 0)
    if name in ('woodZ', 'lidZ'):
        return wood(name, 2)
    if name == 'woodY':
        return wood(name, 1)
    if name == 'woodB':
        return wood(name, 0, math.atan2(.392, .99))
    if name == 'medCloth':
        return cloth(name, '3f7038', '6b9a58')
    if name == 'medEdge':
        return cloth(name, '2c4f28', '55803f')
    if name == 'webbing':
        return cloth(name, *WEBBING, 420)
    if name == 'cross':
        return cloth(name, 'dcd8ca', 'f4f1e6', 520, .10)
    if name == 'gauze':
        return cloth(name, 'cfc9b6', 'ece7d8', 380, .15)
    if name == 'leather':
        m, k = start(name)
        n = k.noise(260, 3, .6)
        c = k.mix(k.step(k.noise(8, 4, .65), .4, .75), L('3a4326'), L('566039'))
        c = k.mix(k.math('MULTIPLY', k.step(k.math('ADD', k.edge(.006), k.math('MULTIPLY', k.noise(60, 3), .2)), .13, .30), .8), c, L('9c8a5e'))
        c = k.mix(k.math('MULTIPLY', k.step(k.ao(.02), .95, .3), .6), c, (.01, .012, .006))
        return finish(k, m, c, .72, 0., k.bump(n, .0014, .7))
    if name == 'paper':
        m, k = start(name)
        x, y, z = spot(k)
        leaves = k.math('SINE', k.math('MULTIPLY', y, 2 * math.pi * 420))
        c = k.mix(k.step(leaves, -.2, .7), L('8f7f5c'), L('dccfa6'))
        return finish(k, m, k.mix(k.math('MULTIPLY', k.step(k.noise(16, 4), .5, .75), .5), c, L('a58c5e')), .95)
    if name == 'tape':
        m, k = start(name)
        n = k.noise(48, 4, .7)
        c = k.mix(k.step(n, .35, .75), L('d9a81f'), L('f2cb45'))
        c = k.mix(k.math('MULTIPLY', k.step(k.noise(20, 5, .75), .58, .74), .45), c, L('6d5524'))
        c = k.mix(k.math('MULTIPLY', k.step(k.ao(.012), .95, .3), .6), c, L('4a3508'))
        x, y, z = spot(k)
        ridge = k.math('SINE', k.math('ADD', k.math('MULTIPLY', x, 2 * math.pi * 260), k.math('MULTIPLY', k.noise(30, 2), 3)))
        return finish(k, m, c, .62, 0., k.bump(ridge, .0006, .35, k.bump(n, .002, .5)))
    if name == 'chem':
        # A lit tube: brightest in its middle, duller where the plastic thickens at the rim.
        m, k = start(name)
        f = k.n('LayerWeight')
        f.inputs[0].default_value = .5
        n = k.noise(30, 3, .6)
        c = k.mix(k.step(n, .35, .7), L('8fdc46'), L('c8f58a'))
        c = k.mix(k.math('MULTIPLY', k.step(k.ao(.02), .95, .30), .6), c, L('3f7a1c'))
        c = k.mix(k.math('MULTIPLY', k.step(k.noise(70, 3), .62, .70), .4), c, L('5c8f34'))
        return finish(k, m, c, .28)
    if name == 'cryoPaint':
        gunmat.D['cryoPaint'] = ('b9c6cf', '7d8a92', .42, 0, .7, .45, 'paint', .15)
        m = gunmat.make(name)

        def mark(k):
            x, y, z = spot(k, fit)
            ink = stencil(k, 'snow', k.math('ADD', x, .058), k.math('MULTIPLY', z, -1), .124, .124)[0]
            return k.math('MULTIPLY', k.math('MULTIPLY', ink, k.step(k.math('SUBTRACT', y, .11), .0, .01)), .95)
        return letter(m, mark, L('1f4f7d'))
    if name in ('rime', 'ice'):
        return frost(name, name == 'rime')
    if name == 'dial':
        m, k = start(name)
        return finish(k, m, L('e8e6dc'), .4)
    m = gunmat.make(name)
    if name == 'can':
        def text(k):
            x, y, z = spot(k, fit)
            u = k.math('MULTIPLY', x, k.math('SIGN', z))
            ink = stencil(k, 'can', u, k.math('SUBTRACT', y, .058), .270, .090)[0]
            return k.math('MULTIPLY', k.math('MULTIPLY', ink, facing(k, 2)), k.step(k.noise(90, 3), .3, .45))
        letter(m, text, L('d9b23a'))
    return m


def apply(objs):
    made = {}
    for o in objs:
        t = o['mat']
        if t not in made:
            made[t] = build(t, tuple(o.get('fit', (1., 0., 0., 0.))))
        o.data.materials.clear()
        o.data.materials.append(made[t])
    return made
