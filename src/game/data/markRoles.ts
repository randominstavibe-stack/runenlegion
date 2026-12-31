import type { AbilityEffect, ClassId } from '../types';
import { ABILITIES } from './abilities';
import { CLASSES } from './classes';

/**
 * Markenrollen eines Kits – abgeleitet aus den echten Fähigkeitsdaten, nicht
 * aus einer zweiten handgepflegten Tabelle. So bleiben Team-Builder-Anzeige,
 * Evolutionsvorschau und Balance-Dokumentation an derselben Wahrheit.
 */
export type MarkRole = 'setup' | 'payoff' | 'both';

/** Ein Effekt legt Marken. */
export function isMarkSetupEffect(effect: AbilityEffect): boolean {
  return effect.kind === 'status' && effect.status === 'mark';
}

/** Ein Effekt liest oder verbraucht Marken. */
export function isMarkPayoffEffect(effect: AbilityEffect): boolean {
  return (
    effect.kind === 'damage' &&
    (effect.detonate?.status === 'mark' || effect.bonusVs?.status === 'mark')
  );
}

/** Eine Fähigkeit legt Marken. */
export function isMarkSetupAbility(id: string): boolean {
  return (ABILITIES[id]?.effects ?? []).some(isMarkSetupEffect);
}

/** Eine Fähigkeit liest oder verbraucht Marken. */
export function isMarkPayoffAbility(id: string): boolean {
  return (ABILITIES[id]?.effects ?? []).some(isMarkPayoffEffect);
}

/**
 * Nur wenn die Marke innerhalb derselben Fähigkeit **vor** dem Payoff steht,
 * liest dieser sie im selben Cast. Marken nach dem Schaden bereiten den
 * nächsten Cast oder einen Verbündeten vor.
 */
export function hasSelfMarkBeforePayoff(effects: AbilityEffect[]): boolean {
  const markIndex = effects.findIndex(isMarkSetupEffect);
  const payoffIndex = effects.findIndex(isMarkPayoffEffect);
  return markIndex >= 0 && payoffIndex >= 0 && markIndex < payoffIndex;
}

/** Fähigkeiten, die Markenstapel lesen oder verbrauchen. */
export function markPayoffAbilityIds(classId: ClassId, tier: number): string[] {
  const evo = CLASSES[classId]?.evolutions[tier - 1];
  if (!evo) return [];
  return evo.abilityIds.filter(isMarkPayoffAbility);
}

/**
 * Setup zählt auch eine Marke des Grundangriffs; Payoff nur echte
 * Schadenseffekte. `null` heißt: das Kit spielt keine Markenrolle.
 */
export function markRoleFor(classId: ClassId, tier: number): MarkRole | null {
  const evo = CLASSES[classId]?.evolutions[tier - 1];
  if (!evo) return null;
  const setup = evo.abilityIds.some(isMarkSetupAbility) || evo.basic.onHit?.status === 'mark';
  const payoff = evo.abilityIds.some(isMarkPayoffAbility);
  if (setup && payoff) return 'both';
  if (setup) return 'setup';
  if (payoff) return 'payoff';
  return null;
}

export function markRoleLabel(role: MarkRole): string {
  if (role === 'both') return 'Setup + Payoff';
  if (role === 'setup') return 'Setup';
  return 'Payoff';
}
