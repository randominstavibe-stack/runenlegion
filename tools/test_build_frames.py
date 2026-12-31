"""Schnelle Unit-Tests für die Orchestrierung des Frame-Bakers.

Der eigentliche Bildinhalt wird von der Ownership-Prüfung und den
Asset-Tests abgedeckt. Hier geht es nur um die teure Invariante des Bakers:
Jeder Frame wird genau einmal gerendert und die gespeicherte BBox wird später
für den gemeinsamen Ausschnitt wiederverwendet.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from types import SimpleNamespace
from unittest import mock

from PIL import Image

# `python -m unittest discover -s tools` legt das Startverzeichnis nicht in
# jedem Fall auf sys.path; der Baker importiert `sprite_rig` aus tools/.
TOOLS = os.path.dirname(os.path.abspath(__file__))
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

import build_frames as bf  # noqa: E402


class RenderOnceTest(unittest.TestCase):
    def test_every_frame_is_rendered_once_and_bounds_reuse_the_bboxes(self) -> None:
        calls: list[tuple[str, int]] = []

        def fake_render(rig, state: str, index: int, count: int) -> Image.Image:
            calls.append((state, index))
            image = Image.new("RGBA", (400, 400), (0, 0, 0, 0))
            image.putpixel((200, 200), (255, 0, 0, 255))
            return image

        with mock.patch.object(bf, "render_rig_frame", side_effect=fake_render):
            rendered = bf._render_frames(None)

        expected = [
            (state, index)
            for state, count in bf.FRAMES.items()
            for index in range(count)
        ]
        self.assertEqual(len(calls), bf.FRAME_COUNT)
        self.assertEqual(calls, expected)
        self.assertEqual(len(rendered), bf.FRAME_COUNT)
        self.assertEqual(
            len({(frame.state, frame.index) for frame in rendered}),
            bf.FRAME_COUNT,
        )
        self.assertTrue(all(frame.png for frame in rendered))
        self.assertTrue(all(frame.bbox == (200, 200, 201, 201) for frame in rendered))

        # `_bounds` darf den Rig nicht erneut laufen lassen. Der Fake-Rig hat
        # nur die Felder, die der Ausschnitt wirklich liest.
        fake_rig = SimpleNamespace(
            image=Image.new("RGBA", (400, 400), (0, 0, 0, 0)),
            box=(100, 100, 300, 300),
            cfg={"body_cx": 0.5},
        )
        bounds = bf._bounds(fake_rig, rendered)
        self.assertEqual(bounds, (110, 184, 180, 120))
        self.assertEqual(len(calls), bf.FRAME_COUNT)

    def test_single_target_manifest_merge_keeps_other_entries(self) -> None:
        target = bf.build_hero("warrior", 1)
        target.canvas = (445, 267)
        with tempfile.TemporaryDirectory() as temporary:
            characters = os.path.join(temporary, "characters")
            enemies = os.path.join(temporary, "enemies")
            os.makedirs(characters)
            os.makedirs(enemies)
            classes_path = os.path.join(characters, "anim_frames.json")
            with open(classes_path, "w", encoding="utf-8") as handle:
                json.dump(
                    {
                        "frames": bf.FRAMES,
                        "classes": [
                            {"classId": "warrior", "tier": 1, "canvas": [0, 0]},
                            {"classId": "warrior", "tier": 2, "canvas": [1, 1]},
                            {"classId": "mage", "tier": 1, "canvas": [2, 2]},
                        ],
                    },
                    handle,
                )
            with open(os.path.join(enemies, "anim_frames.json"), "w", encoding="utf-8") as handle:
                json.dump(
                    {
                        "frames": bf.FRAMES,
                        "enemies": [{"kind": "goblin", "canvas": [9, 9]}],
                    },
                    handle,
                )
            sprite_manifest = os.path.join(temporary, "spriteManifest.json")
            with open(sprite_manifest, "w", encoding="utf-8") as handle:
                json.dump(
                    {
                        "version": 1,
                        "frames": bf.FRAMES,
                        "targets": [
                            {"id": "warrior_t2", "marker": "keep"},
                            {"id": "mage_t1", "marker": "keep"},
                        ],
                    },
                    handle,
                )
            with mock.patch.object(bf, "CHARACTERS", characters), mock.patch.object(
                bf, "ENEMIES", enemies
            ), mock.patch.object(bf, "SPRITE_MANIFEST_JSON", sprite_manifest):
                bf.update_manifests([target], [])

            with open(classes_path, encoding="utf-8") as handle:
                merged = json.load(handle)
            self.assertEqual(len(merged["classes"]), 3)
            warrior_t1 = [
                entry
                for entry in merged["classes"]
                if entry["classId"] == "warrior" and entry["tier"] == 1
            ]
            self.assertEqual(len(warrior_t1), 1)
            self.assertEqual(warrior_t1[0]["canvas"], [445, 267])
            self.assertTrue(
                any(
                    entry["classId"] == "warrior" and entry["tier"] == 2
                    for entry in merged["classes"]
                )
            )
            with open(sprite_manifest, encoding="utf-8") as handle:
                manifest = json.load(handle)
            self.assertEqual(len(manifest["targets"]), 3)
            entries = {entry["id"]: entry for entry in manifest["targets"]}
            self.assertEqual(entries["warrior_t2"]["marker"], "keep")
            self.assertEqual(entries["warrior_t1"]["canvas"], [445, 267])

    def test_cache_key_changes_with_base_file(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            base = os.path.join(temporary, "base.png")
            with open(base, "wb") as handle:
                handle.write(b"first")
            target = bf.Target(
                kind="warrior",
                label="test",
                base=base,
                out_dir=temporary,
                prefix="test_t1",
                cfg={"body_cx": 0.5},
                role="hero",
            )
            first = bf.target_fingerprint(target)
            with open(base, "wb") as handle:
                handle.write(b"second")
            self.assertNotEqual(first, bf.target_fingerprint(target))
            self.assertFalse(
                bf.cache_is_valid(
                    target,
                    {"fingerprint": first, "canvas": [1, 1], "frames": {}},
                    first,
                )
            )

    def test_cache_rejects_extra_files_and_wrong_dimensions(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            target = bf.Target(
                kind="warrior",
                label="test",
                base=os.path.join(temporary, "base.png"),
                out_dir=temporary,
                prefix="test_t1",
                cfg={"body_cx": 0.5},
                role="hero",
            )
            for state, count in bf.FRAMES.items():
                for index in range(count):
                    Image.new("RGBA", (1, 1), (255, 0, 0, 255)).save(
                        os.path.join(temporary, bf.frame_name(target, state, index))
                    )
            entry = {
                "fingerprint": "same",
                "canvas": [1, 1],
                "frames": bf._frame_hashes(target),
            }
            self.assertTrue(bf.cache_is_valid(target, entry, "same"))

            extra = os.path.join(temporary, "junk.png")
            Image.new("RGBA", (1, 1), (0, 0, 0, 0)).save(extra)
            self.assertFalse(bf.cache_is_valid(target, entry, "same"))
            os.remove(extra)

            Image.new("RGBA", (2, 1), (255, 0, 0, 255)).save(
                os.path.join(temporary, bf.frame_name(target, "idle", 0))
            )
            self.assertFalse(bf.cache_is_valid(target, entry, "same"))


if __name__ == "__main__":
    unittest.main()
