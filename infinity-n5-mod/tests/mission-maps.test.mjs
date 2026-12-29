import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  TERRAIN_SURFACE,
  MAP_LIBRARY,
  getMap,
  listMaps,
  getMapSurfaces,
  MISSION_TYPE,
  MISSION_MAP_COMPAT,
  getMissionMaps,
  isMapCompatible,
  getDefaultMap,
  getMissionType,
  MISSION_OBJECTIVES,
  getMissionObjectives,
  getMissionObjectiveValues,
  listMissionObjectives,
  generateTerrain,
  generateMissionMap,
  getSurfacesForMissionType,
  createMissionSetup,
  bindScenarioTools,
  validateMap,
  validateAllMaps,
  terrainOverlaps,
  serializeMapDef,
  deserializeMapDef,
  exportMap,
  importMap,
  createCustomMap,
} from '../src/rules/mission-maps.js';

// Bind scenario-tools for createMissionSetup tests
import {
  generateDeploymentZones,
  placeTacticalElements,
  getScenario,
} from '../src/rules/scenario-tools.js';
bindScenarioTools({ generateDeploymentZones, placeTacticalElements, getScenario });

describe('N1. Map Library', () => {
  test('MAP_LIBRARY has 15+ maps', () => {
    assert.ok(Object.keys(MAP_LIBRARY).length >= 15);
  });

  test('MAP_LIBRARY covers all terrain surfaces', () => {
    const surfaces = getMapSurfaces();
    assert.ok(surfaces.includes(TERRAIN_SURFACE.GREEN));
    assert.ok(surfaces.includes(TERRAIN_SURFACE.GREY));
    assert.ok(surfaces.includes(TERRAIN_SURFACE.BROWN));
    assert.ok(surfaces.includes(TERRAIN_SURFACE.BLUE));
    assert.ok(surfaces.includes(TERRAIN_SURFACE.DARK));
    assert.ok(surfaces.includes(TERRAIN_SURFACE.WHITE));
  });

  test('getMap returns map by id', () => {
    const map = getMap('sky_forest');
    assert.ok(map);
    assert.equal(map.name, 'Sky Forest');
  });

  test('getMap returns null for unknown id', () => {
    assert.equal(getMap('nonexistent'), null);
  });

  test('listMaps returns all maps', () => {
    const maps = listMaps();
    assert.equal(maps.length, Object.keys(MAP_LIBRARY).length);
  });

  test('listMaps filters by surface', () => {
    const greenMaps = listMaps(TERRAIN_SURFACE.GREEN);
    assert.ok(greenMaps.length > 0);
    assert.ok(greenMaps.every(m => m.surface === TERRAIN_SURFACE.GREEN));
  });

  test('getMapSurfaces returns unique surfaces', () => {
    const surfaces = getMapSurfaces();
    assert.equal(surfaces.length, new Set(surfaces).size);
  });

  test('each map has required properties', () => {
    for (const [id, map] of Object.entries(MAP_LIBRARY)) {
      assert.ok(map.name, `Map ${id} has no name`);
      assert.ok(map.tableWidth, `Map ${id} has no tableWidth`);
      assert.ok(map.tableHeight, `Map ${id} has no tableHeight`);
      assert.ok(Array.isArray(map.terrain), `Map ${id} has no terrain`);
    }
  });
});

describe('N2. Mission-Map Matching', () => {
  test('MISSION_MAP_COMPAT covers all 20 missions', () => {
    assert.equal(Object.keys(MISSION_MAP_COMPAT).length, 20);
  });

  test('getMissionMaps returns compatible maps for hardlock', () => {
    const maps = getMissionMaps('hardlock');
    assert.ok(maps.length > 0);
    assert.ok(maps.every(m => m.id));
  });

  test('getMissionMaps returns empty for unknown mission', () => {
    assert.equal(getMissionMaps('unknown').length, 0);
  });

  test('isMapCompatible returns true for valid pair', () => {
    assert.equal(isMapCompatible('hardlock', 'urban_clash'), true);
  });

  test('isMapCompatible returns false for incompatible pair', () => {
    assert.equal(isMapCompatible('hardlock', 'coastal_assault'), false);
  });

  test('getDefaultMap returns first compatible map', () => {
    const map = getDefaultMap('hardlock');
    assert.ok(map);
    assert.ok(map.id);
  });

  test('getDefaultMap returns null for unknown mission', () => {
    assert.equal(getDefaultMap('unknown'), null);
  });

  test('getMissionType returns correct type', () => {
    assert.equal(getMissionType('hardlock'), MISSION_TYPE.URBAN);
    assert.equal(getMissionType('the-dig'), MISSION_TYPE.DESERT);
    assert.equal(getMissionType('data-harvest'), MISSION_TYPE.FOREST);
    assert.equal(getMissionType('crossing-lines'), MISSION_TYPE.GENERAL);
  });

  test('all mission compat maps reference valid map IDs', () => {
    for (const [scenarioId, compat] of Object.entries(MISSION_MAP_COMPAT)) {
      for (const mapId of compat.maps) {
        assert.ok(MAP_LIBRARY[mapId], `${scenarioId} references unknown map ${mapId}`);
      }
    }
  });
});

describe('N3. Scenario Objectives', () => {
  test('MISSION_OBJECTIVES covers all 20 missions', () => {
    assert.equal(Object.keys(MISSION_OBJECTIVES).length, 20);
  });

  test('getMissionObjectives returns definition', () => {
    const obj = getMissionObjectives('battleground');
    assert.equal(obj.type, 'battleground');
    assert.ok(obj.objectives);
  });

  test('getMissionObjectives returns null for unknown', () => {
    assert.equal(getMissionObjectives('unknown'), null);
  });

  test('getMissionObjectiveValues returns point values', () => {
    const values = getMissionObjectiveValues('battleground');
    assert.equal(values.dominate_central_sector, 3);
    assert.equal(values.dominate_farthest_sector, 4);
  });

  test('getMissionObjectiveValues returns empty for no objectives', () => {
    const values = getMissionObjectiveValues('annihilation');
    assert.deepEqual(values, {});
  });

  test('listMissionObjectives returns all missions', () => {
    const list = listMissionObjectives();
    assert.equal(list.length, 20);
    assert.ok(list.every(m => m.id && m.type && m.description));
  });

  test('every mission has a type and description', () => {
    for (const [id, def] of Object.entries(MISSION_OBJECTIVES)) {
      assert.ok(def.type, `${id} has no type`);
      assert.ok(def.description, `${id} has no description`);
    }
  });
});

describe('N4. Terrain Generators', () => {
  test('generateTerrain produces pieces', () => {
    const terrain = generateTerrain(TERRAIN_SURFACE.GREY, 48, 48, { density: 0.5 });
    assert.ok(terrain.length > 0);
  });

  test('generateTerrain respects table bounds', () => {
    const terrain = generateTerrain(TERRAIN_SURFACE.GREY, 48, 48, { density: 0.5 });
    for (const t of terrain) {
      assert.ok(t.x >= 0, `Piece ${t.id} x is negative`);
      assert.ok(t.y >= 0, `Piece ${t.id} y is negative`);
      assert.ok(t.x + t.w <= 48, `Piece ${t.id} exceeds width`);
      assert.ok(t.y + t.h <= 48, `Piece ${t.id} exceeds height`);
    }
  });

  test('generateTerrain pieces do not overlap', () => {
    const terrain = generateTerrain(TERRAIN_SURFACE.GREY, 48, 48, { density: 0.5 });
    for (let i = 0; i < terrain.length; i++) {
      for (let j = i + 1; j < terrain.length; j++) {
        assert.equal(terrainOverlaps(terrain[i], terrain[j], 1), false,
          `Pieces ${terrain[i].id} and ${terrain[j].id} overlap`);
      }
    }
  });

  test('generateMissionMap creates complete map', () => {
    const map = generateMissionMap('hardlock', TERRAIN_SURFACE.GREY, 48, 48);
    assert.equal(map.surface, TERRAIN_SURFACE.GREY);
    assert.equal(map.scenarioId, 'hardlock');
    assert.ok(map.terrain.length > 0);
  });

  test('getSurfacesForMissionType returns appropriate surfaces', () => {
    const urban = getSurfacesForMissionType(MISSION_TYPE.URBAN);
    assert.ok(urban.includes(TERRAIN_SURFACE.GREY));
    const forest = getSurfacesForMissionType(MISSION_TYPE.FOREST);
    assert.ok(forest.includes(TERRAIN_SURFACE.GREEN));
    const general = getSurfacesForMissionType(MISSION_TYPE.GENERAL);
    assert.ok(general.length >= 3);
  });

  test('getSurfacesForMissionType returns empty for unknown', () => {
    assert.deepEqual(getSurfacesForMissionType('unknown'), []);
  });
});

describe('N5. Mission Setup', () => {
  test('createMissionSetup creates complete setup', () => {
    const setup = createMissionSetup('hardlock', 300);
    assert.ok(setup.scenario);
    assert.ok(setup.map);
    assert.ok(setup.deployment);
    assert.ok(Array.isArray(setup.elements));
    assert.ok(setup.objectives);
    assert.equal(setup.armyPoints, 300);
  });

  test('createMissionSetup uses specified map', () => {
    const setup = createMissionSetup('hardlock', 300, { mapId: 'warzone' });
    assert.equal(setup.map.id, 'warzone');
  });

  test('createMissionSetup uses default map when not specified', () => {
    const setup = createMissionSetup('hardlock', 300);
    const defaultMap = getDefaultMap('hardlock');
    assert.equal(setup.map.id, defaultMap.id);
  });

  test('createMissionSetup throws for unknown scenario', () => {
    assert.throws(() => createMissionSetup('unknown', 300));
  });

  test('createMissionSetup throws for unknown map', () => {
    assert.throws(() => createMissionSetup('hardlock', 300, { mapId: 'nonexistent' }));
  });

  test('createMissionSetup works for all 20 missions', () => {
    for (const scenarioId of Object.keys(MISSION_MAP_COMPAT)) {
      const setup = createMissionSetup(scenarioId, 300);
      assert.ok(setup.scenario, `${scenarioId} setup missing scenario`);
      assert.ok(setup.map, `${scenarioId} setup missing map`);
      assert.ok(setup.objectives, `${scenarioId} setup missing objectives`);
    }
  });

  test('createMissionSetup works for different army point tiers', () => {
    for (const points of [150, 200, 250, 300, 350, 400]) {
      const setup = createMissionSetup('hardlock', points);
      assert.ok(setup.deployment, `Setup for ${points} points missing deployment`);
    }
  });
});

describe('N6. Map Validation', () => {
  test('validateMap returns valid for good map', () => {
    const map = getMap('sky_forest');
    const result = validateMap(map);
    assert.equal(result.valid, true);
    assert.equal(result.errors.length, 0);
  });

  test('validateMap rejects null', () => {
    const result = validateMap(null);
    assert.equal(result.valid, false);
  });

  test('validateMap rejects missing id', () => {
    const result = validateMap({ name: 'Test', tableWidth: 48, tableHeight: 48, terrain: [] });
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('id')));
  });

  test('validateMap rejects out-of-bounds terrain', () => {
    const map = {
      id: 'test', name: 'Test', tableWidth: 48, tableHeight: 48,
      terrain: [{ id: 't1', kind: 'building', x: 40, y: 40, w: 10, h: 10 }],
    };
    const result = validateMap(map);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('bounds')));
  });

  test('validateMap rejects duplicate terrain ids', () => {
    const map = {
      id: 'test', name: 'Test', tableWidth: 48, tableHeight: 48,
      terrain: [
        { id: 't1', kind: 'building', x: 10, y: 10, w: 4, h: 4 },
        { id: 't1', kind: 'cover', x: 20, y: 20, w: 2, h: 2 },
      ],
    };
    const result = validateMap(map);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('Duplicate')));
  });

  test('validateAllMaps validates every map', () => {
    const results = validateAllMaps();
    assert.equal(results.length, Object.keys(MAP_LIBRARY).length);
    for (const r of results) {
      assert.ok(r.valid, `Map ${r.id} failed validation: ${r.errors.join(', ')}`);
    }
  });

  test('terrainOverlaps detects overlap', () => {
    const a = { x: 10, y: 10, w: 5, h: 5 };
    const b = { x: 12, y: 12, w: 5, h: 5 };
    assert.equal(terrainOverlaps(a, b), true);
  });

  test('terrainOverlaps returns false for non-overlapping', () => {
    const a = { x: 10, y: 10, w: 5, h: 5 };
    const b = { x: 20, y: 20, w: 5, h: 5 };
    assert.equal(terrainOverlaps(a, b), false);
  });

  test('terrainOverlaps respects padding', () => {
    const a = { x: 10, y: 10, w: 5, h: 5 };
    const b = { x: 13, y: 10, w: 5, h: 5 };
    assert.equal(terrainOverlaps(a, b, 0), true);
    assert.equal(terrainOverlaps(a, b, 3), false);
  });
});

describe('N7. Map Serialization', () => {
  test('serializeMapDef preserves map data', () => {
    const map = getMap('sky_forest');
    const ser = serializeMapDef(map);
    assert.equal(ser.id, map.id);
    assert.equal(ser.name, map.name);
    assert.equal(ser.tableWidth, map.tableWidth);
    assert.equal(ser.terrain.length, map.terrain.length);
  });

  test('deserializeMapDef restores map data', () => {
    const map = getMap('urban_clash');
    const ser = serializeMapDef(map);
    const deser = deserializeMapDef(ser);
    assert.equal(deser.id, map.id);
    assert.equal(deser.name, map.name);
    assert.equal(deser.terrain.length, map.terrain.length);
  });

  test('deserializeMapDef handles null', () => {
    assert.equal(deserializeMapDef(null), null);
  });

  test('exportMap produces JSON string', () => {
    const map = getMap('open_field');
    const json = exportMap(map);
    assert.ok(typeof json === 'string');
    const parsed = JSON.parse(json);
    assert.equal(parsed.id, 'open_field');
  });

  test('importMap parses JSON string', () => {
    const map = getMap('coastal_assault');
    const json = exportMap(map);
    const imported = importMap(json);
    assert.equal(imported.id, 'coastal_assault');
  });

  test('createCustomMap creates map with defaults', () => {
    const map = createCustomMap({ name: 'My Map' });
    assert.ok(map.id);
    assert.equal(map.name, 'My Map');
    assert.equal(map.tableWidth, 48);
    assert.equal(map.surface, TERRAIN_SURFACE.GREY);
  });

  test('createCustomMap accepts custom terrain', () => {
    const terrain = [{ id: 't1', kind: 'building', x: 10, y: 10, w: 4, h: 4, height: 2 }];
    const map = createCustomMap({ name: 'Custom', terrain });
    assert.equal(map.terrain.length, 1);
    assert.equal(map.terrain[0].id, 't1');
  });

  test('custom map validates', () => {
    const map = createCustomMap({
      name: 'Valid Custom',
      surface: TERRAIN_SURFACE.GREEN,
      tableWidth: 48,
      tableHeight: 48,
      terrain: [{ id: 't1', kind: 'building', x: 10, y: 10, w: 4, h: 4, height: 2 }],
    });
    const result = validateMap(map);
    assert.equal(result.valid, true);
  });
});

describe('Mission Coverage', () => {
  test('every mission has at least one compatible map', () => {
    for (const scenarioId of Object.keys(MISSION_MAP_COMPAT)) {
      const maps = getMissionMaps(scenarioId);
      assert.ok(maps.length > 0, `${scenarioId} has no compatible maps`);
    }
  });

  test('every mission has objective definitions', () => {
    for (const scenarioId of Object.keys(MISSION_MAP_COMPAT)) {
      const obj = getMissionObjectives(scenarioId);
      assert.ok(obj, `${scenarioId} has no objective definition`);
    }
  });

  test('mission-to-objective and mission-to-map are aligned', () => {
    // Every mission in MISSION_MAP_COMPAT should also be in MISSION_OBJECTIVES
    const compatMissions = Object.keys(MISSION_MAP_COMPAT);
    const objectiveMissions = Object.keys(MISSION_OBJECTIVES);
    assert.deepEqual(compatMissions.sort(), objectiveMissions.sort());
  });

  test('map variety supports different mission types', () => {
    // Each mission type should have at least one map
    const urbanMissions = Object.entries(MISSION_MAP_COMPAT)
      .filter(([, c]) => c.type === MISSION_TYPE.URBAN);
    const forestMissions = Object.entries(MISSION_MAP_COMPAT)
      .filter(([, c]) => c.type === MISSION_TYPE.FOREST);
    const desertMissions = Object.entries(MISSION_MAP_COMPAT)
      .filter(([, c]) => c.type === MISSION_TYPE.DESERT);

    assert.ok(urbanMissions.length > 0);
    assert.ok(forestMissions.length > 0);
    assert.ok(desertMissions.length > 0);
  });
});
