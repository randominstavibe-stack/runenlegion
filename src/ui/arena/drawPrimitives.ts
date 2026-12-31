/** Vollwinkel für Kreise, Ellipsen und Rotationshilfen. */
export const TAU = Math.PI * 2;

export function withAlpha(hex: string, alpha: number): string {
  const n = hex.replace('#', '');
  const r = parseInt(n.slice(0, 2), 16);
  const g = parseInt(n.slice(2, 4), 16);
  const b = parseInt(n.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function pxBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  alpha = 1,
) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
}

/** Gefüllte Kreisscheibe aus gesetzten Blöcken. */
export function pixelDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  cell: number,
  color: string,
  alpha = 1,
) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  const n = Math.ceil(radius / cell);
  const r2 = radius * radius;
  for (let j = -n; j <= n; j++) {
    const dy = (j + 0.5) * cell;
    const dy2 = dy * dy;
    // Zusammenhängende Zellen einer Zeile als einen Balken füllen: dieselbe
    // Blockform, aber deutlich weniger Canvas-Aufrufe pro Scheibe.
    let runStart = 0;
    let runLast = 0;
    let run = false;
    for (let i = -n; i <= n; i++) {
      const dx = (i + 0.5) * cell;
      if (dx * dx + dy2 <= r2) {
        const x = cx + i * cell;
        if (!run) {
          run = true;
          runStart = x;
        }
        runLast = x;
      } else if (run) {
        ctx.fillRect(runStart, cy + j * cell, runLast - runStart + cell, cell);
        run = false;
      }
    }
    if (run) ctx.fillRect(runStart, cy + j * cell, runLast - runStart + cell, cell);
  }
  ctx.globalAlpha = 1;
}

/** Blockring – gleiche Rasterform wie `pixelDisc`, nur als Kante. */
export function pixelRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  cell: number,
  thickness: number,
  color: string,
  alpha = 1,
) {
  if (alpha <= 0.01 || radius <= thickness) return;
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.fillStyle = color;
  const n = Math.ceil(radius / cell);
  const inner = radius - thickness;
  for (let j = -n; j <= n; j++) {
    const dy = (j + 0.5) * cell;
    const dy2 = dy * dy;
    let runStart = 0;
    let runLast = 0;
    let run = false;
    for (let i = -n; i <= n; i++) {
      const dx = (i + 0.5) * cell;
      const d = Math.sqrt(dx * dx + dy2);
      if (d <= radius && d >= inner) {
        const x = cx + i * cell;
        if (!run) {
          run = true;
          runStart = x;
        }
        runLast = x;
      } else if (run) {
        ctx.fillRect(runStart, cy + j * cell, runLast - runStart + cell, cell);
        run = false;
      }
    }
    if (run) ctx.fillRect(runStart, cy + j * cell, runLast - runStart + cell, cell);
  }
  ctx.globalAlpha = 1;
}

/** Stabile Pseudo-Zufallszahl für zuckende Effekte (Blitz). */
export function hash01(n: number): number {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}
