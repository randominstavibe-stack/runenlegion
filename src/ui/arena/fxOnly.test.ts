import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { renderArena, type RenderInput } from './renderer';
import { buildArenaView, type ArenaFx, type ArenaView } from './timeline';
import { ALL_CLASSES, type CombatEvent, type CombatResult } from '../../game/types';
import { ultimateFor } from '../../game/data/ultimates';

beforeAll(() => {
  // Der Vollflächenpfad braucht für den gemalten Hintergrund eine Leinwand.
  vi.stubGlobal('document', {
    createElement: () => createCanvas(1, 1),
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const FX = (fx: Partial<ArenaFx>): ArenaFx => ({
  id: 'fx-1',
  kind: 'cast',
  x: 400,
  y: 470,
  toX: 400,
  toY: 470,
  classId: 'warrior',
  tier: 3,
  age: 140,
  ...fx,
});

function renderScene(fx: ArenaFx[], reducedMotion: boolean) {
  const view: ArenaView = {
    units: [],
    projectiles: [],
    texts: [],
    fx,
    alivePlayers: 1,
    aliveEnemies: 0,
  };
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view,
    theme: 'forest',
    time: 1000,
    deploy: false,
    reducedMotion,
  } satisfies RenderInput);
  return ctx.getImageData(0, 0, 1000, 560).data;
}

function pixelAt(data: Uint8ClampedArray, x: number, y: number) {
  const i = (y * 1000 + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

function pixelDiff(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) count++;
  }
  return count;
}

interface StageFill {
  w: number;
  h: number;
  style: string;
  alpha: number;
}

function stageFills(fx: ArenaFx[]): StageFill[] {
  const view: ArenaView = {
    units: [],
    projectiles: [],
    texts: [],
    fx,
    alivePlayers: 1,
    aliveEnemies: 0,
  };
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  const fills: StageFill[] = [];
  const fillRect = ctx.fillRect.bind(ctx);
  ctx.fillRect = (x: number, y: number, w: number, h: number) => {
    fills.push({ w, h, style: String(ctx.fillStyle), alpha: ctx.globalAlpha });
    fillRect(x, y, w, h);
  };
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view,
    theme: 'forest',
    time: 1000,
    deploy: false,
    reducedMotion: false,
  } satisfies RenderInput);
  return fills;
}

function stageTintAlphas(fx: ArenaFx[]) {
  // Die Bühnen-Tönung ist der einzige 7000×7000-Füllung im Renderer.
  return stageFills(fx)
    .filter((fill) => fill.w === 7000 && fill.h === 7000)
    .map((fill) => fill.alpha);
}

function stageFlashAlphas(fx: ArenaFx[]) {
  // Der Blutring-Auftakt ist die 1000×560-Fläche in seinem Akzentton.
  return stageFills(fx)
    .filter((fill) => fill.w === 1000 && fill.h === 560 && fill.style === '#ffd76a')
    .map((fill) => fill.alpha);
}

function render(fx: ArenaFx) {
  const view: ArenaView = {
    units: [],
    projectiles: [],
    texts: [],
    fx: [fx],
    alivePlayers: 1,
    aliveEnemies: 0,
  };
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view,
    theme: 'forest',
    time: 1000,
    deploy: false,
    fxOnly: true,
    reducedMotion: false,
  } satisfies RenderInput);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

function alphaAt(data: Uint8ClampedArray, x: number, y: number) {
  return data[(y * 1000 + x) * 4 + 3];
}

function alphaCount(data: Uint8ClampedArray) {
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count++;
  return count;
}

describe('FX-only-Pfad', () => {
  it('lässt den Grund transparent und zeichnet nur den Effekt', () => {
    const data = render(FX({ abilityId: 'w3_ironvow' }));
    expect(alphaAt(data, 0, 0)).toBe(0);
    expect(alphaAt(data, 999, 0)).toBe(0);
    expect(alphaAt(data, 999, 559)).toBe(0);
    expect(alphaCount(data)).toBeGreaterThan(0);
  });

  it('zeichnet auch eine Bühne ohne Hintergrund und Figuren', () => {
    const data = render(FX({
      kind: 'ultimate',
      abilityId: 'ult_warrior_4',
      x: 250,
      y: 470,
      toX: 520,
      toY: 470,
      age: 1000,
    }));
    expect(alphaAt(data, 0, 0)).toBe(0);
    expect(alphaAt(data, 999, 559)).toBe(0);
    expect(alphaCount(data)).toBeGreaterThan(0);
  });

  it('zeichnet auch die T3-Bühne über ihre ID', () => {
    const data = render(FX({
      kind: 'ultimate',
      abilityId: 'ult_warrior_3',
      x: 420,
      y: 470,
      toX: 590,
      toY: 470,
      age: 600,
    }));
    expect(alphaAt(data, 0, 0)).toBe(0);
    expect(alphaCount(data)).toBeGreaterThan(0);
  });

  it('unterdrückt den Vollflächenblitz bei reduzierter Bewegung', () => {
    const stage = FX({
      kind: 'ultimate',
      abilityId: 'ult_warrior_4',
      x: 250,
      y: 470,
      toX: 520,
      toY: 470,
      age: 90,
    });
    const background = renderScene([], false);
    const normal = renderScene([stage], false);
    const reduced = renderScene([stage], true);

    // Der normale Bühnenauftakt tönt die ganze Fläche; reduziert bleibt die
    // Ecke unverändert und die Bühne wird stattdessen nur lokal gezeichnet.
    expect(pixelAt(normal, 0, 0)).not.toEqual(pixelAt(background, 0, 0));
    expect(pixelAt(reduced, 0, 0)).toEqual(pixelAt(background, 0, 0));
    expect(pixelDiff(reduced, background)).toBeGreaterThan(100);
  });

  it('begrenzt zwei überlappende Bühnen-Tönungen auf dasselbe Budget', () => {
    const stage = FX({
      kind: 'ultimate',
      abilityId: 'ult_berserker_3',
      classId: 'berserker',
      x: 420,
      y: 470,
      toX: 620,
      toY: 470,
      age: 1000,
    });
    const background = renderScene([], false);
    const single = renderScene([stage], false);
    const double = renderScene([stage, { ...stage, id: 'fx-2', x: 560 }], false);
    const corner = (data: Uint8ClampedArray) => pixelAt(data, 0, 0);

    // Eine Blutring-Bühne tönt die Fläche; zwei dürfen zusammen nicht stärker
    // tönen als eine, weil der Renderer beiden dasselbe Budget zuteilt.
    expect(corner(single)).not.toEqual(corner(background));
    expect(Math.abs(corner(single)[0] - corner(double)[0])).toBeLessThanOrEqual(3);
    expect(Math.abs(corner(single)[1] - corner(double)[1])).toBeLessThanOrEqual(3);
    expect(Math.abs(corner(single)[2] - corner(double)[2])).toBeLessThanOrEqual(3);
  });

  it('bevorzugt die neuere überlappende Bühne sichtbar', () => {
    const older = FX({
      kind: 'ultimate',
      abilityId: 'ult_berserker_3',
      classId: 'berserker',
      x: 420,
      y: 470,
      toX: 620,
      toY: 470,
      age: 800,
    });
    const newer = { ...older, id: 'fx-2', x: 560, age: 200 };
    const alphas = stageTintAlphas([older, newer]);

    // Beide sind im Volltonungs-Fenster; die neuere Bühne bekommt den
    // doppelten Budgetanteil, die ältere den einfachen. Die primäre Bühne wird
    // zuletzt gezeichnet und trägt deshalb den größeren Anteil am Ende.
    expect(alphas).toHaveLength(2);
    expect(alphas[1]).toBeGreaterThan(alphas[0]);
    expect(alphas[1] / alphas[0]).toBeCloseTo(2, 1);

    // Die Primärwahl darf nicht vom Array-Ende abhängen: Auch bei umgekehrter
    // Reihenfolge bleibt die neuere Bühne die primäre und wird zuletzt tonal.
    const reversed = stageTintAlphas([newer, older]);
    expect(reversed).toHaveLength(2);
    expect(reversed[1]).toBeGreaterThan(reversed[0]);
    expect(reversed[1] / reversed[0]).toBeCloseTo(2, 1);
  });

  it('zählt eine visuell beendete ältere Bühne nicht mehr ins Budget', () => {
    const older = FX({
      kind: 'ultimate',
      abilityId: 'ult_berserker_3',
      classId: 'berserker',
      x: 420,
      y: 470,
      toX: 620,
      toY: 470,
      // 1400 ms sind vor dem rohen 1700-ms-Ende, aber mit dem 1,25-fachen
      // Zeitskalenfaktor bereits hinter dem visuellen Ende.
      age: 1400,
    });
    const newer = { ...older, id: 'fx-2', x: 560, age: 200 };
    const alphas = stageTintAlphas([older, newer]);

    expect(alphas).toHaveLength(1);
    expect(alphas[0]).toBeCloseTo(0.3, 2);
  });

  it('zählt visuell beendete ältere Bühnen nicht in den Blitz', () => {
    const older = FX({
      kind: 'ultimate',
      abilityId: 'ult_berserker_3',
      classId: 'berserker',
      x: 420,
      y: 470,
      toX: 620,
      toY: 470,
      age: 1400,
    });
    const newer = { ...older, id: 'fx-2', x: 560, age: 100 };
    const flashes = stageFlashAlphas([older, newer]);

    // Nur die neuere Bühne blitzt noch; mit der fälschlich mitgezählten
    // älteren Bühne wäre der Blitz auf 7/9 gedimmt.
    expect(flashes).toHaveLength(1);
    expect(flashes[0]).toBeGreaterThan(0.068);
  });

  it('lässt eine beschleunigte ältere Bühne nach Ende der jüngeren nicht wieder erscheinen', () => {
    const older = FX({
      kind: 'ultimate',
      abilityId: 'ult_summoner_4',
      classId: 'summoner',
      x: 420,
      y: 470,
      toX: 620,
      toY: 470,
      // Roh noch aktiv (2100 ms), mit 1,25-facher Zeit aber längst beendet.
      age: 1800,
    });
    const newer: ArenaFx = {
      ...older,
      id: 'fx-2',
      abilityId: 'ult_berserker_3',
      classId: 'berserker',
      x: 560,
      // Genau am rohen Ende (1700 ms): bleibt im FX-Fenster stehen.
      age: 1700,
    };
    const background = renderScene([], false);
    const scene = renderScene([older, newer], false);

    expect(pixelDiff(scene, background)).toBe(0);
  });

  it('unterdrückt auch den Auftaktblitz einer Ultimate ohne Bühne', () => {
    const ultimate = FX({
      kind: 'ultimate',
      abilityId: 'ult_warrior_1',
      x: 420,
      y: 470,
      age: 20,
      tier: 4,
    });
    const background = renderScene([], false);
    const normal = renderScene([ultimate], false);
    const reduced = renderScene([ultimate], true);

    expect(pixelAt(normal, 0, 0)).not.toEqual(pixelAt(background, 0, 0));
    expect(pixelAt(reduced, 0, 0)).toEqual(pixelAt(background, 0, 0));
  });

  it('folgt mit der Himmelsnaht dem verschobenen Ziel', () => {
    const data = render(FX({
      kind: 'ultimate',
      abilityId: 'ult_warrior_4',
      x: 650,
      y: 470,
      toX: 900,
      toY: 470,
      age: 300,
    }));
    // Die Naht liegt bei y=88 und läuft in dieser Aufstellung bis x≈1010;
    // die alten festen Koordinaten endeten bei x=760.
    expect(alphaAt(data, 900, 88)).toBeGreaterThan(0);
  });
});

function meanLuminance(
  data: Uint8ClampedArray,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  let sum = 0;
  let count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * 1000 + x) * 4;
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      count++;
    }
  }
  return count ? sum / count : 0;
}

describe('Überlappende Bühnen und Einschläge', () => {
  it('lässt die primäre Bühne voll und dimmt die ältere überlappende Bühne', () => {
    const older = FX({
      id: 'older',
      kind: 'ultimate',
      abilityId: 'ult_healer_4',
      x: 200,
      y: 470,
      toX: 200,
      toY: 470,
      tier: 4,
      age: 1000,
    });
    const newer = FX({
      id: 'newer',
      kind: 'ultimate',
      abilityId: 'ult_warrior_4',
      x: 650,
      y: 470,
      toX: 900,
      toY: 470,
      tier: 4,
      age: 950,
    });
    const empty = renderScene([], false);
    const soloOlder = renderScene([older], false);
    const soloNewer = renderScene([newer], false);
    const both = renderScene([older, newer], false);

    const olderBox = [90, 120, 290, 500] as const;
    const newerBox = [760, 90, 960, 520] as const;
    const luma = (d: Uint8ClampedArray, box: readonly [number, number, number, number]) =>
      meanLuminance(d, box[0], box[1], box[2], box[3]);

    expect(luma(soloOlder, olderBox)).toBeGreaterThan(25);
    // Die ältere Bühne verliert sichtbar Helligkeit, statt sich zu addieren.
    expect(luma(both, olderBox)).toBeLessThan(luma(soloOlder, olderBox) * 0.85);
    expect(luma(both, olderBox)).toBeGreaterThan(10);

    // Die primäre (neuere) Bühne bleibt in ihrem Bereich Pixel für Pixel voll.
    let diff = 0;
    for (let y = newerBox[1]; y < newerBox[3]; y++) {
      for (let x = newerBox[0]; x < newerBox[2]; x++) {
        const i = (y * 1000 + x) * 4;
        if (
          both[i] !== soloNewer[i] ||
          both[i + 1] !== soloNewer[i + 1] ||
          both[i + 2] !== soloNewer[i + 2]
        ) {
          diff++;
        }
      }
    }
    expect(diff).toBe(0);

    // Auch in der Überlappungszone (x 370..500) liegt die primäre Bühne oben:
    // Wo ihre Kunst sichtbar ist, bleibt der Pixel identisch zur Einzelbühne.
    let covered = 0;
    let coveredDiff = 0;
    for (let y = 90; y < 520; y++) {
      for (let x = 370; x < 500; x++) {
        const i = (y * 1000 + x) * 4;
        const baseL = 0.2126 * empty[i] + 0.7152 * empty[i + 1] + 0.0722 * empty[i + 2];
        const newL =
          0.2126 * soloNewer[i] + 0.7152 * soloNewer[i + 1] + 0.0722 * soloNewer[i + 2];
        if (newL - baseL <= 25) continue;
        covered++;
        if (
          both[i] !== soloNewer[i] ||
          both[i + 1] !== soloNewer[i + 1] ||
          both[i + 2] !== soloNewer[i + 2]
        ) {
          coveredDiff++;
        }
      }
    }
    expect(covered).toBeGreaterThan(100);
    expect(coveredDiff).toBe(0);
  });

  it('lässt die beschleunigte ältere Bühne nach dem visuellen Ende der jüngeren nicht wieder erscheinen', () => {
    const stages = ALL_CLASSES.flatMap((classId) =>
      [3, 4].map((tier) => {
        const ult = ultimateFor(classId, tier);
        return { abilityId: ult.id, duration: ult.vfx?.stage?.duration ?? 0 };
      }),
    ).filter((entry) => entry.duration > 0);
    const longest = stages.reduce((best, entry) =>
      entry.duration > best.duration ? entry : best,
    );
    const shortest = stages.reduce((best, entry) =>
      entry.duration < best.duration ? entry : best,
    );
    const youngerStart = 300;
    const events: CombatEvent[] = [
      {
        t: 0,
        type: 'ability',
        sourceUid: 'p-old',
        abilityId: longest.abilityId,
        ultimate: true,
        x: 320,
        y: 470,
        toX: 600,
        toY: 470,
      },
      {
        t: youngerStart,
        type: 'ability',
        sourceUid: 'p-young',
        abilityId: shortest.abilityId,
        ultimate: true,
        x: 420,
        y: 470,
        toX: 700,
        toY: 470,
      },
    ];
    const result = { events, combatants: [] } as unknown as CombatResult;
    // Die jüngere Bühne ist visuell beendet, die ältere roh noch aktiv.
    const tYoungEnded = youngerStart + shortest.duration + 10;
    expect(tYoungEnded).toBeLessThan(longest.duration);
    const view = buildArenaView(result, tYoungEnded);
    const ids = view.fx.filter((f) => f.kind === 'ultimate').map((f) => f.id);
    expect(ids).toContain('c-0');
    expect(ids).toContain('c-1');
    // Ab dem Start der jüngeren Bühne steht die ältere nie mehr im FX-Fenster,
    // wenn die jüngere schon herausgefallen ist; beide haben dieselbe
    // Altersgrenze und die ältere ist immer älter.
    for (let t = youngerStart; t <= 3200; t += 25) {
      const present = buildArenaView(result, t)
        .fx.filter((f) => f.kind === 'ultimate')
        .map((f) => f.id);
      expect(present.includes('c-0') && !present.includes('c-1'), `t=${t}`).toBe(false);
    }
    // Nach dem FX-Fenster sind beide Bühnen gemeinsam verschwunden.
    expect(
      buildArenaView(result, 3200).fx.filter((f) => f.kind === 'ultimate'),
    ).toHaveLength(0);
    // Ohne die visuell beendete jüngere Bühne darf die beschleunigte ältere
    // nicht wieder auftauchen: der Rahmen bleibt leer wie der Hintergrund.
    const background = renderScene([], false);
    expect(pixelDiff(renderScene(view.fx, false), background)).toBe(0);
    // Kontrolle: Solange die jüngere Bühne läuft, ist die Szene sichtbar.
    const youngActive = buildArenaView(result, youngerStart + shortest.duration - 100);
    expect(pixelDiff(renderScene(youngActive.fx, false), background)).toBeGreaterThan(100);
  });

  it('dimmt mehrere frische Pixel-Einschläge und lässt einen einzelnen unverändert', () => {
    const impact = (id: string, age: number) => FX({
      id,
      kind: 'impact',
      abilityId: 'h3_sunburst',
      classId: 'healer',
      tier: 3,
      x: 620,
      y: 470,
      age,
    });
    const nearWhite = (data: Uint8ClampedArray) => {
      let count = 0;
      for (let y = 0; y < 560; y++) {
        for (let x = 500; x < 1000; x++) {
          const i = (y * 1000 + x) * 4;
          if (data[i] >= 235 && data[i + 1] >= 235 && data[i + 2] >= 235) count++;
        }
      }
      return count;
    };

    const single = renderScene([impact('fresh', 180)], false);
    const withStale = renderScene([impact('fresh', 180), impact('stale', 2000)], false);
    const crowd = renderScene(
      [impact('fresh', 180), impact('fresh-2', 180), impact('fresh-3', 180)],
      false,
    );

    expect(nearWhite(single)).toBeGreaterThan(100);
    // Ein alter Rest im FX-Fenster zählt nicht mit: der einzelne Einschlag bleibt voll.
    expect(pixelDiff(single, withStale)).toBe(0);
    // Drei frische Einschläge übereinander laufen nicht mehr weiß, sondern gedimmt.
    expect(nearWhite(crowd)).toBeLessThan(nearWhite(single) * 0.5);
  });
});

describe('Schadenszahlen über hellem Grund', () => {
  it('umrandet auch das KRITISCH-Label dunkel', () => {
    const canvas = createCanvas(1000, 560);
    const ctx = canvas.getContext('2d');
    const strokes: Array<{ text: string; lineWidth: number }> = [];
    const strokeText = ctx.strokeText.bind(ctx);
    ctx.strokeText = ((text: string, x: number, y: number, maxWidth?: number) => {
      strokes.push({ text, lineWidth: ctx.lineWidth });
      strokeText(text, x, y, maxWidth as number);
    }) as typeof ctx.strokeText;
    renderArena(ctx as unknown as CanvasRenderingContext2D, {
      view: {
        units: [],
        projectiles: [],
        fx: [],
        texts: [{ id: 'crit-1', x: 500, y: 470, amount: 321, kind: 'crit', age: 120, height: 102 }],
        alivePlayers: 0,
        aliveEnemies: 0,
      },
      theme: 'forest',
      time: 1000,
      deploy: false,
    } satisfies RenderInput);

    expect(strokes.some((s) => s.text === '-321' && s.lineWidth === 5)).toBe(true);
    expect(strokes.some((s) => s.text === 'KRITISCH' && s.lineWidth === 3.5)).toBe(true);
  });
});
