import { describe, expect, it } from 'vitest';
import { STATUSES } from '../data/statuses';
import { ABILITIES } from '../data/abilities';
import { createRng } from '../rng';
import { ENEMIES } from '../data/enemies';
import { damageAt } from '../systems/damage';
import { enemyScale, simulateCombat, type CombatInput } from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { computeUnit } from '../systems/stats';
import type { ActiveStatus, ClassId, Combatant, CombatResult, Stats, StatusId, UnitInstance } from '../types';
import {
  cleanseStatuses,
  effectiveAtk,
  effectiveDef,
  effectiveSpeed,
  executeBonusAt,
  receivedHealingMultiplier,
} from '../systems/combat';

const BASE_STATS: Stats = {
  hp: 1000,
  atk: 200,
  def: 200,
  speed: 1,
  crit: 0,
  critDmg: 1.5,
  lifesteal: 0,
  healPower: 0,
};

/** Minimaler Kämpfer für die direkten Prüfungen der Statuseffekte. */
function combatant(statuses: ActiveStatus[] = [], stats: Partial<Stats> = {}): Combatant {
  const values = { ...BASE_STATS, ...stats };
  return {
    uid: 'test',
    side: 'player',
    name: 'Testkämpfer',
    sprite: null,
    tier: 1,
    isBoss: false,
    row: 'front',
    slot: 0,
    stats: values,
    maxHp: values.hp,
    hp: values.hp,
    shield: 0,
    statuses,
    abilityIds: [],
    abilityCds: {},
    attackTimer: 0,
    attacksMade: 0,
    buffs: [],
    damageDealt: 0,
    healingDone: 0,
    phase: 1,
  };
}

function status(id: StatusId, stacks = 1): ActiveStatus {
  return { id, remaining: 10, stacks, power: 0 };
}

const avg = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

function median(values: number[]): number {
  if (!values.length) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Kleiner, deterministischer Kampf für die Prüfung der Engine-Pfade. */
function fight(
  classes: ClassId[],
  tier: number,
  level: number,
  enemies: string[],
  advLevel: number,
  seed: number,
): CombatResult {
  const rng = createRng(seed * 7919 + 13);
  const team: UnitInstance[] = classes.map((classId) => createUnit(classId, tier, level, rng));
  const input: CombatInput = {
    players: team.map((unit, i) => ({ unit, row: i < 3 ? 'front' : 'back', slot: i })),
    relicIds: [],
    team,
    enemies,
    advLevel,
    elite: false,
    boss: false,
    seed,
    intro: 'Status-Mechanik-Test',
  };
  return simulateCombat(input);
}

describe('Statusmechaniken', () => {
  it('Eile erhöht das Angriffstempo um 30 %', () => {
    expect(effectiveSpeed(combatant())).toBeCloseTo(1);
    expect(effectiveSpeed(combatant([status('haste')]))).toBeCloseTo(1.3);
  });

  it('Stärkung erhöht den Angriff um 25 %', () => {
    expect(effectiveAtk(combatant())).toBe(200);
    expect(effectiveAtk(combatant([status('empower')]))).toBeCloseTo(250);
  });

  it('Rüstungsbruch senkt die Verteidigung um 30 %', () => {
    expect(effectiveDef(combatant())).toBe(200);
    expect(effectiveDef(combatant([status('sunder')]))).toBeCloseTo(140);
  });

  it('Verhexung halbiert die empfangene Heilung', () => {
    expect(receivedHealingMultiplier(combatant())).toBe(1);
    expect(receivedHealingMultiplier(combatant([status('hex')]))).toBe(0.5);
  });

  it('Reinigung entfernt nur negative Effekte und höchstens die angegebene Anzahl', () => {
    const target = combatant([
      status('burn'),
      status('fortify'),
      status('bleed'),
      status('haste'),
      status('hex'),
    ]);

    expect(cleanseStatuses(target, 2)).toEqual(['burn', 'bleed']);
    expect(target.statuses.map((s) => s.id)).toEqual(['fortify', 'haste', 'hex']);

    // Weitere Reinigung entfernt den verbliebenen Fluch, aber keinen Buff.
    expect(cleanseStatuses(target, 3)).toEqual(['hex']);
    expect(target.statuses.map((s) => s.id)).toEqual(['fortify', 'haste']);
    expect(cleanseStatuses(target, 1)).toEqual([]);
  });

  it('Hinrichtungsbonus greift nur unterhalb der Schwelle', () => {
    expect(executeBonusAt(0.29, 0.3, 0.35)).toBe(0.35);
    expect(executeBonusAt(0.3, 0.3, 0.35)).toBe(0);
    expect(executeBonusAt(0.31, 0.3, 0.35)).toBe(0);
  });

  it('Hinrichtungsbonus erhöht den verursachten Schaden', () => {
    const options = { attackerRow: 'front' as const, defenderRow: 'back' as const };
    expect(damageAt(100, 0, 1, options, 0)).toBe(100);
    expect(damageAt(100, 0, 1, { ...options, executeBonus: 0.35 }, 0)).toBe(135);
  });

  it('Markierungsstapel erhöhen den Schaden bis zur Obergrenze', () => {
    const options = { attackerRow: 'front' as const, defenderRow: 'back' as const };
    const damage = (stacks: number) => damageAt(100, 0, 1, { ...options, marked: stacks }, 0);

    expect(damage(0)).toBe(100);
    expect(damage(1)).toBe(120);
    expect(damage(2)).toBe(130);
    expect(damage(3)).toBe(140);

    const maxStacks = STATUSES.mark.maxStacks ?? 3;
    expect(maxStacks).toBe(3);
    expect(STATUSES.mark.perStack).toBe(0.1);
  });

  it('die Engine stapelt Markierungen und deckelt die zweite Anwendung bei drei', () => {
    const result = fight(['assassin', 'assassin'], 3, 12, ['volcano_boss'], 20, 7);
    const marks = result.events.filter(
      (e) => e.type === 'status' && e.statusId === 'mark' && e.abilityId === 'a3_mirror',
    );

    expect(marks.length).toBeGreaterThanOrEqual(2);
    const [first, second] = marks;
    expect(first.targetUid).toBe(second.targetUid);
    expect(first.stacks).toBe(STATUSES.mark.maxStacks);
    expect(second.stacks).toBe(STATUSES.mark.maxStacks);

    // Der erhöhte Schaden muss auch aus der Engine am markierten Ziel ankommen.
    const hits = result.events.filter(
      (e) =>
        e.type === 'damage' &&
        e.targetUid === first.targetUid &&
        e.abilityId === 'basic_assassin_3' &&
        !e.crit,
    );
    const before = hits.filter((e) => e.t < first.t).map((e) => e.amount ?? 0);
    const after = hits.filter((e) => e.t > first.t).map((e) => e.amount ?? 0);
    expect(before.length).toBeGreaterThanOrEqual(5);
    expect(after.length).toBeGreaterThanOrEqual(2);
    expect(avg(after)).toBeGreaterThan(avg(before));
  });

  it('die Engine reinigt einen aktiven Fluch im Kampf', () => {
    const result = fight(['paladin'], 3, 8, ['ruins_boss'], 10, 2);
    const debuff = result.events.find(
      (e) =>
        e.type === 'status' &&
        e.statusId === 'vulnerable' &&
        e.targetUid?.startsWith('p-'),
    );
    expect(debuff).toBeDefined();

    const cleanse = result.events.find(
      (e) =>
        e.type === 'status' &&
        e.text === 'Reinigung' &&
        e.targetUid === debuff!.targetUid &&
        e.t > debuff!.t,
    );
    expect(cleanse).toBeDefined();
    expect(cleanse!.t - debuff!.t).toBeLessThan(5_000);
    expect(cleanse!.removedStatuses).toContain('vulnerable');
  });

  it('die Engine halbiert eine verhexte Heilung im Kampf', () => {
    const result = fight(['summoner'], 3, 8, ['treant', 'treant', 'treant'], 15, 1);
    const hexes = result.events.filter((e) => e.type === 'status' && e.statusId === 'hex');
    const heals = result.events.filter(
      (e) => e.type === 'heal' && e.sourceName === 'Grollender Treant' && e.targetUid,
    );
    const hexedAt = (uid: string, t: number) =>
      hexes.some(
        (hex) =>
          hex.targetUid === uid &&
          hex.t <= t &&
          t <= hex.t + (hex.duration ?? 5) * 1000,
      );

    const clean = heals.find((e) => !hexedAt(e.targetUid!, e.t));
    const hexed = heals.find((e) => hexedAt(e.targetUid!, e.t));
    expect(clean).toBeDefined();
    expect(hexed).toBeDefined();
    expect(hexed!.amount).toBe(Math.round((clean!.amount ?? 0) / 2));
  });

  it('Eile verkürzt im Kampf die Abstände zwischen Grundangriffen', () => {
    const result = fight(['warrior', 'warrior', 'warrior', 'warrior'], 4, 15, ['volcano_boss'], 30, 1);
    const source = result.combatants.find((c) => c.classId === 'warrior')?.uid;
    const haste = result.events.find(
      (e) => e.type === 'status' && e.statusId === 'haste' && e.targetUid === source,
    );
    expect(haste).toBeDefined();

    const attacks = result.events.filter((e) => e.type === 'attack' && e.sourceUid === source);
    const intervals = (times: number[]) => times.slice(1).map((t, i) => t - times[i]);
    const before = intervals(attacks.filter((e) => e.t < haste!.t).map((e) => e.t));
    const after = intervals(attacks.filter((e) => e.t > haste!.t).map((e) => e.t));

    expect(before.length).toBeGreaterThan(0);
    expect(after.length).toBeGreaterThan(2);
    expect(median(after)).toBeLessThan(median(before));
  });

  it('Rüstungsbruch erhöht im Kampf den Schaden folgender Treffer', () => {
    const result = fight(['ranger'], 2, 10, ['cursed_knight'], 5, 1);
    const sunder = result.events.find((e) => e.type === 'status' && e.statusId === 'sunder');
    expect(sunder).toBeDefined();
    const source = result.combatants.find((c) => c.classId === 'ranger')?.uid;
    const hits = result.events.filter(
      (e) =>
        e.type === 'damage' &&
        e.sourceUid === source &&
        e.targetUid === sunder!.targetUid &&
        e.abilityId === 'basic_ranger_2' &&
        !e.crit,
    );
    const before = hits.filter((e) => e.t < sunder!.t).map((e) => e.amount ?? 0);
    const after = hits.filter((e) => e.t > sunder!.t).map((e) => e.amount ?? 0);

    expect(before.length).toBeGreaterThan(2);
    expect(after.length).toBeGreaterThan(0);
    expect(avg(after)).toBeGreaterThan(avg(before));
  });

  it('Hinrichtung tötet im Kampf ein Ziel unter der Lebensschwelle', () => {
    const result = fight(['berserker'], 2, 8, ['cursed_knight', 'dark_mage'], 5, 1);
    const lethal = result.events.find(
      (e) =>
        e.type === 'damage' &&
        e.abilityId === 'b2_execute' &&
        e.hpAfter === 0 &&
        (e.amount ?? 0) > 0,
    );
    expect(lethal).toBeDefined();

    const maxHp = result.combatants.find((c) => c.uid === lethal!.targetUid)?.maxHp ?? 0;
    const before = (lethal!.hpAfter ?? 0) + (lethal!.amount ?? 0);
    expect(maxHp).toBeGreaterThan(0);
    expect(before / maxHp).toBeLessThan(0.3);
  });

  it('Hinrichtungsbonus einer echten Fähigkeit ist am Schaden nachweisbar', () => {
    // Schattenfürst hat kein executeMastery-Passiv. Der Marken-Buff des
    // Ultimates wird aus den Ereignissen übernommen, damit nur der
    // Fähigkeitsbonus den Unterschied macht.
    const result = fight(['assassin', 'assassin', 'assassin'], 4, 10, ['volcano_boss'], 10, 1);
    const hit = result.events.find(
      (e) => e.type === 'damage' && e.abilityId === 'a4_execution' && !e.crit,
    );
    expect(hit).toBeDefined();

    const source = result.combatants.find((c) => c.classId === 'assassin');
    const target = result.combatants.find((c) => c.uid === hit!.targetUid);
    expect(source).toBeDefined();
    expect(target).toBeDefined();

    const maxHp = target!.maxHp;
    const before = (hit!.hpAfter ?? 0) + (hit!.amount ?? 0);
    // a4_execution führt unter 35 % Lebenspunkten aus; nur dann greift der Bonus.
    expect(before / maxHp).toBeLessThanOrEqual(0.35);

    const activeMark = result.events
      .filter(
        (e) =>
          e.type === 'status' &&
          e.statusId === 'mark' &&
          e.targetUid === hit!.targetUid &&
          e.t < hit!.t &&
          e.t + (e.duration ?? 0) * 1000 >= hit!.t,
      )
      .at(-1)?.stacks ?? 0;
    const dummy = createUnit('assassin', 4, 10, createRng(1));
    const atk = computeUnit(dummy, { relicIds: [], team: [dummy] }).stats.atk;
    const def = Math.round(ENEMIES.volcano_boss.def * enemyScale(10, false).def);
    const ability = ABILITIES['a4_execution'];
    const strike = ability.effects.find((effect) => effect.kind === 'damage');
    expect(strike?.bonusVs).toEqual({ status: 'mark', bonus: 0.45 });
    const base = {
      attackerRow: source!.row,
      defenderRow: target!.row,
      marked: activeMark,
      bonusVs: activeMark > 0 ? 0.45 : 0,
    };

    const withoutExecute = damageAt(atk, def, 3.4, { ...base, executeBonus: 0 }, 0.05);
    const executeMin = damageAt(atk, def, 3.4, { ...base, executeBonus: 0.7 }, -0.05);
    const executeMax = damageAt(atk, def, 3.4, { ...base, executeBonus: 0.7 }, 0.05);
    expect(hit!.amount).toBeGreaterThan(withoutExecute);
    expect(hit!.amount).toBeGreaterThanOrEqual(executeMin);
    expect(hit!.amount).toBeLessThanOrEqual(executeMax);
  });
});
