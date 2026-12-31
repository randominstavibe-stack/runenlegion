import { describe, expect, it } from 'vitest';
import { CLASSES } from '../data/classes';
import { ALL_CLASSES, type ClassId } from '../types';
import { SPRITE_FRAMES, type SpriteState } from '../../ui/arena/frameCounts';
import { frameUrl, portraitUrl } from '../../ui/arena/assets';
import { ENEMY_ART, enemyFrameUrl } from '../../ui/arena/enemyAssets';
import indexJson from '../../../public/assets/characters/index.json';
import animJson from '../../../public/assets/characters/anim_frames.json';
import enemyAnimJson from '../../../public/assets/enemies/anim_frames.json';

/**
 * Wacht darüber, dass die gebackenen Frame-Sätze tatsächlich als Dateien
 * vorliegen. Fehlt ein Frame, würde der Renderer stillschweigend auf das
 * Standbild zurückfallen – dieser Test macht das sichtbar.
 */
const files = Object.keys(import.meta.glob('/public/assets/characters/**/*.png'));
const known = new Set(files.map((f) => f.replace(/^\/public/, '')));
const enemyFiles = Object.keys(import.meta.glob('/public/assets/enemies/*.png'));
const knownEnemies = new Set(enemyFiles.map((f) => f.replace(/^\/public/, '')));
const enemyFrameFiles = Object.keys(import.meta.glob('/public/assets/enemies/frames/**/*.png'));
const knownEnemyFrames = new Set(enemyFrameFiles.map((f) => f.replace(/^\/public/, '')));

/** Vorhandene Stufen-Ordner je Klasse – aus jeder Datei, nicht nur `base.png`. */
const foldersByClass = new Map<string, number[]>();
for (const key of files) {
  const match = /\/characters\/([a-z]+)\/tier_(\d+)\/.+\.png$/.exec(key);
  if (!match) continue;
  const tier = Number(match[2]);
  const list = foldersByClass.get(match[1]) ?? [];
  if (!list.includes(tier)) list.push(tier);
  foldersByClass.set(match[1], list);
}

/** Nur die Stufen, die es in den Klassendaten wirklich gibt. */
const tiersOf = (classId: ClassId): number[] =>
  CLASSES[classId].evolutions.map((evolution) => evolution.tier);

const expectedTiers = ALL_CLASSES
  .flatMap((classId) => tiersOf(classId).map((tier) => `${classId}:${tier}`))
  .sort();

/**
 * Gegnerbilder: Fehlt eine Datei, bliebe die Figur in der Arena unsichtbar –
 * der Test macht das sichtbar.
 */
describe('Gegner-Grafiken', () => {
  it('jede Gegnerart hat eine Bilddatei', () => {
    for (const [kind, url] of Object.entries(ENEMY_ART)) {
      expect(knownEnemies.has(url), `${kind}: ${url} fehlt in public/assets/enemies`).toBe(true);
    }
  });

  it('jede Gegnerart hat alle Animationsframes', () => {
    const states = Object.entries(SPRITE_FRAMES) as [SpriteState, number][];
    for (const kind of Object.keys(ENEMY_ART) as (keyof typeof ENEMY_ART)[]) {
      for (const [state, count] of states) {
        for (let i = 0; i < count; i++) {
          const url = enemyFrameUrl(kind, state, i);
          expect(knownEnemyFrames.has(url), `${url} fehlt – tools/build_frames.py ausführen`).toBe(true);
        }
      }
    }
  });
});

describe('Sprite-Frames aller Klassen und Evolutionsstufen', () => {
  it('jede Klasse hat vier Entwicklungsstufen', () => {
    for (const classId of ALL_CLASSES) expect(tiersOf(classId)).toEqual([1, 2, 3, 4]);
  });

  for (const classId of ALL_CLASSES) {
    const tiers = tiersOf(classId);

    it(`${classId}: jede vorhandene Stufe hat alle Frames`, () => {
      const states = Object.entries(SPRITE_FRAMES) as [SpriteState, number][];
      for (const tier of tiers) {
        for (const [state, count] of states) {
          for (let i = 0; i < count; i++) {
            const url = frameUrl(classId, tier, state, i);
            expect(known.has(url), `${url} fehlt – tools/build_frames.py ausführen`).toBe(true);
          }
        }
      }
    });

    it(`${classId}: keine Bilder über der letzten Evolutionsstufe`, () => {
      const folders = [...(foldersByClass.get(classId) ?? [])].sort((a, b) => a - b);
      expect(folders).toEqual(tiers);
    });
  }

  it('Bildpfade klemmen auf die letzte vorhandene Stufe', () => {
    expect(portraitUrl('healer', 9)).toBe('/assets/characters/healer/tier_4/base.png');
    expect(frameUrl('healer', 9, 'idle', 0)).toBe(
      '/assets/characters/healer/tier_4/healer_t4_idle_0.png',
    );
    expect(portraitUrl('warrior', 4)).toBe('/assets/characters/warrior/tier_4/base.png');
  });
});

/** Beide Manifeste sind reine Übersichten, müssen aber zur Realität passen. */
describe('Asset-Manifeste', () => {
  it('index.json listet genau die vorhandenen Stufen', () => {
    const listed = indexJson.map((record) => `${record.classId}:${record.tier}`).sort();
    expect(listed).toEqual(expectedTiers);
  });

  it('anim_frames.json listet genau die vorhandenen Stufen', () => {
    const listed = animJson.classes.map((record) => `${record.classId}:${record.tier}`).sort();
    expect(listed).toEqual(expectedTiers);
  });

  it('anim_frames.json nennt dieselben Frame-Zahlen wie der Renderer', () => {
    expect(animJson.frames).toEqual(SPRITE_FRAMES);
  });

  it('das Gegner-Manifest listet genau die zwölf Arten mit Canvas', () => {
    const listed = new Map(enemyAnimJson.enemies.map((record) => [record.kind, record]));
    expect([...listed.keys()].sort()).toEqual(Object.keys(ENEMY_ART).sort());
    expect(enemyAnimJson.frames).toEqual(SPRITE_FRAMES);
    for (const record of listed.values()) {
      expect(record.canvas).toHaveLength(2);
      expect(record.canvas[0]).toBeGreaterThan(0);
      expect(record.canvas[1]).toBeGreaterThan(0);
    }
  });
});
