import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../data/abilities';
import {
  chainTargetFor,
  detonateBonusFor,
  healPerTargetAmount,
  payAbilityCost,
  simulateCombat,
} from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { computeUnit } from '../systems/stats';
import { createRng } from '../rng';
import type { AbilityDef, ActiveStatus, Combatant } from '../types';

const stats = {
  hp: 1000,
  atk: 100,
  def: 0,
  speed: 1,
  crit: 0,
  critDmg: 1.5,
  lifesteal: 0,
  healPower: 0,
};

/** Minimaler Kämpfer für die reinen Effekt-Helfer. */
const combatant = (over: Partial<Combatant> = {}): Combatant => ({
  uid: 'unit',
  side: 'player',
  name: 'Testheld',
  classId: 'assassin',
  sprite: null,
  tier: 4,
  isBoss: false,
  row: 'front',
  slot: 0,
  stats: { ...stats },
  maxHp: 1000,
  hp: 1000,
  shield: 0,
  statuses: [],
  abilityIds: [],
  abilityCds: {},
  attackTimer: 0,
  attacksMade: 0,
  buffs: [],
  damageDealt: 0,
  healingDone: 0,
  phase: 1,
  ...over,
});

/** Registriert eine Testfähigkeit nur für die Dauer des Tests. */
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

const runAbility = (
  abilityId: string,
  seed: number,
  enemies: string[],
  markStacks = 0,
  classId: 'assassin' | 'healer' = 'assassin',
) => {
  const unit = createUnit(classId, 4, 20, createRng(seed));
  return simulateCombat({
    players: [{ unit, row: 'front', slot: 0, abilityIds: [abilityId] }],
    relicIds: [],
    team: [unit],
    enemies,
    advLevel: 1,
    elite: false,
    boss: true,
    seed,
    intro: 'Effekt-Test',
    enemyStatuses: enemies.map(() =>
      markStacks
        ? [{ id: 'mark' as const, remaining: 30, stacks: markStacks, power: 0 }]
        : [],
    ),
  });
};

/** Ereignisse zwischen dem ersten und zweiten Cast derselben Fähigkeit. */
const firstCast = (result: ReturnType<typeof runAbility>, abilityId: string) => {
  const start = result.events.findIndex(
    (event) => event.type === 'ability' && event.abilityId === abilityId,
  );
  if (start < 0) return [];
  const end = result.events.findIndex(
    (event, index) => index > start && event.type === 'ability' && event.abilityId === abilityId,
  );
  return result.events.slice(start, end === -1 ? undefined : end);
};

const damageIn = (events: ReturnType<typeof firstCast>, abilityId: string) =>
  events.filter((event) => event.type === 'damage' && event.abilityId === abilityId);

describe('Effekt-Helfer', () => {
  it('zieht Lebenskosten ab und meldet den tatsächlich gezahlten Betrag', () => {
    const full = { hp: 1000, maxHp: 1000 };
    expect(payAbilityCost(full, 0.12)).toEqual({ due: 120, paid: 120 });
    expect(full.hp).toBe(880);

    const partial = { hp: 2, maxHp: 1000 };
    expect(payAbilityCost(partial, 0.12)).toEqual({ due: 120, paid: 1 });
    expect(partial.hp).toBe(1);

    const atOne = { hp: 1, maxHp: 1000 };
    expect(payAbilityCost(atOne, 0.12)).toEqual({ due: 120, paid: 0 });
    expect(atOne.hp).toBe(1);

    // Die Forderung wird auf ganze Leben gerundet, nicht abgeschnitten.
    expect(payAbilityCost({ hp: 10, maxHp: 33 }, 0.12)).toEqual({ due: 4, paid: 4 });
  });

  it('liest Detonate-Stapel vor dem Treffer, ohne sie zu verbrauchen', () => {
    const mark: ActiveStatus = { id: 'mark', remaining: 30, stacks: 3, power: 0 };
    const burn: ActiveStatus = { id: 'burn', remaining: 5, stacks: 1, power: 10 };
    const target = { statuses: [mark, burn] };

    expect(detonateBonusFor(target, { status: 'mark', perStack: 0.12 })).toEqual({
      stacks: 3,
      bonus: 0.36,
    });
    expect(target.statuses[0].stacks).toBe(3);
    expect(detonateBonusFor(target, { status: 'bleed', perStack: 0.12 })).toEqual({
      stacks: 0,
      bonus: 0,
    });
  });

  it('skaliert healPerTarget mit dem effektiven Angriff, nicht mit Heilung', () => {
    const plain = combatant();
    expect(healPerTargetAmount(plain, 0.35)).toBeCloseTo(35);

    const healer = combatant({ stats: { ...stats, healPower: 4 } });
    expect(healPerTargetAmount(healer, 0.35)).toBeCloseTo(35);

    const stronger = combatant({ stats: { ...stats, atk: 200 } });
    expect(healPerTargetAmount(stronger, 0.35)).toBeCloseTo(70);

    // Der Berzerker-Passiv (unter 50 % HP) zählt zum effektiven Angriff.
    const low = combatant({ classId: 'berserker', tier: 3, hp: 100, maxHp: 1000 });
    expect(healPerTargetAmount(low, 0.35)).toBeCloseTo(100 * 1.35 * 0.35);
  });

  it('wählt das Kettensprung-Ziel ohne Primärziele und bevorzugt die Hinterlinie', () => {
    type Foe = { side: Combatant['side']; hp: number; row: Combatant['row'] };
    const foe = (name: string, hp: number, row: Combatant['row']): Foe & { name: string } => ({
      name,
      side: 'enemy',
      hp,
      row,
    });
    const primary = foe('primär', 500, 'front');
    const backLow = foe('hinten-schwach', 40, 'back');
    const backHigh = foe('hinten-stark', 80, 'back');
    const frontLow = foe('vorne-schwach', 20, 'front');
    const ally: Foe = { side: 'player', hp: 10, row: 'front' };
    const dead = { ...foe('tot', 5, 'back'), hp: 0 };
    const combatants = [primary, backLow, backHigh, frontLow, ally, dead];

    expect(chainTargetFor('player', 'enemyBackline', [primary], combatants)).toBe(backLow);
    expect(chainTargetFor('player', 'enemyMelee', [primary], combatants)).toBe(frontLow);
    // Ohne erreichbare Hinterlinie fällt die Wahl auf die übrigen Gegner zurück.
    expect(chainTargetFor('player', 'enemyBackline', [primary], [primary, frontLow, ally])).toBe(
      frontLow,
    );
    // Nur Primärziele, Tote und Verbündete übrig: kein Sprungziel.
    expect(chainTargetFor('player', 'enemyMelee', [primary], [primary, ally, dead])).toBeUndefined();

    // Auch ein gegnerischer Wirker springt auf die andere Seite über.
    const playerLow: Foe = { side: 'player', hp: 30, row: 'back' };
    const playerHigh: Foe = { side: 'player', hp: 80, row: 'front' };
    expect(chainTargetFor('enemy', 'enemyMelee', [], [playerHigh, playerLow])).toBe(playerLow);
  });

  it('wendet Detonate nur auf den ersten Treffer an und heilt einmal danach', () => {
    const ability: AbilityDef = {
      id: 'test_rider',
      name: 'Testriss',
      desc: '',
      cooldown: 0.1,
      element: 'physical',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 1,
          hits: 2,
          detonate: { status: 'mark', perStack: 0.25 },
          healPerTarget: 0.5,
        },
      ],
    };
    withAbility(ability, () => {
      const marked = runAbility(ability.id, 21, ['ruins_boss'], 2);
      const markedCast = firstCast(marked, ability.id);
      const markedHits = damageIn(markedCast, ability.id);
      expect(markedHits).toHaveLength(2);

      // Ohne Detonate bleibt die Markierung liegen, der Basistreffer ist gleich.
      ability.effects[0].detonate = undefined;
      const plain = runAbility(ability.id, 21, ['ruins_boss'], 2);
      const plainHits = damageIn(firstCast(plain, ability.id), ability.id);
      expect(plainHits).toHaveLength(2);

      // Der Bonus zählt nur für den ersten Treffer; der zweite ist identisch.
      expect(markedHits[0].amount ?? 0).toBeGreaterThan((plainHits[0].amount ?? 0) * 1.25);
      expect(markedHits[1].amount).toBe(plainHits[1].amount);
      // Die Detonation ist am Ereignis erkennbar; nur der erste Treffer trägt sie.
      expect(markedHits[0].mechanic).toBe('detonate');
      expect(markedHits[1].mechanic).toBeUndefined();

      // Die Lifesteal-Heilung kommt genau einmal pro Ziel nach der Trefferserie.
      const heals = markedCast.filter(
        (event) => event.type === 'heal' && event.text === 'Testriss',
      );
      expect(heals).toHaveLength(1);
      const unit = createUnit('assassin', 4, 20, createRng(21));
      const atk = computeUnit(unit, { relicIds: [], team: [unit] }).stats.atk;
      expect(heals[0].amount).toBe(Math.round(atk * 0.5));
      expect(heals[0].mechanic).toBe('lifesteal');
      expect(markedCast.indexOf(heals[0])).toBeGreaterThan(markedCast.indexOf(markedHits[1]));
    });
  });

  it('verbraucht Detonate-Marken nach der Trefferserie', () => {
    const ability: AbilityDef = {
      id: 'test_detonate_consume',
      name: 'Testverbrauch',
      desc: '',
      cooldown: 0.1,
      element: 'physical',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 0.5,
          hits: 2,
          // Kein healPerTarget: der Test misst nur die Marken.
          detonate: { status: 'mark', perStack: 0.25 },
        },
      ],
    };
    withAbility(ability, () => {
      const secondCastFirstHit = (result: ReturnType<typeof runAbility>) => {
        const casts = result.events.filter(
          (event) => event.type === 'ability' && event.abilityId === ability.id,
        );
        expect(casts.length).toBeGreaterThanOrEqual(2);
        const start = result.events.indexOf(casts[1]);
        const hit = result.events
          .slice(start)
          .find((event) => event.type === 'damage' && event.abilityId === ability.id);
        expect(hit).toBeDefined();
        return hit;
      };

      const marked = runAbility(ability.id, 41, ['bone_colossus'], 2, 'healer');
      const plain = runAbility(ability.id, 41, ['bone_colossus'], 0, 'healer');
      // Wären die Marken noch da, würde der zweite Cast erneut Detonate zünden;
      // nach dem Verbrauch trifft er wie ein unmarkierter Lauf.
      expect(secondCastFirstHit(marked)?.amount).toBe(secondCastFirstHit(plain)?.amount);
    });
  });

  it('gibt dem Kettensprung-Ziel Schaden, Status und den Ketten-Multiplikator', () => {
    const ability: AbilityDef = {
      id: 'test_chain',
      name: 'Testkette',
      desc: '',
      cooldown: 0.1,
      element: 'shadow',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 2,
          chain: { power: 0.5, statuses: ['hex', 'poison'], duration: 6 },
        },
      ],
    };
    withAbility(ability, () => {
      const result = runAbility(ability.id, 31, ['ruins_boss', 'goblin_king']);
      const castEvents = firstCast(result, ability.id);
      const hits = damageIn(castEvents, ability.id);
      expect(hits).toHaveLength(2);
      const [primary, chained] = hits;
      expect(chained.targetUid).toBeDefined();
      expect(chained.targetUid).not.toBe(primary.targetUid);
      expect(chained.mechanic).toBe('chain');

      // Die Fähigkeit hat keine direkten Status-Effekte: hex/poison kommen
      // ausschließlich aus dem Kettensprung.
      const statuses = castEvents.filter(
        (event) =>
          event.type === 'status' &&
          event.abilityId === ability.id &&
          event.targetUid === chained.targetUid,
      );
      expect(statuses.map((event) => event.statusId)).toEqual(
        expect.arrayContaining(['hex', 'poison']),
      );
      expect(statuses.every((event) => event.mechanic === 'chain')).toBe(true);
      expect(castEvents.indexOf(chained)).toBeLessThan(castEvents.indexOf(statuses[0]));

      // Halber Kettenwert muss rund halb so viel Schaden machen; der
      // Primärschaden bleibt als Kontrolle identisch.
      const chain = ability.effects[0].chain;
      expect(chain).toBeDefined();
      if (!chain) return;
      chain.power = 0.25;
      const weaker = runAbility(ability.id, 31, ['ruins_boss', 'goblin_king']);
      const weakerHits = damageIn(firstCast(weaker, ability.id), ability.id);
      expect(weakerHits).toHaveLength(2);
      expect(weakerHits[0].amount).toBe(primary.amount);
      const ratio = (chained.amount ?? 0) / (weakerHits[1].amount ?? 0);
      expect(ratio).toBeGreaterThan(1.8);
      expect(ratio).toBeLessThan(2.2);
    });
  });
});
