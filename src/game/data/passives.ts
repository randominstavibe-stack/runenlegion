import type { ClassId, PassiveSet } from '../types';

/**
 * Passive Effekte pro Klasse und Entwicklungsstufe.
 * Jeder Hook wird in der Kampf-Engine tatsächlich ausgewertet; die Beschreibung
 * in `classes.ts` entspricht exakt dieser Mechanik.
 */
const PASSIVES: Record<string, PassiveSet> = {
  'warrior:1': { hooks: [] },
  'warrior:2': { hooks: [{ kind: 'teamShieldStart', value: 0.08 }] },
  'warrior:3': { hooks: [{ kind: 'cleaveChance', chance: 0.2, factor: 0.6 }] },
  'warrior:4': { hooks: [{ kind: 'healOnAbility', value: 0.06 }] },

  'mage:1': { hooks: [] },
  'mage:2': { hooks: [], mods: { atkPct: 0.08 } },
  'mage:3': { hooks: [{ kind: 'abilityCdReduction', value: 0.5 }] },
  'mage:4': { hooks: [{ kind: 'abilityEcho', chance: 0.2, factor: 0.5 }] },

  'assassin:1': { hooks: [] },
  'assassin:2': { hooks: [{ kind: 'poisonBonusStack', value: 1 }] },
  'assassin:3': { hooks: [{ kind: 'attackEveryThird', factor: 0.7 }] },
  'assassin:4': { hooks: [{ kind: 'critBleed', duration: 3 }] },

  'ranger:1': { hooks: [] },
  'ranger:2': { hooks: [], mods: { critDmgFlat: 0.1 } },
  'ranger:3': { hooks: [{ kind: 'pierceShot', factor: 0.5 }] },
  'ranger:4': { hooks: [{ kind: 'healEveryThird', value: 0.03 }] },

  'berserker:1': { hooks: [{ kind: 'lowHpAtk', threshold: 0.5, value: 0.2 }] },
  'berserker:2': { hooks: [{ kind: 'executeMastery', threshold: 0.3, value: 0.25 }] },
  'berserker:3': { hooks: [{ kind: 'lowHpAtk', threshold: 0.5, value: 0.35 }] },
  'berserker:4': { hooks: [{ kind: 'executeMastery', threshold: 0.35, value: 0.45 }] },

  'paladin:1': { hooks: [] },
  'paladin:2': { hooks: [{ kind: 'healOnAbility', value: 0.1 }] },
  'paladin:3': { hooks: [{ kind: 'teamShieldStart', value: 0.15 }] },
  'paladin:4': { hooks: [{ kind: 'healOnAbility', value: 0.07 }] },

  'healer:1': { hooks: [], mods: { healPowerFlat: 0.2 } },
  'healer:2': { hooks: [{ kind: 'cleanseOnHeal', count: 1 }] },
  'healer:3': { hooks: [{ kind: 'cleanseOnHeal', count: 2 }] },
  'healer:4': { hooks: [{ kind: 'healOnAbility', value: 0.08 }] },

  'summoner:1': { hooks: [{ kind: 'shieldOnKill', value: 0.04 }] },
  'summoner:2': { hooks: [{ kind: 'autoSummon', seconds: 12, enemyId: 'skeleton_minion' }] },
  'summoner:3': { hooks: [{ kind: 'autoSummon', seconds: 12, enemyId: 'wraith_devourer', scale: 1.15 }] },
  'summoner:4': { hooks: [{ kind: 'shieldOnKill', value: 0.08 }] },
};

export function passiveSet(classId: ClassId, tier: number): PassiveSet {
  return PASSIVES[`${classId}:${tier}`] ?? { hooks: [] };
}

export function passiveHooks(classId: ClassId, tier: number) {
  return passiveSet(classId, tier).hooks;
}
