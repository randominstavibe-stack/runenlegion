import { describe, expect, it } from 'vitest';
import { BOSS_CROWN, BOSS_SEAL, bossColors, bossCrownAnchor, bossPhase } from '../../ui/arena/bossVisuals';
import { GROUND_RING } from '../../ui/arena/unitVisuals';

describe('Boss-Hierarchie', () => {
  it('begrenzt die Phase auf 1 und 2', () => {
    expect(bossPhase(0)).toBe(1);
    expect(bossPhase(1)).toBe(1);
    expect(bossPhase(2)).toBe(2);
    expect(bossPhase(9)).toBe(2);
    expect(bossPhase(Number.NaN)).toBe(1);
  });

  it('färbt die zweite Phase durchgehend anders', () => {
    const first = bossColors(1);
    const second = bossColors(2);
    expect(second.crown).not.toBe(first.crown);
    expect(second.seal).not.toBe(first.seal);
    expect(second.aura).not.toBe(first.aura);
    expect(second.name).not.toBe(first.name);
    expect(second.phase).not.toBe(first.phase);
    // Ein späterer Wert bleibt Phase 2, auch wenn er nicht exakt 2 ist.
    expect(bossColors(3)).toEqual(second);
  });

  it('legt das Boss-Siegel außerhalb des Teamrings', () => {
    expect(BOSS_SEAL.rx).toBeGreaterThan(GROUND_RING.rx);
    expect(BOSS_SEAL.ry).toBeGreaterThan(GROUND_RING.ry);
  });

  it('setzt die Krone auf den Kopf und spiegelt sie mit der Blickrichtung', () => {
    const goblin = bossCrownAnchor(500, 430, 128, 110, 'goblin', -1);
    const knight = bossCrownAnchor(500, 430, 128, 110, 'knight', -1);
    expect(goblin.x).toBeLessThan(500);
    expect(goblin.y).toBeCloseTo(430 - 128 * 0.9 - BOSS_CROWN.gap, 5);
    // Der Ritter trägt den Kopf höher als der gebeugte Goblin.
    expect(knight.y).toBeLessThan(goblin.y);
    expect(bossCrownAnchor(500, 430, 128, 110, 'goblin', 1).x).toBeGreaterThan(500);
  });

  it('hält Krone und Siegel auf dem 2-px-Raster', () => {
    expect(BOSS_CROWN.width % 2).toBe(0);
    expect(BOSS_CROWN.height % 2).toBe(0);
    expect(BOSS_CROWN.gap % 2).toBe(0);
  });
});
