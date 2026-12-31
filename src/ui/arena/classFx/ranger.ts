/**
 * Waldläufer T3 (Meisterjäger) und T4 (Avatar der Natur).
 * Grüne Natur-Pixel mit Falken, Dornen und Weltbaumwurzeln.
 */
import type { ArenaFx } from '../timeline';
import type { ClassRecipes } from './index';
import {
  TAU,
  burstShards,
  drawRoots,
  drawSigil,
  drawThornCage,
  drawTree,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  risingMotes,
  rng,
  seg,
  span,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  impactBeamLance,
  impactHawkDive,
  impactRootBurst,
  impactVolley,
  ovBeast,
  ovBow,
  ovDawn,
  ovRitual,
} from './templates';

const GREEN = makePal('#7ee081', '#ffe9a0');
const FOREST = makePal('#46c46a', '#ffe36e');
const SUNPAL = makePal('#ffcf72', '#e6ffb0');

/** Waldläufer T3 – Dornenkäfig: Wurzeln schießen, Käfig schließt, Pfeilmarke. */
function stageThorncage(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const tx = fx.toX ?? fx.x + 180;
  withOpaqueFrame(ctx, 380, 250, 190, 210, tx, gy, (p) => {
    // Auftakt: Dornensigill und erste Ranken
    drawSigil(p, 0, 0.5, 40, 12, GREEN, (0.5 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.6, 'leaf');
    const grow = 0.1 + 0.9 * ease.outCubic(span(t, 0, 0.26));
    drawRoots(p, 0, 0.5, 52, 34, grow, GREEN, 0.92 * fade, 0x7a01, 5);
    const close = span(t, 0.04, 0.3);
    if (close > 0.01) {
      drawThornCage(p, 0, 0.5, 44, 96, close, GREEN, 0.95 * fade, 0x7a02);
    }
    // Käfig schnürt zu
    if (t > 0.28) {
      const q = span(t, 0.28, 0.22);
      if (q < 1) {
        ellipseRing(p, 0, 0.5, 12 + 74 * ease.outCubic(q), 3 + 21 * ease.outCubic(q), 2.6, GREEN.pale, 0.86 * (1 - q) ** 0.8 * fade);
        flashAt(p, 0, -44, 18 + 10 * (1 - q), GREEN, (1 - q) ** 0.7 * fade);
      }
    }
    // Pfeilmarke fährt herab
    if (t > 0.6) {
      const q = span(t, 0.6, 0.14);
      const y = lerp(-190, -50, ease.inQuad(q));
      const k = q < 1 ? 0.95 : 0.95 * fade;
      p.beam(-6, y - 30, 0, y, 4, (_u, v) => (v < 0.4 ? GREEN.white : GREEN.pale), () => k);
      p.beam(0, y, 0, y + 8, 4, () => GREEN.white, () => k);
      p.sparkle(0, y, 3.4, GREEN.pale, GREEN.white, k);
      if (q >= 1) {
        const la = t - 0.74;
        const lf = 1 - seg(la, 0, 0.1);
        if (lf > 0.01) flashAt(p, 0, -48, 24 * lf + 6, FOREST, lf * fade);
        const rq = seg(la, 0, 0.16);
        if (rq > 0 && rq < 1) ellipseRing(p, 0, 0.5, 10 + 62 * ease.outCubic(rq), 3 + 18 * ease.outCubic(rq), 2.4, FOREST.pale, 0.86 * (1 - rq) * fade);
      }
      // Regenschein für die Gruppe (linker Framebereich)
      const reg = span(t, 0.5, 0.2) * fade;
      if (reg > 0.01) {
        for (let i = 0; i < 3; i++) {
          ellipseRing(p, -116 + i * 22, 0.5, 18, 5.4, 1.8, FOREST.light, 0.62 * reg, 0, 0, TAU);
          p.sparkle(-116 + i * 22, -10, 2.2, FOREST.pale, FOREST.white, 0.72 * reg);
        }
      }
    }
    risingMotes(p, t, {
      seed: 0x7a03,
      count: 18,
      x: [-44, 44],
      y: 0,
      t0: 0.04,
      d: [0, 0.34],
      rise: [24, 66],
      life: [0.3, 0.55],
      colors: [GREEN.light, GREEN.pale, FOREST.pale],
      sparkleEvery: 3,
    });
    burstShards(p, 0, -20, t, {
      count: 16,
      seed: 0x7a04,
      t0: 0.06,
      speed: [26, 78],
      life: [0.3, 0.5],
      colors: [GREEN.pale, GREEN.light, GREEN.mid, FOREST.pale],
      gravity: 68,
      lift: 22,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.9,
      floor: 3,
      len: [2, 4],
    });
  });
}

/** Waldläufer T4 – Weltbaumgericht: Weltbaum bricht aus dem Boden, Äste fegen, Blätterregen, Wurzeln halten. */
function stageWorldtree(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const target = fx.toX ?? fx.x + 220;
  const cx = Math.max(250, Math.min(750, (fx.x + target) / 2));
  const casterL = Math.round((fx.x - cx) / 2);
  const targetL = Math.round((target - cx) / 2);
  withOpaqueFrame(ctx, 470, 290, 235, 232, cx, gy, (p) => {
    // Auftakt: Wurzelsigill über die ganze Breite
    ellipseRing(p, 0, 0.5, 190, 40, 3, FOREST.mid, 0.5 * fade * (0.35 + 0.65 * span(t, 0, 0.16)));
    drawSigil(p, -36, 0.5, 54, 16, FOREST, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.2, 'leaf');
    // Der Weltbaum wächst
    const grow = 0.05 + 0.95 * ease.outCubic(span(t, 0, 0.3));
    drawTree(p, -36, 0.5, 150, 74, grow, FOREST, 0.96 * fade, 0x7b01);
    // Äste fegen über die Reihen
    if (t > 0.22) {
      const sweep = span(t, 0.22, 0.2);
      for (let i = 0; i < 3; i++) {
        const a0 = Math.PI * 0.9 + i * 0.5;
        const a1 = a0 + 1.3 * ease.outCubic(sweep);
        const k = (1 - sweep * 0.55) * fade;
        const r = 86 - i * 12;
        p.arc(-36, -44 - i * 14, r, (u) => 9 * Math.sin(Math.PI * u), a0 * 0.3 - 0.4, a0 * 0.3 - 0.4 + a1 * 0.7 + 0.6, (u, v) => (v > 0.5 ? FOREST.white : u > 0.35 && u < 0.7 ? FOREST.pale : FOREST.mid), (u) => 0.62 * k * Math.sin(Math.PI * u));
      }
      flashAt(p, targetL, -40, 18 * (1 - sweep * 0.6), FOREST, 0.7 * (1 - sweep * 0.6) * fade);
    }
    // Blätterregen
    if (t > 0.46) {
      const r = rng(0x7b02);
      for (let i = 0; i < 34; i++) {
        const lx = r.range(-215, 225);
        const delay = r.range(0, 0.34);
        const life = r.range(0.28, 0.44);
        const q = (t - 0.46 - delay) / life;
        if (q <= 0 || q >= 1) continue;
        const y = -214 + q * 218;
        const x = lx + Math.sin(q * 7 + i) * 7;
        const col = i % 4 === 0 ? FOREST.white : i % 3 === 0 ? FOREST.pale : i % 2 ? FOREST.light : GREEN.light;
        p.line(x - 2, y - 1, x + 2, y + 1, (u) => (u > 0.5 ? col : FOREST.mid), () => 0.88 * fade * Math.sin(Math.PI * Math.min(1, q * 1.2)));
        if (i % 6 === 0) p.sparkle(x, y, 2, FOREST.pale, FOREST.white, 0.6 * fade);
      }
    }
    // Wurzeln halten das Feld
    const roots = ease.outCubic(span(t, 0.74, 0.14));
    if (roots > 0.01) {
      for (let i = 0; i < 4; i++) {
        drawRoots(p, -150 + i * 108, 0.5, 22, 26, roots, FOREST, 0.86 * roots * fade, 0x7b10 + i, 4);
      }
      ellipseRing(p, 0, 0.5, 200 * roots, 30 * roots, 2.4, FOREST.pale, 0.62 * roots * fade);
    }
    // Regenschein für die Gruppe
    const reg = ease.outCubic(span(t, 0.3, 0.24)) * fade;
    if (reg > 0.01) {
      ellipseRing(p, casterL, 0.5, 34, 10, 2, FOREST.pale, 0.8 * reg, t * 1.4);
      risingMotes(p, t, {
        seed: 0x7b03,
        count: 12,
        x: [casterL - 26, casterL + 26],
        y: 0,
        t0: 0.3,
        d: [0, 0.3],
        rise: [26, 62],
        life: [0.3, 0.5],
        colors: [FOREST.light, FOREST.pale, FOREST.white],
        sparkleEvery: 3,
      });
    }
    // Lichtschächte durch das Laub
    const shafts = span(t, 0.3, 0.25) * fade;
    if (shafts > 0.01) {
      for (let i = 0; i < 4; i++) {
        const a = -1.95 + i * 0.4;
        const x0 = -36 + Math.cos(a) * 30;
        const y0 = -110 + Math.sin(a) * 20;
        p.beam(x0, y0, x0 + Math.cos(a) * 92, y0 + 110, 4, (u) => (u > 0.7 ? FOREST.pale : FOREST.light), (u) => 0.34 * shafts * (1 - u));
      }
    }
  });
}

export const rangerFx: ClassRecipes = {
  cast: {
    r3_raptor: (ctx, fx) =>
      castStandard(ctx, fx, GREEN, false, { glyph: 'leaf', hand: [8, -52], overlay: ovBeast(GREEN, false) }),
    r3_thornfall: (ctx, fx) =>
      castStandard(ctx, fx, GREEN, false, { glyph: 'leaf', hand: [8, -52], overlay: ovBow(GREEN, false) }),
    r3_hunt: (ctx, fx) =>
      castStandard(ctx, fx, GREEN, false, { glyph: 'leaf', hand: [8, -50], overlay: ovBow(GREEN, false) }),
    r4_worldtree: (ctx, fx) =>
      castStandard(ctx, fx, FOREST, true, { glyph: 'leaf', hand: [0, -58], overlay: ovDawn(FOREST, true, true) }),
    r4_sunarrow: (ctx, fx) =>
      castStandard(ctx, fx, SUNPAL, true, { glyph: 'sun', hand: [8, -56], overlay: ovBow(SUNPAL, true) }),
    r4_leafstorm: (ctx, fx) =>
      castStandard(ctx, fx, FOREST, true, { glyph: 'leaf', hand: [4, -50], overlay: ovRitual(FOREST, true, 'leaf') }),
    r4_primal: (ctx, fx) =>
      castStandard(ctx, fx, FOREST, true, { glyph: 'leaf', hand: [6, -54], overlay: ovBeast(FOREST, true) }),
  },
  impact: {
    r3_raptor: (ctx, fx) => impactHawkDive(ctx, fx, GREEN, false),
    r3_thornfall: (ctx, fx) => impactVolley(ctx, fx, GREEN, false),
    r3_hunt: (ctx, fx) => impactBeamLance(ctx, fx, GREEN, false, { kind: 'thorn' }),
    r4_worldtree: (ctx, fx) => impactRootBurst(ctx, fx, FOREST, true),
    r4_sunarrow: (ctx, fx) => impactBeamLance(ctx, fx, SUNPAL, true, { kind: 'sun' }),
    r4_leafstorm: (ctx, fx) => impactVolley(ctx, fx, FOREST, true),
    r4_primal: (ctx, fx) => impactHawkDive(ctx, fx, FOREST, true),
  },
  stages: {
    ranger_thorncage: stageThorncage,
    ranger_worldtree: stageWorldtree,
  },
};
