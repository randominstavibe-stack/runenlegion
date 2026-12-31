/**
 * Baut die neuen Magier-T3-GIFs in die bestehende Fähigkeiten-Übersicht ein.
 *
 * Quelle:  artifacts/mage-t3/gifs/*.gif + artifacts/mage-t3/posters/*.jpg
 *          (erzeugt von tools/mage-t3-gifs.ts)
 * Ziel:    artifacts/animation-sheet/ (index.html, sheet-data.js, manifest.json,
 *          gifs/, posters/, runenlegion-animations.zip)
 *
 * Die fünf alten Magier-T3-Einträge (Standardangriff, drei Fähigkeiten, Ultimate)
 * werden an ihrer Stelle durch die neuen Einträge ersetzt; Beschriftung, Tags,
 * Ziel und Abklingzeit kommen aus den Spieldaten (src/game/data). Alte GIFs und
 * Poster, die danach nicht mehr referenziert werden, werden entfernt. Das ZIP
 * wird wie im Animationssheet-Generator neu gepackt.
 *
 * Aufruf:
 *   npx esbuild tools/mage-t3-sheet.ts --bundle --platform=node --format=esm \
 *     --target=node22 --outfile=.cache/mage-t3-gifs/build-sheet.mjs
 *   node .cache/mage-t3-gifs/build-sheet.mjs
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { ABILITIES } from '../src/game/data/abilities';
import { CLASSES } from '../src/game/data/classes';
import { ultimateFor } from '../src/game/data/ultimates';
import { ELEMENT_LABEL } from '../src/game/types';
import { tagsFor, targetLabelFor } from './animation-sheet/clip-meta';

const ROOT = resolve(import.meta.dirname, '..', '..');
const SHEET_DIR = join(ROOT, 'artifacts', 'animation-sheet');
const SRC_GIF_DIR = join(ROOT, 'artifacts', 'mage-t3', 'gifs');
const SRC_POSTER_DIR = join(ROOT, 'artifacts', 'mage-t3', 'posters');
const GIF_DIR = join(SHEET_DIR, 'gifs');
const POSTER_DIR = join(SHEET_DIR, 'posters');
const ZIP_PATH = join(SHEET_DIR, 'runenlegion-animations.zip');

const CLASS_ID = 'mage';
const TIER = 3;

/** Zuordnung der gerenderten Dateien aus tools/mage-t3-gifs.ts zu den Sheet-Einträgen. */
const SOURCES = [
  { source: 'magier-t3-splitterstrahl', target: 'mage-t3-basic-splitterstrahl.gif', kind: 'basic' },
  { source: 'magier-t3-prismenkerker', target: 'mage-t3-ability-prismenkerker.gif', kind: 'ability', abilityId: 'm3_prismcage' },
  { source: 'magier-t3-konjunktion', target: 'mage-t3-ability-konjunktion.gif', kind: 'ability', abilityId: 'm3_conjunction' },
  { source: 'magier-t3-kometenlanze', target: 'mage-t3-ability-kometenlanze.gif', kind: 'ability', abilityId: 'm3_cometlance' },
  { source: 'magier-t3-ereignishorizont', target: 'mage-t3-ultimate-ereignishorizont.gif', kind: 'ultimate' },
] as const;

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
}

interface SheetManifest {
  version: number;
  generatedAt: string;
  fps: number;
  paletteColors: number;
  width: number;
  height: number;
  clips: SheetClip[];
}

function buildEntries(): SheetClip[] {
  const classDef = CLASSES[CLASS_ID];
  const evolution = classDef.evolutions.find((e) => e.tier === TIER);
  if (!evolution) throw new Error(`Keine Entwicklung für ${CLASS_ID} T${TIER}`);
  const common = {
    classId: CLASS_ID,
    className: classDef.name,
    classRole: classDef.role,
    classColor: classDef.palette.accent,
    tier: TIER,
    tierName: evolution.name,
    tierTitle: evolution.title,
  };

  return SOURCES.map((source) => {
    const base = source.target.replace(/\.gif$/, '');
    const file = `gifs/${source.target}`;
    const poster = `posters/${base}.jpg`;

    if (source.kind === 'basic') {
      const basic = evolution.basic;
      return {
        id: `basic:${CLASS_ID}:${TIER}`,
        file,
        poster,
        ...common,
        kind: 'basic',
        kindLabel: 'Standardangriff',
        name: basic.name,
        desc: basic.desc,
        element: basic.element,
        elementLabel: ELEMENT_LABEL[basic.element],
        cooldown: 0,
        target: 'Automatischer Angriff',
        tags: [basic.hits && basic.hits > 1 ? `Schaden ×${basic.hits}` : 'Schaden'],
        support: false,
        targetNote: '',
        // Die neue Pixelanimation ist das Prismen-Projektil, nicht mehr der alte Fächer.
        vfxForm: basic.vfx?.projectile ?? basic.vfx?.form ?? 'prism',
      };
    }

    if (source.kind === 'ability') {
      const ability = ABILITIES[source.abilityId];
      if (!ability) throw new Error(`Unbekannte Fähigkeit: ${source.abilityId}`);
      const target = targetLabelFor(ability);
      return {
        id: `ability:${source.abilityId}`,
        file,
        poster,
        ...common,
        kind: 'ability',
        kindLabel: 'Fähigkeit',
        name: ability.name,
        desc: ability.desc,
        element: ability.element,
        elementLabel: ELEMENT_LABEL[ability.element],
        cooldown: ability.cooldown,
        target,
        tags: tagsFor(ability),
        support: false,
        targetNote: target === 'Alle Gegner' ? 'AOE · 3 ZIELE' : '',
        vfxForm: ability.vfx?.form ?? 'sigil',
      };
    }

    const ultimate = ultimateFor(CLASS_ID, TIER);
    const target = targetLabelFor(ultimate);
    return {
      id: `ultimate:${CLASS_ID}:${TIER}`,
      file,
      poster,
      ...common,
      kind: 'ultimate',
      kindLabel: 'Ultimate',
      name: ultimate.name,
      desc: ultimate.desc.replace(/ \(Stufe \d\)$/, ''),
      element: ultimate.element,
      elementLabel: ELEMENT_LABEL[ultimate.element],
      cooldown: ultimate.cooldown,
      target,
      tags: tagsFor(ultimate),
      support: false,
      targetNote: target === 'Alle Gegner' ? 'AOE · 3 ZIELE' : '',
      // Die alte Stage-ID (mage_spacefold) bleibt intern; in der Übersicht steht der neue Formname.
      vfxForm: ultimate.vfx?.form ?? 'Klassen-Inszenierung',
    };
  });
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
  const oldClips = manifest.clips.filter((clip) => clip.classId === CLASS_ID && clip.tier === TIER);
  const oldCount = manifest.clips.length;
  const entries = buildEntries();

  // Quelldateien prüfen, bevor irgendetwas im Sheet verändert wird.
  for (const source of SOURCES) {
    assertMedia(SRC_GIF_DIR, `${source.source}.gif`, Buffer.from('GIF89a'));
    const posterPath = join(SRC_POSTER_DIR, `${source.source}.jpg`);
    if (!existsSync(posterPath)) throw new Error(`Poster fehlt: ${posterPath} (zuerst tools/mage-t3-gifs.ts ausführen)`);
    if (!readFileSync(posterPath).subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))) {
      throw new Error(`Poster ist kein JPEG: ${posterPath}`);
    }
  }

  mkdirSync(GIF_DIR, { recursive: true });
  mkdirSync(POSTER_DIR, { recursive: true });

  for (const source of SOURCES) {
    copyFileSync(join(SRC_GIF_DIR, `${source.source}.gif`), join(GIF_DIR, source.target));
    copyFileSync(join(SRC_POSTER_DIR, `${source.source}.jpg`), join(POSTER_DIR, source.target.replace(/\.gif$/, '.jpg')));
  }

  // Alte Magier-T3-Einträge (alle fünf, unabhängig von ihren alten IDs) durch die neuen ersetzen.
  const firstIndex = manifest.clips.findIndex((clip) => clip.classId === CLASS_ID && clip.tier === TIER);
  const remaining = manifest.clips.filter((clip) => !(clip.classId === CLASS_ID && clip.tier === TIER));
  const insertAt = firstIndex < 0 ? remaining.length : Math.min(firstIndex, remaining.length);
  remaining.splice(insertAt, 0, ...entries);
  manifest.clips = remaining;
  if (manifest.clips.length !== oldCount) throw new Error('Clip-Anzahl hat sich unerwartet geändert');
  manifest.generatedAt = new Date().toISOString();

  writeFileSync(join(SHEET_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(SHEET_DIR, 'sheet-data.js'), `window.SHEET_DATA = ${JSON.stringify(manifest, null, 2)};\n`);

  // Nicht mehr referenzierte Medien entfernen (die alten Magier-T3-GIFs und -Poster).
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
    for (const name of readdirSync(dir)) {
      if (keep.has(name)) continue;
      unlinkSync(join(dir, name));
      removed.push(`${sub}/${name}`);
    }
  }

  // Verteilte Medien gegen die Daten prüfen.
  for (const clip of manifest.clips) {
    assertMedia(GIF_DIR, basename(clip.file), Buffer.from('GIF89a'));
    const poster = join(POSTER_DIR, basename(clip.poster));
    if (!existsSync(poster)) throw new Error(`Poster fehlt im Sheet: ${clip.poster}`);
    if (!readFileSync(poster).subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))) {
      throw new Error(`Poster im Sheet ist kein JPEG: ${clip.poster}`);
    }
  }

  const zipEntries = createZip(manifest);
  const zipMb = Math.round((statSync(ZIP_PATH).size / 1024 / 1024) * 100) / 100;

  console.log(`Ersetzt: ${oldClips.length} alte Magier-T3-Einträge → ${entries.length} neue`);
  for (const entry of entries) {
    console.log(`  ${entry.id}: ${entry.name} (${entry.kindLabel}, ${entry.cooldown > 0 ? `${entry.cooldown} s` : 'Auto'}) – ${entry.tags.join(', ')}`);
  }
  console.log(`Entfernt: ${removed.length ? removed.join(', ') : 'nichts'}`);
  console.log(`Sheet: ${manifest.clips.length} Clips, ZIP: ${zipEntries} Dateien (${zipMb.toFixed(2)} MB)`);
}

main();
