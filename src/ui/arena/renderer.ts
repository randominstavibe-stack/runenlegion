import { STATUSES } from '../../game/data/statuses';
import { PLAYER_ZONE, PLAYFIELD_TOP, ARENA_HEIGHT, ARENA_WIDTH } from '../../game/systems/arena';
import { CLASSES } from '../../game/data/classes';
import { vfxFor } from '../../game/data/vfx';
import type { ClassId, VfxLayer, VfxSpec } from '../../game/types';
import { framesFor, getSprite } from './assets';
import {
  drawEnemy,
  drawFrame,
  drawHero,
  enemyInk,
  frameInk,
  frameState,
  pickFrame,
  poseFor,
} from './sprites';
import { PIXEL_SIZE } from './pixel';
import {
  CLASS_RING,
  GROUND_RING,
  HOVER_RING,
  damageLabelY,
  displayTier,
  tierPipSlots,
  unitDisplayHeight,
} from './unitVisuals';
import { bossColors, bossPhase } from './bossVisuals';
import { drawBossAura, drawBossCrown, drawBossSeal, drawEliteMarker } from './bossDrawing';
import { drawStatusEffects } from './statusDrawing';
import { drawSpriteWithStatusTint } from './figureTint';
import { ON_FIGURE_STATUSES } from './statusVisuals';
import { TAU, hash01, pixelDisc, pixelRing, pxBlock, withAlpha } from './drawPrimitives';
import { fitUltimate, ultimateAim } from './ultFit';
import {
  drawStageFx,
  type StageRenderOptions,
  stageArtScales,
  stageFlashScales,
  stageTintScales,
  stageTimeScale,
} from './stageDrawing';
import { type UltStyle, ultBolt, ultFill, ultGlyph, ultRing, ultStar, vfxArcRing } from './fxShapes';
import { drawVfxForm } from './vfxForm';
import { drawMageT3Cast, drawMageT3Impact, drawPrismProjectile } from './mageT3Fx';
import {
  drawClassCast,
  drawClassImpact,
  impactLightScales,
} from './classFx';
import {
  LEGACY_ULT_MS,
  type ArenaFx,
  type ArenaProjectileView,
  type ArenaText,
  type ArenaUnitView,
  type ArenaView,
} from './timeline';

/**
 * Canvas-Renderer der Kampfarena.
 *
 * Zeichnet Umgebung, Figuren (pixelierte Frames bzw. Standbilder),
 * Projektile, Treffer-Effekte, Lebensbalken und Statusanzeigen. Der Renderer
 * liest ausschließlich den von `buildArenaView` erzeugten Zustand – er trifft
 * keine Kampfentscheidungen und verändert keine Werte.
 */

export type ArenaTheme = 'forest' | 'ruins' | 'volcano' | 'ice' | 'goblin' | 'demon';

export const THEME_LABEL: Record<ArenaTheme, string> = {
  forest: 'Flüsterwald',
  ruins: 'Alte Ruinen',
  volcano: 'Schmelzender Schlund',
  ice: 'Eiswüste',
  goblin: 'Goblinfestung',
  demon: 'Dämonische Dimension',
};

export function themeFor(regionId: number, elite: boolean, boss: boolean, custom?: string): ArenaTheme {
  if (custom && custom in THEME_LABEL) return custom as ArenaTheme;
  // Gebiet 1 spielt vollständig im Flüsterwald – auch Elite und Boss. Die
  // Dämonenebene bleibt den späteren Gebietsbosse vorbehalten.
  if (regionId === 1) return 'forest';
  if (boss) return 'demon';
  if (regionId === 2) return elite ? 'ice' : 'ruins';
  return 'volcano';
}

export interface DragPreview {
  uid: string;
  x: number;
  y: number;
}

export interface RenderInput {
  view: ArenaView | null;
  theme: ArenaTheme;
  time: number;
  deploy: boolean;
  /** Aufstellung in der Vorbereitung (Einheiten-ID -> Position) */
  formation?: Record<string, { x: number; y: number }>;
  /** Vorschau der gezogenen Einheit */
  drag?: DragPreview | null;
  hoverUid?: string | null;
  selectedUid?: string | null;
  /** Zusätzliche Einheiten in der Vorbereitung (Gegner) */
  previewUnits?: ArenaUnitView[];
  reducedMotion?: boolean;
  /** Nur die FX zeichnen (transparenter Grund) – für Silhouetten und Gates. */
  fxOnly?: boolean;
}

/* ------------------------------------------------------------------ */
/* Umgebungen                                                          */
/* ------------------------------------------------------------------ */

interface ThemePalette {
  sky: [string, string];
  ground: [string, string];
  fog: string;
  accent: string;
  line: string;
}

const PALETTES: Record<ArenaTheme, ThemePalette> = {
  forest: {
    sky: ['#0a0906', '#1c2412'],
    ground: ['#241d10', '#0c0906'],
    fog: 'rgba(196, 206, 120, 0.10)',
    accent: '#c9b06a',
    line: 'rgba(214, 186, 116, 0.24)',
  },
  ruins: {
    sky: ['#0a0906', '#262219'],
    ground: ['#2b2417', '#100d08'],
    fog: 'rgba(200, 186, 150, 0.10)',
    accent: '#b7a583',
    line: 'rgba(198, 178, 134, 0.22)',
  },
  volcano: {
    sky: ['#140705', '#3a150f'],
    ground: ['#2a1310', '#150808'],
    fog: 'rgba(255, 138, 76, 0.14)',
    accent: '#ff9a5c',
    line: 'rgba(255, 150, 90, 0.24)',
  },
  ice: {
    sky: ['#0a0c10', '#1d2a33'],
    ground: ['#1d2a30', '#0b1114'],
    fog: 'rgba(190, 220, 230, 0.12)',
    accent: '#9fc8d8',
    line: 'rgba(180, 214, 226, 0.24)',
  },
  goblin: {
    sky: ['#120e08', '#2c2213'],
    ground: ['#2a2316', '#141009'],
    fog: 'rgba(230, 186, 106, 0.12)',
    accent: '#e0b45c',
    line: 'rgba(222, 184, 112, 0.24)',
  },
  demon: {
    sky: ['#12060a', '#301016'],
    ground: ['#260e12', '#120607'],
    fog: 'rgba(255, 120, 80, 0.14)',
    accent: '#e0704a',
    line: 'rgba(224, 128, 96, 0.26)',
  },
};

const backdropCache = new Map<string, HTMLCanvasElement>();

/** Kantenlänge eines Hintergrund-Pixels in Arena-Pixeln. */
const BACKDROP_PIXEL = 3;

/**
 * Eigene Arena-Kunst für Themen mit fertigem Hintergrund. Das Bild ist die
 * 2x-Auflösung der logischen Arena (1000x560); die Tiefenlinie liegt bei
 * y = 336 (60 %). Fehlt das Bild noch, zeichnet der Renderer die prozedurale
 * Umgebung als Fallback.
 */
const HALL_ART = '/assets/ui/thronhalle.jpg';
const BACKDROP_ART: Partial<Record<ArenaTheme, string>> = {
  forest: HALL_ART,
  ruins: HALL_ART,
  volcano: HALL_ART,
  ice: HALL_ART,
  goblin: HALL_ART,
  demon: HALL_ART,
};

/**
 * Fertig zusammengesetzter Hintergrund (Kunst + Tönung + Abdunkelung) in der
 * Pixelgröße der aktuellen Arena-Leinwand. Kunst, Tönung und Abdunkelung sind
 * pro Thema und Größe konstant; früher liefen dafür in jedem Frame ein
 * skaliertes Bild, ein vollflächiger soft-light-Blend und zwei Vollflächen.
 */
const backdropCompositionCache = new Map<string, { canvas: HTMLCanvasElement; art: HTMLImageElement }>();
const BACKDROP_COMPOSITION_LIMIT = 4;

function paintBackdropArt(ctx: CanvasRenderingContext2D, theme: ArenaTheme, art: HTMLImageElement): void {
  const scale = Math.max(ARENA_WIDTH / art.naturalWidth, ARENA_HEIGHT / art.naturalHeight);
  const dw = art.naturalWidth * scale;
  const dh = art.naturalHeight * scale;
  ctx.drawImage(art, (ARENA_WIDTH - dw) / 2, (ARENA_HEIGHT - dh) / 2, dw, dh);
  // Regionale Tönung: dieselbe Thronhalle, sechs Stimmungen.
  const tint = PALETTES[theme].accent;
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  ctx.restore();
  ctx.fillStyle = 'rgba(4, 3, 2, 0.18)';
  ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
}

function getComposedBackdrop(
  ctx: CanvasRenderingContext2D,
  theme: ArenaTheme,
  art: HTMLImageElement,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const target = ctx.canvas;
  if (!target || target.width <= 0 || target.height <= 0) return null;
  const m = ctx.getTransform();
  const key = `${theme}:${target.width}x${target.height}:${m.a},${m.b},${m.c},${m.d},${m.e},${m.f}`;
  const cached = backdropCompositionCache.get(key);
  if (cached && cached.art === art) return cached.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  const octx = canvas.getContext('2d');
  if (!octx) return null;
  octx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  octx.imageSmoothingEnabled = false;
  paintBackdropArt(octx, theme, art);
  backdropCompositionCache.set(key, { canvas, art });
  if (backdropCompositionCache.size > BACKDROP_COMPOSITION_LIMIT) {
    const oldest = backdropCompositionCache.keys().next().value;
    if (oldest !== undefined) backdropCompositionCache.delete(oldest);
  }
  return canvas;
}

const backdropArt = new Map<ArenaTheme, HTMLImageElement>();

function getBackdropArt(theme: ArenaTheme): HTMLImageElement | null {
  const src = BACKDROP_ART[theme];
  if (!src || typeof Image === 'undefined') return null;
  let img = backdropArt.get(theme);
  if (!img) {
    img = new Image();
    img.src = src;
    backdropArt.set(theme, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/**
 * Hintergrund im Pixel-Raster der Figuren: einmal weich vorzeichnen, dann auf
 * ein grobes Raster herunterrechnen, Farben stufen und hart wieder hochziehen.
 * Dadurch gibt es keine weichen Verläufe mehr – dieselbe Bildsprache wie die
 * Sprites.
 */
function getBackdrop(theme: ArenaTheme, width: number, height: number): HTMLCanvasElement {
  const key = `${theme}:${width}x${height}`;
  const cached = backdropCache.get(key);
  if (cached) return cached;

  const painted = document.createElement('canvas');
  painted.width = width;
  painted.height = height;
  const paint = painted.getContext('2d');
  if (!paint) return painted;
  paintBackdrop(paint, theme, width, height);

  const lw = Math.max(1, Math.ceil(width / BACKDROP_PIXEL));
  const lh = Math.max(1, Math.ceil(height / BACKDROP_PIXEL));
  const low = document.createElement('canvas');
  low.width = lw;
  low.height = lh;
  const lowCtx = low.getContext('2d');
  if (lowCtx) {
    lowCtx.drawImage(painted, 0, 0, lw, lh);
    const data = lowCtx.getImageData(0, 0, lw, lh);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      px[i] = Math.min(255, Math.round(px[i] / 20) * 20);
      px[i + 1] = Math.min(255, Math.round(px[i + 1] / 20) * 20);
      px[i + 2] = Math.min(255, Math.round(px[i + 2] / 20) * 20);
    }
    lowCtx.putImageData(data, 0, 0);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return painted;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(low, 0, 0, width, height);
  backdropCache.set(key, canvas);
  return canvas;
}

function paintBackdrop(ctx: CanvasRenderingContext2D, theme: ArenaTheme, w: number, h: number) {
  const p = PALETTES[theme];
  const horizon = (h * PLAYFIELD_TOP) / ARENA_HEIGHT;
  const gold = 'rgba(230, 189, 106, 0.6)';
  const goldDim = 'rgba(184, 134, 58, 0.32)';
  const ink = 'rgba(5, 4, 2, 0.8)';

  // Rückwand aus dunklem Thronstein
  const wall = ctx.createLinearGradient(0, 0, 0, horizon);
  wall.addColorStop(0, p.sky[0]);
  wall.addColorStop(1, p.sky[1]);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, horizon + 2);

  // Mauerwerk: versetzte Blöcke, harte Fugen
  const bw = Math.max(28, w * 0.054);
  const bh = Math.max(16, horizon * 0.072);
  for (let row = 0; row * bh < horizon + bh; row++) {
    const y = row * bh;
    const offset = row % 2 ? bw / 2 : 0;
    for (let x = -offset; x < w; x += bw) {
      ctx.fillStyle = row % 2 ? 'rgba(255, 236, 198, 0.035)' : 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
      ctx.fillRect(x, y, bw, 2);
      ctx.fillRect(x, y, 2, bh);
    }
  }

  // Fünf Bogennischen, die mittlere als Thronportal
  const bays = 5;
  const bayW = w / bays;
  for (let i = 0; i < bays; i++) {
    const cx = bayW * (i + 0.5);
    const wide = i === 2;
    const aw = bayW * (wide ? 0.66 : 0.52);
    const ah = horizon * (wide ? 0.7 : 0.52);
    const baseY = horizon - 4;
    const top = baseY - ah;
    const r = aw / 2;
    const x0 = cx - r;

    ctx.beginPath();
    ctx.moveTo(x0, baseY);
    ctx.lineTo(x0, top + r);
    ctx.arc(cx, top + r, r, Math.PI, 0);
    ctx.lineTo(cx + r, baseY);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = gold;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x0 + 5, baseY);
    ctx.lineTo(x0 + 5, top + r);
    ctx.arc(cx, top + r, r - 5, Math.PI, 0);
    ctx.lineTo(cx + r - 5, baseY);
    ctx.lineWidth = 1;
    ctx.strokeStyle = goldDim;
    ctx.stroke();

    if (wide) {
      // Stufen zum Thron
      for (let s = 0; s < 3; s++) {
        const sw = aw * (0.5 + s * 0.18);
        ctx.fillStyle = s % 2 ? 'rgba(42, 31, 16, 0.95)' : 'rgba(24, 17, 9, 0.98)';
        ctx.fillRect(cx - sw / 2, baseY - 8 - s * 7, sw, 7);
        ctx.fillStyle = goldDim;
        ctx.fillRect(cx - sw / 2, baseY - 9 - s * 7, sw, 1);
      }
      // Thronnische
      ctx.fillStyle = 'rgba(2, 2, 1, 0.92)';
      ctx.fillRect(cx - aw * 0.26, baseY - ah * 0.72, aw * 0.52, ah * 0.72);
      ctx.strokeStyle = goldDim;
      ctx.strokeRect(cx - aw * 0.26, baseY - ah * 0.72, aw * 0.52, ah * 0.72);
    }
  }

  // Pfeiler mit Goldbändern
  const colW = Math.max(18, w * 0.03);
  const colTop = horizon - h * 0.62;
  for (let i = 0; i <= bays; i++) {
    const x = Math.min(w - colW, Math.max(0, i * bayW - colW / 2));
    const shaft = ctx.createLinearGradient(x, 0, x + colW, 0);
    shaft.addColorStop(0, 'rgba(10, 8, 5, 0.98)');
    shaft.addColorStop(0.45, p.ground[0]);
    shaft.addColorStop(1, 'rgba(8, 6, 4, 0.98)');
    ctx.fillStyle = shaft;
    ctx.fillRect(x, colTop, colW, horizon - colTop);
    // Kapitell
    ctx.fillStyle = p.ground[0];
    ctx.fillRect(x - 7, colTop, colW + 14, 11);
    ctx.fillStyle = gold;
    ctx.fillRect(x - 7, colTop + 11, colW + 14, 2);
    ctx.fillRect(x - 3, colTop + 3, colW + 6, 1);
    // Basis
    ctx.fillRect(x - 9, horizon - 13, colW + 18, 13);
    ctx.fillStyle = gold;
    ctx.fillRect(x - 9, horizon - 15, colW + 18, 2);
    // Schaftkanten
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(x, colTop + 13, 2, horizon - colTop - 26);
    ctx.fillRect(x + colW - 2, colTop + 13, 2, horizon - colTop - 26);
  }

  // Fackeln an den beiden Innenpfeilern
  const torches = [w * 0.2, w * 0.8];
  for (const tx of torches) {
    const ty = horizon - h * 0.3;
    const glow = ctx.createRadialGradient(tx, ty, 2, tx, ty, w * 0.16);
    glow.addColorStop(0, 'rgba(255, 196, 110, 0.3)');
    glow.addColorStop(0.5, 'rgba(220, 130, 50, 0.12)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(tx - w * 0.2, ty - w * 0.2, w * 0.4, w * 0.4);
    // Halter
    ctx.fillStyle = 'rgba(30, 22, 12, 0.95)';
    ctx.fillRect(tx - 3, ty, 6, 18);
    ctx.fillRect(tx - 7, ty + 14, 14, 4);
    // Flamme
    ctx.fillStyle = '#ffca6a';
    ctx.fillRect(tx - 4, ty - 14, 8, 14);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(tx - 2, ty - 20, 4, 12);
    ctx.fillStyle = '#fff6dc';
    ctx.fillRect(tx - 1, ty - 17, 2, 6);
    // Spiegelung im Boden
    ctx.fillStyle = 'rgba(230, 170, 80, 0.07)';
    ctx.fillRect(tx - 6, horizon, 12, h - horizon);
  }

  // Boden: dunkle Platten mit Fluchtlinien
  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, p.ground[0]);
  floor.addColorStop(1, p.ground[1]);
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, w, h - horizon);

  ctx.strokeStyle = p.line;
  const rows = 8;
  for (let i = 1; i <= rows; i++) {
    const y = horizon + Math.pow(i / rows, 1.55) * (h - horizon);
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  const vx = w / 2;
  for (let k = -7; k <= 7; k++) {
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.moveTo(vx + k * (w / 18), horizon);
    ctx.lineTo(vx + k * (w / 5.2), h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Dunst am Horizont
  const glow = ctx.createRadialGradient(w / 2, horizon, 10, w / 2, horizon, w * 0.6);
  glow.addColorStop(0, p.fog);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, horizon - h * 0.28, w, h * 0.56);

  // Regionale Tönung, damit die Gebiete unterscheidbar bleiben
  ctx.fillStyle = p.accent;
  ctx.globalAlpha = 0.04;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;

  const vignette = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.2, w / 2, h * 0.55, w * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}


/* ------------------------------------------------------------------ */
/* Helfer                                                              */
/* ------------------------------------------------------------------ */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, width: number) {
  const g = ctx.createRadialGradient(x, y, 2, x, y, width);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, width, width * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------------------------------ */
/* Effekte                                                             */
/* ------------------------------------------------------------------ */

/* ------------------------- Pixel-Projektile ------------------------- */

/**
 * Stil der Figuren: harte Pixelkanten, dunkle Kontur, drei Farbstufen.
 * Projektile werden aus demselben Raster gesetzt – kein weicher Gradient.
 * Jede Art hat eine eigene Silhouette und Bewegung: der magische Pfeil zieht
 * eine flatternde Schleife, der Feuerball rotierende Flammenzungen, die
 * Eislanze eine Frostspur, der Blitz zuckende Verästelungen.
 */


/** Farbpalette je Element: [Kontur, Schatten, Mitte, Kern]. */
const ELEMENT_PALETTE: Record<string, [string, string, string, string]> = {
  physical: ['#1a1a24', '#5a5f73', '#c9d2e0', '#ffffff'],
  fire: ['#2a0f08', '#a83a12', '#ff8a3c', '#fff0b8'],
  ice: ['#0d2433', '#3d7fa8', '#8fe0ff', '#ffffff'],
  arcane: ['#1b1233', '#4a3a8f', '#a9a6ff', '#ffffff'],
  shadow: ['#1a0d24', '#5a2380', '#b06bff', '#f0dcff'],
  holy: ['#3a2a10', '#a8842e', '#ffe08a', '#fff0b0'],
  nature: ['#10240f', '#3f7a34', '#8ce08a', '#f0ffe0'],
  lightning: ['#2a2408', '#a88a1e', '#ffe36e', '#ffffff'],
  rock: ['#241a12', '#6b503a', '#b8a08a', '#e6d6c2'],
};

/** Pfeile: Holz mit Goldfeder bzw. Schatten mit Violettfeder. */
const ARROW_PALETTE: [string, string, string, string] = ['#2a1a0c', '#8a6a2c', '#e8cf8a', '#fff6d8'];
const SHADOW_ARROW_PALETTE: [string, string, string, string] = ['#2a1338', '#6b3fa0', '#c07bff', '#f0dcff'];

/**
 * Magischer Pfeil: gefiederter Schaft mit Energiespitze und einer Schleife,
 * die hinter ihm wellenförmig nachzieht (bei Schattenpfeilen violett).
 */
function drawArrow(ctx: CanvasRenderingContext2D, time: number, shadow: boolean) {
  const [k, d, m, b] = shadow ? SHADOW_ARROW_PALETTE : ARROW_PALETTE;
  const bob = Math.sin(time / 70) * 1.2;
  ctx.save();
  ctx.translate(0, bob);

  for (let i = 1; i <= 11; i++) {
    const dist = 7 + i * 5;
    const sway = Math.sin(time / 115 - i * 0.62) * (1 + i * 0.6);
    const size = Math.max(1.8, 5.2 - i * 0.34);
    pxBlock(ctx, -dist - size / 2, sway - size / 2, size, size, i % 3 === 0 ? b : m, 0.75 * (1 - i / 13));
  }

  pxBlock(ctx, -17, -2, 23, 4, k);
  pxBlock(ctx, -16, -1, 21, 2, d);
  pxBlock(ctx, -12, -0.5, 15, 1, m, 0.7);

  for (let i = 0; i < 3; i++) {
    pxBlock(ctx, -17 + i * 2.4, -6.4 - i * 0.4, 2.2, 4.6, m, 0.95);
    pxBlock(ctx, -17 + i * 2.4, 1.8 + i * 0.4, 2.2, 4.6, m, 0.95);
  }

  pxBlock(ctx, 6, -3, 4, 6, k);
  pxBlock(ctx, 9, -2, 3.4, 4, b);
  pxBlock(ctx, 12, -1, 2, 2, '#ffffff');

  const twinkle = 0.5 + 0.5 * Math.sin(time / 80);
  pxBlock(ctx, -7, -4.4, 2, 2, '#ffffff', 0.3 + twinkle * 0.5);
  pxBlock(ctx, -2, 3, 1.6, 1.6, b, 0.3 + twinkle * 0.4);
  pxBlock(ctx, 3, -4, 1.4, 1.4, m, 0.5);

  if (shadow) {
    for (let i = 0; i < 4; i++) {
      const a = time / 260 + (i / 4) * TAU;
      pxBlock(ctx, Math.cos(a) * 10 - 1.5, Math.sin(a) * 7 - 1.5, 3, 3, b, 0.35);
    }
  }
  ctx.restore();
}

/** Feuerball: glühender Kern, rotierende Flammenzungen, Glut und Rauch. */
function drawFireball(ctx: CanvasRenderingContext2D, time: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.fire;
  const pulse = 1 + Math.sin(time / 105) * 0.08;

  for (let i = 1; i <= 7; i++) {
    const dist = 10 + i * 6;
    const sway = Math.sin(time / 180 - i * 0.5) * (1.6 + i * 0.5);
    const size = 5 + i * 1.4;
    pxBlock(ctx, -dist - size / 2, sway - size / 2, size, size, '#2b2230', 0.2 * (1 - i / 9));
  }
  for (let i = 1; i <= 7; i++) {
    const dist = 8 + i * 6.5;
    const sway = Math.sin(time / 90 - i * 0.85) * (2 + i * 0.7);
    const size = Math.max(1.6, 3.4 - i * 0.2);
    pxBlock(ctx, -dist, sway - size / 2, size, size, i % 2 ? b : m, 0.75 * (1 - i / 8));
  }

  for (let i = 0; i < 8; i++) {
    const a = time / 230 + (i / 8) * TAU;
    const r = 15.5 * pulse;
    const size = 7 + (i % 2) * 2.4;
    pxBlock(ctx, Math.cos(a) * r - size / 2, Math.sin(a) * r * 0.92 - size / 2, size, size, i % 2 ? m : d, 0.55);
  }

  pixelDisc(ctx, 0, 0, 17 * pulse, 3, k);
  pixelDisc(ctx, 0, 0, 14.6 * pulse, 3, d);
  pixelDisc(ctx, 0, 0, 11 * pulse, 3, m);
  pixelDisc(ctx, -1, -1, 6.6 * pulse, 3, b);
  pxBlock(ctx, -2, -2, 4, 4, '#ffffff');
}

/** Eislanze: langer Splitter mit Facetten, Frostspur und Schneeflocken. */
function drawIce(ctx: CanvasRenderingContext2D, time: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.ice;

  for (let i = 1; i <= 6; i++) {
    const dist = 8 + i * 6;
    const sway = Math.sin(time / 140 - i * 0.7) * (1 + i * 0.5);
    const size = Math.max(2, 6 - i * 0.6);
    ctx.save();
    ctx.translate(-dist, sway);
    ctx.rotate(Math.PI / 4);
    pxBlock(ctx, -size / 2, -size / 2, size, size, i % 2 ? b : m, 0.55 * (1 - i / 7));
    ctx.restore();
  }

  const columns = 20;
  for (let i = 0; i < columns; i++) {
    const t = i / (columns - 1);
    const x = -15 + i * 1.9;
    const half = Math.sin(Math.pow(t, 0.62) * Math.PI) * 10.5;
    pxBlock(ctx, x, -half, 2, half * 2, k);
    pxBlock(ctx, x + 0.3, -half + 1.2, 1.5, half * 2 - 2.4, t > 0.45 ? b : m);
  }
  pxBlock(ctx, -9, -3.4, 10, 2.4, '#ffffff', 0.55);
  pxBlock(ctx, -4, 3.4, 9, 1.8, d, 0.8);
  pxBlock(ctx, 10, -2.4, 3.4, 4.8, '#ffffff', 0.9);

  for (let i = 0; i < 4; i++) {
    const a = time / 200 + (i / 4) * TAU;
    pxBlock(ctx, Math.cos(a) * 14 - 1, Math.sin(a) * 10 - 1, 2, 2, b, 0.45);
  }
}

/** Arkaner Zauber: pulsierender Kern mit kreisenden Runen und Sternenstaub. */
function drawArcane(ctx: CanvasRenderingContext2D, time: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.arcane;
  const pulse = 1 + Math.sin(time / 140) * 0.07;

  for (let i = 0; i < 6; i++) {
    const a = time / 260 + (i / 6) * TAU;
    const r = 17;
    pxBlock(ctx, Math.cos(a) * r - 2, Math.sin(a) * r - 2, 4, 4, i % 2 ? b : m, 0.85);
  }
  pixelRing(ctx, 0, 0, 23, 3, 1.6, m, 0.28);
  pixelRing(ctx, 0, 0, 28, 4, 1.4, b, 0.16);

  for (let i = 1; i <= 6; i++) {
    const dist = 8 + i * 6;
    const sway = Math.sin(time / 120 - i * 0.6) * (1.5 + i * 0.4);
    const size = Math.max(1.4, 2.8 - i * 0.18);
    pxBlock(ctx, -dist, sway, size, size, b, 0.5 * (1 - i / 7));
  }

  pixelDisc(ctx, 0, 0, 10 * pulse, 2.6, k);
  pixelDisc(ctx, 0, 0, 8 * pulse, 2.6, d);
  pixelDisc(ctx, 0, 0, 5.5 * pulse, 2.6, m);
  pxBlock(ctx, -2, -2, 4, 4, '#ffffff');
}

/** Schattenblitz: dunkler Kern mit Augen und züngelnden Tentakeln. */
function drawShadowBolt(ctx: CanvasRenderingContext2D, time: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.shadow;

  for (let i = 1; i <= 8; i++) {
    const dist = 7 + i * 5.5;
    const sway = Math.sin(time / 130 - i * 0.5) * (1.5 + i * 0.6);
    const size = Math.max(1.6, 5 - i * 0.4);
    pxBlock(ctx, -dist - size / 2, sway - size / 2, size, size, i % 3 === 0 ? m : d, 0.5 * (1 - i / 10));
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + Math.sin(time / 220 + i) * 0.4;
    for (let seg = 0; seg < 3; seg++) {
      const r = 11 + seg * 5;
      const size = 6 - seg * 1.4;
      pxBlock(ctx, Math.cos(a) * r - size / 2, Math.sin(a) * r * 0.9 - size / 2, size, size, seg === 0 ? d : m, 0.55 - seg * 0.12);
    }
  }

  pixelDisc(ctx, 0, 0, 11, 3, k);
  pixelDisc(ctx, 0, 0, 8.6, 3, d);
  pixelDisc(ctx, 0, 0, 5.6, 3, m);
  pxBlock(ctx, -3.6, -1.6, 2.4, 2.4, b, 0.95);
  pxBlock(ctx, 1.4, -1.6, 2.4, 2.4, b, 0.95);
}

/** Heiliger Strahl: Kreuzkern mit Strahlenkranz und Lichtstaub. */
function drawHoly(ctx: CanvasRenderingContext2D, time: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.holy;

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + time / 900;
    const len = i % 2 === 0 ? 22 : 15;
    for (let seg = 0; seg < 4; seg++) {
      const r = 9 + (seg * len) / 4;
      pxBlock(ctx, Math.cos(a) * r - 1.5, Math.sin(a) * r - 1.5, 3, 3, seg === 3 ? b : m, 0.5 - seg * 0.08);
    }
  }

  pixelDisc(ctx, 0, 0, 11, 3, k);
  pixelDisc(ctx, 0, 0, 9, 3, d);
  pixelDisc(ctx, 0, 0, 6.5, 3, m);
  pxBlock(ctx, -1.6, -7, 3.2, 14, b);
  pxBlock(ctx, -7, -1.6, 14, 3.2, b);
  pxBlock(ctx, -1, -1, 2, 2, '#ffffff');

  for (let i = 1; i <= 6; i++) {
    const dist = 9 + i * 5;
    const sway = Math.sin(time / 160 - i * 0.9) * (1 + i * 0.4);
    pxBlock(ctx, -dist, sway, 2.2, 2.2, b, 0.5 * (1 - i / 8));
  }
}

/** Blitz: gezackter Kern mit zuckenden Verästelungen und Funken. */
function drawLightning(ctx: CanvasRenderingContext2D, time: number) {
  const [, , m, b] = ELEMENT_PALETTE.lightning;
  const k = ELEMENT_PALETTE.lightning[0];
  const seed = Math.floor(time / 70);
  const jitter = (n: number) => hash01(seed * 13.7 + n * 3.1) - 0.5;

  for (let i = 0; i <= 12; i++) {
    const x = -16 + i * 2.7;
    const y = (i < 6 ? -1 : 1) * (i % 3 === 0 ? 2 : 1) + jitter(i) * 2.4;
    pxBlock(ctx, x, y - 2.2, 2.8, 4.4, k);
    pxBlock(ctx, x + 0.4, y - 1.6, 2, 3.2, i % 2 ? b : m);
  }

  for (let branch = 0; branch < 2; branch++) {
    const startX = -4 + branch * 8;
    for (let i = 0; i < 4; i++) {
      const bx = startX + i * 2.6;
      const by = (branch ? 1 : -1) * (3 + i * 2.4 + jitter(i + 5) * 1.6);
      pxBlock(ctx, bx, by, 2.2, 2.2, m, 0.8);
    }
  }

  for (let i = 0; i < 4; i++) {
    const a = seed * 0.9 + i * 1.7;
    const r = 12 + hash01(seed + i) * 8;
    pxBlock(ctx, Math.cos(a) * r, Math.sin(a) * r * 0.8, 2, 2, b, 0.55);
  }
}

/** Naturgeschoss: Dorn mit Blattwerk und einer Ranke, die hinterherzieht. */
function drawNature(ctx: CanvasRenderingContext2D, time: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.nature;
  const sway = Math.sin(time / 110) * 2;

  for (let i = 1; i <= 9; i++) {
    const dist = 5 + i * 5;
    const dy = Math.sin(time / 150 - i * 0.55) * (1.5 + i * 0.5);
    pxBlock(ctx, -dist, dy, 3, 3, i % 3 === 0 ? m : d, 0.55 * (1 - i / 10));
    if (i % 2 === 0) pxBlock(ctx, -dist - 1, dy - 5, 3.4, 4.4, m, 0.45);
  }

  for (let i = 0; i < 6; i++) {
    const width = [4, 8, 11, 11, 8, 4][i];
    pxBlock(ctx, -7 + i * 4.4, -width / 2 + sway * 0.2, 4.6, width, i === 2 || i === 3 ? b : m);
  }
  pxBlock(ctx, -7, -4.4, 27, 1.6, k, 0.8);
  pxBlock(ctx, 19, -1.8, 4, 3.6, b);
  pxBlock(ctx, 23, -1, 2.4, 2, '#ffffff');
}

/** Felsbrocken: taumelnder Brocken mit Kratern und Staubschweif. */
function drawBoulder(ctx: CanvasRenderingContext2D, time: number, progress: number) {
  const [k, d, m, b] = ELEMENT_PALETTE.rock;

  for (let i = 1; i <= 5; i++) {
    const dist = 10 + i * 6;
    const sway = Math.sin(time / 200 - i) * (2 + i);
    const size = Math.max(1.6, 4 - i * 0.4);
    pxBlock(ctx, -dist, sway, size, size, d, 0.3 * (1 - i / 6));
  }

  ctx.save();
  ctx.rotate(progress * TAU);
  pixelDisc(ctx, 0, 0, 14, 3, k);
  pixelDisc(ctx, 0, 0, 11.8, 3, d);
  pixelDisc(ctx, -1.5, -1.5, 8.4, 3, m);
  pxBlock(ctx, -6, -3.4, 3.8, 3.4, b, 0.85);
  pxBlock(ctx, 2.4, 1, 3.4, 2.8, k, 0.8);
  pxBlock(ctx, -2.4, 4.4, 2.8, 2.8, b, 0.6);
  ctx.restore();
}

/** Geworfener Dolch: schmale Klinge mit violettem Schattennachzug. */
function drawDagger(ctx: CanvasRenderingContext2D, time: number) {
  const k = '#2a0b38';
  const m = '#c06bff';
  const b = '#ffe8ff';
  for (let i = 1; i <= 7; i++) {
    const dist = 5 + i * 5;
    const size = Math.max(1.4, 4 - i * 0.4);
    pxBlock(ctx, -dist, Math.sin(time / 110 - i) * (1 + i * 0.3), size, size, i % 2 ? m : k, 0.5 * (1 - i / 8));
  }
  pxBlock(ctx, -13, -5, 10, 10, k, 0.8);
  pxBlock(ctx, -12, -4, 8, 8, m, 0.9);
  pxBlock(ctx, -11, -3, 5, 5, b, 0.95);
  pxBlock(ctx, -8, -1.5, 22, 3, k);
  pxBlock(ctx, -7, -1, 20, 2, b);
  pxBlock(ctx, 12, -2, 4, 4, m);
}

/** Geworfene Axt: rotierender Stiel mit breitem Blatt und Feuerfunken. */
function drawAxe(ctx: CanvasRenderingContext2D, time: number, progress: number) {
  ctx.save();
  ctx.rotate(progress * TAU * 2);
  pxBlock(ctx, -2, -14, 4, 30, '#2b0d08', 0.95);
  pxBlock(ctx, -1, -12, 2, 26, '#ffa45c', 0.95);
  pxBlock(ctx, 0, -15, 13, 12, '#2b0d08');
  pxBlock(ctx, 1, -14, 11, 10, '#ff6b5e');
  pxBlock(ctx, 2, -12, 8, 6, '#ffd7c9');
  pxBlock(ctx, -11, 4, 9, 8, '#ff8a4c', 0.8);
  ctx.restore();
  for (let i = 1; i <= 6; i++) {
    pxBlock(ctx, -5 - i * 5, Math.sin(time / 90 + i) * 3, 3, 3, i % 2 ? '#ffa45c' : '#ffe36e', 0.4 * (1 - i / 7));
  }
}

/** Heiliger Hammer: goldener Kopf mit Lichtschweif. */
function drawHammer(ctx: CanvasRenderingContext2D, time: number) {
  for (let i = 1; i <= 7; i++) {
    const dist = 6 + i * 5.5;
    pxBlock(ctx, -dist, Math.sin(time / 130 - i) * (1 + i * 0.35), 3.4, 3.4, i % 2 ? '#ffe9a8' : '#b08a2e', 0.45 * (1 - i / 8));
  }
  pxBlock(ctx, -3, -16, 6, 32, '#5c3410');
  pxBlock(ctx, -2, -14, 4, 28, '#ffe9a8');
  pxBlock(ctx, -13, -14, 26, 14, '#5c3410');
  pxBlock(ctx, -11, -12, 22, 10, '#fff0b0');
  pxBlock(ctx, -7, -9, 14, 4, '#ffffff');
  pxBlock(ctx, 8, -10, 4, 6, '#ffe9a8');
}

/** Speer: lange Klinge mit wehendem Lichtband. */
function drawSpear(ctx: CanvasRenderingContext2D, time: number) {
  for (let i = 1; i <= 9; i++) {
    const dist = 6 + i * 5.5;
    pxBlock(ctx, -dist, Math.sin(time / 150 - i * 0.6) * (1.5 + i * 0.4), 3, 2, i % 2 ? '#ffe9a8' : '#8fd0ff', 0.45 * (1 - i / 10));
  }
  pxBlock(ctx, -18, -1.6, 36, 3.2, '#5c3410');
  pxBlock(ctx, -17, -0.8, 34, 1.6, '#fff0b0');
  for (let i = 0; i < 6; i++) {
    const w = [3, 6, 8, 8, 6, 3][i];
    pxBlock(ctx, 13 + i * 2.4, -w / 2, 2.6, w, i < 3 ? '#ffffff' : '#ffe9a8');
  }
  pxBlock(ctx, 27, -1, 4, 2, '#ffffff');
}

/** Dorn: grüner Stachel mit Blattfeder und Ranke. */
function drawThorn(ctx: CanvasRenderingContext2D, time: number) {
  for (let i = 1; i <= 8; i++) {
    const dist = 5 + i * 5;
    const sway = Math.sin(time / 120 - i * 0.5) * (1 + i * 0.4);
    pxBlock(ctx, -dist, sway, 2.6, 2.6, i % 3 === 0 ? '#8fe06a' : '#2f6b3c', 0.5 * (1 - i / 9));
    if (i % 2 === 0) pxBlock(ctx, -dist - 1, sway - 5, 3.4, 4, '#8fe06a', 0.4);
  }
  pxBlock(ctx, -14, -2, 30, 4, '#2f6b3c');
  pxBlock(ctx, -13, -1, 28, 2, '#c8ff9a');
  pxBlock(ctx, 13, -1, 8, 2, '#8fe06a');
  pxBlock(ctx, 20, 0, 3, 1, '#ffffff');
  for (let i = 0; i < 3; i++) pxBlock(ctx, 4 + i * 5, -5, 2, 3, '#8fe06a', 0.85);
}

/** Geist: leuchtender Kern mit Schweif und aufsteigenden Seelenfunken. */
function drawSpirit(ctx: CanvasRenderingContext2D, time: number) {
  const k = '#0d2a26';
  const m = '#6be8d8';
  const b = '#eafff8';
  for (let i = 1; i <= 10; i++) {
    const dist = 5 + i * 4.6;
    const sway = Math.sin(time / 100 - i * 0.55) * (1.2 + i * 0.5);
    const size = Math.max(1.2, 3.6 - i * 0.25);
    pxBlock(ctx, -dist, sway, size, size, i % 3 === 0 ? b : m, 0.55 * (1 - i / 11));
  }
  pixelDisc(ctx, 0, 0, 10, 2.6, k);
  pixelDisc(ctx, 0, 0, 8, 2.6, m);
  pixelDisc(ctx, -1, -1, 4.6, 2.6, b);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + time / 300;
    pxBlock(ctx, Math.cos(a) * 9 - 1, Math.sin(a) * 7 - 1, 2, 2, b, 0.6);
  }
  pxBlock(ctx, 12, -1.5, 3, 3, '#ffffff', 0.9);
}

/** Stern: vierstrahliger Kern mit glühender Spur. */
function drawStar(ctx: CanvasRenderingContext2D, time: number, progress: number) {
  for (let i = 1; i <= 8; i++) {
    const dist = 5 + i * 5;
    const size = Math.max(1.2, 3.4 - i * 0.25);
    pxBlock(ctx, -dist, Math.sin(time / 120 - i * 0.7) * (1 + i * 0.4), size, size, i % 2 ? '#ffffff' : '#c8a8ff', 0.45 * (1 - i / 9));
  }
  ctx.save();
  ctx.rotate(progress * 2.4);
  const r = 11;
  for (let i = -r; i <= r; i++) {
    const taper = 1 - Math.abs(i) / (r + 1);
    const size = Math.max(2, 5 * taper);
    pxBlock(ctx, i * 1.6 - size / 2, -size / 2, size, size, Math.abs(i) > r - 2 ? '#b08cff' : '#fff8e0');
    pxBlock(ctx, -size / 2, i * 1.6 - size / 2, size, size, Math.abs(i) > r - 2 ? '#b08cff' : '#fff8e0');
  }
  pxBlock(ctx, -2, -2, 4, 4, '#ffffff');
  ctx.restore();
}

/** Seele: Totenkopf aus grüner Flamme mit Irrlichtern. */
function drawSoul(ctx: CanvasRenderingContext2D, time: number) {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + time / 240;
    pxBlock(ctx, Math.cos(a) * 12 - 1.5, Math.sin(a) * 9 - 1.5, 3, 3, '#bff8ef', 0.55);
  }
  pixelDisc(ctx, 0, 0, 10, 2.6, '#0a201c');
  pixelDisc(ctx, 0, -1, 8, 2.6, '#8de06a');
  pxBlock(ctx, -5, -4, 4, 5, '#0a201c');
  pxBlock(ctx, 1, -4, 4, 5, '#0a201c');
  pxBlock(ctx, -4, -3, 2, 2, '#eafff8');
  pxBlock(ctx, 2, -3, 2, 2, '#eafff8');
  pxBlock(ctx, -1, 1, 2, 3, '#0a201c');
  for (let i = 0; i < 3; i++) pxBlock(ctx, -3 + i * 3, 5, 2, 2, '#6be8d8', 0.9);
}

function drawProjectile(ctx: CanvasRenderingContext2D, p: ArenaProjectileView, time: number) {
  if (p.kind === 'prism') {
    drawPrismProjectile(ctx, p);
    return;
  }
  const angle = Math.atan2(p.y1 - p.y0, p.x1 - p.x0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);
  switch (p.kind) {
    case 'arrow':
      drawArrow(ctx, time, false);
      break;
    case 'shadowarrow':
      drawArrow(ctx, time, true);
      break;
    case 'fire':
      drawFireball(ctx, time);
      break;
    case 'ice':
      drawIce(ctx, time);
      break;
    case 'arcane':
      drawArcane(ctx, time);
      break;
    case 'shadow':
      drawShadowBolt(ctx, time);
      break;
    case 'holy':
      drawHoly(ctx, time);
      break;
    case 'lightning':
      drawLightning(ctx, time);
      break;
    case 'nature':
      drawNature(ctx, time);
      break;
    case 'rock':
      drawBoulder(ctx, time, p.progress);
      break;
    case 'dagger':
      drawDagger(ctx, time);
      break;
    case 'axe':
      drawAxe(ctx, time, p.progress);
      break;
    case 'hammer':
      drawHammer(ctx, time);
      break;
    case 'spear':
      drawSpear(ctx, time);
      break;
    case 'thorn':
      drawThorn(ctx, time);
      break;
    case 'spirit':
      drawSpirit(ctx, time);
      break;
    case 'star':
      drawStar(ctx, time, p.progress);
      break;
    case 'soul':
      drawSoul(ctx, time);
      break;
  }
  ctx.restore();
}

/* ------------------------ Ultimaten (je Klasse) ------------------------ */

/**
 * Jede Klasse hat ihre eigene Ultimate-Inszenierung. Alle Formen bestehen aus
 * gesetzten Blöcken (dieselbe Bildsprache wie Figuren und Projektile), laufen
 * 1,3 s und werden hinter den Figuren gezeichnet, damit sie als Aura wirken.
 * Maßstab: Figur 90–102 px, Arena 1000 × 560 – die Motive bleiben unter ~190 px,
 * damit sie zwischen den Einheiten lesbar sind.
 *
 *   Krieger   – Bollwerk: Bodenrisse, Schildwall, großes Lichtschwert
 *   Berserker – Blutorkan: Klingenwirbel, fliegende Äxte, Blutspritzer
 *   Paladin   – Heilige Aura: Lichtsäulen, Schildglyphe, Funken
 *   Magier    – Sternenfall: Sternenkreis, fallende Kometen mit Einschlägen
 *   Beschwörer– Seelenheer: Seelenportal, Knochenhände, Totenkopf, Irrlichter
 *   Assassine – Schattentanz: vier Schattendurchläufe mit Kreuzhieben
 *   Waldläufer– Naturzorn: Pfeilhagel, Ranken, Blätter
 *   Heiler    – Morgenlicht: Sonnenaufgang, Strahlenkranz, Federn
 */

const ULT_MS = LEGACY_ULT_MS;
/** Auftaktblitz einer klassischen Ultimate ohne Bühne. */
const LEGACY_ULT_FLASH_ALPHA = 0.12;
const LEGACY_ULT_FLASH_T = 0.14;

const ULT_STYLE: Record<ClassId, UltStyle> = {
  warrior: { edge: '#1d1608', dark: '#8a6a1e', mid: '#ffcf72', light: '#fff8e4', accent: '#9fd8ff' },
  berserker: { edge: '#1d0507', dark: '#7d1420', mid: '#ff5b4a', light: '#ffd7c9', accent: '#ffb03c' },
  paladin: { edge: '#241d06', dark: '#a8842e', mid: '#ffe08a', light: '#fff3c4', accent: '#d8f0ff' },
  mage: { edge: '#0f0a24', dark: '#3f2f8a', mid: '#a9a6ff', light: '#ffffff', accent: '#7fd8ff' },
  summoner: { edge: '#0d0616', dark: '#3f2260', mid: '#a86bff', light: '#d8ffe8', accent: '#6be8d8' },
  assassin: { edge: '#12060f', dark: '#4d1730', mid: '#e8596f', light: '#f0dcff', accent: '#c07bff' },
  ranger: { edge: '#081708', dark: '#2f6b34', mid: '#8ce08a', light: '#f0ffe0', accent: '#ffd76a' },
  healer: { edge: '#241a06', dark: '#b08a2e', mid: '#ffcf6a', light: '#fff0b0', accent: '#a8ffb0' },
};

/** Element-Fallback, falls eine Ultimate ohne Klassenbezug gezeichnet wird. */
const ULT_BY_ELEMENT: Record<string, ClassId> = {
  holy: 'paladin',
  arcane: 'mage',
  shadow: 'summoner',
  nature: 'ranger',
  fire: 'berserker',
  physical: 'warrior',
};

function ultClassFor(fx: ArenaFx): ClassId {
  return fx.classId ?? ULT_BY_ELEMENT[fx.element ?? ''] ?? 'mage';
}

/** Krieger – Bollwerk: Bodenrisse, Schildwall und ein Schwert aus Licht. */
function ultWarrior(ctx: CanvasRenderingContext2D, cx: number, gy: number, t: number, s: UltStyle) {
  const fade = Math.min(1, (1 - t) * 1.5);
  const grow = Math.min(1, t * 2.4);

  // Zentrale Ikone: Schild mit aufgerichtetem Schwert. Der obere Rand wird
  // von der Kantenkorrektur in `drawUltimateFx` abgefangen.
  const iconY = gy - 118;
  const reveal = Math.min(1, t * 4);
  const glow = 0.9 * reveal * Math.max(0, 1 - t * 0.9);
  ultGlyph(ctx, cx, iconY + 12, 34, s, glow * 0.45, false, 6);
  ultGlyph(ctx, cx, iconY + 12, 34, s, glow, true, 6);
  // Klinge mit Spitze, goldener Parierstange und Knauf
  pxBlock(ctx, cx - 6, iconY - 62, 12, 58, s.edge, glow);
  pxBlock(ctx, cx - 4, iconY - 60, 8, 54, s.mid, glow);
  pxBlock(ctx, cx - 2, iconY - 58, 4, 50, s.light, glow);
  pxBlock(ctx, cx - 3, iconY - 69, 6, 8, s.light, glow);
  pxBlock(ctx, cx - 18, iconY - 6, 36, 7, s.accent, glow);
  pxBlock(ctx, cx - 5, iconY + 1, 10, 12, s.dark, glow);
  pxBlock(ctx, cx - 7, iconY + 13, 14, 7, s.mid, glow);

  // Risse im Boden
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.24;
    const len = 24 + grow * 56;
    ultBolt(ctx, cx + Math.cos(a) * 12, gy + Math.sin(a) * 5, cx + Math.cos(a) * len, gy + Math.sin(a) * len * 0.34, i * 9 + 3, s.dark, 0.55 * fade, 6);
  }
  ultRing(ctx, cx, gy, 30 + grow * 44, 11 + grow * 17, 6, s.mid, 0.5 * fade, 2);
  ultRing(ctx, cx, gy, 18 + grow * 26, 7 + grow * 10, 5, s.light, 0.45 * fade, 1);

  // Schildwall: sieben Platten im Halbkreis über dem Wirker
  const R = 56 + grow * 8;
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + 0.22 + (i / 6) * (Math.PI - 0.44);
    const x = cx + Math.cos(a) * R;
    const y = gy - 8 + Math.sin(a) * R * 1.02;
    const alpha = 0.75 * Math.max(0, 1 - t * 1.05);
    pxBlock(ctx, x - 7, y - 8, 14, 17, s.edge, alpha);
    pxBlock(ctx, x - 5, y - 6, 10, 13, s.mid, alpha);
    pxBlock(ctx, x - 2.5, y - 3.5, 5, 7, s.light, alpha);
    pxBlock(ctx, x - 5, y + 7, 10, 2.5, s.dark, alpha);
  }

  // Aufsteigende Schildsplitter
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t * 1.4;
    ultGlyph(ctx, cx + Math.cos(a) * 40, gy - 44 + Math.sin(a) * 16 - t * 26, 9, s, 0.55 * fade, false, 4);
  }
}

/** Berserker – Blutorkan: Klingenwirbel, fliegende Äxte, Blut und Staub. */
function ultBerserker(ctx: CanvasRenderingContext2D, cx: number, gy: number, t: number, s: UltStyle) {
  const fade = Math.min(1, (1 - t) * 1.5);
  const spin = t * 11;

  // Zentrale Ikone: zwei gekreuzte Äxte, die gegeneinander schwingen
  const reveal = Math.min(1, t * 4);
  const glow = 0.9 * reveal * Math.max(0, 1 - t * 0.85);
  ctx.save();
  ctx.translate(cx, gy - 120 + Math.sin(t * 6) * 3);
  for (const dir of [-1, 1] as const) {
    ctx.save();
    ctx.rotate(dir * 0.62 + Math.sin(t * 5 + dir) * 0.08);
    pxBlock(ctx, -3, -38, 6, 76, s.edge, glow);
    pxBlock(ctx, -1.5, -36, 3, 72, s.mid, glow);
    pxBlock(ctx, dir > 0 ? -4 : -24, -46, 28, 18, s.edge, glow);
    pxBlock(ctx, dir > 0 ? -2 : -22, -44, 24, 14, s.mid, glow);
    pxBlock(ctx, dir > 0 ? 4 : -16, -42, 12, 10, s.light, glow * 0.95);
    ctx.restore();
  }
  ctx.restore();

  ultRing(ctx, cx, gy, 26 + t * 48, 9 + t * 18, 6, s.dark, 0.65 * fade, 2);

  // Wirbel: drei Spiralarme aus gröberen Blöcken
  for (let arm = 0; arm < 3; arm++) {
    for (let k = 0; k < 18; k++) {
      const r = 20 + k * 3.6;
      const a = spin + (arm / 3) * TAU + r * 0.03;
      const size = Math.max(4, 9 - k * 0.25);
      const x = cx + Math.cos(a) * r;
      const y = gy - 44 + Math.sin(a) * r * 0.66;
      pxBlock(ctx, x - size / 2, y - size / 2, size, size, k % 4 === 0 ? s.light : k % 2 ? s.mid : s.dark, 0.8 * fade * (1 - k / 24));
    }
  }

  // Zwei Äxte im Kreis
  for (let ax = 0; ax < 2; ax++) {
    const a = spin * 1.15 + ax * Math.PI;
    const x = cx + Math.cos(a) * 66;
    const y = gy - 48 + Math.sin(a) * 36;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + Math.PI / 2);
    pxBlock(ctx, -2, -2, 4, 26, s.edge, 0.9 * fade);
    pxBlock(ctx, -1, -1, 2, 23, s.mid, 0.95 * fade);
    pxBlock(ctx, -9, -9, 18, 11, s.edge, 0.9 * fade);
    pxBlock(ctx, -7, -7, 14, 7, s.mid, 0.95 * fade);
    pxBlock(ctx, 3, -7, 4, 7, s.light, 0.95 * fade);
    ctx.restore();
  }

  // Blutstropfen. Der Schwarm fliegt gebremst nach außen und bleibt so im
  // Rahmen der Inszenierung (Radius ≤ 86, Fall ≤ 46 unter dem Boden), damit
  // die Kantenkorrektur ihn an der Arena-Kante vollständig fassen kann.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + hash01(i) * 0.8;
    const r = 26 + (1 - (1 - t) * (1 - t)) * (52 + hash01(i + 4) * 8);
    const drop = t * t * 60;
    pxBlock(ctx, cx + Math.cos(a) * r - 2, gy - 40 + Math.sin(a) * r * 0.3 + drop, 4, 5, i % 3 === 0 ? s.light : s.mid, 0.85 * fade);
  }

  // Aufgewirbelter Staub
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    pxBlock(ctx, cx + Math.cos(a) * (28 + t * 48) - 3, gy + Math.sin(a) * 12 - t * 6, 6, 6, s.dark, 0.45 * fade);
  }
}

/** Paladin – Heilige Aura: Lichtsäulen, Schildglyphe, aufsteigende Funken. */
function ultPaladin(ctx: CanvasRenderingContext2D, cx: number, gy: number, t: number, s: UltStyle) {
  const fade = Math.min(1, (1 - t) * 1.5);

  // Zentrale Ikone: geflügeltes Schild
  const iconY = gy - 124;
  const reveal = Math.min(1, t * 3.4);
  const glow = 0.85 * reveal * Math.max(0, 1 - t * 0.9);
  for (const dir of [-1, 1] as const) {
    for (let k = 0; k < 3; k++) {
      pxBlock(ctx, cx + dir * (30 + k * 9) - 4.5, iconY + 6 - k * 9, 9, 5, s.light, glow * (0.85 - k * 0.2));
      pxBlock(ctx, cx + dir * (26 + k * 9) - 3, iconY + 10 - k * 9, 6, 3, s.mid, glow * (0.7 - k * 0.15));
    }
  }
  ultGlyph(ctx, cx, iconY, 28, s, glow * 0.35, false, 6);
  ultGlyph(ctx, cx, iconY, 28, s, glow, true, 6);
  ultGlyph(ctx, cx, iconY, 12, s, glow * 0.8, false, 6);

  ultRing(ctx, cx, gy, 30 + t * 46, 11 + t * 17, 6, s.mid, 0.65 * fade, 2);
  ultRing(ctx, cx, gy, 20 + t * 26, 7 + t * 10, 5, s.light, 0.45 * fade, 1);

  // Drei Lichtsäulen fahren herab
  for (let i = -1; i <= 1; i++) {
    const x = cx + i * 42;
    const drop = Math.min(1, t * 3.0 + i * 0.05);
    const height = 130 * drop;
    const rows = Math.round(height / 8);
    for (let k = 0; k < rows; k++) {
      const y = gy - 36 - k * 8;
      ctx.globalAlpha = Math.min(1, 0.85 * fade * (1 - k / (rows + 14)));
      ctx.fillStyle = s.mid;
      ctx.fillRect(x - 7, y, 14, 8);
      ctx.fillStyle = s.light;
      ctx.fillRect(x - 3, y, 6, 8);
    }
    ctx.globalAlpha = 1;
    ultRing(ctx, x, gy, 16 + t * 18, 6 + t * 7, 6, s.light, 0.5 * fade, 1);
  }

  // Schildglyphe über dem Wirker
  const glyphY = gy - 88 - t * 16;
  ctx.save();
  ctx.translate(cx, glyphY);
  ctx.rotate(t * 0.7);
  ultGlyph(ctx, 0, 0, 30, s, 0.8 * fade, true, 5);
  ultGlyph(ctx, 0, 0, 15, s, 0.6 * fade, false, 5);
  ctx.restore();

  // Funken und Kreuze
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + t * 0.6;
    const r = 34 + Math.sin(t * 5 + i) * 8;
    const x = cx + Math.cos(a) * r;
    const y = gy - 48 + Math.sin(a) * 22 - t * (34 + (i % 3) * 14);
    if (i % 2 === 0) {
      pxBlock(ctx, x - 1, y - 5, 2, 10, s.light, 0.75 * fade);
      pxBlock(ctx, x - 5, y - 1, 10, 2, s.light, 0.75 * fade);
    } else {
      pxBlock(ctx, x - 2, y - 2, 4, 4, s.accent, 0.65 * fade);
    }
  }
}

/** Magier – Sternenfall: Sternenkreis und einschlagende Kometen. */
function ultMage(
  ctx: CanvasRenderingContext2D,
  cx: number,
  gy: number,
  t: number,
  s: UltStyle,
  aim: { x: number; y: number } | null,
) {
  const fade = Math.min(1, (1 - t) * 1.5);

  // Zentrale Ikone: arkane Sonne aus Stern und Ringen
  const iconY = gy - 126;
  const reveal = Math.min(1, t * 3.2);
  const glow = 0.9 * reveal * Math.max(0, 1 - t * 0.85);
  pixelRing(ctx, cx, iconY, 46 + t * 10, 4, 1.6, s.mid, glow * 0.5);
  pixelRing(ctx, cx, iconY, 34 + t * 6, 4, 1.4, s.dark, glow * 0.45);
  ultStar(ctx, cx, iconY, 34, s, glow, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + t * 1.6;
    ultGlyph(ctx, cx + Math.cos(a) * (50 + t * 8), iconY + Math.sin(a) * (34 + t * 5), 8, s, glow * 0.7, false, 5);
  }

  // Sternenkreis am Boden
  ultRing(ctx, cx, gy, 34 + t * 18, 12 + t * 7, 5, s.accent, 0.7 * fade, 2);
  ultRing(ctx, cx, gy, 46 + t * 20, 16 + t * 7, 5, s.dark, 0.4 * fade, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 2.2;
    ultGlyph(ctx, cx + Math.cos(a) * (50 + t * 22), gy + Math.sin(a) * (19 + t * 8), 7, s, 0.6 * fade, false, 4);
  }

  // Fünf Kometen fallen auf die Gegnerlinie, nicht auf den Wirker. Ein echtes
  // Ziel kommt bereits aus dem Kampf und wird nicht erneut beschnitten – sonst
  // würde die Kantenkorrektur den Einschlag neben das Ziel schieben.
  const landX = aim ? aim.x : Math.max(90, Math.min(ARENA_WIDTH - 90, cx + 130));
  const landY = aim ? aim.y : gy;
  const approach = Math.sign(landX - cx) || 1;
  for (let i = 0; i < 5; i++) {
    const delay = i * 0.1;
    const u = Math.max(0, Math.min(1, (t - delay) / 0.42));
    if (u <= 0) continue;
    const tx = Math.max(40, Math.min(ARENA_WIDTH - 40, landX + (i - 2) * 26));
    const ty = landY - 44 + (i % 2) * 10;
    const sx = tx - approach * (74 + (i % 3) * 12);
    const sy = -40;
    const x = sx + (tx - sx) * u;
    const y = sy + (ty - sy) * u;
    if (u < 1) {
      for (let k = 1; k <= 6; k++) {
        const p = u - k * 0.03;
        if (p <= 0) break;
        const px = sx + (tx - sx) * p;
        const py = sy + (ty - sy) * p;
        const size = Math.max(3, 7 - k);
        pxBlock(ctx, px - size / 2, py - size / 2, size, size, k < 2 ? s.light : s.mid, 0.7 * (1 - k / 8));
      }
      ultStar(ctx, x, y, 9, s, 0.95 * fade, 4);
    } else {
      const impact = Math.min(1, (t - delay - 0.42) / 0.35);
      ultRing(ctx, tx, ty, 8 + impact * 24, 4 + impact * 10, 5, s.light, 0.65 * (1 - impact), 1);
      ultStar(ctx, tx, ty - 4, 10 - impact * 5, s, 0.9 * (1 - impact), 4);
    }
  }

  // Arkane Funken
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + t * 1.8;
    const r = 24 + t * 58 + hash01(i) * 10;
    pxBlock(ctx, cx + Math.cos(a) * r - 2, gy - 42 + Math.sin(a) * r * 0.55 - t * 20, 4, 4, i % 3 === 0 ? s.light : s.mid, 0.6 * fade);
  }
}

/** Beschwörer – Seelenheer: Portal, Knochenhände, Schädel, Irrlichter. */
function ultSummoner(ctx: CanvasRenderingContext2D, cx: number, gy: number, t: number, s: UltStyle) {
  const fade = Math.min(1, (1 - t) * 1.5);
  const open = Math.min(1, t * 2.6);

  // Seelenportal
  ultFill(ctx, cx, gy, 18 + open * 52, 7 + open * 19, 7, s.edge, 0.6 * fade);
  ultRing(ctx, cx, gy, 20 + open * 50, 8 + open * 19, 6, s.mid, 0.75 * fade, 2);
  ultRing(ctx, cx, gy, 12 + open * 30, 5 + open * 11, 5, s.accent, 0.65 * fade, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU - t * 2.4;
    ultGlyph(ctx, cx + Math.cos(a) * (24 + open * 46), gy + Math.sin(a) * (10 + open * 17), 7, s, 0.6 * fade, false, 4);
  }

  // Knochenhände recken sich aus dem Boden
  for (let i = 0; i < 4; i++) {
    const phase = Math.max(0, Math.min(1, (t - i * 0.09) / 0.4));
    if (phase <= 0) continue;
    const sink = t > 0.72 ? (t - 0.72) / 0.28 : 0;
    const hx = cx - 42 + i * 28;
    const rise = phase * 26 - sink * 30;
    const hy = gy - rise;
    pxBlock(ctx, hx - 5, hy - 9, 10, 10, s.edge, 0.9 * fade);
    pxBlock(ctx, hx - 3.5, hy - 7.5, 7, 7, s.light, 0.85 * fade);
    for (let f = 0; f < 3; f++) pxBlock(ctx, hx - 4 + f * 3, hy - 15, 2.5, 7, s.light, 0.85 * fade);
  }

  // Totenkopf als zentrale Ikone
  const skullY = gy - 126 - Math.min(1, t * 2) * 8;
  const skullAlpha = 0.85 * fade;
  pixelDisc(ctx, cx, skullY, 30, 6, s.edge, skullAlpha * 0.9);
  pixelDisc(ctx, cx, skullY, 24, 6, s.dark, skullAlpha);
  pxBlock(ctx, cx - 14, skullY - 7, 10, 13, '#0a0510', skullAlpha);
  pxBlock(ctx, cx + 4, skullY - 7, 10, 13, '#0a0510', skullAlpha);
  pxBlock(ctx, cx - 11, skullY - 4, 4, 5, s.accent, skullAlpha);
  pxBlock(ctx, cx + 7, skullY - 4, 4, 5, s.accent, skullAlpha);
  pxBlock(ctx, cx - 2, skullY + 6, 4, 5, '#0a0510', skullAlpha);
  for (let i = 0; i < 5; i++) pxBlock(ctx, cx - 12 + i * 5.2, skullY + 15, 4, 7, s.dark, skullAlpha);

  // Irrlichter
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 1.1;
    const r = 24 + Math.sin(t * 4 + i) * 10;
    const x = cx + Math.cos(a) * r;
    const y = gy - 28 - t * (54 + (i % 4) * 16) + Math.sin(t * 6 + i) * 5;
    pxBlock(ctx, x - 2, y - 2, 5, 5, s.accent, 0.8 * fade);
    pxBlock(ctx, x - 1, y + 3, 3, 3, s.mid, 0.5 * fade);
  }
}

/** Assassine – Schattentanz: vier Schattendurchläufe mit Kreuzhieben. */
function ultAssassin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  gy: number,
  t: number,
  s: UltStyle,
  aim: { x: number; y: number } | null,
) {
  const fade = Math.min(1, (1 - t) * 1.5);

  // Zentrale Ikone: gekreuzte Klingen
  const iconY = gy - 120;
  const reveal = Math.min(1, t * 4);
  const glow = 0.9 * reveal * Math.max(0, 1 - t * 0.9);
  for (const dir of [-1, 1] as const) {
    for (let k = -6; k <= 6; k++) {
      const size = Math.abs(k) > 4 ? 5 : 7;
      pxBlock(ctx, cx + dir * k * 5 - size / 2, iconY + k * 5 - size / 2, size, size, Math.abs(k) > 4 ? s.dark : k === 0 ? s.light : s.mid, glow);
    }
    pxBlock(ctx, cx + dir * 30 - 9, iconY + 26, 18, 5, s.edge, glow);
    pxBlock(ctx, cx + dir * 34 - 3.5, iconY + 30, 7, 14, s.dark, glow);
  }

  // Vier Durchläufe – alle in Richtung des markierten Ziels
  const dir = aim ? Math.sign(aim.x - cx) || 1 : 1;
  const reach = aim ? Math.max(60, Math.min(150, Math.abs(aim.x - cx))) : 96;
  for (let i = 0; i < 4; i++) {
    const local = Math.max(0, Math.min(1, (t - i * 0.07) / 0.34));
    if (local <= 0) continue;
    const y = gy - 32 - (i % 3) * 14;
    const travel = reach * local;
    const alpha = 0.75 * (1 - Math.max(0, local - 0.55) / 0.45);
    for (let k = 0; k < 7; k++) {
      const x = cx + dir * (travel - k * 7);
      const size = Math.max(4, 9 - k);
      pxBlock(ctx, x - size / 2, y - size / 2, size, size, k < 2 ? s.light : s.mid, alpha);
    }
    // Kreuzhieb am Ende
    const ex = cx + dir * (travel + 8);
    for (let k = -3; k <= 3; k++) {
      pxBlock(ctx, ex + k * 6, y - 4 + k * 4, 6, 5, s.light, 0.95 * alpha);
      pxBlock(ctx, ex - k * 6, y - 4 + k * 4, 6, 5, s.light, 0.95 * alpha);
    }
  }

  // Klingenfächer aus der Mitte
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 2.6;
    const r0 = 14 + t * 22;
    const r1 = 28 + t * 58;
    ultBolt(ctx, cx + Math.cos(a) * r0, gy - 42 + Math.sin(a) * r0 * 0.8, cx + Math.cos(a) * r1, gy - 42 + Math.sin(a) * r1 * 0.8, i * 5 + 1, i % 2 ? s.mid : s.light, 0.7 * fade, 4);
  }

  // Schattenrauch
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 0.9;
    const r = 22 + t * 48;
    pxBlock(ctx, cx + Math.cos(a) * r - 4, gy + Math.sin(a) * r * 0.3 - t * 20, 8, 8, s.edge, 0.45 * fade);
  }
}

/** Waldläufer – Naturzorn: Pfeilhagel, Ranken und wirbelnde Blätter. */
function ultRanger(
  ctx: CanvasRenderingContext2D,
  cx: number,
  gy: number,
  t: number,
  s: UltStyle,
  aim: { x: number; y: number } | null,
) {
  const fade = Math.min(1, (1 - t) * 1.5);

  // Zentrale Ikone: großer Pfeil mit Blattfeder
  const iconY = gy - 122;
  const reveal = Math.min(1, t * 3.6);
  const glow = 0.9 * reveal * Math.max(0, 1 - t * 0.85);
  ctx.save();
  ctx.translate(cx, iconY);
  ctx.rotate(0.6);
  pxBlock(ctx, -3, -44, 6, 74, s.edge, glow);
  pxBlock(ctx, -1.5, -42, 3, 70, s.mid, glow);
  pxBlock(ctx, -11, 28, 22, 9, s.edge, glow);
  pxBlock(ctx, -9, 30, 18, 5, s.light, glow);
  pxBlock(ctx, -16, -50, 11, 8, s.mid, glow);
  pxBlock(ctx, 5, -50, 11, 8, s.mid, glow);
  pxBlock(ctx, -13, -46, 7, 5, s.light, glow);
  pxBlock(ctx, 6, -46, 7, 5, s.light, glow);
  ctx.restore();

  ultRing(ctx, cx, gy, 26 + t * 46, 9 + t * 17, 6, s.mid, 0.6 * fade, 2);

  // Pfeilhagel auf die Gegnerlinie; ein echtes Ziel bleibt exakt, damit die
  // Kantenkorrektur den Einschlag nicht verschiebt.
  const landX = aim ? aim.x : Math.max(100, Math.min(ARENA_WIDTH - 100, cx + 130));
  const landY = aim ? aim.y : gy;
  const approach = Math.sign(landX - cx) || 1;
  for (let i = 0; i < 8; i++) {
    const delay = i * 0.07;
    const u = Math.max(0, Math.min(1, (t - delay) / 0.3));
    if (u <= 0) continue;
    const tx = Math.max(40, Math.min(ARENA_WIDTH - 40, landX - 84 + i * 24));
    const ty = landY - 16 + (i % 3) * 10;
    const sx = tx - approach * 54;
    const sy = -30;
    const x = sx + (tx - sx) * u;
    const y = sy + (ty - sy) * u;
    if (u < 1) {
      for (let k = 0; k < 5; k++) {
        const p = Math.max(0, u - k * 0.06);
        pxBlock(ctx, sx + (tx - sx) * p, sy + (ty - sy) * p, 3, 3, k < 2 ? s.light : s.mid, 0.65 * (1 - k / 6));
      }
      pxBlock(ctx, x, y - 3, 3, 9, s.edge, 0.9 * fade);
      pxBlock(ctx, x + 1, y - 2, 2, 7, s.mid, 0.95 * fade);
    } else {
      const hit = Math.min(1, (t - delay - 0.3) / 0.3);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + i;
        pxBlock(ctx, tx + Math.cos(a) * hit * 14 - 2, ty + Math.sin(a) * hit * 8 - 2, 4, 3, s.mid, 0.8 * (1 - hit));
      }
    }
  }

  // Ranken wachsen aus dem Boden
  for (let i = 0; i < 3; i++) {
    const bx = cx - 34 + i * 34;
    const height = 20 + Math.min(1, t * 2.4) * (24 + i * 6);
    for (let k = 0; k < height; k += 5) {
      const x = bx + Math.sin(k * 0.14 + t * 3 + i) * 5;
      pxBlock(ctx, x - 1.5, gy - k, 3.5, 5, s.dark, 0.8 * fade);
      if (k % 15 < 5) pxBlock(ctx, x - 6, gy - k - 1, 5, 3, s.mid, 0.8 * fade);
    }
  }

  // Wirbelnde Blätter
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + t * 2.4;
    const r = 26 + t * 50 + (i % 3) * 7;
    const x = cx + Math.cos(a) * r;
    const y = gy - 42 + Math.sin(a) * r * 0.5 - t * 14;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + t * 4);
    pxBlock(ctx, -2, -4, 5, 9, i % 2 ? s.mid : s.light, 0.7 * fade);
    ctx.restore();
  }
}

/** Heiler – Morgenlicht: Sonnenaufgang, Strahlenkranz, Federn und Lichtstaub. */
function ultHealer(ctx: CanvasRenderingContext2D, cx: number, gy: number, t: number, s: UltStyle) {
  const fade = Math.min(1, (1 - t) * 1.5);
  const rise = Math.min(1, t * 2.2);
  const sunY = gy - 124 + (1 - rise) * 18;

  // Sonnenscheibe hinter dem Wirker. Etwas kompakter als früher, damit die
  // Figur bei 102 px nicht in der eigenen Aura verschwindet.
  pixelDisc(ctx, cx, sunY, 30 + rise * 6, 6, s.dark, 0.5 * fade);
  pixelDisc(ctx, cx, sunY, 23 + rise * 5, 6, s.mid, 0.7 * fade);
  pixelDisc(ctx, cx, sunY, 13 + rise * 3, 5, s.light, 0.85 * fade);
  pixelRing(ctx, cx, sunY, 38 + rise * 7, 5, 1.6, s.mid, 0.45 * fade);

  // Strahlenkranz
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + t * 0.5;
    const inner = 30 + rise * 8;
    const outer = inner + (i % 2 === 0 ? 34 : 20);
    ultBolt(ctx, cx + Math.cos(a) * inner, sunY + Math.sin(a) * inner, cx + Math.cos(a) * outer, sunY + Math.sin(a) * outer, i * 7, i % 2 ? s.mid : s.light, 0.6 * fade, 5);
  }

  // Warme Bodenwellen
  ultRing(ctx, cx, gy, 26 + t * 48, 9 + t * 18, 6, s.mid, 0.65 * fade, 2);
  ultRing(ctx, cx, gy, 15 + t * 26, 5 + t * 10, 5, s.light, 0.5 * fade, 1);

  // Federn schweben herab
  for (let i = 0; i < 5; i++) {
    const startX = cx - 48 + i * 24;
    const sway = Math.sin(t * 5 + i * 1.7) * 8;
    const y = gy - 108 + t * (72 + (i % 3) * 20);
    const x = startX + sway;
    pxBlock(ctx, x - 2, y - 5, 4, 10, s.light, 0.6 * fade);
    pxBlock(ctx, x - 5, y - 2, 4, 4, s.mid, 0.6 * fade);
    pxBlock(ctx, x + 2, y - 2, 4, 4, s.mid, 0.6 * fade);
  }

  // Aufsteigender Lichtstaub
  for (let i = 0; i < 9; i++) {
    const a = hash01(i * 3.1) * TAU;
    const r = 12 + hash01(i * 7.7) * 42;
    const x = cx + Math.cos(a) * r;
    const y = gy - 6 - ((t * (74 + hash01(i) * 42) + hash01(i + 2) * 70) % 118);
    pxBlock(ctx, x - 1.5, y - 1.5, 3, 3, i % 3 === 0 ? s.accent : s.light, 0.58 * fade);
  }
}

/** Zeichenfunktion je Klasse – dieselbe Zuordnung wie `ULT_STYLE`. */
const ULT_DRAW: Record<
  ClassId,
  (
    ctx: CanvasRenderingContext2D,
    cx: number,
    gy: number,
    t: number,
    s: UltStyle,
    aim: { x: number; y: number } | null,
  ) => void
> = {
  warrior: ultWarrior,
  berserker: ultBerserker,
  paladin: ultPaladin,
  mage: ultMage,
  summoner: ultSummoner,
  assassin: ultAssassin,
  ranger: ultRanger,
  healer: ultHealer,
};

/** Einheitliche Renderoptionen für Ultimate- und übrige FX-Pfade. */
interface FxRenderOptions extends StageRenderOptions {
  fxOnly?: boolean;
  /** 0..1 – gemeinsames Leuchtbudget der Pixel-Einschläge. */
  impactScale?: number;
}

/**
 * Ultimate-Effekt: je Klasse eine eigene Inszenierung. Kurzer Farbblitz als
 * Auftakt, danach die klassenspezifische Figur (siehe Funktionen oben).
 */
function drawUltimateFx(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  options: FxRenderOptions = {},
) {
  const {
    fxOnly = false,
    reducedMotion = false,
    flashScale = 1,
    tintScale = 1,
    screenTimeScale = 1,
    artScale = 1,
  } = options;
  const spec = vfxFor(fx.abilityId);
  if (spec?.stage) {
    drawStageFx(ctx, fx, spec, fxOnly, {
      reducedMotion,
      flashScale,
      tintScale,
      screenTimeScale,
      artScale,
    });
    return;
  }
  const t = Math.min(1, fx.age / ULT_MS);
  const key = ultClassFor(fx);
  const style = ULT_STYLE[key];
  const cx = fx.x;
  const gy = fx.y + 4;

  ctx.save();
  if (!fxOnly && !reducedMotion && t < LEGACY_ULT_FLASH_T) {
    ctx.globalAlpha = LEGACY_ULT_FLASH_ALPHA * (1 - t / LEGACY_ULT_FLASH_T) * flashScale;
    ctx.fillStyle = style.mid;
    ctx.fillRect(-800, -700, 2600, 2000);
  }

  // Kantenkorrektur: Steht der Wirker dicht an der Arena-Kante, rückt die
  // Inszenierung ein paar Pixel zur Mitte und wird – nur so weit nötig –
  // gestaucht, statt an der Kante abgeschnitten zu werden. Der Boden bleibt
  // vertikaler Ankerpunkt; so ist die Ikone auch in der obersten Reihe
  // vollständig sichtbar. Dort rückt sie zwangsläufig näher an Figur und
  // Lebensbalken – der bewusste Preis dafür, dass nichts oben abgeschnitten
  // wird. Der Wirker wird als Figur danach ungestaucht davor gezeichnet.
  const fit = fitUltimate(cx, gy, key);

  // Zielpunkt für Ultimaten, die auf die Gegnerlinie wirken (Sternenfall,
  // Naturzorn, Schattentanz). Ohne Ziel bleiben sie beim Wirker. Der Punkt
  // wird gegen die Stauchung gerechnet, damit der Einschlag exakt am Gegner
  // bleibt.
  const aim =
    fx.toX != null || fx.toY != null
      ? ultimateAim(fx.toX ?? cx, fx.toY ?? gy, cx, gy, fit)
      : null;

  ctx.translate(fit.x, gy);
  ctx.scale(fit.sx, fit.sy);
  ctx.translate(-cx, -gy);
  ULT_DRAW[key](ctx, cx, gy, t, style, aim);

  // Stufen-Aufwertung: höhere Entwicklungen legen zusätzliche Ringe, Strahlen
  // und (ab Stufe 4) Flügel um die klasseneigene Inszenierung.
  const tier = Math.max(1, Math.min(4, fx.tier ?? 1));
  const fade = Math.max(0, 1 - t * 1.15);
  for (let i = 2; i <= tier; i++) {
    ultRing(ctx, cx, gy, 44 + i * 10 + t * 18, 15 + i * 3 + t * 6, 5, i % 2 ? style.accent : style.mid, 0.28 * fade, 1);
  }
  if (tier >= 2) {
    // Schon Stufe 2 bekommt eine sichtbare zweite Ebene: Funkenkranz und
    // vier kurze Strahlen, die sich mit der Stufe weiter öffnen.
    const n = 10 + tier * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t * 0.8;
      const r = 34 + t * (30 + tier * 6);
      pxBlock(ctx, cx + Math.cos(a) * r - 2, gy - 34 + Math.sin(a) * r * 0.6 - 2, 4, 4, i % 3 === 0 ? style.light : style.accent, 0.45 * fade);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      for (let q = 1; q <= 3; q++) {
        const r = 18 + q * 10 + t * 14;
        pxBlock(ctx, cx + Math.cos(a) * r - 1.5, gy - 30 + Math.sin(a) * r * 0.55 - 1.5, 3, 3, style.light, 0.3 * fade);
      }
    }
  }
  if (tier >= 3) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * 0.5;
      const inner = 34;
      const outer = 56 + tier * 4;
      pxBlock(ctx, cx + Math.cos(a) * inner - 2, gy - 52 + Math.sin(a) * inner * 0.7 - 2, 4, 4, style.light, 0.35 * fade);
      pxBlock(ctx, cx + Math.cos(a) * outer - 2, gy - 52 + Math.sin(a) * outer * 0.7 - 2, 4, 4, style.accent, 0.3 * fade);
    }
  }
  if (tier >= 4) {
    // Flügel aus Licht hinter dem Wirker, kompakt innerhalb der gemessenen Kanten.
    for (const dir of [-1, 1] as const) {
      for (let row = 0; row < 4; row++) {
        const len = 34 + row * 9;
        const lift = 58 + row * 9 - t * 6;
        for (let seg = 0; seg < 5; seg++) {
          const q = seg / 5;
          pxBlock(ctx, cx + dir * (30 + q * len) - 2.5, gy - lift + q * 18, 5, 5, seg % 2 ? style.light : style.accent, 0.3 * fade * (1 - q * 0.4));
        }
      }
    }
  }
  drawTierMotif(ctx, key, tier, cx, gy, t, style, fade);
  ctx.restore();
}

/**
 * Eigene Bildmotive für Tier 3 und Tier 4. Tier 3 setzt das Thema der Klasse
 * als kompakte Figur, Tier 4 legt eine zweite, größere Ebene darüber – so
 * unterscheiden sich die Ultimaten nicht nur in Zahlen, sondern im Bild.
 */
function drawTierMotif(
  ctx: CanvasRenderingContext2D,
  key: ClassId,
  tier: number,
  cx: number,
  gy: number,
  t: number,
  s: UltStyle,
  fade: number,
) {
  if (tier < 3) return;
  const big = tier >= 4;
  const rise = Math.min(1, t * 2.4);
  const spin = t * 1.5;

  const sword = (x: number, y: number, len: number, a: number, color: string, alpha: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    pxBlock(ctx, -1.5, -len, 3, len, color, alpha);
    pxBlock(ctx, -5, 0, 10, 2, s.accent, alpha * 0.8);
    pxBlock(ctx, -2, 2, 4, 7, s.dark, alpha);
    ctx.restore();
  };

  switch (key) {
    case 'warrior': {
      const n = big ? 10 : 6;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + spin * 0.35;
        const r = (big ? 62 : 44) + rise * 10;
        sword(cx + Math.cos(a) * r, gy - 34 + Math.sin(a) * r * 0.5, big ? 22 : 16, a + Math.PI / 2, i % 2 ? s.light : s.mid, 0.55 * fade);
      }
      if (big) {
        for (let i = 0; i < 5; i++) {
          const x = cx - 52 + i * 26;
          const fall = (t * 1.6 + i * 0.17) % 1;
          sword(x, gy - 156 + fall * 100, 20, 0, s.accent, (1 - fall) * 0.6 * fade);
        }
      }
      break;
    }
    case 'mage': {
      for (let ring = 0; ring < (big ? 3 : 2); ring++) {
        const r = (big ? 40 : 30) + ring * 14 + rise * 6;
        ultRing(ctx, cx, gy - 58, r, r * 0.42, 4, ring % 2 ? s.light : s.mid, 0.3 * fade, 1);
        const a = spin * (1 + ring * 0.4) + ring * 2.1;
        pxBlock(ctx, cx + Math.cos(a) * r - 3, gy - 58 + Math.sin(a) * r * 0.42 - 3, 6, 6, s.accent, 0.8 * fade);
      }
      if (big) {
        for (let i = 0; i < 18; i++) {
          const a = i * 0.55 + spin;
          const r = 6 + i * 3.1;
          pxBlock(ctx, cx + Math.cos(a) * r - 1.5, gy - 62 + Math.sin(a) * r * 0.5 - 1.5, 3, 3, i % 3 ? s.mid : s.light, fade * 0.55);
        }
        pixelDisc(ctx, cx, gy - 62, 8 + rise * 4, 3, '#ffffff', 0.6 * fade);
      }
      break;
    }
    case 'assassin': {
      const n = big ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * (big ? 22 : 18);
        const bx = cx + off + Math.sin(t * 3 + i) * 3;
        const by = gy - 34 - (i % 2) * 12;
        pxBlock(ctx, bx - 4, by - 16, 9, 22, '#12081f', 0.8 * fade);
        pxBlock(ctx, bx - 3, by - 24, 7, 6, '#12081f', 0.85 * fade);
        pxBlock(ctx, bx - 1, by - 22, 2, 2, s.accent, 0.9 * fade);
        pxBlock(ctx, bx + 4, by - 12, 14, 2, i % 2 ? s.light : s.mid, 0.7 * fade);
      }
      if (big) {
        pixelDisc(ctx, cx, gy - 74, 22 + rise * 5, 4, '#0a0512', 0.9 * fade);
        vfxArcRing(ctx, cx, gy - 74, 22 + rise * 5, s.mid, s.accent, 0.45 * fade, 2);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + spin * 0.6;
          const r = 28 + (i % 2) * 8;
          pxBlock(ctx, cx + Math.cos(a) * r - 1.5, gy - 74 + Math.sin(a) * r * 0.7 - 1.5, 3, 3, i % 2 ? s.accent : s.light, 0.75 * fade);
        }
      }
      break;
    }
    case 'ranger': {
      const trunkTop = gy - (big ? 96 : 68);
      for (let y = gy - 14; y >= trunkTop; y -= 6) {
        const w = 5 + (gy - 14 - y) * 0.04;
        pxBlock(ctx, cx - w / 2, y, w, 7, s.dark, 0.8 * fade);
      }
      for (let b = 0; b < (big ? 6 : 4); b++) {
        const dir = b % 2 ? 1 : -1;
        const yy = trunkTop + 8 + b * 10;
        for (let q = 0; q < 4; q++) {
          pxBlock(ctx, cx + dir * (4 + q * 9), yy - q * 5, 9, 3, q < 2 ? s.mid : s.light, (0.65 - q * 0.08) * fade);
        }
      }
      for (let i = 0; i < (big ? 9 : 5); i++) {
        const a = spin * 0.5 + i * 1.3;
        const x = cx + Math.cos(a) * (big ? 58 : 38);
        const y = gy - 58 + Math.sin(a) * 16;
        pxBlock(ctx, x - 1, y - 5, 2, 10, s.accent, 0.55 * fade);
        pxBlock(ctx, x - 3, y + 4, 6, 2, s.light, 0.5 * fade);
      }
      break;
    }
    case 'berserker': {
      for (const dir of [-1, 1] as const) {
        for (let q = 0; q < 5; q++) {
          pxBlock(ctx, cx + dir * (10 + q * 11) - 2, gy - 64 - q * 7 + dir * q * 2, 5, 6, q % 2 ? s.mid : s.dark, 0.65 * fade);
        }
        pxBlock(ctx, cx + dir * 58 - 2, gy - 96, 4, 22, s.light, 0.6 * fade);
      }
      if (big) {
        ctx.save();
        ctx.globalAlpha = 0.55 * fade;
        ctx.strokeStyle = s.accent;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(cx, gy - 62, 34 + rise * 8, 54 + rise * 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.3 * fade;
        ctx.fillStyle = '#1a0505';
        ctx.fill();
        ctx.restore();
        for (let i = 0; i < 4; i++) {
          const fall = (t * 1.3 + i * 0.27) % 1;
          pxBlock(ctx, cx - 48 + i * 32 + fall * 8, gy - 158 + fall * 120, 6, 12, s.light, (1 - fall) * 0.65 * fade);
        }
      }
      break;
    }
    case 'paladin': {
      for (let i = 0; i < (big ? 7 : 4); i++) {
        const a = -Math.PI * 0.85 + (i / (big ? 6 : 3)) * Math.PI * 0.7;
        const rr = 44;
        sword(cx + Math.cos(a) * rr, gy - 34 + Math.sin(a) * rr * 0.4, big ? 24 : 16, a + Math.PI / 2, i % 2 ? s.light : s.accent, 0.5 * fade);
      }
      ultRing(ctx, cx, gy - 24, big ? 66 : 46, big ? 34 : 24, 5, s.mid, 0.3 * fade, 1);
      if (big) {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU + spin * 0.3;
          const r = 54 + (i % 2) * 10;
          pxBlock(ctx, cx + Math.cos(a) * r - 2, gy - 92 + Math.sin(a) * r * 0.55 - 2, 4, 4, i % 2 ? s.light : s.accent, 0.65 * fade);
        }
      }
      break;
    }
    case 'healer': {
      const cy = gy - 62;
      // Etwas kompakter als die übrigen Motive: Die Lichtkrone ist sonst bei
      // 102 px dichter als die Figur und verschluckt Arme und Stab.
      for (let i = 0; i < (big ? 7 : 6); i++) {
        const a = (i / (big ? 7 : 6)) * TAU + spin * 0.4;
        const r = (big ? 28 : 22) + rise * 5;
        pxBlock(ctx, cx + Math.cos(a) * r - 3, cy + Math.sin(a) * r * 0.7 - 3, 6, 6, i % 2 ? s.light : s.accent, 0.5 * fade);
        pxBlock(ctx, cx + Math.cos(a) * (r + 6) - 1.5, cy + Math.sin(a) * (r + 6) * 0.7 - 1.5, 3, 3, s.mid, 0.35 * fade);
      }
      pixelDisc(ctx, cx, cy, big ? 10 : 8, 3, s.accent, 0.45 * fade);
      if (big) {
        vfxArcRing(ctx, cx, cy, 36 + rise * 7, s.mid, s.light, 0.4 * fade, 2);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + spin * 0.5;
          pxBlock(ctx, cx + Math.cos(a) * 44 - 3, cy + Math.sin(a) * 32 - 3, 5, 5, s.accent, 0.5 * fade);
        }
      }
      break;
    }
    case 'summoner': {
      const portals = big ? 1 : 2;
      for (let i = 0; i < portals; i++) {
        const px = portals === 1 ? cx : cx + (i === 0 ? -34 : 34);
        const py = gy - (big ? 78 : 48);
        ctx.save();
        ctx.globalAlpha = 0.6 * fade;
        ctx.strokeStyle = i % 2 ? s.mid : s.accent;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(px, py, 16 + rise * 4, 24 + rise * 6, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 0.25 * fade;
        ctx.fillStyle = '#06030c';
        ctx.fill();
        ctx.restore();
        for (let q = 0; q < 5; q++) {
          const a = (q / 5) * TAU + spin;
          pxBlock(ctx, px + Math.cos(a) * 19 - 1.5, py + Math.sin(a) * 27 - 1.5, 3, 3, q % 2 ? s.light : s.mid, 0.6 * fade);
        }
      }
      if (big) {
        pxBlock(ctx, cx - 30, gy - 30, 60, 5, s.dark, 0.8 * fade);
        pxBlock(ctx, cx - 24, gy - 48, 5, 20, s.mid, 0.7 * fade);
        pxBlock(ctx, cx + 19, gy - 48, 5, 20, s.mid, 0.7 * fade);
        for (let i = 0; i < 5; i++) {
          pxBlock(ctx, cx - 20 + i * 10, gy - 54 - (i % 2) * 6, 6, 7, s.light, 0.6 * fade);
        }
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU - 0.3;
          pxBlock(ctx, cx + Math.cos(a) * 30 - 2, gy - 72 + Math.sin(a) * 32 - 2, 4, 4, s.accent, 0.6 * fade);
        }
      }
      break;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Fähigkeits-Effekte (Lagen, Hiebe, Einschläge)                     */
/* ------------------------------------------------------------------ */

/**
 * Anker einer Lage: Wirker, Gruppe, Ziel, Front, Feld oder Himmel. Die
 * Bühne bleibt dieselbe; nur der Ort der Lage ändert sich.
 */
function layerAnchor(
  layer: VfxLayer,
  fx: ArenaFx,
  mode: 'cast' | 'impact',
): { x: number; y: number; angle: number; reach: number } {
  // Ein Hieb trägt Wirker und Ziel; ein Einschlag trägt nur den Trefferpunkt.
  // Ohne diese Unterscheidung würden alle Lagen am falschen Ziel landen.
  const slash = fx.kind === 'slash';
  const hasAim = mode === 'cast' || slash;
  const tx = hasAim ? (fx.toX ?? fx.x + 140) : fx.x;
  const ty = hasAim ? (fx.toY ?? fx.y) : fx.y;
  const dx = tx - fx.x;
  const dy = ty - fx.y;
  const angle = hasAim ? Math.atan2(dy, dx) : 0;
  const reach = hasAim ? Math.min(440, Math.max(80, Math.hypot(dx, dy))) : 200;
  const groupX = fx.toX != null && fx.toX < fx.x ? (fx.x + fx.toX) / 2 : fx.x - 46;
  switch (layer.at) {
    case 'caster': {
      // Wirkereffekte liegen hinter der Figur. Banner und Klinge rücken deshalb
      // neben sie, damit die Silhouette nicht im Körper verschwindet.
      const offset = layer.form === 'banner' ? 50 : layer.form === 'crown' ? 0 : 18;
      return { x: fx.x + offset, y: fx.y, angle, reach };
    }
    case 'group':
      return { x: groupX, y: fx.y, angle: 0, reach: 110 };
    case 'target':
    case 'front':
      return { x: tx, y: ty, angle, reach };
    case 'field':
      return mode === 'impact' && !slash
        ? { x: fx.x, y: fx.y, angle: 0, reach: 320 }
        : { x: (fx.x + tx) / 2, y: fx.y, angle: 0, reach: Math.abs(dx) + 100 };
    case 'sky':
      return { x: tx, y: ty, angle: 0, reach: 240 };
  }
}

/**
 * Zeichnet die Lagen einer Fähigkeit. Im Cast erscheinen Wirker, Gruppe und
 * Himmel als Omen; im Impact erscheinen Ziel, Front und Feld. So bleibt der
 * Aufbau am Wirker und der Einschlag dort, wo er trifft.
 */
function drawLayeredFx(
  ctx: CanvasRenderingContext2D,
  spec: VfxSpec,
  fx: ArenaFx,
  mode: 'cast' | 'impact',
  p: number,
) {
  for (const layer of spec.layers ?? []) {
    if (mode === 'cast' && (layer.at === 'target' || layer.at === 'front' || layer.at === 'field')) continue;
    if (mode === 'impact' && (layer.at === 'caster' || layer.at === 'group')) continue;
    const delay = layer.delay ?? 0;
    const lp = delay > 0 ? Math.max(0, Math.min(1, (p - delay) / Math.max(0.01, 1 - delay))) : p;
    if (lp <= 0) continue;
    const anchor = layerAnchor(layer, fx, mode);
    drawVfxForm(
      ctx,
      {
        ...spec,
        form: layer.form,
        color: layer.color ?? spec.color,
        accent: layer.accent ?? spec.accent,
        count: layer.count ?? spec.count,
        size: layer.size ?? spec.size,
        layers: undefined,
        stage: undefined,
      },
      anchor.x,
      anchor.y,
      lp,
      mode,
      anchor.angle,
      anchor.reach,
      true,
    );
  }
}

/**
 * Zauberformel am Wirker: gegenläufige Runenkreise, einströmende Partikel und
 * ein wachsender Kern zwischen den Händen. Bewusst keine Explosion – der
 * Einschlag gehört zum Ziel (siehe `drawImpactFx`); hier lädt sich die
 * Fähigkeit sichtbar auf.
 */
function drawGenericCastSeal(ctx: CanvasRenderingContext2D, element: string | undefined, x: number, y: number, p: number) {
  const palette = ELEMENT_PALETTE[element ?? 'arcane'] ?? ELEMENT_PALETTE.arcane;
  const [k, d, m, b] = palette;
  const fade = Math.max(0, 1 - p);
  const open = Math.min(1, p * 2.6);
  const style: UltStyle = { edge: k, dark: d, mid: m, light: b, accent: b };

  // Zwei Zauberkreise am Boden
  ultRing(ctx, x, y, 24 + open * 24, 8 + open * 9, 4, d, 0.4 * fade, 2);
  ultRing(ctx, x, y, 16 + open * 15, 5.5 + open * 5.5, 4, m, 0.55 * fade, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + p * 2.2;
    ultGlyph(ctx, x + Math.cos(a) * (28 + open * 20), y + Math.sin(a) * (9 + open * 7), 7, style, 0.55 * fade, true, 3);
  }

  // Energie fließt von außen zum Wirker (Aufladen)
  const cy = y - 42;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - p * 1.6;
    const q = Math.max(0, Math.min(1, (p - i * 0.03) / 0.75));
    if (q <= 0) continue;
    const r = 66 * (1 - q) + 7;
    pxBlock(ctx, x + Math.cos(a) * r - 1.5, cy + Math.sin(a) * r * 0.8 - 1.5, 3.2, 3.2, i % 3 === 0 ? b : m, Math.min(1, q * 2.2) * 0.75);
  }

  // Kern zwischen den Händen
  const core = Math.max(0, Math.min(1, (p - 0.3) / 0.7));
  if (core > 0) {
    pixelDisc(ctx, x, cy, 3 + core * 7, 2.6, k, 0.6 * core);
    pixelDisc(ctx, x, cy, 2 + core * 5, 2.4, m, 0.9 * core);
    pxBlock(ctx, x - 1.5, cy - 1.5, 3, 3, '#ffffff', core);
  }

  // Aufsteigende Formelzeichen um den Körper
  for (let i = 0; i < 5; i++) {
    const q = (p * 1.5 + i / 5) % 1;
    pxBlock(ctx, x + Math.sin((q + i) * TAU) * 15 - 1.5, y - 12 - q * 84, 3, 3, i % 2 ? b : m, 0.45 * (1 - q) * fade);
  }
}

/** Aufladung am Wirker: eigene Form der Fähigkeit, sonst die neutrale Zauberformel. */
function drawCastFx(ctx: CanvasRenderingContext2D, fx: ArenaFx, p: number) {
  if (drawMageT3Cast(ctx, fx)) return;
  if (drawClassCast(ctx, fx)) return;
  const spec = fxSpec(fx);
  if (!spec) {
    drawGenericCastSeal(ctx, fx.element, fx.x, fx.y, p);
    return;
  }
  const dx = (fx.toX ?? fx.x + 90) - fx.x;
  const dy = (fx.toY ?? fx.y) - fx.y;
  const angle = Math.atan2(dy, dx);
  const reach = Math.min(280, Math.max(70, Math.hypot(dx, dy)));
  if (spec.layers?.length) drawLayeredFx(ctx, spec, fx, 'cast', p);
  else drawVfxForm(ctx, spec, fx.x, fx.y, p, 'cast', angle, reach);
  // Dezenter Fokusring in der Fähigkeitsfarbe hält die Aufladung lesbar.
  ultRing(ctx, fx.x, fx.y, 15 + p * 10, 5 + p * 3, 4, spec.color, Math.max(0, 0.2 * (1 - p)), 1);
}

/**
 * Segen am Wirker: ruhige Bodenwelle und aufsteigendes Licht statt Explosion.
 * Für Heil- und Schildfähigkeiten, damit sie nicht wie ein Treffer aussehen.
 */
function drawGenericBlessing(ctx: CanvasRenderingContext2D, element: string | undefined, x: number, y: number, p: number) {
  const palette = ELEMENT_PALETTE[element ?? 'holy'] ?? ELEMENT_PALETTE.holy;
  const [, , m, b] = palette;
  const fade = Math.max(0, 1 - p);
  ultRing(ctx, x, y, 22 + p * 26, 8 + p * 9, 5, m, 0.3 * fade, 1);
  ultRing(ctx, x, y, 14 + p * 14, 5 + p * 5, 4, b, 0.22 * fade, 1);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + p * 0.5;
    const r = 14 + (i % 2) * 9;
    const q = (p * 1.3 + i * 0.12) % 1;
    pxBlock(ctx, x + Math.cos(a) * r - 2, y - 8 - q * 82, 4, 6, i % 2 ? b : m, 0.5 * (1 - q) * fade + 0.08);
  }

  const halo = Math.min(1, p / 0.65);
  if (halo < 1) pixelRing(ctx, x, y - 80, 20 + halo * 8, 3, 1.5, b, 0.35 * (1 - halo));
}

/**
 * Einschlag am Ziel: Aufblitz, Bodenwelle und radial fliegende Splitter.
 * `strong` markiert Ultimate-Treffer (größer, mehr Partikel).
 */
function drawImpactFx(ctx: CanvasRenderingContext2D, fx: ArenaFx, impactScale = 1) {
  if (drawMageT3Impact(ctx, fx)) return;
  if (drawClassImpact(ctx, fx, impactScale)) return;
  const p = Math.min(1, fx.age / (fx.strong ? 700 : 520));
  const fade = 1 - p;
  if (fade <= 0.01) return;

  // Fähigkeiten mit eigenem Animationsrezept zeigen ihren Einschlag direkt.
  const spec = fxSpec(fx);
  if (spec) {
    const dir = fx.sourceUid ? (hash01(fx.sourceUid.length + fx.x) > 0.5 ? 1 : -1) : 1;
    if (spec.layers?.length) {
      drawLayeredFx(ctx, spec, fx, 'impact', p);
      const flash = Math.max(0, 1 - p / 0.35);
      if (flash > 0) {
        pxBlock(ctx, fx.x - 16, fx.y - 38, 32, 4, '#ffffff', flash * 0.8);
        pxBlock(ctx, fx.x - 2, fx.y - 54, 4, 32, '#ffffff', flash * 0.8);
      }
    } else {
      drawVfxForm(ctx, spec, fx.x, fx.y, p, 'impact', dir * 0.4, (spec.size ?? 40) * 1.3);
      if (spec.follow) {
        drawVfxForm(ctx, { ...spec, form: spec.follow }, fx.x, fx.y, Math.min(1, p * 1.08), 'impact', dir * 0.4 + 0.5, (spec.size ?? 40) * 1.1);
      }
    }
    return;
  }
  const palette = ELEMENT_PALETTE[fx.element ?? 'arcane'] ?? ELEMENT_PALETTE.arcane;
  const [, d, m, b] = palette;
  const big = fx.strong ? 1.45 : 1;
  const x = fx.x;
  const y = fx.y - 2;
  const cy = y - 34;

  // Bodenwelle
  ultRing(ctx, x, y, (12 + p * 30) * big, (4 + p * 11) * big, fx.strong ? 5 : 4, d, 0.45 * fade, 2);
  if (fx.strong) ultRing(ctx, x, y, (16 + p * 38) * big, (5 + p * 13) * big, 5, m, 0.3 * fade, 1);

  // Kurzer Aufblitz in Trefferhöhe
  if (p < 0.45) {
    const flash = 1 - p / 0.45;
    const cross = (10 + p * 26) * big;
    pixelRing(ctx, x, cy, (8 + p * 46) * big, 4, 2, b, flash * 0.4);
    pxBlock(ctx, x - cross / 2, cy - 2, cross, 4, '#ffffff', flash * 0.85);
    pxBlock(ctx, x - 2, cy - cross / 2, 4, cross, '#ffffff', flash * 0.85);
  }

  // Splitter
  const n = fx.strong ? 14 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.35 + hash01(i + 2) * 0.4;
    const r = (16 + p * (34 + (i % 4) * 9)) * big;
    const px = x + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r * 0.72 + p * p * (fx.strong ? 26 : 16);
    const size = (i % 3 === 0 ? 5 : 3.4) * big;
    pxBlock(ctx, px - size / 2, py - size / 2, size, size, i % 3 === 0 ? b : i % 2 ? m : d, fade * 0.9);
  }

  // Elementspezifische Spuren
  switch (fx.element) {
    case 'fire':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        const r = (10 + p * 26) * big;
        pxBlock(ctx, x + Math.cos(a) * r - 2, cy + Math.sin(a) * r * 0.6 - p * 34, 4, 6, i % 2 ? m : b, 0.65 * fade);
      }
      break;
    case 'nature':
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + p;
        const r = (8 + p * 30) * big;
        ctx.save();
        ctx.translate(x + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7);
        ctx.rotate(a + p * 4);
        pxBlock(ctx, -2, -4, 4, 9, i % 2 ? m : b, 0.65 * fade);
        ctx.restore();
      }
      break;
    case 'shadow':
      for (let i = 0; i < 2; i++) {
        const tilt = i === 0 ? 1 : -1;
        for (let q = -3; q <= 3; q++) {
          pxBlock(ctx, x + q * 8 * big + tilt * p * 8, cy - 14 + q * 5 * big + tilt * p * 4, 6 * big, 4, i ? b : m, 0.55 * fade);
        }
      }
      break;
    case 'holy':
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const r = (8 + p * 28) * big;
        pxBlock(ctx, x + Math.cos(a) * r - 1.5, cy + Math.sin(a) * r * 0.8 - 1.5, 4, 4, b, 0.4 * fade);
      }
      break;
    default:
      break;
  }
}

/** Sanftes Aufleuchten am geheilten oder geschützten Ziel. */
function drawBlessFx(ctx: CanvasRenderingContext2D, fx: ArenaFx) {
  const p = Math.min(1, fx.age / 650);
  const fade = 1 - p;
  if (fade <= 0.01) return;
  const palette = ELEMENT_PALETTE[fx.element ?? 'holy'] ?? ELEMENT_PALETTE.holy;
  const [, , m, b] = palette;
  const x = fx.x;
  const y = fx.y - 2;
  ultRing(ctx, x, y, 10 + p * 20, 3.5 + p * 7, 4, m, 0.3 * fade, 1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + p * 0.8;
    const r = 6 + p * 14;
    pxBlock(ctx, x + Math.cos(a) * r - 1.5, y - 14 - p * 46 + Math.sin(a) * r * 0.35, 3, 3, i % 2 ? b : m, 0.55 * fade);
  }
  if (p < 0.5) {
    const q = 1 - p * 2;
    pxBlock(ctx, x - 1.5, y - 42, 3, 12, b, 0.5 * q);
    pxBlock(ctx, x - 6, y - 38, 12, 3, b, 0.5 * q);
  }
}

/**
 * Hiebe der Nahkämpfer: Klingenbogen in der Trefferzone, nachziehender
 * zweiter Bogen und ein Einschlag mit Funken am Ziel. Farbe und Reichweite
 * richten sich nach der Klasse (Krieger Gold, Berserker Rot, Assassine Violett).
 */
const SLASH_STYLE: Partial<Record<ClassId, { arc: string; core: string; edge: string; reach: number }>> = {
  warrior: { arc: '#ffcf72', core: '#fff8e4', edge: '#5c3410', reach: 30 },
  paladin: { arc: '#ffe9b0', core: '#ffffff', edge: '#7a5a1e', reach: 32 },
  berserker: { arc: '#ff6b5e', core: '#ffd7c9', edge: '#54100e', reach: 36 },
  assassin: { arc: '#d47bff', core: '#ffe8ff', edge: '#2a0b38', reach: 26 },
};

function drawSlashFx(ctx: CanvasRenderingContext2D, fx: ArenaFx) {
  const p = Math.min(1, fx.age / 420);
  const fade = 1 - p;
  const dx = (fx.toX ?? fx.x + 60) - fx.x;
  const dy = (fx.toY ?? fx.y) - fx.y;
  const angle = Math.atan2(dy, dx);
  const dist = Math.max(24, Math.hypot(dx, dy));

  // Grundangriffe tragen ihr eigenes Rezept (Klingenbogen, Bodenstoß, Blutung,
  // Lichtklinge …). Der Einschlag wird am Ziel gezeichnet, die Spur am Wirker.
  const spec = fxSpec(fx);
  if (spec) {
    const tx = fx.toX ?? fx.x + 60;
    const ty = fx.toY ?? fx.y;
    if (spec.layers?.length) {
      drawLayeredFx(ctx, spec, fx, 'impact', p);
      const flash = Math.max(0, 1 - p / 0.3);
      if (flash > 0) {
        pxBlock(ctx, tx - 14, ty - 38, 28, 4, '#ffffff', flash * 0.75);
        pxBlock(ctx, tx - 2, ty - 52, 4, 28, '#ffffff', flash * 0.75);
      }
    } else drawVfxForm(ctx, spec, tx, ty, p, 'impact', angle, 80);
    // Bewegungsfährte vom Wirker zum Ziel in der Fähigkeitsfarbe.
    const trail = 1 - Math.min(1, p * 1.15);
    if (trail > 0.02) {
      const fromX = fx.x + Math.cos(angle) * 12;
      const fromY = fx.y - 34 + Math.sin(angle) * 12;
      for (let i = 0; i < 6; i++) {
        const q = i / 6;
        pxBlock(
          ctx,
          fromX + Math.cos(angle) * dist * q - 1.5,
          fromY + Math.sin(angle) * dist * 0.55 * q - 1.5,
          3,
          3,
          i % 2 ? (spec.accent ?? '#ffffff') : spec.color,
          trail * (0.55 - q * 0.16),
        );
      }
    }
    return;
  }

  const style = (fx.classId && SLASH_STYLE[fx.classId]) || { arc: '#ffcf72', core: '#fff8e4', edge: '#5c3410', reach: 24 };
  const heavy = fx.classId === 'berserker' || fx.classId === 'warrior';
  const cell = 3;

  // Klingenbogen: Bogenmitte zwischen Wirker und Ziel, quer zur Hiebrichtung
  const cx = fx.x + Math.cos(angle) * Math.min(dist * 0.5, 46);
  const cy = fx.y - 32 + Math.sin(angle) * Math.min(dist * 0.5, 46) * 0.4;
  const radius = style.reach + p * 6;
  const sweep = heavy ? 1.15 : 0.95;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  for (let a = -sweep + p * 0.35; a <= sweep; a += cell / radius) {
    const q = Math.max(0, (a - (-sweep + p * 0.35)) / (2 * sweep));
    const bx = Math.round((Math.cos(a) * radius) / cell) * cell;
    const by = Math.round((Math.sin(a) * radius) / cell) * cell;
    pxBlock(ctx, bx - 2, by - 2, cell + 4, cell + 4, style.edge, 0.75 * fade);
    pxBlock(ctx, bx, by, cell, cell, style.arc, 0.95 * fade);
    if (q > 0.3 && q < 0.75) pxBlock(ctx, bx, by, cell, cell, style.core, 0.85 * fade);
  }
  // Nachziehender zweiter Bogen
  if (p < 0.5) {
    for (let a = -sweep * 0.8; a <= sweep * 0.6; a += cell / (radius - 7)) {
      const bx = Math.round((Math.cos(a) * (radius - 7)) / cell) * cell;
      const by = Math.round((Math.sin(a) * (radius - 7)) / cell) * cell;
      pxBlock(ctx, bx, by, cell, cell, style.arc, 0.35 * (1 - p * 2));
    }
  }
  ctx.restore();

  // Einschlag am Ziel: Kreuzblitz und radial fliegende Funken
  const tx = fx.toX ?? fx.x + 60;
  const ty = (fx.toY ?? fx.y) - 34;
  const hit = Math.max(0, Math.min(1, (fx.age - 50) / 300));
  if (hit > 0 && hit < 1) {
    const a = 1 - hit;
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * TAU + 0.4;
      const r = 6 + hit * 34;
      pxBlock(ctx, tx + Math.cos(ang) * r - 1.5, ty + Math.sin(ang) * r * 0.8 - 1.5 + hit * 12, 3.5, 3.5, i % 2 ? style.core : style.arc, a);
    }
    pxBlock(ctx, tx - 6 - hit * 4, ty - 2, 12 + hit * 8, 4, style.core, a * 0.9);
    pxBlock(ctx, tx - 2, ty - 6 - hit * 4, 4, 12 + hit * 8, style.core, a * 0.9);
  }
}

/**
 * Fähigkeits-VFX skalieren mit dem Tier: Tier 2 wirkt spürbar kräftiger als
 * Tier 1, Tier 3 und 4 legen noch einmal Fläche und Partikelzahl drauf.
 */
function fxSpec(fx: ArenaFx) {
  const spec = vfxFor(fx.abilityId);
  if (!spec) return undefined;
  // Lagen tragen ihre Größen selbst; eine globale Tier-Skalierung würde die
  // Silhouette verwischen und die Bühne doppelt vergrößern.
  if (spec.layers?.length) return spec;
  const tier = Math.max(1, Math.min(4, fx.tier ?? 1));
  if (tier <= 1) return spec;
  const growth = 1 + (tier - 1) * 0.17;
  return {
    ...spec,
    size: (spec.size ?? 40) * growth,
    count: Math.max(2, Math.round((spec.count ?? 6) * (1 + (tier - 1) * 0.25))),
  };
}

function drawFx(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  options: FxRenderOptions = {},
) {
  if (fx.kind === 'ultimate') {
    drawUltimateFx(ctx, fx, options);
    return;
  }
  if (fx.kind === 'impact') {
    drawImpactFx(ctx, fx, options.impactScale ?? 1);
    return;
  }
  if (fx.kind === 'bless') {
    drawBlessFx(ctx, fx);
    return;
  }
  if (fx.kind === 'slash') {
    drawSlashFx(ctx, fx);
    return;
  }
  const p = Math.min(1, fx.age / 620);
  if (fx.kind === 'cast') {
    drawCastFx(ctx, fx, p);
  } else if (fx.kind === 'blessing') {
    if (drawClassCast(ctx, fx)) return;
    const spec = fxSpec(fx);
    if (spec?.layers?.length) drawLayeredFx(ctx, spec, fx, 'cast', p);
    else if (spec) drawVfxForm(ctx, spec, fx.x, fx.y, p, 'cast', -0.35, 90);
    else drawGenericBlessing(ctx, fx.element, fx.x, fx.y, p);
  } else if (fx.kind === 'block') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p) * 0.9;
    ctx.strokeStyle = '#cfe4ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y - 30, 11 + p * 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (fx.kind === 'dodge') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p) * 0.5;
    ctx.strokeStyle = '#d8e2ff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(fx.x, fx.y - 34, 12 + i * 7 + p * 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  } else if (fx.kind === 'death') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p) * 0.6;
    ctx.fillStyle = '#2a1a2e';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fx.x + Math.cos(a) * p * 42, fx.y - 30 + Math.sin(a) * p * 26, 4 * (1 - p) + 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (fx.kind === 'phase') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p);
    ctx.strokeStyle = '#ff7a5c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y - 40, 20 + p * 120, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else if (fx.kind === 'spawn') {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p);
    ctx.strokeStyle = '#c07bff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(fx.x, fx.y, 26 * (1 - p) + 8, 10 * (1 - p) + 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawText(ctx: CanvasRenderingContext2D, text: ArenaText) {
  const p = Math.min(1, text.age / 1000);
  const rise = p * 42;
  // Leichte Streuung, damit mehrere Trefferzahlen nicht exakt übereinander liegen
  const hash = text.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const spread = (hash % 61) - 30;
  const lift = (Math.floor(hash / 61) % 3) * 11;
  const alpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  const crit = text.kind === 'crit';
  const size = crit ? 26 : text.kind === 'heal' ? 18 : 20;
  ctx.font = `700 ${size}px "Pixelify Sans", "Segoe UI", sans-serif`;
  const label =
    text.kind === 'heal' ? `+${text.amount}` : text.kind === 'shield' ? `◈${text.amount}` : `-${text.amount}`;
  const color =
    text.kind === 'heal' ? '#8ce08a' : text.kind === 'shield' ? '#8fd8ff' : crit ? '#ffd76a' : '#ffb9a8';
  // 4 px unter der Kopfkante: bei 90 px genau wie früher, bei T4 (102 px)
  // wandert die Zahl mit nach oben statt in Helm oder Frisur zu ragen.
  const labelY = Math.max(size + 18, damageLabelY(text.y, text.height) - rise - lift);
  // Schadenszahlen und das breitere KRITISCH-Label an der Arena-Kante
  // einrücken, statt sie abzuschneiden. Die Zeile bleibt zudem unter der
  // Oberkante, auch wenn die Zahl nach oben steigt.
  let halfLabel = ctx.measureText(label).width / 2 + 5;
  if (crit) {
    ctx.font = '700 11px "Pixelify Sans", sans-serif';
    halfLabel = Math.max(halfLabel, ctx.measureText('KRITISCH').width / 2 + 5);
    ctx.font = `700 ${size}px "Pixelify Sans", "Segoe UI", sans-serif`;
  }
  const labelX = Math.max(halfLabel, Math.min(ARENA_WIDTH - halfLabel, text.x + spread));
  // Dunkle Fassung: Schatten unten rechts plus kräftige Kontur. So bleiben
  // die Zahlen auch über hellen, überlappenden Bühnen und Einschlägen lesbar.
  const outlined = (value: string, x: number, y: number, width: number, fill: string) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = 'rgba(6, 4, 12, 0.72)';
    ctx.strokeText(value, x + 1.5, y + 2);
    ctx.strokeStyle = 'rgba(6, 4, 12, 0.95)';
    ctx.strokeText(value, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(value, x, y);
  };
  outlined(label, labelX, labelY, 5, color);
  if (crit) {
    ctx.font = '700 11px "Pixelify Sans", sans-serif';
    outlined('KRITISCH', labelX, Math.max(12, labelY - 14), 3.5, '#ffe9a8');
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Einheiten                                                           */
/* ------------------------------------------------------------------ */

/** Pip-Größen auf dem 2-px-Raster des Renderers. */
const PIP_SIZE = PIXEL_SIZE * 2;
const PIP_BACKING = PIXEL_SIZE * 3;
/** Pips sitzen knapp außerhalb des Rings, damit sie den Innenring nicht anschneiden. */
const PIP_OUTSET = PIP_BACKING / 2;

/**
 * Bodenmarkierungen einer Einheit: Teamring, Klassenring und 1–4 Stufen-Pips.
 * Rein darstellerisch; Kampfwerte und Positionen bleiben unverändert.
 */
function drawGroundMarks(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  width: number,
  time: number,
  reduced: boolean,
) {
  if (unit.isBoss) drawBossSeal(ctx, unit, width, time, reduced);

  // Team-Ring am Boden: Gold = Legion, Rot = Gegner.
  const ringColor = unit.side === 'player' ? '#f0c46a' : '#ff7a6a';
  ctx.save();
  ctx.globalAlpha = unit.alive ? 0.55 : 0.18;
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(unit.x, unit.y, width * GROUND_RING.rx, width * GROUND_RING.ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  if (unit.side !== 'player' || !unit.classId) return;

  const classColor = CLASSES[unit.classId].palette.ring;
  const tier = displayTier(unit.tier);
  const alpha = unit.alive ? 0.95 : 0.22;

  ctx.save();
  ctx.beginPath();
  ctx.ellipse(unit.x, unit.y, width * CLASS_RING.rx, width * CLASS_RING.ry, 0, 0, Math.PI * 2);
  // Dunkle Fassung, damit der Klassenring auch auf hellem Boden steht.
  ctx.strokeStyle = 'rgba(8, 6, 12, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = withAlpha(classColor, alpha * 0.9);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Die Pips werden nach der tatsächlichen Stufenzahl verteilt, damit schon
  // Stufe 2 symmetrisch links und rechts steht statt zweimal rechts.
  const slots = tierPipSlots(width, tier, PIP_OUTSET);
  for (const slot of slots) {
    const px = Math.round((unit.x + slot.x) / PIXEL_SIZE) * PIXEL_SIZE;
    const py = Math.round((unit.y + slot.y) / PIXEL_SIZE) * PIXEL_SIZE;
    pxBlock(ctx, px - PIP_BACKING / 2, py - PIP_BACKING / 2, PIP_BACKING, PIP_BACKING, 'rgba(8, 6, 12, 0.72)', unit.alive ? 0.95 : 0.3);
    pxBlock(ctx, px - PIP_SIZE / 2, py - PIP_SIZE / 2, PIP_SIZE, PIP_SIZE, classColor, alpha);
  }
}

function drawUnit(ctx: CanvasRenderingContext2D, unit: ArenaUnitView, time: number, reduced: boolean, hovered: boolean, selected: boolean) {
  const height = unitDisplayHeight(unit);
  const sprite = unit.classId ? getSprite(unit.classId, unit.tier) : null;
  const width = height * (sprite ? 0.95 : 0.86);

  drawShadow(ctx, unit.x, unit.y, width * 0.56);
  if (unit.isBoss) drawBossAura(ctx, unit, height, time, reduced);
  drawGroundMarks(ctx, unit, width, time, reduced);

  if (hovered || selected) {
    ctx.save();
    ctx.strokeStyle = selected ? '#ffd76a' : '#ffffff';
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(unit.x, unit.y, width * HOVER_RING.rx, width * HOVER_RING.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  if (unit.classId) {
    if (sprite) {
      const pose = poseFor(unit, time, reduced);
      if (pose.glow > 0) {
        // Kreis statt Rechteck: sonst schneidet die Fläche den Verlauf sichtbar ab.
        const cy = unit.y - height * 0.55;
        const radius = Math.max(width, height) * 1.15;
        const g = ctx.createRadialGradient(unit.x, cy, 4, unit.x, cy, radius);
        const glowColor = CLASSES[unit.classId]?.palette.glow ?? '#a9a6ff';
        g.addColorStop(0, withAlpha(glowColor, 0.32));
        g.addColorStop(1, withAlpha(glowColor, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(unit.x, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      const state = frameState(unit);
      const frames = framesFor(unit.classId, unit.tier, state);
      const frame = frames.length ? pickFrame(frames, unit, state, time) : null;
      const ink = frameInk(frame, height, sprite.naturalHeight);
      drawSpriteWithStatusTint(ctx, unit, height, width, time, reduced, (target, record) => {
        const drawn = frame
          ? drawFrame(
              target,
              frame,
              unit,
              height,
              sprite.naturalHeight,
              pose.alpha,
              pose.flash,
              unit.side === 'player',
              record,
            )
          : false;
        if (!drawn) drawHero(target, sprite, unit, height, pose);
      }, ink ?? undefined);
    }
    // Noch kein Bild geladen: nur Schatten und Ring zeigen, keinen Ersatzgegner.

  } else {
    const ink = enemyInk(unit.sprite, unit.action, unit.actionProgress, time, height);
    drawSpriteWithStatusTint(ctx, unit, height, width, time, reduced, (target, record) => {
      drawEnemy(target, unit.sprite, unit.x, unit.y, height, unit.facing, unit.action, unit.actionProgress, time, record);
    }, ink ?? undefined);
  }

  // Status-Tint und Partikel liegen auf der Figur, aber unter der Krone,
  // damit Boss-Signets ihre Goldfarbe behalten.
  drawStatusEffects(ctx, unit, height, width, time, reduced);

  // Der Todesframe rotiert; eine starre Krone darüber würde schweben.
  if (unit.isBoss && unit.alive) drawBossCrown(ctx, unit, height, width, time, reduced);

  if (unit.action === 'victory' && unit.alive) {
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#ffe9a8';
    for (let i = 0; i < 4; i++) {
      const a = time / 300 + i * 1.6;
      ctx.beginPath();
      ctx.arc(unit.x + Math.cos(a) * 26, unit.y - height * 0.7 + Math.sin(a * 1.4) * 16, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Lebensbalken
  const barW = unit.isBoss ? 96 : 50;
  const barH = 6;
  const bx = unit.x - barW / 2;
  const by = unit.y - height - 16;
  ctx.save();
  ctx.globalAlpha = unit.alive ? 1 : 0.4;
  ctx.fillStyle = 'rgba(10, 8, 16, 0.8)';
  roundRect(ctx, bx - 1, by - 1, barW + 2, barH + 2, 3);
  ctx.fill();
  const ratio = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
  const hpColor = unit.side === 'player' ? (ratio > 0.5 ? '#69d98a' : ratio > 0.25 ? '#ffd76a' : '#ff6b6b') : '#ff6b5e';
  const grad = ctx.createLinearGradient(bx, by, bx + barW, by);
  grad.addColorStop(0, hpColor);
  grad.addColorStop(1, withAlpha(hpColor, 0.65));
  ctx.fillStyle = grad;
  roundRect(ctx, bx, by, barW * ratio, barH, 2.5);
  ctx.fill();
  if (unit.shield > 0) {
    const shieldRatio = Math.max(0, Math.min(1, unit.shield / unit.maxHp));
    ctx.fillStyle = 'rgba(143, 216, 255, 0.85)';
    roundRect(ctx, bx, by + barH + 1, barW * shieldRatio, 3, 1.5);
    ctx.fill();
  }
  if (unit.critFlash) {
    ctx.strokeStyle = 'rgba(255, 215, 106, 0.9)';
    ctx.lineWidth = 1.4;
    roundRect(ctx, bx - 2, by - 2, barW + 4, barH + 4, 4);
    ctx.stroke();
  }
  ctx.restore();

  if (unit.isElite && !unit.isBoss) drawEliteMarker(ctx, unit, bx, by, barW, barH);

  // Status-Symbole
  if (unit.statuses.some((status) => !ON_FIGURE_STATUSES.has(status))) {
    ctx.save();
    ctx.font = '11px "Segoe UI Symbol", sans-serif';
    ctx.textAlign = 'left';
    let sx = bx;
    // Frost, Brand und Gift tragen ihre Anzeige jetzt direkt an der Figur;
    // übrige Zustände bleiben als kompakte Glyphen über dem Balken lesbar.
    for (const id of unit.statuses.filter((status) => !ON_FIGURE_STATUSES.has(status)).slice(0, 5)) {
      const def = STATUSES[id];
      if (!def) continue;
      ctx.fillStyle = 'rgba(10, 8, 16, 0.75)';
      roundRect(ctx, sx, by - 15, 14, 13, 3);
      ctx.fill();
      ctx.fillStyle = def.color;
      ctx.fillText(def.glyph, sx + 2.5, by - 4.5);
      sx += 16;
    }
    ctx.restore();
  }

  // Name: Boss immer, sonst bei Hover. Bosse tragen dauerhaft BOSS bzw.
  // PHASE II über dem Namen; der Zustand bleibt nach dem Phasenwechsel stehen.
  if (unit.isBoss || hovered) {
    ctx.save();
    ctx.textAlign = 'center';
    if (unit.isBoss) {
      const colors = bossColors(unit.phase);
      const phase2 = bossPhase(unit.phase) === 2;
      ctx.globalAlpha = unit.alive ? 1 : 0.4;
      ctx.font = '700 9px "Pixelify Sans", sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8, 6, 12, 0.9)';
      ctx.strokeText(phase2 ? 'PHASE II' : 'BOSS', unit.x, by - 34);
      ctx.fillStyle = colors.phase;
      ctx.fillText(phase2 ? 'PHASE II' : 'BOSS', unit.x, by - 34);
      ctx.font = '600 12px "Pixelify Sans", sans-serif';
      ctx.strokeText(unit.name, unit.x, by - 22);
      ctx.fillStyle = colors.name;
      ctx.fillText(unit.name, unit.x, by - 22);
    } else {
      ctx.font = '600 12px "Pixelify Sans", sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(8, 6, 12, 0.9)';
      ctx.strokeText(unit.name, unit.x, by - 22);
      ctx.fillStyle = '#e8e3f5';
      ctx.fillText(unit.name, unit.x, by - 22);
    }
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Haupt-Renderfunktion                                                */
/* ------------------------------------------------------------------ */

export function renderArena(ctx: CanvasRenderingContext2D, input: RenderInput) {
  const { view, theme, time, deploy, reducedMotion } = input;
  ctx.clearRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
  ctx.imageSmoothingEnabled = false;
  // Silhouetten-/Gate-Pfad: nur die Effekte, kein Hintergrund, keine Figuren.
  if (input.fxOnly) {
    const impactScales = impactLightScales(view?.fx);
    for (const fx of view?.fx ?? []) {
      drawFx(ctx, fx, {
        fxOnly: true,
        reducedMotion: !!reducedMotion,
        impactScale: impactScales.get(fx.id) ?? 1,
      });
    }
    return;
  }
  const art = getBackdropArt(theme);
  if (art) {
    const composed = getComposedBackdrop(ctx, theme, art);
    if (composed) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(composed, 0, 0);
      ctx.restore();
    } else {
      paintBackdropArt(ctx, theme, art);
    }
  } else {
    ctx.drawImage(getBackdrop(theme, ARENA_WIDTH, ARENA_HEIGHT), 0, 0);
  }
  ctx.imageSmoothingEnabled = true;

  // Aufstellungsbereich
  if (deploy) {
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(240, 196, 106, 0.6)';
    ctx.fillStyle = 'rgba(240, 196, 106, 0.07)';
    roundRect(ctx, PLAYER_ZONE.x0 - 18, PLAYER_ZONE.y0 - 14, PLAYER_ZONE.x1 - PLAYER_ZONE.x0 + 36, PLAYER_ZONE.y1 - PLAYER_ZONE.y0 + 26, 16);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    // Die Trennlinie ist die einzige sichtbare Reihengrenze und liegt exakt
    // auf demselben x wie rowFromX/buildCombatInput (210).
    const frontX = (PLAYER_ZONE.x0 + PLAYER_ZONE.x1) / 2;
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 214, 140, 0.55)';
    ctx.beginPath();
    ctx.moveTo(frontX, PLAYER_ZONE.y0 - 6);
    ctx.lineTo(frontX, PLAYER_ZONE.y1 + 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '600 11px "Pixelify Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255, 214, 140, 0.8)';
    ctx.fillText('HINTEN', frontX - 8, PLAYER_ZONE.y0 + 14);
    ctx.textAlign = 'left';
    ctx.fillText('VORNE', frontX + 8, PLAYER_ZONE.y0 + 14);

    ctx.restore();
  }

  // Mittellinie dezent
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = '#dfe7ff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ARENA_WIDTH / 2, PLAYER_ZONE.y0 - 6);
  ctx.lineTo(ARENA_WIDTH / 2, ARENA_HEIGHT - 14);
  ctx.stroke();
  ctx.restore();

  const units = [...(view?.units ?? [])];
  // Ziehvorschau: gezogene Einheit an der Mausposition zeichnen
  if (input.drag) {
    const dragged = units.find((u) => u.uid === input.drag!.uid);
    if (dragged) {
      units[units.indexOf(dragged)] = { ...dragged, x: input.drag.x, y: input.drag.y };
    }
  }
  if (deploy && input.formation) {
    for (const u of units) {
      const pos = input.formation[u.uid];
      if (!pos) continue;
      const idx = units.indexOf(u);
      units[idx] = { ...u, x: pos.x, y: pos.y };
    }
  }

  // Projektile unter den Figuren zeichnen, damit Treffer im Vordergrund liegen
  for (const p of view?.projectiles ?? []) drawProjectile(ctx, p, time);

  const ultimateFx = (view?.fx ?? []).filter((fx) => fx.kind === 'ultimate');

  // Bei gleicher Tiefe stehen eigene Einheiten vor den Gegnern. Sonst deckt
  // ein großer Gegner den eigenen Helden gerade in der Nahkampfmitte ab.
  units.sort((a, b) => a.y - b.y || (a.side === b.side ? 0 : a.side === 'enemy' ? -1 : 1));

  // Zauber- und Segensformen liegen hinter den Figuren. Große Auren (Sonnen,
  // Lichtkegel) würden sonst Gesichter und Ausrüstung überstrahlen; der
  // Wirker bleibt als Silhouette lesbar. Einschläge, Hiebe und Todesfunken
  // bleiben davor.
  const backgroundFx = (view?.fx ?? []).filter((fx) => fx.kind === 'cast' || fx.kind === 'blessing');
  for (const fx of backgroundFx) drawFx(ctx, fx, { reducedMotion: !!reducedMotion });

  // Alle Ultimate-Inszenierungen liegen hinter sämtlichen Figuren. Damit
  // überstrahlt eine Aura aus der zweiten Reihe nicht die eigene Front, und
  // ein toter Wirker bleibt ein normaler Leichnam statt eines letzten Layers.
  // Mehrere Ultimaten dürfen sich nicht zu einem grellen Vollflächenblitz
  // addieren. Die neueste Bühne erhält den größeren Anteil, ältere werden
  // stärker gedrosselt; die gewichtete Summe bleibt unter dem globalen Budget.
  const ultimateInfo = ultimateFx.map((fx) => ({ fx, stage: vfxFor(fx.abilityId)?.stage }));
  // Alle Bühnen im FX-Fenster, auch roh beendete: Eine ältere Bühne bleibt
  // beschleunigt, solange ihr jüngeres Ultimate noch im Fenster steht. Sonst
  // würde sie nach dem Ende der jüngeren Bühne wieder sichtbar aufpoppen.
  const stageEntries = ultimateInfo.flatMap(({ fx, stage }) => (stage ? [{ fx, stage }] : []));
  let newestStage: (typeof stageEntries)[number] | undefined;
  for (const entry of stageEntries) {
    if (!newestStage || entry.fx.age < newestStage.fx.age) newestStage = entry;
  }
  const overlappingStages = stageEntries.length > 1;
  const plannedStageFx = stageEntries.map((entry) => {
    const timeScale = stageTimeScale(overlappingStages, entry === newestStage);
    return {
      ...entry,
      timeScale,
      visible: entry.fx.age < entry.stage.duration && entry.fx.age * timeScale < entry.stage.duration,
    };
  });
  const visibleStageFx = plannedStageFx.filter((entry) => entry.visible);
  const visibleStageIds = new Set(visibleStageFx.map(({ fx }) => fx.id));
  const stageTimeScales = new Map(visibleStageFx.map(({ fx, timeScale }) => [fx.id, timeScale]));
  // Die neueste sichtbare Bühne ist die primäre und erhält den größeren
  // Budgetanteil; bei gleichem Alter gewinnt wie bisher die erste Bühne.
  let primaryStage: (typeof visibleStageFx)[number] | undefined;
  for (const entry of visibleStageFx) {
    if (!primaryStage || entry.fx.age < primaryStage.fx.age) primaryStage = entry;
  }
  const primaryId = primaryStage?.fx.id;
  const activeStageFlashes = visibleStageFx.filter(
    ({ fx, stage, timeScale }) => fx.age * timeScale < stage.duration * 0.2,
  ).length;
  const activeNonStageFlashes = ultimateInfo.filter(
    ({ fx, stage }) => !stage && fx.age < ULT_MS * LEGACY_ULT_FLASH_T,
  ).length;
  // Auch der 0,12 starke Nicht-Bühnen-Auftakt zählt in dasselbe Budget.
  const [primaryFlash, otherFlash] = stageFlashScales(
    activeStageFlashes + activeNonStageFlashes,
    LEGACY_ULT_FLASH_ALPHA,
  );
  const [primaryTint, otherTint] = stageTintScales(visibleStageFx.length);
  const [primaryArt, otherArt] = stageArtScales(visibleStageFx.length);
  const impactScales = impactLightScales(view?.fx);
  // Die primäre Bühne zuletzt zeichnen: Ältere Bühnen sind gedimmt und dürfen
  // sie nicht überdecken. So behält die neueste Bühne ihr volles Leuchten.
  // Visuell beendete Bühnen nicht erneut zeichnen; sie würden mit dem
  // kleineren Zeitskalenfaktor wieder einen Rest zeichnen.
  const drawableUltimateFx = ultimateInfo
    .filter(({ fx, stage }) => !stage || visibleStageIds.has(fx.id))
    .map(({ fx }) => fx);
  const orderedUltimateFx = primaryStage
    ? [...drawableUltimateFx.filter((fx) => fx.id !== primaryId), primaryStage.fx]
    : drawableUltimateFx;
  for (const fx of orderedUltimateFx) {
    const primary = fx.id === primaryId;
    drawFx(ctx, fx, {
      reducedMotion: !!reducedMotion,
      flashScale: primary ? primaryFlash : otherFlash,
      tintScale: primary ? primaryTint : otherTint,
      screenTimeScale: stageTimeScales.get(fx.id) ?? 1,
      artScale: primary ? primaryArt : otherArt,
    });
  }

  // Nur lebende Wirker werden im zweiten Durchgang nach vorne geholt. Ihre
  // eigene Inszenierung liegt bereits hinter allen Figuren; die Figur selbst
  // bleibt sichtbar, ohne fremde Einheiten zu verdecken.
  const ultimateSources = new Set(
    ultimateFx
      .map((fx) => fx.sourceUid)
      .filter((uid): uid is string => !!uid && units.some((unit) => unit.uid === uid && unit.alive)),
  );
  const drawOne = (unit: ArenaUnitView) => {
    // Sprites werden an der Kante eingerückt, damit Arme, Flügel und Waffen
    // nicht halb außerhalb der Arena liegen. Die Kampfposition bleibt logisch
    // unverändert; nur die Darstellung hält den Sicherheitsabstand ein.
    // Der Zuschlag deckt Ausholbewegungen und Waffenbreite mit ab.
    const half = Math.max(20, unitDisplayHeight(unit) * 0.5 + 18);
    const x = Math.max(half, Math.min(ARENA_WIDTH - half, unit.x));
    const shown = x === unit.x ? unit : { ...unit, x };
    drawUnit(ctx, shown, time, !!reducedMotion, input.hoverUid === unit.uid, input.selectedUid === unit.uid);
  };

  for (const unit of units) {
    if (ultimateSources.has(unit.uid)) continue;
    drawOne(unit);
  }
  for (const unit of units) {
    if (!ultimateSources.has(unit.uid)) continue;
    drawOne(unit);
  }
  for (const fx of view?.fx ?? []) {
    if (fx.kind !== 'ultimate' && fx.kind !== 'cast' && fx.kind !== 'blessing') {
      drawFx(ctx, fx, {
        reducedMotion: !!reducedMotion,
        impactScale: impactScales.get(fx.id) ?? 1,
      });
    }
  }
  for (const text of view?.texts ?? []) drawText(ctx, text);

  // Ggf. Vorschau-Gegner in der Vorbereitung
  for (const p of input.previewUnits ?? []) {
    drawUnit(ctx, p, time, true, false, false);
  }

  if (deploy) {
    ctx.save();
    ctx.fillStyle = 'rgba(200, 214, 255, 0.6)';
    ctx.font = '12px "Pixelify Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Figuren ziehen, um sie aufzustellen', ARENA_WIDTH / 2, ARENA_HEIGHT - 14);
    ctx.restore();
  }
}
