import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../data/abilities';
import { CLASSES } from '../data/classes';
import {
  hasSelfMarkBeforePayoff,
  isMarkSetupAbility,
  markPayoffAbilityIds,
  markRoleFor,
} from '../data/markRoles';
import { simulateCombat } from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { createRng } from '../rng';
import type { ClassId, CombatEvent } from '../types';

const T4: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger', 'berserker', 'paladin', 'healer', 'summoner'];

describe('T4-Markenökonomie', () => {
  it('unterscheidet Selbstmarke vor dem Treffer von Marke danach', () => {
    expect(hasSelfMarkBeforePayoff(ABILITIES['m4_blackhole'].effects)).toBe(true);
    expect(hasSelfMarkBeforePayoff(ABILITIES['p4_condemn'].effects)).toBe(true);
    // Diese drei setzen ihre Marke erst nach dem eigenen Schaden: Sie bereiten
    // den nächsten Cast vor und dürfen nicht als Selbst-Payoff gelten.
    expect(hasSelfMarkBeforePayoff(ABILITIES['w4_judgment'].effects)).toBe(false);
    expect(hasSelfMarkBeforePayoff(ABILITIES['a4_execution'].effects)).toBe(false);
    expect(hasSelfMarkBeforePayoff(ABILITIES['r4_sunarrow'].effects)).toBe(false);
  });

  it('markiert bei Magier und Paladin vor dem eigenen Payoff', () => {
    for (const id of ['m4_blackhole', 'p4_condemn']) {
      const effects = ABILITIES[id].effects;
      const mark = effects.findIndex((e) => e.kind === 'status' && e.status === 'mark');
      const payoff = effects.findIndex(
        (e) => e.kind === 'damage' && e.detonate?.status === 'mark',
      );
      expect(mark, `${id}: Markenquelle fehlt`).toBeGreaterThanOrEqual(0);
      expect(payoff, `${id}: Detonate-Payoff fehlt`).toBeGreaterThan(mark);
    }
  });

  it('leitet Setup- und Payoff-Rollen aus den echten Kitdaten ab', () => {
    expect(CLASSES.mage.evolutions[3].abilityIds.filter(isMarkSetupAbility)).toContain('m4_blackhole');
    expect(markPayoffAbilityIds('mage', 4)).toEqual(['m4_blackhole']);
    expect(CLASSES.paladin.evolutions[3].abilityIds.filter(isMarkSetupAbility)).toContain('p4_condemn');
    expect(markPayoffAbilityIds('paladin', 4)).toEqual(['p4_condemn']);

    expect(markRoleFor('mage', 4)).toBe('both');
    expect(markRoleFor('paladin', 4)).toBe('both');
    expect(markRoleFor('healer', 4)).toBe('setup');
    expect(markRoleFor('summoner', 4)).toBe('setup');
    expect(markRoleFor('berserker', 4)).toBeNull();

    // Jede Klasse außer dem Berserker hat im T4-Kit eine sichtbare Markenrolle.
    for (const classId of T4.filter((id) => id !== 'berserker')) {
      expect(markRoleFor(classId, 4), classId).not.toBeNull();
    }
  });

  it('hält über den T4-Grundangriff eine persistente Markenquelle bereit', () => {
    const mageBasic = CLASSES.mage.evolutions[3].basic;
    const paladinBasic = CLASSES.paladin.evolutions[3].basic;
    expect(mageBasic.onHit?.status).toBe('mark');
    expect(paladinBasic.onHit?.status).toBe('mark');
    // Der Paladin war zuvor bei 20 % / 5 s; 30 % / 6 s ist die verlässlichere
    // Aufrechterhaltung gegen die 12-s-Abklingzeit von p4_condemn.
    expect(paladinBasic.onHit?.chance).toBeGreaterThanOrEqual(0.3);
    expect(paladinBasic.onHit?.duration).toBeGreaterThanOrEqual(6);

    const original = mageBasic.onHit;
    if (!original) return;
    // Determinismus: Die Wahrscheinlichkeit wird nur für diesen Lauf auf 1
    // gesetzt; getestet wird der Pfad "Grundangriff markiert → Payoff liest
    // die Marke", nicht die Wahrscheinlichkeit.
    mageBasic.onHit = { ...original, chance: 1 };
    try {
      const mage = createUnit('mage', 4, 20, createRng(7));
      const result = simulateCombat({
        players: [{ unit: mage, row: 'back', slot: 0, abilityIds: ['m4_blackhole'] }],
        relicIds: [],
        team: [mage],
        enemies: ['ruins_boss'],
        advLevel: 20,
        elite: false,
        boss: true,
        seed: 7,
        intro: 'Persistente Marken-Test',
      });
      const firstBlackhole = result.events.findIndex(
        (event) => event.type === 'ability' && event.abilityId === 'm4_blackhole',
      );
      expect(firstBlackhole).toBeGreaterThanOrEqual(0);
      const firstMark = result.events
        .slice(firstBlackhole)
        .find(
          (event) =>
            event.type === 'status' &&
            event.abilityId === 'm4_blackhole' &&
            event.statusId === 'mark',
        );
      // Eine Marke vom Grundangriff + die Selbstmarke des Blackholes.
      expect(firstMark?.stacks).toBeGreaterThanOrEqual(2);
    } finally {
      mageBasic.onHit = original;
    }
  });

  it('lässt die eigene Marke vor dem Blackhole-Treffer zünden', () => {
    const mage = createUnit('mage', 4, 20, createRng(7));
    const result = simulateCombat({
      players: [{ unit: mage, row: 'back', slot: 0, abilityIds: ['m4_blackhole'] }],
      relicIds: [],
      team: [mage],
      enemies: ['ruins_boss'],
      advLevel: 20,
      elite: false,
      boss: true,
      seed: 7,
      intro: 'Marken-Test',
    });

    const start = result.events.findIndex(
      (event) => event.type === 'ability' && event.abilityId === 'm4_blackhole',
    );
    expect(start).toBeGreaterThanOrEqual(0);
    const end = result.events.findIndex(
      (event, index) =>
        index > start && event.type === 'ability' && event.abilityId === 'm4_blackhole',
    );
    const cast = result.events.slice(start, end === -1 ? undefined : end);
    const mark = cast.findIndex(
      (event) =>
        event.type === 'status' &&
        event.abilityId === 'm4_blackhole' &&
        event.statusId === 'mark',
    );
    const hit = cast.findIndex(
      (event) => event.type === 'damage' && event.abilityId === 'm4_blackhole',
    );
    expect(mark).toBeGreaterThanOrEqual(0);
    expect(hit).toBeGreaterThan(mark);
    const damage = cast[hit] as CombatEvent;
    expect(damage.mechanic).toBe('detonate');
    expect(damage.amount ?? 0).toBeGreaterThan(0);
  });
});
