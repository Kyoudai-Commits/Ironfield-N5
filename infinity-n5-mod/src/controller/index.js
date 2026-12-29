// Extension Entry Point — the single integration surface Ironfield calls.
//
// This is the controller that wires the 68 pure-JS rules modules to
// Ironfield's native engine modules. It:
//   1. Registers the extension with Ironfield
//   2. Declares required engine modules
//   3. Initializes the GameStateBridge
//   4. Exposes action handlers for widgets to call
//   5. Provides hub/widget/page definitions for the Ironfield UI
//
// Architecture:
//   Ironfield widget code → controller action → rules function → controller → Ironfield API

import { GameStateBridge, pieceToUnit, unitToPiece, toRulesCoords, toIronfieldPos } from './state-bridge.js';
// Rules modules are loaded optionally: PR #3 merged this controller
// without the src/rules/ tree, so static imports crashed at load time
// (ERR_MODULE_NOT_FOUND). Each module is now null when absent, and every
// rules-dependent method below returns an explicit missing-module error
// instead of fabricating a result. See ./rules-loader.js.
import { loadOptionalRulesModules, missingRulesError, rulesStatusOf } from './rules-loader.js';

const RULES_NAMES = [
  'engine', 'combat', 'movement', 'orders', 'states', 'fireteams', 'mission',
  'scenario-tools', 'mission-maps', 'itc-tournament', 'army-catalog',
  'hidden-placement', 'airborne', 'model-management', 'table-tools',
  'table-tools-ext', 'advanced-tools',
];
const _rules = await loadOptionalRulesModules(RULES_NAMES);
const [engine, combat, movement, _orders, states, _fireteams, mission,
  _scenarioTools, missionMaps, _itcTournament, _armyCatalog, _hiddenPlacement,
  _airborne, _modelManagement, _tableTools, _tableToolsExt,
  _advancedTools] = _rules;

/** Which rules modules are actually present in this repo. */
export const RULES_STATUS = rulesStatusOf(RULES_NAMES, _rules);

// ============================================================================
// Extension Registration
// ============================================================================

/**
 * The Infinity N5 extension controller.
 *
 * This object is the entry point Ironfield calls when the extension loads.
 * It provides the hub definition, widget definitions, and action handlers.
 */
export class InfinityN5Controller {
  constructor(options = {}) {
    this.bridge = new GameStateBridge({
      tableWidth: options.tableWidth || 48,
      tableHeight: options.tableHeight || 48,
    });
    this.profiles = new Map();
    this.activeAction = null;
    this.ironsfieldAPI = null; // set by Ironfield at runtime
  }

  /**
   * Initialize the extension with Ironfield's API surface.
   * Called by Ironfield when the extension loads.
   *
   * @param {object} api - Ironfield extension API
   *   Expected: { objects, health, turns, dice, measure, sight, terrain,
   *              score, objectives, deployment, transports, auras, cards,
   *              replay, lobby, network, chat, models, army }
   */
  init(api) {
    this.ironsfieldAPI = api;
    // Widget/hub registration is handled via getExtensionUI() at load time
    // No direct Ironfield API calls needed here — the hub and widget
    // definitions are data structures Ironfield reads.
  }

  /**
   * Get the Ironfield API (for widget code to call).
   * @returns {object|null}
   */
  getAPI() {
    return this.ironsfieldAPI;
  }

  // ===========================================================================
  // Table State Management
  // ===========================================================================

  /**
   * Load all pieces from Ironfield's objects module into the bridge.
   * @param {object[]} pieces - Ironfield pieces
   * @param {object} [profilesMap] - unit profile data by ID
   */
  loadTable(pieces, profilesMap = {}) {
    this.bridge.loadUnits(pieces, profilesMap);
    return this.bridge.serialize();
  }

  /**
   * Get all units as Ironfield pieces for display.
   * @returns {object[]}
   */
  getTablePieces() {
    return Array.from(this.bridge.units.values()).map(u => unitToPiece(u));
  }

  /**
   * Update a piece's position on the table.
   * Uses Ironfield's objects module to move the piece.
   *
   * @param {string} pieceId - Ironfield piece ID
   * @param {{xIn: number, yIn: number}} position - new position
   * @returns {{ok: boolean, error?: string}}
   */
  movePiece(pieceId, position) {
    const unit = this.bridge.getUnit(pieceId);
    if (!unit) return { ok: false, error: 'Unknown unit' };

    const coords = toRulesCoords(position, this.bridge.tableWidth, this.bridge.tableHeight);

    if (!engine?.validPosition) return { ok: false, error: missingRulesError('engine') };

    // Validate position with rules engine
    const tableUnits = this.bridge.getUnits().filter(u => u.id !== pieceId);
    const terrain = this.bridge.terrain;
    const error = engine.validPosition(unit, coords, tableUnits, terrain);
    if (error) return { ok: false, error };

    // Update the unit
    this.bridge.updateUnit(pieceId, { x: coords.x, y: coords.y, z: coords.z });

    // Write back to Ironfield
    if (this.ironsfieldAPI?.objects?.move) {
      this.ironsfieldAPI.objects.move(pieceId, toIronfieldPos(coords));
    }

    return { ok: true };
  }

  // ===========================================================================
  // Turn Management
  // ===========================================================================

  /**
   * Start a new turn for the active team.
   * Uses Ironfield's turns module.
   *
   * @param {number} round - round number (1-3)
   * @param {number} team - 0 (blue) or 1 (red)
   * @returns {{ok: boolean, orderPool?: object[]}}
   */
  startTurn(round, team) {
    this.bridge.startTurn(round, team);

    if (this.ironsfieldAPI?.turns?.setActive) {
      this.ironsfieldAPI.turns.setActive(team === 0 ? 'blue' : 'red', round);
    }

    return { ok: true, orderPool: this.bridge.orderPools[team] };
  }

  /**
   * Assign an order to a unit (spend from order pool).
   *
   * @param {string} unitId - unit to activate
   * @param {string} orderType - 'regular' | 'irregular' | 'lieutenant' | 'tactical'
   * @returns {{ok: boolean, error?: string}}
   */
  assignOrder(unitId, orderType = 'regular') {
    const unit = this.bridge.getUnit(unitId);
    if (!unit) return { ok: false, error: 'Unknown unit' };

    if (!states?.active) return { ok: false, error: missingRulesError('states') };

    // Check unit can act
    if (!states.active(unit)) return { ok: false, error: 'Unit not active' };
    if (unit.offTable) return { ok: false, error: 'Unit off table' };

    // Spend the order
    const pool = this.bridge.orderPools[unit.team];
    const orderIndex = pool.findIndex(o => o.unitId === unitId && o.type === orderType);
    if (orderIndex < 0) return { ok: false, error: 'No orders available' };

    pool.splice(orderIndex, 1);
    this.bridge.turn.activeUnit = unitId;
    this.bridge.turn.phase = 'active';

    return { ok: true };
  }

  /**
   * End the current turn.
   * @returns {{ok: boolean}}
   */
  endTurn() {
    this.bridge.turn.phase = 'reactive';
    this.bridge.turn.activeUnit = null;
    if (this.ironsfieldAPI?.turns?.passTurn) {
      this.ironsfieldAPI.turns.passTurn();
    }
    return { ok: true };
  }

  // ===========================================================================
  // Movement
  // ===========================================================================

  /**
   * Validate and execute a movement action.
   * Uses Ironfield's measure/movement modules for the physical move
   * and rules movement.js for validation.
   *
   * @param {string} unitId - unit to move
   * @param {{xIn: number, yIn: number}[]} path - movement path (Ironfield positions)
   * @returns {{ok: boolean, error?: string, validPath?: object[]}}
   */
  moveUnit(unitId, path) {
    const unit = this.bridge.getUnit(unitId);
    if (!unit) return { ok: false, error: 'Unknown unit' };

    // Convert path to rules coordinates
    const rulesPath = path.map(p => toRulesCoords(p, this.bridge.tableWidth, this.bridge.tableHeight));

    if (!movement?.validatePath) return { ok: false, error: missingRulesError('movement') };

    // Validate with rules engine
    const tableUnits = this.bridge.getUnits().filter(u => u.id !== unitId);
    const result = movement.validatePath(unit, rulesPath, tableUnits, this.bridge.terrain);
    if (result.error) return { ok: false, error: result.error };

    // Execute the move
    const finalPos = rulesPath[rulesPath.length - 1];
    this.bridge.updateUnit(unitId, {
      x: finalPos.x,
      y: finalPos.y,
      z: finalPos.z,
      prone: result.prone ?? unit.prone,
    });

    // Write to Ironfield
    if (this.ironsfieldAPI?.objects?.move) {
      this.ironsfieldAPI.objects.move(unitId, toIronfieldPos(finalPos));
    }
    if (this.ironsfieldAPI?.movement?.setTrail) {
      this.ironsfieldAPI.movement.setTrail(unitId, path);
    }

    return { ok: true, validPath: rulesPath };
  }

  // ===========================================================================
  // Combat
  // ===========================================================================

  /**
   * Declare and resolve a combat attack.
   * Uses Ironfield's dice module for rolls and health module for wounds.
   *
   * @param {string} attackerId - attacking unit ID
   * @param {string} targetId - target unit ID
   * @param {string} weaponId - weapon to use
   * @param {object} [options] - { burst, mode, ammunition }
   * @returns {{ok: boolean, error?: string, result?: object}}
   */
  resolveAttack(attackerId, targetId, weaponId, options = {}) {
    const attacker = this.bridge.getUnit(attackerId);
    const target = this.bridge.getUnit(targetId);
    if (!attacker || !target) return { ok: false, error: 'Unknown unit' };

    // Find weapon profile
    const weapon = attacker.weapons?.find(w => w.id === weaponId || w.name === weaponId);
    if (!weapon) return { ok: false, error: 'Unknown weapon' };

    if (!combat?.attackSpec) return { ok: false, error: missingRulesError('combat') };

    // Validate attack with rules engine
    const result = combat.attackSpec(attacker, target, weapon, this.bridge.terrain);
    if (result.reason) return { ok: false, error: result.reason };

    // Roll dice via Ironfield dice module
    let diceResults = [];
    if (this.ironsfieldAPI?.dice?.roll) {
      const diceCount = result.attackDice || 1;
      diceResults = this.ironsfieldAPI.dice.roll(diceCount, { label: `${attacker.name} → ${target.name}` });
    } else {
      // Fallback: generate dice locally
      diceResults = Array.from({ length: result.attackDice || 1 }, () => Math.floor(Math.random() * 20) + 1);
    }

    // Resolve with rules engine
    const resolution = combat.rollAttack(attacker, target, result, diceResults);

    // Apply wounds via Ironfield health module
    if (resolution.hits > 0 && this.ironsfieldAPI?.health?.applyDamage) {
      this.ironsfieldAPI.health.applyDamage(targetId, resolution.hits);
      const updatedTarget = this.bridge.getUnit(targetId);
      if (updatedTarget) {
        updatedTarget.hp -= resolution.hits;
        if (updatedTarget.hp <= 0) {
          updatedTarget.states = [...updatedTarget.states, 'unconscious'];
          updatedTarget.hp = 0;
        }
      }
    }

    return { ok: true, result: resolution };
  }

  // ===========================================================================
  // Deployment
  // ===========================================================================

  /**
   * Deploy a unit to the table.
   * Validates deployment position and places the piece.
   *
   * @param {string} unitId - unit to deploy
   * @param {{xIn: number, yIn: number}} position - deployment position
   * @returns {{ok: boolean, error?: string}}
   */
  deployUnit(unitId, position) {
    const unit = this.bridge.getUnit(unitId);
    if (!unit) return { ok: false, error: 'Unknown unit' };

    const coords = toRulesCoords(position, this.bridge.tableWidth, this.bridge.tableHeight);
    const tableUnits = this.bridge.getUnits().filter(u => u.id !== unitId && !u.deploymentPending);

    if (!mission?.deploymentError) return { ok: false, error: missingRulesError('mission') };

    // Validate deployment
    const error = mission.deploymentError(unit, coords, tableUnits, this.bridge.terrain, this.bridge.objectives);
    if (error) return { ok: false, error };

    // Deploy the unit
    this.bridge.updateUnit(unitId, {
      x: coords.x,
      y: coords.y,
      z: coords.z,
      offTable: false,
      deploymentPending: false,
    });

    // Write to Ironfield
    if (this.ironsfieldAPI?.objects?.place) {
      this.ironsfieldAPI.objects.place(unitId, toIronfieldPos(coords));
    }

    return { ok: true };
  }

  // ===========================================================================
  // Map Loading
  // ===========================================================================

  /**
   * Load an IGL map layout and place terrain on the table.
   *
   * @param {string} mapId - IGL map ID from data/igl-maps.json
   * @returns {{ok: boolean, error?: string, terrainCount?: number}}
   */
  loadMap(mapId) {
    if (!missionMaps) return { ok: false, error: missingRulesError('mission-maps') };
    // PR #3 code/tests use the triple-L spelling getIGLLMap; accept either.
    const getMap = missionMaps.getIGLLMap || missionMaps.getIGLMap || missionMaps.getMap;
    if (!getMap) return { ok: false, error: missingRulesError('mission-maps') };
    const map = getMap.call(missionMaps, mapId);
    if (!map) return { ok: false, error: `Unknown map: ${mapId}` };

    // Place terrain via Ironfield terrain module
    let placed = 0;
    for (const piece of map.terrain) {
      if (this.ironsfieldAPI?.terrain?.place) {
        this.ironsfieldAPI.terrain.place({
          id: piece.id,
          label: piece.kind,
          team: 'neutral',
          shape: piece.kind === 'building' ? 'box' : 'disc',
          xIn: piece.x,
          yIn: piece.y,
          widthIn: piece.w,
          heightIn: piece.h,
        });
      }
      placed++;
    }

    // Store terrain in bridge
    this.bridge.terrain = map.terrain.map(t => ({ ...t }));
    this.bridge.tableWidth = map.tableWidth;
    this.bridge.tableHeight = map.tableHeight;

    return { ok: true, terrainCount: placed };
  }

  // ===========================================================================
  // Scoring
  // ===========================================================================

  /**
   * Calculate and update scoring.
   * Uses Ironfield's score module.
   *
   * @param {number} team - 0 or 1
   * @param {number} opPoints - objective points
   * @param {number} vpPoints - victory points
   */
  updateScore(team, opPoints, vpPoints) {
    this.bridge.scoring.op[team] += opPoints;
    this.bridge.scoring.vp[team] += vpPoints;

    if (this.ironsfieldAPI?.score?.update) {
      this.ironsfieldAPI.score.update({
        blue: { op: this.bridge.scoring.op[0], vp: this.bridge.scoring.vp[0] },
        red: { op: this.bridge.scoring.op[1], vp: this.bridge.scoring.vp[1] },
      });
    }

    return { ok: true, score: { ...this.bridge.scoring } };
  }

  // ===========================================================================
  // State Sync (Online Play)
  // ===========================================================================

  /**
   * Serialize game state for network transmission.
   * @returns {object}
   */
  getSyncState() {
    return this.bridge.serialize();
  }

  /**
   * Apply remote game state (from opponent).
   * @param {object} state - serialized state from remote
   */
  applySyncState(state) {
    this.bridge.deserialize(state);
    // Refresh Ironfield table display
    if (this.ironsfieldAPI?.objects?.refresh) {
      this.ironsfieldAPI.objects.refresh();
    }
  }
}

// ============================================================================
// Hub and Widget Definitions
// ============================================================================

/**
 * The Ironfield hub definition — menu, sidebar, and pages.
 * This tells Ironfield what UI to show when the extension loads.
 */
export const HUB_DEFINITION = {
  heading: 'Infinity N5',
  menu: [
    'mission', 'deploy', 'turn', 'combat', 'maps', 'army', 'tournament', 'help',
  ],
  sidebar: [
    'order-pool', 'turn-tracker', 'objective-tracker', 'dice-tray', 'model-panel',
  ],
  pages: [
    {
      id: 'mission',
      title: 'Mission',
      body: 'Select a mission type, army points, and map. Generate the deployment zones and start the game.',
      controls: [
        { kind: 'choice', label: 'Mission', options: ['hardlock', 'corporate-appropriation', 'crossing-lines', 'annihilation', 'battleground'] },
        { kind: 'counter', label: 'Army Points', start: 150, max: 400 },
        { kind: 'action', label: 'Generate Mission' },
      ],
    },
    {
      id: 'deploy',
      title: 'Deployment',
      body: 'Deploy your units within the deployment zone. Use snap points for precise placement.',
      controls: [
        { kind: 'action', label: 'Start Deployment' },
        { kind: 'action', label: 'End Deployment' },
      ],
    },
    {
      id: 'turn',
      title: 'Turn Tracker',
      body: 'Active Turn and Reactive Turn management. Order pools update each turn.',
      controls: [
        { kind: 'action', label: 'Start Turn' },
        { kind: 'action', label: 'Pass Turn' },
      ],
    },
    {
      id: 'combat',
      title: 'Combat',
      body: 'Declare attacks, roll dice, and resolve combat with full ARO support.',
      controls: [
        { kind: 'action', label: 'Declare Attack' },
        { kind: 'action', label: 'Declare ARO' },
      ],
    },
    {
      id: 'maps',
      title: 'Maps',
      body: 'Load from 220 map layouts: 15 procedural maps and 205 Infinity Global League tournament maps.',
      controls: [
        { kind: 'action', label: 'Load IGL Map' },
        { kind: 'action', label: 'Generate Terrain' },
      ],
    },
    {
      id: 'army',
      title: 'Army',
      body: 'Import army lists, match models to stand-ins, and manage unit profiles.',
      controls: [
        { kind: 'action', label: 'Import Army' },
        { kind: 'action', label: 'Match Models' },
      ],
    },
    {
      id: 'tournament',
      title: 'Tournament',
      body: 'ITC tournament mode: objective decks, scoresheets, tiebreaks, and round management.',
      controls: [
        { kind: 'action', label: 'Start Tournament' },
        { kind: 'action', label: 'Draw Objectives' },
      ],
    },
    {
      id: 'help',
      title: 'Help',
      body: 'Rules reference, tutorials, and update log.',
      controls: [
        { kind: 'action', label: 'Search Rules' },
        { kind: 'action', label: 'Open Tutorial' },
      ],
    },
  ],
};

/**
 * Table display definitions — dockable displays on the table edge.
 */
export const TABLE_DISPLAYS = [
  { kind: 'turn', title: 'Turn', dock: 'sw', xIn: 0.5, yIn: 0.5, widthIn: 6 },
  { kind: 'score', title: 'Score', dock: 'se', xIn: 0.5, yIn: 0.5, widthIn: 6 },
  { kind: 'label', title: 'Objective', dock: 'nw', xIn: 0.5, yIn: 0.5, widthIn: 8 },
];

/**
 * Register all widgets with Ironfield.
 * Each widget has label, position, and code (the controller calls).
 */
export function registerWidgets() {
  // Widgets are registered via Ironfield's API at runtime
  // The widget code calls back into the controller's action handlers
}

/**
 * Register the hub with Ironfield.
 */
export function registerHub() {
  // Hub is registered via Ironfield's API at runtime
}
