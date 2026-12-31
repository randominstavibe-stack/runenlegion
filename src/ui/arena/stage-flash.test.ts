import { describe, expect, it } from 'vitest';
import {
  STAGE_ART_MIN_SCALE,
  STAGE_ART_SHARE,
  STAGE_FLASH_BASE_ALPHA,
  STAGE_FLASH_BUDGET,
  STAGE_OVERLAP_TIME_SCALE,
  STAGE_TINT_BUDGET,
  STAGE_TINT_MAX_ALPHA,
  stageArtScales,
  stageFlashScales,
  stageTintScales,
  stageTimeScale,
} from './stageDrawing';
import {
  IMPACT_DIM_MIN,
  IMPACT_OVERLAP_X,
  IMPACT_OVERLAP_Y,
  classFxRegistry,
  impactLifeMs,
  impactLightScale,
  impactLightScales,
} from './classFx';
import { FX_WINDOW, type ArenaFx } from './timeline';
import { VFX_SPECS } from '../../game/data/vfx';

const impactFx = (id: string, over: Partial<ArenaFx> = {}): ArenaFx => ({
  id,
  kind: 'impact',
  abilityId: 'h3_sunburst',
  x: 700,
  y: 450,
  age: 100,
  ...over,
});

describe('Bühnen-Budget', () => {
  it('gibt einer einzelnen Bühne das volle Budget', () => {
    expect(stageFlashScales(0)).toEqual([1, 1]);
    expect(stageFlashScales(1)).toEqual([1, 1]);
    expect(stageTintScales(0)).toEqual([1, 1]);
    expect(stageTintScales(1)).toEqual([1, 1]);
  });

  it('priorisiert die primäre Bühne und hält die gewichtete Summe im Budget', () => {
    for (let active = 2; active <= 20; active++) {
      const [primary, other] = stageFlashScales(active);
      expect(primary).toBeGreaterThan(other);
      const flashTotal = STAGE_FLASH_BASE_ALPHA * (primary + (active - 1) * other);
      expect(flashTotal).toBeLessThanOrEqual(STAGE_FLASH_BUDGET + Number.EPSILON);

      const [tintPrimary, tintOther] = stageTintScales(active);
      expect(tintPrimary).toBeGreaterThan(tintOther);
      const tintTotal = STAGE_TINT_MAX_ALPHA * (tintPrimary + (active - 1) * tintOther);
      expect(tintTotal).toBeLessThanOrEqual(STAGE_TINT_BUDGET + Number.EPSILON);
    }
  });

  it('ist monoton nicht-steigend und endlich', () => {
    let previousFlash = stageFlashScales(1);
    let previousTint = stageTintScales(1);
    for (let active = 2; active <= 50; active++) {
      const flash = stageFlashScales(active);
      const tint = stageTintScales(active);
      expect(flash[0]).toBeLessThanOrEqual(previousFlash[0]);
      expect(flash[1]).toBeLessThanOrEqual(previousFlash[1]);
      expect(tint[0]).toBeLessThanOrEqual(previousTint[0]);
      expect(tint[1]).toBeLessThanOrEqual(previousTint[1]);
      expect([...flash, ...tint].every(Number.isFinite)).toBe(true);
      previousFlash = flash;
      previousTint = tint;
    }
  });

  it('lässt ältere überlappende Bühnen schneller auslaufen, die primäre nicht', () => {
    expect(stageTimeScale(false, false)).toBe(1);
    expect(stageTimeScale(true, true)).toBe(1);
    expect(stageTimeScale(true, false)).toBe(STAGE_OVERLAP_TIME_SCALE);
  });

  it('hält FX-Fenster und Überlappungsbeschleunigung gemeinsam sicher', () => {
    // Solange die jüngere Bühne im FX-Fenster steht, muss jede ältere
    // beschleunigte Bühne vor dem visuellen Ende der jüngeren fertig sein
    // (kürzeste Dauer * Faktor >= längste Dauer). Danach schützt das
    // FX-Fenster: Es ist länger als jede Bühne, und die ältere Bühne hat
    // immer das größere Alter, verlässt die Liste also nie nach der jüngeren.
    const durations = Object.values(VFX_SPECS)
      .map((spec) => spec.stage?.duration ?? 0)
      .filter((ms) => ms > 0);
    expect(durations.length).toBe(16);
    const shortest = Math.min(...durations);
    const longest = Math.max(...durations);
    expect(shortest * STAGE_OVERLAP_TIME_SCALE).toBeGreaterThanOrEqual(longest);
    expect(FX_WINDOW).toBeGreaterThan(longest);
  });

  it('gibt einer einzelnen Bühne die volle Kunstdeckkraft und dimmt nur ältere', () => {
    expect(stageArtScales(0)).toEqual([1, 1]);
    expect(stageArtScales(1)).toEqual([1, 1]);
    for (let active = 2; active <= 20; active++) {
      const [primary, other] = stageArtScales(active);
      expect(primary).toBe(1);
      expect(other).toBeLessThan(1);
      expect(other).toBeGreaterThanOrEqual(STAGE_ART_MIN_SCALE);
      if (active <= 5) {
        // Bis fünf Bühnen bleibt die Summe aller älteren unter dem Gesamtanteil.
        expect(other * (active - 1)).toBeLessThanOrEqual(STAGE_ART_SHARE + Number.EPSILON);
      } else {
        // Darüber greift der Mindestwert, damit keine Bühne unsichtbar wird.
        expect(other).toBe(STAGE_ART_MIN_SCALE);
      }
    }
  });

  it('dimmt ältere Bühnen mit jeder weiteren Überlappung monoton, nie unter den Mindestwert', () => {
    let previous = stageArtScales(2)[1];
    for (let active = 3; active <= 50; active++) {
      const other = stageArtScales(active)[1];
      expect(other).toBeLessThanOrEqual(previous);
      expect(other).toBeGreaterThanOrEqual(STAGE_ART_MIN_SCALE);
      expect(Number.isFinite(other)).toBe(true);
      previous = other;
    }
  });
});

describe('Leuchtbudget überlappender Pixel-Einschläge', () => {
  it('lässt einen einzelnen Einschlag voll und dimmt erst ab zwei', () => {
    expect(impactLightScale(0)).toBe(1);
    expect(impactLightScale(1)).toBe(1);
    for (let active = 2; active <= 20; active++) {
      const scale = impactLightScale(active);
      expect(scale).toBeLessThan(1);
      expect(scale).toBeGreaterThanOrEqual(IMPACT_DIM_MIN);
      // Die Summe wächst höchstens linear mit dem Mindestwert, nicht voll mit.
      expect(scale * active).toBeLessThan(active);
    }
  });

  it('wird mit der Anzahl monoton kleiner und bleibt endlich', () => {
    let previous = impactLightScale(2);
    for (let active = 3; active <= 50; active++) {
      const scale = impactLightScale(active);
      expect(scale).toBeLessThanOrEqual(previous);
      expect(scale).toBeGreaterThanOrEqual(IMPACT_DIM_MIN);
      expect(Number.isFinite(scale)).toBe(true);
      previous = scale;
    }
  });

  it('kennt die sichtbare Dauer jedes Einschlag-Rezepts', () => {
    const ids = classFxRegistry().impact;
    expect(ids.length).toBeGreaterThan(40);
    for (const id of ids) {
      const ms = impactLifeMs(id);
      expect(ms).toBeGreaterThanOrEqual(400);
      expect(ms).toBeLessThanOrEqual(1200);
    }
    expect(impactLifeMs('h3_wellspring')).toBe(495);
    expect(impactLifeMs('r3_raptor')).toBe(815);
    expect(impactLifeMs('r4_primal')).toBe(818);
    expect(impactLifeMs('w3_bladerift')).toBe(861);
    expect(impactLifeMs('w4_champion')).toBe(745);
    expect(impactLifeMs('w4_sunfall')).toBe(1117);
    expect(impactLifeMs('kein_rezept')).toBe(0);
    expect(impactLifeMs('ult_healer_4')).toBe(0);
  });

  it('zählt die späten Nachzügler des Falkensturzes bis zum letzten sichtbaren Pixel', () => {
    // Der Falkensturz hat im Ausklang kurze Lücken: bei 787 ms (T3) bzw.
    // 810 ms (T4) ist kurz nichts zu sehen, danach folgen noch Pixel bis
    // 814 ms bzw. 817 ms. Ein früher Tabellenwert würde diese Bilder nicht
    // mehr ins Leuchtbudget zählen.
    for (const [abilityId, lastVisible] of [
      ['r3_raptor', 814],
      ['r4_primal', 817],
    ] as const) {
      expect(impactLifeMs(abilityId)).toBe(lastVisible + 1);
      const old = impactFx('old', { abilityId, age: lastVisible, x: 700, y: 450 });
      const fresh = impactFx('fresh', { age: 100, x: 700, y: 450 });
      const scales = impactLightScales([old, fresh]);
      expect(scales.has('old'), `${abilityId} bei ${lastVisible} ms nicht gezählt`).toBe(true);
      expect(scales.get('fresh')).toBe(impactLightScale(2));
      const ended = impactLightScales([{ ...old, age: lastVisible + 1 }, fresh]);
      expect(ended.has('old')).toBe(false);
      expect(ended.get('fresh')).toBe(1);
    }
  });

  it('dimmt nur räumlich überlappende Einschläge und lässt getrennte voll', () => {
    const near = [
      impactFx('a'),
      impactFx('b', { x: 700 + IMPACT_OVERLAP_X, y: 450 + IMPACT_OVERLAP_Y }),
    ];
    const nearScales = impactLightScales(near);
    expect(nearScales.size).toBe(2);
    expect(nearScales.get('a')).toBe(impactLightScale(2));
    expect(nearScales.get('b')).toBe(impactLightScale(2));
    expect(nearScales.get('a')).toBeLessThan(1);

    const far = [
      impactFx('left', { x: 250, y: 430 }),
      impactFx('right', { x: 850, y: 430 }),
    ];
    const farScales = impactLightScales(far);
    expect(farScales.get('left')).toBe(1);
    expect(farScales.get('right')).toBe(1);
  });

  it('zählt abgelaufene, ultimate oder andersartige Effekte nicht mit', () => {
    // Kurzer T3-Puls (620 ms) ist bei 700 ms schon vorbei und darf einen
    // frischen Nachbarn nicht mehr dimmen.
    const expired = impactLightScales([
      impactFx('old', { abilityId: 'h3_wellspring', age: 700 }),
      impactFx('new'),
    ]);
    expect(expired.has('old')).toBe(false);
    expect(expired.get('new')).toBe(1);

    // Ein großer T4-Einschlag (1120 ms) leuchtet bei 950 ms noch und zählt.
    const grand = impactLightScales([
      impactFx('big', { abilityId: 'w4_sunfall', age: 950 }),
      impactFx('new'),
    ]);
    expect(grand.get('new')).toBe(impactLightScale(2));

    // Ultimate-Einschläge, Wirken und Zauber gehören nicht ins Budget.
    const other = impactLightScales([
      impactFx('ult', { abilityId: 'ult_healer_4', age: 50 }),
      impactFx('cast', { kind: 'cast', age: 50 }),
      impactFx('new'),
    ]);
    expect(other.has('ult')).toBe(false);
    expect(other.has('cast')).toBe(false);
    expect(other.get('new')).toBe(1);
  });

  it('bleibt für leere oder fehlende FX-Listen leer', () => {
    expect(impactLightScales(undefined).size).toBe(0);
    expect(impactLightScales([]).size).toBe(0);
  });
});
