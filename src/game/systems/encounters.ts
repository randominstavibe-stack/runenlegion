import { ENEMIES, REGIONS } from '../data/enemies';
import { createRng, hashString, shuffle, weightedPick, type Rng } from '../rng';
import type { CombatSetup, MapNode, NodeType } from '../types';

/** Gegner-Begegnungen pro Karte, deterministisch aus Knoten-Seed. */
export function buildEncounter(
  node: MapNode,
  regionId: number,
  runSeed: number,
  depth: number,
  partySize = 1,
): CombatSetup {
  const region = REGIONS.find((r) => r.id === regionId) ?? REGIONS[0];
  const rng: Rng = createRng(hashString(`${runSeed}-${node.id}-encounter`));
  const type: NodeType = node.type;
  const elite = type === 'elite';
  const boss = type === 'boss';

  let enemyIds: string[] = [];
  let enemyName = '';
  let eliteId: string | undefined;

  if (boss) {
    enemyIds = [region.bossId];
    enemyName = ENEMIES[region.bossId]?.name ?? 'Boss';
  } else if (elite) {
    eliteId = weightedPick(rng, region.elitePool.map((id) => ({ item: id, weight: ENEMIES[id]?.boss ? 1 : 6 })));
    const extraCount = Math.min(3, 1 + Math.floor(partySize / 3) + (depth >= 6 ? 1 : 0));
    const extras = Array.from({ length: extraCount }, () => rng.pick(region.enemyPool));
    enemyIds = [eliteId, ...extras];
    enemyName = `Elite: ${ENEMIES[eliteId]?.name ?? 'Unbekannt'}`;
  } else {
    // Die Gegnerzahl richtet sich nach der eigenen Gruppe: eine einzelne Figur
    // trifft zuerst auf einen Gegner, eine volle Legion auf eine volle Reihe.
    const count = Math.min(5, Math.max(1, Math.ceil(partySize * 0.8) + (depth >= 6 ? 1 : 0)));
    enemyIds = Array.from({ length: count }, () => rng.pick(region.enemyPool));
    const names = Array.from(new Set(enemyIds.map((id) => ENEMIES[id]?.name ?? id)));
    enemyName = names.length === 1 ? `${names[0]}-Gruppe` : 'Gegnergruppe';
  }

  // Positionen: Front zuerst, hinten maximal zwei Gegner. Der Elite-Anführer
  // ist der erste Eintrag; sein Marker reist beim Mischen mit, damit eine
  // gleichnamige Extra-Kopie ihn nicht ersetzen kann.
  const arranged = arrangeEnemies(enemyIds, rng, eliteId);

  return {
    nodeId: node.id,
    enemyIds: arranged.ids,
    elite,
    eliteIndex: arranged.eliteIndex,
    boss,
    intro: boss
      ? `${ENEMIES[region.bossId]?.name} betritt die Arena.`
      : elite
        ? 'Eine Elitegruppe stellt sich dir entgegen.'
        : 'Die Gegner haben dich entdeckt.',
    enemyName,
    regionId,
  };
}

function arrangeEnemies(
  ids: string[],
  rng: Rng,
  eliteId?: string,
): { ids: string[]; eliteIndex?: number } {
  const entries = ids.map((id, index) => ({ id, elite: index === 0 && id === eliteId }));
  const front: typeof entries = [];
  const back: typeof entries = [];
  for (const entry of entries) {
    const def = ENEMIES[entry.id];
    if (!def) continue;
    if (def.row === 'back' && back.length < 2) back.push(entry);
    else if (front.length < 3) front.push(entry);
    else back.push(entry);
  }
  const shuffled = shuffle(rng, [...front, ...back]);
  const eliteIndex = shuffled.findIndex((entry) => entry.elite);
  return {
    ids: shuffled.map((entry) => entry.id),
    eliteIndex: eliteIndex >= 0 ? eliteIndex : undefined,
  };
}

export function encounterForNode(
  node: MapNode,
  regionId: number,
  runSeed: number,
  partySize = 1,
): CombatSetup {
  return buildEncounter(node, regionId, runSeed, node.depth, partySize);
}
