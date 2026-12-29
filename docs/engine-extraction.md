# Ironfield Engine Extraction

Source: `Ironfield-1.0.0-alpha.42-Windows-x64.zip` (the actual Ironfield VTT
client), extracted from the JS bundle embedded in `Ironfield.exe`.

## What was extracted

The client is a WebView2-based Windows app. The entire game engine ships as
minified JavaScript embedded in the `.text` section of the executable. The
embedded JS was extracted (12.8 MB across 8 runs) and mined for the
**authoritative** schema and validation logic — far more complete and
accurate than the schema pages served from `playironfield.com`.

### `infinity-n5-mod/schema/community.schema.json`

The **real `ironfield.community/1` JSON Schema**, extracted verbatim from the
client. It is a complete Draft 2020-12 schema (120,944 bytes) with:

- `$schema: https://json-schema.org/draft/2020-12/schema`
- `type: "object"`, `additionalProperties: false`
- `required: ["format","id","title","version","author","licence","table","pieces","objective"]`
- `properties` covering every field the engine accepts:
  `orders, services, requires, menuMusic, assets, hub, tableDisplays,
  expedition, media, format, id, title, version, encounter, engine, author,
  licence, table, pieces, objective, victory, rules, modules, identity, flow,
  route, widgets, design, simulation`
- `$defs`: `colour, offset, dimension, part, physics, label, size, piece,
  widget, rigid, zone, link`

**Key correction vs the schema pages:** the engine has **29 modules**, not 28
— it includes a `combat` module (`modules.combat` with `shots` and
`damage`) that the published schema pages omit.

### Extension validator (`Vw`)

The client's own `Vw()` function validates `ironfield.extension/1` manifests
before accepting a reviewed extension. `tools/validate.py` ports it
faithfully. Authoritative constraints it enforces:

- Exactly these keys: `format, id, title, version, author, licence,
  objective, requires, saveVersion, parts, approval` (no extras).
- `id`: `^[a-z][a-z0-9-]{2,55}$` (note: 55, not 47 — the community id cap).
- `version`: semver `^(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){2}$`.
- `requires`: exactly `isolated-view, local-collections, scoped-storage`,
  plus `room-network` if present; all values must be `1`.
- `saveVersion`: must be exactly `1`.
- `parts`: array of **2–8** items (not 1), each `{bytes, sha256}` with
  `sha256` = 64-hex and `bytes` in `1..5242880` (5 MiB).
- `approval`: 88-char base64 (86 + `==`), canonical (re-encode matches).
  The real signature is an Ed25519 verification of
  `"ironfield/"+id+"/1\n"+JSON.stringify(requires)`; the placeholder in the
  scaffold is format-valid but unsigned.

## How to use

```bash
# Full schema validation (needs jsonschema in the venv):
.venv/bin/python tools/validate.py <game.json>

# Set up the venv:
python3 -m venv .venv && .venv/bin/pip install jsonschema
```

Exit codes: `0` pass, `1` invalid, `2` tool error — matching the official
checker.

## Verification

- The uploaded `game.json` (community format) validates **PASS** against the
  real schema.
- A deliberately corrupted file (bad id, out-of-range `widthIn`, empty
  `pieces`) is caught with 3 errors.
- The extension scaffold validates **PASS** against the real `Vw()` logic.
