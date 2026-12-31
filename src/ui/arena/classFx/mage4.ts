/**
 * Magier T4 (Arkaner Herrscher – Sternenkrone).
 * Die Magier-T3-Fähigkeiten bleiben in `mageT3Fx.ts`; hier liegen die fünf T4-
 * Rezepte und die Galaxienkronen-Bühne (`mage_galaxy`).
 */
import type { ArenaFx } from '../timeline';
import { hex } from '../pixelfx';
import type { ClassRecipes } from './index';
import {
  TAU,
  burstShards,
  burstSparks,
  clamp01,
  drawDome,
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
  impactHaloSpark,
  ovDawn,
  ovHalo,
  ovRitual,
  ovWings,
} from './templates';

const ARCANE = makePal('#c79bff', '#ffffff');
const STARCROWN = makePal('#b08cff', '#ffe36e');
const METEOR = makePal('#ff8a4c', '#ffe36e');
const VOIDPAL = makePal('#8a6bff', '#e8dcff');

const WHITE = hex('#ffffff');
const GOLD_BODY = hex('#f2b84b');
const GOLD_LIGHT = hex('#ffd76a');
const GOLD_EDGE = hex('#c98a2a');
const GOLD_JEWEL = hex('#8a6bff');
const VOID_BLACK = hex('#090512');
const VOID_SHADE = hex('#0c0718');
const NEBULA_MID = hex('#4a3a9e');
const NEBULA_DEEP = hex('#241a5c');

/** Singularität: harter schwarzer Kern, einwärts kippendes Licht, dünner Jet. */
function impactBlackhole(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: typeof VOIDPAL): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 1.02) return;
  const fade = 1 - span(age, 0.72, 0.3);
  withFrame(ctx, 420, 400, 210, 310, fx.x, fx.y, (p) => {
    const core = ease.outCubic(span(age, 0.01, 0.16));
    const cy = -48;
    // Schattenschlund: das halbe Feld um den Kern wird verschluckt
    if (core > 0.01) {
      p.shade(-96, cy - 92, 96, cy + 92, (x, y, o) => {
        const ex = x / 96;
        const ey = (y - cy) / 92;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d > 1) return;
        o.c = VOID_SHADE;
        o.a = 0.62 * core * fade * (1 - d * 0.5);
      });
    }
    // Einwärts spiralende Lichtfäden
    const r = rng(0x6b01);
    for (let i = 0; i < 44; i++) {
      const a0 = r.range(0, TAU);
      const r0 = r.range(44, 124);
      const delay = r.range(0, 0.4);
      const life = r.range(0.24, 0.38);
      const spin = r.range(1.4, 2.8);
      const q = (age - delay) / life;
      if (q <= 0 || q >= 1) continue;
      const q2 = Math.max(0, q - 0.2);
      const rad = r0 * (1 - ease.inCubic(q));
      const rad2 = r0 * (1 - ease.inCubic(q2));
      const ang = a0 + spin * q * q;
      const ang2 = a0 + spin * q2 * q2;
      p.line(Math.cos(ang2) * rad2, cy + Math.sin(ang2) * rad2 * 0.8, Math.cos(ang) * rad, cy + Math.sin(ang) * rad * 0.8, (u) => (u > 0.55 ? pal.pale : pal.mid), () => 0.4 + 0.6 * q);
    }
    // Breite Akkretionsscheibe
    ellipseRing(p, 0, cy, 24 + 46 * core, 8 + 18 * core, 3.4, pal.pale, 0.92 * core * fade, age * 2.4);
    ellipseRing(p, 0, cy, 18 + 34 * core, 6 + 13 * core, 2.4, pal.accentPale, 0.72 * core * fade, -age * 1.7);
    ellipseRing(p, 0, cy, 12 + 22 * core, 4 + 8 * core, 1.8, pal.light, 0.62 * core * fade, age * 1.2);
    // Harter schwarzer Kern mit hellem Rand
    if (core > 0.02) {
      const cr = 6 + 24 * core;
      p.circle(0, cy, cr, (d) => (d < 0.72 ? VOID_BLACK : d < 0.88 ? pal.dim : pal.pale), (d) => fade * (d < 0.94 ? 0.98 : 0.8));
      p.ring(0, cy, cr + 1.5, 2.2, (_v, a) => (Math.sin(a * 5 + age * 14) > 0 ? pal.white : pal.pale), () => 0.9 * fade * core);
    }
    // Marke: Glyphenring unter dem Ziel
    ellipseRing(p, 0, 0.5, 30 * core + 8, 9 * core + 2.4, 2, pal.light, 0.72 * fade * core);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + age;
      p.dot(Math.cos(a) * 32, 0.5 + Math.sin(a) * 8, pal.pale, 0.8 * fade * core);
    }
    // Dünner Jet schießt heraus
    const jq = span(age, 0.48, 0.4);
    if (jq > 0 && jq < 1) {
      const k = Math.sin(Math.PI * jq) * fade;
      const jx = 4 + 120 * ease.outCubic(jq);
      p.beam(0, cy, jx, cy - 10 * jq, 8, (_u, v) => (v < 0.4 ? pal.white : pal.pale), (_u, v) => k * (1 - v * v));
      p.beam(0, cy, jx, cy - 10 * jq, 3, () => pal.white, () => k);
      p.glowLine(0, cy, jx, cy - 10 * jq, 12, pal.mid, 0.42 * k);
      flashAt(p, jx, cy - 10 * jq, 10 + 12 * k, pal, k);
    }
    // Schluckblitz und Schockwelle
    const snap = span(age, 0.46, 0.24);
    if (snap > 0 && snap < 1) {
      const k = Math.sin(Math.PI * snap) * fade;
      flashAt(p, 0, cy, 30 + 14 * k, pal, k);
      ellipseRing(p, 0, 0.5, 12 + 118 * ease.outCubic(snap), 3.4 + 35 * ease.outCubic(snap), 3.4, pal.pale, 0.9 * (1 - snap) ** 0.8 * fade);
      ellipseRing(p, 0, 0.5, 8 + 78 * ease.outCubic(snap), 2.4 + 23 * ease.outCubic(snap), 1.8, pal.light, 0.62 * (1 - snap) * fade);
    }
    burstShards(p, 0, cy, age, {
      count: 16,
      seed: 0x6b02,
      t0: 0.06,
      speed: [40, 120],
      life: [0.3, 0.5],
      colors: [pal.pale, pal.light, pal.accentPale],
      gravity: 70,
      len: [2, 4.2],
    });
    burstSparks(p, 0, cy, age, {
      count: 34,
      seed: 0x6b03,
      t0: 0.46,
      speed: [55, 165],
      life: [0.24, 0.46],
      colors: [pal.white, pal.pale, pal.light],
      gravity: 70,
    });
  });
}

/** Supernova: Stern schwillt an, detoniert als weißer Kern mit ringförmiger Schockwelle. */
function impactSupernova(ctx: CanvasRenderingContext2D, fx: ArenaFx, pal: typeof STARCROWN): void {
  const age = fx.age / 1000;
  if (age < 0 || age > 1.0) return;
  const fade = 1 - span(age, 0.72, 0.28);
  withFrame(ctx, 440, 420, 220, 330, fx.x, fx.y, (p) => {
    const q = span(age, 0.01, 0.4);
    const cy = -46;
    // Detonationskern: wächst zum gleißenden Ball und dünnt aus
    if (q > 0 && q < 1) {
      const r = 10 + 56 * ease.outCubic(q);
      const k = 0.95 * (1 - q * 0.72) ** 0.8 * fade;
      p.circle(0, cy, r, (d) => (d < 0.32 ? pal.white : d < 0.58 ? pal.pale : d < 0.8 ? pal.light : pal.mid), (d) => k * (d < 0.9 ? 1 : 0.6));
      p.glow(0, cy, r * 1.5, pal.light, 0.42 * k);
    }
    // Ringförmige Schockwellen
    if (q > 0 && q < 1) {
      ellipseRing(p, 0, cy, 16 + 116 * ease.outCubic(q), 6 + 42 * ease.outCubic(q), 4.2, pal.pale, 0.94 * (1 - q) ** 0.75 * fade, age * 0.8);
      ellipseRing(p, 0, cy, 10 + 86 * ease.outCubic(q), 4 + 31 * ease.outCubic(q), 2.6, pal.white, 0.82 * (1 - q) * fade, -age * 0.6);
      ellipseRing(p, 0, 0.5, 14 + 118 * ease.outCubic(q), 4 + 34 * ease.outCubic(q), 3.2, pal.light, 0.86 * (1 - q) ** 0.8 * fade);
    }
    // Sternenstrahlen schießen radial heraus
    const rays = span(age, 0.02, 0.34);
    if (rays > 0 && rays < 1) {
      const rk = Math.sin(Math.PI * rays) * fade;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + 0.26;
        const len = (24 + 74 * ease.outCubic(rays)) * (i % 2 ? 0.72 : 1);
        p.beam(Math.cos(a) * 16, cy + Math.sin(a) * 14, Math.cos(a) * (16 + len), cy + Math.sin(a) * (14 + len * 0.86), 5.4, (u, v) => (v < 0.4 ? pal.white : u < 0.6 ? pal.pale : pal.light), (u) => 0.9 * rk * (1 - u * 0.6));
      }
    }
    const fl = 1 - span(age, 0.02, 0.16);
    if (fl > 0.01) {
      flashAt(p, 0, cy, 40 + 16 * fl, pal, fl * fade);
      ellipseRing(p, 0, 0.5, 18 + 90 * ease.outCubic(1 - fl), 5 + 26 * ease.outCubic(1 - fl), 3.4, pal.white, 0.9 * fl * fade);
    }
    burstSparks(p, 0, cy, age, {
      count: 42,
      seed: 0x6c11,
      t0: 0.04,
      speed: [70, 185],
      life: [0.3, 0.56],
      colors: [pal.white, pal.pale, pal.light, pal.accentPale],
      gravity: 90,
    });
    burstShards(p, 0, cy, age, {
      count: 20,
      seed: 0x6c12,
      t0: 0.05,
      speed: [55, 150],
      life: [0.3, 0.52],
      colors: [pal.white, pal.pale, pal.light],
      gravity: 80,
      len: [2, 4.4],
    });
    // Violetter Nachschein
    if (age > 0.1) p.glow(0, cy, 96, ARCANE.mid, 0.26 * fade * (0.7 + 0.3 * Math.sin(age * 16)));
  });
}

// ── Galaxienkrone (mage_galaxy) ─────────────────────────────────────────────

/** Krone mit fünf Zacken; weiße Spitzen und goldener Körper exakt auf dem Pixelraster. */
function drawGalaxyCrown(p: Parameters<Parameters<typeof withOpaqueFrame>[7]>[0], cx: number, baseY: number, k: number): void {
  if (k <= 0.01) return;
  const offsets = [-17, -9, 0, 8, 17];
  const heights = [6, 12, 12, 12, 6];
  for (let i = 0; i < 5; i++) {
    const lx = cx + offsets[i];
    const tip = baseY - heights[i];
    // Weiße Spitze: zwei Zellen hoch, zwei Zellen breit
    p.px(lx, tip, WHITE);
    p.px(lx + 1, tip, WHITE);
    p.px(lx, tip + 1, WHITE);
    p.px(lx + 1, tip + 1, WHITE);
    // Goldener Zackenkörper
    for (let y = tip + 2; y <= baseY; y++) {
      const c = (y + i) % 2 === 0 ? GOLD_BODY : GOLD_LIGHT;
      p.px(lx, y, c);
      p.px(lx + 1, y, i % 2 ? GOLD_BODY : GOLD_LIGHT);
      if (y > tip + 3 && (y - tip) % 3 === 0) p.px(lx, y, GOLD_EDGE);
    }
    p.px(lx, baseY - 2 - (i % 2), GOLD_JEWEL);
  }
  // Stirnband mit Juwelen
  for (let x = cx - 18; x <= cx + 19; x++) {
    p.px(x, baseY + 1, x % 4 === 0 ? GOLD_EDGE : GOLD_BODY);
    p.px(x, baseY + 2, x % 4 === 1 ? GOLD_EDGE : GOLD_LIGHT);
  }
  p.px(cx, baseY, GOLD_JEWEL);
  p.px(cx - 1, baseY, GOLD_JEWEL);
  p.px(cx - 1, baseY + 1, GOLD_JEWEL);
  p.glow(cx, baseY - 6, 54, 0xff8cff, 0.34 * k);
}

/** Magier T4 – Galaxienkrone: Spirale, Krone, drei Sternschnuppen, Sternenschild. */
function stageGalaxy(ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number): void {
  const gy = fx.y + 2;
  const fade = 1 - span(t, 0.8, 1);
  const txL = Math.round(((fx.toX ?? fx.x + 200) - fx.x) / 2);
  withOpaqueFrame(ctx, 420, 280, 170, 226, fx.x, gy, (p) => {
    // Auftakt am Boden: Sternensigill unter dem Wirker
    ellipseRing(p, 0, 0.5, 30, 9, 2, STARCROWN.light, 0.7 * fade * (0.35 + 0.65 * span(t, 0, 0.14)));
    risingMotes(p, t, {
      seed: 0x8a01,
      count: 18,
      x: [-60, 190],
      y: 0,
      t0: 0,
      d: [0, 0.3],
      rise: [24, 84],
      life: [0.3, 0.6],
      colors: [STARCROWN.light, STARCROWN.pale, ARCANE.pale, WHITE],
      sparkleEvery: 3,
    });
    // Galaxienspirale hoch über dem Feld
    const open = ease.outCubic(span(t, 0, 0.24));
    if (open > 0.01) {
      const gx = 16;
      const gcy = -166;
      const spin = t * 2.6;
      // Sternennebel: dichte, fein geditherte Wolke hinter der Spirale
      p.shade(gx - 122, gcy - 40, gx + 122, gcy + 40, (x, y, o) => {
        const ex = (x - gx) / 122;
        const ey = (y - gcy) / 40;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d > 1) return;
        const swirl = Math.sin(Math.atan2(y - gcy, x - gx) * 2 + d * 5 - spin * 0.6);
        o.c = d < 0.45 ? NEBULA_MID : swirl > 0 ? ARCANE.mid : NEBULA_DEEP;
        o.a = 0.66 * open * fade * (1 - d * 0.3);
      });
      p.shade(gx - 80, gcy - 24, gx + 80, gcy + 24, (x, y, o) => {
        const ex = (x - gx) / 80;
        const ey = (y - gcy) / 24;
        const d = Math.sqrt(ex * ex + ey * ey);
        if (d > 1) return;
        o.c = d < 0.4 ? STARCROWN.mid : ARCANE.light;
        o.a = 0.46 * open * fade * (1 - d * 0.5);
      });
      // Leuchtendes Sternenband quer über den Himmel
      p.beam(gx - 112, gcy + 20, gx + 116, gcy - 24, 13, (_u, v) => (v < 0.3 ? STARCROWN.pale : v < 0.65 ? ARCANE.pale : ARCANE.light), (u, v) => 0.62 * open * fade * Math.sin(Math.PI * u) * (1 - v * 0.55));
      p.beam(gx - 100, gcy + 20, gx + 104, gcy - 21, 4, () => WHITE, (u) => 0.5 * open * fade * Math.sin(Math.PI * u));
      ellipseRing(p, gx, gcy, 118 * open, 30 * open, 3, ARCANE.mid, 0.5 * open * fade, 0.28);
      ellipseRing(p, gx, gcy, 98 * open, 25 * open, 2.4, ARCANE.pale, 0.55 * open * fade, -0.22);
      ellipseRing(p, gx, gcy, 86 * open, 21 * open, 2, STARCROWN.light, 0.48 * open * fade, 0.2);
      ellipseRing(p, gx, gcy, 54 * open, 13 * open, 1.8, STARCROWN.pale, 0.56 * open * fade, 0.32);
      p.glow(gx, gcy, 120 * open, ARCANE.mid, 0.34 * open * fade);
      const r = rng(0x8a02);
      for (let i = 0; i < 2; i++) {
        const arm = i * Math.PI;
        for (let s = 0; s < 38; s++) {
          const q = s / 37;
          const ang = arm + q * 3.4 + spin;
          const rad = (14 + q * 108) * open;
          const x = gx + Math.cos(ang) * rad;
          const y = gcy + Math.sin(ang) * rad * 0.28;
          const bright = 0.45 + 0.55 * Math.sin(t * 14 + s * 1.3 + i * 2);
          const col = s % 5 === 0 ? WHITE : s % 3 === 0 ? STARCROWN.pale : s % 2 ? ARCANE.light : STARCROWN.light;
          // Drei Zellen breiter Arm mit hellem Kern
          p.px(Math.round(x), Math.round(y), col);
          p.px(Math.round(x), Math.round(y) + 1, s % 2 ? ARCANE.mid : STARCROWN.mid);
          p.px(Math.round(x) + 1, Math.round(y) + (q > 0.35 ? 1 : 0), s % 3 ? ARCANE.light : STARCROWN.light);
          if (q < 0.55) p.px(Math.round(x), Math.round(y) - 1, STARCROWN.pale);
          if (s % 5 === 0) p.sparkle(x, y, 2.2, STARCROWN.pale, WHITE, bright * fade * open);
        }
      }
      // Sternenfeld: feste funkelnde Sterne im Himmelsband
      for (let i = 0; i < 56; i++) {
        const sx = gx + r.range(-120, 120);
        const sy = gcy + r.range(-40, 38);
        const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 9 + i * 1.7));
        const warm = i % 3 === 0;
        p.dot(Math.round(sx), Math.round(sy), warm ? STARCROWN.pale : i % 3 === 1 ? WHITE : ARCANE.pale, tw * open * fade);
        if (i % 8 === 0) p.sparkle(sx, sy, 2.4, STARCROWN.pale, WHITE, tw * open * fade);
      }
      // Galaxienkern
      p.circle(gx, gcy, 5 * open + 1.5, (d) => (d < 0.45 ? WHITE : d < 0.75 ? STARCROWN.pale : ARCANE.light), () => 0.85 * open * fade);
      p.circle(gx, gcy, 15 * open + 2, (d) => (d < 0.5 ? STARCROWN.pale : d < 0.8 ? ARCANE.light : ARCANE.mid), (d) => 0.62 * open * fade * (1 - d));
    }
    // Krone entzündet sich über dem Wirker
    const rise = ease.outCubic(clamp01(t / 0.5));
    const crownL = -75 - 7 * rise;
    const ck = span(t, 0.12, 0.12) * fade;
    if (ck > 0.01) {
      // Aufstiegssäule
      p.beam(0, -20, 0, crownL - 10, 16, (_u, v) => (v < 0.35 ? STARCROWN.white : v < 0.7 ? STARCROWN.pale : STARCROWN.mid), (_u, v) => 0.28 * ck * (1 - v));
      drawGalaxyCrown(p, 0, crownL, ck);
      // Glitzerkranz um die Krone
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + t * 2.4;
        p.sparkle(Math.cos(a) * 44, crownL - 8 + Math.sin(a) * 13, 2.4, STARCROWN.pale, WHITE, 0.8 * ck);
      }
    }
    // Drei Sternschnuppen schlagen beim Ziel ein
    for (let i = 0; i < 3; i++) {
      const t0 = 0.42 + i * 0.06;
      const u = span(t, t0, 0.14);
      if (u <= 0) continue;
      const ex = txL + (i - 1) * 20;
      const sx = ex - 56;
      const sy = -206;
      if (u < 1) {
        const hx = lerp(sx, ex, ease.inQuad(u));
        const hy = lerp(sy, 0, ease.inQuad(u));
        p.beam(hx - 34, hy - 26, hx, hy, 6, (_uu, v) => (v < 0.4 ? WHITE : v < 0.7 ? STARCROWN.pale : STARCROWN.mid), (_uu, v) => 0.9 * (1 - v * v));
        p.beam(hx - 26, hy - 20, hx, hy, 2.4, () => WHITE, () => 0.95);
        p.glowLine(hx - 34, hy - 26, hx, hy, 12, ARCANE.light, 0.34);
        flashAt(p, hx, hy, 10, STARCROWN, 0.9);
      } else {
        const la = t - (t0 + 0.14);
        const lf = 1 - seg(la, 0, 0.1);
        if (lf > 0.01) flashAt(p, ex, -20, 20 + 8 * lf, STARCROWN, lf * fade);
        const rq = seg(la, 0, 0.2);
        if (rq > 0 && rq < 1) {
          ellipseRing(p, ex, 0.5, 8 + 38 * ease.outCubic(rq), 2.4 + 11 * ease.outCubic(rq), 2.2, STARCROWN.pale, 0.86 * (1 - rq) * fade);
        }
        burstSparks(p, ex, -14, la, {
          count: 10,
          seed: 0x8a10 + i * 5,
          t0: 0,
          speed: [45, 105],
          life: [0.16, 0.3],
          colors: [WHITE, STARCROWN.pale, ARCANE.light],
          gravity: 100,
        });
      }
    }
    // Sternenschild legt sich um die Gruppe
    const shield = ease.outCubic(span(t, 0.72, 0.16));
    if (shield > 0.01) {
      drawDome(p, 8, 0.5, 60, ARCANE, 0.84 * shield * fade, shield, { ribs: 5 });
      ellipseRing(p, 8, 0.5, 60 * shield, 17 * shield, 2.4, STARCROWN.pale, 0.8 * shield * fade);
      if (t > 0.74) {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU + t * 1.6;
          p.sparkle(8 + Math.cos(a) * 62, 0.5 + Math.sin(a) * 17, 2.4, STARCROWN.pale, WHITE, 0.75 * fade * (0.5 + 0.5 * Math.sin(t * 18 + i)));
        }
      }
      // Sternenlinie zum Wirker
      p.line(-70, 0.5, -18, 0.5, () => ARCANE.pale, () => 0.6 * shield * fade);
    }
    // Funkensplitter der Krone
    burstShards(p, 0, -150, t, {
      count: 10,
      seed: 0x8a03,
      t0: 0.22,
      speed: [26, 70],
      life: [0.3, 0.46],
      colors: [STARCROWN.pale, STARCROWN.light, ARCANE.pale, WHITE],
      gravity: 36,
      lift: 10,
      len: [1.6, 3.4],
    });
  });
}

export const mage4Fx: ClassRecipes = {
  cast: {
    m4_supernova: (ctx, fx) =>
      castStandard(ctx, fx, STARCROWN, true, { glyph: 'star', hand: [8, -64], overlay: ovWings(ARCANE, true, false) }),
    m4_blackhole: (ctx, fx) =>
      castStandard(ctx, fx, VOIDPAL, true, { glyph: 'void', hand: [6, -48], overlay: ovRitual(VOIDPAL, true, 'void') }),
    m4_astral: (ctx, fx) =>
      castStandard(ctx, fx, STARCROWN, true, { glyph: 'star', hand: [0, -62], overlay: ovHalo(STARCROWN, true) }),
    m4_meteorfall: (ctx, fx) =>
      castStandard(ctx, fx, METEOR, true, { glyph: 'star', hand: [10, -56], overlay: ovDawn(METEOR, true, true) }),
  },
  impact: {
    m4_supernova: (ctx, fx) => impactSupernova(ctx, fx, STARCROWN),
    m4_blackhole: (ctx, fx) => impactBlackhole(ctx, fx, VOIDPAL),
    m4_astral: (ctx, fx) => impactHaloSpark(ctx, fx, STARCROWN, true),
    m4_meteorfall: (ctx, fx) => impactBladeFall(ctx, fx, METEOR, true, { count: 5, kind: 'hammer', spread: 34 }),
  },
  stages: {
    mage_galaxy: stageGalaxy,
  },
};

