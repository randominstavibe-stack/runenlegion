import type { VfxSpec } from '../types';
import { CLASSES } from './classes';
import { PLAYER_ABILITIES } from './kits';
import { allUltimates } from './ultimates';

/**
 * Zentrale Zuordnung von Fähigkeits-/Angriffs-ID zur Animation.
 *
 * Der Renderer liest nur diese Tabelle; dadurch bleiben Kampf-Engine und
 * Darstellung getrennt und jede Fähigkeit kann ihre eigene Choreografie
 * mitbringen, ohne dass Ereignisse zusätzliche Daten tragen müssen.
 */
const specs: Record<string, VfxSpec> = {};

for (const ability of PLAYER_ABILITIES) {
  if (ability.vfx) specs[ability.id] = ability.vfx;
}

// Ultimaten mit eigener Bühne tragen ihr Rezept direkt am Ability-Objekt.
for (const ultimate of allUltimates()) {
  if (ultimate.vfx) specs[ultimate.id] = ultimate.vfx;
}

for (const classDef of Object.values(CLASSES)) {
  for (const evolution of classDef.evolutions) {
    specs[`basic_${classDef.id}_${evolution.tier}`] = evolution.basic.vfx;
  }
}

export const VFX_SPECS: Record<string, VfxSpec> = specs;

export function vfxFor(id: string | undefined): VfxSpec | undefined {
  return id ? VFX_SPECS[id] : undefined;
}
