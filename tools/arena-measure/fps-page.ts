/**
 * Browser-Harness: misst die echte Bildrate (requestAnimationFrame) des
 * laufenden Arena-Kampfs mit dem festen Prüfkampf t4a.
 *
 * Der Ablauf ahmt das echte Spiel nach: Der Spielstand wird in localStorage
 * gelegt, die echte App startet, „Run fortsetzen“ wird ausgelöst und der
 * Kampf läuft bei 1× bis 15,5 s. Danach werden die Fenster Ruhig,
 * Doppel-Ult und Dicht ausgewertet und den historischen Referenzwerten
 * gegenübergestellt. Der ursprüngliche Spielstand wird am Ende
 * wiederhergestellt.
 */
import '../../src/styles.css';
import reference from './baselines/fps-reference.json';
import { makeT4aSave } from './fixture';
import {
  MEASURE_DURATION_MS,
  MEASURE_WINDOWS,
  computeStats,
  round,
  type Stats,
} from './shared';

interface Sample {
  t: number;
  interval: number;
}

interface WindowStats extends Stats {
  label: string;
  frames: number;
}

interface LiveReport {
  tool: 'arena-fps-live';
  version: 1;
  fixture: 't4a';
  durationMs: number;
  phaseChecks: number;
  viewport: { width: number; height: number; dpr: number };
  canvas: { cssWidth: number; cssHeight: number; width: number; height: number };
  frames: number;
  long33: number;
  long50: number;
  windows: Record<string, WindowStats>;
  perSecond: Array<{ second: number; frames: number } & Stats>;
}

const SAVE_KEY = 'runenlegion.save.v1';
const LAST_KEY = 'runenlegion.fps-harness.last';

function nextFrame(): Promise<number> {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

/** Stellt sicher, dass wirklich der laufende Kampf und nicht Aufstellung oder Ergebnis gemessen wird. */
function assertFightRunning(stage: string): void {
  if (!document.querySelector('canvas.arena-canvas')) {
    throw new Error(`Arena-Leinwand fehlt (${stage}).`);
  }
  if (document.querySelector('.arena-result')) {
    throw new Error(`Der Kampf war bereits beendet (${stage}).`);
  }
  if (!document.querySelector('.combat-controls')) {
    throw new Error(`Die Kampfsteuerung fehlt (${stage}).`);
  }
}

async function waitForCanvas(): Promise<HTMLCanvasElement> {
  const deadline = performance.now() + 12000;
  for (;;) {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.arena-canvas');
    if (canvas && canvas.clientWidth > 0 && canvas.width > 0) {
      await nextFrame();
      assertFightRunning('beim Start');
      return canvas;
    }
    if (performance.now() > deadline) throw new Error('Arena-Leinwand erschien nicht.');
    await nextFrame();
  }
}

async function recordFrames(): Promise<Sample[]> {
  const samples: Sample[] = [];
  let first = 0;
  let last = 0;
  let checkedStart = false;
  let checkedMid = false;
  let checkedLate = false;
  await new Promise<void>((resolve, reject) => {
    const step = (ts: number) => {
      try {
        if (!first) {
          first = ts;
          last = ts;
        } else {
          samples.push({ t: round(ts - first, 1), interval: round(ts - last, 1) });
          last = ts;
        }
        const elapsed = ts - first;
        if (!checkedStart && elapsed >= 1000) {
          assertFightRunning('bei 1 s');
          checkedStart = true;
        }
        if (!checkedMid && elapsed >= 6000) {
          assertFightRunning('bei 6 s');
          checkedMid = true;
        }
        if (!checkedLate && elapsed >= 11000) {
          assertFightRunning('bei 11 s');
          checkedLate = true;
        }
        if (elapsed >= MEASURE_DURATION_MS) resolve();
        else requestAnimationFrame(step);
      } catch (err) {
        reject(err);
      }
    };
    requestAnimationFrame(step);
  });
  return samples;
}

function reportError(err: unknown): void {
  const panel = document.getElementById('fps-panel')!;
  const host = document.getElementById('fps-root');
  if (host) host.style.display = 'none';
  panel.classList.add('is-visible');
  panel.innerHTML = `<h1>FPS-Messung fehlgeschlagen</h1><p>${String(err instanceof Error ? err.message : err)}</p>`;
  document.getElementById('fps-running')?.remove();
  (window as unknown as { __fpsError?: string }).__fpsError = String(err);
}

function deltaCell(current: number, baseline?: number): string {
  if (baseline === undefined) return '–';
  const delta = ((current - baseline) / Math.max(0.001, baseline)) * 100;
  const cls = delta >= 0 ? 'fps-good' : 'fps-bad';
  return `<span class="${cls}">${delta >= 0 ? '+' : ''}${delta.toFixed(0)} %</span>`;
}

function renderReport(report: LiveReport, previous: LiveReport | null): void {
  const panel = document.getElementById('fps-panel')!;
  const refBefore = reference.vorher.windows as Record<string, { fps: number }>;
  const refAfter = reference.nachher.windows as Record<string, { fps: number }>;
  const prevWindows = previous?.windows ?? {};

  const windowRows = MEASURE_WINDOWS.map((w) => {
    const cur = report.windows[w.key];
    const prevFps = previous ? prevWindows[w.key]?.fps : undefined;
    return `<tr>
      <td>${w.label}</td>
      <td><b>${cur.fps.toFixed(1)}</b></td>
      <td>${prevFps !== undefined ? prevFps.toFixed(1) : '–'}</td>
      <td>${deltaCell(cur.fps, prevFps)}</td>
      <td>${cur.avgMs.toFixed(1)}</td>
      <td>${cur.p95Ms.toFixed(1)}</td>
      <td>${cur.frames}</td>
      <td>${refBefore[w.key]?.fps.toFixed(1) ?? '–'}</td>
      <td>${refAfter[w.key]?.fps.toFixed(1) ?? '–'}</td>
    </tr>`;
  }).join('');

  const secondRows = report.perSecond
    .map(
      (s) => `<tr>
        <td>${s.second}–${s.second + 1} s</td>
        <td>${s.fps.toFixed(1)}</td>
        <td>${s.avgMs.toFixed(1)}</td>
        <td>${s.p95Ms.toFixed(1)}</td>
        <td>${s.frames}</td>
      </tr>`,
    )
    .join('');

  const canvasInfo = `${report.canvas.cssWidth}×${report.canvas.cssHeight} CSS-px, Leinwand ${report.canvas.width}×${report.canvas.height} px`;

  panel.innerHTML = `
    <h1>FPS-Messung im Browser – Prüfkampf t4a</h1>
    <p>Gemessen wurden echte Browserbilder (requestAnimationFrame) der laufenden Arena über ${(
      report.durationMs / 1000
    ).toFixed(1)} s bei 1×. Die Tabelle zeigt die Bildrate pro Abschnitt; höhere Werte sind besser.</p>
    <div class="fps-meta">
      Fenster: ${report.viewport.width}×${report.viewport.height} CSS-px · Gerätepixelverhältnis ${report.viewport.dpr} · Arena: ${canvasInfo}<br />
      Bilder gesamt: ${report.frames} · über 33 ms: ${report.long33} (${((report.long33 / Math.max(1, report.frames)) * 100).toFixed(1)} %) · über 50 ms: ${report.long50} (${((report.long50 / Math.max(1, report.frames)) * 100).toFixed(1)} %)
    </div>
    <h2>Abschnitte im Vergleich</h2>
    <div class="fps-table-wrap">
    <table>
      <thead>
        <tr>
          <th>Abschnitt</th>
          <th>Dieser Lauf fps</th>
          <th>Letzter Lauf fps</th>
          <th>Änderung</th>
          <th>Ø ms</th>
          <th>p95 ms</th>
          <th>Bilder</th>
          <th>Vorher (Referenz)*</th>
          <th>Nachher (Zwischenstand)*</th>
        </tr>
      </thead>
      <tbody>${windowRows}</tbody>
    </table>
    </div>
    <p>* Die Referenzwerte stammen aus früheren Messungen in einem Cloud-Browser mit Software-Darstellung
      (1440×900) und mit zusätzlicher Zeitmessung um jedes drawImage. Sie sind daher nicht eins zu eins mit
      diesem Lauf (einfache Bildmessung) vergleichbar. „Vorher“ ist der Stand vor der Optimierung,
      „Nachher“ ein Zwischenstand der Optimierung, nicht der letzte Stand. Der Vorher-Lauf endete nach 11,8 s,
      der Abschnitt „Dicht“ deckt dort also nur 10,5–11,8 s ab. Absolute Werte hängen von Rechner, Browser und
      Fenstergröße ab; vergleiche deshalb vor allem „Letzter Lauf“ mit „Dieser Lauf“ auf demselben Gerät.
      Einzelne Läufe schwanken um einige Prozent; für einen belastbaren Vergleich zwei- bis dreimal messen.
      Geprüft wurde bei 1 s, 6 s und 11 s, dass der Kampf wirklich läuft.</p>
    <h2>Bildrate pro Sekunde</h2>
    <div class="fps-table-wrap">
    <table>
      <thead><tr><th>Sekunde</th><th>fps</th><th>Ø ms</th><th>p95 ms</th><th>Bilder</th></tr></thead>
      <tbody>${secondRows}</tbody>
    </table>
    </div>
    <div class="fps-actions">
      <button id="fps-again" type="button">Erneut messen</button>
      <button id="fps-download" type="button">Ergebnis als JSON herunterladen</button>
    </div>
  `;
  panel.classList.add('is-visible');
  document.getElementById('fps-running')?.remove();
  document.getElementById('fps-again')?.addEventListener('click', () => location.reload());
  document.getElementById('fps-download')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'runenlegion-fps-live.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

async function main(): Promise<void> {
  const originalSave = localStorage.getItem(SAVE_KEY);
  let root: { unmount: () => void } | null = null;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(makeT4aSave()));

    const React = await import('react');
    const { createRoot } = await import('react-dom/client');
    const { default: App } = await import('../../src/App');
    const { gameStore } = await import('../../src/game/store');

    const host = document.getElementById('fps-root')!;
    root = createRoot(host);
    root.render(React.createElement(App));
    await new Promise((r) => setTimeout(r, 50));
    gameStore.continueRun();

    const canvas = await waitForCanvas();
    const samples = await recordFrames();

    const canvasInfo = {
      cssWidth: Math.round(canvas.clientWidth),
      cssHeight: Math.round(canvas.clientHeight),
      width: canvas.width,
      height: canvas.height,
    };

    // Spielstand sofort wiederherstellen und die App abbauen, damit die
    // Ergebnisanzeige nicht von der weiterlaufenden Arena belastet wird.
    if (originalSave === null) localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, originalSave);
    root?.unmount();
    root = null;
    host.style.display = 'none';

    const all = samples.map((s) => s.interval);
    const windows: Record<string, WindowStats> = {};
    for (const w of MEASURE_WINDOWS) {
      const iv = samples.filter((s) => s.t >= w.from && s.t < w.to).map((s) => s.interval);
      windows[w.key] = { label: w.label, frames: iv.length, ...computeStats(iv) };
    }
    const perSecond: LiveReport['perSecond'] = [];
    for (let sec = 0; sec < Math.ceil(MEASURE_DURATION_MS / 1000); sec++) {
      const iv = samples.filter((s) => s.t >= sec * 1000 && s.t < (sec + 1) * 1000).map((s) => s.interval);
      if (!iv.length) continue;
      perSecond.push({ second: sec, frames: iv.length, ...computeStats(iv) });
    }

    const report: LiveReport = {
      tool: 'arena-fps-live',
      version: 1,
      fixture: 't4a',
      durationMs: MEASURE_DURATION_MS,
      phaseChecks: 4,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: round(window.devicePixelRatio || 1, 2),
      },
      canvas: canvasInfo,
      frames: samples.length,
      long33: all.filter((v) => v > 33.4).length,
      long50: all.filter((v) => v > 50).length,
      windows,
      perSecond,
    };

    let previous: LiveReport | null = null;
    try {
      const raw = localStorage.getItem(LAST_KEY);
      if (raw) previous = JSON.parse(raw) as LiveReport;
    } catch {
      previous = null;
    }
    localStorage.setItem(LAST_KEY, JSON.stringify(report));

    (window as unknown as { __fpsResult?: LiveReport }).__fpsResult = report;
    renderReport(report, previous);
    (window as unknown as { __fpsDone?: boolean }).__fpsDone = true;
  } catch (err) {
    if (originalSave === null) localStorage.removeItem(SAVE_KEY);
    else localStorage.setItem(SAVE_KEY, originalSave);
    try {
      root?.unmount();
    } catch {
      // ignorieren
    }
    reportError(err);
  }
}

void main();
