import { describe, expect, it } from 'vitest';
import type { AbilityDef, ClassId, CombatResult } from '../types';
import { ABILITIES } from '../data/abilities';
import { CLASSES } from '../data/classes';
import { createRng } from '../rng';
import { createUnit } from '../systems/rewards';
import { simulateCombat, type CombatInput } from '../systems/combat';
import { damageAt } from '../systems/damage';

/**
 * T4-Balance-Matrix und Marken-Burst.
 *
 * Die Matrix ist bewusst eine Untergrenze, keine Feinabstimmung: Sie soll ein
 * totes Kit (0 Siege, nie gewirkte Fähigkeit) und einen regressierten Payoff
 * auffangen, ohne bei jedem kleinen Balance-Tuning rot zu werden.
 */

const DPS: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger'];
const ALL: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger', 'berserker', 'paladin', 'healer', 'summoner'];
/** Feste Vergleichsgruppe; die getestete Klasse ersetzt ein Mitglied, nie dupziert. */
const TEAM_POOL: ClassId[] = ['warrior', 'ranger', 'mage', 'healer'];

interface FightRun {
  result: CombatResult;
  testedUid: string;
  damageShare: number;
}

const cache = new Map<string, FightRun[]>();

function fight(classId: ClassId, tier: 3 | 4, seed: number): FightRun {
  const level = tier === 4 ? 15 : 12;
  const boss = tier === 4 ? 'volcano_boss' : 'ruins_boss';
  const advLevel = tier === 4 ? 30 : 20;
  const teamClasses = [
    ...TEAM_POOL.filter((id) => id !== classId).slice(0, 3),
    classId,
  ];
  const rng = createRng(seed * 7919 + 13);
  const units = teamClasses.map((id) => {
    const unit = createUnit(id, tier, level, rng);
    // Volle Gruppe: simulateCombat kappt den Startwert an die berechneten Maximalwerte.
    unit.hp = 99999;
    return unit;
  });
  const input: CombatInput = {
    players: units.map((unit, i) => ({ unit, row: i < 2 ? 'front' : 'back', slot: i })),
    relicIds: [],
    team: units,
    enemies: [boss],
    advLevel,
    elite: false,
    boss: true,
    seed,
    intro: `T${tier}-Balance ${classId}`,
  };
  const result = simulateCombat(input);
  const tested = units[3];
  const testedUid = `p-${tested.id}`;
  const dealt = result.events
    .filter((event) => event.type === 'damage' && event.sourceUid === testedUid)
    .reduce((sum, event) => sum + (event.amount ?? 0), 0);
  return {
    result,
    testedUid,
    damageShare: result.playerDamage > 0 ? dealt / result.playerDamage : 0,
  };
}

function runs(classId: ClassId, tier: 3 | 4, seeds: number): FightRun[] {
  const key = `${classId}-${tier}-${seeds}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const made = Array.from({ length: seeds }, (_, seed) => fight(classId, tier, seed));
  cache.set(key, made);
  return made;
}

function castAbilities(run: FightRun): Set<string> {
  return new Set(
    run.result.events
      .filter((event) => event.type === 'ability' && event.sourceUid === run.testedUid)
      .map((event) => event.abilityId)
      .filter((id): id is string => !!id),
  );
}

function assertKitUsed(classId: ClassId, tier: 3 | 4, samples: FightRun[]) {
  const used = new Set(samples.flatMap((run) => [...castAbilities(run)]));
  const missing = CLASSES[classId].evolutions[tier - 1].abilityIds.filter((id) => !used.has(id));
  expect(missing, `${classId} Stufe ${tier}: nie gewirkte Fähigkeiten`).toEqual([]);
}

function summarise(samples: FightRun[]) {
  const wins = samples.filter((sample) => sample.result.winner === 'player').length;
  const duration =
    samples.reduce((sum, sample) => sum + sample.result.durationMs, 0) / samples.length / 1000;
  const share = samples.reduce((sum, sample) => sum + sample.damageShare, 0) / samples.length;
  return { wins, rate: wins / samples.length, duration, share, samples };
}

function printMatrix(tier: 3 | 4, rows: Array<{ classId: ClassId; summary: ReturnType<typeof summarise> }>) {
  // eslint-disable-next-line no-console
  console.log(
    `T${tier}-Matrix: ` +
      rows
        .map(
          ({ classId, summary }) =>
            `${classId} ${summary.wins}/${summary.samples.length} (${Math.round(summary.rate * 100)} %), ` +
            `${summary.duration.toFixed(1)} s, ${Math.round(summary.share * 100)} % Schaden`,
        )
        .join(' | '),
  );
}

/** Eine Matrix-Zeile: Kit gewirkt, Mindest-Siege, Mindest-Schadensanteil, Dauer. */
function assertMatrix(
  classes: ClassId[],
  tier: 3 | 4,
  seeds: number,
  minWins: number,
  minShare: number,
) {
  const rows = classes.map((classId) => {
    const samples = runs(classId, tier, seeds);
    const summary = summarise(samples);
    assertKitUsed(classId, tier, samples);
    expect(summary.wins, `${classId} T${tier}: nur ${summary.wins}/${seeds} Siege`).toBeGreaterThanOrEqual(minWins);
    expect(
      summary.share,
      `${classId} T${tier}: nur ${Math.round(summary.share * 100)} % Schaden`,
    ).toBeGreaterThan(minShare);
    expect(summary.duration, `${classId} T${tier}: ${summary.duration.toFixed(1)} s`).toBeLessThan(60);
    return { classId, summary };
  });
  printMatrix(tier, rows);
}

describe('T4-Balance-Matrix', () => {
  it('vier T4-DPS-Klassen bestehen den Bosskampf und setzen ihr ganzes Kit ein', () => {
    // Fünf Seeds pro Klasse. Drei Siege sind die Untergrenze: Ein Kit, das
    // gar nicht mehr zündet, liegt bei 0–2; die Feinanpassung bleibt offen.
    assertMatrix(DPS, 4, 5, 3, 0.1);
  });

  it('alle acht T4-Kits bestehen den Bosskampf und wirken jede Fähigkeit', () => {
    // Fünf Seeds, drei Siege als Untergrenze. Die Schwelle fängt ein totes Kit,
    // nicht jedes Tuning; Supports dürfen weniger Schaden beitragen.
    assertMatrix(ALL, 4, 5, 3, 0.03);
  });

  it('alle acht T3-Kits bleiben auf ihrer Stufe funktionsfähig', () => {
    // T3 hat keine Ultimativ-Payoffs, aber die drei Kit-Fähigkeiten müssen
    // weiterhin zünden; ein Seed darf durch die Aufstellung kippen.
    assertMatrix(ALL, 3, 3, 2, 0.03);
  });
});

describe('Marken-Burst am Stapeldeckel', () => {
  const markBurst = (opts: {
    marked?: number;
    bonusVs?: number;
    detonateBonus?: number;
    executeBonus?: number;
  }) =>
    damageAt(
      100,
      0,
      1,
      {
        attackerRow: 'front',
        defenderRow: 'back',
        marked: opts.marked,
        bonusVs: opts.bonusVs,
        detonateBonus: opts.detonateBonus,
        executeBonus: opts.executeBonus,
      },
      0,
    );

  it('rechnet 3 Marken, bonusVs, Detonate und Execute multiplikativ', () => {
    const base = markBurst({});
    expect(base).toBe(100);
    // 3 Stapel: 1 + 10 % Grundmarke + 3 × 10 % = 1,4×.
    expect(markBurst({ marked: 3 })).toBe(140);
    expect(markBurst({ marked: 3, bonusVs: 0.4 })).toBe(196);
    expect(markBurst({ marked: 3, bonusVs: 0.4, detonateBonus: 0.3 })).toBe(255);
    const full = markBurst({ marked: 3, bonusVs: 0.4, detonateBonus: 0.3, executeBonus: 0.7 });
    expect(full).toBe(433);
    expect(full / base).toBeCloseTo(4.33, 2);
    // Jede Stufe einzeln nachrechenbar; keine der vier Multiplikationen fehlt.
    expect(markBurst({ marked: 3 }) / base).toBeCloseTo(1.4, 2);
    expect(markBurst({ marked: 3, bonusVs: 0.4 }) / markBurst({ marked: 3 })).toBeCloseTo(1.4, 2);
    expect(
      markBurst({ marked: 3, bonusVs: 0.4, detonateBonus: 0.3 }) /
        markBurst({ marked: 3, bonusVs: 0.4 }),
    ).toBeCloseTo(1.3, 2);
    expect(
      markBurst({ marked: 3, bonusVs: 0.4, detonateBonus: 0.3, executeBonus: 0.7 }) /
        markBurst({ marked: 3, bonusVs: 0.4, detonateBonus: 0.3 }),
    ).toBeCloseTo(1.7, 2);
  });

  const withAbility = <T>(ability: AbilityDef, run: () => T): T => {
    // Die Fähigkeit wird nur für die Laufzeit dieses Tests in die echte
    // Tabelle gelegt; danach steht wieder der vorherige Eintrag darin.
    const previous = ABILITIES[ability.id];
    ABILITIES[ability.id] = ability;
    try {
      return run();
    } finally {
      if (previous) ABILITIES[ability.id] = previous;
      else delete ABILITIES[ability.id];
    }
  };

  const runPayoff = (abilityId: string, seed: number, markStacks: number) => {
    const unit = createUnit('assassin', 4, 20, createRng(seed));
    unit.hp = 99999;
    return simulateCombat({
      players: [{ unit, row: 'front', slot: 0, abilityIds: [abilityId] }],
      relicIds: [],
      team: [unit],
      enemies: ['ruins_boss'],
      advLevel: 1,
      elite: false,
      boss: true,
      seed,
      intro: 'Marken-Burst-Test',
      enemyStatuses: [
        markStacks > 0
          ? [{ id: 'mark', remaining: 30, stacks: markStacks, power: 0 }]
          : [],
      ],
    });
  };

  it('deckelt Marken auf 3 Stapel und verbraucht sie nach einem Detonate', () => {
    const capAbility: AbilityDef = {
      id: 'test_mark_cap',
      name: 'Markendeckel',
      desc: '',
      cooldown: 0.1,
      element: 'physical',
      effects: [{ kind: 'status', target: 'enemyMelee', status: 'mark', duration: 30, stacks: 5 }],
    };
    withAbility(capAbility, () => {
      const result = runPayoff(capAbility.id, 11, 0);
      const applied = result.events.find(
        (event) => event.type === 'status' && event.statusId === 'mark' && event.abilityId === capAbility.id,
      );
      expect(applied?.stacks).toBe(3);
    });

    const payoff: AbilityDef = {
      id: 'test_mark_burst',
      name: 'Burstprüfung',
      desc: '',
      cooldown: 0.1,
      element: 'physical',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 1,
          bonusVs: { status: 'mark', bonus: 0.4 },
          detonate: { status: 'mark', perStack: 0.1 },
        },
      ],
    };
    withAbility(payoff, () => {
      const firstHit = (markStacks: number) => {
        const result = runPayoff(payoff.id, 17, markStacks);
        const casts = result.events.filter(
          (event) => event.type === 'ability' && event.abilityId === payoff.id,
        );
        expect(casts.length).toBeGreaterThanOrEqual(2);
        const first = result.events
          .slice(result.events.indexOf(casts[0]))
          .find((event) => event.type === 'damage' && event.abilityId === payoff.id);
        const second = result.events
          .slice(result.events.indexOf(casts[1]))
          .find((event) => event.type === 'damage' && event.abilityId === payoff.id);
        return { first, second };
      };

      const marked = firstHit(3);
      const plain = firstHit(0);
      // 1,4× Marke (3 Stapel) × 1,4× bonusVs × 1,3× Detonate = 2,548×.
      expect((marked.first?.amount ?? 0) / (plain.first?.amount ?? 1)).toBeGreaterThan(2.4);
      expect((marked.first?.amount ?? 0) / (plain.first?.amount ?? 1)).toBeLessThan(2.7);
      // Nach dem Verbrauch trifft der zweite Cast wie ein unmarkierter Lauf.
      expect(marked.second?.amount).toBe(plain.second?.amount);
    });
  });

  it('h4_judgment liefert die Marke, die ein Mage-Payoff im nächsten Cast liest', () => {
    const payoff: AbilityDef = {
      id: 'test_team_mark_payoff',
      name: 'Teammarken-Payoff',
      desc: '',
      cooldown: 3.5,
      element: 'arcane',
      effects: [
        {
          kind: 'damage',
          target: 'enemyLowest',
          power: 1,
          bonusVs: { status: 'mark', bonus: 0.4 },
          detonate: { status: 'mark', perStack: 0.1 },
        },
      ],
    };
    withAbility(payoff, () => {
      const healer = createUnit('healer', 4, 20, createRng(23));
      const mage = createUnit('mage', 4, 20, createRng(23));
      healer.hp = 99999;
      mage.hp = 99999;
      const result = simulateCombat({
        players: [
          { unit: healer, row: 'back', slot: 0, abilityIds: ['h4_judgment'] },
          { unit: mage, row: 'back', slot: 1, abilityIds: [payoff.id] },
        ],
        relicIds: [],
        team: [healer, mage],
        enemies: ['volcano_boss'],
        advLevel: 1,
        elite: false,
        boss: true,
        seed: 23,
        intro: 'Teammarken-Test',
      });

      const mark = result.events.find(
        (event) => event.type === 'status' && event.statusId === 'mark' && event.abilityId === 'h4_judgment',
      );
      expect(mark, 'h4_judgment hat keine Marke gesetzt').toBeDefined();
      const hits = result.events.filter(
        (event) => event.type === 'damage' && event.abilityId === payoff.id,
      );
      const before = [...hits].reverse().find((event) => event.t < (mark?.t ?? 0));
      const after = hits.find((event) => event.t > (mark?.t ?? 0));
      expect(before, 'kein Payoff-Cast vor der Marke').toBeDefined();
      expect(after, 'kein Payoff-Cast nach der Marke').toBeDefined();
      if (!before || !after) return;
      // Mindestens eine Marke: 1,2× × 1,4× bonusVs × 1,1× Detonate = 1,848×.
      // Der Heiler-Grundangriff kann vor dem Payoff weitere Stapel legen, daher
      // ist die Obergrenze bewusst offen (3 Stapel wären 2,548× plus Varianz).
      const ratio = (after.amount ?? 0) / (before.amount ?? 1);
      expect(ratio).toBeGreaterThan(1.6);
      expect(ratio).toBeLessThan(3.2);
    });
  });
});
