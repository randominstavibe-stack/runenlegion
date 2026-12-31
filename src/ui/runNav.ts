import type { RunState, Screen } from '../game/types';
import type { IconName } from './icons';

/** Die Reiter der Run-Navigation; im neuen Layout sitzen sie in der rechten Leiste. */
export const RUN_NAV: { screen: Screen; label: string; icon: IconName }[] = [
  { screen: 'map', label: 'Karte', icon: 'map' },
  { screen: 'slot', label: 'Automat', icon: 'spark' },
  { screen: 'roster', label: 'Gruppe', icon: 'shield' },
  { screen: 'team', label: 'Aufstellung', icon: 'sword' },
  { screen: 'inventory', label: 'Inventar', icon: 'chest' },
  { screen: 'absorb', label: 'Absorption', icon: 'blood' },
];

/** Screens, die als Fenster über der Mitte liegen können. */
export const RUN_WINDOW_SCREENS = ['map', 'roster', 'team', 'inventory', 'absorb'] as const;
export type RunWindowScreen = (typeof RUN_WINDOW_SCREENS)[number];

export function isRunWindowScreen(screen: Screen): screen is RunWindowScreen {
  return (RUN_WINDOW_SCREENS as readonly Screen[]).includes(screen);
}

const RUN_SCREENS: Screen[] = ['map', 'slot', 'roster', 'team', 'inventory', 'absorb', 'combat'];

/** In Räumen mit offener Auswahl bleibt die Navigation gesperrt (wie bisher). */
export function isRunNavigable(run: RunState): boolean {
  return RUN_SCREENS.includes(run.screen) && run.available.length > 0;
}

/**
 * Außerhalb des Kampfes steht der Automat links, darf aber in Räumen nicht
 * als Abkürzung dienen. Nach der Belohnungswahl ist er wieder frei.
 */
export function isRunMachineLocked(run: RunState): boolean {
  if (run.screen === 'slot') return false;
  // Nach der Wahl ist die Belohnung gesichert; der Automat darf wieder drehen.
  if (run.screen === 'reward' && run.rewardPicked) return false;
  return !isRunNavigable(run);
}
