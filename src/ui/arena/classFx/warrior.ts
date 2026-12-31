/**
 * Krieger T3 (Waffenmeister) und T4 (Himmlischer Champion).
 * Blau-Goldener Runenstahl trifft auf goldene Himmelsklingen.
 */
import type { ArenaFx } from '../timeline';
import type { ClassRecipes } from './index';
import {
  burstShards,
  burstSparks,
  drawDome,
  drawFissure,
  drawFissureLine,
  drawSigil,
  drawWeapon,
  drawWings,
  ease,
  ellipseRing,
  flashAt,
  lerp,
  makePal,
  risingMotes,
  rng,
  seg,
  span,
  withFrame,
  withOpaqueFrame,
} from './kit';
import {
  castStandard,
  impactBladeFall,
  impactChains,
  impactDawnBeam,
  impactPulse,
  ovBanner,
  ovDawn,
  ovShieldAura,
  ovWeapon,
  ovWings,
} from './templates';

const STEEL = makePal('#6f9bff', '#ffd76a');
const VOW = makePal('#9cc2ff', '#ffe9a8');
const HOLY = makePal('#ffe36e', '#fff6d8');

/** Klingenriss: Boden bricht auf, drei Klingen fahren aus dem Riss. */
function impactBladeRift(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: typeof STEEL): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 0.86) return;
  const fade = 1 - seg(age, 0.58, 0.28);
  withFrame(ctx, 360, 330, 180, 260, fx.x, fx.y, (p) => {
    drawFissure(p, 0, 0.5, 72, 21, ease.outCubic(seg(age, 0.01, 0.2)), pal, 0.92 * fade, 0x11b0, 7);
    const bx = [-34, 2, 36];
    for (let i = 0; i < 3; i++) {
      const rise = ease.outCubic(seg(age, 0.05 + i * 0.04, 0.24 + i * 0.04)) * fade;
      if (rise <= 0.01) continue;
      drawWeapon(p, bx[i], -8 - rise * 38, 64, -Math.PI / 2 + (i - 1) * 0.14, pal, rise, 'sword');
      p.glow(bx[i], -10, 14, pal.light, 0.3 * rise);
    }
    const q = seg(age, 0, 0.34);
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, 0.5, 10 + 78 * ease.outCubic(q), 3 + 22 * ease.outCubic(q), 2.6, pal.pale, 0.88 * (1 - q) ** 0.8);
      ellipseRing(p, 0, 0.5, 6 + 50 * ease.outCubic(q), 2 + 14 * ease.outCubic(q), 1.6, pal.light, 0.55 * (1 - q));
    }
    const fl = 1 - seg(age, 0.02, 0.18);
    if (fl > 0.01) flashAt(p, 0, -30, 22 + 8 * fl, pal, fl);
    burstSparks(p, 0, -8, age, {
      count: 18,
      seed: 0x11b1,
      t0: 0.06,
      speed: [55, 125],
      life: [0.26, 0.5],
      colors: [pal.white, pal.pale, pal.light],
      gravity: 140,
      lift: 38,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.8,
    });
    burstShards(p, 0, 0, age, {
      count: 10,
      seed: 0x11b2,
      t0: 0.05,
      speed: [40, 95],
      life: [0.3, 0.5],
      colors: [pal.pale, pal.light, pal.mid],
      gravity: 150,
      lift: 42,
      dir: -Math.PI / 2,
      spread: Math.PI * 0.8,
      floor: 4,
      len: [1.8, 3.4],
    });
  });
}

// ── Ultimate-Bühnen ─────────────────────────────────────────────────────────

/** Krieger T3 – Breschensturm: Riss rennt übers Feld, Schildwände fahren hoch, Legion fasst Haltung. */
function stageRunebreach(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const cx = Math.max(180, Math.min(820, (fx.x + (fx.toX ?? fx.x + 200)) / 2));
  const casterL = Math.round((fx.x - cx) / 2);
  const spanL = Math.round((Math.abs((fx.toX ?? fx.x + 240) - fx.x) || 240) / 4);
  withOpaqueFrame(ctx, 400, 260, 200, 212, cx, gy, (p) => {
    // Auftakt: Runenboden unter dem Wirker, stets sichtbar
    drawSigil(p, casterL, 0.5, 34, 10, STEEL, (0.55 + 0.35 * span(t, 0, 0.2)) * fade, t * 2, 'rune');
    // Bruchkante läuft nach vorn
    const grow = 0.1 + 0.9 * ease.outCubic(span(t, 0, 0.24));
    drawFissureLine(p, casterL - 10, 2, casterL + spanL * 2.2, 2, grow, STEEL, 0.95 * fade, 0x31a, 3.4);
    if (t > 0.1) drawFissure(p, casterL + 46, 1, 26, 8, span(t, 0.1, 0.2), STEEL, 0.85 * fade, 0x31b, 5);
    // Schildwände fahren an der Front hoch
    const wall = ease.outCubic(span(t, 0.26, 0.2));
    if (wall > 0.01) {
      for (let i = 0; i < 5; i++) {
        const wx = casterL + 44 + i * 15;
        const h = (26 + (i % 2) * 6) * wall;
        const k = wall * fade * (0.75 + 0.25 * Math.sin(t * 22 + i * 1.4));
        p.beam(wx, 0.5, wx, 0.5 - h, 10, (_u, v) => (v < 0.3 ? STEEL.white : v < 0.62 ? STEEL.pale : STEEL.mid), (_u, v) => k * (1 - 0.25 * v));
        p.beam(wx, 0.5, wx, 0.5 - h, 3, () => STEEL.white, () => 0.9 * k);
        p.glowLine(wx, 0.5, wx, 0.5 - h, 9, STEEL.light, 0.34 * k);
        p.dot(wx, 0.5 - h, STEEL.accentPale, k);
      }
      ellipseRing(p, casterL + 74, 0.5, 44 * wall, 12 * wall, 2.2, STEEL.accent, 0.7 * wall * fade);
    }
    // Legion: Speere recken sich neben dem Wirker
    const rally = ease.outCubic(span(t, 0.3, 0.2)) * fade;
    if (rally > 0.01) {
      for (let i = 0; i < 3; i++) {
        const sx = casterL - 16 + i * 12;
        drawWeapon(p, sx, 0.5, 26 * rally + 8, -Math.PI / 2 + (i - 1) * 0.08, STEEL, 0.9 * rally, 'spear');
      }
    }
    // Nachbeben
    if (t > 0.6) {
      const q = span(t, 0.6, 0.26);
      if (q < 1) {
        ellipseRing(p, casterL + 46, 0.5, 16 + 82 * ease.outCubic(q), 4 + 24 * ease.outCubic(q), 2.6, STEEL.pale, 0.85 * (1 - q) ** 0.8);
        ellipseRing(p, casterL + 46, 0.5, 10 + 54 * ease.outCubic(q), 3 + 16 * ease.outCubic(q), 1.6, STEEL.accent, 0.6 * (1 - q));
      }
      burstSparks(p, casterL + 40, -8, t - 0.6, {
        count: 18,
        seed: 0x31c,
        t0: 0,
        speed: [45, 115],
        life: [0.12, 0.24],
        colors: [STEEL.white, STEEL.pale, STEEL.accent],
        gravity: 130,
        lift: 34,
        dir: -Math.PI / 2,
        spread: Math.PI * 0.8,
      });
    }
    // Restglut am Bruch
    if (t > 0.2) p.glow(casterL + 40, 2, 40, STEEL.mid, 0.24 * fade * (0.7 + 0.3 * Math.sin(t * 16)));
  });
}

/** Krieger T4 – Klingenhimmel: Himmelsnaht, sieben Klingen, letzte bricht die Hinterlinie, Kuppel. */
function stageSkyblades(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.82, 0.18);
  // Die Naht liegt auf fester Himmelshöhe (Arena-y = 88) und folgt dem Ziel nach rechts.
  const seamLy = Math.round((88 - gy) / 2);
  const seamA = (1 - span(t, 0.7, 0.28)) * 0.95 + 0.05;
  const targetL = Math.round(((fx.toX ?? fx.x + 300) - fx.x) / 2);
  withOpaqueFrame(ctx, 420, 272, 140, 226, fx.x, gy, (p) => {
    // Aufreißender Himmel: dunkler Schlitz mit grellen Rändern und Zacken
    p.beam(-136, seamLy, 276, seamLy, 10, (_u, v) => (v < 0.34 ? HOLY.white : v < 0.68 ? HOLY.pale : HOLY.mid), (_u, v) => 0.34 * seamA * (1 - v));
    // Helle Naht als geschlossene Pixelzeile (nicht gedithert), damit sie überall greift.
    for (let lx = -136; lx <= 276; lx++) {
      const hot = Math.sin(lx * 1.7 + t * 30) > 0.2;
      p.px(lx, seamLy, hot ? HOLY.white : HOLY.pale);
      if (Math.abs(lx % 7) < 2) p.px(lx, seamLy - 1, HOLY.light);
    }
    p.line(-136, seamLy - 2, 276, seamLy - 2, () => HOLY.light, () => 0.8 * seamA);
    const r = rng(0x4242);
    for (let i = 0; i < 26; i++) {
      const sx = -134 + i * 15.5;
      const long = r.range(2, 6) * (0.6 + 0.4 * Math.sin(t * 10 + i));
      p.line(sx, seamLy + 2, sx + r.range(-2, 2), seamLy + 2 + long, () => HOLY.pale, () => 0.7 * seamA);
    }
    // Auftakt: Flügel des Champions und Licht an der Naht
    const wk = ease.outCubic(span(t, 0.02, 0.16)) * fade;
    if (wk > 0.01) drawWings(p, -2, -40, 44, HOLY, 0.72 * wk, wk, 4, 0.48);
    // Sieben Klingen fallen in einer Reihe
    for (let i = 0; i < 7; i++) {
      const bx = 8 + i * 24;
      const t0 = 0.2 + i * 0.047;
      const u = span(t, t0, 0.08);
      if (u <= 0) continue;
      const landed = u >= 1;
      const last = i === 6;
      const len = last ? 56 : 44;
      const tipY = landed ? -16 : lerp(-215, -16, ease.inQuad(u));
      if (landed) {
        const la = t - (t0 + 0.08);
        const lf = 1 - seg(la, 0, 0.07);
        if (lf > 0.01) flashAt(p, bx, -22, (last ? 26 : 13) * (0.5 + 0.5 * lf), HOLY, lf * fade);
        const rq = seg(la, 0, 0.16);
        if (rq > 0 && rq < 1) {
          ellipseRing(p, bx, 0.5, 8 + (last ? 58 : 26) * ease.outCubic(rq), 2.4 + (last ? 17 : 8) * ease.outCubic(rq), 2.2, last ? HOLY.pale : HOLY.light, 0.88 * (1 - rq) ** 0.8 * fade);
        }
      }
      drawWeapon(p, bx, tipY - len, len, Math.PI / 2, HOLY, 0.92 * fade, last ? 'greatsword' : 'sword');
      if (!landed) p.beam(bx, tipY - len, bx, tipY - len - 26 * u, 4, (uu) => (uu > 0.55 ? HOLY.pale : HOLY.mid), (uu) => 0.6 * (1 - uu) ** 1.3);
      p.glow(bx, landed ? -16 : tipY, last ? 20 : 10, HOLY.light, 0.3 * fade);
    }
    // Letzte Klinge bricht die Hinterlinie
    if (t > 0.54) {
      const q = span(t, 0.54, 0.24);
      if (q < 1) {
        const tx = 8 + 6 * 24;
        ellipseRing(p, tx, 0.5, 12 + 92 * ease.outCubic(q), 3.4 + 27 * ease.outCubic(q), 3, HOLY.pale, 0.9 * (1 - q) ** 0.75 * fade);
        ellipseRing(p, tx, 0.5, 8 + 62 * ease.outCubic(q), 2.4 + 18 * ease.outCubic(q), 1.8, HOLY.accent, 0.6 * (1 - q) * fade);
      }
      drawFissureLine(p, targetL - 30, 0.5, targetL + 34, 0.5, span(t, 0.55, 0.2), HOLY, 0.9 * fade, 0x4243, 3);
      burstSparks(p, 8 + 6 * 24, -10, t - 0.56, {
        count: 26,
        seed: 0x4244,
        t0: 0,
        speed: [55, 150],
        life: [0.14, 0.28],
        colors: [HOLY.white, HOLY.pale, HOLY.light, STEEL.light],
        gravity: 130,
        lift: 30,
        dir: -Math.PI / 2,
        spread: Math.PI * 0.85,
      });
    }
    // Kuppel schließt das Feld
    const dome = ease.outCubic(span(t, 0.72, 0.16));
    if (dome > 0.01) {
      drawDome(p, 6, 0.5, 62, HOLY, 0.86 * dome * fade, dome, { ribs: 5 });
      if (t > 0.74) {
        const q = span(t, 0.74, 0.2);
        if (q < 1) ellipseRing(p, 6, 0.5, 20 + 92 * ease.outCubic(q), 5 + 26 * ease.outCubic(q), 2.4, HOLY.pale, 0.75 * (1 - q) * fade);
      }
      drawSigil(p, -10, 0.5, 36, 10.5, STEEL, 0.72 * dome * fade, t * 1.4, 'shield');
    }
    risingMotes(p, t, {
      seed: 0x4245,
      count: 16,
      x: [-10, 180],
      y: 0,
      t0: 0.05,
      d: [0, 0.3],
      rise: [24, 62],
      life: [0.22, 0.42],
      colors: [HOLY.light, HOLY.pale, HOLY.white],
      sparkleEvery: 4,
    });
  });
}

export const warriorFx: ClassRecipes = {
  cast: {
    w3_runebreaker: (ctx, fx) =>
      castStandard(ctx, fx, STEEL, false, { glyph: 'rune', hand: [12, -50], overlay: ovWeapon('greatsword', STEEL, false) }),
    w3_ironvow: (ctx, fx) =>
      castStandard(ctx, fx, VOW, false, { glyph: 'shield', hand: [12, -52], overlay: ovBanner(VOW, false) }),
    w3_bladerift: (ctx, fx) =>
      castStandard(ctx, fx, STEEL, false, { glyph: 'rune', hand: [8, -46], overlay: ovWeapon('sword', STEEL, false) }),
    w4_sunfall: (ctx, fx) =>
      castStandard(ctx, fx, HOLY, true, { glyph: 'sun', hand: [10, -58], overlay: ovDawn(HOLY, true) }),
    w4_aegis: (ctx, fx) =>
      castStandard(ctx, fx, HOLY, true, { glyph: 'shield', hand: [10, -54], overlay: ovShieldAura(HOLY, true) }),
    w4_judgment: (ctx, fx) =>
      castStandard(ctx, fx, HOLY, true, { glyph: 'sun', hand: [12, -62], overlay: ovWeapon('greatsword', HOLY, true) }),
    w4_champion: (ctx, fx) =>
      castStandard(ctx, fx, HOLY, true, { glyph: 'sun', hand: [0, -60], overlay: ovWings(HOLY, true) }),
  },
  impact: {
    w3_runebreaker: (ctx, fx) => impactBladeFall(ctx, fx, STEEL, false, { kind: 'greatsword', seal: true }),
    w3_ironvow: (ctx, fx) => impactChains(ctx, fx, VOW, false),
    w3_bladerift: (ctx, fx) => impactBladeRift(ctx, fx, STEEL),
    w4_sunfall: (ctx, fx) => impactBladeFall(ctx, fx, HOLY, true, { count: 4, kind: 'sword' }),
    w4_aegis: (ctx, fx) => impactDawnBeam(ctx, fx, HOLY, true, { pillars: true }),
    w4_judgment: (ctx, fx) => impactBladeFall(ctx, fx, HOLY, true, { chains: true, kind: 'greatsword' }),
    w4_champion: (ctx, fx) => impactPulse(ctx, fx, HOLY, true),
  },
  stages: {
    warrior_runebreach: stageRunebreach,
    warrior_skyblades: stageSkyblades,
  },
};

// Ungenutzte Importe vermeiden (PixelPainter für Typen der Vorlagen nicht nötig).
