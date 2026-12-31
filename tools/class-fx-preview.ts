/**
 * Kontaktbögen (Storyboards) der T3/T4-Pixel-Frame-Effekte zur Sichtprüfung.
 *
 * Rendert jeden Clip mit dem echten Arena-Renderer zu acht Zeitpunkten als
 * 4×2-Raster (halbe Größe) nach .cache/classfx-preview/<clip>.png.
 *
 * Aufruf:
 *   npx esbuild tools/class-fx-preview.ts --bundle --platform=node --format=esm \
 *     --target=node22 --outfile=.cache/classfx-preview/build.mjs --external:@napi-rs/canvas
 *   FX_CLASS=warrior FX_TIER=4 node .cache/classfx-preview/build.mjs
 */
import './animation-sheet/canvas-shim';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { renderArena } from '../src/ui/arena/renderer';
import { framesFor, getSprite } from '../src/ui/arena/assets';
import { enemyFramesFor, getEnemyArt } from '../src/ui/arena/enemyAssets';
import { makeCanvas } from './animation-sheet/canvas-shim';
import { buildClips, makeClipView, type ClipSpec } from './class-fx/clips';
import type { ClassId } from '../src/game/types';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT_DIR = join(ROOT, '.cache', 'classfx-preview');
const CROP = { x: 260, y: 140, w: 620, h: 410 };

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

function writeStoryboard(clip: ClipSpec): void {
  const source = makeCanvas(1000, 560);
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) throw new Error('Kein 2D-Kontext');
  const cols = 4;
  const tw = Math.round(CROP.w * 0.5);
  const th = Math.round(CROP.h * 0.5);
  const rows = Math.ceil(clip.preview.length / cols);
  const sheet = makeCanvas(tw * cols, th * rows);
  const sctx = sheet.getContext('2d');
  if (!sctx) throw new Error('Kein 2D-Kontext für das Raster');
  clip.preview.forEach((ms, index) => {
    const { view, time } = makeClipView(clip, ms);
    renderArena(sourceCtx as never, { view, theme: 'ruins', time, deploy: false, reducedMotion: false });
    sctx.imageSmoothingEnabled = false;
    sctx.drawImage(source, CROP.x, CROP.y, CROP.w, CROP.h, (index % cols) * tw, Math.floor(index / cols) * th, tw, th);
  });
  writeFileSync(join(OUT_DIR, `${clip.fileBase.replace(/\.gif$/, '')}.png`), sheet.toBuffer('image/png'));
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const filter = {
    classId: (process.env.FX_CLASS as ClassId | undefined) || undefined,
    tier: process.env.FX_TIER ? Number(process.env.FX_TIER) : undefined,
  };
  const clips = buildClips(filter).filter((clip) => !process.env.FX_ID || clip.abilityId === process.env.FX_ID);
  await preload(clips);
  const warm = makeCanvas(1000, 560);
  const warmCtx = warm.getContext('2d');
  if (warmCtx) {
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
    await wait(800);
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
  }
  for (const clip of clips) {
    writeStoryboard(clip);
    console.log(`Vorschau: ${clip.fileBase} (${clip.abilityName}, T${clip.tier})`);
  }
  console.log(`Fertig: ${clips.length} Vorschauen in ${OUT_DIR}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
