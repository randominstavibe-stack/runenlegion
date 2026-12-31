import { CLASSES } from '../data/classes';
import { CORES } from '../data/relics';
import { relicValue } from './stats';
import { rarityRank } from '../types';
import type { ClassId, CoreDef, Rarity, RunState } from '../types';
import type { Rng } from '../rng';
import { weightedPick } from '../rng';
import { rollRarity } from './rewards';

/**
 * 3×3-Beschwörungsautomat.
 * Gewinnlinien: 3 horizontal, 3 vertikal, 2 diagonal.
 * Symbolwahrscheinlichkeiten werden ausschließlich hier zentral berechnet.
 */

export const GRID_SIZE = 3;
export const BASE_SPIN_COST = 12;
export const WILD = 'wild' as const;
export type SlotSymbol = ClassId | typeof WILD;

/**
 * Der Automat ist die einzige Quelle aller sieben Seltenheiten. Die
 * Seltenheit einer Gewinnlinie bestimmt Level und angestrebte Stufe der
 * beschworenen Einheit; die Stufe wird zusätzlich durch das Gebiet gedeckelt,
 * damit ein früher Glücksfall die Entwicklung nicht überspringt.
 */
const TIER_BY_RARITY: Record<Rarity, number> = {
  common: 1,
  uncommon: 1,
  rare: 2,
  epic: 2,
  legendary: 3,
  mythic: 3,
  mystic: 4,
};

/**
 * Stufen-Obergrenze je Gebiet. Sie verhindert, dass ein früher Glücksfall
 * (etwa Mystisch in Gebiet I) die Entwicklung überspringt: Der Automat
 * beschwört in Gebiet I höchstens Stufe 2, in Gebiet II höchstens Stufe 3 und
 * erst in Gebiet III die volle Stufe 4. Seltenheit und Level bleiben
 * unverändert – ein Mystisch bleibt auch früh die stärkste Beschwörung.
 */
export const AUTOMATON_TIER_CAP: Record<number, number> = { 1: 2, 2: 3, 3: 4 };

export function automatonTierCap(regionId = 3): number {
  return AUTOMATON_TIER_CAP[regionId] ?? 4;
}

export function automatonUnitStats(
  rarity: Rarity,
  regionId = 3,
): { tier: number; level: number } {
  return {
    tier: Math.min(TIER_BY_RARITY[rarity], automatonTierCap(regionId)),
    level: Math.min(15, 1 + rarityRank(rarity) * 2),
  };
}

export interface Payline {
  index: number;
  name: string;
  cells: [number, number][];
}

export const PAYLINES: Payline[] = [
  { index: 0, name: 'Obere Reihe', cells: [[0, 0], [0, 1], [0, 2]] },
  { index: 1, name: 'Mittlere Reihe', cells: [[1, 0], [1, 1], [1, 2]] },
  { index: 2, name: 'Untere Reihe', cells: [[2, 0], [2, 1], [2, 2]] },
  { index: 3, name: 'Linke Spalte', cells: [[0, 0], [1, 0], [2, 0]] },
  { index: 4, name: 'Mittlere Spalte', cells: [[0, 1], [1, 1], [2, 1]] },
  { index: 5, name: 'Rechte Spalte', cells: [[0, 2], [1, 2], [2, 2]] },
  { index: 6, name: 'Diagonale ↘', cells: [[0, 0], [1, 1], [2, 2]] },
  { index: 7, name: 'Diagonale ↙', cells: [[0, 2], [1, 1], [2, 0]] },
];

export interface SpinCostInfo {
  base: number;
  final: number;
  relicMult: number;
}

export function spinCost(run: Pick<RunState, 'relicIds' | 'coreIds'>): SpinCostInfo {
  const relicMult = 1 + relicValue(run.relicIds, 'spinCostMult');
  return { base: BASE_SPIN_COST, final: Math.round(BASE_SPIN_COST * relicMult), relicMult };
}

export interface SymbolWeight {
  symbol: SlotSymbol;
  weight: number;
}

/** Baut die Symbolgewichte aus Klassenstammdaten + Core-Effekten. */
export function symbolWeights(coreIds: string[]): SymbolWeight[] {
  const entries: SymbolWeight[] = (Object.keys(CLASSES) as ClassId[]).map((id) => ({
    symbol: id,
    weight: CLASSES[id].symbolWeight,
  }));
  for (const coreId of coreIds) {
    const core = CORES[coreId];
    if (!core) continue;
    const effect = core.effect;
    switch (effect.kind) {
      case 'weights': {
        for (const e of entries) {
          const cls = CLASSES[e.symbol as ClassId];
          const rare = cls.rarity === 'rare' || cls.rarity === 'epic';
          if ((effect.tier === 'high' && rare) || (effect.tier === 'low' && !rare)) {
            e.weight *= effect.multiplier;
          }
        }
        break;
      }
      case 'classFocus': {
        const e = entries.find((x) => x.symbol === effect.classId);
        if (e) e.weight *= effect.multiplier;
        break;
      }
      case 'wild': {
        entries.push({ symbol: WILD, weight: effect.weight });
        break;
      }
      default:
        break;
    }
  }
  return entries;
}

export interface EvaluatedLine {
  index: number;
  name: string;
  classId: ClassId;
  cells: [number, number][];
  wilds: number;
}

export interface SpinLine extends EvaluatedLine {
  rarity: Rarity;
}

export interface SpinOutcome {
  grid: SlotSymbol[][];
  lines: SpinLine[];
  cost: number;
  refund: number;
  /** Schicksalswürfel: automatische Neudrehung einer Walze */
  rerolled: boolean;
  /** Anzahl je Klasse und Seltenheit (inkl. Doppelbeschwörung) */
  summons: {
    classId: ClassId;
    count: number;
    tier: number;
    level: number;
    rarity: Rarity;
    bonusAbsorb: number;
  }[];
}

export function rollGrid(rng: Rng, weights: SymbolWeight[]): SlotSymbol[][] {
  const grid: SlotSymbol[][] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const row: SlotSymbol[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      row.push(weightedPick(rng, weights.map((w) => ({ item: w.symbol, weight: w.weight }))));
    }
    grid.push(row);
  }
  return grid;
}

/** Wertet alle acht Linien aus (Wildcards ersetzen fehlende Symbole). */
export function evaluateLines(grid: SlotSymbol[][]): EvaluatedLine[] {
  const lines: EvaluatedLine[] = [];
  for (const line of PAYLINES) {
    const symbols = line.cells.map(([r, c]) => grid[r][c]);
    const wilds = symbols.filter((s) => s === WILD).length;
    const nonWild = symbols.filter((s) => s !== WILD) as ClassId[];
    const unique = Array.from(new Set(nonWild));
    if (unique.length === 0) {
      // Drei Wildcards: stärkste verfügbare Klasse (höchstes Symbolgewicht)
      const best = (Object.keys(CLASSES) as ClassId[]).reduce((a, b) =>
        CLASSES[a].symbolWeight >= CLASSES[b].symbolWeight ? a : b,
      );
      lines.push({ index: line.index, name: line.name, classId: best, cells: line.cells, wilds });
      continue;
    }
    if (unique.length === 1) {
      lines.push({
        index: line.index,
        name: line.name,
        classId: unique[0],
        cells: line.cells,
        wilds,
      });
    }
  }
  return lines;
}

function coreOf(coreIds: string[], kind: CoreDef['effect']['kind']): CoreDef | undefined {
  return coreIds.map((id) => CORES[id]).find((c) => c && c.effect.kind === kind);
}

export function resolveSpin(
  rng: Rng,
  run: Pick<RunState, 'coreIds' | 'relicIds' | 'regionId'>,
): SpinOutcome {
  const weights = symbolWeights(run.coreIds);
  const grid = rollGrid(rng, weights);
  let lines = evaluateLines(grid);
  let rerolled = false;

  // Schicksalswürfel: bei einem Fehlschlag wird eine Walze automatisch neu gedreht.
  const dice = coreOf(run.coreIds, 'reelReroll');
  if (lines.length === 0 && dice && dice.effect.kind === 'reelReroll') {
    const column = rng.int(GRID_SIZE);
    for (let r = 0; r < GRID_SIZE; r++) {
      grid[r][column] = weightedPick(rng, weights.map((w) => ({ item: w.symbol, weight: w.weight })));
    }
    lines = evaluateLines(grid);
    rerolled = true;
  }

  const cost = spinCost(run).final;

  let refund = 0;
  if (lines.length === 0) {
    const luck = coreOf(run.coreIds, 'badLuckRefund');
    if (luck && luck.effect.kind === 'badLuckRefund') {
      refund = Math.floor(cost * luck.effect.fraction);
    }
  }

  const doubleCore = coreOf(run.coreIds, 'duplicateLine');
  const extraPerDuplicate =
    doubleCore && doubleCore.effect.kind === 'duplicateLine' ? doubleCore.effect.extra : 0;
  const relicAbsorb = Math.max(0, Math.round(relicValue(run.relicIds, 'extraAbsorbPoints')));

  // Jede Gewinnlinie würfelt ihre eigene Seltenheit. Gleiche Klasse mit
  // unterschiedlicher Seltenheit bleibt getrennt, damit Stufe und Level zur
  // Seltenheit passen.
  const rolled: SpinLine[] = lines.map((line) => ({ ...line, rarity: rollRarity(rng) }));

  const bySummon = new Map<string, { classId: ClassId; rarity: Rarity; count: number; wilds: number }>();
  for (const line of rolled) {
    const key = `${line.classId}:${line.rarity}`;
    const entry = bySummon.get(key) ?? { classId: line.classId, rarity: line.rarity, count: 0, wilds: 0 };
    entry.count += 1;
    entry.wilds += line.wilds;
    bySummon.set(key, entry);
  }

  const summons = Array.from(bySummon.values()).map((entry) => {
    let count = entry.count;
    if (entry.count > 1 && extraPerDuplicate > 0) {
      count += extraPerDuplicate * (entry.count - 1);
    }
    const stats = automatonUnitStats(entry.rarity, run.regionId);
    // Drei Wildcards beschwören mindestens eine Einheit der zweiten Stufe.
    const tier = Math.max(stats.tier, entry.wilds >= 3 ? 2 : 1);
    return {
      classId: entry.classId,
      count,
      tier,
      level: stats.level,
      rarity: entry.rarity,
      bonusAbsorb: relicAbsorb,
    };
  });

  return { grid, lines: rolled, cost, refund, rerolled, summons };
}

/** Nur für UI/Tests: prüft, ob eine Linie gewinnt. */
export function lineWins(symbols: SlotSymbol[]): boolean {
  const nonWild = symbols.filter((s) => s !== WILD);
  return nonWild.length === 0 || new Set(nonWild).size === 1;
}
