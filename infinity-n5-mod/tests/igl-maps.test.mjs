// Tests for IGL Map Library (N8)
//
// Verifies loading, querying, and mission compatibility for the 205
// tournament-grade maps extracted from the Infinity Global League Maps
// TTS save (TS_Save_12526 by Perzan).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  loadIGLLMaps,
  getIGLLMap,
  listIGLLMaps,
  getIGLLMapsForMission,
  isIGLLMapCompatible,
  getRandomIGLLMap,
  mergeIGLMapsIntoLibrary,
  getIGLLMapCount,
  inferIGLSurface,
} from '../src/rules/mission-maps.js';

// Load the real IGL map data
const iglData = JSON.parse(
  readFileSync(new URL('../data/igl-maps.json', import.meta.url), 'utf-8')
);

describe('N8.1 IGL Map Loading', () => {
  test('loadIGLLMaps loads all 205 maps', () => {
    const lib = loadIGLLMaps(iglData);
    assert.equal(Object.keys(lib).length, 205);
  });

  test('getIGLLMap returns a map by ID', () => {
    loadIGLLMaps(iglData);
    const map = getIGLLMap(iglData.maps[0].id);
    assert.ok(map, 'should return a map');
    assert.equal(map.name, iglData.maps[0].name);
    assert.equal(map.igl, true);
  });

  test('getIGLLMap returns null for unknown ID', () => {
    loadIGLLMaps(iglData);
    assert.equal(getIGLLMap('nonexistent'), null);
  });

  test('getIGLLMapCount returns 205 after loading', () => {
    loadIGLLMaps(iglData);
    assert.equal(getIGLLMapCount(), 205);
  });

  test('loadIGLLMaps rejects invalid data', () => {
    loadIGLLMaps(null);
    assert.equal(getIGLLMapCount(), 0);
    loadIGLLMaps({ maps: 'not an array' });
    assert.equal(getIGLLMapCount(), 0);
  });

  test('loadIGLLMaps resets library on re-load', () => {
    loadIGLLMaps(iglData);
    assert.equal(getIGLLMapCount(), 205);
    // Load a subset
    loadIGLLMaps({ maps: iglData.maps.slice(0, 10) });
    assert.equal(getIGLLMapCount(), 10);
  });
});

describe('N8.2 IGL Map Properties', () => {
  test('all loaded maps have required properties', () => {
    loadIGLLMaps(iglData);
    const lib = getIGLLMapsForMission('hardlock');
    // Get all maps from the library
    const allMaps = listIGLLMaps();
    for (const m of allMaps) {
      assert.ok(m.id, `map ${m.name} has id`);
      assert.ok(m.name, `map ${m.id} has name`);
      assert.ok(m.surface, `map ${m.id} has surface`);
      assert.ok(m.tableWidth > 0, `map ${m.id} has tableWidth`);
      assert.ok(m.tableHeight > 0, `map ${m.id} has tableHeight`);
      assert.ok(m.terrainCount > 0, `map ${m.id} has terrain`);
    }
  });

  test('IGL maps have valid terrain pieces', () => {
    loadIGLLMaps(iglData);
    const map = getIGLLMap(iglData.maps[0].id);
    assert.ok(Array.isArray(map.terrain));
    assert.ok(map.terrain.length > 0);
    for (const t of map.terrain) {
      assert.ok(t.id, 'terrain piece has id');
      assert.ok(t.kind, 'terrain piece has kind');
      assert.ok(typeof t.x === 'number', 'terrain piece has x');
      assert.ok(typeof t.y === 'number', 'terrain piece has y');
      assert.ok(typeof t.w === 'number', 'terrain piece has w');
      assert.ok(typeof t.h === 'number', 'terrain piece has h');
    }
  });

  test('terrain types are valid', () => {
    loadIGLLMaps(iglData);
    const validTypes = new Set(['building', 'cover', 'terrain_feature', 'terrain_zone', 'marker']);
    const allMaps = listIGLLMaps();
    for (const m of allMaps) {
      const map = getIGLLMap(m.id);
      for (const t of map.terrain) {
        assert.ok(validTypes.has(t.kind), `terrain ${t.id} kind "${t.kind}" is valid`);
      }
    }
  });

  test('table sizes are 48x48 or 48x32', () => {
    loadIGLLMaps(iglData);
    const allMaps = listIGLLMaps();
    for (const m of allMaps) {
      assert.ok(
        (m.tableWidth === 48 && m.tableHeight === 48) ||
        (m.tableWidth === 48 && m.tableHeight === 32),
        `map ${m.id} has valid table size ${m.tableWidth}x${m.tableHeight}`
      );
    }
  });
});

describe('N8.3 IGL Surface Inference', () => {
  test('forest keywords map to green', () => {
    assert.equal(inferIGLSurface('Jungle Facility'), 'green');
    assert.equal(inferIGLSurface('Forest Sanctuary'), 'green');
    assert.equal(inferIGLSurface('Woodland Clearing'), 'green');
  });

  test('urban keywords map to grey', () => {
    assert.equal(inferIGLSurface('Cyber Slums'), 'grey');
    assert.equal(inferIGLSurface('Precinct Sector'), 'grey');
    assert.equal(inferIGLSurface('NeoTerran Compound'), 'grey');
  });

  test('desert keywords map to brown', () => {
    assert.equal(inferIGLSurface('Desert Outpost'), 'brown');
    assert.equal(inferIGLSurface('Canyon Rush'), 'brown');
    assert.equal(inferIGLSurface('Open Field'), 'brown');
  });

  test('water keywords map to blue', () => {
    assert.equal(inferIGLSurface('Coastal Assault'), 'blue');
    assert.equal(inferIGLSurface('River Crossing'), 'blue');
    assert.equal(inferIGLSurface('Flood Zone'), 'blue');
  });

  test('space keywords map to dark', () => {
    assert.equal(inferIGLSurface('Zero-G Station'), 'dark');
    assert.equal(inferIGLSurface('Asteroid Field'), 'dark');
    assert.equal(inferIGLSurface('Orbital Platform'), 'dark');
  });

  test('unknown names default to grey', () => {
    assert.equal(inferIGLSurface('Unknown Map Name'), 'grey');
    assert.equal(inferIGLSurface(''), 'grey');
  });
});

describe('N8.4 IGL Mission Compatibility', () => {
  test('hardlock gets IGL urban maps', () => {
    loadIGLLMaps(iglData);
    const maps = getIGLLMapsForMission('hardlock');
    assert.ok(maps.length > 0, 'should have compatible IGL maps');
    for (const m of maps) {
      assert.ok(m.igl, 'should be marked as IGL');
    }
  });

  test('data-harvest gets IGL forest maps', () => {
    loadIGLLMaps(iglData);
    const maps = getIGLLMapsForMission('data-harvest');
    assert.ok(maps.length > 0, 'should have compatible IGL maps');
  });

  test('the-dig gets IGL desert maps', () => {
    loadIGLLMaps(iglData);
    const maps = getIGLLMapsForMission('the-dig');
    assert.ok(maps.length > 0, 'should have compatible IGL maps');
  });

  test('general missions get all IGL maps', () => {
    loadIGLLMaps(iglData);
    const maps = getIGLLMapsForMission('annihilation');
    assert.ok(maps.length > 200, 'should have almost all IGL maps');
  });

  test('unknown mission returns empty', () => {
    loadIGLLMaps(iglData);
    const maps = getIGLLMapsForMission('unknown-mission');
    assert.equal(maps.length, 0);
  });

  test('isIGLLMapCompatible works for valid mission+map', () => {
    loadIGLLMaps(iglData);
    const maps = getIGLLMapsForMission('hardlock');
    assert.ok(maps.length > 0);
    assert.equal(isIGLLMapCompatible('hardlock', maps[0].id), true);
  });

  test('isIGLLMapCompatible returns false for wrong surface', () => {
    loadIGLLMaps(iglData);
    // Find a forest-only IGL map and check it's not compatible with urban
    const forestMaps = listIGLLMaps({ surface: 'green' });
    if (forestMaps.length > 0) {
      // hardlock is urban — a pure forest map might still be compatible
      // because GREY is always added as fallback, but green-only should not be
      assert.equal(isIGLLMapCompatible('hardlock', forestMaps[0].id), false);
    }
  });

  test('isIGLLMapCompatible returns false for unknown mission', () => {
    loadIGLLMaps(iglData);
    const map = getIGLLMap(iglData.maps[0].id);
    assert.equal(isIGLLMapCompatible('unknown-mission', map.id), false);
  });

  test('getRandomIGLLMap returns a compatible map', () => {
    loadIGLLMaps(iglData);
    for (let i = 0; i < 10; i++) {
      const map = getRandomIGLLMap('hardlock');
      assert.ok(map, 'should return a map');
      assert.equal(map.igl, true);
      assert.ok(isIGLLMapCompatible('hardlock', map.id));
    }
  });

  test('getRandomIGLLMap returns null for unknown mission', () => {
    loadIGLLMaps(iglData);
    assert.equal(getRandomIGLLMap('unknown-mission'), null);
  });
});

describe('N8.5 IGL Map Listing', () => {
  test('listIGLLMaps returns all maps', () => {
    loadIGLLMaps(iglData);
    const maps = listIGLLMaps();
    assert.equal(maps.length, 205);
  });

  test('listIGLLMaps filters by surface', () => {
    loadIGLLMaps(iglData);
    const grey = listIGLLMaps({ surface: 'grey' });
    const green = listIGLLMaps({ surface: 'green' });
    assert.ok(grey.length > 0);
    assert.ok(green.length > 0);
    for (const m of grey) assert.equal(m.surface, 'grey');
    for (const m of green) assert.equal(m.surface, 'green');
  });

  test('listIGLLMaps filters by category', () => {
    loadIGLLMaps(iglData);
    // Find a category that exists
    const all = listIGLLMaps();
    const category = all[0].category;
    const filtered = listIGLLMaps({ category });
    assert.ok(filtered.length > 0);
    for (const m of filtered) assert.equal(m.category, category);
  });

  test('listIGLLMaps combines filters', () => {
    loadIGLLMaps(iglData);
    const all = listIGLLMaps();
    // Find a grey-surface map and its category
    const greyMap = all.find(m => m.surface === 'grey');
    const filtered = listIGLLMaps({ surface: 'grey', category: greyMap.category });
    for (const m of filtered) {
      assert.equal(m.surface, 'grey');
      assert.equal(m.category, greyMap.category);
    }
  });
});

describe('N8.6 IGL Map Integration', () => {
  test('mergeIGLMapsIntoLibrary returns total map count', () => {
    loadIGLLMaps(iglData);
    const total = mergeIGLMapsIntoLibrary();
    // 15 original procedural maps + 205 IGL maps = 220
    assert.equal(total, 220);
  });

  test('mergeIGLMapsIntoLibrary is idempotent', () => {
    loadIGLLMaps(iglData);
    mergeIGLMapsIntoLibrary();
    const total = mergeIGLMapsIntoLibrary();
    // Running again shouldn't add duplicates
    assert.equal(total, 220);
  });

  test('IGL maps are accessible after merge via listMaps', async () => {
    loadIGLLMaps(iglData);
    mergeIGLMapsIntoLibrary();
    // listMaps from the original module should now include IGL maps
    const { listMaps } = await import('../src/rules/mission-maps.js');
    const allMaps = listMaps();
    const iglMaps = allMaps.filter(m => m.id.startsWith('igl_'));
    assert.equal(iglMaps.length, 205, 'should have 205 IGL maps in the merged library');
  });
});
