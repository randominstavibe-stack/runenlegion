#!/usr/bin/env python3
"""Schneller Vertrag für die gebackenen Sprite-Assets.

Der Test rendert nichts. Er prüft die vorhandenen Dateien gegen
`spriteManifest.json`:

- exakt 44 Targets (32 Helden, 12 Gegner),
- exakt 4.708 Frames plus 44 Basisbilder (4.752 Pipeline-PNGs),
- keine fehlenden oder überzähligen Frames in den Zielordnern,
- PNG-Größe gleich der Manifest-Canvas, Alpha nicht leer, SHA-256 gleich,
- Frame-Tabelle und beide öffentlichen `anim_frames.json` sind konsistent.

`public/assets/characters/overview.png` ist bewusst kein Frame und wird
ignoriert, weil es nicht in einem Zielordner liegt.
"""

from __future__ import annotations

import glob
import hashlib
import json
import os
import sys

from PIL import Image

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

import build_frames as bf  # noqa: E402

# Aus dem gemeinsamen Katalog abgeleitet, nicht separat gepflegt.
EXPECTED_HEROES = sum(bf.CLASS_TIERS.values())
EXPECTED_ENEMIES = len(bf.ENEMY_KINDS)
EXPECTED_TARGETS = EXPECTED_HEROES + EXPECTED_ENEMIES
EXPECTED_FRAMES = EXPECTED_TARGETS * bf.FRAME_COUNT
EXPECTED_BASES = EXPECTED_TARGETS
EXPECTED_PIPELINE_PNGS = EXPECTED_FRAMES + EXPECTED_BASES


def sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def relative(path: str) -> str:
    return os.path.relpath(path, bf.ASSETS).replace(os.sep, "/")


def load_json(path: str, errors: list[str]) -> dict:
    try:
        with open(path, encoding="utf-8") as handle:
            payload = json.load(handle)
    except (OSError, ValueError) as exc:
        errors.append(f"{path}: nicht lesbar: {exc}")
        return {}
    if not isinstance(payload, dict):
        errors.append(f"{path}: Objekt erwartet")
        return {}
    return payload


def check_frame(path: str, expected_hash: str, canvas: list[int], errors: list[str]) -> None:
    if not os.path.exists(path):
        errors.append(f"Frame fehlt: {relative(path)}")
        return
    actual_hash = sha256(path)
    if actual_hash != expected_hash:
        errors.append(f"Hash weicht ab: {relative(path)}")
    try:
        with Image.open(path) as image:
            if list(image.size) != canvas:
                errors.append(
                    f"Canvas {image.size} statt {tuple(canvas)}: {relative(path)}"
                )
            alpha = image.convert("RGBA").getchannel("A")
            if alpha.getextrema() == (0, 0):
                errors.append(f"Frame ist transparent: {relative(path)}")
    except OSError as exc:
        errors.append(f"PNG nicht lesbar: {relative(path)}: {exc}")


def main() -> int:
    errors: list[str] = []
    if bf.CATALOG is None:
        errors.append("spriteCatalog.json fehlt – --write-catalog ausführen")
    elif bf.CATALOG_ERROR:
        errors.append(bf.CATALOG_ERROR)
    targets = bf._hero_targets() + bf._enemy_targets()
    if len(targets) != EXPECTED_TARGETS:
        errors.append(f"{len(targets)} Targets, erwartet {EXPECTED_TARGETS}")
    heroes = [target for target in targets if target.role == "hero"]
    enemies = [target for target in targets if target.role == "enemy"]
    if (len(heroes), len(enemies)) != (EXPECTED_HEROES, EXPECTED_ENEMIES):
        errors.append(
            f"{len(heroes)} Helden / {len(enemies)} Gegner, "
            f"erwartet {EXPECTED_HEROES} / {EXPECTED_ENEMIES}"
        )

    manifest = load_json(bf.SPRITE_MANIFEST_JSON, errors)
    if manifest:
        if manifest.get("version") != 1:
            errors.append("spriteManifest.json: version muss 1 sein")
        if manifest.get("frames") != bf.FRAMES:
            errors.append("spriteManifest.json: Frame-Tabelle weicht ab")
        entries = manifest.get("targets")
        if not isinstance(entries, list):
            errors.append("spriteManifest.json: targets fehlt")
            entries = []
        manifest_by_id: dict[str, dict] = {}
        for entry in entries:
            if not isinstance(entry, dict) or not isinstance(entry.get("id"), str):
                errors.append("spriteManifest.json: ungültiger Target-Eintrag")
                continue
            if entry["id"] in manifest_by_id:
                errors.append(f"spriteManifest.json: doppelte id {entry['id']}")
            manifest_by_id[entry["id"]] = entry
        expected_ids = {target.prefix for target in targets}
        if set(manifest_by_id) != expected_ids:
            missing = expected_ids - set(manifest_by_id)
            extra = set(manifest_by_id) - expected_ids
            if missing:
                errors.append(f"spriteManifest.json: Targets fehlen: {sorted(missing)}")
            if extra:
                errors.append(f"spriteManifest.json: fremde Targets: {sorted(extra)}")
    else:
        manifest_by_id = {}

    checked_pngs = 0
    for target in targets:
        entry = manifest_by_id.get(target.prefix, {})
        if not entry:
            continue
        expected_base = relative(target.base)
        if entry.get("role") != target.role:
            errors.append(f"{target.prefix}: falsche Rolle im Manifest")
        if entry.get("kind") != target.kind:
            errors.append(f"{target.prefix}: falsche Art im Manifest")
        expected_tier = (
            int(target.prefix.rsplit("t", 1)[1]) if target.role == "hero" else None
        )
        if entry.get("tier") != expected_tier:
            errors.append(f"{target.prefix}: falsche Stufe im Manifest")
        if entry.get("base") != expected_base:
            errors.append(f"{target.prefix}: falscher Base-Pfad im Manifest")
        if not os.path.exists(target.base):
            errors.append(f"Basisbild fehlt: {expected_base}")
        else:
            checked_pngs += 1
            if entry.get("baseSha256") != sha256(target.base):
                errors.append(f"Base-Hash weicht ab: {expected_base}")

        expected_names = {
            bf.frame_name(target, state, index)
            for state, count in bf.FRAMES.items()
            for index in range(count)
        }
        expected_keys = {
            f"{state}_{index}"
            for state, count in bf.FRAMES.items()
            for index in range(count)
        }
        frame_entries = entry.get("frames")
        if not isinstance(frame_entries, dict):
            errors.append(f"{target.prefix}: frames fehlt im Manifest")
            frame_entries = {}
        if set(frame_entries) != expected_keys:
            missing = expected_keys - set(frame_entries)
            extra = set(frame_entries) - expected_keys
            if missing:
                errors.append(
                    f"{target.prefix}: Manifest-Frames fehlen: {len(missing)}"
                )
            if extra:
                errors.append(
                    f"{target.prefix}: fremde Manifest-Frames: {len(extra)}"
                )

        actual_names = {
            os.path.basename(path)
            for path in glob.glob(os.path.join(target.out_dir, "*.png"))
            if os.path.basename(path) != "base.png"
        }
        if actual_names != expected_names:
            missing = expected_names - actual_names
            extra = actual_names - expected_names
            if missing:
                errors.append(f"{target.prefix}: Dateien fehlen: {len(missing)}")
            if extra:
                errors.append(f"{target.prefix}: überzählige Dateien: {sorted(extra)}")

        canvas = entry.get("canvas")
        if not isinstance(canvas, list) or len(canvas) != 2 or min(canvas) <= 0:
            errors.append(f"{target.prefix}: ungültige Canvas im Manifest")
            continue
        target.canvas = (int(canvas[0]), int(canvas[1]))
        for state, count in bf.FRAMES.items():
            for index in range(count):
                name = bf.frame_name(target, state, index)
                if name not in actual_names:
                    continue
                key = f"{state}_{index}"
                expected_hash = frame_entries.get(key, "")
                check_frame(
                    os.path.join(target.out_dir, name),
                    expected_hash,
                    canvas,
                    errors,
                )
                checked_pngs += 1

    if checked_pngs != EXPECTED_PIPELINE_PNGS:
        errors.append(
            f"{checked_pngs} Pipeline-PNGs geprüft, erwartet {EXPECTED_PIPELINE_PNGS}"
        )

    # Beide öffentlichen Manifeste sind Renderer-Verträge, keine zweiten
    # Frame-Zahlenquellen.
    hero_manifest = load_json(os.path.join(bf.CHARACTERS, "anim_frames.json"), errors)
    if hero_manifest:
        if hero_manifest.get("frames") != bf.FRAMES:
            errors.append("characters/anim_frames.json: Frame-Tabelle weicht ab")
        hero_records = hero_manifest.get("classes", [])
        if not isinstance(hero_records, list) or len(hero_records) != len(heroes):
            errors.append("characters/anim_frames.json: doppelte oder fehlende Klassen")
        actual = {
            (entry.get("classId"), entry.get("tier"), tuple(entry.get("canvas", [])))
            for entry in hero_records
            if isinstance(entry, dict)
        }
        expected = {
            (target.kind, int(target.prefix.rsplit("t", 1)[1]), tuple(target.canvas))
            for target in heroes
            if target.canvas[0] > 0
        }
        if actual != expected:
            errors.append("characters/anim_frames.json: Klassen/Canvas weichen ab")
    enemy_manifest = load_json(os.path.join(bf.ENEMIES, "anim_frames.json"), errors)
    if enemy_manifest:
        if enemy_manifest.get("frames") != bf.FRAMES:
            errors.append("enemies/anim_frames.json: Frame-Tabelle weicht ab")
        enemy_records = enemy_manifest.get("enemies", [])
        if not isinstance(enemy_records, list) or len(enemy_records) != len(enemies):
            errors.append("enemies/anim_frames.json: doppelte oder fehlende Arten")
        actual = {
            (entry.get("kind"), tuple(entry.get("canvas", [])))
            for entry in enemy_records
            if isinstance(entry, dict)
        }
        expected = {
            (target.kind, tuple(target.canvas))
            for target in enemies
            if target.canvas[0] > 0
        }
        if actual != expected:
            errors.append("enemies/anim_frames.json: Arten/Canvas weichen ab")

    if errors:
        print(f"{len(errors)} Asset-Vertragsfehler:", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    print(
        f"Asset-Vertrag OK: {EXPECTED_TARGETS} Targets, "
        f"{EXPECTED_FRAMES} Frames, {EXPECTED_BASES} Bases."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
