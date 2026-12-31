/*
 * Runenlegion — Pixel-FX Lab
 *
 * A tiny, dependency-free scene renderer for the ten animation prototypes.
 * It follows the same ideas as the combat renderer (hard pixel edges, baked
 * low-resolution sprites, additive light) but adds real choreography:
 * anticipation, release, contact freeze, follow-through and recovery.
 *
 * This file only draws. It never changes combat values.
 */

export const W = 480;
export const H = 270;
export const FPS = 30;
export const GROUND = 226;
export const TAU = Math.PI * 2;
export const PIXEL = 1;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rgba(hex, alpha = 1) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function lighten(hex, amt) {
  const h = hex.replace('#', '');
  const r = clamp(Math.round(parseInt(h.slice(0, 2), 16) + amt), 0, 255);
  const g = clamp(Math.round(parseInt(h.slice(2, 4), 16) + amt), 0, 255);
  const b = clamp(Math.round(parseInt(h.slice(4, 6), 16) + amt), 0, 255);
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------------------------ */
/* Assets                                                              */
/* ------------------------------------------------------------------ */

const imageCache = new Map();

export function loadImage(src) {
  if (imageCache.has(src)) return imageCache.get(src);
  const img = new Image();
  img.decoding = 'async';
  const loaded = new Promise((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Bild fehlt: ${src}`));
  });
  img.src = src;
  imageCache.set(src, { img, loaded });
  return { img, loaded };
}

export async function preload(sources) {
  const entries = Object.entries(sources).map(async ([key, src]) => {
    const { img, loaded } = loadImage(src);
    await loaded;
    return [key, img];
  });
  return Object.fromEntries(await Promise.all(entries));
}

/* ------------------------------------------------------------------ */
/* Baked low-resolution sprites                                        */
/* ------------------------------------------------------------------ */

const spriteCache = new Map();

function quantizeLow(ctx, w, h) {
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const levels = 6;
  const step = 255 / (levels - 1);
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 105) {
      px[i + 3] = 0;
      continue;
    }
    px[i] = Math.round(Math.round(px[i] / step) * step);
    px[i + 1] = Math.round(Math.round(px[i + 1] / step) * step);
    px[i + 2] = Math.round(Math.round(px[i + 2] / step) * step);
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
}

/**
 * Bakes a high-resolution source into a coarse pixel canvas, exactly like the
 * game renderer: downscale with a little brightness/contrast, quantize the
 * palette, then draw with smooth scaling disabled. One art pixel is PIXEL
 * canvas pixels, so the result reads as pixel art at 1x and stays crisp at 2x.
 */
export function pixelSprite(img, displayHeight) {
  const key = `${img.src}|${Math.round(displayHeight)}|${PIXEL}`;
  const cached = spriteCache.get(key);
  if (cached) return cached;
  if (!img.complete || !img.naturalWidth || displayHeight <= 0) return null;

  const artH = Math.max(8, Math.round(displayHeight / PIXEL));
  const artW = Math.max(8, Math.round((img.naturalWidth / img.naturalHeight) * artH));
  const low = document.createElement('canvas');
  low.width = artW;
  low.height = artH;
  const lc = low.getContext('2d', { willReadFrequently: true });
  if (!lc) return null;
  lc.imageSmoothingEnabled = true;
  lc.imageSmoothingQuality = 'high';
  try {
    lc.filter = 'brightness(1.15) contrast(1.1) saturate(1.12)';
  } catch {
    /* older browser: no filter */
  }
  lc.drawImage(img, 0, 0, artW, artH);
  try {
    lc.filter = 'none';
  } catch {
    /* ignore */
  }
  quantizeLow(lc, artW, artH);

  const out = document.createElement('canvas');
  out.width = artW * PIXEL;
  out.height = artH * PIXEL;
  const oc = out.getContext('2d');
  if (!oc) return null;
  oc.imageSmoothingEnabled = false;
  oc.drawImage(low, 0, 0, out.width, out.height);

  const sprite = { canvas: out, w: out.width, h: out.height, key };
  if (spriteCache.size > 500) spriteCache.delete(spriteCache.keys().next().value);
  spriteCache.set(key, sprite);
  return sprite;
}

const silhouetteCache = new Map();

function silhouette(sprite, color) {
  const key = `${sprite.key}|${color}`;
  const cached = silhouetteCache.get(key);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = sprite.w;
  c.height = sprite.h;
  const x = c.getContext('2d');
  if (!x) return null;
  x.drawImage(sprite.canvas, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  if (silhouetteCache.size > 240) silhouetteCache.delete(silhouetteCache.keys().next().value);
  silhouetteCache.set(key, c);
  return c;
}

export function drawSprite(ctx, sprite, x, y, opts = {}) {
  if (!sprite) return;
  const {
    flip = false,
    alpha = 1,
    rot = 0,
    sx = 1,
    sy = 1,
    flash = 0,
    flashColor = '#ffffff',
    ghostColor = null,
  } = opts;
  if (alpha <= 0.01) return;
  const px = Math.round(x / PIXEL) * PIXEL;
  const py = Math.round(y / PIXEL) * PIXEL;

  ctx.save();
  ctx.translate(px, py);
  if (flip) ctx.scale(-1, 1);
  if (rot) ctx.rotate(rot);
  if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
  ctx.globalAlpha *= alpha;
  ctx.imageSmoothingEnabled = false;
  if (ghostColor) {
    const sil = silhouette(sprite, ghostColor);
    if (sil) ctx.drawImage(sil, -sprite.w / 2, -sprite.h);
  } else {
    ctx.drawImage(sprite.canvas, -sprite.w / 2, -sprite.h);
    if (flash > 0.01) {
      const sil = silhouette(sprite, flashColor);
      if (sil) {
        ctx.globalAlpha *= clamp(flash, 0, 1);
        ctx.drawImage(sil, -sprite.w / 2, -sprite.h);
      }
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Background                                                          */
/* ------------------------------------------------------------------ */

const THEMES = {
  sanctum: {
    tint: '#101b38',
    tintA: 0.62,
    fog: '#ffe2a0',
    floor: 'rgba(8,6,14,0.7)',
    glow: '#ffd27a',
  },
  void: {
    tint: '#1b0d38',
    tintA: 0.7,
    fog: '#b889ff',
    floor: 'rgba(5,3,12,0.78)',
    glow: '#a77bff',
  },
  grove: {
    tint: '#0b2822',
    tintA: 0.62,
    fog: '#9af0b0',
    floor: 'rgba(4,10,8,0.68)',
    glow: '#8be0a0',
  },
  crimson: {
    tint: '#2a0a16',
    tintA: 0.7,
    fog: '#ff7a90',
    floor: 'rgba(8,2,6,0.72)',
    glow: '#ff6b86',
  },
  ash: {
    tint: '#1a1410',
    tintA: 0.6,
    fog: '#ffb070',
    floor: 'rgba(6,4,3,0.72)',
    glow: '#ff9a5c',
  },
};

let stageArt = null;
export function setStageArt(img) {
  stageArt = img;
}

const stageCache = new Map();

function stageCanvas(theme) {
  if (stageCache.has(theme)) return stageCache.get(theme);
  const p = THEMES[theme] || THEMES.sanctum;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  if (!x) return c;

  // A dark, quiet hall; the action and the light must be the brightest thing.
  const wall = x.createLinearGradient(0, 0, 0, GROUND);
  wall.addColorStop(0, '#05050c');
  wall.addColorStop(0.45, '#11111e');
  wall.addColorStop(1, '#090811');
  x.fillStyle = wall;
  x.fillRect(0, 0, W, H);

  if (stageArt?.complete && stageArt.naturalWidth) {
    x.save();
    try {
      x.filter = 'brightness(0.5) saturate(0.68) contrast(1.12)';
    } catch {
      /* ignore */
    }
    const scale = Math.max(W / stageArt.naturalWidth, H / stageArt.naturalHeight);
    x.imageSmoothingEnabled = true;
    x.drawImage(
      stageArt,
      (W - stageArt.naturalWidth * scale) / 2,
      (H - stageArt.naturalHeight * scale) / 2,
      stageArt.naturalWidth * scale,
      stageArt.naturalHeight * scale,
    );
    try {
      x.filter = 'none';
    } catch {
      /* ignore */
    }
    x.restore();
  }

  // Cool tint + deep floor.
  x.fillStyle = rgba(p.tint, p.tintA);
  x.fillRect(0, 0, W, H);
  const floor = x.createLinearGradient(0, GROUND - 16, 0, H);
  floor.addColorStop(0, 'rgba(8,6,12,0.12)');
  floor.addColorStop(0.25, p.floor);
  floor.addColorStop(1, '#05040a');
  x.fillStyle = floor;
  x.fillRect(0, GROUND - 16, W, H - GROUND + 16);

  // Floor perspective lines.
  x.save();
  x.globalAlpha = 0.22;
  x.strokeStyle = p.glow;
  x.lineWidth = 1;
  for (let i = -5; i <= 5; i++) {
    x.beginPath();
    x.moveTo(W / 2 + i * 9, GROUND - 8);
    x.lineTo(W / 2 + i * 58, H);
    x.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const y = GROUND + Math.pow(i / 6, 1.5) * (H - GROUND);
    x.globalAlpha = 0.08 + i * 0.012;
    x.beginPath();
    x.moveTo(0, y);
    x.lineTo(W, y);
    x.stroke();
  }
  x.restore();

  // Vignette.
  const vig = x.createRadialGradient(W / 2, H * 0.52, 32, W / 2, H * 0.52, W * 0.68);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.62, 'rgba(0,0,0,0.16)');
  vig.addColorStop(1, 'rgba(0,0,0,0.82)');
  x.fillStyle = vig;
  x.fillRect(0, 0, W, H);

  // Letterbox-ish dark band at the bottom, keeps the actor silhouette clean.
  const bottom = x.createLinearGradient(0, H - 28, 0, H);
  bottom.addColorStop(0, 'rgba(0,0,0,0)');
  bottom.addColorStop(1, 'rgba(0,0,0,0.5)');
  x.fillStyle = bottom;
  x.fillRect(0, H - 28, W, 28);

  stageCache.set(theme, c);
  return c;
}

function drawAmbient(ctx, scene) {
  const t = scene.age;
  const theme = THEMES[scene.def.theme] || THEMES.sanctum;

  // Warm pools at the edge torches.
  glow(ctx, 68, 128, 80, '#ffbd68', 0.12 + Math.sin(t * 4.2) * 0.035);
  glow(ctx, 412, 128, 80, '#ffbd68', 0.1 + Math.sin(t * 3.7 + 2) * 0.03);

  // Low ground fog, drifting slowly.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const x = ((i * 143 + t * (8 + i * 2)) % (W + 120)) - 60;
    const g = ctx.createRadialGradient(x, GROUND + 9, 2, x, GROUND + 9, 68);
    g.addColorStop(0, rgba(theme.fog, 0.045));
    g.addColorStop(1, rgba(theme.fog, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - 72, GROUND - 14, 144, 42);
  }
  ctx.restore();

  // A few UFO-ish dust motes drifting upward.
  for (let i = 0; i < 12; i++) {
    const q = (t * (4 + (i % 4)) + i * 37) % 100;
    const x = 30 + ((i * 97) % 420) + Math.sin(t * 0.8 + i) * 9;
    const y = GROUND - 3 - q * 1.8;
    const a = 0.05 + (i % 3) * 0.02;
    ctx.fillStyle = rgba(theme.fog, a);
    ctx.fillRect(Math.round(x), Math.round(y), 1.5, 1.5);
  }
}

/* ------------------------------------------------------------------ */
/* Scene                                                               */
/* ------------------------------------------------------------------ */

export class Scene {
  constructor(def) {
    this.def = def;
    this.t = 0;
    this.age = 0;
    this.freeze = 0;
    this.events = [];
    this.parts = [];
    this.flash = 0;
    this.flashColor = '#ffffff';
    this.shakeAmp = 0;
    this.shakeTime = 0;
    this.zoom = 1;
    this.exportMode = false;
    this.rng = mulberry32(def.seed || 1);
    this.actor = {
      x: def.actor.x,
      y: GROUND,
      h: def.actor.h || 104,
      sourceH: def.actor.sourceH || 250,
      face: def.actor.face ?? 1,
    };
    this.target = {
      x: def.target.x,
      y: GROUND,
      h: def.target.h || 112,
      dead: false,
      deathAt: 0,
    };
    this.hit = { age: 99, knock: 0, dir: 1 };
    def.setup?.(this);
  }

  at(time, fn) {
    this.events.push({ time, fn, done: false });
    return this;
  }

  update(dt) {
    this.age += dt;
    this.flash = Math.max(0, this.flash - dt * 5.2);
    this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (!this.exportMode) {
      const zoomTarget = this.hit.age < 0.16 ? 1.035 : 1;
      this.zoom += (zoomTarget - this.zoom) * Math.min(1, dt * 20);
    }

    if (this.freeze > 0) {
      this.freeze -= dt;
      return;
    }

    this.t += dt;
    this.def.update?.(this, dt);
    this.hit.age += dt;
    if (this.target.dead) this.target.deathAt += dt;

    // Events are one-shot and sorted by registration.
    for (const ev of this.events) {
      if (!ev.done && this.t >= ev.time) {
        ev.done = true;
        ev.fn(this);
      }
    }

    for (const p of this.parts) updateParticle(p, dt);
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
    this.parts = this.parts.filter((p) => p.age < p.life);
  }

  shake() {
    if (this.exportMode || this.shakeTime <= 0) return [0, 0];
    const amp = this.shakeAmp * Math.min(1, this.shakeTime * 8);
    return [Math.sin(this.age * 143) * amp, Math.cos(this.age * 117) * amp * 0.65];
  }

  hitTarget(opts = {}) {
    const {
      knock = 10,
      freeze = 0.07,
      shake = 2,
      flash = 0.45,
      color = '#fff4d0',
      flashTime = 0.34,
      dir = 1,
      targetFlash = 0.55,
    } = opts;
    this.hit = { age: 0, knock, dir, targetFlash };
    this.freeze = Math.max(this.freeze, freeze);
    this.shakeAmp = shake;
    this.shakeTime = Math.max(this.shakeTime, flashTime * 0.55);
    this.flash = Math.max(this.flash, flash);
    this.flashColor = color;
  }

  spawn(p) {
    this.parts.push({
      age: 0,
      life: 0.5,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      g: 0,
      drag: 1,
      size: 1,
      color: '#ffffff',
      accent: null,
      type: 'spark',
      rot: 0,
      vr: 0,
      back: false,
      ...p,
    });
  }
}

/* ------------------------------------------------------------------ */
/* Particles                                                           */
/* ------------------------------------------------------------------ */

function randRange(rng, a, b) {
  return a + rng() * (b - a);
}

export function burst(scene, x, y, count, opts = {}) {
  const {
    type = 'spark',
    color = '#ffe6a0',
    accent = '#ffffff',
    angle = 0,
    spread = TAU,
    speed = 130,
    speedMin = 25,
    life = 0.6,
    lifeMin = 0.24,
    size = 2,
    gravity = 420,
    drag = 0.985,
    back = false,
    floor = true,
  } = opts;
  for (let i = 0; i < count; i++) {
    const a = spread >= TAU - 0.001 ? randRange(scene.rng, 0, TAU) : angle + randRange(scene.rng, -spread / 2, spread / 2);
    const sp = randRange(scene.rng, speedMin, speed);
    scene.spawn({
      type,
      x: x + randRange(scene.rng, -3, 3),
      y: y + randRange(scene.rng, -3, 3),
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      g: gravity,
      drag,
      life: randRange(scene.rng, lifeMin, life),
      size: randRange(scene.rng, size * 0.65, size * 1.35),
      color,
      accent,
      rot: randRange(scene.rng, 0, TAU),
      vr: randRange(scene.rng, -8, 8),
      back,
      floor,
    });
  }
}

export function dust(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'dust',
    color: opts.color || '#c7b28e',
    accent: opts.accent || '#f4dfbd',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 1.6,
    speed: opts.speed ?? 76,
    speedMin: 8,
    life: opts.life ?? 0.95,
    lifeMin: 0.36,
    size: opts.size ?? 2.4,
    gravity: opts.gravity ?? -18,
    drag: 0.94,
    back: opts.back ?? false,
  });
}

export function smoke(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'smoke',
    color: opts.color || '#5a5162',
    accent: opts.accent || '#a9a0b5',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 1.3,
    speed: opts.speed ?? 32,
    speedMin: 4,
    life: opts.life ?? 1.5,
    lifeMin: 0.65,
    size: opts.size ?? 11,
    gravity: opts.gravity ?? -28,
    drag: 0.96,
    back: opts.back ?? true,
  });
}

export function embers(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'ember',
    color: opts.color || '#ff9a4c',
    accent: opts.accent || '#ffe9a8',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 1.4,
    speed: opts.speed ?? 46,
    speedMin: 8,
    life: opts.life ?? 1.2,
    lifeMin: 0.4,
    size: opts.size ?? 1.6,
    gravity: opts.gravity ?? -35,
    drag: 0.975,
    back: opts.back ?? false,
  });
}

export function shards(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'shard',
    color: opts.color || '#6f6252',
    accent: opts.accent || '#d9c5a2',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 1.7,
    speed: opts.speed ?? 120,
    speedMin: 20,
    life: opts.life ?? 1.1,
    lifeMin: 0.45,
    size: opts.size ?? 3.2,
    gravity: opts.gravity ?? 520,
    drag: 0.99,
    back: opts.back ?? false,
  });
}

export function leaves(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'leaf',
    color: opts.color || '#7fe08a',
    accent: opts.accent || '#eaffd0',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 2,
    speed: opts.speed ?? 85,
    speedMin: 12,
    life: opts.life ?? 1.25,
    lifeMin: 0.5,
    size: opts.size ?? 3,
    gravity: opts.gravity ?? 130,
    drag: 0.965,
    back: opts.back ?? false,
  });
}

export function feathers(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'feather',
    color: opts.color || '#ffe9a8',
    accent: opts.accent || '#ffffff',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 2,
    speed: opts.speed ?? 50,
    speedMin: 5,
    life: opts.life ?? 1.6,
    lifeMin: 0.8,
    size: opts.size ?? 5,
    gravity: opts.gravity ?? 22,
    drag: 0.97,
    back: opts.back ?? false,
  });
}

export function stars(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'star',
    color: opts.color || '#e8dcff',
    accent: opts.accent || '#ffffff',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 2,
    speed: opts.speed ?? 100,
    speedMin: 10,
    life: opts.life ?? 1.1,
    lifeMin: 0.3,
    size: opts.size ?? 3,
    gravity: opts.gravity ?? 22,
    drag: 0.97,
    back: opts.back ?? false,
  });
}

export function souls(scene, x, y, count, opts = {}) {
  burst(scene, x, y, count, {
    type: 'soul',
    color: opts.color || '#8de06a',
    accent: opts.accent || '#d8ffd0',
    angle: opts.angle ?? -Math.PI / 2,
    spread: opts.spread ?? Math.PI * 1.1,
    speed: opts.speed ?? 38,
    speedMin: 6,
    life: opts.life ?? 1.5,
    lifeMin: 0.6,
    size: opts.size ?? 3,
    gravity: opts.gravity ?? -40,
    drag: 0.98,
    back: opts.back ?? false,
  });
}

export function ringWave(scene, x, y, color, opts = {}) {
  scene.spawn({
    type: 'ring',
    x,
    y,
    life: opts.life ?? 0.65,
    size: opts.size ?? 18,
    color,
    accent: opts.accent || '#ffffff',
    rot: opts.ry ?? 0.28,
    vr: opts.grow ?? 54,
    back: opts.back ?? true,
    width: opts.width ?? 2,
    alpha: opts.alpha ?? 0.75,
  });
}

function updateParticle(p, dt) {
  p.age += dt;
  if (p.type === 'ring') return;
  p.vy += p.g * dt;
  p.vx *= Math.pow(p.drag, dt * 60);
  p.vy *= Math.pow(p.drag, dt * 60);
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.rot += p.vr * dt;
  if (p.type === 'shard' || p.type === 'dust') {
    if (p.y > GROUND && p.floor !== false) {
      p.y = GROUND;
      p.vy *= -0.34;
      p.vx *= 0.8;
      if (Math.abs(p.vy) < 12) p.vy = 0;
    }
  }
  if (p.type === 'leaf' || p.type === 'feather') {
    p.x += Math.sin(p.age * 5 + p.rot) * 9 * dt;
  }
}

function drawParticle(ctx, p) {
  const q = clamp(p.age / p.life, 0, 1);
  const alpha = Math.max(0, 1 - q);
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = p.type === 'smoke' ? 'source-over' : 'lighter';

  switch (p.type) {
    case 'spark': {
      const len = clamp(Math.hypot(p.vx, p.vy) * 0.025, 2, 11);
      const a = Math.atan2(p.vy, p.vx);
      const x2 = p.x - Math.cos(a) * len;
      const y2 = p.y - Math.sin(a) * len;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1, p.size * 0.7);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      if (p.size > 1.8) {
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      break;
    }
    case 'ember': {
      const sz = Math.max(1, p.size * (1 - q * 0.4));
      ctx.fillStyle = p.accent || p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
      if (q < 0.35) {
        ctx.globalAlpha = alpha * 0.22;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, sz + 4, sz + 4);
      }
      break;
    }
    case 'dust': {
      ctx.fillStyle = q < 0.5 ? p.accent : p.color;
      ctx.globalAlpha = alpha * 0.55;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.max(1, p.size * 0.8), Math.max(1, p.size * 0.8));
      break;
    }
    case 'smoke': {
      const r = p.size * (0.6 + q * 2.2);
      ctx.globalAlpha = alpha * 0.17;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.08;
      ctx.fillStyle = p.accent;
      ctx.beginPath();
      ctx.arc(p.x - r * 0.28, p.y - r * 0.3, r * 0.62, 0, TAU);
      ctx.fill();
      break;
    }
    case 'shard': {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-p.size, -p.size * 0.55);
      ctx.lineTo(p.size * 0.8, -p.size);
      ctx.lineTo(p.size, p.size * 0.6);
      ctx.lineTo(-p.size * 0.5, p.size);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.accent;
      ctx.fillRect(-p.size * 0.2, -p.size * 0.8, 1, Math.max(1, p.size * 0.9));
      break;
    }
    case 'leaf': {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot + Math.sin(p.age * 6) * 0.5);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.42, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-p.size, 0);
      ctx.lineTo(p.size, 0);
      ctx.stroke();
      break;
    }
    case 'feather': {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-p.size, 0);
      ctx.lineTo(p.size, 0);
      ctx.stroke();
      ctx.strokeStyle = p.accent;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(k * p.size * 0.45, 0);
        ctx.lineTo(k * p.size * 0.45 + 2, -p.size * 0.6);
        ctx.stroke();
      }
      break;
    }
    case 'star': {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot * 0.4);
      const s = p.size * (1 - q * 0.5);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.lineTo(s, 0);
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
      ctx.stroke();
      ctx.fillStyle = p.accent;
      ctx.fillRect(-0.5, -0.5, 1.5, 1.5);
      break;
    }
    case 'soul': {
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(p.age * 4) * 0.3);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * (1 - q * 0.4), 0, TAU);
      ctx.fill();
      ctx.globalAlpha = alpha * 0.45;
      ctx.fillStyle = p.accent;
      ctx.fillRect(-p.size * 0.4, -p.size * 0.4, p.size * 0.6, p.size * 0.6);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, p.size);
      ctx.lineTo(-2, p.size + 7);
      ctx.stroke();
      break;
    }
    case 'ring': {
      const r = p.size + p.vr * p.age;
      ctx.globalAlpha = alpha * (p.alpha ?? 0.75);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.width || 2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * (p.rot || 0.28), 0, 0, TAU);
      ctx.stroke();
      if (p.accent) {
        ctx.globalAlpha = alpha * 0.35;
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, r * 0.82, r * 0.82 * (p.rot || 0.28), 0, 0, TAU);
        ctx.stroke();
      }
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

export function drawParticles(ctx, scene, back) {
  for (const p of scene.parts) {
    if (Boolean(p.back) === back) drawParticle(ctx, p);
  }
}

/* ------------------------------------------------------------------ */
/* Shape helpers                                                       */
/* ------------------------------------------------------------------ */

export function glow(ctx, x, y, r, color, alpha = 0.5) {
  if (alpha <= 0.001 || r <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.35, rgba(color, alpha * 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

export function lineGlow(ctx, x0, y0, x1, y1, width, color, alpha = 0.8, core = '#ffffff') {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(color, alpha * 0.3);
  ctx.lineWidth = width * 3;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = rgba(core, alpha);
  ctx.lineWidth = Math.max(1, width * 0.35);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

export function slashArc(ctx, cx, cy, rx, ry, a0, a1, width, color, alpha, core = '#ffffff', flip = 1) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.translate(cx, cy);
  ctx.scale(flip, 1);
  for (let layer = 0; layer < 3; layer++) {
    const lw = layer === 0 ? width * 2.4 : layer === 1 ? width : Math.max(1, width * 0.35);
    const c = layer === 0 ? rgba(color, alpha * 0.22) : layer === 1 ? rgba(color, alpha) : rgba(core, alpha);
    ctx.strokeStyle = c;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + layer * 2, ry + layer * 2, 0, a0, a1);
    ctx.stroke();
  }
  ctx.restore();
}

export function groundRing(ctx, x, y, rx, ry, color, alpha, width = 2, core = null) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.stroke();
  if (core) {
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = rgba(core, alpha);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * 0.86, ry * 0.86, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

export function pixelRuneCircle(ctx, x, y, r, color, alpha, t, count = 12) {
  if (alpha <= 0.001) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba(color, alpha * 0.7);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.3, 0, 0, TAU);
  ctx.stroke();
  for (let ring = 1; ring <= 2; ring++) {
    const rr = r * (0.62 + ring * 0.16);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + t * (ring % 2 ? -0.5 : 0.7);
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr * 0.3;
      ctx.fillStyle = rgba(color, alpha * (0.8 - ring * 0.18));
      ctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 2, 2);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = t * 0.35 + (i / 4) * TAU;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r * 0.3;
    ctx.strokeStyle = rgba(color, alpha * 0.6);
    ctx.beginPath();
    ctx.moveTo(px, py - 3);
    ctx.lineTo(px, py + 3);
    ctx.moveTo(px - 3, py);
    ctx.lineTo(px + 3, py);
    ctx.stroke();
  }
  ctx.restore();
}

export function crack(ctx, x, y, length, arms, color, alpha, seed = 1) {
  if (alpha <= 0.001) return;
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let arm = 0; arm < arms; arm++) {
    const a = (arm / arms) * TAU + rnd() * 0.5;
    let px = x;
    let py = y;
    ctx.strokeStyle = rgba(color, alpha);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, py);
    const steps = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < steps; i++) {
      px += Math.cos(a + (rnd() - 0.5) * 0.7) * (length / steps);
      py += Math.sin(a + (rnd() - 0.5) * 0.5) * (length / steps) * 0.3;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Drawing actors                                                      */
/* ------------------------------------------------------------------ */

function defaultPose() {
  return { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, alpha: 1, flash: 0, frame: 0, hidden: false };
}

export function drawActor(ctx, scene) {
  const def = scene.def;
  const pose = { ...defaultPose(), ...(def.actorPose?.(scene) || {}) };
  if (pose.hidden) return;
  const frames = def.actor.frames;
  if (!frames?.length) return;
  const frame = frames[clamp(pose.frame | 0, 0, frames.length - 1)];
  if (!frame?.complete) return;
  const a = scene.actor;
  const x = a.x + pose.dx;
  const y = a.y + pose.dy;
  const displayH = (a.h * frame.naturalHeight) / a.sourceH;
  const sprite = pixelSprite(frame, displayH);
  if (!sprite) return;

  if (pose.alpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = 0.36;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(x, a.y + 2, a.h * 0.35, a.h * 0.09, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (pose.ghosts?.length) {
    for (const g of pose.ghosts) {
      drawSprite(ctx, sprite, x + g.dx, y + g.dy, {
        flip: a.face > 0,
        alpha: g.alpha ?? 0.25,
        rot: pose.rot + (g.rot || 0),
        ghostColor: g.color || '#8de0ff',
      });
    }
  }

  drawSprite(ctx, sprite, x, y, {
    flip: a.face > 0,
    alpha: pose.alpha,
    rot: pose.rot,
    sx: pose.sx,
    sy: pose.sy,
    flash: pose.flash,
    flashColor: pose.flashColor || '#ffffff',
  });
}

export function drawTarget(ctx, scene) {
  const def = scene.def;
  const t = scene.target;
  if (!def.target.img?.complete) return;
  const pose = def.targetPose?.(scene) || {};
  let x = t.x + (pose.dx || 0);
  let y = t.y + (pose.dy || 0);
  let rot = pose.rot || 0;
  let alpha = pose.alpha ?? 1;
  let flash = pose.flash ?? 0;
  let sx = pose.sx ?? 1;
  let sy = pose.sy ?? 1;

  if (!t.dead && scene.hit.age < 1.4) {
    const spring = Math.exp(-scene.hit.age * 7) * Math.cos(scene.hit.age * 26);
    if (scene.hit.age < 0.8) {
      x += scene.hit.dir * scene.hit.knock * spring;
      rot += scene.hit.dir * 0.16 * spring;
      flash = Math.max(flash, clamp(1 - scene.hit.age * 8, 0, 1) * (scene.hit.targetFlash ?? 0.55));
    }
  }
  if (t.dead) {
    const d = clamp(t.deathAt / 0.85, 0, 1);
    rot += (pose.deathRot ?? 0.95) * d;
    alpha *= 1 - d * 0.75;
    y += d * 8;
  }

  const sprite = pixelSprite(def.target.img, t.h);
  if (!sprite) return;
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(t.x, t.y + 2, Math.max(14, t.h * 0.3), Math.max(4, t.h * 0.07), 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  drawSprite(ctx, sprite, x, y, {
    alpha,
    rot,
    sx,
    sy,
    flash,
    flashColor: pose.flashColor || '#fff0d0',
  });
}

/* ------------------------------------------------------------------ */
/* Render                                                              */
/* ------------------------------------------------------------------ */

export function renderScene(ctx, scene) {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#05040a';
  ctx.fillRect(0, 0, W, H);

  const [sx, sy] = scene.shake();
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(scene.zoom || 1, scene.zoom || 1);
  ctx.translate(-W / 2, -H / 2);
  ctx.translate(Math.round(sx), Math.round(sy));

  ctx.drawImage(stageCanvas(scene.def.theme), 0, 0);
  drawAmbient(ctx, scene);

  scene.def.drawBack?.(ctx, scene);
  drawParticles(ctx, scene, true);
  drawTarget(ctx, scene);
  drawActor(ctx, scene);
  scene.def.drawFront?.(ctx, scene);
  drawParticles(ctx, scene, false);
  scene.def.drawOverlay?.(ctx, scene);

  ctx.restore();

  // A soft vignette over everything, then the full-screen flash.
  const vig = ctx.createRadialGradient(W / 2, H * 0.52, 28, W / 2, H * 0.52, W * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.66, 'rgba(0,0,0,0.05)');
  vig.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (scene.flash > 0.001) {
    // Localised flash, not a grey wash: the contact point blooms, edges stay dark.
    const fx = scene.target.x;
    const fy = GROUND - 58;
    const g = ctx.createRadialGradient(fx, fy, 8, fx, fy, 170);
    g.addColorStop(0, rgba(scene.flashColor, Math.min(0.85, scene.flash)));
    g.addColorStop(0.38, rgba(scene.flashColor, Math.min(0.55, scene.flash * 0.55)));
    g.addColorStop(1, rgba(scene.flashColor, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  drawLabel(ctx, scene);
}

function drawLabel(ctx, scene) {
  const { label, kindLabel } = scene.def;
  if (!label) return;
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = 'rgba(4,3,8,0.68)';
  const w = Math.max(102, label.length * 5.7 + 16);
  ctx.fillRect(8, 8, w, 18);
  ctx.fillStyle = '#f4e6c2';
  ctx.font = 'bold 8px "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 14, 17);
  if (kindLabel) {
    ctx.fillStyle = 'rgba(244,230,194,0.55)';
    ctx.font = '6px "Courier New", monospace';
    ctx.fillText(kindLabel, 14, 30);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Misc                                                                */
/* ------------------------------------------------------------------ */

export function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

export function easeInCubic(t) {
  return Math.pow(clamp(t, 0, 1), 3);
}

export function easeInOut(t) {
  const q = clamp(t, 0, 1);
  return q < 0.5 ? 2 * q * q : 1 - Math.pow(-2 * q + 2, 2) / 2;
}

export { clamp, lerp };
