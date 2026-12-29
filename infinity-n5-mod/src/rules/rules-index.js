// Rules Reference Index — Phase J (P1)
//
// Searchable rules index built from InfinityDB's authoritative N5.3
// general rules reference (infinitydb.tsudao.com/rules). Provides the
// Phase G2 "Rules search and update log" parity target.
//
// InfinityDB provides 46 general rules with stable slug-based IDs,
// covering all core N5.3 mechanics: movement, LoF, cover, saving rolls,
// orders, fireteams, states, terrain, and more. This controller indexes
// those rules for search and retrieval, and links them to the relevant
// rules modules in the engine.

// ============================================================================
// J1. Rules Data
// ============================================================================

/**
 * All 46 N5.3 general rules from InfinityDB.
 * Each rule has a stable ID (slug), title, category, and description.
 * Source: infinitydb.tsudao.com/rules (N5.3 Core Rules)
 */
export const GENERAL_RULES = [
  { id: 'access-width', title: 'Access Width', category: 'Terrain',
    description: 'Rules for determining the width of accesses and whether troopers can pass through them.' },
  { id: 'army-retreat', title: 'Army Retreat!', category: 'Game Mode',
    description: 'Rules for the Army Retreat! game mode, including when an army must retreat and how it affects the game.' },
  { id: 'automatic-reaction-order', title: 'Automatic Reaction Order', category: 'Orders',
    description: 'Defines Automatic Reaction Orders (AROs) — actions declared by reactive troopers during the Active Turn.' },
  { id: 'coherency', title: 'Coherency', category: 'Movement',
    description: 'Rules for maintaining coherency within a Combat Group and Fireteam, including what breaks coherency.' },
  { id: 'combat-group', title: 'Combat Group', category: 'Orders',
    description: 'Defines Combat Groups — the fundamental grouping of troopers that share Orders and must maintain coherency.' },
  { id: 'command-token-strategic-use', title: 'Command Token: Strategic Use', category: 'Orders',
    description: 'Rules for the strategic use of Command Tokens, including spending them for special actions.' },
  { id: 'command-tokens', title: 'Command Tokens', category: 'Orders',
    description: 'Defines Command Tokens — the resource used to activate Lieutenants, Tactical Orders, and other special actions.' },
  { id: 'coordinated-orders', title: 'Coordinated Orders', category: 'Orders',
    description: 'Rules for Coordinated Orders — multiple troopers acting together in a single Order with a single skill.' },
  { id: 'cover', title: 'Cover', category: 'Combat',
    description: 'Rules for cover bonuses, how terrain provides cover, and when cover applies to saving rolls.' },
  { id: 'deployment-phase', title: 'Deployment Phase', category: 'Game Sequence',
    description: 'Defines the Deployment Phase — when players place their troopers in deployment zones before the game begins.' },
  { id: 'difficult-terrain', title: 'Difficult Terrain', category: 'Terrain',
    description: 'Rules for difficult terrain and its effect on movement and LoF.' },
  { id: 'distances-and-measurements', title: 'Distances and Measurements', category: 'Core',
    description: 'Defines how distances are measured on the table, including base-to-base and edge-to-edge measurements.' },
  { id: 'face-to-face-rolls', title: 'Face to Face Rolls', category: 'Combat',
    description: 'Rules for opposed rolls where both sides roll simultaneously, used in close combat and some shooting attacks.' },
  { id: 'game-modes', title: 'Game Modes', category: 'Core',
    description: 'Defines the different game modes available in Infinity N5: Standard Game, Direct Action, and Army Retreat!.' },
  { id: 'game-sequence', title: 'Game Sequence', category: 'Core',
    description: 'Defines the turn structure: Deployment Phase, Active Turn, Reactive Turn, and States Phase.' },
  { id: 'general-movement', title: 'General Movement Rules', category: 'Movement',
    description: 'Core rules for moving troopers on the table, including movement range, stance, and movement through terrain.' },
  { id: 'guts-roll', title: 'Guts Roll', category: 'Combat',
    description: 'Defines the Guts Roll — a WIP roll used to avoid negative effects when entering certain terrain or states.' },
  { id: 'hacking-area', title: 'Hacking Area', category: 'Hacking',
    description: 'Defines Hacking Areas and the rules for hacking actions within them.' },
  { id: 'initiative-roll', title: 'Initiative Roll', category: 'Game Sequence',
    description: 'Defines the Initiative Roll — determines which player goes first in each turn.' },
  { id: 'irregular-order', title: 'Irregular Order', category: 'Orders',
    description: 'Defines Irregular Orders — the reduced Order count for Irregular Troops.' },
  { id: 'line-of-fire', title: 'Line of Fire', category: 'Combat',
    description: 'Core rules for Line of Fire — when a trooper can shoot at a target, including terrain blocking and arc checks.' },
  { id: 'loss-of-lieutenant', title: 'Loss of Lieutenant', category: 'Game Mode',
    description: 'Rules for when a Lieutenant is lost, including the consequences and game-ending conditions.' },
  { id: 'modifiers-explained', title: 'Modifiers Explained (MODs)', category: 'Combat',
    description: 'Defines all modifier types: MODs, cover, distance, terrain, and how they combine on saving rolls.' },
  { id: 'moving-and-measuring', title: 'Moving and Measuring', category: 'Movement',
    description: 'Rules for measuring movement distance and ensuring legal movement paths.' },
  { id: 'order-expenditure-sequence', title: 'Order Expenditure Sequence', category: 'Orders',
    description: 'Defines the sequence for spending Orders, including Active Turn order assignment and execution.' },
  { id: 'order-pool', title: 'Order Pool', category: 'Orders',
    description: 'Defines the Order Pool — the pool of Orders available to a player based on their troopers training.' },
  { id: 'peripheral-type-ancillary', title: 'Peripheral (Ancillary)', category: 'Peripherals',
    description: 'Defines Ancillary Peripherals — remote devices controlled by a trooper with a Cyberplug or similar.' },
  { id: 'peripheral-type-control', title: 'Peripheral (Control)', category: 'Peripherals',
    description: 'Defines Control Peripherals — devices controlled by a trooper, including their rules and capabilities.' },
  { id: 'peripheral-type-cyberplug', title: 'Peripheral (Cyberplug)', category: 'Peripherals',
    description: 'Defines Cyberplug Peripherals — the interface that allows a trooper to control peripherals.' },
  { id: 'peripheral-type-servant', title: 'Peripheral (Servant)', category: 'Peripherals',
    description: 'Defines Servant Peripherals — peripherals that serve a trooper, including their rules.' },
  { id: 'peripheral-type-synchronized', title: 'Peripheral (Synchronized)', category: 'Peripherals',
    description: 'Defines Synchronized Peripherals — peripherals that are synchronized with a trooper actions.' },
  { id: 'regular-order', title: 'Regular Order', category: 'Orders',
    description: 'Defines Regular Orders — the standard Order type for Regular Troops.' },
  { id: 'reinforcements-extra', title: 'Reinforcements Extra', category: 'Game Sequence',
    description: 'Rules for reinforcements entering the table after deployment, including when and how they can be placed.' },
  { id: 'replacing-game-elements', title: 'Replacing Game Elements', category: 'Core',
    description: 'Rules for replacing damaged or destroyed game elements, including models and terrain.' },
  { id: 'saturation', title: 'Saturation', category: 'Combat',
    description: 'Defines Saturation — a rule that limits the number of attacks a trooper can make in a single turn.' },
  { id: 'saving-rolls', title: 'Saving Rolls', category: 'Combat',
    description: 'Core rules for saving rolls — how troopers avoid wounds by rolling against their saving attribute.' },
  { id: 'special-dice', title: 'Special Dice (+1 SD)', category: 'Core',
    description: 'Defines Special Dice — the +1 SD dice that can be used once per turn for specific rolls.' },
  { id: 'special-lieutenant-order', title: 'Special Lieutenant Order', category: 'Orders',
    description: 'Defines Special Lieutenant Orders — the unique Orders available to Lieutenants.' },
  { id: 'special-terrain', title: 'Special Terrain', category: 'Terrain',
    description: 'Rules for special terrain types, including their effects on movement, LoF, and trooper capabilities.' },
  { id: 'specialist-troops-standard', title: 'Specialist Troops', category: 'Core',
    description: 'Defines Specialist Troops and their role in scenarios that require or reward controlling them.' },
  { id: 'standard-game', title: 'Standard Game', category: 'Game Mode',
    description: 'Defines the Standard Game mode — the primary game format with deployment, turns, and scenario scoring.' },
  { id: 'supportware', title: 'Supportware', category: 'Hacking',
    description: 'Defines Supportware — hacking programs that provide support effects to allied troopers.' },
  { id: 'tactical-order', title: 'Tactical Order', category: 'Orders',
    description: 'Defines Tactical Orders — the special Orders available to troopers with Tactical Awareness or NCO.' },
  { id: 'template-weapons-and-equipment', title: 'Template Weapons and Equipment', category: 'Combat',
    description: 'Rules for template weapons and equipment — area-effect weapons that use templates to determine coverage.' },
  { id: 'zone-of-control', title: 'Zone of Control', category: 'Movement',
    description: 'Defines Zone of Control — the area around a trooper that restricts enemy movement.' },
  { id: 'zones-and-contact', title: 'Zones, Bases and Silhouettes', category: 'Core',
    description: 'Defines Zones, Bases, and Silhouettes — the geometric concepts underlying movement, contact, and LoF.' },
];

/**
 * Rules categories.
 */
export const RULE_CATEGORIES = [
  'Core', 'Combat', 'Movement', 'Orders', 'Terrain',
  'Game Sequence', 'Game Mode', 'Hacking', 'Peripherals',
];

// ============================================================================
// J2. Search and Retrieval
// ============================================================================

/**
 * Get all general rules.
 * @returns {Array<object>}
 */
export function listRules() {
  return [...GENERAL_RULES];
}

/**
 * Get rules by category.
 * @param {string} category
 * @returns {Array<object>}
 */
export function getRulesByCategory(category) {
  return GENERAL_RULES.filter(r => r.category === category);
}

/**
 * Get all categories with their rule counts.
 * @returns {Array<{category: string, count: number}>}
 */
export function getCategories() {
  return RULE_CATEGORIES.map(cat => ({
    category: cat,
    count: GENERAL_RULES.filter(r => r.category === cat).length,
  }));
}

/**
 * Get a specific rule by ID.
 * @param {string} id
 * @returns {object|null}
 */
export function getRule(id) {
  return GENERAL_RULES.find(r => r.id === id) || null;
}

/**
 * Search rules by query string.
 * Searches title, description, and category.
 *
 * @param {string} query - search query
 * @param {object} [options]
 * @param {string} [options.category] - filter by category
 * @returns {Array<{rule: object, score: number, matches: Array<string>}>}
 */
export function searchRules(query, options = {}) {
  if (!query) return [];
  const q = query.toLowerCase();
  const results = [];

  for (const rule of GENERAL_RULES) {
    // Category filter
    if (options.category && rule.category !== options.category) continue;

    const matches = [];
    let score = 0;

    // Title match (highest weight)
    if (rule.title.toLowerCase().includes(q)) {
      matches.push('title');
      score += 10;
      // Exact match bonus
      if (rule.title.toLowerCase() === q) score += 10;
    }

    // ID match
    if (rule.id.toLowerCase().includes(q)) {
      matches.push('id');
      score += 8;
    }

    // Description match
    if (rule.description.toLowerCase().includes(q)) {
      matches.push('description');
      score += 5;
    }

    // Category match
    if (rule.category.toLowerCase().includes(q)) {
      matches.push('category');
      score += 3;
    }

    if (score > 0) {
      results.push({ rule, score, matches });
    }
  }

  // Sort by score (descending)
  results.sort((a, b) => b.score - a.score);
  return results;
}

/**
 * Search rules by multiple keywords (AND semantics — all keywords must match).
 *
 * @param {Array<string>} keywords
 * @param {object} [options]
 * @returns {Array<{rule: object, score: number}>}
 */
export function searchRulesMulti(keywords, options = {}) {
  if (!keywords || keywords.length === 0) return [];
  const results = [];

  for (const rule of GENERAL_RULES) {
    if (options.category && rule.category !== options.category) continue;

    const text = `${rule.title} ${rule.description} ${rule.category} ${rule.id}`.toLowerCase();
    let score = 0;
    let allMatch = true;

    for (const kw of keywords) {
      if (text.includes(kw.toLowerCase())) {
        score += 5;
        // Title match bonus
        if (rule.title.toLowerCase().includes(kw.toLowerCase())) score += 3;
      } else {
        allMatch = false;
        break;
      }
    }

    if (allMatch) {
      results.push({ rule, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

// ============================================================================
// J3. Rule-Module Linking
// ============================================================================

/**
 * Map of rule IDs to the internal rules module that implements them.
 * This links the rules index to the actual rules engine code.
 */
export const RULE_MODULE_MAP = {
  'automatic-reaction-order': 'orders.js',
  'combat-group': 'orders.js',
  'command-tokens': 'orders.js',
  'command-token-strategic-use': 'orders.js',
  'coordinated-orders': 'coordinated.js',
  'coherency': 'movement.js',
  'cover': 'engine.js',
  'line-of-fire': 'engine.js',
  'face-to-face-rolls': 'combat.js',
  'saving-rolls': 'saves.js',
  'modifiers-explained': 'combat.js',
  'general-movement': 'movement.js',
  'moving-and-measuring': 'movement.js',
  'zone-of-control': 'engine.js',
  'zones-and-contact': 'engine.js',
  'distances-and-measurements': 'engine.js',
  'game-sequence': 'engine.js',
  'deployment-phase': 'pregame.js',
  'initiative-roll': 'engine.js',
  'irregular-order': 'orders.js',
  'regular-order': 'orders.js',
  'special-lieutenant-order': 'orders.js',
  'tactical-order': 'orders.js',
  'order-expenditure-sequence': 'orders.js',
  'order-pool': 'orders.js',
  'guts-roll': 'engine.js',
  'special-dice': 'engine.js',
  'difficult-terrain': 'terrain.js',
  'special-terrain': 'terrain-rules.js',
  'access-width': 'terrain.js',
  'saturation': 'combat.js',
  'template-weapons-and-equipment': 'combat.js',
  'hacking-area': 'hacking.js',
  'supportware': 'hacking.js',
  'peripheral-type-ancillary': 'peripherals.js',
  'peripheral-type-control': 'peripherals.js',
  'peripheral-type-cyberplug': 'cyberplug.js',
  'peripheral-type-servant': 'peripherals.js',
  'peripheral-type-synchronized': 'peripherals.js',
  'reinforcements-extra': 'pregame.js',
  'replacing-game-elements': 'engine.js',
  'loss-of-lieutenant': 'engine.js',
  'standard-game': 'mission.js',
  'army-retreat': 'mission.js',
  'game-modes': 'mission.js',
  'specialist-troops-standard': 'mission.js',
};

/**
 * Get the internal rules module for a rule ID.
 * @param {string} ruleId
 * @returns {string|null}
 */
export function getRuleModule(ruleId) {
  return RULE_MODULE_MAP[ruleId] || null;
}

/**
 * Get rules implemented by a specific module.
 * @param {string} moduleName - e.g. 'engine.js', 'combat.js'
 * @returns {Array<object>}
 */
export function getRulesByModule(moduleName) {
  return GENERAL_RULES.filter(r => RULE_MODULE_MAP[r.id] === moduleName);
}

/**
 * Get a rule with its module link.
 * @param {string} ruleId
 * @returns {object|null}
 */
export function getRuleWithModule(ruleId) {
  const rule = getRule(ruleId);
  if (!rule) return null;
  return { ...rule, module: getRuleModule(ruleId) };
}

/**
 * Get all rules with their module links.
 * @returns {Array<object>}
 */
export function listRulesWithModules() {
  return GENERAL_RULES.map(r => ({
    ...r,
    module: getRuleModule(r.id),
  }));
}

// ============================================================================
// J4. Update Log
// ============================================================================

/**
 * Update log entry.
 */
export const UPDATE_LOG = [
  {
    version: '1.0.0',
    date: '2026-12-28',
    changes: [
      'Initial rules index built from InfinityDB N5.3 reference',
      '46 general rules indexed with stable IDs',
      'Rule-to-module mapping for all 46 rules',
      'Search by keyword, multi-keyword, and category',
    ],
  },
];

/**
 * Get the update log.
 * @returns {Array<object>}
 */
export function getUpdateLog() {
  return [...UPDATE_LOG];
}

/**
 * Add an update log entry.
 * @param {object} entry - {version, date, changes: string[]}
 */
export function addUpdateLogEntry(entry) {
  if (!entry.version || !entry.date || !Array.isArray(entry.changes)) {
    throw new Error('Update log entry must have version, date, and changes array');
  }
  UPDATE_LOG.push(entry);
}

/**
 * Get the latest update log entry.
 * @returns {object|null}
 */
export function getLatestUpdate() {
  return UPDATE_LOG[UPDATE_LOG.length - 1] || null;
}

// ============================================================================
// J5. Serialization
// ============================================================================

/**
 * Serialize the rules index for save/load or distribution.
 * @returns {object}
 */
export function serializeRulesIndex() {
  return {
    version: '1.0',
    source: 'InfinityDB N5.3 General Rules',
    total: GENERAL_RULES.length,
    rules: listRulesWithModules(),
    categories: getCategories(),
  };
}

/**
 * Serialize the rules index to JSON.
 * @returns {string}
 */
export function serializeRulesJSON() {
  return JSON.stringify(serializeRulesIndex(), null, 2);
}

/**
 * Parse a rules index from JSON.
 * @param {string} json
 * @returns {object}
 */
export function parseRulesJSON(json) {
  return JSON.parse(json);
}
