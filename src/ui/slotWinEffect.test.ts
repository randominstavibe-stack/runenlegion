import { describe, expect, it } from 'vitest';
import { RARITY, type Rarity } from '../game/types';
import { slotWinEffect } from './slotWinEffect';

const line = (rarity?: Rarity) => ({ rarity });

describe('Slot-High-Win-Effekt', () => {
  it('ignoriert normale Gewinnlinien bis Selten', () => {
    const effect = slotWinEffect([line('common'), line('rare')]);
    expect(effect).toEqual({
      highWin: false,
      highLevel: 0,
      highLineCount: 0,
      topHighRarity: null,
      auraColors: null,
      particleCount: 0,
    });
  });

  it.each([
    ['epic', 1, 18],
    ['legendary', 2, 22],
    ['mythic', 3, 26],
    ['mystic', 4, 30],
  ] as const)('stuft %s als echten High-Win ein', (rarity, level, particles) => {
    const effect = slotWinEffect([line(rarity)]);
    expect(effect.highWin).toBe(true);
    expect(effect.topHighRarity).toBe(rarity);
    expect(effect.highLevel).toBe(level);
    expect(effect.highLineCount).toBe(1);
    expect(effect.auraColors?.[0]).toBe(RARITY[rarity].color);
    expect(effect.particleCount).toBe(particles);
  });

  it('erkennt mehrere High-Lines gleichzeitig und verstärkt sie', () => {
    const single = slotWinEffect([line('legendary')]);
    const multiple = slotWinEffect([
      line('legendary'),
      line('legendary'),
      line('mythic'),
    ]);

    expect(multiple.highWin).toBe(true);
    expect(multiple.highLineCount).toBe(3);
    expect(multiple.highLevel).toBe(3);
    expect(multiple.topHighRarity).toBe('mythic');
    expect(multiple.particleCount).toBeGreaterThan(single.particleCount);
    expect(multiple.auraColors?.[0]).toBe(RARITY.mythic.color);
    expect(multiple.auraColors).toContain(RARITY.legendary.color);
  });

  it('priorisiert die höchste Seltenheit und behält ihre Farbe zuerst', () => {
    const effect = slotWinEffect([
      line('legendary'),
      line('mystic'),
      line('epic'),
      line('mythic'),
    ]);
    expect(effect.topHighRarity).toBe('mystic');
    expect(effect.auraColors?.[0]).toBe(RARITY.mystic.color);
    expect(effect.auraColors?.slice(1)).toEqual(
      expect.arrayContaining([RARITY.legendary.color, RARITY.mythic.color]),
    );
  });

  it('zeigt bei vier High-Lines mehr Partikel als bei einer einzelnen Mystisch-Linie', () => {
    const singleMystic = slotWinEffect([line('mystic')]);
    const fourHighLines = slotWinEffect([
      line('legendary'),
      line('mythic'),
      line('mystic'),
      line('epic'),
    ]);

    expect(singleMystic.particleCount).toBe(30);
    expect(fourHighLines.highLineCount).toBe(4);
    expect(fourHighLines.particleCount).toBe(40);
    expect(fourHighLines.particleCount).toBeGreaterThan(singleMystic.particleCount);
  });

  it('kappt die Partikelzahl auch bei acht High-Lines bei 40', () => {
    const effect = slotWinEffect(Array.from({ length: 8 }, () => line('mystic')));
    expect(effect.highLineCount).toBe(8);
    expect(effect.particleCount).toBe(40);
  });
});
