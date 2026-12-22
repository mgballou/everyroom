import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
pictures = Path(__file__).resolve().parents[2] / 'pictures'
both = Image.open(pictures / 'mine-4-both.png').convert('RGB')
flat = both.crop((40, 114, 40 + 37*32, 114 + 40*32))
F = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
big, small = ImageFont.truetype(F, 34), ImageFont.truetype(F, 24)
shots = {  # name: (camera square x, y, heading in degrees from north, clockwise), caption
  'eye-start': (28.5, 37.0, 0, 'Standing in the start room, looking north up the hallway'),
  'eye-fight': (30.7, 25.3, -20, 'In the next room, looking up the hallway to the big fight'),
  'eye-hall': (4.05, 16.0, 90, 'In the room on the left, looking east down the long hallway'),
}
for name, (cx, cy, head, cap) in shots.items():
    m = flat.copy(); d = ImageDraw.Draw(m)
    px, py = cx*32, (cy+1)*32
    a = math.radians(head); fov = math.radians(31); L = 260
    pts = [(px, py)] + [(px + L*math.sin(a+s), py - L*math.cos(a+s)) for s in (-fov, fov)]
    over = Image.new('RGBA', m.size); od = ImageDraw.Draw(over)
    od.polygon(pts, fill=(255, 214, 64, 90), outline=(255, 214, 64, 255), width=4)
    od.ellipse((px-14, py-14, px+14, py+14), fill=(255, 214, 64, 255), outline=(30, 25, 40, 255), width=4)
    m = Image.alpha_composite(m.convert('RGBA'), over).convert('RGB')
    m = m.resize((round(m.width*900/m.height), 900), Image.LANCZOS)
    eye = Image.open(f'export/shots/mine-4-{name}.png').convert('RGB')
    W = m.width + 24 + eye.width + 80; H = 900 + 150
    out = Image.new('RGB', (W, H), (23, 20, 28)); od = ImageDraw.Draw(out)
    out.paste(m, (40, 120)); out.paste(eye, (40 + m.width + 24, 120))
    od.text((40, 30), '2D: a Tiled map', fill='white', font=big)
    od.text((40, 76), 'The yellow wedge is where the camera stands', fill=(190, 185, 200), font=small)
    od.text((40 + m.width + 24, 30), '3D: the same map, as a glTF file', fill='white', font=big)
    od.text((40 + m.width + 24, 76), cap, fill=(190, 185, 200), font=small)
    out.save(pictures / f'mine-4-pair-{name}.png')
    print(name, out.size)
