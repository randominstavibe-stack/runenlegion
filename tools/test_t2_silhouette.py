"""Unit-Tests für die Ankerableitung und den T2-Art-Pass.

Die Tests lesen die gesicherten Quellen unter `artifacts/sprite-src/t2-bases`.
Sie schreiben keine Assets und laufen in wenigen Sekunden.
"""
from __future__ import annotations

import os
import sys
import unittest
from collections import deque

import numpy as np
from PIL import Image, ImageDraw

TOOLS = os.path.dirname(os.path.abspath(__file__))
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

import build_t2_silhouette as t2  # noqa: E402


class T2SilhouetteTest(unittest.TestCase):
    def test_every_class_has_eight_unique_bound_anchors(self) -> None:
        for class_id in t2.CLASS_ORDER:
            with self.subTest(class_id=class_id):
                source = Image.open(t2.source_path(class_id)).convert("RGBA")
                rig = t2.extract_rig(source, t2.HERO_CFG[class_id])
                feature = t2.FEATURES[class_id]
                mask = t2.feature_mask(rig, feature)
                anchors = t2._ordered_anchors(mask, source, rig, feature)
                self.assertEqual(len(anchors), 8)
                self.assertEqual(
                    len({(anchor["x"], anchor["y"]) for anchor in anchors}), 8
                )
                for anchor in anchors:
                    self.assertIn(anchor["layer"], feature.layers)
                    layer = t2.alpha_mask(rig.parts[anchor["layer"]])
                    x, y = anchor["x"], anchor["y"]
                    self.assertTrue(layer[max(0, y - 1) : y + 2, max(0, x - 1) : x + 2].any())
                    self.assertGreaterEqual(anchor["nx"], 0.0)
                    self.assertLessEqual(anchor["nx"], 1.0)
                    self.assertGreaterEqual(anchor["ny"], 0.0)
                    self.assertLessEqual(anchor["ny"], 1.0)

    def test_anchors_lie_on_primary_components_not_detached_vfx(self) -> None:
        """Unabhängige Komponentenprüfung: keine Funken, Schleier oder Flammen."""
        for class_id in t2.CLASS_ORDER:
            with self.subTest(class_id=class_id):
                source = Image.open(t2.source_path(class_id)).convert("RGBA")
                rig = t2.extract_rig(source, t2.HERO_CFG[class_id])
                feature = t2.FEATURES[class_id]
                mask = t2.feature_mask(rig, feature)
                anchors = t2._ordered_anchors(mask, source, rig, feature)
                largest = max(_component_areas(mask))
                minimum = max(24, int(largest * 0.20))
                rgb = np.array(source)[:, :, :3].astype(int)
                allowed = None
                if class_id == "assassin":
                    # Absichtlich eigenständige Kopie der beiden Klingenpolygone:
                    # eine Verbreiterung der Produktionsmaske muss hier auffallen.
                    allowed = Image.new("L", (mask.shape[1], mask.shape[0]), 0)
                    allowed_draw = ImageDraw.Draw(allowed)
                    for polygon in (
                        [(16, 63), (25, 66), (52, 103), (58, 116), (51, 122), (40, 114), (18, 82)],
                        [(168, 145), (183, 145), (213, 196), (211, 203), (198, 204), (167, 161)],
                    ):
                        allowed_draw.polygon(polygon, fill=255)
                for anchor in anchors:
                    area = _component_area(mask, anchor["x"], anchor["y"])
                    self.assertGreaterEqual(
                        area,
                        minimum,
                        f"{class_id}: Anker {anchor['index']} liegt auf einer "
                        f"abgelösten Insel ({area} px < {minimum} px)",
                    )
                    if allowed is not None:
                        self.assertGreater(
                            allowed.getpixel((anchor["x"], anchor["y"])),
                            0,
                            f"assassin: Anker {anchor['index']} liegt außerhalb "
                            "der beiden Klingenpolygone",
                        )
                    r, g, b = rgb[anchor["y"], anchor["x"]]
                    if class_id == "summoner":
                        self.assertFalse(
                            g > r + 20 and b > r + 10,
                            f"summoner: Anker {anchor['index']} liegt auf einer "
                            "türkisfarbenen Flamme",
                        )
                    # Die Rückhandklinge des Assassinen ist selbst violett;
                    # ihre Zugehörigkeit sichern die beiden Klingenpolygone.
                    # Beim Beschwörer ist Türkis dagegen eindeutig die Flamme.


    def test_art_pass_preserves_alpha_and_rig_layers(self) -> None:
        for class_id in t2.CLASS_ORDER:
            with self.subTest(class_id=class_id):
                source = Image.open(t2.source_path(class_id)).convert("RGBA")
                rig, anchors, art = t2.derive_class(class_id, source)
                source_rgba = np.array(source)
                art_rgba = np.array(art)
                self.assertTrue(
                    np.array_equal(source_rgba[:, :, 3], art_rgba[:, :, 3])
                )
                changed = int(
                    (source_rgba[:, :, :3] != art_rgba[:, :, :3]).any(axis=2).sum()
                )
                self.assertGreater(changed, 150)
                if class_id == "summoner":
                    # Die obere Flamme liegt oberhalb des Stabpolygons und darf
                    # auch vom Art-Pass nicht berührt werden.
                    top_flame = (slice(18, 30), slice(10, 25))
                    self.assertTrue(
                        np.array_equal(
                            source_rgba[top_flame][:, :, :3],
                            art_rgba[top_flame][:, :, :3],
                        )
                    )
                painted_rig = t2.extract_rig(art, t2.HERO_CFG[class_id])
                for anchor in anchors:
                    layer = t2.alpha_mask(painted_rig.parts[anchor["layer"]])
                    x, y = anchor["x"], anchor["y"]
                    self.assertTrue(layer[max(0, y - 1) : y + 2, max(0, x - 1) : x + 2].any())


def _component_areas(mask: np.ndarray) -> list[int]:
    """Flächen aller 8-fach zusammenhängenden Komponenten."""
    remaining = mask.copy()
    height, width = mask.shape
    areas: list[int] = []
    while remaining.any():
        y, x = map(int, np.argwhere(remaining)[0])
        queue: deque[tuple[int, int]] = deque([(y, x)])
        remaining[y, x] = False
        area = 0
        while queue:
            cy, cx = queue.popleft()
            area += 1
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < height and 0 <= nx < width and remaining[ny, nx]:
                        remaining[ny, nx] = False
                        queue.append((ny, nx))
        areas.append(area)
    return areas


def _component_area(mask: np.ndarray, x: int, y: int) -> int:
    """Fläche der 8-fach zusammenhängenden Komponente an (x, y)."""
    if not (0 <= y < mask.shape[0] and 0 <= x < mask.shape[1] and mask[y, x]):
        return 0
    height, width = mask.shape
    seen = np.zeros_like(mask)
    queue: deque[tuple[int, int]] = deque([(y, x)])
    seen[y, x] = True
    area = 0
    while queue:
        cy, cx = queue.popleft()
        area += 1
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ny, nx = cy + dy, cx + dx
                if (
                    0 <= ny < height
                    and 0 <= nx < width
                    and mask[ny, nx]
                    and not seen[ny, nx]
                ):
                    seen[ny, nx] = True
                    queue.append((ny, nx))
    return area


if __name__ == "__main__":
    unittest.main()
