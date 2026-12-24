"""loot1.blend -> crate.snm, loot_<kind>.snm and the atlas's three textures, in snm/."""
import bpy
import numpy as np
from PIL import Image, ImageFilter
from paths import WORK as S
from rigid import write

bpy.ops.wm.open_mainfile(filepath=S + '/sol/loot1.blend')
write(f'{S}/snm/crate.snm', ['crate', 'crateLid'], ['crate'])
for kind in ('heal', 'damage', 'attackSpeed', 'xpGain', 'magnet', 'freeze', 'levelUp'):
    write(f'{S}/snm/loot_{kind}.snm', [kind])


def read(name, mask, mode='RGB'):
    """A baked map as floats, its islands grown over the empty texels round them, so that no border takes in the empty colour."""
    a = np.asarray(Image.open(f'{S}/sol/loot_{name}.png').convert(mode), np.float32)
    a = a[..., None] if a.ndim == 2 else a
    known = np.asarray(Image.open(f'{S}/sol/loot_{mask}.png').convert('L')) > 250
    mean = a[known].mean(0)
    a = np.where(known[..., None], a, 0)
    for _ in range(10):
        total, n = np.zeros_like(a), np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            total += np.roll(a, (dy, dx), (0, 1))
            n += np.roll(known, (dy, dx), (0, 1))
        grow = ~known & (n > 0)
        a[grow] = total[grow] / n[grow][:, None]
        known = known | grow
    return np.where(known[..., None], a, mean)


def image(a, size=None):
    im = Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8).squeeze())
    return im.resize((size, size), Image.LANCZOS) if size else im


col = read('col', 'mask')
W = len(col)
ao = image(read('ao', 'mask2', 'L')).filter(ImageFilter.GaussianBlur(.8)).resize((W, W), Image.LANCZOS)
image(col * (.42 + .58 * np.asarray(ao, np.float32)[..., None] / 255)).save(S + '/snm/loot_col.webp', quality=86, method=6)
# All three axes of the normal: nothing here shines by itself, so blue is free to hold the z.
image(read('nor', 'mask'), W // 2).save(S + '/snm/loot_nrm.jpg', quality=88, subsampling=0)
orm = np.concatenate([read(n, 'mask2', 'L') for n in ('ao', 'rough', 'metal')], -1)
image(orm).save(S + '/snm/loot_orm.jpg', quality=78, subsampling=0)
