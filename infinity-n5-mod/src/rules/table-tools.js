// Table Tools — Phase C (P0/P1)
//
// Ironfield controller layer wrapping the ported N5 rules engine for the
// extension's widget system. Each tool here is a pure controller function:
// it consumes Ironfield piece/terrain data and produces results that the
// widget layer renders. No UI — the Ironfield widget calls these functions
// and displays the returned data.
//
// Tools implemented (Phase C):
//   C1. Dice tray      — D20 rolling with adjustable count, hit value, reroll
//   C2. Measurement    — inch measurement, rangeband presets, edge-to-edge
//   C3. LoF checking   — sight + terrain intersection, cover detection
//   C4. Movement tray  — b2b movement validation, path measurement, budget
//   C5. Colour copier  — faction tint copying via piece colour field
//   C6. Turn/order UI  — order pool state, active turn tracking

import * as E from './engine.js';
import * as C from './combat.js';
import * as MV from './movement.js';
import * as O from './orders.js';
import * as S from './states.js';

// ============================================================================
// C1. Dice Tray
// ============================================================================

/**
 * Roll D20 dice for an Infinity attack or check.
 *
 * Mirrors the TTS dice pad: adjustable count, hit value, reroll.
 * Uses the engine's resolveDice for opposed rolls and critical detection.
 *
 * @param {object} options
 * @param {number} options.count - number of D20 to roll
 * @param {number} [options.hitValue=10] - values ≤ this are hits
 * @param {number} [options.rerollBelow] - reroll dice below this value
 * @param {number[]} [options.previousDice] - dice to reroll (from a previous roll)
 * @param {number} [options.opponentHitValue=0] - for opposed rolls; 0 = no opponent
 * @param {number[]} [options.opponentDice] - opponent's dice (for opposed)
 * @param {function} [options.rng=Math.random] - RNG function
 * @returns {{dice: number[], hits: number[], criticals: number[], rerolls: number[], opponent?: object}}
 */
export function rollDice(options = {}) {
  const {
    count,
    hitValue = 10,
    rerollBelow,
    previousDice,
    opponentHitValue = 0,
    opponentDice,
    rng = Math.random,
  } = options;

  const roll = () => 1 + Math.floor(rng() * 20);

  // Determine which dice to roll
  let dice;
  let rerolls = [];
  if (previousDice && rerollBelow != null) {
    // Reroll specific dice
    dice = previousDice.map(d => (d < rerollBelow ? roll() : d));
    rerolls = previousDice.filter(d => d < rerollBelow);
  } else {
    dice = Array.from({ length: count }, roll);
  }

  const hits = dice.filter(d => d <= hitValue);
  const criticals = hits.filter(d => E.critical(d, hitValue));

  const result = { dice, hits, criticals, rerolls };

  // Opposed roll
  if (opponentHitValue > 0 && opponentDice) {
    const oppHits = opponentDice.filter(d => d <= opponentHitValue);
    const oppCriticals = oppHits.filter(d => E.critical(d, opponentHitValue));
    const resolved = E.resolveDice(dice, hitValue, opponentDice, opponentHitValue);
    result.opponent = {
      dice: opponentDice,
      hits: oppHits,
      criticals: oppCriticals,
      winner: resolved.tie ? 'tie' : resolved.a.length > 0 ? 'attacker' : resolved.b.length > 0 ? 'defender' : 'tie',
    };
  }

  return result;
}

/**
 * Resolve a full attack with dice, saving rolls, and wounds.
 * Wraps engine.rollAttack for the dice tray widget.
 *
 * @param {object} active - attacking unit
 * @param {object} target - target unit
 * @param {object} weapon - weapon spec {b, ps, bands, ...}
 * @param {object} info - {w, aSV, bSV, bc, ac, ...}
 * @param {function} [rng=Math.random]
 * @returns {object} full attack result
 */
export function resolveAttackDice(active, target, weapon, info, rng = Math.random) {
  return E.rollAttack(active, target, { ...info, w: weapon }, rng);
}

/**
 * Format dice result for widget display.
 * @param {object} result - from rollDice()
 * @returns {string} display string
 */
export function formatDiceResult(result) {
  const diceStr = result.dice.join(', ');
  const hitsStr = result.hits.length ? ` → ${result.hits.join(', ')} hits` : ' → no hits';
  const critStr = result.criticals.length ? ` (${result.criticals.length} critical)` : '';
  let out = `[${diceStr}]${hitsStr}${critStr}`;
  if (result.opponent) {
    const o = result.opponent;
    out += ` ‖ [${o.dice.join(', ')}] → ${o.hits.length} hits`;
    out += ` ‖ ${o.winner}`;
  }
  return out;
}

// ============================================================================
// C2. Measurement and Rangebands
// ============================================================================

/**
 * Standard Infinity rangebands (in inches, edge-to-edge).
 * From the N5 rulebook — rangebands are the basis for range modifiers.
 */
export const RANGEBANDS = [
  { id: 'close', name: 'Close', max: 16, mod: 0 },
  { id: 'short', name: 'Short', max: 32, mod: -3 },
  { id: 'medium', name: 'Medium', max: 48, mod: -6 },
  { id: 'long', name: 'Long', max: Infinity, mod: -12 },
];

/**
 * Measure distance between two points (centre-to-centre in inches).
 * @param {{x:number,y:number}} a
 * @param {{x:number,y:number}} b
 * @returns {number} distance in inches
 */
export function measureDistance(a, b) {
  return E.dist(a, b);
}

/**
 * Measure edge-to-edge distance between two units.
 * This is the official Infinity measurement method.
 * @param {object} a - unit {x, y, s} or point {x, y}
 * @param {object} b - unit {x, y, s} or point {x, y}
 * @returns {number} edge-to-edge distance in inches
 */
export function measureEdgeDistance(a, b) {
  return E.edgeDistance(a, b);
}

/**
 * Get the rangeband for a given distance.
 * @param {number} distance - edge-to-edge distance in inches
 * @returns {{id, name, max, mod}}
 */
export function getRangeband(distance) {
  return RANGEBANDS.find(b => distance <= b.max + 1e-8) || RANGEBANDS[RANGEBANDS.length - 1];
}

/**
 * Get the range modifier for a weapon at a given distance.
 * Uses the weapon's rangeband table (from the weapon profile).
 * @param {object} weapon - weapon with bands: [[maxDist, mod], ...]
 * @param {number} distance - edge-to-edge distance in inches
 * @returns {number|null} range modifier (negative = harder), or null if out of range
 */
export function getRangeModifier(weapon, distance) {
  if (!weapon || !weapon.bands || !weapon.bands.length) return null;
  const band = weapon.bands.find(([max]) => distance <= max + 1e-8);
  return band ? band[1] : null;
}

/**
 * Measure a movement path.
 * @param {Array<{x,y,z?}>} path - waypoints
 * @returns {number} total path length in inches
 */
export function measurePath(path) {
  return E.pathLength(path);
}

/**
 * Get the rangeband summary for a distance.
 * @param {number} distance
 * @returns {{distance, band: object, mod: number}}
 */
export function rangebandSummary(distance) {
  const band = getRangeband(distance);
  return { distance, band, mod: band.mod };
}

// ============================================================================
// C3. Line of Fire Checking
// ============================================================================

/**
 * Check if a unit has Line of Fire to a target, considering terrain.
 * Uses the engine's visibility and front functions.
 *
 * @param {object} attacker - unit {x, y, facing, visor360, states, ...}
 * @param {object} target - unit {x, y, states, ...}
 * @param {Array} terrain - terrain pieces
 * @returns {{visible: boolean, partial: boolean, cover: boolean, mod: number, reason: string}}
 */
export function checkLoF(attacker, target, terrain = []) {
  const vis = E.visibility(attacker, target, terrain);
  const hasFront = E.front(attacker, target);
  const engaged = E.engagedContact(attacker, target, terrain);
  const visible = vis.visible && (hasFront || engaged || attacker.visor360 ||
    (attacker.states || []).includes('camouflaged'));

  const coverResult = E.cover(attacker, target, terrain);
  const mod = E.visibilityMod(attacker, target, terrain);

  let reason;
  if (!visible) {
    if (!hasFront && !engaged) reason = 'No frontal arc to target';
    else if (!vis.visible) reason = 'Line of fire blocked by terrain';
    else reason = 'Target not in frontal arc';
  } else if (coverResult) {
    reason = 'Target has cover';
  } else {
    reason = 'Clear line of fire';
  }

  return {
    visible,
    partial: vis.partial,
    cover: coverResult,
    mod,
    reason,
  };
}

/**
 * Get all units that have LoF to a target from a given unit's perspective.
 * Uses combat.eligibility for the full ARO targeting calculation.
 *
 * @param {object} active - active unit
 * @param {Array} path - movement path (for multi-point LoF)
 * @param {Array} units - all units on the table
 * @param {Array} terrain
 * @returns {Array<{id, lof, zoc, contact, points}>}
 */
export function getLoFTargets(active, path, units, terrain) {
  return C.eligibility(active, path || [active], units, terrain);
}

/**
 * Check LoF for a single unit against a target point (quick check for widget).
 * @param {object} unit
 * @param {{x:number,y:number,z?:number}} point
 * @param {Array} terrain
 * @returns {{visible: boolean, mod: number}}
 */
export function checkLoFToPoint(unit, point, terrain = []) {
  const fakeTarget = { x: point.x, y: point.y, z: point.z || 0, baseRadius: 0, states: [] };
  const vis = E.visibility(unit, fakeTarget, terrain);
  const hasFront = E.front(unit, fakeTarget);
  return {
    visible: vis.visible && (hasFront || unit.visor360),
    mod: E.visibilityMod(unit, fakeTarget, terrain),
  };
}

// ============================================================================
// C4. Movement Tray
// ============================================================================

/**
 * Get the movement budget for a unit.
 * Wraps engine.movementBudget and orders.budget.
 *
 * @param {object} unit - unit with mov/mov2, prone, states
 * @param {object} [order] - order object {moveKind, stance, distance, secondMove, ...}
 * @returns {number} available movement in inches
 */
export function getMovementBudget(unit, order) {
  if (order) return MV.budget(unit, order);
  return E.movementBudget(unit);
}

/**
 * Validate a movement path against the unit's budget.
 * Uses movement.validate for full terrain/unit collision checking.
 *
 * @param {object} unit
 * @param {object} order - {path, moveKind, stance, ...}
 * @param {Array} units
 * @param {Array} terrain
 * @returns {{valid: boolean, error: string, distance: number, budget: number}}
 */
export function validateMovement(unit, order, units, terrain) {
  const budget = MV.budget(unit, order);
  const distance = order.path ? E.pathLength(order.path) : 0;
  const error = MV.validate(unit, order, units, terrain);
  return {
    valid: !error,
    error: error || '',
    distance,
    budget,
    remaining: budget - distance,
  };
}

/**
 * Find the nearest reachable point to a target along a movement budget.
 * Uses movement.nearestReachable.
 *
 * @param {object} unit
 * @param {object} order - {path, moveKind, ...}
 * @param {{x:number,y:number}} target
 * @param {Array} units
 * @param {Array} terrain
 * @returns {{point: object, distance: number}|null}
 */
export function findReachablePoint(unit, order, target, units, terrain) {
  const result = MV.nearestReachable(unit, order, target, units, terrain);
  return result;
}

/**
 * Get the movement summary for the widget display.
 * @param {object} unit
 * @param {object} [order]
 * @returns {{mov: number, mov2: number, prone: boolean, budget: number}}
 */
export function movementSummary(unit, order) {
  return {
    mov: unit.mov,
    mov2: unit.mov2 ?? 4,
    prone: !!unit.prone,
    budget: getMovementBudget(unit, order),
  };
}

// ============================================================================
// C5. Colour Copier
// ============================================================================

/**
 * Copy a colour from one piece to another.
 * Uses the Ironfield piece `colour` field.
 *
 * @param {object} source - piece with colour field
 * @param {object} target - piece to copy colour to
 * @returns {object} target with copied colour
 */
export function copyColour(source, target) {
  if (source && source.colour) {
    return { ...target, colour: source.colour };
  }
  return { ...target };
}

/**
 * Get the faction tint for a team colour.
 * Maps Ironfield team names to Infinity faction tints.
 *
 * @param {string} teamColour - Ironfield team colour name
 * @returns {{team, hex, faction}}
 */
export function getFactionTint(teamColour) {
  const tints = {
    red: { team: 'red', hex: '#c0392b', faction: 'South (Red)' },
    blue: { team: 'blue', hex: '#2980b9', faction: 'North (Blue)' },
    neutral: { team: 'neutral', hex: '#7f8c8d', faction: 'Neutral' },
    green: { team: 'green', hex: '#27ae60', faction: 'Green' },
    gold: { team: 'gold', hex: '#f39c12', faction: 'Gold' },
    violet: { team: 'violet', hex: '#8e44ad', faction: 'Violet' },
    teal: { team: 'teal', hex: '#1abc9c', faction: 'Teal' },
  };
  return tints[teamColour] || { team: teamColour, hex: '#999999', faction: 'Unknown' };
}

/**
 * Apply a faction tint to a unit based on its faction ID.
 * Uses data/factions.json for the tint mapping.
 *
 * @param {number} factionId
 * @param {object} [factionsData] - optional factions.json data
 * @returns {object} tint info
 */
export function getFactionTintForId(factionId, factionsData) {
  if (factionsData && factionsData.factions) {
    const f = factionsData.factions.find(f => f.id === factionId);
    if (f && f.tint) {
      return { factionId, name: f.name, hex: f.tint, team: f.team || 'neutral' };
    }
  }
  // Fallback: deterministic tint from faction ID
  const palette = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad', '#1abc9c'];
  const hex = palette[(factionId - 100) % palette.length];
  return { factionId, name: `Faction ${factionId}`, hex, team: 'neutral' };
}

// ============================================================================
// C6. Turn / Order Tracking
// ============================================================================

/**
 * Get the current order pool for a team.
 * Uses orders.pools and orders.sources.
 *
 * @param {object} state - game state {units, orders, groupOrders, lieutenantOrders, ...}
 * @param {number} team - 0 or 1
 * @returns {{regular: number, lieutenant: number, groups: object}}
 */
export function getOrderPool(state, team) {
  O.ensureGroups(state);
  // Read from state.orders as the authoritative pool count
  const regular = state.orders?.[team] ?? 0;
  const lieutenant = state.lieutenantOrders?.[team] ?? 0;
  // Group breakdown from groupOrders (may be empty if no units)
  const groups = {};
  const groupOrders = state.groupOrders?.[team] || {};
  for (const g of Object.keys(groupOrders)) {
    groups[g] = groupOrders[g];
  }
  return { regular, lieutenant, groups };
}

/**
 * Get available orders for a unit.
 * Uses orders.sources.
 *
 * @param {object} state
 * @param {object} unit
 * @returns {Array<{key: string, label: string}>}
 */
export function getUnitOrders(state, unit) {
  O.ensureGroups(state);
  return O.sources(state, unit).map(([key, label]) => ({ key, label }));
}

/**
 * Spend an order for a unit.
 * Uses orders.spend.
 *
 * @param {object} state
 * @param {object} unit
 * @param {string} orderKey - 'regular', 'lieutenant', 'irregular', 'impetuous', etc.
 * @returns {boolean} true if spent
 */
export function spendOrder(state, unit, orderKey) {
  return O.spend(state, unit, orderKey);
}

/**
 * Refresh the order pool for a team at the start of a turn.
 * Uses orders.refresh.
 *
 * @param {object} state
 * @param {number} team
 */
export function refreshOrders(state, team) {
  O.refresh(state, team);
}

/**
 * Get the turn state summary for the widget display.
 * @param {object} state
 * @returns {{round: number, activeTeam: number, phase: string, orderPools: object}}
 */
export function getTurnSummary(state) {
  return {
    round: state.round || 1,
    activeTeam: state.activeTeam ?? 0,
    phase: state.phase || 'Move',
    orderPools: {
      0: getOrderPool(state, 0),
      1: getOrderPool(state, 1),
    },
  };
}

/**
 * Initialize a new turn state for a match.
 * @param {number} teamCount - 2 for standard match
 * @param {number} regularOrders - orders per team per round
 * @param {number} lieutenantOrders - lieutenant orders per team per round
 * @returns {object} initial state
 */
export function createTurnState(teamCount = 2, regularOrders = 12, lieutenantOrders = 1) {
  const state = {
    round: 1,
    activeTeam: 0,
    phase: 'Active Turn',
    orders: [regularOrders, regularOrders],
    lieutenantOrders: [lieutenantOrders, lieutenantOrders],
    groupOrders: [{ 1: regularOrders }, { 1: regularOrders }],
    units: [],
  };
  O.ensureGroups(state);
  return state;
}

/**
 * Advance to the next turn/phase.
 * @param {object} state
 * @returns {object} updated state
 */
export function advanceTurn(state) {
  // If active team is 0, switch to team 1
  if (state.activeTeam === 0) {
    state.activeTeam = 1;
    state.phase = 'Active Turn';
  } else {
    // End round, start next
    state.round++;
    state.activeTeam = 0;
    state.phase = 'Active Turn';
    // Refresh order pools for new round
    refreshOrders(state, 0);
    refreshOrders(state, 1);
  }
  return state;
}

// ============================================================================
// Combined tool: full pre-attack check
// ============================================================================

/**
 * Run a full pre-attack check: LoF, range, rangeband, and eligibility.
 * This is the combined tool the combat widget uses before rolling.
 *
 * @param {object} attacker
 * @param {object} target
 * @param {object} weapon - weapon spec with bands
 * @param {Array} units
 * @param {Array} terrain
 * @returns {{lof: object, range: object, eligible: boolean, canAttack: boolean, reason: string}}
 */
export function preAttackCheck(attacker, target, weapon, units, terrain) {
  const lof = checkLoF(attacker, target, terrain);
  const dist = measureEdgeDistance(attacker, target);
  const band = getRangeband(dist);
  const rangeMod = getRangeModifier(weapon, dist);

  // Check eligibility (units in LoF)
  const targets = getLoFTargets(attacker, [attacker], units, terrain);
  const targetInfo = targets.find(t => t.id === target.id);
  const eligible = targetInfo ? targetInfo.lof : false;

  let reason;
  let canAttack = false;
  if (!lof.visible) {
    reason = `No LoF: ${lof.reason}`;
  } else if (rangeMod === null) {
    reason = `Target out of range (${dist.toFixed(1)}" > max)`;
  } else if (!eligible) {
    reason = 'Target not eligible for ARO';
  } else {
    canAttack = true;
    reason = `In range (${band.name}, mod ${rangeMod}), clear LoF`;
  }

  return {
    lof,
    range: { distance: dist, band, rangeMod },
    eligible,
    canAttack,
    reason,
  };
}
