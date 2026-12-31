/**
 * Beschwörer T3 (Seelenfürst) und T4 (Lichkönig).
 * Violette Seelen, Knochenwälle, Gräber, Throne und grüne Seuchenglut.
 */
import type { ArenaFx } from '../timeline';
import type { ClassRecipes } from './index';
import {
  burstShards,
  burstSparks,
  clamp01,
  drawChain,
  drawFissure,
  drawPortal,
  drawRift,
  drawSigil,
  drawSoul,
  drawThrone,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  risingMotes,
  span,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  drawRisenFigure,
  impactBeamLance,
  impactChains,
  impactRift,
  impactScythe,
  impactSoulStream,
  ovRitual,
  ovShieldAura,
  ovWeapon,
} from './templates';

const VIOLET = makePal('#8f6bff', '#c8ffb0');
const LICH = makePal('#7a4cff', '#9be86a');
const BONE = makePal('#d8d0e8', '#b8ff8a');
const PLAGUE = makePal('#9be86a', '#d8ffc0');
const SOUL = makePal('#b08cff', '#d8ffc0');

/** Beschwörer T3 – Doppelgrab: Zwei Gräber brechen auf, zwei Untote steigen empor, Seelenfluss. */
function stageDoublegrave(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const target = fx.toX ?? fx.x + 200;
  const cx = Math.max(230, Math.min(770, (fx.x + target) / 2));
  withOpaqueFrame(ctx, 460, 286, 230, 232, cx, gy, (p) => {
    // Auftakt: Totenkreis über der Mitte
    drawSigil(p, 0, 0.5, 48, 14.4, VIOLET, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, -t * 1.1, 'skull');
    const graves = [-122, 92];
    for (let g = 0; g < 2; g++) {
      const gx = graves[g];
      // Grab bricht auf
      const crack = 0.1 + 0.9 * ease.outCubic(span(t, 0, 0.24));
      drawFissure(p, gx, 0.5, 44, 13, crack, VIOLET, 0.92 * fade, 0x5e00 + g * 7, 6);
      ellipseRing(p, gx, 0.5, 42 * crack, 12 * crack, 2.6, VIOLET.pale, 0.82 * fade);
      // Grabstein-Platten (Erdklumpen)
      for (let i = 0; i < 5; i++) {
        const sx = gx - 34 + i * 17;
        const h = (5 + (i % 3) * 3) * crack;
        p.beam(sx, 0.5, sx + (i % 2 ? 2 : -2), 0.5 - h, 6, (_u, v) => (v < 0.5 ? VIOLET.dim : VIOLET.base), () => 0.9 * fade);
      }
      // Untoter steigt empor
      const rise = ease.outCubic(span(t, 0.3 + g * 0.05, 0.24));
      if (rise > 0.01) {
        const k = Math.min(1, rise * 1.4) * fade;
        drawRisenFigure(p, gx, 0.5, 60, 'demon', g === 0 ? VIOLET : SOUL, 0.92 * k, rise);
        // Knochige Arme greifen nach vorn
        for (let a = 0; a < 2; a++) {
          const dir = a === 0 ? -1 : 1;
          const ang = -Math.PI / 2 + dir * (0.72 - 0.24 * rise);
          const len = 22 + 8 * rise;
          p.beam(gx + dir * 6 * rise, -24 * rise - 4, gx + dir * 6 * rise + Math.cos(ang) * len, -24 * rise - 4 + Math.sin(ang) * len, 3.4, (u) => (u > 0.6 ? LBONE.pale : LBONE.mid), (u) => 0.9 * k * (1 - u * 0.3));
          for (let f = -1; f <= 1; f++) {
            const fa = ang + f * 0.42;
            p.line(gx + dir * 6 * rise + Math.cos(ang) * len, -24 * rise - 4 + Math.sin(ang) * len, gx + dir * 6 * rise + Math.cos(ang) * len + Math.cos(fa) * 6, -24 * rise - 4 + Math.sin(ang) * len + Math.sin(fa) * 6, () => LBONE.pale, () => 0.85 * k);
          }
        }
        // Augen
        p.dot(gx - 3, -30 * rise - 18, PLAGUE.white, 0.9 * k);
        p.dot(gx + 3, -30 * rise - 18, PLAGUE.white, 0.9 * k);
        p.glow(gx, -28 * rise, 24, PLAGUE.light, 0.26 * k);
      }
    }
    // Seelenfluss zwischen den Gräbern (Beat 0.68)
    if (t > 0.28) {
      const flow = ease.outCubic(span(t, 0.28, 0.28));
      const k = flow * fade;
      const steps = 22;
      let px = graves[0] + 14;
      let py = -42;
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const x = lerp(graves[0] + 14, graves[1] - 14, u);
        const y = -42 - Math.sin(u * Math.PI) * (26 + 8 * Math.sin(t * 9)) + Math.sin(u * 16 - t * 10) * 4;
        if (u <= flow + 0.06) {
          p.beam(px, py, x, y, 5.4, (_uu, v) => (v < 0.36 ? SOUL.white : v < 0.7 ? SOUL.pale : PLAGUE.pale), (_uu, v) => 0.72 * k * (1 - v * v));
          p.beam(px, py, x, y, 2, () => SOUL.white, () => 0.85 * k);
          if (i % 4 === 0) p.sparkle(x, y - 3, 2.4, SOUL.pale, SOUL.white, 0.75 * k);
        }
        px = x;
        py = y;
      }
      // Seelenlicht fließt nach vorn und vergiftet das Feld
      const push = span(t, 0.56, 0.26);
      if (push > 0) {
        for (let i = 0; i < 4; i++) {
          const a = t * 3 + i * 1.6;
          drawSoul(p, lerp(graves[1], 214, clamp01(push + i * 0.06)), -46 - Math.sin(a) * 12, t + i, i % 2 ? PLAGUE : SOUL, 0.8 * fade * Math.sin(Math.PI * clamp01(push)), 1.05);
        }
        const poison = makePal('#7fdc5c', '#e2ffc8');
        for (let i = 0; i < 4; i++) {
          ellipseRing(p, 60 + i * 40, 0.5, 22, 6.6, 2, poison.mid, 0.62 * fade * Math.sin(Math.PI * clamp01(push)) * (0.6 + 0.4 * Math.sin(t * 14 + i)));
        }
      }
    }
    risingMotes(p, t, {
      seed: 0x5e10,
      count: 24,
      x: [-160, 200],
      y: 0,
      t0: 0.05,
      d: [0, 0.38],
      rise: [26, 82],
      life: [0.3, 0.58],
      colors: [VIOLET.light, VIOLET.pale, SOUL.pale, PLAGUE.pale],
      amp: 5,
      sparkleEvery: 4,
    });
  });
}

const LBONE = BONE;

/** Beschwörer T4 – Höllenthron: Thron zeichnet sich, Riss öffnet sich, Knochenwälle, Höllentyrann steigt. */
function stageHellthrone(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.82, 0.18);
  const target = fx.toX ?? fx.x + 220;
  const cx = Math.max(235, Math.min(765, (fx.x + target) / 2));
  withOpaqueFrame(ctx, 470, 304, 235, 242, cx, gy, (p) => {
    // Beat 0: Thron zeichnet sich auf dem Boden
    const draw = 0.12 + 0.88 * ease.outCubic(span(t, 0, 0.26));
    drawSigil(p, 0, 0.5, 58, 17.4, LICH, 0.8 * fade * draw, t * 1.1, 'void');
    drawSigil(p, -96, 0.5, 34, 10.2, PLAGUE, 0.62 * fade * draw, -t * 1.4, 'bone');
    drawSigil(p, 96, 0.5, 34, 10.2, PLAGUE, 0.62 * fade * draw, -t * 1.4, 'skull');
    // Thron aus Schatten (links der Mitte)
    drawThrone(p, -70, 0.5, 56, 104 * draw, LICH, 0.94 * fade);
    // Beat 0.26: Riss führt in die Hölle
    const open = ease.outCubic(span(t, 0.24, 0.22));
    if (open > 0.01) {
      const keep = open * (1 - ease.inCubic(span(t, 0.9, 0.1)));
      drawPortal(p, 40, 0.5, 62, 18, PLAGUE, 0.9 * fade, open, 5);
      drawRift(p, 40, 0, -218, -8, 34, keep, LICH, 0.95 * fade, 0x5f01);
      // Grüne Glut im Riss
      for (let i = 0; i < 4; i++) {
        const ey = -34 - i * 34;
        p.beam(26, ey, 54, ey + 4, 3, (u) => (u > 0.5 ? PLAGUE.white : PLAGUE.pale), () => 0.68 * open * fade * (0.6 + 0.4 * Math.sin(t * 16 + i)));
      }
    }
    // Beat 0.5: Knochenwälle fahren hoch
    const walls = ease.outCubic(span(t, 0.48, 0.2));
    if (walls > 0.01) {
      for (let i = 0; i < 7; i++) {
        const wx = -150 + i * 46;
        if (Math.abs(wx - 40) < 26) continue; // Riss freihalten
        const h = (26 + (i % 3) * 10) * walls;
        const k = walls * fade;
        p.beam(wx, 0.5, wx, 0.5 - h, 13, (_u, v) => (v < 0.3 ? LBONE.white : v < 0.66 ? LBONE.pale : LBONE.base), (_u, v) => 0.92 * k * (1 - 0.15 * v));
        p.beam(wx, 0.5, wx, 0.5 - h, 4, () => LBONE.mid, () => 0.8 * k);
        // Knochenplatten-Fugen
        for (let s = 1; s <= 2; s++) p.line(wx - 6, 0.5 - (h * s) / 3, wx + 6, 0.5 - (h * s) / 3, () => LBONE.dim, () => 0.75 * k);
        p.dot(wx, 0.5 - h, PLAGUE.pale, 0.9 * k);
        p.glow(wx, 0.5 - h * 0.5, 14, PLAGUE.mid, 0.24 * k);
      }
      // Ketten zwischen den Platten
      drawChain(p, -150, -34, 16, -40, 0, walls, LBONE, 0.82 * fade, 8, 1.2);
      drawChain(p, 64, -40, 126, -34, 0, walls, LBONE, 0.82 * fade, 8, 1.2);
    }
    // Beat 0.76: Der Höllentyrann steigt heraus
    const tyrant = ease.outCubic(span(t, 0.72, 0.22));
    if (tyrant > 0.01) {
      const k = Math.min(1, tyrant * 1.5) * fade;
      drawRisenFigure(p, 40, 0.5, 108, 'tyrant', LICH, 0.96 * k, tyrant);
      // Lichkrone und Augen
      p.beam(40 - 12, -108 * tyrant - 16, 40 + 12, -108 * tyrant - 16, 3.4, (u) => (u > 0.5 ? PLAGUE.white : PLAGUE.pale), () => 0.9 * k);
      p.dot(35, -94 * tyrant - 12, PLAGUE.white, k);
      p.dot(45, -94 * tyrant - 12, PLAGUE.white, k);
      p.glow(40, -60 * tyrant, 54, PLAGUE.light, 0.3 * k);
      // Aufreißende Arme
      for (let a = 0; a < 2; a++) {
        const dir = a === 0 ? -1 : 1;
        const ang = -Math.PI / 2 + dir * 0.86;
        const len = 34 + 14 * tyrant;
        p.beam(40 + dir * 10, -52 * tyrant, 40 + dir * 10 + Math.cos(ang) * len, -52 * tyrant + Math.sin(ang) * len, 6, (u) => (u > 0.6 ? LICH.pale : LICH.mid), (u) => 0.92 * k * (1 - u * 0.3));
        p.dot(40 + dir * 10 + Math.cos(ang) * len, -52 * tyrant + Math.sin(ang) * len, PLAGUE.white, k);
      }
      const q = span(t, 0.76, 0.2);
      if (q > 0 && q < 1) {
        ellipseRing(p, 40, 0.5, 14 + 96 * ease.outCubic(q), 4 + 29 * ease.outCubic(q), 2.8, PLAGUE.pale, 0.86 * (1 - q) ** 0.8 * fade);
        flashAt(p, 40, -46, 30 + 12 * (1 - q), PLAGUE, (1 - q) ** 0.7 * fade);
      }
    }
    // Alles wird vergiftet
    if (t > 0.3) {
      risingMotes(p, t, {
        seed: 0x5f02,
        count: 30,
        x: [-200, 210],
        y: 0,
        t0: 0.3,
        d: [0, 0.42],
        rise: [26, 94],
        life: [0.3, 0.6],
        colors: [PLAGUE.light, PLAGUE.pale, LICH.light, SOUL.pale],
        amp: 6,
        sparkleEvery: 4,
      });
      ellipseRing(p, -20, 0.5, 190, 44, 2.2, PLAGUE.mid, 0.42 * fade * (0.6 + 0.4 * Math.sin(t * 12)), t * 0.5);
    }
    burstSparks(p, 40, -20, t, {
      count: 22,
      seed: 0x5f03,
      t0: 0.76,
      speed: [50, 150],
      life: [0.12, 0.24],
      colors: [PLAGUE.white, PLAGUE.pale, LICH.pale],
      gravity: 100,
      lift: 34,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.85,
    });
    burstShards(p, 40, -30, t, {
      count: 12,
      seed: 0x5f04,
      t0: 0.74,
      speed: [40, 105],
      life: [0.16, 0.28],
      colors: [LBONE.pale, LBONE.light, LICH.pale],
      gravity: 130,
      lift: 30,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.9,
      len: [1.8, 3.4],
    });
  });
}

export const summonerFx: ClassRecipes = {
  cast: {
    s3_gravebind: (ctx, fx) =>
      castStandard(ctx, fx, VIOLET, false, { glyph: 'bone', hand: [8, -50], overlay: ovRitual(VIOLET, false, 'bone') }),
    s3_soulconduit: (ctx, fx) =>
      castStandard(ctx, fx, VIOLET, false, { glyph: 'skull', hand: [6, -48], overlay: ovRitual(VIOLET, false, 'skull') }),
    s3_ossuary: (ctx, fx) =>
      castStandard(ctx, fx, BONE, false, { glyph: 'shield', hand: [8, -54], overlay: ovShieldAura(BONE, false) }),
    s4_soulharvest: (ctx, fx) =>
      castStandard(ctx, fx, LICH, true, { glyph: 'skull', hand: [10, -54], overlay: ovWeapon('scythe', LICH, true) }),
    s4_darkritual: (ctx, fx) =>
      castStandard(ctx, fx, LICH, true, { glyph: 'skull', hand: [4, -52], overlay: ovRitual(LICH, true, 'void') }),
    s4_plaguelance: (ctx, fx) =>
      castStandard(ctx, fx, PLAGUE, true, { glyph: 'bone', hand: [8, -52], overlay: ovRitual(PLAGUE, true, 'bone') }),
    s4_legiongate: (ctx, fx) =>
      castStandard(ctx, fx, SOUL, true, { glyph: 'void', hand: [6, -50], overlay: ovRitual(SOUL, true, 'void') }),
  },
  impact: {
    s3_gravebind: (ctx, fx) => impactChains(ctx, fx, VIOLET, false, { bone: true }),
    s3_soulconduit: (ctx, fx) => impactSoulStream(ctx, fx, VIOLET, false),
    s3_ossuary: (ctx, fx) => impactChains(ctx, fx, BONE, false),
    s4_soulharvest: (ctx, fx) => impactScythe(ctx, fx, LICH, true),
    s4_darkritual: (ctx, fx) => impactSoulStream(ctx, fx, LICH, true),
    s4_plaguelance: (ctx, fx) => impactBeamLance(ctx, fx, PLAGUE, true, { kind: 'plague', wide: true }),
    s4_legiongate: (ctx, fx) => impactRift(ctx, fx, SOUL, true),
  },
  stages: {
    summoner_doublegrave: stageDoublegrave,
    summoner_hellthrone: stageHellthrone,
  },
};
