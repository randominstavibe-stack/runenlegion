import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../data/abilities';
import {
  STUN_DR_MAX_CHAIN,
  STUN_DR_WINDOW_MS,
  simulateCombat,
  stunDurationWithDr,
} from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { createRng } from '../rng';
import { logLinesUntil } from '../../ui/arena/timeline';
import type { AbilityDef } from '../types';

const withAbility = <T>(ability: AbilityDef, run: () => T): T => {
  const previous = ABILITIES[ability.id];
  ABILITIES[ability.id] = ability;
  try {
    return run();
  } finally {
    if (previous) ABILITIES[ability.id] = previous;
    else delete ABILITIES[ability.id];
  }
};

describe('Betäubungs-Diminishing-Returns', () => {
  it('halbiert aufeinanderfolgende Stuns und macht den vierten immun', () => {
    expect(stunDurationWithDr(1.2, 0)).toBeCloseTo(1.2);
    expect(stunDurationWithDr(1.2, 1)).toBeCloseTo(0.6);
    expect(stunDurationWithDr(1.2, 2)).toBeCloseTo(0.3);
    expect(stunDurationWithDr(1.2, STUN_DR_MAX_CHAIN)).toBe(0);
    expect(stunDurationWithDr(1.2, 99)).toBe(0);
  });

  it('begrenzt zwei Stunner gegen einen Boss auf abnehmende Stun-Dauern', () => {
    const ability: AbilityDef = {
      id: 'test_stun_dr',
      name: 'Teststurm',
      desc: '',
      // Die Engine setzt die Abklingzeit auf mindestens 1,5 s; mehrere Casts
      // fallen damit in das 8-s-Fenster.
      cooldown: 0.1,
      element: 'holy',
      effects: [
        { kind: 'damage', target: 'enemyMelee', power: 0.2 },
        { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 1.2 },
      ],
    };

    withAbility(ability, () => {
      const rng = createRng(991);
      const a = createUnit('warrior', 4, 20, rng);
      const b = createUnit('paladin', 4, 20, rng);
      const result = simulateCombat({
        players: [
          { unit: a, row: 'front', slot: 0, abilityIds: [ability.id] },
          { unit: b, row: 'front', slot: 1, abilityIds: [ability.id] },
        ],
        relicIds: [],
        team: [a, b],
        enemies: ['ruins_boss'],
        advLevel: 20,
        elite: false,
        boss: true,
        seed: 991,
        intro: 'Stun-DR-Test',
      });

      const stunDurations = result.events
        .filter(
          (event) =>
            event.type === 'status' &&
            event.statusId === 'stun' &&
            event.abilityId === ability.id &&
            (event.duration ?? 0) > 0,
        )
        .map((event) => event.duration ?? 0);
      expect(stunDurations.length).toBeGreaterThanOrEqual(3);
      expect(Math.max(...stunDurations)).toBeLessThanOrEqual(1.2);
      // Innerhalb des Fensters müssen gedrosselte Stuns auftreten; nach 8 s
      // darf die Kette wieder mit voller Dauer beginnen.
      expect(stunDurations.some((duration) => duration <= 0.61)).toBe(true);
      expect(stunDurations.some((duration) => duration <= 0.31)).toBe(true);
      expect(result.durationMs).toBeGreaterThan(STUN_DR_WINDOW_MS);
      // Nach Ablauf des Fensters muss wieder ein voller Stun möglich sein;
      // erfolglose Versuche dürfen die Immunität nicht dauerhaft verlängern.
      expect(stunDurations.filter((duration) => duration > 1.19).length).toBeGreaterThanOrEqual(2);
      // Kein Stun darf unter der Engine-Untergrenze liegen oder negativ sein.
      expect(stunDurations.every((duration) => duration >= 0.29)).toBe(true);

      // Resist-Ereignisse kommen aus der Engine und tragen die explizite
      // Attribution bis ins Kampfprotokoll – nicht nur ein synthetischer Test.
      const resists = result.events.filter(
        (event) => event.type === 'status' && event.mechanic === 'stun-resist',
      );
      expect(resists.length).toBeGreaterThan(0);
      expect(resists.every((event) => event.duration === 0)).toBe(true);
      expect(
        logLinesUntil(result, result.durationMs, 400).some((line) =>
          line.endsWith('widersteht der Betäubung.'),
        ),
      ).toBe(true);

      // Die DR darf den Boss nicht komplett ausschalten: Er bekommt zwischen
      // den Immunitätsfenstern eigene Aktionen und die Stun-Zeit bleibt unter
      // einer Mehrheit des Kampfes.
      const bossUid = result.combatants.find((combatant) => combatant.side === 'enemy')?.uid;
      const bossActions = result.events.filter(
        (event) =>
          event.sourceUid === bossUid && (event.type === 'attack' || event.type === 'ability'),
      ).length;
      expect(bossActions).toBeGreaterThan(0);
      const totalStunSeconds = stunDurations.reduce((sum, duration) => sum + duration, 0);
      expect(totalStunSeconds).toBeLessThan((result.durationMs / 1000) * 0.75);
    });
  });
});
