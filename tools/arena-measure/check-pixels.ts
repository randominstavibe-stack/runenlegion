/**
 * Pixeltreue-Prüfung für die Arena.
 *
 * Vergleicht die aktuelle Renderer-Ausgabe mit festen Referenzwerten:
 *   1. Pixel-Primitive gegen einfache Referenzimplementierungen (exakt)
 *   2. Klassen-FX (Wirken und Einschläge) gegen den Stand vor der Optimierung
 *   3. Einzelne Ultimate-Bühnen gegen den Stand vor der Optimierung
 *   4. Figuren-Tint: enge Ink-Box und Maskenleerung
 *   5. Vollbild-Szenen des Prüfkampfs t4a und alle Hintergrundthemen
 *
 * Aufruf:
 *   npm run check:pixels
 *   npm run check:pixels:update   (Baselines nach beabsichtigten Bildänderungen neu schreiben)
 */
import '../animation-sheet/canvas-shim';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { renderArena } from '../../src/ui/arena/renderer';
import { buildArenaView, type ArenaFx, type ArenaView } from '../../src/ui/arena/timeline';
import { classFxRegistry } from '../../src/ui/arena/classFx';
import { ALL_CLASSES, type ClassId, type StatusId } from '../../src/game/types';
import { ultimateFor } from '../../src/game/data/ultimates';
import { drawSpriteWithStatusTint } from '../../src/ui/arena/figureTint';
import { makeT4aSave } from './fixture';
import { loadFixtureAssets } from './fixture-assets';
import { runPrimitiveChecks } from './primitives-check';

// npm-Skripte laufen immer im Projektwurzelverzeichnis.
const ROOT = process.cwd();
const BASELINE_DIR = join(ROOT, 'tools', 'arena-measure', 'baselines');
const UPDATE_ALL = process.argv.includes('--update');
const UPDATE_SCENES = process.argv.includes('--update-scenes');

const save = makeT4aSave();
const run = save.run!;
const result = run.combatLog!;
const theme = (run.activeCombat?.theme ?? 'forest') as
  | 'forest'
  | 'ruins'
  | 'volcano'
  | 'ice'
  | 'goblin'
  | 'demon';
const THEMES = ['forest', 'ruins', 'volcano', 'ice', 'goblin', 'demon'] as const;
const SCENE_TIMES = [1000, 5000, 7600, 8200, 9000, 12000];
const SCENE_W = 1000;
const SCENE_H = 560;

function readBaseline(name: string): Record<string, string> | null {
  const path = join(BASELINE_DIR, name);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
}

function writeBaseline(name: string, value: Record<string, string>): void {
  mkdirSync(BASELINE_DIR, { recursive: true });
  writeFileSync(join(BASELINE_DIR, name), JSON.stringify(value, null, 1) + '\n');
}

function sha256(data: Uint8ClampedArray): string {
  return createHash('sha256').update(Buffer.from(data.buffer, data.byteOffset, data.byteLength)).digest('hex');
}

/* --------------------------- 2. Klassen-FX --------------------------- */

const CLASS_BY_PREFIX: Record<string, ClassId> = {
  w: 'warrior',
  m: 'mage',
  a: 'assassin',
  r: 'ranger',
  b: 'berserker',
  p: 'paladin',
  h: 'healer',
  s: 'summoner',
};

function fxFingerprint(abilityId: string, kind: 'impact' | 'cast', age: number): string {
  const cid = abilityId[0];
  const classId = CLASS_BY_PREFIX[cid];
  const tier = Number(abilityId[1]) === 4 ? 4 : 3;
  const fx: ArenaFx = {
    id: 'fp',
    kind,
    abilityId,
    x: 500,
    y: 450,
    toX: 720,
    toY: 430,
    classId,
    tier,
    sourceUid: 'p-test',
    age,
  };
  const view: ArenaView = {
    units: [],
    projectiles: [],
    texts: [],
    fx: [fx],
    alivePlayers: 0,
    aliveEnemies: 0,
  };
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as never, { view, theme: 'forest', time: 1000, deploy: false, reducedMotion: false, fxOnly: true });
  return sha256(ctx.getImageData(0, 0, 1000, 560).data as Uint8ClampedArray);
}

function computeFx(): Record<string, string> {
  const reg = classFxRegistry();
  const out: Record<string, string> = {};
  for (const id of reg.impact) {
    for (const age of [30, 120, 260, 420, 600]) out[`impact:${id}:${age}`] = fxFingerprint(id, 'impact', age);
  }
  for (const id of reg.cast) {
    for (const age of [50, 150, 320, 520]) out[`cast:${id}:${age}`] = fxFingerprint(id, 'cast', age);
  }
  return out;
}

/* ------------------------ 3. Einzelne Ultimate-Bühnen ------------------------ */

function singleFingerprint(classId: ClassId, tier: 3 | 4, age: number): string {
  const ult = ultimateFor(classId, tier);
  const fx: ArenaFx = {
    id: 'single',
    kind: 'ultimate',
    x: 420,
    y: 470,
    toX: 640,
    toY: 470,
    classId,
    tier,
    abilityId: ult.id,
    sourceUid: 'p-hero',
    lead: 340,
    age,
  };
  const view: ArenaView = { units: [], projectiles: [], texts: [], fx: [fx], alivePlayers: 1, aliveEnemies: 0 };
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as never, { view, theme: 'forest', time: 1000, deploy: false, fxOnly: true, reducedMotion: false });
  const data = ctx.getImageData(0, 0, 1000, 560).data as Uint8ClampedArray;
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(16)}:${data.length}`;
}

function computeSingles(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const classId of ALL_CLASSES) {
    for (const tier of [3, 4] as const) {
      const ult = ultimateFor(classId, tier);
      const dur = ult.vfx!.stage!.duration;
      const ages = [Math.round(dur * 0.12), Math.round(dur * 0.35), Math.round(dur * 0.6), Math.round(dur * 0.85)];
      for (const age of ages) out[`${ult.id}@${age}`] = singleFingerprint(classId, tier, age);
    }
  }
  return out;
}

/* --------------------------- 5. Vollbild-Szenen --------------------------- */

function renderScene(view: ArenaView, sceneTheme: typeof theme, time: number): string {
  const canvas = createCanvas(SCENE_W, SCENE_H);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as never, { view, theme: sceneTheme, time, deploy: false, reducedMotion: false });
  return sha256(ctx.getImageData(0, 0, SCENE_W, SCENE_H).data as Uint8ClampedArray);
}

function computeScenes(): Record<string, string> {
  const out: Record<string, string> = {};
  const eliteIndex = run.activeCombat?.elite ? (run.activeCombat.eliteIndex ?? 0) : -1;
  const eliteUid = eliteIndex >= 0 ? `e-${eliteIndex}-${run.activeCombat!.enemyIds[eliteIndex]}` : undefined;
  for (const t of SCENE_TIMES) {
    const view = buildArenaView(result, t, eliteUid);
    out[`t4a:${t}`] = renderScene(view, theme, t);
  }
  const empty: ArenaView = { units: [], projectiles: [], texts: [], fx: [], alivePlayers: 0, aliveEnemies: 0 };
  for (const sceneTheme of THEMES) out[`theme:${sceneTheme}`] = renderScene(empty, sceneTheme, 1000);
  return out;
}

/* --------------------------- 4. Figuren-Tint --------------------------- */

function unitAt(x: number, statuses: StatusId[] = ['poison'], shield = 0, id = 'tint'): import('../../src/ui/arena/timeline').ArenaUnitView {
  return {
    uid: `tint-${id}-${x}`,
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
    shield,
    x,
    y: 180,
    facing: 1,
    travel: 0,
    alive: true,
    statuses,
    action: 'idle',
    actionProgress: 0,
    hitFlash: 0,
    critFlash: false,
  };
}

function tintSurface(): CanvasRenderingContext2D {
  const canvas = createCanvas(300, 220);
  const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = '#101010';
  ctx.fillRect(0, 0, 300, 220);
  return ctx;
}

function tintChecks(): { total: number; failures: string[] } {
  const failures: string[] = [];
  const body = (target: CanvasRenderingContext2D, x: number, tall: boolean) => {
    target.fillStyle = '#ffffff';
    target.fillRect(x - 10, 180 - (tall ? 80 : 40), 20, tall ? 80 : 40);
  };

  // Enge Ink-Box muss pixelgleich zur großen Box sein.
  {
    const u = unitAt(150);
    const paint = (target: CanvasRenderingContext2D) => {
      body(target, u.x, false);
      target.globalAlpha = 0.5;
      target.fillStyle = '#4488ff';
      target.fillRect(u.x - 15, 180 - 30, 30, 10);
      target.globalAlpha = 1;
    };
    const loose = tintSurface();
    drawSpriteWithStatusTint(loose, u, 80, 30, 0, true, paint);
    const tight = tintSurface();
    drawSpriteWithStatusTint(tight, u, 80, 30, 0, true, paint, { w: 60, h: 80 });
    const a = loose.getImageData(0, 0, 300, 220).data;
    const b = tight.getImageData(0, 0, 300, 220).data;
    let diff = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) diff++;
    }
    if (diff) failures.push(`Tint-Box: ${diff} Pixel verschieden`);
  }

  // Zwei Figuren hintereinander: die Maske darf keine Reste der ersten zeigen.
  for (const variant of [
    { label: 'Gift', statuses: ['poison'] as StatusId[], shield: 0 },
    { label: 'Schild', statuses: [] as StatusId[], shield: 40 },
  ]) {
    const ctx = tintSurface();
    const a = unitAt(70, variant.statuses, variant.shield, 'a');
    const b = unitAt(190, variant.statuses, variant.shield, 'b');
    drawSpriteWithStatusTint(ctx, a, 80, 30, 0, true, (target) => body(target, a.x, true));
    drawSpriteWithStatusTint(ctx, b, 80, 30, 0, true, (target) => body(target, b.x, false));
    const data = ctx.getImageData(0, 0, 300, 220).data;
    let leftovers = 0;
    for (let y = b.y - 80; y < b.y - 44; y++) {
      for (let x = b.x - 14; x <= b.x + 14; x++) {
        const i = (y * 300 + x) * 4;
        if (Math.abs(data[i] - 16) > 6 || Math.abs(data[i + 1] - 16) > 6 || Math.abs(data[i + 2] - 16) > 6) leftovers++;
      }
    }
    if (leftovers) failures.push(`Tint-Reste (${variant.label}): ${leftovers} Pixel`);
  }

  return { total: 3, failures };
}

/* ------------------------------ Ablauf ------------------------------ */

function compare(
  label: string,
  name: string,
  current: Record<string, string>,
  update: boolean,
): { passed: boolean; total: number; changed: string[]; missing: boolean } {
  if (update) {
    writeBaseline(name, current);
    console.log(`${label}: ${Object.keys(current).length} Referenzwerte geschrieben (${name})`);
    return { passed: true, total: Object.keys(current).length, changed: [], missing: false };
  }
  const base = readBaseline(name);
  if (!base) {
    console.log(`${label}: FEHLER – Baseline ${name} fehlt. Einmal \`npm run check:pixels:update\` ausführen.`);
    return { passed: false, total: 0, changed: ['Baseline fehlt'], missing: true };
  }
  const keys = new Set([...Object.keys(base), ...Object.keys(current)]);
  const changed: string[] = [];
  for (const key of keys) {
    if (base[key] !== current[key]) changed.push(key);
  }
  const total = Object.keys(base).length;
  const ok = changed.length === 0;
  console.log(`${label}: ${total} geprüft, ${changed.length} verändert${ok ? '' : ' -> FEHLER'}`);
  for (const key of changed.slice(0, 15)) console.log(`  geändert: ${key}`);
  if (changed.length > 15) console.log(`  ... und ${changed.length - 15} weitere`);
  return { passed: ok, total, changed, missing: false };
}

async function main(): Promise<void> {
  await loadFixtureAssets(run);
  console.log('Runenlegion – Pixeltreue der Arena');
  console.log('');

  const prim = runPrimitiveChecks();
  console.log(`Pixel-Primitive: ${prim.total - prim.failed}/${prim.total} exakt${prim.failed ? ' -> FEHLER' : ''}`);
  for (const f of prim.failures.slice(0, 10)) console.log(`  ${f}`);

  const tint = tintChecks();
  const tintOk = tint.failures.length === 0;
  console.log(`Figuren-Tint: ${tint.total - tint.failures.length}/${tint.total} bestanden${tintOk ? '' : ' -> FEHLER'}`);
  for (const f of tint.failures.slice(0, 10)) console.log(`  ${f}`);

  const fx = compare('Klassen-FX (477 Fingerabdrücke)', 'fx.json', computeFx(), UPDATE_ALL);
  const singles = compare('Ultimate-Einzelbühnen', 'ult-single.json', computeSingles(), UPDATE_ALL);
  const scenes = compare(
    'Vollbild-Szenen (t4a + Themen)',
    'scenes.json',
    computeScenes(),
    UPDATE_ALL || UPDATE_SCENES,
  );

  const ok = prim.failed === 0 && tintOk && fx.passed && singles.passed && scenes.passed;
  console.log('');
  console.log(
    ok
      ? UPDATE_ALL
        ? 'Ergebnis: OK – Baselines aktualisiert.'
        : UPDATE_SCENES
          ? 'Ergebnis: OK – Szenen-Baseline aktualisiert.'
          : 'Ergebnis: OK – Pixel unverändert.'
      : 'Ergebnis: FEHLER – mindestens eine Prüfung ist abweichend.',
  );
  if (!ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
