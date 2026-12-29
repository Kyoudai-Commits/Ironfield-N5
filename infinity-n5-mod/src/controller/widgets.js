// Widget Definitions — Ironfield UI surface for the Infinity N5 controller.
//
// Each widget is a registered Ironfield display with a label, position,
// and code. The code is a compact string that Ironfield executes to
// call back into the controller's action handlers. Widgets map to the
// Ironfield hub sidebar and table displays.

import { HUB_DEFINITION, TABLE_DISPLAYS } from './index.js';

// ============================================================================
// Widget Code Templates
// ============================================================================

/**
 * Widget code for the order pool display.
 * Shows available orders for the active team.
 */
const ORDER_POOL_WIDGET = {
  label: 'Order Pool',
  x: 0,
  y: 0,
  code: `// Order Pool widget
// Called by Ironfield to render the current order pool
function render(controller, params) {
  const result = controller.handle('get-order-pool', { team: params.team });
  if (!result.ok) return { text: 'No orders' };
  const pool = result.pool || [];
  const lines = pool.map(o => o.type + ':' + o.unitId);
  return { lines, count: pool.length };
}`,
};

/**
 * Widget code for the turn tracker.
 */
const TURN_TRACKER_WIDGET = {
  label: 'Turn Tracker',
  x: 0,
  y: 0,
  code: `// Turn Tracker widget
function render(controller, params) {
  const bridge = controller.bridge;
  return {
    round: bridge.turn.round,
    phase: bridge.turn.phase,
    activeTeam: bridge.turn.activeTeam,
    activeUnit: bridge.turn.activeUnit,
  };
}`,
};

/**
 * Widget code for the objective/score tracker.
 */
const OBJECTIVE_TRACKER_WIDGET = {
  label: 'Objectives',
  x: 0,
  y: 0,
  code: `// Objective Tracker widget
function render(controller, params) {
  const result = controller.handle('get-score', {});
  if (!result.ok) return { text: 'No score' };
  return {
    blue: { op: result.score.op[0], vp: result.score.vp[0] },
    red: { op: result.score.op[1], vp: result.score.vp[1] },
  };
}`,
};

/**
 * Widget code for the dice tray.
 */
const DICE_TRAY_WIDGET = {
  label: 'Dice Tray',
  x: 0,
  y: 0,
  code: `// Dice Tray widget
function render(controller, params) {
  if (params.action === 'roll') {
    return controller.handle('roll-dice', { count: params.count || 1, label: params.label });
  }
  return { dice: params.dice || [] };
}`,
};

/**
 * Widget code for the model panel.
 */
const MODEL_PANEL_WIDGET = {
  label: 'Model Panel',
  x: 0,
  y: 0,
  code: `// Model Panel widget
function render(controller, params) {
  if (params.action === 'get') {
    return controller.handle('get-unit', { unitId: params.unitId });
  }
  if (params.action === 'flip') {
    return controller.handle('flip-model', { unitId: params.unitId });
  }
  return { text: 'Select a model' };
}`,
};

// ============================================================================
// Widget Registry
// ============================================================================

/**
 * All registered widgets for the Infinity N5 extension.
 */
export const WIDGET_REGISTRY = {
  'order-pool': ORDER_POOL_WIDGET,
  'turn-tracker': TURN_TRACKER_WIDGET,
  'objective-tracker': OBJECTIVE_TRACKER_WIDGET,
  'dice-tray': DICE_TRAY_WIDGET,
  'model-panel': MODEL_PANEL_WIDGET,
};

/**
 * Get the widget definition by ID.
 * @param {string} id - widget ID
 * @returns {object|null}
 */
export function getWidget(id) {
  return WIDGET_REGISTRY[id] || null;
}

/**
 * Get all widget definitions.
 * @returns {object[]}
 */
export function getAllWidgets() {
  return Object.entries(WIDGET_REGISTRY).map(([id, widget]) => ({
    id,
    ...widget,
  }));
}

/**
 * Get the hub definition for Ironfield.
 * @returns {object}
 */
export function getHub() {
  return HUB_DEFINITION;
}

/**
 * Get the table display definitions for Ironfield.
 * @returns {object[]}
 */
export function getTableDisplays() {
  return TABLE_DISPLAYS;
}

/**
 * Get the complete extension UI definition.
 * This is what Ironfield uses to render the extension's interface.
 * @returns {{hub: object, widgets: object[], tableDisplays: object[]}}
 */
export function getExtensionUI() {
  return {
    hub: HUB_DEFINITION,
    widgets: getAllWidgets(),
    tableDisplays: TABLE_DISPLAYS,
  };
}
