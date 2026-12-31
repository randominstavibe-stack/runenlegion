import { maxTier } from '../../game/data/classes';
import type { ClassId } from '../../game/types';
import { SPRITE_FRAMES, type SpriteState } from './frameCounts';

/**
 * Sprite-Pipeline.
 *
 * Quelle der Figuren sind die Charakter-Designs im Sheet-Stil
 * (`public/assets/characters/<klasse>/tier_<n>/`): die vier Sheet-Klassen aus
 * dem Evolutions-Sheet, die vier Support-Klassen aus eigenen Reihen im selben
 * Stil (`tools/import_row.py`). Die Originale liegen als `base.png` vor; die
 * Animationsframes werden mit
 * `tools/build_frames.py` aus genau diesen Originalen gebacken und als
 * `<klasse>_t<stufe>_<zustand>_<index>.png` abgelegt.
 *
 * Der Renderer lädt die Frames eines Zustands beim ersten Bedarf und zeichnet
 * sie; `preloadFrames` fordert sie beim Kampfstart vorab an. Fehlt ein
 * Frame-Satz, fällt er auf das pixelierte Standbild (`base.png`) zurück. Die
 * Frames einer Klasse teilen sich eine Leinwand: Figur waagerecht zentriert,
 * Füße auf der Unterkante. Dadurch genügt der Maßstab
 * `Zielhöhe / Höhe von base.png`, um sie fußpunktgenau zu zeichnen.
 */

/**
 * Stufe, auf die sich alle Pfade beziehen: je Klasse auf die vorhandenen
 * Evolutionsstufen geklemmt. Eine Anfrage oberhalb der letzten Stufe würde
 * sonst in einen nicht vorhandenen Ordner zeigen.
 */
export function tierOf(classId: ClassId, tier: number): number {
  return Math.max(1, Math.min(maxTier(classId), Math.round(tier)));
}

export function portraitUrl(classId: ClassId, tier: number): string {
  return `/assets/characters/${classId}/tier_${tierOf(classId, tier)}/base.png`;
}

export function frameUrl(classId: ClassId, tier: number, state: SpriteState, index: number): string {
  const t = tierOf(classId, tier);
  return `/assets/characters/${classId}/tier_${t}/${classId}_t${t}_${state}_${index}.png`;
}



const cache = new Map<string, HTMLImageElement>();
const frameCache = new Map<string, HTMLImageElement[]>();

const spriteKey = (classId: ClassId, tier: number) => `${classId}:${tierOf(classId, tier)}`;

function loadImage(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img;
}

/**
 * Lädt (einmalig) die Originalgrafik einer Klasse/Stufe. Ein fehlgeschlagenes
 * Bild bleibt im Cache (sonst würde der Renderer es jeden Frame neu anfordern);
 * `preloadFrames` verwirft es beim nächsten Kampfstart für einen neuen Versuch.
 */
export function getSprite(classId: ClassId, tier: number): HTMLImageElement | null {
  const key = spriteKey(classId, tier);
  let image = cache.get(key);
  if (!image) {
    const loaded = loadImage(portraitUrl(classId, tier));
    if (!loaded) return null;
    loaded.addEventListener(
      'error',
      () => console.warn(`Klassenbild fehlt: ${portraitUrl(classId, tier)}`),
      { once: true },
    );
    cache.set(key, loaded);
    image = loaded;
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

/**
 * True, sobald das Grundbild geladen oder endgültig fehlgeschlagen ist.
 * Solange es lädt, zeichnet der Renderer die Figur nicht; die Arena wartet
 * darauf, bevor der Kampf läuft. Ein Fehlschlag blockiert nicht dauerhaft.
 */
export function spriteSettled(classId: ClassId, tier: number): boolean {
  if (typeof Image === 'undefined') return true;
  getSprite(classId, tier);
  const image = cache.get(spriteKey(classId, tier));
  return !!image && image.complete;
}

/**
 * Fertige Frames eines Zustands. Der Satz wird beim ersten Aufruf angefordert.
 * Solange auch nur ein Frame fehlt, bleibt die Liste leer: Ein Teil-Satz würde
 * die Frame-Anzahl mitten in der Animation ändern und dadurch sichtbar
 * springen. Bis dahin zeichnet der Renderer das Standbild.
 */
export function framesFor(classId: ClassId, tier: number, state: SpriteState): HTMLImageElement[] {
  const count = SPRITE_FRAMES[state];
  const key = `${spriteKey(classId, tier)}:${state}`;
  let frames = frameCache.get(key);
  if (!frames) {
    frames = [];
    for (let i = 0; i < count; i++) {
      const img = loadImage(frameUrl(classId, tier, state, i));
      if (img) frames.push(img);
    }
    frameCache.set(key, frames);
  }
  for (const frame of frames) {
    if (!frame.complete || frame.naturalWidth === 0) return [];
  }
  return frames;
}

/**
 * Fordert alle Frame-Sätze einer Klasse/Stufe an, damit der Kampf nicht in den
 * ersten Sekunden zwischen Standbild und Animation wechselt.
 */
export function preloadFrames(classId: ClassId, tier: number): void {
  const key = spriteKey(classId, tier);
  const cached = cache.get(key);
  if (cached?.complete && cached.naturalWidth === 0) cache.delete(key);
  getSprite(classId, tier);
  for (const state of Object.keys(SPRITE_FRAMES) as SpriteState[]) {
    const frameKey = `${spriteKey(classId, tier)}:${state}`;
    const frames = frameCache.get(frameKey);
    // Ein einzelner fehlgeschlagener Frame darf den Zustand nicht dauerhaft
    // auf das Standbild zurückwerfen: beim nächsten Kampfstart neu anfordern.
    if (frames?.some((frame) => frame.complete && frame.naturalWidth === 0)) {
      frameCache.delete(frameKey);
    }
    framesFor(classId, tier, state);
  }
}
