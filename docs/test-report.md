# Test report — Ironfield N5 table

Date: 2026-12-28. All tests were **static and in-repo**. No browser checker or
`/play` session has been run in this sandbox — do not claim "passes" beyond what
is listed below.

## What ran (real outcomes)

### 1. Repository / git check
```
git log --oneline -3 → e8de39e Initial commit (on branch arena/0a97de31-ironfield-n5)
```
- Branch is `arena/0a97de31-ironfield-n5`, branched from e8de39e of `main`.
- No commits made yet — the working tree carries only the files listed below.

### 2. Python build generator (`tools/build_game.py`) — real output
```
python3 tools/build_game.py
→ pieces: 43 | parts total: 62 | rigid bodies: 13 | bytes: 36859
```
- `game.json` written at repo root, using `ironfield.community/1` format.
- JSON is valid (`json.dump` / `json.load` — re-verified below).
- ids unique; pattern `^[a-z][a-z0-9-]{0,47}$` confirmed for all 43 piece ids.
- Objective length 582 chars (≤1000); identity description 133 chars (≤180);
  title 31 chars; table display titles all ≤42.

### 3. Geometry vs the official `object.schema.json` (re-verified via `tools/validate.py`)
- **Pawns (16)** — Sky Harvest `parts` pattern (cylinder base + cone + gem),
  full silhouette coverage S1–S8 per side: S1/S2 → 1.00 in, S3/S5/S6 → 1.57 in,
  S4/S7 → 2.17 in, S8 → 2.76 in.
  Every part: x/y/z within `[-4, 4]`; width/height/depth within `[0.01, 5]`. ✓
- **Ghost tokens (14)** — single cylinder part each, all within limits; ghost physics
  (body `ghost`, hull `circle`): 2× objectives + 2× reserves at 1.3–2.0 in, 10× state
  tokens at 1.1 in. ✓
- **Big buildings (3) + low cover (10)** — `rigid` geometry pattern (docs example
  pattern), box shape for steel towers and square low cover; **oval** shape for 4
  centre-band + zone-side low cover (elongated stone mounds — original design, not a
  copied layout). rigid width/depth ≤ 240, height ≤ 240. ✓
- **Physics** — every piece supplies the 6 required fields
  (`body`, `hull`, `mass`, `friction`, `bounce`, `drag`) per the conditional rule.
  Dynamic body pieces use the canonical Sky Harvest values
  (`mass 1, friction 0.5, bounce 0.35, drag 3`). ✓

### 4. Manifest schema spot checks (from official schemas, 2026-12-28)
- `format` = `ironfield.community/1` ✓
- `id` = `ironfield-n5-neutral` (pattern `^[a-z][a-z0-9-]{2,47}$`, 20 chars) ✓
- `version` = `1.0.0` (pattern `^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$`) ✓
- `table.surface` = `slate` — **valid** (enum: slate/moss/sand/glacier) ✓
- `table.movement` = `move` — **valid** (enum: both/move/flick) ✓
- `tableDisplays[].kind` = `label` — **valid** (enum: score/turn/label) ✓;
  widthIn 11 / 11 / 16 within 0.5–240 ✓; xIn/yIn within 0–500 ✓
- `modules` — every key matches the 28-module allowlist; values within caps:
  lobby (title ≤50, blue/red ≤22), score (x/y 0–100, label ≤16, target/start ≤999),
  turns (phases ≤100, rounds 0–100, enforce boolean), tokens (label ≤20), camera
  (zoom 0.75–3), environment (intensity 0.25–2), deployment (axis in
  `Left / right | Top / bottom`, depth 5–45), sight (boolean), army (budget 1–100000)
  ✓
- `design.players` = 2 (1–6) ✓; `simulation.mode` = `tabletop` (enum
  tabletop/realistic/custom) ✓; `floor` = `felt` (enum custom/wood/steel/stone/
  rubber/plastic/glass/ice/felt) ✓
- Budget: 43 pieces ≤ 100 ✓; 62 parts ≤ 600 ✓; largest diameter 6 in ≤ 240 ✓;
  manifest 36,859 bytes ≤ 262,144 ✓

### 4. Static schema validation (`tools/validate.py`) — real output
(extended to cover `hub`, `engine`, `tableDisplays` and `design`)
```
python3 tools/validate.py
→ manifest: 36859 bytes (budget 262144)
pieces: 43 (limit 400) · parts: 62 (limit 600) · bytes: 36859 (limit 262144)
✅ game.json passes every constraint checked against the official schema
```

### 5. Static layout preview (`tools/preview.py`)
- `docs/preview.svg` rendered and read back — 43 pieces visible (16 pawns incl. S5/S6/S8; oval covers shown as mounds), deploy zones
  drawn first, then pieces on top, centre line marked, BLUE/RED legends.
- The deploy zone rects are drawn before pieces; no clipping of the piece tray.

## What was NOT tested (honest gaps)

- ❌ **In-browser import.** No Creator Kit, no `check.mjs`, no /`/play` session
  available in this sandbox (shell network blocked; kit zip fetch failed). A human
  must run **My Games → Create a game → Import game.json** in the browser and
  confirm the package opens, pieces render and don't intersect badly.
- ❌ **Physics/table feel.** Anchored buildings vs ghost tokens vs pawn movement
  — not simulated. The pawn dynamic body is a reference stand-in, not a rule.
- ❌ **Sighting / line of fire** — the `sight` module is opt-in and does NOT encode
  N5's 180° vision or LoF — not tested, and not expected.
- ❌ **N5 rules coverage** — all rules are manual and untested (see
  `docs/rules-coverage.md`).
- ❌ **Table display coordinates** — `xIn/yIn` semantics for labels are unverified
  (likely physical inches on the table); labels use 2.5 / 46.8 inches.

## Commands that would validate fully (run in a browser sandbox)

```
ls -l /home/user/Ironfield-N5/game.json
wc -c /home/user/Ironfield-N5/game.json
python3 -c "import json; d=json.load(open('/home/user/Ironfield-N5/game.json')); print('format',d['format'],'pieces',len(d['pieces']),'parts',sum(len(p.get('parts',[])) for p in d['pieces']))"
```
Then, in the browser:
1. Import `game.json` via **My Games → Create a game → Import game.json**.
2. Open Playtest — confirm all 43 pieces render (16 pawns incl. S5/S6/S8), blue/red zones are distinct, and the table displays read.
3. Set the module toggles if any fail to import — fall back to simpler modules and re-test.
4. Confirm ghost tokens pass through other pieces.

## Status line

> **Static-validated, untested in browser.** Treat this as a playtest-ready
> reference package pending a human browser check. Not an official Corvus Belli
> product. Not a full N5 rules engine.
