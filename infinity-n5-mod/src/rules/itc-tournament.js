// ITC Tournament Controller — Phase O (P1 parity)
//
// Ironfield controller layer for Infinity Tournament Circuit (ITC) /
// ITS Season 18 competitive play. Implements the tournament-specific
// systems required for competitive play that are not covered by the
// general scenario and scoring controllers.
//
// Each function is a pure controller: it consumes tournament data and
// produces results the widget layer renders. No UI — the Ironfield
// widget calls these functions and displays the returned data.
//
// Tools implemented (Phase O):
//   O1. Tactical Objectives Deck   — draw/discard/reveal/accomplish
//   O2. Classified Objectives Deck — private objectives, INTELCOM, S/C card
//   O3. Battle Conditions Deck     — game-wide modifiers and penalties
//   O4. Extras modes               — 7 ITS extras with mode-specific rules
//   O5. Scoresheet management      — tournament round tracking
//   O6. Tiebreak ordering          — TP → OP → VP ranking
//   O7. Tournament round management — rounds by player count
//   O8. Army list validation       — SWC, characters, tournament compliance

// ============================================================================
// O1. Tactical Objectives Deck
// ============================================================================

/**
 * Tactical Objectives Deck — the standard ITS objectives deck.
 *
 * Players draw 4 cards, discard 1, and keep 3 as private objectives.
 * At the start of the first Game Round, each player reveals one objective
 * simultaneously. "Priority Target" must be revealed if held.
 * Having accomplished more objectives than the adversary gives 1 extra
 * Objective Point.
 *
 * Source: ITS Season 18, p.38 (data/extras.json).
 */

/**
 * Standard Tactical Objectives Deck contents.
 * Each objective has an id, name, and point value.
 */
export const TACTICAL_OBJECTIVES_DECK = [
  { id: 'to-secure-area', name: 'Secure the Area', points: 1, description: 'Control the most sectors at end of game.' },
  { id: 'to-capture-data', name: 'Capture Data', points: 2, description: 'Hold the data point at end of game.' },
  { id: 'to-extract-intel', name: 'Extract Intel', points: 2, description: 'Extract a model from the table.' },
  { id: 'to-intercept', name: 'Intercept', points: 1, description: 'Prevent the adversary from achieving their objective.' },
  { id: 'to-priority-target', name: 'Priority Target', points: 2, description: 'Eliminate the designated target. Must be revealed if held.' },
  { id: 'to-sabotage', name: 'Sabotage', points: 1, description: 'Disrupt the adversary operations.' },
  { id: 'to-recon', name: 'Recon', points: 1, description: 'Gain intelligence on the adversary position.' },
  { id: 'to-hold-line', name: 'Hold the Line', points: 1, description: 'Maintain control of a designated sector.' },
  { id: 'to-sweep', name: 'Sweep', points: 1, description: 'Clear enemy models from a sector.' },
  { id: 'to-escort', name: 'Escort', points: 2, description: 'Keep a designated model alive until end of game.' },
];

/**
 * Create a tactical objectives player state.
 *
 * @param {object} [options]
 * @param {string} [options.playerId] - player identifier
 * @param {string} [options.playerName] - player display name
 * @returns {object} tactical objectives state
 */
export function createTacticalObjectives(options = {}) {
  return {
    kind: 'tactical_objectives',
    playerId: options.playerId || null,
    playerName: options.playerName || null,
    drawn: [],       // 4 drawn cards
    objectives: [],  // 3 kept objectives (after discard)
    discarded: [],   // discarded card
    revealed: null,  // revealed objective (set at start of round 1)
    accomplished: [], // objectives accomplished during the game
  };
}

/**
 * Draw 4 cards from the deck into the drawn pool.
 *
 * @param {object} state - tactical objectives state
 * @param {Array} [deck] - custom deck (defaults to TACTICAL_OBJECTIVES_DECK)
 * @param {function} [rng] - RNG function
 * @returns {object} updated state
 */
export function drawTacticalObjectives(state, deck, rng = Math.random) {
  const cardDeck = deck || TACTICAL_OBJECTIVES_DECK;
  const shuffled = [...cardDeck].sort(() => rng() - 0.5);
  const drawn = shuffled.slice(0, 4);
  return { ...state, drawn };
}

/**
 * Discard one drawn card and keep the remaining 3 as objectives.
 *
 * @param {object} state - tactical objectives state (must have drawn cards)
 * @param {number} discardIndex - index in the drawn array to discard
 * @returns {object} updated state
 */
export function discardTacticalObjective(state, discardIndex) {
  if (!state.drawn || state.drawn.length < 4) {
    return { ...state, discardError: 'Must draw 4 cards before discarding' };
  }
  if (discardIndex < 0 || discardIndex >= state.drawn.length) {
    return { ...state, discardError: 'Invalid discard index' };
  }
  const [discarded] = state.drawn.splice(discardIndex, 1);
  return {
    ...state,
    objectives: [...state.drawn],
    discarded: [discarded],
    discardError: undefined,
  };
}

/**
 * Reveal one objective at the start of the first Game Round.
 * "Priority Target" must be revealed if held.
 *
 * @param {object} state - tactical objectives state
 * @param {number} revealIndex - index in objectives to reveal
 * @returns {object} updated state
 */
export function revealTacticalObjective(state, revealIndex) {
  if (!state.objectives || state.objectives.length === 0) {
    return { ...state, revealError: 'No objectives to reveal' };
  }

  // Check if Priority Target is held — must reveal it
  const hasPriority = state.objectives.some(o => o.id === 'to-priority-target');
  if (hasPriority && revealIndex !== state.objectives.findIndex(o => o.id === 'to-priority-target')) {
    return { ...state, revealError: 'Priority Target must be revealed if held' };
  }

  if (revealIndex < 0 || revealIndex >= state.objectives.length) {
    return { ...state, revealError: 'Invalid reveal index' };
  }

  return {
    ...state,
    revealed: state.objectives[revealIndex],
    revealError: undefined,
  };
}

/**
 * Mark an objective as accomplished.
 * An objective is accomplished when the player has at least 1 Objective
 * Point from it.
 *
 * @param {object} state - tactical objectives state
 * @param {string} objectiveId - the objective to mark accomplished
 * @returns {object} updated state
 */
export function accomplishTacticalObjective(state, objectiveId) {
  if (state.accomplished.includes(objectiveId)) {
    return state;
  }
  return { ...state, accomplished: [...state.accomplished, objectiveId] };
}

/**
 * Calculate tactical objective points.
 * Each accomplished objective earns its point value.
 * Having accomplished more objectives than the adversary gives 1 extra
 * Objective Point.
 *
 * @param {object} state - tactical objectives state
 * @returns {number} total tactical objective points
 */
export function calculateTacticalObjectivePoints(state) {
  let points = 0;
  for (const id of state.accomplished) {
    const obj = state.objectives.find(o => o.id === id);
    if (obj) points += obj.points;
  }
  return points;
}

/**
 * Determine if a player accomplished more objectives than the adversary
 * (for the extra Objective Point tiebreaker).
 *
 * @param {object} stateA - player A state
 * @param {object} stateB - player B state
 * @returns {'A'|'B'|'tie'} who accomplished more
 */
export function compareObjectiveCount(stateA, stateB) {
  const a = stateA.accomplished.length;
  const b = stateB.accomplished.length;
  if (a > b) return 'A';
  if (b > a) return 'B';
  return 'tie';
}

/**
 * Use a Command Token to discard one objective and draw a new one.
 *
 * @param {object} state - tactical objectives state
 * @param {number} objectiveIndex - index in objectives to discard
 * @param {Array} [deck] - custom deck
 * @param {function} [rng] - RNG function
 * @returns {object} updated state
 */
export function redrawTacticalObjective(state, objectiveIndex, deck, rng = Math.random) {
  if (!state.objectives || objectiveIndex < 0 || objectiveIndex >= state.objectives.length) {
    return { ...state, redrawError: 'Invalid objective index' };
  }

  const discarded = state.objectives.splice(objectiveIndex, 1)[0];
  const cardDeck = deck || TACTICAL_OBJECTIVES_DECK;
  const remaining = cardDeck.filter(c =>
    !state.objectives.some(o => o.id === c.id) && c.id !== discarded.id
  );
  const shuffled = [...remaining].sort(() => rng() - 0.5);
  const newCard = shuffled[0];

  if (!newCard) {
    return { ...state, objectives: [...state.objectives, discarded], redrawError: 'No cards remaining in deck' };
  }

  return {
    ...state,
    objectives: [...state.objectives, newCard],
    discarded: [...(state.discarded || []), discarded],
    redrawError: undefined,
  };
}

// ============================================================================
// O2. Classified Objectives Deck
// ============================================================================

/**
 * Classified Objectives Deck — private information objectives.
 *
 * Players select Classified Objectives from a Classified Deck. Content
 * is Private Information. After choosing the first Classified Objective,
 * the player informs the adversary if that card is their Classified
 * Objective or their INTELCOM Card. At the end of the last Game Round,
 * in Initiative order, the player adds the Support and Control Card value
 * to Victory Points in a ZO of their choice (if they have a Trooper there
 * in a non-Null State).
 *
 * Source: ITS Season 18, p.34 (data/extras.json).
 */

/**
 * Standard Classified Objectives Deck contents.
 */
export const CLASSIFIED_OBJECTIVES_DECK = [
  { id: 'co-infiltrate', name: 'Infiltrate', points: 2, description: 'Infiltrate the enemy deployment zone.' },
  { id: 'co-sabotage', name: 'Sabotage', points: 2, description: 'Sabotage enemy operations.' },
  { id: 'co-assassinate', name: 'Assassinate', points: 3, description: 'Eliminate a designated high-value target.' },
  { id: 'co-rescue', name: 'Rescue', points: 2, description: 'Extract a captured operative.' },
  { id: 'co-intelligence', name: 'Intelligence', points: 1, description: 'Gain strategic intelligence.' },
  { id: 'co-defend', name: 'Defend', points: 1, description: 'Hold a strategic position.' },
];

/**
 * Create a classified objectives player state.
 *
 * @param {object} [options]
 * @param {string} [options.playerId]
 * @param {string} [options.playerName]
 * @returns {object} classified objectives state
 */
export function createClassifiedObjectives(options = {}) {
  return {
    kind: 'classified_objectives',
    playerId: options.playerId || null,
    playerName: options.playerName || null,
    selected: [],       // selected classified objectives
    intelcomCard: null, // INTELCOM card (private)
    supportControlCard: null, // Support & Control card (private)
    announced: false,   // whether the first selection was announced
  };
}

/**
 * Select a classified objective from the deck.
 *
 * @param {object} state - classified objectives state
 * @param {string} objectiveId - the objective to select
 * @param {Array} [deck] - custom deck
 * @returns {object} updated state
 */
export function selectClassifiedObjective(state, objectiveId, deck) {
  const cardDeck = deck || CLASSIFIED_OBJECTIVES_DECK;
  const objective = cardDeck.find(o => o.id === objectiveId);
  if (!objective) {
    return { ...state, selectError: `Unknown objective: ${objectiveId}` };
  }

  // First selection: announce whether this is the Classified Objective or INTELCOM
  const isFirst = state.selected.length === 0;
  const announced = isFirst ? {
    isClassifiedObjective: true,
    note: 'Player announces whether this card is their Classified Objective or INTELCOM Card',
  } : null;

  return {
    ...state,
    selected: [...state.selected, objective],
    announced,
    selectError: undefined,
  };
}

/**
 * Generate the INTELCOM and Support/Control cards for a player.
 * These are private cards drawn from the deck.
 *
 * @param {object} state - classified objectives state
 * @param {Array} [deck] - custom deck
 * @param {function} [rng] - RNG function
 * @returns {object} updated state
 */
export function generatePrivateCards(state, deck, rng = Math.random) {
  const cardDeck = deck || CLASSIFIED_OBJECTIVES_DECK;
  const shuffled = [...cardDeck].sort(() => rng() - 0.5);

  const intelcom = shuffled[0];
  const supportControl = {
    ...shuffled[1],
    supportValue: Math.floor(rng() * 5) + 1, // 1-5 VP
  };

  return {
    ...state,
    intelcomCard: intelcom,
    supportControlCard: supportControl,
  };
}

/**
 * Calculate classified objective points.
 *
 * @param {object} state - classified objectives state
 * @returns {number} total classified objective points
 */
export function calculateClassifiedObjectivePoints(state) {
  return state.selected.reduce((sum, o) => sum + (o.points || 0), 0);
}

/**
 * Apply the Support & Control card to Victory Points.
 * At the end of the last Game Round, in Initiative order, the player adds
 * the Support and Control Card value to Victory Points in a ZO of their
 * choice, provided they have at least one Trooper in that ZO in a
 * non-Null State.
 *
 * @param {object} state - classified objectives state
 * @param {number} victoryPoints - current Victory Points
 * @param {boolean} hasTrooperInZo - whether player has a trooper in the chosen ZO
 * @returns {number} updated Victory Points
 */
export function applySupportControlCard(state, victoryPoints, hasTrooperInZo) {
  if (!state.supportControlCard) return victoryPoints;
  if (!hasTrooperInZo) return victoryPoints;
  return victoryPoints + state.supportControlCard.supportValue;
}

// ============================================================================
// O3. Battle Conditions Deck
// ============================================================================

/**
 * Battle Conditions Deck — game-wide modifiers, bonuses, or penalties.
 *
 * Battle Conditions are drawn from the Battle Conditions Deck and applied
 * to the game. They establish modifiers, bonuses or penalties throughout
 * the game.
 *
 * Source: ITS Season 18, p.39 (data/extras.json).
 */

/**
 * Standard Battle Conditions Deck contents.
 * Each condition has an id, name, type, and effect.
 */
export const BATTLE_CONDITIONS_DECK = [
  { id: 'bc-hostile-environment', name: 'Hostile Environment', type: 'penalty', effect: 'All models suffer -1 MOV.', description: 'The environment is harsh, reducing movement.' },
  { id: 'bc-friendly-environment', name: 'Friendly Environment', type: 'bonus', effect: 'All models gain +1 MOV.', description: 'The environment is favorable, increasing movement.' },
  { id: 'bc-combat-protocol', name: 'Combat Protocol', type: 'modifier', effect: 'All CC attacks gain +1 burst.', description: 'Tactical protocol enhancing close combat.' },
  { id: 'bc-emergency-protocol', name: 'Emergency Protocol', type: 'modifier', effect: 'All models gain Dogged.', description: 'Emergency measures grant resilience.' },
  { id: 'bc-restricted-terrain', name: 'Restricted Terrain', type: 'penalty', effect: 'All vertical terrain provides cover.', description: 'Terrain configuration changes cover rules.' },
  { id: 'bc-urban-warfare', name: 'Urban Warfare', type: 'modifier', effect: 'All buildings provide cover against BS attacks.', description: 'City fighting enhances defensive positions.' },
  { id: 'bc-night-operations', name: 'Night Operations', type: 'penalty', effect: 'All models lose 360º visor benefits.', description: 'Low visibility degrades sensory equipment.' },
  { id: 'bc-fortified-positions', name: 'Fortified Positions', type: 'bonus', effect: 'All cover provides +1 additional cover bonus.', description: 'Defensive positions are enhanced.' },
];

/**
 * Create a battle conditions state.
 *
 * @returns {object} battle conditions state
 */
export function createBattleConditions() {
  return {
    kind: 'battle_conditions',
    active: [],      // currently active conditions
    drawn: [],       // drawn but not yet applied
    round: 0,        // current game round
  };
}

/**
 * Draw a battle condition from the deck.
 *
 * @param {object} state - battle conditions state
 * @param {Array} [deck] - custom deck
 * @param {function} [rng] - RNG function
 * @returns {object} updated state
 */
export function drawBattleCondition(state, deck, rng = Math.random) {
  const cardDeck = deck || BATTLE_CONDITIONS_DECK;
  const remaining = cardDeck.filter(c =>
    !state.active.some(a => a.id === c.id) &&
    !state.drawn.some(d => d.id === c.id)
  );
  if (remaining.length === 0) {
    return { ...state, drawError: 'No battle conditions remaining' };
  }
  const shuffled = [...remaining].sort(() => rng() - 0.5);
  return { ...state, drawn: [...state.drawn, shuffled[0]], drawError: undefined };
}

/**
 * Activate a drawn battle condition.
 *
 * @param {object} state - battle conditions state
 * @param {string} conditionId - the condition to activate
 * @returns {object} updated state
 */
export function activateBattleCondition(state, conditionId) {
  const drawn = state.drawn.find(d => d.id === conditionId);
  if (!drawn) {
    return { ...state, activateError: `Condition ${conditionId} not drawn` };
  }
  return {
    ...state,
    active: [...state.active, drawn],
    drawn: state.drawn.filter(d => d.id !== conditionId),
    activateError: undefined,
  };
}

/**
 * Deactivate a battle condition (e.g., at end of round).
 *
 * @param {object} state - battle conditions state
 * @param {string} conditionId - the condition to deactivate
 * @returns {object} updated state
 */
export function deactivateBattleCondition(state, conditionId) {
  return {
    ...state,
    active: state.active.filter(a => a.id !== conditionId),
  };
}

/**
 * Get all active battle conditions.
 *
 * @param {object} state - battle conditions state
 * @returns {Array} active conditions
 */
export function getActiveBattleConditions(state) {
  return [...state.active];
}

/**
 * Get the effect of all active battle conditions as a summary.
 *
 * @param {object} state - battle conditions state
 * @returns {Array<{id, name, type, effect}>}
 */
export function getBattleConditionEffects(state) {
  return state.active.map(c => ({
    id: c.id,
    name: c.name,
    type: c.type,
    effect: c.effect,
  }));
}

// ============================================================================
// O4. Extras Modes
// ============================================================================

/**
 * ITS Season 18 extras modes.
 *
 * Each extra defines mode-specific rules that modify the standard ITS
 * gameplay. The controller applies the appropriate rules based on the
 * selected extra.
 *
 * Source: data/extras.json (ITS Season 18, pp.27-29).
 */
export const EXTRAS_MODES = {
  'escalation-tournament': {
    id: 'escalation-tournament',
    name: 'Escalation Tournament',
    page: 27,
    description: 'Progressive army-point escalation across rounds.',
    rules: {
      progressiveArmyPoints: true,
      classifiedDeck: true,
      tacticalObjectives: true,
      battleConditions: true,
      reinforcements: false,
      teamOps: false,
    },
  },
  'free-game': {
    id: 'free-game',
    name: 'Free Game',
    page: 27,
    description: 'Open play format.',
    rules: {
      progressiveArmyPoints: false,
      classifiedDeck: false,
      tacticalObjectives: false,
      battleConditions: false,
      reinforcements: false,
      teamOps: false,
    },
  },
  'soldiers-of-fortune': {
    id: 'soldiers-of-fortune',
    name: 'Soldiers of Fortune',
    page: 27,
    description: 'Mercenary troops can differ per Army List; fielding mercenaries costs 1 SWC. No duplication of Characters.',
    rules: {
      progressiveArmyPoints: false,
      classifiedDeck: true,
      tacticalObjectives: true,
      battleConditions: true,
      reinforcements: false,
      teamOps: false,
      mercenarySWCCost: 1,
      noCharacterDuplication: true,
    },
  },
  'direct-action': {
    id: 'direct-action',
    name: 'Direct Action',
    page: 28,
    description: 'No frills: four scenarios, no Classified Deck, no HVT Models, no terrain special-skill advantages.',
    rules: {
      progressiveArmyPoints: false,
      classifiedDeck: false,
      tacticalObjectives: true,
      battleConditions: true,
      reinforcements: false,
      teamOps: false,
      noHVT: true,
      noTerrainSpecialSkills: true,
      scenarioCount: 4,
    },
  },
  'reinforcements': {
    id: 'reinforcements',
    name: 'Reinforcements',
    page: 28,
    description: 'Reinforcement Rules are used; all players must use Reinforcements.',
    rules: {
      progressiveArmyPoints: false,
      classifiedDeck: true,
      tacticalObjectives: true,
      battleConditions: true,
      reinforcements: true,
      teamOps: false,
    },
  },
  'resilience-operations': {
    id: 'resilience-operations',
    name: 'Resilience Operations',
    page: 29,
    description: 'Official Events use Tactical Objectives Deck and Battle Conditions Deck. No ITS scenarios, no Classified Deck.',
    rules: {
      progressiveArmyPoints: false,
      classifiedDeck: false,
      tacticalObjectives: true,
      battleConditions: true,
      reinforcements: false,
      teamOps: false,
      noITSScenarios: true,
    },
  },
  'team-ops': {
    id: 'team-ops',
    name: 'Team-Ops',
    page: 29,
    description: 'Team-Ops rules allowed; Spec-Ops Special Skill and units are NOT permitted. One Team-Ops group per player (LI, HI, REM or equivalent).',
    rules: {
      progressiveArmyPoints: false,
      classifiedDeck: true,
      tacticalObjectives: true,
      battleConditions: true,
      reinforcements: false,
      teamOps: true,
      noSpecOps: true,
      maxTeamOpsGroups: 1,
    },
  },
};

/**
 * Get an extra mode by ID.
 * @param {string} extraId
 * @returns {object|null}
 */
export function getExtraMode(extraId) {
  return EXTRAS_MODES[extraId] || null;
}

/**
 * List all available extra modes.
 * @returns {Array<{id, name, page, description}>}
 */
export function listExtraModes() {
  return Object.values(EXTRAS_MODES).map(e => ({
    id: e.id,
    name: e.name,
    page: e.page,
    description: e.description,
  }));
}

/**
 * Apply an extra mode's rules to a game setup.
 * Returns the modified setup with the extra's rules applied.
 *
 * @param {object} setup - game setup (from createScenarioSetup or similar)
 * @param {string} extraId - the extra mode ID
 * @returns {object} updated setup with extra rules
 */
export function applyExtraMode(setup, extraId) {
  const extra = getExtraMode(extraId);
  if (!extra) return { ...setup, extraError: `Unknown extra: ${extraId}` };

  return {
    ...setup,
    extra: {
      id: extra.id,
      name: extra.name,
      rules: { ...extra.rules },
    },
    extraError: undefined,
  };
}

/**
 * Check if a specific rule is enabled by the current extra mode.
 *
 * @param {string} extraId - the extra mode ID
 * @param {string} rule - the rule key (e.g., 'classifiedDeck', 'reinforcements')
 * @returns {boolean}
 */
export function isRuleEnabled(extraId, rule) {
  const extra = getExtraMode(extraId);
  if (!extra) return false;
  return !!extra.rules[rule];
}

// ============================================================================
// O5. Scoresheet Management
// ============================================================================

/**
 * Tournament scoresheet — tracks per-round scores for each player.
 *
 * Mirrors the official ITS control chart (control-tables.pdf):
 * per-round Objective Points, Victory Points, and Tournament Points
 * for both players.
 */

/**
 * Create a tournament scoresheet.
 *
 * @param {object} [options]
 * @param {string} [options.tournamentName]
 * @param {string[]} [options.players] - player names
 * @param {number} [options.rounds] - number of rounds (default: 3)
 * @returns {object} scoresheet
 */
export function createScoresheet(options = {}) {
  return {
    kind: 'scoresheet',
    tournamentName: options.tournamentName || 'Tournament',
    players: [...(options.players || ['Player A', 'Player B'])],
    rounds: options.rounds || 3,
    entries: [], // per-round entries
  };
}

/**
 * Record a round result on the scoresheet.
 *
 * @param {object} sheet - scoresheet
 * @param {object} entry - round entry
 * @param {number} entry.round - round number (1-based)
 * @param {string} entry.scenario - scenario name
 * @param {string} entry.table - table number
 * @param {string} entry.playerA - player A name
 * @param {string} entry.playerB - player B name
 * @param {number} entry.playerAPts - player A objective points
 * @param {number} entry.playerBPts - player B objective points
 * @param {number} entry.playerAVP - player A victory points
 * @param {number} entry.playerBVP - player B victory points
 * @param {number} entry.playerATP - player A tournament points
 * @param {number} entry.playerBTP - player B tournament points
 * @returns {object} updated scoresheet
 */
export function recordRound(sheet, entry) {
  if (entry.round < 1 || entry.round > sheet.rounds) {
    return { ...sheet, recordError: `Round ${entry.round} out of range (1-${sheet.rounds})` };
  }
  const updated = { ...sheet, entries: [...sheet.entries] };
  // Replace existing entry for the same round (re-recording)
  const idx = updated.entries.findIndex(e => e.round === entry.round);
  if (idx >= 0) {
    updated.entries[idx] = entry;
  } else {
    updated.entries.push(entry);
  }
  delete updated.recordError;
  return updated;
}

/**
 * Get a player's total tournament points across all rounds.
 *
 * @param {object} sheet - scoresheet
 * @param {string} playerName - player name
 * @returns {number} total tournament points
 */
export function getPlayerTournamentPoints(sheet, playerName) {
  return sheet.entries.reduce((sum, e) => {
    if (e.playerA === playerName) return sum + e.playerATP;
    if (e.playerB === playerName) return sum + e.playerBTP;
    return sum;
  }, 0);
}

/**
 * Get a player's total objective points across all rounds.
 *
 * @param {object} sheet - scoresheet
 * @param {string} playerName - player name
 * @returns {number} total objective points
 */
export function getPlayerObjectivePoints(sheet, playerName) {
  return sheet.entries.reduce((sum, e) => {
    if (e.playerA === playerName) return sum + e.playerAPts;
    if (e.playerB === playerName) return sum + e.playerBPts;
    return sum;
  }, 0);
}

/**
 * Get a player's total victory points across all rounds.
 *
 * @param {object} sheet - scoresheet
 * @param {string} playerName - player name
 * @returns {number} total victory points
 */
export function getPlayerVictoryPoints(sheet, playerName) {
  return sheet.entries.reduce((sum, e) => {
    if (e.playerA === playerName) return sum + e.playerAVP;
    if (e.playerB === playerName) return sum + e.playerBVP;
    return sum;
  }, 0);
}

/**
 * Get the full tournament standings sorted by the tiebreak order.
 *
 * @param {object} sheet - scoresheet
 * @returns {Array<{player, tournamentPoints, objectivePoints, victoryPoints}>}
 */
export function getTournamentStandings(sheet) {
  const standings = sheet.players.map(player => ({
    player,
    tournamentPoints: getPlayerTournamentPoints(sheet, player),
    objectivePoints: getPlayerObjectivePoints(sheet, player),
    victoryPoints: getPlayerVictoryPoints(sheet, player),
  }));

  // Sort by tiebreak order: TP → OP → VP (descending)
  standings.sort((a, b) => {
    if (a.tournamentPoints !== b.tournamentPoints) return b.tournamentPoints - a.tournamentPoints;
    if (a.objectivePoints !== b.objectivePoints) return b.objectivePoints - a.objectivePoints;
    return b.victoryPoints - a.victoryPoints;
  });

  return standings;
}

/**
 * Get a player's rank in the standings.
 *
 * @param {object} sheet - scoresheet
 * @param {string} playerName - player name
 * @returns {number} rank (1-based, 0 if not found)
 */
export function getPlayerRank(sheet, playerName) {
  const standings = getTournamentStandings(sheet);
  const idx = standings.findIndex(s => s.player === playerName);
  return idx + 1;
}

// ============================================================================
// O6. Tiebreak Ordering
// ============================================================================

/**
 * Tiebreak order for ITS tournaments:
 * 1. Tournament Points
 * 2. Objective Points
 * 3. Victory Points (Surviving Army Points)
 *
 * Source: data/scoring.json tiebreak_order.
 */
export const TIE_BREAK_ORDER = ['tournamentPoints', 'objectivePoints', 'victoryPoints'];

/**
 * Compare two players' standings using the ITS tiebreak order.
 * Returns which player ranks higher, or 'tie' if identical.
 *
 * @param {object} standingA - { tournamentPoints, objectivePoints, victoryPoints }
 * @param {object} standingB - same
 * @returns {'A'|'B'|'tie'}
 */
export function compareTiebreak(standingA, standingB) {
  for (const key of TIE_BREAK_ORDER) {
    if (standingA[key] > standingB[key]) return 'A';
    if (standingB[key] > standingA[key]) return 'B';
  }
  return 'tie';
}

/**
 * Sort a list of standings by ITS tiebreak order.
 *
 * @param {Array<{tournamentPoints, objectivePoints, victoryPoints}>} standings
 * @returns {Array} sorted standings (descending)
 */
export function sortByTiebreak(standings) {
  return [...standings].sort((a, b) => {
    for (const key of TIE_BREAK_ORDER) {
      if (a[key] !== b[key]) return b[key] - a[key];
    }
    return 0;
  });
}

// ============================================================================
// O7. Tournament Round Management
// ============================================================================

/**
 * Tournament rounds by player count (ITS Season 18):
 * - 4-8 players: 3 rounds
 * - 9-16 players: 4 rounds
 * - 17+ players: 5 rounds
 * Minimum is always 3 rounds.
 *
 * Source: data/scoring.json tournament_rounds_by_players.
 */
export const TOURNAMENT_ROUNDS = [
  { minPlayers: 4, maxPlayers: 8, rounds: 3 },
  { minPlayers: 9, maxPlayers: 16, rounds: 4 },
  { minPlayers: 17, maxPlayers: 999, rounds: 5 },
];

/**
 * Get the number of tournament rounds for a given player count.
 *
 * @param {number} playerCount
 * @returns {number} number of rounds (minimum 3)
 */
export function getTournamentRounds(playerCount) {
  if (playerCount < 4) return 3; // Minimum 3 rounds
  for (const tier of TOURNAMENT_ROUNDS) {
    if (playerCount >= tier.minPlayers && playerCount <= tier.maxPlayers) {
      return tier.rounds;
    }
  }
  return 3;
}

/**
 * Create a tournament round tracker.
 *
 * @param {object} options
 * @param {number} options.rounds - number of rounds
 * @param {string[]} options.scenarios - scenario IDs for each round
 * @param {string[]} [options.tables] - table assignments per round
 * @returns {object} round tracker
 */
export function createRoundTracker(options) {
  const rounds = options.rounds || 3;
  return {
    kind: 'round_tracker',
    totalRounds: rounds,
    currentRound: 1,
    completedRounds: [],
    scenarios: [...(options.scenarios || [])],
    tables: [...(options.tables || [])],
  };
}

/**
 * Advance to the next round.
 *
 * @param {object} tracker - round tracker
 * @returns {object} updated tracker
 */
export function advanceRound(tracker) {
  if (tracker.currentRound >= tracker.totalRounds) {
    return { ...tracker, tournamentOver: true };
  }
  return { ...tracker, currentRound: tracker.currentRound + 1 };
}

/**
 * Mark a round as completed.
 *
 * @param {object} tracker - round tracker
 * @param {object} result - round result
 * @returns {object} updated tracker
 */
export function completeRound(tracker, result) {
  const entry = {
    round: tracker.currentRound,
    ...result,
  };
  return {
    ...tracker,
    completedRounds: [...tracker.completedRounds, entry],
  };
}

/**
 * Get the scenario for the current round.
 *
 * @param {object} tracker - round tracker
 * @returns {string|null} scenario ID
 */
export function getCurrentScenario(tracker) {
  return tracker.scenarios[tracker.currentRound - 1] || null;
}

/**
 * Get the table for the current round.
 *
 * @param {object} tracker - round tracker
 * @returns {number|null} table number
 */
export function getCurrentTable(tracker) {
  return tracker.tables[tracker.currentRound - 1] || null;
}

// ============================================================================
// O8. Army List Tournament Validation
// ============================================================================

/**
 * Validate an army list for ITS/ITC tournament compliance.
 *
 * Checks:
 * - Army points within the tournament tier
 * - SWC (Special Weapon Category) budget
 * - Character duplication (not allowed in Soldiers of Fortune)
 * - Team-Ops group count (max 1 in Team-Ops extra)
 * - Spec-Ops units (not allowed in Team-Ops extra)
 * - Mercenary SWC cost (Soldiers of Fortune)
 *
 * @param {object} armyList - the army list to validate
 * @param {object} [options]
 * @param {number} [options.maxArmyPoints] - maximum army points
 * @param {number} [options.maxSWC] - maximum SWC
 * @param {string} [options.extraId] - extra mode ID for mode-specific rules
 * @returns {{valid: boolean, errors: string[], warnings: string[]}}
 */
export function validateArmyListTournament(armyList, options = {}) {
  const errors = [];
  const warnings = [];

  if (!armyList) {
    errors.push('Army list is null or undefined');
    return { valid: false, errors, warnings };
  }

  const maxArmyPoints = options.maxArmyPoints || 300;
  const maxSWC = options.maxSWC || 6;
  const extraId = options.extraId;

  // Check army points
  const totalPoints = (armyList.units || []).reduce((sum, u) => sum + (u.points || 0), 0);
  if (totalPoints > maxArmyPoints) {
    errors.push(`Army has ${totalPoints} points, exceeding ${maxArmyPoints} limit`);
  }

  // Check SWC
  const totalSWC = (armyList.units || []).reduce((sum, u) => sum + (u.swc || 0), 0);
  if (totalSWC > maxSWC) {
    errors.push(`Army has ${totalSWC} SWC, exceeding ${maxSWC} limit`);
  }

  // Check extra-specific rules
  if (extraId) {
    // Soldiers of Fortune: no character duplication, mercenary SWC cost
    if (isRuleEnabled(extraId, 'noCharacterDuplication')) {
      const characterNames = (armyList.units || [])
        .filter(u => u.isCharacter)
        .map(u => u.name);
      const dupes = characterNames.filter((name, i) => characterNames.indexOf(name) !== i);
      if (dupes.length > 0) {
        errors.push(`Duplicate characters not allowed in Soldiers of Fortune: ${dupes.join(', ')}`);
      }
    }

    // Soldiers of Fortune: mercenary SWC cost
    if (isRuleEnabled(extraId, 'mercenarySWCCost')) {
      const mercenaryCount = (armyList.units || []).filter(u => u.isMercenary).length;
      if (mercenaryCount > 0) {
        const extraSWC = mercenaryCount * isRuleEnabled(extraId, 'mercenarySWCCost') ? 1 : 0;
        if (totalSWC + extraSWC > maxSWC) {
          errors.push(`Mercenary SWC cost (${extraSWC}) exceeds budget`);
        }
      }
    }

    // Team-Ops: no Spec-Ops units
    if (isRuleEnabled(extraId, 'noSpecOps')) {
      const specOpsUnits = (armyList.units || []).filter(u => u.hasSpecOps);
      if (specOpsUnits.length > 0) {
        errors.push(`Spec-Ops units not allowed in Team-Ops: ${specOpsUnits.map(u => u.name).join(', ')}`);
      }
    }

    // Team-Ops: max team-ops groups
    if (isRuleEnabled(extraId, 'maxTeamOpsGroups')) {
      const teamOpsGroups = (armyList.units || []).filter(u => u.isTeamOps);
      const maxGroups = isRuleEnabled(extraId, 'maxTeamOpsGroups') ? 1 : 0;
      if (teamOpsGroups.length > maxGroups) {
        errors.push(`Too many Team-Ops groups: ${teamOpsGroups.length} (max ${maxGroups})`);
      }
    }

    // Direct Action: no HVT
    if (isRuleEnabled(extraId, 'noHVT')) {
      const hvtUnits = (armyList.units || []).filter(u => u.isHVT);
      if (hvtUnits.length > 0) {
        errors.push(`HVT models not allowed in Direct Action: ${hvtUnits.map(u => u.name).join(', ')}`);
      }
    }
  }

  // Warnings (non-blocking)
  if (totalPoints < maxArmyPoints * 0.8) {
    warnings.push(`Army has only ${totalPoints} points (${Math.round(totalPoints / maxArmyPoints * 100)}% of ${maxArmyPoints})`);
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Serialize tournament state for save/load.
 *
 * @param {object} state - { tacticalObjectives, classifiedObjectives, battleConditions, scoresheet, roundTracker }
 * @returns {object} serialized state
 */
export function serializeTournament(state) {
  return {
    version: '1.0',
    tacticalObjectives: state.tacticalObjectives || null,
    classifiedObjectives: state.classifiedObjectives || null,
    battleConditions: state.battleConditions || null,
    scoresheet: state.scoresheet || null,
    roundTracker: state.roundTracker || null,
    extraMode: state.extraMode || null,
  };
}

/**
 * Deserialize tournament state.
 *
 * @param {object} state - serialized state
 * @returns {object} restored state
 */
export function deserializeTournament(state) {
  if (!state) return {};
  return {
    tacticalObjectives: state.tacticalObjectives,
    classifiedObjectives: state.classifiedObjectives,
    battleConditions: state.battleConditions,
    scoresheet: state.scoresheet,
    roundTracker: state.roundTracker,
    extraMode: state.extraMode,
  };
}
