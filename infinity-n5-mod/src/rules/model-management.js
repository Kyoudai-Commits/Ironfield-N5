// Model Management Tools — Phase K (P1 parity)
//
// Ironfield controller layer for model-level interactions that match the
// Table40 1.3.10 and TTS Infinity N5 mod parity targets. Each tool is a
// pure controller function: it consumes Ironfield piece/unit data and
// produces results the widget layer renders. No UI — the Ironfield widget
// calls these functions and displays the returned data.
//
// Tools implemented (Phase K):
//   K1. Miniature naming    — Edit-model action: name/restore without altering stats
//   K2. Flip models         — Show bases / footprints for selection and measurement
//   K3. Select by base      — Frame-model touch rules for base-centric selection
//   K4. Unit attachments    — Leader/retinue/bodyguard management with Attach/Detach
//   K5. Coherency toggle    — Per-unit and global coherency warnings, saved choices

// ============================================================================
// K1. Miniature Naming and Editing
// ============================================================================

/**
 * Default max name length (Ironfield piece labels).
 */
export const MAX_NAME_LENGTH = 60;

/**
 * Edit a model's display name without altering datasheet stats.
 *
 * Mirrors Table40's "Right-click → Edit model" workflow: the player can
 * name or restore a miniature, but the underlying unit profile (attributes,
 * weapons, skills) remains unchanged.
 *
 * @param {object} model - the model object
 * @param {object} options
 * @param {string} [options.name] - new display name; empty/undefined = restore default
 * @param {string} [options.defaultName] - the datasheet default name for restore
 * @returns {object} the updated model (new object, original untouched)
 */
export function editModelName(model, options = {}) {
  const { name, defaultName } = options;
  const updated = { ...model };
  if (name !== undefined && name !== null && name !== '') {
    const trimmed = String(name).trim();
    if (trimmed.length > MAX_NAME_LENGTH) {
      return { ...updated, nameError: `Name exceeds ${MAX_NAME_LENGTH} characters` };
    }
    updated.displayName = trimmed;
    updated.customNamed = true;
  } else if (defaultName) {
    // Restore to datasheet default
    updated.displayName = defaultName;
    updated.customNamed = false;
  }
  // Stats, weapons, skills are NOT modified — the model's rules data is unchanged
  delete updated.nameError;
  return updated;
}

/**
 * Get the effective display name for a model (custom or default).
 * @param {object} model - the model object
 * @param {string} [defaultName] - the datasheet default name
 * @returns {string}
 */
export function getModelDisplayName(model, defaultName) {
  if (model.customNamed && model.displayName) return model.displayName;
  return defaultName || model.name || model.displayName || 'Unnamed';
}

/**
 * Get a list of models that have been custom-named (for the review workflow).
 * @param {object[]} models - array of model objects
 * @returns {object[]} models with customNamed === true
 */
export function getCustomNamedModels(models) {
  return (models || []).filter(m => m.customNamed);
}

// ============================================================================
// K2. Flip Models / Base-Only View
// ============================================================================

/**
 * Flip a model to show its base / footprint.
 *
 * Mirrors Table40's "Flip models (show bases only; vehicles without bases
 * keep a selectable footprint)". In Infinity N5, flipping a model exposes
 * the base silhouette for measurement and selection.
 *
 * @param {object} model - the model object
 * @param {object} [options]
 * @param {boolean} [options.flipped] - explicit flip state (default: toggle)
 * @returns {object} the updated model with flip state
 */
export function flipModel(model, options = {}) {
  const updated = { ...model };
  const flipped = options.flipped !== undefined ? options.flipped : !model.flipped;
  updated.flipped = flipped;
  if (flipped) {
    // When flipped, the model's base footprint is exposed for measurement
    updated.selectableFootprint = true;
    updated.baseOnly = true;
  } else {
    updated.baseOnly = false;
    updated.selectableFootprint = false;
  }
  return updated;
}

/**
 * Get the current flip state of a model.
 * @param {object} model - the model object
 * @returns {boolean}
 */
export function isFlipped(model) {
  return !!model.flipped;
}

/**
 * Get all flipped models in a list (for toggle-all operations).
 * @param {object[]} models - array of model objects
 * @returns {object[]} models currently flipped
 */
export function getFlippedModels(models) {
  return (models || []).filter(isFlipped);
}

/**
 * Toggle flip state for multiple models (global flip action).
 * @param {object[]} models - array of model objects
 * @param {boolean} [flipped] - target state; undefined = toggle each
 * @returns {object[]} updated models
 */
export function toggleFlipAll(models, flipped) {
  return (models || []).map(m => flipModel(m, { flipped }));
}

// ============================================================================
// K3. Select by Base (Frame Models)
// ============================================================================

/**
 * Determine whether a selection touch point hits a model's base.
 *
 * Mirrors Table40's "Select by base (Frame models): dragging past a
 * banner/weapon leaves the miniature unselected; Frame models count on any
 * touch." In Infinity N5, regular models require the base to be touched;
 * Frame models (with no distinct base) are selected on any body touch.
 *
 * @param {object} model - the model object
 * @param {object} touchPoint - the {x, y} touch/click point
 * @param {object} [options]
 * @param {number} [options.baseRadius] - model base radius in inches
 * @returns {boolean} true if the touch point selects the model
 */
export function selectByBase(model, touchPoint, options = {}) {
  const baseRadius = options.baseRadius ?? model.baseRadius ?? 1.0;
  const isFrame = model.isFrame || model.troopType === 'frame' || model.classification === 'frame';

  if (isFrame) {
    // Frame models: any touch on the model selects it
    return isPointInModel(model, touchPoint, baseRadius);
  }
  // Regular models: must touch the base area
  const baseCenter = model.position || { x: model.x, y: model.y };
  const dx = touchPoint.x - baseCenter.x;
  const dy = touchPoint.y - baseCenter.y;
  return Math.sqrt(dx * dx + dy * dy) <= baseRadius;
}

/**
 * Check if a point is within a model's full body silhouette.
 * Uses the model's bounding circle as a conservative approximation.
 * @param {object} model - the model object
 * @param {object} point - the {x, y} point
 * @param {number} radius - model radius
 * @returns {boolean}
 */
function isPointInModel(model, point, radius) {
  const center = model.position || { x: model.x, y: model.y };
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  // Frame models have a larger body silhouette than their base
  return Math.sqrt(dx * dx + dy * dy) <= radius * 3;
}

/**
 * Filter a list of models to those selectable by a given touch point.
 * Returns the closest selectable model (highest priority).
 * @param {object[]} models - array of model objects
 * @param {object} touchPoint - the {x, y} touch/click point
 * @param {object} [options]
 * @returns {object|null} the model that should be selected, or null
 */
export function getSelectedModel(models, touchPoint, options = {}) {
  const selectable = (models || [])
    .filter(m => selectByBase(m, touchPoint, options))
    .sort((a, b) => {
      // Prefer closest model to the touch point
      const aCenter = a.position || { x: a.x, y: a.y };
      const bCenter = b.position || { x: b.x, y: b.y };
      const da = Math.hypot(touchPoint.x - aCenter.x, touchPoint.y - aCenter.y);
      const db = Math.hypot(touchPoint.x - bCenter.x, touchPoint.y - bCenter.y);
      return da - db;
    });
  return selectable[0] || null;
}

// ============================================================================
// K4. Unit Attachments (Leaders, Retinues, Bodyguards)
// ============================================================================

/**
 * Attachment types supported by the N5 rules.
 */
export const ATTACHMENT_TYPES = {
  LEADER: 'leader',        // Unit leader (fireteam leader, TAG, etc.)
  RETINUE: 'retinue',      // Retinue members attached to a leader
  BODYGUARD: 'bodyguard',  // Bodyguard models protecting a leader
};

/**
 * Create a new attachment record.
 * @param {string} leaderId - the leader model's ID
 * @param {string} memberId - the member model's ID
 * @param {string} type - one of ATTACHMENT_TYPES values
 * @returns {object} the attachment record
 */
export function createAttachment(leaderId, memberId, type = ATTACHMENT_TYPES.RETINUE) {
  if (!leaderId || !memberId) {
    throw new Error('Attachment requires both leaderId and memberId');
  }
  if (!Object.values(ATTACHMENT_TYPES).includes(type)) {
    throw new Error(`Invalid attachment type: ${type}`);
  }
  return {
    leaderId,
    memberId,
    type,
    attached: true,
    createdAt: Date.now(),
  };
}

/**
 * Attach a member to a leader.
 * @param {object[]} attachments - current attachment records
 * @param {string} leaderId - the leader model's ID
 * @param {string} memberId - the member model's ID
 * @param {string} [type] - attachment type
 * @returns {object[]} updated attachments array
 */
export function attachMember(attachments, leaderId, memberId, type = ATTACHMENT_TYPES.RETINUE) {
  const filtered = attachments.filter(a => !(a.leaderId === leaderId && a.memberId === memberId));
  filtered.push(createAttachment(leaderId, memberId, type));
  return filtered;
}

/**
 * Detach a member from its leader.
 * @param {object[]} attachments - current attachment records
 * @param {string} leaderId - the leader model's ID
 * @param {string} memberId - the member model's ID
 * @returns {object[]} updated attachments array
 */
export function detachMember(attachments, leaderId, memberId) {
  return attachments.filter(a => !(a.leaderId === leaderId && a.memberId === memberId));
}

/**
 * Get all members attached to a leader.
 * @param {object[]} attachments - attachment records
 * @param {string} leaderId - the leader model's ID
 * @returns {object[]} attachment records for this leader
 */
export function getAttachments(attachments, leaderId) {
  return (attachments || []).filter(a => a.leaderId === leaderId && a.attached);
}

/**
 * Get all leaders that have attachments.
 * @param {object[]} attachments - attachment records
 * @returns {string[]} unique leader IDs
 */
export function getLeadersWithAttachments(attachments) {
  const ids = new Set();
  for (const a of attachments || []) {
    if (a.attached) ids.add(a.leaderId);
  }
  return [...ids];
}

/**
 * Get the effective coherency group for a leader and its attachments.
 * The coherency group is the leader + all attached members.
 * @param {object[]} units - all unit objects
 * @param {object[]} attachments - attachment records
 * @param {string} leaderId - the leader's ID
 * @returns {object[]} the coherency group members
 */
export function getCoherencyGroup(units, attachments, leaderId) {
  const leader = (units || []).find(u => u.id === leaderId);
  if (!leader) return [];
  const memberIds = getAttachments(attachments, leaderId).map(a => a.memberId);
  const members = (units || []).filter(u => memberIds.includes(u.id));
  return [leader, ...members];
}

// ============================================================================
// K5. Coherency Toggle
// ============================================================================

/**
 * Coherency warning distances (N5 equivalents to Table40's 2-inch/9-inch).
 * In N5, fireteam coherency is 2 inches (b2b); combat group coherency is
 * 9 inches (or the table width for smaller tables).
 */
export const COHERENCY_DISTANCES = {
  FIRETEAM: 2.0,   // 2-inch fireteam coherency
  COMBAT_GROUP: 9.0, // 9-inch combat group coherency
};

/**
 * Toggle coherency warnings for a single unit.
 * @param {object} unit - the unit object
 * @param {boolean} [enabled] - explicit state; undefined = toggle
 * @returns {object} the updated unit
 */
export function toggleCoherencyWarning(unit, enabled) {
  const updated = { ...unit };
  const newState = enabled !== undefined ? enabled : !unit.coherencyWarning;
  updated.coherencyWarning = newState;
  return updated;
}

/**
 * Toggle coherency warnings globally for all units.
 * @param {object[]} units - array of unit objects
 * @param {boolean} [enabled] - explicit state; undefined = toggle all
 * @returns {object[]} updated units
 */
export function toggleCoherencyAll(units, enabled) {
  return (units || []).map(u => toggleCoherencyWarning(u, enabled));
}

/**
 * Get units that currently have coherency warnings enabled.
 * @param {object[]} units - array of unit objects
 * @returns {object[]}
 */
export function getUnitsWithCoherencyWarnings(units) {
  return (units || []).filter(u => u.coherencyWarning);
}

/**
 * Check coherency for a unit against its fireteam or combat group.
 * Returns violations (units that are out of coherency range).
 *
 * @param {object} unit - the unit to check
 * @param {object[]} units - all units on the table
 * @param {object} [options]
 * @param {number} [options.distance] - coherency distance in inches (default: FIRETEAM)
 * @param {number} [options.b2b] - b2b distance allowance (default: 0)
 * @returns {object[]} violation objects {unit, outOfRange, distance}
 */
export function checkCoherency(unit, units, options = {}) {
  const distance = options.distance ?? COHERENCY_DISTANCES.FIRETEAM;
  const b2b = options.b2b ?? 0;
  const violations = [];
  const others = (units || []).filter(u => u.id !== unit.id && u.team === unit.team && !isUnitDisabled(u));

  for (const other of others) {
    const d = getUnitDistance(unit, other);
    if (d > distance + b2b) {
      violations.push({
        unit: other.id,
        outOfRange: true,
        distance: d,
        maxDistance: distance + b2b,
      });
    }
  }
  return violations;
}

/**
 * Check coherency for all units and return a summary.
 * @param {object[]} units - all units on the table
 * @param {object} [options]
 * @returns {object} summary with violations per unit
 */
export function checkAllCoherency(units, options = {}) {
  const summary = { totalChecked: (units || []).length, violations: {} };
  for (const unit of units || []) {
    const violations = checkCoherency(unit, units, options);
    if (violations.length > 0) {
      summary.violations[unit.id] = violations;
    }
  }
  summary.violantCount = Object.keys(summary.violations).length;
  return summary;
}

/**
 * Get the distance between two units (edge-to-edge, base-to-base).
 * @param {object} a - unit A
 * @param {object} b - unit B
 * @returns {number} distance in inches
 */
export function getUnitDistance(a, b) {
  const ra = a.baseRadius ?? 1.0;
  const rb = b.baseRadius ?? 1.0;
  const ca = a.position || { x: a.x, y: a.y };
  const cb = b.position || { x: b.x, y: b.y };
  const centerDist = Math.hypot(ca.x - cb.x, ca.y - cb.y);
  return Math.max(0, centerDist - ra - rb);
}

/**
 * Check if a unit is disabled (dead, unconscious, off-table, etc.).
 * @param {object} unit - the unit object
 * @returns {boolean}
 */
function isUnitDisabled(unit) {
  const states = unit.states || [];
  return states.includes('dead') || states.includes('unconscious') ||
         unit.offTable || unit.deploymentPending;
}

/**
 * Save coherency preferences (per-unit and global toggles).
 * @param {object[]} units - current unit states
 * @returns {object} serialized coherency preferences
 */
export function saveCoherencyPreferences(units) {
  return {
    version: '1.0',
    globalToggle: units.some(u => u.coherencyWarning) && units.every(u => u.coherencyWarning === true || u.coherencyWarning === undefined),
    perUnit: (units || []).map(u => ({
      id: u.id,
      enabled: !!u.coherencyWarning,
    })),
  };
}

/**
 * Restore coherency preferences from saved data.
 * @param {object[]} units - unit objects to update
 * @param {object} preferences - saved preferences from saveCoherencyPreferences
 * @returns {object[]} updated units
 */
export function restoreCoherencyPreferences(units, preferences) {
  if (!preferences) return units;
  const byId = new Map((preferences.perUnit || []).map(p => [p.id, p.enabled]));
  return (units || []).map(u => {
    const updated = { ...u };
    if (byId.has(u.id)) {
      updated.coherencyWarning = byId.get(u.id);
    } else if (preferences.globalToggle) {
      updated.coherencyWarning = true;
    }
    return updated;
  });
}

/**
 * Serialize model management state for save/load.
 * @param {object[]} models - all models
 * @param {object[]} attachments - attachment records
 * @returns {object} serialized state
 */
export function serializeModelManagement(models, attachments) {
  return {
    version: '1.0',
    models: (models || []).map(m => ({
      id: m.id,
      displayName: m.displayName,
      customNamed: m.customNamed,
      flipped: m.flipped,
      coherencyWarning: m.coherencyWarning,
    })),
    attachments: (attachments || []).map(a => ({
      leaderId: a.leaderId,
      memberId: a.memberId,
      type: a.type,
      attached: a.attached,
    })),
  };
}

/**
 * Deserialize model management state.
 * @param {object} state - serialized state from serializeModelManagement
 * @param {object[]} models - base model objects to merge into
 * @param {object[]} attachments - base attachment records to merge into
 * @returns {object} { models, attachments }
 */
export function deserializeModelManagement(state, models, attachments) {
  if (!state) return { models, attachments };
  const modelMap = new Map((state.models || []).map(m => [m.id, m]));
  const updatedModels = (models || []).map(m => {
    const saved = modelMap.get(m.id);
    if (!saved) return m;
    return {
      ...m,
      displayName: saved.displayName,
      customNamed: saved.customNamed,
      flipped: saved.flipped,
      coherencyWarning: saved.coherencyWarning,
    };
  });

  const attMap = new Map((state.attachments || []).map(a => [`${a.leaderId}:${a.memberId}`, a]));
  const baseKeys = new Set((attachments || []).map(a => `${a.leaderId}:${a.memberId}`));
  const updatedAtts = [...(attachments || [])];
  for (const [key, saved] of attMap) {
    const existingIdx = updatedAtts.findIndex(a => `${a.leaderId}:${a.memberId}` === key);
    if (existingIdx >= 0) {
      updatedAtts[existingIdx] = saved;
    } else if (!baseKeys.has(key)) {
      updatedAtts.push(saved);
    }
  }

  return { models: updatedModels, attachments: updatedAtts };
}
