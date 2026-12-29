// State Bridge — maps Ironfield piece state to rules unit state and back.
//
// This is the critical integration layer between Ironfield's native engine
// (objects, health, turns, score modules) and the pure-JS rules modules
// (src/rules/). It handles:
//   - Coordinate conversion (Ironfield xIn/yIn → rules x/y)
//   - Team mapping (Ironfield colour → rules team index)
//   - State mapping (Ironfield health/wound → rules states[] array)
//   - Turn state tracking (Ironfield turns module ↔ rules order pools)
//   - Piece ID mapping (Ironfield piece ID ↔ rules unit ID)

// ============================================================================
// Coordinate Conversion
// ============================================================================

/**
 * Ironfield uses xIn/yIn with top-left origin. The rules functions use
 * x/y with the same origin and range (0 to tableWidth/Height). No
 * conversion is needed for standard 48×48 tables, but the bridge
 * provides normalization for tables of different sizes.
 *
 * @param {object} ironfieldPos - { xIn, yIn } from Ironfield
 * @param {number} [tableWidth=48] - table width in inches
 * @param {number} [tableHeight=48] - table height in inches
 * @returns {{x: number, y: number, z: number}} rules coordinates
 */
export function toRulesCoords(ironfieldPos, tableWidth = 48, tableHeight = 48) {
  return {
    x: ironfieldPos.xIn ?? ironfieldPos.x ?? 0,
    y: ironfieldPos.yIn ?? ironfieldPos.y ?? 0,
    z: ironfieldPos.z ?? 0,
  };
}

/**
 * Convert rules coordinates back to Ironfield piece position format.
 *
 * @param {{x: number, y: number, z?: number}} rulesPos - rules coordinates
 * @returns {{xIn: number, yIn: number, z: number}} Ironfield position
 */
export function toIronfieldPos(rulesPos) {
  return {
    xIn: rulesPos.x,
    yIn: rulesPos.y,
    z: rulesPos.z ?? 0,
  };
}

// ============================================================================
// Team Mapping
// ============================================================================

/**
 * Ironfield team colours to rules team indices.
 * Ironfield uses 'blue', 'red', 'green', 'neutral' etc.
 * Rules use 0 (side A / blue) and 1 (side B / red).
 */
export const TEAM_MAP = {
  blue: 0,
  red: 1,
  green: -1,
  neutral: -1,
  gold: -1,
  violet: -1,
  teal: -1,
};

/**
 * Map Ironfield team colour to rules team index.
 * @param {string} colour - Ironfield team colour
 * @returns {number} 0, 1, or -1 (neutral)
 */
export function teamToIndex(colour) {
  return TEAM_MAP[colour] ?? TEAM_MAP[colour.toLowerCase()] ?? -1;
}

/**
 * Map rules team index back to Ironfield team colour.
 * @param {number} index - 0 or 1
 * @returns {string} Ironfield team colour
 */
export function indexToTeam(index) {
  return index === 0 ? 'blue' : index === 1 ? 'red' : 'neutral';
}

// ============================================================================
// State Mapping
// ============================================================================

/**
 * Ironfield health states to rules states[] entries.
 * Ironfield health module tracks HP/wounds; rules use a states[] array
 * with string flags like 'prone', 'camouflaged', 'unconscious', etc.
 */
export const HEALTH_TO_STATES = {
  conscious: [],
  wounded: [],
  unconscious: ['unconscious'],
  dead: ['dead'],
  stunned: ['stunned'],
  prone: ['prone'],
};

/**
 * Convert Ironfield piece health data to rules states array.
 *
 * @param {object} ironfieldPiece - Ironfield piece with health data
 * @returns {string[]} rules states array
 */
export function healthToStates(ironfieldPiece) {
  const states = [...(ironfieldPiece.states || [])];
  const health = ironfieldPiece.health || ironfieldPiece;

  // Map health state to rules states
  if (health.state && HEALTH_TO_STATES[health.state]) {
    for (const s of HEALTH_TO_STATES[health.state]) {
      if (!states.includes(s)) states.push(s);
    }
  }

  // Prone is a physical stance, not a health state
  if (health.prone) {
    if (!states.includes('prone')) states.push('prone');
  }

  return states;
}

/**
 * Convert rules states array to Ironfield health/state data.
 *
 * @param {string[]} rulesStates - rules states array
 * @param {object} [ironfieldPiece] - existing Ironfield piece (optional)
 * @returns {object} Ironfield piece with updated health/state fields
 */
export function statesToHealth(rulesStates, ironfieldPiece = {}) {
  const states = [...rulesStates];

  // Extract health-relevant states
  let healthState = 'conscious';
  if (states.includes('dead')) healthState = 'dead';
  else if (states.includes('unconscious')) healthState = 'unconscious';
  else if (states.includes('stunned')) healthState = 'stunned';

  return {
    ...ironfieldPiece,
    states: states.filter(s => !['dead', 'unconscious', 'stunned', 'prone'].includes(s)),
    health: {
      ...(ironfieldPiece.health || {}),
      state: healthState,
      prone: states.includes('prone'),
    },
  };
}

// ============================================================================
// Piece Adapter
// ============================================================================

/**
 * Convert an Ironfield piece to a rules unit object.
 *
 * This is the core adapter that transforms Ironfield's piece format
 * (from the objects/health modules) into the format the rules functions
 * expect ({x, y, z, team, states, hp, weapon, bs, cc, ...}).
 *
 * @param {object} piece - Ironfield piece object
 * @param {object} [profile] - unit profile data (from army-catalog)
 * @returns {object} rules unit object
 */
export function pieceToUnit(piece, profile = {}) {
  const pos = toRulesCoords(piece);
  const team = teamToIndex(piece.team);

  // Build the rules unit from Ironfield piece + profile
  const unit = {
    id: piece.id,
    name: piece.label || profile.name || piece.id,
    team,
    x: pos.x,
    y: pos.y,
    z: pos.z,
    facing: piece.facing || 0,
    prone: piece.health?.prone || (piece.states || []).includes('prone'),
    states: healthToStates(piece),
    hp: profile.hp || piece.health?.hp || 1,
    maxhp: profile.maxhp || piece.health?.maxhp || 1,
    // Profile attributes (from army-catalog data)
    mov: profile.mov || profile.move || [6, 6],
    bs: profile.bs ?? 10,
    cc: profile.cc ?? 10,
    ph: profile.ph ?? 10,
    wip: profile.wip ?? 10,
    arm: profile.arm ?? 0,
    bts: profile.bts ?? 0,
    s: profile.s || piece.diameterIn || 1.6,
    // Skills and equipment from profile
    skills: profile.skills || [],
    equip: profile.equip || [],
    weapons: profile.weapons || [],
    loadout: profile.loadout || [],
    // Combat group (fireteam membership)
    combatGroup: piece.combatGroup || 1,
    controllerId: piece.controllerId || null,
    // Special flags
    isDecoy: piece.isDecoy || false,
    isDeployable: piece.isDeployable || false,
    peripheral: piece.peripheral || false,
    offTable: piece.offTable || false,
    deploymentPending: piece.deploymentPending || false,
    // Hacking
    hackable: profile.hackable || false,
    hacker: profile.hacker || false,
    hackingDevice: profile.hackingDevice || null,
    repeater: profile.repeater || false,
  };

  return unit;
}

/**
 * Convert a rules unit back to an Ironfield piece object.
 * Used when the controller needs to write unit state back to the table.
 *
 * @param {object} unit - rules unit object
 * @param {object} [ironfieldPiece] - existing Ironfield piece (optional)
 * @returns {object} Ironfield piece with updated state
 */
export function unitToPiece(unit, ironfieldPiece = {}) {
  const pos = toIronfieldPos(unit);

  return {
    ...ironfieldPiece,
    id: unit.id,
    label: unit.name,
    team: indexToTeam(unit.team),
    xIn: pos.xIn,
    yIn: pos.yIn,
    z: pos.z,
    facing: unit.facing || 0,
    states: unit.states || [],
    health: {
      ...(ironfieldPiece.health || {}),
      hp: unit.hp,
      maxhp: unit.maxhp,
      state: unit.states.includes('dead') ? 'dead' :
             unit.states.includes('unconscious') ? 'unconscious' :
             unit.states.includes('stunned') ? 'stunned' : 'conscious',
      prone: unit.prone || unit.states.includes('prone'),
    },
    combatGroup: unit.combatGroup || 1,
    controllerId: unit.controllerId || null,
  };
}

// ============================================================================
// Game State Bridge
// ============================================================================

/**
 * Game state bridge — tracks the full game state for the rules engine.
 *
 * Maintains:
 *   - units: Map of unit ID → rules unit
 *   - terrain: array of terrain pieces (from Ironfield terrain module)
 *   - objectives: array of mission objectives
 *   - turn: current turn state (round, phase, active team)
 *   - orderPools: order pools per team
 *   - aros: pending ARO declarations
 *
 * The bridge is the single source of truth that both Ironfield widgets
 * and rules functions read from and write to.
 */
export class GameStateBridge {
  constructor(options = {}) {
    this.tableWidth = options.tableWidth || 48;
    this.tableHeight = options.tableHeight || 48;
    this.units = new Map();
    this.terrain = [];
    this.objectives = [];
    this.turn = {
      round: 1,
      phase: 'deployment', // 'deployment', 'tactical', 'active', 'reactive'
      activeTeam: null,
      activeUnit: null,
    };
    this.orderPools = {
      0: [],
      1: [],
    };
    this.aros = [];
    this.scenario = null;
    this.scoring = { op: { 0: 0, 1: 0 }, vp: { 0: 0, 1: 0 } };
  }

  /**
   * Load units from Ironfield pieces.
   * @param {object[]} ironfieldPieces - pieces from Ironfield objects module
   * @param {object} [profiles] - map of unit ID → profile data
   */
  loadUnits(ironfieldPieces, profiles = {}) {
    this.units.clear();
    for (const piece of ironfieldPieces) {
      const profile = profiles[piece.id] || profiles[piece.label] || {};
      const unit = pieceToUnit(piece, profile);
      this.units.set(unit.id, unit);
    }
  }

  /**
   * Get a unit by ID.
   * @param {string} id - unit ID
   * @returns {object|null}
   */
  getUnit(id) {
    return this.units.get(id) || null;
  }

  /**
   * Get all units for a team.
   * @param {number} team - 0 or 1
   * @returns {object[]}
   */
  getUnits(team) {
    const units = [];
    for (const u of this.units.values()) {
      if (team === undefined || u.team === team) units.push(u);
    }
    return units;
  }

  /**
   * Write a unit's state back to Ironfield format.
   * @param {string} id - unit ID
   * @returns {object|null} Ironfield piece
   */
  getIronfieldPiece(id) {
    const unit = this.units.get(id);
    if (!unit) return null;
    return unitToPiece(unit);
  }

  /**
   * Update a unit's position and state.
   * @param {string} id - unit ID
   * @param {object} changes - { x, y, z, facing, states, hp, ... }
   */
  updateUnit(id, changes) {
    const unit = this.units.get(id);
    if (!unit) return false;
    Object.assign(unit, changes);
    if (changes.states) {
      unit.states = [...changes.states];
      unit.prone = changes.states.includes('prone');
    }
    return true;
  }

  /**
   * Set up the turn state.
   * @param {number} round - round number
   * @param {number} activeTeam - 0 or 1
   */
  startTurn(round, activeTeam) {
    this.turn.round = round;
    this.turn.phase = 'tactical';
    this.turn.activeTeam = activeTeam;
    this.recalculateOrderPools(activeTeam);
  }

  /**
   * Recalculate order pools for a team (from rules orders.js).
   * @param {number} team - 0 or 1
   */
  recalculateOrderPools(team) {
    const teamUnits = this.getUnits(team).filter(u => !u.offTable && !u.deploymentPending);
    const pool = [];
    for (const u of teamUnits) {
      const count = u.regularOrderCount ?? 1;
      for (let i = 0; i < count; i++) {
        pool.push({ type: 'regular', unitId: u.id });
      }
    }
    this.orderPools[team] = pool;
  }

  /**
   * Serialize the full game state for saving/network sync.
   * @returns {object} serializable state
   */
  serialize() {
    return {
      tableWidth: this.tableWidth,
      tableHeight: this.tableHeight,
      turn: { ...this.turn },
      units: Array.from(this.units.values()).map(u => ({ ...u })),
      terrain: this.terrain.map(t => ({ ...t })),
      objectives: this.objectives.map(o => ({ ...o })),
      orderPools: {
        0: [...(this.orderPools[0] || [])],
        1: [...(this.orderPools[1] || [])],
      },
      scoring: {
        op: { ...this.scoring.op },
        vp: { ...this.scoring.vp },
      },
      scenario: this.scenario,
    };
  }

  /**
   * Deserialize game state from a saved/synced object.
   * @param {object} data - serialized state
   */
  deserialize(data) {
    this.tableWidth = data.tableWidth || 48;
    this.tableHeight = data.tableHeight || 48;
    this.turn = { ...data.turn };
    this.units.clear();
    for (const u of (data.units || [])) {
      this.units.set(u.id, u);
    }
    this.terrain = (data.terrain || []).map(t => ({ ...t }));
    this.objectives = (data.objectives || []).map(o => ({ ...o }));
    this.orderPools = {
      0: [...(data.orderPools?.[0] || [])],
      1: [...(data.orderPools?.[1] || [])],
    };
    this.scoring = {
      op: { ...(data.scoring?.op || { 0: 0, 1: 0 }) },
      vp: { ...(data.scoring?.vp || { 0: 0, 1: 0 }) },
    };
    this.scenario = data.scenario || null;
  }
}
