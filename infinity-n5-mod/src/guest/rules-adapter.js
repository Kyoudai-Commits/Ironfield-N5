// Ironfield N5 guest <-> rules-engine adapter (classic script).
//
// The guest table (src/guest/entry.js) keeps a deliberately small unit
// model: {id, side, x, y, orders, hp, maxHp, weapon, states{prone, camo,
// unconscious, dead}}. The recovered rules engine (src/rules/, bundled to
// classic form by scripts/bundle_rules.mjs as window.N5Rules) speaks a
// richer model: team 0|1, states[] with 'camouflaged'/'unconscious'/
// 'dead', a boolean `prone`, facing in degrees, bs/cc/ph/arm/bts/mov,
// and weapons keyed through the canonical ARMS table in combat.js.
//
// This adapter is the only seam between the two models. It is loaded
// after the rules bundle and before entry.js (see scripts/build.py),
// and exposes window.N5RulesAdapter. Every function is defensive: if
// the bundle failed to load, entry.js falls back to the manual table.
//
// Weapon resolution:
//   * weapons.json entries that have an exact ARMS counterpart use the
//     canonical N5 mode table (ARMS_BY_WEAPON_ID below).
//   * Other bs/cc weapons.json entries get a mode synthesized from their
//     printed bands/burst/ps/ammo and registered into the live ARMS
//     table as 'guest-<id>', so combat.resolveOrder can adjudicate them
//     with the full engine (attack roll, opposed/cover mods, saves).
//   * direct/hack weapons without an ARMS counterpart (chain rifles,
//     hacking programs in the guest picker) are reported unsupported by
//     this table aid instead of silently mis-resolving.
//
// Official army-code import (from the Infinity Army builder): the data
// part carries a slim catalog bundle (scripts/build_catalogs.py). The
// needed faction catalog is registered with army-catalog.loadCatalog(),
// the list is built by army-importer.importArmy(), its weapons are
// registered into the live ARMS table, and each rules unit is converted
// back to the guest model by fromRulesUnit().
(function (global) {
  'use strict';

  // weapons.json id -> canonical ARMS key (src/rules/combat.js).
  var ARMS_BY_WEAPON_ID = {
    'combi-rifle': 'combi',
    'spitfire': 'spitfire',
    'ap-spitfire': 'apSpitfire',
    'heavy-machine-gun': 'hmg',
    'multi-heavy-machine-gun': 'multiHmg',
    'light-flamethrower': 'lightFlame',
    'heavy-flamethrower': 'heavyFlame',
    'heavy-riotstopper': 'heavyRiotstopper',
    'missile-launcher': 'missile',
    'pistol': 'pistol',
    'cc-weapon': 'cc',
    'para-cc-weapon': 'paraCC',
    'forward-observer': 'forwardObserver',
    'flash-pulse': 'flash',
    'panzerfaust': 'panzerfaust',
    'grenades': 'grenades',
    'pt-endgame': 'symbioEndgame',
    'pt-eraser': 'symbioEraser'
  };

  // Open-information profile traits understood by the rules engine. The
  // guest preserves these from army import so resolution uses the same
  // visibility/survival/save fields as the engine, instead of reducing
  // every imported ability to a display label.
  var TRAIT_KEYS = [
    'msv', 'visor360', 'sixthSense', 'marksmanship', 'mim', 'albedo',
    'attribute', 'type', 'cube', 'nwi', 'dogged', 'remotePresence',
    'immunities', 'shockImmune', 'stateImmunities', 'guided', 'sensor',
    'biometricVisor', 'totalReaction', 'martialArts', 'bsAmmo', 'ccAmmo',
    'bsAttackBonus', 'bsAttackNegative', 'bsSaveMod', 'ccAttackBonus',
    'ccAttackNegative', 'ccBurstBonus', 'bsBurstBonus', 'dodgeBonus',
    'dodgePH', 'surpriseAttack', 'limitedCover', 'skillNoCover', 'noCover',
    'hacker', 'specialist', 'impetuous', 'frenzy', 'strategos', 'number2',
    'nco', 'tacticalAwareness', 'climbingPlus', 'superJump', 'superJumpBonus',
    'jumpBonus', 'climbBonus', 'terrainTypes', 'terrainChoice',
    'forwardDeployment', 'infiltration', 'parachutist', 'combatJump',
    'hiddenDeployment', 'holomask', 'holoprojector', 'impersonation',
    'decoy', 'minelayer', 'bangbomb', 'protheion', 'protheionMod',
    'neurocinetics', 'neuroBurstBonus', 'counterintelligence', 'ecmGuided',
    'ecmHacking', 'firewall', 'technorganic', 'warhorse',
    'naturalBornWarrior', 'xVisor', 'stealth', 'camouflage', 'religious',
    'courage', 'baggage', 'repeater', 'doctor', 'engineer', 'paramedic',
    'medikit', 'gizmokit', 'gizmokitBurstBonus', 'gizmokitPH', 'deactivator',
    'deactivatorReroll', 'forwardObserver', 'hackingDevice', 'hackable',
    'nonHackable', 'armedTurret', 'isDeployable', 'noARO', 'isDecoy',
    'holomask', 'motorcycle', 'aerial'
  ];
  // Engine states that can persist on the guest unit after resolution.
  // Transient resolution effects (shock/shockViral/dead) are handled via
  // HP/log output instead of being stored as ongoing states.
  var PERSISTENT_EFFECTS = [
    'stunned', 'targeted', 'isolated', 'immA', 'immB', 'disconnected',
    'nwi', 'dogged', 'unconscious2'
  ];

  function rules() { return global.N5Rules || null; }
  function available() {
    var R = rules();
    return !!(R && R.combat && R.movement && R.engine && R.combat.ARMS);
  }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }

  // The guest stores the weapon picker's display NAME (older saves may
  // hold an id); resolve either against the weapons.json list.
  function weaponEntryFor(guest, weapons) {
    if (!guest || !guest.weapon) return null;
    var list = weapons || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === guest.weapon || list[i].name === guest.weapon) return list[i];
    }
    return null;
  }

  function ammoOf(entry) {
    var a = String((entry && entry.ammo) || 'N').toUpperCase()
      .replace(/E\/M/g, 'EM').replace(/[^A-Z+]/g, '');
    return a || 'N';
  }

  // Minimal mode object in the exact shape combat.js builds internally:
  // mode(id, name, kind, burst, ps, bands, extra) with saves defaulting
  // to 1; attackMode() then fills ammo defaults from skills.js.
  function synthMode(entry) {
    var kind = entry.kind === 'cc' ? 'cc' : 'bs';
    var extra = { ammo: ammoOf(entry) };
    var saves = String(entry.saves || '');
    if (saves.indexOf('BTS') === 0) extra.saveAttribute = 'BTS';
    if (saves.indexOf('/2') >= 0) extra.ap = true;
    return {
      id: kind === 'cc' ? 'cc' : 'hit',
      name: entry.name || entry.id,
      kind: kind,
      b: Math.max(1, Math.round(num(entry.burst, 3))),
      ps: num(entry.ps, 7),
      bands: Array.isArray(entry.bands) ? entry.bands : [[48, 0]],
      saves: 1,
      synth: true,
      // Preserve template weapons (grenade launchers, E/Marat, mines...)
      // so attack() reports them unsupported for manual placement
      // instead of silently resolving them as ordinary BS rolls.
      template: entry.template || undefined,
      extra: extra,
      ammo: extra.ammo,
      saveAttribute: extra.saveAttribute,
      ap: extra.ap
    };
  }

  // Display-name fallback so seeded/common weapons resolve even when
  // the data part (weapons.json) failed to decode.
  var ARMS_BY_WEAPON_NAME = {
    'Combi Rifle': 'combi', 'Spitfire': 'spitfire', 'AP Spitfire': 'apSpitfire',
    'Heavy Machine Gun': 'hmg', 'Multi Heavy Machine Gun': 'multiHmg',
    'Light Flamethrower': 'lightFlame', 'Heavy Flamethrower': 'heavyFlame',
    'Heavy Riotstopper': 'heavyRiotstopper', 'Missile Launcher': 'missile',
    'Pistol': 'pistol', 'CC Weapon': 'cc', 'PARA CC Weapon': 'paraCC',
    'Forward Observer': 'forwardObserver', 'Flash Pulse': 'flash',
    'Panzerfaust': 'panzerfaust', 'Grenades': 'grenades'
  };

  // Imported units carry their catalog weapon definitions; (re)register
  // them into the live ARMS table so they survive reloads/sessions.
  function registerGuestWeapons(guest) {
    var R = rules();
    if (!R || !guest || !guest.armyWeapons) return;
    try {
      if (R['army-import'] && R['army-import'].registerWeapons) {
        R['army-import'].registerWeapons([{ armyWeapons: guest.armyWeapons }]);
        return;
      }
    } catch (e) { /* fall through to manual registration */ }
    if (R.combat && R.combat.ARMS) {
      Object.keys(guest.armyWeapons).forEach(function (k) {
        if (!R.combat.ARMS[k]) R.combat.ARMS[k] = guest.armyWeapons[k];
      });
    }
  }

  function armsKeyFor(guest, weapons) {
    var R = rules();
    if (!R || !R.combat || !R.combat.ARMS || !guest) return '';
    if (guest.weaponKey) {
      registerGuestWeapons(guest);
      if (R.combat.ARMS[guest.weaponKey]) return String(guest.weaponKey);
    }
    if (!guest.weapon) return '';
    var entry = weaponEntryFor(guest, weapons);
    if (!entry) {
      // Guest may already carry a canonical ARMS key (tests/tools),
      // or a display name for a canonical weapon (seeded units).
      if (R.combat.ARMS[guest.weapon]) return String(guest.weapon);
      var byName = ARMS_BY_WEAPON_NAME[guest.weapon];
      return byName && R.combat.ARMS[byName] ? byName : '';
    }
    var mapped = ARMS_BY_WEAPON_ID[entry.id];
    if (mapped && R.combat.ARMS[mapped]) return mapped;
    if (entry.kind !== 'bs' && entry.kind !== 'cc') return '';
    var key = 'guest-' + entry.id;
    if (!R.combat.ARMS[key]) {
      R.combat.ARMS[key] = { name: entry.name, modes: [synthMode(entry)] };
    }
    return key;
  }

  function facingOf(guest) {
    if (guest && isFinite(Number(guest.facing))) return Number(guest.facing);
    // Side 1 deploys at low y and faces +y; side 2 faces -y.
    return guest && guest.side === 2 ? 270 : 90;
  }

  function facingForMove(fromX, fromY, toX, toY, fallback) {
    var dx = toX - fromX, dy = toY - fromY;
    if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return fallback;
    var deg = Math.atan2(dy, dx) * 180 / Math.PI;
    if (deg < 0) deg += 360;
    return Math.round(deg);
  }

  function toRulesUnit(guest, weapons) {
    var states = [];
    var gs = (guest && guest.states) || {};
    if (gs.camo) states.push('camouflaged');
    if (gs.unconscious) states.push('unconscious');
    if (gs.dead) states.push('dead');
    var key = armsKeyFor(guest, weapons);
    var maxHp = Math.max(1, Math.round(num(guest.maxHp, num(guest.maxhp, 1))));
    var out = {
      id: String(guest.id),
      name: guest.name || '',
      x: num(guest.x, 0), y: num(guest.y, 0), z: num(guest.z, 0),
      s: Math.round(num(guest.s, 2)),
      team: guest.side === 2 ? 1 : 0,
      hp: Math.round(num(guest.hp, 1)),
      maxHp: maxHp, maxhp: maxHp,
      bs: num(guest.bs, 12), cc: num(guest.cc, 12),
      ph: num(guest.ph, 12), wip: num(guest.wip, 12),
      arm: num(guest.arm, 1), bts: num(guest.bts, 3),
      mov: num(guest.mov, 4), mov2: num(guest.mov2, 4),
      facing: facingOf(guest),
      prone: !!gs.prone,
      states: states,
      weapon: key || guest.weaponKey || undefined,
      loadout: (guest.loadout && guest.loadout.length) ? guest.loadout.slice()
        : (key ? [key] : [])
    };
    var traits = (guest && guest.traits && typeof guest.traits === 'object') ? guest.traits : {};
    TRAIT_KEYS.forEach(function (k) { if (traits[k] !== undefined) out[k] = traits[k]; });
    var persistedEffects = (guest && Array.isArray(guest.effects)) ? guest.effects : [];
    persistedEffects.forEach(function (k) {
      k = String(k);
      if (PERSISTENT_EFFECTS.indexOf(k) >= 0 && out.states.indexOf(k) < 0) out.states.push(k);
    });
    // Guest state tokens -> engine marker states (Discover/CAMO/Holo).
    var TOKEN_STATE_MAP = { 'hidden-deployment': 'hiddenDeployment', 'holomask': 'holomask',
      'impersonation': 'impersonation1', 'holoecho': 'holoecho', 'decoy': 'decoy' };
    (Array.isArray(guest.tokens) ? guest.tokens : []).forEach(function (t) {
      var rs = TOKEN_STATE_MAP[String(t)];
      if (rs && out.states.indexOf(rs) < 0) out.states.push(rs);
    });
    return out;
  }

  // IGL terrain is stored TTS-style: x/y are the piece CENTER. The rules
  // engine uses corner-based rectangles (x..x+w, y..y+h). Zones and
  // objective markers are not physical pieces for movement/LoF.
  function toRulesTerrain(mapTerrain) {
    var out = [];
    (mapTerrain || []).forEach(function (t) {
      if (!t || t.kind === 'terrain_zone' || t.kind === 'marker') return;
      var w = Math.max(0.05, num(t.w, 1)), h = Math.max(0.05, num(t.h, 1));
      var height = (t.height != null && isFinite(Number(t.height)))
        ? Number(t.height)
        : (t.kind === 'cover' ? 1.2 : Infinity);
      out.push({
        id: t.id, kind: t.kind,
        x: num(t.x, 0) - w / 2, y: num(t.y, 0) - h / 2,
        w: w, h: h, height: height
      });
    });
    return out;
  }

  function allRulesUnits(allGuest, weapons) {
    return (allGuest || []).map(function (g) { return toRulesUnit(g, weapons); });
  }

  // Physical terrain plus the stationary models the engine uses as LoF
  // blockers. Used only inside attack resolution/diagnostics, never as a
  // pre-declaration measuring aid.
  function terrainFor(allGuest, mapTerrain, weapons) {
    var terrain = toRulesTerrain(mapTerrain);
    try { terrain.units = allRulesUnits(allGuest || [], weapons || []); } catch (e) { /* terrain-only fallback */ }
    return terrain;
  }

  // Rules unit -> guest unit profile (id/position/orders are assigned by
  // the caller). Keeps the imported catalog weapon defs and ability
  // labels so the unit keeps adjudicating after a reload.
  function fromRulesUnit(ru, side) {
    var states = Array.isArray(ru.states) ? ru.states : [];
    var aw = (ru.armyWeapons && ru.weapon && ru.armyWeapons[ru.weapon]) || null;
    var maxHp = ru.maxhp != null ? ru.maxhp : (ru.maxHp != null ? ru.maxHp : 1);
    var profile = {
      name: ru.en || ru.name || 'Trooper',
      en: ru.en || ru.name || '',
      trooperType: ru.type || '',
      bs: num(ru.bs, 12), cc: num(ru.cc, 12), ph: num(ru.ph, 12), wip: num(ru.wip, 12),
      arm: num(ru.arm, 1), bts: num(ru.bts, 3),
      mov: num(ru.mov, 4), mov2: num(ru.mov2, 4), s: Math.round(num(ru.s, 2)),
      hp: Math.round(num(ru.hp, 1)), maxHp: Math.max(1, Math.round(num(maxHp, 1))),
      orders: Math.max(0, Math.round(num(ru.regularOrderCount, 0) + num(ru.lieutenantOrderCount, 0))),
      weapon: aw ? (aw.en || aw.name || ru.weapon) : String(ru.weapon || ''),
      weaponKey: String(ru.weapon || ''), weaponModeId: '',
      loadout: Array.isArray(ru.loadout) ? ru.loadout.slice() : [],
      armyWeapons: ru.armyWeapons || {},
      officialAbilities: Array.isArray(ru.officialAbilities) ? ru.officialAbilities.slice() : [],
      unsupported: Array.isArray(ru.unsupported) ? ru.unsupported.slice() : [],
      points: ru.points != null ? ru.points : null,
      swc: ru.swc != null ? String(ru.swc) : null,
      combatGroup: ru.combatGroup != null ? ru.combatGroup : null,
      lieutenant: !!ru.lieutenant,
      states: {
        prone: !!ru.prone,
        camo: states.indexOf('camouflaged') >= 0,
        unconscious: states.indexOf('unconscious') >= 0 || states.indexOf('unconscious2') >= 0,
        dead: states.indexOf('dead') >= 0
      }
    };
    var traits = {};
    TRAIT_KEYS.forEach(function (k) { if (ru[k] !== undefined) traits[k] = ru[k]; });
    profile.traits = traits;
    profile.effects = states.map(String).filter(function (k) {
      return PERSISTENT_EFFECTS.indexOf(k) >= 0;
    });
    return profile;
  }

  // Import an official army code (or infinityuniverse.com army URL).
  // catalogsBundle = data/army-catalogs.json from the data part.
  // Resolves to {units:[guest profiles], errors, warnings, points, swc,
  // decoded, faction}; rejects with the engine's error on bad codes.
  async function importArmyCode(code, catalogsBundle, side) {
    var R = rules();
    if (!available()) throw new Error('rules engine not loaded');
    if (!catalogsBundle || !catalogsBundle.catalogs) {
      throw new Error('army catalogs missing from the data part (rebuild the package)');
    }
    var importer = R['army-importer'];
    var catalogMod = R['army-catalog'];
    var codeMod = R['army-code'];
    if (!importer || !catalogMod || !codeMod) throw new Error('army import modules unavailable in rules bundle');
    var decoded = codeMod.decodeArmyCode(code);
    var slim = catalogsBundle.catalogs[String(decoded.factionId)];
    if (!slim) throw new Error('no bundled catalog for faction ' + decoded.factionId + ' (' + decoded.factionName + ')');
    var catalog = Object.assign({}, slim, {
      weapons: (catalogsBundle.weaponTables || [])[slim.weaponsTable] || []
    });
    await catalogMod.loadCatalog(catalog);
    var result = await importer.importArmy(code, { autoLoad: false });
    if (R['army-import'] && R['army-import'].registerWeapons) {
      R['army-import'].registerWeapons(result.units || []);
    }
    return {
      units: (result.units || []).map(function (u) { return fromRulesUnit(u, side); }),
      errors: result.errors || [],
      warnings: result.warnings || [],
      points: result.points || 0,
      swc: result.swc || 0,
      decoded: result.decoded || decoded,
      faction: catalog.faction || decoded.factionName || ''
    };
  }

  // '' when the move is legal (or rules are unavailable); otherwise the
  // engine's reason string. Budget: a single Move short skill (MOV,
  // halved while prone via movement.validate's stance rules).
  function moveError(guest, toX, toY, allGuest, mapTerrain, weapons) {
    if (!available()) return '';
    var R = rules();
    var ru = toRulesUnit(guest, weapons);
    var path = [
      { x: ru.x, y: ru.y, z: ru.z },
      { x: num(toX, ru.x), y: num(toY, ru.y), z: ru.z }
    ];
    var err = R.movement.validate(ru, { path: path, moveKind: 'move' },
      allRulesUnits(allGuest, weapons), toRulesTerrain(mapTerrain));
    return err || '';
  }

  // Modes available for the guest's assigned weapon (canonical ARMS
  // modes, catalog-registered modes, or the single synthesized mode).
  // The guest UI lets the player pick one at declaration time; template
  // modes stay listed but are reported unsupported at resolution (see
  // attack()) because this guest has no template-placement UI.
  function weaponModesFor(guest, weapons) {
    var R = rules();
    var key = armsKeyFor(guest, weapons || []);
    if (!key || !R || !R.combat || !R.combat.ARMS || !R.combat.ARMS[key]) return [];
    return (R.combat.ARMS[key].modes || []).map(function (m) {
      return { id: m.id, name: m.name || m.id, kind: m.kind || '', b: m.b, ps: m.ps,
               ammo: m.ammo || '', template: m.template || '',
               longAttack: !!m.longAttack, guided: !!m.guided };
    });
  }

  // Adjudicate one active-turn shot with combat.attackSpec +
  // combat.resolveOrder (no AROs declared in this table aid: reactions
  // {}). `modeId` optionally selects a non-default weapon mode (e.g.
  // Missile Launcher hit vs blast, MULTI ammo modes, Pistol BS/CC).
  // Returns {ok, can, reason, spec, result, armsKey, modeId,
  // diagnostics}; `result` is the engine aggregate whose `losses` map
  // counts wounds per unit id. Direct/impact-template and long-attack
  // (targetless) modes return ok:false + unsupported:true instead of a
  // silent no-op: resolveOrder needs a placed template shape/target
  // point, which this guest does not provide, so those shots must be
  // adjudicated manually at the table.
  function attack(attacker, target, allGuest, mapTerrain, weapons, rng, modeId) {
    var R = rules();
    if (!available()) return { ok: false, reason: 'rules engine not loaded' };
    var key = armsKeyFor(attacker, weapons || []);
    if (!key) {
      return { ok: false, reason: 'no rules weapon: assign a BS/CC weapon to ' +
        (attacker.name || 'the attacker') + ' first' };
    }
    var ra = toRulesUnit(attacker, weapons);
    var rb = toRulesUnit(target, weapons);
    var terrain = terrainFor(allGuest, mapTerrain, weapons);
    var mode = R.combat.weaponMode(key, modeId);
    if (!mode) return { ok: false, reason: 'weapon mode unavailable: ' + key };
    var spec = R.combat.attackSpec(ra, rb, mode, terrain);
    var diagnostics = null;
    try {
      var eng = R.engine || {};
      var vis = eng.visibility ? eng.visibility(ra, rb, terrain) : null;
      diagnostics = {
        distance: spec.d,
        cover: !!spec.cov,
        rangeMod: spec.rm,
        visible: vis ? vis.visible : null,
        partial: vis ? vis.partial : null,
        front: eng.front ? eng.front(ra, rb) : null,
        mods: spec.mods || [],
        sv: spec.sv
      };
    } catch (e) { diagnostics = null; }
    if (!spec.can) {
      return { ok: false, can: false, reason: spec.reason || 'cannot attack', spec: spec, armsKey: key, modeId: mode.id, diagnostics: diagnostics };
    }
    var sm = spec.m || mode;
    if (mode.kind === 'direct' || mode.template || mode.longAttack ||
        sm.kind === 'direct' || sm.template || sm.longAttack) {
      return { ok: false, can: true, unsupported: true,
        reason: 'template/targetless weapon modes need manual placement in this guest (no template or target-point UI); adjudicate manually instead of resolving a silent no-op',
        spec: spec, armsKey: key, modeId: mode.id, diagnostics: diagnostics };
    }
    var result = R.combat.resolveOrder({
      active: ra,
      attackPoint: { x: ra.x, y: ra.y, z: ra.z },
      mainTarget: rb.id,
      weapon: key,
      modeId: mode.id,
      path: [ra],
      reactions: {},
      units: allRulesUnits(allGuest, weapons),
      terrain: terrain
    }, rng || Math.random);
    return { ok: true, can: true, spec: spec, result: result, armsKey: key, modeId: mode.id, diagnostics: diagnostics };
  }

  // Discover (engine skills.discoverSpec/discoverResult): WIP roll to
  // reveal an unrevealed marker. Sensor mode (+6, 8in) is retried when
  // the ordinary attempt is illegal and the attacker has Sensor — that
  // is also the only way to Discover Hidden Deployment tokens.
  function discover(attackerGuest, targetGuest, allGuest, mapTerrain, turnKeyStr, weapons, rng) {
    var R = rules();
    var K = R && R.skills;
    if (!K || !K.discoverSpec || !K.discoverResult) {
      return { ok: false, can: false, reason: 'rules engine lacks Discover' };
    }
    var ra = toRulesUnit(attackerGuest, weapons);
    var rb = toRulesUnit(targetGuest, weapons);
    var terrain = terrainFor(allGuest, mapTerrain, weapons);
    var spec = K.discoverSpec(ra, rb, terrain, { turn: turnKeyStr || '' });
    if (!spec.can && ra.sensor) {
      var specS = K.discoverSpec(ra, rb, terrain, { turn: turnKeyStr || '', sensor: true });
      if (specS.can) spec = specS;
    }
    if (!spec.can) return { ok: false, can: false, reason: spec.reason || 'cannot Discover', spec: spec };
    var die = 1 + Math.floor((rng || Math.random)() * 20);
    var success = K.discoverResult(ra, rb, spec, die, turnKeyStr || '');
    return { ok: true, can: true, success: !!success, die: die, automatic: !!spec.automatic,
      sv: spec.sv, mods: spec.mods || [], initialLayer: spec.initialLayer,
      biometric: !!spec.biometric, holo: !!spec.holo, spec: spec };
  }

  global.N5RulesAdapter = {
    available: available,
    weaponEntryFor: weaponEntryFor,
    armsKeyFor: armsKeyFor,
    weaponModesFor: weaponModesFor,
    facingOf: facingOf,
    facingForMove: facingForMove,
    toRulesUnit: toRulesUnit,
    toRulesTerrain: toRulesTerrain,
    fromRulesUnit: fromRulesUnit,
    importArmyCode: importArmyCode,
    moveError: moveError,
    attack: attack,
    terrainFor: terrainFor,
    discover: discover
  };
})(typeof window !== 'undefined' ? window : globalThis);
