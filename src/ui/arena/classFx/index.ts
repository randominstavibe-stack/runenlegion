/**
 * Pixel-Frame-Effekte der T3- und T4-Fähigkeiten aller Klassen.
 *
 * Jede Klasse liefert ein eigenes Rezeptmodul mit Wirken (`cast`), Einschlag
 * (`impact`) und Ultimate-Bühne (`stages`). Der Index bündelt sie und stellt
 * die Haken für Renderer und Bühnen bereit. Die Magier-T3-Fähigkeiten liegen
 * weiterhin in `mageT3Fx.ts`; `mage_spacefold` bleibt als Altbühne erhalten.
 */
import type { ArenaFx } from '../timeline';
import { warriorFx } from './warrior';
import { mage4Fx } from './mage4';
import { assassinFx } from './assassin';
import { rangerFx } from './ranger';
import { berserkerFx } from './berserker';
import { paladinFx } from './paladin';
import { healerFx } from './healer';
import { summonerFx } from './summoner';

export type FxRecipe = (ctx: CanvasRenderingContext2D, fx: ArenaFx) => void;
export type StageRecipe = (ctx: CanvasRenderingContext2D, fx: ArenaFx, t: number) => void;

export interface ClassRecipes {
  cast: Record<string, FxRecipe>;
  impact: Record<string, FxRecipe>;
  stages: Record<string, StageRecipe>;
}

const MODULES: readonly ClassRecipes[] = [
  warriorFx,
  mage4Fx,
  assassinFx,
  rangerFx,
  berserkerFx,
  paladinFx,
  healerFx,
  summonerFx,
];

const CAST: Record<string, FxRecipe> = {};
const IMPACT: Record<string, FxRecipe> = {};
const STAGES: Record<string, StageRecipe> = {};
for (const mod of MODULES) {
  Object.assign(CAST, mod.cast);
  Object.assign(IMPACT, mod.impact);
  Object.assign(STAGES, mod.stages);
}

const has = (map: Record<string, unknown>, key: string | undefined): boolean =>
  key !== undefined && Object.prototype.hasOwnProperty.call(map, key);

/** Wirken/Zauber (auch Segnungen): zeichnet das Rezept, wenn die Fähigkeit eines hat. */
export function drawClassCast(ctx: CanvasRenderingContext2D, fx: ArenaFx): boolean {
  if (!has(CAST, fx.abilityId)) return false;
  if (fx.age < 0) return true;
  CAST[fx.abilityId as string](ctx, fx);
  return true;
}

/**
 * Sichtbare Lebensdauer der Pixel-Einschläge in ms: der erste ms-Wert, ab dem
 * das Rezept dauerhaft kein Pixel mehr zeichnet (gemessen inklusive `grand`,
 * Partikel- und Mehrfachklingen-Varianten an der Referenzposition und an den
 * Arena-Rändern, inklusive später Nachzügler nach kurzen Lücken). Ab hier
 * darf ein Einschlag nicht mehr ins Leuchtbudget zählen.
 */
const IMPACT_LIFE_MS: Record<string, number> = {
  a3_garrote: 778,
  a3_mirror: 781,
  a3_umbra: 859,
  a4_crown: 1001,
  a4_execution: 917,
  a4_phantom: 921,
  a4_void: 1045,
  b3_bloodwhirl: 792,
  b3_laststand: 798,
  b3_skullsplitter: 798,
  b4_annihilate: 977,
  b4_demonform: 1047,
  b4_hellgate: 1047,
  b4_rampage: 921,
  h3_lifeline: 818,
  h3_sunburst: 858,
  h3_wellspring: 495,
  h4_dawnbreak: 997,
  h4_halo: 857,
  h4_judgment: 997,
  h4_mercy: 997,
  m4_astral: 857,
  m4_blackhole: 1011,
  m4_meteorfall: 1117,
  m4_supernova: 994,
  p3_lance: 818,
  p3_sunwall: 858,
  p3_verdict: 858,
  p4_aegis: 997,
  p4_condemn: 998,
  p4_radiant: 997,
  p4_seraph: 1117,
  r3_hunt: 817,
  r3_raptor: 815,
  r3_thornfall: 857,
  r4_leafstorm: 996,
  r4_primal: 818,
  r4_sunarrow: 947,
  r4_worldtree: 946,
  s3_gravebind: 760,
  s3_ossuary: 755,
  s3_soulconduit: 816,
  s4_darkritual: 955,
  s4_legiongate: 1046,
  s4_plaguelance: 947,
  s4_soulharvest: 974,
  w3_bladerift: 861,
  w3_ironvow: 755,
  w3_runebreaker: 858,
  w4_aegis: 997,
  w4_champion: 745,
  w4_judgment: 998,
  w4_sunfall: 1117,
};

/** Sichtbare Dauer eines Pixel-Einschlags in ms (0, wenn kein Rezept existiert). */
export function impactLifeMs(abilityId: string | undefined): number {
  return IMPACT_LIFE_MS[abilityId ?? ''] ?? 0;
}

/** Kleinster Anteil, auf den ein Einschlag bei großer Überlappung gedimmt wird. */
export const IMPACT_DIM_MIN = 0.38;
/** Überlappungsrechteck: Ankerabstand bis hierhin gilt als überlappend. */
export const IMPACT_OVERLAP_X = 280;
export const IMPACT_OVERLAP_Y = 200;

/**
 * Leuchtanteil je Pixel-Einschlag innerhalb eines Überlappungsrechtecks. Ein
 * einzelner Einschlag bleibt voll (1). Ab zwei sinkt der Anteil mit der Zahl,
 * damit die Summe nicht linear weiterwächst und die Gegnerhälfte nicht weiß
 * läuft; die Hauptbühne bleibt davon unberührt.
 */
export function impactLightScale(active: number): number {
  const count = Math.max(0, Math.floor(active));
  if (count <= 1) return 1;
  return Math.max(IMPACT_DIM_MIN, 1 / (0.55 + 0.45 * count));
}

/**
 * Leuchtanteil je Pixel-Einschlag für eine ganze FX-Liste. Gezählt werden nur
 * Rezepte, die gerade sichtbar sind, und nur solche, deren Ankerabstand im
 * Überlappungsrechteck des eigenen liegt. Ein einsamer oder weit entfernter
 * Einschlag behält so seine volle Deckkraft; nur echte Überlappung teilt sich
 * das Licht.
 */
export function impactLightScales(fx: readonly ArenaFx[] | undefined): Map<string, number> {
  const active = (fx ?? []).filter(
    (f) => f.kind === 'impact' && f.age >= 0 && f.age < impactLifeMs(f.abilityId),
  );
  const scales = new Map<string, number>();
  for (const f of active) {
    let count = 0;
    for (const g of active) {
      if (Math.abs(f.x - g.x) <= IMPACT_OVERLAP_X && Math.abs(f.y - g.y) <= IMPACT_OVERLAP_Y) count++;
    }
    scales.set(f.id, impactLightScale(count));
  }
  return scales;
}

/**
 * Einschlag am Ziel: zeichnet das Rezept, wenn die Fähigkeit eines hat.
 * `scale` drosselt die Deckkraft, wenn sich Einschläge überlappen.
 */
export function drawClassImpact(ctx: CanvasRenderingContext2D, fx: ArenaFx, scale = 1): boolean {
  if (!has(IMPACT, fx.abilityId)) return false;
  if (fx.age < 0) return true;
  const k = Math.max(0, Math.min(1, scale));
  if (k < 1) {
    ctx.save();
    ctx.globalAlpha *= k;
    IMPACT[fx.abilityId as string](ctx, fx);
    ctx.restore();
  } else {
    IMPACT[fx.abilityId as string](ctx, fx);
  }
  return true;
}

/**
 * Ultimate-Bühne: zeichnet die Pixel-Frame-Bühne, wenn eine registriert ist.
 * `opacity` ist das Kunstbudget der Bühne (1 für die einzelne oder primäre Bühne).
 */
export function drawClassUltStage(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  t: number,
  stageId: string,
  opacity = 1,
): boolean {
  if (!has(STAGES, stageId)) return false;
  const k = Math.max(0, Math.min(1, opacity));
  ctx.save();
  ctx.globalAlpha *= k;
  STAGES[stageId](ctx, fx, t);
  ctx.restore();
  return true;
}

/** Alle registrierten Fähigkeits-IDs für Prüfungen und Übersichten. */
export function classFxRegistry(): { cast: string[]; impact: string[]; stages: string[] } {
  return {
    cast: Object.keys(CAST).sort(),
    impact: Object.keys(IMPACT).sort(),
    stages: Object.keys(STAGES).sort(),
  };
}
