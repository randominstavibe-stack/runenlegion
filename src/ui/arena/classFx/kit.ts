/**
 * Bausteine für die Pixel-Frame-Animationen der T3- und T4-Fähigkeiten aller
 * Klassen. Dieselbe Bildsprache wie `mageT3Fx.ts`: 2-px-Blöcke, Palettenrampe,
 * Glow im Lichtpuffer, geordnete Dither-Flächen, rein zeitbasierte Partikel.
 *
 * Die Bausteine sind zustandslos und deterministisch (feste Seeds). Die
 * Rezepte je Klasse liegen in den Nachbardateien; `index.ts` bündelt sie und
 * stellt die Haken für Renderer, Bühnen und Formen bereit.
 */
import type { ArenaFx } from '../timeline';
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
} from '../pixelfx';

export const PX = 2;

export interface Pal {
  /** 8-stufige Rampe: tief → Grundfarbe → Akzent → Weiß. */
  ramp: readonly number[];
  deep: number;
  dim: number;
  base: number;
  mid: number;
  light: number;
  pale: number;
  glow: number;
  white: number;
  accent: number;
  accentPale: number;
}

function mixHex(a: string, b: string, t: number): string {
  const c = mix(hex(a), hex(b), t);
  const r = c & 255;
  const g = (c >>> 8) & 255;
  const bl = (c >>> 16) & 255;
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

/** Farbrampe aus Fähigkeitsfarbe und Akzent. */
export function makePal(color = '#c79bff', accent = '#ffffff'): Pal {
  const c = color || '#c79bff';
  const a = accent || '#ffffff';
  const ramp = fitRamp(
    ['#07050f', mixHex('#07050f', c, 0.34), c, mixHex(c, a, 0.42), a, mixHex(a, '#ffffff', 0.52), '#ffffff'],
    8,
  );
  return {
    ramp,
    deep: ramp[0],
    dim: ramp[1],
    base: ramp[2],
    mid: ramp[3],
    light: ramp[4],
    pale: ramp[5],
    glow: ramp[6],
    white: hex('#ffffff'),
    accent: hex(a),
    accentPale: mix(hex(a), hex('#ffffff'), 0.6),
  };
}

/** Zeichnet in einen lokalen Pixelpuffer und blendet ihn am Arena-Anker ein. */
export function withFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ox: number,
  oy: number,
  ax: number,
  ay: number,
  draw: (p: PixelPainter) => void,
): void {
  const f = frameFor(w, h, ox, oy);
  const p = new PixelPainter(f);
  draw(p);
  blitPixelFrame(ctx, f, ax, ay, PX);
}

/**
 * Fortschritt eines Zeitfensters: 0 vor `from`, 1 nach `from + dur`.
 * Anders als `seg(t, from, to)` nimmt es eine Dauer statt einer Endzeit.
 */
export const span = (t: number, from: number, dur: number): number =>
  dur <= 0 ? (t >= from ? 1 : 0) : clamp01((t - from) / dur);

/**
 * Wie `withFrame`, für Bühnen. Die Deckkraft kommt vom Bühnenbudget in
 * `drawClassUltStage` (1 bei einer einzelnen Bühne, gedimmt bei Überlappung)
 * und bleibt hier unverändert – auch bei reduzierter Bewegung.
 */
export function withOpaqueFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ox: number,
  oy: number,
  ax: number,
  ay: number,
  draw: (p: PixelPainter) => void,
): void {
  ctx.save();
  withFrame(ctx, w, h, ox, oy, ax, ay, draw);
  ctx.restore();
}

/** Lokale Frame-Koordinate zu einer Arena-Distanz (2-px-Blöcke). */
export const lx2 = (dx: number): number => Math.floor(dx / 2);

// ── Bodenringe & Sigille ────────────────────────────────────────────────────

/** Perspektivischer Ellipsenring (Bodenringe, Schockwellen). */
export function ellipseRing(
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
  const pad = thick / 2 + 1.5;
  const halfW = Math.hypot(rx * cr, ry * sr) + pad;
  const halfH = Math.hypot(rx * sr, ry * cr) + pad;
  const full = from === 0 && to === TAU;
  const span = to - from;
  const frame = p.f;
  const ox = frame.ox;
  const oy = frame.oy;
  const fw = frame.w;
  const fh = frame.h;
  const ix0 = Math.max(Math.ceil(cx - halfW - 0.5), -ox);
  const ix1 = Math.min(Math.floor(cx + halfW - 0.5), fw - 1 - ox);
  const iy0 = Math.max(Math.ceil(cy - halfH - 0.5), -oy);
  const iy1 = Math.min(Math.floor(cy + halfH - 0.5), fh - 1 - oy);
  if (ix0 > ix1 || iy0 > iy1) return;
  const drawCell = (ix: number, iy: number): void => {
    const x = ix + 0.5;
    const y = iy + 0.5;
    const dx = x - cx;
    const dy = y - cy;
    const lx = dx * cr + dy * sr;
    const ly = -dx * sr + dy * cr;
    const e2 = (lx / rx) ** 2 + (ly / ry) ** 2;
    if (e2 > 1.6) return;
    const dlt = e2 - 1;
    const gx = lx / (rx * rx);
    const gy = ly / (ry * ry);
    // Schneller Ausschluss weit außerhalb des Ringbands ohne sqrt/hypot; mit
    // kleiner Sicherheitsmarge, damit Grenzzellen exakt wie vorher entschieden.
    if (dlt * dlt > thick * thick * (gx * gx + gy * gy) * 1.000001 + 1e-9) return;
    const grad = 2 * Math.sqrt(gx * gx + gy * gy);
    const dist = grad > 1e-4 ? Math.abs(dlt) / grad : 99;
    if (dist > thick / 2) return;
    if (!full) {
      let ang = Math.atan2(ly / ry, lx / rx) - from;
      ang -= Math.floor(ang / TAU) * TAU;
      if (ang > span) return;
    }
    p.cell(ix, iy, color, alpha * (1 - 0.45 * (dist / (thick / 2 || 1))));
  };
  const area = (ix1 - ix0 + 1) * (iy1 - iy0 + 1);
  if (area <= 600) {
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) drawCell(ix, iy);
    }
    return;
  }
  // Dünne Ringe füllen nur einen kleinen Teil ihres Rechtecks. Für jede Zeile
  // werden die x-Bereiche der äußeren Ellipse (und optional der inneren) über
  // die quadratische Gleichung in lokalen Koordinaten bestimmt; außerhalb der
  // sicheren Spannen wird keine Zelle geprüft. Die Pixelentscheidung bleibt
  // exakt die bisherige Formel in drawCell.
  const invRx2 = 1 / (rx * rx);
  const invRy2 = 1 / (ry * ry);
  const A = cr * cr * invRx2 + sr * sr * invRy2;
  const B2 = 2 * cr * sr * (invRx2 - invRy2);
  const maxInv = Math.max(invRx2, invRy2);
  const delta = (thick / 2) * (2 * Math.sqrt(1.6 * maxInv) * 1.15) + 1e-6;
  const outerT = Math.min(1.6, 1 + delta);
  const innerT = 1 - delta;
  const twiceA = 2 * A;
  for (let iy = iy0; iy <= iy1; iy++) {
    const dy = iy + 0.5 - cy;
    const B = B2 * dy;
    const C = dy * dy * (sr * sr * invRx2 + cr * cr * invRy2);
    const disc = B * B - 4 * A * (C - outerT);
    if (disc < 0) continue;
    const root = Math.sqrt(disc);
    let lo = Math.floor(cx + (-B - root) / twiceA - 0.5) - 1;
    let hi = Math.ceil(cx + (-B + root) / twiceA - 0.5) + 1;
    if (lo < ix0) lo = ix0;
    if (hi > ix1) hi = ix1;
    if (lo > hi) continue;
    let cutLo = 1;
    let cutHi = 0;
    if (innerT > 0) {
      const discIn = B * B - 4 * A * (C - innerT);
      if (discIn > 0) {
        const rootIn = Math.sqrt(discIn);
        cutLo = Math.ceil(cx + (-B - rootIn) / twiceA - 0.5) + 1;
        cutHi = Math.floor(cx + (-B + rootIn) / twiceA - 0.5) - 1;
      }
    }
    if (cutLo <= cutHi) {
      const leftEnd = Math.min(hi, cutLo - 1);
      for (let ix = lo; ix <= leftEnd; ix++) drawCell(ix, iy);
      const rightStart = Math.max(lo, cutHi + 1);
      for (let ix = rightStart; ix <= hi; ix++) drawCell(ix, iy);
    } else {
      for (let ix = lo; ix <= hi; ix++) drawCell(ix, iy);
    }
  }
}

export type Glyph = 'rune' | 'sun' | 'leaf' | 'bone' | 'blood' | 'moon' | 'star' | 'shield' | 'skull' | 'void';

/** Leuchtender, rotierender Runenkreis auf dem Boden. */
export function ringRunes(
  p: PixelPainter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: Pal,
  k: number,
  rot: number,
  runes = 8,
  thick = 2,
): void {
  if (k <= 0.01 || rx < 2) return;
  ellipseRing(p, cx, cy, rx, ry, thick, pal.mid, 0.8 * k);
  ellipseRing(p, cx, cy, rx * 0.7, ry * 0.7, Math.max(1, thick * 0.6), pal.light, 0.55 * k, rot * 0.6);
  for (let i = 0; i < runes; i++) {
    const a = rot + (i * TAU) / runes;
    const tw = 0.75 + 0.25 * Math.sin(rot * 9 + i * 1.3);
    p.dot(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, i % 2 ? pal.pale : pal.light, k * tw);
    if (i % 3 === 0) p.sparkle(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 1.8, pal.light, pal.white, 0.6 * k * tw);
  }
  p.glow(cx, cy, rx * 1.3, pal.mid, 0.22 * k);
}

/** Flächiges Glyphenzeichen im Sigillkreis (Bodenebene). */
export function drawSigil(
  p: PixelPainter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: Pal,
  k: number,
  rot: number,
  glyph: Glyph = 'rune',
): void {
  if (k <= 0.01 || rx < 3) return;
  ringRunes(p, cx, cy, rx, ry, pal, k, rot, 8, 2);
  const gx = (u: number): number => cx + u * rx * 0.56;
  const gy = (v: number): number => cy + v * ry * 0.56;
  const c = pal.pale;
  const a = 0.85 * k;
  const poly = (pts: [number, number][], closed = true): void => {
    for (let i = 0; i < pts.length; i++) {
      const j = closed ? (i + 1) % pts.length : i + 1;
      if (j >= pts.length) break;
      p.line(gx(pts[i][0]), gy(pts[i][1]), gx(pts[j][0]), gy(pts[j][1]), () => c, a);
    }
  };
  const arc = (r: number, a0: number, a1: number): void => {
    const steps = 12;
    let px = 0;
    let py = 0;
    for (let i = 0; i <= steps; i++) {
      const ang = lerp(a0, a1, i / steps);
      const x = cx + Math.cos(ang) * rx * r;
      const y = cy + Math.sin(ang) * ry * r;
      if (i > 0) p.line(px, py, x, y, () => c, a);
      px = x;
      py = y;
    }
  };
  switch (glyph) {
    case 'rune': {
      poly([[0, -1], [1, 0], [0, 1], [-1, 0]]);
      p.line(gx(-0.55), gy(0), gx(0.55), gy(0), () => pal.accent, a * 0.85);
      p.line(gx(0), gy(-0.8), gx(0), gy(0.8), () => pal.accent, a * 0.85);
      break;
    }
    case 'sun': {
      arc(0.34, 0, TAU);
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * TAU + rot * 0.4;
        p.line(
          gx(Math.cos(ang) * 0.52),
          gy(Math.sin(ang) * 0.52),
          gx(Math.cos(ang) * 0.95),
          gy(Math.sin(ang) * 0.95),
          () => (i % 2 ? pal.pale : pal.accentPale),
          a,
        );
      }
      p.dot(gx(0), gy(0), pal.white, k);
      break;
    }
    case 'star': {
      const pts: [number, number][] = [];
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (i * TAU * 2) / 5 + rot * 0.3;
        pts.push([Math.cos(ang) * 0.95, Math.sin(ang) * 0.95]);
      }
      poly(pts);
      break;
    }
    case 'leaf': {
      poly([[0, -1], [0.55, -0.3], [0.4, 0.45], [0, 1], [-0.4, 0.45], [-0.55, -0.3]]);
      p.line(gx(0), gy(-0.85), gx(0), gy(0.85), () => pal.accent, a * 0.8);
      p.line(gx(-0.35), gy(-0.2), gx(0.35), gy(-0.2), () => c, a * 0.65);
      p.line(gx(-0.3), gy(0.25), gx(0.3), gy(0.25), () => c, a * 0.65);
      break;
    }
    case 'blood': {
      arc(0.45, 0, TAU);
      p.dot(gx(0), gy(-0.15), pal.white, k);
      p.dot(gx(-0.3), gy(0.3), pal.pale, k * 0.9);
      p.dot(gx(0.32), gy(0.25), pal.pale, k * 0.9);
      poly([[0, -0.75], [0.25, -0.2], [0, 0.05], [-0.25, -0.2]]);
      break;
    }
    case 'moon': {
      arc(0.85, 0.6, TAU - 0.6);
      arc(0.68, 1.15, TAU - 1.15);
      p.dot(gx(0), gy(0), pal.white, k);
      break;
    }
    case 'bone': {
      p.line(gx(-0.7), gy(-0.7), gx(0.7), gy(0.7), () => c, a);
      p.line(gx(-0.7), gy(0.7), gx(0.7), gy(-0.7), () => c, a);
      for (const [u, v] of [[-0.78, -0.78], [0.78, 0.78], [-0.78, 0.78], [0.78, -0.78]] as const) {
        p.dot(gx(u), gy(v), pal.pale, k);
      }
      break;
    }
    case 'shield': {
      poly([[0, -0.95], [0.7, -0.55], [0.62, 0.35], [0, 0.95], [-0.62, 0.35], [-0.7, -0.55]]);
      p.line(gx(0), gy(-0.7), gx(0), gy(0.7), () => pal.accentPale, a * 0.85);
      break;
    }
    case 'skull': {
      arc(0.62, 0, TAU);
      p.dot(gx(-0.25), gy(-0.1), pal.white, k);
      p.dot(gx(0.25), gy(-0.1), pal.white, k);
      p.line(gx(-0.2), gy(0.42), gx(0.2), gy(0.42), () => c, a);
      p.line(gx(0), gy(0.12), gx(0), gy(0.42), () => c, a * 0.8);
      break;
    }
    case 'void': {
      p.ellipse(cx, cy, rx * 0.46, ry * 0.46, (d) => (d < 0.55 ? pal.deep : pal.base), () => k * 0.9);
      arc(0.62, 0, TAU);
      p.dot(gx(0), gy(0), pal.white, k);
      break;
    }
  }
}

// ── Strahlen, Blitze, Partikel ──────────────────────────────────────────────

/** Leuchtstrahl mit weißem Kern und Glow. */
export function beamGlow(
  p: PixelPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  w: number,
  pal: Pal,
  k: number,
  soft = false,
): void {
  if (k <= 0.01 || w <= 0) return;
  if (!soft) {
    p.beam(
      x0,
      y0,
      x1,
      y1,
      w,
      (_u, v) => (v < 0.32 ? pal.white : v < 0.6 ? pal.pale : pal.mid),
      (_u, v) => k * (1 - v * v),
    );
    p.beam(x0, y0, x1, y1, Math.max(1.2, w * 0.32), () => pal.white, (_u, v) => k * 0.92 * (1 - v * v));
  }
  p.glowLine(x0, y0, x1, y1, Math.max(4, w * 1.5), pal.mid, 0.42 * k);
}

/** Aufblitzen mit Strahlenkreuz und Glow. */
export function flashAt(p: PixelPainter, x: number, y: number, len: number, pal: Pal, k: number): void {
  if (k <= 0.01) return;
  p.flare(x, y, len, k, pal.white, pal.pale);
  p.sparkle(x, y, len * 0.55, pal.pale, pal.white, k * 0.9);
  p.glow(x, y, len * 1.7, pal.light, 0.42 * k);
}

/** Klingenbogen (Hieb) mit Glow. */
export function slashSweep(
  p: PixelPainter,
  cx: number,
  cy: number,
  r: number,
  mid: number,
  sweep: number,
  thick: number,
  pal: Pal,
  k: number,
  flat = 0.75,
): void {
  if (k <= 0.01 || r < 1) return;
  const a0 = mid - sweep;
  const a1 = mid + sweep;
  // Bogen auf gestauchter Kreisbahn über Schadering
  p.arc(
    cx,
    cy,
    r,
    (u) => thick * Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(Math.PI * u)),
    a0,
    a1,
    (u, v) => (v > 0.55 ? pal.white : u > 0.35 && u < 0.65 ? pal.pale : pal.mid),
    (u, v) => k * Math.sin(Math.PI * u) * (1 - 0.3 * v),
  );
  p.arc(
    cx,
    cy + (1 - flat) * r * 0.4,
    r * 0.92,
    (u) => thick * 0.36 * Math.sin(Math.PI * u),
    a0 + 0.12,
    a1 - 0.12,
    () => pal.light,
    (u) => k * 0.55 * Math.sin(Math.PI * u),
  );
  p.glow(cx + Math.cos(mid) * r * 0.8, cy + Math.sin(mid) * r * flat * 0.8, r * 0.7, pal.mid, 0.3 * k);
}

interface SparkOpts {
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
}

/** Auseinanderstiebende Funken mit Luftwiderstand. */
export function burstSparks(p: PixelPainter, ox: number, oy: number, age: number, o: SparkOpts): void {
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
    p.line(x0, y0, x1, y1, (u) => (u > 0.55 ? col : mix(col, 0xff000000, 0.25)), al * 0.95);
    if (q < 0.45) p.dot(x1, y1, col, al);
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
  floor?: number;
  len?: [number, number];
}

/** Taumelnde Splitter, Federn oder Blätter, die am Boden abprallen. */
export function burstShards(p: PixelPainter, ox: number, oy: number, age: number, o: ShardOpts): void {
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
    p.line(x - dx, y - dy, x + dx, y + dy, (u) => (u > 0.5 ? col : pal2(col)), al);
    p.dot(x + dx, y + dy, col, al * 0.9);
    if (i % 4 === 0) p.sparkle(x, y, half + 1.2, col, col, 0.5 * al);
  }
}

/** Etwas hellere Variante einer Farbe (für Splitterkanten). */
function pal2(c: number): number {
  return mix(c, 0xffffffff, 0.45);
}

/** Emporsteigende Glut oder Seelenlichter. */
export function risingMotes(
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
    if (o.sparkleEvery && i % o.sparkleEvery === 0) {
      p.sparkle(x, y, 2.2 * (1 - q) + 0.4, col, col, 0.75 * (1 - q));
    }
  }
}

// ── Requisiten ──────────────────────────────────────────────────────────────

export type WeaponKind = 'sword' | 'greatsword' | 'dagger' | 'axe' | 'scythe' | 'hammer' | 'spear';

/** Klinge/Waffe entlang einer Richtung; (x, y) ist die Hand am Griff. */
export function drawWeapon(
  p: PixelPainter,
  x: number,
  y: number,
  len: number,
  ang: number,
  pal: Pal,
  k: number,
  kind: WeaponKind = 'sword',
): void {
  if (k <= 0.01 || len < 2) return;
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  const nx = -dy;
  const ny = dx;
  const w =
    kind === 'greatsword' ? len * 0.17 : kind === 'dagger' ? len * 0.14 : kind === 'hammer' || kind === 'axe' ? len * 0.12 : len * 0.13;
  const grip = len * (kind === 'dagger' ? 0.2 : 0.14);
  const bx = x + dx * grip;
  const by = y + dy * grip;
  const bladeLen = kind === 'hammer' || kind === 'axe' ? len * 0.7 : len - grip;
  const tx = bx + dx * bladeLen;
  const ty = by + dy * bladeLen;

  if (kind === 'hammer') {
    beamGlow(p, bx, by, tx, ty, Math.max(2, w * 1.3), pal, k, true);
    p.beam(bx, by, tx, ty, Math.max(1.4, w * 0.7), () => pal.pale, () => k * 0.95);
    const hr = Math.max(3.4, w * 2.1);
    p.circle(tx, ty, hr, (d) => (d < 0.35 ? pal.white : d < 0.68 ? pal.pale : pal.mid), (d) => (d < 0.8 ? k : 0.75 * k));
    p.beam(tx - nx * hr * 0.8, ty - ny * hr * 0.8, tx - dx * 1.4, ty - dy * 1.4, 2, () => pal.accent, () => k * 0.9);
    p.glow(tx, ty, hr * 2.2, pal.light, 0.4 * k);
  } else if (kind === 'axe') {
    beamGlow(p, bx, by, tx, ty, Math.max(2, w), pal, k, true);
    p.beam(bx, by, tx, ty, Math.max(1.4, w * 0.55), () => pal.pale, () => k * 0.95);
    p.arc(tx, ty, Math.max(4, w * 2.6), Math.max(2.4, w * 1.25), ang - Math.PI * 0.72, ang + Math.PI * 0.72, (_u, v) => (v > 0.5 ? pal.white : pal.light), (_u, v) => k * (1 - 0.25 * v));
    p.glow(tx, ty, w * 3.2, pal.light, 0.38 * k);
  } else if (kind === 'scythe') {
    beamGlow(p, bx, by, tx, ty, Math.max(2, w), pal, k, true);
    p.beam(bx, by, tx, ty, Math.max(1.4, w * 0.55), () => pal.pale, () => k * 0.95);
    p.arc(tx, ty, Math.max(5, w * 3), Math.max(2.6, w * 1.5), ang - Math.PI * 0.55, ang + Math.PI * 0.62, (_u, v) => (v > 0.5 ? pal.white : pal.pale), (_u, v) => k * (1 - 0.2 * v));
    p.glow(tx, ty, w * 3.4, pal.light, 0.4 * k);
  } else {
    p.beam(bx, by, tx, ty, Math.max(2, w), (_u, v) => (v < 0.38 ? pal.pale : pal.mid), (_u, v) => k * (v < 0.8 ? 0.95 : 0.7));
    p.beam(bx, by, tx, ty, Math.max(1.1, w * 0.34), () => pal.white, (_u, v) => k * 0.95 * (1 - v * v * 0.6));
    p.glowLine(bx, by, tx, ty, Math.max(4.5, w * 1.7), pal.mid, 0.42 * k);
    p.dot(tx, ty, pal.white, k);
  }
  // Parierstange und Griff
  const guard = Math.max(1.8, w * 1.05);
  p.beam(bx - nx * guard, by - ny * guard, bx + nx * guard, by + ny * guard, Math.max(1.4, w * 0.42), () => pal.accent, () => k * 0.95);
  p.line(x - dx * 0.5, y - dy * 0.5, x + dx * grip, y + dy * grip, () => pal.dim, () => k * 0.95);
  p.dot(x, y, pal.accentPale, k);
}

/** Krone mit fünf Zacken und weißen Spitzen. */
export function drawCrown(
  p: PixelPainter,
  cx: number,
  cy: number,
  w: number,
  pal: Pal,
  k: number,
  opts: { dark?: boolean; glow?: boolean } = {},
): void {
  if (k <= 0.01 || w <= 2) return;
  const body = opts.dark ? pal.base : pal.mid;
  const edge = opts.dark ? pal.mid : pal.light;
  const tip = opts.dark ? pal.pale : pal.white;
  const h = w * 0.6;
  p.beam(cx - w * 0.5, cy, cx + w * 0.5, cy, Math.max(2, w * 0.12), (u) => (u < 0.15 || u > 0.85 ? edge : body), () => k * 0.95);
  for (let i = 0; i < 5; i++) {
    const px = cx - w * 0.42 + (i * w * 0.84) / 4;
    const ph = h * (i === 0 || i === 4 ? 0.64 : 1);
    p.beam(px, cy, px, cy - ph, Math.max(1.6, w * 0.075), (u) => (u > 0.72 ? tip : body), (_u, v) => k * (1 - 0.32 * v));
    p.dot(px, cy - ph, tip, k);
    p.dot(px, cy - ph * 0.45, opts.dark ? pal.accent : pal.accentPale, k * 0.9);
  }
  p.beam(cx - w * 0.46, cy - 1.2, cx + w * 0.46, cy - 1.2, Math.max(1, w * 0.045), () => edge, () => k * 0.8);
  p.dot(cx, cy - h * 0.3, tip, k);
  if (opts.glow !== false) p.glow(cx, cy - h * 0.36, w * 0.9, opts.dark ? pal.mid : pal.light, 0.32 * k);
}

/** Schwingenpaar aus Lichtfedern; `open` 0..1 spreizt sie. */
export function drawWings(
  p: PixelPainter,
  cx: number,
  cy: number,
  span: number,
  pal: Pal,
  k: number,
  open: number,
  pairs = 4,
  tilt = 0.5,
): void {
  if (k <= 0.01 || span < 4 || open <= 0.01) return;
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < pairs; i++) {
      const q = i / Math.max(1, pairs - 1);
      const theta = (0.22 + 0.95 * q) * tilt * 2; // Winkel von oben nach außen
      const len = span * (0.58 + 0.42 * (1 - q * 0.55)) * open;
      const rx = cx + side * (3 + q * 9 * open);
      const ry = cy + q * 9;
      const tx = rx + side * Math.sin(theta) * len;
      const ty = ry - Math.cos(theta) * len;
      p.beam(rx, ry, tx, ty, Math.max(1.8, span * 0.055), (u) => (u > 0.8 ? pal.white : u > 0.4 ? pal.pale : pal.mid), (u, v) => k * (0.9 - 0.3 * u) * (1 - 0.3 * v));
      p.beam(rx, ry, tx, ty, Math.max(1.1, span * 0.022), () => pal.white, (u) => k * 0.85 * (1 - u * 0.6));
      // Federfransen
      for (let s = 1; s <= 3; s++) {
        const u = 0.3 + s * 0.17;
        const fx = lerp(rx, tx, u);
        const fy = lerp(ry, ty, u);
        p.line(fx, fy, fx + side * 3.2, fy + 3.4 + q * 1.5, () => pal.pale, () => k * 0.55 * (1 - u * 0.5));
      }
      p.dot(tx, ty, pal.white, k);
    }
    p.glow(cx + side * span * 0.35 * open, cy - span * 0.45, span * 0.55, pal.light, 0.3 * k * open);
  }
}

/** Halo: leuchtender Ring über einer Figur. */
export function drawHalo(
  p: PixelPainter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: Pal,
  k: number,
  rot = 0,
  runes = 6,
): void {
  if (k <= 0.01 || rx < 2) return;
  ellipseRing(p, cx, cy, rx, ry, Math.max(1.6, rx * 0.12), pal.pale, 0.92 * k);
  ellipseRing(p, cx, cy, rx * 0.72, ry * 0.72, Math.max(1.1, rx * 0.08), pal.mid, 0.6 * k, rot * 0.5);
  for (let i = 0; i < runes; i++) {
    const a = rot + (i * TAU) / runes;
    p.sparkle(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.max(1.4, rx * 0.14), pal.light, pal.white, 0.8 * k);
  }
  p.glow(cx, cy, rx * 1.4, pal.mid, 0.3 * k);
}

/** Halbkuppel mit Rippen und geditherter Haut. */
export function drawDome(
  p: PixelPainter,
  cx: number,
  baseY: number,
  r: number,
  pal: Pal,
  k: number,
  open = 1,
  opts: { ribs?: number; fill?: boolean } = {},
): void {
  if (k <= 0.01 || r < 2 || open <= 0.01) return;
  const rx = r * open;
  const ry = Math.max(2, rx * 0.86);
  const ribs = opts.ribs ?? 5;
  p.shade(cx - rx - 1, baseY - ry - 1, cx + rx + 1, baseY + 1, (x, y, o) => {
    const dx = (x - cx) / rx;
    const dy = (y - baseY) / ry;
    if (y > baseY + 0.5) return;
    const d2 = dx * dx + dy * dy;
    if (d2 > 1) return;
    const d = Math.sqrt(d2);
    if (d > 0.93) {
      o.c = pal.pale;
      o.a = k * (0.95 - (d - 0.93) * 4);
      return;
    }
    if (opts.fill === false) return;
    // Rautenmuster wie Glasfenster
    const cell = Math.abs(((dx * ribs + dy * ribs) % 1) - 0.5) < 0.09 || Math.abs(((dx * ribs - dy * ribs) % 1) - 0.5) < 0.09;
    o.c = cell ? pal.light : pal.mid;
    o.a = k * (cell ? 0.42 : 0.1 + 0.14 * d);
  });
  for (let m = -(ribs >> 1); m <= ribs >> 1; m++) {
    if (m === 0) continue;
    const q = m / ((ribs >> 1) + 0.5);
    const steps = 8;
    let px = 0;
    let py = 0;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = cx + rx * q * (0.3 + 0.7 * u) * Math.sin(u * Math.PI * 0.5 + 0.35);
      const y = baseY - ry * Math.cos(u * Math.PI * 0.5) * Math.sqrt(Math.max(0.1, 1 - q * q * 0.55));
      if (i > 0) p.line(px, py, x, y, () => pal.light, () => k * 0.48);
      px = x;
      py = y;
    }
  }
  ellipseRing(p, cx, baseY, rx, Math.max(2, rx * 0.22), 2.2, pal.pale, 0.85 * k);
  p.glow(cx, baseY - ry * 0.45, rx * 1.05, pal.mid, 0.26 * k);
}

/** Senkrechte Lichtsäule. */
export function drawPillar(
  p: PixelPainter,
  x: number,
  baseY: number,
  h: number,
  w: number,
  pal: Pal,
  k: number,
  seed = 1,
): void {
  if (k <= 0.01 || h < 2 || w < 1) return;
  p.beam(
    x,
    baseY,
    x,
    baseY - h,
    w,
    (u) => (u > 0.72 ? pal.white : u > 0.32 ? pal.pale : pal.mid),
    (_u, v) => k * (v < 0.42 ? 1 : 0.62 * (1 - (v - 0.42) * 1.4)),
  );
  p.beam(x, baseY, x, baseY - h, Math.max(1.2, w * 0.3), () => pal.white, (_u, v) => k * 0.9 * (1 - v * v));
  p.glowLine(x, baseY, x, baseY - h, Math.max(5, w * 1.5), pal.mid, 0.4 * k);
  const r = rng(seed * 97 + 13);
  for (let i = 0; i < 5; i++) {
    const yy = baseY - r.range(0.1, 1) * h;
    const off = r.range(-w * 0.7, w * 0.7);
    p.dot(x + off, yy, i % 2 ? pal.pale : pal.white, 0.7 * k);
  }
  ellipseRing(p, x, baseY, w * 1.5, Math.max(1.6, w * 0.5), 1.8, pal.light, 0.75 * k);
}

/** Sternförmiger Bodenbruch mit glühenden Rändern. */
export function drawFissure(
  p: PixelPainter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  growth: number,
  pal: Pal,
  k: number,
  seed: number,
  rays = 7,
): void {
  if (growth <= 0.01 || k <= 0.01) return;
  const r = rng(seed);
  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * TAU + r.range(-0.28, 0.28);
    const len = r.range(0.55, 1) * growth;
    const segs = 5;
    let px = cx;
    let py = cy;
    let wob = r.range(-0.22, 0.22);
    for (let s = 1; s <= segs; s++) {
      const t = s / segs;
      const dist = t * len;
      const nx = cx + Math.cos(ang) * rx * dist + Math.cos(ang + Math.PI / 2) * rx * 0.16 * wob * dist;
      const ny = cy + Math.sin(ang) * ry * dist * 0.95 + Math.sin(ang + Math.PI / 2) * ry * 0.5 * wob * dist;
      p.line(px, py + 1, nx, ny + 1, () => pal.pale, () => k * (0.82 - 0.42 * t));
      p.line(px, py, nx, ny, () => pal.deep, () => k * 0.95);
      p.glowLine(px, py, nx, ny, 4.6, pal.light, 0.24 * k * (1 - 0.5 * t));
      px = nx;
      py = ny;
      wob = -wob * r.range(0.6, 1.1);
    }
    p.sparkle(px, py, 2.2 * (1 - 0.35 * growth) + 0.8, pal.pale, pal.white, k * 0.85);
  }
  p.ellipse(cx, cy, Math.max(2, rx * 0.24 * growth), Math.max(1.2, ry * 0.28 * growth), (d, a) => (d < 0.55 ? pal.deep : Math.sin(a * 3 + seed) > 0 ? pal.base : pal.deep), () => k * 0.95);
  p.glow(cx, cy, Math.max(9, rx * 0.42 * growth), pal.mid, 0.48 * k);
}

/** Riss entlang des Bodens von (x0, y0) nach (x1, y1). */
export function drawFissureLine(
  p: PixelPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  growth: number,
  pal: Pal,
  k: number,
  seed: number,
  width = 2.4,
): void {
  if (growth <= 0.01 || k <= 0.01) return;
  const r = rng(seed);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) return;
  const nx = -dy / dist;
  const ny = dx / dist;
  const segs = Math.max(4, Math.round(dist / 9));
  let prevX = x0;
  let prevY = y0;
  let prev2X = x0;
  let prev2Y = y0;
  let wob = 0;
  for (let s = 1; s <= segs; s++) {
    const u = s / segs;
    if (u > growth) break;
    wob = r.range(-1, 1) * width * 1.1;
    const cx = lerp(x0, x1, u) + nx * wob;
    const cy = lerp(y0, y1, u) * 1 + ny * wob * 0.55;
    p.line(prevX, prevY, cx, cy, () => pal.deep, () => k * 0.96);
    p.line(prevX - 0.6, prevY - width * 0.75, cx - 0.6, cy - width * 0.75, () => pal.pale, () => k * (0.86 - 0.42 * u));
    p.line(prev2X, prev2Y + width * 0.8, prevX, prevY + width * 0.8, () => pal.light, () => k * (0.55 - 0.25 * u));
    p.glowLine(prevX, prevY, cx, cy, width * 2.4, pal.mid, 0.3 * k * (1 - 0.4 * u));
    // Seitenrisse
    if (s % 2 === 0) {
      const sgn = r.next() > 0.5 ? 1 : -1;
      const bx = cx + nx * sgn * width * r.range(2.4, 4.4);
      const by = cy + ny * sgn * width * 1.5 + sgn * 1.6;
      p.line(cx, cy, bx, by, () => pal.light, () => k * 0.62 * (1 - 0.3 * u));
    }
    prev2X = prevX;
    prev2Y = prevY;
    prevX = cx;
    prevY = cy;
  }
  p.glowLine(x0, y0, prevX, prevY, width * 3, pal.mid, 0.24 * k);
  if (growth > 0.05) p.sparkle(prevX, prevY, 2.6, pal.pale, pal.white, k * 0.85);
}

/** Senkrechter Riss mit dunklem Inneren, glühenden Rändern und Fetzen. */
export function drawRift(
  p: PixelPainter,
  cx: number,
  cy: number,
  top: number,
  bottom: number,
  width: number,
  open: number,
  pal: Pal,
  k: number,
  seed: number,
): void {
  if (open <= 0.01 || k <= 0.01) return;
  const h = bottom - top;
  const yTop = cy + top;
  const shape = (v: number): number => Math.pow(Math.sin(Math.PI * clamp01(v)), 0.65);
  const edge = (y: number, v: number): number => {
    const w = width * open * (0.12 + 0.88 * shape(v));
    const jag = (Math.sin(y * 1.7 + seed) * 1.8 + Math.sin(y * 0.63 + seed * 2.3) * 1.4) * open;
    return w + jag;
  };
  // Der Rand hängt nur von y ab; shade läuft zeilenweise, deshalb reicht eine
  // Berechnung pro Zeile statt (mit zwei Sinus) pro Pixel.
  let edgeRowY = NaN;
  let edgeHalf = 0;
  p.shade(cx - width - 4, yTop - 1, cx + width + 4, cy + bottom + 1, (x, y, o) => {
    const v = (y - yTop) / h;
    if (v < 0 || v > 1) return;
    if (y !== edgeRowY) {
      edgeRowY = y;
      edgeHalf = edge(y, v);
    }
    const half = edgeHalf;
    const dx = x - cx;
    const ad = Math.abs(dx);
    if (ad > half + width * 0.16 * open) return;
    if (ad > half) {
      o.c = ad > half + width * 0.08 * open ? pal.pale : pal.light;
      o.a = k * 0.95;
      return;
    }
    // Inneres: fast schwarz mit violetten Schlieren
    const swirl = Math.sin(y * 0.5 + Math.abs(dx) * 0.8 + seed) * 0.5 + 0.5;
    o.c = ad < half * 0.45 ? pal.deep : swirl > 0.7 ? pal.dim : pal.deep;
    o.a = k;
  });
  // Risskanten leuchten und zucken
  for (const s of [-1, 1] as const) {
    const steps = 10;
    let px = 0;
    let py = 0;
    for (let i = 0; i <= steps; i++) {
      const v = i / steps;
      const y = yTop + v * h;
      const x = cx + s * edge(y, v);
      if (i > 0) {
        p.line(px, py, x, y, () => pal.pale, () => k * 0.9);
        p.glowLine(px, py, x, y, 5, pal.light, 0.32 * k);
      }
      px = x;
      py = y;
    }
  }
  // Seelenfetzen am Rand
  const r = rng(seed * 17 + 5);
  for (let i = 0; i < 6; i++) {
    const v = r.range(0.18, 0.85);
    const s = r.next() > 0.5 ? 1 : -1;
    const y = yTop + v * h;
    const x = cx + s * (edge(y, v) + 2.4);
    p.sparkle(x, y + Math.sin(k * 3 + i) * 1.4, 1.8, pal.light, pal.white, 0.6 * k);
  }
  p.glow(cx, cy, width * 1.6 * open + 8, pal.mid, 0.34 * k);
}

/** Kette aus Gliedern entlang einer Linie; from..to 0..1 zeigt den Fortschritt. */
export function drawChain(
  p: PixelPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  from: number,
  to: number,
  pal: Pal,
  k: number,
  sag = 0,
  thick = 1.4,
): void {
  if (k <= 0.01 || to <= from) return;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(6, Math.min(34, Math.round(dist / 4.2)));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    if (u < from || u > to) continue;
    const x = lerp(x0, x1, u);
    const y = lerp(y0, y1, u) + Math.sin(u * Math.PI) * sag;
    const tang = Math.atan2(y1 - y0 + Math.cos(u * Math.PI) * Math.PI * sag, x1 - x0);
    const ang = tang + (i % 2 ? 0.95 : -0.95);
    const len = 2.4 + thick;
    p.line(x - Math.cos(ang) * len, y - Math.sin(ang) * len, x + Math.cos(ang) * len, y + Math.sin(ang) * len, () => pal.accentPale, () => k * 0.92);
    p.dot(x + Math.cos(tang) * 2.1, y + Math.sin(tang) * 2.1, i % 2 ? pal.accent : pal.pale, k * 0.9);
  }
  p.glowLine(x0, y0, x1, y1, 4.5, pal.mid, 0.22 * k * (to - from));
}

/** Ranken, die aus dem Boden wachsen (Dornenhagel, Weltbaumwurzeln). */
export function drawRoots(
  p: PixelPainter,
  cx: number,
  baseY: number,
  spread: number,
  h: number,
  growth: number,
  pal: Pal,
  k: number,
  seed: number,
  count = 5,
): void {
  if (growth <= 0.01 || k <= 0.01) return;
  const g = ease.outCubic(clamp01(growth));
  for (let i = 0; i < count; i++) {
    const q = count === 1 ? 0.5 : i / (count - 1);
    const x0 = cx + lerp(-spread, spread, q);
    const hh = h * (0.6 + 0.4 * Math.sin(q * Math.PI + 0.4)) * g;
    const lean = (q - 0.5) * spread * 0.55 * g;
    let px = x0;
    let py = baseY;
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      const u = s / steps;
      const nx = x0 + lean * Math.pow(u, 1.6) + Math.sin(u * 5.6 + i * 1.8 + seed) * 3.4 * u;
      const ny = baseY - hh * ease.outCubic(u);
      p.line(px, py, nx, ny, () => pal.base, () => k * 0.95);
      p.line(px - 0.9, py, nx - 0.9, ny, () => pal.mid, () => k * 0.72);
      if (s % 2 === 0) {
        const sgn = (s + i) % 2 ? 1 : -1;
        p.line(nx, ny, nx + sgn * (3.6 + u * 2.4), ny - 2.2, () => pal.pale, () => k * 0.85);
      }
      px = nx;
      py = ny;
    }
    p.dot(px, py, pal.pale, k);
    if (i % 2 === 0) p.sparkle(px, py, 2.2, pal.light, pal.white, k * 0.75);
  }
  ellipseRing(p, cx, baseY, spread * 1.05, spread * 0.32 + 2, 2, pal.mid, 0.55 * k * g);
  p.glow(cx, baseY - h * 0.3 * g, spread * 0.8, pal.mid, 0.24 * k * g);
}

/** Dornenkäfig: Ranken schließen sich um ein Ziel. */
export function drawThornCage(
  p: PixelPainter,
  cx: number,
  baseY: number,
  rx: number,
  h: number,
  growth: number,
  pal: Pal,
  k: number,
  seed: number,
): void {
  if (growth <= 0.01 || k <= 0.01) return;
  const g = ease.outCubic(clamp01(growth));
  const vines = 6;
  for (let i = 0; i < vines; i++) {
    const q = i / (vines - 1);
    const x0 = cx + lerp(-rx, rx, q);
    const topX = cx + (q - 0.5) * rx * 0.4;
    const hh = h * (0.72 + 0.28 * Math.sin(q * Math.PI)) * g;
    let px = x0;
    let py = baseY;
    const N = 9;
    for (let s = 1; s <= N; s++) {
      const u = s / N;
      const x = lerp(x0, topX, Math.pow(u, 1.8)) + Math.sin(u * 6.4 + i * 1.6 + seed) * 3.4 * (1 - u * 0.35);
      const y = baseY - hh * ease.outCubic(u);
      p.line(px, py, x, y, () => pal.base, () => k * 0.95);
      p.line(px - 1, py, x - 1, y, () => pal.mid, () => k * 0.7);
      if (s % 2 === 0) {
        const sgn = (s + i) % 2 ? 1 : -1;
        p.line(x, y, x + sgn * 4, y - 2.4, () => pal.pale, () => k * 0.85);
      }
      px = x;
      py = y;
    }
    p.sparkle(topX, baseY - hh, 2.4, pal.light, pal.white, 0.8 * k * g);
  }
  if (g > 0.5) {
    const hk = seg(g, 0.5, 1);
    ellipseRing(p, cx, baseY - h * 0.84, rx * 0.66 * hk, h * 0.2 * hk, 2.4, pal.pale, 0.85 * k, 0, -Math.PI, 0);
    p.sparkle(cx, baseY - h * 0.84 - h * 0.2 * hk, 3.4 * hk, pal.pale, pal.white, k * hk);
  }
  ellipseRing(p, cx, baseY, rx * 0.96, rx * 0.3 + 1.5, 2.2, pal.mid, 0.72 * k * g);
  p.glow(cx, baseY - h * 0.5, h * 0.7, pal.light, 0.22 * k * g);
}

/** Weltbaum: Stamm, Äste, Laubkrone, Lichtschächte. */
export function drawTree(
  p: PixelPainter,
  cx: number,
  baseY: number,
  height: number,
  crownR: number,
  growth: number,
  pal: Pal,
  k: number,
  seed = 1,
): void {
  if (growth <= 0.01 || k <= 0.01) return;
  const g = ease.outCubic(clamp01(growth));
  const th = height * g;
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps;
    const t1 = (i + 1) / steps;
    const w = lerp(11, 5, t0) * (0.55 + 0.45 * g);
    const xa = cx + Math.sin(t0 * 2.2 + seed) * 3;
    const xb = cx + Math.sin(t1 * 2.2 + seed) * 3;
    p.beam(xa, baseY - t0 * th, xb, baseY - t1 * th, w, (_u, v) => (v < 0.35 ? pal.base : pal.dim), () => k * 0.96);
    if (i % 2 === 0) p.beam(xa - 2, baseY - t0 * th, xb - 2, baseY - t1 * th, 1.6, () => pal.mid, () => k * 0.55);
  }
  for (const s of [-1, 1] as const) {
    p.line(cx, baseY, cx + s * lerp(12, 24, g), baseY + 2, () => pal.dim, () => k * 0.92);
    p.line(cx, baseY, cx + s * lerp(6, 13, g), baseY + 2, () => pal.base, () => k * 0.9);
  }
  const crownY = baseY - th * 0.84;
  const cr = crownR * g;
  if (cr > 2) {
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.44;
      p.line(cx, baseY - th * 0.64, cx + Math.cos(a) * cr * 0.8, baseY - th * 0.64 + Math.sin(a) * cr * 0.7, () => pal.base, () => k * 0.85);
    }
    const r = rng(seed * 31 + 7);
    for (let i = 0; i < 10; i++) {
      const a = r.range(0, TAU);
      const d = r.range(0, 0.78) * cr;
      const ex = cx + Math.cos(a) * d;
      const ey = crownY + Math.sin(a) * d * 0.62;
      const er = cr * r.range(0.26, 0.44);
      p.ellipse(
        ex,
        ey,
        er,
        er * 0.72,
        (_d, ang) => (Math.sin(ang * 5 + i * 2 + seed) > 0.1 ? pal.mid : pal.light),
        (_d, ang) => k * (0.42 + 0.18 * Math.sin(ang * 3 + i)),
      );
      p.ellipse(ex - er * 0.24, ey - er * 0.2, er * 0.5, er * 0.34, () => pal.pale, () => k * 0.32);
    }
    p.glow(cx, crownY, cr * 1.5, pal.light, 0.32 * k);
    for (let i = 0; i < 4; i++) {
      const a = -1.95 + i * 0.43;
      const L = cr * 1.9 * g;
      p.beam(cx + Math.cos(a) * cr * 0.2, crownY + Math.sin(a) * cr * 0.1, cx + Math.cos(a) * L, crownY + Math.sin(a) * L, 2.2, (u) => (u > 0.7 ? pal.pale : pal.light), (u) => k * 0.5 * (1 - u));
    }
  }
}

/** Morgenhorizont: halbe Sonne mit Strahlenfächer. */
export function drawDawn(
  p: PixelPainter,
  cx: number,
  cy: number,
  r: number,
  pal: Pal,
  k: number,
  open: number,
  rays = true,
): void {
  if (open <= 0.01 || k <= 0.01 || r < 2) return;
  const rr = r * open;
  p.shade(cx - rr, cy - rr, cx + rr, cy + 2, (x, y, o) => {
    if (y > cy + 1) return;
    const dx = (x - cx) / rr;
    const dy = (y - cy) / rr;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1) return;
    // Strahlenfächer im Sonneninneren andeuten
    const ray = Math.sin(Math.atan2(dy, dx) * 12 + open * 3) * 0.5 + 0.5;
    o.c = d < 0.42 ? pal.white : d < 0.72 ? pal.pale : ray > 0.5 ? pal.light : pal.mid;
    o.a = k * (d < 0.86 ? 0.96 : 0.72);
  });
  ellipseRing(p, cx, cy, rr * 1.06, Math.max(1.6, rr * 0.13), 2.2, pal.pale, 0.9 * k);
  p.beam(cx - rr * 1.9, cy, cx + rr * 1.9, cy, 2.4, (u) => (u < 0.2 || u > 0.8 ? pal.light : pal.white), (u) => k * 0.8 * (1 - Math.abs(u - 0.5) * 1.35));
  p.glow(cx, cy, rr * 2, pal.light, 0.32 * k);
  if (rays) {
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI + (i + 0.5) * (Math.PI / 9);
      const len = rr * (1.42 + 0.3 * Math.sin(i * 2.1 + open * 4));
      p.beam(
        cx + Math.cos(a) * rr * 1.04,
        cy + Math.sin(a) * rr * 1.04,
        cx + Math.cos(a) * len,
        cy + Math.sin(a) * len,
        2.6,
        (u) => (u > 0.75 ? pal.pale : pal.light),
        (u) => k * 0.62 * (1 - u),
      );
    }
  }
}

/** Tor in der Erde mit Flammenzungen am Rand. */
export function drawPortal(
  p: PixelPainter,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pal: Pal,
  k: number,
  open: number,
  seed = 1,
): void {
  if (open <= 0.01 || k <= 0.01) return;
  const r = rx * open;
  const ryy = ry * open;
  p.ellipse(
    cx,
    cy,
    r,
    ryy,
    (d) => (d < 0.52 ? pal.deep : d < 0.8 ? pal.dim : mix(pal.base, pal.accent, 0.45)),
    (_d, ang) => k * (0.62 + 0.38 * Math.sin(ang * 5 + seed)),
  );
  ellipseRing(p, cx, cy, r, ryy, 2.6, pal.pale, 0.95 * k);
  ellipseRing(p, cx, cy, r * 0.7, ryy * 0.7, 1.4, pal.accent, 0.6 * k, seed);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + seed;
    const fx = cx + Math.cos(a) * r;
    const fy = cy + Math.sin(a) * ryy;
    const fh = (ryy * 1.7 + 8) * (0.6 + 0.4 * Math.sin(i * 2.3 + seed));
    p.beam(fx, fy, fx + Math.sin(i + seed) * 2, fy - fh, 3.4, (u) => (u > 0.6 ? pal.white : u > 0.3 ? pal.pale : pal.light), (_u, v) => k * (1 - v * v) * 0.9);
  }
  p.glow(cx, cy, r * 1.2, pal.light, 0.34 * k);
  p.glow(cx, cy - ryy * 0.4, r * 0.8, pal.accent, 0.2 * k);
}

/** Großer Sichelbogen (Seelenernte). */
export function drawScytheSweep(
  p: PixelPainter,
  cx: number,
  cy: number,
  r: number,
  mid: number,
  sweep: number,
  pal: Pal,
  k: number,
  thick: number,
): void {
  if (k <= 0.01 || r < 2) return;
  const a0 = mid - sweep;
  const a1 = mid + sweep;
  p.arc(cx, cy, r, (u) => thick * Math.sin(Math.PI * u), a0, a1, (u, v) => (v > 0.52 ? pal.white : u > 0.3 && u < 0.72 ? pal.pale : pal.mid), (u, v) => k * Math.sin(Math.PI * u) * (1 - 0.22 * v));
  p.arc(cx + 2, cy, r * 0.9, (u) => thick * 0.3 * Math.sin(Math.PI * u), a0 + 0.1, a1 - 0.1, () => pal.light, (u) => k * 0.6 * Math.sin(Math.PI * u));
  p.glow(cx, cy, r * 0.7, pal.mid, 0.25 * k);
}

// ── Silhouetten ─────────────────────────────────────────────────────────────

/** Blockige Figur (Assassine, Dämon, Seraph, Tyrann) für Schatten- und Bühnenmotive. */
export function drawFigure(
  p: PixelPainter,
  x: number,
  y: number,
  h: number,
  kind: 'assassin' | 'demon' | 'seraph' | 'tyrant',
  pal: Pal,
  k: number,
  flip = 1,
): void {
  if (k <= 0.01 || h < 6) return;
  const body = kind === 'seraph' ? pal.light : pal.dim;
  const rim = kind === 'seraph' ? pal.white : pal.mid;
  const w = h * 0.32;
  // Beine
  p.beam(x - w * 0.28, y, x - w * 0.22, y - h * 0.42, Math.max(2, w * 0.34), () => body, () => k * 0.95);
  p.beam(x + w * 0.28, y, x + w * 0.22, y - h * 0.42, Math.max(2, w * 0.34), () => body, () => k * 0.95);
  // Rumpf
  p.beam(x, y - h * 0.36, x, y - h * 0.82, w * 0.92, (_u, v) => (v > 0.7 ? rim : body), () => k * 0.96);
  // Kopf
  p.circle(x, y - h * 0.9, w * 0.4, (d) => (d < 0.6 ? body : rim), () => k * 0.96);
  p.dot(x + flip * w * 0.12, y - h * 0.91, kind === 'seraph' ? pal.white : pal.accentPale, k);
  // Schulterrand
  p.beam(x - w * 0.52, y - h * 0.78, x + w * 0.52, y - h * 0.78, Math.max(1.4, w * 0.16), () => rim, () => k * 0.9);
  if (kind === 'assassin') {
    // Kapuze und Klinge
    p.line(x - flip * w * 0.75, y - h * 0.55, x - flip * w * 0.4, y - h * 0.5, () => rim, () => k * 0.8);
    p.beam(x + flip * w * 0.55, y - h * 0.62, x + flip * w * 1.25, y - h * 0.4, Math.max(1.6, w * 0.16), () => pal.pale, () => k * 0.92);
    p.glow(x + flip * w * 1.2, y - h * 0.42, w * 0.9, pal.light, 0.32 * k);
  } else if (kind === 'demon') {
    // Hörner
    p.line(x - w * 0.32, y - h, x - w * 0.72, y - h * 1.22, () => rim, () => k * 0.95);
    p.line(x + w * 0.32, y - h, x + w * 0.72, y - h * 1.22, () => rim, () => k * 0.95);
    p.dot(x - w * 0.72, y - h * 1.22, pal.white, k);
    p.dot(x + w * 0.72, y - h * 1.22, pal.white, k);
    // Klauen
    p.line(x + flip * w * 0.5, y - h * 0.95, x + flip * w * 0.95, y - h * 1.02, () => pal.pale, () => k * 0.85);
  } else if (kind === 'seraph') {
    p.glow(x, y - h * 0.8, h * 0.8, pal.light, 0.3 * k);
    drawHalo(p, x, y - h * 1.12, h * 0.26, h * 0.07, pal, k * 0.95, 0.4, 6);
  } else {
    // Krone des Tyrannen
    drawCrown(p, x, y - h * 1.06, w * 1.05, pal, k * 0.95, { dark: true, glow: false });
    p.glow(x, y - h * 0.82, h * 0.55, pal.light, 0.24 * k);
  }
}

/** Schattenklon mit Waffe (Spiegelklingen, Phantomparade). */
export function drawClone(
  p: PixelPainter,
  x: number,
  y: number,
  h: number,
  pal: Pal,
  k: number,
  flip = 1,
  strike = 0,
): void {
  drawFigure(p, x, y, h, 'assassin', pal, k, flip);
  const ang = strike > 0.02 ? -0.9 + strike * 1.5 : 0.6;
  p.beam(x + flip * 4, y - h * 0.62, x + flip * 4 + flip * Math.cos(ang) * h * 0.6, y - h * 0.62 + Math.sin(ang) * h * 0.6, 2.2, (u) => (u > 0.6 ? pal.white : pal.pale), () => k * 0.92);
}

/** Geisterfalke / Raubvogel im Sturz oder Gleitflug. */
export function drawHawk(
  p: PixelPainter,
  x: number,
  y: number,
  size: number,
  pal: Pal,
  k: number,
  flap: number,
  dir = 1,
): void {
  if (k <= 0.01 || size < 3) return;
  const s = size;
  const wing = 0.35 + 0.65 * flap;
  // Körper
  p.beam(x - dir * s * 0.28, y + s * 0.1, x + dir * s * 0.42, y - s * 0.06, Math.max(2, s * 0.2), (_u, v) => (v < 0.4 ? pal.white : pal.pale), () => k * 0.95);
  // Kopf + Schnabel
  p.circle(x + dir * s * 0.46, y - s * 0.08, s * 0.12, () => pal.pale, () => k);
  p.line(x + dir * s * 0.55, y - s * 0.06, x + dir * s * 0.72, y + s * 0.02, () => pal.accentPale, () => k * 0.9);
  // Schwingen (zwei Bögen)
  for (const side of [-1, 1] as const) {
    const a0 = -Math.PI * 0.86 * side + (side > 0 ? 0.65 : 0);
    p.arc(x, y, s * (0.68 + 0.22 * wing), (u) => s * 0.2 * Math.sin(Math.PI * u) * (0.7 + 0.3 * wing), Math.min(a0, a0 + 1.25 * side), Math.max(a0, a0 + 1.25 * side), (_u, v) => (v > 0.5 ? pal.white : pal.mid), (u) => k * 0.82 * (0.7 + 0.3 * Math.sin(Math.PI * u)));
  }
  // Stoßfeder
  p.beam(x - dir * s * 0.24, y + s * 0.08, x - dir * s * 0.6, y + s * 0.26, Math.max(1.6, s * 0.12), (u) => (u > 0.6 ? pal.light : pal.mid), () => k * 0.85);
  // Auge
  p.dot(x + dir * s * 0.48, y - s * 0.1, pal.white, k);
  p.glow(x, y, s * 0.9, pal.light, 0.3 * k);
}

/** Kleine Seelenflamme / Irrlicht. */
export function drawSoul(
  p: PixelPainter,
  x: number,
  y: number,
  t: number,
  pal: Pal,
  k: number,
  scale = 1,
): void {
  if (k <= 0.01) return;
  const s = scale * (1 + 0.12 * Math.sin(t * 9 + x));
  p.circle(x, y, 2.6 * s, (d) => (d < 0.45 ? pal.white : d < 0.75 ? pal.pale : pal.light), (d) => k * (d < 0.8 ? 1 : 0.6));
  const wave = Math.sin(t * 8 + x * 0.3 + y * 0.2) * 1.6;
  p.beam(x, y - 1.4 * s, x + wave, y - 7 * s, 2.4 * s, (u) => (u > 0.5 ? pal.pale : pal.mid), (u) => k * (1 - u) * 0.85);
  p.dot(x - Math.sin(t * 11 + x) * 1.6, y - 9.5 * s, pal.light, k * 0.7);
  p.glow(x, y, 9 * s, pal.light, 0.36 * k);
}

/** Thron aus Schatten mit Spitzen. */
export function drawThrone(
  p: PixelPainter,
  cx: number,
  baseY: number,
  w: number,
  h: number,
  pal: Pal,
  k: number,
): void {
  if (k <= 0.01 || w < 4) return;
  const body = pal.dim;
  const rim = pal.mid;
  // Sitzblock
  p.beam(cx, baseY, cx, baseY - h * 0.52, w, (_u, v) => (v < 0.72 ? body : rim), () => k * 0.97);
  // Rückenlehne
  p.beam(cx, baseY - h * 0.5, cx, baseY - h, w * 0.72, (_u, v) => (v < 0.75 ? body : rim), () => k * 0.97);
  // Armlehnen
  p.beam(cx - w * 0.56, baseY - h * 0.38, cx - w * 0.56, baseY, Math.max(2, w * 0.12), () => rim, () => k * 0.95);
  p.beam(cx + w * 0.56, baseY - h * 0.38, cx + w * 0.56, baseY, Math.max(2, w * 0.12), () => rim, () => k * 0.95);
  // Spitzen
  for (let i = 0; i < 5; i++) {
    const px = cx - w * 0.34 + (i * w * 0.68) / 4;
    const ph = h * (i === 0 || i === 4 ? 0.2 : i === 2 ? 0.34 : 0.27);
    p.beam(px, baseY - h, px, baseY - h - ph, Math.max(1.8, w * 0.075), () => body, () => k * 0.95);
    p.dot(px, baseY - h - ph, pal.pale, k);
  }
  p.beam(cx - w * 0.38, baseY - h * 0.74, cx + w * 0.38, baseY - h * 0.74, Math.max(1.6, w * 0.07), () => pal.accentPale, () => k * 0.85);
  p.shade(cx - w * 0.26, baseY - h * 0.9, cx + w * 0.26, baseY - h * 0.5, (x, y, o) => {
    const u = (y - (baseY - h * 0.9)) / (h * 0.4);
    const wide = w * 0.16 * (0.3 + 0.7 * Math.sin(Math.PI * clamp01(u)));
    if (Math.abs(x - cx) > wide) return;
    o.c = u > 0.5 ? pal.deep : pal.dim;
    o.a = k * 0.9;
  });
  p.glow(cx, baseY - h * 0.55, w * 0.9, pal.mid, 0.28 * k);
}

/** Einzelne Feder (Gnadenwunder, Seraph). */
export function drawFeather(
  p: PixelPainter,
  x: number,
  y: number,
  ang: number,
  len: number,
  pal: Pal,
  k: number,
): void {
  if (k <= 0.01 || len < 1.5) return;
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  p.line(x - dx * len * 0.5, y - dy * len * 0.5, x + dx * len * 0.5, y + dy * len * 0.5, () => pal.pale, () => k);
  const nx = -dy;
  const ny = dx;
  for (let i = -2; i <= 2; i++) {
    const u = i / 2.6;
    const bx = x + dx * len * 0.5 * u;
    const by = y + dy * len * 0.5 * u;
    const w = len * 0.22 * (1 - Math.abs(u) * 0.7);
    p.line(bx, by, bx + nx * w, by + ny * w, () => pal.mid, () => k * 0.8);
    p.line(bx, by, bx - nx * w, by - ny * w, () => pal.mid, () => k * 0.8);
  }
  p.glow(x, y, len * 0.7, pal.light, 0.32 * k);
}

export { clamp, clamp01, ease, lerp, mix, rng, seg, smooth, TAU };
export type { ArenaFx };
