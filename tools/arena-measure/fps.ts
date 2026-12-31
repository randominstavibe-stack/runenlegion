/**
 * FPS-Ersatzmessung des Arena-Renderers unter Node (Canvas ohne Browser).
 *
 * Misst für den festen Prüfkampf t4a die reine Rechenzeit pro Bild
 * (buildArenaView + renderArena) bei 60 Schritten pro Sekunde. Aus der
 * mittleren Bildzeit ergibt sich die mögliche Bildrate (1000 / ms). Die
 * Messung ist auf jedem Rechner wiederholbar und zeigt Verbesserungen im
 * Renderer direkt; sie enthält aber keine Browserdarstellung. Die echte
 * Bildrate im Browser misst `npm run measure:fps:live`.
 *
 * Aufruf:
 *   npm run measure:fps
 *   npm run measure:fps -- --json .cache/arena-measure/vorher.json
 *   npm run measure:fps -- --compare .cache/arena-measure/vorher.json
 *   npm run measure:fps -- --width 800
 */
import '../animation-sheet/canvas-shim';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { renderArena } from '../../src/ui/arena/renderer';
import { buildArenaView, fightOutroMs } from '../../src/ui/arena/timeline';
import { makeT4aSave } from './fixture';
import { loadFixtureAssets } from './fixture-assets';
import {
  MEASURE_DURATION_MS,
  MEASURE_WINDOWS,
  computeStats,
  round,
  type Stats,
} from './shared';

const args = process.argv.slice(2);
function argValue(name: string): string | undefined {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const next = args[i + 1];
  if (next === undefined || next.startsWith('--')) {
    console.error(`Fehler: ${name} braucht einen Wert.`);
    process.exit(2);
  }
  return next;
}

const rawWidth = argValue('--width');
const WIDTH = rawWidth === undefined ? 1000 : Math.round(Number(rawWidth));
if (!Number.isFinite(WIDTH) || WIDTH < 400) {
  console.error('Fehler: --width braucht eine Zahl ab 400 (z. B. --width 800).');
  process.exit(2);
}
const HEIGHT = Math.round((WIDTH * 560) / 1000);
const JSON_PATH = argValue('--json');
const COMPARE_PATH = argValue('--compare');

interface WindowStats extends Stats {
  label: string;
  frames: number;
}

interface SecondStats extends Stats {
  second: number;
  frames: number;
}

interface Report {
  tool: 'arena-fps-node';
  version: 1;
  fixture: 't4a';
  width: number;
  height: number;
  stepMs: number;
  frames: number;
  windows: Record<string, WindowStats>;
  perSecond: SecondStats[];
}

const save = makeT4aSave();
const run = save.run!;
const result = run.combatLog!;

async function main(): Promise<void> {
  await loadFixtureAssets(run);
  const eliteIndex = run.activeCombat?.elite ? (run.activeCombat.eliteIndex ?? 0) : -1;
  const eliteUid = eliteIndex >= 0 ? `e-${eliteIndex}-${run.activeCombat!.enemyIds[eliteIndex]}` : undefined;
  const theme = (run.activeCombat?.theme ?? 'forest') as
    | 'forest'
    | 'ruins'
    | 'volcano'
    | 'ice'
    | 'goblin'
    | 'demon';
  const endMs = Math.min(MEASURE_DURATION_MS, Math.round(result.durationMs + fightOutroMs(result)));
  const stepMs = 1000 / 60;
  const times: number[] = [];
  for (let t = 0; t <= endMs; t += stepMs) times.push(t);

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  const renderFrame = (t: number) => {
    const view = buildArenaView(result, t, eliteUid);
    renderArena(ctx as never, {
      view,
      theme,
      time: t,
      deploy: false,
      reducedMotion: false,
    });
  };

  // Aufwärmen: Hintergrund, Filterleinwände und Bilddaten-Caches füllen.
  for (const t of times) renderFrame(t);

  const samples: Array<{ t: number; ms: number }> = [];
  for (const t of times) {
    const start = performance.now();
    renderFrame(t);
    samples.push({ t, ms: performance.now() - start });
  }

  const windows: Record<string, WindowStats> = {};
  for (const w of MEASURE_WINDOWS) {
    const vals = samples.filter((s) => s.t >= w.from && s.t < w.to).map((s) => s.ms);
    windows[w.key] = { label: w.label, frames: vals.length, ...computeStats(vals) };
  }

  const perSecond: SecondStats[] = [];
  for (let start = 0; start < endMs; start += 1000) {
    const vals = samples.filter((s) => s.t >= start && s.t < start + 1000).map((s) => s.ms);
    if (!vals.length) continue;
    perSecond.push({ second: start / 1000, frames: vals.length, ...computeStats(vals) });
  }

  const totalFrames = samples.length;
  const report: Report = {
    tool: 'arena-fps-node',
    version: 1,
    fixture: 't4a',
    width: WIDTH,
    height: HEIGHT,
    stepMs: round(stepMs),
    frames: totalFrames,
    windows,
    perSecond,
  };

  console.log('Runenlegion – Renderer-Bildzeit (Node/Canvas, ohne Browser)');
  console.log(`Prüfkampf t4a · ${WIDTH}×${HEIGHT} px · ${totalFrames} Bilder · ${stepMs.toFixed(2)} ms Schritt`);
  console.log('');
  console.log('Fenster                  Bilder   Ø ms    p95 ms   max ms   entspricht fps');
  for (const w of MEASURE_WINDOWS) {
    const s = windows[w.key];
    console.log(
      `${w.label.padEnd(24)} ${String(s.frames).padStart(6)} ${s.avgMs.toFixed(2).padStart(7)} ${s.p95Ms.toFixed(2).padStart(8)} ${s.maxMs.toFixed(2).padStart(8)} ${s.fps.toFixed(1).padStart(13)}`,
    );
  }
  console.log('');
  console.log('Pro Sekunde:');
  console.log('  s     Bilder   Ø ms    p95 ms   entspricht fps');
  for (const s of perSecond) {
    console.log(
      `  ${String(s.second).padStart(2)} ${String(s.frames).padStart(8)} ${s.avgMs.toFixed(2).padStart(7)} ${s.p95Ms.toFixed(2).padStart(8)} ${s.fps.toFixed(1).padStart(13)}`,
    );
  }

  if (COMPARE_PATH) {
    if (!existsSync(COMPARE_PATH)) {
      console.log(`\nVergleich: Datei ${COMPARE_PATH} fehlt.`);
    } else {
      const base = JSON.parse(readFileSync(COMPARE_PATH, 'utf8')) as Partial<Report>;
      if (base.tool !== 'arena-fps-node' || !base.windows) {
        console.log(`\nVergleich: ${COMPARE_PATH} ist keine Renderer-Messung.`);
      } else {
        console.log(`\nVergleich mit ${COMPARE_PATH} (${base.width}×${base.height}):`);
        console.log('Fenster                  Referenz fps   aktuell fps   Änderung');
        for (const w of MEASURE_WINDOWS) {
          const old = base.windows[w.key];
          const cur = windows[w.key];
          if (!old) continue;
          const delta = ((cur.fps - old.fps) / old.fps) * 100;
          console.log(
            `${w.label.padEnd(24)} ${old.fps.toFixed(1).padStart(12)} ${cur.fps.toFixed(1).padStart(14)} ${(delta >= 0 ? '+' : '') + delta.toFixed(1) + ' %'}`,
          );
        }
        if (base.width !== WIDTH || base.height !== HEIGHT) {
          console.log('Hinweis: Die Bildgrößen unterscheiden sich; der Vergleich ist nur eingeschränkt aussagekräftig.');
        }
      }
    }
  }

  if (JSON_PATH) {
    mkdirSync(dirname(resolve(JSON_PATH)), { recursive: true });
    writeFileSync(resolve(JSON_PATH), JSON.stringify(report, null, 2) + '\n');
    console.log(`\nGespeichert: ${JSON_PATH}`);
  }

  console.log('\nEchte Bildrate im Browser messen: npm run measure:fps:live');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
