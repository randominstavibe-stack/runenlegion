import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { drawSpriteWithStatusTint } from './figureTint';
import { drawFrameImage } from './sprites';
import type { ArenaUnitView } from './timeline';
import type { StatusId } from '../../game/types';

/**
 * Der Status-Tint zeichnet die Figur in eine Maske und kopiert sie zurück.
 * Diese Maske ist ein modulweiter Puffer: Wird sie nicht vollständig geleert,
 * bleibt die vorige Figur (oder die vorige Pose) stehen und erscheint als
 * minimal versetzte Kopie („Nachzieher“) im nächsten Bild.
 *
 * Die Tests zeichnen deshalb genau die beiden Fälle aus dem Live-Kampf:
 * zwei gleich große Einheiten hintereinander und eine laufende Figur, deren
 * Silhouette sich von Frame zu Frame ändert.
 */

const W = 300;
const H = 220;
const BG = '#101010';

function unit(x: number, statuses: StatusId[] = ['poison'], shield = 0): ArenaUnitView {
  return {
    uid: `tint-${x}-${statuses.join('')}`,
    name: 'Prüffigur',
    side: 'player',
    classId: 'warrior',
    sprite: null,
    tier: 3,
    isBoss: false,
    isElite: false,
    phase: 1,
    maxHp: 300,
    hp: 300,
    // Schild ist kein Statusdatensatz, sondern der verbleibende Wert.
    shield,
    x,
    y: 180,
    facing: 1,
    travel: 0,
    alive: true,
    // Gift/Schild nehmen den Maskenpfad; ohne Status zeichnet der Renderer direkt.
    statuses,
    action: 'idle',
    actionProgress: 0,
    hitFlash: 0,
    critFlash: false,
  };
}

function surface(): CanvasRenderingContext2D {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  return ctx;
}

function differs(data: Uint8ClampedArray, x: number, y: number): boolean {
  const i = (y * W + x) * 4;
  return (
    Math.abs(data[i] - 16) > 6 ||
    Math.abs(data[i + 1] - 16) > 6 ||
    Math.abs(data[i + 2] - 16) > 6
  );
}

function paintBody(target: CanvasRenderingContext2D, x: number, y: number, tall: boolean): void {
  target.fillStyle = '#ffffff';
  target.fillRect(x - 10, y - (tall ? 80 : 40), 20, tall ? 80 : 40);
}

/** Zeichnet eine Einheit und ihren Tinten-Layer über den echten Renderer-Pfad. */
function drawUnit(ctx: CanvasRenderingContext2D, u: ArenaUnitView, body: (target: CanvasRenderingContext2D) => void): void {
  drawSpriteWithStatusTint(ctx, u, 80, 30, 0, true, body);
}

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('Status-Tint-Maske', () => {
  const CASES: { label: string; statuses: StatusId[]; shield: number }[] = [
    { label: 'Gift', statuses: ['poison'], shield: 0 },
    { label: 'Schild', statuses: [], shield: 40 },
  ];
  for (const variant of CASES) {
    it(`lässt keine Kopie der vorigen Figur stehen (${variant.label})`, () => {
      const ctx = surface();
      const a = unit(70);
      const b = unit(190, variant.statuses, variant.shield);
      drawUnit(ctx, a, (target) => paintBody(target, a.x, a.y, true));
      drawUnit(ctx, b, (target) => paintBody(target, b.x, b.y, false));

      const data = ctx.getImageData(0, 0, W, H).data;
      // Über der zweiten Figur (dort ist sie nur 40 px hoch) darf nichts von der
      // 80 px hohen ersten Figur stehen.
      let leftovers = 0;
      for (let y = b.y - 80; y < b.y - 44; y++) {
        for (let x = b.x - 14; x <= b.x + 14; x++) {
          if (differs(data, x, y)) leftovers++;
        }
      }
      expect(leftovers).toBe(0);
      // Die aktuelle Figur bleibt vollständig sichtbar.
      expect(differs(data, b.x, b.y - 20)).toBe(true);
      expect(differs(data, a.x, a.y - 60)).toBe(true);
    });
  }

  it('verliert mit enger ink-Box keine Pixel gegenüber der großen Box', () => {
    const u = unit(150);
    const body = (target: CanvasRenderingContext2D) => {
      paintBody(target, u.x, u.y, false);
      target.globalAlpha = 0.5;
      target.fillStyle = '#4488ff';
      target.fillRect(u.x - 15, u.y - 30, 30, 10);
      target.globalAlpha = 1;
    };
    const loose = surface();
    drawSpriteWithStatusTint(loose, u, 80, 30, 0, true, body);
    const tight = surface();
    drawSpriteWithStatusTint(tight, u, 80, 30, 0, true, body, { w: 60, h: 80 });
    expect(Array.from(tight.getImageData(0, 0, W, H).data)).toEqual(
      Array.from(loose.getImageData(0, 0, W, H).data),
    );
  });

  it('hinterlässt bei Bewegung keine versetzte Pose', () => {
    const ctx = surface();
    const startX = 60;
    const step = 5;
    // Neun Frames à 5 px; in den geraden Frames streckt die Figur einen Arm
    // nach rechts, im letzten Frame nicht. Ohne vollständige Leerung der Maske
    // bliebe der Arm des vorigen Frames als Kopie neben der Figur stehen.
    for (let frame = 0; frame < 9; frame++) {
      // Wie im Renderer: Die Arena-Leinwand wird pro Bild geleert. Ein
      // Nachzieher kann deshalb nur aus dem Maskenpuffer kommen.
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, W, H);
      const u = unit(startX + frame * step);
      drawUnit(ctx, u, (target) => {
        paintBody(target, u.x, u.y, true);
        if (frame % 2 === 0 && frame < 8) {
          target.fillRect(u.x + 10, u.y - 62, 18, 8);
        }
      });
    }

    const last = startX + 8 * step;
    const data = ctx.getImageData(0, 0, W, H).data;
    let trail = 0;
    for (let y = 180 - 66; y < 180 - 52; y++) {
      for (let x = last + 12; x < W; x++) {
        if (differs(data, x, y)) trail++;
      }
    }
    expect(trail).toBe(0);
    // Der Körper des letzten Frames steht unverändert da.
    expect(differs(data, last, 180 - 60)).toBe(true);
  });

  it('zeigt den Trefferblitz bei getönter Figur auch nach einem gecachten Frame', () => {
    // Echter Frame-Pfad: drawFrameImage meldet den Frame nur ohne Blitz an den
    // Tint. Vorher wurde der Frame samt Blitz-Zustand gecacht – ein danach
    // gecachtes Bild ohne Blitz verschluckte den Blitz (oder blieb hell).
    const art = createCanvas(32, 32);
    const actx = art.getContext('2d');
    actx.fillStyle = '#c08040';
    actx.fillRect(4, 4, 24, 24);
    const img = art as unknown as HTMLImageElement & { naturalWidth: number; naturalHeight: number; complete: boolean; currentSrc: string; src: string };
    Object.assign(img, { naturalWidth: 32, naturalHeight: 32, complete: true, currentSrc: '', src: 'test://flash-frame' });
    const u = unit(150);
    const draw = (target: CanvasRenderingContext2D, record?: (key: string, ax: number, ay: number) => void) => {
      drawFrameImage(target, img, u.x, u.y, 1, 80, 32, 1, u.hitFlash, false, record);
    };

    const plain = surface();
    drawSpriteWithStatusTint(plain, u, 80, 30, 0, true, draw, { w: 80, h: 80 });
    const plainData = Array.from(plain.getImageData(0, 0, W, H).data);

    // Gleiche Einheit, gleicher Frame-Key, jetzt mit Blitz: muss frisch
    // gezeichnet werden und sich vom Bild ohne Blitz unterscheiden.
    u.hitFlash = 1;
    const flashed = surface();
    drawSpriteWithStatusTint(flashed, u, 80, 30, 0, true, draw, { w: 80, h: 80 });
    const flashData = Array.from(flashed.getImageData(0, 0, W, H).data);
    expect(flashData).not.toEqual(plainData);

    // Und zurück: nach dem Blitz darf das Bild nicht hell „kleben“ bleiben.
    u.hitFlash = 0;
    const after = surface();
    drawSpriteWithStatusTint(after, u, 80, 30, 0, true, draw, { w: 80, h: 80 });
    expect(Array.from(after.getImageData(0, 0, W, H).data)).toEqual(plainData);
  });
});
