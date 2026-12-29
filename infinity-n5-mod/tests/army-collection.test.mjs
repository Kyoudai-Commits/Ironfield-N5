import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createCollection,
  addModel,
  removeModel,
  findModel,
  validateCollection,
  serializeCollection,
  parseCollection,
  matchScore,
  suggestModels,
  matchArmyToCollection,
  assignModel,
  undoAssignment,
  listAssignments,
  serializeAssignments,
  parseAssignments,
  COLLECTION_VERSION,
  MAX_SUGGESTIONS,
} from '../src/rules/army-collection.js';
import { importArmy } from '../src/rules/army-importer.js';
import { encodeArmyCode } from '../src/rules/army-code.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(__dirname, '..', 'src', 'rules', 'assets');

function loadYuJingCatalog() {
  const raw = fs.readFileSync(path.join(ASSETS, 'army-yujing.json'), 'utf-8');
  return JSON.parse(raw);
}

// --- Collection lifecycle ---

test('collection: create, add, find, remove models', () => {
  const col = createCollection('Test Collection');
  assert.equal(col.version, COLLECTION_VERSION);
  assert.equal(col.name, 'Test Collection');
  assert.equal(col.models.length, 0);

  const m1 = addModel(col, {
    name: 'Fusilier',
    sculpt: 'fusilier-standard',
    objFile: 'fusilier.obj',
    textureFile: 'fusilier.png',
    faction: 'PanOceania',
  });
  assert.ok(m1.id);
  assert.equal(m1.name, 'Fusilier');
  assert.equal(m1.sculpt, 'fusilier-standard');
  assert.equal(col.models.length, 1);

  // Find
  const found = findModel(col, m1.id);
  assert.ok(found);
  assert.equal(found.name, 'Fusilier');

  // Remove
  assert.equal(removeModel(col, m1.id), true);
  assert.equal(col.models.length, 0);
  assert.equal(findModel(col, m1.id), null);

  // Remove non-existent
  assert.equal(removeModel(col, 'nope'), false);
});

test('collection: add model generates unique IDs', () => {
  const col = createCollection('Test');
  const m1 = addModel(col, { name: 'Fusilier', sculpt: 'standard' });
  const m2 = addModel(col, { name: 'Fusilier', sculpt: 'standard' });
  assert.notEqual(m1.id, m2.id);
  assert.equal(col.models.length, 2);
});

test('collection: add model rejects missing name/sculpt', () => {
  const col = createCollection('Test');
  assert.throws(() => addModel(col, { sculpt: 'x' }), /name/);
  assert.throws(() => addModel(col, { name: 'x' }), /sculpt/);
});

test('collection: validate detects structural errors', () => {
  const col = createCollection('Test');
  let v = validateCollection(col);
  assert.equal(v.valid, true);

  // Bad version
  col.version = '0.9';
  v = validateCollection(col);
  assert.equal(v.valid, false);
  assert.ok(v.errors.some(e => e.includes('version')));
  col.version = COLLECTION_VERSION;

  // Bad model
  col.models.push({ id: 'x', name: 'Test' });
  v = validateCollection(col);
  assert.equal(v.valid, false);
  assert.ok(v.errors.some(e => e.includes('sculpt')));

  // Duplicate ID
  col.models.push({ id: 'x', name: 'Test2', sculpt: 's2' });
  v = validateCollection(col);
  assert.equal(v.valid, false);
  assert.ok(v.errors.some(e => e.includes('duplicate')));
});

test('collection: serialize and parse round-trip', () => {
  const col = createCollection('Round Trip');
  addModel(col, { name: 'Zhanshi', sculpt: 'zhanshi-1', unitId: 124, groupId: 1 });
  addModel(col, { name: 'Chaiyi', sculpt: 'chaiyi-1' });

  const json = serializeCollection(col);
  const parsed = parseCollection(json);
  assert.equal(parsed.name, 'Round Trip');
  assert.equal(parsed.models.length, 2);
  assert.equal(parsed.models[0].unitId, 124);

  // Invalid JSON throws
  assert.throws(() => parseCollection('{"version":"0.9"}'), /Invalid/);
});

// --- Matching logic ---

test('matching: exact unitId match scores highest', () => {
  const unit = {
    id: 'u1',
    name: 'Zhanshi',
    en: 'ZHANSHI',
    armyRef: { unitId: 124, groupId: 1, optionId: 1 },
    armyWeapons: {},
  };

  // Exact match (unitId + groupId)
  const exactModel = { id: 'm1', name: 'Zhanshi', sculpt: 'z1', unitId: 124, groupId: 1 };
  assert.equal(matchScore(exactModel, unit), 1.0);

  // Partial match (unitId only)
  const partialModel = { id: 'm2', name: 'Zhanshi', sculpt: 'z2', unitId: 124 };
  assert.equal(matchScore(partialModel, unit), 0.95);

  // Name-only match (same normalized name)
  const nameModel = { id: 'm3', name: 'Zhanshi', sculpt: 'z3' };
  assert.equal(matchScore(nameModel, unit), 1.0);

  // Name-only match with different name
  const otherModel = { id: 'm4', name: 'Fusilier', sculpt: 'z4' };
  assert.ok(matchScore(otherModel, unit) < 0.5);
});

test('matching: name similarity for fuzzy matching', () => {
  const unit = { id: 'u1', name: 'Fusilier Indigo', en: 'FUSILIER INDIGO', armyRef: {}, armyWeapons: {} };

  const exactName = { id: 'm1', name: 'Fusilier Indigo', sculpt: 'x' };
  assert.equal(matchScore(exactName, unit), 1.0);

  const close = { id: 'm2', name: 'Fusilier', sculpt: 'x' };
  assert.ok(matchScore(close, unit) > 0.5);

  const different = { id: 'm3', name: 'Akalis', sculpt: 'x' };
  assert.ok(matchScore(different, unit) < 0.3);
});

test('matching: weapon name boosts score', () => {
  const unit = {
    id: 'u1',
    name: 'Test', en: 'TEST',
    armyRef: {},
    armyWeapons: {
      w1: { en: 'Combi Rifle', name: 'Combi Rifle' },
    },
  };

  // Model with weapon name in its name should get a boost
  const weaponModel = { id: 'm1', name: 'Combi Rifle Trooper', sculpt: 'x' };
  assert.ok(matchScore(weaponModel, unit) >= 0.75);

  // Model without weapon name gets lower score
  const noWeapon = { id: 'm2', name: 'Generic Trooper', sculpt: 'x' };
  assert.ok(matchScore(noWeapon, unit) < 0.75);
});

// --- Suggestions ---

test('suggestions: returns ranked models up to max', () => {
  const col = createCollection('Test');
  addModel(col, { name: 'Zhanshi', sculpt: 'z1', unitId: 124, groupId: 1 });
  addModel(col, { name: 'Zhanshi', sculpt: 'z2' });
  addModel(col, { name: 'Fusilier', sculpt: 'f1' });
  addModel(col, { name: 'Unrelated', sculpt: 'u1' });

  const unit = { id: 'u1', name: 'Zhanshi', en: 'ZHANSHI', armyRef: { unitId: 124, groupId: 1 }, armyWeapons: {} };
  const suggestions = suggestModels(col, unit);

  assert.ok(suggestions.length > 0);
  assert.ok(suggestions.length <= MAX_SUGGESTIONS);
  // First suggestion should be the exact match
  assert.equal(suggestions[0].model.unitId, 124);
  assert.equal(suggestions[0].match, 'exact');
  // Suggestions should be sorted by score descending
  for (let i = 1; i < suggestions.length; i++) {
    assert.ok(suggestions[i - 1].score >= suggestions[i].score);
  }
});

test('suggestions: query filters and boosts results', () => {
  const col = createCollection('Test');
  addModel(col, { name: 'Zhanshi', sculpt: 'z1' });
  addModel(col, { name: 'Fusilier', sculpt: 'f1' });

  const unit = { id: 'u1', name: 'Zhanshi', en: 'ZHANSHI', armyRef: {}, armyWeapons: {} };

  // Without query
  const all = suggestModels(col, unit);
  assert.ok(all.length >= 1);

  // With query matching one model
  const filtered = suggestModels(col, unit, { query: 'Fusilier' });
  assert.ok(filtered.length >= 1);
  assert.ok(filtered.some(s => s.model.name === 'Fusilier'));
});

// --- Full army matching ---

test('matchArmyToCollection: sorts missing first, then stand-ins, then matched', async () => {
  const catalog = loadYuJingCatalog();
  const { loadCatalog } = await import('../src/rules/army-catalog.js');
  await loadCatalog(catalog);

  // Build an army with 2 units
  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };
  const code = encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'Test',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [
        find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant')),
        find('chaiyi-yaokong'),
      ],
    }],
  });

  const result = await importArmy(code);
  assert.equal(result.errors.length, 0, `Import errors: ${result.errors.join('; ')}`);
  assert.equal(result.units.length, 2);

  // Create a collection that only matches the Zhanshi unit
  const col = createCollection('Partial');
  const zhanshiUnit = result.units.find(u => u.slug === 'zhanshi');
  addModel(col, {
    name: 'ZHANSHI',
    sculpt: 'zhanshi-1',
    unitId: zhanshiUnit.armyRef.unitId,
    groupId: zhanshiUnit.armyRef.groupId,
  });

  const match = matchArmyToCollection(result.units, col);
  assert.equal(match.counts.total, 2);
  assert.equal(match.counts.matched, 1);
  assert.equal(match.counts.missing, 1);

  // Missing should come first
  assert.equal(match.results[0].status, 'missing');
  assert.equal(match.results[1].status, 'matched');
});

test('matchArmyToCollection: all matched when collection covers army', async () => {
  const catalog = loadYuJingCatalog();
  const { loadCatalog } = await import('../src/rules/army-catalog.js');
  await loadCatalog(catalog);

  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };
  const code = encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'Test',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [
        find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant')),
        find('zhanshi', e => !e.skills.length && e.weapons.some(w => w.name === 'Combi Rifle')),
      ],
    }],
  });

  const result = await importArmy(code);

  // Create a collection with both units
  const col = createCollection('Full');
  for (const u of result.units) {
    addModel(col, {
      name: u.en,
      sculpt: `${u.slug}-1`,
      unitId: u.armyRef.unitId,
      groupId: u.armyRef.groupId,
    });
  }

  const match = matchArmyToCollection(result.units, col);
  assert.equal(match.counts.total, 2);
  assert.equal(match.counts.matched, 2);
  assert.equal(match.counts.missing, 0);
  assert.equal(match.counts.standIn, 0);
});

test('matchArmyToCollection: empty collection marks all missing', async () => {
  const catalog = loadYuJingCatalog();
  const { loadCatalog } = await import('../src/rules/army-catalog.js');
  await loadCatalog(catalog);

  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };
  const code = encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'Test',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant'))],
    }],
  });

  const result = await importArmy(code);
  const col = createCollection('Empty');
  const match = matchArmyToCollection(result.units, col);
  assert.equal(match.counts.total, 1);
  assert.equal(match.counts.missing, 1);
});

// --- Assignments ---

test('assignments: assign, undo, list, serialize', () => {
  let assignments = {};

  // Assign
  assignments = assignModel(assignments, 'u1', 'model-1');
  assert.equal(assignments['u1'], 'model-1');

  assignments = assignModel(assignments, 'u2', 'model-2');
  assert.equal(assignments['u2'], 'model-2');

  // List
  const list = listAssignments(assignments);
  assert.equal(list.length, 2);
  assert.ok(list.some(a => a.unitKey === 'u1' && a.modelId === 'model-1'));

  // Serialize / parse
  const json = serializeAssignments(assignments);
  const parsed = parseAssignments(json);
  assert.equal(parsed['u1'], 'model-1');

  // Undo
  assignments = undoAssignment(assignments, 'u1');
  assert.equal(assignments['u1'], undefined);
  assert.equal(assignments['u2'], 'model-2');

  // Assign null clears
  assignments = assignModel(assignments, 'u2', null);
  assert.equal(assignments['u2'], undefined);
});

test('matchArmyToCollection: preserves existing assignments', async () => {
  const catalog = loadYuJingCatalog();
  const { loadCatalog } = await import('../src/rules/army-catalog.js');
  await loadCatalog(catalog);

  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };
  const code = encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'Test',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [
        find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant')),
        find('zhanshi', e => !e.skills.length && e.weapons.some(w => w.name === 'Combi Rifle')),
      ],
    }],
  });

  const result = await importArmy(code);
  const col = createCollection('Full');
  for (const u of result.units) {
    addModel(col, { name: u.en, sculpt: `${u.slug}-1`, unitId: u.armyRef.unitId, groupId: u.armyRef.groupId });
  }

  // Pre-assign the first unit to a specific model
  const firstUnit = result.units[0];
  const firstModel = col.models[0];
  const assignments = assignModel({}, firstUnit.id, firstModel.id);

  const match = matchArmyToCollection(result.units, col, { assignments });

  // The pre-assigned unit should be matched
  const preAssigned = match.results.find(r => r.unitKey === firstUnit.id);
  assert.ok(preAssigned);
  assert.equal(preAssigned.modelId, firstModel.id);
  assert.equal(preAssigned.status, 'matched');
});
