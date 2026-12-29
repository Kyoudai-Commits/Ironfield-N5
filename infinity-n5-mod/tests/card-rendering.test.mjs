import test from 'node:test';
import assert from 'node:assert/strict';

import {
  // Card creation
  createUnitCard,
  createWeaponCard,
  createDatasheetCard,
  createTooltipCard,
  createArmyOverview,
  createCompactUnitCard,

  // Columns
  DEFAULT_CARD_COLUMNS,
  ATTRIBUTE_ORDER,
  getCardColumns,
  COLUMN_LABELS,
  resolveColumns,

  // Helpers
  STATE_SHORT_LABELS,
  serializeCard,
  parseCard,
} from '../src/rules/card-rendering.js';

// --- Test fixtures ---

function makeBinding(overrides = {}) {
  return {
    pieceId: 'piece-1',
    unitId: 'unit-1',
    name: 'Fusilier',
    team: 0,
    attributes: {
      bs: 13, cc: 15, ph: 14, wip: 13,
      arm: 4, bts: 4, s: 2, mov: 4, mov2: 2,
      attribute: 'VITA', type: 'MI',
    },
    maxHp: 2,
    hp: 2,
    skills: ['Courage', 'Blowtorch'],
    equipment: [{ name: 'Flash Pulse', extras: [] }],
    weapons: {
      'fusilier-rifle': {
        name: 'Fusilier Rifle', en: 'Fusilier Rifle',
        range: [16, 48], b: 2, ps: 13, ammo: 'N',
        traits: ['Direct Template'], saveAttribute: 'ARM', sr: 1,
      },
    },
    loadout: ['fusilier-rifle'],
    points: 4,
    swc: '0',
    states: [],
    prone: false,
    ftLevel: 0,
    activated: false,
    modelId: 'model-1',
    armyRef: { unitId: 1, groupId: 1, optionId: 1, version: '1.0' },
    measureRing: null,
    aura: null,
    boundAt: Date.now(),
    ...overrides,
  };
}

function makeUnit(overrides = {}) {
  return {
    id: 'unit-1',
    en: 'Fusilier',
    name: 'Fusilier',
    team: 0,
    bs: 13, cc: 15, ph: 14, wip: 13,
    arm: 4, bts: 4, s: 2,
    mov: 4, mov2: 2,
    maxhp: 2, hp: 2,
    attribute: 'VITA',
    type: 'MI',
    points: 4,
    swc: '0',
    officialAbilities: ['Courage', 'Blowtorch'],
    equip: [{ id: 100, name: 'Flash Pulse', q: 1 }],
    armyWeapons: {
      'fusilier-rifle': {
        name: 'Fusilier Rifle', en: 'Fusilier Rifle',
        range: [16, 48], b: 2, ps: 13, ammo: 'N',
        traits: ['Direct Template'], saveAttribute: 'ARM', sr: 1,
      },
    },
    loadout: ['fusilier-rifle'],
    armyRef: { unitId: 1, groupId: 1, optionId: 1, version: '1.0' },
    states: [],
    ...overrides,
  };
}

// ============================================================================
// I1. Unit Card
// ============================================================================

test('card: createUnitCard produces full unit card from binding', () => {
  const card = createUnitCard(makeBinding());
  assert.equal(card.type, 'unit');
  assert.equal(card.name, 'Fusilier');
  assert.ok(card.sections.length >= 5);

  const kinds = card.sections.map(s => s.kind);
  assert.ok(kinds.includes('troopInfo'));
  assert.ok(kinds.includes('attributes'));
  assert.ok(kinds.includes('cost'));
  assert.ok(kinds.includes('weapons'));
  assert.ok(kinds.includes('skills'));
});

test('card: createUnitCard includes attributes in ATTRIBUTE_ORDER', () => {
  const card = createUnitCard(makeBinding());
  const attrSection = card.sections.find(s => s.kind === 'attributes');
  assert.ok(attrSection);
  for (const key of ATTRIBUTE_ORDER) {
    assert.ok(attrSection.fields[key] != null, `Missing attribute: ${key}`);
  }
  assert.equal(attrSection.fields.BS, 13);
  assert.equal(attrSection.fields.CC, 15);
  assert.equal(attrSection.fields.MOV, 4);
});

test('card: createUnitCard includes weapons with all configurable columns', () => {
  const card = createUnitCard(makeBinding());
  const weaponSection = card.sections.find(s => s.kind === 'weapons');
  assert.ok(weaponSection);
  assert.equal(weaponSection.items.length, 1);
  const w = weaponSection.items[0];
  assert.equal(w.name, 'Fusilier Rifle');
  assert.equal(w.burst, 2);
  assert.equal(w.ps, 13);
  assert.equal(w.ammo, 'N');
  assert.equal(w.savingAttr, 'ARM');
  assert.deepEqual(w.traits, ['Direct Template']);
  assert.deepEqual(w.range, [16, 48]);
});

test('card: createUnitCard includes states when present', () => {
  const binding = makeBinding({ states: ['prone', 'stunned'] });
  const card = createUnitCard(binding);
  const stateSection = card.sections.find(s => s.kind === 'states');
  assert.ok(stateSection);
  assert.equal(stateSection.items.length, 2);
  assert.match(stateSection.items[0], /prone/);
});

test('card: createUnitCard includes wounds', () => {
  const card = createUnitCard(makeBinding());
  const woundSection = card.sections.find(s => s.kind === 'wounds');
  assert.ok(woundSection);
  assert.equal(woundSection.fields.current, 2);
  assert.equal(woundSection.fields.max, 2);
  assert.equal(woundSection.fields.display, '2/2');
  assert.equal(woundSection.fields.band, 'Healthy');
});

test('card: createUnitCard works from raw unit (not binding)', () => {
  const card = createUnitCard(makeUnit());
  assert.equal(card.type, 'unit');
  assert.equal(card.name, 'Fusilier');
  const attrSection = card.sections.find(s => s.kind === 'attributes');
  assert.equal(attrSection.fields.BS, 13);
});

test('card: createUnitCard respects column visibility', () => {
  const card = createUnitCard(makeBinding(), {
    columns: { weapons: false, skills: false, equipment: false },
  });
  const kinds = card.sections.map(s => s.kind);
  assert.ok(!kinds.includes('weapons'));
  assert.ok(!kinds.includes('skills'));
  assert.ok(!kinds.includes('equipment'));
  assert.ok(kinds.includes('attributes'));
});

test('card: createUnitCard applies bracket attributes', () => {
  const binding = makeBinding({ hp: 1 });
  const brackets = [
    { wounds: 0, mods: { bs: 13 } },
    { wounds: 1, mods: { bs: 11 } },
  ];
  const card = createUnitCard(binding, { brackets });
  const attrSection = card.sections.find(s => s.kind === 'attributes');
  assert.equal(attrSection.fields.BS, 11);
});

// ============================================================================
// I2. Weapon Card
// ============================================================================

test('card: createWeaponCard produces weapon card', () => {
  const weapon = {
    name: 'Combi Rifle', range: [8, 48], b: 3, ps: 14, ammo: 'N',
    traits: ['Impact Template'], saveAttribute: 'ARM', sr: 1, skill: 'BS',
  };
  const card = createWeaponCard(weapon);
  assert.equal(card.type, 'weapon');
  assert.equal(card.name, 'Combi Rifle');

  const rangeSection = card.sections.find(s => s.kind === 'range');
  assert.equal(rangeSection.fields.display, '8" – 48"');

  const statSection = card.sections.find(s => s.kind === 'stats');
  assert.equal(statSection.fields.Burst, 3);
  assert.equal(statSection.fields.PS, 14);

  const traitSection = card.sections.find(s => s.kind === 'traits');
  assert.deepEqual(traitSection.items, ['Impact Template']);
});

test('card: createWeaponCard handles min-only range', () => {
  const weapon = { name: 'CC Weapon', range: [0, 0], b: 1, ps: 15 };
  const card = createWeaponCard(weapon);
  const rangeSection = card.sections.find(s => s.kind === 'range');
  assert.equal(rangeSection.fields.display, '0"');
});

test('card: createWeaponCard includes special notes', () => {
  const weapon = {
    name: 'Plasma Rifle', range: [8, 32], b: 2, ps: 14,
    traits: ['Direct Template'],
    speculative: true, continuous: true,
  };
  const card = createWeaponCard(weapon);
  const noteSection = card.sections.find(s => s.kind === 'notes');
  assert.ok(noteSection);
  assert.ok(noteSection.items.includes('Speculative Attack'));
  assert.ok(noteSection.items.includes('Continuous Damage'));
});

// ============================================================================
// I3. Datasheet Card
// ============================================================================

test('card: createDatasheetCard produces expanded datasheet', () => {
  const card = createDatasheetCard(makeBinding());
  assert.equal(card.type, 'datasheet');
  assert.equal(card.name, 'Fusilier');

  // Should have weapon cards
  assert.ok(card.weaponCards);
  assert.equal(card.weaponCards.length, 1);
  assert.equal(card.weaponCards[0].name, 'Fusilier Rifle');

  // Should have loadout section
  const kinds = card.sections.map(s => s.kind);
  assert.ok(kinds.includes('loadout'));
  assert.ok(kinds.includes('armyRef'));
});

test('card: createDatasheetCard includes measure and aura when present', () => {
  const binding = makeBinding({
    measureRing: { radius: 12, colour: '#ff0000' },
    aura: { type: 'UNIT', colour: '#0088ff', enabled: true },
  });
  const card = createDatasheetCard(binding);
  const kinds = card.sections.map(s => s.kind);
  assert.ok(kinds.includes('measure'));
  assert.ok(kinds.includes('aura'));
});

test('card: createDatasheetCard includes model assignment', () => {
  const card = createDatasheetCard(makeBinding({ modelId: 'model-xyz' }));
  const modelSection = card.sections.find(s => s.kind === 'model');
  assert.ok(modelSection);
  assert.equal(modelSection.fields.modelId, 'model-xyz');
});

// ============================================================================
// I4. Tooltip Card
// ============================================================================

test('card: createTooltipCard produces compact tooltip', () => {
  const card = createTooltipCard(makeBinding());
  assert.equal(card.type, 'tooltip');
  assert.equal(card.name, 'Fusilier');
  assert.ok(card.lines.length >= 2);

  const woundLine = card.lines.find(l => l.kind === 'wounds');
  assert.equal(woundLine.text, '2/2');
  assert.equal(woundLine.colour, '#00aa00');

  const statLine = card.lines.find(l => l.kind === 'stats');
  assert.match(statLine.text, /BS 13/);
  assert.match(statLine.text, /CC 15/);
});

test('card: createTooltipCard includes states', () => {
  const card = createTooltipCard(makeBinding({ states: ['prone', 'stunned'] }));
  const stateLine = card.lines.find(l => l.kind === 'states');
  assert.ok(stateLine);
  assert.match(stateLine.text, /PR/);
  assert.match(stateLine.text, /ST/);
});

test('card: createTooltipCard includes activation', () => {
  const card = createTooltipCard(makeBinding({ activated: true }));
  const activationLine = card.lines.find(l => l.kind === 'activation');
  assert.ok(activationLine);
  assert.equal(activationLine.text, 'Activated');
  assert.equal(activationLine.colour, '#00ff00');
});

test('card: createTooltipCard works from raw unit', () => {
  const card = createTooltipCard(makeUnit());
  assert.equal(card.type, 'tooltip');
  assert.equal(card.name, 'Fusilier');
});

// ============================================================================
// I5. Army Overview
// ============================================================================

test('card: createArmyOverview produces grid of cards', () => {
  const units = [makeUnit({ id: 'u1' }), makeUnit({ id: 'u2' }), makeUnit({ id: 'u3' })];
  const overview = createArmyOverview(units);
  assert.equal(overview.type, 'armyOverview');
  assert.equal(overview.totalUnits, 3);
  assert.equal(overview.totalPoints, 12);
  assert.equal(overview.cards.length, 3);
});

test('card: createArmyOverview uses compact cards by default', () => {
  const units = [makeUnit(), makeUnit()];
  const overview = createArmyOverview(units);
  assert.equal(overview.cards[0].cardType, 'unitCompact');
  assert.equal(overview.cards[0].name, 'Fusilier');
  assert.equal(overview.cards[0].attributes.BS, 13);
});

test('card: createArmyOverview can use full unit cards', () => {
  const units = [makeUnit()];
  const overview = createArmyOverview(units, { compact: false });
  assert.equal(overview.cards[0].type, 'unit');
});

test('card: createCompactUnitCard shows essential info', () => {
  const card = createCompactUnitCard(makeUnit());
  assert.equal(card.cardType, 'unitCompact');
  assert.equal(card.name, 'Fusilier');
  assert.equal(card.troopType, 'MI');
  assert.equal(card.attributes.BS, 13);
  assert.equal(card.points, 4);
  assert.equal(card.weapons, 1);
  assert.equal(card.wounded, false);
});

test('card: createCompactUnitCard marks wounded units', () => {
  const unit = makeUnit();
  unit.hp = 1;
  unit.maxhp = 2;
  const card = createCompactUnitCard(unit);
  assert.equal(card.wounded, true);
});

// ============================================================================
// Column Configuration
// ============================================================================

test('card: DEFAULT_CARD_COLUMNS has all expected keys', () => {
  const expected = ['troopType', 'classification', 'attributes', 'points', 'swc',
    'weapons', 'equipment', 'skills', 'hackingPrograms', 'weaponSkill',
    'burst', 'savingRoll', 'ammo', 'ps', 'savingAttribute', 'weaponTraits',
    'states', 'wounds', 'activated'];
  for (const key of expected) {
    assert.ok(key in DEFAULT_CARD_COLUMNS, `Missing column: ${key}`);
  }
});

test('card: ATTRIBUTE_ORDER is correct', () => {
  assert.deepEqual(ATTRIBUTE_ORDER, ['MOV', 'CC', 'BS', 'PH', 'WIP', 'ARM', 'BTS', 'S']);
});

test('card: getCardColumns returns all columns with labels', () => {
  const cols = getCardColumns();
  assert.ok(cols.length >= 19);
  for (const col of cols) {
    assert.ok(col.key);
    assert.ok(col.label);
    assert.equal(typeof col.default, 'boolean');
  }
});

test('card: COLUMN_LABELS covers all columns', () => {
  for (const key of Object.keys(DEFAULT_CARD_COLUMNS)) {
    assert.ok(key in COLUMN_LABELS, `Missing label for ${key}`);
  }
});

test('card: resolveColumns merges defaults with overrides', () => {
  const resolved = resolveColumns({ weapons: false, skills: false });
  assert.equal(resolved.weapons, false);
  assert.equal(resolved.skills, false);
  assert.equal(resolved.attributes, true);
});

// ============================================================================
// STATE_SHORT_LABELS
// ============================================================================

test('card: STATE_SHORT_LABELS covers all states', () => {
  const expected = ['prone', 'stunned', 'isolated', 'targeted', 'immA', 'immB',
    'unconscious', 'unconscious2', 'nwi', 'dogged', 'dead', 'activated',
    'camouflage', 'hiddenDeployment', 'suppressiveFire', 'unloaded'];
  for (const key of expected) {
    assert.ok(key in STATE_SHORT_LABELS, `Missing label for ${key}`);
  }
});

// ============================================================================
// Serialization
// ============================================================================

test('card: serializeCard and parseCard round-trip', () => {
  const card = createUnitCard(makeBinding());
  const json = serializeCard(card);
  assert.ok(typeof json === 'string');
  const parsed = parseCard(json);
  assert.equal(parsed.type, 'unit');
  assert.equal(parsed.name, 'Fusilier');
  assert.ok(parsed.sections.length > 0);
});
