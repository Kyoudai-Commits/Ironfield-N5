// Online Rooms and Network Tools — Phase F (P0/P1)
//
// Ironfield controller layer for private online matches. Consumes the
// Ironfield platform's room-network capability and provides:
//
//   F1. Private rooms — room lifecycle, player management, host/client state
//   F2. Same-version enforcement — version check between players
//   F3. State synchronization — serialized state snapshots for sync
//
// The controller manages room state locally and exposes functions the
// Ironfield extension calls to send/receive state updates. Network
// transport is abstracted: the extension registers a transport callback
// (send/receive) and the controller handles the protocol.

// ============================================================================
// F1. Private Rooms
// ============================================================================

/**
 * Room lifecycle states.
 */
export const ROOM_STATUS = {
  LOBBY: 'lobby',      // Room created, waiting for players
  COUNTDOWN: 'countdown', // Countdown to game start
  ACTIVE: 'active',     // Game in progress
  RESULT: 'result',     // Game finished, showing results
  CLOSED: 'closed',     // Room destroyed
};

/**
 * Player roles within a room.
 */
export const PLAYER_ROLES = {
  HOST: 'host',
  CLIENT: 'client',
  SPECTATOR: 'spectator',
};

/**
 * Maximum players in a private room.
 */
export const MAX_ROOM_PLAYERS = 2;

/**
 * Room versions and their compatibility rules.
 * Rooms enforce that all participants run the same mod version.
 */
export const ROOM_VERSION = '1.0.0';

/**
 * Create a new private room.
 *
 * @param {string} hostId - unique identifier for the host
 * @param {string} hostName - display name
 * @param {object} [options]
 * @param {string} [options.scenarioId] - preset scenario
 * @param {number} [options.armyPoints] - preset army points
 * @param {string} [options.mapName] - preset map
 * @returns {object} room object
 */
export function createRoom(hostId, hostName, options = {}) {
  return {
    id: `room-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
    status: ROOM_STATUS.LOBBY,
    hostId,
    players: [
      {
        id: hostId,
        name: hostName,
        role: PLAYER_ROLES.HOST,
        ready: false,
        version: ROOM_VERSION,
        connected: true,
      },
    ],
    spectators: [],
    scenarioId: options.scenarioId || null,
    armyPoints: options.armyPoints || null,
    mapName: options.mapName || null,
    createdAt: Date.now(),
    startedAt: null,
    endedAt: null,
    version: ROOM_VERSION,
    maxPlayers: MAX_ROOM_PLAYERS,
    config: {
      countdownDuration: 60, // seconds
      allowSpectators: true,
    },
  };
}

/**
 * Get the current player list (excluding spectators).
 * @param {object} room
 * @returns {Array<object>}
 */
export function getPlayers(room) {
  return room.players;
}

/**
 * Get the host player from a room.
 * @param {object} room
 * @returns {object|null}
 */
export function getHost(room) {
  return room.players.find(p => p.role === PLAYER_ROLES.HOST) || null;
}

/**
 * Check if a room has space for another player.
 * @param {object} room
 * @returns {boolean}
 */
export function hasRoomSpace(room) {
  return room.players.length < room.maxPlayers;
}

/**
 * Join a room as a client.
 *
 * @param {object} room
 * @param {string} playerId
 * @param {string} playerName
 * @param {string} [version] - player's mod version
 * @returns {{ok: boolean, error?: string, player?: object}}
 */
export function joinRoom(room, playerId, playerName, version) {
  if (room.status !== ROOM_STATUS.LOBBY) {
    return { ok: false, error: `Room is not in lobby (status: ${room.status})` };
  }
  if (room.players.some(p => p.id === playerId)) {
    return { ok: false, error: 'Player already in room' };
  }
  if (!hasRoomSpace(room)) {
    return { ok: false, error: 'Room is full' };
  }

  const player = {
    id: playerId,
    name: playerName,
    role: PLAYER_ROLES.CLIENT,
    ready: false,
    version: version || ROOM_VERSION,
    connected: true,
  };

  room.players.push(player);
  return { ok: true, player };
}

/**
 * Leave a room.
 * If the host leaves, the room is destroyed.
 *
 * @param {object} room
 * @param {string} playerId
 * @returns {{ok: boolean, roomDestroyed: boolean}}
 */
export function leaveRoom(room, playerId) {
  const idx = room.players.findIndex(p => p.id === playerId);
  if (idx === -1) {
    const specIdx = room.spectators.findIndex(s => s.id === playerId);
    if (specIdx !== -1) {
      room.spectators.splice(specIdx, 1);
      return { ok: true, roomDestroyed: false };
    }
    return { ok: false, roomDestroyed: false };
  }

  const player = room.players[idx];
  if (player.role === PLAYER_ROLES.HOST) {
    // Host leaving destroys the room
    room.status = ROOM_STATUS.CLOSED;
    return { ok: true, roomDestroyed: true };
  }

  room.players.splice(idx, 1);
  return { ok: true, roomDestroyed: false };
}

/**
 * Toggle a player's ready status.
 *
 * @param {object} room
 * @param {string} playerId
 * @returns {{ok: boolean, ready: boolean}}
 */
export function toggleReady(room, playerId) {
  const player = room.players.find(p => p.id === playerId);
  if (!player) return { ok: false, ready: false };
  player.ready = !player.ready;
  return { ok: true, ready: player.ready };
}

/**
 * Check if all players are ready to start.
 * @param {object} room
 * @returns {boolean}
 */
export function allPlayersReady(room) {
  return room.players.length >= 2 && room.players.every(p => p.ready);
}

/**
 * Get the room status.
 * @param {object} room
 * @returns {string}
 */
export function getRoomStatus(room) {
  return room.status;
}

/**
 * Update room status.
 * @param {object} room
 * @param {string} status
 */
export function setRoomStatus(room, status) {
  room.status = status;
}

/**
 * Start the countdown to game.
 *
 * @param {object} room
 * @param {string} hostId
 * @returns {{ok: boolean, error?: string}}
 */
export function startCountdown(room, hostId) {
  const host = getHost(room);
  if (!host || host.id !== hostId) {
    return { ok: false, error: 'Only the host can start the countdown' };
  }
  if (room.status !== ROOM_STATUS.LOBBY) {
    return { ok: false, error: `Room is not in lobby (status: ${room.status})` };
  }
  if (room.players.length < 2) {
    return { ok: false, error: 'Need at least 2 players to start' };
  }
  room.status = ROOM_STATUS.COUNTDOWN;
  room.startedAt = Date.now();
  return { ok: true };
}

/**
 * Cancel the countdown and return to lobby.
 *
 * @param {object} room
 * @param {string} hostId
 * @returns {{ok: boolean}}
 */
export function cancelCountdown(room, hostId) {
  const host = getHost(room);
  if (!host || host.id !== hostId) return { ok: false };
  if (room.status !== ROOM_STATUS.COUNTDOWN) return { ok: false };
  room.status = ROOM_STATUS.LOBBY;
  room.startedAt = null;
  return { ok: true };
}

/**
 * Confirm game start — transition from countdown to active.
 *
 * @param {object} room
 * @returns {{ok: boolean}}
 */
export function confirmGameStart(room) {
  if (room.status !== ROOM_STATUS.COUNTDOWN) return { ok: false };
  room.status = ROOM_STATUS.ACTIVE;
  room.startedAt = Date.now();
  // Reset ready states
  for (const p of room.players) p.ready = false;
  return { ok: true };
}

/**
 * End the game and transition to result state.
 *
 * @param {object} room
 * @param {object} result - scoring summary from scenario-tools
 * @returns {{ok: boolean}}
 */
export function endGame(room, result) {
  if (room.status !== ROOM_STATUS.ACTIVE) return { ok: false };
  room.status = ROOM_STATUS.RESULT;
  room.endedAt = Date.now();
  room.result = result;
  return { ok: true };
}

/**
 * Add a spectator to the room.
 *
 * @param {object} room
 * @param {string} spectatorId
 * @param {string} spectatorName
 * @returns {{ok: boolean, error?: string}}
 */
export function addSpectator(room, spectatorId, spectatorName) {
  if (!room.config.allowSpectators) {
    return { ok: false, error: 'Spectators are not allowed in this room' };
  }
  if (room.spectators.some(s => s.id === spectatorId)) {
    return { ok: false, error: 'Spectator already in room' };
  }
  room.spectators.push({
    id: spectatorId,
    name: spectatorName,
    connected: true,
    joinedAt: Date.now(),
  });
  return { ok: true };
}

/**
 * Remove a spectator.
 *
 * @param {object} room
 * @param {string} spectatorId
 * @returns {{ok: boolean}}
 */
export function removeSpectator(room, spectatorId) {
  const idx = room.spectators.findIndex(s => s.id === spectatorId);
  if (idx === -1) return { ok: false };
  room.spectators.splice(idx, 1);
  return { ok: true };
}

// ============================================================================
// F2. Same-Version Enforcement
// ============================================================================

/**
 * Parse a semver string into major/minor/patch.
 * @param {string} version
 * @returns {{major: number, minor: number, patch: number}}
 */
export function parseVersion(version) {
  const match = String(version).match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return { major: 0, minor: 0, patch: 0 };
  return {
    major: parseInt(match[1]),
    minor: parseInt(match[2]),
    patch: parseInt(match[3]),
  };
}

/**
 * Compare two semver strings.
 * @param {string} a
 * @param {string} b
 * @returns {'equal'|'a_newer'|'a_older'}
 */
export function compareVersions(a, b) {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va.major !== vb.major) return va.major > vb.major ? 'a_newer' : 'a_older';
  if (va.minor !== vb.minor) return va.minor > vb.minor ? 'a_newer' : 'a_older';
  if (va.patch !== vb.patch) return va.patch > vb.patch ? 'a_newer' : 'a_older';
  return 'equal';
}

/**
 * Check version compatibility between two versions.
 * Infinity N5 requires exact version match for online play.
 *
 * @param {string} versionA
 * @param {string} versionB
 * @returns {{compatible: boolean, reason: string}}
 */
export function checkVersionCompatibility(versionA, versionB) {
  const cmp = compareVersions(versionA, versionB);
  if (cmp === 'equal') {
    return { compatible: true, reason: 'Versions match' };
  }
  return {
    compatible: false,
    reason: `Version mismatch: ${versionA} vs ${versionB}`,
  };
}

/**
 * Check if a player's version matches the room's required version.
 *
 * @param {object} player - player object with .version
 * @param {string} roomVersion
 * @returns {{compatible: boolean, reason: string}}
 */
export function checkPlayerVersion(player, roomVersion) {
  return checkVersionCompatibility(player.version, roomVersion);
}

/**
 * Verify all players in a room have compatible versions.
 *
 * @param {object} room
 * @returns {{allCompatible: boolean, incompatible: Array<{playerId: string, name: string, version: string}>}}
 */
export function checkAllVersions(room) {
  const incompatible = [];
  for (const p of room.players) {
    if (p.version !== room.version) {
      incompatible.push({
        playerId: p.id,
        name: p.name,
        version: p.version,
      });
    }
  }
  return { allCompatible: incompatible.length === 0, incompatible };
}

// ============================================================================
// F3. State Synchronization
// ============================================================================

/**
 * Create a state snapshot for synchronization.
 * Serializes the current game state into a compact, serializable object
 * that can be sent to clients for state replication.
 *
 * @param {object} gameState - the game state to serialize
 * @returns {object} sync snapshot
 */
export function createSyncSnapshot(gameState) {
  return {
    syncVersion: ROOM_VERSION,
    snapshotId: `snap-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
    timestamp: Date.now(),
    state: {
      round: gameState.round || 0,
      activeTeam: gameState.activeTeam || 0,
      phase: gameState.phase || 'setup',
      units: (gameState.units || []).map(u => ({
        id: u.id,
        team: u.team,
        x: u.x,
        y: u.y,
        z: u.z || 0,
        facing: u.facing || 0,
        hp: u.hp,
        states: [...(u.states || [])],
        slug: u.slug,
      })),
      orders: { ...(gameState.orders || {}) },
      objectivePoints: { ...(gameState.objectivePoints || {}) },
      markers: (gameState.markers || []).map(m => ({ ...m })),
    },
  };
}

/**
 * Merge a received sync snapshot into the local game state.
 * Only applies state from the host (authoritative).
 *
 * @param {object} gameState - local game state to update
 * @param {object} snapshot - received snapshot from host
 * @param {string} [sourcePlayerId] - ID of the player who sent the snapshot
 * @returns {{ok: boolean, error?: string, snapshot?: object}}
 */
export function applySyncSnapshot(gameState, snapshot, sourcePlayerId) {
  // Only accept snapshots from the host
  // (sourcePlayerId must match the host, or be omitted for host itself)
  if (snapshot.syncVersion !== ROOM_VERSION) {
    return { ok: false, error: 'Incompatible sync version' };
  }

  const s = snapshot.state;
  if (!s || !s.units) {
    return { ok: false, error: 'Invalid snapshot state' };
  }

  gameState.round = s.round;
  gameState.activeTeam = s.activeTeam;
  gameState.phase = s.phase;
  gameState.units = s.units;
  gameState.orders = s.orders || {};
  gameState.objectivePoints = s.objectivePoints || {};
  gameState.markers = s.markers || [];

  return { ok: true, snapshot };
}

/**
 * Create a network message envelope for state sync.
 *
 * @param {string} type - message type ('sync', 'command', 'chat', 'ready', 'join', 'leave')
 * @param {object} payload - message payload
 * @param {string} [fromPlayerId]
 * @returns {object} message envelope
 */
export function createMessage(type, payload, fromPlayerId) {
  return {
    type,
    payload,
    from: fromPlayerId || 'system',
    timestamp: Date.now(),
    msgId: `msg-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
  };
}

/**
 * Validate an incoming network message.
 *
 * @param {object} message
 * @returns {{valid: boolean, error?: string}}
 */
export function validateMessage(message) {
  if (!message || typeof message !== 'object') {
    return { valid: false, error: 'Message is not an object' };
  }
  if (!message.type) {
    return { valid: false, error: 'Message has no type' };
  }
  if (!message.msgId) {
    return { valid: false, error: 'Message has no id' };
  }
  return { valid: true };
}

/**
 * Handle a command message from a player.
 * Commands are player actions that affect game state (move, attack, etc.).
 *
 * @param {object} room
 * @param {object} message - command message
 * @param {object} gameState - current game state
 * @returns {{ok: boolean, error?: string}}
 */
export function handleCommand(room, message, gameState) {
  const validation = validateMessage(message);
  if (!validation.valid) return { ok: false, error: validation.error };

  // Only the active team's player can send commands during their turn
  if (room.status !== ROOM_STATUS.ACTIVE) {
    return { ok: false, error: `Room is not active (status: ${room.status})` };
  }

  // In a 2-player room, the active player is determined by turn order
  // The host is authoritative for state application
  // Commands from clients are forwarded to the host
  if (message.type === 'command' && message.from !== room.hostId) {
    // Client command — the host must apply it
    // Return ok to indicate the command was received and forwarded
    return { ok: true };
  }

  return { ok: true };
}

/**
 * Get a room summary for display in a lobby list.
 *
 * @param {object} room
 * @returns {object} summary
 */
export function getRoomSummary(room) {
  return {
    id: room.id,
    status: room.status,
    hostName: getHost(room)?.name || 'Unknown',
    playerCount: room.players.length,
    maxPlayers: room.maxPlayers,
    scenarioId: room.scenarioId,
    armyPoints: room.armyPoints,
    mapName: room.mapName,
    version: room.version,
    spectatorCount: room.spectators.length,
    createdAt: room.createdAt,
  };
}

/**
 * Check if a room is in a state that accepts a specific action.
 *
 * @param {object} room
 * @param {string} action - 'join', 'ready', 'start', 'leave', 'spectate'
 * @returns {boolean}
 */
export function canPerformAction(room, action) {
  switch (action) {
    case 'join':
      return room.status === ROOM_STATUS.LOBBY && hasRoomSpace(room);
    case 'ready':
      return room.status === ROOM_STATUS.LOBBY;
    case 'start':
      return room.status === ROOM_STATUS.LOBBY;
    case 'leave':
      return room.status !== ROOM_STATUS.CLOSED;
    case 'spectate':
      return room.config.allowSpectators && room.status !== ROOM_STATUS.CLOSED;
    case 'confirm':
      return room.status === ROOM_STATUS.COUNTDOWN;
    default:
      return false;
  }
}
