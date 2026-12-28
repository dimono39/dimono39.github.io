# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os, math, random

base = r'C:\Users\Acer\Documents\GitHub\dimono39.github.io\projects\ulov\assets'
os.makedirs(os.path.join(base, 'icons'), exist_ok=True)

PINE = (18, 59, 48, 255)
PINE_DEEP = (11, 38, 32, 255)
CREAM = (246, 240, 226, 255)
ACCENT = (232, 173, 101, 255)
GOLD = (201, 103, 44, 255)

def emblem(size, maskable=False, bg=PINE):
    S = 1024
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, S, S], fill=bg)
        scale = 0.72
        cx, cy = S/2, S/2
    else:
        d.rounded_rectangle([0, 0, S, S], radius=220, fill=bg)
        scale = 0.92
        cx, cy = S/2, S/2 + 10
    # subtle inner background circle
    if not maskable:
        d.ellipse([cx-410*scale, cy-410*scale, cx+410*scale, cy+410*scale], fill=(23, 73, 59, 255))
    # ring
    r = 330 * scale
    d.ellipse([cx-r, cy-r, cx+r, cy+r], outline=CREAM, width=int(24*scale))
    # fish body + tail + fins (coordinates relative to original 1024 design, then scaled/centered)
    def T(x, y):
        return (cx + (x-512)*scale, cy + (y-500)*scale)
    body = [T(248, 512), T(300, 445), T(410, 405), T(545, 400), T(665, 430), T(748, 480), T(800, 512), T(748, 544), T(665, 594), T(545, 624), T(410, 619), T(300, 579)]
    d.polygon(body, fill=CREAM)
    # smooth body illusion: top/bottom ellipses
    d.ellipse([T(250, 405)[0], T(250, 405)[1], T(800, 620)[0], T(800, 620)[1]], fill=CREAM)
    # re-cut tail and fins after ellipse
    tail = [T(725, 512), T(880, 420), T(862, 512), T(880, 604)]
    d.polygon(tail, fill=CREAM)
    # dorsal fin
    dorsal = [T(500, 402), T(548, 322), T(635, 397)]
    d.polygon(dorsal, fill=CREAM)
    # ventral fin accent
    ventral = [T(475, 612), T(535, 690), T(585, 606)]
    d.polygon(ventral, fill=ACCENT)
    # gill and mouth cutout in pine
    d.arc([T(342, 440)[0], T(342, 440)[1], T(505, 612)[0], T(505, 612)[1]], start=285, end=75, fill=PINE, width=int(20*scale))
    d.arc([T(248, 480)[0], T(248, 480)[1], T(315, 545)[0], T(315, 545)[1]], start=12, end=105, fill=PINE, width=int(14*scale))
    # eye
    ex, ey = T(365, 488)
    er = 19 * scale
    d.ellipse([ex-er, ey-er, ex+er, ey+er], fill=PINE)
    d.ellipse([ex-er*0.6, ey-er*0.85, ex+er*0.2, ey-er*0.05], fill=CREAM)
    # accent sun/dot in upper right
    sx, sy = T(768, 286)
    sr = 25 * scale
    d.ellipse([sx-sr, sy-sr, sx+sr, sy+sr], fill=ACCENT)
    # small stars / bubbles
    for (bx, by, br) in [(260, 320, 7), (310, 275, 4), (800, 360, 5), (765, 640, 4)]:
        x, y = T(bx, by)
        r2 = br * scale
        d.ellipse([x-r2, y-r2, x+r2, y+r2], fill=ACCENT)
    img = img.resize((size, size), Image.LANCZOS)
    return img

for size, name in [(192, 'icon-192.png'), (512, 'icon-512.png'), (180, 'apple-touch-icon.png'), (96, 'icon-96.png')]:
    emblem(size).save(os.path.join(base, 'icons', name))
emblem(512, maskable=True).save(os.path.join(base, 'icons', 'maskable-512.png'))
emblem(512, maskable=True).save(os.path.join(base, 'icons', 'icon-maskable.png'))
print('icons done')

# OG-cover 1200x630, пишем фон и оставляем место под типографику; затем рендерим поверх HTML.
W, H = 1200, 630
bg = Image.new('RGB', (W, H), (14, 37, 46))
d = ImageDraw.Draw(bg)
# gradient sky
for y in range(H):
    t = y / H
    c = (int(14 + 10*t), int(37 + 17*t), int(46 + 18*t))
    d.line([(0, y), (W, y)], fill=c)
random.seed(39)
for _ in range(120):
    x = random.randint(0, W); y = random.randint(0, 380); r = random.choice([1, 1, 1, 2])
    d.ellipse([x-r, y-r, x+r, y+r], fill=(215, 225, 215))
# moon
for rr, alpha in [(150, 8), (120, 10), (96, 14)]:
    overlay = Image.new('RGBA', (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(overlay)
    od.ellipse([900-rr, 160-rr, 900+rr, 160+rr], fill=(240, 232, 210, alpha))
    bg = Image.alpha_composite(bg.convert('RGBA'), overlay).convert('RGB'); d = ImageDraw.Draw(bg)
d.ellipse([900-68, 160-68, 900+68, 160+68], fill=(238, 231, 212))
d.ellipse([872, 133, 894, 155], fill=(217, 208, 188))
d.ellipse([930, 176, 946, 192], fill=(217, 208, 188))
# contours
for k in range(8):
    pts = []
    for x in range(-20, 1220, 20):
        yy = 500 - k*23 + math.sin(x/90 + k*0.9)*34 + math.sin(x/43 + k)*9
        pts.append((x, yy))
    d.line(pts, fill=(50, 94, 98), width=2)
# hills / snow
d.polygon([(0, 520), (150, 430), (300, 470), (470, 380), (620, 450), (790, 390), (980, 470), (1200, 420), (1200, 630), (0, 630)], fill=(18, 58, 66))
d.polygon([(0, 560), (220, 500), (420, 520), (620, 470), (850, 530), (1050, 500), (1200, 520), (1200, 630), (0, 630)], fill=(13, 44, 53))
# silhouettes of trees on right
def pine(cx, base_y, h, col=(10, 34, 42)):
    w = h*0.48
    for i, (wd, top) in enumerate([(0.44, 0.0), (0.62, 0.26), (0.82, 0.48)]):
        d.polygon([(cx, base_y - h + top*h), (cx + w*wd, base_y - h*(0.30 - top*0.0)), (cx - w*wd, base_y - h*(0.30 - top*0.0))], fill=col)
    d.rectangle([cx-7, base_y-32, cx+7, base_y], fill=(8, 27, 34))
for cx, by, h in [(990, 560, 290), (1070, 600, 240), (1140, 575, 200), (945, 590, 170), (880, 610, 130)]:
    pine(cx, by, h)
# snow foreground
d.polygon([(0, 610), (220, 585), (470, 600), (720, 575), (1000, 605), (1200, 580), (1200, 630), (0, 630)], fill=(223, 233, 228))
bg.save(os.path.join(base, 'og-cover.png'))
print('og background done')
