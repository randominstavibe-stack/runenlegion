import { describe, expect, it } from 'vitest';
import { ALL_CLASSES } from '../types';
import { ARENA_WIDTH, PLAYER_ZONE } from '../systems/arena';
import { fitUltimate, ultimateAim, ULT_EDGE_MARGIN, ULT_HALF, ULT_MAX_SHIFT, ULT_TOP } from '../../ui/arena/ultFit';

/**
 * Tests der Kantenkorrektur für Ultimate-Inszenierungen: Im normalen
 * Aufstellungsbereich darf sich nichts verändern, an der Kante muss die
 * Inszenierung vollständig in der Arena bleiben und Ziele müssen exakt
 * getroffen werden.
 */

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

describe('Ultimate-Kantenkorrektur', () => {
  it('lässt Ultimaten in der Mitte unverändert', () => {
    for (const x of [160, 240, PLAYER_ZONE.x1]) {
      const fit = fitUltimate(x, 300, 'paladin');
      expect(fit.x).toBe(x);
      expect(fit.sx).toBe(1);
      expect(fit.sy).toBe(1);
    }
  });

  it('hält den Paladin ganz rechts vollständig in der Arena', () => {
    const cx = 940;
    const half = ULT_HALF.paladin;
    const fit = fitUltimate(cx, 350, 'paladin');
    expect(fit.x).toBeLessThan(cx);
    expect(cx - fit.x).toBeLessThanOrEqual(ULT_MAX_SHIFT);
    expect(fit.sx).toBeLessThan(1);
    expect(fit.sx).toBeGreaterThan(0.85);
    expect(fit.x - half * fit.sx).toBeGreaterThanOrEqual(ULT_EDGE_MARGIN - 1e-6);
    expect(fit.x + half * fit.sx).toBeLessThanOrEqual(ARENA_WIDTH - ULT_EDGE_MARGIN + 1e-6);
  });

  it('hält Ultimaten an der linken Kante vollständig in der Arena', () => {
    for (const classId of ALL_CLASSES) {
      const cx = PLAYER_ZONE.x0;
      const half = ULT_HALF[classId];
      const fit = fitUltimate(cx, 350, classId);
      expect(fit.x).toBeGreaterThanOrEqual(cx);
      expect(fit.x - cx).toBeLessThanOrEqual(ULT_MAX_SHIFT);
      expect(fit.sx).toBeGreaterThan(0.86);
      expect(fit.x - half * fit.sx).toBeGreaterThanOrEqual(ULT_EDGE_MARGIN - 1e-6);
      expect(fit.x + half * fit.sx).toBeLessThanOrEqual(ARENA_WIDTH - ULT_EDGE_MARGIN + 1e-6);
    }
  });

  it('staucht in der obersten Reihe nur so weit, dass die Ikone sichtbar bleibt', () => {
    for (const classId of ALL_CLASSES) {
      const top = ULT_TOP[classId];
      const gy = PLAYER_ZONE.y0 + 4;
      const fit = fitUltimate(300, gy, classId);
      expect(fit.sy).toBeLessThanOrEqual(1);
      expect(fit.sy).toBeGreaterThanOrEqual(0.8);
      // Der oberste Punkt der Inszenierung bleibt innerhalb der Arena.
      expect(gy - top * fit.sy).toBeGreaterThanOrEqual(ULT_EDGE_MARGIN - 1e-6);
    }
    // In normalen Reihen gibt es nichts zu stauchen.
    expect(fitUltimate(300, 300, 'healer').sy).toBe(1);
  });

  it('hält die Inszenierung an jeder erreichbaren Aufstellposition in der Arena', () => {
    for (const classId of ALL_CLASSES) {
      const half = ULT_HALF[classId];
      const top = ULT_TOP[classId];
      for (let x = PLAYER_ZONE.x0; x <= PLAYER_ZONE.x1; x += 20) {
        for (let y = PLAYER_ZONE.y0; y <= PLAYER_ZONE.y1; y += 40) {
          const fit = fitUltimate(x, y + 4, classId);
          expect(fit.x - half * fit.sx).toBeGreaterThanOrEqual(ULT_EDGE_MARGIN - 1e-6);
          expect(fit.x + half * fit.sx).toBeLessThanOrEqual(ARENA_WIDTH - ULT_EDGE_MARGIN + 1e-6);
          expect(y + 4 - top * fit.sy).toBeGreaterThanOrEqual(ULT_EDGE_MARGIN - 1e-6);
        }
      }
    }
  });

  it('trifft Ziele trotz Stauchung exakt', () => {
    const cases = [
      [940, 350, 'paladin'],
      [PLAYER_ZONE.x0, 169, 'ranger'],
      [300, 169, 'mage'],
    ] as const;
    for (const [cx, gy, classId] of cases) {
      const fit = fitUltimate(cx, gy, classId);
      for (const [tx, ty] of [
        [700, 340],
        [930, 500],
        [90, 200],
      ]) {
        const aim = ultimateAim(tx, ty, cx, gy, fit);
        expect(near(fit.x + fit.sx * (aim.x - cx), tx)).toBe(true);
        expect(near(gy + fit.sy * (aim.y - gy), ty)).toBe(true);
      }
    }
  });

  it('bleibt auch bei extremen Wirkerpositionen stabil', () => {
    for (const [cx, gy] of [
      [5, 20],
      [995, 550],
      [500, 3],
    ]) {
      const fit = fitUltimate(cx, gy, 'berserker');
      expect(Number.isFinite(fit.x)).toBe(true);
      expect(fit.sx).toBeGreaterThanOrEqual(0.6);
      expect(fit.sx).toBeLessThanOrEqual(1);
      expect(fit.sy).toBeGreaterThanOrEqual(0.6);
      expect(fit.sy).toBeLessThanOrEqual(1);
      expect(fit.x).toBeGreaterThan(0);
      expect(fit.x).toBeLessThan(ARENA_WIDTH);
    }
  });
});
