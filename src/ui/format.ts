import type { EquipEffect, StatMods, Stats } from '../game/types';
import { RARITY } from '../game/types';

export function number(value: number): string {
  return Math.round(value).toLocaleString('de-DE');
}

export function pct(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits).replace('.', ',')} %`;
}

export function modLines(mods: StatMods | undefined): { label: string; value: string; positive: boolean }[] {
  if (!mods) return [];
  const out: { label: string; value: string; positive: boolean }[] = [];
  const add = (label: string, value: number, suffix = '') => {
    if (!value) return;
    out.push({
      label,
      value: `${value > 0 ? '+' : ''}${suffix === '%' ? pct(value, 1) : number(value)}${suffix && suffix !== '%' ? ` ${suffix}` : ''}`,
      positive: value > 0,
    });
  };
  add('Leben', mods.hpFlat ?? 0);
  add('Leben', mods.hpPct ?? 0, '%');
  add('Angriff', mods.atkFlat ?? 0);
  add('Angriff', mods.atkPct ?? 0, '%');
  add('Verteidigung', mods.defFlat ?? 0);
  add('Verteidigung', mods.defPct ?? 0, '%');
  add('Tempo', mods.speedPct ?? 0, '%');
  add('Krit-Chance', mods.critFlat ?? 0, '%');
  add('Krit-Schaden', mods.critDmgFlat ?? 0, '%');
  add('Lebensraub', mods.lifestealFlat ?? 0, '%');
  add('Heilung', mods.healPowerFlat ?? 0, '%');
  return out;
}

export function effectLine(effect: EquipEffect): string {
  switch (effect.kind) {
    case 'burnOnHit':
      return `${Math.round(effect.chance * 100)} % Chance, das Ziel für ${effect.duration} s zu entzünden.`;
    case 'poisonOnHit':
      return `${Math.round(effect.chance * 100)} % Chance, das Ziel für ${effect.duration} s zu vergiften.`;
    case 'thorns':
      return 'Erlittene Grundangriffe werden teilweise zurückgeworfen.';
    case 'healOnKill':
      return 'Heilt die Einheit, wenn ein Gegner fällt.';
    case 'execute':
      return `Ziele unter ${Math.round(effect.threshold * 100)} % Leben nehmen +${Math.round(effect.power * 100)} % Schaden.`;
    case 'firstStrike':
      return `Der erste Angriff verursacht +${Math.round(effect.power * 100)} % Schaden.`;
    default:
      return '';
  }
}

export function statsLines(stats: Stats): { label: string; value: string }[] {
  return [
    { label: 'Leben', value: number(stats.hp) },
    { label: 'Angriff', value: number(stats.atk) },
    { label: 'Verteidigung', value: number(stats.def) },
    { label: 'Tempo', value: stats.speed.toFixed(2) },
    { label: 'Krit-Chance', value: pct(stats.crit) },
    { label: 'Krit-Schaden', value: `${Math.round(stats.critDmg * 100)} %` },
    { label: 'Lebensraub', value: pct(stats.lifesteal) },
    { label: 'Heilung', value: pct(stats.healPower) },
  ];
}

export function rarityLabel(rarity: keyof typeof RARITY): string {
  return RARITY[rarity].label;
}

export function kindLabel(kind: string): string {
  switch (kind) {
    case 'unit':
      return 'Einheit';
    case 'item':
      return 'Ausrüstung';
    case 'relic':
      return 'Relikt';
    case 'core':
      return 'Core';
    case 'imprint':
      return 'Imprint';
    case 'gold':
      return 'Gold';
    default:
      return kind;
  }
}

export function roleOf(row: 'front' | 'back'): string {
  return row === 'front' ? 'Vordere Reihe' : 'Hintere Reihe';
}
