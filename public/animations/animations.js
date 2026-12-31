/*
 * Runenlegion — Pixel-FX Lab: ten hand-authored animation prototypes.
 *
 * Every scene is an original choreography for this project. The referenced
 * techniques (anticipation, held impact frames, additive light, physical
 * debris, smoke volumes) are used as a grammar, not copied as effects.
 */

import {
  W,
  H,
  GROUND,
  TAU,
  clamp,
  lerp,
  easeOutCubic,
  easeInCubic,
  easeInOut,
  preload,
  setStageArt,
  pixelSprite,
  drawSprite,
  burst,
  dust,
  smoke,
  embers,
  shards,
  leaves,
  feathers,
  stars,
  souls,
  ringWave,
  glow,
  lineGlow,
  slashArc,
  groundRing,
  pixelRuneCircle,
  crack,
  rgba,
  mulberry32,
} from './scene.js';

/* ------------------------------------------------------------------ */
/* Assets                                                              */
/* ------------------------------------------------------------------ */

const CLASSES = ['warrior', 'assassin', 'ranger', 'mage', 'summoner', 'healer'];

export async function loadAssets() {
  const sources = {
    stage: '/assets/ui/thronhalle.jpg',
    dragon: '/assets/enemies/dragon.png',
    knight: '/assets/enemies/knight.png',
    goblin: '/assets/enemies/goblin.png',
    skeleton: '/assets/enemies/skeleton.png',
    golem: '/assets/enemies/golem.png',
    wolf: '/assets/enemies/wolf.png',
  };
  for (const cls of CLASSES) {
    // Die Spiel-Pipeline backt 12 Angriffs- und 10 Zauberframes. Das
    // Showcase nutzt daraus wieder sechs bzw. fünf Schlüsselbilder, damit
    // seine Choreografie unverändert bleibt.
    const stateCounts = { attack: 12, cast: 10 };
    for (const [state, count] of Object.entries(stateCounts)) {
      for (let i = 0; i < count; i++) {
        sources[`${cls}_${state}_${i}`] = `/assets/characters/${cls}/tier_4/${cls}_t4_${state}_${i}.png`;
      }
    }
  }
  const images = await preload(sources);
  setStageArt(images.stage);
  for (const cls of CLASSES) {
    for (const [state, count] of Object.entries({ attack: 12, cast: 10 })) {
      images[`${cls}_${state}`] = Array.from({ length: count }, (_, i) => images[`${cls}_${state}_${i}`]);
    }
    const sample = (state, sourceCount, targetCount) =>
      Array.from({ length: targetCount }, (_, i) =>
        images[`${cls}_${state}_${Math.round((i * (sourceCount - 1)) / (targetCount - 1))}`],
      );
    images[`${cls}_attack`] = sample('attack', 12, 6);
    images[`${cls}_cast`] = sample('cast', 10, 5);
  }
  return images;
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function frameAt(t, keys) {
  let frame = keys[0][1];
  for (const [time, index] of keys) {
    if (t >= time) frame = index;
  }
  return frame;
}

function step(t, a, b) {
  return clamp((t - a) / (b - a), 0, 1);
}

function pulse(t, a, b, c, d) {
  return Math.min(step(t, a, b), 1 - step(t, c, d));
}

function starfield(seed, count, w = W, h = GROUND - 12) {
  const rng = mulberry32(seed);
  return Array.from({ length: count }, () => ({
    x: rng() * w,
    y: rng() * h,
    r: rng() < 0.86 ? 1 : 2,
    a: 0.2 + rng() * 0.7,
    phase: rng() * TAU,
  }));
}

/* ------------------------------------------------------------------ */
/* Custom drawing helpers                                              */
/* ------------------------------------------------------------------ */

function drawArrow(ctx, x, y, angle, scale, color, alpha = 1, trail = 0) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;

  if (trail > 0) {
    const g = ctx.createLinearGradient(-trail, 0, -4, 0);
    g.addColorStop(0, rgba(color, 0));
    g.addColorStop(0.55, rgba(color, 0.16));
    g.addColorStop(1, rgba(color, 0.5));
    ctx.strokeStyle = g;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-trail, 0);
    ctx.lineTo(-4, 0);
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.5;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-trail * 0.72, 0);
    ctx.lineTo(-4, 0);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  glow(ctx, 2, 0, 24 * scale, color, 0.3 * alpha);
  // Shaft: a dark spine, a bright edge and a hot centre line.
  ctx.strokeStyle = rgba('#1a1420', 0.8);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(17, 0);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(17, 0);
  ctx.stroke();
  ctx.strokeStyle = '#fffce8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(19, 0);
  ctx.stroke();

  // A four-point star as arrowhead; readable even at one screen pixel.
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(18, -6);
  ctx.lineTo(21, 0);
  ctx.lineTo(18, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(23, -2);
  ctx.lineTo(23, 2);
  ctx.closePath();
  ctx.fill();

  // Fletching.
  ctx.strokeStyle = rgba(color, 0.9);
  ctx.lineWidth = 1.4;
  for (const yy of [-5, 5]) {
    ctx.beginPath();
    ctx.moveTo(-21, 0);
    ctx.lineTo(-30, yy * 1.8);
    ctx.moveTo(-17, 0);
    ctx.lineTo(-25, yy * 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCrescent(ctx, cx, cy, rx, ry, a0, a1, width, color, alpha, core = '#ffffff', flip = 1, rot = 0) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(flip, 1);
  ctx.globalCompositeOperation = 'lighter';
  const outer = ctx.createLinearGradient(-rx, 0, rx, 0);
  outer.addColorStop(0, rgba(color, 0));
  outer.addColorStop(0.45, rgba(color, alpha));
  outer.addColorStop(1, rgba(core, alpha * 0.95));
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, a0, a1);
  ctx.ellipse(0, 0, Math.max(1, rx - width), Math.max(1, ry - width), 0, a1, a0, true);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = rgba(core, alpha);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, a0, a1);
  ctx.stroke();
  ctx.restore();
}

function drawHolySword(ctx, x, y, scale, alpha, rot = 0, core = '#fffbe6', pointDown = false) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(scale, pointDown ? -scale : scale);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;

  glow(ctx, 0, -72, 100, '#ffe6a0', 0.38);
  // Wide, heavy blade with a stepped fuller; not a simple cross.
  const blade = ctx.createLinearGradient(-12, 0, 12, 0);
  blade.addColorStop(0, '#b77d2e');
  blade.addColorStop(0.22, '#fff0b0');
  blade.addColorStop(0.5, '#ffffff');
  blade.addColorStop(0.75, '#ffe7a0');
  blade.addColorStop(1, '#9a6227');
  ctx.fillStyle = blade;
  ctx.beginPath();
  ctx.moveTo(0, -150);
  ctx.lineTo(12, -124);
  ctx.lineTo(11, -58);
  ctx.lineTo(18, -48);
  ctx.lineTo(14, -12);
  ctx.lineTo(0, 0);
  ctx.lineTo(-14, -12);
  ctx.lineTo(-18, -48);
  ctx.lineTo(-11, -58);
  ctx.lineTo(-12, -124);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#fffdf2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -145);
  ctx.lineTo(0, -6);
  ctx.stroke();
  ctx.strokeStyle = rgba('#7d4f1e', 0.8);
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const yy = -112 + i * 25;
    ctx.beginPath();
    ctx.moveTo(-6, yy);
    ctx.lineTo(0, yy - 4);
    ctx.lineTo(6, yy);
    ctx.stroke();
  }

  // Winged crossguard and a rune set into the ricasso.
  ctx.fillStyle = '#f4d37c';
  ctx.beginPath();
  ctx.moveTo(-35, -6);
  ctx.lineTo(-12, -13);
  ctx.lineTo(0, -6);
  ctx.lineTo(12, -13);
  ctx.lineTo(35, -6);
  ctx.lineTo(11, 2);
  ctx.lineTo(-11, 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#fff4c8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, -34, 5, 0, TAU);
  ctx.moveTo(-4, -34);
  ctx.lineTo(4, -34);
  ctx.moveTo(0, -38);
  ctx.lineTo(0, -30);
  ctx.stroke();

  ctx.fillStyle = '#a16a2a';
  ctx.fillRect(-8, 1, 16, 32);
  ctx.fillStyle = '#f7d989';
  ctx.fillRect(-3, 7, 6, 19);
  ctx.strokeStyle = '#fff4c8';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 11, 3, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

function drawSwordTrail(ctx, x, y, alpha, color = '#ffdc7a') {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const off = i * 5;
    ctx.strokeStyle = rgba(i < 2 ? color : '#ffffff', 0.5 - i * 0.09);
    ctx.lineWidth = 3 - i * 0.5;
    ctx.beginPath();
    ctx.moveTo(x - 24 + off, y + 14);
    ctx.quadraticCurveTo(x + 8, y - 34 + off, x + 37 - off, y - 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBladeLine(ctx, x1, y1, x2, y2, alpha, color = '#ff6d82', width = 2.5) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(color, alpha * 0.24);
  ctx.lineWidth = width * 4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = rgba('#fff5f0', alpha);
  ctx.lineWidth = Math.max(1, width * 0.35);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawRift(ctx, x, y, open, alpha, seed = 5) {
  if (open <= 0.01 || alpha <= 0.01) return;
  const rng = mulberry32(seed);
  const h = 154 * open;
  const w = 35 * open;
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const q = i / 14;
    pts.push({
      x: x + (rng() - 0.5) * w * (0.35 + Math.sin(q * Math.PI) * 1.3),
      y: y - h * 0.55 + q * h,
    });
  }
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  glow(ctx, x, y, 80 * open, '#8d5cff', 0.5);
  glow(ctx, x, y, 32 * open, '#efe0ff', 0.4);

  // A black wound with a hot, broken edge.
  ctx.fillStyle = 'rgba(3,0,10,0.96)';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x + w * 0.5, pts[i].y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#e7d5ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150,100,255,0.7)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Lightning-like branches along the edges.
  for (let i = 0; i < 7; i++) {
    const p = pts[1 + Math.floor(rng() * (pts.length - 2))];
    const dir = rng() < 0.5 ? -1 : 1;
    ctx.strokeStyle = rgba(i % 2 ? '#d8c3ff' : '#9b73ff', 0.8);
    ctx.lineWidth = i % 3 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + dir * (10 + rng() * 22), p.y + (rng() - 0.5) * 22);
    ctx.lineTo(p.x + dir * (18 + rng() * 34), p.y + (rng() - 0.5) * 34);
    ctx.stroke();
  }

  // Stars caught inside the wound.
  for (let i = 0; i < 14; i++) {
    const q = rng();
    const px = x + (rng() - 0.5) * w * 1.2;
    const py = y - h * 0.55 + q * h;
    ctx.fillStyle = rgba(i % 3 ? '#d9c6ff' : '#ffffff', 0.75 * alpha);
    ctx.fillRect(px, py, i % 4 === 0 ? 2 : 1.5, i % 4 === 0 ? 2 : 1.5);
  }
  ctx.restore();
}

function drawMoon(ctx, x, y, r, color, alpha = 1) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = alpha;
  glow(ctx, x, y, r * 2.4, color, 0.18);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  // Cloud bands and a hard rim stop the moon reading as a flat disc.
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  const moonGlowAlpha = ctx.globalAlpha;
  ctx.globalAlpha = Math.min(1, moonGlowAlpha * 2.4);
  ctx.fillStyle = 'rgba(18,4,16,0.5)';
  for (const [oy, h, off] of [[-0.3, 0.12, -0.2], [0.12, 0.16, 0.1], [0.42, 0.08, -0.25]]) {
    ctx.fillRect(x - r, y + oy * r, r * 2, h * r);
    ctx.fillRect(x + off * r, y + oy * r - 2, r * 0.8, Math.max(1, h * r * 0.55));
  }
  ctx.fillStyle = 'rgba(20,5,16,0.2)';
  for (const [cx, cy, cr] of [
    [-0.3, -0.1, 0.18],
    [0.24, -0.3, 0.12],
    [0.12, 0.32, 0.16],
  ]) {
    ctx.beginPath();
    ctx.arc(x + cx * r, y + cy * r, cr * r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = Math.min(1, moonGlowAlpha * 1.8);
  ctx.strokeStyle = rgba('#ffd7dc', 0.65);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r - 0.5, -Math.PI * 0.8, -Math.PI * 0.15);
  ctx.stroke();
  ctx.restore();
}

function drawFlower(ctx, x, y, size, color, alpha) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#5fbf75';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.sin(x) * 2, y - size);
  ctx.stroke();
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * size * 0.65, y - size + Math.sin(a) * size * 0.65, size * 0.45, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#fff7bd';
  ctx.fillRect(x - 1, y - size - 1, 2, 2);
  ctx.restore();
}

function drawTree(ctx, scene, x, baseY, grow, alpha = 1) {
  if (grow <= 0.01) return;
  const t = scene.age;
  const h = 100 * grow;
  const tips = [
    [-30, -70], [-12, -86], [12, -88], [30, -72], [0, -100],
  ];
  ctx.save();
  ctx.globalAlpha = alpha;

  // Warm aura behind the tree.
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, x, baseY - h * 0.52, 70 * grow, '#c6ffc0', 0.1);

  ctx.globalCompositeOperation = 'source-over';
  // Roots and a readable trunk.
  ctx.fillStyle = '#2f4a36';
  ctx.fillRect(Math.round(x - 15 * grow), baseY - 2, Math.round(30 * grow), 3);
  ctx.fillRect(Math.round(x - 6 * grow), baseY - h * 0.66, Math.round(12 * grow), h * 0.66);
  ctx.fillStyle = '#7fa273';
  ctx.fillRect(Math.round(x - 5 * grow), baseY - h * 0.64, Math.max(1, 2 * grow), h * 0.58);

  // Main branches reach into the crown.
  ctx.strokeStyle = '#4e7150';
  ctx.lineWidth = Math.max(2, 4 * grow);
  for (const [tx, ty] of tips) {
    const bx = x + tx * 0.18;
    const by = baseY - h * 0.62;
    const ex = x + tx * grow;
    const ey = baseY + ty * grow;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(x + tx * 0.55 * grow, by - 18 * grow, ex, ey);
    ctx.stroke();
  }

  // Dense crown masses: silhouette first, then pixel leaves and blossoms.
  for (let i = 0; i < tips.length; i++) {
    const [tx, ty] = tips[i];
    const cx = x + tx * grow;
    const cy = baseY + ty * grow;
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + i;
      const px = cx + Math.cos(a) * (7 + (k % 2) * 5) * grow;
      const py = cy + Math.sin(a) * (6 + (k % 2) * 4) * grow;
      ctx.fillStyle = rgba(k % 2 ? '#3f6e4b' : '#55804f', 0.62);
      ctx.beginPath();
      ctx.arc(px, py, (9 + (k % 3) * 3) * grow, 0, TAU);
      ctx.fill();
    }
    for (let k = 0; k < 9; k++) {
      const a = t * 0.2 + i * 1.3 + k;
      const px = cx + Math.cos(a) * (6 + k * 1.8) * grow;
      const py = cy + Math.sin(a) * (5 + k * 1.1) * grow;
      const sz = Math.max(1, 2 * grow);
      ctx.fillStyle = rgba(k % 4 === 0 ? '#ffe8a0' : k % 2 ? '#a8d98e' : '#7fb979', 0.82);
      ctx.fillRect(Math.round(px), Math.round(py), sz, sz + (k % 2));
    }
  }
  // A few bright blossoms catch the halo.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 0.12;
    const px = x + Math.cos(a) * (30 + (i % 3) * 8) * grow;
    const py = baseY - h * 0.68 + Math.sin(a) * 18 * grow;
    ctx.fillStyle = rgba(i % 2 ? '#fff1b1' : '#eaffd2', 0.9);
    ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
  }

  // Trunk and front branches stay readable against the crown.
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(Math.round(x - 6 * grow), baseY - h * 0.58, Math.max(5, 11 * grow), h * 0.58);
  ctx.fillStyle = '#e0c487';
  ctx.fillRect(Math.round(x - 5 * grow), baseY - h * 0.56, Math.max(1, 2 * grow), h * 0.54);
  ctx.fillStyle = '#7d9d6b';
  ctx.fillRect(Math.round(x + 3 * grow), baseY - h * 0.42, Math.max(1, 2 * grow), h * 0.4);
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(Math.round(x - 13 * grow), baseY - 3, Math.round(5 * grow), 3);
  ctx.fillRect(Math.round(x + 8 * grow), baseY - 3, Math.round(5 * grow), 3);
  ctx.strokeStyle = '#3f6045';
  ctx.lineWidth = Math.max(1, 2 * grow);
  for (const i of [0, 1, 2, 3, 4]) {
    const [tx, ty] = tips[i];
    ctx.beginPath();
    ctx.moveTo(x, baseY - h * 0.52);
    ctx.lineTo(x + tx * 0.58 * grow, baseY + ty * 0.62 * grow);
    ctx.stroke();
  }
  // Hanging lights.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + t * 0.18;
    const px = x + Math.cos(a) * (30 + (i % 3) * 10) * grow;
    const py = baseY - h * 0.55 + Math.sin(a) * 18 * grow;
    ctx.fillStyle = rgba(i % 2 ? '#fff1b8' : '#e9ffdd', 0.75);
    ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
  }
  ctx.restore();
}

function drawSkeletonHand(ctx, x, y, rise, alpha) {
  if (rise <= 0.01 || alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha * rise;
  ctx.strokeStyle = '#b9d8a8';
  ctx.lineWidth = 2;
  const base = y;
  const top = y - 22 * rise;
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.lineTo(x, top);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(x, top + 3);
    ctx.lineTo(x - 8 + i * 5, top - 7 - (i % 2) * 3);
    ctx.stroke();
  }
  ctx.fillStyle = '#d9f0c4';
  ctx.fillRect(x - 1, top - 4, 2, 3);
  ctx.restore();
}

function drawFlameCone(ctx, mx, my, tx, ty, intensity, t) {
  if (intensity <= 0.01) return;
  const len = Math.hypot(tx - mx, ty - my);
  const angle = Math.atan2(ty - my, tx - mx);
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = intensity;

  glow(ctx, 0, 0, 26, '#fff3b0', 0.3);
  glow(ctx, len * 0.5, 0, 54, '#ff5a1d', 0.18);

  // Dark smoke underlayer gives the fire a volume before the hot layers.
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = intensity * 0.38;
  ctx.fillStyle = '#241310';
  ctx.beginPath();
  ctx.moveTo(0, -5);
  for (let i = 0; i <= 8; i++) {
    const q = i / 8;
    ctx.lineTo(q * len, -(7 + q * 30 + Math.sin(t * 12 + q * 10) * 5));
  }
  for (let i = 8; i >= 0; i--) {
    const q = i / 8;
    ctx.lineTo(q * len, 7 + q * 38 + Math.sin(t * 14 - q * 9) * 5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = intensity;

  // Three nested flame bodies with ragged, breathing edges.
  const layers = [
    { color: '#ff3a0f', alpha: 0.34, mul: 1.0 },
    { color: '#ff9a35', alpha: 0.46, mul: 0.7 },
    { color: '#ffe4a0', alpha: 0.58, mul: 0.38 },
  ];
  for (let layer = 0; layer < layers.length; layer++) {
    const lay = layers[layer];
    const n = 9;
    const top = [];
    const bottom = [];
    for (let i = 0; i <= n; i++) {
      const q = i / n;
      const x = q * len;
      const taper = Math.sin(Math.min(1, q * 1.15) * Math.PI * 0.95);
      const wave = Math.sin(t * (19 + layer * 5) + q * 13 + layer * 2.1) * (2 + layer * 1.4);
      const w = (6 + q * 44) * lay.mul * (0.45 + taper * 0.9) + wave;
      top.push([x, -w - 2 * Math.sin(q * 20 + t * 24)]);
      bottom.push([x, w + 2 * Math.sin(q * 18 - t * 21 + 1.4)]);
    }
    ctx.fillStyle = rgba(lay.color, lay.alpha);
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i <= n; i++) {
      const [x, y] = top[i];
      const px = top[i - 1][0];
      ctx.quadraticCurveTo((px + x) / 2, (top[i - 1][1] + y) / 2 - 5, x, y);
    }
    for (let i = n; i >= 0; i--) {
      const [x, y] = bottom[i];
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Split tongues that tear away at the end of the cone.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI - Math.PI / 2 + Math.sin(t * 2 + i) * 0.1;
    const reach = len + 12 + Math.sin(t * 23 + i * 3) * 14;
    const spread = 10 + (i % 4) * 5;
    ctx.fillStyle = rgba(i % 3 === 0 ? '#ffe8a3' : '#ff6a22', 0.18 + (i % 3) * 0.06);
    ctx.beginPath();
    ctx.moveTo(len * 0.72, a * spread);
    ctx.quadraticCurveTo(reach * 0.9, a * spread * 1.7, reach, a * spread * 2.1);
    ctx.quadraticCurveTo(len * 0.86, a * spread * 1.1, len * 0.72, a * spread);
    ctx.fill();
  }

  // Hard pixel tongues break the airbrushed silhouette.
  for (let i = 0; i < 26; i++) {
    const q = 0.15 + (i / 26) * 0.85;
    const flip = i % 2 ? 1 : -1;
    const w = (9 + q * 35) * (0.4 + (i % 4) * 0.14);
    const px = q * len;
    const py = flip * (w + 4 + Math.sin(t * 20 + i) * 3);
    ctx.fillStyle = rgba(i % 3 ? '#ff8a33' : '#ffe0a0', 0.55);
    ctx.fillRect(Math.round(px), Math.round(py), 2 + (i % 3), 2 + (i % 2));
    ctx.fillRect(Math.round(px - 1), Math.round(py - flip * 2), 2, 1);
    if (i % 4 === 0) {
      ctx.fillStyle = rgba('#fff0b8', 0.55);
      ctx.fillRect(Math.round(px + 1), Math.round(py + flip * 2), 2, 2);
    }
  }

  // A razor-hot core at the mouth.
  const core = ctx.createLinearGradient(0, 0, len * 0.45, 0);
  core.addColorStop(0, 'rgba(255,255,235,0.95)');
  core.addColorStop(0.5, 'rgba(255,240,180,0.55)');
  core.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(0, -7);
  ctx.quadraticCurveTo(len * 0.25, -15, len * 0.48, 0);
  ctx.quadraticCurveTo(len * 0.25, 15, 0, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGrass(ctx, x, y, color, alpha, t) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - 3 + i * 3, y - 5, x - 5 + i * 5 + Math.sin(t + i) * 1.5, y - 11 - (i % 2) * 4);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Animation library                                                   */
/* ------------------------------------------------------------------ */

export function createAnimations(A) {
  const warrior = { frames: A.warrior_attack, cast: A.warrior_cast };
  const assassin = { frames: A.assassin_attack, cast: A.assassin_cast };
  const ranger = { frames: A.ranger_attack, cast: A.ranger_cast };
  const mage = { frames: A.mage_attack, cast: A.mage_cast };
  const summoner = { frames: A.summoner_attack, cast: A.summoner_cast };
  const healer = { frames: A.healer_attack, cast: A.healer_cast };

  const list = [];

  /* 01 — LICHTKLINGE ------------------------------------------------ */
  list.push({
    id: 'lichtklinge',
    label: 'LICHTKLINGE',
    kindLabel: 'KRIEGER T4 · NAHKAMPF',
    theme: 'sanctum',
    seed: 1101,
    duration: 2.0,
    actor: { x: 138, h: 102, sourceH: 250, frames: warrior.frames, face: 1 },
    target: { x: 346, h: 108, img: A.knight },
    setup(s) {
      s.at(0.2, (q) => {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU;
          q.spawn({
            type: 'spark',
            x: q.actor.x + 40 + Math.cos(a) * 16,
            y: GROUND - 62 + Math.sin(a) * 16,
            vx: Math.cos(a + Math.PI) * 26,
            vy: Math.sin(a + Math.PI) * 26,
            life: 0.5,
            size: 1.2,
            color: '#ffe19a',
            accent: '#ffffff',
            g: 0,
            drag: 0.98,
          });
        }
      });
      s.at(0.42, (q) => {
        q.hitTarget({ knock: 14, freeze: 0.085, shake: 2.7, flash: 0.4, color: '#fff4c4', targetFlash: 0.5 });
        burst(q, q.target.x - 2, GROUND - 62, 30, {
          angle: -Math.PI * 0.35,
          spread: Math.PI * 1.35,
          speed: 210,
          color: '#ffd36b',
          accent: '#fffbe8',
          life: 0.72,
          size: 2.1,
        });
        dust(q, q.target.x, GROUND, 18, { color: '#b49a72', speed: 90 });
        shards(q, q.target.x, GROUND - 20, 6, { color: '#6c5b42', accent: '#f5dfb0', speed: 130 });
        ringWave(q, q.target.x, GROUND + 1, '#ffe3a1', { grow: 75, life: 0.55, size: 18 });
        ringWave(q, q.target.x, GROUND + 1, '#ffffff', { grow: 42, life: 0.35, size: 8, alpha: 0.45 });
      });
      s.at(0.58, (q) => {
        embers(q, q.target.x - 6, GROUND - 54, 14, { speed: 60, color: '#ffaa55', accent: '#fff0b0' });
      });
      s.at(1.05, (q) => {
        smoke(q, q.target.x, GROUND - 40, 5, { color: '#5c5148', speed: 20, back: false });
      });
    },
    actorPose(s) {
      const t = s.t;
      let dx = 0;
      let dy = 0;
      let rot = 0;
      if (t < 0.4) {
        dx = -5 * Math.sin(step(t, 0, 0.32) * Math.PI * 0.5);
        rot = -0.018;
      } else if (t < 0.62) {
        const p = step(t, 0.4, 0.52);
        dx = lerp(0, 22, easeOutCubic(p));
        rot = 0.06 * p;
      } else {
        dx = 22 * (1 - easeInOut(step(t, 0.62, 1.2)));
        rot = 0.06 * (1 - step(t, 0.62, 1.05));
      }
      return { dx, dy, rot, frame: frameAt(t, [[0, 0], [0.24, 1], [0.34, 2], [0.42, 3], [0.5, 4], [0.7, 5], [1.05, 0]]) };
    },
    drawBack(ctx, s) {
      const aura = pulse(s.t, 0.1, 0.35, 0.42, 0.7);
      if (aura > 0) {
        glow(ctx, s.actor.x + 35, GROUND - 64, 28, '#ffd46f', aura * 0.2);
        groundRing(ctx, s.actor.x + 34, GROUND, 22 + Math.sin(s.age * 8) * 2, 6, '#ffd77a', aura * 0.22, 1);
      }
      if (s.t > 0.42) {
        const a = clamp(1 - (s.t - 0.42) / 1.2, 0, 1);
        crack(ctx, s.target.x, GROUND - 4, 38, 5, '#ffd27a', a * 0.75, 8);
        glow(ctx, s.target.x, GROUND - 10, 35, '#ffb84f', a * 0.16);
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      const charge = pulse(t, 0.08, 0.3, 0.4, 0.48);
      if (charge > 0) {
        drawSwordTrail(ctx, s.actor.x + 50, GROUND - 56, charge * 0.9);
        glow(ctx, s.actor.x + 51, GROUND - 56, 20 + Math.sin(t * 30) * 4, '#ffe19a', charge * 0.25);
      }
      if (t > 0.4 && t < 0.76) {
        const p = easeOutCubic(step(t, 0.4, 0.48));
        const fade = 1 - step(t, 0.5, 0.76);
        drawCrescent(ctx, s.target.x - 6, GROUND - 64, 58, 35, -Math.PI * 0.96, -Math.PI * 0.86 + p * 2.55, 9, '#ffb447', fade * 0.58, '#ffe9ab');
        slashArc(ctx, s.target.x - 6, GROUND - 64, 58, 35, -2.65, -0.05, 2.8, '#ffe19a', fade * 0.85, '#ffffff');
        if (t < 0.55) {
          for (let i = 0; i < 5; i++) {
            const q = p * 0.8 + i * 0.03;
            const px = lerp(s.actor.x + 48, s.target.x - 16, q);
            const py = lerp(GROUND - 96, GROUND - 42, q) + Math.sin(i * 2.1) * 6;
            glow(ctx, px, py, 7, '#fff4c6', 0.16);
          }
        }
        glow(ctx, s.target.x - 10, GROUND - 62, 38, '#ffe6a3', fade * 0.24);
        // A hard glint at the contact point, kept small and white.
        if (t > 0.42 && t < 0.58) {
          const g = 1 - step(t, 0.44, 0.58);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = rgba('#ffffff', g);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(s.target.x - 30, GROUND - 64);
          ctx.lineTo(s.target.x + 18, GROUND - 64);
          ctx.moveTo(s.target.x - 8, GROUND - 92);
          ctx.lineTo(s.target.x - 8, GROUND - 36);
          ctx.stroke();
          ctx.restore();
        }
      }
      if (t > 0.46 && t < 0.9) {
        const p = step(t, 0.46, 0.9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - p) * 0.5;
        ctx.strokeStyle = '#fff2be';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(s.target.x - 5, GROUND - 60, 42 + p * 30, 20 + p * 20, -0.2, 0.2, 2.2);
        ctx.stroke();
        ctx.restore();
      }
    },
  });

  /* 02 — SCHATTENFÄCHER -------------------------------------------- */
  list.push({
    id: 'schattenfaecher',
    label: 'SCHATTENFÄCHER',
    kindLabel: 'ASSASSINE T4 · MULTI-DASH',
    theme: 'crimson',
    seed: 2202,
    duration: 2.25,
    actor: { x: 132, h: 98, sourceH: 250, frames: assassin.frames, face: 1 },
    target: { x: 348, h: 104, img: A.knight },
    setup(s) {
      s._slashes = [];
      s._ghosts = [];
      s.at(0.2, (q) => {
        smoke(q, q.actor.x, GROUND - 20, 5, { color: '#25102c', speed: 25 });
      });
      const strike = (at, angle) => {
        s.at(at, (scene) => {
          scene.hitTarget({ knock: 9, freeze: 0.055, shake: 2.6, flash: 0.08, color: '#ff91b0', flashTime: 0.14, targetFlash: 0.32 });
          scene._slashes.push({ age: 0, angle, final: false });
          scene._ghosts.push({ x: scene.target.x - 35 + angle * 20, age: 0 });
          burst(scene, scene.target.x, GROUND - 58, 18, {
            angle: angle,
            spread: 1.2,
            speed: 190,
            color: '#ff6e94',
            accent: '#ffd7dc',
            life: 0.55,
            size: 1.8,
          });
          leaves(scene, scene.target.x, GROUND - 48, 6, {
            color: '#6c244f',
            accent: '#ffb4c8',
            speed: 90,
            life: 1.0,
            size: 3.2,
          });
          ringWave(scene, scene.target.x, GROUND, '#ff6e94', { grow: 50, life: 0.4, size: 12, alpha: 0.6 });
        });
      };
      strike(0.36, -0.75);
      strike(0.47, 0.65);
      strike(0.58, -0.25);
      strike(0.69, 0.25);
      s.at(0.86, (q) => {
        q.hitTarget({ knock: 18, freeze: 0.13, shake: 4.5, flash: 0.22, color: '#ff8ba5', flashTime: 0.3, targetFlash: 0.45 });
        q._slashes.push({ age: 0, angle: -1.2, final: true });
        q._slashes.push({ age: 0, angle: 0.8, final: true });
        burst(q, q.target.x, GROUND - 55, 34, {
          angle: 0,
          spread: TAU,
          speed: 180,
          color: '#ff577c',
          accent: '#ffe4e4',
          life: 0.8,
          size: 2.4,
        });
        shards(q, q.target.x, GROUND - 30, 8, { color: '#48152c', accent: '#ff9bb2', speed: 120 });
        dust(q, q.target.x, GROUND, 14, { color: '#4b2435', speed: 100 });
        ringWave(q, q.target.x, GROUND, '#ff7898', { grow: 95, life: 0.55, size: 20 });
      });
      s.at(1.18, (q) => {
        smoke(q, q.actor.x, GROUND - 10, 8, { color: '#271029', speed: 30 });
      });
      s.at(1.45, (q) => {
        smoke(q, q.target.x, GROUND - 5, 7, { color: '#1d0b1d', speed: 22 });
      });
    },
    actorPose(s) {
      const t = s.t;
      let dx = 0;
      let alpha = 1;
      let rot = 0;
      if (t >= 0.28 && t < 0.72) {
        dx = lerp(0, 128, easeOutCubic(step(t, 0.28, 0.38)));
      } else if (t >= 0.72 && t < 1.05) {
        dx = 128;
        alpha = 1 - step(t, 0.72, 0.82);
      } else if (t >= 1.05 && t < 1.25) {
        dx = 0;
        alpha = step(t, 1.08, 1.22);
      } else {
        dx = 0;
      }
      if (t < 0.28) rot = -0.03;
      if (t > 0.3 && t < 0.9) alpha *= 0.65;
      return {
        dx,
        rot,
        alpha,
        frame: frameAt(t, [[0, 0], [0.2, 1], [0.3, 2], [0.36, 3], [0.45, 2], [0.56, 2], [0.7, 1], [1.0, 0]]),
        ghosts: t > 0.3 && t < 0.75 ? [{ dx: -26, alpha: 0.2, color: '#ff547c' }, { dx: -48, alpha: 0.1, color: '#7cc9ff' }] : undefined,
      };
    },
    update(s, dt) {
      for (const g of s._ghosts || []) g.age += dt;
      for (const sl of s._slashes || []) sl.age += dt;
    },
    drawBack(ctx, s) {
      if (s.t < 1.5) {
        ctx.save();
        ctx.fillStyle = `rgba(10,2,12,${0.28 * pulse(s.t, 0.05, 0.2, 1.1, 1.55)})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      if (s.t > 0.3 && s.t < 1.05) {
        const f = s.def.actor.frames[2];
        const spr = pixelSprite(f, s.actor.h * (f.naturalHeight / s.actor.sourceH));
        if (spr) {
          for (const g of s._ghosts) {
            if (g.age < 0.22) {
              drawSprite(ctx, spr, g.x, GROUND - 2, {
                flip: true,
                alpha: 0.28 * (1 - g.age / 0.22),
                ghostColor: '#ff4f78',
              });
            }
          }
        }
      }
    },
    drawFront(ctx, s) {
      const slashes = s._slashes || [];
      for (const sl of slashes) {
        const alpha = clamp(1 - sl.age / 0.7, 0, 1);
        if (alpha <= 0) continue;
        const cx = s.target.x;
        const cy = GROUND - 58;
        const a = sl.angle;
        const len = sl.final ? 64 : 48;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.5;
        ctx.strokeStyle = sl.final ? '#ffd4dc' : '#ff9eb2';
        ctx.lineWidth = sl.final ? 2 : 1;
        ctx.beginPath();
        ctx.arc(cx, cy, len * 0.72, a - 0.55, a + 0.55);
        ctx.stroke();
        ctx.restore();
        // Soft fan volume behind the hard blade line.
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(a);
        const fan = ctx.createLinearGradient(0, 0, len, 0);
        fan.addColorStop(0, rgba(sl.final ? '#ff4f75' : '#c44b78', alpha * 0.1));
        fan.addColorStop(1, rgba('#ff4f75', 0));
        ctx.fillStyle = fan;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, len, -0.5, 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        drawCrescent(ctx, cx, cy, len * 0.78, len * 0.4, -0.55, 0.55, 5, sl.final ? '#d93c6a' : '#c44b78', alpha * 0.26, '#ffdce4', 1, a);
        drawBladeLine(
          ctx,
          cx - Math.cos(a) * len,
          cy - Math.sin(a) * len * 0.6,
          cx + Math.cos(a) * len,
          cy + Math.sin(a) * len * 0.6,
          alpha,
          sl.final ? '#ff456d' : '#ff7b97',
          sl.final ? 4 : 2.4,
        );
        drawBladeLine(
          ctx,
          cx - Math.cos(a + 0.15) * len * 0.8,
          cy - Math.sin(a + 0.15) * len * 0.6,
          cx + Math.cos(a + 0.15) * len * 1.1,
          cy + Math.sin(a + 0.15) * len * 0.6,
          alpha * 0.35,
          '#ffd0d8',
          1,
        );
      }
      if (s.t > 0.33 && s.t < 0.95) {
        const p = step(s.t, 0.33, 0.9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - p) * 0.28;
        ctx.strokeStyle = '#ff5c83';
        ctx.lineWidth = 1;
        for (let i = 0; i < 5; i++) {
          const a = -1.2 + i * 0.62;
          ctx.beginPath();
          ctx.moveTo(s.target.x - 80, GROUND - 8);
          ctx.quadraticCurveTo(s.target.x, GROUND - 130 - i * 3, s.target.x + 80, GROUND - 4);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (s.t > 0.22 && s.t < 0.75) {
        glow(ctx, s.target.x, GROUND - 58, 22, '#ff6688', 0.12);
      }
    },
  });

  /* 03 — LEBENSPFEIL ------------------------------------------------ */
  list.push({
    id: 'lebenspfeil',
    label: 'LEBENSPFEIL',
    kindLabel: 'BOGENSCHÜTZE T4 · AUFGELADEN',
    theme: 'grove',
    seed: 3303,
    duration: 2.15,
    actor: { x: 126, h: 104, sourceH: 250, frames: ranger.frames, face: 1 },
    target: { x: 354, h: 108, img: A.goblin },
    setup(s) {
      s.at(0.22, (q) => {
        leaves(q, q.actor.x + 34, GROUND - 48, 8, { color: '#8ee09a', speed: 65, life: 1.1, size: 2.5 });
      });
      s.at(0.54, (q) => {
        burst(q, q.actor.x + 42, GROUND - 62, 18, {
          angle: -0.1,
          spread: 1.3,
          speed: 110,
          color: '#b7f59b',
          accent: '#ffffff',
          life: 0.55,
          size: 1.7,
          gravity: 20,
        });
        ringWave(q, q.actor.x + 20, GROUND, '#9ff0a0', { grow: 55, life: 0.5, size: 15 });
      });
      s.at(0.76, (q) => {
        q.hitTarget({ knock: 12, freeze: 0.09, shake: 2.4, flash: 0.24, color: '#d8ffc0', targetFlash: 0.42 });
        burst(q, q.target.x - 8, GROUND - 58, 30, {
          angle: -Math.PI * 0.2,
          spread: Math.PI * 1.2,
          speed: 155,
          color: '#8de58d',
          accent: '#f7ffce',
          life: 0.85,
          size: 2.2,
          gravity: 190,
        });
        leaves(q, q.target.x, GROUND - 45, 22, {
          color: '#78d989',
          accent: '#ecffc4',
          speed: 120,
          life: 1.4,
          size: 3.4,
        });
        dust(q, q.target.x, GROUND, 14, { color: '#8d7d55', speed: 90 });
        ringWave(q, q.target.x, GROUND, '#b9ff9a', { grow: 85, life: 0.65, size: 16 });
      });
      s.at(0.9, (q) => {
        q._roots = 1;
      });
    },
    actorPose(s) {
      const t = s.t;
      const draw = easeOutCubic(step(t, 0.08, 0.45));
      let dx = 0;
      let rot = 0;
      if (t > 0.56) dx = 8 * (1 - step(t, 0.7, 1.2));
      if (t > 0.5) rot = 0.02;
      return {
        dx,
        dy: -1.5 * draw,
        rot,
        frame: frameAt(t, [[0, 0], [0.22, 1], [0.4, 2], [0.54, 3], [0.66, 4], [0.9, 5], [1.35, 0]]),
      };
    },
    drawBack(ctx, s) {
      const charge = pulse(s.t, 0.08, 0.3, 0.55, 0.66);
      if (charge > 0) {
        groundRing(ctx, s.actor.x + 6, GROUND, 26 + Math.sin(s.age * 6) * 3, 7, '#a7e88d', charge * 0.28, 1);
        glow(ctx, s.actor.x + 42, GROUND - 61, 30, '#b6ff9d', charge * 0.3);
      }
      if (s._roots) {
        const a = 1 - step(s.t, 1.0, 1.9);
        glow(ctx, s.target.x, GROUND - 4, 45, '#8cff92', a * 0.18);
        crack(ctx, s.target.x, GROUND - 2, 30, 4, '#a7ff8d', a * 0.4, 17);
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      const pull = easeOutCubic(step(t, 0.1, 0.5));
      const sx = s.actor.x + 30;
      const sy = GROUND - 62;
      const tx = s.target.x - 12;
      const ty = GROUND - 58;
      if (t < 0.6) {
        const q = pull;
        // A drawn bow made of light.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba('#c7ffad', 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 8, sy - 24);
        ctx.quadraticCurveTo(sx - 28, sy, sx - 8, sy + 24);
        ctx.stroke();
        ctx.restore();
        drawArrow(ctx, sx, sy, -0.04, 0.55 + q * 0.2, '#b9ff9e', q);
        glow(ctx, sx - 8, sy, 13 + q * 8, '#eaffc4', q * 0.35);
        for (let i = 0; i < 7; i++) {
          const ang = s.age * 1.4 + (i / 7) * TAU;
          const rr = 18 + q * 18;
          const px = sx + Math.cos(ang) * rr;
          const py = sy + Math.sin(ang) * rr * 0.55;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = q * 0.5;
          ctx.fillStyle = i % 2 ? '#bfffa4' : '#f2ffce';
          ctx.translate(px, py);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.ellipse(0, 0, 3, 1.2, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      }
      if (t > 0.55 && t < 0.85) {
        const p = step(t, 0.55, 0.76);
        const x = lerp(sx + 12, tx, easeInCubic(p));
        drawArrow(ctx, x, sy, 0, 1.2, '#d8ffad', 1, 55);
        if (p < 0.95) {
          for (let i = 1; i < 5; i++) {
            drawArrow(ctx, x - i * 14, sy + Math.sin(i * 1.7) * 4, 0, 0.55, '#9affab', 0.28 * (1 - p), 20);
          }
        }
      }
      if (s._roots) {
        const a = 1 - step(t, 1.1, 1.95);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = '#9eff8c';
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 6; i++) {
          const bx = s.target.x - 28 + i * 11;
          ctx.beginPath();
          ctx.moveTo(bx, GROUND);
          ctx.bezierCurveTo(bx - 12, GROUND - 16, bx + 8, GROUND - 30, s.target.x + (i - 2.5) * 6, GROUND - 43);
          ctx.stroke();
          ctx.fillStyle = '#d7ffc2';
          ctx.fillRect(s.target.x + (i - 2.5) * 6, GROUND - 45, 2, 2);
          if (i % 2 === 0) {
            ctx.fillStyle = i % 4 ? '#e8ffb0' : '#ffffff';
            for (let k = 0; k < 5; k++) {
              const a = (k / 5) * TAU + s.age;
              ctx.beginPath();
              ctx.arc(s.target.x + (i - 2.5) * 6 + Math.cos(a) * 3, GROUND - 44 + Math.sin(a) * 2, 1.8, 0, TAU);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }
    },
  });

  /* 04 — TOTENLEGION ------------------------------------------------ */
  list.push({
    id: 'totenlegion',
    label: 'TOTENLEGION',
    kindLabel: 'BESCHWÖRER T4 · SUMMON',
    theme: 'grove',
    seed: 4404,
    duration: 2.45,
    actor: { x: 122, h: 104, sourceH: 250, frames: summoner.frames, face: 1 },
    target: { x: 368, h: 112, img: A.knight },
    setup(s) {
      s._minions = [];
      s.at(0.18, (q) => {
        souls(q, q.actor.x + 38, GROUND - 40, 12, { color: '#8ce27d', speed: 40, life: 1.3 });
      });
      s.at(0.5, (q) => {
        q._summon = 1;
        q.freeze = Math.max(q.freeze, 0.06);
        q.flash = Math.max(q.flash, 0.22);
        q.flashColor = '#9cff8b';
        q.shakeAmp = 2.2;
        q.shakeTime = 0.3;
        burst(q, q.actor.x + 20, GROUND, 20, {
          angle: -Math.PI / 2,
          spread: Math.PI * 1.4,
          speed: 130,
          color: '#8de56f',
          accent: '#e5ffcb',
          life: 0.8,
          size: 2,
          gravity: 220,
        });
        dust(q, q.actor.x + 20, GROUND, 18, { color: '#7e745d', speed: 70 });
        ringWave(q, q.actor.x + 20, GROUND, '#9cff87', { grow: 85, life: 0.6, size: 14 });
      });
      s.at(0.62, (q) => {
        q.hitTarget({ knock: 11, freeze: 0.07, shake: 2.2, flash: 0.35, color: '#ccffb2', targetFlash: 0.4 });
        souls(q, q.target.x, GROUND - 40, 18, { color: '#a5e88d', speed: 80, life: 1.2 });
        burst(q, q.target.x, GROUND - 52, 16, {
          angle: -Math.PI * 0.5,
          spread: Math.PI * 1.3,
          speed: 120,
          color: '#a4e88e',
          accent: '#f1ffd8',
          life: 0.7,
          size: 1.8,
          gravity: 80,
        });
        ringWave(q, q.target.x, GROUND, '#a4e88e', { grow: 65, life: 0.5, size: 12, alpha: 0.5 });
      });
      s.at(0.7, (q) => {
        q._minions.push({ x: q.actor.x + 92, born: q.t, h: 60, flip: true });
        q._minions.push({ x: q.actor.x + 134, born: q.t + 0.1, h: 53, flip: true });
      });
      s.at(1.1, (q) => {
        q.freeze = Math.max(q.freeze, 0.04);
        q.shakeAmp = 1.4;
        q.shakeTime = 0.2;
      });
    },
    actorPose(s) {
      const t = s.t;
      let dy = 0;
      if (t > 0.5 && t < 0.75) dy = -3 * Math.sin(step(t, 0.5, 0.75) * Math.PI);
      return {
        dy,
        frame: frameAt(t, [[0, 0], [0.2, 1], [0.35, 2], [0.46, 3], [0.6, 4], [0.9, 2], [1.3, 0]]),
      };
    },
    drawBack(ctx, s) {
      const a = pulse(s.t, 0.08, 0.25, 0.9, 1.5);
      pixelRuneCircle(ctx, s.actor.x + 28, GROUND, 68, '#8fe374', a * 0.36, s.age, 16);
      pixelRuneCircle(ctx, s.actor.x + 28, GROUND, 42, '#caffb3', a * 0.25, -s.age * 0.7, 12);
      if (s.t > 0.45) {
        const f = 1 - step(s.t, 0.7, 1.5);
        glow(ctx, s.actor.x + 28, GROUND - 30, 52, '#6fea78', f * 0.14);
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      if (t > 0.18 && t < 0.55) {
        const q = pulse(t, 0.18, 0.3, 0.46, 0.56);
        for (let i = 0; i < 4; i++) {
          const a = s.age * 2 + (i / 4) * TAU;
          const px = s.actor.x + 32 + Math.cos(a) * (20 + i * 3);
          const py = GROUND - 50 + Math.sin(a) * 12;
          glow(ctx, px, py, 8, '#8dff89', q * 0.2);
        }
      }
      if (s._summon) {
        const rise = easeOutCubic(step(t, 0.5, 0.75));
        drawSkeletonHand(ctx, s.actor.x + 76, GROUND, rise, 0.95);
        drawSkeletonHand(ctx, s.actor.x + 118, GROUND, rise * 0.9, 0.8);
      }
      for (const m of s._minions || []) {
        const rise = easeOutCubic(step(t, m.born, m.born + 0.42));
        if (rise <= 0) continue;
        const y = GROUND + 50 - rise * 50;
        const bob = Math.sin(s.age * 2.6 + m.x) * 1.2;
        const lunge = pulse(t, 0.58, 0.64, 0.9, 1.2);
        const dir = s.target.x > m.x ? 1 : -1;
        const sway = Math.sin(s.age * 3 + m.x) * 0.045;
        const rot = sway + lunge * 0.14 * dir;
        const dx = dir * lunge * 7;
        const spr = pixelSprite(A.skeleton, m.h);
        if (!spr) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, GROUND - rise * 62, W, rise * 62);
        ctx.clip();
        drawSprite(ctx, spr, m.x + dx + 1, y + bob + 1, { flip: m.flip, alpha: 0.4, ghostColor: '#6dff8b', rot });
        drawSprite(ctx, spr, m.x + dx, y + bob, { flip: m.flip, alpha: 0.96, rot });
        ctx.restore();
        if (rise > 0.65) {
          glow(ctx, m.x, GROUND - m.h * 0.78, 7, '#d5ffb4', rise * 0.35);
          glow(ctx, m.x, GROUND - m.h * 0.4, 24, '#a4ff86', rise * 0.08);
          ctx.fillStyle = rgba('#d8ffb4', rise * 0.8);
          ctx.fillRect(m.x - 4, GROUND - m.h * 0.78, 1.5, 1.5);
          ctx.fillRect(m.x + 4, GROUND - m.h * 0.78, 1.5, 1.5);
        }
      }
      if (t > 0.52 && t < 1.2) {
        const a = pulse(t, 0.52, 0.62, 0.9, 1.2);
        const sx = s.actor.x + 42;
        const sy = GROUND - 54;
        const tx = s.target.x - 18;
        const ty = GROUND - 48;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.38;
        ctx.strokeStyle = '#9aff8d';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.bezierCurveTo(sx + 55, sy - 28, tx - 55, ty - 28, tx, ty);
        ctx.stroke();
        ctx.globalAlpha = a * 0.2;
        ctx.strokeStyle = '#e8ffd6';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        for (let i = 0; i < 5; i++) {
          const q = (s.age * 0.8 + i / 5) % 1;
          const px = lerp(sx, tx, q);
          const py = lerp(sy, ty, q) - Math.sin(q * Math.PI) * 20;
          glow(ctx, px, py, 5, '#c8ffb2', a * 0.3);
        }
      }
      if (t > 0.55) {
        const a = 1 - step(t, 0.85, 1.6);
        glow(ctx, s.target.x, GROUND - 38, 28, '#90ff7a', a * 0.14);
        for (let i = 0; i < 3; i++) {
          const px = s.target.x + Math.sin(s.age * 2 + i * 2) * 12;
          const py = GROUND - 30 - ((s.age * 26 + i * 13) % 50);
          ctx.fillStyle = rgba('#c7ffa8', a * 0.5);
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
    },
    targetPose(s) {
      const t = s.t;
      const recoil = pulse(t, 0.62, 0.7, 0.95, 1.55);
      return {
        rot: -0.065 * recoil,
        dy: -2.5 * recoil,
        flash: 0.18 * pulse(t, 0.62, 0.65, 0.78, 1.0),
        flashColor: '#d8ffc0',
      };
    },
  });

  /* 05 — FEUERATEM -------------------------------------------------- */
  list.push({
    id: 'feueratem',
    label: 'FEUERATEM',
    kindLabel: 'DRACHE · MONSTER-ANGRIFF',
    theme: 'ash',
    seed: 5505,
    duration: 2.2,
    actor: { x: 118, h: 148, sourceH: 220, frames: [A.dragon], face: 1 },
    target: { x: 364, h: 106, img: A.knight },
    setup(s) {
      s._emit = 0;
      s.at(0.16, (q) => {
        embers(q, q.actor.x + 58, GROUND - 96, 8, { angle: -1.4, spread: 0.8, speed: 32, life: 0.8, color: '#ff7d43' });
      });
      s.at(0.5, (q) => {
        q._breath = 1;
        q.freeze = Math.max(q.freeze, 0.05);
        q.shakeAmp = 2.2;
        q.shakeTime = 0.7;
      });
      s.at(0.7, (q) => {
        q.hitTarget({ knock: 14, freeze: 0.075, shake: 3.2, flash: 0.48, color: '#ffb05a', flashTime: 0.4, targetFlash: 0.42 });
        embers(q, q.target.x, GROUND - 52, 32, {
          angle: -1.4,
          spread: 1.5,
          speed: 150,
          color: '#ff6b2f',
          accent: '#ffe3a0',
          life: 0.95,
          size: 2.2,
          gravity: 90,
        });
        smoke(q, q.target.x, GROUND - 36, 12, { color: '#3c2b2b', speed: 38, life: 1.5 });
        shards(q, q.target.x, GROUND - 26, 5, { color: '#3b2420', accent: '#ff9a58', speed: 100 });
        ringWave(q, q.target.x, GROUND, '#ff8d4d', { grow: 80, life: 0.6, size: 16 });
      });
    },
    update(s, dt) {
      if (s._breath && s.t > 0.52 && s.t < 0.95) {
        s._emit += dt;
        while (s._emit > 0.035) {
          s._emit -= 0.035;
          const mx = s.actor.x + 61;
          const my = GROUND - 108;
          const tx = s.target.x;
          const ty = GROUND - 52;
          const a = Math.atan2(ty - my, tx - mx) + (s.rng() - 0.5) * 0.3;
          s.spawn({
            type: s.rng() < 0.15 ? 'smoke' : 'ember',
            x: mx,
            y: my,
            vx: Math.cos(a) * (150 + s.rng() * 100),
            vy: Math.sin(a) * (150 + s.rng() * 100),
            g: -20,
            drag: 0.97,
            life: 0.5 + s.rng() * 0.3,
            size: 2 + s.rng() * 2.4,
            color: s.rng() < 0.5 ? '#ff6b35' : '#ffb15a',
            accent: '#fff0b0',
            rot: s.rng() * TAU,
            floor: false,
          });
        }
      }
    },
    actorPose(s) {
      const t = s.t;
      const rear = pulse(t, 0.1, 0.4, 0.48, 0.65);
      const breath = pulse(t, 0.5, 0.6, 0.9, 1.3);
      let dy = -rear * 5;
      let rot = -0.035 * rear;
      let sx = 1;
      let sy = 1;
      if (breath > 0) {
        rot += 0.025 * breath;
        sy = 1 + 0.012 * Math.sin(t * 28);
      }
      return { dy, rot, sx, sy, frame: 0, flash: breath * 0.08 };
    },
    drawBack(ctx, s) {
      // A procedural wing flap sits behind the folded dragon sprite.
      if (s.t < 1.55) {
        const flap = 0.5 + 0.5 * Math.sin(s.age * 3.6);
        const x = s.actor.x;
        const lift = flap * 14;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#45141b';
        ctx.beginPath();
        ctx.moveTo(x + 28, GROUND - 92);
        ctx.quadraticCurveTo(x - 8, GROUND - 128 - lift, x - 38, GROUND - 112 - lift);
        ctx.quadraticCurveTo(x - 20, GROUND - 84 - lift * 0.3, x + 6, GROUND - 68);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = '#ff6b3a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 24, GROUND - 92);
        ctx.lineTo(x - 30, GROUND - 108 - lift);
        ctx.moveTo(x + 14, GROUND - 84);
        ctx.lineTo(x - 20, GROUND - 100 - lift * 0.7);
        ctx.stroke();
        ctx.restore();
      }
      const heat = pulse(s.t, 0.45, 0.6, 0.92, 1.4);
      if (heat > 0) {
        glow(ctx, s.actor.x + 58, GROUND - 104, 34, '#ff6e2e', heat * 0.2);
        glow(ctx, s.actor.x + 52, GROUND - 102, 14, '#ffe4a0', heat * 0.2);
      }
      if (s.t > 0.7) {
        const a = 1 - step(s.t, 0.95, 1.8);
        glow(ctx, s.target.x, GROUND - 4, 50, '#ff5c21', a * 0.15);
        ctx.save();
        ctx.globalAlpha = a * 0.22;
        ctx.fillStyle = '#100604';
        ctx.beginPath();
        ctx.ellipse(s.target.x, GROUND - 2, 44, 9, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      const breath = pulse(t, 0.5, 0.56, 0.92, 1.15);
      if (breath > 0) {
        const mx = s.actor.x + 62;
        const my = GROUND - 108;
        const tx = s.target.x + 4;
        const ty = GROUND - 52;
        // Loose pixel smoke above the cone.
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 5; i++) {
          const q = 0.25 + i * 0.16;
          const sx = lerp(mx, tx, q);
          const sy = my - 14 - Math.sin(s.age * 3 + i) * 5 - i * 2;
          ctx.globalAlpha = breath * (0.14 - i * 0.015);
          ctx.fillStyle = '#2a1916';
          ctx.beginPath();
          ctx.ellipse(sx, sy, 11 + i * 3, 5 + i * 2, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
        // Open the jaw over the closed source sprite during the breath.
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = breath * 0.9;
        ctx.fillStyle = '#2b090d';
        ctx.beginPath();
        ctx.moveTo(mx - 8, my - 3);
        ctx.lineTo(mx + 26, my - 11);
        ctx.lineTo(mx + 29, my + 8);
        ctx.lineTo(mx - 4, my + 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffe2a0';
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(mx + 4 + i * 8, my - 6 + i, 2, 4);
        }
        ctx.fillStyle = '#ff6a2a';
        ctx.fillRect(mx + 4, my + 2, 18, 2);
        ctx.restore();
        // Dark under-volume, then layered fire, then a hot mouth core.
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = breath * 0.26;
        ctx.fillStyle = '#21100b';
        ctx.beginPath();
        ctx.moveTo(mx - 4, my - 13);
        ctx.quadraticCurveTo(mx + 70, my - 46, tx + 18, ty - 34);
        ctx.quadraticCurveTo(tx + 46, ty, tx + 10, ty + 30);
        ctx.quadraticCurveTo(mx + 60, my + 35, mx - 4, my + 13);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        drawFlameCone(ctx, mx, my, tx, ty, breath, s.age, 5505);
        // Flame licks wrapping the target.
        if (t > 0.62) {
          const a = 1 - step(t, 0.98, 1.3);
          for (let i = 0; i < 7; i++) {
            const px = s.target.x - 18 + (i % 4) * 11;
            const h = 10 + (i % 3) * 8 + Math.sin(s.age * 16 + i) * 3;
            const flick = Math.sin(s.age * 23 + i * 2.2) * 3;
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = a * 0.35;
            ctx.fillStyle = i % 2 ? '#ff8a36' : '#ffe2a0';
            ctx.beginPath();
            ctx.moveTo(px - 5, GROUND - 8);
            ctx.quadraticCurveTo(px - 2 + flick, GROUND - 20 - h * 0.5, px + flick * 0.3, GROUND - 18 - h);
            ctx.quadraticCurveTo(px + 4 + flick, GROUND - 20 - h * 0.6, px + 5, GROUND - 8);
            ctx.fill();
            ctx.restore();
          }
        }
      }
      if (t > 0.62 && t < 1.5) {
        const a = pulse(t, 0.62, 0.72, 1.03, 1.5);
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = a * 0.32;
        ctx.fillStyle = '#1a0e0b';
        ctx.beginPath();
        ctx.ellipse(s.target.x + 8, GROUND - 50, 46, 38, 0, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = a * 0.18;
        ctx.fillStyle = '#4a2b20';
        ctx.beginPath();
        ctx.ellipse(s.target.x - 12, GROUND - 76, 32, 28, 0, 0, TAU);
        ctx.ellipse(s.target.x + 36, GROUND - 38, 26, 22, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      if (t > 0.7 && t < 1.3) {
        const a = 1 - step(t, 0.95, 1.3);
        glow(ctx, s.target.x, GROUND - 48, 42, '#ff5a23', a * 0.22);
      }
      // Rising heat embers after the cone.
      if (t > 0.8 && t < 1.8) {
        const a = 1 - step(t, 1.1, 1.8);
        for (let i = 0; i < 8; i++) {
          const px = s.target.x + Math.sin(s.age * 2 + i * 2.4) * 18;
          const py = GROUND - 20 - ((s.age * 24 + i * 17) % 55);
          ctx.fillStyle = rgba(i % 2 ? '#ff9b56' : '#ffe4a8', a * 0.5);
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
    },
  });

  /* 06 — HIMMELSGERICHT ------------------------------------------- */
  list.push({
    id: 'himmelsgericht',
    label: 'HIMMELSGERICHT',
    kindLabel: 'KRIEGER · ULTIMATE',
    theme: 'sanctum',
    seed: 6606,
    duration: 3.2,
    actor: { x: 138, h: 104, sourceH: 250, frames: warrior.frames, face: 1 },
    target: { x: 350, h: 148, img: A.dragon },
    setup(s) {
      s.at(0.18, (q) => {
        feathers(q, q.actor.x + 20, GROUND - 90, 12, { color: '#ffe9ad', speed: 35, life: 1.8, gravity: -5 });
        burst(q, q.actor.x + 20, GROUND - 70, 16, {
          type: 'spark',
          angle: -Math.PI / 2,
          spread: 1.1,
          speed: 65,
          color: '#ffe39a',
          accent: '#ffffff',
          life: 0.8,
          gravity: -25,
        });
      });
      s.at(0.52, (q) => {
        q._judgement = 1;
        q.shakeAmp = 1.4;
        q.shakeTime = 0.5;
        ringWave(q, q.target.x, GROUND, '#ffe3a0', { grow: 80, life: 0.8, size: 20, alpha: 0.3 });
      });
      s.at(0.9, (q) => {
        q.hitTarget({ knock: 28, freeze: 0.12, shake: 5.8, flash: 0.3, color: '#fff9d8', flashTime: 0.45, targetFlash: 0.55 });
        burst(q, q.target.x, GROUND - 62, 42, {
          angle: -Math.PI / 2,
          spread: Math.PI * 1.25,
          speed: 230,
          color: '#ffe19a',
          accent: '#ffffff',
          life: 1.0,
          size: 2.4,
          gravity: 280,
        });
        dust(q, q.target.x, GROUND, 30, { color: '#a99676', speed: 130, size: 3 });
        shards(q, q.target.x, GROUND - 30, 14, { color: '#584d40', accent: '#ffe6aa', speed: 170, size: 4 });
        ringWave(q, q.target.x, GROUND, '#fff0b4', { grow: 145, life: 0.8, size: 20, width: 3 });
        ringWave(q, q.target.x, GROUND, '#ffffff', { grow: 95, life: 0.5, size: 10, alpha: 0.55 });
        feathers(q, q.target.x, GROUND - 60, 26, { color: '#fff0b9', speed: 90, life: 1.7, gravity: 25 });
      });
      s.at(1.15, (q) => {
        q.target.dead = true;
        q.target.deathAt = 0;
        smoke(q, q.target.x, GROUND - 40, 16, { color: '#49423e', speed: 35, life: 2.0 });
        embers(q, q.target.x, GROUND - 24, 22, { speed: 55, color: '#ffb35e', accent: '#ffe7a8', life: 1.5 });
      });
      s.at(1.5, (q) => {
        ringWave(q, q.target.x, GROUND, '#ffe7a8', { grow: 115, life: 1.1, size: 24, alpha: 0.25 });
      });
    },
    actorPose(s) {
      const t = s.t;
      let dy = 0;
      let rot = 0;
      let sx = 1;
      let sy = 1;
      if (t > 0.08 && t < 0.9) {
        rot = -0.035 * pulse(t, 0.08, 0.3, 0.7, 0.95);
        dy = -2 * pulse(t, 0.08, 0.3, 0.7, 0.95);
      }
      if (t > 0.9 && t < 1.2) {
        sy = 1 - 0.04 * pulse(t, 0.9, 0.97, 1.05, 1.25);
        dy = 5 * pulse(t, 0.9, 0.98, 1.05, 1.3);
      }
      return {
        dx: 0,
        dy,
        rot,
        sx,
        sy,
        frame: frameAt(t, [[0, 0], [0.2, 2], [0.45, 1], [0.7, 2], [0.9, 3], [1.15, 4], [1.7, 0]]),
      };
    },
    drawBack(ctx, s) {
      const charge = pulse(s.t, 0.05, 0.3, 0.9, 1.5);
      pixelRuneCircle(ctx, s.actor.x + 8, GROUND, 84, '#ffe0a0', charge * 0.2, s.age * 0.4, 18);

      // Two wings of light behind the warrior.
      if (charge > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = charge;
        for (const side of [-1, 1]) {
          for (let i = 0; i < 4; i++) {
            const baseX = s.actor.x + side * (14 + i * 8);
            const baseY = GROUND - 78 - i * 7;
            const len = 30 + i * 11;
            ctx.fillStyle = rgba(i % 2 ? '#ffe8ad' : '#fff8dc', 0.1 + i * 0.035);
            ctx.beginPath();
            ctx.moveTo(baseX, baseY);
            ctx.lineTo(baseX + side * len, baseY - len * 0.55 + i * 4);
            ctx.lineTo(baseX + side * (len * 0.65), baseY + 9);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = rgba('#fff3c4', 0.22);
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      if (s._judgement) {
        const a = pulse(s.t, 0.52, 0.7, 1.15, 2.2);
        glow(ctx, s.target.x, GROUND - 90, 70, '#ffe3a4', a * 0.25);
        groundRing(ctx, s.target.x, GROUND, 72, 20, '#ffe6aa', a * 0.45, 2);
      }
      if (s.t > 0.9) {
        const a = 1 - step(s.t, 1.2, 2.3);
        crack(ctx, s.target.x, GROUND - 2, 78, 6, '#ffe7a7', a * 0.8, 41);
        glow(ctx, s.target.x, GROUND - 10, 55, '#ffc46a', a * 0.18);
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      if (t > 0.5) {
        const p = easeInCubic(step(t, 0.52, 0.9));
        const y = t < 0.9 ? lerp(-96, GROUND - 150, p) : GROUND - 150;
        const alpha = t < 0.9 ? 1 : 1 - step(t, 1.25, 2.3);
        if (alpha > 0) {
          // A broad shaft of descending light, then the blade inside it.
          lineGlow(ctx, s.target.x, 0, s.target.x, Math.max(12, y - 50), 8, '#ffe9ad', alpha * 0.2);
          lineGlow(ctx, s.target.x, 0, s.target.x, Math.max(12, y - 50), 2, '#fff6d4', alpha * 0.6);
          glow(ctx, s.target.x, y - 54, 58 + Math.sin(s.age * 8) * 5, '#fff2b6', alpha * 0.26);
          drawHolySword(ctx, s.target.x, y, 1.04 + (1 - p) * 0.12, alpha, -0.07, '#fffbe6', true);
          if (t < 0.9) {
            for (let i = 0; i < 8; i++) {
              const px = s.target.x - 38 + i * 11;
              const q = (s.age * 130 + i * 31) % 90;
              ctx.fillStyle = rgba(i % 2 ? '#fff7d5' : '#ffe3a0', 0.3 * alpha);
              ctx.fillRect(px, y - 140 - q, i % 3 === 0 ? 2 : 1.5, i % 3 === 0 ? 12 : 6);
            }
          }
          // Golden feathers drift down around the descent.
          for (let i = 0; i < 6; i++) {
            const px = s.target.x - 55 + i * 22 + Math.sin(s.age * 2 + i) * 6;
            const py = 20 + ((s.age * 28 + i * 19) % Math.max(30, y - 50));
            ctx.save();
            ctx.globalAlpha = alpha * 0.55;
            ctx.strokeStyle = i % 2 ? '#fff0b6' : '#ffe09a';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px - 3, py);
            ctx.quadraticCurveTo(px + 3, py - 2, px + 5, py + 4);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      if (t > 0.9) {
        const a = 1 - step(t, 1.15, 2.1);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.3;
        const pillar = ctx.createLinearGradient(s.target.x, 0, s.target.x, GROUND);
        pillar.addColorStop(0, 'rgba(255,248,214,0)');
        pillar.addColorStop(0.24, 'rgba(255,244,198,0.48)');
        pillar.addColorStop(0.65, 'rgba(255,236,176,0.28)');
        pillar.addColorStop(1, 'rgba(255,225,150,0)');
        ctx.fillStyle = pillar;
        ctx.fillRect(s.target.x - 38, 0, 76, GROUND);
        ctx.globalAlpha = a * 0.55;
        ctx.fillStyle = 'rgba(255,252,235,0.72)';
        ctx.fillRect(s.target.x - 7, 0, 14, GROUND - 10);
        ctx.globalAlpha = a * 0.2;
        ctx.fillStyle = 'rgba(255,244,198,0.5)';
        ctx.fillRect(s.target.x - 24, 0, 48, GROUND - 20);
        // Side rays frame the pillar instead of making a flat white bar.
        for (let i = 0; i < 9; i++) {
          const off = -62 + i * 15.5;
          ctx.strokeStyle = rgba(i % 2 ? '#fff4c8' : '#ffe3a0', a * (0.16 + (i % 3) * 0.04));
          ctx.lineWidth = i % 3 === 0 ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(s.target.x + off * 0.35, 0);
          ctx.lineTo(s.target.x + off, GROUND);
          ctx.stroke();
        }
        ctx.globalAlpha = a * 0.4;
        for (let i = 0; i < 4; i++) {
          ctx.strokeStyle = '#ffe9b0';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(s.target.x, GROUND, 55 + i * 28, 14 + i * 7, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (t > 0.55 && t < 1.4) {
        const a = 1 - step(t, 1.0, 1.5);
        for (let i = 0; i < 5; i++) {
          const bx = 60 + i * 92;
          const by = GROUND - 120 - (i % 2) * 28;
          glow(ctx, bx, by, 26, '#ffeab4', a * 0.06);
        }
      }
    },
  });

  /* 07 — KOSMISCHER RISS ------------------------------------------- */
  list.push({
    id: 'kosmischer-riss',
    label: 'KOSMISCHER RISS',
    kindLabel: 'MAGIER · ULTIMATE',
    theme: 'void',
    seed: 7707,
    duration: 3.4,
    actor: { x: 132, h: 104, sourceH: 250, frames: mage.cast, face: 1 },
    target: { x: 360, h: 134, img: A.golem },
    setup(s) {
      s._stars = starfield(7707, 70);
      s._rift = 0;
      s._emit = 0;
      s.at(0.12, (q) => {
        burst(q, q.actor.x + 24, GROUND - 74, 14, {
          type: 'star',
          angle: -Math.PI / 2,
          spread: 2.4,
          speed: 55,
          color: '#c9afff',
          accent: '#ffffff',
          life: 1.1,
          gravity: -10,
        });
      });
      s.at(0.55, (q) => {
        q._rift = 1;
        q.freeze = Math.max(q.freeze, 0.04);
        q.shakeAmp = 2.4;
        q.shakeTime = 0.5;
        q.flash = Math.max(q.flash, 0.22);
        q.flashColor = '#b891ff';
        smoke(q, q.target.x, GROUND - 54, 12, { color: '#24123c', speed: 45, life: 1.4 });
        stars(q, q.target.x, GROUND - 70, 18, { color: '#cbb5ff', speed: 85, life: 0.8 });
      });
      s.at(0.95, (q) => {
        q.freeze = Math.max(q.freeze, 0.08);
        q.shakeAmp = 5;
        q.shakeTime = 0.4;
        q.flash = Math.max(q.flash, 0.38);
        q.flashColor = '#d3baff';
        burst(q, q.target.x, GROUND - 64, 28, {
          angle: 0,
          spread: TAU,
          speed: 55,
          color: '#b38dff',
          accent: '#f4ebff',
          life: 0.6,
          speedMin: 8,
          gravity: -120,
          size: 1.8,
        });
      });
      s.at(1.08, (q) => {
        q.hitTarget({ knock: 24, freeze: 0.12, shake: 5.6, flash: 0.34, color: '#d9c2ff', flashTime: 0.5, targetFlash: 0.45 });
        burst(q, q.target.x, GROUND - 62, 46, {
          angle: 0,
          spread: TAU,
          speed: 260,
          color: '#c09aff',
          accent: '#ffffff',
          life: 1.1,
          size: 2.3,
          gravity: 60,
        });
        stars(q, q.target.x, GROUND - 62, 32, { color: '#e4d6ff', speed: 180, life: 1.2, size: 3.3 });
        shards(q, q.target.x, GROUND - 30, 10, { color: '#2c1b40', accent: '#d8beff', speed: 150 });
        ringWave(q, q.target.x, GROUND - 30, '#b98cff', { grow: 180, life: 0.85, size: 18, width: 3 });
        ringWave(q, q.target.x, GROUND, '#e6d8ff', { grow: 120, life: 0.6, size: 12 });
      });
      s.at(1.35, (q) => {
        q.target.dead = true;
        q.target.deathAt = 0;
        smoke(q, q.target.x, GROUND - 48, 14, { color: '#21122d', speed: 30, life: 2.0 });
        stars(q, q.target.x, GROUND - 20, 14, { color: '#bca0ff', speed: 40, life: 1.7, gravity: -15 });
      });
    },
    update(s, dt) {
      if (s.t > 0.15 && s.t < 1.0) {
        s._emit += dt;
        while (s._emit > 0.1) {
          s._emit -= 0.1;
          const a = s.rng() * TAU;
          const r = 32 + s.rng() * 40;
          s.spawn({
            type: 'star',
            x: s.actor.x + 12 + Math.cos(a) * r,
            y: GROUND - 65 + Math.sin(a) * r * 0.55,
            vx: Math.cos(a + Math.PI / 2) * 32,
            vy: Math.sin(a + Math.PI / 2) * 32 - 16,
            life: 0.8 + s.rng() * 0.5,
            size: 2 + s.rng(),
            color: '#bca4ff',
            accent: '#ffffff',
            g: -5,
            drag: 0.98,
          });
        }
      }
      if (s.t > 1.2 && s.t < 2.7) {
        s._emit += dt;
        while (s._emit > 0.07) {
          s._emit -= 0.07;
          stars(s, s.rng() * W, -10, 1, {
            angle: Math.PI / 2,
            spread: 0.3,
            speed: 55 + s.rng() * 60,
            life: 1.8,
            size: 1.6,
            gravity: 20,
            color: '#bda6ff',
            back: s.rng() < 0.4,
          });
        }
      }
    },
    actorPose(s) {
      const t = s.t;
      const float = pulse(t, 0.05, 0.35, 0.9, 1.5);
      const dy = -8 * float + Math.sin(s.age * 2.4) * 1.5;
      return {
        dy,
        rot: -0.02 * float,
        frame: frameAt(t, [[0, 0], [0.18, 1], [0.36, 2], [0.55, 3], [0.9, 4], [1.2, 2], [1.7, 1], [2.2, 0]]),
      };
    },
    targetPose(s) {
      const lift = easeOutCubic(step(s.t, 0.55, 0.9)) * (1 - step(s.t, 1.1, 1.45));
      return {
        dy: -13 * lift + Math.sin(s.age * 4) * 1.2 * lift,
        rot: -0.035 * lift,
        flash: 0.18 * pulse(s.t, 0.92, 1.0, 1.18, 1.4),
        flashColor: '#d9c2ff',
      };
    },
    drawBack(ctx, s) {
      const voidA = pulse(s.t, 0.02, 0.2, 1.8, 2.8);
      if (voidA > 0.01) {
        ctx.save();
        ctx.globalAlpha = voidA;
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, 'rgba(7,3,17,0.88)');
        g.addColorStop(0.65, 'rgba(12,5,28,0.68)');
        g.addColorStop(1, 'rgba(3,2,9,0.86)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        for (const st of s._stars || []) {
          const a = st.a * (0.55 + 0.45 * Math.sin(s.age * 1.4 + st.phase));
          ctx.fillStyle = rgba('#e4d6ff', a * voidA);
          ctx.fillRect(Math.round(st.x), Math.round(st.y), st.r, st.r);
        }
        glow(ctx, 280, 70, 95, '#8455d8', 0.08 * voidA);
        glow(ctx, 130, 150, 80, '#4f3b9d', 0.07 * voidA);
        ctx.restore();
        pixelRuneCircle(ctx, s.actor.x + 12, GROUND, 76, '#b491ff', voidA * 0.2, s.age, 20);
        pixelRuneCircle(ctx, s.target.x, GROUND, 58, '#b491ff', voidA * 0.14, -s.age * 0.6, 14);
      }
      if (s.t > 1.08) {
        const a = 1 - step(s.t, 1.35, 2.2);
        crack(ctx, s.target.x, GROUND - 2, 62, 6, '#b795ff', a * 0.65, 51);
      }
      if (s._rift) {
        const open = pulse(s.t, 0.55, 0.72, 1.0, 1.35);
        const close = 1 - step(s.t, 1.35, 2.4);
        drawRift(ctx, s.target.x, GROUND - 78, open, close, 93);
        glow(ctx, s.target.x, GROUND - 78, 56 * open, '#a277ff', close * 0.22);
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      if (t > 0.55 && t < 1.4) {
        const a = 1 - step(t, 1.2, 1.45);
        const sx = s.actor.x + 28;
        const sy = GROUND - 64;
        lineGlow(ctx, sx, sy, s.target.x, GROUND - 76, 2, '#c6a8ff', a * 0.45);
        for (let i = 0; i < 3; i++) {
          const q = (s.age * 1.2 + i / 3) % 1;
          const px = lerp(sx, s.target.x, q);
          const py = lerp(sy, GROUND - 76, q) + Math.sin(q * 8 + s.age * 5) * 5;
          glow(ctx, px, py, 6, '#e3d0ff', a * 0.2);
        }
      }
      if (t > 1.08 && t < 2.2) {
        const a = 1 - step(t, 1.3, 2.2);
        // Three hard gravity rings snap outward, then dissolve.
        for (let i = 0; i < 3; i++) {
          const p = clamp((t - 1.08) / 0.45 - i * 0.09, 0, 1);
          if (p > 0) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = (1 - p) * 0.6;
            ctx.strokeStyle = i === 0 ? '#f1e7ff' : '#b98cff';
            ctx.lineWidth = i === 0 ? 2 : 1;
            ctx.beginPath();
            ctx.ellipse(s.target.x, GROUND - 62, 20 + p * (80 + i * 35), (20 + p * (80 + i * 35)) * 0.42, 0, 0, TAU);
            ctx.stroke();
            ctx.restore();
          }
        }
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a;
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * TAU + s.age * 0.15;
          const r0 = 14 + (i % 3) * 4;
          const r1 = 68 + a * 55;
          ctx.strokeStyle = rgba(i % 2 ? '#d8c1ff' : '#9a6dff', 0.35);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(s.target.x + Math.cos(ang) * r0, GROUND - 62 + Math.sin(ang) * r0);
          ctx.lineTo(s.target.x + Math.cos(ang) * r1, GROUND - 62 + Math.sin(ang) * r1);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (t > 1.0) {
        const a = 1 - step(t, 1.1, 1.8);
        glow(ctx, s.target.x, GROUND - 62, 50, '#c8a6ff', a * 0.2);
      }
      if (t > 0.15 && t < 1.0) {
        const q = pulse(t, 0.15, 0.3, 0.8, 1.0);
        for (let i = 0; i < 5; i++) {
          const ang = s.age * 1.3 + (i / 5) * TAU;
          const px = s.actor.x + 14 + Math.cos(ang) * 34;
          const py = GROUND - 64 + Math.sin(ang) * 20;
          ctx.fillStyle = rgba('#d7c4ff', q * 0.55);
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
    },
    drawOverlay(ctx, s) {
      const a = pulse(s.t, 1.08, 1.16, 1.38, 1.78);
      if (a <= 0.001) return;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      const hole = ctx.createRadialGradient(s.target.x, GROUND - 64, 3, s.target.x, GROUND - 64, 43);
      hole.addColorStop(0, `rgba(0,0,4,${0.99 * a})`);
      hole.addColorStop(0.7, `rgba(2,0,8,${0.94 * a})`);
      hole.addColorStop(1, 'rgba(2,0,8,0)');
      ctx.fillStyle = hole;
      ctx.fillRect(s.target.x - 48, GROUND - 120, 96, 96);
      // Keep a stretched silhouette of the golem inside the event horizon.
      const spr = pixelSprite(A.golem, s.target.h);
      if (spr) {
        drawSprite(ctx, spr, s.target.x, GROUND - 5, {
          alpha: 0.72 * a,
          sx: 0.9,
          sy: 1.08,
          ghostColor: '#2a1744',
        });
        ctx.fillStyle = rgba('#bda2ff', a * 0.8);
        ctx.fillRect(s.target.x - 12, GROUND - 88, 2, 2);
        ctx.fillRect(s.target.x + 10, GROUND - 88, 2, 2);
      }
      ctx.globalCompositeOperation = 'lighter';
      // Accretion arcs sit on the outer edge, not inside the black core.
      ctx.strokeStyle = rgba('#f0e4ff', a * 0.9);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(s.target.x, GROUND - 64, 43 + Math.sin(s.age * 22) * 1.5, 56, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba('#9b6cff', a * 0.62);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(s.target.x, GROUND - 64, 49, 63, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba('#d9bcff', a * 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(s.target.x, GROUND - 63, 57, 24, 0.35, 0, TAU);
      ctx.stroke();
      // Infalling star streaks.
      for (let i = 0; i < 18; i++) {
        const ang = s.age * 1.9 + (i / 18) * TAU;
        const rr = 54 - (i % 4) * 7;
        const px = s.target.x + Math.cos(ang) * rr;
        const py = GROUND - 64 + Math.sin(ang) * rr * 0.72;
        ctx.fillStyle = rgba(i % 3 ? '#d8c4ff' : '#fff4e2', a * 0.65);
        ctx.fillRect(px, py, i % 4 === 0 ? 3 : 1, 1);
      }
      ctx.restore();
    },
  });

  /* 08 — SCHATTENPARADE -------------------------------------------- */
  list.push({
    id: 'schattenparade',
    label: 'SCHATTENPARADE',
    kindLabel: 'ASSASSINE · ULTIMATE',
    theme: 'crimson',
    seed: 8808,
    duration: 3.0,
    actor: { x: 134, h: 100, sourceH: 250, frames: assassin.frames, face: 1 },
    target: { x: 356, h: 118, img: A.knight },
    setup(s) {
      s._cuts = [];
      s._after = [];
      const cut = (time, angle, final = false) => {
        s.at(time, (q) => {
          q.hitTarget({
            knock: final ? 22 : 6,
            targetFlash: final ? 0.42 : 0.24,
            freeze: final ? 0.12 : 0.045,
            shake: final ? 4.6 : 2.6,
            flash: final ? 0.24 : 0.075,
            color: final ? '#ff6d8e' : '#ff9eb2',
            flashTime: final ? 0.55 : 0.25,
          });
          q._cuts.push({ age: 0, angle, final });
          q._after.push({ x: q.target.x + Math.sin(angle) * 28, age: 0 });
          burst(q, q.target.x, GROUND - 58, final ? 30 : 12, {
            angle: angle + Math.PI / 2,
            spread: 1.2,
            speed: final ? 210 : 140,
            color: '#ff5d7e',
            accent: '#ffe0e4',
            life: 0.65,
            size: 1.9,
          });
          if (final) {
            shards(q, q.target.x, GROUND - 26, 9, { color: '#4a172a', accent: '#ff9eb2', speed: 130 });
            ringWave(q, q.target.x, GROUND, '#ff6d8e', { grow: 105, life: 0.65, size: 18 });
          }
        });
      };
      cut(0.38, -0.8);
      cut(0.5, 0.72);
      cut(0.62, -0.3);
      cut(0.74, 0.35);
      cut(0.92, -1.05, true);
      s.at(1.06, (q) => {
        q.target.dead = true;
        q.target.deathAt = 0;
        q.flash = Math.max(q.flash, 0.16);
        q.flashColor = '#ffb3c2';
        q._cuts.push({ age: 0, angle: 0.95, final: true });
        q._cuts.push({ age: 0, angle: -0.82, final: true });
        smoke(q, q.actor.x + 18, GROUND - 20, 10, { color: '#230d22', speed: 35 });
        smoke(q, q.target.x, GROUND - 30, 10, { color: '#240b1b', speed: 28 });
      });
      s.at(1.4, (q) => {
        smoke(q, q.target.x, GROUND - 3, 10, { color: '#1b0918', speed: 24, life: 1.8 });
        for (let i = 0; i < 10; i++) {
          leaves(q, q.target.x + (i - 5) * 13, GROUND - 12, 1, {
            color: '#6f1839',
            accent: '#ff8ba0',
            speed: 35,
            life: 2.0,
            size: 2.8,
          });
        }
      });
    },
    actorPose(s) {
      const t = s.t;
      const dashing = t > 0.3 && t < 1.1;
      const dash = dashing ? 0.5 + 0.5 * Math.sin(((t - 0.3) / 0.8) * Math.PI) : 0;
      let alpha = dashing ? 0.5 : 1;
      if (t < 0.3) alpha *= t < 0.2 ? 1 : 1 - step(t, 0.2, 0.3);
      if (t >= 1.1 && t < 1.3) alpha = step(t, 1.1, 1.24);
      return {
        alpha,
        dx: dashing ? 118 * dash : 0,
        frame: frameAt(t, [[0, 0], [0.2, 1], [0.3, 2], [0.9, 2], [1.1, 0]]),
        ghosts: dashing ? [{ dx: -16, alpha: 0.12, color: '#ff6b85' }] : undefined,
      };
    },
    update(s, dt) {
      for (const g of s._after || []) g.age += dt;
      for (const cut of s._cuts || []) cut.age += dt;
    },
    drawBack(ctx, s) {
      const dark = pulse(s.t, 0.02, 0.2, 1.3, 2.1);
      if (dark > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(8,2,12,${0.58 * dark})`;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
        drawMoon(ctx, 356, 82, 44, '#ff5f7e', 0.28 * dark);
        glow(ctx, 356, 82, 95, '#b51f3e', 0.08 * dark);
      }
      // Dash afterimages: the assassin crosses the stage while the actor is hidden.
      if (s.t > 0.3 && s.t < 1.1) {
        const f = s.def.actor.frames[2];
        const spr = f && pixelSprite(f, s.actor.h * (f.naturalHeight / s.actor.sourceH));
        if (spr) {
          // Diagonal dash streaks carry the movement without a body-shaped blob.
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 3; i++) {
            ctx.globalAlpha = 0.16 - i * 0.03;
            ctx.strokeStyle = i === 1 ? '#ffd0d8' : '#ff6b85';
            ctx.lineWidth = i === 1 ? 1.5 : 1;
            ctx.beginPath();
            ctx.moveTo(s.actor.x + 42, GROUND - 72 + i * 13);
            ctx.lineTo(s.target.x - 64, GROUND - 56 + i * 8);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      // Thin shadow streaks mark the path; they never become a solid silhouette.
      if (s.t > 0.25 && s.t < 1.15) {
        const a = pulse(s.t, 0.25, 0.35, 0.95, 1.15);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.18;
        ctx.strokeStyle = '#ff5f7e';
        ctx.lineWidth = 1;
        for (let i = 0; i < 5; i++) {
          const yy = GROUND - 104 + i * 19;
          ctx.beginPath();
          ctx.moveTo(156 + i * 12, yy);
          ctx.quadraticCurveTo(230, yy - 9, 306, yy + 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      for (const g of s._after || []) {
        if (g.age < 0.2) {
          glow(ctx, g.x, GROUND - 58, 18, '#ff6b85', (1 - g.age / 0.2) * 0.2);
        }
      }
    },
    drawFront(ctx, s) {
      for (const cut of s._cuts || []) {
        const a = clamp(1 - cut.age / (cut.final ? 0.9 : 0.55), 0, 1);
        if (a <= 0) continue;
        const cx = s.target.x;
        const cy = GROUND - 58;
        const len = cut.final ? 78 : 52;
        const dx = Math.cos(cut.angle) * len;
        const dy = Math.sin(cut.angle) * len * 0.62;
        drawBladeLine(ctx, cx - dx, cy - dy, cx + dx, cy + dy, a * 0.7, '#ff5578', cut.final ? 2.2 : 1.4);
        drawCrescent(ctx, cx, cy, len * 0.72, len * 0.3, -0.7, 0.7, 10, '#ff4f75', a * 0.32, '#ffe4e9', 1, cut.angle);
        // A thin white edge stays legible over the red bloom.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a * 0.65;
        ctx.strokeStyle = '#fff4f2';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - dx * 0.9, cy - dy * 0.9);
        ctx.lineTo(cx + dx * 0.9, cy + dy * 0.9);
        ctx.stroke();
        ctx.restore();
      }
      if (s.t > 0.9) {
        const a = 1 - step(s.t, 1.05, 1.8);
        glow(ctx, s.target.x, GROUND - 58, 30, '#ff6686', a * 0.25);
      }
      if (s.t > 1.3) {
        const a = 1 - step(s.t, 1.5, 2.7);
        for (let i = 0; i < 4; i++) {
          const px = s.target.x + Math.sin(s.age * 1.4 + i * 2) * 28;
          const py = GROUND - 20 - ((s.age * 18 + i * 17) % 60);
          ctx.fillStyle = rgba('#ff8ba2', a * 0.4);
          ctx.fillRect(px, py, 1.5, 1.5);
        }
      }
    },
  });

  /* 09 — STERNENPFEIL ----------------------------------------------- */
  list.push({
    id: 'sternenpfeil',
    label: 'STERNENPFEIL',
    kindLabel: 'BOGENSCHÜTZE · ULTIMATE',
    theme: 'void',
    seed: 9909,
    duration: 3.25,
    actor: { x: 130, h: 104, sourceH: 250, frames: ranger.frames, face: 1 },
    target: { x: 360, h: 146, img: A.dragon },
    setup(s) {
      s._stars = starfield(9909, 86);
      s._release = 0;
      s._constellation = 0;
      s.at(0.15, (q) => {
        stars(q, q.actor.x + 34, GROUND - 64, 16, { color: '#c7d5ff', speed: 45, life: 1.3, gravity: -10 });
      });
      s.at(0.52, (q) => {
        q._constellation = 1;
        q.freeze = Math.max(q.freeze, 0.04);
        q.flash = Math.max(q.flash, 0.16);
        q.flashColor = '#c9d8ff';
        ringWave(q, q.actor.x + 18, GROUND, '#aac4ff', { grow: 70, life: 0.6, size: 16, alpha: 0.4 });
        stars(q, q.actor.x + 36, GROUND - 64, 20, { color: '#e4edff', speed: 85, life: 0.8 });
      });
      s.at(0.7, (q) => {
        q._release = 1;
        q.freeze = Math.max(q.freeze, 0.03);
        q.shakeAmp = 1.8;
        q.shakeTime = 0.45;
        stars(q, q.actor.x + 40, GROUND - 62, 12, { angle: 0, spread: 0.8, speed: 160, color: '#e4f0ff', life: 0.5 });
      });
      s.at(1.0, (q) => {
        q.hitTarget({ knock: 24, freeze: 0.12, shake: 5.2, flash: 0.18, color: '#dbe9ff', flashTime: 0.4, targetFlash: 0.42 });
        burst(q, q.target.x, GROUND - 66, 46, {
          angle: 0,
          spread: TAU,
          speed: 240,
          color: '#bed7ff',
          accent: '#ffffff',
          life: 1.1,
          size: 2.4,
          gravity: 40,
        });
        stars(q, q.target.x, GROUND - 66, 34, { color: '#d8e8ff', speed: 190, life: 1.3, size: 3.2 });
        shards(q, q.target.x, GROUND - 44, 12, { color: '#1d2948', accent: '#d8e8ff', speed: 150, size: 3.4 });
        feathers(q, q.target.x, GROUND - 56, 18, { color: '#d8e9ff', speed: 75, life: 1.7, gravity: 20 });
        ringWave(q, q.target.x, GROUND, '#c7ddff', { grow: 155, life: 0.9, size: 18, width: 3 });
        ringWave(q, q.target.x, GROUND, '#ffffff', { grow: 90, life: 0.55, size: 10, alpha: 0.5 });
      });
      s.at(1.25, (q) => {
        q.target.dead = true;
        q.target.deathAt = 0;
        smoke(q, q.target.x, GROUND - 40, 12, { color: '#1c1a30', speed: 32, life: 1.8 });
      });
    },
    update(s, dt) {
      if (s.t > 1.15 && s.t < 2.9) {
        s._emit = (s._emit || 0) + dt;
        while (s._emit > 0.06) {
          s._emit -= 0.06;
          stars(s, s.rng() * W, -8, 1, {
            angle: Math.PI / 2,
            spread: 0.2,
            speed: 50 + s.rng() * 55,
            life: 2.0,
            size: 1.5,
            gravity: 22,
            color: '#c4d6ff',
            back: s.rng() < 0.45,
          });
        }
      }
    },
    actorPose(s) {
      const t = s.t;
      const draw = easeOutCubic(step(t, 0.1, 0.5));
      let dx = 0;
      if (t > 0.7) dx = 10 * (1 - step(t, 0.8, 1.35));
      return {
        dx,
        dy: -2 * draw,
        rot: t > 0.7 ? 0.02 : 0,
        frame: frameAt(t, [[0, 0], [0.2, 1], [0.35, 2], [0.52, 3], [0.7, 4], [0.95, 5], [1.35, 0]]),
      };
    },
    drawBack(ctx, s) {
      const night = pulse(s.t, 0.02, 0.25, 1.7, 2.8);
      if (night > 0.01) {
        ctx.save();
        ctx.globalAlpha = night;
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, 'rgba(5,10,28,0.9)');
        g.addColorStop(0.6, 'rgba(9,13,35,0.65)');
        g.addColorStop(1, 'rgba(3,5,14,0.86)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        for (const st of s._stars || []) {
          const a = st.a * (0.55 + 0.45 * Math.sin(s.age * 1.2 + st.phase));
          ctx.fillStyle = rgba('#d9e7ff', a * night);
          ctx.fillRect(Math.round(st.x), Math.round(st.y), st.r, st.r);
        }
        glow(ctx, 340, 60, 95, '#6889de', 0.08 * night);
        ctx.restore();
        pixelRuneCircle(ctx, s.actor.x, GROUND, 60, '#bcd0ff', night * 0.22, s.age, 16);
        pixelRuneCircle(ctx, s.target.x, GROUND, 48, '#bcd0ff', night * 0.16, -s.age * 0.8, 12);
      }
      if (s.t > 1.0) {
        const a = 1 - step(s.t, 1.2, 2.3);
        crack(ctx, s.target.x, GROUND - 2, 58, 6, '#c9ddff', a * 0.6, 61);
      }
      if (s._constellation) {
        const nodes = [
          [80, 42], [118, 28], [160, 46], [198, 24], [240, 44], [290, 20], [338, 38], [390, 22], [420, 44],
        ];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.55 * night;
        ctx.strokeStyle = '#bad2ff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        nodes.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        for (const [x, y] of nodes) {
          glow(ctx, x, y, 5, '#eaf2ff', 0.25);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
        ctx.restore();
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      if (t > 0.1 && t < 0.7) {
        const q = easeOutCubic(step(t, 0.12, 0.5));
        const sx = s.actor.x + 32;
        const sy = GROUND - 64;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba('#c9dcff', 0.6 * q);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx - 10, sy - 26);
        ctx.quadraticCurveTo(sx - 34, sy, sx - 10, sy + 26);
        ctx.stroke();
        ctx.restore();
        // The bow is a constellation of six small stars around the ranger.
        const bowNodes = [];
        for (let i = 0; i < 7; i++) {
          const a = -1.35 + (i / 6) * 2.7;
          bowNodes.push([sx - 8 + Math.cos(a) * 30, sy + Math.sin(a) * 31]);
        }
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = q;
        ctx.strokeStyle = rgba('#cfe2ff', 0.65);
        ctx.lineWidth = 1;
        ctx.beginPath();
        bowNodes.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        for (const [x, y] of bowNodes) {
          glow(ctx, x, y, 4, '#eaf4ff', 0.25);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x - 1, y - 1, 2, 2);
        }
        ctx.restore();
        drawArrow(ctx, sx - 2, sy, -0.03, 0.58 + q * 0.28, '#d8e9ff', q, 0);
        glow(ctx, sx, sy, 20 + q * 12, '#eaf4ff', q * 0.25);
        for (let i = 0; i < 4; i++) {
          const a = s.age * 2 + (i / 4) * TAU;
          glow(ctx, sx + Math.cos(a) * 28, sy + Math.sin(a) * 16, 7, '#c6d9ff', q * 0.18);
        }
      }
      if (t > 0.7 && t < 1.02) {
        const p = step(t, 0.7, 1.0);
        const sx = s.actor.x + 44;
        const sy = GROUND - 64;
        const tx = s.target.x - 18;
        const x = lerp(sx, tx, easeInCubic(p));
        drawArrow(ctx, x, sy, 0, 2.0, '#d9e9ff', 1, 120);
        // Fading constellation echoes make the arrow read as a line of light.
        for (let i = 1; i < 6; i++) {
          drawArrow(ctx, x - i * 17, sy + Math.sin(i * 1.9) * 5, 0, 0.42, '#a8c6ff', 0.13 * (1 - p), 20);
        }
        glow(ctx, x + 20, sy, 32, '#f3f8ff', 0.3);
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * TAU + s.age * 1.7;
          ctx.fillStyle = rgba('#ffffff', 0.7);
          ctx.fillRect(x + 20 + Math.cos(ang) * 18, sy + Math.sin(ang) * 10, 1.5, 1.5);
        }
      }
      if (t > 0.96 && t < 2.1) {
        const a = 1 - step(t, 1.1, 2.0);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a;
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * TAU + s.age * 0.1;
          const r = 22 + a * 55 + (i % 3) * 7;
          lineGlow(ctx, s.target.x, GROUND - 62, s.target.x + Math.cos(ang) * r, GROUND - 62 + Math.sin(ang) * r, 1.5, i % 2 ? '#d9e8ff' : '#8eb6ff', a * 0.4);
        }
        // A hard eight-point star at the wound, then a thin constellation halo.
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = a;
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * TAU + s.age * 0.25;
          const r = i % 2 ? 16 : 44;
          ctx.strokeStyle = i % 2 ? '#ffffff' : '#cfe4ff';
          ctx.lineWidth = i % 3 === 0 ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(s.target.x, GROUND - 62);
          ctx.lineTo(s.target.x + Math.cos(ang) * r, GROUND - 62 + Math.sin(ang) * r);
          ctx.stroke();
        }
        ctx.restore();
        glow(ctx, s.target.x, GROUND - 62, 42, '#e7f1ff', a * 0.24);
        ctx.restore();
      }
    },
  });

  /* 10 — EWIGES PARADIES ------------------------------------------- */
  list.push({
    id: 'ewiges-paradies',
    label: 'EWIGES PARADIES',
    kindLabel: 'HEILERIN · ULTIMATE',
    theme: 'grove',
    seed: 10110,
    duration: 3.4,
    actor: { x: 136, h: 102, sourceH: 250, frames: healer.cast, face: 1 },
    target: { x: 356, h: 104, img: A.skeleton },
    setup(s) {
      s._tree = 0;
      s._flowers = [];
      s._emit = 0;
      const rng = mulberry32(10110);
      for (let i = 0; i < 40; i++) {
        s._flowers.push({
          x: 24 + rng() * 432,
          y: GROUND + rng() * 26,
          size: 3 + rng() * 4,
          color: rng() < 0.55 ? '#fff0a8' : '#c9ffd2',
          at: 0.35 + rng() * 1.15,
        });
      }
      s.at(0.12, (q) => {
        feathers(q, q.actor.x + 22, GROUND - 82, 10, { color: '#fff0b6', speed: 28, life: 2.0, gravity: -8 });
      });
      s.at(0.55, (q) => {
        q._tree = 1;
        q.freeze = Math.max(q.freeze, 0.05);
        q.shakeAmp = 1.2;
        q.shakeTime = 0.7;
        q.flash = Math.max(q.flash, 0.18);
        q.flashColor = '#d8ffc8';
        leaves(q, 240, GROUND - 8, 26, { color: '#a4ed9b', speed: 95, life: 1.7, size: 3.2 });
        ringWave(q, 240, GROUND, '#c6ffb1', { grow: 135, life: 0.9, size: 18, width: 3, alpha: 0.55 });
        ringWave(q, 240, GROUND, '#fff3b6', { grow: 90, life: 0.65, size: 12, alpha: 0.45 });
      });
      s.at(0.86, (q) => {
        q.target.cleansed = 1;
        souls(q, q.target.x, GROUND - 48, 22, { color: '#c6ff9c', speed: 50, life: 1.8 });
        stars(q, q.target.x, GROUND - 54, 18, { color: '#fff3b0', speed: 60, life: 1.4, gravity: -20 });
        feathers(q, q.target.x, GROUND - 50, 14, { color: '#fff4c4', speed: 40, life: 2.0, gravity: 12 });
      });
      s.at(1.15, (q) => {
        burst(q, 240, GROUND - 42, 30, {
          type: 'star',
          angle: 0,
          spread: TAU,
          speed: 70,
          color: '#e9ffc6',
          accent: '#ffffff',
          life: 1.5,
          gravity: -10,
          size: 2.2,
        });
      });
    },
    update(s, dt) {
      if (s.t > 0.7 && s.t < 2.8) {
        s._emit += dt;
        while (s._emit > 0.09) {
          s._emit -= 0.09;
          const a = s.rng() * TAU;
          s.spawn({
            type: s.rng() < 0.6 ? 'leaf' : 'feather',
            x: 240 + Math.cos(a) * (30 + s.rng() * 55),
            y: GROUND - 20 + Math.sin(a) * 10,
            vx: (s.rng() - 0.5) * 22,
            vy: -18 - s.rng() * 25,
            g: -12,
            drag: 0.98,
            life: 1.4 + s.rng(),
            size: 2 + s.rng() * 2,
            color: s.rng() < 0.5 ? '#c7f7a7' : '#fff0b3',
            accent: '#ffffff',
            back: s.rng() < 0.35,
          });
        }
      }
    },
    actorPose(s) {
      const t = s.t;
      const float = pulse(t, 0.08, 0.4, 1.0, 1.7);
      return {
        dy: -6 * float + Math.sin(s.age * 2) * 1.2,
        rot: -0.015 * float,
        frame: frameAt(t, [[0, 0], [0.2, 1], [0.4, 2], [0.6, 3], [0.9, 4], [1.3, 3], [1.8, 2], [2.4, 0]]),
      };
    },
    drawBack(ctx, s) {
      const domain = pulse(s.t, 0.05, 0.3, 1.8, 2.9);
      if (domain > 0) {
        ctx.save();
        ctx.globalAlpha = domain * 0.18;
        const g = ctx.createRadialGradient(250, GROUND - 40, 10, 250, GROUND - 40, 210);
        g.addColorStop(0, 'rgba(207,255,183,0.45)');
        g.addColorStop(0.65, 'rgba(98,195,129,0.16)');
        g.addColorStop(1, 'rgba(10,35,24,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
        pixelRuneCircle(ctx, 244, GROUND, 106, '#c8ffad', domain * 0.2, s.age * 0.3, 22);
      }
      for (const f of s._flowers || []) {
        if (s.t > f.at) {
          const a = clamp((s.t - f.at) / 0.5, 0, 1);
          drawGrass(ctx, f.x, f.y, '#74c98a', a * 0.3, s.age + f.x);
          drawFlower(ctx, f.x, f.y, f.size, f.color, a * 0.9);
        }
      }
      // A small ring of blossoms around the cleansed target.
      if (s.t > 0.9) {
        const a = clamp((s.t - 0.9) / 0.5, 0, 1);
        for (let i = 0; i < 9; i++) {
          const px = s.target.x - 40 + i * 10;
          drawGrass(ctx, px, GROUND + 2, '#9ade9a', a * 0.35, s.age + i);
          if (i % 2 === 0) drawFlower(ctx, px, GROUND + 2, 4, i % 4 ? '#fff1ae' : '#d6ffca', a * 0.85);
        }
      }
      if (s.t > 0.85) {
        const a = 1 - step(s.t, 1.5, 2.9);
        glow(ctx, s.target.x, GROUND - 50, 42, '#eaffbb', a * 0.18);
      }
    },
    drawFront(ctx, s) {
      const t = s.t;
      if (t > 0.5 && t < 2.6) {
        const a = pulse(t, 0.52, 0.65, 1.8, 2.6) * 0.4;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba('#e8ffc0', a);
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(s.actor.x + 30, GROUND - 58 - i * 4);
          ctx.bezierCurveTo(s.actor.x + 95, GROUND - 108 + i * 15, s.target.x - 85, GROUND - 110 - i * 12, s.target.x - 12, GROUND - 52);
          ctx.stroke();
        }
        ctx.restore();
        for (let i = 0; i < 4; i++) {
          const q = (s.age * 0.7 + i / 4) % 1;
          const px = lerp(s.actor.x + 30, s.target.x - 12, q);
          const py = GROUND - 60 - Math.sin(q * Math.PI) * 34;
          glow(ctx, px, py, 5, '#f1ffc6', a * 0.4);
        }
      }
      const halo = pulse(t, 0.1, 0.35, 1.8, 2.6);
      if (halo > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = halo;
        ctx.strokeStyle = '#fff2b4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(s.actor.x + 16, GROUND - 110 + Math.sin(s.age * 2) * 2, 22, 6, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
      if (s._tree) {
        const grow = easeOutCubic(step(t, 0.55, 1.35));
        const a = 1 - step(t, 2.1, 3.3);
        if (a > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.22;
          const dome = ctx.createLinearGradient(240, 0, 240, GROUND);
          dome.addColorStop(0, 'rgba(216,255,198,0.05)');
          dome.addColorStop(0.55, 'rgba(190,255,172,0.12)');
          dome.addColorStop(1, 'rgba(190,255,172,0)');
          ctx.fillStyle = dome;
          ctx.beginPath();
          ctx.ellipse(240, GROUND - 10, 165 * grow, 116 * grow, 0, Math.PI, TAU);
          ctx.fill();
          ctx.strokeStyle = rgba('#e9ffc4', 0.3);
          ctx.lineWidth = 1;
          for (let i = 0; i < 7; i++) {
            const ang = -Math.PI + (i / 6) * Math.PI;
            ctx.beginPath();
            ctx.moveTo(240 + Math.cos(ang) * 44, GROUND - 14);
            ctx.lineTo(240 + Math.cos(ang) * 160 * grow, GROUND - 14 + Math.sin(ang) * 110 * grow);
            ctx.stroke();
          }
          ctx.restore();
        }
        if (t > 0.85) {
          const b = 1 - step(t, 1.0, 1.6);
          glow(ctx, s.target.x, GROUND - 52, 28, '#fff1b1', b * 0.2);
        }
      }
      if (t > 1.1 && t < 2.8) {
        const a = 1 - step(t, 1.9, 2.8);
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * TAU + s.age * 0.2;
          const px = 246 + Math.cos(ang) * (52 + (i % 3) * 22);
          const py = GROUND - 60 + Math.sin(ang) * (26 + (i % 2) * 12);
          ctx.fillStyle = rgba(i % 2 ? '#fff2b3' : '#d5ffc0', a * 0.55);
          ctx.fillRect(px, py, 2, 2);
        }
      }
      // The tree stands in front of the dome, so its leaves keep their colour.
      if (s._tree) {
        drawTree(ctx, s, 244, GROUND - 2, easeOutCubic(step(t, 0.55, 1.35)), 0.98);
      }
    },
    targetPose(s) {
      if (!s.target.cleansed) return {};
      const t = s.t;
      const a = 1 - step(t, 0.86, 2.3) * 0.55;
      const dy = -14 * easeOutCubic(step(t, 0.9, 2.2));
      return { alpha: a, dy, flash: 0.3 * pulse(t, 0.86, 0.95, 1.2, 1.7), flashColor: '#f4ffbf' };
    },
  });

  const notes = {
    lichtklinge: 'Ein einzelner, lesbarer Hieb: aufgeladene Klinge, Peitschenhieb, Kontakt-Freeze, Funken und ein Nachhall aus Staub.',
    schattenfaecher: 'Vier Dash-Klingen aus verschiedenen Winkeln, dazwischen Schattenklone und ein letzter, schwerer Kreuzhieb.',
    lebenspfeil: 'Der Bogen zieht Licht und Blätter zusammen; der Pfeil schlägt als Wurzelblüte ein, nicht als Explosion.',
    totenlegion: 'Beschwörung in drei Stufen: Siegel, greifende Hände, dann zwei Skelette, die aus dem Boden steigen.',
    feueratem: 'Monster-Angriff: der Drache lädt im Rachen, der Atem baut sich als zähe Flammenwand auf und brennt am Ziel nach.',
    himmelsgericht: 'Ultimate mit klarer Falllinie: Lichtschwert, Durchschlag, stehen bleibender Lichtpfahl und ein zusammenbrechender Drache.',
    'kosmischer-riss': 'Ein Riss öffnet sich hinter dem Ziel, saugt Licht und Sterne ein und entlädt sich in einem violetten Kollaps.',
    schattenparade: 'Die Assassine schießt als Schatten durch die Bühne, fünf Schnitte leuchten auf, dann die Rückkehr aus dem Rauch — der Mond bleibt.',
    sternenpfeil: 'Ein Bogen aus Sternbildern, ein Pfeil in Konstellationsgröße und ein Einschlag, der den Nachthimmel aufreißt.',
    'ewiges-paradies': 'Kein Schaden, sondern Verwandlung: Blumen, ein Baum aus Licht, aufsteigende Seelen und ein Ziel, das Frieden findet.',
  };
  for (const def of list) def.note = notes[def.id] || '';
  return list;
}


export { drawMoon, drawTree, drawRift, drawArrow, drawHolySword, starfield, frameAt, step, pulse };
