import type { StatusId } from '../../game/types';
import { TAU } from './drawPrimitives';

/**
 * Reine Darstellungswerte für Zustände, die direkt an der Figur hängen.
 *
 * Die Dauer kommt aus den Statusereignissen der Simulation; hier liegen nur
 * Farben, Tint-Stärke und die Geometrie der Pixelpartikel. Es gibt keine
 * zusätzlichen Bilddateien.
 */

export type FigureEffectId = 'frost' | 'burn' | 'poison' | 'shield';

export interface FigureEffect {
  id: FigureEffectId;
  /** Farbton für den `color`-Blend über dem Körper */
  tint: string;
  /** Farbe der Pixelpartikel */
  particle: string;
  /** Grunddeckkraft des Tints */
  tintAlpha: number;
  /** Anzahl der Partikel pro Figur */
  count: number;
}

/** Reihenfolge und Quelle für die Status, die an der Figur gezeigt werden. */
export const FIGURE_STATUS_ORDER = ['frost', 'burn', 'poison'] as const;

/** Diese Status werden an der Figur statt nur als Glyphe gezeigt. */
export const ON_FIGURE_STATUSES: ReadonlySet<StatusId> = new Set<StatusId>(FIGURE_STATUS_ORDER);

/** Schildrand relativ zu Figurbreite und -höhe. */
export const SHIELD_DOME = { rx: 0.5, ry: 0.4, cy: 0.48 } as const;

const EFFECTS: Record<FigureEffectId, FigureEffect> = {
  frost: { id: 'frost', tint: '#8fdcff', particle: '#d8f4ff', tintAlpha: 0.46, count: 6 },
  burn: { id: 'burn', tint: '#ff8a4c', particle: '#ffd36a', tintAlpha: 0.42, count: 7 },
  poison: { id: 'poison', tint: '#8de06a', particle: '#b6f58a', tintAlpha: 0.38, count: 5 },
  shield: { id: 'shield', tint: '#8fd8ff', particle: '#b8ecff', tintAlpha: 0.34, count: 6 },
};

/**
 * Aktive Figureffekte in stabiler Zeichenreihenfolge. Schild ist kein
 * Statusdatensatz, sondern der verbleibende Schildwert am Kämpfer.
 */
export function figureEffects(unit: { statuses: readonly StatusId[]; shield: number }): FigureEffect[] {
  const out: FigureEffect[] = [];
  for (const id of FIGURE_STATUS_ORDER) {
    if (unit.statuses.includes(id)) out.push(EFFECTS[id]);
  }
  if (unit.shield > 0) out.push(EFFECTS.shield);
  return out;
}

export interface EffectParticle {
  dx: number;
  dy: number;
  size: number;
  alpha: number;
  color: string;
}

/** Kleiner deterministischer Seed, damit jede Einheit eigene Partikelbahnen hat. */
function seedOf(uid: string): number {
  let seed = 7;
  for (let i = 0; i < uid.length; i++) seed = (seed * 31 + uid.charCodeAt(i)) % 997;
  return seed;
}

/**
 * Pixelpartikel eines Effekts relativ zum Fußpunkt. `reduced` friert die
 * Bahnen ein, lässt die Partikel aber sichtbar; die Anzeige ist dauerhaft und
 * nicht an ein einzelnes Trefferereignis gebunden.
 */
export function effectParticles(
  id: FigureEffectId,
  uid: string,
  time: number,
  width: number,
  height: number,
  reduced: boolean,
): EffectParticle[] {
  const effect = EFFECTS[id];
  const seed = seedOf(uid);
  const t = reduced ? 0 : time;
  const particles: EffectParticle[] = [];

  for (let i = 0; i < effect.count; i++) {
    if (id === 'frost') {
      const life = (t / 2400 + i / effect.count + seed * 0.011) % 1;
      const side = i % 2 === 0 ? -1 : 1;
      particles.push({
        dx: side * width * (0.12 + 0.3 * ((i * 0.37 + seed * 0.003) % 1)),
        dy: -height * (0.12 + life * 0.82),
        size: i % 3 === 0 ? 4 : 2,
        alpha: 0.45 + 0.35 * (1 - life),
        color: effect.particle,
      });
    } else if (id === 'burn') {
      const life = (t / 1500 + i / effect.count + seed * 0.017) % 1;
      particles.push({
        dx: Math.sin(i * 1.9 + t / 320) * width * 0.28,
        dy: -height * (0.2 + life * 0.85),
        size: i % 3 === 0 ? 4 : 2,
        alpha: 0.7 * (1 - life * 0.85),
        color: effect.particle,
      });
    } else if (id === 'poison') {
      const life = (t / 2800 + i / effect.count + seed * 0.013) % 1;
      particles.push({
        dx: Math.sin(i * 2.3 + t / 800) * width * 0.25,
        dy: -height * (0.15 + life * 0.65),
        size: i % 2 === 0 ? 4 : 2,
        alpha: 0.55 * (1 - life * 0.55),
        color: effect.particle,
      });
    } else {
      const angle = (i / effect.count) * TAU + t / 1200;
      const wave = reduced ? 0.55 : 0.45 + 0.25 * (0.5 + 0.5 * Math.sin(t / 260 + i * 1.4));
      particles.push({
        dx: Math.cos(angle) * width * 0.42,
        dy: -height * SHIELD_DOME.cy + Math.sin(angle) * height * 0.28,
        size: i % 2 === 0 ? 4 : 2,
        alpha: wave,
        color: effect.particle,
      });
    }
  }

  return particles;
}
