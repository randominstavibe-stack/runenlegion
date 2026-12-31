#!/usr/bin/env python3
"""Bereitet einzelne Gegner-/Heldenbilder als Arena-Sprite auf.

Die Bildgenerierung liefert JPEGs auf rein weißem Grund. Dieses Werkzeug
entfernt den Hintergrund per Flood-Fill von den Rändern (weiße Flächen im
Inneren, etwa Roben oder Knochen, bleiben erhalten), beschneidet auf die
Figur, entfernt abgelöste Bildreste und normalisiert die Höhe. Für bereits
freigestellte PNGs wird stattdessen der Alphakanal benutzt.

Aufruf:
    .venv/bin/python tools/import_sprite.py <bild> <ziel.png> [--height 250] [--largest] [--drop-shadow]

`--largest` behält nur die größte Figur (entfernt frei stehende Splitter),
`--drop-shadow` entfernt zusätzlich einen hellen Bodenschatten, der an den
Füßen hängt, `--gamma` hebt dunkle Figuren reproduzierbar an (z. B. `0.8` für
den dunklen Gegnersatz), `--flip` spiegelt die Vorlage.
"""
from __future__ import annotations

import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter


def cut_white_background(rgb: np.ndarray) -> np.ndarray:
    """Markiert alles, was vom Bildrand aus als Weiß erreichbar ist."""
    h, w, _ = rgb.shape
    lo = rgb.min(axis=2)
    hi = rgb.max(axis=2)
    near_white = (lo >= 236) & ((hi - lo) <= 14)
    background = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    def push(y: int, x: int) -> None:
        if near_white[y, x] and not background[y, x]:
            background[y, x] = True
            q.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)
    while q:
        y, x = q.popleft()
        if y > 0:
            push(y - 1, x)
        if y + 1 < h:
            push(y + 1, x)
        if x > 0:
            push(y, x - 1)
        if x + 1 < w:
            push(y, x + 1)
    return ~background


def drop_ground_shadow(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Entfernt einen hellen, flachen Bodenschatten unter der Figur.

    Die Vorlagen der Bilderzeugung legen oft eine hellgraue Ellipse unter die
    Füße. Sie hängt an der Figur und überlebt den Weiß-Flood-Fill deshalb.
    Entfernt wird nur, was von der Unterkante aus über helle, neutrale Pixel
    erreichbar ist; dunkle Stiefel- und Saumkonturen bleiben stehen. Ist die
    Fläche zu groß (mehr als 12 % der Figur), wird nichts angefasst – dann wäre
    vermutlich Kleidung statt Schatten betroffen.
    """
    h, w = mask.shape
    mean = rgb.mean(axis=2)
    spread = rgb.max(axis=2) - rgb.min(axis=2)
    shadow = (mean >= 145) & (spread <= 52)
    rows = np.flatnonzero(mask.any(axis=1))
    if rows.size == 0:
        return mask
    # Start an der Unterkante der Figur, nicht am Bildrand: die Vorlage hat
    # rundherum weißen Grund, der bereits entfernt wurde.
    bottom = int(rows[-1])
    seen = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        if mask[bottom, x] and shadow[bottom, x]:
            seen[bottom, x] = True
            q.append((bottom, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and shadow[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    removed = int((seen & mask).sum())
    if removed == 0 or removed > int(mask.sum()) * 0.12:
        return mask
    return mask & ~seen


def keep_components(mask: np.ndarray, largest_only: bool) -> np.ndarray:
    """Entfernt abgelöste Splitter; optional bleibt nur die größte Figur."""
    h, w = mask.shape
    seen = np.zeros_like(mask)
    comps: list[tuple[int, np.ndarray, tuple[int, int, int, int]]] = []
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
            comps.append((area, seen.copy(), (x0, y0, x1 + 1, y1 + 1)))
    if not comps:
        return mask
    total = sum(area for area, _, _ in comps)
    keep = np.zeros_like(mask)
    if largest_only:
        _, _, box = max(comps, key=lambda c: c[0])
        keep[box[1] : box[3], box[0] : box[2]] = mask[box[1] : box[3], box[0] : box[2]]
        return keep
    # Kleine, nicht an der Figur hängende Splitter (Glanz, Staub, Webfäden)
    # fallen weg; zusammenliegende Teile einer Figur bleiben erhalten.
    for area, comp, _ in comps:
        if area < max(24, total * 0.0015):
            continue
        keep |= comp
    return keep


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit(
            "Aufruf: import_sprite.py <bild> <ziel.png> [--height 250] [--largest] [--drop-shadow] [--gamma 0.8] [--flip]"
        )
    src_path, dst_path = sys.argv[1], sys.argv[2]
    height = 250
    if "--height" in sys.argv:
        height = int(sys.argv[sys.argv.index("--height") + 1])
    largest = "--largest" in sys.argv
    flip = "--flip" in sys.argv
    shadow = "--drop-shadow" in sys.argv
    gamma = 0.0
    if "--gamma" in sys.argv:
        gamma = float(sys.argv[sys.argv.index("--gamma") + 1])

    src = Image.open(src_path).convert("RGBA")
    if flip:
        src = src.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    alpha = np.array(src.getchannel("A"))
    rgb = np.array(src.convert("RGB")).astype(int)

    if alpha.min() < 250:
        # Freigestelltes PNG: vorhandene Maske übernehmen.
        mask = alpha > 96
    else:
        mask = cut_white_background(rgb)
        # Eingeschlossene weiße Lücken (z. B. zwischen Schwanz und Körper)
        # sind vom Rand aus nicht erreichbar. Reines Weiß wird deshalb
        # zusätzlich überall entfernt; Elfenbein, Knochen und Robenweiß
        # bleiben wegen ihrer warmen Farbtönung erhalten.
        lo = rgb.min(axis=2)
        hi = rgb.max(axis=2)
        mask &= ~((lo >= 244) & ((hi - lo) <= 8))

    mask = keep_components(mask, largest)
    if shadow:
        mask = drop_ground_shadow(rgb, mask)
    # Weiche JPEG-Kanten am weißen Grund abschneiden, damit kein heller
    # Saum im pixeligen Arena-Bild stehen bleibt.
    alpha_img = Image.fromarray((mask * 255).astype("uint8"), "L")
    alpha_img = alpha_img.filter(ImageFilter.MinFilter(3))
    mask = np.array(alpha_img) > 96

    box = Image.fromarray((mask * 255).astype("uint8"), "L").getbbox()
    if not box:
        raise SystemExit("keine Figur gefunden")

    rgba = np.array(src)
    rgba[:, :, 3] = np.where(mask, 255, 0)
    if gamma > 0 and gamma != 1.0:
        # Feste Aufhellung (z. B. fuer Gegner, die auf dem dunklen Arenaboden
        # zu schwarz wirken): Gamma auf den Farbkanaelen, Alpha bleibt.
        lifted = np.clip(255.0 * np.power(rgba[:, :, :3].astype(np.float32) / 255.0, gamma), 0, 255)
        rgba[:, :, :3] = lifted.astype(np.uint8)

    out = Image.fromarray(rgba, "RGBA").crop(box)
    width = max(1, round(out.width * height / out.height))
    out = out.resize((width, height), Image.LANCZOS)
    # Nach dem Resampling die harte Kante wiederherstellen.
    a = np.array(out.getchannel("A"))
    a = np.where(a >= 110, 255, 0).astype("uint8")
    out.putalpha(Image.fromarray(a, "L"))
    out.save(dst_path, optimize=True)
    print(f"{src_path} -> {dst_path} ({out.width}×{out.height}, box {box})")


if __name__ == "__main__":
    main()
