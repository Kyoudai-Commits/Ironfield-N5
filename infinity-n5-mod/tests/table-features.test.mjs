// TTS table systems in the guest: state-token tray, templates,
// markers, measure, clock formatting, scenario catalogue, and
// state normalisation for the tools layer.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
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
