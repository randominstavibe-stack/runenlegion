import { CLASSES, CORE_CLASSES } from '../data/classes';
import { ENEMIES } from '../data/enemies';
import { ITEM_LIST, ITEMS } from '../data/items';
import { CORE_LIST, CORES, IMPRINT_LIST, IMPRINTS, RELIC_LIST, RELICS } from '../data/relics';
import { RARITY, RARITY_ORDER, rarityRank } from '../types';
import type {
  ClassId,
  ItemDef,
  Rarity,
  RewardOffer,
  RewardKind,
  ShopOffer,
  UnitInstance,
} from '../types';
import { createRng, hashString, type Rng, weightedPick } from '../rng';

/**
 * Zentrales Belohnungs- und Loot-System. Alle Zufallswerte werden aus einem
 * expliziten Seed abgeleitet, damit Belohnungen beim Neuladen nicht neu
 * ausgewürfelt werden.
 */

export function rollRarity(rng: Rng, bonus = 0): Rarity {
  const entries = RARITY_ORDER.map((r) => ({
    item: r,
    weight: RARITY[r].weight * (1 + bonus * rarityRank(r) * 0.55),
  }));
  return weightedPick(rng, entries);
}

export function rarityPrice(rarity: Rarity): number {
  return { common: 40, uncommon: 70, rare: 120, epic: 200, legendary: 280, mythic: 360, mystic: 460 }[rarity];
}

export function newUnitId(rng: Rng): string {
  return `u_${Math.floor(rng.next() * 1e9).toString(36)}_${Math.floor(rng.next() * 1e9).toString(36)}`;
}

export function createUnit(
  classId: ClassId,
  tier: number,
  level: number,
  rng: Rng,
  absorbPoints = 0,
): UnitInstance {
  const max = CLASSES[classId].evolutions.length;
  const t = Math.max(1, Math.min(max, tier));
  return {
    id: newUnitId(rng),
    classId,
    name: CLASSES[classId].evolutions[t - 1].name,
    level: Math.max(1, Math.min(15, level)),
    xp: 0,
    tier: t,
    absorbPoints,
    hp: 9999,
    equipment: {},
    imprints: [],
    absorbs: 0,
  };
}

function pickItem(rng: Rng, rarity: Rarity, availableClasses: ClassId[]): ItemDef | undefined {
  const pool = ITEM_LIST.filter(
    (i) => i.rarity === rarity && (!i.classReq || i.classReq.some((c) => availableClasses.includes(c))),
  );
  if (pool.length) return rng.pick(pool);
  const fallback = ITEM_LIST.filter((i) => !i.classReq);
  return fallback.length ? rng.pick(fallback) : ITEM_LIST[0];
}

function unitOffer(rng: Rng, rarity: Rarity, regionId: number): RewardOffer {
  // Berserker, Paladin, Heiler und Beschwörer gibt es ausschließlich am
  // Automaten. Belohnungen und Händler führen daher nur die vier Grundklassen.
  const classId = rng.pick(CORE_CLASSES);
  const maxTier = CLASSES[classId].evolutions.length;
  const tierByRarity = { common: 1, uncommon: 1, rare: 2, epic: 2, legendary: 3, mythic: 3, mystic: 4 }[rarity];
  const tier = Math.max(1, Math.min(maxTier, tierByRarity));
  const level = Math.min(15, 1 + Math.floor(regionId * 2) + (rarityRank(rarity) >= 3 ? 2 : 0));
  return {
    id: `r_unit_${Math.floor(rng.next() * 1e9).toString(36)}`,
    kind: 'unit',
    rarity,
    label: CLASSES[classId].evolutions[tier - 1].name,
    desc: `${CLASSES[classId].role} · Stufe ${tier} · Level ${level}`,
    unit: { classId, tier, level, absorbPoints: 0 },
  };
}

function itemOffer(rng: Rng, rarity: Rarity, classes: ClassId[]): RewardOffer {
  const item = pickItem(rng, rarity, classes) ?? ITEM_LIST[0];
  return {
    id: `r_item_${Math.floor(rng.next() * 1e9).toString(36)}`,
    kind: 'item',
    rarity: item.rarity,
    label: item.name,
    desc: item.desc,
    itemId: item.id,
  };
}

function relicOffer(rng: Rng, rarity?: Rarity): RewardOffer {
  const pool = RELIC_LIST.filter((r) => (rarity ? rarityRank(r.rarity) >= rarityRank(rarity) : true));
  const relic = rng.pick(pool.length ? pool : RELIC_LIST);
  return {
    id: `r_relic_${Math.floor(rng.next() * 1e9).toString(36)}`,
    kind: 'relic',
    rarity: relic.rarity,
    label: relic.name,
    desc: relic.desc,
    relicId: relic.id,
  };
}

function coreOffer(rng: Rng, rarity?: Rarity): RewardOffer {
  const pool = CORE_LIST.filter((c) => (rarity ? rarityRank(c.rarity) >= rarityRank(rarity) : true));
  const core = rng.pick(pool.length ? pool : CORE_LIST);
  return {
    id: `r_core_${Math.floor(rng.next() * 1e9).toString(36)}`,
    kind: 'core',
    rarity: core.rarity,
    label: core.name,
    desc: core.desc,
    coreId: core.id,
  };
}

function imprintOffer(rng: Rng, rarity?: Rarity): RewardOffer {
  const pool = IMPRINT_LIST.filter((i) => (rarity ? rarityRank(i.rarity) >= rarityRank(rarity) : true));
  const imp = rng.pick(pool.length ? pool : IMPRINT_LIST);
  return {
    id: `r_imp_${Math.floor(rng.next() * 1e9).toString(36)}`,
    kind: 'imprint',
    rarity: imp.rarity,
    label: imp.name,
    desc: imp.desc,
    imprintId: imp.id,
  };
}

function goldOffer(rng: Rng, depth: number, regionId: number, rarity: Rarity): RewardOffer {
  const amount = Math.round((25 + depth * 7 + regionId * 15) * (1 + rarityRank(rarity) * 0.35));
  return {
    id: `r_gold_${Math.floor(rng.next() * 1e9).toString(36)}`,
    kind: 'gold',
    rarity,
    label: `${amount} Gold`,
    desc: 'Ein Beutel voller Münzen für Händler und den Beschwörungsautomaten.',
    gold: amount,
  };
}

export interface RewardOptions {
  regionId: number;
  depth: number;
  source: 'battle' | 'elite' | 'boss' | 'treasure' | 'event' | 'secret';
  classes: ClassId[];
  seed: number;
  count?: number;
}

export function makeRewards(opts: RewardOptions): RewardOffer[] {
  const rng = createRng(hashString(`reward-${opts.seed}-${opts.source}-${opts.depth}`));
  const bonus =
    opts.source === 'boss' ? 2.4 : opts.source === 'elite' ? 1.5 : opts.source === 'treasure' ? 1.6 : 0.4;
  const count = opts.count ?? 3;
  const kinds: RewardKind[] = ['unit', 'item', 'relic'];
  if (opts.source === 'battle') kinds[2] = rng.chance(0.5) ? 'gold' : 'imprint';
  if (opts.source === 'treasure') kinds[2] = rng.chance(0.5) ? 'imprint' : 'core';
  if (opts.source === 'event') kinds[2] = rng.chance(0.5) ? 'gold' : 'imprint';

  const used = new Set<string>();
  const offers: RewardOffer[] = [];
  for (let i = 0; i < count; i++) {
    const kind = kinds[i % kinds.length];
    const rarity = rollRarity(rng, bonus + (opts.source === 'boss' ? 1 : 0));
    let offer: RewardOffer;
    switch (kind) {
      case 'unit':
        offer = unitOffer(rng, rarity, opts.regionId);
        break;
      case 'item':
        offer = itemOffer(rng, rarity, opts.classes);
        break;
      case 'relic':
        offer = relicOffer(rng, opts.source === 'treasure' ? 'rare' : undefined);
        break;
      case 'core':
        offer = coreOffer(rng);
        break;
      case 'imprint':
        offer = imprintOffer(rng);
        break;
      default:
        offer = goldOffer(rng, opts.depth, opts.regionId, rarity);
    }
    if (used.has(offer.label)) {
      offer = goldOffer(rng, opts.depth, opts.regionId, rarity);
    }
    used.add(offer.label);
    offers.push(offer);
  }
  return offers;
}

export function chestRarity(offers: RewardOffer[]): Rarity {
  return offers.reduce<Rarity>(
    (best, o) => (rarityRank(o.rarity) > rarityRank(best) ? o.rarity : best),
    'common',
  );
}

export function makeShopOffers(
  seed: number,
  regionId: number,
  depth: number,
  classes: ClassId[],
  currentRelics: string[],
): ShopOffer[] {
  const rng = createRng(hashString(`shop-${seed}-${depth}`));
  const offers: ShopOffer[] = [];
  const unitRarity = rollRarity(rng, 0.7 + regionId * 0.25);
  const unit = unitOffer(rng, unitRarity, regionId);
  offers.push({
    id: `s_unit_${offers.length}`,
    kind: 'unit',
    price: Math.round(rarityPrice(unit.rarity) * 1.1),
    label: unit.label,
    desc: unit.desc,
    rarity: unit.rarity,
    unit: unit.unit,
  });

  for (let i = 0; i < 2; i++) {
    const rarity = rollRarity(rng, 0.5 + regionId * 0.3);
    const item = pickItem(rng, rarity, classes);
    if (!item) continue;
    offers.push({
      id: `s_item_${i}`,
      kind: 'item',
      price: Math.round(rarityPrice(item.rarity) * 1.15),
      label: item.name,
      desc: item.desc,
      rarity: item.rarity,
      itemId: item.id,
    });
  }

  const relicPool = RELIC_LIST.filter((r) => !currentRelics.includes(r.id));
  if (relicPool.length) {
    const relic = rng.pick(relicPool);
    offers.push({
      id: 's_relic_0',
      kind: 'relic',
      price: Math.round(rarityPrice(relic.rarity) * 1.2),
      label: relic.name,
      desc: relic.desc,
      rarity: relic.rarity,
      relicId: relic.id,
    });
  }

  const core = rng.pick(CORE_LIST);
  offers.push({
    id: 's_core_0',
    kind: 'core',
    price: Math.round(rarityPrice(core.rarity) * 1.2),
    label: core.name,
    desc: core.desc,
    rarity: core.rarity,
    coreId: core.id,
  });

  const imp = rng.pick(IMPRINT_LIST);
  offers.push({
    id: 's_imp_0',
    kind: 'imprint',
    price: Math.round(rarityPrice(imp.rarity) * 1.1),
    label: imp.name,
    desc: imp.desc,
    rarity: imp.rarity,
    imprintId: imp.id,
  });

  return offers;
}

/** Preis für den Verkauf von Ausrüstung. */
export function sellPrice(itemId: string): number {
  return Math.round((ITEMS[itemId]?.price ?? 40) * 0.5);
}

/** Nur für Anzeigen: Name eines Gegners. */
export function enemyName(id: string): string {
  return ENEMIES[id]?.name ?? id;
}

export const REWARD_LABEL: Record<RewardKind, string> = {
  unit: 'Einheit',
  item: 'Ausrüstung',
  relic: 'Relikt',
  core: 'Core',
  imprint: 'Imprint',
  gold: 'Gold',
  material: 'Ressource',
};

export const RELIC_NAME = (id: string) => RELICS[id]?.name ?? id;
export const CORE_NAME = (id: string) => CORES[id]?.name ?? id;
export const IMPRINT_NAME = (id: string) => IMPRINTS[id]?.name ?? id;
