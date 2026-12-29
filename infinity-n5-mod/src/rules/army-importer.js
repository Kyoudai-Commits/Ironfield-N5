// Army List Importer — the controller that imports an official Infinity
// army list code into a playable Ironfield army.
//
// This matches the Table40 army-builder parity flow:
//   Paste/open a list → Review (errors first, then warnings) → Step through
//   loadouts → Place on table → Save army
//
// For Infinity N5, the native list format is the official Base64 army code
// produced by the Infinity Army builder (infinityuniverse.com/army/infinity).
// The wire format is decoded by army-code.js; unit profiles are resolved
// from the official Corvus Belli API catalogs via army-catalog.js; units
// are built and validated by army-import.previewArmy(); and positioned on
// the table by army-import.placeArmy.
//
// Flow:
//   importArmy(code)
//     → loadCatalog(factionId)
//     → previewArmy(code, catalog)  [decode + match + build + validate]
//     → returns ImportResult { decoded, units, errors, warnings, points, swc }
//   placeArmy(units, team, terrain)
//     → positions each unit in its deployment zone
//
// Errors (legality failures) and warnings (unsupported features) are
// surfaced separately, matching Table40's "Review models" behavior where
// missing/invalid items appear first.

import { decodeArmyCode, encodeArmyCode } from './army-code.js';
import { previewArmy, placeArmy } from './army-import.js';
import { loadCatalog, getCatalog, listFactions, findEntry } from './army-catalog.js';

/**
 * Import an official Infinity army list code.
 *
 * Decodes the code, loads the matching faction catalog, resolves every
 * trooper to a full unit profile, builds combat-ready unit objects, and
 * validates legality (points, SWC, AVA, Lieutenant, 15-trooper cap).
 *
 * @param {string} code - Base64 army code from the Infinity Army builder,
 *   or an official infinityuniverse.com army URL.
 * @param {object} [options]
 * @param {boolean} [options.autoLoad=true] - automatically load the faction catalog
 * @returns {Promise<ImportResult>}
 */
export async function importArmy(code, options = {}) {
  const { autoLoad = true } = options;

  // Decode first to learn the factionId
  const decoded = decodeArmyCode(code);
  const factionId = decoded.factionId;

  // Load the faction catalog
  let catalog;
  if (autoLoad) {
    catalog = getCatalog(factionId);
    if (!catalog) {
      catalog = await loadCatalog(factionId);
    }
  } else {
    catalog = getCatalog(factionId);
    if (!catalog) {
      return {
        decoded,
        units: [],
        errors: [`Faction catalog ${factionId} (${decoded.factionName}) is not loaded. Call loadCatalog(${factionId}) first.`],
        warnings: [],
        points: 0,
        swc: 0,
        version: null,
      };
    }
  }

  // Verify the decoded faction matches the catalog
  if (decoded.factionId !== catalog.factionId) {
    return {
      decoded,
      units: [],
      errors: [`Army code faction (${decoded.factionName}, ID ${decoded.factionId}) does not match catalog (${catalog.faction}, ID ${catalog.factionId})`],
      warnings: [],
      points: 0,
      swc: 0,
      version: catalog.version,
    };
  }

  // Build and validate the army
  const result = previewArmy(code, catalog);

  return {
    decoded: result.decoded,
    units: result.units,
    errors: result.errors,
    warnings: result.warnings,
    points: result.points,
    swc: result.swc,
    version: result.version,
    catalog: {
      factionId: catalog.factionId,
      faction: catalog.faction,
      version: catalog.version,
      entries: catalog.entries.length,
    },
  };
}

/**
 * Place imported army units on the table for a given team.
 *
 * Uses the deployment-zone logic from army-import.placeArmy to position
 * each unit, respecting terrain and the 15-trooper / combat-group limits.
 *
 * @param {Array} units - units from importArmy()
 * @param {0|1} team - 0 for south (red), 1 for north (blue)
 * @param {Array} terrain - terrain pieces
 * @param {Array} [otherUnits] - opposing units already placed
 * @returns {Array} placed units with positions
 */
export function placeImportedArmy(units, team, terrain, otherUnits = []) {
  return placeArmy(units, team, otherUnits, terrain);
}

/**
 * Encode an army list back into an official army code.
 * Useful for saving a constructed army and sharing it.
 *
 * @param {object} list - {factionId, factionName, name, pointsLimit, groups}
 * @returns {string} Base64 army code
 */
export function exportArmy(list) {
  return encodeArmyCode(list);
}

/**
 * Get a summary of an import result for the UI review panel.
 * Matches Table40's "Review models" behavior: errors first, then warnings,
 * then a per-combat-group breakdown.
 *
 * @param {ImportResult} result - from importArmy()
 * @returns {object} review summary
 */
export function reviewSummary(result) {
  const groups = {};
  for (const u of result.units) {
    const cid = u.combatGroup;
    if (!groups[cid]) groups[cid] = [];
    groups[cid].push({
      id: u.id,
      name: u.name,
      en: u.en,
      type: u.type,
      points: u.points,
      swc: u.swc,
      lieutenant: u.lieutenant,
      weapons: Object.keys(u.armyWeapons || {}),
      loadout: u.loadout,
      unsupported: u.unsupported || [],
    });
  }

  return {
    legal: result.errors.length === 0,
    faction: result.decoded?.factionName,
    armyName: result.decoded?.name,
    pointsLimit: result.decoded?.pointsLimit,
    pointsUsed: result.points,
    swcLimit: Math.floor(result.decoded?.pointsLimit / 50),
    swcUsed: result.swc,
    trooperCount: result.units.length,
    errors: result.errors,
    warnings: result.warnings,
    combatGroups: groups,
  };
}

/**
 * Validate a constructed army list (without importing from a code).
 * Checks: 15-trooper cap, points limit, SWC limit, exactly 1 Lieutenant,
 * AVA limits, combat group sizes (max 10).
 *
 * @param {object} list - {factionId, pointsLimit, groups:[{id, members:[{unitId,groupId,optionId}]}]}
 * @param {object} catalog - the loaded faction catalog
 * @returns {{valid: boolean, errors: string[], warnings: string[]}}
 */
export function validateArmyList(list, catalog) {
  const errors = [];
  const warnings = [];
  const allMembers = list.groups.flatMap(g => g.members);

  // 15-trooper cap
  if (allMembers.length > 15) errors.push(`Army has ${allMembers.length} troopers; max is 15`);

  // Combat group size (max 10)
  for (const g of list.groups) {
    if (g.members.length > 10) {
      errors.push(`Combat group ${g.id} has ${g.members.length} members; max is 10`);
    }
  }

  // Points
  let points = 0;
  let swc = 0;
  let swcBonus = 0;
  let lieutenantCount = 0;
  const avaCounts = new Map();

  for (const g of list.groups) {
    for (const [i, m] of g.members.entries()) {
      const e = findEntry(catalog, m.unitId, m.groupId, m.optionId);
      if (!e) {
        errors.push(`Group ${g.id} #${i + 1}: unit ${m.unitId}/${m.groupId}/${m.optionId} not found in catalog`);
        continue;
      }
      points += e.points;
      const swcStr = String(e.swc);
      if (swcStr.startsWith('+')) swcBonus += +swcStr;
      else swc += +swcStr;

      const lieutenantOrders = (e.orders || []).filter(o => o.type === 'LIEUTENANT');
      if (lieutenantOrders.length > 0) lieutenantCount += 1;

      const avaKey = e.avaKey;
      const count = (avaCounts.get(avaKey) || 0) + 1;
      avaCounts.set(avaKey, count);
      if (e.stats?.ava > 0 && count > e.stats.ava) {
        errors.push(`${e.name}: exceeds AVA ${e.stats.ava} (${count} fielded)`);
      }
    }
  }

  // Points limit
  if (points > list.pointsLimit) {
    errors.push(`Points ${points} exceeds limit ${list.pointsLimit}`);
  }

  // SWC limit (points/50 + swcBonus)
  const swcLimit = Math.floor(list.pointsLimit / 50) + swcBonus;
  if (swc > swcLimit) {
    errors.push(`SWC ${swc} exceeds limit ${swcLimit} (${Math.floor(list.pointsLimit / 50)} base + ${swcBonus} bonus)`);
  }

  // Lieutenant
  if (lieutenantCount === 0) errors.push('Army must have exactly one Lieutenant');
  if (lieutenantCount > 1) errors.push(`Army has ${lieutenantCount} Lieutenants; max is 1`);

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Build an army list object from imported units (for saving/exporting).
 * Inverse of importArmy — reconstructs the {factionId, groups} structure.
 *
 * @param {ImportResult} result - from importArmy()
 * @returns {object} army list object suitable for exportArmy()
 */
export function unitsToArmyList(result) {
  const groups = [];
  for (const u of result.units) {
    let g = groups.find(g => g.id === u.combatGroup);
    if (!g) {
      g = { id: u.combatGroup, members: [] };
      groups.push(g);
    }
    g.members.push({
      unitId: u.armyRef.unitId,
      groupId: u.armyRef.groupId,
      optionId: u.armyRef.optionId,
    });
  }
  return {
    factionId: result.decoded.factionId,
    factionName: result.decoded.factionName,
    name: result.decoded.name,
    pointsLimit: result.decoded.pointsLimit,
    groups,
  };
}

// Re-export catalog helpers for convenience
export { loadCatalog, getCatalog, listFactions, findEntry };

// Re-export local collection helpers for convenience (Phase E2)
export {
  createCollection,
  addModel,
  removeModel,
  findModel,
  validateCollection,
  serializeCollection,
  parseCollection,
  matchScore,
  suggestModels,
  matchArmyToCollection,
  assignModel,
  undoAssignment,
  listAssignments,
  serializeAssignments,
  parseAssignments,
} from './army-collection.js';
