import type { ArenaUnitView } from './timeline';
import { TAU, pxBlock, withAlpha } from './drawPrimitives';
import { PIXEL_SIZE } from './pixel';
import { SHIELD_DOME, effectParticles, figureEffects } from './statusVisuals';

/**
 * Zeichnet den Schild-Dom und die Statuspartikel an der Figur.
 *
 * Der Farbtint selbst liegt in `figureTint.ts` und wird über die echte
 * Sprite-Silhouette gelegt. Hier bleiben nur der zurückhaltende Schildrand
 * und die kleinen, auf das Pixelraster gesetzten Partikel, die dauerhaft
 * laufen, solange der Status bzw. der Schildwert aktiv ist.
 */
export function drawStatusEffects(
  ctx: CanvasRenderingContext2D,
  unit: ArenaUnitView,
  height: number,
  width: number,
  time: number,
  reduced: boolean,
) {
  if (!unit.alive) return;
  const effects = figureEffects(unit);
  if (!effects.length) return;

  const t = reduced ? 0 : time;

  const shieldEffect = effects.find((effect) => effect.id === 'shield');
  if (shieldEffect) {
    // Nur ein leiser Rand: Bei einer Gruppe mit Startschild sollen vier
    // Schilde nicht wie vier große Blasen die Arena überziehen. Tint und
    // Partikel tragen die Hauptanzeige.
    const pulse = reduced ? 0.24 : 0.16 + 0.1 * (0.5 + 0.5 * Math.sin(t / 420));
    ctx.save();
    ctx.strokeStyle = withAlpha(shieldEffect.tint, pulse);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(
      unit.x,
      unit.y - height * SHIELD_DOME.cy,
      width * SHIELD_DOME.rx,
      height * SHIELD_DOME.ry,
      0,
      0,
      TAU,
    );
    ctx.stroke();
    ctx.restore();
  }

  for (const effect of effects) {
    for (const particle of effectParticles(effect.id, unit.uid, t, width, height, reduced)) {
      const px = Math.round((unit.x + particle.dx) / PIXEL_SIZE) * PIXEL_SIZE;
      const py = Math.round((unit.y + particle.dy) / PIXEL_SIZE) * PIXEL_SIZE;
      // Dunkle Fassung für alle Partikel: auch auf hell getinteten Rüstungen
      // bleiben die Pixel als eigene Form lesbar.
      pxBlock(
        ctx,
        px - 1,
        py - 1,
        particle.size + 2,
        particle.size + 2,
        'rgba(8, 6, 12, 0.55)',
        Math.min(0.85, particle.alpha * 0.8),
      );
      if (effect.id === 'frost' && particle.size === 4) {
        // Frostkristall: Kreuz statt Quadrat.
        pxBlock(ctx, px - 2, py + 1, 6, 2, particle.color, particle.alpha);
        pxBlock(ctx, px + 1, py - 2, 2, 6, particle.color, particle.alpha);
      } else {
        pxBlock(ctx, px, py, particle.size, particle.size, particle.color, particle.alpha);
        if (effect.id === 'burn') {
          pxBlock(ctx, px + 1, py + 1, 2, 2, '#fff0b0', particle.alpha);
        }
      }
    }
  }
}
