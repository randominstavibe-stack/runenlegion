import type { Row, Stats } from '../types';

/**
 * Zentrale Schadensformel. Wird von der Kampf-Engine UND von Tooltips verwendet.
 *
 * - Verteidigung wirkt prozentual (100 / (100 + def * 3.2)).
 * - Vordere Reihe: 15 % weniger eingehender Schaden (Verteidigungsstellung).
 * - Hintere Reihe: 10 % mehr verursachter Schaden (Zeit zum Zielen).
 * - Verwundbarkeit: +30 % eingehender Schaden. Verstärkung: +30 % Verteidigung.
 */
export const DEF_SCALE = 3.2;
export const ROW_FRONT_DAMAGE_TAKEN = 0.85;
export const ROW_BACK_DAMAGE_DEALT = 1.1;
export const VULNERABLE_MULT = 1.3;
export const MARKED_MULT = 0.1;
export const FORTIFY_DEF_MULT = 1.3;
export const VARIANCE = 0.05;

export interface DamageOptions {
  attackerRow: Row;
  defenderRow: Row;
  vulnerable?: boolean;
  /** Markierung: erster Stapel +20 %, jeder weitere +10 % (`marked` = Stapel). */
  marked?: number;
  /** Zusätzlicher Schaden gegen Ziele mit einem bestimmten Status (z. B. Marke). */
  bonusVs?: number;
  /** Zusätzlicher Schaden aus verbrauchten Statusstapeln (`detonate`). */
  detonateBonus?: number;
  fortified?: boolean;
  bossBonus?: number;
  isBoss?: boolean;
  crit?: boolean;
  critDmg?: number;
  executeBonus?: number;
  variance?: number;
}

export interface DamageRange {
  min: number;
  max: number;
  critMin: number;
  critMax: number;
  average: number;
}

/** Basis-Schaden ohne Krit (mit Varianz 0). */
export function damageAt(
  atk: number,
  def: number,
  power: number,
  opts: DamageOptions,
  variance: number,
): number {
  let amount = atk * power;
  amount *= 1 + (opts.attackerRow === 'back' ? ROW_BACK_DAMAGE_DEALT - 1 : 0);
  amount *= opts.defenderRow === 'front' ? ROW_FRONT_DAMAGE_TAKEN : 1;
  const effectiveDef = def * (opts.fortified ? FORTIFY_DEF_MULT : 1);
  amount *= 100 / (100 + effectiveDef * DEF_SCALE);
  if (opts.vulnerable) amount *= VULNERABLE_MULT;
  // Markierung: erster Stapel +20 %, jeder weitere +10 %.
  if (opts.marked) amount *= 1 + 0.1 + opts.marked * MARKED_MULT;
  if (opts.bonusVs) amount *= 1 + opts.bonusVs;
  if (opts.detonateBonus) amount *= 1 + opts.detonateBonus;
  if (opts.isBoss && opts.bossBonus) amount *= 1 + opts.bossBonus;
  if (opts.executeBonus) amount *= 1 + opts.executeBonus;
  amount *= 1 + variance;
  return Math.max(1, Math.round(amount));
}

export function rollDamage(
  attacker: Stats,
  defender: Stats,
  power: number,
  opts: DamageOptions,
  varRoll: number,
): { amount: number; crit: boolean } {
  const crit = opts.crit ?? false;
  const variance = (varRoll * 2 - 1) * VARIANCE;
  let amount = damageAt(attacker.atk, defender.def, power, opts, variance);
  if (crit) amount = Math.round(amount * (opts.critDmg ?? attacker.critDmg));
  return { amount, crit };
}

/** Für Tooltips: Min-Max-Spanne inklusive Krit-Werten. */
export function damageRange(
  attacker: Stats,
  defender: Stats,
  power: number,
  opts: DamageOptions,
): DamageRange {
  const min = damageAt(attacker.atk, defender.def, power, opts, -VARIANCE);
  const max = damageAt(attacker.atk, defender.def, power, opts, VARIANCE);
  const critMult = opts.critDmg ?? attacker.critDmg;
  return {
    min,
    max,
    critMin: Math.round(min * critMult),
    critMax: Math.round(max * critMult),
    average: Math.round(((min + max) / 2) * (1 + (attacker.crit ?? 0) * (critMult - 1))),
  };
}

export function mitigation(def: number): number {
  return Math.round((1 - 100 / (100 + def * DEF_SCALE)) * 100);
}
