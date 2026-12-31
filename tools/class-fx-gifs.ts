/**
 * GIF-Übersicht der neuen Pixel-Frame-Effekte für alle T3- und T4-Fähigkeiten.
 *
 * Rendert mit dem echten Arena-Renderer (Ruinen-Halle, gebackene Sprites,
 * 620×410-Ausschnitt um Wirker und Gegner, 20 fps, 96 Farben). Die Clip-Zeiten
 * und Effekte kommen aus tools/class-fx/clips.ts, damit Vorschau, GIFs und
 * Sheet dieselben Abläufe zeigen.
 *
 * Aufruf:
 *   npx esbuild tools/class-fx-gifs.ts --bundle --platform=node --format=esm \
 *     --target=node22 --outfile=.cache/class-fx-gifs/build-gifs.mjs \
 *     --external:@napi-rs/canvas
 *   FX_CLASS=warrior node .cache/class-fx-gifs/build-gifs.mjs
 *   # optional: FX_TIER=4, FX_ID=w4_sunfall, FX_FORCE=1 (vorhandene neu bauen)
 *
 * Schreibt nach artifacts/class-fx/gifs und artifacts/class-fx/posters.
 * `tools/class-fx-sheet.ts` baut sie danach in artifacts/animation-sheet ein.
 */
import './animation-sheet/canvas-shim';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GIFEncoder, quantize, applyPalette } from '../public/animations/lib/gifenc.esm.js';
import { renderArena } from '../src/ui/arena/renderer';
import { framesFor, getSprite } from '../src/ui/arena/assets';
import { enemyFramesFor, getEnemyArt } from '../src/ui/arena/enemyAssets';
import { makeCanvas } from './animation-sheet/canvas-shim';
import { buildClips, makeClipView, type ClipSpec } from './class-fx/clips';
import type { ClassId } from '../src/game/types';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT_DIR = join(ROOT, 'artifacts', 'class-fx', 'gifs');
const POSTER_DIR = join(ROOT, 'artifacts', 'class-fx', 'posters');
const ARENA_W = 1000;
const ARENA_H = 560;
const CROP = { x: 260, y: 140, w: 620, h: 410 };
const FPS = 20;
const COLORS = 96;

function wait(ms: number): Promise<void> {
  return new Promise((resolveWait) => setTimeout(resolveWait, ms));
}

async function preload(clips: ClipSpec[]): Promise<void> {
  const states = ['cast', 'ultimate', 'idle', 'hit'] as const;
  const pairs = new Set(clips.map((clip) => `${clip.classId}:${clip.tier}`));
  getEnemyArt('knight');
  enemyFramesFor('knight', 'idle');
  enemyFramesFor('knight', 'hit');
  for (const pair of pairs) {
    const [classId, tier] = pair.split(':');
    getSprite(classId as ClassId, Number(tier));
    for (const state of states) framesFor(classId as ClassId, Number(tier), state);
  }
  const deadline = Date.now() + 20000;
  for (;;) {
    let ready = !!getEnemyArt('knight');
    if (enemyFramesFor('knight', 'idle').length === 0) ready = false;
    if (enemyFramesFor('knight', 'hit').length === 0) ready = false;
    for (const pair of pairs) {
      const [classId, tier] = pair.split(':');
      if (!getSprite(classId as ClassId, Number(tier))) ready = false;
      for (const state of states) {
        if (framesFor(classId as ClassId, Number(tier), state).length === 0) ready = false;
      }
    }
    if (ready) return;
    if (Date.now() > deadline) throw new Error('Assets wurden nicht rechtzeitig geladen');
    await wait(25);
  }
}

function renderClip(clip: ClipSpec): { frames: number; bytes: number; changedPixels: number } {
  const source = makeCanvas(ARENA_W, ARENA_H);
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) throw new Error('Kein 2D-Kontext');
  const out = makeCanvas(CROP.w, CROP.h);
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Kein 2D-Kontext für den Ausschnitt');

  const frameCount = Math.max(2, Math.round((clip.durationMs / 1000) * FPS));
  const frameSize = CROP.w * CROP.h * 4;
  const rgba = new Uint8Array(frameCount * frameSize);
  const posterFrame = Math.max(0, Math.min(frameCount - 1, Math.round((clip.posterMs / 1000) * FPS)));
  let posterJpg: Buffer | null = null;

  for (let i = 0; i < frameCount; i++) {
    const elapsed = (i / FPS) * 1000;
    const { view, time } = makeClipView(clip, elapsed);
    renderArena(sourceCtx as never, { view: view as never, theme: 'ruins', time, deploy: false, reducedMotion: false });
    outCtx.imageSmoothingEnabled = false;
    outCtx.clearRect(0, 0, CROP.w, CROP.h);
    outCtx.drawImage(source, CROP.x, CROP.y, CROP.w, CROP.h, 0, 0, CROP.w, CROP.h);
    const frame = new Uint8Array(outCtx.getImageData(0, 0, CROP.w, CROP.h).data);
    if (i === posterFrame) posterJpg = out.toBuffer('image/jpeg', 88);
    rgba.set(frame, i * frameSize);
  }

  const palette = quantize(rgba, Math.min(255, COLORS - 1), { format: 'rgb444' });
  const transparentIndex = palette.length;
  const fullPalette = [...palette, [255, 0, 255]];
  const gif = GIFEncoder();
  let previous: Uint8Array | null = null;
  let changedPixels = 0;
  for (let i = 0; i < frameCount; i++) {
    // slice() statt subarray(): applyPalette legt `new Uint32Array(t.buffer)` an.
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
  if (changedPixels === 0) throw new Error(`GIF bleibt statisch: ${clip.fileBase}`);
  gif.finish();
  const bytes = gif.bytes();
  writeFileSync(join(OUT_DIR, clip.fileBase), bytes);
  if (posterJpg) writeFileSync(join(POSTER_DIR, clip.fileBase.replace(/\.gif$/, '.jpg')), posterJpg);
  return { frames: frameCount, bytes: bytes.length, changedPixels };
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(POSTER_DIR, { recursive: true });
  const filter = {
    classId: (process.env.FX_CLASS as ClassId | undefined) || undefined,
    tier: process.env.FX_TIER ? Number(process.env.FX_TIER) : undefined,
  };
  const force = !!process.env.FX_FORCE;
  const clips = buildClips(filter).filter((clip) => !process.env.FX_ID || clip.abilityId === process.env.FX_ID);
  const todo = clips.filter((clip) => force || !existsSync(join(OUT_DIR, clip.fileBase)));
  await preload(clips);

  // Halle einmal warmlaufen lassen, damit alle Clips denselben Hintergrund zeigen.
  const warm = makeCanvas(ARENA_W, ARENA_H);
  const warmCtx = warm.getContext('2d');
  if (warmCtx) {
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
    await wait(900);
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
  }

  let done = 0;
  for (const clip of todo) {
    const result = renderClip(clip);
    done++;
    console.log(
      `[${done}/${todo.length}] ${clip.fileBase}: ${clip.abilityName} (T${clip.tier}) – ${result.frames} Frames, ` +
        `${(result.bytes / 1024).toFixed(0)} kB, ${(result.frames / FPS).toFixed(2)} s, ${result.changedPixels} geänderte Pixel`,
    );
  }
  console.log(`Fertig: ${done} GIFs gebaut, ${clips.length - todo.length} bereits vorhanden (${OUT_DIR})`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
