import type { AbilityDef } from '../types';
import { allUltimates } from './ultimates';
import { PLAYER_ABILITIES } from './kits';

/**
 * Alle Fähigkeiten. Die Effekte werden ausschließlich von der zentralen
 * Kampf-Engine (`systems/combat.ts`) ausgewertet – es gibt keine zweite
 * Schadensberechnung für Tooltips.
 */
const enemyDefs: AbilityDef[] = [
  /* ---------------- Gegner ---------------- */
  {
    id: 'e_stab',
    name: 'Messerstich',
    desc: 'Ein gemeiner Stich mit rostiger Klinge.',
    cooldown: 4.5,
    element: 'physical',
    effects: [{ kind: 'damage', target: 'enemyMelee', power: 1.2 }],
  },
  {
    id: 'e_hex',
    name: 'Fluch',
    desc: 'Schwächt den Angriff des Ziels.',
    cooldown: 9,
    element: 'shadow',
    effects: [
      { kind: 'damage', target: 'enemyLowest', power: 0.8, element: 'shadow' },
      { kind: 'status', target: 'enemyLowest', status: 'weaken', duration: 5 },
    ],
  },
  {
    id: 'e_bolt',
    name: 'Schattenpfeil',
    desc: 'Ein dunkler Geschosszauber.',
    cooldown: 4,
    element: 'shadow',
    effects: [{ kind: 'damage', target: 'enemyLowest', power: 1.5, element: 'shadow' }],
  },
  {
    id: 'e_bite',
    name: 'Reißzahn',
    desc: 'Reißt eine blutende Wunde.',
    cooldown: 5,
    element: 'physical',
    effects: [
      { kind: 'damage', target: 'enemyMelee', power: 1.15 },
      { kind: 'status', target: 'enemyMelee', status: 'bleed', duration: 4 },
    ],
  },
  {
    id: 'e_venom',
    name: 'Giftbiss',
    desc: 'Injiziert ein lähmendes Gift.',
    cooldown: 6,
    element: 'nature',
    effects: [
      { kind: 'damage', target: 'enemyMelee', power: 0.9 },
      { kind: 'status', target: 'enemyMelee', status: 'poison', duration: 6, stacks: 1 },
    ],
  },
  {
    id: 'e_roots',
    name: 'Wurzelgriff',
    desc: 'Fesselt das Ziel und betäubt es kurz.',
    cooldown: 10,
    element: 'nature',
    effects: [
      { kind: 'damage', target: 'enemyMelee', power: 1.0 },
      { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 1.5 },
    ],
  },
  {
    id: 'e_regrowth',
    name: 'Nachwachsen',
    desc: 'Heilt sich selbst und erhält Regeneration.',
    cooldown: 12,
    element: 'nature',
    effects: [
      { kind: 'heal', target: 'self', power: 1.2 },
      { kind: 'status', target: 'self', status: 'regen', duration: 6 },
    ],
  },
  {
    id: 'e_bonecut',
    name: 'Knochenschnitt',
    desc: 'Ein harter Hieb mit einer Knochenklinge.',
    cooldown: 5,
    element: 'physical',
    effects: [{ kind: 'damage', target: 'enemyMelee', power: 1.3 }],
  },
  {
    id: 'e_curse',
    name: 'Verwünschung',
    desc: 'Macht das Ziel verwundbar.',
    cooldown: 10,
    element: 'shadow',
    effects: [{ kind: 'status', target: 'enemyLowest', status: 'vulnerable', duration: 5 }],
  },
  {
    id: 'e_cleave',
    name: 'Klingensturm',
    desc: 'Trifft alle Gegner mit einem weiten Schwung.',
    cooldown: 8,
    element: 'physical',
    effects: [{ kind: 'damage', target: 'allEnemies', power: 1.0 }],
  },
  {
    id: 'e_shieldwall',
    name: 'Schildwall',
    desc: 'Erhöht die eigene Verteidigung deutlich.',
    cooldown: 10,
    element: 'physical',
    effects: [
      { kind: 'status', target: 'self', status: 'fortify', duration: 7 },
      { kind: 'shield', target: 'self', power: 1.1 },
    ],
  },
  {
    id: 'e_ember',
    name: 'Glutstoß',
    desc: 'Ein Feuerstoß, der das Ziel entzündet.',
    cooldown: 5,
    element: 'fire',
    effects: [
      { kind: 'damage', target: 'enemyLowest', power: 1.2, element: 'fire' },
      { kind: 'status', target: 'enemyLowest', status: 'burn', duration: 4 },
    ],
  },
  {
    id: 'e_slam',
    name: 'Steinschlag',
    desc: 'Ein Erschütterungsschlag, der betäubt.',
    cooldown: 8,
    element: 'physical',
    effects: [
      { kind: 'damage', target: 'enemyMelee', power: 1.4 },
      { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 1.2 },
    ],
  },
  {
    id: 'e_breath',
    name: 'Flammenatem',
    desc: 'Ein Feueratem über alle Gegner.',
    cooldown: 9,
    element: 'fire',
    effects: [
      { kind: 'damage', target: 'allEnemies', power: 1.2, element: 'fire' },
      { kind: 'status', target: 'allEnemies', status: 'burn', duration: 5 },
    ],
  },
  {
    id: 'e_tail',
    name: 'Schwanzpeitsche',
    desc: 'Ein tödlicher Schwanzschlag.',
    cooldown: 6,
    element: 'physical',
    effects: [{ kind: 'damage', target: 'enemyMelee', power: 1.7 }],
  },
  {
    id: 'e_royal_cleave',
    name: 'Königlicher Hieb',
    desc: 'Der König trifft mit seinem schweren Beil.',
    cooldown: 6,
    element: 'physical',
    effects: [{ kind: 'damage', target: 'enemyMelee', power: 1.8 }],
  },
  {
    id: 'e_summon_goblins',
    name: 'Ruf der Horde',
    desc: 'Beschwört zwei Goblins.',
    cooldown: 14,
    element: 'physical',
    effects: [],
    summon: { enemyId: 'goblin', count: 2 },
  },
  {
    id: 'e_summon_skeletons',
    name: 'Totenruf',
    desc: 'Beschwört zwei Skelettkrieger.',
    cooldown: 14,
    element: 'shadow',
    effects: [],
    summon: { enemyId: 'skeleton', count: 2 },
  },
  {
    id: 'e_summon_imps',
    name: 'Schwarmruf',
    desc: 'Beschwört zwei Glutimpen.',
    cooldown: 13,
    element: 'fire',
    effects: [],
    summon: { enemyId: 'imp', count: 2 },
  },
];

const defs: AbilityDef[] = [...PLAYER_ABILITIES, ...enemyDefs];

/* Ultimaten je Klasse/Stufe werden aus den Vorlagen erzeugt (data/ultimates.ts). */
const allDefs: AbilityDef[] = [...defs, ...allUltimates()];

export const ABILITIES: Record<string, AbilityDef> = Object.fromEntries(allDefs.map((a) => [a.id, a]));
export const ABILITY_LIST = allDefs;
