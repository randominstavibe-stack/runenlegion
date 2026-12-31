import { describe, expect, it } from 'vitest';
import { createCanvas } from '@napi-rs/canvas';
import { renderArena, type RenderInput } from '../../ui/arena/renderer';
import { CLASSES } from '../data/classes';
import { ABILITIES } from '../data/abilities';
import { ultimateFor } from '../data/ultimates';
import { VFX_SPECS } from '../data/vfx';
import { STAGE_IDS, STAGE_META } from '../data/stages';
import { damageAt } from '../systems/damage';
import { consumeStatusStacks, simulateCombat } from '../systems/combat';
import { createUnit } from '../systems/rewards';
import { computeUnit } from '../systems/stats';
import { createRng } from '../rng';
import {
  ALL_CLASSES,
  type AbilityEffect,
  type ActiveStatus,
  type ClassId,
  type CombatEvent,
  type VfxSpec,
} from '../types';

/**
 * Abnahme des T3/T4-Neuaufbaus für alle Klassen, die bereits umgebaut sind.
 *
 * Der Test hält die Absprachen der Skizze fest: elf Clips je Klasse, elf
 * eigene Namen und Signaturen, keine T1/T2-Hauptform, zwei eigene Bühnen mit
 * mindestens drei Beats und ein vollständiges VFX-Register. Er prüft bewusst
 * keine Balance.
 */
/** Alle acht Klassen sind umgebaut; die Liste kommt aus der Typquelle. */
const REBUILT = ALL_CLASSES;

const signature = (vfx: VfxSpec) =>
  [
    vfx.form,
    vfx.color ?? '',
    vfx.accent ?? '',
    ...(vfx.layers ?? []).map((layer) => `${layer.form}@${layer.color ?? ''}/${layer.accent ?? ''}`),
  ].join('|');

/** Führt einen Kampf mit genau einem Kit aus, ohne die Klassenmatrix zu duplizieren. */
function fightWithOnly(
  classId: ClassId,
  tier: 3 | 4,
  abilityIds: string[],
  enemies: string[],
  seed: number,
  boss = false,
  advLevel = 10,
  fast = false,
  options: { hp?: number; relicIds?: string[] } = {},
) {
  const originalCooldowns = abilityIds.map((id) => [id, ABILITIES[id]?.cooldown] as const);
  if (fast) for (const id of abilityIds) if (ABILITIES[id]) ABILITIES[id].cooldown = 0.1;
  try {
    const unit = createUnit(classId, tier, 20, createRng(seed));
    if (options.hp != null) unit.hp = Math.max(1, options.hp);
    return simulateCombat({
      players: [{ unit, row: 'front', slot: 0, abilityIds }],
      relicIds: options.relicIds ?? [],
      team: [unit],
      enemies,
      advLevel,
      elite: false,
      boss,
      seed,
      intro: 'Mechanik-Test',
    });
  } finally {
    for (const [id, cooldown] of originalCooldowns) if (cooldown != null) ABILITIES[id].cooldown = cooldown;
  }
}

/**
 * Größte Zahl unterschiedlicher Ziele, die eine Fähigkeit in einer Auslösung
 * trifft. Die Cast-Fenster stammen aus den `ability`-Events: Der Treffer liegt
 * um die gekappte Flugzeit (220 ms, ultimativ 340 ms) nach dem für die
 * Darstellung vorverlegten Event.
 * Gerundete 100-ms-Buckets würden bei schnellen Cooldowns zwei Casts
 * verschmelzen.
 */
function maxTargetsPerCast(events: CombatEvent[], abilityId: string) {
  // Sehr frühe Casts klemmt emit auf t = 0; der Treffer liegt dann vor dem
  // rekonstruierten Anker, aber noch im ersten Fenster. Der nächste Cast kommt
  // frühestens 1,5 s später, daher bleibt die Zuordnung eindeutig.
  const hitTime = (event: CombatEvent) =>
    event.t + Math.min(event.ultimate ? 340 : 220, event.travelMs ?? 0);

  // Je Wirker eigene, nach Trefferzeitpunkt sortierte Cast-Fenster.
  const castsBySource = new Map<string, number[]>();
  for (const event of events) {
    if (event.type !== 'ability' || event.abilityId !== abilityId) continue;
    const source = event.sourceUid ?? '';
    const times = castsBySource.get(source) ?? [];
    times.push(hitTime(event));
    castsBySource.set(source, times);
  }
  for (const times of castsBySource.values()) times.sort((a, b) => a - b);

  const targetsPerCast = new Map<string, Set<string>>();
  for (const event of events) {
    if (event.type !== 'damage' || event.abilityId !== abilityId || !event.targetUid) continue;
    const source = event.sourceUid ?? '';
    const times = castsBySource.get(source);
    if (!times?.length) continue;

    // Ereigniszeiten sind ganze Millisekunden; ±1 ms fängt die Rundung der
    // vorverlegten Ability-Zeit bei gebrochenen Flugzeiten ab.
    const limit = event.t + 1;
    let cast = 0;
    while (cast + 1 < times.length && times[cast + 1] <= limit) cast++;
    const key = `${source}#${cast}`;
    const targets = targetsPerCast.get(key) ?? new Set<string>();
    targets.add(event.targetUid);
    targetsPerCast.set(key, targets);
  }

  return Math.max(0, ...[...targetsPerCast.values()].map((targets) => targets.size));
}

function clipsFor(classId: ClassId) {
  const classDef = CLASSES[classId];
  const evolution = (tier: number) => classDef.evolutions.find((evo) => evo.tier === tier)!;
  const t3 = evolution(3);
  const t4 = evolution(4);
  const ult3 = ultimateFor(classId, 3);
  const ult4 = ultimateFor(classId, 4);
  const clips = [
    { name: t3.basic.name, vfx: t3.basic.vfx, id: `basic_${classId}_3` },
    { name: t4.basic.name, vfx: t4.basic.vfx, id: `basic_${classId}_4` },
    ...[...t3.abilityIds, ...t4.abilityIds].map((id) => ({
      name: ABILITIES[id].name,
      vfx: ABILITIES[id].vfx,
      id,
    })),
    { name: ult3.name, vfx: ult3.vfx, id: ult3.id },
    { name: ult4.name, vfx: ult4.vfx, id: ult4.id },
  ];
  const lowerForms = new Set(
    classDef.evolutions
      .filter((evo) => evo.tier <= 2)
      .flatMap((evo) => [
        evo.basic.vfx.form,
        ...evo.abilityIds.map((id) => ABILITIES[id].vfx?.form),
      ])
      .filter((form): form is NonNullable<typeof form> => !!form),
  );
  return { ult3, ult4, clips, lowerForms };
}

const BASIC_DAMAGE = { attackerRow: 'front' as const, defenderRow: 'front' as const };

describe('Komboregeln des Neuaufbaus', () => {
  it('rechnet detonate als eigenen Multiplikator über den Verbrauch', () => {
    const plain = damageAt(120, 40, 1, BASIC_DAMAGE, 0);
    const detonated = damageAt(120, 40, 1, { ...BASIC_DAMAGE, detonateBonus: 0.36 }, 0);
    expect(detonated / plain).toBeCloseTo(1.36, 2);
  });

  it('verbraucht beim Detonieren alle Stapel und lässt andere Status stehen', () => {
    const target = {
      statuses: [
        { id: 'mark', remaining: 8, stacks: 2, power: 0 },
        { id: 'burn', remaining: 4, stacks: 1, power: 0 },
        { id: 'mark', remaining: 6, stacks: 1, power: 0 },
      ] satisfies ActiveStatus[],
    };
    expect(consumeStatusStacks(target, 'mark')).toBe(3);
    expect(target.statuses.map((status) => status.id)).toEqual(['burn']);
    expect(consumeStatusStacks(target, 'mark')).toBe(0);
  });

  it('hängt detonate an die Marken-Auslöser von Magier und Paladin', () => {
    const blackhole = ABILITIES['m4_blackhole'].effects.find(
      (effect) => effect.kind === 'damage' && effect.target === 'enemyLowest',
    );
    const condemn = ABILITIES['p4_condemn'].effects.find(
      (effect) => effect.kind === 'damage' && effect.target === 'enemyLowest',
    );
    expect(blackhole?.detonate).toEqual({ status: 'mark', perStack: 0.1 });
    expect(condemn?.detonate).toEqual({ status: 'mark', perStack: 0.12 });
  });

  it('lässt den Splitterstrahl auf ein zweites Ziel springen', () => {
    const result = fightWithOnly('mage', 3, [], ['ruins_boss', 'goblin_shaman'], 13, true, 1);
    const targets = new Set(
      result.events
        .filter((event) => event.type === 'damage' && event.abilityId === 'basic_mage_3')
        .map((event) => event.targetUid),
    );
    expect(targets.size).toBeGreaterThanOrEqual(2);
  });

  it('gruppiert Treffer über Cast-Fenster statt über gerundete Zeit-Buckets', () => {
    const cast = (t: number, extra: Partial<CombatEvent> = {}): CombatEvent => ({
      t,
      type: 'ability',
      abilityId: 'test_cast',
      sourceUid: 'caster',
      ...extra,
    });
    const hit = (t: number, targetUid: string, sourceUid = 'caster'): CombatEvent => ({
      t,
      type: 'damage',
      abilityId: 'test_cast',
      sourceUid,
      targetUid,
    });

    // Nach dem ersten Cast greift der Engine-Floor für Abklingzeiten (1,5 s);
    // schnelle Folcasts prüft deshalb nur dieser synthetische Test.
    const cases: { name: string; events: CombatEvent[] }[] = [
      {
        name: 'zwei Casts 10 ms auseinander',
        events: [cast(10), hit(10, 'a'), hit(10, 'b'), cast(20), hit(20, 'a'), hit(20, 'c')],
      },
      {
        name: 'zwei Wirker mit derselben Fähigkeit im selben Tick',
        // Ohne Trennung nach Wirker würden beide Casts zu einem Fenster.
        events: [
          cast(100, { sourceUid: 'a' }),
          hit(100, 'a1', 'a'),
          hit(100, 'a2', 'a'),
          cast(100, { sourceUid: 'b' }),
          hit(100, 'b1', 'b'),
          hit(100, 'b2', 'b'),
        ],
      },
      {
        name: '220 ms Flugzeit bei 100 ms Cast-Abstand',
        // Die vorverlegten Events liegen nur 100 ms auseinander, die Treffer
        // aber 1000 ms und 1100 ms. Ohne Flugzeit fiele der erste Treffer ins
        // zweite Fenster.
        events: [
          cast(780, { travelMs: 220 }),
          hit(1000, 'a'),
          hit(1000, 'b'),
          cast(880, { travelMs: 220 }),
          hit(1100, 'a'),
          hit(1100, 'c'),
        ],
      },
      {
        name: 'gebrochene Flugzeit 150,4 ms mit gerundeten Trefferzeiten',
        // Treffer bei 1000/1100 ms, rekonstruierte Fenster bei 1000,4/1100,4;
        // die ±1-ms-Toleranz hält den zweiten Treffer im zweiten Fenster.
        events: [
          cast(850, { travelMs: 150.4 }),
          hit(1000, 'a'),
          hit(1000, 'b'),
          cast(950, { travelMs: 150.4 }),
          hit(1100, 'a'),
          hit(1100, 'c'),
        ],
      },
      {
        name: 'Ultimative Fähigkeit mit 340 ms statt 220 ms Vorlauf',
        events: [
          cast(0, { ultimate: true, travelMs: 500 }),
          hit(340, 'a'),
          hit(340, 'b'),
          cast(100, { ultimate: true, travelMs: 500 }),
          hit(440, 'a'),
          hit(440, 'c'),
        ],
      },
    ];
    for (const { name, events } of cases) {
      expect(maxTargetsPerCast(events, 'test_cast'), name).toBe(2);
    }

    // Ein größerer Cast muss als eigenes Fenster zählen: 3 und 2 Ziele ergeben
    // 3, nicht 2 (Fenster verworfen) und nicht 5 (Fenster verschmolzen).
    expect(
      maxTargetsPerCast(
        [
          cast(10),
          hit(10, 'a'),
          hit(10, 'b'),
          hit(10, 'c'),
          cast(20),
          hit(20, 'a'),
          hit(20, 'd'),
        ],
        'test_cast',
      ),
    ).toBe(3);
  });

  it('heilt den Leerenriss je Ziel der Hinterlinie', () => {
    const result = fightWithOnly(
      'assassin',
      4,
      ['a4_void'],
      ['ruins_boss', 'goblin_shaman', 'goblin_shaman'],
      5,
      true,
      1,
      true,
    );
    expect(maxTargetsPerCast(result.events, 'a4_void')).toBe(2);
    const heals = result.events.filter((event) => event.type === 'heal' && event.text === 'Leerenriss');
    expect(heals.length).toBeGreaterThanOrEqual(2);
  });

  it('lässt healPerTarget mit Angriff statt mit Heilung skalieren', () => {
    const run = (relicIds: string[]) =>
      fightWithOnly(
        'assassin',
        4,
        ['a4_void'],
        ['ruins_boss', 'goblin_shaman', 'goblin_shaman'],
        5,
        true,
        1,
        true,
        { relicIds },
      );
    const firstHeal = (result: ReturnType<typeof fightWithOnly>) =>
      result.events.find((event) => event.type === 'heal' && event.text === 'Leerenriss')?.amount ?? 0;

    // Vorbedingung: Das Waldherz erhöht Heilung, der Eroberer den Angriff.
    const unit = createUnit('assassin', 4, 20, createRng(5));
    const statsFor = (relicIds: string[]) => computeUnit(unit, { relicIds, team: [unit] }).stats;
    expect(statsFor(['relic_forest_heart']).healPower).toBeGreaterThan(statsFor([]).healPower);
    expect(statsFor(['relic_conqueror']).atk).toBeGreaterThan(statsFor([]).atk);

    const plain = firstHeal(run([]));
    expect(plain).toBeGreaterThan(0);
    // +35 % Heilung ändern nichts; +18 % Angriff erhöhen den Lifesteal,
    // obwohl der Eroberer Heilung um 40 % senkt.
    expect(firstHeal(run(['relic_forest_heart']))).toBe(plain);
    expect(firstHeal(run(['relic_conqueror']))).toBeGreaterThan(plain);
  });

  it('lässt den Blutwirbel auf dem ersten Ziel stärker bluten', () => {
    const result = fightWithOnly('berserker', 3, ['b3_bloodwhirl'], ['ruins_boss'], 7, true, 1, true);
    const bleedEvents = result.events.filter(
      (event) => event.type === 'status' && event.abilityId === 'b3_bloodwhirl' && event.text === 'Blutung',
    );
    const firstTarget = bleedEvents[0]?.targetUid;
    expect(firstTarget).toBeDefined();
    const firstStacks = bleedEvents
      .filter((event) => event.targetUid === firstTarget)
      .map((event) => (event.type === 'status' ? event.stacks ?? 1 : 0));
    expect(Math.max(...firstStacks)).toBeGreaterThanOrEqual(2);
  });

  it('zahlt das Blutopfer vor der Heilung', () => {
    const result = fightWithOnly('berserker', 3, ['b3_laststand'], ['ruins_boss'], 9, true, 1, true);
    const maxHp = result.combatants.find((unit) => unit.classId === 'berserker')?.maxHp ?? 0;
    const due = Math.max(1, Math.round(maxHp * 0.12));
    expect(result.log.some((line) => line.includes(`zahlt ${due} Leben für Blutopfer.`))).toBe(true);
    expect(result.events.some((event) => event.type === 'heal' && event.text === 'Blutopfer')).toBe(true);
  });

  it('meldet bei 1 HP keine Blutopfer-Zahlung', () => {
    // Der Schild hält den Berserker bis zur Auslösung am Leben; geprüft wird
    // nur die Kostenzeile, nicht der Kampfausgang.
    const result = fightWithOnly('berserker', 3, ['b3_laststand'], ['goblin'], 9, false, 1, true, {
      hp: 1,
      relicIds: ['relic_aegis'],
    });
    expect(
      result.events.some((event) => event.type === 'ability' && event.abilityId === 'b3_laststand'),
    ).toBe(true);
    expect(result.log.some((line) => line.includes('zahlt') && line.includes('Blutopfer'))).toBe(false);
  });

  it('loggt bei teilweise fehlendem Leben den tatsächlichen Betrag', () => {
    // Bei 2 HP kann die Zahlung höchstens 1 Leben kosten; der Schild hält
    // den Berserker bis zur Auslösung am Leben.
    const result = fightWithOnly('berserker', 3, ['b3_laststand'], ['goblin'], 9, false, 1, true, {
      hp: 2,
      relicIds: ['relic_aegis'],
    });
    expect(
      result.events.some((event) => event.type === 'ability' && event.abilityId === 'b3_laststand'),
    ).toBe(true);
    const maxHp = result.combatants.find((unit) => unit.classId === 'berserker')?.maxHp ?? 0;
    // Die volle Kostenhöhe liegt deutlich über dem tatsächlich verfügbaren Leben.
    expect(Math.max(1, Math.round(maxHp * 0.12))).toBeGreaterThan(1);
    expect(result.log.some((line) => line.includes('zahlt 1 Leben für Blutopfer.'))).toBe(true);
  });

  it('springt mit der Seuchenlanze auf ein zweites Ziel über', () => {
    const result = fightWithOnly(
      'summoner',
      4,
      ['s4_plaguelance'],
      ['ruins_boss', 'goblin_shaman'],
      11,
      true,
      1,
      true,
    );
    expect(maxTargetsPerCast(result.events, 's4_plaguelance')).toBe(2);
  });

  it('setzt die zusätzlichen Mechaniken der Skizze um', () => {
    const damageOf = (id: string): AbilityEffect => {
      const effect = ABILITIES[id].effects.find((entry) => entry.kind === 'damage');
      if (effect?.kind !== 'damage') throw new Error(`${id} hat keinen Schaden`);
      return effect;
    };
    expect(ABILITIES['b3_laststand'].cost).toBe(0.12);
    expect(ABILITIES['b3_laststand'].effects.find((e) => e.kind === 'heal')?.power).toBeGreaterThan(0.5);
    expect(damageOf('a4_void').target).toBe('enemyBacklineAll');
    expect(damageOf('a4_void').healPerTarget).toBe(0.35);
    expect(damageOf('b3_skullsplitter').chain?.power).toBe(0.5);
    expect(ABILITIES['b3_bloodwhirl'].effects.filter((e) => e.kind === 'status' && e.status === 'bleed')).toHaveLength(2);
    expect(damageOf('s4_soulharvest').healPerTarget).toBe(0.2);
    expect(damageOf('s4_plaguelance').chain).toEqual({
      power: 0.5,
      statuses: ['hex', 'poison'],
      duration: 6,
    });
    expect(ABILITIES['w3_bladerift'].effects.some((e) => e.kind === 'damage' && e.target === 'enemyBackline')).toBe(true);
    expect(CLASSES.mage.evolutions.find((evo) => evo.tier === 3)?.basic.secondary?.power).toBe(0.3);
  });

  it('lässt detonate im echten Kampf nur bei markierten Zielen greifen', () => {
    const condemn = ABILITIES['p4_condemn'].effects.find(
      (effect) => effect.kind === 'damage' && effect.target === 'enemyLowest',
    );
    expect(condemn?.kind).toBe('damage');
    if (condemn?.kind !== 'damage') return;

    const originalDetonate = condemn.detonate;
    const originalCooldown = ABILITIES['p4_condemn'].cooldown;
    const originalEffects = ABILITIES['p4_condemn'].effects;
    const mark: ActiveStatus = { id: 'mark', remaining: 30, stacks: 3, power: 0 };

    const run = (marked: boolean) => {
      const unit = createUnit('paladin', 4, 12, createRng(9));
      const result = simulateCombat({
        players: [{ unit, row: 'front', slot: 0, abilityIds: ['p4_condemn'] }],
        relicIds: [],
        team: [unit],
        enemies: ['goblin_king'],
        advLevel: 5,
        elite: false,
        boss: true,
        seed: 11,
        intro: 'Detonate-Test',
        enemyStatuses: marked ? [[{ ...mark }]] : [[]],
      });
      const firstHit = result.events.find(
        (event) => event.type === 'damage' && event.abilityId === 'p4_condemn',
      );
      return firstHit?.type === 'damage' ? firstHit.amount ?? 0 : 0;
    };

    try {
      ABILITIES['p4_condemn'].cooldown = 0.1;
      const markedWith = run(true);
      condemn.detonate = undefined;
      const markedWithout = run(true);
      condemn.detonate = originalDetonate;
      // Verdammnis markiert seit der T4-Markenökonomie selbst. Für den
      // eigentlichen Detonate-Vergleich wird diese Quelle entfernt, sonst
      // wäre der "unmarkierte" Lauf gar nicht mehr unmarkiert.
      ABILITIES['p4_condemn'].effects = originalEffects.filter(
        (effect) => !(effect.kind === 'status' && effect.status === 'mark'),
      );
      const unmarkedWith = run(false);
      condemn.detonate = undefined;
      const unmarkedWithout = run(false);
      expect(markedWith).toBeGreaterThan(0);
      expect(markedWith).toBeGreaterThan(markedWithout * 1.25);
      expect(unmarkedWith).toBe(unmarkedWithout);
    } finally {
      condemn.detonate = originalDetonate;
      ABILITIES['p4_condemn'].effects = originalEffects;
      ABILITIES['p4_condemn'].cooldown = originalCooldown;
    }
  });
});

/** Rendert eine Ultimate-Bühne ohne Figuren und liefert die Pixel. */
const renderStagePixels = (
  ult: { id: string; vfx?: VfxSpec },
  classId: ClassId,
  x: number,
  toX: number,
  ageRatio: number,
  y = 470,
  toY = y,
) => {
  const stage = ult.vfx!.stage!;
  const canvas = createCanvas(1000, 560);
  const ctx = canvas.getContext('2d');
  renderArena(ctx as unknown as CanvasRenderingContext2D, {
    view: {
      units: [],
      projectiles: [],
      texts: [],
      fx: [
        {
          id: 'stage-check',
          kind: 'ultimate',
          abilityId: ult.id,
          x,
          y,
          toX,
          toY,
          classId,
          tier: 4,
          age: stage.duration * ageRatio,
        },
      ],
      alivePlayers: 1,
      aliveEnemies: 0,
    },
    theme: 'forest',
    time: 1000,
    deploy: false,
    fxOnly: true,
    reducedMotion: true,
  } satisfies RenderInput);
  return ctx.getImageData(0, 0, 1000, 560).data;
};

describe.each(REBUILT)('T3/T4-Neuaufbau: %s', (classId) => {
  const { clips, lowerForms, ult3, ult4 } = clipsFor(classId);

  it('liefert elf Clips mit elf eigenen Namen und Signaturen', () => {
    expect(clips).toHaveLength(11);
    expect(new Set(clips.map((clip) => clip.name)).size).toBe(11);
    expect(new Set(clips.map((clip) => signature(clip.vfx!))).size).toBe(11);
  });

  it('registriert jeden Clip im VFX-Register', () => {
    for (const clip of clips) {
      expect(clip.vfx, `${clip.name} hat kein Rezept`).toBeDefined();
      expect(VFX_SPECS[clip.id], `${clip.name} fehlt im Register`).toBe(clip.vfx);
    }
  });

  it('nutzt als Hauptform keine Form aus T1/T2', () => {
    for (const clip of clips) {
      expect(lowerForms.has(clip.vfx!.form), `${clip.name} nutzt die alte Hauptform ${clip.vfx!.form}`).toBe(false);
    }
  });

  it('gibt T3 und T4 je eine eigene, registrierte Bühne', () => {
    expect(ult3.vfx?.stage, 'T3 hat keine Bühne').toBeDefined();
    expect(ult4.vfx?.stage, 'T4 hat keine Bühne').toBeDefined();
    expect(ult3.vfx?.stage?.id).not.toBe(ult4.vfx?.stage?.id);
    for (const ult of [ult3, ult4]) {
      const stage = ult.vfx!.stage!;
      expect(STAGE_IDS).toContain(stage.id as (typeof STAGE_IDS)[number]);
      expect(stage.prop.length).toBeGreaterThan(0);
      expect(stage.residue.length).toBeGreaterThan(0);
      expect(stage.beats.length).toBeGreaterThanOrEqual(3);
      expect(stage.duration).toBeGreaterThanOrEqual(1500);
      for (let i = 1; i < stage.beats.length; i++) {
        expect(stage.beats[i].at).toBeGreaterThan(stage.beats[i - 1].at);
      }
    }
  });

  const renderStage = (ult: typeof ult3, x: number, toX: number, ageRatio: number) =>
    renderStagePixels(ult, classId, x, toX, ageRatio);

  const alphaMass = (data: Uint8ClampedArray, threshold: number) => {
    let mass = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > threshold) mass++;
    return mass;
  };

  it('hält jede Bühne auch am linken Rand sichtbar', () => {
    for (const ult of [ult3, ult4]) {
      const edge = alphaMass(renderStage(ult, 55, 55, 0.5), 20);
      const center = alphaMass(renderStage(ult, 240, 240, 0.5), 20);
      expect(edge, `${ult.id} verschwindet am Rand`).toBeGreaterThan(center * 0.12);
    }
  });

  it('verankert wirkergebundene Bühnen am Wirker, statt sie einzurücken', () => {
    for (const ult of [ult3, ult4]) {
      const stage = ult.vfx!.stage!;
      const meta = STAGE_META[stage.id as (typeof STAGE_IDS)[number]];
      expect(meta, `${stage.id} fehlt in STAGE_META`).toBeDefined();
      if (stage.anchor !== 'caster') continue;
      const data = renderStage(ult, 55, 55, 0.5);
      let mass = 0;
      let weightedX = 0;
      let upperMass = 0;
      let upperX = 0;
      for (let y = 0; y < 560; y++) {
        for (let x = 0; x < 1000; x++) {
          const a = data[(y * 1000 + x) * 4 + 3];
          if (a < 40) continue;
          mass += a;
          weightedX += x * a;
          if (y < 360) {
            upperMass += a;
            upperX += x * a;
          }
        }
      }
      expect(mass, `${stage.id} zeichnet nichts`).toBeGreaterThan(1000);
      const center = upperMass ? upperX / upperMass : weightedX / mass;
      expect(center, `${stage.id} löst sich vom Wirker`).toBeGreaterThan(55 - meta.half);
      expect(center, `${stage.id} löst sich vom Wirker`).toBeLessThan(55 + meta.half);
    }
  });

  it('zeichnet beide Bühnen als sichtbare Figur', () => {
    for (const ult of [ult3, ult4]) {
      const stage = ult.vfx!.stage!;
      expect(
        alphaMass(renderStage(ult, 320, 620, 0.55), 0),
        `${stage.id} zeichnet nichts`,
      ).toBeGreaterThan(100);
    }
  });

  it('zeichnet jede Bühne in jedem Beat', () => {
    for (const ult of [ult3, ult4]) {
      const stage = ult.vfx!.stage!;
      for (const beat of stage.beats) {
        expect(
          alphaMass(renderStage(ult, 320, 620, beat.at), 0),
          `${stage.id} bei ${beat.label}`,
        ).toBeGreaterThan(0);
      }
    }
  });
});

/**
 * Ein verbündetes erstes Ziel steht bei Heil- und Schildultimaten links vom
 * Wirker. Die Feldbühnen dürfen sich davon nicht umdrehen: Sie gehören zur
 * Gegnerseite (rechts).
 */
describe('Bühnenfront bei verbündetem ersten Ziel', () => {
  /** Fläche und Schwerpunkt der gezeichneten Pixel. */
  const stageShape = (data: Uint8ClampedArray) => {
    let mass = 0;
    let weightedX = 0;
    let weightedY = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha < 40) continue;
      const pixel = i / 4;
      mass += alpha;
      weightedX += (pixel % 1000) * alpha;
      weightedY += Math.floor(pixel / 1000) * alpha;
    }
    return {
      mass,
      x: mass ? weightedX / mass : 0,
      y: mass ? weightedY / mass : 0,
    };
  };

  it.each([
    ['paladin', 'paladin_bulwark'],
    ['healer', 'healer_lifestream'],
  ] as const)('%s-T3: ein links stehender Verbündeter dreht die Bühne nicht um', (classId, stageId) => {
    const ult = ultimateFor(classId, 3);
    expect(ult.vfx?.stage?.id, `${classId} T3 zeigt nicht ${stageId}`).toBe(stageId);
    const casterX = 520;
    // Verbündeter 260 px links, Ziel im gespiegelten Abstand rechts.
    const allyLeft = stageShape(renderStagePixels(ult, classId, casterX, casterX - 260, 0.5));
    const enemyRight = stageShape(renderStagePixels(ult, classId, casterX, casterX + 260, 0.5));
    expect(allyLeft.mass, `${stageId} zeichnet nichts`).toBeGreaterThan(1000);
    expect(allyLeft.x, `${stageId} folgt dem Verbündeten`).toBeGreaterThan(casterX + 20);
    // Ein Ziel links darf dieselbe Front ergeben wie im gespiegelten Abstand rechts.
    expect(Math.abs(allyLeft.x - enemyRight.x), `${stageId} ist nicht spiegelgleich`).toBeLessThan(2);
    expect(Math.abs(allyLeft.mass - enemyRight.mass)).toBeLessThan(enemyRight.mass * 0.01);

    // Am rechten Rand darf weder die Kantenkorrektur noch die Reihe des
    // Verbündeten die Bühne bewegen: ein fernes Ziel ergibt dieselbe Front.
    const edgeNear = stageShape(renderStagePixels(ult, classId, 900, 820, 0.5));
    const edgeFar = stageShape(renderStagePixels(ult, classId, 900, 400, 0.5));
    const edgeOtherRow = stageShape(renderStagePixels(ult, classId, 900, 820, 0.5, 470, 390));
    expect(Math.abs(edgeNear.x - edgeFar.x), `${stageId} rutscht am Rand hinter den Wirker`).toBeLessThan(2);
    expect(Math.abs(edgeNear.mass - edgeFar.mass)).toBeLessThan(edgeFar.mass * 0.01);
    expect(
      Math.abs(edgeOtherRow.y - edgeNear.y),
      `${stageId} folgt der Reihe des Verbündeten`,
    ).toBeLessThan(2);
  });

  it('zeichnet die weißen Zackenspitzen der Galaxienkrone', () => {
    const ult = ultimateFor('mage', 4);
    const casterX = 320;
    const data = renderStagePixels(ult, 'mage', casterX, 620, 0.5);
    const pixel = (x: number, y: number) => {
      const i = (y * 1000 + x) * 4;
      return [data[i], data[i + 1], data[i + 2], data[i + 3]] as const;
    };
    const whiteAt = (x: number, y: number) => {
      const [r, g, b, a] = pixel(x, y);
      return a > 200 && r > 235 && g > 235 && b > 235;
    };
    const coloredAt = (x: number, y: number) => {
      const [r, g, b, a] = pixel(x, y);
      return a > 150 && (r < 200 || g < 200 || b < 200);
    };
    // Bei t = 0,5 steht die Krone auf crownY = 308; jede der fünf Zacken
    // endet in einem weißen Block (16 px außen, 26 px innen).
    const crownY = 308;
    for (const [bx, tipY] of [
      [casterX - 34, crownY - 12],
      [casterX - 17, crownY - 24],
      [casterX, crownY - 24],
      [casterX + 17, crownY - 24],
      [casterX + 34, crownY - 12],
    ] as const) {
      expect(whiteAt(bx, tipY + 2), `Zackenspitze bei x=${bx} ist nicht weiß`).toBe(true);
      // Der Block darunter trägt den Zackenkörper, damit die Spitze sichtbar bleibt.
      expect(coloredAt(bx, tipY + 6), `Zackenkörper bei x=${bx} fehlt`).toBe(true);
    }
  });
});
