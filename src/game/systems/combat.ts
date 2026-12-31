import { ABILITIES } from '../data/abilities';
import { evolutionOf } from '../data/classes';
import { ENEMIES } from '../data/enemies';
import { ITEMS } from '../data/items';
import { passiveHooks } from '../data/passives';
import { abilityIdsFor, isUltimate } from '../data/ultimates';
import { STATUSES } from '../data/statuses';
import type {
  AbilityDef,
  AbilityEffect,
  ActiveStatus,
  ArenaMove,
  ArenaTrackPoint,
  ArenaProjectile,
  ArenaTimeline,
  ClassId,
  CombatEvent,
  CombatResult,
  Combatant,
  CombatantSnapshot,
  EquipEffect,
  Formation,
  PassiveHook,
  ProjectileKind,
  Row,
  StatusId,
  TargetKind,
  UnitInstance,
  Vec2,
} from '../types';
import { createRng, hashString, type Rng } from '../rng';
import { computeUnit, relicValue } from './stats';
import { rollDamage } from './damage';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BATTLE_BOUNDS,
  distance,
  enemyProfile,
  enemyStartPosition,
  profileFor,
  projectileFor,
  resolveFormation,
  rowFromX,
  type ArenaProfile,
} from './arena';

/**
 * Zentrale, deterministische Auto-Battler-Engine auf einer 2D-Arena.
 *
 * Die Simulation ist vollständig von der Darstellung getrennt: Sie liefert eine
 * Ereignisliste, Bewegungssegmente und Projektile. Die UI spielt diese Daten
 * ausschließlich ab und berechnet weder Schaden noch Positionen selbst.
 *
 * Bewegung, Reichweite und Aufstellung sind Teil der Berechnung:
 * - Einheiten laufen zu ihren Zielen und greifen erst in Reichweite an.
 * - Nahkämpfer müssen den Abstand überbrücken, Fernkämpfer halten Abstand und
 *   weichen aus, Assassinen umgehen die Front und jagen die schwächste Einheit.
 * - Die Reihe (Front/Hinten) ergibt sich aus der tatsächlichen Aufstellungs-X.
 */

export const TICK_MS = 50;

/**
 * Einheitlicher Elite-Index für Deploy und Simulation. Ein fehlender Wert
 * meint den ersten Gegner; ein zu großer Wert wird auf den letzten geklemmt.
 */
export function eliteIndexFor(elite: boolean, eliteIndex: number | undefined, count: number): number {
  if (!elite || count <= 0) return -1;
  return Math.min(Math.max(0, eliteIndex ?? 0), count - 1);
}

/** Erste Bereitschaft der Ultimate: Grundverzögerung und Abstand je Gruppenplatz (Sekunden). */
export const ULTIMATE_FIRST_DELAY = 2.4;
export const ULTIMATE_STAGGER = 1.3;
export const MAX_DURATION_MS = 90_000;

/**
 * Betäubungs-Diminishing-Returns: Aufeinanderfolgende Stuns innerhalb des
 * Fensters werden halbiert; der vierte ist immun, bis das Fenster abläuft.
 * Das verhindert Stun-Lock durch mehrere Wirker, ohne einzelne Fähigkeiten
 * zu entwerten.
 */
export const STUN_DR_WINDOW_MS = 8000;
export const STUN_DR_FACTOR = 0.5;
export const STUN_DR_MAX_CHAIN = 3;

export function stunDurationWithDr(base: number, chain: number): number {
  if (chain >= STUN_DR_MAX_CHAIN) return 0;
  return base * STUN_DR_FACTOR ** Math.max(0, chain);
}

export interface CombatUnitInput {
  unit: UnitInstance;
  row: Row;
  slot: number;
  /** Überschreibt das Klassikit, z. B. für isolierte Mechaniktests. */
  abilityIds?: string[];
  /** Freie Position aus der Aufstellung; ohne Angabe wird die Standardposition genutzt */
  pos?: Vec2;
}

export interface CombatInput {
  players: CombatUnitInput[];
  relicIds: string[];
  team: UnitInstance[];
  enemies: string[];
  advLevel: number;
  elite: boolean;
  /** Index des Elite-Anführers in `enemies`; ohne Angabe der erste Gegner. */
  eliteIndex?: number;
  /** Startstatus je Gegnerindex; für Tests und gescriptete Begegnungen. */
  enemyStatuses?: ActiveStatus[][];
  boss: boolean;
  seed: number;
  intro: string;
  formation?: Formation;
}

interface Live extends Combatant {
  pos: Vec2;
  profile: ArenaProfile;
  facing: 1 | -1;
  dest: Vec2 | null;
  moveMode: ArenaMove['mode'];
  segment: ArenaMove | null;
  pushSegment: ArenaMove | null;
  targetUid: string | null;
  nextDecision: number;
  lastBlockAt: number;
  lastDodgeAt: number;
  /** Zeitpunkt der letzten Betäubung für Diminishing Returns. */
  lastStunAt: number;
  /** Aufeinanderfolgende Betäubungen im DR-Fenster (0 = keine). */
  stunChain: number;
}

interface Ctx {
  rng: Rng;
  time: number;
  events: { event: CombatEvent; order: number }[];
  log: string[];
  combatants: Live[];
  playerDamage: number;
  enemyDamage: number;
  reviveUsed: boolean;
  nextAutoSummon: Map<string, number>;
  advLevel: number;
  elite: boolean;
  relicIds: string[];
  equip: Map<string, EquipEffect[]>;
  moves: ArenaMove[];
  tracks: Record<string, ArenaTrackPoint[]>;
  projectiles: ArenaProjectile[];
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/**
 * Gegner-Skalierung über den Abenteuerlevel (Gebiet × 10 + Tiefe).
 *
 * Linear allein reicht nicht: Die eigene Gruppe wächst gleichzeitig über
 * Anzahl, Level, Entwicklungsstufe, Ausrüstung und Relikte, also annähernd
 * multiplikativ. Der quadratische Anteil hält die Kämpfe in Gebiet II und III
 * gefährlich, ohne den Start (Level 1–3) zu verändern. Eliten bekommen wie
 * bisher einen festen Aufschlag.
 */
export function enemyScale(
  advLevel: number,
  elite: boolean,
  boss = false,
): { hp: number; atk: number; def: number } {
  const level = Math.max(0, advLevel);
  return {
    // Bosse kämpfen allein gegen die ganze Gruppe: Ein einzelner Gegner hat
    // nur einen Angriff je Sekunde, deshalb müssen Schaden und Leben deutlich
    // über einem normalen Gegner liegen, sonst ist der Boss nur ein langer Kampf.
    hp: (1 + 0.12 * level + 0.003 * level * level) * (elite ? 1.75 : 1) * (boss ? 1.4 : 1),
    // Der Bossschaden wächst mit der Stufe: Der erste Boss soll fordernd,
    // aber nicht unbezwingbar sein, späte Bosse müssen die Heilung der Gruppe
    // wirklich überfordern.
    atk: (1 + 0.07 * level + 0.0025 * level * level) * (elite ? 1.3 : 1) * (boss ? 1 + 0.045 * level + 0.0005 * level * level : 1),
    def: 1 + 0.05 * level,
  };
}

let eventOrder = 0;

function snapshot(c: Live): CombatantSnapshot {
  return {
    uid: c.uid,
    name: c.name,
    side: c.side,
    classId: c.classId,
    enemyId: c.enemyId,
    sprite: c.sprite,
    tier: c.tier,
    isBoss: c.isBoss,
    isElite: c.isElite,
    phase: c.phase,
    scale: c.scale,
    row: c.row,
    slot: c.slot,
    maxHp: c.maxHp,
    shield: c.shield,
    unitId: c.unitId,
    x: Math.round(c.pos.x),
    y: Math.round(c.pos.y),
    range: c.profile.range,
  };
}

/**
 * Ereignis mit optionaler Vorverlegung des Zeitstempels: Angriffe und Zauber
 * laufen visuell vor dem Treffer (Ausholen, Projektilflug), der Treffer selbst
 * liegt exakt auf dem Zeitpunkt der Schadensberechnung.
 */
function emit(ctx: Ctx, event: Omit<CombatEvent, 't'>, at?: number) {
  ctx.events.push({ event: { ...event, t: Math.max(0, Math.round(at ?? ctx.time)) }, order: eventOrder++ });
}

function alive(ctx: Ctx, side: 'player' | 'enemy'): Live[] {
  return ctx.combatants.filter((c) => c.side === side && c.hp > 0);
}

function hasStatus(c: Pick<Combatant, 'statuses'>, id: StatusId): boolean {
  return c.statuses.some((s) => s.id === id);
}

/** Summe aller Stapel eines Status, ohne ihn zu verändern. */
function statusStacks(c: Pick<Combatant, 'statuses'>, id: StatusId): number {
  return c.statuses.reduce((sum, status) => (status.id === id ? sum + status.stacks : sum), 0);
}

/**
 * Entfernt alle Stapel eines Status und gibt ihre Summe zurück (`detonate`).
 * Der Status verschwindet vollständig, auch wenn er mehrfach gestapelt war.
 */
export function consumeStatusStacks(target: Pick<Combatant, 'statuses'>, id: StatusId): number {
  let stacks = 0;
  target.statuses = target.statuses.filter((status) => {
    if (status.id !== id) return true;
    stacks += status.stacks;
    return false;
  });
  return stacks;
}

/** Entfernt bis zu `count` negative Statuseffekte und lässt Buffs unangetastet. */
export function cleanseStatuses(target: Pick<Combatant, 'statuses'>, count: number): StatusId[] {
  const debuffs = target.statuses.filter((s) => STATUSES[s.id].debuff).slice(0, Math.max(0, count));
  if (!debuffs.length) return [];
  const removed = new Set(debuffs);
  target.statuses = target.statuses.filter((s) => !removed.has(s));
  return debuffs.map((s) => s.id);
}

/** Verhexung senkt jede empfangene Heilung um 50 %. */
export function receivedHealingMultiplier(target: Pick<Combatant, 'statuses'>): number {
  return hasStatus(target, 'hex') ? 0.5 : 1;
}

function hook<T extends PassiveHook['kind']>(
  classId: ClassId | undefined,
  tier: number,
  kind: T,
): Extract<PassiveHook, { kind: T }> | undefined {
  if (!classId) return undefined;
  return passiveHooks(classId, tier).find((h): h is Extract<PassiveHook, { kind: T }> => h.kind === kind);
}

export function effectiveSpeed(c: Combatant): number {
  const slow = hasStatus(c, 'slow') ? 0.7 : 1;
  const frost = hasStatus(c, 'frost') ? 0.8 : 1;
  const haste = hasStatus(c, 'haste') ? 1.3 : 1;
  const buff = c.buffs.filter((b) => b.stat === 'speed').reduce((a, b) => a + b.pct, 0);
  return c.stats.speed * (1 + buff) * slow * frost * haste;
}

export function effectiveAtk(c: Combatant): number {
  let atk = c.stats.atk;
  if (hasStatus(c, 'weaken')) atk *= 0.75;
  if (hasStatus(c, 'empower')) atk *= 1.25;
  atk *= 1 + c.buffs.filter((b) => b.stat === 'atk').reduce((a, b) => a + b.pct, 0);
  const low = hook(c.classId, c.tier, 'lowHpAtk');
  if (low && c.hp / c.maxHp < low.threshold) atk *= 1 + low.value;
  return atk;
}

export function effectiveDef(c: Combatant): number {
  let def = c.stats.def;
  if (hasStatus(c, 'fortify')) def *= 1.3;
  if (hasStatus(c, 'sunder')) def *= 0.7;
  def *= 1 + c.buffs.filter((b) => b.stat === 'def').reduce((a, b) => a + b.pct, 0);
  return def;
}

/**
 * Positionsprobe für die Wiedergabe. Ein Punkt pro Simulationsschritt und
 * Einheit; die Darstellung interpoliert nur noch zwischen diesen Proben.
 * Dadurch kann es keine überlappenden Bewegungssegmente mehr geben.
 */
function recordTracks(ctx: Ctx, t: number): void {
  for (const c of ctx.combatants) {
    const list = ctx.tracks[c.uid] ?? (ctx.tracks[c.uid] = []);
    list.push({
      t,
      x: Math.round(c.pos.x * 100) / 100,
      y: Math.round(c.pos.y * 100) / 100,
      mode: c.hp > 0 ? (c.dest || c.segment ? c.moveMode : null) : null,
    });
  }
}

/* ------------------------------ Bewegung ------------------------------ */

function stopMoving(c: Live) {
  c.dest = null;
  c.segment = null;
}

function startMove(ctx: Ctx, c: Live, dest: Vec2, mode: ArenaMove['mode']) {
  const target = {
    x: clamp(dest.x, BATTLE_BOUNDS.x0, BATTLE_BOUNDS.x1),
    y: clamp(dest.y, BATTLE_BOUNDS.y0, BATTLE_BOUNDS.y1),
  };
  if (distance(c.pos, target) < 4) {
    stopMoving(c);
    return;
  }
  const segment: ArenaMove = {
    uid: c.uid,
    t0: ctx.time,
    t1: ctx.time,
    x0: Math.round(c.pos.x),
    y0: Math.round(c.pos.y),
    x1: Math.round(c.pos.x),
    y1: Math.round(c.pos.y),
    mode,
  };
  // Ein noch offenes Schubsegment endet mit dem Start der echten Bewegung,
  // sonst würden sich beide Segmente in der Wiedergabe überlagern.
  if (c.pushSegment && c.pushSegment.t1 < ctx.time) c.pushSegment.t1 = ctx.time;
  c.pushSegment = null;
  ctx.moves.push(segment);
  c.segment = segment;
  c.dest = target;
  c.moveMode = mode;
  const dx = target.x - c.pos.x;
  if (Math.abs(dx) > 2) c.facing = dx > 0 ? 1 : -1;
}

function advance(ctx: Ctx, c: Live, dtMs: number) {
  if (!c.dest) return;
  const slow = hasStatus(c, 'stun') ? 0 : 1;
  const frost = hasStatus(c, 'frost') ? 0.75 : 1;
  const speedBoost = 1 + c.buffs.filter((b) => b.stat === 'speed').reduce((a, b) => a + b.pct, 0);
  const modeFactor = c.moveMode === 'dash' ? 2.4 : c.moveMode === 'run' ? 1.45 : c.moveMode === 'knock' ? 2 : 1;
  const step = (c.profile.speed * speedBoost * modeFactor * slow * frost * dtMs) / 1000;
  const dx = c.dest.x - c.pos.x;
  const dy = c.dest.y - c.pos.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= step || dist < 1) {
    c.pos = { x: c.dest.x, y: c.dest.y };
    stopMoving(c);
  } else {
    c.pos = { x: c.pos.x + (dx / dist) * step, y: c.pos.y + (dy / dist) * step };
  }
  if (c.segment) {
    c.segment.t1 = ctx.time;
    c.segment.x1 = Math.round(c.pos.x);
    c.segment.y1 = Math.round(c.pos.y);
  }
  const moveDx = c.dest ? c.dest.x - c.pos.x : 0;
  if (Math.abs(moveDx) > 2) c.facing = moveDx > 0 ? 1 : -1;
}

function normalize(a: Vec2, b: Vec2): Vec2 {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

/** Abstand, ab dem eine Einheit ihr Ziel erreicht hat. */
function inRange(c: Live, target: Live, extra = 0): boolean {
  return distance(c.pos, target.pos) <= c.profile.range + extra;
}

/**
 * Körperliche Trennung: Einheiten schieben sich sanft auseinander, statt
 * ineinander zu stehen. Jede Verschiebung wird als Bewegungssegment erfasst,
 * damit die Wiedergabe exakt zur Simulation passt.
 */
function shift(ctx: Ctx, c: Live, dx: number, dy: number) {
  if (dx === 0 && dy === 0) return;
  const fromX = c.pos.x;
  const fromY = c.pos.y;
  c.pos = {
    x: clamp(c.pos.x + dx, BATTLE_BOUNDS.x0, BATTLE_BOUNDS.x1),
    y: clamp(c.pos.y + dy, BATTLE_BOUNDS.y0, BATTLE_BOUNDS.y1),
  };
  if (Math.abs(c.pos.x - fromX) < 0.05 && Math.abs(c.pos.y - fromY) < 0.05) return;
  if (c.segment) {
    c.segment.t1 = ctx.time;
    c.segment.x1 = Math.round(c.pos.x);
    c.segment.y1 = Math.round(c.pos.y);
    return;
  }
  // Aufeinanderfolgende Schübe (alle 50 ms) bleiben ein durchgehendes
  // Segment; nach einer Pause beginnt ein neues. Der Start liegt jeweils am
  // Beginn des letzten Simulationsschritts, damit die Wiedergabe weich
  // interpoliert statt zu springen.
  const existing = c.pushSegment;
  if (existing && ctx.time - existing.t1 <= 120) {
    existing.t1 = ctx.time;
    existing.x1 = Math.round(c.pos.x);
    existing.y1 = Math.round(c.pos.y);
    return;
  }
  const segment: ArenaMove = {
    uid: c.uid,
    t0: Math.max(0, ctx.time - TICK_MS),
    t1: ctx.time,
    x0: Math.round(fromX),
    y0: Math.round(fromY),
    x1: Math.round(c.pos.x),
    y1: Math.round(c.pos.y),
    mode: 'shift',
  };
  ctx.moves.push(segment);
  c.pushSegment = segment;
}

function applySeparation(ctx: Ctx) {
  const units = ctx.combatants.filter((c) => c.hp > 0);
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i];
      const b = units[j];
      const dx = b.pos.x - a.pos.x;
      const dy = (b.pos.y - a.pos.y) * 1.5;
      const dist = Math.hypot(dx, dy) || 0.01;
      // Verbündete halten mehr Abstand (Sprites bleiben lesbar), Gegner dürfen nah heran.
      const min = a.isBoss || b.isBoss ? 104 : 80;
      if (dist >= min) continue;
      const push = Math.min(5, (min - dist) * 0.6);
      const nx = dx / dist;
      const ny = dy / dist;
      shift(ctx, a, -nx * push, (-ny * push) / 1.5);
      shift(ctx, b, nx * push, (ny * push) / 1.5);
    }
  }
}

/* ------------------------------ Ziele ------------------------------ */

function nearestEnemy(c: Live, enemies: Live[]): Live | null {
  let best: Live | null = null;
  let bestDist = Infinity;
  for (const e of enemies) {
    const d = distance(c.pos, e.pos);
    if (d < bestDist) {
      best = e;
      bestDist = d;
    }
  }
  return best;
}

function lowestHp(enemies: Live[]): Live | null {
  return (
    [...enemies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)[0] ?? null
  );
}

/**
 * Verbündeter, der gerade von einem Nahkämpfer bedrängt wird.
 * Tanks fangen solche Angreifer ab – Fernkampf auf Distanz lockt sie nicht weg.
 */
function pressuredAlly(c: Live, ctx: Ctx): Live | null {
  const allies = alive(ctx, c.side).filter((a) => a.uid !== c.uid);
  const enemies = alive(ctx, c.side === 'player' ? 'enemy' : 'player');
  let best: { ally: Live; threat: Live } | null = null;
  for (const ally of allies) {
    if (ally.profile.role !== 'ranged' && ally.profile.role !== 'support') continue;
    const threat = nearestEnemy(ally, enemies);
    if (!threat || threat.profile.role !== 'melee') continue;
    if (distance(ally.pos, threat.pos) > 150) continue;
    if (!best || ally.hp / ally.maxHp < best.ally.hp / best.ally.maxHp) best = { ally, threat };
  }
  return best?.threat ?? null;
}

/**
 * Zielauswahl. Klassenabhängig und positionsbasiert:
 * - Assassine: schwächste Einheit, bevorzugt die gegnerische Hinterlinie.
 * - Tank: nächster Gegner, weicht aber aus, um bedrohte Verbündete abzufangen.
 * - Fernkämpfer: nächster Gegner, damit Zauber tatsächlich treffen können.
 */
function pickTarget(c: Live, ctx: Ctx): Live | null {
  const enemies = alive(ctx, c.side === 'player' ? 'enemy' : 'player');
  if (!enemies.length) return null;
  const role = c.profile.role;
  if (role === 'assassin') {
    const backline = enemies.filter((e) => {
      const ownLine = c.pos.x;
      return Math.abs(e.pos.x - ownLine) > 260;
    });
    const pool = backline.length ? backline : enemies;
    return [...pool].sort(
      (a, b) => a.hp / a.maxHp - b.hp / b.maxHp || distance(c.pos, b.pos) - distance(c.pos, a.pos),
    )[0];
  }
  if (role === 'tank') {
    const threat = pressuredAlly(c, ctx);
    if (threat) return threat;
  }
  if (role === 'support') {
    return lowestHp(enemies);
  }
  return nearestEnemy(c, enemies);
}

function basicTarget(c: Live, ctx: Ctx): Live | null {
  return pickTarget(c, ctx);
}

/* --------------------------- Bewegung & KI --------------------------- */

/** Approaching-Punkt: Nahkämpfer laufen dicht heran, Fernkämpfer bleiben auf Wunschabstand. */
function approachPoint(c: Live, target: Live): Vec2 {
  const profile = c.profile;
  if (profile.role === 'assassin') {
    // Seitlich versetzt hinter das Ziel – die Front wird umgangen.
    const dir = normalize(target.pos, c.pos);
    const side = c.facing >= 0 ? 1 : -1;
    const flank = { x: -dir.y * side, y: dir.x * side };
    return {
      x: target.pos.x + dir.x * 34 + flank.x * 30,
      y: target.pos.y + dir.y * 34 + flank.y * 30,
    };
  }
  const dir = normalize(c.pos, target.pos); // vom Ziel weg
  const wanted = profile.role === 'ranged' || profile.role === 'support' ? profile.preferred : profile.range * 0.88;
  if (profile.role === 'ranged' || profile.role === 'support') {
    return { x: target.pos.x + dir.x * wanted, y: target.pos.y + dir.y * wanted };
  }
  // Nahkämpfer verteilen sich seitlich um das Ziel, statt exakt aufeinander zu stehen.
  const side = c.slot % 2 === 0 ? 1 : -1;
  const flank = { x: -dir.y * side, y: dir.x * side };
  return {
    x: target.pos.x + dir.x * wanted + flank.x * 26,
    y: target.pos.y + dir.y * wanted + flank.y * 26,
  };
}

/**
 * Bewegungsentscheidung. Wird nur getroffen, wenn die Einheit gerade nicht
 * läuft – dadurch laufen Figuren ruhig und reagieren trotzdem auf Änderungen.
 */
function decideMovement(ctx: Ctx, c: Live, target: Live | null) {
  if (c.hp <= 0 || hasStatus(c, 'stun')) return;
  if (!target) return;
  const dist = distance(c.pos, target.pos);
  const profile = c.profile;
  const enemySide = c.side === 'player' ? 'enemy' : 'player';
  const enemies = alive(ctx, enemySide);
  const nearest = nearestEnemy(c, enemies);
  const nearestDist = nearest ? distance(c.pos, nearest.pos) : Infinity;

  // Fernkämpfer weichen aus, wenn ein Nahkämpfer zu nah kommt.
  if ((profile.role === 'ranged' || profile.role === 'support') && nearest && nearestDist < profile.panic) {
    const away = normalize(c.pos, nearest.pos);
    const dest = {
      x: c.pos.x + away.x * 150,
      y: c.pos.y + away.y * 90,
    };
    if (ctx.time - c.lastDodgeAt > 1500) {
      c.lastDodgeAt = ctx.time;
      emit(
        ctx,
        {
          type: 'dodge',
          sourceUid: c.uid,
          sourceName: c.name,
          x: Math.round(c.pos.x),
          y: Math.round(c.pos.y),
          toX: Math.round(dest.x),
          toY: Math.round(dest.y),
          text: 'Ausweichen',
        },
        ctx.time - 120,
      );
    }
    startMove(ctx, c, dest, 'dodge');
    return;
  }

  if (dist > profile.range * 0.92) {
    const mode: ArenaMove['mode'] = profile.role === 'assassin' ? 'dash' : profile.role === 'ranged' || profile.role === 'support' ? 'walk' : 'run';
    startMove(ctx, c, approachPoint(c, target), mode);
    return;
  }

  if ((profile.role === 'ranged' || profile.role === 'support') && dist < profile.preferred * 0.62) {
    const away = normalize(c.pos, target.pos);
    startMove(ctx, c, { x: c.pos.x + away.x * 90, y: c.pos.y + away.y * 60 }, 'kite');
  }
}

/* --------------------------- Status & Heilung --------------------------- */

/** Begrenzt Statusstapel auf ihre Obergrenze, z. B. Markierung auf drei. */
function statusStackCount(currentStacks: number, addedStacks: number, maxStacks: number): number {
  return clamp(currentStacks + addedStacks, 1, maxStacks);
}

function applyStatus(
  ctx: Ctx,
  src: Live,
  target: Live,
  id: StatusId,
  duration: number,
  stacks = 1,
  abilityId?: string,
  mechanic?: CombatEvent['mechanic'],
) {
  if (target.hp <= 0) return;
  const def = STATUSES[id];
  let eventDuration = duration;
  if (id === 'stun') {
    // Das Fenster wird nur gelesen; erst ein angewendeter Stun schreibt es fort.
    const chain = ctx.time - target.lastStunAt > STUN_DR_WINDOW_MS ? 0 : target.stunChain;
    const effective = stunDurationWithDr(duration, chain);
    if (effective <= 0.05) {
      // Resists dürfen das Fenster nicht verlängern: Sonst hält eine zweite
      // Stun-Quelle die Kette mit erfolglosen Versuchen dauerhaft am Leben.
      ctx.log.push(`${target.name} widersteht der Betäubung.`);
      emit(ctx, {
        type: 'status',
        sourceUid: src.uid,
        sourceName: src.name,
        targetUid: target.uid,
        targetName: target.name,
        text: 'Betäubung resistent',
        duration: 0,
        abilityId,
        mechanic: 'stun-resist',
        x: Math.round(target.pos.x),
        y: Math.round(target.pos.y),
      });
      return;
    }
    // Nur ein tatsächlich angewendeter Stun startet das DR-Fenster neu.
    target.lastStunAt = ctx.time;
    target.stunChain = Math.min(STUN_DR_MAX_CHAIN, chain + 1);
    // Die Ereignisdauer ist die tatsächlich gewirkte Dauer; die UI zeigt damit
    // denselben Wert, den die Engine anwendet.
    eventDuration = effective;
  }
  let stackCount = stacks;
  if (id === 'poison') {
    const bonus = hook(src.classId, src.tier, 'poisonBonusStack');
    if (bonus) stackCount += bonus.value;
  }
  const power =
    def.dot != null
      ? Math.max(1, Math.round(effectiveAtk(src) * def.dot))
      : def.hot != null
        ? Math.round(target.maxHp * def.hot)
        : 0;
  const maxStacks = def.maxStacks ?? (def.dot ? 5 : 1);
  const existing = target.statuses.find((s) => s.id === id);
  let appliedStacks: number;
  if (existing) {
    existing.stacks = statusStackCount(existing.stacks, stackCount, maxStacks);
    existing.remaining = Math.max(existing.remaining, eventDuration);
    existing.power = Math.max(existing.power, power);
    appliedStacks = existing.stacks;
  } else {
    appliedStacks = statusStackCount(0, stackCount, maxStacks);
    target.statuses.push({
      id,
      remaining: eventDuration,
      stacks: appliedStacks,
      power,
      sourceName: src.name,
    });
  }
  emit(ctx, {
    type: 'status',
    sourceUid: src.uid,
    sourceName: src.name,
    targetUid: target.uid,
    targetName: target.name,
    statusId: id,
    stacks: appliedStacks,
    duration: eventDuration,
    abilityId,
    mechanic,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
    text: def.name,
  });
}

function heal(
  source: Live | null,
  target: Live,
  rawAmount: number,
  ctx: Ctx,
  label?: string,
  mechanic?: CombatEvent['mechanic'],
) {
  if (target.hp <= 0 || rawAmount <= 0) return;
  const amount = Math.round(rawAmount * receivedHealingMultiplier(target));
  target.hp = Math.min(target.maxHp, target.hp + amount);
  if (source) source.healingDone += amount;
  emit(ctx, {
    type: 'heal',
    sourceUid: source?.uid,
    sourceName: source?.name,
    targetUid: target.uid,
    targetName: target.name,
    amount,
    hpAfter: target.hp,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
    text: label ?? 'Heilung',
    mechanic,
  });
  if (source) {
    const cleanse = hook(source.classId, source.tier, 'cleanseOnHeal');
    if (cleanse) cleanseStatuses(target, cleanse.count);
  }
}

function addShield(source: Live, target: Live, amount: number, ctx: Ctx) {
  if (target.hp <= 0) return;
  const value = Math.max(1, Math.round(amount));
  target.shield += value;
  emit(ctx, {
    type: 'shield',
    sourceUid: source.uid,
    sourceName: source.name,
    targetUid: target.uid,
    targetName: target.name,
    amount: value,
    shieldAfter: target.shield,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
    text: 'Schild',
  });
}

/* ------------------------------ Schaden ------------------------------ */

function projectileKindFor(src: Live, element: CombatEvent['element']): ProjectileKind | null {
  return projectileFor(src.classId, element ?? 'physical', src.profile.projectile);
}

/** Hinrichtungsbonus: nur unterhalb der Schwelle, auf der Schwelle selbst nicht. */
export function executeBonusAt(hpRatio: number, threshold: number, bonus: number): number {
  return hpRatio < threshold ? bonus : 0;
}

function applyDamage(
  source: Live,
  target: Live,
  power: number,
  element: CombatEvent['element'],
  ctx: Ctx,
  opts: {
    isBasic?: boolean;
    noCrit?: boolean;
    abilityName?: string;
    abilityId?: string;
    executeBonus?: number;
    /** Zusätzlicher Schaden gegen ein Ziel mit bestimmtem Status. */
    bonusVs?: number;
    /** Zusätzlicher Schaden aus verbrauchten Statusstapeln. */
    detonateBonus?: number;
    /** Explizite Mechanik-Attribution am Ereignis. */
    mechanic?: CombatEvent['mechanic'];
  } = {},
): number {
  if (target.hp <= 0) return 0;

  // Ausweichen: Fernkämpfer weichen Nahkampfangriffen aus (positionsabhängig).
  if (opts.isBasic) {
    const meleeAttack = distance(source.pos, target.pos) < 140;
    if (meleeAttack && target.profile.dodge > 0 && ctx.rng.chance(target.profile.dodge)) {
      const away = normalize(target.pos, source.pos);
      if (!target.dest) startMove(ctx, target, { x: target.pos.x + away.x * 70, y: target.pos.y + away.y * 50 }, 'dodge');
      emit(
        ctx,
        {
          type: 'dodge',
          sourceUid: target.uid,
          sourceName: target.name,
          targetUid: source.uid,
          targetName: source.name,
          x: Math.round(target.pos.x),
          y: Math.round(target.pos.y),
          text: 'Ausgewichen',
        },
        ctx.time - 120,
      );
      return 0;
    }
  }

  let crit = !opts.noCrit && ctx.rng.chance(clamp(source.stats.crit, 0, 0.85));
  let powerMult = 1;

  // Blocken: Schildträger fangen einen Teil des Treffers ab.
  if (target.profile.block > 0 && ctx.rng.chance(target.profile.block)) {
    powerMult *= 0.55;
    crit = false;
    emit(
      ctx,
      {
        type: 'block',
        sourceUid: target.uid,
        sourceName: target.name,
        targetUid: source.uid,
        targetName: source.name,
        x: Math.round(target.pos.x),
        y: Math.round(target.pos.y),
        text: 'Block',
      },
      ctx.time - 100,
    );
  }

  let executeBonus = opts.executeBonus ?? 0;
  const executeMastery = hook(source.classId, source.tier, 'executeMastery');
  if (executeMastery) {
    executeBonus += executeBonusAt(target.hp / target.maxHp, executeMastery.threshold, executeMastery.value);
  }
  const effects = source.unitId ? ctx.equip.get(source.unitId) ?? [] : [];
  const itemExecute = effects.find((e) => e.kind === 'execute');
  if (itemExecute && itemExecute.kind === 'execute') {
    executeBonus += executeBonusAt(target.hp / target.maxHp, itemExecute.threshold, itemExecute.power);
  }

  const { amount } = rollDamage(
    { ...source.stats, atk: effectiveAtk(source) },
    { ...target.stats, def: effectiveDef(target) },
    power * powerMult,
    {
      attackerRow: source.row,
      defenderRow: target.row,
      vulnerable: hasStatus(target, 'vulnerable'),
      marked: target.statuses.find((s) => s.id === 'mark')?.stacks ?? 0,
      bossBonus: relicValue(ctx.relicIds, 'damageVsBoss'),
      isBoss: target.isBoss,
      crit,
      critDmg: source.stats.critDmg,
      executeBonus,
      bonusVs: opts.bonusVs,
      detonateBonus: opts.detonateBonus,
    },
    ctx.rng.next(),
  );

  let remaining = amount;
  const absorbed = Math.min(target.shield, remaining);
  if (absorbed > 0) {
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  target.hp = Math.max(0, target.hp - remaining);
  const dealt = absorbed + remaining;
  if (source.side === 'player') ctx.playerDamage += dealt;
  else ctx.enemyDamage += dealt;
  source.damageDealt += dealt;

  emit(ctx, {
    type: 'damage',
    sourceUid: source.uid,
    sourceName: source.name,
    targetUid: target.uid,
    targetName: target.name,
    amount: dealt,
    crit,
    element,
    hpAfter: target.hp,
    shieldAfter: target.shield,
    text: opts.abilityName,
    abilityId: opts.abilityId,
    mechanic: opts.mechanic,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
  });

  if (source.stats.lifesteal > 0 && dealt > 0) {
    heal(
      source,
      source,
      Math.max(1, Math.round(dealt * source.stats.lifesteal)),
      ctx,
      'Lebensraub',
      'lifesteal',
    );
  }

  if (crit) {
    const bleedHook = hook(source.classId, source.tier, 'critBleed');
    if (bleedHook) applyStatus(ctx, source, target, 'bleed', bleedHook.duration, 1);
  }

  for (const eff of effects) {
    if (eff.kind === 'burnOnHit' && ctx.rng.chance(eff.chance)) applyStatus(ctx, source, target, 'burn', eff.duration, 1);
    if (eff.kind === 'poisonOnHit' && ctx.rng.chance(eff.chance)) applyStatus(ctx, source, target, 'poison', eff.duration, 1);
  }

  if (opts.isBasic && target.hp > 0 && target.unitId) {
    const thorns = (ctx.equip.get(target.unitId) ?? []).find((e) => e.kind === 'thorns');
    if (thorns && thorns.kind === 'thorns' && source.hp > 0) {
      const reflect = Math.max(1, Math.round(source.stats.atk * thorns.power * 0.5));
      source.hp = Math.max(0, source.hp - reflect);
      emit(ctx, {
        type: 'damage',
        sourceUid: target.uid,
        sourceName: target.name,
        targetUid: source.uid,
        targetName: source.name,
        amount: reflect,
        hpAfter: source.hp,
        shieldAfter: source.shield,
        text: 'Dornen',
        x: Math.round(source.pos.x),
        y: Math.round(source.pos.y),
      });
      if (source.hp <= 0) handleDeath(source, ctx);
    }
  }

  if (target.hp <= 0) handleDeath(target, ctx);
  else checkBossPhase(target, ctx);
  return dealt;
}

/* ------------------------------ Tod & Phasen ------------------------------ */

function handleDeath(target: Live, ctx: Ctx) {
  if (target.hp > 0) return;
  stopMoving(target);
  emit(ctx, {
    type: 'death',
    targetUid: target.uid,
    targetName: target.name,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
    text: `${target.name} fällt.`,
  });
  ctx.log.push(`${target.name} fällt.`);
  // Seelenwacht/Seelenbindung: Der Beschwörer erhält für jeden besiegten
  // Gegner einen Schild. Der Wert ist ein Anteil seiner max. HP (0.04 = 4 %),
  // damit der Passive auch auf hohen Stufen relevant bleibt.
  if (target.side === 'enemy') {
    for (const ally of alive(ctx, 'player')) {
      const onKill = hook(ally.classId, ally.tier, 'shieldOnKill');
      if (onKill) addShield(ally, ally, ally.maxHp * onKill.value, ctx);
    }
  }
  if (target.side === 'player' && !ctx.reviveUsed) {
    const revive = relicValue(ctx.relicIds, 'reviveOnce');
    if (revive > 0) {
      ctx.reviveUsed = true;
      target.hp = Math.max(1, Math.round(target.maxHp * revive));
      target.statuses = [];
      emit(ctx, {
        type: 'revive',
        targetUid: target.uid,
        targetName: target.name,
        hpAfter: target.hp,
        x: Math.round(target.pos.x),
        y: Math.round(target.pos.y),
        text: `${target.name} wird vom Herz des Phönix zurückgeholt!`,
      });
      ctx.log.push(`${target.name} wird durch das Herz des Phönix wiederbelebt.`);
    }
  }
}

function checkBossPhase(target: Live, ctx: Ctx) {
  if (!target.isBoss || target.phase >= 2 || target.hp <= 0) return;
  if (target.hp > target.maxHp * 0.5) return;
  const def = target.enemyId ? ENEMIES[target.enemyId] : undefined;
  const phase = def?.phase2;
  if (!phase) return;
  target.phase = 2;
  target.buffs.push({ stat: 'atk', pct: phase.atkPct, remaining: 999 });
  target.buffs.push({ stat: 'speed', pct: phase.speedPct, remaining: 999 });
  for (const id of phase.abilityIds ?? []) {
    if (!target.abilityIds.includes(id)) {
      target.abilityIds.push(id);
      target.abilityCds[id] = 2;
    }
  }
  emit(ctx, {
    type: 'phase',
    targetUid: target.uid,
    targetName: target.name,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
    text: phase.shout,
  });
  ctx.log.push(`${target.name}: „${phase.shout}“`);
  if (phase.summon) {
    for (let i = 0; i < phase.summon.count; i++) spawnEnemy(ctx, phase.summon.enemyId, target.side, target.pos);
  }
}

/* ------------------------------ Beschwörung ------------------------------ */

function spawnEnemy(
  ctx: Ctx,
  enemyId: string,
  side: 'player' | 'enemy',
  near?: Vec2,
  summonScale = 1,
) {
  const def = ENEMIES[enemyId];
  if (!def) return;
  if (alive(ctx, side).length >= 8) return;
  const uid = `summon-${side}-${ctx.combatants.length}-${enemyId}`;
  const levelScale = enemyScale(ctx.advLevel, ctx.elite);
  // Beschworene Diener bleiben bewusst schwächer als die aufgestellten Gegner.
  const maxHp = Math.round(def.hp * levelScale.hp * 0.8);
  const frontCount = alive(ctx, side).filter((c) => c.row === 'front').length;
  const profile = enemyProfile(def.sprite, false);
  const base = near ?? { x: side === 'player' ? 300 : 700, y: 360 };
  const pos = {
    x: clamp(base.x + (side === 'player' ? -60 : 60) * (frontCount + 1) * 0.5, BATTLE_BOUNDS.x0, BATTLE_BOUNDS.x1),
    y: clamp(base.y + (frontCount % 2 === 0 ? 46 : -46), BATTLE_BOUNDS.y0, BATTLE_BOUNDS.y1),
  };
  const c: Live = {
    uid,
    side,
    name: def.name,
    enemyId: def.id,
    sprite: def.sprite,
    tier: 1,
    isBoss: false,
    row: def.row,
    slot: frontCount,
    stats: {
      hp: maxHp,
      atk: Math.round(def.atk * levelScale.atk * 0.75),
      def: Math.round(def.def * levelScale.def),
      speed: def.speed,
      crit: def.crit,
      critDmg: def.critDmg,
      lifesteal: 0,
      healPower: 0,
    },
    maxHp,
    hp: maxHp,
    shield: 0,
    statuses: [],
    abilityIds: [...def.abilityIds],
    abilityCds: Object.fromEntries(def.abilityIds.map((id) => [id, ABILITIES[id]?.cooldown ?? 5])),
    attackTimer: 0,
    attacksMade: 0,
    buffs: [],
    damageDealt: 0,
    healingDone: 0,
    phase: 1,
    scale: summonScale,
    pos,
    profile,
    facing: side === 'player' ? 1 : -1,
    dest: null,
    moveMode: 'walk',
    segment: null,
    pushSegment: null,
    targetUid: null,
    nextDecision: 0,
    lastBlockAt: 0,
    lastDodgeAt: 0,
    lastStunAt: 0,
    stunChain: 0,
  };
  ctx.combatants.push(c);
  ctx.tracks[uid] = [{ t: ctx.time, x: Math.round(pos.x), y: Math.round(pos.y), mode: null }];
  emit(ctx, {
    type: 'summon',
    targetUid: uid,
    targetName: def.name,
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    text: `${def.name} erscheint!`,
    snapshot: snapshot(c),
  });
}

/* ------------------------------ Fähigkeiten ------------------------------ */

function healingScale(ctx: Ctx): number {
  return Math.max(0, 1 + relicValue(ctx.relicIds, 'healingMult'));
}

/**
 * Ziele einer Fähigkeit – räumlich gefiltert, damit nichts durch Wände wirkt.
 * `enemyLowest` und `enemyHighestAtk` zielen bewusst ohne Reichweitenfilter.
 */
function targetsFor(kind: TargetKind, src: Live, ctx: Ctx): Live[] {
  const enemySide = src.side === 'player' ? 'enemy' : 'player';
  const enemies = alive(ctx, enemySide);
  const allies = alive(ctx, src.side);
  const front = enemies.filter((e) => e.row === 'front');
  const back = enemies.filter((e) => e.row === 'back');
  const byDistance = (list: Live[]) => [...list].sort((a, b) => distance(src.pos, a.pos) - distance(src.pos, b.pos));
  const lowest = [...enemies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
  const inReach = (e: Live) => distance(src.pos, e.pos) <= src.profile.range + 260;
  const randomMany = (n: number) => {
    const pool = [...enemies];
    const picked: Live[] = [];
    while (picked.length < n && pool.length) picked.push(pool.splice(ctx.rng.int(pool.length), 1)[0]);
    return picked;
  };
  switch (kind) {
    case 'enemyMelee': {
      const reachable = byDistance(front.filter(inReach));
      if (reachable.length) return [reachable[0]];
      const any = byDistance(enemies.filter(inReach));
      return any.length ? [any[0]] : [];
    }
    case 'enemyLowest':
      return lowest ? [lowest] : [];
    case 'enemyHighestAtk':
      return [...enemies].sort((a, b) => b.stats.atk - a.stats.atk).slice(0, 1);
    case 'enemyBackline': {
      const reachable = byDistance(back.filter(inReach));
      if (reachable.length) return [reachable[0]];
      const fallback = byDistance(enemies.filter(inReach));
      return fallback.length ? [fallback[0]] : [];
    }
    case 'enemyBacklineAll': {
      const reachable = byDistance(back.filter(inReach));
      if (reachable.length) return reachable;
      const fallback = byDistance(enemies.filter(inReach));
      return fallback.length ? [fallback[0]] : [];
    }
    case 'allEnemies':
      return byDistance(enemies.filter(inReach));
    case 'randomEnemies2':
      return randomMany(2);
    case 'randomEnemies3':
      return randomMany(3);
    case 'self':
      return [src];
    case 'allyLowest': {
      const lowestAlly = [...allies].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      return lowestAlly ? [lowestAlly] : [];
    }
    case 'allAllies': {
      const inRangeAllies = allies.filter((a) => distance(src.pos, a.pos) <= 420);
      return inRangeAllies.length ? inRangeAllies : allies;
    }
    default: {
      // Defekte Daten bleiben wirkungslos; der `never`-Check erzwingt, dass
      // ein neuer TargetKind-Fall oben ergänzt wird.
      const unhandled: never = kind;
      void unhandled;
      return [];
    }
  }
}

/**
 * Segen statt Zauber: nur Fähigkeiten, die ausschließlich Verbündete oder den
 * Wirker stärken. Beschwörungen (ohne Effekte) und Flüche auf Gegner sind
 * Zauber und bekommen eine Zauberformel, keine Heilaura.
 */
export function isSupportAbility(ability: AbilityDef): boolean {
  if (!ability.effects.length) return false;
  return ability.effects.every(
    (effect) =>
      effect.kind !== 'damage' &&
      (effect.target === 'self' || effect.target === 'allAllies' || effect.target === 'allyLowest'),
  );
}

/* ------------------------- Effekte einer Fähigkeit ------------------------- */

/**
 * Zieht die Lebenskosten einer Fähigkeit ab. Der Wirker behält mindestens
 * 1 HP; zurück kommen die nominelle Forderung und der tatsächlich gezahlte
 * Betrag (bei 1 HP 0). Die Logzeile schreibt der Aufrufer.
 */
export function payAbilityCost(
  unit: Pick<Combatant, 'hp' | 'maxHp'>,
  cost: number,
): { due: number; paid: number } {
  const due = Math.max(1, Math.round(unit.maxHp * cost));
  const before = unit.hp;
  unit.hp = Math.max(1, unit.hp - due);
  return { due, paid: before - unit.hp };
}

/**
 * Liest die Stapel für `detonate` vor dem Treffer. Der Bonus gilt nur für den
 * ersten Treffer; verbraucht werden die Stapel erst nach der Trefferserie.
 */
export function detonateBonusFor(
  target: Pick<Combatant, 'statuses'>,
  detonate: { status: StatusId; perStack: number },
): { stacks: number; bonus: number } {
  const stacks = statusStacks(target, detonate.status);
  return { stacks, bonus: stacks * detonate.perStack };
}

/** Lifesteal-Anteil eines Treffers: effektiver Angriff, nicht `healPower`. */
export function healPerTargetAmount(source: Combatant, healPerTarget: number): number {
  return effectiveAtk(source) * healPerTarget;
}

/**
 * Sprungziel von `chain`: kein bereits getroffenes Ziel, bevorzugt die
 * Hinterlinie und daraus das Ziel mit den wenigsten HP.
 */
export function chainTargetFor<T extends Pick<Combatant, 'side' | 'hp' | 'row'>>(
  sourceSide: Combatant['side'],
  targetKind: TargetKind,
  targets: T[],
  combatants: T[],
): T | undefined {
  const foeSide = sourceSide === 'player' ? 'enemy' : 'player';
  const pool = combatants.filter(
    (enemy) => enemy.side === foeSide && enemy.hp > 0 && !targets.includes(enemy),
  );
  // Bei Hinterlinien-Effekten springt die Seuche bevorzugt auf ein zweites
  // Hinterlinienziel, nicht auf eine zufällig schwache Beschwörung.
  const preferred =
    targetKind === 'enemyBackline' || targetKind === 'enemyBacklineAll'
      ? pool.filter((enemy) => enemy.row === 'back')
      : pool;
  return (preferred.length ? preferred : pool).sort((a, b) => a.hp - b.hp)[0];
}

type EffectHandler = (
  source: Live,
  target: Live,
  effect: AbilityEffect,
  ability: AbilityDef,
  ctx: Ctx,
) => void;

function applyDamageEffect(source: Live, target: Live, effect: AbilityEffect, ability: AbilityDef, ctx: Ctx) {
  const hits = effect.hits ?? 1;
  // `detonate` liest die Stapel vor dem Treffer, damit die Markierung noch in
  // den Schadenswurf zählt, und verbraucht sie danach.
  const detonate = effect.detonate;
  const detonateState = detonate ? detonateBonusFor(target, detonate) : null;
  for (let h = 0; h < hits; h++) {
    if (target.hp <= 0) break;
    applyDamage(source, target, effect.power ?? 1, effect.element ?? ability.element, ctx, {
      abilityName: ability.name,
      abilityId: ability.id,
      ...(effect.execute
        ? {
            executeBonus: executeBonusAt(
              target.hp / target.maxHp,
              effect.execute.threshold,
              effect.execute.bonus,
            ),
          }
        : {}),
      ...(effect.bonusVs && hasStatus(target, effect.bonusVs.status)
        ? { bonusVs: effect.bonusVs.bonus }
        : {}),
      // Die Stapel werden einmal verbraucht und verstärken den ersten Treffer;
      // weitere Treffer einer Salve erben den Bonus nicht.
      ...(detonate && detonateState && detonateState.stacks > 0 && h === 0
        ? { detonateBonus: detonateState.bonus, mechanic: 'detonate' as const }
        : {}),
    });
  }
  if (detonate && detonateState && detonateState.stacks > 0) {
    consumeStatusStacks(target, detonate.status);
  }
  if (effect.healPerTarget) {
    // Bewusst Lifesteal: Angriffsanteil je Ziel, nicht die Heilformel.
    // Regeln und Begründung: docs/combat-rules.md.
    heal(
      source,
      source,
      healPerTargetAmount(source, effect.healPerTarget),
      ctx,
      ability.name,
      'lifesteal',
    );
  }
}

function applyCleanseEffect(
  source: Live,
  target: Live,
  effect: AbilityEffect,
  _ability: AbilityDef,
  ctx: Ctx,
) {
  const removed = cleanseStatuses(target, effect.stacks ?? 1);
  if (!removed.length) return;
  emit(ctx, {
    type: 'status',
    sourceUid: source.uid,
    sourceName: source.name,
    targetUid: target.uid,
    targetName: target.name,
    removedStatuses: removed,
    text: 'Reinigung',
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
  });
}

function applyHealEffect(source: Live, target: Live, effect: AbilityEffect, ability: AbilityDef, ctx: Ctx) {
  const amount =
    effectiveAtk(source) * (effect.power ?? 1) * (1 + source.stats.healPower) * 1.1 * healingScale(ctx);
  heal(source, target, amount, ctx, ability.name);
}

function applyShieldEffect(
  source: Live,
  target: Live,
  effect: AbilityEffect,
  _ability: AbilityDef,
  ctx: Ctx,
) {
  addShield(source, target, effectiveAtk(source) * (effect.power ?? 1) * 0.9, ctx);
}

function applyStatusEffect(source: Live, target: Live, effect: AbilityEffect, ability: AbilityDef, ctx: Ctx) {
  if (!effect.status) return;
  applyStatus(ctx, source, target, effect.status, effect.duration ?? 4, effect.stacks ?? 1, ability.id);
}

function applyBuffEffect(
  source: Live,
  target: Live,
  effect: AbilityEffect,
  _ability: AbilityDef,
  ctx: Ctx,
) {
  if (!effect.buff) return;
  // Buffs wirken auf das gewählte Ziel (auch Verbündete), nicht pauschal
  // auf den Wirker.
  target.buffs.push({ stat: effect.buff, pct: effect.power ?? 0.2, remaining: effect.duration ?? 5 });
  emit(ctx, {
    type: 'status',
    sourceUid: source.uid,
    targetUid: target.uid,
    targetName: target.name,
    x: Math.round(target.pos.x),
    y: Math.round(target.pos.y),
    text: effect.buff === 'atk' ? 'Angriff erhöht' : effect.buff === 'def' ? 'Verteidigung erhöht' : 'Tempo erhöht',
  });
}

function applyChainEffect(
  source: Live,
  effect: AbilityEffect,
  targets: Live[],
  ability: AbilityDef,
  ctx: Ctx,
) {
  if (!effect.chain || !targets.length) return;
  const next = chainTargetFor(source.side, effect.target, targets, ctx.combatants);
  if (!next) return;
  applyDamage(source, next, (effect.power ?? 1) * effect.chain.power, effect.element ?? ability.element, ctx, {
    abilityName: ability.name,
    abilityId: ability.id,
    mechanic: 'chain',
  });
  for (const status of effect.chain.statuses ?? []) {
    applyStatus(ctx, source, next, status, effect.chain.duration ?? 5, 1, ability.id, 'chain');
  }
}

const EFFECT_HANDLERS: Record<AbilityEffect['kind'], EffectHandler> = {
  damage: applyDamageEffect,
  heal: applyHealEffect,
  shield: applyShieldEffect,
  status: applyStatusEffect,
  buff: applyBuffEffect,
  cleanse: applyCleanseEffect,
};

function castAbility(source: Live, ability: AbilityDef, ctx: Ctx) {
  const primary = ability.effects.length
    ? targetsFor(ability.effects[0]?.target ?? 'enemyMelee', source, ctx)[0]
    : null;
  const kind = ability.vfx?.projectile ?? projectileKindFor(source, ability.element);
  const travel = primary
    ? clamp(distance(source.pos, primary.pos) / 1.3, 140, 620)
    : 0;
  // Beschwörungen und Selbststärkungen dürfen kein Geschoss auf ein Ziel
  // schießen, das gar nicht getroffen wird.
  let showProjectile = false;
  if (primary && kind && primary.uid !== source.uid) {
    showProjectile = true;
    projectiles(ctx, source, primary, kind, ctx.time - travel, ctx.time, travel);
  }
  const ultimate = isUltimate(ability.id);
  emit(
    ctx,
    {
      type: 'ability',
      sourceUid: source.uid,
      sourceName: source.name,
      targetUid: primary?.uid,
      text: ability.name,
      abilityId: ability.id,
      element: ability.element,
      x: Math.round(source.pos.x),
      y: Math.round(source.pos.y),
      toX: primary ? Math.round(primary.pos.x) : undefined,
      toY: primary ? Math.round(primary.pos.y) : undefined,
      projectile: showProjectile && kind ? kind : undefined,
      travelMs: travel,
      ultimate: ultimate || undefined,
      support: isSupportAbility(ability) || undefined,
    },
    ctx.time - Math.min(ultimate ? 340 : 220, travel),
  );
  ctx.log.push(`${source.name} wirkt ${ability.name}.`);

  if (ability.cost) {
    // Blutopfer & Co. zahlen vor dem Effekt und können den Wirker nicht töten.
    // Geloggt wird nur der tatsächlich gezahlte Betrag; bei 1 HP ist er 0.
    const { paid } = payAbilityCost(source, ability.cost);
    if (paid > 0) ctx.log.push(`${source.name} zahlt ${paid} Leben für ${ability.name}.`);
  }

  for (const effect of ability.effects) {
    const targets = targetsFor(effect.target, source, ctx);
    for (const target of targets) {
      if (target.hp <= 0) continue;
      // Unbekannte Laufzeit-Kinds bleiben wie bisher wirkungslos.
      EFFECT_HANDLERS[effect.kind]?.(source, target, effect, ability, ctx);
    }
    if (effect.kind === 'damage') applyChainEffect(source, effect, targets, ability, ctx);
  }

  if (ability.summon) {
    for (let i = 0; i < ability.summon.count; i++) {
      spawnEnemy(ctx, ability.summon.enemyId, source.side, source.pos, ability.summon.scale ?? 1);
    }
  }
  for (const summon of ability.summons ?? []) {
    for (let i = 0; i < summon.count; i++) {
      spawnEnemy(ctx, summon.enemyId, source.side, source.pos, summon.scale ?? 1);
    }
  }

  const healHook = hook(source.classId, source.tier, 'healOnAbility');
  if (healHook) {
    for (const ally of alive(ctx, source.side)) heal(source, ally, ally.maxHp * healHook.value, ctx, 'Aura');
  }

  const echoHook = hook(source.classId, source.tier, 'abilityEcho');
  if (echoHook && ctx.rng.chance(echoHook.chance)) {
    const extra = targetsFor('randomEnemies2', source, ctx).find((t) => t.hp > 0);
    if (extra)
      applyDamage(source, extra, echoHook.factor, ability.element, ctx, {
        abilityName: ability.name,
        abilityId: ability.id,
      });
  }
}

function projectiles(
  ctx: Ctx,
  source: Live,
  target: Live,
  kind: ProjectileKind,
  t0: number,
  t1: number,
  travelMs: number,
) {
  ctx.projectiles.push({
    uid: `pr-${ctx.projectiles.length}`,
    kind,
    t0: Math.max(0, Math.round(t0)),
    t1: Math.round(t1),
    x0: Math.round(source.pos.x),
    y0: Math.round(source.pos.y - 42),
    x1: Math.round(target.pos.x),
    y1: Math.round(target.pos.y - 38),
    sourceUid: source.uid,
    targetUid: target.uid,
  });
  void travelMs;
}

function basicAttack(source: Live, target: Live, ctx: Ctx) {
  source.attacksMade += 1;
  // Jede Entwicklungsstufe hat ihren eigenen Grundangriff: Name, Element,
  // Trefferzahl, On-Hit-Effekt und Animation stecken in der Evolution.
  const basic = source.classId ? evolutionOf(source.classId, source.tier).basic : null;
  const basicId = source.classId ? `basic_${source.classId}_${source.tier}` : undefined;
  const dist = distance(source.pos, target.pos);
  const kind = basic?.vfx.projectile ?? projectileKindFor(source, basic?.element ?? 'physical');
  const travel = kind ? clamp(dist / 1.5, 120, 520) : 0;
  if (kind) projectiles(ctx, source, target, kind, ctx.time - travel, ctx.time, travel);
  emit(
    ctx,
    {
      type: 'attack',
      sourceUid: source.uid,
      sourceName: source.name,
      targetUid: target.uid,
      targetName: target.name,
      x: Math.round(source.pos.x),
      y: Math.round(source.pos.y),
      toX: Math.round(target.pos.x),
      toY: Math.round(target.pos.y),
      projectile: kind ?? undefined,
      travelMs: travel,
      abilityId: basicId,
      element: basic?.element,
      text: basic?.name ?? 'Angriff',
    },
    ctx.time - Math.min(180, travel),
  );
  source.facing = target.pos.x >= source.pos.x ? 1 : -1;

  let power = basic?.power ?? (source.classId === 'healer' ? 0.7 : 1.0);
  // Gegnerische Hinterreihe behält ihren zusätzlichen Druck; der zentrale
  // Reihenbonus aus damage.ts gilt für beide Seiten.
  if (source.side === 'enemy' && source.row === 'back') power = 1.1;
  const effects = source.unitId ? ctx.equip.get(source.unitId) ?? [] : [];
  const firstStrike = effects.find((e) => e.kind === 'firstStrike');
  if (firstStrike && firstStrike.kind === 'firstStrike' && source.attacksMade === 1) power *= 1 + firstStrike.power;

  const element = basic?.element ?? 'physical';
  let hits = basic?.hits ?? 1;
  while (hits > 0 && target.hp > 0) {
    applyDamage(source, target, power, element, ctx, {
      isBasic: true,
      abilityName: basic?.name,
      abilityId: basicId,
    });
    hits -= 1;
  }

  if (basic?.onHit && target.hp > 0 && ctx.rng.chance(basic.onHit.chance)) {
    applyStatus(ctx, source, target, basic.onHit.status, basic.onHit.duration, basic.onHit.stacks ?? 1, basicId);
  }

  if (basic?.secondary) {
    const others = alive(ctx, source.side === 'player' ? 'enemy' : 'player')
      .filter((c) => c.uid !== target.uid)
      .sort((a, b) => distance(source.pos, a.pos) - distance(source.pos, b.pos));
    if (others.length) {
      applyDamage(source, others[0], power * basic.secondary.power, element, ctx, {
        isBasic: true,
        abilityName: basic.name,
        abilityId: basicId,
      });
    }
  }

  const cleave = hook(source.classId, source.tier, 'cleaveChance');
  if (cleave && ctx.rng.chance(cleave.chance)) {
    const others = alive(ctx, source.side === 'player' ? 'enemy' : 'player').filter((c) => c.uid !== target.uid);
    if (others.length) applyDamage(source, others[ctx.rng.int(others.length)], power * cleave.factor, element, ctx);
  }

  const pierce = hook(source.classId, source.tier, 'pierceShot');
  if (pierce) {
    const others = alive(ctx, source.side === 'player' ? 'enemy' : 'player').filter(
      (c) => c.uid !== target.uid && c.row === target.row,
    );
    if (others.length) applyDamage(source, others[0], power * pierce.factor, element, ctx);
  }

  const everyThird = hook(source.classId, source.tier, 'attackEveryThird');
  if (everyThird && source.attacksMade % 3 === 0) {
    const others = alive(ctx, source.side === 'player' ? 'enemy' : 'player').filter((c) => c.uid !== target.uid);
    if (others.length) applyDamage(source, others[ctx.rng.int(others.length)], power * everyThird.factor, element, ctx);
  }

  const healThird = hook(source.classId, source.tier, 'healEveryThird');
  if (healThird && source.attacksMade % 3 === 0) {
    for (const ally of alive(ctx, source.side)) heal(source, ally, ally.maxHp * healThird.value, ctx, 'Lebenspfeile');
  }
}

/* ------------------------------ Tick-Helfer ------------------------------ */

function tickStatuses(ctx: Ctx) {
  for (const c of ctx.combatants) {
    if (c.hp <= 0) continue;
    for (const s of [...c.statuses]) {
      if (s.id === 'burn' || s.id === 'poison' || s.id === 'bleed') {
        const dmg = Math.max(1, Math.round(s.power * s.stacks));
        c.hp = Math.max(0, c.hp - dmg);
        if (c.side === 'enemy') ctx.playerDamage += dmg;
        else ctx.enemyDamage += dmg;
        emit(ctx, {
          type: 'damage',
          targetUid: c.uid,
          targetName: c.name,
          amount: dmg,
          element: s.id === 'burn' ? 'fire' : s.id === 'poison' ? 'nature' : 'physical',
          hpAfter: c.hp,
          shieldAfter: c.shield,
          statusId: s.id,
          text: STATUSES[s.id].name,
          x: Math.round(c.pos.x),
          y: Math.round(c.pos.y),
        });
        if (c.hp <= 0) {
          handleDeath(c, ctx);
          break;
        }
        checkBossPhase(c, ctx);
      } else if (s.id === 'regen') {
        heal(null, c, c.maxHp * 0.025, ctx, 'Regeneration');
      }
    }
  }
}

function decayStatuses(ctx: Ctx) {
  for (const c of ctx.combatants) {
    if (c.hp <= 0) continue;
    for (const s of [...c.statuses]) {
      s.remaining -= 1;
      if (s.remaining <= 0) c.statuses = c.statuses.filter((x) => x !== s);
    }
    for (const b of [...c.buffs]) {
      b.remaining -= 1;
      if (b.remaining <= 0) c.buffs = c.buffs.filter((x) => x !== b);
    }
  }
}

function buildEquipEffects(unit: UnitInstance): EquipEffect[] {
  const out: EquipEffect[] = [];
  for (const id of Object.values(unit.equipment)) {
    if (!id) continue;
    const item = ITEMS[id];
    if (item?.effects) out.push(...item.effects);
  }
  return out;
}

/* ------------------------------ Simulation ------------------------------ */

export function simulateCombat(input: CombatInput): CombatResult {
  eventOrder = 0;
  const rng = createRng(
    hashString(`combat-${input.seed}-${input.enemies.join('-')}-${input.players.map((p) => p.unit.id).join('-')}`),
  );
  const ctx: Ctx = {
    rng,
    time: 0,
    events: [],
    log: [],
    combatants: [],
    playerDamage: 0,
    enemyDamage: 0,
    reviveUsed: false,
    nextAutoSummon: new Map(),
    advLevel: input.advLevel,
    elite: input.elite,
    relicIds: input.relicIds,
    equip: new Map(),
    moves: [],
    tracks: {},
    projectiles: [],
  };

  const computed = input.players.map((p) => ({
    input: p,
    computed: computeUnit(p.unit, { relicIds: input.relicIds, team: input.team }),
  }));
  const teamShieldPct =
    Math.max(0, ...computed.map((c) => c.computed.teamShieldStart)) + relicValue(input.relicIds, 'startShield');

  const formation = resolveFormation(
    input.players.map((p) => ({ id: p.unit.id, classId: p.unit.classId })),
    input.formation,
  );

  computed.forEach(({ input: p, computed: cu }, index) => {
    ctx.equip.set(p.unit.id, buildEquipEffects(p.unit));
    const startHp = clamp(p.unit.hp > 0 ? Math.min(p.unit.hp, cu.maxHp) : Math.round(cu.maxHp * 0.3), 1, cu.maxHp);
    const pos = p.pos ?? formation[p.unit.id] ?? { x: 200, y: 340 };
    const profile = profileFor(p.unit.classId, p.unit.tier);
    const row = rowFromX(pos.x);
    const abilityIds = p.abilityIds ? [...p.abilityIds] : abilityIdsFor(p.unit.classId, p.unit.tier);
    // Ultimaten gestaffelt starten: fester Zeitpunkt je Platz in der Gruppe, damit
    // nicht alle Helden gleichzeitig feuern – aber nie später als die eigene Abklingzeit.
    const ultimateDelay = ULTIMATE_FIRST_DELAY + index * ULTIMATE_STAGGER;
    ctx.combatants.push({
      uid: `p-${p.unit.id}`,
      side: 'player',
      name: cu.evolution.name,
      classId: p.unit.classId,
      unitId: p.unit.id,
      sprite: null,
      tier: p.unit.tier,
      isBoss: false,
      row,
      slot: p.slot ?? index,
      stats: cu.stats,
      maxHp: cu.maxHp,
      hp: startHp,
      shield: Math.round(cu.maxHp * teamShieldPct),
      statuses: [],
      abilityIds,
      abilityCds: Object.fromEntries(
        abilityIds.map((id) => {
          const cooldown = ABILITIES[id]?.cooldown ?? 5;
          return [id, isUltimate(id) ? Math.min(cooldown, ultimateDelay) : cooldown * 0.6];
        }),
      ),
      attackTimer: 0,
      attacksMade: 0,
      buffs: [],
      damageDealt: 0,
      healingDone: 0,
      phase: 1,
      pos: { ...pos },
      profile,
      facing: 1,
      dest: null,
      moveMode: 'walk',
      segment: null,
      pushSegment: null,
      targetUid: null,
      nextDecision: 0,
      lastBlockAt: 0,
      lastDodgeAt: 0,
      lastStunAt: 0,
      stunChain: 0,
    });
  });

  const enemyCount = input.enemies.length;
  const eliteIndex = eliteIndexFor(input.elite, input.eliteIndex, enemyCount);
  input.enemies.forEach((id, idx) => {
    const def = ENEMIES[id];
    if (!def) return;
    const scale = enemyScale(input.advLevel, input.elite, !!def.boss);
    const maxHp = Math.round(def.hp * scale.hp);
    const profile = enemyProfile(def.sprite, !!def.boss);
    const pos = enemyStartPosition(idx, enemyCount, profile, !!def.boss);
    ctx.combatants.push({
      uid: `e-${idx}-${id}`,
      side: 'enemy',
      name: def.name,
      enemyId: def.id,
      sprite: def.sprite,
      tier: def.boss ? 3 : def.rarity === 'rare' ? 2 : 1,
      isBoss: !!def.boss,
      isElite: idx === eliteIndex && !def.boss,
      row: def.row,
      slot: idx,
      stats: {
        hp: maxHp,
        atk: Math.round(def.atk * scale.atk),
        def: Math.round(def.def * scale.def),
        speed: def.speed,
        crit: def.crit,
        critDmg: def.critDmg,
        lifesteal: 0,
        healPower: 0,
      },
      maxHp,
      hp: maxHp,
      shield: 0,
      statuses: input.enemyStatuses?.[idx]?.map((status) => ({ ...status })) ?? [],
      abilityIds: [...def.abilityIds],
      abilityCds: Object.fromEntries(
        def.abilityIds.map((abilityId) => [abilityId, (ABILITIES[abilityId]?.cooldown ?? 5) * 0.8]),
      ),
      attackTimer: 0,
      attacksMade: 0,
      buffs: [],
      damageDealt: 0,
      healingDone: 0,
      phase: 1,
      pos,
      profile,
      facing: -1,
      dest: null,
      moveMode: 'walk',
      segment: null,
      pushSegment: null,
      targetUid: null,
      nextDecision: 0,
      lastBlockAt: 0,
      lastDodgeAt: 0,
      lastStunAt: 0,
      stunChain: 0,
    });
  });

  const initialSnapshots = ctx.combatants.map(snapshot);
  recordTracks(ctx, 0);
  emit(ctx, { type: 'start', text: input.intro });

  let winner: 'player' | 'enemy' | null = null;
  let statusClock = 0;
  let elapsed = 0;

  while (elapsed < MAX_DURATION_MS) {
    elapsed += TICK_MS;
    ctx.time = elapsed;
    statusClock += TICK_MS;

    for (const c of ctx.combatants) {
      if (c.hp <= 0) continue;
      for (const id of c.abilityIds) {
        c.abilityCds[id] = Math.max(0, (c.abilityCds[id] ?? 0) - TICK_MS / 1000);
      }
    }

    if (statusClock >= 1000) {
      statusClock -= 1000;
      tickStatuses(ctx);
      decayStatuses(ctx);
    }

    if (alive(ctx, 'player').length === 0 || alive(ctx, 'enemy').length === 0) {
      winner = alive(ctx, 'player').length === 0 ? 'enemy' : 'player';
      break;
    }

    for (const c of ctx.combatants) {
      if (c.hp <= 0 || hasStatus(c, 'stun')) continue;

      advance(ctx, c, TICK_MS);

      if (hasStatus(c, 'shock') && rng.chance(0.15)) continue;

      const auto = hook(c.classId, c.tier, 'autoSummon');
      if (auto) {
        const next = ctx.nextAutoSummon.get(c.uid);
        if (next == null) ctx.nextAutoSummon.set(c.uid, elapsed + auto.seconds * 1000);
        else if (elapsed >= next) {
          spawnEnemy(ctx, auto.enemyId, c.side, c.pos, auto.scale ?? 1);
          ctx.nextAutoSummon.set(c.uid, elapsed + auto.seconds * 1000);
        }
      }

      // Ziel prüfen und ggf. neu wählen.
      let target = c.targetUid ? ctx.combatants.find((x) => x.uid === c.targetUid && x.hp > 0) ?? null : null;
      if (!target || (!inRange(c, target) && elapsed >= c.nextDecision)) {
        const picked = basicTarget(c, ctx);
        if (picked && picked.uid !== c.targetUid) c.targetUid = picked.uid;
        target = picked ?? target;
        c.nextDecision = elapsed + 450;
      }

      // Ziel in Reichweite: nicht weiter durch das Ziel hindurchlaufen.
      if (c.dest && target && inRange(c, target) && (c.moveMode === 'walk' || c.moveMode === 'run')) {
        stopMoving(c);
      }
      if (!c.dest && target) decideMovement(ctx, c, target);

      c.attackTimer += TICK_MS;
      const interval = 1000 / Math.max(0.2, effectiveSpeed(c));
      const ultimateReady = c.abilityIds.find((id) => isUltimate(id) && (c.abilityCds[id] ?? 0) <= 0);
      // Eine bereite Ultimate löst sofort aus, statt auf den nächsten Grundangriff zu warten –
      // so liegt die Auslösung planbar bei ihrer Startzeit und verteilt sich im Kampf.
      if (!ultimateReady && c.attackTimer < interval) continue;
      if (!target || !inRange(c, target)) continue;
      // Warten, bis die Bewegung abgeschlossen ist, damit Angriffe aus dem Stand kommen.
      if (c.dest && distance(c.pos, c.dest) > 24) continue;

      c.attackTimer = 0;
      stopMoving(c);
      c.facing = target.pos.x >= c.pos.x ? 1 : -1;

      const ready =
        ultimateReady ?? c.abilityIds.find((id) => (c.abilityCds[id] ?? 0) <= 0 && ABILITIES[id]);
      if (ready) {
        const ability = ABILITIES[ready];
        const reduction = hook(c.classId, c.tier, 'abilityCdReduction')?.value ?? 0;
        c.abilityCds[ready] = Math.max(1.5, ability.cooldown - reduction);
        if (c.profile.role === 'assassin' && distance(c.pos, target.pos) > 120) {
          // Schattenstoß: Assassine springt zum Ziel.
          startMove(ctx, c, { x: target.pos.x + (c.side === 'player' ? -40 : 40), y: target.pos.y }, 'dash');
        }
        castAbility(c, ability, ctx);
      } else {
        basicAttack(c, target, ctx);
      }

      if (alive(ctx, 'player').length === 0 || alive(ctx, 'enemy').length === 0) {
        winner = alive(ctx, 'player').length === 0 ? 'enemy' : 'player';
        break;
      }
    }
    // Trennung erst nach der Bewegung: So entstehen keine Schubsegmente, die
    // ein bereits laufendes Bewegungssegment zeitlich überlappen.
    if (!winner) applySeparation(ctx);
    recordTracks(ctx, elapsed);
    if (winner) break;
  }

  if (!winner) {
    const p = alive(ctx, 'player').reduce((sum, c) => sum + c.hp / c.maxHp, 0);
    const e = alive(ctx, 'enemy').reduce((sum, c) => sum + c.hp / c.maxHp, 0);
    winner = p >= e ? 'player' : 'enemy';
    ctx.log.push('Die Zeit läuft ab – die stabilere Gruppe gewinnt.');
  }

  const allSnapshots = [...initialSnapshots, ...ctx.combatants.slice(initialSnapshots.length).map(snapshot)];
  emit(ctx, { type: 'end', text: winner === 'player' ? 'Sieg!' : 'Niederlage…' });
  ctx.log.push(winner === 'player' ? 'Sieg! Die Legion steht.' : 'Niederlage. Die Legion fällt.');

  // Bewegung sauber abschließen, damit die Wiedergabe exakt endet.
  for (const c of ctx.combatants) {
    if (c.segment) {
      c.segment.t1 = Math.round(elapsed);
      c.segment.x1 = Math.round(c.pos.x);
      c.segment.y1 = Math.round(c.pos.y);
    }
  }

  const arena: ArenaTimeline = {
    width: ARENA_WIDTH,
    height: ARENA_HEIGHT,
    moves: ctx.moves,
    tracks: ctx.tracks,
    projectiles: ctx.projectiles,
  };

  return {
    winner,
    durationMs: elapsed,
    events: [...ctx.events]
      .sort((a, b) => a.event.t - b.event.t || a.order - b.order)
      .map((e) => e.event),
    combatants: allSnapshots,
    finalUnits: ctx.combatants.map((c) => ({ uid: c.uid, hp: c.hp, maxHp: c.maxHp, shield: c.shield })),
    playerDamage: ctx.playerDamage,
    enemyDamage: ctx.enemyDamage,
    log: ctx.log,
    arena,
  };
}

/** Anzeige-Reichweite einer Klasse (für Tooltip/Tooltips). */
export function rangeOfClass(classId: ClassId | undefined, tier = 1): number {
  return profileFor(classId, tier).range;
}
