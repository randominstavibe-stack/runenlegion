import { describe, expect, it } from 'vitest';
import {
  ON_FIGURE_STATUSES,
  SHIELD_DOME,
  effectParticles,
  figureEffects,
  type FigureEffectId,
} from '../../ui/arena/statusVisuals';
import type { StatusId } from '../types';

const unit = (statuses: StatusId[], shield = 0) => ({ statuses, shield });
const ALL: FigureEffectId[] = ['frost', 'burn', 'poison', 'shield'];

describe('Statusanzeige an der Figur', () => {
  it('erkennt Frost, Brand, Gift und einen aktiven Schild', () => {
    const effects = figureEffects(unit(['frost', 'burn', 'poison', 'stun'], 120));
    expect(effects.map((effect) => effect.id)).toEqual(ALL);
    expect(ON_FIGURE_STATUSES.has('frost')).toBe(true);
    expect(ON_FIGURE_STATUSES.has('burn')).toBe(true);
    expect(ON_FIGURE_STATUSES.has('poison')).toBe(true);
    expect(ON_FIGURE_STATUSES.has('shield' as StatusId)).toBe(false);
  });

  it('blendet den Schild ohne Restwert aus und ignoriert fremde Zustände', () => {
    expect(figureEffects(unit([], 0)).map((effect) => effect.id)).toEqual([]);
    expect(figureEffects(unit(['stun', 'regen', 'bleed'], 0))).toEqual([]);
    expect(figureEffects(unit([], 1)).map((effect) => effect.id)).toEqual(['shield']);
  });

  it('liefert für jeden Effekt endliche, sichtbare Pixel', () => {
    for (const id of ALL) {
      const particles = effectParticles(id, 'unit-42', 1234, 100, 90, false);
      expect(particles.length).toBeGreaterThan(0);
      for (const particle of particles) {
        expect(Number.isFinite(particle.dx)).toBe(true);
        expect(Number.isFinite(particle.dy)).toBe(true);
        expect(Math.abs(particle.dx)).toBeLessThanOrEqual(60);
        expect(particle.dy).toBeLessThan(0);
        expect(particle.dy).toBeGreaterThanOrEqual(-99);
        expect([2, 4]).toContain(particle.size);
        expect(particle.alpha).toBeGreaterThan(0);
        expect(particle.alpha).toBeLessThanOrEqual(1);
        expect(particle.color).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('hält die Partikel bei reduzierter Bewegung sichtbar, aber statisch', () => {
    const first = effectParticles('burn', 'unit-42', 100, 100, 90, true);
    const later = effectParticles('burn', 'unit-42', 9000, 100, 90, true);
    expect(first).toEqual(later);
    expect(first.some((particle) => particle.alpha > 0.1)).toBe(true);
    expect(SHIELD_DOME.rx).toBeGreaterThan(0);
    expect(SHIELD_DOME.ry).toBeGreaterThan(0);
  });

  it('gibt verschiedenen Einheiten unterschiedliche Bahnen', () => {
    const a = effectParticles('frost', 'unit-a', 800, 100, 90, false);
    const b = effectParticles('frost', 'unit-b', 800, 100, 90, false);
    expect(a).not.toEqual(b);
  });
});
