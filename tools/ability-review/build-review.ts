/**
 * Baut das Review-Sheet: Befund, Messung und Vorschlag für den T3/T4-Neuaufbau.
 *
 * Quelle:
 *   analysis/clips.json       – alle 144 Clips aus den Spieldaten
 *   analysis/similarity.json  – Rezept-, Bild- und Mechanikvergleich
 *   proposals.ts              – der inhaltliche Vorschlag
 *
 * Ausgabe: artifacts/ability-review/index.html + media/ + review.css/js
 *
 * Aufruf: npm run review:sheet
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { CLASS_ARCS, CRITERIA, OPEN_QUESTIONS, PHASES, PRIMITIVES, PROPOSALS } from './proposals';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'artifacts', 'ability-review');
const SHEET = join(ROOT, 'artifacts', 'animation-sheet');
const MEDIA = join(OUT, 'media');

interface Clip {
  id: string;
  kind: 'basic' | 'ability' | 'ultimate';
  classId: string;
  className: string;
  tier: number;
  tierName: string;
  tierTitle: string;
  name: string;
  desc: string;
  element: string;
  cooldown: number;
  targets: string[];
  effects: string[];
  statuses: string[];
  hits: number;
  execute: { threshold: number; bonus: number } | null;
  effectList: { kind: string; target: string; status?: string; power?: number; duration?: number; stacks?: number; hits?: number; buff?: string }[];
  summary: string;
  vfx: { form: string; color: string; accent?: string; follow?: string; projectile?: string; count?: number; size?: number; sky?: boolean } | null;
  summonCount: number;
}

interface Ranked {
  refId: string;
  refName: string;
  refTier: number;
  refForm: string;
  score: number;
  visual: { score: number; iou: number; hueCos: number; tempo: number };
  recipe: { formSame: boolean; deltaE: number | null; recipeScore: number };
  mech: { sameRole: boolean; roleA: string; roleB: string; sharedStatuses: string[]; mechScore: number };
}

interface Result {
  id: string;
  verdict: 'klon' | 'recycle' | 'rolle' | 'eigen' | 'bauartgleich';
  cause: 'lower' | 'peer' | 'both' | 'role' | 'none';
  role: string;
  /** Die eine Referenz, die das Urteil trägt — aus der Analyse, nicht neu gewählt. */
  evidenceRef: Ranked | null;
  sameFormLower: { id: string; name: string; tier: number; form: string }[];
  sameFormPeer: { id: string; name: string; tier: number; kind: string; form: string }[];
}

interface Similarity {
  summary: {
    clips: number; lowerClips: number; highClips: number;
    baseline: { median: number; p90: number; p95: number; max: number };
    verdictCounts: Record<string, number>;
    forms: number; formClips: number;
    validation: { sameFormMean: number; diffFormMean: number; sameFormMedian: number; diffFormMedian: number; pairs: number };
  };
  results: Record<string, Result>;
  ultMatrix: Record<string, { names: Record<string, string>; pairs: Record<string, number>; mean: number; min: number }>;
  formStats: { form: string; count: number; clips: { id: string; name: string; classId: string; tier: number; kind: string }[] }[];
  baselineByClass: Record<string, { median: number }>;
}

const clipsData: Clip[] = JSON.parse(readFileSync(join(OUT, 'analysis', 'clips.json'), 'utf8')).clips;
const sim: Similarity = JSON.parse(readFileSync(join(OUT, 'analysis', 'similarity.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(SHEET, 'manifest.json'), 'utf8')) as {
  clips: { id: string; file: string; classId: string; tier: number; kind: string; name: string }[];
};

const byId = new Map(clipsData.map((c) => [c.id, c]));
/** Statt die Manifest-ID-Konvention zu wiederholen: über Klasse, Stufe, Art und Namen suchen. */
const manifestIndex = new Map(manifest.clips.map((c) => [`${c.classId}|${c.tier}|${c.kind}|${c.name}`, c]));

const CLASS_ORDER = ['warrior', 'mage', 'assassin', 'ranger', 'berserker', 'paladin', 'healer', 'summoner'];
const CLASS_LABEL: Record<string, string> = {
  warrior: 'Krieger', mage: 'Magier', assassin: 'Assassine', ranger: 'Bogenschütze',
  berserker: 'Berserker', paladin: 'Paladin', healer: 'Heiler', summoner: 'Beschwörer',
};
const KIND_LABEL: Record<string, string> = { basic: 'Grundangriff', ability: 'Fähigkeit', ultimate: 'Ultimate' };
const VERDICT_LABEL: Record<string, string> = {
  klon: 'Klon', recycle: 'Recycling', rolle: 'Rollenkopie', eigen: 'Eigenständig', bauartgleich: 'Bauartgleich',
};
const VERDICT_HINT: Record<string, string> = {
  klon: 'Gleiche Animationsform wie eine Fähigkeit aus T1/T2, fast dieselbe Farbe — derselbe Ablauf.',
  recycle: 'Teilt die Animationsform mit einer anderen Fähigkeit derselben Klasse — aus T1/T2 oder aus dem hohen Kit.',
  rolle: 'Neue Form, aber dieselbe Spielrolle wie eine Fähigkeit aus T1/T2 derselben Klasse.',
  eigen: 'Gegenüber T1/T2 derselben Klasse in Form und Rolle eigenständig; wird im Kapitel-Neuaufbau trotzdem überarbeitet.',
  bauartgleich: 'Vor der Probe zeichneten Ultimaten je Klasse eine gemeinsame Bühne; die Stufe fügte nur Ringe und Partikel hinzu.',
};

/* ------------------------------------------------------------------ Checks */
const high = clipsData.filter((c) => c.tier >= 3);
const missing = high.filter((c) => !PROPOSALS[c.id]);
if (missing.length) {
  throw new Error(`Kein Vorschlag für: ${missing.map((c) => c.id).join(', ')}`);
}
const extra = Object.keys(PROPOSALS).filter((id) => !byId.has(id) || (byId.get(id)?.tier ?? 0) < 3);
if (extra.length) throw new Error(`Vorschlag ohne Clip: ${extra.join(', ')}`);
for (const classId of CLASS_ORDER) {
  if (!CLASS_ARCS[classId]) throw new Error(`Kein Kapitel für ${classId}`);
}

const EXISTING_FORMS = new Set(clipsData.map((c) => c.vfx?.form).filter((f): f is string => !!f));
const KNOWN_FORMS = new Set([...EXISTING_FORMS, ...PRIMITIVES.map((p) => p.id)]);
const usedPrimitives = new Map<string, Set<string>>();
for (const [id, p] of Object.entries(PROPOSALS)) {
  const clip = byId.get(id)!;
  for (const field of [p.visual]) {
    for (const match of field.matchAll(/`([a-z]+)`/g)) {
      if (!KNOWN_FORMS.has(match[1])) throw new Error(`Unbekannter Bildbaustein \`${match[1]}\` in ${id}`);
      if (PRIMITIVES.some((x) => x.id === match[1])) {
        if (!usedPrimitives.has(match[1])) usedPrimitives.set(match[1], new Set());
        usedPrimitives.get(match[1])!.add(clip.classId);
      }
    }
  }
}
const layerKeys = new Map<string, string>();
for (const [id, p] of Object.entries(PROPOSALS)) {
  const clip = byId.get(id)!;
  if (clip.kind === 'ultimate') continue;
  const forms = [...p.visual.matchAll(/`([a-z]+)`/g)].map((m) => m[1]);
  if (!forms.length) throw new Error(`Keine Bildform in ${id}`);
  if (!PRIMITIVES.some((x) => x.id === forms[0])) {
    throw new Error(`Erste Lage in ${id} ist kein neuer Baustein: ${forms[0]}`);
  }
  // Der Warum-Text nennt neue und abgelöste Formen; beide müssen bekannte
  // Bildbausteine sein, eine feste Reihenfolge gibt es nicht.
  for (const match of p.why.matchAll(/`([a-z]+)`/g)) {
    if (!KNOWN_FORMS.has(match[1])) throw new Error(`Unbekannter Bildbaustein \`${match[1]}\` in ${id}`);
  }
  const key = `${clip.classId}:${forms.slice(0, 2).join('+')}`;
  if (layerKeys.has(key)) throw new Error(`Gleiche Bildkombination in ${id} und ${layerKeys.get(key)}`);
  layerKeys.set(key, id);
}

/* ------------------------------------------------------------------ Media */
rmSync(MEDIA, { recursive: true, force: true });
mkdirSync(join(MEDIA, 'gifs'), { recursive: true });

const copied = new Set<string>();
function gifFor(clip: Clip): string {
  const entry = manifestIndex.get(`${clip.classId}|${clip.tier}|${clip.kind}|${clip.name}`);
  if (!entry) throw new Error(`Kein Manifest-Eintrag für ${clip.classId} T${clip.tier} ${clip.kind} ${clip.name}`);
  const name = basename(entry.file);
  if (!copied.has(name)) {
    copyFileSync(join(SHEET, entry.file), join(MEDIA, 'gifs', name));
    copied.add(name);
  }
  return `./media/gifs/${name}`;
}

/* --------------------------------------------------------------- Helpers */
const esc = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Escaped text with inline `code` markers. */
const md = (value: string): string => esc(value).replace(/`([^`]+)`/g, '<code>$1</code>');

/** Altname → neuer Arbeitstitel; bei gleichem Namen als Neuaufbau markiert. */
function titleChange(oldName: string, newName: string): string {
  if (oldName === newName) {
    return `<strong class="old same">${esc(oldName)}</strong><span class="rebuild">Neuaufbau</span>`;
  }
  return `<strong class="old">${esc(oldName)}</strong><span class="to">→</span><strong class="new">${esc(newName)}</strong>`;
}

function purple(clip: Clip): string {
  const c = clip.vfx?.color;
  if (!c) return '#c8b6ff';
  return c;
}
function badge(verdict: string, small = false): string {
  return `<span class="badge v-${verdict}${small ? ' small' : ''}">${VERDICT_LABEL[verdict]}</span>`;
}
function formOf(clip: Clip): string {
  return clip.vfx?.form ?? 'Klassenbühne';
}
function evidence(res: Result, clip: Clip): string {
  const ref = res.evidenceRef;
  if (!ref) return 'Keine Vergleichsdaten.';
  const parts: string[] = [];
  if (res.verdict === 'bauartgleich') {
    parts.push('Vor der Probe zeichnete der Renderer je Klasse <em>eine</em> Bühne (<code>ULT_DRAW[klasse]</code>); Stufe 3 und 4 ergänzten nur Ringe, Partikel und ein Motiv.');
    parts.push(`Gemessene Bildähnlichkeit über alle vier Stufen: <strong>${sim.ultMatrix[clip.classId].mean}</strong> von 100.`);
    return parts.join(' ');
  }
  if (res.cause === 'lower' || res.cause === 'both') {
    const de = ref.recipe.deltaE != null ? `, Farbabstand ΔE ${ref.recipe.deltaE}` : '';
    parts.push(`Teilt die Form <code>${formOf(clip)}</code> mit ${esc(ref.refName)} (T${ref.refTier})${de}.`);
    if (res.sameFormLower.length > 1) {
      const others = res.sameFormLower.filter((c) => c.id !== ref.refId).map((c) => `${esc(c.name)} (T${c.tier})`);
      if (others.length) parts.push(`Dieselbe Form außerdem: ${others.join(', ')}.`);
    }
  }
  if (res.cause === 'peer' || res.cause === 'both') {
    const peers = res.sameFormPeer.filter((c) => c.id !== ref.refId);
    const names = (res.cause === 'peer' ? res.sameFormPeer : peers).map((c) => `${esc(c.name)} (T${c.tier})`).join(', ');
    if (names) parts.push(`Dieselbe Form im hohen Kit: ${names}.`);
  }
  if (res.cause === 'role') {
    parts.push(`Neue Form, aber dieselbe Rolle wie ${esc(ref.refName)} (T${ref.refTier}): ${esc(res.role)}.`);
  }
  if (res.cause === 'none') {
    parts.push(`Gegenüber T1/T2 eigenständig (Form <code>${formOf(clip)}</code>, Rolle ${esc(res.role)}).`);
  }
  parts.push(`Bildähnlichkeit ${ref.visual.score} — T1/T2-Baseline der Klasse: Median ${sim.baselineByClass[clip.classId]?.median ?? '–'}.`);
  return parts.join(' ');
}
function peerNote(clip: Clip): string {
  const res = sim.results[clip.id];
  if (res.cause === 'peer' || res.cause === 'both') return '';
  const peers = res.sameFormPeer.filter((p) => p.id !== clip.id);
  if (!peers.length) return '';
  return `<p class="peer-note">Auch mit <strong>${peers.map((p) => esc(p.name)).join(', ')}</strong> identisch.</p>`;
}

/* ------------------------------------------------------------- Kennzahlen */
const counts = sim.summary.verdictCounts;
const repeats = counts.klon + counts.recycle;
const abilityCount = high.filter((c) => c.kind === 'ability').length;
const basicCount = high.filter((c) => c.kind === 'basic').length;
const ultCount = high.filter((c) => c.kind === 'ultimate').length;
const klonExamples = high
  .filter((c) => sim.results[c.id].verdict === 'klon')
  .sort((a, b) => (sim.results[b.id].evidenceRef?.visual.score ?? 0) - (sim.results[a.id].evidenceRef?.visual.score ?? 0))
  .slice(0, 3)
  .map((c) => `${esc(c.name)} ↔ ${esc(sim.results[c.id].evidenceRef?.refName ?? '')}`)
  .join(', ');
const nonUltimates = high.filter((c) => c.kind !== 'ultimate');
const lowerRepeat = nonUltimates.filter((c) => sim.results[c.id].sameFormLower.length > 0).length;
const onlyPeerRepeat = nonUltimates.filter((c) => sim.results[c.id].sameFormLower.length === 0 && sim.results[c.id].sameFormPeer.length > 0).length;
const ultMean = Object.values(sim.ultMatrix).reduce((a, b) => a + b.mean, 0) / CLASS_ORDER.length;
const formMax = Math.max(...sim.formStats.map((f) => f.count));

/* ------------------------------------------------------- Vergleichskarten */
interface CardPair { clip: Clip; ref: Clip; res: Result }
const cards: CardPair[] = [];
/** Jedes Paar nur einmal zeigen — die beiden besten Kandidaten einer Klasse sind oft dieselbe Begegnung. */
const usedPairs = new Set<string>();
for (const classId of CLASS_ORDER) {
  const candidates = high
    .filter((c) => c.classId === classId && c.kind !== 'ultimate')
    .filter((c) => ['klon', 'recycle'].includes(sim.results[c.id].verdict))
    .sort((a, b) => (sim.results[b.id].evidenceRef?.visual.score ?? 0) - (sim.results[a.id].evidenceRef?.visual.score ?? 0));
  let picked = 0;
  for (const clip of candidates) {
    if (picked >= 2) break;
    const res = sim.results[clip.id];
    const ref = res.evidenceRef;
    const refClip = ref ? byId.get(ref.refId) : undefined;
    if (!ref || !refClip) continue;
    const key = [clip.id, ref.refId].sort().join('|');
    if (usedPairs.has(key)) continue;
    usedPairs.add(key);
    cards.push({ clip, ref: refClip, res });
    picked++;
  }
}

/* --------------------------------------------------------------- Markup */
const statCards = `
<div class="stats">
  <div class="stat"><strong>${sim.summary.highClips}</strong><span>geprüfte T3/T4-Clips</span></div>
  <div class="stat"><strong>${repeats + counts.bauartgleich}</strong><span>wiederholen eine Bildform</span></div>
  <div class="stat"><strong>${counts.klon}</strong><span>direkte Klone aus T1/T2</span></div>
  <div class="stat"><strong>${sim.summary.forms}</strong><span>Formen für ${sim.summary.formClips} Clips ohne Ultimate</span></div>
</div>`;

const toc = `
<nav class="toc" aria-label="Inhalt">
  <a href="#methode">Methode</a>
  <a href="#befund">Befund</a>
  <a href="#ultimaten">Ultimaten</a>
  <a href="#vergleich">Vergleich</a>
  <a href="#inventar">Alle Clips</a>
  <a href="#vorschlag">Vorschlag</a>
  <a href="#bausteine">Bausteine</a>
  <a href="#klassen">Klassen</a>
  <a href="#ultimaten-neu">Neue Ultimaten</a>
  <a href="#kriterien">Abnahme</a>
</nav>`;

const formBars = sim.formStats
  .slice(0, 12)
  .map((f) => {
    const lower = f.clips.filter((c) => c.tier <= 2).length;
    const upper = f.count - lower;
    return `<div class="bar-row">
      <span class="bar-label"><code>${f.form}</code></span>
      <span class="bar-track" title="${f.count} Clips">
        <i class="bar-lower" style="width:${(lower / formMax) * 100}%"></i>
        <i class="bar-upper" style="width:${(upper / formMax) * 100}%"></i>
      </span>
      <span class="bar-value">${f.count}<small>${lower} / ${upper}</small></span>
    </div>`;
  })
  .join('');

const compareCards = cards
  .map(({ clip, ref, res }) => `
  <article class="compare" data-cls="${clip.classId}">
    <header class="compare-head">
      <div>
        <span class="eyebrow">${CLASS_LABEL[clip.classId]} · T${clip.tier} · ${KIND_LABEL[clip.kind]}</span>
        <h3>${esc(clip.name)}</h3>
      </div>
      ${badge(res.verdict)}
    </header>
    <div class="duo">
      <figure class="clip current">
        <img src="${gifFor(clip)}" alt="${esc(clip.name)} (T${clip.tier})" loading="lazy" width="460" height="330" />
        <figcaption><span class="tag">T${clip.tier}</span><strong>${esc(clip.name)}</strong><em>Form <code>${formOf(clip)}</code></em></figcaption>
      </figure>
      <figure class="clip ref">
        <img src="${gifFor(ref)}" alt="${esc(ref.name)} (T${ref.tier})" loading="lazy" width="460" height="330" />
        <figcaption><span class="tag ref-tag">T${ref.tier}</span><strong>${esc(ref.name)}</strong><em>Form <code>${formOf(ref)}</code></em></figcaption>
      </figure>
    </div>
    <p class="evidence">${evidence(res, clip)}</p>
    <dl class="facts">
      <div><dt>Wirkung heute</dt><dd>${esc(clip.summary)}</dd></div>
      <div><dt>Rolle</dt><dd>${esc(res.role)}</dd></div>
      <div><dt>Bildscore</dt><dd>${res.evidenceRef?.visual.score ?? '–'} <small>von 100</small></dd></div>
      <div><dt>Rezept</dt><dd>${res.evidenceRef?.recipe.formSame ? 'gleiche Form' : 'andere Form'}${res.evidenceRef?.recipe.deltaE != null && res.cause !== 'peer' ? `, ΔE ${res.evidenceRef.recipe.deltaE}` : ''}</dd></div>
    </dl>
    ${peerNote(clip)}
  </article>`)
  .join('');

const inventoryRows = CLASS_ORDER.flatMap((classId) =>
  high
    .filter((c) => c.classId === classId)
    .sort((a, b) => a.tier - b.tier || ['basic', 'ability', 'ultimate'].indexOf(a.kind) - ['basic', 'ability', 'ultimate'].indexOf(b.kind) || a.id.localeCompare(b.id))
    .map((clip) => {
      const r = sim.results[clip.id];
      const ref = r.evidenceRef;
      const prop = PROPOSALS[clip.id];
      return `<tr data-cls="${classId}" data-verdict="${r.verdict}">
        <td><span class="class-dot" style="--c:${purple(clip)}"></span>${CLASS_LABEL[classId]}</td>
        <td class="num">T${clip.tier}</td>
        <td>${KIND_LABEL[clip.kind]}</td>
        <td><strong>${esc(clip.name)}</strong><small>${esc(clip.summary)}</small></td>
        <td><code>${formOf(clip)}</code><small>${esc(r.role)}</small></td>
        <td>${ref ? `${esc(ref.refName)} <small>T${ref.refTier}</small>` : '–'}</td>
        <td class="score-cell"><strong>${ref?.visual.score ?? '–'}</strong> ${badge(r.verdict, true)}</td>
        <td class="new-title">${esc(prop.title)}</td>
      </tr>`;
    }),
).join('');

const ultStrip = (classId: string): string =>
  clipsData
    .filter((c) => c.classId === classId && c.kind === 'ultimate')
    .sort((a, b) => a.tier - b.tier)
    .map(
      (clip) => `<figure class="strip-clip">
        <img src="${gifFor(clip)}" alt="${esc(clip.name)} T${clip.tier}" loading="lazy" width="460" height="330" />
        <figcaption><span class="tag">T${clip.tier}</span><strong>${esc(clip.name)}</strong></figcaption>
      </figure>`,
    )
    .join('');

const ultTable = CLASS_ORDER.map((classId) => {
  const m = sim.ultMatrix[classId];
  const p3 = PROPOSALS[`ult_${classId}_3`];
  const p4 = PROPOSALS[`ult_${classId}_4`];
  return `<tr>
    <td><span class="class-dot" style="--c:${purple(clipsData.find((c) => c.classId === classId)!)}"></span>${CLASS_LABEL[classId]}</td>
    <td><small>${esc(m.names['1'])} · ${esc(m.names['2'])}</small></td>
    <td>${esc(m.names['3'])}</td>
    <td>${esc(m.names['4'])}</td>
    <td class="num">${m.mean}</td>
    <td><strong>${esc(p3.title)}</strong><small>${esc(p4.title)}</small></td>
  </tr>`;
}).join('');

const primitiveRows = PRIMITIVES.map((p) => {
  const classes = usedPrimitives.get(p.id);
  const labels = classes ? [...classes].map((c) => CLASS_LABEL[c]).join(', ') : 'Reserve';
  return `<tr><td><code>${p.id}</code></td><td><strong>${esc(p.name)}</strong></td><td>${esc(p.look)}</td><td><small>${labels}</small></td></tr>`;
}).join('');

const classPlans = CLASS_ORDER.map((classId) => {
  // Vergleichs-GIFs werden nur für die aufgeklappten Details geladen.
  const arc = CLASS_ARCS[classId];
  const list = high
    .filter((c) => c.classId === classId)
    .sort((a, b) => a.tier - b.tier || ['basic', 'ability', 'ultimate'].indexOf(a.kind) - ['basic', 'ability', 'ultimate'].indexOf(b.kind) || a.id.localeCompare(b.id));
  const rows = list
    .filter((c) => c.kind !== 'ultimate')
    .map((clip) => {
      const p = PROPOSALS[clip.id];
      const r = sim.results[clip.id];
      const ref = r.evidenceRef;
      const refClip = ref ? byId.get(ref.refId) : undefined;
      const compare = refClip
        ? `<details class="row-compare">
            <summary>Vergleich ansehen <span>${esc(clip.name)} ↔ ${esc(refClip.name)} (T${refClip.tier})</span></summary>
            <div class="duo">
              <figure class="clip current"><img src="${gifFor(clip)}" alt="${esc(clip.name)}" loading="lazy" width="460" height="330" /><figcaption><span class="tag">T${clip.tier}</span><strong>${esc(clip.name)}</strong><em>Form <code>${formOf(clip)}</code></em></figcaption></figure>
              <figure class="clip ref"><img src="${gifFor(refClip)}" alt="${esc(refClip.name)}" loading="lazy" width="460" height="330" /><figcaption><span class="tag ref-tag">T${refClip.tier}</span><strong>${esc(refClip.name)}</strong><em>Form <code>${formOf(refClip)}</code></em></figcaption></figure>
            </div>
            <p class="evidence">${evidence(r, clip)}</p>
          </details>`
        : '';
      return `<li class="plan-row">
        <div class="plan-head">
          <span class="tier">T${clip.tier}</span>
          <span class="kind">${KIND_LABEL[clip.kind]}</span>
          ${titleChange(clip.name, p.title)}
          ${badge(r.verdict, true)}
        </div>
        <div class="plan-body">
          <div><span>Bild</span><p>${md(p.visual)}</p></div>
          <div><span>Mechanik</span><p>${md(p.mechanic)}</p></div>
          <div><span>Warum neu</span><p>${md(p.why)}</p></div>
        </div>
        ${compare}
      </li>`;
    })
    .join('');
  return `<article class="classplan" id="plan-${classId}">
    <header class="classplan-head">
      <div class="classplan-title">
        <span class="class-dot big" style="--c:${purple(list[0])}"></span>
        <div><h3>${CLASS_LABEL[classId]}</h3><p>Zwei Kapitel, zwei Bildsprachen: was unten steht, gilt für T3 und T4 getrennt.</p></div>
      </div>
      <div class="arcs">
        <div><span>T3 · ${esc(arc.t3.title)}</span><p>${esc(arc.t3.claim)}</p></div>
        <div><span>T4 · ${esc(arc.t4.title)}</span><p>${esc(arc.t4.claim)}</p></div>
        <div><span>Palette</span><p>${esc(arc.palette.t3)}<br />${esc(arc.palette.t4)}<br /><em>${esc(arc.palette.note)}</em></p></div>
      </div>
    </header>
    <ul class="plan-list">${rows}</ul>
  </article>`;
}).join('');

const ultPlans = CLASS_ORDER.map((classId) => `
  <div class="ult-plan">
    <h4>${CLASS_LABEL[classId]}</h4>
    ${[3, 4]
      .map((tier) => {
        const clip = byId.get(`ult_${classId}_${tier}`)!;
        const p = PROPOSALS[clip.id];
        return `<article class="ult-card">
          <span class="tier">T${tier}</span>
          ${titleChange(clip.name, p.title)}
          <p>${md(p.visual)}</p>
          <p class="mech">${md(p.mechanic)}</p>
          <p class="why"><strong>Warum neu:</strong> ${md(p.why)}</p>
        </article>`;
      })
      .join('')}
  </div>`).join('');

const criteriaCards = CRITERIA.map(
  (c, i) => `<article class="crit"><span>${String(i + 1).padStart(2, '0')}</span><h4>${esc(c.title)}</h4><p>${esc(c.text)}</p></article>`,
).join('');

const phaseCards = PHASES.map(
  (p) => `<article class="phase"><span class="step">${p.step}</span><h4>${esc(p.title)}</h4><p>${esc(p.text)}</p><p class="risk"><strong>Risiko:</strong> ${esc(p.risk)}</p></article>`,
).join('');

const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#08060d" />
<title>Runenlegion — Fähigkeits-Review T3/T4</title>
<meta name="description" content="Befund und Vorschlag: Warum sich die Fähigkeiten der Stufen 3 und 4 wie die niedrigen Stufen anfühlen — und wie sie neu aufgebaut werden." />
<link rel="icon" href="data:," />
<link rel="stylesheet" href="./review.css" />
</head>
<body>
<div class="glow" aria-hidden="true"></div>
<div class="grid-bg" aria-hidden="true"></div>

<div class="probe-banner">
  <strong>Phase 1 ist umgesetzt.</strong> Die elf Krieger-Clips und ihre zwei Bühnen sind im
  <a href="./probe/index.html">Probe-Sheet</a> gebaut und gemessen. Dieses Review zeigt den Befund davor;
  die übrigen sieben Klassen sind weiterhin Vorschlag.
</div>

<header class="hero">
  <div class="kicker">RUNENLEGION · FÄHIGKEITS-REVIEW</div>
  <h1>T3 und T4 sahen aus,<br /><em>als wären sie T1 und T2.</em></h1>
  <p class="lede">
        Ich habe alle ${sim.summary.highClips} Clips der hohen Stufen gegen die passenden Clips der Stufen 1 und 2 gestellt —
    Fähigkeiten und Grundangriffe gegen alle niedrigen Clips, Ultimaten gegen Ultimaten —
    als Rezept, als gerenderte Frames und als Mechanik. Das Ergebnis ist eindeutig:
    ${repeats + counts.bauartgleich} von ${sim.summary.highClips} hohen Clips wiederholen eine Bildform, die es in derselben Klasse bereits gibt —
    vor der Probe ${ultCount} Ultimaten auf acht Bühnen, ${onlyPeerRepeat} Fähigkeiten, die eine Form erneut benutzen, die ihre Klasse in T1/T2 nicht hat,
    und ${lowerRepeat} Wiederholungen einer echten T1/T2-Form.
  </p>
  <p class="lede small">
    Diese Seite zeigt den <strong>Befund vor der Probe</strong>. Die elf Krieger-Clips und zwei Bühnen sind inzwischen im
    <a href="./probe/index.html">Probe-Sheet</a> umgesetzt; für die übrigen sieben Klassen ist noch nichts geändert.
  </p>
  <div class="hero-actions">
    <a class="btn" href="#befund">Befund mit GIFs ansehen</a>
    <a class="btn ghost" href="#vorschlag">Direkt zum Vorschlag</a>
  </div>
  ${statCards}
</header>

${toc}

<main>
<section id="methode" class="section">
  <div class="section-head">
    <span class="index">01</span>
    <div><h2>So habe ich geprüft</h2><p>Drei Sichten, drei Ergebnisse — und eine Gegenprobe, die die Grenzen der Messung zeigt.</p></div>
  </div>

  <div class="methods">
    <article class="method">
      <span class="method-no">A</span>
      <h3>Rezept</h3>
      <p>Für jeden Clip aus den Spieldaten: Hauptform, Folgeform, Projektil, Himmelseffekt, Anzahl, Radius und Farbpaar.
      Zwei Fähigkeiten mit derselben Hauptform erzählen dieselbe Choreografie, egal wie sie eingefärbt ist.</p>
      <p class="method-result"><strong>${counts.klon + counts.recycle}</strong> von ${abilityCount + basicCount} Nicht-Ultimaten teilen ihre Hauptform mit einem anderen Clip.</p>
    </article>
    <article class="method">
      <span class="method-no">B</span>
      <h3>Gerenderte Frames</h3>
      <p>Aus jedem GIF: Effektmaske gegen das Ruhebild, Farbhistogramm der Effektpixel, Schwerpunkt, Fläche und
      zeitlicher Verlauf. Verglichen als IoU, Kosinus und Pearson-Korrelation — gegen die T1/T2-Baseline derselben Klasse.</p>
      <p class="method-result">Gleiche Form → <strong>${sim.summary.validation.sameFormMean}</strong>, andere Form → <strong>${sim.summary.validation.diffFormMean}</strong> im Mittel. Die Tendenz stimmt, der Abstand ist klein: das Bild allein reicht nicht als Beweis.</p>
    </article>
    <article class="method">
      <span class="method-no">C</span>
      <h3>Mechanik</h3>
      <p>Ziele, Effektarten, Statuseffekte, Trefferzahl, Hinrichtung — und daraus die Spielrolle (Reichweite + Zweck).
      Zusätzlich der Blick in die Tests: Sie erzwingen unterschiedliche Effektstrukturen, aber keine unterschiedlichen Bilder.</p>
      <p class="method-result"><strong>${counts.rolle}</strong> Fähigkeiten haben eine neue Form, aber exakt dieselbe Rolle wie eine aus T1/T2.</p>
    </article>
  </div>

  <div class="honesty">
    <h3>Was die Messung nicht kann</h3>
    <p>
      Die Bildmetrik vergleicht Ausschnitte derselben Bühne mit derselben Figur. Dadurch liegen alle Clips nah beieinander:
      Der Median der T1/T2-Paare liegt bei ${sim.summary.baseline.median}, das 95. Perzentil bei ${sim.summary.baseline.p95}.
      Ein hoher Bildwert allein ist also kein Beweis für eine Kopie. Deshalb ist das <strong>Rezept</strong> die Hauptsicht,
      das Bild die Gegenprobe und die Mechanik die dritte Sicht. Wo alle drei zusammenfallen, steht ein Klon.
    </p>
    <p>
      Die Ultimaten brauchen keine Bildmetrik, um sie zu erklären: Im Renderer zeichnet <code>drawUltimateFx</code> je Klasse
      genau eine Bühne. Die Stufe fügt Ringe, Partikel, Flügel und ein Klassenmotiv hinzu — mehr nicht.
      Gemessene Ähnlichkeit über alle vier Stufen: im Mittel <strong>${Math.round(ultMean)}</strong> von 100.
    </p>
  </div>
</section>

<section id="befund" class="section">
  <div class="section-head">
    <span class="index">02</span>
    <div><h2>Der Befund</h2><p>Was die Zahlen sagen — und wo es weh tut.</p></div>
  </div>

  <div class="findings">
    <article class="finding major">
      <span class="badge v-bauartgleich">Der größte Fund</span>
      <h3>Beim Magier: vier Ultimaten, eine Bühne</h3>
      <p>Beim Magier — und in allen Klassen außer dem Krieger — gibt es vier Ultimaten, aber nur eine Inszenierung.
      T3 und T4 fügen Ringe und ein Motiv hinzu. Deshalb sieht die Magier-Ultimate auf T1, T2, T3 und T4 gleich aus.
      Genau der Fall, den du beschrieben hast.</p>
      <a class="text-link" href="#ultimaten">Die acht alten Bühnen ansehen →</a>
    </article>
    <article class="finding">
      <span class="badge v-recycle">Formen</span>
      <h3>${sim.summary.forms} Formen für ${sim.summary.formClips} Clips</h3>
      <p>Die meistgenutzte Form ist <code>${sim.formStats[0].form}</code> mit ${sim.formStats[0].count} Clips,
      danach <code>${sim.formStats[1].form}</code> (${sim.formStats[1].count}) und <code>${sim.formStats[2].form}</code> (${sim.formStats[2].count}).
      Neue Formen wie <code>runes</code>, <code>void</code> oder <code>sun</code> wurden nicht exklusiv vergeben, sondern als neuer Satz wieder und wieder benutzt.</p>
    </article>
    <article class="finding">
      <span class="badge v-klon">Klone</span>
      <h3>${counts.klon} direkte Kopien</h3>
      <p>Gleiche Form, fast gleiche Farbe, gleicher Ablauf: ${klonExamples}. Das sind keine Varianten, das sind Umfärbungen.</p>
    </article>
    <article class="finding wide">
      <span class="badge v-recycle">Muster</span>
      <h3>Das Kapitel kopiert sich selbst</h3>
      <p>${onlyPeerRepeat} der ${nonUltimates.length} Nicht-Ultimaten benutzen eine Form erneut, die ihre Klasse erst mit T3 eingeführt hat — vor allem
      <code>runes</code>, <code>void</code>, <code>sun</code>, <code>constellation</code> und <code>clones</code>. Nur ${lowerRepeat} wiederholen direkt eine T1/T2-Form.
      Die hohen Stufen haben also eine eigene Sprache, aber zu wenige Wörter.</p>
    </article>
  </div>

  <div class="panel">
    <div class="panel-head"><h3>Formnutzung</h3><span class="legend"><i class="dot lower"></i>T1/T2 <i class="dot upper"></i>T3/T4</span></div>
    <div class="bars">${formBars}</div>
  </div>

  <div class="panel">
    <div class="panel-head"><h3>Urteile über alle ${sim.summary.highClips} hohen Clips</h3></div>
    <div class="verdict-bars">
      ${(['klon', 'recycle', 'rolle', 'eigen', 'bauartgleich'] as const)
        .map((v) => `<div class="verdict-row"><span>${badge(v, true)}</span><i style="width:${(counts[v] / sim.summary.highClips) * 100}%"></i><strong>${counts[v]}</strong></div>`)
        .join('')}
    </div>
    <p class="panel-note">${VERDICT_HINT.klon} ${VERDICT_HINT.recycle} ${VERDICT_HINT.bauartgleich}</p>
  </div>
</section>

<section id="ultimaten" class="section">
  <div class="section-head">
    <span class="index">03</span>
    <div><h2>Die Ultimaten</h2><p>Vier Stufen, ein Bild. Hier ist der Beweis — Magier und Krieger, dieselben vier Clips wie im Spiel.</p></div>
  </div>

  <div class="strip">
    <div class="strip-head"><h3>Magier</h3><p>Die vier Ultimaten unterscheiden sich nur in Ringen, Partikeln und einem kleinen Klassenmotiv.</p></div>
    <div class="strip-row">${ultStrip('mage')}</div>
  </div>
  <div class="strip">
    <div class="strip-head"><h3>Krieger (vor der Probe)</h3><p>Die alte gemeinsame Bühne: gleicher Ablauf, gleiche Silhouette — nur die Stufe entschied über die Zahl der Ringe.</p></div>
    <div class="strip-row">${ultStrip('warrior')}</div>
  </div>

  <div class="panel">
    <div class="panel-head"><h3>Die acht alten Bühnen</h3><span class="panel-note">Stand vor der Probe · Bildähnlichkeit über alle vier Stufen (0–100)</span></div>
    <div class="table-wrap">
      <table class="table ult-table">
        <thead><tr><th>Klasse</th><th>T1 / T2</th><th>T3 heute</th><th>T4 heute</th><th class="num">Ähnlichkeit</th><th>Neu (Arbeitstitel)</th></tr></thead>
        <tbody>${ultTable}</tbody>
      </table>
    </div>
  </div>
</section>

<section id="vergleich" class="section">
  <div class="section-head">
    <span class="index">04</span>
    <div><h2>Die stärksten Übereinstimmungen</h2><p>Zwei Karten je Klasse: der heutige T3/T4-Clip links, die Referenz rechts, die das Urteil trägt — aus T1/T2 oder aus dem hohen Kit. Beide laufen als GIF.</p></div>
  </div>
  <div class="compare-grid">${compareCards}</div>
</section>

<section id="inventar" class="section">
  <div class="section-head">
    <span class="index">05</span>
    <div><h2>Alle ${sim.summary.highClips} hohen Clips</h2><p>Die vollständige Liste: Form, Rolle, Beleg-Referenz, Bildscore, Urteil — und der Arbeitstitel des Neuaufbaus.</p></div>
  </div>
  <div class="filters">
    <div class="filter-chips" id="verdictFilter">
      <button class="chip active" data-verdict="all">Alle</button>
      <button class="chip" data-verdict="klon">Klon</button>
      <button class="chip" data-verdict="recycle">Recycling</button>
      <button class="chip" data-verdict="rolle">Rollenkopie</button>
      <button class="chip" data-verdict="eigen">Eigenständig</button>
      <button class="chip" data-verdict="bauartgleich">Ultimaten</button>
    </div>
    <div class="filter-chips" id="classFilter">
      <button class="chip active" data-cls="all">Alle Klassen</button>
      ${CLASS_ORDER.map((c) => `<button class="chip" data-cls="${c}">${CLASS_LABEL[c]}</button>`).join('')}
    </div>
  </div>
  <div class="table-wrap">
    <table class="table inventory" id="inventory">
      <thead><tr><th>Klasse</th><th class="num">Stufe</th><th>Typ</th><th>Clip / Wirkung</th><th>Form · Rolle</th><th>Beleg-Referenz</th><th>Bild · Urteil</th><th>Neu</th></tr></thead>
      <tbody>${inventoryRows}</tbody>
    </table>
  </div>
  <p class="table-note">Bildscore = Ähnlichkeit der gerenderten Frames zur Beleg-Referenz (0–100). Bei einer T1/T2-Wiederholung ist das die gleiche Form aus den niedrigen Stufen, bei einer Doppelung im hohen Kit der Peer, bei einer Rollenkopie die ähnlichste Fähigkeit derselben Rolle.</p>
</section>

<section id="vorschlag" class="section">
  <div class="section-head">
    <span class="index">06</span>
    <div><h2>Der Vorschlag</h2><p>Nicht „mehr Schaden, mehr Partikel“, sondern eine eigene Sprache für die hohen Stufen.</p></div>
  </div>

  <p class="lede">
    Ich will <strong>alle ${sim.summary.highClips} Clips</strong> der Stufen 3 und 4 neu aufbauen — ${abilityCount} Fähigkeiten, ${basicCount} Grundangriffe und ${ultCount} Ultimaten.
    Nicht, weil jeder einzelne Clip ein Klon ist (${counts.eigen} sind in Form und Rolle eigenständig, ${counts.rolle} weitere nur in der Form),
    sondern weil ${onlyPeerRepeat} Fähigkeiten mit einer Handvoll T3-Formen bestritten werden und die Ultimaten der übrigen sieben Klassen gar keine eigene Bühne haben.
    T3 und T4 sollen sich anfühlen wie ein Aufstieg: neue Silhouetten, neue Mechaniken, eigene Ultimaten-Bühnen.
  </p>

  <div class="principles">
    <article><span>1</span><h3>Eine Signatur, eine Fähigkeit</h3><p>Keine zwei Fähigkeiten einer Klasse teilen Hauptform und zweite Lage — die Kombination ist die Signatur. T3/T4 erben keine Form aus T1/T2 als Hauptform: jede hohe Fähigkeit beginnt mit einem neuen Baustein.</p></article>
    <article><span>2</span><h3>Bild vor Zahlen</h3><p>Jede Fähigkeit bekommt eine Silhouette, die man auf einen Blick erkennt: Riss, Kuppel, Krone, Kette, Fächer. Schaden ist die Folge, nicht die Idee.</p></article>
    <article><span>3</span><h3>Aufbau und Auslöser</h3><p>T3 legt Marken, Bedingungen und Flächen. T4 verbraucht sie. Zwei neue Regeln — <code>detonate</code> und <code>bonusVs</code> — machen daraus echte Kombos statt größerer Zahlen.</p></article>
    <article><span>4</span><h3>Ultimaten sind Bühnen</h3><p>16 eigene Inszenierungen mit drei bis vier Phasen, 1,8–2,0 Sekunden. Der Renderer schaltet über die Fähigkeits-ID, nicht über die Klasse.</p></article>
    <article><span>5</span><h3>Prüfbar statt Geschmack</h3><p>Eindeutige Signaturen, ein Test gegen Formwiederholung und ein Ähnlichkeitsbudget im Sheet-Build. Was zu ähnlich ist, fällt durch.</p></article>
  </div>
</section>

<section id="bausteine" class="section">
  <div class="section-head">
    <span class="index">07</span>
    <div><h2>Neue Bildbausteine</h2><p>${PRIMITIVES.length} Bausteine statt 88 Einzelfunktionen. Jede Fähigkeit trägt eine eigene Hauptform; viele kombinieren zwei bis drei Lagen — die Kombination ist die Signatur.</p></div>
  </div>
  <p class="lede small">
    <code>VfxSpec</code> bekommt optionale <code>layers</code> (Form, Farbe, Verzögerung, Ankerpunkt Wirker/Ziel/Himmel/Boden).
    Bestehende Fähigkeiten bleiben unverändert; nur die hohen Stufen nutzen die neuen Lagen. So wächst der Renderer um eine
    Bibliothek, nicht um 88 Sonderfälle.
  </p>
  <div class="table-wrap">
    <table class="table">
      <thead><tr><th>ID</th><th>Name</th><th>Bild</th><th>Klassen</th></tr></thead>
      <tbody>${primitiveRows}</tbody>
    </table>
  </div>
</section>

<section id="klassen" class="section">
  <div class="section-head">
    <span class="index">08</span>
    <div><h2>Je Klasse: was ersetzt wird</h2><p>Alle ${repeats + counts.rolle + counts.eigen} Fähigkeiten und Grundangriffe der hohen Stufen, mit Bild, Mechanik und Begründung.</p></div>
  </div>
  ${classPlans}
</section>

<section id="ultimaten-neu" class="section">
  <div class="section-head">
    <span class="index">09</span>
    <div><h2>Die 16 geplanten Ultimaten</h2><p>Zwei eigene Bühnen je Klasse. Zwei davon (Krieger T3/T4) sind im <a href="./probe/index.html">Probe-Sheet</a> umgesetzt; die übrigen 14 folgen nach der Freigabe.</p></div>
  </div>
  <div class="ult-plans">${ultPlans}</div>
</section>

<section id="kriterien" class="section">
  <div class="section-head">
    <span class="index">10</span>
    <div><h2>Abnahmekriterien</h2><p>Woran ich messe, dass es diesmal wirklich anders ist — nicht nur hübscher.</p></div>
  </div>
  <div class="criteria">${criteriaCards}</div>

  <div class="section-head sub">
    <span class="index">11</span>
    <div><h2>Ablauf</h2><p>Vier Etappen, jede mit einem sichtbaren Ergebnis.</p></div>
  </div>
  <div class="phases">${phaseCards}</div>
</section>

<section id="entscheidung" class="section decision">
  <div class="section-head">
    <span class="index">12</span>
    <div><h2>Was ich von dir brauche</h2><p>Ein Ja zum Weiterbau — der Krieger ist die Probe, die restlichen sieben Klassen folgen.</p></div>
  </div>
  <div class="decision-box">
    <p><strong>Der Stand:</strong> Die Bildsprache steht (${PRIMITIVES.length} Bausteine, Lagen, zwei Mechanikregeln), der Krieger ist
    komplett neu — T3/T4, Grundangriffe und beide Ultimaten — und im <a href="./probe/index.html">Probe-Sheet</a> sichtbar.
    Wenn die Richtung sitzt, ziehe ich die übrigen sieben Klassen nach.</p>
    <p>So siehst du nach einem Bruchteil des Aufwands, ob die Sprache trägt, statt am Ende 88 Clips zu beurteilen.</p>
    <ul class="questions">
      ${OPEN_QUESTIONS.map((q) => `<li>${esc(q)}</li>`).join('')}
    </ul>
    <p class="fine">Der Krieger ist als Probe umgesetzt; die übrigen Klassen, das Animationssheet und alle Tests bleiben unverändert, bis du zustimmst.</p>
  </div>
</section>
</main>

<footer class="footer">
  <p>Runenlegion · Fähigkeits-Review T3/T4 · ${new Date().toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
  <p>Daten: ${sim.summary.clips} Clips, ${sim.summary.validation.pairs.toLocaleString('de-DE')} Bildpaare, ${PRIMITIVES.length} geplante Bausteine.</p>
  <p><a href="./probe/index.html">Probe-Sheet: Krieger T3/T4</a> · Reproduzierbar: <code>npm run review:data</code> · <code>npm run review:analyze</code> · <code>npm run review:sheet</code> — Quellen in <code>tools/ability-review/</code>, Messwerte in <code>analysis/</code>.</p>
</footer>

<script src="./review.js"></script>
</body>
</html>`;

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.html'), html);
for (const file of ['review.css', 'review.js']) {
  const src = join(ROOT, 'tools', 'ability-review', file);
  if (!existsSync(src)) throw new Error(`Fehlt: ${src}`);
  copyFileSync(src, join(OUT, file));
}

console.log(`[review:sheet] ${high.length} hohe Clips, ${cards.length} Vergleichskarten, ${copied.size} Mediendateien`);
console.log(`[review:sheet] Urteile: ${JSON.stringify(counts)}`);
console.log(`[review:sheet] Ausgabe: ${OUT}/index.html`);
