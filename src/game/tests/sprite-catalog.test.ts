import { describe, expect, it } from 'vitest';
import spriteCatalog from '../data/spriteCatalog.json';
import { CLASSES } from '../data/classes';
import { ENEMIES } from '../data/enemies';
import { ALL_CLASSES } from '../types';
import { ENEMY_ART } from '../../ui/arena/enemyAssets';

/**
 * Der Katalog ist die gemeinsame Ziel-Liste. Dieser Test verhindert, dass
 * Klassenstufen, Gegnerarten oder Gegnerbilder nur auf einer Seite gepflegt
 * werden.
 */
describe('Sprite-Katalog', () => {
  it('listet genau die Klassen und Evolutionsstufen aus classes.ts', () => {
    const heroIds = spriteCatalog.heroes.map((entry) => entry.classId);
    expect(heroIds).toHaveLength(new Set(heroIds).size);
    const catalogTiers = new Map(
      spriteCatalog.heroes.map((entry) => [entry.classId, entry.tiers]),
    );
    expect([...catalogTiers.keys()].sort()).toEqual([...ALL_CLASSES].sort());
    for (const classId of ALL_CLASSES) {
      expect(catalogTiers.get(classId)).toEqual(
        CLASSES[classId].evolutions.map((evolution) => evolution.tier),
      );
    }
  });

  it('listet genau die Gegnerarten und ihre Laufzeitbilder', () => {
    const enemyKinds = spriteCatalog.enemies.map((entry) => entry.kind);
    expect(enemyKinds).toHaveLength(new Set(enemyKinds).size);
    const catalogArt = new Map(
      spriteCatalog.enemies.map((entry) => [entry.kind, entry.art]),
    );
    expect([...catalogArt.keys()].sort()).toEqual(Object.keys(ENEMY_ART).sort());
    for (const [kind, art] of catalogArt) {
      expect(ENEMY_ART[kind as keyof typeof ENEMY_ART]).toBe(art);
    }

    // Unabhängig von ENEMY_ART: Jede tatsächlich in den Gegnerdaten
    // verwendete Art muss im Katalog stehen. Sonst könnte ein gemeinsamer
    // Verlust von Katalog und ENEMY_ART unbemerkt bleiben.
    const runtimeKinds = [...new Set(Object.values(ENEMIES).map((enemy) => enemy.sprite))];
    expect(runtimeKinds.sort()).toEqual([...catalogArt.keys()].sort());
  });
});
