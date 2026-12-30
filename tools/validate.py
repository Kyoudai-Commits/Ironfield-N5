#!/usr/bin/env python3
"""Validate game.json against the official ironfield.community/1 constraints.

Every rule below is a number/enum/range taken verbatim from the official schema:
  - https://playironfield.com/schema/1/manifest.schema.json (chunk 0-12)
  - https://playironfield.com/schema/1/object.schema.json  (chunk 0)
  - https://playironfield.com/schema/1/README.md           (budget: 262144 bytes / 100 pieces / 600 parts / max sideIn 240)
Each check names its source. Fails hard with a list of every violation.
Warnings mirror the official docs diagnostics (https://playironfield.com/docs.html#diagnostics):
SIZE (spare capacity <=10%), PLACEMENT (overlapping bases), COPY_CAPACITY (objects budget).
"""
import json, math, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "game.json"
problems = []
warnings = []

def fail(msg): problems.append(msg)

def warn(msg): warnings.append(msg)

def enum_ok(v, allowed, field, src):
    if v not in allowed:
        fail(f"{field}: value {v!r} not in {allowed} ({src})")

def range_ok(v, lo, hi, field, src):
    if not (lo <= v <= hi):
        fail(f"{field}: {v!r} not in [{lo}, {hi}] ({src})")

def str_ok(v, minlen, maxlen, field, src):
    if not (isinstance(v, str) and minlen <= len(v) <= maxlen):
        fail(f"{field}: len {len(v) if isinstance(v,str) else 'n/a'} not in [{minlen}, {maxlen}] ({src})")

def pattern_ok(v, pattern, field, src):
    if not isinstance(v, str) or not re.match(pattern, v):
        fail(f"{field}: {v!r} does not match {pattern} ({src})")

def required(obj, keys, field, src):
    for k in keys:
        if k not in obj:
            fail(f"{field}: missing required {k!r} ({src})")

def no_extra(obj, allowed, field, src):
    for k in obj:
        if k not in allowed:
            fail(f"{field}: unexpected key {k!r} ({src})")

# ---------- load ----------
try:
    with open(GAME) as fh:
        d = json.load(fh)
except Exception as e:
    print("FAILED to read game.json:", e); sys.exit(1)

BYTES = GAME.stat().st_size
print(f"manifest: {BYTES} bytes (budget 262144)")
if BYTES > 262144: fail(f"manifest size {BYTES} > 262144 bytes")
elif BYTES > 262144 * 0.9: warn(f"SIZE: manifest {BYTES} bytes leaves <=10% spare capacity (budget 262144)")

# ---------- root ----------
required(d, ["format","id","title","version","author","licence","table","pieces","objective"], "game.json", "manifest schema root required")
no_extra(d, {"hub","tableDisplays","encounter","engine","victory","rules","modules","identity","menu","flow","route","widgets","design","simulation","pieces","table","objective","licence","author","title","version","id","format"}, "game.json", "manifest schema root additionalProperties: false")

enum_ok(d["format"], {"ironfield.community/1"}, "format", "manifest schema")
pattern_ok(d["id"], r"^[a-z][a-z0-9-]{2,47}$", "id", "manifest schema")
str_ok(d["title"], 1, 80, "title", "$defs/label")
pattern_ok(d["version"], r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$", "version", "manifest schema")
str_ok(d["licence"], 1, 500, "licence", "manifest schema")
str_ok(d["objective"], 1, 1000, "objective", "manifest schema")

# ---------- table ----------
t = d["table"]
required(t, ["widthIn","depthIn"], "table", "manifest schema")
no_extra(t, {"widthIn","depthIn","surface","movement","impulse","railBounce"}, "table", "manifest schema")
range_ok(t["widthIn"], 0.1, 240, "table.widthIn", "$defs/size")
range_ok(t["depthIn"], 0.1, 240, "table.depthIn", "$defs/size")
if "surface" in t: enum_ok(t["surface"], {"slate","moss","sand","glacier"}, "table.surface", "manifest schema")
if "movement" in t: enum_ok(t["movement"], {"both","move","flick"}, "table.movement", "manifest schema")
if "impulse" in t: range_ok(t["impulse"], 0.25, 12, "table.impulse", "manifest schema")
if "railBounce" in t: range_ok(t["railBounce"], 0, 1, "table.railBounce", "manifest schema")

# ---------- pieces ----------
pieces = d.get("pieces", [])
if not isinstance(pieces, list) or not (1 <= len(pieces) <= 400): fail(f"pieces: expected 1-400 items, got {len(pieces) if isinstance(pieces,list) else 'n/a'}")
total_parts = 0
seen_ids = set()
for i, p in enumerate(pieces):
    f = f"pieces[{i}]"
    required(p, ["id","label","team","shape","diameterIn","xIn","yIn"], f, "object.schema")
    no_extra(p, {"id","label","team","shape","colour","facing","physics","beacon","parts","triangles","diameterIn","xIn","yIn","moveIn","transport","hp","cost","squad","localKey","stats","rigid"}, f, "object.schema")
    pattern_ok(p["id"], r"^[a-z][a-z0-9-]{0,47}$", f"{f}.id", "object.schema")
    if p["id"] in seen_ids: fail(f"{f}.id: duplicate {p['id']!r}")
    seen_ids.add(p["id"])
    str_ok(p["label"], 1, 80, f"{f}.label", "$defs/label")
    enum_ok(p["team"], {"red","blue","neutral","green","gold","violet","teal"}, f"{f}.team", "object.schema")
    enum_ok(p["shape"], {"disc","pawn","tower"}, f"{f}.shape", "object.schema")
    range_ok(p["diameterIn"], 0.1, 240, f"{f}.diameterIn", "object.schema")
    range_ok(p["xIn"], 0, 240, f"{f}.xIn", "object.schema")
    range_ok(p["yIn"], 0, 240, f"{f}.yIn", "object.schema")
    if isinstance(p.get("diameterIn"), (int, float)) and isinstance(p.get("xIn"), (int, float)) and isinstance(p.get("yIn"), (int, float)) \
       and isinstance(t.get("widthIn"), (int, float)) and isinstance(t.get("depthIn"), (int, float)):
        _r = p["diameterIn"] / 2
        if p["xIn"] - _r < 0 or p["xIn"] + _r > t["widthIn"] or p["yIn"] - _r < 0 or p["yIn"] + _r > t["depthIn"]:
            fail(f"{f}: base (centre +/- diameterIn/2) starts outside the table (docs: boundary error)")
    if "facing" in p: range_ok(p["facing"], 0, 360, f"{f}.facing", "object.schema")
    if "colour" in p: pattern_ok(p["colour"], r"^#[0-9a-fA-F]{6}$", f"{f}.colour", "object.schema")
    if "physics" in p:
        for k, lo, hi in [("mass",0.1,50),("friction",0,2),("bounce",0,1),("drag",0.5,20)]:
            range_ok(p["physics"].get(k, -1) if isinstance(p.get("physics"), dict) else -1, lo, hi, f"{f}.physics.{k}", "object.schema")
        enum_ok(p["physics"].get("body"), {"dynamic","anchored","ghost"}, f"{f}.physics.body", "object.schema")
        enum_ok(p["physics"].get("hull"), {"circle","box"}, f"{f}.physics.hull", "object.schema")
        required(p["physics"], ["body","hull","mass","friction","bounce","drag"], f"{f}.physics", "object.schema (conditional 6-field rule)")
    # parts
    if "parts" in p:
        parts = p["parts"]
        if not isinstance(parts, list) or not (1 <= len(parts) <= 32): fail(f"{f}.parts: expected 1-32 items, got {len(parts) if isinstance(parts,list) else 'n/a'}")
        else:
            total_parts += len(parts)
            for j, part in enumerate(parts):
                pf = f"{f}.parts[{j}]"
                enum_ok(part.get("kind"), {"box","cylinder","cone","sphere","gem"}, f"{pf}.kind", "object.schema")
                for axis in ("x","y","z"):
                    range_ok(part.get(axis, 99), -4, 4, f"{pf}.{axis}", "object.schema offset")
                for dim in ("width","height","depth"):
                    range_ok(part.get(dim, 99), 0.01, 5, f"{pf}.{dim}", "object.schema dimension")
                pattern_ok(part.get("colour"), r"^#[0-9a-fA-F]{6}$", f"{pf}.colour", "object.schema")
    # rigid
    if "rigid" in p:
        rg = p["rigid"]
        enum_ok(rg.get("shape"), {"base","box","ball","oval","polygon","mesh","compound","dice"}, f"{f}.rigid.shape", "object.schema")
        for dim in ("width","height","depth"):
            if dim in rg: range_ok(rg[dim], 0.05, 240, f"{f}.rigid.{dim}", "object.schema")
        if "elevation" in rg: range_ok(rg["elevation"], 0, 240, f"{f}.rigid.elevation", "object.schema")
        if "slope" in rg: range_ok(rg["slope"], -89, 89, f"{f}.rigid.slope", "object.schema")
        if "rotation" in rg: enum_ok(rg["rotation"], {"free","upright","fixed"}, f"{f}.rigid.rotation", "object.schema")
        if "material" in rg: enum_ok(rg["material"], {"custom","wood","steel","stone","rubber","plastic","glass","ice","felt"}, f"{f}.rigid.material", "object.schema")
        if "density" in rg: range_ok(rg["density"], 0, 50, f"{f}.rigid.density", "object.schema")
        if "angular" in rg: range_ok(rg["angular"], 0, 50, f"{f}.rigid.angular", "object.schema")
        if "modelScale" in rg: range_ok(rg["modelScale"], 0.01, 30, f"{f}.rigid.modelScale", "object.schema")

if total_parts > 600: fail(f"total parts {total_parts} > 600")
# PLACEMENT warnings: overlapping bases (bounding circles) — official checker flags these
for _i, _a in enumerate(pieces):
    if not all(isinstance(_a.get(k), (int, float)) for k in ("xIn", "yIn", "diameterIn")): continue
    for _b in pieces[_i+1:]:
        if not all(isinstance(_b.get(k), (int, float)) for k in ("xIn", "yIn", "diameterIn")): continue
        if math.hypot(_a["xIn"] - _b["xIn"], _a["yIn"] - _b["yIn"]) < (_a["diameterIn"] + _b["diameterIn"]) / 2 - 1e-9:
            warn(f"PLACEMENT: bases of {_a['id']!r} and {_b['id']!r} overlap")

# ---------- modules ----------
mod = d.get("modules", {})
allowed_mod = {"lobby","network","chat","replay","controls","score","turns","initiative","dice","void","cards","tokens","animation","camera","environment","deployment","measure","sight","terrain","objects","movement","ranks","transports","health","auras","objectives","army","models"}
no_extra(mod, allowed_mod, "modules", "manifest schema")
if "lobby" in mod:
    required(mod["lobby"], ["title","blue","red"], "modules.lobby", "manifest schema")
    str_ok(mod["lobby"]["title"], 1, 50, "modules.lobby.title", "manifest schema")
    str_ok(mod["lobby"]["blue"], 1, 22, "modules.lobby.blue", "manifest schema")
    str_ok(mod["lobby"]["red"], 1, 22, "modules.lobby.red", "manifest schema")
if "network" in mod:
    enum_ok(str(mod["network"].get("watch")).lower(), {"true","false"}, "modules.network.watch", "manifest schema")
    enum_ok(str(mod["network"].get("stun")).lower(), {"true","false"}, "modules.network.stun", "manifest schema")
if "chat" in mod:
    range_ok(mod["chat"].get("seconds",-1), 1, 12, "modules.chat.seconds", "manifest schema")
    enum_ok(str(mod["chat"].get("chat")).lower(), {"true","false"}, "modules.chat.chat", "manifest schema")
if "replay" in mod:
    enum_ok(str(mod["replay"].get("undo")).lower(), {"true","false"}, "modules.replay.undo", "manifest schema")
    enum_ok(str(mod["replay"].get("branch")).lower(), {"true","false"}, "modules.replay.branch", "manifest schema")
if "controls" in mod:
    for k in ("roll","end","view","ping"):
        str_ok(mod["controls"].get(k,""), 1, 1, f"modules.controls.{k}", "manifest schema")
if "score" in mod:
    required(mod["score"], ["x","y","label","target","start"], "modules.score", "manifest schema")
    range_ok(mod["score"]["x"], 0, 100, "modules.score.x", "manifest schema")
    range_ok(mod["score"]["y"], 0, 100, "modules.score.y", "manifest schema")
    str_ok(mod["score"]["label"], 1, 16, "modules.score.label", "manifest schema")
    range_ok(mod["score"]["target"], 0, 999, "modules.score.target", "manifest schema")
    range_ok(mod["score"]["start"], 0, 999, "modules.score.start", "manifest schema")
if "turns" in mod:
    required(mod["turns"], ["phases","movePhase","drawPhase","rounds","enforce"], "modules.turns", "manifest schema")
    str_ok(mod["turns"]["phases"], 1, 100, "modules.turns.phases", "manifest schema")
    range_ok(mod["turns"]["movePhase"], 0, 50, "modules.turns.movePhase", "manifest schema")
    range_ok(mod["turns"]["drawPhase"], 0, 50, "modules.turns.drawPhase", "manifest schema")
    range_ok(mod["turns"]["rounds"], 0, 100, "modules.turns.rounds", "manifest schema")
    enum_ok(str(mod["turns"]["enforce"]).lower(), {"true","false"}, "modules.turns.enforce", "manifest schema")
if "tokens" in mod:
    required(mod["tokens"], ["x","y","label","start","cap","cardCost"], "modules.tokens", "manifest schema")
    range_ok(mod["tokens"]["x"], 0, 100, "modules.tokens.x", "manifest schema")
    range_ok(mod["tokens"]["y"], 0, 100, "modules.tokens.y", "manifest schema")
    str_ok(mod["tokens"]["label"], 1, 20, "modules.tokens.label", "manifest schema")
    range_ok(mod["tokens"]["start"], 0, 999, "modules.tokens.start", "manifest schema")
    range_ok(mod["tokens"]["cap"], 1, 999, "modules.tokens.cap", "manifest schema")
    range_ok(mod["tokens"]["cardCost"], 0, 999, "modules.tokens.cardCost", "manifest schema")
if "camera" in mod:
    required(mod["camera"], ["top","zoom"], "modules.camera", "manifest schema")
    range_ok(mod["camera"]["zoom"], 0.75, 3, "modules.camera.zoom", "manifest schema")
if "environment" in mod:
    required(mod["environment"], ["grid","mat","intensity"], "modules.environment", "manifest schema")
    pattern_ok(mod["environment"]["mat"], r"^#[0-9a-fA-F]{6}$", "modules.environment.mat", "manifest schema")
    range_ok(mod["environment"]["intensity"], 0.25, 2, "modules.environment.intensity", "manifest schema")
if "deployment" in mod:
    required(mod["deployment"], ["axis","depth","hide"], "modules.deployment", "manifest schema")
    enum_ok(mod["deployment"]["axis"], {"Left / right","Top / bottom"}, "modules.deployment.axis", "manifest schema")
    range_ok(mod["deployment"]["depth"], 5, 45, "modules.deployment.depth", "manifest schema")
if "measure" in mod:
    required(mod["measure"], ["units","precision"], "modules.measure", "manifest schema")
    enum_ok(mod["measure"]["units"], {"in","cm"}, "modules.measure.units", "manifest schema")
    range_ok(mod["measure"]["precision"], 0, 2, "modules.measure.precision", "manifest schema")
if "sight" in mod:
    required(mod["sight"], ["pieces"], "modules.sight", "manifest schema")
if "terrain" in mod:
    required(mod["terrain"], ["solid","blocks","tint"], "modules.terrain", "manifest schema")
    pattern_ok(mod["terrain"]["tint"], r"^#[0-9a-fA-F]{6}$", "modules.terrain.tint", "manifest schema")
if "objects" in mod:
    required(mod["objects"], ["copies"], "modules.objects", "manifest schema")
    range_ok(mod["objects"]["copies"], 1, 40, "modules.objects.copies", "manifest schema")
if "army" in mod:
    required(mod["army"], ["budget","enforce"], "modules.army", "manifest schema")
    range_ok(mod["army"]["budget"], 1, 100000, "modules.army.budget", "manifest schema")
    enum_ok(str(mod["army"]["enforce"]).lower(), {"true","false"}, "modules.army.enforce", "manifest schema")
if "models" in mod:
    required(mod["models"], ["match","scale"], "modules.models", "manifest schema")
    no_extra(mod["models"], {"match","scale"}, "modules.models", "manifest schema")
    enum_ok(str(mod["models"]["match"]).lower(), {"true","false"}, "modules.models.match", "manifest schema")
    range_ok(mod["models"]["scale"], 0.1, 12, "modules.models.scale", "manifest schema")

# ---------- design ----------
if "design" in d:
    des = d["design"]
    required(des, ["players"], "design", "manifest schema")
    no_extra(des, {"players","additional","privateHands","stats","goals","all","sounds"}, "design", "manifest schema")
    range_ok(des["players"], 1, 6, "design.players", "manifest schema")

# ---------- simulation ----------
if "simulation" in d:
    sim = d["simulation"]
    required(sim, ["mode"], "simulation", "manifest schema")
    enum_ok(sim["mode"], {"tabletop","realistic","custom"}, "simulation.mode", "manifest schema")
    if "floor" in sim: enum_ok(sim["floor"], {"custom","wood","steel","stone","rubber","plastic","glass","ice","felt"}, "simulation.floor", "manifest schema")
    if "quality" in sim: enum_ok(sim["quality"], {"fast","balanced","high"}, "simulation.quality", "manifest schema")

# ---------- identity ----------
if "identity" in d:
    ident = d["identity"]
    no_extra(ident, {"accent","description","category","players","logo","cover","background","menu"}, "identity", "manifest schema")
    if "accent" in ident: pattern_ok(ident["accent"], r"^#[0-9A-Fa-f]{6}$", "identity.accent", "manifest schema")
    if "description" in ident: str_ok(ident["description"], 0, 180, "identity.description", "manifest schema")
    if "category" in ident: str_ok(ident["category"], 0, 30, "identity.category", "manifest schema")
    if "players" in ident: str_ok(ident["players"], 0, 22, "identity.players", "manifest schema")

# ---------- tableDisplays ----------
if "tableDisplays" in d:
    tds = d["tableDisplays"]
    if not isinstance(tds, list) or not (1 <= len(tds) <= 12): fail(f"tableDisplays: expected 1-12 items, got {len(tds) if isinstance(tds,list) else 'n/a'}")
    else:
        for j, td in enumerate(tds):
            tf = f"tableDisplays[{j}]"
            required(td, ["kind","title","xIn","yIn","widthIn"], tf, "manifest schema")
            no_extra(td, {"kind","title","xIn","yIn","widthIn"}, tf, "manifest schema")
            enum_ok(td["kind"], {"score","turn","label"}, f"{tf}.kind", "manifest schema")
            str_ok(td["title"], 1, 42, f"{tf}.title", "manifest schema")
            range_ok(td["xIn"], 0, 500, f"{tf}.xIn", "manifest schema")
            range_ok(td["yIn"], 0, 500, f"{tf}.yIn", "manifest schema")
            range_ok(td["widthIn"], 0.5, 240, f"{tf}.widthIn", "manifest schema")
            # Client EI(): xIn/yIn are the display CENTRE; half-height is
            # (width/2)*0.4. The named display must sit fully inside a
            # module table ("Keep the named display fully inside...").
            try:
                _half = td["widthIn"] / 2
                _hh = _half * 0.4
                if (not d.get("modules") or td["xIn"] < _half - 1e-6
                        or td["xIn"] + _half > d["table"]["widthIn"] + 1e-6
                        or td["yIn"] < _hh - 1e-6
                        or td["yIn"] + _hh > d["table"]["depthIn"] + 1e-6):
                    fail(f"{tf}: display extends outside module table "
                         f"(centre {td['xIn']},{td['yIn']} w={td['widthIn']} on "
                         f"{d['table']['widthIn']}x{d['table']['depthIn']})")
            except (KeyError, TypeError, ValueError):
                pass  # field errors already reported by the checks above


# ---------- hub ----------
if "hub" in d:
    hub = d["hub"]
    required(hub, ["heading","menu","sidebar","pages"], "hub", "manifest schema")
    no_extra(hub, {"heading","menu","sidebar","pages","roster"}, "hub", "manifest schema")
    str_ok(hub["heading"], 1, 64, "hub.heading", "manifest schema")
    if not isinstance(hub["menu"], list) or not (1 <= len(hub["menu"]) <= 30): fail("hub.menu: expected 1-30 items")
    else:
        for j, m in enumerate(hub["menu"]): pattern_ok(m, r"^[a-z0-9][a-z0-9-]*$", f"hub.menu[{j}]", "manifest schema")
    if isinstance(hub.get("menu"), list) and "collection" in hub["menu"] and "models" not in (d.get("modules") or {}):
        fail("hub.menu: 'collection' needs modules.models (Model library) — client EI rejects it otherwise")
    if not isinstance(hub["sidebar"], list) or not (0 <= len(hub["sidebar"]) <= 48): fail("hub.sidebar: expected 0-48 items")
    else:
        for j, s in enumerate(hub["sidebar"]): pattern_ok(s, r"^[a-z0-9][a-z0-9-]*$", f"hub.sidebar[{j}]", "manifest schema")
    if not isinstance(hub["pages"], list) or not (0 <= len(hub["pages"]) <= 12): fail("hub.pages: expected 0-12 items")
    else:
        page_ids = set()
        for j, pg in enumerate(hub["pages"]):
            pf = f"hub.pages[{j}]"
            required(pg, ["id","title","body","controls"], pf, "manifest schema")
            no_extra(pg, {"id","title","body","controls"}, pf, "manifest schema")
            pattern_ok(pg["id"], r"^[a-z][a-z0-9-]*$", f"{pf}.id", "manifest schema")
            str_ok(pg["title"], 1, 64, f"{pf}.title", "manifest schema")
            str_ok(pg["body"], 1, 1200, f"{pf}.body", "manifest schema")
            if pg["id"] in page_ids: fail(f"{pf}.id: duplicate {pg['id']!r}")
            page_ids.add(pg["id"])
            controls = pg["controls"]
            if not isinstance(controls, list) or not (0 <= len(controls) <= 20): fail(f"{pf}.controls: expected 0-20 items")
            else:
                for k, c in enumerate(controls):
                    cf = f"{pf}.controls[{k}]"
                    required(c, ["kind","label"], cf, "manifest schema")
                    no_extra(c, {"kind","label","start","max","options","action"}, cf, "manifest schema")
                    enum_ok(c["kind"], {"counter","toggle","choice","action"}, f"{cf}.kind", "manifest schema")
                    str_ok(c["label"], 1, 64, f"{cf}.label", "manifest schema")
                    if "start" in c: range_ok(c["start"], 0, 99999, f"{cf}.start", "manifest schema")
                    if "max" in c: range_ok(c["max"], 0, 99999, f"{cf}.max", "manifest schema")
                    if "options" in c:
                        if not isinstance(c["options"], list) or not (2 <= len(c["options"]) <= 20): fail(f"{cf}.options: expected 2-20 items")
                        else:
                            for o in c["options"]: str_ok(o, 1, 64, f"{cf}.options", "manifest schema")
                    if "action" in c: pattern_ok(c["action"], r"^[a-z0-9][a-z0-9-]*$", f"{cf}.action", "manifest schema")

# ---------- engine ----------
if "engine" in d:
    eng = d["engine"]
    required(eng, ["minimumVersion","apiVersion"], "engine", "manifest schema")
    no_extra(eng, {"minimumVersion","apiVersion","saveVersion","required","optional"}, "engine", "manifest schema")
    pattern_ok(eng["minimumVersion"], r"^(0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})[.](0|[1-9][0-9]{0,8})(-(alpha|beta|rc)[.](0|[1-9][0-9]{0,8}))?$", "engine.minimumVersion", "manifest schema")
    range_ok(eng["apiVersion"], 1, 65535, "engine.apiVersion", "manifest schema")

# ---------- COPY_CAPACITY (docs: reserve slots for new objects on a 100-object table) ----------
_objs = mod.get("objects") if isinstance(mod, dict) else None
if isinstance(_objs, dict) and isinstance(_objs.get("copies"), int):
    if len(pieces) + _objs["copies"] > 100:
        warn(f"COPY_CAPACITY: {len(pieces)} pieces + objects.copies={_objs['copies']} exceeds the 100-object budget")

# ---------- report ----------
print(f"pieces: {len(pieces)} (limit 400) · parts: {total_parts} (limit 600) · bytes: {BYTES} (limit 262144)")
if problems:
    print(f"\n❌ {len(problems)} problem(s) found:")
    for p in problems: print("  -", p)
    sys.exit(1)
if warnings:
    print(f"\n⚠️ {len(warnings)} warning(s) (non-blocking, like the official checker):")
    for w in warnings: print("  -", w)
print("\n✅ game.json passes every constraint checked against the official schema")
