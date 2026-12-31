#!/usr/bin/env python3
"""T2-Silhouettenanker und deterministischer Art-Pass.

Jede Klasse besitzt genau eine Primärsilhouette (Schild, Hut, Dolche, Bogen,
Doppeläxte, Sonnenschild, Sonnenstab, Totenkopfstab). Auf ihrer Außenkontur
liegen acht Anker. Jeder Anker wird über die Alpha-Maske einer bestehenden
Rig-Ebene zugeordnet und im gemeinsamen JSON festgehalten.

Der Art-Pass legt vor dem Frame-Bake ein schmales Klassen-Konturlicht auf die
Primärsilhouette und setzt ein kleines Fokaljuwel. Er ändert ausschließlich
RGB-Werte vorhandener, opaker Pixel: Alpha, Silhouette und Rig-Masken bleiben
unverändert. Dadurch bleiben Ownership-Prüfung und Frame-Zuschnitt gültig.

Die unbearbeiteten Basisbilder liegen unter
`artifacts/sprite-src/t2-bases/`. Ein erneuter Lauf ist damit idempotent.

Aufruf:
    .venv/bin/python tools/build_t2_silhouette.py --init
    .venv/bin/python tools/build_t2_silhouette.py --write
    .venv/bin/python tools/build_t2_silhouette.py --check
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import shutil
import sys
import tempfile
from collections import deque
from dataclasses import dataclass
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

from sprite_rig import HERO_CFG, Rig, alpha_mask, extract_rig  # noqa: E402

ASSETS = os.path.join(ROOT, "public", "assets")
CHARACTERS = os.path.join(ASSETS, "characters")
SOURCE_DIR = os.path.join(ROOT, "artifacts", "sprite-src", "t2-bases")
ANCHOR_JSON = os.path.join(ROOT, "src", "game", "data", "t2SilhouetteAnchors.json")
SKETCH = os.path.join(ROOT, "artifacts", "frames", "t2-silhouette-anchors.png")
ART_SHEET = os.path.join(ROOT, "artifacts", "frames", "t2-silhouette-art-pass.png")

# Reihenfolge wie in HERO_CFG/build_frames; sie bestimmt nur die Darstellung.
CLASS_ORDER = tuple(HERO_CFG)
GERMAN = {
    "warrior": "Krieger",
    "mage": "Magier",
    "assassin": "Assassine",
    "ranger": "Waldläufer",
    "berserker": "Berserker",
    "paladin": "Paladin",
    "healer": "Heiler",
    "summoner": "Beschwörer",
}


def ascii_text(text: str) -> str:
    """Die in Pillow gebündelte Schrift deckt keine Umlaute ab."""
    return (
        text.replace("Doppeläxte", "Doppel-Aexte")
        .replace("ä", "ae")
        .replace("ö", "oe")
        .replace("ü", "ue")
        .replace("Ä", "Ae")
        .replace("Ö", "Oe")
        .replace("Ü", "Ue")
        .replace("ß", "ss")
        .replace("×", "x")
        .replace("·", "-")
        .replace("–", "-")
    )


@dataclass(frozen=True)
class Shape:
    """Normalisierter Auswahlbereich innerhalb der Rig-Ebene."""

    kind: str
    values: tuple | None = None
    min_x: float | None = None
    min_y: float | None = None


@dataclass(frozen=True)
class Feature:
    """Primärsilhouette einer Klasse und ihre künstlerische Behandlung."""

    key: str
    label: str
    layers: tuple[str, ...]
    shape: Shape
    glow: str
    highlight: str
    focal: str
    focal_color: str
    focal_norm: tuple[float, float] | None = None
    # Weitere Auswahlpolygone, die mit `shape` vereinigt werden. Damit lassen
    # sich zwei getrennte Objekte (z. B. zwei Dolche) semantisch fassen.
    regions: tuple[Shape, ...] = ()


# Die acht Primärsilhouetten. `layers` sind bestehende Ebenen aus
# `sprite_rig.extract_rig`; jede Ankerzuordnung wird dagegen geprüft.
FEATURES: dict[str, Feature] = {
    "warrior": Feature(
        "shield",
        "Turmschild",
        ("torso",),
        Shape("ellipse", (0.82, 0.58, 0.24, 0.31), min_x=0.58, min_y=0.40),
        "#6f9bff",
        "#fff4d0",
        "gem",
        "#6f9bff",
        (0.82, 0.58),
    ),
    "mage": Feature(
        "hat",
        "Spitzhut",
        ("head",),
        Shape(
            "polygon",
            (
                (0.25, 0.27),
                (0.30, 0.10),
                (0.58, 0.00),
                (0.95, 0.00),
                (1.00, 0.22),
                (0.92, 0.29),
                (0.62, 0.31),
                (0.35, 0.31),
            ),
        ),
        "#c79bff",
        "#ffffff",
        "star",
        "#ffcf6b",
        (0.65, 0.10),
    ),
    "assassin": Feature(
        "daggers",
        "Doppelklingen",
        ("weapon_f", "weapon_b"),
        Shape("none"),
        "#a56bff",
        "#ffe8ff",
        "gem",
        "#c07bff",
        # Nur die beiden Klingen, nicht die violetten Schleier. Die Polygone
        # umschließen Klinge, Parierstange und Handansatz getrennt.
        regions=(
            Shape(
                "polygon",
                (
                    (0.071, 0.252),
                    (0.110, 0.264),
                    (0.229, 0.412),
                    (0.256, 0.464),
                    (0.225, 0.488),
                    (0.176, 0.456),
                    (0.079, 0.328),
                ),
            ),
            Shape(
                "polygon",
                (
                    (0.740, 0.580),
                    (0.806, 0.580),
                    (0.938, 0.784),
                    (0.930, 0.812),
                    (0.872, 0.816),
                    (0.736, 0.644),
                ),
            ),
        ),
    ),
    "ranger": Feature(
        "bow",
        "Bogen",
        ("weapon_f",),
        Shape("all"),
        "#9fe07a",
        "#eaffd0",
        "grip",
        "#ffcf6b",
    ),
    "berserker": Feature(
        "axes",
        "Doppeläxte",
        ("weapon_f", "weapon_b"),
        Shape("all"),
        "#ff5c6a",
        "#ffd7c9",
        "band",
        "#ffcf6b",
    ),
    "paladin": Feature(
        "sun_shield",
        "Sonnenschild",
        ("torso",),
        Shape("ellipse", (0.84, 0.58, 0.25, 0.31), min_x=0.58, min_y=0.42),
        "#fff0b0",
        "#ffffff",
        "gem",
        "#6f9bff",
        (0.84, 0.58),
    ),
    "healer": Feature(
        "sun_staff",
        "Sonnenstab",
        ("weapon_f",),
        Shape("circle", (0.11, 0.15, 0.17)),
        "#ffe08a",
        "#fff8e0",
        "gem",
        "#7fe0d0",
        (0.11, 0.15),
    ),
    "summoner": Feature(
        "skull_staff",
        "Totenkopfstab",
        ("weapon_f",),
        # Schädel und Schaft; die linke Flamme beginnt links dieser Kante.
        Shape(
            "polygon",
            (
                (0.090, 0.120),
                (0.239, 0.120),
                (0.239, 0.248),
                (0.170, 0.248),
                (0.170, 0.480),
                (0.090, 0.480),
            ),
        ),
        "#6be8d8",
        "#bff8ef",
        "eyes",
        "#6be8d8",
        (0.11, 0.17),
    ),
}

assert set(FEATURES) == set(CLASS_ORDER)


# --------------------------------------------------------------------------- #
# Masken und Anker
# --------------------------------------------------------------------------- #


def _rgba(image: Image.Image) -> np.ndarray:
    return np.array(image.convert("RGBA"), dtype=np.uint8)


def _mask_to_image(mask: np.ndarray) -> Image.Image:
    return Image.fromarray((mask.astype(np.uint8) * 255), "L")


def erode(mask: np.ndarray, radius: int) -> np.ndarray:
    if radius <= 0:
        return mask
    return np.array(_mask_to_image(mask).filter(ImageFilter.MinFilter(radius * 2 + 1))) > 127


def dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    if radius <= 0:
        return mask
    return np.array(_mask_to_image(mask).filter(ImageFilter.MaxFilter(radius * 2 + 1))) > 127


def _polygon_mask(size: tuple[int, int], points: Iterable[tuple[float, float]]) -> np.ndarray:
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon([(round(x), round(y)) for x, y in points], fill=255)
    return np.array(mask) > 127


def _shape_region(shape: Shape, rig: Rig) -> np.ndarray:
    x0, y0, x1, y1 = rig.box
    width, height = max(1, x1 - x0), max(1, y1 - y0)
    yy, xx = np.mgrid[0 : rig.image.height, 0 : rig.image.width]
    if shape.kind == "none":
        return np.zeros((rig.image.height, rig.image.width), dtype=bool)
    if shape.kind == "all":
        return np.ones((rig.image.height, rig.image.width), dtype=bool)
    if shape.kind == "ellipse":
        assert shape.values is not None
        cx, cy, rx, ry = shape.values
        cx = x0 + cx * width
        cy = y0 + cy * height
        rx *= width
        ry *= height
        region = ((xx - cx) / max(1.0, rx)) ** 2 + ((yy - cy) / max(1.0, ry)) ** 2 <= 1
        if shape.min_x is not None:
            region &= xx > x0 + shape.min_x * width
        if shape.min_y is not None:
            region &= yy > y0 + shape.min_y * height
        return region
    if shape.kind == "circle":
        assert shape.values is not None
        cx, cy, radius = shape.values
        cx = x0 + cx * width
        cy = y0 + cy * height
        radius *= height
        return (xx - cx) ** 2 + (yy - cy) ** 2 <= radius * radius
    if shape.kind == "polygon":
        assert shape.values is not None
        return _polygon_mask(
            (rig.image.width, rig.image.height),
            [(x0 + nx * width, y0 + ny * height) for nx, ny in shape.values],
        )
    raise ValueError(f"unbekannte Form: {shape.kind}")


def _components(mask: np.ndarray) -> list[np.ndarray]:
    """8-fach zusammenhängende Komponenten, jeweils als eigene Maske."""
    height, width = mask.shape
    seen = np.zeros_like(mask)
    result: list[np.ndarray] = []
    for start_y, start_x in zip(*np.nonzero(mask)):
        if seen[start_y, start_x]:
            continue
        component = np.zeros_like(mask)
        queue = deque([(int(start_y), int(start_x))])
        seen[start_y, start_x] = True
        while queue:
            y, x = queue.popleft()
            component[y, x] = True
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    ny, nx = y + dy, x + dx
                    if (
                        0 <= ny < height
                        and 0 <= nx < width
                        and mask[ny, nx]
                        and not seen[ny, nx]
                    ):
                        seen[ny, nx] = True
                        queue.append((ny, nx))
        result.append(component)
    return result


def _keep_primary_components(mask: np.ndarray) -> np.ndarray:
    """Entfernt abgelöste Funken, Splitter und VFX-Inseln.

    Zwei gleichrangige Objekte wie die beiden Dolche oder Äxte bleiben
    erhalten, weil nur Komponenten unter 20 % der größten Fläche fallen.
    """
    components = _components(mask)
    if not components:
        return mask
    largest = max(int(component.sum()) for component in components)
    threshold = max(24, int(largest * 0.20))
    keep = np.zeros_like(mask)
    for component in components:
        if int(component.sum()) >= threshold:
            keep |= component
    return keep


def feature_mask(rig: Rig, feature: Feature) -> np.ndarray:
    """Sichtbare Pixel der Primärsilhouette in ihrer Rig-Ebene."""
    mask = np.zeros((rig.image.height, rig.image.width), dtype=bool)
    for layer in feature.layers:
        if layer not in rig.parts:
            raise ValueError(f"Rig-Ebene fehlt: {layer}")
        mask |= alpha_mask(rig.parts[layer])
    if feature.regions:
        region = np.zeros_like(mask)
        for extra in feature.regions:
            region |= _shape_region(extra, rig)
    else:
        region = _shape_region(feature.shape, rig)
    return _keep_primary_components(mask & region)


def _farthest_points(points: np.ndarray, count: int = 8) -> list[int]:
    """Gleichmäßige, eindeutige Punkte auf einer dünnen Kontur.

    Ein reines Winkelraster erzeugt bei Bögen und Schilden leicht doppelte
    Anker. Farthest-Point-Sampling verteilt sie stattdessen über die gesamte
    Außenkontur; die anschließende Sortierung macht die Nummerierung stabil.
    """
    if len(points) < count:
        raise ValueError(f"nur {len(points)} Konturpunkte für {count} Anker")
    # Start oben; bei Gleichstand links.
    start = int(np.lexsort((points[:, 0], points[:, 1]))[0])
    chosen = [start]
    distance = np.sum((points - points[start]) ** 2, axis=1)
    for _ in range(count - 1):
        index = int(np.argmax(distance))
        chosen.append(index)
        distance = np.minimum(distance, np.sum((points - points[index]) ** 2, axis=1))
    return chosen


def _ordered_anchors(
    mask: np.ndarray, image: Image.Image, rig: Rig, feature: Feature
) -> list[dict]:
    """Acht eindeutige Anker auf der Außenkontur, im Uhrzeigersinn ab oben."""
    visible = alpha_mask(image)
    outer = visible & ~erode(visible, 2)
    arc = mask & dilate(outer, 1)
    if int(arc.sum()) < 8:
        raise ValueError("Primärsilhouette berührt die Außenkontur nicht")
    ys, xs = np.nonzero(arc)
    points = np.stack([xs, ys], axis=1).astype(float)
    chosen = points[_farthest_points(points)]
    # Für die Nummerierung den Schwerpunkt der ganzen Primärsilhouette
    # nehmen, nicht nur der Außenkontur. Bei Schilden liegt er links der
    # Außenkante; dadurch bleiben die Winkel im Bereich -pi..pi und die
    # Reihenfolge läuft ohne Sprung von oben nach unten.
    fy, fx = np.nonzero(mask)
    cx = (fx.min() + fx.max()) / 2.0
    cy = (fy.min() + fy.max()) / 2.0
    angles = np.arctan2(chosen[:, 1] - cy, chosen[:, 0] - cx)
    span = float(angles.max() - angles.min())
    if span < math.pi:
        chosen = chosen[np.argsort(angles)]
    else:
        chosen = chosen[np.argsort((angles + 2 * math.pi) % (2 * math.pi))]
        top = int(np.lexsort((chosen[:, 0], chosen[:, 1]))[0])
        chosen = np.roll(chosen, -top, axis=0)

    bx0, by0, bx1, by1 = rig.box
    width, height = max(1, bx1 - bx0), max(1, by1 - by0)
    anchors: list[dict] = []
    for index, (x, y) in enumerate(chosen, start=1):
        px, py = int(x), int(y)
        owners = []
        for layer in feature.layers:
            layer_mask = alpha_mask(rig.parts[layer])
            if layer_mask[max(0, py - 1) : py + 2, max(0, px - 1) : px + 2].any():
                owners.append(layer)
        if not owners:
            raise ValueError(
                f"Anker {index} ({px}/{py}) liegt in keiner erlaubten Rig-Ebene "
                f"{feature.layers}"
            )
        anchors.append(
            {
                "index": index,
                "x": px,
                "y": py,
                "nx": round((px - bx0) / width, 4),
                "ny": round((py - by0) / height, 4),
                "layer": owners[0],
            }
        )
    if len({(a["x"], a["y"]) for a in anchors}) != 8:
        raise ValueError("Anker sind nicht eindeutig")
    return anchors


# --------------------------------------------------------------------------- #
# Fokusmotive
# --------------------------------------------------------------------------- #


def _hex_rgb(color: str) -> tuple[int, int, int]:
    value = color.lstrip("#")
    if len(value) != 6:
        raise ValueError(f"Farbe muss #rrggbb sein: {color}")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def _snap(mask: np.ndarray, point: tuple[int, int], radius: int = 4) -> tuple[int, int] | None:
    x, y = point
    if 0 <= y < mask.shape[0] and 0 <= x < mask.shape[1] and mask[y, x]:
        return x, y
    for r in range(1, radius + 1):
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                xx, yy = x + dx, y + dy
                if 0 <= yy < mask.shape[0] and 0 <= xx < mask.shape[1] and mask[yy, xx]:
                    return xx, yy
    return None


def _draw_gem(
    draw: ImageDraw.ImageDraw,
    center: tuple[int, int],
    radius_x: int,
    radius_y: int,
    color: tuple[int, int, int],
    highlight: tuple[int, int, int],
    outline: tuple[int, int, int] = (25, 18, 32),
) -> None:
    cx, cy = center
    draw.polygon(
        [(cx, cy - radius_y), (cx + radius_x, cy), (cx, cy + radius_y), (cx - radius_x, cy)],
        fill=outline,
    )
    draw.polygon(
        [
            (cx, cy - radius_y + 1),
            (cx + radius_x - 1, cy),
            (cx, cy + radius_y - 1),
            (cx - radius_x + 1, cy),
        ],
        fill=color,
    )
    draw.point((cx - 1, cy - 2), fill=highlight)
    draw.point((cx, cy - 3), fill=highlight)


def _draw_star(
    draw: ImageDraw.ImageDraw,
    center: tuple[int, int],
    radius: int,
    color: tuple[int, int, int],
    highlight: tuple[int, int, int],
) -> None:
    cx, cy = center
    for shrink, fill in ((0.0, (25, 18, 32)), (1.2, color)):
        points = []
        for index in range(10):
            angle = -math.pi / 2 + index * math.pi / 5
            reach = radius if index % 2 == 0 else radius * 0.45
            points.append(
                (
                    cx + (reach - shrink) * math.cos(angle),
                    cy + (reach - shrink) * math.sin(angle),
                )
            )
        draw.polygon(points, fill=fill)
    draw.point((cx - 1, cy - 1), fill=highlight)


def _draw_eye(
    draw: ImageDraw.ImageDraw,
    center: tuple[int, int],
    color: tuple[int, int, int],
    highlight: tuple[int, int, int],
) -> None:
    cx, cy = center
    draw.ellipse((cx - 2, cy - 2, cx + 2, cy + 2), fill=(25, 18, 32))
    draw.ellipse((cx - 1, cy - 1, cx + 1, cy + 1), fill=color)
    draw.point((cx, cy), fill=highlight)


def _focal_point(
    rig: Rig, feature: Feature, mask: np.ndarray
) -> tuple[int, int] | None:
    if feature.focal_norm is None:
        return None
    x0, y0, x1, y1 = rig.box
    nx, ny = feature.focal_norm
    return _snap(mask, (int(x0 + nx * (x1 - x0)), int(y0 + ny * (y1 - y0))), radius=8)


def _focal_overlay(
    rig: Rig, feature: Feature, mask: np.ndarray, anchors: list[dict]
) -> Image.Image:
    """Zeichnet das Fokaljuwel; außerhalb der Primärsilhouette wird es verworfen."""
    overlay = Image.new("RGBA", rig.image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    color = _hex_rgb(feature.focal_color)
    highlight = _hex_rgb(feature.highlight)
    gold = _hex_rgb("#ffcf6b")

    if feature.focal == "gem":
        point = _focal_point(rig, feature, mask)
        if point is None and feature.focal_norm is None:
            # Dolche: Punkt am Griff, ein Stück in Richtung der obersten
            # Klinge. Er wird auf die Waffenmaske geschnappt, damit das Juwel
            # nicht in der Hand oder im Ärmel verschwindet.
            hx, hy = rig.pivots["hand_f"]
            top = anchors[0]
            dx, dy = top["x"] - hx, top["y"] - hy
            length = max(1.0, math.hypot(dx, dy))
            point = _snap(mask, (int(hx + dx / length * 12), int(hy + dy / length * 12)))
        if point is None:
            raise ValueError(f"{feature.key}: kein Fokalpunkt in der Maske")
        _draw_gem(draw, point, 4, 6, color, highlight)
    elif feature.focal == "star":
        point = _focal_point(rig, feature, mask)
        if point is None:
            raise ValueError(f"{feature.key}: kein Fokalpunkt in der Maske")
        _draw_star(draw, point, 5, color, highlight)
    elif feature.focal == "grip":
        hx, hy = rig.pivots["hand_f"]
        for offset in (-10, 10):
            draw.line(
                [(int(hx - 8), int(hy + offset)), (int(hx + 8), int(hy + offset))],
                fill=(25, 18, 32),
                width=4,
            )
            draw.line(
                [(int(hx - 8), int(hy + offset)), (int(hx + 8), int(hy + offset))],
                fill=gold,
                width=2,
            )
    elif feature.focal == "band":
        hx, hy = rig.pivots["hand_f"]
        top = anchors[0]
        dx, dy = top["x"] - hx, top["y"] - hy
        length = max(1.0, math.hypot(dx, dy))
        x = int(hx + dx / length * 10)
        y = int(hy + dy / length * 10)
        draw.line([(x - 7, y - 3), (x + 7, y + 3)], fill=(25, 18, 32), width=5)
        draw.line([(x - 7, y - 3), (x + 7, y + 3)], fill=gold, width=3)
    elif feature.focal == "eyes":
        if feature.focal_norm is not None:
            x0, y0, x1, y1 = rig.box
            width, height = max(1, x1 - x0), max(1, y1 - y0)
            cx = int(x0 + feature.focal_norm[0] * width)
            cy = int(y0 + feature.focal_norm[1] * height)
            targets = [(cx - 6, cy), (cx + 6, cy)]
        else:
            ys, xs = np.nonzero(mask)
            y0, y1 = int(ys.min()), int(ys.max())
            x0, x1 = int(xs.min()), int(xs.max())
            target_y = y0 + int(0.63 * (y1 - y0))
            targets = [
                (x0 + int(fraction * (x1 - x0)), target_y)
                for fraction in (0.30, 0.70)
            ]
        for target_x, target_y in targets:
            best = None
            for radius in range(0, 6):
                for dy in range(-radius, radius + 1):
                    for dx in range(-radius, radius + 1):
                        xx, yy = target_x + dx, target_y + dy
                        if (
                            0 <= yy < rig.image.height
                            and 0 <= xx < rig.image.width
                            and mask[yy, xx]
                            and sum(rig.image.getpixel((xx, yy))[:3]) < 150
                        ):
                            best = (xx, yy)
                            break
                    if best is not None:
                        break
                if best is not None:
                    break
            if best is not None:
                _draw_eye(draw, best, color, highlight)
    else:
        raise ValueError(f"unbekanntes Fokusmotiv: {feature.focal}")

    pixels = np.array(overlay)
    keep = (pixels[:, :, 3] > 0) & mask
    pixels[:, :, 3] = np.where(keep, 255, 0)
    return Image.fromarray(pixels, "RGBA")


# --------------------------------------------------------------------------- #
# Art-Pass
# --------------------------------------------------------------------------- #


def _outer_rim(image: Image.Image, mask: np.ndarray) -> np.ndarray:
    """Maskschnitt auf der echten Außenkontur, nicht auf Regionsgrenzen."""
    visible = alpha_mask(image)
    return mask & dilate(visible & ~erode(visible, 2), 1)


def apply_art_pass(
    source: Image.Image, rig: Rig, feature: Feature, anchors: list[dict]
) -> Image.Image:
    """Konturlicht + Fokaljuwel, ausschließlich auf vorhandenen RGB-Pixeln."""
    mask = feature_mask(rig, feature)
    rim = _outer_rim(source, mask)
    ys, xs = np.nonzero(rim)
    if len(xs) < 8:
        raise ValueError(f"{feature.key}: keine Konturlicht-Pixel")
    anchor_points = np.array([[a["x"], a["y"]] for a in anchors], dtype=float)
    distances = np.sqrt(
        ((xs[:, None] - anchor_points[None, :, 0]) ** 2)
        + ((ys[:, None] - anchor_points[None, :, 1]) ** 2)
    ).min(axis=1)
    near = np.clip(1.0 - distances / 14.0, 0.0, 1.0)

    pixels = _rgba(source).astype(np.float32)
    base = pixels[ys, xs, :3].copy()
    glow = np.array(_hex_rgb(feature.glow), dtype=np.float32)
    luminance = base.mean(axis=1, keepdims=True) / 255.0
    tint = np.clip(base * 0.35 + glow * 0.65, 0, 255)
    tint = np.clip(tint * (1.0 + 0.08 * luminance), 0, 255)
    alpha = (0.58 + 0.32 * near**0.7)[:, None]
    pixels[ys, xs, :3] = base * (1.0 - alpha) + tint * alpha

    out = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8), "RGBA")
    overlay = _focal_overlay(rig, feature, mask, anchors)
    overlay_pixels = np.array(overlay)
    draw_pixels = np.array(out)
    keep = overlay_pixels[:, :, 3] > 0
    draw_pixels[keep, :3] = overlay_pixels[keep, :3]
    out = Image.fromarray(draw_pixels, "RGBA")

    highlight = _hex_rgb(feature.highlight)
    highlight_pixels = np.array(out)
    for anchor in anchors:
        x, y = anchor["x"], anchor["y"]
        if mask[y, x]:
            highlight_pixels[y, x, :3] = highlight
    out = Image.fromarray(highlight_pixels, "RGBA")

    if not np.array_equal(_rgba(source)[:, :, 3], _rgba(out)[:, :, 3]):
        raise ValueError(f"{feature.key}: Art-Pass hat Alpha verändert")
    changed = int((_rgba(source)[:, :, :3] != _rgba(out)[:, :, :3]).any(axis=2).sum())
    if changed < 150:
        raise ValueError(f"{feature.key}: Art-Pass ändert zu wenige Pixel ({changed})")
    return out


# --------------------------------------------------------------------------- #
# Quellen, JSON und Prüfung
# --------------------------------------------------------------------------- #


def _sha256_file(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def source_path(class_id: str) -> str:
    return os.path.join(SOURCE_DIR, f"{class_id}.png")


def public_path(class_id: str) -> str:
    return os.path.join(CHARACTERS, class_id, "tier_2", "base.png")


def _write_json_atomic(path: str, payload: dict) -> None:
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    handle_fd, temporary = tempfile.mkstemp(prefix=".t2-anchors-", suffix=".json", dir=directory)
    try:
        with os.fdopen(handle_fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.remove(temporary)


def _write_png_atomic(path: str, image: Image.Image) -> None:
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    handle_fd, temporary = tempfile.mkstemp(prefix=".t2-art-", suffix=".png", dir=directory)
    os.close(handle_fd)
    try:
        image.save(temporary, format="PNG", optimize=True)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.remove(temporary)


def derive_class(class_id: str, source: Image.Image | None = None) -> tuple[Rig, list[dict], Image.Image]:
    feature = FEATURES[class_id]
    if source is None:
        path = source_path(class_id)
        if not os.path.exists(path):
            raise SystemExit(f"Quelle fehlt: {path} – zuerst --init ausführen")
        source = Image.open(path).convert("RGBA")
    rig = extract_rig(source, HERO_CFG[class_id])
    mask = feature_mask(rig, feature)
    if int(mask.sum()) < 500:
        raise ValueError(f"{feature.key}: Primärsilhouette zu klein ({int(mask.sum())} px)")
    anchors = _ordered_anchors(mask, source, rig, feature)
    art = apply_art_pass(source, rig, feature, anchors)
    return rig, anchors, art


def _entry(class_id: str, source: Image.Image, anchors: list[dict]) -> dict:
    feature = FEATURES[class_id]
    return {
        "classId": class_id,
        "feature": feature.key,
        "label": feature.label,
        "layers": list(feature.layers),
        "source": os.path.relpath(source_path(class_id), ROOT).replace(os.sep, "/"),
        "sourceSha256": _sha256_file(source_path(class_id)),
        "canvas": [source.width, source.height],
        "anchors": anchors,
    }


def load_anchor_json() -> dict:
    if not os.path.exists(ANCHOR_JSON):
        raise SystemExit(f"Ankerdatei fehlt: {ANCHOR_JSON} – zuerst --write ausführen")
    with open(ANCHOR_JSON, encoding="utf-8") as handle:
        return json.load(handle)


def init_sources(reset: bool = False) -> None:
    os.makedirs(SOURCE_DIR, exist_ok=True)
    copied = 0
    for class_id in CLASS_ORDER:
        target = source_path(class_id)
        if os.path.exists(target) and not reset:
            print(f"  · {class_id}: Quelle vorhanden, unverändert")
            continue
        source = public_path(class_id)
        if not os.path.exists(source):
            raise SystemExit(f"Basisbild fehlt: {source}")
        shutil.copy2(source, target)
        copied += 1
        print(f"  ✓ {class_id}: {os.path.relpath(target, ROOT)}")
    print(f"{copied} Quelle(n) gesichert; {len(CLASS_ORDER) - copied} unverändert.")


# --------------------------------------------------------------------------- #
# Skizze und Art-Pass-Kontrollblatt
# --------------------------------------------------------------------------- #


def _font(size: int) -> ImageFont.ImageFont:
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # pragma: no cover - ältere Pillow-Versionen
        return ImageFont.load_default()


def _feature_outline(image: Image.Image, mask: np.ndarray, color: tuple[int, int, int]) -> Image.Image:
    """Nur die echte Außenkontur, nicht die künstliche Regionsgrenze."""
    edge = _outer_rim(image, mask)
    pixels = _rgba(image)
    pixels[edge, :3] = color
    return Image.fromarray(pixels, "RGBA")


def _badge_positions(
    anchors: list[dict],
    mask: np.ndarray,
    scale: float,
    card_x: int,
    card_y: int,
    card_width: int,
    card_height: int,
    origin: tuple[int, int],
) -> list[tuple[float, float]]:
    ys, xs = np.nonzero(mask)
    cx = (xs.min() + xs.max()) / 2.0
    cy = (ys.min() + ys.max()) / 2.0
    positions: list[tuple[float, float]] = []
    for anchor in anchors:
        ax = origin[0] + anchor["x"] * scale
        ay = origin[1] + anchor["y"] * scale
        dx, dy = anchor["x"] - cx, anchor["y"] - cy
        length = max(1.0, math.hypot(dx, dy))
        positions.append((ax + dx / length * 30.0, ay + dy / length * 30.0))
    # Einfache Kollisionsauflösung; die Karten sind bewusst luftig.
    for _ in range(40):
        moved = False
        for i in range(len(positions)):
            for j in range(i + 1, len(positions)):
                x1, y1 = positions[i]
                x2, y2 = positions[j]
                dx, dy = x2 - x1, y2 - y1
                distance = math.hypot(dx, dy)
                if distance < 25.0:
                    if distance < 0.01:
                        dx, dy, distance = 1.0, 0.0, 1.0
                    push = (25.0 - distance) / 2.0
                    positions[i] = (x1 - dx / distance * push, y1 - dy / distance * push)
                    positions[j] = (x2 + dx / distance * push, y2 + dy / distance * push)
                    moved = True
        positions = [
            (
                min(card_x + card_width - 14.0, max(card_x + 14.0, x)),
                min(card_y + card_height - 36.0, max(card_y + 58.0, y)),
            )
            for x, y in positions
        ]
        if not moved:
            break
    return positions


def render_sketch(
    derived: dict[str, tuple[Rig, list[dict], Image.Image]] | None = None,
) -> Image.Image:
    """Kontrollblatt mit acht numerierten Ankern je Klasse."""
    card_width, card_height, scale = 400, 540, 1.5
    sheet = Image.new("RGBA", (card_width * 4, card_height * 2 + 86), (23, 20, 31, 255))
    draw_sheet = ImageDraw.Draw(sheet)
    title_font = _font(17)
    small_font = _font(11)
    number_font = _font(12)
    footer_font = _font(13)
    draw_sheet.text(
        (18, 12),
        ascii_text("T2-Silhouettenanker - acht Klassen x acht Anker"),
        fill=(244, 235, 216, 255),
        font=_font(21),
    )
    draw_sheet.text(
        (18, 40),
        ascii_text(
            "Aussenkontur der Primaersilhouette - jeder Anker an eine bestehende Rig-Ebene gebunden"
        ),
        fill=(164, 158, 178, 255),
        font=footer_font,
    )

    for index, class_id in enumerate(CLASS_ORDER):
        feature = FEATURES[class_id]
        source = Image.open(source_path(class_id)).convert("RGBA")
        if derived is None:
            rig, anchors, _ = derive_class(class_id, source)
        else:
            rig, anchors, _ = derived[class_id]
        mask = feature_mask(rig, feature)
        outline = _feature_outline(source, mask, _hex_rgb("#78f0c0"))
        big = outline.resize(
            (round(source.width * scale), round(source.height * scale)),
            Image.Resampling.NEAREST,
        )
        card_x = (index % 4) * card_width
        card_y = 68 + (index // 4) * card_height
        draw = ImageDraw.Draw(sheet)
        draw.rounded_rectangle(
            (card_x + 5, card_y + 4, card_x + card_width - 5, card_y + card_height - 5),
            radius=10,
            fill=(30, 26, 40, 255),
            outline=(55, 48, 72, 255),
            width=1,
        )
        draw.text(
            (card_x + 14, card_y + 10),
            ascii_text(f"{GERMAN[class_id]} - {feature.label}"),
            fill=(244, 235, 216, 255),
            font=title_font,
        )
        layers = " / ".join(feature.layers)
        draw.text(
            (card_x + 14, card_y + 31),
            ascii_text(f"Rig: {layers}  -  {len(anchors)} Anker"),
            fill=(176, 168, 194, 255),
            font=small_font,
        )
        paste_x = card_x + (card_width - big.width) // 2
        paste_y = card_y + 48
        sheet.alpha_composite(big, (paste_x, paste_y))
        badge_positions = _badge_positions(
            anchors,
            mask,
            scale,
            card_x,
            card_y,
            card_width,
            card_height,
            (paste_x, paste_y),
        )
        glow = _hex_rgb(feature.glow)
        for anchor, (bx, by) in zip(anchors, badge_positions):
            ax = paste_x + anchor["x"] * scale
            ay = paste_y + anchor["y"] * scale
            draw.line((ax, ay, bx, by), fill=(*glow, 150), width=1)
            draw.ellipse((bx - 10, by - 10, bx + 10, by + 10), fill=(22, 18, 30, 255))
            draw.ellipse(
                (bx - 10, by - 10, bx + 10, by + 10),
                outline=(*glow, 255),
                width=2,
            )
            label = str(anchor["index"])
            box = draw.textbbox((0, 0), label, font=number_font)
            draw.text(
                (bx - (box[2] - box[0]) / 2, by - (box[3] - box[1]) / 2 - 1),
                label,
                fill=(255, 250, 240, 255),
                font=number_font,
            )
        legend = (
            "1-8 entlang beider Waffenkonturen"
            if len(feature.layers) > 1
            else "1-8 entlang der Aussenkontur ab oben"
        )
        draw.text(
            (card_x + 14, card_y + card_height - 28),
            ascii_text(legend),
            fill=(150, 143, 166, 255),
            font=small_font,
        )

    footer_y = card_height * 2 + 72
    draw_sheet.line((18, footer_y - 8, sheet.width - 18, footer_y - 8), fill=(55, 48, 72, 255))
    draw_sheet.text(
        (18, footer_y),
        ascii_text(
            "Koordinaten und Layerbindung: src/game/data/t2SilhouetteAnchors.json - "
            "Art-Pass: 1-px-Konturlicht + Fokaljuwel, nur RGB vorhandener Pixel"
        ),
        fill=(176, 168, 194, 255),
        font=footer_font,
    )
    return sheet


def render_art_sheet(
    derived: dict[str, tuple[Rig, list[dict], Image.Image]] | None = None,
) -> Image.Image:
    """Vorher/Nachher-Kontrollblatt des T2-Art-Passes."""
    card_width, card_height, scale = 400, 380, 1.3
    sheet = Image.new("RGBA", (card_width * 4, card_height * 4 + 46), (23, 20, 31, 255))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (18, 10),
        ascii_text("T2-Art-Pass - Konturlicht und Fokaljuwel auf der Primaersilhouette"),
        fill=(244, 235, 216, 255),
        font=_font(20),
    )
    title_font = _font(15)
    small_font = _font(11)
    for group, start in enumerate((0, 4)):
        for state_index, state in enumerate(("vorher", "nachher")):
            for column, class_id in enumerate(CLASS_ORDER[start : start + 4]):
                source = Image.open(source_path(class_id)).convert("RGBA")
                if state == "vorher":
                    image = source
                elif derived is None:
                    _, _, image = derive_class(class_id, source)
                else:
                    image = derived[class_id][2]
                big = image.resize(
                    (round(image.width * scale), round(image.height * scale)),
                    Image.Resampling.NEAREST,
                )
                cell_x = column * card_width
                cell_y = 46 + (group * 2 + state_index) * card_height
                draw.rounded_rectangle(
                    (cell_x + 5, cell_y + 4, cell_x + card_width - 5, cell_y + card_height - 5),
                    radius=9,
                    fill=(30, 26, 40, 255),
                    outline=(55, 48, 72, 255),
                )
                draw.text(
                    (cell_x + 13, cell_y + 9),
                    ascii_text(
                        f"{GERMAN[class_id]} - {FEATURES[class_id].label} - {state}"
                    ),
                    fill=(244, 235, 216, 255),
                    font=title_font,
                )
                paste_x = cell_x + (card_width - big.width) // 2
                paste_y = cell_y + 34 + max(0, (card_height - 46 - big.height) // 2)
                sheet.alpha_composite(big, (paste_x, paste_y))
                draw.text(
                    (cell_x + 13, cell_y + card_height - 24),
                    ascii_text("Alpha unveraendert - Rig-Ebenen unveraendert"),
                    fill=(150, 143, 166, 255),
                    font=small_font,
                )
    return sheet


# --------------------------------------------------------------------------- #
# Schreiben und Prüfen
# --------------------------------------------------------------------------- #


def write() -> None:
    missing = [c for c in CLASS_ORDER if not os.path.exists(source_path(c))]
    if missing:
        raise SystemExit(
            "Quellen fehlen: " + ", ".join(missing) + " – zuerst --init ausführen"
        )
    entries = []
    derived: dict[str, tuple[Rig, list[dict], Image.Image]] = {}
    for class_id in CLASS_ORDER:
        source = Image.open(source_path(class_id)).convert("RGBA")
        rig, anchors, art = derive_class(class_id, source)
        derived[class_id] = (rig, anchors, art)
        # Der öffentliche Base-Hash wird erst nach dem Schreiben neu berechnet.
        _write_png_atomic(public_path(class_id), art)
        changed = int(
            (_rgba(source)[:, :, :3] != _rgba(art)[:, :, :3]).any(axis=2).sum()
        )
        entries.append(_entry(class_id, source, anchors))
        layers = sorted({anchor["layer"] for anchor in anchors})
        print(
            f"  ✓ {GERMAN[class_id]:<12} {FEATURES[class_id].label:<14} "
            f"{len(anchors)} Anker · {', '.join(layers):<17} {changed:4d} px"
        )
    _write_json_atomic(
        ANCHOR_JSON, {"version": 1, "tier": 2, "classes": entries}
    )
    os.makedirs(os.path.dirname(SKETCH), exist_ok=True)
    sketch = render_sketch(derived)
    _write_png_atomic(SKETCH, sketch)
    art_sheet = render_art_sheet(derived)
    _write_png_atomic(ART_SHEET, art_sheet)
    print(f"Anker geschrieben: {os.path.relpath(ANCHOR_JSON, ROOT)}")
    print(f"Skizze: {os.path.relpath(SKETCH, ROOT)}")
    print(f"Art-Pass: {os.path.relpath(ART_SHEET, ROOT)}")


def check() -> int:
    errors: list[str] = []
    try:
        payload = load_anchor_json()
    except SystemExit as exc:
        print(str(exc), file=sys.stderr)
        return 1
    if payload.get("version") != 1 or payload.get("tier") != 2:
        errors.append("Ankerdatei: version=1 und tier=2 erwartet")
    entries = payload.get("classes")
    if not isinstance(entries, list):
        errors.append("Ankerdatei: classes fehlt")
        entries = []
    by_class = {
        entry.get("classId"): entry
        for entry in entries
        if isinstance(entry, dict) and isinstance(entry.get("classId"), str)
    }
    if set(by_class) != set(CLASS_ORDER) or len(entries) != len(CLASS_ORDER):
        errors.append(
            f"Ankerdatei: Klassen {sorted(by_class)} statt {sorted(CLASS_ORDER)}"
        )

    derived: dict[str, tuple[Rig, list[dict], Image.Image]] = {}
    for class_id in CLASS_ORDER:
        feature = FEATURES[class_id]
        entry = by_class.get(class_id)
        source_file = source_path(class_id)
        if not os.path.exists(source_file):
            errors.append(f"{class_id}: Quelle fehlt: {source_file}")
            continue
        source = Image.open(source_file).convert("RGBA")
        if not entry:
            continue
        if entry.get("feature") != feature.key or entry.get("label") != feature.label:
            errors.append(f"{class_id}: feature/label weichen ab")
        if entry.get("layers") != list(feature.layers):
            errors.append(f"{class_id}: layers weichen ab")
        if entry.get("sourceSha256") != _sha256_file(source_file):
            errors.append(f"{class_id}: sourceSha256 weicht ab")
        if entry.get("canvas") != [source.width, source.height]:
            errors.append(f"{class_id}: canvas weicht ab")
        anchors = entry.get("anchors")
        if not isinstance(anchors, list) or len(anchors) != 8:
            errors.append(f"{class_id}: acht Anker erwartet")
            continue
        if [a.get("index") for a in anchors] != list(range(1, 9)):
            errors.append(f"{class_id}: Ankerindizes 1..8 erwartet")
        if len({(a.get("x"), a.get("y")) for a in anchors}) != 8:
            errors.append(f"{class_id}: Anker nicht eindeutig")
        for anchor in anchors:
            if anchor.get("layer") not in feature.layers:
                errors.append(f"{class_id}: unerlaubte Rig-Ebene {anchor.get('layer')}")
            nx, ny = anchor.get("nx"), anchor.get("ny")
            if not isinstance(nx, (int, float)) or not 0 <= nx <= 1:
                errors.append(f"{class_id}: nx außerhalb 0..1")
            if not isinstance(ny, (int, float)) or not 0 <= ny <= 1:
                errors.append(f"{class_id}: ny außerhalb 0..1")

        try:
            rig, expected_anchors, art = derive_class(class_id, source)
        except (ValueError, SystemExit) as exc:
            errors.append(f"{class_id}: Neuberechnung fehlgeschlagen: {exc}")
            continue
        derived[class_id] = (rig, expected_anchors, art)
        if anchors != expected_anchors:
            errors.append(f"{class_id}: Ankerdatei ist nicht mehr aktuell")
        expected_art = _rgba(art)
        actual_path = public_path(class_id)
        if not os.path.exists(actual_path):
            errors.append(f"{class_id}: Basisbild fehlt")
            continue
        actual = _rgba(Image.open(actual_path).convert("RGBA"))
        if actual.shape != expected_art.shape or not np.array_equal(actual, expected_art):
            errors.append(f"{class_id}: Art-Pass-Basis ist nicht aktuell")
        if not np.array_equal(_rgba(source)[:, :, 3], actual[:, :, 3]):
            errors.append(f"{class_id}: Alpha wurde verändert")
        # Layerbindung nach dem Pass erneut prüfen: Der Anker muss in der
        # deklarierten Ebene liegen, nicht nur in ihrer Nähe.
        painted_rig = extract_rig(art, HERO_CFG[class_id])
        for anchor in expected_anchors:
            x, y = anchor["x"], anchor["y"]
            owner = alpha_mask(painted_rig.parts[anchor["layer"]])
            if not owner[max(0, y - 1) : y + 2, max(0, x - 1) : x + 2].any():
                errors.append(
                    f"{class_id}: Anker {anchor['index']} nicht in {anchor['layer']}"
                )

    # Die beiden Kontrollblätter sind Teil des Auftrags. Sie müssen aus den
    # aktuellen Quellen reproduzierbar sein, nicht nur einmal existieren.
    if set(derived) == set(CLASS_ORDER):
        for path, renderer in ((SKETCH, render_sketch), (ART_SHEET, render_art_sheet)):
            if not os.path.exists(path):
                errors.append(f"Kontrollblatt fehlt: {os.path.relpath(path, ROOT)}")
                continue
            expected = _rgba(renderer(derived))
            actual = _rgba(Image.open(path).convert("RGBA"))
            if actual.shape != expected.shape or not np.array_equal(actual, expected):
                errors.append(
                    f"Kontrollblatt nicht aktuell: {os.path.relpath(path, ROOT)}"
                )

    if errors:
        print(f"{len(errors)} T2-Silhouettenfehler:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    print(
        f"T2-Silhouettenpass OK: {len(CLASS_ORDER)} Klassen, "
        f"{len(CLASS_ORDER) * 8} Anker, {len({a['layer'] for e in entries for a in e['anchors']})} Rig-Ebenen."
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="T2-Silhouettenanker und Art-Pass")
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--init", action="store_true", help="unbearbeitete T2-Basen sichern")
    modes.add_argument("--write", action="store_true", help="Anker, Art-Pass und Blätter schreiben")
    modes.add_argument("--check", action="store_true", help="Anker und Basen gegen Quellen prüfen")
    parser.add_argument(
        "--reset-source",
        action="store_true",
        help="mit --init vorhandene Quellen aus den aktuellen Basen überschreiben",
    )
    args = parser.parse_args()
    if args.reset_source and not args.init:
        parser.error("--reset-source nur zusammen mit --init")
    if args.init:
        init_sources(reset=args.reset_source)
        return 0
    if args.write:
        write()
        return 0
    return check()


if __name__ == "__main__":
    raise SystemExit(main())
