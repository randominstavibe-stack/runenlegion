import type { ArenaUnitView } from './timeline';
import { figureEffects, type FigureEffect } from './statusVisuals';

/**
 * Zeichnet den Figure-Sprite und legt Status-Tints ausschließlich auf die
 * tatsächliche Sprite-Silhouette.
 *
 * Der direkte Weg über einen Farboval über der Szene färbt auch Boden und
 * Nachbarn. Deshalb wird der Sprite zuerst auf eine transparente Maske
 * gezeichnet, die Maske nach dem Kopieren der unveränderten Figur direkt zur
 * farbigen Silhouette umgefärbt und mit dem `color`- und `multiply`-Blend
 * über die Figur gelegt wird. Die Figur behält dadurch ihre Schattierung,
 * während der Tint an ihren Alphagrenzen endet.
 *
 * Die Maske ist auf die Sprite-Bounding-Box begrenzt; gebackene Frames melden
 * ihre tatsächliche Pixelgröße, damit nur ein schmaler Rand für Kontur und
 * Raster übrig bleibt. Eine volle Arenafläche pro Figur wäre bei mehreren
 * gleichzeitig getönten Figuren sichtbar teuer.
 */

interface Scratch {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

/**
 * Arbeitsleinwand je Figurgröße. Früher teilten sich alle Figuren zwei Puffer,
 * die bei jedem Größenwechsel neu dimensioniert wurden; das Zurücksetzen der
 * Leinwandgröße verwirft aber den kompletten Puffer und kostet in jedem Frame
 * mit mehreren Figurengrößen spürbar Zeit. Der Pool hält die Puffer deshalb je
 * Größe fest.
 */
const scratchPool = new Map<string, Scratch>();
const SCRATCH_LIMIT = 32;

function scratchFor(width: number, height: number): Scratch | null {
  if (typeof document === 'undefined') return null;
  const key = `${width}x${height}`;
  const existing = scratchPool.get(key);
  if (existing) {
    scratchPool.delete(key);
    scratchPool.set(key, existing);
    return existing;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const scratch: Scratch = { canvas, ctx };
  scratchPool.set(key, scratch);
  if (scratchPool.size > SCRATCH_LIMIT) {
    const oldest = scratchPool.keys().next().value;
    if (oldest !== undefined) scratchPool.delete(oldest);
  }
  return scratch;
}

function reset(ctx: CanvasRenderingContext2D, smoothing: boolean, tx = 0, ty = 0) {
  // Immer in Gerätekoordinaten löschen. Ein `clearRect` unter der Verschiebung
  // ließ den linken und oberen Rand stehen; die Reste der vorigen Figur wurden
  // dadurch als minimal versetzte Kopie mitgezeichnet („Nachzieher“).
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(1, 0, 0, 1, tx, ty);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = smoothing;
}

/**
 * Box um die Figur. Gebackene Frames melden ihre tatsächliche Pixelgröße als
 * `ink`; dann bleibt nur ein schmaler Rand für Kontur und 2-px-Raster. Ohne
 * `ink` (Standbild-Fallback mit Pose-Auslenkern) bleibt die Box großzügig.
 */
function spriteBox(
  unit: ArenaUnitView,
  width: number,
  height: number,
  ink?: { w: number; h: number },
) {
  if (ink) {
    // drawFrameImage setzt den Fußpunkt auf das 2-px-Raster (max. 1 px
    // Versatz) und zeichnet die Kontur 2 px versetzt darum.
    const left = Math.floor(unit.x - ink.w / 2 - 6);
    const top = Math.floor(unit.y - ink.h - 6);
    return {
      left,
      top,
      width: Math.ceil(unit.x + ink.w / 2 + 6) - left,
      height: Math.ceil(unit.y + 6) - top,
    };
  }
  const pad = Math.ceil(Math.max(width, height) * 0.25) + 12;
  return {
    left: Math.floor(unit.x - width / 2 - pad),
    top: Math.floor(unit.y - height - pad),
    width: Math.ceil(width + pad * 2),
    height: Math.ceil(height + pad * 2),
  };
}

/**
 * Zeichnet die Figur. Meldet der Frame-Pfad über `record`, was er gezeichnet
 * hat (Frame, Blickrichtung, Kontur, Deckkraft und Fußpunkt), lässt sich das
 * pixelgenaue Sprite-Bild samt getönter Silhouette zwischenspeichern.
 */
export type TintDraw = (
  target: CanvasRenderingContext2D,
  record?: (key: string, anchorX: number, anchorY: number) => void,
) => void;

/**
 * Zwischengespeicherte Sprite-Bilder und getönte Silhouetten.
 *
 * Bisher wurde in jedem Frame eine kleine Arbeitsleinwand neu beschrieben
 * (Figur zeichnen, zur Silhouette umfärben) und sofort wieder auf die Arena
 * kopiert. Der Canvas-Treiber muss eine gerade geänderte Leinwand aber jedes
 * Mal neu abgleichen; das kostete pro getönter Figur ein Vielfaches eines
 * normalen Zeichenaufrufs. Fertige Bilder ändern sich innerhalb eines
 * Animationsframes nicht mehr und werden deshalb nur noch gelesen. Das
 * Ergebnis bleibt pixelgleich, weil weiterhin dieselbe Rasterung durch die
 * Maskenleinwand läuft.
 */
const spriteCache = new Map<string, HTMLCanvasElement>();
const silhouetteCache = new Map<string, HTMLCanvasElement>();
const SPRITE_LIMIT = 128;
const SILHOUETTE_LIMIT = 160;

function lruGet(cache: Map<string, HTMLCanvasElement>, key: string): HTMLCanvasElement | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

function lruPut(
  cache: Map<string, HTMLCanvasElement>,
  limit: number,
  key: string,
  canvas: HTMLCanvasElement,
): void {
  cache.set(key, canvas);
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

/** Rastert die Figur wie bisher in die Maskenleinwand (Kasten-Koordinaten). */
function paintSprite(
  target: CanvasRenderingContext2D,
  smoothing: boolean,
  box: { left: number; top: number; width: number; height: number },
  drawSprite: TintDraw,
  record?: (key: string, anchorX: number, anchorY: number) => void,
): void {
  reset(target, smoothing, -box.left, -box.top);
  drawSprite(target, record);
}

/** Färbt eine fertige Maske direkt zur getönten Silhouette um. */
function tintMaskInPlace(
  target: CanvasRenderingContext2D,
  box: { width: number; height: number },
  bodyEffects: FigureEffect[],
): void {
  target.setTransform(1, 0, 0, 1, 0, 0);
  target.globalAlpha = 1;
  target.globalCompositeOperation = 'source-in';
  if (bodyEffects.length === 1) {
    target.fillStyle = bodyEffects[0].tint;
  } else {
    const bands = target.createLinearGradient(0, 0, 0, box.height);
    bodyEffects.forEach((effect, index) => {
      bands.addColorStop(index / (bodyEffects.length - 1), effect.tint);
    });
    target.fillStyle = bands;
  }
  target.fillRect(0, 0, box.width, box.height);
  target.globalCompositeOperation = 'source-over';
}

export function drawSpriteWithStatusTint(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  height: number,
  width: number,
  time: number,
  reduced: boolean,
  drawSprite: TintDraw,
  ink?: { w: number; h: number },
) {
  const effects = unit.alive ? figureEffects(unit) : [];
  if (!effects.length) {
    drawSprite(ctx);
    return;
  }

  const box = spriteBox(unit, width, height, ink);
  const mask = scratchFor(box.width, box.height);
  if (!mask) {
    drawSprite(ctx);
    return;
  }

  // Die Figur einmal in die kleine Arbeitsmaske malen. Der Frame-Pfad meldet
  // dabei, was er gezeichnet hat; ohne Frame (Standbild-Pfad) bleibt der
  // bisherige Weg.
  let art = '';
  let anchorX = 0;
  let anchorY = 0;
  paintSprite(mask.ctx, ctx.imageSmoothingEnabled, box, drawSprite, (key, ax, ay) => {
    if (art) return;
    art = key;
    anchorX = ax;
    anchorY = ay;
  });

  // Ein Tint-Layer pro Figur, nicht pro Effekt: Bei mehreren Zuständen wird
  // die Silhouette in farbige Bänder getönt. Die Partikel bleiben pro Effekt
  // erhalten; die Zeichenkosten steigen dadurch nicht mit der Statuszahl.
  // Der Schild dominiert den Körper-Tint nicht, wenn zusätzlich Frost, Brand
  // oder Gift aktiv ist; sein Dom und seine Partikel bleiben trotzdem sichtbar.
  const bodyEffects = effects.some((effect) => effect.id !== 'shield')
    ? effects.filter((effect) => effect.id !== 'shield')
    : effects;

  let spriteCanvas: HTMLCanvasElement | null = null;
  let silhouette: HTMLCanvasElement | null = null;
  if (art && typeof document !== 'undefined') {
    // Die Lage geht nur relativ zum Kasten ein: Ob eine Figur zwei Pixel
    // weiter links steht, ändert das Bild nicht, nur seinen Platz auf der
    // Arena.
    const spriteKey = `${art}|${anchorX - box.left},${anchorY - box.top}|${box.width}x${box.height}`;
    spriteCanvas = lruGet(spriteCache, spriteKey) ?? null;
    if (!spriteCanvas) {
      const canvas = document.createElement('canvas');
      canvas.width = box.width;
      canvas.height = box.height;
      const sctx = canvas.getContext('2d');
      if (sctx) {
        paintSprite(sctx, ctx.imageSmoothingEnabled, box, drawSprite);
        lruPut(spriteCache, SPRITE_LIMIT, spriteKey, canvas);
        spriteCanvas = canvas;
      }
    }
    if (spriteCanvas) {
      const silhouetteKey = `${spriteKey}|${bodyEffects.map((effect) => effect.id).join('+')}`;
      silhouette = lruGet(silhouetteCache, silhouetteKey) ?? null;
      if (!silhouette) {
        const canvas = document.createElement('canvas');
        canvas.width = box.width;
        canvas.height = box.height;
        const octx = canvas.getContext('2d');
        if (octx) {
          octx.drawImage(spriteCanvas, 0, 0);
          tintMaskInPlace(octx, box, bodyEffects);
          lruPut(silhouetteCache, SILHOUETTE_LIMIT, silhouetteKey, canvas);
          silhouette = canvas;
        }
      }
    }
  }

  const tintAlpha = Math.max(...bodyEffects.map((effect) => effect.tintAlpha));
  const pulse = reduced ? 0.9 : 0.82 + 0.18 * Math.sin(time / 600 + tintAlpha * 10);

  if (spriteCanvas && silhouette) {
    // Die unveränderte Figur zuerst auf die Arena (nicht weichzeichnen: sie
    // wurde bereits pixelgenau gerastert), dann die getönte Silhouette
    // darüberlegen.
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spriteCanvas, box.left, box.top);
    ctx.save();
    // `color` erhält die Schattierung und wirkt auch auf dunklen Rüstungen;
    // der kleine Multiply-Anteil färbt zusätzlich weiße Highlights.
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = tintAlpha * pulse;
    ctx.drawImage(silhouette, box.left, box.top);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = tintAlpha * 0.18 * pulse;
    ctx.drawImage(silhouette, box.left, box.top);
    ctx.restore();
    ctx.restore();
    return;
  }

  // Standbild-Fallback oder Umgebung ohne DOM: Maske wie bisher verwenden.
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(mask.canvas, box.left, box.top);
  tintMaskInPlace(mask.ctx, box, bodyEffects);
  ctx.save();
  ctx.globalCompositeOperation = 'color';
  ctx.globalAlpha = tintAlpha * pulse;
  ctx.drawImage(mask.canvas, box.left, box.top);
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = tintAlpha * 0.18 * pulse;
  ctx.drawImage(mask.canvas, box.left, box.top);
  ctx.restore();
  ctx.restore();
}
