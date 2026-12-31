#!/usr/bin/env python3
"""Mehrschichtiges Sprite-Rig für Helden und Monster.

Die alten Frames haben die Figur nur an Hüfte und Hals geteilt. Arme und
Waffen steckten dadurch im Torso und bewegten sich wie ein flaches Bild. Dieses
Modul schneidet aus demselben Originalbild echte, überlappende Ebenen:

    Beine · Torso · Kopf · vorderer Arm · hinterer Arm · Waffe · Schild

Jede Ebene hat einen eigenen Gelenkpunkt (Hüfte, Hals, Schulter, Hand). Die
Render-Funktionen bewegen Arme und Waffen unabhängig vom Torso und backen
daraus die einzelnen Frames. Es wird kein neues Design gezeichnet; alle Farben
und Konturen stammen aus `base.png`.

Die Masken liegen in normalisierten Koordinaten der Figuren-Silhouette. Dadurch
gilt ein Satz Gelenkpunkte für alle vier Evolutionsstufen einer Klasse, auch
wenn die Stufen unterschiedlich breit sind.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Point = tuple[float, float]


# --------------------------------------------------------------------------- #
# Konfiguration
# --------------------------------------------------------------------------- #

# Alle Koordinaten sind relativ zur Bounding-Box der Figur:
#   x = 0 links, 1 rechts; y = 0 oben, 1 unten.
# Die Figuren schauen nach links; die Waffe liegt deshalb auf der Bildlinken.
HERO_CFG: dict[str, dict] = {
    "warrior": {
        "hip": 0.68,
        "neck": 0.43,
        "body_cx": 0.55,
        "shoulder_f": (0.34, 0.45),
        "hand_f": (0.24, 0.63),
        "shoulder_b": (0.66, 0.45),
        "hand_b": (0.78, 0.58),
        "arm_w": 0.095,
        "weapon_f": [(0.0, 0.60), (0.34, 0.60), (0.34, 0.93), (0.0, 0.93)],
        "attack": "swing",
        "weapon_extra": 0.72,
        "head_bias": -5.0,
        "split_legs": True,
        "step": 5.0,
    },
    "mage": {
        "hip": 0.86,
        "neck": 0.42,
        "body_cx": 0.58,
        "shoulder_f": (0.38, 0.47),
        "hand_f": (0.17, 0.60),
        "shoulder_b": (0.62, 0.47),
        "hand_b": (0.79, 0.68),
        "arm_w": 0.070,
        "weapon_f": [(0.0, 0.16), (0.22, 0.16), (0.23, 0.99), (0.02, 0.99)],
        "attack": "thrust",
        "weapon_extra": 0.18,
        "head_bias": -9.0,
        "split_legs": False,
        "step": 1.4,
    },
    "assassin": {
        "hip": 0.88,
        "neck": 0.42,
        "body_cx": 0.50,
        "shoulder_f": (0.36, 0.44),
        "hand_f": (0.18, 0.41),
        "shoulder_b": (0.64, 0.44),
        "hand_b": (0.82, 0.65),
        "arm_w": 0.065,
        "weapon_f": [(0.0, 0.26), (0.27, 0.26), (0.27, 0.49), (0.0, 0.49)],
        "weapon_b": [(0.75, 0.57), (1.0, 0.57), (1.0, 0.83), (0.75, 0.83)],
        "attack": "dual",
        "weapon_extra": 0.82,
        "head_bias": -5.0,
        "split_legs": True,
        "step": 3.0,
    },
    "ranger": {
        "hip": 0.72,
        "neck": 0.42,
        "body_cx": 0.60,
        "shoulder_f": (0.38, 0.46),
        "hand_f": (0.15, 0.55),
        "shoulder_b": (0.62, 0.46),
        "hand_b": (0.79, 0.64),
        "arm_w": 0.075,
        "weapon_f": [(0.0, 0.06), (0.21, 0.06), (0.23, 0.94), (0.0, 0.94)],
        "attack": "draw",
        "weapon_extra": 0.14,
        "head_bias": -7.0,
        "split_legs": True,
        "step": 3.2,
    },
    "paladin": {
        "hip": 0.66,
        "neck": 0.42,
        "body_cx": 0.55,
        "shoulder_f": (0.36, 0.47),
        "hand_f": (0.20, 0.64),
        "shoulder_b": (0.64, 0.47),
        "hand_b": (0.78, 0.57),
        "arm_w": 0.075,
        "weapon_f": [(0.0, 0.52), (0.24, 0.52), (0.25, 0.89), (0.0, 0.89)],
        "attack": "swing",
        "weapon_extra": 0.68,
        "head_bias": -8.0,
        "split_legs": True,
        "step": 4.2,
    },
    "berserker": {
        "hip": 0.68,
        "neck": 0.41,
        "body_cx": 0.50,
        "shoulder_f": (0.36, 0.46),
        "hand_f": (0.24, 0.43),
        "shoulder_b": (0.64, 0.46),
        "hand_b": (0.78, 0.64),
        "arm_w": 0.080,
        "weapon_f": [(0.0, 0.11), (0.27, 0.11), (0.27, 0.49), (0.0, 0.49)],
        "weapon_b": [(0.76, 0.40), (1.0, 0.40), (1.0, 0.82), (0.76, 0.82)],
        "attack": "dual",
        "weapon_extra": 0.78,
        "head_bias": -8.0,
        "split_legs": True,
        "step": 5.4,
    },
    "healer": {
        "hip": 0.84,
        "neck": 0.42,
        "body_cx": 0.58,
        "shoulder_f": (0.38, 0.47),
        "hand_f": (0.22, 0.56),
        "shoulder_b": (0.62, 0.47),
        "hand_b": (0.79, 0.63),
        "arm_w": 0.072,
        "weapon_f": [(0.0, 0.06), (0.22, 0.06), (0.23, 0.99), (0.02, 0.99)],
        "attack": "thrust",
        "weapon_extra": 0.18,
        "head_bias": -10.0,
        "split_legs": False,
        "step": 1.3,
    },
    "summoner": {
        "hip": 0.86,
        "neck": 0.42,
        "body_cx": 0.55,
        "shoulder_f": (0.38, 0.47),
        "hand_f": (0.23, 0.54),
        "shoulder_b": (0.62, 0.47),
        "hand_b": (0.82, 0.38),
        "arm_w": 0.072,
        "weapon_f": [(0.0, 0.10), (0.22, 0.10), (0.23, 0.95), (0.02, 0.95)],
        "weapon_b": [(0.78, 0.26), (0.98, 0.26), (0.98, 0.49), (0.78, 0.49)],
        "attack": "thrust",
        "weapon_extra": 0.18,
        "head_bias": -10.0,
        "split_legs": False,
        "step": 1.5,
    },
}


# Gegner: dieselbe Ebenen-Idee, aber mit anderen Proportionen und ohne
# Klassen-Slash. `style` steuert die Choreografie.
ENEMY_CFG: dict[str, dict] = {
    "goblin": {
        # Der Goblin führt keine Waffe in der Hand; die Klinge auf dem Rücken
        # bleibt Teil des Körpers. Der Angriff ist ein Klauenhieb.
        "style": "humanoid", "hip": 0.72, "neck": 0.37, "body_cx": 0.50,
        "shoulder_f": (0.70, 0.45), "hand_f": (0.79, 0.62),
        "shoulder_b": (0.30, 0.45), "hand_b": (0.20, 0.63),
        "arm_w": 0.070,
        "weapon_extra": 0.65, "head_bias": 2.0, "split_legs": True, "step": 4.0,
    },
    "shaman": {
        "style": "humanoid", "hip": 0.72, "neck": 0.37, "body_cx": 0.49,
        "shoulder_f": (0.34, 0.43), "hand_f": (0.22, 0.61),
        "shoulder_b": (0.66, 0.43), "hand_b": (0.78, 0.62),
        "arm_w": 0.065, "weapon_f": [(0.02, 0.00), (0.31, 0.00), (0.33, 0.96), (0.08, 0.96)],
        "weapon_extra": 0.18, "head_bias": 2.0, "split_legs": True, "step": 3.4,
    },
    "skeleton": {
        "style": "humanoid", "hip": 0.70, "neck": 0.34, "body_cx": 0.50,
        "shoulder_f": (0.28, 0.39), "hand_f": (0.16, 0.61),
        "shoulder_b": (0.72, 0.39), "hand_b": (0.82, 0.58),
        "arm_w": 0.055, "weapon_f": [(0.00, 0.31), (0.30, 0.34), (0.29, 0.72), (0.00, 0.69)],
        "weapon_extra": 0.70, "head_bias": 1.0, "split_legs": True, "step": 4.5,
    },
    "darkmage": {
        "style": "humanoid", "hip": 0.82, "neck": 0.34, "body_cx": 0.54,
        "shoulder_f": (0.31, 0.42), "hand_f": (0.21, 0.56),
        "shoulder_b": (0.69, 0.42), "hand_b": (0.79, 0.56),
        "arm_w": 0.055, "weapon_b": [(0.72, 0.00), (0.95, 0.00), (0.94, 0.76), (0.75, 0.76)],
        "accessory": [(0.00, 0.27), (0.23, 0.27), (0.23, 0.50), (0.00, 0.50)],
        "weapon_extra": 0.18, "head_bias": 1.0, "split_legs": False, "step": 2.0,
    },
    "knight": {
        "style": "humanoid", "hip": 0.68, "neck": 0.36, "body_cx": 0.53,
        "shoulder_f": (0.28, 0.40), "hand_f": (0.17, 0.66),
        "shoulder_b": (0.72, 0.40), "hand_b": (0.84, 0.62),
        "arm_w": 0.065, "weapon_f": [(0.00, 0.42), (0.30, 0.44), (0.29, 0.84), (0.00, 0.82)],
        "weapon_extra": 0.72, "head_bias": 0.0, "split_legs": True, "step": 4.4,
    },
    "imp": {
        "style": "humanoid", "hip": 0.68, "neck": 0.37, "body_cx": 0.48,
        "shoulder_f": (0.30, 0.44), "hand_f": (0.21, 0.58),
        "shoulder_b": (0.70, 0.44), "hand_b": (0.80, 0.64),
        "arm_w": 0.060, "accessory": [(0.00, 0.28), (0.24, 0.28), (0.24, 0.52), (0.00, 0.52)],
        "weapon_extra": 0.10, "head_bias": 0.0, "split_legs": True, "step": 3.8,
    },
    "treant": {
        # Die Astarme des Treants fransen im humanoiden Ausschnitt aus; als
        # Ganzkörper-Rig bleibt die Silhouette geschlossen und die Bewegung
        # kommt über Hüfte, Kopf und Gewichtsverlagerung.
        "style": "brute", "hip": 0.70, "neck": 0.37, "body_cx": 0.50,
        "weapon_extra": 0.0, "head_bias": 0.0, "step": 2.2,
    },
    "golem": {
        # Der breite Steinkörper mit den weit ausladenden Fäusten franst im
        # humanoiden Armausschnitt aus (geteilter Kopf, Loch im Brustkorb); als
        # kompaktes Brute-Rig bleibt die Silhouette geschlossen.
        "style": "brute", "hip": 0.70, "neck": 0.36, "body_cx": 0.50,
        "weapon_extra": 0.0, "head_bias": 0.0, "step": 2.0,
    },
    "wolf": {
        "style": "quadruped", "hip": 0.62, "neck": 0.42, "body_cx": 0.52,
        "head_poly": [(0.00, 0.02), (0.43, 0.02), (0.43, 0.26), (0.35, 0.38), (0.29, 0.54), (0.00, 0.54)],
        "legs": (0.08, 0.96, 0.57, 1.00),
        "weapon_extra": 0.0, "head_bias": 0.0, "split_legs": True, "step": 5.0,
    },
    "spider": {
        "style": "spider", "hip": 0.62, "neck": 0.42, "body_cx": 0.52,
        "head_poly": [(0.34, 0.30), (0.72, 0.30), (0.72, 0.55), (0.60, 0.63), (0.43, 0.63), (0.34, 0.55)],
        "legs": (0.00, 1.00, 0.42, 1.00),
        "weapon_extra": 0.0, "head_bias": 0.0, "split_legs": True, "step": 7.0,
    },
    "dragon": {
        "style": "dragon", "hip": 0.64, "neck": 0.40, "body_cx": 0.50,
        "head_poly": [(0.00, 0.02), (0.45, 0.02), (0.45, 0.23), (0.37, 0.36), (0.31, 0.42), (0.00, 0.42)],
        "legs": (0.02, 0.56, 0.58, 1.00),
        "wings": (0.36, 1.00, 0.02, 0.63),
        "weapon_extra": 0.0, "head_bias": 0.0, "split_legs": True, "step": 4.0,
    },
    "slime": {
        "style": "slime", "hip": 0.80, "neck": 0.38, "body_cx": 0.50,
        "weapon_extra": 0.0, "head_bias": 0.0, "split_legs": False, "step": 2.0,
    },
    # Beschworene Elite-Monster (Tier 3/4). Der Knochenkoloss und der
    # Seelenfresser sind kompakte Brute-Rigs: ihre Schilde, Klauen und der
    # Seelenkäfig sind Teil der Silhouette und dürfen nicht zerschnitten werden.
    "bone_colossus": {
        "style": "brute", "hip": 0.72, "neck": 0.38, "body_cx": 0.50,
        "weapon_extra": 0.0, "head_bias": 0.0, "step": 1.6,
    },
    "wraith_devourer": {
        "style": "brute", "hip": 0.80, "neck": 0.40, "body_cx": 0.50,
        "weapon_extra": 0.0, "head_bias": -1.0, "step": 1.2,
    },
    # Der Höllentyrann führt eine große Klinge in der vorderen Hand; der
    # humanoide Rig trennt Arme und Waffe, damit der Ausholen-Bogen lesbar ist.
    "demon_tyrant": {
        "style": "humanoid", "hip": 0.68, "neck": 0.40, "body_cx": 0.52,
        "shoulder_f": (0.30, 0.43), "hand_f": (0.18, 0.64),
        "shoulder_b": (0.70, 0.43), "hand_b": (0.82, 0.62),
        "arm_w": 0.070,
        "weapon_f": [(0.00, 0.45), (0.29, 0.50), (0.22, 0.99), (0.00, 0.93)],
        "attack": "swing", "weapon_extra": 0.74,
        "head_bias": 0.0, "split_legs": True, "step": 3.6,
    },
}


# --------------------------------------------------------------------------- #
# Masken und Ebenen
# --------------------------------------------------------------------------- #

def _rgba(image: Image.Image) -> np.ndarray:
    return np.array(image.convert("RGBA"), dtype=np.uint8)


def _mask_to_image(mask: np.ndarray) -> Image.Image:
    return Image.fromarray((mask.astype(np.uint8) * 255), "L")


def alpha_mask(image: Image.Image) -> np.ndarray:
    return _rgba(image)[:, :, 3] > 96


def polygon_mask(size: tuple[int, int], points: Iterable[Point]) -> np.ndarray:
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon([(round(x), round(y)) for x, y in points], fill=255)
    return np.array(mask) > 127


def capsule_mask(
    size: tuple[int, int], p0: Point, p1: Point, r0: float, r1: float
) -> np.ndarray:
    """Oriented capsule with slightly different radii at shoulder and hand."""
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    # Polygon body
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    length = max(0.001, math.hypot(dx, dy))
    nx, ny = -dy / length, dx / length
    draw.polygon(
        [
            (p0[0] + nx * r0, p0[1] + ny * r0),
            (p1[0] + nx * r1, p1[1] + ny * r1),
            (p1[0] - nx * r1, p1[1] - ny * r1),
            (p0[0] - nx * r0, p0[1] - ny * r0),
        ],
        fill=255,
    )
    draw.ellipse((p0[0] - r0, p0[1] - r0, p0[0] + r0, p0[1] + r0), fill=255)
    draw.ellipse((p1[0] - r1, p1[1] - r1, p1[0] + r1, p1[1] + r1), fill=255)
    return np.array(mask) > 127


def disk_mask(size: tuple[int, int], center: Point, radius: float) -> np.ndarray:
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).ellipse(
        (center[0] - radius, center[1] - radius, center[0] + radius, center[1] + radius),
        fill=255,
    )
    return np.array(mask) > 127


def _scaled_points(box: tuple[int, int, int, int], points: Iterable[Point]) -> list[Point]:
    x0, y0, x1, y1 = box
    w, h = max(1, x1 - x0), max(1, y1 - y0)
    return [(x0 + x * w, y0 + y * h) for x, y in points]


def _scaled_point(box: tuple[int, int, int, int], point: Point) -> Point:
    x0, y0, x1, y1 = box
    return (x0 + point[0] * (x1 - x0), y0 + point[1] * (y1 - y0))


def _cut(image: Image.Image, mask: np.ndarray) -> Image.Image:
    rgba = _rgba(image).copy()
    rgba[:, :, 3] = np.where(mask, rgba[:, :, 3], 0)
    return Image.fromarray(rgba, "RGBA")


def _close_mask(mask: np.ndarray, radius: int = 2) -> np.ndarray:
    """Schließt kleine Lücken zwischen Ärmel, Hand und Waffe."""
    if radius <= 0:
        return mask
    image = _mask_to_image(mask)
    image = image.filter(ImageFilter.MaxFilter(radius * 2 + 1))
    image = image.filter(ImageFilter.MinFilter(radius * 2 + 1))
    return np.array(image) > 127


def _dilate_mask(mask: np.ndarray, radius: int = 2) -> np.ndarray:
    """Erweitert eine Maske, damit auch die dunkle Kontur des Arms fällt."""
    if radius <= 0:
        return mask
    image = _mask_to_image(mask)
    image = image.filter(ImageFilter.MaxFilter(radius * 2 + 1))
    return np.array(image) > 127


def _drop_small_islands(
    mask: np.ndarray,
    minimum: int = 90,
    anchors: np.ndarray | None = None,
) -> np.ndarray:
    """Entfernt abgelöste Splitter, die beim Schwingen mitfliegen würden.

    Die absolute Mindestgröße reicht nicht: Ein abgerissener Stoffzipfel kann
    größer als 90 px sein und trotzdem nur ein Bruchteil der Gliedmaße. Darum
    zählt zusätzlich das Verhältnis zur größten zusammenhängenden Fläche.
    Flächen an Schulter, Hand oder Waffe bleiben aber immer erhalten – sonst
    verliert eine breite Hand oder ein getrennter Ärmel seinen Anschluss.
    """
    from collections import deque

    h, w = mask.shape
    seen = np.zeros_like(mask)
    comps: list[list[tuple[int, int]]] = []
    for y0, x0 in zip(*np.nonzero(mask)):
        if seen[y0, x0]:
            continue
        q = deque([(y0, x0)])
        seen[y0, x0] = True
        comp = []
        while q:
            y, x = q.popleft()
            comp.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        comps.append(comp)
    if not comps:
        return np.zeros_like(mask)
    largest = max(len(c) for c in comps)
    threshold = max(minimum, int(largest * 0.12))
    keep = np.zeros_like(mask)
    for comp in comps:
        anchored = (
            anchors is not None
            and len(comp) >= 25
            and any(anchors[y, x] for y, x in comp)
        )
        if len(comp) >= threshold or anchored:
            for y, x in comp:
                keep[y, x] = True
    return keep


@dataclass
class Rig:
    image: Image.Image
    box: tuple[int, int, int, int]
    cfg: dict
    parts: dict[str, Image.Image] = field(default_factory=dict)
    pivots: dict[str, Point] = field(default_factory=dict)

    @property
    def height(self) -> int:
        return self.box[3] - self.box[1]


def extract_rig(image: Image.Image, cfg: dict) -> Rig:
    """Schneidet die Ebenen aus einem freigestellten Originalbild."""
    box = image.getbbox()
    if not box:
        raise ValueError("leere Figur")
    visible = alpha_mask(image)
    body_cx = box[0] + cfg["body_cx"] * (box[2] - box[0])

    def pts(name: str) -> list[Point]:
        return _scaled_points(box, cfg[name])

    # Eine leere Liste ist eine bewusste Entscheidung für "keine Waffe in der
    # Hand" (z. B. ein gepflanzter Stab): Die Waffe bleibt dann im Körper.
    weapon_f = polygon_mask(image.size, pts("weapon_f")) & visible if cfg.get("weapon_f") else np.zeros_like(visible)
    weapon_b = polygon_mask(image.size, pts("weapon_b")) & visible if cfg.get("weapon_b") else np.zeros_like(visible)
    accessory = polygon_mask(image.size, pts("accessory")) & visible if cfg.get("accessory") else np.zeros_like(visible)

    shoulder_f = _scaled_point(box, cfg["shoulder_f"])
    hand_f = _scaled_point(box, cfg["hand_f"])
    shoulder_b = _scaled_point(box, cfg["shoulder_b"])
    hand_b = _scaled_point(box, cfg["hand_b"])
    arm_r = cfg.get("arm_w", 0.05) * (box[2] - box[0])
    hand_r = max(5.0, arm_r * 1.08)

    hand_f_disk = disk_mask(image.size, hand_f, hand_r)
    hand_b_disk = disk_mask(image.size, hand_b, hand_r)
    # Optional eine eigene Handmaske (z. B. wenn die Waffe körperfest bleibt
    # und die Hand trotzdem als separate Ebene am Handgelenk drehen soll).
    hand_f_shape = (
        polygon_mask(image.size, pts("hand_only")) & visible
        if cfg.get("hand_only")
        else hand_f_disk
    )
    arm_f_shape = capsule_mask(image.size, shoulder_f, hand_f, arm_r, arm_r * 0.86) & visible
    arm_b_shape = capsule_mask(image.size, shoulder_b, hand_b, arm_r, arm_r * 0.86) & visible

    # Die Waffe liegt vor dem Arm. Nur der Handbereich wird mitgenommen; der
    # Ärmel bleibt beim Arm. Sonst wandert ein Stoffstück mit der Klinge und
    # reißt beim Ausholen sichtbar vom Körper ab.
    weapon_f = weapon_f & ~arm_f_shape
    weapon_b = weapon_b & ~arm_b_shape
    accessory = accessory & ~arm_f_shape & ~arm_b_shape
    if weapon_f.any():
        weapon_f |= hand_f_disk & visible
    if weapon_b.any():
        weapon_b |= hand_b_disk & visible
    if accessory.any():
        # Der Orb gehört in die vordere Hand; an der hinteren würde er mit dem
        # Stab mitschwingen und als zweiter Orb erscheinen.
        accessory |= hand_f_disk & visible

    # Schulterkappe: Ein Kreis aus Panzer/Pelz um den Drehpunkt bleibt beim
    # Schwingen über dem Gelenk stehen und schließt die Lücke zwischen
    # sichtbarem Ärmel und Rumpf. Ohne sie wirkt der Arm abgehackt.
    joint_r = arm_r * 1.45
    joint_f = disk_mask(image.size, shoulder_f, joint_r) & visible
    joint_b = disk_mask(image.size, shoulder_b, joint_r) & visible
    # Eine kleinere, körperfeste Schulterfassung bleibt im Rumpf zurück. Der
    # bewegte Arm deckt sie in Ruhe vollständig ab; beim Ausholen schließt sie
    # das Gelenk, statt ein Loch auf den Hintergrund zu öffnen.
    socket_f = disk_mask(image.size, shoulder_f, arm_r * 1.05) & visible
    socket_b = disk_mask(image.size, shoulder_b, arm_r * 1.05) & visible
    arm_f_shape |= joint_f
    arm_b_shape |= joint_b
    arm_f = arm_f_shape & ~(weapon_f | accessory | hand_f_shape)
    arm_b = arm_b_shape & ~(weapon_b | accessory)
    if not weapon_f.any() and not cfg.get("hand_only"):
        arm_f |= hand_f_disk & visible
    if not weapon_b.any() and not accessory.any():
        arm_b |= hand_b_disk & visible

    # Ohne sichtbare Waffe in der Rückhand bleibt der hintere Arm am Körper:
    # Er ist ohnehin verdeckt, und jede Trennung würde nur ein Loch erzeugen.
    # Zweihändige Kreaturen (Treant, Golem) bewegen dagegen beide Arme.
    back_moves = bool(weapon_b.any() or accessory.any())

    # Alle sichtbaren Pixel, die nicht zu einer beweglichen Extremität gehören,
    # bilden den Körper. Die Löcher werden vor dem Aufteilen gefüllt.
    removed = arm_f | weapon_f | accessory | hand_f_shape
    if back_moves:
        removed = removed | arm_b | weapon_b
    # Die Kontur des Arms liegt außerhalb der Farbfläche. Ohne diese Erweiterung
    # bleibt beim Ausholen ein schwarzer Armumriss im Torso stehen.
    removed = _dilate_mask(removed, 2)
    # Die Schulterfassung gehört zum Rumpf; nur der bewegte Arm samt größerer
    # Schulterkappe wird ausgeschnitten.
    removed &= ~(socket_f | socket_b)
    # Der Rumpf entsteht durch Ausschneiden, nicht durch Füllen: Ein gefüllter
    # Armkanal würde die Gliedmaße als zweite Kopie im Torso belassen. Die
    # Schulterfassung bleibt stehen, der Rest zeigt beim Ausholen Hintergrund.
    body = _cut(image, ~removed)

    neck = box[1] + cfg["neck"] * (box[3] - box[1])
    hip = box[1] + cfg["hip"] * (box[3] - box[1])
    overlay = max(10, int((box[3] - box[1]) * 0.045))
    neck_cut = int(neck) + overlay
    hip_cut = int(hip)

    head = _band(body, 0, neck_cut + overlay)
    torso = _band(body, neck_cut - overlay, hip_cut + overlay)
    lower = _band(body, hip_cut - overlay, image.height)

    # Kleine Maskeninseln (Fellbüschel, Stofffetzen, Fingerspitzen) an die
    # Gliedmaße anschließen, damit beim Schwingen keine Einzelpixel fliegen.
    limb_f_mask = _drop_small_islands(
        _close_mask(arm_f | weapon_f | accessory | hand_f_shape, 1),
        anchors=joint_f | hand_f_disk | weapon_f | accessory | hand_f_shape,
    )
    if back_moves:
        limb_b_mask = _drop_small_islands(
            _close_mask(arm_b | weapon_b, 1),
            anchors=joint_b | hand_b_disk | weapon_b,
        )
    else:
        limb_b_mask = np.zeros_like(visible)
    parts: dict[str, Image.Image] = {
        "head": head,
        "torso": torso,
        "lower_full": lower,
        "arm_f": _cut(image, arm_f),
        "arm_b": _cut(image, arm_b),
        "weapon_f": _cut(image, weapon_f),
        "weapon_b": _cut(image, weapon_b),
        "accessory": _cut(image, accessory),
    }
    # Arm und Hand/Waffe bleiben getrennte Ebenen: Der Arm dreht um die
    # Schulter, die Waffe zusätzlich leicht um das Handgelenk. `limb_*` ist die
    # ruhende Vereinigung beider Ebenen (für den Fall ohne Waffe).
    parts["limb_f"] = _cut(image, limb_f_mask)
    parts["limb_b"] = _cut(image, limb_b_mask)
    # `hand_*` ist die Hand (und ggf. der gehaltene Gegenstand): Sie dreht um
    # das Handgelenk (`hand_f`/`hand_b`-Pivot), getrennt vom Arm um die
    # Schulter. Dadurch folgen Hand und Waffe der Winkelung des Handgelenks,
    # während der Oberarm unabhängig schwingt (siehe pose/hero_pose).
    parts["hand_f"] = _cut(image, weapon_f | accessory | hand_f_shape)
    parts["hand_b"] = _cut(image, weapon_b)
    # Sicherung gegen den alten Fehler: Der Rumpf darf die bewegte Gliedmaße
    # höchstens an der bewusst überlappenden Schulterfassung enthalten. Bei
    # einer vollständigen Kopie läge der Anteil nahe 100 %.
    body_alpha = alpha_mask(body)
    for name, limb_mask in (("limb_f", limb_f_mask), ("limb_b", limb_b_mask)):
        if not limb_mask.any():
            continue
        overlap = float((body_alpha & limb_mask).sum()) / float(limb_mask.sum())
        if overlap > 0.5:
            raise RuntimeError(
                f"{cfg.get('class_id', 'Rig')}/{name}: {overlap:.0%} der Gliedmaße "
                "steckt noch im Rumpf – Armmaske prüfen"
            )

    if cfg.get("split_legs", True) and "legs" not in cfg:
        # Beine links/rechts mit Überlappung; Robenträger bleiben ungeteilt.
        left = _band(lower, 0, image.height, 0, int(body_cx) + 3)
        right = _band(lower, 0, image.height, int(body_cx) - 3, image.width)
        parts["legs_l"] = left
        parts["legs_r"] = right
    elif "legs" in cfg:
        # Kreaturen mit eigenem Beinbereich (Wolf, Spinne, Drache): linke und
        # rechte Beingruppe bleiben getrennt, der Körper behält die Mitte.
        lx0, lx1, ly0, ly1 = cfg["legs"]
        lx0p = box[0] + lx0 * (box[2] - box[0])
        lx1p = box[0] + lx1 * (box[2] - box[0])
        ly0p = box[1] + ly0 * (box[3] - box[1])
        leg_region = polygon_mask(
            image.size,
            [(lx0p, ly0p), (lx1p, ly0p), (lx1p, image.height), (lx0p, image.height)],
        )
        left = _band(lower, 0, image.height, 0, int(body_cx) + 3)
        right = _band(lower, 0, image.height, int(body_cx) - 3, image.width)
        parts["legs_l"] = _cut(left, leg_region)
        parts["legs_r"] = _cut(right, leg_region)

    pivots = {
        "hip": (body_cx, hip),
        "neck": (body_cx, neck),
        "shoulder_f": shoulder_f,
        "hand_f": hand_f,
        "shoulder_b": shoulder_b,
        "hand_b": hand_b,
    }
    return Rig(image=image, box=box, cfg=cfg, parts=parts, pivots=pivots)


def _creature_rect(image: Image.Image, box, visible: np.ndarray, spec) -> np.ndarray:
    x0, x1, y0, y1 = spec
    points = _scaled_points(
        box,
        [(x0, y0), (x1, y0), (x1, y1), (x0, y1)],
    )
    return polygon_mask(image.size, points) & visible


def extract_creature_rig(image: Image.Image, cfg: dict) -> Rig:
    """Rig für Tiere, Spinnen, Drachen und Schleime.

    Diese Figuren haben keine menschlichen Schultern. Kopf, Beingruppen,
    Schwanz und Flügel werden über eigene Bereiche getrennt; der Körper bleibt
    als geschlossene Fläche stehen. So lässt sich jede Gruppe glaubwürdig
    bewegen, ohne die Silhouette in der Mitte zu zerschneiden.
    """
    box = image.getbbox()
    if not box:
        raise ValueError("leere Figur")
    visible = alpha_mask(image)
    body_cx = box[0] + cfg["body_cx"] * (box[2] - box[0])

    if "head_poly" in cfg:
        head = polygon_mask(image.size, _scaled_points(box, cfg["head_poly"])) & visible
    else:
        head = np.zeros_like(visible)
    legs = _creature_rect(image, box, visible, cfg["legs"]) if "legs" in cfg else np.zeros_like(visible)
    wings = _creature_rect(image, box, visible, cfg["wings"]) if "wings" in cfg else np.zeros_like(visible)

    # Der Kopf überlappt den Hals; die Beingruppen überlappen sich in der Mitte.
    legs_l = legs.copy()
    legs_r = legs.copy()
    legs_l[:, int(body_cx) + 4:] = False
    legs_r[:, : int(body_cx) - 4] = False

    removed = head | legs | wings
    # Wie bei den Helden wird nur ausgeschnitten. Eine aufgefüllte Körperfläche
    # unter Beinen und Kopf schimmert sonst als harte Naht durch, sobald sich
    # eine Gruppe bewegt.
    body = _cut(image, ~removed)

    parts: dict[str, Image.Image] = {
        "body": body,
        "head": _cut(image, head),
        "legs_l": _cut(image, legs_l),
        "legs_r": _cut(image, legs_r),
        "wings": _cut(image, wings),
    }

    def center(mask: np.ndarray) -> Point:
        ys, xs = np.nonzero(mask)
        if len(xs) == 0:
            return (body_cx, box[3])
        return (float(xs.mean()), float(ys.mean()))

    head_pivot = (center(head)[0], max(box[1] + 8, center(head)[1] + (box[3] - box[1]) * 0.03))
    if head.any():
        ys, xs = np.nonzero(head)
        head_pivot = (float((xs.min() + xs.max()) / 2), float(ys.max()) - 3)
    wing_pivot = (body_cx, box[1] + (box[3] - box[1]) * 0.45)
    if wings.any():
        ys, xs = np.nonzero(wings)
        wing_pivot = (float((xs.min() + xs.max()) / 2), float(ys.min()) + 6)

    pivots = {
        "head": head_pivot,
        "legs": (body_cx, box[1] + ((cfg["legs"][2] if "legs" in cfg else 0.6) * (box[3] - box[1]))),
        "wings": wing_pivot,
    }
    return Rig(image=image, box=box, cfg=cfg, parts=parts, pivots=pivots)


def _scale_about(image: Image.Image, sx: float, sy: float, pivot: Point) -> Image.Image:
    """Skaliert eine Ebene um einen festen Punkt, ohne die Leinwand zu ändern."""
    if abs(sx - 1) < 0.002 and abs(sy - 1) < 0.002:
        return image
    sw = max(1, int(round(image.width * sx)))
    sh = max(1, int(round(image.height * sy)))
    scaled = image.resize((sw, sh), Image.Resampling.BICUBIC)
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    out.alpha_composite(
        scaled,
        (int(round(pivot[0] * (1 - sx))), int(round(pivot[1] * (1 - sy)))),
    )
    return out


def creature_pose(cfg: dict, state: str, i: int, n: int) -> dict[str, float]:
    """Bewegungsablauf für Tiere und Nicht-Menschen."""
    u = i / max(1, n - 1)
    ph = 2 * math.pi * i / max(1, n)
    style = cfg.get("style", "quadruped")
    p = {
        "gdx": 0.0, "gdy": 0.0, "grot": 0.0, "pivot": 0.10,
        "sx": 1.0, "sy": 1.0,
        "h_rot": 0.0, "h_dx": 0.0, "h_dy": 0.0,
        "l_rot": 0.0, "l_dx": 0.0, "l_dy": 0.0,
        "r_rot": 0.0, "r_dx": 0.0, "r_dy": 0.0,
        "wing_rot": 0.0, "wing_dx": 0.0, "wing_dy": 0.0,
    }
    step = cfg.get("step", 4.0)
    if state in ("idle", "block", "victory"):
        breath = math.sin(ph)
        p["sy"] = 1 + (0.022 if state == "idle" else 0.03) * breath
        p["sx"] = 1 - 0.012 * breath
        p["gdy"] = -round(1.5 * (breath + 1) * 0.5, 1)
        p["h_rot"] = -2.2 * breath
        p["wing_rot"] = 5 * math.sin(ph - 0.5)
        if state == "block":
            p["sx"] = 1.04
            p["sy"] = 0.94
            p["h_rot"] = -6
        if state == "victory":
            p["gdy"] = -round(8 * abs(math.sin(ph)), 1)
            p["h_rot"] = -8
            p["wing_rot"] = 14 + 8 * math.sin(ph)
    elif state in ("walk", "run"):
        run = state == "run"
        s = math.sin(ph)
        amp = 2.0 if run else 1.35
        p["gdy"] = -round((3.4 if not run else 5.2) * abs(s), 1)
        p["sx"] = 1 + 0.015 * math.sin(ph * 2)
        p["sy"] = 1 - 0.012 * math.sin(ph * 2)
        p["l_dy"] = -round(step * amp * max(0.0, s), 1)
        p["r_dy"] = -round(step * amp * max(0.0, -s), 1)
        p["l_dx"] = round((2.4 if not run else 4.0) * s, 1)
        p["r_dx"] = round(-(2.4 if not run else 4.0) * s, 1)
        p["h_rot"] = (-2.0 if not run else -5.0) - 2.5 * math.sin(ph * 2)
        p["wing_rot"] = (6 if not run else 12) * math.sin(ph)
    elif state in ("attack", "ultimate", "cast"):
        if state == "attack":
            lunge = _sample([(0, 0), (0.18, -2), (0.34, 10), (0.48, 18), (0.64, 9), (1, 0)], u)
            p["gdx"] = -lunge
            p["gdy"] = -_sample([(0, 0), (0.3, 2), (0.5, -3), (0.7, 1), (1, 0)], u)
            p["h_rot"] = _sample([(0, 0), (0.2, -8), (0.36, 12), (0.5, 20), (0.7, 6), (1, 0)], u)
            p["h_dy"] = _sample([(0, 0), (0.3, -2), (0.48, 4), (1, 0)], u)
            p["wing_rot"] = _sample([(0, 0), (0.25, 18), (0.45, -10), (1, 0)], u)
            p["sx"] = _sample([(0, 1), (0.35, 1.05), (0.5, 1.1), (0.7, 1.02), (1, 1)], u)
            p["sy"] = _sample([(0, 1), (0.35, 0.94), (0.5, 0.92), (0.7, 0.99), (1, 1)], u)

        elif state == "ultimate":
            p["gdx"] = -_sample([(0, 0), (0.18, -10), (0.38, 14), (0.52, 26), (0.7, 10), (1, 0)], u)
            p["gdy"] = -_sample([(0, 0), (0.2, -14), (0.4, -20), (0.55, -4), (1, 0)], u)
            p["h_rot"] = _sample([(0, 0), (0.2, -20), (0.4, 6), (0.55, 22), (0.75, 8), (1, 0)], u)
            p["wing_rot"] = _sample([(0, 0), (0.2, 34), (0.35, 48), (0.55, 22), (0.75, 8), (1, 0)], u)
            p["sx"] = _sample([(0, 1), (0.3, 0.93), (0.45, 1.14), (0.65, 1.04), (1, 1)], u)
            p["sy"] = _sample([(0, 1), (0.3, 1.08), (0.45, 0.9), (0.65, 0.98), (1, 1)], u)

        else:
            lift = _sample([(0, 0), (0.2, 0.5), (0.4, 1), (0.62, 0.82), (0.8, 0.28), (1, 0)], u)
            p["gdy"] = -round(8 * lift, 1)
            p["gdx"] = -3 * lift
            p["h_rot"] = -13 * lift
            p["wing_rot"] = 24 * lift
            p["sy"] = 1 + 0.03 * lift
    elif state == "hit":
        p["gdx"] = _sample([(0, 9), (0.4, 4), (1, 0)], u)
        p["grot"] = _sample([(0, -7), (0.4, 3), (1, 0)], u)
        p["h_rot"] = _sample([(0, -12), (0.45, 6), (1, 0)], u)
        p["wing_rot"] = _sample([(0, 20), (0.5, -6), (1, 0)], u)
    elif state == "dodge":
        p["gdx"] = _sample([(0, 0), (0.35, 16), (0.65, 22), (1, 0)], u)
        p["sx"] = _sample([(0, 1), (0.35, 1.06), (0.7, 0.98), (1, 1)], u)
        p["grot"] = _sample([(0, 0), (0.4, 6), (0.7, 3), (1, 0)], u)
    elif state == "death":
        f = _smooth(u)
        p["grot"] = -78 * f
        p["gdy"] = -round(2 * f, 1)
        p["pivot"] = 0.12
        p["h_rot"] = -12 * f
        p["wing_rot"] = -12 * f
        p["sx"] = 1 - 0.05 * f
    if style == "brute":
        p["gdx"] *= 0.72
        p["gdy"] *= 0.72
        p["h_rot"] *= 0.72
    if style == "slime":
        p["sx"] = 1 + (p["sx"] - 1) * 2.6
        p["sy"] = 1 + (p["sy"] - 1) * 2.6
        p["gdy"] *= 0.6
    if state not in ("death", "victory"):
        p["h_rot"] += cfg.get("head_bias", 0.0)
    return p


def render_creature_frame(rig: Rig, state: str, i: int, n: int) -> Image.Image:
    p = creature_pose(rig.cfg, state, i, n)
    box = rig.box
    body_cx = box[0] + rig.cfg["body_cx"] * (box[2] - box[0])
    feet = (body_cx, box[3])

    body = rig.parts["body"]

    head = rotate_about(rig.parts["head"], p["h_rot"], rig.pivots["head"])
    head = translate(head, p["h_dx"], p["h_dy"])
    legs_l = rotate_about(rig.parts["legs_l"], p["l_rot"], rig.pivots["legs"])
    legs_r = rotate_about(rig.parts["legs_r"], p["r_rot"], rig.pivots["legs"])
    legs_l = translate(legs_l, p["l_dx"], p["l_dy"])
    legs_r = translate(legs_r, p["r_dx"], p["r_dy"])
    wings = rotate_about(rig.parts["wings"], p["wing_rot"], rig.pivots["wings"])
    wings = translate(wings, p["wing_dx"], p["wing_dy"])

    frame = compose(
        [wings, legs_l, legs_r, body, head],
        rig.image.size,
    )
    # Die Stauchung gilt für die ganze Figur. Nur den Körper zu skalieren ließ
    # an der Beinnaht eine harte Kante entstehen.
    if p["sx"] != 1 or p["sy"] != 1:
        frame = _scale_about(frame, p["sx"], p["sy"], feet)
    if p["grot"]:
        pivot_y = box[3] - p["pivot"] * rig.height
        frame = rotate_about(frame, p["grot"], (body_cx, pivot_y))
    frame = translate(frame, p["gdx"], p["gdy"])
    return frame


def render_rig_frame(rig: Rig, state: str, i: int, n: int) -> Image.Image:
    """Dispatch: menschliche Rigs und Kreaturen-Rigs."""
    if "body" in rig.parts and "shoulder_f" not in rig.cfg:
        return render_creature_frame(rig, state, i, n)
    return render_hero_frame(rig, state, i, n)


def _band(
    image: Image.Image,
    y0: int,
    y1: int,
    x0: int = 0,
    x1: int | None = None,
) -> Image.Image:
    x1 = image.width if x1 is None else x1
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    y0 = max(0, y0)
    y1 = min(image.height, y1)
    if y1 > y0 and x1 > x0:
        out.paste(image.crop((x0, y0, x1, y1)), (x0, y0))
    return out


# --------------------------------------------------------------------------- #
# Transformationen
# --------------------------------------------------------------------------- #

def rotate_about(image: Image.Image, angle: float, pivot: Point) -> Image.Image:
    if abs(angle) < 0.03:
        return image
    return image.rotate(
        -angle,
        resample=Image.Resampling.BICUBIC,
        center=(pivot[0], pivot[1]),
        fillcolor=(0, 0, 0, 0),
    )


def translate(image: Image.Image, dx: float, dy: float) -> Image.Image:
    if abs(dx) < 0.5 and abs(dy) < 0.5:
        return image
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    out.alpha_composite(image, (int(round(dx)), int(round(dy))))
    return out


def transformed_point(point: Point, pivot: Point, angle: float) -> Point:
    a = math.radians(angle)
    x, y = point[0] - pivot[0], point[1] - pivot[1]
    return (
        pivot[0] + x * math.cos(a) - y * math.sin(a),
        pivot[1] + x * math.sin(a) + y * math.cos(a),
    )


def compose(parts: Iterable[Image.Image], size: tuple[int, int]) -> Image.Image:
    out = Image.new("RGBA", size, (0, 0, 0, 0))
    for part in parts:
        out.alpha_composite(part)
    return out


# --------------------------------------------------------------------------- #
# Posen
# --------------------------------------------------------------------------- #

def _smooth(t: float) -> float:
    return t * t * (3 - 2 * t)


def _sample(keys: list[tuple[float, float]], t: float) -> float:
    if t <= keys[0][0]:
        return keys[0][1]
    for (a, av), (b, bv) in zip(keys, keys[1:]):
        if t <= b:
            p = _smooth((t - a) / max(0.0001, b - a))
            return av + (bv - av) * p
    return keys[-1][1]


def hero_pose(cfg: dict, state: str, i: int, n: int) -> dict[str, float]:
    u = i / max(1, n - 1)
    ph = 2 * math.pi * i / max(1, n)
    p = {
        "gdx": 0.0, "gdy": 0.0, "grot": 0.0, "pivot": 0.0,
        "t_rot": -4.0, "t_dx": 0.0, "t_dy": 0.0,
        "h_rot": 0.0, "h_dx": 0.0, "h_dy": 0.0,
        "l_dx": 0.0, "l_dy": 0.0, "r_dx": 0.0, "r_dy": 0.0,
        "af_rot": 0.0, "af_dx": 0.0, "af_dy": 0.0,
        "ab_rot": 0.0, "ab_dx": 0.0, "ab_dy": 0.0,
        "wf_rot": 0.0, "wf_dx": 0.0, "wf_dy": 0.0,
        "wb_rot": 0.0, "wb_dx": 0.0, "wb_dy": 0.0,
        "sh_rot": 0.0, "sh_dx": 0.0, "sh_dy": 0.0,
    }
    step = cfg.get("step", 4.0)
    style = cfg.get("attack", "swing")
    head_bias = cfg.get("head_bias", -6.0)

    if state == "idle":
        breath = math.sin(ph)
        p["gdy"] = -round(2.4 * (breath + 1) * 0.5, 1)
        p["t_rot"] = -4.5 + 2.0 * breath
        p["h_rot"] = -2.6 * breath
        p["t_dy"] = -round(1.6 * breath, 1)
        p["af_rot"] = 1.1 * breath
        p["ab_rot"] = -0.8 * breath
        p["wf_rot"] = -0.6 * breath
        p["sh_rot"] = 0.5 * breath
        p["l_dy"] = -round(max(0.0, breath) * 1.2, 1)
        p["r_dy"] = -round(max(0.0, -breath) * 1.2, 1)
    elif state in ("walk", "run"):
        run = state == "run"
        s = math.sin(ph)
        amp = 1.0 if not run else 1.35
        p["gdy"] = -round((3.0 if not run else 4.8) * abs(s), 1)
        p["l_dy"] = -round(step * (1.4 if not run else 2.0) * max(0.0, s), 1)
        p["r_dy"] = -round(step * (1.4 if not run else 2.0) * max(0.0, -s), 1)
        p["l_dx"] = round((1.8 if not run else 3.2) * s, 1)
        p["r_dx"] = round(-(1.8 if not run else 3.2) * s, 1)
        p["t_rot"] = (-5.0 if not run else -16.0) - (2.8 if not run else 4.8) * math.sin(ph * 2)
        p["h_rot"] = (-3.0 if not run else -8.0) - (2.4 if not run else 3.2) * math.sin(ph * 2)
        p["grot"] = (-2.0 if not run else -7.0)
        p["gdx"] = (-2.0 if not run else -4.0)
        # Arme schwingen gegen die Beine; die Waffe folgt mit einem Frame Verzug.
        p["af_rot"] = -12.0 * s * amp
        p["ab_rot"] = 9.0 * s * amp
        p["wf_rot"] = -4.0 * math.sin(ph - 0.7) * amp
        p["wb_rot"] = 3.0 * math.sin(ph - 0.9) * amp
        p["sh_rot"] = -2.0 * s
    elif state in ("attack", "ultimate"):
        if state == "attack":
            arm = _sample(
                [(0, 0), (0.10, -18), (0.24, -42), (0.36, 48), (0.48, 70), (0.60, 38), (0.78, 10), (1, 0)],
                u,
            )
            torso = _sample([(0, -4), (0.12, -8), (0.28, -15), (0.42, 12), (0.55, 16), (0.72, 6), (1, -4)], u)
            body = _sample([(0, 0), (0.18, -2), (0.34, -4), (0.48, 7), (0.62, 4), (1, 0)], u)
            weapon = arm * cfg.get("weapon_extra", 0.6)
            if style in ("thrust",):
                arm = _sample([(0, 0), (0.14, -8), (0.30, 30), (0.46, 55), (0.62, 38), (0.80, 8), (1, 0)], u)
                torso = _sample([(0, -4), (0.2, -9), (0.4, 7), (0.58, 10), (0.78, 2), (1, -4)], u)
                weapon = _sample([(0, 0), (0.18, -10), (0.42, 12), (0.62, 20), (0.8, 4), (1, 0)], u)
            elif style == "draw":
                arm = _sample([(0, 0), (0.12, 8), (0.28, 20), (0.44, 28), (0.58, 10), (0.8, 2), (1, 0)], u)
                weapon = _sample([(0, 0), (0.18, -4), (0.4, -8), (0.58, 4), (0.78, 2), (1, 0)], u)
                p["ab_rot"] = _sample([(0, 0), (0.2, -18), (0.4, -32), (0.55, 12), (0.72, 4), (1, 0)], u)
            elif style == "dual":
                p["ab_rot"] = _sample([(0, 0), (0.10, 12), (0.24, 32), (0.36, -38), (0.48, -56), (0.62, -28), (0.8, -4), (1, 0)], u)
                p["wb_rot"] = p["ab_rot"] * cfg.get("weapon_extra", 0.7) * 0.72
        else:
            arm = _sample([(0, 0), (0.12, -12), (0.26, 40), (0.42, 92), (0.56, 78), (0.72, 42), (1, 0)], u)
            torso = _sample([(0, -4), (0.16, -12), (0.34, -18), (0.48, 10), (0.64, 8), (0.82, 2), (1, -4)], u)
            body = _sample([(0, 0), (0.16, -4), (0.38, -8), (0.52, 8), (0.68, 5), (1, 0)], u)
            weapon = _sample([(0, 0), (0.18, 12), (0.38, 30), (0.52, 18), (0.72, 4), (1, 0)], u)
            p["ab_rot"] = _sample([(0, 0), (0.18, 18), (0.32, 58), (0.48, 70), (0.64, 38), (1, 0)], u)
            p["wb_rot"] = -p["ab_rot"] * 0.35
        p["t_rot"] = torso
        p["af_rot"] = arm
        p["wf_rot"] = weapon
        p["grot"] = body
        p["gdx"] = _sample([(0, 0), (0.2, -1), (0.38, -3), (0.52, 7), (0.68, 3), (1, 0)], u)
        p["h_rot"] = -torso * 0.18
        p["sh_rot"] = _sample([(0, 0), (0.2, 4), (0.42, 12), (0.58, 6), (1, 0)], u)
    elif state == "cast":
        lift = _sample([(0, 0), (0.18, 0.4), (0.38, 1), (0.58, 0.86), (0.78, 0.3), (1, 0)], u)
        p["gdy"] = -round(7 * lift, 1)
        p["t_rot"] = -12 * lift
        p["h_rot"] = -9 * lift
        p["t_dy"] = -round(3 * lift, 1)
        p["grot"] = -2.5 * lift
        p["af_rot"] = 58 * lift
        p["wf_rot"] = 14 * lift if style == "thrust" else 20 * lift
        p["ab_rot"] = -22 * lift
        p["sh_rot"] = -5 * lift
        p["l_dy"] = -round(1.6 * lift, 1)
        p["r_dy"] = -round(1.6 * lift, 1)
    elif state == "hit":
        p["gdx"] = _sample([(0, 15), (0.4, 8), (1, 0)], u)
        p["grot"] = _sample([(0, 7), (0.4, -3), (1, 0)], u)
        p["t_rot"] = _sample([(0, 11), (0.45, -7), (1, 0)], u)
        p["h_rot"] = _sample([(0, 8), (0.5, -4), (1, 0)], u)
        p["af_rot"] = _sample([(0, -12), (0.4, 6), (1, 0)], u)
        p["ab_rot"] = _sample([(0, 10), (0.5, -5), (1, 0)], u)
        p["wf_rot"] = _sample([(0, -18), (0.5, 10), (1, 0)], u)
    elif state == "dodge":
        p["gdx"] = _sample([(0, 0), (0.4, 18), (0.7, 22), (1, 0)], u)
        p["grot"] = _sample([(0, 0), (0.4, 8), (0.7, 5), (1, 0)], u)
        p["t_rot"] = _sample([(0, -4), (0.4, -10), (1, -4)], u)
        p["af_rot"] = _sample([(0, 0), (0.4, -18), (1, 0)], u)
        p["ab_rot"] = _sample([(0, 0), (0.4, 15), (1, 0)], u)
        p["wf_rot"] = _sample([(0, 0), (0.4, -12), (1, 0)], u)
        p["l_dx"] = _sample([(0, 0), (0.4, 7), (1, 0)], u)
    elif state == "block":
        p["gdy"] = _sample([(0, 0), (0.5, 3), (1, 1)], u)
        p["t_rot"] = _sample([(0, -4), (0.5, -9), (1, -5)], u)
        p["t_dx"] = _sample([(0, 0), (0.5, -3), (1, -2)], u)
        p["grot"] = _sample([(0, 0), (0.5, -3), (1, -2)], u)
        p["h_rot"] = -4
        p["af_rot"] = _sample([(0, 0), (0.5, -24), (1, -18)], u)
        p["ab_rot"] = _sample([(0, 0), (0.5, 28), (1, 22)], u)
        p["sh_rot"] = _sample([(0, 0), (0.5, 18), (1, 14)], u)
        p["wf_rot"] = _sample([(0, 0), (0.5, -12), (1, -8)], u)
    elif state == "death":
        f = _smooth(u)
        p["grot"] = -84 * f
        p["pivot"] = 0.16
        p["gdy"] = -round(2 * f, 1)
        p["t_rot"] = -8 * f
        p["h_rot"] = -10 * f
        p["af_rot"] = -18 * f
        p["ab_rot"] = 22 * f
        p["wf_rot"] = 16 * f
        p["l_dx"] = round(-4 * f, 1)
        p["r_dx"] = round(-2 * f, 1)
    elif state == "victory":
        hop_t = (i % max(1, n - 1)) / max(1, n - 1)
        hop = -10 * math.sin(hop_t * math.pi)
        p["gdy"] = round(hop, 1)
        p["grot"] = -4.0
        p["t_rot"] = -8.0
        p["h_rot"] = -6.0
        p["af_rot"] = 48.0
        p["ab_rot"] = 42.0
        p["wf_rot"] = 28.0
        p["wb_rot"] = 20.0
        p["l_dy"] = -round(max(0.0, -hop) * 0.3, 1)
        p["r_dy"] = p["l_dy"]
        p["sh_rot"] = 8.0

    if state not in ("death", "victory"):
        p["h_rot"] += head_bias
    # Einzelne Klassen halten ihre Waffenhand ruhiger (z. B. die Heilerin T4,
    # deren Stab sonst quer über das Gesicht schwingt). Der freie Arm bewegt
    # sich weiterhin voll; Arm und Hand bleiben getrennte Ebenen.
    arm_scale = cfg.get("front_arm_scale", 1.0)
    if arm_scale != 1.0:
        p["af_rot"] *= arm_scale
        p["wf_rot"] *= arm_scale
        p["af_dx"] *= arm_scale
        p["af_dy"] *= arm_scale
    return p


def hero_limb_layers(
    rig: Rig,
    side: str,
    angle: float,
    wrist: float,
    shoulder: Point,
    hand: Point,
) -> tuple[Image.Image, Image.Image]:
    """Arm und Hand/Waffe als zwei Ebenen, gemeinsam um die Schulter gedreht.

    Die Waffe bekommt zusätzlich eine kleine Drehung um das transformierte
    Handgelenk. Beide Ebenen bleiben an derselben Handposition verankert; die
    Prüfung in `tools/check_sprite_ownership.py` verlangt, dass sie sich
    berühren.
    """
    arm = rotate_about(rig.parts[f"arm_{side}"], angle, shoulder)
    held = rotate_about(rig.parts[f"hand_{side}"], angle, shoulder)
    held = rotate_about(held, wrist, transformed_point(hand, shoulder, angle))
    return arm, held


def render_hero_frame(rig: Rig, state: str, i: int, n: int) -> Image.Image:
    """Baut einen Heldenframe aus den Ebenen und Gelenktransformationen."""
    p = hero_pose(rig.cfg, state, i, n)
    cfg = rig.cfg
    hip = rig.pivots["hip"]
    neck = rig.pivots["neck"]
    shoulder_f = rig.pivots["shoulder_f"]
    hand_f = rig.pivots["hand_f"]
    shoulder_b = rig.pivots["shoulder_b"]
    hand_b = rig.pivots["hand_b"]

    def torso_group(layer: Image.Image) -> Image.Image:
        layer = rotate_about(layer, p["t_rot"], hip)
        return translate(layer, p["t_dx"], p["t_dy"])

    # Beim Laufen/Gehen schwingen die Beine einzeln. In Kampfposen bleibt das
    # Becken geschlossen; sonst könnte die Hüfte bei starker Torsodrehung
    # aufreißen. Die Beinbewegung übernimmt dort die Körperdrehung.
    lower = rig.parts["lower_full"]
    if state in ("walk", "run", "idle") and "legs_l" in rig.parts:
        left = translate(rig.parts["legs_l"], p["l_dx"], p["l_dy"])
        right = translate(rig.parts["legs_r"], p["r_dx"], p["r_dy"])
        lower = compose([left, right], rig.image.size)
    elif cfg.get("split_legs", True) is False:
        lower = rotate_about(lower, p["t_rot"], hip)
        lower = translate(lower, p["t_dx"], 0)

    # Arm und Waffe drehen getrennt: Der Arm folgt der Schulter, die Waffe
    # zusätzlich dem Handgelenk. So bleibt die Klinge beim Ausholen nicht
    # starr am Unterarm kleben.
    arm_f, held_f = hero_limb_layers(
        rig, "f", p["af_rot"], p["wf_rot"] * 0.10, shoulder_f, hand_f
    )
    arm_b, held_b = hero_limb_layers(
        rig, "b", p["ab_rot"], p["wb_rot"] * 0.10, shoulder_b, hand_b
    )
    limb_f = compose([arm_f, held_f], rig.image.size)
    limb_f = translate(limb_f, p["af_dx"], p["af_dy"])
    limb_b = compose([arm_b, held_b], rig.image.size)
    limb_b = translate(limb_b, p["ab_dx"], p["ab_dy"])

    torso = torso_group(rig.parts["torso"])
    head = rotate_about(rig.parts["head"], p["h_rot"], neck)
    head = translate(head, p["h_dx"], p["h_dy"])
    head = torso_group(head)

    # Der hintere Arm liegt hinter dem Torso und folgt dessen Drehung. Der
    # vordere Arm bleibt am festen Schulterpunkt; die mitwandernde Schulterkappe
    # deckt das Gelenk, ohne den Rumpf unter der Waffe wegzuziehen.
    back_layers = [lower, torso_group(limb_b)]
    # Eine ruhende Rumpfkopie hinter dem gedrehten Torso füllt die Fläche, die
    # der Rumpf beim Ausholen verlässt. Sonst klafft an der Flanke ein Loch,
    # durch das der Hintergrund sichtbar wird.
    front_layers = [rig.parts["torso"], torso, head, limb_f]
    frame = compose(back_layers + front_layers, rig.image.size)

    if p["grot"]:
        pivot_y = rig.box[3] - p["pivot"] * rig.height
        frame = rotate_about(frame, p["grot"], (rig.pivots["hip"][0], pivot_y))
    frame = translate(frame, p["gdx"], p["gdy"])
    return frame
