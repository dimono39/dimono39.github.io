# -*- coding: utf-8 -*-
"""Сборка промо-материалов «Сектора 17» из QA-скриншотов."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(r"C:\Users\Acer\Documents\GitHub\dimono39.github.io")
SRC = ROOT / "_ktp_work" / "sector17"
OUT = ROOT / "projects" / "sector-17" / "media"
OUT.mkdir(parents=True, exist_ok=True)

FILES = {
    "title.jpg": "shot-title.png",
    "base-day.jpg": "shot-day.png",
    "base-night.jpg": "shot-night.png",
    "anomaly.jpg": "shot-anomaly.png",
    "voshod.jpg": "shot-voshod.png",
    "quiet.jpg": "shot-quiet2.png",
    "helios.jpg": "shot-helios.png",
    "emission.jpg": "shot-emission.png",
    "intro.jpg": "shot-intro.png",
    "inventory.jpg": "cdp-inv.png",
    "map.jpg": "cdp-map.png",
    "ending.jpg": "cdp-ending.png",
    "mobile-game.jpg": "shot-mobile-game.png",
}


def save_jpg(src, dst, quality=86, max_w=None):
    im = Image.open(src).convert("RGB")
    if max_w and im.width > max_w:
        h = round(im.height * max_w / im.width)
        im = im.resize((max_w, h), Image.LANCZOS)
    im.save(dst, "JPEG", quality=quality, optimize=True, progressive=True)
    return im.size


for dst, src in FILES.items():
    p = SRC / src
    if not p.exists():
        print("MISSING", src)
        continue
    size = save_jpg(p, OUT / dst)
    print("OK", dst, size, (OUT / dst).stat().st_size // 1024, "KB")

# Вертикальная обложка 1080x1920.
vp = SRC / "promo-vertical.png"
if vp.exists():
    im = Image.open(vp).convert("RGB")
    im.save(OUT / "promo-cover.jpg", "JPEG", quality=90, optimize=True, progressive=True)
    print("OK promo-cover.jpg", im.size, (OUT / "promo-cover.jpg").stat().st_size // 1024, "KB")

# OG-обложка 1200x630: титульный арт с логотипом.
tp = SRC / "shot-title.png"
if tp.exists():
    im = Image.open(tp).convert("RGB")
    # Берём центрально-правую часть с логотипом и артом, затем ресайз.
    target = (1200, 630)
    scale = max(target[0] / im.width, target[1] / im.height)
    nw, nh = round(im.width * scale), round(im.height * scale)
    im = im.resize((nw, nh), Image.LANCZOS)
    left = max(0, (nw - target[0]) // 2)
    top = max(0, (nh - target[1]) // 2)
    im = im.crop((left, top, left + target[0], top + target[1]))
    im.save(OUT / "og-cover.jpg", "JPEG", quality=88, optimize=True, progressive=True)
    print("OK og-cover.jpg", im.size, (OUT / "og-cover.jpg").stat().st_size // 1024, "KB")
