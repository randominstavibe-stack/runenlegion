"""
Misst die visuelle und mechanische Ähnlichkeit aller Animationsclips.

Drei Sichten:
  1. Rezept   – Animationsform, Folgeform, Projektil, Farbton, Anzahl/Radius.
  2. Bild     – echte GIF-Frames: Effektmaske, Farbhistogramm, Schwerpunkt,
                Fläche und Zeitverlauf; verglichen als IoU/Kosinus/Korrelation.
  3. Mechanik – Einzeleffekte, Ziele, Statuseffekte, Treffer, Hinrichtung, Rolle.

Zwei Achsen:
  A) T3/T4 gegen T1/T2 derselben Klasse (und klassenübergreifend).
  B) T3/T4 gegen T3/T4 derselben Klasse (Wiederholung innerhalb der hohen Stufen,
     auch über Clip-Arten hinweg: Grundangriff, Fähigkeit, Ultimate).

Ergebnis: artifacts/ability-review/analysis/similarity.json

Der Signatur-Cache liegt in `.cache/ability-review/signatures.json` und wird
über Größe + Änderungszeit der GIFs invalidiert. Wird das Animationssheet neu
gerendert, rechnet die Analyse automatisch neu.
"""
from __future__ import annotations

import colorsys
import hashlib
import json
import math
import os
from itertools import combinations

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
REVIEW = os.path.join(ROOT, "artifacts", "ability-review")
ANALYSIS = os.path.join(REVIEW, "analysis")
SHEET = os.path.join(ROOT, "artifacts", "animation-sheet")
CACHE_DIR = os.path.join(ROOT, ".cache", "ability-review")
CACHE = os.path.join(CACHE_DIR, "signatures.json")

GRID_W, GRID_H = 46, 29
HUD_CROP = 40

clips = json.load(open(os.path.join(ANALYSIS, "clips.json")))["clips"]
manifest = json.load(open(os.path.join(SHEET, "manifest.json")))["clips"]
# Kein Nachbau der Manifest-ID: über Klasse, Stufe, Art und Namen zuordnen.
file_by = {(c["classId"], c["tier"], c["kind"], c["name"]): c["file"] for c in manifest}

GIF_PATHS = {}
for clip in clips:
    key = (clip["classId"], clip["tier"], clip["kind"], clip["name"])
    if key not in file_by:
        raise SystemExit(f"Kein Manifest-Eintrag für {clip['id']} ({key})")
    GIF_PATHS[clip["id"]] = os.path.join(SHEET, file_by[key])


def fingerprint() -> str:
    digest = hashlib.sha1()
    for cid in sorted(GIF_PATHS):
        stat = os.stat(GIF_PATHS[cid])
        digest.update(f"{cid}:{stat.st_size}:{stat.st_mtime_ns};".encode())
    return digest.hexdigest()


def hex_to_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return tuple(int(value[i : i + 2], 16) for i in (0, 2, 4))


def srgb_to_lab(rgb: tuple[float, float, float]) -> tuple[float, float, float]:
    r, g, b = (v / 255.0 for v in rgb)
    r, g, b = ((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in (r, g, b))
    x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047
    y = r * 0.2126 + g * 0.7152 + b * 0.0722
    z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883

    def f(t: float) -> float:
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116

    fx, fy, fz = f(x), f(y), f(z)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))


def delta_e(a: str, b: str) -> float:
    return math.dist(srgb_to_lab(hex_to_rgb(a)), srgb_to_lab(hex_to_rgb(b)))


def clip_frames(path: str, samples: int = 12) -> list[np.ndarray]:
    im = Image.open(path)
    total = getattr(im, "n_frames", 1)
    idx = sorted({min(total - 1, round((i + 0.5) / samples * (total - 1))) for i in range(samples)})
    out: list[np.ndarray] = []
    for i in idx:
        im.seek(i)
        out.append(np.asarray(im.convert("RGB"), dtype=np.float32)[HUD_CROP:, :, :])
    return out


def signature(path: str) -> dict:
    frames = clip_frames(path)
    stack = np.stack(frames)
    median = np.median(stack, axis=0)
    diffs = np.abs(stack - median).max(axis=3)
    mask = np.clip((diffs - 18.0) / 40.0, 0.0, 1.0).max(axis=0)

    h, w = mask.shape
    gh, gw = h // GRID_H, w // GRID_W
    coarse = mask[: gh * GRID_H, : gw * GRID_W].reshape(GRID_H, gh, GRID_W, gw).mean(axis=(1, 3))
    coarse_bin = coarse > 0.12
    area_seq = [float((np.clip((d - 18.0) / 40.0, 0, 1) > 0.12).mean()) for d in diffs]

    strong = mask > 0.35
    if strong.any():
        rgb = np.stack(frames).mean(axis=0)[strong]
        hsv = np.array([colorsys.rgb_to_hsv(*(px / 255.0)) for px in rgb])
        hist, _ = np.histogram(hsv[:, 0], bins=12, range=(0, 1), weights=hsv[:, 1] * hsv[:, 2] + 1e-3)
        hist = hist / (hist.sum() + 1e-9)
        sat, val = float(hsv[:, 1].mean()), float(hsv[:, 2].mean())
    else:
        hist, sat, val = np.zeros(12), 0.0, 0.0

    ys, xs = np.nonzero(coarse_bin)
    if len(xs):
        cx, cy = float(xs.mean() / GRID_W), float(ys.mean() / GRID_H)
        area = float(coarse_bin.mean())
        spread = float((xs.std() / GRID_W + ys.std() / GRID_H) / 2)
    else:
        cx = cy = area = spread = 0.0

    return {"grid": coarse_bin.astype(np.uint8), "hue": hist, "cx": cx, "cy": cy,
            "area": area, "spread": spread, "sat": sat, "val": val, "frames": len(frames),
            "areaSeq": area_seq}


print(f"[analysis] {len(clips)} Clips")
current_fp = fingerprint()
sigs: dict[str, dict] = {}
if os.path.exists(CACHE):
    cached = json.load(open(CACHE))
    if cached.get("fingerprint") == current_fp:
        sigs = {cid: {"grid": np.array(s["grid"], dtype=np.uint8), "hue": np.array(s["hue"]),
                      "cx": s["cx"], "cy": s["cy"], "area": s["area"], "spread": s["spread"],
                      "sat": s["sat"], "val": s["val"], "frames": s["frames"],
                      "areaSeq": s["areaSeq"]} for cid, s in cached["signatures"].items()}
        print(f"[analysis] {len(sigs)} Signaturen aus dem Cache (Fingerabdruck aktuell)")

if not sigs:
    print("[analysis] GIFs werden dekodiert …")
    for i, clip in enumerate(clips):
        sigs[clip["id"]] = signature(GIF_PATHS[clip["id"]])
        if (i + 1) % 24 == 0:
            print(f"[analysis] {i + 1}/{len(clips)}")
    os.makedirs(CACHE_DIR, exist_ok=True)
    json.dump({"fingerprint": current_fp, "signatures": {
        cid: {**{k: v for k, v in s.items() if k in ("cx", "cy", "area", "spread", "sat", "val", "frames")},
              "grid": s["grid"].astype(int).tolist(),
              "hue": np.round(s["hue"], 6).tolist(),
              "areaSeq": [round(x, 5) for x in s["areaSeq"]]}
        for cid, s in sigs.items()}}, open(CACHE, "w"))
    print(f"[analysis] Cache geschrieben: {CACHE}")


def visual_similarity(a: str, b: str) -> dict:
    sa, sb = sigs[a], sigs[b]
    inter = np.logical_and(sa["grid"], sb["grid"]).sum()
    union = np.logical_or(sa["grid"], sb["grid"]).sum()
    iou = float(inter / union) if union else 0.0
    hue_cos = float(np.dot(sa["hue"], sb["hue"]) /
                    (np.linalg.norm(sa["hue"]) * np.linalg.norm(sb["hue"]) + 1e-9))
    centroid = max(0.0, 1 - math.dist((sa["cx"], sa["cy"]), (sb["cx"], sb["cy"])) / 1.414 * 1.4)
    area_ratio = min(sa["area"], sb["area"]) / max(sa["area"], sb["area"], 1e-6)
    ta, tb = np.array(sa["areaSeq"]), np.array(sb["areaSeq"])
    n = min(len(ta), len(tb))
    ta, tb = ta[:n], tb[:n]
    tempo = float(np.corrcoef(ta, tb)[0, 1]) if n > 2 and ta.std() > 1e-6 and tb.std() > 1e-6 else 0.0
    tempo = max(0.0, tempo)
    score = 100 * (0.38 * iou + 0.20 * hue_cos + 0.12 * centroid + 0.10 * area_ratio + 0.20 * tempo)
    return {"iou": round(iou, 4), "hueCos": round(hue_cos, 4), "centroid": round(centroid, 4),
            "areaRatio": round(area_ratio, 4), "tempo": round(tempo, 4), "score": round(score, 1)}


def recipe_similarity(a: dict, b: dict) -> dict:
    va, vb = a.get("vfx") or {}, b.get("vfx") or {}
    if not va or not vb:
        return {"formSame": False, "followSame": False, "projectileSame": False, "deltaE": None, "recipeScore": 0.0}
    form_same = va.get("form") == vb.get("form")
    follow_same = bool(va.get("follow")) and va.get("follow") == vb.get("follow")
    proj_same = bool(va.get("projectile")) and va.get("projectile") == vb.get("projectile")
    sky_same = bool(va.get("sky")) == bool(vb.get("sky"))
    de = delta_e(va.get("color", "#ffffff"), vb.get("color", "#000000"))
    geom = 1 - min(1.0, abs(va.get("size", 40) - vb.get("size", 40)) / 60 +
                   abs(va.get("count", 6) - vb.get("count", 6)) / 18)
    score = (45 if form_same else 0) + (10 if follow_same else 0) + (10 if proj_same else 0)
    score += (8 if sky_same else 0) + max(0.0, 1 - de / 60) * 27 + max(0.0, geom) * 10
    return {"formSame": form_same, "followSame": follow_same, "projectileSame": proj_same,
            "deltaE": round(de, 1), "recipeScore": round(score, 1)}


CONTROL = {"stun", "slow", "frost", "shock"}
DOT = {"burn", "poison", "bleed"}
DEBUFF = {"mark", "sunder", "vulnerable", "hex", "weaken"}
ALLY = {"self", "allAllies", "allyLowest"}


def scope_of(targets: set[str]) -> str:
    if "allEnemies" in targets:
        return "Fläche"
    if targets & {"randomEnemies2", "randomEnemies3"}:
        return "Streu"
    return "Einzel"


def role_of(clip: dict) -> dict:
    """Spielgefühl-Rolle: Reichweite + Zweck; Stütze ist Rolle oder Zusatz."""
    effects = clip.get("effectList") or []
    damage = [e for e in effects if e["kind"] == "damage"]
    support = [e for e in effects if e["kind"] in ("heal", "shield", "cleanse")
               or (e["kind"] == "buff" and e["target"] in ALLY and e["target"] != "self")]
    statuses = {e["status"] for e in effects if e.get("status")}
    enemy_status = [e for e in effects if e.get("status") and e["target"] not in ALLY]

    def status_purpose() -> str | None:
        if statuses & CONTROL:
            return "Kontrolle"
        if statuses & DOT:
            return "Schaden über Zeit"
        if statuses & DEBUFF:
            return "Entkräftung"
        return None

    if damage:
        scope = scope_of({e["target"] for e in damage})
        if any(e.get("execute") for e in effects) or clip.get("execute"):
            purpose = "Hinrichtung"
        else:
            purpose = status_purpose() or "Burst"
        if support:
            purpose = f"{purpose} + Stütze"
        return {"scope": scope, "purpose": purpose, "label": f"{scope} · {purpose}",
                "support": bool(support), "damage": True}

    # Kein Direktschaden, aber Gegner-Status (z. B. Brand auf alle): Das ist Schaden über Zeit.
    if enemy_status:
        scope = scope_of({e["target"] for e in enemy_status})
        purpose = status_purpose() or "Entkräftung"
        if support:
            purpose = f"{purpose} + Stütze"
        return {"scope": scope, "purpose": purpose, "label": f"{scope} · {purpose}",
                "support": bool(support), "damage": False}

    scope = "Gruppe" if any(e["target"] == "allAllies" for e in support) else "Einzel"
    return {"scope": scope, "purpose": "Stütze", "label": f"{scope} · Stütze",
            "support": True, "damage": False}


def _role_selftest() -> None:
    """Drei Muster, die die Urteile tragen — verhindert stille Drift der Rollenlogik."""
    burn_all = {"execute": None, "effectList": [
        {"kind": "status", "target": "allEnemies", "status": "burn"},
        {"kind": "heal", "target": "self", "power": 0.3}]}
    assert role_of(burn_all)["label"] == "Fläche · Schaden über Zeit + Stütze"
    heal_all = {"execute": None, "effectList": [
        {"kind": "heal", "target": "allAllies", "power": 1},
        {"kind": "buff", "target": "allAllies", "buff": "haste"}]}
    assert role_of(heal_all)["label"] == "Gruppe · Stütze"
    strike = {"execute": None, "effectList": [
        {"kind": "damage", "target": "front", "power": 2},
        {"kind": "status", "target": "front", "status": "stun"},
        {"kind": "shield", "target": "allAllies", "power": 0.5}]}
    assert role_of(strike)["label"] == "Einzel · Kontrolle + Stütze"


_role_selftest()


def mechanics(a: dict, b: dict) -> dict:
    ta, tb = set(a["targets"]), set(b["targets"])
    sa, sb = set(a["statuses"]), set(b["statuses"])
    ea, eb = set(a["effects"]), set(b["effects"])
    target_j = len(ta & tb) / len(ta | tb | {"_"})
    status_j = len(sa & sb) / len(sa | sb) if sa | sb else 0
    effect_j = len(ea & eb) / len(ea | eb | {"_"})
    ra, rb = role_of(a), role_of(b)
    score = 100 * (0.35 * target_j + 0.25 * status_j + 0.20 * effect_j + (0.20 if ra["label"] == rb["label"] else 0))
    return {"targetJaccard": round(target_j, 3), "statusJaccard": round(status_j, 3),
            "effectJaccard": round(effect_j, 3), "sharedStatuses": sorted(sa & sb),
            "sameRole": ra["label"] == rb["label"], "roleA": ra["label"], "roleB": rb["label"],
            "sameElement": a["element"] == b["element"], "sameHits": a["hits"] == b["hits"],
            "mechScore": round(score, 1)}


def rank(clip: dict, pool: list[dict]) -> list[dict]:
    out = []
    for cand in pool:
        vis, rec, mech = visual_similarity(clip["id"], cand["id"]), recipe_similarity(clip, cand), mechanics(clip, cand)
        combined = 0.45 * vis["score"] + 0.35 * rec["recipeScore"] + 0.20 * mech["mechScore"]
        out.append({"refId": cand["id"], "refName": cand["name"],
                    "refTier": cand["tier"],
                    "refForm": (cand.get("vfx") or {}).get("form", "Klassen-Inszenierung"),
                    "score": round(combined, 1), "visual": vis, "recipe": rec, "mech": mech})
    # Eine Metrik für Auswahl, Sortierung und Anzeige: der Bildscore.
    out.sort(key=lambda r: (r["visual"]["score"], r["score"]), reverse=True)
    return out


# ---------------------------------------------------------------- Baselines
baseline_by_class: dict[str, list[float]] = {}
for cls in {c["classId"] for c in clips}:
    pool = [c for c in clips if c["classId"] == cls and c["tier"] <= 2 and c["kind"] in ("ability", "basic")]
    baseline_by_class[cls] = [visual_similarity(a["id"], b["id"])["score"] for a, b in combinations(pool, 2)]
all_baseline = [v for vals in baseline_by_class.values() for v in vals]
baseline_stats = {
    "median": round(float(np.median(all_baseline)), 1),
    "p90": round(float(np.percentile(all_baseline, 90)), 1),
    "p95": round(float(np.percentile(all_baseline, 95)), 1),
    "max": round(float(np.max(all_baseline)), 1),
}

# ---------------------------------------------------------------- Auswertung
results: dict[str, dict] = {}
for clip in clips:
    if clip["tier"] < 3:
        continue
    cid = clip["id"]
    kind = clip["kind"]
    # Grundangriffe und Fähigkeiten werden gegen alle niedrigen Clips gestellt,
    # Ultimaten nur gegen Ultimaten (nur sie haben eine eigene Bühne).
    lower_kinds = ("basic", "ability") if kind != "ultimate" else ("ultimate",)
    lower_same = [c for c in clips if c["classId"] == clip["classId"] and c["tier"] <= 2 and c["kind"] in lower_kinds]

    # Wiederholungen im hohen Kit: über alle Clip-Arten, ohne Ultimaten (die haben keine Form).
    peer = [c for c in clips if c["classId"] == clip["classId"] and c["tier"] >= 3 and c["id"] != cid
            and c["kind"] != "ultimate"]

    ranked_same = rank(clip, lower_same)
    ranked_peer = rank(clip, peer)
    best_same = ranked_same[0] if ranked_same else None
    best_peer = ranked_peer[0] if ranked_peer else None

    own_form = (clip.get("vfx") or {}).get("form")
    same_form_lower = [c for c in lower_same if own_form and (c.get("vfx") or {}).get("form") == own_form]
    same_form_peer = [c for c in peer if own_form and (c.get("vfx") or {}).get("form") == own_form]
    by_ref = {r["refId"]: r for r in ranked_same + ranked_peer}

    cause = "none"
    if kind == "ultimate":
        verdict, cause = "bauartgleich", "lower"
    elif same_form_lower and same_form_peer:
        de = min(delta_e(clip["vfx"]["color"], c["vfx"]["color"]) for c in same_form_lower)
        verdict, cause = (("klon", "both") if de < 40 else ("recycle", "both"))
    elif same_form_lower:
        de = min(delta_e(clip["vfx"]["color"], c["vfx"]["color"]) for c in same_form_lower)
        verdict, cause = (("klon", "lower") if de < 40 else ("recycle", "lower"))
    elif same_form_peer:
        verdict, cause = "recycle", "peer"
    else:
        role_match = next((r for r in ranked_same if r["mech"]["sameRole"]), None)
        verdict, cause = ("rolle", "role") if role_match else ("eigen", "none")

    # Eine einzige Evidenzreferenz je Urteil: die Stelle, die den Befund trägt.
    if kind == "ultimate":
        evidence = best_same
    elif cause in ("lower", "both"):
        pool = [by_ref[c["id"]] for c in same_form_lower if c["id"] in by_ref]
        evidence = max(pool, key=lambda r: r["visual"]["score"]) if pool else best_same
    elif cause == "peer":
        pool = [by_ref[c["id"]] for c in same_form_peer if c["id"] in by_ref]
        evidence = max(pool, key=lambda r: r["visual"]["score"]) if pool else best_peer
    elif cause == "role":
        evidence = next((r for r in ranked_same if r["mech"]["sameRole"]), best_same)
    else:
        evidence = best_same

    results[cid] = {
        "id": cid,
        "verdict": verdict,
        "cause": cause,
        "role": role_of(clip)["label"],
        "evidenceRef": evidence,
        # Die beste T1/T2-Referenz getrennt vom Urteilszeugen: Bei „peer“ ist
        # evidenceRef ein hoher Clip, die Baseline braucht aber T1/T2.
        "bestLower": best_same,
        "sameFormLower": [{"id": c["id"], "name": c["name"], "tier": c["tier"],
                           "form": (c.get("vfx") or {}).get("form")} for c in same_form_lower],
        "sameFormPeer": [{"id": c["id"], "name": c["name"], "tier": c["tier"], "kind": c["kind"],
                          "form": (c.get("vfx") or {}).get("form")} for c in same_form_peer],
    }

# ---------------------------------------------------- Ultimaten-Bauartgleichheit
ult_matrix: dict[str, dict] = {}
for cls in {c["classId"] for c in clips}:
    tiers = [c for c in clips if c["classId"] == cls and c["kind"] == "ultimate"]
    pairs = {}
    for a, b in combinations(tiers, 2):
        pairs[f"{a['tier']}-{b['tier']}"] = visual_similarity(a["id"], b["id"])["score"]
    ults = sorted(tiers, key=lambda c: c["tier"])
    ult_matrix[cls] = {"names": {str(c["tier"]): c["name"] for c in ults}, "pairs": pairs,
                       "mean": round(float(np.mean(list(pairs.values()))), 1),
                       "min": round(float(np.min(list(pairs.values()))), 1)}

# ---------------------------------------------------- Formnutzung
form_usage: dict[str, list[dict]] = {}
for c in clips:
    form = (c.get("vfx") or {}).get("form")
    if not form:
        continue
    form_usage.setdefault(form, []).append(
        {"id": c["id"], "name": c["name"], "classId": c["classId"], "tier": c["tier"], "kind": c["kind"]})

form_stats = sorted(({"form": f, "count": len(v), "clips": v} for f, v in form_usage.items()),
                    key=lambda x: x["count"], reverse=True)

# ---------------------------------------------------- Metrik-Validierung
same_form_scores, diff_form_scores = [], []
pool = [c for c in clips if c["kind"] != "ultimate"]
for a, b in combinations(pool, 2):
    fa, fb = (a.get("vfx") or {}).get("form"), (b.get("vfx") or {}).get("form")
    if not fa or not fb:
        continue
    score = visual_similarity(a["id"], b["id"])["score"]
    (same_form_scores if fa == fb else diff_form_scores).append(score)

validation = {
    "sameFormMean": round(float(np.mean(same_form_scores)), 1),
    "diffFormMean": round(float(np.mean(diff_form_scores)), 1),
    "sameFormMedian": round(float(np.median(same_form_scores)), 1),
    "diffFormMedian": round(float(np.median(diff_form_scores)), 1),
    "pairs": len(same_form_scores) + len(diff_form_scores),
}

summary = {
    "clips": len(clips),
    "lowerClips": sum(1 for c in clips if c["tier"] <= 2),
    "highClips": sum(1 for c in clips if c["tier"] >= 3),
    "baseline": baseline_stats,
    "verdictCounts": {k: sum(1 for r in results.values() if r["verdict"] == k)
                      for k in ("klon", "recycle", "rolle", "eigen", "bauartgleich")},
    "forms": len(form_stats),
    "formClips": sum(f["count"] for f in form_stats),
    "validation": validation,
}

out = {"summary": summary, "results": results, "ultMatrix": ult_matrix, "formStats": form_stats,
       "baselineByClass": {k: {"median": round(float(np.median(v)), 1),
                               "p95": round(float(np.percentile(v, 95)), 1),
                               "pairs": len(v)}
                           for k, v in baseline_by_class.items()}}
with open(os.path.join(ANALYSIS, "similarity.json"), "w") as fh:
    json.dump(out, fh, indent=1)

print("\n[analysis] Summary", json.dumps(summary, indent=1))
print("\n[analysis] Urteile:")
for clip in clips:
    if clip["tier"] < 3:
        continue
    r = results[clip["id"]]
    ev = r["evidenceRef"]
    print(f"  {r['verdict']:11s} T{clip['tier']} {clip['kind'][:4]:4s} {clip['name'][:26]:26s} "
          f"| {r['role'][:34]:34s} | -> {ev['refName'][:22] if ev else '-':22s} "
          f"{('T' + str(ev['refTier'])) if ev else '':3s} form {ev['refForm'] if ev else '-':13s} "
          f"score {ev['score'] if ev else 0:5.1f}")
