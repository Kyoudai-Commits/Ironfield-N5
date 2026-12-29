// Army Local Collections — Phase E2 (P0)
//
// Local model collection management for the Infinity N5 mod.
// Implements the Table40 "Review models" workflow:
//   - Load/save a collection JSON describing owned miniatures
//   - Match imported army units to local collection entries
//   - Missing models appear first (red), stand-ins marked (amber)
//   - Per-loadout sculpt choice with up to 100 suggestions
//   - Search by name or weapon, preview, undo
//
// The Ironfield engine's `local-collections` capability lets the extension
// access user-supplied OBJ/texture files and collection JSON. This module
// is the controller logic that sits between the imported army and the
// local collection: it decides which local model fills each imported slot.
//
// Collection schema (matching Table40 1.3.10 conventions):
//   {
//     "version": "1.0",
//     "name": "My Collection",
//     "models": [
//       {
//         "id": "unique-slug",
//         "name": "Fusilier",
//         "faction": "PanOceania",
//         "unitId": 1,          // optional: match by official unit ID
//         "groupId": 1,         // optional
//         "sculpt": "fusilier-standard",
//         "objFile": "fusilier.obj",
//         "textureFile": "fusilier.png",
//         "tags": ["line", "infantry"],
//         "customizable": true
//       }
//     ]
//   }

import { findEntry } from './army-catalog.js';

// --- Collection schema constants ---

export const COLLECTION_VERSION = '1.0';
export const MAX_SUGGESTIONS = 100;

/**
 * Create an empty collection.
 * @param {string} name - collection name
 * @returns {object} a blank collection
 */
export function createCollection(name = 'New Collection') {
  return {
    version: COLLECTION_VERSION,
    name,
    models: [],
  };
}

/**
 * Add a model to a collection.
 * @param {object} collection
 * @param {object} model - {name, sculpt, objFile, textureFile, ...}
 * @returns {object} the added model (with id)
 */
export function addModel(collection, model) {
  if (!model.name) throw new Error('Model must have a name');
  if (!model.sculpt) throw new Error('Model must have a sculpt identifier');

  // Generate a unique ID from name + sculpt
  const id = `${slug(model.name)}--${slug(model.sculpt)}`;
  // Ensure uniqueness
  let finalId = id;
  let n = 1;
  while (collection.models.some(m => m.id === finalId)) {
    finalId = `${id}--${n++}`;
  }

  const entry = {
    id: finalId,
    name: model.name,
    sculpt: model.sculpt,
    objFile: model.objFile || null,
    textureFile: model.textureFile || null,
    faction: model.faction || null,
    unitId: model.unitId != null ? model.unitId : null,
    groupId: model.groupId != null ? model.groupId : null,
    tags: Array.isArray(model.tags) ? model.tags : [],
    customizable: model.customizable !== false,
  };
  collection.models.push(entry);
  return entry;
}

/**
 * Remove a model from a collection by ID.
 * @param {object} collection
 * @param {string} id
 * @returns {boolean} true if removed
 */
export function removeModel(collection, id) {
  const idx = collection.models.findIndex(m => m.id === id);
  if (idx === -1) return false;
  collection.models.splice(idx, 1);
  return true;
}

/**
 * Find a model in a collection by ID.
 */
export function findModel(collection, id) {
  return collection.models.find(m => m.id === id) || null;
}

/**
 * Validate a collection object has the required structure.
 * @param {object} collection
 * @returns {{valid: boolean, errors: string[]}}
 */
export function validateCollection(collection) {
  const errors = [];
  if (!collection) {
    errors.push('Collection is null/undefined');
    return { valid: false, errors };
  }
  if (collection.version !== COLLECTION_VERSION) {
    errors.push(`Collection version must be "${COLLECTION_VERSION}", got "${collection.version}"`);
  }
  if (!collection.name || typeof collection.name !== 'string') {
    errors.push('Collection must have a name');
  }
  if (!Array.isArray(collection.models)) {
    errors.push('Collection must have a models array');
    return { valid: false, errors };
  }
  const seenIds = new Set();
  for (const [i, m] of collection.models.entries()) {
    if (!m.id) errors.push(`Model #${i} missing id`);
    else if (seenIds.has(m.id)) errors.push(`Model #${i} duplicate id: ${m.id}`);
    else seenIds.add(m.id);
    if (!m.name) errors.push(`Model #${i} missing name`);
    if (!m.sculpt) errors.push(`Model #${i} missing sculpt`);
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Save a collection to a JSON string.
 */
export function serializeCollection(collection) {
  const v = validateCollection(collection);
  if (!v.valid) throw new Error('Invalid collection: ' + v.errors.join('; '));
  return JSON.stringify(collection, null, 2);
}

/**
 * Load a collection from a JSON string.
 */
export function parseCollection(json) {
  const collection = JSON.parse(json);
  const v = validateCollection(collection);
  if (!v.valid) throw new Error('Invalid collection: ' + v.errors.join('; '));
  return collection;
}

// --- Matching logic ---

/**
 * Normalize a string for fuzzy comparison: lowercase, strip punctuation,
 * collapse whitespace.
 */
function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compute a similarity score (0–1) between two strings.
 * Uses token overlap + substring bonus.
 */
function similarity(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1.0;

  // Exact substring
  if (na.includes(nb) || nb.includes(na)) {
    const shorter = na.length < nb.length ? na : nb;
    return 0.7 + 0.3 * (shorter.length / (na.length + nb.length));
  }

  // Token overlap (Jaccard)
  const ta = new Set(na.split(' '));
  const tb = new Set(nb.split(' '));
  const intersection = [...ta].filter(x => tb.has(x));
  const union = new Set([...ta, ...tb]);
  if (union.size === 0) return 0;
  const jaccard = intersection.length / union.size;

  // Prefix bonus
  const prefixBonus = (na.startsWith(nb) || nb.startsWith(na)) ? 0.1 : 0;

  return Math.min(1.0, jaccard + prefixBonus);
}

/**
 * Score how well a collection model matches an imported unit.
 * Higher = better match.
 *
 * Match priority:
 *   1. Exact unitId/groupId match (score 1.0)
 *   2. Name similarity (score 0.0–0.9)
 *   3. Faction match bonus
 *
 * @param {object} model - collection model entry
 * @param {object} unit - imported unit (from importArmy result)
 * @returns {number} similarity score 0–1
 */
export function matchScore(model, unit) {
  // Exact unit ID match
  if (model.unitId != null && unit.armyRef?.unitId != null &&
      model.unitId === unit.armyRef.unitId) {
    // Bonus if groupId also matches
    if (model.groupId != null && unit.armyRef?.groupId != null &&
        model.groupId === unit.armyRef.groupId) {
      return 1.0;
    }
    return 0.95;
  }

  // Name similarity
  let score = similarity(model.name, unit.en || unit.name);

  // Faction match bonus
  if (model.faction && unit.factionId != null) {
    // Check if faction name appears in unit's faction context
    // (the unit doesn't carry faction name directly, but we can check
    //  the collection model's faction against the unit's factionId)
    // This is a soft bonus — skip for now since unit.factionId is numeric
  }

  // Weapon match bonus: if the model's name contains a weapon name from the unit
  const unitWeapons = unit.armyWeapons || {};
  const weaponNames = Object.values(unitWeapons).map(w => w.en || w.name || '');
  for (const wn of weaponNames) {
    if (normalizeName(model.name).includes(normalizeName(wn))) {
      score = Math.max(score, 0.75);
      break;
    }
  }

  return score;
}

/**
 * Generate suggestions for a single imported unit from a collection.
 * Returns up to MAX_SUGGESTIONS models ranked by match score.
 *
 * @param {object} collection
 * @param {object} unit - imported unit
 * @param {object} [options]
 * @param {number} [options.max=MAX_SUGGESTIONS]
 * @param {string} [options.query] - optional search query to filter
 * @returns {Array<{model: object, score: number, match: 'exact'|'stand-in'|'missing'}>}
 */
export function suggestModels(collection, unit, options = {}) {
  const max = options.max || MAX_SUGGESTIONS;
  const query = options.query ? normalizeName(options.query) : '';

  const scored = collection.models.map(model => {
    let score = matchScore(model, unit);
    // If a query is provided, boost models matching the query
    if (query) {
      const nameMatch = similarity(model.name, options.query);
      if (nameMatch > 0.3) score = Math.max(score, nameMatch * 0.9);
    }
    return { model, score };
  }).filter(s => s.score > 0.01);

  scored.sort((a, b) => b.score - a.score);

  const suggestions = scored.slice(0, max).map(s => {
    let match;
    if (s.score >= 0.95) match = 'exact';
    else if (s.score >= 0.5) match = 'stand-in';
    else match = 'stand-in';
    return { model: s.model, score: s.score, match };
  });

  return suggestions;
}

/**
 * Match an entire imported army against a collection.
 *
 * Produces a review list with:
 *   - Missing models first (no match found)
 *   - Stand-in models (partial match, amber)
 *   - Exact matches (green)
 *
 * @param {Array} units - units from importArmy() result
 * @param {object} collection
 * @param {object} [options]
 * @param {Object<string,string>} [options.assignments] - existing model→unit assignments to preserve
 * @returns {object} review result
 */
export function matchArmyToCollection(units, collection, options = {}) {
  const assignments = options.assignments || {};
  const results = [];

  for (const unit of units) {
    const unitKey = unit.id;

    // Check if there's a pre-existing assignment
    if (assignments[unitKey]) {
      const model = findModel(collection, assignments[unitKey]);
      if (model) {
        const score = matchScore(model, unit);
        results.push({
          unit,
          unitKey,
          model,
          modelId: model.id,
          match: score >= 0.95 ? 'exact' : 'stand-in',
          score,
          status: 'matched',
        });
        continue;
      }
    }

    // Generate suggestions
    const suggestions = suggestModels(collection, unit, { max: MAX_SUGGESTIONS });

    if (suggestions.length === 0) {
      results.push({
        unit,
        unitKey,
        model: null,
        modelId: null,
        match: 'missing',
        score: 0,
        status: 'missing',
        suggestions: [],
      });
    } else {
      const best = suggestions[0];
      results.push({
        unit,
        unitKey,
        model: best.model,
        modelId: best.model.id,
        match: best.match,
        score: best.score,
        status: best.match === 'exact' ? 'matched' : 'stand-in',
        suggestions,
      });
    }
  }

  // Sort: missing first, then stand-ins, then exact matches
  const order = { missing: 0, 'stand-in': 1, matched: 2 };
  results.sort((a, b) => {
    const oa = order[a.status] ?? 3;
    const ob = order[b.status] ?? 3;
    if (oa !== ob) return oa - ob;
    return b.score - a.score;
  });

  return {
    results,
    counts: {
      total: results.length,
      missing: results.filter(r => r.status === 'missing').length,
      standIn: results.filter(r => r.status === 'stand-in').length,
      matched: results.filter(r => r.status === 'matched').length,
    },
  };
}

/**
 * Apply a model assignment to a unit (keep or change).
 * Returns an updated assignments map.
 *
 * @param {Object} assignments - current assignments (unitKey → modelId)
 * @param {string} unitKey - the unit's id from the import
 * @param {string|null} modelId - the model to assign (or null to clear)
 * @returns {Object} updated assignments
 */
export function assignModel(assignments, unitKey, modelId) {
  const next = { ...assignments };
  if (modelId === null || modelId === undefined) {
    delete next[unitKey];
  } else {
    next[unitKey] = modelId;
  }
  return next;
}

/**
 * Undo an assignment (remove a unit from the assignments map).
 */
export function undoAssignment(assignments, unitKey) {
  const next = { ...assignments };
  delete next[unitKey];
  return next;
}

/**
 * Get the full assignment list as an array (for serialization).
 * @param {Object} assignments
 * @returns {Array<{unitKey: string, modelId: string}>}
 */
export function listAssignments(assignments) {
  return Object.entries(assignments).map(([unitKey, modelId]) => ({ unitKey, modelId }));
}

/**
 * Serialize assignments to JSON.
 */
export function serializeAssignments(assignments) {
  return JSON.stringify(assignments, null, 2);
}

/**
 * Parse assignments from JSON.
 */
export function parseAssignments(json) {
  return JSON.parse(json);
}

// --- Helper ---

function slug(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// Re-export for convenience
export { findEntry };
