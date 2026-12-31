import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { join } from 'node:path';
import { renderArena, type RenderInput } from './renderer';
import type { ArenaFx, ArenaUnitView, ArenaView } from './timeline';

/**
 * Lesbarkeit einer Bühne mit Figuren.
 *
 * Die FX-Tests prüfen bisher nur die Bühne ohne Einheiten. Hier wird eine
 * echte T4-Bühne zusammen mit drei Helden an linker, mittlerer und rechter
 * Position gerendert. Gemessen wird der lokale Helligkeitskontrast zwischen
 * dem Figurenkörper und dem unmittelbar angrenzenden Bühnenhintergrund.
 *
 * Die Figuren laufen durch denselben Renderer wie im Spiel. Für den
 * Node-Test werden die Bildquellen synchron aus den echten `base.png`-Dateien
 * aufgebaut; die Frame-Sätze bleiben absichtlich leer, damit der dokumentierte
 * Standbild-Fallback gezeichnet wird.
 */

const WIDTH = 1000;
const HEIGHT = 560;
const FEET_Y = 470;
const FIGURE_HEIGHT = 102;
/** Gemessener Mindestkontrast der T4-Bühne mit drei Figuren (Ist: ≥ 2,17:1). */
const MIN_CONTRAST = 2.1;

let base: Awaited<ReturnType<typeof loadImage>>;

beforeAll(async () => {
  base = await loadImage(
    join(process.cwd(), 'public/assets/characters/warrior/tier_4/base.png'),
  );

  vi.stubGlobal('document', {
    createElement: () => createCanvas(1, 1),
  });

  // `getSprite` erwartet ein HTMLImageElement; für den Test reicht ein
  // Canvas als drawImage-Quelle, solange die vom Renderer gelesenen Felder
  // (complete, naturalWidth/Height, src) vorhanden sind.
  class TestImage {
    constructor() {
      const canvas = createCanvas(1, 1) as unknown as HTMLCanvasElement & {
        complete: boolean;
        naturalWidth: number;
        naturalHeight: number;
        src: string;
        currentSrc: string;
        decoding: string;
        addEventListener: () => void;
      };
      let src = '';
      canvas.complete = false;
      canvas.naturalWidth = 0;
      canvas.naturalHeight = 0;
      canvas.currentSrc = '';
      canvas.decoding = '';
      canvas.addEventListener = () => {};
      Object.defineProperty(canvas, 'src', {
        get: () => src,
        set: (value: string) => {
          src = value;
          if (!value.includes('/base.png')) {
            canvas.complete = false;
            return;
          }
          canvas.width = base.width;
          canvas.height = base.height;
          const ctx = canvas.getContext('2d');
          ctx?.clearRect(0, 0, canvas.width, canvas.height);
          ctx?.drawImage(base as unknown as CanvasImageSource, 0, 0);
          canvas.complete = true;
          canvas.naturalWidth = base.width;
          canvas.naturalHeight = base.height;
        },
      });
      return canvas as unknown as TestImage;
    }
  }

  vi.stubGlobal('Image', TestImage);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

function unit(x: number): ArenaUnitView {
  return {
    uid: `readability-${x}`,
    name: 'Prüffigur',
    side: 'player',
    classId: 'warrior',
    sprite: null,
    tier: 4,
    isBoss: false,
    isElite: false,
    phase: 1,
    maxHp: 500,
    hp: 500,
    shield: 0,
    x,
    y: FEET_Y,
    facing: 1,
    travel: 0,
    alive: true,
    statuses: [],
    action: 'idle',
    actionProgress: 0,
    hitFlash: 0,
    critFlash: false,
  };
}

function renderStage(withFigures: boolean): Uint8ClampedArray {
  const fx: ArenaFx = {
    id: 'readability-stage',
    kind: 'ultimate',
    abilityId: 'ult_mage_4',
    x: 500,
    y: FEET_Y,
    toX: 760,
    toY: FEET_Y,
    classId: 'mage',
    tier: 4,
    // Mitten in der Bühne: keine Flashphase, die den Kontrast künstlich senkt.
    age: 950,
  };
  const view: ArenaView = {
    units: withFigures ? [unit(230), unit(500), unit(770)] : [],
    projectiles: [],
    texts: [],
    fx: [fx],
    alivePlayers: 3,
    aliveEnemies: 0,
  };
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view,
    theme: 'forest',
    time: 1000,
    deploy: false,
  } satisfies RenderInput);
  return ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function meanLuminance(
  data: Uint8ClampedArray,
  x0: number,
  y0: number,
  w: number,
  h: number,
): number {
  let sum = 0;
  let count = 0;
  const xStart = Math.max(0, Math.floor(x0));
  const yStart = Math.max(0, Math.floor(y0));
  const xEnd = Math.min(WIDTH, Math.ceil(x0 + w));
  const yEnd = Math.min(HEIGHT, Math.ceil(y0 + h));
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const i = (y * WIDTH + x) * 4;
      sum += relativeLuminance(data[i], data[i + 1], data[i + 2]);
      count++;
    }
  }
  return count ? sum / count : 0;
}

function contrast(a: number, b: number): number {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

describe('Bühnen-Lesbarkeit mit Figuren', () => {
  it('hält an drei Positionen den Mindestkontrast zwischen Figur und Bühne', () => {
    const data = renderStage(true);
    const stageOnly = renderStage(false);
    const results: Array<{ x: number; figure: number; background: number; ratio: number }> = [];

    for (const x of [230, 500, 770]) {
      // Torso/Helm-Mitte der Figur; die Seitenstreifen liegen knapp außerhalb
      // der Silhouette und zeigen den Bühnenhintergrund an derselben Höhe.
      const figure = meanLuminance(data, x - 10, FEET_Y - FIGURE_HEIGHT * 0.72, 20, 34);
      const left = meanLuminance(data, x - 62, FEET_Y - FIGURE_HEIGHT * 0.72, 24, 34);
      const right = meanLuminance(data, x + 38, FEET_Y - FIGURE_HEIGHT * 0.72, 24, 34);
      const background = (left + right) / 2;
      const ratio = contrast(figure, background);
      // Kontrolle: Ohne Figuren darf an derselben Stelle nicht derselbe
      // Helligkeitswert stehen. Sonst würde der Test nur Bühnenmuster messen.
      const stageOnlyFigure = meanLuminance(
        stageOnly,
        x - 10,
        FEET_Y - FIGURE_HEIGHT * 0.72,
        20,
        34,
      );
      expect(Math.abs(figure - stageOnlyFigure), `Figur an x=${x} nicht sichtbar`).toBeGreaterThan(0.05);
      results.push({ x, figure, background, ratio });
      // eslint-disable-next-line no-console
      console.log(
        `Figur x=${x}: L=${figure.toFixed(3)} Umgebung=${background.toFixed(3)} Kontrast=${ratio.toFixed(2)}:1`,
      );
    }

    for (const result of results) {
      expect(result.ratio, `Kontrast an x=${result.x}`).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });
});
