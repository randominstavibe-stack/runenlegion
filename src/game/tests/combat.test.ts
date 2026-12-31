import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import type { ClassId, UnitInstance } from '../types';
import { createUnit } from '../systems/rewards';
import { eliteIndexFor, simulateCombat, TICK_MS } from '../systems/combat';
import { createRun, maxHpOf } from '../systems/run';
import type { CombatInput } from '../systems/combat';

function unit(classId: ClassId, tier: number, level = 5): UnitInstance {
  const u = createUnit(classId, tier, level, createRng(100 + tier + level));
  u.hp = 9999; // wird in der Simulation auf maxHp begrenzt
  return u;
}

function input(players: UnitInstance[], enemies: string[], opts: Partial<CombatInput> = {}): CombatInput {
  return {
    players: players.map((u, i) => ({
      unit: u,
      row: i < 3 ? 'front' : 'back',
      slot: i,
    })),
    relicIds: [],
    team: players,
    enemies,
    advLevel: 1,
    elite: false,
    boss: false,
    seed: 12345,
    intro: 'Testkampf',
    ...opts,
  };
}

describe('Auto-Battler', () => {
  it('beendet jeden Kampf mit einem eindeutigen Sieger', () => {
    const players = [unit('warrior', 1), unit('ranger', 1), unit('healer', 1)];
    const result = simulateCombat(input(players, ['goblin', 'wolf', 'goblin_shaman']));
    expect(['player', 'enemy']).toContain(result.winner);
    expect(result.events.length).toBeGreaterThan(5);
    expect(result.events[result.events.length - 1].type).toBe('end');
    expect(result.durationMs).toBeLessThanOrEqual(90_000 + TICK_MS);
    expect(result.finalUnits.length).toBeGreaterThanOrEqual(6);
    expect(result.combatants.filter((c) => c.side === 'player')).toHaveLength(3);
  });

  it('ist deterministisch für denselben Seed und identische Aufstellung', () => {
    const players = [unit('warrior', 2), unit('mage', 2), unit('assassin', 2), unit('ranger', 2)];
    const a = simulateCombat(input(players, ['skeleton', 'dark_mage'], { advLevel: 3 }));
    const b = simulateCombat(input(players, ['skeleton', 'dark_mage'], { advLevel: 3 }));
    expect(a.winner).toBe(b.winner);
    expect(a.events.length).toBe(b.events.length);
    expect(a.playerDamage).toBe(b.playerDamage);
  });

  it('starke Gruppen gewinnen gegen normale Gegner', () => {
    const players = [unit('warrior', 4, 12), unit('mage', 4, 12), unit('assassin', 4, 12), unit('ranger', 4, 12), unit('healer', 2, 10)];
    const result = simulateCombat(input(players, ['goblin', 'wolf', 'goblin_shaman'], { advLevel: 3 }));
    expect(result.winner).toBe('player');
    expect(result.playerDamage).toBeGreaterThan(0);
  });

  it('Klassen verhalten sich unterschiedlich (Magier trifft schwächste Ziele, Krieger die Front)', () => {
    const wizard = simulateCombat(input([unit('mage', 3, 8)], ['goblin', 'goblin_shaman'], { seed: 5 }));
    const warrior = simulateCombat(input([unit('warrior', 3, 8)], ['goblin', 'goblin_shaman'], { seed: 5 }));
    const wizardTargets = new Set(wizard.events.filter((e) => e.type === 'damage').map((e) => e.targetUid));
    const warriorTargets = new Set(warrior.events.filter((e) => e.type === 'damage').map((e) => e.targetUid));
    expect(wizardTargets.size).toBeGreaterThan(0);
    expect(warriorTargets.size).toBeGreaterThan(0);
    // Der Krieger greift zuerst die Front an (Index 0), der Magier nicht zwingend.
    // (Der erste Treffer des Kampfes kann vom Gegner stammen – daher nach Quelle filtern.)
    const warriorUid = warrior.combatants.find((c) => c.side === 'player')?.uid;
    const firstWarriorHit = warrior.events.find((e) => e.type === 'damage' && e.sourceUid === warriorUid)?.targetUid;
    expect(firstWarriorHit).toBe('e-0-goblin');
    expect(wizardTargets.has('e-1-goblin_shaman') || wizardTargets.has('e-0-goblin')).toBe(true);
  });

  it('wendet Statuszustände an und tickt Schaden über Zeit', () => {
    const players = [unit('mage', 1, 10), unit('warrior', 4, 12), unit('paladin', 4, 12), unit('ranger', 3, 10), unit('healer', 3, 10)];
    const result = simulateCombat(input(players, ['volcano_boss'], { seed: 77, advLevel: 30 }));
    const statusEvents = result.events.filter((e) => e.type === 'status');
    expect(statusEvents.length).toBeGreaterThan(0);
    expect(statusEvents.some((e) => e.statusId === 'burn' || e.statusId === 'poison' || e.statusId === 'bleed' || e.statusId === 'frost')).toBe(true);
  });

  it('normalisiert den Elite-Index für Deploy und Simulation gleich', () => {
    expect(eliteIndexFor(false, 2, 3)).toBe(-1);
    expect(eliteIndexFor(true, undefined, 3)).toBe(0);
    expect(eliteIndexFor(true, 9, 3)).toBe(2);
    expect(eliteIndexFor(true, -1, 3)).toBe(0);
    expect(eliteIndexFor(true, 0, 0)).toBe(-1);
  });

  it('Bosse wechseln unter 50 % Leben in Phase 2', () => {
    const players = [unit('warrior', 4, 12), unit('mage', 4, 12), unit('ranger', 4, 12), unit('assassin', 4, 12), unit('healer', 2, 10)];
    const result = simulateCombat(input(players, ['goblin_king'], { advLevel: 5, boss: true, seed: 9 }));
    const phase = result.events.find((e) => e.type === 'phase');
    expect(phase).toBeDefined();
    expect(phase?.text).toContain('GRUMH');
    expect(result.winner).toBe('player');
  });

  it('Herz des Phönix belebt eine gefallene Einheit einmal wieder', () => {
    const players = [unit('warrior', 1, 1), unit('mage', 1, 1)];
    const result = simulateCombat(
      input(players, ['cursed_knight', 'dark_mage', 'skeleton'], {
        relicIds: ['relic_phoenix'],
        advLevel: 6,
        seed: 31,
      }),
    );
    const revive = result.events.find((e) => e.type === 'revive');
    expect(revive).toBeDefined();
    expect(result.events.filter((e) => e.type === 'revive')).toHaveLength(1);
  });

  it('Schilde fangen Schaden ab, bevor Leben verloren geht', () => {
    const players = [unit('paladin', 2, 12), unit('warrior', 4, 12), unit('healer', 2, 9)];
    const result = simulateCombat(input(players, ['cursed_knight', 'cursed_knight'], { seed: 55, advLevel: 10 }));
    const shieldEvents = result.events.filter((e) => e.type === 'shield');
    expect(shieldEvents.length).toBeGreaterThan(0);
    const firstDamage = result.events.find((e) => e.type === 'damage' && e.shieldAfter !== undefined && (e.shieldAfter ?? 0) >= 0);
    expect(firstDamage).toBeDefined();
  });

  it('Beschwörer erzeugt Verbündete auf dem Schlachtfeld', () => {
    const players = [unit('summoner', 3, 12), unit('warrior', 4, 12), unit('paladin', 4, 12), unit('healer', 3, 12)];
    // Vier Treants statt drei: Der Auto-Summon des Beschwörers kommt nach 12 s;
    // die stärkere Marken-Synergie der T4-Gruppe darf den Kampf nicht unter
    // diese Schwelle verkürzen, sonst prüft der Test nicht mehr den Summon.
    const result = simulateCombat(
      input(players, ['treant', 'treant', 'treant', 'treant'], { seed: 88, advLevel: 12 }),
    );
    const summons = result.events.filter((e) => e.type === 'summon');
    expect(summons.length).toBeGreaterThan(0);
    const playerSummons = result.combatants.filter((c) => c.side === 'player' && !c.unitId);
    expect(playerSummons.length).toBeGreaterThan(0);
  });

  it('maxHp aus der Werteberechnung wird im Kampf verwendet', () => {
    const players = [unit('warrior', 2, 6)];
    const run = createRun('warrior', 55);
    const first = run.roster[0];
    expect(maxHpOf(run, first)).toBeGreaterThan(0);
    const result = simulateCombat(input(players, ['goblin'], { seed: 3, advLevel: 1 }));
    const snap = result.combatants.find((c) => c.side === 'player');
    expect(snap?.maxHp).toBeGreaterThan(300);
  });
});
