import type { SynergyDef } from '../types';

export const SYNERGIES: SynergyDef[] = [
  {
    id: 'syn_krieger',
    name: 'Kriegerbund',
    tags: ['krieger'],
    desc: 'Krieger, Berserker und Paladine bilden eine schützende Phalanx.',
    icon: '⚔',
    tiers: [
      { count: 2, desc: 'Alle Einheiten erhalten +8 % Verteidigung.', stats: { defPct: 0.08 }, scope: 'all' },
      { count: 3, desc: 'Alle Einheiten erhalten +16 % Verteidigung.', stats: { defPct: 0.16 }, scope: 'all' },
      { count: 4, desc: 'Alle Einheiten erhalten +25 % Verteidigung und 8 % Schild zu Kampfbeginn.', stats: { defPct: 0.25 }, scope: 'all', extra: 'shieldStart', value: 0.08 },
    ],
  },
  {
    id: 'syn_arkan',
    name: 'Arkaner Zirkel',
    tags: ['magier'],
    desc: 'Magier, Heiler und Beschwörer bündeln ihre arkane Kraft.',
    icon: '✦',
    tiers: [
      { count: 2, desc: 'Magische Klassen erhalten +10 % Angriff.', stats: { atkPct: 0.1 }, scope: ['mage', 'healer', 'summoner'] },
      { count: 3, desc: 'Magische Klassen erhalten +20 % Angriff.', stats: { atkPct: 0.2 }, scope: ['mage', 'healer', 'summoner'] },
      { count: 4, desc: 'Magische Klassen erhalten +20 % Angriff und +15 % Tempo.', stats: { atkPct: 0.2, speedPct: 0.15 }, scope: ['mage', 'healer', 'summoner'] },
    ],
  },
  {
    id: 'syn_schatten',
    name: 'Schattenbund',
    tags: ['schatten'],
    desc: 'Assassinen teilen die Gabe, Schwachstellen zu sehen.',
    icon: '🗡',
    tiers: [
      { count: 2, desc: 'Alle Einheiten erhalten +6 % Krit-Chance.', stats: { critFlat: 0.06 }, scope: 'all' },
      { count: 3, desc: 'Alle Einheiten erhalten +12 % Krit-Chance.', stats: { critFlat: 0.12 }, scope: 'all' },
      { count: 4, desc: 'Alle Einheiten erhalten +12 % Krit-Chance und +40 % Krit-Schaden.', stats: { critFlat: 0.12, critDmgFlat: 0.4 }, scope: 'all' },
    ],
  },
  {
    id: 'syn_jaeger',
    name: 'Jägerschar',
    tags: ['jaeger'],
    desc: 'Bogenschützen koordinieren ihre Schüsse.',
    icon: '🏹',
    tiers: [
      { count: 2, desc: 'Alle Einheiten erhalten +6 % Tempo.', stats: { speedPct: 0.06 }, scope: 'all' },
      { count: 3, desc: 'Alle Einheiten erhalten +12 % Tempo.', stats: { speedPct: 0.12 }, scope: 'all' },
      { count: 4, desc: 'Alle Einheiten erhalten +20 % Tempo und +5 % Krit-Chance.', stats: { speedPct: 0.2, critFlat: 0.05 }, scope: 'all' },
    ],
  },
  {
    id: 'syn_bund',
    name: 'Heiliges Bündnis',
    tags: ['paladin', 'heiler'],
    desc: 'Paladine und Heiler verstärken sich gegenseitig.',
    icon: '✚',
    tiers: [
      { count: 2, desc: 'Alle Einheiten erhalten +25 % Heilung und +8 % Verteidigung.', stats: { healPowerFlat: 0.25, defPct: 0.08 }, scope: 'all' },
      { count: 3, desc: 'Alle Einheiten erhalten +40 % Heilung und +14 % Verteidigung.', stats: { healPowerFlat: 0.4, defPct: 0.14 }, scope: 'all' },
    ],
  },
];

export const SYNERGY_MAP: Record<string, SynergyDef> = Object.fromEntries(SYNERGIES.map((s) => [s.id, s]));
