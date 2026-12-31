import type { ClassId } from '../../game/types';
import { ARENA_WIDTH } from '../../game/systems/arena';

/**
 * Kantenkorrektur für Ultimate-Inszenierungen.
 *
 * Die Ultimaten sind um den Wirker herum komponiert (Ringe am Boden, Ikone
 * über dem Kopf, teils Lichtsäulen). Steht der Wirker dicht an der Arena-Kante,
 * würde ein Teil der Inszenierung abgeschnitten. Statt sie einfach zu kappen,
 * wird sie ein paar Pixel zur Mitte gerückt und – nur so weit nötig –
 * gestaucht. Der Wirker bleibt dabei der Bezugspunkt: horizontal um sein x,
 * vertikal um den Boden. So bleibt die Inszenierung auf ihn bezogen; im
 * erreichbaren Aufstellungsbereich läuft nichts aus dem Bild.
 *
 * Ziele (z. B. einschlagende Kometen) werden über `ultimateAim` so
 * gegengerechnet, dass sie trotz der Stauchung exakt auf dem Gegner landen.
 */

/** Abstand, den die Inszenierung zur Arena-Kante einhält. */
export const ULT_EDGE_MARGIN = 2;
/** Wie weit die Effektmitte höchstens zum Wirker hin verschoben wird. */
export const ULT_MAX_SHIFT = 16;
/** Kleinster Maßstab, damit extreme Positionen nicht ins Degenerierte laufen. */
const MIN_SCALE = 0.6;

/**
 * Halbe Breite der Inszenierung je Klasse (breiteste gezeichnete Elemente,
 * inklusive der späten Partikel). Gemessen mit dem Renderer auf transparentem
 * Grund; bei Änderungen an den Zeichenfunktionen neu messen.
 */
export const ULT_HALF: Record<ClassId, number> = {
  warrior: 90,
  berserker: 96,
  paladin: 82,
  mage: 84,
  summoner: 82,
  assassin: 86,
  ranger: 88,
  healer: 84,
};

/**
 * Höchster Punkt je Klasse über dem Boden, in Pixeln. Gemessen am jeweils
 * obersten gezeichneten Element (Ikone, Klinge, Strahlenkranz).
 */
export const ULT_TOP: Record<ClassId, number> = {
  warrior: 187,
  berserker: 173,
  paladin: 158,
  mage: 190,
  summoner: 164,
  assassin: 154,
  ranger: 176,
  healer: 196,
};

export interface UltFit {
  /** x der Effektmitte – Wirker-x, an der Kante bis zu `ULT_MAX_SHIFT` eingerückt. */
  x: number;
  /** horizontaler Maßstab um den Wirker. */
  sx: number;
  /** vertikaler Maßstab um den Boden. */
  sy: number;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * Passt eine Ultimate-Inszenierung der Klasse in die Arena ein.
 *
 * @param cx      Wirker-x
 * @param gy      Boden-y des Wirkers
 * @param classId Klasse der Inszenierung (liefert `ULT_HALF` und `ULT_TOP`)
 */
export function fitUltimate(cx: number, gy: number, classId: ClassId): UltFit {
  const width = ARENA_WIDTH;
  const half = ULT_HALF[classId];
  const top = ULT_TOP[classId];
  // Erst ein kleines Stück einrücken, damit die Stauchung sanft bleibt; der
  // Wirker steht dann nur wenige Pixel neben der Effektmitte.
  const needRight = cx + half - (width - ULT_EDGE_MARGIN);
  const needLeft = ULT_EDGE_MARGIN - (cx - half);
  let dx = 0;
  if (needRight > 0) dx = -Math.min(ULT_MAX_SHIFT, needRight);
  else if (needLeft > 0) dx = Math.min(ULT_MAX_SHIFT, needLeft);

  const x = clamp(cx + dx, ULT_EDGE_MARGIN, width - ULT_EDGE_MARGIN);
  const avail = Math.max(0, Math.min(x - ULT_EDGE_MARGIN, width - ULT_EDGE_MARGIN - x));
  const sx = clamp(avail / Math.max(1, half), MIN_SCALE, 1);
  const sy = clamp((gy - ULT_EDGE_MARGIN) / Math.max(1, top), MIN_SCALE, 1);
  return { x, sx, sy };
}

/**
 * Rechnet einen Zielpunkt in den lokalen Effektraum zurück. Nach der
 * Transformation (`x' = fit.x + sx * (x - cx)`, `y' = gy + sy * (y - gy)`)
 * trifft er wieder exakt den übergebenen Punkt.
 */
export function ultimateAim(
  x: number,
  y: number,
  cx: number,
  gy: number,
  fit: UltFit,
): { x: number; y: number } {
  return { x: cx + (x - fit.x) / fit.sx, y: gy + (y - gy) / fit.sy };
}
