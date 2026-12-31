#!/usr/bin/env python3
"""Schneidet eine 1x4-Reihe (vier Evolutionsstufen) in Einzelbilder.

Die Support-Klassen liegen nicht im 4x4-Evolutions-Sheet. Ihre Reihen werden
als Bild erzeugt (gemeinsamer Stil, flacher Hintergrund) und hier genauso
aufbereitet wie die Sheet-Zellen: Hintergrund per Flood-Fill von den Rändern
entfernen, Figur freistellen, auf dieselbe Figurenhöhe bringen.

Die Reihen liegen unter `assets-source/rows/<klasse>.jpg`.

Aufruf:
    .venv/bin/python tools/import_row.py assets-source/rows/paladin.jpg paladin
    .venv/bin/python tools/import_row.py <bild> <klasse> [--bg 95,59,105]
"""
from __future__ import annotations

import os
import sys
from collections import deque

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "assets", "characters")
HEIGHT = 250  # Zielhöhe der Figur in Pixeln (wie die Sheet-Originale)


def foreground(rgb: np.ndarray, bg: tuple[int, int, int], tol: int) -> np.ndarray:
    """Alles, was vom Bildrand aus nicht als Hintergrund erreichbar ist."""
    h, w, _ = rgb.shape
    reachable = np.zeros((h, w), dtype=bool)
    target = np.array(bg)
    near = np.abs(rgb - target).sum(2) <= tol
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near[y, x] and not reachable[y, x]:
                reachable[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near[y, x] and not reachable[y, x]:
                reachable[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not reachable[ny, nx]:
                reachable[ny, nx] = True
                q.append((ny, nx))
    return ~reachable


def components(mask: np.ndarray) -> list[tuple[int, tuple[int, int, int, int]]]:
    """Zusammenhängende Bereiche mit Fläche und Bounding-Box."""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    out: list[tuple[int, tuple[int, int, int, int]]] = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            q = deque([(y, x)])
            seen[y, x] = True
            area = 0
            x0 = x1 = x
            y0 = y1 = y
            while q:
                cy, cx = q.popleft()
                area += 1
                x0, x1 = min(x0, cx), max(x1, cx)
                y0, y1 = min(y0, cy), max(y1, cy)
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            out.append((area, (x0, y0, x1 + 1, y1 + 1)))
    return out


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit("Aufruf: import_row.py <bild> <klasse> [--bg r,g,b]")
    src_path, class_id = sys.argv[1], sys.argv[2]
    bg = (95, 59, 105)
    if "--bg" in sys.argv:
        bg = tuple(int(v) for v in sys.argv[sys.argv.index("--bg") + 1].split(","))

    rgb = np.array(Image.open(src_path).convert("RGB")).astype(int)
    alpha = np.where(foreground(rgb, bg, 90), 255, 0).astype("uint8")
    rgba = np.dstack([rgb.astype("uint8"), alpha])
    alpha_ch = alpha > 0
    parts = [c for c in components(alpha_ch) if c[0] > 200]
    if len(parts) < 4:
        raise SystemExit(f"nur {len(parts)} Figuren gefunden")
    anchors = sorted(sorted(parts, key=lambda c: -c[0])[:4], key=lambda c: (c[1][0] + c[1][2]) / 2)
    cut_y = min(a[1][3] for a in anchors) + 8
    # Kleine Teile (Halo, Glanz, abgelöste Flügelspitzen) der nächstgelegenen Figur
    # zuordnen; alles unterhalb der Füße (Nummern/Labels) fällt weg.
    groups: list[list[tuple[int, int, int, int]]] = [[] for _ in anchors]
    for area, box in parts:
        if box[1] > cut_y:
            continue
        cx = (box[0] + box[2]) / 2
        best = min(range(len(anchors)), key=lambda i: abs(cx - (anchors[i][1][0] + anchors[i][1][2]) / 2))
        groups[best].append(box)

    image = Image.fromarray(rgba, "RGBA")
    for tier, boxes in enumerate(groups, start=1):
        box = (
            min(b[0] for b in boxes),
            min(b[1] for b in boxes),
            max(b[2] for b in boxes),
            max(b[3] for b in boxes),
        )
        crop = image.crop(box)
        height = HEIGHT
        width = max(1, round(crop.width * height / crop.height))
        crop = crop.resize((width, height), Image.LANCZOS)
        dest = os.path.join(OUT, class_id, f"tier_{tier}")
        os.makedirs(dest, exist_ok=True)
        crop.save(os.path.join(dest, "base.png"), optimize=True)
        print(f"{class_id} Stufe {tier}: {crop.width}×{crop.height} -> {dest}/base.png")


if __name__ == "__main__":
    main()
