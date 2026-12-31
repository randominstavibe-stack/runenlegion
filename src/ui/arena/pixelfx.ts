/**
 * Kleiner Pixel-Frame-Renderer im Stil von pixelfx.
 *
 * Die Grundidee – zwei Puffer (Farbe und additives Licht), 4×4-Bayer-Dither,
 * lokale Koordinaten und Glows im Lichtpuffer – ist aus
 * https://github.com/patch-gg/pixelfx (MIT-Lizenz) übernommen und für die
 * Arena in TypeScript neu geschrieben. Die Effekte selbst liegen in
 * `mageT3Fx.ts`.
 */

export const TAU = Math.PI * 2;

/** 4×4-Bayer-Schwellen: ein Pixel mit Alpha a erscheint, wenn a über der Zelle liegt. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * Schneidet eine Kapsel (Strecke x0,y0–x1,y1 mit Radius r) mit der Zeile
 * py und liefert die sichere x-Spanne in `capsuleRange`. Die eigentliche
 * Pixelprüfung bleibt exakt in den Aufrufern; die Spanne spart nur Zellen
 * außerhalb der Kapsel (bei schrägen Balken und Linien den größten Teil).
 */
const capsuleRange = { min: 0, max: 0 };
// Nur glow nutzt diese Vorberechnung; glow ruft keine Farb-/Alpha-Callbacks
// auf, daher kann der Puffer nicht durch verschachtelte Aufrufe überschrieben
// werden (beam/glowLine rechnen ihre Projektion dagegen direkt pro Zelle).
let glowSq = new Float64Array(1024);
function ensureGlowSq(capacity: number): void {
  if (glowSq.length >= capacity) return;
  glowSq = new Float64Array(Math.max(capacity, glowSq.length * 2));
}
function capsuleRowX(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dx: number,
  dy: number,
  l2: number,
  length: number,
  r: number,
  r2: number,
  py: number,
): boolean {
  let has = false;
  let xmin = Infinity;
  let xmax = -Infinity;
  const bound = r * length;
  const aN = -dy;
  const cN = dx * (py - y0);
  let lo = -Infinity;
  let hi = Infinity;
  let ok = true;
  if (aN > 0) {
    const l = (-bound - cN) / aN;
    const h = (bound - cN) / aN;
    if (l > lo) lo = l;
    if (h < hi) hi = h;
  } else if (aN < 0) {
    const l = (bound - cN) / aN;
    const h = (-bound - cN) / aN;
    if (l > lo) lo = l;
    if (h < hi) hi = h;
  } else if (Math.abs(cN) > bound) {
    ok = false;
  }
  if (ok) {
    const cP = (py - y0) * dy;
    if (dx > 0) {
      const l = -cP / dx;
      const h = (l2 - cP) / dx;
      if (l > lo) lo = l;
      if (h < hi) hi = h;
    } else if (dx < 0) {
      const l = (l2 - cP) / dx;
      const h = -cP / dx;
      if (l > lo) lo = l;
      if (h < hi) hi = h;
    } else if (cP < 0 || cP > l2) {
      ok = false;
    }
  }
  if (ok && lo <= hi) {
    xmin = x0 + lo;
    xmax = x0 + hi;
    has = true;
  }
  const da = py - y0;
  if (da >= -r && da <= r) {
    const hw = Math.sqrt(Math.max(0, r2 - da * da));
    if (x0 - hw < xmin) xmin = x0 - hw;
    if (x0 + hw > xmax) xmax = x0 + hw;
    has = true;
  }
  const db = py - y1;
  if (db >= -r && db <= r) {
    const hw = Math.sqrt(Math.max(0, r2 - db * db));
    if (x1 - hw < xmin) xmin = x1 - hw;
    if (x1 + hw > xmax) xmax = x1 + hw;
    has = true;
  }
  if (!has) return false;
  capsuleRange.min = xmin;
  capsuleRange.max = xmax;
  return true;
}

export const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Fortschritt 0..1 zwischen den Zeiten a und b. */
export const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const ease = {
  inQuad: (t: number) => t * t,
  inCubic: (t: number) => t * t * t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
};

export interface SeededRng {
  next(): number;
  range(a: number, b: number): number;
  pick<T>(arr: readonly T[]): T;
}

/** Deterministischer Zufall (mulberry32); gleicher Seed = gleicher Effekt. */
export function rng(seed: number): SeededRng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
  };
}

/** '#rrggbb' als ABGR-Packung (A im höchsten Byte), wie in pixelfx. */
const hexCache = new Map<string, number>();

export function hex(s: string): number {
  const cached = hexCache.get(s);
  if (cached !== undefined) return cached;
  const n = parseInt(s.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const value = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
  // Die Paletten sind endlich; die Obergrenze schützt nur vor fremden Aufrufen.
  if (hexCache.size < 512) hexCache.set(s, value);
  return value;
}

export function mix(a: number, b: number, t: number): number {
  const ar = a & 255;
  const ag = (a >>> 8) & 255;
  const ab = (a >>> 16) & 255;
  const br = b & 255;
  const bg = (b >>> 8) & 255;
  const bb = (b >>> 16) & 255;
  const k = clamp01(t);
  return (
    (255 << 24) |
    (Math.round(ab + (bb - ab) * k) << 16) |
    (Math.round(ag + (bg - ag) * k) << 8) |
    Math.round(ar + (br - ar) * k)
  ) >>> 0;
}

/** Farbrampe aus Hex-Stopps auf n Stufen interpolieren (dunkel → hell). */
export function fitRamp(stops: readonly string[], n: number): number[] {
  const cols = stops.map(hex);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = n === 1 ? 0 : (i / (n - 1)) * (cols.length - 1);
    const lo = Math.floor(f);
    const hi = Math.min(cols.length - 1, lo + 1);
    out.push(mix(cols[lo], cols[hi], f - lo));
  }
  return out;
}

/** Pixelpuffer: Farbe (ABGR) und additives Licht (RGB). */
export interface PixelFrame {
  w: number;
  h: number;
  /** Pivot in Frame-Pixeln; lokale Koordinate (0, 0) liegt auf (ox, oy). */
  ox: number;
  oy: number;
  color: Uint32Array;
  light: Uint32Array;
  /** Umschließendes Rechteck der beschriebenen Pixel (inklusive); leer wenn x0 > x1. */
  dirtyX0: number;
  dirtyY0: number;
  dirtyX1: number;
  dirtyY1: number;
}

const framePool = new Map<string, PixelFrame>();

/** Holt einen wiederverwendbaren Frame für diese Größe und leert ihn. */
export function frameFor(w: number, h: number, ox: number, oy: number): PixelFrame {
  const key = `${w}x${h}:${ox}:${oy}`;
  let f = framePool.get(key);
  if (!f) {
    f = {
      w,
      h,
      ox,
      oy,
      color: new Uint32Array(w * h),
      light: new Uint32Array(w * h),
      dirtyX0: w,
      dirtyY0: h,
      dirtyX1: -1,
      dirtyY1: -1,
    };
    framePool.set(key, f);
  } else {
    // Nur das zuletzt beschriebene Rechteck leeren; der Rest ist schon 0.
    // Ein zusammenhängender Lauf statt zwei Aufrufe je Zeile: Die Lücken
    // zwischen den Zeilen eines Rechtecks sind ohnehin immer 0.
    if (f.dirtyX0 <= f.dirtyX1 && f.dirtyY0 <= f.dirtyY1) {
      const start = f.dirtyY0 * w + f.dirtyX0;
      const end = f.dirtyY1 * w + f.dirtyX1 + 1;
      f.color.fill(0, start, end);
      f.light.fill(0, start, end);
    }
    f.dirtyX0 = w;
    f.dirtyY0 = h;
    f.dirtyX1 = -1;
    f.dirtyY1 = -1;
  }
  return f;
}

interface ShadeOut {
  c: number;
  a: number;
  l: number;
  k: number;
}
const OUT: ShadeOut = { c: 0, a: 1, l: 0, k: 0 };

type ColorValue = number | ((u: number, v: number) => number);
type AlphaValue = number | ((u: number, v: number) => number);
const callColor = (v: ColorValue, u: number, vv: number): number =>
  typeof v === 'function' ? v(u, vv) : v;
const callAlpha = (v: AlphaValue, u: number, vv: number): number =>
  typeof v === 'function' ? v(u, vv) : v;

/**
 * Malt in lokale Pixelkoordinaten. (0, 0) ist der Anker des Effekts; x nach
 * rechts, y nach unten. Der Frame wird anschließend an die Arena skaliert.
 */
export class PixelPainter {
  constructor(readonly f: PixelFrame) {}

  private markDirty(x: number, y: number): void {
    const f = this.f;
    if (x < f.dirtyX0) f.dirtyX0 = x;
    if (x > f.dirtyX1) f.dirtyX1 = x;
    if (y < f.dirtyY0) f.dirtyY0 = y;
    if (y > f.dirtyY1) f.dirtyY1 = y;
  }

  private putCell(ix: number, iy: number, c: number, a = 1): void {
    if (!c) return;
    const k = a <= 0 ? 0 : a >= 1 ? 1 : a;
    if (k <= 0) return;
    if (k < 1 && k <= BAYER[((iy & 3) << 2) | (ix & 3)]) return;
    const x = ix + this.f.ox;
    const y = iy + this.f.oy;
    if (x < 0 || y < 0 || x >= this.f.w || y >= this.f.h) return;
    this.markDirty(x, y);
    this.f.color[y * this.f.w + x] = c;
  }

  /** Ein deckendes Pixel. */
  px(x: number, y: number, c: number): void {
    this.putCell(Math.floor(x), Math.floor(y), c, 1);
  }

  /** Ein Pixel mit Alpha; teilige Deckkraft wird geordnet gedithert. */
  dot(x: number, y: number, c: number, a = 1): void {
    this.putCell(Math.floor(x), Math.floor(y), c, a);
  }

  /** Ein Pixel direkt in lokalen Zellkoordinaten (ohne Rundung/Subtraktion). */
  cell(ix: number, iy: number, c: number, a = 1): void {
    this.putCell(ix, iy, c, a);
  }

  /**
   * Pixel-Shader über einen lokalen Kasten. `fn(x, y, out)` bekommt die
   * Zellmitte und setzt `out.c` (Farbe), `out.a` (Alpha, Standard 1),
   * `out.l`/`out.k` (Licht). Rückgabe einer Farbe ist ebenfalls erlaubt.
   */
  shade(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (x: number, y: number, out: ShadeOut) => number | void,
  ): void {
    const f = this.f;
    const ox = f.ox;
    const oy = f.oy;
    const w = f.w;
    const h = f.h;
    // Zellen außerhalb des Puffers würden ohnehin verworfen; gar nicht erst
    // durch den Shader schicken.
    const ix0 = Math.max(Math.ceil(x0 - 0.5), -ox);
    const ix1 = Math.min(Math.floor(x1 - 0.5), w - 1 - ox);
    const iy0 = Math.max(Math.ceil(y0 - 0.5), -oy);
    const iy1 = Math.min(Math.floor(y1 - 0.5), h - 1 - oy);
    if (ix0 > ix1 || iy0 > iy1) return;
    const o = OUT;
    const color = f.color;
    const light = f.light;
    const bayer = BAYER;
    // Die Dirty-Grenzen erst am Ende zurückschreiben: pro Pixel gespart.
    let dX0 = f.dirtyX0;
    let dY0 = f.dirtyY0;
    let dX1 = f.dirtyX1;
    let dY1 = f.dirtyY1;
    for (let iy = iy0; iy <= iy1; iy++) {
      const py = iy + oy;
      const row = py * w;
      const bayerRow = (iy & 3) << 2;
      for (let ix = ix0; ix <= ix1; ix++) {
        o.c = 0;
        o.a = 1;
        o.l = 0;
        o.k = 0;
        const ret = fn(ix + 0.5, iy + 0.5, o);
        const c = typeof ret === 'number' ? ret : o.c;
        if (c) {
          // Wie putCell, aber ohne erneute Bereichsprüfung: ix/iy sind bereits
          // auf den Puffer zugeschnitten.
          const k = o.a <= 0 ? 0 : o.a >= 1 ? 1 : o.a;
          if (!(k <= 0) && !(k < 1 && k <= bayer[bayerRow | (ix & 3)])) {
            const px = ix + ox;
            if (px < dX0) dX0 = px;
            if (px > dX1) dX1 = px;
            if (py < dY0) dY0 = py;
            if (py > dY1) dY1 = py;
            color[row + px] = c;
          }
        }
        if (o.k > 0) {
          // Wie addCell.
          const c2 = o.l || c;
          const k2 = o.k;
          if (c2 && k2 > 0.004) {
            const px = ix + ox;
            if (px < dX0) dX0 = px;
            if (px > dX1) dX1 = px;
            if (py < dY0) dY0 = py;
            if (py > dY1) dY1 = py;
            const i = row + px;
            const d = light[i];
            const r = Math.min(255, (d & 255) + (c2 & 255) * k2) | 0;
            const g = Math.min(255, ((d >>> 8) & 255) + ((c2 >>> 8) & 255) * k2) | 0;
            const b = Math.min(255, ((d >>> 16) & 255) + ((c2 >>> 16) & 255) * k2) | 0;
            light[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
          }
        }
      }
    }
    if (dX0 < f.dirtyX0) f.dirtyX0 = dX0;
    if (dX1 > f.dirtyX1) f.dirtyX1 = dX1;
    if (dY0 < f.dirtyY0) f.dirtyY0 = dY0;
    if (dY1 > f.dirtyY1) f.dirtyY1 = dY1;
  }

  /** 1-px-Linie; Farbe und Alpha dürfen Funktionen von u (0 Start .. 1 Ende) sein. */
  line(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    c: ColorValue,
    a: AlphaValue = 1,
  ): void {
    let sx = Math.floor(x0);
    let sy = Math.floor(y0);
    const ex = Math.floor(x1);
    const ey = Math.floor(y1);
    const dx = Math.abs(ex - sx);
    const dy = -Math.abs(ey - sy);
    const stepx = sx < ex ? 1 : -1;
    const stepy = sy < ey ? 1 : -1;
    const n = Math.max(dx, -dy) || 1;
    let err = dx + dy;
    let i = 0;
    for (;;) {
      const u = i++ / n;
      this.putCell(sx, sy, callColor(c, u, 0), callAlpha(a, u, 0));
      if (sx === ex && sy === ey) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        sx += stepx;
      }
      if (e2 <= dx) {
        err += dx;
        sy += stepy;
      }
    }
  }

  /** Dicker Balken mit runden Enden; Farbe/Alpha als Funktion von (u längs, v quer). */
  beam(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    c: ColorValue,
    a: AlphaValue = 1,
  ): void {
    const r = width / 2;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l2 = dx * dx + dy * dy || 1e-9;
    const f = this.f;
    const ox = f.ox;
    const oy = f.oy;
    const w = f.w;
    const h = f.h;
    const ix0 = Math.max(Math.ceil(Math.min(x0, x1) - r - 0.5), -ox);
    const ix1 = Math.min(Math.floor(Math.max(x0, x1) + r - 0.5), w - 1 - ox);
    const iy0 = Math.max(Math.ceil(Math.min(y0, y1) - r - 0.5), -oy);
    const iy1 = Math.min(Math.floor(Math.max(y0, y1) + r - 0.5), h - 1 - oy);
    if (ix0 > ix1 || iy0 > iy1) return;
    const r2 = r * r;
    const length = Math.sqrt(l2);
    const cf = typeof c === 'function' ? c : null;
    const af = typeof a === 'function' ? a : null;
    // Bei Achsnaehe ist das Rechteck fast so klein wie die Kapsel; dann
    // spart die Zeilen-Wurzel nichts und die direkte Schleife ist schneller.
    const bboxArea = (ix1 - ix0 + 1) * (iy1 - iy0 + 1);
    const useRows = bboxArea > (width * length + Math.PI * r2) * 1.25;
    const color = f.color;
    for (let iy = iy0; iy <= iy1; iy++) {
      const y = iy + 0.5;
      let sx0 = ix0;
      let sx1 = ix1;
      if (useRows) {
        if (!capsuleRowX(x0, y0, x1, y1, dx, dy, l2, length, r, r2, y)) continue;
        sx0 = Math.max(ix0, Math.floor(capsuleRange.min - 0.5) - 1);
        sx1 = Math.min(ix1, Math.ceil(capsuleRange.max - 0.5) + 1);
      }
      const py = iy + oy;
      const row = py * w;
      // Der y-Anteil der Projektion hängt nur von der Zeile ab.
      const yPart = (y - y0) * dy;
      const bayerRow = (iy & 3) << 2;
      let rowMin = w;
      let rowMax = -1;
      for (let ix = sx0; ix <= sx1; ix++) {
        const x = ix + 0.5;
        const rawU = ((x - x0) * dx + yPart) / l2;
        const u = rawU < 0 ? 0 : rawU > 1 ? 1 : rawU;
        const px = x0 + dx * u - x;
        const qy = y0 + dy * u - y;
        const d = px * px + qy * qy;
        if (d > r2) continue;
        const v = Math.sqrt(d) / r;
        const col = cf ? cf(u, v) : (c as number);
        const al = af ? af(u, v) : (a as number);
        if (!col) continue;
        const k = al <= 0 ? 0 : al >= 1 ? 1 : al;
        if (k <= 0) continue;
        if (k < 1 && k <= BAYER[bayerRow | (ix & 3)]) continue;
        const fx = ix + ox;
        if (fx < rowMin) rowMin = fx;
        if (fx > rowMax) rowMax = fx;
        color[row + fx] = col;
      }
      if (rowMax >= 0) {
        if (rowMin < f.dirtyX0) f.dirtyX0 = rowMin;
        if (rowMax > f.dirtyX1) f.dirtyX1 = rowMax;
        if (py < f.dirtyY0) f.dirtyY0 = py;
        if (py > f.dirtyY1) f.dirtyY1 = py;
      }
    }
  }

  /** Gefüllte Scheibe; Farbe/Alpha als Funktion von (d 0 Mitte .. 1 Rand, Winkel). */
  circle(cx: number, cy: number, r: number, c: ColorValue, a: AlphaValue = 1): void {
    if (r < 0.6) {
      this.dot(cx, cy, callColor(c, 0, 0), callAlpha(a, 0, 0));
      return;
    }
    const r2 = r * r;
    const cf = typeof c === 'function' ? c : null;
    const af = typeof a === 'function' ? a : null;
    const angle = cf !== null || af !== null;
    const cc = typeof c === 'function' ? 0 : c;
    const aa = typeof a === 'function' ? 1 : a;
    this.shade(cx - r, cy - r, cx + r, cy + r, (x, y, o) => {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) return;
      const d = Math.sqrt(d2) / r;
      const ang = angle ? Math.atan2(dy, dx) : 0;
      o.c = cf ? cf(d, ang) : cc;
      o.a = af ? af(d, ang) : aa;
    });
  }

  /** Gefüllte Ellipse (auch als flacher Bodenring nutzbar). */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: ColorValue, a: AlphaValue = 1): void {
    if (rx <= 0 || ry <= 0) return;
    const cf = typeof c === 'function' ? c : null;
    const af = typeof a === 'function' ? a : null;
    const angle = cf !== null || af !== null;
    const cc = typeof c === 'function' ? 0 : c;
    const aa = typeof a === 'function' ? 1 : a;
    this.shade(cx - rx, cy - ry, cx + rx, cy + ry, (x, y, o) => {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) return;
      const d = Math.sqrt(d2);
      const ang = angle ? Math.atan2(dy, dx) : 0;
      o.c = cf ? cf(d, ang) : cc;
      o.a = af ? af(d, ang) : aa;
    });
  }

  /** Ring von Radius r - w bis r; Farbe/Alpha als Funktion von (v innen .. 1 außen, Winkel). */
  ring(cx: number, cy: number, r: number, w: number, c: ColorValue, a: AlphaValue = 1): void {
    const r0 = Math.max(0, r - w);
    const cf = typeof c === 'function' ? c : null;
    const af = typeof a === 'function' ? a : null;
    const angle = cf !== null || af !== null;
    const cc = typeof c === 'function' ? 0 : c;
    const aa = typeof a === 'function' ? 1 : a;
    this.shade(cx - r, cy - r, cx + r, cy + r, (x, y, o) => {
      const dx = x - cx;
      const dy = y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 > r * r || d2 < r0 * r0) return;
      const v = w > 0 ? (Math.sqrt(d2) - r0) / (r - r0 || 1) : 1;
      const ang = angle ? Math.atan2(dy, dx) : 0;
      o.c = cf ? cf(v, ang) : cc;
      o.a = af ? af(v, ang) : aa;
    });
  }

  /** Kreisbogen als Ringband von Winkel a0 bis a1; w darf von u (0..1) abhängen. */
  arc(
    cx: number,
    cy: number,
    r: number,
    w: number | ((u: number) => number),
    a0: number,
    a1: number,
    c: ColorValue,
    a: AlphaValue = 1,
  ): void {
    const span = a1 - a0;
    const wf = typeof w === 'function' ? w : null;
    const fixedW = wf ? 0 : (w as number);
    const cf = typeof c === 'function' ? c : null;
    const af = typeof a === 'function' ? a : null;
    const r2 = r * r;
    const f = this.f;
    const ox = f.ox;
    const oy = f.oy;
    const wfr = f.w;
    const hfr = f.h;
    const ix0 = Math.max(Math.ceil(cx - r - 0.5), -ox);
    const ix1 = Math.min(Math.floor(cx + r - 0.5), wfr - 1 - ox);
    const iy0 = Math.max(Math.ceil(cy - r - 0.5), -oy);
    const iy1 = Math.min(Math.floor(cy + r - 0.5), hfr - 1 - oy);
    if (ix0 > ix1 || iy0 > iy1) return;
    const ri = r - fixedW;
    const inner2 = ri > 0 ? ri * ri - 2e-6 : 0;
    for (let iy = iy0; iy <= iy1; iy++) {
      const y = iy + 0.5;
      const dy = y - cy;
      const outer = r2 + 1e-6 - dy * dy;
      if (outer < 0) continue;
      const root = Math.sqrt(outer);
      let sx0 = Math.max(ix0, Math.floor(cx - root - 0.5) - 1);
      let sx1 = Math.min(ix1, Math.ceil(cx + root - 0.5) + 1);
      if (sx0 > sx1) continue;
      let cutLo = 1;
      let cutHi = 0;
      if (!wf && inner2 > 0) {
        const innerDy = inner2 - dy * dy;
        if (innerDy > 0) {
          const inRoot = Math.sqrt(innerDy);
          cutLo = Math.ceil(cx - inRoot + 0.5);
          cutHi = Math.floor(cx + inRoot - 1.5);
        }
      }
      for (let part = 0; part < 2; part++) {
        let lo = sx0;
        let hi = sx1;
        if (part === 0 && cutLo <= cutHi) {
          hi = Math.min(hi, cutLo - 1);
        } else if (part === 1 && cutLo <= cutHi) {
          lo = Math.max(lo, cutHi + 1);
        } else if (part === 1) {
          break;
        }
        for (let ix = lo; ix <= hi; ix++) {
          const x = ix + 0.5;
          const dx = x - cx;
          const d2 = dx * dx + dy * dy;
          if (d2 > r2 + 1e-6) continue;
          const d = Math.sqrt(d2);
          if (d > r) continue;
          if (!wf) {
            // Breite ist konstant: Innenbereich ohne atan2 aussortieren.
            if (fixedW <= 0 || d < ri) continue;
            let ang = Math.atan2(dy, dx) - a0;
            ang -= Math.floor(ang / TAU) * TAU;
            if (ang > span) continue;
            const u = ang / span;
            const v = (d - ri) / fixedW;
            this.putCell(ix, iy, cf ? cf(u, v) : (c as number), af ? af(u, v) : (a as number));
            continue;
          }
          let ang = Math.atan2(dy, dx) - a0;
          ang -= Math.floor(ang / TAU) * TAU;
          if (ang > span) continue;
          const u = ang / span;
          const ww = wf(u);
          if (ww <= 0 || d < r - ww) continue;
          const v = (d - (r - ww)) / ww;
          this.putCell(ix, iy, cf ? cf(u, v) : (c as number), af ? af(u, v) : (a as number));
        }
        if (cutLo > cutHi) break;
      }
    }
  }

  /** Radialer Glow in den Lichtpuffer: k in der Mitte, 0 bei Radius r. */
  glow(x: number, y: number, r: number, c: number, k = 0.5): void {
    if (r < 1 || k <= 0.004 || !c) return;
    // Ab diesem Abstand ist der Beitrag <= 0.004 und wird ohnehin verworfen.
    const cutDist = 1 - Math.sqrt(0.004 / k);
    const dCut = cutDist * cutDist;
    const cx = Math.floor(x) + 0.5;
    const cy = Math.floor(y) + 0.5;
    const x0 = Math.floor(cx - r);
    const x1 = Math.ceil(cx + r);
    const y0 = Math.floor(cy - r);
    const y1 = Math.ceil(cy + r);
    const f = this.f;
    const ox = f.ox;
    const oy = f.oy;
    const w = f.w;
    const h = f.h;
    const L = f.light;
    const cr = c & 255;
    const cg = (c >>> 8) & 255;
    const cb = (c >>> 16) & 255;
    // Außerhalb des Puffers wird ohnehin nichts geschrieben.
    const sx0 = Math.max(x0, -ox);
    const sx1 = Math.min(x1, w - 1 - ox);
    const sy0 = Math.max(y0, -oy);
    const sy1 = Math.min(y1, h - 1 - oy);
    const extentMax = r * Math.sqrt(Math.max(0, dCut + 1e-12));
    const gx0 = Math.max(sx0, Math.floor(cx - extentMax - 1.5));
    const gx1 = Math.min(sx1, Math.ceil(cx + extentMax - 0.5));
    if (gx0 > gx1 || sy0 > sy1) return;
    ensureGlowSq(gx1 - gx0 + 1);
    for (let sx = gx0; sx <= gx1; sx++) {
      const dx = (sx + 0.5 - cx) / r;
      glowSq[sx - gx0] = dx * dx;
    }
    // Das additive Licht wird pro Zeile nur auf den Kreisbereich begrenzt.
    const dLim = dCut + 1e-12;
    const sq = glowSq;
    let dX0 = f.dirtyX0;
    let dY0 = f.dirtyY0;
    let dX1 = f.dirtyX1;
    let dY1 = f.dirtyY1;
    for (let sy = sy0; sy <= sy1; sy++) {
      const dy = (sy + 0.5 - cy) / r;
      const dy2 = dy * dy;
      if (dy2 > dLim) continue;
      // Zeilenweise auf den Kreisbereich begrenzen (mit einer Zelle Rand);
      // die exakte Prüfung d >= 1 und kk <= 0.004 bleibt in der Schleife.
      const extent = r * Math.sqrt(Math.max(0, dLim - dy2));
      const rx0 = Math.max(gx0, Math.floor(cx - extent - 1.5));
      const rx1 = Math.min(gx1, Math.ceil(cx + extent - 0.5));
      const py = sy + oy;
      const rowBase = py * w + ox;
      let firstSx = 0;
      let lastSx = 0;
      let anySx = false;
      for (let sx = rx0; sx <= rx1; sx++) {
        const d = sq[sx - gx0] + dy2;
        if (d > dLim) continue;
        const fall = 1 - Math.sqrt(d);
        const kk = fall * fall * k;
        if (kk <= 0.004) continue;
        const i = rowBase + sx;
        const d0 = L[i];
        const vr = (d0 & 255) + cr * kk;
        const vg = ((d0 >>> 8) & 255) + cg * kk;
        const vb = ((d0 >>> 16) & 255) + cb * kk;
        const rr = (vr > 255 ? 255 : vr) | 0;
        const gg = (vg > 255 ? 255 : vg) | 0;
        const bb = (vb > 255 ? 255 : vb) | 0;
        L[i] = ((255 << 24) | (bb << 16) | (gg << 8) | rr) >>> 0;
        if (!anySx) {
          firstSx = sx;
          anySx = true;
        }
        lastSx = sx;
      }
      if (anySx) {
        const x0d = firstSx + ox;
        const x1d = lastSx + ox;
        if (x0d < dX0) dX0 = x0d;
        if (x1d > dX1) dX1 = x1d;
        if (py < dY0) dY0 = py;
        if (py > dY1) dY1 = py;
      }
    }
    if (dX0 < f.dirtyX0) f.dirtyX0 = dX0;
    if (dX1 > f.dirtyX1) f.dirtyX1 = dX1;
    if (dY0 < f.dirtyY0) f.dirtyY0 = dY0;
    if (dY1 > f.dirtyY1) f.dirtyY1 = dY1;
  }

  glowLine(x0: number, y0: number, x1: number, y1: number, r: number, c: number, k = 0.5): void {
    if (r < 1 || k <= 0.004 || !c) return;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const l2 = dx * dx + dy * dy || 1e-9;
    const X0 = Math.floor(Math.min(x0, x1) - r);
    const X1 = Math.ceil(Math.max(x0, x1) + r);
    const Y0 = Math.floor(Math.min(y0, y1) - r);
    const Y1 = Math.ceil(Math.max(y0, y1) + r);
    const f = this.f;
    const ox = f.ox;
    const oy = f.oy;
    const w = f.w;
    const h = f.h;
    const sy0 = Math.max(Y0, -oy);
    const sy1 = Math.min(Y1, h - 1 - oy);
    const fx0 = Math.max(X0, -ox);
    const fx1 = Math.min(X1, w - 1 - ox);
    if (fx0 > fx1 || sy0 > sy1) return;
    // Nur Zellen innerhalb des wirksamen Radius (Beitrag > 0.004) besuchen.
    const cutDist = 1 - Math.sqrt(0.004 / k);
    const rEff = r * Math.min(1, cutDist + 1e-6);
    const rEff2 = rEff * rEff;
    const rLimit2 = (rEff * 1.000001) * (rEff * 1.000001);
    const length = Math.sqrt(l2);
    const bboxArea = (fx1 - fx0 + 1) * (sy1 - sy0 + 1);
    const useRows = bboxArea > (2 * rEff * length + Math.PI * rEff2) * 1.25;
    const L = f.light;
    const cr = c & 255;
    const cg = (c >>> 8) & 255;
    const cb = (c >>> 16) & 255;
    for (let sy = sy0; sy <= sy1; sy++) {
      const py = sy + 0.5;
      let sx0 = fx0;
      let sx1 = fx1;
      if (useRows) {
        if (!capsuleRowX(x0, y0, x1, y1, dx, dy, l2, length, rEff, rEff2, py)) continue;
        sx0 = Math.max(fx0, Math.floor(capsuleRange.min - 0.5) - 1);
        sx1 = Math.min(fx1, Math.ceil(capsuleRange.max - 0.5) + 1);
      }
      const fy = sy + oy;
      const rowBase = fy * w + ox;
      // Der y-Anteil der Projektion hängt nur von der Zeile ab.
      const rowY = (py - y0) * dy;
      let firstSx = 0;
      let lastSx = 0;
      let anySx = false;
      for (let sx = sx0; sx <= sx1; sx++) {
        const px = sx + 0.5;
        const rawU = ((px - x0) * dx + rowY) / l2;
        const u = rawU < 0 ? 0 : rawU > 1 ? 1 : rawU;
        const ex = x0 + dx * u - px;
        const ey = y0 + dy * u - py;
        const dist2 = ex * ex + ey * ey;
        if (dist2 > rLimit2) continue;
        const d = Math.sqrt(dist2) / r;
        if (d >= 1) continue;
        const fall = 1 - d;
        const kk = fall * fall * k;
        if (kk <= 0.004) continue;
        if (!anySx) {
          firstSx = sx;
          anySx = true;
        }
        lastSx = sx;
        const i = rowBase + sx;
        const d0 = L[i];
        const vr = (d0 & 255) + cr * kk;
        const vg = ((d0 >>> 8) & 255) + cg * kk;
        const vb = ((d0 >>> 16) & 255) + cb * kk;
        const rr = (vr > 255 ? 255 : vr) | 0;
        const gg = (vg > 255 ? 255 : vg) | 0;
        const bb = (vb > 255 ? 255 : vb) | 0;
        L[i] = ((255 << 24) | (bb << 16) | (gg << 8) | rr) >>> 0;
      }
      if (anySx) {
        const fx = firstSx + ox;
        const lx = lastSx + ox;
        if (fx < f.dirtyX0) f.dirtyX0 = fx;
        if (lx > f.dirtyX1) f.dirtyX1 = lx;
        if (fy < f.dirtyY0) f.dirtyY0 = fy;
        if (fy > f.dirtyY1) f.dirtyY1 = fy;
      }
    }
  }

  /** Vierstrahliger Stern mit Glow; arm = halbe Armlänge in Pixeln. */
  sparkle(x: number, y: number, arm: number, c: number, tip: number, k = 1): void {
    if (arm <= 0.3 || k <= 0.01) return;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const n = Math.ceil(arm);
    for (let d = -n; d <= n; d++) {
      const u = Math.abs(d) / Math.max(1, arm);
      if (u > 1) continue;
      const a = k * (1 - u * u);
      if (a <= 0.04) continue;
      const col = u < 0.4 ? tip : c;
      this.dot(ix + d, iy, col, a);
      this.dot(ix, iy + d, col, a);
    }
    if (arm > 2.4) {
      const dg = Math.floor(arm * 0.55);
      for (let d = 1; d <= dg; d++) {
        const a = k * (1 - (d / (arm * 0.65)) ** 2) * 0.7;
        this.dot(ix + d, iy + d, c, a);
        this.dot(ix - d, iy - d, c, a);
        this.dot(ix + d, iy - d, c, a);
        this.dot(ix - d, iy + d, c, a);
      }
    }
    this.px(ix, iy, tip);
    this.glow(ix + 0.5, iy + 0.5, 2 + arm * 2, tip, k * 0.32);
  }

  /** Achtstrahliger Blitz für kurze helle Höhepunkte. */
  flare(x: number, y: number, len: number, k: number, core: number, edge: number): void {
    if (len <= 0.5 || k <= 0.01) return;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const n = Math.ceil(len);
    for (let d = -n; d <= n; d++) {
      const u = Math.abs(d) / len;
      if (u > 1) continue;
      const a = k * (1 - u) * (1 - u);
      const col = u < 0.35 ? core : edge;
      this.dot(ix + d, iy, col, a);
      this.dot(ix, iy + d, col, a);
    }
    const nd = Math.ceil(len * 0.5);
    for (let d = -nd; d <= nd; d++) {
      const u = Math.abs(d) / Math.max(1, len * 0.5);
      if (u > 1) continue;
      const a = k * (1 - u) * (1 - u) * 0.75;
      this.dot(ix + d, iy + d, edge, a);
      this.dot(ix - d, iy + d, edge, a);
    }
    this.glow(ix + 0.5, iy + 0.5, Math.max(6, len * 0.9), edge, k * 0.45);
  }
}

/**
 * Normalisierungstabelle für reine Lichtpixel (Farbe 0): Die Division
 * `kanal / (max/255)` kostete pro Pixel drei Divisionen. Die Tabelle enthält
 * exakt dieselben, über Uint8ClampedArray gerundeten Bytes wie die Division.
 */
const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
let normTable: Uint8Array | null = null;
let lightAlphaTable: Uint8Array | null = null;

function ensureNormTables(): void {
  if (normTable && lightAlphaTable) return;
  const norm = new Uint8Array(256 * 256);
  const alpha = new Uint8Array(256);
  const scratch = new Uint8ClampedArray(1);
  for (let m = 1; m < 256; m++) {
    const na = m / 255;
    for (let c = 0; c < 256; c++) {
      scratch[0] = Math.min(255, c / na);
      norm[(m << 8) | c] = scratch[0];
    }
    scratch[0] = na * 255;
    alpha[m] = scratch[0];
  }
  normTable = norm;
  lightAlphaTable = alpha;
}

/**
 * Komposit aus Farbe + Licht (wie pixelfx `composite` über Transparenz).
 * Mit `tile` landet das beschriebene Rechteck kompakt in einem Puffer der
 * Größe `tile.w × sh` (statt im vollen Frame-Raster).
 */
function composite(f: PixelFrame, out: Uint8ClampedArray, tile?: { x0: number; y0: number; w: number }): void {
  const x0 = Math.max(0, f.dirtyX0);
  const y0 = Math.max(0, f.dirtyY0);
  const x1 = Math.min(f.w - 1, f.dirtyX1);
  const y1 = Math.min(f.h - 1, f.dirtyY1);
  if (x0 > x1 || y0 > y1) return;
  ensureNormTables();
  const norm = normTable!;
  const alphaByte = lightAlphaTable!;
  const out32 = LITTLE_ENDIAN ? new Uint32Array(out.buffer, out.byteOffset, out.byteLength >>> 2) : null;
  const w = f.w;
  const C = f.color;
  const L = f.light;
  if (out32) {
    // Häufigster Fall (Little-Endian-Browser): ein 32-Bit-Wert pro Pixel,
    // ohne Kanal-Zerlegung in ein Array.
    const o32 = out32;
    for (let y = y0; y <= y1; y++) {
      const row = y * w;
      const drow = tile ? (y - tile.y0) * tile.w - tile.x0 : row;
      for (let x = x0; x <= x1; x++) {
        const i = row + x;
        const o = drow + x;
        const c = C[i];
        const l = L[i] & 0xffffff;
        if (!l) {
          // Reine Farbe (oder leer): die ABGR-Packung ist bereits das RGBA-Bild.
          o32[o] = c;
          continue;
        }
        const lr = l & 255;
        const lg = (l >>> 8) & 255;
        const lb = (l >>> 16) & 255;
        if (!c) {
          // Nur Licht: Farbe 0, Alpha 0. Maximaler Kanal normiert auf 255.
          const m = lr > lg ? (lr > lb ? lr : lb) : lg > lb ? lg : lb;
          const base = m << 8;
          o32[o] =
            ((alphaByte[m] << 24) | (norm[base | lb] << 16) | (norm[base | lg] << 8) | norm[base | lr]) >>> 0;
          continue;
        }
        let r = c & 255;
        let g = (c >>> 8) & 255;
        let b = (c >>> 16) & 255;
        const a = c >>> 24;
        if (a === 255) {
          r = Math.min(255, r + lr);
          g = Math.min(255, g + lg);
          b = Math.min(255, b + lb);
          o32[o] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
          continue;
        }
        // Teildurchsichtige Farbe plus Licht: exakt die bisherige Formel.
        const pa = a / 255;
        const pr = r * pa + lr;
        const pg = g * pa + lg;
        const pb = b * pa + lb;
        const na = Math.min(1, Math.max(pa, Math.max(lr, lg, lb) / 255));
        const j = o * 4;
        out[j] = Math.min(255, pr / na);
        out[j + 1] = Math.min(255, pg / na);
        out[j + 2] = Math.min(255, pb / na);
        out[j + 3] = na * 255;
      }
    }
    return;
  }
  for (let y = y0; y <= y1; y++) {
    const row = y * w;
    const drow = tile ? (y - tile.y0) * tile.w - tile.x0 : row;
    for (let x = x0; x <= x1; x++) {
      const i = row + x;
      const o = drow + x;
      const c = C[i];
      const l = L[i] & 0xffffff;
      if (!l) {
        const j = o * 4;
        out[j] = c & 255;
        out[j + 1] = (c >>> 8) & 255;
        out[j + 2] = (c >>> 16) & 255;
        out[j + 3] = c >>> 24;
        continue;
      }
      const lr = l & 255;
      const lg = (l >>> 8) & 255;
      const lb = (l >>> 16) & 255;
      if (!c) {
        const m = lr > lg ? (lr > lb ? lr : lb) : lg > lb ? lg : lb;
        const base = m << 8;
        const j = o * 4;
        out[j] = norm[base | lr];
        out[j + 1] = norm[base | lg];
        out[j + 2] = norm[base | lb];
        out[j + 3] = alphaByte[m];
        continue;
      }
      let r = c & 255;
      let g = (c >>> 8) & 255;
      let b = (c >>> 16) & 255;
      let a = c >>> 24;
      if (a === 255) {
        r = Math.min(255, r + lr);
        g = Math.min(255, g + lg);
        b = Math.min(255, b + lb);
        const j = o * 4;
        out[j] = r;
        out[j + 1] = g;
        out[j + 2] = b;
        out[j + 3] = 255;
        continue;
      }
      const pa = a / 255;
      const pr = r * pa + lr;
      const pg = g * pa + lg;
      const pb = b * pa + lb;
      const na = Math.min(1, Math.max(pa, Math.max(lr, lg, lb) / 255));
      r = Math.min(255, pr / na);
      g = Math.min(255, pg / na);
      b = Math.min(255, pb / na);
      a = na * 255;
      const j = o * 4;
      out[j] = r;
      out[j + 1] = g;
      out[j + 2] = b;
      out[j + 3] = a;
    }
  }
}

interface CanvasEntry {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  img: ImageData;
}
/**
 * Kleine Zeichenflächen, die genau so groß sind wie das beschriebene
 * Rechteck des Frames. Ein Upload eines 420×400-Canvas kostete im Browser
 * ~0,5 ms – unabhängig davon, wie viel davon beschrieben war. Eine Fläche in
 * Rechteckgröße kostet ~0,05 ms.
 */
const tileCache = new Map<string, CanvasEntry>();
const TILE_CACHE_MAX = 128;

/** Fertig zusammengesetzter Frame; gleiche AoE-Einschläge teilen sich einen Eintrag. */
interface CachedFrame {
  data: Uint8ClampedArray;
  canvas?: HTMLCanvasElement;
}
const frameCache = new Map<string, CachedFrame>();
const FRAME_CACHE_MAX = 40;

/**
 * Zeichnet einen Frame an den Ankerpunkt (ax, ay) in Arena-Koordinaten.
 * Jeder Frame-Pixel wird zu einem `scale × scale`-Block (2 px im Spiel).
 * Im Browser läuft das über ein kleines Offscreen-Canvas; in Node-Tests
 * (ohne DOM) werden die Pixel als Zeilenläufe mit fillRect gesetzt.
 * Mit `cacheKey` wird der zusammengesetzte Frame wiederverwendet, solange
 * Inhalt (gleiche Zeitstufe) und Frame-Aufbau gleich bleiben.
 *
 * Zusammengesetzt und geblitzt wird nur das umschließende Rechteck der
 * beschriebenen Pixel (`dirtyX0..dirtyY1`). Ein leerer Frame kostet nichts.
 */
export function blitPixelFrame(
  ctx: CanvasRenderingContext2D,
  f: PixelFrame,
  ax: number,
  ay: number,
  scale = 2,
  cacheKey?: string,
): void {
  const w = f.w;
  const h = f.h;
  const x0 = Math.max(0, f.dirtyX0);
  const y0 = Math.max(0, f.dirtyY0);
  const x1 = Math.min(w - 1, f.dirtyX1);
  const y1 = Math.min(h - 1, f.dirtyY1);
  if (x0 > x1 || y0 > y1) return;
  const dx = Math.round(ax - f.ox * scale);
  const dy = Math.round(ay - f.oy * scale);
  let cached: CachedFrame | undefined;
  if (cacheKey) {
    const key = `${cacheKey}|${w}x${h}|${f.ox},${f.oy}`;
    cached = frameCache.get(key);
    if (cached) {
      // Kürzlich benutzt: ans Ende der Map rücken (LRU).
      frameCache.delete(key);
      frameCache.set(key, cached);
    } else {
      const data = new Uint8ClampedArray(w * h * 4);
      composite(f, data);
      cached = { data };
      frameCache.set(key, cached);
      if (frameCache.size > FRAME_CACHE_MAX) {
        const oldest = frameCache.keys().next().value;
        if (oldest !== undefined) frameCache.delete(oldest);
      }
    }
  }
  if (typeof document !== 'undefined') {
    const prev = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    if (cached) {
      if (!cached.canvas) {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const octx = canvas.getContext('2d');
        if (!octx) {
          ctx.imageSmoothingEnabled = prev;
          return;
        }
        const img = octx.createImageData(w, h);
        img.data.set(cached.data);
        octx.putImageData(img, 0, 0);
        cached.canvas = canvas;
      }
      ctx.drawImage(cached.canvas, dx, dy, w * scale, h * scale);
      ctx.imageSmoothingEnabled = prev;
      return;
    }
    const sw = x1 - x0 + 1;
    const sh = y1 - y0 + 1;
    // Flächen in 32-px-Stufen: benachbarte Rechteckgrößen teilen sich eine
    // Fläche, damit der Cache bei wachsenden Effektrahmen nicht ständig neu
    // angelegte Canvases braucht.
    const bw = (sw + 31) & ~31;
    const bh = (sh + 31) & ~31;
    const key = `${bw}x${bh}`;
    let entry = tileCache.get(key);
    if (entry) {
      // Kürzlich benutzt: ans Ende der Map rücken (LRU).
      tileCache.delete(key);
      tileCache.set(key, entry);
    } else {
      const canvas = document.createElement('canvas');
      canvas.width = bw;
      canvas.height = bh;
      const octx = canvas.getContext('2d');
      if (!octx) {
        ctx.imageSmoothingEnabled = prev;
        return;
      }
      entry = { canvas, ctx: octx, img: octx.createImageData(bw, bh) };
      tileCache.set(key, entry);
      if (tileCache.size > TILE_CACHE_MAX) {
        const oldest = tileCache.keys().next().value;
        if (oldest !== undefined) tileCache.delete(oldest);
      }
    }
    composite(f, entry.img.data, { x0, y0, w: bw });
    entry.ctx.putImageData(entry.img, 0, 0, 0, 0, sw, sh);
    ctx.drawImage(entry.canvas, 0, 0, sw, sh, dx + x0 * scale, dy + y0 * scale, sw * scale, sh * scale);
    ctx.imageSmoothingEnabled = prev;
    return;
  }
  // Node-Fallback: gleiche RGBA-Läufe als Blöcke zeichnen.
  const data = cached ? cached.data : new Uint8ClampedArray(w * h * 4);
  if (!cached) composite(f, data);
  for (let y = y0; y <= y1; y++) {
    let x = x0;
    while (x <= x1) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      if (a === 0) {
        x++;
        continue;
      }
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      let x2 = x + 1;
      while (x2 <= x1) {
        const j = (y * w + x2) * 4;
        if (data[j] !== r || data[j + 1] !== g || data[j + 2] !== b || data[j + 3] !== a) break;
        x2++;
      }
      ctx.fillStyle = `rgba(${r},${g},${b},${(a / 255).toFixed(3)})`;
      ctx.fillRect(dx + x * scale, dy + y * scale, (x2 - x) * scale, scale);
      x = x2;
    }
  }
}
