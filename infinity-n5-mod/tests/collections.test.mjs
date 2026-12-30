// Local model collections (extension guest): OBJ parsing, host-library
// index building, and army<->collection matching through the bundled
// rules engine. Mirrors the Table40 platform shape:
//   <root>/Workshop/*.json  <root>/Models/*.obj  <root>/Images/*.{png,jpg,webp}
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
  setTimeout, clearTimeout, Promise, Math, JSON, Object, Array, String, Number, Map, Set,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.document = {
  getElementById: () => null,
  addEventListener: () => {},
  body: { contains: () => false },
};
sandbox.addEventListener = () => {};
sandbox.removeEventListener = () => {};
sandbox.requestAnimationFrame = () => 0;
sandbox.cancelAnimationFrame = () => {};
vm.createContext(sandbox);
vm.runInContext(readFileSync(join(ROOT, 'build/n5-rules.js'), 'utf8'), sandbox);
vm.runInContext(readFileSync(join(ROOT, 'src/guest/entry.js'), 'utf8'), sandbox);

const guest = sandbox.window.__ironfieldN5;
const C = sandbox.N5Rules['army-collection'];

const CUBE_OBJ = [
  'mtllib cube.mtl',
  'v 0 0 0', 'v 2 0 0', 'v 2 0 2', 'v 0 0 2',
  'v 0 3 0', 'v 2 3 0', 'v 2 3 2', 'v 0 3 2',
  'vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1',
  'usemtl armour',
  'f 1/1 2/2 3/3 4/4',
  'f 5/1 6/2 7/3 8/4',
].join('\n');

describe('guest OBJ parser', () => {
  test('parses positions, uvs, copied normals, and material groups', () => {
    const mesh = guest.parseOBJ(CUBE_OBJ);
    assert.equal(mesh.pos.length, 36); // 2 quads -> 4 triangles -> 12 verts * 3 coords
    assert.equal(mesh.uv.length, 24);
    assert.equal(mesh.nor.length, 36);
    assert.equal(mesh.groups.length, 1);
    assert.equal(mesh.materials[1].name, 'armour');
  });
  test('rejects empty OBJ', () => {
    assert.throws(() => guest.parseOBJ('v 0 0 0\n'), /no faces/);
  });
});

describe('collection index (host listing)', () => {
  const listing = {
    key: 'dev', unreadable: false,
    files: ['Models/zhanshi.obj', 'Images/zhanshi.png', 'Models/lieutenant.obj', 'Workshop/collection.json'],
    sizes: [1024, 2048, 512, 300], ids: ['h0', 'h1', 'h2', 'h3'], workshop: [],
  };
  test('indexes models with same-token textures and handles', () => {
    const idx = guest.buildCollectionIndex(listing);
    assert.equal(idx.models.length, 2);
    const z = idx.modelByObjFile('Models/zhanshi.obj');
    assert.ok(z, 'zhanshi found');
    assert.equal(z.textureFile, 'Images/zhanshi.png');
    assert.equal(idx.handleFor('models/ZHANSHI.OBJ'), 'h0');
    assert.equal(idx.modelById(z.id), z);
    assert.equal(idx.models.find((m) => m.objFile.endsWith('lieutenant.obj')).textureFile, null);
  });
});

describe('army -> collection matching', () => {
  test('matches by unitId/groupId and ranks name suggestions', () => {
    const coll = C.createCollection({ name: 'Test' });
    C.addModel(coll, { name: 'Zhanshi Combi Rifle', sculpt: 'zhanshi.obj', objFile: 'Models/zhanshi.obj', unitId: 101, groupId: 1 });
    C.addModel(coll, { name: 'Lieutenant', sculpt: 'lieutenant.obj', objFile: 'Models/lieutenant.obj' });
    const units = [guest.defaultState().units[0] || {
      id: 'import-1-0', name: 'Zhanshi', en: 'Zhanshi', side: 1, points: 13,
      armyRef: { unitId: 101, groupId: 1 }, armyWeapons: {}, factionId: 201,
    }];
    units[0].armyRef = { unitId: 101, groupId: 1 };
    units[0].en = 'Zhanshi';
    const res = C.matchArmyToCollection(units, coll, {});
    assert.equal(res.results[0].status, 'matched');
    assert.equal(res.results[0].model.objFile, 'Models/zhanshi.obj');
    const sug = C.suggestModels(coll, units[0], { query: 'Lieutenant' });
    assert.ok(sug.length >= 1);
  });
});

describe('turn HUD order breakdown', () => {
  const U = (o) => ({
    side: 1, orders: 0, lieutenant: false, irregularTroop: false, impetuous: false,
    combatGroup: null, officialAbilities: [], states: { dead: false }, ...o,
  });
  test('buckets remaining orders by category and combat group', () => {
    const units = [
      U({ orders: 2, lieutenant: true, combatGroup: 1 }),
      U({ orders: 1, combatGroup: 1 }),
      U({ orders: 3, combatGroup: 2, officialAbilities: ['Tactical Awareness'] }),
      U({ orders: 1, irregularTroop: true, combatGroup: 2 }),
      U({ orders: 2, impetuous: true, combatGroup: 2 }),
      U({ orders: 5, side: 2 }),
      U({ orders: 4, states: { dead: true } }),
    ];
    const bd = guest.orderBreakdown(units, 1);
    assert.equal(bd.total.lt, 2);
    assert.equal(bd.total.regular, 4);
    assert.equal(bd.total.irregular, 1);
    assert.equal(bd.total.impetuous, 2);
    assert.equal(bd.total.tacAware, 1);
    assert.equal(bd.total.total, 9);
    assert.equal(bd.groups.length, 2);
    assert.equal(bd.groups[0].group, '1');
    assert.equal(bd.groups[1].regular, 3);
  });
});

describe('reference tables (transcribed from N5 V5.3 PDF)', () => {
  test('Booty Chart rows', () => {
    const T = guest.BOOTY_TABLE;
    assert.equal(guest.tableRowFor(T, 1)[2], '+1 ARM');
    assert.equal(guest.tableRowFor(T, 2)[2], '+1 ARM');
    assert.equal(guest.tableRowFor(T, 3)[2], 'Light Flamethrower');
    assert.ok(guest.tableRowFor(T, 12)[2].includes('Immunity (AP)'));
    assert.equal(guest.tableRowFor(T, 15)[2], 'MOV 8-4');
    assert.equal(guest.tableRowFor(T, 19)[2], 'Mimetism (-6)');
    assert.equal(guest.tableRowFor(T, 20)[2], 'TAG: BS Attack (+1 B) · Other troop types: HMG');
  });
  test('MetaChemistry Chart rows', () => {
    const T = guest.META_TABLE;
    assert.equal(guest.tableRowFor(T, 1)[2], '+3 PH');
    assert.equal(guest.tableRowFor(T, 3)[2], '+3 PH');
    assert.equal(guest.tableRowFor(T, 10)[2], 'Climbing Plus');
    assert.equal(guest.tableRowFor(T, 15)[2], 'No Wound Incapacitation');
    assert.equal(guest.tableRowFor(T, 20)[2], '+3 PH + Regeneration');
  });
  test('charts cover D20 fully without gaps', () => {
    for (const T of [guest.BOOTY_TABLE, guest.META_TABLE]) {
      for (let d = 1; d <= 20; d++) assert.ok(guest.tableRowFor(T, d), 'die ' + d);
    }
  });
});

describe('textured terrain geometry', () => {
  test('UV box: 36 verts, side/top/bottom groups, texture maps', () => {
    const m = guest.genBoxUV(4, 5, 6, { kd: [1, 1, 1], map: 'facade' }, { kd: [1, 1, 1], map: 'roof' }, 1);
    assert.equal(m.pos.length, 36 * 3);
    assert.equal(m.uv.length, 36 * 2);
    assert.equal(m.nor.length, 36 * 3);
    assert.equal(m.groups.reduce((a, g) => a + g.count, 0), 36);
    assert.equal(m.materials[0].map, 'facade');
    assert.equal(m.materials[1].map, 'roof');
  });
  test('terrainMesh picks textures by kind and caches by size', () => {
    const b = guest.terrainMesh('building', 8, 6, 5);
    assert.ok(b.materials[0].map.startsWith('facade'));
    assert.equal(b.materials[1].map, 'roof');
    assert.equal(guest.terrainMesh('building', 8, 6, 5), b);
    const c = guest.terrainMesh('cover', 10, 4, 1.8);
    assert.ok(c.materials[0].map.startsWith('container'));
    const s = guest.terrainMesh('cover', 2, 2, 1.8);
    assert.equal(s.materials[0].map, 'barrier');
  });
});

describe('VTT room dressing geometry', () => {
  test('panelMesh: single quad, full 0..1 UVs, named texture, cached', () => {
    const m = guest.panelMesh(100, 60, 'skyline', [0.16, 0.2, 0.3]);
    assert.equal(m.pos.length, 18);
    assert.equal(m.uv.length, 12);
    assert.equal(m.groups[0].count, 6);
    assert.equal(m.materials[0].map, 'skyline');
    assert.equal(guest.panelMesh(100, 60, 'skyline'), m);
  });
  test('guestTextures exposes environment set (null textures without canvas)', () => {
    const T = guest.guestTextures();
    for (const k of ['asphalt', 'facadeA', 'facadeB', 'facadeC', 'roof', 'wood', 'skyline', 'barrier', 'ruin', 'hexHELP', 'hexMAPS', 'hexMODELS', 'hexREFERENCE', 'hexTERRAIN']) {
      assert.ok(k in T, k);
    }
  });
});

describe('menu hex tiles (TTS menu-station framing)', () => {
  test('hex tile: 36 side verts + 18 top verts, textured top, cached', () => {
    const m = guest.genHexTile(2, 0.35, 'hexHELP');
    assert.equal(m.pos.length, 54 * 3);
    assert.equal(m.groups[0].count, 36);
    assert.equal(m.groups[1].count, 18);
    assert.equal(m.materials[1].map, 'hexHELP');
    assert.equal(guest.genHexTile(2, 0.35, 'hexHELP'), m);
  });
});
