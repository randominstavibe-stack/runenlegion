/**
 * Gemeinsame Clip-Definitionen für die Pixel-Frame-Effekte der T3- und
 * T4-Fähigkeiten (Vorschau, GIF-Erzeugung, Sheet-Einbau).
 *
 * Die Zeiten folgen dem echten Kampf: Der Vorlauf bis zum Treffer ist
 * min(Kappe, clamp(Distanz / 1.3, 140, 620)) mit Kappe 220 ms (Fähigkeiten)
 * bzw. 340 ms (Ultimaten). Segnungen laufen als `blessing` am Wirker.
 */
import { ABILITIES } from '../../src/game/data/abilities';
import { CLASSES } from '../../src/game/data/classes';
import { ultimateFor } from '../../src/game/data/ultimates';
import type { AbilityDef, ClassId } from '../../src/game/types';
import type { ArenaFx, ArenaUnitView } from '../../src/ui/arena/timeline';

export interface Point {
  x: number;
  y: number;
}

export const CASTER: Point = { x: 420, y: 470 };
export const ENEMIES = {
  front: { uid: 'e-front', x: 600, y: 470 },
  mid: { uid: 'e-mid', x: 652, y: 446 },
  back: { uid: 'e-back', x: 690, y: 418 },
} as const;
export type EnemyKey = keyof typeof ENEMIES;

export interface EnemySpec {
  uid: string;
  x: number;
  y: number;
  /** Trefferzeit in ms ab Clip-Start; Infinity = kein Treffer. */
  hitAt: number;
  hpBefore: number;
  hpAfter: number;
}

export interface ClipSpec {
  /** Sheet-ID: `ability:<abilityId>` oder `ultimate:<classId>:<tier>`. */
  id: string;
  classId: ClassId;
  tier: number;
  abilityId: string;
  abilityName: string;
  kind: 'ability' | 'ultimate';
  /** Wirker-Pose */
  action: 'cast' | 'ultimate';
  actionMs: number;
  durationMs: number;
  posterMs: number;
  hitMs: number;
  hitTargets: EnemyKey[];
  enemies: EnemySpec[];
  castKind: 'cast' | 'blessing';
  /** Zielpunkt des Wirkens (Strahlrichtung). */
  aim: Point;
  fileBase: string;
  fx: (elapsed: number) => ArenaFx[];
  preview: number[];
}

const ABILITY_CLASS: Record<string, ClassId> = {};
const ABILITY_TIER: Record<string, number> = {};
for (const classId of Object.keys(CLASSES) as ClassId[]) {
  for (const evo of CLASSES[classId].evolutions) {
    if (evo.tier !== 3 && evo.tier !== 4) continue;
    for (const id of evo.abilityIds) {
      ABILITY_CLASS[id] = classId;
      ABILITY_TIER[id] = evo.tier;
    }
  }
}

export function abilityOwner(abilityId: string): { classId: ClassId; tier: number } | null {
  if (!ABILITY_CLASS[abilityId]) return null;
  return { classId: ABILITY_CLASS[abilityId], tier: ABILITY_TIER[abilityId] };
}

/** Zielfelder einer Fähigkeit auf Gegner in die drei Übungsplätze übersetzen. */
export function targetsFor(target: string): EnemyKey[] {
  switch (target) {
    case 'allEnemies':
    case 'randomEnemies3':
      return ['front', 'mid', 'back'];
    case 'randomEnemies2':
      return ['front', 'back'];
    case 'enemyBackline':
    case 'enemyBacklineAll':
      return ['back', 'mid'];
    case 'enemyMelee':
      return ['front'];
    case 'enemyLowest':
    case 'enemyHighestAtk':
      return ['back'];
    default:
      return [];
  }
}

function isAllyTarget(target: string): boolean {
  return target === 'self' || target === 'allAllies' || target === 'allyLowest';
}

/** Realer Vorlauf bis zum Treffer: min(Kappe, clamp(Distanz / 1.3, 140, 620)). */
function realLead(from: Point, to: Point, cap: number): number {
  const travel = Math.max(140, Math.min(620, Math.hypot(to.x - from.x, to.y - from.y) / 1.3));
  return Math.round(Math.min(cap, travel));
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function uniq(keys: EnemyKey[]): EnemyKey[] {
  return [...new Set(keys)];
}

export function sheetFileName(classId: ClassId, tier: number, kind: 'ability' | 'ultimate', name: string): string {
  return `${classId}-t${tier}-${kind}-${slug(name)}.gif`;
}

function buildClip(
  classId: ClassId,
  tier: number,
  kind: 'ability' | 'ultimate',
  def: AbilityDef,
  fileBase: string,
): ClipSpec | null {
  const support = def.effects.some((e) => isAllyTarget(e.target));
  let hitKeys: EnemyKey[] = [];
  for (const effect of def.effects) {
    if (effect.kind === 'heal' || effect.kind === 'shield' || effect.kind === 'buff' || effect.kind === 'cleanse') continue;
    hitKeys.push(...targetsFor(effect.target));
  }
  hitKeys = uniq(hitKeys);

  if (kind === 'ultimate') {
    // Ultimaten treffen alle Gegner, sofern die Daten nichts anderes sagen.
    if (!hitKeys.length) hitKeys = ['front', 'mid', 'back'];
  }
  const primaryKey = hitKeys[0] ?? (support ? null : 'front');
  const aim = primaryKey ? { x: ENEMIES[primaryKey].x, y: ENEMIES[primaryKey].y } : { x: CASTER.x + 160, y: CASTER.y };
  const id = kind === 'ultimate' ? `ultimate:${classId}:${tier}` : `ability:${def.id}`;

  if (kind === 'ultimate') {
    const ULT_HIT = 340;
    const stageDur = def.vfx?.stage?.duration ?? 1900;
    const durationMs = stageDur + 250;
    const hitAt = ULT_HIT;
    const enemies: EnemySpec[] = (Object.keys(ENEMIES) as EnemyKey[]).map((key) => ({
      ...ENEMIES[key],
      hitAt: hitKeys.includes(key) ? hitAt : Infinity,
      hpBefore: 480,
      hpAfter: hitKeys.includes(key) ? 260 : 480,
    }));
    const preview = [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 0.96].map((q) => Math.round(durationMs * q));
    return {
      id,
      classId,
      tier,
      abilityId: def.id,
      abilityName: def.name,
      kind,
      action: 'ultimate',
      actionMs: 820,
      durationMs,
      posterMs: Math.round(durationMs * 0.52),
      hitMs: hitAt,
      hitTargets: hitKeys,
      enemies,
      castKind: support ? 'blessing' : 'cast',
      aim,
      fileBase,
      preview,
      fx: (elapsed) => {
        const out: ArenaFx[] = [
          {
            id: 'ultimate',
            kind: 'ultimate',
            x: CASTER.x,
            y: CASTER.y,
            toX: aim.x,
            toY: aim.y,
            classId,
            tier,
            abilityId: def.id,
            sourceUid: 'p-hero',
            lead: hitAt,
            age: elapsed,
          },
        ];
        if (elapsed >= hitAt) {
          for (const key of hitKeys) {
            out.push({
              id: `impact-${key}`,
              kind: 'impact',
              x: ENEMIES[key].x,
              y: ENEMIES[key].y,
              classId,
              tier,
              abilityId: def.id,
              sourceUid: 'p-hero',
              strong: true,
              age: elapsed - hitAt,
            });
          }
        }
        return out;
      },
    };
  }

  const hit = Math.round(realLead(CASTER, aim, 220) / 50) * 50;
  const durationMs = Math.round((hit + 1150) / 50) * 50;
  const enemies: EnemySpec[] = (Object.keys(ENEMIES) as EnemyKey[]).map((key) => ({
    ...ENEMIES[key],
    hitAt: hitKeys.includes(key) ? hit : Infinity,
    hpBefore: 480,
    hpAfter: hitKeys.includes(key) ? 400 : 480,
  }));
  const preview = [0, Math.round(hit * 0.55), hit, hit + 110, hit + 260, hit + 460, hit + 720, durationMs - 80];
  return {
    id,
    classId,
    tier,
    abilityId: def.id,
    abilityName: def.name,
    kind,
    action: 'cast',
    actionMs: 620,
    durationMs,
    posterMs: hit + 420,
    hitMs: hit,
    hitTargets: hitKeys,
    enemies,
    castKind: support ? 'blessing' : 'cast',
    aim,
    fileBase,
    preview,
    fx: (elapsed) => {
      const out: ArenaFx[] = [
        {
          id: 'cast',
          kind: support ? 'blessing' : 'cast',
          x: CASTER.x,
          y: CASTER.y,
          toX: aim.x,
          toY: aim.y,
          classId,
          tier,
          abilityId: def.id,
          sourceUid: 'p-hero',
          lead: hit,
          age: elapsed,
        },
      ];
      if (elapsed >= hit) {
        for (const key of hitKeys) {
          out.push({
            id: `impact-${key}`,
            kind: 'impact',
            x: ENEMIES[key].x,
            y: ENEMIES[key].y,
            classId,
            tier,
            abilityId: def.id,
            sourceUid: 'p-hero',
            age: elapsed - hit,
          });
        }
      }
      return out;
    },
  };
}

export interface ClipFilter {
  classId?: ClassId;
  tier?: number;
  /** Nur Fähigkeiten/Ultimaten (Standardangriffe bleiben außen vor). */
}

/** Baut alle T3/T4-Clips (ohne Magier-T3, der bereits eigene GIFs besitzt). */
export function buildClips(filter: ClipFilter = {}): ClipSpec[] {
  const clips: ClipSpec[] = [];
  for (const classId of Object.keys(CLASSES) as ClassId[]) {
    if (filter.classId && classId !== filter.classId) continue;
    for (const tier of [3, 4]) {
      if (filter.tier && tier !== filter.tier) continue;
      if (classId === 'mage' && tier === 3) continue;
      const evo = CLASSES[classId].evolutions.find((e) => e.tier === tier);
      if (!evo) continue;
      for (const abilityId of evo.abilityIds) {
        const def = ABILITIES[abilityId];
        if (!def) throw new Error(`Fähigkeit fehlt: ${abilityId}`);
        const clip = buildClip(classId, tier, 'ability', def, sheetFileName(classId, tier, 'ability', def.name));
        if (clip) clips.push(clip);
      }
      const ult = ultimateFor(classId, tier);
      const ultClip = buildClip(classId, tier, 'ultimate', ult, sheetFileName(classId, tier, 'ultimate', ult.name));
      if (ultClip) clips.push(ultClip);
    }
  }
  return clips;
}

function unitView(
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

/** Baut die Arena-Ansicht eines Clips zum Zeitpunkt `elapsed` (ms). */
export function makeClipView(clip: ClipSpec, elapsed: number): {
  view: NonNullable<Parameters<typeof import('../../src/ui/arena/renderer').renderArena>[1]['view']>;
  time: number;
} {
  const evo = CLASSES[clip.classId].evolutions.find((e) => e.tier === clip.tier);
  const casting = elapsed <= clip.actionMs;
  const progress = casting ? Math.min(0.999, elapsed / clip.actionMs) : 0;
  const caster = unitView({
    uid: 'p-hero',
    name: evo?.name ?? 'Held',
    classId: clip.classId,
    sprite: null,
    tier: clip.tier,
    side: 'player',
    maxHp: 1200,
    hp: 900,
    x: CASTER.x,
    y: CASTER.y,
    action: casting ? clip.action : 'idle',
    actionProgress: progress,
  });
  const units: ArenaUnitView[] = [caster];
  for (const enemy of clip.enemies) {
    const hit = hitState(elapsed, enemy.hitAt);
    units.push(
      unitView({
        uid: enemy.uid,
        name: 'Übungsritter',
        sprite: 'knight',
        enemyId: 'knight',
        tier: 2,
        side: 'enemy',
        maxHp: 600,
        hp: elapsed >= enemy.hitAt ? enemy.hpAfter : enemy.hpBefore,
        x: enemy.x,
        y: enemy.y,
        action: hit.action,
        actionProgress: hit.progress,
        hitFlash: hit.flash,
      }),
    );
  }
  return {
    view: {
      units,
      projectiles: [],
      texts: [],
      fx: clip.fx(elapsed).filter((item) => item.age >= 0),
      alivePlayers: 1,
      aliveEnemies: clip.enemies.length,
    },
    time: 1200 + elapsed,
  };
}
