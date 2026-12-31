import { describe, expect, it } from 'vitest';
import { createRng } from '../rng';
import { defaultSave, migrateSave } from '../save';
import { createUnit } from '../systems/rewards';
import {
  absorbPreview,
  applyAutoTeamProposal,
  autoFillTeam,
  buildCombatInput,
  createRun,
  doAbsorb,
  formationOf,
  maxHpOf,
  planAutoTeam,
  previewSlotChange,
  setTeamSlot,
} from '../systems/run';
import { defaultFormation, MIN_DISTANCE, rowFromX } from '../systems/arena';
import type { RunState } from '../types';

function makeRun(): RunState {
  const run = createRun('warrior', 4242);
  const rng = createRng(77);
  const units = [
    createUnit('warrior', 1, 3, rng),
    createUnit('warrior', 1, 3, rng),
    createUnit('warrior', 1, 3, rng),
    createUnit('mage', 1, 2, rng),
  ];
  run.roster = units;
  run.team = Array.from({ length: 6 }, () => null);
  run.teamSize = 5;
  run.team[0] = { unitId: units[0].id };
  run.team[1] = { unitId: units[1].id };
  run.formation = {
    [units[0].id]: { x: 120, y: 400 },
    [units[1].id]: { x: 290, y: 480 },
  };
  return run;
}

describe('Team-Plan und Formation', () => {
  it('tauscht aktive Einheiten inklusive ihrer Formationsanker', () => {
    const run = makeRun();
    const [a, b] = run.roster;
    const result = setTeamSlot(run, 1, a.id);
    expect(result.ok).toBe(true);
    expect(result.changed).toBe(true);
    expect(run.team[0]?.unitId).toBe(b.id);
    expect(run.team[1]?.unitId).toBe(a.id);
    const formation = formationOf(run);
    expect(formation[a.id].x).toBe(290);
    expect(formation[b.id].x).toBe(120);
  });

  it('ersetzt einen Besetzer durch Reserve und gibt dem Neuen seine Standardreihe', () => {
    const run = makeRun();
    const [, b] = run.roster;
    const candidate = run.roster[3];
    expect(rowFromX(run.formation[b.id].x)).toBe('front');
    const result = setTeamSlot(run, 1, candidate.id);
    expect(result.changed).toBe(true);
    expect(run.team[1]?.unitId).toBe(candidate.id);
    expect(run.team.some((slot) => slot?.unitId === b.id)).toBe(false);
    expect(run.formation[b.id]).toBeUndefined();
    // Magier ist eine Hinterreihen-Klasse und erbt keinen Front-Anker.
    expect(rowFromX(run.formation[candidate.id].x)).toBe('back');
  });

  it('verschiebt eine aktive Einheit mit ihrem Anker und leert den alten Platz', () => {
    const run = makeRun();
    const [a] = run.roster;
    setTeamSlot(run, 3, a.id);
    expect(run.team[0]).toBeNull();
    expect(run.team[3]?.unitId).toBe(a.id);
    expect(formationOf(run)[a.id].x).toBe(120);
  });

  it('meldet No-ops ohne Änderung', () => {
    const run = makeRun();
    const result = setTeamSlot(run, 0, run.roster[0].id);
    expect(result.ok).toBe(true);
    expect(result.changed).toBe(false);
    expect(result.message).toContain('Bereits');
  });

  it('Vorschau nutzt denselben Plan und zeigt die Synergie-Schwelle', () => {
    const run = makeRun();
    const [a, b, c] = run.roster;
    expect(run.team[2]).toBeNull();
    const preview = previewSlotChange(run, 2, c.id);
    expect(preview).not.toBeNull();
    expect(preview!.plan.team[2]?.unitId).toBe(c.id);
    expect(preview!.synergyChanges.some((change) => change.id === 'syn_krieger' && change.countBefore === 2 && change.countAfter === 3)).toBe(true);
    expect(preview!.hpAfter).toBeGreaterThan(preview!.hpBefore);
    // Die Vorschau darf den Run nicht mutieren.
    expect(run.team[2]).toBeNull();
    expect(a.id).toBe(run.team[0]?.unitId);
    expect(b.id).toBe(run.team[1]?.unitId);
  });

  it('Standardformation hält bei sechs gemischten Einheiten den Mindestabstand', () => {
    const rng = createRng(123);
    const units = [
      ...Array.from({ length: 3 }, () => createUnit('warrior', 1, 1, rng)),
      ...Array.from({ length: 3 }, () => createUnit('mage', 1, 1, rng)),
    ];
    const formation = defaultFormation(units.map((u) => ({ id: u.id, classId: u.classId })));
    const positions = Object.values(formation);
    expect(new Set(positions.map((pos) => `${pos.x}:${pos.y}`)).size).toBe(units.length);
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        expect(Math.hypot(positions[i].x - positions[j].x, positions[i].y - positions[j].y)).toBeGreaterThanOrEqual(
          MIN_DISTANCE,
        );
      }
    }
    expect(rowFromX(formation[units[0].id].x)).toBe('front');
  });

  it('Formationsänderung kommt in buildCombatInput an', () => {
    const run = makeRun();
    const [a] = run.roster;
    run.activeCombat = {
      enemyIds: ['goblin'],
      elite: false,
      boss: false,
      intro: '',
      nodeId: 'test',
      enemyName: 'Test',
      regionId: 1,
    };
    run.formation[a.id] = { x: 90, y: 400 };
    const input = buildCombatInput(run)!;
    const player = input.players.find((p) => p.unit.id === a.id)!;
    expect(player.row).toBe('back');
    run.formation[a.id] = { x: 270, y: 400 };
    const input2 = buildCombatInput(run)!;
    expect(input2.players.find((p) => p.unit.id === a.id)!.row).toBe('front');
  });
});

describe('Auto-Aufstellen und Absorption', () => {
  it('schlägt nur freie Plätze vor und ist deterministisch', () => {
    const run = makeRun();
    const proposal = planAutoTeam(run);
    expect(proposal.ok).toBe(true);
    expect(proposal.changes).toHaveLength(2);
    expect(proposal.team[2]?.unitId).toBe(run.roster[2].id);
    const again = planAutoTeam(run);
    expect(again.team.map((s) => s?.unitId ?? null)).toEqual(proposal.team.map((s) => s?.unitId ?? null));
    applyAutoTeamProposal(run, proposal);
    expect(run.team[2]?.unitId).toBe(run.roster[2].id);
  });

  it('ist bei voller Gruppe ein ehrlicher No-op', () => {
    const run = makeRun();
    while (run.roster.length < 5) run.roster.push(createUnit('mage', 1, 1, createRng(30 + run.roster.length)));
    for (let i = 0; i < 5; i++) run.team[i] = { unitId: run.roster[i].id };
    run.roster.push(createUnit('mage', 1, 1, createRng(3)));
    const proposal = planAutoTeam(run);
    expect(proposal.ok).toBe(false);
    expect(proposal.changes).toHaveLength(0);
    expect(proposal.reason).toContain('voll');
  });

  it('autoFillTeam meldet die tatsächlich gesetzte Anzahl', () => {
    const run = makeRun();
    expect(autoFillTeam(run)).toBe(2);
    expect(autoFillTeam(run)).toBe(0);
  });

  it('entfernt den Formationsanker des absorbierten Opfers', () => {
    const run = makeRun();
    const [target, donor] = run.roster;
    expect(run.formation[donor.id]).toBeDefined();
    const result = doAbsorb(run, target.id, donor.id);
    expect(result.ok).toBe(true);
    expect(run.roster.some((u) => u.id === donor.id)).toBe(false);
    expect(run.formation[donor.id]).toBeUndefined();
  });

  it('Vorschau rechnet mit der Gruppe nach dem Entfernen des Opfers', () => {
    const run = createRun('warrior', 7123);
    const rng = createRng(91);
    const target = createUnit('warrior', 1, 15, rng);
    const donor = createUnit('warrior', 1, 2, rng);
    run.roster = [target, donor];
    run.team = Array.from({ length: 6 }, () => null);
    run.teamSize = 5;
    run.team[0] = { unitId: target.id };
    run.team[1] = { unitId: donor.id };
    run.formation = {};
    const preview = absorbPreview(run, target.id, donor.id);
    expect(preview).not.toBeNull();
    // Kriegerbund 2 -> 1: Die Verteidigung darf nach der Absorption nicht
    // weiter mit dem bereits entfernten Opfer berechnet werden.
    expect(preview!.statsAfter.stats.def).toBeLessThan(preview!.statsBefore.stats.def);
    expect(doAbsorb(run, target.id, donor.id).ok).toBe(true);
    expect(maxHpOf(run, target)).toBe(preview!.statsAfter.maxHp);
  });
});

describe('Save-Migration', () => {
  it('macht Einheiten aus gesperrten Slots zur Reserve', () => {
    const run = makeRun();
    const save = defaultSave();
    save.run = run;
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, any>;
    raw.run.teamSize = 5;
    raw.run.team[5] = { unitId: run.roster[0].id };
    const migrated = migrateSave(raw);
    expect(migrated.run!.team[5]).toBeNull();
  });

  it('entfernt den alten TeamSlot.row-Doppelzustand', () => {
    const run = makeRun();
    const save = defaultSave();
    save.run = run;
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, any>;
    raw.run.team[0] = { unitId: run.roster[0].id, row: 'front' };
    const migrated = migrateSave(raw);
    expect(migrated.run!.team[0]).toEqual({ unitId: run.roster[0].id });
    expect('row' in (migrated.run!.team[0] as object)).toBe(false);
  });
});
