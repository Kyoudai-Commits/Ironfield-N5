// Ironfield N5 extension guest entry (classic script, no imports/exports).
//
// Real extension runtime, reverse-engineered from the Ironfield
// 1.0.0-alpha.42 client (Ironfield.exe) and Table40's guest script:
//   - The client concatenates all manifest parts except the last into a
//     UTF-8 script (CRLF-normalized, must not contain "<"+"/script" or NUL)
//     and runs it in a sandboxed iframe (#mount) with a strict CSP.
//   - The last part is passed as an ArrayBuffer (`data`) in the init
//     message: {kind:"ironfield:init", version:1, game:{id,title,version,
//     hash}, capabilities:{rooms, records, rtc, collectionMemory,
//     linkedCollection}, identity, invitation, tab:"play", data, saved}
//     transferred with a MessageChannel port.
//   - Guest -> host requests over that port: {id, op, ...params} ->
//     {id, ok:true, value} | {id, ok:false, error}. Host-handled ops
//     include "store" {key, value}, "read", "pick"/"discover"
//     (local collections), "records", "export"/"copy"/"import", plus
//     session ops routed to the room layer ("rtc", "identity",
//     "relay", "invite", "cloud", …). Fire-and-forget port messages:
//     {kind:"back"}, {kind:"send", op, …}, {kind:"menu", visible}.
//   - state-bridge.js is prepended by scripts/build.py with its
//     `export ` prefixes stripped, so GameStateBridge & friends are in
//     scope here. The rules/data tree recovered from
//     N5-Ironfield-Project-Agent.patch is carried in the data part.
(function () {
  var mount = document.getElementById('mount');
  function render(html) { if (mount) mount.innerHTML = html; }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  var port = null;
  var nextId = 1;
  var pending = {};
  var initData = null;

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

  function describeInit(data) {
    var lines = [];
    lines.push('game: ' + (data.game && data.game.id) + ' v' + (data.game && data.game.version));
    lines.push('capabilities: ' + esc(JSON.stringify(data.capabilities || {})));
    lines.push('identity: ' + esc(JSON.stringify(data.identity || null)));
    var dataBytes = data.data ? data.data.byteLength : 0;
    lines.push('data part: ' + dataBytes + ' bytes');
    if (data.data) {
      try {
        var parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data.data));
        lines.push('data rulesStatus: ' + esc(parsed.rulesStatus || '(none)'));
      } catch (e) { /* data part is opaque bytes to the menu */ }
    }
    lines.push('saved keys: ' + esc(Object.keys(data.saved || {}).join(', ') || '(none)'));
    if (typeof GameStateBridge !== 'undefined') {
      lines.push('state bridge: available');
    }
    return lines.join('<br>');
  }

  function onInit(data, p) {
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
    render(
      '<div style="font-family:sans-serif;color:#dfe7ee;padding:16px">' +
      '<h1>Ironfield N5</h1><p>' + describeInit(data) + '</p>' +
      '<button id="n5-probe">Probe scoped storage (store/read-back)</button> ' +
      '<button id="n5-back">Back to library</button>' +
      '<p id="n5-probe-out"></p></div>'
    );
    var probe = document.getElementById('n5-probe');
    var out = document.getElementById('n5-probe-out');
    if (probe) probe.onclick = function () {
      out.textContent = 'storing…';
      request('store', { key: 'probe', value: 'hello from ironfield-n5 guest' })
        .then(function () { out.textContent = 'store op OK — reload the game: "probe" should appear under saved keys.'; })
        .catch(function (e) { out.textContent = 'store failed: ' + e.message; });
    };
    var back = document.getElementById('n5-back');
    if (back) back.onclick = function () { if (port) port.postMessage({ kind: 'back' }); };
  }

  function onInitMessage(ev) {
    if (ev.source !== window.parent || !ev.data || ev.data.kind !== 'ironfield:init' ||
        ev.data.version !== 1 || !ev.ports || ev.ports.length !== 1) return;
    window.removeEventListener('message', onInitMessage);
    try { onInit(ev.data, ev.ports[0]); }
    catch (e) { render('<p style="color:#f88">Ironfield N5 guest failed to start: ' + esc(e.message) + '</p>'); }
  }
  window.addEventListener('message', onInitMessage);

  // Exposed for debugging in a desktop session's console (best effort).
  window.__ironfieldN5 = {
    request: request,
    getInit: function () { return initData; },
    getBridge: function () {
      return (typeof GameStateBridge !== 'undefined') ? new GameStateBridge() : null;
    },
  };
})();
