// Infinity N5 rules engine — entry point for the Ironfield extension controller.
//
// This is the ported N5 rules core from the infi-sim project (MIT-licensed,
// https://github.com/sz8265493-cecil/infi-sim). The pure-logic functions are
// coordinate- and RNG-parameterized: the Ironfield controller feeds them
// piece positions, terrain, and unit profiles, and they return validated
// rule results (movement legality, LoF, combat resolution, fireteam sync,
// saving rolls, state transitions, sector scoring).
//
// Geometry note: infi-sim uses 2D x/y coordinates with explicit height (z).
// Ironfield provides 3D piece positions via its measure/sight/terrain
// modules. The ported logic consumes Ironfield piece positions and terrain
// data; the LoF/visibility/cover math stays the same.

export * as states from './states.js';
export * as engine from './engine.js';
export * as skills from './skills.js';
export * as saves from './saves.js';
export * as terrainRules from './terrain-rules.js';
export * as movement from './movement.js';
export * as combat from './combat.js';
export * as fireteams from './fireteams.js';
export * as hacking from './hacking.js';
export * as friendlyFire from './friendly-fire.js';
export * as volley from './volley.js';
export * as orders from './orders.js';
export * as impetuous from './impetuous.js';
export * as mission from './mission.js';
export * as pregame from './pregame.js';
export * as armyImport from './army-import.js';
export * as profiles from './profiles.js';
export * as equipment from './equipment.js';
export * as deployables from './deployables.js';
export * as awareness from './awareness.js';
export * as peripherals from './peripherals.js';
export * as pheroware from './pheroware.js';
export * as longAttacks from './long-attacks.js';
export * as targetless from './targetless.js';
export * as coordinated from './coordinated.js';
export * as executive from './executive.js';
export * as explode from './explode.js';
export * as extraActions from './extra-actions.js';
export * as supportActions from './support-actions.js';
export * as airborne from './airborne.js';
export * as airborneResolution from './airborne-resolution.js';
export * as mineResolution from './mine-resolution.js';
export * as recoveryResolution from './recovery-resolution.js';
export * as speedball from './speedball.js';
export * as protheion from './protheion.js';
export * as symbio from './symbio.js';
export * as transmutation from './transmutation.js';
export * as jointMovement from './joint-movement.js';
export * as perimeter from './perimeter.js';
export * as postMoveRange from './post-move-range.js';
export * as hiddenPlacement from './hidden-placement.js';
export * as holoecho from './holoecho.js';
export * as cyberplug from './cyberplug.js';
export * as proxies from './proxies.js';
export * as guts from './guts.js';
export * as modelManagement from './model-management.js';
export * as tableToolsExt from './table-tools-ext.js';
export * as advancedTools from './advanced-tools.js';
export * as missionMaps from './mission-maps.js';
export * as itcTournament from './itc-tournament.js';
