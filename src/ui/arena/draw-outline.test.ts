import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { drawFrameImage } from './sprites';

/**
 * Die Kontur der Figuren darf nicht von `ctx.filter` abhängen. Fehlt der
 * Filter (ältere Safari-/WebView-Fassungen), zeichnete der Renderer sonst vier
 * farbige Kopien des Sprites mit 45 % Deckkraft minimal versetzt nach – genau
 * der Nachzieher, den die Kontur verhindern soll.
 *
 * Der Test setzt `filter` deshalb auf einen inerten Setter und prüft, dass der
 * Rand trotzdem schwarz ist.
 */

const W = 200;
const H = 160;
const FEET = 120;
const RED = '#ff0000';

function source(): HTMLImageElement {
  const canvas = createCanvas(24, 24);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = RED;
  // 4 px transparentes Polster, damit die Kontur außerhalb des Körpers liegt.
  ctx.fillRect(4, 4, 16, 16);
  // `getPixelImage` liest die Bildfelder wie an einem geladenen HTMLImageElement.
  return Object.assign(canvas, {
    complete: true,
    naturalWidth: 24,
    naturalHeight: 24,
    currentSrc: 'outline-test://sprite',
    src: 'outline-test://sprite',
  }) as unknown as HTMLImageElement;
}

function render(inertFilter: boolean): CanvasRenderingContext2D {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#202020';
  ctx.fillRect(0, 0, W, H);
  if (inertFilter) {
    // Safari-Fall: Die Zuweisung ist erlaubt, hat aber keine Wirkung.
    Object.defineProperty(ctx, 'filter', {
      configurable: true,
      get: () => 'none',
      set: () => {},
    });
  }
  drawFrameImage(ctx, source(), 100, FEET, 1, 48, 24, 1, 0, true);
  return ctx;
}

function pixel(ctx: CanvasRenderingContext2D, x: number, y: number): number[] {
  return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('Figuren-Kontur', () => {
  it('bleibt schwarz, wenn ctx.filter nichts tut', () => {
    const ctx = render(true);
    // Körpermitte ist unverändert rot.
    const body = pixel(ctx, 100, FEET - 24);
    expect(body[0]).toBeGreaterThan(200);
    expect(body[1]).toBeLessThan(40);
    // Zwei Pixel links vom Körper liegt der Konturrand, nicht eine rote Kopie.
    const edge = pixel(ctx, 83, FEET - 24);
    expect(edge[0]).toBeLessThan(90);
    expect(edge[1]).toBeLessThan(90);
    expect(edge[2]).toBeLessThan(90);
  });

  it('zeichnet die Kontur auch mit funktionierendem Filter schwarz', () => {
    const ctx = render(false);
    const edge = pixel(ctx, 83, FEET - 24);
    expect(edge[0]).toBeLessThan(90);
    expect(edge[1]).toBeLessThan(90);
    expect(edge[2]).toBeLessThan(90);
  });
});
