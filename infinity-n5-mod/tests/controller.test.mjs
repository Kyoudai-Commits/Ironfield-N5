// Tests for the Ironfield Controller Integration Layer
//
// Verifies the state bridge, action handlers, and widget definitions
// that wire the pure-JS rules modules to Ironfield's native engine.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  toRulesCoords,
  toIronfieldPos,
  teamToIndex,
  indexToTeam,
  healthToStates,
  statesToHealth,
  pieceToUnit,
  unitToPiece,
  GameStateBridge,
} from '../src/controller/state-bridge.js';
import {
  InfinityN5Controller,
  HUB_DEFINITION,
  TABLE_DISPLAYS,
} from '../src/controller/index.js';
import {
  createActionRegistry,
} from '../src/controller/action-handlers.js';
import {
  WIDGET_REGISTRY,
  getWidget,
  getAllWidgets,
  getHub,
  getTableDisplays,
  getExtensionUI,
} from '../src/controller/widgets.js';

// ============================================================================
// State Bridge: Coordinate Conversion
// ============================================================================

describe('Controller.1 State Bridge — Coordinate Conversion', () => {
  test('toRulesCoords converts xIn/yIn to x/y', () => {
    const result = toRulesCoords({ xIn: 10, yIn: 20 });
    assert.equal(result.x, 10);
    assert.equal(result.y, 20);
    assert.equal(result.z, 0);
  });

  test('toRulesCoords handles both xIn and x keys', () => {
    assert.equal(toRulesCoords({ xIn: 5 }).x, 5);
    assert.equal(toRulesCoords({ x: 5 }).x, 5);
  });

  test('toIronfieldPos converts x/y back to xIn/yIn', () => {
    const result = toIronfieldPos({ x: 10, y: 20, z: 2 });
    assert.equal(result.xIn, 10);
    assert.equal(result.yIn, 20);
    assert.equal(result.z, 2);
  });

  test('toIronfieldPos handles missing z', () => {
    const result = toIronfieldPos({ x: 10, y: 20 });
    assert.equal(result.z, 0);
  });

  test('coordinate round-trip is consistent', () => {
    const original = { xIn: 15.5, yIn: 23.7, z: 1.2 };
    const rules = toRulesCoords(original);
    const back = toIronfieldPos(rules);
    assert.equal(back.xIn, 15.5);
    assert.equal(back.yIn, 23.7);
    assert.equal(back.z, 1.2);
  });
});

// ============================================================================
// State Bridge: Team Mapping
// ============================================================================

describe('Controller.2 State Bridge — Team Mapping', () => {
  test('teamToIndex maps Ironfield colours to indices', () => {
    assert.equal(teamToIndex('blue'), 0);
    assert.equal(teamToIndex('red'), 1);
    assert.equal(teamToIndex('green'), -1);
    assert.equal(teamToIndex('neutral'), -1);
  });

  test('teamToIndex handles case-insensitive input', () => {
    assert.equal(teamToIndex('BLUE'), 0);
    assert.equal(teamToIndex('Red'), 1);
  });

  test('indexToTeam maps indices back to colours', () => {
    assert.equal(indexToTeam(0), 'blue');
    assert.equal(indexToTeam(1), 'red');
    assert.equal(indexToTeam(-1), 'neutral');
  });

  test('team round-trip is consistent', () => {
    assert.equal(indexToTeam(teamToIndex('blue')), 'blue');
    assert.equal(indexToTeam(teamToIndex('red')), 'red');
  });
});

// ============================================================================
// State Bridge: Health/State Mapping
// ============================================================================

describe('Controller.3 State Bridge — Health/State Mapping', () => {
  test('healthToStates maps conscious to empty states', () => {
    const states = healthToStates({ health: { state: 'conscious' } });
    assert.deepEqual(states, []);
  });

  test('healthToStates maps unconscious to unconscious state', () => {
    const states = healthToStates({ health: { state: 'unconscious' } });
    assert.ok(states.includes('unconscious'));
  });

  test('healthToStates maps dead to dead state', () => {
    const states = healthToStates({ health: { state: 'dead' } });
    assert.ok(states.includes('dead'));
  });

  test('healthToStates maps prone health to prone state', () => {
    const states = healthToStates({ health: { state: 'conscious', prone: true } });
    assert.ok(states.includes('prone'));
  });

  test('statesToHealth converts rules states to Ironfield health', () => {
    const result = statesToHealth(['dead', 'prone']);
    assert.equal(result.health.state, 'dead');
    assert.equal(result.health.prone, true);
  });

  test('statesToHealth converts unconscious to Ironfield health', () => {
    const result = statesToHealth(['unconscious']);
    assert.equal(result.health.state, 'unconscious');
    assert.equal(result.health.prone, false);
  });

  test('statesToHealth preserves non-health states', () => {
    const result = statesToHealth(['camouflaged', 'prone']);
    assert.ok(result.states.includes('camouflaged'));
    assert.equal(result.health.prone, true);
    assert.equal(result.health.state, 'conscious');
  });
});

// ============================================================================
// State Bridge: Piece Adapter
// ============================================================================

describe('Controller.4 State Bridge — Piece Adapter', () => {
  test('pieceToUnit converts Ironfield piece to rules unit', () => {
    const piece = {
      id: 'unit-1',
      label: 'Warcor',
      team: 'blue',
      xIn: 10,
      yIn: 20,
      diameterIn: 1.6,
      facing: 90,
      health: { state: 'conscious', hp: 2, maxhp: 2 },
    };
    const unit = pieceToUnit(piece, {
      bs: 12, cc: 11, ph: 11, wip: 13, arm: 0, bts: 0,
      mov: [6, 6], s: 1.6,
    });
    assert.equal(unit.id, 'unit-1');
    assert.equal(unit.name, 'Warcor');
    assert.equal(unit.team, 0);
    assert.equal(unit.x, 10);
    assert.equal(unit.y, 20);
    assert.equal(unit.bs, 12);
    assert.equal(unit.hp, 2);
  });

  test('pieceToUnit maps team colours correctly', () => {
    const red = pieceToUnit({ id: 'r1', team: 'red' });
    assert.equal(red.team, 1);
    const neutral = pieceToUnit({ id: 'n1', team: 'neutral' });
    assert.equal(neutral.team, -1);
  });

  test('unitToPiece converts rules unit back to Ironfield piece', () => {
    const unit = {
      id: 'unit-1',
      name: 'Warcor',
      team: 0,
      x: 10, y: 20, z: 0,
      facing: 90,
      states: ['camouflaged'],
      hp: 1, maxhp: 2,
    };
    const piece = unitToPiece(unit);
    assert.equal(piece.id, 'unit-1');
    assert.equal(piece.team, 'blue');
    assert.equal(piece.xIn, 10);
    assert.equal(piece.yIn, 20);
    assert.equal(piece.health.state, 'conscious');
  });

  test('pieceToUnit and unitToPiece round-trip is consistent', () => {
    const piece = {
      id: 'u1', label: 'Test', team: 'red',
      xIn: 15, yIn: 25, facing: 0,
      health: { state: 'conscious', hp: 2, maxhp: 2 },
    };
    const unit = pieceToUnit(piece, { bs: 10, cc: 10, ph: 10, wip: 10, mov: [6,6], s: 1.6 });
    const back = unitToPiece(unit, piece);
    assert.equal(back.id, 'u1');
    assert.equal(back.team, 'red');
    assert.equal(back.xIn, 15);
    assert.equal(back.yIn, 25);
  });
});

// ============================================================================
// Game State Bridge
// ============================================================================

describe('Controller.5 Game State Bridge', () => {
  test('constructor creates empty bridge with defaults', () => {
    const bridge = new GameStateBridge();
    assert.equal(bridge.tableWidth, 48);
    assert.equal(bridge.tableHeight, 48);
    assert.equal(bridge.units.size, 0);
    assert.equal(bridge.turn.round, 1);
    assert.equal(bridge.turn.phase, 'deployment');
  });

  test('loadUnits loads pieces into the bridge', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([
      { id: 'u1', team: 'blue', label: 'Unit 1', xIn: 10, yIn: 10 },
      { id: 'u2', team: 'red', label: 'Unit 2', xIn: 38, yIn: 38 },
    ]);
    assert.equal(bridge.units.size, 2);
    assert.equal(bridge.getUnit('u1').team, 0);
    assert.equal(bridge.getUnit('u2').team, 1);
  });

  test('getUnits filters by team', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([
      { id: 'u1', team: 'blue' },
      { id: 'u2', team: 'blue' },
      { id: 'u3', team: 'red' },
    ]);
    assert.equal(bridge.getUnits(0).length, 2);
    assert.equal(bridge.getUnits(1).length, 1);
    assert.equal(bridge.getUnits().length, 3);
  });

  test('updateUnit modifies unit state', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }]);
    bridge.updateUnit('u1', { x: 20, y: 20, states: ['prone'] });
    const unit = bridge.getUnit('u1');
    assert.equal(unit.x, 20);
    assert.equal(unit.y, 20);
    assert.ok(unit.states.includes('prone'));
    assert.equal(unit.prone, true);
  });

  test('startTurn sets turn state and recalculates order pool', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([
      { id: 'u1', team: 'blue', xIn: 10, yIn: 10 },
    ]);
    bridge.startTurn(2, 0);
    assert.equal(bridge.turn.round, 2);
    assert.equal(bridge.turn.phase, 'tactical');
    assert.equal(bridge.turn.activeTeam, 0);
    assert.ok(bridge.orderPools[0].length > 0);
  });

  test('serialize produces complete state', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }]);
    bridge.terrain = [{ id: 't1', x: 20, y: 20, w: 4, h: 4 }];
    bridge.startTurn(1, 0);
    const state = bridge.serialize();
    assert.equal(state.tableWidth, 48);
    assert.equal(state.units.length, 1);
    assert.equal(state.terrain.length, 1);
    assert.equal(state.turn.round, 1);
    assert.ok(state.orderPools[0].length > 0);
  });

  test('deserialize restores complete state', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }]);
    bridge.startTurn(2, 1);
    const state = bridge.serialize();

    const bridge2 = new GameStateBridge();
    bridge2.deserialize(state);
    assert.equal(bridge2.units.size, 1);
    assert.equal(bridge2.turn.round, 2);
    assert.equal(bridge2.turn.activeTeam, 1);
    assert.equal(bridge2.getUnit('u1').team, 0);
  });

  test('serialize/deserialize round-trip is consistent', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([
      { id: 'u1', team: 'blue', xIn: 10, yIn: 10, label: 'A' },
      { id: 'u2', team: 'red', xIn: 38, yIn: 38, label: 'B' },
    ]);
    bridge.terrain = [{ id: 't1', x: 24, y: 24, w: 8, h: 8 }];
    bridge.startTurn(3, 0);

    const state = bridge.serialize();
    const bridge2 = new GameStateBridge();
    bridge2.deserialize(state);

    const state2 = bridge2.serialize();
    assert.deepEqual(state, state2);
  });

  test('getIronfieldPiece returns piece in Ironfield format', () => {
    const bridge = new GameStateBridge();
    bridge.loadUnits([{ id: 'u1', team: 'blue', xIn: 15, yIn: 20, label: 'Test' }]);
    const piece = bridge.getIronfieldPiece('u1');
    assert.equal(piece.id, 'u1');
    assert.equal(piece.team, 'blue');
    assert.equal(piece.xIn, 15);
    assert.equal(piece.yIn, 20);
  });
});

// ============================================================================
// Controller: Action Handlers
// ============================================================================

describe('Controller.6 Controller — Action Handlers', () => {
  test('createActionRegistry returns handler object', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    assert.ok(handlers);
    assert.ok(typeof handlers['load-table'] === 'function');
    assert.ok(typeof handlers['start-turn'] === 'function');
    assert.ok(typeof handlers['move-unit'] === 'function');
    assert.ok(typeof handlers['resolve-attack'] === 'function');
  });

  test('load-table handler loads pieces', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    const result = handlers['load-table']({
      pieces: [
        { id: 'u1', team: 'blue', label: 'A', xIn: 10, yIn: 10 },
        { id: 'u2', team: 'red', label: 'B', xIn: 38, yIn: 38 },
      ],
    });
    assert.ok(result.ok);
    assert.equal(result.unitCount, 2);
  });

  test('start-turn handler sets turn state', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    handlers['load-table']({
      pieces: [{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }],
    });
    const result = handlers['start-turn']({ round: 2, team: 0 });
    assert.ok(result.ok);
    assert.ok(result.orderPool.length > 0);
  });

  test('get-order-pool handler returns pool for team', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    handlers['load-table']({
      pieces: [
        { id: 'u1', team: 'blue', xIn: 10, yIn: 10 },
        { id: 'u2', team: 'red', xIn: 38, yIn: 38 },
      ],
    });
    handlers['start-turn']({ round: 1, team: 0 });
    const result = handlers['get-order-pool']({ team: 0 });
    assert.ok(result.ok);
    assert.ok(result.pool.length > 0);
  });

  test('roll-dice handler returns dice array', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    const result = handlers['roll-dice']({ count: 3 });
    assert.ok(result.ok);
    assert.equal(result.dice.length, 3);
    for (const d of result.dice) {
      assert.ok(d >= 1 && d <= 20);
    }
  });

  test('get-unit handler returns unit by ID', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    handlers['load-table']({ pieces: [{ id: 'u1', team: 'blue', label: 'Test', xIn: 10, yIn: 10 }] });
    const result = handlers['get-unit']({ unitId: 'u1' });
    assert.ok(result.ok);
    assert.equal(result.unit.id, 'u1');
    assert.equal(result.unit.name, 'Test');
  });

  test('get-unit handler returns error for unknown unit', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    const result = handlers['get-unit']({ unitId: 'nonexistent' });
    assert.ok(!result.ok);
    assert.ok(result.error);
  });

  test('serialize-game handler returns full state', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    handlers['load-table']({ pieces: [{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }] });
    const result = handlers['serialize-game']();
    assert.ok(result.ok);
    assert.ok(result.state.units.length > 0);
  });

  test('deserialize-game handler restores state', () => {
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    handlers['load-table']({ pieces: [{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }] });
    const state = handlers['serialize-game']().state;

    const controller2 = new InfinityN5Controller();
    const handlers2 = createActionRegistry(controller2);
    handlers2['deserialize-game']({ state });
    const result = handlers2['get-units']({});
    assert.ok(result.ok);
    assert.equal(result.units.length, 1);
  });

  test('list-maps handler returns IGL maps', async (t) => {
    // PR #3 merged the controller tests but not data/igl-maps.json or
    // src/rules/mission-maps.js, so this cannot run on the merged tree.
    // Skip explicitly (visible in output) rather than fail or fabricate
    // map data. See docs/prompt-audit.md.
    const { existsSync } = await import('node:fs');
    if (!existsSync(new URL('../data/igl-maps.json', import.meta.url))) {
      return t.skip('data/igl-maps.json missing from repo (not merged in PR #3)');
    }
    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    // Load IGL data first
    const { loadIGLLMaps } = await import('../src/rules/mission-maps.js');
    const { readFileSync } = await import('node:fs');
    const iglData = JSON.parse(readFileSync(new URL('../data/igl-maps.json', import.meta.url), 'utf-8'));
    loadIGLLMaps(iglData);

    const result = handlers['list-maps']({ source: 'igl' });
    assert.ok(result.ok);
    assert.ok(result.maps.length > 200);
  });

  test('load-map handler loads an IGL map', async (t) => {
    const { existsSync } = await import('node:fs');
    if (!existsSync(new URL('../data/igl-maps.json', import.meta.url))) {
      return t.skip('data/igl-maps.json missing from repo (not merged in PR #3)');
    }
    const { loadIGLLMaps } = await import('../src/rules/mission-maps.js');
    const { readFileSync } = await import('node:fs');
    const iglData = JSON.parse(readFileSync(new URL('../data/igl-maps.json', import.meta.url), 'utf-8'));
    loadIGLLMaps(iglData);

    const controller = new InfinityN5Controller();
    const handlers = createActionRegistry(controller);
    const mapId = iglData.maps[0].id;
    const result = handlers['load-map']({ mapId });
    assert.ok(result.ok);
    assert.ok(result.terrainCount > 0);
  });
});

// ============================================================================
// Controller: Hub and Widget Definitions
// ============================================================================

describe('Controller.7 Controller — Hub and Widgets', () => {
  test('HUB_DEFINITION has required structure', () => {
    assert.ok(HUB_DEFINITION.heading);
    assert.ok(Array.isArray(HUB_DEFINITION.menu));
    assert.ok(Array.isArray(HUB_DEFINITION.sidebar));
    assert.ok(Array.isArray(HUB_DEFINITION.pages));
  });

  test('HUB_DEFINITION has Infinity N5 menu items', () => {
    assert.ok(HUB_DEFINITION.menu.includes('mission'));
    assert.ok(HUB_DEFINITION.menu.includes('deploy'));
    assert.ok(HUB_DEFINITION.menu.includes('turn'));
    assert.ok(HUB_DEFINITION.menu.includes('combat'));
    assert.ok(HUB_DEFINITION.menu.includes('maps'));
  });

  test('HUB_DEFINITION has sidebar widgets', () => {
    assert.ok(HUB_DEFINITION.sidebar.includes('order-pool'));
    assert.ok(HUB_DEFINITION.sidebar.includes('turn-tracker'));
    assert.ok(HUB_DEFINITION.sidebar.includes('objective-tracker'));
    assert.ok(HUB_DEFINITION.sidebar.includes('dice-tray'));
    assert.ok(HUB_DEFINITION.sidebar.includes('model-panel'));
  });

  test('HUB_DEFINITION has pages with controls', () => {
    for (const page of HUB_DEFINITION.pages) {
      assert.ok(page.id);
      assert.ok(page.title);
      assert.ok(Array.isArray(page.controls));
    }
  });

  test('TABLE_DISPLAYS has turn, score, and objective displays', () => {
    const kinds = TABLE_DISPLAYS.map(d => d.kind);
    assert.ok(kinds.includes('turn'));
    assert.ok(kinds.includes('score'));
    assert.ok(kinds.includes('label'));
  });

  test('WIDGET_REGISTRY has all sidebar widgets', () => {
    assert.ok(WIDGET_REGISTRY['order-pool']);
    assert.ok(WIDGET_REGISTRY['turn-tracker']);
    assert.ok(WIDGET_REGISTRY['objective-tracker']);
    assert.ok(WIDGET_REGISTRY['dice-tray']);
    assert.ok(WIDGET_REGISTRY['model-panel']);
  });

  test('getWidget returns widget by ID', () => {
    const widget = getWidget('dice-tray');
    assert.ok(widget);
    assert.equal(widget.label, 'Dice Tray');
    assert.ok(widget.code);
  });

  test('getWidget returns null for unknown ID', () => {
    assert.equal(getWidget('nonexistent'), null);
  });

  test('getAllWidgets returns all widgets with IDs', () => {
    const widgets = getAllWidgets();
    assert.equal(widgets.length, 5);
    for (const w of widgets) {
      assert.ok(w.id);
      assert.ok(w.label);
      assert.ok(w.code);
    }
  });

  test('getExtensionUI returns complete UI definition', () => {
    const ui = getExtensionUI();
    assert.ok(ui.hub);
    assert.ok(ui.widgets.length > 0);
    assert.ok(ui.tableDisplays.length > 0);
  });
});

// ============================================================================
// Controller: Controller Class
// ============================================================================

describe('Controller.8 Controller — Class', () => {
  test('constructor creates bridge and empty profiles', () => {
    const controller = new InfinityN5Controller();
    assert.ok(controller.bridge);
    assert.equal(controller.bridge.tableWidth, 48);
    assert.equal(controller.ironsfieldAPI, null);
  });

  test('init sets Ironfield API', () => {
    const controller = new InfinityN5Controller();
    const mockAPI = { objects: {}, dice: {}, turns: {} };
    controller.init(mockAPI);
    assert.equal(controller.getAPI(), mockAPI);
  });

  test('loadTable loads pieces and returns state', () => {
    const controller = new InfinityN5Controller();
    const state = controller.loadTable([
      { id: 'u1', team: 'blue', label: 'A', xIn: 10, yIn: 10 },
      { id: 'u2', team: 'red', label: 'B', xIn: 38, yIn: 38 },
    ]);
    assert.equal(state.units.length, 2);
  });

  test('getTablePieces returns pieces in Ironfield format', () => {
    const controller = new InfinityN5Controller();
    controller.loadTable([{ id: 'u1', team: 'blue', label: 'A', xIn: 10, yIn: 10 }]);
    const pieces = controller.getTablePieces();
    assert.equal(pieces.length, 1);
    assert.equal(pieces[0].id, 'u1');
    assert.equal(pieces[0].team, 'blue');
  });

  test('updateScore updates scoring state', () => {
    const controller = new InfinityN5Controller();
    const result = controller.updateScore(0, 3, 1);
    assert.ok(result.ok);
    assert.equal(result.score.op[0], 3);
    assert.equal(result.score.vp[0], 1);
  });

  test('getSyncState returns serializable state', () => {
    const controller = new InfinityN5Controller();
    controller.loadTable([{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }]);
    const state = controller.getSyncState();
    assert.ok(state.units);
    assert.ok(state.turn);
    assert.ok(state.orderPools);
  });

  test('applySyncState restores state', () => {
    const controller1 = new InfinityN5Controller();
    controller1.loadTable([{ id: 'u1', team: 'blue', xIn: 10, yIn: 10 }]);
    const state = controller1.getSyncState();

    const controller2 = new InfinityN5Controller();
    controller2.applySyncState(state);
    const pieces = controller2.getTablePieces();
    assert.equal(pieces.length, 1);
    assert.equal(pieces[0].id, 'u1');
  });
});
