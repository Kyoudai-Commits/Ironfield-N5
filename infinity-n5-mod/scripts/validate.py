#!/usr/bin/env python3
"""Validate against the Ironfield client's own extension checks.

Mirrors, from Ironfield.exe 1.0.0-alpha.42 (read 2026-12-29):
  - Vw(): descriptor shape (exact keys; id/version/string patterns;
    requires = isolated-view+local-collections+scoped-storage, each 1,
    room-network optional; saveVersion 1; parts 2..8, each exactly
    {bytes,sha256}, 1..5242880 bytes; approval 88-char base64 shape).
  - ko()/pC(): approval must be a 64-byte Ed25519 signature by
    Ironfield's release key (public JWK embedded in the client) over
    "ironfield/extension/1 " + JSON.stringify(manifest w/o approval).
    This script CANNOT verify a real signature to a PASS: with the
    alpha.42 public key, straightforward reconstructions did not verify
    even Table40's shipped manifests (tested 2026-12-29) — signer
    canonicalisation/key version is Ironfield's side. A zero placeholder
    is reported as UNSIGNED, never as PASS.
  - Zk()/ha(): parts except the last concatenated = UTF-8 guest script
    (fatal decode; no "</script", no NUL); last part = data buffer.
  - IFP1 container re-parsed and hash-verified.

Usage: python3 scripts/validate.py [path/to/game.json]
Exit: 0 = descriptor+payload valid (signature may be placeholder,
      reported loudly); 1 = structural failure.
"""
import base64
import hashlib
import json
import re
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAX_PART = 5_242_880
# Docs campaign compiler: "bundles the entry and its dependencies into at most eight 4 MiB parts"
# (https://playironfield.com/docs.html#campaigns). The client enforces 5 MiB; exceeding the
# documented 4 MiB spec is flagged as a warning so a future SDK build splits parts correctly.
MAX_PART_SPEC = 4_194_304
problems = []
warnings = []


def fail(m):
    problems.append(m)


def warn(m):
    warnings.append(m)


def main():
    game = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "game.json"
    base = game.parent if game.parent == ROOT else ROOT
    try:
        raw = game.read_bytes()
        d = json.loads(raw)
    except Exception as e:
        print(f"FAILED to read {game}: {e}")
        return 1

    # --- Vw descriptor checks (client) ---
    keys = ["format", "id", "title", "version", "author", "licence",
            "objective", "requires", "saveVersion", "parts", "approval"]
    if set(d) != set(keys):
        fail(f"descriptor keys {sorted(d)} != exact client keys {keys}")
    if d.get("format") != "ironfield.extension/1":
        fail(f"format: {d.get('format')!r} != ironfield.extension/1")
    if not re.fullmatch(r"[a-z][a-z0-9-]{2,55}", d.get("id", "")):
        fail(f"id: {d.get('id')!r} fails ^[a-z][a-z0-9-]{{2,55}}$")
    if not re.fullmatch(r"(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){2}", d.get("version", "")):
        fail(f"version: {d.get('version')!r} not semver (client pattern)")
    for f in ["title", "author", "licence", "objective"]:
        v = d.get(f, "")
        if not isinstance(v, str) or not v.strip() or len(v) > 500:
            fail(f"{f}: must be non-empty trimmed string <=500 chars (got {len(v) if isinstance(v,str) else type(v)})")
    req = d.get("requires") or {}
    expected_req = {"isolated-view", "local-collections", "scoped-storage"}
    if "room-network" in req:
        expected_req.add("room-network")
    if set(req) != expected_req or any(v != 1 for v in req.values()):
        fail(f"requires: {req!r} must be exactly {sorted(expected_req)} each =1")
    if d.get("saveVersion") != 1:
        fail(f"saveVersion: {d.get('saveVersion')!r} != 1")
    parts = d.get("parts") or []
    if not (2 <= len(parts) <= 8):
        fail(f"parts: {len(parts)} outside client range 2..8")
    for i, p in enumerate(parts):
        if set(p) != {"bytes", "sha256"}:
            fail(f"parts[{i}]: keys {sorted(p)} != exactly [bytes, sha256]")
        if not re.fullmatch(r"[a-f0-9]{64}", p.get("sha256", "")):
            fail(f"parts[{i}].sha256: not lowercase sha256 hex")
        if not (isinstance(p.get("bytes"), int) and 1 <= p["bytes"] <= MAX_PART):
            fail(f"parts[{i}].bytes: {p.get('bytes')!r} outside 1..{MAX_PART}")
        if isinstance(p.get("bytes"), int) and p["bytes"] > MAX_PART_SPEC:
            warn(f"parts[{i}].bytes: {p['bytes']} exceeds the documented 4 MiB campaign-part limit ({MAX_PART_SPEC}); client max is 5 MiB, a spec-conformant build would split")
    approval = d.get("approval", "")
    approval_is_placeholder = False
    if not re.fullmatch(r"[A-Za-z0-9+/]{86}==", approval or ""):
        fail("approval: fails client shape /^[A-Za-z0-9+/]{86}==$/")
    else:
        try:
            decoded = base64.b64decode(approval, validate=True)
            if base64.b64encode(decoded).decode() != approval or len(decoded) != 64:
                fail("approval: base64 round-trip/length check failed")
            elif decoded == b"\x00" * 64:
                approval_is_placeholder = True
                warn("approval is 64 ZERO BYTES (placeholder): descriptor-shape valid but "
                     "UNSIGNED — client will stop with 'needs release review' / "
                     "'Unverified extension' until Ironfield signs these exact parts")
        except Exception as e:
            fail(f"approval: base64 decode failed: {e}")

    # --- ha/Zk payload checks (client) ---
    payload_parts = []
    for i, p in enumerate(parts):
        asset = base / "assets" / f"{p.get('sha256')}.bin"
        if not asset.exists():
            fail(f"parts[{i}]: missing assets/{p.get('sha256')}.bin")
            continue
        data = asset.read_bytes()
        if len(data) != p["bytes"]:
            fail(f"parts[{i}]: size manifest={p['bytes']} file={len(data)}")
        if hashlib.sha256(data).hexdigest() != p["sha256"]:
            fail(f"parts[{i}]: sha256 mismatch")
        payload_parts.append(data)
    if len(payload_parts) == len(parts) and parts:
        script_bytes = b"".join(payload_parts[:-1])
        data_bytes = payload_parts[-1]
        try:
            script = script_bytes.decode("utf-8")  # fatal, like client TextDecoder
            if "</script" in script.lower():
                fail("guest script contains '</script' (client rejects packaging)")
            if "\x00" in script:
                fail("guest script contains NUL (client rejects packaging)")
        except UnicodeDecodeError as e:
            fail(f"guest script (parts except last) is not valid UTF-8: {e}")
            script = ""
        try:
            dj = json.loads(data_bytes)
            warn(f"data part rulesStatus={dj.get('rulesStatus')!r} "
                 f"({len(data_bytes)} bytes)") if dj.get("rulesStatus") == "missing" else None
        except Exception:
            warn("data part is not JSON (opaque to validator; guest receives it as ArrayBuffer)")

    # --- IFP1 container ---
    container = base / "Ironfield-N5.ironfield"
    if container.exists():
        blob = container.read_bytes()
        if blob[:4] != b"IFP1":
            fail("Ironfield-N5.ironfield: bad magic")
        else:
            (n,) = struct.unpack("<I", blob[4:8])
            try:
                entries = json.loads(blob[8:8 + n])
            except Exception as e:
                fail(f"Ironfield-N5.ironfield: bad index JSON: {e}")
                entries = []
            off = 8 + n
            for path, size, sha in entries:
                chunk = blob[off:off + size]
                off += size
                if hashlib.sha256(chunk).hexdigest() != sha:
                    fail(f"Ironfield-N5.ironfield: {path} sha mismatch")
                if path == "game.json" and chunk != raw:
                    fail("Ironfield-N5.ironfield: embedded game.json differs from disk")
            if off != len(blob):
                fail(f"Ironfield-N5.ironfield: trailing bytes {off} != {len(blob)}")
    else:
        warn("Ironfield-N5.ironfield missing (run scripts/build.py)")

    print(f"manifest: {game} ({len(raw)} bytes), parts: {len(parts)}")
    for w in warnings:
        print(f"WARNING: {w}")
    if problems:
        for p in problems:
            print(f"FAIL: {p}")
        print("❌ extension package FAILS client-mirrored structural validation")
        return 1
    if approval_is_placeholder:
        print("✅ descriptor + payload pass client-mirrored structural validation "
              "(signature: see WARNING — unsigned placeholder is NOT a pass)")
    else:
        print("✅ descriptor + payload pass client-mirrored structural validation "
              "(approval present and shape-valid; signature itself is verified "
              "by the Ironfield client against its release key)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
