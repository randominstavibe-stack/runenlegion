import type { EnemySpriteKind } from '../../game/types';
import spriteCatalog from '../../game/data/spriteCatalog.json';
import { SPRITE_FRAMES, type SpriteState } from './frameCounts';

/**
 * Sheet-Gegner.
 *
 * Jede Gegnerart liegt als freigestellte Figur im Stil der Designvorlage unter
 * `public/assets/enemies` und als gebackener Frame-Satz unter
 * `public/assets/enemies/frames`. Die Standbilder werden wie die Helden auf das
 * Arena-Raster heruntergerechnet; die Frames bringen Pose und Bewegung bereits
 * mit. Jede der fünfzehn Arten hat beides; `sprites.test.ts` prüft, dass nichts
 * fehlt. Eine gezeichnete Ersatzfigur gibt es nicht mehr.
 *
 * Alle Bilder schauen nach links – die Richtung, in die Gegner in der Arena
 * blicken. `drawEnemy` spiegelt sie deshalb nur, wenn ein Gegner nach rechts
 * schaut.
 */
export const ENEMY_ART = Object.fromEntries(
  spriteCatalog.enemies.map((entry) => [entry.kind, entry.art]),
) as Record<EnemySpriteKind, string>;

/** Alle Gegnerarten, für die ein Standbild in `ENEMY_ART` liegt. */
export const ENEMY_KINDS = Object.keys(ENEMY_ART) as EnemySpriteKind[];

const cache = new Map<EnemySpriteKind, HTMLImageElement>();
const frameCache = new Map<string, HTMLImageElement[]>();

/** Pfad eines gebackenen Gegnerframes (tools/build_frames.py). */
export function enemyFrameUrl(
  kind: EnemySpriteKind,
  state: SpriteState,
  index: number,
): string {
  return `/assets/enemies/frames/${kind}/${kind}_${state}_${index}.png`;
}

/**
 * Frame-Satz eines Monsters. Wie bei den Helden wird ein Satz erst gezeichnet,
 * wenn alle Frames geladen sind; bis dahin bleibt das Standbild sichtbar.
 */
export function enemyFramesFor(kind: EnemySpriteKind, state: SpriteState): HTMLImageElement[] {
  const count = SPRITE_FRAMES[state];
  const key = `${kind}:${state}`;
  let frames = frameCache.get(key);
  if (!frames) {
    frames = [];
    if (typeof Image !== 'undefined') {
      for (let i = 0; i < count; i++) {
        const image = new Image();
        image.decoding = 'async';
        image.src = enemyFrameUrl(kind, state, i);
        frames.push(image);
      }
    }
    frameCache.set(key, frames);
  }
  for (const frame of frames) {
    if (!frame.complete || frame.naturalWidth === 0) return [];
  }
  return frames;
}

export function getEnemyArt(kind: EnemySpriteKind): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let image = cache.get(kind);
  if (!image) {
    const entry = new Image();
    entry.decoding = 'async';
    // Der Eintrag bleibt im Cache (kein Request pro Frame); `preloadAllEnemyArt`
    // verwirft ihn erst beim nächsten Kampfstart, damit ein kurzzeitig
    // fehlgeschlagener Ladeversuch sich erholen kann.
    entry.addEventListener(
      'error',
      () => console.warn(`Gegnerbild fehlt: ${ENEMY_ART[kind]} (${kind})`),
      { once: true },
    );
    entry.src = ENEMY_ART[kind];
    cache.set(kind, entry);
    image = entry;
  }
  return image.complete && image.naturalWidth > 0 ? image : null;
}

/** Verwirft ein endgültig fehlgeschlagenes Standbild und fordert es neu an. */
function requestStill(kind: EnemySpriteKind): void {
  const cached = cache.get(kind);
  if (cached?.complete && cached.naturalWidth === 0) cache.delete(kind);
  getEnemyArt(kind);
}

/**
 * Fordert nur die Standbilder an (klein und sofort zeichenbar). Ohne das
 * Standbild zeichnet `drawEnemy` gar nichts; die Frame-Sätze kommen erst
 * danach, damit der erste Gegner nicht hinter hunderten Bildern wartet.
 */
export function preloadEnemyStills(kinds: EnemySpriteKind[] = ENEMY_KINDS): void {
  for (const kind of kinds) requestStill(kind);
}

/**
 * True, sobald die Standbilder der Arten geladen oder endgültig fehlgeschlagen
 * sind. Solange eines lädt, bleibt die Figur unsichtbar; die Arena wartet
 * darauf, bevor der Kampf läuft. Ein Fehlschlag blockiert nicht dauerhaft.
 */
export function enemyArtSettled(kinds: EnemySpriteKind[] = ENEMY_KINDS): boolean {
  if (typeof Image === 'undefined') return true;
  for (const kind of kinds) {
    getEnemyArt(kind);
    const image = cache.get(kind);
    if (!image || !image.complete) return false;
  }
  return true;
}

/**
 * Lädt die Gegnerbilder und die für den Kampf benötigten Frame-Sätze.
 * Beschwörungen (Imp, Skelett, Knochendiener) und Zweitphasen erscheinen erst
 * mitten im Kampf –
 * ohne dieses Vorladen blieben sie für einen Frame unsichtbar. Auch Angriff,
 * Zauber, Ultimate und Treffer werden vorab angefordert: Sonst zeigt der erste
 * Einsatz eines Zustands noch das Standbild, weil `enemyFramesFor` einen
 * unvollständigen Satz bewusst nicht zeichnet. Fehlgeschlagene Bilder werden
 * einmal verworfen und neu angefordert; lädt ein Bild noch, bleibt der Eintrag.
 *
 * Alle Zustände werden nur für die Arten der aktuellen Begegnung vorab geladen;
 * die übrigen bekommen ihren Ruhe-Satz. Alle fünfzehn Arten mit allen elf
 * Zuständen wären über 1.700 Bilder beim Kampfstart und würden den Start auf
 * langsamen Verbindungen ausbremsen. Beschwörungen laden ihren Satz beim
 * ersten Einsatz über `enemyFramesFor` nach.
 *
 * Die Standbilder werden zuerst angefordert (Arten der aktuellen Begegnung
 * ganz vorn), danach die Frame-Sätze: Ohne Standbild zeichnet `drawEnemy`
 * keine Figur, egal wie viele Frames schon geladen sind.
 */
export function preloadAllEnemyArt(current: EnemySpriteKind[] = []): void {
  const full = new Set(current);
  const ordered = [
    ...ENEMY_KINDS.filter((kind) => full.has(kind)),
    ...ENEMY_KINDS.filter((kind) => !full.has(kind)),
  ];
  for (const kind of ordered) requestStill(kind);
  for (const kind of ordered) {
    for (const state of Object.keys(SPRITE_FRAMES) as SpriteState[]) {
      if (state !== 'idle' && !full.has(kind)) continue;
      const key = `${kind}:${state}`;
      const frames = frameCache.get(key);
      if (frames?.some((frame) => frame.complete && frame.naturalWidth === 0)) {
        frameCache.delete(key);
      }
      enemyFramesFor(kind, state);
    }
  }
}
