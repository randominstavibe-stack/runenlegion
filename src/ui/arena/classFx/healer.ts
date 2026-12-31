/**
 * Heilerin T3 (Hohepriesterin) und T4 (Lichtavatarin).
 * Warmes Gold, Lichtwasser, Federn, Halo und eine aufsteigende Lichtkrone.
 */
import type { ArenaFx } from '../timeline';
import type { PixelPainter } from '../pixelfx';
import type { ClassRecipes } from './index';
import type { CastState } from './templates';
import {
  TAU,
  burstSparks,
  clamp01,
  drawCrown,
  drawFigure,
  drawFeather,
  drawHalo,
  drawPillar,
  drawSigil,
  drawWings,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  type Pal,
  risingMotes,
  rng,
  span,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  impactBeamLance,
  impactDawnBeam,
  impactHaloSpark,
  impactPulse,
  ovDawn,
  ovHalo,
} from './templates';

const WARM = makePal('#ffe9a8', '#ffffff');
const LIGHT = makePal('#ffd166', '#ffffff');
const PALE = makePal('#fff1c4', '#ffffff');
const LEAF = makePal('#b8e986', '#ffe9a8');

/** Heilerin T3 – Lebensquell: Fluss bricht auf, Wunden schließen, Fluss verdorrt die Gegner. */
function stageLifestream(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  // Frontgebunden: dieselbe Front für jedes Ziel, unabhängig von der Reihe.
  const reach = fx.toX == null ? 120 : Math.max(120, Math.abs(fx.toX - fx.x));
  const front = Math.min(920, fx.x + reach);
  withOpaqueFrame(ctx, 420, 254, 210, 214, front, gy, (p) => {
    const casterL = Math.round((fx.x - front) / 2);
    // Auftakt: Quellsigill vor der Front
    drawSigil(p, 0, 0.5, 40, 12, WARM, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.2, 'leaf');
    // Der Lichtfluss bricht auf und läuft nach vorn
    const grow = 0.22 + 0.78 * ease.outCubic(span(t, 0, 0.26));
    const x0 = casterL - 36;
    const x1 = x0 + grow * 300;
    const steps = 34;
    let px = x0;
    let py = 2;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const x = lerp(x0, x1, u);
      if (x > x1) break;
      const wave = Math.sin(u * 13 - t * 11) * 5.6 + Math.sin(u * 5 + t * 4) * 2;
      const y = 1 + wave;
      const edge = u > 0.94 || u < 0.05;
      p.beam(px, py, x, y, 10, (_uu, v) => (v < 0.34 ? WARM.white : v < 0.68 ? WARM.pale : LEAF.pale), (_uu, v) => 0.8 * fade * (1 - v * v * 0.8));
      p.beam(px, py, x, y, 3.4, () => WARM.white, () => 0.92 * fade);
      if (i % 3 === 0) {
        p.sparkle(x, y - 4, 2.2 + Math.sin(t * 14 + i), WARM.pale, WARM.white, 0.7 * fade);
        p.dot(x + 4, y + 7 + Math.sin(t * 9 + i) * 2, LEAF.pale, 0.7 * fade);
      }
      if (!edge) p.glow(x, y, 12, WARM.light, 0.22 * fade);
      px = x;
      py = y;
    }
    // Wunden schließen sich (Beat 0.3): Heilkreise an den Gruppenpositionen links der Front
    const heal = ease.outCubic(span(t, 0.28, 0.2)) * fade;
    if (heal > 0.01) {
      for (let i = 0; i < 3; i++) {
        const hx = casterL - 30 + i * 34;
        const pulse = 0.7 + 0.3 * Math.sin(t * 12 + i * 1.6);
        ellipseRing(p, hx, 0.5, 18 * heal, 5.4 * heal, 2, LEAF.pale, 0.82 * heal * pulse);
        // Heilkreuz
        const hy = -16 - 5 * Math.sin(t * 6 + i);
        p.beam(hx - 4, hy, hx + 4, hy, 2.2, () => WARM.white, () => 0.85 * heal * pulse);
        p.beam(hx, hy - 4, hx, hy + 4, 2.2, () => WARM.white, () => 0.85 * heal * pulse);
        p.glow(hx, hy, 12, LEAF.light, 0.3 * heal * pulse);
      }
      risingMotes(p, t, {
        seed: 0x6c01,
        count: 12,
        x: [casterL - 46, casterL + 40],
        y: 0,
        t0: 0.28,
        d: [0, 0.2],
        rise: [22, 58],
        life: [0.3, 0.5],
        colors: [LEAF.light, LEAF.pale, WARM.pale],
        sparkleEvery: 3,
      });
    }
    // Dorrung (Beat 0.62): Der Fluss läuft weiter und lässt die Gegner verdorren
    if (t > 0.58) {
      const q = span(t, 0.58, 0.24);
      const k = Math.sin(Math.PI * Math.min(1, q * 1.1)) * fade;
      if (k > 0.01) {
        const curse = makePal('#8a9a5c', '#d8c98a');
        for (let i = 0; i < 4; i++) {
          const dxp = 16 + i * 30;
          const pulse = 0.7 + 0.3 * Math.sin(t * 15 + i * 1.4);
          ellipseRing(p, dxp, 0.5, 16 + i * 2, 5, 2, curse.pale, 0.72 * k * pulse);
          // Dornenranken nach oben
          for (let s = 0; s < 3; s++) {
            const a = -Math.PI / 2 + (s - 1) * 0.5;
            p.beam(dxp, 0.5, dxp + Math.cos(a) * 16, 0.5 + Math.sin(a) * 20 * q, 2.6, (u) => (u > 0.5 ? curse.pale : curse.mid), (u) => 0.78 * k * (1 - u * 0.5));
            p.dot(dxp + Math.cos(a) * 16, 0.5 + Math.sin(a) * 20 * q, curse.pale, 0.85 * k);
          }
        }
        flashAt(p, 16, -24, 18 * k + 6, WARM, 0.7 * k);
        // Welke Blätter fallen
        const r = rng(0x6c10);
        for (let i = 0; i < 14; i++) {
          const lx2 = 10 + r.range(0, 180);
          const delay = r.range(0, 0.16);
          const life = r.range(0.16, 0.26);
          const wq = (t - 0.58 - delay) / life;
          if (wq <= 0 || wq >= 1) continue;
          const y = -48 + wq * 46;
          p.dot(lx2 + Math.sin(wq * 6 + i) * 4, y, i % 2 ? curse.mid : curse.pale, 0.72 * fade * (1 - wq * 0.5));
        }
      }
      // Flussader bleibt bis zum Ende
      const path = span(t, 0.58, 0.2) * fade;
      p.beam(casterL - 30, 0.5, 150, 0.5, 3, (u) => (u > 0.6 ? LEAF.pale : WARM.pale), (u) => 0.4 * path * Math.sin(Math.PI * clamp01(u)));
    }
    // Glanz auf dem Wasser
    if (t > 0.1) p.glow(casterL, 1, 80, WARM.light, 0.24 * fade * (0.7 + 0.3 * Math.sin(t * 9)));
  });
}

/** Heilerin T4 – Lichtkrone: Lichtsäule, Flügel, Krone öffnet sich, goldenes Feld, vollständige Heilung. */
function stageLightcrown(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.82, 0.18);
  withOpaqueFrame(ctx, 300, 282, 150, 240, fx.x, gy, (p) => {
    // Auftakt: goldener Bodenkreis
    drawSigil(p, 0, 0.5, 42, 12.6, LIGHT, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.1, 'sun');
    // Lichtsäule steigt auf
    const column = 0.3 + 0.7 * ease.outCubic(span(t, 0, 0.22));
    drawPillar(p, 0, 0.5, 190 * column, 26 + 4 * Math.sin(t * 10), WARM, 0.86 * fade, 0x6d01);
    drawFigure(p, 0, 0.5, 62, 'seraph', LIGHT, 0.95 * fade, 1);
    p.glow(0, -40, 64, LIGHT.light, 0.32 * fade);
    // Flügel aus Licht
    const wings = ease.outCubic(span(t, 0.22, 0.2));
    if (wings > 0.01) {
      drawWings(p, -2, -44, 86, LIGHT, 0.92 * fade * wings, wings, 5, 0.52);
      drawWings(p, -2, -34, 60, WARM, 0.82 * fade * wings, wings, 3, 0.76);
      for (let i = 0; i < 5; i++) {
        const a = 0.25 + i * 0.28;
        p.sparkle(Math.cos(a) * 66 * wings, -58 - Math.sin(a) * 36 * wings, 2.2, LIGHT.pale, LIGHT.white, 0.72 * wings * fade);
        p.sparkle(-Math.cos(a) * 66 * wings, -58 - Math.sin(a) * 36 * wings, 2.2, LIGHT.pale, LIGHT.white, 0.72 * wings * fade);
      }
    }
    // Krone öffnet sich über dem Haupt
    const crownOpen = ease.outCubic(span(t, 0.46, 0.2));
    if (crownOpen > 0.01) {
      const cy = -122 - 6 * crownOpen;
      const w = 48 * (0.55 + 0.45 * crownOpen);
      drawCrown(p, 0, cy, w, LIGHT, 0.96 * fade * crownOpen, { glow: true });
      drawHalo(p, 0, cy + 2, 34 * crownOpen, 9 * crownOpen, WARM, 0.85 * crownOpen * fade, t * 2, 8);
      const q = span(t, 0.48, 0.26);
      if (q > 0 && q < 1) {
        ellipseRing(p, 0, cy, 14 + 78 * ease.outCubic(q), 5 + 22 * ease.outCubic(q), 2.6, LIGHT.pale, 0.86 * (1 - q) ** 0.8 * fade);
        flashAt(p, 0, cy, 24 + 14 * (1 - q), LIGHT, (1 - q) ** 0.7 * fade);
      }
    }
    // Das Feld wird golden
    const field = ease.outCubic(span(t, 0.7, 0.18)) * fade;
    if (field > 0.01) {
      p.shade(-150, -240, 150, 42, (x, y, o) => {
        const hx = x / 150;
        const hy = (y + 84) / 150;
        // Weit außerhalb ohne hypot aussortieren; innen exakt wie bisher.
        if (hx * hx + hy * hy > 1.0404 + 1e-6) return;
        const d = Math.sqrt(hx * hx + hy * hy);
        if (d > 1.02) return;
        o.c = GOLD_FIELD;
        o.a = 0.26 * field * (0.5 + 0.5 * Math.min(1, d));
      });
      ellipseRing(p, 0, 0.5, 142 * field, 38 * field, 2.6, LIGHT.pale, 0.8 * field);
      ellipseRing(p, 0, 0.5, 96 * field, 26 * field, 1.8, WARM.pale, 0.6 * field, t * 0.8);
      // Vollständige Heilung: Kreuze und Funken ringsum
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.5;
        const hx = Math.cos(a) * 96;
        const hy = -34 + Math.sin(a) * 30;
        const pulse = 0.65 + 0.35 * Math.sin(t * 14 + i * 1.5);
        p.beam(hx - 4, hy, hx + 4, hy, 2.4, () => WARM.white, () => 0.9 * field * pulse);
        p.beam(hx, hy - 4, hx, hy + 4, 2.4, () => WARM.white, () => 0.9 * field * pulse);
        p.sparkle(hx, hy, 2.6, LIGHT.pale, LIGHT.white, 0.8 * field * pulse);
      }
    }
    // Kernglut der Säule
    p.beam(0, 0.5, 0, -176, 5, (u) => (u > 0.6 ? WARM.white : WARM.pale), (u) => 0.6 * fade * (1 - u * 0.5));
    risingMotes(p, t, {
      seed: 0x6d02,
      count: 22,
      x: [-64, 64],
      y: 0,
      t0: 0.02,
      d: [0, 0.42],
      rise: [30, 96],
      life: [0.3, 0.55],
      colors: [LIGHT.light, LIGHT.pale, WARM.pale, WARM.white],
      sparkleEvery: 3,
    });
    burstSparks(p, 0, -70, t, {
      count: 20,
      seed: 0x6d03,
      t0: 0.48,
      speed: [40, 130],
      life: [0.16, 0.3],
      colors: [LIGHT.white, LIGHT.pale, WARM.pale],
      gravity: 50,
    });
  });
}

const GOLD_FIELD = 0xff9ad8ff;

export const healerFx: ClassRecipes = {
  cast: {
    h3_wellspring: (ctx, fx) =>
      castStandard(ctx, fx, WARM, false, { glyph: 'leaf', hand: [0, -52], overlay: ovDawn(WARM, false, true) }),
    h3_sunburst: (ctx, fx) =>
      castStandard(ctx, fx, WARM, false, { glyph: 'sun', hand: [8, -56], overlay: ovDawn(WARM, false, true) }),
    h3_lifeline: (ctx, fx) =>
      castStandard(ctx, fx, WARM, false, { glyph: 'sun', hand: [10, -52], overlay: ovHalo(WARM, false) }),
    h4_dawnbreak: (ctx, fx) =>
      castStandard(ctx, fx, LIGHT, true, { glyph: 'sun', hand: [0, -60], overlay: ovDawn(LIGHT, true) }),
    h4_mercy: (ctx, fx) =>
      castStandard(ctx, fx, LIGHT, true, { glyph: 'sun', hand: [6, -48], overlay: ovMercys(LIGHT) }),
    h4_halo: (ctx, fx) =>
      castStandard(ctx, fx, LIGHT, true, { glyph: 'sun', hand: [0, -62], overlay: ovHalo(LIGHT, true) }),
    h4_judgment: (ctx, fx) =>
      castStandard(ctx, fx, LIGHT, true, { glyph: 'sun', hand: [8, -58], overlay: ovDawn(LIGHT, true, true) }),
  },
  impact: {
    h3_wellspring: (ctx, fx) => impactPulse(ctx, fx, WARM, false),
    h3_sunburst: (ctx, fx) => impactDawnBeam(ctx, fx, WARM, false, { wide: true }),
    h3_lifeline: (ctx, fx) => impactBeamLance(ctx, fx, WARM, false, { kind: 'light' }),
    h4_dawnbreak: (ctx, fx) => impactDawnBeam(ctx, fx, LIGHT, true),
    h4_mercy: (ctx, fx) => impactDawnBeam(ctx, fx, PALE, true, { pillars: true }),
    h4_halo: (ctx, fx) => impactHaloSpark(ctx, fx, LIGHT, true),
    h4_judgment: (ctx, fx) => impactDawnBeam(ctx, fx, LIGHT, true, { wide: true }),
  },
  stages: {
    healer_lifestream: stageLifestream,
    healer_lightcrown: stageLightcrown,
  },
};

/** Gnadenwunder: Eine einzelne Feder sinkt langsam und kreist über der Hand. */
function ovMercys(pal: Pal): (p: PixelPainter, st: CastState) => void {
  return (p, st) => {
    if (st.fade <= 0.01) return;
    const q = clamp01(st.age / Math.max(0.14, st.hit + 0.12));
    const fy = lerp(-152, -28, q);
    const fx2 = Math.sin(q * Math.PI * 2) * 15;
    drawFeather(p, fx2, fy, 0.5 + Math.sin(q * 6) * 0.3, 28, pal, 0.95 * st.fade);
    p.arc(fx2, fy, 17, 1.4, 0, TAU, (_u, v) => (v > 0.5 ? pal.pale : pal.light), () => 0.6 * st.fade);
    for (let i = 1; i <= 3; i++) {
      const qq = Math.max(0, q - i * 0.08);
      p.sparkle(Math.sin(qq * Math.PI * 2) * 15, lerp(-152, -28, qq), 2, pal.pale, pal.white, 0.6 * st.fade);
    }
    p.glow(fx2, fy, 22, pal.light, 0.3 * st.fade);
  };
}
