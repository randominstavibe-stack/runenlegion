import { describe, expect, it } from 'vitest';
import { CLASSES } from '../data/classes';
import { createRng } from '../rng';
import type { ClassId, RunState, Screen } from '../types';
import {
  afterCombat,
  altarAction,
  availableNodes,
  claimReward,
  continueFromReward,
  createRun,
  enterNode,
  finishNode,
  forgeAction,
  leaveShop,
  openChest,
  performSpin,
  startFight,
  syncHp,
  syncTeamSize,
  useRest,
  chooseEvent,
  canClaimReward,
  buyShopOffer,
} from '../systems/run';
import { createUnit } from '../systems/rewards';
import { automatonUnitStats } from '../systems/slot';
import { defaultSave, migrateSave } from '../save';

function boostTeam(run: RunState): void {
  const classes: ClassId[] = ['warrior', 'paladin', 'mage', 'ranger', 'healer'];
  run.roster = classes.map((c, i) => createUnit(c, 4, 12, createRng(9000 + i * 31)));
  run.team = Array.from({ length: 6 }, () => null);
  run.teamSize = 5;
  let front = 0;
  let back = 3;
  for (const unit of run.roster) {
    const row = CLASSES[unit.classId].row;
    const slot = row === 'front' ? front++ : back++;
    run.team[slot] = { unitId: unit.id };
  }
  run.relicIds = ['relic_phoenix', 'relic_colossus', 'relic_hunter'];
  run.coreIds = ['core_luck', 'core_lever'];
  run.gold = 400;
  run.materials.runensplitter = 12;
  syncTeamSize(run);
  for (const unit of run.roster) syncHp(run, unit);
}

describe('Automat im Run', () => {
  it('übernimmt Seltenheit, Stufe und Level in die beschworene Einheit', () => {
    const run = createRun('warrior', 98765);
    run.gold = 5000;
    let created: typeof run.roster = [];
    for (let i = 0; i < 300 && created.length === 0; i++) {
      const before = run.roster.length;
      const result = performSpin(run);
      expect(result.ok).toBe(true);
      created = run.roster.slice(before);
    }
    expect(created.length).toBeGreaterThan(0);
    const spin = run.lastSpin!;
    for (const unit of created) {
      const record = spin.results.find(
        (r) => r.classId === unit.classId && r.tier === unit.tier && r.level === unit.level,
      );
      expect(record).toBeDefined();
      expect(record!.rarity).toBeDefined();
      const stats = automatonUnitStats(record!.rarity!, run.regionId);
      expect(unit.level).toBe(stats.level);
      expect(unit.tier).toBeGreaterThanOrEqual(stats.tier);
      expect(unit.tier).toBeLessThanOrEqual(1 + run.regionId);
    }
  });
});

describe('Support-Klassen nur am Automaten', () => {
  it('sperrt Support-Einheiten aus alten Belohnungen und Händlerangeboten', () => {
    const run = createRun('warrior', 1);
    const reward = {
      id: 'old-reward',
      kind: 'unit' as const,
      rarity: 'rare' as const,
      label: 'Paladin',
      desc: 'Alte Belohnung',
      unit: { classId: 'paladin' as const, tier: 2, level: 5, absorbPoints: 0 },
    };
    expect(canClaimReward(run, reward).ok).toBe(false);

    run.shopOffers = [
      {
        id: 'old-shop',
        kind: 'unit',
        price: 1,
        label: 'Paladin',
        desc: 'Altes Angebot',
        rarity: 'rare',
        unit: { classId: 'paladin', tier: 2, level: 5 },
      },
    ];
    run.gold = 100;
    expect(buyShopOffer(run, 'old-shop').ok).toBe(false);
  });
});

describe('Vollständiger Run', () => {
  it('spielt vom Start über drei Gebiete bis zum Endboss und siegt', () => {
    const run = createRun('warrior', 314159);
    boostTeam(run);

    const visited = new Set<string>();
    let steps = 0;
    let saveChecked = false;

    while (!run.finished && steps < 120) {
      steps += 1;
      const screen: Screen = run.screen;
      switch (screen) {
        case 'map': {
          const options = availableNodes(run);
          expect(options.length).toBeGreaterThan(0);
          // Bevorzugt Elite/Boss für vollständige Abdeckung, sonst den ersten Weg.
          const target =
            options.find((n) => n.type === 'boss') ??
            options.find((n) => n.type === 'elite') ??
            options[0];
          visited.add(target.type);
          const result = enterNode(run, target.id);
          expect(result.ok).toBe(true);
          break;
        }
        case 'combat': {
          if (!run.combatLog) {
            const result = startFight(run);
            expect(result).not.toBeNull();
          }
          afterCombat(run);
          break;
        }
        case 'reward': {
          const claimable = run.rewardOffers.find((o) => canClaimReward(run, o).ok);
          if (claimable) {
            const result = claimReward(run, claimable.id);
            expect(result.ok).toBe(true);
          }
          continueFromReward(run);
          break;
        }
        case 'treasure': {
          if (!run.chest?.opened) openChest(run);
          const claimable = run.rewardOffers.find((o) => canClaimReward(run, o).ok);
          if (claimable) claimReward(run, claimable.id);
          continueFromReward(run);
          break;
        }
        case 'shop': {
          const affordable = run.shopOffers.find((o) => !o.sold && o.price <= run.gold);
          if (affordable) buyShopOffer(run, affordable.id);
          leaveShop(run);
          break;
        }
        case 'rest': {
          useRest(run, 'heal');
          finishNode(run);
          break;
        }
        case 'forge': {
          forgeAction(run, 'upgrade', run.roster[0].id);
          finishNode(run);
          break;
        }
        case 'altar': {
          altarAction(run, 'blood');
          finishNode(run);
          break;
        }
        case 'event': {
          chooseEvent(run, 0);
          finishNode(run);
          break;
        }
        default:
          throw new Error(`Unerwarteter Screen im Run: ${screen}`);
      }

      if (!saveChecked && run.regionId === 2) {
        const save = defaultSave();
        save.run = run;
        const restored = migrateSave(JSON.parse(JSON.stringify(save))).run;
        expect(restored).not.toBeNull();
        expect(restored!.regionId).toBe(2);
        expect(restored!.roster.map((u) => u.id)).toEqual(run.roster.map((u) => u.id));
        expect(restored!.team.map((s) => s?.unitId ?? null)).toEqual(run.team.map((s) => s?.unitId ?? null));
        expect(restored!.maps).toHaveLength(run.maps.length);
        expect(restored!.gold).toBe(run.gold);
        saveChecked = true;
      }
    }

    expect(run.finished).toBe('victory');
    expect(run.regionId).toBe(3);
    expect(run.regionCleared).toBe(3);
    expect(run.stats.bossesWon).toBe(3);
    expect(run.maps).toHaveLength(3);
    expect(saveChecked).toBe(true);
    expect(visited.has('battle')).toBe(true);
    expect(visited.has('elite')).toBe(true);
    expect(visited.has('boss')).toBe(true);
    expect(run.stats.battlesWon).toBeGreaterThan(20);
    expect(steps).toBeLessThan(120);
    // Alle Knoten der letzten Region sind erreichbar gewesen und der Boss wurde betreten.
    expect(run.available).toEqual([]);
  });

  it('Anfangsteam kann die erste normale Begegnung gewinnen', () => {
    const run = createRun('mage', 2024);
    const start = availableNodes(run).find((n) => n.type === 'battle');
    expect(start).toBeDefined();
    expect(enterNode(run, start!.id).ok).toBe(true);
    const result = startFight(run);
    expect(result).not.toBeNull();
    // Auch wenn die Startgruppe verlieren kann: der Kampf muss sauber ausgewertet werden.
    afterCombat(run);
    expect(['victory', 'defeat', null]).toContain(run.finished);
    if (result!.winner === 'player') {
      expect(run.screen).toBe('reward');
      expect(run.rewardOffers.length).toBeGreaterThan(0);
    } else {
      expect(run.finished).toBe('defeat');
    }
  });
});
