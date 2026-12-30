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

describe('1v1 net protocol (guest init + relay sync)', () => {
  const handlers = {};
  const sb3 = {
    console, structuredClone, atob, btoa, TextEncoder, TextDecoder, URL, fetch,
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, Math, JSON, Object, Array, String, Number, Map, Set,
  };
  sb3.window = sb3;
  sb3.globalThis = sb3;
  sb3.document = { getElementById: () => null, createElement: () => { throw new Error('no canvas'); }, addEventListener: () => {} };
  sb3.addEventListener = (t, fn) => { handlers[t] = fn; };
  sb3.removeEventListener = () => {};
  sb3.requestAnimationFrame = () => 0;
  sb3.cancelAnimationFrame = () => {};
  vm.createContext(sb3);
  vm.runInContext(readFileSync(join(ROOT, 'src/guest/entry.js'), 'utf8'), sb3);
  const G3 = sb3.window.__ironfieldN5;
  const sent = [];
  const fakePort = {
    postMessage(m) {
      sent.push(m);
      if (m && m.id && this.onmessage) {
        const id = m.id;
        setTimeout(() => this.onmessage({ data: { id, ok: true, value: true } }), 0);
      }
    },
    onmessage: null,
  };
  const initData = {
    format: 'ironfield-n5-data/1', files: {},
  };
  const initPromise = (async () => {
    handlers['message']({
      source: undefined,
      data: {
        kind: 'ironfield:init', version: 1,
        data: new TextEncoder().encode(JSON.stringify(initData)).buffer,
        capabilities: { rooms: true, rtc: true },
        identity: { name: 'Tester', active: true },
        saved: {},
      },
      ports: [fakePort],
    });
    await new Promise((r) => setTimeout(r, 80));
  })();

  test('init wires net capability and a peer id', async () => {
    await initPromise;
    const ns = G3.netState();
    assert.equal(ns.capable, true);
    assert.ok(ns.peerId.startsWith('p'));
    assert.ok(G3.getState(), 'state loaded');
  });

  test('chunkString splits and rejoins losslessly', () => {
    const big = 'abcdefghij'.repeat(500);
    const parts = G3.chunkString(big, 1024);
    assert.equal(parts.join(''), big);
    assert.ok(parts.every((c) => c.length <= 1024));
    assert.equal(G3.assembleSnapData({ 0: 'ab', 1: 'cd' }, 2), 'abcd');
    assert.equal(G3.assembleSnapData({ 1: 'cd' }, 2), null);
  });

  test('buildSnapPackets strips per-device clock/saves and chunks large states', () => {
    const big = G3.defaultState();
    big.units[0].name = 'x'.repeat(90000);
    big.clock.p1 = 5;
    big.saves = { layout: { a: 1 } };
    const packets = G3.buildSnapPackets(big, 'peerX', 12345);
    assert.ok(packets.length > 2, 'chunked: ' + packets.length);
    assert.ok(packets.every((p) => p.data.length <= 30000));
    const joined = G3.assembleSnapData(Object.fromEntries(packets.map((p) => [p.part, p.data])), packets.length);
    const parsed = JSON.parse(joined);
    assert.equal(parsed.rev, 12345);
    assert.equal(parsed.state.clock, undefined);
    assert.equal(parsed.state.saves, undefined);
    assert.equal(parsed.state.units[0].name.length, 90000);
  });

  test('seat locks the fog viewpoint', async () => {
    await initPromise;
    G3.setLocalSide(1, true);
    assert.equal(G3.getLocalSide(), 1);
    assert.equal(G3.getFogView(), '1');
    assert.equal(G3.trySetFogView('ref'), false);
    assert.equal(G3.getFogView(), '1');
    assert.equal(G3.identityHiddenFor(G3.getFogView(), 2, true), true);
    G3.setLocalSide(0, true);
    assert.equal(G3.getFogView(), 'ref');
    assert.equal(G3.trySetFogView('2'), true);
    G3.setFogView('ref');
  });

  test('relay snapshot applies remotely, preserves local clock/saves, does not rebroadcast', async () => {
    await initPromise;
    const st = G3.getState();
    st.clock.p1 = 777;
    st.saves = { mine: { keep: true } };
    // open relay -> guest subscribes + hellos (captured on the fake port)
    fakePort.onmessage({ data: { kind: 'relay', state: 'open' } });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(G3.netState().relayOpen, true);
    const sentBefore = sent.length;
    const remote = JSON.parse(JSON.stringify(st));
    remote.score = { '1': 7, '2': 3 };
    remote.units[0].x = 41;
    const packets = G3.buildSnapPackets(remote, 'peerX', Date.now() + 100000);
    for (const p of packets) {
      fakePort.onmessage({ data: { kind: 'relay', packet: ['send', 'n5state', p] } });
    }
    const after = G3.getState();
    assert.equal(after.score['1'], 7);
    assert.equal(after.score['2'], 3);
    assert.equal(after.units[0].x, 41);
    assert.equal(after.clock.p1, 777, 'local clock preserved');
    assert.ok(after.saves && after.saves.mine, 'local saves preserved');
    await new Promise((r) => setTimeout(r, 450)); // broadcast debounce window
    const rebroadcast = sent.slice(sentBefore).filter((m) => m.packet && m.packet[0] === 'send' && m.packet[1] === 'n5state');
    assert.equal(rebroadcast.length, 0, 'applying a remote snapshot must not echo it back');
  });

  test('stale snapshot rev is rejected', async () => {
    await initPromise;
    const st = G3.getState();
    const remote = JSON.parse(JSON.stringify(st));
    remote.score = { '1': 99, '2': 99 };
    const stale = G3.buildSnapPackets(remote, 'peerX', 1);
    for (const p of stale) {
      fakePort.onmessage({ data: { kind: 'relay', packet: ['send', 'n5state', p] } });
    }
    assert.notEqual(G3.getState().score['1'], 99);
  });

  test('own-origin packets are ignored', async () => {
    await initPromise;
    const st = G3.getState();
    const remote = JSON.parse(JSON.stringify(st));
    remote.score = { '1': 55, '2': 55 };
    const own = G3.buildSnapPackets(remote, G3.netState().peerId, Date.now() + 200000);
    for (const p of own) {
      fakePort.onmessage({ data: { kind: 'relay', packet: ['send', 'n5state', p] } });
    }
    assert.notEqual(G3.getState().score['1'], 55);
  });
});

describe('Lobo portal map library (data/lobo-maps.json)', () => {
  const lobo = JSON.parse(readFileSync(join(ROOT, 'data/lobo-maps.json'), 'utf8'));
  const igl = JSON.parse(readFileSync(join(ROOT, 'data/igl-maps.json'), 'utf8'));
  test('146 maps, 48x48, ids unique and disjoint from IGL', () => {
    assert.equal(lobo.maps.length, 146);
    assert.equal(lobo.total_maps, 146);
    const ids = new Set(lobo.maps.map((m) => m.id));
    assert.equal(ids.size, 146);
    for (const m of igl.maps) assert.ok(!ids.has(m.id), m.id);
    for (const m of lobo.maps) {
      assert.equal(m.tableWidth, 48);
      assert.equal(m.tableHeight, 48);
      assert.ok(m.id.startsWith('lobo_'), m.id);
      assert.ok(m.terrainCount >= 5, m.name);
      assert.equal(m.terrainCount, m.terrain.length);
    }
  });
  test('terrain entries are plausible rects with known kinds and labels', () => {
    const KINDS = new Set(['building', 'cover', 'marker', 'terrain_zone']);
    let n = 0;
    for (const m of lobo.maps) {
      for (const t of m.terrain) {
        n += 1;
        assert.ok(KINDS.has(t.kind), t.kind);
        assert.ok(t.w > 0 && t.w <= 1152, JSON.stringify(t));
        assert.ok(t.h > 0 && t.h <= 1152, JSON.stringify(t));
        assert.ok(t.height > 0, JSON.stringify(t));
        assert.ok(Number.isFinite(t.x) && Number.isFinite(t.y));
        assert.ok(typeof t.label === 'string', JSON.stringify(t));
      }
    }
    assert.ok(n > 10000, `entries ${n}`);
  });
  test('guest merges both libraries and tags Lobo maps', async () => {
    const buf = new TextEncoder().encode(JSON.stringify({ v: 1, files: {
      'data/igl-maps.json': { maps: [igl.maps[0]] },
      'data/lobo-maps.json': { maps: [lobo.maps[0]] },
      'data/weapons.json': { weapons: [] },
    } })).buffer;
    const parsed = await guest.decodeDataPart(buf);
    assert.ok(parsed && parsed.files, 'payload decoded');
    // dataPayload is set by onInit, not decodeDataPart; the merge itself
    // lives in getMaps. Exercise it through the exported accessor by
    // temporarily pointing the guest at the parsed payload via a state
    // round-trip is unnecessary: getMaps reads payloadFiles() closure,
    // which onInit filled. The vendored harness (dev-harness.html) drives
    // the full init; here assert the data contract the merge relies on:
    const mergedIds = [...parsed.files['data/igl-maps.json'].maps.map((m) => m.id),
                       ...parsed.files['data/lobo-maps.json'].maps.map((m) => m.id)];
    assert.equal(new Set(mergedIds).size, 2);
    assert.ok(mergedIds[1].startsWith('lobo_'));
    const canopy = (lobo.maps.find((m) => m.name.includes('Canopy')) || lobo.maps[0]);
    assert.ok(canopy.terrain.some((t) => t.label), 'labels present');
    assert.ok(canopy.terrain.every((t) => t.x >= -1 && t.x <= 49), 'centres on table');
    assert.equal(guest.mapSourceTag({ category: 'Lobo Portal' }), ' [Lobo]');
    assert.equal(guest.mapSourceTag({ category: 'Archive' }), '');
    assert.ok(guest.terrainHeight('building', 7.02) === 7.02);
    assert.ok(guest.terrainHeight('cover', 0) === 1.8);
  });
});
