/**
 * Exportiert alle Spielerfähigkeiten, Grundangriffe und Ultimaten als JSON,
 * damit die Review-Analyse Rezept, Mechanik und Rendering vergleichen kann.
 *
 * Aufruf über `npm run review:data` (esbuild-Bundle + Node).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { CLASSES } from '../../src/game/data/classes';
import { PLAYER_ABILITIES } from '../../src/game/data/kits';
import { ultimateFor, allUltimates } from '../../src/game/data/ultimates';
import type { AbilityDef, ClassId, VfxSpec } from '../../src/game/types';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT = resolve(ROOT, 'artifacts/ability-review/analysis');

interface ClipData {
  id: string;
  kind: 'basic' | 'ability' | 'ultimate';
  classId: ClassId;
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
  /** Einzelne Effekte, damit die Rollenlogik Ziele und Arten sauber trennt. */
  effectList: {
    kind: string;
    target: string;
    status?: string;
    power?: number;
    duration?: number;
    stacks?: number;
    hits?: number;
    buff?: string;
    bonusVs?: { status: string; bonus: number };
  }[];
  /** Lesbare Wirkungszeile für das Review. */
  summary: string;
  vfx: VfxSpec | null;
  summonCount: number;
}

const TARGET_DE: Record<string, string> = {
  enemyMelee: 'Front',
  enemyLowest: 'schwächstes Ziel',
  enemyHighestAtk: 'stärkstes Ziel',
  enemyBackline: 'Hinterlinie',
  allEnemies: 'alle Gegner',
  randomEnemies2: '2 zufällige',
  randomEnemies3: '3 zufällige',
  self: 'selbst',
  allyLowest: 'schwächster Verbündeter',
  allAllies: 'Gruppe',
};

const STATUS_DE: Record<string, string> = {
  burn: 'Brand', poison: 'Gift', bleed: 'Blutung', stun: 'Betäubung', slow: 'Verlangsamung',
  weaken: 'Schwächung', vulnerable: 'Verwundbarkeit', regen: 'Regeneration', frost: 'Frost',
  shock: 'Elektrisierung', fortify: 'Haltung', sunder: 'Rüstungsbruch', mark: 'Marke',
  haste: 'Eile', empower: 'Stärkung', hex: 'Verhexung',
};

function effectListFor(ability: Pick<AbilityDef, 'effects'>) {
  return ability.effects.map((e) => ({
    kind: e.kind,
    target: e.target,
    ...(e.status ? { status: e.status } : {}),
    ...(e.power != null ? { power: e.power } : {}),
    ...(e.duration != null ? { duration: e.duration } : {}),
    ...(e.stacks != null ? { stacks: e.stacks } : {}),
    ...(e.hits != null ? { hits: e.hits } : {}),
    ...(e.buff ? { buff: e.buff } : {}),
    ...(e.bonusVs ? { bonusVs: e.bonusVs } : {}),
  }));
}

function summaryFor(ability: Pick<AbilityDef, 'effects'>): string {
  if (!ability.effects.length) return 'Keine direkte Wirkung';
  return ability.effects
    .map((e) => {
      const target = TARGET_DE[e.target] ?? e.target;
      if (e.kind === 'damage') {
        const hits = (e.hits ?? 1) > 1 ? ` ×${e.hits}` : '';
        const exec = e.execute ? `, Hinrichtung <${Math.round(e.execute.threshold * 100)} %` : '';
        const bonus = e.bonusVs ? `, +${Math.round(e.bonusVs.bonus * 100)} % gegen ${STATUS_DE[e.bonusVs.status] ?? e.bonusVs.status}` : '';
        return `${target}: ${e.power ?? 1}${hits} Schaden${exec}${bonus}`;
      }
      if (e.kind === 'status') {
        return `${target}: ${STATUS_DE[e.status ?? ''] ?? e.status} ${e.duration ?? 4}s${(e.stacks ?? 1) > 1 ? ` ×${e.stacks}` : ''}`;
      }
      if (e.kind === 'heal') return `${target}: Heilung ${e.power ?? 1}`;
      if (e.kind === 'shield') return `${target}: Schild ${e.power ?? 1}`;
      if (e.kind === 'buff') {
        const stat = e.buff === 'atk' ? 'Angriff' : e.buff === 'def' ? 'Verteidigung' : 'Tempo';
        return `${target}: ${stat} +${Math.round((e.power ?? 0.2) * 100)} % ${e.duration ?? 5}s`;
      }
      if (e.kind === 'cleanse') return `${target}: Reinigung ${e.stacks ?? 1}`;
      return `${target}: ${e.kind}`;
    })
    .join(' · ');
}

const abilityById = new Map(PLAYER_ABILITIES.map((a) => [a.id, a]));

function effectSummary(ability: Pick<AbilityDef, 'effects'>) {
  const targets = [...new Set(ability.effects.map((e) => e.target))];
  const effects = [...new Set(ability.effects.map((e) => e.kind))];
  const statuses = [...new Set(ability.effects.filter((e) => e.status).map((e) => e.status as string))];
  const hits = Math.max(0, ...ability.effects.map((e) => e.hits ?? 1));
  const ex = ability.effects.find((e) => e.execute)?.execute ?? null;
  return { targets, effects, statuses, hits, execute: ex };
}

const clips: ClipData[] = [];

for (const classId of Object.keys(CLASSES) as ClassId[]) {
  const cls = CLASSES[classId];
  for (const evo of cls.evolutions) {
    clips.push({
      id: `basic_${classId}_${evo.tier}`,
      kind: 'basic',
      classId,
      className: cls.name,
      tier: evo.tier,
      tierName: evo.name,
      tierTitle: evo.title,
      name: evo.basic.name,
      desc: evo.basic.desc,
      element: evo.basic.element,
      cooldown: 0,
      targets: ['Automatischer Angriff'],
      effects: ['damage'],
      statuses: evo.basic.onHit ? [evo.basic.onHit.status] : [],
      hits: evo.basic.hits ?? 1,
      execute: null,
      effectList: [{ kind: 'damage', target: 'enemyMelee', power: evo.basic.power, hits: evo.basic.hits ?? 1 }],
      summary: `Automatischer Angriff: ${evo.basic.power}${(evo.basic.hits ?? 1) > 1 ? ` ×${evo.basic.hits}` : ''} Schaden${evo.basic.onHit ? `, ${evo.basic.onHit.chance * 100} % ${STATUS_DE[evo.basic.onHit.status]}` : ''}`,
      vfx: evo.basic.vfx,
      summonCount: 0,
    });

    for (const abilityId of evo.abilityIds) {
      const ability = abilityById.get(abilityId);
      if (!ability) throw new Error(`Unbekannte Fähigkeit ${abilityId}`);
      const sum = effectSummary(ability);
      clips.push({
        id: ability.id,
        kind: 'ability',
        classId,
        className: cls.name,
        tier: evo.tier,
        tierName: evo.name,
        tierTitle: evo.title,
        name: ability.name,
        desc: ability.desc,
        element: ability.element,
        cooldown: ability.cooldown,
        targets: sum.targets,
        effects: sum.effects,
        statuses: sum.statuses,
        hits: sum.hits,
        execute: sum.execute,
        effectList: effectListFor(ability),
        summary: summaryFor(ability),
        vfx: ability.vfx ?? null,
        summonCount: (ability.summon?.count ?? 0) + (ability.summons ?? []).reduce((n, s) => n + s.count, 0),
      });
    }

    const ult = ultimateFor(classId, evo.tier);
    const sum = effectSummary(ult);
    clips.push({
      id: ult.id,
      kind: 'ultimate',
      classId,
      className: cls.name,
      tier: evo.tier,
      tierName: evo.name,
      tierTitle: evo.title,
      name: ult.name,
      desc: ult.desc,
      element: ult.element,
      cooldown: ult.cooldown,
      targets: sum.targets,
      effects: sum.effects,
      statuses: sum.statuses,
      hits: sum.hits,
      execute: sum.execute,
      effectList: effectListFor(ult),
      summary: summaryFor(ult),
      vfx: null,
      summonCount: (ult.summon?.count ?? 0) + (ult.summons ?? []).reduce((n, s) => n + s.count, 0),
    });
  }
}

mkdirSync(OUT, { recursive: true });
writeFileSync(resolve(OUT, 'clips.json'), JSON.stringify({ clips }, null, 1));

// Kurzer Sanity-Check: 4 Stufen × (1 Grundangriff + Fähigkeiten + 1 Ultimate) je Klasse.
const perClass = Object.fromEntries(
  (Object.keys(CLASSES) as ClassId[]).map((c) => [c, clips.filter((x) => x.classId === c).length]),
);
console.log(`[review:data] ${clips.length} Clips exportiert`, perClass);
console.log(`[review:data] Ultimaten: ${allUltimates().length}`);
