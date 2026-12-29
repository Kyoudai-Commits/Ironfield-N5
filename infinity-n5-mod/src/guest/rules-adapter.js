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

  function armsKeyFor(guest, weapons) {
    var R = rules();
    if (!R || !R.combat || !R.combat.ARMS || !guest || !guest.weapon) return '';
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
    return {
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
      weapon: key || undefined,
      loadout: key ? [key] : []
    };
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

  // Adjudicate one active-turn shot with combat.attackSpec +
  // combat.resolveOrder (no AROs declared in this table aid: reactions
  // {}). Returns {ok, can, reason, spec, result, armsKey}; `result` is
  // the engine aggregate whose `losses` map counts wounds per unit id.
  function attack(attacker, target, allGuest, mapTerrain, weapons, rng) {
    var R = rules();
    if (!available()) return { ok: false, reason: 'rules engine not loaded' };
    var key = armsKeyFor(attacker, weapons || []);
    if (!key) {
      return { ok: false, reason: 'no rules weapon: assign a BS/CC weapon to ' +
        (attacker.name || 'the attacker') + ' first' };
    }
    var ra = toRulesUnit(attacker, weapons);
    var rb = toRulesUnit(target, weapons);
    var terrain = toRulesTerrain(mapTerrain);
    var mode = R.combat.weaponMode(key);
    if (!mode) return { ok: false, reason: 'weapon mode unavailable: ' + key };
    var spec = R.combat.attackSpec(ra, rb, mode, terrain);
    if (!spec.can) {
      return { ok: false, can: false, reason: spec.reason || 'cannot attack', spec: spec, armsKey: key };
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
    return { ok: true, can: true, spec: spec, result: result, armsKey: key };
  }

  global.N5RulesAdapter = {
    available: available,
    weaponEntryFor: weaponEntryFor,
    armsKeyFor: armsKeyFor,
    facingOf: facingOf,
    facingForMove: facingForMove,
    toRulesUnit: toRulesUnit,
    toRulesTerrain: toRulesTerrain,
    moveError: moveError,
    attack: attack
  };
})(typeof window !== 'undefined' ? window : globalThis);
