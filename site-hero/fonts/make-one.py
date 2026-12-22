# Everyroom One: the 1 of Routed Gothic with a flag, so that in code nobody takes it for an I.
import math, sys
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
src, out = sys.argv[1:]
f = TTFont(src); o = subset.Options(); o.name_IDs = ["*"]; o.notdef_outline = True
s = subset.Subsetter(o); s.populate(unicodes=[0x31]); s.subset(f)
pen = TTGlyphPen(None); f.getGlyphSet()["one"].draw(TransformPen(pen, (1, 0, 0, 1, 104, 0)))
(ax, ay), (bx, by), r = (280, 688), (112, 556), 48
turn = math.atan2(by - ay, bx - ax); ring = []
for (cx, cy), start in (((bx, by), turn + math.pi / 2), ((ax, ay), turn - math.pi / 2)):
    ring += [(round(cx + r * math.cos(start - i * math.pi / 8)), round(cy + r * math.sin(start - i * math.pi / 8))) for i in range(9)]
area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))
if area > 0: ring.reverse()  # filled the same way round as the stem
pen.moveTo(ring[0]); [pen.lineTo(p) for p in ring[1:]]; pen.closePath()
f["glyf"]["one"] = pen.glyph(); f["hmtx"]["one"] = (456, 64)
for n in f["name"].names:
    if n.nameID in (1, 3, 4, 6, 16): n.string = "EveryroomOne" if n.nameID == 6 else "Everyroom One"
f.flavor = "woff2"; f.save(out)
