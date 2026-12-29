// Advanced Tools — Phase M (P1 parity)
//
// Ironfield controller layer for the remaining Table40/TTS parity features
// not covered by the core or extended table-tools controllers. Each tool
// is a pure controller function: it consumes Ironfield piece/unit data and
// produces results the widget layer renders. No UI — the Ironfield widget
// calls these functions and displays the returned data.
//
// Tools implemented (Phase M):
//   M1. Card decks         — deck/hand management for order and reaction cards
//   M2. Transports         — embark/unload with boarding range
//   M3. Replays            — action log recording and review
//   M4. Tutorials          — guided lessons, checklist, progress tracking
//   M5. Premade maps       — map library with CLEAR/SAVE TABLE tools
//   M6. Faction decals     — faction marker library and identity
//   M7. Snap points & grid — table setup snap points and grid configuration
//   M8. NoSave handling    — tag helper pieces so they are excluded from saves

// ============================================================================
// M1. Card Decks and Hidden Hands
// ============================================================================

/**
 * Card deck state constants.
 */
export const DECK_STATE = {
  IDLE: 'idle',
  DRAWING: 'drawing',
  IN_HAND: 'in_hand',
  COVERED: 'covered',
  RECYCLED: 'recycled',
};

/**
 * Create a card deck.
 *
 * Mirrors the TTS mod's DeckCustom card decks and HandTrigger hand
 * management, and Table40's secondary card drawing (Draw 2).
 *
 * @param {object} [options]
 * @param {string} [options.label] - deck name
 * @param {string[]} [options.cards] - card names in the deck
 * @param {number} [options.handSize] - max cards in hand
 * @returns {object} deck object
 */
export function createDeck(options = {}) {
  return {
    kind: 'deck',
    label: options.label || 'Order Deck',
    cards: [...(options.cards || [])],
    discard: [],
    hand: [],
    handSize: options.handSize ?? 5,
  };
}

/**
 * Draw a card from the deck to the hand.
 * @param {object} deck - the deck object
 * @returns {object} updated deck
 */
export function drawCard(deck) {
  const updated = { ...deck, hand: [...deck.hand] };
  if (updated.cards.length === 0) {
    // Recycle discard pile back into the deck
    if (updated.discard.length === 0) return updated;
    updated.cards = [...updated.discard];
    updated.discard = [];
  }
  if (updated.cards.length > 0 && updated.hand.length < updated.handSize) {
    const card = updated.cards.shift();
    updated.hand.push(card);
  }
  return updated;
}

/**
 * Draw multiple cards (e.g., Table40's Draw 2).
 * @param {object} deck - the deck object
 * @param {number} count - number of cards to draw
 * @returns {object} updated deck
 */
export function drawCards(deck, count) {
  let updated = deck;
  for (let i = 0; i < count; i++) {
    updated = drawCard(updated);
  }
  return updated;
}

/**
 * Discard a card from hand to the discard pile.
 * @param {object} deck - the deck object
 * @param {number} handIndex - index of the card in hand
 * @returns {object} updated deck
 */
export function discardCard(deck, handIndex) {
  const updated = { ...deck, hand: [...deck.hand], discard: [...deck.discard] };
  if (handIndex >= 0 && handIndex < updated.hand.length) {
    const [card] = updated.hand.splice(handIndex, 1);
    updated.discard.push(card);
  }
  return updated;
}

/**
 * Recycle the entire hand back to the discard pile.
 * @param {object} deck - the deck object
 * @returns {object} updated deck
 */
export function recycleHand(deck) {
  return { ...deck, discard: [...deck.discard, ...deck.hand], hand: [] };
}

/**
 * Get the current hand.
 * @param {object} deck - the deck object
 * @returns {string[]} cards in hand
 */
export function getHand(deck) {
  return [...deck.hand];
}

/**
 * Cover a hand card (hidden from opponent).
 * @param {object} deck - the deck object
 * @param {number} handIndex - index of the card to cover
 * @returns {object} updated deck
 */
export function coverCard(deck, handIndex) {
  const updated = { ...deck, hand: [...deck.hand] };
  if (handIndex >= 0 && handIndex < updated.hand.length) {
    updated.hand[handIndex] = { card: updated.hand[handIndex], covered: true };
  }
  return updated;
}

/**
 * Uncover a hand card.
 * @param {object} deck - the deck object
 * @param {number} handIndex - index of the card to uncover
 * @returns {object} updated deck
 */
export function uncoverCard(deck, handIndex) {
  const updated = { ...deck, hand: [...deck.hand] };
  if (handIndex >= 0 && handIndex < updated.hand.length && typeof updated.hand[handIndex] === 'object') {
    updated.hand[handIndex] = updated.hand[handIndex].card;
  }
  return updated;
}

/**
 * Get deck statistics.
 * @param {object} deck - the deck object
 * @returns {object} { total, inDeck, inHand, inDiscard }
 */
export function getDeckStats(deck) {
  return {
    total: deck.cards.length + deck.discard.length + deck.hand.length,
    inDeck: deck.cards.length,
    inHand: deck.hand.length,
    inDiscard: deck.discard.length,
  };
}

// ============================================================================
// M2. Transports
// ============================================================================

/**
 * Default boarding range in inches.
 */
export const BOARDING_RANGE = 2.0;

/**
 * Create a transport piece.
 *
 * Mirrors Table40's Transports module with green outlines for embark/unload.
 *
 * @param {object} [options]
 * @param {string} [options.label] - transport name
 * @param {string} [options.team] - team colour
 * @param {number} [options.capacity] - max models that can board
 * @param {number} [options.range] - boarding range in inches
 * @returns {object} transport piece
 */
export function createTransport(options = {}) {
  return {
    kind: 'transport',
    label: options.label || 'Transport',
    team: options.team || null,
    capacity: options.capacity ?? 4,
    range: options.range ?? BOARDING_RANGE,
    boarded: [],
  };
}

/**
 * Embark a model onto a transport.
 * @param {object} transport - the transport piece
 * @param {string} modelId - model ID to embark
 * @param {object} [options]
 * @param {number} [options.range] - distance from transport (default: transport.range)
 * @returns {object} updated transport with embark status
 */
export function embark(transport, modelId, options = {}) {
  if (transport.boarded.length >= transport.capacity) {
    return { ...transport, embarkError: 'Transport at capacity' };
  }
  if (transport.boarded.includes(modelId)) {
    return { ...transport, embarkError: 'Model already boarded' };
  }
  const range = options.range ?? transport.range;
  const updated = { ...transport, boarded: [...transport.boarded, modelId] };
  delete updated.embarkError;
  return updated;
}

/**
 * Unload a model from a transport.
 * @param {object} transport - the transport piece
 * @param {string} modelId - model ID to unload
 * @returns {object} updated transport
 */
export function unload(transport, modelId) {
  return { ...transport, boarded: transport.boarded.filter(id => id !== modelId) };
}

/**
 * Get transport boarding range (for green outline display).
 * @param {object} transport - the transport piece
 * @returns {number} boarding range in inches
 */
export function getBoardingRange(transport) {
  return transport.range;
}

/**
 * Get models boarded on a transport.
 * @param {object} transport - the transport piece
 * @returns {string[]} boarded model IDs
 */
export function getBoardedModels(transport) {
  return [...transport.boarded];
}

/**
 * Check if a model can board a transport (within range).
 * @param {object} transport - the transport piece
 * @param {object} model - the model to check
 * @param {number} distance - distance from transport
 * @returns {boolean}
 */
export function canBoard(transport, model, distance) {
  return distance <= transport.range && transport.boarded.length < transport.capacity;
}

// ============================================================================
// M3. Replays
// ============================================================================

/**
 * Create a replay recorder.
 *
 * Mirrors Table40's replay recording and review. Records each action
 * with a timestamp and actor, then allows stepping through the replay.
 *
 * @param {object} [options]
 * @param {string} [options.scenarioId] - scenario identifier
 * @param {string[]} [options.teams] - participating team names
 * @returns {object} replay recorder
 */
export function createReplayer(options = {}) {
  return {
    kind: 'replay',
    scenarioId: options.scenarioId || null,
    teams: [...(options.teams || [])],
    actions: [],
    currentStep: 0,
  };
}

/**
 * Record an action in the replay.
 * @param {object} replayer - the replay recorder
 * @param {object} action - the action to record
 * @param {string} action.type - action type (e.g., 'move', 'attack', 'order')
 * @param {string} action.actor - the actor (model ID or team)
 * @param {object} [action.data] - action details
 * @returns {object} updated replayer
 */
export function recordAction(replayer, action) {
  const updated = { ...replayer, actions: [...replayer.actions] };
  updated.actions.push({
    type: action.type,
    actor: action.actor,
    data: action.data || {},
    timestamp: Date.now(),
    step: updated.actions.length + 1,
  });
  return updated;
}

/**
 * Get the current step's action.
 * @param {object} replayer - the replay recorder
 * @returns {object|null} the current action or null
 */
export function getCurrentAction(replayer) {
  return replayer.actions[replayer.currentStep] || null;
}

/**
 * Advance to the next step.
 * @param {object} replayer - the replay recorder
 * @returns {object} updated replayer
 */
export function nextStep(replayer) {
  const updated = { ...replayer };
  if (updated.currentStep < updated.actions.length - 1) {
    updated.currentStep++;
  }
  return updated;
}

/**
 * Go back to the previous step.
 * @param {object} replayer - the replay recorder
 * @returns {object} updated replayer
 */
export function prevStep(replayer) {
  const updated = { ...replayer };
  if (updated.currentStep > 0) {
    updated.currentStep--;
  }
  return updated;
}

/**
 * Jump to a specific step.
 * @param {object} replayer - the replay recorder
 * @param {number} step - target step
 * @returns {object} updated replayer
 */
export function jumpToStep(replayer, step) {
  const clamped = Math.max(0, Math.min(step, replayer.actions.length - 1));
  return { ...replayer, currentStep: clamped };
}

/**
 * Reset the replay to the beginning.
 * @param {object} replayer - the replay recorder
 * @returns {object} updated replayer
 */
export function resetReplay(replayer) {
  return { ...replayer, currentStep: 0 };
}

/**
 * Get the replay summary.
 * @param {object} replayer - the replay recorder
 * @returns {object} { totalActions, currentStep, scenarioId, teams }
 */
export function getReplaySummary(replayer) {
  return {
    totalActions: replayer.actions.length,
    currentStep: replayer.currentStep,
    scenarioId: replayer.scenarioId,
    teams: replayer.teams,
  };
}

// ============================================================================
// M4. Tutorials
// ============================================================================

/**
 * Tutorial lesson states.
 */
export const LESSON_STATE = {
  UNSTARTED: 'unstarted',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
};

/**
 * Default tutorial lessons (Basic + Advanced).
 * Mirrors Table40's 20 Basic + 40 Advanced lesson structure.
 */
export const DEFAULT_TUTORIAL_LESSONS = [
  // Basic (20)
  { id: 'B01', title: 'Deploying Your Army', category: 'basic', order: 1 },
  { id: 'B02', title: 'Understanding the Active Turn', category: 'basic', order: 2 },
  { id: 'B03', title: 'Using the Order Pool', category: 'basic', order: 3 },
  { id: 'B04', title: 'Moving Models', category: 'basic', order: 4 },
  { id: 'B05', title: 'Measuring Distance', category: 'basic', order: 5 },
  { id: 'B06', title: 'Rolling Dice', category: 'basic', order: 6 },
  { id: 'B07', title: 'Making Attack Rolls', category: 'basic', order: 7 },
  { id: 'B08', title: 'Saving Rolls and Wounds', category: 'basic', order: 8 },
  { id: 'B09', title: 'Automatic Reaction Orders', category: 'basic', order: 9 },
  { id: 'B10', title: 'Line of Fire Checking', category: 'basic', order: 10 },
  { id: 'B11', title: 'Cover and Its Effects', category: 'basic', order: 11 },
  { id: 'B12', title: 'Using Skills', category: 'basic', order: 12 },
  { id: 'B13', title: 'Fireteams and Coherency', category: 'basic', order: 13 },
  { id: 'B14', title: 'Objectives and Scoring', category: 'basic', order: 14 },
  { id: 'B15', title: 'States and Wounds', category: 'basic', order: 15 },
  { id: 'B16', title: 'Army List Import', category: 'basic', order: 16 },
  { id: 'B17', title: 'Model Matching', category: 'basic', order: 17 },
  { id: 'B18', title: 'Online Rooms', category: 'basic', order: 18 },
  { id: 'B19', title: 'Card Decks', category: 'basic', order: 19 },
  { id: 'B20', title: 'End of Game', category: 'basic', order: 20 },
  // Advanced (40)
  { id: 'A01', title: 'Coordinated Orders', category: 'advanced', order: 1 },
  { id: 'A02', title: 'Impetuous Orders', category: 'advanced', order: 2 },
  { id: 'A03', title: 'Support Orders', category: 'advanced', order: 3 },
  { id: 'A04', title: 'Extra Actions', category: 'advanced', order: 4 },
  { id: 'A05', title: 'Airborne Deployment', category: 'advanced', order: 5 },
  { id: 'A06', title: 'Hidden Deployment', category: 'advanced', order: 6 },
  { id: 'A07', title: 'Deployables', category: 'advanced', order: 7 },
  { id: 'A08', title: 'Hacking', category: 'advanced', order: 8 },
  { id: 'A09', title: 'Peripherals', category: 'advanced', order: 9 },
  { id: 'A10', title: 'Holoprojectors', category: 'advanced', order: 10 },
  { id: 'A11', title: 'Cyberplug', category: 'advanced', order: 11 },
  { id: 'A12', title: 'Protheion', category: 'advanced', order: 12 },
  { id: 'A13', title: 'Symbiosis', category: 'advanced', order: 13 },
  { id: 'A14', title: 'Transmutation', category: 'advanced', order: 14 },
  { id: 'A15', title: 'Templates and Blast', category: 'advanced', order: 15 },
  { id: 'A16', title: 'Smoke and Eclipse', category: 'advanced', order: 16 },
  { id: 'A17', title: 'Zero-G Terrain', category: 'advanced', order: 17 },
  { id: 'A18', title: 'Speedball', category: 'advanced', order: 18 },
  { id: 'A19', title: 'Guts and Survival', category: 'advanced', order: 19 },
  { id: 'A20', title: 'Recovery and Wounds', category: 'advanced', order: 20 },
  { id: 'A21', title: 'Mines and Traps', category: 'advanced', order: 21 },
  { id: 'A22', title: 'Forward Observers', category: 'advanced', order: 22 },
  { id: 'A23', title: 'Combat Jump', category: 'advanced', order: 23 },
  { id: 'A24', title: 'Parachutist', category: 'advanced', order: 24 },
  { id: 'A25', title: 'Terrain Types', category: 'advanced', order: 25 },
  { id: 'A26', title: 'Camouflage and Reveal', category: 'advanced', order: 26 },
  { id: 'A27', title: 'Pheroware', category: 'advanced', order: 27 },
  { id: 'A28', title: 'Perimeter', category: 'advanced', order: 28 },
  { id: 'A29', title: 'Long Attacks', category: 'advanced', order: 29 },
  { id: 'A30', title: 'Volley Attacks', category: 'advanced', order: 30 },
  { id: 'A31', title: 'Split Burst', category: 'advanced', order: 31 },
  { id: 'A32', title: 'Friendly Fire', category: 'advanced', order: 32 },
  { id: 'A33', title: 'Targetless Attacks', category: 'advanced', order: 33 },
  { id: 'A34', title: 'Joint Movement', category: 'advanced', order: 34 },
  { id: 'A35', title: 'Post-Move Range', category: 'advanced', order: 35 },
  { id: 'A36', title: 'Reinforcements', category: 'advanced', order: 36 },
  { id: 'A37', title: 'Transports', category: 'advanced', order: 37 },
  { id: 'A38', title: 'Card Decks and Hands', category: 'advanced', order: 38 },
  { id: 'A39', title: 'Scenario Scoring', category: 'advanced', order: 39 },
  { id: 'A40', title: 'Tournament Points', category: 'advanced', order: 40 },
];

/**
 * Create a tutorial system.
 *
 * Mirrors Table40's 20 Basic + 40 Advanced lessons with searchable
 * checklist, saved progress, and Minimal/Advanced settings.
 *
 * @param {object} [options]
 * @param {string} [options.mode] - 'minimal' or 'advanced'
 * @param {boolean} [options.showChecklist] - show feature checklist
 * @returns {object} tutorial system
 */
export function createTutorial(options = {}) {
  return {
    kind: 'tutorial',
    mode: options.mode || 'advanced',
    showChecklist: options.showChecklist ?? true,
    lessons: DEFAULT_TUTORIAL_LESSONS.map(l => ({
      ...l,
      state: LESSON_STATE.UNSTARTED,
    })),
    progress: 0,
  };
}

/**
 * Start a lesson.
 * @param {object} tutorial - the tutorial system
 * @param {string} lessonId - the lesson ID
 * @returns {object} updated tutorial
 */
export function startLesson(tutorial, lessonId) {
  const updated = { ...tutorial, lessons: tutorial.lessons.map(l => ({
    ...l,
    state: l.id === lessonId ? LESSON_STATE.IN_PROGRESS : l.state,
  })) };
  return updated;
}

/**
 * Complete a lesson.
 * @param {object} tutorial - the tutorial system
 * @param {string} lessonId - the lesson ID
 * @returns {object} updated tutorial with progress recalculated
 */
export function completeLesson(tutorial, lessonId) {
  const updated = { ...tutorial, lessons: tutorial.lessons.map(l => ({
    ...l,
    state: l.id === lessonId ? LESSON_STATE.COMPLETED : l.state,
  })) };
  updated.progress = calculateProgress(updated.lessons);
  return updated;
}

/**
 * Calculate tutorial completion percentage.
 * @param {object[]} lessons - lesson objects
 * @returns {number} percentage completed (0-100)
 */
export function calculateProgress(lessons) {
  if (!lessons || lessons.length === 0) return 0;
  const completed = lessons.filter(l => l.state === LESSON_STATE.COMPLETED).length;
  return Math.round((completed / lessons.length) * 100);
}

/**
 * Get lessons filtered by category.
 * @param {object} tutorial - the tutorial system
 * @param {string} category - 'basic', 'advanced', or undefined for all
 * @returns {object[]} lesson objects
 */
export function getLessons(tutorial, category) {
  if (!category) return [...tutorial.lessons];
  return tutorial.lessons.filter(l => l.category === category);
}

/**
 * Search lessons by title or ID.
 * @param {object} tutorial - the tutorial system
 * @param {string} query - search query
 * @returns {object[]} matching lessons
 */
export function searchLessons(tutorial, query) {
  if (!query) return [...tutorial.lessons];
  const q = query.toLowerCase();
  return tutorial.lessons.filter(l =>
    l.title.toLowerCase().includes(q) || l.id.toLowerCase().includes(q)
  );
}

/**
 * Toggle tutorial mode (Minimal/Advanced).
 * @param {object} tutorial - the tutorial system
 * @param {string} [mode] - 'minimal' or 'advanced'; undefined = toggle
 * @returns {object} updated tutorial
 */
export function toggleTutorialMode(tutorial, mode) {
  const updated = { ...tutorial };
  updated.mode = mode || (tutorial.mode === 'minimal' ? 'advanced' : 'minimal');
  return updated;
}

/**
 * Get the feature checklist (for the checklist view).
 * @param {object} tutorial - the tutorial system
 * @returns {object[]} checklist items
 */
export function getChecklist(tutorial) {
  return tutorial.lessons.map(l => ({
    id: l.id,
    title: l.title,
    category: l.category,
    state: l.state,
    completed: l.state === LESSON_STATE.COMPLETED,
  }));
}

// ============================================================================
// M5. Premade Maps
// ============================================================================

/**
 * Create a premade map entry.
 *
 * Mirrors Table40's 45 event layouts and the TTS Stage & Premade Maps:
 * CLEAR TABLE, SET bags, SAVE TABLE.
 *
 * @param {object} options
 * @param {string} options.id - unique map ID
 * @param {string} options.name - map name
 * @param {string[]} [options.terrainPieces] - terrain piece IDs
 * @param {string[]} [options.objectiveMarkers] - objective marker IDs
 * @param {number} [options.tableWidth] - table width in inches
 * @param {number} [options.tableHeight] - table height in inches
 * @returns {object} premade map
 */
export function createPremadeMap(options) {
  return {
    id: options.id,
    name: options.name,
    terrainPieces: [...(options.terrainPieces || [])],
    objectiveMarkers: [...(options.objectiveMarkers || [])],
    tableWidth: options.tableWidth ?? 48,
    tableHeight: options.tableHeight ?? 48,
    tags: [...(options.tags || [])],
  };
}

/**
 * Create a map library.
 * @returns {object} map library
 */
export function createMapLibrary() {
  return {
    kind: 'map_library',
    maps: [],
  };
}

/**
 * Add a map to the library.
 * @param {object} library - the map library
 * @param {object} map - the premade map
 * @returns {object} updated library
 */
export function addMapToLibrary(library, map) {
  if (!library.maps.find(m => m.id === map.id)) {
    library.maps.push(map);
  }
  return library;
}

/**
 * Clear a table (remove all pieces).
 * @param {object[]} pieces - current pieces on the table
 * @returns {object[]} empty piece list
 */
export function clearTable(pieces) {
  return [];
}

/**
 * Save a table layout as a premade map.
 * @param {object} options
 * @param {object[]} options.pieces - pieces on the table
 * @param {string} options.name - map name
 * @param {number} [options.tableWidth] - table width
 * @param {number} [options.tableHeight] - table height
 * @returns {object} saved map
 */
export function saveTable(options) {
  const id = `map_${Date.now()}`;
  return createPremadeMap({
    id,
    name: options.name || `Map ${id}`,
    terrainPieces: options.pieces.filter(p => p.kind === 'terrain' || p.isTerrain).map(p => p.id),
    objectiveMarkers: options.pieces.filter(p => p.isObjective).map(p => p.id),
    tableWidth: options.tableWidth,
    tableHeight: options.tableHeight,
    tags: ['saved'],
  });
}

/**
 * Generate a map from a SET bag (drop bag onto pad to spawn terrain).
 * @param {object[]} bagContents - terrain pieces in the bag
 * @param {object} [options]
 * @param {number} [options.tableWidth] - table width
 * @param {number} [options.tableHeight] - table height
 * @returns {object} generated map
 */
export function generateMapFromBag(bagContents, options = {}) {
  return createPremadeMap({
    id: `map_${Date.now()}`,
    name: options.name || 'Generated Map',
    terrainPieces: bagContents.map(p => p.id),
    tableWidth: options.tableWidth ?? 48,
    tableHeight: options.tableHeight ?? 48,
    tags: ['generated'],
  });
}

// ============================================================================
// M6. Faction Decals
// ============================================================================

/**
 * Faction decal definitions for all 10 N5 factions.
 */
export const FACTION_DECALS = {
  pano: { name: 'PanOceania', colour: '#1a7a3e', accent: '#ffd700' },
  yujing: { name: 'Yu Jing', colour: '#c0392b', accent: '#f39c12' },
  ariadna: { name: 'Ariadna', colour: '#8b4513', accent: '#d4a017' },
  nomad: { name: 'Nomads', colour: '#2c3e50', accent: '#e74c3c' },
  combine: { name: 'Combined Army', colour: '#4a1a7a', accent: '#00ff88' },
  tohaa: { name: 'Tohaa', colour: '#8b6914', accent: '#ff6600' },
  na2: { name: 'Neoterra', colour: '#2d6a4f', accent: '#d4a017' },
  haqq: { name: 'Haqqislam', colour: '#7b241c', accent: '#f4d03f' },
  aleph: { name: 'Aleph', colour: '#34495e', accent: '#e74c3c' },
  o12: { name: 'O-12', colour: '#7f8c8d', accent: '#3498db' },
};

/**
 * Create a faction decal piece.
 * @param {string} faction - faction code
 * @returns {object} decal piece
 */
export function createFactionDecal(faction) {
  const def = FACTION_DECALS[faction];
  if (!def) throw new Error(`Unknown faction: ${faction}`);
  return {
    kind: 'faction_decal',
    faction,
    name: def.name,
    colour: def.colour,
    accent: def.accent,
    markings: true,
  };
}

/**
 * Get faction identity (felt, accent, markings).
 * @param {string} faction - faction code
 * @returns {object} identity object
 */
export function getFactionIdentity(faction) {
  const def = FACTION_DECALS[faction];
  if (!def) throw new Error(`Unknown faction: ${faction}`);
  return {
    felt: def.colour,
    accent: def.accent,
    markings: true,
  };
}

// ============================================================================
// M7. Snap Points and Grid
// ============================================================================

/**
 * Default snap points for a 48x48 table (mirrors TTS 9 snap points).
 */
export const DEFAULT_SNAP_POINTS = [
  { id: 'sp1', x: 6, y: 6 },
  { id: 'sp2', x: 24, y: 6 },
  { id: 'sp3', x: 42, y: 6 },
  { id: 'sp4', x: 6, y: 24 },
  { id: 'sp5', x: 24, y: 24 },
  { id: 'sp6', x: 42, y: 24 },
  { id: 'sp7', x: 6, y: 42 },
  { id: 'sp8', x: 24, y: 42 },
  { id: 'sp9', x: 42, y: 42 },
];

/**
 * Create a snap point.
 * @param {object} options
 * @param {string} options.id - snap point ID
 * @param {number} options.x - x position in inches
 * @param {number} options.y - y position in inches
 * @returns {object} snap point
 */
export function createSnapPoint(options) {
  return { id: options.id, x: options.x, y: options.y };
}

/**
 * Create a grid configuration.
 *
 * Mirrors the TTS 4x4 green grid (opacity ~0.53, snapping off).
 *
 * @param {object} [options]
 * @param {number} [options.size] - grid cell size in inches (default: 4)
 * @param {number} [options.opacity] - grid opacity (default: 0.53)
 * @param {boolean} [options.snapping] - enable snapping (default: false)
 * @returns {object} grid configuration
 */
export function createGrid(options = {}) {
  return {
    size: options.size ?? 4,
    opacity: options.opacity ?? 0.53,
    snapping: options.snapping ?? false,
    colour: options.colour ?? '#33cc33',
  };
}

/**
 * Find the nearest snap point to a given position.
 * @param {object[]} snapPoints - snap point list
 * @param {object} position - { x, y }
 * @returns {object|null} nearest snap point or null
 */
export function findNearestSnapPoint(snapPoints, position) {
  if (!snapPoints || snapPoints.length === 0) return null;
  let nearest = null;
  let minDist = Infinity;
  for (const sp of snapPoints) {
    const d = Math.hypot(sp.x - position.x, sp.y - position.y);
    if (d < minDist) {
      minDist = d;
      nearest = sp;
    }
  }
  return nearest;
}

// ============================================================================
// M8. NoSave Handling
// ============================================================================

/**
 * The NoSave tag value.
 */
export const NOSAVE_TAG = 'NoSave';

/**
 * Check if a piece has the NoSave tag.
 * @param {object} piece - the piece object
 * @returns {boolean}
 */
export function isNoSave(piece) {
  return (piece.tags || []).includes(NOSAVE_TAG) || piece.noSave === true;
}

/**
 * Tag a piece as NoSave (excluded from map saves).
 * @param {object} piece - the piece object
 * @returns {object} updated piece
 */
export function tagNoSave(piece) {
  const updated = { ...piece, tags: [...(piece.tags || [])] };
  if (!updated.tags.includes(NOSAVE_TAG)) {
    updated.tags.push(NOSAVE_TAG);
  }
  updated.noSave = true;
  return updated;
}

/**
 * Remove the NoSave tag from a piece.
 * @param {object} piece - the piece object
 * @returns {object} updated piece
 */
export function untagNoSave(piece) {
  const updated = { ...piece, tags: [...(piece.tags || [])] };
  updated.tags = updated.tags.filter(t => t !== NOSAVE_TAG);
  updated.noSave = false;
  return updated;
}

/**
 * Filter pieces to exclude NoSave pieces from a map save.
 * @param {object[]} pieces - all pieces
 * @returns {object[]} pieces without NoSave tag
 */
export function filterSaveablePieces(pieces) {
  return (pieces || []).filter(p => !isNoSave(p));
}

/**
 * Serialize advanced tools state for save/load.
 * @param {object} state - { decks, transports, replayer, tutorial, mapLibrary }
 * @returns {object} serialized state
 */
export function serializeAdvancedTools(state) {
  return {
    version: '1.0',
    decks: state.decks || [],
    transports: state.transports || [],
    replayer: state.replayer || null,
    tutorial: state.tutorial || null,
    mapLibrary: state.mapLibrary || null,
  };
}

/**
 * Deserialize advanced tools state.
 * @param {object} state - serialized state
 * @returns {object} restored state
 */
export function deserializeAdvancedTools(state) {
  if (!state) return { decks: [], transports: [], replayer: null, tutorial: null, mapLibrary: null };
  return {
    decks: state.decks || [],
    transports: state.transports || [],
    replayer: state.replayer || null,
    tutorial: state.tutorial || null,
    mapLibrary: state.mapLibrary || null,
  };
}
