/**
 * Lädt alle Sprite-Frames und Gegnerbilder, die der Prüfkampf t4a braucht,
 * und wartet, bis sie vollständig dekodiert sind. Gemeinsam genutzt von der
 * Pixel-Prüfung und der Node-FPS-Messung.
 *
 * Der Aufrufer muss vorher `tools/animation-sheet/canvas-shim` importiert
 * haben, damit `Image` und `document.createElement('canvas')` verfügbar sind.
 */
import type { RunState } from '../../src/game/types';
import type { ClassId, EnemySpriteKind } from '../../src/game/types';
import { ENEMIES } from '../../src/game/data/enemies';
import { SPRITE_FRAMES, type SpriteState } from '../../src/ui/arena/frameCounts';
import { framesFor, getSprite } from '../../src/ui/arena/assets';
import { enemyFramesFor, getEnemyArt } from '../../src/ui/arena/enemyAssets';

export async function loadFixtureAssets(run: RunState): Promise<void> {
  const states = Object.keys(SPRITE_FRAMES) as SpriteState[];
  const pairs = new Set<string>();
  for (const unit of run.roster) pairs.add(`${unit.classId}:${unit.tier}`);
  const kinds = new Set<EnemySpriteKind>();
  for (const id of run.activeCombat?.enemyIds ?? []) {
    const sprite = ENEMIES[id]?.sprite;
    if (sprite) kinds.add(sprite);
  }
  for (const extra of ['skeleton', 'imp'] as EnemySpriteKind[]) kinds.add(extra);

  for (const pair of pairs) {
    const [classId, tier] = pair.split(':');
    getSprite(classId as ClassId, Number(tier));
    for (const state of states) framesFor(classId as ClassId, Number(tier), state);
  }
  for (const kind of kinds) {
    getEnemyArt(kind);
    for (const state of states) enemyFramesFor(kind, state);
  }

  const deadline = Date.now() + 30000;
  for (;;) {
    let ready = true;
    for (const pair of pairs) {
      const [classId, tier] = pair.split(':');
      if (!getSprite(classId as ClassId, Number(tier))) ready = false;
      for (const state of states) {
        if (framesFor(classId as ClassId, Number(tier), state).length === 0) ready = false;
      }
    }
    for (const kind of kinds) {
      if (!getEnemyArt(kind)) ready = false;
      for (const state of states) {
        if (enemyFramesFor(kind, state).length === 0) ready = false;
      }
    }
    if (ready) return;
    if (Date.now() > deadline) throw new Error('Assets nicht geladen');
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}
