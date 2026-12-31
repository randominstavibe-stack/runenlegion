/**
 * Gemeinsame FX-Bausteine: Flächen, Ringe, Blitze und Glyphen.
 *
 * Die Formen arbeiten ausschließlich auf dem Canvas und kennen keinen
 * Kampfzustand. Ultimaten, Bühnen und VFX-Rezepte teilen sie, damit dieselbe
 * Bildsprache überall gleich bleibt.
 */
import { hash01, pxBlock } from './drawPrimitives';

export interface UltStyle {
  edge: string;
  dark: string;
  mid: string;
  light: string;
  accent: string;
}

/** Ellipsenring als durchgehendes Blockband (zeilenweise gefüllt, keine Lücken). */
export function ultRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  cell: number,
  color: string,
  alpha: number,
  thickness = 2,
) {
  if (alpha <= 0.01 || rx < 3 || ry < 1) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  const pad = thickness * cell;
  const irx = Math.max(1, rx - pad);
  const iry = Math.max(0.5, ry - pad);
  const nj = Math.max(1, Math.round(ry / cell));
  for (let j = -nj; j <= nj; j++) {
    const yy = j * cell;
    const outer = rx * Math.sqrt(Math.max(0, 1 - (yy / ry) ** 2));
    const inner = irx * Math.sqrt(Math.max(0, 1 - (yy / iry) ** 2));
    const rowY = cy + yy - cell / 2;
    // Jede Seite ist eine zusammenhängende Blockreihe; ein Balken pro Seite
    // statt eines Aufrufs je Block.
    let first = cx + Math.round(-outer);
    let last = first;
    let count = 0;
    for (let x = -outer; x <= -inner; x += cell) {
      const rx0 = cx + Math.round(x);
      if (count === 0) first = rx0;
      else if (rx0 !== last + cell) {
        ctx.fillRect(first, rowY, last - first + cell, cell);
        first = rx0;
      }
      last = rx0;
      count++;
    }
    if (count) ctx.fillRect(first, rowY, last - first + cell, cell);
    first = 0;
    last = 0;
    count = 0;
    for (let x = inner; x <= outer; x += cell) {
      const rx0 = cx + Math.round(x);
      if (count === 0) first = rx0;
      else if (rx0 !== last + cell) {
        ctx.fillRect(first, rowY, last - first + cell, cell);
        first = rx0;
      }
      last = rx0;
      count++;
    }
    if (count) ctx.fillRect(first, rowY, last - first + cell, cell);
  }
  ctx.globalAlpha = 1;
}

/** Gezackte Blocklinie (Risse, Strahlen, Klingenbahnen). */
export function ultBolt(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  seed: number,
  color: string,
  alpha: number,
  cell = 5,
) {
  if (alpha <= 0.01) return;
  const steps = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / (cell * 0.75)));
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const jitter = (hash01(seed + i * 3.7) - 0.5) * cell * 2.2;
    const x = x0 + (x1 - x0) * p - (y1 - y0) * 0.06 * jitter;
    const y = y0 + (y1 - y0) * p + (x1 - x0) * 0.06 * jitter;
    const bx = Math.round(x / cell) * cell;
    const by = Math.round(y / cell) * cell;
    pxBlock(ctx, bx, by, cell, cell, i % 5 === 0 ? '#ffffff' : color, alpha);
    if (i % 2 === 0) pxBlock(ctx, bx + cell, by, cell, cell, color, alpha * 0.55);
  }
}

/** Raute als Schild-/Runenglyphe. */
export function ultGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  style: UltStyle,
  alpha: number,
  hollow = false,
  cell = 5,
) {
  if (alpha <= 0.01) return;
  const r = Math.max(1, Math.round(size / cell));
  for (let i = -r; i <= r; i++) {
    for (let j = -r; j <= r; j++) {
      const d = Math.abs(i) + Math.abs(j);
      if (d > r) continue;
      const edge = d === r;
      if (hollow && !edge) continue;
      const color = edge ? style.dark : d === 0 ? style.light : style.mid;
      pxBlock(ctx, cx + i * cell - cell / 2, cy + j * cell - cell / 2, cell, cell, color, alpha);
    }
  }
}

export function vfxArcRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  accent: string,
  alpha: number,
  thickness = 1,
) {
  for (let ring = 0; ring < thickness; ring++) {
    ultRing(ctx, x, y, radius + ring * 4, radius * 0.34 + ring * 1.4, 4, ring % 2 ? accent : color, alpha * (1 - ring * 0.3), 1);
  }
}

/** Gefüllte Pixel-Ellipse (Bodenflächen, Portale). */
export function ultFill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  cell: number,
  color: string,
  alpha: number,
) {
  if (alpha <= 0.01 || rx < 2 || ry < 1) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  const nj = Math.max(1, Math.round(ry / cell));
  for (let j = -nj; j <= nj; j++) {
    const w = rx * Math.sqrt(Math.max(0, 1 - (j / nj) ** 2));
    const rowY = cy + j * cell - cell / 2;
    let first = 0;
    let last = 0;
    let count = 0;
    for (let i = -w; i <= w; i += cell) {
      const x = cx + i - cell / 2;
      if (count === 0) first = x;
      else if (Math.abs(x - (last + cell)) > 1e-6) {
        ctx.fillRect(first, rowY, last - first + cell, cell);
        first = x;
      }
      last = x;
      count++;
    }
    if (count) ctx.fillRect(first, rowY, last - first + cell, cell);
  }
  ctx.globalAlpha = 1;
}

/** Vierstrahliger Stern mit Kontur. */
export function ultStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  style: UltStyle,
  alpha: number,
  cell = 5,
) {
  if (alpha <= 0.01) return;
  const n = Math.max(1, Math.round(r / cell));
  for (let i = -n; i <= n; i++) {
    const taper = 1 - Math.abs(i) / (n + 1);
    const size = Math.max(cell, cell * 2 * taper);
    const edge = Math.abs(i) === n;
    pxBlock(ctx, cx + i * cell - size / 2, cy - size / 2, size, size, edge ? style.dark : style.mid, alpha);
    pxBlock(ctx, cx - size / 2, cy + i * cell - size / 2, size, size, edge ? style.dark : style.mid, alpha);
  }
  pxBlock(ctx, cx - cell, cy - cell, cell * 2, cell * 2, style.light, Math.min(1, alpha * 1.2));
}
