// Ironfield N5 extension guest entry (classic script, no imports/exports).
//
// Real extension runtime, reverse-engineered from the Ironfield
// 1.0.0-alpha.42 client (Ironfield.exe) and Table40's guest script:
//   - The client concatenates all manifest parts except the last into a
//     UTF-8 script and runs it in a sandboxed iframe (#mount).
//   - The last part is passed as an ArrayBuffer (`data`) in the init
//     message, with a transferred MessagePort for host requests:
//     {id, op, ...} -> {id, ok, value|error}. Ops used here: "store"
//     (scoped storage) for table-state persistence.
//   - state-bridge.js is prepended by scripts/build.py with its
//     `export ` prefixes stripped, so GameStateBridge is in scope.
//
// Playable surface: an Infinity tabletop aid — pick an IGL map
// (terrain rendered from the data part), place/move trooper tokens,
// track orders/HP/states, roll dice, and track round + score. Move and
// shooting adjudication run through the recovered rules engine
// (src/rules/, bundled as window.N5Rules by scripts/bundle_rules.mjs)
// via src/guest/rules-adapter.js; without the bundle the table falls
// back to manual play. Players can also paste an official army code
// (infinityuniverse.com Army builder) to spawn catalog-accurate
// troopers, and each selected unit shows a compact profile card.
// ARO declaration is not part of this aid yet.
(function () {
  var mount = document.getElementById('mount');
  var STORAGE_KEY = 'n5-table-state-v1';
  var unitSerial = 0;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function r1(v) { return Math.round(v * 10) / 10; }

  var port = null;
  var nextId = 1;
  var pending = {};
  var initData = null;
  var dataPayload = null;
  var dataError = '';
  var state = null;
  var saveTimer = null;

  function request(op, params) {
    return new Promise(function (resolve, reject) {
      if (!port) { reject(new Error('ironfield:init not received yet')); return; }
      var id = nextId++;
      var timer = setTimeout(function () {
        delete pending[id];
        reject(new Error('Ironfield did not respond to op "' + op + '"'));
      }, 30000);
      pending[id] = {
        resolve: function (v) { clearTimeout(timer); resolve(v); },
        reject: function (e) { clearTimeout(timer); reject(e); },
      };
      var msg = { id: id, op: op };
      if (params) for (var k in params) msg[k] = params[k];
      port.postMessage(msg);
    });
  }

  // ---- data part decoding (plain JSON, or gzip+base64 wrapped) ----
  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function decodeDataPart(buf) {
    if (!buf) return null;
    var text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
    var parsed = JSON.parse(text);
    if (parsed && parsed.encoding === 'gzip+base64') {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('gzip data part but DecompressionStream is unavailable');
      }
      var stream = new Blob([b64ToBytes(parsed.data)]).stream()
        .pipeThrough(new DecompressionStream('gzip'));
      var inflated = await new Response(stream).arrayBuffer();
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(inflated));
    }
    return parsed;
  }
  function payloadFiles() { return (dataPayload && dataPayload.files) || {}; }
  function getMaps() {
    var igl = payloadFiles()['data/igl-maps.json'];
    var lobo = payloadFiles()['data/lobo-maps.json'];
    var out = (igl && igl.maps) || [];
    if (lobo && lobo.maps) {
      var seen = {};
      out.forEach(function (m) { seen[m.id] = true; });
      lobo.maps.forEach(function (m) { if (!seen[m.id]) out.push(m); });
    }
    return out;
  }
  function mapSourceTag(m) {
    var src = String((m && (m.category || m.source)) || '');
    return /lobo/i.test(src) ? ' [Lobo]' : '';
  }
  function getWeapons() {
    var w = payloadFiles()['data/weapons.json'];
    return (w && w.weapons) || [];
  }
  function getMap(id) {
    var maps = getMaps();
    for (var i = 0; i < maps.length; i++) if (maps[i].id === id) return maps[i];
    return maps[0] || null;
  }

  // ---- table state ----
  function makeUnit(side, name, x, y) {
    unitSerial += 1;
    return {
      id: 'u' + unitSerial + '-' + Date.now().toString(36),
      side: side, name: name || 'Trooper', x: r1(x), y: r1(y),
      orders: 0, maxOrders: 0, hp: 1, maxHp: 1, weapon: '',
      // Rules profile (read by rules-adapter.js; defaults = line trooper).
      bs: 12, cc: 12, ph: 12, wip: 12, arm: 1, bts: 3, mov: 4, mov2: 4,
      s: 2, facing: side === 2 ? 270 : 90,
      // Imported-army extras (official army-code import; empty = manual).
      weaponKey: '', weaponModeId: '', loadout: [], armyWeapons: {}, officialAbilities: [],
      unsupported: [], points: null, swc: null, combatGroup: null,
      lieutenant: false, en: '', trooperType: '', armyRef: null, factionId: null,
      irregularTroop: false, impetuous: false, regularOrderCount: 0, lieutenantOrderCount: 0,
      modelBinding: null,
      states: { prone: false, camo: false, unconscious: false, dead: false },
      effects: [], tokens: [], noDiscoverTurn: '', traits: {},
    };
  }
  function defaultState() {
    var names = ['Lieutenant', 'Line Trooper', 'Fusilier', 'Hacker'];
    var units = [];
    names.forEach(function (n, i) { var u = makeUnit(1, n, 8 + i * 8, 4); u.weapon = 'Combi Rifle'; units.push(u); });
    names.forEach(function (n, i) { var u = makeUnit(2, 'Enemy ' + n, 8 + i * 8, 44); u.weapon = 'Combi Rifle'; units.push(u); });
    var maps = getMaps();
    return {
      version: 1,
      mapId: maps[0] ? maps[0].id : '',
      round: 1, activeSide: 1,
      score: { '1': 0, '2': 0 },
      mapControls: { dz: 'off', grid: false, midline: false, quadrants: false, terrain: true, bg: 'night' },
      units: units,
      selectedId: units[0] ? units[0].id : null,
      markers: [], customTerrain: [], scenarioId: '',
      commandTokens: { '1': 1, '2': 1 },
      clock: { p1: 1200, p2: 1200, running: 0 },
      saves: {}, measure: null, lastD20: [],
      lastDice: [],
      log: ['Table ready. Click a token to select it, then click the board to move it.'],
    };
  }
  function hasSurvival(u) {
    var t = (u && u.traits) || {};
    var e = (u && u.effects) || [];
    return !!(t.nwi || t.dogged || e.indexOf('nwi') >= 0 || e.indexOf('dogged') >= 0);
  }
  function syncHealthFromHp(u) {
    if (!u) return u;
    u.maxHp = Math.max(1, Math.round(num(u.maxHp, 1)));
    u.hp = clamp(Math.round(num(u.hp, 1)), -1, u.maxHp);
    if (u.hp <= -1) { u.hp = -1; u.states.dead = true; u.states.unconscious = false; }
    else if (u.hp === 0) {
      if (hasSurvival(u)) { u.states.unconscious = false; u.states.dead = false; }
      else { u.states.unconscious = true; u.states.dead = false; }
    } else { u.states.unconscious = false; u.states.dead = false; }
    return u;
  }
  function traitSummary(u) {
    var t = (u && u.traits) || {};
    var bits = [];
    if (t.msv) bits.push('MSV L' + t.msv);
    if (t.visor360) bits.push('360° Visor');
    if (t.sixthSense) bits.push('Sixth Sense');
    if (t.marksmanship) bits.push('Marksmanship');
    if (t.mim) bits.push('Mimetism ' + t.mim);
    if (t.albedo) bits.push('Albedo ' + t.albedo);
    if (t.cube) bits.push('Cube');
    if (t.nwi) bits.push('NWI');
    if (t.dogged) bits.push('Dogged');
    if (t.attribute) bits.push(String(t.attribute));
    if (t.immunities && t.immunities.length) bits.push('Immunity: ' + t.immunities.join('/'));
    if (t.sensor) bits.push('Sensor');
    if (t.biometricVisor) bits.push('Biometric Visor');
    if (t.stealth) bits.push('Stealth');
    if (t.camouflage) bits.push('Camouflage');
    if (t.infiltration) bits.push('Infiltration' + (t.infiltrationPH ? ' (PH ' + t.infiltrationPH + ')' : ''));
    if (t.impersonation) bits.push('Impersonation-' + t.impersonation);
    if (t.forwardDeployment) bits.push('Forward Deployment');
    return bits.join(' · ');
  }
  function normalizeState(s) {
    var d = defaultState();
    s.round = Math.max(1, Math.round(num(s.round, 1)));
    s.activeSide = s.activeSide === 2 ? 2 : 1;
    s.score = { '1': Math.max(0, Math.round(num(s.score && s.score['1'], 0))),
                '2': Math.max(0, Math.round(num(s.score && s.score['2'], 0))) };
    s.units = (s.units || []).map(function (u) {
      var base = makeUnit(u.side === 2 ? 2 : 1, u.name, num(u.x, 24), num(u.y, 24));
      base.id = String(u.id || base.id);
      base.orders = Math.max(0, Math.round(num(u.orders, 0)));
      base.maxOrders = isFinite(Number(u.maxOrders))
        ? Math.max(0, Math.round(Number(u.maxOrders))) : base.orders;
      base.irregularTroop = !!u.irregularTroop;
      base.impetuous = !!u.impetuous;
      base.regularOrderCount = Math.max(0, Math.round(num(u.regularOrderCount, 0)));
      base.lieutenantOrderCount = Math.max(0, Math.round(num(u.lieutenantOrderCount, 0)));
      base.maxHp = Math.max(1, Math.round(num(u.maxHp, 1)));
      base.hp = clamp(Math.round(num(u.hp, 1)), -1, base.maxHp);
      base.weapon = String(u.weapon || '');
      base.bs = clamp(Math.round(num(u.bs, 12)), 0, 20);
      base.cc = clamp(Math.round(num(u.cc, 12)), 0, 20);
      base.ph = clamp(Math.round(num(u.ph, 12)), 0, 20);
      base.wip = clamp(Math.round(num(u.wip, 12)), 0, 20);
      base.arm = clamp(Math.round(num(u.arm, 1)), 0, 20);
      base.bts = clamp(Math.round(num(u.bts, 3)), 0, 20);
      base.mov = clamp(num(u.mov, 4), 0, 16);
      base.mov2 = clamp(num(u.mov2, 4), 0, 16);
      base.s = clamp(Math.round(num(u.s, 2)), 0, 7);
      base.facing = isFinite(Number(u.facing)) ? Number(u.facing) : base.facing;
      base.weaponKey = String(u.weaponKey || '');
      base.weaponModeId = String(u.weaponModeId || '');
      base.loadout = Array.isArray(u.loadout) ? u.loadout.map(String) : [];
      base.armyWeapons = (u.armyWeapons && typeof u.armyWeapons === 'object') ? u.armyWeapons : {};
      base.officialAbilities = Array.isArray(u.officialAbilities) ? u.officialAbilities.map(String) : [];
      base.unsupported = Array.isArray(u.unsupported) ? u.unsupported.map(String) : [];
      base.points = u.points != null && isFinite(Number(u.points)) ? Number(u.points) : null;
      base.swc = u.swc != null ? String(u.swc) : null;
      base.combatGroup = u.combatGroup != null && isFinite(Number(u.combatGroup)) ? Number(u.combatGroup) : null;
      base.lieutenant = !!u.lieutenant;
      base.en = String(u.en || '');
      base.trooperType = String(u.trooperType || '');
      base.armyRef = (u.armyRef && typeof u.armyRef === 'object' &&
        isFinite(Number(u.armyRef.unitId)) && isFinite(Number(u.armyRef.groupId)))
        ? { unitId: Number(u.armyRef.unitId), groupId: Number(u.armyRef.groupId),
            optionId: u.armyRef.optionId != null ? Number(u.armyRef.optionId) : null }
        : null;
      base.factionId = u.factionId != null && isFinite(Number(u.factionId)) ? Number(u.factionId) : null;
      base.modelBinding = (u.modelBinding && typeof u.modelBinding === 'object' && u.modelBinding.objFile)
        ? { modelId: String(u.modelBinding.modelId || ''), objFile: String(u.modelBinding.objFile),
            textureFile: u.modelBinding.textureFile ? String(u.modelBinding.textureFile) : null }
        : null;
      var st = u.states || {};
      base.states = { prone: !!st.prone, camo: !!st.camo,
                      unconscious: !!st.unconscious, dead: !!st.dead };
      base.noDiscoverTurn = String(u.noDiscoverTurn || '');
      base.tokens = Array.isArray(u.tokens)
        ? u.tokens.map(String).filter(function (t) { return tokenDef(t); }).slice(0, 24) : [];
      base.effects = Array.isArray(u.effects) ? u.effects.map(String).filter(Boolean).slice(0, 16) : [];
      base.traits = (u.traits && typeof u.traits === 'object' && !Array.isArray(u.traits)) ? u.traits : {};
      // Rules health ladder: 0 hp = Unconscious, -1 hp = Dead. Manual
      // overrides saved at positive HP are preserved across reloads.
      if (base.hp <= 0) syncHealthFromHp(base);
      return base;
    });
    if (!s.units.length) s.units = d.units;
    s.selectedId = s.units.some(function (u) { return u.id === s.selectedId; })
      ? s.selectedId : s.units[0].id;
    s.lastDice = Array.isArray(s.lastDice) ? s.lastDice : [];
    var mkDefIds = {};
    MARKER_DEFS.forEach(function (d) { mkDefIds[d.kind] = true; });
    s.markers = (Array.isArray(s.markers) ? s.markers : []).filter(function (m) {
      return m && mkDefIds[m.kind] && isFinite(Number(m.x)) && isFinite(Number(m.y));
    }).map(function (m) {
      var d = markerDef(m.kind);
      return { id: String(m.id || nextMarkerId()), kind: m.kind, label: d.label,
        x: r1(clamp(num(m.x, 24), 0, 48)), y: r1(clamp(num(m.y, 24), 0, 48)),
        r: num(m.r, d.r || 0), len: num(m.len, d.len || 0),
        angle: num(m.angle, 90), owner: [0, 1, 2].indexOf(m.owner) >= 0 ? m.owner : 0,
        revealed: !!m.revealed };
    }).slice(0, 80);
    s.customTerrain = (Array.isArray(s.customTerrain) ? s.customTerrain : []).filter(function (t) {
      return t && ['building', 'cover', 'wall'].indexOf(t.kind) >= 0 &&
        isFinite(Number(t.x)) && isFinite(Number(t.y)) &&
        Number(t.w) > 0 && Number(t.h) > 0;
    }).map(function (t) {
      return { id: String(t.id || nextMarkerId()), kind: t.kind,
        x: r1(num(t.x, 24)), y: r1(num(t.y, 24)),
        w: r1(clamp(num(t.w, 4), 0.5, 48)), h: r1(clamp(num(t.h, 4), 0.5, 48)),
        height: r1(clamp(num(t.height, 4), 0.5, 12)) };
    }).slice(0, 60);
    s.scenarioId = (s.scenarioId && getScenarios().some(function (x) { return x.id === s.scenarioId; }))
      ? s.scenarioId : '';
    var ct = (s.commandTokens && typeof s.commandTokens === 'object') ? s.commandTokens : {};
    s.commandTokens = { '1': clamp(Math.round(num(ct['1'], 1)), 0, 3),
                        '2': clamp(Math.round(num(ct['2'], 1)), 0, 3) };
    var ck = (s.clock && typeof s.clock === 'object') ? s.clock : {};
    s.clock = { p1: clamp(Math.round(num(ck.p1, 1200)), 0, 4 * 3600),
                p2: clamp(Math.round(num(ck.p2, 1200)), 0, 4 * 3600),
                running: ck.running === 2 ? 2 : (ck.running === 1 ? 1 : 0) };
    s.saves = (s.saves && typeof s.saves === 'object' && !Array.isArray(s.saves)) ? s.saves : {};
    s.measure = (s.measure && isFinite(Number(s.measure.x1)) && isFinite(Number(s.measure.y1)) &&
      isFinite(Number(s.measure.x2)) && isFinite(Number(s.measure.y2)))
      ? { x1: num(s.measure.x1, 0), y1: num(s.measure.y1, 0),
          x2: num(s.measure.x2, 0), y2: num(s.measure.y2, 0) } : null;
    s.lastD20 = Array.isArray(s.lastD20) ? s.lastD20.map(function (v) {
      return clamp(Math.round(num(v, 0)), 1, 20); }).slice(0, 5) : [];
    s.log = Array.isArray(s.log) ? s.log.slice(0, 30) : [];
    s.mapControls = (s.mapControls && typeof s.mapControls === 'object') ? s.mapControls : mcDefaults();
    var mcIn = s.mapControls;
    s.mapControls = {
      dz: ['off', 'normal', 'plus4', 'plus8'].indexOf(mcIn.dz) >= 0 ? mcIn.dz : 'off',
      grid: !!mcIn.grid, midline: !!mcIn.midline, quadrants: !!mcIn.quadrants,
      terrain: mcIn.terrain !== false, bg: ['day', 'night', 'off'].indexOf(mcIn.bg) >= 0 ? mcIn.bg : 'night',
    };
    if (!s.mapId) s.mapId = d.mapId;
    return s;
  }
  function loadState(saved) {
    var raw = saved && saved[STORAGE_KEY];
    try {
      var s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (s && s.version === 1 && Array.isArray(s.units)) return normalizeState(s);
    } catch (e) { /* fall through to seed */ }
    return defaultState();
  }
  function selectedUnit() {
    if (!state) return null;
    for (var i = 0; i < state.units.length; i++) {
      if (state.units[i].id === state.selectedId) return state.units[i];
    }
    return null;
  }
  function addLog(msg) {
    state.log.unshift(msg);
    state.log = state.log.slice(0, 30);
  }
  function setSaveStatus(txt) {
    var el = document.getElementById('n5-save-status');
    if (el) el.textContent = txt;
  }
  function persist() {
    if (!state || !port) return;
    setSaveStatus('Saving…');
    clearTimeout(saveTimer);
    scheduleNetBroadcast();
    saveTimer = setTimeout(function () {
      request('store', { key: STORAGE_KEY, value: JSON.stringify(state) })
        .then(function () { setSaveStatus('Saved to scoped storage.'); })
        .catch(function (e) { setSaveStatus('Save failed: ' + e.message); });
    }, 250);
  }
  function persistNow() {
    if (!state || !port) return;
    clearTimeout(saveTimer);
    request('store', { key: STORAGE_KEY, value: JSON.stringify(state) })
      .then(function () { setSaveStatus('Saved to scoped storage.'); })
      .catch(function (e) { setSaveStatus('Save failed: ' + e.message); });
  }

  // ---- rendering ----
  function terrainColor(kind) {
    if (kind === 'building') return 'linear-gradient(145deg,#7b8494,#4b5563)';
    if (kind === 'cover') return 'linear-gradient(145deg,#a07c3f,#6b5326)';
    if (kind === 'terrain_zone') return 'rgba(59,130,246,.35)';
    if (kind === 'marker') return 'rgba(220,38,38,.8)';
    return 'linear-gradient(145deg,#6d8a58,#43583a)';
  }
  function initials(name) {
    return String(name || '?').split(/\s+/).map(function (w) { return w[0]; })
      .join('').slice(0, 3).toUpperCase();
  }
  function options(list, getValue, getLabel, selected) {
    return list.map(function (item) {
      var v = getValue(item);
      return '<option value="' + esc(v) + '"' + (String(v) === String(selected) ? ' selected' : '') +
        '>' + esc(getLabel(item)) + '</option>';
    }).join('');
  }

  // ---- TTS-style table HUD: turn/orders panel, Map Controls, reference tables ----
  // Layout mirrors the user's Tabletop Simulator Infinity setup: turn &
  // orders tracker (active player, per-group order categories), Map
  // Controls (deployment zones / grid / midline / quadrants / background),
  // hex quick-menu, and Booty / MetaChemistry / Speedball reference popups.
  // Booty & MetaChemistry charts transcribed from N5 V5.3 Official Rules
  // PDF in the repo root (Booty Chart p.87, MetaChemistry Chart p.102).
  var tool = 'move'; // 'move' | 'measure' | 'place' | 'terrain'
  var measureA = null, terrCorner = null;
  var selectedMarkerId = null, selectedTerrId = null;
  var clockTimer = null;
  var fogView = 'ref'; // Fog of War viewpoint: 'ref' | '1' | '2'
  // ---- 1v1 room network (host relay pub/sub, see patch notes) ----
  var net = {
    capable: false, role: 'local', peerId: '', localSide: 0,
    identity: null, inviteId: null, inviteUrl: '', answerPayload: null,
    relayOpen: false, relayError: '', peer: null, peerConflict: false,
    subs: {}, lastRevByOrigin: {}, incoming: {}, applying: false,
    hostSentInitial: false, gotSnapshot: false, pollTimer: null, helloTimer: null,
  };
  var netBcTimer = null;
  var refPanel = null; // null | 'booty' | 'meta' | 'speedball' | 'help'
  var refRoll = null;  // { die, label } for the open chart

  var BOOTY_TABLE = [
    [1, 2, '+1 ARM'], [3, 4, 'Light Flamethrower'], [5, 6, 'Grenades'],
    [7, 8, 'DA CC Weapon'], [9, 9, 'Multispectral Visor L1'],
    [10, 10, 'EXP CC Weapon'], [11, 11, 'Adhesive Launcher Rifle'],
    [12, 12, 'TAG: Immunity (AP) · Other troop types: +2 ARM'],
    [13, 13, 'Panzerfaust'], [14, 14, 'Monofilament CC Weapon'],
    [15, 15, 'MOV 8-4'],
    [16, 16, 'TAG: BS Attack (SHOCK) · Other troop types: Multi Rifle'],
    [17, 17, 'Multi Sniper Rifle'],
    [18, 18, 'TAG: Immunity (ARM) · Other troop types: +4 ARM'],
    [19, 19, 'Mimetism (-6)'],
    [20, 20, 'TAG: BS Attack (+1 B) · Other troop types: HMG'],
  ];
  var META_TABLE = [
    [1, 3, '+3 PH'], [4, 5, 'Super-Jump'], [6, 7, 'Regeneration'],
    [8, 10, 'Climbing Plus'], [11, 12, 'MOV 8-4'], [13, 14, '+6 BTS'],
    [15, 15, 'No Wound Incapacitation'],
    [16, 16, '+1 ARM + Immunity (ARM)'],
    [17, 17, 'Dogged + Immunity (Enhanced)'],
    [18, 18, 'MOV 6-4 + Super-Jump'], [19, 19, 'MOV 8-4 + Climbing Plus'],
    [20, 20, '+3 PH + Regeneration'],
  ];
  var SPEEDBALL_ITEMS = [
    ['VitaPack', 'short skill: restore 1 HP to an Unconscious VITA trooper'],
    ['AutoRepairS', 'short skill: repair an Unconscious STR trooper'],
    ['Switch On', 'short skill: remove Stunned / Targeted / Isolated / Imm-A/B'],
    ['Jetpack', 'grants Super-Jump + JetPropulsion (S2 only)'],
    ['Overkill', 'BS Attack +1 B, or Reload'],
    ['NanoShield', 'automatic protection when picked up'],
  ];


  // ---- TTS table systems (token bags, templates, markers, clock) ----
  // Catalogues mirror the physical pieces in the user's TTS Infinity
  // save: Positive States / Wounds & Negative Effects / Orders and
  // Related / Scenario Markers / Deployables / HVT token bags.
  var TOKEN_DEFS = [
    { id: 'wound', label: 'Wound', grp: 'neg', note: 'Wound token; SHOCK prevents loss of consciousness from the first wound.' },
    { id: 'targeted', label: 'Targeted', grp: 'neg', note: 'Targeted State: BS Attacks against this trooper gain +3 MOD.' },
    { id: 'stunned', label: 'Stunned', grp: 'neg', phase: true, note: 'Stunned State from E/M ammunition; may only Reset. Cleared in the States Phase.' },
    { id: 'isolated', label: 'Isolated', grp: 'neg', note: 'Isolated State: gains no benefits from friendly-REPEATER/Coordinator effects.' },
    { id: 'immobilized', label: 'Immobilized', grp: 'neg', note: 'Immobilized-B State on HI/TAG/REM/Vehicle from E/M ammunition.' },
    { id: 'disconnected', label: 'Disconnected', grp: 'neg', note: 'Disconnected State: G: Servant/REMOTE-linked equipment offline.' },
    { id: 'possessed', label: 'Possessed', grp: 'neg', note: 'Possessed State (Shasvastii).' },
    { id: 'sepsitorized', label: 'Sepsitorized', grp: 'neg', note: 'Sepsitorized State (Shasvastii).' },
    { id: 'unloaded', label: 'Unloaded', grp: 'neg', phase: true, note: 'Unloaded: disposable weapon expended. Cancelled by Reload or in the States Phase.' },
    { id: 'retreat', label: 'Retreat!', grp: 'neg', note: 'Retreat! State (Loss of Lieutenant); Courage ignores Retreat!.' },
    { id: 'suppression-fire', label: 'Suppression Fire', grp: 'pos', note: 'Suppression Fire State: +3 BS, -3 to be hit; cancelled on moving or joining a Fireteam.' },
    { id: 'nanoscreen', label: 'Nanoscreen', grp: 'pos', note: 'Nanoscreen: ARM +3 against BS Attacks with the BS Weapon label.' },
    { id: 'tinbot', label: 'Tinbot', grp: 'pos', note: 'TinBot device active.' },
    { id: 'symbiomate', label: 'SymbioMate', grp: 'pos', note: 'SymbioMate grants Immunity (ARM/BTS as applicable) until destroyed.' },
    { id: 'symbiobomb', label: 'SymbioBomb', grp: 'pos', note: 'SymbioBomb armed.' },
    { id: 'seed-embryo', label: 'Seed-Embryo', grp: 'pos', note: 'Seed-Embryo token (Shasvastii).' },
    { id: 'transmuted', label: 'Transmuted', grp: 'pos', note: 'Transmuted State.' },
    { id: 'regenerate', label: 'Regenerate', grp: 'pos', note: 'Regeneration available (States Phase roll, PH-3).' },
    { id: 'power-up', label: 'Power-Up', grp: 'pos', note: 'Power-Up State (e.g. after reboot).' },
    { id: 'nwi', label: 'No Wound Incapacitation', grp: 'pos', note: 'NWI token: 0 HP does not cause Unconscious.' },
    { id: 'dogged', label: 'Dogged', grp: 'pos', note: 'Dogged token replaces Unconscious until the end of your turn.' },
    { id: 'berserk', label: 'Berserk', grp: 'pos', note: 'Berserk State: must declare Berserk or Idle in a Fireteam Order.' },
    { id: 'holomask', label: 'Holomask', grp: 'mark', note: 'Holomask marker (Deployment skill): counts as the declared trooper profile.' },
    { id: 'holoecho', label: 'Holoecho', grp: 'mark', note: 'Holoecho marker: fake target, null state for ZO domination.' },
    { id: 'decoy', label: 'Decoy', grp: 'mark', note: 'Decoy State: static replica deployed to deceive.' },
    { id: 'impersonation', label: 'Impersonation', grp: 'mark', note: 'IMP marker: disguised as another trooper (WIP-3 Discover).' },
    { id: 'chain-of-command', label: 'Chain of Command', grp: 'mark', note: 'Chain of Command marker.' },
    { id: 'lt-token', label: 'Lieutenant Token', grp: 'mark', note: 'Lieutenant token (hidden identity until revealed).' },
    { id: 'hidden-deployment', label: 'Hidden Deployment', grp: 'mark', note: 'Hidden Deployment marker: placed face-down, revealed on first use.' },
    { id: 'airborne', label: 'Airborne Deployment', grp: 'mark', note: 'Airborne Deployment marker: held off-table until arrival roll.' },
    { id: 'repeater', label: 'Repeater', grp: 'mark', note: 'REPEATER device token.' },
    { id: 'antenna-token', label: 'Antenna Token', grp: 'mark', note: 'Antenna device token.' },
  ];
  var PHASE_CLEAR_TOKENS = ['stunned', 'unloaded'];
  var MARKER_DEFS = [
    { kind: 'template-circle', label: 'Circular Template Ø1″', r: 0.5, color: '#f97316' },
    { kind: 'template-circle2', label: 'Circular Template Ø2″', r: 1.0, color: '#f97316' },
    { kind: 'template-circle3', label: 'Circular Template Ø3″', r: 1.5, color: '#f97316' },
    { kind: 'teardrop-small', label: 'Small Teardrop', r: 0.9, len: 3.2, color: '#eab308' },
    { kind: 'teardrop-large', label: 'Large Teardrop', r: 1.8, len: 6.4, color: '#eab308' },
    { kind: 'objective', label: 'Objective', color: '#22c55e', objective: true },
    { kind: 'console', label: 'Console', color: '#22c55e', objective: true },
    { kind: 'antenna', label: 'Antenna Objective', color: '#22c55e', objective: true },
    { kind: 'supply-pod', label: 'Supply Pod', color: '#a3e635' },
    { kind: 'gate-wide', label: 'Wide Gate', color: '#22c55e', objective: true },
    { kind: 'gate-narrow', label: 'Narrow Gate', color: '#22c55e', objective: true },
    { kind: 'liaison', label: 'Liaison Officer', color: '#22c55e', objective: true },
    { kind: 'datapack', label: 'Datapack', color: '#22c55e', objective: true },
    { kind: 'hvt', label: 'HVT', color: '#f472b6', objective: true },
    { kind: 'classified', label: 'Classified Objective', color: '#c084fc', objective: true },
    { kind: 'mine', label: 'Mine', color: '#ef4444', mine: true },
    { kind: 'shock-mine', label: 'Shock Mine', color: '#ef4444', mine: true },
    { kind: 'deployable', label: 'Deployable', color: '#fb923c', mine: true },
    { kind: 'hidden-marker', label: 'Hidden Deployment', color: '#94a3b8', mine: true, hidden: true },
    { kind: 'camo-marker', label: 'CAMO Marker', color: '#64748b', mine: true, hidden: true },
    { kind: 'decoy-marker', label: 'Decoy', color: '#64748b', mine: true, hidden: true },
    { kind: 'holoecho-marker', label: 'Holoecho', color: '#64748b', mine: true, hidden: true },
    { kind: 'seed-embryo-marker', label: 'Seed-Embryo', color: '#818cf8' },
    { kind: 'repeater-marker', label: 'REPEATER', color: '#38bdf8' },
  ];
  var markerSerial = 0;
  function nextMarkerId() {
    markerSerial += 1;
    return 'm' + markerSerial + '-' + Date.now().toString(36);
  }
  function tokenDef(id) {
    for (var i = 0; i < TOKEN_DEFS.length; i++) if (TOKEN_DEFS[i].id === id) return TOKEN_DEFS[i];
    return null;
  }
  function markerDef(kind) {
    for (var i = 0; i < MARKER_DEFS.length; i++) if (MARKER_DEFS[i].kind === kind) return MARKER_DEFS[i];
    return { kind: kind, label: kind, color: '#e2e8f0', r: 0, len: 0 };
  }
  function toggleToken(u, id) {
    if (!u || !tokenDef(id)) return false;
    u.tokens = Array.isArray(u.tokens) ? u.tokens : [];
    var i = u.tokens.indexOf(id);
    if (i >= 0) u.tokens.splice(i, 1); else u.tokens.push(id);
    return true;
  }
  function hasToken(u, id) { return !!u && Array.isArray(u.tokens) && u.tokens.indexOf(id) >= 0; }
  function statesPhase() {
    var cleared = 0;
    (state ? state.units : []).forEach(function (u) {
      var before = (u.tokens || []).length;
      u.tokens = (u.tokens || []).filter(function (t) { return PHASE_CLEAR_TOKENS.indexOf(t) < 0; });
      cleared += before - u.tokens.length;
    });
    return cleared;
  }
  function getStatesData() { return payloadFiles()['data/states.json'] || null; }
  function stateNote(id) {
    var d = getStatesData();
    var sm = d && d.state_machine && d.state_machine[id];
    return sm && sm.note ? sm.note : '';
  }
  function getScenarios() {
    var sc = payloadFiles()['data/scenarios.json'];
    var out = [{ id: '', name: '— none —' }];
    if (!sc) return out;
    (sc.resilience_operations || []).forEach(function (x) { out.push({ id: x.id, name: x.name }); });
    (sc.direct_action || []).forEach(function (x) { out.push({ id: x.id, name: x.name }); });
    return out;
  }
  function scenarioName(id) {
    var list = getScenarios();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return '';
  }
  function allTerrain() {
    var map = getMap(state.mapId);
    var base = (map && map.terrain) || [];
    return base.concat(state.customTerrain || []);
  }
  function measureDist(a, b) {
    if (!a || !b) return 0;
    return Math.hypot(num(b.x, 0) - num(a.x, 0), num(b.y, 0) - num(a.y, 0));
  }
  function unitsInCircle(mk, units) {
    var out = [];
    (units || []).forEach(function (u) {
      var d = Math.hypot(num(u.x, 0) - num(mk.x, 0), num(u.y, 0) - num(mk.y, 0));
      if (d <= num(mk.r, 0.5) + num(u.s, 2) * 0.25) out.push(u);
    });
    return out;
  }
  function unitsInTeardrop(mk, units) {
    var out = [];
    var rad = (num(mk.angle, 90) * Math.PI) / 180;
    var dx = Math.cos(rad), dy = Math.sin(rad);
    var len = num(mk.len, 3.2), r = num(mk.r, 0.9);
    (units || []).forEach(function (u) {
      var px = num(u.x, 0) - num(mk.x, 0), py = num(u.y, 0) - num(mk.y, 0);
      var t = px * dx + py * dy;
      if (t < 0 || t > len) return;
      var lat = Math.abs(-px * dy + py * dx);
      var halfW = r * Math.sqrt(Math.max(0, t / len)) + num(u.s, 2) * 0.25;
      if (lat <= halfW) out.push(u);
    });
    return out;
  }
  function unitsInTemplate(mk, units) {
    if (!mk) return [];
    if (mk.kind.indexOf('teardrop') === 0) return unitsInTeardrop(mk, units);
    if (mk.kind.indexOf('template-circle') === 0) return unitsInCircle(mk, units);
    return [];
  }
  function isTemplateKind(kind) {
    return kind.indexOf('template-circle') === 0 || kind.indexOf('teardrop') === 0;
  }
  function fmtClock(sec) {
    var v = Math.max(0, Math.round(num(sec, 0)));
    var m = Math.floor(v / 60), s2 = v % 60;
    return m + ':' + (s2 < 10 ? '0' : '') + s2;
  }
  function selectedMarker() {
    if (!state) return null;
    for (var i = 0; i < (state.markers || []).length; i++) {
      if (state.markers[i].id === selectedMarkerId) return state.markers[i];
    }
    return null;
  }
  function selectedTerr() {
    if (!state) return null;
    for (var i = 0; i < (state.customTerrain || []).length; i++) {
      if (state.customTerrain[i].id === selectedTerrId) return state.customTerrain[i];
    }
    return null;
  }
  function snapshotLayout() {
    return JSON.parse(JSON.stringify({
      mapId: state.mapId, units: state.units, markers: state.markers,
      customTerrain: state.customTerrain, mapControls: state.mapControls,
      scenarioId: state.scenarioId, round: state.round, score: state.score,
    }));
  }
  function loadLayout(snap) {
    var merged = JSON.parse(JSON.stringify(state));
    for (var k in snap) merged[k] = JSON.parse(JSON.stringify(snap[k]));
    merged.version = 1;
    state = normalizeState(merged);
    selectedMarkerId = null; selectedTerrId = null; measureA = null; terrCorner = null;
  }
  function statesPanelBody() {
    var groups = [['neg', 'Wounds & Negative Effects'], ['pos', 'Positive States'], ['mark', 'Markers (Deployment)']];
    var html = '<div style="color:#94a3b8;font-size:12px;margin:6px 0">State tokens placed next to the trooper (N5 States module). ' +
      'Toggle them from the token tray on the selected unit. The States Phase clears Stunned and Unloaded tokens.</div>';
    groups.forEach(function (g) {
      html += '<div style="font-weight:700;color:#e2e8f0;margin-top:8px">' + g[1] + '</div>';
      TOKEN_DEFS.filter(function (d) { return d.grp === g[0]; }).forEach(function (d) {
        var note = stateNote(d.id) || d.note || '';
        html += '<div style="font-size:13px;color:#cbd5e1;padding:3px 0;border-bottom:1px solid #1e293b">' +
          '<strong>' + esc(d.label) + '</strong>' + (d.phase ? ' <span style="color:#facc15">[cleared in States Phase]</span>' : '') +
          (note ? ' — <span style="color:#94a3b8">' + esc(note) + '</span>' : '') + '</div>';
      });
    });
    return html;
  }
  function tokensHtml(sel) {
    var groups = [['neg', 'Negative'], ['pos', 'Positive'], ['mark', 'Markers']];
    var out = '<br><span style="color:#94a3b8;font-size:12px">State tokens (TTS token bags):</span>';
    groups.forEach(function (g) {
      out += '<div style="margin-top:2px"><span style="color:#64748b;font-size:11px">' + g[1] + ':</span> ' +
        TOKEN_DEFS.filter(function (d) { return d.grp === g[0]; }).map(function (d) {
          var on = hasToken(sel, d.id);
          return '<button type="button" data-action="token:' + d.id + '" title="' + esc(stateNote(d.id) || d.note) +
            '" style="margin:1px;border:1px solid ' + (on ? '#facc15' : '#475569') + ';border-radius:9999px;padding:1px 7px;font-size:11px;' +
            (on ? 'background:#713f12;color:#fff;font-weight:700' : 'background:#1e293b;color:#cbd5e1') + '">' +
            esc(d.label) + (on ? ' ✓' : '') + '</button>';
        }).join('') + '</div>';
    });
    return out;
  }
  function clockCmdHtml() {
    var ck = state.clock || { p1: 1200, p2: 1200, running: 0 };
    var ct = state.commandTokens || { '1': 1, '2': 1 };
    var runLabel = ck.running ? 'Pause clocks' : 'Run active clock';
    return '<div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:12px;color:#94a3b8;' +
      'border-top:1px solid #334155;padding-top:6px">' +
      '<span>⏱ P1 <strong id="n5-clock-1" style="color:#e2e8f0">' + fmtClock(ck.p1) + '</strong></span>' +
      '<span>P2 <strong id="n5-clock-2" style="color:#e2e8f0">' + fmtClock(ck.p2) + '</strong></span>' +
      '<button type="button" data-action="clock-run" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer">' + runLabel + '</button>' +
      '<button type="button" data-action="clock-add:1:300" title="+5 minutes P1" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer">P1 +5m</button>' +
      '<button type="button" data-action="clock-add:2:300" title="+5 minutes P2" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer">P2 +5m</button>' +
      '<button type="button" data-action="clock-reset" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer">Reset 20m</button>' +
      '<span style="margin-left:8px">Command tokens — P1 <strong style="color:#e2e8f0">' + ct['1'] + '</strong> · P2 <strong style="color:#e2e8f0">' + ct['2'] + '</strong></span>' +
      '<button type="button" data-action="cmd-dec" title="Spend a Command Token (active player)" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer">−</button>' +
      '<button type="button" data-action="cmd-inc" title="Gain a Command Token (active player)" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer">+</button>' +
      '<span style="color:#64748b">(± applies to active player)</span></div>';
  }
  function ensureClockTimer() {
    if (clockTimer || !state) return;
    clockTimer = setInterval(function () {
      if (!state || !state.clock || !state.clock.running) return;
      var key = state.clock.running === 2 ? 'p2' : 'p1';
      if (state.clock[key] > 0) state.clock[key] -= 1;
      var el = document.getElementById(key === 'p1' ? 'n5-clock-1' : 'n5-clock-2');
      if (el) el.textContent = fmtClock(state.clock[key]);
      if (state.clock[key] <= 0) {
        var side = state.clock.running;
        state.clock.running = 0;
        commit('Player ' + side + ' clock ran out.');
      }
    }, 1000);
  }
  function rollD20(n) {
    var faces = [];
    for (var i = 0; i < n; i++) faces.push(1 + Math.floor(Math.random() * 20));
    state.lastD20 = faces;
    var best = Math.min.apply(null, faces);
    commit('Rolled D20 ×' + n + ': ' + faces.join(', ') + ' (lowest ' + best + ').');
  }
  function markerInitials(label) {
    return String(label || '?').split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase();
  }
  function markersHtml(bw, bh) {
    var out = '';
    (state.markers || []).forEach(function (mk) {
      var d = markerDef(mk.kind);
      var isSel = mk.id === selectedMarkerId;
      var outline = isSel ? 'outline:3px solid #facc15;' : '';
      var mkMasked = markerLabelHidden(mk);
      var title = mkMasked ? 'Unknown marker (Player ' + mk.owner + ')' :
        d.label + ' at (' + mk.x + ', ' + mk.y + ')' +
        (mk.owner ? ' · Player ' + mk.owner : ' · unclaimed') +
        ((d.hidden || d.mine) && !mk.revealed ? ' · hidden' : '');
      if (isTemplateKind(mk.kind)) {
        var inside = unitsInTemplate(mk, state.units).map(function (u) { return u.name; });
        title += inside.length ? ' · covers: ' + inside.join(', ') : ' · covers: nobody';
      }
      if (mk.kind.indexOf('template-circle') === 0) {
        var r = num(mk.r, 0.5);
        out += '<div data-marker="' + esc(mk.id) + '" title="' + esc(title) + '" style="position:absolute;' +
          'left:' + ((mk.x - r) / bw * 100) + '%;top:' + ((mk.y - r) / bh * 100) + '%;' +
          'width:' + (2 * r / bw * 100) + '%;height:' + (2 * r / bh * 100) + '%;border-radius:50%;' +
          'border:2px dashed ' + d.color + ';background:rgba(249,115,22,.16);cursor:pointer;' +
          outline + 'pointer-events:auto"></div>';
      } else if (mk.kind.indexOf('teardrop') === 0) {
        out += '<div data-marker="' + esc(mk.id) + '" title="' + esc(title) + '" style="position:absolute;' +
          'left:' + (mk.x / bw * 100) + '%;top:' + (mk.y / bh * 100) + '%;width:' + (num(mk.len, 3.2) / bw * 100) +
          '%;height:' + (2 * num(mk.r, 0.9) / bh * 100) + '%;background:rgba(234,179,8,.28);' +
          'border:1px dashed #eab308;clip-path:polygon(0 50%,55% 8%,100% 22%,100% 78%,55% 92%);' +
          'transform-origin:0 50%;transform:translateY(-50%) rotate(' + num(mk.angle, 90) + 'deg);cursor:pointer;' +
          outline + 'pointer-events:auto"></div>';
      } else {
        var hiddenNow = mkMasked;
        var bgc = hiddenNow ? '#475569' : (mk.owner === 2 ? '#b91c1c' : mk.owner === 1 ? '#1d4ed8' : '#334155');
        out += '<button type="button" data-marker="' + esc(mk.id) + '" title="' + esc(title) + '" style="position:absolute;' +
          'left:' + (mk.x / bw * 100) + '%;top:' + (mk.y / bh * 100) + '%;width:5.2%;aspect-ratio:1;' +
          'transform:translate(-50%,-50%) rotate(45deg);background:' + bgc + ';border:2px solid ' + d.color +
          ';color:#fff;font-size:10px;font-weight:700;cursor:pointer;' + outline + '">' +
          '<span style="display:block;transform:rotate(-45deg)">' + (hiddenNow ? '?' : esc(markerInitials(d.label))) + '</span></button>';
      }
    });
    return out;
  }
  function customTerrainHtml(bw, bh) {
    var out = '';
    (state.customTerrain || []).forEach(function (t) {
      var isSel = t.id === selectedTerrId;
      out += '<div data-terrain="' + esc(t.id) + '" title="' + esc(t.kind) + ' ' + t.w + '×' + t.h +
        '″ h' + t.height + '″" style="position:absolute;left:' + ((t.x - t.w / 2) / bw * 100) +
        '%;top:' + ((t.y - t.h / 2) / bh * 100) + '%;width:' + (t.w / bw * 100) + '%;height:' +
        (t.h / bh * 100) + '%;background:' + terrainColor(t.kind) + ';border:' +
        (isSel ? '3px solid #facc15' : '2px dashed rgba(255,255,255,.8)') + ';cursor:pointer"></div>';
    });
    return out;
  }
  function measureHtml(bw, bh) {
    var m = state.measure;
    var out = '';
    var a = m ? { x: m.x1, y: m.y1 } : measureA;
    if (!a) return '';
    var btxt = '';
    if (m) {
      out += '<svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none" viewBox="0 0 ' +
        bw + ' ' + bh + '" preserveAspectRatio="none">' +
        '<line x1="' + m.x1 + '" y1="' + m.y1 + '" x2="' + m.x2 + '" y2="' + m.y2 +
        '" stroke="#facc15" stroke-width="0.25" stroke-dasharray="0.8 0.4"/>' +
        '<circle cx="' + m.x1 + '" cy="' + m.y1 + '" r="0.45" fill="#facc15"/>' +
        '<circle cx="' + m.x2 + '" cy="' + m.y2 + '" r="0.45" fill="#facc15"/></svg>';
      out += '<div style="position:absolute;left:' + (((m.x1 + m.x2) / 2) / bw * 100) +
        '%;top:' + (((m.y1 + m.y2) / 2) / bh * 100) + '%;transform:translate(-50%,-140%);background:#713f12;' +
        'color:#fff;font-size:12px;font-weight:700;border-radius:6px;padding:1px 7px;pointer-events:none">' +
        r1(measureDist({ x: m.x1, y: m.y1 }, { x: m.x2, y: m.y2 })) + '″</div>';
      btxt = '';
    } else {
      out += '<div style="position:absolute;left:' + (a.x / bw * 100) + '%;top:' + (a.y / bh * 100) +
        '%;width:10px;height:10px;border-radius:50%;background:#facc15;transform:translate(-50%,-50%);pointer-events:none"></div>';
    }
    return out + btxt;
  }
  function toolsHtml() {
    function tbtn(t, label) {
      return '<button type="button" data-action="tool:' + t + '" style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;' +
        (tool === t ? 'background:#155e75;color:#fff;font-weight:700' : 'background:#1e293b;color:#cbd5e1') + '">' + label + '</button>';
    }
    var placeOpts = options(MARKER_DEFS, function (d) { return d.kind; }, function (d) { return d.label; }, 'objective');
    var terrOpts = options(
      [{ k: 'building', l: 'Building (h4″)' }, { k: 'cover', l: 'Cover (h2.5″)' }, { k: 'wall', l: 'Wall (h4″)' }],
      function (d) { return d.k; }, function (d) { return d.l; }, 'building');
    var hint = '';
    if (tool === 'measure') hint = 'Measure: click two points on the board.';
    else if (tool === 'place') hint = 'Place: click the board to drop the selected piece (in 2D view).';
    else if (tool === 'terrain') hint = 'Terrain: click two opposite corners of the piece.';
    var out = '<div style="background:rgba(2,6,23,.85);border:1px solid #334155;border-radius:8px;padding:8px 12px;margin:6px 0;font-size:13px;color:#cbd5e1">' +
      '<strong style="color:#e2e8f0">Tools</strong> ' + tbtn('move', 'Move') + ' ' + tbtn('measure', 'Measure') + ' ' +
      '<select id="n5-place-kind" title="Piece to place">' + placeOpts + '</select> ' + tbtn('place', 'Place ▸') + ' ' +
      '<select id="n5-terr-kind" title="Terrain piece kind">' + terrOpts + '</select> ' + tbtn('terrain', 'Terrain ▸') + ' ' +
      '<button type="button" data-action="states-phase" title="Clear Stunned/Unloaded tokens on all troopers" style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;background:#1e293b;color:#cbd5e1">States Phase</button>' +
      (hint ? '<div style="color:#facc15;font-size:12px;margin-top:4px">' + esc(hint) + '</div>' : '');
    var mk = selectedMarker();
    if (mk) {
      var md = markerDef(mk.kind);
      var insideTxt = '';
      if (isTemplateKind(mk.kind)) {
        var inside = unitsInTemplate(mk, state.units);
        insideTxt = ' Covers: ' + (inside.length
          ? inside.map(function (u) { return esc(u.name) + ' (P' + u.side + ')'; }).join(', ')
          : 'nobody') + '.';
      }
      out += '<div style="margin-top:6px;border-top:1px solid #334155;padding-top:6px">' +
        '<strong style="color:#facc15">' + esc(md.label) + '</strong> at (' + mk.x + ', ' + mk.y + ')' + insideTxt + '<br>' +
        'Owner: <strong>' + (mk.owner ? 'Player ' + mk.owner : 'unclaimed') + '</strong> ' +
        '<button type="button" data-action="marker-claim:1">Claim P1</button> ' +
        '<button type="button" data-action="marker-claim:2">Claim P2</button> ' +
        '<button type="button" data-action="marker-claim:0">Unclaim</button> ' +
        ((md.hidden || md.mine) ? '<button type="button" data-action="marker-reveal">' + (mk.revealed ? 'Hide again' : 'Reveal') + '</button> ' : '') +
        (md.objective || mk.owner ? '<button type="button" data-action="marker-op" title="Award 1 Objective Point to the owner">+1 OP to owner</button> ' : '') +
        (mk.kind.indexOf('teardrop') === 0
          ? '<button type="button" data-action="marker-rot:-45">⟲ 45°</button> <button type="button" data-action="marker-rot:45">⟳ 45°</button> ' : '') +
        '<button type="button" data-action="marker-remove" style="color:#fca5a5">Remove piece</button></div>';
    }
    var terr = selectedTerr();
    if (terr) {
      out += '<div style="margin-top:6px;border-top:1px solid #334155;padding-top:6px">' +
        '<strong style="color:#facc15">' + esc(terr.kind) + '</strong> ' + terr.w + '×' + terr.h + '″ at (' + terr.x + ', ' + terr.y + ') · height ' +
        terr.height + '″ ' +
        '<button type="button" data-action="terr-h:-1">Height −</button> ' +
        '<button type="button" data-action="terr-h:1">Height +</button> ' +
        '<button type="button" data-action="terr-remove" style="color:#fca5a5">Remove terrain</button>' +
        ' <span style="color:#64748b;font-size:11px">(feeds LoF / movement checks)</span></div>';
    }
    return out + '</div>';
  }
  function mapSaverHtml() {
    var slots = Object.keys(state.saves || {});
    var btns = slots.map(function (name) {
      var enc = encodeURIComponent(name);
      return '<button type="button" data-action="mapload:' + enc + '" title="Load saved layout" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer;margin:1px">⤓ ' +
        esc(name) + '</button><button type="button" data-action="mapclear:' + enc + '" title="Delete saved layout" style="border:1px solid #475569;border-radius:6px;padding:2px 8px;cursor:pointer;margin:1px;color:#fca5a5">×</button>';
    }).join('');
    return '<span style="color:#94a3b8;font-size:12px">Map Saver:</span> ' +
      '<input id="n5-mapsave-name" placeholder="Layout name" style="width:130px"> ' +
      '<button type="button" data-action="mapsaver-save" style="border:1px solid #475569;border-radius:6px;padding:2px 10px;cursor:pointer">Save layout</button> ' +
      btns + ' ';
  }
  function boardToolClick(toX, toY) {
    if (tool === 'measure') {
      if (!measureA) { measureA = { x: toX, y: toY }; render(); return; }
      state.measure = { x1: measureA.x, y1: measureA.y, x2: toX, y2: toY };
      var d = measureDist(measureA, { x: toX, y: toY });
      measureA = null;
      commit('Measured ' + r1(d) + '″.');
      return;
    }
    if (tool === 'place') {
      var selEl = document.getElementById('n5-place-kind');
      var kind = selEl ? String(selEl.value || 'objective') : 'objective';
      var def = markerDef(kind);
      var sel = selectedUnit();
      var mk = {
        id: nextMarkerId(), kind: kind, label: def.label, x: toX, y: toY,
        r: num(def.r, 0), len: num(def.len, 0),
        angle: sel ? num(sel.facing, 90) : 90,
        owner: (def.mine || isTemplateKind(kind)) ? state.activeSide : 0,
        revealed: false,
      };
      state.markers.push(mk);
      selectedMarkerId = mk.id; selectedTerrId = null;
      tool = 'move';
      commit('Placed ' + def.label + ' at (' + toX + ', ' + toY + ')' +
        (isTemplateKind(kind)
          ? ' — covers ' + unitsInTemplate(mk, state.units).map(function (u) { return u.name; }).join(', ') + '.'
          : '.'));
      return;
    }
    if (tool === 'terrain') {
      if (!terrCorner) { terrCorner = { x: toX, y: toY }; render(); return; }
      var kEl = document.getElementById('n5-terr-kind');
      var tkind = kEl ? String(kEl.value || 'building') : 'building';
      var heights = { building: 4, cover: 2.5, wall: 4 };
      var t = {
        id: nextMarkerId(), kind: tkind,
        x: r1((terrCorner.x + toX) / 2), y: r1((terrCorner.y + toY) / 2),
        w: r1(Math.max(0.5, Math.abs(toX - terrCorner.x))),
        h: r1(Math.max(0.5, Math.abs(toY - terrCorner.y))),
        height: heights[tkind] || 4,
      };
      terrCorner = null;
      state.customTerrain.push(t);
      selectedTerrId = t.id; selectedMarkerId = null;
      tool = 'move';
      commit('Terrain ' + tkind + ' ' + t.w + '×' + t.h + '″ (h' + t.height + '″) placed at (' + t.x + ', ' + t.y + ').');
      return;
    }
    if (state.selectedId) tryMoveSelected(toX, toY);
  }


  // ---- Fog of War: identity masking by viewpoint ----
  // Infinity's information fog is about marker identity (CAMO, Hidden
  // Deployment, Impersonation, Holoecho, Decoy): the marker's position
  // is public, its owner/profile is not. fogView picks whose eyes we
  // render through: 'ref' sees everything, '1'/'2' see as that player
  // (hotseat honour system — pass the device between turns).
  function identityHiddenFor(viewpoint, ownerSide, hidden) {
    if (!hidden || viewpoint === 'ref' || viewpoint == null) return false;
    var vp = Number(viewpoint);
    if (!isFinite(vp) || !ownerSide) return false;
    return vp !== Number(ownerSide);
  }
  function unitIsHidden(u) {
    if (!u) return false;
    if (u.states && u.states.camo) return true;
    var drop = ['hidden-deployment', 'holomask', 'holoecho', 'decoy', 'impersonation'];
    return (u.tokens || []).some(function (t) { return drop.indexOf(t) >= 0; });
  }
  function unitIdentityHidden(u) {
    return !!u && identityHiddenFor(fogView, u.side, unitIsHidden(u));
  }
  function markerLabelHidden(mk) {
    if (!mk) return false;
    var d = markerDef(mk.kind);
    return identityHiddenFor(fogView, mk.owner, !mk.revealed && !!(d.hidden || d.mine));
  }
  function displayNameFor(u) {
    return unitIdentityHidden(u) ? 'the unidentified marker' : (u ? u.name : '?');
  }
  function setFogView(v) {
    fogView = (v === '1' || v === '2' || v === 1 || v === 2) ? String(v) : 'ref';
  }
  function getFogView() { return fogView; }
  function revealGuestUnit(u) {
    if (!u) return false;
    var changed = false;
    if (u.states && u.states.camo) { u.states.camo = false; changed = true; }
    var drop = ['hidden-deployment', 'holomask', 'holoecho', 'decoy', 'impersonation'];
    if (Array.isArray(u.tokens)) {
      var before = u.tokens.length;
      u.tokens = u.tokens.filter(function (t) { return drop.indexOf(t) < 0; });
      if (u.tokens.length !== before) changed = true;
    }
    return changed;
  }
  function hasInfiltration(u) {
    if (!u) return false;
    if (u.infiltration || (u.traits && u.traits.infiltration)) return true;
    return (u.officialAbilities || []).some(function (a) { return /infiltration/i.test(String(a)); });
  }
  function hasImpersonation(u) {
    if (!u) return false;
    if (u.impersonation || (u.traits && u.traits.impersonation)) return true;
    if (hasToken(u, 'impersonation')) return true;
    if ((u.effects || []).indexOf('imp2') >= 0) return true;
    return (u.officialAbilities || []).some(function (a) { return /impersonation/i.test(String(a)); });
  }
  function doDiscover() {
    var sel = selectedUnit();
    var tgtEl = document.getElementById('n5-attack-target');
    var target = tgtEl ? guestById(tgtEl.value) : null;
    var A = rulesAdapter();
    if (!sel || !target) { commit('Select a Discoverer and a target first.'); return; }
    if (!A || !A.discover) { commit('Rules engine Discover unavailable: adjudicate manually (WIP roll vs the marker).'); return; }
    if (sel.side !== state.activeSide) {
      commit(sel.name + ' cannot Discover: Player ' + state.activeSide + ' is the active side.'); return;
    }
    if (!(sel.orders > 0)) { commit(sel.name + ' needs an order to Discover: use + Orders first.'); return; }
    var turnKeyStr = 'R' + state.round + ':P' + state.activeSide;
    if (target.noDiscoverTurn === turnKeyStr && unitIsHidden(target)) {
      commit(sel.name + ' already failed to Discover that marker this turn (one attempt per marker per turn).'); return;
    }
    var out;
    try {
      out = A.discover(sel, target, state.units, allTerrain(), turnKeyStr, getWeapons(), Math.random);
    } catch (e) {
      commit('Discover engine error: ' + e.message);
      return;
    }
    if (!out.ok) { commit(sel.name + ' cannot Discover ' + displayNameFor(target) + ': ' + out.reason + '.'); return; }
    spendOrder(sel);
    var bd = 'SV ' + out.sv + ' (die ' + out.die + ')' +
      (out.automatic ? ' — automatic (MSV3)' : '') +
      (out.mods && out.mods.length
        ? ' [' + out.mods.filter(function (m) { return m[1]; }).map(function (m) { return m[0] + ' ' + fmtMod(m[1]); }).join(', ') + ']'
        : '');
    if (out.success) {
      if (out.initialLayer === 1 && !out.biometric && !out.holo) {
        target.effects = Array.isArray(target.effects) ? target.effects : [];
        if (target.effects.indexOf('imp2') < 0) target.effects.push('imp2');
        commit(sel.name + ' Discovers ' + target.name + ': ' + bd + ' — revealed as IMP-2 (still disguised; needs Biometric Visor or a second Discover).');
      } else {
        revealGuestUnit(target);
        commit(sel.name + ' Discovers ' + target.name + ': ' + bd + ' — the marker is revealed as the real trooper.');
      }
    } else {
      target.noDiscoverTurn = turnKeyStr;
      commit(sel.name + ' fails to Discover ' + displayNameFor(target) + ': ' + bd +
        '. One Discover attempt per marker per turn.');
    }
  }


  // ---- 1v1 net protocol: seats, relay, snapshot sync ----
  function netPeerId() {
    try {
      var existing = sessionStorage.getItem('n5-peer-id');
      if (existing) return existing;
      var fresh = 'p' + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem('n5-peer-id', fresh);
      return fresh;
    } catch (e) {
      return 'p' + Math.random().toString(36).slice(2, 10);
    }
  }
  function getLocalSide() { return net.localSide; }
  function trySetFogView(v) {
    if (net.localSide) { fogView = String(net.localSide); return false; }
    fogView = (v === '1' || v === '2') ? v : 'ref';
    return true;
  }
  function setLocalSide(side, silent) {
    var sd = (side === 1 || side === 2) ? side : 0;
    net.localSide = sd;
    fogView = sd ? String(sd) : 'ref';
    try { sessionStorage.setItem('n5-local-side', String(sd)); } catch (e) { /* opaque origin */ }
    if (port) request('store', { key: 'n5-local-side', value: String(sd) }).catch(function () {});
    if (!silent && state) {
      addLog(sd ? ('You are Player ' + sd + ' — viewpoint locked to your seat (fog of war).')
                : 'Hotseat/referee mode: viewpoint unlocked.');
    }
  }
  function chunkString(str, size) {
    var out = [];
    var step = Math.max(1024, Math.round(num(size, 30000)));
    for (var i = 0; i < str.length; i += step) out.push(str.slice(i, i + step));
    if (!out.length) out.push('');
    return out;
  }
  function buildSnapPackets(stateObj, origin, rev) {
    var copy = JSON.parse(JSON.stringify(stateObj || {}));
    delete copy.clock;   // clocks are per-device aids
    delete copy.saves;   // Map Saver slots are per-device
    var json = JSON.stringify({ rev: rev, state: copy });
    return chunkString(json, 30000).map(function (d, i, arr) {
      return { v: 1, origin: origin, rev: rev, part: i, parts: arr.length, data: d };
    });
  }
  function assembleSnapData(got, total) {
    var parts = [];
    for (var i = 0; i < total; i++) {
      if (!got || typeof got[i] !== 'string') return null;
      parts.push(got[i]);
    }
    return parts.join('');
  }
  function relayWrite(packet, viaRequest) {
    if (!port) return viaRequest ? Promise.resolve(false) : false;
    if (viaRequest) {
      return request('relay', { packet: packet })
        .then(function (v) { return v !== false; })
        .catch(function () { return false; });
    }
    try { port.postMessage({ kind: 'send', op: 'relay', packet: packet }); return true; }
    catch (e) { return false; }
  }
  function relaySend(topic, payload) { return relayWrite(['send', topic, payload], false); }
  function sendHello(extra) {
    var p = { v: 1, origin: net.peerId, side: net.localSide, ts: Date.now() };
    if (extra) for (var k in extra) p[k] = extra[k];
    relaySend('n5hello', p);
  }
  function broadcastSnapshot() {
    if (!net.relayOpen || !state || net.applying || !net.peerId) return;
    var rev = Date.now();
    net.lastRevByOrigin[net.peerId] = rev;
    buildSnapPackets(state, net.peerId, rev).forEach(function (p) { relaySend('n5state', p); });
  }
  function scheduleNetBroadcast() {
    if (net.applying || !net.relayOpen) return;
    clearTimeout(netBcTimer);
    netBcTimer = setTimeout(function () { broadcastSnapshot(); }, 300);
  }
  function subscribeNet() {
    ['n5state', 'n5hello'].forEach(function (t) {
      net.subs[t] = true;
      relayWrite(['sub', t], true);
    });
    sendHello();
    if (net.role === 'guest' && !net.gotSnapshot && !net.helloTimer) {
      net.helloTimer = setInterval(function () {
        if (net.gotSnapshot) { clearInterval(net.helloTimer); net.helloTimer = null; return; }
        sendHello({ need: true });
      }, 4000);
    }
  }
  function onHello(p) {
    if (!p || p.origin === net.peerId) return;
    var firstPeer = !net.peer;
    net.peer = { origin: p.origin, side: p.side || 0, ts: p.ts || 0 };
    net.peerConflict = !!(net.localSide && p.side === net.localSide);
    if (net.role === 'host' && !net.hostSentInitial) {
      net.hostSentInitial = true;
      broadcastSnapshot();
    }
    if (net.role === 'guest' && !net.gotSnapshot) {
      sendHello({ need: true });
    }
    if (firstPeer && state) addLog('Opponent connected (Player ' + (p.side || '?') + ').');
    render();
  }
  function applyRemoteSnapshot(origin, rev, remoteState) {
    if (net.applying || !state || !remoteState || typeof remoteState !== 'object') return false;
    var last = net.lastRevByOrigin[origin];
    if (last != null && rev <= last) return false;
    net.lastRevByOrigin[origin] = rev;
    var merged = JSON.parse(JSON.stringify(state));
    for (var k in remoteState) merged[k] = JSON.parse(JSON.stringify(remoteState[k]));
    merged.clock = state.clock;   // clocks stay per-device
    merged.saves = state.saves;   // Map Saver slots stay per-device
    net.applying = true;
    try {
      state = normalizeState(merged);
      net.gotSnapshot = true;
      if (net.helloTimer) { clearInterval(net.helloTimer); net.helloTimer = null; }
      render();
      persist(); // broadcast suppressed while applying
    } finally {
      net.applying = false;
    }
    return true;
  }
  function onSnapPacket(p) {
    if (!p || p.origin === net.peerId || typeof p.data !== 'string') return;
    var total = Math.round(num(p.parts, 0));
    if (total < 1 || total > 200) return;
    var key = String(p.origin) + ':' + p.rev;
    var buf = net.incoming[key] || { total: total, got: {} };
    buf.got[Math.round(num(p.part, -1))] = p.data;
    net.incoming[key] = buf;
    var joined = assembleSnapData(buf.got, buf.total);
    if (joined == null) return;
    delete net.incoming[key];
    try {
      var parsed = JSON.parse(joined);
      applyRemoteSnapshot(p.origin, num(parsed.rev, p.rev), parsed.state);
    } catch (e) { /* corrupted chunk set: drop */ }
  }
  function netReceivePacket(packet) {
    if (!Array.isArray(packet) || packet[0] !== 'send') return;
    var topic = packet[1], payload = packet[2];
    if (net.relayOpen && !net.subs[topic]) return;
    if (topic === 'n5hello') onHello(payload);
    else if (topic === 'n5state') onSnapPacket(payload);
  }
  function handleRelayEvent(m) {
    if (m.packet) { netReceivePacket(m.packet); return; }
    if (m.state === 'open') {
      net.relayOpen = true; net.relayError = '';
      subscribeNet();
      if (state) addLog('1v1 relay connected.');
    } else if (m.state === 'closed') {
      net.relayOpen = false;
      if (state) addLog('1v1 relay closed.');
    }
    if (m.rejected) net.relayError = 'the relay rejected a packet (too large?)';
    render();
  }
  function openNetRelay() {
    if (!port) { net.relayError = 'host port unavailable'; return Promise.resolve(false); }
    net.relayError = '';
    return request('online').catch(function () { return null; })
      .then(function (idn) { if (idn) net.identity = idn; return request('openRelay'); })
      .then(function (ok) { return !!ok; })
      .catch(function (e) {
        net.relayError = e.message;
        if (state) addLog('1v1 relay unavailable: ' + e.message + ' (in the real client this needs sign-in/room access; the dev harness simulates it).');
        render();
        return false;
      });
  }
  function stopInvitePoll() {
    if (net.pollTimer) { clearInterval(net.pollTimer); net.pollTimer = null; }
  }
  function startInvitePoll() {
    stopInvitePoll();
    net.pollTimer = setInterval(function () {
      if (!net.inviteId) { stopInvitePoll(); return; }
      request('pollInvite', { inviteId: net.inviteId }).then(function (ans) {
        if (ans && typeof ans === 'object') {
          net.answerPayload = ans;
          stopInvitePoll();
          if (state) addLog('Opponent joined as Player ' + (ans.side || 2) + '. Opening relay…');
          openNetRelay();
          render();
        }
      }).catch(function () { /* keep polling */ });
    }, 2500);
  }
  function doHostInvite() {
    if (!net.capable) { commit('Room network not offered by this host build.'); return; }
    net.role = 'host';
    setLocalSide(1, true);
    commit('Creating 1v1 invitation as Player 1…');
    request('invite', { info: { side: 2, by: net.peerId, v: 1 } }).then(function (res) {
      net.inviteId = res && res.id;
      net.inviteUrl = (res && res.url) || '';
      addLog(net.inviteUrl ? 'Invitation ready — send the link to Player 2.' : 'Invitation created (no URL returned).');
      startInvitePoll();
      render();
    }).catch(function (e) {
      net.relayError = e.message;
      addLog('Invite failed: ' + e.message + ' (the real client needs sign-in/room access).');
      render();
    });
  }
  function initNet(data) {
    net.capable = !!(data && data.capabilities && (data.capabilities.rooms || data.capabilities.rtc));
    net.identity = (data && data.identity) || null;
    net.peerId = netPeerId();
    var inv = data && data.invitation;
    if (inv && inv.info) {
      net.role = 'guest';
      net.inviteId = inv.id;
      var side = inv.info.side === 1 ? 1 : 2;
      setLocalSide(side, true);
      addLog('Joining 1v1 game as Player ' + side + ' (host invitation)…');
      request('answerInvite', { inviteId: inv.id, code: { side: side, peer: net.peerId, v: 1 } })
        .then(function () { return request('claimInvite', { inviteId: inv.id }); })
        .then(function () { return openNetRelay(); })
        .catch(function (e) {
          net.relayError = e.message;
          addLog('Join failed: ' + e.message);
          render();
        });
      return;
    }
    var savedSide = 0;
    try { savedSide = parseInt(sessionStorage.getItem('n5-local-side') || '0', 10) || 0; }
    catch (e) { savedSide = 0; }
    if (!savedSide && data && data.saved && data.saved['n5-local-side'] != null) {
      savedSide = parseInt(data.saved['n5-local-side'], 10) || 0;
    }
    if (savedSide === 1 || savedSide === 2) setLocalSide(savedSide, true);
  }
  function netState() {
    return {
      capable: net.capable, role: net.role, localSide: net.localSide,
      peerId: net.peerId, relayOpen: net.relayOpen, peer: net.peer,
      inviteUrl: net.inviteUrl, peerConflict: net.peerConflict,
      lastRevByOrigin: JSON.parse(JSON.stringify(net.lastRevByOrigin)),
    };
  }
  function duelHtml() {
    function sideBtn(n, label) {
      return '<button type="button" data-action="side:' + n + '" style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;' +
        (net.localSide === n ? 'background:#155e75;color:#fff;font-weight:700' : 'background:#1e293b;color:#cbd5e1') + '">' + label + '</button>';
    }
    function netBtn(action, label) {
      return '<button type="button" data-action="' + action + '"' + (net.capable ? '' : ' disabled') +
        ' style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;background:#1e293b;color:#cbd5e1">' + label + '</button>';
    }
    var status;
    if (!net.capable) status = 'Room network not offered by this host build — local hotseat play with the Referee viewpoint.';
    else if (net.relayOpen) status = 'Relay open.' + (net.peer ? ' Opponent connected as Player ' + (net.peer.side || '?') + '.' : ' Waiting for opponent…');
    else if (net.inviteUrl) status = 'Invitation created — waiting for your opponent to join…';
    else status = 'Not connected. Host a game (you get a join link), or join via an invite link.';
    if (net.relayError) status += ' Last relay error: ' + net.relayError;
    var out = '<div style="background:rgba(2,6,23,.85);border:1px solid #334155;border-radius:8px;padding:8px 12px;margin:6px 0;font-size:13px;color:#cbd5e1">' +
      '<strong style="color:#e2e8f0">1v1 room play</strong> ' +
      sideBtn(1, 'Play as P1') + ' ' + sideBtn(2, 'Play as P2') + ' ' + sideBtn(0, 'Hotseat / Referee') + ' ' +
      netBtn('net-host', 'Host game — P1 + invite link') + ' ' +
      netBtn('net-open', 'Open relay') + ' ' +
      netBtn('net-close', 'Close relay') +
      '<div style="color:#94a3b8;font-size:12px;margin-top:4px">' + esc(status) +
      (net.localSide ? ' Your viewpoint is locked to the P' + net.localSide + ' view (fog of war on).' : '') + '</div>';
    if (net.inviteUrl) {
      out += '<div style="margin-top:4px"><span style="color:#94a3b8;font-size:12px">Send this join link to your opponent (they open it in Ironfield):</span><br>' +
        '<input readonly value="' + esc(net.inviteUrl) + '" style="width:88%;background:#0f172a;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:4px 8px" onclick="this.select()"> ' +
        '<button type="button" data-action="net-cancel" style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;background:#1e293b;color:#fca5a5">Cancel invite</button></div>';
    }
    if (net.peerConflict) {
      out += '<div style="color:#fca5a5;font-size:12px;margin-top:4px">Both players claim seat P' + net.localSide + ' — one of you switch seats above.</div>';
    }
    out += '<div style="color:#64748b;font-size:11px;margin-top:4px">Full-state snapshots sync over the room relay on every change; the host sends the opening state. Clocks and Map Saver slots stay per-device. Both players need the same signed build.</div></div>';
    return out;
  }

  function tableRowFor(table, die) {
    for (var i = 0; i < table.length; i++) {
      if (die >= table[i][0] && die <= table[i][1]) return table[i];
    }
    return null;
  }
  function mcDefaults() {
    return { dz: 'off', grid: false, midline: false, quadrants: false,
             terrain: true, bg: 'night' };
  }
  function bgHex(bg) {
    return bg === 'day' ? '#5b6d84' : bg === 'off' ? '#111827' : '#0d1526';
  }
  function bgClear(bg) {
    return bg === 'day' ? [0.36, 0.43, 0.52] : bg === 'off' ? [0.07, 0.09, 0.15] : [0.05, 0.08, 0.15];
  }
  function dzDepth(mc, bh) {
    if (!mc || mc.dz === 'off') return 0;
    var base = bh * 0.25;
    if (mc.dz === 'plus4') base += 4;
    else if (mc.dz === 'plus8') base += 8;
    return Math.min(base, bh * 0.45);
  }
  function hasTacAware(u) {
    var abs = (u && u.officialAbilities) || [];
    for (var i = 0; i < abs.length; i++) {
      if (/tactical awareness/i.test(String(abs[i]))) return true;
    }
    return false;
  }
  // Remaining orders of one side, bucketed screenshot-style:
  // Impetuous / TacAware / Regular / Irregular / LT, split by combat group.
  function orderBreakdown(units, side) {
    var byGroup = {};
    (units || []).forEach(function (u) {
      if (u.side !== side || u.states.dead) return;
      var g = u.combatGroup != null ? String(u.combatGroup) : '1';
      var row = byGroup[g] || { group: g, impetuous: 0, tacAware: 0, regular: 0, irregular: 0, lt: 0, total: 0 };
      var ord = Math.max(0, Math.round(num(u.orders, 0)));
      if (ord > 0) {
        if (u.lieutenant) row.lt += ord;
        else if (u.irregularTroop) row.irregular += ord;
        else if (u.impetuous) row.impetuous += ord;
        else row.regular += ord;
        row.total += ord;
        if (hasTacAware(u)) row.tacAware += 1;
      }
      byGroup[g] = row;
    });
    var groups = Object.keys(byGroup).map(function (k) { return byGroup[k]; })
      .sort(function (a, b) { return Number(a.group) - Number(b.group); });
    var total = { impetuous: 0, tacAware: 0, regular: 0, irregular: 0, lt: 0, total: 0 };
    groups.forEach(function (r) {
      total.impetuous += r.impetuous; total.tacAware += r.tacAware;
      total.regular += r.regular; total.irregular += r.irregular;
      total.lt += r.lt; total.total += r.total;
    });
    return { groups: groups, total: total };
  }

  function hudHtml() {
    var side = state.activeSide;
    var bd = orderBreakdown(state.units, side);
    var title = side === 2 ? 'RED TURN' : 'BLUE TURN';
    var color = side === 2 ? '#f87171' : '#60a5fa';
    var th = 'style="padding:2px 8px;text-align:right;color:#94a3b8;font-weight:400"';
    var td = 'style="padding:2px 8px;text-align:right"';
    var rows = bd.groups.map(function (r) {
      return '<tr><td style="padding:2px 8px;color:#cbd5e1">Group ' + esc(r.group) + '</td>' +
        '<td' + td + '>' + r.impetuous + '</td><td' + td + '>' + r.tacAware + '</td>' +
        '<td' + td + '>' + r.regular + '</td><td' + td + '>' + r.irregular + '</td>' +
        '<td' + td + '>' + r.lt + '</td></tr>';
    }).join('');
    if (!rows) rows = '<tr><td colspan="6" style="padding:2px 8px;color:#64748b">No troops yet</td></tr>';
    return '<div style="background:rgba(2,6,23,.85);border:1px solid #334155;border-radius:8px;padding:8px 10px;min-width:280px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
      '<strong style="color:' + color + '">' + title + '</strong>' +
      '<span style="color:#94a3b8;font-size:12px">Round ' + state.round + ' · ' +
      '<strong style="color:#e2e8f0">' + bd.total.total + ' orders left</strong></span>' +
      '<button type="button" data-action="end-turn" style="background:#1e3a5f;color:#dbeafe;border:1px solid #3b82f6;border-radius:6px;padding:2px 10px;cursor:pointer">End turn</button></div>' +
      '<table style="border-collapse:collapse;font-size:13px;margin-top:4px;width:100%">' +
      '<tr><th' + th + '></th><th' + th + '>Impetuous</th><th' + th + '>TacAware</th>' +
      '<th' + th + '>Regular</th><th' + th + '>Irregular</th><th' + th + '>LT</th></tr>' +
      rows +
      '<tr style="border-top:1px solid #334155"><td style="padding:2px 8px;color:#cbd5e1">Total</td>' +
      '<td' + td + '>' + bd.total.impetuous + '</td><td' + td + '>' + bd.total.tacAware + '</td>' +
      '<td' + td + '>' + bd.total.regular + '</td><td' + td + '>' + bd.total.irregular + '</td>' +
      '<td' + td + '>' + bd.total.lt + '</td></tr></table>' + clockCmdHtml() + '</div>';
  }

  function mapControlsHtml() {
    var mc = state.mapControls || mcDefaults();
    function segBtn(action, label, active) {
      return '<button type="button" data-action="' + action + '" style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;' +
        (active ? 'background:#155e75;color:#fff' : 'background:#1e293b;color:#cbd5e1') + '">' + label + '</button>';
    }
    function toggleRow(label, action, on) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;margin:3px 0">' +
        '<span style="color:#cbd5e1;font-size:13px">' + label + '</span>' +
        '<button type="button" data-action="' + action + '" style="border:1px solid #475569;border-radius:6px;padding:2px 12px;cursor:pointer;' +
        (on ? 'background:#155e75;color:#fff' : 'background:#1e293b;color:#94a3b8') + '">' + (on ? 'On' : 'Off') + '</button></div>';
    }
    return '<div style="background:rgba(2,6,23,.85);border:1px solid #334155;border-radius:8px;padding:8px 12px;min-width:250px">' +
      '<div style="font-weight:700;color:#e2e8f0;margin-bottom:4px">Map Controls</div>' +
      '<div style="display:flex;gap:6px;margin:4px 0">' +
      '<button type="button" data-action="ref-open:help" style="flex:1;background:#164e63;color:#fff;border:1px solid #0e7490;border-radius:6px;padding:4px;cursor:pointer">Mission &amp; Help</button>' +
      '<button type="button" data-action="turn180" style="flex:1;background:#164e63;color:#fff;border:1px solid #0e7490;border-radius:6px;padding:4px;cursor:pointer">Turn 180°</button></div>' +
      '<div style="color:#cbd5e1;font-size:13px;margin-top:6px">Deployment Zones</div>' +
      '<div style="display:flex;gap:4px;margin:3px 0;flex-wrap:wrap">' +
      segBtn('mc-dz:off', 'Off', mc.dz === 'off') +
      segBtn('mc-dz:normal', 'Normal', mc.dz === 'normal') +
      segBtn('mc-dz:plus4', '+4 in', mc.dz === 'plus4') +
      segBtn('mc-dz:plus8', '+8 in', mc.dz === 'plus8') + '</div>' +
      '<div style="font-size:11px;color:#94a3b8">DZ span: P1 top (blue) · P2 bottom (red) · Exclusion Zone: N/A</div>' +
      toggleRow('Grid', 'mc-t:grid', mc.grid) +
      toggleRow('Midline', 'mc-t:midline', mc.midline) +
      toggleRow('Quadrants', 'mc-t:quadrants', mc.quadrants) +
      toggleRow('Terrain', 'mc-t:terrain', mc.terrain) +
      '<div style="color:#cbd5e1;font-size:13px;margin-top:6px">Background</div>' +
      '<div style="display:flex;gap:4px;margin:3px 0">' +
      segBtn('mc-bg:day', 'Day', mc.bg === 'day') +
      segBtn('mc-bg:night', 'Night', mc.bg === 'night') +
      segBtn('mc-bg:off', 'Off', mc.bg === 'off') + '</div>' +
      '<div style="color:#cbd5e1;font-size:13px;margin-top:6px">Fog of War viewpoint</div>' +
      '<div style="display:flex;gap:4px;margin:3px 0;flex-wrap:wrap">' +
      segBtn('fogview:ref', 'Referee', fogView === 'ref') +
      segBtn('fogview:1', 'P1 view', fogView === '1') +
      segBtn('fogview:2', 'P2 view', fogView === '2') + '</div>' +
      '<div style="font-size:11px;color:#94a3b8">Enemy CAMO / hidden / impersonation identities render as ? markers. Hotseat honour system: pass the device between turns.</div>' +
      '<div style="color:#cbd5e1;font-size:13px;margin-top:6px">Reference Tables</div>' +
      '<div style="color:#cbd5e1;font-size:13px;margin-top:6px">Reference Tables</div>' +
      '<div style="display:flex;gap:4px;margin:3px 0">' +
      segBtn('ref-open:booty', 'Booty', false) +
      segBtn('ref-open:meta', 'Metachemistry', false) +
      segBtn('ref-open:speedball', 'Speedball', false) +
      segBtn('ref-open:states', 'States & Tokens', false) + '</div></div>';
  }

  function hexMenuHtml() {
    var mc = state.mapControls || mcDefaults();
    function hex(action, label, title) {
      return '<button type="button" data-action="' + action + '" title="' + esc(title) + '" style="width:86px;height:52px;margin:2px;cursor:pointer;' +
        'background:#0f172a;color:#e2e8f0;border:1px solid #facc15;font-size:11px;font-weight:700;' +
        'clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)">' + label + '</button>';
    }
    return '<div style="display:flex;justify-content:center;flex-wrap:wrap;margin:6px 0">' +
      hex('ref-open:help', 'HELP', 'How to play this table') +
      hex('hex-maps', 'MAPS', 'Jump to the map picker') +
      hex('view-models', 'MODELS', 'Model library & armies') +
      hex('ref-open:booty', 'REFERENCE', 'Booty / Metachemistry / Speedball') +
      hex('mc-t:terrain', mc.terrain ? 'TERRAIN ✓' : 'TERRAIN', 'Show/hide terrain') +
      '</div>';
  }

  function overlays2dHtml(bw, bh) {
    var mc = state.mapControls || mcDefaults();
    var out = '';
    var depth = dzDepth(mc, bh);
    if (depth > 0) {
      out += '<div style="position:absolute;left:0;top:0;width:100%;height:' + (depth / bh * 100) +
        '%;background:rgba(37,99,235,.25);border-bottom:2px dashed rgba(37,99,235,.9);pointer-events:none">' +
        '<span style="font-size:11px;font-weight:700;color:#bfdbfe;padding:2px 6px">P1 DZ ' + r1(depth) + '″</span></div>';
      out += '<div style="position:absolute;left:0;bottom:0;width:100%;height:' + (depth / bh * 100) +
        '%;background:rgba(220,38,38,.25);border-top:2px dashed rgba(220,38,38,.9);pointer-events:none">' +
        '<span style="font-size:11px;font-weight:700;color:#fecaca;padding:2px 6px">P2 DZ ' + r1(depth) + '″</span></div>';
    }
    if (mc.quadrants) {
      var quads = [['0', '0', 'NW'], ['50%', '0', 'NE'], ['0', '50%', 'SW'], ['50%', '50%', 'SE']];
      quads.forEach(function (q, i) {
        out += '<div style="position:absolute;left:' + q[0] + ';top:' + q[1] + ';width:50%;height:50%;' +
          'background:' + (i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.02)') + ';pointer-events:none">' +
          '<span style="font-size:11px;font-weight:700;color:rgba(226,232,240,.85);padding:2px 6px">' + q[2] + '</span></div>';
      });
    }
    if (mc.grid) {
      [25, 50, 75].forEach(function (p) {
        out += '<div style="position:absolute;left:' + p + '%;top:0;width:2px;height:100%;background:rgba(255,255,255,.4);pointer-events:none"></div>';
        out += '<div style="position:absolute;left:0;top:' + p + '%;width:100%;height:2px;background:rgba(255,255,255,.4);pointer-events:none"></div>';
      });
    }
    if (mc.midline) {
      out += '<div style="position:absolute;left:0;top:calc(50% - 1px);width:100%;height:3px;background:#facc15;pointer-events:none"></div>';
    }
    var selU = selectedUnit();
    if (selU && hasInfiltration(selU) && !selU.states.dead) {
      var baseDepth2 = Math.max(depth, bh * 0.25);
      var reach2 = hasImpersonation(selU) ? bh : bh / 2;
      var ext2 = Math.max(0, reach2 - baseDepth2);
      if (ext2 > 0) {
        var topPct = selU.side === 1 ? (baseDepth2 / bh * 100) : ((bh - reach2) / bh * 100);
        out += '<div style="position:absolute;left:0;top:' + topPct + '%;width:100%;height:' + (ext2 / bh * 100) +
          '%;background:rgba(168,85,247,.20);border-top:2px dashed #a855f7;border-bottom:2px dashed #a855f7;pointer-events:none">' +
          '<span style="font-size:11px;font-weight:700;color:#e9d5ff;padding:2px 6px">' +
          (hasImpersonation(selU) ? 'Impersonation attempt (WIP roll)' : 'Infiltration reach — to the midline (PH-3 roll)') +
          '</span></div>';
      }
    }
    return out;
  }

  function refPanelHtml() {
    if (!refPanel) return '';
    var tabs = [['booty', 'Booty'], ['meta', 'Metachemistry'], ['states', 'States & Tokens'], ['speedball', 'Speedball'], ['help', 'Help']];
    var tabHtml = tabs.map(function (t) {
      return '<button type="button" data-action="ref-open:' + t[0] + '" style="border:1px solid #475569;border-radius:6px;padding:3px 10px;cursor:pointer;' +
        (refPanel === t[0] ? 'background:#155e75;color:#fff' : 'background:#1e293b;color:#cbd5e1') + '">' + t[1] + '</button>';
    }).join(' ');
    var body = '';
    if (refPanel === 'booty' || refPanel === 'meta') {
      var table = refPanel === 'booty' ? BOOTY_TABLE : META_TABLE;
      var title = refPanel === 'booty' ? 'Booty Chart' : 'MetaChemistry Chart';
      var when = refPanel === 'booty'
        ? 'Roll once after placing the Booty trooper in Model form (Deployment). The item is added to their gear.'
        : 'Roll once immediately after placing the MetaChemistry trooper (Deployment). The MOD/Special Skill is added.';
      body = '<div style="color:#94a3b8;font-size:12px;margin:6px 0">' + when + '</div>' +
        '<button type="button" data-action="ref-roll" style="background:#7c2d12;color:#fff;border:1px solid #ea580c;border-radius:6px;padding:4px 14px;cursor:pointer">Roll D20</button> ' +
        (refRoll ? '<strong style="color:#facc15">Rolled ' + refRoll.die + ' — ' + esc(refRoll.label) + '</strong>' : '<span style="color:#64748b">No roll yet.</span>') +
        '<table style="border-collapse:collapse;font-size:13px;margin-top:8px;width:100%">' +
        table.map(function (r) {
          var hit = refRoll && refRoll.die >= r[0] && refRoll.die <= r[1];
          return '<tr style="' + (hit ? 'background:#713f12;color:#fff;font-weight:700' : 'color:#cbd5e1') + '">' +
            '<td style="padding:2px 8px;border-bottom:1px solid #1e293b;white-space:nowrap">' +
            (r[0] === r[1] ? r[0] : r[0] + '–' + r[1]) + '</td>' +
            '<td style="padding:2px 8px;border-bottom:1px solid #1e293b">' + esc(r[2]) + '</td></tr>';
        }).join('') + '</table>' +
        '<div style="color:#64748b;font-size:11px;margin-top:6px">' + title + ' · N5 V5.3 Official Rules</div>';
    } else if (refPanel === 'states') {
      body = statesPanelBody();
    } else if (refPanel === 'speedball') {
      body = '<div style="color:#94a3b8;font-size:12px;margin:6px 0">Advanced Tool (A18): spend 2 Speedball tokens between ' +
        'your Active Turns to drop 2 supply pods (first pod is a VitaPack). Pod lands on D20 ≤ 15, else scatter. ' +
        'Items can be picked up by walking over the pod. Full drop/pickup adjudication lives in the bundled rules engine.</div>' +
        SPEEDBALL_ITEMS.map(function (it) {
          return '<div style="font-size:13px;color:#cbd5e1;padding:3px 0;border-bottom:1px solid #1e293b"><strong>' +
            esc(it[0]) + '</strong> — ' + esc(it[1]) + '</div>';
        }).join('');
    } else {
      body = '<div style="font-size:13px;color:#cbd5e1;line-height:1.55;margin-top:8px">' +
        '<p><strong>Table:</strong> pick a map above; 2D view for measuring, 3D view for orbit/zoom. Click a token to select, click the board to move (rules-checked).</p>' +
        '<p><strong>Turns:</strong> the HUD (top right) tracks live orders by group and type. <em>End turn</em> passes to the other player; starting Player 1\'s turn begins a new round and refills orders.</p>' +
        '<p><strong>Shoot:</strong> select a unit, choose a target, press <em>Shoot (rules)</em> — declaration happens before any measuring, per the rules.</p>' +
        '<p><strong>Armies:</strong> paste an official Army code to import catalog-accurate troopers.</p>' +
        '<p><strong>Models:</strong> open the MODELS hex → link your local OBJ library and bind sculpts in Review models.</p>' +
        '<p><strong>Map Controls:</strong> deployment-zone overlays, grid/midline/quadrants, terrain visibility, Day/Night backdrop. They are visual aids only.</p>' +
        '<p><strong>Tools:</strong> Measure (click two points), Place pieces — templates, objectives, mines, HVTs, hidden markers (2D board; click a piece to claim/score/remove it), and free terrain rectangles that feed the rules checks. <strong>State tokens:</strong> toggle TTS-style tokens on the selected trooper; States Phase clears Stunned/Unloaded. <strong>Map Saver:</strong> store named layouts and reload them. <strong>Clock/command tokens:</strong> in the turn HUD.</p>' +
        '<p><strong>Fog of War:</strong> the Map Controls viewpoint (Referee / P1 / P2) hides enemy CAMO, Hidden Deployment and Impersonation identities behind ? markers. <em>Discover (rules)</em> reveals them with the engine WIP roll (Sensor discovers Hidden Deployment at 6″ or less), and a marker reveals itself when it declares a move or shot. Infiltrators show their extended deployment strip when selected.</p></div>';
    }
    return '<div style="position:fixed;inset:0;background:rgba(2,6,23,.72);z-index:60;display:flex;justify-content:center;align-items:flex-start;overflow:auto">' +
      '<div style="background:#0f172a;border:1px solid #475569;border-radius:10px;padding:14px 16px;margin:36px 12px;max-width:580px;width:100%">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<strong style="color:#e2e8f0">Reference</strong><span>' + tabHtml + '</span>' +
      '<button type="button" data-action="ref-close" style="background:#334155;color:#fff;border:1px solid #64748b;border-radius:6px;padding:3px 10px;cursor:pointer">Close</button></div>' +
      body + '</div></div>';
  }
  function render() {
    if (!mount || !state) return;
    stopLoops();
    if (view === 'models') { renderModels(); return; }
    var map = getMap(state.mapId);
    var bw = map ? num(map.tableWidth, 48) : 48;
    var bh = map ? num(map.tableHeight, 48) : 48;
    var weapons = getWeapons();
    var sel = selectedUnit();

    var mcNow = state.mapControls || mcDefaults();
    var terrainHtml = '';
    if (map && map.terrain && mcNow.terrain) {
      terrainHtml = map.terrain.map(function (t) {
        var w = Math.max(0.2, num(t.w, 1)), h = Math.max(0.2, num(t.h, 1));
        var left = clamp((num(t.x, 0) - w / 2) / bw * 100, 0, 100);
        var top = clamp((num(t.y, 0) - h / 2) / bh * 100, 0, 100);
        return '<div title="' + esc(t.label ? t.label + ' · ' + t.kind : t.kind) + '" style="position:absolute;left:' + left +
          '%;top:' + top + '%;width:' + (w / bw * 100) + '%;height:' + (h / bh * 100) +
          '%;background:' + terrainColor(t.kind) + ';border:1px solid rgba(0,0,0,.35)"></div>';
      }).join('');
    }
    var overlaysHtml = overlays2dHtml(bw, bh);
    var unitsHtml = state.units.map(function (u) {
      var left = clamp(u.x / bw * 100, 0, 100), top = clamp(u.y / bh * 100, 0, 100);
      var masked = unitIdentityHidden(u);
      var bg = masked ? '#475569' : (u.side === 2 ? '#dc2626' : '#2563eb');
      var outline = u.id === state.selectedId ? 'outline:3px solid #facc15;' : '';
      var dim = u.states.dead ? 'opacity:.35;' : '';
      var prone = u.states.prone ? 'transform:translate(-50%,-50%) rotate(90deg);' : 'transform:translate(-50%,-50%);';
      var fxCount = (u.effects || []).length + (u.tokens || []).length;
      var titleText = masked ? 'Unidentified marker (Player ' + u.side + ')' :
        u.name + (u.states.camo ? ' · Camo' : '') + (u.states.unconscious ? ' · Unconscious' : '') +
        (fxCount ? ' · ' + (u.effects || []).join(', ') + ((u.tokens || []).length ? ' · ' + (u.tokens || []).join(', ') : '') : '');
      return '<button type="button" data-unit="' + esc(u.id) + '" title="' + esc(titleText) + '" style="position:absolute;left:' +
        left + '%;top:' + top + '%;width:6%;aspect-ratio:1;border-radius:50%;border:2px solid #fff;color:#fff;font-weight:700;font-size:11px;cursor:pointer;' +
        outline + dim + prone + 'background:' + bg + '">' + (masked ? '?' : esc(initials(u.name))) +
        (u.orders && !masked ? '<span style="position:absolute;top:-4px;right:-4px;background:#facc15;color:#111;border-radius:8px;padding:0 4px;font-size:10px">' + u.orders + '</span>' : '') +
        (fxCount ? '<span style="position:absolute;bottom:-4px;left:-4px;background:#f59e0b;color:#111;border-radius:9999px;padding:0 4px;font-size:10px;font-weight:700">' + fxCount + '</span>' : '') +
        '</button>';
    }).join('');

    var selHtml = '';
    if (sel && unitIdentityHidden(sel)) {
      selHtml = '<div style="border:2px dashed #64748b;border-radius:8px;padding:8px;margin-top:8px;background:rgba(15,23,42,.55)">' +
        '<strong>Unidentified marker (Player ' + sel.side + ')</strong><br>' +
        '<span style="color:#94a3b8;font-size:12px">Fog of War viewpoint: its identity is hidden. An enemy trooper can Discover it (WIP roll from the selected trooper), it reveals itself by declaring a move or shot, or switch to the Referee view.</span></div>';
    } else if (sel) {
      var weaponOpts = '<option value="">— manual —</option>' + options(weapons,
        function (w) { return w.name; }, function (w) { return w.name; }, sel.weapon);
      function toggleBtn(key, label) {
        return '<button type="button" data-action="toggle-' + key + '" style="margin:2px;' +
          (sel.states[key] ? 'background:#facc15;' : '') + '">' + label + '</button>';
      }
      var foes = state.units.filter(function (u) { return u.side !== sel.side && !u.states.dead; });
      var targetOpts = foes.map(function (u) {
        return '<option value="' + esc(u.id) + '">' + esc(unitIdentityHidden(u) ? 'Unidentified marker' : u.name) + ' (P' + u.side + ')</option>';
      }).join('');
      function statInput(id, label, v) {
        return label + ' <input id="' + id + '" type="number" min="0" max="20" value="' +
          esc(v) + '" style="width:44px">';
      }
      function weaponDetail(u) {
        var w = null, i;
        for (i = 0; i < weapons.length; i++) {
          if (weapons[i].name === u.weapon || weapons[i].id === u.weapon) { w = weapons[i]; break; }
        }
        if (w) {
          var bands = (w.bands || []).map(function (b) {
            return b[0] + ':' + (b[1] > 0 ? '+' : '') + b[1];
          }).join(' ');
          return (w.bands && w.bands.length ? bands + ' · ' : '') +
            'B' + w.burst + ' PS' + w.ps + ' ' + w.ammo + ' ' + w.saves;
        }
        var aw = u.armyWeapons && u.weaponKey ? u.armyWeapons[u.weaponKey] : null;
        if (aw && aw.modes && aw.modes.length) {
          var m = aw.modes[0], mi;
          for (mi = 0; mi < aw.modes.length; mi++) {
            if (aw.modes[mi].id === u.weaponModeId) { m = aw.modes[mi]; break; }
          }
          var mb = (m.bands && m.bands.length)
            ? m.bands.map(function (b) { return b[0] + ':' + (b[1] > 0 ? '+' : '') + b[1]; }).join(' ') + ' · '
            : '';
          return mb + (m.name ? m.name + ' · ' : '') +
            'B' + m.b + ' PS' + m.ps + ' ' + (m.ammo || '') + ' ' + (m.saveAttribute || 'ARM');
        }
        return '';
      }
      var cardDetail = weaponDetail(sel);
      var traitsText = traitSummary(sel);
      var Aimp = rulesAdapter();
      var selModes = (Aimp && Aimp.weaponModesFor) ? Aimp.weaponModesFor(sel, weapons) : [];
      var selModeId = sel.weaponModeId || (selModes[0] && selModes[0].id) || '';
      var modeSelectHtml = selModes.length > 1
        ? ' Mode: <select id="n5-sel-mode">' + options(selModes,
            function (m) { return m.id; },
            function (m) { return m.name + (m.template ? ' (template — manual)' : ''); },
            selModeId) + '</select>'
        : '';
      var cardHtml =
        '<div style="border:2px solid ' + (sel.side === 2 ? '#f87171' : '#60a5fa') +
        ';border-radius:8px;padding:8px;margin-top:8px;background:rgba(15,23,42,.55)">' +
        '<strong style="font-size:15px">' + esc(sel.name) + '</strong>' +
        (sel.trooperType ? ' <span style="color:#94a3b8">' + esc(sel.trooperType) + '</span>' : '') +
        ' · Player ' + sel.side +
        (sel.points != null ? ' · ' + sel.points + ' pts' : '') +
        (sel.swc != null ? ' · SWC ' + esc(sel.swc) : '') +
        (sel.combatGroup != null ? ' · Group ' + sel.combatGroup : '') +
        (sel.lieutenant ? ' · <span style="color:#facc15">Lieutenant</span>' : '') + '<br>' +
        '<span style="font-variant-numeric:tabular-nums">BS ' + sel.bs + ' · CC ' + sel.cc +
        ' · PH ' + sel.ph + ' · WIP ' + sel.wip + ' · ARM ' + sel.arm + ' · BTS ' + sel.bts +
        ' · MOV ' + sel.mov + '/' + sel.mov2 + ' · S' + sel.s + ' · HP ' + sel.hp + '/' + sel.maxHp + '</span><br>' +
        (sel.weapon ? 'Weapon: <strong>' + esc(sel.weapon) + '</strong>' +
          (cardDetail ? ' — ' + esc(cardDetail) : '') + '<br>' : '') +
        (sel.officialAbilities && sel.officialAbilities.length
          ? '<span style="color:#cbd5e1" title="' + esc(sel.officialAbilities.join(' · ')) + '">' +
            esc(sel.officialAbilities.slice(0, 14).join(' · ')) +
            (sel.officialAbilities.length > 14 ? ' …' : '') + '</span><br>' : '') +
        (sel.unsupported && sel.unsupported.length
          ? '<span style="color:#f59e0b">' + sel.unsupported.length + ' unsupported feature(s) — see log</span><br>' : '') +
        (traitsText ? '<span style="color:#93c5fd">' + esc(traitsText) + '</span><br>' : '') +
        (sel.modelBinding
          ? 'Model: <strong>' + esc(sel.modelBinding.objFile) + '</strong> <button type="button" data-action="preview-model">View 3D</button><br>'
          : 'Model: counter <button type="button" data-action="view-models">Choose from library…</button><br>') +
        '</div>';
      var effectsHtml = (sel.effects && sel.effects.length)
        ? '<br>Effects: ' + sel.effects.map(function (e) {
            return '<button type="button" data-action="clear-effect:' + esc(e) + '" title="Clear manually when Reset/Dodge/States Phase applies" style="margin:2px;background:#7c2d12;color:#fff;border-radius:9999px;padding:1px 7px">' + esc(e) + ' ×</button>';
          }).join(' ') : '';
      selHtml = cardHtml +
        '<div style="border:1px solid #475569;border-radius:8px;padding:8px;margin-top:8px">' +
        '<strong>Selected:</strong> <input id="n5-sel-name" value="' + esc(sel.name) + '" style="width:38%">' +
        ' side ' + sel.side + ' · at (' + sel.x + ', ' + sel.y + ')<br>' +
        'Weapon: <select id="n5-sel-weapon">' + weaponOpts + '</select>' + modeSelectHtml + ' ' +
        statInput('n5-sel-bs', 'BS', sel.bs) + ' ' + statInput('n5-sel-cc', 'CC', sel.cc) + ' ' +
        statInput('n5-sel-arm', 'ARM', sel.arm) + ' ' +
        'MOV <input id="n5-sel-mov" type="number" min="0" max="16" step="0.5" value="' +
        esc(sel.mov) + '" style="width:44px"><br>' +
        'Orders: <button type="button" data-action="order-dec">−</button> <strong>' + sel.orders + '</strong> ' +
        '<button type="button" data-action="order-inc">+</button> &nbsp; ' +
        'HP: <button type="button" data-action="hp-dec">−</button> <strong>' + sel.hp + '/' + sel.maxHp + '</strong> ' +
        '<button type="button" data-action="hp-inc">+</button><br>' +
        toggleBtn('prone', 'Prone') + toggleBtn('camo', 'Camo') +
        toggleBtn('unconscious', 'Unconscious') + toggleBtn('dead', 'Dead') + effectsHtml + tokensHtml(sel) + '<br>' +
        ' <button type="button" data-action="remove-unit">Remove</button><br>' +
        'Shoot: <select id="n5-attack-target">' + targetOpts + '</select> ' +
        '<button type="button" data-action="attack" ' +
        (foes.length ? '' : 'disabled') + '>Shoot (rules)</button> ' +
        '<button type="button" data-action="discover" ' +
        (foes.length ? '' : 'disabled') + ' title="WIP roll to reveal a CAMO/hidden marker (rules engine)">Discover (rules)</button>' +
        (rulesAdapter() ? '' : ' <span style="color:#f59e0b">rules engine unavailable — manual play</span>') +
        '</div>';
    }

    var weaponAddOpts = '<option value="">— manual —</option>' + options(weapons,
      function (w) { return w.name; }, function (w) { return w.name; }, '');
    var diceHtml = state.lastDice.length
      ? 'Last roll: <strong>' + state.lastDice.join(', ') + '</strong>' : 'No dice rolled yet.';

    mount.innerHTML =
      '<div style="font-family:sans-serif;color:#e2e8f0;padding:12px;max-width:980px;margin:0 auto;background:' + bgHex(mcNow.bg) + ';border-radius:12px">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<h1 style="margin:4px 0;font-size:20px">Ironfield N5 — table</h1>' +
      '<span id="n5-save-status" style="color:#94a3b8;font-size:12px">' + esc(dataError ? 'Data part: ' + dataError : 'Ready.') + '</span></div>' +
      '<div style="margin:4px 0;display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" data-action="view-3d"' + (view === '3d' ? ' style="background:#facc15"' : '') + '>3D table</button>' +
      '<button type="button" data-action="view-2d"' + (view === '2d' ? ' style="background:#facc15"' : '') + '>2D table</button>' +
      '<button type="button" data-action="view-models">Models &amp; armies</button>' +
      (collectionIndex ? '<span style="color:#64748b;font-size:12px">library: ' + collectionIndex.models.length + ' models</span>' : '') + '</div>' +
      hexMenuHtml() + toolsHtml() + duelHtml() +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;margin:6px 0">' +
      mapControlsHtml() + hudHtml() + '</div>' +
      '<div style="margin:6px 0;color:#cbd5e1;font-size:13px">' +
      'Map: <select id="n5-map">' + options(getMaps(), function (m) { return m.id; },
        function (m) { return m.name + mapSourceTag(m); }, state.mapId) + '</select> ' +
      (map ? esc(map.name) + ' · ' + bw + '×' + bh : 'no map data') +
      ' · Scenario: <select id="n5-scenario">' + options(getScenarios(), function (sc) { return sc.id; }, function (sc) { return sc.name; }, state.scenarioId || '') + '</select><br>' +
      'Round <button type="button" data-action="round-dec">−</button> <strong>' + state.round + '</strong> ' +
      '<button type="button" data-action="round-inc">+</button> · Active: <strong>Player ' + state.activeSide + '</strong> ' +
      '<button type="button" data-action="end-turn">End turn</button> · Score P1 ' +
      '<button type="button" data-action="score1-dec">−</button><strong>' + state.score['1'] + '</strong>' +
      '<button type="button" data-action="score1-inc">+</button> · P2 ' +
      '<button type="button" data-action="score2-dec">−</button><strong>' + state.score['2'] + '</strong>' +
      '<button type="button" data-action="score2-inc">+</button></div>' +
      (view === '3d'
        ? '<div style="text-align:center"><canvas id="n5-board3d" width="980" height="980" style="width:min(94vw,720px);aspect-ratio:' + bw + '/' + bh + ';display:block;margin:8px auto;touch-action:none;background:#1f2937;border:2px solid #64748b;border-radius:6px"></canvas>' +
          '<div style="font-size:12px;color:#94a3b8">Drag to orbit · wheel zoom · click a model to select, click ground to move</div></div>'
        : '<div id="n5-board" style="position:relative;width:min(94vw,720px);aspect-ratio:' + bw + '/' + bh +
      ';margin:8px auto;background:' + bgHex(mcNow.bg) + ';background-image:linear-gradient(rgba(255,255,255,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.12) 1px,transparent 1px);background-size:' +
      (100 / bw) + '% ' + (100 / bh) + '%;border:2px solid #64748b;cursor:pointer">' +
      terrainHtml + customTerrainHtml(bw, bh) + overlaysHtml + markersHtml(bw, bh) + measureHtml(bw, bh) + unitsHtml + '</div>') +
      '<div style="font-size:13px;color:#cbd5e1">Add trooper: ' +
      '<input id="n5-new-name" placeholder="Name" value=""> ' +
      '<select id="n5-new-side"><option value="1">Player 1</option><option value="2">Player 2</option></select> ' +
      '<select id="n5-new-weapon">' + weaponAddOpts + '</select> ' +
      '<button type="button" data-action="add-unit">Add</button> · Dice: ' +
      '<button type="button" data-action="dice1">1D6</button> ' +
      '<button type="button" data-action="dice2">2D6</button> ' +
      '<button type="button" data-action="dice3">3D6</button> ' +
      '<button type="button" data-action="d20:1">1D20</button> ' +
      '<button type="button" data-action="d20:3">3D20</button> ' +
      '<button type="button" data-action="d20:5">5D20</button> ' + esc(diceHtml) + '</div>' +
      selHtml +
      '<div style="margin-top:8px;font-size:13px;color:#cbd5e1">' +
      'Import official army: <input id="n5-army-code" placeholder="Army code or infinityuniverse.com link" style="width:42%"> ' +
      '<select id="n5-army-side"><option value="1">Player 1</option><option value="2">Player 2</option></select> ' +
      '<button type="button" data-action="import-army">Import</button>' +
      ' <span style="color:#64748b">(build the list in the official Army builder and paste its code)</span></div>' +
      '<div style="margin-top:8px;font-size:12px;color:#94a3b8">' +
      mapSaverHtml() + '<button type="button" data-action="save-now">Save now</button> ' +
      '<button type="button" data-action="reset">Reset table</button> ' +
      '<button type="button" data-action="back">Back to library</button></div>' +
      '<div style="margin-top:8px;font-size:12px;color:#94a3b8;white-space:pre-line">' +
      state.log.slice(0, 8).map(esc).join('\n') + '</div>' + refPanelHtml() + '</div>';
    if (view === '3d') startBoard3D();
    ensureClockTimer();
  }
  function stopLoops() {
    if (animHandle) { cancelAnimationFrame(animHandle); animHandle = null; }
  }

  function commit(msg) {
    if (msg) addLog(msg);
    render();
    persist();
  }
  function rollDice(n) {
    var faces = [];
    for (var i = 0; i < n; i++) faces.push(1 + Math.floor(Math.random() * 6));
    state.lastDice = faces;
    commit('Rolled ' + faces.join(', ') + '.');
  }
  function rulesAdapter() {
    try { return (typeof N5RulesAdapter !== 'undefined' && N5RulesAdapter.available()) ? N5RulesAdapter : null; }
    catch (e) { return null; }
  }
  function guestById(id) {
    for (var i = 0; i < state.units.length; i++) if (state.units[i].id === id) return state.units[i];
    return null;
  }
  function spendOrder(u) { if (u && u.orders > 0) u.orders -= 1; }
  function fmtMod(n) { return n > 0 ? ('+' + n) : String(n); }
  function attackBreakdown(out) {
    var d = (out && out.diagnostics) || null;
    var spec = (out && out.spec) || {};
    var bits = [];
    if (d && d.distance != null) bits.push(r1(d.distance) + '″ edge');
    if (d && d.rangeMod != null) bits.push(fmtMod(d.rangeMod) + ' range');
    if (d) {
      if (d.visible === true) bits.push(d.partial ? 'partial LoF' : 'clear LoF');
      else if (d.visible === false) bits.push('no LoF');
      if (d.front === true) bits.push('front');
      else if (d.front === false) bits.push('outside front');
    }
    if ((d && d.cover) || spec.cov) bits.push('cover');
    if (spec.sv != null) bits.push('SV ' + spec.sv);
    if (d && d.mods && d.mods.length) bits.push(d.mods.map(function (m) { return m[0] + ' ' + fmtMod(m[1]); }).join(', '));
    return bits.join(', ');
  }
  function doAttack() {
    var sel = selectedUnit();
    var tgtEl = document.getElementById('n5-attack-target');
    var target = tgtEl ? guestById(tgtEl.value) : null;
    var A = rulesAdapter();
    if (!sel || !target) { commit('Select a shooter and a target first.'); return; }
    if (!A) { commit('Rules engine unavailable: adjudicate ' + sel.name + ' vs ' + target.name + ' manually.'); return; }
    // Shoot (rules) adjudicates an active-turn BS/CC Attack, so it
    // follows Order expenditure: only the active side, and only with an
    // available order. (Board clicks stay generic token placement.)
    if (sel.side !== state.activeSide) {
      commit(sel.name + ' cannot shoot: Player ' + state.activeSide + ' is the active side.'); return;
    }
    if (!(sel.orders > 0)) {
      commit(sel.name + ' needs an order to shoot: use + Orders first.'); return;
    }
    var map = getMap(state.mapId);
    var out;
    try {
      out = A.attack(sel, target, state.units, allTerrain(), getWeapons(), Math.random, sel.weaponModeId || undefined);
    } catch (e) {
      commit('Rules engine error: ' + e.message);
      return;
    }
    if (!out.ok) { var failBd = attackBreakdown(out); commit(sel.name + ' cannot shoot ' + target.name + ': ' + out.reason + (failBd ? ' [' + failBd + ']' : '') + '.'); return; }
    var res = out.result || {};
    var losses = res.losses || {};
    var wounds = losses[target.id] || 0;
    var detail = (res.details || []).filter(function (d) { return d.id === target.id; })[0];
    if (detail && detail.ad) state.lastDice = detail.ad.slice();
    var attackEffects = (res.effects && Array.isArray(res.effects[target.id]))
      ? res.effects[target.id].map(String) : [];
    var persistentEffects = attackEffects.filter(function (k) {
      return ['stunned', 'targeted', 'isolated', 'immA', 'immB', 'disconnected', 'nwi', 'dogged'].indexOf(k) >= 0;
    });
    if (wounds > 0) target.hp = Math.round((target.hp || 0) - wounds);
    target.effects = Array.isArray(target.effects) ? target.effects : [];
    persistentEffects.forEach(function (k) {
      if (target.effects.indexOf(k) < 0) target.effects.push(k);
    });
    if (attackEffects.indexOf('dead') >= 0) target.hp = -1;
    if (target.hp <= 0 && hasSurvival(target) &&
        attackEffects.indexOf('dead') < 0 && attackEffects.indexOf('shock') < 0 &&
        attackEffects.indexOf('shockViral') < 0) {
      var surv = (target.traits && target.traits.dogged && !target.traits.nwi) ? 'dogged' : 'nwi';
      if (target.effects.indexOf(surv) < 0) target.effects.push(surv);
    }
    if (target.hp <= 0) syncHealthFromHp(target);
    var atkReveal = revealGuestUnit(sel);
    spendOrder(sel);
    var hits = detail && detail.incoming ? detail.incoming.hits : null;
    var bdText = attackBreakdown(out);
    var fxText = attackEffects.length ? ' Effects: ' + attackEffects.join(', ') + '.' : '';
    commit((atkReveal ? sel.name + ' revealed from marker. ' : '') + sel.name + ' shoots ' + target.name + ' (target SV ' + out.spec.sv + ')' +
      (bdText ? ' [' + bdText + ']' : '') +
      (hits != null ? ', ' + hits + ' hit(s)' : '') +
      (wounds > 0 ? ' — ' + wounds + ' wound(s); ' + target.name + ' HP ' + target.hp + '/' + target.maxHp +
        (target.states.dead ? ' (Dead)' : target.states.unconscious ? ' (Unconscious)' : '')
        : ' — no wounds.') + fxText +
      (sel.orders >= 0 ? ' Orders left: ' + sel.orders + '.' : ''));
  }
  function doImportArmy() {
    var codeEl = document.getElementById('n5-army-code');
    var sideEl = document.getElementById('n5-army-side');
    var code = codeEl ? String(codeEl.value || '').trim() : '';
    var side = sideEl && String(sideEl.value) === '2' ? 2 : 1;
    var A = rulesAdapter();
    if (!code) { commit('Paste an official army code (or Army link) first.'); return; }
    if (!A) { commit('Rules engine unavailable: cannot import an army code.'); return; }
    var catalogs = payloadFiles()['data/army-catalogs.json'];
    if (!catalogs) { commit('Army catalogs are not in this package data part; rebuild with scripts/build.py.'); return; }
    A.importArmyCode(code, catalogs, side).then(function (res) {
      if (!res.units.length) {
        commit('Import produced no units. Errors: ' + (res.errors.join(' ') || 'none'));
        return;
      }
      var firstId = null;
      res.units.forEach(function (prof, i) {
        var slot = i % 14, row = Math.floor(i / 14);
        var x = r1(clamp(3 + slot * 3.4, 1, 47));
        var y = side === 2 ? r1(clamp(45 - row * 3, 1, 47)) : r1(clamp(3 + row * 3, 1, 47));
        var u = makeUnit(side, prof.name, x, y);
        for (var k in prof) u[k] = prof[k];
        u.maxOrders = u.orders || 0;
        state.units.push(u);
        if (!firstId) firstId = u.id;
      });
      state.selectedId = firstId;
      commit('Imported ' + res.units.length + ' trooper(s) for Player ' + side +
        ' — ' + res.faction + ', ' + res.points + ' pts, ' + res.swc + ' SWC' +
        (res.errors.length ? '. Errors: ' + res.errors.slice(0, 3).join('; ') : '. Legal.') +
        (res.warnings.length ? ' Warnings: ' + res.warnings.length + ' (first: ' + res.warnings[0] + ')' : ''));
    }).catch(function (e) {
      commit('Army import failed: ' + e.message);
    });
  }
  function handleAction(action) {
    if (!state) return;
    var sel = selectedUnit();
    if (action.indexOf('clear-effect:') === 0 && sel) {
      var ek = action.slice('clear-effect:'.length);
      sel.effects = (sel.effects || []).filter(function (e) { return e !== ek; });
      if (sel.hp <= 0) syncHealthFromHp(sel);
      commit(sel.name + ' effect cleared manually: ' + ek + '.');
      return;
    }
    if (action.indexOf('fogview:') === 0) {
      if (!trySetFogView(action.slice(8))) {
        commit('Viewpoint is locked to your seat (P' + net.localSide + ' view) in 1v1 play.');
        return;
      }
      render();
      return;
    }
    if (action.indexOf('side:') === 0) {
      var seat = Math.round(num(action.slice(5), 0));
      setLocalSide(seat, false);
      commit(seat ? ('You are Player ' + seat + ' — fog viewpoint locked to your seat.')
                  : 'Hotseat/referee mode: viewpoint unlocked.');
      return;
    }
    if (action === 'net-host') { doHostInvite(); return; }
    if (action === 'net-cancel') {
      stopInvitePoll();
      var cancelId = net.inviteId;
      net.inviteId = null; net.inviteUrl = '';
      if (cancelId) request('cancelInvite', { inviteId: cancelId }).catch(function () {});
      commit('Invitation cancelled.');
      return;
    }
    if (action === 'net-open') {
      openNetRelay();
      commit('Opening 1v1 relay… (in the real client this needs sign-in/room access; the dev harness simulates it).');
      return;
    }
    if (action === 'net-close') {
      stopInvitePoll();
      if (net.helloTimer) { clearInterval(net.helloTimer); net.helloTimer = null; }
      request('closeRelay').catch(function () {});
      net.relayOpen = false;
      commit('1v1 relay closed.');
      return;
    }
    if (action.indexOf('token:') === 0 && sel) {
      var tid = action.slice(6);
      if (toggleToken(sel, tid)) {
        var tdef = tokenDef(tid);
        commit(sel.name + ' ' + (tdef ? tdef.label : tid) + (hasToken(sel, tid) ? ' token placed.' : ' token removed.'));
      }
      return;
    }
    if (action === 'states-phase') {
      var clearedN = statesPhase();
      commit('States Phase: cleared ' + clearedN + ' end-of-turn token(s) (Stunned, Unloaded).');
      return;
    }
    if (action === 'cmd-inc' || action === 'cmd-dec') {
      var cside = String(state.activeSide);
      var cur = state.commandTokens[cside] || 0;
      state.commandTokens[cside] = clamp(cur + (action === 'cmd-inc' ? 1 : -1), 0, 3);
      commit('Player ' + state.activeSide + ' Command tokens: ' + state.commandTokens[cside] + '.');
      return;
    }
    if (action.indexOf('tool:') === 0) {
      tool = action.slice(5);
      measureA = null; terrCorner = null;
      render();
      return;
    }
    if (action.indexOf('d20:') === 0) {
      rollD20(clamp(Math.round(num(action.slice(4), 1)), 1, 5));
      return;
    }
    if (action === 'clock-run') {
      state.clock.running = (state.clock.running === state.activeSide) ? 0 : state.activeSide;
      ensureClockTimer();
      commit(state.clock.running ? 'Player ' + state.activeSide + ' clock running.' : 'Clocks paused.');
      return;
    }
    if (action === 'clock-reset') {
      state.clock = { p1: 1200, p2: 1200, running: 0 };
      commit('Chess clocks reset to 20:00.');
      return;
    }
    if (action.indexOf('clock-add:') === 0) {
      var caparts = action.slice(10).split(':');
      var ckey = caparts[0] === '2' ? 'p2' : 'p1';
      state.clock[ckey] = clamp((state.clock[ckey] || 0) + Math.round(num(caparts[1], 0)), 0, 4 * 3600);
      commit('Player ' + caparts[0] + ' clock: ' + fmtClock(state.clock[ckey]) + '.');
      return;
    }
    if (action.indexOf('marker-claim:') === 0) {
      var mkc = selectedMarker();
      if (mkc) {
        mkc.owner = clamp(Math.round(num(action.slice(14), 0)), 0, 2);
        commit(markerDef(mkc.kind).label + (mkc.owner ? ' claimed by Player ' + mkc.owner + '.' : ' unclaimed.'));
      }
      return;
    }
    if (action === 'marker-reveal') {
      var mkr = selectedMarker();
      if (mkr) { mkr.revealed = !mkr.revealed; commit(markerDef(mkr.kind).label + (mkr.revealed ? ' revealed.' : ' hidden again.')); }
      return;
    }
    if (action === 'marker-op') {
      var mko = selectedMarker();
      if (mko && mko.owner) {
        state.score[String(mko.owner)] += 1;
        commit('Player ' + mko.owner + ' scores 1 OP (' + markerDef(mko.kind).label + '). Score P1 ' +
          state.score['1'] + ' — P2 ' + state.score['2'] + '.');
      } else if (mko) { commit('Claim the piece for a player before scoring it.'); }
      return;
    }
    if (action.indexOf('marker-rot:') === 0) {
      var mkrot = selectedMarker();
      if (mkrot) {
        mkrot.angle = ((num(mkrot.angle, 90) + num(action.slice(11), 45)) % 360 + 360) % 360;
        var hitNames = unitsInTemplate(mkrot, state.units).map(function (u) { return u.name; });
        commit(markerDef(mkrot.kind).label + ' rotated to ' + mkrot.angle + '° — covers ' +
          (hitNames.length ? hitNames.join(', ') : 'nobody') + '.');
      }
      return;
    }
    if (action === 'marker-remove') {
      var mkrm = selectedMarker();
      if (mkrm) {
        state.markers = state.markers.filter(function (m) { return m.id !== mkrm.id; });
        selectedMarkerId = null;
        commit(markerDef(mkrm.kind).label + ' removed.');
      }
      return;
    }
    if (action.indexOf('terr-h:') === 0) {
      var th2 = selectedTerr();
      if (th2) {
        th2.height = r1(clamp(num(th2.height, 4) + num(action.slice(7), 0), 0.5, 12));
        commit('Terrain height ' + th2.height + '″.');
      }
      return;
    }
    if (action === 'terr-remove') {
      var trm = selectedTerr();
      if (trm) {
        state.customTerrain = state.customTerrain.filter(function (t) { return t.id !== trm.id; });
        selectedTerrId = null;
        commit('Terrain piece removed.');
      }
      return;
    }
    if (action === 'mapsaver-save') {
      var nameEl2 = document.getElementById('n5-mapsave-name');
      var slotName = nameEl2 ? String(nameEl2.value || '').trim() : '';
      if (!slotName) { commit('Type a layout name first, then Save layout.'); return; }
      state.saves[slotName] = snapshotLayout();
      commit('Layout "' + slotName + '" saved (Map Saver).');
      return;
    }
    if (action.indexOf('mapload:') === 0) {
      var slot2 = decodeURIComponent(action.slice(8));
      if (state.saves && state.saves[slot2]) {
        loadLayout(state.saves[slot2]);
        commit('Layout "' + slot2 + '" loaded.');
      }
      return;
    }
    if (action.indexOf('mapclear:') === 0) {
      var slot3 = decodeURIComponent(action.slice(9));
      if (state.saves) delete state.saves[slot3];
      commit('Saved layout "' + slot3 + '" deleted.');
      return;
    }
    if (action.indexOf('mc-dz:') === 0) {
      state.mapControls.dz = action.slice(7);
      commit('Deployment zones: ' + state.mapControls.dz + '.');
      return;
    }
    if (action.indexOf('mc-bg:') === 0) {
      state.mapControls.bg = action.slice(7);
      commit('Background: ' + state.mapControls.bg + '.');
      return;
    }
    if (action.indexOf('mc-t:') === 0) {
      var tk = action.slice(7);
      state.mapControls[tk] = !state.mapControls[tk];
      commit(tk + ' ' + (state.mapControls[tk] ? 'on' : 'off') + '.');
      return;
    }
    if (action.indexOf('ref-open:') === 0) {
      refPanel = action.slice(9);
      render();
      return;
    }
    switch (action) {
      case 'view-2d': view = '2d'; render(); return;
      case 'view-3d': view = '3d'; render(); return;
      case 'view-table': view = '3d'; render(); return;
      case 'view-models': view = 'models'; render(); return;
      case 'lib-discover': doDiscover(false); return;
      case 'lib-pick': doDiscover(true); return;
      case 'lib-resume': doResume(); return;
      case 'lib-forget': doForget(); return;
      case 'preview-close': previewSel = null; render(); return;
      case 'preview-model': {
        var pu = selectedUnit();
        var pModel = pu && pu.modelBinding && collectionIndex
          ? collectionIndex.modelByObjFile(pu.modelBinding.objFile) : null;
        if (pModel) { previewSel = { model: pModel, unitId: pu.id }; view = 'models'; render(); }
        else if (pu && pu.modelBinding) {
          previewSel = {
            model: { objFile: pu.modelBinding.objFile, textureFile: pu.modelBinding.textureFile,
                     name: pu.modelBinding.objFile },
            unitId: pu.id };
          view = 'models'; render();
        } else { view = 'models'; render(); }
        return;
      }
      case 'ref-close': refPanel = null; refRoll = null; render(); return;
      case 'ref-roll': {
        var die = 1 + Math.floor(Math.random() * 20);
        var tbl = refPanel === 'meta' ? META_TABLE : BOOTY_TABLE;
        var row = tableRowFor(tbl, die);
        refRoll = { die: die, label: row ? row[2] : '?' };
        commit('Reference roll: D20 = ' + die + ' — ' + refRoll.label + '.');
        return;
      }
      case 'hex-maps': {
        render();
        setTimeout(function () {
          var el = document.getElementById('n5-map');
          if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 30);
        return;
      }
      case 'turn180':
        cam3d.yaw += Math.PI;
        if (view !== '3d') view = '3d';
        commit('Camera turned 180°.');
        return;
      case 'back':
        if (port) port.postMessage({ kind: 'back' });
        return;
      case 'save-now': persistNow(); return;
      case 'reset':
        state = defaultState();
        commit('Table reset.');
        return;
      case 'round-inc':
        state.round += 1;
        state.units.forEach(function (u) { u.orders = u.maxOrders || 0; });
        state.activeSide = 1;
        commit('Round ' + state.round + ' — orders refilled, Player 1 to move.');
        return;
      case 'round-dec': state.round = Math.max(1, state.round - 1); commit('Round ' + state.round + '.'); return;
      case 'end-turn':
        if (state.activeSide === 1) { state.activeSide = 2; commit('Player 2 active turn.'); }
        else {
          state.activeSide = 1; state.round += 1;
          state.units.forEach(function (u) { u.orders = u.maxOrders || 0; });
          commit('Player 1 active turn, round ' + state.round + ' — orders refilled.');
        }
        if (state.clock && state.clock.running) state.clock.running = state.activeSide;
        return;
      case 'score1-inc': state.score['1'] += 1; commit('Score P1 ' + state.score['1'] + '.'); return;
      case 'score1-dec': state.score['1'] = Math.max(0, state.score['1'] - 1); commit('Score P1 ' + state.score['1'] + '.'); return;
      case 'score2-inc': state.score['2'] += 1; commit('Score P2 ' + state.score['2'] + '.'); return;
      case 'score2-dec': state.score['2'] = Math.max(0, state.score['2'] - 1); commit('Score P2 ' + state.score['2'] + '.'); return;
      case 'dice1': rollDice(1); return;
      case 'dice2': rollDice(2); return;
      case 'dice3': rollDice(3); return;
      case 'add-unit': {
        var nameEl = document.getElementById('n5-new-name');
        var sideEl = document.getElementById('n5-new-side');
        var weapEl = document.getElementById('n5-new-weapon');
        var side = sideEl && String(sideEl.value) === '2' ? 2 : 1;
        var u = makeUnit(side, (nameEl && nameEl.value || '').trim() || 'Trooper',
          6 + (state.units.length % 8) * 5, side === 2 ? 44 : 4);
        u.weapon = weapEl ? String(weapEl.value || '') : '';
        state.units.push(u);
        state.selectedId = u.id;
        commit('Added ' + u.name + ' (Player ' + side + ').');
        return;
      }
      case 'remove-unit':
        if (sel) {
          state.units = state.units.filter(function (u) { return u.id !== sel.id; });
          state.selectedId = state.units.length ? state.units[0].id : null;
          commit('Removed ' + sel.name + '.');
        }
        return;
      case 'order-inc': if (sel) { sel.orders += 1; sel.maxOrders = Math.max(sel.maxOrders || 0, sel.orders); commit(sel.name + ' orders: ' + sel.orders + '.'); } return;
      case 'order-dec': if (sel) { sel.orders = Math.max(0, sel.orders - 1); commit(sel.name + ' orders: ' + sel.orders + '.'); } return;
      case 'hp-inc': if (sel) { sel.hp = clamp(sel.hp + 1, -1, sel.maxHp); syncHealthFromHp(sel); commit(sel.name + ' HP ' + sel.hp + '/' + sel.maxHp + '.'); } return;
      case 'attack': doAttack(); return;
      case 'discover': doDiscover(); return;
      case 'import-army': doImportArmy(); return;
      case 'hp-dec': if (sel) { sel.hp = clamp(sel.hp - 1, 0, sel.maxHp); syncHealthFromHp(sel); commit(sel.name + ' HP ' + sel.hp + '/' + sel.maxHp + '.'); } return;
      default:
        if (action.indexOf('toggle-') === 0 && sel) {
          var key = action.slice('toggle-'.length);
          var wasOn = !!sel.states[key];
          sel.states[key] = !wasOn;
          if (key === 'dead') {
            if (!wasOn) { sel.hp = -1; sel.states.unconscious = false; }
            else if (sel.hp < 0) { sel.hp = 0; syncHealthFromHp(sel); }
          }
          commit(sel.name + ' ' + key + ': ' + (sel.states[key] ? 'on' : 'off') + '.');
        }
        return;
    }
  }
  function onClick(ev) {
    if (!state || !ev.target || !ev.target.closest) return;
    var previewBtn = ev.target.closest('[data-action="preview-model"]');
    if (previewBtn && previewBtn.getAttribute('data-unit')) {
      var pu2 = guestById(previewBtn.getAttribute('data-unit'));
      if (pu2 && pu2.modelBinding && collectionIndex) {
        var pm2 = collectionIndex.modelByObjFile(pu2.modelBinding.objFile);
        if (pm2) { previewSel = { model: pm2, unitId: pu2.id }; render(); return; }
      }
    }
    var unitEl = ev.target.closest('[data-unit]');
    if (unitEl && view !== 'models') {
      state.selectedId = unitEl.getAttribute('data-unit');
      render();
      return;
    }
    var markerEl = ev.target.closest('[data-marker]');
    if (markerEl && view !== 'models') {
      selectedMarkerId = markerEl.getAttribute('data-marker'); selectedTerrId = null;
      render();
      return;
    }
    var terrEl = ev.target.closest('[data-terrain]');
    if (terrEl && view !== 'models') {
      selectedTerrId = terrEl.getAttribute('data-terrain'); selectedMarkerId = null;
      render();
      return;
    }
    var boardEl = ev.target.closest('#n5-board');
    if (boardEl && state.selectedId) {
      var r = boardEl.getBoundingClientRect && boardEl.getBoundingClientRect();
      var sel = selectedUnit();
      if (r && r.width && sel) {
        var map = getMap(state.mapId);
        var bw = map ? num(map.tableWidth, 48) : 48;
        var bh = map ? num(map.tableHeight, 48) : 48;
        var toX = r1(clamp((ev.clientX - r.left) / r.width * bw, 0, bw));
        var toY = r1(clamp((ev.clientY - r.top) / r.height * bh, 0, bh));
        boardToolClick(toX, toY);
      }
      return;
    }
    var btn = ev.target.closest('[data-action]');
    if (btn) handleAction(btn.getAttribute('data-action'));
  }
  function onChange(ev) {
    if (!state || !ev.target) return;
    var id = ev.target.id;
    var sel = selectedUnit();
    if (id === 'n5-review-q') {
      reviewQuery = String(ev.target.value || '');
      render();
    } else if (id.indexOf('n5-model-for-') === 0) {
      var boundUnit = guestById(id.slice('n5-model-for-'.length));
      var modelId = String(ev.target.value || '');
      if (boundUnit) {
        var chosen = modelId && collectionIndex ? collectionIndex.modelById(modelId) : null;
        boundUnit.modelBinding = chosen
          ? { modelId: chosen.id, objFile: chosen.objFile, textureFile: chosen.textureFile }
          : null;
        commit(boundUnit.name + ' model: ' + (boundUnit.modelBinding ? boundUnit.modelBinding.objFile : 'counter') + '.');
      }
    } else if (id === 'n5-map') {
      state.mapId = ev.target.value;
      var m = getMap(state.mapId);
      commit('Map loaded: ' + (m ? m.name : state.mapId) + '.');
    } else if (id === 'n5-scenario') {
      state.scenarioId = ev.target.value;
      commit('Scenario set: ' + (scenarioName(state.scenarioId) || 'none') + '.');
    } else if (id === 'n5-sel-name' && sel) {
      sel.name = String(ev.target.value || '').trim() || sel.name;
      commit('Renamed to ' + sel.name + '.');
    } else if (id === 'n5-sel-weapon' && sel) {
      var picked = String(ev.target.value || '');
      // An explicit picker choice replaces any imported catalog weapon;
      // otherwise the adapter would keep resolving the old weaponKey.
      if (picked !== sel.weapon) { sel.weaponKey = ''; sel.loadout = []; }
      sel.weapon = picked;
      sel.weaponModeId = '';
      commit(sel.name + ' weapon: ' + (sel.weapon || 'manual') + '.');
    } else if (id === 'n5-sel-mode' && sel) {
      sel.weaponModeId = String(ev.target.value || '');
      commit(sel.name + ' weapon mode: ' + (sel.weaponModeId || 'default') + '.');
    } else if (sel && (id === 'n5-sel-bs' || id === 'n5-sel-cc' || id === 'n5-sel-arm' || id === 'n5-sel-mov')) {
      var field = id === 'n5-sel-bs' ? 'bs' : id === 'n5-sel-cc' ? 'cc' : id === 'n5-sel-arm' ? 'arm' : 'mov';
      var hi = field === 'mov' ? 16 : 20;
      sel[field] = clamp(num(ev.target.value, sel[field]), 0, hi);
      commit(sel.name + ' ' + field.toUpperCase() + ': ' + sel[field] + '.');
    }
  }
  if (mount) { mount.onclick = onClick; mount.onchange = onChange; }


  // ---- local model collections (extension guest side) ----
  // Host protocol (alpha.42 client, Zk runner): ops pick/discover/read/
  // rememberCollection/resumeCollection/forgetCollection gated by the
  // descriptor's local-collections capability. pick = choose folder
  // (Workshop/*.json, Models/*.obj, Images/*), discover = scan usual
  // library locations, read(handle) -> ArrayBuffer (transferred).
  // This is the Table40 platform path: library consent/scan is host-side,
  // matching + rendering happen here in the guest.
  var view = '3d';
  var collectionIndex = null;
  var collectionStatus = 'No model library linked yet.';
  var reviewQuery = '';
  var previewSel = null;
  var modelMeshCache = {};
  var cam3d = { yaw: 0.65, pitch: 0.95, dist: 58, tx: 24, ty: 24 };
  var camPrev = { yaw: 0.65, pitch: 0.7, dist: 6 };
  var animHandle = null;
  var activeGL = null;

  function collectionsMod() {
    try { return (typeof N5Rules !== 'undefined' && N5Rules['army-collection']) || null; }
    catch (e) { return null; }
  }
  function cleanModelName(name) {
    return String(name || '').replace(/\[[0-9A-Fa-f]{6}\]/g, '').replace(/\[-]/g, '').trim();
  }
  function modelToken(file) {
    return String(file || '').split('/').pop().replace(/\.[^.]+$/, '');
  }
  function silhouetteBase(s) {
    var map = { 1: 1.0, 2: 1.26, 3: 1.57, 4: 2.17, 5: 1.57, 6: 1.57, 7: 2.17, 8: 2.76 };
    return map[s] || 1.57;
  }

  function buildCollectionIndex(listing) {
    var files = (listing && listing.files) || [];
    var ids = (listing && listing.ids) || [];
    var sizes = (listing && listing.sizes) || [];
    var byName = {}, byToken = {}, textures = {}, models = [];
    files.forEach(function (name, i) {
      var lower = String(name).toLowerCase();
      var rec = { name: name, handle: ids[i], size: sizes[i] || 0 };
      byName[lower] = rec;
      var tok = modelToken(lower);
      if (!byToken[tok]) byToken[tok] = rec;
      if (/\.(png|jpe?g|webp)$/.test(lower)) textures[tok] = name;
    });
    files.forEach(function (name, i) {
      var lower = String(name).toLowerCase();
      if (!/\.obj$/.test(lower)) return;
      var tok = modelToken(lower);
      models.push({
        id: 'm' + models.length,
        name: cleanModelName(modelToken(name).replace(/[_]+/g, ' ')) || name,
        sculpt: name,
        objFile: name,
        textureFile: textures[tok] || null,
        handle: ids[i],
        size: sizes[i] || 0,
      });
    });
    var index = {
      key: listing && listing.key,
      unreadable: !!(listing && listing.unreadable),
      workshop: (listing && listing.workshop) || [],
      files: files, byName: byName, byToken: byToken, models: models,
      modelById: function (id) {
        for (var i = 0; i < models.length; i++) if (models[i].id === id) return models[i];
        return null;
      },
      modelByObjFile: function (objFile) {
        var lower = String(objFile || '').toLowerCase();
        for (var i = 0; i < models.length; i++) if (models[i].objFile.toLowerCase() === lower) return models[i];
        var tok = modelToken(lower);
        for (var j = 0; j < models.length; j++) if (modelToken(models[j].objFile.toLowerCase()) === tok) return models[j];
        return null;
      },
      handleFor: function (objFile) {
        var rec = byName[String(objFile || '').toLowerCase()];
        return rec ? rec.handle : null;
      },
    };
    return index;
  }

  function readBufferByName(name) {
    if (!collectionIndex || !name) return Promise.reject(new Error('no library linked'));
    var handle = collectionIndex.handleFor(name);
    if (handle == null) return Promise.reject(new Error('file not in library: ' + name));
    return request('read', { handle: handle });
  }
  function readTextByName(name) {
    return readBufferByName(name).then(function (buf) {
      return new TextDecoder('utf-8').decode(buf);
    });
  }

  async function enrichCollection() {
    if (!collectionIndex) return '';
    var notes = [];
    function applyCollectionDoc(doc) {
      var applied = 0;
      (doc.models || []).forEach(function (entry) {
        if (!entry || !entry.objFile) return;
        var m = collectionIndex.modelByObjFile(entry.objFile);
        if (!m) return;
        if (entry.name) m.name = cleanModelName(entry.name);
        if (entry.sculpt) m.sculpt = entry.sculpt;
        if (entry.textureFile && collectionIndex.handleFor(entry.textureFile) != null) m.textureFile = entry.textureFile;
        if (entry.unitId != null) m.unitId = entry.unitId;
        if (entry.groupId != null) m.groupId = entry.groupId;
        applied++;
      });
      if (applied) notes.push('collection JSON matched ' + applied + ' model(s)');
    }
    function applyTtsSave(doc) {
      var applied = 0, seen = 0;
      function walk(obj) {
        if (!obj || typeof obj !== 'object' || seen > 6000) return;
        seen++;
        var cm = obj.CustomMesh || {};
        var nick = cleanModelName(obj.Nickname);
        if (cm.MeshURL && nick) {
          var tok = modelToken(cm.MeshURL).toLowerCase();
          var m = null;
          for (var i = 0; i < collectionIndex.models.length; i++) {
            if (modelToken(collectionIndex.models[i].objFile.toLowerCase()) === tok) { m = collectionIndex.models[i]; break; }
          }
          if (m) { m.name = nick; applied++; }
        }
        (obj.ContainedObjects || []).forEach(walk);
        if (obj.States) Object.keys(obj.States).forEach(function (k) { walk(obj.States[k]); });
      }
      (doc.ObjectStates || []).forEach(walk);
      if (applied) notes.push('TTS save names matched ' + applied + ' model(s)');
    }
    // Workshop samples first (host already sampled the text; only complete
    // JSON parses are usable, partial samples are skipped safely).
    (collectionIndex.workshop || []).forEach(function (w) {
      try {
        var doc = JSON.parse(w.sample);
        if (doc && Array.isArray(doc.models)) applyCollectionDoc(doc);
      } catch (e) { /* partial sample */ }
    });
    // Then read a few small JSON files outright (collection JSON / TTS saves).
    var jsonFiles = collectionIndex.files.filter(function (n) {
      return /\.json$/i.test(n);
    }).sort(function (a, b) {
      // Model/save JSONs (TTS exports) first, then smallest: the enrichment
      // only reads a few files whole, so prioritise likely name sources.
      var pa = /model|save|infinity/i.test(a) ? 0 : 1;
      var pb = /model|save|infinity/i.test(b) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      var sa = (collectionIndex.byName[a.toLowerCase()] || {}).size || 0;
      var sb = (collectionIndex.byName[b.toLowerCase()] || {}).size || 0;
      return sa - sb;
    }).slice(0, 6);
    for (var i = 0; i < jsonFiles.length; i++) {
      try {
        var text = await readTextByName(jsonFiles[i]);
        var doc2 = JSON.parse(text);
        if (Array.isArray(doc2.models)) applyCollectionDoc(doc2);
        else if (Array.isArray(doc2.ObjectStates)) applyTtsSave(doc2);
      } catch (e) { /* unreadable/not JSON — skip */ }
    }
    return notes.length ? ' · ' + notes.join('; ') : '';
  }

  async function adoptListing(listing, label) {
    collectionIndex = buildCollectionIndex(listing);
    var extra = '';
    try { extra = await enrichCollection(); } catch (e) { extra = ' (JSON enrichment skipped: ' + e.message + ')'; }
    collectionStatus = label + ': ' + collectionIndex.models.length + ' OBJ model(s) indexed' +
      (collectionIndex.unreadable ? ', some files unreadable' : '') + extra + '.';
    commit('Model library: ' + collectionStatus);
  }
  async function doDiscover(pickFolder) {
    try {
      var listing = await request(pickFolder ? 'pick' : 'discover', { memory: true });
      await adoptListing(listing, pickFolder ? 'Folder linked' : 'Library scanned');
    } catch (e) {
      collectionStatus = 'Library request failed: ' + e.message;
      commit(collectionStatus);
    }
  }
  async function doResume() {
    try {
      var listing = await request('resumeCollection', {});
      await adoptListing(listing, 'Saved library resumed');
    } catch (e) {
      collectionStatus = 'No saved library to resume (' + e.message + ').';
      commit(collectionStatus);
    }
  }
  async function doForget() {
    try { await request('forgetCollection', {}); } catch (e) { /* already gone */ }
    collectionIndex = null;
    modelMeshCache = {};
    previewSel = null;
    closeGL();
    collectionStatus = 'Library forgotten. Your files on disk are untouched.';
    commit(collectionStatus);
  }

  function reviewRows() {
    var C = collectionsMod();
    if (!state) return [];
    if (!collectionIndex || !C) {
      return state.units.map(function (u) {
        return { unit: u, status: 'nolib', model: null, suggestions: [] };
      });
    }
    var assignments = {};
    state.units.forEach(function (u) {
      if (u.modelBinding && u.modelBinding.modelId) assignments[u.id] = u.modelBinding.modelId;
    });
    var res = C.matchArmyToCollection(state.units, collectionIndex, { assignments: assignments });
    var byUnit = {};
    (res.results || []).forEach(function (r) { byUnit[r.unitKey] = r; });
    return state.units.map(function (u) {
      var row = byUnit[u.id] || { unit: u, status: 'missing', model: null, suggestions: [] };
      if (!row.suggestions || !row.suggestions.length) {
        try { row.suggestions = C.suggestModels(collectionIndex, u, { query: reviewQuery, max: 20 }); }
        catch (e) { row.suggestions = []; }
      }
      return row;
    });
  }

  function renderModels() {
    var caps = (initData && initData.capabilities) || {};
    var rowsHtml = '';
    if (!collectionIndex) {
      rowsHtml = '<p style="color:#94a3b8">Link a library to review sculpts. Table40-style folder shape: <code>Workshop/*.json</code>, <code>Models/*.obj</code>, <code>Images/*</code> — or use Scan for the usual locations. Files stay on this device; the host asks your permission first.</p>';
    } else {
      var rows = reviewRows();
      rowsHtml = rows.map(function (row) {
        var u = row.unit;
        var assigned = u.modelBinding ? collectionIndex.modelByObjFile(u.modelBinding.objFile) : null;
        var chip = row.status === 'matched' ? '<span style="color:#4ade80">matched</span>'
          : row.status === 'stand-in' ? '<span style="color:#fbbf24">stand-in</span>'
          : row.status === 'missing' ? '<span style="color:#f87171">missing</span>'
          : '<span style="color:#94a3b8">no library</span>';
        var opts = '<option value="">Counter (no model)</option>';
        var seen = {};
        function addOpt(model, label) {
          if (!model || seen[model.id]) return;
          seen[model.id] = true;
          opts += '<option value="' + esc(model.id) + '"' +
            (assigned && assigned.id === model.id ? ' selected' : '') + '>' + esc(label) + '</option>';
        }
        if (assigned) addOpt(assigned, assigned.name + ' — ' + assigned.objFile + ' (current)');
        (row.suggestions || []).forEach(function (s) {
          addOpt(s.model, s.model.name + ' · ' + Math.round((s.score || 0) * 100) + '%');
        });
        var previewBtn = assigned
          ? '<button type="button" data-action="preview-model" data-unit="' + esc(u.id) + '">Preview 3D</button>' : '';
        return '<div style="border:1px solid #334155;border-radius:8px;padding:8px;margin:6px 0">' +
          '<strong>' + esc(u.name) + '</strong> <span style="color:#94a3b8">Player ' + u.side +
          (u.points != null ? ' · ' + u.points + ' pts' : '') + (u.weapon ? ' · ' + esc(u.weapon) : '') + '</span> ' + chip +
          ' <select id="n5-model-for-' + esc(u.id) + '">' + opts + '</select> ' + previewBtn + '</div>';
      }).join('');
      if (!rows.length) rowsHtml = '<p style="color:#94a3b8">No units on the table yet — import an army or add troopers first.</p>';
    }
    var previewHtml = '';
    if (previewSel && previewSel.model) {
      previewHtml = '<div style="border:1px solid #475569;border-radius:8px;padding:8px;margin:8px 0">' +
        '<strong>3D preview:</strong> ' + esc(previewSel.model.name) + ' <span style="color:#94a3b8">(' +
        esc(previewSel.model.objFile) + (previewSel.model.textureFile ? ' + ' + esc(previewSel.model.textureFile) : '') +
        ')</span> <button type="button" data-action="preview-close">Close</button>' +
        '<div style="color:#64748b;font-size:12px">Drag to orbit · wheel to zoom</div>' +
        '<canvas id="n5-preview3d" width="900" height="620" style="width:min(94vw,760px);aspect-ratio:900/620;display:block;margin:6px auto;touch-action:none;background:#1f2937;border-radius:8px"></canvas>' +
        '<div id="n5-preview-status" style="color:#94a3b8;font-size:12px"></div></div>';
    }
    mount.innerHTML =
      '<div style="font-family:sans-serif;color:#e2e8f0;padding:12px;max-width:980px;margin:0 auto">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<h1 style="margin:4px 0;font-size:20px">Armies — Model collections</h1>' +
      '<span style="color:#94a3b8;font-size:12px">' + esc(collectionStatus) + '</span></div>' +
      '<div style="margin:8px 0;display:flex;gap:6px;flex-wrap:wrap">' +
      '<button type="button" data-action="lib-discover">Scan library</button>' +
      '<button type="button" data-action="lib-pick">Choose folder…</button>' +
      '<button type="button" data-action="lib-resume"' + (caps.linkedCollection || caps.collectionMemory ? '' : ' disabled') + '>Resume saved library</button>' +
      '<button type="button" data-action="lib-forget"' + (collectionIndex ? '' : ' disabled') + '>Forget library</button>' +
      '<button type="button" data-action="view-table">Back to table</button></div>' +
      '<div style="color:#94a3b8;font-size:13px">Search suggestions: <input id="n5-review-q" value="' + esc(reviewQuery) + '" placeholder="name or weapon" style="width:220px"> ' +
      (collectionIndex ? collectionIndex.models.length + ' OBJ model(s) in library.' : '') + '</div>' +
      previewHtml + rowsHtml + '</div>';
    if (previewSel) startPreview3D();
  }

  // ---- OBJ/texture loading (textured, like Table40 collections) ----
  function parseOBJ(text) {
    var verts = [], uvs = [], norms = [];
    var pos = [], uv = [], nor = [], groups = [];
    var materials = [{ kd: [0.62, 0.65, 0.7], map: null, name: null }];
    var matByName = { '': 0 };
    var curMat = 0, curStart = 0;
    function vert(idx) {
      var i = idx < 0 ? verts.length / 3 + idx : idx - 1;
      return [verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]];
    }
    function pushTri(a, b, c) {
      var pa = vert(a[0]), pb = vert(b[0]), pc = vert(c[0]);
      var ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
      var vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var na = a[2] > 0 ? norms.slice((a[2] - 1) * 3, (a[2] - 1) * 3 + 3) : [nx, ny, nz];
      var nb = b[2] > 0 ? norms.slice((b[2] - 1) * 3, (b[2] - 1) * 3 + 3) : [nx, ny, nz];
      var nc = c[2] > 0 ? norms.slice((c[2] - 1) * 3, (c[2] - 1) * 3 + 3) : [nx, ny, nz];
      [pa, pb, pc].forEach(function (p) { pos.push(p[0], p[1], p[2]); });
      [na, nb, nc].forEach(function (n) {
        var l = Math.hypot(n[0], n[1], n[2]) || 1;
        nor.push(n[0] / l, n[1] / l, n[2] / l);
      });
      var tabs = [a, b, c];
      for (var i = 0; i < 3; i++) {
        var t = tabs[i][1];
        if (t > 0 && uvs.length >= t * 2) uv.push(uvs[(t - 1) * 2], uvs[(t - 1) * 2 + 1]);
        else uv.push(0, 0);
      }
    }
    var lines = String(text).split(/\r?\n/);
    for (var li = 0; li < lines.length; li++) {
      var parts = lines[li].trim().split(/\s+/);
      if (!parts[0]) continue;
      if (parts[0] === 'v') verts.push(+parts[1], +parts[2], +parts[3]);
      else if (parts[0] === 'vt') uvs.push(+parts[1], +(parts[2] || 0));
      else if (parts[0] === 'vn') norms.push(+parts[1], +parts[2], +parts[3]);
      else if (parts[0] === 'usemtl') {
        if (pos.length / 3 > curStart) groups.push({ mat: curMat, start: curStart, count: pos.length / 3 - curStart });
        var name = parts.slice(1).join(' ');
        if (matByName[name] == null) { matByName[name] = materials.length; materials.push({ kd: [0.62, 0.65, 0.7], map: null, name: name }); }
        curMat = matByName[name];
        curStart = pos.length / 3;
      } else if (parts[0] === 'f') {
        var face = parts.slice(1).map(function (tok) {
          var bits = tok.split('/');
          return [parseInt(bits[0], 10) || 0, parseInt(bits[1], 10) || 0, parseInt(bits[2], 10) || 0];
        }).filter(function (f) { return f[0] !== 0; });
        for (var i = 1; i + 1 < face.length; i++) pushTri(face[0], face[i], face[i + 1]);
      }
    }
    if (pos.length / 3 > curStart) groups.push({ mat: curMat, start: curStart, count: pos.length / 3 - curStart });
    if (!pos.length) throw new Error('OBJ has no faces');
    return { pos: pos, uv: uv, nor: nor, groups: groups, materials: materials };
  }
  function parseMTL(text) {
    var mats = {}, cur = null;
    String(text).split(/\r?\n/).forEach(function (line) {
      var parts = line.trim().split(/\s+/);
      if (parts[0] === 'newmtl') { cur = parts[1]; mats[cur] = mats[cur] || { kd: [0.62, 0.65, 0.7], map: null, name: cur }; }
      else if (cur && parts[0] === 'Kd') mats[cur].kd = [+parts[1] || 0.6, +parts[2] || 0.6, +parts[3] || 0.6];
      else if (cur && parts[0] === 'map_Kd') mats[cur].map = parts[parts.length - 1];
    });
    return mats;
  }
  function buildRenderMesh(parsed, mtl) {
    if (mtl) {
      parsed.materials.forEach(function (m) {
        var found = m.name && mtl[m.name];
        if (found) { m.kd = found.kd; m.map = found.map; }
      });
    }
    var minX = 1e9, maxX = -1e9, minY = 1e9, minZ = 1e9, maxZ = -1e9;
    for (var i = 0; i < parsed.pos.length; i += 3) {
      minX = Math.min(minX, parsed.pos[i]); maxX = Math.max(maxX, parsed.pos[i]);
      minY = Math.min(minY, parsed.pos[i + 1]);
      minZ = Math.min(minZ, parsed.pos[i + 2]); maxZ = Math.max(maxZ, parsed.pos[i + 2]);
    }
    var span = Math.max(maxX - minX, maxZ - minZ, 1e-6);
    var cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    var s = 1 / span;
    var pos = parsed.pos.map(function (v, i) {
      return i % 3 === 1 ? (v - minY) * s : i % 3 === 0 ? (v - cx) * s : (v - cz) * s;
    });
    var heightUnits = 0;
    for (i = 1; i < pos.length; i += 3) heightUnits = Math.max(heightUnits, pos[i]);
    return { pos: pos, uv: parsed.uv, nor: parsed.nor, groups: parsed.groups, materials: parsed.materials, heightUnits: heightUnits };
  }
  function loadModelMesh(model) {
    var key = model.objFile + '|' + (model.textureFile || '');
    if (modelMeshCache[key]) return Promise.resolve(modelMeshCache[key]);
    var entry = { ready: false, mesh: null, texUrls: {}, error: '', started: true };
    modelMeshCache[key] = entry;
    return (async function () {
      try {
        var objText = await readTextByName(model.objFile);
        if (!objText) throw new Error('OBJ not in library index');
        var mtl = null;
        var m = objText.match(/^\s*mtllib\s+(\S+)/m);
        if (m) { try { mtl = parseMTL(await readTextByName(m[1])); } catch (e) { /* optional */ } }
        entry.mesh = buildRenderMesh(parseOBJ(objText), mtl);
        var urls = new Set();
        entry.mesh.materials.forEach(function (mat) { if (mat.map) urls.add(mat.map); });
        if (model.textureFile && !urls.size) urls.add(model.textureFile);
        urls.forEach(function (file) {
          var idx = collectionIndex ? collectionIndex.modelByObjFile(file) : null;
          var texFile = (idx && idx.textureFile) || (collectionIndex && collectionIndex.handleFor(file) != null ? file : null) ||
            (/\.(png|jpe?g|webp)$/i.test(file) ? file : model.textureFile);
          if (!texFile) return;
          readBufferByName(texFile).then(function (buf) {
            entry.texUrls[file] = URL.createObjectURL(new Blob([buf]));
            entry.texUrls[texFile] = entry.texUrls[file];
          }).catch(function () { /* colour fallback */ });
        });
        entry.ready = true;
      } catch (e) { entry.error = e.message; }
      return entry;
    })();
  }

  // ---- minimal WebGL renderer (textured meshes + generated primitives) ----
  function mat4Identity() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
  function mat4Mul(a, b) {
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      var v = 0;
      for (var k = 0; k < 4; k++) v += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = v;
    }
    return o;
  }
  function mat4Perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return [f / aspect,0,0,0, 0,f,0,0, 0,0,(far + near) * nf,-1, 0,0,2 * far * near * nf,0];
  }
  function mat4LookAt(eye, center, up) {
    function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
    function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
    var z = norm([eye[0]-center[0], eye[1]-center[1], eye[2]-center[2]]);
    var x = norm(cross(up, z));
    var y = cross(z, x);
    return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
      -(x[0]*eye[0]+x[1]*eye[1]+x[2]*eye[2]), -(y[0]*eye[0]+y[1]*eye[1]+y[2]*eye[2]), -(z[0]*eye[0]+z[1]*eye[1]+z[2]*eye[2]), 1];
  }
  function mat4TRS(tx, ty, tz, ry, s) {
    var c = Math.cos(ry), sn = Math.sin(ry);
    return [c*s,0,-sn*s,0, 0,s,0,0, sn*s,0,c*s,0, tx,ty,tz,1];
  }
  function glProgram(gl) {
    var vs = 'attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aUv;' +
      'uniform mat4 uMVP; uniform mat4 uModel;' +
      'varying vec3 vNor; varying vec2 vUv; varying vec3 vWp;' +
      'void main(){ vNor = mat3(uModel) * aNor; vUv = aUv; vec4 wp = uModel * vec4(aPos,1.0); vWp = wp.xyz; gl_Position = uMVP * vec4(aPos,1.0); }';
    var fs = 'precision mediump float;' +
      'varying vec3 vNor; varying vec2 vUv; varying vec3 vWp;' +
      'uniform vec3 uColor; uniform float uAlpha; uniform sampler2D uTex; uniform float uUseTex; uniform float uAmbient;' +
      'uniform vec3 uFogColor; uniform float uFogAmt; uniform vec3 uCamPos;' +
      'void main(){ vec3 n = normalize(vNor); vec3 l = normalize(vec3(0.45,0.8,0.55));' +
      'float d = max(dot(n,l),0.0); vec3 base = uColor;' +
      'if(uUseTex > 0.5){ base *= texture2D(uTex, vUv).rgb * 2.2; }' +
      'vec3 lit = base * (uAmbient + (1.0 - uAmbient) * d);' +
      'float fd = distance(vWp, uCamPos); float ff = smoothstep(45.0, 150.0, fd) * uFogAmt;' +
      'gl_FragColor = vec4(mix(lit, uFogColor, ff), uAlpha); }';
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    return p;
  }
  function closeGL() {
    if (animHandle) { cancelAnimationFrame(animHandle); animHandle = null; }
    if (activeGL) {
      try { var ext = activeGL.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {}
      activeGL = null;
    }
  }
  function getGL(canvas) {
    if (activeGL && activeGL.canvas === canvas) return activeGL;
    closeGL();
    var gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) return null;
    var prog = glProgram(gl);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    var aNor = gl.getAttribLocation(prog, 'aNor');
    var aUv = gl.getAttribLocation(prog, 'aUv');
    activeGL = {
      canvas: canvas, gl: gl, prog: prog,
      loc: {
        aPos: aPos, aNor: aNor, aUv: aUv,
        uMVP: gl.getUniformLocation(prog, 'uMVP'), uModel: gl.getUniformLocation(prog, 'uModel'),
        uColor: gl.getUniformLocation(prog, 'uColor'), uAlpha: gl.getUniformLocation(prog, 'uAlpha'),
        uTex: gl.getUniformLocation(prog, 'uTex'), uUseTex: gl.getUniformLocation(prog, 'uUseTex'),
        uAmbient: gl.getUniformLocation(prog, 'uAmbient'),
        uFogColor: gl.getUniformLocation(prog, 'uFogColor'),
        uFogAmt: gl.getUniformLocation(prog, 'uFogAmt'),
        uCamPos: gl.getUniformLocation(prog, 'uCamPos'),
      },
      buffers: new WeakMap(), textures: {},
    };
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return activeGL;
  }
  function glBuffers(ctx, mesh) {
    var buf = ctx.buffers.get(mesh);
    if (buf) return buf;
    var gl = ctx.gl;
    function mb(arr) {
      var b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      return b;
    }
    buf = { pos: mb(mesh.pos), nor: mb(mesh.nor), uv: mb(mesh.uv) };
    ctx.buffers.set(mesh, buf);
    return buf;
  }
  function glTexture(ctx, url) {
    if (!url) return null;
    var tex = ctx.textures[url];
    if (tex === 'loading' || tex) return tex === 'loading' ? null : tex;
    ctx.textures[url] = 'loading';
    var img = new Image();
    img.onload = function () {
      var gl = ctx.gl;
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      ctx.textures[url] = t;
    };
    img.onerror = function () { delete ctx.textures[url]; };
    img.src = url;
    return null;
  }
  function drawMesh(ctx, mesh, model, vp, opts) {
    opts = opts || {};
    var gl = ctx.gl, L = ctx.loc;
    var buf = glBuffers(ctx, mesh);
    gl.useProgram(ctx.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos);
    gl.enableVertexAttribArray(L.aPos); gl.vertexAttribPointer(L.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.nor);
    gl.enableVertexAttribArray(L.aNor); gl.vertexAttribPointer(L.aNor, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.uv);
    gl.enableVertexAttribArray(L.aUv); gl.vertexAttribPointer(L.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(L.uMVP, false, mat4Mul(vp, model));
    gl.uniformMatrix4fv(L.uModel, false, model);
    gl.uniform1f(L.uAlpha, opts.alpha != null ? opts.alpha : 1);
    mesh.groups.forEach(function (g) {
      var mat = mesh.materials[g.mat] || mesh.materials[0] || { kd: [0.6, 0.6, 0.6] };
      var tex = null;
      if (opts.textureUrl) tex = glTexture(ctx, opts.textureUrl);
      else if (opts.textures && mat.map) tex = glTexture(ctx, opts.textures[mat.map]);
      else if (opts.textures && opts.textureFile && opts.textures[opts.textureFile]) tex = glTexture(ctx, opts.textures[opts.textureFile]);
      var col = opts.color || mat.kd || [0.6, 0.6, 0.6];
      var useTex = tex ? 1 : 0;
      if (tex) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(L.uTex, 0);
        // Textures are authored ~0..1 sRGB; keep material colour near white.
        col = [1, 1, 1];
      }
      gl.uniform3f(L.uColor, col[0], col[1], col[2]);
      gl.uniform1f(L.uUseTex, useTex);
      if (L.uAmbient) gl.uniform1f(L.uAmbient, opts.ambient != null ? opts.ambient : curAmbient);
      if (L.uFogColor) gl.uniform3f(L.uFogColor, curFogColor[0], curFogColor[1], curFogColor[2]);
      if (L.uFogAmt) gl.uniform1f(L.uFogAmt, opts.fogAmt != null ? opts.fogAmt : curFogAmt);
      if (L.uCamPos) gl.uniform3f(L.uCamPos, curCamPos[0], curCamPos[1], curCamPos[2]);
      gl.drawArrays(gl.TRIANGLES, g.start, g.count);
    });
  }
  function colorMesh(mat) { return { pos: [], nor: [], uv: [], groups: [{ mat: 0, start: 0, count: 0 }], materials: [mat] }; }
  function pushQuad(m, a, b, c, d, n) {
    [a, b, c, a, c, d].forEach(function (p) { m.pos.push(p[0], p[1], p[2]); m.nor.push(n[0], n[1], n[2]); m.uv.push(0, 0); });
  }
  function genBox(w, h, d) {
    var m = colorMesh({ kd: [0.6, 0.6, 0.6] });
    var x = w / 2, y = h / 2, z = d / 2;
    pushQuad(m, [-x,y,-z],[x,y,-z],[x,y,z],[-x,y,z],[0,1,0]);
    pushQuad(m, [-x,-y,z],[x,-y,z],[x,-y,-z],[-x,-y,-z],[0,-1,0]);
    pushQuad(m, [-x,-y,z],[-x,y,z],[-x,y,-z],[-x,-y,-z],[-1,0,0]);
    pushQuad(m, [x,-y,-z],[x,y,-z],[x,y,z],[x,-y,z],[1,0,0]);
    pushQuad(m, [-x,-y,-z],[-x,y,-z],[x,y,-z],[x,-y,-z],[0,0,-1]);
    pushQuad(m, [x,-y,z],[x,y,z],[-x,y,z],[-x,-y,z],[0,0,1]);
    m.groups[0].count = m.pos.length / 3;
    return m;
  }
  function genCylinder(rTop, rBot, h, seg) {
    var m = colorMesh({ kd: [0.6, 0.6, 0.6] });
    seg = seg || 18;
    for (var i = 0; i < seg; i++) {
      var a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      var x0 = Math.cos(a0), z0 = Math.sin(a0), x1 = Math.cos(a1), z1 = Math.sin(a1);
      var nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
      pushQuad(m, [x0*rBot,-h/2,z0*rBot],[x1*rBot,-h/2,z1*rBot],[x1*rTop,h/2,z1*rTop],[x0*rTop,h/2,z0*rTop],[nx,0,nz]);
      // top cap fan
      m.pos.push(0,h/2,0, x1*rTop,h/2,z1*rTop, x0*rTop,h/2,z0*rTop);
      for (var k = 0; k < 3; k++) m.nor.push(0, 1, 0);
      for (k = 0; k < 3; k++) m.uv.push(0, 0);
    }
    m.groups[0].count = m.pos.length / 3;
    return m;
  }
  function genSphere(r, rings, segs) {
    var m = colorMesh({ kd: [0.6, 0.6, 0.6] });
    rings = rings || 8; segs = segs || 12;
    for (var i = 0; i < rings; i++) {
      var p0 = i / rings * Math.PI, p1 = (i + 1) / rings * Math.PI;
      for (var j = 0; j < segs; j++) {
        var t0 = j / segs * Math.PI * 2, t1 = (j + 1) / segs * Math.PI * 2;
        function pt(p, t) { return [r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)]; }
        function nm(p, t) { var q = pt(p, t); var l = Math.hypot(q[0], q[1], q[2]) || 1; return [q[0]/l, q[1]/l, q[2]/l]; }
        var quad = [pt(p1,t0), pt(p1,t1), pt(p0,t1), pt(p0,t0)];
        var nrms = [nm(p1,t0), nm(p1,t1), nm(p0,t1), nm(p0,t0)];
        [quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]].forEach(function (q, idx2) {
          m.pos.push(q[0], q[1], q[2]);
          var map2 = [0,1,2,0,2,3][idx2];
          m.nor.push(nrms[map2][0], nrms[map2][1], nrms[map2][2]);
          m.uv.push(0, 0);
        });
      }
    }
    m.groups[0].count = m.pos.length / 3;
    return m;
  }
  var PRIM = { box: null, cyl: null, cone: null, sphere: null, pawnBase: null };
  function prims() {
    if (!PRIM.box) {
      PRIM.box = genBox(1, 1, 1);
      PRIM.cyl = genCylinder(0.5, 0.5, 1, 20);
      PRIM.cone = genCylinder(0.06, 0.32, 1, 16);
      PRIM.sphere = genSphere(0.5, 8, 12);
      PRIM.texbox = genBoxUV(1, 1, 1, { kd: [0.5, 0.53, 0.58], map: 'facadeA' }, { kd: [0.35, 0.38, 0.42], map: 'roof' }, 1);
    }
    return PRIM;
  }

  // ---- procedural canvas textures + UV box geometry (no stretched flat colours) ----
  var curAmbient = 0.42;
  var curFogColor = [0.05, 0.08, 0.15];
  var curFogAmt = 0.4;
  var curCamPos = [0, 30, 60];
  var hexTiles = [];
  var GUEST_TEX = null;
  function canvasTex(w, h, fn) {
    try {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      fn(c.getContext('2d'), w, h);
      return c.toDataURL('image/png');
    } catch (e) { return null; }
  }
  function speckle(g, w, h, n, cols, sz) {
    for (var i = 0; i < n; i++) {
      g.fillStyle = cols[(Math.random() * cols.length) | 0];
      g.globalAlpha = 0.04 + Math.random() * 0.13;
      var s = sz * (0.4 + Math.random());
      g.fillRect(Math.random() * w, Math.random() * h, s, s);
    }
    g.globalAlpha = 1;
  }
  function guestTextures() {
    if (GUEST_TEX) return GUEST_TEX;
    var T = {};
    T.asphalt = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#333945'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 2600, ['#454e5e', '#272d38', '#3d4452', '#565f6e'], 2.2);
      g.globalAlpha = 0.16; g.fillStyle = '#1d222b';
      for (var i = 0; i < 7; i++) {
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, 18 + Math.random() * 42, 10 + Math.random() * 24, Math.random() * 3, 0, 7);
        g.fill();
      }
      g.globalAlpha = 0.25; g.strokeStyle = '#20252f'; g.lineWidth = 2;
      g.strokeRect(1, 1, w - 2, h - 2);
      g.globalAlpha = 1;
    });
    function facadeTex(base, litRatio, neon, neonX) {
      return canvasTex(256, 256, function (g, w, h) {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        speckle(g, w, h, 900, ['rgba(255,255,255,.5)', 'rgba(20,24,30,.5)', 'rgba(160,170,182,.5)'], 2);
        g.strokeStyle = 'rgba(30,34,40,.55)'; g.lineWidth = 2;
        for (var x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (var y = 0; y <= h; y += 52) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        for (var cx = 0; cx < 4; cx++) for (var cy = 0; cy < 5; cy++) {
          var lit = Math.random() < litRatio;
          g.fillStyle = lit ? (Math.random() < 0.7 ? '#f2c169' : '#bcd9f2') : '#222933';
          g.fillRect(10 + cx * 64, 10 + cy * 52, 44, 32);
          g.fillStyle = 'rgba(255,255,255,.14)';
          g.fillRect(10 + cx * 64, 10 + cy * 52, 44, 5);
        }
        if (neon) {
          g.fillStyle = neon;
          for (var ny = 6; ny < h - 10; ny += 26) g.fillRect(neonX, ny, 16, 18);
          g.fillStyle = 'rgba(255,255,255,.35)';
          for (var ny2 = 6; ny2 < h - 10; ny2 += 26) g.fillRect(neonX + 3, ny2 + 3, 10, 4);
        }
        var grad = g.createLinearGradient(0, h - 40, 0, h);
        grad.addColorStop(0, 'rgba(20,22,26,0)');
        grad.addColorStop(1, 'rgba(20,22,26,.45)');
        g.fillStyle = grad; g.fillRect(0, h - 40, w, 40);
      });
    }
    T.facadeA = facadeTex('#767d88', 0.34, null, 0);
    T.facadeB = facadeTex('#5f6a76', 0.22, '#37e0ff', 202);
    T.facadeC = facadeTex('#7d6a5c', 0.45, '#ff9a3c', 28);
    T.roof = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#39404a'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 1600, ['#454c57', '#2e343d', '#4c545f'], 2);
      g.strokeStyle = 'rgba(180,190,205,.35)'; g.lineWidth = 6;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.strokeStyle = 'rgba(15,18,22,.4)'; g.lineWidth = 2;
      g.strokeRect(14, 14, w - 28, h - 28);
    });
    function containerTex(base, dark) {
      return canvasTex(256, 256, function (g, w, h) {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        for (var x = 0; x < w; x += 16) {
          g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 7, h);
          g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x + 7, 0, 3, h);
        }
        g.fillStyle = dark; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
        g.fillRect(w - 58, 14, 3, h - 28); g.fillRect(w - 30, 14, 3, h - 28);
        speckle(g, w, h, 500, ['rgba(40,30,20,.5)', 'rgba(255,255,255,.4)'], 3);
      });
    }
    T.containerRed = containerTex('#8a4a3a', '#5d3126');
    T.containerBlue = containerTex('#3e5a78', '#2a3f55');
    T.containerOlive = containerTex('#5c6142', '#3d402c');
    T.barrier = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h);
      speckle(g, w, h, 800, ['#a8aeb4', '#8a9096', '#7d848a'], 2);
      g.strokeStyle = 'rgba(40,44,50,.6)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      for (var x = 0; x <= w; x += 86) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      g.save(); g.beginPath(); g.rect(0, h - 34, w, 34); g.clip();
      for (var sx = -40; sx < w + 40; sx += 36) {
        g.fillStyle = '#d8a71c';
        g.beginPath();
        g.moveTo(sx, h); g.lineTo(sx + 18, h - 34); g.lineTo(sx + 36, h - 34); g.lineTo(sx + 18, h);
        g.fill();
      }
      g.restore();
    });
    T.ruin = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#857a6d'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(45,40,34,.55)'; g.lineWidth = 2;
      for (var y = 0, row = 0; y < h; y += 26, row++) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
        for (var x = (row % 2) * 32; x < w; x += 64) {
          g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 26); g.stroke();
        }
      }
      speckle(g, w, h, 700, ['#94897c', '#766c60', '#6b6257'], 3);
    });
    T.wood = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#6e4f33'; g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 42) {
        g.fillStyle = 'rgba(30,20,12,.55)'; g.fillRect(0, y, w, 3);
        g.fillStyle = 'rgba(255,220,170,.08)'; g.fillRect(0, y + 3, w, 3);
      }
      for (var i = 0; i < 220; i++) {
        g.strokeStyle = Math.random() < 0.5 ? 'rgba(46,32,18,.16)' : 'rgba(214,178,128,.14)';
        g.lineWidth = 1 + Math.random() * 1.5;
        var yy = Math.random() * h;
        g.beginPath(); g.moveTo(0, yy);
        g.bezierCurveTo(w * 0.3, yy + (Math.random() * 6 - 3), w * 0.7, yy + (Math.random() * 6 - 3), w, yy);
        g.stroke();
      }
      g.fillStyle = 'rgba(40,26,14,.5)';
      for (var k = 0; k < 5; k++) {
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, 4 + Math.random() * 5, 2.5 + Math.random() * 3, 0, 0, 7);
        g.fill();
      }
    });
    T.skyline = canvasTex(512, 256, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0a1224');
      grad.addColorStop(0.55, '#182a47');
      grad.addColorStop(0.8, '#24365a');
      grad.addColorStop(1, '#101a2e');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(200,220,255,.5)';
      for (var s2 = 0; s2 < 130; s2++) g.fillRect(Math.random() * w, Math.random() * h * 0.4, 1.4, 1.4);
      var bx = -10;
      while (bx < w) {
        var bw2 = 22 + Math.random() * 46;
        var bh2 = h * (0.35 + Math.random() * 0.5);
        var by = h - bh2;
        g.fillStyle = Math.random() < 0.5 ? '#0b1120' : '#0e1626';
        g.fillRect(bx, by, bw2, bh2);
        for (var wy = by + 6; wy < h - 8; wy += 9) {
          for (var wx = bx + 4; wx < bx + bw2 - 5; wx += 8) {
            if (Math.random() < 0.32) {
              g.fillStyle = Math.random() < 0.72 ? 'rgba(242,193,105,.9)' : 'rgba(188,217,242,.9)';
              g.fillRect(wx, wy, 3.4, 4.6);
            }
          }
        }
        bx += bw2 + 2 + Math.random() * 6;
      }
      var haze = g.createLinearGradient(0, h - 60, 0, h);
      haze.addColorStop(0, 'rgba(120,150,190,0)');
      haze.addColorStop(1, 'rgba(120,150,190,.22)');
      g.fillStyle = haze; g.fillRect(0, h - 60, w, 60);
    });
    function hexTex(label, fg) {
      return canvasTex(256, 256, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#10151d';
        g.beginPath();
        for (var i = 0; i < 6; i++) {
          var a = i / 6 * Math.PI * 2 + Math.PI / 6;
          var px = 128 + Math.cos(a) * 122, py = 128 + Math.sin(a) * 122;
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath(); g.fill();
        g.strokeStyle = fg; g.lineWidth = 7; g.stroke();
        g.fillStyle = '#e2e8f0';
        g.font = 'bold ' + (label.length > 5 ? 36 : 44) + 'px sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(label, 128, 134);
      });
    }
    T.hexHELP = hexTex('HELP', '#facc15');
    T.hexMAPS = hexTex('MAPS', '#38bdf8');
    T.hexMODELS = hexTex('MODELS', '#f472b6');
    T.hexREFERENCE = hexTex('REF', '#4ade80');
    T.hexTERRAIN = hexTex('TERRAIN', '#fb923c');
    GUEST_TEX = T;
    return T;
  }

  function pushQuadUV(m, a, b, c, d, n, u0, v0, u1, v1) {
    var pts = [a, b, c, a, c, d];
    var uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v0], [u1, v1], [u0, v1]];
    for (var i = 0; i < 6; i++) {
      m.pos.push(pts[i][0], pts[i][1], pts[i][2]);
      m.nor.push(n[0], n[1], n[2]);
      m.uv.push(uvs[i][0], uvs[i][1]);
    }
  }
  function genBoxUV(w, h, d, side, top, rep) {
    var m = { pos: [], nor: [], uv: [], groups: [], materials: [side, top] };
    var x = w / 2, y = h / 2, z = d / 2;
    var repX = Math.max(1, Math.round(w / 6)), repZ = Math.max(1, Math.round(d / 6));
    rep = rep || 1;
    pushQuadUV(m, [-x,-y,z],[-x,y,z],[-x,y,-z],[-x,-y,-z],[-1,0,0], 0, 0, repZ, 1);
    pushQuadUV(m, [x,-y,-z],[x,y,-z],[x,y,z],[x,-y,z],[1,0,0], 0, 0, repZ, 1);
    pushQuadUV(m, [-x,-y,-z],[-x,y,-z],[x,y,-z],[x,-y,-z],[0,0,-1], 0, 0, repX, 1);
    pushQuadUV(m, [x,-y,z],[x,y,z],[-x,y,z],[-x,-y,z],[0,0,1], 0, 0, repX, 1);
    pushQuadUV(m, [-x,y,-z],[x,y,-z],[x,y,z],[-x,y,z],[0,1,0], 0, 0, rep, rep);
    pushQuadUV(m, [-x,-y,z],[x,-y,z],[x,-y,-z],[-x,-y,-z],[0,-1,0], 0, 0, 1, 1);
    m.groups = [{ mat: 0, start: 0, count: 24 }, { mat: 1, start: 24, count: 6 }, { mat: 0, start: 30, count: 6 }];
    return m;
  }
  var TERRAIN_CACHE = {};
  var GROUND_CACHE = {};
  function terrainMesh(kind, w, h, th) {
    var key = kind + '|' + Math.round(w * 2) + '|' + Math.round(h * 2) + '|' + Math.round(th * 2);
    if (TERRAIN_CACHE[key]) return TERRAIN_CACHE[key];
    var m;
    if (kind === 'building') {
      var fname = ['facadeA', 'facadeB', 'facadeC'][(((w * 7 + h * 13) | 0) % 3 + 3) % 3];
      m = genBoxUV(w, th, h, { kd: [0.5, 0.53, 0.58], map: fname }, { kd: [0.35, 0.38, 0.42], map: 'roof' }, 1);
    } else if (kind === 'cover') {
      var names = ['containerRed', 'containerBlue', 'containerOlive'];
      var pick = names[(((w * 7 + h * 13) | 0) % 3 + 3) % 3];
      var big = w * h > 18;
      m = genBoxUV(w, th, h,
        { kd: [0.48, 0.5, 0.55], map: big ? pick : 'barrier' },
        { kd: [0.6, 0.61, 0.62], map: big ? pick : 'barrier' }, 1);
    } else {
      m = genBoxUV(w, th, h, { kd: [0.55, 0.5, 0.45], map: 'ruin' }, { kd: [0.4, 0.4, 0.4], map: 'roof' }, 1);
    }
    TERRAIN_CACHE[key] = m;
    return m;
  }
  function groundMesh(bw, bh) {
    var key = bw + 'x' + bh;
    if (GROUND_CACHE[key]) return GROUND_CACHE[key];
    var rep = Math.max(2, Math.round(bw / 7));
    var m = genBoxUV(bw, 0.12, bh,
      { kd: [0.16, 0.18, 0.22], map: 'asphalt' }, { kd: [0.3, 0.32, 0.36], map: 'asphalt' }, rep);
    GROUND_CACHE[key] = m;
    return m;
  }
  var BOX_CACHE = {};
  var PANEL_CACHE = {};
  function boxMeshCached(key, w, h, d, side, top, rep) {
    if (BOX_CACHE[key]) return BOX_CACHE[key];
    var m = genBoxUV(w, h, d, side, top, rep);
    BOX_CACHE[key] = m;
    return m;
  }
  function panelMesh(w, h, mapName, kd) {
    var key = mapName + '|' + w + '|' + h;
    if (PANEL_CACHE[key]) return PANEL_CACHE[key];
    var m = { pos: [], nor: [], uv: [], groups: [{ mat: 0, start: 0, count: 6 }],
              materials: [{ kd: kd || [0.3, 0.34, 0.44], map: mapName }] };
    var x = w / 2, y = h / 2;
    var pts = [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, -y, 0], [x, y, 0], [-x, y, 0]];
    var uvs = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
    pts.forEach(function (p, i) {
      m.pos.push(p[0], p[1], p[2]);
      m.nor.push(0, 0, 1);
      m.uv.push(uvs[i][0], uvs[i][1]);
    });
    PANEL_CACHE[key] = m;
    return m;
  }
  var HEX_CACHE = {};
  function genHexTile(r, h, mapName) {
    var key = mapName + '|' + r + '|' + h;
    if (HEX_CACHE[key]) return HEX_CACHE[key];
    var m = { pos: [], nor: [], uv: [], groups: [],
              materials: [{ kd: [0.16, 0.18, 0.22] }, { kd: [1, 1, 1], map: mapName }] };
    var seg = 6, i;
    function pt(a) { return [Math.cos(a) * r, Math.sin(a) * r]; }
    for (i = 0; i < seg; i++) {
      var a0 = i / seg * Math.PI * 2 + Math.PI / 6;
      var a1 = (i + 1) / seg * Math.PI * 2 + Math.PI / 6;
      var p0 = pt(a0), p1 = pt(a1);
      var nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
      pushQuadUV(m, [p0[0], 0, p0[1]], [p1[0], 0, p1[1]], [p1[0], h, p1[1]], [p0[0], h, p0[1]], [nx, 0, nz], 0, 0, 1, 1);
    }
    var topStart = m.pos.length / 3;
    for (i = 0; i < seg; i++) {
      var b0 = i / seg * Math.PI * 2 + Math.PI / 6;
      var b1 = (i + 1) / seg * Math.PI * 2 + Math.PI / 6;
      var q0 = pt(b0), q1 = pt(b1);
      [[0, h, 0], [q1[0], h, q1[1]], [q0[0], h, q0[1]]].forEach(function (p) {
        m.pos.push(p[0], p[1], p[2]);
        m.nor.push(0, 1, 0);
        m.uv.push(0.5 + p[0] / (2 * r), 0.5 + p[2] / (2 * r));
      });
    }
    m.groups = [{ mat: 0, start: 0, count: topStart }, { mat: 1, start: topStart, count: seg * 3 }];
    HEX_CACHE[key] = m;
    return m;
  }
  function mat4RotX(a) {
    var c = Math.cos(a), s = Math.sin(a);
    return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1];
  }

  function solidColor(kind) {
    if (kind === 'building') return [0.42, 0.45, 0.5];
    if (kind === 'cover') return [0.54, 0.42, 0.23];
    if (kind === 'terrain_zone') return [0.23, 0.51, 0.97];
    if (kind === 'marker') return [0.86, 0.15, 0.15];
    return [0.36, 0.48, 0.29];
  }
  function terrainHeight(kind, stored) {
    var s = Number(stored);
    if (isFinite(s) && s > 0) return Math.min(24, s);
    return kind === 'building' ? 5 : kind === 'cover' ? 1.8 : 0.3;
  }
  function drawFallbackPawn(ctx, vp, u, base) {
    var P = prims();
    var main = u.side === 2 ? [0.72, 0.22, 0.22] : [0.2, 0.38, 0.85];
    var ry = -((u.facing || 90) * Math.PI / 180);
    function S(sx, sy, sz) { return [sx,0,0,0, 0,sy,0,0, 0,0,sz,0, 0,0,0,1]; }
    var m = mat4Mul(mat4TRS(u.x, 0, u.y, ry, 1), S(base, base, base));
    drawMesh(ctx, P.cyl, mat4Mul(m, mat4Mul(mat4TRS(0, 0.06, 0, 0, 1), S(0.92, 0.12, 0.92))), vp, { color: [0.16, 0.18, 0.22] });
    drawMesh(ctx, P.cyl, mat4Mul(m, mat4Mul(mat4TRS(0, 0.37, 0, 0, 1), S(0.4, 0.5, 0.4))), vp, { color: [0.22, 0.24, 0.28] });
    drawMesh(ctx, P.box, mat4Mul(m, mat4Mul(mat4TRS(0, 0.68, 0, 0, 1), S(0.52, 0.44, 0.34))), vp, { color: main });
    drawMesh(ctx, P.sphere, mat4Mul(m, mat4Mul(mat4TRS(0, 1.02, 0, 0, 1), S(0.34, 0.34, 0.34))), vp, { color: [0.25, 0.27, 0.32] });
    drawMesh(ctx, P.sphere, mat4Mul(m, mat4Mul(mat4TRS(-0.34, 0.84, 0, 0, 1), S(0.24, 0.24, 0.24))), vp, { color: main });
    drawMesh(ctx, P.sphere, mat4Mul(m, mat4Mul(mat4TRS(0.34, 0.84, 0, 0, 1), S(0.24, 0.24, 0.24))), vp, { color: main });
    drawMesh(ctx, P.sphere, mat4Mul(m, mat4Mul(mat4TRS(0, 1.1, 0, 0, 1), S(0.4, 0.22, 0.4))), vp, { color: main });
    drawMesh(ctx, P.box, mat4Mul(m, mat4Mul(mat4TRS(0, 0.68, -0.26, 0, 1), S(0.36, 0.42, 0.18))), vp, { color: [0.2, 0.22, 0.26] });
    drawMesh(ctx, P.box, mat4Mul(m, mat4Mul(mat4TRS(0.32, 0.78, 0.3, 0, 1), mat4Mul(mat4RotX(0.16), S(0.09, 0.11, 0.62)))), vp, { color: [0.13, 0.14, 0.17] });
  }
  function orbitEye(cam, bw, bh) {
    var tx = cam.tx != null ? cam.tx : bw / 2, ty = cam.ty != null ? cam.ty : bh / 2;
    var cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    return {
      eye: [tx + cam.dist * cp * Math.sin(cam.yaw), cam.dist * sp, ty + cam.dist * cp * Math.cos(cam.yaw)],
      center: [tx, 0, ty],
    };
  }
  function drawBoard3D(canvas) {
    var ctx = getGL(canvas);
    if (!ctx) return false;
    var gl = ctx.gl;
    var map = getMap(state.mapId);
    var bw = map ? num(map.tableWidth, 48) : 48;
    var bh = map ? num(map.tableHeight, 48) : 48;
    var P = prims();
    gl.viewport(0, 0, canvas.width, canvas.height);
    var bkc = bgClear((state.mapControls || {}).bg);
    gl.clearColor(bkc[0], bkc[1], bkc[2], 1);
    curAmbient = (state.mapControls || {}).bg === 'day' ? 0.58 : (state.mapControls || {}).bg === 'off' ? 0.46 : 0.36;
    curFogColor = bkc; curFogAmt = (state.mapControls || {}).bg === 'day' ? 0.22 : 0.45;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var orb = orbitEye(cam3d, bw, bh);
    curCamPos = orb.eye;
    var proj = mat4Perspective(0.7, canvas.width / canvas.height, 0.1, 600);
    var viewM = mat4LookAt(orb.eye, orb.center, [0, 1, 0]);
    var vp = mat4Mul(proj, viewM);
    // ground (textured asphalt slab sized to the table)
    drawMesh(ctx, groundMesh(bw, bh), mat4TRS(bw / 2, -0.06, bh / 2, 0, 1), vp, { textures: guestTextures() });
    // room dressing: wooden table frame + night-skyline backdrop (VTT feel)
    (function () {
      var GT3 = guestTextures();
      hexTiles.length = 0;
      var woodSide = { kd: [0.42, 0.31, 0.2], map: 'wood' };
      var frLong = boxMeshCached('frL' + bw, bw + 3, 0.55, 1.5, woodSide, woodSide, 3);
      var frShort = boxMeshCached('frS' + bh, 1.5, 0.55, bh, woodSide, woodSide, 1);
      drawMesh(ctx, frLong, mat4TRS(bw / 2, 0.22, -0.75, 0, 1), vp, { textures: GT3 });
      drawMesh(ctx, frLong, mat4TRS(bw / 2, 0.22, bh + 0.75, 0, 1), vp, { textures: GT3 });
      drawMesh(ctx, frShort, mat4TRS(-0.75, 0.22, bh / 2, 0, 1), vp, { textures: GT3 });
      drawMesh(ctx, frShort, mat4TRS(bw + 0.75, 0.22, bh / 2, 0, 1), vp, { textures: GT3 });
      // desk plane + side hand trays + north menu station (frame measured from
      // the user's TTS save: 48x48 play mat at origin, menu hexes on a strip
      // beyond the far edge, hand areas at x=\u00b152 / z=+59 in TTS units=inches)
      var desk = boxMeshCached('desk' + bw + 'x' + bh, bw + 90, 0.3, bh + 110,
        { kd: [0.13, 0.1, 0.07], map: 'wood' }, { kd: [0.2, 0.15, 0.1], map: 'wood' }, 8);
      drawMesh(ctx, desk, mat4TRS(bw / 2, -0.42, bh / 2 - 6, 0, 1), vp, { textures: GT3 });
      var tray = boxMeshCached('tray' + bw + 'x' + bh, 5, 0.4, bh * 0.55, woodSide, woodSide, 1);
      drawMesh(ctx, tray, mat4TRS(-5.2, 0.1, bh * 0.28, 0, 1), vp, { textures: GT3 });
      drawMesh(ctx, tray, mat4TRS(bw + 5.2, 0.1, bh * 0.72, 0, 1), vp, { textures: GT3 });
      var plat = boxMeshCached('platN' + bw, bw * 0.62, 0.5, 5, woodSide, woodSide, 2);
      drawMesh(ctx, plat, mat4TRS(bw / 2, 0.05, -6.2, 0, 1), vp, { textures: GT3 });
      var hexDefs = [['hexHELP', 'ref-open:help'], ['hexMAPS', 'hex-maps'], ['hexMODELS', 'view-models'],
                     ['hexREFERENCE', 'ref-open:booty'], ['hexTERRAIN', 'mc-t:terrain']];
      hexDefs.forEach(function (hd, i) {
        var hx = bw / 2 + (i - 2) * 5.2;
        drawMesh(ctx, genHexTile(2.0, 0.35, hd[0]), mat4TRS(hx, 0.3, -6.2, 0, 1), vp, { textures: GT3 });
        hexTiles.push({ x: hx, y: -6.2, r: 2.4, action: hd[1] });
      });
      if ((state.mapControls || {}).bg !== 'day') {
        var R = Math.max(bw, bh) * 1.9, PH = R * 0.8;
        var panel = panelMesh(R * 2.4, PH, 'skyline', [0.16, 0.2, 0.3]);
        drawMesh(ctx, panel, mat4TRS(bw / 2, PH / 2 - 3, -R, 0, 1), vp, { textures: GT3 });
        drawMesh(ctx, panel, mat4TRS(bw / 2, PH / 2 - 3, bh + R, Math.PI, 1), vp, { textures: GT3 });
        drawMesh(ctx, panel, mat4TRS(-R, PH / 2 - 3, bh / 2, Math.PI / 2, 1), vp, { textures: GT3 });
        drawMesh(ctx, panel, mat4TRS(bw + R, PH / 2 - 3, bh / 2, -Math.PI / 2, 1), vp, { textures: GT3 });
      }
    })();
    // grid lines every 4 inches as thin boxes
    for (var gx = 4; gx < bw; gx += 4) {
      drawMesh(ctx, P.box, mat4Mul(mat4TRS(gx, 0.012, bh / 2, 0, 1), [0.05,0,0,0, 0,0.02,0,0, 0,0,bh,0, 0,0,0,1]), vp, { color: [0.45, 0.52, 0.65], alpha: 0.5 });
    }
    for (var gz = 4; gz < bh; gz += 4) {
      drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw / 2, 0.012, gz, 0, 1), [bw,0,0,0, 0,0.02,0,0, 0,0,0.05,0, 0,0,0,1]), vp, { color: [0.45, 0.52, 0.65], alpha: 0.5 });
    }
    // Map Controls overlays (DZ strips, quadrants, 12in grid, midline)
    (function () {
      var mc = state.mapControls || mcDefaults();
      var depth = dzDepth(mc, bh);
      if (depth > 0) {
        drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw / 2, 0.02, depth / 2, 0, 1), [bw,0,0,0, 0,0.04,0,0, 0,0,depth,0, 0,0,0,1]), vp, { color: [0.23, 0.51, 0.97], alpha: 0.3 });
        drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw / 2, 0.02, bh - depth / 2, 0, 1), [bw,0,0,0, 0,0.04,0,0, 0,0,depth,0, 0,0,0,1]), vp, { color: [0.86, 0.15, 0.15], alpha: 0.3 });
      }
      if (mc.quadrants) {
        [[0,0],[1,0],[0,1],[1,1]].forEach(function (q, i) {
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw * (0.25 + q[0] * 0.5), 0.015, bh * (0.25 + q[1] * 0.5), 0, 1),
            [bw / 2,0,0,0, 0,0.03,0,0, 0,0,bh / 2,0, 0,0,0,1]), vp, { color: [1, 1, 1], alpha: i % 2 ? 0.08 : 0.03 });
        });
      }
      if (mc.grid) {
        [0.25, 0.5, 0.75].forEach(function (f) {
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw * f, 0.03, bh / 2, 0, 1), [0.08,0,0,0, 0,0.05,0,0, 0,0,bh,0, 0,0,0,1]), vp, { color: [1, 1, 1], alpha: 0.5 });
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw / 2, 0.03, bh * f, 0, 1), [bw,0,0,0, 0,0.05,0,0, 0,0,0.08,0, 0,0,0,1]), vp, { color: [1, 1, 1], alpha: 0.5 });
        });
      }
      if (mc.midline) {
        drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw / 2, 0.04, bh / 2, 0, 1), [bw,0,0,0, 0,0.06,0,0, 0,0,0.14,0, 0,0,0,1]), vp, { color: [0.98, 0.8, 0.1], alpha: 0.85 });
      }
      var selU3 = selectedUnit();
      if (selU3 && hasInfiltration(selU3) && !selU3.states.dead) {
        var bd3 = Math.max(depth, bh * 0.25);
        var reach3 = hasImpersonation(selU3) ? bh : bh / 2;
        var ext3 = Math.max(0, reach3 - bd3);
        if (ext3 > 0) {
          var cy3 = selU3.side === 1 ? bd3 + ext3 / 2 : bh - bd3 - ext3 / 2;
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(bw / 2, 0.03, cy3, 0, 1), [bw,0,0,0, 0,0.05,0,0, 0,0,ext3,0, 0,0,0,1]), vp, { color: [0.66, 0.33, 0.97], alpha: 0.3 });
        }
      }
    })();
    // terrain (textured boxes: facade/roof buildings, containers, barriers)
    if (map && map.terrain && (state.mapControls || {}).terrain !== false) {
      var GT = guestTextures();
      map.terrain.forEach(function (t) {
        var w = Math.max(0.2, num(t.w, 1)), h = Math.max(0.2, num(t.h, 1));
        var th = terrainHeight(t.kind, t.height);
        var tx = num(t.x, 0), tz = num(t.y, 0);
        if (t.kind === 'terrain_zone') {
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(tx, 0.05, tz, 0, 1), [w,0,0,0, 0,0.1,0,0, 0,0,h,0, 0,0,0,1]), vp, { color: [0.23, 0.51, 0.97], alpha: 0.4 });
        } else if (t.kind === 'marker') {
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(tx, th / 2, tz, 0, 1), [w,0,0,0, 0,th,0,0, 0,0,h,0, 0,0,0,1]), vp, { color: [0.86, 0.15, 0.15] });
        } else {
          drawMesh(ctx, terrainMesh(t.kind, w, h, th), mat4TRS(tx, th / 2, tz, 0, 1), vp, { textures: GT });
          if (t.kind === 'building' && w >= 4 && h >= 4 && P.texbox) {
            drawMesh(ctx, P.texbox, mat4Mul(mat4TRS(tx - w * 0.22, th + 0.5, tz - h * 0.22, 0, 1),
              [w * 0.32,0,0,0, 0,1,0,0, 0,0,h * 0.32,0, 0,0,0,1]), vp, { textures: GT });
          }
        }
      });
    }
    // custom terrain pieces + placed markers/templates (tools layer)
    (function () {
      var GT4 = guestTextures();
      (state.customTerrain || []).forEach(function (t) {
        var w4 = Math.max(0.2, num(t.w, 1)), h4 = Math.max(0.2, num(t.h, 1));
        var th4 = num(t.height, terrainHeight(t.kind));
        var k4 = t.kind === 'wall' ? 'cover' : t.kind;
        drawMesh(ctx, terrainMesh(k4, w4, h4, th4), mat4TRS(num(t.x, 0), th4 / 2, num(t.y, 0), 0, 1), vp, { textures: GT4 });
      });
      (state.markers || []).forEach(function (mk) {
        var md4 = markerDef(mk.kind);
        var sel4 = mk.id === selectedMarkerId;
        if (mk.kind.indexOf('template-circle') === 0) {
          var rr = Math.max(0.1, num(mk.r, 0.5));
          drawMesh(ctx, P.cyl, mat4Mul(mat4TRS(mk.x, 0.06, mk.y, 0, 1),
            [rr,0,0,0, 0,0.08,0,0, 0,0,rr,0, 0,0,0,1]), vp,
            { color: [0.98, 0.55, 0.1], alpha: sel4 ? 0.7 : 0.35 });
        } else if (mk.kind.indexOf('teardrop') === 0) {
          var ang4 = (num(mk.angle, 90) * Math.PI) / 180;
          var len4 = num(mk.len, 3.2), wid4 = num(mk.r, 0.9) * 1.4;
          var cx4 = mk.x + Math.cos(ang4) * len4 / 2, cz4 = mk.y + Math.sin(ang4) * len4 / 2;
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(cx4, 0.06, cz4, -ang4, 1),
            [len4,0,0,0, 0,0.08,0,0, 0,0,wid4,0, 0,0,0,1]), vp,
            { color: [0.92, 0.7, 0.08], alpha: sel4 ? 0.7 : 0.4 });
        } else {
          var col4 = (!mk.revealed && (md4.hidden || md4.mine) && markerLabelHidden(mk)) ? [0.4, 0.4, 0.45]
            : mk.owner === 2 ? [0.85, 0.2, 0.2] : mk.owner === 1 ? [0.25, 0.45, 0.95] : [0.85, 0.7, 0.2];
          drawMesh(ctx, P.box, mat4Mul(mat4TRS(mk.x, 0.18, mk.y, 0, 1),
            [0.85,0,0,0, 0,0.35,0,0, 0,0,0.85,0, 0,0,0,1]), vp,
            { color: col4, alpha: sel4 ? 1 : 0.9 });
        }
      });
    })();
    // units
    state.units.forEach(function (u) {
      var base = silhouetteBase(u.s);
      var isSel = u.id === state.selectedId;
      if (isSel) {
        drawMesh(ctx, P.cyl, mat4Mul(mat4TRS(u.x, 0.02, u.y, 0, 1), [base * 1.3, 0, 0, 0, 0, 0.05, 0, 0, 0, 0, base * 1.3, 0, 0, 0, 0, 1]), vp, { color: [0.98, 0.8, 0.1], alpha: 0.9 });
      }
      drawMesh(ctx, P.cyl, mat4Mul(mat4TRS(u.x, 0.05, u.y, 0, 1), [base, 0, 0, 0, 0, 0.1, 0, 0, 0, 0, base, 0, 0, 0, 0, 1]), vp, { color: [0.14, 0.16, 0.2] });
      if (unitIdentityHidden(u)) {
        drawMesh(ctx, P.cyl, mat4Mul(mat4TRS(u.x, 0.32, u.y, 0, 1), [base * 0.85,0,0,0, 0,0.64,0,0, 0,0,base * 0.85,0, 0,0,0,1]), vp, { color: [0.3, 0.32, 0.38] });
        return;
      }
      var binding = u.modelBinding;
      var entry = null;
      if (binding && binding.objFile) {
        var key = binding.objFile + '|' + (binding.textureFile || '');
        entry = modelMeshCache[key];
        if (!entry && collectionIndex) {
          loadModelMesh(binding).then(function () { /* loop redraws */ });
          entry = modelMeshCache[key];
        }
      }
      if (entry && entry.ready && entry.mesh) {
        var ry = -(((u.facing || 90)) * Math.PI / 180);
        var m = mat4Mul(mat4TRS(u.x, 0.08, u.y, ry, 1), [base,0,0,0, 0,base,0,0, 0,0,base,0, 0,0,0,1]);
        drawMesh(ctx, entry.mesh, m, vp, { textures: entry.texUrls, textureFile: binding.textureFile });
      } else {
        drawFallbackPawn(ctx, vp, u, base);
      }
    });
    return true;
  }
  function boardRay(canvas, clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    var ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    var ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    var map = getMap(state.mapId);
    var bw = map ? num(map.tableWidth, 48) : 48;
    var bh = map ? num(map.tableHeight, 48) : 48;
    var orb = orbitEye(cam3d, bw, bh);
    function sub(a, b) { return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
    function norm(v) { var l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; }
    function cross(a, b) { return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
    var fwd = norm(sub(orb.center, orb.eye));
    var right = norm(cross(fwd, [0, 1, 0]));
    var up = cross(right, fwd);
    var tanF = Math.tan(0.7 / 2), aspect = canvas.width / canvas.height;
    var dir = norm([
      fwd[0] + right[0] * ndcX * tanF * aspect + up[0] * ndcY * tanF,
      fwd[1] + right[1] * ndcX * tanF * aspect + up[1] * ndcY * tanF,
      fwd[2] + right[2] * ndcX * tanF * aspect + up[2] * ndcY * tanF,
    ]);
    if (dir[1] >= -1e-6) return null;
    var t = -orb.eye[1] / dir[1];
    return { x: orb.eye[0] + dir[0] * t, y: orb.eye[2] + dir[2] * t };
  }
  function tryMoveSelected(toX, toY) {
    var sel = selectedUnit();
    if (!sel) return;
    var map = getMap(state.mapId);
    var A = rulesAdapter();
    var moveErr = '';
    if (A) {
      try { moveErr = A.moveError(sel, toX, toY, state.units, allTerrain(), getWeapons()); }
      catch (e) { moveErr = e.message; }
    }
    if (moveErr) { commit(sel.name + ' cannot move there: ' + moveErr); return; }
    var moveDist = Math.hypot(toX - sel.x, toY - sel.y);
    var moveBudget = num(sel.mov, 4) / (sel.states.prone ? 2 : 1);
    if (A) sel.facing = A.facingForMove(sel.x, sel.y, toX, toY, sel.facing);
    var mvReveal = revealGuestUnit(sel);
    spendOrder(sel);
    sel.x = toX; sel.y = toY;
    commit((mvReveal ? sel.name + ' revealed from marker. ' : '') + sel.name + ' moved ' + r1(moveDist) + '″ (budget ' + r1(moveBudget) + '″) to (' + sel.x + ', ' + sel.y + ').');
  }
  function attachOrbit(canvas, onTap, cam) {
    var down = null;
    canvas.addEventListener('pointerdown', function (ev) {
      down = { x: ev.clientX, y: ev.clientY, moved: false };
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!down) return;
      var dx = ev.clientX - down.x, dy = ev.clientY - down.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) down.moved = true;
      if (down.moved) {
        cam.yaw -= dx * 0.01;
        cam.pitch = clamp(cam.pitch + dy * 0.008, 0.15, 1.45);
        down.x = ev.clientX; down.y = ev.clientY;
      }
    });
    canvas.addEventListener('pointerup', function (ev) {
      var wasDrag = down && down.moved;
      down = null;
      if (!wasDrag && onTap) onTap(ev);
    });
    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      cam.dist = clamp(cam.dist * (ev.deltaY > 0 ? 1.12 : 0.89), 8, 160);
    }, { passive: false });
  }
  function startBoard3D() {
    var canvas = document.getElementById('n5-board3d');
    if (!canvas || !state) return;
    var map = getMap(state.mapId);
    cam3d.tx = (map ? num(map.tableWidth, 48) : 48) / 2;
    cam3d.ty = (map ? num(map.tableHeight, 48) : 48) / 2;
    attachOrbit(canvas, function (ev) {
      var p = boardRay(canvas, ev.clientX, ev.clientY);
      if (!p) return;
      for (var hi = 0; hi < hexTiles.length; hi++) {
        var ht = hexTiles[hi];
        if (Math.hypot(p.x - ht.x, p.y - ht.y) <= ht.r) { handleAction(ht.action); return; }
      }
      var best = null, bestD = 1e9;
      state.units.forEach(function (u) {
        var d = Math.hypot(p.x - u.x, p.y - u.y);
        if (d < bestD) { bestD = d; best = u; }
      });
      if (best && bestD <= silhouetteBase(best.s) / 2 + 0.4) {
        state.selectedId = best.id;
        render();
        return;
      }
      if (state.selectedId) tryMoveSelected(r1(clamp(p.x, 0, 48)), r1(clamp(p.y, 0, 48)));
    }, cam3d);
    if (animHandle) cancelAnimationFrame(animHandle);
    (function loop() {
      if (!document.body.contains(canvas)) return;
      if (drawBoard3D(canvas)) animHandle = requestAnimationFrame(loop);
    })();
  }
  function drawPreview3D(canvas) {
    var ctx = getGL(canvas);
    if (!ctx || !previewSel || !previewSel.model) return false;
    curAmbient = 0.5;
    curFogAmt = 0.1; curFogColor = [0.05, 0.08, 0.15];
    var gl = ctx.gl;
    var P = prims();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.09, 0.11, 0.15, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var key = previewSel.model.objFile + '|' + (previewSel.model.textureFile || '');
    var entry = modelMeshCache[key];
    var unit = previewSel.unitId ? guestById(previewSel.unitId) : null;
    var base = unit ? silhouetteBase(unit.s) : 1.57;
    var height = entry && entry.mesh ? entry.mesh.heightUnits * base : base * 1.5;
    var dist = Math.max(4, camPrev.dist * base * 0.55);
    var eye = [dist * Math.cos(camPrev.pitch) * Math.sin(camPrev.yaw), dist * Math.sin(camPrev.pitch) + height * 0.4,
               dist * Math.cos(camPrev.pitch) * Math.cos(camPrev.yaw)];
    curCamPos = eye;
    var proj = mat4Perspective(0.7, canvas.width / canvas.height, 0.05, 300);
    var vp = mat4Mul(proj, mat4LookAt(eye, [0, height * 0.45, 0], [0, 1, 0]));
    drawMesh(ctx, P.cyl, mat4Mul(mat4TRS(0, 0.03, 0, 0, 1), [base, 0, 0, 0, 0, 0.06, 0, 0, 0, 0, base, 0, 0, 0, 0, 1]), vp, { color: [0.16, 0.18, 0.22] });
    var st = document.getElementById('n5-preview-status');
    if (entry && entry.ready && entry.mesh) {
      var m = [base,0,0,0, 0,base,0,0, 0,0,base,0, 0,0.06,0,1];
      drawMesh(ctx, entry.mesh, m, vp, { textures: entry.texUrls, textureFile: previewSel.model.textureFile });
      if (st) st.textContent = 'Height ' + r1(height) + '″ on a ' + r1(base) + '″ base' + (entry.error ? ' · ' + entry.error : '');
    } else if (entry && entry.error) {
      if (st) st.textContent = 'Model failed to load: ' + entry.error;
      drawMesh(ctx, P.cone, mat4TRS(0, base * 0.7, 0, 0, base), vp, { color: [0.7, 0.25, 0.25] });
    } else {
      if (st) st.textContent = 'Loading model…';
      drawMesh(ctx, P.cone, mat4TRS(0, base * 0.7, 0, 0, base), vp, { color: [0.5, 0.55, 0.62] });
      loadModelMesh(previewSel.model);
    }
    return true;
  }
  function startPreview3D() {
    var canvas = document.getElementById('n5-preview3d');
    if (!canvas) return;
    attachOrbit(canvas, null, camPrev);
    if (animHandle) cancelAnimationFrame(animHandle);
    (function loop() {
      if (!document.body.contains(canvas)) return;
      if (drawPreview3D(canvas)) animHandle = requestAnimationFrame(loop);
    })();
  }
  async function onInit(data, p) {
    initData = data;
    port = p;
    port.onmessage = function (ev) {
      var m = ev.data || {};
      if (m.kind === 'relay') { handleRelayEvent(m); return; }
      if (m.kind === 'identity') { net.identity = m.identity; return; }
      if (m.id && pending[m.id]) {
        var slot = pending[m.id];
        delete pending[m.id];
        if (m.ok) slot.resolve(m.value); else slot.reject(new Error(m.error || 'Ironfield request failed'));
      }
    };
    render();
    try {
      dataPayload = await decodeDataPart(data.data);
    } catch (e) {
      dataPayload = null;
      dataError = e.message;
    }
    state = loadState(data.saved);
    initNet(data);
    if (dataError) addLog('Data part could not be decoded: ' + dataError);
    render();
  }
  function onInitMessage(ev) {
    if (ev.source !== window.parent || !ev.data || ev.data.kind !== 'ironfield:init' ||
        ev.data.version !== 1 || !ev.ports || ev.ports.length !== 1) return;
    window.removeEventListener('message', onInitMessage);
    onInit(ev.data, ev.ports[0]).catch(function (e) {
      render();
      if (mount) mount.innerHTML = '<p style="color:#f88">Ironfield N5 guest failed to start: ' + esc(e.message) + '</p>';
    });
  }
  window.addEventListener('message', onInitMessage);

  window.__ironfieldN5 = {
    request: request,
    decodeDataPart: decodeDataPart,
    getInit: function () { return initData; },
    getData: function () { return dataPayload; },
    getState: function () { return state; },
    getMaps: getMaps,
    mapSourceTag: mapSourceTag,
    getMap: getMap,
    terrainHeight: terrainHeight,
    defaultState: defaultState,
    getBridge: function () {
      return (typeof GameStateBridge !== 'undefined') ? new GameStateBridge() : null;
    },
    getRules: function () { return (typeof N5Rules !== 'undefined') ? N5Rules : null; },
    getRulesAdapter: function () { return rulesAdapter(); },
    getView: function () { return view; },
    setView: function (v) { view = v; render(); },
    getCollectionIndex: function () { return collectionIndex; },
    parseOBJ: parseOBJ,
    buildCollectionIndex: buildCollectionIndex,
    orderBreakdown: orderBreakdown,
    tableRowFor: tableRowFor,
    BOOTY_TABLE: BOOTY_TABLE,
    META_TABLE: META_TABLE,
    mcDefaults: mcDefaults,
    genBoxUV: genBoxUV,
    terrainMesh: terrainMesh,
    guestTextures: guestTextures,
    panelMesh: panelMesh,
    genHexTile: genHexTile,
    TOKEN_DEFS: TOKEN_DEFS,
    MARKER_DEFS: MARKER_DEFS,
    tokenDef: tokenDef,
    markerDef: markerDef,
    toggleToken: toggleToken,
    hasToken: hasToken,
    unitsInCircle: unitsInCircle,
    unitsInTeardrop: unitsInTeardrop,
    unitsInTemplate: unitsInTemplate,
    isTemplateKind: isTemplateKind,
    measureDist: measureDist,
    fmtClock: fmtClock,
    getScenarios: getScenarios,
    scenarioName: scenarioName,
    identityHiddenFor: identityHiddenFor,
    unitIsHidden: unitIsHidden,
    unitIdentityHidden: unitIdentityHidden,
    markerLabelHidden: markerLabelHidden,
    displayNameFor: displayNameFor,
    setFogView: setFogView,
    getFogView: getFogView,
    revealGuestUnit: revealGuestUnit,
    hasInfiltration: hasInfiltration,
    hasImpersonation: hasImpersonation,
    setLocalSide: setLocalSide,
    getLocalSide: getLocalSide,
    trySetFogView: trySetFogView,
    chunkString: chunkString,
    buildSnapPackets: buildSnapPackets,
    assembleSnapData: assembleSnapData,
    netReceivePacket: netReceivePacket,
    applyRemoteSnapshot: applyRemoteSnapshot,
    netState: netState,
  };
})();
