import { describe, expect, it } from 'vitest';
import { ALL_CLASSES } from '../types';
import { CLASSES } from '../data/classes';
import {
  BOSS_HEIGHT,
  ENEMY_HEIGHT,
  TIER_HEIGHTS,
  damageLabelY,
  displayTier,
  tierPipSlots,
  unitDisplayHeight,
} from '../../ui/arena/unitVisuals';

const hero = (tier: number) => ({
  side: 'player' as const,
  isBoss: false,
  tier,
  classId: 'warrior' as const,
});

describe('Arena-Anzeigehöhen', () => {
  it('wächst mit der Heldenstufe und bleibt auf dem 2-px-Raster', () => {
    expect(TIER_HEIGHTS).toEqual([90, 94, 98, 102]);
    for (let tier = 1; tier <= TIER_HEIGHTS.length; tier++) {
      const height = unitDisplayHeight(hero(tier));
      expect(height).toBe(TIER_HEIGHTS[tier - 1]);
      expect(height % 2).toBe(0);
    }
    expect(unitDisplayHeight(hero(4))).toBeGreaterThan(unitDisplayHeight(hero(1)));
  });

  it('lässt Gegner und Bosse unverändert', () => {
    expect(unitDisplayHeight({ side: 'enemy', isBoss: false, tier: 3 })).toBe(ENEMY_HEIGHT);
    expect(unitDisplayHeight({ side: 'enemy', isBoss: true, tier: 3 })).toBe(BOSS_HEIGHT);
    expect(unitDisplayHeight({ side: 'player', isBoss: true, tier: 4, classId: 'warrior' })).toBe(
      BOSS_HEIGHT,
    );
  });

  it('behält verbündete Beschwörungen ohne Klasse auf Heldenhöhe', () => {
    expect(unitDisplayHeight({ side: 'player', isBoss: false, tier: 1 })).toBe(TIER_HEIGHTS[0]);
  });

  it('lässt Beschwörungen mit ihrer Skala wachsen', () => {
    const summon = (scale: number) =>
      unitDisplayHeight({ side: 'player' as const, isBoss: false, tier: 1, scale });
    expect(summon(1)).toBe(TIER_HEIGHTS[0]);
    // Tier-2-Skelette sind sichtbar größer als die Skelette von Tier 1.
    expect(summon(1.35)).toBeGreaterThan(summon(1));
    // Der Tier-4-Dämon überragt seinen Beschwörer um mehr als das Doppelte.
    expect(summon(2.7)).toBeGreaterThan(TIER_HEIGHTS[3] * 2);
    expect(summon(2.7)).toBeLessThan(TIER_HEIGHTS[3] * 3);
  });

  it('hebt Schadenszahlen mit der Figur an', () => {
    expect(damageLabelY(300, TIER_HEIGHTS[0])).toBe(214);
    expect(damageLabelY(300, TIER_HEIGHTS[3])).toBe(202);
    expect(damageLabelY(300, ENEMY_HEIGHT)).toBe(228);
    expect(damageLabelY(300, BOSS_HEIGHT)).toBe(176);
  });

  it('klemmt unerwartete Stufen auf 1–4', () => {
    expect(displayTier(0)).toBe(1);
    expect(displayTier(9)).toBe(TIER_HEIGHTS.length);
    expect(displayTier(Number.NaN)).toBe(1);
    expect(unitDisplayHeight(hero(0))).toBe(TIER_HEIGHTS[0]);
    expect(unitDisplayHeight(hero(9))).toBe(TIER_HEIGHTS[TIER_HEIGHTS.length - 1]);
  });
});

describe('Klassenring-Farben', () => {
  it('gibt jeder Klasse eine eigene, gültige Ringfarbe', () => {
    const colors = ALL_CLASSES.map((id) => CLASSES[id].palette.ring);
    for (const color of colors) expect(color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(new Set(colors).size).toBe(ALL_CLASSES.length);
    // Der Paladin darf nicht denselben Ton wie der goldene Teamring tragen.
    expect(CLASSES.paladin.palette.ring).not.toBe('#f0c46a');
  });
});

describe('Stufen-Pips am Bodenring', () => {
  it('verteilt vier Pips symmetrisch auf dem vorderen Bogen', () => {
    const slots = tierPipSlots(100);
    expect(slots).toHaveLength(4);
    expect(slots[0].x).toBeCloseTo(-slots[3].x, 6);
    expect(slots[1].x).toBeCloseTo(-slots[2].x, 6);
    for (const slot of slots) {
      expect(slot.y).toBeGreaterThan(0);
      // Jeder Pip liegt exakt auf der Ellipse des Bodenrings (rx 40, ry 14).
      expect((slot.x / 40) ** 2 + (slot.y / 14) ** 2).toBeCloseTo(1, 6);
    }
  });

  it('setzt einen einzelnen Pip mittig nach vorn', () => {
    const [slot] = tierPipSlots(100, 1);
    expect(slot.x).toBeCloseTo(0, 6);
    expect(slot.y).toBeCloseTo(14, 6);
  });

  it('verteilt zwei und drei Pips symmetrisch um die Mitte', () => {
    const two = tierPipSlots(100, 2);
    expect(two).toHaveLength(2);
    expect(two[0].x).toBeCloseTo(-two[1].x, 6);

    const three = tierPipSlots(100, 3);
    expect(three).toHaveLength(3);
    expect(three[1].x).toBeCloseTo(0, 6);
    expect(three[0].x).toBeCloseTo(-three[2].x, 6);
  });

  it('verschiebt alle Pips mit dem Outset nach außen, ohne die Symmetrie zu brechen', () => {
    const base = tierPipSlots(100, 4);
    const shifted = tierPipSlots(100, 4, 3);
    shifted.forEach((slot, i) => {
      expect(slot.x).toBeCloseTo(base[i].x, 6);
      expect(slot.y).toBeGreaterThan(base[i].y);
    });
    // Der mittlere Pip wandert exakt um den Outset nach unten.
    const [centerBase] = tierPipSlots(100, 1);
    const [centerShifted] = tierPipSlots(100, 1, 3);
    expect(centerShifted.y - centerBase.y).toBeCloseTo(3, 6);
  });
});
