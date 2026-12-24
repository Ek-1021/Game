"""The masks painted on the loot: stencils, nail heads, the snowflake, the gauge's dial -> tex/loot_<name>.png.
White is paint. Red, green and blue may hold different masks (see each function)."""
import math
import os
from PIL import Image, ImageDraw, ImageFont
from paths import WORK as S

FONTS = ('/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-ExtraBold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')


def font(px):
    for f in FONTS:
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    return ImageFont.load_default(px)


def lettering(text, px, bridge=.10):
    """Text cut as a stencil: every letter keeps a bridge down its middle."""
    f = font(px)
    x0, y0, x1, y1 = f.getbbox(text)
    im = Image.new('L', (x1 - x0 + 4, y1 - y0 + 4), 0)
    d = ImageDraw.Draw(im)
    d.text((2 - x0, 2 - y0), text, font=f, fill=255)
    step = f.getlength('0')
    for i, c in enumerate(text):
        if c in '046890ABDOPQR':
            x = 2 - x0 + step * (i + .5)
            d.rectangle((x - px * bridge / 2, 0, x + px * bridge / 2, im.height), fill=0)
    return im


def star(d, x, y, r, inner=.42, fill=255):
    d.polygon([(x + math.sin(math.pi * i / 5) * (r if i % 2 == 0 else r * inner), y - math.cos(math.pi * i / 5) * (r if i % 2 == 0 else r * inner)) for i in range(10)], fill=fill)


def nails(im, spots, r):
    d = ImageDraw.Draw(im)
    for x, y in spots:
        d.ellipse((x - r, y - r, x + r, y + r), fill=255)


def draw():
    k = 900   # pixels to the metre
    # The long side, 1.2 × 0.7 m: red stencil paint, green nail heads.
    w, h = int(1.2 * k), int(.7 * k)
    paint, nail = Image.new('L', (w, h), 0), Image.new('L', (w, h), 0)
    at = lambda x, y: (int((x + .6) * k), int((.7 - y) * k))
    for text, px, x, y in (('7.62', 128, -.27, .475), ('LOT 47', 58, -.36, .355), ('No 19', 66, .33, .175), ('SUPPLY', 60, 0, .588)):
        t = lettering(text, px)
        c = at(x, y)
        paint.paste(255, (c[0] - t.width // 2, c[1] - t.height // 2), t)
    d = ImageDraw.Draw(paint)
    cx, cy = at(.42, .30)
    for i in (-1, 1):   # this way up
        x = cx + i * 26
        d.polygon([(x, cy - 46), (x - 19, cy - 14), (x - 7, cy - 14), (x - 7, cy + 40), (x + 7, cy + 40), (x + 7, cy - 14), (x + 19, cy - 14)], fill=255)
    d.rectangle((cx - 50, cy + 46, cx + 50, cy + 54), fill=255)
    spots = [at(sx * x, y) for sx in (-1, 1) for x in (.525, .557) for y in (.085, .121, .57, .606)]
    spots += [at(sx * x, y) for sx in (-1, 1) for x in (.525, .557) for y in (.20, .27, .345, .42, .49)]
    spots += [at(x, y) for x in (-.42, -.15, .15, .42) for y in (.088, .604)]
    nails(nail, spots, 6)
    Image.merge('RGB', (paint, nail, paint)).save(f'{S}/tex/loot_side.png')
    # The end, 0.8 × 0.7 m.
    w = int(.8 * k)
    paint, nail = Image.new('L', (w, h), 0), Image.new('L', (w, h), 0)
    at = lambda x, y: (int((x + .4) * k), int((.7 - y) * k))
    for text, px, x, y in (('47-19', 78, 0, .225),):
        t = lettering(text, px)
        c = at(x, y)
        paint.paste(255, (c[0] - t.width // 2, c[1] - t.height // 2), t)
    nails(nail, [at(sx * x, y) for sx in (-1, 1) for x in (.325, .357) for y in (.085, .121, .20, .27, .345, .42, .49, .57, .606)] + [at(x, y) for x in (-.15, .15) for y in (.088, .604)], 6)
    Image.merge('RGB', (paint, nail, paint)).save(f'{S}/tex/loot_end.png')
    # The lid from above, 1.2 × 0.8 m: the star in a broken ring.
    w, h = int(1.2 * k), int(.8 * k)
    paint, nail = Image.new('L', (w, h), 0), Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(paint)
    c = (w // 2, h // 2)
    star(d, *c, .205 * k)
    r = .272 * k
    for i in range(4):
        d.arc((c[0] - r, c[1] - r, c[0] + r, c[1] + r), 45 + i * 90 + 7, 45 + (i + 1) * 90 - 7, fill=255, width=int(.026 * k))
    for text, x, y in (('47', -.37, .24), ('19', .37, -.24)):
        t = lettering(text, 84)
        paint.paste(255, (int((x + .6) * k) - t.width // 2, int((y + .4) * k) - t.height // 2), t)
    nails(nail, [(int((sx * x + .6) * k), int((z + .4) * k)) for sx in (-1, 1) for x in (.497, .533) for z in (-.33, -.29, -.17, -.13, -.02, .02, .13, .17, .29, .33)], 6)
    Image.merge('RGB', (paint, nail, paint)).save(f'{S}/tex/loot_lid.png')
    # The can's side.
    im = Image.new('L', (900, 300), 0)
    for text, px, y in (('CAL .50', 170, 40), ('100 LINKED TRACER', 72, 215)):
        t = lettering(text, px)
        im.paste(255, (450 - t.width // 2, y), t)
    im.save(f'{S}/tex/loot_can.png')
    # The bottle's mark: a six-armed snowflake, its barbs, a ring.
    n = 512
    im = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(im)
    d.ellipse((14, 14, n - 14, n - 14), outline=255, width=26)
    for i in range(6):
        a = math.radians(60 * i)
        p = lambda r, t=0.: (n / 2 + math.sin(a) * r + math.cos(a) * t, n / 2 - math.cos(a) * r + math.sin(a) * t)
        d.line((*p(0), *p(196)), fill=255, width=26)
        for r, t in ((78, 46), (132, 50)):
            for s in (-1, 1):
                d.line((*p(r), *p(r + t * .75, s * t)), fill=255, width=22)
    im.save(f'{S}/tex/loot_snow.png')
    # The gauge's dial: ticks and a needle.
    im = Image.new('L', (128, 128), 0)
    d = ImageDraw.Draw(im)
    for i in range(9):
        a = math.radians(-135 + 270 * i / 8)
        d.line((64 + math.sin(a) * 40, 64 - math.cos(a) * 40, 64 + math.sin(a) * 56, 64 - math.cos(a) * 56), fill=255, width=6)
    d.line((64, 64, 64 - 34, 64 - 26), fill=255, width=8)
    im.save(f'{S}/tex/loot_dial.png')


if __name__ == '__main__':
    draw()
