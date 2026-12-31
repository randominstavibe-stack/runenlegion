/**
 * Exakter Vergleich der beschleunigten Pixel-Primitive gegen einfache
 * Referenzimplementierungen.
 *
 * Die beschleunigten Pfade in `pixelfx.ts` und `classFx/kit.ts` (beam, glow,
 * glowLine, arc, ellipseRing) dürfen das Bild nicht verändern. Hier laufen
 * beide Fassungen auf identischen Zufallsgrößen; verglichen werden Farbpuffer,
 * Lichtpuffer und der gemeldete Dirty-Bereich. Jede Abweichung ist ein Fehler.
 */
import { frameFor, PixelPainter, hex, clamp, TAU } from '../../src/ui/arena/pixelfx';
import { ellipseRing } from '../../src/ui/arena/classFx/kit';

export interface PrimitiveCheckResult {
  total: number;
  failed: number;
  failures: string[];
}

function snapshot(f: ReturnType<typeof frameFor>) {
  return {
    color: Array.from(f.color),
    light: Array.from(f.light),
    dirty: [f.dirtyX0, f.dirtyY0, f.dirtyX1, f.dirtyY1],
  };
}

function addRef(p: PixelPainter, sx: number, sy: number, c: number, k: number) {
  if (!c || k <= 0.004) return;
  const f = (p as unknown as { f: { ox: number; oy: number; w: number; h: number; dirtyX0: number; dirtyX1: number; dirtyY0: number; dirtyY1: number; light: Uint32Array } }).f;
  const x = sx + f.ox;
  const y = sy + f.oy;
  if (x < 0 || y < 0 || x >= f.w || y >= f.h) return;
  if (x < f.dirtyX0) f.dirtyX0 = x;
  if (x > f.dirtyX1) f.dirtyX1 = x;
  if (y < f.dirtyY0) f.dirtyY0 = y;
  if (y > f.dirtyY1) f.dirtyY1 = y;
  const i = y * f.w + x;
  const d = f.light[i];
  const r = Math.min(255, (d & 255) + (c & 255) * k) | 0;
  const g = Math.min(255, ((d >>> 8) & 255) + ((c >>> 8) & 255) * k) | 0;
  const b = Math.min(255, ((d >>> 16) & 255) + ((c >>> 16) & 255) * k) | 0;
  f.light[i] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

function refBeam(
  p: PixelPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  c: number | ((u: number, v: number) => number),
  a: number | ((u: number, v: number) => number) = 1,
) {
  const r = width / 2;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy || 1e-9;
  const cc = (u: number, v: number) => (typeof c === 'function' ? c(u, v) : c);
  const aa = (u: number, v: number) => (typeof a === 'function' ? a(u, v) : a);
  p.shade(
    Math.min(x0, x1) - r,
    Math.min(y0, y1) - r,
    Math.max(x0, x1) + r,
    Math.max(y0, y1) + r,
    (x, y, o) => {
      const raw = ((x - x0) * dx + (y - y0) * dy) / l2;
      const u = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const px = x0 + dx * u - x;
      const py = y0 + dy * u - y;
      const d = px * px + py * py;
      if (d > r * r) return;
      const v = Math.sqrt(d) / r;
      o.c = cc(u, v);
      o.a = aa(u, v);
    },
  );
}

function refGlow(p: PixelPainter, x: number, y: number, r: number, c: number, k = 0.5) {
  if (r < 1 || k <= 0.004) return;
  const cx = Math.floor(x) + 0.5;
  const cy = Math.floor(y) + 0.5;
  const x0 = Math.floor(cx - r);
  const x1 = Math.ceil(cx + r);
  const y0 = Math.floor(cy - r);
  const y1 = Math.ceil(cy + r);
  for (let sy = y0; sy <= y1; sy++) {
    const dy = (sy + 0.5 - cy) / r;
    for (let sx = x0; sx <= x1; sx++) {
      const dx = (sx + 0.5 - cx) / r;
      const d = dx * dx + dy * dy;
      if (d >= 1) continue;
      const f = 1 - Math.sqrt(d);
      addRef(p, sx, sy, c, f * f * k);
    }
  }
}

function refGlowLine(
  p: PixelPainter,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  c: number,
  k = 0.5,
) {
  if (r < 1 || k <= 0.004) return;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const l2 = dx * dx + dy * dy || 1e-9;
  const X0 = Math.floor(Math.min(x0, x1) - r);
  const X1 = Math.ceil(Math.max(x0, x1) + r);
  const Y0 = Math.floor(Math.min(y0, y1) - r);
  const Y1 = Math.ceil(Math.max(y0, y1) + r);
  for (let sy = Y0; sy <= Y1; sy++) {
    for (let sx = X0; sx <= X1; sx++) {
      const px = sx + 0.5;
      const py = sy + 0.5;
      const u = clamp(((px - x0) * dx + (py - y0) * dy) / l2);
      const ex = x0 + dx * u - px;
      const ey = y0 + dy * u - py;
      const d = Math.sqrt(ex * ex + ey * ey) / r;
      if (d >= 1) continue;
      const f = 1 - d;
      addRef(p, sx, sy, c, f * f * k);
    }
  }
}

function refEllipseRing(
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
) {
  if (rx <= 0.5 || ry <= 0.5 || alpha <= 0.01) return;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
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
    const dlt = e2 - 1;
    const gx = lx / (rx * rx);
    const gy = ly / (ry * ry);
    if (dlt * dlt > thick * thick * (gx * gx + gy * gy) * 1.000001 + 1e-9) return;
    const grad = 2 * Math.hypot(gx, gy);
    const dist = grad > 1e-4 ? Math.abs(dlt) / grad : 99;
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

function refArc(
  p: PixelPainter,
  cx: number,
  cy: number,
  r: number,
  w: number | ((u: number) => number),
  a0: number,
  a1: number,
  c: number | ((u: number, v: number) => number),
  a: number | ((u: number, v: number) => number) = 1,
) {
  const span = a1 - a0;
  const wf = typeof w === 'function' ? w : null;
  const cc = (u: number, v: number) => (typeof c === 'function' ? c(u, v) : c);
  const aa = (u: number, v: number) => (typeof a === 'function' ? a(u, v) : a);
  p.shade(cx - r, cy - r, cx + r, cy + r, (x, y, o) => {
    const dx = x - cx;
    const dy = y - cy;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > r) return;
    let ang = Math.atan2(dy, dx) - a0;
    ang -= Math.floor(ang / TAU) * TAU;
    if (ang > span) return;
    const u = ang / span;
    const ww = wf ? wf(u) : (w as number);
    if (ww <= 0 || d < r - ww) return;
    const v = (d - (r - ww)) / ww;
    o.c = cc(u, v);
    o.a = aa(u, v);
  });
}

export function runPrimitiveChecks(rounds = 30): PrimitiveCheckResult {
  const W = 420;
  const H = 420;
  const grid = frameFor(W, H, 210, 300);
  const pal = [hex('#ffcc88'), hex('#4a3a9e'), hex('#ffffff')];
  let total = 0;
  const failures: string[] = [];

  function check(name: string, runCur: (p: PixelPainter) => void, runRef: (p: PixelPainter) => void) {
    total++;
    grid.dirtyX0 = W;
    grid.dirtyY0 = H;
    grid.dirtyX1 = -1;
    grid.dirtyY1 = -1;
    grid.color.fill(0);
    grid.light.fill(0);
    runCur(new PixelPainter(grid));
    const cur = snapshot(grid);
    grid.dirtyX0 = W;
    grid.dirtyY0 = H;
    grid.dirtyX1 = -1;
    grid.dirtyY1 = -1;
    grid.color.fill(0);
    grid.light.fill(0);
    runRef(new PixelPainter(grid));
    const ref = snapshot(grid);
    let cdiff = 0;
    let ldiff = 0;
    let first = '';
    for (let i = 0; i < cur.color.length; i++) {
      if (cur.color[i] !== ref.color[i]) {
        cdiff++;
        if (!first) {
          first = `color@${i % W},${Math.floor(i / W)} cur=${cur.color[i].toString(16)} ref=${ref.color[i].toString(16)}`;
        }
      }
      if (cur.light[i] !== ref.light[i]) {
        ldiff++;
        if (!first) {
          first = `light@${i % W},${Math.floor(i / W)} cur=${cur.light[i].toString(16)} ref=${ref.light[i].toString(16)}`;
        }
      }
    }
    const dirtyDiff = cur.dirty.join() !== ref.dirty.join();
    if (cdiff || ldiff || dirtyDiff) {
      failures.push(`${name}: color=${cdiff} light=${ldiff} dirty=${dirtyDiff ? `${cur.dirty.join('|')} != ${ref.dirty.join('|')}` : 'ok'} ${first}`);
    }
  }

  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };

  for (let t = 0; t < rounds; t++) {
    const x0 = rnd() * 200 - 100;
    const y0 = rnd() * 150 - 60;
    const x1 = rnd() * 260 - 130;
    const y1 = rnd() * 200 - 100;
    const width = 1 + rnd() * 20;
    const ci = t % 3;
    check(`beam${t}`, (p) => p.beam(x0, y0, x1, y1, width, pal[ci], 0.7), (p) => refBeam(p, x0, y0, x1, y1, width, pal[ci], 0.7));
    check(
      `beamfn${t}`,
      (p) => p.beam(x0, y0, x1, y1, width, (u, v) => (v < 0.4 ? pal[0] : pal[1]), (u, v) => 0.6 * (1 - v)),
      (p) => refBeam(p, x0, y0, x1, y1, width, (u, v) => (v < 0.4 ? pal[0] : pal[1]), (u, v) => 0.6 * (1 - v)),
    );
    const gx = rnd() * 100 - 50;
    const gy = rnd() * 80 - 20;
    const gr = 5 + rnd() * 70;
    const gk = 0.01 + rnd() * 1.2;
    check(`glow${t}`, (p) => p.glow(gx, gy, gr, pal[ci], gk), (p) => refGlow(p, gx, gy, gr, pal[ci], gk));
    check(`glowline${t}`, (p) => p.glowLine(x0, y0, x1, y1, gr, pal[ci], gk), (p) => refGlowLine(p, x0, y0, x1, y1, gr, pal[ci], gk));
    const rx = 5 + rnd() * 130;
    const ry = 3 + rnd() * 70;
    const thick = 0.8 + rnd() * 8;
    const rot = rnd() * 3;
    const alpha = 0.1 + rnd() * 0.9;
    check(`ring${t}`, (p) => ellipseRing(p, gx, gy, rx, ry, thick, pal[ci], alpha, rot), (p) => refEllipseRing(p, gx, gy, rx, ry, thick, pal[ci], alpha, rot));
    check(
      `ringArc${t}`,
      (p) => ellipseRing(p, gx, gy, rx, ry, thick, pal[ci], alpha, rot, 0.4, 2.4),
      (p) => refEllipseRing(p, gx, gy, rx, ry, thick, pal[ci], alpha, rot, 0.4, 2.4),
    );
    const ar = 10 + rnd() * 80;
    const aw = 1 + rnd() * 12;
    check(`arc${t}`, (p) => p.arc(gx, gy, ar, aw, 0.3, 2.5, pal[ci], 0.7), (p) => refArc(p, gx, gy, ar, aw, 0.3, 2.5, pal[ci], 0.7));
    check(
      `arcfn${t}`,
      (p) => p.arc(gx, gy, ar, (u) => 2 + 4 * u, 0.3, 2.5, () => pal[ci], (u, v) => 0.8 * (1 - v)),
      (p) => refArc(p, gx, gy, ar, (u) => 2 + 4 * u, 0.3, 2.5, () => pal[ci], (u, v) => 0.8 * (1 - v)),
    );
  }

  return { total, failed: failures.length, failures };
}
