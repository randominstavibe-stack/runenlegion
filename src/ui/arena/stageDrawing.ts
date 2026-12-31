/**
 * Bühnen der Ultimate-Inszenierungen.
 *
 * Die 15 neuen Bühnen liegen als Pixel-Frame-Rezepte in `classFx/`; hier
 * bleiben das Budget, die Kantenkorrektur und der Altzeichner für Magier T3
 * (`mage_spacefold`). Der übrige Arena-Code kennt nur `drawStageFx`. Die
 * Zeichner lesen ausschließlich die FX-Daten (`ArenaFx`), die VFX-Beschreibung
 * (`VfxSpec`), den normierten Fortschritt `t` und den expliziten
 * Tönungskontext – sie verändern keinen Kampfzustand. Gezeichnet werden die
 * Bühnen hinter den Figuren (siehe `drawUltimateFx`).
 */
import { ARENA_HEIGHT, ARENA_WIDTH } from '../../game/systems/arena';
import { STAGE_META, type StageId } from '../../game/data/stages';
import type { VfxSpec } from '../../game/types';
import { drawMageT3UltStage } from './mageT3Fx';
import { drawClassUltStage } from './classFx';
import type { ArenaFx } from './timeline';

/** Blendet die letzte Bühnenphase linear aus: 1 bis `from`, dann 0 über `span`. */
function stageFade(t: number, from: number, span: number) {
  return Math.max(0, 1 - Math.max(0, t - from) / span);
}

/** Expliziter Tönungskontext einer Bühne; kein Modulzustand, kein Leak. */
interface StageTintContext {
  reduced: boolean;
  budget: number;
}

/**
 * Vollflächige Tönung. Sie reicht weit über die Arena hinaus, damit auch eine
 * gestauchte oder eingerückte Bühne vollständig gedeckt ist. Bei reduzierter
 * Bewegung wird die Tönung fast vollständig zurückgenommen; die Bühne bleibt
 * als ruhige Grafik lesbar, ohne das Feld abzudunkeln.
 */
function stageTint(
  ctx: CanvasRenderingContext2D,
  color: string,
  alpha: number,
  tint: StageTintContext,
) {
  ctx.save();
  ctx.globalAlpha = alpha * (tint.reduced ? 0.15 : 1) * tint.budget;
  ctx.fillStyle = color;
  ctx.fillRect(-3000, -3000, 7000, 7000);
  ctx.restore();
}

/**
 * Magier T3 – Ereignishorizont: Ein schwarzes Loch öffnet sich am Ziel,
 * Akkretionsscheibe und Trümmer kreisen, dann Kollaps, Schockwelle und
 * Verdampfen. Der Zeichner liegt im Pixel-Frame-Stil in `mageT3Fx.ts`.
 */
function drawSpacefoldStage(ctx: CanvasRenderingContext2D, fx: ArenaFx, _spec: VfxSpec, t: number) {
  drawMageT3UltStage(ctx, fx, t);
}

/**
 * Zeichnet eine Bühne: zuerst das Pixel-Frame-Rezept der Klasse, sonst den
 * einzigen Altzeichner (Magier T3). Der Blutring behält seine vollflächige
 * Tönung (Budgetprüfung).
 */
function paintStage(
  id: StageId,
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  spec: VfxSpec,
  t: number,
  tint: StageTintContext,
  artScale = 1,
  reducedMotion = false,
) {
  if (id === 'berserker_bloodring') {
    stageTint(ctx, '#0b0306', stageFade(t, 0.78, 0.22) * 0.3, tint);
  }
  if (drawClassUltStage(ctx, fx, t, id, artScale)) return;
  if (id !== 'mage_spacefold') return;
  // Altzeichner: reduzierte Bewegung nimmt 45 % weg, überlappende Bühnen
  // drosselt dasselbe Kunstbudget. Der Zeichner nutzt `blitPixelFrame` und
  // beachtet `globalAlpha`; die KlasseFX-Rezepte kehren oben zurück.
  ctx.save();
  ctx.globalAlpha *= (reducedMotion ? 0.55 : 1) * artScale;
  drawSpacefoldStage(ctx, fx, spec, t);
  ctx.restore();
}

/** Alpha eines einzelnen Bühnenblitzes bei voller Stärke. */
export const STAGE_FLASH_BASE_ALPHA = 0.1;
/** Harte Obergrenze für alle gleichzeitig aktiven Bühnenblitze. */
export const STAGE_FLASH_BUDGET = 0.14;
/** Größte Vollflächen-Tönung einer einzelnen Bühne (Nachtthron/Blutring). */
export const STAGE_TINT_MAX_ALPHA = 0.34;
/** Gemeinsames Budget für alle gleichzeitig aktiven Bühnen-Tönungen. */
export const STAGE_TINT_BUDGET = 0.34;
/** Kleinster Kunstanteil einer älteren überlappenden Bühne. */
export const STAGE_ART_MIN_SCALE = 0.24;
/** Anteil, den alle älteren Bühnen zusammen höchstens erhalten, solange der
 * Mindestwert nicht greift (bis einschließlich 5 aktive Bühnen). */
export const STAGE_ART_SHARE = 1.2;

/**
 * Kunstbudget überlappender Bühnen. Die primäre (neueste) Bühne behält ihre
 * volle Deckkraft und damit ihr volles Leuchten. Die älteren Bühnen teilen
 * sich einen festen Anteil, damit sich ihre hellen Flächen nicht zu einer
 * weißen Wand addieren. Eine einzelne Bühne bleibt unverändert bei 1.
 */
export function stageArtScales(active: number): [number, number] {
  const count = Math.max(0, Math.floor(active));
  if (count <= 1) return [1, 1];
  return [1, Math.max(STAGE_ART_MIN_SCALE, STAGE_ART_SHARE / count)];
}

/**
 * Verteilt ein Budget auf die primäre und alle älteren Bühnen. Die primäre
 * erhält doppelt so viel; die gewichtete Summe bleibt im Budget. `baseAlpha`
 * ist die Alpha eines einzelnen Effekts bei voller Stärke.
 */
function budgetScales(active: number, budget: number, baseAlpha: number): [number, number] {
  const count = Math.max(0, Math.floor(active));
  if (count <= 1) return [1, 1];
  const perStage = budget / (baseAlpha * (count + 1));
  return [Math.min(1, perStage * 2), Math.min(1, perStage)];
}

/** Priorisierte Blitzbudgets inklusive der stärkeren Nicht-Bühnen-Auftakte. */
export function stageFlashScales(
  active: number,
  baseAlpha = STAGE_FLASH_BASE_ALPHA,
): [number, number] {
  return budgetScales(active, STAGE_FLASH_BUDGET, baseAlpha);
}

/** Priorisierte Tönungsbudgets überlappender Bühnen. */
export function stageTintScales(active: number): [number, number] {
  return budgetScales(active, STAGE_TINT_BUDGET, STAGE_TINT_MAX_ALPHA);
}

/**
 * Ältere überlappende Bühnen laufen 25 % schneller aus, damit mehrere
 * Ultimaten die Bühne nicht deutlich länger als eine Einzelbühne belegen.
 */
export const STAGE_OVERLAP_TIME_SCALE = 1.25;

export function stageTimeScale(overlapping: boolean, primary: boolean): number {
  return overlapping && !primary ? STAGE_OVERLAP_TIME_SCALE : 1;
}

export interface StageRenderOptions {
  reducedMotion?: boolean;
  /** 0..1 – globales Blitzbudget, vom Renderer aus der Zahl aktiver Bühnen berechnet. */
  flashScale?: number;
  /** 0..1 – globales Tönungsbudget bei überlappenden Bühnen. */
  tintScale?: number;
  /** >1 lässt ältere überlappende Bühnen schneller auslaufen. */
  screenTimeScale?: number;
  /** 0..1 – Kunstbudget der Bühne (1 bei der einzelnen oder primären Bühne). */
  artScale?: number;
}

/** Normalisierter Zeitpunkt der statischen Bühne bei reduzierter Bewegung. */
const REDUCED_STAGE_T = 0.5;

/** Schaltet die Bühne über die Stage-ID, nicht über die Klasse. */
export function drawStageFx(
  ctx: CanvasRenderingContext2D,
  fx: ArenaFx,
  spec: VfxSpec,
  fxOnly: boolean,
  options: StageRenderOptions = {},
) {
  const stage = spec.stage;
  if (!stage) return;
  const reducedMotion = options.reducedMotion ?? false;
  const flashScale = Math.max(0, Math.min(1, options.flashScale ?? 1));
  const tintScale = Math.max(0, Math.min(1, options.tintScale ?? 1));
  const screenTimeScale = Math.max(0.5, options.screenTimeScale ?? 1);
  const artScale = Math.max(0, Math.min(1, options.artScale ?? 1));
  // Bei reduzierter Bewegung steht die Bühne still; die Flashphase wird nicht
  // durchlaufen. Das ist bewusst kein eingefrorener erster Frame, sondern ein
  // lesbarer Mittelpunkt der Komposition.
  const t = reducedMotion
    ? REDUCED_STAGE_T
    : Math.min(1, (fx.age * screenTimeScale) / stage.duration);
  if (!fxOnly && !reducedMotion) {
    ctx.save();
    ctx.globalAlpha = STAGE_FLASH_BASE_ALPHA * Math.max(0, 1 - t * 5) * flashScale;
    ctx.fillStyle = spec.accent ?? '#ffffff';
    ctx.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
    ctx.restore();
  }
  const tint: StageTintContext = { reduced: reducedMotion, budget: tintScale };
  if (Object.prototype.hasOwnProperty.call(STAGE_META, stage.id)) {
    const id = stage.id as StageId;
    const meta = STAGE_META[id];
    const casterAnchored = stage.anchor === 'caster';
    // Frontgebundene Bühnen richten sich nach der Gegnerseite; ein
    // verbündetes erstes Ziel darf weder Boden noch Kantenkorrektur bestimmen.
    const frontAimed = stage.aim === 'front';
    const aimY = frontAimed ? fx.y : (fx.toY ?? fx.y);
    // Feldbühnen stehen zwischen den Reihen: ihr Boden liegt auf halbem Weg
    // zwischen Wirker und Ziel, sonst schweben Requisiten über dem Kampf.
    const baseY =
      !casterAnchored && Math.abs(aimY - fx.y) > 16 ? fx.y + (aimY - fx.y) * 0.5 : fx.y;
    const staged = { ...fx, y: baseY };
    const gy = baseY + 2;
    const paint = (centerX: number, originX: number, sx: number) => {
      ctx.save();
      ctx.translate(centerX, gy);
      ctx.scale(sx, 1);
      ctx.translate(-originX, -gy);
      paintStage(id, ctx, staged, spec, t, tint, artScale, reducedMotion);
      ctx.restore();
    };

    if (casterAnchored) {
      // Wirkergebundene Bühnen bleiben über der Figur und werden nur so weit
      // um sie gestaucht, dass die Requisiten nicht aus dem Bild laufen.
      const sx = Math.max(
        0.45,
        Math.min(1, (Math.min(fx.x, ARENA_WIDTH - fx.x) - 8) / Math.max(1, meta.half)),
      );
      paint(fx.x, fx.x, sx);
    } else if (frontAimed) {
      // Frontgebundene Bühnen klammern ihre Breite selbst; die Kantenkorrektur
      // würde sie am rechten Rand hinter den Wirker ziehen.
      paintStage(id, ctx, staged, spec, t, tint, artScale, reducedMotion);
    } else {
      const aimX = fx.toX ?? fx.x;
      const near = Math.abs(aimX - fx.x) < 140;
      if (!near) {
        paintStage(id, ctx, staged, spec, t, tint, artScale, reducedMotion);
      } else {
        // Zielnahe Feldbühnen werden um ihren Mittelpunkt eingerückt, damit die
        // Inszenierung an der Kante nicht abgeschnitten wird.
        const oldCX = (fx.x + aimX) / 2;
        const newCX = Math.max(meta.half + 10, Math.min(ARENA_WIDTH - meta.half - 10, oldCX));
        const sx = Math.max(
          0.55,
          Math.min(1, (Math.min(newCX, ARENA_WIDTH - newCX) - 20) / Math.max(1, meta.half)),
        );
        paint(newCX, oldCX, sx);
      }
    }
  }
}
