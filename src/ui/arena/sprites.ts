import type { EnemySpriteKind } from '../../game/types';
import type { SpriteState } from './frameCounts';
import { enemyFramesFor, getEnemyArt } from './enemyAssets';
import { getPixelImage, PIXEL_SIZE } from './pixel';
import type { ArenaUnitView } from './timeline';

/**
 * Zeichnen der Arena-Figuren.
 *
 * Helden und Gegner laufen über ihre gebackenen Frame-Sätze und fallen auf das
 * pixelierte Standbild zurück, solange ein Satz noch lädt. Die Pose- und
 * Frame-Auswahl liegt hier statt im Renderer, der nur noch Layout, Effekte und
 * UI-Auszeichnung übernimmt.
 */

/* ------------------------------------------------------------------ */
/* Heldenfiguren (Pixel-Fassung aus dem Originaldesign)                */
/* ------------------------------------------------------------------ */

/** Zwischengespeicherte Pixeldaten der kleinen Pixel-Leinwände. */
const pixelDataCache = new WeakMap<HTMLCanvasElement, ImageData>();
/** Eine Arbeitsleinwand je Spritegröße für die Farbfilter-Fassung. */
const filteredCanvasCache = new Map<string, { canvas: HTMLCanvasElement; img: ImageData }>();

/**
 * Wendet `brightness(k) saturate(s)` auf die Pixel einer kleinen Sprite-Leinwand
 * an. Das ersetzt den teuren `ctx.filter`-Pfad: Canvas-Filter zwingen Chrome zu
 * einem eigenen Filterdurchgang pro `drawImage` und bremsen das Ultimate-Fenster
 * auf etwa 20 fps. Die Werte werden wie im Canvas-Filter nacheinander berechnet
 * und jeweils auf 0..255 begrenzt (Abweichung höchstens 1 Farbstufe).
 */
function filteredPixelCanvas(
  pixel: HTMLCanvasElement,
  brightness: number,
  saturation: number,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = pixel.width;
  const h = pixel.height;
  if (w <= 0 || h <= 0) return null;
  let source = pixelDataCache.get(pixel);
  if (!source) {
    const sctx = pixel.getContext('2d');
    if (!sctx) return null;
    source = sctx.getImageData(0, 0, w, h);
    pixelDataCache.set(pixel, source);
  }
  const key = `${w}x${h}`;
  let entry = filteredCanvasCache.get(key);
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const octx = canvas.getContext('2d');
    if (!octx) return null;
    entry = { canvas, img: octx.createImageData(w, h) };
    filteredCanvasCache.set(key, entry);
  }
  const src = source.data;
  const out = entry.img.data;
  // Sättigungsmatrix nach CSS/Skia (Luminanzanteile 0,213 / 0,715 / 0,072).
  const s = saturation;
  const cr = 0.213;
  const cg = 0.715;
  const cb = 0.072;
  const fl = 1 - s;
  const m00 = cr + (1 - cr) * s;
  const m01 = cg * fl;
  const m02 = cb * fl;
  const m10 = cr * fl;
  const m11 = cg + (1 - cg) * s;
  const m12 = cb * fl;
  const m20 = cr * fl;
  const m21 = cg * fl;
  const m22 = cb + (1 - cb) * s;
  const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (a === 0) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }
    // Beide Filterstufen begrenzen wie der Canvas-Filter zwischen den Schritten.
    const r = Math.min(255, src[i] * brightness);
    const g = Math.min(255, src[i + 1] * brightness);
    const b = Math.min(255, src[i + 2] * brightness);
    out[i] = clamp255(m00 * r + m01 * g + m02 * b);
    out[i + 1] = clamp255(m10 * r + m11 * g + m12 * b);
    out[i + 2] = clamp255(m20 * r + m21 * g + m22 * b);
    out[i + 3] = a;
  }
  const octx = entry.canvas.getContext('2d');
  if (!octx) return null;
  octx.putImageData(entry.img, 0, 0);
  return entry.canvas;
}

interface Pose {
  dx: number;
  dy: number;
  rot: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  flash: number;
  glow: number;
}

export function poseFor(unit: ArenaUnitView, time: number, reduced: boolean): Pose {
  const t = time / 1000;
  const pose: Pose = {
    dx: 0,
    dy: 0,
    rot: 0,
    scaleX: 1,
    scaleY: 1,
    alpha: unit.alive ? 1 : 0.72,
    flash: unit.hitFlash,
    glow: 0,
  };
  if (!unit.alive) {
    pose.rot = 1.35;
    pose.dy = 6;
    pose.alpha = 0.62;
    return pose;
  }
  const p = unit.actionProgress;
  switch (unit.action) {
    case 'walk':
      pose.dy = reduced ? 0 : -Math.abs(Math.sin(t * 8)) * 2.2;
      pose.rot = reduced ? 0 : Math.sin(t * 4) * 0.02;
      break;
    case 'run':
      pose.dy = reduced ? 0 : -Math.abs(Math.sin(t * 13)) * 4;
      pose.rot = reduced ? 0 : 0.07;
      break;
    case 'attack':
      pose.dx = Math.sin(p * Math.PI) * 18;
      pose.rot = -0.05 + Math.sin(p * Math.PI) * 0.12;
      pose.scaleY = 1 - Math.sin(p * Math.PI) * 0.04;
      break;
    case 'cast':
      pose.dy = -3 - Math.sin(p * Math.PI) * 3;
      pose.rot = -0.05;
      pose.glow = 1;
      break;
    case 'hit':
      pose.dx = -Math.sin(p * Math.PI) * 7;
      pose.rot = -0.07 * Math.sin(p * Math.PI);
      break;
    case 'dodge':
      pose.dx = -14 * Math.sin(p * Math.PI);
      pose.alpha = 0.85;
      break;
    case 'block':
      pose.scaleX = 1.05;
      pose.scaleY = 0.96;
      pose.rot = 0.03;
      break;
    case 'victory':
      pose.dy = -Math.abs(Math.sin(p * Math.PI * 2)) * 7;
      pose.rot = Math.sin(p * Math.PI * 2) * 0.05;
      pose.glow = 0.8;
      break;
    default:
      pose.dy = -Math.sin(t * 2.1) * 1.4;
      pose.scaleY = 1 + Math.sin(t * 2.1) * 0.012;
  }
  return pose;
}

/* ------------------------- Frame-Sätze (PNG) ------------------------- */

/** Wiedergabegeschwindigkeit der Schleifen-Zustände (Frames pro Sekunde). */
const LOOP_FPS: Partial<Record<SpriteState, number>> = { idle: 6, walk: 11, run: 16 };

/** Zustand, für den ein Frame-Satz gesucht wird. */
export function frameState(unit: ArenaUnitView): SpriteState {
  // `action` ist bereits die Animation; der Tod hängt an `alive`, nicht an
  // einer eigenen Aktion.
  return unit.alive ? unit.action : 'death';
}

export function pickFrameIndex(
  state: SpriteState,
  progress: number,
  travel: number,
  time: number,
  count: number,
): number {
  if (count <= 0) return 0;
  // Lauf- und Gehzyklus hängen am zurückgelegten Weg, nicht an der Uhr: Die
  // Füße treten dadurch genau im Verhältnis zur Bewegung auf und rutschen
  // weder bei Tempowechseln noch beim Start eines neuen Wegsegments.
  if (state === 'walk' || state === 'run') {
    const cycle = state === 'run' ? 132 : 88;
    if (travel > 0) return Math.floor((travel / cycle) * count) % count;
    // Gegner bewegen sich ohne Wegmessung; ihr Zyklus läuft über die Uhr.
    const fps = state === 'run' ? 16 : 11;
    return Math.floor((time / 1000) * fps) % count;
  }
  const fps = LOOP_FPS[state];
  if (fps) {
    return Math.floor((time / 1000) * fps) % count;
  }
  const p = Math.max(0, Math.min(0.999, progress));
  return Math.floor(p * count);
}

export function pickFrame(frames: HTMLImageElement[], unit: ArenaUnitView, state: SpriteState, time: number): HTMLImageElement | null {
  if (!frames.length) return null;
  return frames[pickFrameIndex(state, unit.actionProgress, unit.travel, time, frames.length)] ?? frames[0];
}

/**
 * Die Sheet-Designs sind mit Blick nach links gezeichnet (Waffe auf der
 * Bildlinken). `facing` beschreibt die physische Richtung (1 = nach rechts),
 * gezeichnet wird deshalb spiegelverkehrt dazu.
 */
function artFacing(facing: 1 | -1): 1 | -1 {
  return facing === 1 ? -1 : 1;
}

/**
 * Schwarze Silhouette eines bereits gerasterten Sprites, einmal pro Sprite
 * erzeugt. Die Kontur darf nicht von `ctx.filter` abhängen: Wo der Filter
 * fehlt (ältere Safari-/WebView-Fassungen), zeichnete der Renderer sonst vier
 * farbige Kopien mit 45 % Deckkraft minimal versetzt nach – genau der
 * Nachzieher, den die Kontur verhindern soll. Das Ergebnis ist ein winziges
 * Canvas in der Größe des Pixelbildes; der WeakMap-Schlüssel ist der Sprite
 * selbst, damit die Silhouette mit ihm verworfen wird.
 */
const outlineCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

function outlineOf(pixel: HTMLCanvasElement): HTMLCanvasElement | null {
  const cached = outlineCache.get(pixel);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = pixel.width;
  canvas.height = pixel.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pixel, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  outlineCache.set(pixel, canvas);
  return canvas;
}

/**
 * Pixelmaße eines gebackenen Frames: dieselbe Rechnung wie pixelCanvas
 * (artH/artW, mindestens 8), damit Maske und Zeichnen nie auseinanderlaufen.
 */
function framePixelSize(
  img: HTMLImageElement,
  height: number,
  baseHeight: number,
): { displayH: number; w: number; h: number } {
  const scale = height / (baseHeight || img.naturalHeight);
  const displayH = Math.max(8, Math.round((img.naturalHeight * scale) / PIXEL_SIZE) * PIXEL_SIZE);
  const artH = Math.max(8, Math.round(displayH / PIXEL_SIZE));
  const artW = Math.max(8, Math.round((img.naturalWidth / img.naturalHeight) * artH));
  return { displayH, w: artW * PIXEL_SIZE, h: artH * PIXEL_SIZE };
}

/**
 * Tatsächliche Anzeigegröße eines gebackenen Frames in Arena-Pixeln, wie sie
 * drawFrameImage rastert. Null, solange das Bild nicht geladen oder die
 * Pixel-Fassung nicht verfügbar ist; dann gilt die großzügige Ersatz-Box.
 */
export function frameInk(
  img: HTMLImageElement | null,
  height: number,
  baseHeight: number,
): { w: number; h: number } | null {
  if (!img || !img.complete || !img.naturalWidth || !img.naturalHeight) return null;
  const dims = framePixelSize(img, height, baseHeight);
  if (!getPixelImage(img, dims.displayH)) return null;
  return { w: dims.w, h: dims.h };
}

/** Anzeigegröße des Gegnerframes, den drawEnemy für diesen Zustand wählt. */
export function enemyInk(
  kind: EnemySpriteKind | null,
  action: SpriteState,
  progress: number,
  time: number,
  height: number,
): { w: number; h: number } | null {
  const art = kind ? getEnemyArt(kind) : null;
  if (!kind || !art) return null;
  const frames = enemyFramesFor(kind, action);
  if (!frames.length) return null;
  const frame = frames[pickFrameIndex(action, progress, 0, time, frames.length)] ?? frames[0];
  return frameInk(frame, height, art.naturalHeight);
}

/**
 * Zeichnet einen echten Frame. Maßstab relativ zur Höhe von base.png, Fußpunkt
 * auf (x, y), waagerecht zentriert – die Frames bringen Pose und Verschiebung
 * selbst mit, daher keine zusätzliche Rotation oder Stauchung.
 */
export function drawFrameImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  facing: 1 | -1,
  height: number,
  baseHeight: number,
  alpha: number,
  flash: number,
  outline = false,
  /** Meldet Frame und Fußpunkt an den Status-Tint, damit er die Silhouette cachen kann. */
  record?: (key: string, anchorX: number, anchorY: number) => void,
): boolean {
  const pixel = getPixelImage(img, framePixelSize(img, height, baseHeight).displayH);
  if (!pixel) return false;
  const w = pixel.width * PIXEL_SIZE;
  const h = pixel.height * PIXEL_SIZE;
  const snap = (v: number) => Math.round(v / PIXEL_SIZE) * PIXEL_SIZE;
  // Der Trefferblitz ändert die Farben des Sprites (eigene Filterfassung).
  // Solange er läuft, wird nichts gemeldet: Der Status-Tint malt die Figur
  // dann frisch in seine Maske, statt ein zwischengespeichertes Bild ohne
  // Blitz wiederzuverwenden.
  if (flash <= 0) {
    record?.(
      `${img.currentSrc || img.src}|${facing}|${height}|${baseHeight}|${alpha}|${outline ? 1 : 0}`,
      snap(x),
      snap(y),
    );
  }
  ctx.save();
  ctx.translate(snap(x), snap(y));
  ctx.scale(artFacing(facing), 1);
  if (alpha < 1) ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = false;
  if (outline) {
    // Schmale dunkle Kontur trennt dicht stehende Figuren und helle Auren
    // voneinander, ohne einen zweiten Sprite zu zeichnen. Die vier Offsets
    // liegen auf demselben 2-px-Raster wie das Pixelbild. Die Kontur ist
    // schwarz und bleibt auch beim Trefferblitz schwarz; sie braucht keinen
    // eigenen Filterdurchgang.
    const silhouette = outlineOf(pixel);
    if (silhouette) {
      ctx.save();
      ctx.globalAlpha *= 0.45;
      for (const [dx, dy] of [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ] as const) {
        ctx.drawImage(silhouette, -w / 2 + dx, -h + dy, w, h);
      }
      ctx.restore();
    }
  }
  // Dezenter als beim Standbild: die Frames zeigen die Trefferreaktion bereits
  // selbst. Die Aufhellung läuft über eine kleine eingefärbte Pixel-Fassung
  // statt über den langsamen Canvas-Filter.
  const shown =
    flash > 0
      ? filteredPixelCanvas(pixel, 1 + flash * 0.55, 1 - flash * 0.1) ?? pixel
      : pixel;
  ctx.drawImage(shown, -w / 2, -h, w, h);
  ctx.restore();
  return true;
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  unit: ArenaUnitView,
  height: number,
  baseHeight: number,
  alpha: number,
  flash: number,
  outline = false,
  record?: (key: string, anchorX: number, anchorY: number) => void,
): boolean {
  return drawFrameImage(
    ctx,
    img,
    unit.x,
    unit.y,
    unit.facing,
    height,
    baseHeight,
    alpha,
    flash,
    outline,
    record,
  );
}

/**
 * Standbild-Fallback, solange die Frame-Sätze noch laden (oder ein Frame
 * fehlt). Es wird dieselbe Pixel-Fassung benutzt, damit der Wechsel zur
 * Animation keine andere Bildsprache zeigt.
 */
export function drawHero(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  unit: ArenaUnitView,
  height: number,
  pose: Pose,
) {
  const displayH = Math.max(8, Math.round(height / PIXEL_SIZE) * PIXEL_SIZE);
  const pixel = getPixelImage(img, displayH);
  if (!pixel) return;
  const w = pixel.width * PIXEL_SIZE;
  const h = pixel.height * PIXEL_SIZE;
  const snap = (v: number) => Math.round(v / PIXEL_SIZE) * PIXEL_SIZE;
  ctx.save();
  ctx.translate(snap(unit.x + pose.dx * unit.facing), snap(unit.y + pose.dy));
  ctx.scale(artFacing(unit.facing), 1);
  ctx.rotate(pose.rot);
  ctx.scale(pose.scaleX, pose.scaleY);
  if (pose.alpha < 1) ctx.globalAlpha = pose.alpha;
  ctx.imageSmoothingEnabled = false;
  let shown = pixel;
  if (pose.flash > 0 && !pose.glow) {
    shown =
      filteredPixelCanvas(pixel, 1 + pose.flash * 1.4, 1 - pose.flash * 0.2) ?? pixel;
  } else if (pose.glow > 0) {
    shown =
      filteredPixelCanvas(pixel, 1 + pose.glow * 0.12, 1 + pose.glow * 0.3) ?? pixel;
  }
  ctx.drawImage(shown, -w / 2, -h, w, h);
  ctx.restore();
}


/* ------------------------------------------------------------------ */
/* Gegnerfiguren                                                       */
/* ------------------------------------------------------------------ */

/**
 * Setzt ein fertig gerastertes Gegnerbild in die Arena: Fußpunkt auf (x, y),
 * waagerecht zentriert, mit Geh-Wippen, Angriffs-Ausfall und Treffer-/Todes-
 * reaktion. `facing` bestimmt Blickrichtung (Spiegelung) und Ausfallrichtung.
 */
function drawEnemySprite(
  ctx: CanvasRenderingContext2D,
  pixel: HTMLCanvasElement,
  x: number,
  y: number,
  facing: 1 | -1,
  action: SpriteState,
  progress: number,
  time: number,
): void {
  const w = pixel.width * PIXEL_SIZE;
  const h = pixel.height * PIXEL_SIZE;
  const bob = action === 'walk' || action === 'run' ? -Math.abs(Math.sin(time / 130)) * 3 : -Math.sin(time / 420) * 1.4;
  const lunge = action === 'attack' ? Math.sin(progress * Math.PI) * 12 : 0;
  const snap = (v: number) => Math.round(v / PIXEL_SIZE) * PIXEL_SIZE;
  ctx.save();
  ctx.translate(snap(x + lunge * facing), snap(y + bob));
  // Die Gegnerdesigns schauen nach links; bei Blick nach rechts spiegeln.
  ctx.scale(facing === -1 ? 1 : -1, 1);
  if (action === 'death') {
    ctx.rotate(1.3 * Math.min(1, progress * 1.2));
    ctx.globalAlpha = 0.6;
  } else if (action === 'hit') {
    ctx.translate(-Math.sin(progress * Math.PI) * 5, 0);
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pixel, -w / 2, -h, w, h);
  ctx.restore();
}

/**
 * Setzt den Gegner in die Arena: zuerst als gebackenen Frame, sonst als
 * pixelierte Standbild-Fassung, solange der Frame-Satz noch lädt. Jede der
 * zwölf Arten hat einen eigenen Satz; `sprites.test.ts` sichert beide Quellen
 * ab. Ohne geladenes Standbild bleibt die Figur für den Frame unsichtbar.
 */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  kind: EnemySpriteKind | null,
  x: number,
  y: number,
  height: number,
  facing: 1 | -1,
  action: SpriteState,
  progress: number,
  time: number,
  record?: (key: string, anchorX: number, anchorY: number) => void,
): void {
  const art = kind ? getEnemyArt(kind) : null;
  if (!art) return;
  // Gebackene Gegnerframes: Angriff, Zauber, Tod und Bewegung stecken bereits
  // in den Bildern. Nur solange ein Satz lädt, zeigt der Renderer das
  // Standbild mit der alten prozeduralen Reaktion.
  const frames = kind ? enemyFramesFor(kind, action) : [];
  if (frames.length) {
    const frame = frames[pickFrameIndex(action, progress, 0, time, frames.length)] ?? frames[0];
    const alpha = action === 'death' ? 0.72 : 1;
    // Dieselbe schmale dunkle Kontur wie bei den Helden: In der Nahkampftraube
    // trennen sich sonst zwei gleichfarbige Monster (z. B. zwei Wölfe) zu einer
    // einzigen Silhouette. Der Tod bleibt ohne Kontur, damit der Frame weich fällt.
    if (drawFrameImage(ctx, frame, x, y, facing, height, art.naturalHeight, alpha, 0, action !== 'death', record)) return;
  }
  const displayH = Math.max(8, Math.round(height / PIXEL_SIZE) * PIXEL_SIZE);
  const pixel = getPixelImage(art, displayH);
  if (!pixel) return;
  drawEnemySprite(ctx, pixel, x, y, facing, action, progress, time);
}
