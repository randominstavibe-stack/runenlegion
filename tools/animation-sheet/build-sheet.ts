/* eslint-disable no-console */
/**
 * Builds the complete animation sheet: every basic attack, every ability and
 * every ultimate of all eight classes across T1–T4, as animated GIFs.
 *
 * The frames are not mocked. The tool drives the game's own arena renderer with
 * the baked sprite frames, the real VFX recipes and the class-specific ultimate
 * staging, then crops the action area and encodes a looping GIF.
 *
 * Build:
 *   npm run build:sheet
 *   # oder gezielt:
 *   npx esbuild tools/animation-sheet/build-sheet.ts --bundle --platform=node \
 *     --format=esm --target=node22 --outfile=.cache/animation-sheet/build-sheet.mjs \
 *     --external:@napi-rs/canvas
 *   node .cache/animation-sheet/build-sheet.mjs [--class warrior] [--tier 1]
 *     [--fps 20] [--colors 96] [--incremental] [--force] [--list]
 *
 * Standardmäßig werden alle Clips neu gerendert, damit Änderungen an Frames,
 * VFX und Beschwörungen nicht hinter gleichnamigen alten GIFs verschwinden.
 * `--incremental` überspringt vorhandene GIFs; `--force` erzwingt es erneut.
 *
 * Requires `@napi-rs/canvas` (devDependency) and the `zip` CLI.
 */
import './canvas-shim';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GIFEncoder, quantize, applyPalette } from '../../public/animations/lib/gifenc.esm.js';
import { TARGET_LABEL, tagsFor, targetLabelFor } from './clip-meta';
import { ALL_CLASSES, CLASSES } from '../../src/game/data/classes';
import { ABILITIES } from '../../src/game/data/abilities';
import { ENEMIES } from '../../src/game/data/enemies';
import { ultimateFor } from '../../src/game/data/ultimates';
import { STATUSES } from '../../src/game/data/statuses';
import { isSupportAbility } from '../../src/game/systems/combat';
import { ELEMENT_LABEL } from '../../src/game/types';
import type { AbilityDef, ClassId, Element, EnemySpriteKind, StatusId, VfxSpec } from '../../src/game/types';
import { renderArena } from '../../src/ui/arena/renderer';
import { framesFor, getSprite } from '../../src/ui/arena/assets';
import { enemyFramesFor, getEnemyArt } from '../../src/ui/arena/enemyAssets';
import type { ArenaFx, ArenaProjectileView, ArenaUnitView } from '../../src/ui/arena/timeline';
import { makeCanvas } from './canvas-shim';

const ROOT = resolve(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'artifacts', 'animation-sheet');
const GIF_DIR = join(OUT, 'gifs');
const POSTER_DIR = join(OUT, 'posters');
const PROBE_FX_DIR = join(ROOT, 'artifacts', 'ability-review', 'probe', 'fx');
const PROBE_STAGE_DIR = join(ROOT, 'artifacts', 'ability-review', 'probe', 'stage');

const ARENA_W = 1000;
const ARENA_H = 560;
const CROP = { x: 270, y: 180, w: 460, h: 330 };

const CASTER = { x: 420, y: 470 };
const ALLY = { x: 315, y: 478 };
const FRONT = { x: 590, y: 470 };
const MID = { x: 520, y: 438 };
const BACK = { x: 675, y: 426 };
// Summons stand left of the caster when the stage has no ally, and between
// caster and enemy when a group ally is also on stage. This keeps both groups
// readable instead of piling three silhouettes on top of each other.
const SUMMON_SPOTS_LEFT = [
  { x: 310, y: 500 },
  { x: 342, y: 482 },
  { x: 370, y: 464 },
];
const SUMMON_SPOTS_RIGHT = [
  { x: 470, y: 500 },
  { x: 505, y: 482 },
  { x: 540, y: 464 },
];
// Große Beschwörungen brauchen Abstand zum Wirker und zu den Zielen. Der
// einzelne T4-Tyrann steht im Vordergrund vor dem Beschwörer, die beiden
// T3-Kreaturen nebeneinander davor.
const SUMMON_SPOT_TITAN = [{ x: 400, y: 500 }];
const SUMMON_SPOTS_TWO_LARGE = [
  { x: 350, y: 500 },
  { x: 470, y: 492 },
];
const ON_FIGURE_STATUSES: ReadonlySet<StatusId> = new Set<StatusId>(['frost', 'burn', 'poison']);

const ACTION_MS = { basic: 460, ability: 620, ultimate: 820 } as const;
const CLIP_MS = { basic: 650, ability: 1000, ultimate: 1450 } as const;

type ClipKind = keyof typeof ACTION_MS;
type EnemyTarget = 'front' | 'back' | 'both' | 'three';

interface SheetSummon {
  enemyId: string;
  name: string;
  sprite: EnemySpriteKind;
  scale: number;
}

interface Clip {
  id: string;
  file: string;
  classId: ClassId;
  className: string;
  classRole: string;
  classColor: string;
  tier: number;
  tierName: string;
  tierTitle: string;
  kind: ClipKind;
  kindLabel: string;
  name: string;
  desc: string;
  element: Element;
  elementLabel: string;
  cooldown: number;
  target: string;
  tags: string[];
  support: boolean;
  offensive: boolean;
  enemyTarget: EnemyTarget;
  allyEffect: 'none' | 'self' | 'ally' | 'all';
  shieldSelf: number;
  shieldAlly: number;
  healSelf: number;
  healAlly: number;
  figureStatuses: StatusId[];
  /** Bereits auf einzelne Einheiten ausgeklappt, inklusive echter Gegnerart. */
  summons: SheetSummon[];
  vfx: VfxSpec;
  vfxLabel: string;
  abilityId: string;
  durationMs: number;
}

const KIND_LABEL: Record<ClipKind, string> = {
  basic: 'Standardangriff',
  ability: 'Fähigkeit',
  ultimate: 'Ultimate',
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[äöüß]/g, (m) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[m] ?? m)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Löst die Daten der Beschwörung in die tatsächlich gezeichneten Einheiten auf. */
function summonsFor(ability: Pick<AbilityDef, 'summon' | 'summons'>): SheetSummon[] {
  const specs = [...(ability.summon ? [ability.summon] : []), ...(ability.summons ?? [])];
  return specs.flatMap((spec) => {
    const enemy = ENEMIES[spec.enemyId];
    if (!enemy) throw new Error(`Unbekannte Beschwörung: ${spec.enemyId}`);
    return Array.from({ length: spec.count }, () => ({
      enemyId: spec.enemyId,
      name: enemy.name,
      sprite: enemy.sprite,
      scale: spec.scale ?? 1,
    }));
  });
}

function hasOffensiveEffects(ability: Pick<AbilityDef, 'effects'>): boolean {
  return ability.effects.some((effect) => {
    if (effect.target === 'self' || effect.target === 'allyLowest' || effect.target === 'allAllies') return false;
    if (effect.kind === 'damage') return true;
    if (effect.kind === 'status' && effect.status) return Boolean(STATUSES[effect.status]?.debuff);
    return false;
  });
}

function enemyTargetFor(ability: Pick<AbilityDef, 'effects'>): EnemyTarget {
  if (ability.effects.some((e) => e.target === 'allEnemies' || e.target === 'randomEnemies3')) {
    return 'three';
  }
  if (ability.effects.some((e) => e.target === 'randomEnemies2')) return 'both';
  if (ability.effects.some((e) => e.target === 'enemyBackline' || e.target === 'enemyHighestAtk')) return 'back';
  return 'front';
}

function allyEffectFor(ability: Pick<AbilityDef, 'effects'>): Clip['allyEffect'] {
  const targets = ability.effects.map((e) => e.target);
  if (targets.includes('allAllies')) return 'all';
  if (targets.includes('allyLowest')) return 'ally';
  if (targets.includes('self')) return 'self';
  return 'none';
}

function shieldPowerFor(ability: Pick<AbilityDef, 'effects'>, side: 'self' | 'ally'): number {
  let power = 0;
  for (const effect of ability.effects) {
    if (effect.kind !== 'shield') continue;
    const applies =
      effect.target === 'allAllies' ||
      (side === 'self' && effect.target === 'self') ||
      (side === 'ally' && effect.target === 'allyLowest');
    if (applies) power = Math.max(power, effect.power ?? 1);
  }
  return power;
}

function healPowerFor(ability: Pick<AbilityDef, 'effects'>, side: 'self' | 'ally'): number {
  let power = 0;
  for (const effect of ability.effects) {
    if (effect.kind !== 'heal') continue;
    const applies =
      effect.target === 'allAllies' ||
      (side === 'self' && effect.target === 'self') ||
      (side === 'ally' && effect.target === 'allyLowest');
    if (applies) power = Math.max(power, effect.power ?? 1);
  }
  return power;
}

function figureStatusesFor(ability: Pick<AbilityDef, 'effects'>): StatusId[] {
  const out: StatusId[] = [];
  for (const effect of ability.effects) {
    if (effect.kind !== 'status' || !effect.status) continue;
    if (!ON_FIGURE_STATUSES.has(effect.status)) continue;
    if (effect.target === 'self' || effect.target === 'allAllies' || effect.target === 'allyLowest') continue;
    if (!out.includes(effect.status)) out.push(effect.status);
  }
  return out;
}

function buildClips(): Clip[] {
  const clips: Clip[] = [];
  for (const classId of ALL_CLASSES) {
    const classDef = CLASSES[classId];
    for (const evolution of classDef.evolutions) {
      const tier = evolution.tier;
      const common = {
        classId,
        className: classDef.name,
        classRole: classDef.role,
        classColor: classDef.palette.accent,
        tier,
        tierName: evolution.name,
        tierTitle: evolution.title,
      };

      const basic = evolution.basic;
      clips.push({
        ...common,
        id: `basic:${classId}:${tier}`,
        file: `${classId}-t${tier}-basic-${slugify(basic.name)}.gif`,
        kind: 'basic',
        kindLabel: KIND_LABEL.basic,
        name: basic.name,
        desc: basic.desc,
        element: basic.element,
        elementLabel: ELEMENT_LABEL[basic.element],
        cooldown: 0,
        target: 'Automatischer Angriff',
        tags: tagsFor({ effects: [{ kind: 'damage', target: 'enemyMelee', power: basic.power, hits: basic.hits }] }),
        support: false,
        offensive: true,
        enemyTarget: 'front',
        allyEffect: 'none',
        shieldSelf: 0,
        shieldAlly: 0,
        healSelf: 0,
        healAlly: 0,
        figureStatuses: [],
        summons: [],
        vfx: basic.vfx,
        vfxLabel: basic.vfx.form,
        abilityId: `basic_${classId}_${tier}`,
        durationMs: CLIP_MS.basic,
      });

      for (const abilityId of evolution.abilityIds) {
        const ability = ABILITIES[abilityId];
        if (!ability) throw new Error(`Unbekannte Fähigkeit: ${abilityId}`);
        clips.push({
          ...common,
          id: `ability:${abilityId}`,
          file: `${classId}-t${tier}-ability-${slugify(ability.name)}.gif`,
          kind: 'ability',
          kindLabel: KIND_LABEL.ability,
          name: ability.name,
          desc: ability.desc,
          element: ability.element,
          elementLabel: ELEMENT_LABEL[ability.element],
          cooldown: ability.cooldown,
          target: targetLabelFor(ability),
          tags: tagsFor(ability),
          support: isSupportAbility(ability),
          offensive: hasOffensiveEffects(ability),
          enemyTarget: enemyTargetFor(ability),
          allyEffect: allyEffectFor(ability),
          shieldSelf: shieldPowerFor(ability, 'self'),
          shieldAlly: shieldPowerFor(ability, 'ally'),
          healSelf: healPowerFor(ability, 'self'),
          healAlly: healPowerFor(ability, 'ally'),
          figureStatuses: figureStatusesFor(ability),
          summons: summonsFor(ability),
          vfx: ability.vfx ?? { form: 'sigil', color: classDef.palette.accent, accent: '#ffffff' },
          vfxLabel: ability.vfx?.form ?? 'sigil',
          abilityId,
          durationMs: CLIP_MS.ability,
        });
      }

      const ultimate = ultimateFor(classId, tier);
      clips.push({
        ...common,
        id: `ultimate:${classId}:${tier}`,
        file: `${classId}-t${tier}-ultimate-${slugify(ultimate.name)}.gif`,
        kind: 'ultimate',
        kindLabel: KIND_LABEL.ultimate,
        name: ultimate.name,
        desc: ultimate.desc.replace(/ \(Stufe \d\)$/, ''),
        element: ultimate.element,
        elementLabel: ELEMENT_LABEL[ultimate.element],
        cooldown: ultimate.cooldown,
        target: targetLabelFor(ultimate),
        tags: tagsFor(ultimate),
        support: isSupportAbility(ultimate),
        offensive: hasOffensiveEffects(ultimate),
        enemyTarget: enemyTargetFor(ultimate),
        allyEffect: allyEffectFor(ultimate),
        shieldSelf: shieldPowerFor(ultimate, 'self'),
        shieldAlly: shieldPowerFor(ultimate, 'ally'),
        healSelf: healPowerFor(ultimate, 'self'),
        healAlly: healPowerFor(ultimate, 'ally'),
        figureStatuses: figureStatusesFor(ultimate),
        summons: summonsFor(ultimate),
        vfx: ultimate.vfx ?? { form: 'nova', color: classDef.palette.accent, accent: '#ffffff' },
        vfxLabel: ultimate.vfx?.stage?.id ?? 'Klassen-Inszenierung',
        abilityId: ultimate.id,
        durationMs: ultimate.vfx?.stage
          ? Math.max(CLIP_MS.ultimate, ultimate.vfx.stage.duration + 100)
          : CLIP_MS.ultimate,
      });
    }
  }
  return clips;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** A visually distinct party member, never a duplicate of the caster. */
function allyClassFor(clip: Clip): ClassId {
  return clip.classId === 'healer' ? 'paladin' : 'healer';
}

async function preloadClip(clip: Clip): Promise<void> {
  getSprite(clip.classId, clip.tier);
  for (const state of ['attack', 'cast', 'ultimate', 'idle', 'hit'] as const) {
    framesFor(clip.classId, clip.tier, state);
  }
  const needsAlly = clip.allyEffect === 'all' || clip.allyEffect === 'ally';
  if (needsAlly) {
    getSprite(allyClassFor(clip), 1);
    framesFor(allyClassFor(clip), 1, 'idle');
  }
  getEnemyArt('knight');
  enemyFramesFor('knight', 'idle');
  enemyFramesFor('knight', 'hit');
  for (const sprite of new Set(clip.summons.map((summon) => summon.sprite))) {
    getEnemyArt(sprite);
    enemyFramesFor(sprite, 'idle');
  }
  const deadline = Date.now() + 15000;
  const ready = () => {
    if (!getSprite(clip.classId, clip.tier)) return false;
    for (const state of ['attack', 'cast', 'ultimate', 'idle', 'hit'] as const) {
      if (framesFor(clip.classId, clip.tier, state).length === 0) return false;
    }
    if (needsAlly) {
      if (!getSprite(allyClassFor(clip), 1)) return false;
      if (framesFor(allyClassFor(clip), 1, 'idle').length === 0) return false;
    }
    if (!getEnemyArt('knight')) return false;
    if (enemyFramesFor('knight', 'idle').length === 0) return false;
    if (enemyFramesFor('knight', 'hit').length === 0) return false;
    for (const sprite of new Set(clip.summons.map((summon) => summon.sprite))) {
      if (!getEnemyArt(sprite)) return false;
      if (enemyFramesFor(sprite, 'idle').length === 0) return false;
    }
    return true;
  };
  while (!ready()) {
    if (Date.now() > deadline) {
      throw new Error(`Assets für ${clip.file} wurden nicht rechtzeitig geladen`);
    }
    await wait(25);
  }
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

function hitState(elapsed: number, impactAt: number) {
  const age = elapsed - impactAt;
  if (age < 0 || age > 300) return { action: 'idle' as const, progress: 0, flash: 0 };
  return {
    action: 'hit' as const,
    progress: Math.min(1, age / 300),
    flash: age < 260 ? 1 - age / 260 : 0,
  };
}

function impactTargets(clip: Clip): Array<{ x: number; y: number; uid: string }> {
  if (clip.enemyTarget === 'three') {
    return [
      { ...FRONT, uid: 'e-front' },
      { ...MID, uid: 'e-mid' },
      { ...BACK, uid: 'e-back' },
    ];
  }
  if (clip.enemyTarget === 'both') {
    return [
      { ...FRONT, uid: 'e-front' },
      { ...BACK, uid: 'e-back' },
    ];
  }
  return clip.enemyTarget === 'back' ? [{ ...BACK, uid: 'e-back' }] : [{ ...FRONT, uid: 'e-front' }];
}

function buildView(clip: Clip, elapsed: number): {
  view: Parameters<typeof renderArena>[1]['view'];
  time: number;
} {
  const actionWindow = ACTION_MS[clip.kind];
  const casting = elapsed <= actionWindow;
  const action = clip.kind === 'ultimate' ? 'ultimate' : clip.kind === 'basic' ? 'attack' : 'cast';
  const progress = casting ? Math.min(0.999, elapsed / actionWindow) : 0;

  const targets = impactTargets(clip);
  const primary = targets[0];
  // A multi-target shot needs one projectile per target; a single-target hit
  // (and every ultimate) keeps one aimed projectile.
  const projectileTargets =
    clip.kind === 'ability' && (clip.enemyTarget === 'three' || clip.enemyTarget === 'both')
      ? targets
      : [primary];
  const projectiles: ArenaProjectileView[] = clip.offensive && clip.vfx.projectile
    ? projectileTargets.map((target, index) => {
        const t0 = clip.kind === 'basic' ? 80 : 110;
        const t1 = 270;
        const q = Math.max(0, Math.min(1, (elapsed - t0) / (t1 - t0)));
        return {
          uid: `proj-${index}`,
          kind: clip.vfx.projectile!,
          t0,
          t1,
          x0: CASTER.x,
          y0: CASTER.y - 38,
          x1: target.x,
          y1: target.y - 38,
          progress: q,
          x: CASTER.x + (target.x - CASTER.x) * q,
          y: CASTER.y - 38 - Math.sin(q * Math.PI) * 26,
          sourceUid: 'p-hero',
          targetUid: target.uid,
        } as ArenaProjectileView;
      })
    : [];
  const hasProjectile = projectiles.length > 0;

  const impactAt = clip.kind === 'ultimate' ? 520 : hasProjectile ? 270 : clip.kind === 'basic' ? 200 : 260;
  const hit = hitState(elapsed, impactAt);

  // Support feedback lands with the ability's impact: 230 ms for abilities,
  // 480 ms for ultimates whose staging peaks later.
  const supportAt = clip.kind === 'ultimate' ? 480 : 230;
  const shieldVisible = elapsed >= supportAt;
  const healed = elapsed >= supportAt;
  const casterHp = Math.min(1000, 720 + (healed ? Math.round(clip.healSelf * 420) : 0));
  const allyHp = Math.min(1000, 520 + (healed ? Math.round(clip.healAlly * 420) : 0));
  const caster = unit({
    uid: 'p-hero',
    name: clip.tierName,
    classId: clip.classId,
    sprite: null,
    tier: clip.tier,
    side: 'player',
    maxHp: 1000,
    hp: casterHp,
    shield: shieldVisible ? Math.round(clip.shieldSelf * 260) : 0,
    x: CASTER.x,
    y: CASTER.y,
    action: casting ? action : 'idle',
    actionProgress: progress,
  });

  const units: ArenaUnitView[] = [caster];
  const showAlly = clip.allyEffect === 'all' || clip.allyEffect === 'ally';
  // With an ally on stage, summons go to the free space on the right; without
  // one they stay left of the caster. Both groups remain readable.
  const summonSpots =
    clip.summons.length === 1 && clip.summons[0].scale >= 2
      ? SUMMON_SPOT_TITAN
      : clip.summons.length >= 2 && clip.summons.some((summon) => summon.scale >= 1.4)
        ? SUMMON_SPOTS_TWO_LARGE
        : showAlly
          ? SUMMON_SPOTS_RIGHT
          : SUMMON_SPOTS_LEFT;

  if (showAlly) {
    units.push(
      unit({
        uid: 'p-ally',
        name: 'Verbündeter',
        classId: allyClassFor(clip),
        sprite: null,
        tier: 1,
        side: 'player',
        maxHp: 1000,
        hp: allyHp,
        shield: shieldVisible ? Math.round(clip.shieldAlly * 260) : 0,
        x: ALLY.x,
        y: ALLY.y,
      }),
    );
  }

  if (clip.offensive) {
    for (const target of impactTargets(clip)) {
      units.push(
        unit({
          uid: target.uid,
          name: 'Übungsritter',
          sprite: 'knight',
          enemyId: 'knight',
          tier: 2,
          side: 'enemy',
          maxHp: 500,
          hp: 310,
          statuses: elapsed >= impactAt ? clip.figureStatuses : [],
          x: target.x,
          y: target.y,
          action: hit.action,
          actionProgress: hit.progress,
          hitFlash: hit.flash,
        }),
      );
    }
  }

  if (clip.summons.length > 0 && elapsed >= 500) {
    for (const [i, summon] of clip.summons.slice(0, 3).entries()) {
      const spot = summonSpots[i];
      units.push(
        unit({
          uid: `summon-${i}`,
          name: summon.name,
          sprite: summon.sprite,
          enemyId: summon.enemyId,
          scale: summon.scale,
          tier: 1,
          side: 'player',
          maxHp: 120,
          hp: 120,
          x: spot.x,
          y: spot.y,
        }),
      );
    }
  }

  // Offensive clips must aim their class staging at the enemy, even when they
  // also carry a self buff or a group shield. Only pure support aims inward.
  const castTarget = clip.offensive ? primary : showAlly ? ALLY : CASTER;

  const fx: ArenaFx[] = [];
  const baseEffect = {
    id: 'cast',
    x: CASTER.x,
    y: CASTER.y,
    toX: castTarget.x,
    toY: castTarget.y,
    element: clip.element,
    classId: clip.classId,
    tier: clip.tier,
    abilityId: clip.abilityId,
    sourceUid: 'p-hero',
  };

  if (clip.kind === 'ultimate') {
    fx.push({ ...baseEffect, kind: 'ultimate', age: elapsed });
  } else if (clip.support) {
    fx.push({ ...baseEffect, kind: 'blessing', age: elapsed });
  } else {
    fx.push({ ...baseEffect, kind: 'cast', age: elapsed });
  }

  if (clip.kind === 'basic' && !hasProjectile) {
    fx.push({
      ...baseEffect,
      id: 'slash',
      kind: 'slash',
      age: elapsed - 50,
    });
  }

  if (clip.kind !== 'basic' && !clip.support) {
    if (clip.offensive && elapsed >= impactAt) {
      for (const [index, target] of impactTargets(clip).entries()) {
        fx.push({
          ...baseEffect,
          id: `impact-${index}`,
          kind: 'impact',
          x: target.x,
          y: target.y,
          age: elapsed - impactAt,
          strong: clip.kind === 'ultimate' || undefined,
          element: clip.element,
        });
      }
    }
  }

  if (clip.kind === 'basic' && hasProjectile && elapsed >= 270) {
    fx.push({
      ...baseEffect,
      id: 'impact-0',
      kind: 'impact',
      x: primary.x,
      y: primary.y,
      age: elapsed - 270,
      element: clip.element,
    });
  }

  if (clip.allyEffect !== 'none' && elapsed >= supportAt) {
    const targets: Array<{ x: number; y: number }> = [];
    if (clip.allyEffect === 'self' || clip.allyEffect === 'all') targets.push(CASTER);
    if (showAlly && (clip.allyEffect === 'ally' || clip.allyEffect === 'all')) targets.push(ALLY);
    for (const [index, target] of targets.entries()) {
      fx.push({
        ...baseEffect,
        id: `bless-${index}`,
        kind: 'bless',
        x: target.x,
        y: target.y,
        element: clip.element === 'shadow' ? 'shadow' : 'holy',
        age: elapsed - supportAt,
      });
    }
  }

  if (clip.summons.length > 0 && elapsed >= 460) {
    for (const [i] of clip.summons.slice(0, 3).entries()) {
      const spot = summonSpots[i];
      fx.push({
        ...baseEffect,
        id: `spawn-${i}`,
        kind: 'spawn',
        x: spot.x,
        y: spot.y,
        age: elapsed - 460,
      });
    }
  }

  return {
    view: {
      units,
      projectiles: projectiles.filter((p) => elapsed >= p.t0 && elapsed <= p.t1),
      texts: [],
      fx: fx.filter((item) => item.age >= 0),
      alivePlayers: units.filter((u) => u.side === 'player' && u.alive).length,
      aliveEnemies: units.filter((u) => u.side === 'enemy' && u.alive).length,
    },
    time: 1200 + elapsed,
  };
}

async function renderClip(clip: Clip, fps: number, colors: number): Promise<{ frames: number; bytes: number }> {
  const source = makeCanvas(ARENA_W, ARENA_H);
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) throw new Error('Kein 2D-Kontext');

  const out = makeCanvas(CROP.w, CROP.h);
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Kein 2D-Kontext für den Ausschnitt');

  const frameCount = Math.max(2, Math.round((clip.durationMs / 1000) * fps));
  const frameSize = CROP.w * CROP.h * 4;
  const rgba = new Uint8Array(frameCount * frameSize);

  for (let i = 0; i < frameCount; i++) {
    const elapsed = (i / fps) * 1000;
    const { view, time } = buildView(clip, elapsed);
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
    rgba.set(data, i * CROP.w * CROP.h * 4);
  }

  // Reserve one palette slot for GIF transparency. Every frame after the first
  // only writes pixels that actually changed; the unchanging hall, rings and
  // health bars stay on the canvas from the previous frame. That keeps the real
  // scene intact while cutting the file size by roughly two thirds.
  // A representative still powers the paused state and offscreen unloading.
  // Summons only exist from 500 ms on; take their still after the spawn so a
  // paused card never claims a summon happened without showing the minions.
  const posterIndex = Math.min(
    frameCount - 1,
    clip.summons.length > 0 ? 13 : clip.kind === 'basic' ? 6 : clip.kind === 'ability' ? 9 : 13,
  );
  const posterCanvas = makeCanvas(CROP.w, CROP.h);
  const posterCtx = posterCanvas.getContext('2d');
  if (!posterCtx) throw new Error('Kein 2D-Kontext für das Standbild');
  const posterData = posterCtx.createImageData(CROP.w, CROP.h);
  posterData.data.set(rgba.subarray(posterIndex * frameSize, (posterIndex + 1) * frameSize));
  posterCtx.putImageData(posterData, 0, 0);
  writeFileSync(join(POSTER_DIR, clip.file.replace(/\.gif$/, '.jpg')), posterCanvas.toBuffer('image/jpeg', 86));

  const palette = quantize(rgba, Math.min(255, colors - 1), { format: 'rgb444' });
  const transparentIndex = palette.length;
  const fullPalette = [...palette, [255, 0, 255]];
  const gif = GIFEncoder();
  let previous: Uint8Array | null = null;
  for (let i = 0; i < frameCount; i++) {
    const frame = rgba.slice(i * frameSize, (i + 1) * frameSize);
    const index = applyPalette(frame, palette, 'rgb444');
    let encoded = index;
    if (previous) {
      encoded = index.slice();
      for (let p = 0; p < encoded.length; p++) {
        if (encoded[p] === previous[p]) encoded[p] = transparentIndex;
      }
    }
    gif.writeFrame(encoded, CROP.w, CROP.h, {
      palette: i === 0 ? fullPalette : undefined,
      delay: Math.round(1000 / fps),
      repeat: 0,
      transparent: i > 0,
      transparentIndex,
      dispose: 1,
    });
    previous = index;
  }
  gif.finish();
  const bytes = gif.bytes();
  writeFileSync(join(GIF_DIR, clip.file), bytes);
  return { frames: frameCount, bytes: bytes.length };
}

/**
 * FX-only-Silhouetten für den Probe-Pass: derselbe View wie im GIF, aber ohne
 * Hintergrund und Figuren. So lässt sich prüfen, ob die Effektform selbst
 * trägt – nicht die Figur, die sie umgibt.
 */
async function renderSilhouettes(clip: Clip): Promise<number> {
  mkdirSync(PROBE_FX_DIR, { recursive: true });
  mkdirSync(PROBE_STAGE_DIR, { recursive: true });
  const source = makeCanvas(ARENA_W, ARENA_H);
  const sourceCtx = source.getContext('2d');
  if (!sourceCtx) throw new Error('Kein 2D-Kontext');
  const out = makeCanvas(CROP.w, CROP.h);
  const outCtx = out.getContext('2d');
  if (!outCtx) throw new Error('Kein 2D-Kontext für den Ausschnitt');

  const frameCount = Math.max(2, Math.round((clip.durationMs / 1000) * 20));
  const picks = [0.3, 0.45, 0.6, 0.78].map((q) => Math.max(0, Math.min(frameCount - 1, Math.round(frameCount * q))));
  for (const index of picks) {
    const elapsed = (index / 20) * 1000;
    const { view, time } = buildView(clip, elapsed);
    renderArena(sourceCtx as never, {
      view,
      theme: 'ruins',
      time,
      deploy: false,
      reducedMotion: false,
      fxOnly: true,
    });
    outCtx.clearRect(0, 0, CROP.w, CROP.h);
    outCtx.imageSmoothingEnabled = false;
    outCtx.drawImage(source, CROP.x, CROP.y, CROP.w, CROP.h, 0, 0, CROP.w, CROP.h);
    const base = clip.file.replace(/\.gif$/, '');
    writeFileSync(join(PROBE_FX_DIR, `${base}-f${index}.png`), out.toBuffer('image/png'));
  }
  // Ultimaten zusätzlich ungeschnitten und exakt an den Bühnen-Beats: Die
  // Himmelsnaht liegt bei y=88 und wäre im 460×330-Ausschnitt (ab y=180)
  // unsichtbar; der erste Frame muss den Auftakt zeigen, nicht erst die Klingen.
  if (clip.vfx.stage) {
    const stage = clip.vfx.stage;
    const stagePicks = stage.beats.map((beat) =>
      Math.max(0, Math.min(frameCount - 1, Math.round((beat.at * stage.duration * 20) / 1000))),
    );
    for (const index of stagePicks) {
      const elapsed = (index / 20) * 1000;
      const { view, time } = buildView(clip, elapsed);
      renderArena(sourceCtx as never, {
        view,
        theme: 'ruins',
        time,
        deploy: false,
        reducedMotion: false,
        fxOnly: true,
      });
      const base = clip.file.replace(/\.gif$/, '');
      writeFileSync(join(PROBE_STAGE_DIR, `${base}-full-f${index}.png`), source.toBuffer('image/png'));
    }
  }
  return picks.length;
}

function writeSheet(clips: Clip[], fps: number, colors: number, built: number): void {
  const data = clips.map((clip) => ({
    id: clip.id,
    file: `gifs/${clip.file}`,
    poster: `posters/${clip.file.replace(/\.gif$/, '.jpg')}`,
    classId: clip.classId,
    className: clip.className,
    classRole: clip.classRole,
    classColor: clip.classColor,
    tier: clip.tier,
    tierName: clip.tierName,
    tierTitle: clip.tierTitle,
    kind: clip.kind,
    kindLabel: clip.kindLabel,
    name: clip.name,
    desc: clip.desc,
    element: clip.element,
    elementLabel: clip.elementLabel,
    cooldown: clip.cooldown,
    target: clip.target,
    tags: clip.tags,
    support: clip.support,
    targetNote: clip.target === 'Alle Gegner' ? 'AOE · 3 ZIELE' : '',
    vfxForm: clip.vfxLabel,
  }));

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    fps,
    paletteColors: colors,
    width: CROP.w,
    height: CROP.h,
    clips: data,
  };
  writeFileSync(join(OUT, 'sheet-data.js'), `window.SHEET_DATA = ${JSON.stringify(manifest, null, 2)};\n`);
  writeFileSync(join(OUT, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  // Alte Fähigkeitsnamen bleiben sonst als verwaiste GIFs und Poster liegen.
  // Das Sheet verlinkt sie nicht mehr, der Download-Zip würde sie aber
  // weiterhin mitschleppen. Deshalb nicht mehr referenzierte Medien aus den
  // generierten Ordnern entfernen.
  const keep = new Set(data.flatMap((clip) => [clip.file.split('/').pop(), clip.poster.split('/').pop()]));
  for (const [dir, pattern] of [
    [GIF_DIR, /\.gif$/i],
    [POSTER_DIR, /\.(?:jpe?g|png|webp)$/i],
  ] as const) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!pattern.test(file) || keep.has(file)) continue;
      unlinkSync(join(dir, file));
    }
  }

  for (const file of ['sheet.css', 'sheet.js']) {
    copyFileSync(join(ROOT, 'tools', 'animation-sheet', file), join(OUT, file));
  }

  const counts = {
    clips: data.length,
    basics: data.filter((d) => d.kind === 'basic').length,
    abilities: data.filter((d) => d.kind === 'ability').length,
    ultimates: data.filter((d) => d.kind === 'ultimate').length,
    classes: new Set(data.map((d) => d.classId)).size,
    tiers: new Set(data.map((d) => `${d.classId}:${d.tier}`)).size,
  };
  const page = readFileSync(join(ROOT, 'tools', 'animation-sheet', 'template.html'), 'utf8')
    .replaceAll('{{CLIPS}}', String(counts.clips))
    .replaceAll('{{CLASSES}}', String(counts.classes))
    .replaceAll('{{TIERS}}', String(counts.tiers))
    .replaceAll('{{ULTIMATES}}', String(counts.ultimates));
  writeFileSync(join(OUT, 'index.html'), page);

  console.log(`Sheet: ${counts.clips} Clips (${counts.basics} Basics, ${counts.abilities} Fähigkeiten, ${counts.ultimates} Ultimaten)`);
  console.log(`Dieser Lauf: ${built} GIF(s), ${fps} fps, ${CROP.w}×${CROP.h}, ${colors} Farben`);
}

/** Jedes veröffentlichte Manifest braucht vollständige GIFs und Poster. */
function missingOutput(clips: Clip[]): string[] {
  const problems: string[] = [];
  for (const clip of clips) {
    for (const file of [`gifs/${clip.file}`, `posters/${clip.file.replace(/\.gif$/, '.jpg')}`]) {
      const path = join(OUT, file);
      if (!existsSync(path)) {
        problems.push(file);
        continue;
      }
      const bytes = readFileSync(path);
      const validGif = bytes.subarray(0, 4).toString('ascii') === 'GIF8';
      const validJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      if (bytes.length < 1024 || (file.endsWith('.gif') ? !validGif : !validJpeg)) problems.push(file);
    }
  }
  return problems;
}

/** Packt nur die veröffentlichten Seiten- und Mediendateien, keine Debug-Bilder. */
function createZip(clips: Clip[]): void {
  const zipPath = join(OUT, 'runenlegion-animations.zip');
  const tempPath = `${zipPath}.tmp`;
  if (existsSync(tempPath)) unlinkSync(tempPath);
  const entries = [
    'index.html',
    'sheet.css',
    'sheet.js',
    'sheet-data.js',
    'manifest.json',
    ...clips.flatMap((clip) => [`gifs/${clip.file}`, `posters/${clip.file.replace(/\.gif$/, '.jpg')}`]),
  ];
  try {
    // Erst neben das Ziel packen und dann atomar ersetzen: ein fehlgeschlagener
    // zip-Lauf darf das intakte alte Archiv nicht vorher löschen.
    execFileSync('zip', ['-q', tempPath, ...entries], { cwd: OUT });
    renameSync(tempPath, zipPath);
  } finally {
    if (existsSync(tempPath)) unlinkSync(tempPath);
  }
  console.log(`ZIP: ${entries.length} Dateien, ${(readFileSync(zipPath).length / 1024 / 1024).toFixed(1)} MB`);
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (name: string) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const wantClass = getArg('--class');
  const wantTier = getArg('--tier') ? Number(getArg('--tier')) : undefined;
  const fps = Number(getArg('--fps') ?? 20);
  const colors = Number(getArg('--colors') ?? 96);
  const force = args.includes('--force') || !args.includes('--incremental');

  const all = buildClips();
  if (args.includes('--list')) {
    for (const clip of all) console.log(`${clip.file}\t${clip.kindLabel}\t${clip.name}`);
    console.log(`${all.length} Clips`);
    return;
  }

  const selected = all.filter(
    (clip) => (!wantClass || clip.classId === wantClass) && (!wantTier || clip.tier === wantTier),
  );
  if (!selected.length) throw new Error('Keine Clips für die Auswahl gefunden');
  if (!Number.isFinite(fps) || fps < 5 || fps > 30) throw new Error('--fps muss zwischen 5 und 30 liegen');
  if (!Number.isFinite(colors) || colors < 16 || colors > 256) throw new Error('--colors muss zwischen 16 und 256 liegen');

  if (args.includes('--silhouette')) {
    const probe = selected.filter((clip) => clip.classId === 'warrior' && clip.tier >= 3);
    mkdirSync(PROBE_FX_DIR, { recursive: true });
    mkdirSync(PROBE_STAGE_DIR, { recursive: true });
    for (const file of readdirSync(PROBE_FX_DIR)) unlinkSync(join(PROBE_FX_DIR, file));
    for (const file of readdirSync(PROBE_STAGE_DIR)) unlinkSync(join(PROBE_STAGE_DIR, file));
    let written = 0;
    for (const clip of probe) {
      written += await renderSilhouettes(clip);
    }
    console.log(`Silhouetten: ${probe.length} Clips, ${written} PNGs in ${PROBE_FX_DIR}`);
    console.log(`Bühnen-Vorschauen: ${readdirSync(PROBE_STAGE_DIR).length} PNGs in ${PROBE_STAGE_DIR}`);
    return;
  }

  mkdirSync(GIF_DIR, { recursive: true });
  mkdirSync(POSTER_DIR, { recursive: true });

  // Warm the arena backdrop once. The hall art loads asynchronously; without
  // this, early clips would use the procedural fallback and later clips the
  // painted hall, so two GIFs would show different stages.
  const warm = makeCanvas(ARENA_W, ARENA_H);
  const warmCtx = warm.getContext('2d');
  if (warmCtx) {
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
    await wait(1200);
    renderArena(warmCtx as never, { view: null, theme: 'ruins', time: 0, deploy: false });
  }

  let built = 0;
  let totalBytes = 0;
  const started = Date.now();
  for (const [index, clip] of selected.entries()) {
    const target = join(GIF_DIR, clip.file);
    if (!force && existsSync(target) && readFileSync(target).length > 1024) {
      continue;
    }
    await preloadClip(clip);
    const result = await renderClip(clip, fps, colors);
    built += 1;
    totalBytes += result.bytes;
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);
    console.log(
      `[${index + 1}/${selected.length}] ${clip.classId} T${clip.tier} ${clip.kindLabel}: ${clip.name} ` +
        `(${result.frames} Frames, ${(result.bytes / 1024).toFixed(0)} kB, ${elapsed}s)`,
    );
  }

  const missing = missingOutput(all);
  if (missing.length) {
    if (selected.length !== all.length) {
      console.log(`Teillauf: ${missing.length} Medien fehlen noch; Manifest und ZIP bleiben unverändert.`);
      return;
    }
    throw new Error(`Unvollständige Ausgabe: ${missing.slice(0, 5).join(', ')}`);
  }

  writeSheet(all, fps, colors, built);
  createZip(all);
  console.log(`Fertig: ${built} neu, ${(totalBytes / 1024 / 1024).toFixed(1)} MB in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
