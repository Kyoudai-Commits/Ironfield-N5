// Card Rendering — Phase I (P1)
//
// Renders Infinity unit data as card-style layouts for the digital tabletop.
// Inspired by the proven card layout from Infinity-Data
// (infinity.2nirwana.de/cards/) and the datasheet/tooltip patterns from
// Table40, YellowScribe v2, and ForceOrg.
//
// This controller takes the structured data from model-binding.js (or raw
// imported unit data) and produces structured card objects that the
// Ironfield extension can render in any visual style. Cards are pure
// data — no HTML — so the extension controls the actual rendering.
//
// Card types:
//   I1. Unit card       — full unit profile (attributes, weapons, skills, equipment, states)
//   I2. Weapon card     — weapon profile (range, burst, PS, ammo, traits, saving rolls)
//   I3. Datasheet card  — expanded model datasheet view
//   I4. Tooltip card   — compact hover display
//   I5. Army overview   — grid of all imported units

// ============================================================================
// I1. Unit Card
// ============================================================================

/**
 * Default column visibility for unit cards.
 * Matches Infinity-Data's toggleable column options.
 */
export const DEFAULT_CARD_COLUMNS = {
  troopType: true,
  classification: true,
  attributes: true,
  points: true,
  swc: true,
  weapons: true,
  equipment: true,
  skills: true,
  hackingPrograms: true,
  weaponSkill: true,
  burst: true,
  savingRoll: true,
  ammo: true,
  ps: true,
  savingAttribute: true,
  weaponTraits: true,
  states: true,
  wounds: true,
  activated: true,
};

/**
 * Attribute display order for cards.
 */
export const ATTRIBUTE_ORDER = ['MOV', 'CC', 'BS', 'PH', 'WIP', 'ARM', 'BTS', 'S'];

/**
 * Create a unit card from a binding or unit object.
 * Produces a structured card layout with configurable columns.
 *
 * @param {object} source - a model-binding binding or imported unit
 * @param {object} [options]
 * @param {Object} [options.columns] - column visibility overrides
 * @param {Array} [options.brackets] - wound bracket data for stat changes
 * @returns {object} card object
 */
export function createUnitCard(source, options = {}) {
  const cols = { ...DEFAULT_CARD_COLUMNS, ...(options.columns || {}) };
  const isBinding = source.attributes != null;

  // Extract attributes (from binding or unit)
  const attrs = isBinding
    ? source.attributes
    : {
        bs: source.bs, cc: source.cc, ph: source.ph, wip: source.wip,
        arm: source.arm, bts: source.bts, s: source.s,
        mov: source.mov, mov2: source.mov2,
        attribute: source.attribute || 'VITA',
        type: source.type,
      };

  // Apply brackets if provided
  let effectiveAttrs = attrs;
  if (options.brackets && isBinding) {
    effectiveAttrs = getBracketedAttrs(source, options.brackets);
  }

  // Extract weapons
  let weapons = [];
  if (isBinding && source.weapons) {
    weapons = Object.values(source.weapons).map(w => ({
      name: w.name || w.en || 'Unknown Weapon',
      range: w.range,
      burst: w.b,
      ps: w.ps,
      ammo: w.ammo,
      traits: w.traits || [],
      savingAttr: w.saveAttribute || 'ARM',
      savingRolls: w.sr || 1,
      skill: w.skill,
    }));
  } else if (source.armyWeapons) {
    weapons = Object.values(source.armyWeapons).map(w => ({
      name: w.name || w.en || 'Unknown Weapon',
      range: w.range,
      burst: w.b,
      ps: w.ps,
      ammo: w.ammo,
      traits: w.traits || [],
      savingAttr: w.saveAttribute || 'ARM',
      savingRolls: w.sr || 1,
      skill: w.skill,
    }));
  }

  // Extract equipment
  let equipment = [];
  if (isBinding && source.equipment) {
    equipment = source.equipment.map(e => ({
      name: e.name || e,
      extras: e.extras || [],
    }));
  } else if (source.equip) {
    equipment = source.equip.map(e => ({
      name: e.name || e,
      extras: e.extras || [],
    }));
  }

  // Extract skills
  let skills = [];
  if (isBinding && source.skills) {
    skills = source.skills;
  } else if (source.officialAbilities) {
    skills = source.officialAbilities;
  }

  // Extract states and wounds
  const states = isBinding ? getActiveStateLabels(source) : [];
  const wounds = isBinding
    ? {
        current: Math.max(0, source.hp),
        max: source.maxHp,
        display: `${Math.max(0, source.hp)}/${source.maxHp}`,
        band: getHealthLabel(source),
      }
    : null;

  const card = {
    type: 'unit',
    name: isBinding ? source.name : (source.en || source.name),
    team: source.team,
    sections: [],
  };

  // Section: Troop info
  if (cols.troopType || cols.classification) {
    const troopInfo = {};
    if (cols.troopType) troopInfo.type = effectiveAttrs.type;
    if (cols.classification) troopInfo.classification = source.classification || null;
    if (Object.keys(troopInfo).length) card.sections.push({
      kind: 'troopInfo',
      label: 'Troop',
      fields: troopInfo,
    });
  }

  // Section: Attributes
  if (cols.attributes) {
    const attrFields = {};
    for (const key of ATTRIBUTE_ORDER) {
      const lowerKey = key.toLowerCase();
      const val = effectiveAttrs[lowerKey];
      if (val != null) attrFields[key] = val;
    }
    attrFields.Attribute = effectiveAttrs.attribute;
    card.sections.push({
      kind: 'attributes',
      label: 'Attributes',
      fields: attrFields,
    });
  }

  // Section: Points
  if (cols.points || cols.swc) {
    const pointFields = {};
    if (cols.points) pointFields.points = source.points;
    if (cols.swc) pointFields.swc = source.swc;
    card.sections.push({
      kind: 'cost',
      label: 'Cost',
      fields: pointFields,
    });
  }

  // Section: Wounds
  if (cols.wounds && wounds) {
    card.sections.push({
      kind: 'wounds',
      label: 'Wounds',
      fields: {
        current: wounds.current,
        max: wounds.max,
        display: wounds.display,
        band: wounds.band,
      },
    });
  }

  // Section: States
  if (cols.states && states.length) {
    card.sections.push({
      kind: 'states',
      label: 'States',
      items: states,
    });
  }

  // Section: Weapons
  if (cols.weapons && weapons.length) {
    const weaponItems = weapons.map(w => {
      const item = { name: w.name };
      if (cols.weaponSkill && w.skill) item.skill = w.skill;
      if (cols.burst != null && w.burst != null) item.burst = w.burst;
      if (cols.savingRoll && w.savingRolls) item.savingRolls = w.savingRolls;
      if (cols.ammo && w.ammo) item.ammo = w.ammo;
      if (cols.ps && w.ps) item.ps = w.ps;
      if (cols.savingAttribute && w.savingAttr) item.savingAttr = w.savingAttr;
      if (cols.weaponTraits && w.traits && w.traits.length) item.traits = w.traits;
      if (w.range) item.range = w.range;
      return item;
    });
    card.sections.push({
      kind: 'weapons',
      label: 'Weapons',
      items: weaponItems,
    });
  }

  // Section: Equipment
  if (cols.equipment && equipment.length) {
    card.sections.push({
      kind: 'equipment',
      label: 'Equipment',
      items: equipment.map(e => e.name),
    });
  }

  // Section: Skills
  if (cols.skills && skills.length) {
    card.sections.push({
      kind: 'skills',
      label: 'Skills',
      items: skills,
    });
  }

  // Section: Hacking programs
  if (cols.hackingPrograms) {
    const hackingPrograms = (isBinding ? source.skills : source.officialAbilities || [])
      .filter(s => /hack|program|ECM|hacking/i.test(s));
    if (hackingPrograms.length) {
      card.sections.push({
        kind: 'hacking',
        label: 'Hacking Programs',
        items: hackingPrograms,
      });
    }
  }

  // Section: Activation
  if (cols.activated && isBinding) {
    card.sections.push({
      kind: 'activation',
      label: 'Status',
      fields: { activated: source.activated },
    });
  }

  return card;
}

// ============================================================================
// I2. Weapon Card
// ============================================================================

/**
 * Create a weapon card from a weapon profile.
 *
 * @param {object} weapon - weapon profile {name, range, b, ps, ammo, traits, ...}
 * @param {object} [options]
 * @param {Object} [options.columns] - column visibility overrides
 * @returns {object} card object
 */
export function createWeaponCard(weapon, options = {}) {
  const cols = { ...DEFAULT_CARD_COLUMNS, ...(options.columns || {}) };
  const card = {
    type: 'weapon',
    name: weapon.name || weapon.en || 'Unknown Weapon',
    sections: [],
  };

  // Range section
  if (weapon.range) {
    card.sections.push({
      kind: 'range',
      label: 'Range',
      fields: {
        min: weapon.range[0],
        max: weapon.range[1],
        display: formatRange(weapon.range),
      },
    });
  }

  // Attack stats
  const statFields = {};
  if (cols.weaponSkill && weapon.skill) statFields.Skill = weapon.skill;
  if (cols.burst && weapon.b != null) statFields.Burst = weapon.b;
  if (cols.ps && weapon.ps) statFields.PS = weapon.ps;
  if (cols.ammo && weapon.ammo) statFields.Ammo = weapon.ammo;
  if (cols.savingRoll && weapon.sr) statFields.SavingRolls = weapon.sr;
  if (cols.savingAttribute && weapon.saveAttribute) statFields.SavingAttribute = weapon.saveAttribute;
  if (Object.keys(statFields).length) {
    card.sections.push({
      kind: 'stats',
      label: 'Attack',
      fields: statFields,
    });
  }

  // Traits
  if (cols.weaponTraits && weapon.traits && weapon.traits.length) {
    card.sections.push({
      kind: 'traits',
      label: 'Traits',
      items: weapon.traits,
    });
  }

  // Special notes
  const notes = [];
  if (weapon.intuitive) notes.push('Intuitive Attack');
  if (weapon.speculative) notes.push('Speculative Attack');
  if (weapon.nonlethal) notes.push('Non-Lethal');
  if (weapon.continuous) notes.push('Continuous Damage');
  if (weapon.template) notes.push(`Template: ${weapon.template}`);
  if (notes.length) {
    card.sections.push({
      kind: 'notes',
      label: 'Notes',
      items: notes,
    });
  }

  return card;
}

// ============================================================================
// I3. Datasheet Card
// ============================================================================

/**
 * Create an expanded datasheet card — the full model reference view.
 * Combines unit card with additional detail: loadout, army reference,
 * fireteam info, and all weapon/equipment detail.
 *
 * @param {object} source - a model-binding binding or imported unit
 * @param {object} [options]
 * @returns {object} card object
 */
export function createDatasheetCard(source, options = {}) {
  const cols = { ...DEFAULT_CARD_COLUMNS, ...(options.columns || {}) };
  const isBinding = source.attributes != null;

  // Start with the base unit card
  const card = createUnitCard(source, { ...options, columns: cols });
  card.type = 'datasheet';

  // Add detailed weapon sections
  const weapons = isBinding && source.weapons
    ? Object.values(source.weapons)
    : source.armyWeapons ? Object.values(source.armyWeapons) : [];

  if (weapons.length) {
    const weaponCards = weapons.map(w => createWeaponCard(w, { columns: cols }));
    card.weaponCards = weaponCards;
  }

  // Add loadout
  if (isBinding && source.loadout && source.loadout.length) {
    card.sections.push({
      kind: 'loadout',
      label: 'Loadout',
      items: source.loadout,
    });
  }

  // Add army reference
  if (isBinding && source.armyRef) {
    card.sections.push({
      kind: 'armyRef',
      label: 'Army Reference',
      fields: {
        unitId: source.armyRef.unitId,
        groupId: source.armyRef.groupId,
        optionId: source.armyRef.optionId,
      },
    });
  }

  // Add model assignment
  if (isBinding && source.modelId) {
    card.sections.push({
      kind: 'model',
      label: 'Model',
      fields: { modelId: source.modelId },
    });
  }

  // Add measure ring and aura
  if (isBinding) {
    if (source.measureRing) {
      card.sections.push({
        kind: 'measure',
        label: 'Measure',
        fields: { radius: source.measureRing.radius, colour: source.measureRing.colour },
      });
    }
    if (source.aura) {
      card.sections.push({
        kind: 'aura',
        label: 'Aura',
        fields: { type: source.aura.type, colour: source.aura.colour },
      });
    }
  }

  return card;
}

// ============================================================================
// I4. Tooltip Card
// ============================================================================

/**
 * Create a compact tooltip card for hover display.
 * Minimal information: name, wounds, key states, primary weapon.
 *
 * @param {object} source - a model-binding binding or imported unit
 * @returns {object} card object
 */
export function createTooltipCard(source) {
  const isBinding = source.attributes != null;
  const name = isBinding ? source.name : (source.en || source.name);

  const card = {
    type: 'tooltip',
    name,
    lines: [],
  };

  // Wounds
  if (isBinding) {
    const hp = Math.max(0, source.hp);
    card.lines.push({
      kind: 'wounds',
      text: `${hp}/${source.maxHp}`,
      colour: getHealthColour(source),
    });
  }

  // Key stats
  if (isBinding) {
    const attrs = source.attributes;
    const stats = [
      `BS ${attrs.bs}`,
      `CC ${attrs.cc}`,
      `MOV ${attrs.mov}`,
    ];
    card.lines.push({ kind: 'stats', text: stats.join('  ') });
  } else if (source.bs) {
    card.lines.push({
      kind: 'stats',
      text: `BS ${source.bs}  CC ${source.cc}  MOV ${source.mov}`,
    });
  }

  // States
  if (isBinding && source.states && source.states.length) {
    const stateLabels = source.states.map(s => STATE_SHORT_LABELS[s] || s);
    card.lines.push({ kind: 'states', text: stateLabels.join(' ') });
  }

  // Activation
  if (isBinding && source.activated) {
    card.lines.push({ kind: 'activation', text: 'Activated', colour: '#00ff00' });
  }

  // Aura
  if (isBinding && source.aura) {
    card.lines.push({ kind: 'aura', text: source.aura.type, colour: source.aura.colour });
  }

  return card;
}

// ============================================================================
// I5. Army Overview
// ============================================================================

/**
 * Create an army overview — a grid of compact unit cards for all
 * imported units in an army.
 *
 * @param {Array} units - array of imported unit objects
 * @param {object} [options]
 * @param {Object} [options.columns] - column visibility overrides
 * @param {boolean} [options.compact] - use compact cards (default true)
 * @returns {object} overview object
 */
export function createArmyOverview(units, options = {}) {
  const cols = options.columns || {
    troopType: true,
    attributes: true,
    points: true,
    weapons: true,
    skills: true,
    wounds: false,
  };

  const compact = options.compact !== false;

  const cards = units.map(unit => {
    if (compact) {
      return createCompactUnitCard(unit, { columns: cols });
    }
    return createUnitCard(unit, { columns: cols });
  });

  return {
    type: 'armyOverview',
    totalUnits: units.length,
    totalPoints: units.reduce((sum, u) => sum + (u.points || 0), 0),
    cards,
  };
}

/**
 * Create a compact unit card for army overview grids.
 * Shows only the essentials: name, type, key attributes, points.
 *
 * @param {object} source - unit or binding
 * @param {object} [options]
 * @returns {object} card object
 */
export function createCompactUnitCard(source, options = {}) {
  const isBinding = source.attributes != null;
  const attrs = isBinding ? source.attributes : {
    bs: source.bs, cc: source.cc, mov: source.mov, type: source.type,
  };

  return {
    cardType: 'unitCompact',
    name: isBinding ? source.name : (source.en || source.name),
    team: source.team,
    troopType: attrs.type,
    attributes: {
      BS: attrs.bs,
      CC: attrs.cc,
      MOV: attrs.mov,
    },
    points: source.points,
    weapons: isBinding && source.weapons
      ? Object.keys(source.weapons).length
      : source.armyWeapons
        ? Object.keys(source.armyWeapons).length
        : 0,
    skills: isBinding ? source.skills.length : (source.officialAbilities || []).length,
    wounded: isBinding ? source.hp < source.maxHp : (source.hp != null && source.maxhp != null && source.hp < source.maxhp),
  };
}

// ============================================================================
// Column Configuration
// ============================================================================

/**
 * Get the list of available card columns with their default visibility.
 * @returns {Array<{key: string, label: string, default: boolean}>}
 */
export function getCardColumns() {
  return Object.entries(DEFAULT_CARD_COLUMNS).map(([key, defaultVal]) => ({
    key,
    label: COLUMN_LABELS[key] || key,
    default: defaultVal,
  }));
}

/**
 * Column display labels.
 */
export const COLUMN_LABELS = {
  troopType: 'Troop Type',
  classification: 'Classification',
  attributes: 'Attributes',
  points: 'Points',
  swc: 'SWC',
  weapons: 'Weapons',
  equipment: 'Equipment',
  skills: 'Skills',
  hackingPrograms: 'Hacking Programs',
  weaponSkill: 'Weapon Skill',
  burst: 'Burst',
  savingRoll: 'Saving Rolls',
  ammo: 'Ammo',
  ps: 'PS',
  savingAttribute: 'Saving Attribute',
  weaponTraits: 'Weapon Traits',
  states: 'States',
  wounds: 'Wounds',
  activated: 'Activation',
};

/**
 * Create a custom column configuration by merging defaults with overrides.
 *
 * @param {Object} overrides - column visibility overrides
 * @returns {Object} resolved column config
 */
export function resolveColumns(overrides = {}) {
  return { ...DEFAULT_CARD_COLUMNS, ...overrides };
}

// ============================================================================
// Helpers
// ============================================================================

/**
 * State short labels for compact display.
 */
export const STATE_SHORT_LABELS = {
  prone: 'PR',
  stunned: 'ST',
  isolated: 'IS',
  targeted: 'TG',
  immA: 'IA',
  immB: 'IB',
  unconscious: 'UC',
  unconscious2: 'UC2',
  nwi: 'NWI',
  dogged: 'DG',
  dead: 'D',
  activated: 'AC',
  camouflage: 'CM',
  hiddenDeployment: 'HD',
  suppressiveFire: 'SF',
  unloaded: 'UL',
};

/**
 * Get active state labels for a binding.
 */
function getActiveStateLabels(binding) {
  return (binding.states || []).map(s => {
    const label = STATE_SHORT_LABELS[s];
    return label ? `${s} (${label})` : s;
  });
}

/**
 * Get health band label for a binding.
 */
function getHealthLabel(binding) {
  const hp = binding.hp;
  const max = binding.maxHp;
  if (hp >= max) return 'Healthy';
  if (hp > 0) return 'Wounded';
  if (hp > -2) return 'Critical';
  return 'Eliminated';
}

/**
 * Get health band colour for a binding.
 */
function getHealthColour(binding) {
  const hp = binding.hp;
  const max = binding.maxHp;
  if (hp >= max) return '#00aa00';
  if (hp > 0) return '#ffaa00';
  if (hp > -2) return '#cc0000';
  return '#333333';
}

/**
 * Get bracketed attributes for a binding.
 */
function getBracketedAttrs(binding, brackets) {
  if (!brackets || !brackets.length) return binding.attributes;
  const woundsTaken = binding.maxHp - binding.hp;
  for (let i = brackets.length - 1; i >= 0; i--) {
    if (woundsTaken >= brackets[i].wounds) {
      return { ...binding.attributes, ...brackets[i].mods };
    }
  }
  return binding.attributes;
}

/**
 * Format a range band as a display string.
 * @param {Array} range - [min, max] in inches
 * @returns {string}
 */
function formatRange(range) {
  if (!range) return '';
  if (range[0] === 0) return `${range[1]}"`;
  return `${range[0]}" – ${range[1]}"`;
}

/**
 * Serialize a card to a JSON string.
 * @param {object} card
 * @returns {string}
 */
export function serializeCard(card) {
  return JSON.stringify(card, null, 2);
}

/**
 * Parse a card from JSON.
 * @param {string} json
 * @returns {object}
 */
export function parseCard(json) {
  return JSON.parse(json);
}
