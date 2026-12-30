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
    return (igl && igl.maps) || [];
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
      orders: 0, hp: 1, maxHp: 1, weapon: '',
      // Rules profile (read by rules-adapter.js; defaults = line trooper).
      bs: 12, cc: 12, ph: 12, wip: 12, arm: 1, bts: 3, mov: 4, mov2: 4,
      s: 2, facing: side === 2 ? 270 : 90,
      // Imported-army extras (official army-code import; empty = manual).
      weaponKey: '', loadout: [], armyWeapons: {}, officialAbilities: [],
      unsupported: [], points: null, swc: null, combatGroup: null,
      lieutenant: false, en: '', trooperType: '',
      states: { prone: false, camo: false, unconscious: false, dead: false },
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
      units: units,
      selectedId: units[0] ? units[0].id : null,
      lastDice: [],
      log: ['Table ready. Click a token to select it, then click the board to move it.'],
    };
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
      var st = u.states || {};
      base.states = { prone: !!st.prone, camo: !!st.camo,
                      unconscious: !!st.unconscious, dead: !!st.dead };
      // Rules health ladder: 0 hp = Unconscious, -1 hp = Dead.
      if (base.hp <= -1) base.states.dead = true;
      else if (base.hp <= 0) base.states.unconscious = true;
      return base;
    });
    if (!s.units.length) s.units = d.units;
    s.selectedId = s.units.some(function (u) { return u.id === s.selectedId; })
      ? s.selectedId : s.units[0].id;
    s.lastDice = Array.isArray(s.lastDice) ? s.lastDice : [];
    s.log = Array.isArray(s.log) ? s.log.slice(0, 30) : [];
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
    if (kind === 'building') return 'rgba(107,114,128,.85)';
    if (kind === 'cover') return 'rgba(138,109,59,.85)';
    if (kind === 'terrain_zone') return 'rgba(59,130,246,.35)';
    if (kind === 'marker') return 'rgba(220,38,38,.8)';
    return 'rgba(91,122,74,.85)';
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
  function render() {
    if (!mount || !state) return;
    var map = getMap(state.mapId);
    var bw = map ? num(map.tableWidth, 48) : 48;
    var bh = map ? num(map.tableHeight, 48) : 48;
    var weapons = getWeapons();
    var sel = selectedUnit();

    var terrainHtml = '';
    if (map && map.terrain) {
      terrainHtml = map.terrain.map(function (t) {
        var w = Math.max(0.2, num(t.w, 1)), h = Math.max(0.2, num(t.h, 1));
        var left = clamp((num(t.x, 0) - w / 2) / bw * 100, 0, 100);
        var top = clamp((num(t.y, 0) - h / 2) / bh * 100, 0, 100);
        return '<div title="' + esc(t.kind) + '" style="position:absolute;left:' + left +
          '%;top:' + top + '%;width:' + (w / bw * 100) + '%;height:' + (h / bh * 100) +
          '%;background:' + terrainColor(t.kind) + ';border:1px solid rgba(0,0,0,.35)"></div>';
      }).join('');
    }
    var unitsHtml = state.units.map(function (u) {
      var left = clamp(u.x / bw * 100, 0, 100), top = clamp(u.y / bh * 100, 0, 100);
      var bg = u.side === 2 ? '#dc2626' : '#2563eb';
      var outline = u.id === state.selectedId ? 'outline:3px solid #facc15;' : '';
      var dim = u.states.dead ? 'opacity:.35;' : '';
      var prone = u.states.prone ? 'transform:translate(-50%,-50%) rotate(90deg);' : 'transform:translate(-50%,-50%);';
      return '<button type="button" data-unit="' + esc(u.id) + '" title="' + esc(u.name) + '" style="position:absolute;left:' +
        left + '%;top:' + top + '%;width:6%;aspect-ratio:1;border-radius:50%;border:2px solid #fff;color:#fff;font-weight:700;font-size:11px;cursor:pointer;' +
        outline + dim + prone + 'background:' + bg + '">' + esc(initials(u.name)) +
        (u.orders ? '<span style="position:absolute;top:-4px;right:-4px;background:#facc15;color:#111;border-radius:8px;padding:0 4px;font-size:10px">' + u.orders + '</span>' : '') +
        '</button>';
    }).join('');

    var selHtml = '';
    if (sel) {
      var weaponOpts = '<option value="">— manual —</option>' + options(weapons,
        function (w) { return w.name; }, function (w) { return w.name; }, sel.weapon);
      function toggleBtn(key, label) {
        return '<button type="button" data-action="toggle-' + key + '" style="margin:2px;' +
          (sel.states[key] ? 'background:#facc15;' : '') + '">' + label + '</button>';
      }
      var foes = state.units.filter(function (u) { return u.side !== sel.side && !u.states.dead; });
      var targetOpts = foes.map(function (u) {
        return '<option value="' + esc(u.id) + '">' + esc(u.name) + ' (P' + u.side + ')</option>';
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
        if (aw && aw.modes && aw.modes[0]) {
          var m = aw.modes[0];
          return 'B' + m.b + ' PS' + m.ps + ' ' + (m.ammo || '') + ' ' + (m.saveAttribute || 'ARM');
        }
        return '';
      }
      var cardDetail = weaponDetail(sel);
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
        '</div>';
      selHtml = cardHtml +
        '<div style="border:1px solid #475569;border-radius:8px;padding:8px;margin-top:8px">' +
        '<strong>Selected:</strong> <input id="n5-sel-name" value="' + esc(sel.name) + '" style="width:38%">' +
        ' side ' + sel.side + ' · at (' + sel.x + ', ' + sel.y + ')<br>' +
        'Weapon: <select id="n5-sel-weapon">' + weaponOpts + '</select> ' +
        statInput('n5-sel-bs', 'BS', sel.bs) + ' ' + statInput('n5-sel-cc', 'CC', sel.cc) + ' ' +
        statInput('n5-sel-arm', 'ARM', sel.arm) + ' ' +
        'MOV <input id="n5-sel-mov" type="number" min="0" max="16" step="0.5" value="' +
        esc(sel.mov) + '" style="width:44px"><br>' +
        'Orders: <button type="button" data-action="order-dec">−</button> <strong>' + sel.orders + '</strong> ' +
        '<button type="button" data-action="order-inc">+</button> &nbsp; ' +
        'HP: <button type="button" data-action="hp-dec">−</button> <strong>' + sel.hp + '/' + sel.maxHp + '</strong> ' +
        '<button type="button" data-action="hp-inc">+</button><br>' +
        toggleBtn('prone', 'Prone') + toggleBtn('camo', 'Camo') +
        toggleBtn('unconscious', 'Unconscious') + toggleBtn('dead', 'Dead') +
        ' <button type="button" data-action="remove-unit">Remove</button><br>' +
        'Shoot: <select id="n5-attack-target">' + targetOpts + '</select> ' +
        '<button type="button" data-action="attack" ' +
        (foes.length ? '' : 'disabled') + '>Shoot (rules)</button>' +
        (rulesAdapter() ? '' : ' <span style="color:#f59e0b">rules engine unavailable — manual play</span>') +
        '</div>';
    }

    var weaponAddOpts = '<option value="">— manual —</option>' + options(weapons,
      function (w) { return w.name; }, function (w) { return w.name; }, '');
    var diceHtml = state.lastDice.length
      ? 'Last roll: <strong>' + state.lastDice.join(', ') + '</strong>' : 'No dice rolled yet.';

    mount.innerHTML =
      '<div style="font-family:sans-serif;color:#e2e8f0;padding:12px;max-width:980px;margin:0 auto">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
      '<h1 style="margin:4px 0;font-size:20px">Ironfield N5 — table</h1>' +
      '<span id="n5-save-status" style="color:#94a3b8;font-size:12px">' + esc(dataError ? 'Data part: ' + dataError : 'Ready.') + '</span></div>' +
      '<div style="margin:6px 0;color:#cbd5e1;font-size:13px">' +
      'Map: <select id="n5-map">' + options(getMaps(), function (m) { return m.id; },
        function (m) { return m.name; }, state.mapId) + '</select> ' +
      (map ? esc(map.name) + ' · ' + bw + '×' + bh : 'no map data') + '<br>' +
      'Round <button type="button" data-action="round-dec">−</button> <strong>' + state.round + '</strong> ' +
      '<button type="button" data-action="round-inc">+</button> · Active: <strong>Player ' + state.activeSide + '</strong> ' +
      '<button type="button" data-action="end-turn">End turn</button> · Score P1 ' +
      '<button type="button" data-action="score1-dec">−</button><strong>' + state.score['1'] + '</strong>' +
      '<button type="button" data-action="score1-inc">+</button> · P2 ' +
      '<button type="button" data-action="score2-dec">−</button><strong>' + state.score['2'] + '</strong>' +
      '<button type="button" data-action="score2-inc">+</button></div>' +
      '<div id="n5-board" style="position:relative;width:min(94vw,720px);aspect-ratio:' + bw + '/' + bh +
      ';margin:8px auto;background:#334155;background-image:linear-gradient(rgba(255,255,255,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.12) 1px,transparent 1px);background-size:' +
      (100 / bw) + '% ' + (100 / bh) + '%;border:2px solid #64748b;cursor:pointer">' +
      terrainHtml + unitsHtml + '</div>' +
      '<div style="font-size:13px;color:#cbd5e1">Add trooper: ' +
      '<input id="n5-new-name" placeholder="Name" value=""> ' +
      '<select id="n5-new-side"><option value="1">Player 1</option><option value="2">Player 2</option></select> ' +
      '<select id="n5-new-weapon">' + weaponAddOpts + '</select> ' +
      '<button type="button" data-action="add-unit">Add</button> · Dice: ' +
      '<button type="button" data-action="dice1">1D6</button> ' +
      '<button type="button" data-action="dice2">2D6</button> ' +
      '<button type="button" data-action="dice3">3D6</button> ' + esc(diceHtml) + '</div>' +
      selHtml +
      '<div style="margin-top:8px;font-size:13px;color:#cbd5e1">' +
      'Import official army: <input id="n5-army-code" placeholder="Army code or infinityuniverse.com link" style="width:42%"> ' +
      '<select id="n5-army-side"><option value="1">Player 1</option><option value="2">Player 2</option></select> ' +
      '<button type="button" data-action="import-army">Import</button>' +
      ' <span style="color:#64748b">(build the list in the official Army builder and paste its code)</span></div>' +
      '<div style="margin-top:8px;font-size:12px;color:#94a3b8">' +
      '<button type="button" data-action="save-now">Save now</button> ' +
      '<button type="button" data-action="reset">Reset table</button> ' +
      '<button type="button" data-action="back">Back to library</button></div>' +
      '<div style="margin-top:8px;font-size:12px;color:#94a3b8;white-space:pre-line">' +
      state.log.slice(0, 8).map(esc).join('\n') + '</div></div>';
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
  function doAttack() {
    var sel = selectedUnit();
    var tgtEl = document.getElementById('n5-attack-target');
    var target = tgtEl ? guestById(tgtEl.value) : null;
    var A = rulesAdapter();
    if (!sel || !target) { commit('Select a shooter and a target first.'); return; }
    if (!A) { commit('Rules engine unavailable: adjudicate ' + sel.name + ' vs ' + target.name + ' manually.'); return; }
    var map = getMap(state.mapId);
    var out;
    try {
      out = A.attack(sel, target, state.units, (map && map.terrain) || [], getWeapons(), Math.random);
    } catch (e) {
      commit('Rules engine error: ' + e.message);
      return;
    }
    if (!out.ok) { commit(sel.name + ' cannot shoot ' + target.name + ': ' + out.reason); return; }
    var res = out.result || {};
    var losses = res.losses || {};
    var wounds = losses[target.id] || 0;
    var detail = (res.details || []).filter(function (d) { return d.id === target.id; })[0];
    if (detail && detail.ad) state.lastDice = detail.ad.slice();
    if (wounds > 0) {
      target.hp = Math.round((target.hp || 0) - wounds);
      if (target.hp <= -1) { target.hp = -1; target.states.dead = true; target.states.unconscious = false; }
      else if (target.hp <= 0) { target.states.unconscious = true; }
    }
    spendOrder(sel);
    var hits = detail && detail.incoming ? detail.incoming.hits : null;
    commit(sel.name + ' shoots ' + target.name + ' (target SV ' + out.spec.sv + ')' +
      (hits != null ? ', ' + hits + ' hit(s)' : '') +
      (wounds > 0 ? ' — ' + wounds + ' wound(s); ' + target.name + ' HP ' + target.hp + '/' + target.maxHp +
        (target.states.dead ? ' (Dead)' : target.states.unconscious ? ' (Unconscious)' : '')
        : ' — no wounds.') +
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
    switch (action) {
      case 'back':
        if (port) port.postMessage({ kind: 'back' });
        return;
      case 'save-now': persistNow(); return;
      case 'reset':
        state = defaultState();
        commit('Table reset.');
        return;
      case 'round-inc': state.round += 1; commit('Round ' + state.round + '.'); return;
      case 'round-dec': state.round = Math.max(1, state.round - 1); commit('Round ' + state.round + '.'); return;
      case 'end-turn':
        if (state.activeSide === 1) { state.activeSide = 2; commit('Player 2 active turn.'); }
        else { state.activeSide = 1; state.round += 1; commit('Player 1 active turn, round ' + state.round + '.'); }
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
      case 'order-inc': if (sel) { sel.orders += 1; commit(sel.name + ' orders: ' + sel.orders + '.'); } return;
      case 'order-dec': if (sel) { sel.orders = Math.max(0, sel.orders - 1); commit(sel.name + ' orders: ' + sel.orders + '.'); } return;
      case 'hp-inc': if (sel) { sel.hp = clamp(sel.hp + 1, -1, sel.maxHp); if (sel.hp > 0) { sel.states.unconscious = false; sel.states.dead = false; } commit(sel.name + ' HP ' + sel.hp + '/' + sel.maxHp + '.'); } return;
      case 'attack': doAttack(); return;
      case 'import-army': doImportArmy(); return;
      case 'hp-dec': if (sel) { sel.hp = clamp(sel.hp - 1, 0, sel.maxHp); commit(sel.name + ' HP ' + sel.hp + '/' + sel.maxHp + '.'); } return;
      default:
        if (action.indexOf('toggle-') === 0 && sel) {
          var key = action.slice('toggle-'.length);
          sel.states[key] = !sel.states[key];
          commit(sel.name + ' ' + key + ': ' + (sel.states[key] ? 'on' : 'off') + '.');
        }
        return;
    }
  }
  function onClick(ev) {
    if (!state || !ev.target || !ev.target.closest) return;
    var unitEl = ev.target.closest('[data-unit]');
    if (unitEl) {
      state.selectedId = unitEl.getAttribute('data-unit');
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
        var A = rulesAdapter();
        var moveErr = '';
        if (A) {
          try {
            moveErr = A.moveError(sel, toX, toY, state.units, (map && map.terrain) || [], getWeapons());
          } catch (e) { moveErr = e.message; }
        }
        if (moveErr) {
          commit(sel.name + ' cannot move there: ' + moveErr);
          return;
        }
        if (A) sel.facing = A.facingForMove(sel.x, sel.y, toX, toY, sel.facing);
        spendOrder(sel);
        sel.x = toX;
        sel.y = toY;
        commit(sel.name + ' moved to (' + sel.x + ', ' + sel.y + ').');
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
    if (id === 'n5-map') {
      state.mapId = ev.target.value;
      var m = getMap(state.mapId);
      commit('Map loaded: ' + (m ? m.name : state.mapId) + '.');
    } else if (id === 'n5-sel-name' && sel) {
      sel.name = String(ev.target.value || '').trim() || sel.name;
      commit('Renamed to ' + sel.name + '.');
    } else if (id === 'n5-sel-weapon' && sel) {
      sel.weapon = String(ev.target.value || '');
      commit(sel.name + ' weapon: ' + (sel.weapon || 'manual') + '.');
    } else if (sel && (id === 'n5-sel-bs' || id === 'n5-sel-cc' || id === 'n5-sel-arm' || id === 'n5-sel-mov')) {
      var field = id === 'n5-sel-bs' ? 'bs' : id === 'n5-sel-cc' ? 'cc' : id === 'n5-sel-arm' ? 'arm' : 'mov';
      var hi = field === 'mov' ? 16 : 20;
      sel[field] = clamp(num(ev.target.value, sel[field]), 0, hi);
      commit(sel.name + ' ' + field.toUpperCase() + ': ' + sel[field] + '.');
    }
  }
  if (mount) { mount.onclick = onClick; mount.onchange = onChange; }

  async function onInit(data, p) {
    initData = data;
    port = p;
    port.onmessage = function (ev) {
      var m = ev.data || {};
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
    defaultState: defaultState,
    getBridge: function () {
      return (typeof GameStateBridge !== 'undefined') ? new GameStateBridge() : null;
    },
    getRules: function () { return (typeof N5Rules !== 'undefined') ? N5Rules : null; },
    getRulesAdapter: function () { return rulesAdapter(); },
  };
})();
