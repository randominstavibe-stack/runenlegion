import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import type { ClassId, CombatEvent, CombatResult, UnitInstance } from '../types';
import { createUnit } from '../systems/rewards';
import type { CombatInput } from '../systems/combat';
import { simulateCombat, isSupportAbility } from '../systems/combat';
import { defaultFormation, distance, moveUnit, resolveFormation, PLAYER_ZONE } from '../systems/arena';
import { createArenaDemoRun, buildCombatInput, formationOf, setFormation } from '../systems/run';
import { encounterForNode } from '../systems/encounters';
import { generateRegionMap } from '../systems/map';
import { CLASSES, maxTier } from '../data/classes';
import { ultimateFor } from '../data/ultimates';
import { ABILITIES } from '../data/abilities';
import {
  BASE_OUTRO_MS,
  IMPACT_FX_MAX_MS,
  LEGACY_ULT_MS,
  OUTRO_STAGE_MARGIN_MS,
  buildArenaView,
  fightOutroMs,
  runningTotals,
  unitTotalsUntil,
} from '../../ui/arena/timeline';
import { VFX_SPECS } from '../data/vfx';

/**
 * Tests der Arena-Simulation: Positionierung, Bewegung, Reichweiten und die
 * Wiedergabedaten, auf denen die Darstellung aufbaut.
 */

let nextUnitSerial = 0;

/** Größter Positionssprung zwischen zwei Wiedergabebildern (60 fps). */
function largestFrameStep(result: ReturnType<typeof simulateCombat>): number {
  const step = 1000 / 60;
  const previous = new Map<string, { x: number; y: number }>();
  let largest = 0;
  for (let t = 0; t < result.durationMs; t += step) {
    for (const u of buildArenaView(result, t).units) {
      if (!u.alive) continue;
      const before = previous.get(u.uid);
      if (before) largest = Math.max(largest, Math.hypot(u.x - before.x, u.y - before.y));
      previous.set(u.uid, { x: u.x, y: u.y });
    }
  }
  return largest;
}

function unit(classId: ClassId, tier: number, level = 5): UnitInstance {
  const u = createUnit(classId, tier, level, createRng(400 + tier * 7 + level));
  // Eindeutige IDs: verschiedene Klassen mit gleicher Stufe/Level würden sonst
  // dieselbe Zufalls-ID erhalten und ihre Bewegungsspuren teilen.
  u.id = `${u.id}-${++nextUnitSerial}`;
  u.hp = 9999;
  return u;
}

function input(
  players: UnitInstance[],
  enemies: string[],
  opts: Partial<CombatInput> = {},
): CombatInput {
  return {
    players: players.map((u, i) => ({ unit: u, row: i < 3 ? 'front' : 'back', slot: i })),
    relicIds: [],
    team: players,
    enemies,
    advLevel: 1,
    elite: false,
    boss: false,
    seed: 4242,
    intro: 'Arena-Test',
    ...opts,
  };
}

describe('Kampfarena', () => {
  it('spielt den Testkampf mit allen vier Grundklassen vollständig durch', () => {
    const run = createArenaDemoRun(2024);
    const combat = buildCombatInput(run);
    expect(combat).not.toBeNull();
    expect(combat!.players.map((p) => p.unit.classId).sort()).toEqual(
      ['assassin', 'mage', 'ranger', 'warrior'].sort(),
    );
    const result = simulateCombat(combat!);
    expect(result.arena).toBeDefined();
    expect(result.arena!.width).toBe(1000);
    expect(result.arena!.height).toBe(560);
    expect(result.events[result.events.length - 1].type).toBe('end');
    expect(['player', 'enemy']).toContain(result.winner);
    expect(result.durationMs).toBeGreaterThan(2000);
    // Es wurde tatsächlich gelaufen und geschossen.
    expect(result.arena!.moves.length).toBeGreaterThan(4);
    expect(result.arena!.projectiles.length).toBeGreaterThan(0);
    expect(result.events.some((e) => e.type === 'attack')).toBe(true);
  });

  it('bewegt Figuren in der Wiedergabe ohne Sprünge zwischen den Schritten', () => {
    // Vier Figuren gegen eine gemischte Gruppe: Laufen, Ausweichen und
    // Gedränge laufen gleichzeitig. Früher überlappten sich dabei
    // Bewegungssegmente und die Figuren sprangen bis zu 10 px pro Bild.
    const players = [unit('warrior', 2, 4), unit('mage', 2, 4), unit('ranger', 2, 4), unit('healer', 1, 4)];
    const result = simulateCombat(
      input(players, ['goblin', 'wolf', 'goblin_shaman', 'spider', 'goblin'], { seed: 424242, advLevel: 8 }),
    );
    expect(largestFrameStep(result)).toBeLessThan(5);
  });

  it('bleibt auch mit Assassinen-Dash frei von Sprüngen', () => {
    // Der Dash ist absichtlich schnell; mit Eile-Buffs liegt er bei ~16 px/Bild.
    // Überlappungen der alten Segmente lagen bei 30 px und werden weiterhin erkannt.
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    expect(largestFrameStep(result)).toBeLessThan(18);
  });

  it('zeigt beschworene Diener erst ab ihrer Beschwörung', () => {
    const summoner = unit('summoner', 4, 15);
    const result = simulateCombat(
      input([summoner], ['treant', 'treant'], { seed: 11, advLevel: 16 }),
    );
    const summon = result.events.find((e) => e.type === 'summon');
    expect(summon).toBeDefined();
    const minions = (time: number) =>
      buildArenaView(result, time).units.filter((u) => u.uid.startsWith('summon-'));
    expect(minions(summon!.t - 100)).toHaveLength(0);
    expect(minions(summon!.t + 100).length).toBeGreaterThan(0);
    // Auch ohne Positionsproben (älterer Spielstand) entscheidet das Ereignis.
    const legacy = { ...result, arena: { ...result.arena!, tracks: {} } };
    expect(
      buildArenaView(legacy, summon!.t - 100).units.filter((u) => u.uid.startsWith('summon-')),
    ).toHaveLength(0);
  });

  it('reicht die Beschwörungsskala bis in die Arena-Ansicht', () => {
    const t2 = simulateCombat(
      input([unit('summoner', 2, 15)], ['treant'], { seed: 21, advLevel: 16 }),
    );
    const skeleton = buildArenaView(t2, t2.durationMs - 100).units.find(
      (entry) => entry.enemyId === 'skeleton_minion',
    );
    expect(skeleton?.scale).toBeCloseTo(1.35, 5);

    const t4 = simulateCombat(
      input([unit('summoner', 4, 20)], ['treant', 'treant'], { seed: 22, advLevel: 18 }),
    );
    const demon = buildArenaView(t4, t4.durationMs - 100).units.find(
      (entry) => entry.enemyId === 'demon_tyrant',
    );
    expect(demon?.scale).toBeCloseTo(2.7, 5);
  });

  it('funktioniert auch ohne Positionsproben (ältere Spielstände)', () => {
    const result = simulateCombat(input([unit('warrior', 2), unit('ranger', 2)], ['goblin', 'wolf']));
    expect(result.arena!.tracks).toBeDefined();
    const legacy = { ...result, arena: { ...result.arena!, tracks: {} } };
    const view = buildArenaView(legacy, 1500);
    expect(view.units.length).toBe(result.combatants.length);
    expect(view.units.every((u) => Number.isFinite(u.x) && Number.isFinite(u.y))).toBe(true);
  });

  it('liefert reproduzierbare Bewegungs- und Ereignisdaten', () => {
    const players = [unit('warrior', 2), unit('ranger', 2)];
    const a = simulateCombat(input(players, ['goblin', 'wolf']));
    const b = simulateCombat(input(players, ['goblin', 'wolf']));
    expect(a.arena!.moves).toEqual(b.arena!.moves);
    expect(a.playerDamage).toBe(b.playerDamage);
    expect(a.arena!.projectiles.length).toBe(b.arena!.projectiles.length);
    for (const move of a.arena!.moves) {
      expect(move.t1).toBeGreaterThanOrEqual(move.t0);
      expect(Number.isFinite(move.x0 + move.y0 + move.x1 + move.y1)).toBe(true);
    }
  });

  it('Positionierung verändert den Kampf: vorne wird früher getroffen als hinten', () => {
    const makeResult = (x: number) => {
      const mage = unit('mage', 2, 4);
      const players = [
        { unit: mage, row: 'front' as const, slot: 0, pos: { x, y: 340 } },
      ];
      return simulateCombat({
        ...input([mage], ['goblin']),
        players,
      });
    };
    const front = makeResult(340);
    const back = makeResult(80);
    const firstHit = (r: ReturnType<typeof simulateCombat>) =>
      r.events.find((e) => e.type === 'damage' && e.targetUid === 'p-' + r.combatants[0].unitId)?.t ?? Infinity;
    expect(firstHit(front)).toBeLessThan(firstHit(back));
    expect(back.arena!.moves[0].x0).toBeLessThan(front.arena!.moves[0].x0);
  });

  it('Fernkämpfer greifen aus der Distanz an, Nahkämpfer im Nahbereich', () => {
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    const distances = (classId: ClassId) => {
      const snapshot = result.combatants.find((c) => c.classId === classId);
      if (!snapshot) return [];
      return result.events
        .filter((e) => (e.type === 'attack' || e.type === 'ability') && e.sourceUid === snapshot.uid)
        .map((e) => (e.x == null || e.toX == null ? null : Math.hypot(e.toX - e.x, (e.toY ?? 0) - (e.y ?? 0))))
        .filter((d): d is number => d != null);
    };
    const avg = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
    const ranger = avg(distances('ranger'));
    const warrior = avg(distances('warrior'));
    expect(ranger).toBeGreaterThan(140);
    expect(warrior).toBeLessThan(120);
    expect(ranger).toBeGreaterThan(warrior + 60);
    // Der Bogenschütze erzeugt Pfeile als Projektile.
    expect(result.arena!.projectiles.some((p) => p.kind === 'arrow')).toBe(true);
  });

  it('der Assassine sucht sich die geschwächte Hinterlinie', () => {
    const assassin = unit('assassin', 3, 8);
    const result = simulateCombat(
      input([assassin], ['goblin', 'goblin_shaman', 'skeleton'], { seed: 7, advLevel: 2 }),
    );
    const targets = new Set(
      result.events.filter((e) => e.type === 'damage' && e.sourceUid === `p-${assassin.id}`).map((e) => e.targetUid),
    );
    expect(targets.size).toBeGreaterThan(0);
    expect(targets.has('e-1-goblin_shaman') || targets.has('e-2-skeleton')).toBe(true);
  });

  it('Aufstellung bleibt im erlaubten Bereich und Einheiten überlappen nicht', () => {
    const units = [
      { id: 'a', classId: 'warrior' as ClassId },
      { id: 'b', classId: 'ranger' as ClassId },
      { id: 'c', classId: 'mage' as ClassId },
    ];
    const resolved = resolveFormation(units, {
      a: { x: -500, y: 10 },
      b: { x: 5000, y: 5000 },
      c: { x: 300, y: 340 },
    });
    for (const pos of Object.values(resolved)) {
      expect(pos.x).toBeGreaterThanOrEqual(PLAYER_ZONE.x0 - 1);
      expect(pos.x).toBeLessThanOrEqual(PLAYER_ZONE.x1 + 1);
      expect(pos.y).toBeGreaterThanOrEqual(PLAYER_ZONE.y0 - 1);
      expect(pos.y).toBeLessThanOrEqual(PLAYER_ZONE.y1 + 1);
    }
    expect(distance(resolved.a, resolved.b)).toBeGreaterThan(40);
    expect(distance(resolved.a, resolved.c)).toBeGreaterThan(40);
    // Eine exakt auf eine andere Einheit gesetzte Einheit wird weggeschoben.
    const pushed = moveUnit(resolved, 'b', { x: resolved.a.x, y: resolved.a.y }, units);
    expect(distance(pushed.a, pushed.b)).toBeGreaterThan(40);
  });

  it('setzt Aufstellungen aus der früheren Arena auf die neue Standardaufstellung zurück', () => {
    const units = [
      { id: 'a', classId: 'warrior' as ClassId },
      { id: 'b', classId: 'mage' as ClassId },
    ];
    const defaults = defaultFormation(units);
    // y = 246 stammt aus der höheren Arena vor der 60/40-Teilung.
    const resolved = resolveFormation(units, {
      a: { x: 326, y: 246 },
      b: { x: 94, y: 246 },
    });
    expect(resolved.a).toEqual(defaults.a);
    expect(resolved.b).toEqual(defaults.b);
  });

  it('Standardaufstellung stellt Nahkämpfer vor die Fernkämpfer', () => {
    const units = [
      { id: 'w', classId: 'warrior' as ClassId },
      { id: 'r', classId: 'ranger' as ClassId },
      { id: 'm', classId: 'mage' as ClassId },
    ];
    const formation = defaultFormation(units);
    expect(formation.w.x).toBeGreaterThan(formation.r.x);
    expect(formation.w.x).toBeGreaterThan(formation.m.x);
  });

  it('jede Klasse besitzt eine Ultimate, deren Wirkung mit der Stufe steigt', () => {
    for (const classId of Object.keys(CLASSES) as ClassId[]) {
      const tiers = maxTier(classId);
      for (let tier = 1; tier <= tiers; tier++) {
        const ult = ultimateFor(classId, tier);
        expect(ult.id.startsWith('ult_')).toBe(true);
        expect(ult.effects.length).toBeGreaterThan(0);
        // „alle paar Sekunden": deutlich länger als Grundangriffe, aber nicht selten.
        expect(ult.cooldown).toBeGreaterThanOrEqual(5);
        expect(ult.cooldown).toBeLessThanOrEqual(12);
      }
      const first = ultimateFor(classId, 1).effects[0].power ?? 0;
      const last = ultimateFor(classId, tiers).effects[0].power ?? 0;
      expect(last).toBeGreaterThan(first);
    }
  });

  it('ultimaten takten je Klasse unterschiedlich', () => {
    const cooldowns = (Object.keys(CLASSES) as ClassId[]).map((classId) => ultimateFor(classId, 1).cooldown);
    // Keine zwei Klassen teilen sich dieselbe Abklingzeit.
    expect(new Set(cooldowns).size).toBe(cooldowns.length);
    // Von häufig (5 s) bis selten (11 s) ist die Spanne deutlich.
    expect(Math.max(...cooldowns) - Math.min(...cooldowns)).toBeGreaterThanOrEqual(5);
  });

  it('Ultimaten werden im Kampf ausgelöst und als eigene Ereignisse gemeldet', () => {
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    const ultimates = result.events.filter((e) => e.type === 'ability' && e.ultimate);
    expect(ultimates.length).toBeGreaterThan(0);
    // Mehr als eine Klasse setzt ihre Ultimate ein – jede kämpft individuell.
    expect(new Set(ultimates.map((e) => e.sourceUid)).size).toBeGreaterThanOrEqual(2);
    // Die Startbereitschaft ist gestaffelt: die ersten Ultimaten liegen zeitlich auseinander.
    const first = new Map<string, number>();
    for (const e of ultimates) if (e.sourceUid && !first.has(e.sourceUid)) first.set(e.sourceUid, e.t);
    const times = [...first.values()].sort((a, b) => a - b);
    expect(times.length).toBeGreaterThanOrEqual(3);
    // Deutlich verteilt: über zwei Sekunden gestreut, keine zwei kurz hintereinander.
    expect(times[times.length - 1] - times[0]).toBeGreaterThan(2000);
    for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBeGreaterThan(500);
  });

  it('Figuren schauen im Kampf zum Gegner, nicht zur eigenen Bewegung', () => {
    // Das Support-Team deckt die Klassen ab, die früher bei kleinen
    // Ausweichschritten mit dem Rücken zum Gegner standen (Heiler, Berserker).
    const players = [unit('healer', 2), unit('berserker', 2), unit('paladin', 2), unit('summoner', 2)];
    const result = simulateCombat(
      input(players, ['goblin', 'wolf', 'goblin_shaman', 'skeleton', 'spider'], { seed: 99, advLevel: 3 }),
    );
    let checked = 0;
    for (let t = 0; t < result.durationMs; t += 100) {
      const view = buildArenaView(result, t);
      for (const u of view.units) {
        if (!u.alive) continue;
        const foes = view.units.filter((o) => o.alive && o.side !== u.side);
        if (!foes.length) continue;
        // Kein Blick über die Schulter: Liegen alle Gegner klar auf einer
        // Seite, muss die Figur dorthin schauen. (Die Wahl unter mehreren
        // Gegnern – Ziel vs. nächster – bleibt der Darstellung überlassen.)
        if (foes.every((o) => o.x - u.x > 20)) expect(u.facing).toBe(1);
        if (foes.every((o) => o.x - u.x < -20)) expect(u.facing).toBe(-1);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('Fernkämpfer und Zauberer erzeugen keinen Nahkampf-Klingenbogen', () => {
    const players = [unit('ranger', 2), unit('mage', 2)];
    const result = simulateCombat(input(players, ['goblin', 'wolf', 'spider'], { seed: 7, advLevel: 2 }));
    let slashes = 0;
    for (let t = 0; t < result.durationMs; t += 80) {
      for (const f of buildArenaView(result, t).fx) {
        if (f.kind !== 'slash') continue;
        slashes++;
        expect(f.classId === 'ranger' || f.classId === 'mage').toBe(false);
      }
    }
    // Die Nahkämpfer im Test (Skelett) schlagen weiterhin zu.
    expect(slashes).toBeGreaterThan(0);
  });

  it('Ultimaten tragen die Klasse des Auslösers für die Darstellung', () => {
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    const ult = result.events.find((e) => e.type === 'ability' && e.ultimate);
    expect(ult).toBeDefined();
    const caster = result.combatants.find((c) => c.uid === ult!.sourceUid);
    expect(caster?.classId).toBeDefined();
    const view = buildArenaView(result, ult!.t + 80);
    const fx = view.fx.find((f) => f.kind === 'ultimate');
    expect(fx?.classId).toBe(caster!.classId);
    // Der Wirker wird für die Ebenen-Reihenfolge mitgeführt: Die eigene
    // Ultimate liegt hinter der Figur, fremde davor.
    expect(fx?.sourceUid).toBe(caster!.uid);
  });

  it('die gespeicherte Aufstellung fließt in den Kampf ein', () => {
    const run = createArenaDemoRun(99);
    const [first] = formationOf(run)
      ? Object.entries(formationOf(run))
      : [];
    const unitId = first[0];
    setFormation(run, unitId, { x: 200, y: 530 });
    const combat = buildCombatInput(run);
    expect(combat).not.toBeNull();
    const player = combat!.players.find((p) => p.unit.id === unitId);
    expect(player?.pos).toEqual({ x: 200, y: 530 });
    expect(player?.row).toBe('back');
  });

  it('Fähigkeiten laden am Wirker auf und schlagen am Ziel ein', () => {
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    const cast = result.events.find((e) => e.type === 'ability' && !e.ultimate && !e.support && e.toX != null);
    expect(cast).toBeDefined();
    const casting = buildArenaView(result, cast!.t + 40);
    expect(casting.fx.some((f) => f.kind === 'cast' && f.sourceUid === cast!.sourceUid)).toBe(true);

    const hit = result.events.find(
      (e) => e.type === 'damage' && e.sourceUid === cast!.sourceUid && e.text === cast!.text,
    );
    expect(hit).toBeDefined();
    const impact = buildArenaView(result, hit!.t + 80).fx.find(
      (f) => f.kind === 'impact' && f.sourceUid === cast!.sourceUid,
    );
    expect(impact).toBeDefined();
    expect(impact!.x).toBe(hit!.x);
    expect(impact!.y).toBe(hit!.y);
  });

  it('Ultimaten zielen auf die Gegnerlinie und zeigen dort ihren Einschlag', () => {
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    const ult = result.events.find((e) => e.type === 'ability' && e.ultimate && e.toX != null);
    expect(ult).toBeDefined();
    const ultimate = buildArenaView(result, ult!.t + 100).fx.find(
      (f) => f.kind === 'ultimate' && f.sourceUid === ult!.sourceUid,
    );
    expect(ultimate?.toX).toBe(ult!.toX);
    expect(ultimate?.toY).toBe(ult!.toY);

    const hit = result.events.find(
      (e) => e.type === 'damage' && e.sourceUid === ult!.sourceUid && e.text === ult!.text,
    );
    expect(hit).toBeDefined();
    const impact = buildArenaView(result, hit!.t + 80).fx.find(
      (f) => f.kind === 'impact' && f.sourceUid === ult!.sourceUid,
    );
    expect(impact?.strong).toBe(true);
    expect(impact!.x).toBe(hit!.x);
  });

  it('Treffer spielen den Hit-Framesatz ab und laufen danach weiter', () => {
    const run = createArenaDemoRun(2024);
    const result = simulateCombat(buildCombatInput(run)!);
    // Der letzte Treffer eines noch lebenden Ziels kann nicht von einem
    // unmittelbar folgenden Treffer überlagert werden.
    const damage = [...result.events].reverse().find((e) => {
      if (e.type !== 'damage' || !e.targetUid || !e.amount) return false;
      return buildArenaView(result, e.t + 40).units.some((u) => u.uid === e.targetUid && u.alive);
    });
    expect(damage).toBeDefined();
    const targetUid = damage!.targetUid!;
    const hit = buildArenaView(result, damage!.t + 40).units.find((u) => u.uid === targetUid);
    expect(hit?.action).toBe('hit');
    expect(hit!.actionProgress).toBeGreaterThan(0);
    expect(hit!.actionProgress).toBeLessThan(1);
    const after = buildArenaView(result, damage!.t + 360).units.find((u) => u.uid === targetUid);
    expect(after?.action).not.toBe('hit');
  });

  it('unterscheidet Segen von Beschwörung und Fluch', () => {
    expect(isSupportAbility(ABILITIES.h_mend)).toBe(true);
    expect(isSupportAbility(ABILITIES.e_regrowth)).toBe(true);
    expect(isSupportAbility(ABILITIES.s2_summon)).toBe(false);
    expect(isSupportAbility(ABILITIES.e_curse)).toBe(false);
    expect(isSupportAbility(ultimateFor('mage', 1))).toBe(false);
  });

  it('Beschwörungen schießen kein Phantomgeschoss und laden als Zauber auf', () => {
    const summoner = unit('summoner', 2, 15);
    const result = simulateCombat(
      input([summoner], ['treant', 'treant', 'treant'], { seed: 11, advLevel: 16 }),
    );
    const summon = result.events.find((e) => e.type === 'ability' && e.abilityId === 's2_summon');
    expect(summon).toBeDefined();
    expect(summon!.projectile).toBeUndefined();
    expect(summon!.support).toBeUndefined();
    const index = result.events.indexOf(summon!);
    const view = buildArenaView(result, summon!.t + 60);
    expect(view.fx.find((f) => f.id === `c-${index}`)?.kind).toBe('cast');
  });

  it('ordnet einen Treffer der früheren Fähigkeit zu, auch wenn danach ein Ultimate gewirkt wurde', () => {
    const base = simulateCombat(input([unit('warrior', 4, 12)], ['treant'], { seed: 2, advLevel: 12 }));
    const player = base.combatants.find((c) => c.side === 'player')!;
    const enemy = base.combatants.find((c) => c.side === 'enemy')!;
    const px = player.x ?? 300;
    const py = player.y ?? 340;
    const ex = enemy.x ?? 800;
    const ey = enemy.y ?? 340;
    // Der Hieb wird vor dem Ultimate gewirkt, trifft aber erst danach ein.
    const events: CombatEvent[] = [
      {
        t: 100,
        type: 'ability',
        sourceUid: player.uid,
        sourceName: player.name,
        targetUid: enemy.uid,
        text: 'Hieb',
        abilityId: 'w_slash',
        element: 'physical',
        x: px,
        y: py,
        toX: ex,
        toY: ey,
      },
      {
        t: 200,
        type: 'ability',
        sourceUid: player.uid,
        sourceName: player.name,
        text: 'Bollwerk',
        abilityId: 'ult_warrior_4',
        element: 'holy',
        ultimate: true,
        support: true,
        x: px,
        y: py,
      },
      {
        t: 300,
        type: 'damage',
        sourceUid: player.uid,
        targetUid: enemy.uid,
        text: 'Hieb',
        abilityId: 'w_slash',
        amount: 12,
        element: 'physical',
        x: ex,
        y: ey,
      },
    ];
    const view = buildArenaView({ ...base, events }, 350);
    const impact = view.fx.find((f) => f.id === 'i-2');
    expect(impact?.kind).toBe('impact');
    expect(impact?.strong).not.toBe(true);
    expect(impact?.x).toBe(ex);
    expect(impact?.y).toBe(ey);
  });

  it('Flüche schlagen sichtbar am Ziel ein', () => {
    const paladin = unit('paladin', 2, 15);
    const result = simulateCombat(
      input([paladin], ['dark_mage', 'dark_mage', 'dark_mage'], { seed: 7, advLevel: 14 }),
    );
    const status = result.events.find((e) => e.type === 'status' && e.abilityId === 'e_curse');
    expect(status).toBeDefined();
    const index = result.events.indexOf(status!);
    const view = buildArenaView(result, status!.t + 50);
    expect(view.fx.some((f) => f.kind === 'impact' && f.id === `si-${index}`)).toBe(true);
  });

  it('Regenerationsticks erzeugen keine zusätzlichen Segensringe', () => {
    const players = [unit('healer', 2, 10), unit('paladin', 2, 10)];
    const result = simulateCombat(input(players, ['treant', 'treant'], { seed: 3, advLevel: 4 }));
    const tick = result.events.find(
      (e) => e.type === 'heal' && !e.sourceUid && e.text === 'Regeneration',
    );
    expect(tick).toBeDefined();
    const index = result.events.indexOf(tick!);
    const view = buildArenaView(result, tick!.t + 50);
    expect(view.fx.some((f) => f.kind === 'bless' && f.id === `bh-${index}`)).toBe(false);
  });

  it('Heil- und Schildfähigkeiten segnen den Wirker statt zu explodieren', () => {
    const players = [unit('paladin', 2, 10), unit('healer', 2, 10)];
    const result = simulateCombat(
      input(players, ['treant', 'treant'], { seed: 3, advLevel: 4 }),
    );
    const support = result.events.find((e) => e.type === 'ability' && e.support && !e.ultimate);
    expect(support).toBeDefined();
    const index = result.events.indexOf(support!);
    const view = buildArenaView(result, support!.t + 60);
    const fx = view.fx.find((f) => f.id === `c-${index}`);
    expect(fx?.kind).toBe('blessing');
    expect(fx?.sourceUid).toBe(support!.sourceUid);
  });
});

describe('Boss- und Elite-Hierarchie', () => {
  it('lässt den Phase-2-Zustand nach dem Phasenwechsel bestehen', () => {
    const players = [
      unit('warrior', 4, 12),
      unit('mage', 4, 12),
      unit('ranger', 4, 12),
      unit('assassin', 4, 12),
      unit('healer', 2, 10),
    ];
    const result = simulateCombat(
      input(players, ['goblin_king'], { advLevel: 5, boss: true, seed: 9 }),
    );
    const phaseEvent = result.events.find((e) => e.type === 'phase');
    expect(phaseEvent).toBeDefined();
    const uid = phaseEvent!.targetUid!;

    const before = buildArenaView(result, Math.max(0, phaseEvent!.t - 1)).units.find((u) => u.uid === uid);
    const after = buildArenaView(result, phaseEvent!.t + 100).units.find((u) => u.uid === uid);
    const end = buildArenaView(result, result.durationMs).units.find((u) => u.uid === uid);
    expect(before?.phase).toBe(1);
    expect(after?.phase).toBe(2);
    expect(end?.phase).toBe(2);
  });

  it('reicht den Elite-Index aus einer echten Elitebegegnung in den Kampf durch', () => {
    const eliteNode = generateRegionMap(1, 2024).nodes.find((node) => node.type === 'elite');
    expect(eliteNode).toBeDefined();
    const setup = encounterForNode(eliteNode!, 1, 2024, 4);
    expect(setup.eliteIndex).toBeGreaterThanOrEqual(0);
    expect(setup.eliteIndex).toBeLessThan(setup.enemyIds.length);

    const run = createArenaDemoRun(2024);
    run.activeCombat = setup;
    expect(buildCombatInput(run)?.eliteIndex).toBe(setup.eliteIndex);
  });

  it('markiert genau den Elite-Anführer, nicht die ganze Gruppe', () => {
    const result = simulateCombat(
      input([unit('warrior', 4, 12), unit('healer', 4, 12)], ['goblin', 'treant'], {
        elite: true,
        eliteIndex: 1,
        advLevel: 3,
        seed: 7,
      }),
    );
    const view = buildArenaView(result, 0);
    expect(view.units.find((u) => u.uid === 'e-0-goblin')?.isElite).toBe(false);
    expect(view.units.find((u) => u.uid === 'e-1-treant')?.isElite).toBe(true);
    expect(view.units.find((u) => u.uid === 'e-1-treant')?.isBoss).toBe(false);
  });

  it('zieht den Elite-Marker für alte Logs über die Setup-UID nach', () => {
    const result = simulateCombat(
      input([unit('warrior', 2, 5), unit('ranger', 2, 5)], ['goblin', 'wolf'], {
        advLevel: 2,
        seed: 11,
      }),
    );
    const view = buildArenaView(result, 0, 'e-0-goblin');
    expect(view.units.find((u) => u.uid === 'e-0-goblin')?.isElite).toBe(true);
    expect(view.units.find((u) => u.uid === 'e-1-wolf')?.isElite).toBe(false);
  });
});

describe('Status-Lebenszyklus der Wiedergabe', () => {
  const base = {
    uid: 'u-1',
    name: 'Testgoblin',
    side: 'enemy' as const,
    sprite: null,
    tier: 1,
    isBoss: false,
    row: 'front' as const,
    slot: 0,
    maxHp: 100,
    x: 500,
    y: 400,
  };

  function playback(events: CombatEvent[], shield?: number): CombatResult {
    return {
      winner: 'player',
      durationMs: 2000,
      events,
      combatants: [{ ...base, shield }],
      finalUnits: [],
      playerDamage: 0,
      enemyDamage: 0,
      log: [],
      arena: { width: 1000, height: 560, moves: [], tracks: {}, projectiles: [] },
    };
  }

  const at = (result: CombatResult, time: number) => buildArenaView(result, time).units[0];

  it('übernimmt den Startschild aus dem initialen Snapshot', () => {
    const result = playback([], 80);
    expect(at(result, 0)?.shield).toBe(80);
    expect(at(result, 1000)?.shield).toBe(80);
  });

  it('zeigt den Startschild eines Kriegers ab dem ersten Bild', () => {
    const warrior = unit('warrior', 2, 5);
    const result = simulateCombat(input([warrior], ['goblin'], { advLevel: 2, seed: 3 }));
    const start = buildArenaView(result, 0).units.find((entry) => entry.uid === `p-${warrior.id}`);
    expect(start?.shield).toBeGreaterThan(0);
  });

  it('nimmt gereinigte Zustände sofort aus der Figurenanzeige', () => {
    const result = playback([
      { t: 100, type: 'status', targetUid: 'u-1', statusId: 'frost', duration: 4, x: 500, y: 400 },
      { t: 200, type: 'status', targetUid: 'u-1', removedStatuses: ['frost'], x: 500, y: 400 },
    ]);
    expect(at(result, 150)?.statuses).toContain('frost');
    expect(at(result, 250)?.statuses).not.toContain('frost');
  });

  it('räumt Zustände bei Tod und Revive auf', () => {
    const result = playback([
      { t: 100, type: 'status', targetUid: 'u-1', statusId: 'poison', duration: 4, x: 500, y: 400 },
      { t: 200, type: 'death', targetUid: 'u-1', x: 500, y: 400 },
      { t: 300, type: 'revive', targetUid: 'u-1', hpAfter: 50, x: 500, y: 400 },
    ]);
    expect(at(result, 150)?.statuses).toContain('poison');
    expect(at(result, 250)?.statuses).toEqual([]);
    expect(at(result, 250)?.alive).toBe(false);
    expect(at(result, 350)?.alive).toBe(true);
    expect(at(result, 350)?.statuses).toEqual([]);
  });
});

describe('Auswertung je Einheit', () => {
  // Kleines Kunstresultat: Schaden, Heilung, DoT ohne Quelle und Beschwörungen
  // beider Seiten. Nur Ereignisse und Kämpfer werden ausgewertet.
  const sample = {
    durationMs: 1000,
    events: [
      { t: 0, type: 'damage', sourceUid: 'p-a', sourceName: 'Ritter', targetUid: 'e-0-goblin', targetName: 'Goblin', amount: 10 },
      { t: 1, type: 'heal', sourceUid: 'p-a', sourceName: 'Ritter', targetUid: 'p-b', targetName: 'Magier', amount: 6 },
      { t: 2, type: 'damage', sourceUid: 'e-0-goblin', sourceName: 'Goblin', targetUid: 'p-b', targetName: 'Magier', amount: 4 },
      { t: 3, type: 'damage', targetUid: 'e-0-goblin', targetName: 'Goblin', amount: 7 },
      { t: 4, type: 'damage', sourceUid: 'summon-enemy-1-goblin', sourceName: 'Goblin', targetUid: 'p-a', targetName: 'Ritter', amount: 5 },
      { t: 5, type: 'damage', sourceUid: 'summon-player-1-wolf', sourceName: 'Wolf', targetUid: 'e-0-goblin', targetName: 'Goblin', amount: 3 },
      { t: 500, type: 'damage', sourceUid: 'p-a', sourceName: 'Ritter', targetUid: 'e-0-goblin', targetName: 'Goblin', amount: 99 },
    ],
    combatants: [
      { uid: 'p-a', name: 'Ritter', side: 'player', isBoss: false },
      { uid: 'p-b', name: 'Magier', side: 'player', isBoss: false },
      { uid: 'e-0-goblin', name: 'Goblin', side: 'enemy', isBoss: false },
    ],
  } as unknown as CombatResult;

  it('rechnet Schaden, erlittenen Schaden und Heilung je Einheit auf', () => {
    const rows = unitTotalsUntil(sample, 100);
    const byUid = new Map(rows.map((row) => [row.uid, row]));
    expect(byUid.get('p-a')).toMatchObject({ side: 'player', dealt: 10, taken: 5, healed: 6 });
    expect(byUid.get('p-b')).toMatchObject({ taken: 4, received: 6 });
    expect(byUid.get('e-0-goblin')).toMatchObject({ side: 'enemy', dealt: 4, taken: 20 });
    // Schaden ohne Quelle zählt für die Gegenseite des Ziels.
    expect(byUid.get('other-player')).toMatchObject({ name: 'Sonstige Quellen', dealt: 7 });
    expect(byUid.get('summon-player-1-wolf')?.dealt).toBe(3);
    expect(byUid.get('summon-enemy-1-goblin')?.dealt).toBe(5);
  });

  it('läuft mit der Wiedergabe mit und bleibt zur Gesamtsumme konsistent', () => {
    expect(unitTotalsUntil(sample, 0).find((row) => row.uid === 'p-a')?.dealt).toBe(10);
    expect(unitTotalsUntil(sample, 1000).find((row) => row.uid === 'p-a')?.dealt).toBe(109);
    const sum = (side: 'player' | 'enemy', key: 'dealt' | 'taken') =>
      unitTotalsUntil(sample, 100)
        .filter((row) => row.side === side)
        .reduce((total, row) => total + row[key], 0);
    expect(sum('player', 'dealt')).toBe(runningTotals(sample, 100).dealt);
    expect(sum('player', 'taken')).toBe(runningTotals(sample, 100).taken);
  });

  it('stimmt mit den Gesamtwerten eines echten Kampfes überein', () => {
    const result = simulateCombat(buildCombatInput(createArenaDemoRun(2024))!);
    const end = result.durationMs + 1000;
    const totals = runningTotals(result, end);
    expect(totals.dealt).toBe(result.playerDamage);
    expect(totals.taken).toBe(result.enemyDamage);
    const rows = unitTotalsUntil(result, end);
    const groupDealt = rows.filter((row) => row.side === 'player').reduce((sum, row) => sum + row.dealt, 0);
    const groupTaken = rows.filter((row) => row.side === 'player').reduce((sum, row) => sum + row.taken, 0);
    expect(groupDealt).toBe(result.playerDamage);
    expect(groupTaken).toBe(result.enemyDamage);
  });
});

describe('Kampfende: letzte Ultimate-Bühne', () => {
  // Die längste Bühne kommt aus den VFX-Daten, nicht aus einem festen Namen.
  const longest = () => {
    let best: { abilityId: string; stageMs: number } | null = null;
    for (const [abilityId, spec] of Object.entries(VFX_SPECS)) {
      const stageMs = spec.stage?.duration ?? 0;
      if (!best || stageMs > best.stageMs) best = { abilityId, stageMs };
    }
    expect(best).not.toBeNull();
    expect(best!.stageMs).toBeGreaterThan(2000);
    return best!;
  };

  it('gibt der letzten Ultimate-Bühne einen Nachlauf, statt sie nach 600 ms abzuschneiden', () => {
    const { abilityId, stageMs } = longest();
    const result = {
      durationMs: 5000,
      events: [{ type: 'ability', t: 4800, abilityId, ultimate: true }],
    } as unknown as CombatResult;
    const outro = fightOutroMs(result);
    expect(outro).toBe(4800 + stageMs + OUTRO_STAGE_MARGIN_MS - 5000);
    expect(5000 + outro).toBeGreaterThanOrEqual(4800 + stageMs);
    // Ohne Ultimate bleibt es beim kurzen Nachlauf.
    expect(fightOutroMs({ ...result, events: [] } as unknown as CombatResult)).toBe(BASE_OUTRO_MS);
    expect(fightOutroMs(null)).toBe(BASE_OUTRO_MS);
  });

  it('lässt auch eine klassische Ultimate und einen letzten Treffer-Einschlag ausklingen', () => {
    const legacy = {
      durationMs: 5000,
      events: [{ type: 'ability', t: 4980, abilityId: 'keine_buehne', ultimate: true }],
    } as unknown as CombatResult;
    expect(fightOutroMs(legacy)).toBe(4980 + LEGACY_ULT_MS + OUTRO_STAGE_MARGIN_MS - 5000);
    const hit = {
      durationMs: 5000,
      events: [{ type: 'ability', t: 4990, abilityId: 'keine_buehne', ultimate: false }],
    } as unknown as CombatResult;
    expect(fightOutroMs(hit)).toBe(4990 + IMPACT_FX_MAX_MS + OUTRO_STAGE_MARGIN_MS - 5000);
    expect(fightOutroMs(hit)).toBeGreaterThan(1000);
  });

  it('hält Ultimate-Effekte bis zum Ende ihrer Bühne im Wiedergabefenster', () => {
    const { abilityId, stageMs } = longest();
    const base = simulateCombat(buildCombatInput(createArenaDemoRun(2024))!);
    const caster = base.combatants.find((c) => c.side === 'player');
    expect(caster).toBeDefined();
    const at = base.durationMs - 100;
    const result: CombatResult = {
      ...base,
      events: [
        ...base.events,
        { type: 'ability', t: at, sourceUid: caster!.uid, abilityId, ultimate: true } as CombatEvent,
      ],
    };
    const late = at + stageMs - 10;
    const fx = buildArenaView(result, late).fx.find((f) => f.kind === 'ultimate' && f.abilityId === abilityId);
    expect(fx).toBeDefined();
    expect(fx!.age).toBe(stageMs - 10);
  });
});
