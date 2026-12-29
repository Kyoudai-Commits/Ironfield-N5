import test from 'node:test';
import assert from 'node:assert/strict';

import {
  // F1 Rooms
  ROOM_STATUS,
  PLAYER_ROLES,
  MAX_ROOM_PLAYERS,
  ROOM_VERSION,
  createRoom,
  getPlayers,
  getHost,
  hasRoomSpace,
  joinRoom,
  leaveRoom,
  toggleReady,
  allPlayersReady,
  getRoomStatus,
  setRoomStatus,
  startCountdown,
  cancelCountdown,
  confirmGameStart,
  endGame,
  addSpectator,
  removeSpectator,

  // F2 Version
  parseVersion,
  compareVersions,
  checkVersionCompatibility,
  checkPlayerVersion,
  checkAllVersions,

  // F3 Sync
  createSyncSnapshot,
  applySyncSnapshot,
  createMessage,
  validateMessage,
  handleCommand,
  getRoomSummary,
  canPerformAction,
} from '../src/rules/online-rooms.js';

// ============================================================================
// F1. Private Rooms
// ============================================================================

test('room: createRoom creates a lobby with host', () => {
  const room = createRoom('host-1', 'Alice', {
    scenarioId: 'hardlock',
    armyPoints: 300,
    mapName: 'sky_forest',
  });
  assert.ok(room.id.startsWith('room-'));
  assert.equal(room.status, ROOM_STATUS.LOBBY);
  assert.equal(room.hostId, 'host-1');
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].name, 'Alice');
  assert.equal(room.players[0].role, PLAYER_ROLES.HOST);
  assert.equal(room.scenarioId, 'hardlock');
  assert.equal(room.armyPoints, 300);
  assert.equal(room.version, ROOM_VERSION);
  assert.equal(room.maxPlayers, MAX_ROOM_PLAYERS);
});

test('room: getHost returns the host player', () => {
  const room = createRoom('host-1', 'Alice');
  const host = getHost(room);
  assert.equal(host.id, 'host-1');
  assert.equal(host.role, PLAYER_ROLES.HOST);
});

test('room: getPlayers returns the player list', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const players = getPlayers(room);
  assert.equal(players.length, 2);
});

test('room: hasRoomSpace detects capacity', () => {
  const room = createRoom('host-1', 'Alice');
  assert.equal(hasRoomSpace(room), true);
  joinRoom(room, 'client-1', 'Bob');
  assert.equal(hasRoomSpace(room), false);
});

test('room: joinRoom adds a client', () => {
  const room = createRoom('host-1', 'Alice');
  const result = joinRoom(room, 'client-1', 'Bob', ROOM_VERSION);
  assert.equal(result.ok, true);
  assert.equal(result.player.role, PLAYER_ROLES.CLIENT);
  assert.equal(room.players.length, 2);
});

test('room: joinRoom rejects when room is full', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const result = joinRoom(room, 'client-2', 'Carol');
  assert.equal(result.ok, false);
  assert.match(result.error, /full/);
});

test('room: joinRoom rejects duplicate player', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const result = joinRoom(room, 'client-1', 'Bob');
  assert.equal(result.ok, false);
  assert.match(result.error, /already/);
});

test('room: joinRoom rejects when room is not in lobby', () => {
  const room = createRoom('host-1', 'Alice');
  setRoomStatus(room, ROOM_STATUS.ACTIVE);
  const result = joinRoom(room, 'client-1', 'Bob');
  assert.equal(result.ok, false);
  assert.match(result.error, /not in lobby/);
});

test('room: leaveRoom removes a client', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const result = leaveRoom(room, 'client-1');
  assert.equal(result.ok, true);
  assert.equal(result.roomDestroyed, false);
  assert.equal(room.players.length, 1);
});

test('room: host leaving destroys the room', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const result = leaveRoom(room, 'host-1');
  assert.equal(result.ok, true);
  assert.equal(result.roomDestroyed, true);
  assert.equal(room.status, ROOM_STATUS.CLOSED);
});

test('room: leaveRoom handles unknown player', () => {
  const room = createRoom('host-1', 'Alice');
  const result = leaveRoom(room, 'nonexistent');
  assert.equal(result.ok, false);
});

test('room: toggleReady toggles ready status', () => {
  const room = createRoom('host-1', 'Alice');
  const result1 = toggleReady(room, 'host-1');
  assert.equal(result1.ok, true);
  assert.equal(result1.ready, true);

  const result2 = toggleReady(room, 'host-1');
  assert.equal(result2.ready, false);
});

test('room: allPlayersReady requires 2+ players ready', () => {
  const room = createRoom('host-1', 'Alice');
  toggleReady(room, 'host-1');
  assert.equal(allPlayersReady(room), false); // only 1 player

  joinRoom(room, 'client-1', 'Bob');
  toggleReady(room, 'client-1');
  assert.equal(allPlayersReady(room), true);
});

test('room: getRoomStatus returns current status', () => {
  const room = createRoom('host-1', 'Alice');
  assert.equal(getRoomStatus(room), ROOM_STATUS.LOBBY);
  setRoomStatus(room, ROOM_STATUS.ACTIVE);
  assert.equal(getRoomStatus(room), ROOM_STATUS.ACTIVE);
});

test('room: startCountdown transitions to countdown', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const result = startCountdown(room, 'host-1');
  assert.equal(result.ok, true);
  assert.equal(room.status, ROOM_STATUS.COUNTDOWN);
  assert.ok(room.startedAt);
});

test('room: startCountdown rejects non-host', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  const result = startCountdown(room, 'client-1');
  assert.equal(result.ok, false);
  assert.match(result.error, /host/);
});

test('room: startCountdown rejects with only 1 player', () => {
  const room = createRoom('host-1', 'Alice');
  const result = startCountdown(room, 'host-1');
  assert.equal(result.ok, false);
  assert.match(result.error, /2 players/);
});

test('room: cancelCountdown returns to lobby', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  startCountdown(room, 'host-1');
  const result = cancelCountdown(room, 'host-1');
  assert.equal(result.ok, true);
  assert.equal(room.status, ROOM_STATUS.LOBBY);
});

test('room: confirmGameStart transitions to active', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  startCountdown(room, 'host-1');
  const result = confirmGameStart(room);
  assert.equal(result.ok, true);
  assert.equal(room.status, ROOM_STATUS.ACTIVE);
});

test('room: endGame transitions to result', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  startCountdown(room, 'host-1');
  confirmGameStart(room);
  const result = endGame(room, { teamA: { result: 'victory' } });
  assert.equal(result.ok, true);
  assert.equal(room.status, ROOM_STATUS.RESULT);
  assert.ok(room.endedAt);
  assert.deepEqual(room.result, { teamA: { result: 'victory' } });
});

test('room: addSpectator adds spectator', () => {
  const room = createRoom('host-1', 'Alice');
  const result = addSpectator(room, 'spec-1', 'Dave');
  assert.equal(result.ok, true);
  assert.equal(room.spectators.length, 1);
});

test('room: addSpectator rejects duplicate', () => {
  const room = createRoom('host-1', 'Alice');
  addSpectator(room, 'spec-1', 'Dave');
  const result = addSpectator(room, 'spec-1', 'Dave');
  assert.equal(result.ok, false);
});

test('room: removeSpectator removes spectator', () => {
  const room = createRoom('host-1', 'Alice');
  addSpectator(room, 'spec-1', 'Dave');
  const result = removeSpectator(room, 'spec-1');
  assert.equal(result.ok, true);
  assert.equal(room.spectators.length, 0);
});

test('room: getRoomSummary returns lobby summary', () => {
  const room = createRoom('host-1', 'Alice', {
    scenarioId: 'hardlock',
    armyPoints: 300,
  });
  joinRoom(room, 'client-1', 'Bob');
  addSpectator(room, 'spec-1', 'Dave');
  const summary = getRoomSummary(room);
  assert.equal(summary.hostName, 'Alice');
  assert.equal(summary.playerCount, 2);
  assert.equal(summary.spectatorCount, 1);
  assert.equal(summary.scenarioId, 'hardlock');
  assert.equal(summary.status, ROOM_STATUS.LOBBY);
});

test('room: canPerformAction validates actions', () => {
  const room = createRoom('host-1', 'Alice');
  assert.equal(canPerformAction(room, 'join'), true);
  assert.equal(canPerformAction(room, 'ready'), true);
  assert.equal(canPerformAction(room, 'start'), true);
  assert.equal(canPerformAction(room, 'spectate'), true);
  assert.equal(canPerformAction(room, 'confirm'), false);

  joinRoom(room, 'client-1', 'Bob');
  assert.equal(canPerformAction(room, 'join'), false); // full
});

// ============================================================================
// F2. Same-Version Enforcement
// ============================================================================

test('version: parseVersion extracts semver', () => {
  assert.deepEqual(parseVersion('1.0.0'), { major: 1, minor: 0, patch: 0 });
  assert.deepEqual(parseVersion('1.2.3'), { major: 1, minor: 2, patch: 3 });
  assert.deepEqual(parseVersion('10.20.30'), { major: 10, minor: 20, patch: 30 });
});

test('version: compareVersions equal', () => {
  assert.equal(compareVersions('1.0.0', '1.0.0'), 'equal');
});

test('version: compareVersions a_newer', () => {
  assert.equal(compareVersions('1.1.0', '1.0.0'), 'a_newer');
  assert.equal(compareVersions('2.0.0', '1.9.9'), 'a_newer');
  assert.equal(compareVersions('1.0.1', '1.0.0'), 'a_newer');
});

test('version: compareVersions a_older', () => {
  assert.equal(compareVersions('1.0.0', '1.1.0'), 'a_older');
  assert.equal(compareVersions('1.9.9', '2.0.0'), 'a_older');
  assert.equal(compareVersions('1.0.0', '1.0.1'), 'a_older');
});

test('version: checkVersionCompatibility matches', () => {
  const result = checkVersionCompatibility('1.0.0', '1.0.0');
  assert.equal(result.compatible, true);
});

test('version: checkVersionCompatibility mismatches', () => {
  const result = checkVersionCompatibility('1.0.0', '1.1.0');
  assert.equal(result.compatible, false);
  assert.match(result.reason, /mismatch/);
});

test('version: checkPlayerVersion checks player against room', () => {
  const player = { id: 'p1', name: 'Alice', version: '1.0.0' };
  assert.equal(checkPlayerVersion(player, '1.0.0').compatible, true);
  assert.equal(checkPlayerVersion(player, '1.1.0').compatible, false);
});

test('version: checkAllVersions verifies all players', () => {
  const room = createRoom('host-1', 'Alice', {});
  room.players[0].version = '1.0.0';
  joinRoom(room, 'client-1', 'Bob', '1.0.0');

  const result = checkAllVersions(room);
  assert.equal(result.allCompatible, true);
  assert.equal(result.incompatible.length, 0);

  // Change a player's version
  room.players[1].version = '1.1.0';
  const result2 = checkAllVersions(room);
  assert.equal(result2.allCompatible, false);
  assert.equal(result2.incompatible.length, 1);
  assert.equal(result2.incompatible[0].playerId, 'client-1');
});

// ============================================================================
// F3. State Synchronization
// ============================================================================

test('sync: createSyncSnapshot serializes game state', () => {
  const gameState = {
    round: 3,
    activeTeam: 0,
    phase: 'active_turn',
    units: [
      { id: 'u1', team: 0, x: 10, y: 20, z: 0, facing: 90, hp: 1, states: ['prone'], slug: 's1' },
      { id: 'u2', team: 1, x: 30, y: 40, z: 2, facing: 270, hp: 2, states: [], slug: 's2' },
    ],
    orders: { 0: 3, 1: 2 },
    objectivePoints: { 0: 5, 1: 3 },
    markers: [{ id: 'm1', type: 'objective', x: 24, y: 24 }],
  };

  const snapshot = createSyncSnapshot(gameState);
  assert.equal(snapshot.syncVersion, ROOM_VERSION);
  assert.ok(snapshot.snapshotId);
  assert.equal(snapshot.state.round, 3);
  assert.equal(snapshot.state.units.length, 2);
  assert.equal(snapshot.state.units[0].id, 'u1');
  assert.equal(snapshot.state.objectivePoints[0], 5);
});

test('sync: applySyncSnapshot updates game state', () => {
  const gameState = { round: 0, activeTeam: 0, phase: 'setup', units: [], orders: {}, objectivePoints: {}, markers: [] };
  const snapshot = createSyncSnapshot({
    round: 2,
    activeTeam: 1,
    phase: 'active_turn',
    units: [{ id: 'u1', team: 0, x: 15, y: 15, z: 0, facing: 0, hp: 1, states: [], slug: 's' }],
    orders: { 0: 1 },
    objectivePoints: { 0: 3 },
    markers: [],
  });

  const result = applySyncSnapshot(gameState, snapshot);
  assert.equal(result.ok, true);
  assert.equal(gameState.round, 2);
  assert.equal(gameState.activeTeam, 1);
  assert.equal(gameState.units.length, 1);
  assert.equal(gameState.units[0].x, 15);
});

test('sync: applySyncSnapshot rejects bad version', () => {
  const gameState = { round: 0, units: [], orders: {}, objectivePoints: {}, markers: [] };
  const snapshot = { syncVersion: '99.0.0', state: { units: [] } };
  const result = applySyncSnapshot(gameState, snapshot);
  assert.equal(result.ok, false);
  assert.match(result.error, /sync version/);
});

test('sync: applySyncSnapshot rejects invalid state', () => {
  const gameState = { round: 0, units: [], orders: {}, objectivePoints: {}, markers: [] };
  const snapshot = { syncVersion: ROOM_VERSION, state: {} };
  const result = applySyncSnapshot(gameState, snapshot);
  assert.equal(result.ok, false);
  assert.match(result.error, /Invalid/);
});

test('sync: createMessage creates a message envelope', () => {
  const msg = createMessage('sync', { round: 1 }, 'host-1');
  assert.equal(msg.type, 'sync');
  assert.equal(msg.from, 'host-1');
  assert.ok(msg.msgId);
  assert.ok(msg.timestamp);
});

test('sync: validateMessage accepts valid message', () => {
  const msg = createMessage('command', { action: 'move' }, 'host-1');
  assert.equal(validateMessage(msg).valid, true);
});

test('sync: validateMessage rejects missing type', () => {
  assert.equal(validateMessage({ msgId: 'm1' }).valid, false);
});

test('sync: validateMessage rejects non-object', () => {
  assert.equal(validateMessage('string').valid, false);
  assert.equal(validateMessage(null).valid, false);
});

test('sync: handleCommand accepts valid command in active room', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  startCountdown(room, 'host-1');
  confirmGameStart(room);

  const msg = createMessage('command', { action: 'move', unitId: 'u1' }, 'host-1');
  const result = handleCommand(room, msg, { round: 1 });
  assert.equal(result.ok, true);
});

test('sync: handleCommand rejects command in lobby', () => {
  const room = createRoom('host-1', 'Alice');
  const msg = createMessage('command', { action: 'move' }, 'host-1');
  const result = handleCommand(room, msg, { round: 1 });
  assert.equal(result.ok, false);
  assert.match(result.error, /not active/);
});

test('sync: handleCommand accepts client commands (forwarded to host)', () => {
  const room = createRoom('host-1', 'Alice');
  joinRoom(room, 'client-1', 'Bob');
  startCountdown(room, 'host-1');
  confirmGameStart(room);

  const msg = createMessage('command', { action: 'move' }, 'client-1');
  const result = handleCommand(room, msg, { round: 1 });
  assert.equal(result.ok, true);
});
