import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_NAME_LENGTH,
  editModelName,
  getModelDisplayName,
  getCustomNamedModels,
  flipModel,
  isFlipped,
  getFlippedModels,
  toggleFlipAll,
  selectByBase,
  getSelectedModel,
  ATTACHMENT_TYPES,
  createAttachment,
  attachMember,
  detachMember,
  getAttachments,
  getLeadersWithAttachments,
  getCoherencyGroup,
  COHERENCY_DISTANCES,
  toggleCoherencyWarning,
  toggleCoherencyAll,
  getUnitsWithCoherencyWarnings,
  checkCoherency,
  checkAllCoherency,
  getUnitDistance,
  saveCoherencyPreferences,
  restoreCoherencyPreferences,
  serializeModelManagement,
  deserializeModelManagement,
} from '../src/rules/model-management.js';

describe('K1. Miniature Naming', () => {
  test('editModelName sets custom name', () => {
    const model = { id: 1, name: 'Fusilier' };
    const updated = editModelName(model, { name: 'My Fusilier', defaultName: 'Fusilier' });
    assert.equal(updated.displayName, 'My Fusilier');
    assert.equal(updated.customNamed, true);
  });

  test('editModelName restores default', () => {
    const model = { id: 1, displayName: 'Custom', customNamed: true };
    const updated = editModelName(model, { defaultName: 'Fusilier' });
    assert.equal(updated.displayName, 'Fusilier');
    assert.equal(updated.customNamed, false);
  });

  test('editModelName rejects overly long names', () => {
    const model = { id: 1, name: 'Fusilier' };
    const long = 'x'.repeat(MAX_NAME_LENGTH + 1);
    const updated = editModelName(model, { name: long });
    assert.ok(updated.nameError);
  });

  test('editModelName does not alter stats', () => {
    const model = { id: 1, name: 'Fusilier', bs: 14, mov: 6, weapon: 'combi' };
    const updated = editModelName(model, { name: 'Renamed' });
    assert.equal(updated.bs, 14);
    assert.equal(updated.mov, 6);
    assert.equal(updated.weapon, 'combi');
  });

  test('editModelName trims whitespace', () => {
    const model = { id: 1, name: 'Fusilier' };
    const updated = editModelName(model, { name: '  Padded  ' });
    assert.equal(updated.displayName, 'Padded');
  });

  test('getModelDisplayName returns custom name', () => {
    const model = { displayName: 'Custom', customNamed: true };
    assert.equal(getModelDisplayName(model, 'Default'), 'Custom');
  });

  test('getModelDisplayName returns default when not custom-named', () => {
    const model = { name: 'Default' };
    assert.equal(getModelDisplayName(model, 'Default'), 'Default');
  });

  test('getCustomNamedModels filters correctly', () => {
    const models = [
      { id: 1, customNamed: true, displayName: 'A' },
      { id: 2, customNamed: false, displayName: 'B' },
      { id: 3, customNamed: true, displayName: 'C' },
    ];
    assert.equal(getCustomNamedModels(models).length, 2);
  });
});

describe('K2. Flip Models', () => {
  test('flipModel toggles flipped state', () => {
    const model = { id: 1 };
    assert.equal(flipModel(model).flipped, true);
    assert.equal(flipModel({ id: 1, flipped: true }).flipped, false);
  });

  test('flipModel sets base-only when flipped', () => {
    const model = { id: 1 };
    const flipped = flipModel(model, { flipped: true });
    assert.equal(flipped.baseOnly, true);
    assert.equal(flipped.selectableFootprint, true);
  });

  test('flipModel clears base-only when unflipped', () => {
    const model = { id: 1, flipped: true, baseOnly: true, selectableFootprint: true };
    const unflipped = flipModel(model, { flipped: false });
    assert.equal(unflipped.baseOnly, false);
    assert.equal(unflipped.selectableFootprint, false);
  });

  test('isFlipped returns correct state', () => {
    assert.equal(isFlipped({ flipped: true }), true);
    assert.equal(isFlipped({ flipped: false }), false);
    assert.equal(isFlipped({}), false);
  });

  test('getFlippedModels filters correctly', () => {
    const models = [{ id: 1, flipped: true }, { id: 2, flipped: false }, { id: 3, flipped: true }];
    assert.equal(getFlippedModels(models).length, 2);
  });

  test('toggleFlipAll flips all models', () => {
    const models = [{ id: 1 }, { id: 2 }];
    const result = toggleFlipAll(models, true);
    assert.ok(result.every(m => m.flipped === true));
  });
});

describe('K3. Select by Base', () => {
  test('selectByBase selects regular model on base touch', () => {
    const model = { id: 1, position: { x: 10, y: 10 }, baseRadius: 1 };
    assert.equal(selectByBase(model, { x: 10, y: 10 }), true);
  });

  test('selectByBase rejects regular model on body touch outside base', () => {
    const model = { id: 1, position: { x: 10, y: 10 }, baseRadius: 1 };
    assert.equal(selectByBase(model, { x: 13, y: 10 }), false);
  });

  test('selectByBase selects frame model on any body touch', () => {
    const model = { id: 1, position: { x: 10, y: 10 }, baseRadius: 1, isFrame: true };
    assert.equal(selectByBase(model, { x: 12, y: 10 }), true);
  });

  test('getSelectedModel picks closest selectable model', () => {
    const models = [
      { id: 1, position: { x: 10, y: 10 }, baseRadius: 1 },
      { id: 2, position: { x: 15, y: 10 }, baseRadius: 1 },
    ];
    const selected = getSelectedModel(models, { x: 10, y: 10 });
    assert.equal(selected.id, 1);
  });

  test('getSelectedModel returns null when nothing selected', () => {
    const models = [{ id: 1, position: { x: 10, y: 10 }, baseRadius: 1 }];
    assert.equal(getSelectedModel(models, { x: 50, y: 50 }), null);
  });
});

describe('K4. Unit Attachments', () => {
  test('createAttachment creates valid record', () => {
    const att = createAttachment('L1', 'M1', ATTACHMENT_TYPES.RETINUE);
    assert.equal(att.leaderId, 'L1');
    assert.equal(att.memberId, 'M1');
    assert.equal(att.type, ATTACHMENT_TYPES.RETINUE);
    assert.equal(att.attached, true);
  });

  test('createAttachment rejects missing IDs', () => {
    assert.throws(() => createAttachment('', 'M1'));
    assert.throws(() => createAttachment('L1', ''));
  });

  test('createAttachment rejects invalid type', () => {
    assert.throws(() => createAttachment('L1', 'M1', 'invalid'));
  });

  test('attachMember adds attachment', () => {
    let atts = [];
    atts = attachMember(atts, 'L1', 'M1');
    assert.equal(atts.length, 1);
    assert.equal(atts[0].memberId, 'M1');
  });

  test('attachMember replaces existing attachment', () => {
    let atts = [createAttachment('L1', 'M1')];
    atts = attachMember(atts, 'L1', 'M1', ATTACHMENT_TYPES.BODYGUARD);
    assert.equal(atts.length, 1);
    assert.equal(atts[0].type, ATTACHMENT_TYPES.BODYGUARD);
  });

  test('detachMember removes attachment', () => {
    let atts = [createAttachment('L1', 'M1')];
    atts = detachMember(atts, 'L1', 'M1');
    assert.equal(atts.length, 0);
  });

  test('detachMember does not remove other attachments', () => {
    let atts = [createAttachment('L1', 'M1'), createAttachment('L2', 'M2')];
    atts = detachMember(atts, 'L1', 'M1');
    assert.equal(atts.length, 1);
    assert.equal(atts[0].leaderId, 'L2');
  });

  test('getAttachments returns leader attachments', () => {
    const atts = [createAttachment('L1', 'M1'), createAttachment('L2', 'M2')];
    assert.equal(getAttachments(atts, 'L1').length, 1);
  });

  test('getLeadersWithAttachments returns unique leader IDs', () => {
    const atts = [
      createAttachment('L1', 'M1'),
      createAttachment('L1', 'M2'),
      createAttachment('L2', 'M3'),
    ];
    const leaders = getLeadersWithAttachments(atts);
    assert.deepEqual(leaders, ['L1', 'L2']);
  });

  test('getCoherencyGroup returns leader + members', () => {
    const units = [
      { id: 'L1', team: 0 },
      { id: 'M1', team: 0 },
      { id: 'M2', team: 0 },
      { id: 'X1', team: 1 },
    ];
    const atts = [createAttachment('L1', 'M1'), createAttachment('L1', 'M2')];
    const group = getCoherencyGroup(units, atts, 'L1');
    assert.equal(group.length, 3);
    assert.ok(group.find(u => u.id === 'L1'));
    assert.ok(group.find(u => u.id === 'M1'));
    assert.ok(group.find(u => u.id === 'M2'));
  });
});

describe('K5. Coherency Toggle', () => {
  test('toggleCoherencyWarning toggles unit', () => {
    const model = { id: 1 };
    assert.equal(toggleCoherencyWarning(model).coherencyWarning, true);
    assert.equal(toggleCoherencyWarning({ id: 1, coherencyWarning: true }).coherencyWarning, false);
  });

  test('toggleCoherencyWarning accepts explicit state', () => {
    const model = { id: 1, coherencyWarning: false };
    const updated = toggleCoherencyWarning(model, true);
    assert.equal(updated.coherencyWarning, true);
  });

  test('toggleCoherencyAll toggles all units', () => {
    const units = [{ id: 1 }, { id: 2 }];
    const result = toggleCoherencyAll(units, true);
    assert.ok(result.every(u => u.coherencyWarning === true));
  });

  test('getUnitsWithCoherencyWarnings filters correctly', () => {
    const units = [
      { id: 1, coherencyWarning: true },
      { id: 2, coherencyWarning: false },
      { id: 3 },
    ];
    assert.equal(getUnitsWithCoherencyWarnings(units).length, 1);
  });

  test('checkCoherency reports violations', () => {
    const unit = { id: 1, position: { x: 10, y: 10 }, team: 0, baseRadius: 1 };
    const other = { id: 2, position: { x: 20, y: 10 }, team: 0, baseRadius: 1 };
    const violations = checkCoherency(unit, [unit, other], { distance: COHERENCY_DISTANCES.FIRETEAM });
    assert.equal(violations.length, 1);
    assert.equal(violations[0].unit, 2);
  });

  test('checkCoherency no violation when in range', () => {
    const unit = { id: 1, position: { x: 10, y: 10 }, team: 0, baseRadius: 1 };
    const other = { id: 2, position: { x: 11, y: 10 }, team: 0, baseRadius: 1 };
    const violations = checkCoherency(unit, [unit, other], { distance: COHERENCY_DISTANCES.FIRETEAM });
    assert.equal(violations.length, 0);
  });

  test('checkCoherency ignores enemy and disabled units', () => {
    const unit = { id: 1, position: { x: 10, y: 10 }, team: 0, baseRadius: 1 };
    const enemy = { id: 2, position: { x: 10, y: 10 }, team: 1, baseRadius: 1 };
    const dead = { id: 3, position: { x: 10, y: 10 }, team: 0, baseRadius: 1, states: ['dead'] };
    const violations = checkCoherency(unit, [unit, enemy, dead]);
    assert.equal(violations.length, 0);
  });

  test('checkAllCoherency returns summary', () => {
    const units = [
      { id: 1, position: { x: 10, y: 10 }, team: 0, baseRadius: 1 },
      { id: 2, position: { x: 20, y: 10 }, team: 0, baseRadius: 1 },
    ];
    const summary = checkAllCoherency(units);
    assert.equal(summary.totalChecked, 2);
    assert.equal(summary.violantCount, 2);
  });

  test('getUnitDistance calculates edge-to-edge', () => {
    const a = { position: { x: 10, y: 10 }, baseRadius: 1 };
    const b = { position: { x: 13, y: 10 }, baseRadius: 1 };
    assert.equal(Math.round(getUnitDistance(a, b) * 100) / 100, 1.0);
  });

  test('saveCoherencyPreferences captures state', () => {
    const units = [
      { id: 1, coherencyWarning: true },
      { id: 2, coherencyWarning: false },
    ];
    const prefs = saveCoherencyPreferences(units);
    assert.equal(prefs.version, '1.0');
    assert.equal(prefs.perUnit.length, 2);
  });

  test('restoreCoherencyPreferences applies saved state', () => {
    const units = [{ id: 1 }, { id: 2 }];
    const prefs = { version: '1.0', perUnit: [{ id: 1, enabled: true }] };
    const restored = restoreCoherencyPreferences(units, prefs);
    assert.equal(restored[0].coherencyWarning, true);
  });

  test('serialize/deserialize model management', () => {
    const models = [
      { id: 1, displayName: 'A', customNamed: true, flipped: true, coherencyWarning: true },
    ];
    const atts = [{ leaderId: 'L1', memberId: 'M1', type: 'retinue', attached: true }];
    const state = serializeModelManagement(models, atts);
    const result = deserializeModelManagement(state, [{ id: 1, name: 'Base' }], []);
    assert.equal(result.models[0].displayName, 'A');
    assert.equal(result.models[0].flipped, true);
    assert.equal(result.attachments.length, 1);
  });

  test('deserialize handles missing state', () => {
    const models = [{ id: 1, name: 'Base' }];
    const result = deserializeModelManagement(null, models, []);
    assert.equal(result.models[0].name, 'Base');
  });
});
