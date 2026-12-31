import { CLASSES } from '../data/classes';
import { ABILITIES } from '../data/abilities';
import { isMarkPayoffAbility, isMarkSetupAbility } from '../data/markRoles';
import { IMPRINT_LIST } from '../data/relics';
import type { StatMods, UnitInstance } from '../types';
import { computeUnit, type ComputedUnit, type RunContext } from './stats';
import { createRng, hashString, type Rng } from '../rng';

/** Aufstiegsschwellen (kumulierte Absorptionspunkte) für Stufe 2, 3 und 4. */
export const TIER_THRESHOLDS = [0, 6, 16, 28];

export const MAX_LEVEL = 15;
export const MAX_IMPRINTS = 3;

export function xpNeeded(level: number): number {
  return 8 + level * 7;
}

export function absorbGain(target: UnitInstance, donor: UnitInstance): number {
  const base = 2 + donor.tier;
  const sameClass = target.classId === donor.classId ? 1 : 0;
  return base + sameClass;
}

export function tierThreshold(tier: number): number | null {
  if (tier >= 4) return null;
  return TIER_THRESHOLDS[tier];
}

export function tierFromAbsorbPoints(points: number): number {
  if (points >= TIER_THRESHOLDS[3]) return 4;
  if (points >= TIER_THRESHOLDS[2]) return 3;
  if (points >= TIER_THRESHOLDS[1]) return 2;
  return 1;
}

export interface AbsorbPreview {
  valid: boolean;
  reason?: string;
  gain: number;
  pointsBefore: number;
  pointsAfter: number;
  threshold: number | null;
  tierBefore: number;
  tierAfter: number;
  evolves: boolean;
  levelBefore: number;
  levelAfter: number;
  statsBefore: ComputedUnit;
  statsAfter: ComputedUnit;
  newAbilities: { id: string; name: string }[];
  /** Fähigkeiten der aktuellen Stufe, die die neue Stufe nicht mehr enthält. */
  lostAbilities: { id: string; name: string }[];
  /** Kurzer Hinweis, wenn ein entfallendes Marken-Setup einen neuen Payoff trug. */
  comboHint?: string;
  imprintChance: number;
  donorEquipment: string[];
  donorName: string;
  targetName: string;
  maxTier: number;
}

/**
 * Vorschau einer Absorption. Es wird exakt dieselbe Werteberechnung benutzt
 * wie im Kampf, damit die Vorschau nicht lügen kann.
 */
export function previewAbsorb(
  target: UnitInstance,
  donor: UnitInstance,
  roster: UnitInstance[],
  ctx: RunContext,
  afterTeam?: UnitInstance[],
): AbsorbPreview {
  const gain = absorbGain(target, donor);
  const pointsAfter = target.absorbPoints + gain;
  const classMax = CLASSES[target.classId].evolutions.length;
  const tierAfter = Math.min(classMax, Math.max(target.tier, tierFromAbsorbPoints(pointsAfter)));
  const evolves = tierAfter > target.tier;
  const levelAfter = Math.min(MAX_LEVEL, target.level + 1);
  const simulated: UnitInstance = {
    ...target,
    absorbPoints: pointsAfter,
    tier: tierAfter,
    level: levelAfter,
    hp: 9999,
  };
  const before = computeUnit(target, ctx);
  const after = computeUnit(simulated, afterTeam ? { ...ctx, team: afterTeam } : ctx);
  const currentAbilityIds = CLASSES[target.classId].evolutions[target.tier - 1].abilityIds;
  const nextAbilityIds = CLASSES[target.classId].evolutions[tierAfter - 1].abilityIds;
  const currentAbilities = new Set(currentAbilityIds);
  const nextAbilitiesSet = new Set(nextAbilityIds);
  const newAbilities = nextAbilityIds
    .filter((a) => !currentAbilities.has(a))
    .map((id) => ({ id, name: ABILITIES[id]?.name ?? id }));
  // Nur bei einer echten Entwicklung entfällt das alte Kit. Bei gleicher
  // Stufe bleibt die Liste leer, auch wenn die Vorschau neue Punkte zeigt.
  const lostAbilities = evolves
    ? currentAbilityIds
        .filter((a) => !nextAbilitiesSet.has(a))
        .map((id) => ({ id, name: ABILITIES[id]?.name ?? id }))
    : [];
  // Marken-Setup (Status mark) und Marken-Payoff (bonusVs/detonate auf mark)
  // werden aus den echten Fähigkeitsdaten gelesen, damit der Hinweis nicht
  // an eine Klassen-Sonderregel gebunden ist.
  const lostMarkSetup = lostAbilities.filter(({ id }) => isMarkSetupAbility(id));
  const newMarkPayoff = newAbilities.filter(({ id }) => isMarkPayoffAbility(id));
  const nextEvo = CLASSES[target.classId].evolutions[tierAfter - 1];
  const newMarkSetup = [
    ...newAbilities.filter(({ id }) => isMarkSetupAbility(id)),
    ...(nextEvo.basic.onHit?.status === 'mark'
      ? [{ id: `basic-${nextEvo.tier}`, name: nextEvo.basic.name }]
      : []),
  ];
  let comboHint: string | undefined;
  if (lostMarkSetup.length > 0 && newMarkPayoff.length > 0) {
    const lostNames = lostMarkSetup.map((a) => a.name).join(', ');
    const payoffNames = newMarkPayoff.map((a) => a.name).join(', ');
    comboHint =
      newMarkSetup.length > 0
        ? `Marken-Setup ${lostNames} entfällt – der neue Payoff ${payoffNames} wird jetzt von ${newMarkSetup.map((a) => a.name).join(', ')} aufgebaut.`
        : `Marken-Setup ${lostNames} entfällt – der neue Payoff ${payoffNames} braucht eine neue Markenquelle.`;
  }
  const threshold = tierThreshold(target.tier);
  const valid = roster.length > 1 && target.id !== donor.id;
  return {
    valid,
    reason: valid
      ? undefined
      : target.id === donor.id
        ? 'Eine Einheit kann sich nicht selbst absorbieren.'
        : 'Die letzte Einheit kann nicht absorbiert werden.',
    gain,
    pointsBefore: target.absorbPoints,
    pointsAfter,
    threshold,
    tierBefore: target.tier,
    tierAfter,
    evolves,
    levelBefore: target.level,
    levelAfter,
    statsBefore: before,
    statsAfter: after,
    newAbilities,
    lostAbilities,
    comboHint,
    imprintChance: target.imprints.length < MAX_IMPRINTS ? 0.45 : 0,
    donorEquipment: Object.values(donor.equipment).filter((id): id is string => !!id),
    donorName: CLASSES[donor.classId].evolutions[donor.tier - 1].name,
    targetName: CLASSES[target.classId].evolutions[target.tier - 1].name,
    maxTier: classMax,
  };
}

/** Führt die Absorption auf dem Ziel aus (mutiert Ziel). Gibt Meldungen zurück. */
export function applyAbsorb(
  target: UnitInstance,
  donor: UnitInstance,
  rng: Rng,
): { imprints: string[]; messages: string[] } {
  const gain = absorbGain(target, donor);
  target.absorbPoints += gain;
  target.absorbs += 1;
  target.level = Math.min(MAX_LEVEL, target.level + 1);
  const classMax = CLASSES[target.classId].evolutions.length;
  const newTier = Math.min(classMax, Math.max(target.tier, tierFromAbsorbPoints(target.absorbPoints)));
  const messages = [`+${gain} Absorptionspunkte`, `+1 Level`];
  if (newTier > target.tier) {
    target.tier = newTier;
    target.name = CLASSES[target.classId].evolutions[newTier - 1].name;
    messages.push(`Entwicklung: ${target.name}`);
  }
  const imprints: string[] = [];
  if (target.imprints.length < MAX_IMPRINTS && rng.chance(0.45)) {
    const pool = IMPRINT_LIST.filter((i) => !target.imprints.includes(i.id));
    if (pool.length) {
      const imp = rng.pick(pool);
      target.imprints.push(imp.id);
      imprints.push(imp.id);
      messages.push(`Imprint: ${imp.name}`);
    }
  }
  return { imprints, messages };
}

export function previewLevelStats(unit: UnitInstance, ctx: RunContext): ComputedUnit {
  return computeUnit(unit, ctx);
}

/** Verteilt Erfahrung und liefert die Zahl der Levelaufstiege. */
export function grantXp(unit: UnitInstance, amount: number): { levels: number; xp: number } {
  let levels = 0;
  unit.xp += amount;
  while (unit.level < MAX_LEVEL && unit.xp >= xpNeeded(unit.level)) {
    unit.xp -= xpNeeded(unit.level);
    unit.level += 1;
    levels += 1;
  }
  if (unit.level >= MAX_LEVEL) unit.xp = 0;
  return { levels, xp: unit.xp };
}

export function statDelta(before: StatMods | { hp: number; atk: number; def: number }, after: { hp: number; atk: number; def: number }) {
  const b = before as { hp: number; atk: number; def: number };
  return { hp: after.hp - b.hp, atk: after.atk - b.atk, def: after.def - b.def };
}

/** Deterministischer Seed für Imprint-Zufall bei Absorption. */
export function absorbRng(seed: number, targetId: string): Rng {
  return createRng(hashString(`absorb-${seed}-${targetId}`));
}


