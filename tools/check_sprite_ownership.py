#!/usr/bin/env python3
"""Prüft die Besitzverhältnisse der gebackenen Figuren.

Der Test arbeitet auf den Ebenen des Rigs, nicht auf den fertigen Frames:
- Der Körper darf keine Fläche der bewegten Gliedmaße enthalten. Geprüft wird
  eine breite vordere Armspur (Schulter bis Hand) außerhalb der Schulterfassung
  und des zentralen Torsos. Ein zurückgebliebener Ärmel oder eine zweite Hand
  würde diese Fläche deutlich füllen.
- Hand und Waffe müssen den Arm berühren – im Ruhezustand und in allen
  relevanten Posen, inklusive der zusätzlichen Handgelenksdrehung.
- Bei Kreaturen dürfen Körper und bewegte Gruppen (Kopf, Beine, Schwanz,
  Flügel) keine gemeinsame Fläche besitzen; zusätzlich wird jeder der elf
  Zustände in seiner stärksten Pose gerendert, damit kein Zustand leer bleibt.

Der Test läuft über alle 44 Varianten (32 Helden, 12 Monster) und wird von
`src/game/tests/sprite-ownership.test.ts` über Vitest gestartet.
"""

from __future__ import annotations

import os
import sys

import numpy as np

TOOLS = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS)
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)

import build_frames as bf  # noqa: E402
import sprite_rig as sr  # noqa: E402

# Für jeden Zustand wird genau die Pose mit der größten Gelenkauslenkung
# (Rotationen und Translationen) geprüft. Das ist billiger als alle 107 Frames
# zu rendern, deckt aber weit mehr ab als zwei fest verdrahtete
# Angriffs-Indizes.


def max_pose_index(cfg: dict, state: str, count: int) -> int:
    """Index mit der stärksten Bewegung in einem Zustand."""
    best_index = 0
    best_score = -1.0
    for index in range(count):
        pose = sr.hero_pose(cfg, state, index, count)
        score = sum(
            abs(pose[key])
            for key in (
                "t_rot",
                "h_rot",
                "af_rot",
                "ab_rot",
                "wf_rot",
                "wb_rot",
                "grot",
                "t_dx",
                "t_dy",
                "gdx",
                "gdy",
                "h_dx",
                "h_dy",
                "l_dx",
                "l_dy",
                "r_dx",
                "r_dy",
                "sh_dx",
                "sh_dy",
                "sh_rot",
                "af_dx",
                "af_dy",
                "ab_dx",
                "ab_dy",
                "wf_dx",
                "wf_dy",
                "wb_dx",
                "wb_dy",
            )
        )
        if score > best_score:
            best_score = score
            best_index = index
    return best_index


# Ein einzelner Randpixel darf durch die Masken entstehen; ein abgerissener
# Ärmel oder eine fehlende Hand liegt weit darüber.
BODY_RESIDUAL_LIMIT = 0.02
CREATURE_RESIDUAL_LIMIT = 0.05
OVERLAP_TOLERANCE_PX = 2


def alpha(image) -> np.ndarray:
    return np.asarray(image)[:, :, 3] > 0


def max_creature_pose_index(cfg: dict, state: str, count: int) -> int:
    """Index mit der stärksten Bewegung in einem Kreatur-Zustand."""
    best_index = 0
    best_score = -1.0
    keys = (
        "gdx",
        "gdy",
        "grot",
        "h_rot",
        "l_rot",
        "r_rot",
        "wing_rot",
        "h_dx",
        "h_dy",
        "l_dx",
        "l_dy",
        "r_dx",
        "r_dy",
        "wing_dx",
        "wing_dy",
    )
    for index in range(count):
        pose = sr.creature_pose(cfg, state, index, count)
        score = sum(abs(pose[key]) for key in keys)
        if score > best_score:
            best_score = score
            best_index = index
    return best_index


def creature_state_metrics(rig: sr.Rig) -> list[str]:
    """Jeder der elf Zustände muss auch für Kreaturen rendern."""
    errors: list[str] = []
    for state, count in bf.FRAMES.items():
        index = max_creature_pose_index(rig.cfg, state, count)
        try:
            frame = alpha(sr.render_creature_frame(rig, state, index, count))
        except Exception as exc:  # noqa: BLE001 - Fehler pro Zustand sammeln
            errors.append(f"{state} {index}: Kreatur-Render fehlgeschlagen: {exc}")
            continue
        if not frame.any():
            errors.append(f"{state} {index}: Kreatur-Frame ist leer")
    return errors


def body_mask(rig: sr.Rig) -> np.ndarray:
    """Alle körperfesten Ebenen eines Helden bzw. humanoiden Gegners."""
    body = np.zeros((rig.image.height, rig.image.width), dtype=bool)
    for name in ("torso", "head", "lower_full"):
        body |= alpha(rig.parts[name])
    return body


def dilate(mask: np.ndarray, radius: int = 1) -> np.ndarray:
    out = mask.copy()
    for _ in range(radius):
        grown = out.copy()
        grown[1:, :] |= out[:-1, :]
        grown[:-1, :] |= out[1:, :]
        grown[:, 1:] |= out[:, :-1]
        grown[:, :-1] |= out[:, 1:]
        out = grown
    return out


def touches(a: np.ndarray, b: np.ndarray) -> bool:
    """Berühren sich zwei Masken (auch diagonal) mit höchstens einem Pixel Luft?"""
    return bool((a & dilate(b, 1)).any())


def humanoid_metrics(rig: sr.Rig) -> list[str]:
    """Prüft Arm-/Waffenbesitz eines humanoiden Rigs."""
    errors: list[str] = []
    cfg = rig.cfg
    box = rig.box
    body = body_mask(rig)
    limb = alpha(rig.parts["limb_f"])
    arm = alpha(rig.parts["arm_f"])
    hand = alpha(rig.parts["hand_f"])
    weapon = alpha(rig.parts["weapon_f"])
    accessory = alpha(rig.parts["accessory"])

    width = box[2] - box[0]
    arm_r = float(cfg.get("arm_w", 0.05)) * width
    # Derselbe Körpermittelpunkt, um den `render_hero_frame` den Rumpf dreht.
    body_cx = rig.pivots["hip"][0]

    shoulder_f = rig.pivots["shoulder_f"]
    hand_f = rig.pivots["hand_f"]
    shoulder_b = rig.pivots["shoulder_b"]
    hand_b = rig.pivots["hand_b"]

    # Der hintere Arm bewegt sich nur, wenn er eine sichtbare Zweitwaffe oder
    # einen Orb trägt. Sonst bleibt er absichtlich körperfest und darf nicht
    # als bewegte Gliedmaße zählen.
    weapon_b = alpha(rig.parts["weapon_b"])
    back_moves = bool(weapon_b.any() or accessory.any())
    limb_b = alpha(rig.parts["limb_b"]) if back_moves else np.zeros_like(limb)
    all_limb = limb | limb_b

    socket_f = sr.disk_mask(rig.image.size, shoulder_f, arm_r * 1.05)
    socket_b = sr.disk_mask(rig.image.size, shoulder_b, arm_r * 1.05)
    overlap = body & all_limb & ~(socket_f | socket_b)
    if int(overlap.sum()) > OVERLAP_TOLERANCE_PX:
        errors.append(
            f"Körper und bewegte Gliedmaße überlappen außerhalb der Schulterfassung "
            f"({int(overlap.sum())} px)"
        )

    # Breite vordere Armspur: Ein Ärmel, der im Körper stehen blieb, liegt fast
    # vollständig in diesem Bereich. Der zentrale Torsostreifen wird
    # ausgenommen, weil dort echte Brustfläche liegen darf.
    core = np.zeros_like(body)
    core_half = width * 0.13
    core[:, int(body_cx - core_half) : int(body_cx + core_half)] = True
    for label, shoulder, hand_point, socket in (
        ("vorderen", shoulder_f, hand_f, socket_f),
        ("hinteren", shoulder_b, hand_b, socket_b),
    ):
        if label == "hinteren" and not back_moves:
            continue
        envelope = sr.capsule_mask(
            rig.image.size, shoulder, hand_point, arm_r * 1.3, arm_r * 1.1
        )
        residual = body & envelope & ~socket & ~core
        ratio = float(residual.sum()) / max(1, int(all_limb.sum()))
        if ratio > BODY_RESIDUAL_LIMIT:
            errors.append(
                f"Körper enthält {int(residual.sum())} px der {label} Armspur "
                f"({ratio:.1%} der Gliedmaße, Grenze {BODY_RESIDUAL_LIMIT:.1%})"
            )

    # Eine konfigurierte Waffe bzw. ein Orb darf nicht stillschweigend leer
    # sein; er muss vollständig in der Hand-/Waffenebene liegen. Eine leere
    # Liste ist dagegen die bewusste Entscheidung für eine körperfeste Waffe
    # (gepflanzter Stab) und wird hier nicht als bewaffnete Hand gezählt.
    if cfg.get("weapon_f"):
        if not weapon.any():
            errors.append("konfigurierte Vorderwaffe fehlt")
        elif (weapon & ~hand).any():
            errors.append("Waffe liegt außerhalb der Hand-/Waffenebene")
    if cfg.get("accessory"):
        if not accessory.any():
            errors.append("konfigurierter Zusatzgegenstand fehlt")
        elif (accessory & ~hand).any():
            errors.append("Zusatzgegenstand liegt außerhalb der Hand-/Waffenebene")
    if cfg.get("weapon_b"):
        if not weapon_b.any():
            errors.append("konfigurierte Zweitwaffe fehlt")
        elif (weapon_b & ~alpha(rig.parts["hand_b"])).any():
            errors.append("Zweitwaffe liegt außerhalb der hinteren Hand-/Waffenebene")

    def check_hand(side: str, arm_mask: np.ndarray, hand_mask: np.ndarray) -> None:
        if not hand_mask.any():
            return
        if not arm_mask.any():
            errors.append(f"{side}: Hand/Waffe ohne Arm")
        elif not touches(arm_mask, hand_mask):
            errors.append(f"{side}: Hand/Waffe berührt den Arm nicht")

    check_hand("vorne", arm, hand)
    check_hand("hinten", alpha(rig.parts["arm_b"]), alpha(rig.parts["hand_b"]))
    if cfg.get("hand_only") and not hand.any():
        errors.append("konfigurierte Handmaske ist leer")
    if (cfg.get("weapon_f") or cfg.get("accessory")) and not hand.any():
        errors.append("bewaffnete Figur hat keine vordere Hand-/Waffenebene")
    if cfg.get("weapon_b") and not alpha(rig.parts["hand_b"]).any():
        errors.append("Figur mit Zweitwaffe hat keine hintere Hand-/Waffenebene")

    # Auch in den ausgelenkten Posen muss die Hand am Arm bleiben. Die
    # Handgelenksdrehung sitzt auf dem bereits transformierten Handpunkt.
    for state, count in bf.FRAMES.items():
        index = max_pose_index(cfg, state, count)
        pose = sr.hero_pose(cfg, state, index, count)
        for side, angle_key, wrist_key, shoulder_key, hand_key in (
            ("f", "af_rot", "wf_rot", "shoulder_f", "hand_f"),
            ("b", "ab_rot", "wb_rot", "shoulder_b", "hand_b"),
        ):
            hand_layer = alpha(rig.parts[f"hand_{side}"])
            if not hand_layer.any():
                continue
            posed_arm, posed_hand = sr.hero_limb_layers(
                rig,
                side,
                pose[angle_key],
                pose[wrist_key] * 0.10,
                rig.pivots[shoulder_key],
                rig.pivots[hand_key],
            )
            if not touches(alpha(posed_arm), alpha(posed_hand)):
                errors.append(f"{state} {index}: Hand/Waffe reißt vom Arm ab ({side})")

    # Der Composer muss die bewegte Gliedmaße tatsächlich zeichnen. Ein Test
    # nur auf den Ebenen würde nicht merken, wenn `render_hero_frame` den Arm
    # hinter den Torso legt oder die Waffe vergisst.
    count = bf.FRAMES["attack"]
    pose = sr.hero_pose(cfg, "attack", 5, count)
    rendered = alpha(sr.render_hero_frame(rig, "attack", 5, count))
    for side, angle_key, wrist_key, shoulder_key, hand_key in (
        ("f", "af_rot", "wf_rot", "shoulder_f", "hand_f"),
        ("b", "ab_rot", "wb_rot", "shoulder_b", "hand_b"),
    ):
        if not alpha(rig.parts[f"hand_{side}"]).any():
            continue
        posed_arm, posed_hand = sr.hero_limb_layers(
            rig,
            side,
            pose[angle_key],
            pose[wrist_key] * 0.10,
            rig.pivots[shoulder_key],
            rig.pivots[hand_key],
        )
        visible = sr.compose([posed_arm, posed_hand], rig.image.size)
        visible = sr.translate(
            visible,
            pose["af_dx" if side == "f" else "ab_dx"],
            pose["af_dy" if side == "f" else "ab_dy"],
        )
        if pose["grot"]:
            pivot_y = rig.box[3] - pose["pivot"] * (rig.box[3] - rig.box[1])
            visible = sr.rotate_about(visible, pose["grot"], (body_cx, pivot_y))
        visible = sr.translate(visible, pose["gdx"], pose["gdy"])
        visible_mask = alpha(visible)
        covered = int((rendered & dilate(visible_mask, 4)).sum())
        if visible_mask.any() and covered / int(visible_mask.sum()) < 0.5:
            errors.append(
                f"Attacke 5: bewegte Gliedmaße wird nicht gezeichnet ({side}, "
                f"{covered}/{int(visible_mask.sum())} px sichtbar)"
            )
    return errors


def creature_metrics(rig: sr.Rig) -> list[str]:
    """Kopf, Beine, Schwanz und Flügel dürfen nicht im Körper stecken."""
    errors: list[str] = []
    body = alpha(rig.parts["body"])
    moving = np.zeros_like(body)
    for name in ("head", "legs_l", "legs_r", "wings"):
        if name not in rig.parts:
            continue
        group = alpha(rig.parts[name])
        if not group.any():
            continue
        moving |= group
        # Unabhängig von der Gruppenmaske: Ein zurückgebliebener Kopf oder
        # Flügel liegt auch in der inneren Bounding-Box der bewegten Gruppe.
        ys, xs = np.nonzero(group)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        inset_x = int((x1 - x0) * 0.15)
        inset_y = int((y1 - y0) * 0.15)
        inner = np.zeros_like(body)
        inner[y0 + inset_y : y1 - inset_y, x0 + inset_x : x1 - inset_x] = True
        inner_area = int(inner.sum())
        residual = int((body & inner).sum())
        if inner_area and residual / inner_area > CREATURE_RESIDUAL_LIMIT:
            errors.append(
                f"Körper enthält {residual} px in der inneren {name}-Box "
                f"({residual / inner_area:.1%}, Grenze {CREATURE_RESIDUAL_LIMIT:.0%})"
            )
    overlap = int((body & moving).sum())
    if overlap:
        errors.append(f"Körper enthält {overlap} px einer bewegten Gruppe")
    return errors


def main() -> int:
    targets = [
        bf.build_hero(class_id, tier)
        for class_id, max_tier in bf.CLASS_TIERS.items()
        for tier in range(1, max_tier + 1)
    ] + [bf.build_enemy(kind) for kind in bf.ENEMY_KINDS]

    expected_targets = len(bf._hero_targets()) + len(bf._enemy_targets())
    if len(targets) != expected_targets:
        print(
            f"FEHLER: {len(targets)} Varianten gefunden, erwartet {expected_targets}",
            file=sys.stderr,
        )
        return 1

    failures: list[str] = []
    for target in targets:
        rig = bf._make_rig(target.base, target.cfg)
        if "shoulder_f" in rig.cfg:
            errors = humanoid_metrics(rig)
        else:
            errors = creature_metrics(rig) + creature_state_metrics(rig)
        for error in errors:
            failures.append(f"{target.prefix}: {error}")

    if failures:
        print(f"{len(failures)} Fehler in der Gliedmaßen-Zuordnung:", file=sys.stderr)
        for failure in failures:
            print(f"  - {failure}", file=sys.stderr)
        return 1

    print(
        f"{len(targets)}/{expected_targets} Varianten geprüft: "
        "Körper ohne bewegte Gliedmaße, Hand/Waffe am Arm."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
