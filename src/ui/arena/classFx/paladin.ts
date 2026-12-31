/**
 * Paladin T3 (Himmelswächter) und T4 (Seraph des Lichts).
 * Goldene Sonnenschilde, Morgenlicht, ein steigender Seraph und sieben Schwerter.
 */
import type { ArenaFx } from '../timeline';
import type { ClassRecipes } from './index';
import {
  TAU,
  burstSparks,
  clamp01,
  drawDome,
  drawFigure,
  drawFissureLine,
  drawHalo,
  drawPillar,
  drawSigil,
  drawWeapon,
  drawWings,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  risingMotes,
  seg,
  span,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  impactBeamLance,
  impactBladeFall,
  impactDawnBeam,
  ovDawn,
  ovHalo,
  ovShieldAura,
  ovWeapon,
  ovWings,
} from './templates';

const GOLD = makePal('#ffe36e', '#fff6d8');
const RADIANT = makePal('#ffd166', '#ffffff');
const WARM = makePal('#ffe9a8', '#ffffff');

/** Paladin T3 – Morgenbollwerk: Sonnenschild fährt aus dem Boden, Morgenlicht bricht darüber, Kuppel. */
function stageBulwark(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  // Frontgebunden: dieselbe Front für jedes Ziel, unabhängig von der Reihe.
  const reach = fx.toX == null ? 130 : Math.max(130, Math.abs(fx.toX - fx.x));
  const front = Math.min(920, fx.x + reach);
  withOpaqueFrame(ctx, 420, 262, 200, 216, front, gy, (p) => {
    // Auftakt: Sonnensigill vor der Front
    drawSigil(p, 0, 0.5, 42, 12.6, GOLD, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.3, 'sun');
    // Schild fährt aus dem Boden
    const rise = 0.22 + 0.78 * ease.outCubic(span(t, 0, 0.28));
    const sy = lerp(30, -44, rise);
    const halfW = 20;
    // Schildfläche: oben rund, unten spitz zulaufend
    p.shade(-halfW - 4, sy - 58, halfW + 4, sy + 40, (x, y, o) => {
      const dx = x / halfW;
      const dyTop = (y - sy) / 50;
      const dyBot = (y - sy) / 78;
      if (y > sy) {
        if (Math.abs(dx) + dyBot * 0.96 > 1) return;
      } else {
        if (dx * dx + dyTop * dyTop > 1) return;
      }
      const edge = y > sy ? 1 - (Math.abs(dx) + dyBot * 0.96) : 1 - Math.sqrt(dx * dx + dyTop * dyTop);
      if (edge < 0.13) {
        o.c = GOLD.white;
        o.a = 0.95 * fade;
        return;
      }
      o.c = edge < 0.24 ? GOLD.light : dyTop < -0.1 ? GOLD.mid : GOLD.base;
      o.a = (edge < 0.24 ? 0.86 : 0.62 + 0.22 * (1 - Math.abs(dx))) * fade;
    });
    // Sonnenrad auf dem Schild
    p.arc(0, sy - 2, 11, 2.6, 0, TAU, (_u, v) => (v > 0.5 ? GOLD.white : GOLD.pale), () => 0.95 * fade);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * 0.8;
      p.line(Math.cos(a) * 13, sy - 2 + Math.sin(a) * 13, Math.cos(a) * 20, sy - 2 + Math.sin(a) * 20, () => (i % 2 ? GOLD.pale : GOLD.accentPale), () => 0.85 * fade);
    }
    p.circle(0, sy - 2, 4.2, (d) => (d < 0.5 ? GOLD.white : GOLD.pale), () => 0.95 * fade);
    p.glow(0, sy - 4, 70, GOLD.light, 0.34 * fade);
    ellipseRing(p, 0, 0.5, 34, 10, 2.2, GOLD.pale, 0.75 * fade * rise);
    // Morgenlicht bricht über dem Schild
    const light = ease.outCubic(span(t, 0.26, 0.2));
    if (light > 0.01) {
      const k = light * fade;
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.24;
        const len = 72 + (3 - Math.abs(i - 3)) * 18 * light;
        p.beam(Math.cos(a) * 24, -128 + Math.sin(a) * 10, Math.cos(a) * (24 + len), -128 + Math.sin(a) * (10 + len * 0.9), 4.6, (u) => (u > 0.72 ? GOLD.white : u > 0.4 ? GOLD.pale : GOLD.light), (u) => 0.85 * k * (1 - u * 0.7));
      }
      p.glow(0, -128, 64, GOLD.light, 0.34 * k);
      ellipseRing(p, 0, -128, 34 * light, 10 * light, 2.2, GOLD.pale, 0.82 * k);
    }
    // Die Front wird geblendet
    if (t > 0.28) {
      const bq = span(t, 0.28, 0.26);
      if (bq < 1) {
        const k = Math.sin(Math.PI * bq) * fade;
        flashAt(p, 6, -62, 22 + 12 * k, GOLD, k * 0.9);
        for (let i = 0; i < 4; i++) {
          ellipseRing(p, 16 + i * 22, -64, 10 + 18 * bq, 5 + 9 * bq, 1.8, GOLD.pale, 0.7 * k * (1 - i * 0.18));
        }
      }
    }
    // Gruppe steht in einer Kuppel (links hinter der Front)
    const dome = ease.outCubic(span(t, 0.6, 0.18));
    if (dome > 0.01) {
      drawDome(p, -84, 0.5, 66, GOLD, 0.82 * dome * fade, dome, { ribs: 5 });
      ellipseRing(p, -84, 0.5, 66 * dome, 18.6 * dome, 2.4, GOLD.pale, 0.78 * dome * fade);
      for (let i = 0; i < 5; i++) {
        const sx = -116 + i * 16;
        p.sparkle(sx, -10 - 4 * Math.sin(t * 14 + i), 2.2, GOLD.pale, GOLD.white, 0.72 * dome * fade);
      }
    }
    // Bleibende Barriere: zwei Lichtpfeiler links und rechts der Front
    const pillar = span(t, 0.2, 0.2) * fade;
    if (pillar > 0.01) {
      drawPillar(p, -44, 0.5, 58 * pillar, 9, GOLD, 0.6 * pillar, 9);
      drawPillar(p, 40, 0.5, 58 * pillar, 9, GOLD, 0.6 * pillar, 10);
    }
    risingMotes(p, t, {
      seed: 0x7c01,
      count: 18,
      x: [-96, 40],
      y: 0,
      t0: 0.02,
      d: [0, 0.34],
      rise: [24, 76],
      life: [0.3, 0.55],
      colors: [GOLD.light, GOLD.pale, GOLD.white],
      sparkleEvery: 3,
    });
  });
}

/** Paladin T4 – Siebenurteil: Seraph steigt, sechs Flügel, sieben Schwerter, das letzte bleibt stehen. */
function stageSevenjudgment(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.82, 0.18);
  const target = fx.toX ?? fx.x + 240;
  const cx = Math.max(250, Math.min(750, (fx.x + target) / 2));
  const casterL = Math.round((fx.x - cx) / 2);
  withOpaqueFrame(ctx, 490, 304, 245, 238, cx, gy, (p) => {
    // Auftakt: Seraphsockel und Sonnensigill
    drawSigil(p, casterL, 0.5, 40, 12, RADIANT, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.2, 'sun');
    ellipseRing(p, 0, 0.5, 186, 40, 3, GOLD.mid, 0.46 * fade * (0.35 + 0.65 * span(t, 0, 0.16)));
    // Der Seraph steigt auf
    const rise = 0.16 + 0.84 * ease.outCubic(span(t, 0, 0.26));
    const sBase = 0.5 - rise * 30;
    drawFigure(p, casterL, sBase, 74, 'seraph', GOLD, 0.92 * fade, 1);
    drawHalo(p, casterL, sBase - 86, 22 * (0.5 + 0.5 * rise), 6.6, GOLD, 0.95 * fade, t * 2.2, 7);
    p.beam(casterL, 0.5, casterL, sBase - 40, 26, (_u, v) => (v < 0.35 ? GOLD.white : v < 0.7 ? GOLD.pale : GOLD.mid), () => 0.34 * fade * rise);
    p.glow(casterL, sBase - 34, 50, GOLD.light, 0.3 * fade);
    // Sechs Flügel entfalten sich (zwei Dreierpaare)
    const wings = ease.outCubic(span(t, 0.22, 0.22));
    if (wings > 0.01) {
      drawWings(p, casterL, sBase - 48, 98, GOLD, 0.9 * fade * wings, wings, 4, 0.5);
      drawWings(p, casterL, sBase - 34, 70, WARM, 0.8 * fade * wings, wings, 3, 0.78);
      for (let i = 0; i < 6; i++) {
        const a = 0.2 + i * 0.26;
        p.sparkle(casterL + Math.cos(a) * 76 * wings, sBase - 54 - Math.sin(a) * 44 * wings, 2.2, GOLD.pale, GOLD.white, 0.72 * wings * fade);
        p.sparkle(casterL - Math.cos(a) * 76 * wings, sBase - 54 - Math.sin(a) * 44 * wings, 2.2, GOLD.pale, GOLD.white, 0.72 * wings * fade);
      }
    }
    // Sieben Schwerter fallen in einer Reihe
    for (let i = 0; i < 7; i++) {
      const bx = -170 + i * 52;
      const last = i === 6;
      const t0 = last ? 0.64 : 0.42 + i * 0.026;
      const fallDur = last ? 0.11 : 0.085;
      const u = span(t, t0, fallDur);
      if (u <= 0) continue;
      const landed = u >= 1;
      const len = last ? 84 : 56;
      const groundY = last ? -12 : -20;
      const tipY = landed ? groundY : lerp(-234, groundY, ease.inQuad(u));
      if (landed) {
        const la = t - (t0 + fallDur);
        const lf = 1 - seg(la, 0, 0.08);
        if (lf > 0.01) flashAt(p, bx, groundY - 6, (last ? 30 : 14) * (0.55 + 0.45 * lf), last ? RADIANT : GOLD, lf * fade);
        const rq = seg(la, 0, 0.16);
        if (rq > 0 && rq < 1) {
          ellipseRing(p, bx, 0.5, 8 + (last ? 76 : 26) * ease.outCubic(rq), 2.4 + (last ? 22 : 8) * ease.outCubic(rq), 2.4, last ? RADIANT.pale : GOLD.pale, 0.88 * (1 - rq) ** 0.8 * fade);
        }
      }
      drawWeapon(p, bx, tipY - len, len, Math.PI / 2, last ? RADIANT : GOLD, 0.94 * fade, last ? 'greatsword' : 'sword');
      if (!landed) {
        p.beam(bx, tipY - len, bx, tipY - len - 30 * u, 4, (uu) => (uu > 0.55 ? GOLD.pale : GOLD.mid), (uu) => 0.6 * (1 - uu) ** 1.3);
        p.glow(bx, tipY, 10, GOLD.light, 0.3 * fade);
      } else if (last) {
        // Das letzte Schwert bleibt im Boden stehen
        const gl = 0.6 + 0.4 * Math.sin(t * 16);
        p.glowLine(bx, groundY - len - 12, bx, groundY - 4, 22, GOLD.light, 0.34 * gl * fade);
        drawFissureLine(p, bx - 40, 0.5, bx + 40, 0.5, ease.outCubic(span(t, 0.74, 0.12)), GOLD, 0.9 * fade, 0x7d01, 3);
        // Brennende Marken am Boden
        for (let m = 0; m < 6; m++) {
          p.sparkle(-170 + m * 52, 0.5, 2.2, GOLD.pale, GOLD.white, 0.72 * fade * (0.5 + 0.5 * Math.sin(t * 15 + m)));
        }
      }
    }
    // Aufsteigende Lichtglut
    risingMotes(p, t, {
      seed: 0x7d02,
      count: 24,
      x: [-180, 200],
      y: 0,
      t0: 0.3,
      d: [0, 0.4],
      rise: [28, 92],
      life: [0.3, 0.56],
      colors: [GOLD.light, GOLD.pale, GOLD.white, WARM.pale],
      sparkleEvery: 4,
    });
    if (t > 0.42) {
      p.glow(0, 1, 170, GOLD.mid, 0.24 * fade * clamp01((t - 0.42) * 5) * (0.7 + 0.3 * Math.sin(t * 12)));
      burstSparks(p, -170 + 6 * 52, -14, t - 0.75, {
        count: 24,
        seed: 0x7d03,
        t0: 0,
        speed: [50, 150],
        life: [0.11, 0.22],
        colors: [GOLD.white, GOLD.pale, RADIANT.pale],
        gravity: 130,
        lift: 36,
        dir: -Math.PI / 2,
        spread: Math.PI * 0.8,
      });
    }
  });
}

export const paladinFx: ClassRecipes = {
  cast: {
    p3_sunwall: (ctx, fx) =>
      castStandard(ctx, fx, GOLD, false, { glyph: 'shield', hand: [8, -52], overlay: ovShieldAura(GOLD, false) }),
    p3_verdict: (ctx, fx) =>
      castStandard(ctx, fx, GOLD, false, { glyph: 'sun', hand: [8, -56], overlay: ovDawn(GOLD, false) }),
    p3_lance: (ctx, fx) =>
      castStandard(ctx, fx, GOLD, false, { glyph: 'sun', hand: [10, -52], overlay: ovDawn(GOLD, false, false) }),
    p4_radiant: (ctx, fx) =>
      castStandard(ctx, fx, RADIANT, true, { glyph: 'sun', hand: [0, -62], overlay: ovHalo(RADIANT, true) }),
    p4_condemn: (ctx, fx) =>
      castStandard(ctx, fx, RADIANT, true, { glyph: 'sun', hand: [12, -60], overlay: ovWeapon('greatsword', RADIANT, true) }),
    p4_aegis: (ctx, fx) =>
      castStandard(ctx, fx, WARM, true, { glyph: 'shield', hand: [8, -54], overlay: ovShieldAura(WARM, true) }),
    p4_seraph: (ctx, fx) =>
      castStandard(ctx, fx, GOLD, true, { glyph: 'sun', hand: [0, -60], overlay: ovWings(GOLD, true) }),
  },
  impact: {
    p3_sunwall: (ctx, fx) => impactDawnBeam(ctx, fx, GOLD, false, { pillars: true }),
    p3_verdict: (ctx, fx) => impactDawnBeam(ctx, fx, GOLD, false, { wide: true }),
    p3_lance: (ctx, fx) => impactBeamLance(ctx, fx, GOLD, false, { kind: 'light' }),
    p4_radiant: (ctx, fx) => impactDawnBeam(ctx, fx, RADIANT, true, { wide: true }),
    p4_condemn: (ctx, fx) => impactBladeFall(ctx, fx, RADIANT, true, { kind: 'sword', chains: true, seal: true }),
    p4_aegis: (ctx, fx) => impactDawnBeam(ctx, fx, WARM, true, { pillars: true }),
    p4_seraph: (ctx, fx) => impactBladeFall(ctx, fx, GOLD, true, { count: 6, kind: 'sword', spread: 44 }),
  },
  stages: {
    paladin_bulwark: stageBulwark,
    paladin_sevenjudgment: stageSevenjudgment,
  },
};
