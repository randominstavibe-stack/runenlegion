/**
 * Prüfungen der Pixel-Frame-Effekte für alle T3- und T4-Fähigkeiten.
 *
 * Je Fähigkeit: Wirken und Einschlag zeichnen sichtbare, bewegte Bilder.
 * Je Klasse: alle Fähigkeiten sind bildlich voneinander unterscheidbar, kein
 * T4-Effekt gleicht einem T3-Effekt, und T4 ist messbar gewaltiger (mehr
 * gezeichnete Fläche bei Wirken, Einschlag und Bühne).
 */
import { describe, expect, it, vi } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { renderArena, type RenderInput } from './renderer';
import type { ArenaFx, ArenaView } from './timeline';
import { ABILITIES } from '../../game/data/abilities';
import { CLASSES } from '../../game/data/classes';
import { ultimateFor } from '../../game/data/ultimates';
import { ALL_CLASSES, type ClassId } from '../../game/types';
import { classFxRegistry } from './classFx';

vi.stubGlobal('document', { createElement: () => createCanvas(1, 1) });

const MAGE_T3_IDS = ['m3_prismcage', 'm3_conjunction', 'm3_cometlance'];
const MAGE_T3_STAGE = 'mage_spacefold';

function renderFx(fx: ArenaFx): Uint8ClampedArray {
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  const view: ArenaView = {
    units: [],
    projectiles: [],
    texts: [],
    fx: [fx],
    alivePlayers: 1,
    aliveEnemies: 0,
  };
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view,
    theme: 'forest',
    time: 1000,
    deploy: false,
    fxOnly: true,
    reducedMotion: false,
  } satisfies RenderInput);
  return ctx.getImageData(0, 0, 1000, 560).data;
}

/** Fläche sichtbarer Pixel; optional erst ab einer Mindestdeckkraft (blendet Tönungen aus). */
function mass(data: Uint8ClampedArray, minAlpha = 16): number {
  let m = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > minAlpha) m++;
  return m;
}

function hash(data: Uint8ClampedArray): number {
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 7) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface AbilityInfo {
  id: string;
  name: string;
  tier: number;
  support: boolean;
}

function abilitiesOf(classId: ClassId): AbilityInfo[] {
  const out: AbilityInfo[] = [];
  for (const tier of [3, 4]) {
    const evo = CLASSES[classId].evolutions.find((e) => e.tier === tier);
    if (!evo) continue;
    for (const id of evo.abilityIds) {
      const def = ABILITIES[id];
      if (!def) throw new Error(`Fähigkeit fehlt: ${id}`);
      const support = def.effects.some(
        (e) => e.target === 'self' || e.target === 'allAllies' || e.target === 'allyLowest',
      );
      out.push({ id, name: def.name, tier, support });
    }
  }
  return out;
}

function fxFor(kind: 'cast' | 'impact', id: string, classId: ClassId, tier: number, age: number, support = false): ArenaFx {
  if (kind === 'cast') {
    return {
      id: 'cast-1',
      kind: support ? 'blessing' : 'cast',
      x: 420,
      y: 470,
      toX: 600,
      toY: 470,
      classId,
      tier,
      abilityId: id,
      sourceUid: 'p-hero',
      lead: 200,
      age,
    };
  }
  return {
    id: 'impact-1',
    kind: 'impact',
    x: 600,
    y: 470,
    classId,
    tier,
    abilityId: id,
    sourceUid: 'p-hero',
    age,
  };
}

function ultFor(id: string, classId: ClassId, tier: number, age: number): ArenaFx {
  return {
    id: 'ult-1',
    kind: 'ultimate',
    x: 420,
    y: 470,
    toX: 600,
    toY: 470,
    classId,
    tier,
    abilityId: id,
    sourceUid: 'p-hero',
    lead: 340,
    age,
  };
}

const frameCache = new Map<string, Uint8ClampedArray>();
function frame(fx: ArenaFx): Uint8ClampedArray {
  const key = JSON.stringify(fx);
  let data = frameCache.get(key);
  if (!data) {
    data = renderFx(fx);
    frameCache.set(key, data);
  }
  return data;
}

function peakMass(fxAt: (age: number) => ArenaFx, ages: number[], minAlpha = 16): number {
  return Math.max(...ages.map((age) => mass(frame(fxAt(age)), minAlpha)));
}

const CAST_AGES = [140, 240, 340, 440];
const IMPACT_AGES = [70, 140, 240, 340, 460];

describe('Klassen-Pixeleffekte T3/T4 – Abdeckung', () => {
  it('registriert für jede T3/T4-Fähigkeit Wirken und Einschlag', () => {
    const reg = classFxRegistry();
    const missing: string[] = [];
    for (const classId of ALL_CLASSES) {
      for (const ab of abilitiesOf(classId)) {
        if (!MAGE_T3_IDS.includes(ab.id)) {
          if (!reg.cast.includes(ab.id)) missing.push(`cast:${ab.id}`);
          if (!reg.impact.includes(ab.id)) missing.push(`impact:${ab.id}`);
        }
      }
      for (const tier of [3, 4]) {
        const ult = ultimateFor(classId, tier);
        const stageId = ult.vfx?.stage?.id;
        expect(stageId, `${ult.name} hat keine Bühne`).toBeDefined();
        if (stageId !== MAGE_T3_STAGE) {
          expect(reg.stages, `${stageId} fehlt im Register`).toContain(stageId);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('bündelt 53 Wirken-, 53 Einschlag-Rezepte und 15 neue Bühnen', () => {
    const reg = classFxRegistry();
    // 53 Fähigkeiten (7 Klassen × 3 in T3 + 8 Klassen × 4 in T4). Ultimaten laufen
    // über ihre Bühnen (15 neue + Magier-T3-Altbühne), nicht über Wirken-Rezepte.
    expect(reg.cast.length).toBe(53);
    expect(reg.impact.length).toBe(53);
    expect(reg.stages.length).toBe(15);
  });
});

describe('Klassen-Pixeleffekte T3/T4 – späte Nachzügler', () => {
  it('zeichnet den Falkensturz bis zum gemessenen Tabellenwert', () => {
    // Der Falkensturz ist am Ende nicht durchgehend sichtbar: Nach einer
    // kurzen Lücke folgen noch Pixel. Der Tabellenwert ist der erste ms-Wert
    // ohne jedes Pixel; an der Referenz, an den Arena-Rändern und an den
    // vertikalen Extrempositionen geprüft.
    for (const [abilityId, tier, last] of [
      ['r3_raptor', 3, 814],
      ['r4_primal', 4, 817],
    ] as const) {
      for (const [x, y] of [[600, 470], [500, 552], [500, 344], [70, 552], [930, 344]] as const) {
        const tail = (age: number): ArenaFx => ({
          id: 'impact-tail',
          kind: 'impact',
          x,
          y,
          classId: 'ranger',
          tier,
          abilityId,
          sourceUid: 'p-hero',
          age,
        });
        expect(
          mass(renderFx(tail(last)), 0),
          `${abilityId} @${x},${y} bei ${last} ms`,
        ).toBeGreaterThan(0);
        expect(
          mass(renderFx(tail(last + 1)), 0),
          `${abilityId} @${x},${y} bei ${last + 1} ms`,
        ).toBe(0);
      }
    }
  });
});

describe.each(ALL_CLASSES)('Klassen-Pixeleffekte: %s', (classId) => {
  const abilities = abilitiesOf(classId);
  const t3 = abilities.filter((a) => a.tier === 3);
  const t4 = abilities.filter((a) => a.tier === 4);

  it('zeichnet Wirken und Einschlag jeder Fähigkeit sichtbar und bewegt', () => {
    for (const ab of abilities) {
      const isLegacyMage = MAGE_T3_IDS.includes(ab.id);
      const castAt = (age: number) => fxFor('cast', ab.id, classId, ab.tier, age, ab.support);
      const impAt = (age: number) => fxFor('impact', ab.id, classId, ab.tier, age);

      const castPeak = peakMass(castAt, CAST_AGES);
      const impactPeak = peakMass(impAt, IMPACT_AGES);
      // Magier-T3-Wirken laufen über mageT3Fx (eigene Tests); dort genügt ein sichtbares Bild.
      expect(castPeak, `${ab.name}: Wirken zeichnet nichts`).toBeGreaterThan(isLegacyMage ? 0 : 500);
      expect(impactPeak, `${ab.name}: Einschlag zeichnet nichts`).toBeGreaterThan(500);

      // Bewegung: zwei Zeitpunkte mit sichtbarem Bild unterscheiden sich.
      const castHashes = new Set(CAST_AGES.map((age) => `${hash(frame(castAt(age)))}:${mass(frame(castAt(age))) > 0}`));
      expect(castHashes.size, `${ab.name}: Wirken ist statisch`).toBeGreaterThan(1);
      const impHashes = new Set(IMPACT_AGES.map((age) => `${hash(frame(impAt(age)))}:${mass(frame(impAt(age))) > 0}`));
      expect(impHashes.size, `${ab.name}: Einschlag ist statisch`).toBeGreaterThan(1);
    }
  });

  it('zeichnet die Ultimate-Bühne sichtbar und bewegt', () => {
    for (const tier of [3, 4]) {
      const ult = ultimateFor(classId, tier);
      const dur = ult.vfx!.stage!.duration;
      const frames = [0.2, 0.4, 0.62, 0.8].map((q) => frame(ultFor(ult.id, classId, tier, dur * q)));
      for (const [i, data] of frames.entries()) {
        expect(mass(data, 10), `${ult.name}: Bühne bei Schritt ${i} leer`).toBeGreaterThan(300);
      }
      expect(new Set(frames.map((d) => hash(d))).size, `${ult.name}: Bühne ist statisch`).toBeGreaterThan(1);
    }
  });

  it('gibt jeder Fähigkeit ein eigenes Bild und trennt T4 sichtbar von T3', () => {
    const castHashes = new Map<number, string>();
    const impactHashes = new Map<number, string>();
    for (const ab of abilities) {
      const c = hash(frame(fxFor('cast', ab.id, classId, ab.tier, 260, ab.support)));
      const i = hash(frame(fxFor('impact', ab.id, classId, ab.tier, 160)));
      const cDup = castHashes.get(c);
      const iDup = impactHashes.get(i);
      expect(cDup, `${ab.name}: Wirken gleicht ${cDup}`).toBeUndefined();
      expect(iDup, `${ab.name}: Einschlag gleicht ${iDup}`).toBeUndefined();
      castHashes.set(c, ab.name);
      impactHashes.set(i, ab.name);
    }
    // T4 gegen alle T3-Bilder derselben Klasse (Wirken, Einschlag, Bühne).
    const t3Cast = new Set(t3.map((ab) => hash(frame(fxFor('cast', ab.id, classId, ab.tier, 260, ab.support)))));
    const t3Impact = new Set(t3.map((ab) => hash(frame(fxFor('impact', ab.id, classId, ab.tier, 160)))));
    for (const ab of t4) {
      expect(t3Cast.has(hash(frame(fxFor('cast', ab.id, classId, ab.tier, 260, ab.support)))), `${ab.name} wirkt wie eine T3-Fähigkeit`).toBe(false);
      expect(t3Impact.has(hash(frame(fxFor('impact', ab.id, classId, ab.tier, 160)))), `${ab.name} schlägt ein wie eine T3-Fähigkeit`).toBe(false);
    }
    const ult3 = ultimateFor(classId, 3);
    const ult4 = ultimateFor(classId, 4);
    const stage3 = hash(frame(ultFor(ult3.id, classId, 3, ult3.vfx!.stage!.duration * 0.5)));
    const stage4 = hash(frame(ultFor(ult4.id, classId, 4, ult4.vfx!.stage!.duration * 0.5)));
    expect(stage4, `${ult4.name}: Bühne gleicht T3`).not.toBe(stage3);
  });

  it('macht T4 messbar gewaltiger als T3 (Wirken, Einschlag, Bühne)', () => {
    const castAvg = (list: AbilityInfo[]) =>
      list.reduce((sum, ab) => sum + peakMass((age) => fxFor('cast', ab.id, classId, ab.tier, age, ab.support), CAST_AGES), 0) / list.length;
    const impactAvg = (list: AbilityInfo[]) =>
      list.reduce((sum, ab) => sum + peakMass((age) => fxFor('impact', ab.id, classId, ab.tier, age), IMPACT_AGES), 0) / list.length;
    const stagePeak = (tier: number) => {
      const ult = ultimateFor(classId, tier);
      const dur = ult.vfx!.stage!.duration;
      // Hohe Mindestdeckkraft blendet die Vollflächen-Tönung des Blutrings aus.
      return peakMass((age) => ultFor(ult.id, classId, tier, age), [0.28, 0.44, 0.6, 0.76].map((q) => dur * q), 120);
    };

    const cast3 = castAvg(t3);
    const cast4 = castAvg(t4);
    const imp3 = impactAvg(t3);
    const imp4 = impactAvg(t4);
    const st3 = stagePeak(3);
    const st4 = stagePeak(4);

    if (classId !== 'mage') {
      expect(cast4, `T4-Wirken nicht größer als T3 (${cast4.toFixed(0)} ≤ ${(cast3 * 1.15).toFixed(0)})`).toBeGreaterThan(cast3 * 1.15);
    }
    expect(imp4, `T4-Einschlag nicht größer als T3 (${imp4.toFixed(0)} ≤ ${(imp3 * 1.25).toFixed(0)})`).toBeGreaterThan(imp3 * 1.25);
    expect(st4, `T4-Bühne nicht größer als T3 (${st4} ≤ ${(st3 * 1.2).toFixed(0)})`).toBeGreaterThan(st3 * 1.2);
    // Gesamtbild: T4 ist in der Summe deutlich prächtiger.
    const might3 = cast3 + imp3 + st3;
    const might4 = cast4 + imp4 + st4;
    expect(might4, `T4-Gesamtbild nicht größer als T3 (${might4.toFixed(0)} ≤ ${(might3 * 1.25).toFixed(0)})`).toBeGreaterThan(might3 * 1.25);
  });
});
