// Action Handlers — route Ironfield widget actions to rules functions.
//
// Each handler is a thin adapter: it converts Ironfield action data
// into rules-function input, calls the appropriate rules function, and
// converts the result back to Ironfield format. This keeps the rules
// modules pure while providing the integration layer.

import { GameStateBridge, toRulesCoords, toIronfieldPos } from './state-bridge.js';
import * as engine from '../rules/engine.js';
import * as combat from '../rules/combat.js';
import * as movement from '../rules/movement.js';
import * as states from '../rules/states.js';
import * as fireteams from '../rules/fireteams.js';
import * as mission from '../rules/mission.js';
import * as missionMaps from '../rules/mission-maps.js';
import * as itcTournament from '../rules/itc-tournament.js';
import * as hiddenPlacement from '../rules/hidden-placement.js';
import * as airborne from '../rules/airborne.js';
import * as modelManagement from '../rules/model-management.js';
import * as tableTools from '../rules/table-tools.js';
import * as tableToolsExt from '../rules/table-tools-ext.js';
import * as advancedTools from '../rules/advanced-tools.js';
import * as skills from '../rules/skills.js';
import * as saves from '../rules/saves.js';
import * as hacking from '../rules/hacking.js';

// ============================================================================
// Action Handler Registry
// ============================================================================

/**
 * Create an action handler registry.
 * Each handler is a function that takes (controller, params) and returns
 * a result object.
 */
export function createActionRegistry(controller) {
  const bridge = controller.bridge;
  const api = controller.getAPI();

  const handlers = {
    // ── Table state ───────────────────────────────────────────────────────
    'load-table': (params) => {
      const pieces = params.pieces || [];
      const profiles = params.profiles || {};
      controller.loadTable(pieces, profiles);
      return { ok: true, unitCount: bridge.units.size };
    },

    'get-table': () => {
      return { ok: true, pieces: controller.getTablePieces() };
    },

    // ── Deployment ────────────────────────────────────────────────────────
    'deploy-unit': (params) => {
      const result = controller.deployUnit(params.unitId, { xIn: params.xIn, yIn: params.yIn });
      return result;
    },

    'deploy-all': (params) => {
      const pending = bridge.getUnits().filter(u => u.deploymentPending || u.offTable);
      let deployed = 0;
      for (const u of pending) {
        const r = controller.deployUnit(u.id, { xIn: u.x, yIn: u.y });
        if (r.ok) deployed++;
      }
      return { ok: true, deployed };
    },

    'end-deployment': () => {
      // Mark all units as deployed
      for (const u of bridge.getUnits()) {
        u.deploymentPending = false;
      }
      return { ok: true };
    },

    // ── Turn management ──────────────────────────────────────────────────
    'start-turn': (params) => {
      const result = controller.startTurn(params.round, params.team);
      return result;
    },

    'assign-order': (params) => {
      const result = controller.assignOrder(params.unitId, params.orderType);
      return result;
    },

    'pass-turn': () => {
      return controller.endTurn();
    },

    'get-order-pool': (params) => {
      const team = params.team ?? bridge.turn.activeTeam ?? 0;
      return { ok: true, pool: bridge.orderPools[team] || [] };
    },

    // ── Movement ─────────────────────────────────────────────────────────
    'move-unit': (params) => {
      const result = controller.moveUnit(params.unitId, params.path || []);
      return result;
    },

    'validate-move': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      const path = (params.path || []).map(p => toRulesCoords(p, bridge.tableWidth, bridge.tableHeight));
      const tableUnits = bridge.getUnits().filter(u => u.id !== params.unitId);
      const result = movement.validatePath(unit, path, tableUnits, bridge.terrain);
      return { ok: !result.error, error: result.error, valid: result };
    },

    // ── Combat ────────────────────────────────────────────────────────────
    'resolve-attack': (params) => {
      const result = controller.resolveAttack(params.attackerId, params.targetId, params.weaponId, params.options || {});
      return result;
    },

    'validate-attack': (params) => {
      const attacker = bridge.getUnit(params.attackerId);
      const target = bridge.getUnit(params.targetId);
      if (!attacker || !target) return { ok: false, error: 'Unknown unit' };
      const weapon = attacker.weapons?.find(w => w.id === params.weaponId || w.name === params.weaponId);
      if (!weapon) return { ok: false, error: 'Unknown weapon' };
      const result = combat.attackSpec(attacker, target, weapon, bridge.terrain);
      return { ok: !result.reason, error: result.reason, spec: result };
    },

    'declare-aro': (params) => {
      // ARO declaration — adds to pending ARO list
      bridge.aros.push({
        unitId: params.unitId,
        skill: params.skill || 'dodge',
        target: params.target,
        declaredAt: Date.now(),
      });
      return { ok: true, aros: bridge.aros };
    },

    'get-aro-options': (params) => {
      const target = bridge.getUnit(params.targetId);
      if (!target) return { ok: false, error: 'Unknown unit' };
      const units = bridge.getUnits(params.team);
      const options = [];
      for (const u of units) {
        if (!states.present(u) || states.has(u, 'dead')) continue;
        const canAttack = !combat.attackSpec(u, target, u.weapons?.[0] || {}, bridge.terrain).reason;
        const canDodge = states.allowed(u, 'dodge');
        const canReset = states.allowed(u, 'reset');
        options.push({
          unitId: u.id,
          name: u.name,
          canAttack, canDodge, canReset,
        });
      }
      return { ok: true, options };
    },

    // ── LoF / Sight ───────────────────────────────────────────────────────
    'check-lof': (params) => {
      const attacker = bridge.getUnit(params.attackerId);
      const target = bridge.getUnit(params.targetId);
      if (!attacker || !target) return { ok: false, error: 'Unknown unit' };
      const vis = engine.visibility(attacker, target, bridge.terrain);
      return { ok: true, visible: vis.visible, partial: vis.partial };
    },

    'get-visible-targets': (params) => {
      const attacker = bridge.getUnit(params.unitId);
      if (!attacker) return { ok: false, error: 'Unknown unit' };
      const targets = [];
      for (const u of bridge.getUnits()) {
        if (u.id === attacker.id || u.team === attacker.team) continue;
        const vis = engine.visibility(attacker, u, bridge.terrain);
        if (vis.visible) {
          targets.push({ id: u.id, name: u.name, distance: engine.dist(attacker, u) });
        }
      }
      return { ok: true, targets };
    },

    // ── Fireteams ─────────────────────────────────────────────────────────
    'create-fireteam': (params) => {
      const memberIds = params.memberIds || [];
      const leaderId = params.leaderId || memberIds[0];
      const type = params.type || 'CORE';
      const error = fireteams.validate(bridge, memberIds, type, 0, { leaderId });
      if (error) return { ok: false, error };
      const ft = fireteams.create(bridge, memberIds, type, leaderId);
      return { ok: true, fireteam: ft };
    },

    'check-coherency': (params) => {
      const memberIds = params.memberIds || [];
      const leaderId = params.leaderId || memberIds[0];
      const leader = bridge.getUnit(leaderId);
      if (!leader) return { ok: false, error: 'Unknown leader' };
      const coherent = memberIds.map(id => {
        const u = bridge.getUnit(id);
        if (!u) return { id, coherent: false };
        return { id, coherent: fireteams.coherent(u, leader) };
      });
      return { ok: true, coherent };
    },

    // ── Hidden Deployment / Camouflage ────────────────────────────────────
    'reveal-hidden': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      if (!states.has(unit, 'hiddenDeployment')) return { ok: false, error: 'Unit not in hidden deployment' };
      // Place the unit on the table
      unit.states = unit.states.filter(s => s !== 'hiddenDeployment');
      if (api?.objects?.place) {
        api.objects.place(unit.id, toIronfieldPos({ x: unit.x, y: unit.y, z: unit.z }));
      }
      return { ok: true };
    },

    'set-camouflaged': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      if (!skills.camouflage(unit)) return { ok: false, error: 'Unit lacks Camouflage skill' };
      unit.states = [...unit.states, 'camouflaged'];
      return { ok: true };
    },

    // ── Combat Jump / Parachutist ─────────────────────────────────────────
    'combat-jump': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      const landing = { x: params.xIn, y: params.yIn, z: params.z || 0 };
      const action = params.action || 'combatJump';
      const result = airborne.resolve(unit, landing, action, {
        die: params.die,
        fallback: params.fallback,
        units: bridge.getUnits(),
        terrain: bridge.terrain,
        objectives: bridge.objectives,
      });
      if (!result.can) return { ok: false, error: result.reason };
      // Update the unit
      bridge.updateUnit(unit.id, {
        x: result.unit.x,
        y: result.unit.y,
        z: result.unit.z,
        offTable: false,
        states: result.unit.states,
      });
      if (api?.objects?.place) {
        api.objects.place(unit.id, toIronfieldPos({ x: result.unit.x, y: result.unit.y, z: result.unit.z }));
      }
      return { ok: true, result };
    },

    // ── Map Loading ───────────────────────────────────────────────────────
    'load-map': (params) => {
      return controller.loadMap(params.mapId);
    },

    'list-maps': (params) => {
      const filter = params.filter || {};
      if (params.source === 'igl') {
        return { ok: true, maps: missionMaps.listIGLLMaps(filter) };
      }
      return { ok: true, maps: missionMaps.listMaps(filter.surface) };
    },

    'generate-terrain': (params) => {
      const terrain = missionMaps.generateTerrain(
        params.surface || 'grey',
        params.tableWidth || 48,
        params.tableHeight || 48
      );
      return { ok: true, terrain, count: terrain.length };
    },

    // ── Scoring ──────────────────────────────────────────────────────────
    'update-score': (params) => {
      return controller.updateScore(params.team, params.opPoints || 0, params.vpPoints || 0);
    },

    'get-score': () => {
      return { ok: true, score: { ...bridge.scoring } };
    },

    // ── Tournament ────────────────────────────────────────────────────────
    'tournament-setup': (params) => {
      const td = itcTournament.createTournament(params.scenarioId, params.armyPoints, params.extras);
      return { ok: true, tournament: td };
    },

    'draw-objectives': (params) => {
      const td = itcTournament.drawTacticalObjectives(params.tournamentId, params.round);
      return { ok: true, objectives: td };
    },

    'tournament-score': (params) => {
      return itcTournament.calculateScore(params.tournamentId, params.results);
    },

    // ── Model Management ─────────────────────────────────────────────────
    'flip-model': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      const result = modelManagement.flipModel(unit, bridge.getUnits(), bridge.terrain);
      if (result.error) return { ok: false, error: result.error };
      bridge.updateUnit(unit.id, { x: result.unit.x, y: result.unit.y, facing: result.unit.facing });
      if (api?.objects?.move) {
        api.objects.move(unit.id, toIronfieldPos({ x: result.unit.x, y: result.unit.y, z: result.unit.z || 0 }));
      }
      return { ok: true, result };
    },

    'select-by-base': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      const result = modelManagement.selectByBase(unit, bridge.getUnits());
      return { ok: !result.error, error: result.error, result };
    },

    // ── Dice ─────────────────────────────────────────────────────────────
    'roll-dice': (params) => {
      const count = params.count || 1;
      let dice;
      if (api?.dice?.roll) {
        dice = api.dice.roll(count, { label: params.label });
      } else {
        dice = Array.from({ length: count }, () => Math.floor(Math.random() * 20) + 1);
      }
      return { ok: true, dice };
    },

    // ── Transports ───────────────────────────────────────────────────────
    'embark': (params) => {
      const transport = advancedTools.createTransport({ capacity: params.capacity || 4 });
      const result = advancedTools.embark(transport, params.modelId);
      return { ok: !result.embarkError, error: result.embarkError, transport: result };
    },

    'unload': (params) => {
      const transport = { boarded: [params.modelId] };
      return { ok: true, transport: advancedTools.unload(transport, params.modelId) };
    },

    // ── Replay / Action Log ───────────────────────────────────────────────
    'record-action': (params) => {
      const replayer = advancedTools.createReplayer({ scenarioId: params.scenarioId });
      return { ok: true, replayer: advancedTools.recordAction(replayer, params.action) };
    },

    // ── State Sync ────────────────────────────────────────────────────────
    'get-sync-state': () => {
      return { ok: true, state: controller.getSyncState() };
    },

    'apply-sync-state': (params) => {
      controller.applySyncState(params.state);
      return { ok: true };
    },

    // ── Game State Serialization ──────────────────────────────────────────
    'serialize-game': () => {
      return { ok: true, state: bridge.serialize() };
    },

    'deserialize-game': (params) => {
      bridge.deserialize(params.state);
      return { ok: true };
    },

    // ── Generic Unit Query ─────────────────────────────────────────────────
    'get-unit': (params) => {
      const unit = bridge.getUnit(params.unitId);
      if (!unit) return { ok: false, error: 'Unknown unit' };
      return { ok: true, unit: { ...unit } };
    },

    'get-units': (params) => {
      const units = bridge.getUnits(params.team);
      return { ok: true, units: units.map(u => ({ ...u })) };
    },
  };

  return handlers;
}
