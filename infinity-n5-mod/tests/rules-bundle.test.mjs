// WIP wiring guard: the ESM rules engine (src/rules/) must bundle into a
// classic script loadable by the guest iframe, and the guest<->rules
// adapter (src/guest/rules-adapter.js) must adjudicate move/attack with
// the real engine contracts (combat.attackSpec / combat.resolveOrder /
// movement.validate). Regenerates build/n5-rules.js via the bundler so
// the test always covers the current src/rules tree.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [join(ROOT, 'scripts/bundle_rules.mjs')], { stdio: 'pipe' });
execFileSync('python3', [join(ROOT, 'scripts/build_catalogs.py')], { stdio: 'pipe' });

const sandbox = {
  console, structuredClone, atob, btoa, TextEncoder, TextDecoder, URL, fetch,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, 'build/n5-rules.js'), 'utf8'), sandbox);
vm.runInContext(readFileSync(join(ROOT, 'src/guest/rules-adapter.js'), 'utf8'), sandbox);

const R = sandbox.N5Rules;
const A = sandbox.N5RulesAdapter;

const WEAPONS = [
  { id: 'combi-rifle', name: 'Combi Rifle', kind: 'bs', ps: 7, burst: 3, ammo: 'N', saves: 'ARM', bands: [[16, 3], [32, -3], [48, -6]] },
  { id: 'rifle', name: 'Rifle', kind: 'bs', ps: 7, burst: 3, ammo: 'N', saves: 'ARM', bands: [[16, 0], [32, -3], [48, -6]] },
];
const guest = (o) => ({
  bs: 12, cc: 12, ph: 12, wip: 12, arm: 0, bts: 3, mov: 4, mov2: 4, s: 2,
  states: { prone: false, camo: false, unconscious: false, dead: false },
  ...o,
});
const attacker = guest({ id: 'u1', side: 1, name: 'A', x: 10, y: 10, weapon: 'Combi Rifle', facing: 0, hp: 1, maxHp: 1, orders: 1 });
const target = guest({ id: 'u2', side: 2, name: 'B', x: 14, y: 10, weapon: 'Rifle', facing: 180, hp: 1, maxHp: 1 });

describe('rules bundle (ESM -> classic script)', () => {
  test('loads as window.N5Rules with the adjudication surface', () => {
    assert.ok(R, 'N5Rules global missing');
    assert.equal(typeof R.combat.attackSpec, 'function');
    assert.equal(typeof R.combat.resolveOrder, 'function');
    assert.equal(typeof R.movement.validate, 'function');
    assert.equal(typeof R.engine.visibility, 'function');
    assert.equal(typeof R.states.has, 'function');
    assert.ok(R.combat.ARMS.combi.modes.length >= 1);
  });

  test('every src/rules module registers (bundler strip regression)', () => {
    // Guards the stripModuleSyntax incident where a JSDoc containing
    // "an import result … from …" let the import-removal regex eat
    // army-importer.js + awareness.js into an unterminated comment.
    const files = readdirSync(join(ROOT, 'src/rules'))
      .filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, '')).sort();
    assert.deepEqual(Object.keys(R).sort(), files);
  });

  test('bundle LoF: open ground visible, infinite wall blocks', () => {
    const a = { id: 'a', x: 10, y: 10, s: 2, team: 0 };
    const b = { id: 'b', x: 20, y: 10, s: 2, team: 1 };
    assert.equal(R.engine.visibility(a, b, []).visible, true);
    assert.equal(R.engine.visibility(a, b, [{ kind: 'building', x: 14, y: 6, w: 1, h: 8, height: Infinity }]).visible, false);
  });
});

describe('rules adapter (guest model <-> rules model)', () => {
  test('available and maps weapon names to canonical ARMS keys', () => {
    assert.equal(A.available(), true);
    assert.equal(A.armsKeyFor(attacker, WEAPONS), 'combi');
    // Seeded guest units carry display names; they must resolve even
    // with no weapons.json list (data-part failure fallback).
    assert.equal(A.armsKeyFor({ weapon: 'Combi Rifle' }, []), 'combi');
    // Non-ARMS weapons.json entry gets a synthesized guest-* mode.
    assert.equal(A.armsKeyFor(target, WEAPONS), 'guest-rifle');
    assert.ok(R.combat.ARMS['guest-rifle'].modes[0].bands.length === 3);
  });

  test('toRulesUnit translates side/states/prone/facing', () => {
    const ru = A.toRulesUnit(guest({
      id: 'u9', side: 2, name: 'T', x: 5, y: 6, hp: 0, maxHp: 2, weapon: 'Rifle',
      states: { prone: true, camo: true, unconscious: true, dead: false },
    }), WEAPONS);
    assert.equal(ru.team, 1);
    assert.equal(ru.prone, true);
    assert.deepEqual([...ru.states], ['camouflaged', 'unconscious']);
    assert.equal(ru.facing, 270); // side-2 default
    assert.deepEqual([...ru.loadout], ['guest-rifle']);
  });

  test('toRulesTerrain centers->corners and drops zones/markers', () => {
    const t = A.toRulesTerrain([
      { id: 'b1', kind: 'building', x: 20, y: 10, w: 8, h: 2, height: 3 },
      { id: 'z1', kind: 'terrain_zone', x: 1, y: 1, w: 4, h: 4 },
      { id: 'm1', kind: 'marker', x: 2, y: 2, w: 1, h: 1 },
    ]);
    assert.equal(t.length, 1);
    assert.equal(t[0].x, 16);
    assert.equal(t[0].y, 9);
  });

  test('attack adjudication: deterministic hit/wound resolution', () => {
    const seq = [0.05, 0.05, 0.05, 0.95, 0.95, 0.95];
    let i = 0;
    const out = A.attack(attacker, target, [attacker, target], [], WEAPONS, () => seq[i++] ?? 0.5);
    assert.equal(out.ok, true);
    assert.equal(out.spec.sv, 15); // BS 12 + 3 (<=16" band)
    assert.equal(out.result.losses.u2, 3); // 3 hits, ARM 0 saves all fail
  });

  test('attack blocked by facing and by a wall (engine reason)', () => {
    const behind = { ...attacker, facing: 180 };
    const out1 = A.attack(behind, target, [behind, target], [], WEAPONS, () => 0.5);
    assert.equal(out1.can, false);
    const wall = [{ id: 'w', kind: 'building', x: 12, y: 10, w: 1, h: 8, height: Infinity }];
    const out2 = A.attack(attacker, target, [attacker, target], wall, WEAPONS, () => 0.5);
    assert.equal(out2.can, false);
    assert.ok(String(out2.reason).length > 0);
  });

  test('synthesized rifle mode attacks through resolveOrder', () => {
    const shooter = { ...attacker, weapon: 'Rifle' };
    const out = A.attack(shooter, target, [shooter, target], [], WEAPONS, () => 0.05);
    assert.equal(out.ok, true);
    assert.equal(out.armsKey, 'guest-rifle');
    assert.equal(out.spec.sv, 12); // BS 12 + 0 band
  });

  test('movement budget enforced by movement.validate', () => {
    assert.notEqual(A.moveError(attacker, 30, 10, [attacker, target], [], WEAPONS), '');
    assert.equal(A.moveError(attacker, 12, 10, [attacker, target], [], WEAPONS), '');
  });

  test('imported traits/effects round-trip into engine units', () => {
    const prof = A.fromRulesUnit({
      name: 'T', en: 'T', bs: 12, cc: 12, ph: 12, wip: 12, arm: 1, bts: 3,
      mov: 4, mov2: 4, s: 2, hp: 2, maxhp: 2, weapon: 'combi',
      states: ['targeted'], msv: 3, visor360: true, attribute: 'STR',
      nwi: true, immunities: ['Shock'], cube: true,
    }, 1);
    assert.equal(prof.traits.msv, 3);
    assert.equal(prof.traits.attribute, 'STR');
    assert.deepEqual([...prof.effects], ['targeted']);
    const ru = A.toRulesUnit({
      id: 'x', side: 1, name: 'T', x: 0, y: 0, hp: 2, maxHp: 2,
      weapon: 'Combi Rifle', facing: 0, traits: prof.traits,
      effects: ['stunned', 'targeted'],
      states: { prone: false, camo: false, unconscious: false, dead: false },
    }, WEAPONS);
    assert.equal(ru.msv, 3);
    assert.equal(ru.attribute, 'STR');
    assert.ok(ru.states.includes('stunned'));
    assert.ok(ru.states.includes('targeted'));
    assert.equal(A.terrainFor([attacker], [], WEAPONS).units.length, 1);
  });

  test('attack diagnostics report resolution-time measurement facts', () => {
    const open = A.attack(attacker, target, [attacker, target], [], WEAPONS, () => 0.5);
    assert.equal(open.ok, true);
    assert.ok(Math.abs(open.diagnostics.distance - (4 - 25 / 25.4)) < 1e-6);
    assert.equal(open.diagnostics.visible, true);
    assert.equal(open.diagnostics.front, true);
    assert.equal(open.diagnostics.cover, false);
    assert.equal(open.diagnostics.rangeMod, 3);
    const wall = [{ id: 'w', kind: 'building', x: 12, y: 10, w: 1, h: 8, height: Infinity }];
    const blocked = A.attack(attacker, target, [attacker, target], wall, WEAPONS, () => 0.5);
    assert.equal(blocked.can, false);
    assert.equal(blocked.diagnostics.visible, false);
  });
  test('weapon mode selection; template modes are unsupported, not silent no-ops', () => {
    assert.deepEqual([...A.weaponModesFor({ weapon: 'Missile Launcher' }, []).map((m) => m.id)], ['blast', 'hit']);
    const missile = { ...attacker, weapon: 'Missile Launcher' };
    const blast = A.attack(missile, target, [missile, target], [], WEAPONS, () => 0.05);
    assert.equal(blast.ok, false);
    assert.equal(blast.unsupported, true);
    assert.equal(blast.can, true);
    assert.match(blast.reason, /template/i);
    assert.equal(blast.result, undefined);
    const hit = A.attack(missile, target, [missile, target], [], WEAPONS, () => 0.05, 'hit');
    assert.equal(hit.ok, true);
    assert.equal(hit.modeId, 'hit');
    assert.equal(hit.spec.m.b, 1);
    assert.equal(hit.result.details[0].incoming.hits, 1);
    // Direct-template weapons have no placed shape in the guest, so
    // they must fail loudly instead of spending an order on a no-op.
    const flame = { ...attacker, weapon: 'Light Flamethrower' };
    const near = { ...target, x: 12 };
    const ft = A.attack(flame, near, [flame, near], [], WEAPONS, () => 0.05);
    assert.equal(ft.ok, false);
    assert.equal(ft.unsupported, true);
    assert.equal(ft.result, undefined);
    // MULTI ammo modes differ in burst; declaration picks the mode.
    const mh = { ...attacker, weapon: 'Multi Heavy Machine Gun' };
    const ap = A.attack(mh, target, [mh, target], [], WEAPONS, () => 0.05, 'AP');
    const exp = A.attack(mh, target, [mh, target], [], WEAPONS, () => 0.05, 'EXP');
    assert.equal(ap.ok, true); assert.equal(ap.modeId, 'AP'); assert.equal(ap.spec.m.b, 4);
    assert.equal(exp.ok, true); assert.equal(exp.modeId, 'EXP'); assert.equal(exp.spec.m.b, 1);
    // Synthesized picker weapons keep their template flag, so circle /
    // teardrop weapons without a canonical ARMS entry are manual too.
    const gl = { id: 'grenade-launcher', name: 'Grenade Launcher', kind: 'bs', ps: 7, burst: 1, ammo: 'N', saves: 'ARM', bands: [[48, 0]], template: 'circle' };
    const glShooter = { ...attacker, weapon: 'Grenade Launcher' };
    const glOut = A.attack(glShooter, target, [glShooter, target], [], [gl], () => 0.05);
    assert.equal(glOut.ok, false);
    assert.equal(glOut.unsupported, true);
    assert.equal(glOut.armsKey, 'guest-grenade-launcher');
  });

});

describe('official army catalogs + army-code import', () => {
  const catalogs = JSON.parse(readFileSync(join(ROOT, 'build/army-catalogs.json'), 'utf8'));

  test('slim bundle: 56 armies, shared weapon tables, no official logos', () => {
    assert.equal(Object.keys(catalogs.catalogs).length, 56);
    assert.ok(catalogs.weaponTables.length >= 1);
    assert.ok(catalogs.weaponTables[0].length > 100);
    for (const cat of Object.values(catalogs.catalogs)) {
      assert.ok(cat.weaponsTable >= 0 && cat.weaponsTable < catalogs.weaponTables.length);
      assert.ok(!('logo' in cat.entries[0]), 'entry logo paths must be stripped');
      assert.ok(!('weapons' in cat), 'per-catalog weapon tables must be deduped');
    }
  });

  test('official army code imports catalog-accurate, adjudicatable units', async () => {
    const slim201 = catalogs.catalogs['201'];
    const cat201 = { ...slim201, weapons: catalogs.weaponTables[slim201.weaponsTable] };
    const code = R['army-import'].exampleCode(cat201);
    const res = await A.importArmyCode(code, catalogs, 1);
    assert.deepEqual([...res.errors], []);
    assert.equal(res.units.length, 4);
    assert.equal(res.faction, 'Yu Jing');
    const lt = res.units[0];
    assert.match(lt.name, /ZHANSHI/i);
    assert.equal(lt.lieutenant, true);
    assert.equal(lt.bs, 11);
    assert.equal(lt.mov, 4);
    assert.ok(lt.weaponKey.startsWith('army_'));
    assert.ok(R.combat.ARMS[lt.weaponKey], 'catalog weapon registered into ARMS');
    // Imported guest units adjudicate with their catalog weapons.
    const shooter = { ...res.units[1], id: 'imp-a', x: 10, y: 10, facing: 0 };
    const victim = { ...res.units[0], id: 'imp-b', side: 2, x: 14, y: 10, facing: 180 };
    const out = A.attack(shooter, victim, [shooter, victim], [], [], () => 0.05);
    assert.equal(out.ok, true);
    assert.equal(out.armsKey, shooter.weaponKey);
    assert.notEqual(A.moveError(shooter, 30, 10, [shooter, victim], [], []), '');
  });
});

describe('weapons.json reconciliation with the official catalog table', () => {
  const weapons = JSON.parse(readFileSync(join(ROOT, 'data/weapons.json'), 'utf8')).weapons;
  const byId = Object.fromEntries(weapons.map((w) => [w.id, w]));

  test('range bands match the official Army weapon table', () => {
    assert.deepEqual(byId['rifle'].bands, [[8, 0], [16, 3], [32, -3], [48, -6]]);
    assert.deepEqual(byId['sniper-rifle'].bands, [[8, -3], [16, 0], [48, 3], [96, -3]]);
    assert.deepEqual(byId['light-shotgun'].bands, [[8, 6], [16, 0], [24, -3]]);
    assert.deepEqual(byId['combi-rifle'].bands, [[16, 3], [32, -3], [48, -6]]);
  });

  test('direct-template burst values match the catalog', () => {
    assert.equal(byId['e/marat'].burst, 1);
    assert.equal(byId['zapper'].burst, 1);
  });
});
