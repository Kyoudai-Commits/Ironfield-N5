import test from 'node:test';
import assert from 'node:assert/strict';

import {
  // H1 Binding
  bindModel,
  createBinding,
  getBinding,
  getBindingByUnit,
  updateBindingPosition,
  removeBinding,
  getBindingsByTeam,

  // H2 Status Effects
  STATE_DEFINITIONS,
  getToggleableStates,
  toggleState,
  addState,
  removeState,
  clearToggleableStates,
  getActiveStates,
  toggleActivation,
  setActivation,

  // H3 Wounds
  HEALTH_BANDS,
  getHealthBand,
  applyWounds,
  addWound,
  removeWound,
  setWounds,
  getWoundDisplay,

  // H4 Brackets
  getBracketedAttributes,
  updateBracketStats,

  // H5 Measure Rings
  MEASURE_RINGS,
  setMeasureRing,
  cycleMeasureRing,
  clearMeasureRing,

  // H6 Aura
  AURA_TYPES,
  setAura,
  toggleAura,
  clearAura,

  // H7 Datasheet
  getDatasheet,
  getTooltip,

  // H8 Serialization
  serializeBinding,
  deserializeBinding,
  serializeBindings,
  deserializeBindings,
} from '../src/rules/model-binding.js';

// --- Test fixtures ---

function makeUnit(overrides = {}) {
  return {
    id: 'unit-1',
    en: 'Fusilier',
    name: 'Fusilier',
    team: 0,
    bs: 13,
    cc: 15,
    ph: 14,
    wip: 13,
    arm: 4,
    bts: 4,
    s: 2,
    mov: 4,
    mov2: 2,
    maxhp: 2,
    hp: 2,
    attribute: 'VITA',
    type: 'MI',
    points: 4,
    swc: '0',
    officialAbilities: ['Courage', 'Blowtorch'],
    equip: [{ id: 100, name: 'Flash Pulse', q: 1 }],
    armyWeapons: {
      'fusilier-rifle': { name: 'Fusilier Rifle', en: 'Fusilier Rifle', range: [16, 48], b: 2, ps: 13 },
    },
    loadout: ['fusilier-rifle'],
    armyRef: { unitId: 1, groupId: 1, optionId: 1, version: '1.0' },
    states: [],
    prone: false,
    ftLevel: 0,
    irregularTroop: false,
    lieutenant: false,
    cube: false,
    hackable: true,
    ...overrides,
  };
}

function makePiece(overrides = {}) {
  return {
    id: 'piece-1',
    team: 0,
    x: 10,
    y: 10,
    z: 0,
    facing: 0,
    ...overrides,
  };
}

// ============================================================================
// H1. Model Binding
// ============================================================================

test('binding: bindModel creates a full binding record', () => {
  const piece = makePiece();
  const unit = makeUnit();
  const binding = bindModel(piece, unit);

  assert.equal(binding.pieceId, 'piece-1');
  assert.equal(binding.unitId, 'unit-1');
  assert.equal(binding.name, 'Fusilier');
  assert.equal(binding.team, 0);
  assert.equal(binding.attributes.bs, 13);
  assert.equal(binding.attributes.cc, 15);
  assert.equal(binding.attributes.ph, 14);
  assert.equal(binding.attributes.mov, 4);
  assert.equal(binding.attributes.attribute, 'VITA');
  assert.equal(binding.attributes.type, 'MI');
  assert.equal(binding.maxHp, 2);
  assert.equal(binding.hp, 2);
  assert.equal(binding.points, 4);
  assert.deepEqual(binding.skills, ['Courage', 'Blowtorch']);
  assert.ok(binding.weapons['fusilier-rifle']);
  assert.equal(binding.activated, false);
  assert.ok(binding.boundAt);
});

test('binding: createBinding creates a binding without a piece', () => {
  const unit = makeUnit();
  const binding = createBinding(unit);
  assert.equal(binding.pieceId, null);
  assert.equal(binding.unitId, 'unit-1');
  assert.equal(binding.attributes.bs, 13);
});

test('binding: getBinding finds by piece ID', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const found = getBinding([binding], 'piece-1');
  assert.equal(found.unitId, 'unit-1');
  assert.equal(getBinding([binding], 'nonexistent'), null);
});

test('binding: getBindingByUnit finds by unit ID', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const found = getBindingByUnit([binding], 'unit-1');
  assert.equal(found.pieceId, 'piece-1');
  assert.equal(getBindingByUnit([binding], 'nonexistent'), null);
});

test('binding: updateBindingPosition updates position fields', () => {
  const binding = bindModel(makePiece(), makeUnit());
  updateBindingPosition(binding, { x: 20, y: 30, z: 5, facing: 90 });
  assert.equal(binding.pieceX, 20);
  assert.equal(binding.pieceY, 30);
  assert.equal(binding.pieceZ, 5);
  assert.equal(binding.pieceFacing, 90);
});

test('binding: removeBinding removes by piece ID', () => {
  const bindings = [bindModel(makePiece(), makeUnit())];
  assert.equal(removeBinding(bindings, 'piece-1'), true);
  assert.equal(bindings.length, 0);
  assert.equal(removeBinding(bindings, 'nonexistent'), false);
});

test('binding: getBindingsByTeam filters by team', () => {
  const bindings = [
    bindModel(makePiece({ id: 'p1', team: 0 }), makeUnit({ id: 'u1' })),
    bindModel(makePiece({ id: 'p2', team: 1 }), makeUnit({ id: 'u2', team: 1 })),
    bindModel(makePiece({ id: 'p3', team: 0 }), makeUnit({ id: 'u3' })),
  ];
  const team0 = getBindingsByTeam(bindings, 0);
  assert.equal(team0.length, 2);
  const team1 = getBindingsByTeam(bindings, 1);
  assert.equal(team1.length, 1);
});

// ============================================================================
// H2. Status Effects
// ============================================================================

test('status: STATE_DEFINITIONS has all N5 states', () => {
  assert.ok(STATE_DEFINITIONS.prone);
  assert.ok(STATE_DEFINITIONS.stunned);
  assert.ok(STATE_DEFINITIONS.isolated);
  assert.ok(STATE_DEFINITIONS.targeted);
  assert.ok(STATE_DEFINITIONS.immA);
  assert.ok(STATE_DEFINITIONS.immB);
  assert.ok(STATE_DEFINITIONS.unconscious);
  assert.ok(STATE_DEFINITIONS.dead);
  assert.ok(STATE_DEFINITIONS.nwi);
  assert.ok(STATE_DEFINITIONS.dogged);
  assert.ok(STATE_DEFINITIONS.activated);
  assert.ok(STATE_DEFINITIONS.camouflage);
});

test('status: getToggleableStates returns only toggleable states', () => {
  const toggleable = getToggleableStates();
  assert.ok(toggleable.length > 0);
  const keys = toggleable.map(s => s.key);
  assert.ok(keys.includes('prone'));
  assert.ok(keys.includes('stunned'));
  assert.ok(keys.includes('isolated'));
  // Auto-managed states should not be toggleable
  assert.ok(!keys.includes('unconscious'));
  assert.ok(!keys.includes('dead'));
  assert.ok(!keys.includes('nwi'));
  assert.ok(!keys.includes('dogged'));
});

test('status: toggleState adds then removes', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const result1 = toggleState(binding, 'prone');
  assert.equal(result1.ok, true);
  assert.equal(result1.added, true);
  assert.ok(binding.states.includes('prone'));
  assert.equal(binding.prone, true);

  const result2 = toggleState(binding, 'prone');
  assert.equal(result2.ok, true);
  assert.equal(result2.added, false);
  assert.ok(!binding.states.includes('prone'));
  assert.equal(binding.prone, false);
});

test('status: toggleState rejects auto-managed states', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const result = toggleState(binding, 'unconscious');
  assert.equal(result.ok, false);
  assert.match(result.error, /not.*toggleable/);
});

test('status: toggleState rejects unknown states', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const result = toggleState(binding, 'nonexistent');
  assert.equal(result.ok, false);
  assert.match(result.error, /Unknown state/);
});

test('status: addState and removeState work', () => {
  const binding = bindModel(makePiece(), makeUnit());
  assert.equal(addState(binding, 'stunned').ok, true);
  assert.ok(binding.states.includes('stunned'));
  assert.equal(removeState(binding, 'stunned').ok, true);
  assert.ok(!binding.states.includes('stunned'));
});

test('status: clearToggleableStates preserves auto-managed states', () => {
  const binding = bindModel(makePiece(), makeUnit());
  // Add both toggleable and auto-managed states
  addState(binding, 'prone');
  addState(binding, 'stunned');
  addState(binding, 'unconscious');
  addState(binding, 'nwi');

  clearToggleableStates(binding);

  assert.ok(!binding.states.includes('prone'));
  assert.ok(!binding.states.includes('stunned'));
  assert.ok(binding.states.includes('unconscious'));
  assert.ok(binding.states.includes('nwi'));
  assert.equal(binding.prone, false);
});

test('status: getActiveStates returns display info', () => {
  const binding = bindModel(makePiece(), makeUnit());
  addState(binding, 'prone');
  addState(binding, 'stunned');
  const states = getActiveStates(binding);
  assert.equal(states.length, 2);
  const prone = states.find(s => s.key === 'prone');
  assert.equal(prone.label, 'Prone');
  assert.equal(prone.short, 'PR');
  assert.ok(prone.colour);
});

test('status: toggleActivation toggles activated state', () => {
  const binding = bindModel(makePiece(), makeUnit());
  assert.equal(toggleActivation(binding), true);
  assert.equal(binding.activated, true);
  assert.ok(binding.states.includes('activated'));

  assert.equal(toggleActivation(binding), false);
  assert.equal(binding.activated, false);
  assert.ok(!binding.states.includes('activated'));
});

test('status: setActivation sets activation explicitly', () => {
  const binding = bindModel(makePiece(), makeUnit());
  setActivation(binding, true);
  assert.equal(binding.activated, true);
  setActivation(binding, false);
  assert.equal(binding.activated, false);
});

// ============================================================================
// H3. Wound Tracking
// ============================================================================

test('wounds: getHealthBand returns healthy when full', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const health = getHealthBand(binding);
  assert.equal(health.band, 'HEALTHY');
  assert.equal(health.label, 'Healthy');
  assert.equal(health.colour, '#00aa00');
  assert.equal(health.ratio, 1);
});

test('wounds: getHealthBand returns wounded when partial', () => {
  const binding = bindModel(makePiece(), makeUnit());
  binding.hp = 1;
  binding.maxHp = 2;
  const health = getHealthBand(binding);
  assert.equal(health.band, 'WOUNDED');
  assert.equal(health.label, 'Wounded');
});

test('wounds: getHealthBand returns critical when unconscious', () => {
  const binding = bindModel(makePiece(), makeUnit());
  binding.hp = 0;
  binding.maxHp = 2;
  const health = getHealthBand(binding);
  assert.equal(health.band, 'CRITICAL');
});

test('wounds: getHealthBand returns dead when eliminated', () => {
  const binding = bindModel(makePiece(), makeUnit());
  binding.hp = -2;
  binding.maxHp = 2;
  const health = getHealthBand(binding);
  assert.equal(health.band, 'DEAD');
  assert.equal(health.label, 'Eliminated');
});

test('wounds: applyWounds decrements HP and updates states', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const result = applyWounds(binding, 1);
  assert.equal(result.hp, 1);
  assert.equal(result.band, 'WOUNDED');

  const result2 = applyWounds(binding, 1);
  assert.equal(result2.hp, 0);
  assert.equal(result2.unconscious, true);
});

test('wounds: addWound decrements by 1', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const result = addWound(binding);
  assert.equal(result.hp, 1);
});

test('wounds: removeWound increments and caps at max', () => {
  const binding = bindModel(makePiece(), makeUnit());
  binding.hp = 0;
  const result = removeWound(binding);
  assert.equal(result.hp, 1);

  // Heal to max
  removeWound(binding);
  assert.equal(binding.hp, 2);
  // Cannot exceed max
  removeWound(binding);
  assert.equal(binding.hp, 2);
});

test('wounds: removeWound clears unconscious when healed to positive', () => {
  const binding = bindModel(makePiece(), makeUnit());
  binding.hp = 0;
  binding.states.push('unconscious');
  removeWound(binding);
  assert.ok(!binding.states.includes('unconscious'));
});

test('wounds: setWounds sets specific HP value', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const result = setWounds(binding, 1);
  assert.equal(result.hp, 1);
  assert.equal(result.band, 'WOUNDED');
});

test('wounds: getWoundDisplay shows current/max', () => {
  const binding = bindModel(makePiece(), makeUnit());
  assert.equal(getWoundDisplay(binding), '2/2');
  binding.hp = 1;
  assert.equal(getWoundDisplay(binding), '1/2');
});

// ============================================================================
// H4. Wound Brackets
// ============================================================================

test('brackets: getBracketedAttributes returns base attributes without brackets', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const attrs = getBracketedAttributes(binding, null);
  assert.equal(attrs.bs, 13);
});

test('brackets: getBracketedAttributes applies bracket at wound threshold', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const brackets = [
    { wounds: 0, name: 'Base', mods: { bs: 13 } },
    { wounds: 1, name: 'Damaged', mods: { bs: 11, cc: 13 } },
  ];
  // 2/2 HP — 0 wounds taken, base bracket
  let attrs = getBracketedAttributes(binding, brackets);
  assert.equal(attrs.bs, 13);

  // 1/2 HP — 1 wound taken, damaged bracket
  binding.hp = 1;
  attrs = getBracketedAttributes(binding, brackets);
  assert.equal(attrs.bs, 11);
  assert.equal(attrs.cc, 13);
  assert.equal(attrs._bracket, 'Damaged');
});

test('brackets: updateBracketStats sets effectiveAttributes', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const brackets = [
    { wounds: 0, mods: { bs: 13 } },
    { wounds: 1, mods: { bs: 11 } },
  ];
  binding.hp = 1;
  const attrs = updateBracketStats(binding, brackets);
  assert.equal(attrs.bs, 11);
  assert.equal(binding.effectiveAttributes.bs, 11);
});

// ============================================================================
// H5. Measuring Rings
// ============================================================================

test('measure: MEASURE_RINGS has standard sizes', () => {
  assert.deepEqual(MEASURE_RINGS, [3, 6, 8, 12, 16, 24, 32, 48]);
});

test('measure: setMeasureRing sets a ring', () => {
  const binding = bindModel(makePiece(), makeUnit());
  setMeasureRing(binding, 12, '#ff0000');
  assert.equal(binding.measureRing.radius, 12);
  assert.equal(binding.measureRing.colour, '#ff0000');
});

test('measure: cycleMeasureRing cycles through sizes', () => {
  const binding = bindModel(makePiece(), makeUnit());
  // First cycle: 3
  let ring = cycleMeasureRing(binding);
  assert.equal(ring.radius, 3);
  // Second: 6
  ring = cycleMeasureRing(binding);
  assert.equal(ring.radius, 6);
});

test('measure: cycleMeasureRing clears after last size', () => {
  const binding = bindModel(makePiece(), makeUnit());
  // Cycle through all sizes (first cycle sets to first size, last sets to last)
  for (let i = 0; i < MEASURE_RINGS.length; i++) {
    cycleMeasureRing(binding);
  }
  assert.equal(binding.measureRing.radius, 48);
  // One more cycle clears
  cycleMeasureRing(binding);
  assert.equal(binding.measureRing, null);
});

test('measure: clearMeasureRing removes ring', () => {
  const binding = bindModel(makePiece(), makeUnit());
  setMeasureRing(binding, 12);
  clearMeasureRing(binding);
  assert.equal(binding.measureRing, null);
});

// ============================================================================
// H6. Aura Indicators
// ============================================================================

test('aura: AURA_TYPES has standard types', () => {
  assert.ok(AURA_TYPES.UNIT);
  assert.ok(AURA_TYPES.FIRETEAM);
  assert.ok(AURA_TYPES.ACTIVATED);
  assert.ok(AURA_TYPES.OBJECTIVE);
});

test('aura: setAura sets an aura with colour', () => {
  const binding = bindModel(makePiece(), makeUnit());
  setAura(binding, 'UNIT', '#0088ff');
  assert.equal(binding.aura.type, 'UNIT');
  assert.equal(binding.aura.colour, '#0088ff');
  assert.equal(binding.aura.enabled, true);
});

test('aura: toggleAura toggles on and off', () => {
  const binding = bindModel(makePiece(), makeUnit());
  assert.equal(toggleAura(binding, 'FIRETEAM'), true);
  assert.equal(binding.aura.type, 'FIRETEAM');
  assert.equal(toggleAura(binding, 'FIRETEAM'), false);
  assert.equal(binding.aura, null);
});

test('aura: clearAura removes aura', () => {
  const binding = bindModel(makePiece(), makeUnit());
  setAura(binding, 'UNIT');
  clearAura(binding);
  assert.equal(binding.aura, null);
});

// ============================================================================
// H7. Datasheet / Tooltip
// ============================================================================

test('datasheet: getDatasheet returns full profile', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const ds = getDatasheet(binding);
  assert.equal(ds.name, 'Fusilier');
  assert.equal(ds.attributes.BS, 13);
  assert.equal(ds.attributes.CC, 15);
  assert.equal(ds.attributes.PH, 14);
  assert.equal(ds.attributes.MOV, 4);
  assert.equal(ds.wounds.max, 2);
  assert.equal(ds.wounds.display, '2/2');
  assert.equal(ds.wounds.band, 'HEALTHY');
  assert.deepEqual(ds.skills, ['Courage', 'Blowtorch']);
  assert.equal(ds.weapons[0].name, 'Fusilier Rifle');
  assert.equal(ds.activated, false);
});

test('datasheet: getDatasheet includes active states', () => {
  const binding = bindModel(makePiece(), makeUnit());
  addState(binding, 'prone');
  addState(binding, 'stunned');
  const ds = getDatasheet(binding);
  assert.equal(ds.states.length, 2);
});

test('datasheet: getDatasheet uses bracketed attributes when provided', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const brackets = [
    { wounds: 0, mods: { bs: 13 } },
    { wounds: 1, mods: { bs: 11 } },
  ];
  binding.hp = 1;
  const ds = getDatasheet(binding, brackets);
  assert.equal(ds.attributes.BS, 11);
});

test('tooltip: getTooltip returns compact summary', () => {
  const binding = bindModel(makePiece(), makeUnit());
  const tip = getTooltip(binding);
  assert.match(tip, /Fusilier/);
  assert.match(tip, /W: 2\/2/);
  assert.match(tip, /Healthy/);
});

test('tooltip: getTooltip includes states and activation', () => {
  const binding = bindModel(makePiece(), makeUnit());
  addState(binding, 'prone');
  toggleActivation(binding);
  const tip = getTooltip(binding);
  assert.match(tip, /PR/);
  assert.match(tip, /Activated/);
});

// ============================================================================
// H8. Serialization
// ============================================================================

test('serialization: serializeBinding produces all fields', () => {
  const binding = bindModel(makePiece(), makeUnit());
  addState(binding, 'prone');
  toggleActivation(binding);
  setMeasureRing(binding, 12, '#ff0000');
  setAura(binding, 'UNIT');

  const data = serializeBinding(binding);
  assert.equal(data.pieceId, 'piece-1');
  assert.equal(data.unitId, 'unit-1');
  assert.equal(data.attributes.bs, 13);
  assert.equal(data.hp, 2);
  assert.ok(data.states.includes('prone'));
  assert.equal(data.activated, true);
  assert.equal(data.measureRing.radius, 12);
  assert.equal(data.aura.type, 'UNIT');
});

test('serialization: deserializeBinding restores all fields', () => {
  const binding = bindModel(makePiece(), makeUnit());
  addState(binding, 'prone');
  toggleActivation(binding);
  setMeasureRing(binding, 12);
  binding.hp = 1;

  const data = serializeBinding(binding);
  const restored = deserializeBinding(data);

  assert.equal(restored.pieceId, 'piece-1');
  assert.equal(restored.unitId, 'unit-1');
  assert.equal(restored.attributes.bs, 13);
  assert.equal(restored.hp, 1);
  assert.ok(restored.states.includes('prone'));
  assert.equal(restored.activated, true);
  assert.equal(restored.measureRing.radius, 12);
});

test('serialization: serializeBindings and deserializeBindings round-trip', () => {
  const bindings = [
    bindModel(makePiece({ id: 'p1' }), makeUnit({ id: 'u1' })),
    bindModel(makePiece({ id: 'p2', team: 1 }), makeUnit({ id: 'u2', team: 1 })),
  ];
  addState(bindings[0], 'prone');
  toggleActivation(bindings[1]);

  const data = serializeBindings(bindings);
  assert.equal(data.length, 2);

  const restored = deserializeBindings(data);
  assert.equal(restored.length, 2);
  assert.equal(restored[0].unitId, 'u1');
  assert.ok(restored[0].states.includes('prone'));
  assert.equal(restored[1].activated, true);
});
