import { describe, expect, it } from 'vitest';
import { ALL_CLASSES, CLASSES, CORE_CLASSES, SUPPORT_CLASSES } from '../data/classes';
import { ENEMIES, REGIONS } from '../data/enemies';
import { ITEMS } from '../data/items';
import { RELICS } from '../data/relics';
import { createRng } from '../rng';
import type { ClassId, Rarity, UnitInstance } from '../types';
import { RARITY_ORDER } from '../types';
import {
  automatonUnitStats,
  evaluateLines,
  PAYLINES,
  resolveSpin,
  spinCost,
  symbolWeights,
  WILD,
  lineWins,
} from '../systems/slot';
import { generateRegionMap, reachableNodes } from '../systems/map';
import { damageAt, damageRange, mitigation } from '../systems/damage';
import { computeSynergies, computeUnit, relicValue, teamSizeCap } from '../systems/stats';
import { applyAbsorb, previewAbsorb, tierFromAbsorbPoints } from '../systems/progression';
import { canEquip, equipItem, unequipItem, sellItem } from '../systems/items';
import { createUnit, makeRewards, makeShopOffers, chestRarity, sellPrice } from '../systems/rewards';
import { migrateSave, defaultSave, SAVE_VERSION } from '../save';

let unitCounter = 0;
const unit = (classId: ClassId, tier = 1, level = 1): UnitInstance =>
  createUnit(classId, tier, level, createRng(42 + tier * 7 + level + unitCounter++ * 1_000_003), 0);

describe('Beschwörungsautomat', () => {
  it('hat acht Gewinnlinien (3 horizontal, 3 vertikal, 2 diagonal)', () => {
    expect(PAYLINES).toHaveLength(8);
    expect(new Set(PAYLINES.map((l) => l.name)).size).toBe(8);
  });

  it('erkennt eine horizontale Linie', () => {
    const grid: (ClassId | 'wild')[][] = [
      ['mage', 'mage', 'mage'],
      ['warrior', 'ranger', 'assassin'],
      ['ranger', 'assassin', 'warrior'],
    ];
    const lines = evaluateLines(grid);
    expect(lines).toHaveLength(1);
    expect(lines[0].classId).toBe('mage');
    expect(lines[0].index).toBe(0);
  });

  it('erkennt mehrere gleichzeitige Linien korrekt', () => {
    const rows: (ClassId | 'wild')[][] = [
      ['warrior', 'warrior', 'warrior'],
      ['mage', 'mage', 'mage'],
      ['ranger', 'ranger', 'ranger'],
    ];
    const rowLines = evaluateLines(rows);
    expect(rowLines.map((l) => l.index)).toEqual([0, 1, 2]);
    expect(rowLines.map((l) => l.classId)).toEqual(['warrior', 'mage', 'ranger']);

    // Kreuz: mittlere Reihe + mittlere Spalte gleichzeitig
    const cross: (ClassId | 'wild')[][] = [
      ['mage', 'warrior', 'ranger'],
      ['warrior', 'warrior', 'warrior'],
      ['ranger', 'warrior', 'mage'],
    ];
    const crossLines = evaluateLines(cross);
    expect(crossLines).toHaveLength(2);
    expect(crossLines.every((l) => l.classId === 'warrior')).toBe(true);
    expect(crossLines.map((l) => l.index).sort()).toEqual([1, 4]);
  });

  it('behandelt Wildcards als Ersatzsymbol', () => {
    expect(lineWins(['mage', WILD, 'mage'])).toBe(true);
    expect(lineWins(['mage', WILD, 'warrior'])).toBe(false);
    expect(lineWins([WILD, WILD, WILD])).toBe(true);
    const lines = evaluateLines([
      [WILD, WILD, WILD],
      ['warrior', 'ranger', 'assassin'],
      ['ranger', 'assassin', 'warrior'],
    ]);
    // Komplette Wildcard-Reihe + Diagonale (Wild + 2× Waldläufer)
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.index).sort()).toEqual([0, 7]);
  });

  it('kostet Gold und liefert nur gültige Klassen', () => {
    const rng = createRng(7);
    const outcome = resolveSpin(rng, { coreIds: [], relicIds: [], regionId: 3 });
    expect(outcome.cost).toBe(12);
    expect(outcome.grid).toHaveLength(3);
    outcome.grid.flat().forEach((s) => {
      if (s !== WILD) expect(ALL_CLASSES).toContain(s);
    });
    outcome.summons.forEach((s) => {
      expect(CLASSES[s.classId]).toBeDefined();
      expect(s.count).toBeGreaterThan(0);
      expect(CLASSES[s.classId].evolutions[s.tier - 1]).toBeDefined();
    });
  });

  it('führt alle vier Support-Klassen als Automaten-Symbole', () => {
    const symbols = symbolWeights([]).map((w) => w.symbol);
    for (const id of SUPPORT_CLASSES) expect(symbols).toContain(id);
  });

  it('vergibt Seltenheiten von Gewöhnlich bis Mystisch mit steigender Stufe und Level', () => {
    let previousLevel = 0;
    for (const rarity of RARITY_ORDER) {
      const stats = automatonUnitStats(rarity);
      expect(stats.tier).toBeGreaterThanOrEqual(1);
      expect(stats.tier).toBeLessThanOrEqual(4);
      expect(stats.level).toBeGreaterThan(previousLevel);
      previousLevel = stats.level;
    }

    const rng = createRng(4242);
    let checked = 0;
    for (let i = 0; i < 300 && checked === 0; i++) {
      const outcome = resolveSpin(rng, { coreIds: [], relicIds: [], regionId: 3 });
      outcome.lines.forEach((line) => expect(RARITY_ORDER).toContain(line.rarity));
      for (const summon of outcome.summons) {
        const stats = automatonUnitStats(summon.rarity);
        expect(summon.level).toBe(stats.level);
        expect(summon.tier).toBeGreaterThanOrEqual(stats.tier);
        expect(CLASSES[summon.classId].evolutions[summon.tier - 1]).toBeDefined();
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('deckelt die Stufe nach Gebiet, ohne Seltenheiten oder Level zu entfernen', () => {
    expect(automatonUnitStats('mystic', 1)).toEqual({ tier: 2, level: 13 });
    expect(automatonUnitStats('mystic', 2)).toEqual({ tier: 3, level: 13 });
    expect(automatonUnitStats('mystic', 3)).toEqual({ tier: 4, level: 13 });
    expect(automatonUnitStats('mystic').tier).toBe(4);

    const rng = createRng(20261207);
    const seen = new Set<Rarity>();
    let summons = 0;
    for (let i = 0; i < 600; i++) {
      const outcome = resolveSpin(rng, { coreIds: [], relicIds: [], regionId: 1 });
      for (const line of outcome.lines) seen.add(line.rarity);
      for (const summon of outcome.summons) {
        summons += 1;
        expect(summon.tier).toBeLessThanOrEqual(2);
        expect(summon.level).toBe(automatonUnitStats(summon.rarity, 1).level);
        expect(CLASSES[summon.classId].evolutions[summon.tier - 1]).toBeDefined();
      }
    }
    expect(summons).toBeGreaterThan(0);
    // Die Seltenheitsspanne bleibt auch im ersten Gebiet vollständig.
    expect(seen.has('common')).toBe(true);
    expect(seen.has('legendary') || seen.has('mythic') || seen.has('mystic')).toBe(true);
  });

  it('ist deterministisch für denselben Seed', () => {
    const a = resolveSpin(createRng(1234), { coreIds: ['core_lever'], relicIds: [], regionId: 3 });
    const b = resolveSpin(createRng(1234), { coreIds: ['core_lever'], relicIds: [], regionId: 3 });
    expect(a.grid).toEqual(b.grid);
    expect(a.lines).toEqual(b.lines);
  });

  it('Ring der Gier erhöht die Drehkosten um 25 %', () => {
    expect(spinCost({ coreIds: [], relicIds: [] }).final).toBe(12);
    expect(spinCost({ coreIds: [], relicIds: ['relic_greed'] }).final).toBe(15);
  });

  it('Goldener Hebel verschiebt die Symbolgewichte zu seltenen Klassen', () => {
    const base = symbolWeights([]);
    const boosted = symbolWeights(['core_lever']);
    const total = (list: { weight: number }[]) => list.reduce((sum, w) => sum + w.weight, 0);
    expect(total(boosted)).toBeGreaterThan(total(base));
    // Mindestens eine Klasse muss schwerer geworden sein, keine leichter.
    const changed = boosted.filter((w) => {
      const before = base.find((b) => b.symbol === w.symbol)!.weight;
      expect(w.weight).toBeGreaterThanOrEqual(before);
      return w.weight > before;
    });
    expect(changed.length).toBeGreaterThan(0);
  });

  it('Prismatischer Kern fügt die Wildcard hinzu', () => {
    expect(symbolWeights(['core_prism']).some((w) => w.symbol === WILD)).toBe(true);
  });

  it('erzeugt über viele Drehungen keine ungültigen Ergebnisse', () => {
    const rng = createRng(99);
    for (let i = 0; i < 500; i++) {
      const outcome = resolveSpin(rng, {
        coreIds: ['core_prism', 'core_double'],
        relicIds: [],
        regionId: 3,
      });
      expect(outcome.lines.length).toBeLessThanOrEqual(8);
      expect(outcome.refund).toBe(0);
      outcome.lines.forEach((line) => expect(line.cells).toHaveLength(3));
    }
  });
});

describe('Abenteuerkarte', () => {
  it('erzeugt für jedes Gebiet und jeden Seed eine vollständig verbundene Karte', () => {
    for (const region of REGIONS) {
      for (const seed of [1, 7, 42, 999]) {
        const map = generateRegionMap(region.id, seed);
        const reachable = reachableNodes(map);
        expect(reachable.size).toBe(map.nodes.length);
        const boss = map.nodes.find((n) => n.type === 'boss');
        expect(boss).toBeDefined();
        expect(reachable.has(boss!.id)).toBe(true);
      }
    }
  });

  it('bietet an jedem Nicht-Boss-Knoten mindestens einen, meist zwei Wege', () => {
    const map = generateRegionMap(1, 2024);
    for (const node of map.nodes) {
      if (node.type === 'boss') {
        expect(node.next).toHaveLength(0);
      } else {
        expect(node.next.length).toBeGreaterThan(0);
      }
    }
    const start = map.nodes.filter((n) => n.depth === 0);
    expect(start.length).toBe(3);
    start.forEach((node) => expect(node.next.length).toBeGreaterThanOrEqual(1));
  });

  it('enthält alle vorgesehenen Raumtypen mindestens einmal', () => {
    const types = new Set(generateRegionMap(1, 5).nodes.map((n) => n.type));
    ['battle', 'elite', 'boss', 'treasure', 'event', 'shop', 'rest'].forEach((t) => {
      expect(types.has(t as never)).toBe(true);
    });
  });
});

describe('Werte und Schaden', () => {
  it('berechnet Verteidigung prozentual und begrenzt Schaden nach unten', () => {
    expect(damageAt(100, 0, 1, { attackerRow: 'front', defenderRow: 'back' }, 0)).toBe(100);
    expect(damageAt(100, 100, 1, { attackerRow: 'front', defenderRow: 'back' }, 0)).toBeLessThan(100);
    expect(damageAt(1, 9999, 1, { attackerRow: 'front', defenderRow: 'back' }, 0)).toBe(1);
    expect(mitigation(0)).toBe(0);
    expect(mitigation(50)).toBeGreaterThan(50);
  });

  it('Tooltip-Spanne nutzt dieselbe Formel wie der Kampf', () => {
    const attacker = { hp: 100, atk: 50, def: 0, speed: 1, crit: 0.5, critDmg: 2, lifesteal: 0, healPower: 0 };
    const defender = { hp: 100, atk: 0, def: 20, speed: 1, crit: 0, critDmg: 1.5, lifesteal: 0, healPower: 0 };
    const range = damageRange(attacker, defender, 1, { attackerRow: 'front', defenderRow: 'front' });
    const plain = damageAt(50, 20, 1, { attackerRow: 'front', defenderRow: 'front' }, 0);
    expect(range.min).toBeLessThanOrEqual(plain);
    expect(range.max).toBeGreaterThanOrEqual(plain);
    expect(range.critMin).toBeGreaterThan(range.min);
  });

  it('Vordere Reihe nimmt weniger Schaden als hintere bei gleicher Verteidigung', () => {
    const front = damageAt(100, 20, 1, { attackerRow: 'front', defenderRow: 'front' }, 0);
    const back = damageAt(100, 20, 1, { attackerRow: 'front', defenderRow: 'back' }, 0);
    expect(front).toBeLessThan(back);
  });

  it('Relikte verändern Werte zentral und konsistent', () => {
    const u = unit('warrior', 1, 5);
    const base = computeUnit(u, { relicIds: [], team: [u] });
    const withRelic = computeUnit(u, { relicIds: ['relic_colossus'], team: [u] });
    expect(withRelic.maxHp).toBeGreaterThan(base.maxHp);
    expect(withRelic.maxHp).toBe(Math.round(base.maxHp * 1.15));
    expect(relicValue(['relic_legion_crown'], 'teamSize')).toBe(1);
    expect(teamSizeCap(['relic_legion_crown'])).toBe(6);
  });

  it('Synergien skalieren mit der Anzahl passender Klassen und wirken nur auf ihr Ziel', () => {
    const twoWarriors = [unit('warrior'), unit('berserker')];
    const oneWarrior = [unit('warrior')];
    const synTwo = computeSynergies(twoWarriors).find((s) => s.def.id === 'syn_krieger');
    const synOne = computeSynergies(oneWarrior).find((s) => s.def.id === 'syn_krieger');
    expect(synTwo?.tier).not.toBeNull();
    expect(synOne?.tier).toBeNull();

    const warriorBefore = computeUnit(twoWarriors[0], { relicIds: [], team: oneWarrior });
    const warriorWithSyn = computeUnit(twoWarriors[0], { relicIds: [], team: twoWarriors });
    expect(warriorWithSyn.stats.def).toBeGreaterThan(warriorBefore.stats.def);
  });

  it('Jede Klassenentwicklung ist stärker als die vorherige', () => {
    for (const classId of ALL_CLASSES) {
      const cls = CLASSES[classId];
      for (let i = 1; i < cls.evolutions.length; i++) {
        const prev = cls.evolutions[i - 1];
        const next = cls.evolutions[i];
        expect(next.stats.hp).toBeGreaterThan(prev.stats.hp);
        expect(next.stats.atk).toBeGreaterThan(prev.stats.atk);
        expect(next.stats.def).toBeGreaterThanOrEqual(prev.stats.def);
        expect(next.abilityIds.length).toBeGreaterThanOrEqual(prev.abilityIds.length);
      }
    }
  });
});

describe('Ausrüstung und Inventar', () => {
  it('verhindert klassenfremde Ausrüstung', () => {
    const mage = unit('mage');
    expect(canEquip(mage, 'w_berserker_axe').ok).toBe(false);
    expect(canEquip(mage, 'w_staff_origin').ok).toBe(true);
    expect(canEquip(mage, 'w_iron_blade').ok).toBe(true);
  });

  it('legt Ausrüstung um, ohne Gegenstände zu duplizieren', () => {
    const run = { inventory: ['w_iron_blade'], roster: [unit('warrior'), unit('berserker')] };
    const first = equipItem(run, run.roster[0].id, 'w_iron_blade');
    expect(first.ok).toBe(true);
    expect(run.inventory).toHaveLength(0);
    expect(run.roster[0].equipment.weapon).toBe('w_iron_blade');
    // Erneut ausrüsten beim zweiten Helden -> erster verliert den Gegenstand
    const second = equipItem(run, run.roster[1].id, 'w_iron_blade');
    expect(second.ok).toBe(true);
    expect(run.roster[0].equipment.weapon).toBeUndefined();
    expect(run.roster[1].equipment.weapon).toBe('w_iron_blade');
    const off = unequipItem(run, run.roster[1].id, 'weapon');
    expect(off.ok).toBe(true);
    expect(run.inventory).toEqual(['w_iron_blade']);
  });

  it('verkauft Ausrüstung zum halben Preis', () => {
    const run = { inventory: ['w_runed_blade'], gold: 0 };
    const result = sellItem(run, 'w_runed_blade');
    expect(result.ok).toBe(true);
    expect(run.gold).toBe(sellPrice('w_runed_blade'));
    expect(run.inventory).toHaveLength(0);
  });

  it('jeder Gegenstand ist vollständig definiert', () => {
    Object.values(ITEMS).forEach((item) => {
      expect(item.name.length).toBeGreaterThan(2);
      expect(item.price).toBeGreaterThan(0);
      expect(['weapon', 'armor', 'ring', 'amulet']).toContain(item.slot);
      expect(Object.keys(item.stats).length + (item.effects?.length ?? 0)).toBeGreaterThan(0);
    });
  });
});

describe('Absorption und Entwicklung', () => {
  it('Opfer erhöht Level und Absorptionspunkte; Schwellen schalten Stufen frei', () => {
    const target = unit('warrior');
    const donor = unit('mage');
    const preview = previewAbsorb(target, donor, [target, donor], { relicIds: [], team: [target] });
    expect(preview.gain).toBe(2 + donor.tier + 0);
    expect(preview.levelAfter).toBe(2);
    expect(preview.valid).toBe(true);

    target.absorbPoints = 3;
    const rng = createRng(5);
    applyAbsorb(target, donor, rng);
    expect(target.level).toBe(2);
    expect(target.tier).toBe(2);
    expect(target.name).toBe(CLASSES.warrior.evolutions[1].name);
  });

  it('gleiche Klassen geben einen Bonuspunkt', () => {
    const target = unit('warrior');
    const same = unit('warrior');
    const other = unit('mage');
    const samePreview = previewAbsorb(target, same, [target, same], { relicIds: [], team: [target] });
    const otherPreview = previewAbsorb(target, other, [target, other], { relicIds: [], team: [target] });
    expect(samePreview.gain).toBe(otherPreview.gain + 1);
  });

  it('Stufen aus Absorptionspunkten sind korrekt', () => {
    expect(tierFromAbsorbPoints(0)).toBe(1);
    expect(tierFromAbsorbPoints(6)).toBe(2);
    expect(tierFromAbsorbPoints(16)).toBe(3);
    expect(tierFromAbsorbPoints(28)).toBe(4);
  });

  it('verhindert Selbstabsorption und das Absorbieren der letzten Einheit', () => {
    const a = unit('ranger');
    expect(previewAbsorb(a, a, [a], { relicIds: [], team: [a] }).valid).toBe(false);
    const b = unit('mage');
    expect(previewAbsorb(a, b, [a], { relicIds: [], team: [a] }).valid).toBe(false);
  });

  it('zeigt beim T3→T4-Wechsel das komplette alte Kit als entfallend', () => {
    const target = unit('warrior', 3, 8);
    // 25 + 3 = 28: exakt die T4-Schwelle, damit die Vorschau wirklich evolviert.
    target.absorbPoints = 25;
    const donor = unit('mage');
    const preview = previewAbsorb(target, donor, [target, donor], { relicIds: [], team: [target] });
    const t3 = CLASSES.warrior.evolutions[2].abilityIds;
    const t4 = CLASSES.warrior.evolutions[3].abilityIds;
    expect(preview.evolves).toBe(true);
    expect(preview.lostAbilities.map((a) => a.id)).toEqual(t3);
    expect(preview.newAbilities.map((a) => a.id)).toEqual(t4);
    // Bresche (T3) legt Marken, Himmelsurteil (T4) ist der neue Marken-Payoff.
    expect(preview.comboHint).toContain('Bresche');
    expect(preview.comboHint).toContain('Himmelsurteil');
  });

  it('zeigt beim T1→T2-Wechsel nur die ersetzten Fähigkeiten', () => {
    const target = unit('warrior', 1, 1);
    target.absorbPoints = 3;
    const donor = unit('mage');
    const preview = previewAbsorb(target, donor, [target, donor], { relicIds: [], team: [target] });
    const t1 = CLASSES.warrior.evolutions[0].abilityIds;
    const t2 = CLASSES.warrior.evolutions[1].abilityIds;
    expect(preview.evolves).toBe(true);
    expect(preview.lostAbilities.map((a) => a.id)).toEqual(t1.filter((id) => !t2.includes(id)));
    expect(preview.newAbilities.map((a) => a.id)).toEqual(t2.filter((id) => !t1.includes(id)));
  });

  it('meldet ohne Stufenwechsel keine entfallenden Fähigkeiten', () => {
    const target = unit('warrior', 2, 3);
    target.absorbPoints = 0;
    const donor = unit('mage');
    const preview = previewAbsorb(target, donor, [target, donor], { relicIds: [], team: [target] });
    expect(preview.evolves).toBe(false);
    expect(preview.lostAbilities).toEqual([]);
  });
});

describe('Belohnungen und Speicherung', () => {
  it('erzeugt drei sinnvolle Belohnungen mit passenden Definitionen', () => {
    const rewards = makeRewards({
      regionId: 2,
      depth: 5,
      source: 'elite',
      classes: ['warrior', 'mage'],
      seed: 777,
    });
    expect(rewards).toHaveLength(3);
    rewards.forEach((r) => {
      expect(r.label.length).toBeGreaterThan(1);
      if (r.kind === 'item') expect(ITEMS[r.itemId!]).toBeDefined();
      if (r.kind === 'relic') expect(RELICS[r.relicId!]).toBeDefined();
      if (r.kind === 'unit') expect(CLASSES[r.unit!.classId]).toBeDefined();
    });
    const rarity: Rarity = chestRarity(rewards);
    expect(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'mystic']).toContain(rarity);
  });

  it('bietet Support-Klassen weder als Belohnung noch beim Händler an', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rewards = makeRewards({
        regionId: 3,
        depth: 6,
        source: 'boss',
        classes: ALL_CLASSES,
        seed,
      });
      const shop = makeShopOffers(seed, 3, 6, ALL_CLASSES, []);
      for (const offer of [...rewards, ...shop]) {
        if (offer.kind === 'unit') {
          expect(CORE_CLASSES).toContain(offer.unit!.classId);
          expect(SUPPORT_CLASSES).not.toContain(offer.unit!.classId);
        }
      }
    }
  });

  it('Händlerangebote sind kaufbar und enthalten keine Duplikate', () => {
    const offers = makeShopOffers(123, 1, 3, ['warrior'], []);
    expect(offers.length).toBeGreaterThanOrEqual(5);
    offers.forEach((o) => expect(o.price).toBeGreaterThan(0));
    expect(new Set(offers.map((o) => o.id)).size).toBe(offers.length);
  });

  it('migriert ältere Spielstände ohne Datenverlust', () => {
    const save = defaultSave();
    save.run = null;
    const migrated = migrateSave({ version: 0, meta: { runsStarted: 3 }, settings: { speed: 2 }, run: null });
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.meta.runsStarted).toBe(3);
    expect(migrated.settings.speed).toBe(2);
    expect(migrated.run).toBeNull();
    expect(migrateSave('kaputt').meta.runsStarted).toBe(0);
  });

  it('überlebt einen JSON-Roundtrip', () => {
    const save = defaultSave();
    save.meta.runsStarted = 2;
    const restored = migrateSave(JSON.parse(JSON.stringify(save)));
    expect(restored).toEqual(save);
  });

  it('alle Gegner haben konsistente Werte und Fähigkeiten', () => {
    Object.values(ENEMIES).forEach((enemy) => {
      expect(enemy.hp).toBeGreaterThan(0);
      expect(enemy.atk).toBeGreaterThan(0);
      expect(enemy.crit).toBeGreaterThanOrEqual(0);
      expect(enemy.crit).toBeLessThan(1);
      if (enemy.boss) expect(enemy.phase2).toBeDefined();
    });
    for (const region of REGIONS) {
      expect(ENEMIES[region.bossId]?.boss).toBe(true);
      region.enemyPool.forEach((id) => expect(ENEMIES[id]).toBeDefined());
    }
  });

  it('alle CORE_KLAZZEN sind spielbar und haben vier Stufen', () => {
    CORE_CLASSES.forEach((c) => {
      expect(CLASSES[c].evolutions).toHaveLength(4);
      expect(CLASSES[c].evolutions[3].abilityIds.length).toBeGreaterThan(1);
    });
  });
});
