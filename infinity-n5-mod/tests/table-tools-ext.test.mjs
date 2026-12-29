import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  TOKEN_TYPES,
  TOKEN_LABELS,
  TOKEN_PHYSICS,
  createToken,
  createObjectiveMarker,
  createFactionMarker,
  applyToken,
  removeToken,
  getModelTokens,
  countObjectives,
  getObjectiveControl,
  createMovementTray,
  updateMovementTray,
  getLargestGroupExcess,
  getExcessTrays,
  TIMER_STATE,
  createTimer,
  startTimer,
  pauseTimer,
  resumeTimer,
  advanceTimer,
  stopTimer,
  resetTimer,
  getTimerColour,
  AUTORETURN_DELAY,
  createReinforcementBag,
  addToBag,
  spawnFromBag,
  autoReturnBag,
  getAvailableSpawns,
  getSpawnedModels,
  serializeTableToolsExt,
  deserializeTableToolsExt,
} from '../src/rules/table-tools-ext.js';

describe('L1. Tokens and Markers', () => {
  test('createToken creates valid token', () => {
    const token = createToken(TOKEN_TYPES.PRONE);
    assert.equal(token.kind, 'token');
    assert.equal(token.tokenType, 'prone');
    assert.equal(token.physics, 'ghost');
    assert.equal(token.label, 'Prone');
  });

  test('createToken rejects invalid type', () => {
    assert.throws(() => createToken('invalid'));
  });

  test('createToken uses custom label and colour', () => {
    const token = createToken(TOKEN_TYPES.OBJECTIVE, { label: 'Custom', colour: '#ff0000' });
    assert.equal(token.label, 'Custom');
    assert.equal(token.colour, '#ff0000');
  });

  test('createObjectiveMarker assigns side colour', () => {
    const red = createObjectiveMarker({ side: 'red' });
    const blue = createObjectiveMarker({ side: 'blue' });
    assert.equal(red.colour, '#ff3333');
    assert.equal(blue.colour, '#3399ff');
    assert.equal(red.isObjective, true);
  });

  test('createFactionMarker sets faction', () => {
    const marker = createFactionMarker('pano', '#00aa00');
    assert.equal(marker.faction, 'pano');
    assert.equal(marker.colour, '#00aa00');
  });

  test('applyToken adds state to model', () => {
    const model = { id: 1, states: ['prone'] };
    const updated = applyToken(model, TOKEN_TYPES.DOGGED);
    assert.ok(updated.states.includes('dogged'));
    assert.ok(updated.states.includes('prone'));
  });

  test('applyToken does not duplicate existing state', () => {
    const model = { id: 1, states: ['prone'] };
    const updated = applyToken(model, TOKEN_TYPES.PRONE);
    assert.equal(updated.states.filter(s => s === 'prone').length, 1);
  });

  test('removeToken removes state from model', () => {
    const model = { id: 1, states: ['prone', 'dogged'] };
    const updated = removeToken(model, TOKEN_TYPES.PRONE);
    assert.ok(!updated.states.includes('prone'));
    assert.ok(updated.states.includes('dogged'));
  });

  test('removeToken does not remove other states', () => {
    const model = { id: 1, states: ['prone'] };
    const updated = removeToken(model, TOKEN_TYPES.DOGGED);
    assert.ok(updated.states.includes('prone'));
  });

  test('getModelTokens returns all active tokens', () => {
    const model = { id: 1, states: ['prone', 'dogged', 'camouflage'] };
    assert.equal(getModelTokens(model).length, 3);
  });

  test('countObjectives counts markers by side', () => {
    const markers = [
      createObjectiveMarker({ side: 'red' }),
      createObjectiveMarker({ side: 'red' }),
      createObjectiveMarker({ side: 'blue' }),
    ];
    assert.equal(countObjectives(markers, 'red'), 2);
    assert.equal(countObjectives(markers, 'blue'), 1);
    assert.equal(countObjectives(markers), 3);
  });

  test('getObjectiveControl sums points per side', () => {
    const markers = [
      { isObjective: true, side: 'red', points: 5 },
      { isObjective: true, side: 'red', points: 3 },
      { isObjective: true, side: 'blue', points: 5 },
    ];
    const totals = getObjectiveControl(markers);
    assert.equal(totals.red, 8);
    assert.equal(totals.blue, 5);
  });
});

describe('L2. Movement Trays', () => {
  test('createMovementTray shows allowance and remaining', () => {
    const unit = { id: 1, team: 0, mov: 6 };
    const tray = createMovementTray(unit);
    assert.equal(tray.movement, 6);
    assert.equal(tray.remaining, 6);
    assert.equal(tray.label, 'MOV 6/6');
  });

  test('createMovementTray shows used movement', () => {
    const unit = { id: 1, team: 0, mov: 6, movementUsed: 3 };
    const tray = createMovementTray(unit);
    assert.equal(tray.remaining, 3);
    assert.equal(tray.label, 'MOV 3/6');
  });

  test('createMovementTray shows excess warning', () => {
    const unit = { id: 1, team: 0, mov: 6, movementUsed: 8 };
    const tray = createMovementTray(unit);
    assert.equal(tray.excess, true);
    assert.equal(tray.remaining, 0);
    assert.equal(tray.colour, '#ff3333');
  });

  test('updateMovementTray recalculates remaining', () => {
    const tray = createMovementTray({ id: 1, team: 0, mov: 6 });
    const updated = updateMovementTray(tray, 4);
    assert.equal(updated.remaining, 2);
    assert.equal(updated.label, 'MOV 2/6');
  });

  test('updateMovementTray flags excess', () => {
    const tray = createMovementTray({ id: 1, team: 0, mov: 6 });
    const updated = updateMovementTray(tray, 8);
    assert.equal(updated.excess, true);
    assert.equal(updated.remaining, 0);
  });

  test('getLargestGroupExcess finds max', () => {
    const trays = [
      createMovementTray({ id: 1, team: 0, mov: 6 }, { used: 4 }),
      createMovementTray({ id: 2, team: 0, mov: 6 }, { used: 9 }),
      createMovementTray({ id: 3, team: 0, mov: 6 }, { used: 2 }),
    ];
    assert.equal(getLargestGroupExcess(trays), 3);
  });

  test('getExcessTrays filters excess trays', () => {
    const trays = [
      createMovementTray({ id: 1, team: 0, mov: 6 }, { used: 4 }),
      createMovementTray({ id: 2, team: 0, mov: 6 }, { used: 8 }),
    ];
    assert.equal(getExcessTrays(trays).length, 1);
  });
});

describe('L3. Turn/Order Timers', () => {
  test('createTimer creates idle timer', () => {
    const timer = createTimer({ seconds: 60 });
    assert.equal(timer.state, TIMER_STATE.IDLE);
    assert.equal(timer.remaining, 60);
    assert.equal(timer.totalSeconds, 60);
  });

  test('startTimer begins countdown', () => {
    const timer = createTimer({ seconds: 60 });
    const started = startTimer(timer);
    assert.equal(started.state, TIMER_STATE.RUNNING);
    assert.equal(started.elapsed, 0);
  });

  test('pauseTimer pauses running timer', () => {
    const timer = startTimer(createTimer({ seconds: 60 }));
    const paused = pauseTimer(timer);
    assert.equal(paused.state, TIMER_STATE.PAUSED);
  });

  test('resumeTimer resumes paused timer', () => {
    const timer = pauseTimer(startTimer(createTimer({ seconds: 60 })));
    const resumed = resumeTimer(timer);
    assert.equal(resumed.state, TIMER_STATE.RUNNING);
  });

  test('advanceTimer counts down', () => {
    const timer = startTimer(createTimer({ seconds: 60 }));
    const advanced = advanceTimer(timer, 30);
    assert.equal(advanced.elapsed, 30);
    assert.equal(advanced.remaining, 30);
    assert.equal(advanced.state, TIMER_STATE.RUNNING);
  });

  test('advanceTimer finishes when time runs out', () => {
    const timer = startTimer(createTimer({ seconds: 60 }));
    const advanced = advanceTimer(timer, 60);
    assert.equal(advanced.remaining, 0);
    assert.equal(advanced.state, TIMER_STATE.FINISHED);
  });

  test('advanceTimer does not affect non-running timer', () => {
    const timer = createTimer({ seconds: 60 });
    const advanced = advanceTimer(timer, 30);
    assert.equal(advanced.elapsed, 0);
  });

  test('stopTimer applies bonus time', () => {
    const timer = { ...startTimer(createTimer({ seconds: 60, bonus: 10 })), elapsed: 40, remaining: 20 };
    const stopped = stopTimer(timer);
    assert.equal(stopped.state, TIMER_STATE.FINISHED);
    assert.equal(stopped.bonusApplied, 10);
  });

  test('resetTimer restores initial state', () => {
    const timer = advanceTimer(startTimer(createTimer({ seconds: 60 })), 30);
    const reset = resetTimer(timer);
    assert.equal(reset.state, TIMER_STATE.IDLE);
    assert.equal(reset.elapsed, 0);
    assert.equal(reset.remaining, 60);
  });

  test('getTimerColour returns player colour', () => {
    const timer = createTimer({ seconds: 60, player: 'red' });
    assert.equal(getTimerColour(timer), '#ff3333');
  });

  test('getTimerColour returns warning colour when low', () => {
    const timer = { ...startTimer(createTimer({ seconds: 60 })), remaining: 10, totalSeconds: 60 };
    assert.equal(getTimerColour(timer), '#ff3333');
  });

  test('getTimerColour returns grey when finished', () => {
    const timer = { state: TIMER_STATE.FINISHED, player: null, remaining: 0, totalSeconds: 60 };
    assert.equal(getTimerColour(timer), '#888888');
  });
});

describe('L4. Reinforcements', () => {
  test('createReinforcementBag creates empty bag', () => {
    const bag = createReinforcementBag();
    assert.equal(bag.kind, 'reinforcement_bag');
    assert.equal(bag.contents.length, 0);
    assert.equal(bag.autoReturn, true);
  });

  test('addToBag adds model', () => {
    const bag = createReinforcementBag();
    const updated = addToBag(bag, 'model1');
    assert.ok(updated.contents.includes('model1'));
  });

  test('addToBag does not duplicate', () => {
    const bag = createReinforcementBag({ contents: ['model1'] });
    const updated = addToBag(bag, 'model1');
    assert.equal(updated.contents.filter(id => id === 'model1').length, 1);
  });

  test('spawnFromBag moves model to spawned', () => {
    const bag = createReinforcementBag({ contents: ['model1', 'model2'] });
    const updated = spawnFromBag(bag, 'model1');
    assert.equal(updated.contents.length, 1);
    assert.ok(updated.spawned.includes('model1'));
  });

  test('spawnFromBag rejects model not in bag', () => {
    const bag = createReinforcementBag();
    assert.throws(() => spawnFromBag(bag, 'model1'));
  });

  test('autoReturnBag returns all spawned models', () => {
    const bag = createReinforcementBag({ contents: ['model1'] });
    const spawned = spawnFromBag(bag, 'model1');
    const returned = autoReturnBag(spawned);
    assert.ok(returned.contents.includes('model1'));
    assert.equal(returned.spawned.length, 0);
  });

  test('autoReturnBag does nothing when disabled', () => {
    const bag = createReinforcementBag({ contents: ['model1'], autoReturn: false });
    const spawned = spawnFromBag(bag, 'model1');
    const returned = autoReturnBag(spawned);
    assert.equal(returned.spawned.length, 1);
  });

  test('getAvailableSpawns returns contents', () => {
    const bag = createReinforcementBag({ contents: ['a', 'b'] });
    assert.deepEqual(getAvailableSpawns(bag), ['a', 'b']);
  });

  test('getSpawnedModels returns spawned list', () => {
    const bag = createReinforcementBag({ contents: ['a'] });
    const spawned = spawnFromBag(bag, 'a');
    assert.deepEqual(getSpawnedModels(spawned), ['a']);
  });

  test('serialize/deserialize table tools ext', () => {
    const state = {
      tokens: [createToken(TOKEN_TYPES.PRONE)],
      trays: [createMovementTray({ id: 1, team: 0, mov: 6 })],
      timers: [createTimer({ seconds: 60 })],
      bags: [createReinforcementBag({ contents: ['m1'] })],
    };
    const ser = serializeTableToolsExt(state);
    const deser = deserializeTableToolsExt(ser);
    assert.equal(deser.tokens.length, 1);
    assert.equal(deser.trays.length, 1);
    assert.equal(deser.timers.length, 1);
    assert.equal(deser.bags.length, 1);
  });

  test('deserialize handles null state', () => {
    const result = deserializeTableToolsExt(null);
    assert.equal(result.tokens.length, 0);
  });
});
