// TTS table systems in the guest: state-token tray, templates,
// markers, measure, clock formatting, scenario catalogue, and
// state normalisation for the tools layer.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [join(ROOT, 'scripts/bundle_rules.mjs')], { stdio: 'pipe' });
const sandbox = {
  console, structuredClone, atob, btoa, TextEncoder, TextDecoder, URL, fetch,
  setTimeout, clearTimeout, setInterval, clearInterval, Promise, Math, JSON, Object, Array, String, Number, Map, Set,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.document = { getElementById: () => null, addEventListener: () => {}, body: { contains: () => false } };
sandbox.addEventListener = () => {};
sandbox.removeEventListener = () => {};
sandbox.requestAnimationFrame = () => 0;
sandbox.cancelAnimationFrame = () => {};
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, 'src/guest/entry.js'), 'utf8'), sandbox);
const guest = sandbox.window.__ironfieldN5;

const U = (id, x, y, s = 2) => ({ id, name: id, x, y, s });

describe('token catalogue (TTS token bags)', () => {
  test('covers negative, positive and marker groups with unique ids', () => {
    const ids = guest.TOKEN_DEFS.map((d) => d.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const g of ['neg', 'pos', 'mark']) {
      assert.ok(guest.TOKEN_DEFS.some((d) => d.grp === g), `group ${g}`);
    }
    for (const id of ['wound', 'targeted', 'stunned', 'suppression-fire', 'nanoscreen', 'holomask', 'hidden-deployment']) {
      assert.ok(guest.tokenDef(id), id);
    }
    assert.equal(guest.tokenDef('bogus'), null);
  });
  test('toggleToken adds/removes and rejects unknown ids', () => {
    const u = { tokens: [] };
    assert.equal(guest.toggleToken(u, 'stunned'), true);
    assert.equal(guest.hasToken(u, 'stunned'), true);
    assert.equal(guest.toggleToken(u, 'bogus'), false);
    assert.equal(guest.toggleToken(u, 'stunned'), true);
    assert.equal(guest.hasToken(u, 'stunned'), false);
  });
});

describe('marker catalogue', () => {
  test('template kinds carry radii/lengths; mine & hidden kinds flagged', () => {
    const c1 = guest.markerDef('template-circle2');
    assert.equal(c1.r, 1.0);
    const td = guest.markerDef('teardrop-large');
    assert.ok(td.len > guest.markerDef('teardrop-small').len);
    assert.equal(guest.markerDef('shock-mine').mine, true);
    assert.equal(guest.markerDef('camo-marker').hidden, true);
    assert.equal(guest.markerDef('objective').objective, true);
    assert.equal(guest.isTemplateKind('teardrop-small'), true);
    assert.equal(guest.isTemplateKind('objective'), false);
  });
});

describe('template coverage geometry', () => {
  test('circle covers units whose base overlaps the radius', () => {
    const mk = { kind: 'template-circle2', x: 10, y: 10, r: 1.0 };
    const units = [U('a', 10.6, 10), U('b', 13, 10), U('c', 10, 8.8)];
    const hit = guest.unitsInCircle(mk, units).map((u) => u.id);
    assert.equal(hit.join(','), 'a,c');
  });
  test('teardrop covers units along its facing cone only', () => {
    // facing 0 = +x direction in board coords
    const mk = { kind: 'teardrop-small', x: 10, y: 10, r: 0.9, len: 3.2, angle: 0 };
    const units = [U('ahead', 12, 10), U('side', 12, 12.4), U('behind', 8.5, 10), U('far', 14, 10)];
    const hit = guest.unitsInTeardrop(mk, units).map((u) => u.id);
    assert.equal(hit.join(','), 'ahead');
  });
  test('unitsInTemplate dispatches and ignores plain markers', () => {
    assert.equal(guest.unitsInTemplate({ kind: 'objective', x: 0, y: 0 }, [U('a', 0, 0)]).length, 0);
    assert.equal(guest.unitsInTemplate(null, []).length, 0);
  });
});

describe('measure + clock helpers', () => {
  test('measureDist is Euclidean inches', () => {
    assert.equal(guest.measureDist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
    assert.equal(guest.measureDist(null, { x: 1, y: 1 }), 0);
  });
  test('fmtClock formats m:ss and clamps negatives', () => {
    assert.equal(guest.fmtClock(1200), '20:00');
    assert.equal(guest.fmtClock(65), '1:05');
    assert.equal(guest.fmtClock(-30), '0:00');
  });
});

describe('scenario catalogue (data payload absent in sandbox)', () => {
  test('falls back to a lone none entry without a data part', () => {
    const list = guest.getScenarios();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, '');
    assert.equal(guest.scenarioName(''), '— none —');
  });
});

describe('default state tools layer', () => {
  test('ships empty markers/terrain, 20m clocks, 1 command token each', () => {
    const st = guest.defaultState();
    assert.equal(st.markers.length, 0);
    assert.equal(st.customTerrain.length, 0);
    assert.equal(st.scenarioId, '');
    assert.equal(st.commandTokens['1'], 1); assert.equal(st.commandTokens['2'], 1);
    assert.equal(st.clock.p1, 1200);
    assert.equal(st.clock.running, 0);
    assert.equal(Object.keys(st.saves).length, 0);
    assert.equal(st.measure, null);
    assert.ok(st.units.every((u) => Array.isArray(u.tokens)));
  });
});

describe('fog of war identity masking', () => {
  const hiddenUnit = () => ({ side: 2, states: { camo: true }, tokens: [] });
  const shownUnit = () => ({ side: 2, states: {}, tokens: [] });
  test('identityHiddenFor matrix: referee/owner see truth, opponent does not', () => {
    assert.equal(guest.identityHiddenFor('ref', 2, true), false);
    assert.equal(guest.identityHiddenFor('2', 2, true), false);
    assert.equal(guest.identityHiddenFor('1', 2, true), true);
    assert.equal(guest.identityHiddenFor('1', 2, false), false);
    assert.equal(guest.identityHiddenFor('1', 0, true), false);
    assert.equal(guest.identityHiddenFor(null, 2, true), false);
  });
  test('unitIdentityHidden follows the active viewpoint', () => {
    guest.setFogView('ref');
    assert.equal(guest.unitIdentityHidden(hiddenUnit()), false);
    guest.setFogView('1');
    assert.equal(guest.unitIdentityHidden(hiddenUnit()), true);
    assert.equal(guest.unitIdentityHidden(shownUnit()), false);
    guest.setFogView('2');
    assert.equal(guest.unitIdentityHidden(hiddenUnit()), false);
    guest.setFogView('ref');
    assert.equal(guest.getFogView(), 'ref');
  });
  test('token-hidden units count as hidden (hidden deployment / impersonation)', () => {
    guest.setFogView('1');
    assert.equal(guest.unitIdentityHidden({ side: 2, states: {}, tokens: ['hidden-deployment'] }), true);
    assert.equal(guest.unitIdentityHidden({ side: 2, states: {}, tokens: ['impersonation'] }), true);
    assert.equal(guest.unitIdentityHidden({ side: 2, states: {}, tokens: ['wound'] }), false);
    guest.setFogView('ref');
  });
  test('revealGuestUnit clears camo state and hidden tokens only', () => {
    const u = { states: { camo: true }, tokens: ['hidden-deployment', 'wound'] };
    assert.equal(guest.revealGuestUnit(u), true);
    assert.equal(u.states.camo, false);
    assert.equal(u.tokens.join(','), 'wound');
    assert.equal(guest.revealGuestUnit(u), false);
  });
  test('hasInfiltration/hasImpersonation read traits, fields and abilities', () => {
    assert.equal(guest.hasInfiltration({ traits: { infiltration: true } }), true);
    assert.equal(guest.hasInfiltration({ officialAbilities: ['Infiltration'] }), true);
    assert.equal(guest.hasInfiltration({}), false);
    assert.equal(guest.hasImpersonation({ tokens: ['impersonation'] }), true);
    assert.equal(guest.hasImpersonation({ effects: ['imp2'] }), true);
    assert.equal(guest.hasImpersonation({}), false);
  });
});

describe('adapter Discover passthrough (engine skills.discoverSpec)', () => {
  const sb2 = {
    console, structuredClone, atob, btoa, TextEncoder, TextDecoder, URL, fetch,
    setTimeout, clearTimeout, Promise, Math, JSON, Object, Array, String, Number, Map, Set,
  };
  sb2.window = sb2;
  sb2.globalThis = sb2;
  sb2.document = { getElementById: () => null, addEventListener: () => {} };
  sb2.addEventListener = () => {};
  vm.createContext(sb2);
  vm.runInContext(readFileSync(join(ROOT, 'build/n5-rules.js'), 'utf8'), sb2);
  vm.runInContext(readFileSync(join(ROOT, 'src/guest/rules-adapter.js'), 'utf8'), sb2);
  const A = sb2.N5RulesAdapter;
  const G = (over) => Object.assign({
    id: 'x', side: 1, name: 'X', x: 24, y: 10, facing: 90, s: 2, hp: 1, maxHp: 1,
    bs: 12, cc: 12, ph: 12, wip: 13, arm: 1, bts: 3, mov: 4, mov2: 4,
    states: {}, tokens: [], traits: {}, effects: [], weapon: '', loadout: [],
  }, over);
  test('adapter exposes discover against the bundled skills module', () => {
    assert.equal(typeof A.discover, 'function');
  });
  test('CAMO target: low die discovers, sets SV from WIP + range', () => {
    const a = G({ id: 'a' });
    const b = G({ id: 'b', side: 2, y: 15, facing: 270, states: { camo: true } });
    const out = A.discover(a, b, [a, b], [], 'R1:P1', [], () => 0);
    assert.equal(out.ok, true);
    assert.equal(out.die, 1);
    assert.equal(out.success, true);
    assert.ok(out.sv >= 13, 'sv ' + out.sv);
  });
  test('CAMO target: high die fails', () => {
    const a = G({ id: 'a' });
    const b = G({ id: 'b', side: 2, y: 15, facing: 270, states: { camo: true } });
    const out = A.discover(a, b, [a, b], [], 'R1:P1', [], () => 0.999);
    assert.equal(out.ok, true);
    assert.equal(out.success, false);
  });
  test('non-marker target cannot be Discovered', () => {
    const a = G({ id: 'a' });
    const b = G({ id: 'b', side: 2, y: 15, facing: 270 });
    const out = A.discover(a, b, [a, b], [], 'R1:P1', [], () => 0);
    assert.equal(out.ok, false);
  });
  test('guest impersonation token maps to engine IMP-1 (initialLayer 1)', () => {
    const a = G({ id: 'a' });
    const b = G({ id: 'b', side: 2, y: 15, facing: 270, tokens: ['impersonation'] });
    const out = A.discover(a, b, [a, b], [], 'R1:P1', [], () => 0);
    assert.equal(out.ok, true);
    assert.equal(out.initialLayer, 1);
  });
  test('hidden-deployment token needs Sensor (retry path)', () => {
    const aPlain = G({ id: 'a' });
    const b = G({ id: 'b', side: 2, y: 15, facing: 270, tokens: ['hidden-deployment'] });
    const denied = A.discover(aPlain, b, [aPlain, b], [], 'R1:P1', [], () => 0);
    assert.equal(denied.ok, false);
    const aSensor = G({ id: 'a', traits: { sensor: true } });
    const allowed = A.discover(aSensor, b, [aSensor, b], [], 'R1:P1', [], () => 0);
    assert.equal(allowed.ok, true);
  });
});
