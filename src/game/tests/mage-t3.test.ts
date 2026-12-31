import { afterAll, describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { ABILITIES } from '../data/abilities';
import { ENEMIES } from '../data/enemies';
import { VFX_SPECS } from '../data/vfx';
import { ultimateFor } from '../data/ultimates';
import { simulateCombat } from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { createRng } from '../rng';
import { renderArena, type RenderInput } from '../../ui/arena/renderer';
import {
  drawMageT3Cast,
  drawMageT3Impact,
  drawPrismProjectile,
} from '../../ui/arena/mageT3Fx';
import { CLASSES } from '../data/classes';
import type { AbilityDef, ActiveStatus, EnemyDef } from '../types';
import { buildArenaView, type ArenaFx, type ArenaProjectileView } from '../../ui/arena/timeline';
import { drawVfxForm } from '../../ui/arena/vfxForm';

/**
 * Magier T3 – neues Kit (Prismenkerker, Konjunktion, Kometenlanze,
 * Ereignishorizont) und seine Pixel-Frame-Animationen.
 */

const FRONT_ID = 'test_mage_t3_front';
const BACK_ID = 'test_mage_t3_back';
const DUMMIES: EnemyDef[] = [
  {
    id: FRONT_ID,
    name: 'Prüfwand',
    sprite: 'slime',
    rarity: 'common',
    element: 'physical',
    row: 'front',
    hp: 8000,
    atk: 0,
    def: 0,
    speed: 0.2,
    crit: 0,
    critDmg: 1,
    abilityIds: [],
    desc: 'Nur für Magier-T3-Tests.',
  },
  {
    id: BACK_ID,
    name: 'Prüfziel',
    sprite: 'slime',
    rarity: 'common',
    element: 'physical',
    row: 'back',
    hp: 8000,
    atk: 0,
    def: 0,
    speed: 0.2,
    crit: 0,
    critDmg: 1,
    abilityIds: [],
    desc: 'Nur für Magier-T3-Tests.',
  },
];

const previousDummies = DUMMIES.map((dummy) => ENEMIES[dummy.id]);
for (const dummy of DUMMIES) ENEMIES[dummy.id] = dummy;

afterAll(() => {
  DUMMIES.forEach((dummy, index) => {
    const previous = previousDummies[index];
    if (previous) ENEMIES[dummy.id] = previous;
    else delete ENEMIES[dummy.id];
  });
});

const STUNNED: ActiveStatus[] = [{ id: 'stun', remaining: 60, stacks: 1, power: 0 }];

const fight = (abilityIds: string[], seed: number, stunned = false) => {
  const unit = createUnit('mage', 3, 20, createRng(seed));
  return simulateCombat({
    players: [{ unit, row: 'front', slot: 0, abilityIds }],
    relicIds: [],
    team: [unit],
    enemies: [FRONT_ID, BACK_ID],
    advLevel: 1,
    elite: false,
    boss: false,
    seed,
    intro: 'Magier-T3-Test',
    enemyStatuses: stunned ? [[{ ...STUNNED[0] }], [{ ...STUNNED[0] }]] : undefined,
  });
};

/** Ereignisse zwischen dem ersten und zweiten Cast derselben Fähigkeit. */
const firstCast = (result: ReturnType<typeof fight>, abilityId: string) => {
  const start = result.events.findIndex(
    (event) => event.type === 'ability' && event.abilityId === abilityId,
  );
  if (start < 0) return [];
  const end = result.events.findIndex(
    (event, index) => index > start && event.type === 'ability' && event.abilityId === abilityId,
  );
  return result.events.slice(start, end === -1 ? undefined : end);
};

const damageOf = (events: ReturnType<typeof firstCast>, abilityId: string) =>
  events.filter((event) => event.type === 'damage' && event.abilityId === abilityId);

const withAbility = <T>(ability: AbilityDef, run: () => T): T => {
  const previous = ABILITIES[ability.id];
  ABILITIES[ability.id] = ability;
  try {
    return run();
  } finally {
    if (previous) ABILITIES[ability.id] = previous;
    else delete ABILITIES[ability.id];
  }
};

const renderFx = (fx: ArenaFx[]): Uint8ClampedArray => {
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view: {
      units: [],
      projectiles: [],
      texts: [],
      fx,
      alivePlayers: 1,
      aliveEnemies: 0,
    },
    theme: 'forest',
    time: 1200,
    deploy: false,
    fxOnly: true,
  } satisfies RenderInput);
  return ctx.getImageData(0, 0, 1000, 560).data;
};

const mass = (data: Uint8ClampedArray, threshold = 10): number => {
  let count = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > threshold) count++;
  return count;
};

const digest = (data: Uint8ClampedArray): number => {
  let h = 2166136261;
  for (let i = 0; i < data.length; i += 4) {
    h = Math.imul(h ^ data[i], 16777619);
    h = Math.imul(h ^ data[i + 1], 16777619);
    h = Math.imul(h ^ data[i + 2], 16777619);
    h = Math.imul(h ^ data[i + 3], 16777619);
  }
  return h >>> 0;
};

/** Zählt fast weiße Pixel in einem Quadrat um (cx, cy). */
const brightIn = (data: Uint8ClampedArray, cx: number, cy: number, half: number): number => {
  let count = 0;
  const x0 = Math.max(0, Math.floor(cx - half));
  const x1 = Math.min(1000, Math.ceil(cx + half));
  const y0 = Math.max(0, Math.floor(cy - half));
  const y1 = Math.min(560, Math.ceil(cy + half));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * 1000 + x) * 4;
      if (data[i + 3] > 180 && data[i] >= 225 && data[i + 1] >= 225 && data[i + 2] >= 225) count++;
    }
  }
  return count;
};

/**
 * Umriss der schwarzen Kernpixel des Lochs (Farbe #05030c). Die Mitte des
 * Umrisses bleibt stabil, auch wenn Schockringe einzelne Kernpixel kreuzen.
 */
const darkCore = (data: Uint8ClampedArray): { mass: number; x: number; y: number; w: number; h: number } => {
  let mass = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] >= 200 && data[i] <= 10 && data[i + 1] <= 8 && data[i + 2] <= 22) {
      const p = i / 4;
      const x = p % 1000;
      const y = Math.floor(p / 1000);
      mass++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return {
    mass,
    x: mass ? (x0 + x1 + 1) / 2 : 0,
    y: mass ? (y0 + y1 + 1) / 2 : 0,
    w: mass ? x1 - x0 + 1 : 0,
    h: mass ? y1 - y0 + 1 : 0,
  };
};

/** Deckungsmasse in einem Rechteck der Arena (x0/y0 inklusive, x1/y1 exklusive). */
const massIn = (data: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number): number => {
  let total = 0;
  for (let y = Math.max(0, y0); y < Math.min(560, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(1000, x1); x++) {
      total += data[(y * 1000 + x) * 4 + 3];
    }
  }
  return Math.round(total / 255);
};

const stageFx = (over: Partial<ArenaFx> & { x: number; y: number; age: number }): ArenaFx => ({
  id: 'stage-check',
  kind: 'ultimate',
  classId: 'mage',
  tier: 3,
  abilityId: 'ult_mage_3',
  ...over,
});

describe('Magier T3: neues Kit', () => {
  it('registriert drei neue Fähigkeiten und entfernt die alten T3-IDs', () => {
    for (const id of ['m3_prismcage', 'm3_conjunction', 'm3_cometlance']) {
      expect(ABILITIES[id], `${id} fehlt`).toBeDefined();
      expect(VFX_SPECS[id], `${id} hat kein VFX-Rezept`).toBeDefined();
    }
    for (const old of ['m3_gravitywell', 'm3_prism', 'm3_chronosphere']) {
      expect(ABILITIES[old], `${old} ist noch registriert`).toBeUndefined();
      expect(VFX_SPECS[old], `${old} hat noch ein VFX-Rezept`).toBeUndefined();
    }
  });

  it('Prismenkerker: zwei Treffer, Rüstungsbruch (4 s) und Betäubung (1 s)', () => {
    const ability = ABILITIES['m3_prismcage'];
    expect(ability.name).toBe('Prismenkerker');
    expect(ability.cooldown).toBe(11);
    expect(ability.effects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'damage', target: 'enemyHighestAtk', power: 0.95, hits: 2 }),
        expect.objectContaining({ kind: 'status', target: 'enemyHighestAtk', status: 'sunder' }),
        expect.objectContaining({ kind: 'status', target: 'enemyHighestAtk', status: 'stun' }),
      ]),
    );
    // Schaden zuerst, damit der eigene Rüstungsbruch den Treffer nicht verstärkt.
    const lastDamageIndex = ability.effects.map((e) => e.kind).lastIndexOf('damage');
    const firstStatusIndex = ability.effects.findIndex((e) => e.kind === 'status');
    expect(lastDamageIndex).toBeLessThan(firstStatusIndex);

    const result = fight(['m3_prismcage'], 7);
    const cast = firstCast(result, 'm3_prismcage');
    const damage = damageOf(cast, 'm3_prismcage');
    expect(damage).toHaveLength(2);
    expect(new Set(damage.map((event) => event.targetUid)).size).toBe(1);
    const sunder = cast.find((event) => event.type === 'status' && event.statusId === 'sunder');
    const stun = cast.find((event) => event.type === 'status' && event.statusId === 'stun');
    expect(sunder, 'Rüstungsbruch fehlt').toBeDefined();
    expect(stun, 'Betäubung fehlt').toBeDefined();
    expect(sunder!.duration).toBe(4);
    expect(stun!.duration).toBe(1);
    expect(cast.indexOf(damage[damage.length - 1])).toBeLessThan(cast.indexOf(sunder!));
    expect(cast.indexOf(sunder!)).toBeLessThan(cast.indexOf(stun!));
  });

  it('Konjunktion: zwei Wellen auf alle Gegner, danach Verwundbarkeit', () => {
    const ability = ABILITIES['m3_conjunction'];
    expect(ability.name).toBe('Konjunktion');
    expect(ability.effects).toEqual([
      expect.objectContaining({ kind: 'damage', target: 'allEnemies', power: 0.68, hits: 2 }),
      expect.objectContaining({ kind: 'status', target: 'allEnemies', status: 'vulnerable', duration: 4.5 }),
    ]);

    const result = fight(['m3_conjunction'], 3);
    const cast = firstCast(result, 'm3_conjunction');
    const damage = damageOf(cast, 'm3_conjunction');
    for (const target of [FRONT_ID, BACK_ID]) {
      expect(damage.filter((event) => event.targetUid?.endsWith(target)), `${target} nicht zweimal getroffen`).toHaveLength(2);
    }
    const lastDamage = cast.lastIndexOf(damage[damage.length - 1]);
    const vulnerable = cast.filter((event) => event.type === 'status' && event.statusId === 'vulnerable');
    expect(vulnerable.map((event) => event.targetUid?.endsWith(FRONT_ID) ? FRONT_ID : BACK_ID).sort()).toEqual([FRONT_ID, BACK_ID].sort());
    for (const status of vulnerable) expect(cast.indexOf(status)).toBeGreaterThan(lastDamage);
  });

  it('Kometenlanze: Hinterlinie, Bonus gegen Betäubte, Kettensprung', () => {
    const ability = ABILITIES['m3_cometlance'];
    expect(ability.name).toBe('Kometenlanze');
    expect(ability.effects).toEqual([
      expect.objectContaining({
        kind: 'damage',
        target: 'enemyBackline',
        power: 1.75,
        bonusVs: { status: 'stun', bonus: 0.5 },
        chain: { power: 0.45 },
      }),
    ]);

    const result = fight(['m3_cometlance'], 21, true);
    const cast = firstCast(result, 'm3_cometlance');
    const damage = damageOf(cast, 'm3_cometlance');
    expect(damage).toHaveLength(2);
    const primary = damage.find((event) => event.mechanic !== 'chain');
    const chained = damage.find((event) => event.mechanic === 'chain');
    expect(primary?.targetUid?.endsWith(BACK_ID), 'Primärziel ist nicht die Hinterlinie').toBe(true);
    expect(chained?.targetUid?.endsWith(FRONT_ID), 'Kettensprung trifft nicht die Vorderlinie').toBe(true);

    // Ohne BonusVs-Klausel trifft dieselbe Lanze gegen dasselbe betäubte Ziel
    // deutlich schwächer (Faktor 1,5, gleicher Seed → gleiche Krit-Würfe).
    const plain: AbilityDef = {
      ...ability,
      id: 'test_cometlance_plain',
      effects: [{ ...ability.effects[0], bonusVs: undefined }],
    };
    withAbility(plain, () => {
      const plainCast = firstCast(fight([plain.id], 21, true), plain.id);
      const plainPrimary = damageOf(plainCast, plain.id).find((event) => event.mechanic !== 'chain');
      const ratio = (primary?.amount ?? 0) / (plainPrimary?.amount ?? 0);
      expect(ratio).toBeGreaterThan(1.4);
      expect(ratio).toBeLessThan(1.6);
    });
  });

  it('Ereignishorizont: Flächenschaden, Rüstungsbruch und kurze Betäubung, Bühne am Ziel', () => {
    const ult = ultimateFor('mage', 3);
    expect(ult.name).toBe('Ereignishorizont');
    expect(ult.cooldown).toBe(12);
    expect(ult.effects).toEqual([
      expect.objectContaining({ kind: 'damage', target: 'allEnemies', power: 2.1 }),
      expect.objectContaining({ kind: 'status', target: 'allEnemies', status: 'sunder', duration: 4 }),
      expect.objectContaining({ kind: 'status', target: 'allEnemies', status: 'stun', duration: 0.75 }),
    ]);
    expect(ult.vfx?.form).toBe('eventhorizon');
    expect(ult.vfx?.stage?.id).toBe('mage_spacefold');
    expect(ult.vfx?.stage?.anchor).toBe('field');
    expect(ult.vfx?.stage?.duration).toBe(1900);
    expect(ult.vfx?.stage?.beats.map((beat) => beat.at)).toEqual(
      expect.arrayContaining([0, 0.18, 0.76]),
    );

    const result = fight([ult.id], 5);
    const cast = firstCast(result, ult.id);
    const castEvent = cast.find((event) => event.type === 'ability' && event.abilityId === ult.id);
    expect(castEvent?.ultimate).toBe(true);
    const damage = damageOf(cast, ult.id);
    for (const target of [FRONT_ID, BACK_ID]) {
      expect(damage.filter((event) => event.targetUid?.endsWith(target))).toHaveLength(1);
      const statuses = cast
        .filter((event) => event.type === 'status' && event.targetUid?.endsWith(target))
        .map((event) => event.statusId);
      expect(statuses).toEqual(expect.arrayContaining(['sunder', 'stun']));
    }
  });

  it('Splitterstrahl bleibt mechanisch gleich und nutzt das Prisma-Projektil', () => {
    const basic = CLASSES.mage.evolutions.find((evo) => evo.tier === 3)!.basic;
    expect(basic.name).toBe('Splitterstrahl');
    expect(basic.vfx?.projectile).toBe('prism');
    expect(basic.vfx?.form).toBe('prismfan');
    expect(basic.power).toBe(0.62);
    expect(basic.hits).toBe(2);
    expect(basic.secondary?.power).toBe(0.3);
    expect(basic.onHit).toEqual({ status: 'mark', chance: 0.2, duration: 4 });
  });
});

describe('Magier T3: Pixel-Frame-Animationen', () => {
  const castSpecs = [
    ['m3_prismcage', 130],
    ['m3_conjunction', 150],
    ['m3_cometlance', 140],
  ] as const;

  it('zeichnet Wirken und Einschlag jeder Fähigkeit über den Renderer', () => {
    expect(mass(renderFx([]))).toBe(0);
    for (const [id, age] of castSpecs) {
      const cast: ArenaFx = {
        id: 'cast-check',
        kind: 'cast',
        x: 240,
        y: 470,
        toX: 620,
        toY: 470,
        classId: 'mage',
        tier: 3,
        abilityId: id,
        age,
      };
      const castData = renderFx([cast]);
      expect(mass(castData), `${id} Wirken zeichnet nichts`).toBeGreaterThan(200);
      expect(digest(renderFx([cast])), `${id} Wirken ist nicht deterministisch`).toBe(digest(castData));
      // Das Wirken bewegt sich: ein anderer Zeitpunkt sieht anders aus.
      expect(digest(renderFx([{ ...cast, age: age + 45 }]))).not.toBe(digest(castData));

      const impact: ArenaFx = {
        id: 'impact-check',
        kind: 'impact',
        x: 620,
        y: 470,
        classId: 'mage',
        tier: 3,
        abilityId: id,
        age: 140,
      };
      const impactData = renderFx([impact]);
      expect(mass(impactData), `${id} Einschlag zeichnet nichts`).toBeGreaterThan(400);
      expect(digest(renderFx([impact])), `${id} Einschlag ist nicht deterministisch`).toBe(digest(impactData));
      // Der Einschlag sitzt sofort am Ziel (der Treffer fällt auf den Tick).
      expect(mass(renderFx([{ ...impact, age: 40 }])), `${id} Einschlag startet zu spät`).toBeGreaterThan(250);
      // Nach Effektende bleibt nichts stehen.
      expect(mass(renderFx([{ ...impact, age: 1500 }])), `${id} läuft nicht aus`).toBe(0);
    }
  });

  it('lässt die Sternfäden der Konjunktion bei der realen Vorlaufzeit am Ziel ankommen', () => {
    // Die Fäden enden lokal bei x = 132, y ≈ -80..-58 (Wirker bei 240/470),
    // also auf dem Schirm bei x ≈ 470–512 und y ≈ 300–370.
    for (const lead of [140, 220]) {
      const cast = (age: number): ArenaFx => ({
        id: 'conj-cast',
        kind: 'cast',
        classId: 'mage',
        tier: 3,
        abilityId: 'm3_conjunction',
        x: 240,
        y: 470,
        toX: 620,
        toY: 470,
        lead,
        age,
      });
      const nearTarget = (age: number) => massIn(renderFx([cast(age)]), 462, 296, 512, 372);
      expect(nearTarget(lead - 6), `Fäden fehlen kurz vor dem Treffer (lead ${lead})`).toBeGreaterThan(20);
      expect(nearTarget(lead + 12), `Fäden laufen über den Treffer hinaus (lead ${lead})`).toBe(0);
    }
  });

  it('zeichnet die Ereignishorizont-Bühne und den Einschlag je Gegner', () => {
    const stage: ArenaFx = {
      id: 'ult-stage',
      kind: 'ultimate',
      classId: 'mage',
      tier: 3,
      abilityId: 'ult_mage_3',
      x: 240,
      y: 470,
      toX: 620,
      toY: 470,
      age: Math.round(0.18 * 1900),
    };
    const data = renderFx([stage]);
    expect(mass(data)).toBeGreaterThan(1500);
    expect(digest(renderFx([stage]))).toBe(digest(data));
    // Der Kollaps bei t = 0,18 ist der helle Höhepunkt.
    const bright = (buf: Uint8ClampedArray) => {
      let count = 0;
      for (let i = 0; i < buf.length; i += 4) if (buf[i] > 235 && buf[i + 1] > 235 && buf[i + 2] > 235 && buf[i + 3] > 180) count++;
      return count;
    };
    const opening = renderFx([{ ...stage, age: Math.round(0.05 * 1900) }]);
    expect(bright(data), 'Kollapsblitz fehlt').toBeGreaterThan(bright(opening));
    // Die Bühne bleibt bis zum Ende sichtbar und ist danach vorbei.
    expect(mass(renderFx([{ ...stage, age: 1850 }]))).toBeGreaterThan(100);
    expect(mass(renderFx([{ ...stage, age: 1950 }]))).toBe(0);

    const impact: ArenaFx = {
      id: 'ult-impact',
      kind: 'impact',
      classId: 'mage',
      tier: 3,
      abilityId: 'ult_mage_3',
      x: 620,
      y: 470,
      strong: true,
      age: 130,
    };
    const impactData = renderFx([impact]);
    expect(mass(impactData)).toBeGreaterThan(250);
    expect(digest(renderFx([impact]))).toBe(digest(impactData));
    expect(mass(renderFx([{ ...impact, age: 900 }]))).toBe(0);
  });

  it('setzt das Loch am Gegner ab – auch bei nahem Ziel und am Rand', () => {
    const cases: [number, number, number, number][] = [
      [114, 370, 222, 363],
      [55, 470, 55, 470],
      [320, 470, 620, 470],
      [900, 470, 820, 470],
    ];
    for (const [x, y, toX, toY] of cases) {
      const data = renderFx([stageFx({ x, y, toX, toY, age: 950 })]);
      const core = darkCore(data);
      const expectX = Math.max(48, Math.min(952, toX));
      const expectY = toY + 2 - 62;
      expect(core.mass, `Kern fehlt bei ${x}->${toX}`).toBeGreaterThan(250);
      expect(core.w, `Kern zu schmal bei ${x}->${toX}`).toBeGreaterThan(40);
      expect(core.h, `Kern zu flach bei ${x}->${toX}`).toBeGreaterThan(40);
      expect(Math.abs(core.x - expectX), `Kern-x bei ${x}->${toX}`).toBeLessThan(3.5);
      expect(Math.abs(core.y - expectY), `Kern-y bei ${x}->${toX}`).toBeLessThan(3.5);
    }
  });

  it('legt den Kollapsblitz auf den echten Trefferzeitpunkt', () => {
    for (const lead of [140, 220, 340]) {
      const at = (age: number) =>
        brightIn(renderFx([stageFx({ x: 240, y: 470, toX: 620, toY: 470, lead, age })]), 620, 410, 80);
      const peak = at(lead);
      const before = at(Math.max(0, lead - 80));
      const after = at(lead + 170);
      expect(peak, `Kollaps fehlt bei lead ${lead}`).toBeGreaterThan(200);
      expect(peak, `Kollaps zu früh bei lead ${lead}`).toBeGreaterThan(before * 1.3);
      expect(peak, `Kollaps zu spät bei lead ${lead}`).toBeGreaterThan(after * 1.3);
    }
  });

  it('lässt die Kometenlanze mit der realen Vorlaufzeit genau beim Treffer ankommen', () => {
    for (const lead of [140, 220]) {
      const castMass = (age: number) =>
        mass(
          renderFx([
            {
              id: 'comet-cast',
              kind: 'cast',
              classId: 'mage',
              tier: 3,
              abilityId: 'm3_cometlance',
              x: 240,
              y: 470,
              toX: 620,
              toY: 470,
              lead,
              age,
            },
          ]),
          0,
        );
      expect(castMass(lead - 30), `Komet fehlt kurz vor dem Treffer (lead ${lead})`).toBeGreaterThan(100);
      expect(castMass(lead + 12), `Komet läuft über den Treffer hinaus (lead ${lead})`).toBe(0);
    }
  });

  it('übernimmt die reale Vorlaufzeit aus dem Kampf in die Zeitleiste', () => {
    const result = fight(['m3_cometlance'], 21, true);
    const castEvent = result.events.find((e) => e.type === 'ability' && e.abilityId === 'm3_cometlance');
    expect(castEvent).toBeDefined();
    const lead = Math.min(220, castEvent!.travelMs ?? 220);
    const hitT = castEvent!.t + lead;
    const hit = result.events.find(
      (e) => e.type === 'damage' && e.abilityId === 'm3_cometlance' && e.t >= hitT - 2 && e.t <= hitT + 2,
    );
    expect(hit, 'Treffer liegt nicht auf Wirken + Vorlauf').toBeDefined();
    const view = buildArenaView(result, hitT - 15);
    const cast = view.fx.find((f) => f.kind === 'cast' && f.abilityId === 'm3_cometlance');
    expect(cast?.lead).toBe(lead);
    expect(cast?.toX).toBe(castEvent!.toX);
  });

  it('synchronisiert Kollaps, Einschlag und Treffer im echten Kampfverlauf', () => {
    const result = fight(['ult_mage_3'], 5);
    const castEvent = result.events.find((e) => e.type === 'ability' && e.abilityId === 'ult_mage_3');
    expect(castEvent?.ultimate).toBe(true);
    const lead = Math.min(340, castEvent!.travelMs ?? 340);
    const hitT = castEvent!.t + lead;
    const hits = result.events.filter(
      (e) => e.type === 'damage' && e.abilityId === 'ult_mage_3' && e.t >= castEvent!.t && e.t <= hitT + 2,
    );
    expect(hits.length, 'kein Ultimate-Treffer gefunden').toBeGreaterThan(0);
    const hitTime = hits[0].t;
    expect(Math.abs(hitTime - hitT)).toBeLessThanOrEqual(1);

    const view = buildArenaView(result, hitTime);
    const ultFx = view.fx.find((f) => f.kind === 'ultimate' && f.abilityId === 'ult_mage_3');
    expect(ultFx, 'Ultimativ-Effekt fehlt in der Zeitleiste').toBeDefined();
    expect(ultFx!.lead).toBe(lead);
    expect(ultFx!.toX).toBe(castEvent!.toX);
    expect(ultFx!.age).toBeGreaterThanOrEqual(lead - 5);
    expect(ultFx!.age).toBeLessThanOrEqual(lead + 5);

    const hx = Math.max(48, Math.min(952, ultFx!.toX ?? 0));
    const hy = (ultFx!.toY ?? 470) + 2 - 62;
    const brightAt = (time: number) => brightIn(renderFx(buildArenaView(result, time).fx), hx, hy, 85);
    const peak = brightAt(hitTime);
    const before = brightAt(hitTime - 90);
    const after = brightAt(hitTime + 180);
    expect(peak, 'Kollaps fehlt beim Treffer').toBeGreaterThan(200);
    expect(peak, 'Kollaps kommt vor dem Treffer').toBeGreaterThan(before * 1.2);
    expect(peak, 'Kollaps kommt nach dem Treffer').toBeGreaterThan(after * 1.2);

    // Nach dem Kollapsblitz steht der schwarze Kern wieder frei: Die
    // Einschlagseffekte der einzelnen Ziele verdecken ihn nicht.
    const afterFlash = buildArenaView(result, hitTime + 280);
    const impactFx = afterFlash.fx.filter((f) => f.kind === 'impact' && f.abilityId === 'ult_mage_3');
    expect(impactFx.length, 'Einschläge fehlen').toBeGreaterThan(0);
    expect(impactFx.some((f) => f.age >= 200 && f.age <= 350), 'Einschlag nicht mehr aktiv').toBe(true);
    const core = darkCore(renderFx(afterFlash.fx));
    expect(core.mass, 'Kern nach dem Blitz verdeckt').toBeGreaterThan(250);
    expect(Math.abs(core.x - hx), 'Kern sitzt nicht am Primärziel').toBeLessThan(3.5);
    expect(Math.abs(core.y - hy), 'Kern sitzt nicht auf der erwarteten Höhe').toBeLessThan(3.5);
  });

  it('zeichnet die neuen Formen auch über drawVfxForm (Rezept-Fallback)', () => {
    for (const form of ['prismcage', 'conjunction', 'cometlance', 'eventhorizon'] as const) {
      for (const [mode, p] of [['cast', 0.5], ['impact', 0.32]] as const) {
        const canvas = createCanvas(700, 480);
        const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
        ctx.fillStyle = '#0b0f16';
        ctx.fillRect(0, 0, 700, 480);
        drawVfxForm(ctx, { form, color: '#9a8cff', accent: '#7fd9ff', size: 58 }, 350, 390, p, mode, 0, 120);
        const data = ctx.getImageData(0, 0, 700, 480).data;
        let changed = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 11 || data[i + 1] !== 15 || data[i + 2] !== 22) changed++;
        }
        expect(changed, `${form} (${mode}) zeichnet über das Rezept nichts`).toBeGreaterThan(40);
      }
    }
  });

  it('zeichnet das Prisma-Projektil des Splitterstrahls', () => {
    const canvas = createCanvas(420, 300);
    const ctx = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = '#10141c';
    ctx.fillRect(0, 0, 420, 300);
    const pr: ArenaProjectileView = {
      uid: 'p1',
      kind: 'prism',
      sourceUid: 'mage-1',
      targetUid: 'enemy-1',
      t0: 0,
      t1: 100,
      x0: 60,
      y0: 170,
      x1: 360,
      y1: 140,
      x: 210,
      y: 155,
      progress: 0.5,
    };
    drawPrismProjectile(ctx, pr);
    const first = ctx.getImageData(0, 0, 420, 300).data;
    let changed = 0;
    for (let i = 0; i < first.length; i += 4) {
      if (first[i] !== 16 || first[i + 1] !== 20 || first[i + 2] !== 28) changed++;
    }
    expect(changed).toBeGreaterThan(80);
    // deterministisch: ein zweiter Aufruf schreibt dieselben Pixel
    const canvas2 = createCanvas(420, 300);
    const ctx2 = canvas2.getContext('2d') as unknown as CanvasRenderingContext2D;
    ctx2.fillStyle = '#10141c';
    ctx2.fillRect(0, 0, 420, 300);
    drawPrismProjectile(ctx2, pr);
    expect(digest(ctx2.getImageData(0, 0, 420, 300).data)).toBe(digest(first));
  });

  it('übernimmt nur die eigenen Fähigkeiten und lässt fremde Effekte beim Renderer', () => {
    const ctx = createCanvas(32, 32).getContext('2d') as unknown as CanvasRenderingContext2D;
    const base = { id: 'x', kind: 'cast', x: 10, y: 10, age: 0 } as const;
    expect(drawMageT3Cast(ctx, { ...base, abilityId: 'm3_prismcage' })).toBe(true);
    expect(drawMageT3Cast(ctx, { ...base, abilityId: 'm4_supernova' })).toBe(false);
    expect(drawMageT3Cast(ctx, { ...base, abilityId: undefined })).toBe(false);
    expect(drawMageT3Impact(ctx, { ...base, kind: 'impact', abilityId: 'm3_cometlance' })).toBe(true);
    expect(drawMageT3Impact(ctx, { ...base, kind: 'impact', abilityId: 'ult_mage_3' })).toBe(true);
    expect(drawMageT3Impact(ctx, { ...base, kind: 'impact', abilityId: 'm4_blackhole' })).toBe(false);
  });
});
