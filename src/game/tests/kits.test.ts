import { describe, expect, it } from 'vitest';
import { ALL_CLASSES, type AbilityEffect, type ClassId } from '../types';
import { CLASSES } from '../data/classes';
import { ABILITIES, ABILITY_LIST } from '../data/abilities';
import { PLAYER_ABILITIES } from '../data/kits';
import { VFX_SPECS } from '../data/vfx';
import { ultimateFor } from '../data/ultimates';
import { damageAt } from '../systems/damage';

/** Struktur einer Wirkung – dieselbe Signatur für Kit- und Ultimate-Fähigkeiten. */
const effectSignature = (effects: AbilityEffect[]) =>
  effects
    .map((effect) => `${effect.kind}:${effect.target}:${effect.status ?? ''}`)
    .sort()
    .join('|');

/**
 * Wacht über die Kit-Struktur: Jede Entwicklungsstufe besitzt eigene
 * Fähigkeiten und einen eigenen Grundangriff, jede Fähigkeit hat eine eigene
 * Animation, und keine Stufe erbt stillschweigend das Kit der Vorstufe.
 */
describe('Fähigkeiten-Kits je Stufe', () => {
  it('jede Stufe hat Fähigkeiten und einen eigenen Grundangriff', () => {
    for (const classId of ALL_CLASSES) {
      const evolutions = CLASSES[classId].evolutions;
      const seenBasics = new Set<string>();
      for (const evo of evolutions) {
        expect(evo.abilityIds.length, `${classId} Stufe ${evo.tier}: Fähigkeiten fehlen`).toBeGreaterThan(0);
        for (const id of evo.abilityIds) {
          expect(ABILITIES[id], `${classId} Stufe ${evo.tier}: ${id} fehlt`).toBeDefined();
        }
        expect(evo.basic.name.length, `${classId} Stufe ${evo.tier}: Grundangriff fehlt`).toBeGreaterThan(0);
        expect(seenBasics.has(evo.basic.name), `${evo.basic.name} ist doppelt`).toBe(false);
        seenBasics.add(evo.basic.name);
        expect(VFX_SPECS[`basic_${classId}_${evo.tier}`]).toBe(evo.basic.vfx);
      }
    }
  });

  it('keine Klasse wiederverwendet Fähigkeiten in einer höheren Stufe', () => {
    for (const classId of ALL_CLASSES) {
      const ids = CLASSES[classId].evolutions.flatMap((evo) => evo.abilityIds);
      expect(new Set(ids).size, `${classId} teilt Fähigkeiten zwischen Stufen`).toBe(ids.length);
    }
  });

  it('T3 und T4 tragen eigene Effektstrukturen statt Kopien niedriger Stufen', () => {
    const signature = (id: string) => effectSignature(ABILITIES[id].effects);
    for (const classId of ALL_CLASSES) {
      const evolutions = CLASSES[classId].evolutions;
      const lower = evolutions
        .filter((evo) => evo.tier <= 2)
        .flatMap((evo) => evo.abilityIds)
        .map(signature);
      for (const evo of evolutions.filter((entry) => entry.tier >= 3)) {
        for (const id of evo.abilityIds) {
          expect(lower, `${id} wiederholt eine Effektstruktur aus T1/T2`).not.toContain(signature(id));
        }
      }
      const t3Abilities = evolutions
        .filter((evo) => evo.tier === 3)
        .flatMap((evo) => evo.abilityIds)
        .map(signature);
      for (const id of evolutions.find((evo) => evo.tier === 4)?.abilityIds ?? []) {
        expect(t3Abilities, `${id} wiederholt eine Effektstruktur aus T3`).not.toContain(signature(id));
      }
      const t3 = ultimateFor(classId, 3);
      const t4 = ultimateFor(classId, 4);
      expect(effectSignature(t4.effects), `${classId}: T4-Ultimate kopiert T3`).not.toBe(
        effectSignature(t3.effects),
      );
    }
  });

  it('jede Fähigkeit hat eine eigene Animation', () => {
    for (const ability of PLAYER_ABILITIES) {
      expect(ability.vfx, `${ability.id} hat keine Animation`).toBeDefined();
      expect(VFX_SPECS[ability.id], `${ability.id} fehlt im VFX-Register`).toBe(ability.vfx);
    }
  });

  it('alle Fähigkeits-IDs sind eindeutig und vollständig registriert', () => {
    const ids = ABILITY_LIST.map((ability) => ability.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const ability of ABILITY_LIST) expect(ABILITIES[ability.id]).toBe(ability);
  });

  it('jede Kit-Fähigkeit ist einer Entwicklungsstufe zugeordnet', () => {
    const assigned = new Set(ALL_CLASSES.flatMap((classId) =>
      CLASSES[classId].evolutions.flatMap((evo) => evo.abilityIds),
    ));
    const orphans = PLAYER_ABILITIES.filter((ability) => !assigned.has(ability.id)).map((a) => a.id);
    expect(orphans).toEqual([]);
  });

  it('jede Stufe hat eine eigene Ultimate mit eigenem Namen', () => {
    for (const classId of ALL_CLASSES) {
      const names = CLASSES[classId].evolutions.map((evo) => ultimateFor(classId, evo.tier).name);
      expect(new Set(names).size, `${classId}: Ultimatennamen wiederholen sich`).toBe(names.length);
    }
  });

  it('Fähigkeiten, Grundangriffe und Ultimaten tragen eigene Namen', () => {
    const names = [
      ...PLAYER_ABILITIES.map((ability) => ability.name),
      ...ALL_CLASSES.flatMap((classId) => CLASSES[classId].evolutions.map((evo) => evo.basic.name)),
      ...ALL_CLASSES.flatMap((classId) =>
        CLASSES[classId].evolutions.map((evo) => ultimateFor(classId, evo.tier).name),
      ),
    ];
    const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
    expect(duplicates).toEqual([]);
  });

  it('Beschwörer-Ultimates halten die Größen- und Monsterverträge', () => {
    const t2 = ultimateFor('summoner', 2);
    expect(t2.summon?.enemyId).toBe('skeleton_minion');
    expect(t2.summon?.scale ?? 1).toBeGreaterThan(1);

    const t3 = ultimateFor('summoner', 3);
    expect(t3.summon).toBeUndefined();
    expect(t3.summons?.map((summon) => summon.enemyId).sort()).toEqual([
      'bone_colossus',
      'wraith_devourer',
    ]);

    const t4 = ultimateFor('summoner', 4);
    expect(t4.summons).toBeUndefined();
    expect(t4.summon?.enemyId).toBe('demon_tyrant');
    expect(t4.summon?.count).toBe(1);
    expect(t4.summon?.scale).toBeCloseTo(2.7, 5);
  });

  it('T4-Beschwörer beschwört nur über die Ultimate ein Monster', () => {
    const t4 = CLASSES.summoner.evolutions.find((evo) => evo.tier === 4)!;
    for (const id of t4.abilityIds) {
      const ability = ABILITIES[id];
      expect(ability.summon, `${id} beschwört zusätzlich zur Ultimate`).toBeUndefined();
      expect(ability.summons, `${id} beschwört zusätzlich zur Ultimate`).toBeUndefined();
    }
    expect(ultimateFor('summoner', 4).summon?.count).toBe(1);
  });

  it('T4-Kits beschwören keine alten Skelettdiener mehr', () => {
    for (const classId of ALL_CLASSES) {
      const t4 = CLASSES[classId].evolutions.find((evo) => evo.tier === 4)!;
      for (const id of t4.abilityIds) {
        const ability = ABILITIES[id];
        expect(ability.summon?.enemyId, `${id} beschwört alte Skelette`).not.toBe('skeleton_minion');
        for (const summon of ability.summons ?? []) {
          expect(summon.enemyId, `${id} beschwört alte Skelette`).not.toBe('skeleton_minion');
        }
      }
    }
  });

  it('T4-Assassine hat einen stärkeren Einzelzielstoß als T3', () => {
    const t3 = ultimateFor('assassin', 3).effects.find((effect) => effect.kind === 'damage');
    const t4 = ultimateFor('assassin', 4).effects.find(
      (effect) => effect.kind === 'damage' && effect.target === 'enemyLowest',
    );
    expect(t3?.kind).toBe('damage');
    expect(t4?.kind).toBe('damage');
    if (t3?.kind !== 'damage' || t4?.kind !== 'damage') return;
    expect((t4.power ?? 0) * (t4.hits ?? 1)).toBeGreaterThan((t3.power ?? 0) * (t3.hits ?? 1));
  });

  it('Markierung und Rüstungsbruch wirken auf die Schadensformel', () => {
    const base = { attackerRow: 'front' as const, defenderRow: 'front' as const };
    const plain = damageAt(120, 40, 1, base, 0);
    const marked = damageAt(120, 40, 1, { ...base, marked: 1 }, 0);
    const markedTwice = damageAt(120, 40, 1, { ...base, marked: 2 }, 0);
    expect(marked).toBeGreaterThan(plain);
    expect(markedTwice).toBeGreaterThan(marked);
    // Ein Stapel Markierung: +20 %, zwei Stapel: +30 %.
    expect(marked / plain).toBeCloseTo(1.2, 1);
    expect(markedTwice / plain).toBeCloseTo(1.3, 1);
  });
});

/** Jede Klasse muss ihre vier Stufen wirklich besitzen. */
describe('Klassenstufen', () => {
  it('alle acht Klassen haben vier Stufen', () => {
    expect(ALL_CLASSES).toHaveLength(8);
    for (const classId of ALL_CLASSES as ClassId[]) {
      expect(CLASSES[classId].evolutions.map((e) => e.tier)).toEqual([1, 2, 3, 4]);
    }
  });
});
