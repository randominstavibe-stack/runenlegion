import type { AbilityDef, ClassId, Element, VfxSpec } from '../types';
import { CLASSES, evolutionOf } from './classes';

/**
 * Ultimative Fähigkeiten.
 *
 * Jede Klasse besitzt vier eigene Ultimaten – eine je Entwicklungsstufe. Sie
 * unterscheiden sich nicht nur im Schaden, sondern in Name, Wirkung und
 * Zusatzeffekt: höhere Stufen verbinden Schaden mit Marken, Rüstungsbruch,
 * Reinigung, Eile oder zusätzlichen Dienern.
 *
 * Die IDs folgen dem Muster `ult_<klasse>_<stufe>`; daran erkennt die
 * Darstellung eine Ultimate (Event-Flag `ultimate`, eigener Effekt).
 */
interface UltimateTemplate {
  name: string;
  desc: string;
  cooldown: number;
  element: Element;
  effects: AbilityDef['effects'];
  summon?: AbilityDef['summon'];
  summons?: AbilityDef['summons'];
  /** Eigene Bühne und Lagen; fehlt bei den noch nicht erneuerten Klassen. */
  vfx?: VfxSpec;
}

const TEMPLATES: Record<ClassId, UltimateTemplate[]> = {
  warrior: [
    {
      name: 'Bollwerk',
      desc: 'Zerschmettert die gegnerische Linie und hüllt die Gruppe in einen Schild.',
      cooldown: 8,
      element: 'holy',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.45, element: 'holy' },
        { kind: 'shield', target: 'allAllies', power: 0.8 },
      ],
    },
    {
      name: 'Schildsturm',
      desc: 'Ein Sturm aus Schilden trifft alle Gegner, betäubt die Front und wappnet die Gruppe.',
      cooldown: 9,
      element: 'holy',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.65, element: 'holy' },
        { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 0.9 },
        { kind: 'shield', target: 'allAllies', power: 0.9 },
      ],
    },
    {
      name: 'Breschensturm',
      desc: 'Die Klinge bricht den Boden: ein Riss rennt über das Feld, Schildwände fahren hoch und die Legion fasst Haltung.',
      cooldown: 10,
      element: 'holy',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 3.4,
          element: 'holy',
          execute: { threshold: 0.4, bonus: 0.5 },
        },
        { kind: 'status', target: 'allEnemies', status: 'sunder', duration: 5 },
        { kind: 'shield', target: 'allAllies', power: 1 },
        { kind: 'status', target: 'allAllies', status: 'fortify', duration: 6 },
      ],
      vfx: {
        form: 'fissure',
        color: '#6f9bff',
        accent: '#ffd76a',
        size: 110,
        stage: {
          id: 'warrior_runebreach',
          grammar: 'rise',
          anchor: 'field',
          prop: 'Bruchkante',
          residue: 'glühender Riss (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Bruch' },
            { at: 0.3, label: 'Schildwände' },
            { at: 0.62, label: 'Nachbeben' },
          ],
          duration: 1800,
        },
        layers: [
          { form: 'fissure', at: 'field', color: '#6f9bff', accent: '#ffd76a', size: 120, count: 9 },
          { form: 'lightwall', at: 'front', color: '#dfe8ff', accent: '#6f9bff', size: 86, count: 5, delay: 0.1 },
          { form: 'fallblade', at: 'sky', color: '#fff4d0', accent: '#ffd76a', size: 54, count: 6, delay: 0.18 },
        ],
      },
    },
    {
      name: 'Klingenhimmel',
      desc: 'Der Champion steigt, Flügel aus Licht, sieben Klingen fallen in einer Reihe; die letzte bricht die Hinterlinie und eine Kuppel schließt das Feld.',
      cooldown: 11,
      element: 'holy',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.9, hits: 2, element: 'holy' },
        {
          kind: 'damage',
          target: 'enemyBackline',
          power: 2.2,
          element: 'holy',
          execute: { threshold: 0.35, bonus: 0.4 },
        },
        { kind: 'heal', target: 'allAllies', power: 0.4 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.4, duration: 7 },
      ],
      vfx: {
        form: 'fallblade',
        color: '#fff0b0',
        accent: '#9cc2ff',
        size: 120,
        stage: {
          id: 'warrior_skyblades',
          grammar: 'descend',
          anchor: 'field',
          prop: 'sieben Klingen',
          residue: 'steckende Klinge (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Himmel öffnet' },
            { at: 0.26, label: 'Klingenfall' },
            { at: 0.56, label: 'Bruch der Hinterlinie' },
            { at: 0.78, label: 'Kuppel' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'fallblade', at: 'sky', color: '#fff0b0', accent: '#ffcf72', size: 72, count: 7 },
          { form: 'dome', at: 'group', color: '#9cc2ff', accent: '#ffffff', size: 84, count: 12, delay: 0.16 },
          { form: 'fissure', at: 'field', color: '#ffcf72', accent: '#fff0b0', size: 96, count: 7, delay: 0.2 },
        ],
      },
    },
  ],
  berserker: [
    {
      name: 'Blutorkan',
      desc: 'Ein wütender Doppelschlag, der die eigene Kraft entfesselt.',
      cooldown: 6.5,
      element: 'physical',
      effects: [
        { kind: 'damage', target: 'enemyMelee', power: 1.2, hits: 2 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.5, duration: 6 },
      ],
    },
    {
      name: 'Kriegsbrüllen',
      desc: 'Ein Brüllen betäubt die Front und peitscht die eigene Wut hoch.',
      cooldown: 7,
      element: 'physical',
      effects: [
        { kind: 'damage', target: 'enemyMelee', power: 1.4, hits: 2 },
        { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 1 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.5, duration: 6 },
      ],
    },
    {
      name: 'Blutring',
      desc: 'Ein Blutring schließt sich um ihn und die Front, alles andere wird dunkel, ein einziger Hieb, dann bricht der Ring.',
      cooldown: 8,
      element: 'physical',
      effects: [
        {
          kind: 'damage',
          target: 'enemyMelee',
          power: 3.6,
          execute: { threshold: 0.45, bonus: 0.6 },
        },
        { kind: 'heal', target: 'self', power: 0.5 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.5, duration: 7 },
      ],
      vfx: {
        form: 'bloodring',
        color: '#ff5c6a',
        accent: '#ffd76a',
        size: 110,
        stage: {
          id: 'berserker_bloodring',
          grammar: 'encircle',
          anchor: 'field',
          prop: 'Blutring',
          residue: 'Duellmarkierung (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Ring schließt' },
            { at: 0.34, label: 'Hieb' },
            { at: 0.66, label: 'Blutfontäne' },
          ],
          duration: 1700,
        },
        layers: [
          { form: 'bloodring', at: 'field', color: '#ff5c6a', accent: '#ffd76a', size: 120, count: 14 },
          { form: 'blade', at: 'caster', color: '#ff8a4c', accent: '#ffe36e', size: 60, count: 2, delay: 0.1 },
          { form: 'blood', at: 'front', color: '#c0392b', accent: '#ffa45c', size: 70, count: 10, delay: 0.18 },
        ],
      },
    },
    {
      name: 'Dämonensturz',
      desc: 'Der Boden bricht auf, eine Höllenpforte reißt, ein Dämonenarm greift heraus, Feuer fällt in Strömen und eine Dämonenhaut legt sich um ihn.',
      cooldown: 9,
      element: 'fire',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.0, hits: 2, element: 'fire' },
        { kind: 'damage', target: 'enemyMelee', power: 2.2, element: 'fire' },
        { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 1.2 },
        { kind: 'shield', target: 'self', power: 1 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.6, duration: 8 },
      ],
      vfx: {
        form: 'rift',
        color: '#ff3d3d',
        accent: '#ffe36e',
        size: 120,
        stage: {
          id: 'berserker_hellfall',
          grammar: 'open',
          anchor: 'field',
          prop: 'Höllenpforte',
          residue: 'glühende Pforte (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Boden bricht' },
            { at: 0.26, label: 'Pforte reißt' },
            { at: 0.52, label: 'Dämonenarm' },
            { at: 0.76, label: 'Feuersturz' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'rift', at: 'field', color: '#ff3d3d', accent: '#ffe36e', size: 124, count: 8 },
          { form: 'bonechain', at: 'front', color: '#ffd7a8', accent: '#ff3d3d', size: 80, count: 8, delay: 0.14 },
          { form: 'fallblade', at: 'sky', color: '#ff8a4c', accent: '#ffe36e', size: 76, count: 6, delay: 0.22 },
        ],
      },
    },
  ],
  paladin: [
    {
      name: 'Heilige Aura',
      desc: 'Segnet die ganze Gruppe mit Heilung und einem starken Schild.',
      cooldown: 8.5,
      element: 'holy',
      effects: [
        { kind: 'heal', target: 'allAllies', power: 0.8 },
        { kind: 'shield', target: 'allAllies', power: 1 },
      ],
    },
    {
      name: 'Morgenwacht',
      desc: 'Morgenschein heilt, schützt und festigt die Haltung der Gruppe.',
      cooldown: 9,
      element: 'holy',
      effects: [
        { kind: 'heal', target: 'allAllies', power: 0.95 },
        { kind: 'shield', target: 'allAllies', power: 1.1 },
        { kind: 'status', target: 'allAllies', status: 'fortify', duration: 5 },
      ],
    },
    {
      name: 'Morgenbollwerk',
      desc: 'Ein riesiger Sonnenschild fährt aus dem Boden, Morgenlicht bricht darüber, die Front wird geblendet und die Gruppe steht in einer Kuppel.',
      cooldown: 10,
      element: 'holy',
      effects: [
        { kind: 'shield', target: 'allAllies', power: 1.3 },
        { kind: 'cleanse', target: 'allAllies', stacks: 2 },
        { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 0.4 },
      ],
      vfx: {
        form: 'banner',
        color: '#fff0b0',
        accent: '#ffffff',
        size: 110,
        stage: {
          id: 'paladin_bulwark',
          grammar: 'rise',
          anchor: 'field',
          aim: 'front',
          prop: 'Sonnenschild',
          residue: 'Kuppel (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Schild fährt' },
            { at: 0.3, label: 'Morgenlicht' },
            { at: 0.62, label: 'Kuppel' },
          ],
          duration: 1800,
        },
        layers: [
          { form: 'lightwall', at: 'front', color: '#fff0b0', accent: '#ffffff', size: 110, count: 7 },
          { form: 'dawn', at: 'field', color: '#ffe9a8', accent: '#ffffff', size: 96, count: 8, delay: 0.12 },
          { form: 'shockwave', at: 'field', color: '#ffd76a', accent: '#ffffff', size: 104, count: 10, delay: 0.2 },
        ],
      },
    },
    {
      name: 'Siebenurteil',
      desc: 'Der Seraph steigt auf, sechs Flügel, ein Halo, sieben Schwerter fallen in einer Reihe, das letzte bleibt im Boden stehen.',
      cooldown: 11,
      element: 'holy',
      effects: [
        { kind: 'damage', target: 'randomEnemies3', power: 1.5, hits: 2, element: 'holy' },
        {
          kind: 'damage',
          target: 'enemyLowest',
          power: 2.6,
          element: 'holy',
          execute: { threshold: 0.35, bonus: 0.6 },
        },
        { kind: 'status', target: 'allEnemies', status: 'burn', duration: 6 },
        { kind: 'heal', target: 'allAllies', power: 0.5 },
      ],
      vfx: {
        form: 'fallblade',
        color: '#fff0b0',
        accent: '#ffe9a8',
        size: 120,
        stage: {
          id: 'paladin_sevenjudgment',
          grammar: 'descend',
          anchor: 'field',
          prop: 'sieben Schwerter',
          residue: 'steckendes Schwert (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Seraph steigt' },
            { at: 0.24, label: 'sechs Flügel' },
            { at: 0.46, label: 'sieben Schwerter' },
            { at: 0.72, label: 'letztes Schwert' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'fallblade', at: 'sky', color: '#fff0b0', accent: '#ffe9a8', size: 84, count: 7 },
          { form: 'crown', at: 'caster', color: '#ffe9a8', accent: '#ffffff', size: 76, count: 6, delay: 0.1 },
          { form: 'dome', at: 'group', color: '#ffd76a', accent: '#ffffff', size: 92, count: 10, delay: 0.2 },
        ],
      },
    },
  ],
  mage: [
    {
      name: 'Sternenfall',
      desc: 'Lässt Sterne auf das Schlachtfeld regnen und entzündet alle Gegner.',
      cooldown: 10,
      element: 'arcane',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.2, element: 'arcane' },
        { kind: 'status', target: 'allEnemies', status: 'burn', duration: 4 },
      ],
    },
    {
      name: 'Elementarkollaps',
      desc: 'Feuer und Eis kollabieren über dem Feld, verbrennen und markieren alle Gegner.',
      cooldown: 10.5,
      element: 'fire',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.45, element: 'fire' },
        { kind: 'status', target: 'allEnemies', status: 'burn', duration: 5 },
        { kind: 'status', target: 'allEnemies', status: 'mark', duration: 4 },
      ],
    },
    {
      name: 'Ereignishorizont',
      desc: 'Ein schwarzes Loch öffnet sich beim Gegner: Licht und Trümmer stürzen hinein, dann reißt die Schockwelle alle Gegner mit, bricht ihre Rüstung und betäubt sie kurz.',
      cooldown: 12,
      element: 'arcane',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.1, element: 'arcane' },
        { kind: 'status', target: 'allEnemies', status: 'sunder', duration: 4 },
        { kind: 'status', target: 'allEnemies', status: 'stun', duration: 0.75 },
      ],
      vfx: {
        form: 'eventhorizon',
        color: '#6a48d8',
        accent: '#c8f4ff',
        size: 112,
        stage: {
          id: 'mage_spacefold',
          grammar: 'open',
          anchor: 'field',
          // Das Loch steht am Gegner, nicht zwischen den Reihen: keine generische
          // Einrückung, der Zeichner klammert den Anker selbst.
          aim: 'front',
          prop: 'schwarzes Loch mit Akkretionsscheibe',
          residue: 'verblassender Lichtring am Boden',
          beats: [
            { at: 0, label: 'Kern öffnet sich' },
            { at: 0.1, label: 'Scheibe entfaltet sich' },
            { at: 0.18, label: 'Kollaps und Schockwelle' },
            { at: 0.42, label: 'Nachbeben' },
            { at: 0.76, label: 'Verdampfen' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'eventhorizon', at: 'field', color: '#6a48d8', accent: '#c8f4ff', size: 120, count: 10 },
          { form: 'vortex', at: 'field', color: '#4f329e', accent: '#a888ff', size: 92, count: 8, delay: 0.04 },
          { form: 'shockwave', at: 'field', color: '#9a8cff', accent: '#ffffff', size: 120, count: 10, delay: 0.12 },
        ],
      },
    },
    {
      name: 'Galaxienkrone',
      desc: 'Eine Galaxienspirale öffnet sich, die Krone entzündet sich, drei Sternschnuppen schlagen ein und ein Sternenschild legt sich um die Gruppe.',
      cooldown: 11.5,
      element: 'arcane',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.4, hits: 2, element: 'arcane' },
        { kind: 'damage', target: 'randomEnemies3', power: 1.4, hits: 2, element: 'arcane' },
        { kind: 'shield', target: 'allAllies', power: 0.8 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.4, duration: 7 },
      ],
      vfx: {
        form: 'crown',
        color: '#8a6bff',
        accent: '#ffffff',
        size: 120,
        stage: {
          id: 'mage_galaxy',
          grammar: 'open',
          anchor: 'field',
          prop: 'Galaxienspirale',
          residue: 'Sternenschild (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Spirale öffnet' },
            { at: 0.24, label: 'Krone entzündet' },
            { at: 0.46, label: 'Sternschnuppen' },
            { at: 0.74, label: 'Sternenschild' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'crown', at: 'caster', color: '#ffe36e', accent: '#ffffff', size: 84, count: 7 },
          { form: 'fallblade', at: 'sky', color: '#c8a8ff', accent: '#ffffff', size: 60, count: 3, delay: 0.12 },
          { form: 'dome', at: 'group', color: '#8a6bff', accent: '#ffffff', size: 92, count: 12, delay: 0.18 },
        ],
      },
    },
  ],
  assassin: [
    {
      name: 'Schattentanz',
      desc: 'Vier Stiche aus dem Nichts auf das schwächste Ziel.',
      cooldown: 5,
      element: 'shadow',
      effects: [
        { kind: 'damage', target: 'enemyLowest', power: 0.6, hits: 4, element: 'shadow' },
        { kind: 'status', target: 'enemyLowest', status: 'bleed', duration: 6, stacks: 2 },
      ],
    },
    {
      name: 'Klingenschleier',
      desc: 'Der Schattenklinge umkreisen Dolche, die das Ziel markieren und aufschlitzen.',
      cooldown: 6,
      element: 'shadow',
      effects: [
        { kind: 'damage', target: 'enemyLowest', power: 0.7, hits: 4, element: 'shadow' },
        { kind: 'status', target: 'enemyLowest', status: 'mark', duration: 5, stacks: 2 },
      ],
    },
    {
      name: 'Klingenkreis',
      desc: 'Der Assassine verschwindet, sechs Klingen fallen im Kreis um das Ziel, er erscheint in der Mitte, dann bricht der Kreis nach innen.',
      cooldown: 7,
      element: 'shadow',
      effects: [
        {
          kind: 'damage',
          target: 'enemyLowest',
          power: 0.95,
          hits: 6,
          element: 'shadow',
          execute: { threshold: 0.3, bonus: 0.5 },
        },
        { kind: 'status', target: 'enemyLowest', status: 'bleed', duration: 6, stacks: 2 },
      ],
      vfx: {
        form: 'fallblade',
        color: '#b06bff',
        accent: '#ffe8ff',
        size: 110,
        stage: {
          id: 'assassin_bladecircle',
          grammar: 'encircle',
          anchor: 'field',
          prop: 'sechs Klingen',
          residue: 'Kreisnarbe (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Verschwinden' },
            { at: 0.3, label: 'Klingenkreis' },
            { at: 0.64, label: 'Bruch nach innen' },
          ],
          duration: 1700,
        },
        layers: [
          { form: 'fallblade', at: 'target', color: '#b06bff', accent: '#ffe8ff', size: 70, count: 6 },
          { form: 'afterimage', at: 'caster', color: '#5b3fa8', accent: '#ff8ac0', size: 54, count: 5, delay: 0.08 },
          { form: 'wire', at: 'field', color: '#ff7aa8', accent: '#ffffff', size: 80, count: 3, delay: 0.16 },
        ],
      },
    },
    {
      name: 'Nachtthron',
      desc: 'Ein Thron aus Schatten steigt aus dem Boden, der Mantel wird zu Flügeln, die Nacht fällt über das Feld, zwei Klingen kreuzen sich.',
      cooldown: 8,
      element: 'shadow',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.4, element: 'shadow' },
        {
          kind: 'damage',
          target: 'enemyLowest',
          power: 4.0,
          hits: 2,
          element: 'shadow',
          execute: { threshold: 0.35, bonus: 0.6 },
        },
        { kind: 'status', target: 'allEnemies', status: 'mark', duration: 6 },
        { kind: 'heal', target: 'self', power: 0.5 },
      ],
      vfx: {
        form: 'crown',
        color: '#5b3fa8',
        accent: '#ff7aa8',
        size: 120,
        stage: {
          id: 'assassin_nightthrone',
          grammar: 'rise',
          anchor: 'caster',
          prop: 'Schattenthron',
          residue: 'Thronstufe (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Thron steigt' },
            { at: 0.28, label: 'Flügel' },
            { at: 0.56, label: 'Nacht fällt' },
            { at: 0.8, label: 'Kreuzklingen' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'crown', at: 'target', color: '#2a1a4a', accent: '#ff7aa8', size: 92, count: 7 },
          { form: 'afterimage', at: 'group', color: '#5b3fa8', accent: '#ff8ac0', size: 70, count: 5, delay: 0.14 },
          { form: 'blades', at: 'field', color: '#b06bff', accent: '#ffe8ff', size: 60, count: 7, delay: 0.22 },
        ],
      },
    },
  ],
  ranger: [
    {
      name: 'Naturzorn',
      desc: 'Ein Hagel aus Lebenspfeilen, der alle Gegner bluten lässt.',
      cooldown: 6,
      element: 'nature',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.2, element: 'nature' },
        { kind: 'status', target: 'allEnemies', status: 'bleed', duration: 5 },
      ],
    },
    {
      name: 'Adlerauge',
      desc: 'Der Präzisionsschütze markiert das Feld und verstärkt seine Schüsse.',
      cooldown: 7,
      element: 'nature',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.35, element: 'nature' },
        { kind: 'status', target: 'allEnemies', status: 'mark', duration: 4 },
        { kind: 'buff', target: 'self', buff: 'atk', power: 0.2, duration: 6 },
      ],
    },
    {
      name: 'Dornenkäfig',
      desc: 'Wurzeln schießen um die Front hoch und schließen sich zu einem Käfig; der Jäger markiert das Feld, die Gruppe regeneriert.',
      cooldown: 8,
      element: 'nature',
      effects: [
        { kind: 'damage', target: 'enemyMelee', power: 2.4, element: 'nature' },
        { kind: 'status', target: 'enemyMelee', status: 'stun', duration: 0.4 },
        { kind: 'status', target: 'allAllies', status: 'regen', duration: 6 },
        { kind: 'status', target: 'allAllies', status: 'haste', duration: 5 },
      ],
      vfx: {
        form: 'grove',
        color: '#8fe06a',
        accent: '#c8ff9a',
        size: 110,
        stage: {
          id: 'ranger_thorncage',
          grammar: 'rise',
          anchor: 'field',
          prop: 'Dornenkäfig',
          residue: 'Käfiggitter (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Wurzeln schießen' },
            { at: 0.3, label: 'Käfig schließt' },
            { at: 0.62, label: 'Pfeilmarke' },
          ],
          duration: 1800,
        },
        layers: [
          { form: 'roots', at: 'front', color: '#8fe06a', accent: '#c8ff9a', size: 108, count: 14 },
          { form: 'volley', at: 'sky', color: '#ffe08a', accent: '#ffffff', size: 70, count: 5, delay: 0.16 },
          { form: 'bloom', at: 'group', color: '#c8ff9a', accent: '#ffffff', size: 60, count: 9, delay: 0.24 },
        ],
      },
    },
    {
      name: 'Weltbaumgericht',
      desc: 'Der Weltbaum bricht aus dem Boden, seine Äste fegen über alle Reihen, Blätter regnen und die Gruppe regeneriert.',
      cooldown: 9,
      element: 'nature',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.3, element: 'nature' },
        { kind: 'damage', target: 'randomEnemies3', power: 1.5, hits: 2, element: 'nature' },
        { kind: 'status', target: 'allAllies', status: 'regen', duration: 6 },
        { kind: 'heal', target: 'allAllies', power: 0.4 },
      ],
      vfx: {
        form: 'grove',
        color: '#6be8d8',
        accent: '#fff0b0',
        size: 120,
        stage: {
          id: 'ranger_worldtree',
          grammar: 'rise',
          anchor: 'field',
          prop: 'Weltbaum',
          residue: 'Baumstumpf (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Baum bricht aus dem Boden' },
            { at: 0.26, label: 'Äste fegen' },
            { at: 0.54, label: 'Blätterregen' },
            { at: 0.78, label: 'Wurzeln halten' },
          ],
          duration: 1800,
        },
        layers: [
          { form: 'grove', at: 'field', color: '#6be8d8', accent: '#fff0b0', size: 128, count: 14 },
          { form: 'hawk', at: 'sky', color: '#c8ff9a', accent: '#ffffff', size: 70, count: 5, delay: 0.18 },
          { form: 'roots', at: 'front', color: '#8fe06a', accent: '#ffe08a', size: 90, count: 12, delay: 0.26 },
        ],
      },
    },
  ],
  healer: [
    {
      name: 'Morgenlicht',
      desc: 'Flutet das Feld mit Licht: starke Heilung und Regeneration.',
      cooldown: 7.5,
      element: 'holy',
      effects: [
        { kind: 'heal', target: 'allAllies', power: 1.4 },
        { kind: 'status', target: 'allAllies', status: 'regen', duration: 6 },
      ],
    },
    {
      name: 'Quellwunder',
      desc: 'Die Lichtpriesterin öffnet die Quelle: Heilung, Regeneration und Reinigung.',
      cooldown: 8.5,
      element: 'holy',
      effects: [
        { kind: 'heal', target: 'allAllies', power: 1.6 },
        { kind: 'status', target: 'allAllies', status: 'regen', duration: 7 },
        { kind: 'cleanse', target: 'allAllies', stacks: 1 },
      ],
    },
    {
      name: 'Lebensquell',
      desc: 'Ein Fluss aus Licht fließt durch die Gruppe, Wunden schließen sich, der Fluss läuft weiter zu den Gegnern und lässt sie verdorren.',
      cooldown: 9.5,
      element: 'holy',
      effects: [
        { kind: 'heal', target: 'allAllies', power: 1.1 },
        { kind: 'cleanse', target: 'allAllies', stacks: 2 },
        { kind: 'damage', target: 'allEnemies', power: 0.9, element: 'holy' },
        { kind: 'status', target: 'allEnemies', status: 'weaken', duration: 5 },
      ],
      vfx: {
        form: 'spring',
        color: '#ffe08a',
        accent: '#bff8c0',
        size: 110,
        stage: {
          id: 'healer_lifestream',
          grammar: 'open',
          anchor: 'field',
          aim: 'front',
          prop: 'Lichtfluss',
          residue: 'Lichtlinie (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Fluss bricht auf' },
            { at: 0.3, label: 'Wunden schließen' },
            { at: 0.62, label: 'Dorrung' },
          ],
          duration: 1800,
        },
        layers: [
          { form: 'spring', at: 'group', color: '#ffe08a', accent: '#bff8c0', size: 110, count: 12 },
          { form: 'soulstream', at: 'field', color: '#fff8e0', accent: '#bff8c0', size: 100, count: 12, delay: 0.12 },
          { form: 'mercy', at: 'group', color: '#ffffff', accent: '#ffe08a', size: 70, count: 5, delay: 0.2 },
        ],
      },
    },
    {
      name: 'Lichtkrone',
      desc: 'Die Avatarin steigt in einer Lichtsäule auf, Flügel aus Licht, die Krone öffnet sich, das Feld wird golden und die Gruppe wird vollständig geheilt.',
      cooldown: 11,
      element: 'holy',
      effects: [
        { kind: 'heal', target: 'allAllies', power: 2.6 },
        { kind: 'shield', target: 'allAllies', power: 1.2 },
        { kind: 'damage', target: 'allEnemies', power: 1.8, element: 'holy' },
        { kind: 'status', target: 'allEnemies', status: 'stun', duration: 0.9 },
      ],
      vfx: {
        form: 'crown',
        color: '#fff8e0',
        accent: '#ffcfd0',
        size: 120,
        stage: {
          id: 'healer_lightcrown',
          grammar: 'rise',
          anchor: 'caster',
          prop: 'Lichtkrone',
          residue: 'goldener Boden (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Lichtsäule' },
            { at: 0.24, label: 'Flügel' },
            { at: 0.5, label: 'Krone öffnet' },
            { at: 0.74, label: 'goldenes Feld' },
          ],
          duration: 2000,
        },
        layers: [
          { form: 'crown', at: 'caster', color: '#fff8e0', accent: '#ffcfd0', size: 100, count: 8 },
          { form: 'halo', at: 'group', color: '#ffe08a', accent: '#ffffff', size: 96, count: 10, delay: 0.14 },
          { form: 'dawn', at: 'field', color: '#ffcf6a', accent: '#ffffff', size: 110, count: 8, delay: 0.22 },
        ],
      },
    },
  ],
  summoner: [
    {
      name: 'Seelenheer',
      desc: 'Reißt die Toten aus dem Boden und zehrt an allen Gegnern.',
      cooldown: 11,
      element: 'shadow',
      effects: [{ kind: 'damage', target: 'allEnemies', power: 0.9, element: 'shadow' }],
      summon: { enemyId: 'skeleton_minion', count: 2 },
    },
    {
      name: 'Knochenhorde',
      desc: 'Zwei deutlich größere Knochenkrieger steigen empor und vergiften das Feld.',
      cooldown: 11.5,
      element: 'shadow',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.05, element: 'shadow' },
        { kind: 'status', target: 'allEnemies', status: 'poison', duration: 5 },
      ],
      summon: { enemyId: 'skeleton_minion', count: 2, scale: 1.35 },
    },
    {
      name: 'Doppelgrab',
      desc: 'Zwei Gräber brechen gleichzeitig auf, zwei untote Kreaturen steigen empor, Seelenlicht fließt zwischen ihnen und vergiftet das Feld.',
      cooldown: 12,
      element: 'shadow',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 1.5, element: 'shadow' },
        { kind: 'status', target: 'allEnemies', status: 'poison', duration: 6 },
      ],
      summons: [
        { enemyId: 'bone_colossus', count: 1, scale: 1.6 },
        { enemyId: 'wraith_devourer', count: 1, scale: 1.5 },
      ],
      vfx: {
        form: 'bonewall',
        color: '#8de06a',
        accent: '#bff8ef',
        size: 110,
        stage: {
          id: 'summoner_doublegrave',
          grammar: 'rise',
          anchor: 'field',
          prop: 'zwei Grabplatten',
          residue: 'offene Gräber (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Gräber brechen' },
            { at: 0.34, label: 'Aufstieg' },
            { at: 0.68, label: 'Seelenfluss' },
          ],
          duration: 1900,
        },
        layers: [
          { form: 'bonewall', at: 'field', color: '#d8d0b8', accent: '#8de06a', size: 110, count: 8 },
          { form: 'bonechain', at: 'field', color: '#bff8ef', accent: '#8de06a', size: 96, count: 10, delay: 0.12 },
          { form: 'soulstream', at: 'field', color: '#8de06a', accent: '#bff8ef', size: 100, count: 10, delay: 0.2 },
        ],
      },
    },
    {
      name: 'Höllenthron',
      desc: 'Der Lichkönig öffnet seinen Thron, ein Riss führt in die Hölle, Knochenwälle fahren hoch, der Höllentyrann steigt heraus und alles wird vergiftet.',
      cooldown: 12,
      element: 'shadow',
      effects: [
        { kind: 'damage', target: 'allEnemies', power: 2.2, element: 'shadow' },
        { kind: 'status', target: 'allEnemies', status: 'poison', duration: 8 },
        { kind: 'shield', target: 'allAllies', power: 1.0 },
      ],
      summon: { enemyId: 'demon_tyrant', count: 1, scale: 2.7 },
      vfx: {
        form: 'ritual',
        color: '#8de06a',
        accent: '#ff6b5e',
        size: 120,
        stage: {
          id: 'summoner_hellthrone',
          grammar: 'open',
          anchor: 'field',
          prop: 'Höllenthron',
          residue: 'Thronstufen (bis Bühnenende)',
          beats: [
            { at: 0, label: 'Thron zeichnet' },
            { at: 0.26, label: 'Riss öffnet' },
            { at: 0.5, label: 'Knochenwälle' },
            { at: 0.76, label: 'Tyrann steigt' },
          ],
          duration: 2100,
        },
        layers: [
          { form: 'ritual', at: 'field', color: '#4a2f6a', accent: '#8de06a', size: 124, count: 10 },
          { form: 'rift', at: 'field', color: '#8de06a', accent: '#ff6b5e', size: 110, count: 8, delay: 0.14 },
          { form: 'bonewall', at: 'field', color: '#d8d0b8', accent: '#ff6b5e', size: 104, count: 8, delay: 0.22 },
        ],
      },
    },
  ],
};

const clampTier = (tier: number) => Math.max(1, Math.min(4, Math.round(tier)));

export function ultimateId(classId: ClassId, tier: number): string {
  return `ult_${classId}_${clampTier(tier)}`;
}

export function isUltimate(id: string): boolean {
  return id.startsWith('ult_');
}

export function ultimateFor(classId: ClassId, tier: number): AbilityDef {
  const t = clampTier(tier);
  const template = TEMPLATES[classId][t - 1];
  return {
    id: ultimateId(classId, t),
    name: template.name,
    desc: `${template.desc} (Stufe ${t})`,
    cooldown: template.cooldown,
    element: template.element,
    effects: template.effects,
    summon: template.summon,
    summons: template.summons,
    vfx: template.vfx,
  };
}

/** Alle Fähigkeiten einer Einheit: normale Fähigkeiten der Stufe plus Ultimate. */
export function abilityIdsFor(classId: ClassId, tier: number): string[] {
  return [...evolutionOf(classId, tier).abilityIds, ultimateId(classId, tier)];
}

/** Alle Ultimaten für die Stufen, die eine Klasse tatsächlich besitzt. */
export function allUltimates(): AbilityDef[] {
  const out: AbilityDef[] = [];
  for (const classId of Object.keys(TEMPLATES) as ClassId[]) {
    const tiers = CLASSES[classId].evolutions.length;
    for (let tier = 1; tier <= tiers; tier++) out.push(ultimateFor(classId, tier));
  }
  return out;
}
