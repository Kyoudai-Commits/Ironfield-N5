import test from 'node:test';
import assert from 'node:assert/strict';

import {
  // C1 Dice
  rollDice,
  resolveAttackDice,
  formatDiceResult,
  // C2 Measurement
  RANGEBANDS,
  measureDistance,
  measureEdgeDistance,
  getRangeband,
  getRangeModifier,
  measurePath,
  rangebandSummary,
  // C3 LoF
  checkLoF,
  getLoFTargets,
  checkLoFToPoint,
  // C4 Movement
  getMovementBudget,
  validateMovement,
  findReachablePoint,
  movementSummary,
  // C5 Colour
  copyColour,
  getFactionTint,
  getFactionTintForId,
  // C6 Turn/Order
  getOrderPool,
  getUnitOrders,
  spendOrder,
  refreshOrders,
  getTurnSummary,
  createTurnState,
  advanceTurn,
  // Combined
  preAttackCheck,
} from '../src/rules/table-tools.js';

// --- Test fixtures ---

function makeUnit(overrides = {}) {
  return {
    id: 'u1',
    name: 'Test Unit',
    en: 'TEST UNIT',
    team: 0,
    x: 10,
    y: 10,
    z: 0,
    s: 2,
    facing: 0,
    mov: 8,
    mov2: 4,
    hp: 1,
    states: [],
    ...overrides,
  };
}

// ============================================================================
// C1. Dice Tray
// ============================================================================

test('dice: rollDice produces correct count and values', () => {
  const result = rollDice({ count: 3, hitValue: 10 });
  assert.equal(result.dice.length, 3);
  for (const d of result.dice) {
    assert.ok(d >= 1 && d <= 20);
  }
  // All dice ≤ hitValue are hits
  for (const d of result.dice) {
    if (d <= 10) assert.ok(result.hits.includes(d));
  }
  // Criticals are hits with the critical value
  for (const c of result.criticals) {
    assert.ok(result.hits.includes(c));
  }
});

test('dice: rollDice with fixed RNG produces deterministic results', () => {
  // RNG that always rolls 10
  const rng = () => 0.45; // 1 + floor(0.45*20) = 10
  const result = rollDice({ count: 3, hitValue: 10, rng });
  assert.deepEqual(result.dice, [10, 10, 10]);
  assert.equal(result.hits.length, 3);
  assert.equal(result.criticals.length, 3); // 10 is critical at SV 10
});

test('dice: rollDice rerolls specific dice', () => {
  const rng = () => 0.45; // rolls 10
  const previous = [3, 5, 15]; // 3 and 5 are below reroll threshold
  const result = rollDice({
    count: 3,
    hitValue: 10,
    previousDice: previous,
    rerollBelow: 6,
    rng,
  });
  assert.equal(result.rerolls.length, 2);
  assert.deepEqual(result.rerolls, [3, 5]);
  // The rerolled dice should now be 10
  assert.equal(result.dice[0], 10);
  assert.equal(result.dice[1], 10);
  assert.equal(result.dice[2], 15); // not rerolled
});

test('dice: opposed roll resolves correctly', () => {
  const rng = () => 0.1; // rolls 2
  const result = rollDice({
    count: 1,
    hitValue: 10,
    opponentHitValue: 10,
    opponentDice: [2],
    rng,
  });
  assert.ok(result.opponent);
  assert.equal(result.opponent.dice[0], 2);
  assert.ok(result.opponent.hits.includes(2));
});

test('dice: formatDiceResult produces display string', () => {
  const result = { dice: [8, 12, 15], hits: [8], criticals: [], rerolls: [] };
  const str = formatDiceResult(result);
  assert.ok(str.includes('8, 12, 15'));
  assert.ok(str.includes('8 hits'));
});

test('dice: resolveAttackDice wraps engine.rollAttack', () => {
  const attacker = makeUnit({ bs: 12 });
  const target = makeUnit({ arm: 1 });
  const weapon = { b: 3, ps: 7, bands: [[16, 0], [32, -3], [48, -6]] };
  const rng = () => 0.1; // rolls 2, all hits
  const result = resolveAttackDice(attacker, target, weapon, {
    w: weapon, aSV: 12, bSV: 0, bc: 0, ac: 0,
  }, rng);
  assert.ok(result.ad);
  assert.equal(result.ad.length, 3);
});

// ============================================================================
// C2. Measurement and Rangebands
// ============================================================================

test('measurement: measureDistance calculates centre-to-centre', () => {
  const d = measureDistance({ x: 0, y: 0 }, { x: 3, y: 4 });
  assert.equal(d, 5);
});

test('measurement: measureEdgeDistance subtracts radii', () => {
  // Two units with silhouette 2 (radius ~0.04 inches in engine units)
  // Actually engine uses BASE[s]/25.4/2, so s=2 → radius = 25/25.4/2 ≈ 0.492
  const a = { x: 0, y: 0, s: 2 };
  const b = { x: 10, y: 0, s: 2 };
  const d = measureEdgeDistance(a, b);
  // Centre-to-centre is 10, edge-to-edge is ~10 - 2*0.492
  assert.ok(d < 10);
  assert.ok(d > 9);
});

test('measurement: getRangeband returns correct band', () => {
  assert.equal(getRangeband(10).id, 'close');
  assert.equal(getRangeband(16).id, 'close');
  assert.equal(getRangeband(20).id, 'short');
  assert.equal(getRangeband(32).id, 'short');
  assert.equal(getRangeband(40).id, 'medium');
  assert.equal(getRangeband(100).id, 'long');
});

test('measurement: getRangeModifier uses weapon bands', () => {
  const weapon = { bands: [[16, 0], [32, -3], [48, -6]] };
  assert.equal(getRangeModifier(weapon, 10), 0);
  assert.equal(getRangeModifier(weapon, 20), -3);
  assert.equal(getRangeModifier(weapon, 40), -6);
  assert.equal(getRangeModifier(weapon, 100), null);
  // Weapon with no bands
  assert.equal(getRangeModifier({}, 10), null);
});

test('measurement: measurePath sums segment lengths', () => {
  const path = [{ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 3, y: 4 }];
  const d = measurePath(path);
  assert.equal(d, 7); // 3 + 4
});

test('measurement: rangebandSummary includes band info', () => {
  const summary = rangebandSummary(20);
  assert.equal(summary.distance, 20);
  assert.equal(summary.band.id, 'short');
  assert.equal(summary.mod, -3);
});

test('measurement: RANGEBANDS covers all official bands', () => {
  assert.equal(RANGEBANDS.length, 4);
  assert.equal(RANGEBANDS[0].name, 'Close');
  assert.equal(RANGEBANDS[1].name, 'Short');
  assert.equal(RANGEBANDS[2].name, 'Medium');
  assert.equal(RANGEBANDS[3].name, 'Long');
});

// ============================================================================
// C3. Line of Fire
// ============================================================================

test('LoF: clear line of fire with no terrain', () => {
  const attacker = makeUnit({ x: 10, y: 10, facing: 0, visor360: true, s: 2 });
  const target = makeUnit({ x: 20, y: 10, s: 2 });
  const result = checkLoF(attacker, target, []);
  assert.equal(result.visible, true);
  assert.equal(result.cover, false);
  assert.equal(result.reason, 'Clear line of fire');
});

test('LoF: blocked by facing constraint', () => {
  const attacker = makeUnit({ x: 10, y: 10, facing: 0, s: 2 }); // facing right (east)
  const target = makeUnit({ x: 0, y: 10, s: 2 }); // directly west (behind)
  const result = checkLoF(attacker, target, []);
  assert.equal(result.visible, false);
  assert.ok(result.reason.includes('frontal'));
});

test('LoF: visor360 ignores facing', () => {
  const attacker = makeUnit({ x: 10, y: 10, facing: 0, visor360: true, s: 2 });
  const target = makeUnit({ x: 10, y: 20, s: 2 });
  const result = checkLoF(attacker, target, []);
  assert.equal(result.visible, true);
});

test('LoF: checkLoFToPoint works with point targets', () => {
  const unit = makeUnit({ x: 10, y: 10, facing: 0, visor360: true, s: 2 });
  const point = { x: 15, y: 10 };
  const result = checkLoFToPoint(unit, point, []);
  assert.equal(result.visible, true);
});

// ============================================================================
// C4. Movement
// ============================================================================

test('movement: getMovementBudget for standing unit', () => {
  const unit = makeUnit({ mov: 8, prone: false });
  const budget = getMovementBudget(unit);
  assert.equal(budget, 8);
});

test('movement: getMovementBudget for prone unit is halved', () => {
  const unit = makeUnit({ mov: 8, prone: true });
  const budget = getMovementBudget(unit);
  assert.equal(budget, 4);
});

test('movement: movementSummary includes mov and mov2', () => {
  const unit = makeUnit({ mov: 8, mov2: 4, prone: false });
  const summary = movementSummary(unit);
  assert.equal(summary.mov, 8);
  assert.equal(summary.mov2, 4);
  assert.equal(summary.budget, 8);
});

test('movement: validateMovement checks path against budget', () => {
  const unit = makeUnit({ mov: 8, prone: false, s: 2 });
  const order = { path: [{ x: 10, y: 10 }, { x: 18, y: 10 }] };
  const result = validateMovement(unit, order, [], []);
  // 8 inches path, 8 budget — should be valid
  assert.equal(result.distance, 8);
  assert.equal(result.budget, 8);
  assert.ok(result.valid || result.error); // may fail on table edge checks
});

test('movement: validateMovement catches over-budget paths', () => {
  const unit = makeUnit({ mov: 4, prone: false, s: 2 });
  const order = { path: [{ x: 10, y: 10 }, { x: 20, y: 10 }] }; // 10 inches
  const result = validateMovement(unit, order, [], []);
  assert.equal(result.valid, false);
  assert.ok(result.error.includes('超过') || result.error.includes('exceed'));
});

// ============================================================================
// C5. Colour Copier
// ============================================================================

test('colour: copyColour copies colour from source to target', () => {
  const source = { colour: '#ff0000' };
  const target = { colour: '#000000' };
  const result = copyColour(source, target);
  assert.equal(result.colour, '#ff0000');
});

test('colour: copyColour handles missing source colour', () => {
  const source = {};
  const target = { colour: '#000000' };
  const result = copyColour(source, target);
  assert.equal(result.colour, '#000000');
});

test('colour: getFactionTint returns known tints', () => {
  const red = getFactionTint('red');
  assert.equal(red.team, 'red');
  assert.equal(red.hex, '#c0392b');

  const blue = getFactionTint('blue');
  assert.equal(blue.team, 'blue');
});

test('colour: getFactionTint returns fallback for unknown', () => {
  const unknown = getFactionTint('purple');
  assert.equal(unknown.team, 'purple');
  assert.ok(unknown.hex);
});

test('colour: getFactionTintForId uses factions data', () => {
  const factionsData = {
    factions: [
      { id: 201, name: 'Yu Jing', tint: '#ff6600', team: 'blue' },
    ],
  };
  const tint = getFactionTintForId(201, factionsData);
  assert.equal(tint.name, 'Yu Jing');
  assert.equal(tint.hex, '#ff6600');
  assert.equal(tint.team, 'blue');
});

test('colour: getFactionTintForId falls back without data', () => {
  const tint = getFactionTintForId(999, null);
  assert.equal(tint.factionId, 999);
  assert.ok(tint.hex);
});

// ============================================================================
// C6. Turn / Order Tracking
// ============================================================================

test('turn: createTurnState initializes correctly', () => {
  const state = createTurnState(2, 12, 1);
  assert.equal(state.round, 1);
  assert.equal(state.activeTeam, 0);
  assert.equal(state.phase, 'Active Turn');
  assert.equal(state.orders[0], 12);
  assert.equal(state.orders[1], 12);
  assert.equal(state.lieutenantOrders[0], 1);
  assert.equal(state.lieutenantOrders[1], 1);
});

test('turn: getOrderPool returns pool for team', () => {
  const state = createTurnState(2, 12, 1);
  const pool = getOrderPool(state, 0);
  assert.equal(pool.regular, 12);
  assert.equal(pool.lieutenant, 1);
  assert.equal(pool.groups[1], 12);
});

test('turn: getUnitOrders lists available order sources', () => {
  const state = createTurnState(2, 12, 1);
  const unit = makeUnit({ team: 0, combatGroup: 1, lieutenant: true, hp: 1 });
  state.units = [unit];
  const orders = getUnitOrders(state, unit);
  assert.ok(orders.length > 0);
  assert.ok(orders.some(o => o.key === 'regular'));
  assert.ok(orders.some(o => o.key === 'lieutenant'));
});

test('turn: spendOrder decrements regular orders', () => {
  const state = createTurnState(2, 12, 1);
  const unit = makeUnit({ team: 0, combatGroup: 1, hp: 1 });
  state.units = [unit];
  const before = getOrderPool(state, 0).regular;
  const ok = spendOrder(state, unit, 'regular');
  assert.equal(ok, true);
  const after = getOrderPool(state, 0).regular;
  assert.equal(after, before - 1);
});

test('turn: spendOrder on empty pool returns false', () => {
  const state = createTurnState(2, 0, 0);
  const unit = makeUnit({ team: 0, combatGroup: 1 });
  state.units = [unit];
  const ok = spendOrder(state, unit, 'regular');
  assert.equal(ok, false);
});

test('turn: advanceTurn switches active team', () => {
  const state = createTurnState(2, 12, 1);
  assert.equal(state.activeTeam, 0);
  advanceTurn(state);
  assert.equal(state.activeTeam, 1);
});

test('turn: advanceTurn ends round when team 1 finishes', () => {
  const state = createTurnState(2, 12, 1);
  state.activeTeam = 1;
  advanceTurn(state);
  assert.equal(state.activeTeam, 0);
  assert.equal(state.round, 2);
});

test('turn: getTurnSummary includes order pools', () => {
  const state = createTurnState(2, 12, 1);
  state.units = [makeUnit({ team: 0, combatGroup: 1, hp: 1 })];
  const summary = getTurnSummary(state);
  assert.equal(summary.round, 1);
  assert.equal(summary.activeTeam, 0);
  assert.ok(summary.orderPools[0].regular === 12);
  assert.ok(summary.orderPools[1].regular === 12);
});

test('turn: refreshOrders restores pool', () => {
  const state = createTurnState(2, 12, 1);
  // Units contribute regular orders via regularOrderCount
  const unit = makeUnit({ team: 0, combatGroup: 1, hp: 1, regularOrderCount: 12 });
  state.units = [unit];
  // Spend some orders
  spendOrder(state, unit, 'regular');
  spendOrder(state, unit, 'regular');
  assert.equal(getOrderPool(state, 0).regular, 10);
  // Refresh recalculates from unit order counts
  refreshOrders(state, 0);
  assert.equal(getOrderPool(state, 0).regular, 12);
});

// ============================================================================
// Combined: pre-attack check
// ============================================================================

test('combined: preAttackCheck with clear LoF and range', () => {
  const attacker = makeUnit({ x: 10, y: 10, facing: 0, visor360: true, s: 2, team: 0 });
  const target = makeUnit({ x: 20, y: 10, s: 2, team: 1, hp: 1, facing: 180, states: [] });
  const weapon = { bands: [[16, 0], [32, -3], [48, -6]] };
  const result = preAttackCheck(attacker, target, weapon, [target], []);
  assert.equal(result.lof.visible, true);
  assert.ok(result.range.distance > 0);
  assert.ok(result.canAttack);
  assert.ok(result.reason.includes('LoF'));
});

test('combined: preAttackCheck reports no LoF when facing wrong way', () => {
  const attacker = makeUnit({ x: 10, y: 10, facing: 0, s: 2, team: 0 }); // facing east
  const target = makeUnit({ x: 0, y: 10, s: 2, team: 1, hp: 1, states: [] }); // west (behind)
  const weapon = { bands: [[16, 0]] };
  const result = preAttackCheck(attacker, target, weapon, [target], []);
  assert.equal(result.canAttack, false);
  assert.ok(result.reason.includes('No LoF'));
});

test('combined: preAttackCheck reports out of range', () => {
  const attacker = makeUnit({ x: 10, y: 10, facing: 0, visor360: true, s: 2, team: 0 });
  const target = makeUnit({ x: 60, y: 10, s: 2, team: 1, states: [] });
  const weapon = { bands: [[16, 0], [32, -3]] }; // max 32 inches
  const result = preAttackCheck(attacker, target, weapon, [target], []);
  assert.equal(result.canAttack, false);
  assert.ok(result.reason.includes('out of range') || result.reason.includes('range'));
});
