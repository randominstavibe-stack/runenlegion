import type { Screen } from '../game/types';

/** Die vier Kernphasen des Runs; die Leiste zeigt sie als feste Hierarchie. */
export type RunPhase = 'prepare' | 'spin' | 'formation' | 'combat';

export const PHASE_ORDER: RunPhase[] = ['prepare', 'spin', 'formation', 'combat'];

export const PHASE_INFO: Record<RunPhase, { index: string; label: string; hint: string }> = {
  prepare: {
    index: '01',
    label: 'Vorbereitung',
    hint: 'Wähle den nächsten Knoten oder bereite die Legion vor.',
  },
  spin: {
    index: '02',
    label: 'Drehen',
    hint: 'Drehe den Automaten; alles andere ist nachgeordnet.',
  },
  formation: {
    index: '03',
    label: 'Aufstellung',
    hint: 'Formiere die Legion und bestätige die Aufstellung.',
  },
  combat: {
    index: '04',
    label: 'Kampf',
    hint: 'Kämpfe; der Automat ist im Kampf ausgeblendet.'
  },
};

export function phaseOf(screen: Screen): RunPhase {
  if (screen === 'combat') return 'combat';
  if (screen === 'slot') return 'spin';
  if (screen === 'team') return 'formation';
  return 'prepare';
}
