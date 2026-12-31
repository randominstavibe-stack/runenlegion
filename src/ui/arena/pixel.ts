/**
 * Pixel-Renderer für Figuren und Gegner.
 *
 * Alle Figuren – Helden wie Monster – laufen durch dieselbe Pipeline:
 * auf ein grobes Raster herunterrechnen, Farben auf wenige Stufen rastern,
 * Alpha hart beschneiden und anschließend mit abgeschaltetem Smoothing
 * zeichnen. Dadurch teilen sich alle Sprites dieselbe Bildsprache wie die
 * bereits gerasterte Arena, ohne dass die Originalgrafiken ersetzt werden.
 */

/** Kantenlänge eines Spiel-Pixels in Arena-Pixeln. */
export const PIXEL_SIZE = 2;

/** Farbstufen je Kanal (0, 51, … 255). */
const LEVELS = 6;

const step = 255 / (LEVELS - 1);
const LEVEL_TABLE = Array.from({ length: 256 }, (_, i) => Math.round(Math.round(i / step) * step));

/**
 * Rastert die Farben einer Leinwand auf wenige Stufen und schneidet weiche
 * Alpharänder hart ab – aus glatten Verläufen werden sichtbare Pixelstufen.
 */
function quantize(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const data = ctx.getImageData(0, 0, width, height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 110) {
      px[i + 3] = 0;
      continue;
    }
    px[i] = LEVEL_TABLE[px[i]];
    px[i + 1] = LEVEL_TABLE[px[i + 1]];
    px[i + 2] = LEVEL_TABLE[px[i + 2]];
    px[i + 3] = 255;
  }
  ctx.putImageData(data, 0, 0);
}

/**
 * Cache: Quellbild + Zielhöhe -> Pixel-Leinwand. Die Obergrenze deckt auch
 * große Kämpfe mit vielen Arten und Zuständen ab; sonst werfen die vielen
 * Frame-Sätze laufend Bilder aus dem Cache, die im nächsten Animationszyklus
 * sofort wieder gerastert werden müssten (spürbare Ruckler mitten im Kampf).
 */
const spriteCache = new Map<string, HTMLCanvasElement>();
const CACHE_LIMIT = 1600;

/**
 * Rastert ein Bild auf eine grobe Leinwand. Die Rückgabe ist bereits die
 * Pixel-Fassung (ein Bildpunkt = ein Block), nicht die hochskalierte Version.
 */
function pixelCanvas(
  source: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number },
  destHeight: number,
  pixelSize = PIXEL_SIZE,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const srcW = source.naturalWidth ?? source.width;
  const srcH = source.naturalHeight ?? source.height;
  if (!srcW || !srcH || destHeight <= 0) return null;
  const artH = Math.max(8, Math.round(destHeight / pixelSize));
  const artW = Math.max(8, Math.round((srcW / srcH) * artH));

  const low = document.createElement('canvas');
  low.width = artW;
  low.height = artH;
  const ctx = low.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Die Originale sind dunkel schattierte Anime-Sprites. Ohne Anhebung
  // verschmelzen Gesicht und Rüstung beim Herunterrechnen zu dunklen Flecken;
  // etwas Helligkeit, Kontrast und Sättigung halten die Silhouette lesbar.
  try {
    ctx.filter = 'brightness(1.14) contrast(1.12) saturate(1.18)';
  } catch {
    /* Filter nicht unterstützt */
  }
  ctx.drawImage(source, 0, 0, artW, artH);
  try {
    ctx.filter = 'none';
  } catch {
    /* ignorieren */
  }

  quantize(ctx, artW, artH);
  return low;
}

function cacheKey(base: string, destHeight: number, pixelSize: number): string {
  return `${base}|${Math.round(destHeight)}|${pixelSize}`;
}

function remember(key: string, canvas: HTMLCanvasElement): HTMLCanvasElement {
  spriteCache.set(key, canvas);
  if (spriteCache.size > CACHE_LIMIT) {
    const first = spriteCache.keys().next().value;
    if (first != null) spriteCache.delete(first);
  }
  return canvas;
}

/**
 * Pixel-Fassung eines Bildes für eine bestimmte Anzeigehöhe. Wird pro Bild
 * und Höhe nur einmal berechnet; danach zeichnet der Renderer die Leinwand
 * mit `imageSmoothingEnabled = false` beliebig oft.
 */
export function getPixelImage(image: HTMLImageElement, destHeight: number): HTMLCanvasElement | null {
  if (!image.complete || image.naturalWidth === 0) return null;
  const key = cacheKey(image.currentSrc || image.src, destHeight, PIXEL_SIZE);
  const cached = spriteCache.get(key);
  if (cached) {
    // LRU: kürzlich gezeichnete Bilder bleiben auch in langen Kämpfen im Cache.
    spriteCache.delete(key);
    spriteCache.set(key, cached);
    return cached;
  }
  const canvas = pixelCanvas(image, destHeight);
  return canvas ? remember(key, canvas) : null;
}

/**
 * Pixel-Porträt für DOM-Ansichten (Team, Belohnungen, Auswahl). Liefert eine
 * Data-URL, damit vorhandene `<img>`-Styles unverändert weiterlaufen.
 */
const portraitCache = new Map<string, string>();
const portraitPending = new Map<string, Promise<string | null>>();

export function pixelPortraitUrl(imageUrl: string, destHeight: number): Promise<string | null> {
  const key = cacheKey(imageUrl, destHeight, PIXEL_SIZE);
  const cached = portraitCache.get(key);
  if (cached) return Promise.resolve(cached);
  const pending = portraitPending.get(key);
  if (pending) return pending;
  if (typeof Image === 'undefined' || typeof document === 'undefined') return Promise.resolve(null);

  const task = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      // Porträts stehen viel kleiner als die Arena-Sprites: mit einem
      // Bildpunkt je Anzeigepixel bleiben Gesicht und Ausrüstung erkennbar.
      const canvas = pixelCanvas(img, destHeight, 1);
      if (!canvas) {
        resolve(null);
        return;
      }
      // Die Leinwand ist hier bereits einen Bildpunkt je Anzeigepixel groß.
      const out = document.createElement('canvas');
      out.width = canvas.width;
      out.height = canvas.height;
      const ctx = out.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 0, 0, out.width, out.height);
      const url = out.toDataURL('image/png');
      portraitCache.set(key, url);
      resolve(url);
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
  portraitPending.set(key, task);
  task.finally(() => portraitPending.delete(key));
  return task;
}
