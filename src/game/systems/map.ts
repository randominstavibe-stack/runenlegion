import { REGION_MAP } from '../data/enemies';
import { createRng, hashString, type Rng } from '../rng';
import type { MapNode, NodeType, RegionMap } from '../types';

/**
 * Prozedurale Abenteuerkarte: drei Spuren, zehn Spalten pro Gebiet.
 * Jeder Knoten ist mit den Nachbarspuren der nächsten Spalte verbunden
 * (Distanz ≤ 1), dadurch gibt es keine Sackgassen und immer mindestens
 * zwei erreichbare Optionen – außer beim finalen Boss.
 */

export const COLUMNS = 10;
export const LANES = 3;

const MID_TYPES: NodeType[] = ['battle', 'elite', 'event', 'shop', 'rest', 'treasure', 'forge', 'altar'];

function nodesForColumn(regionId: number, col: number, rng: Rng): MapNode[] {
  const laneCount = col === COLUMNS - 1 ? 1 : LANES;
  const lanes = col === COLUMNS - 1 ? [1] : [0, 1, 2];
  const nodes: MapNode[] = [];
  for (let i = 0; i < laneCount; i++) {
    const lane = lanes[i];
    let type: NodeType = 'battle';
    if (col === 0) type = 'battle';
    else if (col === COLUMNS - 1) type = 'boss';
    else if (col === 4) type = lane === 1 ? 'elite' : 'battle';
    else if (col === 1) type = rng.chance(0.35) ? 'event' : 'battle';
    else if (col === 2) type = lane === 0 ? 'treasure' : 'battle';
    else if (col === 3) type = lane === 1 ? 'shop' : 'battle';
    else if (col === 5) type = lane === 2 ? 'rest' : 'battle';
    else if (col === 6) type = rng.chance(0.3) ? 'event' : 'battle';
    else if (col === 7) type = lane === 0 ? 'altar' : lane === 1 ? 'forge' : 'elite';
    else type = rng.pick(MID_TYPES);
    if (type === 'forge' && regionId < 2) type = 'battle';
    if (type === 'altar' && regionId < 2) type = 'event';
    nodes.push({
      id: `r${regionId}-c${col}-l${lane}`,
      depth: col,
      lane,
      type,
      next: [],
      visited: false,
      seed: hashString(`node-${regionId}-${col}-${lane}`),
    });
  }
  return nodes;
}

export function generateRegionMap(regionId: number, runSeed: number): RegionMap {
  const rng = createRng(hashString(`map-${regionId}-${runSeed}`));
  const nodes: MapNode[] = [];
  for (let col = 0; col < COLUMNS; col++) {
    nodes.push(...nodesForColumn(regionId, col, rng));
  }
  // Verbindungen: Nachbarspuren der nächsten Spalte
  for (let col = 0; col < COLUMNS - 1; col++) {
    const current = nodes.filter((n) => n.depth === col);
    const next = nodes.filter((n) => n.depth === col + 1);
    for (const node of current) {
      node.next = next.filter((n) => Math.abs(n.lane - node.lane) <= 1).map((n) => n.id);
      if (node.next.length === 0) node.next = [next[0].id];
    }
    // Jeder Knoten der nächsten Spalte muss erreichbar sein
    for (const n of next) {
      const hasIncoming = current.some((c) => c.next.includes(n.id));
      if (!hasIncoming) {
        const nearest = current.reduce((a, b) => (Math.abs(a.lane - n.lane) <= Math.abs(b.lane - n.lane) ? a : b));
        nearest.next.push(n.id);
      }
    }
  }
  // Bossbeschriftung
  const bossId = REGION_MAP[regionId]?.bossId;
  const bossNode = nodes.find((n) => n.type === 'boss');
  if (bossNode && bossId) bossNode.label = REGION_MAP[regionId]?.name;
  const starts = nodes.filter((n) => n.depth === 0).map((n) => n.id);
  return { regionId, nodes, columns: COLUMNS, startNodeIds: starts };
}

export function nodeById(map: RegionMap, id: string | null): MapNode | undefined {
  if (!id) return undefined;
  return map.nodes.find((n) => n.id === id);
}

export function availableFrom(map: RegionMap, nodeId: string | null): string[] {
  if (!nodeId) return [...map.startNodeIds];
  const node = nodeById(map, nodeId);
  return node ? [...node.next] : [];
}

/** Test-/Validierungshelfer: alle Knoten müssen vom Start erreichbar sein. */
export function reachableNodes(map: RegionMap): Set<string> {
  const seen = new Set<string>();
  const queue = [...map.startNodeIds];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = nodeById(map, id);
    if (node) queue.push(...node.next);
  }
  return seen;
}

export const NODE_INFO: Record<NodeType, { label: string; icon: string; desc: string }> = {
  battle: { label: 'Kampf', icon: '⚔', desc: 'Eine Gruppe Gegner versperrt den Weg.' },
  elite: {
    label: 'Elitekampf',
    icon: '☠',
    desc: 'Eine besonders starke Gegnergruppe erwartet dich. Höheres Risiko, dafür bessere Belohnungen.',
  },
  boss: {
    label: 'Boss',
    icon: '♛',
    desc: 'Ein mächtiger Gegner mit eigenen Mechaniken und mehreren Phasen.',
  },
  treasure: {
    label: 'Schatzkammer',
    icon: '🎁',
    desc: 'Eine verschlossene Truhe. Ihre Aura verrät die Seltenheit ihres Inhalts.',
  },
  event: { label: 'Ereignis', icon: '❔', desc: 'Eine unvorhersehbare Begegnung mit einer Entscheidung.' },
  shop: { label: 'Händler', icon: '🪙', desc: 'Kauft Einheiten, Ausrüstung, Relikte und Cores.' },
  rest: {
    label: 'Heilungsstätte',
    icon: '✚',
    desc: 'Heilt deine Gruppe oder stärkt eine einzelne Einheit.',
  },
  forge: {
    label: 'Schmiede',
    icon: '🔨',
    desc: 'Verstärkt Einheiten mit Runensplittern oder webt Imprints.',
  },
  altar: {
    label: 'Mystischer Altar',
    icon: '🔮',
    desc: 'Tauscht Lebenskraft gegen verborgene Macht.',
  },
  secret: { label: 'Geheimkammer', icon: '🗝', desc: 'Ein verborgener Raum mit seltenen Schätzen.' },
  portal: { label: 'Dämonisches Portal', icon: '🌀', desc: 'Ein Riss in der Realität.' },
};
