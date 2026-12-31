import { afterAll, describe, expect, it } from 'vitest';
import { ABILITIES } from '../data/abilities';
import { ENEMIES } from '../data/enemies';
import {
  detonateBonusFor,
  executeBonusAt,
  payAbilityCost,
  simulateCombat,
} from '../systems/combat';
import { damageAt } from '../systems/damage';
import { createRng } from '../rng';
import { createUnit } from '../systems/rewards';
import { computeUnit } from '../systems/stats';
import type { AbilityDef, ActiveStatus, CombatEvent, EnemyDef } from '../types';

const DUMMY_ID = 'test_invariant_dummy';
const SHAMAN_ID = 'goblin_shaman';
const previousDummy = ENEMIES[DUMMY_ID];

/**
 * Eine stehende, betäubte Prüfpuppe mit exakt gesetzten Lebenspunkten. Sie
 * greift nicht an; so hängt kein Test von gegnerischem Schaden oder Zufall ab.
 */
function setDummyHp(hp: number) {
  const dummy: EnemyDef = {
    id: DUMMY_ID,
    name: 'Prüfpuppe',
    sprite: 'slime',
    rarity: 'common',
    element: 'physical',
    row: 'front',
    hp,
    atk: 0,
    def: 0,
    speed: 0.2,
    crit: 0,
    critDmg: 1,
    abilityIds: [],
    desc: 'Nur für Invarianten-Tests.',
  };
  ENEMIES[DUMMY_ID] = dummy;
}

afterAll(() => {
  if (previousDummy) ENEMIES[DUMMY_ID] = previousDummy;
  else delete ENEMIES[DUMMY_ID];
});

const stunned = (marks = 0): ActiveStatus[] => [
  { id: 'stun', remaining: 60, stacks: 1, power: 0 },
  ...(marks
    ? [{ id: 'mark' as const, remaining: 60, stacks: marks, power: 0 }]
    : []),
];

/** Registriert Testfähigkeiten nur für die Dauer des Tests. */
function withAbilities<T>(abilities: AbilityDef[], run: () => T): T {
  const previous = abilities.map((ability) => ABILITIES[ability.id]);
  for (const ability of abilities) ABILITIES[ability.id] = ability;
  try {
    return run();
  } finally {
    abilities.forEach((ability, index) => {
      if (previous[index]) ABILITIES[ability.id] = previous[index];
      else delete ABILITIES[ability.id];
    });
  }
}

function combat(
  abilityId: string,
  seed: number,
  options: {
    enemies?: string[];
    marks?: number;
    unitHp?: number;
    abilityIds?: string[];
  } = {},
) {
  const enemies = options.enemies ?? [DUMMY_ID];
  const unit = createUnit('assassin', 4, 20, createRng(seed));
  if (options.unitHp != null) unit.hp = options.unitHp;
  return simulateCombat({
    players: [{ unit, row: 'front', slot: 0, abilityIds: options.abilityIds ?? [abilityId] }],
    relicIds: [],
    team: [unit],
    enemies,
    advLevel: 0,
    elite: false,
    boss: false,
    seed,
    intro: 'Invarianten-Test',
    enemyStatuses: enemies.map((_, index) => (index === 0 ? stunned(options.marks ?? 0) : stunned())),
  });
}

/** Ereignisse des ersten Casts einer Fähigkeit (bis zum nächsten Cast). */
function firstCast(result: ReturnType<typeof combat>, abilityId: string): CombatEvent[] {
  const start = result.events.findIndex(
    (event) => event.type === 'ability' && event.abilityId === abilityId,
  );
  if (start < 0) return [];
  const end = result.events.findIndex(
    (event, index) =>
      index > start && event.type === 'ability' && event.abilityId === abilityId,
  );
  return result.events.slice(start, end === -1 ? undefined : end);
}

const damageOf = (events: CombatEvent[], abilityId: string) =>
  events.filter((event) => event.type === 'damage' && event.abilityId === abilityId);

const firstDamage = (result: ReturnType<typeof combat>, abilityId: string) => {
  const hit = damageOf(firstCast(result, abilityId), abilityId)[0];
  if (!hit) throw new Error(`Kein Schaden für ${abilityId}`);
  return hit;
};

const ability = (over: Partial<AbilityDef> & Pick<AbilityDef, 'id' | 'effects'>): AbilityDef => ({
  name: over.id,
  desc: '',
  cooldown: 0.1,
  element: 'physical',
  ...over,
});

describe('Kampf-Invarianten an undefinierten Kanten', () => {
  it('beendet einen Multi-Hit-Cast sauber, wenn das Primärziel zwischen den Treffern stirbt', () => {
    const test = ability({
      id: 'test_death_between_hits',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 1,
          hits: 3,
          detonate: { status: 'mark', perStack: 0.5 },
          healPerTarget: 0.5,
          chain: { power: 0.05, statuses: ['bleed'], duration: 6 },
        },
      ],
    });

    withAbilities([test], () => {
      // Kalibrierung: der erste Treffer wird mit sehr hohen HP gemessen, damit
      // die Puppe sicher überlebt; der Wert ist deterministisch für diesen Seed.
      setDummyHp(100_000);
      const calibration = combat(test.id, 71, { enemies: [DUMMY_ID, SHAMAN_ID], marks: 3 });
      const first = firstDamage(calibration, test.id).amount ?? 1;
      expect(first).toBeGreaterThan(0);

      // 1,2× Erster Treffer: Treffer 1 überlebt, Treffer 2 tötet. Treffer 3
      // wird von der Engine übersprungen, weil das Ziel bereits tot ist.
      setDummyHp(Math.max(2, Math.round(first * 1.2)));
      const result = combat(test.id, 71, { enemies: [DUMMY_ID, SHAMAN_ID], marks: 3 });
      const events = firstCast(result, test.id);
      const hits = damageOf(events, test.id);

      // Primärziel: genau zwei Treffer, der zweite mit 0 HP (Overkill bleibt
      // als voller Schadensbetrag im Ereignis erhalten).
      const primaryUid = hits[0].targetUid;
      expect(primaryUid).toBeDefined();
      const primaryHits = hits.filter((hit) => hit.targetUid === primaryUid);
      expect(primaryHits).toHaveLength(2);
      expect(primaryHits[0].hpAfter).toBeGreaterThan(0);
      expect(primaryHits[1].hpAfter).toBe(0);

      // Detonate zählt nur für den ersten Treffer; der zweite ist der normale
      // markierte Treffer. Die Marken werden erst nach der Trefferserie
      // verbraucht (nicht pro Treffer).
      expect(primaryHits[0].amount ?? 0).toBeGreaterThan((primaryHits[1].amount ?? 0) * 1.5);

      // Overkill: Der zweite Treffer übersteigt die verbliebenen HP.
      const maxHp =
        result.combatants.find((combatant) => combatant.uid === primaryUid)?.maxHp ?? 0;
      expect(maxHp).toBeGreaterThan(0);
      expect(primaryHits[1].amount ?? 0).toBeGreaterThan(
        maxHp - (primaryHits[0].amount ?? 0),
      );

      // Chain springt trotz totem Primärziel auf den lebenden zweiten Gegner.
      const chain = hits.find((hit) => hit.targetUid !== primaryUid);
      expect(chain).toBeDefined();
      expect(chain?.targetUid).toBeDefined();
      const chainStatuses = events.filter(
        (event) =>
          event.type === 'status' &&
          event.abilityId === test.id &&
          event.targetUid === chain?.targetUid,
      );
      expect(chainStatuses.map((event) => event.statusId)).toContain('bleed');

      // healPerTarget heilt den Wirker genau einmal nach der Trefferserie,
      // auch wenn das Primärziel während der Serie gestorben ist.
      const heals = events.filter((event) => event.type === 'heal' && event.text === test.name);
      expect(heals).toHaveLength(1);
      expect(heals[0].targetUid).not.toBe(primaryUid);
      const unit = createUnit('assassin', 4, 20, createRng(71));
      const atk = computeUnit(unit, { relicIds: [], team: [unit] }).stats.atk;
      expect(heals[0].amount).toBe(Math.round(atk * 0.5));
      expect(events.indexOf(heals[0])).toBeGreaterThan(events.indexOf(primaryHits[1]));

      // Derselbe Seed liefert dieselben Trefferzahlen – kein versteckter
      // Zustand aus dem vorherigen Lauf.
      const repeat = combat(test.id, 71, { enemies: [DUMMY_ID, SHAMAN_ID], marks: 3 });
      expect(damageOf(firstCast(repeat, test.id), test.id).map((hit) => hit.amount)).toEqual(
        hits.map((hit) => hit.amount),
      );
    });
  });

  it('deckelt Marken bei 3 und verbraucht alle drei für genau einen Detonate-Bonus', () => {
    const withDetonate = ability({
      id: 'test_mark_cap_detonate',
      effects: [
        { kind: 'status', target: 'enemyMelee', status: 'mark', stacks: 2, duration: 30 },
        { kind: 'status', target: 'enemyMelee', status: 'mark', stacks: 2, duration: 30 },
        { kind: 'damage', target: 'enemyMelee', power: 0.1, detonate: { status: 'mark', perStack: 0.1 } },
        { kind: 'damage', target: 'enemyMelee', power: 0.1, bonusVs: { status: 'mark', bonus: 0.1 } },
      ],
    });
    const withoutDetonate = ability({
      id: 'test_mark_cap_plain',
      effects: [
        { kind: 'status', target: 'enemyMelee', status: 'mark', stacks: 2, duration: 30 },
        { kind: 'status', target: 'enemyMelee', status: 'mark', stacks: 2, duration: 30 },
        { kind: 'damage', target: 'enemyMelee', power: 0.1 },
        { kind: 'damage', target: 'enemyMelee', power: 0.1, bonusVs: { status: 'mark', bonus: 0.1 } },
      ],
    });
    const initialThree = ability({
      id: 'test_mark_cap_initial',
      effects: [
        { kind: 'damage', target: 'enemyMelee', power: 0.1, detonate: { status: 'mark', perStack: 0.1 } },
      ],
    });

    withAbilities([withDetonate, withoutDetonate, initialThree], () => {
      setDummyHp(1000);
      const stacked = combat(withDetonate.id, 91);
      const stackedCast = firstCast(stacked, withDetonate.id);
      const stackedDamage = damageOf(stackedCast, withDetonate.id);
      expect(stackedDamage).toHaveLength(2);

      const statusEvents = stackedCast.filter(
        (event) => event.type === 'status' && event.abilityId === withDetonate.id,
      );
      expect(statusEvents.map((event) => event.stacks)).toEqual([2, 3]);

      // Der Detonate-Treffer entspricht exakt einem Lauf mit drei Startmarken:
      // der Bonus rechnet mit drei Stapeln, nicht mit den vier angeforderten.
      setDummyHp(1000);
      const initial = combat(initialThree.id, 91, { marks: 3 });
      expect(stackedDamage[0].amount).toBe(firstDamage(initial, initialThree.id).amount);

      // Ohne Detonate bleiben die drei Marken liegen und verstärken den
      // folgenden bonusVs-Treffer; mit Detonate sind sie danach verbraucht.
      setDummyHp(1000);
      const plain = combat(withoutDetonate.id, 91);
      const plainDamage = damageOf(firstCast(plain, withoutDetonate.id), withoutDetonate.id);
      expect(plainDamage).toHaveLength(2);
      expect(stackedDamage[1].amount ?? 0).toBeLessThan(plainDamage[1].amount ?? 0);

      const mark: ActiveStatus = { id: 'mark', remaining: 30, stacks: 3, power: 0 };
      const bonus = detonateBonusFor({ statuses: [mark] }, { status: 'mark', perStack: 0.1 });
      expect(bonus.stacks).toBe(3);
      expect(bonus.bonus).toBeCloseTo(0.3, 10);
    });
  });

  it('gibt an der Execute-Schwelle selbst keinen Bonus, knapp darunter den vollen Bonus', () => {
    // Die Engine nutzt exakt diese Funktion; die Schwelle ist strikt `<`.
    expect(executeBonusAt(0.4, 0.4, 0.7)).toBe(0);
    expect(executeBonusAt(0.3999, 0.4, 0.7)).toBe(0.7);
    expect(executeBonusAt(0.41, 0.4, 0.7)).toBe(0);

    const base = damageAt(100, 0, 1, { attackerRow: 'front', defenderRow: 'front' }, 0);
    const executed = damageAt(
      100,
      0,
      1,
      { attackerRow: 'front', defenderRow: 'front', executeBonus: 0.7 },
      0,
    );
    // damageAt rundet den Endwert; der Faktor 1,7 gilt vor der Rundung.
    expect(executed).toBe(Math.round(base * 1.7));
  });

  it('lässt Chain ohne zweites Ziel wirkungslos, ohne den Cast abzubrechen', () => {
    const test = ability({
      id: 'test_chain_without_target',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 0.1,
          chain: { power: 0.5, statuses: ['bleed'], duration: 5 },
        },
      ],
    });

    withAbilities([test], () => {
      setDummyHp(1000);
      const result = combat(test.id, 101, { enemies: [DUMMY_ID] });
      const events = firstCast(result, test.id);
      expect(events.some((event) => event.type === 'ability' && event.abilityId === test.id)).toBe(
        true,
      );
      const hits = damageOf(events, test.id);
      expect(hits).toHaveLength(1);
      expect(hits[0].targetUid).toBeDefined();
      // Kein Kettenschaden und kein Kettenstatus auf einem Phantomziel.
      expect(events.filter((event) => event.type === 'status' && event.abilityId === test.id)).toHaveLength(0);
    });
  });

  it('zahlt bei 1 HP keine Lebenskosten und wirkt die Fähigkeit trotzdem', () => {
    const atOne = { hp: 1, maxHp: 1000 };
    expect(payAbilityCost(atOne, 0.12)).toEqual({ due: 120, paid: 0 });
    expect(atOne.hp).toBe(1);

    const test = ability({
      id: 'test_cost_at_one',
      cost: 0.12,
      effects: [{ kind: 'damage', target: 'enemyMelee', power: 999 }],
    });

    withAbilities([test], () => {
      setDummyHp(100);
      const result = combat(test.id, 111, { unitHp: 1 });
      const events = firstCast(result, test.id);
      expect(events.some((event) => event.type === 'ability' && event.abilityId === test.id)).toBe(
        true,
      );
      expect(damageOf(events, test.id)).toHaveLength(1);
      expect(result.finalUnits.find((unit) => unit.uid.startsWith('p-'))?.hp).toBe(1);
      expect(result.log.some((line) => line.includes('zahlt'))).toBe(false);
    });
  });

  it('überspringt nach dem Tod zwischen Treffern weitere Treffer und heilt nicht das tote Ziel', () => {
    const test = ability({
      id: 'test_hits_after_death',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 1,
          hits: 5,
          healPerTarget: 0.5,
        },
      ],
    });

    withAbilities([test], () => {
      setDummyHp(100_000);
      const calibration = combat(test.id, 121);
      const first = firstDamage(calibration, test.id).amount ?? 1;
      setDummyHp(Math.max(2, Math.round(first * 1.2)));

      const result = combat(test.id, 121);
      const events = firstCast(result, test.id);
      const hits = damageOf(events, test.id);
      expect(hits).toHaveLength(2);
      expect(hits[1].hpAfter).toBe(0);
      // Nach dem tödlichen Treffer gibt es keinen weiteren Schaden am toten Ziel.
      expect(hits.every((hit) => (hit.hpAfter ?? 0) >= 0)).toBe(true);

      const heals = events.filter((event) => event.type === 'heal' && event.text === test.name);
      expect(heals).toHaveLength(1);
      const unitUid = result.combatants.find((combatant) => combatant.side === 'player')?.uid;
      expect(heals[0].targetUid).toBe(unitUid);
      expect(heals[0].amount).toBeGreaterThan(0);
      expect(events.indexOf(heals[0])).toBeGreaterThan(events.indexOf(hits[1]));
    });
  });
});
