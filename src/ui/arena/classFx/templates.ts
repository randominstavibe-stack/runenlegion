/**
 * Komponierte Pixel-Frame-Vorlagen für Wirken und Einschläge der T3/T4-Kits.
 *
 * Jede Vorlage zeichnet einen vollständigen, zeitbasierten Effekt um den
 * Ankerpunkt des Arena-Hakens (Wirker bei `cast`, Ziel bei `impact`).
 * `grand` ist der T4-Schalter: größere Flächen, mehr Partikel, zusätzliche
 * Ringe und eine längere Nachwirkung, damit T4 sichtbar gewaltiger ist.
 */
import type { ArenaFx } from '../timeline';
import {
  type Glyph,
  type Pal,
  type WeaponKind,
  TAU,
  burstShards,
  burstSparks,
  clamp,
  clamp01,
  drawClone,
  drawChain,
  drawCrown,
  drawDawn,
  drawDome,
  drawFissure,
  drawFigure,
  drawHalo,
  drawHawk,
  drawPillar,
  drawPortal,
  drawRift,
  drawRoots,
  drawScytheSweep,
  drawSigil,
  drawSoul,
  drawWeapon,
  drawWings,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  risingMotes,
  rng,
  seg,
  slashSweep,
  withFrame,
} from './kit';
import type { PixelPainter } from '../pixelfx';

export interface CastState {
  age: number;
  hit: number;
  dur: number;
  charge: number;
  fade: number;
  sig: number;
  hx: number;
  hy: number;
  s: number;
}

export interface CastOpts {
  glyph?: Glyph;
  hand?: [number, number];
  /** Zusätzliches Motiv, das vor Kugel und Abschuss gezeichnet wird. */
  overlay?: (p: PixelPainter, st: CastState) => void;
}

/** Standard-Wirken: Runenkreis, einfliegende Funken, ladende Kugel, Abschuss zum Ziel. */
export function castStandard(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: CastOpts = {},
): void {
  const age = fx.age / 1000;
  const hit = clamp((fx.lead ?? 220) / 1000, 0.1, 0.4);
  const dur = hit + 0.36 + (grand ? 0.12 : 0);
  if (age < 0 || age > dur) return;
  const boost = grand ? 1.22 : 1;
  const charge = ease.outCubic(seg(age, 0, hit * 0.88));
  const fade = 1 - seg(age, hit + 0.1, dur);
  const sig = seg(age, 0.004, 0.085) * (1 - seg(age, hit + 0.2, dur));
  const hx = opts.hand?.[0] ?? 10;
  const hy = opts.hand?.[1] ?? -46;
  const s = (2 + 5.2 * charge) * boost;
  const st: CastState = { age, hit, dur, charge, fade, sig, hx, hy, s };

  withFrame(ctx, 320, 300, 160, 240, fx.x, fx.y, (p) => {
    if (sig > 0.01) {
      drawSigil(p, 0, 0.5, 32 * boost + 2, 9.5 * boost, pal, 0.85 * sig, age * 1.4, opts.glyph ?? 'rune');
      if (grand) ellipseRing(p, 0, 0.5, 48, 13.5, 1.8, pal.light, 0.55 * sig, -age * 0.9);
      p.glow(0, 1, 38 * boost, pal.dim, 0.32 * sig);
    }
    // Aufsteigende Funken am Wirker
    risingMotes(p, age, {
      seed: 0x51c0 + (grand ? 7 : 0),
      count: grand ? 14 : 9,
      x: [-26 * boost, 26 * boost],
      y: 0,
      t0: 0.01,
      d: [0, 0.12],
      rise: [18, 42 * boost],
      life: [0.26, 0.5],
      colors: [pal.light, pal.pale, pal.accentPale],
      sparkleEvery: 3,
    });
    opts.overlay?.(p, st);
    if (fade > 0.01) {
      // Ladende Kugel an der Hand
      p.circle(hx, hy, s + 2.4, (d) => (d < 0.36 ? pal.white : d < 0.68 ? pal.pale : pal.mid), (d) => fade * (d < 0.82 ? 0.95 : 0.55));
      p.sparkle(hx, hy, s * 1.1 + 1.5 * charge, pal.pale, pal.white, 0.92 * charge * fade);
      p.arc(hx, hy, s + 5 * boost, 1.5, age * 6, age * 6 + Math.PI * 1.25, pal.light, 0.6 * charge * fade);
      p.arc(hx, hy, s + 8 * boost, 1.1, -age * 4.6, -age * 4.6 + Math.PI * 0.9, pal.mid, 0.5 * charge * fade);
      p.glow(hx, hy, (14 + 20 * charge) * (grand ? 1.25 : 1), pal.mid, 0.42 * charge * fade);
      // Einfliegende Staubfäden
      const r = rng(0x51c1 + (grand ? 7 : 0));
      const n = grand ? 18 : 12;
      for (let i = 0; i < n; i++) {
        const a0 = r.range(0, TAU);
        const r0 = r.range(22, 44) * boost;
        const life = r.range(hit * 0.8, hit * 1.25);
        const delay = r.range(0, hit * 0.25);
        const spin = r.range(-2.4, 2.4);
        const col = r.pick([pal.light, pal.pale, pal.accentPale]);
        const q = (age - delay) / life;
        if (q <= 0 || q >= 1) continue;
        const rad = r0 * (1 - ease.inCubic(q));
        const ang = a0 + spin * q * q;
        const x = hx + Math.cos(ang) * rad;
        const y = hy + Math.sin(ang) * rad * 0.86;
        const q2 = Math.max(0, q - 0.22);
        const rad2 = r0 * (1 - ease.inCubic(q2));
        const ang2 = a0 + spin * q2 * q2;
        p.line(hx + Math.cos(ang2) * rad2, hy + Math.sin(ang2) * rad2 * 0.86, x, y, (u) => (u > 0.55 ? pal.pale : col), 0.35 + 0.6 * q);
      }
    }
    // Abschuss: Blitz an der Hand und Strahl in Zielrichtung
    const rel = Math.max(0.04, hit - 0.045);
    if (age >= rel && age < rel + 0.3) {
      const u = seg(age, rel, rel + 0.3);
      const k = 1 - u;
      const fl = 1 - seg(age, rel, rel + 0.09);
      if (fl > 0.01) flashAt(p, hx, hy, (7 + (grand ? 5 : 0)) + 13 * fl, pal, fl);
      const tx = clamp(((fx.toX ?? fx.x + 160) - fx.x) / 2, -140, 140);
      const ty = clamp(((fx.toY ?? fx.y) - fx.y) / 2 - 24, -90, 16);
      const ang = Math.atan2(ty - hy, tx - hx);
      const len = Math.hypot(tx - hx, ty - hy) * ease.outCubic(seg(age, rel, rel + 0.08));
      if (len > 3 && k > 0.01) {
        const ex = hx + Math.cos(ang) * len;
        const ey = hy + Math.sin(ang) * len;
        p.beam(hx, hy, ex, ey, 5 + (grand ? 2.6 : 0), (_uu, v) => (v < 0.3 ? pal.white : v < 0.62 ? pal.pale : pal.mid), (_uu, v) => k * k * (1 - v * v));
        p.beam(hx, hy, ex, ey, 2, () => pal.white, (_uu, v) => k * (1 - v * v));
        p.glowLine(hx, hy, ex, ey, 11, pal.mid, 0.45 * k);
      }
    }
    // Nachglühende Funken
    if (age > rel + 0.05) {
      const r = rng(0x77a1);
      const n = grand ? 12 : 8;
      for (let i = 0; i < n; i++) {
        const a = r.range(0, TAU);
        const sp = r.range(18, 50);
        const life = r.range(0.18, 0.32);
        const d = r.range(0, 0.05);
        const q = (age - rel - 0.05 - d) / life;
        if (q <= 0 || q >= 1) continue;
        const x = hx + Math.cos(a) * sp * q;
        const y = hy + Math.sin(a) * sp * q * 0.8 - 6 * q;
        p.sparkle(x, y, 1.5 * (1 - q) + 0.5, pal.mid, pal.white, (1 - q) * 0.8);
      }
    }
  });
}

// ── Wirken-Motive (Overlays) ────────────────────────────────────────────────

/** Standarte schlägt in den Boden, Lichtketten laufen zur Gruppe. */
export function ovBanner(pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const k = st.sig;
    if (k <= 0.01) return;
    const drop = ease.outCubic(seg(st.age, 0, Math.min(0.16, st.hit * 0.7)));
    const bx = -16;
    const top = lerp(-160, -116 - (grand ? 12 : 0), drop);
    // Stange
    p.beam(bx, 0, bx, top, 2.6, (u) => (u > 0.7 ? pal.pale : pal.mid), () => k * 0.96);
    p.circle(bx, top - 2, 2.6, (d) => (d < 0.5 ? pal.white : pal.pale), () => k);
    // Tuch mit Wellen
    const w = (grand ? 36 : 30) * drop;
    const hh = grand ? 34 : 28;
    p.shade(bx + 1, top, bx + 1 + w, top + hh, (x, y, o) => {
      const u = (x - bx - 1) / Math.max(1, w);
      const v = (y - top) / hh;
      const wave = Math.sin(u * 5 - st.age * 14) * 2.2 * u;
      const shift = y - top + wave;
      if (shift < 0 || shift > hh) return;
      if (v > 0.88 || u > 0.92) {
        o.c = pal.pale;
        o.a = 0.85 * k;
        return;
      }
      o.c = (v > 0.42 && v < 0.58) || (u > 0.3 && u < 0.42) ? pal.light : pal.base;
      o.a = k * (0.72 + 0.18 * Math.sin(u * 9 + v * 6));
    });
    // Ketten aus Licht zu den Verbündeten (nach links)
    for (let i = 0; i < (grand ? 3 : 2); i++) {
      const py = -62 - i * 18;
      drawChain(p, bx, py, bx - (grand ? 128 : 104), -16 - i * 8, 0, ease.outCubic(seg(st.age, 0.04 + i * 0.04, 0.24 + i * 0.04)), pal, 0.9 * k, 14 + i * 5, 1.1);
    }
    // Aufschlagring am Boden
    const q = seg(st.age, 0.03, 0.24);
    if (q > 0 && q < 1) {
      ellipseRing(p, bx, 0.5, 12 + 34 * ease.outCubic(q), 4 + 10 * ease.outCubic(q), 2.2, pal.pale, 0.85 * (1 - q));
      p.glow(bx, 1, 30, pal.light, 0.34 * (1 - q));
    }
  };
}

/** Waffe wird über dem Wirker emporgehoben. */
export function ovWeapon(kind: WeaponKind, pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    if (st.fade <= 0.01) return;
    const g = st.charge;
    const len = (grand ? 58 : 46) * (0.7 + 0.3 * g);
    const wx = 14;
    const wy = -52 - g * 6;
    drawWeapon(p, wx, wy, len, -Math.PI / 2 + 0.38 - g * 0.22, pal, Math.min(1, 0.35 + g) * st.fade, kind);
    p.arc(wx, wy, len * 0.72, 1.4, st.age * 5, st.age * 5 + Math.PI * 1.1, pal.light, 0.45 * g * st.fade);
    if (grand) p.arc(wx, wy, len * 0.9, 1.1, -st.age * 4, -st.age * 4 + Math.PI * 0.8, pal.accentPale, 0.4 * g * st.fade);
  };
}

/** Bogen spannt sich mit Pfeil. */
export function ovBow(pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const k = seg(st.age, 0, 0.08) * st.fade;
    if (k <= 0.01) return;
    const g = st.charge;
    const bx = 8;
    const by = -52;
    const r = (grand ? 30 : 26) * (0.82 + 0.18 * g);
    p.arc(bx, by, r, 2.6, -Math.PI * 0.56, Math.PI * 0.56, (_u, v) => (v > 0.5 ? pal.pale : pal.mid), () => k * 0.95);
    p.line(bx + Math.cos(-Math.PI * 0.56) * r, by + Math.sin(-Math.PI * 0.56) * r, bx + 4 - g * 8, by, () => pal.accentPale, () => k * 0.8);
    p.line(bx + 4 - g * 8, by, bx + Math.cos(Math.PI * 0.56) * r, by + Math.sin(Math.PI * 0.56) * r, () => pal.accentPale, () => k * 0.8);
    const ay = bx + 4 - g * 8;
    p.beam(ay, by, bx + r + 6, by, 2.2, (u) => (u > 0.7 ? pal.white : pal.pale), () => k);
    p.dot(bx + r + 6, by, pal.white, k);
    p.sparkle(bx + r + 6, by, 2.2 + 2 * g, pal.pale, pal.white, k * (0.5 + 0.5 * g));
  };
}

/** Spiegelbilder / Nachbilder stellen sich hinter dem Wirker auf. */
export function ovClones(pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const k = seg(st.age, 0.01, 0.1) * st.fade;
    if (k <= 0.01) return;
    const n = grand ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const q = i / (n - 1);
      const x = lerp(-56, 6, q);
      const y = -q * 4;
      const flick = 0.45 + 0.4 * Math.sin(st.age * 22 + i * 1.7);
      const appear = seg(st.age, 0.01 + i * 0.02, 0.09 + i * 0.02);
      drawClone(p, x, y, 46 + (grand ? 4 : 0), pal, k * flick * appear, -1, 0);
      ellipseRing(p, x, y + 0.5, 12, 3.4, 1.4, pal.mid, 0.6 * k * appear);
    }
    // Spannfaden zwischen den Klonen
    if (st.age > 0.06) {
      const fk = seg(st.age, 0.06, 0.14) * st.fade;
      for (let i = 0; i < n - 1; i++) {
        const x0 = lerp(-56, 6, i / (n - 1));
        const x1 = lerp(-56, 6, (i + 1) / (n - 1));
        p.line(x0, -48, x1, -52 - (i % 2) * 6, () => pal.pale, () => fk * 0.85);
      }
      p.sparkle(6, -58, 2.2, pal.pale, pal.white, fk);
    }
  };
}

/** Morgenhorizont öffnet sich über der Hand. */
export function ovDawn(pal: Pal, grand: boolean, disc = false): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const open = ease.outCubic(seg(st.age, 0.01, Math.min(0.2, st.hit * 0.9)));
    const k = open * st.fade;
    if (k <= 0.01) return;
    drawDawn(p, 8, -108 - (grand ? 6 : 0), (grand ? 24 : 19) + 4 * st.charge, pal, 0.92 * k, 0.55 + 0.45 * open, true);
    if (disc) {
      const dy = st.hy - 10 + Math.sin(st.age * 8) * 1.5;
      p.circle(12, dy, (grand ? 13 : 10) * (0.7 + 0.3 * st.charge), (d) => (d < 0.4 ? pal.white : d < 0.72 ? pal.pale : pal.light), (d) => k * (d < 0.85 ? 0.95 : 0.6));
      p.glow(12, dy, 28, pal.light, 0.45 * k);
      if (grand) ellipseRing(p, 12, dy, 16, 16, 1.2, pal.pale, 0.6 * k, st.age * 2);
    }
  };
}

/** Flügel und Halo entfalten sich. */
export function ovWings(pal: Pal, grand: boolean, halo = true): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const open = ease.outCubic(seg(st.age, 0.01, Math.min(0.22, st.hit * 0.85)));
    const k = open * st.fade;
    if (k <= 0.01) return;
    drawWings(p, -2, -58, (grand ? 74 : 58), pal, 0.92 * k, open, grand ? 5 : 4, 0.52);
    if (halo) drawHalo(p, 0, -106 - (grand ? 4 : 0), 15 + (grand ? 4 : 0), 4.6 + (grand ? 1.2 : 0), pal, 0.95 * k, st.age * 2.2, grand ? 8 : 6);
    if (grand) {
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.5;
        const len = 36 + open * 20;
        p.beam(0, -92, Math.cos(a) * len, -92 + Math.sin(a) * len, 2, (u) => (u > 0.7 ? pal.pale : pal.light), (u) => 0.5 * k * (1 - u));
      }
    }
  };
}

/** Halo kreist über dem Wirker und wirft Funkenbögen. */
export function ovHalo(pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const open = ease.outCubic(seg(st.age, 0.01, Math.min(0.2, st.hit * 0.85)));
    const k = open * st.fade;
    if (k <= 0.01) return;
    drawHalo(p, 0, -104, (grand ? 30 : 23) + 3 * st.charge, (grand ? 9 : 7.4) + st.charge, pal, 0.95 * k, st.age * 2.4, grand ? 8 : 6);
    for (let i = 0; i < (grand ? 6 : 4); i++) {
      const a = st.age * 3 + i * 1.6;
      const r = 22 + (grand ? 8 : 0);
      const fx = Math.cos(a) * r;
      const fy = -72 + Math.sin(a) * 12;
      p.sparkle(fx, fy, 2.2, pal.light, pal.white, 0.7 * k);
    }
  };
}

/** Raubtiergeist und Falke kreisen um den Jäger. */
export function ovBeast(pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const open = ease.outCubic(seg(st.age, 0.01, Math.min(0.18, st.hit * 0.8)));
    const k = open * st.fade;
    if (k <= 0.01) return;
    const a = st.age * 5.2;
    const rx = (grand ? 46 : 38) * open;
    const bx = Math.cos(a) * rx;
    const by = -40 + Math.sin(a) * 11;
    drawHawk(p, bx, by, grand ? 30 : 24, pal, 0.9 * k, 0.5 + 0.5 * Math.sin(st.age * 18), Math.cos(a) >= 0 ? 1 : -1);
    for (let i = 0; i < 3; i++) {
      const ta = a - (i + 1) * 0.28;
      const tx = Math.cos(ta) * rx;
      const ty = -40 + Math.sin(ta) * 11;
      p.dot(tx, ty, pal.light, 0.6 * k * (1 - i * 0.25));
    }
    if (grand) {
      const a2 = -a * 0.8 + 1.2;
      drawHawk(p, Math.cos(a2) * rx * 0.85, -66 + Math.sin(a2) * 9, 20, pal, 0.7 * k, 0.4 + 0.6 * Math.sin(st.age * 21 + 2), Math.cos(a2) >= 0 ? 1 : -1);
    }
  };
}

/** Ritualkreis mit Kerzenflammen und aufsteigenden Seelen. */
export function ovRitual(pal: Pal, grand: boolean, glyph: Glyph = 'skull'): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const k = seg(st.age, 0.01, 0.1) * st.fade;
    if (k <= 0.01) return;
    const rx = (grand ? 50 : 40) * (0.7 + 0.3 * seg(st.age, 0.01, 0.14));
    drawSigil(p, 0, 0.5, rx, rx * 0.3, pal, 0.9 * k, st.age * 1.7, glyph);
    if (grand) drawSigil(p, 0, 0.5, rx * 0.62, rx * 0.19, pal, 0.7 * k, -st.age * 2.2, 'void');
    for (let i = 0; i < (grand ? 8 : 6); i++) {
      const a = (i / (grand ? 8 : 6)) * TAU + st.age * 0.4;
      const cx = Math.cos(a) * rx;
      const cy = 0.5 + Math.sin(a) * rx * 0.3;
      const fh = 6 + 3 * Math.sin(st.age * 16 + i * 1.9);
      p.beam(cx, cy, cx + Math.sin(i + st.age * 7) * 1.2, cy - fh, 2.6, (u) => (u > 0.5 ? pal.white : u > 0.25 ? pal.pale : pal.mid), (_u, v) => k * (1 - v * v));
      p.glow(cx, cy - fh * 0.5, 6, pal.light, 0.3 * k);
    }
    risingMotes(p, st.age, {
      seed: 0x7a17 + (grand ? 5 : 0),
      count: grand ? 12 : 8,
      x: [-rx * 0.8, rx * 0.8],
      y: 0,
      t0: 0.02,
      d: [0, 0.14],
      rise: [26, 56],
      life: [0.3, 0.55],
      colors: [pal.light, pal.pale, pal.accentPale],
      amp: 5,
      sparkleEvery: 3,
    });
  };
}

/** Schwur-Motiv: Schildzeichen und Kuppelansatz am Wirker. */
export function ovShieldAura(pal: Pal, grand: boolean): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    const open = ease.outCubic(seg(st.age, 0.01, Math.min(0.22, st.hit * 0.85)));
    const k = open * st.fade;
    if (k <= 0.01) return;
    drawDome(p, 0, 0.5, (grand ? 44 : 34) * (0.6 + 0.4 * open), pal, 0.8 * k, 0.5 + 0.5 * open, { ribs: 5 });
    drawSigil(p, 0, 0.5, (grand ? 46 : 36), (grand ? 14 : 11), pal, 0.8 * k, st.age * 1.2, 'shield');
    p.sparkle(0, -54, 3 + 2 * open, pal.light, pal.white, 0.8 * k);
  };
}

// ── Einschlag-Vorlagen ──────────────────────────────────────────────────────

/** Kurzer Standardtreffer: Blitz, Schockring, Funken, Splitter. */
export function impactPulse(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { gold?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.75 : 0.62;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.62, dur);
  const p2 = opts.gold ? makePal('#f2b84b', '#fff3c4') : pal;
  const S = grand ? 420 : 340;
  withFrame(ctx, S, S, S / 2, S - 60, fx.x, fx.y, (p) => {
    const q = seg(age, 0, 0.22);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 76 : 56) * ease.outCubic(q), 3 + (grand ? 23 : 17) * ease.outCubic(q), 2.6, p2.pale, 0.9 * (1 - q) ** 0.8);
      if (grand) ellipseRing(p, 0, 0.5, 6 + 54 * ease.outCubic(q), 2 + 16 * ease.outCubic(q), 1.6, pal.light, 0.65 * (1 - q));
    }
    const fl = 1 - seg(age, 0, 0.14);
    if (fl > 0.01) flashAt(p, 0, -32, (grand ? 28 : 20) + 8 * fl, p2, fl);
    burstSparks(p, 0, -28, age, {
      count: grand ? 24 : 14,
      seed: 0x1001,
      t0: 0,
      speed: [55, grand ? 145 : 115],
      life: [0.28, 0.52],
      colors: [p2.white, p2.pale, p2.light, p2.mid],
      gravity: 105,
    });
    burstShards(p, 0, -26, age, {
      count: grand ? 12 : 7,
      seed: 0x1002,
      t0: 0.01,
      speed: [40, 95],
      life: [0.25, 0.44],
      colors: [p2.pale, p2.light, p2.accentPale],
      gravity: 90,
      floor: 4,
      len: [2, grand ? 4 : 3.2],
    });
    if (grand) p.glow(0, -26, 52, p2.mid, 0.2 * fade);
  });
}

/** Wuchtiger Hieb mit Sternbruch im Boden (Schädelsplitter, Bresche). */
export function impactCleave(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { weapon?: WeaponKind; bleed?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.95 : 0.8;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 440 : 360;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const grow = ease.outCubic(seg(age, 0.015, 0.24));
    drawFissure(p, 0, 0.5, (grand ? 88 : 68), (grand ? 25 : 19), grow, pal, 0.92 * fade, 0x11a0, grand ? 9 : 7);
    if (grand) drawFissure(p, 6, 2.5, 54, 14, seg(age, 0.06, 0.28), pal, 0.6 * fade, 0x11a4, 6);
    // Schockwellen
    const q = seg(age, 0, 0.34);
    if (q > 0 && q < 1) {
      const rx = 12 + (grand ? 94 : 72) * ease.outCubic(q);
      ellipseRing(p, 0, 0.5, rx, 3 + rx * 0.3, 3, pal.pale, 0.9 * (1 - q) ** 0.8);
      ellipseRing(p, 0, 0.5, rx * 0.72, 2 + rx * 0.21, 1.6, pal.light, 0.6 * (1 - q));
      if (grand) ellipseRing(p, 0, 0.5, rx * 1.2, 3 + rx * 0.36, 1.6, pal.accentPale, 0.45 * (1 - q) ** 1.4);
    }
    // Fallende Klinge / Hieb
    const sw = seg(age, 0, 0.2);
    if (sw > 0 && sw < 1) {
      const ang = lerp(-2.15, -0.85, ease.inQuad(sw));
      drawWeapon(p, Math.cos(ang) * 34 + 8, -86 + Math.sin(ang) * 34, grand ? 86 : 70, ang, pal, (1 - sw * 0.4) * 0.9, opts.weapon ?? 'greatsword');
    }
    const cutQ = seg(age, 0.08, 0.3);
    if (cutQ > 0 && cutQ < 1) {
      slashSweep(p, 4, -34, (grand ? 62 : 50), -0.95 + cutQ * 0.5, 1.05, grand ? 12 : 9, pal, (1 - cutQ * 0.5) ** 0.9 * fade * 1.1, 1);
    }
    // Einschlagblitz und Trümmer
    const land = 0.14;
    const fl = 1 - seg(age, land, land + 0.16);
    if (fl > 0.01) {
      flashAt(p, 0, -26, (grand ? 34 : 26) + 10 * fl, pal, fl);
      flashAt(p, 0, 2, (grand ? 26 : 20) * fl, pal, fl * 0.85);
    }
    burstSparks(p, 0, -10, age, {
      count: grand ? 30 : 18,
      seed: 0x11a1,
      t0: land,
      speed: [70, grand ? 165 : 130],
      life: [0.26, 0.52],
      colors: [pal.white, pal.pale, pal.light, pal.mid],
      gravity: 150,
      lift: 35,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.85,
    });
    burstShards(p, 0, 0, age, {
      count: grand ? 16 : 10,
      seed: 0x11a2,
      t0: land + 0.01,
      speed: [45, grand ? 120 : 95],
      life: [0.3, 0.5],
      colors: [pal.pale, pal.light, pal.mid],
      gravity: 160,
      lift: 45,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.8,
      floor: 4,
      len: [2, grand ? 4.4 : 3.4],
    });
    if (opts.bleed || grand) {
      const red = makePal('#d43a4a', '#ff9a9a');
      burstShards(p, 0, -16, age, {
        count: grand ? 10 : 6,
        seed: 0x11a5,
        t0: land + 0.03,
        speed: [35, 85],
        life: [0.32, 0.52],
        colors: [red.pale, red.mid, red.light],
        gravity: 190,
        lift: 30,
        dir: -Math.PI / 2,
        spread: Math.PI * 0.7,
        floor: 2,
        len: [1.6, 2.8],
      });
    }
    // Nachglühende Glut am Bruch
    if (age > 0.2) p.glow(0, 1, (grand ? 56 : 44) * (0.7 + 0.3 * Math.sin(age * 14)), pal.mid, 0.25 * fade);
  });
}

/** Fallende Klinge(n) vom Himmel: Himmelsurteil, Sonnenfall, Verdammnis. */
export function impactBladeFall(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { count?: number; chains?: boolean; seal?: boolean; kind?: WeaponKind; spread?: number } = {},
): void {
  const age = fx.age / 1000;
  const count = opts.count ?? 1;
  const dur = (grand ? 1.0 : 0.86) + (count > 1 ? 0.12 : 0);
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.72, dur);
  const fallDur = 0.16;
  const spread = opts.spread ?? 30;
  const S = grand ? 460 : 380;
  const len = grand ? 116 : 88;
  withFrame(ctx, S, S, S / 2, S - 66, fx.x, fx.y, (p) => {
    // Bodenkreis / Siegel
    if (opts.seal) drawSigil(p, 0, 0.5, grand ? 46 : 36, grand ? 14 : 11, pal, 0.85 * fade * seg(age, 0.02, 0.14), age * 1.5, 'sun');
    for (let i = 0; i < count; i++) {
      const q = count === 1 ? 0.5 : i / (count - 1);
      const bx = count === 1 ? 0 : lerp(-spread * 1.9, spread * 1.9, q);
      const t0 = i * 0.055;
      const u = seg(age, t0, t0 + fallDur);
      const landed = age >= t0 + fallDur;
      const tipY = landed ? -16 : lerp(-250, -16, ease.inQuad(u));
      const sc = count > 1 ? 0.68 : 1;
      const l = len * sc;
      if (age >= t0) {
        // Klinge: Spitze unten, Griff oben
        drawWeapon(p, bx, tipY - l, l, Math.PI / 2, pal, (landed ? 0.95 : 0.9) * fade, opts.kind ?? 'sword');
        // Leuchtspur nach oben
        if (!landed && u > 0.02) {
          p.beam(bx, tipY - l, bx, tipY - l - 44 * u, 5 * sc, (uu) => (uu > 0.6 ? pal.pale : pal.mid), (uu) => 0.55 * (1 - uu) ** 1.4);
          p.glow(bx, tipY, 22 * sc, pal.light, 0.38);
        }
      }
      if (landed) {
        const la = age - (t0 + fallDur);
        const lf = 1 - seg(la, 0, 0.14);
        if (lf > 0.01) {
          flashAt(p, bx, -22, (count > 1 ? 16 : grand ? 34 : 26) * (0.6 + 0.4 * lf), pal, lf);
          flashAt(p, bx, 1, (count > 1 ? 14 : 22) * lf, pal, lf * 0.8);
        }
        const rq = seg(la, 0, 0.32);
        if (rq > 0 && rq < 1) {
          const rmax = (count > 1 ? (grand ? 56 : 36) : grand ? 108 : 82) * sc;
          ellipseRing(p, bx, 0.5, 8 + rmax * ease.outCubic(rq), 2.4 + rmax * 0.3 * ease.outCubic(rq), 2.6 * (0.7 + 0.3 * sc), (i % 2 ? pal.pale : pal.light), 0.9 * (1 - rq) ** 0.8);
          if (grand) ellipseRing(p, bx, 0.5, 6 + rmax * 0.64 * ease.outCubic(rq), 2 + rmax * 0.19 * ease.outCubic(rq), 1.8, pal.accentPale, 0.62 * (1 - rq));
        }
        if (i === count - 1) {
          drawFissure(p, bx, 0.5, (count > 1 ? 38 : grand ? 76 : 58), (count > 1 ? 11 : grand ? 22 : 17), ease.outCubic(seg(la, 0, 0.2)), pal, 0.9 * fade, 0x2200 + i, grand ? 8 : 6);
        }
        burstSparks(p, bx, -12, la, {
          count: count > 1 ? (grand ? 16 : 10) : grand ? 28 : 16,
          seed: 0x2210 + i * 13,
          t0: 0,
          speed: [55, count > 1 ? 110 : grand ? 160 : 125],
          life: [0.26, 0.5],
          colors: [pal.white, pal.pale, pal.light],
          gravity: 140,
          lift: 28,
          dir: -Math.PI / 2,
          spread: Math.PI * 0.8,
        });
        burstShards(p, bx, -2, la, {
          count: count > 1 ? 5 : grand ? 14 : 8,
          seed: 0x2220 + i * 7,
          t0: 0.01,
          speed: [35, 95],
          life: [0.28, 0.46],
          colors: [pal.pale, pal.light, pal.accentPale],
          gravity: 150,
          lift: 40,
          dir: -Math.PI / 2,
          spread: Math.PI * 0.8,
          floor: 4,
          len: [1.8, 3.4],
        });
        // Steckengebliebene Klinge glimmt nach
        if (age > t0 + fallDur + 0.06 && count === 1) {
          const g = 0.35 + 0.25 * Math.sin(age * 18);
          p.glowLine(bx, -16 - len, bx, -12, 16, pal.light, 0.24 * g * fade);
          p.glow(bx, 1, 30, pal.mid, 0.24 * g * fade);
        }
      }
    }
    // Große T4-Inszenierung: gemeinsame Schockwelle, Bodenblitz und aufsteigende Funken
    if (grand) {
      const gq = seg(age, 0.1, 0.52);
      if (gq > 0 && gq < 1) {
        ellipseRing(p, 0, 0.5, 14 + 108 * ease.outCubic(gq), 4 + 31 * ease.outCubic(gq), 3.2, pal.pale, 0.86 * (1 - gq) ** 0.8);
        ellipseRing(p, 0, 0.5, 10 + 74 * ease.outCubic(gq), 3 + 21 * ease.outCubic(gq), 2, pal.accentPale, 0.66 * (1 - gq));
      }
      const gfl = 1 - seg(age, 0.08, 0.3);
      if (gfl > 0.01) flashAt(p, 0, -20, 30 + 10 * gfl, pal, gfl * 0.85);
      risingMotes(p, age, {
        seed: 0x2230,
        count: 24,
        x: [-spread * 1.8 - 20, spread * 1.8 + 20],
        y: 0,
        t0: 0.12,
        d: [0, 0.24],
        rise: [26, 92],
        life: [0.34, 0.6],
        colors: [pal.pale, pal.light, pal.accentPale, pal.white],
        sparkleEvery: 4,
      });
    }
    // Goldene Ketten folgen der Klinge (Verdammnis, Himmelsurteil)
    if (opts.chains) {
      const ck = seg(age, 0.12, 0.3) * fade;
      if (ck > 0.01) {
        const gold = makePal('#f0b64a', '#fff0c0');
        for (let i = 0; i < (grand ? 4 : 3); i++) {
          const side = i % 2 ? 1 : -1;
          const y0 = -150 - i * 14;
          drawChain(p, side * (48 + i * 10), y0, side * 8 + (i - 1) * 8, -6, 0, ease.outCubic(ck), gold, 0.9 * ck, 10, 1.3);
        }
        p.glow(0, -74, 46, gold.light, 0.22 * ck);
      }
    }
  });
}

/** Strahl/Lanze fährt vom Wirker (links) ins Ziel (Seuchenlanze, Morgenlanze, Sonnenpfeil). */
export function impactBeamLance(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { kind?: 'light' | 'plague' | 'soul' | 'sun' | 'thorn'; wide?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.95 : 0.82;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.66, dur);
  const S = grand ? 440 : 360;
  const x0 = -(S / 2 - 6);
  const w = (opts.wide ? 16 : 11) * (grand ? 1.28 : 1);
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const head = ease.outCubic(seg(age, 0, 0.13));
    const tailK = seg(age, 0.18, 0.55);
    const hx = lerp(x0 - 20, 0, head);
    const hy = -34;
    const ty = -34;
    // Strahl vom linken Bildrand bis zum Ziel
    if (head > 0.05) {
      const sx = lerp(x0, hx, tailK * 0.85);
      p.beam(sx, ty, hx, hy, w, (_u, v) => (v < 0.3 ? pal.white : v < 0.6 ? pal.pale : pal.mid), (u, v) => fade * (0.55 + 0.45 * u) * (1 - v * v));
      p.beam(sx, ty, hx, hy, Math.max(1.6, w * 0.3), () => pal.white, () => fade * 0.9);
      p.glowLine(sx, ty, hx, hy, w * 2, pal.mid, 0.42 * fade);
      if (grand) p.beam(sx, ty + 5, hx, hy + 5, 3, () => pal.accentPale, () => fade * 0.45);
    }
    // Aufprall
    const fl = 1 - seg(age, 0.04, 0.22);
    if (fl > 0.01) flashAt(p, 0, -32, (grand ? 32 : 24) + 8 * fl, pal, fl);
    const q = seg(age, 0.04, 0.38);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 88 : 66) * ease.outCubic(q), 3 + (grand ? 26 : 20) * ease.outCubic(q), 2.8, pal.pale, 0.9 * (1 - q) ** 0.8);
      if (grand) ellipseRing(p, 0, 0.5, 6 + 58 * ease.outCubic(q), 2 + 17 * ease.outCubic(q), 1.6, pal.light, 0.62 * (1 - q));
    }
    burstSparks(p, 0, -30, age, {
      count: grand ? 26 : 15,
      seed: 0x3301,
      t0: 0.05,
      speed: [60, grand ? 155 : 120],
      life: [0.26, 0.5],
      colors: [pal.white, pal.pale, pal.light, pal.mid],
      gravity: 100,
    });
    burstShards(p, 0, -28, age, {
      count: grand ? 10 : 6,
      seed: 0x3302,
      t0: 0.06,
      speed: [45, 105],
      life: [0.24, 0.44],
      colors: [pal.pale, pal.light, pal.accentPale],
      gravity: 85,
      len: [1.8, grand ? 3.8 : 3],
    });
    if (opts.kind === 'plague') {
      // Knochenkette läuft dem Strahl nach und brennende Schneise
      const gold = makePal('#9be86a', '#e4ffd0');
      drawChain(p, x0, -6, -8, -6, 0, ease.outCubic(seg(age, 0.14, 0.46)), gold, 0.85 * fade, 8, 1.3);
      risingMotes(p, age, {
        seed: 0x3307,
        count: grand ? 14 : 9,
        x: [-140, -4],
        y: 0,
        t0: 0.12,
        d: [0, 0.2],
        rise: [16, 38],
        life: [0.3, 0.55],
        colors: [gold.light, gold.pale, pal.light],
        sparkleEvery: 4,
      });
      for (let i = 0; i < 5; i++) p.dot(lerp(x0, -10, i / 5), -1 + (i % 2), pal.light, 0.7 * fade);
    }
    if (opts.kind === 'sun' || opts.kind === 'light') {
      // Lichtnaht und Nachbeben
      const seam = 1 - seg(age, 0.2, 0.7);
      if (seam > 0.01) {
        p.beam(x0, -6, 0, -6, 2.4, (u) => (u > 0.4 && u < 0.8 ? pal.white : pal.pale), (u) => seam * 0.75 * (0.4 + 0.6 * u));
        p.glowLine(x0, -6, 0, -6, 8, pal.light, 0.28 * seam);
      }
      if (grand) {
        p.glow(0, -34, 46, pal.light, 0.26 * fade);
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI / 2 + (i - 1.5) * 0.55;
          p.beam(0, -30, Math.cos(a) * 42, -30 + Math.sin(a) * 42, 2.2, (u) => (u > 0.7 ? pal.white : pal.pale), (u) => 0.6 * fade * (1 - u));
        }
      }
    }
    if (opts.kind === 'soul') {
      for (let i = 0; i < 4; i++) drawSoul(p, -18 - i * 22, -24 - Math.sin(age * 9 + i) * 5, age + i, pal, 0.6 * fade, 0.9);
    }
  });
}

/** Ketten schnüren sich um das Ziel (Eiserner Bund, Verdammnis-Ketten, Grabesband). */
export function impactChains(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { bone?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.9 : 0.76;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.66, dur);
  const S = 360;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const tight = seg(age, 0.02, 0.2);
    if (opts.bone) drawSigil(p, 0, 0.5, grand ? 44 : 34, grand ? 13 : 10, pal, 0.8 * fade * seg(age, 0, 0.12), age, 'bone');
    for (let i = 0; i < (grand ? 5 : 4); i++) {
      const side = i % 2 ? 1 : -1;
      const y0 = -84 - i * 8;
      const x0 = side * (grand ? 52 : 40);
      const x1 = side * (grand ? 6 : 4) + (i - 1.5) * 4;
      const y1 = -8 - (i % 2) * 6;
      drawChain(p, x0, y0, x1, y1, 0, ease.outCubic(seg(age, i * 0.025, 0.18 + i * 0.025)), pal, 0.95 * fade, 8 + (1 - tight) * 10, grand ? 1.5 : 1.25);
    }
    // Zuschnappen: Ring + Blitz
    const snap = seg(age, 0.16, 0.26);
    if (snap > 0 && snap < 1) {
      const k = Math.sin(Math.PI * snap);
      p.ring(0, -38, 26 + 12 * snap, 2.6, (v) => (v > 0.5 ? pal.white : pal.pale), () => 0.85 * k * fade);
      flashAt(p, 0, -38, 14 + 10 * k, pal, k * fade);
    }
    const q = seg(age, 0.16, 0.46);
    if (q > 0 && q < 1) ellipseRing(p, 0, 0.5, 10 + (grand ? 68 : 52) * ease.outCubic(q), 3 + (grand ? 20 : 15) * ease.outCubic(q), 2.2, pal.light, 0.8 * (1 - q) ** 0.8);
    if (opts.bone) {
      const poison = makePal('#7fdc5c', '#e2ffc8');
      risingMotes(p, age, {
        seed: 0x4401,
        count: grand ? 14 : 9,
        x: [-28, 28],
        y: 0,
        t0: 0.08,
        d: [0, 0.16],
        rise: [18, 44],
        life: [0.32, 0.56],
        colors: [poison.light, poison.pale, poison.mid],
        sparkleEvery: 4,
      });
      ellipseRing(p, 0, 0.5, (grand ? 40 : 30) + Math.sin(age * 12) * 2, 9, 1.6, poison.mid, 0.55 * fade, age * 1.4);
    } else {
      burstSparks(p, 0, -34, age, {
        count: grand ? 18 : 11,
        seed: 0x4411,
        t0: 0.17,
        speed: [45, grand ? 120 : 95],
        life: [0.22, 0.42],
        colors: [pal.white, pal.pale, pal.light],
        gravity: 100,
      });
    }
  });
}

/** Seelenstrom: Lichter steigen auf, laufen ins Ziel, Siegel brennt nach (Seelenkanal). */
export function impactSoulStream(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.96 : 0.82;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = 400;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    drawSigil(p, 0, 0.5, grand ? 44 : 34, grand ? 14 : 11, pal, 0.85 * fade * seg(age, 0.02, 0.14), age * 1.3, 'skull');
    // Kanal aus Seelenlichtern vom linken Rand zum Ziel
    const flow = seg(age, 0.02, 0.32);
    for (let i = 0; i < (grand ? 6 : 4); i++) {
      const u = clamp01((age * 1.7 + i * 0.2) % 1);
      const sx = lerp(-130, -6, ease.inQuad(u));
      const sy = -16 - Math.sin(u * Math.PI) * (26 + i * 5) - i * 3;
      drawSoul(p, sx, sy, age + i, pal, (grand ? 0.9 : 0.75) * fade * flow, grand ? 1.15 : 1);
      p.line(sx, sy + 6, lerp(-130, -6, ease.inQuad(Math.max(0, u - 0.12))), -16 - Math.sin(Math.max(0, u - 0.12) * Math.PI) * (26 + i * 5) - i * 3 + 6, () => pal.mid, () => 0.45 * fade * flow);
    }
    const fl = 1 - seg(age, 0.02, 0.2);
    if (fl > 0.01) flashAt(p, 0, -34, (grand ? 30 : 22) + 8 * fl, pal, fl);
    const q = seg(age, 0.02, 0.4);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 72 : 56) * ease.outCubic(q), 3 + (grand ? 21 : 16) * ease.outCubic(q), 2.4, pal.pale, 0.85 * (1 - q) ** 0.8);
    }
    // Aufsteigende Seelenlichter um das Ziel
    risingMotes(p, age, {
      seed: 0x5501,
      count: grand ? 18 : 11,
      x: [-34, 34],
      y: 0,
      t0: 0.06,
      d: [0, 0.2],
      rise: [26, 62],
      life: [0.32, 0.6],
      colors: [pal.light, pal.pale, pal.accentPale],
      amp: 5,
      sparkleEvery: 3,
    });
    if (grand) {
      for (let i = 0; i < 3; i++) {
        const a = age * 3.4 + i * 2.1;
        drawSoul(p, Math.cos(a) * 34, -54 + Math.sin(a * 1.3) * 12, age + i, pal, 0.75 * fade, 1);
      }
    }
    burstSparks(p, 0, -30, age, {
      count: grand ? 18 : 11,
      seed: 0x5502,
      t0: 0.04,
      speed: [40, grand ? 115 : 90],
      life: [0.25, 0.48],
      colors: [pal.white, pal.pale, pal.light],
      gravity: 60,
      lift: 25,
    });
  });
}

/** Schattenhieb: Spiegelklingen, Kehlgriff, Schattenschritt, Seelenexekution. */
export function impactShadowCut(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { wire?: boolean; thin?: boolean; clones?: boolean; soul?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.92 : 0.78;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 420 : 350;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const red = makePal('#c22a44', '#ff9aae');
    // Hintergrundschatten / Klone
    if (opts.clones) {
      const n = grand ? 4 : 3;
      for (let i = 0; i < n; i++) {
          const q = i / (n - 1);
        const cx = lerp(-54, 38, q);
        const appear = seg(age, 0.02 + i * 0.03, 0.1 + i * 0.03) * fade;
        const strike = ease.outCubic(seg(age, 0.1 + i * 0.02, 0.24 + i * 0.02));
        drawClone(p, cx, -q * 3, grand ? 52 : 46, pal, appear * 0.95, q < 0.5 ? 1 : -1, strike);
        if (strike > 0.6) p.sparkle(cx + 14, -46, 2.4, pal.pale, pal.white, 0.8 * appear);
        if (age > 0.34) {
          // Klon zerbricht
          const bk = seg(age, 0.34 + i * 0.02, 0.6 + i * 0.02) * fade;
          for (let s = 0; s < 3; s++) p.dot(cx + (s - 1) * 7 + bk * (s - 1) * 8, -40 + s * 9 - bk * 12, pal.mid, 0.55 * (1 - bk));
        }
      }
    }
    // Senkrechter Schattenriss hinter dem Ziel
    if (grand) {
      const rk = seg(age, 0.02, 0.2) * fade;
      if (rk > 0.01) {
        p.beam(0, -88, 0, -4, 10 * rk, (_u, v) => (v < 0.4 ? pal.deep : pal.dim), () => 0.75 * rk);
        p.glowLine(0, -88, 0, -4, 12, pal.mid, 0.24 * rk);
      }
    }
    // Draht / dünner Strich
    if (opts.wire || opts.thin) {
      const q = ease.outCubic(seg(age, 0, 0.14));
      const y = opts.wire ? -52 : -40;
      const w = opts.thin ? 1.4 : 2;
      p.beam(-50 * q, y, 50 * q, y - (opts.wire ? 0 : 3), w, (u) => (u > 0.3 && u < 0.7 ? pal.white : pal.pale), () => 0.95 * fade * (0.4 + 0.6 * Math.sin(Math.PI * q)));
      p.glowLine(-50 * q, y, 50 * q, y, 8, pal.light, 0.34 * fade * q);
      p.sparkle(50 * q, y, 2.6, pal.pale, pal.white, 0.9 * fade);
      if (opts.wire) {
        // Draht zieht sich zusammen
        const snap = seg(age, 0.16, 0.24);
        if (snap > 0 && snap < 1) {
          const k = Math.sin(Math.PI * snap);
          p.line(-24, -58, 24, -46, () => pal.white, () => k * fade);
          p.line(24, -58, -24, -46, () => pal.white, () => k * fade);
          flashAt(p, 0, -52, 12 + 8 * k, pal, k * fade);
        }
      }
    }
    // Diagonale Schnitte
    const cuts = opts.thin ? 1 : grand ? 4 : 3;
    for (let i = 0; i < cuts; i++) {
      const t0 = opts.thin ? 0.02 : 0.07 + i * 0.035;
      const cq = seg(age, t0, t0 + 0.16);
      if (cq <= 0 || cq >= 1) continue;
      const ang = (opts.thin ? 0.12 : i % 2 ? -0.85 : 0.8) + i * 0.12;
      const len = (grand ? 62 : 50) * (0.6 + 0.4 * cq);
      const mx = (i - (cuts - 1) / 2) * 9;
      const my = -38 + (i % 2 ? 5 : -5);
      const k = (1 - cq) ** 0.7 * fade * 1.15;
      slashSweep(p, mx, my, len, ang, 0.42, opts.thin ? 5 : grand ? 9 : 7, i % 2 ? pal : red, k, 1);
      // Dünne weiße Schneide
      p.line(mx + Math.cos(ang) * len * 0.75 * -1, my + Math.sin(ang) * len * 0.55 * -1, mx + Math.cos(ang) * len * 0.75, my + Math.sin(ang) * len * 0.55, () => pal.white, () => k * 0.85);
    }
    // Blitz am Ziel
    const fl = 1 - seg(age, 0.02, 0.2);
    if (fl > 0.01) flashAt(p, 0, -36, (grand ? 24 : 18) + 8 * fl, pal, fl);
    // Schatten-/Blutstropfen
    burstShards(p, 0, -30, age, {
      count: grand ? 12 : 7,
      seed: 0x6601,
      t0: 0.06,
      speed: [35, grand ? 105 : 85],
      life: [0.26, 0.46],
      colors: [red.pale, red.mid, pal.light],
      gravity: 170,
      lift: 22,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.9,
      len: [1.6, 2.8],
    });
    // Seelenflamme verlässt den Körper
    if (opts.soul) {
      const sk = seg(age, 0.08, 0.26);
      if (sk > 0.01) {
        const sx = 8 + sk * 30;
        const sy = -44 - sk * 46;
        drawSoul(p, sx, sy, age * 2, pal, 0.95 * fade * Math.min(1, sk * 2), grand ? 1.6 : 1.3);
        for (let i = 1; i < 4; i++) p.dot(sx - i * 5, sy + 10 + i * 5, pal.light, 0.5 * (1 - i * 0.2) * fade);
      }
    }
    const q = seg(age, 0.04, 0.36);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 8 + (grand ? 66 : 50) * ease.outCubic(q), 2.4 + (grand ? 20 : 15) * ease.outCubic(q), 2.2, pal.light, 0.82 * (1 - q) ** 0.8);
    }
  });
}

/** Blutige Rundumschläge mit hängenden Tropfen (Blutwirbel, Blutopfer). */
export function impactBlood(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { ring?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.95 : 0.8;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.66, dur);
  const red = makePal('#d6303e', '#ff9e9e');
  const mixPal = grand ? red : pal;
  const S = grand ? 440 : 360;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const spins = grand ? 3 : 2;
    for (let s = 0; s < spins; s++) {
      const a = s * 2.1 + age * (2.6 + s * 0.4);
      const r = (grand ? 62 : 48) * (0.75 + 0.25 * ease.outCubic(seg(age, 0, 0.2)));
      p.arc(0, 0.5, r, (u) => 6.5 * Math.sin(Math.PI * u), a, a + Math.PI * 1.15, (u, v) => (v > 0.55 ? red.white : u > 0.35 && u < 0.7 ? red.pale : red.mid), (u) => 0.95 * fade * Math.sin(Math.PI * u) * (0.55 + 0.45 * Math.min(1, age * 4)));
      // Flattern ins Bodenellipsen-Verhältnis bringen
      p.arc(0, 0.5, r * 0.8, (u) => 3.4 * Math.sin(Math.PI * u), a + 0.3, a + Math.PI * 1.05, () => red.light, (u) => 0.65 * fade * Math.sin(Math.PI * u));
    }
    ellipseRing(p, 0, 0.5, grand ? 62 : 48, grand ? 18 : 14, 2.6, red.pale, 0.85 * fade * seg(age, 0, 0.14));
    // Hängende Tropfen
    const r = rng(0x7701 + (grand ? 3 : 0));
    const drops = grand ? 26 : 16;
    for (let i = 0; i < drops; i++) {
      const ang = r.range(0, TAU);
      const rad = r.range(18, grand ? 80 : 62);
      const delay = r.range(0, 0.2);
      const life = r.range(0.4, 0.62);
      const q = (age - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const fall = q < 0.55 ? 0 : ease.inQuad((q - 0.55) / 0.45) * r.range(22, 48);
      const x = Math.cos(ang) * rad;
      const y = -26 + Math.sin(ang) * rad * 0.32 - Math.sin(q * Math.PI * 0.5) * 14 + fall;
      p.dot(x, y, i % 3 === 0 ? red.white : red.pale, 0.9 * fade);
      p.line(x, y - 2.4, x, y + 1.4, () => red.mid, () => 0.7 * fade);
      if (i % 5 === 0) p.glow(x, y, 5, red.light, 0.3 * fade);
    }
    const fl = 1 - seg(age, 0.02, 0.18);
    if (fl > 0.01) flashAt(p, 0, -34, (grand ? 30 : 22) + 8 * fl, mixPal, fl);
    const q = seg(age, 0.03, 0.36);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 88 : 66) * ease.outCubic(q), 3 + (grand ? 27 : 20) * ease.outCubic(q), 2.8, red.pale, 0.88 * (1 - q) ** 0.8);
      if (opts.ring && grand) ellipseRing(p, 0, 0.5, 8 + 56 * ease.outCubic(q), 2.4 + 17 * ease.outCubic(q), 1.6, red.light, 0.6 * (1 - q));
    }
    burstShards(p, 0, -26, age, {
      count: grand ? 18 : 10,
      seed: 0x7702,
      t0: 0.04,
      speed: [45, grand ? 130 : 100],
      life: [0.28, 0.5],
      colors: [red.pale, red.mid, red.light],
      gravity: 180,
      lift: 24,
      dir: -Math.PI / 2,
      spread: Math.PI,
      floor: 3,
      len: [1.8, 3.2],
    });
    burstSparks(p, 0, -28, age, {
      count: grand ? 18 : 10,
      seed: 0x7703,
      t0: 0.05,
      speed: [50, grand ? 135 : 105],
      life: [0.24, 0.44],
      colors: [red.white, red.pale, pal.light],
      gravity: 110,
    });
  });
}

/** Höllenfeuer: Tor im Boden, Flammensäulen, Ketten und Glut (Höllenpforte, Dämonenpakt). */
export function impactHellfire(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { chains?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 1.05 : 0.9;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const fire = makePal('#ff6a2a', '#ffe08a');
  const S = grand ? 460 : 380;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const open = ease.outCubic(seg(age, 0, 0.18));
    drawPortal(p, 0, 0.5, grand ? 70 : 52, grand ? 20 : 15, fire, 0.9 * fade, open, 3);
    if (grand) drawPortal(p, -36, 2, 34, 10, pal, 0.7 * fade, seg(age, 0.06, 0.24), 7);
    // Flammensäulen
    const cols = grand ? 5 : 3;
    for (let i = 0; i < cols; i++) {
      const q = i / (cols - 1);
      const x = lerp(-(grand ? 74 : 56), grand ? 74 : 56, q);
      const t0 = 0.05 + i * 0.035;
      const rise = ease.outCubic(seg(age, t0, t0 + 0.2));
      const k = rise * fade * (0.75 + 0.25 * Math.sin(age * 16 + i * 1.8));
      if (k > 0.01) {
        const h = (grand ? 150 : 118) * (0.7 + 0.3 * Math.sin(q * Math.PI)) * rise;
        p.beam(x, 0, x + Math.sin(age * 9 + i) * 4, -h, grand ? 18 : 14, (u) => (u > 0.68 ? pal.white : u > 0.34 ? fire.pale : fire.mid), (_u, v) => k * (v < 0.45 ? 1 : 0.6 * (1 - (v - 0.45) * 1.2)));
        p.beam(x, 0, x + Math.sin(age * 11 + i + 1) * 5, -h * 0.86, 6, () => pal.white, (_u, v) => k * 0.9 * (1 - v * v));
        p.glowLine(x, 0, x, -h, 18, fire.mid, 0.38 * k);
        flashAt(p, x, -h, 6 + 6 * rise, fire, k * 0.8);
      }
    }
    if (opts.chains) {
      const gold = makePal('#f0b64a', '#fff0c0');
      for (let i = 0; i < (grand ? 4 : 3); i++) {
        const side = i % 2 ? 1 : -1;
        drawChain(p, side * (grand ? 86 : 66), -120 - i * 10, side * 10, -8, 0, ease.outCubic(seg(age, 0.12 + i * 0.03, 0.34 + i * 0.03)), gold, 0.85 * fade, 12, 1.3);
      }
    }
    const fl = 1 - seg(age, 0.08, 0.24);
    if (fl > 0.01) flashAt(p, 0, -28, (grand ? 34 : 26) + 8 * fl, fire, fl);
    risingMotes(p, age, {
      seed: 0x8801,
      count: grand ? 26 : 15,
      x: [-(grand ? 74 : 56), grand ? 74 : 56],
      y: 0,
      t0: 0.06,
      d: [0, 0.24],
      rise: [30, grand ? 92 : 68],
      life: [0.34, 0.62],
      colors: [fire.white, fire.pale, fire.light, pal.pale],
      amp: 6,
      sparkleEvery: 4,
    });
    burstSparks(p, 0, -16, age, {
      count: grand ? 30 : 18,
      seed: 0x8802,
      t0: 0.06,
      speed: [55, grand ? 160 : 130],
      life: [0.28, 0.54],
      colors: [fire.white, fire.pale, fire.light, pal.light],
      gravity: 100,
      lift: 35,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.8,
    });
  });
}

/** Sonnen-/Lichtstrahlen schlagen von oben ein (Morgenurteil, Sonnenstrafe, Strahlendes Gericht). */
export function impactDawnBeam(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { wide?: boolean; pillars?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 1.0 : 0.86;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const gold = makePal('#ffd166', '#fff6d8');
  const S = grand ? 460 : 380;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    // Segenskreis am Boden
    drawSigil(p, 0, 0.5, grand ? 46 : 36, grand ? 14 : 11, gold, 0.8 * fade * seg(age, 0.01, 0.14), age * 1.2, grand ? 'sun' : 'rune');
    const beams = opts.wide ? (grand ? 5 : 4) : opts.pillars ? 3 : 1;
    for (let i = 0; i < beams; i++) {
      const q = beams === 1 ? 0.5 : i / (beams - 1);
      const x = beams === 1 ? 0 : lerp(-(grand ? 72 : 56), grand ? 72 : 56, q);
      const t0 = i * 0.04;
      const u = seg(age, t0, t0 + 0.16);
      if (u <= 0) continue;
      const k = Math.min(1, u * 2.2) * fade;
      const h = lerp(30, grand ? 214 : 178, ease.outCubic(u));
      const w = (beams > 1 ? (grand ? 13 : 10) : grand ? 24 : 19) + 4 * Math.sin(age * 20 + i);
      drawPillar(p, x, 0.5, h, w, i % 2 ? gold : pal, k, 0x99 + i);
      // Himmelsöffnung
      const ringQ = seg(age, t0 + 0.06, t0 + 0.34);
      if (ringQ > 0 && ringQ < 1) {
        ellipseRing(p, x, -h, 10 + (grand ? 34 : 26) * ease.outCubic(ringQ), (grand ? 8 : 6) * (0.5 + 0.5 * ringQ), 2.4, gold.pale, 0.9 * (1 - ringQ));
      }
      const fl = 1 - seg(age, t0 + 0.05, t0 + 0.2);
      if (fl > 0.01) flashAt(p, x, -20, (beams > 1 ? 15 : grand ? 36 : 28) * (0.65 + 0.35 * fl), gold, fl);
      const rq = seg(age, t0 + 0.06, t0 + 0.4);
      if (rq > 0 && rq < 1) {
        const rmax = (beams > 1 ? 38 : grand ? 92 : 72);
        ellipseRing(p, x, 0.5, 8 + rmax * ease.outCubic(rq), 2.4 + rmax * 0.29 * ease.outCubic(rq), 2.6, gold.pale, 0.88 * (1 - rq) ** 0.8);
      }
      burstSparks(p, x, -12, age, {
        count: beams > 1 ? 9 : grand ? 24 : 14,
        seed: 0x9901 + i * 7,
        t0: t0 + 0.06,
        speed: [50, beams > 1 ? 105 : grand ? 150 : 120],
        life: [0.26, 0.5],
        colors: [gold.white, gold.pale, gold.light, pal.light],
        gravity: 95,
        lift: 30,
        dir: -Math.PI / 2,
        spread: Math.PI * 0.85,
      });
    }
    // Aufglühender Boden
    if (age > 0.1) p.glow(0, 1, (grand ? 88 : 66) * (0.7 + 0.3 * Math.sin(age * 12)), gold.mid, 0.28 * fade);
    risingMotes(p, age, {
      seed: 0x9902,
      count: grand ? 16 : 10,
      x: [-(grand ? 50 : 36), grand ? 50 : 36],
      y: 0,
      t0: 0.1,
      d: [0, 0.22],
      rise: [20, 52],
      life: [0.3, 0.55],
      colors: [gold.light, gold.pale, pal.pale],
      sparkleEvery: 4,
    });
  });
}

/** Dornen-/Blätterhagel mit Wurzeln am Einschlag (Dornenhagel, Blattorkan). */
export function impactVolley(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 1.0 : 0.86;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 440 : 370;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    drawRoots(p, 0, 0.5, grand ? 48 : 36, grand ? 82 : 64, seg(age, 0.04, 0.3), pal, 0.92 * fade, 0xaa01, grand ? 9 : 5);
    const arrows = grand ? 10 : 4;
    for (let i = 0; i < arrows; i++) {
      const q = i / (arrows - 1);
      const x = lerp(-(grand ? 64 : 42), grand ? 64 : 42, q);
      const t0 = 0.02 + i * 0.03;
      const u = seg(age, t0, t0 + 0.16);
      if (u <= 0) continue;
      const ty = -4 - (i % 2) * 4;
      const sy = -196 + (i % 3) * 12;
      const headY = lerp(sy, ty, ease.inQuad(u));
      const arc = Math.sin(u * Math.PI) * (grand ? 26 : 18);
      const hx = x + arc * 0.4;
      // Pfeil mit Schweif
      p.line(hx, headY - 25, hx - 3, headY - 4, (uu) => (uu > 0.6 ? pal.pale : pal.light), () => 0.85 * fade);
      p.beam(hx - 3, headY - 4, hx, headY + 3, 2.4, () => pal.white, () => fade);
      p.glow(hx, headY, 10, pal.light, 0.34 * fade);
      if (u >= 1) {
        const la = age - (t0 + 0.16);
        const lf = 1 - seg(la, 0, 0.14);
        if (lf > 0.01) flashAt(p, x, ty, 11 + 6 * lf, pal, lf * 0.9);
      }
    }
    const fl = 1 - seg(age, 0.12, 0.28);
    if (fl > 0.01) flashAt(p, 0, -28, (grand ? 26 : 20) + 6 * fl, pal, fl);
    const rq = seg(age, 0.1, 0.44);
    if (rq > 0 && rq < 1) {
      const rmax = grand ? 84 : 64;
      ellipseRing(p, 0, 0.5, 10 + rmax * ease.outCubic(rq), 3 + rmax * 0.3 * ease.outCubic(rq), 2.4, pal.pale, 0.85 * (1 - rq) ** 0.8);
    }
    if (grand) {
      // T4: doppelte Schockwelle, Funkenregen und aufsteigendes Blattwerk
      const rq2 = seg(age, 0.16, 0.56);
      if (rq2 > 0 && rq2 < 1) {
        ellipseRing(p, 0, 0.5, 12 + 112 * ease.outCubic(rq2), 4 + 34 * ease.outCubic(rq2), 3.2, pal.pale, 0.86 * (1 - rq2) ** 0.8);
        ellipseRing(p, 0, 0.5, 8 + 74 * ease.outCubic(rq2), 2.6 + 22 * ease.outCubic(rq2), 2, pal.accentPale, 0.66 * (1 - rq2));
      }
      risingMotes(p, age, {
        seed: 0xaa03,
        count: 28,
        x: [-68, 68],
        y: 0,
        t0: 0.1,
        d: [0, 0.26],
        rise: [26, 94],
        life: [0.34, 0.6],
        colors: [pal.pale, pal.light, pal.accentPale, pal.white],
        sparkleEvery: 4,
      });
      burstSparks(p, 0, -26, age, {
        count: 32,
        seed: 0xaa04,
        t0: 0.08,
        speed: [50, 150],
        life: [0.26, 0.5],
        colors: [pal.white, pal.pale, pal.light],
        gravity: 80,
        lift: 24,
      });
    }
    // Blattwerk, das liegen bleibt
    burstShards(p, 0, -20, age, {
      count: grand ? 32 : 12,
      seed: 0xaa02,
      t0: 0.1,
      speed: [30, grand ? 95 : 75],
      life: [0.36, 0.6],
      colors: [pal.pale, pal.light, pal.mid],
      gravity: 70,
      lift: 22,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.9,
      floor: 3,
      len: [2, grand ? 4 : 3.2],
    });
  });
}

/** Geisterfalke stürzt herab und zerbirst in Federn (Falkensturz). */
export function impactHawkDive(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.95 : 0.82;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.7, dur);
  const S = grand ? 440 : 370;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    // Falke im Sturz
    const dive = seg(age, 0, 0.18);
    if (dive > 0 && dive < 1) {
      const hx = lerp(-84, 0, dive);
      const hy = lerp(-176, -34, ease.inQuad(dive));
      p.beam(hx - 40, hy - 34, hx, hy, 12 * (1 - dive) + 3, (u) => (u > 0.6 ? pal.pale : pal.mid), (u) => 0.5 * (1 - u) * (1 - dive * 0.4));
      p.glowLine(hx - 40, hy - 34, hx, hy, 10, pal.light, 0.3);
      drawHawk(p, hx, hy, grand ? 40 : 34, pal, 0.95, 0.35 + 0.5 * Math.sin(age * 34), 1);
    }
    // Krallenhieb
    const cq = seg(age, 0.12, 0.32);
    if (cq > 0 && cq < 1) {
      for (let i = 0; i < 3; i++) {
        const off = (i - 1) * 9;
        slashSweep(p, off, -36, grand ? 46 : 38, 1.0 + i * 0.14, 0.6, grand ? 8 : 6, pal, (1 - cq) ** 0.7 * 1.1 * fade, 1);
      }
    }
    const fl = 1 - seg(age, 0.14, 0.3);
    if (fl > 0.01) flashAt(p, 0, -36, (grand ? 30 : 22) + 8 * fl, pal, fl);
    const rq = seg(age, 0.14, 0.48);
    if (rq > 0 && rq < 1) {
      const rmax = grand ? 86 : 66;
      ellipseRing(p, 0, 0.5, 10 + rmax * ease.outCubic(rq), 3 + rmax * 0.3 * ease.outCubic(rq), 2.4, pal.pale, 0.85 * (1 - rq) ** 0.8);
    }
    // Federsturm
    burstShards(p, 0, -34, age, {
      count: grand ? 26 : 15,
      seed: 0xbb01,
      t0: 0.14,
      speed: [40, grand ? 140 : 112],
      life: [0.34, 0.6],
      colors: [pal.pale, pal.light, pal.white, pal.accentPale],
      gravity: 62,
      lift: 26,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.95,
      len: [2.4, grand ? 5 : 4],
    });
    risingMotes(p, age, {
      seed: 0xbb02,
      count: grand ? 20 : 12,
      x: [-40, 40],
      y: 0,
      t0: 0.14,
      d: [0, 0.2],
      rise: [24, grand ? 80 : 60],
      life: [0.34, 0.6],
      colors: [pal.light, pal.pale, pal.accentPale],
      amp: 6,
      sparkleEvery: 3,
    });
    burstSparks(p, 0, -34, age, {
      count: grand ? 22 : 13,
      seed: 0xbb03,
      t0: 0.14,
      speed: [55, grand ? 150 : 120],
      life: [0.24, 0.46],
      colors: [pal.white, pal.pale, pal.light],
      gravity: 80,
    });
  });
}

/** Senkrechter Riss verschlingt das Ziel (Leerenriss, Seelenriss). */
export function impactRift(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 1.05 : 0.9;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.74, dur);
  const S = grand ? 440 : 370;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const open = ease.outCubic(seg(age, 0.01, 0.18)) * (1 - ease.inCubic(seg(age, 0.56, 0.86)));
    if (open > 0.01) {
      drawRift(p, 0, 0, -(grand ? 220 : 184), -4, grand ? 44 : 34, open, pal, fade, 0xcc01);
      if (grand) drawRift(p, -34, 0, -128, -6, 22, open * 0.7, pal, 0.7 * fade, 0xcc02);
    }
    // Sogfäden nach innen
    const r = rng(0xcc03);
    for (let i = 0; i < (grand ? 20 : 12); i++) {
      const a = r.range(-Math.PI, Math.PI);
      const r0 = r.range(40, grand ? 88 : 68);
      const delay = r.range(0.04, 0.42);
      const life = 0.26;
      const q = (age - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const rad = r0 * (1 - ease.inCubic(q));
      const x = Math.cos(a) * rad;
      const y = -44 + Math.sin(a) * rad * 0.8;
      const q2 = Math.max(0, q - 0.22);
      const rad2 = r0 * (1 - ease.inCubic(q2));
      p.line(Math.cos(a) * rad2, -44 + Math.sin(a) * rad2 * 0.8, x, y, (u) => (u > 0.55 ? pal.pale : pal.mid), () => 0.3 + 0.65 * q);
    }
    const fl = 1 - seg(age, 0.02, 0.2);
    if (fl > 0.01) flashAt(p, 0, -44, (grand ? 32 : 24) + 8 * fl, pal, fl);
    const q = seg(age, 0.03, 0.4);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 86 : 66) * ease.outCubic(q), 3 + (grand ? 26 : 20) * ease.outCubic(q), 2.6, pal.pale, 0.85 * (1 - q) ** 0.8);
    }
    // Seelenfetzen und Splitter
    burstShards(p, 0, -40, age, {
      count: grand ? 14 : 8,
      seed: 0xcc04,
      t0: 0.06,
      speed: [35, grand ? 110 : 88],
      life: [0.3, 0.5],
      colors: [pal.pale, pal.light, pal.accentPale],
      gravity: 80,
      len: [2, grand ? 4.4 : 3.4],
    });
    risingMotes(p, age, {
      seed: 0xcc05,
      count: grand ? 16 : 9,
      x: [-36, 36],
      y: 0,
      t0: 0.1,
      d: [0, 0.22],
      rise: [26, grand ? 86 : 64],
      life: [0.3, 0.56],
      colors: [pal.light, pal.pale, pal.accentPale],
      amp: 4,
      sparkleEvery: 4,
    });
    if (grand) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + age * 2.2;
        drawSoul(p, Math.cos(a) * 54, -46 + Math.sin(a) * 26, age + i, pal, 0.7 * fade, 0.95);
      }
    }
  });
}

/** Krone sinkt über dem Ziel herab und klappt zu (Krone der Nacht). */
export function impactCrownFall(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  pal: Pal,
  grand: boolean,
  opts: { dark?: boolean } = {},
): void {
  const age = fx.age / 1000;
  const dur = grand ? 1.0 : 0.86;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.74, dur);
  const S = grand ? 420 : 350;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const descend = ease.outCubic(seg(age, 0.01, 0.24));
    const close = seg(age, 0.42, 0.6);
    const squeeze = close < 1 ? 1 - ease.inCubic(close) * 0.75 : 0;
    if (opts.dark) {
      // Umgebung wird dunkel
      p.shade(-90, -130, 90, 6, (x, y, o) => {
        const ex = x / 90;
        const ey = (y + 60) / 86;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d > 1) return;
        o.c = pal.deep;
        o.a = 0.5 * fade * descend * (1 - d * 0.55);
      });
    }
    const cy = lerp(-176, -78, descend);
    const w = (grand ? 96 : 78) * (0.4 + 0.6 * descend);
    if (squeeze > 0.02) {
      // Krone klappt zu: Zacken fahren zusammen
      drawCrown(p, 0, cy + close * 18, w * (0.35 + 0.65 * squeeze), pal, 0.95 * fade * descend, { dark: opts.dark });
      p.ring(0, cy + 8, 20 + 26 * close, 2.6, (v) => (v > 0.5 ? pal.white : pal.pale), () => 0.85 * Math.sin(Math.PI * Math.min(1, close * 1.1)) * fade);
    }
    // Fallender Lichthof
    if (descend > 0.05 && close < 0.7) {
      const k = Math.min(1, descend * 1.6) * (1 - close * 1.2) * fade;
      if (k > 0.01) {
        p.beam(0, cy - 10, 0, cy - 70, w * 0.55, (_u, v) => (v < 0.38 ? pal.white : pal.pale), (u, v) => k * (1 - v * v) * 0.5 * (1 - u));
        p.glow(0, cy, w * 0.9, pal.light, 0.3 * k);
      }
    }
    const snap = seg(age, 0.5, 0.64);
    if (snap > 0 && snap < 1) {
      const k = Math.sin(Math.PI * snap) * fade;
      flashAt(p, 0, -52, (grand ? 34 : 26) + 8 * k, pal, k);
      ellipseRing(p, 0, 0.5, 12 + (grand ? 96 : 76) * ease.outCubic(snap), 3 + (grand ? 28 : 22) * ease.outCubic(snap), 3, pal.pale, 0.9 * (1 - snap) ** 0.7);
    }
    const rq = seg(age, 0.14, 0.48);
    if (rq > 0 && rq < 1) ellipseRing(p, 0, 0.5, 12 + (grand ? 62 : 48) * ease.outCubic(rq), 4 + (grand ? 18 : 14) * ease.outCubic(rq), 2, pal.light, 0.7 * (1 - rq));
    burstSparks(p, 0, -50, age, {
      count: grand ? 26 : 16,
      seed: 0xdd01,
      t0: 0.5,
      speed: [55, grand ? 160 : 125],
      life: [0.28, 0.52],
      colors: [pal.white, pal.pale, pal.light, pal.mid],
      gravity: 100,
    });
    burstShards(p, 0, -50, age, {
      count: grand ? 12 : 7,
      seed: 0xdd02,
      t0: 0.52,
      speed: [45, grand ? 120 : 95],
      life: [0.28, 0.48],
      colors: [pal.pale, pal.light, pal.accentPale],
      gravity: 110,
      len: [1.8, grand ? 4 : 3.2],
    });
  });
}

/** Seelensichel fegt über das Ziel (Seelenernte). */
export function impactScythe(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.98 : 0.84;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 440 : 370;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const passes = grand ? 2 : 1;
    for (let s = 0; s < passes; s++) {
      const sway = seg(age, 0.02 + s * 0.1, 0.3 + s * 0.1);
      if (sway <= 0 || sway >= 1) continue;
      const mid = -Math.PI / 2 + (s ? 0.6 : -0.5) + sway * 1.5;
      drawScytheSweep(p, 0, -36, grand ? 70 : 56, mid, 0.86, pal, (1 - sway * 0.5) * fade * 1.1, grand ? 17 : 13);
      p.line(0, -36, Math.cos(mid) * 44, -36 + Math.sin(mid) * 44, () => pal.pale, () => 0.6 * (1 - sway) * fade);
    }
    const fl = 1 - seg(age, 0.04, 0.22);
    if (fl > 0.01) flashAt(p, 0, -36, (grand ? 28 : 20) + 8 * fl, pal, fl);
    const rq = seg(age, 0.06, 0.42);
    if (rq > 0 && rq < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 86 : 66) * ease.outCubic(rq), 3 + (grand ? 26 : 20) * ease.outCubic(rq), 2.6, pal.pale, 0.85 * (1 - rq) ** 0.8);
    }
    risingMotes(p, age, {
      seed: 0xee01,
      count: grand ? 20 : 12,
      x: [-42, 42],
      y: 0,
      t0: 0.08,
      d: [0, 0.22],
      rise: [26, grand ? 88 : 64],
      life: [0.32, 0.58],
      colors: [pal.light, pal.pale, pal.accentPale],
      amp: 5,
      sparkleEvery: 3,
    });
    for (let i = 0; i < (grand ? 3 : 2); i++) {
      const a = age * 3 + i * 2.4;
      drawSoul(p, Math.cos(a) * (grand ? 46 : 34), -50 + Math.sin(a * 1.2) * 12, age + i, pal, 0.75 * fade, grand ? 1.15 : 1);
    }
    burstShards(p, 0, -34, age, {
      count: grand ? 12 : 7,
      seed: 0xee02,
      t0: 0.06,
      speed: [40, grand ? 115 : 90],
      life: [0.28, 0.5],
      colors: [pal.pale, pal.light, pal.accentPale],
      gravity: 70,
      lift: 24,
      dir: -Math.PI / 2,
      spread: Math.PI,
      len: [2, grand ? 4 : 3.2],
    });
  });
}

/** Heiligenschein-Entladung: Funkenbögen zu den Gegnern (Halo des Lichts). */
export function impactHaloSpark(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.86 : 0.72;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 400 : 340;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    const arcs = grand ? 7 : 3;
    for (let i = 0; i < arcs; i++) {
      const u = seg(age, 0.01 + i * 0.03, 0.2 + i * 0.03);
      if (u <= 0) continue;
      const x0 = -36 + i * 16;
      let px = x0;
      let py = -S + 66;
      const endY = -34 + (i - 1) * 6;
      const steps = 6;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        if (t > u) break;
        const nx = lerp(x0, (i - (arcs - 1) / 2) * 8, t) + Math.sin(t * 12 + i * 2 + age * 22) * 7 * (1 - t * 0.5);
        const ny = lerp(-S + 66, endY, t);
        p.line(px, py, nx, ny, () => (s % 2 ? pal.white : pal.pale), () => 0.9 * fade);
        p.glowLine(px, py, nx, ny, 7, pal.light, 0.3 * fade);
        px = nx;
        py = ny;
      }
      if (u >= 1) p.sparkle(px, py, 3.4, pal.pale, pal.white, 0.9 * fade);
    }
    const fl = 1 - seg(age, 0.04, 0.2);
    if (fl > 0.01) flashAt(p, 0, -32, (grand ? 28 : 21) + 8 * fl, pal, fl);
    drawSigil(p, 0, 0.5, grand ? 42 : 32, grand ? 13 : 10, pal, 0.82 * fade * seg(age, 0.01, 0.14), age * 1.4, 'sun');
    const rq = seg(age, 0.03, 0.38);
    if (rq > 0 && rq < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 78 : 60) * ease.outCubic(rq), 3 + (grand ? 23 : 18) * ease.outCubic(rq), 2.4, pal.pale, 0.85 * (1 - rq) ** 0.8);
    }
    if (grand) {
      // T4: großer Heiligenschein-Ring, aufgefächerte Lichtstrahlen und Splitterkranz
      const rq2 = seg(age, 0.1, 0.48);
      if (rq2 > 0 && rq2 < 1) {
        ellipseRing(p, 0, 0.5, 14 + 106 * ease.outCubic(rq2), 4 + 32 * ease.outCubic(rq2), 3.2, pal.pale, 0.86 * (1 - rq2) ** 0.8);
        ellipseRing(p, 0, 0.5, 8 + 70 * ease.outCubic(rq2), 2.4 + 21 * ease.outCubic(rq2), 2, pal.accentPale, 0.66 * (1 - rq2));
      }
      const fan = seg(age, 0.02, 0.26);
      const rk = Math.sin(Math.PI * seg(age, 0.02, 0.4));
      if (rk > 0.01) {
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI + ((i + 0.5) / 10) * Math.PI;
          const len = (34 + 62 * ease.outCubic(fan)) * (i % 2 ? 0.72 : 1);
          p.beam(Math.cos(a) * 12, -32 + Math.sin(a) * 12, Math.cos(a) * (12 + len), -32 + Math.sin(a) * (12 + len), 4.6, (_u, v) => (v < 0.4 ? pal.white : pal.pale), (u) => 0.86 * rk * (1 - u * 0.55));
        }
      }
      burstShards(p, 0, -30, age, {
        count: 20,
        seed: 0xff02,
        t0: 0.06,
        speed: [40, 115],
        life: [0.3, 0.52],
        colors: [pal.white, pal.pale, pal.light, pal.accentPale],
        gravity: 70,
        lift: 24,
        len: [1.8, 3.8],
      });
    }
    burstSparks(p, 0, -30, age, {
      count: grand ? 36 : 14,
      seed: 0xff01,
      t0: 0.05,
      speed: [45, grand ? 140 : 110],
      life: [0.26, 0.48],
      colors: [pal.white, pal.pale, pal.light, pal.accentPale],
      gravity: 60,
      lift: 22,
    });
  });
}

/** Drei Schattenäxte schlagen in drei Reihen (Auslöschung). */
export function impactAxeSplit(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.98 : 0.84;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 440 : 370;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    for (let i = 0; i < 3; i++) {
      const t0 = 0.02 + i * 0.05;
      const u = seg(age, t0, t0 + 0.16);
      if (u <= 0) continue;
      const ang = [-0.9, 0.75, -0.2][i] + 0.2;
      const fly = ease.inQuad(u);
      const fromX = [-86, 78, 0][i];
      const fromY = [-176, -150, -196][i];
      const ax = lerp(fromX, (i - 1) * 14, fly);
      const ay = lerp(fromY, -36 + (i - 1) * 8, fly);
      if (u < 1) {
        p.beam(lerp(fromX, (i - 1) * 14, Math.max(0, fly - 0.25)), lerp(fromY, -36 + (i - 1) * 8, Math.max(0, fly - 0.25)), ax, ay, 6, (uu) => (uu > 0.6 ? pal.pale : pal.mid), (uu) => 0.55 * (1 - uu) * (1 - u * 0.3));
      }
      drawWeapon(p, ax - Math.cos(ang) * 18, ay - Math.sin(ang) * 18, grand ? 58 : 46, ang, pal, (u >= 1 ? 0.92 : 0.85) * fade, 'axe');
      if (u >= 1) {
        const la = age - (t0 + 0.16);
        const lf = 1 - seg(la, 0, 0.14);
        if (lf > 0.01) {
          flashAt(p, (i - 1) * 14, -36 + (i - 1) * 8, (grand ? 24 : 18) * (0.65 + 0.35 * lf), pal, lf);
          flashAt(p, (i - 1) * 14, 2, (grand ? 18 : 13) * lf, pal, lf * 0.85);
        }
        const rq = seg(la, 0, 0.3);
        if (rq > 0 && rq < 1) ellipseRing(p, (i - 1) * 14, 0.5, 8 + (grand ? 48 : 38) * ease.outCubic(rq), 2.4 + (grand ? 14 : 11) * ease.outCubic(rq), 2.2, pal.pale, 0.82 * (1 - rq));
      }
    }
    drawFissure(p, 0, 0.5, grand ? 72 : 56, grand ? 20 : 16, ease.outCubic(seg(age, 0.14, 0.32)), pal, 0.86 * fade, 0x1234, grand ? 8 : 6);
    burstSparks(p, 0, -30, age, {
      count: grand ? 26 : 15,
      seed: 0x7101,
      t0: 0.16,
      speed: [55, grand ? 150 : 120],
      life: [0.26, 0.5],
      colors: [pal.white, pal.pale, pal.light, pal.mid],
      gravity: 120,
    });
    burstShards(p, 0, -22, age, {
      count: grand ? 12 : 7,
      seed: 0x7102,
      t0: 0.17,
      speed: [40, grand ? 105 : 85],
      life: [0.28, 0.46],
      colors: [pal.pale, pal.light, pal.accentPale],
      gravity: 130,
      len: [1.8, grand ? 4 : 3.2],
    });
  });
}

/** Wurzeln brechen unter dem Ziel auf (Dornenkäfig, Weltbaum). */
export function impactRootBurst(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: Pal, grand: boolean): void {
  const age = fx.age / 1000;
  const dur = grand ? 0.95 : 0.82;
  if (age < 0 || age > dur) return;
  const fade = 1 - seg(age, dur * 0.68, dur);
  const S = grand ? 430 : 360;
  withFrame(ctx, S, S, S / 2, S - 64, fx.x, fx.y, (p) => {
    drawRoots(p, 0, 0.5, grand ? 58 : 44, grand ? 106 : 84, seg(age, 0.01, 0.28), pal, 0.95 * fade, 0x3141, grand ? 8 : 6);
    const fl = 1 - seg(age, 0.04, 0.22);
    if (fl > 0.01) flashAt(p, 0, -30, (grand ? 26 : 20) + 6 * fl, pal, fl);
    const rq = seg(age, 0.03, 0.4);
    if (rq > 0 && rq < 1) {
      ellipseRing(p, 0, 0.5, 10 + (grand ? 82 : 64) * ease.outCubic(rq), 3 + (grand ? 25 : 19) * ease.outCubic(rq), 2.6, pal.pale, 0.85 * (1 - rq) ** 0.8);
    }
    burstShards(p, 0, -10, age, {
      count: grand ? 18 : 10,
      seed: 0x3142,
      t0: 0.06,
      speed: [45, grand ? 125 : 100],
      life: [0.3, 0.52],
      colors: [pal.pale, pal.light, pal.mid],
      gravity: 110,
      lift: 40,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.9,
      floor: 4,
      len: [2, grand ? 4 : 3.2],
    });
    risingMotes(p, age, {
      seed: 0x3143,
      count: grand ? 16 : 9,
      x: [-40, 40],
      y: 0,
      t0: 0.08,
      d: [0, 0.2],
      rise: [22, grand ? 78 : 58],
      life: [0.32, 0.56],
      colors: [pal.light, pal.pale, pal.accentPale],
      sparkleEvery: 3,
    });
  });
}


/** Hilfsfigur für Dämonen- und Tyrannenbeschwörungen: wachsende Silhouette. */
export function drawRisenFigure(
  p: PixelPainter,
  x: number,
  baseY: number,
  h: number,
  kind: 'assassin' | 'demon' | 'seraph' | 'tyrant',
  pal: Pal,
  k: number,
  grow: number,
): void {
  const g = clamp01(grow);
  if (g <= 0.01) return;
  const hh = h * ease.outCubic(g);
  // Schattenkegel unter der Figur
  p.ellipse(x, baseY, hh * 0.3, Math.max(1.4, hh * 0.06), (d) => (d < 0.6 ? pal.deep : pal.dim), () => 0.7 * k * g);
  drawFigure(p, x, baseY, hh, kind, pal, k, 1);
  p.glow(x, baseY - hh * 0.6, hh * 0.55, pal.mid, 0.3 * k * g);
}
