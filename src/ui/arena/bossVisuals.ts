/**
 * Reine Darstellungswerte der Boss-Hierarchie.
 *
 * Krone, Aura und Bodensiegel sind ausschließlich aus Canvas-Pixeln gebaut;
 * es gibt keine zusätzlichen Artworks. Die Phase kommt aus dem Kampfereignis
 * `phase` und bleibt für den Rest des Kampfes bestehen.
 */

import type { EnemySpriteKind } from '../../game/types';

export type BossPhase = 1 | 2;

/** Bodensiegel liegt bewusst außerhalb von Team- und Klassenring. */
export const BOSS_SEAL = { rx: 0.66, ry: 0.25 } as const;

/** Krone am Kopf; alle Maße auf dem 2-px-Raster. */
export const BOSS_CROWN = { width: 26, height: 10, gap: 2 } as const;

/**
 * Kopfanker der drei Boss-Sprites: Höhe relativ zur Figur und seitlicher
 * Versatz relativ zur Breite. Die Designs schauen nach links und tragen ihre
 * Waffe rechts; ohne den Versatz säße die Krone auf der Schulter.
 */
const BOSS_HEAD: Partial<Record<EnemySpriteKind, { ratio: number; dx: number }>> = {
  goblin: { ratio: 0.9, dx: -0.18 },
  knight: { ratio: 0.92, dx: -0.04 },
  dragon: { ratio: 0.84, dx: -0.08 },
};

/** Ankerpunkt der Krone über dem Kopf, gespiegelt mit der Blickrichtung. */
export function bossCrownAnchor(
  centerX: number,
  feetY: number,
  height: number,
  width: number,
  sprite: EnemySpriteKind | null,
  facing: 1 | -1 = -1,
): { x: number; y: number } {
  const head = (sprite && BOSS_HEAD[sprite]) || { ratio: 0.9, dx: 0 };
  return {
    x: centerX + width * head.dx * (facing === 1 ? -1 : 1),
    y: feetY - height * head.ratio - BOSS_CROWN.gap,
  };
}

export interface BossColors {
  /** Helle Kronenzacken */
  crown: string;
  /** Dunkle Kronenfassung */
  crownDark: string;
  /** Edelstein in der Krone */
  jewel: string;
  /** Äußerer Siegelring */
  seal: string;
  /** Weicher Schein hinter dem Körper */
  aura: string;
  /** Name über dem Lebensbalken */
  name: string;
  /** Persistentes Phasenetikett */
  phase: string;
}

/**
 * Begrenzt die Phase auf 1 oder 2. Fehlende oder alte Werte bleiben Phase 1;
 * ein bereits erreichter Phasenwechsel wird nie wieder zurückgesetzt.
 */
export function bossPhase(phase: number): BossPhase {
  return Number.isFinite(phase) && phase >= 2 ? 2 : 1;
}

export function bossColors(phase: number): BossColors {
  if (bossPhase(phase) === 2) {
    return {
      crown: '#ffb36a',
      crownDark: '#8f2a1e',
      jewel: '#ff4d4d',
      seal: '#ff6b5e',
      aura: '#ff4a3a',
      name: '#ff9a7a',
      phase: '#ff8a6a',
    };
  }
  return {
    crown: '#ffd76a',
    crownDark: '#8f6420',
    jewel: '#fff3c0',
    seal: '#f0c46a',
    aura: '#ffd76a',
    name: '#ffd76a',
    phase: '#e8c98a',
  };
}
