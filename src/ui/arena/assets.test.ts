import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPRITE_FRAMES } from './frameCounts';

/**
 * Fehlerpfade der Sprite-Pipeline ohne Browser: `Image` wird durch eine
 * steuerbare Attrappe ersetzt, damit sich fehlende Basisbilder und einzelne
 * kaputte Frames deterministisch auslösen lassen.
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
const baseImages = () => imagesFor('/base.png');

beforeEach(() => {
  // Jeder Test bekommt frische Modul-Caches (Basisbild, Frame-Sätze).
  vi.resetModules();
  FakeImage.instances = [];
  vi.stubGlobal('Image', FakeImage);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Sprite-Cache bei fehlenden Bildern', () => {
  it('cacht ein fehlendes Basisbild, warnt einmal und versucht es beim Kampfstart erneut', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getSprite, preloadFrames } = await import('./assets');

    // Erstladung: noch nicht fertig, aber der Request läuft genau einmal.
    expect(getSprite('warrior', 2)).toBeNull();
    expect(baseImages()).toHaveLength(1);

    baseImages()[0].fail();
    expect(warn).toHaveBeenCalledTimes(1);

    // Fehlschlag bleibt gecacht: kein Request pro Frame, keine zweite Warnung.
    expect(getSprite('warrior', 2)).toBeNull();
    expect(baseImages()).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);

    // Kampfstart verwirft das kaputte Bild und fordert es neu an.
    preloadFrames('warrior', 2);
    expect(baseImages()).toHaveLength(2);
    const retry = baseImages()[1];
    retry.succeed();
    expect(getSprite('warrior', 2)).toBe(retry);
  });

  it('verwirft einen Frame-Satz mit endgültig fehlgeschlagenem Frame und lädt ihn neu', async () => {
    const { framesFor, preloadFrames } = await import('./assets');
    const attackFrames = () => imagesFor('_attack_');

    // Erster Aufruf fordert den kompletten Satz an und liefert noch nichts.
    expect(framesFor('warrior', 2, 'attack')).toEqual([]);
    expect(attackFrames()).toHaveLength(SPRITE_FRAMES.attack);

    attackFrames().forEach((frame, index) => {
      if (index === 0) frame.fail();
      else frame.succeed();
    });
    // Ein einziger kaputter Frame blockiert den ganzen Satz.
    expect(framesFor('warrior', 2, 'attack')).toEqual([]);

    const requestedBefore = attackFrames().length;
    preloadFrames('warrior', 2);
    expect(attackFrames()).toHaveLength(requestedBefore + SPRITE_FRAMES.attack);

    const retried = attackFrames().slice(requestedBefore);
    retried.forEach((frame) => frame.succeed());
    expect(framesFor('warrior', 2, 'attack')).toHaveLength(SPRITE_FRAMES.attack);
  });

  it('meldet das Grundbild erst nach Laden oder Fehlschlag als bereit', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { getSprite, spriteSettled } = await import('./assets');

    expect(spriteSettled('warrior', 2)).toBe(false);
    expect(getSprite('warrior', 2)).toBeNull();
    baseImages()[0].succeed();
    expect(spriteSettled('warrior', 2)).toBe(true);

    expect(spriteSettled('mage', 1)).toBe(false);
    imagesFor('/characters/mage/tier_1/base.png')[0].fail();
    // Ein fehlgeschlagenes Bild darf den Kampfstart nicht dauerhaft blockieren.
    expect(spriteSettled('mage', 1)).toBe(true);
  });
});
