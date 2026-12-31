/**
 * VFX-Rezepte: die Form eines Fähigkeits-Effekts am Wirker und am Ziel.
 *
 * Der Zeichner ist frei von Kampfzustand und wird von der Arena sowie von
 * den Ultimate-Bühnen geteilt. Maßgeblich sind allein Rezept (`VfxSpec`),
 * Position und Fortschritt `p`.
 */
import type { VfxSpec } from '../../game/types';
import { TAU, hash01, pixelDisc, pixelRing, pxBlock } from './drawPrimitives';
import { ultBolt, ultGlyph, ultRing, vfxArcRing } from './fxShapes';
import { drawMageT3Form } from './mageT3Fx';

/**
 * Jede Fähigkeit und jeder Grundangriff besitzt ein eigenes Rezept aus Form,
 * Farbe, Anzahl und Bewegung. Dieselbe Form wird am Wirker als Aufladung und
 * am Ziel als Einschlag gezeichnet; dadurch bleibt die Bildsprache konsistent,
 * während sich die einzelnen Fähigkeiten klar unterscheiden.
 */

export function drawVfxForm(
  ctx: CanvasRenderingContext2D,
  spec: VfxSpec,
  x: number,
  y: number,
  p: number,
  mode: 'cast' | 'impact',
  angle = -0.35,
  reach = 110,
  fullSize = false,
) {
  const fade = Math.max(0, 1 - p);
  const arrive = Math.min(1, p * 3.2);
  const color = spec.color;
  const accent = spec.accent ?? '#ffffff';
  const count = Math.max(2, spec.count ?? 6);
  // Lagen tragen ihre Größe selbst; die alte Cast-Dämpfung gilt nur für
  // einteilige Rezepte.
  const size = (spec.size ?? 40) * (fullSize || mode === 'impact' ? 1 : 0.72);
  const cy = y - (mode === 'impact' ? 32 : 44);
  const impact = mode === 'impact';

  switch (spec.form) {
    // Die Magier-T3-Formen sind eigene Pixel-Frame-Effekte (siehe mageT3Fx).
    case 'prismcage':
    case 'conjunction':
    case 'cometlance':
    case 'eventhorizon': {
      drawMageT3Form(ctx, spec.form, x, y, p, mode, angle, reach);
      break;
    }
    case 'slash': {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(angle + (impact ? 0 : -0.2));
      const radius = size * (impact ? 0.9 : 0.62) + p * (impact ? 16 : 6);
      const sweep = impact ? 1.5 : 0.9;
      for (let arc = 0; arc < 2; arc++) {
        const rr = radius - arc * 7;
        for (let a = -sweep + p * 0.5; a <= sweep; a += 3 / Math.max(8, rr)) {
          const bx = Math.cos(a) * rr;
          const by = Math.sin(a) * rr * 0.82;
          pxBlock(ctx, bx - 2, by - 2, 4, 4, arc === 0 ? color : accent, (arc === 0 ? 0.9 : 0.5) * fade);
        }
      }
      ctx.restore();
      vfxSparks(ctx, x, cy, impact ? count : Math.max(2, count - 2), size * 0.8, color, accent, fade * 0.85, 4);
      break;
    }
    case 'thrust': {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(angle);
      const len = size * (impact ? 1.6 : 1.1) * (0.6 + arrive * 0.4);
      for (let i = 0; i < 14; i++) {
        const q = i / 13;
        const wobble = Math.sin(p * 18 + i) * (1 - q) * 2;
        pxBlock(ctx, -len + q * len * 2, wobble - 1.6, Math.max(2, 6 - i * 0.28), 3.2, q > 0.7 ? accent : color, fade * (0.45 + q * 0.5));
      }
      ctx.restore();
      if (impact) {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.4;
          ultBolt(ctx, x, cy, x + Math.cos(a) * size, cy + Math.sin(a) * size * 0.7, i + 2, i % 2 ? accent : color, fade * 0.8, 4);
        }
      }
      break;
    }
    case 'shockwave': {
      vfxArcRing(ctx, x, y, (impact ? 18 : 8) + p * size * 0.9, color, accent, fade * 0.8, impact ? 2 : 1);
      for (let i = 0; i < count * 2; i++) {
        const a = (i / (count * 2)) * TAU;
        const r = (impact ? 10 : 4) + p * size * (0.6 + hash01(i) * 0.4);
        pxBlock(ctx, x + Math.cos(a) * r - 2, y + Math.sin(a) * r * 0.3 - arrayLift(p, i), 4, 3, i % 2 ? color : accent, fade * 0.7);
      }
      break;
    }
    case 'nova': {
      pixelDisc(ctx, x, cy, (impact ? 5 : 3) + arrive * size * 0.18, 3, color, fade * 0.8);
      vfxArcRing(ctx, x, y, (impact ? 12 : 6) + p * size, color, accent, fade * 0.85, impact ? 2 : 1);
      vfxSparks(ctx, x, cy, count, size * (0.9 + p * 0.4), accent, color, fade * 0.95, 9);
      break;
    }
    case 'beam': {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(angle);
      const len = impact ? size * 1.4 : reach;
      const width = 3 + Math.sin(p * Math.PI) * 7;
      for (let i = 0; i < 22; i++) {
        const q = i / 21;
        const jitter = impact ? 0 : Math.sin(p * 16 + i) * (1 - q) * 2;
        pxBlock(ctx, q * len, jitter - width / 2, 4, width, q > 0.82 ? accent : color, fade * (0.35 + q * 0.55));
        if (i % 4 === 0) pxBlock(ctx, q * len, jitter - width, 3, 2, accent, fade * 0.4);
      }
      ctx.restore();
      if (impact) pixelDisc(ctx, x, cy, 9 + p * 4, 3, accent, fade * 0.9);
      else vfxSparks(ctx, x, cy, Math.max(2, count), 34, color, accent, fade * 0.6, 3);
      break;
    }
    case 'orb': {
      const r = (impact ? 8 : 5) + arrive * (impact ? size * 0.22 : size * 0.12);
      pixelDisc(ctx, x, cy, r, 3, color, fade * 0.75);
      pixelDisc(ctx, x, cy, r * 0.6, 3, accent, fade * 0.95);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 3.2;
        pxBlock(ctx, x + Math.cos(a) * (r + 6) - 1.5, cy + Math.sin(a) * (r + 5) - 1.5, 3, 3, i % 2 ? accent : color, fade * 0.7);
      }
      if (impact) vfxSparks(ctx, x, cy, count + 3, size, color, accent, fade, 6);
      break;
    }
    case 'rain': {
      if (impact) {
        for (let i = 0; i < count; i++) {
          const q = Math.max(0, Math.min(1, (p - i * 0.045) / 0.5));
          if (q <= 0) continue;
          const tx = x - size * 1.1 + (i / Math.max(1, count - 1)) * size * 2.2 + (hash01(i) - 0.5) * 16;
          const ty = y - 12 + (i % 3) * 8;
          const sx = tx + 26;
          const sy = y - size * 2.4;
          for (let k = 0; k < 4; k++) {
            const qq = Math.max(0, q - k * 0.05);
            pxBlock(ctx, sx + (tx - sx) * qq, sy + (ty - sy) * qq, 3, 7, k < 2 ? accent : color, fade * 0.7);
          }
          if (q >= 0.98) vfxSparks(ctx, tx, ty, 3, 10, color, accent, fade * 0.8, i);
        }
      } else {
        ultRing(ctx, x, y, size * 0.55 + p * 10, size * 0.2, 4, color, fade * 0.45, 1);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * TAU + p * 1.6;
          pxBlock(ctx, x + Math.cos(a) * size * 0.5 - 1.5, cy - 20 - p * 34 + Math.sin(a) * 8, 3, 7, i % 2 ? accent : color, fade * 0.65);
        }
      }
      break;
    }
    case 'pillar': {
      const height = (impact ? 100 : 52) * (0.45 + arrive * 0.55);
      const width = (impact ? 18 : 9) * (0.7 + Math.sin(p * Math.PI) * 0.3);
      for (let i = 0; i < height / 6; i++) {
        const yy = y - 4 - i * 6;
        pxBlock(ctx, x - width / 2, yy, width, 6, i % 3 === 0 ? accent : color, fade * (0.35 + (i / (height / 6)) * 0.55));
        if (i % 2 === 0) pxBlock(ctx, x - width, yy + 2, width * 0.5, 3, accent, fade * 0.35);
      }
      vfxArcRing(ctx, x, y, (impact ? 14 : 8) + p * size * 0.5, color, accent, fade * 0.7, 1);
      vfxSparks(ctx, x, cy, Math.max(2, count), size * 0.6, color, accent, fade * 0.6, 12);
      break;
    }
    case 'chain': {
      const arcs = impact ? count : Math.max(2, count - 1);
      for (let i = 0; i < arcs; i++) {
        const a = impact ? (i / arcs) * TAU + p * 0.4 : (i / arcs) * TAU + p * 2.4;
        const len = (impact ? size * 1.15 : size * 0.65) * (0.6 + hash01(i) * 0.4);
        ultBolt(
          ctx,
          x + Math.cos(a) * 5,
          cy + Math.sin(a) * 5,
          x + Math.cos(a) * len,
          cy + Math.sin(a) * len * 0.8,
          i * 7 + Math.floor(p * 4),
          i % 2 ? accent : color,
          fade * 0.85,
          4,
        );
      }
      pixelDisc(ctx, x, cy, 4 + p * 3, 2.6, accent, fade * 0.8);
      break;
    }
    case 'blades': {
      const radius = (impact ? size * 0.55 : size * 0.45) + arrive * 10;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * (impact ? -2.2 : 2.6);
        const bx = x + Math.cos(a) * radius;
        const by = cy + Math.sin(a) * radius * 0.7;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI / 2 + p * 2);
        pxBlock(ctx, -1.5, -9, 3, 16, color, fade * 0.9);
        pxBlock(ctx, -0.8, -8, 1.6, 13, accent, fade * 0.95);
        pxBlock(ctx, -4, 6, 8, 2, color, fade * 0.8);
        ctx.restore();
      }
      if (impact) vfxSparks(ctx, x, cy, count, size, color, accent, fade * 0.8, 15);
      break;
    }
    case 'sigil': {
      const r = (impact ? 20 : 12) + arrive * (impact ? size * 0.6 : size * 0.35);
      ultRing(ctx, x, y, r, r * 0.34, 4, color, fade * 0.7, 2);
      ultRing(ctx, x, y, r * 0.62, r * 0.22, 4, accent, fade * 0.5, 1);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 2.2;
        ultGlyph(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.34, 7, { edge: color, dark: color, mid: color, light: accent, accent }, fade * 0.75, true, 3);
      }
      if (impact) vfxSparks(ctx, x, cy, count + 2, size, color, accent, fade * 0.7, 21);
      break;
    }
    case 'bloom': {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 1.4;
        const r = (impact ? 8 : 4) + p * size * (impact ? 0.95 : 0.5);
        const bx = x + Math.cos(a) * r;
        const by = y + Math.sin(a) * r * 0.5 - (impact ? 0 : p * 34);
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + p * 3.4);
        pxBlock(ctx, -2.4, -6, 5, 11, i % 2 ? color : accent, fade * 0.85);
        pxBlock(ctx, -1.2, -5, 2.4, 8, accent, fade * 0.7);
        ctx.restore();
      }
      vfxArcRing(ctx, x, y, (impact ? 10 : 5) + p * size * 0.5, color, accent, fade * 0.55, 1);
      break;
    }
    case 'quake': {
      const cracks = impact ? 7 : 4;
      for (let i = 0; i < cracks; i++) {
        const a = (i / cracks) * TAU + 0.24;
        const len = (impact ? 16 : 6) + p * size * 0.85;
        ultBolt(ctx, x + Math.cos(a) * 4, y + Math.sin(a) * 2, x + Math.cos(a) * len, y + Math.sin(a) * len * 0.28, i * 5 + 2, i % 2 ? accent : color, fade * 0.8, 5);
      }
      for (let i = 0; i < count; i++) {
        const a = hash01(i + 4) * TAU;
        const r = 8 + p * size * (0.4 + hash01(i) * 0.5);
        pxBlock(ctx, x + Math.cos(a) * r - 2.5, y + Math.sin(a) * r * 0.3 - 6 - p * 16, 6, 5, i % 2 ? color : accent, fade * 0.7);
      }
      break;
    }
    case 'vortex': {
      for (let arm = 0; arm < 3; arm++) {
        for (let i = 0; i < Math.max(4, count); i++) {
          const q = i / Math.max(1, count);
          const a = p * 7 + (arm / 3) * TAU + q * 1.6;
          const r = (impact ? 6 + q * size : 4 + q * size * 0.55) * (1 - p * 0.35);
          const sizePx = Math.max(2, 5.5 - q * 3.2);
          pxBlock(ctx, x + Math.cos(a) * r - sizePx / 2, cy + Math.sin(a) * r * 0.7 - sizePx / 2, sizePx, sizePx, i % 3 === 0 ? accent : color, fade * (0.35 + q * 0.55));
        }
      }
      if (impact) pixelDisc(ctx, x, cy, 5 + p * 3, 2.6, accent, fade * 0.9);
      break;
    }
    case 'souls': {
      for (let i = 0; i < count; i++) {
        const phase = Math.max(0, Math.min(1, (p - i * 0.04) / 0.7));
        if (phase <= 0) continue;
        const a = (i / count) * TAU + p * 1.2;
        const r = (impact ? 10 : 5) + (1 - phase) * size * 0.55;
        const sx = x + Math.cos(a) * r;
        const sy = (impact ? cy : y - 8) - phase * size * 1.1 + Math.sin(a) * 6;
        pxBlock(ctx, sx - 3, sy - 3, 6, 6, i % 2 ? accent : color, fade * (1 - phase * 0.55));
        pxBlock(ctx, sx - 1, sy + 4, 2, 4, color, fade * 0.4);
        pxBlock(ctx, sx - 4, sy - 1, 1.6, 1.6, '#ffffff', fade * 0.55);
      }
      break;
    }
    case 'sanctuary': {
      const r = (impact ? 24 : 14) + arrive * size * 0.55;
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI + (i / 12) * Math.PI;
        pxBlock(ctx, x + Math.cos(a) * r - 2.4, y + Math.sin(a) * r * 0.62 - 2.4, 5, 5, i % 3 === 0 ? accent : color, fade * 0.55);
      }
      ultRing(ctx, x, y, r, r * 0.3, 4, color, fade * 0.6, 2);
      for (let i = 0; i < Math.max(3, count); i++) {
        const a = (i / Math.max(3, count)) * TAU + p * 0.8;
        pxBlock(ctx, x + Math.cos(a) * r * 0.7 - 1.5, cy - 12 - p * 34 + Math.sin(a) * 10, 3, 8, i % 2 ? accent : color, fade * 0.55);
      }
      break;
    }
    case 'frost': {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 1.1;
        const r = (impact ? 10 : 4) + p * size * (impact ? 0.85 : 0.5);
        const bx = x + Math.cos(a) * r;
        const by = cy + Math.sin(a) * r * 0.7;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a);
        pxBlock(ctx, -1.5, -8, 3, 14, color, fade * 0.8);
        pxBlock(ctx, -0.8, -7, 1.6, 11, accent, fade * 0.95);
        pxBlock(ctx, -5, -1, 4, 2, accent, fade * 0.7);
        pxBlock(ctx, 1, 2, 4, 2, color, fade * 0.7);
        ctx.restore();
      }
      vfxArcRing(ctx, x, y, (impact ? 10 : 4) + p * size * 0.45, color, accent, fade * 0.55, 1);
      break;
    }
    case 'blood': {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(angle);
      const radius = size * (impact ? 0.7 : 0.45) + p * 10;
      for (let a = -1.3 + p * 0.6; a <= 1.3; a += 0.06) {
        pxBlock(ctx, Math.cos(a) * radius - 2, Math.sin(a) * radius * 0.8 - 2, 4, 4, a < 0 ? color : accent, fade * 0.85);
      }
      ctx.restore();
      for (let i = 0; i < count; i++) {
        const a = hash01(i + 9) * TAU;
        const r = (impact ? 8 : 3) + p * size * (0.4 + hash01(i) * 0.5);
        const sizePx = 2.5 + hash01(i + 2) * 4;
        pxBlock(ctx, x + Math.cos(a) * r - sizePx / 2, cy + Math.sin(a) * r * 0.7 + p * 12, sizePx, sizePx + 2, i % 3 === 0 ? color : '#ff8a8a', fade * 0.85);
      }
      break;
    }
    case 'holy': {
      const r = (impact ? 8 : 4) + p * size * 0.6;
      pixelDisc(ctx, x, cy, Math.max(2, r * 0.3), 2.6, '#ffffff', fade * 0.9);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + p * 0.4;
        const len = r * (i % 2 === 0 ? 1.6 : 1.1);
        pxBlock(ctx, x + Math.cos(a) * len - 1.5, cy + Math.sin(a) * len - 1.5, 3, 3, i % 3 === 0 ? '#ffffff' : color, fade * 0.65);
      }
      if (impact) {
        pxBlock(ctx, x - 1.8, cy - 16, 3.6, 32, accent, fade * 0.9);
        pxBlock(ctx, x - 12, cy - 1.8, 24, 3.6, accent, fade * 0.9);
      } else {
        ultRing(ctx, x, y, size * 0.42 + p * 8, size * 0.14, 4, color, fade * 0.55, 1);
      }
      break;
    }
    case 'arrow': {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(angle);
      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) / 2) * 9;
        pxBlock(ctx, -size * 0.8 + p * size * 1.2, off - 1.5, size * 0.7, 3, i % 2 ? accent : color, fade * 0.75);
      }
      ctx.restore();
      break;
    }
    // ---- Signaturen der neuen Tier-3/4-Fähigkeiten ----
    case 'runes': {
      const r = (impact ? 18 + p * size : 12 + p * 18);
      vfxArcRing(ctx, x, y, r, color, accent, fade * 0.5, 2);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * (impact ? 0.4 : 1.7);
        const gx = x + Math.cos(a) * r;
        const gy = y + Math.sin(a) * r * 0.38;
        const g = 4 + (i % 3) * 2;
        pxBlock(ctx, gx - g / 2, gy - g / 2, g, g, i % 2 ? accent : color, 0.9 * fade);
        pxBlock(ctx, gx - 1, gy - g / 2 - 2, 2, 2, '#ffffff', 0.6 * fade);
        if (p < 0.45) pxBlock(ctx, gx - 1, gy - 12 - p * 26, 2, 7, accent, (0.45 - p) * fade);
      }
      if (impact) {
        for (let i = 0; i < count; i++) {
          const a = (i / count) * TAU + 0.25;
          const rr = 10 + p * (size * 0.9);
          pxBlock(ctx, x + Math.cos(a) * rr - 1.5, cy + Math.sin(a) * rr * 0.7, 3, 3, accent, fade * 0.7);
        }
      }
      break;
    }
    case 'constellation': {
      const stars = Math.max(4, count);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < stars; i++) {
        const a = (i / stars) * TAU + (i % 2 ? 0.4 : -0.2) + p * 0.5;
        const rr = size * (0.4 + (i % 3) * 0.22) * (impact ? 1 + p * 0.3 : 0.8);
        pts.push([x + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.62]);
      }
      ctx.save();
      ctx.globalAlpha = fade * 0.55;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      pts.forEach(([sx, sy], i) => (i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)));
      ctx.stroke();
      ctx.restore();
      pts.forEach(([sx, sy], i) => {
        const q = 2 + (i % 2 ? 2.5 : 1);
        pxBlock(ctx, sx - q / 2, sy - q / 2, q, q, i % 3 === 0 ? '#ffffff' : i % 2 ? accent : color, 0.95 * fade);
        if (p < 0.5) {
          pxBlock(ctx, sx - 0.5, sy - q - 4 - p * 12, 1.5, 4, accent, (0.5 - p) * 0.8);
          pxBlock(ctx, sx - q - 4 - p * 12, sy - 0.5, 4, 1.5, accent, (0.5 - p) * 0.8);
        }
      });
      pixelDisc(ctx, x, cy, 3 + p * 3, 2, accent, fade * 0.8);
      break;
    }
    case 'clones': {
      const dark = '#12081f';
      for (let i = 0; i < 3; i++) {
        const dir = i - 1;
        const spread = impact ? (1 - p) * 26 + 4 : 14 + p * 12;
        const bx = x + dir * spread;
        const by = cy + (impact ? (1 - p) * 6 : 0);
        pxBlock(ctx, bx - 3, by - 10, 7, 15, dark, 0.85 * fade);
        pxBlock(ctx, bx - 2, by - 16, 5, 5, dark, 0.9 * fade);
        pxBlock(ctx, bx - 1, by - 14, 2, 1.5, accent, 0.9 * fade);
        pxBlock(ctx, bx + (dir >= 0 ? 4 : -7), by - 8, 9, 2, color, 0.8 * fade);
        if (i === 1) pxBlock(ctx, bx - 2, by + 5, 5, 2, accent, 0.5 * fade);
      }
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 2.4;
        const rr = (impact ? 8 + p * size : 24) * 0.8;
        pxBlock(ctx, x + Math.cos(a) * rr - 1.5, cy + Math.sin(a) * rr * 0.6 - 1.5, 3, 3, i % 2 ? color : accent, fade * 0.7);
      }
      break;
    }
    case 'roots': {
      const groundY = y - (impact ? 0 : 2);
      for (let i = 0; i < Math.max(4, count); i++) {
        const off = (i - (count - 1) / 2) * (size / Math.max(4, count)) * 1.5;
        const h = (impact ? 18 + p * 46 : 10 + p * 18) * (0.65 + (i % 3) * 0.22);
        const sway = Math.sin(i * 2.1) * 4;
        for (let s = 0; s < 4; s++) {
          const q = s / 4;
          pxBlock(ctx, x + off + sway * q - 2.5 + q * 3, groundY - h * q - 4, 5 - s, 6, s % 2 ? accent : color, fade * (0.9 - q * 0.3));
        }
        pxBlock(ctx, x + off + 2, groundY - h - 3, 3, 3, '#ffffff', fade * 0.5);
      }
      vfxArcRing(ctx, x, groundY, 10 + p * 22, color, accent, fade * 0.45, 1);
      break;
    }
    case 'void': {
      const r = impact ? 14 + p * size * 0.7 : 10 + p * 14;
      pixelDisc(ctx, x, cy, r, 3.2, '#080410', fade * 0.95);
      vfxArcRing(ctx, x, cy, r + 2, color, accent, fade * 0.8, 2);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU - p * 2.6;
        const rr = r + 26 * (1 - p) + 4;
        pxBlock(ctx, x + Math.cos(a) * rr - 1.5, cy + Math.sin(a) * rr * 0.72 - 1.5, 3, 3, i % 2 ? accent : color, fade * 0.9);
      }
      if (impact) {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + 0.4 + p * 0.6;
          pxBlock(ctx, x + Math.cos(a) * (r + 8) - 2, cy + Math.sin(a) * (r + 8) * 0.7 - 2, 4, 4, '#ffffff', fade * 0.5);
        }
      }
      break;
    }
    // ---- Bausteine des T3/T4-Neuaufbaus ----
    case 'blade': {
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(angle + (impact ? 0.12 : -0.4));
      const len = (impact ? size * 2 : size * 1.35) * (0.45 + arrive * 0.55);
      const width = impact ? 8 : 5;
      for (let i = 0; i < 22; i++) {
        const q = i / 21;
        const bx = (q - 0.5) * len;
        const by = Math.sin(q * Math.PI) * (impact ? 9 : 3.5);
        pxBlock(ctx, bx - 2, by - width * 0.9, width + 4, width * 1.8, color, fade * 0.22);
        pxBlock(ctx, bx, by - width * 0.5, width, width, accent, fade * 0.95);
        pxBlock(ctx, bx + 2, by - 1.2, width * 0.45, 2.4, '#ffffff', fade * 0.9);
      }
      ctx.restore();
      vfxSparks(ctx, x, cy, Math.max(3, count * 2), size * 0.8, color, accent, fade * 0.85, 31);
      break;
    }
    case 'fissure': {
      const len = size * (impact ? 2.2 : 1.2);
      const teeth = Math.max(4, Math.min(18, Math.round(len / 18)));
      const ground = y - 2;
      // Der Riss ist die Hauptform: eine dunkle Naht mit scharfen Zähnen,
      // nicht eine Reihe von Punkten. Die Zähne tragen die Silhouette.
      pxBlock(ctx, x - len / 2, ground - 4, len, 8, '#150b1e', fade * 0.9);
      pxBlock(ctx, x - len / 2, ground - 2, len, 2, color, fade * 0.35);
      for (let i = 0; i <= teeth; i++) {
        const q = i / teeth;
        const bx = x - len / 2 + q * len;
        const by = ground + Math.sin(q * 17 + hash01(i + 2) * 2) * 3;
        const h = (9 + hash01(i + 7) * (impact ? 20 : 11)) * (0.7 + p * 0.3);
        pxBlock(ctx, bx - 4, by - 3, 8, 5, '#150b1e', fade);
        for (let k = 0; k < h / 4; k++) {
          const wob = (k % 2 === 0 ? -1 : 1) * 1.5;
          pxBlock(ctx, bx - 2 + wob, by - 4 - k * 4, 4, 5, i % 3 === 0 ? accent : color, fade * (0.95 - k * 0.03));
        }
        pxBlock(ctx, bx - 1, by - h - 6, 2, 5, '#ffffff', fade * 0.9);
        if (i % 4 === 0) {
          const dir = i % 8 === 0 ? 1 : -1;
          for (let k = 1; k <= 4; k++) {
            pxBlock(ctx, bx + dir * k * 6, by + k * 2 - 2, 5, 3, k < 2 ? color : accent, fade * (0.55 - k * 0.08));
          }
        }
      }
      for (let i = 0; i < Math.max(4, count); i++) {
        const q = i / Math.max(1, count);
        pxBlock(ctx, x - len / 2 + q * len, ground - 14 - (i % 3) * 9 - p * 18, 3, 6, i % 2 ? accent : color, fade * 0.65);
      }
      break;
    }
    case 'banner': {
      const h = size * (impact ? 1.8 : 1.55) * (0.5 + arrive * 0.5);
      pxBlock(ctx, x - 26, y - h, 52, h, color, fade * 0.12);
      pxBlock(ctx, x - 2.5, y - h, 5, h, '#2a2418', fade);
      pxBlock(ctx, x - 1.5, y - h, 3, h, '#ffffff', fade * 0.9);
      for (let i = 0; i < 6; i++) {
        const wave = Math.sin(p * 8 + i) * 5;
        pxBlock(ctx, x + 2 + i * 8, y - h + 8 + i * 3 + wave, 10, 6, i % 2 ? accent : color, fade * 0.95);
        pxBlock(ctx, x + 2 + i * 8, y - h + 8 + i * 3 + wave, 10, 2, '#ffffff', fade * 0.7);
      }
      pxBlock(ctx, x - 7, y - h - 13, 14, 13, accent, fade);
      pxBlock(ctx, x - 3, y - h - 20, 6, 9, '#ffffff', fade * 0.95);
      pxBlock(ctx, x - 1.5, y - h - 26, 3, 8, '#ffffff', fade * 0.8);
      ultRing(ctx, x, y, 24 + p * 36, 9 + p * 13, 5, color, fade * 0.6, 2);
      for (let i = 0; i < Math.max(6, count); i++) {
        const a = (i / Math.max(6, count)) * TAU + p * 0.8;
        pxBlock(ctx, x + Math.cos(a) * (34 + p * 26), y + Math.sin(a) * (12 + p * 9), 4, 4, i % 2 ? accent : color, fade * 0.6);
      }
      break;
    }
    case 'dome': {
      const r = size * (0.9 + arrive * 0.35);
      ctx.save();
      ctx.globalAlpha = fade * 0.28;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y - 4, r, Math.PI, 0);
      ctx.fill();
      ctx.globalAlpha = fade * 0.14;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(x, y - 4, r * 0.72, Math.PI, 0);
      ctx.fill();
      ctx.restore();
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI + (i / 14) * Math.PI;
        for (let q = 0; q <= 7; q++) {
          const rr = (r * q) / 7;
          pxBlock(ctx, x + Math.cos(a) * rr - 2.5, y - 4 + Math.sin(a) * rr * 0.92 - 2.5, 5, 5, i % 3 === 0 ? '#ffffff' : color, fade * (0.65 + q * 0.04));
        }
      }
      // Der Rand kommt zuletzt und in Gold: Er trägt die Silhouette der Kuppel.
      ctx.save();
      ctx.globalAlpha = fade * 0.9;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y - 4, r, Math.PI, 0);
      ctx.stroke();
      ctx.globalAlpha = fade * 0.6;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y - 4, r - 4, Math.PI, 0);
      ctx.stroke();
      ctx.restore();
      pxBlock(ctx, x - 4, y - r, 8, r, accent, fade * 0.25);
      pxBlock(ctx, x - r, y - r * 0.12, r * 2, 6, accent, fade * 0.5);
      pxBlock(ctx, x - 7, y - r - 6, 14, 7, '#ffffff', fade * 0.8);
      ultRing(ctx, x, y, r, r * 0.18, 5, color, fade * 0.8, 2);
      ultRing(ctx, x, y, r * 0.78, r * 0.14, 4, accent, fade * 0.55, 1);
      for (let i = 0; i < Math.max(8, count); i++) {
        const a = (i / Math.max(8, count)) * TAU + p * 0.5;
        pxBlock(ctx, x + Math.cos(a) * r * 0.85 - 2, y - 4 + Math.sin(a) * r * 0.7 - 2, 4, 4, accent, fade * 0.65);
      }
      break;
    }
    case 'fallblade': {
      const n = Math.max(1, Math.min(7, count));
      for (let i = 0; i < n; i++) {
        const delay = i * 0.08;
        const q = Math.max(0, Math.min(1, (p - delay) / 0.55));
        if (q <= 0) continue;
        const tx = x + (i - (n - 1) / 2) * (n > 1 ? Math.min(26, size * 0.35) : 0);
        const ty = y - 6;
        const sy = ty - size * 2.8;
        const by = sy + (ty - sy) * Math.min(1, q * 1.15);
        ctx.save();
        ctx.translate(tx, by);
        ctx.rotate(-0.06);
        const len = size * (impact ? 1.7 : 1.5);
        pxBlock(ctx, -3, -len, 6, len, '#1a1220', fade * 0.9);
        pxBlock(ctx, -2, -len + 2, 4, len - 4, color, fade);
        pxBlock(ctx, -1, -len + 4, 2, len - 8, '#ffffff', fade * 0.9);
        pxBlock(ctx, -9, -len * 0.28, 18, 4, accent, fade * 0.95);
        pxBlock(ctx, -3, -2, 6, 12, accent, fade * 0.9);
        ctx.restore();
        if (q >= 0.98) {
          vfxArcRing(ctx, tx, ty, 10 + (p - delay) * 40, color, accent, fade * 0.8, 2);
          vfxSparks(ctx, tx, ty - 4, 6, size * 0.45, color, accent, fade * 0.8, i + 4);
        } else {
          for (let k = 1; k <= 7; k++) {
            pxBlock(ctx, tx - 1.5, by - size * 1.1 - k * 6, 3.5, 5, k < 3 ? '#ffffff' : color, fade * 0.6);
          }
        }
      }
      break;
    }
    case 'crown': {
      const rise = Math.min(1, p * 2.4);
      // Eine Krone sitzt über dem Kopf, nicht in Hüfthöhe: Mindesthöhe 80 px.
      const crownY = y - Math.max(104, size * 1.6) - rise * 12;
      const r = size * (0.75 + rise * 0.15);
      ctx.save();
      ctx.globalAlpha = fade * 0.18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, crownY, r * 1.25, 0, TAU);
      ctx.fill();
      ctx.restore();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU - Math.PI / 2 + p * 0.25;
        const bx = x + Math.cos(a) * r;
        const by = crownY + Math.sin(a) * r * 0.35;
        for (let k = 0; k < 5; k++) {
          pxBlock(ctx, bx - 2 + k, by - 8 - k * 3, 4, 4, k === 0 ? '#ffffff' : k < 3 ? accent : color, fade * 0.95);
        }
        pxBlock(ctx, bx - 2, by + 2, 4, 4, color, fade * 0.8);
      }
      ultRing(ctx, x, crownY, r, r * 0.3, 5, color, fade * 0.7, 2);
      ultRing(ctx, x, crownY, r * 1.35, r * 0.4, 4, accent, fade * 0.4, 1);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + p * 0.4;
        const len = r + 14 + rise * 22;
        pxBlock(ctx, x + Math.cos(a) * len - 2, crownY + Math.sin(a) * len * 0.6 - 2, 4, 4, i % 2 ? accent : color, fade * 0.6);
      }
      break;
    }
    case 'lightwall': {
      const n = Math.max(4, Math.min(7, count));
      for (let i = 0; i < n; i++) {
        const q = i / (n - 1);
        const bx = x - size * 1.1 + q * size * 2.2;
        const h = size * (1.05 + Math.sin(p * Math.PI + q) * 0.18) * (0.6 + arrive * 0.4);
        pxBlock(ctx, bx - 8, y - h, 16, h, color, fade * 0.12);
        for (let k = 0; k < h / 6; k++) {
          const yy = y - 4 - k * 6;
          pxBlock(ctx, bx - 6, yy, 12, 7, k % 3 === 0 ? accent : color, fade * (0.4 + (k / (h / 6)) * 0.5));
          pxBlock(ctx, bx - 1.5, yy, 3, 7, '#ffffff', fade * 0.5);
        }
        pxBlock(ctx, bx - 9, y - h - 5, 18, 5, accent, fade * 0.85);
        pxBlock(ctx, bx - 9, y - 8, 18, 5, accent, fade * 0.8);
      }
      ultRing(ctx, x, y, size * 1.1, size * 0.22, 5, color, fade * 0.5, 2);
      break;
    }
    // ---- Bausteine der übrigen sieben Klassen ----
    case 'well': {
      const r = size * (0.55 + arrive * 0.55);
      // Trichter: Ringe kippen nach innen, Trümmer kreisen und fallen.
      for (let i = 0; i < 4; i++) {
        const q = (p + i * 0.12) % 1;
        ultRing(ctx, x, y - 4, r * (1.15 - q * 0.75), r * (0.3 - q * 0.16), 4, i % 2 ? accent : color, fade * 0.55 * (1 - q), 1);
      }
      pixelDisc(ctx, x, y - 6, 4 + (1 - p) * 8, 3, '#0b0612', fade * 0.9);
      pixelRing(ctx, x, y - 6, 10 + p * 6, 4, 2, accent, fade * 0.8);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU - p * 2.2;
        const rr = r * (0.9 - ((p * 1.4 + i / count) % 1) * 0.7);
        pxBlock(ctx, x + Math.cos(a) * rr - 2, y - 4 + Math.sin(a) * rr * 0.4 - 2, 4, 4, i % 3 === 0 ? accent : color, fade * 0.8);
      }
      break;
    }
    case 'rift': {
      const h = size * (1.05 + arrive * 0.35);
      const w = size * (0.16 + arrive * 0.08);
      // Ein vertikaler Schnitt: schwarzer Kern, helle Kanten, flimmernder Rand.
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(0.08);
      ctx.globalAlpha = fade * 0.95;
      ctx.fillStyle = '#07030d';
      ctx.beginPath();
      ctx.ellipse(0, 0, w, h, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = fade * 0.85;
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, w, h, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = fade * 0.7;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.55, h * 0.9, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
      // Materie wird an den Rand gezogen.
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 1.8;
        const q = (p * 1.3 + i / count) % 1;
        const rr = w + 22 + (1 - q) * size * 0.7;
        pxBlock(ctx, x + Math.cos(a) * rr - 2, cy + Math.sin(a) * rr * 0.75 - 2, 3, 3, i % 2 ? accent : color, fade * 0.6 * (1 - q));
      }
      for (let i = 0; i < 6; i++) {
        const q = i / 6;
        pxBlock(ctx, x - w - 2, cy - h * 0.7 + q * h * 1.4, 4, 6, i % 2 ? '#ffffff' : accent, fade * 0.35);
        pxBlock(ctx, x + w - 2, cy - h * 0.7 + q * h * 1.4, 4, 6, i % 2 ? '#ffffff' : accent, fade * 0.35);
      }
      break;
    }
    case 'prismfan': {
      const py = y - size * 1.35;
      // Ein Prisma aus gestapelten Facetten, darunter ein fächernder Strahl.
      for (let i = 0; i < 7; i++) {
        pxBlock(ctx, x - 3 - i * 2, py - i * 3, 6 + i * 4, 5, i < 3 ? '#ffffff' : accent, fade * 0.9);
      }
      pixelRing(ctx, x, py, 12 + arrive * 4, 3, 1, '#ffffff', fade * 0.5);
      for (let i = 0; i < 5; i++) {
        const a = angle + (i - 2) * 0.22;
        const len = size * (1.1 + p * 1.1);
        ultBolt(ctx, x, py, x + Math.cos(a) * len, py + Math.sin(a) * len, i + 3, i % 2 ? accent : color, fade * (0.9 - i * 0.05), 4);
        pxBlock(ctx, x + Math.cos(a) * len - 3, py + Math.sin(a) * len - 3, 6, 6, '#ffffff', fade * 0.85);
      }
      vfxSparks(ctx, x, py, Math.max(3, count), size * 0.7, color, accent, fade * 0.7, 17);
      break;
    }
    case 'hourglass': {
      const r = size * (0.55 + arrive * 0.4);
      ctx.save();
      ctx.globalAlpha = fade * 0.22;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, cy, r, 0, TAU);
      ctx.fill();
      ctx.restore();
      pixelRing(ctx, x, cy, r, 4, 2, accent, fade * 0.8);
      // Zeiger der angehaltenen Zeit.
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.translate(x, cy);
        ctx.rotate(p * 3.1 + i * 2.1);
        pxBlock(ctx, -1.5, -r * 0.82, 3, r * 0.82, i % 2 ? accent : color, fade * 0.85);
        ctx.restore();
      }
      pixelDisc(ctx, x, cy, 4, 2, '#ffffff', fade * 0.9);
      // Im Inneren erstarren Splitter.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.4;
        pxBlock(ctx, x + Math.cos(a) * r * 0.55 - 1.5, cy + Math.sin(a) * r * 0.55 - 1.5, 3, 3, i % 2 ? accent : color, fade * 0.55);
      }
      ultRing(ctx, x, cy + r, 16, 5, 4, color, fade * 0.45, 1);
      break;
    }
    case 'afterimage': {
      const n = Math.max(3, Math.min(6, count));
      const dir = Math.cos(angle) >= 0 ? 1 : -1;
      for (let i = n - 1; i >= 0; i--) {
        const q = i / (n - 1);
        const ax = x - dir * q * size * 1.15 * (1 - p * 0.35);
        const ay = y - 46 - q * 6;
        const alpha = fade * (0.12 + (1 - q) * 0.55);
        pxBlock(ctx, ax - 7, ay - 40, 14, 14, color, alpha);
        pxBlock(ctx, ax - 9, ay - 24, 18, 26, color, alpha);
        pxBlock(ctx, ax - 7, ay + 2, 6, 18, color, alpha * 0.9);
        pxBlock(ctx, ax + 1, ay + 2, 6, 18, color, alpha * 0.9);
        if (i === 0) pxBlock(ctx, ax - 10, ay - 38, 20, 3, accent, fade * 0.9);
      }
      for (let i = 0; i < 3; i++) {
        const yy = y - 62 + i * 12;
        ultBolt(ctx, x - dir * size * 0.9, yy, x + dir * size * 0.7, yy + 4, i + 5, accent, fade * 0.6, 4);
      }
      break;
    }
    case 'wire': {
      const d = size * (1.2 + p * 0.6);
      const y0 = y - 52;
      const dx = Math.cos(angle) * d;
      const dy = Math.sin(angle) * d * 0.4;
      for (let i = 0; i <= 18; i++) {
        const q = i / 18;
        pxBlock(ctx, x + dx * q - 1, y0 + dy * q + Math.sin(q * Math.PI) * 6 - 1, 2, 2, i % 6 === 0 ? accent : '#dfe8ff', fade * 0.75);
      }
      if (p > 0.35) {
        const q = (p - 0.35) / 0.65;
        pxBlock(ctx, x + dx - 3, y0 + dy - 3, 6, 6, '#ffffff', (1 - q) * fade * 0.95);
      }
      for (let i = 0; i < 4; i++) {
        pxBlock(ctx, x + dx * (0.6 + i * 0.08) - 1.5, y0 + dy * 0.6 + 8 + i * 7, 3, 3, color, fade * 0.55);
      }
      break;
    }
    case 'volley': {
      const n = Math.max(3, Math.min(7, count));
      const dir = Math.cos(angle) >= 0 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const q = Math.max(0, Math.min(1, (p - i * 0.06) / 0.7));
        if (q <= 0) continue;
        const spread = i - (n - 1) / 2;
        const tx = x + spread * size * 0.32;
        const ty = y - 8 + (i % 2) * 5;
        const sx = tx - dir * size * 1.5;
        const sy = -30;
        const bx = sx + (tx - sx) * q;
        const by = sy + (ty - sy) * q * q;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.atan2(ty - sy, tx - sx));
        pxBlock(ctx, -9, -1.5, 18, 3, color, fade * 0.9);
        pxBlock(ctx, 7, -3, 5, 6, accent, fade * 0.9);
        ctx.restore();
        if (q >= 1) vfxArcRing(ctx, tx, ty, 8 + (p - i * 0.06) * 20, color, accent, fade * 0.6, 1);
      }
      break;
    }
    case 'grove': {
      const grow = Math.min(1, p * 1.8);
      const trunkH = size * (0.9 + grow * 0.9);
      pxBlock(ctx, x - 7, y - trunkH, 14, trunkH, '#3a2a1e', fade * 0.95);
      pxBlock(ctx, x - 4, y - trunkH, 6, trunkH, color, fade * 0.5);
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + (i / 9) * Math.PI;
        const rx = Math.cos(a) * size * 0.95;
        const ry = Math.sin(a) * size * 0.55;
        pxBlock(ctx, x + rx - 8, y - trunkH + ry - 8, 16, 16, i % 3 ? color : accent, fade * (0.22 + grow * 0.42));
      }
      // Wurzeln greifen in den Boden.
      for (let i = 0; i < 5; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        pxBlock(ctx, x + dir * (8 + i * 6) - 4, y - 6 + i, 10, 5, '#3a2a1e', fade * 0.8);
      }
      for (let i = 0; i < 8; i++) {
        const q = (p * 1.4 + i / 8) % 1;
        pxBlock(ctx, x - size * 0.8 + q * size * 1.6, y - trunkH - 20 + q * 44, 4, 6, i % 2 ? accent : color, fade * 0.5);
      }
      break;
    }
    case 'hawk': {
      const q = Math.min(1, p * 1.6);
      const dir = Math.cos(angle) >= 0 ? 1 : -1;
      const hx = x - dir * (1 - q) * size * 1.1;
      const hy = 62 + (y - 94 - 62) * q;
      pxBlock(ctx, hx - 4, hy - 4, 8, 13, color, fade * 0.95);
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < 5; i++) {
          pxBlock(ctx, hx + side * (6 + i * 7), hy - 7 + i * 2, 8, 6, i % 2 ? accent : color, fade * (0.85 - i * 0.1));
        }
      }
      pxBlock(ctx, hx - 2, hy + 8, 4, 6, accent, fade * 0.9);
      if (q >= 1) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          pxBlock(ctx, x + Math.cos(a) * (10 + p * 30) - 2, y - 34 + Math.sin(a) * (8 + p * 20) - 2, 4, 3, i % 2 ? '#ffffff' : accent, fade * 0.7);
        }
      }
      break;
    }
    case 'bloodring': {
      const r = size * (0.8 + p * 0.35);
      vfxArcRing(ctx, x, y, r, color, accent, fade * 0.85, 3);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + p * 0.6;
        const bx = x + Math.cos(a) * r;
        const by = y + Math.sin(a) * r * 0.34;
        pxBlock(ctx, bx - 2, by - 4, 4, 8, color, fade * 0.8);
        pxBlock(ctx, bx - 2, by + 4, 4, 5, accent, fade * 0.5);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        ultBolt(ctx, x + Math.cos(a) * r * 0.4, y - 30 + Math.sin(a) * r * 0.2, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.34, i + 4, color, fade * 0.55, 4);
      }
      break;
    }
    case 'warcry': {
      // Schallstoß: Ringe und Splitter fliegen vom Wirker nach vorn, der Boden bebt.
      for (let i = 0; i < 3; i++) {
        const rr = 14 + i * 12 + p * size * 0.75;
        ultRing(ctx, x, y - 36, rr, rr * 0.42, 4, i % 2 ? accent : color, fade * (0.5 - i * 0.1), 1);
      }
      for (let i = 0; i < count; i++) {
        const spread = (i / Math.max(1, count - 1) - 0.5) * 0.9;
        const a = angle + spread;
        const rr = 18 + p * size * 0.9;
        pxBlock(ctx, x + Math.cos(a) * rr - 2, y - 34 + Math.sin(a) * rr - 2, 4, 4, i % 3 === 0 ? accent : color, fade * 0.8);
      }
      ultRing(ctx, x, y, 20 + p * 54, 7 + p * 16, 4, color, fade * 0.45, 2);
      vfxSparks(ctx, x, y - 34, Math.max(3, count - 2), size * 0.7, color, accent, fade * 0.6, 21);
      break;
    }
    case 'dawn': {
      const horizonY = Math.max(64, y - size * 1.5);
      const open = Math.min(1, p * 1.8);
      const halfW = size * (0.9 + open * 0.9);
      pxBlock(ctx, x - halfW, horizonY, halfW * 2, 5, color, fade * 0.85);
      pxBlock(ctx, x - halfW, horizonY + 5, halfW * 2, 2, '#ffffff', fade * 0.5);
      for (let i = 0; i < 7; i++) {
        const bx = x - halfW + ((i + 0.5) / 7) * halfW * 2;
        const len = size * (0.9 + 0.35 * Math.sin(p * Math.PI + i));
        for (let k = 0; k < len / 7; k++) {
          pxBlock(ctx, bx - 2, horizonY + 8 + k * 7, 4, 6, i % 2 ? accent : color, fade * (0.55 - k * 0.02));
        }
      }
      break;
    }
    case 'sundisc': {
      const r = size * (0.45 + arrive * 0.55);
      const dy = y - size * 1.6;
      pixelDisc(ctx, x, dy, r, 4, color, fade * 0.35);
      pixelRing(ctx, x, dy, r, 4, 2, accent, fade * 0.85);
      pixelDisc(ctx, x, dy, r * 0.35, 3, '#ffffff', fade * 0.9);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU - p * 1.4;
        pxBlock(ctx, x + Math.cos(a) * (r + 18) - 1.5, dy + Math.sin(a) * (r + 18) * 0.5 - 1.5, 3, 3, i % 2 ? accent : color, fade * 0.6);
      }
      const len = Math.max(10, y - dy - 10);
      for (let i = 0; i < len / 6; i++) {
        pxBlock(ctx, x - 4, dy + 8 + i * 6, 8, 5, i % 3 ? color : '#ffffff', fade * (0.5 - i * 0.004));
      }
      break;
    }
    case 'mercy': {
      const fy = y - 110 + p * 70;
      const fx0 = x + Math.sin(p * 6) * 14;
      ctx.save();
      ctx.translate(fx0, fy);
      ctx.rotate(Math.sin(p * 4) * 0.5);
      pxBlock(ctx, -2, -14, 4, 28, '#ffffff', fade * 0.9);
      for (let i = 0; i < 3; i++) {
        pxBlock(ctx, -12 + i * 3, -10 + i * 5, 10, 4, accent, fade * 0.8);
        pxBlock(ctx, 2 - i * 2, -8 + i * 5, 10, 4, color, fade * 0.7);
      }
      ctx.restore();
      pixelRing(ctx, x, y - 16, 18 + p * 8, 3, 1, accent, fade * 0.4);
      break;
    }
    case 'halo': {
      const r = size * (0.9 + arrive * 0.2);
      ultRing(ctx, x, y - 46, r, r * 0.3, 4, color, fade * 0.7, 2);
      ultRing(ctx, x, y - 46, r * 0.8, r * 0.24, 4, accent, fade * 0.5, 1);
      for (let i = 0; i < 4; i++) {
        const a = -0.4 + i * 0.35;
        ultBolt(ctx, x + Math.cos(a) * r, y - 46 + Math.sin(a) * r * 0.3, x + Math.cos(a) * (r + 70), y - 34 + Math.sin(a) * 20, i + 8, accent, fade * 0.6, 4);
      }
      pixelRing(ctx, x, y - 6, r * 0.9, 4, 1, color, fade * 0.3);
      break;
    }
    case 'soulscythe': {
      const sweep = Math.min(1, p * 1.5);
      ctx.save();
      ctx.translate(x, y - 20);
      ctx.rotate(-0.6 + sweep * 0.9);
      pxBlock(ctx, -2, -size * 1.2, 4, size * 1.2, '#2a1a2e', fade * 0.9);
      for (let i = 0; i < 14; i++) {
        const q = i / 13;
        pxBlock(ctx, Math.cos(q * 1.6) * size * 0.9 - 4, -size * 1.2 + Math.sin(q * 1.6) * size * 0.5 - 10, 8, 20, q < 0.6 ? color : accent, fade * 0.85);
      }
      ctx.restore();
      for (let i = 0; i < count; i++) {
        const q = (p * 1.2 + i / count) % 1;
        pxBlock(ctx, x - size + q * size * 2, y - 54 - q * 40, 3, 5, accent, fade * (0.7 - q * 0.4));
      }
      break;
    }
    case 'soulstream': {
      const fromX = x + Math.cos(angle) * size * 1.2;
      const fromY = y - 34 + Math.sin(angle) * size * 0.4;
      for (let i = 0; i < 20; i++) {
        const q = i / 19;
        const sx = fromX + (x - fromX) * q;
        const sy = fromY + (y - 48 - fromY) * q + Math.sin(q * Math.PI) * 20 + Math.sin(q * 8 + p * 6) * 2.5;
        pxBlock(ctx, sx - 2, sy - 2, 4, 4, i % 3 ? color : accent, fade * 0.75);
      }
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + p * 2;
        pxBlock(ctx, x + Math.cos(a) * 26 - 2, y - 52 + Math.sin(a) * 12 - 2, 4, 4, accent, fade * 0.7);
      }
      break;
    }
    case 'plaguelance': {
      const len = size * 2.2;
      ctx.save();
      ctx.translate(x, y - 40);
      ctx.rotate(angle);
      for (let i = 0; i < len / 6; i++) {
        pxBlock(ctx, i * 6, -2, 6, 4, i < 4 ? accent : color, fade * 0.9);
      }
      pxBlock(ctx, len - 8, -6, 14, 12, '#ffffff', fade * 0.8);
      for (let i = 0; i < count; i++) {
        const q = hash01(i * 3.7);
        pxBlock(ctx, -20 - q * 40, -12 + q * 24 + Math.sin(p * 10 + i) * 4, 3, 3, i % 2 ? accent : '#1a2a12', fade * 0.7);
      }
      ctx.restore();
      break;
    }
    case 'bonechain': {
      const n = Math.max(4, Math.min(9, count));
      const len = size * (1.2 + p * 0.6);
      for (let i = 0; i < n; i++) {
        const q = (i + 1) / n;
        const bx = x + Math.cos(angle) * len * q;
        const by = y - 4 - Math.sin(q * Math.PI) * size * 0.7;
        pxBlock(ctx, bx - 4, by - 5, 8, 10, '#d8d0b8', fade * 0.9);
        if (i % 2 === 0) pxBlock(ctx, bx - 2, by - 3, 4, 6, accent, fade * 0.85);
      }
      for (let i = 0; i < 6; i++) {
        const q = i / 5;
        pxBlock(ctx, x + Math.cos(angle) * len * q - 1.5, y - 30 - Math.sin(q * Math.PI) * size * 0.45 - 1.5, 3, 3, color, fade * 0.5);
      }
      break;
    }
    case 'bonewall': {
      const r = size * (0.9 + arrive * 0.25);
      const rise = Math.min(1, p * 2);
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI + (i / 10) * Math.PI;
        const bx = x + Math.cos(a) * r;
        const by = y - Math.sin(a) * r * 0.85 * rise;
        pxBlock(ctx, bx - 3, by - 10, 6, 20, '#d8d0b8', fade * 0.8);
        pxBlock(ctx, bx - 9, by - 4, 18, 4, '#d8d0b8', fade * 0.7);
        if (i % 3 === 0) {
          pxBlock(ctx, bx - 6, by - 8, 12, 12, accent, fade * 0.5);
          pxBlock(ctx, bx - 2, by - 5, 4, 3, '#1a1220', fade * 0.8);
        }
      }
      ultRing(ctx, x, y, r, r * 0.22, 4, color, fade * 0.4, 1);
      break;
    }
    case 'ritual': {
      const r = size * (1.0 + p * 0.15);
      pixelRing(ctx, x, y - 4, r, 4, 2, color, fade * 0.7);
      pixelRing(ctx, x, y - 4, r * 0.7, 4, 1, accent, fade * 0.5);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + p * 0.4;
        pxBlock(ctx, x + Math.cos(a) * r * 0.85 - 3, y - 4 + Math.sin(a) * r * 0.3 - 3, 6, 6, i % 2 ? accent : color, fade * 0.75);
      }
      for (let i = 0; i < 3; i++) {
        const a = p * 1.8 + i * 2.09;
        const rr = r * 0.55;
        pxBlock(ctx, x + Math.cos(a) * rr - 4, y - 30 - Math.sin(a) * 14 - 4, 8, 8, accent, fade * 0.8);
        pxBlock(ctx, x + Math.cos(a) * rr - 2, y - 32 - Math.sin(a) * 14 - 2, 4, 4, '#ffffff', fade * 0.8);
      }
      break;
    }
    case 'spring': {
      const r = size * (0.6 + p * 0.7);
      pixelRing(ctx, x, y - 4, 10 + p * 8, 3, 2, color, fade * 0.85);
      for (let i = 0; i < 3; i++) {
        const q = (p + i * 0.18) % 1;
        ultRing(ctx, x, y - 4, 10 + q * r * 0.9, 4 + q * r * 0.28, 4, i % 2 ? accent : color, fade * (0.5 - q * 0.4), 1);
      }
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU;
        const rr = 10 + ((p * 1.5 + i / count) % 1) * r;
        pxBlock(ctx, x + Math.cos(a) * rr - 2, y - 2 + Math.sin(a) * rr * 0.3 - 2, 4, 3, i % 2 ? accent : '#ffffff', fade * 0.6);
      }
      for (let i = 0; i < 6; i++) {
        pxBlock(ctx, x - 14 + i * 6, y - 10 - ((p * 90 + i * 22) % 100), 4, 7, accent, fade * 0.45);
      }
      break;
    }
    case 'dawnsweep': {
      const q = Math.min(1, p * 1.4);
      const y0 = y - 46;
      const startX = x - Math.cos(angle) * size * 1.2;
      const endX = x + Math.cos(angle) * size * 1.2;
      const cx0 = startX + (endX - startX) * q;
      for (let i = 0; i < 7; i++) {
        pxBlock(ctx, cx0 - 30, y0 + (i - 3) * 7, 60, 4, i % 2 ? accent : color, fade * 0.7 * (1 - Math.abs(i - 3) * 0.12));
      }
      pxBlock(ctx, cx0 - 4, y0 - 26, 8, 60, '#ffffff', fade * 0.25);
      for (let i = 0; i < 10; i++) {
        const xq = startX + (endX - startX) * (i / 9);
        if (q > 0.001 && (xq - startX) / (endX - startX || 1) <= q) pxBlock(ctx, xq - 3, y - 6, 6, 4, color, fade * 0.35);
      }
      vfxSparks(ctx, cx0, y0, count, size * 0.7, color, accent, fade * 0.5, 13);
      break;
    }
  }
}

function vfxSparks(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  count: number,
  radius: number,
  color: string,
  accent: string,
  alpha: number,
  seed = 1,
) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + hash01(seed + i) * 0.9;
    const r = radius * (0.35 + hash01(seed + i * 3.1) * 0.65);
    const size = 2.4 + hash01(seed + i * 7.7) * 3.4;
    pxBlock(
      ctx,
      x + Math.cos(a) * r - size / 2,
      y + Math.sin(a) * r * 0.72 - size / 2,
      size,
      size,
      i % 3 === 0 ? accent : color,
      alpha,
    );
  }
}

/** Hilfsfunktion für aufsteigende Staubpartikel. */
function arrayLift(p: number, i: number): number {
  return Math.min(20, p * (8 + (i % 4) * 4));
}
