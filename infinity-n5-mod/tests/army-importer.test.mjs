import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  importArmy,
  exportArmy,
  reviewSummary,
  validateArmyList,
  unitsToArmyList,
  placeImportedArmy,
  loadCatalog,
  getCatalog,
  listFactions,
} from '../src/rules/army-importer.js';
import { encodeArmyCode } from '../src/rules/army-code.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(__dirname, '..', 'src', 'rules', 'assets');

// Load the Yu Jing catalog directly from the bundled asset (bypassing fetch)
function loadYuJingCatalog() {
  const raw = fs.readFileSync(path.join(ASSETS, 'army-yujing.json'), 'utf-8');
  return JSON.parse(raw);
}

function loadPanOCatalog() {
  const raw = fs.readFileSync(path.join(ASSETS, 'army-103.json'), 'utf-8');
  return JSON.parse(raw);
}

// Build a simple army code from the Yu Jing catalog using known entries
function buildTestCode(catalog) {
  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    if (!e) throw new Error('Test profile not found: ' + slug);
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };
  return encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'Test Army',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [
        find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant')),
        find('zhanshi', e => !e.skills.length && e.weapons.some(w => w.name === 'Combi Rifle')),
      ],
    }],
  });
}

test('catalog loading: all 56 faction catalogs are registered and valid', async () => {
  const yj = loadYuJingCatalog();
  await loadCatalog(yj);
  const panO = loadPanOCatalog();
  await loadCatalog(panO);

  const factions = listFactions();
  assert.equal(factions.length, 56, `Expected 56 factions, got ${factions.length}`);

  const yjF = factions.find(f => f.factionId === 201);
  assert.equal(yjF.faction, 'Yu Jing');
  assert.equal(yjF.loaded, true);
  assert.ok(yjF.entries > 300);

  const panOF = factions.find(f => f.factionId === 101);
  assert.equal(panOF.faction, 'PanOceania');
  assert.equal(panOF.loaded, false);

  const moF = factions.find(f => f.factionId === 103);
  assert.equal(moF.faction, 'Military Orders');
  assert.equal(moF.loaded, true);
  assert.ok(moF.entries > 200);
});

test('catalog coverage: all 56 armies bundled with entries and valid structure', async () => {
  const factions = listFactions();
  assert.equal(factions.length, 56);

  // Verify every catalog has required structure by loading each from disk
  const allFactionIds = factions.map(f => f.factionId).sort((a, b) => a - b);

  // 10 main factions
  const mainFactions = [101, 201, 301, 401, 501, 601, 701, 801, 1001, 1101];
  for (const fid of mainFactions) {
    const f = factions.find(x => x.factionId === fid);
    assert.ok(f, `Main faction ${fid} registered`);
    assert.equal(f.role, 'main');
  }

  // Sectorials present
  const sectorials = [102, 103, 104, 105, 106, 107, 202, 204, 205,
    302, 303, 304, 305, 306, 402, 403, 404, 502, 503, 504,
    602, 603, 604, 605, 702, 703, 1002, 1003, 1102, 1103];
  for (const fid of sectorials) {
    const f = factions.find(x => x.factionId === fid);
    assert.ok(f, `Sectorial ${fid} registered`);
    assert.equal(f.role, 'sectorial');
  }

  // Reinforcements present
  const reinforcements = [199, 299, 399, 499, 599, 699, 799, 899, 999, 1099, 1199];
  for (const fid of reinforcements) {
    const f = factions.find(x => x.factionId === fid);
    assert.ok(f, `Reinforcement ${fid} registered`);
    assert.equal(f.role, 'reinforcement');
  }

  // Non-aligned armies
  const nonAligned = [902, 904, 905, 908, 909];
  for (const fid of nonAligned) {
    const f = factions.find(x => x.factionId === fid);
    assert.ok(f, `Non-aligned ${fid} registered`);
    assert.equal(f.role, 'non_aligned');
  }

  // Load and validate every catalog from disk
  for (const f of factions) {
    const fid = f.factionId;
    // Determine the file name
    let fileName;
    if (fid === 201) fileName = 'army-yujing.json';
    else fileName = `army-${fid}.json`;
    const filePath = path.join(ASSETS, fileName);
    assert.ok(fs.existsSync(filePath), `Catalog file exists: ${fileName}`);
    const raw = fs.readFileSync(filePath, 'utf-8');
    const catalog = JSON.parse(raw);

    // Validate top-level structure
    assert.equal(catalog.factionId, fid, `${f.faction} factionId matches`);
    const catFaction = catalog.faction.replaceAll(' ', ' ').replaceAll('\n', ' ').toLowerCase();
    const regFaction = f.faction.replaceAll(' ', ' ').replaceAll('\n', ' ').toLowerCase();
    assert.equal(catFaction, regFaction, `${f.faction} name matches`);
    assert.ok(Array.isArray(catalog.entries) && catalog.entries.length > 0,
      `${f.faction} has entries`);
    assert.ok(Array.isArray(catalog.weapons), `${f.faction} has weapons`);
    assert.ok(Array.isArray(catalog.ammunitions), `${f.faction} has ammunitions`);
    assert.ok(Array.isArray(catalog.types), `${f.faction} has types`);

    // Validate entry structure for first entry
    const e = catalog.entries[0];
    assert.ok(typeof e.unitId === 'number', `${f.faction} entry has unitId`);
    assert.ok(typeof e.groupId === 'number', `${f.faction} entry has groupId`);
    assert.ok(typeof e.optionId === 'number', `${f.faction} entry has optionId`);
    assert.ok(e.stats && typeof e.stats.bs === 'number', `${f.faction} entry has stats`);
    assert.ok(typeof e.points === 'number', `${f.faction} entry has points`);

    // Validate findEntry works on first entry
    const found = catalog.entries.find(
      x => x.unitId === e.unitId && x.groupId === e.groupId && x.optionId === e.optionId
    );
    assert.ok(found, `${f.faction} findEntry resolves first entry`);

    // Load into registry and verify
    await loadCatalog(catalog);
    const loaded = getCatalog(fid);
    assert.ok(loaded, `${f.faction} catalog loaded into registry`);
    assert.equal(loaded.entries.length, catalog.entries.length);
  }
});

test('catalog coverage: every army has unique unitId/groupId/optionId triples', () => {
  const factions = listFactions();
  for (const f of factions) {
    let fileName;
    if (f.factionId === 201) fileName = 'army-yujing.json';
    else fileName = `army-${f.factionId}.json`;
    const catalog = JSON.parse(fs.readFileSync(path.join(ASSETS, fileName), 'utf-8'));

    const triples = new Set();
    for (const e of catalog.entries) {
      const key = `${e.unitId}:${e.groupId}:${e.optionId}`;
      assert.ok(!triples.has(key),
        `${f.faction} duplicate triple: ${key}`);
      triples.add(key);
    }
    assert.equal(triples.size, catalog.entries.length,
      `${f.faction} has ${catalog.entries.length} unique triples`);
  }
});

test('importArmy: works across multiple factions (PanO, Ariadna, Haqqislam)', async () => {
  // Load PanO (103), Ariadna (301), Haqqislam (401) catalogs
  const panO = loadPanOCatalog();
  await loadCatalog(panO);

  const loadById = (fid) => {
    const fileName = fid === 201 ? 'army-yujing.json' : `army-${fid}.json`;
    const raw = fs.readFileSync(path.join(ASSETS, fileName), 'utf-8');
    return JSON.parse(raw);
  };

  const ariadna = loadById(301);
  await loadCatalog(ariadna);
  const haqq = loadById(401);
  await loadCatalog(haqq);

  // For each faction, find a Lieutenant entry and a regular entry,
  // build an army code, and import it.
  for (const [fid, catalog, name] of [[103, panO, 'PanOceania'], [301, ariadna, 'Ariadna'], [401, haqq, 'Haqqislam']]) {
    // Find a Lieutenant (has the 'Lieutenant' skill)
    const ltEntry = catalog.entries.find(e => (e.skills || []).some(s => s.name === 'Lieutenant'));
    assert.ok(ltEntry, `${name} has a Lieutenant entry`);

    // Find a non-Lieutenant entry with at least one weapon, different unitId
    const regEntry = catalog.entries.find(e =>
      !e.ambiguousProfiles &&
      !(e.skills || []).some(s => s.name === 'Lieutenant') &&
      e.unitId !== ltEntry.unitId &&
      (e.weapons || []).length > 0
    );
    assert.ok(regEntry, `${name} has a regular entry with weapons (different unit)`);

    const code = encodeArmyCode({
      factionId: fid,
      factionName: name,
      name: `${name} Test`,
      pointsLimit: 300,
      groups: [{
        id: 1,
        members: [
          { unitId: ltEntry.unitId, groupId: ltEntry.groupId, optionId: ltEntry.optionId },
          { unitId: regEntry.unitId, groupId: regEntry.groupId, optionId: regEntry.optionId },
        ],
      }],
    });

    const result = await importArmy(code);
    assert.equal(result.errors.length, 0,
      `${name} import errors: ${result.errors.join('; ')}`);
    assert.equal(result.decoded.factionId, fid);
    assert.equal(result.decoded.factionName, name);
    assert.ok(result.units.length >= 2, `${name} produced ${result.units.length} units`);

    // Exactly one Lieutenant
    const lts = result.units.filter(u => u.lieutenant);
    assert.equal(lts.length, 1, `${name} has exactly 1 Lieutenant`);
  }
});

test('importArmy: all 10 main factions resolve their entries', async () => {
  const mainFactionIds = [101, 201, 301, 401, 501, 601, 701, 801, 1001, 1101];
  const mainNames = {
    101: 'PanOceania', 201: 'Yu Jing', 301: 'Ariadna', 401: 'Haqqislam',
    501: 'Nomads', 601: 'Combined Army', 701: 'ALEPH', 801: 'Tohaa',
    1001: 'O-12', 1101: 'JSA',
  };

  for (const fid of mainFactionIds) {
    const fileName = fid === 201 ? 'army-yujing.json' : `army-${fid}.json`;
    const catalog = JSON.parse(fs.readFileSync(path.join(ASSETS, fileName), 'utf-8'));
    await loadCatalog(catalog);

    const name = mainNames[fid];
    // Find a Lieutenant entry
    const ltEntry = catalog.entries.find(e => (e.skills || []).some(s => s.name === 'Lieutenant'));
    assert.ok(ltEntry, `${name} has a Lieutenant entry`);

    // Find a regular entry with weapons, different unitId
    const regEntry = catalog.entries.find(e =>
      !e.ambiguousProfiles &&
      !(e.skills || []).some(s => s.name === 'Lieutenant') &&
      e.unitId !== ltEntry.unitId &&
      (e.weapons || []).length > 0
    );
    assert.ok(regEntry, `${name} has a regular entry with weapons (different unit)`);

    const code = encodeArmyCode({
      factionId: fid,
      factionName: name,
      name: `${name} Test`,
      pointsLimit: 300,
      groups: [{
        id: 1,
        members: [
          { unitId: ltEntry.unitId, groupId: ltEntry.groupId, optionId: ltEntry.optionId },
          { unitId: regEntry.unitId, groupId: regEntry.groupId, optionId: regEntry.optionId },
        ],
      }],
    });

    const result = await importArmy(code);
    assert.equal(result.errors.length, 0,
      `${name} import errors: ${result.errors.join('; ')}`);
    assert.equal(result.decoded.factionId, fid);
    assert.ok(result.units.length >= 2, `${name} produced ${result.units.length} units`);
  }
});

test('importArmy: decodes and builds a valid Yu Jing army', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const code = buildTestCode(catalog);
  const result = await importArmy(code, { autoLoad: true });

  assert.equal(result.errors.length, 0, `Unexpected errors: ${result.errors.join('; ')}`);
  assert.ok(result.units.length >= 2, `Expected at least 2 units, got ${result.units.length}`);
  assert.equal(result.decoded.factionId, 201);
  assert.equal(result.decoded.factionName, 'Yu Jing');
  assert.equal(result.decoded.pointsLimit, 300);

  // Verify unit structure
  for (const u of result.units) {
    assert.ok(u.id, 'unit has id');
    assert.ok(u.name, 'unit has name');
    assert.ok(typeof u.bs === 'number', 'unit has BS');
    assert.ok(typeof u.ph === 'number', 'unit has PH');
    assert.ok(typeof u.arm === 'number', 'unit has ARM');
    assert.ok(typeof u.points === 'number', 'unit has points');
    assert.ok(u.combatGroup, 'unit has combatGroup');
    assert.ok(u.armyRef, 'unit has armyRef');
  }

  // Exactly one Lieutenant
  const lieutenants = result.units.filter(u => u.lieutenant);
  assert.equal(lieutenants.length, 1, `Expected 1 Lieutenant, got ${lieutenants.length}`);
});

test('reviewSummary: produces Table40-style review with errors first', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const code = buildTestCode(catalog);
  const result = await importArmy(code);
  const review = reviewSummary(result);

  assert.equal(review.legal, true);
  assert.equal(review.faction, 'Yu Jing');
  assert.equal(review.pointsLimit, 300);
  assert.ok(review.pointsUsed > 0);
  assert.ok(review.trooperCount >= 2);
  assert.ok(review.combatGroups['1'], 'combat group 1 present in review');
  assert.ok(Array.isArray(review.errors));
  assert.ok(Array.isArray(review.warnings));
});

test('validateArmyList: catches points, SWC, AVA, and Lieutenant violations', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };

  // Valid list
  const valid = {
    factionId: 201,
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [
        find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant')),
        find('zhanshi', e => !e.skills.length && e.weapons.some(w => w.name === 'Combi Rifle')),
      ],
    }],
  };
  const vr = validateArmyList(valid, catalog);
  assert.equal(vr.valid, true, `Valid list rejected: ${vr.errors.join('; ')}`);

  // No Lieutenant
  const noLt = {
    factionId: 201,
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [find('zhanshi', e => !e.skills.length && e.weapons.some(w => w.name === 'Combi Rifle'))],
    }],
  };
  const ltResult = validateArmyList(noLt, catalog);
  assert.equal(ltResult.valid, false);
  assert.ok(ltResult.errors.some(e => e.includes('Lieutenant')));

  // Combat group > 10 members
  const bigGroup = {
    factionId: 201,
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: Array(11).fill(find('zhanshi', e => e.skills.some(s => s.name === 'Lieutenant'))),
    }],
  };
  const bgResult = validateArmyList(bigGroup, catalog);
  assert.equal(bgResult.valid, false);
  assert.ok(bgResult.errors.some(e => e.includes('max is 10')));
});

test('importArmy: rejects a code with no Lieutenant', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const find = (slug, test = () => true) => {
    const e = catalog.entries.find(e => e.slug === slug && !e.ambiguousProfiles && test(e));
    return { unitId: e.unitId, groupId: e.groupId, optionId: e.optionId };
  };

  const code = encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'No Lt',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [find('zhanshi', e => !e.skills.length && e.weapons.some(w => w.name === 'Combi Rifle'))],
    }],
  });

  const result = await importArmy(code);
  assert.equal(result.errors.length > 0, true);
  assert.ok(result.errors.some(e => e.includes('尉官') || e.includes('Lieutenant')));
});

test('importArmy: rejects unknown unit IDs', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const code = encodeArmyCode({
    factionId: 201,
    factionName: 'Yu Jing',
    name: 'Bad Unit',
    pointsLimit: 300,
    groups: [{
      id: 1,
      members: [{ unitId: 20000, groupId: 1, optionId: 1 }],
    }],
  });

  const result = await importArmy(code);
  assert.equal(result.errors.length > 0, true);
});

test('exportArmy + unitsToArmyList: round-trips an imported army', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const code = buildTestCode(catalog);
  const result = await importArmy(code);
  assert.equal(result.errors.length, 0);

  // Reconstruct the list and re-export
  const list = unitsToArmyList(result);
  assert.equal(list.factionId, 201);
  assert.equal(list.groups.length, 1);
  assert.ok(list.groups[0].members.length >= 2);

  const newCode = exportArmy(list);
  assert.equal(typeof newCode, 'string');
  assert.ok(newCode.length > 0);

  // Re-import the re-exported code
  const result2 = await importArmy(newCode);
  assert.equal(result2.errors.length, 0, `Re-import failed: ${result2.errors.join('; ')}`);
  assert.equal(result2.units.length, result.units.length);
});

test('placeImportedArmy: positions units in deployment zones', async () => {
  const catalog = loadYuJingCatalog();
  await loadCatalog(catalog);

  const code = buildTestCode(catalog);
  const result = await importArmy(code);
  assert.equal(result.errors.length, 0);

  const terrain = [];
  const placed = placeImportedArmy(result.units, 0, terrain, []);
  assert.equal(placed.length, result.units.length);

  for (const u of placed) {
    assert.ok(typeof u.x === 'number', `unit ${u.name} has x position`);
    assert.ok(typeof u.y === 'number', `unit ${u.name} has y position`);
    assert.ok(u.x >= 0 && u.x <= 48, `unit ${u.name} x within battlefield`);
    assert.ok(u.y >= 0 && u.y <= 48, `unit ${u.name} y within battlefield`);
    assert.equal(u.team, 0, `unit ${u.name} on team 0`);
  }
});
