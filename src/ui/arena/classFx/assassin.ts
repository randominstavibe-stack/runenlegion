/**
 * Assassine T3 (Meisterassassine) und T4 (Schattenfürst).
 * Violette Schatten, pinke Blutspuren, Klingen und ein Thron aus Nacht.
 */
import type { ArenaFx } from '../timeline';
import type { ClassRecipes } from './index';
import {
  TAU,
  burstShards,
  burstSparks,
  drawClone,
  drawFigure,
  drawSigil,
  drawThrone,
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
  slashSweep,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  impactCrownFall,
  impactRift,
  impactShadowCut,
  ovClones,
  ovWeapon,
  ovWings,
} from './templates';

const SHADOW = makePal('#b06bff', '#ff8ac0');
const NIGHT = makePal('#8a5cff', '#ff5c9a');
const NIGHT_DARK = makePal('#3a2668', '#b06bff');

/** Assassine T3 – Klingenkreis: Verschwinden, sechs Klingen im Kreis, Erscheinen, Bruch nach innen. */
function stageBladecircle(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const tx = fx.toX ?? fx.x + 200;
  const casterArena = Math.max(70, Math.min(930, fx.x));
  withOpaqueFrame(ctx, 400, 250, 200, 212, tx, gy, (p) => {
    const casterL = Math.round((casterArena - tx) / 2);
    // Beat 0: Der Assassine löst sich am Wirker in Rauch auf
    const vanish = span(t, 0, 0.16);
    if (vanish < 1) {
      ellipseRing(p, casterL, 0.5, 20 - 8 * vanish, 6 - 2 * vanish, 2.2, SHADOW.pale, 0.85 * (1 - vanish) * fade);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        p.dot(casterL + Math.cos(a) * (8 + 22 * vanish), -18 - vanish * 24 + Math.sin(a) * 6, i % 2 ? SHADOW.mid : SHADOW.deep, 0.8 * (1 - vanish));
      }
    }
    // Rauchfaden zum Ziel
    if (t < 0.3) {
      const q = span(t, 0.04, 0.22);
      p.beam(casterL, -22, lerp(casterL, -40, q), -30, 3.4, (_u, v) => (v < 0.4 ? SHADOW.deep : SHADOW.mid), () => 0.6 * (1 - q) * fade);
    }
    // Beat 0.3: Sechs Klingen fallen im Kreis um das Ziel
    const fallStart = 0.14;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.35;
      const bx = Math.cos(a) * 36;
      const by = Math.sin(a) * 12;
      const t0 = fallStart + i * 0.028;
      const u = span(t, t0, 0.09);
      if (u <= 0) continue;
      const landed = u >= 1;
      const tipY = landed ? by - 4 : lerp(-200, by - 4, ease.inQuad(u));
      const ang = Math.PI / 2 + (bx / 36) * 0.28;
      const len = 36;
      // Erscheinen des Assassinen in der Mitte (Beat 0.5)
      drawWeapon(p, bx - Math.cos(ang) * (len - 4), tipY - len + 2, len, ang, SHADOW, 0.94 * fade, 'dagger');
      if (landed) {
        const la = t - (t0 + 0.09);
        const lf = 1 - seg(la, 0, 0.08);
        if (lf > 0.01) flashAt(p, bx, by - 2, 8 + 6 * lf, SHADOW, lf * fade);
        const rq = seg(la, 0, 0.16);
        if (rq > 0 && rq < 1) ellipseRing(p, bx, by, 6 + 14 * ease.outCubic(rq), 2 + 4 * ease.outCubic(rq), 1.6, SHADOW.pale, 0.8 * (1 - rq) * fade);
      } else {
        p.beam(bx, tipY - len, bx, tipY - len + 22 * (1 - u), 3, (_uu, v) => (v < 0.4 ? SHADOW.pale : SHADOW.mid), (uu) => 0.5 * uu);
      }
    }
    // Assassine erscheint in der Mitte
    const appear = ease.outCubic(span(t, 0.3, 0.12)) * fade;
    if (appear > 0.01) {
      drawClone(p, -6, 0.5, 48, SHADOW, 0.55 * appear, 1, 0);
      drawFigure(p, 0, 0.5, 50, 'assassin', SHADOW, 0.95 * appear, 1);
      ellipseRing(p, 0, 0.5, 26, 8, 2, SHADOW.mid, 0.6 * appear);
    }
    // Beat 0.64: Der Kreis bricht nach innen
    if (t > 0.62) {
      const q = span(t, 0.62, 0.26);
      if (q < 1) {
        const k = (1 - q) ** 0.8 * fade;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU + 0.35;
          const rr = 36 * (1 - ease.inCubic(q) * 0.86);
          const bx = Math.cos(a) * rr;
          const by = Math.sin(a) * 12 * (1 - ease.inCubic(q) * 0.86);
          slashSweep(p, bx, by - 6, 20, a + 0.5, 0.55, 6, i % 2 ? SHADOW : NIGHT, k * 1.1, 1);
        }
        flashAt(p, 0, -26, 26 + 12 * (1 - q), SHADOW, (1 - q) * fade);
        ellipseRing(p, 0, 0.5, 10 + 88 * ease.outCubic(q), 3 + 25 * ease.outCubic(q), 2.8, SHADOW.pale, 0.9 * (1 - q) ** 0.75 * fade);
        const red = makePal('#d6303e', '#ff9e9e');
        burstShards(p, 0, -24, q * 0.26, {
          count: 14,
          seed: 0x9a01,
          t0: 0,
          speed: [45, 130],
          life: [0.14, 0.24],
          colors: [red.pale, red.mid, SHADOW.pale],
          gravity: 160,
          lift: 24,
          dir: -Math.PI / 2,
          spread: Math.PI,
          len: [1.8, 3.2],
        });
      }
    }
    // Kreisnarbe bleibt
    if (t > 0.2) {
      const mark = span(t, 0.2, 0.2) * fade;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        p.dot(Math.cos(a) * 36, 0.5 + Math.sin(a) * 12, SHADOW.mid, 0.55 * mark * (i % 2 ? 1 : 0.6));
      }
    }
    risingMotes(p, t, {
      seed: 0x9a02,
      count: 12,
      x: [-36, 36],
      y: 0,
      t0: 0.1,
      d: [0, 0.32],
      rise: [24, 62],
      life: [0.26, 0.46],
      colors: [SHADOW.light, SHADOW.pale, NIGHT.pale],
      sparkleEvery: 3,
    });
  });
}

/** Assassine T4 – Nachtthron: Thron steigt, Mantel wird zu Flügeln, Nacht fällt, zwei Klingen kreuzen sich. */
function stageNightthrone(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.82, 0.18);
  withOpaqueFrame(ctx, 300, 262, 150, 224, fx.x, gy, (p) => {
    // Auftakt: Thronsigill
    drawSigil(p, 0, 0.5, 34, 10.5, NIGHT, 0.72 * fade * (0.35 + 0.65 * span(t, 0, 0.14)), t, 'void');
    // Thron steigt aus dem Boden
    const rise = 0.12 + 0.88 * ease.outCubic(span(t, 0, 0.3));
    const th = 104 * rise;
    // Sockelblock
    for (let i = 0; i < 5; i++) {
      const sx = -46 + i * 19;
      p.beam(sx, 0.5, sx, 0.5 - 8 - 10 * rise, 14, (_u, v) => (v < 0.5 ? NIGHT_DARK.dim : NIGHT_DARK.mid), () => 0.95 * fade);
      p.dot(sx, -9 - 10 * rise, NIGHT.mid, 0.8 * fade);
    }
    drawThrone(p, 0, -8, 58, th, NIGHT_DARK, 0.96 * fade);
    p.glow(0, -8 - th * 0.55, 46, NIGHT.mid, 0.3 * fade);
    // Thronstufe bleibt
    ellipseRing(p, 0, 0.5, 58, 15, 2.4, NIGHT.pale, 0.72 * fade, t * 0.7);
    // Mantel wird zu Flügeln
    const wings = ease.outCubic(span(t, 0.26, 0.22));
    if (wings > 0.01) {
      drawWings(p, -2, -44, 84, NIGHT, 0.92 * wings * fade, wings, 5, 0.54);
      // Flügelfedern aus Schatten
      for (let i = 0; i < 6; i++) {
        const a = 0.35 + i * 0.2;
        p.dot(Math.cos(a) * 64 * wings, -58 - Math.sin(a) * 34 * wings, NIGHT.pale, 0.7 * wings * fade);
        p.dot(-Math.cos(a) * 64 * wings, -58 - Math.sin(a) * 34 * wings, NIGHT.light, 0.7 * wings * fade);
      }
    }
    // Nacht fällt über das Feld
    const night = ease.outCubic(span(t, 0.54, 0.22)) * fade;
    if (night > 0.01) {
      p.shade(-150, -224, 150, 38, (x, y, o) => {
        const ex = x / 150;
        const ey = (y + 84) / 138;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d > 1.02) return;
        o.c = NIGHT_DEEP;
        o.a = 0.46 * night * (0.55 + 0.45 * Math.min(1, d));
      });
      // Sternenlose Schwärze mit blassen Rändern
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + t * 0.8;
        p.sparkle(Math.cos(a) * 118, -84 + Math.sin(a) * 106, 2.2, NIGHT.mid, NIGHT.pale, 0.6 * night * (0.5 + 0.5 * Math.sin(t * 16 + i)));
      }
    }
    // Zwei Klingen kreuzen sich
    const cross = ease.outCubic(span(t, 0.74, 0.16));
    if (cross > 0.01) {
      const cx = 0;
      const cy = -42;
      const off = (1 - cross) * 46;
      drawWeapon(p, cx - 10 - off, cy + 26, 74, -1.02, NIGHT, 0.95 * fade, 'sword');
      drawWeapon(p, cx + 10 + off, cy + 26, 74, -2.12, SHADOW, 0.95 * fade, 'sword');
      if (cross > 0.55) {
        const q = (cross - 0.55) / 0.45;
        slashSweep(p, 0, -44, 58, -1.56, 1.0, 9, NIGHT, Math.sin(Math.PI * q) * fade * 1.1, 1);
        slashSweep(p, 0, -44, 46, -0.4, 0.7, 6, SHADOW, Math.sin(Math.PI * q) * fade * 0.8, 1);
        flashAt(p, 0, -44, 24 + 14 * Math.sin(Math.PI * q), NIGHT, Math.sin(Math.PI * q) * fade);
        ellipseRing(p, 0, 0.5, 30 + 70 * q, 8 + 20 * q, 2.6, SHADOW.pale, 0.86 * Math.sin(Math.PI * Math.min(1, q * 1.15)) * fade);
      }
    }
    burstSparks(p, 0, -44, t, {
      count: 20,
      seed: 0x9b01,
      t0: 0.76,
      speed: [50, 140],
      life: [0.14, 0.26],
      colors: [NIGHT.white, SHADOW.pale, NIGHT.light],
      gravity: 90,
    });
  });
}

const NIGHT_DEEP = 0xff100820;

export const assassinFx: ClassRecipes = {
  cast: {
    a3_garrote: (ctx, fx) =>
      castStandard(ctx, fx, SHADOW, false, { glyph: 'moon', hand: [14, -56] }),
    a3_mirror: (ctx, fx) =>
      castStandard(ctx, fx, SHADOW, false, { glyph: 'star', hand: [6, -48], overlay: ovClones(SHADOW, false) }),
    a3_umbra: (ctx, fx) =>
      castStandard(ctx, fx, SHADOW, false, { glyph: 'void', hand: [4, -46], overlay: ovClones(SHADOW, false) }),
    a4_execution: (ctx, fx) =>
      castStandard(ctx, fx, NIGHT, true, { glyph: 'moon', hand: [16, -50], overlay: ovWeapon('dagger', NIGHT, true) }),
    a4_phantom: (ctx, fx) =>
      castStandard(ctx, fx, NIGHT, true, { glyph: 'moon', hand: [6, -48], overlay: ovClones(NIGHT, true) }),
    a4_void: (ctx, fx) =>
      castStandard(ctx, fx, NIGHT, true, { glyph: 'void', hand: [4, -48], overlay: ovClones(NIGHT, true) }),
    a4_crown: (ctx, fx) =>
      castStandard(ctx, fx, NIGHT, true, { glyph: 'moon', hand: [0, -58], overlay: ovWings(NIGHT, true, false) }),
  },
  impact: {
    a3_garrote: (ctx, fx) => impactShadowCut(ctx, fx, SHADOW, false, { wire: true }),
    a3_mirror: (ctx, fx) => impactShadowCut(ctx, fx, SHADOW, false, { clones: true }),
    a3_umbra: (ctx, fx) => impactRift(ctx, fx, SHADOW, false),
    a4_execution: (ctx, fx) => impactShadowCut(ctx, fx, NIGHT, true, { thin: true, soul: true }),
    a4_phantom: (ctx, fx) => impactShadowCut(ctx, fx, NIGHT, true, { clones: true }),
    a4_void: (ctx, fx) => impactRift(ctx, fx, NIGHT, true),
    a4_crown: (ctx, fx) => impactCrownFall(ctx, fx, NIGHT, true, { dark: true }),
  },
  stages: {
    assassin_bladecircle: stageBladecircle,
    assassin_nightthrone: stageNightthrone,
  },
};
