import { describe, expect, it } from 'vitest';
import type { CombatResult } from '../../game/types';
import { logLinesUntil } from './timeline';

const result = {
  events: [
    { t: 0, type: 'ability', sourceName: 'Magierin', text: 'Singularität' },
    { t: 100, type: 'damage', sourceName: 'Magierin', targetName: 'Boss', amount: 433, mechanic: 'detonate' },
    { t: 200, type: 'damage', sourceName: 'Magierin', targetName: 'Diener', amount: 50, mechanic: 'chain' },
    { t: 300, type: 'heal', sourceName: 'Assassine', targetName: 'Assassine', amount: 35, mechanic: 'lifesteal' },
    { t: 350, type: 'status', targetName: 'Boss', text: 'Betäubung resistent', mechanic: 'stun-resist' },
  ],
} as unknown as CombatResult;

describe('Kampfprotokoll: Mechanik-Attribution', () => {
  it('nennt Detonation, Kette und Lifesteal aus den Ereignissen', () => {
    const lines = logLinesUntil(result, 1000);
    expect(lines).toContain('Detonation: 433 an Boss.');
    expect(lines).toContain('Kette: 50 an Diener.');
    expect(lines).toContain('Assassine saugt 35 Leben.');
    expect(lines).toContain('Boss widersteht der Betäubung.');
  });

  it('zeigt nur Ereignisse bis zum Wiedergabezeitpunkt', () => {
    expect(logLinesUntil(result, 150)).not.toContain('Kette: 50 an Diener.');
    expect(logLinesUntil(result, 250)).toContain('Kette: 50 an Diener.');
  });
});
