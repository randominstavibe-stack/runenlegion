/**
 * Kontaktbögen für die neuen Magier-T3-Effekte.
 * Aufruf: npx esbuild tools/mage-t3-preview.ts --bundle --platform=node --format=cjs --outfile=artifacts/mage-t3-preview.cjs --external:@napi-rs/canvas && node artifacts/mage-t3-preview.cjs
 */
import { createCanvas, type Canvas, type SKRSContext2D } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import {
  drawMageT3Cast,
  drawMageT3Impact,
  drawMageT3UltStage,
  drawPrismProjectile,
} from '../src/ui/arena/mageT3Fx';
import type { ArenaFx, ArenaProjectileView } from '../src/ui/arena/timeline';

/** PIXEL_BLIT=browser lenkt blitPixelFrame über den Offscreen-Canvas-Pfad (wie im Browser). */
const BROWSER_BLIT = process.env.PIXEL_BLIT === 'browser';
if (BROWSER_BLIT) {
  (globalThis as unknown as { document?: unknown }).document = { createElement: () => createCanvas(1, 1) };
}
const OUT = BROWSER_BLIT ? 'artifacts/mage-t3/browser' : 'artifacts/mage-t3';
mkdirSync(OUT, { recursive: true });

function paintScene(ctx: SKRSContext2D, w: number, h: number, groundY: number, label: string): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#0b1018');
  g.addColorStop(0.55, '#121a26');
  g.addColorStop(1, '#0a0d14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // weicher Lichtkegel über dem Boden
  const rg = ctx.createRadialGradient(w / 2, groundY - 70, 10, w / 2, groundY - 70, w * 0.6);
  rg.addColorStop(0, 'rgba(70, 86, 130, 0.24)');
  rg.addColorStop(1, 'rgba(20, 26, 40, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, w, h);
  // Boden
  ctx.fillStyle = '#18202c';
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = '#2a3648';
  ctx.fillRect(0, groundY, w, 2);
  // Bodenmarkierungen
  ctx.fillStyle = 'rgba(120, 140, 180, 0.10)';
  for (let x = 20; x < w; x += 46) ctx.fillRect(x, groundY + 12, 22, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, groundY + 40, w, 2);
  // Label
  ctx.font = 'bold 16px sans-serif';
  ctx.fillStyle = 'rgba(220, 230, 255, 0.85)';
  ctx.fillText(label, 14, 24);
}

/** Einfache dunkle Silhouette als Maßstab und Lesbarkeitsprobe. */
function figure(ctx: SKRSContext2D, x: number, feetY: number, kind: 'mage' | 'enemy'): void {
  ctx.save();
  ctx.translate(x, feetY);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 22, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kind === 'mage' ? '#211a36' : '#2a1f24';
  ctx.strokeStyle = kind === 'mage' ? '#55488a' : '#6a4c4f';
  ctx.lineWidth = 1.5;
  // Robe / Körper
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.lineTo(-10, -46);
  ctx.lineTo(-7, -62);
  ctx.lineTo(7, -62);
  ctx.lineTo(10, -46);
  ctx.lineTo(16, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Kopf
  ctx.beginPath();
  ctx.arc(0, -72, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (kind === 'mage') {
    // Stab mit Runenspitze
    ctx.strokeStyle = '#6d5ca8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(16, -4);
    ctx.lineTo(20, -86);
    ctx.stroke();
    ctx.fillStyle = '#8a78d8';
    ctx.beginPath();
    ctx.moveTo(20, -98);
    ctx.lineTo(26, -90);
    ctx.lineTo(20, -82);
    ctx.lineTo(14, -90);
    ctx.closePath();
    ctx.fill();
  } else {
    // Waffe
    ctx.strokeStyle = '#7a5a56';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, -34);
    ctx.lineTo(-26, -70);
    ctx.stroke();
  }
  ctx.restore();
}

type Tile = { canvas: Canvas };

function sheet(tiles: Tile[], cols: number, path: string, scale = 1): void {
  const tw = tiles[0].canvas.width;
  const th = tiles[0].canvas.height;
  const gap = 8;
  const rows = Math.ceil(tiles.length / cols);
  const sw = Math.round((cols * tw + (cols - 1) * gap) * scale);
  const sh = Math.round((rows * th + (rows - 1) * gap) * scale);
  const out = createCanvas(sw, sh);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#05060a';
  ctx.fillRect(0, 0, sw, sh);
  ctx.imageSmoothingEnabled = true;
  for (let i = 0; i < tiles.length; i++) {
    const tx = (i % cols) * (tw + gap);
    const ty = Math.floor(i / cols) * (th + gap);
    ctx.drawImage(tiles[i].canvas, tx * scale, ty * scale, tw * scale, th * scale);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx * scale + 0.5, ty * scale + 0.5, tw * scale - 1, th * scale - 1);
  }
  writeFileSync(path, out.toBuffer('image/png'));
  console.log('geschrieben:', path, `${sw}x${sh}`);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ── Cast-Bögen ──────────────────────────────────────────────────────────────
function castSheet(id: string, name: string, times: number[]): void {
  const cols = 3;
  const W = 560;
  const H = 420;
  const groundY = 350;
  const tiles: Tile[] = times.map((ms) => {
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d');
    paintScene(ctx, W, H, groundY, `${name} · Wirken · ${ms} ms`);
    figure(ctx, 180, groundY, 'mage');
    figure(ctx, 470, groundY, 'enemy');
    const fx: ArenaFx = { id: 'preview', kind: 'cast', x: 180, y: groundY, toX: 470, toY: groundY, abilityId: id, age: ms };
    drawMageT3Cast(ctx, fx);
    return { canvas: c };
  });
  sheet(tiles, cols, `${OUT}/cast-${name}.png`);
}

function impactSheet(id: string, name: string, times: number[], groundY = 356, W = 560, H = 430): void {
  const cols = 4;
  const tiles: Tile[] = times.map((ms) => {
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d');
    paintScene(ctx, W, H, groundY, `${name} · Einschlag · ${ms} ms`);
    figure(ctx, W / 2, groundY, 'enemy');
    figure(ctx, W / 2 - 130, groundY, 'mage');
    const fx: ArenaFx = { id: 'preview', kind: 'impact', x: W / 2, y: groundY, toX: W / 2, toY: groundY, abilityId: id, age: ms };
    drawMageT3Impact(ctx, fx);
    return { canvas: c };
  });
  sheet(tiles, cols, `${OUT}/impact-${name}.png`);
}

// ── Ultimate-Bühne ──────────────────────────────────────────────────────────
function stageSheet(): void {
  const W = 660;
  const H = 580;
  const groundY = 382;
  const ts = [0, 0.04, 0.09, 0.14, 0.18, 0.23, 0.31, 0.42, 0.55, 0.7, 0.84, 0.96];
  const tiles: Tile[] = ts.map((t) => {
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d');
    paintScene(ctx, W, H, groundY, `Ereignishorizont · Bühne · t=${t.toFixed(2)} (${Math.round(t * 1900)} ms)`);
    figure(ctx, 150, groundY, 'mage');
    figure(ctx, 335, groundY, 'enemy');
    figure(ctx, 430, groundY, 'enemy');
    const fx: ArenaFx = {
      id: 'preview',
      kind: 'ultimate',
      x: 150,
      y: groundY - 2,
      toX: 340,
      toY: groundY - 2,
      abilityId: 'ult_mage_3',
      age: t * 1900,
      strong: true,
    };
    drawMageT3UltStage(ctx, fx, t);
    return { canvas: c };
  });
  sheet(tiles, 3, `${OUT}/ult-stage.png`, 0.62);
}

// ── Grundangriff-Projektil ──────────────────────────────────────────────────
function projectileSheet(): void {
  const W = 420;
  const H = 260;
  const groundY = 218;
  const ps = [0.08, 0.25, 0.42, 0.58, 0.75, 0.92];
  const tiles: Tile[] = ps.map((p) => {
    const c = createCanvas(W, H);
    const ctx = c.getContext('2d');
    paintScene(ctx, W, H, groundY, `Splitterstrahl · Prisma-Projektil · ${Math.round(p * 100)} %`);
    figure(ctx, 60, groundY, 'mage');
    figure(ctx, 350, groundY, 'enemy');
    const x0 = 84;
    const y0 = groundY - 62;
    const x1 = 336;
    const y1 = groundY - 50;
    const pr: ArenaProjectileView = {
      uid: 'p',
      kind: 'prism',
      sourceUid: 'mage-preview',
      targetUid: 'enemy-preview',
      t0: 0,
      t1: 100,
      x0,
      y0,
      x1,
      y1,
      x: x0 + (x1 - x0) * p,
      y: y0 + (y1 - y0) * p,
      progress: clamp01(p),
    };
    drawPrismProjectile(ctx, pr);
    return { canvas: c };
  });
  sheet(tiles, 3, `${OUT}/basic-prism.png`);
}

castSheet('m3_prismcage', 'Prismenkerker', [0, 70, 140, 190, 230, 300]);
castSheet('m3_conjunction', 'Konjunktion', [0, 80, 160, 210, 260, 340]);
castSheet('m3_cometlance', 'Kometenlanze', [0, 40, 90, 130, 170, 210]);
impactSheet('m3_prismcage', 'Prismenkerker', [0, 70, 130, 200, 270, 360, 500, 640, 700, 770, 860]);
impactSheet('m3_conjunction', 'Konjunktion', [0, 60, 120, 220, 300, 380, 520, 700]);
impactSheet('m3_cometlance', 'Kometenlanze', [0, 40, 90, 160, 240, 360, 500, 680]);
impactSheet('ult_mage_3', 'Ereignishorizont', [0, 60, 110, 170, 250, 360, 500, 650], 280, 440, 360);
stageSheet();
projectileSheet();
