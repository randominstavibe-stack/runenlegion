#!/usr/bin/env python3
"""Schreibt `public/assets/characters/index.json` neu.

Die Datei ist eine reine Übersicht: Klasse, Stufe, Datei, Maße und Herkunft
(`generated`, wenn ein neu gezeichnetes Rohbild existiert, sonst `sheet` für
die Kernklassen und `row` für die alten Reihenbilder der Support-Klassen). Die
Arena liest sie nicht – sie dient Menschen und Werkzeugen als Landkarte der
Assets.

Aufruf:
    .venv/bin/python tools/build_index.py
"""
from __future__ import annotations

import json
import os
import re

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLASSES_TS = os.path.join(ROOT, "src", "game", "data", "classes.ts")
OUT = os.path.join(ROOT, "public", "assets", "characters", "index.json")

CORE = {"warrior", "mage", "assassin", "ranger"}
TIERS = (1, 2, 3, 4)


def class_names() -> dict[str, str]:
    """Liest die deutschen Klassennamen aus der Klassendatenbank."""
    source = open(CLASSES_TS, encoding="utf-8").read()
    names: dict[str, str] = {}
    for match in re.finditer(r"id: '(\w+)',\s*name: '([^']+)'", source):
        names.setdefault(match.group(1), match.group(2))
    return names


def source_of(class_id: str, tier: int) -> str:
    """Herkunft anhand der vorhandenen Rohbilder bestimmen."""
    raw = os.path.join(ROOT, "artifacts", "sprite-src", f"{class_id}-tier{tier}-gen.jpg")
    if os.path.exists(raw):
        return "generated"
    return "sheet" if class_id in CORE else "row"


def main() -> None:
    records = []
    for class_id, class_name in class_names().items():
        for tier in TIERS:
            path = os.path.join(ROOT, "public", "assets", "characters", class_id, f"tier_{tier}", "base.png")
            if not os.path.exists(path):
                continue
            with Image.open(path) as image:
                size = {"w": image.width, "h": image.height}
            records.append(
                {
                    "classId": class_id,
                    "tier": tier,
                    "label": f"{class_name} · Stufe {tier}",
                    "file": f"/assets/characters/{class_id}/tier_{tier}/base.png",
                    "size": size,
                    "source": source_of(class_id, tier),
                }
            )
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(records, fh, ensure_ascii=False, indent=2)
    print(f"{OUT} · {len(records)} Einträge")


if __name__ == "__main__":
    main()
