/**
 * Animationen des neuen Magier-T3-Kits im pixelfx-Stil.
 *
 *   m3_prismcage   – Prismenkerker   (Fokus → Käfig → zwei Lichtklingen → Bruch)
 *   m3_conjunction – Konjunktion     (Sternbild → Fäden → zwei Sternpuls-Säulen)
 *   m3_cometlance  – Kometenlanze    (Sammeln → Flug → Durchschlag + Splitter)
 *   ult_mage_3     – Ereignishorizont (Bühne: Akkretionsscheibe, Kollaps, Schockwelle)
 *   basic_mage_3   – Splitterstrahl  (Prisma-Projektil)
 *
 * Die Effekte sind zustandslos: Position, Farbe und Licht jedes Partikels
 * folgen nur aus `fx.age` (Sekunden) und einem festen Seed. Damit sind sie
 * deterministisch, überstehen Pausen/Zeitsprünge und brauchen keinen Speicher.
 * Die Schwarze-Loch-Scheibe ist eine TypeScript-Adaption von pixelfx
 * (shadow/black-hole.js, MIT; Tonrampe/Doppler-Seite nach Sprite Fusion,
 * MIT, Copyright (c) 2026 Hugo Duprez).
 */
import type { ArenaFx, ArenaProjectileView } from './timeline';
import {
  PixelPainter,
  TAU,
  blitPixelFrame,
  clamp,
  clamp01,
  ease,
  fitRamp,
  frameFor,
  hex,
  lerp,
  mix,
  rng,
  seg,
  smooth,
} from './pixelfx';
import type { PixelFrame } from './pixelfx';
import type { VfxForm } from '../../game/types';

const ARENA_W = 1000;
const PX = 2;

// ── Paletten ────────────────────────────────────────────────────────────────
/** Prisma: tiefes Indigo → Violett → Cyan → Weiß. */
const PRISM = fitRamp(['#0c0a24', '#1b1650', '#2f2a8c', '#4a46cc', '#6f82ff', '#7fd9ff', '#c8f4ff', '#ffffff'], 8);
/** Stern: Nachtblau → Periwinkle → warmes Gold → Weiß. */
const STAR = fitRamp(['#100b26', '#251a4e', '#43307e', '#6a54b6', '#9a86e6', '#c8b6ff', '#ffe9a8', '#ffffff'], 8);
/** Gold für Konjunktions-Funken und Rüstungsbruch. */
const GOLD = fitRamp(['#3a2408', '#6e4410', '#a86c18', '#d89c30', '#f6cc68', '#ffe9a8', '#fff6da', '#ffffff'], 8);
/** Violett der Ereignishorizont-Scheibe (8 Stufen für die Dither-Rampe). */
const VOID = fitRamp(['#05030c', '#0e0822', '#1d1142', '#33206e', '#4f329e', '#7550d0', '#a888ff', '#e4dbff'], 8);
const ROCK = fitRamp(['#120d1c', '#2e2440', '#544468', '#857399'], 4);

const C = PRISM[5];
const PALE = PRISM[6];
const WHITE = hex('#ffffff');
const VIOLET = PRISM[4];
const DIM = PRISM[3];
const ICE = hex('#e4f7ff');

// ── Kleine Zeichenhelfer ────────────────────────────────────────────────────

/** Perspektivischer Ellipsenring (Bodenringe, Schockwellen). */
function ellipseRing(
  p: PixelPainter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  thick: number,
  color: number,
  alpha: number,
  rot = 0,
  from = 0,
  to = TAU,
): void {
  if (rx <= 0.5 || ry <= 0.5 || alpha <= 0.01) return;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  // Achsenparalleler Umriss der gedrehten Ellipse statt eines Quadrats über
  // den langen Radius: flache Bodenringe kosten so ein Vielfaches weniger.
  const pad = thick / 2 + 1.5;
  const halfW = Math.hypot(rx * cr, ry * sr) + pad;
  const halfH = Math.hypot(rx * sr, ry * cr) + pad;
  const full = from === 0 && to === TAU;
  const span = to - from;
  p.shade(cx - halfW, cy - halfH, cx + halfW, cy + halfH, (x, y, o) => {
    const dx = x - cx;
    const dy = y - cy;
    const lx = dx * cr + dy * sr;
    const ly = -dx * sr + dy * cr;
    const e2 = (lx / rx) ** 2 + (ly / ry) ** 2;
    if (e2 > 1.6) return;
    const grad = 2 * Math.hypot(lx / (rx * rx), ly / (ry * ry));
    const dist = grad > 1e-4 ? Math.abs(e2 - 1) / grad : 99;
    if (dist > thick / 2) return;
    if (!full) {
      let ang = Math.atan2(ly / ry, lx / rx) - from;
      ang -= Math.floor(ang / TAU) * TAU;
      if (ang > span) return;
    }
    o.c = color;
    o.a = alpha * (1 - 0.45 * (dist / (thick / 2 || 1)));
  });
}

function hexPoints(cx: number, cy: number, rx: number, ry: number, rot: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = rot + (i * TAU) / 6;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

interface SparkOpts {
  count: number;
  seed: number;
  /** Startzeit in Sekunden relativ zum Effektbeginn. */
  t0: number;
  speed: [number, number];
  life: [number, number];
  colors: readonly number[];
  gravity?: number;
  /** Grundrichtung in Radiant; ohne Angabe voller Kreis. */
  dir?: number;
  spread?: number;
  lift?: number;
}

/** Auseinanderstiebende Funken (analytische Bahnen mit Luftwiderstand). */
function burstSparks(p: PixelPainter, ox: number, oy: number, age: number, o: SparkOpts): void {
  const r = rng(o.seed);
  const spread = o.spread ?? Math.PI;
  const g = o.gravity ?? 120;
  for (let i = 0; i < o.count; i++) {
    const ang = o.dir === undefined ? r.range(0, TAU) : o.dir + r.range(-spread, spread);
    const sp = r.range(o.speed[0], o.speed[1]);
    const life = r.range(o.life[0], o.life[1]);
    const delay = r.range(0, 0.035);
    const col = r.pick(o.colors);
    const lift = o.lift ? r.range(0, o.lift) : 0;
    const a = age - o.t0 - delay;
    if (a <= 0 || a >= life) continue;
    const q = a / life;
    const vx = Math.cos(ang) * sp;
    const vy = Math.sin(ang) * sp - lift;
    const drag = 1 - 0.28 * q;
    const at = (tt: number): [number, number] => [ox + vx * tt * drag, oy + vy * tt * drag + 0.5 * g * tt * tt];
    const [x0, y0] = at(Math.max(0, a - 0.03));
    const [x1, y1] = at(a);
    const al = (1 - q) ** 0.75;
    p.line(x0, y0, x1, y1, (u) => (u > 0.55 ? col : PRISM[4]), al * 0.95);
    if (q < 0.45) p.dot(x1, y1, WHITE, al);
    if (i % 3 === 0 && q < 0.6) p.glow(x1, y1, 3.5, col, 0.28 * al);
  }
}

interface ShardOpts {
  count: number;
  seed: number;
  t0: number;
  speed: [number, number];
  life: [number, number];
  colors: readonly number[];
  gravity?: number;
  dir?: number;
  spread?: number;
  lift?: number;
  /** Bodenhöhe in lokalen Pixeln; Splitter prallen dort kurz ab. */
  floor?: number;
  len?: [number, number];
}

/** Glassplitter aus Prisma: kurze Striche, die taumeln und am Boden abprallen. */
function burstShards(p: PixelPainter, ox: number, oy: number, age: number, o: ShardOpts): void {
  const r = rng(o.seed);
  const spread = o.spread ?? Math.PI;
  const g = o.gravity ?? 130;
  const lmin = o.len?.[0] ?? 2;
  const lmax = o.len?.[1] ?? 3.6;
  for (let i = 0; i < o.count; i++) {
    const ang = o.dir === undefined ? r.range(0, TAU) : o.dir + r.range(-spread, spread);
    const sp = r.range(o.speed[0], o.speed[1]);
    const life = r.range(o.life[0], o.life[1]);
    const delay = r.range(0, 0.03);
    const col = r.pick(o.colors);
    const rot0 = r.range(0, TAU);
    const spin = r.range(-10, 10);
    const len = r.range(lmin, lmax);
    const lift = o.lift ? r.range(0, o.lift) : 0;
    const a = age - o.t0 - delay;
    if (a <= 0 || a >= life) continue;
    const q = a / life;
    const vx = Math.cos(ang) * sp;
    const vy = Math.sin(ang) * sp - lift;
    let x = ox + vx * a * (1 - 0.22 * q);
    let y = oy + vy * a + 0.5 * g * a * a;
    if (o.floor !== undefined && y > o.floor) {
      const disc = vy * vy + 2 * g * (o.floor - oy);
      const th = disc > 0 ? (-vy + Math.sqrt(disc)) / g : -1;
      if (th > 0 && a > th) {
        const t2 = a - th;
        const vh = vy + g * th;
        const yb = o.floor - Math.max(0, vh) * 0.42 * t2 + 0.5 * g * 0.9 * t2 * t2;
        y = Math.min(o.floor, yb);
        x = ox + vx * (th + t2 * 0.75) * (1 - 0.22 * q);
      } else {
        y = o.floor;
      }
    }
    const al = (1 - q) ** 0.8;
    const rot = rot0 + spin * a;
    const half = (len * (1 - 0.35 * q)) / 2;
    const dx = Math.cos(rot) * half;
    const dy = Math.sin(rot) * half;
    p.line(x - dx, y - dy, x + dx, y + dy, (u) => (u > 0.5 ? col : PALE), al);
    p.dot(x + dx, y + dy, WHITE, al * 0.9);
    if (i % 4 === 0) p.sparkle(x, y, half + 1.2, col, WHITE, 0.5 * al);
  }
}

/** Emporsteigende Glut/Motes, die an einer Stelle entstehen und verwehen. */
function risingMotes(
  p: PixelPainter,
  age: number,
  o: {
    seed: number;
    count: number;
    x: [number, number];
    y: number;
    t0: number;
    d: [number, number];
    rise: [number, number];
    life: [number, number];
    colors: readonly number[];
    amp?: number;
    sparkleEvery?: number;
  },
): void {
  const r = rng(o.seed);
  for (let i = 0; i < o.count; i++) {
    const x0 = r.range(o.x[0], o.x[1]);
    const rise = r.range(o.rise[0], o.rise[1]);
    const life = r.range(o.life[0], o.life[1]);
    const d = r.range(o.d[0], o.d[1]);
    const ph = r.range(0, TAU);
    const col = r.pick(o.colors);
    const q = (age - o.t0 - d) / life;
    if (q <= 0 || q >= 1) continue;
    const amp = o.amp ?? 4;
    const x = x0 + Math.sin(age * 7 + ph) * amp;
    const y = o.y - rise * q;
    const env = Math.sin(Math.PI * q);
    p.dot(x, y, col, env * 0.9);
    if (o.sparkleEvery && i % o.sparkleEvery === 0) p.sparkle(x, y, 2.2 * (1 - q) + 0.4, col, WHITE, 0.75 * (1 - q));
  }
}

// ════════════════════════════════════════════════════════════════════════════
// ZAUBERWIRKEN (am Wirker, vor dem Einschlag)
// ════════════════════════════════════════════════════════════════════════════

/** Prismenkerker – Fokus: Das Prisma am Stab lädt sich auf und schießt einen Lichtstrahl. */
function drawPrismCageCast(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  // Reale Vorlaufzeit bis zum Treffer (140–220 ms je nach Distanz).
  const hit = clamp((fx.lead ?? 220) / 1000, 0.1, 0.4);
  const dur = hit + 0.36;
  if (age < 0 || age > dur) return;
  const f = frameFor(200, 150, 90, 118);
  const p = new PixelPainter(f);
  const charge = ease.outCubic(seg(age, 0, hit * 0.9));
  const releaseAt = Math.max(0.04, hit - 0.045);
  const fade = 1 - seg(age, releaseAt + 0.12, dur);

  // Bodenkreis unter dem Wirker
  const sig = seg(age, 0.01, 0.1) * (1 - seg(age, hit + 0.2, dur));
  if (sig > 0.01) {
    ellipseRing(p, 0, 0.5, 30, 9, 2, VIOLET, 0.75 * sig);
    ellipseRing(p, 0, 0.5, 22, 6.5, 1.2, C, 0.55 * sig, age * 0.9);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + age * 1.6;
      p.dot(Math.cos(a) * 30, 0.5 + Math.sin(a) * 9, i % 2 ? PALE : C, sig * (0.55 + 0.35 * Math.sin(age * 20 + i)));
    }
    p.glow(0, 1, 34, DIM, 0.32 * sig);
  }

  const fxX = 11;
  const fxY = -42;
  const s = 2 + 5.5 * charge;

  if (fade > 0.01) {
    const topY = fxY - s * 1.4;
    const botY = fxY + s * 1.4;
    // Glasflächen (gedithert), rechte Facette heller
    p.shade(fxX - s, topY, fxX + s, botY, (x, y, o) => {
      const dx = (x - fxX) / (0.8 * s);
      const dy = (y - fxY) / (1.4 * s);
      const m = Math.abs(dx) + Math.abs(dy);
      if (m > 0.95) return;
      if (m > 0.78) {
        o.c = dx > 0 ? PALE : C;
        o.a = 0.8 * fade;
        return;
      }
      o.c = dx > 0.14 ? PRISM[5] : dx < -0.14 ? DIM : PRISM[4];
      o.a = (0.32 + 0.2 * charge) * fade;
      if (Math.abs(dx - dy) < 0.13 || Math.abs(dx + dy) < 0.09) {
        o.c = PALE;
        o.a = 0.5 * fade;
      }
    });
    // Kanten
    p.line(fxX, topY, fxX + s * 0.8, fxY, PALE, fade);
    p.line(fxX + s * 0.8, fxY, fxX, botY, VIOLET, fade);
    p.line(fxX, botY, fxX - s * 0.8, fxY, DIM, fade);
    p.line(fxX - s * 0.8, fxY, fxX, topY, C, fade);
    // Lichtspine
    p.line(fxX, topY + 1.5, fxX, botY - 1.5, (u) => (u > 0.22 && u < 0.78 ? WHITE : PALE), 0.85 * fade);
    // rotierender Bogen um das Prisma
    if (charge > 0.08) {
      p.arc(fxX, fxY, s + 5, 1.2, age * 6, age * 6 + Math.PI * 1.3, C, 0.55 * charge * fade);
      p.arc(fxX, fxY, s + 8, 1, -age * 4.5, -age * 4.5 + Math.PI * 0.9, VIOLET, 0.45 * charge * fade);
    }
    p.glow(fxX, fxY, 14 + 22 * charge, VIOLET, 0.4 * charge * fade);
  }

  // Einfliegende Lichtsplitter
  if (age < hit + 0.02) {
    const r = rng(0x9e11);
    for (let i = 0; i < 14; i++) {
      const a0 = r.range(0, TAU);
      const r0 = r.range(22, 42);
      const life = r.range(hit * 0.85, hit * 1.3);
      const delay = r.range(0, hit * 0.25);
      const spin = r.range(-2.2, 2.2);
      const col = r.pick([C, PALE, VIOLET]);
      const q = (age - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const rad = r0 * (1 - ease.inCubic(q));
      const ang = a0 + spin * q * q;
      const x = fxX + Math.cos(ang) * rad;
      const y = fxY + Math.sin(ang) * rad * 0.86;
      const q2 = Math.max(0, (age - 0.028 - delay) / life);
      const rad2 = r0 * (1 - ease.inCubic(q2));
      const ang2 = a0 + spin * q2 * q2;
      p.line(fxX + Math.cos(ang2) * rad2, fxY + Math.sin(ang2) * rad2 * 0.86, x, y, (u) => (u > 0.55 ? PALE : col), 0.45 + 0.55 * q);
      if (q > 0.5) p.dot(x, y, WHITE, 0.6 + 0.4 * q);
    }
  }

  // Abschuss: weißer Blitz und Prismenstrahl nach rechts
  if (age >= releaseAt && age < releaseAt + 0.26) {
    const u = (age - releaseAt) / 0.26;
    const k = 1 - u;
    if (age < releaseAt + 0.1) {
      const fl = 1 - seg(age, releaseAt, releaseAt + 0.1);
      p.flare(fxX, fxY, 6 + 15 * (1 - fl * 0.5), fl, WHITE, PALE);
      p.sparkle(fxX, fxY, 2 + 9 * fl, PALE, WHITE, fl);
    }
    const len = 80 * ease.outCubic(seg(age, releaseAt, releaseAt + 0.09));
    if (len > 2 && k > 0.01) {
      p.beam(
        fxX + 4,
        fxY,
        fxX + 4 + len,
        fxY,
        6,
        (_uu, v) => (v < 0.3 ? WHITE : v < 0.62 ? PALE : VIOLET),
        (_uu, v) => k * k * (1 - v * v),
      );
      p.beam(fxX + 4, fxY, fxX + 4 + len, fxY, 2.4, () => WHITE, (_uu, v) => k * (1 - v * v));
      p.glowLine(fxX + 4, fxY, fxX + 4 + len, fxY, 13, C, 0.5 * k);
    }
  }

  // Nachglühende Splitter
  if (age > releaseAt + 0.06 && age < dur) {
    const r = rng(0x77aa);
    for (let i = 0; i < 8; i++) {
      const a = r.range(0, TAU);
      const sp = r.range(18, 46);
      const life = r.range(0.2, 0.32);
      const d = r.range(0, 0.05);
      const q = (age - releaseAt - 0.06 - d) / life;
      if (q <= 0 || q >= 1) continue;
      const x = fxX + Math.cos(a) * sp * q;
      const y = fxY + Math.sin(a) * sp * q * 0.8 - 6 * q;
      p.sparkle(x, y, 1.5 * (1 - q) + 0.5, C, WHITE, (1 - q) * 0.8);
    }
  }

  blitPixelFrame(ctx, f, fx.x, fx.y, PX);
}

/** Konjunktion – Wirken: Ein Sternbild entzündet sich über dem Wirker und schießt Sternfäden. */
function drawConjunctionCast(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  // Sternbild, Aufleuchten und Flug der Fäden liegen vollständig vor dem
  // Treffer: Alle drei Fäden kommen bei `hit` an (reale Vorlaufzeit 140–400 ms).
  const hit = clamp((fx.lead ?? 220) / 1000, 0.1, 0.4);
  const dur = hit + 0.44;
  if (age < 0 || age > dur) return;
  const f = frameFor(240, 190, 100, 132);
  const p = new PixelPainter(f);

  const pts: [number, number][] = [
    [0, -64],
    [22, -82],
    [44, -66],
    [68, -88],
  ];
  const at = [0.05 * hit, 0.14 * hit, 0.23 * hit, 0.32 * hit];
  const fade = 1 - seg(age, hit + 0.22, dur);

  // Bodenkreis
  const sig = seg(age, 0.04 * hit, 0.38 * hit) * (1 - seg(age, hit + 0.24, dur));
  if (sig > 0.01) {
    ellipseRing(p, 0, 0.5, 34, 10, 2, STAR[4], 0.72 * sig);
    ellipseRing(p, 0, 0.5, 25, 7, 1.2, C, 0.55 * sig, age * 0.9);
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10 - age * 1.1;
      const col = i % 3 === 0 ? GOLD[5] : STAR[5];
      p.sparkle(Math.cos(a) * 34, 0.5 + Math.sin(a) * 10, 1.8, col, WHITE, sig * (0.5 + 0.4 * Math.sin(age * 22 + i)));
    }
    p.glow(0, 1, 38, DIM, 0.3 * sig);
  }

  // Sternbildlinien, die von Stern zu Stern wachsen
  const edges: [number, number, number][] = [
    [0, 1, 0.09 * hit],
    [1, 3, 0.17 * hit],
    [3, 2, 0.25 * hit],
    [2, 0, 0.33 * hit],
  ];
  for (const [i, j, start] of edges) {
    const u = ease.outCubic(seg(age, start, start + 0.14 * hit));
    if (u <= 0) continue;
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[j];
    const xm = lerp(x0, x1, u);
    const ym = lerp(y0, y1, u);
    p.line(x0, y0, xm, ym, (uu) => (uu > 0.86 ? STAR[6] : STAR[5]), 0.75 * fade);
    if (u < 1 && age < 0.47 * hit) p.sparkle(xm, ym, 2.2, STAR[5], GOLD[6], 0.9);
  }

  // Die vier Sterne
  for (let i = 0; i < 4; i++) {
    const on = seg(age, at[i], at[i] + 0.07);
    if (on <= 0) continue;
    const tw = 0.8 + 0.2 * Math.sin(age * 26 + i * 1.9);
    const arm = (2.2 + 2.4 * on) * tw;
    const col = i === 3 ? GOLD[5] : STAR[5];
    p.sparkle(pts[i][0], pts[i][1], arm, col, WHITE, Math.min(1, on * 1.3) * fade);
    p.glow(pts[i][0], pts[i][1], 11, i === 3 ? GOLD[4] : STAR[4], 0.36 * on * fade);
  }

  // Aufleuchten, sobald das Sternbild vollständig ist
  if (age > 0.47 * hit && age < 0.78 * hit) {
    const q = seg(age, 0.47 * hit, 0.78 * hit);
    const kk = 1 - q;
    ellipseRing(p, 32, -74, 6 + 32 * ease.outCubic(q), 6 + 20 * ease.outCubic(q), 2, GOLD[6], 0.6 * kk);
    p.sparkle(32, -74, 3 + 6 * kk, STAR[6], WHITE, kk);
  }

  // Sternfäden schießen zu den Gegnern und kommen alle genau beim Treffer an
  const from = [1, 2, 3];
  const launch = [0.55 * hit, 0.62 * hit, 0.69 * hit];
  const fly = [0.45 * hit, 0.38 * hit, 0.31 * hit];
  for (let s = 0; s < 3; s++) {
    const q = seg(age, launch[s], launch[s] + fly[s]);
    if (q <= 0 || q >= 1) continue;
    const [sx, sy] = pts[from[s]];
    const head = ease.inQuad(q);
    const N = 14;
    let prevX = sx;
    let prevY = sy;
    for (let n = 1; n <= N; n++) {
      const u = (n / N) * head;
      const x = sx + u * (132 - sx);
      const y = sy - Math.sin(u * Math.PI) * (7 + s * 4) + u * 8;
      const col = (uu: number) => (uu > 0.55 ? WHITE : s === 2 ? GOLD[5] : STAR[5]);
      p.line(prevX, prevY, x, y, col, 0.95 * fade * (0.45 + 0.55 * q));
      p.line(prevX, prevY + 1, x, y + 1, (uu) => (uu > 0.6 ? PALE : STAR[4]), 0.55 * fade * (0.45 + 0.55 * q));
      p.glowLine(prevX, prevY, x, y, 4.5, STAR[4], 0.22 * fade * q);
      prevX = x;
      prevY = y;
    }
    p.sparkle(prevX, prevY, 2.6, STAR[5], WHITE, 0.95 * fade);
    p.glow(prevX, prevY, 14, STAR[4], 0.4 * fade);
  }

  // Schwebender Sternenstaub
  const r = rng(0x51a7);
  for (let i = 0; i < 12; i++) {
    const a = r.range(0, TAU);
    const rr = r.range(14, 56);
    const life = r.range(0.3, 0.5);
    const d = r.range(0, 0.1);
    const up = r.range(2, 10);
    const col = r.pick([C, STAR[5], GOLD[5]]);
    const q = (age - 0.25 * hit - d) / life;
    if (q <= 0 || q >= 1) continue;
    const x = 32 + Math.cos(a) * rr;
    const y = -74 + Math.sin(a) * rr * 0.5 - up * q;
    p.sparkle(x, y, 1.3 * (1 - q) + 0.4, col, WHITE, 0.65 * (1 - q));
  }

  blitPixelFrame(ctx, f, fx.x, fx.y, PX);
}

/** Kometenlanze – Wirken: Der Komet sammelt sich am Stab und fliegt als Lanze zum Ziel. */
function drawCometLanceCast(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  // Sammeln und Flug enden genau beim Treffer (reale Vorlaufzeit 140–220 ms).
  const hit = clamp((fx.lead ?? 220) / 1000, 0.1, 0.4);
  if (age < 0 || age > hit + 0.01) return;
  const tx = fx.toX ?? fx.x + 220;
  const ty = fx.toY ?? fx.y;
  const startX = fx.x + 34;
  const startY = fx.y - 86;
  const endX = tx;
  const endY = ty - 40;
  const launch = Math.max(0.035, Math.min(0.075, hit * 0.42));
  const gatherFade = Math.max(0.05, hit * 0.28);

  // Sammeln am Wirker
  const gather = 1 - seg(age, launch, launch + gatherFade);
  if (gather > 0.01) {
    const f = frameFor(150, 136, 76, 110);
    const p = new PixelPainter(f);
    const lx = 17;
    const ly = -43;
    const g = ease.outCubic(seg(age, 0, launch * 0.92));
    const s = 1.5 + 4.5 * g;

    ellipseRing(p, 0, 0.5, 28, 8, 2, C, 0.55 * gather);
    p.glow(0, 1, 30, DIM, 0.3 * gather);

    // Einfliegende Staubfäden
    const r = rng(0xc0e1);
    for (let i = 0; i < 12; i++) {
      const a0 = r.range(0, TAU);
      const r0 = r.range(16, 38);
      const life = r.range(launch * 0.85, launch * 1.25);
      const delay = r.range(0, launch * 0.3);
      const spin = r.range(-3, 3);
      const col = r.pick([C, PALE, GOLD[5], VIOLET]);
      const q = (age - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const rad = r0 * (1 - ease.inCubic(q));
      const ang = a0 + spin * q;
      const x = lx + Math.cos(ang) * rad;
      const y = ly + Math.sin(ang) * rad * 0.8;
      const q2 = Math.max(0, q - 0.22);
      const rad2 = r0 * (1 - ease.inCubic(q2));
      const ang2 = a0 + spin * q2;
      p.line(lx + Math.cos(ang2) * rad2, ly + Math.sin(ang2) * rad2 * 0.8, x, y, (u) => (u > 0.6 ? PALE : col), 0.5 + 0.5 * q);
    }

    // Koma-Bögen
    p.arc(lx, ly, s + 5, 2, age * 16, age * 16 + 2.2, C, 0.7 * gather);
    p.arc(lx, ly, s + 8, 1.4, -age * 13, -age * 13 + 1.8, VIOLET, 0.6 * gather);

    // Kern
    p.circle(
      lx,
      ly,
      s,
      (d) => (d < 0.42 ? WHITE : d < 0.72 ? PALE : C),
      (d) => (d < 0.7 ? 1 : 0.7),
    );
    p.glow(lx, ly, 14 + 22 * g, C, 0.5 * gather);

    if (age > launch * 0.65) {
      const fl = Math.sin(Math.PI * seg(age, launch * 0.65, launch + gatherFade * 0.85));
      if (fl > 0.02) p.flare(lx, ly, 6 + 13 * fl, fl, WHITE, PALE);
    }
    blitPixelFrame(ctx, f, fx.x, fx.y, PX);
  }

  // Flug zum Ziel
  const u = seg(age, launch, hit);
  if (u > 0 && u < 1) {
    const e = 0.6 * ease.inQuad(u) + 0.4 * u;
    const cx = lerp(startX, endX, e);
    const cy = lerp(startY, endY, e) - Math.sin(Math.PI * u) * 12;
    const f = frameFor(180, 130, 92, 66);
    const p = new PixelPainter(f);
    const ang = Math.atan2(endY - startY, endX - startX);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const tail = 36;

    // Schweif
    p.beam(
      0,
      0,
      -dx * tail,
      -dy * tail,
      9,
      (_uu, v) => (v < 0.28 ? WHITE : v < 0.58 ? C : VIOLET),
      (uu, v) => (1 - uu) ** 1.2 * (1 - v * v) * 0.95,
    );
    p.beam(0, 0, -dx * tail * 0.65, -dy * tail * 0.65, 3, () => WHITE, (uu, v) => (1 - uu) * (1 - v * v) * 0.8);
    p.glowLine(0, 0, -dx * tail * 0.9, -dy * tail * 0.9, 13, C, 0.55);

    // Funken im Schweif
    const r = rng(0xfa11);
    for (let i = 0; i < 10; i++) {
      const back = r.range(4, tail);
      const off = r.range(-3.6, 3.6);
      const ph = r.range(0, 1);
      const spreadK = 1 + back * 0.02;
      const px = -dx * back - dy * off * spreadK;
      const py = -dy * back + dx * off * spreadK;
      const blink = 0.5 + 0.5 * Math.sin(age * 34 + ph * TAU);
      p.dot(px, py, blink > 0.5 ? PALE : VIOLET, 0.4 + 0.5 * blink);
      if (blink > 0.72) p.sparkle(px, py, 1.6, C, WHITE, 0.7);
    }

    // Sternenstaub auf der Flugbahn
    for (let i = 1; i <= 4; i++) {
      const ub = Math.max(0, u - i * 0.05);
      const eb = 0.6 * ease.inQuad(ub) + 0.4 * ub;
      const bx = lerp(startX, endX, eb) - cx;
      const by = lerp(startY, endY, eb) - Math.sin(Math.PI * ub) * 12 - cy;
      p.sparkle(bx, by, 2.4 - i * 0.35, i % 2 ? GOLD[5] : STAR[5], WHITE, (0.85 - i * 0.16) * (0.55 + 0.45 * Math.sin(age * 42 + i)));
    }

    // Kopf
    const core = 3.4 + Math.sin(age * 60) * 0.5;
    p.circle(
      0,
      0,
      core + 3.2,
      (d) => (d < 0.4 ? WHITE : d < 0.7 ? C : VIOLET),
      (d) => (d < 0.45 ? 1 : d < 0.75 ? 0.9 : 0.4),
    );
    p.sparkle(0, 0, 7, C, WHITE, 0.95);
    p.glow(0, 0, 20, C, 0.6);
    blitPixelFrame(ctx, f, cx, cy, PX);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// EINSCHLÄGE (am Ziel)
// ════════════════════════════════════════════════════════════════════════════

/** Prismenkerker – Einschlag: Der Käfig schnappt zu, zwei Lichtklingen schlagen, dann bricht das Glas. */
function drawPrismCageImpact(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 0.98) return;
  const f = frameFor(250, 215, 125, 180);
  const p = new PixelPainter(f);

  const fade = 1 - seg(age, 0.78, 0.96);
  const brk = seg(age, 0.66, 0.94);
  // Der Käfig schnappt sofort zu; beide Hiebe sitzen früh (0–260 ms), weil
  // die Simulation beide Trefferpunkte zum selben Zeitpunkt auslöst.
  const rise = ease.outCubic(seg(age, 0, 0.13));
  const flash = Math.max(
    age > 0.02 && age < 0.14 ? Math.sin((Math.PI * (age - 0.02)) / 0.12) : 0,
    age > 0.14 && age < 0.26 ? Math.sin((Math.PI * (age - 0.14)) / 0.12) : 0,
  );

  const baseRX = 27;
  const baseRY = 8.5;
  const topRX = 24;
  const topRY = 6.5;
  const topY = -64 + 16 * ease.inQuad(brk);
  const rot = age * 0.55;

  // Boden: Rune + Schockwellen bei den Hieben
  ellipseRing(p, 0, 0.5, baseRX + 6, baseRY + 2, 2.2, VIOLET, 0.8 * Math.max(0.25, rise) * fade);
  ellipseRing(p, 0, 0.5, baseRX + 12, baseRY + 4, 1.2, C, 0.5 * rise * fade, -rot * 1.4);
  p.glow(0, 1, 42, DIM, 0.35 * rise * fade);
  for (const [t0, rmax, col] of [
    [0.06, 54, C],
    [0.16, 64, PALE],
  ] as const) {
    const q = (age - t0) / 0.42;
    if (q <= 0 || q >= 1) continue;
    const rx = 10 + (rmax - 10) * ease.outCubic(q);
    ellipseRing(p, 0, 0.5, rx, 3 + (rx - 10) * 0.29, 2.2, col, 0.85 * (1 - q));
  }

  const base = hexPoints(0, 0, baseRX, baseRY, rot);
  const top = hexPoints(0, topY, topRX, topRY, rot * 1.08);

  if (rise > 0.02 && fade > 0.01) {
    // Glashäute: feine senkrechte Lichtlinien in den vorderen Flächen
    for (let i = 0; i < 6; i++) {
      const aMid = rot + (i + 0.5) * (TAU / 6);
      if (Math.sin(aMid) <= -0.15) continue;
      const b0 = base[i];
      const b1 = base[(i + 1) % 6];
      const t0 = top[i];
      const t1 = top[(i + 1) % 6];
      for (let h = 1; h <= 3; h++) {
        const u = h / 4;
        const bx = lerp(b0[0], b1[0], u);
        const by = lerp(b0[1], b1[1], u);
        const tx = lerp(t0[0], t1[0], u);
        const ty = lerp(t0[1], t1[1], u);
        p.line(bx, by, lerp(bx, tx, rise), lerp(by, ty, rise), (uu) => (uu > 0.68 ? C : VIOLET), (0.13 + 0.08 * Math.sin(aMid + 0.6) ** 2) * fade * (1 - 0.5 * brk));
      }
    }

    // Kanten: hintere zuerst, dann vordere
    const order = [0, 1, 2, 3, 4, 5].sort((i, j) => Math.sin(rot + (i * TAU) / 6) - Math.sin(rot + (j * TAU) / 6));
    for (let pass = 0; pass < 2; pass++) {
      for (const i of order) {
        const front = Math.sin(rot + (i * TAU) / 6) >= 0;
        if ((pass === 1) !== front) continue;
        const b = base[i];
        const t = top[i];
        const tx = lerp(b[0], t[0], rise);
        const ty = lerp(b[1], t[1], rise);
        const bright = (front ? 1 : 0.55) * fade;
        const colA = i % 2 === 0 ? C : VIOLET;
        const colB = i % 2 === 0 ? PALE : C;
        if (brk <= 0.02) {
          p.line(b[0], b[1], tx, ty, (u) => (u > 0.25 && u < 0.75 && flash > 0.3 ? WHITE : u > 0.5 ? colB : colA), 0.95 * bright);
        } else {
          // geborstene Kante: drei Stücke rutschen nach unten und außen
          const out = 26 * brk * Math.sin(rot + (i * TAU) / 6);
          for (let c = 0; c < 3; c++) {
            const vis = Math.sin(age * 30 + c * 2.1 + i * 1.3) * 0.5 + 0.5;
            if (vis < brk * 0.55) continue;
            const u0 = c / 3;
            const u1 = (c + 1) / 3;
            const fall = 24 * brk * brk * (1 + c * 0.25);
            const ax = lerp(b[0], tx, u0) + out * 0.4;
            const ay = lerp(b[1], ty, u0) + fall;
            const bx = lerp(b[0], tx, u1) + out * 0.4;
            const by = lerp(b[1], ty, u1) + fall;
            p.line(ax, ay, bx, by, (u) => (u > 0.5 ? colB : colA), bright * (1 - 0.55 * brk));
          }
        }
        // wandernder Glanz auf den vorderen Kanten
        if (front && brk < 0.2 && rise > 0.5) {
          const g = (age * 1.5 + i * 0.37) % 1;
          if (g > 0.06 && g < 0.94) {
            p.sparkle(lerp(b[0], t[0], g), lerp(b[1], t[1], g) * rise, 2.4, colA, WHITE, 0.85 * fade);
          }
        }
      }
    }

    // horizontale Runenbänder
    if (rise > 0.4) {
      for (const [k, col, a] of [
        [0.36, C, 0.55],
        [0.68, GOLD[5], 0.52],
      ] as const) {
        const y = topY * k * rise;
        const rx = lerp(baseRX, topRX, k) + 1.5;
        const ry = lerp(baseRY, topRY, k) + 1;
        ellipseRing(p, 0, y, rx, ry, 1.8, col, a * fade * (1 - brk) * (0.65 + 0.35 * Math.sin(age * 12 + k * 9) ** 2));
      }
    }

    // oberer Rand mit Glanzstern
    if (rise > 0.85) {
      ellipseRing(p, 0, topY, topRX + 1, topRY + 1, 2.2, PALE, 0.9 * fade * (1 - brk * 0.8));
      p.sparkle(top[5][0], top[5][1], 3, C, WHITE, fade * (0.6 + 0.4 * Math.sin(age * 14)));
    }
  }

  // Ankunft am Ziel: kurzer Gruß, bevor die Klingen durch sind
  if (age < 0.09) {
    const k = 1 - seg(age, 0, 0.09);
    p.sparkle(0, -30, 4 + 5 * k, C, WHITE, k);
  }

  // Zwei Lichtklingen: die erste fährt sofort los, die zweite folgt dicht dahinter
  for (const [t0, dur, dirn, col] of [
    [0.0, 0.09, 1, PALE],
    [0.11, 0.1, -1, WHITE],
  ] as const) {
    const q = (age - t0) / dur;
    if (q <= 0 || q >= 1) continue;
    const k = 1 - q;
    const x0 = dirn > 0 ? -42 : 42;
    const x1 = dirn > 0 ? 38 : -38;
    const y0 = -78;
    const y1 = 7;
    const u = ease.outCubic(q);
    const hx = lerp(x0, x1, u);
    const hy = lerp(y0, y1, u);
    const tail = Math.max(0, u - 0.68);
    const tx = lerp(x0, x1, tail);
    const ty = lerp(y0, y1, tail);
    p.line(tx, ty, hx, hy, (uu) => (uu > 0.72 ? WHITE : col), 0.65 + 0.35 * k);
    p.line(tx + dirn * 2, ty, hx + dirn * 2, hy, C, 0.65 * k);
    p.line(tx - dirn * 2, ty, hx - dirn * 2, hy, VIOLET, 0.5 * k);
    p.glowLine(tx, ty, hx, hy, 11, C, 0.55 * k);
    p.sparkle(hx, hy, 4 + 5 * k, col, WHITE, k);
  }

  // Trefferblitz in der Mitte
  if (flash > 0.02) {
    p.flare(0, -26, 10 + 15 * flash, flash, WHITE, PALE);
    p.sparkle(0, -26, 3 + 6 * flash, PALE, WHITE, flash);
    p.ring(0, -26, 9 + 25 * (1 - flash), 2, PALE, 0.7 * flash);
    p.glow(0, -26, 48, VIOLET, 0.38 * flash);
  }

  // Aufblitzen beim Bersten des Käfigs
  if (age > 0.64 && age < 0.8) {
    const q = (age - 0.64) / 0.16;
    const k = 1 - q;
    p.flare(0, -30, 10 + 20 * k, k, WHITE, PALE);
    p.sparkle(0, -30, 3 + 8 * k, PALE, WHITE, k);
    p.glow(0, -28, 48, VIOLET, 0.34 * k);
    ellipseRing(p, 0, 0.5, 20 + 42 * ease.outCubic(q), 6 + 15 * ease.outCubic(q), 2.4, PALE, 0.72 * k);
  }

  // Splitter und Funken
  burstShards(p, 0, -28, age, {
    count: 11,
    seed: 0x1001,
    t0: 0.06,
    speed: [55, 118],
    life: [0.4, 0.66],
    colors: [WHITE, PALE, C, VIOLET],
    gravity: 130,
    floor: 2,
    lift: 30,
  });
  burstShards(p, 0, -28, age, {
    count: 12,
    seed: 0x1002,
    t0: 0.16,
    speed: [65, 135],
    life: [0.38, 0.62],
    colors: [WHITE, PALE, C, GOLD[5]],
    gravity: 140,
    floor: 2,
    lift: 35,
  });
  burstSparks(p, 0, -28, age, {
    count: 10,
    seed: 0x1003,
    t0: 0.06,
    speed: [45, 115],
    life: [0.22, 0.42],
    colors: [WHITE, PALE, C],
    gravity: 90,
  });
  burstSparks(p, 0, -28, age, {
    count: 12,
    seed: 0x1004,
    t0: 0.16,
    speed: [50, 130],
    life: [0.22, 0.44],
    colors: [WHITE, PALE, C, GOLD[5]],
    gravity: 90,
  });

  // Berstende Glasscherben und aufsteigende Glut
  if (brk > 0) {
    const r = rng(0x51a8);
    for (let i = 0; i < 24; i++) {
      const a = r.range(0, TAU);
      const rr = r.range(12, 32);
      const delay = r.range(0, 0.1);
      const col = r.pick([WHITE, PALE, C, VIOLET, GOLD[5]]);
      const size = r.range(2.2, 5);
      const jx = r.range(-1, 1) * size * 1.8;
      const jy = size * 1.8;
      const q = (age - 0.68 - delay) / 0.32;
      if (q <= 0 || q >= 1) continue;
      const x = Math.cos(a) * (rr + 22 * q);
      const y = -26 + Math.sin(a) * rr * 1.5 + 92 * q * q;
      p.line(x, y, x + jx, y + jy, (u) => (u > 0.5 ? col : VIOLET), 1 - q);
      p.line(x + 1.3, y + 1.3, x + jx + 1.3, y + jy + 1.3, (u) => (u > 0.55 ? col : PALE), (1 - q) * 0.75);
      p.dot(x + jx, y + jy, WHITE, (1 - q) * 0.95);
      if (i % 3 === 0) p.sparkle(x, y, 2.4 * (1 - q) + 0.4, col, WHITE, 0.85 * (1 - q));
      if (i % 5 === 0) p.glow(x, y, 6, col, 0.28 * (1 - q));
    }
  }
  risingMotes(p, age, {
    seed: 0x51a9,
    count: 12,
    x: [-30, 30],
    y: -2,
    t0: 0.14,
    d: [0, 0.35],
    rise: [20, 55],
    life: [0.35, 0.6],
    colors: [C, PALE, VIOLET, GOLD[5]],
    sparkleEvery: 4,
  });

  // Der Frame hängt nur vom Alter ab: alle Ziele eines Flächeneffekts teilen ihn.
  blitPixelFrame(ctx, f, fx.x, fx.y, PX, `i-prismcage-${Math.floor(fx.age / 16)}`);
}

/** Konjunktion – Einschlag: zwei Sternpuls-Säulen mit goldenen Schockringen. */
function drawConjunctionImpact(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 0.92) return;
  const f = frameFor(230, 250, 115, 208);
  const p = new PixelPainter(f);

  const fade = 1 - seg(age, 0.7, 0.9);
  // Zwei schnelle Pulse: Beide Trefferpunkte fallen auf denselben Tick, darum
  // folgt der zweite Puls schon nach 100 ms statt erst nach 220 ms.
  const pulseK = Math.max(
    age < 0.14 ? Math.exp(-age * 14) : 0,
    age >= 0.1 ? Math.exp(-(age - 0.1) * 12) : 0,
  );

  // Sternenboden
  const sig = seg(age, 0, 0.08) * (1 - seg(age, 0.66, 0.9));
  if (sig > 0.01) {
    ellipseRing(p, 0, 0.5, 36, 11, 2.2, STAR[4], 0.72 * sig);
    ellipseRing(p, 0, 0.5, 27, 8, 1.4, GOLD[5], 0.55 * sig, age * 0.5);
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + age * 0.5;
      p.sparkle(Math.cos(a) * 36, 0.5 + Math.sin(a) * 11, 2.2, GOLD[5], WHITE, 0.7 * sig);
    }
    p.glow(0, 1, 46, GOLD[4], 0.24 * sig);
  }

  // Sternbild um das Ziel
  const stars: [number, number][] = [
    [0, -94],
    [-27, -54],
    [27, -46],
    [0, -10],
  ];
  for (let i = 0; i < stars.length; i++) {
    const tw = 0.62 + 0.38 * Math.sin(age * 22 + i * 1.7);
    const col = i === 0 ? GOLD[5] : STAR[5];
    p.sparkle(stars[i][0], stars[i][1], (i === 0 ? 5 : 3.2) * tw, col, WHITE, (0.55 + 0.4 * pulseK) * fade);
  }
  if (age > 0.12) {
    const c = seg(age, 0.12, 0.22) * fade * 0.8;
    p.line(stars[0][0], stars[0][1], stars[3][0], stars[3][1], STAR[5], c);
    p.line(stars[1][0], stars[1][1], stars[3][0], stars[3][1], STAR[5], c * 0.8);
    p.line(stars[2][0], stars[2][1], stars[3][0], stars[3][1], GOLD[5], c * 0.9);
    p.line(stars[1][0], stars[1][1], stars[2][0], stars[2][1], STAR[4], c * 0.7);
    p.glow(0, -54, 46, GOLD[4], 0.25 * c);
  }

  const pulses = [
    { t: 0.0, rmax: 58, col: PALE, ring2: GOLD[5] },
    { t: 0.1, rmax: 68, col: GOLD[5], ring2: C },
  ];
  for (let k = 0; k < 2; k++) {
    const pu = pulses[k];
    const u = age - pu.t;
    if (u < 0) continue;

    // Säule aus Sternenlicht
    if (u < 0.34) {
      const pk = (u < 0.025 ? u / 0.025 : 1) * (1 - seg(u, 0.06, 0.34));
      if (pk > 0.01) {
        p.beam(
          0,
          -206,
          0,
          0,
          11,
          (_uu, v) => (v < 0.22 ? WHITE : v < 0.5 ? pu.col : STAR[4]),
          (uu, v) => pk * (1 - v * v) * (0.16 + 0.6 * smooth(0, 0.32, uu)),
        );
        p.beam(0, -206, 0, 0, 2.6, () => WHITE, (uu) => pk * 0.85 * smooth(0, 0.3, uu) * (0.5 + 0.5 * uu));
        p.glowLine(0, -190, 0, 0, 22, k === 0 ? STAR[4] : GOLD[4], 0.34 * pk);
        p.sparkle(0, -122, 4 + 5 * pk, pu.col, WHITE, pk);
      }
    }

    // Trefferblitz am Körper
    if (u < 0.11) {
      const q = u / 0.11;
      const kk = 1 - q;
      p.flare(0, -30, 8 + 16 * kk, kk, WHITE, pu.col);
      p.sparkle(0, -30, 2 + 6 * kk, pu.col, WHITE, kk);
    }

    // Boden-Schockringe
    const q = u / (k === 0 ? 0.4 : 0.48);
    if (q > 0 && q < 1) {
      const rx = 10 + (pu.rmax - 10) * ease.outCubic(q);
      const ry = 3 + (rx - 10) * 0.3;
      ellipseRing(p, 0, 0.5, rx, ry, 2.4, pu.col, 0.9 * (1 - q) ** 0.8);
      ellipseRing(p, 0, 0.5, rx * 0.72, ry * 0.72, 1.4, pu.ring2, 0.65 * (1 - q));
      if (k === 1) ellipseRing(p, 0, 0.5, rx * 1.18, ry * 1.16, 1.4, STAR[4], 0.42 * (1 - q));
    }

    burstSparks(p, 0, -2, age, {
      count: 9,
      seed: 0x2200 + k * 7,
      t0: pu.t + 0.01,
      speed: [35, 95],
      life: [0.28, 0.5],
      colors: [WHITE, GOLD[6], pu.col, STAR[4]],
      gravity: 115,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.85,
      lift: 15,
    });
    burstShards(p, 0, -26, age, {
      count: 5,
      seed: 0x3300 + k * 11,
      t0: pu.t + 0.02,
      speed: [45, 85],
      life: [0.25, 0.4],
      colors: [WHITE, pu.col, GOLD[6]],
      gravity: 60,
      len: [1.6, 2.6],
    });
  }

  // Verwundbarkeits-Marke: goldene Funkensiegel um das Ziel
  if (age > 0.18) {
    const m = seg(age, 0.18, 0.28) * fade;
    for (let i = 0; i < 3; i++) {
      const a = age * 1.4 + (i * TAU) / 3;
      const sx = Math.cos(a) * 34;
      const sy = -32 + Math.sin(a) * 10;
      p.sparkle(sx, sy, 3.6 * (0.7 + 0.3 * Math.sin(age * 20 + i)), GOLD[5], WHITE, 0.85 * m);
    }
  }

  // Aufsteigende Glut
  risingMotes(p, age, {
    seed: 0x77c1,
    count: 12,
    x: [-30, 30],
    y: -4,
    t0: 0.04,
    d: [0, 0.35],
    rise: [18, 48],
    life: [0.35, 0.65],
    colors: [GOLD[5], STAR[5], C],
    sparkleEvery: 3,
  });

  const g = 1 - seg(age, 0.1, 0.6);
  p.glow(0, -28, 52, STAR[3], 0.28 * g);
  p.glow(0, 1, 40, GOLD[3], 0.22 * g);

  blitPixelFrame(ctx, f, fx.x, fx.y, PX, `i-conjunction-${Math.floor(fx.age / 16)}`);
}

/** Kometenlanze – Einschlag: Die Lanze durchbohrt das Ziel, Splitter und Glut bleiben. */
function drawCometLanceImpact(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 0.84) return;
  const f = frameFor(320, 220, 160, 178);
  const p = new PixelPainter(f);

  // Diagonale durch die Zielmitte (0, -24): von oben links nach unten rechts
  const ax = -104;
  const ay = -104;
  const bx = 72;
  const by = 16;
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const cT = ((0 - ax) * dx + (-24 - ay) * dy) / (len * len);

  // Trefferblitz
  if (age < 0.15) {
    const q = age / 0.15;
    const k = 1 - q;
    p.flare(0, -24, 12 + 22 * (1 - q * 0.6), k, WHITE, C);
    p.sparkle(0, -24, 3 + 9 * k, PALE, WHITE, k);
    p.ring(0, -24, 6 + 30 * ease.outCubic(q), 2.4, (_v, ang) => (ang > 0 ? PALE : WHITE), 0.75 * k);
  }

  // Durchschlagende Lanze
  const fadeBeam = 1 - seg(age, 0.07, 0.36);
  if (fadeBeam > 0.01) {
    const grow = ease.outCubic(seg(age, 0, 0.07));
    const s0 = lerp(cT - 0.25, 0, grow);
    const s1 = lerp(cT - 0.1, 1, ease.outCubic(seg(age, 0, 0.12)));
    const x0 = ax + dx * s0;
    const y0 = ay + dy * s0;
    const x1 = ax + dx * s1;
    const y1 = ay + dy * s1;
    if (Math.hypot(x1 - x0, y1 - y0) > 1) {
      p.beam(
        x0,
        y0,
        x1,
        y1,
        11,
        (_u, v) => (v < 0.2 ? WHITE : v < 0.48 ? PALE : v < 0.75 ? C : VIOLET),
        (_u, v) => fadeBeam * (1 - v * v) * 0.85,
      );
      p.beam(x0, y0, x1, y1, 3, () => WHITE, (u) => fadeBeam * (0.55 + 0.4 * Math.sin(Math.PI * u)));
      p.glowLine(x0, y0, x1, y1, 20, C, 0.42 * fadeBeam);
      p.glowLine(x0, y0, x1, y1, 34, VIOLET, 0.2 * fadeBeam);
    }
    if (age < 0.22) {
      const sp = ease.outCubic(seg(age, 0, 0.17));
      p.sparkle(ax + dx * sp, ay + dy * sp, 4.5, C, WHITE, 0.95 * (1 - seg(age, 0.13, 0.22)));
    }
  }

  // Ring quer zur Lanze
  {
    const rot = Math.atan2(dy, dx);
    const q = seg(age, 0, 0.3);
    if (q < 1) {
      const rx = 7 + 12 * ease.outCubic(q);
      const ry = 24 + 8 * ease.outCubic(q);
      ellipseRing(p, 0, -24, rx, ry, 2.4, PALE, 0.85 * (1 - q), rot);
      ellipseRing(p, 0, -24, rx * 0.6 + 2, ry * 0.9, 1.5, WHITE, 0.6 * (1 - q), rot);
    }
  }

  // Boden-Schockring
  {
    const q = seg(age, 0.02, 0.46);
    if (q > 0 && q < 1) {
      const rx = 8 + 52 * ease.outCubic(q);
      ellipseRing(p, 0, 1, rx, 3 + rx * 0.3, 2.4, C, 0.85 * (1 - q));
      ellipseRing(p, 0, 1, rx * 0.7, 2 + rx * 0.21, 1.4, PALE, 0.55 * (1 - q));
    }
  }

  // Splitter und Funken
  burstShards(p, 0, -24, age, {
    count: 18,
    seed: 0x5501,
    t0: 0.015,
    speed: [55, 145],
    life: [0.4, 0.68],
    colors: [WHITE, PALE, C, VIOLET, DIM],
    gravity: 140,
    floor: 2,
    dir: 0.1,
    spread: Math.PI,
    len: [2, 4.2],
  });
  burstSparks(p, 0, -24, age, {
    count: 16,
    seed: 0x5502,
    t0: 0.01,
    speed: [50, 150],
    life: [0.25, 0.5],
    colors: [WHITE, C, GOLD[6], PALE, VIOLET],
    gravity: 80,
    dir: 0.25,
    spread: Math.PI * 0.9,
  });

  // Verwehender arkaner Rauch
  const r = rng(0x5503);
  for (let i = 0; i < 7; i++) {
    const ox = r.range(-34, 30);
    const oy = r.range(-42, -8);
    const delay = r.range(0.02, 0.12);
    const life = r.range(0.45, 0.7);
    const rx0 = r.range(4, 8.5);
    const col = r.pick([VIOLET, DIM, STAR[4], C]);
    const q = (age - delay) / life;
    if (q <= 0 || q >= 1) continue;
    const env = Math.sin(Math.PI * Math.min(1, q * 1.15));
    const rx = rx0 * (0.6 + 0.9 * q);
    p.ellipse(ox + 6 * q, oy - 10 * q - 6 * q * q, rx, rx * 0.8, col, 0.19 * env);
  }

  risingMotes(p, age, {
    seed: 0x5504,
    count: 12,
    x: [-40, 40],
    y: -4,
    t0: 0.05,
    d: [0, 0.3],
    rise: [25, 65],
    life: [0.4, 0.75],
    colors: [C, PALE, VIOLET, GOLD[5]],
    sparkleEvery: 4,
  });

  // Nachzuckende Spitzen entlang der Lanze
  for (let i = 0; i < 5; i++) {
    const t0 = 0.05 + i * 0.08;
    const q = (age - t0) / 0.35;
    if (q <= 0 || q >= 1) continue;
    const u = 0.1 + i * 0.2;
    const x = ax + dx * u + (i % 2 ? 4 : -3);
    const y = ay + dy * u - 4 + (i % 3 ? 0 : 5);
    p.sparkle(x, y, 2.2 * (1 - q) + 0.4, PALE, WHITE, 0.75 * (1 - q));
  }

  const pool = 1 - seg(age, 0.05, 0.55);
  p.glow(0, -26, 56, C, 0.3 * pool);
  p.glow(0, 1, 44, VIOLET, 0.28 * pool);

  blitPixelFrame(ctx, f, fx.x, fx.y, PX, `i-cometlance-${Math.floor(fx.age / 16)}`);
}

/**
 * Ereignishorizont – Einschlag je Gegner: Ein Sogring schnürt das Ziel
 * zusammen. Bewusst ohne zentrale Blitze oder Flächen, damit der schwarze
 * Kern am Primärziel beim Treffer sichtbar bleibt.
 */
function drawEventHorizonImpact(ctx: CanvasRenderingContext2D, fx: ArenaFx): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 0.72) return;
  const f = frameFor(160, 190, 80, 150);
  const p = new PixelPainter(f);
  const cx = 0;
  const cy = -28;
  const ringR = 12;

  // Einwärts gerichtete Sogfäden: enden am Ring, nicht in der Mitte.
  const r = rng(0x9090);
  for (let i = 0; i < 14; i++) {
    const a = r.range(0, TAU);
    const r0 = r.range(22, 42);
    const delay = r.range(0, 0.03);
    const spin = r.range(-1.6, 1.6);
    const col = r.pick([PALE, C, STAR[5], VIOLET]);
    const q = (age - delay) / 0.12;
    if (q <= 0 || q >= 1) continue;
    const rad = ringR + (r0 - ringR) * (1 - ease.inCubic(q));
    const ang = a + spin * q * q;
    const q2 = Math.max(0, q - 0.25);
    const rad2 = ringR + (r0 - ringR) * (1 - ease.inCubic(q2));
    const ang2 = a + spin * q2 * q2;
    p.line(
      cx + Math.cos(ang2) * rad2,
      cy + Math.sin(ang2) * rad2 * 0.85,
      cx + Math.cos(ang) * rad,
      cy + Math.sin(ang) * rad * 0.85,
      (u) => (u > 0.6 ? WHITE : col),
      0.2 + 0.8 * q,
    );
  }

  // Zuschnappen: heller Ring um das Ziel, die Mitte bleibt frei
  if (age > 0.04 && age < 0.32) {
    const q = (age - 0.04) / 0.28;
    const k = 1 - q;
    const rr = ringR - 3 * (1 - Math.min(1, q * 3)) + 24 * ease.outCubic(q);
    p.ring(
      cx,
      cy,
      rr,
      3.4,
      (v) => (v > 0.5 ? WHITE : q < 0.35 ? PALE : C),
      (_v, ang) => 0.9 * k * (0.7 + 0.3 * Math.sin(ang * 2 + age * 24)),
    );
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + age * 5;
      p.sparkle(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.9, 2.2 * k + 0.5, i % 2 ? STAR[5] : PALE, WHITE, 0.85 * k);
    }
  }

  // Violetter Nachzieher
  if (age > 0.08 && age < 0.5) {
    const q = seg(age, 0.08, 0.5);
    const rr = 16 + 20 * ease.outCubic(q);
    p.ring(cx, cy, rr, 2.2, (v) => (v < 0.5 ? VOID[5] : VIOLET), (_v, ang) => 0.55 * (1 - q) * (0.6 + 0.4 * Math.sin(ang * 3 + age * 20)));
  }

  // Bodenring
  {
    const q = seg(age, 0.06, 0.48);
    if (q > 0 && q < 1) {
      const rx = 8 + 34 * ease.outCubic(q);
      ellipseRing(p, 0, 1, rx, 3 + rx * 0.3, 2.4, C, 0.75 * (1 - q));
      ellipseRing(p, 0, 1, rx * 0.6, 2 + rx * 0.18, 1.4, PALE, 0.5 * (1 - q));
    }
  }

  burstSparks(p, cx, cy, age, {
    count: 14,
    seed: 0x9092,
    t0: 0.05,
    speed: [48, 118],
    life: [0.24, 0.44],
    colors: [WHITE, PALE, C, STAR[5], GOLD[5]],
    gravity: 95,
  });

  risingMotes(p, age, {
    seed: 0x9093,
    count: 12,
    x: [-30, 30],
    y: -4,
    t0: 0.08,
    d: [0.02, 0.22],
    rise: [15, 45],
    life: [0.3, 0.55],
    colors: [C, PALE, STAR[5], GOLD[5]],
    sparkleEvery: 3,
  });

  // Nur am Boden Licht – der Kern des Lochs bleibt unverdeckt.
  const pool = 1 - seg(age, 0.1, 0.62);
  p.glow(0, 1, 36, STAR[3], 0.26 * pool);
  p.glow(0, 1, 22, C, 0.2 * pool);

  blitPixelFrame(ctx, f, fx.x, fx.y, PX, `i-eventhorizon-${Math.floor(fx.age / 16)}`);
}

// ════════════════════════════════════════════════════════════════════════════
// ULTIMATE-BÜHNE: EREIGNISHORIZONT
// ════════════════════════════════════════════════════════════════════════════

const HOLE_RS = 13.5;
const DISK_E = 17.5;
const DISK_SI = 0.25;
const DISK_SI_ARCH = 0.46;
const DISK_TILT = -0.14;
const CT = Math.cos(DISK_TILT);
const ST = Math.sin(DISK_TILT);
const BAYER_D = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const DISK_BANDS = [
  { r0: 18, r1: 24, n: 5, hot: 1.35, k: 0.3 },
  { r0: 26, r1: 34, n: 3, hot: 0.92, k: 1.9 },
  { r0: 35.5, r1: 46, n: 2, hot: 0.64, k: 3.7 },
  { r0: 47.5, r1: 60, n: 1, hot: 0.42, k: 5.2 },
];
const FLOOR_Y = 31;

interface DiskSample {
  I: number;
  dop: number;
}

/** Helligkeit der Scheibe an einem Punkt der Scheibenebene (bandiert, gestreift, rotierend). */
function diskAt(X: number, Z: number, turns: number): DiskSample | null {
  const rho = Math.sqrt(X * X + Z * Z);
  for (const b of DISK_BANDS) {
    if (rho < b.r0 || rho > b.r1) continue;
    const w = (rho - b.r0) / (b.r1 - b.r0);
    const ph = Math.atan2(Z, X) - (TAU * b.n * turns) / 4;
    const streak = 0.62 + 0.22 * Math.cos(7 * ph + rho * 0.8 + b.k) + 0.16 * Math.cos(13 * ph - rho * 1.6 + b.k * 2);
    const lane = 0.72 + 0.28 * Math.cos(rho * 2.3 + b.k);
    const edge = smooth(0, 0.18, w) * (1 - smooth(0.78, 1, w));
    return { I: b.hot * streak * lane * (0.35 + 0.65 * edge), dop: -X / rho };
  }
  return null;
}

/**
 * Loch + Scheibe, Strahl für Strahl: die nahe Hälfte direkt vor dem Loch, die
 * ferne Hälfte durch die Lichtbeugung über das Loch gekrümmt, dazu Schatten
 * und Photonenring. `scale` lässt das Ganze entstehen und verdampfen.
 */
function drawHole(
  p: PixelPainter,
  f: PixelFrame,
  ramp8: readonly number[],
  turns: number,
  pulse: number,
  scale: number,
  gain: number,
): void {
  const RAMP = [ramp8[1], ramp8[2], ramp8[3], ramp8[4], ramp8[5], ramp8[6], ramp8[7], WHITE];
  const n = RAMP.length;
  const W = Math.ceil(62 * scale) + 1;
  const H = Math.ceil(44 * scale) + 1;
  const rsLocal = HOLE_RS * scale;

  p.shade(-W, -H, W, H, (x, y, out) => {
    const xs = x / scale;
    const ys = y / scale;
    const u = xs * CT + ys * ST;
    const v = -xs * ST + ys * CT;
    const r = Math.sqrt(u * u + v * v);
    let s: DiskSample | null = null;
    if (v > 0) s = diskAt(u, -v / DISK_SI, turns);
    if (!s && r > HOLE_RS) {
      const k = 1 - (DISK_E * DISK_E) / (r * r);
      const bu = u * k;
      const bv = v * k;
      const si = k > 0 ? DISK_SI_ARCH : DISK_SI;
      if (-bv / si > 0) s = diskAt(bu, -bv / si, turns);
    }
    if (!s || s.I < 0.06) {
      if (r < HOLE_RS - 0.4) return ramp8[0];
      if (r < HOLE_RS + 0.7) {
        const ang = Math.atan2(v, u);
        const ff = 0.5 + 0.5 * Math.cos(3 * ang + (TAU * 2 * turns) / 4) + pulse * 0.4;
        out.k = 0.3 * gain;
        return ff > 0.55 ? WHITE : ramp8[7];
      }
      return;
    }
    // Ton: zwischen Rampenstufen gedithert; die uns zulaufende Seite heller und eisiger
    const I = s.I * 1.3 * (1 + 0.55 * s.dop) * (1 + 0.25 * pulse) * gain;
    const ff = clamp(I) * (n - 1);
    let i = Math.floor(ff);
    if (ff - i > BAYER_D[((Math.floor(y) & 3) << 2) | (Math.floor(x) & 3)]) i = Math.min(n - 1, i + 1);
    if (i === 0 && I < 0.12) return;
    let c = RAMP[i];
    if (s.dop > 0.35 && i >= n - 3) c = mix(c, ICE, Math.min(1, (s.dop - 0.35) * 2));
    if (s.dop < -0.4 && i >= 2 && i < n - 2) c = mix(c, ramp8[3], 0.35);
    if (i >= n - 4 && ((Math.floor(x) + Math.floor(y)) & 1) === 0) out.k = 0.3 * Math.min(1, I - 0.35);
    return c;
  });

  // Schatten: im Kern Licht löschen, außer wo die nahe Scheibe davorliegt
  p.shade(-rsLocal, -rsLocal, rsLocal, rsLocal, (x, y, o) => {
    const xs = x / scale;
    const ys = y / scale;
    const u = xs * CT + ys * ST;
    const v = -xs * ST + ys * CT;
    if (u * u + v * v >= (HOLE_RS - 0.7) ** 2) return;
    if (v > 0 && diskAt(u, -v / DISK_SI, turns)) return;
    const sx = Math.floor(x) + f.ox;
    const sy = Math.floor(y) + f.oy;
    if (sx >= 0 && sy >= 0 && sx < f.w && sy < f.h) f.light[sy * f.w + sx] = 0;
    o.c = ramp8[0];
    return ramp8[0];
  });

  // zarter Halo um den Photonenring
  p.ring(
    0,
    0,
    (HOLE_RS + 4.2) * scale,
    4.2 * scale,
    (_v, ang) => (Math.cos(3 * ang + (TAU * 2 * turns) / 4) > -0.2 ? ramp8[7] : ramp8[6]),
    (v) => (0.2 + 0.24 * pulse) * (1 - v) * Math.min(1, gain),
  );
}

/**
 * Bühne des Ereignishorizonts: öffnet sich beim Ziel, hält die Scheibe,
 * kollabiert mit Schockwelle und verdampft zu einem verblassenden Ring.
 * Anker ist das Ziel (`fx.toX`), der Boden liegt auf `fx.y`.
 */
export function drawMageT3UltStage(ctx: CanvasRenderingContext2D, fx: ArenaFx, tRaw: number): void {
  const t = clamp01(tRaw);
  if (t >= 1) return;
  // Anker ist das Ziel: das Loch steht am Gegner (toX), sein Boden unter ihm (toY).
  // Keine generische Einrückung – die Bühne trägt `aim: 'front'`, damit die
  // Kante das Loch nicht von seinem Ziel wegschiebt.
  const targetX = fx.toX ?? fx.x + 170;
  const hx = clamp(targetX, 48, ARENA_W - 48);
  const groundY = (fx.toY ?? fx.y) + 2;
  const hy = groundY - FLOOR_Y * PX;

  const f = frameFor(320, 270, 160, 150);
  const p = new PixelPainter(f);
  const ramp = VOID;

  // Reale Vorlaufzeit bis zum Treffer (140–340 ms, je nach Distanz). Der
  // Kollaps sitzt auf dem Treffer; Öffnen davor, Nachbeben danach.
  const hitT = clamp((fx.lead ?? 340) / 1900, 0.06, 0.22);
  const openEnd = Math.max(0.035, hitT * 0.62);
  const flashW = Math.max(0.04, Math.min(0.06, hitT * 0.36));
  const open = seg(t, 0.006, openEnd);
  const openE = ease.outCubic(open);
  const pinch = Math.sin(Math.PI * seg(t, hitT - 0.045, hitT + 0.06));
  const evap = ease.inCubic(seg(t, 0.76, 0.97));
  const alive = seg(t, 0.008, openEnd * 0.7) * (1 - evap);
  const flash = Math.max(0, 1 - Math.abs(t - hitT) / flashW);
  const dim = 1 - smooth(0.8, 0.99, t);
  const residue = smooth(0.62, 0.92, t);
  const scale = Math.max(0.0001, (0.22 + 0.78 * openE) * (1 - 0.26 * pinch) * (1 - evap));
  const gain = 0.55 + 0.45 * openE + 0.45 * flash;
  const turns = t * (2.6 + 1.0 * openE) + 0.35 * pinch;

  // Sternenfeld im Hintergrund (nur wo Platz um das Loch ist)
  {
    const r = rng(0x5e6f);
    for (let i = 0; i < 22; i++) {
      const x = r.range(-146, 146);
      const y = r.range(-140, 6);
      const ph = r.range(0, TAU);
      const sz = r.range(1.2, 2.4);
      const col = r.pick([ramp[6], ramp[7], C, STAR[5], GOLD[5]]);
      if (Math.hypot(x, y) < 56) continue;
      if (Math.abs(x) > 148) continue;
      const tw = 0.55 + 0.45 * Math.sin(t * 46 + ph);
      p.sparkle(x, y, sz * tw, col, WHITE, 0.5 * tw * openE * dim);
    }
  }

  // Warmer Lichtschein hinter dem Loch
  if (alive > 0.02) {
    p.glow(0, 0, 80 * scale + 22, ramp[4], 0.2 * alive * dim);
    p.glow(0, 0, 46 * scale + 16, mix(ramp[6], ramp[5], 0.5), 0.4 * alive * dim * (0.7 + 0.5 * flash));
    p.glow(0, FLOOR_Y, 58 * scale + 22, ramp[4], 0.24 * alive * dim);
  }

  // Bodensiegel
  {
    const a = Math.max(openE * (1 - evap * 0.6), residue * 0.55) * dim;
    if (a > 0.01) {
      ellipseRing(p, 0, FLOOR_Y, 46, 14, 2.4, ramp[5], 0.78 * a);
      ellipseRing(p, 0, FLOOR_Y, 36, 11, 1.4, ramp[4], 0.62 * a, turns * 0.55);
      for (let i = 0; i < 8; i++) {
        const ang = (i * TAU) / 8 - turns * 0.8;
        p.dot(Math.cos(ang) * 46, FLOOR_Y + Math.sin(ang) * 14, i % 2 ? ramp[6] : ramp[5], 0.85 * a);
      }
      p.glow(0, FLOOR_Y, 52, ramp[4], 0.2 * a);
    }
  }

  // Öffnungs-Glanz
  const glintEnd = openEnd + 0.03;
  if (t < glintEnd) {
    const k = 1 - seg(t, Math.max(0.015, openEnd * 0.55), glintEnd);
    const grow = seg(t, 0, Math.max(0.02, openEnd * 0.55));
    p.flare(0, 0, 2 + 18 * grow, k, WHITE, ramp[6]);
    p.sparkle(0, 0, 3 + 9 * grow * k, ramp[6], WHITE, k);
    p.glow(0, 0, 22 + 28 * grow, ramp[6], 0.4 * k);
    const q = seg(t, 0.006, glintEnd + 0.03);
    if (q > 0 && q < 1) {
      const rx = 6 + 30 * ease.outCubic(q);
      ellipseRing(p, 0, FLOOR_Y, rx, rx * 0.32, 2.2, ramp[5], 0.7 * (1 - q));
    }
  }

  // Einfliegende Staubteilchen (spiralförmig, hinter dem Loch gezeichnet)
  let rsNow = HOLE_RS * scale;
  {
    const r = rng(0x1a2b);
    for (let i = 0; i < 26; i++) {
      const a0 = r.range(0, TAU);
      const d0 = r.range(46, 94);
      const t0 = r.range(0.005, hitT + 0.48);
      const life = r.range(0.34, 0.58);
      const spin = r.range(0.9, 1.7);
      const col = r.pick([WHITE, ramp[7], ramp[6], ramp[5], C, PALE]);
      const age = t - t0;
      if (age <= 0 || age >= life) continue;
      const q = (age / life) ** 1.7;
      const q2 = (Math.max(0, age - 0.055) / life) ** 1.7;
      const d = rsNow + 2 + (d0 - rsNow - 2) * (1 - q);
      const d2 = rsNow + 2 + (d0 - rsNow - 2) * (1 - q2);
      const a = a0 + spin * q;
      const a2 = a0 + spin * q2;
      const x = Math.cos(a) * d * 1.12;
      const y = Math.sin(a) * d * 0.7;
      const x2 = Math.cos(a2) * d2 * 1.12;
      const y2 = Math.sin(a2) * d2 * 0.7;
      if (d < rsNow + 3 || y > FLOOR_Y - 1 || y < -142 || Math.abs(x) > 150) continue;
      if (y2 > FLOOR_Y - 1 || y2 < -142 || Math.abs(x2) > 152) continue;
      p.line(x2, y2, x, y, (u) => (u > 0.6 ? col : ramp[4]), Math.min(1, age * 9) * 0.95 * dim);
      if (i % 3 === 0) p.glow(x, y, 3.6, col, 0.28 * dim);
    }
  }

  // Trümmer, die in die Scheibe stürzen
  if (alive > 0.02 && scale > 0.03) {
    const r = rng(0x3c4d);
    for (let i = 0; i < 14; i++) {
      const ph0 = r.range(0, TAU);
      const rho0 = r.range(52, 88);
      const hgt = r.range(-16, 10);
      const size = r.range(1.5, 2.6);
      const t0 = r.range(0.005, hitT + 0.37);
      const life = r.range(0.36, 0.6);
      const age = t - t0;
      if (age <= 0 || age >= life) continue;
      const at = (aa: number): { x: number; y: number; Z: number; rho: number } => {
        const q = clamp01(aa / life);
        const rho = rsNow + 1 + (rho0 - rsNow - 1) * (1 - Math.pow(q, 1.5));
        const ph = ph0 + 2.2 * Math.pow(q, 1.6) * (1 + 1.4 * q);
        const X = Math.cos(ph) * rho;
        const Z = Math.sin(ph) * rho;
        const sx = X;
        const sy = -Z * 0.25 + hgt * (1 - q);
        return { x: sx * CT - sy * ST, y: sx * ST + sy * CT, Z, rho };
      };
      const a = at(age);
      if (a.Z > 0 && Math.hypot(a.x, a.y) < rsNow + 1) continue;
      if (Math.abs(a.x) > 150 || a.y < -142 || a.y > FLOOR_Y + 2) continue;
      const b = at(age - 0.04);
      if (a.rho < rsNow + 3) {
        p.px(a.x, a.y, WHITE);
        p.glow(a.x, a.y, 6, ramp[6], 0.5 * dim);
        continue;
      }
      const heat = 1 - smooth(15, 34, a.rho);
      if (heat > 0.05) {
        const ddx = a.x - b.x;
        const ddy = a.y - b.y;
        const l = Math.hypot(ddx, ddy) || 1;
        const sl = 1 + heat * 8;
        p.line(a.x - (ddx / l) * sl, a.y - (ddy / l) * sl, a.x, a.y, (u) => (u > 0.7 ? WHITE : u > 0.35 ? ramp[6] : ramp[4]), 0.95 * dim);
        p.glow(a.x, a.y, 4, ramp[6], 0.35 * heat * dim);
        continue;
      }
      // Brocken: dunkler Körper, dem Loch zugewandte Kante violett beleuchtet
      const l = Math.hypot(a.x, a.y) || 1;
      const lx = -a.x / l;
      const ly = -a.y / l;
      p.dot(b.x, b.y, ramp[3], 0.75 * dim);
      const c2 = at(age - 0.1);
      p.dot(c2.x, c2.y, ramp[3], 0.5 * dim);
      p.px(a.x, a.y, ROCK[2]);
      p.px(a.x + 1, a.y, ROCK[1]);
      p.px(a.x, a.y + 1, ROCK[1]);
      if (size > 2.2) {
        p.px(a.x + 1, a.y + 1, ROCK[0]);
        p.px(a.x - 1, a.y, ROCK[1]);
        p.px(a.x, a.y - 1, ROCK[2]);
      }
      p.px(a.x + Math.round(lx * 1.4), a.y + Math.round(ly * 1.4), size > 2.2 ? ramp[6] : ramp[5]);
      p.glow(a.x, a.y, 4, ramp[5], 0.14 * dim);
    }
  }

  // Das Loch selbst
  if (alive > 0.02 && scale > 0.025) {
    drawHole(p, f, ramp, turns, flash, scale, gain);
  }

  // Kollaps: Blitz und waagerechter Lichtstrich, Kulmination genau beim Treffer
  if (t > hitT - 0.05 && t < hitT + 0.1) {
    const pre = seg(t, hitT - 0.05, hitT);
    const post = seg(t, hitT, hitT + 0.1);
    const env = t <= hitT ? smooth(0, 1, pre) : 1 - post;
    const arm = 10 + 46 * env;
    p.flare(0, 0, arm, env, WHITE, PALE);
    p.sparkle(0, 0, 4 + 9 * env, ramp[7], WHITE, env);
    const reach = 66 * ease.outCubic(pre);
    if (reach > 2 && env > 0.01) {
      p.beam(-reach, 0, reach, 0, 4.5, (_u, v) => (v < 0.3 ? WHITE : PALE), (u, v) => 0.8 * env * (1 - v * v) * (1 - u * 0.6));
      p.glowLine(-reach, 0, reach, 0, 22, ramp[6], 0.4 * env);
    }
  }

  // Kugel-Druckwelle mit innerem Nachläufer (läuft nach dem Treffer nach außen)
  {
    const q = seg(t, hitT - 0.015, hitT + 0.3);
    if (q > 0 && q < 1) {
      const rr = 16 + 92 * ease.outCubic(q);
      const wv = 3 + 5 * (1 - q);
      p.ring(
        0,
        0,
        rr,
        wv,
        (v) => (v > 0.45 ? ramp[7] : v > 0.2 ? ramp[6] : ramp[4]),
        (_v, ang) => 0.85 * (1 - q) ** 0.8 * (0.7 + 0.3 * Math.sin(ang * 5 + t * 40)),
      );
      const q2 = seg(q, 0.14, 1);
      if (q2 > 0 && q2 < 1) {
        p.ring(0, 0, rr * 0.76, 2.2, (_v, ang) => (Math.sin(ang * 4 - t * 34) > -0.3 ? ramp[6] : ramp[4]), 0.5 * (1 - q2));
      }
    }
  }

  // Boden-Schockwellen
  {
    const q = seg(t, hitT - 0.015, hitT + 0.32);
    if (q > 0 && q < 1) {
      const e = ease.outCubic(q);
      const rx = 10 + 86 * e;
      const ry = 3 + rx * 0.32;
      const hot = mix(WHITE, ramp[6], smooth(0, 0.35, q));
      ellipseRing(p, 0, FLOOR_Y, rx, ry, 3.4, hot, 0.95 * (1 - q) ** 0.9);
      ellipseRing(p, 0, FLOOR_Y, rx * 0.78, ry * 0.78, 2.2, ramp[5], 0.7 * (1 - q));
      const q2 = seg(q, 0.18, 1);
      if (q2 > 0 && q2 < 1) ellipseRing(p, 0, FLOOR_Y, rx * 0.55, ry * 0.55, 1.8, ICE, 0.5 * (1 - q2));
    }
    const q2 = seg(t, hitT + 0.08, hitT + 0.54);
    if (q2 > 0 && q2 < 1) {
      const rx = 16 + 68 * ease.outCubic(q2);
      ellipseRing(p, 0, FLOOR_Y, rx, 4 + rx * 0.32, 2.4, ramp[5], 0.6 * (1 - q2));
      ellipseRing(p, 0, FLOOR_Y, rx * 0.45, 2 + rx * 0.14, 1.4, ramp[6], 0.4 * (1 - q2));
    }
  }

  // Aufgewirbelter Staub der Schockwelle
  if (t > hitT - 0.02) {
    const r = rng(0x6f70);
    for (let i = 0; i < 20; i++) {
      const a = r.range(0, TAU);
      const sp = r.range(45, 125);
      const life = r.range(0.28, 0.5);
      const delay = r.range(0, 0.05);
      const col = r.pick([ramp[7], ramp[6], ramp[5], C, GOLD[5]]);
      const age = t - (hitT - 0.005) - delay;
      if (age <= 0 || age >= life) continue;
      const q = age / life;
      const rr = sp * age * 0.78;
      const x = Math.cos(a) * rr * 0.85;
      const y = FLOOR_Y + Math.sin(a) * rr * 0.32 - 16 * age * (1 - q);
      const yPrev = FLOOR_Y + Math.sin(a) * (rr * 0.82) * 0.32 - 16 * Math.max(0, age - 0.03) * (1 - q);
      p.line(x * 0.9, yPrev, x, y, (u) => (u > 0.5 ? col : ramp[4]), (1 - q) * 0.85 * dim);
      if (i % 4 === 0) p.sparkle(x, y, 2 * (1 - q) + 0.4, col, WHITE, 0.65 * (1 - q) * dim);
    }
  }

  // Verdampfen: letzter Ring und aufsteigende Glut
  if (t > 0.74) {
    const q = seg(t, 0.76, 0.985);
    if (q > 0 && q < 1) {
      const rr = 10 + 52 * ease.outCubic(q);
      p.ring(0, 0, rr, 3.2, (_v, ang) => (Math.sin(ang * 3 + t * 24) > -0.4 ? ramp[6] : ramp[4]), 0.76 * (1 - q));
      p.ring(0, 0, rr * 0.7, 2.2, ramp[4], 0.48 * (1 - q));
    }
    const r = rng(0x7a8b);
    for (let i = 0; i < 14; i++) {
      const x0 = r.range(-44, 44);
      const rise = r.range(22, 62);
      const life = r.range(0.22, 0.4);
      const t0 = 0.64 + r.range(0, 0.22);
      const ph = r.range(0, TAU);
      const col = r.pick([WHITE, ramp[7], ramp[6], GOLD[5]]);
      const age = t - t0;
      if (age <= 0 || age >= life) continue;
      const q = age / life;
      const x = x0 + Math.sin(q * 6 + ph) * 5;
      const y = FLOOR_Y - 3 - rise * q;
      p.dot(x, y, col, Math.sin(Math.PI * q) * 0.9);
      if (i % 3 === 0) p.sparkle(x, y, 2.2 * (1 - q) + 0.5, col, WHITE, 0.7 * (1 - q));
    }
  }

  // Verblassende Restmarke am Boden
  if (t > 0.72) {
    const k = smooth(0.72, 0.85, t) * (1 - smooth(0.92, 1, t)) * 0.85;
    if (k > 0.01) {
      ellipseRing(p, 0, FLOOR_Y, 44, 13.5, 2.4, ramp[5], 0.7 * k);
      ellipseRing(p, 0, FLOOR_Y, 32, 10, 1.2, ramp[4], 0.5 * k, turns * 0.5);
      p.sparkle(0, FLOOR_Y, 3.5, ramp[6], WHITE, 0.7 * k);
    }
  }

  blitPixelFrame(ctx, f, hx, hy, PX);
}

// ════════════════════════════════════════════════════════════════════════════
// GRUNDANGRIFF: SPLITTERSTRAHL
// ════════════════════════════════════════════════════════════════════════════

/** Prisma-Projektil: eine leuchtende Kristalllanze mit Schweif, entlang der Flugbahn orientiert. */
export function drawPrismProjectile(ctx: CanvasRenderingContext2D, pr: ArenaProjectileView): void {
  const f = frameFor(72, 46, 36, 23);
  const p = new PixelPainter(f);
  const ang = Math.atan2(pr.y1 - pr.y0, pr.x1 - pr.x0);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  // lokale Koordinaten in Flugrichtung drehen (x nach vorn, y quer)
  const X = (lx: number, ly: number): number => lx * ca - ly * sa;
  const Y = (lx: number, ly: number): number => lx * sa + ly * ca;
  const pt = (lx: number, ly: number): [number, number] => [X(lx, ly), Y(lx, ly)];
  const lineL = (x0: number, y0: number, x1: number, y1: number, c: number, a: number): void => {
    const [ax, ay] = pt(x0, y0);
    const [bx, by] = pt(x1, y1);
    p.line(ax, ay, bx, by, c, a);
  };
  const wob = Math.sin(pr.progress * 34);

  // Schweif aus verblassenden Splittern
  for (let i = 7; i >= 1; i--) {
    const lx = -i * 3.1;
    const ly = Math.sin(pr.progress * 22 + i * 1.5) * (0.6 + i * 0.28) + wob * 0.2 * i;
    const [sx, sy] = pt(lx, ly);
    const al = (1 - i / 8.5) * 0.9;
    p.dot(sx, sy, i % 2 === 0 ? PALE : C, al);
    if (i <= 3) p.dot(sx, sy + (i === 1 ? 1 : -1), VIOLET, al * 0.7);
    if (i === 2 || i === 5) p.sparkle(sx, sy, 1.8, C, WHITE, al * 0.9);
  }
  const [gx0, gy0] = pt(-21, 0);
  const [gx1, gy1] = pt(4, 0);
  p.glowLine(gx0, gy0, gx1, gy1, 7, C, 0.36);
  p.glow(gx1, gy1, 9, PALE, 0.34);

  // Kristallkörper (Raute): lange Spitze vorn, Facetten oben/unten
  const nose = pt(9, 0);
  const top = pt(1, -3);
  const tail = pt(-7, 0);
  const bot = pt(1, 3);
  const mid = pt(1, 0);
  // Flächen dithern
  const fillTri = (a: [number, number], b: [number, number], c: [number, number], col: number, alpha: number): void => {
    const minX = Math.floor(Math.min(a[0], b[0], c[0])) - 1;
    const maxX = Math.ceil(Math.max(a[0], b[0], c[0])) + 1;
    const minY = Math.floor(Math.min(a[1], b[1], c[1])) - 1;
    const maxY = Math.ceil(Math.max(a[1], b[1], c[1])) + 1;
    const sign = (px: number, py: number, q: [number, number], w: [number, number]): number => (px - w[0]) * (q[1] - w[1]) - (q[0] - w[0]) * (py - w[1]);
    p.shade(minX, minY, maxX, maxY, (x, y, o) => {
      const d1 = sign(x, y, a, b);
      const d2 = sign(x, y, b, c);
      const d3 = sign(x, y, c, a);
      const neg = d1 < 0 || d2 < 0 || d3 < 0;
      const pos = d1 > 0 || d2 > 0 || d3 > 0;
      if (neg && pos) return;
      o.c = col;
      o.a = alpha;
    });
  };
  fillTri(top, nose, mid, C, 0.85);
  fillTri(nose, bot, mid, VIOLET, 0.85);
  fillTri(tail, top, mid, DIM, 0.9);
  fillTri(tail, mid, bot, PRISM[2], 0.9);

  // Kanten und Lichtspine
  lineL(9, 0, 1, -3, PALE, 0.95);
  lineL(9, 0, 1, 3, C, 0.95);
  lineL(1, -3, -7, 0, C, 0.9);
  lineL(1, 3, -7, 0, VIOLET, 0.9);
  lineL(9, 0, -7, 0, WHITE, 0.95);
  lineL(9, 0, 1, 0, WHITE, 1);
  const [nx, ny] = pt(9, 0);
  p.sparkle(nx, ny, 2.6 + wob * 0.6, PALE, WHITE, 0.95);

  blitPixelFrame(ctx, f, pr.x, pr.y, PX);
}

// ════════════════════════════════════════════════════════════════════════════
// EINSTIEGSPUNKTE FÜR DEN RENDERER
// ════════════════════════════════════════════════════════════════════════════

export const MAGE_T3_ULT_ID = 'ult_mage_3';

const FORM_ABILITY: Partial<Record<VfxForm, string>> = {
  prismcage: 'm3_prismcage',
  conjunction: 'm3_conjunction',
  cometlance: 'm3_cometlance',
};
/** Wirkdauer der Wirken-Effekte bei Standard-Vorlauf (220 ms). */
const FORM_CAST_MS: Partial<Record<VfxForm, number>> = { prismcage: 580, conjunction: 660, cometlance: 230 };
const FORM_IMPACT_MS: Partial<Record<VfxForm, number>> = { prismcage: 980, conjunction: 920, cometlance: 840 };

/**
 * Zeichnet die neuen Formen auch außerhalb der Arena-Haken (Vorschau oder
 * generische Rezeptnutzung). Die Arena ruft die Effekte mit echten Zeiten und
 * Vorlauf auf; hier wird der Rezeptfortschritt p auf die Effektzeit abgebildet.
 */
export function drawMageT3Form(
  ctx: CanvasRenderingContext2D,
  form: VfxForm,
  x: number,
  y: number,
  p: number,
  mode: 'cast' | 'impact',
  angle: number,
  reach: number,
): void {
  if (p < 0 || p > 1) return;
  const toX = x + Math.cos(angle) * reach;
  const toY = y + Math.sin(angle) * reach;
  if (form === 'eventhorizon') {
    const ult: ArenaFx = { id: 'form', kind: mode === 'cast' ? 'cast' : 'impact', x, y, toX, toY, abilityId: MAGE_T3_ULT_ID, age: 0 };
    if (mode === 'cast') drawMageT3UltStage(ctx, ult, p);
    else drawEventHorizonImpact(ctx, { ...ult, age: p * 720 });
    return;
  }
  // Die drei Zauber teilen sich die Arena-Haken, damit es nur eine Zuordnung
  // Form → Fähigkeit gibt. p läuft über die jeweilige Wirkdauer.
  const abilityId = FORM_ABILITY[form];
  if (!abilityId) return;
  const duration = mode === 'cast' ? FORM_CAST_MS[form] : FORM_IMPACT_MS[form];
  if (!duration) return;
  const fx: ArenaFx = { id: 'form', kind: mode === 'cast' ? 'cast' : 'impact', x, y, toX, toY, abilityId, age: p * duration };
  if (mode === 'cast') drawMageT3Cast(ctx, fx);
  else drawMageT3Impact(ctx, fx);
}

/** Zeichnet das Wirken der neuen Magier-T3-Zauber; true, wenn übernommen. */
export function drawMageT3Cast(ctx: CanvasRenderingContext2D, fx: ArenaFx): boolean {
  switch (fx.abilityId) {
    case 'm3_prismcage':
      drawPrismCageCast(ctx, fx);
      return true;
    case 'm3_conjunction':
      drawConjunctionCast(ctx, fx);
      return true;
    case 'm3_cometlance':
      drawCometLanceCast(ctx, fx);
      return true;
    default:
      return false;
  }
}

/** Zeichnet die Einschläge der neuen Magier-T3-Zauber und des Ultimats; true, wenn übernommen. */
export function drawMageT3Impact(ctx: CanvasRenderingContext2D, fx: ArenaFx): boolean {
  switch (fx.abilityId) {
    case 'm3_prismcage':
      drawPrismCageImpact(ctx, fx);
      return true;
    case 'm3_conjunction':
      drawConjunctionImpact(ctx, fx);
      return true;
    case 'm3_cometlance':
      drawCometLanceImpact(ctx, fx);
      return true;
    case MAGE_T3_ULT_ID:
      drawEventHorizonImpact(ctx, fx);
      return true;
    default:
      return false;
  }
}
