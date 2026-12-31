/* eslint-disable no-console */
/**
 * Baut das Probe-Sheet für Phase 0 + 1: elf Krieger-Clips, zwei Bühnen,
 * Vorher/Nachher, FX-only-Silhouetten und die fünf Gates.
 *
 * Quellen:
 *   analysis/clips.json        – Wirkung und Beschreibung der aktuellen Clips
 *   analysis/similarity.json   – Bildscore, Urteil und p95 je Klasse
 *   animation-sheet/manifest   – die neuen GIFs
 *   probe/before/              – die gesicherten alten GIFs
 *   probe/fx/                  – FX-only-Silhouetten aus build-sheet --silhouette
 *
 * Ausgabe: artifacts/ability-review/probe/index.html + after/ + probe.css/js
 *
 * Aufruf: npm run review:probe
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { CLASSES } from '../../src/game/data/classes';
import { ABILITIES } from '../../src/game/data/abilities';
import { ultimateFor } from '../../src/game/data/ultimates';
import { STAGE_IDS } from '../../src/game/data/stages';
import { VFX_SPECS } from '../../src/game/data/vfx';
import type { VfxLayer, VfxSpec } from '../../src/game/types';

const ROOT = resolve(import.meta.dirname, '..', '..');
const REVIEW = join(ROOT, 'artifacts', 'ability-review');
const PROBE = join(REVIEW, 'probe');
const SHEET = join(ROOT, 'artifacts', 'animation-sheet');
const FX_DIR = join(PROBE, 'fx');
const STAGE_DIR = join(PROBE, 'stage');
const BEFORE_DIR = join(PROBE, 'before');
const AFTER_DIR = join(PROBE, 'after');

interface ClipData {
  id: string;
  kind: string;
  tier: number;
  name: string;
  desc: string;
  summary: string;
  vfx: VfxSpec | null;
}

interface Ranked {
  refName: string;
  refTier: number;
  refForm: string;
  score: number;
  visual: { score: number; iou: number; hueCos: number; tempo: number };
  recipe: { formSame: boolean; deltaE: number | null; recipeScore: number };
}

interface Result {
  verdict: string;
  role: string;
  evidenceRef: Ranked | null;
  bestLower: Ranked | null;
  sameFormLower: { id: string; name: string; tier: number; form: string }[];
  sameFormPeer: { id: string; name: string; tier: number; kind: string; form: string }[];
}

interface Similarity {
  results: Record<string, Result>;
  baselineByClass: Record<string, { median: number; p95: number; pairs: number }>;
}

const clips: ClipData[] = JSON.parse(readFileSync(join(REVIEW, 'analysis', 'clips.json'), 'utf8')).clips;
const sim: Similarity = JSON.parse(readFileSync(join(REVIEW, 'analysis', 'similarity.json'), 'utf8'));
const beforeClips: ClipData[] = JSON.parse(readFileSync(join(PROBE, 'clips.before.json'), 'utf8')).clips;
const manifest = JSON.parse(readFileSync(join(SHEET, 'manifest.json'), 'utf8')) as {
  clips: { classId: string; tier: number; kind: string; name: string; file: string }[];
};

const clipById = new Map(clips.map((clip) => [clip.id, clip]));
const beforeById = new Map(beforeClips.map((clip) => [clip.id, clip]));
const manifestIndex = new Map(
  manifest.clips.map((clip) => [`${clip.classId}|${clip.tier}|${clip.kind}|${clip.name}`, clip]),
);

/**
 * Die elf Probe-Clips und ihre gesicherte alte Datei. Die IDs bleiben stabil;
 * nur Name und Rezept ändern sich.
 */
const DEFS: { id: string; before: string }[] = [
  { id: 'basic_warrior_3', before: 'warrior-t3-basic-runenhieb.gif' },
  { id: 'w3_runebreaker', before: 'warrior-t3-ability-runenbrecher.gif' },
  { id: 'w3_ironvow', before: 'warrior-t3-ability-eiserner-bund.gif' },
  { id: 'w3_bladerift', before: 'warrior-t3-ability-klingenriss.gif' },
  { id: 'ult_warrior_3', before: 'warrior-t3-ultimate-runenbresche.gif' },
  { id: 'basic_warrior_4', before: 'warrior-t4-basic-himmelsklinge.gif' },
  { id: 'w4_sunfall', before: 'warrior-t4-ability-sonnenfall.gif' },
  { id: 'w4_aegis', before: 'warrior-t4-ability-aegis-der-legion.gif' },
  { id: 'w4_judgment', before: 'warrior-t4-ability-himmelsurteil.gif' },
  { id: 'w4_champion', before: 'warrior-t4-ability-champion-eid.gif' },
  { id: 'ult_warrior_4', before: 'warrior-t4-ultimate-himmelssturm.gif' },
];

const FORM_LABEL: Record<string, string> = {
  blade: 'Klingenbahn',
  fissure: 'Bodenriss',
  banner: 'Standarte',
  dome: 'Kuppel',
  fallblade: 'Fallklinge',
  crown: 'Krone',
  lightwall: 'Lichtwand',
  pillar: 'Lichtsäule',
  shockwave: 'Druckwelle',
  blades: 'Klingen',
  runes: 'Runen',
};

const ANCHOR_LABEL: Record<string, string> = {
  caster: 'Wirker',
  group: 'Gruppe',
  target: 'Ziel',
  front: 'Front',
  field: 'Feld',
  sky: 'Himmel',
};

const VERDICT_LABEL: Record<string, string> = {
  eigen: 'eigenständig',
  recycle: 'Hauptform geteilt',
  rolle: 'Rolle gleich',
  klon: 'Klon',
  bauartgleich: 'eigene Bühne',
};

const KIND_LABEL: Record<string, string> = { basic: 'Grundangriff', ability: 'Fähigkeit', ultimate: 'Ultimate' };

const esc = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const formLabel = (form: string) => FORM_LABEL[form] ?? form;
const layerSignature = (vfx: VfxSpec) =>
  [
    vfx.form,
    vfx.color ?? '',
    vfx.accent ?? '',
    ...(vfx.layers ?? []).map((layer) => `${layer.form}@${layer.color ?? ''}/${layer.accent ?? ''}`),
  ].join(' + ');
const clipKind = (id: string): 'basic' | 'ability' | 'ultimate' =>
  id.startsWith('basic_') ? 'basic' : id.startsWith('ult_') ? 'ultimate' : 'ability';
const tierOf = (id: string) => (id.startsWith('w4_') || /(?:^|_)4(?:$|_)/.test(id) ? 4 : 3);

const classP95 = sim.baselineByClass.warrior.p95;
const lowerForms = new Set(
  CLASSES.warrior.evolutions
    .filter((evo) => evo.tier <= 2)
    .flatMap((evo) => [
      evo.basic.vfx.form,
      ...evo.abilityIds.map((id) => ABILITIES[id].vfx?.form).filter((form): form is string => !!form),
    ]),
);

rmSync(AFTER_DIR, { recursive: true, force: true });
mkdirSync(AFTER_DIR, { recursive: true });

interface Probe {
  id: string;
  kind: 'basic' | 'ability' | 'ultimate';
  tier: number;
  name: string;
  oldName: string;
  beforeName: string;
  afterName: string;
  desc: string;
  summary: string;
  vfx: VfxSpec;
  layers: VfxLayer[];
  signature: string;
  result: Result | undefined;
  score: number | null;
  evidence: Ranked | null;
  sameLower: Result['sameFormLower'];
  samePeer: Result['sameFormPeer'];
  state: 'pass' | 'warn' | 'fail';
  fx: string[];
  stageFrames: string[];
  stage: VfxSpec['stage'];
}

const probes: Probe[] = DEFS.map((def) => {
  const kind = clipKind(def.id);
  const tier = tierOf(def.id);
  const evo = CLASSES.warrior.evolutions.find((entry) => entry.tier === tier)!;
  const ultimate = kind === 'ultimate' ? ultimateFor('warrior', tier) : null;
  const ability = kind === 'ability' ? ABILITIES[def.id] : null;
  const name = ultimate?.name ?? (kind === 'basic' ? evo.basic.name : ability!.name);
  const vfx = ultimate?.vfx ?? (kind === 'basic' ? evo.basic.vfx : ability!.vfx);
  if (!vfx) throw new Error(`Kein VFX-Rezept für ${def.id}`);
  if (!VFX_SPECS[def.id]) throw new Error(`Nicht registriert: ${def.id}`);

  const beforeFile = basename(def.before);
  if (!existsSync(join(BEFORE_DIR, beforeFile))) throw new Error(`Vorher-GIF fehlt: ${beforeFile}`);
  const entry = manifestIndex.get(`warrior|${tier}|${kind}|${name}`);
  if (!entry) throw new Error(`Kein Manifest-Eintrag für ${name}`);
  const afterName = basename(entry.file);
  copyFileSync(join(SHEET, entry.file), join(AFTER_DIR, afterName));

  const afterBase = afterName.replace(/\.gif$/, '');
  const fx = existsSync(FX_DIR)
    ? readdirSync(FX_DIR)
        .filter((file) => file.startsWith(`${afterBase}-f`) && file.endsWith('.png'))
        .sort((a, b) => Number(a.match(/-f(\d+)\.png$/)?.[1] ?? 0) - Number(b.match(/-f(\d+)\.png$/)?.[1] ?? 0))
        .map((file) => `./fx/${file}`)
    : [];
  const stageFrames = existsSync(STAGE_DIR)
    ? readdirSync(STAGE_DIR)
        .filter((file) => file.startsWith(`${afterBase}-full-f`) && file.endsWith('.png'))
        .sort((a, b) => Number(a.match(/-f(\d+)\.png$/)?.[1] ?? 0) - Number(b.match(/-f(\d+)\.png$/)?.[1] ?? 0))
        .map((file) => `./stage/${file}`)
    : [];

  const result = sim.results[def.id];
  // Die Baseline ist immer die beste T1/T2-Referenz – nicht der Peer, gegen
  // den das Urteil „Hauptform geteilt“ lautet.
  const bestLower = result?.bestLower ?? null;
  const score = bestLower?.visual.score ?? null;
  const sameLower = result?.sameFormLower ?? [];
  const samePeer = result?.sameFormPeer ?? [];
  const state: Probe['state'] = sameLower.length > 0 ? 'fail' : score != null && score > classP95 ? 'warn' : 'pass';

  return {
    id: def.id,
    kind,
    tier,
    name,
    oldName: beforeById.get(def.id)?.name ?? name,
    beforeName: beforeFile,
    afterName,
    desc: clipById.get(def.id)?.desc ?? '',
    summary: clipById.get(def.id)?.summary ?? '',
    vfx,
    layers: vfx.layers ?? [],
    signature: layerSignature(vfx),
    result,
    score,
    evidence: bestLower,
    sameLower,
    samePeer,
    state,
    fx,
    stageFrames,
    stage: vfx.stage,
  };
});

const uniqueSignatures = new Set(probes.map((probe) => probe.signature)).size;
const lowerHits = probes.filter((probe) => lowerForms.has(probe.vfx.form));
const warnings = probes.filter((probe) => probe.state === 'warn');
const peerShared = probes.filter((probe) => probe.samePeer.length > 0);
const fxFrames = probes.reduce((sum, probe) => sum + probe.fx.length, 0);
const maxLayers = Math.max(...probes.map((probe) => probe.layers.length));
const anchorOk = probes.filter((probe) =>
  probe.layers.some((layer) => ['target', 'front', 'field', 'sky', 'group'].includes(layer.at)),
);
const stageProbes = probes.filter((probe) => probe.stage);
const stageFramesTotal = stageProbes.reduce((sum, probe) => sum + probe.stageFrames.length, 0);
const lintOk = uniqueSignatures === probes.length && probes.every((probe) => probe.layers.length > 0) && maxLayers <= 5;
const silhouetteOk = probes.every((probe) => probe.fx.length >= 4) && fxFrames === probes.length * 4;
const stageFramesOk = stageProbes.every(
  (probe) => probe.stageFrames.length > 0 && probe.stageFrames.length === probe.stage!.beats.length,
);
const stageOk =
  stageProbes.length === 2 &&
  new Set(stageProbes.map((probe) => probe.stage!.grammar)).size === 2 &&
  stageProbes.every((probe) => (STAGE_IDS as readonly string[]).includes(probe.stage!.id)) &&
  stageProbes.every((probe) => (probe.stage!.beats?.length ?? 0) >= 3) &&
  stageFramesOk;

const layerChips = (layers: VfxLayer[]) =>
  layers
    .map(
      (layer) =>
        `<span class="layer layer-${esc(layer.at)}"><b>${esc(formLabel(layer.form))}</b><i>${esc(
          ANCHOR_LABEL[layer.at] ?? layer.at,
        )}</i></span>`,
    )
    .join('');

const peerNote = (probe: Probe) => {
  if (!probe.samePeer.length) return '';
  const names = probe.samePeer.map((peer) => `${esc(peer.name)} (T${peer.tier})`).join(', ');
  return `<p class="note">Hauptform mit ${names} geteilt; die <strong>Lagenkombination</strong> bleibt eigen.</p>`;
};

const warningNote = (probe: Probe) => {
  if (probe.state !== 'warn') return '';
  return `<p class="note warn">Bildscore ${probe.score} liegt über dem Klassen-p95 von ${classP95}. Die Zielklingen erinnern an Klingenwall (T2); die Hauptform ist neu. Das ist ein Warnsignal, kein Klon-Urteil.</p>`;
};

const metricBadge = (probe: Probe) => {
  if (probe.state === 'fail') return '<span class="pill fail">T1/T2-Form</span>';
  if (probe.state === 'warn') return '<span class="pill warn">über p95</span>';
  return '<span class="pill pass">unter p95</span>';
};

const clipCard = (probe: Probe, index: number) => {
  const verdict = probe.result?.verdict ?? 'eigen';
  const evidence = probe.evidence;
  return `
  <article class="probe-card" data-tier="${probe.tier}" data-kind="${probe.kind}" style="--i:${index}">
    <header class="probe-head">
      <div>
        <span class="eyebrow">T${probe.tier} · ${KIND_LABEL[probe.kind]}</span>
        <h3>${esc(probe.name)}</h3>
        <p class="oldname">${probe.oldName === probe.name ? 'Neuaufbau' : `vorher: ${esc(probe.oldName)}`}</p>
      </div>
      <div class="verdicts">
        <span class="pill neutral">${esc(VERDICT_LABEL[verdict] ?? verdict)}</span>
        ${metricBadge(probe)}
      </div>
    </header>

    <div class="compare">
      <figure class="shot before">
        <img src="./before/${esc(probe.beforeName)}" alt="Vorher: ${esc(probe.oldName)}" ${index > 1 ? 'loading="lazy"' : ''}>
        <figcaption><span>Vorher</span><b>${esc(probe.oldName)}</b></figcaption>
      </figure>
      <figure class="shot after">
        <img src="./after/${esc(probe.afterName)}" alt="Nachher: ${esc(probe.name)}" ${index > 1 ? 'loading="lazy"' : ''}>
        <figcaption><span>Nachher</span><b>${esc(probe.name)}</b></figcaption>
      </figure>
    </div>

    <div class="fx-block">
      <div class="fx-head"><span>FX-only-Silhouette</span><small>ohne Figuren und Hintergrund</small></div>
      <div class="fx-strip">
        ${
          probe.fx.length
            ? probe.fx
                .slice(0, 4)
                .map((src, frame) => `<img src="${esc(src)}" alt="${esc(probe.name)} – Effektframe ${frame + 1}" loading="lazy">`)
                .join('')
            : '<p class="muted">Keine Silhouetten gerendert.</p>'
        }
      </div>
    </div>

    <div class="probe-body">
      <div class="layers">
        <span class="label">Lagen</span>
        <div class="layer-row">${layerChips(probe.layers)}</div>
        <p class="signature"><code>${esc(probe.signature)}</code></p>
      </div>
      <dl class="facts">
        <div><dt>Rolle</dt><dd>${esc(probe.result?.role ?? '–')}</dd></div>
        <div><dt>Wirkung</dt><dd>${esc(probe.summary || probe.desc)}</dd></div>
        <div><dt>Bildscore</dt><dd>${probe.score ?? '–'} / p95 ${classP95}</dd></div>
        <div><dt>Nächste T1/T2</dt><dd>${
          evidence
            ? `${esc(evidence.refName)} (T${evidence.refTier}, ${esc(formLabel(evidence.refForm))})`
            : '–'
        }</dd></div>
      </dl>
    </div>

    ${probe.stage ? `<p class="stage-line"><span>Bühne</span> <code>${esc(probe.stage.id)}</code> · ${esc(
      probe.stage.grammar,
    )} · ${probe.stage.duration} ms · ${probe.stage.beats.length} Beats</p>` : ''}
    ${peerNote(probe)}
    ${warningNote(probe)}
  </article>`;
};

const stageCard = (probe: Probe) => {
  const stage = probe.stage!;
  const frames = probe.stageFrames;
  return `
  <article class="stage-card">
    <header>
      <span class="eyebrow">T${probe.tier} · Ultimate</span>
      <h3>${esc(probe.name)}</h3>
      <p><code>${esc(stage.id)}</code> · Grammatik <strong>${esc(stage.grammar)}</strong></p>
    </header>
    <div class="stage-frames">
      ${
        frames.length
          ? frames
              .map((src, index) => {
                const beat = stage.beats[index];
                const caption = beat
                  ? `${Math.round(beat.at * stage.duration)} ms · ${esc(beat.label)}`
                  : `Frame ${index + 1}`;
                return `<figure class="stage-frame"><img src="${esc(src)}" alt="${esc(probe.name)} – ${caption}" loading="lazy"><figcaption>${caption}</figcaption></figure>`;
              })
              .join('')
          : '<p class="stage-missing">Bühnenbilder fehlen. Bitte <code>npm run review:silhouette</code> ausführen.</p>'
      }
    </div>
    <div class="beats">
      ${stage.beats
        .map(
          (beat) =>
            `<div class="beat" style="--at:${beat.at}"><b>${Math.round(beat.at * stage.duration)} ms</b><span>${esc(
              beat.label,
            )}</span></div>`,
        )
        .join('')}
    </div>
    <dl class="stage-facts">
      <div><dt>Anker</dt><dd>${esc(ANCHOR_LABEL[stage.anchor] ?? stage.anchor)}</dd></div>
      <div><dt>Requisit</dt><dd>${esc(stage.prop)}</dd></div>
      <div><dt>Residuum (Bühnenmotiv)</dt><dd>${esc(stage.residue)}</dd></div>
      <div><dt>Dauer</dt><dd>${stage.duration} ms</dd></div>
    </dl>
  </article>`;
};

const gateRows = [
  {
    n: '01',
    title: 'Rezept-Lint',
    state: lintOk ? 'pass' : 'fail',
    value: `${probes.length}/11`,
    text: `Alle elf Clips tragen ein registriertes Rezept, ${uniqueSignatures}/11 eigene Lagenkombinationen, ${maxLayers} Lagen maximal.`,
    
  },
  {
    n: '02',
    title: 'Silhouette',
    state: silhouetteOk && lowerHits.length === 0 ? 'pass' : 'fail',
    value: `${fxFrames} Bilder`,
    text: `FX-only gerendert, ohne Figuren und Arena-Hintergrund; Ultimaten zeigen ihre Bühne. ${lowerHits.length === 0 ? 'Keine der elf Hauptformen kommt in T1/T2 des Kriegers vor.' : `${lowerHits.length} Hauptformen kommen in T1/T2 vor.`}`,
  },
  {
    n: '03',
    title: 'Bühnen-Registry',
    state: stageOk ? 'pass' : 'fail',
    value: `${stageProbes.length}/2 · ${stageFramesTotal} Bilder`,
    text: `${stageProbes.length === 2 ? 'Zwei eigene Bühnen' : 'Nicht beide Bühnen registriert'}, ${new Set(stageProbes.map((probe) => probe.stage!.grammar)).size} Grammatiken (rise/descend), Requisit, Residuum und je Beat ein ungeschnittenes Bühnenbild.`,
    
  },
  {
    n: '04',
    title: 'Baseline',
    state: lowerHits.length ? 'fail' : warnings.length ? 'warn' : 'pass',
    value: `${lowerHits.length} T1/T2 · ${warnings.length} Warnung`,
    text: `${lowerHits.length === 0 ? 'Kein Clip erbt eine T1/T2-Hauptform.' : `${lowerHits.length} Clips erben eine T1/T2-Hauptform.`} ${warnings.length} Clip liegt über dem Klassen-p95 (${classP95}); ${peerShared.length} teilen eine Hauptform im hohen Kit, aber keine Lagenkombination.`,
  },
  {
    n: '05',
    title: 'Lesbarkeit',
    state: anchorOk.length === probes.length ? 'pass' : 'fail',
    value: `${anchorOk.length}/${probes.length}`,
    text: 'Jeder Clip hat einen Ziel-, Front-, Feld-, Himmel- oder Gruppenanker; kein Clip wirkt nur am Wirker. Himmelsurteil ist bewusst single-target.',
  },
];

const gateCards = gateRows
  .map(
    (gate) => `
    <article class="gate gate-${gate.state}">
      <div class="gate-top"><span class="gate-n">${gate.n}</span><span class="pill ${gate.state}">${
        gate.state === 'pass' ? 'Bestanden' : gate.state === 'warn' ? 'Warnung' : 'Nicht bestanden'
      }</span></div>
      <h3>${gate.title}</h3>
      <strong>${gate.value}</strong>
      <p>${gate.text}</p>
    </article>`,
  )
  .join('');

const tableRows = probes
  .map(
    (probe) => `
    <tr class="${probe.state}">
      <td>T${probe.tier}</td>
      <td>${esc(KIND_LABEL[probe.kind])}</td>
      <td><strong>${esc(probe.name)}</strong></td>
      <td><code>${esc(probe.signature)}</code></td>
      <td>${probe.score ?? '–'}</td>
      <td>${metricBadge(probe)}</td>
      <td>${probe.sameLower.length} / ${probe.samePeer.length}</td>
    </tr>`,
  )
  .join('');

const html = `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Krieger-Probe · T3/T4-Neuaufbau</title>
  <link rel="stylesheet" href="./probe.css">
</head>
<body>
  <div class="grain"></div>
  <header class="hero">
    <nav class="crumbs"><a href="../index.html">Gesamtreview</a><span>/</span><span>Probe</span></nav>
    <p class="kicker">Phase 0 + 1 · Krieger</p>
    <h1>Elf Clips, zwei Bühnen,<br><em>eine neue Silhouette.</em></h1>
    <p class="lead">Der komplette T3/T4-Neuaufbau des Kriegers: zwei Grundangriffe, sieben Fähigkeiten und beide Ultimaten. Vorher/Nachher, FX-only-Silhouetten und die fünf Gates des Probe-Passes.</p>
    <div class="stats">
      <div><b>${probes.length}</b><span>von 144 Clips</span></div>
      <div><b>${stageProbes.length}</b><span>eigene Bühnen</span></div>
      <div><b>${fxFrames}</b><span>FX-only-Bilder</span></div>
      <div><b>${uniqueSignatures}/11</b><span>eigene Lagen</span></div>
      <div class="${warnings.length ? 'warn' : ''}"><b>${warnings.length}</b><span>Warnsignal</span></div>
    </div>
    <p class="hero-note">Elf Clips plus eine additive Regel. T1/T2 und die anderen sieben Klassen sind unverändert; die Engine hat nur <code>bonusVs</code> dazubekommen. Wenn das trägt, folgen die restlichen 77 hohen Clips nach demselben Verfahren.</p>
  </header>

  <main>
    <section id="gates">
      <div class="section-head"><span class="num">01</span><div><h2>Die fünf Gates</h2><p>Nicht „sieht gut aus“, sondern prüfbare Bedingungen. Ein Warnsignal bleibt sichtbar.</p></div></div>
      <div class="gate-grid">${gateCards}</div>
    </section>

    <section id="clips">
      <div class="section-head"><span class="num">02</span><div><h2>Die elf Clips</h2><p>Vorher der gesicherte Ist-Stand, nachher das neue Rezept. Die Silhouette darunter ist nur der Effekt.</p></div></div>
      <div class="filters" role="group" aria-label="Clips filtern">
        <button class="chip active" data-filter="all">Alle</button>
        <button class="chip" data-filter="t3">T3</button>
        <button class="chip" data-filter="t4">T4</button>
        <button class="chip" data-filter="ultimate">Ultimaten</button>
        <button class="chip" data-filter="warn">Warnungen</button>
      </div>
      <div class="probe-grid">${probes.map(clipCard).join('')}</div>
    </section>

    <section id="stages">
      <div class="section-head"><span class="num">03</span><div><h2>Zwei Bühnen, zwei Grammatiken</h2><p>Der Renderer schaltet über die Stage-ID, nicht über die Klasse. T3 steigt, T4 fällt.</p></div></div>
      <p class="stage-note">Die Bühne startet mit dem Cast-Event und läuft 1,8–1,9 s. Der Kampf legt das Event bis 340 ms vor die Schadensanwendung; der Treffer folgt also am Ende des Vorlaufs. Das Sheet zeigt die Bühne ab dem Cast, nicht exakt den Trefferzeitpunkt.</p>
      <div class="stage-grid">${stageProbes.map(stageCard).join('')}</div>
    </section>

    <section id="measure">
      <div class="section-head"><span class="num">04</span><div><h2>Messung</h2><p>Bildscore gegen die nächste T1/T2-Referenz. Der Score ist ein Warnsignal, kein Urteil.</p></div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Stufe</th><th>Art</th><th>Clip</th><th>Lagen</th><th>Score</th><th>Gate</th><th>T1/T2 · Peer</th></tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
      <p class="method">Klassen-p95 des Kriegers: <strong>${classP95}</strong> aus ${sim.baselineByClass.warrior.pairs} T1/T2-Paaren. „Peer“ zählt Clips aus T3/T4 derselben Klasse mit derselben Hauptform; die Lagenkombination ist trotzdem eigen.</p>
    </section>

    <section id="limits">
      <div class="section-head"><span class="num">05</span><div><h2>Grenzen</h2><p>Was diese Probe zeigt – und was nicht.</p></div></div>
      <div class="limits">
        <p><strong>11 von 144 Clips.</strong> Nur Krieger T3/T4. Die anderen sieben Klassen und T1/T2 sind unberührt; die Engine hat nur die additive <code>bonusVs</code>-Regel bekommen.</p>
        <p><strong>Gerendert, nicht gespielt.</strong> Die GIFs und Silhouetten kommen aus dem echten Arena-Renderer, aber ohne interaktiven Kampf. Das Spielgefühl im Gefecht ist noch nicht geprüft.</p>
        <p><strong>Die Bildmetrik zählt Formen.</strong> Ein hoher Score heißt nicht „Klon“; er zeigt, wo zwei Effekte dieselbe Fläche, Farbe und Bewegung teilen. Deshalb bleibt Klingenriss als Warnung stehen.</p>
        <p><strong>Balance nicht einzeln geprüft.</strong> Die bestehende Balance- und Support-Suite läuft; sie bewertet aber keine der elf neuen Fähigkeiten isoliert.</p>
      </div>
    </section>
  </main>

  <footer>
    <p><strong>Freigabe:</strong> Das ist Phase 0 + 1. Wenn die elf Clips und die zwei Bühnen tragen, werden die restlichen 77 hohen Clips und 14 Bühnen nach demselben Verfahren gebaut.</p>
    <p><a href="../index.html">Gesamtreview (Stand vor der Probe) · 88 hohe Clips</a> · <a href="../../animation-sheet/index.html">Animationssheet</a></p>
  </footer>
  <script src="./probe.js"></script>
</body>
</html>`;

const css = `:root{
  --bg:#0b0910;--panel:#15111d;--panel2:#1c1627;--line:#332a44;--ink:#f4ecdf;--muted:#9d92ab;
  --gold:#f0c46a;--blue:#8fb6ff;--green:#8fe3b0;--red:#ff8f8f;--warn:#ffc36b;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:radial-gradient(1200px 700px at 20% -10%,#231b33 0%,var(--bg) 55%) fixed;color:var(--ink);font:16px/1.55 "Trebuchet MS",Verdana,sans-serif}
body:before{content:"";position:fixed;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,transparent 1px 3px);z-index:9;mix-blend-mode:overlay}
a{color:var(--gold)}
.grain{position:fixed;inset:0;pointer-events:none;opacity:.25;background-image:radial-gradient(#fff 0.5px,transparent 0.5px);background-size:5px 5px;mix-blend-mode:soft-light}
.hero{max-width:1180px;margin:0 auto;padding:34px 24px 14px}
.crumbs{display:flex;gap:8px;color:var(--muted);font-size:12px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:38px}
.crumbs a{color:var(--muted);text-decoration:none}
.crumbs a:hover{color:var(--gold)}
.kicker{color:var(--gold);font-size:12px;letter-spacing:.22em;text-transform:uppercase;margin:0 0 12px}
h1{font-size:clamp(36px,6vw,70px);line-height:.98;margin:0 0 22px;letter-spacing:-.03em;font-weight:800}
h1 em{font-style:normal;color:var(--gold)}
.lead{max-width:760px;color:#cfc5d8;font-size:18px;margin:0 0 30px}
.stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--line);background:linear-gradient(180deg,#181222,#100c18);border-radius:16px;overflow:hidden}
.stats div{padding:16px 18px;border-right:1px solid var(--line)}
.stats div:last-child{border-right:0}
.stats b{display:block;font-size:28px;color:var(--gold);line-height:1}
.stats span{display:block;color:var(--muted);font-size:12px;margin-top:5px}
.stats .warn b{color:var(--warn)}
.hero-note{color:var(--muted);font-size:13px;margin:16px 0 0}
main{max-width:1180px;margin:0 auto;padding:12px 24px 40px}
section{padding:42px 0;border-top:1px solid var(--line)}
.section-head{display:flex;gap:16px;align-items:flex-start;margin-bottom:24px}
.section-head .num{color:var(--gold);border:1px solid #5d4a28;background:#1d1710;border-radius:999px;width:34px;height:34px;display:grid;place-items:center;font-size:12px;flex:none;margin-top:4px}
h2{font-size:30px;margin:0 0 5px;letter-spacing:-.02em}
.section-head p{margin:0;color:var(--muted);max-width:760px}
.gate-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.gate{background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:14px;padding:16px;min-height:215px;position:relative;overflow:hidden}
.gate:after{content:"";position:absolute;inset:0 0 auto;height:2px;background:var(--green);opacity:.75}
.gate-warn:after{background:var(--warn)}
.gate-fail:after{background:var(--red)}
.gate-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:18px}
.gate-n{color:#6e617f;font-size:12px;letter-spacing:.14em}
.gate h3{font-size:17px;margin:0 0 8px}
.gate strong{color:var(--gold);font-size:13px;display:block;margin-bottom:8px}
.gate p{margin:0;color:var(--muted);font-size:12.5px;line-height:1.45}
.pill{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:2px 8px;font-size:10px;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.pill.pass{border-color:#2d6b4a;color:var(--green);background:#10251a}
.pill.warn{border-color:#73592c;color:var(--warn);background:#261d0d}
.pill.fail{border-color:#7a3333;color:var(--red);background:#2a1111}
.pill.neutral{color:#cfc5d8;background:#191321}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 18px}
.chip{appearance:none;border:1px solid var(--line);background:#14101d;color:#cfc5d8;border-radius:999px;padding:6px 13px;font:inherit;font-size:13px;cursor:pointer}
.chip:hover{border-color:#6b587f;color:#fff}
.chip.active{border-color:var(--gold);color:#1a1206;background:var(--gold);font-weight:700}
.probe-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.probe-card{background:linear-gradient(180deg,#181322,#110d19);border:1px solid var(--line);border-radius:18px;overflow:hidden;padding:16px;position:relative}
.probe-card[hidden]{display:none}
.probe-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:12px}
.eyebrow{color:var(--gold);font-size:11px;letter-spacing:.14em;text-transform:uppercase}
.probe-head h3{margin:2px 0 1px;font-size:22px;letter-spacing:-.01em}
.oldname{margin:0;color:var(--muted);font-size:12px}
.verdicts{display:flex;flex-direction:column;gap:6px;align-items:flex-end}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.shot{margin:0;background:#08060c;border:1px solid #2a2238;border-radius:10px;overflow:hidden}
.shot img{display:block;width:100%;aspect-ratio:460/330;object-fit:cover;image-rendering:pixelated}
.shot figcaption{display:flex;justify-content:space-between;gap:8px;padding:6px 8px;font-size:11px;border-top:1px solid #251e31;background:#0f0b15}
.shot figcaption span{color:var(--muted);text-transform:uppercase;letter-spacing:.1em;font-size:9px}
.shot figcaption b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.shot.after figcaption b{color:var(--gold)}
.fx-block{margin-top:10px;border:1px solid #241d31;border-radius:10px;background:#0a070f;padding:8px}
.fx-head{display:flex;justify-content:space-between;color:var(--muted);font-size:10px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:6px}
.fx-head small{text-transform:none;letter-spacing:0;font-size:10px;color:#6f6480}
.fx-strip{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}
.fx-strip img{display:block;width:100%;aspect-ratio:460/330;object-fit:cover;background:radial-gradient(circle at 50% 60%,#202a3d,#11151f 72%);image-rendering:pixelated;border-radius:4px;filter:brightness(1.65) contrast(1.12)}
.probe-body{display:grid;grid-template-columns:1.1fr 1fr;gap:14px;margin-top:12px}
.label{display:block;color:var(--muted);font-size:10px;letter-spacing:.12em;text-transform:uppercase;margin-bottom:6px}
.layer-row{display:flex;flex-wrap:wrap;gap:5px}
.layer{display:inline-flex;align-items:center;gap:5px;border:1px solid #342a46;background:#171120;border-radius:7px;padding:4px 7px;font-size:11px}
.layer b{font-weight:700;color:#e8ddf5}
.layer i{font-style:normal;color:var(--blue);font-size:9px;text-transform:uppercase;letter-spacing:.08em}
.layer-field i{color:var(--gold)}
.layer-sky i{color:#c5b3ff}
.signature{margin:7px 0 0;color:var(--muted);font-size:11px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#d9c9ff;background:#100c18;border:1px solid #2a2238;border-radius:4px;padding:0 4px;font-size:.92em}
.facts{margin:0;display:grid;gap:6px}
.facts div{display:grid;grid-template-columns:74px 1fr;gap:8px;border-top:1px solid #241d31;padding-top:5px}
.facts dt{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.08em;padding-top:1px}
.facts dd{margin:0;font-size:12px;line-height:1.4}
.stage-line{margin:10px 0 0;padding-top:8px;border-top:1px solid #241d31;font-size:11px;color:var(--muted)}
.stage-line span{color:var(--gold);text-transform:uppercase;letter-spacing:.1em;font-size:9px;margin-right:5px}
.note{margin:8px 0 0;font-size:11.5px;color:var(--muted);padding:7px 9px;border-left:2px solid #4a3a5f;background:#120e1a;border-radius:0 6px 6px 0}
.note.warn{border-left-color:var(--warn);color:#e6cfa4}
.note strong{color:#fff}
.stage-note{margin:0 0 18px;color:var(--muted);font-size:13px;max-width:860px}
.stage-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.stage-card{background:linear-gradient(180deg,#191323,#100c17);border:1px solid var(--line);border-radius:18px;padding:18px}
.stage-card header{margin-bottom:12px}
.stage-card h3{margin:2px 0 4px;font-size:26px}
.stage-card header p{margin:0;color:var(--muted);font-size:12px}
.stage-frames{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:14px}
.stage-frame{margin:0;min-width:0}
.stage-frame img{width:100%;aspect-ratio:1000/560;object-fit:cover;background:#08060c;border:1px solid #2a2238;border-radius:6px;image-rendering:pixelated}
.stage-frame figcaption{color:var(--muted);font-size:10.5px;padding:3px 1px 0}
.stage-missing{grid-column:1/-1;color:var(--warn);font-size:12px;margin:0}
.beats{display:flex;gap:6px;margin-bottom:14px}
.beat{flex:1;border-top:2px solid var(--gold);padding-top:6px}
.beat b{display:block;color:var(--gold);font-size:10px}
.beat span{display:block;color:#cfc5d8;font-size:11px;line-height:1.3}
.stage-facts{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:8px}
.stage-facts div{border-top:1px solid #241d31;padding-top:5px}
.stage-facts dt{color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:.1em}
.stage-facts dd{margin:1px 0 0;font-size:12px}
.table-wrap{overflow:auto;border:1px solid var(--line);border-radius:12px}
table{width:100%;border-collapse:collapse;min-width:760px;font-size:12.5px}
th,td{text-align:left;padding:9px 11px;border-bottom:1px solid #241d31;vertical-align:top}
th{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.1em;background:#120e19;position:sticky;top:0}
tbody tr:last-child td{border-bottom:0}
tbody tr.warn{background:#1d160c}
tbody tr.fail{background:#211010}
td code{white-space:nowrap}
.method{color:var(--muted);font-size:12px;margin:10px 0 0}
.limits{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.limits p{margin:0;background:#120e19;border:1px solid #241d31;border-radius:10px;padding:12px 14px;color:var(--muted);font-size:13px}
.limits strong{color:var(--ink)}
footer{max-width:1180px;margin:0 auto;padding:22px 24px 50px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}
footer p{margin:0 0 10px}
footer strong{color:var(--gold)}
@media (max-width:1000px){
  .gate-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .stats{grid-template-columns:repeat(3,1fr)}
  .stats div:nth-child(3){border-right:0}
  .probe-grid,.stage-grid{grid-template-columns:1fr}
}
@media (max-width:620px){
  .hero{padding-top:22px}
  .stats{grid-template-columns:repeat(2,1fr)}
  .stats div{border-bottom:1px solid var(--line)}
  .gate-grid{grid-template-columns:1fr}
  .compare{grid-template-columns:1fr}
  .probe-body{grid-template-columns:1fr}
  .limits{grid-template-columns:1fr}
  .section-head{gap:10px}
  h2{font-size:24px}
  .beats{grid-template-columns:1fr 1fr}
}
`;

const js = `(() => {
  const chips = [...document.querySelectorAll('[data-filter]')];
  const cards = [...document.querySelectorAll('.probe-card')];
  const apply = (filter) => {
    for (const chip of chips) chip.classList.toggle('active', chip.dataset.filter === filter);
    for (const card of cards) {
      const tier = card.dataset.tier;
      const kind = card.dataset.kind;
      const warn = card.querySelector('.pill.warn') !== null;
      const show =
        filter === 'all' ||
        (filter === 't3' && tier === '3') ||
        (filter === 't4' && tier === '4') ||
        (filter === 'ultimate' && kind === 'ultimate') ||
        (filter === 'warn' && warn);
      card.hidden = !show;
    }
  };
  for (const chip of chips) chip.addEventListener('click', () => apply(chip.dataset.filter));
})();
`;

mkdirSync(PROBE, { recursive: true });
writeFileSync(join(PROBE, 'index.html'), html);
writeFileSync(join(PROBE, 'probe.css'), css);
writeFileSync(join(PROBE, 'probe.js'), js);

console.log(`[review:probe] ${probes.length} Clips, ${stageProbes.length} Bühnen, ${fxFrames} Silhouetten`);
console.log(`[review:probe] ${uniqueSignatures}/11 eigene Lagen, ${lowerHits.length} T1/T2-Hauptformen, ${warnings.length} Warnung(en)`);
console.log(`[review:probe] Ausgabe: ${join(PROBE, 'index.html')}`);
