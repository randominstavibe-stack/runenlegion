import { ABILITIES } from '../data/abilities';
import { CLASSES, CORE_CLASSES, SUPPORT_CLASSES, classMatches, evolutionOf } from '../data/classes';
import { ENEMIES, EVENTS, REGIONS, REGION_MAP } from '../data/enemies';
import { ITEMS } from '../data/items';
import { CORE_LIST, IMPRINT_LIST, IMPRINTS, RELIC_LIST, RELICS } from '../data/relics';
import type {
  ClassId,
  CombatResult,
  EquipSlot,
  EventChoice,
  Formation,
  MapNode,
  NodeType,
  RegionMap,
  RewardOffer,
  Row,
  RunState,
  SpinRecord,
  TeamSlot,
  UnitInstance,
} from '../types';
import { EQUIP_SLOTS, RARITY, rarityRank } from '../types';
import { createRng, hashString, type Rng } from '../rng';
import { generateRegionMap } from './map';
import { buildEncounter } from './encounters';
import { chestRarity, createUnit, makeRewards, makeShopOffers } from './rewards';
import { applyAbsorb, grantXp, previewAbsorb, tierFromAbsorbPoints, MAX_IMPRINTS } from './progression';
import { computeSynergies, computeUnit, relicValue } from './stats';
import { resolveSpin, spinCost, type SpinOutcome } from './slot';
import { addImprint, equipItem, sellItem, unequipItem } from './items';
import { simulateCombat, ULTIMATE_FIRST_DELAY, ULTIMATE_STAGGER, type CombatInput, type CombatUnitInput } from './combat';
import { ultimateFor } from '../data/ultimates';
import { defaultFormation, moveUnit, PLAYER_ZONE, resolveFormation, rowFromX, type FormationUnit } from './arena';

/**
 * Run-Zustandsmaschine. Alle Funktionen mutieren den übergebenen Run und sind
 * vollständig deterministisch (Zufall ausschließlich über `run.rng`).
 */

export const MAX_TEAM_SLOTS = 6;
export const FRONT_SLOTS = 3;
export const STARTING_GOLD = 70;
export const RELIC_SLOTS = 3;
export const CORE_SLOTS = 2;

function withRng<T>(run: RunState, fn: (rng: Rng) => T): T {
  const rng = createRng(run.rng);
  const result = fn(rng);
  run.rng = rng.state;
  return result;
}

function clearInactiveTeamSlots(team: (TeamSlot | null)[], teamSize: number): void {
  for (let i = teamSize; i < team.length; i++) team[i] = null;
}

export function teamUnits(run: RunState): UnitInstance[] {
  return run.team
    .slice(0, run.teamSize)
    .filter((slot): slot is NonNullable<typeof slot> => !!slot)
    .map((slot) => run.roster.find((u) => u.id === slot.unitId))
    .filter((u): u is UnitInstance => !!u);
}

export function maxHpOf(run: RunState, unit: UnitInstance): number {
  return computeUnit(unit, { relicIds: run.relicIds, team: teamUnits(run) }).maxHp;
}

export function currentHp(run: RunState, unit: UnitInstance): number {
  const max = maxHpOf(run, unit);
  if (unit.hp > max || unit.hp <= 0) return unit.hp <= 0 ? Math.round(max * 0.3) : max;
  return Math.min(unit.hp, max);
}

export function syncHp(run: RunState, unit: UnitInstance): void {
  const max = maxHpOf(run, unit);
  if (unit.hp > max || unit.hp <= 0) unit.hp = unit.hp <= 0 ? Math.round(max * 0.3) : max;
}

export function healAll(run: RunState, fraction: number): void {
  for (const u of run.roster) {
    const max = maxHpOf(run, u);
    const base = u.hp <= 0 ? 0 : u.hp;
    u.hp = Math.min(max, Math.max(1, Math.round(base + max * fraction)));
  }
}

function startingPosition(row: 'front' | 'back'): number {
  return row === 'front' ? 0 : FRONT_SLOTS;
}

export function placeUnit(run: RunState, unit: UnitInstance): 'team' | 'reserve' {
  const existing = run.team.findIndex((s) => s?.unitId === unit.id);
  if (existing >= 0) return 'team';
  const row = CLASSES[unit.classId].row;
  const preferred = row === 'front' ? [0, 1, 2] : [FRONT_SLOTS, FRONT_SLOTS + 1, FRONT_SLOTS + 2];
  for (const idx of preferred) {
    if (idx < run.teamSize && !run.team[idx]) {
      run.team[idx] = { unitId: unit.id };
      return 'team';
    }
  }
  for (let i = 0; i < run.teamSize; i++) {
    if (!run.team[i]) {
      run.team[i] = { unitId: unit.id };
      return 'team';
    }
  }
  return 'reserve';
}

export function addUnit(run: RunState, unit: UnitInstance): 'team' | 'reserve' {
  run.roster.push(unit);
  unit.hp = maxHpOf(run, unit);
  return placeUnit(run, unit);
}

export type SlotChangeMode = 'assign' | 'move' | 'swap' | 'replace' | 'remove' | 'noop';

export interface SlotChangePlan {
  ok: boolean;
  changed: boolean;
  message: string;
  mode: SlotChangeMode;
  team: (TeamSlot | null)[];
  formation: Formation;
  slotIndex: number;
  unitId: string | null;
  /** Bisheriger Besetzer des Zielplatzes, falls vorhanden. */
  displacedUnitId: string | null;
  /** Platz, von dem die aktive Einheit kommt (nur move/swap). */
  fromSlotIndex: number | null;
}

function activeUnitIds(team: (TeamSlot | null)[], teamSize: number): string[] {
  return team.slice(0, teamSize).filter((s): s is TeamSlot => !!s).map((s) => s.unitId);
}

function activeFormationUnits(run: RunState, team: (TeamSlot | null)[], teamSize: number): FormationUnit[] {
  const ids = new Set(activeUnitIds(team, teamSize));
  return run.roster
    .filter((u) => ids.has(u.id))
    .map((u) => ({ id: u.id, classId: u.classId }));
}

function cloneTeam(team: (TeamSlot | null)[]): (TeamSlot | null)[] {
  return team.map((slot) => (slot ? { ...slot } : null));
}

/**
 * Plant eine Platzänderung, ohne den Run zu verändern. Vorschau (#3) und
 * Commit (#2) verwenden exakt denselben Plan, damit Anzeige und Ergebnis
 * nicht auseinanderlaufen können.
 */
export function planSlotChange(
  run: RunState,
  index: number,
  unitId: string | null,
): SlotChangePlan {
  if (index < 0 || index >= run.teamSize) {
    return {
      ok: false,
      changed: false,
      message: 'Ungültiger Gruppenplatz.',
      mode: 'noop',
      team: cloneTeam(run.team),
      formation: { ...run.formation },
      slotIndex: index,
      unitId,
      displacedUnitId: null,
      fromSlotIndex: null,
    };
  }

  const team = cloneTeam(run.team);
  clearInactiveTeamSlots(team, run.teamSize);
  const formation: Formation = { ...run.formation };
  const target = team[index]?.unitId ?? null;

  const finish = (
    mode: SlotChangeMode,
    changed: boolean,
    message: string,
    displacedUnitId: string | null = null,
    fromSlotIndex: number | null = null,
  ): SlotChangePlan => {
    const units = activeFormationUnits(run, team, run.teamSize);
    return {
      ok: true,
      changed,
      message,
      mode,
      team,
      formation: resolveFormation(units, formation),
      slotIndex: index,
      unitId,
      displacedUnitId,
      fromSlotIndex,
    };
  };

  if (!unitId) {
    if (!target) {
      return finish('noop', false, 'Der Platz ist bereits frei.', null, null);
    }
    team[index] = null;
    delete formation[target];
    return finish('remove', true, 'Platz geleert.', target, null);
  }

  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) {
    return { ...finish('noop', false, 'Einheit nicht gefunden.'), ok: false };
  }
  const current = team.findIndex((s) => s?.unitId === unitId);
  if (current === index) {
    return finish('noop', false, 'Bereits an diesem Platz.', target, current >= 0 ? current : null);
  }

  const unitName = CLASSES[unit.classId].evolutions[unit.tier - 1].name;
  const targetUnit = target ? run.roster.find((u) => u.id === target) : null;
  const targetName = targetUnit ? CLASSES[targetUnit.classId].evolutions[targetUnit.tier - 1].name : null;

  if (current >= 0 && target) {
    // Echter Tausch: beide Einheiten wechseln Platz und Formationsanker.
    const base = resolveFormation(activeFormationUnits(run, run.team, run.teamSize), run.formation);
    const a = formation[unitId] ?? base[unitId];
    const b = formation[target] ?? base[target];
    team[current] = { unitId: target };
    team[index] = { unitId };
    if (a && b) {
      formation[unitId] = { ...b };
      formation[target] = { ...a };
    }
    return finish(
      'swap',
      true,
      `${unitName} und ${targetName ?? 'Besetzer'} tauschen die Plätze.`,
      target,
      current,
    );
  }

  if (current >= 0) {
    // Freier Zielplatz: Einheit zieht um, der Anker wandert mit.
    team[current] = null;
    team[index] = { unitId };
    return finish('move', true, `${unitName} zieht auf Platz ${index + 1}.`, null, current);
  }

  if (target) {
    // Reserve ersetzt einen aktiven Besetzer: der Besetzer geht zurück in die
    // Reserve. Der neue Platz erbt bewusst keinen Anker; die Einheit behält
    // ihren eigenen (oder bekommt ihre Klassen-Standardreihe).
    delete formation[target];
    team[index] = { unitId };
    return finish(
      'replace',
      true,
      `${unitName} ersetzt ${targetName ?? 'den Besetzer'}; ${targetName ?? 'der Besetzer'} geht in die Reserve.`,
      target,
      null,
    );
  }

  team[index] = { unitId };
  return finish('assign', true, `${unitName} wird auf Platz ${index + 1} eingesetzt.`, null, null);
}

/** Wendet einen Plan an. Nur diese Funktion schreibt Team und Formation. */
export function applySlotChangePlan(run: RunState, plan: SlotChangePlan): void {
  if (!plan.ok || !plan.changed) return;
  run.team = cloneTeam(plan.team);
  run.formation = { ...plan.formation };
}

export function setTeamSlot(
  run: RunState,
  index: number,
  unitId: string | null,
): { ok: boolean; changed: boolean; message: string } {
  const plan = planSlotChange(run, index, unitId);
  if (!plan.ok) return { ok: false, changed: false, message: plan.message };
  applySlotChangePlan(run, plan);
  return { ok: true, changed: plan.changed, message: plan.message };
}

export interface TeamSnapshot {
  team: (TeamSlot | null)[];
  formation: Formation;
}

export function snapshotTeam(run: RunState): TeamSnapshot {
  return { team: cloneTeam(run.team), formation: { ...run.formation } };
}

export function restoreTeam(run: RunState, snapshot: TeamSnapshot): void {
  run.team = cloneTeam(snapshot.team);
  run.formation = { ...snapshot.formation };
}

/** Füllt ausschließlich freie Plätze in Roster-Reihenfolge. Gibt die Anzahl zurück. */
export function autoFillTeam(run: RunState): number {
  clearInactiveTeamSlots(run.team, run.teamSize);
  const rosterIds = new Set(run.roster.map((u) => u.id));
  for (let i = 0; i < run.teamSize; i++) {
    const slot = run.team[i];
    if (slot && !rosterIds.has(slot.unitId)) run.team[i] = null;
  }
  const inTeam = new Set(run.team.filter(Boolean).map((s) => s!.unitId));
  let placed = 0;
  for (const unit of run.roster) {
    if (inTeam.has(unit.id)) continue;
    if (run.team.slice(0, run.teamSize).every(Boolean)) break;
    if (placeUnit(run, unit) === 'team') placed += 1;
    inTeam.add(unit.id);
  }
  if (placed > 0) {
    run.formation = resolveFormation(activeFormationUnits(run, run.team, run.teamSize), run.formation);
  }
  return placed;
}

/* ------------------------- Auto-Aufstellen als Vorschlag ------------------------- */

export interface AutoTeamChange {
  slotIndex: number;
  unitId: string;
}

export interface AutoTeamProposal {
  ok: boolean;
  reason?: string;
  changes: AutoTeamChange[];
  team: (TeamSlot | null)[];
  formation: Formation;
  reserveCount: number;
  openSlots: number[];
}

function autoCandidateScore(run: RunState, unit: UnitInstance, slotIndex: number, team: UnitInstance[]): number {
  const computed = computeUnit(unit, { relicIds: run.relicIds, team });
  let score = computed.stats.atk * 2 + computed.stats.hp * 0.25 + computed.stats.def * 1.5 + unit.level * 6;
  const cls = CLASSES[unit.classId];
  const wantsFront = slotIndex < FRONT_SLOTS;
  if ((cls.row === 'front') === wantsFront) score += 35;
  // Synergie-Schwellen belohnen, die durch genau diese Einheit erreicht werden.
  for (const syn of computeSynergies(team)) {
    if (!cls.tags.some((t) => syn.def.tags.includes(t))) continue;
    const next = syn.def.tiers.find((t) => t.count > syn.count);
    if (next && syn.count + 1 >= next.count) score += 28;
    if (syn.tier) score += 6;
  }
  if (!team.some((u) => CLASSES[u.classId].row === 'front') && cls.row === 'front') score += 45;
  return score;
}

/** Deterministischer Vorschlag: besetzt nur freie Plätze, keine stillen Ersetzungen. */
export function planAutoTeam(run: RunState): AutoTeamProposal {
  const team = cloneTeam(run.team);
  clearInactiveTeamSlots(team, run.teamSize);
  const formation: Formation = { ...run.formation };
  const inTeam = new Set(team.filter(Boolean).map((s) => s!.unitId));
  const reserve = run.roster.filter((u) => !inTeam.has(u.id));
  const openSlots: number[] = [];
  for (let i = 0; i < run.teamSize; i++) if (!team[i]) openSlots.push(i);

  if (openSlots.length === 0) {
    return {
      ok: false,
      reason: 'Die Gruppe ist voll – es gibt keinen freien Platz.',
      changes: [],
      team,
      formation: { ...run.formation },
      reserveCount: reserve.length,
      openSlots,
    };
  }
  if (reserve.length === 0) {
    return {
      ok: false,
      reason: 'Die Reserve ist leer – es gibt niemanden zum Aufstellen.',
      changes: [],
      team,
      formation: { ...run.formation },
      reserveCount: 0,
      openSlots,
    };
  }

  const chosen = new Set<string>();
  const changes: AutoTeamChange[] = [];
  for (const slotIndex of openSlots) {
    const currentTeam = activeFormationUnits(run, team, run.teamSize)
      .map((u) => run.roster.find((r) => r.id === u.id))
      .filter((u): u is UnitInstance => !!u);
    let best: UnitInstance | null = null;
    let bestScore = -Infinity;
    for (const unit of reserve) {
      if (chosen.has(unit.id)) continue;
      const score = autoCandidateScore(run, unit, slotIndex, currentTeam);
      // Roster-Reihenfolge ist der stabile Tie-Breaker.
      if (score > bestScore) {
        best = unit;
        bestScore = score;
      }
    }
    if (!best) break;
    chosen.add(best.id);
    team[slotIndex] = { unitId: best.id };
    changes.push({ slotIndex, unitId: best.id });
  }

  return {
    ok: changes.length > 0,
    reason: changes.length ? undefined : 'Kein passender Kandidat gefunden.',
    changes,
    team,
    formation: resolveFormation(activeFormationUnits(run, team, run.teamSize), formation),
    reserveCount: reserve.length,
    openSlots,
  };
}

export function applyAutoTeamProposal(run: RunState, proposal: AutoTeamProposal): void {
  if (!proposal.ok) return;
  run.team = cloneTeam(proposal.team);
  run.formation = { ...proposal.formation };
}

export function canAutoTeam(run: RunState): { ok: boolean; reason?: string } {
  const proposal = planAutoTeam(run);
  return proposal.ok ? { ok: true } : { ok: false, reason: proposal.reason };
}

/* --------------------------- Vorschau eines Platzwechsels --------------------------- */

export interface SynergyChangePreview {
  id: string;
  name: string;
  icon: string;
  countBefore: number;
  countAfter: number;
  tierBefore: number | null;
  tierAfter: number | null;
  descAfter: string | null;
}

export interface SlotChangePreview {
  plan: SlotChangePlan;
  unit: UnitInstance;
  occupant: UnitInstance | null;
  rowBefore: Row | null;
  rowAfter: Row | null;
  hpBefore: number;
  hpAfter: number;
  frontBefore: number;
  frontAfter: number;
  synergyChanges: SynergyChangePreview[];
  warnings: string[];
}

function teamFromPlan(run: RunState, team: (TeamSlot | null)[]): UnitInstance[] {
  return team
    .slice(0, run.teamSize)
    .filter((s): s is TeamSlot => !!s)
    .map((s) => run.roster.find((u) => u.id === s.unitId))
    .filter((u): u is UnitInstance => !!u);
}

function totalMaxHp(run: RunState, team: UnitInstance[]): number {
  return team.reduce(
    (sum, unit) => sum + computeUnit(unit, { relicIds: run.relicIds, team }).maxHp,
    0,
  );
}

function frontCount(team: UnitInstance[], formation: Formation): number {
  return team.filter((u) => rowFromX(formation[u.id]?.x ?? 200) === 'front').length;
}

/**
 * Berechnet die sichtbaren Folgen eines Platzwechsels mit demselben Plan, den
 * der Commit verwendet. Keine zweite Heuristik, keine Scheinpräzision.
 */
export function previewSlotChange(
  run: RunState,
  slotIndex: number,
  unitId: string,
): SlotChangePreview | null {
  const plan = planSlotChange(run, slotIndex, unitId);
  if (!plan.ok || !plan.changed) return null;
  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) return null;

  const beforeTeam = teamUnits(run);
  const afterTeam = teamFromPlan(run, plan.team);
  const beforeFormation = resolveFormation(
    beforeTeam.map((u) => ({ id: u.id, classId: u.classId })),
    run.formation,
  );
  const afterFormation = plan.formation;
  const beforeSyn = computeSynergies(beforeTeam);
  const afterSyn = computeSynergies(afterTeam);
  const synergyChanges: SynergyChangePreview[] = [];
  for (const after of afterSyn) {
    const before = beforeSyn.find((s) => s.def.id === after.def.id);
    if (!before) continue;
    if (before.count === after.count && before.tier?.count === after.tier?.count) continue;
    synergyChanges.push({
      id: after.def.id,
      name: after.def.name,
      icon: after.def.icon,
      countBefore: before.count,
      countAfter: after.count,
      tierBefore: before.tier?.count ?? null,
      tierAfter: after.tier?.count ?? null,
      descAfter: after.tier?.desc ?? null,
    });
  }

  const occupant = plan.displacedUnitId
    ? (run.roster.find((u) => u.id === plan.displacedUnitId) ?? null)
    : null;
  const beforePos = beforeFormation[unitId];
  const afterPos = afterFormation[unitId];
  const warnings: string[] = [];
  if (afterPos && CLASSES[unit.classId].row === 'back' && rowFromX(afterPos.x) === 'front') {
    warnings.push(`${CLASSES[unit.classId].name} ist eine Hinterreihen-Klasse und würde vorne stehen.`);
  }
  if (afterTeam.length > 0 && frontCount(afterTeam, afterFormation) === 0) {
    warnings.push('Keine Einheit steht in der vorderen Reihe – die Gegner treffen ungeschützt.');
  }
  if (occupant && !afterTeam.some((u) => u.id === occupant.id)) {
    warnings.push(`${CLASSES[occupant.classId].name} geht in die Reserve und verliert den aktiven Platz.`);
  }

  return {
    plan,
    unit,
    occupant,
    rowBefore: beforePos ? rowFromX(beforePos.x) : null,
    rowAfter: afterPos ? rowFromX(afterPos.x) : null,
    hpBefore: totalMaxHp(run, beforeTeam),
    hpAfter: totalMaxHp(run, afterTeam),
    frontBefore: frontCount(beforeTeam, beforeFormation),
    frontAfter: frontCount(afterTeam, afterFormation),
    synergyChanges,
    warnings,
  };
}

/** Verschiebt eine Einheit bewusst nach vorne oder hinten (für Check-Aktionen). */
export function moveFormationRow(run: RunState, unitId: string, row: Row): void {
  const pos = formationOf(run)[unitId];
  if (!pos) return;
  const x = row === 'front' ? PLAYER_ZONE.x1 - 26 : PLAYER_ZONE.x0 + 24;
  setFormation(run, unitId, { x, y: pos.y });
}

/** Reihenfolge der Ultimate-Staffel: aktiver Index, nicht der rohe Slot-Index. */
export function activeTeamIndex(run: RunState, unitId: string): number {
  return teamUnits(run).findIndex((u) => u.id === unitId);
}

/** Angezeigter Zeitpunkt des ersten Ultimativen Einsatzes. */
export function ultimateStartSeconds(run: RunState, unit: UnitInstance): number {
  const index = Math.max(0, activeTeamIndex(run, unit.id));
  const cooldown = ultimateFor(unit.classId, unit.tier).cooldown;
  return Math.min(cooldown, ULTIMATE_FIRST_DELAY + ULTIMATE_STAGGER * index);
}

/** Erstellt einen neuen Run inklusive Starteinheiten und Startausrüstung. */
export function createRun(heroClass: ClassId, seed = Date.now()): RunState {
  const rng = createRng(seed >>> 0);
  const runSeed = Math.floor(rng.next() * 2 ** 31);
  const map = generateRegionMap(1, runSeed);
  const hero = createUnit(heroClass, 1, 1, rng);
  const startItemPool = ['w_iron_blade', 'a_leather_vest', 'ri_power', 'am_guard', 'w_ember_staff', 'am_arcane'];
  const startItem = rng.pick(startItemPool);

  const run: RunState = {
    seed: runSeed,
    rng: rng.state,
    heroClass,
    regionId: 1,
    depth: 0,
    maps: [map],
    currentNodeId: null,
    available: [...map.startNodeIds],
    gold: STARTING_GOLD,
    materials: { runensplitter: 1 },
    // Der Run beginnt mit genau einer Figur. Weitere Einheiten kommen über
    // Belohnungen, den Automaten und Händler – die Gruppe wächst erst im Spiel.
    roster: [hero],
    team: Array.from({ length: MAX_TEAM_SLOTS }, () => null),
    teamSize: 5,
    inventory: [startItem],
    imprintInventory: [],
    relicIds: [rng.chance(0.5) ? 'relic_aegis' : 'relic_greed'],
    relicSlots: RELIC_SLOTS,
    coreIds: [rng.chance(0.5) ? 'core_luck' : 'core_lever'],
    coreSlots: CORE_SLOTS,
    spinned: 0,
    spinsTotal: 0,
    lastSpin: null,
    rewardOffers: [],
    rewardSource: null,
    rewardPicked: null,
    shopOffers: [],
    shopNodeId: null,
    activeCombat: null,
    combatLog: null,
    combatResolved: false,
    formation: {},
    chest: null,
    eventId: null,
    eventOutcome: null,
    restUsed: false,
    altarUsed: false,
    nodeResolved: false,
    screen: 'map',
    stats: {
      battlesWon: 0,
      elitesWon: 0,
      bossesWon: 0,
      unitsAbsorbed: 0,
      goldEarned: 0,
      damageDealt: 0,
    },
    startedAt: Date.now(),
    finished: null,
    metaRecorded: false,
    regionCleared: 0,
    log: ['Der Run beginnt. Die Schattenkrone ruft.'],
  };

  for (const unit of run.roster) {
    unit.hp = maxHpOf(run, unit);
    placeUnit(run, unit);
  }
  syncTeamSize(run);
  run.formation = defaultFormation(teamFormationUnits(run));
  // Held bevorzugt vorne/hinten passend zur Klasse
  const heroPos = startingPosition(CLASSES[heroClass].row);
  const heroSlot = run.team.findIndex((s) => s?.unitId === hero.id);
  if (heroSlot >= 0) {
    run.team[heroSlot] = null;
    if (!run.team[heroPos]) run.team[heroPos] = { unitId: hero.id };
    else run.team[heroSlot] = { unitId: hero.id };
  }
  return run;
}

export function regionMap(run: RunState): RegionMap {
  return run.maps.find((m) => m.regionId === run.regionId) ?? run.maps[run.maps.length - 1];
}

export function currentNode(run: RunState): MapNode | undefined {
  return regionMap(run).nodes.find((n) => n.id === run.currentNodeId);
}

export function availableNodes(run: RunState): MapNode[] {
  return regionMap(run).nodes.filter((n) => run.available.includes(n.id));
}

/* ------------------------------ Automat ------------------------------ */

export function syncTeamSize(run: RunState): void {
  run.teamSize = Math.min(MAX_TEAM_SLOTS, 5 + relicValue(run.relicIds, 'teamSize'));
  for (let i = run.teamSize; i < MAX_TEAM_SLOTS; i++) run.team[i] = null;
}

export function spinPrice(run: RunState): number {
  return spinCost(run).final;
}

export function performSpin(run: RunState): { ok: boolean; message: string; outcome?: SpinOutcome } {
  const cost = spinPrice(run);
  if (run.gold < cost) return { ok: false, message: `Nicht genug Gold (${cost} benötigt).` };
  run.gold -= cost;
  const outcome = withRng(run, (rng) => resolveSpin(rng, run));
  run.gold += outcome.refund;
  run.spinned += 1;
  run.spinsTotal += 1;

  const results: SpinRecord['results'] = [];
  for (const summon of outcome.summons) {
    for (let i = 0; i < summon.count; i++) {
      const unit = withRng(run, (rng) =>
        createUnit(summon.classId, summon.tier, summon.level, rng, summon.bonusAbsorb),
      );
      const dest = addUnit(run, unit);
      const existing = results.find(
        (r) =>
          r.classId === summon.classId &&
          r.destination === dest &&
          r.rarity === summon.rarity &&
          r.tier === summon.tier &&
          r.level === summon.level,
      );
      if (existing) existing.count += 1;
      else
        results.push({
          classId: summon.classId,
          tier: summon.tier,
          count: 1,
          destination: dest,
          rarity: summon.rarity,
          level: summon.level,
        });
      run.log.push(
        `${CLASSES[summon.classId].name} beschworen (${RARITY[summon.rarity].label}, Stufe ${summon.tier}, Level ${summon.level}; ${dest === 'team' ? 'Gruppe' : 'Reserve'}).`,
      );
    }
  }

  run.lastSpin = {
    grid: outcome.grid,
    lines: outcome.lines.map((l) => ({
      index: l.index,
      classId: l.classId,
      cells: l.cells,
      rarity: l.rarity,
    })),
    refunded: outcome.refund > 0,
    cost,
    results,
    duplicateBonus: outcome.summons.reduce((sum, s) => sum + s.count, 0) - outcome.lines.length,
  };
  if (outcome.lines.length === 0) {
    run.log.push(
      outcome.refund > 0 ? `Kein Gewinn – ${outcome.refund} Gold erstattet.` : 'Kein Gewinn.',
    );
  }
  return {
    ok: true,
    message:
      outcome.summons.length > 0
        ? `${outcome.lines.length} Gewinnlinie(n) – ${outcome.summons.map((s) => `${s.count}× ${CLASSES[s.classId].name}`).join(', ')}!`
        : outcome.refund > 0
          ? `Kein Gewinn. ${outcome.refund} Gold erstattet.`
          : 'Kein Gewinn. Die Walzen waren gnadenlos.',
    outcome,
  };
}

export function canSpin(run: RunState): boolean {
  return run.gold >= spinPrice(run);
}

/* ------------------------------ Karte ------------------------------ */

export function enterNode(run: RunState, nodeId: string): { ok: boolean; message: string } {
  if (!run.available.includes(nodeId)) return { ok: false, message: 'Dieser Weg ist nicht erreichbar.' };
  const map = regionMap(run);
  const node = map.nodes.find((n) => n.id === nodeId);
  if (!node) return { ok: false, message: 'Knoten nicht gefunden.' };
  run.currentNodeId = node.id;
  run.depth = node.depth;
  // Während ein Raum aktiv ist, ist kein anderer Kartenknoten betretbar.
  run.available = [];
  run.combatLog = null;
  run.combatResolved = false;
  run.activeCombat = null;
  run.rewardOffers = [];
  run.rewardPicked = null;
  run.chest = null;
  run.shopOffers = [];
  run.shopNodeId = null;
  run.eventId = null;
  run.eventOutcome = null;
  run.nodeResolved = false;
  run.restUsed = false;
  run.altarUsed = false;

  switch (node.type) {
    case 'battle':
    case 'elite':
    case 'boss': {
      run.activeCombat = buildEncounter(node, run.regionId, run.seed, node.depth, teamUnits(run).length);
      run.screen = 'combat';
      break;
    }
    case 'treasure': {
      const offers = makeRewards({
        regionId: run.regionId,
        depth: node.depth,
        source: 'treasure',
        classes: teamUnits(run).map((u) => u.classId),
        seed: hashString(`${run.seed}-${node.id}-chest`),
      });
      run.chest = { offers, opened: false, rarity: chestRarity(offers) };
      run.screen = 'treasure';
      break;
    }
    case 'shop': {
      run.shopOffers = makeShopOffers(
        hashString(`${run.seed}-${node.id}-shop`),
        run.regionId,
        node.depth,
        teamUnits(run).map((u) => u.classId),
        run.relicIds,
      );
      run.shopNodeId = node.id;
      run.screen = 'shop';
      break;
    }
    case 'event': {
      const region = REGION_MAP[run.regionId];
      const pool = region.eventIds.filter((id) => EVENTS[id]);
      run.eventId = pool.length ? pool[hashString(`${node.id}-ev`) % pool.length] : 'ev_old_camp';
      run.screen = 'event';
      break;
    }
    case 'rest':
      run.screen = 'rest';
      break;
    case 'forge':
    case 'altar':
      run.screen = node.type === 'forge' ? 'forge' : 'altar';
      break;
    default:
      run.screen = 'map';
  }
  run.log.push(`${node.type}: ${node.label ?? node.id}`);
  return { ok: true, message: '' };
}

export function buildCombatInput(run: RunState): CombatInput | null {
  if (!run.activeCombat) return null;
  const formation = resolveFormation(teamFormationUnits(run), run.formation);
  const players: CombatUnitInput[] = [];
  run.team.slice(0, run.teamSize).forEach((slot, index) => {
    if (!slot) return;
    const unit = run.roster.find((u) => u.id === slot.unitId);
    if (!unit) return;
    players.push({
      unit,
      // Reihe folgt der tatsächlichen Aufstellungs-X, nicht dem Gruppenslot.
      row: rowFromX(formation[unit.id]?.x ?? 200),
      slot: index,
      pos: formation[unit.id],
    });
  });
  if (!players.length) return null;
  const advLevel = run.activeCombat.advLevel ?? (run.regionId - 1) * 10 + run.depth + 1;
  return {
    players,
    relicIds: run.relicIds,
    team: teamUnits(run),
    enemies: run.activeCombat.enemyIds,
    advLevel,
    elite: run.activeCombat.elite,
    eliteIndex: run.activeCombat.eliteIndex,
    boss: run.activeCombat.boss,
    seed: hashString(`${run.seed}-${run.activeCombat.nodeId}-fight`),
    intro: run.activeCombat.intro,
    formation,
  };
}

export function startFight(run: RunState): CombatResult | null {
  const input = buildCombatInput(run);
  if (!input) return null;
  const result = simulateCombat(input);
  run.combatLog = result;
  run.combatResolved = false;
  run.stats.damageDealt += result.playerDamage;
  run.screen = 'combat';
  return result;
}

export function afterCombat(run: RunState): void {
  if (run.combatResolved || !run.combatLog || !run.activeCombat) return;
  run.combatResolved = true;
  const result = run.combatLog;
  const cfg = run.activeCombat;
  const node = currentNode(run);

  if (result.winner === 'enemy') {
    run.finished = 'defeat';
    run.screen = 'runEnd';
    run.log.push('Die Legion wurde besiegt.');
    return;
  }

  // Lebenspunkte übernehmen
  for (const finalUnit of result.finalUnits) {
    if (!finalUnit.uid.startsWith('p-')) continue;
    const unitId = finalUnit.uid.slice(2);
    const unit = run.roster.find((u) => u.id === unitId);
    if (!unit) continue;
    const max = maxHpOf(run, unit);
    unit.hp = finalUnit.hp > 0 ? Math.max(1, Math.min(max, finalUnit.hp)) : Math.round(max * 0.3);
  }

  const xp = 9 + run.depth * 2 + (cfg.boss ? 20 : cfg.elite ? 8 : 0);
  for (const unit of run.roster) {
    if (!run.team.slice(0, run.teamSize).some((s) => s?.unitId === unit.id)) continue;
    const levelsGained = grantXp(unit, xp);
    if (levelsGained.levels > 0) run.log.push(`${unit.name} erreicht Level ${unit.level}.`);
    syncHp(run, unit);
  }

  const goldMult = 1 + relicValue(run.relicIds, 'goldMult');
  const baseGold = 22 + run.depth * 6 + run.regionId * 10;
  const gold = Math.round(baseGold * (cfg.boss ? 3 : cfg.elite ? 1.6 : 1) * goldMult);
  run.gold += gold;
  run.stats.goldEarned += gold;
  run.stats.battlesWon += 1;
  if (cfg.elite) run.stats.elitesWon += 1;
  if (cfg.boss) run.stats.bossesWon += 1;

  run.rewardOffers = makeRewards({
    regionId: run.regionId,
    depth: run.depth,
    source: cfg.boss ? 'boss' : cfg.elite ? 'elite' : 'battle',
    classes: teamUnits(run).map((u) => u.classId),
    seed: hashString(`${run.seed}-${node?.id ?? 'fight'}-reward-${run.stats.battlesWon}`),
  });
  run.rewardSource = cfg.boss ? 'boss' : cfg.elite ? 'elite' : 'battle';
  run.rewardPicked = null;
  run.activeCombat = null;
  run.screen = 'reward';
  run.log.push(`Kampf gewonnen: +${gold} Gold, +${xp} EP.`);
}

/* ------------------------------ Aufstellung ------------------------------ */

/** Einheiten der aktiven Gruppe als Aufstellungsdaten. */
export function teamFormationUnits(run: RunState): FormationUnit[] {
  return teamUnits(run).map((u) => ({ id: u.id, classId: u.classId }));
}

/** Gültige Aufstellung der aktuellen Gruppe (fehlende Positionen ergänzt). */
export function formationOf(run: RunState): Record<string, { x: number; y: number }> {
  return resolveFormation(teamFormationUnits(run), run.formation);
}

/** Verschiebt eine Einheit innerhalb des Aufstellungsbereichs. */
export function setFormation(
  run: RunState,
  unitId: string,
  pos: { x: number; y: number },
): Record<string, { x: number; y: number }> {
  const units = teamFormationUnits(run);
  if (!units.some((u) => u.id === unitId)) return formationOf(run);
  const current = resolveFormation(units, run.formation);
  run.formation = moveUnit(current, unitId, pos, units);
  return run.formation;
}

/** Setzt die Aufstellung auf die Standardformation zurück. */
export function resetFormation(run: RunState): void {
  run.formation = defaultFormation(teamFormationUnits(run));
}

/**
 * Eigenständiger Testkampf: Krieger, Magier, Assassine und Bogenschütze
 * treten gemeinsam gegen mehrere Gegner an. Er läuft in einem eigenen Run,
 * damit der normale Spielstand unangetastet bleibt.
 */
export function createArenaDemoRun(seed = Date.now()): RunState {
  const run = createRun('warrior', seed);
  const rng = createRng(run.rng);
  const classes: ClassId[] = ['warrior', 'mage', 'assassin', 'ranger'];
  run.roster = classes.map((classId) => createUnit(classId, 2, 4, rng));
  run.rng = rng.state;
  run.team = Array.from({ length: MAX_TEAM_SLOTS }, () => null);
  for (const unit of run.roster) placeUnit(run, unit);
  syncTeamSize(run);
  for (const unit of run.roster) unit.hp = maxHpOf(run, unit);
  run.formation = defaultFormation(teamFormationUnits(run));
  run.gold = 120;
  run.activeCombat = {
    enemyIds: ['goblin', 'goblin', 'wolf', 'wolf', 'goblin_shaman', 'skeleton', 'spider'],
    elite: false,
    boss: false,
    intro: 'Testkampf: Die Legion trifft im Flüsterwald auf eine Plünderhorde.',
    nodeId: 'arena-test',
    enemyName: 'Arena-Test · Plünderhorde',
    regionId: 1,
    theme: 'forest',
    advLevel: 18,
  };
  run.combatLog = null;
  run.combatResolved = false;
  run.screen = 'combat';
  run.log.push('Testkampf gestartet: Krieger, Magier, Assassine und Bogenschütze.');
  return run;
}

/* ------------------------------ Belohnungen ------------------------------ */

export function relicSlotsUsed(run: RunState): number {
  return run.relicIds.reduce((sum, id) => sum + (RELICS[id]?.slotCost ?? 1), 0);
}

export function canClaimReward(run: RunState, offer: RewardOffer): { ok: boolean; reason?: string } {
  // Alte Spielstände können noch Belohnungen aus der Zeit vor der
  // Automaten-Regel enthalten. Support-Klassen bleiben dort gesperrt.
  if (offer.kind === 'unit' && offer.unit && SUPPORT_CLASSES.includes(offer.unit.classId)) {
    return { ok: false, reason: 'Support-Klassen gibt es nur am Automaten.' };
  }
  switch (offer.kind) {
    case 'relic':
      if (!offer.relicId) return { ok: false, reason: 'Relikt unbekannt.' };
      if (run.relicIds.includes(offer.relicId)) return { ok: false, reason: 'Bereits im Besitz.' };
      if (relicSlotsUsed(run) + (RELICS[offer.relicId]?.slotCost ?? 1) > run.relicSlots) {
        return { ok: false, reason: 'Keine Reliktplätze frei.' };
      }
      return { ok: true };
    case 'core':
      if (!offer.coreId) return { ok: false, reason: 'Core unbekannt.' };
      if (run.coreIds.includes(offer.coreId)) return { ok: false, reason: 'Bereits aktiv.' };
      if (run.coreIds.length >= run.coreSlots) return { ok: false, reason: 'Keine Core-Plätze frei.' };
      return { ok: true };
    case 'item':
      if (!offer.itemId) return { ok: false, reason: 'Gegenstand unbekannt.' };
      if (run.inventory.includes(offer.itemId)) return { ok: false, reason: 'Bereits im Besitz.' };
      return { ok: true };
    default:
      return { ok: true };
  }
}

export function claimReward(run: RunState, offerId: string): { ok: boolean; message: string } {
  const offer = run.rewardOffers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, message: 'Belohnung nicht gefunden.' };
  if (run.rewardPicked) return { ok: false, message: 'Es wurde bereits eine Belohnung gewählt.' };
  const can = canClaimReward(run, offer);
  if (!can.ok) return { ok: false, message: can.reason ?? 'Nicht möglich.' };

  switch (offer.kind) {
    case 'gold':
      run.gold += offer.gold ?? 0;
      run.stats.goldEarned += offer.gold ?? 0;
      break;
    case 'unit': {
      if (!offer.unit) break;
      const unit = withRng(run, (rng) =>
        createUnit(offer.unit!.classId, offer.unit!.tier, offer.unit!.level, rng, offer.unit!.absorbPoints),
      );
      const dest = addUnit(run, unit);
      run.log.push(`${unit.name} schließt sich an (${dest === 'team' ? 'Gruppe' : 'Reserve'}).`);
      break;
    }
    case 'item': {
      if (!offer.itemId) break;
      run.inventory.push(offer.itemId);
      break;
    }
    case 'relic': {
      if (!offer.relicId) break;
      run.relicIds.push(offer.relicId);
      syncTeamSize(run);
      for (const u of run.roster) syncHp(run, u);
      break;
    }
    case 'core': {
      if (!offer.coreId) break;
      run.coreIds.push(offer.coreId);
      break;
    }
    case 'imprint': {
      if (!offer.imprintId) break;
      run.imprintInventory.push(offer.imprintId);
      break;
    }
    default:
      break;
  }
  run.rewardPicked = offerId;
  return { ok: true, message: `${offer.label} erhalten.` };
}

export function openChest(run: RunState): void {
  if (!run.chest || run.chest.opened) return;
  run.chest.opened = true;
  run.rewardOffers = run.chest.offers;
  run.rewardSource = 'treasure';
  run.rewardPicked = null;
  run.log.push('Die Truhe wurde geöffnet.');
}

/** Schließt den aktuellen Raum ab (Rast, Schmiede, Altar, Ereignis, Händler). */
export function finishNode(run: RunState): void {
  advanceNode(run);
}

export function continueFromReward(run: RunState): void {
  if (!run.rewardPicked) {
    run.rewardPicked = 'skip';
  }
  advanceNode(run);
}

/** Markiert den aktuellen Knoten als abgeschlossen und schaltet die nächsten frei. */
export function advanceNode(run: RunState): void {
  const node = currentNode(run);
  if (!node) {
    run.screen = 'map';
    return;
  }
  node.visited = true;
  run.nodeResolved = true;
  run.rewardOffers = [];
  run.rewardPicked = null;
  run.chest = null;
  run.shopOffers = [];
  run.combatLog = null;
  run.activeCombat = null;
  run.eventId = null;
  run.eventOutcome = null;

  if (node.type === 'boss') {
    if (run.regionId < REGIONS.length) {
      run.regionCleared = run.regionId;
      run.regionId += 1;
      const nextMap = generateRegionMap(run.regionId, run.seed);
      run.maps.push(nextMap);
      run.currentNodeId = null;
      run.available = [...nextMap.startNodeIds];
      run.depth = 0;
      healAll(run, 0.35);
      run.screen = 'map';
      run.log.push(`Gebiet ${run.regionId}: ${REGION_MAP[run.regionId].name}.`);
    } else {
      run.regionCleared = run.regionId;
      run.finished = 'victory';
      run.screen = 'runEnd';
      run.log.push('Die Schattenkrone ist zerschlagen. Sieg!');
    }
    return;
  }

  run.available = [...node.next];
  run.screen = 'map';
}

/* ------------------------------ Händler ------------------------------ */

export function buyShopOffer(run: RunState, offerId: string): { ok: boolean; message: string } {
  const offer = run.shopOffers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, message: 'Angebot nicht gefunden.' };
  if (offer.sold) return { ok: false, message: 'Bereits verkauft.' };
  if (offer.kind === 'unit' && offer.unit && SUPPORT_CLASSES.includes(offer.unit.classId)) {
    return { ok: false, message: 'Support-Klassen gibt es nur am Automaten.' };
  }
  if (run.gold < offer.price) return { ok: false, message: 'Nicht genug Gold.' };
  const check = canClaimReward(run, {
    id: offer.id,
    kind: offer.kind,
    rarity: offer.rarity,
    label: offer.label,
    desc: offer.desc,
    itemId: offer.itemId,
    relicId: offer.relicId,
    coreId: offer.coreId,
    imprintId: offer.imprintId,
  });
  if (!check.ok) return { ok: false, message: check.reason ?? 'Nicht möglich.' };

  run.gold -= offer.price;
  if (offer.kind === 'unit' && offer.unit) {
    const unit = withRng(run, (rng) => createUnit(offer.unit!.classId, offer.unit!.tier, offer.unit!.level, rng));
    addUnit(run, unit);
  } else if (offer.kind === 'item' && offer.itemId) {
    run.inventory.push(offer.itemId);
  } else if (offer.kind === 'relic' && offer.relicId) {
    run.relicIds.push(offer.relicId);
    syncTeamSize(run);
    for (const u of run.roster) syncHp(run, u);
  } else if (offer.kind === 'core' && offer.coreId) {
    run.coreIds.push(offer.coreId);
  } else if (offer.kind === 'imprint' && offer.imprintId) {
    run.imprintInventory.push(offer.imprintId);
  }
  offer.sold = true;
  return { ok: true, message: `${offer.label} gekauft.` };
}

export function leaveShop(run: RunState): void {
  advanceNode(run);
}

/* ------------------------------ Heilung / Schmiede / Altar ------------------------------ */

export function useRest(run: RunState, mode: 'heal' | 'empower', unitId?: string): { ok: boolean; message: string } {
  if (run.restUsed) return { ok: false, message: 'Diese Stätte wurde bereits genutzt.' };
  if (mode === 'heal') {
    healAll(run, 0.45);
    run.restUsed = true;
    run.log.push('Die Gruppe wurde geheilt.');
    return { ok: true, message: 'Die Gruppe wurde um 45 % geheilt.' };
  }
  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) return { ok: false, message: 'Wähle eine Einheit.' };
  grantAbsorbPoints(run, unit, 3);
  run.restUsed = true;
  return { ok: true, message: `${unit.name} wurde gestärkt (+3 Absorptionspunkte).` };
}

export function grantAbsorbPoints(run: RunState, unit: UnitInstance, points: number): void {
  unit.absorbPoints += points;
  const max = CLASSES[unit.classId].evolutions.length;
  const tier = Math.min(max, Math.max(unit.tier, tierFromAbsorbPoints(unit.absorbPoints)));
  if (tier > unit.tier) {
    unit.tier = tier;
    unit.name = CLASSES[unit.classId].evolutions[tier - 1].name;
    run.log.push(`${unit.name} hat sich entwickelt!`);
  }
  syncHp(run, unit);
}

export function forgeAction(
  run: RunState,
  mode: 'upgrade' | 'imprint',
  unitId: string,
): { ok: boolean; message: string } {
  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) return { ok: false, message: 'Wähle eine Einheit.' };
  const cost = 2;
  if ((run.materials.runensplitter ?? 0) < cost) return { ok: false, message: 'Nicht genug Runensplitter.' };
  if (mode === 'imprint') {
    if (unit.imprints.length >= MAX_IMPRINTS) return { ok: false, message: 'Alle Imprint-Plätze sind belegt.' };
    if (IMPRINT_LIST.every((i) => unit.imprints.includes(i.id))) {
      return { ok: false, message: 'Diese Einheit kennt bereits alle Imprints.' };
    }
  }
  run.materials.runensplitter -= cost;
  if (mode === 'upgrade') {
    grantAbsorbPoints(run, unit, 4);
    return { ok: true, message: `${unit.name} erhält +4 Absorptionspunkte.` };
  }
  const rng = withRng(run, (r) => r);
  const pool = IMPRINT_LIST.filter((i) => !unit.imprints.includes(i.id));
  const imp = pool[rng.int(pool.length)];
  addImprint(unit, imp.id);
  return { ok: true, message: `${imp.name} eingeprägt.` };
}

export function altarAction(run: RunState, mode: 'blood' | 'gold'): { ok: boolean; message: string } {
  if (run.altarUsed) return { ok: false, message: 'Der Altar wurde bereits besänftigt.' };
  if (mode === 'gold') {
    if (run.gold < 60) return { ok: false, message: 'Nicht genug Gold (60 benötigt).' };
    run.gold -= 60;
    run.altarUsed = true;
    const rng = withRng(run, (r) => r);
    const imp = IMPRINT_LIST[rng.int(IMPRINT_LIST.length)];
    run.imprintInventory.push(imp.id);
    return { ok: true, message: `Der Altar gibt dir ${imp.name}.` };
  }
  run.altarUsed = true;
  for (const u of run.roster) {
    const max = maxHpOf(run, u);
    u.hp = Math.max(1, u.hp - Math.round(max * 0.15));
  }
  run.materials.runensplitter = (run.materials.runensplitter ?? 0) + 2;
  const rng = withRng(run, (r) => r);
  const imp = IMPRINT_LIST[rng.int(IMPRINT_LIST.length)];
  run.imprintInventory.push(imp.id);
  return { ok: true, message: `Blutopfer: ${imp.name} und 2 Runensplitter erhalten.` };
}

/* ------------------------------ Ereignisse ------------------------------ */

export function chooseEvent(run: RunState, index: number): { ok: boolean; message: string } {
  if (!run.eventId) return { ok: false, message: 'Kein Ereignis aktiv.' };
  const event = EVENTS[run.eventId];
  const choice: EventChoice | undefined = event?.choices[index];
  if (!choice) return { ok: false, message: 'Ungültige Wahl.' };
  if (choice.requires?.gold && run.gold < choice.requires.gold) {
    return { ok: false, message: `Du benötigst ${choice.requires.gold} Gold.` };
  }
  const messages: string[] = [];
  for (const effect of choice.effects) {
    switch (effect.kind) {
      case 'gold': {
        const value = effect.value ?? 0;
        run.gold = Math.max(0, run.gold + value);
        if (value > 0) run.stats.goldEarned += value;
        messages.push(`${value > 0 ? '+' : ''}${value} Gold`);
        break;
      }
      case 'damageTeam': {
        const pct = effect.value ?? 0.1;
        for (const u of run.roster) {
          const max = maxHpOf(run, u);
          u.hp = Math.max(1, u.hp - Math.round(max * pct));
        }
        messages.push(`−${Math.round(pct * 100)} % Leben`);
        break;
      }
      case 'healTeam': {
        healAll(run, effect.value ?? 0.5);
        messages.push('Gruppe geheilt');
        break;
      }
      case 'relic': {
        const pool = RELIC_LIST.filter((r) => !run.relicIds.includes(r.id));
        if (pool.length) {
          const rng = withRng(run, (r) => r);
          const relic = pool[rng.int(pool.length)];
          if (relicSlotsUsed(run) + relic.slotCost <= run.relicSlots) {
            run.relicIds.push(relic.id);
            syncTeamSize(run);
            messages.push(`Relikt: ${relic.name}`);
          } else {
            run.gold += 80;
            messages.push('Kein Reliktplatz – 80 Gold als Ausgleich');
          }
        }
        break;
      }
      case 'core': {
        const pool = CORE_LIST.filter((c) => !run.coreIds.includes(c.id));
        if (pool.length && run.coreIds.length < run.coreSlots) {
          const rng = withRng(run, (r) => r);
          const core = pool[rng.int(pool.length)];
          run.coreIds.push(core.id);
          messages.push(`Core: ${core.name}`);
        } else {
          run.gold += 60;
          messages.push('+60 Gold');
        }
        break;
      }
      case 'item': {
        const rng = withRng(run, (r) => r);
        const minRank = rarityRank(effect.rarity ?? 'uncommon');
        const pool = Object.values(ITEMS).filter((i) => {
          if (rarityRank(i.rarity) < minRank) return false;
          if (run.inventory.includes(i.id)) return false;
          return true;
        });
        if (pool.length) {
          const item = pool[rng.int(pool.length)];
          run.inventory.push(item.id);
          messages.push(`Ausrüstung: ${item.name}`);
        } else {
          run.gold += 50;
          messages.push('+50 Gold');
        }
        break;
      }
      case 'imprint': {
        const rng = withRng(run, (r) => r);
        const imp = IMPRINT_LIST[rng.int(IMPRINT_LIST.length)];
        run.imprintInventory.push(imp.id);
        messages.push(`Imprint: ${imp.name}`);
        break;
      }
      case 'absorb': {
        const rng = withRng(run, (r) => r);
        const team = teamUnits(run);
        const target = team.length ? team[rng.int(team.length)] : run.roster[0];
        if (target) {
          grantAbsorbPoints(run, target, effect.value ?? 3);
          messages.push(`${target.name} gestärkt`);
        }
        break;
      }
      case 'material': {
        const key = effect.label ?? 'runensplitter';
        run.materials[key] = (run.materials[key] ?? 0) + (effect.value ?? 1);
        messages.push(`+${effect.value ?? 1} ${key}`);
        break;
      }
      case 'unit': {
        const rng = withRng(run, (r) => r);
        const classId = CORE_CLASSES[rng.int(CORE_CLASSES.length)];
        const unit = createUnit(classId, 2, 2, rng);
        addUnit(run, unit);
        messages.push(`${unit.name} tritt bei`);
        break;
      }
      default:
        break;
    }
  }
  run.eventOutcome = `${choice.outcome}${messages.length ? ` (${messages.join(', ')})` : ''}`;
  run.log.push(`${event.title}: ${choice.label}`);
  return { ok: true, message: messages.join(', ') || 'Nichts geschieht.' };
}

/* ------------------------------ Inventar & Ausrüstung ------------------------------ */

export function equip(run: RunState, unitId: string, itemId: string) {
  const unit = run.roster.find((u) => u.id === unitId);
  const result = equipItem(run, unitId, itemId);
  if (result.ok && unit) syncHp(run, unit);
  return result;
}

export function unequip(run: RunState, unitId: string, slot: EquipSlot) {
  const unit = run.roster.find((u) => u.id === unitId);
  const result = unequipItem(run, unitId, slot);
  if (result.ok && unit) syncHp(run, unit);
  return result;
}

export function sell(run: RunState, itemId: string) {
  return sellItem(run, itemId);
}

export function applyOwnedImprint(run: RunState, unitId: string, imprintId: string): { ok: boolean; message: string } {
  const unit = run.roster.find((u) => u.id === unitId);
  if (!unit) return { ok: false, message: 'Einheit nicht gefunden.' };
  if (!run.imprintInventory.includes(imprintId)) return { ok: false, message: 'Imprint nicht im Besitz.' };
  if (unit.imprints.length >= MAX_IMPRINTS) return { ok: false, message: 'Alle Imprint-Plätze belegt.' };
  if (!addImprint(unit, imprintId)) return { ok: false, message: 'Imprint bereits vorhanden.' };
  run.imprintInventory = run.imprintInventory.filter((id) => id !== imprintId);
  syncHp(run, unit);
  return { ok: true, message: `${IMPRINTS[imprintId]?.name} eingeprägt.` };
}

/* ------------------------------ Absorption ------------------------------ */

function removeDonorFromTeam(run: RunState, donorId: string): void {
  run.roster = run.roster.filter((u) => u.id !== donorId);
  run.team = run.team.map((slot) => (slot?.unitId === donorId ? null : slot));
  delete run.formation[donorId];
  autoFillTeam(run);
}

export function absorbPreview(run: RunState, targetId: string, donorId: string) {
  const target = run.roster.find((u) => u.id === targetId);
  const donor = run.roster.find((u) => u.id === donorId);
  if (!target || !donor) return null;
  // Die Vorschau muss dieselbe Gruppe sehen wie doAbsorb nach dem Entfernen des
  // Opfers und dem automatischen Auffüllen. Sonst zeigt sie Synergien, die
  // durch die Absorption gerade verloren gehen, weiter als aktiv an.
  const afterRun: RunState = {
    ...run,
    team: [...run.team],
    formation: { ...run.formation },
  };
  removeDonorFromTeam(afterRun, donor.id);
  return previewAbsorb(
    target,
    donor,
    run.roster,
    { relicIds: run.relicIds, team: teamUnits(run) },
    teamUnits(afterRun),
  );
}

export function doAbsorb(run: RunState, targetId: string, donorId: string): { ok: boolean; message: string } {
  if (targetId === donorId) return { ok: false, message: 'Ziel und Opfer müssen verschieden sein.' };
  const target = run.roster.find((u) => u.id === targetId);
  const donor = run.roster.find((u) => u.id === donorId);
  if (!target || !donor) return { ok: false, message: 'Einheit nicht gefunden.' };
  if (run.roster.length <= 1) return { ok: false, message: 'Die letzte Einheit kann nicht absorbiert werden.' };

  // Ausrüstung des Opfers zurück ins Inventar
  for (const slot of EQUIP_SLOTS) {
    const itemId = donor.equipment[slot];
    if (itemId) {
      if (!run.inventory.includes(itemId)) run.inventory.push(itemId);
      delete donor.equipment[slot];
    }
  }
  const beforeMax = maxHpOf(run, target);
  const rng = withRng(run, (r) => r);
  const result = applyAbsorb(target, donor, rng);
  removeDonorFromTeam(run, donor.id);
  run.stats.unitsAbsorbed += 1;
  const afterMax = maxHpOf(run, target);
  target.hp = Math.min(afterMax, Math.max(1, target.hp + Math.max(0, afterMax - beforeMax)));
  run.log.push(`${target.name} absorbiert ${result.messages.join(', ')}.`);
  return { ok: true, message: result.messages.join(' · ') };
}

/* ------------------------------ Testmodus ------------------------------ */

export function devGrant(run: RunState, kind: 'gold' | 'units' | 'items' | 'relics' | 'cores' | 'spins'): string {
  switch (kind) {
    case 'gold':
      run.gold += 500;
      return '+500 Gold';
    case 'units': {
      const rng = withRng(run, (r) => r);
      for (const classId of CORE_CLASSES) {
        const unit = createUnit(classId, Math.min(2, CLASSES[classId].evolutions.length), 4, rng, 6);
        addUnit(run, unit);
      }
      return '4 Einheiten hinzugefügt';
    }
    case 'items': {
      const rng = withRng(run, (r) => r);
      for (const id of ['w_staff_origin', 'w_shadow_fangs', 'w_hunter_longbow', 'w_runed_blade', 'w_berserker_axe']) {
        if (!run.inventory.includes(id)) run.inventory.push(id);
      }
      void rng;
      return 'Testausrüstung hinzugefügt';
    }
    case 'relics': {
      for (const id of ['relic_phoenix', 'relic_legion_crown']) {
        if (!run.relicIds.includes(id) && relicSlotsUsed(run) + RELICS[id].slotCost <= run.relicSlots) {
          run.relicIds.push(id);
        }
      }
      return 'Relikte hinzugefügt';
    }
    case 'cores': {
      for (const id of ['core_prism', 'core_dice']) {
        if (!run.coreIds.includes(id) && run.coreIds.length < run.coreSlots) run.coreIds.push(id);
      }
      return 'Cores hinzugefügt';
    }
    default:
      run.gold += 200;
      return '+200 Gold';
  }
}

/* Hilfsfunktionen für die UI */
export function unitPower(run: RunState, unit: UnitInstance): number {
  const c = computeUnit(unit, { relicIds: run.relicIds, team: teamUnits(run) });
  return Math.round(c.stats.atk * 2 + c.stats.hp * 0.25 + c.stats.def * 1.5 + c.stats.speed * 30);
}

export function nextTierLabel(unit: UnitInstance): string {
  const max = CLASSES[unit.classId].evolutions.length;
  if (unit.tier >= max) return 'Maximale Stufe';
  return evolutionOf(unit.classId, unit.tier + 1).name;
}

export function nextTierAbilities(unit: UnitInstance): string[] {
  const max = CLASSES[unit.classId].evolutions.length;
  if (unit.tier >= max) return [];
  return evolutionOf(unit.classId, unit.tier + 1).abilityIds
    .filter((id) => !evolutionOf(unit.classId, unit.tier).abilityIds.includes(id))
    .map((id) => ABILITIES[id]?.name ?? id);
}

export function classRequirementText(req: ClassId[] | undefined): string {
  if (!req || !req.length) return 'Alle Klassen';
  return req.map((c) => CLASSES[c].name).join(', ');
}

export function itemFitsUnit(unit: UnitInstance, itemId: string): boolean {
  return classMatches(unit.classId, ITEMS[itemId]?.classReq);
}

export function bossOfRegion(regionId: number): string {
  return ENEMIES[REGION_MAP[regionId]?.bossId]?.name ?? '';
}

export function pendingRewardNodeType(run: RunState): NodeType | null {
  return currentNode(run)?.type ?? null;
}
