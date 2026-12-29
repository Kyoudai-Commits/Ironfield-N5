// Army catalog registry — loads official Corvus Belli API profile catalogs
// and provides a lookup interface for the army list importer.
//
// Catalogs are the profile databases served by the official Infinity Army
// builder at infinityuniverse.com, sourced from:
//   api.corvusbelli.com/army/units/en/{factionId}
//   api.corvusbelli.com/army/infinity/en/metadata
//
// Each catalog contains unit entries (full profiles with stats, skills,
// weapons, equipment, points, SWC, AVA, orders), the weapon table,
// ammunition table, and trooper types. The importer uses these to resolve
// the unitId/groupId/optionId triples in an army code into full unit objects.
//
// All 56 official playable armies are bundled: 10 main factions, their
// sectorials, reinforcement detachments, and non-aligned armies. Catalogs
// for Yu Jing (201) and PanOceania (103) were ported directly from the
// official API; the remaining 54 were extracted from the InfinityDB
// community database (frankysan/InfinityDB), which normalizes the same
// official Corvus Belli data.
//
// Army ID reference (Corvus Belli API):
//   Main factions:    101 PanOceania, 201 Yu Jing, 301 Ariadna, 401 Haqqislam,
//                      501 Nomads, 601 Combined Army, 701 ALEPH, 801 Tohaa,
//                      1001 O-12, 1101 JSA
//   PanO sectorials:  102, 103, 104, 105, 106, 107
//   Yu Jing sectorials: 202, 204, 205
//   Ariadna sectorials: 302, 303, 304, 305, 306
//   Haqqislam sectorials: 402, 403, 404
//   Nomads sectorials: 502, 503, 504
//   Combined Army sectorials: 602, 603, 604, 605
//   ALEPH sectorials: 702, 703
//   O-12 sectorials: 1002, 1003
//   JSA sectorials: 1102, 1103
//   Non-aligned:      902, 904, 905, 908, 909
//   Reinforcements:   199, 299, 399, 499, 599, 699, 799, 899, 999, 1099, 1199

import * as E from './engine.js';

// Bundled official catalogs — all 56 playable armies.
// File paths are relative to this module (src/rules/), so
// 'assets/army-{id}.json' resolves to src/rules/assets/army-{id}.json.
const BUNDLED_CATALOGS = {
  // --- PanOceania (101) + sectorials ---
  101: { faction: 'PanOceania', role: 'main', file: 'assets/army-101.json' },
  102: { faction: 'Shock Army of Acontecimento', role: 'sectorial', file: 'assets/army-102.json' },
  103: { faction: 'Military Orders', role: 'sectorial', file: 'assets/army-103.json' },
  104: { faction: 'Neoterran Capitaline Army', role: 'sectorial', file: 'assets/army-104.json' },
  105: { faction: 'Varuna Immediate Reaction Division', role: 'sectorial', file: 'assets/army-105.json' },
  106: { faction: "Svalarheima's Winter Force", role: 'sectorial', file: 'assets/army-106.json' },
  107: { faction: 'Kestrel Colonial Force', role: 'sectorial', file: 'assets/army-107.json' },
  199: { faction: 'Code: Capital', role: 'reinforcement', file: 'assets/army-199.json' },

  // --- Yu Jing (201) + sectorials ---
  201: { faction: 'Yu Jing', role: 'main', file: 'assets/army-yujing.json' },
  202: { faction: 'Imperial Service', role: 'sectorial', file: 'assets/army-202.json' },
  204: { faction: 'Invincible Army', role: 'sectorial', file: 'assets/army-204.json' },
  205: { faction: 'White Banner', role: 'sectorial', file: 'assets/army-205.json' },
  299: { faction: 'Daebak Force', role: 'reinforcement', file: 'assets/army-299.json' },

  // --- Ariadna (301) + sectorials ---
  301: { faction: 'Ariadna', role: 'main', file: 'assets/army-301.json' },
  302: { faction: 'Caledonian Highlander Army', role: 'sectorial', file: 'assets/army-302.json' },
  303: { faction: 'Force de Réponse Rapide Merovingienne', role: 'sectorial', file: 'assets/army-303.json' },
  304: { faction: 'USAriadna Ranger Force', role: 'sectorial', file: 'assets/army-304.json' },
  305: { faction: 'Tartary Army Corps', role: 'sectorial', file: 'assets/army-305.json' },
  306: { faction: 'Kosmoflot', role: 'sectorial', file: 'assets/army-306.json' },
  399: { faction: "L' Équipe Argent", role: 'reinforcement', file: 'assets/army-399.json' },

  // --- Haqqislam (401) + sectorials ---
  401: { faction: 'Haqqislam', role: 'main', file: 'assets/army-401.json' },
  402: { faction: 'Hassassin Bahram', role: 'sectorial', file: 'assets/army-402.json' },
  403: { faction: 'Qapu Khalqi', role: 'sectorial', file: 'assets/army-403.json' },
  404: { faction: 'Ramah Taskforce', role: 'sectorial', file: 'assets/army-404.json' },
  499: { faction: 'Melek Reaction Group', role: 'reinforcement', file: 'assets/army-499.json' },

  // --- Nomads (501) + sectorials ---
  501: { faction: 'Nomads', role: 'main', file: 'assets/army-501.json' },
  502: { faction: 'Jurisdictional Command of Corregidor', role: 'sectorial', file: 'assets/army-502.json' },
  503: { faction: 'Jurisdictional Command of Bakunin', role: 'sectorial', file: 'assets/army-503.json' },
  504: { faction: 'Jurisdictional Command of Tunguska', role: 'sectorial', file: 'assets/army-504.json' },
  599: { faction: 'Vipera Pursuit Force', role: 'reinforcement', file: 'assets/army-599.json' },

  // --- Combined Army (601) + sectorials ---
  601: { faction: 'Combined Army', role: 'main', file: 'assets/army-601.json' },
  602: { faction: 'Morat Aggression Forces', role: 'sectorial', file: 'assets/army-602.json' },
  603: { faction: 'Shasvastii Expeditionary Force', role: 'sectorial', file: 'assets/army-603.json' },
  604: { faction: 'Onyx Contact Force', role: 'sectorial', file: 'assets/army-604.json' },
  605: { faction: 'Next Wave', role: 'sectorial', file: 'assets/army-605.json' },
  699: { faction: 'The Exrah Comissariat', role: 'reinforcement', file: 'assets/army-699.json' },

  // --- ALEPH (701) + sectorials ---
  701: { faction: 'ALEPH', role: 'main', file: 'assets/army-701.json' },
  702: { faction: 'Steel Phalanx', role: 'sectorial', file: 'assets/army-702.json' },
  703: { faction: 'Operations Subsection of the SSS', role: 'sectorial', file: 'assets/army-703.json' },
  799: { faction: 'Ank Program', role: 'reinforcement', file: 'assets/army-799.json' },

  // --- Tohaa (801) ---
  801: { faction: 'Tohaa', role: 'main', file: 'assets/army-801.json' },
  899: { faction: 'Deras kaar', role: 'reinforcement', file: 'assets/army-899.json' },

  // --- Non-Aligned Armies ---
  902: { faction: 'Druze Bayram Security', role: 'non_aligned', file: 'assets/army-902.json' },
  904: { faction: 'Ikari Company', role: 'non_aligned', file: 'assets/army-904.json' },
  905: { faction: 'Starco. Free Company of the Star', role: 'non_aligned', file: 'assets/army-905.json' },
  908: { faction: 'Dahshat Company', role: 'non_aligned', file: 'assets/army-908.json' },
  909: { faction: 'White Company', role: 'non_aligned', file: 'assets/army-909.json' },
  999: { faction: 'Contracted Back-Up', role: 'reinforcement', file: 'assets/army-999.json' },

  // --- O-12 (1001) + sectorials ---
  1001: { faction: 'O-12', role: 'main', file: 'assets/army-1001.json' },
  1002: { faction: 'Starmada, Bureau Aegis Naval Police Department', role: 'sectorial', file: 'assets/army-1002.json' },
  1003: { faction: 'Torchlight Brigade', role: 'sectorial', file: 'assets/army-1003.json' },
  1099: { faction: 'Teams Gladius', role: 'reinforcement', file: 'assets/army-1099.json' },

  // --- JSA (1101) + sectorials ---
  1101: { faction: 'JSA', role: 'main', file: 'assets/army-1101.json' },
  1102: { faction: 'Shindenbutai', role: 'sectorial', file: 'assets/army-1102.json' },
  1103: { faction: 'Ōban', role: 'sectorial', file: 'assets/army-1103.json' },
  1199: { faction: 'Hayabusa', role: 'reinforcement', file: 'assets/army-1199.json' },
};

// Registry of loaded catalogs, keyed by factionId
const registry = new Map();

/**
 * List all available faction catalogs (bundled + loaded).
 * @returns {Array<{factionId: number, faction: string, role: string, loaded: boolean, entries: number}>}
 */
export function listFactions() {
  const out = [];
  for (const [id, meta] of Object.entries(BUNDLED_CATALOGS)) {
    const fid = Number(id);
    const loaded = registry.has(fid);
    const catalog = loaded ? registry.get(fid) : null;
    out.push({
      factionId: fid,
      faction: meta.faction,
      role: meta.role,
      loaded,
      entries: catalog ? catalog.entries.length : 0,
    });
  }
  return out;
}

/**
 * Load a catalog by factionId. If already loaded, returns the cached copy.
 * For bundled catalogs, the JSON is fetched from the assets path.
 * For custom catalogs, pass the raw catalog object.
 *
 * @param {number|object} factionIdOrCatalog - faction ID (number) or a raw catalog object
 * @param {object} [customMeta] - optional {faction, file} for non-bundled catalogs
 * @returns {object} the loaded catalog
 */
export async function loadCatalog(factionIdOrCatalog, customMeta = null) {
  // Already a catalog object
  if (factionIdOrCatalog && typeof factionIdOrCatalog === 'object' &&
      Array.isArray(factionIdOrCatalog.entries)) {
    const fid = factionIdOrCatalog.factionId;
    registry.set(fid, factionIdOrCatalog);
    return factionIdOrCatalog;
  }

  const fid = Number(factionIdOrCatalog);
  if (registry.has(fid)) return registry.get(fid);

  const meta = BUNDLED_CATALOGS[fid] || customMeta;
  if (!meta) {
    throw new Error(`No catalog registered for faction ${fid}. Available: ${Object.keys(BUNDLED_CATALOGS).join(', ')}`);
  }

  // Fetch the catalog JSON. In the Ironfield extension runtime, this
  // resolves from the bundled asset (src/rules/assets/army-{id}.json).
  const url = new URL(meta.file, import.meta.url).href;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load catalog for ${meta.faction}: ${res.status}`);
  const catalog = await res.json();

  // Validate catalog structure
  validateCatalog(catalog, meta.faction);
  registry.set(fid, catalog);
  return catalog;
}

/**
 * Get a loaded catalog without loading. Returns null if not loaded.
 */
export function getCatalog(factionId) {
  return registry.get(Number(factionId)) || null;
}

/**
 * Validate a catalog has the required structure for the importer.
 */
function validateCatalog(catalog, factionName) {
  const required = ['factionId', 'faction', 'version', 'entries', 'weapons', 'ammunitions', 'types'];
  for (const key of required) {
    if (!(key in catalog)) {
      throw new Error(`Catalog for ${factionName} missing required field: ${key}`);
    }
  }
  if (!Array.isArray(catalog.entries) || catalog.entries.length === 0) {
    throw new Error(`Catalog for ${factionName} has no entries`);
  }
  // Validate first entry structure
  const e = catalog.entries[0];
  const entryFields = ['unitId', 'groupId', 'optionId', 'stats', 'name', 'points'];
  for (const f of entryFields) {
    if (!(f in e)) {
      throw new Error(`Catalog entry for ${factionName} missing field: ${f}`);
    }
  }
}

/**
 * Find a catalog entry by the official unit ID triple.
 * @param {object} catalog - the loaded catalog
 * @param {number} unitId
 * @param {number} groupId
 * @param {number} optionId
 * @returns {object|null} the matching entry, or null if not found
 */
export function findEntry(catalog, unitId, groupId, optionId) {
  return catalog.entries.find(
    e => e.unitId === unitId && e.groupId === groupId && e.optionId === optionId
  ) || null;
}

/**
 * Resolve a trooper type ID to its name.
 */
export function typeName(catalog, typeId) {
  const t = catalog.types.find(t => t.id === typeId);
  return t ? t.name : 'Unknown';
}

/**
 * Get the trooper types available in a catalog.
 */
export function trooperTypes(catalog) {
  return catalog.types;
}

/**
 * Clear the registry (for testing or hot-reload).
 */
export function clearRegistry() {
  registry.clear();
}

/**
 * Get all registered faction IDs (bundled, not necessarily loaded).
 */
export function registeredFactionIds() {
  return Object.keys(BUNDLED_CATALOGS).map(Number).sort((a, b) => a - b);
}
