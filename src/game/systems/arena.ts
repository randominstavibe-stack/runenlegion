import type { ClassId, EnemySpriteKind, Formation, ProjectileKind, Row, Vec2 } from '../types';

/**
 * Geometrie und Verhaltensprofile der Kampfarena.
 *
 * Die Arena ist ein rechteckiges Schlachtfeld in logischen Koordinaten
 * (1000 × 560). Einheiten stehen mit den Füßen auf (x, y). Die eigene Gruppe
 * startet links, die Gegner rechts. Alle Systeme (Simulation, Aufstellung,
 * Darstellung) verwenden ausschließlich diese Koordinaten.
 */

export const ARENA_WIDTH = 1000;
export const ARENA_HEIGHT = 560;

/**
 * Starre 60/40-Teilung: Die Tiefenlinie liegt bei 60 % der Höhe. Das
 * Playfield ist das untere 40-%-Band. Alle Aufstellungs- und Bewegungsgrenzen
 * werden aus dieser einen Linie abgeleitet, damit Bild, Zonen und Reihen
 * nicht auseinanderlaufen können.
 */
export const PLAYFIELD_TOP = Math.round(ARENA_HEIGHT * 0.6);

/** Erlaubter Aufstellungsbereich der eigenen Gruppe (linke Seite). */
export const PLAYER_ZONE = {
  x0: 70,
  x1: 350,
  y0: PLAYFIELD_TOP + 14,
  y1: ARENA_HEIGHT - 20,
};
/** Gegnerischer Aufstellungsbereich (rechte Seite). */
export const ENEMY_ZONE = {
  x0: 650,
  x1: 930,
  y0: PLAYFIELD_TOP + 14,
  y1: ARENA_HEIGHT - 20,
};

/** Bewegungsgrenzen während des Kampfes (etwas weiter als die Zonen). */
export const BATTLE_BOUNDS = {
  x0: 55,
  x1: 945,
  y0: PLAYFIELD_TOP + 8,
  y1: ARENA_HEIGHT - 8,
};

/** Körperradius für Kollisionen und Aufstellungsabstände. */
export const UNIT_RADIUS = 30;
export const MIN_DISTANCE = UNIT_RADIUS * 2 + 18;

export type ArenaRole = 'tank' | 'melee' | 'assassin' | 'ranged' | 'support';

export interface ArenaProfile {
  role: ArenaRole;
  /** Reichweite für Grundangriffe und Fähigkeiten */
  range: number;
  /** Wunschabstand zum Ziel (Fernkämpfer halten Abstand) */
  preferred: number;
  /** Bewegung in Arena-Pixeln pro Sekunde */
  speed: number;
  /** Grundangriff als Projektil? */
  projectile: ProjectileKind | null;
  /** Ab hier weicht die Einheit zurück */
  panic: number;
  /** Chance, einen Treffer zu blocken (Schildträger) */
  block: number;
  /** Chance, einem Angriff seitlich auszuweichen */
  dodge: number;
  /** Wie weit die Einheit vorrücken darf (0..1 der Arena) */
  aggression: number;
}

const MELEE = (range: number, speed: number): ArenaProfile => ({
  role: 'melee',
  range,
  preferred: range * 0.7,
  speed,
  projectile: null,
  panic: 0,
  block: 0,
  dodge: 0,
  aggression: 1,
});

const RANGED = (range: number, speed: number, projectile: ProjectileKind, role: ArenaRole = 'ranged'): ArenaProfile => ({
  role,
  range,
  preferred: range * 0.82,
  speed,
  projectile,
  panic: 190,
  block: 0,
  dodge: 0.18,
  aggression: 0.55,
});

/** Verhaltensprofil je Klasse – bestimmt Reichweite, Tempo und Bewegung. */
export function profileFor(classId: ClassId | undefined, tier: number): ArenaProfile {
  switch (classId) {
    case 'warrior':
      return {
        ...MELEE(94, 150),
        role: 'tank',
        block: tier >= 2 ? 0.22 : 0.12,
        panic: 0,
      };
    case 'paladin':
      return { ...MELEE(96, 138), role: 'tank', block: 0.26 };
    case 'berserker':
      return { ...MELEE(92, 168), dodge: 0.06 };
    case 'assassin':
      return {
        ...MELEE(86, 262),
        role: 'assassin',
        dodge: 0.26,
        aggression: 1,
      };
    case 'ranger':
      return { ...RANGED(360, 118, 'arrow'), dodge: 0.22 };
    case 'mage':
      return { ...RANGED(320, 104, 'arcane'), dodge: 0.16 };
    case 'healer':
      return { ...RANGED(300, 108, 'holy', 'support'), dodge: 0.14 };
    case 'summoner':
      return { ...RANGED(310, 112, 'shadow', 'support'), dodge: 0.14 };
    default:
      return MELEE(76, 140);
  }
}

const ENEMY_RANGED: Partial<Record<EnemySpriteKind, { range: number; projectile: ProjectileKind }>> = {
  shaman: { range: 330, projectile: 'shadow' },
  darkmage: { range: 340, projectile: 'shadow' },
  imp: { range: 260, projectile: 'fire' },
  dragon: { range: 320, projectile: 'fire' },
  treant: { range: 250, projectile: 'nature' },
  golem: { range: 130, projectile: 'rock' },
  wraith_devourer: { range: 300, projectile: 'soul' },
};

/** Gegnerprofile werden aus dem Sprite-Typ abgeleitet (Nah-/Fernkämpfer). */
export function enemyProfile(sprite: EnemySpriteKind | null, isBoss: boolean): ArenaProfile {
  const ranged = sprite ? ENEMY_RANGED[sprite] : undefined;
  if (ranged) {
    return {
      role: 'ranged',
      range: ranged.range,
      preferred: ranged.range * 0.8,
      speed: isBoss ? 96 : 92,
      projectile: ranged.projectile,
      panic: 170,
      block: 0,
      dodge: isBoss ? 0.06 : 0.12,
      aggression: 0.6,
    };
  }
  const tank = sprite === 'demon_tyrant' || sprite === 'bone_colossus';
  return {
    role: tank ? 'tank' : 'melee',
    range: sprite === 'golem' || tank ? 110 : 92,
    preferred: 70,
    speed: isBoss ? 118 : 148,
    projectile: null,
    panic: 0,
    block: sprite === 'demon_tyrant' ? 0.32 : sprite === 'bone_colossus' ? 0.18 : sprite === 'knight' ? 0.2 : 0,
    dodge: sprite === 'wolf' ? 0.14 : 0,
    aggression: 1,
  };
}

/** Projektil zur Klasse/Element-Kombination. */
export function projectileFor(
  classId: ClassId | undefined,
  element: string,
  fallback: ProjectileKind | null,
): ProjectileKind | null {
  if (!fallback && element === 'physical') return null;
  switch (element) {
    case 'fire':
      return 'fire';
    case 'ice':
      return 'ice';
    case 'lightning':
      return 'lightning';
    case 'arcane':
      return 'arcane';
    case 'shadow':
      return 'shadow';
    case 'holy':
      return 'holy';
    case 'nature':
      return 'nature';
    default:
      if (classId === 'ranger') return 'arrow';
      return fallback;
  }
}

/* ---------------------------------------------------------------- */
/* Aufstellung                                                       */
/* ---------------------------------------------------------------- */

/** Spalten der Standardaufstellung: vorne rechts, hinten links. */
const FRONT_X = [330, 252];
const BACK_X = [94, 174];

export interface FormationUnit {
  id: string;
  classId: ClassId;
}

/**
 * Standardaufstellung: Nahkämpfer nach vorne (rechte Kante der Zone),
 * Fernkämpfer und Unterstützer nach hinten, vertikal versetzt.
 */
export function defaultFormation(units: FormationUnit[]): Formation {
  const formation: Formation = {};
  let front = 0;
  let back = 0;
  const sorted = [...units].sort((a, b) => {
    const ra = profileFor(a.classId, 1).role;
    const rb = profileFor(b.classId, 1).role;
    const rank = (r: ArenaRole) => (r === 'tank' || r === 'melee' ? 0 : r === 'assassin' ? 1 : 2);
    return rank(ra) - rank(rb);
  });
  for (const unit of sorted) {
    const profile = profileFor(unit.classId, 1);
    const isFront = profile.role === 'tank' || profile.role === 'melee' || profile.role === 'assassin';
    const index = isFront ? front++ : back++;
    const x = isFront ? FRONT_X[index % FRONT_X.length] : BACK_X[index % BACK_X.length];
    const y = PLAYER_ZONE.y0 + 16 + (index % 3) * 80;
    formation[unit.id] = { x, y };
  }
  return formation;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function clampToPlayerZone(x: number, y: number): Vec2 {
  return {
    x: clamp(x, PLAYER_ZONE.x0, PLAYER_ZONE.x1),
    y: clamp(y, PLAYER_ZONE.y0, PLAYER_ZONE.y1),
  };
}

export function inPlayerZone(x: number, y: number): boolean {
  return (
    x >= PLAYER_ZONE.x0 - 1 &&
    x <= PLAYER_ZONE.x1 + 1 &&
    y >= PLAYER_ZONE.y0 - 1 &&
    y <= PLAYER_ZONE.y1 + 1
  );
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Position frei verschieben – mit Kollisionsauflösung gegen andere Einheiten. */
export function moveUnit(
  formation: Formation,
  unitId: string,
  target: Vec2,
  others: { id: string }[],
): Formation {
  const next: Formation = { ...formation };
  const clamped = clampToPlayerZone(target.x, target.y);
  let { x, y } = clamped;
  // Kollision: sanft ausweichen, damit keine zwei Einheiten übereinander stehen
  for (let iter = 0; iter < 6; iter++) {
    let moved = false;
    for (const other of others) {
      if (other.id === unitId) continue;
      const pos = formation[other.id];
      if (!pos) continue;
      const dx = x - pos.x;
      const dy = y - pos.y;
      const dist = Math.hypot(dx, dy);
      if (dist >= MIN_DISTANCE) continue;
      const norm = dist < 0.001 ? { x: 1, y: 0 } : { x: dx / dist, y: dy / dist };
      const push = (MIN_DISTANCE - Math.max(dist, 0.001)) * 0.9;
      let nx = clamp(x + norm.x * push, PLAYER_ZONE.x0, PLAYER_ZONE.x1);
      let ny = clamp(y + norm.y * push, PLAYER_ZONE.y0, PLAYER_ZONE.y1);
      // An der Zonenkante kann der Stoß vollständig geklemmt werden. Dann
      // weicht die Einheit entlang der Achse mit mehr Platz aus, statt auf
      // der anderen stehen zu bleiben.
      if (Math.hypot(nx - pos.x, ny - pos.y) <= dist + 0.5) {
        const verticalRoom = y >= pos.y ? PLAYER_ZONE.y1 - pos.y : pos.y - PLAYER_ZONE.y0;
        const horizontalRoom = x >= pos.x ? PLAYER_ZONE.x1 - pos.x : pos.x - PLAYER_ZONE.x0;
        if (verticalRoom >= horizontalRoom) {
          nx = x;
          ny = clamp(
            pos.y + (y >= pos.y ? MIN_DISTANCE : -MIN_DISTANCE),
            PLAYER_ZONE.y0,
            PLAYER_ZONE.y1,
          );
        } else {
          ny = y;
          nx = clamp(
            pos.x + (x >= pos.x ? MIN_DISTANCE : -MIN_DISTANCE),
            PLAYER_ZONE.x0,
            PLAYER_ZONE.x1,
          );
        }
      }
      x = nx;
      y = ny;
      moved = true;
    }
    if (!moved) break;
  }
  next[unitId] = { x, y };
  return next;
}

/**
 * Vollständige, gültige Aufstellung für eine Gruppe: fehlende Einheiten
 * erhalten ihre Standardposition, ungültige Werte werden korrigiert.
 */
export function resolveFormation(units: FormationUnit[], formation: Formation | undefined): Formation {
  const defaults = defaultFormation(units);
  const out: Formation = {};
  for (const unit of units) {
    const wanted = formation?.[unit.id];
    // Alte Spielstände können Positionen aus der früheren, höheren Arena
    // enthalten. Statt sie an den neuen Rand zu klemmen (wodurch die Reihen
    // zusammenrutschen würden), fallen sie auf die Standardaufstellung zurück.
    out[unit.id] = wanted && inPlayerZone(wanted.x, wanted.y)
      ? { ...wanted }
      : { ...defaults[unit.id] };
  }
  // Überlappungen auflösen (deterministisch in Reihenfolge der Einheiten)
  const placed: string[] = [];
  for (const unit of units) {
    const pos = moveUnit(out, unit.id, out[unit.id], units.filter((u) => placed.includes(u.id)));
    out[unit.id] = pos[unit.id];
    placed.push(unit.id);
  }
  return out;
}

/** Reihe ergibt sich aus der tatsächlichen Position: vorne = mehr Schutz, hinten = mehr Schaden. */
export function rowFromX(x: number): Row {
  return x >= (PLAYER_ZONE.x0 + PLAYER_ZONE.x1) / 2 ? 'front' : 'back';
}

/** Gegneraufstellung rechts – vertikal versetzt, Nahkämpfer vor den Magiern. */
export function enemyStartPosition(
  index: number,
  total: number,
  profile: ArenaProfile,
  isBoss: boolean,
): Vec2 {
  if (isBoss) return { x: 790, y: PLAYER_ZONE.y0 + 80 };
  // Zwei versetzte Spalten: Nahkämpfer weiter vorne, Zauberwirker dahinter.
  // Die Spalten sind um eine halbe Zeile versetzt, damit sich die Sprites nicht überdecken.
  const column = index % 2;
  const rowIdx = Math.floor(index / 2);
  const y = clamp(
    PLAYER_ZONE.y0 + 16 + rowIdx * 66 + column * 33,
    ENEMY_ZONE.y0 + 6,
    ENEMY_ZONE.y1 - 6,
  );
  const x = (profile.role === 'melee' ? 692 : 858) + column * 74;
  void total;
  return { x, y };
}
