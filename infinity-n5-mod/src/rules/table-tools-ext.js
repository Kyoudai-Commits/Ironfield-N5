// Table Tools Extensions — Phase L (P1 parity)
//
// Ironfield controller layer for the remaining Table40/TTS parity tools
// not covered by the core table-tools.js. Each tool is a pure controller
// function: it consumes Ironfield piece/unit data and produces results the
// widget layer renders. No UI — the Ironfield widget calls these functions.
//
// Tools implemented (Phase L):
//   L1. Tokens and markers  — state tokens, objective markers, faction markers
//   L2. Movement trays      — per-unit movement allowance display
//   L3. Turn/order timers   — hold-and-release timing with colour feedback
//   L4. Reinforcements      — spawn tool with AutoReturn bag behaviour

// ============================================================================
// L1. Tokens and Markers
// ============================================================================

/**
 * Standard N5 state token types.
 */
export const TOKEN_TYPES = {
  UNCONSCIOUS: 'unconscious',
  STUNNED: 'stunned',
  DOGGED: 'dogged',
  PRONE: 'prone',
  CAMOULAGE: 'camouflage',
  HOLOPROJECTOR: 'holoprojector',
  DECOY: 'decoy',
  OBJECTIVE: 'objective',
  OBJECTIVE_MARKER: 'objective_marker',
  FACTION_MARKER: 'faction_marker',
  TABLE_INDICATOR: 'table_indicator',
};

/**
 * Token display labels.
 */
export const TOKEN_LABELS = {
  unconscious: 'Unconscious',
  stunned: 'Stunned',
  dogged: 'Dogged',
  prone: 'Prone',
  camouflage: 'Camouflage',
  holoprojector: 'Holoprojector',
  decoy: 'Decoy',
  objective: 'Objective',
  objective_marker: 'Objective Marker',
  faction_marker: 'Faction Marker',
  table_indicator: 'Table Indicator',
};

/**
 * Token physics body type — ghost so tokens pass through pieces.
 */
export const TOKEN_PHYSICS = 'ghost';

/**
 * Create a state token piece definition.
 *
 * Mirrors the TTS mod's Custom_Token list and Table40's counter/marker
 * pieces. Tokens use ghost physics so they sit on top of models without
 * blocking movement.
 *
 * @param {string} type - one of TOKEN_TYPES values
 * @param {object} [options]
 * @param {string} [options.label] - custom label
 * @param {string} [options.colour] - token colour (faction tint or state colour)
 * @param {number} [options.radius] - token radius in inches
 * @returns {object} token piece definition
 */
export function createToken(type, options = {}) {
  if (!Object.values(TOKEN_TYPES).includes(type)) {
    throw new Error(`Invalid token type: ${type}`);
  }
  return {
    kind: 'token',
    tokenType: type,
    label: options.label || TOKEN_LABELS[type] || type,
    physics: TOKEN_PHYSICS,
    colour: options.colour || defaultTokenColour(type),
    radius: options.radius ?? 0.75,
    team: options.team ?? -1,
    state: type,
  };
}

/**
 * Default colours for each token type.
 */
function defaultTokenColour(type) {
  const colours = {
    unconscious: '#8b0000',
    stunned: '#ff8c00',
    dogged: '#4a4a4a',
    prone: '#228b22',
    camouflage: '#6b8e23',
    holoprojector: '#00bfff',
    decoy: '#ffd700',
    objective: '#ff0000',
    objective_marker: '#ff0000',
    faction_marker: '#ffffff',
    table_indicator: '#808080',
  };
  return colours[type] || '#ffffff';
}

/**
 * Create an objective marker with a side assignment.
 *
 * Mirrors Table40's sticky Blue/Red terrain markers for objective control.
 *
 * @param {object} options
 * @param {string} options.side - 'red' or 'blue'
 * @param {string} [options.label] - custom label
 * @param {number} [options.radius] - marker radius
 * @returns {object} objective marker piece
 */
export function createObjectiveMarker(options = {}) {
  const { side, label, radius } = options;
  const sideColour = side === 'red' ? '#ff3333' : '#3399ff';
  return {
    kind: 'objective_marker',
    tokenType: TOKEN_TYPES.OBJECTIVE_MARKER,
    label: label || `Objective (${side})`,
    physics: TOKEN_PHYSICS,
    colour: sideColour,
    radius: radius ?? 1.0,
    side,
    isObjective: true,
  };
}

/**
 * Create a faction marker with a faction tint.
 * @param {string} faction - faction code or name
 * @param {string} colour - hex colour
 * @returns {object} faction marker piece
 */
export function createFactionMarker(faction, colour) {
  return {
    kind: 'faction_marker',
    tokenType: TOKEN_TYPES.FACTION_MARKER,
    label: faction,
    physics: TOKEN_PHYSICS,
    colour,
    radius: 0.75,
    faction,
  };
}

/**
 * Apply a state token to a model (add to the model's state list).
 * @param {object} model - the model object
 * @param {string} tokenType - token type to apply
 * @returns {object} updated model
 */
export function applyToken(model, tokenType) {
  const updated = { ...model, states: [...(model.states || [])] };
  if (!updated.states.includes(tokenType)) {
    updated.states.push(tokenType);
  }
  return updated;
}

/**
 * Remove a state token from a model.
 * @param {object} model - the model object
 * @param {string} tokenType - token type to remove
 * @returns {object} updated model
 */
export function removeToken(model, tokenType) {
  const updated = { ...model, states: [...(model.states || [])] };
  updated.states = updated.states.filter(s => s !== tokenType);
  return updated;
}

/**
 * Get all tokens currently active on a model.
 * @param {object} model - the model object
 * @returns {string[]} active token types
 */
export function getModelTokens(model) {
  return [...(model.states || [])];
}

/**
 * Count objective markers on the table for a given side.
 * @param {object[]} markers - objective marker pieces
 * @param {string} [side] - 'red', 'blue', or undefined for all
 * @returns {number} count
 */
export function countObjectives(markers, side) {
  return (markers || []).filter(m => !side || m.side === side).length;
}

/**
 * Get the total OC (Objective Control) per side.
 * @param {object[]} markers - objective markers with point values
 * @returns {object} { red: points, blue: points }
 */
export function getObjectiveControl(markers) {
  const totals = { red: 0, blue: 0 };
  for (const m of markers || []) {
    if (m.isObjective && m.side && m.points) {
      if (totals[m.side] !== undefined) totals[m.side] += m.points;
    }
  }
  return totals;
}

// ============================================================================
// L2. Movement Trays
// ============================================================================

/**
 * Create a movement tray piece for a unit.
 *
 * Mirrors Table40's "Movement distance beside the picked-up model" and
 * the TTS MovemTray tag. Shows the unit's MOV allowance with optional
 * excess indicator.
 *
 * @param {object} unit - the unit object
 * @param {object} [options]
 * @param {number} [options.movement] - movement allowance (default: unit.mov)
 * @param {number} [options.used] - movement already used this turn
 * @param {boolean} [options.excess] - show excess warning
 * @returns {object} movement tray piece
 */
export function createMovementTray(unit, options = {}) {
  const movement = options.movement ?? unit.mov ?? 6;
  const used = options.used ?? unit.movementUsed ?? 0;
  const remaining = Math.max(0, movement - used);
  return {
    kind: 'movement_tray',
    unitId: unit.id,
    team: unit.team,
    movement: movement,
    used: used,
    remaining: remaining,
    excess: options.excess ?? (used > movement),
    label: `MOV ${remaining}/${movement}`,
    colour: remaining > 0 ? '#3399ff' : '#ff3333',
  };
}

/**
 * Update a movement tray after movement is used.
 * @param {object} tray - movement tray piece
 * @param {number} used - new movement used
 * @returns {object} updated tray
 */
export function updateMovementTray(tray, used) {
  const updated = { ...tray, used };
  updated.remaining = Math.max(0, tray.movement - used);
  updated.excess = used > tray.movement;
  updated.label = `MOV ${updated.remaining}/${tray.movement}`;
  updated.colour = updated.remaining > 0 ? '#3399ff' : '#ff3333';
  return updated;
}

/**
 * Calculate the largest group excess for multiple trays.
 * @param {object[]} trays - movement tray pieces
 * @returns {number} the maximum excess across all trays
 */
export function getLargestGroupExcess(trays) {
  return (trays || []).reduce((max, t) => {
    const excess = Math.max(0, t.used - t.movement);
    return Math.max(max, excess);
  }, 0);
}

/**
 * Get all trays that show excess (warning state).
 * @param {object[]} trays - movement tray pieces
 * @returns {object[]} trays with excess
 */
export function getExcessTrays(trays) {
  return (trays || []).filter(t => t.excess);
}

// ============================================================================
// L3. Turn/Order Timers
// ============================================================================

/**
 * Timer state constants.
 */
export const TIMER_STATE = {
  IDLE: 'idle',
  RUNNING: 'running',
  PAUSED: 'paused',
  FINISHED: 'finished',
};

/**
 * Create a turn/order timer.
 *
 * Mirrors the TTS mod's hold timers on models: the player holds the timer
 * to count down, with a start delay, bonus time, and per-player colour.
 *
 * @param {object} [options]
 * @param {number} [options.seconds] - timer duration in seconds
 * @param {number} [options.startDelay] - delay before counting starts
 * @param {number} [options.bonus] - bonus time added on release
 * @param {number} [options.delay] - post-release delay before reset
 * @param {string} [options.player] - player colour/ID
 * @param {string} [options.label] - timer label
 * @returns {object} timer object
 */
export function createTimer(options = {}) {
  return {
    state: TIMER_STATE.IDLE,
    elapsed: 0,
    remaining: options.seconds ?? 60,
    totalSeconds: options.seconds ?? 60,
    startDelay: options.startDelay ?? 0,
    bonus: options.bonus ?? 0,
    delay: options.delay ?? 0,
    player: options.player ?? null,
    label: options.label || 'Order Timer',
  };
}

/**
 * Start a timer.
 * @param {object} timer - the timer object
 * @returns {object} updated timer
 */
export function startTimer(timer) {
  const updated = { ...timer, state: TIMER_STATE.RUNNING, elapsed: 0, remaining: timer.totalSeconds };
  return updated;
}

/**
 * Pause a timer.
 * @param {object} timer - the timer object
 * @returns {object} updated timer
 */
export function pauseTimer(timer) {
  return { ...timer, state: TIMER_STATE.PAUSED };
}

/**
 * Resume a paused timer.
 * @param {object} timer - the timer object
 * @returns {object} updated timer
 */
export function resumeTimer(timer) {
  return { ...timer, state: TIMER_STATE.RUNNING };
}

/**
 * Advance a running timer by a number of seconds.
 * @param {object} timer - the timer object
 * @param {number} seconds - seconds to advance
 * @returns {object} updated timer
 */
export function advanceTimer(timer, seconds) {
  if (timer.state !== TIMER_STATE.RUNNING) return timer;
  const updated = { ...timer };
  updated.elapsed += seconds;
  updated.remaining = Math.max(0, timer.totalSeconds - updated.elapsed);
  if (updated.remaining <= 0) {
    updated.state = TIMER_STATE.FINISHED;
  }
  return updated;
}

/**
 * Stop a timer and apply bonus time.
 * @param {object} timer - the timer object
 * @returns {object} updated timer
 */
export function stopTimer(timer) {
  if (timer.state === TIMER_STATE.IDLE) return timer;
  const bonusTime = timer.bonus > 0 && timer.remaining > 0 ? timer.bonus : 0;
  return {
    ...timer,
    state: TIMER_STATE.FINISHED,
    bonusApplied: bonusTime,
    finalElapsed: timer.elapsed,
  };
}

/**
 * Reset a timer to its initial state.
 * @param {object} timer - the timer object
 * @returns {object} reset timer
 */
export function resetTimer(timer) {
  return { ...timer, state: TIMER_STATE.IDLE, elapsed: 0, remaining: timer.totalSeconds, bonusApplied: 0, finalElapsed: 0 };
}

/**
 * Get the timer's colour (based on player or state).
 * @param {object} timer - the timer object
 * @returns {string} hex colour
 */
export function getTimerColour(timer) {
  const playerColours = {
    red: '#ff3333',
    blue: '#3399ff',
    green: '#33cc33',
    gold: '#ffcc00',
  };
  if (timer.player && playerColours[timer.player]) return playerColours[timer.player];
  if (timer.state === TIMER_STATE.FINISHED) return '#888888';
  if (timer.remaining < timer.totalSeconds * 0.25) return '#ff3333';
  return '#ffffff';
}

// ============================================================================
// L4. Reinforcements / Spawning
// ============================================================================

/**
 * AutoReturn bag behaviour constants.
 */
export const AUTORETURN_DELAY = 3; // seconds after which contents auto-return

/**
 * Create a reinforcement spawn bag.
 *
 * Mirrors the TTS mod's AutoReturn bags and Table40's reinforcement spawn
 * tool. Models placed in the bag are spawned when the bag is triggered;
 * after the round ends, contents auto-return to the bag.
 *
 * @param {object} [options]
 * @param {string} [options.label] - bag label
 * @param {string} [options.team] - team colour
 * @param {string[]} [options.contents] - model IDs in the bag
 * @param {boolean} [options.autoReturn] - whether contents auto-return
 * @returns {object} reinforcement bag
 */
export function createReinforcementBag(options = {}) {
  return {
    kind: 'reinforcement_bag',
    label: options.label || 'Reinforcements',
    team: options.team || null,
    contents: [...(options.contents || [])],
    autoReturn: options.autoReturn ?? true,
    spawned: [],
  };
}

/**
 * Add a model to a reinforcement bag.
 * @param {object} bag - the reinforcement bag
 * @param {string} modelId - model ID to add
 * @returns {object} updated bag
 */
export function addToBag(bag, modelId) {
  const updated = { ...bag, contents: [...bag.contents] };
  if (!updated.contents.includes(modelId)) {
    updated.contents.push(modelId);
  }
  return updated;
}

/**
 * Spawn a model from a reinforcement bag (move to table).
 * @param {object} bag - the reinforcement bag
 * @param {string} modelId - model ID to spawn
 * @returns {object} updated bag with model spawned
 */
export function spawnFromBag(bag, modelId) {
  if (!bag.contents.includes(modelId)) {
    throw new Error(`Model ${modelId} not in bag`);
  }
  const updated = {
    ...bag,
    contents: bag.contents.filter(id => id !== modelId),
    spawned: [...bag.spawned, modelId],
  };
  return updated;
}

/**
 * Return all spawned models to a bag (AutoReturn behaviour).
 * @param {object} bag - the reinforcement bag
 * @returns {object} updated bag with all spawned models returned
 */
export function autoReturnBag(bag) {
  if (!bag.autoReturn) return bag;
  return {
    ...bag,
    contents: [...bag.contents, ...bag.spawned],
    spawned: [],
  };
}

/**
 * Get models available for spawning in a bag.
 * @param {object} bag - the reinforcement bag
 * @returns {string[]} available model IDs
 */
export function getAvailableSpawns(bag) {
  return [...bag.contents];
}

/**
 * Get models currently spawned from a bag.
 * @param {object} bag - the reinforcement bag
 * @returns {string[]} spawned model IDs
 */
export function getSpawnedModels(bag) {
  return [...bag.spawned];
}

// ============================================================================
// Serialization
// ============================================================================

/**
 * Serialize table tools extension state for save/load.
 * @param {object} state - { tokens, trays, timers, bags }
 * @returns {object} serialized state
 */
export function serializeTableToolsExt(state) {
  return {
    version: '1.0',
    tokens: state.tokens || [],
    trays: state.trays || [],
    timers: state.timers || [],
    bags: state.bags || [],
  };
}

/**
 * Deserialize table tools extension state.
 * @param {object} state - serialized state
 * @returns {object} restored state
 */
export function deserializeTableToolsExt(state) {
  if (!state) return { tokens: [], trays: [], timers: [], bags: [] };
  return {
    tokens: state.tokens || [],
    trays: state.trays || [],
    timers: state.timers || [],
    bags: state.bags || [],
  };
}
