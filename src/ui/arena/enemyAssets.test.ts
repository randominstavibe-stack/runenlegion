import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPRITE_FRAMES } from './frameCounts';

/**
 * Fehlerpfade des Gegner-Caches ohne Browser. Die Gegner haben eine eigene
 * Lade- und Retry-Logik; ein kaputter Frame darf den ganzen Satz blockieren,
 * aber beim nächsten Kampfstart erneut angefordert werden.
 */
class FakeImage {
  static instances: FakeImage[] = [];

  decoding = '';
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  src = '';

  private listeners = new Map<string, Array<() => void>>();

  constructor() {
    FakeImage.instances.push(this);
  }

  addEventListener(type: string, listener: () => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  succeed(): void {
    this.complete = true;
    this.naturalWidth = 64;
    this.naturalHeight = 80;
  }

  fail(): void {
    this.complete = true;
    this.naturalWidth = 0;
    for (const listener of this.listeners.get('error') ?? []) listener();
  }
}

const imagesFor = (part: string) => FakeImage.instances.filter((image) => image.src.includes(part));
const attackFrames = () => imagesFor('/frames/goblin/goblin_attack_');

beforeEach(() => {
  vi.resetModules();
  FakeImage.instances = [];
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Gegner-Cache bei fehlenden Bildern', () => {
  it('cacht ein fehlendes Gegnerbild, warnt einmal und versucht es beim Kampfstart erneut', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getEnemyArt, preloadAllEnemyArt } = await import('./enemyAssets');
    const baseImages = () => imagesFor('/enemies/goblin.png');

    expect(getEnemyArt('goblin')).toBeNull();
    expect(baseImages()).toHaveLength(1);

    baseImages()[0].fail();
    expect(warn).toHaveBeenCalledTimes(1);

    expect(getEnemyArt('goblin')).toBeNull();
    expect(baseImages()).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);

    preloadAllEnemyArt(['goblin']);
    expect(baseImages()).toHaveLength(2);
    const retry = baseImages()[1];
    retry.succeed();
    expect(getEnemyArt('goblin')).toBe(retry);
  });

  it('blockiert einen unvollständigen Satz und lädt ihn beim Kampfstart neu', async () => {
    const { enemyFramesFor, preloadAllEnemyArt } = await import('./enemyAssets');

    expect(enemyFramesFor('goblin', 'attack')).toEqual([]);
    expect(attackFrames()).toHaveLength(SPRITE_FRAMES.attack);

    attackFrames().forEach((frame, index) => {
      if (index === 0) frame.fail();
      else frame.succeed();
    });
    expect(enemyFramesFor('goblin', 'attack')).toEqual([]);

    const requestedBefore = attackFrames().length;
    preloadAllEnemyArt(['goblin']);
    expect(attackFrames()).toHaveLength(requestedBefore + SPRITE_FRAMES.attack);

    const retried = attackFrames().slice(requestedBefore);
    retried.forEach((frame) => frame.succeed());
    expect(enemyFramesFor('goblin', 'attack')).toHaveLength(SPRITE_FRAMES.attack);
  });

  it('fordert einen vollständig geladenen Satz nicht erneut an', async () => {
    const { enemyFramesFor, preloadAllEnemyArt } = await import('./enemyAssets');

    enemyFramesFor('goblin', 'attack');
    attackFrames().forEach((frame) => frame.succeed());
    expect(enemyFramesFor('goblin', 'attack')).toHaveLength(SPRITE_FRAMES.attack);
    const requestedBefore = attackFrames().length;
    preloadAllEnemyArt(['goblin']);
    expect(attackFrames()).toHaveLength(requestedBefore);
  });
});

describe('Gegner-Ladereihenfolge und Sichtbarkeit', () => {
  it('fordert alle Standbilder vor jedem Frame an, die Arten der Begegnung zuerst', async () => {
    const { ENEMY_KINDS, preloadAllEnemyArt } = await import('./enemyAssets');
    preloadAllEnemyArt(['spider']);

    const firstFrame = FakeImage.instances.findIndex((image) => image.src.includes('/frames/'));
    const stills = FakeImage.instances.filter((image) => !image.src.includes('/frames/'));
    expect(stills).toHaveLength(ENEMY_KINDS.length);
    expect(FakeImage.instances.slice(0, stills.length)).toEqual(stills);
    expect(FakeImage.instances[0].src).toBe('/assets/enemies/spider.png');
    expect(firstFrame).toBe(ENEMY_KINDS.length);
    // Danach zuerst die Frames der aktuellen Art, nicht die der übrigen.
    const firstFrameKind = FakeImage.instances[firstFrame].src.split('/').slice(-2, -1)[0];
    expect(firstFrameKind).toBe('spider');
  });

  it('lädt mit preloadEnemyStills nur die Standbilder', async () => {
    const { ENEMY_KINDS, preloadEnemyStills } = await import('./enemyAssets');
    preloadEnemyStills();
    expect(FakeImage.instances).toHaveLength(ENEMY_KINDS.length);
    expect(FakeImage.instances.every((image) => !image.src.includes('/frames/'))).toBe(true);
  });

  it('meldet ein Standbild erst nach Laden oder Fehlschlag als bereit', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getEnemyArt, enemyArtSettled } = await import('./enemyAssets');

    getEnemyArt('wolf');
    expect(enemyArtSettled(['wolf'])).toBe(false);
    imagesFor('/enemies/wolf.png')[0].succeed();
    expect(enemyArtSettled(['wolf'])).toBe(true);

    getEnemyArt('spider');
    expect(enemyArtSettled(['spider'])).toBe(false);
    imagesFor('/enemies/spider.png')[0].fail();
    expect(warn).toHaveBeenCalledTimes(1);
    // Ein fehlgeschlagenes Bild darf den Kampfstart nicht dauerhaft blockieren.
    expect(enemyArtSettled(['spider'])).toBe(true);
  });
});
