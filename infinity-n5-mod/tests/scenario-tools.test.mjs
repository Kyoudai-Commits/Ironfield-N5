import test from 'node:test';
import assert from 'node:assert/strict';

import {
  // D1 Deployment
  DEPLOYMENT_TIERS,
  DEPLOYMENT_VARIANTS,
  parseDimension,
  getDeploymentTier,
  generateDeploymentZones,
  generateSnapPoints,
  isInZone,
  getZoneForTeam,
  isValidDeployment,

  // D2 Scenario
  SCENARIOS,
  BATTLEGROUND_OBJECTIVES,
  UPLINK_CENTER_OBJECTIVES,
  TACTICAL_ELEMENTS,
  listScenarios,
  getScenario,
  getScenarioObjectives,
  placeTacticalElements,
  createScenarioSetup,

  // D3 Map save/load
  saveMap,
  loadMap,
  serializeMap,
  parseMap,

  // D4 Scoring
  SCORING,
  calculateObjectivePoints,
  calculateVictoryPoints,
  determineResult,
  calculateTournamentPoints,
  scoreMatch,

  // Premade maps
  PREMAKED_MAPS,
  getPremadeMap,
  listPremadeMaps,
  generateTableLayout,
} from '../src/rules/scenario-tools.js';

// --- Test fixtures ---

function makeUnit(overrides = {}) {
  return {
    id: 'u1',
    name: 'Test Unit',
    team: 0,
    x: 10,
    y: 10,
    z: 0,
    facing: 0,
    hp: 1,
    states: [],
    points: 10,
    swc: '0',
    ...overrides,
  };
}

// ============================================================================
// D1. Deployment Zones
// ============================================================================

test('deployment: DEPLOYMENT_TIERS covers all official army-point tiers', () => {
  assert.equal(DEPLOYMENT_TIERS.length, 6);
  assert.equal(DEPLOYMENT_TIERS[0].armyPoints, 150);
  assert.equal(DEPLOYMENT_TIERS[0].swc, 3);
  assert.equal(DEPLOYMENT_TIERS[3].armyPoints, 300);
  assert.equal(DEPLOYMENT_TIERS[3].swc, 6);
  assert.equal(DEPLOYMENT_TIERS[5].armyPoints, 400);
  assert.equal(DEPLOYMENT_TIERS[5].swc, 8);
});

test('deployment: parseDimension extracts width and height', () => {
  const d = parseDimension('12 in x 48 in');
  assert.equal(d.width, 12);
  assert.equal(d.height, 48);

  const d2 = parseDimension('8 in x 24 in');
  assert.equal(d2.width, 8);
  assert.equal(d2.height, 24);
});

test('deployment: parseDimension handles cm variants', () => {
  const d = parseDimension('12 in x 32 cm');
  assert.equal(d.width, 12);
  assert.equal(d.height, 32);
});

test('deployment: parseDimension handles empty string', () => {
  const d = parseDimension('');
  assert.equal(d.width, 0);
  assert.equal(d.height, 0);
});

test('deployment: getDeploymentTier returns correct tier', () => {
  assert.equal(getDeploymentTier(150).armyPoints, 150);
  assert.equal(getDeploymentTier(200).armyPoints, 200);
  assert.equal(getDeploymentTier(250).armyPoints, 250);
  assert.equal(getDeploymentTier(300).armyPoints, 300);
  assert.equal(getDeploymentTier(350).armyPoints, 350);
  assert.equal(getDeploymentTier(400).armyPoints, 400);
  // Above 400 returns the 400 tier
  assert.equal(getDeploymentTier(500).armyPoints, 400);
  // Below 150 returns null
  assert.equal(getDeploymentTier(100), null);
});

test('deployment: generateDeploymentZones creates south and north zones', () => {
  const result = generateDeploymentZones(300);
  assert.equal(result.tableWidth, 48);
  assert.equal(result.tableHeight, 48);
  assert.equal(result.swc, 6);
  assert.equal(result.zones.length, 2);

  const south = result.zones.find(z => z.team === 0);
  const north = result.zones.find(z => z.team === 1);

  // South zone at bottom, north zone at top
  // Zone is "12 in x 48 in" = 12 deep, 48 wide
  assert.ok(south.y > north.y);
  assert.equal(south.w, 48);
  assert.equal(south.h, 12);
  assert.equal(north.w, 48);
  assert.equal(north.h, 12);
});

test('deployment: generateDeploymentZones for 150pt tier', () => {
  const result = generateDeploymentZones(150);
  assert.equal(result.tableWidth, 24);
  assert.equal(result.tableHeight, 32);
  assert.equal(result.swc, 3);
  // Zone is "8 in x 24 in" = 8 deep, 24 wide
  assert.equal(result.zones[0].w, 24);
  assert.equal(result.zones[0].h, 8);
});

test('deployment: generateDeploymentZones with battleground variant', () => {
  const result = generateDeploymentZones(300, { variant: 'battleground' });
  // Battleground 300+ uses 12 in deep x 48 in wide
  assert.equal(result.zones[0].w, 48);
  assert.equal(result.zones[0].h, 12);
});

test('deployment: generateDeploymentZones with uplink_center variant', () => {
  const result = generateDeploymentZones(300, { variant: 'uplink_center' });
  // Uplink Center 300+ uses 16 in deep x 48 in wide
  assert.equal(result.zones[0].w, 48);
  assert.equal(result.zones[0].h, 16);
});

test('deployment: generateSnapPoints creates grid within zone', () => {
  const zone = { x: 0, y: 0, w: 4, h: 4 };
  const points = generateSnapPoints(zone, 2);
  assert.ok(points.length > 0);
  // All points should be within the zone
  for (const p of points) {
    assert.ok(p.x >= zone.x && p.x <= zone.x + zone.w);
    assert.ok(p.y >= zone.y && p.y <= zone.y + zone.h);
  }
});

test('deployment: isInZone checks point containment', () => {
  const zone = { x: 0, y: 0, w: 10, h: 10 };
  assert.equal(isInZone(5, 5, zone), true);
  assert.equal(isInZone(-1, 5, zone), false);
  assert.equal(isInZone(5, 15, zone), false);
});

test('deployment: getZoneForTeam returns correct zone', () => {
  const zones = generateDeploymentZones(300).zones;
  assert.ok(getZoneForTeam(zones, 0));
  assert.ok(getZoneForTeam(zones, 1));
  assert.equal(getZoneForTeam(zones, 2), null);
});

test('deployment: isValidDeployment checks team zone', () => {
  const zones = generateDeploymentZones(300).zones;
  const south = getZoneForTeam(zones, 0);
  // Point in south zone: valid for team 0, invalid for team 1
  assert.equal(isValidDeployment(south.x + 5, south.y + 5, zones, 0), true);
  assert.equal(isValidDeployment(south.x + 5, south.y + 5, zones, 1), false);
  // Point in north zone: valid for team 1
  const north = getZoneForTeam(zones, 1);
  assert.equal(isValidDeployment(north.x + 5, north.y + 5, zones, 1), true);
});

// ============================================================================
// D2. Scenario Generator
// ============================================================================

test('scenario: SCENARIOS contains all 19 Resilience Operations + 1 Direct Action', () => {
  assert.equal(SCENARIOS.length, 20);
  const resilience = SCENARIOS.filter(s => s.type === 'resilience');
  assert.equal(resilience.length, 19);
  const direct = SCENARIOS.filter(s => s.type === 'direct_action');
  assert.equal(direct.length, 1);
  assert.equal(direct[0].id, 'annihilation');
});

test('scenario: all scenario IDs are unique', () => {
  const ids = SCENARIOS.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('scenario: listScenarios filters by type', () => {
  assert.equal(listScenarios('resilience').length, 19);
  assert.equal(listScenarios('direct_action').length, 1);
  assert.equal(listScenarios().length, 20);
});

test('scenario: getScenario returns correct scenario', () => {
  const s = getScenario('hardlock');
  assert.equal(s.name, 'Hardlock');
  assert.equal(s.type, 'resilience');
  assert.equal(getScenario('nonexistent'), null);
});

test('scenario: getScenarioObjectives for battleground', () => {
  const obj = getScenarioObjectives('battleground');
  assert.equal(obj.dominate_central_sector, 3);
  assert.equal(obj.dominate_farthest_sector, 4);
  assert.equal(obj.kill_enemy_key_ops, 2);
});

test('scenario: getScenarioObjectives for uplink-center', () => {
  const obj = getScenarioObjectives('uplink-center');
  assert.equal(obj.activated_communication_antenna, 2);
  assert.equal(obj.control_tech_coffin, 3);
  assert.equal(obj.active_lieutenant, 1);
});

test('scenario: getScenarioObjectives returns null for annihilation', () => {
  assert.equal(getScenarioObjectives('annihilation'), null);
  assert.equal(getScenarioObjectives('hardlock'), null);
});

test('scenario: BATTLEGROUND_OBJECTIVES matches ITS values', () => {
  assert.equal(BATTLEGROUND_OBJECTIVES.dominate_nearest_sector, 1);
  assert.equal(BATTLEGROUND_OBJECTIVES.dominate_central_sector, 3);
  assert.equal(BATTLEGROUND_OBJECTIVES.dominate_farthest_sector, 4);
  assert.equal(BATTLEGROUND_OBJECTIVES.kill_enemy_key_ops, 2);
  assert.equal(BATTLEGROUND_OBJECTIVES.threaten_enemy_key_ops, 1);
});

test('scenario: UPLINK_CENTER_OBJECTIVES matches ITS values', () => {
  assert.equal(UPLINK_CENTER_OBJECTIVES.activated_communication_antenna, 2);
  assert.equal(UPLINK_CENTER_OBJECTIVES.controlled_communication_antenna, 1);
  assert.equal(UPLINK_CENTER_OBJECTIVES.control_tech_coffin, 3);
  assert.equal(UPLINK_CENTER_OBJECTIVES.active_lieutenant, 1);
});

test('scenario: TACTICAL_ELEMENTS documents all element types', () => {
  assert.ok(TACTICAL_ELEMENTS.beacons);
  assert.ok(TACTICAL_ELEMENTS.communication_antennas);
  assert.ok(TACTICAL_ELEMENTS.tech_coffin);
  assert.ok(TACTICAL_ELEMENTS.consoles);
});

test('scenario: placeTacticalElements places all standard elements', () => {
  const elements = placeTacticalElements(48, 48);
  // 2 antennas + 1 tech coffin + 4 consoles = 7
  assert.equal(elements.length, 7);

  const antennas = elements.filter(e => e.type === 'communication_antenna');
  assert.equal(antennas.length, 2);

  const coffin = elements.filter(e => e.type === 'tech_coffin');
  assert.equal(coffin.length, 1);

  const consoles = elements.filter(e => e.type === 'console');
  assert.equal(consoles.length, 4);

  // Tech coffin should be at center
  assert.equal(coffin[0].x, 24);
  assert.equal(coffin[0].y, 24);
});

test('scenario: createScenarioSetup combines all components', () => {
  const setup = createScenarioSetup('battleground', 300);
  assert.equal(setup.scenario.id, 'battleground');
  assert.ok(setup.deployment.zones.length === 2);
  assert.ok(setup.elements.length > 0);
  assert.ok(setup.objectives);
});

test('scenario: createScenarioSetup for annihilation has no objectives', () => {
  const setup = createScenarioSetup('annihilation', 300);
  assert.equal(setup.scenario.id, 'annihilation');
  assert.equal(setup.objectives, null);
});

test('scenario: createScenarioSetup throws for unknown scenario', () => {
  assert.throws(() => createScenarioSetup('nonexistent', 300), /Unknown scenario/);
});

// ============================================================================
// D3. Map Save / Load
// ============================================================================

test('map: saveMap and loadMap round-trip', () => {
  const layout = {
    tableWidth: 48,
    tableHeight: 48,
    surface: 'green',
    grid: true,
    scenarioId: 'hardlock',
    terrain: [{ id: 't1', kind: 'cover', x: 10, y: 10, w: 3, h: 3 }],
    units: [makeUnit({ team: 0 })],
    markers: [{ id: 'm1', type: 'objective', x: 24, y: 24 }],
  };

  const saved = saveMap(layout);
  assert.equal(saved.version, '1.0');
  assert.ok(saved.savedAt);
  assert.equal(saved.scenarioId, 'hardlock');

  const loaded = loadMap(saved);
  assert.equal(loaded.tableWidth, 48);
  assert.equal(loaded.scenarioId, 'hardlock');
  assert.equal(loaded.terrain.length, 1);
  assert.equal(loaded.units.length, 1);
  assert.equal(loaded.markers.length, 1);
});

test('map: serializeMap and parseMap round-trip', () => {
  const layout = {
    tableWidth: 48,
    tableHeight: 48,
    terrain: [],
    units: [],
    markers: [],
  };
  const json = serializeMap(layout);
  assert.ok(typeof json === 'string');
  const parsed = parseMap(json);
  assert.equal(parsed.tableWidth, 48);
});

test('map: loadMap rejects wrong version', () => {
  assert.throws(() => loadMap({ version: '2.0' }), /version/);
});

test('map: saveMap preserves unit states', () => {
  const layout = {
    tableWidth: 48,
    tableHeight: 48,
    units: [makeUnit({ states: ['prone', 'stunned'] })],
    terrain: [],
    markers: [],
  };
  const loaded = loadMap(saveMap(layout));
  assert.deepEqual(loaded.units[0].states, ['prone', 'stunned']);
});

// ============================================================================
// D4. Scoring Engine
// ============================================================================

test('scoring: SCORING values match ITS', () => {
  assert.equal(SCORING.victory, 4);
  assert.equal(SCORING.tie, 2);
  assert.equal(SCORING.defeat, 0);
  assert.equal(SCORING.offensiveBonus, 1);
  assert.equal(SCORING.defensiveBonus, 1);
});

test('scoring: calculateObjectivePoints sums controlled objectives', () => {
  const achievements = [
    { objective: 'dominate_central_sector', controlled: true },
    { objective: 'dominate_farthest_sector', controlled: true },
    { objective: 'kill_enemy_key_ops', controlled: false },
  ];
  const pts = calculateObjectivePoints('battleground', achievements);
  assert.equal(pts, 3 + 4); // 7
});

test('scoring: calculateObjectivePoints returns 0 for no objectives', () => {
  const pts = calculateObjectivePoints('annihilation', []);
  assert.equal(pts, 0);
});

test('scoring: calculateVictoryPoints sums surviving unit points', () => {
  const units = [
    makeUnit({ points: 10, hp: 1 }),
    makeUnit({ points: 15, hp: 1 }),
    makeUnit({ points: 20, hp: 0 }), // dead
    makeUnit({ points: 5, offTable: true }), // off table
  ];
  const pts = calculateVictoryPoints(units);
  assert.equal(pts, 25); // 10 + 15
});

test('scoring: determineResult from objective points', () => {
  assert.equal(determineResult(10, 5), 'victory');
  assert.equal(determineResult(5, 10), 'defeat');
  assert.equal(determineResult(7, 7), 'tie');
});

test('scoring: calculateTournamentPoints for victory', () => {
  const tp = calculateTournamentPoints('victory', 6, 3);
  assert.equal(tp.tournamentPoints, 5); // 4 + 1 offensive
  assert.equal(tp.offensiveBonus, true);
  assert.equal(tp.defensiveBonus, false);
});

test('scoring: calculateTournamentPoints for defeat with defensive bonus', () => {
  const tp = calculateTournamentPoints('defeat', 4, 5);
  assert.equal(tp.tournamentPoints, 1); // 0 + 1 defensive
  assert.equal(tp.offensiveBonus, false);
  assert.equal(tp.defensiveBonus, true);
});

test('scoring: calculateTournamentPoints for defeat without bonus', () => {
  const tp = calculateTournamentPoints('defeat', 1, 8);
  assert.equal(tp.tournamentPoints, 0);
  assert.equal(tp.offensiveBonus, false);
  assert.equal(tp.defensiveBonus, false);
});

test('scoring: calculateTournamentPoints for tie', () => {
  const tp = calculateTournamentPoints('tie', 3, 3);
  assert.equal(tp.tournamentPoints, 2);
  assert.equal(tp.offensiveBonus, false);
  assert.equal(tp.defensiveBonus, false);
});

test('scoring: calculateTournamentPoints offensive bonus at exactly 5', () => {
  const tp = calculateTournamentPoints('victory', 5, 2);
  assert.equal(tp.tournamentPoints, 5); // 4 + 1
  assert.equal(tp.offensiveBonus, true);
});

test('scoring: scoreMatch produces full summary for both teams', () => {
  const teamAUnits = [makeUnit({ team: 0, points: 20, hp: 1 })];
  const teamBUnits = [makeUnit({ team: 1, points: 15, hp: 1 })];
  const summary = scoreMatch({
    teamAPts: 7,
    teamBPts: 3,
    teamAUnits,
    teamBUnits,
  });

  assert.equal(summary.teamA.result, 'victory');
  assert.equal(summary.teamA.objectivePoints, 7);
  assert.equal(summary.teamA.victoryPoints, 20);
  assert.equal(summary.teamA.tournamentPoints, 5); // 4 + 1 offensive

  assert.equal(summary.teamB.result, 'defeat');
  assert.equal(summary.teamB.objectivePoints, 3);
  assert.equal(summary.teamB.victoryPoints, 15);
});

// ============================================================================
// Premade Maps
// ============================================================================

test('premade: PREMAKED_MAPS has three standard maps', () => {
  assert.equal(Object.keys(PREMAKED_MAPS).length, 3);
  assert.ok(PREMAKED_MAPS.sky_forest);
  assert.ok(PREMAKED_MAPS.urban_clash);
  assert.ok(PREMAKED_MAPS.open_field);
});

test('premade: getPremadeMap returns correct map', () => {
  const map = getPremadeMap('sky_forest');
  assert.equal(map.name, 'Sky Forest');
  assert.equal(map.surface, 'green');
  assert.equal(map.tableWidth, 48);
  assert.equal(getPremadeMap('nonexistent'), null);
});

test('premade: listPremadeMaps returns summary', () => {
  const maps = listPremadeMaps();
  assert.equal(maps.length, 3);
  for (const m of maps) {
    assert.ok(m.name);
    assert.ok(m.surface);
    assert.ok(m.terrainCount >= 0);
  }
});

test('premade: generateTableLayout combines scenario and map', () => {
  const layout = generateTableLayout('battleground', 300, 'sky_forest');
  assert.equal(layout.scenario.id, 'battleground');
  assert.equal(layout.surface, 'green');
  assert.equal(layout.tableWidth, 48);
  assert.ok(layout.deployment.zones.length === 2);
  assert.ok(layout.elements.length > 0);
  assert.ok(layout.terrain.length > 0);
});

test('premade: generateTableLayout falls back to sky_forest for unknown map', () => {
  const layout = generateTableLayout('hardlock', 300, 'nonexistent');
  assert.equal(layout.surface, 'green');
  assert.equal(layout.tableWidth, 48);
});
