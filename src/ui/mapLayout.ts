import type { MapNode } from '../game/types';

/**
 * Ein Eigentümer für die Karten-Geometrie. Die Desktop-Karte ist ein
 * 900-px-Band (Etappe nach rechts, Spur nach unten). Passt das Band nicht in
 * den Container, wird es entweder maßstäblich verkleinert (`fit`) oder – wenn
 * selbst das zu klein würde – als senkrechte Route gelegt (`stacked`).
 */

export const BOARD_WIDTH = 900;
export const BOARD_HEIGHT = 380;
/** Kantenlänge eines Knotens in der gestapelten Route; die CSS liest sie
 *  über `--map-node` vom Brett, damit Zahl und Darstellung nicht auseinander
 *  laufen. */
export const STACKED_NODE = 46;
/** Reihenabstand der gestapelten Route (Knoten + Beschriftung + Luft). */
export const STACKED_ROW = 58;
export const STACKED_PAD = 40;
const LANE_Y = [18, 50, 82];
const LANE_X = [22, 50, 78];
/** Ab hier wird nicht mehr verkleinert, sondern senkrecht gelegt. */
const FIT_MIN_WIDTH = 720;
/**
 * Oberhalb dieser Breite bleibt die Karte die Desktop-Karte. Unterhalb wird
 * sie auf Desktop-Fenstern verkleinert, statt waagerecht zu scrollen.
 */
export const DESKTOP_MIN_WIDTH = 1021;

export type MapMode = 'wide' | 'fit' | 'stacked';

export function mapModeFor(width: number): MapMode {
  if (width >= BOARD_WIDTH) return 'wide';
  if (width >= FIT_MIN_WIDTH) return 'fit';
  return 'stacked';
}

/** Der Desktop-Bereich bleibt waagerecht; unter 75 % wird die Route gestapelt. */
export function layoutMode(width: number, desktop: boolean): MapMode {
  if (width >= BOARD_WIDTH) return 'wide';
  if (desktop && width >= BOARD_WIDTH * 0.75) return 'fit';
  return mapModeFor(width);
}

/** Maßstab, mit dem das 900-px-Band in den Container passt (0.75–1). */
export function fitScale(width: number): number {
  return Math.min(1, Math.max(0.75, width / BOARD_WIDTH));
}

/** Höhe des Bretts; gestapelt wächst es mit der Etappenzahl. */
export function boardHeight(columns: number, mode: MapMode): number {
  return mode === 'stacked' ? STACKED_ROW * columns + STACKED_PAD : BOARD_HEIGHT;
}

/** Position eines Knotens in Prozent des Bretts. */
export function positionOf(node: MapNode, columns: number, mode: MapMode): { left: number; top: number } {
  const steps = Math.max(1, columns - 1);
  if (mode !== 'stacked') {
    return {
      left: 4 + (node.depth / steps) * 92,
      top: node.type === 'boss' ? 50 : LANE_Y[node.lane] ?? 50,
    };
  }
  return {
    left: node.type === 'boss' ? 50 : LANE_X[node.lane] ?? 50,
    top: 7 + (node.depth / steps) * 86,
  };
}
