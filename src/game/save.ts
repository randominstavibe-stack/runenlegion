import type { SaveData, Settings } from './types';

/**
 * Versioniertes Speichersystem (localStorage).
 * Bei neuen Spielversionen werden fehlende Felder ergänzt, ohne den Run zu verlieren.
 */

export const SAVE_KEY = 'runenlegion.save.v1';
export const SAVE_VERSION = 1;

export const defaultSettings: Settings = {
  speed: 1,
  reducedMotion: false,
  showTooltips: true,
};

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    meta: { runsStarted: 0, runsWon: 0, bestDepth: 0, bestRegion: 1, unlocks: [] },
    settings: { ...defaultSettings },
    run: null,
  };
}

function storage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/** Ergänzt fehlende Felder (einfache Migration). */
export function migrateSave(raw: unknown): SaveData {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Partial<SaveData> & { version?: number };
  const merged: SaveData = {
    version: SAVE_VERSION,
    meta: { ...base.meta, ...(data.meta ?? {}) },
    settings: { ...base.settings, ...(data.settings ?? {}) },
    run: data.run ?? null,
  };
  if (merged.run) {
    const run = merged.run as typeof merged.run & Record<string, unknown>;
    // Felder, die in älteren Ständen fehlen können
    if (!Array.isArray(run.imprintInventory)) run.imprintInventory = [];
    if (typeof run.combatResolved !== 'boolean') run.combatResolved = false;
    if (typeof run.metaRecorded !== 'boolean') run.metaRecorded = false;
    if (typeof run.altarUsed !== 'boolean') run.altarUsed = false;
    if (run.lastSpin === undefined) run.lastSpin = null;
    if (!Array.isArray(run.rewardOffers)) run.rewardOffers = [];
    if (!Array.isArray(run.shopOffers)) run.shopOffers = [];
    if (!run.formation || typeof run.formation !== 'object') run.formation = {};
    if (!run.stats) {
      run.stats = {
        battlesWon: 0,
        elitesWon: 0,
        bossesWon: 0,
        unitsAbsorbed: 0,
        goldEarned: 0,
        damageDealt: 0,
      };
    }
    if (!Array.isArray(run.team) || run.team.length < 6) {
      const team = Array.from({ length: 6 }, () => null) as typeof run.team;
      for (let i = 0; i < Math.min(6, run.team?.length ?? 0); i++) team[i] = run.team[i];
      run.team = team;
    }
    // `row` war ein alter, nie gelesener Doppelzustand. Die Kampfreihe kommt
    // ausschließlich aus run.formation; alte Saves werden hier bereinigt.
    run.team = run.team.map((slot) =>
      slot && typeof slot === 'object' && typeof slot.unitId === 'string'
        ? { unitId: slot.unitId }
        : null,
    ) as typeof run.team;
    if (!run.materials) run.materials = {};
    if (typeof run.teamSize !== 'number') run.teamSize = 5;
    // Alte Stände können mehr belegte Slots als aktive Plätze enthalten.
    // Diese Einheiten gehören in die Reserve, nicht in einen unsichtbaren Slot.
    run.teamSize = Math.max(1, Math.min(6, Math.floor(run.teamSize)));
    for (let i = run.teamSize; i < run.team.length; i++) run.team[i] = null;
  }
  return merged;
}

export function loadSave(): SaveData {
  const store = storage();
  if (!store) return defaultSave();
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return migrateSave(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

interface TrackPointLike {
  t: number;
  x: number;
  y: number;
  mode: string | null;
}

/**
 * Dünnt die Positionsproben der Arena für den Spielstand aus: halbe Rate und
 * 0,1 px Genauigkeit. Live bleibt die volle Auflösung erhalten; ein
 * fortgesetzter Kampf interpoliert weiterhin über die Proben statt über die
 * alten Bewegungssegmente.
 */
function compactTracks(tracks: Record<string, TrackPointLike[]>): Record<string, TrackPointLike[]> {
  const out: Record<string, TrackPointLike[]> = {};
  for (const [uid, points] of Object.entries(tracks)) {
    if (!Array.isArray(points) || points.length === 0) {
      out[uid] = points;
      continue;
    }
    const compact: TrackPointLike[] = [];
    const sample = (p: TrackPointLike) => ({
      t: p.t,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      mode: p.mode,
    });
    for (let i = 0; i < points.length; i += 2) compact.push(sample(points[i]));
    const last = points[points.length - 1];
    if (compact[compact.length - 1]?.t !== last.t) compact.push(sample(last));
    out[uid] = compact;
  }
  return out;
}

export function persistSave(save: SaveData): void {
  const store = storage();
  if (!store) return;
  try {
    // Die Positionsproben der Arena werden für den Spielstand ausgedünnt,
    // damit ein fortgesetzter Kampf trotzdem den geglätteten Pfad nutzt.
    store.setItem(
      SAVE_KEY,
      JSON.stringify(save, (key, value) => {
        if (key !== 'tracks' || !value || typeof value !== 'object' || Array.isArray(value)) return value;
        return compactTracks(value as Record<string, TrackPointLike[]>);
      }),
    );
  } catch {
    // Speicher voll o. ä. – der Run bleibt im Arbeitsspeicher spielbar.
  }
}

export function clearSave(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(SAVE_KEY);
  } catch {
    // ignorieren
  }
}
