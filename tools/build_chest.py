#!/usr/bin/env python3
"""Baut aus den beiden Truhen-Vorlagen die UI-Bilder für die Schatzkammer.

Beide Zustände (geschlossen/offen) müssen denselben Kasten in derselben Größe
zeigen, sonst springt die Truhe beim Öffnen. Der Maßstab wird deshalb nicht an
der Gesamthöhe (der offene Deckel ragt nach oben), sondern an der Breite des
unteren Bildbereichs ausgerichtet – das ist der Truhenkasten.

Aufruf:
    .venv/bin/python tools/build_chest.py
"""
from __future__ import annotations

import json
import os

import numpy as np
from PIL import Image

from import_sprite import cut_white_background, drop_ground_shadow

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'public', 'assets', 'ui')

CANVAS = (760, 700)
BOTTOM = 660
BOX_WIDTH = 560  # Breite des Truhenkastens auf der Zeichenfläche


def load(path: str) -> Image.Image:
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.int16)
    mask = cut_white_background(rgb)
    mask = drop_ground_shadow(rgb, mask)
    rgba = np.dstack([rgb.astype(np.uint8), (mask * 255).astype(np.uint8)])
    img = Image.fromarray(rgba, 'RGBA')
    bbox = img.getbbox()
    return img.crop(bbox)


def box_extent(img: Image.Image) -> tuple[int, int, int, int]:
    """Breite/Mitte des unteren Bildbereichs (Truhenkasten)."""
    alpha = np.asarray(img)[:, :, 3]
    h = alpha.shape[0]
    lower = alpha[int(h * 0.55):]
    cols = np.flatnonzero(lower.any(axis=0))
    return int(cols[0]), int(cols[-1]), int(cols[0] + cols[-1]) // 2, h


def place(img: Image.Image) -> Image.Image:
    x0, x1, mid, h = box_extent(img)
    width = x1 - x0 + 1
    scale = BOX_WIDTH / width
    resized = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)
    mid_scaled = round(mid * scale)
    canvas = Image.new('RGBA', CANVAS, (0, 0, 0, 0))
    left = CANVAS[0] // 2 - mid_scaled
    top = BOTTOM - resized.height
    canvas.alpha_composite(resized, (left, top))
    return canvas


def content_box(a: Image.Image, b: Image.Image) -> tuple[int, int, int, int]:
    """Gemeinsamer Beschnitt beider Zustände – die Ausrichtung bleibt gleich."""
    mask = (np.asarray(a)[:, :, 3] > 0) | (np.asarray(b)[:, :, 3] > 0)
    rows = np.flatnonzero(mask.any(axis=1))
    cols = np.flatnonzero(mask.any(axis=0))
    return int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    closed = place(load(os.path.join(ROOT, 'artifacts', 'sprite-src', 'chest-closed34-gen.jpg')))
    opened = place(load(os.path.join(ROOT, 'artifacts', 'sprite-src', 'chest-open34-gen.jpg')))
    box = content_box(closed, opened)
    closed = closed.crop(box)
    opened = opened.crop(box)

    manifest = {}
    for key, name, img in (('closed', 'chest-closed.webp', closed), ('open', 'chest-open.webp', opened)):
        target = os.path.join(OUT_DIR, name)
        img.save(target, 'WEBP', quality=88, method=6)
        manifest[key] = {
            'file': name,
            'width': img.width,
            'height': img.height,
            'bytes': os.path.getsize(target),
        }
        print(f'{name}: {img.width}x{img.height}, {os.path.getsize(target) // 1024} kB')
    with open(os.path.join(OUT_DIR, 'chest.json'), 'w', encoding='utf-8') as fh:
        json.dump(manifest, fh, indent=2)
        fh.write('\n')
    for old in ('chest-closed.png', 'chest-open.png'):
        stale = os.path.join(OUT_DIR, old)
        if os.path.exists(stale):
            os.remove(stale)
    preview = Image.new('RGBA', (closed.width * 2 + 20, closed.height), (20, 15, 9, 255))
    preview.alpha_composite(closed, (0, 0))
    preview.alpha_composite(opened, (closed.width + 20, 0))
    preview.convert('RGB').save('/tmp/chest-pair.png')
    print('Vorschau: /tmp/chest-pair.png')


if __name__ == '__main__':
    main()
