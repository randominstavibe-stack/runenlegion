import { describe, expect, it } from 'vitest';
import type { ClassId, UnitInstance } from '../types';
import { createRng } from '../rng';
import { createUnit } from '../systems/rewards';
import {
  afterCombat,
  availableNodes,
  canClaimReward,
  claimReward,
  chooseEvent,
  continueFromReward,
  createRun,
  enterNode,
  finishNode,
  leaveShop,
  openChest,
  startFight,
  teamUnits,
  useRest,
} from '../systems/run';
import { encounterForNode } from '../systems/encounters';
import { enemyScale, simulateCombat, type CombatInput } from '../systems/combat';
import { ITEMS } from '../data/items';
import { doAbsorb, equip, maxHpOf } from '../systems/run';

const HEROES: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger'];

/** Feste Gruppe auf vollem Leben – ohne Relikte und Ausrüstung. */
function party(classes: ClassId[], tier: number, level: number, seed: number): UnitInstance[] {
  const rng = createRng(seed);
  return classes.map((classId) => {
    const u = createUnit(classId, tier, level, rng);
    // Volles Leben: simulateCombat kappt den Startwert an den berechneten Maximalwerten.
    u.hp = 99999;
    return u;
  });
}

function bossFight(heroes: UnitInstance[], bossId: string, advLevel: number, seed: number) {
  const input: CombatInput = {
    players: heroes.map((unit, i) => ({ unit, row: i < 3 ? 'front' : 'back', slot: i })),
    relicIds: [],
    team: heroes,
    enemies: [bossId],
    advLevel,
    elite: false,
    boss: true,
    seed,
    intro: 'Boss-Test',
  };
  return simulateCombat(input);
}

describe('Gegner-Skalierung', () => {
  it('wächst überproportional mit der Abenteuerstufe', () => {
    const early = enemyScale(1, false);
    const mid = enemyScale(15, false);
    const late = enemyScale(29, false);
    expect(early.hp).toBeLessThan(mid.hp);
    expect(mid.hp).toBeLessThan(late.hp);
    // Der quadratische Anteil lässt die Zuwächse nach oben hin wachsen.
    expect(late.hp - mid.hp).toBeGreaterThan(mid.hp - early.hp);
    expect(late.def).toBeGreaterThan(mid.def);
  });

  it('Eliten sind deutlich stärker als normale Gegner', () => {
    const normal = enemyScale(10, false);
    const elite = enemyScale(10, true);
    expect(elite.hp).toBeCloseTo(normal.hp * 1.75, 5);
    expect(elite.atk).toBeCloseTo(normal.atk * 1.3, 5);
    expect(elite.def).toBe(normal.def);
  });

  it('Bosse bleiben für eine volle Gruppe eine echte Prüfung', () => {
    const cases: { heroes: ClassId[]; boss: string; advLevel: number }[] = [
      // Stufen wie im Spiel: Gebiet × 10 + Tiefe (Boss = Tiefe 10).
      { heroes: ['warrior', 'paladin', 'ranger', 'mage'], boss: 'goblin_king', advLevel: 10 },
      { heroes: ['warrior', 'paladin', 'ranger', 'mage'], boss: 'ruins_boss', advLevel: 20 },
      { heroes: ['warrior', 'paladin', 'ranger', 'mage', 'healer'], boss: 'volcano_boss', advLevel: 30 },
    ];
    const wins: number[] = [];
    const drains: number[] = [];
    for (const [index, c] of cases.entries()) {
      const level = 6 + index * 5;
      const tier = index + 1;
      let won = 0;
      let last: ReturnType<typeof bossFight> | null = null;
      for (let seed = 0; seed < 10; seed++) {
        const heroes = party(c.heroes, tier, level, 100 + seed * 37);
        const r = bossFight(heroes, c.boss, c.advLevel, 500 + seed * 13);
        last = r;
        if (r.winner === 'player') won += 1;
      }
      const bossHp = last!.combatants.find((x) => x.isBoss)?.maxHp;
      const partyHp = last!.combatants
        .filter((x) => x.side === 'player' && !x.enemyId)
        .reduce((s, x) => s + x.maxHp, 0);
      // eslint-disable-next-line no-console
      console.log(
        `Boss ${c.boss}: HP ${bossHp}, Dauer ${(last!.durationMs / 1000).toFixed(1)}s, ` +
          `eingesteckt ${Math.round((last!.enemyDamage / partyHp) * 100)}% der Gruppen-HP`,
      );
      drains.push(last!.enemyDamage / partyHp);
      wins.push(won / 10);
    }
    // eslint-disable-next-line no-console
    console.log('Boss-Siegesquoten (4/4/5 Einheiten):', wins);
    // Alle Bosse sind bezwingbar; der erste kann für eine knappe Gruppe kippen.
    for (const rate of wins) expect(rate).toBeGreaterThanOrEqual(0.3);
    // … aber jeder muss die Gruppe mindestens einmal durchheilen lassen:
    // Der Boss nimmt mehr Leben, als die Gruppe insgesamt besitzt.
    for (const drain of drains) expect(drain).toBeGreaterThanOrEqual(0.9);
  });
});

/**
 * Ein vollständiger Run ohne UI: kämpfen, Belohnungen nehmen (Einheiten
 * zuerst), rasten, Truhen öffnen, Händler verlassen. Das bildet Attrition und
 * Wachstum über ein ganzes Gebiet ab – nicht nur einen einzelnen Kampf.
 */
/** Rüstet geschenkte Gegenstände automatisch an freie Plätze an. */
function autoEquip(run: ReturnType<typeof createRun>): void {
  for (const itemId of [...run.inventory]) {
    const def = ITEMS[itemId];
    if (!def) continue;
    const candidates = teamUnits(run).filter(
      (u) => !def.classReq || def.classReq.includes(u.classId),
    );
    const target = candidates.find((u) => !u.equipment[def.slot]);
    if (target) equip(run, target.id, itemId);
  }
}

/** Reserve wird in gleichklassige Teammitglieder absorbiert (wie im Spiel). */
function autoAbsorb(run: ReturnType<typeof createRun>): void {
  for (let guard = 0; guard < 12; guard++) {
    const team = teamUnits(run);
    const inTeam = new Set(team.map((u) => u.id));
    const donor = run.roster.find((u) => !inTeam.has(u.id));
    if (!donor || team.length === 0) return;
    const target = team.find((u) => u.classId === donor.classId) ?? team[0];
    if (!target || target.id === donor.id) return;
    if (!doAbsorb(run, target.id, donor.id).ok) return;
  }
}

function teamHealth(run: ReturnType<typeof createRun>): number {
  const team = teamUnits(run);
  const max = team.reduce((s, u) => s + maxHpOf(run, u), 0);
  return max > 0 ? team.reduce((s, u) => s + u.hp, 0) / max : 1;
}

function autoRun(
  hero: ClassId,
  seed: number,
): { victory: boolean; region: number; depth: number } {
  const run = createRun(hero, seed);
  for (let guard = 0; guard < 500 && run.screen !== 'runEnd'; guard++) {
    switch (run.screen) {
      case 'map': {
        const nodes = availableNodes(run);
        if (nodes.length === 0) return { victory: false, region: run.regionId, depth: run.depth };
        const rest = teamHealth(run) < 0.6 ? nodes.find((n) => n.type === 'rest') : undefined;
        const node =
          rest ??
          nodes.find((n) => n.type === 'battle') ??
          nodes.find((n) => n.type === 'boss') ??
          nodes.find((n) => n.type === 'elite') ??
          nodes.find((n) => n.type === 'rest') ??
          nodes[0];
        enterNode(run, node.id);
        break;
      }
      case 'combat': {
        if (!startFight(run)) return { victory: false, region: run.regionId, depth: run.depth };
        afterCombat(run);
        break;
      }
      case 'reward': {
        for (const kind of ['unit', 'relic', 'item', 'gold', 'core', 'imprint']) {
          const offer = run.rewardOffers.find((o) => o.kind === kind && canClaimReward(run, o).ok);
          if (offer) {
            claimReward(run, offer.id);
            break;
          }
        }
        autoEquip(run);
        autoAbsorb(run);
        continueFromReward(run);
        break;
      }
      case 'treasure': {
        openChest(run);
        for (const kind of ['unit', 'relic', 'item', 'gold']) {
          const offer = run.rewardOffers.find((o) => o.kind === kind && canClaimReward(run, o).ok);
          if (offer) {
            claimReward(run, offer.id);
            break;
          }
        }
        autoEquip(run);
        autoAbsorb(run);
        continueFromReward(run);
        break;
      }
      case 'rest': {
        useRest(run, 'heal');
        finishNode(run);
        break;
      }
      case 'event': {
        chooseEvent(run, 0);
        if (run.screen === 'event') finishNode(run);
        break;
      }
      case 'shop': {
        leaveShop(run);
        break;
      }
      case 'altar':
      case 'forge': {
        finishNode(run);
        break;
      }
      default:
        return { victory: false, region: run.regionId, depth: run.depth };
    }
  }
  return { victory: run.finished === 'victory', region: run.regionId, depth: run.depth };
}

describe('Run-Balance', () => {
  it('hält die Siegquote über ganze Runs in einem spielbaren Band', () => {
    const heroes: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger'];
    const seeds = 16;
    let wins = 0;
    const defeatsByRegion = [0, 0, 0];
    for (let i = 0; i < seeds; i++) {
      const outcome = autoRun(heroes[i % heroes.length], 7000 + i * 131);
      if (outcome.victory) wins += 1;
      else defeatsByRegion[Math.min(2, outcome.region - 1)] += 1;
    }
    // eslint-disable-next-line no-console
    console.log(`Run-Benchmark: ${wins}/${seeds} Siege, Niederlagen je Gebiet: ${defeatsByRegion}`);
    // Der Run ist weder ein Selbstläufer noch unschaffbar.
    expect(wins).toBeGreaterThanOrEqual(2);
    expect(wins).toBeLessThan(seeds - 1);
    // Niederlagen verteilen sich über die Gebiete, nicht nur auf den Start.
    expect(defeatsByRegion[0]).toBeLessThan(seeds / 2);
  });
});

describe('Startbalance', () => {
  it('startet mit genau einer Figur', () => {
    for (const hero of HEROES) {
      const run = createRun(hero, 17);
      expect(run.roster).toHaveLength(1);
      const inTeam = teamUnits(run);
      expect(inTeam).toHaveLength(1);
      expect(inTeam[0].classId).toBe(hero);
    }
  });

  it('stellt einer einzelnen Figur im ersten Kampf genau einen Gegner gegenüber', () => {
    for (const hero of HEROES) {
      const run = createRun(hero, 23);
      const node = availableNodes(run).find((n) => n.type === 'battle');
      expect(node).toBeDefined();
      expect(enterNode(run, node!.id).ok).toBe(true);
      expect(run.activeCombat?.enemyIds).toHaveLength(1);
    }
  });

  it('skaliert die Gegnerzahl mit der Gruppengröße', () => {
    const run = createRun('warrior', 23);
    const node = availableNodes(run).find((n) => n.type === 'battle');
    expect(node).toBeDefined();
    const alone = encounterForNode(node!, 1, run.seed, 1);
    const duo = encounterForNode(node!, 1, run.seed, 2);
    const full = encounterForNode(node!, 1, run.seed, 5);
    expect(alone.enemyIds).toHaveLength(1);
    expect(duo.enemyIds).toHaveLength(2);
    expect(full.enemyIds.length).toBeGreaterThanOrEqual(4);
    expect(full.enemyIds.length).toBeLessThanOrEqual(5);
  });

  it('keine Startklasse verliert die erste Begegnung systematisch', () => {
    const rates: Record<string, number> = {};

    for (const hero of HEROES) {
      let wins = 0;
      const seeds = 30;
      for (let i = 0; i < seeds; i++) {
        const run = createRun(hero, 1000 + i * 97);
        const node = availableNodes(run).find((n) => n.type === 'battle');
        expect(node).toBeDefined();
        expect(enterNode(run, node!.id).ok).toBe(true);
        const result = startFight(run);
        if (result?.winner === 'player') wins += 1;
      }
      rates[hero] = wins / seeds;
    }

    // eslint-disable-next-line no-console
    console.log('Startkampf-Siegesquoten:', rates);
    for (const hero of HEROES) {
      expect(rates[hero]).toBeGreaterThanOrEqual(0.6);
    }
  });
});
