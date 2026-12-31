import type { ArenaUnitView } from './timeline';
import { BOSS_CROWN, BOSS_SEAL, bossColors, bossCrownAnchor, bossPhase } from './bossVisuals';
import { TAU, pxBlock, withAlpha } from './drawPrimitives';
import { PIXEL_SIZE } from './pixel';

/**
 * Bodensiegel eines Bosses: zwei Ringe, acht Runenstriche und vier Diamanten.
 * Es liegt außerhalb des Teamrings und bleibt in Phase 2 rot statt golden.
 */
export function drawBossSeal(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  width: number,
  time: number,
  reduced: boolean,
) {
  const colors = bossColors(unit.phase);
  const phase2 = bossPhase(unit.phase) === 2;
  const alpha = unit.alive ? (phase2 ? 0.72 : 0.55) : 0.16;
  const rx = width * BOSS_SEAL.rx;
  const ry = width * BOSS_SEAL.ry;

  ctx.save();
  ctx.translate(unit.x, unit.y);

  // Dunkle Fassung hält das Siegel auch auf hellem Boden lesbar.
  ctx.globalAlpha = alpha * 0.8;
  ctx.strokeStyle = 'rgba(8, 6, 12, 0.8)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.stroke();

  // Äußerer Ring rotiert langsam; bei reduzierter Bewegung steht er still.
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = withAlpha(colors.seal, 0.95);
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 7]);
  ctx.lineDashOffset = reduced ? 0 : (time / 140) % 12;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.globalAlpha = alpha * 0.62;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.72, ry * 0.72, 0, 0, TAU);
  ctx.stroke();

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = withAlpha(colors.seal, 0.8);
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * TAU + (reduced ? 0 : time / 9000);
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * rx, Math.sin(angle) * ry);
    ctx.lineTo(Math.cos(angle) * (rx + 5), Math.sin(angle) * (ry + 5));
    ctx.stroke();
  }

  for (let i = 0; i < 4; i++) {
    const angle = i * (TAU / 4) + (phase2 ? Math.PI / 4 : 0);
    const px = Math.round((Math.cos(angle) * rx) / PIXEL_SIZE) * PIXEL_SIZE;
    const py = Math.round((Math.sin(angle) * ry) / PIXEL_SIZE) * PIXEL_SIZE;
    pxBlock(ctx, px - 2, py - 2, 4, 4, colors.crown, alpha * (phase2 ? 0.9 : 0.65));
  }

  ctx.restore();
}

/** Weicher Schein hinter dem Boss; Phase 2 mit aufsteigenden Glutpixeln. */
export function drawBossAura(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  height: number,
  time: number,
  reduced: boolean,
) {
  const colors = bossColors(unit.phase);
  const phase2 = bossPhase(unit.phase) === 2;
  const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(time / (phase2 ? 260 : 520));
  const cy = unit.y - height * 0.52;
  const radius = height * (phase2 ? 1.08 : 0.94);

  ctx.save();
  ctx.globalAlpha = unit.alive ? 1 : 0.25;
  // Additiv, damit der Schein auch auf dem dunklen Thronsaal lesbar bleibt.
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(unit.x, cy, 4, unit.x, cy, radius);
  g.addColorStop(0, withAlpha(colors.aura, (phase2 ? 0.32 : 0.22) + pulse * 0.05));
  g.addColorStop(0.55, withAlpha(colors.aura, phase2 ? 0.13 : 0.08));
  g.addColorStop(1, withAlpha(colors.aura, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(unit.x, cy, radius, 0, TAU);
  ctx.fill();

  const motes = phase2 ? 6 : 3;
  for (let i = 0; i < motes; i++) {
    const rise = reduced ? 0.15 + i * 0.13 : (time / 2100 + i * 0.17) % 1;
    const x = unit.x + Math.sin(i * 2.3 + (reduced ? 0 : time / 760)) * height * 0.34;
    const y = unit.y - height * 0.18 - rise * height * 1.02;
    const size = i % 2 === 0 ? 2 : 4;
    pxBlock(
      ctx,
      Math.round(x / PIXEL_SIZE) * PIXEL_SIZE,
      Math.round(y / PIXEL_SIZE) * PIXEL_SIZE,
      size,
      size,
      colors.crown,
      (unit.alive ? 0.75 : 0.2) * (1 - rise),
    );
  }
  ctx.restore();
}

/** Pixelkrone auf dem Kopf; Phase 2 wird glutrot. */
export function drawBossCrown(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  height: number,
  width: number,
  time: number,
  reduced: boolean,
) {
  const colors = bossColors(unit.phase);
  // Der Renderer ruft die Krone nur für lebende Bosse auf; der Todesframe
  // rotiert und würde eine starre Krone darüber schweben lassen.
  const anchor = bossCrownAnchor(unit.x, unit.y, height, width, unit.sprite, unit.facing);
  const cx = Math.round(anchor.x / PIXEL_SIZE) * PIXEL_SIZE;
  const bottom = Math.round(anchor.y / PIXEL_SIZE) * PIXEL_SIZE;
  const top = bottom - BOSS_CROWN.height;
  const half = BOSS_CROWN.width / 2;

  ctx.save();
  const glow = ctx.createRadialGradient(cx, bottom - 4, 1, cx, bottom - 4, 18);
  glow.addColorStop(0, withAlpha(colors.aura, 0.28));
  glow.addColorStop(1, withAlpha(colors.aura, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, bottom - 4, 18, 0, TAU);
  ctx.fill();

  const left = cx - half + 1;
  const baseW = BOSS_CROWN.width - 2;
  const midW = BOSS_CROWN.width - 8;
  pxBlock(ctx, cx - half - 1, top, BOSS_CROWN.width + 2, BOSS_CROWN.height + 2, 'rgba(8, 6, 12, 0.82)', 0.9);
  pxBlock(ctx, left, bottom - 2, baseW, 2, colors.crownDark);
  pxBlock(ctx, left + 3, bottom - 4, midW, 2, colors.crown);
  pxBlock(ctx, left, top + 4, 4, 4, colors.crown);
  pxBlock(ctx, left + 6, top + 2, 4, 6, colors.crownDark);
  pxBlock(ctx, cx - 2, top, 4, BOSS_CROWN.height, colors.crown);
  pxBlock(ctx, cx + 4, top + 2, 4, 6, colors.crownDark);
  pxBlock(ctx, left + baseW - 4, top + 4, 4, 4, colors.crown);
  pxBlock(ctx, cx - 1, bottom - 4, 2, 2, colors.jewel);

  if (bossPhase(unit.phase) === 2) {
    const flicker = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(time / 180);
    pxBlock(ctx, cx - 15, bottom - 6, 2, 2, colors.crown, 0.7 * flicker);
    pxBlock(ctx, cx + 13, bottom - 4, 2, 2, colors.crown, 0.6 * (1 - flicker));
  }
  ctx.restore();
}

/** Kleiner Elite-Anführer-Marker: Diamant links, Label rechts am Balken. */
export function drawEliteMarker(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  bx: number,
  by: number,
  barW: number,
  barH: number,
) {
  const alpha = unit.alive ? 0.95 : 0.3;
  const cx = bx - 7;
  const cy = by + barH / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8, 6, 12, 0.85)';
  ctx.fillRect(bx - 10, by - 2, 6, barH + 4);
  ctx.fillStyle = '#ff7a5c';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 4);
  ctx.lineTo(cx + 3, cy);
  ctx.lineTo(cx, cy + 4);
  ctx.lineTo(cx - 3, cy);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#ffd76a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '700 8px "Pixelify Sans", sans-serif';
  ctx.textAlign = 'left';
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(8, 6, 12, 0.85)';
  ctx.strokeText('ELITE', bx + barW + 4, by + 5);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('ELITE', bx + barW + 4, by + 5);
  ctx.restore();
}

