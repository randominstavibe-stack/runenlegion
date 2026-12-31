#!/usr/bin/env python3
"""Backt echte Frame-für-Frame-Animationen aus den Originalgrafiken.

Quelle sind ausschließlich die freigestellten `base.png`-Figuren. Das
Mehrschicht-Rig in `tools/sprite_rig.py` trennt Kopf, Torso, Beine, vorderen
und hinteren Arm sowie Waffen. Jeder Frame wird über Gelenkpunkte neu
zusammengesetzt und als PNG gespeichert; die Engine lädt danach nur noch
Bilder.

Aufruf:
    .venv/bin/python tools/build_frames.py                 # Helden + Monster
    .venv/bin/python tools/build_frames.py warrior:1        # einzelne Stufe
    .venv/bin/python tools/build_frames.py enemy:goblin     # einzelnes Monster
    .venv/bin/python tools/build_frames.py --workers 6      # Parallelität
"""
from __future__ import annotations

import argparse
import glob
import hashlib
import json
import os
import re
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor, as_completed
from dataclasses import dataclass, replace
from io import BytesIO

import numpy
import PIL
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = os.path.join(ROOT, "tools")
sys.path.insert(0, TOOLS)

from sprite_rig import (  # noqa: E402
    ENEMY_CFG,
    HERO_CFG,
    Rig,
    extract_creature_rig,
    extract_rig,
    render_rig_frame,
)

ASSETS = os.path.join(ROOT, "public", "assets")
CHARACTERS = os.path.join(ASSETS, "characters")
ENEMIES = os.path.join(ASSETS, "enemies")
ENEMY_FRAMES = os.path.join(ENEMIES, "frames")
ARTIFACTS = os.path.join(ROOT, "artifacts", "frames")

FRAME_COUNTS_JSON = os.path.join(ROOT, "src", "game", "data", "spriteFrames.json")
SPRITE_MANIFEST_JSON = os.path.join(ROOT, "src", "game", "data", "spriteManifest.json")
SPRITE_CATALOG_JSON = os.path.join(ROOT, "src", "game", "data", "spriteCatalog.json")
BUILD_CACHE_JSON = os.path.join(ROOT, ".cache", "sprite-build.json")
CACHE_VERSION = 1

# Diese Liste ist absichtlich explizit: Ein Tippfehler in der Frame-Tabelle
# soll nicht einfach einen neuen, vom Renderer nie gelesenen Zustand backen.
KNOWN_STATES = (
    "idle",
    "walk",
    "run",
    "attack",
    "cast",
    "ultimate",
    "hit",
    "dodge",
    "block",
    "death",
    "victory",
)


def load_frame_counts() -> dict[str, int]:
    """Liest die gemeinsame Frame-Tabelle, die auch der Renderer importiert."""
    with open(FRAME_COUNTS_JSON, encoding="utf-8") as handle:
        raw = json.load(handle)
    if not isinstance(raw, dict) or not raw:
        raise SystemExit(f"{FRAME_COUNTS_JSON}: keine Zustände gefunden")
    frames: dict[str, int] = {}
    for state, count in raw.items():
        if not isinstance(state, str) or not isinstance(count, int) or count <= 0:
            raise SystemExit(f"{FRAME_COUNTS_JSON}: ungültiger Zustand {state!r}: {count!r}")
        frames[state] = count
    if tuple(frames) != KNOWN_STATES:
        raise SystemExit(
            f"{FRAME_COUNTS_JSON}: Zustände {tuple(frames)!r} statt {KNOWN_STATES!r}"
        )
    return frames


FRAMES = load_frame_counts()
FRAME_COUNT = sum(FRAMES.values())

CLASSES_TS = os.path.join(ROOT, "src", "game", "data", "classes.ts")
MARGIN = 210


def class_tiers() -> dict[str, int]:
    """Stufen je Klasse direkt aus `classes.ts` (eine Quelle der Wahrheit)."""
    source = open(CLASSES_TS, encoding="utf-8").read()
    tiers: dict[str, int] = {}
    for match in re.finditer(r"\n  (\w+): \{\n    id: '\1',(.*?)\n  \},", source, re.S):
        evolutions = re.search(r"evolutions: \[(.*?)\n    \],", match.group(2), re.S)
        if evolutions is None:
            raise SystemExit(f"Klassenblock ohne evolutions: {match.group(1)}")
        count = len(re.findall(r"\btier: \d", evolutions.group(1)))
        if not 1 <= count <= 4:
            raise SystemExit(f"{match.group(1)}: {count} Evolutionsstufen gelesen – Format prüfen")
        tiers[match.group(1)] = count
    if len(tiers) != 8:
        raise SystemExit(
            f"class_tiers(): {len(tiers)} Klassen in classes.ts erkannt, erwartet 8 – Format prüfen"
        )
    return tiers


PARSED_CLASS_TIERS = class_tiers()


def load_catalog() -> dict | None:
    if not os.path.exists(SPRITE_CATALOG_JSON):
        return None
    with open(SPRITE_CATALOG_JSON, encoding="utf-8") as handle:
        payload = json.load(handle)
    if payload.get("version") != 1:
        raise SystemExit(f"{SPRITE_CATALOG_JSON}: version muss 1 sein")
    return payload


CATALOG = load_catalog()
CATALOG_ERROR: str | None = None
if CATALOG is None:
    # Bootstrap für das erstmalige `--write-catalog`; sobald die Datei
    # existiert, ist sie die gemeinsame Ziel-Liste für Python und TypeScript.
    CLASS_TIERS = PARSED_CLASS_TIERS
    ENEMY_KINDS = list(ENEMY_CFG)
else:
    try:
        hero_entries = CATALOG.get("heroes", [])
        enemy_entries = CATALOG.get("enemies", [])
        catalog_hero_tiers = {
            entry["classId"]: [int(tier) for tier in entry["tiers"]]
            for entry in hero_entries
        }
        catalog_enemies = [entry["kind"] for entry in enemy_entries]
    except (KeyError, TypeError, ValueError) as exc:
        raise SystemExit(f"{SPRITE_CATALOG_JSON}: ungültiger Katalog: {exc}") from exc
    expected_tiers = {
        class_id: list(range(1, max_tier + 1))
        for class_id, max_tier in PARSED_CLASS_TIERS.items()
    }
    if len(hero_entries) != len(catalog_hero_tiers):
        CATALOG_ERROR = f"{SPRITE_CATALOG_JSON}: doppelte Helden-Einträge"
    elif len(enemy_entries) != len(set(catalog_enemies)):
        CATALOG_ERROR = f"{SPRITE_CATALOG_JSON}: doppelte Gegner-Einträge"
    elif catalog_hero_tiers != expected_tiers:
        CATALOG_ERROR = (
            f"{SPRITE_CATALOG_JSON}: Helden/Stufen {catalog_hero_tiers!r} "
            f"statt {expected_tiers!r} – --write-catalog ausführen"
        )
    elif set(catalog_enemies) != set(ENEMY_CFG):
        CATALOG_ERROR = (
            f"{SPRITE_CATALOG_JSON}: Gegner {catalog_enemies!r} "
            f"statt {list(ENEMY_CFG)!r} – --write-catalog ausführen"
        )
    CLASS_TIERS = {
        class_id: max(tiers) for class_id, tiers in catalog_hero_tiers.items()
    }
    ENEMY_KINDS = catalog_enemies


@dataclass
class Target:
    kind: str
    label: str
    base: str
    out_dir: str
    prefix: str
    cfg: dict
    canvas: tuple[int, int] = (0, 0)
    role: str = "hero"


@dataclass
class RenderedFrame:
    """Ein fertig geriggter Frame, verlustfrei zwischengespeichert.

    Der Frame wird für die gemeinsamen Grenzen und danach für die endgültige
    PNG-Ausgabe gebraucht. Die PNG-Bytes halten ihn kompakt im Speicher, ohne
    dass das teure Rig ein zweites Mal laufen muss.
    """

    state: str
    index: int
    bbox: tuple[int, int, int, int] | None
    png: bytes


def frame_name(target: Target, state: str, index: int) -> str:
    return f"{target.prefix}_{state}_{index}.png"


def _sha256_file(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _write_json_atomic(path: str, payload: dict) -> None:
    """Schreibt JSON erst vollständig daneben und ersetzt es dann atomar."""
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".manifest-", suffix=".json", dir=directory)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.remove(temporary)


def write_catalog() -> None:
    """Schreibt die gemeinsame Ziel-Liste aus Klassen und Gegner-Configs."""
    payload = {
        "version": 1,
        "heroes": [
            {
                "classId": class_id,
                "tiers": list(range(1, max_tier + 1)),
            }
            for class_id, max_tier in sorted(PARSED_CLASS_TIERS.items())
        ],
        "enemies": [
            {"kind": kind, "art": f"/assets/enemies/{kind}.png"}
            for kind in sorted(ENEMY_CFG)
        ],
    }
    _write_json_atomic(SPRITE_CATALOG_JSON, payload)


def _creature_style(cfg: dict) -> bool:
    return cfg.get("style") in {"quadruped", "spider", "dragon", "slime", "brute"}


def _make_rig(base_path: str, cfg: dict) -> Rig:
    base = Image.open(base_path).convert("RGBA")
    stage = Image.new("RGBA", (base.width + 2 * MARGIN, base.height + 2 * MARGIN), (0, 0, 0, 0))
    stage.alpha_composite(base, (MARGIN, MARGIN))
    rig = extract_creature_rig(stage, cfg) if _creature_style(cfg) else extract_rig(stage, cfg)
    return rig


def _render_frames(rig: Rig) -> list[RenderedFrame]:
    """Rendert jeden Frame genau einmal und hält ihn komprimiert fest.

    Früher lief das Rig zweimal: einmal nur für `getbbox()` und einmal zum
    Speichern. Das verdoppelte die teuersten Bildoperationen. Die PNG-Bytes
    sind verlustfrei und brauchen pro Variante nur wenige Megabyte.
    """
    rendered: list[RenderedFrame] = []
    for state, count in FRAMES.items():
        for i in range(count):
            frame = render_rig_frame(rig, state, i, count)
            buffer = BytesIO()
            frame.save(buffer, format="PNG", compress_level=1)
            rendered.append(RenderedFrame(state, i, frame.getbbox(), buffer.getvalue()))
    return rendered


def _bounds(rig: Rig, frames: list[RenderedFrame]) -> tuple[int, int, int, int]:
    """Gemeinsamer Ausschnitt aller Frames, Körpermitte waagerecht zentriert."""
    box = rig.box
    body_cx = box[0] + rig.cfg["body_cx"] * (box[2] - box[0])
    feet = box[3]
    min_x, min_y, max_x = 10**9, 10**9, -10**9
    for frame in frames:
        if frame.bbox is None:
            continue
        min_x = min(min_x, frame.bbox[0])
        min_y = min(min_y, frame.bbox[1])
        max_x = max(max_x, frame.bbox[2])
    if min_x > max_x:
        raise ValueError("keine sichtbaren Frames")
    half = max(90, max(body_cx - min_x, max_x - body_cx) + 12)
    width = int(round(half * 2))
    height = max(120, feet - min_y + 12)
    x0 = int(round(body_cx - width / 2))
    y1 = int(round(feet + 4))
    y0 = y1 - height
    if x0 < 0 or y0 < 0 or x0 + width > rig.image.width or y1 > rig.image.height:
        raise ValueError(
            f"Ausschnitt {x0},{y0},{width}x{height} liegt außerhalb der Bühne "
            f"{rig.image.width}x{rig.image.height}"
        )
    return x0, y0, width, height


def _preview(frames: list[tuple[str, Image.Image]], path: str) -> None:
    if not frames:
        return
    font = ImageFont.load_default()
    picks = frames[: min(8, len(frames))]
    boxes = [f.getbbox() for _, f in picks if f.getbbox()]
    if not boxes:
        return
    l = min(b[0] for b in boxes)
    t = min(b[1] for b in boxes)
    r = max(b[2] for b in boxes)
    b = max(b[3] for b in boxes)
    tw, th = r - l, b - t
    cols = min(4, len(picks))
    rows = (len(picks) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * tw, rows * (th + 16)), (22, 20, 30, 255))
    draw = ImageDraw.Draw(sheet)
    for k, (label, frame) in enumerate(picks):
        x = (k % cols) * tw
        y = (k // cols) * (th + 16)
        bg = Image.new("RGBA", (tw, th), (32, 30, 42, 255))
        bg.alpha_composite(frame.crop((l, t, r, b)))
        sheet.alpha_composite(bg, (x, y + 16))
        draw.text((x + 2, y + 2), label, fill=(240, 210, 140, 255), font=font)
    sheet.convert("RGB").save(path, quality=92)


def build_target(target: Target, preview: bool = True) -> Target:
    os.makedirs(target.out_dir, exist_ok=True)
    rig = _make_rig(target.base, target.cfg)
    rendered = _render_frames(rig)
    x0, y0, width, height = _bounds(rig, rendered)
    crop = (x0, y0, x0 + width, y0 + height)
    # Acht aussagekräftige Posen aus dem ganzen Satz, nicht die ersten acht
    # Idle-Frames: Ausholen, Treffer, Nachschwung und Ultimate sollen im
    # Kontrollblatt sichtbar sein.
    preview_picks = {
        "idle": {0},
        "walk": {3},
        "attack": {3, 7},
        "cast": {4},
        "ultimate": {6, 10},
        "victory": {4},
    }
    preview_frames: list[tuple[str, Image.Image]] = []
    # Erst vollständig in einen temporären Ordner schreiben, dann ersetzen:
    # ein Fehler beim Rendern oder Quantisieren darf die vorhandenen Frames
    # nicht vorher schon löschen.
    with tempfile.TemporaryDirectory(prefix=".frames-", dir=target.out_dir) as staging:
        written: list[str] = []
        for item in rendered:
            with Image.open(BytesIO(item.png)) as stored:
                frame = stored.convert("RGBA").crop(crop)
            name = frame_name(target, item.state, item.index)
            # 96 Farben reichen für die 45 px hohe Spieledarstellung und
            # halbieren die Dateigröße gegenüber unkomprimiertem RGBA.
            frame.quantize(
                colors=96, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE
            ).save(os.path.join(staging, name), optimize=True)
            written.append(name)
            if item.index in preview_picks.get(item.state, set()):
                preview_frames.append((f"{item.state} {item.index}", frame))

        for name in written:
            os.replace(os.path.join(staging, name), os.path.join(target.out_dir, name))
        expected = set(written)
        for old in glob.glob(os.path.join(target.out_dir, f"{target.prefix}_*.png")):
            if os.path.basename(old) not in expected:
                os.remove(old)

    if preview:
        os.makedirs(ARTIFACTS, exist_ok=True)
        _preview(preview_frames, os.path.join(ARTIFACTS, f"{target.prefix}-preview.jpg"))
    target.canvas = (width, height)
    return target


def build_hero(class_id: str, tier: int) -> Target:
    # Die Heilerin T4 hält ihren Stab im Bild links. Der alte, klassenweite
    # Waffenstreifen umfasste auch den Flügel und riss ihn beim Handgelenk
    # mit. Für diese Stufe bleibt der Stab deshalb am Körper verankert und nur
    # Arm und Hand bewegen sich davor; alle anderen Stufen bleiben unverändert.
    cfg = dict(HERO_CFG[class_id])
    if class_id == "healer" and tier == 4:
        cfg.update(
            {
                # Der Stab bleibt als Teil des Körpers stehen; Arm und Hand
                # schwingen davor. Eine Waffenmaske um den Stab schnitt
                # zwangsläufig Flügelfedern mit heraus, die dann beim Ausholen
                # als lose Segmente neben der Figur hingen. Die Hand bekommt
                # ihre eigene kleine Maske und bleibt separat am Handgelenk.
                "weapon_f": [],
                "hand_only": [
                    (0.16, 0.51),
                    (0.28, 0.51),
                    (0.28, 0.62),
                    (0.16, 0.62),
                ],
                "hand_f": (0.22, 0.56),
                "arm_w": 0.070,
                "front_arm_scale": 0.35,
            }
        )
    return Target(
        kind=class_id,
        label=f"{class_id} T{tier}",
        base=os.path.join(CHARACTERS, class_id, f"tier_{tier}", "base.png"),
        out_dir=os.path.join(CHARACTERS, class_id, f"tier_{tier}"),
        prefix=f"{class_id}_t{tier}",
        cfg=cfg,
        role="hero",
    )


def build_enemy(kind: str) -> Target:
    return Target(
        kind=kind,
        label=f"enemy {kind}",
        base=os.path.join(ENEMIES, f"{kind}.png"),
        out_dir=os.path.join(ENEMY_FRAMES, kind),
        prefix=kind,
        cfg=ENEMY_CFG[kind],
        role="enemy",
    )


def _hero_targets() -> list[Target]:
    return [
        build_hero(class_id, tier)
        for class_id, max_tier in CLASS_TIERS.items()
        for tier in range(1, max_tier + 1)
    ]


def _enemy_targets() -> list[Target]:
    return [build_enemy(kind) for kind in ENEMY_KINDS]


def _hero_manifest_record(target: Target) -> dict:
    return {
        "classId": target.kind,
        "tier": int(target.prefix.rsplit("t", 1)[1]),
        "canvas": list(target.canvas),
    }


def _enemy_manifest_record(target: Target) -> dict:
    return {"kind": target.kind, "canvas": list(target.canvas)}


def _merge_public_manifest(
    path: str,
    collection: str,
    record: dict,
    keys: tuple[str, ...],
) -> None:
    """Aktualisiert genau einen Eintrag und lässt alle übrigen unangetastet."""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as handle:
            payload = json.load(handle)
    else:
        payload = {"frames": FRAMES, collection: []}
    entries = payload.get(collection)
    if not isinstance(entries, list):
        raise SystemExit(f"{path}: {collection} ist keine Liste")
    merged = [
        entry
        for entry in entries
        if not all(entry.get(key) == record[key] for key in keys)
    ]
    merged.append(record)
    payload[collection] = merged
    payload["frames"] = FRAMES
    _write_json_atomic(path, payload)


def update_manifests(heroes: list[Target], enemies: list[Target]) -> None:
    """Schreibt nur die Einträge der ausgewählten Targets fort.

    Ein Einzel-Build darf die übrigen Manifest-Einträge nicht verlieren, muss
    seinen eigenen aber sofort aktualisieren, sonst ist der eingecheckte
    Vertrag nach einem erfolgreichen Bau stale.
    """
    for target in heroes:
        _merge_public_manifest(
            os.path.join(CHARACTERS, "anim_frames.json"),
            "classes",
            _hero_manifest_record(target),
            ("classId", "tier"),
        )
    for target in enemies:
        _merge_public_manifest(
            os.path.join(ENEMIES, "anim_frames.json"),
            "enemies",
            _enemy_manifest_record(target),
            ("kind",),
        )
    if os.path.exists(SPRITE_MANIFEST_JSON):
        with open(SPRITE_MANIFEST_JSON, encoding="utf-8") as handle:
            payload = json.load(handle)
    else:
        payload = {"version": 1, "frames": FRAMES, "targets": []}
    entries = {
        entry["id"]: entry
        for entry in payload.get("targets", [])
        if isinstance(entry, dict) and "id" in entry
    }
    for target in heroes + enemies:
        entries[target.prefix] = _target_manifest(target)
    ordered: list[dict] = []
    # Die Reihenfolge folgt dem vollständigen Bake: Helden, danach Gegner.
    all_targets = sorted(heroes, key=lambda t: (t.kind, t.prefix)) + sorted(
        enemies, key=lambda t: t.kind
    )
    for target in all_targets:
        entry = entries.pop(target.prefix, None)
        if entry is not None:
            ordered.append(entry)
    ordered.extend(entries[key] for key in sorted(entries))
    payload["version"] = 1
    payload["frames"] = FRAMES
    payload["targets"] = ordered
    _write_json_atomic(SPRITE_MANIFEST_JSON, payload)


def write_manifests(heroes: list[Target], enemies: list[Target]) -> None:
    payload = {
        "frames": FRAMES,
        "classes": [
            _hero_manifest_record(target)
            for target in sorted(heroes, key=lambda t: (t.kind, t.prefix))
        ],
    }
    _write_json_atomic(os.path.join(CHARACTERS, "anim_frames.json"), payload)
    enemy_payload = {
        "frames": FRAMES,
        "enemies": [
            _enemy_manifest_record(target)
            for target in sorted(enemies, key=lambda t: t.kind)
        ],
    }
    _write_json_atomic(os.path.join(ENEMIES, "anim_frames.json"), enemy_payload)


def _frame_hashes(target: Target) -> dict[str, str]:
    frames: dict[str, str] = {}
    for state, count in FRAMES.items():
        for index in range(count):
            path = os.path.join(target.out_dir, frame_name(target, state, index))
            if not os.path.exists(path):
                raise FileNotFoundError(path)
            frames[f"{state}_{index}"] = _sha256_file(path)
    return frames


_PIPELINE_HASH: str | None = None


def _pipeline_source_hash() -> str:
    """Hasht Quellen, Katalog und Abhängigkeiten für den Build-Cache.

    Der Hash ist absichtlich konservativ: Eine Änderung an Rig oder Baker
    invalidiert alle Targets. Das ist billiger als ein still veraltetes Asset
    und macht einen manuellen Versions-Bump überflüssig.
    """
    global _PIPELINE_HASH
    if _PIPELINE_HASH is not None:
        return _PIPELINE_HASH
    digest = hashlib.sha256()
    for path in (
        os.path.abspath(__file__),
        os.path.join(TOOLS, "sprite_rig.py"),
        CLASSES_TS,
        FRAME_COUNTS_JSON,
    ) + ((SPRITE_CATALOG_JSON,) if os.path.exists(SPRITE_CATALOG_JSON) else ()):
        digest.update(os.path.basename(path).encode("utf-8"))
        digest.update(_sha256_file(path).encode("ascii"))
    digest.update(f"numpy:{numpy.__version__};Pillow:{PIL.__version__}".encode("ascii"))
    _PIPELINE_HASH = digest.hexdigest()
    return _PIPELINE_HASH


def target_fingerprint(target: Target) -> str:
    """Cache-Key: Base, Rig-Config, Zielkatalog und Pipeline-Stand."""
    payload = {
        "base": _sha256_file(target.base),
        "cfg": target.cfg,
        "kind": target.kind,
        "role": target.role,
        "prefix": target.prefix,
        "pipeline": _pipeline_source_hash(),
    }
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def _target_manifest(target: Target) -> dict:
    """Baut den Hash-Eintrag eines Targets aus den fertig geschriebenen Frames."""
    if not os.path.exists(target.base):
        raise SystemExit(f"Basisbild fehlt: {target.base}")
    first = os.path.join(target.out_dir, frame_name(target, next(iter(FRAMES)), 0))
    if not os.path.exists(first):
        raise SystemExit(f"Frame fehlt: {first}")
    with Image.open(first) as sample:
        canvas = list(sample.size)
    frames = _frame_hashes(target)
    return {
        "id": target.prefix,
        "role": target.role,
        "kind": target.kind,
        "tier": int(target.prefix.rsplit("t", 1)[1]) if target.role == "hero" else None,
        "base": os.path.relpath(target.base, ASSETS).replace(os.sep, "/"),
        "baseSha256": _sha256_file(target.base),
        "canvas": canvas,
        "frames": frames,
    }


def write_sprite_manifest(heroes: list[Target], enemies: list[Target]) -> None:
    """Schreibt das eine eingecheckte Manifest für Assets und Golden-Hashes."""
    targets = sorted(heroes, key=lambda t: (t.kind, t.prefix)) + sorted(
        enemies, key=lambda t: t.kind
    )
    payload = {
        "version": 1,
        "frames": FRAMES,
        "targets": [_target_manifest(target) for target in targets],
    }
    _write_json_atomic(SPRITE_MANIFEST_JSON, payload)


def load_sprite_manifest() -> dict:
    with open(SPRITE_MANIFEST_JSON, encoding="utf-8") as handle:
        return json.load(handle)


def verify_target(target: Target, expected: dict) -> list[str]:
    """Rendert ein Target in einen Temp-Ordner und vergleicht alle Frames."""
    errors: list[str] = []
    try:
        with tempfile.TemporaryDirectory(prefix=".verify-") as temporary:
            probe = replace(target, out_dir=temporary)
            build_target(probe, preview=False)
            if list(probe.canvas) != expected.get("canvas"):
                errors.append(
                    f"{target.prefix}: Canvas {probe.canvas} statt {expected.get('canvas')}"
                )
            expected_frames = expected.get("frames", {})
            for state, count in FRAMES.items():
                for index in range(count):
                    key = f"{state}_{index}"
                    path = os.path.join(temporary, frame_name(target, state, index))
                    if not os.path.exists(path):
                        errors.append(f"{target.prefix}: Frame fehlt nach Render: {key}")
                        continue
                    actual = _sha256_file(path)
                    if actual != expected_frames.get(key):
                        errors.append(f"{target.prefix}: Frame weicht ab: {key}")
    except Exception as exc:  # noqa: BLE001 - Fehler pro Target sammeln
        errors.append(f"{target.prefix}: Render fehlgeschlagen: {exc}")
    return errors


def _cache_entry(target: Target, fingerprint: str) -> dict:
    return {
        "fingerprint": fingerprint,
        "canvas": list(target.canvas),
        "frames": _frame_hashes(target),
    }


def load_build_cache() -> dict:
    if not os.path.exists(BUILD_CACHE_JSON):
        return {"version": CACHE_VERSION, "targets": {}}
    try:
        with open(BUILD_CACHE_JSON, encoding="utf-8") as handle:
            payload = json.load(handle)
    except (OSError, ValueError):
        return {"version": CACHE_VERSION, "targets": {}}
    if payload.get("version") != CACHE_VERSION or not isinstance(payload.get("targets"), dict):
        return {"version": CACHE_VERSION, "targets": {}}
    return payload


def cache_is_valid(target: Target, entry: dict, fingerprint: str) -> bool:
    if not isinstance(entry, dict) or entry.get("fingerprint") != fingerprint:
        return False
    canvas = entry.get("canvas")
    if not isinstance(canvas, list) or len(canvas) != 2 or min(canvas) <= 0:
        return False
    expected_names = {
        frame_name(target, state, index)
        for state, count in FRAMES.items()
        for index in range(count)
    }
    actual_names = {
        os.path.basename(path)
        for path in glob.glob(os.path.join(target.out_dir, "*.png"))
        if os.path.basename(path) != "base.png"
    }
    # Ein überzähliger Frame ist kein gültiger Cache-Stand; der nächste Build
    # räumt ihn über die transaktionale Ziel-Ausgabe auf.
    if actual_names != expected_names:
        return False
    try:
        if entry.get("frames") != _frame_hashes(target):
            return False
        for state, count in FRAMES.items():
            for index in range(count):
                path = os.path.join(target.out_dir, frame_name(target, state, index))
                with Image.open(path) as image:
                    if list(image.size) != canvas:
                        return False
    except (OSError, ValueError, FileNotFoundError):
        return False
    return True


def write_build_cache(targets: dict[str, dict]) -> None:
    _write_json_atomic(
        BUILD_CACHE_JSON,
        {"version": CACHE_VERSION, "targets": targets},
    )


def prune_orphan_frames(heroes: list[Target], enemies: list[Target]) -> list[str]:
    """Entfernt Frame-Dateien, die zu keinem aktuellen Target mehr gehören."""
    expected = {
        os.path.abspath(os.path.join(target.out_dir, frame_name(target, state, index)))
        for target in heroes + enemies
        for state, count in FRAMES.items()
        for index in range(count)
    }
    removed: list[str] = []
    for class_dir in glob.glob(os.path.join(CHARACTERS, "*")):
        if not os.path.isdir(class_dir):
            continue
        for tier_dir in glob.glob(os.path.join(class_dir, "tier_*")):
            for path in glob.glob(os.path.join(tier_dir, "*.png")):
                if os.path.basename(path) == "base.png":
                    continue
                if os.path.abspath(path) not in expected:
                    os.remove(path)
                    removed.append(path)
    for path in glob.glob(os.path.join(ENEMY_FRAMES, "**", "*.png"), recursive=True):
        if os.path.abspath(path) not in expected:
            os.remove(path)
            removed.append(path)
    return removed


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("targets", nargs="*", help="class:tier oder enemy:kind")
    parser.add_argument("--workers", type=int, default=max(1, min(8, (os.cpu_count() or 2))))
    parser.add_argument("--force", action="store_true", help="Build-Cache ignorieren")
    parser.add_argument("--prune", action="store_true", help="verwaiste Frame-Dateien entfernen")
    parser.add_argument(
        "--batch",
        metavar="INDEX/COUNT",
        help="nur mit --verify: Teilmenge für einen Batch-Lauf, z. B. 1/2",
    )
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument(
        "--manifests-only",
        action="store_true",
        help="nur anim_frames.json aus den vorhandenen Frames neu schreiben",
    )
    modes.add_argument(
        "--update-manifest",
        action="store_true",
        help="spriteManifest.json aus den vorhandenen Frames und Bases neu schreiben",
    )
    modes.add_argument(
        "--verify",
        "--verify-all",
        dest="verify",
        action="store_true",
        help="Frames neu rendern und mit spriteManifest.json vergleichen (schreibt keine Assets)",
    )
    modes.add_argument(
        "--write-catalog",
        action="store_true",
        help="spriteCatalog.json aus classes.ts und ENEMY_CFG neu schreiben",
    )
    args = parser.parse_args()

    if args.write_catalog:
        write_catalog()
        print(f"{SPRITE_CATALOG_JSON} aktualisiert.")
        return
    if CATALOG_ERROR:
        raise SystemExit(CATALOG_ERROR)
    heroes = _hero_targets()
    enemies = _enemy_targets()
    if args.manifests_only:
        for target in heroes + enemies:
            sample = os.path.join(target.out_dir, f"{target.prefix}_idle_0.png")
            if not os.path.exists(sample):
                raise SystemExit(f"Frame fehlt: {sample}")
            target.canvas = Image.open(sample).size
        write_manifests(heroes, enemies)
        print(f"Manifeste aus {len(heroes) + len(enemies)} vorhandenen Varianten aktualisiert.")
        return
    selected_heroes = heroes
    selected_enemies = enemies
    if args.targets:
        selected_heroes = []
        selected_enemies = []
        for spec in args.targets:
            if spec.startswith("enemy:"):
                kind = spec.split(":", 1)[1]
                if kind not in ENEMY_CFG:
                    raise SystemExit(f"unbekanntes Monster: {kind}")
                selected_enemies.append(build_enemy(kind))
            else:
                class_id, tier_text = spec.split(":", 1)
                if class_id not in CLASS_TIERS:
                    raise SystemExit(f"unbekannte Klasse: {class_id}")
                tier = int(tier_text)
                if not 1 <= tier <= CLASS_TIERS[class_id]:
                    raise SystemExit(f"{class_id} hat keine Stufe {tier}")
                selected_heroes.append(build_hero(class_id, tier))

    tasks = selected_heroes + selected_enemies
    if args.update_manifest:
        write_sprite_manifest(heroes, enemies)
        print(f"spriteManifest.json aus {len(heroes) + len(enemies)} Varianten aktualisiert.")
        return
    if args.batch and not args.verify:
        raise SystemExit("--batch ist nur zusammen mit --verify sinnvoll")
    if args.verify:
        if args.batch:
            try:
                batch_index, batch_count = (int(part) for part in args.batch.split("/", 1))
            except ValueError as exc:
                raise SystemExit(f"--batch erwartet INDEX/COUNT: {args.batch!r}") from exc
            if batch_count < 1 or not 1 <= batch_index <= batch_count:
                raise SystemExit(f"--batch außerhalb von 1..{batch_count}: {args.batch!r}")
            ordered = sorted(tasks, key=lambda target: target.prefix)
            tasks = [
                target
                for index, target in enumerate(ordered)
                if index % batch_count == batch_index - 1
            ]
        manifest = load_sprite_manifest()
        expected = {entry["id"]: entry for entry in manifest.get("targets", [])}
        if len(expected) != len(heroes) + len(enemies):
            raise SystemExit(
                f"spriteManifest.json enthält {len(expected)} Targets, "
                f"erwartet {len(heroes) + len(enemies)} – --update-manifest ausführen"
            )
        missing = [target.prefix for target in tasks if target.prefix not in expected]
        if missing:
            raise SystemExit(f"Targets fehlen im Manifest: {', '.join(missing)}")
        print(f"Prüfe {len(tasks)} Varianten mit je {FRAME_COUNT} Frames …")
        failures: list[str] = []
        with ProcessPoolExecutor(max_workers=max(1, args.workers)) as pool:
            futures = {
                pool.submit(verify_target, task, expected[task.prefix]): task
                for task in tasks
            }
            for future in as_completed(futures):
                target = futures[future]
                errors = future.result()
                if errors:
                    failures.extend(errors)
                    print(f"  ✗ {target.label}: {len(errors)} Abweichung(en)")
                else:
                    print(f"  ✓ {target.label}")
        if failures:
            print(f"{len(failures)} Abweichungen:", file=sys.stderr)
            for failure in failures:
                print(f"  - {failure}", file=sys.stderr)
            raise SystemExit(1)
        print(f"Parity OK: {len(tasks) * FRAME_COUNT} Frames.")
        return
    fingerprints = {target.prefix: target_fingerprint(target) for target in tasks}
    cache = load_build_cache()
    cache_targets: dict[str, dict] = dict(cache.get("targets", {}))
    results: list[Target] = []
    pending: list[Target] = []
    for target in tasks:
        entry = cache_targets.get(target.prefix, {})
        if not args.force and cache_is_valid(target, entry, fingerprints[target.prefix]):
            results.append(target)
            if entry.get("canvas"):
                target.canvas = tuple(entry["canvas"])
            print(f"  · {target.label}: Cache gültig, übersprungen")
        else:
            pending.append(target)

    if pending:
        print(
            f"Baue {len(pending)} von {len(tasks)} Varianten mit je {FRAME_COUNT} Frames "
            f"({args.workers} Prozesse) …"
        )
        with ProcessPoolExecutor(max_workers=max(1, args.workers)) as pool:
            futures = {pool.submit(build_target, task): task for task in pending}
            for future in as_completed(futures):
                target = future.result()
                results.append(target)
                cache_targets[target.prefix] = _cache_entry(
                    target, fingerprints[target.prefix]
                )
                # Fortschritt sofort atomar sichern: Wird der Prozess nach
                # diesem Target abgebrochen, muss der nächste Lauf nicht alle
                # bereits fertigen Varianten erneut rendern.
                write_build_cache(cache_targets)
                if target.role == "hero":
                    update_manifests([target], [])
                else:
                    update_manifests([], [target])
                print(
                    f"  ✓ {target.label}: {FRAME_COUNT} Frames, "
                    f"Leinwand {target.canvas[0]}×{target.canvas[1]}"
                )
    else:
        print(f"Alle {len(tasks)} Varianten sind aktuell – kein Frame neu gerendert.")

    # ProcessPoolExecutor liefert Kopien zurück; die Canvas-Werte der
    # ursprünglichen Target-Objekte müssen für die Manifeste übernommen werden.
    finished = {target.prefix: target for target in results}
    for target in heroes + enemies + selected_heroes + selected_enemies:
        if target.prefix in finished:
            target.canvas = finished[target.prefix].canvas

    current_ids = {target.prefix for target in heroes + enemies}
    cache_targets = {
        key: value for key, value in cache_targets.items() if key in current_ids
    }
    write_build_cache(cache_targets)

    if args.prune:
        removed = prune_orphan_frames(heroes, enemies)
        print(f"{len(removed)} verwaiste Frame-Datei(en) entfernt.")

    # Ein vollständiger Lauf schreibt alle Einträge kanonisch; ein Einzellauf
    # merged nur seine Targets und lässt die übrigen unangetastet.
    if len(selected_heroes) == len(heroes) and len(selected_enemies) == len(enemies):
        write_manifests(heroes, enemies)
        write_sprite_manifest(heroes, enemies)
    else:
        update_manifests(selected_heroes, selected_enemies)
        print("Manifeste aktualisiert.")
    print(f"Fertig: {len(results) * FRAME_COUNT} Frames.")


if __name__ == "__main__":
    main()
