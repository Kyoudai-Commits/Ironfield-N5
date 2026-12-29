// Model Binding and Status Effects — Phase H (P0)
//
// Binds unit attributes, wounds, status effects, and all relevant game
// data to each placed model piece on the table. Implements the features
// of Table40 (health tracking, wounds, objective markers), YellowScribe v2
// (stats bound to models, wound-coloured tracking, measuring rings,
// datasheet display, wound-bracket stat changes), and ForceOrg (rules
// binding, aura indicators, pre-loaded unit profiles).
//
// This is the missing runtime binding layer between:
//   - army-collection.js  (unit → physical model assignment)
//   - table-tools.js      (table-level operations)
//   - states.js           (state definitions and transitions)
//   - combat.js / engine.js (attribute consumption)
//
// Tools:
//   H1. Model binding     — link unit attributes to placed model pieces
//   H2. Status effects    — toggle-able state markers on models
//   H3. Wound tracking    — current/max wounds with colour-coded health
//   H4. Activation        — toggle activated/deactivated per model
//   H5. Wound brackets    — characteristic changes based on wound level
//   H6. Measuring rings   — measurement aura indicators on models
//   H7. Datasheet         — unit profile display with live stat values
//   H8. Aura indicators   — fireteam/unit membership visual grouping

import * as S from './states.js';

// ============================================================================
// H1. Model Binding
// ============================================================================

/**
 * Bind a unit's attributes and game data to a placed model piece.
 * Creates a binding record that links the physical piece to all of the
 * unit's rule-relevant data: attributes, skills, equipment, weapons,
 * points, SWC, and the collection model assignment.
 *
 * @param {object} piece - the placed model piece {id, x, y, z, facing, team, ...}
 * @param {object} unit  - the imported unit with attributes
 * @param {object} [options]
 * @param {string} [options.modelId] - collection model ID assigned to this unit
 * @param {object} [options.collectionModel] - the collection model entry
 * @returns {object} binding record
 */
export function bindModel(piece, unit, options = {}) {
  const binding = {
    pieceId: piece.id,
    unitId: unit.id,
    armyRef: unit.armyRef || null,
    name: unit.en || unit.name,
    team: piece.team ?? unit.team,
    // Attributes
    attributes: {
      bs: unit.bs,
      cc: unit.cc,
      ph: unit.ph,
      wip: unit.wip,
      arm: unit.arm,
      bts: unit.bts,
      s: unit.s,
      mov: unit.mov,
      mov2: unit.mov2,
      attribute: unit.attribute || 'VITA',
      type: unit.type,
    },
    // Wounds
    maxHp: unit.maxhp || unit.hp,
    hp: unit.hp ?? unit.maxhp,
    // Skills and abilities
    skills: [...(unit.officialAbilities || [])],
    // Equipment and weapons
    equipment: unit.equip || [],
    weapons: unit.armyWeapons || {},
    loadout: unit.loadout || [],
    // Army data
    points: unit.points,
    swc: unit.swc,
    irregular: !!unit.irregularTroop,
    lieutenant: !!unit.lieutenant,
    cube: !!unit.cube,
    hackable: unit.hackable !== false,
    // States (initially from unit, usually empty)
    states: [...(unit.states || [])],
    prone: !!unit.prone,
    ftLevel: unit.ftLevel || 0,
    activated: false,
    // Collection model
    modelId: options.modelId || null,
    model: options.collectionModel || null,
    // Binding metadata
    boundAt: Date.now(),
  };
  return binding;
}

/**
 * Create a binding from a unit without a pre-existing piece (for setup).
 *
 * @param {object} unit - the imported unit
 * @param {object} [options]
 * @returns {object} binding record (pieceId is null until placed)
 */
export function createBinding(unit, options = {}) {
  const binding = bindModel(
    { id: null, team: unit.team || 0 },
    unit,
    options
  );
  binding.pieceId = null;
  return binding;
}

/**
 * Get a binding by piece ID.
 * @param {Array} bindings
 * @param {string} pieceId
 * @returns {object|null}
 */
export function getBinding(bindings, pieceId) {
  return bindings.find(b => b.pieceId === pieceId) || null;
}

/**
 * Get a binding by unit ID.
 * @param {Array} bindings
 * @param {string} unitId
 * @returns {object|null}
 */
export function getBindingByUnit(bindings, unitId) {
  return bindings.find(b => b.unitId === unitId) || null;
}

/**
 * Update a binding's position and facing when a piece is moved.
 * @param {object} binding
 * @param {{x:number,y:number,z?:number,facing?:number}} position
 */
export function updateBindingPosition(binding, position) {
  if (position.x != null) binding.pieceX = position.x;
  if (position.y != null) binding.pieceY = position.y;
  if (position.z != null) binding.pieceZ = position.z;
  if (position.facing != null) binding.pieceFacing = position.facing;
}

/**
 * Remove a binding (when a piece is removed from the table).
 * @param {Array} bindings
 * @param {string} pieceId
 * @returns {boolean} true if removed
 */
export function removeBinding(bindings, pieceId) {
  const idx = bindings.findIndex(b => b.pieceId === pieceId);
  if (idx === -1) return false;
  bindings.splice(idx, 1);
  return true;
}

/**
 * Get all bindings for a team.
 * @param {Array} bindings
 * @param {number} team
 * @returns {Array}
 */
export function getBindingsByTeam(bindings, team) {
  return bindings.filter(b => b.team === team);
}

// ============================================================================
// H2. Status Effects (Toggle-able)
// ============================================================================

/**
 * All N5 states that can be toggled on a model.
 * Each has a label, a short label for markers, and a colour for display.
 */
export const STATE_DEFINITIONS = {
  prone:        { label: 'Prone',        short: 'PR',  colour: '#888888', toggleable: true },
  stunned:      { label: 'Stunned',      short: 'ST',  colour: '#ff6600', toggleable: true },
  isolated:     { label: 'Isolated',     short: 'IS',  colour: '#cc0000', toggleable: true },
  targeted:     { label: 'Targeted',     short: 'TG',  colour: '#ffaa00', toggleable: true },
  immA:         { label: 'Immobile A',   short: 'IA',  colour: '#cc0000', toggleable: true },
  immB:         { label: 'Immobile B',   short: 'IB',  colour: '#cc0000', toggleable: true },
  unconscious:  { label: 'Unconscious',  short: 'UC',  colour: '#6600cc', toggleable: false },
  unconscious2: { label: 'Unconscious II', short: 'UC2', colour: '#6600cc', toggleable: false },
  nwi:          { label: 'NWI',          short: 'NWI', colour: '#0066cc', toggleable: false },
  dogged:       { label: 'Dogged',       short: 'DG',  colour: '#0066cc', toggleable: false },
  dead:         { label: 'Dead',         short: 'D',   colour: '#333333', toggleable: false },
  unloaded:     { label: 'Unloaded',     short: 'UL',  colour: '#888888', toggleable: true },
  camouflage:   { label: 'Camouflage',   short: 'CM',  colour: '#44aa44', toggleable: true },
  hiddenDeployment: { label: 'Hidden Deployment', short: 'HD', colour: '#44aa44', toggleable: true },
  activated:    { label: 'Activated',    short: 'AC',  colour: '#00aa00', toggleable: true },
  suppressiveFire: { label: 'Suppressive Fire', short: 'SF', colour: '#ff4400', toggleable: true },
};

/**
 * Get the state definitions that can be manually toggled.
 * @returns {Array<{key: string, label: string, short: string, colour: string}>}
 */
export function getToggleableStates() {
  return Object.entries(STATE_DEFINITIONS)
    .filter(([_, def]) => def.toggleable)
    .map(([key, def]) => ({ key, ...def }));
}

/**
 * Toggle a status effect on a model binding.
 * Adds the state if not present, removes it if present.
 *
 * @param {object} binding
 * @param {string} stateKey - one of the toggleable state keys
 * @returns {{ok: boolean, state: string, added: boolean, error?: string}}
 */
export function toggleState(binding, stateKey) {
  const def = STATE_DEFINITIONS[stateKey];
  if (!def) return { ok: false, state: stateKey, added: false, error: `Unknown state: ${stateKey}` };
  if (!def.toggleable) return { ok: false, state: stateKey, added: false, error: `State "${stateKey}" is not manually toggleable` };

  // Auto-managed states (unconscious, dead, etc.) cannot be toggled manually
  if (!def.toggleable) return { ok: false, state: stateKey, added: false, error: `State "${stateKey}" is not toggleable` };

  if (binding.states.includes(stateKey)) {
    binding.states = binding.states.filter(s => s !== stateKey);
    if (stateKey === 'prone') binding.prone = false;
    if (stateKey === 'activated') binding.activated = false;
    return { ok: true, state: stateKey, added: false };
  }
  binding.states = [...binding.states, stateKey];
  // Special handling for prone: set prone flag
  if (stateKey === 'prone') binding.prone = true;
  if (stateKey === 'activated') binding.activated = true;
  return { ok: true, state: stateKey, added: true };
}

/**
 * Add a status effect to a model binding.
 *
 * @param {object} binding
 * @param {string} stateKey
 * @returns {{ok: boolean, error?: string}}
 */
export function addState(binding, stateKey) {
  const def = STATE_DEFINITIONS[stateKey];
  if (!def) return { ok: false, error: `Unknown state: ${stateKey}` };
  if (binding.states.includes(stateKey)) return { ok: true };
  binding.states = [...binding.states, stateKey];
  if (stateKey === 'prone') binding.prone = true;
  if (stateKey === 'activated') binding.activated = true;
  return { ok: true };
}

/**
 * Remove a status effect from a model binding.
 *
 * @param {object} binding
 * @param {string} stateKey
 * @returns {{ok: boolean, error?: string}}
 */
export function removeState(binding, stateKey) {
  if (!STATE_DEFINITIONS[stateKey]) return { ok: false, error: `Unknown state: ${stateKey}` };
  binding.states = binding.states.filter(s => s !== stateKey);
  if (stateKey === 'prone') binding.prone = false;
  if (stateKey === 'activated') binding.activated = false;
  return { ok: true };
}

/**
 * Clear all toggleable states from a binding (end-of-turn cleanup).
 * Auto-managed states (unconscious, dead, nwi, dogged) are preserved.
 *
 * @param {object} binding
 */
export function clearToggleableStates(binding) {
  binding.states = binding.states.filter(s => {
    const def = STATE_DEFINITIONS[s];
    return def && !def.toggleable;
  });
  binding.prone = false;
  binding.activated = false;
}

/**
 * Get all active states on a binding with their display info.
 * @param {object} binding
 * @returns {Array<{key: string, label: string, short: string, colour: string}>}
 */
export function getActiveStates(binding) {
  return (binding.states || [])
    .map(key => {
      const def = STATE_DEFINITIONS[key];
      return def ? { key, ...def } : { key, label: key, short: key, colour: '#666666' };
    });
}

/**
 * Toggle activation on a model.
 * @param {object} binding
 * @returns {boolean} new activated state
 */
export function toggleActivation(binding) {
  binding.activated = !binding.activated;
  if (binding.activated) {
    if (!binding.states.includes('activated')) {
      binding.states.push('activated');
    }
  } else {
    binding.states = binding.states.filter(s => s !== 'activated');
  }
  return binding.activated;
}

/**
 * Set activation state on a model.
 * @param {object} binding
 * @param {boolean} activated
 */
export function setActivation(binding, activated) {
  if (activated) {
    binding.activated = true;
    if (!binding.states.includes('activated')) binding.states.push('activated');
  } else {
    binding.activated = false;
    binding.states = binding.states.filter(s => s !== 'activated');
  }
}

// ============================================================================
// H3. Wound Tracking
// ============================================================================

/**
 * Health band for colour-coded wound display.
 * YellowScribe v2 / Table40 pattern: green (healthy), yellow (wounded),
 * red (critical).
 */
export const HEALTH_BANDS = {
  HEALTHY:   { label: 'Healthy',   colour: '#00aa00', condition: (hp, max) => hp >= max },
  WOUNDED:   { label: 'Wounded',   colour: '#ffaa00', condition: (hp, max) => hp > 0 && hp < max },
  CRITICAL:  { label: 'Critical',  colour: '#cc0000', condition: (hp, max) => hp <= 0 && hp > -2 },
  DEAD:      { label: 'Eliminated', colour: '#333333', condition: (hp, max) => hp <= -2 },
};

/**
 * Get the health band for a binding.
 * @param {object} binding
 * @returns {{band: string, label: string, colour: string, ratio: number}}
 */
export function getHealthBand(binding) {
  const hp = binding.hp;
  const max = binding.maxHp;
  for (const [key, band] of Object.entries(HEALTH_BANDS)) {
    if (band.condition(hp, max)) {
      const ratio = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
      return { band: key, label: band.label, colour: band.colour, ratio };
    }
  }
  return { band: 'UNKNOWN', label: 'Unknown', colour: '#666666', ratio: 0 };
}

/**
 * Apply wounds to a binding.
 * @param {object} binding
 * @param {number} wounds - number of wounds to apply (positive = damage)
 * @returns {{hp: number, maxHp: number, band: string, unconscious: boolean, dead: boolean}}
 */
export function applyWounds(binding, wounds) {
  binding.hp -= wounds;
  // Update states based on HP
  if (binding.hp <= 0 && !S.has(binding, 'nwi') && !S.has(binding, 'dogged')) {
    if (binding.hp <= -1) {
      binding.states = binding.states.filter(s => s !== 'unconscious');
      if (!binding.states.includes('unconscious2')) binding.states.push('unconscious2');
    } else if (!binding.states.includes('unconscious')) {
      binding.states.push('unconscious');
    }
    binding.prone = binding.type !== 'TAG' && binding.type !== 'VH';
  }
  if (binding.hp <= -(binding.attribute === 'STR' && binding.remotePresence ? 2 : 1)) {
    binding.states = binding.states.filter(s => !['unconscious', 'unconscious2'].includes(s));
    if (!binding.states.includes('dead')) binding.states.push('dead');
  }
  const health = getHealthBand(binding);
  return {
    hp: binding.hp,
    maxHp: binding.maxHp,
    band: health.band,
    unconscious: S.unconscious(binding),
    dead: S.has(binding, 'dead'),
  };
}

/**
 * Add a wound (decrement HP by 1).
 * @param {object} binding
 */
export function addWound(binding) {
  return applyWounds(binding, 1);
}

/**
 * Remove a wound (increment HP by 1, capped at max).
 * @param {object} binding
 */
export function removeWound(binding) {
  binding.hp = Math.min(binding.hp + 1, binding.maxHp);
  // If healed to positive, clear unconscious states
  if (binding.hp > 0) {
    binding.states = binding.states.filter(s =>
      !['unconscious', 'unconscious2', 'dead'].includes(s)
    );
    binding.prone = false;
  }
  return {
    hp: binding.hp,
    maxHp: binding.maxHp,
    band: getHealthBand(binding).band,
  };
}

/**
 * Set wounds to a specific value.
 * @param {object} binding
 * @param {number} hp
 */
export function setWounds(binding, hp) {
  const diff = binding.hp - hp;
  binding.hp = hp;
  // Re-evaluate states
  if (binding.hp > 0) {
    binding.states = binding.states.filter(s =>
      !['unconscious', 'unconscious2', 'dead'].includes(s)
    );
    binding.prone = false;
  } else if (binding.hp <= 0 && !S.has(binding, 'nwi') && !S.has(binding, 'dogged')) {
    if (binding.hp <= -1) {
      binding.states = binding.states.filter(s => s !== 'unconscious');
      if (!binding.states.includes('unconscious2')) binding.states.push('unconscious2');
    } else if (!binding.states.includes('unconscious')) {
      binding.states.push('unconscious');
    }
    binding.prone = binding.type !== 'TAG' && binding.type !== 'VH';
  }
  if (binding.hp <= -(binding.attribute === 'STR' && binding.remotePresence ? 2 : 1)) {
    binding.states = binding.states.filter(s => !['unconscious', 'unconscious2'].includes(s));
    if (!binding.states.includes('dead')) binding.states.push('dead');
  }
  return {
    hp: binding.hp,
    maxHp: binding.maxHp,
    band: getHealthBand(binding).band,
  };
}

/**
 * Get the wound display string (e.g. "3/5").
 * @param {object} binding
 * @returns {string}
 */
export function getWoundDisplay(binding) {
  return `${Math.max(0, binding.hp)}/${binding.maxHp}`;
}

// ============================================================================
// H4. Wound Brackets (Characteristic Changes)
// ============================================================================

/**
 * Wound bracket definitions.
 * Some units have characteristics that change based on how many wounds
 * they've taken. This implements the YellowScribe v2 feature where the
 * model's displayed stats change with its current wound level.
 *
 * @param {object} binding
 * @param {Array} brackets - array of {wounds, mods} where mods overrides attributes
 * @returns {object} effective attributes with bracket mods applied
 */
export function getBracketedAttributes(binding, brackets) {
  if (!brackets || brackets.length === 0) return binding.attributes;

  // Find the active bracket (highest threshold where hp <= threshold)
  let activeBracket = null;
  for (let i = brackets.length - 1; i >= 0; i--) {
    const threshold = brackets[i].wounds;
    // Wounds taken = maxHp - current hp
    const woundsTaken = binding.maxHp - binding.hp;
    if (woundsTaken >= threshold) {
      activeBracket = brackets[i];
      break;
    }
  }

  if (!activeBracket) return binding.attributes;

  return {
    ...binding.attributes,
    ...activeBracket.mods,
    _bracket: activeBracket.name || `Bracket ${activeBracket.wounds}`,
  };
}

/**
 * Apply a bracket set to a binding for live stat updates.
 * @param {object} binding
 * @param {Array} brackets
 * @returns {object} effective attributes
 */
export function updateBracketStats(binding, brackets) {
  binding.effectiveAttributes = getBracketedAttributes(binding, brackets);
  return binding.effectiveAttributes;
}

// ============================================================================
// H5. Measuring Rings
// ============================================================================

/**
 * Standard measurement ring sizes in inches.
 * YellowScribe v2 / ForceOrg pattern.
 */
export const MEASURE_RINGS = [3, 6, 8, 12, 16, 24, 32, 48];

/**
 * Set a measuring ring on a binding.
 * @param {object} binding
 * @param {number|null} radius - ring radius in inches, or null to clear
 * @param {string} [colour] - ring colour (default white)
 */
export function setMeasureRing(binding, radius, colour = '#ffffff') {
  if (radius == null) {
    binding.measureRing = null;
    return;
  }
  binding.measureRing = { radius, colour };
}

/**
 * Cycle the measuring ring through standard sizes.
 * @param {object} binding
 * @returns {{radius: number|null, colour: string}}
 */
export function cycleMeasureRing(binding) {
  if (!binding.measureRing) {
    binding.measureRing = { radius: MEASURE_RINGS[0], colour: '#ffffff' };
    return binding.measureRing;
  }
  const currentIdx = MEASURE_RINGS.indexOf(binding.measureRing.radius);
  if (currentIdx === MEASURE_RINGS.length - 1) {
    binding.measureRing = null;
  } else {
    binding.measureRing = {
      radius: MEASURE_RINGS[currentIdx + 1],
      colour: binding.measureRing.colour,
    };
  }
  return binding.measureRing;
}

/**
 * Clear the measuring ring.
 * @param {object} binding
 */
export function clearMeasureRing(binding) {
  binding.measureRing = null;
}

// ============================================================================
// H6. Aura Indicators
// ============================================================================

/**
 * Aura types for visual grouping on the table.
 * ForceOrg / YellowScribe v2 pattern: highlight units, fireteams, etc.
 */
export const AURA_TYPES = {
  UNIT:        { label: 'Unit',        colour: '#0088ff' },
  FIRETEAM:    { label: 'Fireteam',    colour: '#00ccff' },
  COORDINATED: { label: 'Coordinated', colour: '#ff00ff' },
  ACTIVATED:   { label: 'Activated',   colour: '#00ff00' },
  OBJECTIVE:   { label: 'Objective',   colour: '#ffaa00' },
  CUSTOM:      { label: 'Custom',      colour: '#aa00ff' },
};

/**
 * Set an aura highlight on a binding.
 * @param {object} binding
 * @param {string} type - one of AURA_TYPES keys
 * @param {string} [colour] - override colour
 * @param {boolean} [enabled] - whether the aura is active
 */
export function setAura(binding, type, colour, enabled = true) {
  const def = AURA_TYPES[type];
  if (!def) return;
  binding.aura = enabled ? { type, colour: colour || def.colour, enabled: true } : null;
}

/**
 * Toggle an aura on a binding.
 * @param {object} binding
 * @param {string} type
 * @returns {boolean} new enabled state
 */
export function toggleAura(binding, type) {
  if (binding.aura && binding.aura.type === type) {
    binding.aura = null;
    return false;
  }
  const def = AURA_TYPES[type];
  binding.aura = { type, colour: def.colour, enabled: true };
  return true;
}

/**
 * Clear aura from a binding.
 * @param {object} binding
 */
export function clearAura(binding) {
  binding.aura = null;
}

// ============================================================================
// H7. Datasheet / Profile Display
// ============================================================================

/**
 * Get the datasheet display for a binding.
 * Shows all unit attributes, skills, equipment, weapons, and current
 * state — matching the YellowScribe v2 mini-datasheet feature.
 *
 * @param {object} binding
 * @param {Array} [brackets] - optional wound bracket data
 * @returns {object} datasheet
 */
export function getDatasheet(binding, brackets) {
  const attrs = brackets ? getBracketedAttributes(binding, brackets) : binding.attributes;
  const health = getHealthBand(binding);
  const activeStates = getActiveStates(binding);

  return {
    name: binding.name,
    team: binding.team,
    type: attrs.type,
    attribute: attrs.attribute,
    attributes: {
      MOV: attrs.mov,
      CC: attrs.cc,
      BS: attrs.bs,
      PH: attrs.ph,
      WIP: attrs.wip,
      ARM: attrs.arm,
      BTS: attrs.bts,
      S: attrs.s,
    },
    points: binding.points,
    swc: binding.swc,
    wounds: {
      current: Math.max(0, binding.hp),
      max: binding.maxHp,
      display: getWoundDisplay(binding),
      band: health.band,
      colour: health.colour,
    },
    states: activeStates,
    skills: binding.skills,
    equipment: binding.equipment.map(e => e.name || e),
    weapons: Object.values(binding.weapons).map(w => ({
      name: w.name || w.en,
      range: w.range,
      burst: w.b,
      ps: w.ps,
      ammo: w.ammo,
    })),
    activated: binding.activated,
    measureRing: binding.measureRing,
    aura: binding.aura,
    modelId: binding.modelId,
  };
}

/**
 * Get a compact tooltip summary for hover display.
 * @param {object} binding
 * @returns {string}
 */
export function getTooltip(binding) {
  const health = getHealthBand(binding);
  const states = getActiveStates(binding)
    .map(s => s.short)
    .join(' ');
  const parts = [
    `${binding.name}`,
    `W: ${getWoundDisplay(binding)} (${health.label})`,
  ];
  if (states) parts.push(`States: ${states}`);
  if (binding.activated) parts.push('Activated');
  if (binding.aura) parts.push(`Aura: ${binding.aura.type}`);
  return parts.join(' · ');
}

// ============================================================================
// H8. Serialization (Save/Load)
// ============================================================================

/**
 * Serialize a binding for save/load.
 * @param {object} binding
 * @returns {object} serializable binding
 */
export function serializeBinding(binding) {
  return {
    pieceId: binding.pieceId,
    unitId: binding.unitId,
    armyRef: binding.armyRef,
    name: binding.name,
    team: binding.team,
    attributes: { ...binding.attributes },
    maxHp: binding.maxHp,
    hp: binding.hp,
    skills: [...binding.skills],
    equipment: binding.equipment.map(e => ({ ...e })),
    weapons: { ...binding.weapons },
    loadout: [...binding.loadout],
    points: binding.points,
    swc: binding.swc,
    states: [...binding.states],
    prone: !!binding.prone,
    ftLevel: binding.ftLevel || 0,
    activated: !!binding.activated,
    modelId: binding.modelId,
    pieceX: binding.pieceX,
    pieceY: binding.pieceY,
    pieceZ: binding.pieceZ,
    pieceFacing: binding.pieceFacing,
    measureRing: binding.measureRing ? { ...binding.measureRing } : null,
    aura: binding.aura ? { ...binding.aura } : null,
    boundAt: binding.boundAt,
  };
}

/**
 * Deserialize a binding from save data.
 * @param {object} data
 * @returns {object} binding
 */
export function deserializeBinding(data) {
  return {
    pieceId: data.pieceId,
    unitId: data.unitId,
    armyRef: data.armyRef,
    name: data.name,
    team: data.team,
    attributes: { ...data.attributes },
    maxHp: data.maxHp,
    hp: data.hp,
    skills: [...(data.skills || [])],
    equipment: (data.equipment || []).map(e => ({ ...e })),
    weapons: { ...(data.weapons || {}) },
    loadout: [...(data.loadout || [])],
    points: data.points,
    swc: data.swc,
    states: [...(data.states || [])],
    prone: !!data.prone,
    ftLevel: data.ftLevel || 0,
    activated: !!data.activated,
    modelId: data.modelId,
    pieceX: data.pieceX,
    pieceY: data.pieceY,
    pieceZ: data.pieceZ,
    pieceFacing: data.pieceFacing,
    measureRing: data.measureRing ? { ...data.measureRing } : null,
    aura: data.aura ? { ...data.aura } : null,
    boundAt: data.boundAt,
  };
}

/**
 * Serialize all bindings for map save.
 * @param {Array} bindings
 * @returns {Array} serialized bindings
 */
export function serializeBindings(bindings) {
  return bindings.map(serializeBinding);
}

/**
 * Deserialize all bindings from map save.
 * @param {Array} data
 * @returns {Array} bindings
 */
export function deserializeBindings(data) {
  return data.map(deserializeBinding);
}
