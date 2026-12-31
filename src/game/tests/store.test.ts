import { describe, expect, it } from 'vitest';
import { defaultSave } from '../save';
import { createRun } from '../systems/run';
import { GameStore } from '../store';

function storeWithRun() {
  const save = defaultSave();
  save.run = createRun('warrior');
  return new GameStore(save);
}

function placeUnit(store: GameStore) {
  const run = store.run!;
  const active = run.team.slice(0, run.teamSize).find((slot) => !!slot)!;
  const free = run.team.slice(0, run.teamSize).findIndex((slot) => !slot);
  expect(free).toBeGreaterThanOrEqual(0);
  store.setTeamSlot(free, active.unitId);
  return run.roster.find((unit) => unit.id === active.unitId)!;
}

describe('Team-Undo', () => {
  it('wird durch eine spätere Formationsänderung ungültig', () => {
    const store = storeWithRun();
    const unit = placeUnit(store);
    expect(store.canUndoTeam()).toBe(true);

    store.moveFormationRow(unit.id, 'back');

    expect(store.canUndoTeam()).toBe(false);
  });

  it('überlebt keinen Run-Wechsel', () => {
    const store = storeWithRun();
    placeUnit(store);
    expect(store.canUndoTeam()).toBe(true);

    store.startRun('mage');

    expect(store.canUndoTeam()).toBe(false);
  });
});
