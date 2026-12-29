import test from 'node:test';
import assert from 'node:assert/strict';

import {
  // J1 Data
  GENERAL_RULES,
  RULE_CATEGORIES,

  // J2 Search
  listRules,
  getRulesByCategory,
  getCategories,
  getRule,
  searchRules,
  searchRulesMulti,

  // J3 Module linking
  RULE_MODULE_MAP,
  getRuleModule,
  getRulesByModule,
  getRuleWithModule,
  listRulesWithModules,

  // J4 Update log
  UPDATE_LOG,
  getUpdateLog,
  addUpdateLogEntry,
  getLatestUpdate,

  // J5 Serialization
  serializeRulesIndex,
  serializeRulesJSON,
  parseRulesJSON,
} from '../src/rules/rules-index.js';

// ============================================================================
// J1. Rules Data
// ============================================================================

test('rules: GENERAL_RULES has 46 entries', () => {
  assert.equal(GENERAL_RULES.length, 46);
});

test('rules: all rules have required fields', () => {
  for (const rule of GENERAL_RULES) {
    assert.ok(rule.id, `Rule missing id: ${JSON.stringify(rule)}`);
    assert.ok(rule.title, `Rule ${rule.id} missing title`);
    assert.ok(rule.category, `Rule ${rule.id} missing category`);
    assert.ok(rule.description, `Rule ${rule.id} missing description`);
  }
});

test('rules: all rule IDs are unique', () => {
  const ids = GENERAL_RULES.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('rules: all categories are valid', () => {
  for (const rule of GENERAL_RULES) {
    assert.ok(RULE_CATEGORIES.includes(rule.category),
      `Rule ${rule.id} has invalid category: ${rule.category}`);
  }
});

test('rules: RULE_CATEGORIES covers all categories used', () => {
  const usedCats = new Set(GENERAL_RULES.map(r => r.category));
  for (const cat of usedCats) {
    assert.ok(RULE_CATEGORIES.includes(cat), `Category ${cat} not in RULE_CATEGORIES`);
  }
});

test('rules: key rules are present', () => {
  const ids = new Set(GENERAL_RULES.map(r => r.id));
  assert.ok(ids.has('line-of-fire'));
  assert.ok(ids.has('saving-rolls'));
  assert.ok(ids.has('order-pool'));
  assert.ok(ids.has('general-movement'));
  assert.ok(ids.has('cover'));
  assert.ok(ids.has('game-sequence'));
  assert.ok(ids.has('coordinated-orders'));
  assert.ok(ids.has('peripheral-type-cyberplug'));
  assert.ok(ids.has('zones-and-contact'));
});

// ============================================================================
// J2. Search and Retrieval
// ============================================================================

test('rules: listRules returns all rules', () => {
  assert.equal(listRules().length, 46);
});

test('rules: getRulesByCategory filters correctly', () => {
  const combatRules = getRulesByCategory('Combat');
  assert.ok(combatRules.length > 0);
  for (const r of combatRules) {
    assert.equal(r.category, 'Combat');
  }

  const orderRules = getRulesByCategory('Orders');
  assert.ok(orderRules.length > 0);
  for (const r of orderRules) {
    assert.equal(r.category, 'Orders');
  }
});

test('rules: getCategories returns counts', () => {
  const cats = getCategories();
  assert.ok(cats.length > 0);
  for (const cat of cats) {
    assert.ok(cat.category);
    assert.ok(cat.count >= 0);
  }
  // Sum of counts should equal total rules
  const total = cats.reduce((sum, c) => sum + c.count, 0);
  assert.equal(total, 46);
});

test('rules: getRule returns correct rule', () => {
  const rule = getRule('line-of-fire');
  assert.equal(rule.title, 'Line of Fire');
  assert.equal(getRule('nonexistent'), null);
});

test('rules: searchRules finds by title', () => {
  const results = searchRules('line of fire');
  assert.ok(results.length > 0);
  assert.equal(results[0].rule.id, 'line-of-fire');
  assert.ok(results[0].matches.includes('title'));
});

test('rules: searchRules finds by description', () => {
  const results = searchRules('coherency');
  assert.ok(results.length > 0);
  assert.ok(results.some(r => r.rule.id === 'coherency'));
});

test('rules: searchRules finds by ID', () => {
  const results = searchRules('order-pool');
  assert.ok(results.length > 0);
  assert.equal(results[0].rule.id, 'order-pool');
});

test('rules: searchRules ranks exact title match higher', () => {
  const results = searchRules('cover');
  assert.ok(results.length > 0);
  // The 'cover' rule should rank first
  assert.equal(results[0].rule.id, 'cover');
});

test('rules: searchRules filters by category', () => {
  const results = searchRules('order', { category: 'Orders' });
  assert.ok(results.length > 0);
  for (const r of results) {
    assert.equal(r.rule.category, 'Orders');
  }
});

test('rules: searchRules returns empty for no match', () => {
  assert.equal(searchRules('zzzznotarule').length, 0);
});

test('rules: searchRules returns empty for empty query', () => {
  assert.equal(searchRules('').length, 0);
});

test('rules: searchRulesMulti requires all keywords', () => {
  const results = searchRulesMulti(['line', 'fire']);
  assert.ok(results.length > 0);
  assert.equal(results[0].rule.id, 'line-of-fire');

  // No match for impossible combination
  const noResults = searchRulesMulti(['line', 'hacking', 'saturation']);
  assert.equal(noResults.length, 0);
});

test('rules: searchRulesMulti works with category filter', () => {
  const results = searchRulesMulti(['order'], { category: 'Orders' });
  assert.ok(results.length > 0);
  for (const r of results) {
    assert.equal(r.rule.category, 'Orders');
  }
});

// ============================================================================
// J3. Module Linking
// ============================================================================

test('rules: RULE_MODULE_MAP covers all rules', () => {
  for (const rule of GENERAL_RULES) {
    assert.ok(rule.id in RULE_MODULE_MAP, `No module mapped for rule: ${rule.id}`);
  }
});

test('rules: getRuleModule returns correct module', () => {
  assert.equal(getRuleModule('line-of-fire'), 'engine.js');
  assert.equal(getRuleModule('saving-rolls'), 'saves.js');
  assert.equal(getRuleModule('coordinated-orders'), 'coordinated.js');
  assert.equal(getRuleModule('peripheral-type-cyberplug'), 'cyberplug.js');
  assert.equal(getRuleModule('nonexistent'), null);
});

test('rules: getRulesByModule returns rules for a module', () => {
  const engineRules = getRulesByModule('engine.js');
  assert.ok(engineRules.length > 0);
  for (const r of engineRules) {
    assert.equal(RULE_MODULE_MAP[r.id], 'engine.js');
  }
});

test('rules: getRuleWithModule returns rule with module', () => {
  const rule = getRuleWithModule('line-of-fire');
  assert.equal(rule.id, 'line-of-fire');
  assert.equal(rule.module, 'engine.js');
});

test('rules: getRuleWithModule returns null for unknown', () => {
  assert.equal(getRuleWithModule('nonexistent'), null);
});

test('rules: listRulesWithModules returns all with modules', () => {
  const rules = listRulesWithModules();
  assert.equal(rules.length, 46);
  for (const r of rules) {
    assert.ok(r.module, `Rule ${r.id} missing module`);
  }
});

// ============================================================================
// J4. Update Log
// ============================================================================

test('rules: getUpdateLog returns initial entry', () => {
  const log = getUpdateLog();
  assert.ok(log.length >= 1);
  assert.equal(log[0].version, '1.0.0');
});

test('rules: getLatestUpdate returns last entry', () => {
  const latest = getLatestUpdate();
  assert.ok(latest);
  assert.ok(latest.version);
  assert.ok(Array.isArray(latest.changes));
});

test('rules: addUpdateLogEntry adds entry', () => {
  const initialCount = getUpdateLog().length;
  addUpdateLogEntry({
    version: '1.0.1',
    date: '2026-12-29',
    changes: ['Test change'],
  });
  const log = getUpdateLog();
  assert.equal(log.length, initialCount + 1);
  assert.equal(log[log.length - 1].version, '1.0.1');
});

test('rules: addUpdateLogEntry validates input', () => {
  assert.throws(() => addUpdateLogEntry({ version: '1.0.1' }), /version, date, and changes/);
  assert.throws(() => addUpdateLogEntry({ version: '1.0.1', date: '2026-12-29' }), /version, date, and changes/);
});

// ============================================================================
// J5. Serialization
// ============================================================================

test('rules: serializeRulesIndex produces valid structure', () => {
  const data = serializeRulesIndex();
  assert.equal(data.version, '1.0');
  assert.equal(data.total, 46);
  assert.ok(Array.isArray(data.rules));
  assert.ok(Array.isArray(data.categories));
});

test('rules: serializeRulesIndex includes modules', () => {
  const data = serializeRulesIndex();
  for (const rule of data.rules) {
    assert.ok(rule.module, `Rule ${rule.id} missing module in serialized data`);
  }
});

test('rules: serializeRulesJSON and parseRulesJSON round-trip', () => {
  const json = serializeRulesJSON();
  assert.ok(typeof json === 'string');
  const parsed = parseRulesJSON(json);
  assert.equal(parsed.total, 46);
  assert.equal(parsed.rules.length, 46);
});
