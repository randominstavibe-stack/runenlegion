/**
 * Fester Prüfkampf für die Arena-Messungen.
 *
 * Dieselbe Begegnung wie in den bisherigen Messungen („t4a“): fünf Stufen-4-
 * Helden gegen den Boss von Vulkan samt Gefolge, Stufe 1, normale
 * Geschwindigkeit. Der Startwert ist fest, damit Kampfverlauf, Ultimaten-
 * Zeitpunkte und damit auch die Pixel-Fingerabdrücke bei jedem Lauf gleich
 * sind.
 */
import { createRng } from '../../src/game/rng';
import {
  createRun,
  placeUnit,
  syncTeamSize,
  startFight,
  maxHpOf,
  teamFormationUnits,
} from '../../src/game/systems/run';
import { defaultFormation } from '../../src/game/systems/arena';
import { createUnit } from '../../src/game/systems/rewards';
import type { ClassId, SaveData } from '../../src/game/types';

const FIXED_STARTED_AT = 1_700_000_000_000;

export const T4A_SPEC = {
  name: 't4a',
  classes: ['warrior', 'paladin', 'healer', 'summoner', 'mage'] as ClassId[],
  tier: 4,
  level: 15,
  enemies: ['volcano_boss', 'bone_colossus', 'bone_colossus', 'wraith_devourer', 'dark_mage'],
  advLevel: 20,
  boss: true,
  seed: 12345,
} as const;

export function makeT4aSave(): SaveData {
  const spec = T4A_SPEC;
  const run = createRun('warrior', spec.seed);
  run.startedAt = FIXED_STARTED_AT;
  const rng = createRng(run.rng);
  run.roster = spec.classes.map((c) => createUnit(c, spec.tier, spec.level, rng));
  run.rng = rng.state;
  run.team = Array.from({ length: 6 }, () => null);
  for (const u of run.roster) placeUnit(run, u);
  syncTeamSize(run);
  for (const u of run.roster) u.hp = maxHpOf(run, u);
  run.formation = defaultFormation(teamFormationUnits(run));
  run.activeCombat = {
    enemyIds: [...spec.enemies],
    elite: false,
    boss: spec.boss,
    intro: 'Prüfkampf für die Arena.',
    nodeId: 'arena-check',
    enemyName: 'Prüfkampf',
    regionId: 1,
    theme: 'forest',
    advLevel: spec.advLevel,
  };
  run.combatLog = null;
  run.combatResolved = false;
  run.screen = 'combat';
  const result = startFight(run);
  if (!result) throw new Error('Prüfkampf konnte nicht gestartet werden');

  return {
    version: 1,
    meta: { runsStarted: 1, runsWon: 0, bestDepth: 0, bestRegion: 1, unlocks: [] },
    settings: { speed: 1, reducedMotion: false, showTooltips: false },
    run,
  };
}
