/**
 * GIF-Übersicht der neuen Magier-T3-Fähigkeiten.
 *
 * Nutzt den echten Arena-Renderer mit den gebackenen Sprites, der Ruinen-Halle
 * und den neuen Pixel-Frame-Effekten. Wirken, Einschläge und Trefferblitz
 * sitzen auf demselben Zeitpunkt; die Vorlaufzeit `lead` folgt der Formel aus
 * dem Kampf. Für die Lesbarkeit der Übersicht fliegt das Prisma-Geschoss des
 * Grundangriffs 200 ms statt 120 ms, und die Ultima nutzt den größten realen
 * Vorlauf (340 ms bei weiter Entfernung), damit das Öffnen des Lochs sichtbar
 * bleibt.
 *
 * Aufruf:
 *   npx esbuild tools/mage-t3-gifs.ts --bundle --platform=node --format=esm \
 *     --target=node22 --outfile=.cache/mage-t3-gifs/build-gifs.mjs \
 *     --external:@napi-rs/canvas && node .cache/mage-t3-gifs/build-gifs.mjs
 *   # Storyboard-PNGs zur Sichtprüfung: GIF_PREVIEW=1 node .cache/mage-t3-gifs/build-gifs.mjs
 *
 * Schreibt GIFs nach artifacts/mage-t3/gifs und Standbilder (Poster) nach
 * artifacts/mage-t3/posters. `tools/mage-t3-sheet.ts` baut sie danach in die
 * bestehende Fähigkeiten-Übersicht (artifacts/animation-sheet) ein.
 */
import './animation-sheet/canvas-shim';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GIFEncoder, quantize, applyPalette } from '../public/animations/lib/gifenc.esm.js';
import { renderArena } from '../src/ui/arena/renderer';
import { framesFor, getSprite } from '../src/ui/arena/assets';
import { enemyFramesFor, getEnemyArt } from '../src/ui/arena/enemyAssets';
import type { ArenaFx, ArenaProjectileView, ArenaUnitView } from '../src/ui/arena/timeline';
import { makeCanvas } from './animation-sheet/canvas-shim';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT_DIR = join(ROOT, 'artifacts', 'mage-t3', 'gifs');
const POSTER_DIR = join(ROOT, 'artifacts', 'mage-t3', 'posters');
const PREVIEW_DIR = join(ROOT, '.cache', 'mage-t3-gifs', 'preview');

const ARENA_W = 1000;
const ARENA_H = 560;
// Ausschnitt um Wirker und Gegner: hält auch die Schockwellen der Ultima.
const CROP = { x: 260, y: 140, w: 620, h: 410 };
const FPS = 20;
const COLORS = 96;

// Gleiche Bühnenplätze wie im Animationsblatt, damit die GIFs vergleichbar bleiben.
const CASTER = { x: 420, y: 470 };
const FRONT = { uid: 'e-front', x: 590, y: 470 };
const MID = { uid: 'e-mid', x: 520, y: 438 };
const BACK = { uid: 'e-back', x: 675, y: 426 };

const ARCANE = 'arcane' as const;

interface EnemySpec {
  uid: string;
  x: number;
  y: number;
  /** Trefferzeit in ms ab Clip-Start. */
  hitAt: number;
  hpBefore: number;
  hpAfter: number;
}

interface ClipSpec {
  file: string;
  title: string;
  action: 'attack' | 'cast' | 'ultimate';
  /** Wirkfenster der Wirker-Pose. */
  actionMs: number;
  durationMs: number;
  /** Standbild-Zeitpunkt für das Poster (ms ab Clip-Start). */
  posterMs: number;
  enemies: EnemySpec[];
  fx: (elapsed: number) => ArenaFx[];
  projectiles?: (elapsed: number) => ArenaProjectileView[];
  /** Zeitpunkte (ms) für das Storyboard-PNG zur Sichtprüfung. */
  preview: number[];
}

function wait(ms: number): Promise<void> {
  return new Promise((resolveWait) => setTimeout(resolveWait, ms));
}

function unit(
  overrides: Partial<ArenaUnitView> & Pick<ArenaUnitView, 'uid' | 'name' | 'side' | 'x' | 'y' | 'maxHp' | 'hp' | 'tier'>,
): ArenaUnitView {
  return {
    sprite: null,
    isBoss: false,
    isElite: false,
    phase: 1,
    shield: 0,
    facing: overrides.side === 'player' ? 1 : -1,
    travel: 0,
    alive: true,
    statuses: [],
    action: 'idle',
    actionProgress: 0,
    hitFlash: 0,
    critFlash: false,
    ...overrides,
  } as ArenaUnitView;
}

function hitState(elapsed: number, hitAt: number) {
  const age = elapsed - hitAt;
  if (age < 0 || age > 300) return { action: 'idle' as const, progress: 0, flash: 0 };
  return {
    action: 'hit' as const,
    progress: Math.min(1, age / 300),
    flash: age < 260 ? 1 - age / 260 : 0,
  };
}

async function preload(): Promise<void> {
  const states = ['attack', 'cast', 'ultimate', 'idle', 'hit'] as const;
  getSprite('mage', 3);
  for (const state of states) framesFor('mage', 3, state);
  getEnemyArt('knight');
  enemyFramesFor('knight', 'idle');
  enemyFramesFor('knight', 'hit');
  const deadline = Date.now() + 15000;
  for (;;) {
    let ready = !!getSprite('mage', 3) && !!getEnemyArt('knight');
    for (const state of states) if (framesFor('mage', 3, state).length === 0) ready = false;
    if (enemyFramesFor('knight', 'idle').length === 0) ready = false;
    if (enemyFramesFor('knight', 'hit').length === 0) ready = false;
    if (ready) return;
    if (Date.now() > deadline) throw new Error('Assets der Magier-T3-GIFs wurden nicht rechtzeitig geladen');
    await wait(25);
  }
}

interface Point {
  x: number;
  y: number;
}

function castFx(abilityId: string, target: Point, lead: number, age: number): ArenaFx {
  return {
    id: 'cast',
    kind: 'cast',
    x: CASTER.x,
    y: CASTER.y,
    toX: target.x,
    toY: target.y,
    element: ARCANE,
    classId: 'mage',
    tier: 3,
    abilityId,
    sourceUid: 'p-hero',
    lead,
    age,
  };
}

function impactFx(abilityId: string, target: Point, age: number, strong = false): ArenaFx {
  return {
    id: `impact-${target.x}-${target.y}`,
    kind: 'impact',
    x: target.x,
    y: target.y,
    element: ARCANE,
    classId: 'mage',
    tier: 3,
    abilityId,
    sourceUid: 'p-hero',
    strong: strong || undefined,
    age,
  };
}

/** Realer Vorlauf bis zum Treffer: min(Kappe, clamp(Distanz / 1.3, 140, 620)). */
function realLead(from: Point, to: Point, cap: number): number {
  const travel = Math.max(140, Math.min(620, Math.hypot(to.x - from.x, to.y - from.y) / 1.3));
  return Math.round(Math.min(cap, travel));
}

// ── Splitterstrahl (Standardangriff) ────────────────────────────────────────
// Wie im Kampf gibt es genau ein Prisma-Geschoss auf das Primärziel; der
// Sekundärtreffer auf den nächsten Gegner fällt auf denselben Tick, ohne
// eigenes Geschoss. Der Flug dauert hier 200 ms statt 120 ms, damit das neue
// Geschoss in mehreren Frames klar zu sehen ist.
const BASIC_HIT = 200;

function prismBolt(
  uid: string,
  t0: number,
  t1: number,
  from: Point,
  to: Point,
  targetUid: string,
  elapsed: number,
): ArenaProjectileView | null {
  if (elapsed < t0 || elapsed > t1) return null;
  const q = Math.max(0, Math.min(1, (elapsed - t0) / (t1 - t0)));
  return {
    uid,
    kind: 'prism',
    t0,
    t1,
    x0: from.x,
    y0: from.y,
    x1: to.x,
    y1: to.y,
    sourceUid: 'p-hero',
    targetUid,
    progress: q,
    x: from.x + (to.x - from.x) * q,
    y: from.y + (to.y - from.y) * q - Math.sin(q * Math.PI) * 22,
  };
}

const splitterstrahl: ClipSpec = {
  file: 'magier-t3-splitterstrahl.gif',
  title: 'Splitterstrahl (Standardangriff)',
  action: 'attack',
  actionMs: 460,
  durationMs: 700,
  posterMs: 150,
  enemies: [
    { ...FRONT, hitAt: BASIC_HIT, hpBefore: 330, hpAfter: 288 },
    { ...BACK, hitAt: BASIC_HIT, hpBefore: 330, hpAfter: 310 },
  ],
  projectiles: (elapsed) => {
    const bolt = prismBolt('proj-1', 40, BASIC_HIT, { x: CASTER.x, y: CASTER.y - 38 }, { x: FRONT.x, y: FRONT.y - 38 }, FRONT.uid, elapsed);
    return bolt ? [bolt] : [];
  },
  fx: () => [],
  preview: [0, 80, 140, 200, 260, 320, 420, 560],
};

// ── Prismenkerker ───────────────────────────────────────────────────────────
const CAGE_HIT = realLead(CASTER, FRONT, 220);
const CAGE_DURATION = Math.round((CAGE_HIT + 980 + 60) / 50) * 50;

const prismenkerker: ClipSpec = {
  file: 'magier-t3-prismenkerker.gif',
  title: 'Prismenkerker',
  action: 'cast',
  actionMs: 620,
  durationMs: CAGE_DURATION,
  posterMs: 400,
  enemies: [{ ...FRONT, hitAt: CAGE_HIT, hpBefore: 330, hpAfter: 200 }],
  fx: (elapsed) => {
    const out: ArenaFx[] = [castFx('m3_prismcage', FRONT, CAGE_HIT, elapsed)];
    if (elapsed >= CAGE_HIT) out.push(impactFx('m3_prismcage', FRONT, elapsed - CAGE_HIT));
    return out;
  },
  preview: [0, 70, 140, 230, 360, 520, 800, 1000],
};

// ── Konjunktion ─────────────────────────────────────────────────────────────
const CONJ_HIT = realLead(CASTER, FRONT, 220);
const CONJ_DURATION = Math.round((CONJ_HIT + 920 + 60) / 50) * 50;

const KONJ_TARGETS = [FRONT, MID, BACK];

const konjunktion: ClipSpec = {
  file: 'magier-t3-konjunktion.gif',
  title: 'Konjunktion',
  action: 'cast',
  actionMs: 620,
  durationMs: CONJ_DURATION,
  posterMs: 300,
  enemies: KONJ_TARGETS.map((target) => ({
    ...target,
    hitAt: CONJ_HIT,
    hpBefore: 330,
    hpAfter: 238,
  })),
  fx: (elapsed) => {
    const out: ArenaFx[] = [castFx('m3_conjunction', FRONT, CONJ_HIT, elapsed)];
    if (elapsed >= CONJ_HIT) {
      for (const target of KONJ_TARGETS) out.push(impactFx('m3_conjunction', target, elapsed - CONJ_HIT));
    }
    return out;
  },
  preview: [0, 60, 110, 150, 230, 340, 520, 800],
};

// ── Kometenlanze ────────────────────────────────────────────────────────────
// Der Kettensprung trifft im selben Tick wie die Lanze; die Zeitleiste zeichnet
// darum auch am Kettensprung-Ziel (vorderer Ritter) den vollen Einschlag.
const COMET_HIT = Math.round(realLead(CASTER, BACK, 220) / 50) * 50;
const COMET_DURATION = Math.round((COMET_HIT + 840 + 80) / 50) * 50;

const kometenlanze: ClipSpec = {
  file: 'magier-t3-kometenlanze.gif',
  title: 'Kometenlanze',
  action: 'cast',
  actionMs: 620,
  durationMs: COMET_DURATION,
  posterMs: 250,
  enemies: [
    { ...FRONT, hitAt: COMET_HIT, hpBefore: 330, hpAfter: 299 },
    { ...BACK, hitAt: COMET_HIT, hpBefore: 330, hpAfter: 211 },
  ],
  fx: (elapsed) => {
    const out: ArenaFx[] = [castFx('m3_cometlance', BACK, COMET_HIT, elapsed)];
    if (elapsed >= COMET_HIT) {
      out.push(impactFx('m3_cometlance', BACK, elapsed - COMET_HIT));
      out.push(impactFx('m3_cometlance', FRONT, elapsed - COMET_HIT));
    }
    return out;
  },
  preview: [0, 60, 120, 200, 280, 360, 560, 860],
};

// ── Ereignishorizont (Ultima) ───────────────────────────────────────────────
// Die Ultima nutzt den größten realen Vorlauf (340 ms bei weiter Entfernung).
// So bleibt genug Zeit, das Öffnen des Lochs zu sehen; Kollaps, Einschläge und
// Trefferblitz sitzen auf demselben Zeitpunkt.
const ULT_HIT = 340;
const ULT_DURATION = 2100;
const ULT_TARGETS = [FRONT, MID, BACK];

const ereignishorizont: ClipSpec = {
  file: 'magier-t3-ereignishorizont.gif',
  title: 'Ereignishorizont (Ultima)',
  action: 'ultimate',
  actionMs: 820,
  durationMs: ULT_DURATION,
  posterMs: 750,
  enemies: ULT_TARGETS.map((target) => ({
    ...target,
    hitAt: ULT_HIT,
    hpBefore: 330,
    hpAfter: 187,
  })),
  fx: (elapsed) => {
    const out: ArenaFx[] = [
      {
        id: 'ultimate',
        kind: 'ultimate',
        x: CASTER.x,
        y: CASTER.y,
        toX: FRONT.x,
        toY: FRONT.y,
        element: ARCANE,
        classId: 'mage',
        tier: 3,
        abilityId: 'ult_mage_3',
        sourceUid: 'p-hero',
        lead: ULT_HIT,
        age: elapsed,
      },
    ];
    if (elapsed >= ULT_HIT) {
      for (const target of ULT_TARGETS) out.push(impactFx('ult_mage_3', target, elapsed - ULT_HIT, true));
    }
    return out;
  },
  preview: [0, 120, 220, 340, 460, 700, 1100, 1600],
};

const CLIPS: ClipSpec[] = [splitterstrahl, prismenkerker, konjunktion, kometenlanze, ereignishorizont];

function makeView(clip: ClipSpec, elapsed: number): {
  view: NonNullable<Parameters<typeof renderArena>[1]['view']>;
  time: number;
} {
  const casting = elapsed <= clip.actionMs;
  const progress = casting ? Math.min(0.999, elapsed / clip.actionMs) : 0;
  const caster = unit({
    uid: 'p-hero',
    name: 'Erzmagier',
    classId: 'mage',
    sprite: null,
    tier: 3,
    side: 'player',
    maxHp: 1000,
    hp: 760,
    x: CASTER.x,
    y: CASTER.y,
    action: casting ? clip.action : 'idle',
    actionProgress: progress,
  });
  const units: ArenaUnitView[] = [caster];
  for (const enemy of clip.enemies) {
    const hit = hitState(elapsed, enemy.hitAt);
    units.push(
      unit({
        uid: enemy.uid,
        name: 'Übungsritter',
        sprite: 'knight',
        enemyId: 'knight',
        tier: 2,
        side: 'enemy',
        maxHp: 500,
        hp: elapsed >= enemy.hitAt ? enemy.hpAfter : enemy.hpBefore,
        x: enemy.x,
        y: enemy.y,
        action: hit.action,
        actionProgress: hit.progress,
        hitFlash: hit.flash,
      }),
    );
  }
  // Schadenszahlen und Status-Glyphen brauchen Schriftarten; die fehlen in
  // Node. Die GIFs zeigen darum die Effekte, Trefferblitz und HP-Verlust.
  return {
    view: {
      units,
      projectiles: clip.projectiles?.(elapsed) ?? [],
      texts: [],
      fx: clip.fx(elapsed).filter((item) => item.age >= 0),
      alivePlayers: 1,
      aliveEnemies: clip.enemies.length,
    },
    time: 1200 + elapsed,
  };
}

/** Storyboard-PNG: acht Zeitpunkte als 4×2-Raster, halbe Größe. */
function writePreview(clip: ClipSpec, frames: Uint8Array[], frameCount: number, fps: number): void {
  const scale = 0.5;
  const tw = Math.round(CROP.w * scale);
  const th = Math.round(CROP.h * scale);
  const cols = 4;
  const rows = Math.ceil(clip.preview.length / cols);
  const sheet = makeCanvas(tw * cols, th * rows);
  const sctx = sheet.getContext('2d');
  const tile = makeCanvas(CROP.w, CROP.h);
  const tctx = tile.getContext('2d');
  if (!sctx || !tctx) return;
  clip.preview.forEach((ms, index) => {
    const frame = Math.min(frameCount - 1, Math.max(0, Math.round((ms / 1000) * fps)));
    const img = tctx.createImageData(CROP.w, CROP.h);
    img.data.set(frames[frame]);
    tctx.putImageData(img, 0, 0);
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(tile, (index % cols) * tw, Math.floor(index / cols) * th, tw, th);
    if (process.env.GIF_FULL) {
      const name = clip.file.replace(/\.gif$/, `-full-${ms}.png`);
      writeFileSync(join(PREVIEW_DIR, name), tile.toBuffer('image/png'));
    }
  });
  writeFileSync(join(PREVIEW_DIR, clip.file.replace(/\.gif$/, '.png')), sheet.toBuffer('image/png'));
}

async function renderClip(clip: ClipSpec): Promise<{ frames: number; bytes: number; changedPixels: number }> {
  const source = makeCanvas(ARENA_W, ARENA_H);
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) throw new Error('Kein 2D-Kontext');
  const out = makeCanvas(CROP.w, CROP.h);
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Kein 2D-Kontext für den Ausschnitt');

  const frameCount = Math.max(2, Math.round((clip.durationMs / 1000) * FPS));
  const frameSize = CROP.w * CROP.h * 4;
  const rgba = new Uint8Array(frameCount * frameSize);
  const wantPreview = !!process.env.GIF_PREVIEW;
  const frames: Uint8Array[] = [];
  const posterFrame = Math.max(0, Math.min(frameCount - 1, Math.round((clip.posterMs / 1000) * FPS)));
  let posterJpg: Buffer | null = null;

  for (let i = 0; i < frameCount; i++) {
    const elapsed = (i / FPS) * 1000;
    const { view, time } = makeView(clip, elapsed);
    renderArena(sourceCtx as never, {
      view,
      theme: 'ruins',
      time,
      deploy: false,
      reducedMotion: false,
    });
    outCtx.imageSmoothingEnabled = false;
    outCtx.clearRect(0, 0, CROP.w, CROP.h);
    outCtx.drawImage(source, CROP.x, CROP.y, CROP.w, CROP.h, 0, 0, CROP.w, CROP.h);
    const data = outCtx.getImageData(0, 0, CROP.w, CROP.h).data;
    const frame = new Uint8Array(data);
    if (wantPreview) frames.push(frame);
    if (i === posterFrame) posterJpg = out.toBuffer('image/jpeg', 88);
    rgba.set(frame, i * frameSize);
  }

  if (wantPreview) writePreview(clip, frames, frameCount, FPS);

  // Gleiche Kodierung wie das Animationsblatt: eine Palette für alle Frames,
  // Folgeframes schreiben nur geänderte Pixel (Transparenz), das spart viel Platz.
  const palette = quantize(rgba, Math.min(255, COLORS - 1), { format: 'rgb444' });
  const transparentIndex = palette.length;
  const fullPalette = [...palette, [255, 0, 255]];
  const gif = GIFEncoder();
  let previous: Uint8Array | null = null;
  let changedPixels = 0;
  for (let i = 0; i < frameCount; i++) {
    // Wichtig: slice() statt subarray(). gifencs applyPalette legt `new Uint32Array(t.buffer)`
    // an und ignoriert byteOffset/byteLength; mit einer Sicht auf den ganzen Frame-Puffer
    // würde sonst jeder Frame den kompletten Clip enthalten und der GIF wäre ein Standbild.
    const index = applyPalette(rgba.slice(i * frameSize, (i + 1) * frameSize), palette, 'rgb444');
    let encoded = index;
    if (previous) {
      encoded = index.slice();
      for (let p = 0; p < encoded.length; p++) {
        if (encoded[p] === previous[p]) encoded[p] = transparentIndex;
        else changedPixels++;
      }
    }
    gif.writeFrame(encoded, CROP.w, CROP.h, {
      palette: i === 0 ? fullPalette : undefined,
      delay: Math.round(1000 / FPS),
      repeat: 0,
      transparent: i > 0,
      transparentIndex,
      dispose: 1,
    });
    previous = index;
  }
  if (changedPixels === 0) throw new Error(`GIF bleibt statisch: ${clip.file}`);
  gif.finish();
  const bytes = gif.bytes();
  writeFileSync(join(OUT_DIR, clip.file), bytes);
  if (posterJpg) writeFileSync(join(POSTER_DIR, clip.file.replace(/\.gif$/, '.jpg')), posterJpg);
  return { frames: frameCount, bytes: bytes.length, changedPixels };
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(POSTER_DIR, { recursive: true });
  if (process.env.GIF_PREVIEW) mkdirSync(PREVIEW_DIR, { recursive: true });
  await preload();

  // Halle einmal warmlaufen lassen, damit alle Clips denselben Hintergrund zeigen.
  const warm = makeCanvas(ARENA_W, ARENA_H);
  const warmCtx = warm.getContext('2d');
  if (warmCtx) {
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
    await wait(1200);
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
  }

  for (const clip of CLIPS) {
    const result = await renderClip(clip);
    console.log(
      `${clip.file}: ${clip.title} – ${result.frames} Frames, ${(result.bytes / 1024).toFixed(0)} kB, ` +
        `${((result.frames / FPS)).toFixed(2)} s, ${result.changedPixels} geänderte Pixel`,
    );
  }
  console.log(`Fertig: ${CLIPS.length} GIFs in ${OUT_DIR}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
