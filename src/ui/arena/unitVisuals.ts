import type { ClassId } from '../../game/types';

/**
 * Reine Darstellungsgeometrie der Arena-Figuren.
 *
 * Diese Werte beeinflussen nur, wie groß eine Figur gezeichnet wird und wo
 * ihre Stufen-Pips liegen. Kampfwerte, Positionen und Aufstellungsraster
 * bleiben unverändert; die Klickfläche in der Aufstellung folgt der
 * gezeichneten Höhe.
 */

/**
 * Anzeigehöhen der vier Heldenstufen. Jede Stufe wächst um vier Arena-Pixel;
 * alle Werte liegen auf dem 2-px-Raster des Renderers.
 */
export const TIER_HEIGHTS = [90, 94, 98, 102] as const;

/** Bodenring: Teamring und Stufen-Pips teilen sich diese Ellipse. */
export const GROUND_RING = { rx: 0.4, ry: 0.14 } as const;

/** Innenring in Klassenfarbe, etwas kleiner als der Teamring. */
export const CLASS_RING = { rx: 0.3, ry: 0.105 } as const;

/** Ring beim Überfahren oder Auswählen einer Einheit. */
export const HOVER_RING = { rx: 0.46, ry: 0.16 } as const;

/** Gegner behalten ihre feste Anzeigehöhe, unabhängig von ihrer Seltenheit. */
export const ENEMY_HEIGHT = 76;

/** Bosse bleiben die größten Figuren der Arena. */
export const BOSS_HEIGHT = 128;

/** Minimale Sicht auf eine Einheit; View und Snapshot erfüllen sie. */
export interface DisplayUnit {
  side: 'player' | 'enemy';
  isBoss: boolean;
  tier: number;
  classId?: ClassId;
  /** Darstellungsgröße von Beschwörungen (1 = normale Gegnerhöhe). */
  scale?: number;
}

/**
 * Begrenzt eine Stufe auf 1–4. Unerwartete oder fehlende Werte fallen auf
 * Stufe 1 zurück, damit ein alter Spielstand nie eine NaN-Höhe erzeugt.
 */
export function displayTier(tier: number): number {
  const safe = Number.isFinite(tier) ? tier : 1;
  return Math.min(TIER_HEIGHTS.length, Math.max(1, Math.round(safe)));
}

/**
 * Höhe, in der eine Einheit gezeichnet wird. Der Fußpunkt bleibt `unit.y`;
 * nur die Figur wächst nach oben. Helden skalieren mit ihrer Stufe, Gegner
 * und Bosse nicht.
 */
export function unitDisplayHeight(unit: DisplayUnit): number {
  if (unit.isBoss) return BOSS_HEIGHT;
  // Beschwörungen ohne Klasse starten auf Heldenhöhe (verbündet) bzw.
  // Monsterhöhe (gegnerisch) und wachsen mit ihrer Darstellungsskala. So ist
  // ein Tier-2-Skelett sichtbar größer als das Tier-1-Skelett, und der
  // Tier-4-Dämon überragt seinen Beschwörer deutlich.
  if (!unit.classId) {
    const base = unit.side === 'player' ? TIER_HEIGHTS[0] : ENEMY_HEIGHT;
    return Math.round(base * (unit.scale ?? 1));
  }
  if (unit.side !== 'player') return Math.round(ENEMY_HEIGHT * (unit.scale ?? 1));
  return TIER_HEIGHTS[displayTier(unit.tier) - 1];
}

/**
 * Grundlinie für Schadenszahlen: vier Pixel unter der Kopfkante. Damit
 * wandern die Zahlen bei höheren Stufen mit, statt in den Helm zu ragen.
 */
export function damageLabelY(feetY: number, height: number): number {
  return feetY - Math.max(8, height - 4);
}

/**
 * Positionen der Stufen-Pips auf dem vorderen Bogen des Bodenrings.
 * `width` ist die Figurenbreite; die Rückgabe ist relativ zum Fußpunkt.
 * Ein einzelner Pip sitzt mittig vorn, mehrere laufen symmetrisch auseinander.
 */
export function tierPipSlots(
  width: number,
  count: number = TIER_HEIGHTS.length,
  outset = 0,
): { x: number; y: number }[] {
  const rx = width * GROUND_RING.rx;
  const ry = width * GROUND_RING.ry + outset;
  const start = Math.PI * 0.22;
  const end = Math.PI - start;
  const slots: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const angle = count === 1 ? Math.PI / 2 : start + ((end - start) * i) / (count - 1);
    slots.push({ x: Math.cos(angle) * rx, y: Math.sin(angle) * ry });
  }
  return slots;
}
