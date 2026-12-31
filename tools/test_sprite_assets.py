"""Negative Tests für die Asset-Prüfung.

Die echte 4.752-Datei-Prüfung läuft in `check_sprite_assets.py`. Hier werden
die einzelnen Fehlerfälle mit winzigen Temp-PNGs bewiesen: falscher Hash,
falsche Canvas und ein komplett transparenter Frame müssen anschlagen.
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest

from PIL import Image

TOOLS = os.path.dirname(os.path.abspath(__file__))
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

import check_sprite_assets as checker  # noqa: E402


class AssetCheckTest(unittest.TestCase):
    def test_hash_canvas_and_alpha_are_enforced(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = os.path.join(temporary, "frame.png")
            image = Image.new("RGBA", (4, 4), (255, 0, 0, 255))
            image.save(path)
            good_hash = checker.sha256(path)

            errors: list[str] = []
            checker.check_frame(path, "definitely-wrong", [4, 4], errors)
            self.assertTrue(any("Hash" in error for error in errors))

            errors = []
            checker.check_frame(path, good_hash, [5, 5], errors)
            self.assertTrue(any("Canvas" in error for error in errors))

            transparent = os.path.join(temporary, "transparent.png")
            Image.new("RGBA", (4, 4), (0, 0, 0, 0)).save(transparent)
            errors = []
            checker.check_frame(transparent, checker.sha256(transparent), [4, 4], errors)
            self.assertTrue(any("transparent" in error for error in errors))

            errors = []
            checker.check_frame(path, good_hash, [4, 4], errors)
            self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
