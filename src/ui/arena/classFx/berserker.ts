/**
 * Berserker T3 (Runenberserker) und T4 (Dämonenberserker).
 * Blutrote Ringe, Äxte, Höllenpforten und Dämonenfeuer.
 */
import type { ArenaFx } from '../timeline';
import type { ClassRecipes } from './index';
import {
  TAU,
  burstShards,
  burstSparks,
  drawFissure,
  drawPortal,
  drawRift,
  drawSigil,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  risingMotes,
  rng,
  seg,
  span,
  slashSweep,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  drawRisenFigure,
  impactAxeSplit,
  impactBlood,
  impactCleave,
  impactHellfire,
  impactShadowCut,
  ovClones,
  ovRitual,
  ovWeapon,
} from './templates';

const BLOOD = makePal('#ff5c6a', '#ffd76a');
const FIRE = makePal('#ff6a2a', '#ffe36e');
const HELL = makePal('#ff3d3d', '#ffd76a');
const EMBER = makePal('#ff8a4c', '#ffe36e');

/** Berserker T3 – Blutring: Ring schließt sich, ein Hieb, Blutfontäne. */
function stageBloodring(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const cx = Math.max(210, Math.min(790, (fx.x + (fx.toX ?? fx.x + 180)) / 2));
  withOpaqueFrame(ctx, 420, 250, 210, 212, cx, gy, (p) => {
    const r = 100 * Math.min(1, t / 0.2 + 0.36);
    // Auftakt: Ring aus Blutbögen schließt sich
    ellipseRing(p, 0, 0.5, r, r * 0.3, 4, BLOOD.mid, 0.9 * fade, t * 0.4, 0, Math.PI * 1.3);
    ellipseRing(p, 0, 0.5, r * 0.82, r * 0.25, 2, BLOOD.pale, 0.7 * fade, -t * 0.5, Math.PI * 0.4, Math.PI * 2);
    ellipseRing(p, 0, 0.5, r, r * 0.3, 2.2, BLOOD.pale, 0.75 * fade);
    // Tropfen und Flammen am Ring
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + t * 0.5;
      const bxp = Math.cos(a) * r;
      const byp = 0.5 + Math.sin(a) * r * 0.3;
      const bh = 6 + 4 * Math.sin(t * 18 + i * 1.4);
      p.beam(bxp, byp, bxp + Math.sin(i + t * 8) * 1.6, byp - bh, 3, (u) => (u > 0.5 ? BLOOD.pale : BLOOD.mid), (_u, v) => 0.8 * fade * (1 - v * v));
      if (i % 3 === 0) p.sparkle(bxp, byp - 4, 2.2, BLOOD.light, BLOOD.white, 0.7 * fade);
      if (i % 2 === 0) p.dot(bxp * 0.94, byp + 5, BLOOD.mid, 0.8 * fade);
    }
    // Duellmarkierung: Wirker- und Zielpfeiler
    const casterL = Math.round((fx.x - cx) / 2);
    const targetL = Math.round(((fx.toX ?? fx.x + 180) - cx) / 2);
    p.beam(casterL, 0.5, casterL, -9, 12, (_u, v) => (v < 0.4 ? BLOOD.pale : BLOOD.mid), () => 0.72 * fade);
    p.beam(targetL, 0.5, targetL, -9, 12, (_u, v) => (v < 0.4 ? BLOOD.pale : BLOOD.mid), () => 0.72 * fade);
    p.dot(casterL, -10, BLOOD.accentPale, 0.9 * fade);
    p.dot(targetL, -10, BLOOD.accentPale, 0.9 * fade);
    // Beat 0.34: Ein einziger Hieb
    if (t > 0.3) {
      const q = span(t, 0.3, 0.2);
      if (q < 1) {
        const k = (1 - q * 0.45) * fade;
        slashSweep(p, 0, -44, 92, -1.2 + q * 0.9, 1.15, 12, BLOOD, k * 1.05, 0.8);
        slashSweep(p, 0, -30, 84, -2.0 + q * 0.8, 0.6, 6, BLOOD, k * 0.75, 0.8);
        const fl = 1 - span(t, 0.3, 0.1);
        if (fl > 0.01) flashAt(p, 0, -48, 30 + 12 * fl, BLOOD, fl * fade);
      }
    }
    // Beat 0.66: Der Ring bricht, Blutfontäne
    if (t > 0.62) {
      const q = span(t, 0.62, 0.34);
      if (q < 1) {
        const k = (1 - q * 0.5) * fade;
        ellipseRing(p, 0, 0.5, r * (1 + q * 0.24), r * 0.3 * (1 + q * 0.24), 3, BLOOD.pale, 0.85 * (1 - q) * k);
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * TAU;
          const px2 = Math.cos(a) * r * (1 + q * 0.15);
          const py2 = 0.5 + Math.sin(a) * r * 0.3 - q * (26 + (i % 5) * 14);
          p.beam(px2, py2 + 6, px2 + Math.sin(i) * 1.4, py2 - 4, 4, (u) => (u > 0.5 ? BLOOD.accentPale : BLOOD.mid), () => (1 - q * 0.6) * 0.92 * fade);
          if (i % 4 === 0) p.sparkle(px2, py2, 2.4, BLOOD.pale, BLOOD.white, (1 - q) * fade);
        }
        burstSparks(p, 0, -8, q * 0.34, {
          count: 28,
          seed: 0x5b01,
          t0: 0,
          speed: [55, 155],
          life: [0.12, 0.26],
          colors: [BLOOD.white, BLOOD.pale, BLOOD.light, BLOOD.accentPale],
          gravity: 140,
          lift: 46,
          dir: -Math.PI / 2,
          spread: Math.PI * 0.8,
        });
        burstShards(p, 0, 0, q * 0.34, {
          count: 16,
          seed: 0x5b02,
          t0: 0,
          speed: [55, 135],
          life: [0.14, 0.26],
          colors: [BLOOD.pale, BLOOD.mid, BLOOD.light],
          gravity: 170,
          lift: 48,
          dir: -Math.PI / 2,
          spread: Math.PI * 0.85,
          floor: 3,
          len: [1.8, 3.4],
        });
      }
    }
    // Stehende Blutnebel-Markierung bis zum Ende
    if (t < 0.84) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * 0.7;
        p.dot(Math.cos(a) * r * 0.94, 0.5 + Math.sin(a) * r * 0.28, BLOOD.mid, 0.6 * fade * (0.6 + 0.4 * Math.sin(t * 14 + i)));
      }
    }
  });
}

/** Berserker T4 – Dämonensturz: Boden bricht, Höllenpforte reißt, Dämonenarm, Feuersturz, Dämonenhaut. */
function stageHellfall(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.82, 0.18);
  const cx = Math.max(220, Math.min(780, (fx.x + (fx.toX ?? fx.x + 220)) / 2));
  const casterL = Math.round((fx.x - cx) / 2);
  withOpaqueFrame(ctx, 440, 292, 220, 232, cx, gy, (p) => {
    // Beat 0: Boden bricht auf — Flammensigill und erster Sternbruch
    drawSigil(p, 0, 0.5, 46, 14, HELL, (0.55 + 0.4 * span(t, 0, 0.16)) * fade, t * 1.4, 'rune');
    const crack = 0.08 + 0.92 * ease.outCubic(span(t, 0, 0.22));
    drawFissure(p, 0, 0.5, 96, 28, crack, EMBER, 0.95 * fade, 0x5c01, 9);
    if (t > 0.1) drawFissure(p, -24, 2, 54, 14, span(t, 0.1, 0.2), FIRE, 0.8 * fade, 0x5c02, 6);
    // Beat 0.26: Pforte reißt auf
    const open = ease.outCubic(span(t, 0.22, 0.2));
    if (open > 0.01) {
      drawPortal(p, 0, 0.5, 66, 19, FIRE, 0.95 * fade, open, 3);
      const riftOpen = open * (1 - ease.inCubic(span(t, 0.86, 0.14)));
      drawRift(p, 0, 0, -206, -10, 34, riftOpen, HELL, 0.95 * fade, 0x5c03);
      // Glutspalten in der Luft
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * 0.5 + (i - 2) * 0.42;
        const len = 40 + 26 * Math.sin(t * 13 + i) * open;
        p.beam(Math.cos(a) * 26, -56 + Math.sin(a) * 20, Math.cos(a) * (26 + len), -56 + Math.sin(a) * (20 + len * 0.7), 3, (u) => (u > 0.6 ? FIRE.white : FIRE.pale), (u) => 0.55 * open * fade * (1 - u));
      }
    }
    // Beat 0.52: Dämonenarm greift heraus
    const arm = ease.outCubic(span(t, 0.44, 0.22));
    if (arm > 0.01) {
      const k = 0.92 * fade * Math.min(1, arm * 1.5);
      const baseX = 0;
      const baseY = -18;
      const reach = 62 * arm;
      const ang = -1.25 + 0.25 * Math.sin(t * 9);
      const hx = baseX + Math.cos(ang) * reach;
      const hy = baseY + Math.sin(ang) * reach;
      p.beam(baseX, baseY, hx, hy, 18, (_u, v) => (v < 0.35 ? FIRE.mid : v < 0.7 ? HELL.mid : HELL.deep), (_u, v) => k * (1 - 0.2 * v));
      p.beam(baseX, baseY, hx, hy, 6, () => FIRE.light, () => k * 0.85);
      p.glowLine(baseX, baseY, hx, hy, 20, HELL.mid, 0.34 * k);
      // Krallen
      for (let i = -1; i <= 1; i++) {
        const ca = ang + i * 0.42;
        const cl = 20 + (i === 0 ? 6 : 0);
        p.beam(hx, hy, hx + Math.cos(ca) * cl, hy + Math.sin(ca) * cl, 4.4, (u) => (u > 0.55 ? FIRE.white : FIRE.pale), (u) => k * (1 - u * 0.5));
        p.dot(hx + Math.cos(ca) * cl, hy + Math.sin(ca) * cl, FIRE.white, k);
      }
      // Augen im Riss
      p.dot(-10, -84, FIRE.white, k * (0.5 + 0.5 * Math.sin(t * 22)));
      p.dot(8, -86, FIRE.white, k * (0.5 + 0.5 * Math.sin(t * 22 + 1)));
      p.glow(0, -78, 28, HELL.light, 0.3 * k);
    }
    // Beat 0.76: Feuer fällt in Strömen
    if (t > 0.7) {
      const r = rng(0x5c10);
      for (let i = 0; i < 26; i++) {
        const fx0 = r.range(-190, 190);
        const delay = r.range(0, 0.12);
        const life = r.range(0.12, 0.2);
        const q = (t - 0.7 - delay) / life;
        if (q <= 0 || q >= 1) continue;
        const y = lerp(-224, 4, ease.inQuad(q));
        p.beam(fx0, y - 22, fx0 + 3, y, 4.4, (u) => (u > 0.6 ? FIRE.white : u > 0.3 ? FIRE.pale : FIRE.mid), (u) => 0.85 * fade * (1 - u * 0.4));
        p.glow(fx0, y, 9, FIRE.light, 0.32 * fade);
      }
      // Flammenzungen aus der Pforte
      for (let i = 0; i < 4; i++) {
        const bx = -42 + i * 28;
        const h = (20 + 14 * Math.sin(t * 16 + i * 1.7)) * (0.7 + 0.3 * span(t, 0.7, 0.14));
        p.beam(bx, 0.5, bx + Math.sin(t * 11 + i) * 3, 0.5 - h, 7, (u) => (u > 0.6 ? FIRE.white : u > 0.3 ? FIRE.pale : FIRE.mid), (_u, v) => 0.8 * fade * (1 - v * v));
      }
    }
    // Dämonenhaut legt sich um den Wirker
    const hide = ease.outCubic(span(t, 0.72, 0.16));
    if (hide > 0.01) {
      const k = hide * fade;
      for (let i = 0; i < 3; i++) {
        const rr = 22 + i * 7;
        p.arc(casterL, -26, rr, (u) => 5 * Math.sin(Math.PI * u), Math.PI * 0.55, Math.PI * 1.45, (_u, v) => (v > 0.5 ? HELL.pale : HELL.mid), (u) => 0.8 * k * Math.sin(Math.PI * u));
      }
      ellipseRing(p, casterL, 0.5, 30, 9, 2.2, HELL.pale, 0.8 * k, t * 1.6);
      flashAt(p, casterL, -30, 16 * hide, FIRE, 0.55 * k);
      for (let i = 0; i < 2; i++) {
        const ha = -Math.PI / 2 + (i ? 0.5 : -0.5);
        p.beam(casterL, -52, casterL + Math.cos(ha) * 13, -52 + Math.sin(ha) * 13, 3.4, (u) => (u > 0.5 ? FIRE.pale : HELL.mid), () => 0.9 * k);
      }
    }
    risingMotes(p, t, {
      seed: 0x5c04,
      count: 22,
      x: [-90, 90],
      y: 0,
      t0: 0.2,
      d: [0, 0.36],
      rise: [30, 104],
      life: [0.28, 0.6],
      colors: [FIRE.light, FIRE.pale, HELL.pale, FIRE.white],
      amp: 6,
      sparkleEvery: 4,
    });
    if (t > 0.24) p.glow(0, 1, 80 * open, HELL.mid, 0.3 * fade * (0.7 + 0.3 * Math.sin(t * 14)));
  });
}

export const berserkerFx: ClassRecipes = {
  cast: {
    b3_skullsplitter: (ctx, fx) =>
      castStandard(ctx, fx, BLOOD, false, { glyph: 'rune', hand: [12, -52], overlay: ovWeapon('greatsword', BLOOD, false) }),
    b3_bloodwhirl: (ctx, fx) =>
      castStandard(ctx, fx, BLOOD, false, { glyph: 'blood', hand: [10, -50], overlay: ovWeapon('axe', BLOOD, false) }),
    b3_laststand: (ctx, fx) =>
      castStandard(ctx, fx, BLOOD, false, { glyph: 'blood', hand: [10, -48], overlay: ovWeapon('dagger', BLOOD, false) }),
    b4_hellgate: (ctx, fx) =>
      castStandard(ctx, fx, HELL, true, { glyph: 'rune', hand: [6, -50], overlay: ovRitual(HELL, true, 'rune') }),
    b4_annihilate: (ctx, fx) =>
      castStandard(ctx, fx, FIRE, true, { glyph: 'rune', hand: [12, -56], overlay: ovWeapon('axe', FIRE, true) }),
    b4_rampage: (ctx, fx) =>
      castStandard(ctx, fx, FIRE, true, { glyph: 'blood', hand: [8, -48], overlay: ovClones(FIRE, true) }),
    b4_demonform: (ctx, fx) =>
      castStandard(ctx, fx, EMBER, true, { glyph: 'rune', hand: [4, -52], overlay: ovDemonForm(EMBER) }),
  },
  impact: {
    b3_skullsplitter: (ctx, fx) => impactCleave(ctx, fx, BLOOD, false, { weapon: 'greatsword', bleed: false }),
    b3_bloodwhirl: (ctx, fx) => impactBlood(ctx, fx, BLOOD, false),
    b3_laststand: (ctx, fx) => impactCleave(ctx, fx, BLOOD, false, { weapon: 'axe', bleed: true }),
    b4_hellgate: (ctx, fx) => impactHellfire(ctx, fx, HELL, true, { chains: true }),
    b4_annihilate: (ctx, fx) => impactAxeSplit(ctx, fx, FIRE, true),
    b4_rampage: (ctx, fx) => impactShadowCut(ctx, fx, FIRE, true, { clones: true }),
    b4_demonform: (ctx, fx) => impactHellfire(ctx, fx, EMBER, true, { chains: false }),
  },
  stages: {
    berserker_bloodring: stageBloodring,
    berserker_hellfall: stageHellfall,
  },
};

/** Dämonenpakt: Dämonensilhouette steigt hinter dem Wirker auf, der Boden glüht. */
function ovDemonForm(pal: typeof EMBER) {
  const rit = ovRitual(pal, true, 'rune');
  return (p: Parameters<typeof rit>[0], st: Parameters<typeof rit>[1]): void => {
    const grow = ease.outCubic(seg(st.age, st.hit * 0.25, st.hit * 0.7)) * st.fade;
    if (grow > 0.01) {
      drawRisenFigure(p, 34, 0.5, 104, 'demon', pal, 0.92 * st.fade, grow);
      for (let i = 0; i < 2; i++) {
        const a = -Math.PI / 2 + (i ? 0.42 : -0.42);
        p.beam(30, -86 * grow - 8, 30 + Math.cos(a) * 16, -86 * grow - 8 + Math.sin(a) * 16, 3, (u) => (u > 0.5 ? pal.pale : pal.mid), () => 0.9 * grow);
      }
    }
    rit(p, st);
    // Glühender Boden unter dem Wirker
    ellipseRing(p, 0, 0.5, 40 * (0.6 + 0.4 * st.charge), 12, 2.4, pal.pale, 0.75 * st.fade);
  };
}
