/**
 * Deterministisches Zufallssystem (mulberry32).
 * Der Zustand ist eine einzige Zahl und wird im Spielstand gespeichert,
 * damit ein geladener Run exakt dieselben Ergebnisse liefert.
 */

export interface Rng {
  state: number;
  next(): number;
  int(maxExclusive: number): number;
  pick<T>(items: T[]): T;
  chance(p: number): boolean;
  range(min: number, max: number): number;
}

export function createRng(seed: number): Rng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    get state() {
      return s;
    },
    set state(v: number) {
      s = v >>> 0;
    },
    next,
    int(maxExclusive: number) {
      return Math.floor(next() * Math.max(1, maxExclusive));
    },
    pick<T>(items: T[]): T {
      return items[Math.floor(next() * items.length)];
    },
    chance(p: number) {
      return next() < p;
    },
    range(min: number, max: number) {
      return min + next() * (max - min);
    },
  };
}

/** Hash für String->Seed (stable). */
export function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Zieht gewichtet aus Einträgen. */
export function weightedPick<T>(rng: Rng, entries: { item: T; weight: number }[]): T {
  const total = entries.reduce((sum, e) => sum + Math.max(0, e.weight), 0);
  if (total <= 0) return entries[0].item;
  let roll = rng.next() * total;
  for (const entry of entries) {
    roll -= Math.max(0, entry.weight);
    if (roll <= 0) return entry.item;
  }
  return entries[entries.length - 1].item;
}

export function shuffle<T>(rng: Rng, items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
