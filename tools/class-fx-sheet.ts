/**
 * Baut die neuen Pixel-Frame-GIFs (T3/T4) in die bestehende Fähigkeiten-Übersicht ein.
 *
 * Quelle:  artifacts/class-fx/gifs/*.gif + artifacts/class-fx/posters/*.jpg
 *          (erzeugt von tools/class-fx-gifs.ts)
 * Ziel:    artifacts/animation-sheet/ (manifest.json, sheet-data.js, gifs/,
 *          posters/, runenlegion-animations.zip)
 *
 * Die 68 Clips (alle T3/T4-Fähigkeiten außer den fünf Magier-T3-Clips sowie
 * alle 15 Ultimaten außer der Magier-T3-Ultima) ersetzen ihre Einträge an
 * gleicher Stelle; IDs, Beschriftung, Tags, Ziel, Abklingzeit und Form kommen
 * aus den Spieldaten. Standardangriffe und T1/T2 bleiben unangetastet. Nicht
 * mehr referenzierte Medien werden entfernt, das ZIP wird neu gepackt.
 *
 * Aufruf:
 *   npx esbuild tools/class-fx-sheet.ts --bundle --platform=node --format=esm \
 *     --target=node22 --outfile=.cache/class-fx-gifs/build-sheet.mjs
 *   node .cache/class-fx-gifs/build-sheet.mjs
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { ABILITIES } from '../src/game/data/abilities';
import { CLASSES } from '../src/game/data/classes';
import { ultimateFor } from '../src/game/data/ultimates';
import { ELEMENT_LABEL, type ClassId } from '../src/game/types';
import { tagsFor, targetLabelFor } from './animation-sheet/clip-meta';
import { buildClips, type ClipSpec } from './class-fx/clips';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SHEET_DIR = join(ROOT, 'artifacts', 'animation-sheet');
const SRC_GIF_DIR = join(ROOT, 'artifacts', 'class-fx', 'gifs');
const SRC_POSTER_DIR = join(ROOT, 'artifacts', 'class-fx', 'posters');
const GIF_DIR = join(SHEET_DIR, 'gifs');
const POSTER_DIR = join(SHEET_DIR, 'posters');
const ZIP_PATH = join(SHEET_DIR, 'runenlegion-animations.zip');

interface SheetClip {
  id: string;
  file: string;
  poster: string;
  classId: string;
  className: string;
  classRole: string;
  classColor: string;
  tier: number;
  tierName: string;
  tierTitle: string;
  kind: 'basic' | 'ability' | 'ultimate';
  kindLabel: string;
  name: string;
  desc: string;
  element: string;
  elementLabel: string;
  cooldown: number;
  target: string;
  tags: string[];
  support: boolean;
  targetNote: string;
  vfxForm: string;
  [key: string]: unknown;
}

interface SheetManifest {
  version: number;
  generatedAt: string;
  fps: number;
  paletteColors: number;
  width: number;
  height: number;
  clips: SheetClip[];
  [key: string]: unknown;
}

function parseSheetData(): SheetManifest {
  const text = readFileSync(join(SHEET_DIR, 'sheet-data.js'), 'utf8');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('sheet-data.js enthält keine Daten');
  return JSON.parse(text.slice(start, end + 1)) as SheetManifest;
}

function assertMedia(dir: string, name: string, magic: Buffer): void {
  const path = join(dir, name);
  if (!existsSync(path)) throw new Error(`Fehlt: ${path}`);
  const data = readFileSync(path);
  if (!data.subarray(0, magic.length).equals(magic)) throw new Error(`Unerwartetes Format: ${path}`);
  if (data.length < 1024) throw new Error(`Datei zu klein: ${path}`);
}

/** Datennahe Felder eines Clips aus den Spieldaten bauen (Rest bleibt erhalten). */
function dataFields(clip: ClipSpec): Partial<SheetClip> {
  const classDef = CLASSES[clip.classId as ClassId];
  const evo = classDef.evolutions.find((e) => e.tier === clip.tier);
  if (!evo) throw new Error(`Keine Entwicklung für ${clip.classId} T${clip.tier}`);
  const common = {
    classId: clip.classId,
    className: classDef.name,
    classRole: classDef.role,
    classColor: classDef.palette.accent,
    tier: clip.tier,
    tierName: evo.name,
    tierTitle: evo.title,
  };
  const base = clip.fileBase.replace(/\.gif$/, '');
  const file = `gifs/${clip.fileBase}`;
  const poster = `posters/${base}.jpg`;
  if (clip.kind === 'ultimate') {
    const ult = ultimateFor(clip.classId as ClassId, clip.tier);
    const target = targetLabelFor(ult);
    return {
      ...common,
      id: clip.id,
      file,
      poster,
      kind: 'ultimate',
      kindLabel: 'Ultimate',
      name: ult.name,
      desc: ult.desc.replace(/ \(Stufe \d\)$/, ''),
      element: ult.element,
      elementLabel: ELEMENT_LABEL[ult.element],
      cooldown: ult.cooldown,
      target,
      tags: tagsFor(ult),
      vfxForm: ult.vfx?.form ?? 'Klassen-Inszenierung',
    };
  }
  const ability = ABILITIES[clip.abilityId];
  if (!ability) throw new Error(`Unbekannte Fähigkeit: ${clip.abilityId}`);
  const target = targetLabelFor(ability);
  return {
    ...common,
    id: clip.id,
    file,
    poster,
    kind: 'ability',
    kindLabel: 'Fähigkeit',
    name: ability.name,
    desc: ability.desc,
    element: ability.element,
    elementLabel: ELEMENT_LABEL[ability.element],
    cooldown: ability.cooldown,
    target,
    tags: tagsFor(ability),
    vfxForm: ability.vfx?.form ?? 'sigil',
  };
}

function createZip(manifest: SheetManifest): number {
  const tempPath = `${ZIP_PATH}.tmp`;
  if (existsSync(tempPath)) unlinkSync(tempPath);
  const entries = [
    'index.html',
    'sheet.css',
    'sheet.js',
    'sheet-data.js',
    'manifest.json',
    ...manifest.clips.flatMap((clip) => [clip.file, clip.poster]),
  ];
  try {
    // Erst neben das Ziel packen und dann atomar ersetzen (wie build-sheet.ts).
    execFileSync('zip', ['-q', tempPath, ...entries], { cwd: SHEET_DIR });
    renameSync(tempPath, ZIP_PATH);
  } finally {
    if (existsSync(tempPath)) unlinkSync(tempPath);
  }
  return entries.length;
}

function main(): void {
  const manifest = parseSheetData();
  const oldCount = manifest.clips.length;
  const clips = buildClips();

  // Quelldateien prüfen, bevor irgendetwas im Sheet verändert wird.
  for (const clip of clips) {
    const base = clip.fileBase.replace(/\.gif$/, '');
    assertMedia(SRC_GIF_DIR, clip.fileBase, Buffer.from('GIF89a'));
    const posterPath = join(SRC_POSTER_DIR, `${base}.jpg`);
    if (!existsSync(posterPath)) throw new Error(`Poster fehlt: ${posterPath} (zuerst tools/class-fx-gifs.ts ausführen)`);
    if (!readFileSync(posterPath).subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))) {
      throw new Error(`Poster ist kein JPEG: ${posterPath}`);
    }
  }

  mkdirSync(GIF_DIR, { recursive: true });
  mkdirSync(POSTER_DIR, { recursive: true });
  for (const clip of clips) {
    const base = clip.fileBase.replace(/\.gif$/, '');
    copyFileSync(join(SRC_GIF_DIR, clip.fileBase), join(GIF_DIR, clip.fileBase));
    copyFileSync(join(SRC_POSTER_DIR, `${base}.jpg`), join(POSTER_DIR, `${base}.jpg`));
  }

  // Einträge an ihrer Stelle aktualisieren; fehlende hinten anhängen.
  const byId = new Map(manifest.clips.map((entry, index) => [entry.id, index]));
  let updated = 0;
  let added = 0;
  for (const clip of clips) {
    const fields = dataFields(clip);
    const existingIndex = byId.get(clip.id);
    if (existingIndex !== undefined) {
      const existing = manifest.clips[existingIndex];
      manifest.clips[existingIndex] = { ...existing, ...fields };
      updated++;
    } else {
      manifest.clips.push({
        id: clip.id,
        file: '',
        poster: '',
        classId: clip.classId,
        className: '',
        classRole: '',
        classColor: '',
        tier: clip.tier,
        tierName: '',
        tierTitle: '',
        kind: clip.kind,
        kindLabel: '',
        name: '',
        desc: '',
        element: 'physical',
        elementLabel: '',
        cooldown: 0,
        target: '',
        tags: [],
        support: false,
        targetNote: '',
        vfxForm: '',
        ...fields,
      } as SheetClip);
      byId.set(clip.id, manifest.clips.length - 1);
      added++;
      console.warn(`Neu angehängt: ${clip.id} (${clip.abilityName})`);
    }
  }
  if (manifest.clips.length !== oldCount + added) throw new Error('Clip-Anzahl hat sich unerwartet geändert');
  const ids = manifest.clips.map((clip) => clip.id);
  if (new Set(ids).size !== ids.length) throw new Error('Doppelte Clip-IDs im Manifest');
  if (manifest.clips.length !== oldCount) throw new Error('Clip-Anzahl hat sich unerwartet geändert');
  manifest.generatedAt = new Date().toISOString();

  writeFileSync(join(SHEET_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(SHEET_DIR, 'sheet-data.js'), `window.SHEET_DATA = ${JSON.stringify(manifest, null, 2)};\n`);

  // Nicht mehr referenzierte Medien entfernen.
  const keep = new Set<string>();
  for (const clip of manifest.clips) {
    keep.add(basename(clip.file));
    keep.add(basename(clip.poster));
  }
  const removed: string[] = [];
  for (const [dir, sub] of [
    [GIF_DIR, 'gifs'],
    [POSTER_DIR, 'posters'],
  ] as const) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (keep.has(name)) continue;
      unlinkSync(join(dir, name));
      removed.push(`${sub}/${name}`);
    }
  }

  // Verteilte Medien gegen die Daten prüfen.
  for (const clip of manifest.clips) {
    const gifName = basename(clip.file);
    const posterName = basename(clip.poster);
    if (!clip.file.startsWith('gifs/') || !clip.poster.startsWith('posters/')) {
      throw new Error(`Unerwarteter Medienpfad: ${clip.file} / ${clip.poster}`);
    }
    assertMedia(GIF_DIR, gifName, Buffer.from('GIF89a'));
    const poster = join(POSTER_DIR, posterName);
    if (!existsSync(poster)) throw new Error(`Poster fehlt im Sheet: ${clip.poster}`);
    if (!readFileSync(poster).subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))) {
      throw new Error(`Poster im Sheet ist kein JPEG: ${clip.poster}`);
    }
  }

  const zipEntries = createZip(manifest);
  const zipMb = Math.round((statSync(ZIP_PATH).size / 1024 / 1024) * 100) / 100;
  const t34 = manifest.clips.filter((clip) => clip.tier === 3 || clip.tier === 4);
  console.log(`Aktualisiert: ${updated} T3/T4-Einträge, neu: ${added} (von ${clips.length} Pixel-Clips)`);
  console.log(`T3/T4 im Sheet: ${t34.length} Clips (${t34.filter((c) => c.kind === 'basic').length} Standardangriffe, ${t34.filter((c) => c.kind === 'ability').length} Fähigkeiten, ${t34.filter((c) => c.kind === 'ultimate').length} Ultimaten)`);
  console.log(`Entfernt: ${removed.length ? removed.join(', ') : 'nichts'}`);
  console.log(`Sheet: ${manifest.clips.length} Clips, ZIP: ${zipEntries} Dateien (${zipMb.toFixed(2)} MB)`);
}

main();
