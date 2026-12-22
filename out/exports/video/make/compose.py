import json, math, os, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
both = Image.open(Path(__file__).resolve().parents[2] / 'pictures' / 'mine-4-both.png').convert('RGB')
SC = 720 / (40 * 32)
flat = both.crop((40, 114, 40 + 37*32, 114 + 40*32)).resize((round(37*32*SC), 720), Image.LANCZOS).convert('RGBA')
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
big, small = ImageFont.truetype(F, 34), ImageFont.truetype(F, 22)
path = json.load(open(src + '/path.json'))
W = 40 + flat.width + 24 + 1280 + 40; W += W % 2; H = 120 + 720 + 40
base = Image.new('RGB', (W, H), (23, 20, 28)); d = ImageDraw.Draw(base)
d.text((40, 30), '2D: a Tiled map', fill='white', font=big)
d.text((40, 76), 'Kenney\u2019s Tiny Dungeon', fill=(190, 185, 200), font=small)
x3 = 40 + flat.width + 24
d.text((x3, 30), '3D: the same map, as a glTF file, at eye level', fill='white', font=big)
d.text((x3, 76), 'KayKit\u2019s Dungeon Remastered, in three.js', fill=(190, 185, 200), font=small)
for i, fr in enumerate(path['frames']):
    f = src + f'/f{i:04d}.jpg'
    if not os.path.exists(f): break
    m = flat.copy(); over = Image.new('RGBA', m.size); od = ImageDraw.Draw(over)
    px, py, a = fr['x']*32*SC, (fr['y']+1)*32*SC, math.radians(fr['heading'])
    fov, L = math.radians(35), 120
    od.polygon([(px, py)] + [(px + L*math.sin(a+s), py - L*math.cos(a+s)) for s in (-fov, fov)], fill=(255, 214, 64, 90), outline=(255, 214, 64, 255), width=3)
    od.ellipse((px-9, py-9, px+9, py+9), fill=(255, 214, 64, 255), outline=(30, 25, 40, 255), width=3)
    m = Image.alpha_composite(m, over).convert('RGB')
    out = base.copy(); out.paste(m, (40, 120)); out.paste(Image.open(f), (x3, 120))
    out.save(dst + f'/c{i:04d}.jpg', quality=92)
print('composed', i + 1, (W, H))
