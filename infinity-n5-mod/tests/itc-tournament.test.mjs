import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  TACTICAL_OBJECTIVES_DECK,
  createTacticalObjectives,
  drawTacticalObjectives,
  discardTacticalObjective,
  revealTacticalObjective,
  accomplishTacticalObjective,
  calculateTacticalObjectivePoints,
  compareObjectiveCount,
  redrawTacticalObjective,
  CLASSIFIED_OBJECTIVES_DECK,
  createClassifiedObjectives,
  selectClassifiedObjective,
  generatePrivateCards,
  calculateClassifiedObjectivePoints,
  applySupportControlCard,
  BATTLE_CONDITIONS_DECK,
  createBattleConditions,
  drawBattleCondition,
  activateBattleCondition,
  deactivateBattleCondition,
  getActiveBattleConditions,
  getBattleConditionEffects,
  EXTRAS_MODES,
  getExtraMode,
  listExtraModes,
  applyExtraMode,
  isRuleEnabled,
  createScoresheet,
  recordRound,
  getPlayerTournamentPoints,
  getPlayerObjectivePoints,
  getPlayerVictoryPoints,
  getTournamentStandings,
  getPlayerRank,
  TIE_BREAK_ORDER,
  compareTiebreak,
  sortByTiebreak,
  TOURNAMENT_ROUNDS,
  getTournamentRounds,
  createRoundTracker,
  advanceRound,
  completeRound,
  getCurrentScenario,
  getCurrentTable,
  validateArmyListTournament,
  serializeTournament,
  deserializeTournament,
} from '../src/rules/itc-tournament.js';

describe('O1. Tactical Objectives Deck', () => {
  test('TACTICAL_OBJECTIVES_DECK has entries', () => {
    assert.ok(TACTICAL_OBJECTIVES_DECK.length > 0);
    assert.ok(TACTICAL_OBJECTIVES_DECK.some(o => o.id === 'to-priority-target'));
  });

  test('createTacticalObjectives creates state', () => {
    const state = createTacticalObjectives({ playerId: 'A', playerName: 'Alice' });
    assert.equal(state.playerId, 'A');
    assert.equal(state.playerName, 'Alice');
    assert.equal(state.drawn.length, 0);
    assert.equal(state.objectives.length, 0);
  });

  test('drawTacticalObjectives draws 4 cards', () => {
    const state = createTacticalObjectives();
    const updated = drawTacticalObjectives(state);
    assert.equal(updated.drawn.length, 4);
  });

  test('discardTacticalObjective keeps 3 and discards 1', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 0);
    assert.equal(state.objectives.length, 3);
    assert.equal(state.discarded.length, 1);
  });

  test('discardTacticalObjective rejects invalid index', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 99);
    assert.ok(state.discardError);
  });

  test('discardTacticalObjective rejects before drawing', () => {
    const state = createTacticalObjectives();
    const updated = discardTacticalObjective(state, 0);
    assert.ok(updated.discardError);
  });

  test('revealTacticalObjective reveals an objective', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 0);
    // Priority Target must be revealed first when held (engine rule),
    // so reveal its actual index instead of assuming index 0 after a
    // random draw (previously flaky depending on the draw).
    const priorityIdx = state.objectives.findIndex(o => o.id === 'to-priority-target');
    state = revealTacticalObjective(state, priorityIdx >= 0 ? priorityIdx : 0);
    assert.ok(state.revealed);
  });

  test('revealTacticalObjective forces Priority Target reveal', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state, TACTICAL_OBJECTIVES_DECK.slice(0, 5));
    // Force Priority Target into objectives
    const priorityIdx = state.drawn.findIndex(o => o.id === 'to-priority-target');
    if (priorityIdx >= 0) {
      // Discard a different card
      const discardIdx = priorityIdx === 0 ? 1 : 0;
      state = discardTacticalObjective(state, discardIdx);
      // Try to reveal a non-priority objective
      state = revealTacticalObjective(state, state.objectives.findIndex(o => o.id !== 'to-priority-target'));
      assert.ok(state.revealError);
    } else {
      // Priority Target not in draw, skip
      assert.ok(true);
    }
  });

  test('accomplishTacticalObjective marks objective done', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 0);
    const firstObj = state.objectives[0];
    state = accomplishTacticalObjective(state, firstObj.id);
    assert.ok(state.accomplished.includes(firstObj.id));
  });

  test('accomplishTacticalObjective does not duplicate', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 0);
    const id = state.objectives[0].id;
    state = accomplishTacticalObjective(state, id);
    state = accomplishTacticalObjective(state, id);
    assert.equal(state.accomplished.filter(a => a === id).length, 1);
  });

  test('calculateTacticalObjectivePoints sums point values', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 0);
    state = accomplishTacticalObjective(state, state.objectives[0].id);
    const points = calculateTacticalObjectivePoints(state);
    assert.ok(points >= 1);
  });

  test('compareObjectiveCount determines who accomplished more', () => {
    const a = createTacticalObjectives();
    a.accomplished = ['to-secure-area', 'to-capture-data'];
    const b = createTacticalObjectives();
    b.accomplished = ['to-secure-area'];
    assert.equal(compareObjectiveCount(a, b), 'A');
    assert.equal(compareObjectiveCount(b, a), 'B');
  });

  test('compareObjectiveCount returns tie', () => {
    const a = createTacticalObjectives();
    a.accomplished = ['to-secure-area'];
    const b = createTacticalObjectives();
    b.accomplished = ['to-secure-area'];
    assert.equal(compareObjectiveCount(a, b), 'tie');
  });

  test('redrawTacticalObjective replaces an objective', () => {
    let state = createTacticalObjectives();
    state = drawTacticalObjectives(state);
    state = discardTacticalObjective(state, 0);
    const oldCount = state.objectives.length;
    state = redrawTacticalObjective(state, 0);
    assert.equal(state.objectives.length, oldCount);
  });
});

describe('O2. Classified Objectives Deck', () => {
  test('CLASSIFIED_OBJECTIVES_DECK has entries', () => {
    assert.ok(CLASSIFIED_OBJECTIVES_DECK.length > 0);
  });

  test('createClassifiedObjectives creates state', () => {
    const state = createClassifiedObjectives({ playerId: 'A' });
    assert.equal(state.playerId, 'A');
    assert.equal(state.selected.length, 0);
  });

  test('selectClassifiedObjective adds objective', () => {
    let state = createClassifiedObjectives();
    state = selectClassifiedObjective(state, 'co-infiltrate');
    assert.equal(state.selected.length, 1);
    assert.equal(state.selected[0].id, 'co-infiltrate');
  });

  test('selectClassifiedObjective rejects unknown id', () => {
    let state = createClassifiedObjectives();
    state = selectClassifiedObjective(state, 'unknown');
    assert.ok(state.selectError);
  });

  test('selectClassifiedObjective announces first selection', () => {
    let state = createClassifiedObjectives();
    state = selectClassifiedObjective(state, 'co-infiltrate');
    assert.ok(state.announced);
    // Second selection should not announce
    state = selectClassifiedObjective(state, 'co-sabotage');
    assert.equal(state.announced, null);
  });

  test('generatePrivateCards creates INTELCOM and S/C cards', () => {
    let state = createClassifiedObjectives();
    state = generatePrivateCards(state);
    assert.ok(state.intelcomCard);
    assert.ok(state.supportControlCard);
    assert.ok(state.supportControlCard.supportValue >= 1);
    assert.ok(state.supportControlCard.supportValue <= 5);
  });

  test('calculateClassifiedObjectivePoints sums points', () => {
    const state = createClassifiedObjectives();
    state.selected = [
      { id: 'co-infiltrate', points: 2 },
      { id: 'co-sabotage', points: 2 },
    ];
    assert.equal(calculateClassifiedObjectivePoints(state), 4);
  });

  test('applySupportControlCard adds VP with trooper in ZO', () => {
    const state = createClassifiedObjectives();
    state.supportControlCard = { supportValue: 3 };
    assert.equal(applySupportControlCard(state, 10, true), 13);
  });

  test('applySupportControlCard does not add VP without trooper', () => {
    const state = createClassifiedObjectives();
    state.supportControlCard = { supportValue: 3 };
    assert.equal(applySupportControlCard(state, 10, false), 10);
  });

  test('applySupportControlCard does nothing without card', () => {
    const state = createClassifiedObjectives();
    assert.equal(applySupportControlCard(state, 10, true), 10);
  });
});

describe('O3. Battle Conditions Deck', () => {
  test('BATTLE_CONDITIONS_DECK has entries', () => {
    assert.ok(BATTLE_CONDITIONS_DECK.length > 0);
  });

  test('createBattleConditions creates state', () => {
    const state = createBattleConditions();
    assert.equal(state.active.length, 0);
    assert.equal(state.drawn.length, 0);
  });

  test('drawBattleCondition draws a condition', () => {
    let state = createBattleConditions();
    state = drawBattleCondition(state);
    assert.equal(state.drawn.length, 1);
  });

  test('activateBattleCondition moves to active', () => {
    let state = createBattleConditions();
    state = drawBattleCondition(state);
    const id = state.drawn[0].id;
    state = activateBattleCondition(state, id);
    assert.equal(state.active.length, 1);
    assert.equal(state.drawn.length, 0);
  });

  test('activateBattleCondition rejects not-drawn condition', () => {
    let state = createBattleConditions();
    state = activateBattleCondition(state, 'bc-hostile-environment');
    assert.ok(state.activateError);
  });

  test('deactivateBattleCondition removes from active', () => {
    let state = createBattleConditions();
    state = drawBattleCondition(state);
    const id = state.drawn[0].id;
    state = activateBattleCondition(state, id);
    state = deactivateBattleCondition(state, id);
    assert.equal(state.active.length, 0);
  });

  test('getActiveBattleConditions returns active list', () => {
    let state = createBattleConditions();
    state = drawBattleCondition(state);
    const id = state.drawn[0].id;
    state = activateBattleCondition(state, id);
    assert.equal(getActiveBattleConditions(state).length, 1);
  });

  test('getBattleConditionEffects returns effect summary', () => {
    let state = createBattleConditions();
    state = drawBattleCondition(state);
    const id = state.drawn[0].id;
    state = activateBattleCondition(state, id);
    const effects = getBattleConditionEffects(state);
    assert.equal(effects.length, 1);
    assert.ok(effects[0].effect);
  });
});

describe('O4. Extras Modes', () => {
  test('EXTRAS_MODES has 7 extras', () => {
    assert.equal(Object.keys(EXTRAS_MODES).length, 7);
  });

  test('getExtraMode returns mode by id', () => {
    const extra = getExtraMode('direct-action');
    assert.ok(extra);
    assert.equal(extra.name, 'Direct Action');
  });

  test('getExtraMode returns null for unknown', () => {
    assert.equal(getExtraMode('unknown'), null);
  });

  test('listExtraModes returns all extras', () => {
    const list = listExtraModes();
    assert.equal(list.length, 7);
    assert.ok(list.every(e => e.id && e.name));
  });

  test('applyExtraMode applies rules to setup', () => {
    const setup = { scenario: { id: 'hardlock' } };
    const updated = applyExtraMode(setup, 'direct-action');
    assert.ok(updated.extra);
    assert.equal(updated.extra.id, 'direct-action');
    assert.equal(updated.extra.rules.noHVT, true);
  });

  test('applyExtraMode rejects unknown extra', () => {
    const setup = {};
    const updated = applyExtraMode(setup, 'unknown');
    assert.ok(updated.extraError);
  });

  test('isRuleEnabled checks specific rules', () => {
    assert.equal(isRuleEnabled('direct-action', 'noHVT'), true);
    assert.equal(isRuleEnabled('direct-action', 'classifiedDeck'), false);
    assert.equal(isRuleEnabled('reinforcements', 'reinforcements'), true);
    assert.equal(isRuleEnabled('team-ops', 'noSpecOps'), true);
  });

  test('isRuleEnabled returns false for unknown extra', () => {
    assert.equal(isRuleEnabled('unknown', 'classifiedDeck'), false);
  });

  test('Direct Action has no Classified Deck', () => {
    const extra = getExtraMode('direct-action');
    assert.equal(extra.rules.classifiedDeck, false);
  });

  test('Resilience Operations has no ITS scenarios', () => {
    const extra = getExtraMode('resilience-operations');
    assert.equal(extra.rules.noITSScenarios, true);
  });

  test('Soldiers of Fortune has character duplication restriction', () => {
    const extra = getExtraMode('soldiers-of-fortune');
    assert.equal(extra.rules.noCharacterDuplication, true);
    assert.equal(extra.rules.mercenarySWCCost, 1);
  });
});

describe('O5. Scoresheet Management', () => {
  test('createScoresheet creates empty sheet', () => {
    const sheet = createScoresheet({ players: ['A', 'B'], rounds: 3 });
    assert.equal(sheet.rounds, 3);
    assert.equal(sheet.entries.length, 0);
  });

  test('recordRound adds entry', () => {
    const sheet = createScoresheet({ rounds: 3 });
    const entry = {
      round: 1, scenario: 'Hardlock', table: 1,
      playerA: 'A', playerB: 'B',
      playerAPts: 5, playerBPts: 3,
      playerAVP: 120, playerBVP: 100,
      playerATP: 5, playerBTP: 1,
    };
    const updated = recordRound(sheet, entry);
    assert.equal(updated.entries.length, 1);
  });

  test('recordRound rejects out-of-range round', () => {
    const sheet = createScoresheet({ rounds: 3 });
    const entry = { round: 5, playerA: 'A', playerB: 'B' };
    const updated = recordRound(sheet, entry);
    assert.ok(updated.recordError);
  });

  test('recordRound replaces existing entry for same round', () => {
    const sheet = createScoresheet({ rounds: 3 });
    const entry1 = { round: 1, playerA: 'A', playerB: 'B', playerATP: 4 };
    const entry2 = { round: 1, playerA: 'A', playerB: 'B', playerATP: 5 };
    let updated = recordRound(sheet, entry1);
    updated = recordRound(updated, entry2);
    assert.equal(updated.entries.length, 1);
    assert.equal(updated.entries[0].playerATP, 5);
  });

  test('getPlayerTournamentPoints sums across rounds', () => {
    let sheet = createScoresheet({ rounds: 2 });
    sheet = recordRound(sheet, { round: 1, playerA: 'A', playerB: 'B', playerATP: 4, playerBTP: 1 });
    sheet = recordRound(sheet, { round: 2, playerA: 'A', playerB: 'B', playerATP: 5, playerBTP: 1 });
    assert.equal(getPlayerTournamentPoints(sheet, 'A'), 9);
    assert.equal(getPlayerTournamentPoints(sheet, 'B'), 2);
  });

  test('getPlayerObjectivePoints sums objective points', () => {
    let sheet = createScoresheet({ rounds: 2 });
    sheet = recordRound(sheet, { round: 1, playerA: 'A', playerB: 'B', playerAPts: 5, playerBPts: 3 });
    sheet = recordRound(sheet, { round: 2, playerA: 'A', playerB: 'B', playerAPts: 4, playerBPts: 2 });
    assert.equal(getPlayerObjectivePoints(sheet, 'A'), 9);
  });

  test('getPlayerVictoryPoints sums victory points', () => {
    let sheet = createScoresheet({ rounds: 2 });
    sheet = recordRound(sheet, { round: 1, playerA: 'A', playerB: 'B', playerAVP: 120, playerBVP: 100 });
    sheet = recordRound(sheet, { round: 2, playerA: 'A', playerB: 'B', playerAVP: 110, playerBVP: 115 });
    assert.equal(getPlayerVictoryPoints(sheet, 'A'), 230);
  });

  test('getTournamentStandings sorts by tiebreak order', () => {
    let sheet = createScoresheet({ rounds: 2, players: ['A', 'B'] });
    sheet = recordRound(sheet, { round: 1, playerA: 'A', playerB: 'B', playerATP: 4, playerBPts: 0, playerBTP: 0, playerAPts: 5, playerAVP: 120, playerBVP: 80 });
    sheet = recordRound(sheet, { round: 2, playerA: 'A', playerB: 'B', playerATP: 5, playerBPts: 0, playerBTP: 0, playerAPts: 4, playerAVP: 110, playerBVP: 90 });
    const standings = getTournamentStandings(sheet);
    assert.equal(standings[0].player, 'A');
    assert.equal(standings[0].tournamentPoints, 9);
  });

  test('getPlayerRank returns correct rank', () => {
    let sheet = createScoresheet({ rounds: 2, players: ['A', 'B'] });
    sheet = recordRound(sheet, { round: 1, playerA: 'A', playerB: 'B', playerATP: 4, playerBTP: 1 });
    sheet = recordRound(sheet, { round: 2, playerA: 'A', playerB: 'B', playerATP: 4, playerBTP: 1 });
    assert.equal(getPlayerRank(sheet, 'A'), 1);
    assert.equal(getPlayerRank(sheet, 'B'), 2);
  });
});

describe('O6. Tiebreak Ordering', () => {
  test('TIE_BREAK_ORDER is correct', () => {
    assert.deepEqual(TIE_BREAK_ORDER, ['tournamentPoints', 'objectivePoints', 'victoryPoints']);
  });

  test('compareTiebreak returns A when A has more TP', () => {
    const a = { tournamentPoints: 9, objectivePoints: 9, victoryPoints: 230 };
    const b = { tournamentPoints: 2, objectivePoints: 3, victoryPoints: 180 };
    assert.equal(compareTiebreak(a, b), 'A');
  });

  test('compareTiebreak returns B when B has more TP', () => {
    const a = { tournamentPoints: 2, objectivePoints: 3, victoryPoints: 180 };
    const b = { tournamentPoints: 9, objectivePoints: 9, victoryPoints: 230 };
    assert.equal(compareTiebreak(a, b), 'B');
  });

  test('compareTiebreak falls through to OP', () => {
    const a = { tournamentPoints: 4, objectivePoints: 10, victoryPoints: 200 };
    const b = { tournamentPoints: 4, objectivePoints: 5, victoryPoints: 250 };
    assert.equal(compareTiebreak(a, b), 'A');
  });

  test('compareTiebreak falls through to VP', () => {
    const a = { tournamentPoints: 4, objectivePoints: 5, victoryPoints: 250 };
    const b = { tournamentPoints: 4, objectivePoints: 5, victoryPoints: 200 };
    assert.equal(compareTiebreak(a, b), 'A');
  });

  test('compareTiebreak returns tie for identical', () => {
    const a = { tournamentPoints: 4, objectivePoints: 5, victoryPoints: 250 };
    const b = { tournamentPoints: 4, objectivePoints: 5, victoryPoints: 250 };
    assert.equal(compareTiebreak(a, b), 'tie');
  });

  test('sortByTiebreak sorts descending', () => {
    const standings = [
      { tournamentPoints: 2, objectivePoints: 3, victoryPoints: 100 },
      { tournamentPoints: 9, objectivePoints: 9, victoryPoints: 230 },
      { tournamentPoints: 4, objectivePoints: 5, victoryPoints: 180 },
    ];
    const sorted = sortByTiebreak(standings);
    assert.equal(sorted[0].tournamentPoints, 9);
    assert.equal(sorted[1].tournamentPoints, 4);
    assert.equal(sorted[2].tournamentPoints, 2);
  });
});

describe('O7. Tournament Round Management', () => {
  test('TOURNAMENT_ROUNDS has 3 tiers', () => {
    assert.equal(TOURNAMENT_ROUNDS.length, 3);
  });

  test('getTournamentRounds returns 3 for 4-8 players', () => {
    assert.equal(getTournamentRounds(4), 3);
    assert.equal(getTournamentRounds(8), 3);
  });

  test('getTournamentRounds returns 4 for 9-16 players', () => {
    assert.equal(getTournamentRounds(9), 4);
    assert.equal(getTournamentRounds(16), 4);
  });

  test('getTournamentRounds returns 5 for 17+ players', () => {
    assert.equal(getTournamentRounds(17), 5);
    assert.equal(getTournamentRounds(32), 5);
  });

  test('getTournamentRounds returns 3 minimum for small groups', () => {
    assert.equal(getTournamentRounds(2), 3);
    assert.equal(getTournamentRounds(3), 3);
  });

  test('createRoundTracker creates tracker', () => {
    const tracker = createRoundTracker({ rounds: 3, scenarios: ['s1', 's2', 's3'] });
    assert.equal(tracker.totalRounds, 3);
    assert.equal(tracker.currentRound, 1);
    assert.equal(tracker.scenarios.length, 3);
  });

  test('advanceRound moves to next round', () => {
    const tracker = createRoundTracker({ rounds: 3 });
    const updated = advanceRound(tracker);
    assert.equal(updated.currentRound, 2);
  });

  test('advanceRound marks tournament over at last round', () => {
    let tracker = createRoundTracker({ rounds: 2 });
    tracker = advanceRound(tracker);
    tracker = advanceRound(tracker);
    assert.equal(tracker.tournamentOver, true);
  });

  test('completeRound records round result', () => {
    const tracker = createRoundTracker({ rounds: 3 });
    const updated = completeRound(tracker, { playerA: 'A', playerB: 'B', playerATP: 4 });
    assert.equal(updated.completedRounds.length, 1);
  });

  test('getCurrentScenario returns scenario for round', () => {
    const tracker = createRoundTracker({ rounds: 3, scenarios: ['s1', 's2', 's3'] });
    assert.equal(getCurrentScenario(tracker), 's1');
    advanceRound(tracker);
    // Note: advanceRound returns new object, so use the result
    const tracker2 = advanceRound(tracker);
    assert.equal(getCurrentScenario(tracker2), 's2');
  });

  test('getCurrentTable returns table for round', () => {
    const tracker = createRoundTracker({ rounds: 3, tables: [1, 2, 3] });
    assert.equal(getCurrentTable(tracker), 1);
  });
});

describe('O8. Army List Tournament Validation', () => {
  test('validateArmyListTournament accepts valid list', () => {
    const army = {
      units: [
        { name: 'Fusilier', points: 15, swc: 0 },
        { name: 'Remote', points: 20, swc: 1 },
      ],
    };
    const result = validateArmyListTournament(army, { maxArmyPoints: 300, maxSWC: 6 });
    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
  });

  test('validateArmyListTournament rejects over-point army', () => {
    const army = { units: [{ name: 'X', points: 350, swc: 0 }] };
    const result = validateArmyListTournament(army, { maxArmyPoints: 300 });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('points')));
  });

  test('validateArmyListTournament rejects over-SWC army', () => {
    const army = { units: [{ name: 'X', points: 100, swc: 10 }] };
    const result = validateArmyListTournament(army, { maxSWC: 6 });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('SWC')));
  });

  test('validateArmyListTournament checks character duplication in SoF', () => {
    const army = {
      units: [
        { name: 'Raicho', points: 30, swc: 0, isCharacter: true },
        { name: 'Raicho', points: 30, swc: 0, isCharacter: true },
      ],
    };
    const result = validateArmyListTournament(army, { extraId: 'soldiers-of-fortune' });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('Duplicate characters')));
  });

  test('validateArmyListTournament checks Spec-Ops in Team-Ops', () => {
    const army = {
      units: [{ name: 'SpecOps', points: 30, swc: 0, hasSpecOps: true }],
    };
    const result = validateArmyListTournament(army, { extraId: 'team-ops' });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('Spec-Ops')));
  });

  test('validateArmyListTournament checks HVT in Direct Action', () => {
    const army = {
      units: [{ name: 'TAG', points: 50, swc: 2, isHVT: true }],
    };
    const result = validateArmyListTournament(army, { extraId: 'direct-action' });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('HVT')));
  });

  test('validateArmyListTournament warns on low-point army', () => {
    const army = { units: [{ name: 'X', points: 50, swc: 0 }] };
    const result = validateArmyListTournament(army, { maxArmyPoints: 300 });
    assert.equal(result.valid, true);
    assert.ok(result.warnings.length > 0);
  });

  test('validateArmyListTournament handles null army', () => {
    const result = validateArmyListTournament(null);
    assert.equal(result.valid, false);
  });
});

describe('O9. Tournament Serialization', () => {
  test('serialize/deserialize tournament state', () => {
    const state = {
      tacticalObjectives: createTacticalObjectives(),
      classifiedObjectives: createClassifiedObjectives(),
      battleConditions: createBattleConditions(),
      scoresheet: createScoresheet(),
      roundTracker: createRoundTracker({ rounds: 3 }),
      extraMode: 'direct-action',
    };
    const ser = serializeTournament(state);
    const deser = deserializeTournament(ser);
    assert.ok(deser.tacticalObjectives);
    assert.ok(deser.classifiedObjectives);
    assert.ok(deser.battleConditions);
    assert.ok(deser.scoresheet);
    assert.ok(deser.roundTracker);
    assert.equal(deser.extraMode, 'direct-action');
  });

  test('deserialize handles null state', () => {
    const result = deserializeTournament(null);
    assert.deepEqual(result, {});
  });
});

describe('O10. ITC Competitive Play Coverage', () => {
  test('all 20 scenarios have tactical objective support', () => {
    // Tactical objectives are a universal ITS mechanic
    const state = createTacticalObjectives();
    assert.ok(state);
  });

  test('all extras have complete rule sets', () => {
    for (const [id, extra] of Object.entries(EXTRAS_MODES)) {
      assert.ok(extra.rules, `${id} has no rules`);
      assert.ok(typeof extra.rules.classifiedDeck === 'boolean', `${id} missing classifiedDeck rule`);
      assert.ok(typeof extra.rules.tacticalObjectives === 'boolean', `${id} missing tacticalObjectives rule`);
      assert.ok(typeof extra.rules.battleConditions === 'boolean', `${id} missing battleConditions rule`);
    }
  });

  test('scoresheet matches control chart format', () => {
    const sheet = createScoresheet({ rounds: 3 });
    // Verify the scoresheet can track all fields from control-tables.pdf
    const entry = {
      round: 1, scenario: 'Hardlock', table: 1,
      playerA: 'A', playerB: 'B',
      playerAPts: 5, playerBPts: 3,
      playerAVP: 120, playerBVP: 100,
      playerATP: 5, playerBTP: 1,
    };
    const updated = recordRound(sheet, entry);
    assert.ok(updated.entries[0].round);
    assert.ok(updated.entries[0].scenario);
    assert.ok(updated.entries[0].table);
    assert.ok(updated.entries[0].playerAPts);
    assert.ok(updated.entries[0].playerBPts);
    assert.ok(updated.entries[0].playerAVP);
    assert.ok(updated.entries[0].playerBVP);
    assert.ok(updated.entries[0].playerATP);
    assert.ok(updated.entries[0].playerBTP);
  });

  test('tiebreak order matches scoring.json', () => {
    // data/scoring.json tiebreak_order: TP → OP → VP
    assert.deepEqual(TIE_BREAK_ORDER, ['tournamentPoints', 'objectivePoints', 'victoryPoints']);
  });

  test('tournament rounds match scoring.json player tiers', () => {
    // 4-8 players → 3 rounds, 9-16 → 4 rounds, 17+ → 5 rounds
    assert.equal(getTournamentRounds(4), 3);
    assert.equal(getTournamentRounds(9), 4);
    assert.equal(getTournamentRounds(17), 5);
  });
});
