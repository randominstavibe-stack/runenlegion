import { RARITY, normalizeRarity, rarityRank, type Rarity } from '../game/types';

/** Ab Episch zählt eine Gewinnlinie als High-Win. */
export const HIGH_WIN_RANK = rarityRank('epic');
const MAX_MACHINE_PARTICLES = 40;

export interface SlotWinEffect {
  highWin: boolean;
  /** 1 = Episch, 2 = Legendär, 3 = Mythisch, 4 = Mystisch. */
  highLevel: number;
  highLineCount: number;
  topHighRarity: Rarity | null;
  /** Höchste Farbe zuerst, danach die nächsthöheren High-Farben; immer drei Einträge. */
  auraColors: [string, string, string] | null;
  particleCount: number;
}

/**
 * Bündelt die visuelle Staffelung eines Drehs. Grundlage sind ausschließlich
 * echte Gewinnlinien; mehrere High-Lines verstärken die Aura zusätzlich zur
 * höchsten Seltenheit.
 */
export function slotWinEffect(lines: readonly { rarity?: Rarity }[]): SlotWinEffect {
  const highLines = lines
    .map((line) => normalizeRarity(line.rarity))
    .filter((rarity) => rarityRank(rarity) >= HIGH_WIN_RANK);

  if (highLines.length === 0) {
    return {
      highWin: false,
      highLevel: 0,
      highLineCount: 0,
      topHighRarity: null,
      auraColors: null,
      particleCount: 0,
    };
  }

  const topHighRarity = highLines.reduce((top, rarity) =>
    rarityRank(rarity) > rarityRank(top) ? rarity : top,
  );
  const highLevel = rarityRank(topHighRarity) - HIGH_WIN_RANK + 1;
  const topColor = RARITY[topHighRarity].color;
  // Die Aura mischt die höchsten beteiligten Seltenheiten, nicht die zufällige
  // Reihenfolge der Gewinnlinien: Mystisch vor Mythisch vor Legendär usw.
  const uniqueRarities = Array.from(new Set(highLines)).sort(
    (a, b) => rarityRank(b) - rarityRank(a),
  );
  const orderedRarities = [
    topHighRarity,
    ...uniqueRarities.filter((rarity) => rarity !== topHighRarity),
  ];
  const auraColors: string[] = orderedRarities
    .slice(0, 3)
    .map((rarity) => RARITY[rarity].color);
  while (auraColors.length < 3) auraColors.push(topColor);

  // Ab der zweiten High-Line wächst die Partikelzahl zusätzlich. Dadurch
  // bleibt der Einzelwert von Mystisch bei 30, während vier gleichzeitige
  // High-Lines sichtbar mehr Partikel erhalten (bis zum neuen Cap von 40).
  const multiLineBonus = Math.max(0, highLines.length - 1) * 4;

  return {
    highWin: true,
    highLevel,
    highLineCount: highLines.length,
    topHighRarity,
    auraColors: [auraColors[0], auraColors[1], auraColors[2]],
    particleCount: Math.min(
      MAX_MACHINE_PARTICLES,
      12 + highLevel * 4 + highLines.length * 2 + multiLineBonus,
    ),
  };
}
