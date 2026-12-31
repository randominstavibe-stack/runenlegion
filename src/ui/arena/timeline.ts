import type {
  ArenaMove,
  ArenaTrackPoint,
  ArenaProjectile,
  ClassId,
  CombatEvent,
  CombatResult,
  CombatantSnapshot,
  EnemySpriteKind,
  StatusId,
} from '../../game/types';
import { STATUSES } from '../../game/data/statuses';
import { VFX_SPECS, vfxFor } from '../../game/data/vfx';
import type { SpriteState } from './frameCounts';
import { unitDisplayHeight } from './unitVisuals';

/**
 * Wiedergabe der Arena-Simulation.
 *
 * `buildArenaView` liest ausschließlich die von der Engine erzeugten Daten
 * (Ereignisse, Bewegungssegmente, Projektile) und übersetzt sie in einen
 * Darstellungszustand für einen Zeitpunkt. Es gibt hier keine Kampfberechnung.
 */

/** Aktion einer Einheit – dieselben Zustände wie die Sprite-Frames. */
export type UnitAction = SpriteState;

interface CastRecord {
  id: string;
  name: string;
  at: number;
  element?: string;
  classId?: ClassId;
  tier: number;
  ultimate: boolean;
  /** Reale Zeit zwischen Wirken und Treffer in ms (min(Flugzeit, 220 bzw. 340)). */
  lead: number;
}

/** Vorlauf eines Zaubers bis zum Treffer; kürzere Flugbahnen treffen früher. */
const castLead = (ultimate: boolean, travelMs: number | undefined): number =>
  Math.min(ultimate ? 340 : 220, travelMs ?? (ultimate ? 340 : 220));

export interface ArenaUnitView {
  uid: string;
  name: string;
  side: 'player' | 'enemy';
  classId?: ClassId;
  enemyId?: string;
  sprite: EnemySpriteKind | null;
  tier: number;
  isBoss: boolean;
  isElite: boolean;
  /** Darstellungsgröße von Beschwörungen (1 = normale Gegnerhöhe). */
  scale?: number;
  /** 1 = normal, 2 = zweite Bossphase; bleibt bis zum Kampfende. */
  phase: number;
  maxHp: number;
  hp: number;
  shield: number;
  x: number;
  y: number;
  facing: 1 | -1;
  /** Zurückgelegter Weg in Arena-Pixeln (für fußgenaue Laufanimationen). */
  travel: number;
  alive: boolean;
  statuses: StatusId[];
  action: UnitAction;
  actionProgress: number;
  hitFlash: number;
  critFlash: boolean;
}

export interface ArenaText {
  id: string;
  x: number;
  y: number;
  amount: number;
  kind: 'damage' | 'crit' | 'heal' | 'shield';
  age: number;
  /** Anzeigehöhe des Ziels – hebt die Zahl über den Kopf, auch bei T4. */
  height: number;
}

export interface ArenaFx {
  id: string;
  kind:
    | 'cast'
    | 'blessing'
    | 'impact'
    | 'bless'
    | 'slash'
    | 'block'
    | 'dodge'
    | 'death'
    | 'spawn'
    | 'phase'
    | 'ultimate';
  x: number;
  y: number;
  toX?: number;
  toY?: number;
  element?: string;
  /** Klasse des Auslösers – Ultimaten und Hiebe werden je Klasse gezeichnet. */
  classId?: ClassId;
  /** Stufe des Auslösers – Grundangriffe und Fähigkeitsanimationen unterscheiden sich je Stufe. */
  tier?: number;
  /** Auslösende Fähigkeit bzw. Grundangriff – Schlüssel in `VFX_SPECS`. */
  abilityId?: string;
  /** Wirker des Effekts – dessen eigene Ultimate liegt hinter ihm. */
  sourceUid?: string;
  /** Großer Treffer (Ultimate) – kräftigere Einschlagspartikel. */
  strong?: boolean;
  /** Vorlauf zwischen Wirken und Treffer in ms; kürzere Flugbahnen treffen früher. */
  lead?: number;
  age: number;
}

export interface ArenaProjectileView extends ArenaProjectile {
  progress: number;
  x: number;
  y: number;
}

export interface ArenaView {
  units: ArenaUnitView[];
  projectiles: ArenaProjectileView[];
  texts: ArenaText[];
  fx: ArenaFx[];
  alivePlayers: number;
  aliveEnemies: number;
}

const ACTION_WINDOW = 460;
/** Ultimaten und Zauber laufen länger als ein Grundangriff. */
const ACTION_WINDOWS: Partial<Record<UnitAction, number>> = {
  attack: 460,
  cast: 620,
  ultimate: 820,
  hit: 300,
};
const TEXT_WINDOW = 1000;
/** Ruhezeit nach dem letzten Ereignis, bevor das Ergebnis erscheint. */
export const BASE_OUTRO_MS = 600;
/** Zuschlag, damit die letzte ultimate Bühne sichtbar ausklingt. */
export const OUTRO_STAGE_MARGIN_MS = 250;
/** Klassische Ultimate ohne eigene Bühne: so lange zeichnet sie der Renderer. */
export const LEGACY_ULT_MS = 1300;
/** Längster T3/T4-Einschlag (classFx/templates.ts, große Mehrfachvariante). */
export const IMPACT_FX_MAX_MS = 1120;

/**
 * Anzeigefenster für Effekte: Die längste Ultimate-Bühne aus den VFX-Daten
 * muss vollständig hineinpassen, sonst fehlt ihr letzter Teil.
 */
const LONGEST_STAGE_MS = Math.max(0, ...Object.values(VFX_SPECS).map((spec) => spec.stage?.duration ?? 0));
export const FX_WINDOW = Math.max(2000, LONGEST_STAGE_MS + OUTRO_STAGE_MARGIN_MS + 50);
/** Zuordnung Wirken→Einschlag bei Ultimaten, unabhängig vom Anzeigefenster. */
const CAST_MATCH_MS = 2000;

const outroCache = new WeakMap<CombatResult, number>();

/**
 * Nachlauf der Wiedergabe: Die letzte Ultimate-Bühne, eine klassische
 * Ultimate und der letzte Treffer-Einschlag laufen vollständig aus, bevor
 * das Ergebnis die Arena überdeckt.
 */
export function fightOutroMs(result: CombatResult | null | undefined): number {
  if (!result) return BASE_OUTRO_MS;
  const cached = outroCache.get(result);
  if (cached !== undefined) return cached;
  let outro = BASE_OUTRO_MS;
  for (const event of result.events) {
    if (event.type !== 'ability' && event.type !== 'attack' && event.type !== 'damage') continue;
    let tail = IMPACT_FX_MAX_MS;
    if (event.type === 'ability' && event.ultimate) {
      const stage = vfxFor(event.abilityId)?.stage;
      tail = stage ? stage.duration : LEGACY_ULT_MS;
    }
    outro = Math.max(outro, event.t + tail + OUTRO_STAGE_MARGIN_MS - result.durationMs);
  }
  const value = Math.round(outro);
  outroCache.set(result, value);
  return value;
}

interface MoveTrack {
  moves: ArenaMove[];
  /** prefix[i] = Weg vor Segment i; prefix[length] = Gesamtweg. */
  prefix: number[];
}

const moveTracks = new WeakMap<CombatResult, Map<string, MoveTrack>>();

/**
 * Bewegungssegmente je Einheit samt aufsummiertem Weg. Der Cache hängt am
 * Ergebnisobjekt, das während der gesamten Wiedergabe unverändert bleibt.
 */
function tracksFor(result: CombatResult): Map<string, MoveTrack> {
  const cached = moveTracks.get(result);
  if (cached) return cached;
  const map = new Map<string, MoveTrack>();
  for (const m of result.arena?.moves ?? []) {
    let track = map.get(m.uid);
    if (!track) {
      track = { moves: [], prefix: [0] };
      map.set(m.uid, track);
    }
    const previous = track.prefix[track.prefix.length - 1];
    track.moves.push(m);
    track.prefix.push(previous + Math.hypot(m.x1 - m.x0, m.y1 - m.y0));
  }
  moveTracks.set(result, map);
  return map;
}

interface PointTrack {
  points: ArenaTrackPoint[];
  /** prefix[i] = Weg bis Punkt i; prefix[length] = Gesamtweg. */
  prefix: number[];
}

const pointTracks = new WeakMap<CombatResult, Map<string, PointTrack>>();

function pointTracksFor(result: CombatResult): Map<string, PointTrack> {
  const cached = pointTracks.get(result);
  if (cached) return cached;
  const map = new Map<string, PointTrack>();
  for (const [uid, points] of Object.entries(result.arena?.tracks ?? {})) {
    if (!points.length) continue;
    const prefix = [0];
    let total = 0;
    for (let i = 1; i < points.length; i++) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      prefix.push(total);
    }
    map.set(uid, { points, prefix });
  }
  pointTracks.set(result, map);
  return map;
}

/**
 * Position aus den Proben: linear zwischen zwei Simulationsschritten. Weil
 * jede Einheit genau eine Spur besitzt, sind Sprünge durch überlappende
 * Segmente ausgeschlossen.
 */
function positionAtPoints(
  track: PointTrack | undefined,
  t: number,
): { x: number; y: number; moving: boolean; travel: number; mode: ArenaMove['mode'] | null } | null {
  if (!track || track.points.length === 0) return null;
  const pts = track.points;
  if (t <= pts[0].t) {
    return { x: pts[0].x, y: pts[0].y, moving: false, travel: 0, mode: null };
  }
  // Die Proben sind nach Zeit sortiert. Die erste Probe, deren Zeit t
  // erreicht oder überschreitet, wird per binärer Suche gefunden; bei langen
  // Kämpfen spart das den linearen Durchlauf pro Einheit und Frame.
  const lastIndex = pts.length - 1;
  if (lastIndex > 0 && t <= pts[lastIndex].t) {
    let lo = 1;
    let hi = lastIndex;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].t >= t) hi = mid;
      else lo = mid + 1;
    }
    const a = pts[lo - 1];
    const b = pts[lo];
    const span = Math.max(1, b.t - a.t);
    const p = Math.max(0, Math.min(1, (t - a.t) / span));
    // Die Probe am Anfang des Intervalls beschreibt den Zustand *vor* der
    // Bewegung; für die Animation zählt die Bewegung in diesem Intervall.
    const mode = a.mode ?? b.mode;
    return {
      x: a.x + (b.x - a.x) * p,
      y: a.y + (b.y - a.y) * p,
      moving: mode !== null,
      travel: track.prefix[lo - 1] + (track.prefix[lo] - track.prefix[lo - 1]) * p,
      mode,
    };
  }
  const last = pts[lastIndex];
  return {
    x: last.x,
    y: last.y,
    moving: false,
    travel: track.prefix[track.prefix.length - 1],
    mode: null,
  };
}

function positionAt(track: MoveTrack | undefined, t: number, fallbackX: number, fallbackY: number) {
  let x = fallbackX;
  let y = fallbackY;
  let moving = false;
  let travel = 0;
  if (!track) return { x, y, moving, travel };
  for (let i = 0; i < track.moves.length; i++) {
    const m = track.moves[i];
    if (m.t0 > t) break;
    if (t <= m.t1) {
      const span = Math.max(1, m.t1 - m.t0);
      const p = Math.max(0, Math.min(1, (t - m.t0) / span));
      x = m.x0 + (m.x1 - m.x0) * p;
      y = m.y0 + (m.y1 - m.y0) * p;
      travel = track.prefix[i] + (track.prefix[i + 1] - track.prefix[i]) * p;
      moving = p < 0.999;
    } else {
      x = m.x1;
      y = m.y1;
      travel = track.prefix[i + 1];
    }
  }
  return { x, y, moving, travel };
}

/** Nächster lebender Gegner; Tiefe schwächer gewichtet (die Reihe entscheidet). */
function nearestFoe(unit: ArenaUnitView, alive: ArenaUnitView[]): ArenaUnitView | null {
  let best = Infinity;
  let foe: ArenaUnitView | null = null;
  for (const o of alive) {
    if (o.side === unit.side) continue;
    const d = Math.hypot(o.x - unit.x, (o.y - unit.y) * 0.6);
    if (d < best) {
      best = d;
      foe = o;
    }
  }
  return foe;
}

interface StatusEntry {
  id: StatusId;
  until: number;
}

const spawnAtCache = new WeakMap<CombatResult, Map<string, number>>();

/** Beschwörungszeitpunkt je Einheit; einmal je Ergebnis ermittelt. */
function spawnAtFor(result: CombatResult): Map<string, number> {
  const cached = spawnAtCache.get(result);
  if (cached) return cached;
  const map = new Map<string, number>();
  for (const e of result.events) {
    if (e.type === 'summon' && e.targetUid) map.set(e.targetUid, e.t);
  }
  spawnAtCache.set(result, map);
  return map;
}

export function buildArenaView(result: CombatResult, time: number, eliteUid?: string): ArenaView {
  const tracks = tracksFor(result);
  const pointTracks = pointTracksFor(result);
  // Beschworene Einheiten erscheinen erst mit ihrer Beschwörung in der Arena.
  // Die Spur beginnt genau in diesem Simulationsschritt; für alte Spielstände
  // ohne Proben liefert das Beschwörungsereignis denselben Zeitpunkt.
  const spawnAt = spawnAtFor(result);
  const snapshots: CombatantSnapshot[] = result.combatants.filter((s) => {
    const born = spawnAt.get(s.uid);
    if (born != null && born > time) return false;
    const track = pointTracks.get(s.uid);
    return !track || track.points[0].t <= time;
  });
  const classById = new Map<string, ClassId>();
  const tierById = new Map<string, number>();
  const heightById = new Map<string, number>();
  // Phase 2 wird aus dem Ereignis abgeleitet und bleibt danach bestehen.
  const phaseById = new Map<string, number>();
  for (const s of snapshots) {
    if (s.classId) classById.set(s.uid, s.classId);
    tierById.set(s.uid, s.tier);
    heightById.set(s.uid, unitDisplayHeight(s));
    phaseById.set(s.uid, s.phase ?? 1);
  }

  const hp: Record<string, number> = {};
  const shield: Record<string, number> = {};
  const dead = new Set<string>();
  const statuses: Record<string, StatusEntry[]> = {};
  const lastAction: Record<string, { kind: UnitAction; at: number }> = {};
  const hitAt: Record<string, number> = {};
  const critAt: Record<string, boolean> = {};
  const lastTarget = new Map<string, string>();
  const recentCasts = new Map<string, CastRecord[]>();
  const impactSeen = new Set<string>();
  const blessSeen = new Set<string>();
  const texts: ArenaText[] = [];
  const fx: ArenaFx[] = [];
  let ended = false;

  for (const s of snapshots) {
    hp[s.uid] = s.maxHp;
    // Der Startschild steckt im initialen Snapshot. Beschworene Einheiten
    // haben nur einen End-Snapshot; bei ihnen beginnt der Schild bei 0 und
    // wird ausschließlich über Ereignisse fortgeschrieben.
    shield[s.uid] = spawnAt.has(s.uid) ? 0 : Math.max(0, s.shield ?? 0);
    statuses[s.uid] = [];
  }

  /**
   * Findet die Auslösung zu einem Treffer. Es können mehrere Zauber eines
   * Wirkers gleichzeitig unterwegs sein (z. B. Hieb, dann Bollwerk); deshalb
   * wird nicht nur der letzte Zauber, sondern die jüngste passende Auslösung
   * vor dem Treffer gesucht.
   */
  const findCast = (event: CombatEvent): CastRecord | undefined => {
    if (!event.sourceUid) return undefined;
    const list = recentCasts.get(event.sourceUid);
    if (!list) return undefined;
    for (let c = list.length - 1; c >= 0; c--) {
      const cast = list[c];
      if (cast.at > event.t) continue;
      const matches = event.abilityId ? cast.id === event.abilityId : event.text === cast.name;
      if (!matches) continue;
      if (event.t - cast.at <= (cast.ultimate ? CAST_MATCH_MS : 900)) return cast;
    }
    return undefined;
  };

  /** Einschlag am getroffenen Ziel, einmal pro Zauber und Ziel. */
  const addImpact = (event: CombatEvent, index: number, cast: CastRecord, prefix: 'i' | 'si') => {
    if (!event.sourceUid || !event.targetUid || event.x == null || event.y == null) return;
    const key = `${event.sourceUid}:${event.targetUid}:${cast.at}`;
    if (impactSeen.has(key)) return;
    impactSeen.add(key);
    fx.push({
      id: `${prefix}-${index}`,
      kind: 'impact',
      x: event.x,
      y: event.y,
      element: event.element ?? cast.element,
      classId: cast.classId,
      tier: cast.tier,
      abilityId: cast.id,
      sourceUid: event.sourceUid,
      strong: cast.ultimate || undefined,
      age: time - event.t,
    });
  };

  /** Kleines Segenszeichen am geheilten/geschützten Ziel (nur mit Quelle). */
  const addBless = (event: CombatEvent, index: number, slot: 'h' | 's', element: string) => {
    if (!event.amount || !event.sourceUid || event.x == null || event.y == null) return;
    const key = `${slot}:${event.targetUid}:${Math.round(event.t / 180)}`;
    if (blessSeen.has(key)) return;
    blessSeen.add(key);
    fx.push({
      id: `${slot === 'h' ? 'bh' : 'bs'}-${index}`,
      kind: 'bless',
      x: event.x,
      y: event.y,
      element,
      sourceUid: event.sourceUid,
      age: time - event.t,
    });
  };

  for (let i = 0; i < result.events.length; i++) {
    const e = result.events[i];
    if (e.t > time) break;

    if (e.type === 'attack' && e.sourceUid) {
      lastAction[e.sourceUid] = { kind: 'attack', at: e.t };
      // Nur Nahkampf: Fernkämpfer und Zauberer schießen ein Geschoss, ihr
      // Hieb darf keinen Klingenbogen am Bogenschützen erzeugen.
      if (!e.projectile) {
        fx.push({
          id: `a-${i}`,
          kind: 'slash',
          x: e.x ?? 0,
          y: e.y ?? 0,
          toX: e.toX,
          toY: e.toY,
          classId: classById.get(e.sourceUid),
          tier: tierById.get(e.sourceUid),
          abilityId: e.abilityId,
          element: e.element,
          age: time - e.t,
        });
      }
    }
    if ((e.type === 'attack' || e.type === 'ability') && e.sourceUid && e.targetUid) {
      lastTarget.set(e.sourceUid, e.targetUid);
    }
    if (e.type === 'ability' && e.sourceUid) {
      lastAction[e.sourceUid] = { kind: e.ultimate ? 'ultimate' : 'cast', at: e.t };
      const classId = classById.get(e.sourceUid);
      const lead = castLead(!!e.ultimate, e.travelMs);
      const cast: CastRecord = {
        id: e.abilityId ?? '',
        name: e.text ?? '',
        at: e.t,
        element: e.element,
        classId,
        tier: tierById.get(e.sourceUid) ?? 1,
        ultimate: !!e.ultimate,
        lead,
      };
      const casts = recentCasts.get(e.sourceUid) ?? [];
      casts.push(cast);
      if (casts.length > 8) casts.shift();
      recentCasts.set(e.sourceUid, casts);
      fx.push({
        id: `c-${i}`,
        kind: e.ultimate ? 'ultimate' : e.support ? 'blessing' : 'cast',
        x: e.x ?? 0,
        y: e.y ?? 0,
        toX: e.toX,
        toY: e.toY,
        element: e.element,
        classId,
        tier: tierById.get(e.sourceUid),
        abilityId: e.abilityId,
        sourceUid: e.sourceUid,
        lead,
        age: time - e.t,
      });
    }
    if (e.type === 'block' && e.sourceUid) {
      lastAction[e.sourceUid] = { kind: 'block', at: e.t };
      fx.push({ id: `b-${i}`, kind: 'block', x: e.x ?? 0, y: e.y ?? 0, age: time - e.t });
    }
    if (e.type === 'dodge' && e.sourceUid) {
      lastAction[e.sourceUid] = { kind: 'dodge', at: e.t };
      fx.push({
        id: `d-${i}`,
        kind: 'dodge',
        x: e.x ?? 0,
        y: e.y ?? 0,
        age: time - e.t,
      });
    }
    if (e.type === 'damage' && e.targetUid) {
      if (e.hpAfter != null) hp[e.targetUid] = e.hpAfter;
      if (e.shieldAfter != null) shield[e.targetUid] = e.shieldAfter;
      hitAt[e.targetUid] = e.t;
      critAt[e.targetUid] = !!e.crit;
      if (e.amount) {
        texts.push({
          id: `t-${i}`,
          x: e.x ?? 0,
          y: e.y ?? 0,
          amount: e.amount,
          kind: e.crit ? 'crit' : 'damage',
          age: time - e.t,
          height: heightById.get(e.targetUid) ?? 90,
        });
      }
      // Einschlag am getroffenen Ziel: Fähigkeiten und Ultimaten zeigen ihre
      // Wirkung dort, wo sie treffen – nicht als Explosion am Wirker.
      const cast = findCast(e);
      if (cast) addImpact(e, i, cast, 'i');
    }
    if (e.type === 'heal' && e.targetUid) {
      if (e.hpAfter != null) hp[e.targetUid] = e.hpAfter;
      if (e.amount) {
        texts.push({
          id: `h-${i}`,
          x: e.x ?? 0,
          y: e.y ?? 0,
          amount: e.amount,
          kind: 'heal',
          age: time - e.t,
          height: heightById.get(e.targetUid) ?? 90,
        });
        addBless(e, i, 'h', 'nature');
      }
    }
    if (e.type === 'shield' && e.targetUid) {
      if (e.shieldAfter != null) shield[e.targetUid] = e.shieldAfter;
      if (e.amount) {
        texts.push({
          id: `s-${i}`,
          x: e.x ?? 0,
          y: e.y ?? 0,
          amount: e.amount,
          kind: 'shield',
          age: time - e.t,
          height: heightById.get(e.targetUid) ?? 90,
        });
        addBless(e, i, 's', 'ice');
      }
    }
    if (e.type === 'status' && e.targetUid && (e.statusId || e.removedStatuses?.length)) {
      const list = statuses[e.targetUid] ?? (statuses[e.targetUid] = []);
      if (e.removedStatuses?.length) {
        for (const removed of e.removedStatuses) {
          const index = list.findIndex((entry) => entry.id === removed);
          if (index >= 0) list.splice(index, 1);
        }
      }
      if (e.statusId) {
        const until = e.t + (e.duration ?? 4) * 1000;
        const existing = list.find((entry) => entry.id === e.statusId);
        if (existing) existing.until = until;
        else list.push({ id: e.statusId, until });

        // Flüche und andere Debuffs schlagen sichtbar am Ziel ein (Schaden-
        // treffer haben an derselben Stelle bereits einen Einschlag).
        const cast = findCast(e);
        if (cast && STATUSES[e.statusId]?.debuff) addImpact(e, i, cast, 'si');
      }
    }
    if (e.type === 'death' && e.targetUid) {
      dead.add(e.targetUid);
      hp[e.targetUid] = 0;
      // Die Simulation räumt beim Tod alle Zustände; die Wiedergabe muss
      // denselben Zustand halten, sonst lebt ein Tint nach dem Revive weiter.
      statuses[e.targetUid] = [];
      lastAction[e.targetUid] = { kind: 'death', at: e.t };
      fx.push({ id: `x-${i}`, kind: 'death', x: e.x ?? 0, y: e.y ?? 0, age: time - e.t });
    }
    if (e.type === 'revive' && e.targetUid) {
      dead.delete(e.targetUid);
      statuses[e.targetUid] = [];
      if (e.hpAfter != null) hp[e.targetUid] = e.hpAfter;
    }
    if (e.type === 'phase') {
      if (e.targetUid) phaseById.set(e.targetUid, 2);
      fx.push({ id: `p-${i}`, kind: 'phase', x: e.x ?? 0, y: e.y ?? 0, age: time - e.t });
    }
    if (e.type === 'summon') {
      fx.push({ id: `su-${i}`, kind: 'spawn', x: e.x ?? 0, y: e.y ?? 0, age: time - e.t });
    }
    if (e.type === 'end') ended = true;
  }

  for (const uid of Object.keys(statuses)) {
    statuses[uid] = statuses[uid].filter((s) => s.until > time);
  }

  const units: ArenaUnitView[] = snapshots.map((s) => {
    const track = tracks.get(s.uid);
    const moves = track?.moves ?? [];
    const sampled = positionAtPoints(pointTracks.get(s.uid), time);
    const pos = sampled ?? positionAt(track, time, s.x ?? 0, s.y ?? 0);
    const isDead = dead.has(s.uid);
    const action = lastAction[s.uid];
    let kind: UnitAction = 'idle';
    let progress = 0;
    const hitAge = hitAt[s.uid] == null ? Number.POSITIVE_INFINITY : time - hitAt[s.uid];
    if (isDead) {
      kind = 'death';
      progress = action ? Math.min(1, (time - action.at) / 620) : 1;
    } else if (hitAge >= 0 && hitAge <= (ACTION_WINDOWS.hit ?? 300)) {
      // Ein Treffer unterbricht die laufende Pose kurz; danach läuft die
      // ursprüngliche Aktion weiter, sofern ihr Zeitfenster noch offen ist.
      kind = 'hit';
      progress = Math.min(1, hitAge / (ACTION_WINDOWS.hit ?? 300));
    } else if (action && time - action.at <= (ACTION_WINDOWS[action.kind] ?? ACTION_WINDOW)) {
      kind = action.kind;
      progress = Math.min(1, (time - action.at) / (ACTION_WINDOWS[action.kind] ?? ACTION_WINDOW));
    } else if (pos.moving) {
      const mode = sampled ? sampled.mode : moves.find((m) => m.t0 <= time && time <= m.t1)?.mode;
      if (mode === 'shift') {
        // reines Auseinanderschieben: keine Laufanimation
        kind = 'idle';
        progress = 0;
      } else {
        kind = mode === 'run' || mode === 'dash' ? 'run' : 'walk';
        progress = (time % 900) / 900;
      }
    }
    if (ended && !isDead && result.winner === s.side) {
      kind = 'victory';
      progress = Math.min(1, (time % 1600) / 1600);
    }
    const flashAt = hitAt[s.uid];
    return {
      uid: s.uid,
      name: s.name,
      side: s.side,
      classId: s.classId,
      enemyId: s.enemyId,
      sprite: s.sprite,
      tier: s.tier,
      isBoss: s.isBoss,
      isElite: !!s.isElite || (!s.isBoss && s.uid === eliteUid),
      scale: s.scale,
      phase: phaseById.get(s.uid) ?? 1,
      maxHp: s.maxHp,
      hp: Math.max(0, hp[s.uid] ?? s.maxHp),
      shield: Math.max(0, shield[s.uid] ?? 0),
      x: pos.x,
      y: pos.y,
      facing: s.side === 'player' ? 1 : -1,
      travel: pos.travel,
      alive: !isDead,
      statuses: (statuses[s.uid] ?? []).map((x) => x.id),
      action: kind,
      actionProgress: progress,
      hitFlash: flashAt != null && time - flashAt < 260 ? 1 - (time - flashAt) / 260 : 0,
      critFlash: !!critAt[s.uid] && flashAt != null && time - flashAt < 400,
    };
  });

  // Blickrichtung: Das zuletzt angegriffene Ziel (stabil, kein Flackern),
  // sonst der nächste lebende Gegner. Früher setzte jedes Bewegungssegment die
  // Richtung – Heiler und Berserker standen dadurch mit dem Rücken zum Gegner.
  const aliveUnits = units.filter((u) => u.alive);
  const byUid = new Map(units.map((u) => [u.uid, u]));
  for (const u of aliveUnits) {
    const marked = byUid.get(lastTarget.get(u.uid) ?? '');
    const foe = marked && marked.alive && marked.side !== u.side ? marked : nearestFoe(u, aliveUnits);
    // Bei fast gleicher Höhe bleibt die Grundrichtung der Seite erhalten.
    if (foe && Math.abs(foe.x - u.x) > 5) u.facing = foe.x > u.x ? 1 : -1;
  }

  const projectiles: ArenaProjectileView[] = [];
  for (const p of result.arena?.projectiles ?? []) {
    if (time < p.t0 || time > p.t1) continue;
    const span = Math.max(1, p.t1 - p.t0);
    const progress = Math.max(0, Math.min(1, (time - p.t0) / span));
    projectiles.push({
      ...p,
      progress,
      x: p.x0 + (p.x1 - p.x0) * progress,
      y: p.y0 + (p.y1 - p.y0) * progress - Math.sin(progress * Math.PI) * 26,
    });
  }

  return {
    units,
    projectiles,
    texts: texts.filter((t) => t.age < TEXT_WINDOW),
    fx: fx.filter((f) => f.age < FX_WINDOW),
    alivePlayers: units.filter((u) => u.side === 'player' && u.alive).length,
    aliveEnemies: units.filter((u) => u.side === 'enemy' && u.alive).length,
  };
}

/**
 * Seite je Einheit aus Kämpfern und Beschwörungs-Snapshots. Eine Quelle für
 * Live-Summen und Einheiten-Auswertung, damit beide nicht auseinanderlaufen.
 */
function sideMap(result: CombatResult): Map<string, 'player' | 'enemy'> {
  const sides = new Map<string, 'player' | 'enemy'>();
  for (const c of result.combatants) sides.set(c.uid, c.side);
  for (const e of result.events) {
    if (e.snapshot) sides.set(e.snapshot.uid, e.snapshot.side);
    if (e.type === 'summon' && e.targetUid && e.snapshot) sides.set(e.targetUid, e.snapshot.side);
  }
  return sides;
}

function sideOf(sides: Map<string, 'player' | 'enemy'>, uid: string | undefined): 'player' | 'enemy' | undefined {
  if (!uid) return undefined;
  return sides.get(uid) ?? (uid.startsWith('p-') || uid.startsWith('summon-player') ? 'player' : 'enemy');
}

export function runningTotals(result: CombatResult, time: number): { dealt: number; taken: number } {
  const sides = sideMap(result);
  let dealt = 0;
  let taken = 0;
  for (const e of result.events) {
    if (e.t > time) break;
    if (e.type !== 'damage' || !e.amount) continue;
    if (e.sourceUid) {
      if (sideOf(sides, e.sourceUid) === 'player') dealt += e.amount;
    } else if (sideOf(sides, e.targetUid) !== 'player') {
      // Schaden ohne Quelle (Brand, Gift, Blutung) zählt für die Gegenseite
      // des Ziels – genau wie `playerDamage`/`enemyDamage` in der Simulation.
      dealt += e.amount;
    }
    if (sideOf(sides, e.targetUid) === 'player') taken += e.amount;
  }
  return { dealt, taken };
}

export interface UnitTotals {
  uid: string;
  name: string;
  side: 'player' | 'enemy';
  isBoss: boolean;
  /** Ausgeteilter Schaden */
  dealt: number;
  /** Erlittener Schaden */
  taken: number;
  /** An Verbündete (und sich selbst) verteilte Heilung */
  healed: number;
  /** Empfangene Heilung */
  received: number;
}

/**
 * Schaden und Heilung je Einheit bis zum Wiedergabezeitpunkt.
 *
 * Dieselbe Quelle wie `runningTotals`, nur aufgeschlüsselt: Die Werte laufen
 * mit der Wiedergabe mit und sind nach dem Kampf vollständig. Einheiten, die
 * erst per Beschwörung erscheinen, tauchen mit ihrem ersten Ereignis auf.
 */
export function unitTotalsUntil(result: CombatResult, time: number): UnitTotals[] {
  const byUid = new Map<string, UnitTotals>();
  const sides = sideMap(result);

  const ensure = (
    uid: string,
    name: string | undefined,
    side: 'player' | 'enemy',
    isBoss: boolean,
  ): UnitTotals => {
    let entry = byUid.get(uid);
    if (!entry) {
      entry = { uid, name: name ?? uid, side, isBoss, dealt: 0, taken: 0, healed: 0, received: 0 };
      byUid.set(uid, entry);
    } else if (name && entry.name === entry.uid) {
      entry.name = name;
    }
    return entry;
  };

  const other = (side: 'player' | 'enemy') =>
    ensure(`other-${side}`, 'Sonstige Quellen', side, false);

  for (const c of result.combatants) ensure(c.uid, c.name, c.side, c.isBoss);

  for (const e of result.events) {
    if (e.t > time) break;
    if (!e.amount) continue;
    if (e.type === 'damage') {
      if (e.sourceUid) {
        ensure(e.sourceUid, e.sourceName, sideOf(sides, e.sourceUid) ?? 'enemy', false).dealt += e.amount;
      } else {
        // Effekte ohne Quelldaten (z. B. Brand) laufen gegen das Ziel.
        other(sideOf(sides, e.targetUid) === 'player' ? 'enemy' : 'player').dealt += e.amount;
      }
      if (e.targetUid) {
        ensure(e.targetUid, e.targetName, sideOf(sides, e.targetUid) ?? 'enemy', false).taken += e.amount;
      }
    } else if (e.type === 'heal') {
      if (e.sourceUid) {
        ensure(e.sourceUid, e.sourceName, sideOf(sides, e.sourceUid) ?? 'enemy', false).healed += e.amount;
      } else if (e.targetUid) {
        other(sideOf(sides, e.targetUid) ?? 'enemy').healed += e.amount;
      }
      if (e.targetUid) {
        ensure(e.targetUid, e.targetName, sideOf(sides, e.targetUid) ?? 'enemy', false).received += e.amount;
      }
    }
  }

  return [...byUid.values()].sort((a, b) => {
    if (a.side !== b.side) return a.side === 'player' ? -1 : 1;
    const aOther = a.uid.startsWith('other-') ? 1 : 0;
    const bOther = b.uid.startsWith('other-') ? 1 : 0;
    if (aOther !== bOther) return aOther - bOther;
    return b.dealt + b.healed - (a.dealt + a.healed);
  });
}

/**
 * Kampfprotokoll bis zum aktuellen Wiedergabezeitpunkt.
 * Verhindert, dass die Ereignisliste den Ausgang des Kampfes vorwegnimmt.
 */
export function logLinesUntil(result: CombatResult, time: number, limit = 14): string[] {
  const lines: string[] = [];
  for (const e of result.events) {
    if (e.t > time) break;
    if (e.type === 'ability' && e.sourceName) lines.push(`${e.sourceName} wirkt ${e.text}.`);
    else if (e.type === 'death' && e.targetName) lines.push(`${e.targetName} fällt.`);
    else if (e.type === 'phase' && e.targetName) lines.push(`${e.targetName}: „${e.text}“`);
    else if (e.type === 'revive' && e.targetName) lines.push(`${e.targetName} wird wiederbelebt!`);
    else if (e.type === 'summon' && e.targetName) lines.push(`${e.targetName} erscheint!`);
    else if (e.type === 'end') lines.push(e.text ?? 'Kampf beendet.');
    else if (
      e.type === 'damage' &&
      (e.mechanic === 'detonate' || e.mechanic === 'chain') &&
      e.targetName
    ) {
      lines.push(`${e.mechanic === 'detonate' ? 'Detonation' : 'Kette'}: ${e.amount} an ${e.targetName}.`);
    } else if (e.type === 'heal' && e.mechanic === 'lifesteal' && e.sourceName) {
      lines.push(`${e.sourceName} saugt ${e.amount} Leben.`);
    } else if (e.type === 'status' && e.mechanic === 'stun-resist' && e.targetName) {
      lines.push(`${e.targetName} widersteht der Betäubung.`);
    } else if (e.type === 'damage' && e.crit && e.targetName) {
      lines.push(`Kritischer Treffer: ${e.amount} an ${e.targetName}.`);
    }
  }
  return lines.slice(-limit);
}

