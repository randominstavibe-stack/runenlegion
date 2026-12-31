#!/usr/bin/env python3
"""Schneidet das 4x4-Charakter-Evolutions-Sheet in 16 transparente Einzelsprites.

Aufbau des Sheets (verbindlich, links->rechts, oben->unten):
  Zeile 1: Krieger  Stufe 1-4
  Zeile 2: Magier   Stufe 1-4
  Zeile 3: Assassine Stufe 1-4
  Zeile 4: Bogenschütze Stufe 1-4

Der Hintergrund wird per Flood-Fill von den Zellrändern entfernt. Dadurch bleiben
weiße Rüstungs- und Federdetails im Inneren der Figur erhalten.
"""
from __future__ import annotations

import json
import os
from collections import deque

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets-source", "sheet.webp")
OUT = os.path.join(ROOT, "public", "assets", "characters")

CLASSES = ["warrior", "mage", "assassin", "ranger"]
CLASS_LABEL = {"warrior": "Krieger", "mage": "Magier", "assassin": "Assassine", "ranger": "Bogenschütze"}
TIER_LABEL = {1: "Stufe 1", 2: "Stufe 2", 3: "Stufe 3", 4: "Stufe 4"}

BG_TOLERANCE = 26  # Farbschwelle für "gehört zum Hintergrund"


def near_white(px: tuple[int, int, int, int]) -> bool:
    r, g, b, a = px
    if a < 8:
        return True
    return r >= 255 - BG_TOLERANCE and g >= 255 - BG_TOLERANCE and b >= 255 - BG_TOLERANCE


def strip_background(cell: Image.Image) -> Image.Image:
    """Flood-Fill von allen Zellrändern: nur zusammenhängender Hintergrund wird transparent."""
    cell = cell.convert("RGBA")
    w, h = cell.size
    px = cell.load()
    seen = bytearray(w * h)
    queue: deque[tuple[int, int]] = deque()

    def push(x: int, y: int) -> None:
        if x < 0 or y < 0 or x >= w or y >= h:
            return
        idx = y * w + x
        if seen[idx]:
            return
        if not near_white(px[x, y]):
            return
        seen[idx] = 1
        queue.append((x, y))

    for x in range(w):
        push(x, 0)
        push(x, h - 1)
    for y in range(h):
        push(0, y)
        push(w - 1, y)

    while queue:
        x, y = queue.popleft()
        px[x, y] = (255, 255, 255, 0)
        push(x + 1, y)
        push(x - 1, y)
        push(x, y + 1)
        push(x, y - 1)

    # Weiche Kanten: halbtransparente Übergänge leicht ausdünnen
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            if near_white((r, g, b, 255)) and a < 250:
                px[x, y] = (r, g, b, int(a * 0.35))
    return cell


def bbox_of(cell: Image.Image) -> tuple[int, int, int, int] | None:
    return cell.getbbox()


def main() -> None:
    sheet = Image.open(SRC).convert("RGBA")
    W, H = sheet.size
    cols, rows = 4, 4
    cw, ch = W // cols, H // rows
    report = []

    os.makedirs(OUT, exist_ok=True)
    tiles: list[tuple[str, int, Image.Image]] = []

    for r in range(rows):
        for c in range(cols):
            class_id = CLASSES[r]
            tier = c + 1
            cell = sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch))
            cell = strip_background(cell)
            box = bbox_of(cell)
            if box is None:
                raise SystemExit(f"Zelle {r}/{c} ist leer – Sheet-Aufbau prüfen.")
            x0, y0, x1, y1 = box
            pad = 6
            x0, y0 = max(0, x0 - pad), max(0, y0 - pad)
            x1, y1 = min(cell.width, x1 + pad), min(cell.height, y1 + pad)
            sprite = cell.crop((x0, y0, x1, y1))

            folder = os.path.join(OUT, class_id, f"tier_{tier}")
            os.makedirs(folder, exist_ok=True)
            path = os.path.join(folder, "base.png")
            sprite.save(path, optimize=True)
            # Einzelbild zusätzlich unter stabilem Namen für die Pipeline
            sprite.save(os.path.join(folder, f"{class_id}_t{tier}_idle_0.png"), optimize=True)

            report.append(
                {
                    "classId": class_id,
                    "tier": tier,
                    "label": f"{CLASS_LABEL[class_id]} · {TIER_LABEL[tier]}",
                    "sheet": {"row": r + 1, "column": c + 1},
                    "file": f"/assets/characters/{class_id}/tier_{tier}/base.png",
                    "size": {"w": sprite.width, "h": sprite.height},
                }
            )
            tiles.append((f"{CLASS_LABEL[class_id]} · {TIER_LABEL[tier]}", tier, sprite))

    # `index.json` schreibt ausschließlich tools/build_index.py; ein Lauf hier
    # würde die Support-Klassen aus der Übersicht werfen.

    # ---- Kontrollübersicht mit Beschriftung ----
    tile_w, tile_h = 300, 340
    label_h = 34
    overview = Image.new("RGBA", (tile_w * 4, (tile_h + label_h) * 4), (17, 15, 25, 255))
    draw = ImageDraw.Draw(overview)
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
        small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 14)
    except OSError:  # pragma: no cover
        font = ImageFont.load_default()
        small = font

    for idx, (_, _, sprite) in enumerate(tiles):
        r, c = divmod(idx, 4)
        ox, oy = c * tile_w, r * (tile_h + label_h)
        draw.rectangle([ox, oy, ox + tile_w - 1, oy + tile_h + label_h - 1], outline=(70, 60, 96, 255))
        scale = min((tile_w - 24) / sprite.width, (tile_h - 20) / sprite.height)
        w, h = int(sprite.width * scale), int(sprite.height * scale)
        thumb = sprite.resize((w, h), Image.LANCZOS)
        overview.alpha_composite(thumb, (ox + (tile_w - w) // 2, oy + (tile_h - h) // 2))
        label = report[idx]["label"]
        kind = report[idx]["sheet"]
        draw.text((ox + 12, oy + tile_h + 2), label, fill=(233, 201, 125, 255), font=font)
        draw.text(
            (ox + 12, oy + tile_h + 22),
            f"Zeile {kind['row']} · Spalte {kind['column']}",
            fill=(150, 142, 172, 255),
            font=small,
        )

    overview.save(os.path.join(OUT, "overview.png"), optimize=True)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
