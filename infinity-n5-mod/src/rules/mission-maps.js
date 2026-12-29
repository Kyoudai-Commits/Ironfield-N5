// Mission Maps — Phase N (P1 parity)
//
// Ironfield controller layer for mission support and map variety. Ensures
// every supported mission has appropriate maps, terrain layouts, and
// objective placements. Each function is a pure controller: it consumes
// scenario/map data and produces setup configurations the widget layer
// renders.
//
// Tools implemented (Phase N):
//   N1. Map library          — expanded premade map library with terrain variety
//   N2. Mission-map matching — map compatibility per mission type
//   N3. Scenario objectives  — objective definitions for all 20 missions
//   N4. Terrain generators   — procedural terrain per terrain type and mission
//   N5. Mission setup        — complete mission setup with maps, zones, elements
//   N6. Map validation      — verify map dimensions and terrain are valid
//   N7. Map serialization    — save/load and export maps

// ============================================================================
// N1. Map Library
// ============================================================================

/**
 * Terrain type constants matching data/terrain.json.
 */
export const TERRAIN_SURFACE = {
  GREEN: 'green',     // Forest / grassland
  GREY: 'grey',       // Urban / concrete
  BROWN: 'brown',     // Desert / arid
  BLUE: 'blue',       // Aquatic / water
  DARK: 'dark',       // Zero-G / space
  WHITE: 'white',     // Snow / arctic
};

/**
 * Expanded premade map library.
 *
 * Each map defines terrain placement for a standard table size. Maps are
 * grouped by terrain type to provide variety for different mission types.
 * All maps use valid piece placements (no overlapping terrain) on a
 * 48x48 table unless noted otherwise.
 */
export const MAP_LIBRARY = {
  // ── Forest / Green terrain ──────────────────────────────────────────────
  sky_forest: {
    id: 'sky_forest',
    name: 'Sky Forest',
    surface: TERRAIN_SURFACE.GREEN,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Dense forest with central building cluster and scattered cover.',
    terrain: [
      { id: 'bldg-1', kind: 'building', x: 18, y: 18, w: 6, h: 6, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 24, y: 24, w: 6, h: 6, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 30, y: 18, w: 6, h: 6, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 12, y: 12, w: 3, h: 3, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 33, y: 33, w: 3, h: 3, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 15, y: 33, w: 3, h: 3, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 30, y: 12, w: 3, h: 3, height: 1 },
    ],
  },

  forest_sanctuary: {
    id: 'forest_sanctuary',
    name: 'Forest Sanctuary',
    surface: TERRAIN_SURFACE.GREEN,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Open forest with scattered ruins and heavy tree cover.',
    terrain: [
      { id: 'ruin-1', kind: 'building', x: 20, y: 16, w: 8, h: 4, height: 1 },
      { id: 'ruin-2', kind: 'building', x: 24, y: 30, w: 6, h: 6, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 10, y: 10, w: 4, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 34, y: 12, w: 4, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 8, y: 30, w: 4, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 36, y: 34, w: 4, h: 2, height: 1 },
      { id: 'cov-5', kind: 'cover', x: 18, y: 40, w: 4, h: 2, height: 1 },
      { id: 'cov-6', kind: 'cover', x: 28, y: 8, w: 4, h: 2, height: 1 },
    ],
  },

  jungle_outpost: {
    id: 'jungle_outpost',
    name: 'Jungle Outpost',
    surface: TERRAIN_SURFACE.GREEN,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Dense jungle with a fortified outpost and heavy cover.',
    terrain: [
      { id: 'outpost', kind: 'building', x: 20, y: 20, w: 10, h: 8, height: 2 },
      { id: 'bldg-1', kind: 'building', x: 8, y: 8, w: 5, h: 5, height: 1 },
      { id: 'bldg-2', kind: 'building', x: 35, y: 35, w: 5, h: 5, height: 1 },
      { id: 'cov-1', kind: 'cover', x: 14, y: 14, w: 3, h: 3, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 32, y: 14, w: 3, h: 3, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 14, y: 34, w: 3, h: 3, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 34, y: 32, w: 3, h: 3, height: 1 },
    ],
  },

  // ── Urban / Grey terrain ────────────────────────────────────────────────
  urban_clash: {
    id: 'urban_clash',
    name: 'Urban Clash',
    surface: TERRAIN_SURFACE.GREY,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Dense city block with large central building and corner structures.',
    terrain: [
      { id: 'bldg-1', kind: 'building', x: 16, y: 16, w: 16, h: 16, height: 3 },
      { id: 'bldg-2', kind: 'building', x: 8, y: 8, w: 6, h: 6, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 34, y: 8, w: 6, h: 6, height: 2 },
      { id: 'bldg-4', kind: 'building', x: 8, y: 34, w: 6, h: 6, height: 2 },
      { id: 'bldg-5', kind: 'building', x: 34, y: 34, w: 6, h: 6, height: 2 },
    ],
  },

  city_district: {
    id: 'city_district',
    name: 'City District',
    surface: TERRAIN_SURFACE.GREY,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Mid-density urban district with multiple buildings and avenues.',
    terrain: [
      { id: 'bldg-1', kind: 'building', x: 10, y: 10, w: 8, h: 6, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 22, y: 12, w: 6, h: 8, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 34, y: 10, w: 8, h: 6, height: 2 },
      { id: 'bldg-4', kind: 'building', x: 8, y: 28, w: 6, h: 8, height: 2 },
      { id: 'bldg-5', kind: 'building', x: 30, y: 28, w: 8, h: 8, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 18, y: 24, w: 4, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 28, y: 24, w: 4, h: 2, height: 1 },
    ],
  },

  warzone: {
    id: 'warzone',
    name: 'Warzone',
    surface: TERRAIN_SURFACE.GREY,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Heavily fortified warzone with large structures and rubble.',
    terrain: [
      { id: 'fort-1', kind: 'building', x: 14, y: 14, w: 12, h: 8, height: 2 },
      { id: 'fort-2', kind: 'building', x: 22, y: 26, w: 12, h: 8, height: 2 },
      { id: 'bldg-1', kind: 'building', x: 6, y: 6, w: 6, h: 6, height: 1 },
      { id: 'bldg-2', kind: 'building', x: 36, y: 6, w: 6, h: 6, height: 1 },
      { id: 'bldg-3', kind: 'building', x: 6, y: 36, w: 6, h: 6, height: 1 },
      { id: 'bldg-4', kind: 'building', x: 36, y: 36, w: 6, h: 6, height: 1 },
      { id: 'rub-1', kind: 'cover', x: 18, y: 8, w: 4, h: 2, height: 1 },
      { id: 'rub-2', kind: 'cover', x: 26, y: 8, w: 4, h: 2, height: 1 },
      { id: 'rub-3', kind: 'cover', x: 18, y: 40, w: 4, h: 2, height: 1 },
      { id: 'rub-4', kind: 'cover', x: 26, y: 40, w: 4, h: 2, height: 1 },
    ],
  },

  // ── Desert / Brown terrain ───────────────────────────────────────────────
  open_field: {
    id: 'open_field',
    name: 'Open Field',
    surface: TERRAIN_SURFACE.BROWN,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Open arid field with scattered cover and one central structure.',
    terrain: [
      { id: 'cov-1', kind: 'cover', x: 16, y: 16, w: 4, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 28, y: 20, w: 4, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 20, y: 32, w: 4, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 32, y: 34, w: 4, h: 2, height: 1 },
      { id: 'bldg-1', kind: 'building', x: 22, y: 22, w: 4, h: 4, height: 2 },
    ],
  },

  desert_outpost: {
    id: 'desert_outpost',
    name: 'Desert Outpost',
    surface: TERRAIN_SURFACE.BROWN,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Arid desert with a fortified outpost and rocky cover.',
    terrain: [
      { id: 'outpost', kind: 'building', x: 20, y: 20, w: 8, h: 8, height: 2 },
      { id: 'bldg-1', kind: 'building', x: 10, y: 8, w: 5, h: 4, height: 1 },
      { id: 'bldg-2', kind: 'building', x: 33, y: 8, w: 5, h: 4, height: 1 },
      { id: 'bldg-3', kind: 'building', x: 10, y: 36, w: 5, h: 4, height: 1 },
      { id: 'bldg-4', kind: 'building', x: 33, y: 36, w: 5, h: 4, height: 1 },
      { id: 'rock-1', kind: 'cover', x: 16, y: 14, w: 3, h: 2, height: 1 },
      { id: 'rock-2', kind: 'cover', x: 29, y: 14, w: 3, h: 2, height: 1 },
      { id: 'rock-3', kind: 'cover', x: 16, y: 34, w: 3, h: 2, height: 1 },
      { id: 'rock-4', kind: 'cover', x: 29, y: 34, w: 3, h: 2, height: 1 },
    ],
  },

  canyon_rush: {
    id: 'canyon_rush',
    name: 'Canyon Rush',
    surface: TERRAIN_SURFACE.BROWN,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Narrow canyon with steep cover walls and a central chokepoint.',
    terrain: [
      { id: 'wall-1', kind: 'building', x: 10, y: 4, w: 4, h: 16, height: 2 },
      { id: 'wall-2', kind: 'building', x: 34, y: 4, w: 4, h: 16, height: 2 },
      { id: 'wall-3', kind: 'building', x: 10, y: 28, w: 4, h: 16, height: 2 },
      { id: 'wall-4', kind: 'building', x: 34, y: 28, w: 4, h: 16, height: 2 },
      { id: 'bldg-1', kind: 'building', x: 22, y: 22, w: 4, h: 4, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 18, y: 20, w: 3, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 27, y: 20, w: 3, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 18, y: 26, w: 3, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 27, y: 26, w: 3, h: 2, height: 1 },
    ],
  },

  // ── Aquatic / Blue terrain ───────────────────────────────────────────────
  coastal_assault: {
    id: 'coastal_assault',
    name: 'Coastal Assault',
    surface: TERRAIN_SURFACE.BLUE,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Coastal beachhead with water terrain and fortified positions.',
    terrain: [
      { id: 'bldg-1', kind: 'building', x: 14, y: 14, w: 6, h: 6, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 28, y: 14, w: 6, h: 6, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 14, y: 28, w: 6, h: 6, height: 2 },
      { id: 'bldg-4', kind: 'building', x: 28, y: 28, w: 6, h: 6, height: 2 },
      { id: 'bldg-5', kind: 'building', x: 21, y: 21, w: 6, h: 6, height: 3 },
      { id: 'cov-1', kind: 'cover', x: 8, y: 8, w: 4, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 36, y: 8, w: 4, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 8, y: 38, w: 4, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 36, y: 38, w: 4, h: 2, height: 1 },
    ],
  },

  river_crossing: {
    id: 'river_crossing',
    name: 'River Crossing',
    surface: TERRAIN_SURFACE.BLUE,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'River with crossing points and fortified riverbanks.',
    terrain: [
      { id: 'bldg-1', kind: 'building', x: 8, y: 16, w: 6, h: 8, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 34, y: 16, w: 6, h: 8, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 8, y: 24, w: 6, h: 8, height: 2 },
      { id: 'bldg-4', kind: 'building', x: 34, y: 24, w: 6, h: 8, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 16, y: 20, w: 3, h: 3, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 29, y: 20, w: 3, h: 3, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 16, y: 28, w: 3, h: 3, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 29, y: 28, w: 3, h: 3, height: 1 },
    ],
  },

  // ── Zero-G / Dark terrain ────────────────────────────────────────────────
  zero_g_station: {
    id: 'zero_g_station',
    name: 'Zero-G Station',
    surface: TERRAIN_SURFACE.DARK,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Zero-gravity space station with floating structures and wide corridors.',
    terrain: [
      { id: 'module-1', kind: 'building', x: 16, y: 16, w: 8, h: 6, height: 2 },
      { id: 'module-2', kind: 'building', x: 24, y: 26, w: 8, h: 6, height: 2 },
      { id: 'module-3', kind: 'building', x: 10, y: 30, w: 6, h: 4, height: 2 },
      { id: 'module-4', kind: 'building', x: 32, y: 8, w: 6, h: 4, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 20, y: 24, w: 3, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 30, y: 30, w: 3, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 14, y: 10, w: 3, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 34, y: 16, w: 3, h: 2, height: 1 },
    ],
  },

  orbital_platform: {
    id: 'orbital_platform',
    name: 'Orbital Platform',
    surface: TERRAIN_SURFACE.DARK,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Open orbital platform with central hub and exposed perimeter.',
    terrain: [
      { id: 'hub', kind: 'building', x: 20, y: 20, w: 8, h: 8, height: 2 },
      { id: 'bldg-1', kind: 'building', x: 10, y: 10, w: 5, h: 4, height: 1 },
      { id: 'bldg-2', kind: 'building', x: 33, y: 10, w: 5, h: 4, height: 1 },
      { id: 'bldg-3', kind: 'building', x: 10, y: 34, w: 5, h: 4, height: 1 },
      { id: 'bldg-4', kind: 'building', x: 33, y: 34, w: 5, h: 4, height: 1 },
      { id: 'cov-1', kind: 'cover', x: 16, y: 14, w: 3, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 29, y: 14, w: 3, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 16, y: 34, w: 3, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 29, y: 34, w: 3, h: 2, height: 1 },
    ],
  },

  // ── Snow / White terrain ─────────────────────────────────────────────────
  arctic_base: {
    id: 'arctic_base',
    name: 'Arctic Base',
    surface: TERRAIN_SURFACE.WHITE,
    grid: true,
    tableWidth: 48,
    tableHeight: 48,
    description: 'Arctic research base with fortified structures and snow cover.',
    terrain: [
      { id: 'base-1', kind: 'building', x: 18, y: 18, w: 12, h: 8, height: 2 },
      { id: 'bldg-1', kind: 'building', x: 8, y: 8, w: 6, h: 5, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 34, y: 8, w: 6, h: 5, height: 2 },
      { id: 'bldg-3', kind: 'building', x: 8, y: 35, w: 6, h: 5, height: 2 },
      { id: 'bldg-4', kind: 'building', x: 34, y: 35, w: 6, h: 5, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 16, y: 14, w: 3, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 29, y: 14, w: 3, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 16, y: 32, w: 3, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 29, y: 32, w: 3, h: 2, height: 1 },
    ],
  },

  // ── Small table (150pt / 24x32) ─────────────────────────────────────────
  small_encounter: {
    id: 'small_encounter',
    name: 'Small Encounter',
    surface: TERRAIN_SURFACE.GREY,
    grid: true,
    tableWidth: 24,
    tableHeight: 32,
    description: 'Compact 24x32 table for 150-point engagements.',
    terrain: [
      { id: 'bldg-1', kind: 'building', x: 8, y: 12, w: 4, h: 4, height: 2 },
      { id: 'bldg-2', kind: 'building', x: 12, y: 16, w: 4, h: 4, height: 2 },
      { id: 'cov-1', kind: 'cover', x: 6, y: 8, w: 2, h: 2, height: 1 },
      { id: 'cov-2', kind: 'cover', x: 16, y: 8, w: 2, h: 2, height: 1 },
      { id: 'cov-3', kind: 'cover', x: 6, y: 22, w: 2, h: 2, height: 1 },
      { id: 'cov-4', kind: 'cover', x: 16, y: 22, w: 2, h: 2, height: 1 },
    ],
  },
};

/**
 * Get a map from the library by ID.
 * @param {string} mapId
 * @returns {object|null}
 */
export function getMap(mapId) {
  return MAP_LIBRARY[mapId] || null;
}

/**
 * List all maps in the library.
 * @param {string} [surface] - filter by terrain surface type
 * @returns {Array<{id, name, surface, tableWidth, tableHeight, terrainCount}>}
 */
export function listMaps(surface) {
  const maps = Object.entries(MAP_LIBRARY).map(([id, m]) => ({
    id,
    name: m.name,
    surface: m.surface,
    tableWidth: m.tableWidth,
    tableHeight: m.tableHeight,
    terrainCount: m.terrain.length,
    description: m.description,
  }));
  if (!surface) return maps;
  return maps.filter(m => m.surface === surface);
}

/**
 * Get all unique terrain surfaces in the map library.
 * @returns {string[]}
 */
export function getMapSurfaces() {
  return [...new Set(Object.values(MAP_LIBRARY).map(m => m.surface))];
}

// ============================================================================
// N2. Mission-Map Matching
// ============================================================================

/**
 * Mission type categories for map matching.
 */
export const MISSION_TYPE = {
  URBAN: 'urban',           // Urban / city missions
  FOREST: 'forest',         // Forest / woodland missions
  DESERT: 'desert',         // Desert / arid missions
  AQUATIC: 'aquatic',       // Water / coastal missions
  ZERO_G: 'zero_g',         // Zero-G / space missions
  ARCTIC: 'arctic',         // Snow / arctic missions
  GENERAL: 'general',       // Works on any terrain
  SMALL: 'small',           // Small table missions (150pt)
};

/**
 * Map compatibility: which map IDs are appropriate for each mission.
 * Missions can use their listed maps plus any 'general' terrain maps.
 */
export const MISSION_MAP_COMPAT = {
  hardlock: { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district', 'warzone'] },
  'corporate-appropriation': { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district'] },
  'b-pong': { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district', 'warzone'] },
  'crossing-lines': { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'urban_clash', 'open_field', 'desert_outpost'] },
  'data-harvest': { type: MISSION_TYPE.FOREST, maps: ['sky_forest', 'forest_sanctuary', 'jungle_outpost'] },
  'double-bind': { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district', 'warzone'] },
  'the-dig': { type: MISSION_TYPE.DESERT, maps: ['open_field', 'desert_outpost', 'canyon_rush'] },
  outbreak: { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district', 'warzone'] },
  evacuation: { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'urban_clash', 'open_field', 'desert_outpost'] },
  'akial-interference': { type: MISSION_TYPE.FOREST, maps: ['forest_sanctuary', 'jungle_outpost', 'sky_forest'] },
  'critical-intervention': { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'warzone', 'city_district'] },
  neutralization: { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'urban_clash', 'open_field', 'desert_outpost', 'coastal_assault'] },
  provisioning: { type: MISSION_TYPE.DESERT, maps: ['desert_outpost', 'open_field', 'canyon_rush'] },
  'last-launch': { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'warzone', 'city_district'] },
  'area-of-interest': { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'open_field', 'desert_outpost', 'coastal_assault'] },
  battleground: { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'urban_clash', 'open_field', 'desert_outpost'] },
  cutthroat: { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district', 'warzone'] },
  superiority: { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'urban_clash', 'open_field', 'coastal_assault'] },
  'uplink-center': { type: MISSION_TYPE.URBAN, maps: ['urban_clash', 'city_district', 'warzone'] },
  annihilation: { type: MISSION_TYPE.GENERAL, maps: ['sky_forest', 'urban_clash', 'open_field', 'desert_outpost', 'coastal_assault', 'zero_g_station'] },
};

/**
 * Get recommended maps for a mission.
 *
 * @param {string} scenarioId - mission ID
 * @returns {Array<{id, name, surface}>} compatible maps
 */
export function getMissionMaps(scenarioId) {
  const compat = MISSION_MAP_COMPAT[scenarioId];
  if (!compat) return [];
  return compat.maps
    .map(mapId => MAP_LIBRARY[mapId])
    .filter(Boolean)
    .map(m => ({ id: m.id, name: m.name, surface: m.surface, description: m.description }));
}

/**
 * Check if a specific map is compatible with a mission.
 * @param {string} scenarioId - mission ID
 * @param {string} mapId - map ID
 * @returns {boolean}
 */
export function isMapCompatible(scenarioId, mapId) {
  const compat = MISSION_MAP_COMPAT[scenarioId];
  if (!compat) return false;
  return compat.maps.includes(mapId);
}

/**
 * Get the recommended default map for a mission.
 * @param {string} scenarioId - mission ID
 * @returns {object|null} the first compatible map or null
 */
export function getDefaultMap(scenarioId) {
  const maps = getMissionMaps(scenarioId);
  return maps[0] || null;
}

/**
 * Get the mission type category.
 * @param {string} scenarioId - mission ID
 * @returns {string|null}
 */
export function getMissionType(scenarioId) {
  const compat = MISSION_MAP_COMPAT[scenarioId];
  return compat ? compat.type : null;
}

// ============================================================================
// N3. Scenario Objectives (All 20 Missions)
// ============================================================================

/**
 * Full objective definitions for all 20 missions.
 * Source: data/scenarios.json (ITS Season 18: Overheat).
 *
 * Each mission defines its objective type and scoring values.
 */
export const MISSION_OBJECTIVES = {
  // Resilience Operations with sector-based objectives
  hardlock: {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors. Each sector controlled earns points.',
  },
  'corporate-appropriation': {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors with classified objectives.',
  },
  'b-pong': {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors. Central sector worth extra.',
  },
  'crossing-lines': {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors across the table.',
  },
  'data-harvest': {
    type: 'beacon',
    beacons: 3,
    description: 'Control beacons. Each beacon controlled earns points.',
  },
  'double-bind': {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors with dual objectives.',
  },
  'the-dig': {
    type: 'beacon',
    beacons: 3,
    description: 'Control excavation beacons in the dig site.',
  },
  outbreak: {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors in the outbreak zone.',
  },
  evacuation: {
    type: 'objective',
    objectives: 3,
    description: 'Control extraction objectives. Each controlled earns points.',
  },
  'akial-interference': {
    type: 'beacon',
    beacons: 3,
    description: 'Control interference beacons.',
  },
  'critical-intervention': {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors with critical infrastructure.',
  },
  neutralization: {
    type: 'hvt',
    description: 'Eliminate the enemy HVT. First to eliminate wins.',
  },
  provisioning: {
    type: 'beacon',
    beacons: 3,
    description: 'Control supply beacons. Each controlled earns points.',
  },
  'last-launch': {
    type: 'objective',
    objectives: 3,
    description: 'Control launch objectives. Each controlled earns points.',
  },
  'area-of-interest': {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors in the area of interest.',
  },
  battleground: {
    type: 'battleground',
    sectors: 3,
    description: 'Dominate sectors. Central sector worth most points.',
    objectives: {
      dominate_nearest_sector: 1,
      dominate_central_sector: 3,
      dominate_farthest_sector: 4,
      kill_enemy_key_ops: 2,
      threaten_enemy_key_ops: 1,
    },
  },
  cutthroat: {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors in a cutthroat engagement.',
  },
  superiority: {
    type: 'sector',
    sectors: 3,
    description: 'Control the most sectors for superiority.',
  },
  'uplink-center': {
    type: 'uplink',
    description: 'Activate and control communication antennas and tech-coffin.',
    objectives: {
      activated_communication_antenna: 2,
      controlled_communication_antenna: 1,
      control_tech_coffin: 3,
      active_lieutenant: 1,
    },
  },
  annihilation: {
    type: 'annihilation',
    description: 'Eliminate the enemy army. No objective points — kill-based.',
  },
};

/**
 * Get objective definitions for a mission.
 * @param {string} scenarioId - mission ID
 * @returns {object|null}
 */
export function getMissionObjectives(scenarioId) {
  return MISSION_OBJECTIVES[scenarioId] || null;
}

/**
 * Get objective point values for a mission.
 * @param {string} scenarioId - mission ID
 * @returns {object} objective values or empty object
 */
export function getMissionObjectiveValues(scenarioId) {
  const def = MISSION_OBJECTIVES[scenarioId];
  if (!def || !def.objectives) return {};
  return { ...def.objectives };
}

/**
 * List all missions with their objective types.
 * @returns {Array<{id, name, type, description}>}
 */
export function listMissionObjectives() {
  return Object.entries(MISSION_OBJECTIVES).map(([id, def]) => ({
    id,
    type: def.type,
    description: def.description,
  }));
}

// ============================================================================
// N4. Terrain Generators
// ============================================================================

/**
 * Generate procedural terrain for a given terrain surface type.
 * Produces a balanced mix of buildings, cover, and terrain features.
 *
 * @param {string} surface - terrain surface type
 * @param {number} tableWidth - table width in inches
 * @param {number} tableHeight - table height in inches
 * @param {object} [options]
 * @param {number} [options.density=0.3] - terrain density (0-1)
 * @returns {Array<object>} terrain pieces
 */
export function generateTerrain(surface, tableWidth, tableHeight, options = {}) {
  const density = options.density ?? 0.3;
  const terrain = [];

  // Building count scales with table size
  const buildingCount = Math.round((tableWidth * tableHeight / 2304) * density * 4);
  const coverCount = Math.round(buildingCount * 2);

  // Generate building placements
  const placed = [];
  for (let i = 0; i < buildingCount; i++) {
    const w = 4 + Math.floor(Math.random() * 6);
    const h = 4 + Math.floor(Math.random() * 6);
    const x = 4 + Math.floor(Math.random() * (tableWidth - w - 8));
    const y = 4 + Math.floor(Math.random() * (tableHeight - h - 8));

    // Check for overlap
    const overlaps = placed.some(p =>
      x < p.x + p.w + 2 && x + w + 2 > p.x &&
      y < p.y + p.h + 2 && y + h + 2 > p.y
    );
    if (overlaps) continue;

    const piece = {
      id: `gen-bldg-${i}`,
      kind: 'building',
      x, y, w, h,
      height: 1 + Math.floor(Math.random() * 2),
    };
    terrain.push(piece);
    placed.push(piece);
  }

  // Generate cover placements
  for (let i = 0; i < coverCount; i++) {
    const w = 2 + Math.floor(Math.random() * 3);
    const h = 2 + Math.floor(Math.random() * 3);
    const x = 3 + Math.floor(Math.random() * (tableWidth - w - 6));
    const y = 3 + Math.floor(Math.random() * (tableHeight - h - 6));

    const overlaps = placed.some(p =>
      x < p.x + p.w + 1 && x + w + 1 > p.x &&
      y < p.y + p.h + 1 && y + h + 1 > p.y
    );
    if (overlaps) continue;

    const piece = {
      id: `gen-cov-${i}`,
      kind: 'cover',
      x, y, w, h,
      height: 1,
    };
    terrain.push(piece);
    placed.push(piece);
  }

  return terrain;
}

/**
 * Generate a complete map for a mission using a specific terrain surface.
 *
 * @param {string} scenarioId - mission ID
 * @param {string} surface - terrain surface type
 * @param {number} tableWidth - table width
 * @param {number} tableHeight - table height
 * @returns {object} complete map definition
 */
export function generateMissionMap(scenarioId, surface, tableWidth, tableHeight) {
  const terrain = generateTerrain(surface, tableWidth, tableHeight);
  return {
    id: `generated_${scenarioId}_${surface}_${Date.now()}`,
    name: `${scenarioId} (${surface})`,
    surface,
    grid: true,
    tableWidth,
    tableHeight,
    terrain,
    generated: true,
    scenarioId,
  };
}

/**
 * Get terrain surface suggestions for a mission type.
 * @param {string} missionType - one of MISSION_TYPE values
 * @returns {string[]} surface types
 */
export function getSurfacesForMissionType(missionType) {
  const typeToSurfaces = {
    [MISSION_TYPE.URBAN]: [TERRAIN_SURFACE.GREY],
    [MISSION_TYPE.FOREST]: [TERRAIN_SURFACE.GREEN],
    [MISSION_TYPE.DESERT]: [TERRAIN_SURFACE.BROWN],
    [MISSION_TYPE.AQUATIC]: [TERRAIN_SURFACE.BLUE],
    [MISSION_TYPE.ZERO_G]: [TERRAIN_SURFACE.DARK],
    [MISSION_TYPE.ARCTIC]: [TERRAIN_SURFACE.WHITE],
    [MISSION_TYPE.GENERAL]: [TERRAIN_SURFACE.GREEN, TERRAIN_SURFACE.GREY, TERRAIN_SURFACE.BROWN],
    [MISSION_TYPE.SMALL]: [TERRAIN_SURFACE.GREY, TERRAIN_SURFACE.GREEN],
  };
  return typeToSurfaces[missionType] || [];
}

// ============================================================================
// N5. Mission Setup
// ============================================================================

/**
 * Create a complete mission setup combining scenario, deployment, maps,
 * tactical elements, and objectives.
 *
 * @param {string} scenarioId - mission ID
 * @param {number} armyPoints - army point value
 * @param {object} [options]
 * @param {string} [options.mapId] - specific map to use (default: first compatible)
 * @returns {object} complete mission setup
 */
export function createMissionSetup(scenarioId, armyPoints, options = {}) {
  // Import scenario-tools for deployment and tactical elements
  // These are used via dynamic reference to avoid circular deps
  const { generateDeploymentZones, placeTacticalElements, getScenario } =
    require_scenarioTools();

  const scenario = getScenario(scenarioId);
  if (!scenario) throw new Error(`Unknown scenario: ${scenarioId}`);

  // Get map
  let map;
  if (options.mapId) {
    map = getMap(options.mapId);
    if (!map) throw new Error(`Unknown map: ${options.mapId}`);
  } else {
    const defaultMap = getDefaultMap(scenarioId);
    map = defaultMap ? getMap(defaultMap.id) : MAP_LIBRARY.sky_forest;
  }

  // Get deployment zones
  const variant = scenarioId === 'battleground' ? 'battleground' :
    scenarioId === 'uplink-center' ? 'uplink_center' : null;
  const deployment = generateDeploymentZones(armyPoints, { variant });

  // Get tactical elements
  const elements = placeTacticalElements(deployment.tableWidth, deployment.tableHeight);

  // Get objectives
  const objectives = getMissionObjectives(scenarioId);

  return {
    scenario,
    map,
    deployment,
    elements,
    objectives,
    armyPoints,
    swc: deployment.swc,
  };
}

/**
 * Lazy import of scenario-tools to avoid circular dependency.
 * In the Ironfield extension, these are loaded from the same controller.
 */
function require_scenarioTools() {
  // This is resolved at runtime by the Ironfield extension controller
  // that loads both modules together.
  // For direct Node usage, we lazily require.
  // eslint-disable-next-line no-undef
  if (typeof globalThis !== 'undefined' && globalThis.__scenarioTools) {
    return globalThis.__scenarioTools;
  }
  // Fallback: return stub functions (should be overridden by controller)
  return {
    generateDeploymentZones: () => ({ tableWidth: 48, tableHeight: 48, zones: [], swc: 6 }),
    placeTacticalElements: () => [],
    getScenario: () => null,
  };
}

/**
 * Attach scenario-tools functions for use by createMissionSetup.
 * Called by the extension controller during initialization.
 *
 * @param {object} tools - { generateDeploymentZones, placeTacticalElements, getScenario }
 */
export function bindScenarioTools(tools) {
  globalThis.__scenarioTools = tools;
}

// ============================================================================
// N6. Map Validation
// ============================================================================

/**
 * Validate a map definition.
 * Checks for valid dimensions, terrain placement, and piece properties.
 *
 * @param {object} map - map definition
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateMap(map) {
  const errors = [];

  if (!map) {
    errors.push('Map is null or undefined');
    return { valid: false, errors };
  }

  if (!map.id) errors.push('Map has no id');
  if (!map.name) errors.push('Map has no name');

  if (!map.tableWidth || !map.tableHeight) {
    errors.push('Map has no table dimensions');
    return { valid: false, errors };
  }

  if (map.tableWidth < 24 || map.tableWidth > 72) {
    errors.push(`Table width ${map.tableWidth} out of range (24-72 in)`);
  }
  if (map.tableHeight < 24 || map.tableHeight > 72) {
    errors.push(`Table height ${map.tableHeight} out of range (24-72 in)`);
  }

  if (!Array.isArray(map.terrain)) {
    errors.push('Map has no terrain array');
    return { valid: false, errors };
  }

  // Check each terrain piece
  const seenIds = new Set();
  for (const t of map.terrain) {
    if (!t.id) {
      errors.push('Terrain piece missing id');
      continue;
    }
    if (seenIds.has(t.id)) {
      errors.push(`Duplicate terrain id: ${t.id}`);
    }
    seenIds.add(t.id);

    if (!t.kind) {
      errors.push(`Terrain ${t.id} has no kind`);
    }
    if (typeof t.x !== 'number' || typeof t.y !== 'number') {
      errors.push(`Terrain ${t.id} has invalid position`);
    }
    if (typeof t.w !== 'number' || typeof t.h !== 'number' || t.w <= 0 || t.h <= 0) {
      errors.push(`Terrain ${t.id} has invalid dimensions`);
    }
    // Check bounds
    if (typeof t.x === 'number' && typeof t.w === 'number') {
      if (t.x < 0 || t.x + t.w > map.tableWidth) {
        errors.push(`Terrain ${t.id} exceeds table bounds (x: ${t.x}, w: ${t.w})`);
      }
    }
    if (typeof t.y === 'number' && typeof t.h === 'number') {
      if (t.y < 0 || t.y + t.h > map.tableHeight) {
        errors.push(`Terrain ${t.id} exceeds table bounds (y: ${t.y}, h: ${t.h})`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validate all maps in the library.
 * @returns {Array<{id, name, valid, errors}>}
 */
export function validateAllMaps() {
  return Object.entries(MAP_LIBRARY).map(([id, m]) => {
    const result = validateMap(m);
    return { id, name: m.name, valid: result.valid, errors: result.errors };
  });
}

/**
 * Check if two terrain pieces overlap.
 * Padding is the minimum gap required between pieces (0 = touching is allowed).
 * @param {object} a - terrain piece A
 * @param {object} b - terrain piece B
 * @param {number} [padding=0] - minimum gap between pieces
 * @returns {boolean}
 */
export function terrainOverlaps(a, b, padding = 0) {
  return a.x < b.x + b.w - padding &&
    a.x + a.w - padding > b.x &&
    a.y < b.y + b.h - padding &&
    a.y + a.h - padding > b.y;
}

// ============================================================================
// N7. Map Serialization
// ============================================================================

/**
 * Serialize a map to a JSON-safe object.
 * @param {object} map - map definition
 * @returns {object} serialized map
 */
export function serializeMapDef(map) {
  return {
    version: '1.0',
    id: map.id,
    name: map.name,
    surface: map.surface,
    grid: map.grid !== false,
    tableWidth: map.tableWidth,
    tableHeight: map.tableHeight,
    description: map.description || '',
    terrain: (map.terrain || []).map(t => ({ ...t })),
  };
}

/**
 * Deserialize a map from a serialized object.
 * @param {object} data - from serializeMapDef()
 * @returns {object} map definition
 */
export function deserializeMapDef(data) {
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    surface: data.surface,
    grid: data.grid !== false,
    tableWidth: data.tableWidth,
    tableHeight: data.tableHeight,
    description: data.description || '',
    terrain: data.terrain || [],
  };
}

/**
 * Export a map to a JSON string.
 * @param {object} map - map definition
 * @returns {string}
 */
export function exportMap(map) {
  return JSON.stringify(serializeMapDef(map), null, 2);
}

/**
 * Import a map from a JSON string.
 * @param {string} json - JSON string
 * @returns {object} map definition
 */
export function importMap(json) {
  return deserializeMapDef(JSON.parse(json));
}

/**
 * Create a custom map from user-specified parameters.
 *
 * @param {object} options
 * @param {string} options.name - map name
 * @param {string} options.surface - terrain surface
 * @param {number} options.tableWidth - table width
 * @param {number} options.tableHeight - table height
 * @param {Array} [options.terrain] - custom terrain pieces
 * @param {string} [options.scenarioId] - associated mission
 * @returns {object} map definition
 */
export function createCustomMap(options) {
  const id = `custom_${Date.now()}`;
  return {
    id,
    name: options.name || `Custom Map`,
    surface: options.surface || TERRAIN_SURFACE.GREY,
    grid: true,
    tableWidth: options.tableWidth || 48,
    tableHeight: options.tableHeight || 48,
    terrain: options.terrain || [],
    scenarioId: options.scenarioId || null,
    custom: true,
  };
}

// ============================================================================
// N8. IGL Map Library (extracted from TTS save TS_Save_12526)
// ============================================================================

/**
 * IGL map library — loaded from data/igl-maps.json at runtime.
 *
 * 205 tournament-grade map layouts extracted from the Infinity Global League
 * Maps pack by Perzan (TS_Save_12526.json). Each map contains real terrain
 * piece placements converted from TTS centered-inch coordinates to Ironfield
 * corner-based inch coordinates.
 *
 * Terrain types: building, cover, terrain_feature, terrain_zone, marker.
 */
let IGL_MAP_LIBRARY = {};

/**
 * Terrain surface inference rules for IGL map names.
 * Maps the map name keywords to surface types.
 * Order matters: more specific surfaces are checked first.
 */
const IGL_SURFACE_KEYWORDS = [
  // Most specific first — WHITE and DARK before GREY (which has common words like "station")
  { surface: TERRAIN_SURFACE.WHITE, keywords: ['snow', 'ice', 'frost', 'winter', 'svalar', 'arctic'] },
  { surface: TERRAIN_SURFACE.DARK, keywords: ['zero', 'space', 'asteroid', 'orbital', 'frozen', 'cryogenic'] },
  { surface: TERRAIN_SURFACE.BLUE, keywords: ['water', 'river', 'coastal', 'beach', 'flood', 'aquatic', 'sea', 'ocean', 'port'] },
  { surface: TERRAIN_SURFACE.GREEN, keywords: ['jungle', 'forest', 'woods', 'woodland', 'tree', 'verdant', 'sanctuary', 'garden'] },
  { surface: TERRAIN_SURFACE.BROWN, keywords: ['desert', 'arid', 'canyon', 'outpost', 'field', 'sand', 'dust', 'terrain', 'provisioning'] },
  // GREY last — least specific, most maps default to urban
  { surface: TERRAIN_SURFACE.GREY, keywords: ['urban', 'city', 'street', 'precinct', 'slum', 'warehouse', 'factory', 'compound', 'station', 'tower', 'neon', 'smog'] },
];

/**
 * Infer the terrain surface from an IGL map name.
 *
 * @param {string} mapName - map name to analyze
 * @returns {string} terrain surface type
 */
export function inferIGLSurface(mapName) {
  const lower = mapName.toLowerCase();
  // Check each surface's keywords — first match wins (most specific first)
  for (const entry of IGL_SURFACE_KEYWORDS) {
    for (const keyword of entry.keywords) {
      if (lower.includes(keyword)) {
        return entry.surface;
      }
    }
  }
  return TERRAIN_SURFACE.GREY; // default to urban
}

/**
 * Load IGL maps from extracted TTS save data.
 *
 * Called by the Ironfield controller after fetching data/igl-maps.json.
 * Converts raw IGL map entries into Ironfield-compatible map definitions.
 *
 * @param {object} iglData - the parsed JSON from data/igl-maps.json
 *   (expected shape: { total_maps, maps: [{id, guid, name, source, category,
 *   tableWidth, tableHeight, terrainCount, terrain}] })
 * @returns {object} the IGL_MAP_LIBRARY after loading
 */
export function loadIGLLMaps(iglData) {
  // Always reset first — invalid data clears the library
  IGL_MAP_LIBRARY = {};

  if (!iglData || !Array.isArray(iglData.maps)) {
    return IGL_MAP_LIBRARY;
  }
  for (const raw of iglData.maps) {
    const surface = inferIGLSurface(raw.name);
    const map = {
      id: raw.id,
      name: raw.name,
      surface,
      grid: true,
      tableWidth: raw.tableWidth,
      tableHeight: raw.tableHeight,
      description: `IGL map from ${raw.source} (category: ${raw.category})`,
      terrain: raw.terrain,
      igl: true,
      category: raw.category,
      guid: raw.guid,
    };
    IGL_MAP_LIBRARY[raw.id] = map;
  }
  return IGL_MAP_LIBRARY;
}

/**
 * Get an IGL map by ID.
 * @param {string} mapId - IGL map ID
 * @returns {object|null} the map definition or null
 */
export function getIGLLMap(mapId) {
  return IGL_MAP_LIBRARY[mapId] || null;
}

/**
 * List all IGL maps.
 * @param {object} [filter] - optional filter { surface, category }
 * @returns {Array<{id, name, surface, tableWidth, tableHeight, terrainCount, category}>}
 */
export function listIGLLMaps(filter) {
  let maps = Object.entries(IGL_MAP_LIBRARY).map(([id, m]) => ({
    id,
    name: m.name,
    surface: m.surface,
    tableWidth: m.tableWidth,
    tableHeight: m.tableHeight,
    terrainCount: m.terrain.length,
    category: m.category,
    description: m.description,
  }));
  if (!filter) return maps;
  if (filter.surface) {
    maps = maps.filter(m => m.surface === filter.surface);
  }
  if (filter.category) {
    maps = maps.filter(m => m.category === filter.category);
  }
  return maps;
}

/**
 * Get all IGL maps compatible with a mission, mixing IGL maps with the
 * procedural library maps for maximum variety.
 *
 * IGL maps are matched to missions by surface type: a mission with type
 * URBAN gets all IGL grey-surface maps; FOREST gets green; etc. GENERAL
 * missions get all IGL maps.
 *
 * @param {string} scenarioId - mission ID
 * @returns {Array<{id, name, surface, igl}>} compatible IGL maps
 */
export function getIGLLMapsForMission(scenarioId) {
  const compat = MISSION_MAP_COMPAT[scenarioId];
  if (!compat) return [];

  // Determine target surfaces for this mission
  const surfaces = new Set();
  if (compat.type === MISSION_TYPE.GENERAL) {
    // All surfaces
    surfaces.add(TERRAIN_SURFACE.GREEN);
    surfaces.add(TERRAIN_SURFACE.GREY);
    surfaces.add(TERRAIN_SURFACE.BROWN);
    surfaces.add(TERRAIN_SURFACE.BLUE);
    surfaces.add(TERRAIN_SURFACE.DARK);
    surfaces.add(TERRAIN_SURFACE.WHITE);
  } else {
    const suggested = getSurfacesForMissionType(compat.type);
    for (const s of suggested) surfaces.add(s);
    // Also include GREY as a fallback (most IGL maps are urban)
    surfaces.add(TERRAIN_SURFACE.GREY);
  }

  return Object.entries(IGL_MAP_LIBRARY)
    .filter(([_, m]) => surfaces.has(m.surface))
    .map(([id, m]) => ({
      id,
      name: m.name,
      surface: m.surface,
      igl: true,
      category: m.category,
    }));
}

/**
 * Check if a specific IGL map is compatible with a mission.
 * @param {string} scenarioId - mission ID
 * @param {string} mapId - IGL map ID
 * @returns {boolean}
 */
export function isIGLLMapCompatible(scenarioId, mapId) {
  const compat = MISSION_MAP_COMPAT[scenarioId];
  if (!compat) return false;
  const map = IGL_MAP_LIBRARY[mapId];
  if (!map) return false;

  const surfaces = new Set();
  if (compat.type === MISSION_TYPE.GENERAL) {
    return true; // All IGL maps work for general missions
  }
  const suggested = getSurfacesForMissionType(compat.type);
  for (const s of suggested) surfaces.add(s);
  surfaces.add(TERRAIN_SURFACE.GREY);

  return surfaces.has(map.surface);
}

/**
 * Get a random IGL map for a mission (for tournament randomization).
 * @param {string} scenarioId - mission ID
 * @returns {object|null} a random compatible IGL map or null
 */
export function getRandomIGLLMap(scenarioId) {
  const compatible = getIGLLMapsForMission(scenarioId);
  if (compatible.length === 0) return null;
  const pick = compatible[Math.floor(Math.random() * compatible.length)];
  return IGL_MAP_LIBRARY[pick.id];
}

/**
 * Merge IGL maps into the main MAP_LIBRARY for unified access.
 * Returns the total count of maps after merging.
 *
 * @returns {number} total maps in the merged library
 */
export function mergeIGLMapsIntoLibrary() {
  for (const [id, map] of Object.entries(IGL_MAP_LIBRARY)) {
    if (!MAP_LIBRARY[id]) {
      MAP_LIBRARY[id] = map;
    }
  }
  return Object.keys(MAP_LIBRARY).length;
}

/**
 * Get the total count of loaded IGL maps.
 * @returns {number}
 */
export function getIGLLMapCount() {
  return Object.keys(IGL_MAP_LIBRARY).length;
}
