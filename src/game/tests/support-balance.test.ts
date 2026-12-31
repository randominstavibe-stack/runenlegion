import { describe, expect, it } from 'vitest';
import type { ClassId, CombatResult } from '../types';
import { createRng } from '../rng';
import { CLASSES } from '../data/classes';
import { createUnit } from '../systems/rewards';
import { computeUnit } from '../systems/stats';
import { simulateCombat, type CombatInput } from '../systems/combat';

const SUPPORTS: ClassId[] = ['berserker', 'paladin', 'healer', 'summoner'];

function combat(
  classes: ClassId[],
  tier: number,
  level: number,
  enemyIds: string[],
  advLevel: number,
  seed: number,
  boss = false,
): { result: CombatResult; supportUid: string; supportMaxHp: number } {
  const rng = createRng(seed * 7919 + 13);
  const units = classes.map((classId) => createUnit(classId, tier, level, rng));
  const input: CombatInput = {
    players: units.map((unit, i) => ({ unit, row: i < 2 ? 'front' : 'back', slot: i })),
    relicIds: [],
    team: units,
    enemies: enemyIds,
    advLevel,
    elite: false,
    boss,
    seed,
    intro: 'Support-Balance-Test',
  };
  const result = simulateCombat(input);
  const support = units[3];
  const supportUid = `p-${support.id}`;
  const supportSnap = result.combatants.find((c) => c.uid === supportUid);
  if (!supportSnap) throw new Error(`Support ${support.id} fehlt im Kampfergebnis`);
  return { result, supportUid, supportMaxHp: supportSnap.maxHp };
}

/** Summiert die Beiträge der Support-Einheit aus den Kampfereignissen. */
function contributions(result: CombatResult, uid: string) {
  let damage = 0;
  let heal = 0;
  let auraHeal = 0;
  let shield = 0;
  let casts = 0;
  let summons = 0;
  for (const e of result.events) {
    if (e.sourceUid === uid) {
      if (e.type === 'damage') damage += e.amount ?? 0;
      if (e.type === 'heal') {
        heal += e.amount ?? 0;
        if (e.text === 'Aura') auraHeal += e.amount ?? 0;
      }
      if (e.type === 'shield') shield += e.amount ?? 0;
      if (e.type === 'ability') casts++;
    }
    if (e.type === 'summon' && e.snapshot?.side === 'player') summons++;
  }
  return { damage, heal, auraHeal, shield, casts, summons };
}

type ContributionTotals = ReturnType<typeof contributions>;

function sumContributions(runs: Array<{ result: CombatResult; supportUid: string }>): ContributionTotals {
  return runs
    .map((run) => contributions(run.result, run.supportUid))
    .reduce<ContributionTotals>(
      (sum, c) => ({
        damage: sum.damage + c.damage,
        heal: sum.heal + c.heal,
        auraHeal: sum.auraHeal + c.auraHeal,
        shield: sum.shield + c.shield,
        casts: sum.casts + c.casts,
        summons: sum.summons + c.summons,
      }),
      { damage: 0, heal: 0, auraHeal: 0, shield: 0, casts: 0, summons: 0 },
    );
}

function assertAllAbilitiesUsed(
  runs: Array<{ result: CombatResult; supportUid: string }>,
  support: ClassId,
  tier: number,
) {
  const used = new Set(
    runs.flatMap((run) =>
      run.result.events
        .filter((e) => e.type === 'ability' && e.sourceUid === run.supportUid)
        .map((e) => e.abilityId),
    ),
  );
  const missing = CLASSES[support].evolutions[tier - 1].abilityIds.filter((id) => !used.has(id));
  expect(missing, `${support} Stufe ${tier}: nie gewirkte Fähigkeiten`).toEqual([]);
}

describe('Support-Balance', () => {
  it('Seelenwacht/Seelenbindung vergibt bei jedem Kill Schild proportional zur max. HP', () => {
    for (const [tier, percent] of [
      [1, 0.04],
      [4, 0.08],
    ] as const) {
      const { result, supportUid, supportMaxHp } = combat(
        ['warrior', 'ranger', 'mage', 'summoner'],
        tier,
        15,
        ['slime', 'slime', 'slime'],
        1,
        42,
      );
      const expected = Math.round(supportMaxHp * percent);
      const kills = result.events.filter(
        (e) => e.type === 'death' && e.targetName === 'Aschenschleim',
      );
      expect(kills).toHaveLength(3);
      for (const kill of kills) {
        const after = result.events.slice(result.events.indexOf(kill) + 1);
        const shield = after.find(
          (e) => e.type === 'shield' && e.sourceUid === supportUid && e.amount === expected,
        );
        expect(shield, `Kein Passive-Schild nach ${kill.targetName}`).toBeDefined();
      }
    }
  });

  it('T4-Support-Kits tragen auf hoher Stufe messbar bei', () => {
    for (const support of SUPPORTS) {
      const runs = Array.from({ length: 8 }, (_, seed) =>
        combat(
          ['warrior', 'ranger', 'mage', support],
          4,
          15,
          ['volcano_boss'],
          30,
          seed,
          true,
        ),
      );
      const wins = runs.filter((r) => r.result.winner === 'player').length;
      expect(wins).toBeGreaterThanOrEqual(6);
      assertAllAbilitiesUsed(runs, support, 4);

      const totals = sumContributions(runs);
      expect(totals.casts).toBeGreaterThan(0);
      if (support === 'berserker') {
        expect(totals.damage).toBeGreaterThan(1000);
      } else if (support === 'paladin') {
        expect(totals.auraHeal).toBeGreaterThan(0);
        expect(totals.shield).toBeGreaterThan(0);
      } else if (support === 'healer') {
        expect(totals.heal).toBeGreaterThan(1000);
        expect(totals.auraHeal).toBeGreaterThan(0);
      } else {
        expect(totals.damage).toBeGreaterThan(500);
        expect(totals.shield).toBeGreaterThan(0);
        expect(totals.summons).toBeGreaterThan(0);
      }
    }
  });

  it('T3-Support-Kits bleiben auf ihrer Stufe funktionsfähig', () => {
    for (const support of SUPPORTS) {
      const runs = Array.from({ length: 6 }, (_, seed) =>
        combat(
          ['warrior', 'ranger', 'mage', support],
          3,
          12,
          ['ruins_boss'],
          20,
          seed,
          true,
        ),
      );
      const wins = runs.filter((r) => r.result.winner === 'player').length;
      expect(wins).toBeGreaterThanOrEqual(4);
      assertAllAbilitiesUsed(runs, support, 3);

      const totals = sumContributions(runs);
      expect(totals.casts).toBeGreaterThan(0);
      if (support === 'berserker') {
        expect(totals.damage).toBeGreaterThan(0);
      } else if (support === 'paladin') {
        expect(totals.shield).toBeGreaterThan(0);
        expect(totals.damage).toBeGreaterThan(0);
      } else if (support === 'healer') {
        expect(totals.heal).toBeGreaterThan(0);
      } else {
        expect(totals.damage).toBeGreaterThan(0);
        expect(totals.summons).toBeGreaterThan(0);
      }
    }
  });

  it('Amoklauf verteilt neun Hiebe auf bis zu drei Ziele', () => {
    for (const enemyCount of [1, 3]) {
      const { result, supportUid } = combat(
        ['warrior', 'ranger', 'mage', 'berserker'],
        4,
        15,
        Array.from({ length: enemyCount }, () => 'volcano_boss'),
        30,
        0,
        true,
      );
      const casts = result.events.filter(
        (e) => e.type === 'ability' && e.sourceUid === supportUid && e.abilityId === 'b4_rampage',
      ).length;
      expect(casts, `Amoklauf wurde bei ${enemyCount} Gegnern nicht gewirkt`).toBeGreaterThan(0);
      const hitEvents = result.events.filter(
        (e) => e.type === 'damage' && e.sourceUid === supportUid && e.abilityId === 'b4_rampage',
      );
      expect(hitEvents.length % 3).toBe(0);
      expect(hitEvents.length).toBeGreaterThanOrEqual(casts * 3);
      const perTarget = new Map<string, number>();
      for (const event of hitEvents) {
        perTarget.set(event.targetUid ?? 'unknown', (perTarget.get(event.targetUid ?? 'unknown') ?? 0) + 1);
      }
      // Jeder Cast wählt bis zu drei Ziele; jedes Ziel bekommt je Cast Dreier-Hiebe.
      expect(perTarget.size).toBe(Math.min(3, enemyCount));
      for (const count of perTarget.values()) expect(count).toBe(casts * 3);
    }
  });

  it('T3-Paladin trägt den Kampfbeginn-Schild als Passive', () => {
    const paladin = createUnit('paladin', 3, 12, createRng(1));
    const computed = computeUnit(paladin, { relicIds: [], team: [paladin] });
    expect(computed.teamShieldStart).toBeCloseTo(0.15);

    const { result } = combat(
      ['warrior', 'ranger', 'mage', 'paladin'],
      3,
      12,
      ['slime', 'slime', 'slime'],
      1,
      0,
    );
    const firstHit = result.events.find(
      (e) => e.type === 'damage' && e.targetUid?.startsWith('p-'),
    );
    expect(firstHit?.shieldAfter).toBeGreaterThan(0);
  });
});
