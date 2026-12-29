// Scenario and Deployment Tools — Phase D (P0/P1)
//
// Ironfield controller layer for scenario selection, deployment zone
// management, map save/load, and objective scoring. Consumes the
// authoritative ITS Season 18 data files:
//   data/deployment.json  — deployment table sizes by army points
//   data/scenarios.json   — 19 Resilience Operations + Direct Action
//   data/scoring.json     — tournament scoring (Objective/Victory/Tournament Points)
//   data/terrain.json     — table surface and terrain type definitions
//   data/extras.json      — battle conditions and extras
//
// Tools:
//   D1. Deployment   — zone generation, snap points, army-point tiers
//   D2. Scenario     — mission selection, objective placement, tactical elements
//   D3. Map save/load — serialize/deserialize table layouts
//   D4. Scoring      — objective points, victory points, tournament points

// ============================================================================
// D1. Deployment Zones
// ============================================================================

/**
 * Default deployment table tiers from data/deployment.json.
 * Each tier maps army points to table size and deployment zone.
 */
export const DEPLOYMENT_TIERS = [
  { armyPoints: 150, swc: 3, tableSize: '24 in x 32 in', deploymentZone: '8 in x 24 in' },
  { armyPoints: 200, swc: 4, tableSize: '32 in x 48 in', deploymentZone: '12 in x 32 in' },
  { armyPoints: 250, swc: 5, tableSize: '32 in x 48 in', deploymentZone: '12 in x 32 in' },
  { armyPoints: 300, swc: 6, tableSize: '48 in x 48 in', deploymentZone: '12 in x 48 in' },
  { armyPoints: 350, swc: 7, tableSize: '48 in x 48 in', deploymentZone: '12 in x 48 in' },
  { armyPoints: 400, swc: 8, tableSize: '48 in x 48 in', deploymentZone: '12 in x 48 in' },
];

/**
 * Scenario-specific deployment zone variants (Battleground, Uplink Center).
 */
export const DEPLOYMENT_VARIANTS = {
  battleground: {
    '150': '8 in x 32 cm',
    '200_plus': '12 in x 32 in (200/250), 12 in x 48 in (300-400)',
  },
  uplink_center: {
    '150': '12 in x 32 cm',
    '200_plus': '16 in x 32 in (200/250), 16 in x 48 in (300-400)',
  },
};

/**
 * Parse a dimension string like "12 in x 48 in" into pixel/inch numbers.
 * @param {string} dim - e.g. "12 in x 48 in"
 * @returns {{width: number, height: number}}
 */
export function parseDimension(dim) {
  if (!dim) return { width: 0, height: 0 };
  const match = dim.match(/(\d+(?:\.\d+)?)\s*in\s*[x×]\s*(\d+(?:\.\d+)?)\s*in/i);
  if (match) {
    return { width: parseFloat(match[1]), height: parseFloat(match[2]) };
  }
  // Try cm variant
  const cmMatch = dim.match(/(\d+(?:\.\d+)?)\s*(?:in|cm)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:in|cm)/i);
  if (cmMatch) {
    return { width: parseFloat(cmMatch[1]), height: parseFloat(cmMatch[2]) };
  }
  return { width: 0, height: 0 };
}

/**
 * Get the deployment tier for a given army point value.
 * Returns the highest tier whose armyPoints is ≤ the given value.
 *
 * @param {number} armyPoints
 * @returns {object|null} the matching tier
 */
export function getDeploymentTier(armyPoints) {
  let tier = null;
  for (const t of DEPLOYMENT_TIERS) {
    if (armyPoints >= t.armyPoints) tier = t;
  }
  return tier;
}

/**
 * Generate deployment zone rectangles for a given army points value.
 * Creates two zones (south and north) on a table of the appropriate size.
 *
 * Zone dimensions are "depth x width": the first number is how far the
 * zone extends from the table edge (depth), the second is how far it
 * runs along the edge (width).
 *
 * @param {number} armyPoints
 * @param {object} [options]
 * @param {string} [options.variant] - 'battleground' or 'uplink_center' for scenario-specific zones
 * @returns {{tableWidth: number, tableHeight: number, zones: Array<{team: number, x: number, y: number, w: number, h: number}>, swc: number}}
 */
export function generateDeploymentZones(armyPoints, options = {}) {
  const tier = getDeploymentTier(armyPoints);
  if (!tier) {
    return { tableWidth: 0, tableHeight: 0, zones: [], swc: 0 };
  }

  const table = parseDimension(tier.tableSize);

  // Parse zone dimensions: "depth x width" → depth is first, width is second
  let zoneParsed = parseDimension(tier.deploymentZone);
  let zoneDepth = zoneParsed.width;
  let zoneWidth = zoneParsed.height;

  // Apply scenario variant if specified
  if (options.variant && DEPLOYMENT_VARIANTS[options.variant]) {
    const variant = DEPLOYMENT_VARIANTS[options.variant];
    // Pick the correct dimension string based on army points
    let variantDimStr;
    if (armyPoints <= 150) {
      variantDimStr = variant['150'];
    } else if (armyPoints <= 250) {
      // 200/250 tier: extract the first dimension from the compound string
      variantDimStr = variant['200_plus'].split(',')[0].trim();
    } else {
      // 300-400 tier: extract the second dimension
      variantDimStr = variant['200_plus'].split(',')[1].trim();
    }
    const variantParsed = parseDimension(variantDimStr);
    if (variantParsed.width > 0) {
      zoneDepth = variantParsed.width;
      zoneWidth = variantParsed.height;
    }
  }

  // Place south zone (team 0) at the bottom, north zone (team 1) at the top
  // Zone width runs along the edge, depth extends inward from the edge
  const zones = [
    {
      team: 0,
      x: (table.width - zoneWidth) / 2,
      y: table.height - zoneDepth,
      w: zoneWidth,
      h: zoneDepth,
    },
    {
      team: 1,
      x: (table.width - zoneWidth) / 2,
      y: 0,
      w: zoneWidth,
      h: zoneDepth,
    },
  ];

  return {
    tableWidth: table.width,
    tableHeight: table.height,
    zones,
    swc: tier.swc,
  };
}

/**
 * Generate snap points within a deployment zone for piece placement.
 * Snap points are arranged in a grid within the zone, spaced at the
 * minimum piece spacing (2 inches, matching the Infinity b2b rule).
 *
 * @param {{x:number,y:number,w:number,h:number}} zone
 * @param {number} [spacing=2] - snap point spacing in inches
 * @returns {Array<{x:number,y:number}>}
 */
export function generateSnapPoints(zone, spacing = 2) {
  const points = [];
  const pad = spacing / 2;
  for (let x = zone.x + pad; x <= zone.x + zone.w - pad; x += spacing) {
    for (let y = zone.y + pad; y <= zone.y + zone.h - pad; y += spacing) {
      points.push({ x, y });
    }
  }
  return points;
}

/**
 * Check if a position is inside a deployment zone.
 * @param {number} x
 * @param {number} y
 * @param {{x:number,y:number,w:number,h:number}} zone
 * @returns {boolean}
 */
export function isInZone(x, y, zone) {
  return x >= zone.x && x <= zone.x + zone.w &&
    y >= zone.y && y <= zone.y + zone.h;
}

/**
 * Get the deployment zone for a team from a zones array.
 * @param {Array} zones
 * @param {number} team - 0 or 1
 * @returns {object|null}
 */
export function getZoneForTeam(zones, team) {
  return zones.find(z => z.team === team) || null;
}

/**
 * Check if a unit position is valid for deployment in a team's zone.
 * @param {number} x
 * @param {number} y
 * @param {Array} zones
 * @param {number} team
 * @returns {boolean}
 */
export function isValidDeployment(x, y, zones, team) {
  const zone = getZoneForTeam(zones, team);
  if (!zone) return false;
  return isInZone(x, y, zone);
}

// ============================================================================
// D2. Scenario Generator
// ============================================================================

/**
 * All 19 Resilience Operations + 1 Direct Action scenario.
 * Source: data/scenarios.json (ITS Season 18: Overheat).
 */
export const SCENARIOS = [
  // Resilience Operations (19)
  { id: 'hardlock', name: 'Hardlock', type: 'resilience', page: 49 },
  { id: 'corporate-appropriation', name: 'Corporate Appropriation', type: 'resilience', page: 54 },
  { id: 'b-pong', name: 'B-Pong', type: 'resilience', page: 61 },
  { id: 'crossing-lines', name: 'Crossing Lines', type: 'resilience', page: 66 },
  { id: 'data-harvest', name: 'Data-Harvest', type: 'resilience', page: 70 },
  { id: 'double-bind', name: 'Double Bind', type: 'resilience', page: 75 },
  { id: 'the-dig', name: 'The Dig', type: 'resilience', page: 81 },
  { id: 'outbreak', name: 'Outbreak', type: 'resilience', page: 86 },
  { id: 'evacuation', name: 'Evacuation', type: 'resilience', page: 91 },
  { id: 'akial-interference', name: 'Akial Interference', type: 'resilience', page: 96 },
  { id: 'critical-intervention', name: 'Critical Intervention', type: 'resilience', page: 102 },
  { id: 'neutralization', name: 'Neutralization', type: 'resilience', page: 111 },
  { id: 'provisioning', name: 'Provisioning', type: 'resilience', page: 116 },
  { id: 'last-launch', name: 'Last Launch', type: 'resilience', page: 122 },
  { id: 'area-of-interest', name: 'Area of Interest', type: 'resilience', page: 128 },
  { id: 'battleground', name: 'Battleground', type: 'resilience', page: 133 },
  { id: 'cutthroat', name: 'Cutthroat', type: 'resilience', page: 137 },
  { id: 'superiority', name: 'Superiority', type: 'resilience', page: 141 },
  { id: 'uplink-center', name: 'Uplink Center', type: 'resilience', page: 147 },
  // Direct Action (1)
  { id: 'annihilation', name: 'Annihilation', type: 'direct_action', page: 0 },
];

/**
 * Battleground objective point values (from data/scenarios.json, p.133).
 */
export const BATTLEGROUND_OBJECTIVES = {
  dominate_nearest_sector: 1,
  dominate_central_sector: 3,
  dominate_farthest_sector: 4,
  kill_enemy_key_ops: 2,
  threaten_enemy_key_ops: 1,
};

/**
 * Uplink Center objective point values (from data/scenarios.json, p.147).
 */
export const UPLINK_CENTER_OBJECTIVES = {
  activated_communication_antenna: 2,
  controlled_communication_antenna: 1,
  control_tech_coffin: 3,
  active_lieutenant: 1,
};

/**
 * Get all available scenarios.
 * @param {string} [type] - 'resilience', 'direct_action', or undefined for all
 * @returns {Array<object>}
 */
export function listScenarios(type) {
  if (!type) return [...SCENARIOS];
  return SCENARIOS.filter(s => s.type === type);
}

/**
 * Get a specific scenario by ID.
 * @param {string} id
 * @returns {object|null}
 */
export function getScenario(id) {
  return SCENARIOS.find(s => s.id === id) || null;
}

/**
 * Get objective point values for a scenario.
 * Returns the appropriate objective set based on scenario type.
 *
 * @param {string} scenarioId
 * @returns {object|null}
 */
export function getScenarioObjectives(scenarioId) {
  if (scenarioId === 'battleground') return { ...BATTLEGROUND_OBJECTIVES };
  if (scenarioId === 'uplink-center') return { ...UPLINK_CENTER_OBJECTIVES };
  // Default: Annihilation has no objective points (kill-based)
  return null;
}

/**
 * Tactical elements placed on the table per scenario.
 * From data/scenarios.json tactical_elements section.
 */
export const TACTICAL_ELEMENTS = {
  beacons: 'Tactical Elements are equipment/weaponry/individuals/systems troopers interact with.',
  communication_antennas: '2 Communication Antennas on the central line, placed per army-point tier (4/8/12 in from table edges).',
  tech_coffin: '1 Tech-Coffin placed in the center of the table.',
  consoles: '4 Consoles, one at the center of each Quadrant.',
};

/**
 * Generate tactical element placement positions for a scenario.
 * Places the standard Resilience Operations elements on the table.
 *
 * @param {number} tableWidth - table width in inches
 * @param {number} tableHeight - table height in inches
 * @returns {Array<{id: string, type: string, x: number, y: number}>}
 */
export function placeTacticalElements(tableWidth, tableHeight) {
  const elements = [];
  const cx = tableWidth / 2;
  const cy = tableHeight / 2;

  // 2 Communication Antennas on the central line
  // Placed at 4/8/12 inches from table edges based on tier
  // Default: mid-tier (8 inches from each edge)
  const antOffset = Math.min(12, Math.max(4, Math.floor(tableWidth / 6)));
  elements.push({ id: 'antenna-south', type: 'communication_antenna', x: cx, y: antOffset });
  elements.push({ id: 'antenna-north', type: 'communication_antenna', x: cx, y: tableHeight - antOffset });

  // 1 Tech-Coffin in the center
  elements.push({ id: 'tech-coffin', type: 'tech_coffin', x: cx, y: cy });

  // 4 Consoles at quadrant centers
  const qw = tableWidth / 2;
  const qh = tableHeight / 2;
  elements.push({ id: 'console-ne', type: 'console', x: qw, y: qh / 2 });
  elements.push({ id: 'console-nw', type: 'console', x: qw / 2, y: qh / 2 });
  elements.push({ id: 'console-se', type: 'console', x: qw * 1.5, y: qh * 1.5 });
  elements.push({ id: 'console-sw', type: 'console', x: qw / 2, y: qh * 1.5 });

  return elements;
}

/**
 * Create a scenario setup for a match.
 * Combines deployment zones, scenario info, and tactical elements.
 *
 * @param {string} scenarioId
 * @param {number} armyPoints
 * @returns {{scenario: object, deployment: object, elements: Array, objectives: object|null}}
 */
export function createScenarioSetup(scenarioId, armyPoints) {
  const scenario = getScenario(scenarioId);
  if (!scenario) throw new Error(`Unknown scenario: ${scenarioId}`);

  const variant = scenarioId === 'battleground' ? 'battleground' :
    scenarioId === 'uplink-center' ? 'uplink_center' : null;

  const deployment = generateDeploymentZones(armyPoints, { variant });
  const elements = placeTacticalElements(deployment.tableWidth, deployment.tableHeight);
  const objectives = getScenarioObjectives(scenarioId);

  return {
    scenario,
    deployment,
    elements,
    objectives,
  };
}

// ============================================================================
// D3. Map Save / Load
// ============================================================================

/**
 * Save a table layout to a serializable object.
 *
 * @param {object} layout - {tableWidth, tableHeight, terrain, units, markers, scenarioId}
 * @returns {object} serializable layout
 */
export function saveMap(layout) {
  return {
    version: '1.0',
    savedAt: new Date().toISOString(),
    tableWidth: layout.tableWidth,
    tableHeight: layout.tableHeight,
    surface: layout.surface || 'slate',
    grid: layout.grid !== false,
    scenarioId: layout.scenarioId || null,
    terrain: (layout.terrain || []).map(t => ({ ...t })),
    units: (layout.units || []).map(u => ({
      id: u.id,
      name: u.name,
      team: u.team,
      x: u.x,
      y: u.y,
      z: u.z || 0,
      facing: u.facing || 0,
      states: [...(u.states || [])],
      slug: u.slug,
      points: u.points,
      swc: u.swc,
    })),
    markers: (layout.markers || []).map(m => ({ ...m })),
  };
}

/**
 * Load a table layout from a serializable object.
 *
 * @param {object} data - from saveMap()
 * @returns {object} layout
 */
export function loadMap(data) {
  if (!data || data.version !== '1.0') {
    throw new Error('Invalid map file version');
  }
  return {
    tableWidth: data.tableWidth,
    tableHeight: data.tableHeight,
    surface: data.surface || 'slate',
    grid: data.grid !== false,
    scenarioId: data.scenarioId,
    terrain: data.terrain || [],
    units: data.units || [],
    markers: data.markers || [],
  };
}

/**
 * Serialize a map to JSON string.
 */
export function serializeMap(layout) {
  return JSON.stringify(saveMap(layout), null, 2);
}

/**
 * Deserialize a map from JSON string.
 */
export function parseMap(json) {
  return loadMap(JSON.parse(json));
}

// ============================================================================
// D4. Scoring Engine
// ============================================================================

/**
 * Tournament scoring values (from data/scoring.json).
 */
export const SCORING = {
  victory: 4,
  tie: 2,
  defeat: 0,
  offensiveBonus: 1,
  defensiveBonus: 1,
};

/**
 * Calculate objective points for a scenario.
 *
 * @param {string} scenarioId
 * @param {Array<{objective: string, controlled: boolean}>} achievements - which objectives were achieved
 * @returns {number} total objective points
 */
export function calculateObjectivePoints(scenarioId, achievements) {
  const objectives = getScenarioObjectives(scenarioId);
  if (!objectives) return 0;

  let total = 0;
  for (const ach of achievements) {
    if (ach.controlled && objectives[ach.objective] != null) {
      total += objectives[ach.objective];
    }
  }
  return total;
}

/**
 * Calculate victory points (surviving army points).
 *
 * @param {Array} units - surviving units
 * @returns {number} total surviving army points
 */
export function calculateVictoryPoints(units) {
  return units.filter(u => u.hp > 0 && !u.offTable).reduce((sum, u) => sum + (u.points || 0), 0);
}

/**
 * Determine the match result (victory/tie/defeat) from objective points.
 *
 * @param {number} teamAPoints
 * @param {number} teamBPoints
 * @returns {'victory'|'tie'|'defeat'} for team A
 */
export function determineResult(teamAPoints, teamBPoints) {
  if (teamAPoints > teamBPoints) return 'victory';
  if (teamAPoints < teamBPoints) return 'defeat';
  return 'tie';
}

/**
 * Calculate tournament points for a team.
 *
 * @param {string} result - 'victory', 'tie', or 'defeat'
 * @param {number} objectivePoints
 * @param {number} opponentObjectivePoints
 * @returns {{tournamentPoints: number, offensiveBonus: boolean, defensiveBonus: boolean}}
 */
export function calculateTournamentPoints(result, objectivePoints, opponentObjectivePoints) {
  let tp = 0;
  let offensiveBonus = false;
  let defensiveBonus = false;

  if (result === 'victory') tp = SCORING.victory;
  else if (result === 'tie') tp = SCORING.tie;
  else tp = SCORING.defeat;

  // Offensive bonus: earning 5+ objective points
  if (objectivePoints >= 5) {
    tp += SCORING.offensiveBonus;
    offensiveBonus = true;
  }

  // Defensive bonus: losing by 2 or fewer objective points
  if (result === 'defeat' && Math.abs(objectivePoints - opponentObjectivePoints) <= 2) {
    tp += SCORING.defensiveBonus;
    defensiveBonus = true;
  }

  return { tournamentPoints: tp, offensiveBonus, defensiveBonus };
}

/**
 * Full match scoring summary for both teams.
 *
 * @param {object} params
 * @param {number} params.teamAPts - team A objective points
 * @param {number} params.teamBPts - team B objective points
 * @param {Array} params.teamAUnits - team A surviving units
 * @param {Array} params.teamBUnits - team B surviving units
 * @returns {object} full scoring summary
 */
export function scoreMatch({ teamAPts, teamBPts, teamAUnits, teamBUnits }) {
  const resultA = determineResult(teamAPts, teamBPts);
  const resultB = resultA === 'victory' ? 'defeat' : resultA === 'defeat' ? 'victory' : 'tie';

  const tpA = calculateTournamentPoints(resultA, teamAPts, teamBPts);
  const tpB = calculateTournamentPoints(resultB, teamBPts, teamAPts);

  return {
    teamA: {
      result: resultA,
      objectivePoints: teamAPts,
      victoryPoints: calculateVictoryPoints(teamAUnits),
      tournamentPoints: tpA.tournamentPoints,
      offensiveBonus: tpA.offensiveBonus,
      defensiveBonus: tpA.defensiveBonus,
    },
    teamB: {
      result: resultB,
      objectivePoints: teamBPts,
      victoryPoints: calculateVictoryPoints(teamBUnits),
      tournamentPoints: tpB.tournamentPoints,
      offensiveBonus: tpB.offensiveBonus,
      defensiveBonus: tpB.defensiveBonus,
    },
  };
}

// ============================================================================
// Premade Maps (D4)
// ============================================================================

/**
 * Premade map definitions for common scenario layouts.
 * Each map defines terrain placement for a standard 48x48 table.
 */
export const PREMAKED_MAPS = {
  sky_forest: {
    name: 'Sky Forest',
    surface: 'green',
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    terrain: [
      // Central building cluster
      { id: 'bldg-1', kind: 'building', x: 18, y: 18, w: 6, h: 6, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 24, y: 24, w: 6, h: 6, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 30, y: 18, w: 6, h: 6, height: 2 },
      // Cover
      { id: 'cov-1', kind: 'cover', x: 12, y: 12, w: 3, h: 3, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 33, y: 33, w: 3, h: 3, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 15, y: 33, w: 3, h: 3, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 30, y: 12, w: 3, h: 3, height: 1 },
    ],
  },
  urban_clash: {
    name: 'Urban Clash',
    surface: 'grey',
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    terrain: [
      // Large building
      { id: 'bldg-1', kind: 'building', x: 16, y: 16, w: 16, h: 16, height: 3 },
      // Smaller buildings
      { id: 'bldg-2', kind: 'building', x: 8, y: 8, w: 6, h: 6, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 34, y: 8, w: 6, h: 6, height: 2 },
      { id: 'bldg-4', kind: 'building', x: 8, y: 34, w: 6, h: 6, height: 2 },
      { id: 'bldg-5', kind: 'building', x: 34, y: 34, w: 6, h: 6, height: 2 },
    ],
  },
  open_field: {
    name: 'Open Field',
    surface: 'brown',
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    terrain: [
      // Scattered cover
      { id: 'cov-1', kind: 'cover', x: 16, y: 16, w: 4, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 28, y: 20, w: 4, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 20, y: 32, w: 4, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 32, y: 34, w: 4, h: 2, height: 1 },
      // One building
      { id: 'bldg-1', kind: 'building', x: 22, y: 22, w: 4, h: 4, height: 2 },
    ],
  },
};

/**
 * Get a premade map by name.
 * @param {string} name
 * @returns {object|null}
 */
export function getPremadeMap(name) {
  return PREMAKED_MAPS[name] || null;
}

/**
 * List all premade maps.
 * @returns {Array<{name: string, surface: string, tableWidth: number}>}
 */
export function listPremadeMaps() {
  return Object.entries(PREMAKED_MAPS).map(([id, m]) => ({
    id,
    name: m.name,
    surface: m.surface,
    tableWidth: m.tableWidth,
    tableHeight: m.tableHeight,
    terrainCount: m.terrain.length,
  }));
}

/**
 * Generate a scenario table layout using a premade map.
 *
 * @param {string} scenarioId
 * @param {number} armyPoints
 * @param {string} [mapName='sky_forest']
 * @returns {object} complete setup
 */
export function generateTableLayout(scenarioId, armyPoints, mapName = 'sky_forest') {
  const setup = createScenarioSetup(scenarioId, armyPoints);
  const map = getPremadeMap(mapName) || PREMAKED_MAPS.sky_forest;

  return {
    scenario: setup.scenario,
    deployment: setup.deployment,
    elements: setup.elements,
    objectives: setup.objectives,
    terrain: map.terrain,
    surface: map.surface,
    grid: map.grid,
    tableWidth: map.tableWidth,
    tableHeight: map.tableHeight,
  };
}
