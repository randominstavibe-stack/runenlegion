import { CLASSES, classMatches, evolutionOf } from '../data/classes';
import { ITEMS } from '../data/items';
import { IMPRINTS, RELICS } from '../data/relics';
import { SYNERGIES } from '../data/synergies';
import { passiveSet } from '../data/passives';
import type {
  ClassId,
  Row,
  StatMods,
  Stats,
  SynergyDef,
  SynergyTier,
  UnitInstance,
} from '../types';
import { EQUIP_SLOTS } from '../types';

/**
 * ZENTRALE Werteberechnung.
 * Sowohl Kampf als auch Tooltips verwenden ausschließlich diese Funktionen –
 * dadurch können angezeigte und tatsächliche Werte nicht auseinanderlaufen.
 */

export interface StatSource {
  label: string;
  mods: StatMods;
}

export interface SynergyState {
  def: SynergyDef;
  count: number;
  tier: SynergyTier | null;
  row: Row;
}

export interface RunContext {
  relicIds: string[];
  team: UnitInstance[];
  /** Klasse der Einheit (für Relikt-Scope) */
}

export function emptyStats(): Stats {
  return { hp: 0, atk: 0, def: 0, speed: 0, crit: 0, critDmg: 1.5, lifesteal: 0, healPower: 0 };
}

export function addMods(target: StatMods, add: StatMods): StatMods {
  const out: StatMods = { ...target };
  for (const key of Object.keys(add) as (keyof StatMods)[]) {
    out[key] = (out[key] ?? 0) + (add[key] ?? 0);
  }
  return out;
}

/** Level-Wachstum: Einheitenlevel verbessert Grundwerte (max. Level 15). */
export function levelGrowth(level: number) {
  const l = Math.max(1, Math.min(15, level));
  return {
    hp: 1 + 0.1 * (l - 1),
    atk: 1 + 0.09 * (l - 1),
    def: 1 + 0.08 * (l - 1),
    speed: 1 + 0.012 * (l - 1),
  };
}

export function applyMods(base: Stats, mods: StatMods): Stats {
  const hp = Math.max(1, Math.round((base.hp + (mods.hpFlat ?? 0)) * (1 + (mods.hpPct ?? 0))));
  const atk = Math.max(1, Math.round((base.atk + (mods.atkFlat ?? 0)) * (1 + (mods.atkPct ?? 0))));
  const def = Math.max(0, Math.round((base.def + (mods.defFlat ?? 0)) * (1 + (mods.defPct ?? 0))));
  const speed = Math.max(0.3, Number((base.speed * (1 + (mods.speedPct ?? 0))).toFixed(3)));
  return {
    hp,
    atk,
    def,
    speed,
    crit: Math.min(0.85, Math.max(0, Number((base.crit + (mods.critFlat ?? 0)).toFixed(3)))),
    critDmg: Number((base.critDmg + (mods.critDmgFlat ?? 0)).toFixed(3)),
    lifesteal: Math.min(0.75, Math.max(0, Number((base.lifesteal + (mods.lifestealFlat ?? 0)).toFixed(3)))),
    healPower: Number((base.healPower + (mods.healPowerFlat ?? 0)).toFixed(3)),
  };
}

/** Synergien anhand der aktiven Gruppenklassen. */
export function computeSynergies(team: UnitInstance[]): SynergyState[] {
  const out: SynergyState[] = [];
  for (const syn of SYNERGIES) {
    const members = team.filter((u) => CLASSES[u.classId].tags.some((t) => syn.tags.includes(t)));
    const count = members.length;
    if (count < syn.tiers[0].count) {
      out.push({ def: syn, count, tier: null, row: CLASSES[team[0]?.classId ?? 'warrior'].row });
      continue;
    }
    let active = syn.tiers[0];
    for (const t of syn.tiers) if (count >= t.count) active = t;
    out.push({ def: syn, count, tier: active, row: CLASSES[team[0]?.classId ?? 'warrior'].row });
  }
  return out;
}

function synergyApplies(tier: SynergyTier, unit: UnitInstance, row: Row): boolean {
  if (!tier.scope || tier.scope === 'all') return true;
  if (tier.scope === 'front' || tier.scope === 'back') return tier.scope === row;
  return (tier.scope as ClassId[]).includes(unit.classId);
}

export interface ComputedUnit {
  unit: UnitInstance;
  classId: ClassId;
  tier: number;
  evolution: ReturnType<typeof evolutionOf>;
  row: Row;
  maxHp: number;
  stats: Stats;
  mods: StatMods;
  sources: StatSource[];
  synergies: SynergyState[];
  equipmentIds: string[];
  teamShieldStart: number;
}

export function computeUnit(unit: UnitInstance, ctx: RunContext): ComputedUnit {
  const cls = CLASSES[unit.classId];
  const evo = evolutionOf(unit.classId, unit.tier);
  const growth = levelGrowth(unit.level);
  const base: Stats = {
    ...evo.stats,
    hp: Math.round(evo.stats.hp * growth.hp),
    atk: Math.round(evo.stats.atk * growth.atk),
    def: Math.round(evo.stats.def * growth.def),
    speed: Number((evo.stats.speed * growth.speed).toFixed(3)),
  };
  const sources: StatSource[] = [];
  let mods: StatMods = {};

  const equipIds = EQUIP_SLOTS.map((s) => unit.equipment[s]).filter((id): id is string => !!id);
  for (const id of equipIds) {
    const item = ITEMS[id];
    if (!item) continue;
    if (!classMatches(unit.classId, item.classReq)) continue;
    mods = addMods(mods, item.stats);
    sources.push({ label: item.name, mods: item.stats });
  }

  for (const id of unit.imprints) {
    const imp = IMPRINTS[id];
    if (!imp) continue;
    mods = addMods(mods, imp.stats);
    sources.push({ label: imp.name, mods: imp.stats });
  }

  for (const id of ctx.relicIds) {
    const relic = RELICS[id];
    if (!relic) continue;
    for (const eff of relic.effects) {
      if (eff.kind !== 'stat') continue;
      const applies =
        eff.scope === 'all' || (Array.isArray(eff.scope) && eff.scope.includes(unit.classId));
      if (!applies) continue;
      mods = addMods(mods, { [eff.stat]: eff.value } as StatMods);
      sources.push({ label: relic.name, mods: { [eff.stat]: eff.value } as StatMods });
    }
  }

  const passive = passiveSet(unit.classId, unit.tier);
  if (passive.mods) {
    mods = addMods(mods, passive.mods);
    sources.push({ label: 'Passiv', mods: passive.mods });
  }

  const synergies = computeSynergies(ctx.team);
  const ownSynergies: SynergyState[] = [];
  for (const s of synergies) {
    if (!s.tier) continue;
    if (!CLASSES[unit.classId].tags.some((t) => s.def.tags.includes(t))) continue;
    ownSynergies.push(s);
    if (s.tier.stats && synergyApplies(s.tier, unit, cls.row)) {
      mods = addMods(mods, s.tier.stats);
      sources.push({ label: `Synergie: ${s.def.name}`, mods: s.tier.stats });
    }
  }

  const stats = applyMods(base, mods);
  let teamShieldStart = 0;
  for (const s of synergies) {
    if (!s.tier) continue;
    if (s.tier.extra === 'shieldStart' && s.tier.value) {
      if (CLASSES[unit.classId].tags.some((t) => s.def.tags.includes(t))) teamShieldStart += s.tier.value;
    }
  }
  for (const h of passive.hooks) {
    if (h.kind === 'teamShieldStart') teamShieldStart += h.value;
  }

  return {
    unit,
    classId: unit.classId,
    tier: unit.tier,
    evolution: evo,
    row: cls.row,
    maxHp: stats.hp,
    stats,
    mods,
    sources,
    synergies: ownSynergies,
    equipmentIds: equipIds,
    teamShieldStart,
  };
}

/** Relikt-Hilfsfunktionen – zentral, damit alle Systeme dieselben Werte nutzen. */
export function relicValue(relicIds: string[], kind: 'goldMult' | 'spinCostMult' | 'teamSize' | 'damageVsBoss' | 'healingMult' | 'startShield' | 'reviveOnce' | 'extraAbsorbPoints'): number {
  let total = 0;
  for (const id of relicIds) {
    const relic = RELICS[id];
    if (!relic) continue;
    for (const eff of relic.effects) {
      if (eff.kind === kind) total += eff.value;
    }
  }
  return total;
}

export function teamSizeCap(relicIds: string[]): number {
  return 5 + relicValue(relicIds, 'teamSize');
}

export function computeTeam(team: (UnitInstance | null)[], relicIds: string[], teamSize: number) {
  const present = team.filter((u): u is UnitInstance => !!u);
  return present.slice(0, teamSize).map((u) => computeUnit(u, { relicIds, team: present }));
}

export function totalStats(units: ComputedUnit[]) {
  return units.reduce(
    (acc, u) => ({
      hp: acc.hp + u.maxHp,
      atk: acc.atk + u.stats.atk,
      def: acc.def + u.stats.def,
    }),
    { hp: 0, atk: 0, def: 0 },
  );
}
