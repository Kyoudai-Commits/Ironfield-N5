#!/usr/bin/env python3
"""Build the Ironfield N5 extension package in the client's real format.

Format reverse-engineered 2026-12-29 from the Ironfield 1.0.0-alpha.42
client (Ironfield.exe, shipped in this repo) and Table40 v1.4.0:

Descriptor (client fn Vw + ko):
  game.json keys exactly [format,id,title,version,author,licence,
  objective,requires,saveVersion,parts,approval];
  id ^[a-z][a-z0-9-]{2,55}$; version semver; title/author/licence/
  objective trimmed 1..500 chars; requires exactly isolated-view,
  local-collections, scoped-storage (=1) plus optional room-network;
  saveVersion 1; parts 2..8 entries {bytes,sha256}, each
  1..5,242,880 bytes; approval /^[A-Za-z0-9+/]{86}==$/ (64-byte
  Ed25519 signature by Ironfield's release key over
  "ironfield/extension/1 " + JSON.stringify(manifest-without-approval)).

Payload (client fn Zk + ha):
  parts are fetched and sha256-verified; ALL PARTS EXCEPT THE LAST are
  concatenated, UTF-8-decoded (fatal), CRLF-normalized and run as a
  classic <script> in a sandboxed iframe; the LAST part is passed to
  the guest as an ArrayBuffer (`data`) in the ironfield:init message.
  Hence: >=2 parts, script chunks first, exactly one data part last
  (<=5 MiB — embed larger data in the script text instead).

Guest script built here = rules bundle (scripts/bundle_rules.mjs
ESM->classic transform of src/rules/**, window.N5Rules) +
src/controller/state-bridge.js (export prefixes stripped) +
src/guest/rules-adapter.js (guest<->rules seam) + src/guest/entry.js.
Rules-dependent controller methods (index.js/action-handlers.js, ESM)
stay host-side only; the guest uses the port protocol (store/…)
directly, and adjudicates move/attack through window.N5Rules when the
bundle loaded. Aggregated data JSON goes in the data part, including a
slim army-catalog bundle (scripts/build_catalogs.py) so official army
codes from the Infinity Army builder can be imported in the guest.

Also writes Ironfield-N5.ironfield (IFP1 single-file container:
b"IFP1" + uint32le index len + JSON [[path,size,sha256],...] +
concatenated bytes) mirroring Table40.ironfield structure.

APPROVAL below defaults to 64 zero bytes (shape-valid,
signature-invalid): an explicit placeholder, which the client
reports as "Unverified extension". Only Ironfield release review
can sign (Ed25519 by Ironfield's release key over the manifest
without `approval`, part hashes included). Once Ironfield issues a
signature for an unchanged build, inject it without touching the
parts:  IRONFIELD_APPROVAL=<issued base64 signature> python3 scripts/build.py
Any later part change invalidates that signature — rebuilds are
deterministic, so the same sources reproduce the signed parts.
"""
import base64
import gzip
import hashlib
import json
import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
GAME_JSON = ROOT / "game.json"
CONTAINER = ROOT / "Ironfield-N5.ironfield"
MAX_PART = 5_242_880

# 64 zero bytes -> 88-char base64 ending "==" (descriptor shape-valid).
PLACEHOLDER_APPROVAL = base64.b64encode(b"\x00" * 64).decode()


def approval_value():
    """Issued Ironfield signature from the environment, or placeholder.

    The signature is meant to be distributed inside the package (it is
    not a credential); this only changes the descriptor field, never
    the parts. Shape is validated here; signature validity itself is
    checked by the Ironfield client against its release key.
    """
    issued = os.environ.get("IRONFIELD_APPROVAL", "").strip()
    if not issued:
        return PLACEHOLDER_APPROVAL
    if not re.fullmatch(r"[A-Za-z0-9+/]{86}==", issued):
        raise SystemExit("IRONFIELD_APPROVAL fails client shape ^[A-Za-z0-9+/]{86}==$")
    try:
        decoded = base64.b64decode(issued, validate=True)
    except Exception as e:
        raise SystemExit(f"IRONFIELD_APPROVAL is not valid base64: {e}")
    if len(decoded) != 64 or base64.b64encode(decoded).decode() != issued:
        raise SystemExit("IRONFIELD_APPROVAL must decode to exactly 64 bytes")
    return issued


def strip_exports(js_text):
    out = []
    for line in js_text.splitlines():
        if line.startswith("export "):
            line = line[len("export "):]
        out.append(line)
    return "\n".join(out)


def build_rules_bundle():
    """ESM->classic transform of src/rules/** into build/n5-rules.js."""
    node = shutil.which("node")
    if not node:
        raise SystemExit("node not found on PATH — needed to bundle src/rules (scripts/bundle_rules.mjs)")
    proc = subprocess.run(
        [node, str(ROOT / "scripts" / "bundle_rules.mjs")],
        capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"rules bundler failed:\n{proc.stdout}{proc.stderr}")
    bundle = (ROOT / "build" / "n5-rules.js").read_text(encoding="utf-8")
    print(f"rules bundle: {proc.stdout.strip()}")
    return bundle


def build_script_text():
    bundle = build_rules_bundle()
    bridge = (ROOT / "src/controller/state-bridge.js").read_text(encoding="utf-8")
    adapter = (ROOT / "src/guest/rules-adapter.js").read_text(encoding="utf-8")
    entry = (ROOT / "src/guest/entry.js").read_text(encoding="utf-8")
    script = (
        "// Ironfield N5 guest script (built by scripts/build.py).\n"
        "// bundle: rules (window.N5Rules) + state-bridge (exports stripped)"
        " + rules-adapter + guest/entry\n"
        + bundle + "\n;\n" + strip_exports(bridge) + "\n;\n" + adapter + "\n;\n" + entry
    )
    if "</script" in script.lower():
        raise SystemExit("guest script contains '</script' — client would reject packaging")
    if "\x00" in script:
        raise SystemExit("guest script contains NUL — client would reject packaging")
    if "\r" in script:
        script = script.replace("\r\n", "\n").replace("\r", "\n")
    return script.encode("utf-8")


def build_army_catalogs():
    """Slim official-Army catalog bundle (build/army-catalogs.json)."""
    proc = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_catalogs.py")],
        capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"army catalog builder failed:\n{proc.stdout}{proc.stderr}")
    print(f"army catalogs: {proc.stdout.strip()}")
    return json.loads((ROOT / "build" / "army-catalogs.json").read_text(encoding="utf-8"))


def build_data_part():
    data_dir = ROOT / "data"
    files = {}
    if data_dir.is_dir():
        for path in sorted(data_dir.rglob("*.json")):
            files[path.relative_to(ROOT).as_posix()] = json.loads(path.read_text(encoding="utf-8"))
    # Official army catalogs, slimmed (no logos); guest registers the
    # needed faction on army-code import instead of fetching files.
    files["data/army-catalogs.json"] = build_army_catalogs()
    rules_present = (ROOT / "src/rules").is_dir()
    payload = {
        "format": "ironfield-n5-data/1",
        "rulesStatus": "present" if rules_present else "missing",
        "files": files,
    }
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False, sort_keys=True).encode()
    if len(raw) <= MAX_PART:
        return raw
    # Full rules/data set (incl. the 205-map IGL library) exceeds one
    # 5 MiB part as plain JSON. Store the same payload gzip+base64-wrapped
    # so everything fits the single client data part; the guest can
    # inflate it (gzip bytes after base64 decode) when it needs the data.
    wrapped = {
        "format": "ironfield-n5-data/1+gzip-b64",
        "rulesStatus": payload["rulesStatus"],
        "encoding": "gzip+base64",
        "data": base64.b64encode(gzip.compress(raw, mtime=0)).decode(),
    }
    encoded = json.dumps(wrapped, separators=(",", ":"), ensure_ascii=False, sort_keys=True).encode()
    if len(encoded) > MAX_PART:
        raise SystemExit(
            f"compressed data part {len(encoded)} bytes still exceeds one part ({MAX_PART})")
    return encoded


def main():
    script = build_script_text()
    data_part = build_data_part()

    chunks = [script[i:i + MAX_PART] for i in range(0, len(script), MAX_PART)] or [b""]
    chunk_list = chunks + [data_part]
    if not (2 <= len(chunk_list) <= 8):
        raise SystemExit(f"parts count {len(chunk_list)} outside client range 2..8")

    ASSETS.mkdir(exist_ok=True)
    for old in ASSETS.glob("*.bin"):
        old.unlink()
    parts = []
    for chunk in chunk_list:
        digest = hashlib.sha256(chunk).hexdigest()
        (ASSETS / f"{digest}.bin").write_bytes(chunk)
        parts.append({"sha256": digest, "bytes": len(chunk)})

    manifest = {
        "format": "ironfield.extension/1",
        "id": "ironfield-n5",
        "title": "Infinity N5",
        "version": "1.0.0",
        "author": "Kyoudai-Commits",
        "licence": "MIT (fan project). Unofficial community playtest. External rules, models and other material remain with their respective owners.",
        "objective": "Deploy two Infinity N5 forces on a 48x48 table, manage orders and AROs, move and fight, and score the mission over three rounds. Play offline or host a room, then revisit the match in Replays.",
        "requires": {
            "isolated-view": 1,
            "local-collections": 1,
            "scoped-storage": 1,
            "room-network": 1,
        },
        "saveVersion": 1,
        "parts": parts,
        "approval": approval_value(),
    }
    manifest_bytes = json.dumps(manifest, separators=(",", ":"), ensure_ascii=False).encode()
    GAME_JSON.write_bytes(manifest_bytes)

    entries = [[f"assets/{p['sha256']}.bin", p["bytes"], p["sha256"]] for p in parts]
    entries.append(["game.json", len(manifest_bytes), hashlib.sha256(manifest_bytes).hexdigest()])
    index_json = json.dumps(entries, separators=(",", ":")).encode()
    with open(CONTAINER, "wb") as fh:
        fh.write(b"IFP1")
        fh.write(struct.pack("<I", len(index_json)))
        fh.write(index_json)
        for _path, _size, digest in entries[:-1]:
            fh.write((ASSETS / f"{digest}.bin").read_bytes())
        fh.write(manifest_bytes)

    print(f"guest script: {len(script)} bytes ({len(chunks)} part(s)), script syntax checked by validator")
    print(f"data part: {len(data_part)} bytes (rulesStatus in data)")
    print(f"parts: {len(parts)} (client range 2..8)")
    for p in parts:
        print(f"  assets/{p['sha256']}.bin ({p['bytes']} bytes)")
    print(f"manifest: game.json ({len(manifest_bytes)} bytes), approval=" +
          ("64 zero bytes PLACEHOLDER (unsigned)" if manifest["approval"] == PLACEHOLDER_APPROVAL
           else "issued signature injected via IRONFIELD_APPROVAL"))
    print(f"container: Ironfield-N5.ironfield ({CONTAINER.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
