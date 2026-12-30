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

---

## Update 2026-12-29 — merge audit + controller fix (session c0929345)

Real commands/outputs from this sandbox (branch `arena/c0929345-ironfield-n5`).
Full findings: `docs/prompt-audit.md`.

- PR #3 (928a4ec) merged to `origin/main` (cf87fb0) after this branch split
  at 4519a66; its 6 files were brought onto this branch. As merged on main,
  `infinity-n5-mod` tests died at import:
  `ERR_MODULE_NOT_FOUND: …/src/rules/engine.js` (rules tree in no commit).
- PR #3 description claims (205 IGL maps, 1153/1153 tests, 7-part/142-file
  build) do **not** match its 6-file diff. See prompt-audit.
- After optional rules loading (`src/controller/rules-loader.js`):
  ```
  cd infinity-n5-mod && node --test
  # tests 57 · pass 55 · fail 0 · skipped 2   (IGL-map tests skip: data/igl-maps.json absent)
  ```
  Rules-dependent actions verified to return explicit missing-module errors
  (`moveUnit`, `loadMap`, `validate-move`, `list-maps`); no stubs fabricated.
- Extension packaging (Table40 pattern, format only):
  ```
  cd infinity-n5-mod && python3 scripts/build.py
  # payload 6 files -> 1 part assets/f010e797….bin (16422 bytes), deterministic across rebuilds
  python3 scripts/validate.py
  # ✅ structural PASS; WARNING approval PLACEHOLDER (not signed, not installable yet);
  # WARNING no src/rules/**, no data/** in payload
  ```
- Root community package unchanged and still passes:
  ```
  python3 tools/build_game.py   # byte-identical regeneration
  python3 tools/validate.py     # ✅ 43 pieces · 62 parts · 36859 bytes
  ```

NOT tested: Ironfield desktop import/install of either package; the
controller's assumed `api.*` surface against a real client; IGL extraction;
the claimed 68 rules modules / 1096 rules tests (not in git).

---

## Correction 2026-12-29 (later) — extension packaging format

The packaging claims in the update above were wrong in format (checked
against my own validator, not the client). Reading the alpha.42 client
(`Ironfield.exe`) and Table40's guest script showed the real format:

- Descriptor: parts **2..8** (mine shipped 1), approval must be 88-char
  base64 (mine was a short placeholder string).
- Payload: all parts except the last concatenated = UTF-8 guest script;
  last part = data ArrayBuffer in `ironfield:init`. My zip payload would
  never have run.
- Runtime: sandboxed iframe + MessagePort ops (`store`, `records`, …),
  not guessed `api.*` calls.

Fixed in `scripts/build.py`/`validate.py` (mirroring client functions
Vw/Zk/ha) + new `src/guest/entry.js`. Verified:
`node --check` on assembled guest script OK; simulated host init renders
menu, bridge constructs, `store` op round-trips; build deterministic;
validator: descriptor+payload OK, approval WARNING (unsigned);
node tests still 55 pass / 2 skip / 0 fail; root community validator PASS.
Signature self-verification note: pure-Python Ed25519 (RFC 8032 vector
passes) with the client's embedded public key did **not** verify
Table40's shipped manifests under straightforward message reconstructions
— signer canonicalisation is Ironfield's side; not claimed here.

NOT tested: real desktop import/install (Windows client), signing.

---

## Update 2026-12-29 (later) — N5-Ironfield-Project-Agent.patch implemented

`origin/main` gained `94bf415` adding `N5-Ironfield-Project-Agent.patch`
(249 files, +371,549 lines). Per user instruction it was implemented on
this branch with minimal testing, selectively: rules tree
(`src/rules/`: 66 JS modules + `templates.json` + 58 asset JSONs), data
(17 JSON files incl. 205-map `igl-maps.json`), tests (87 files; current
branch's `controller.test.mjs` kept), `schema/community.schema.json`,
reference/spec JSONs, `UPGRADED-PLAN.md`, two new docs, and the patch's
extractors were copied in. Conflicting root `README.md`/`.gitignore`,
patch `tools/validate.py`, patch extension `game.json`, and the patch's
tar-style root build were **not** overwritten over this branch's corrected
guest/packaging files.

Minimal verification run:

```text
cd infinity-n5-mod && node --test tests/engine.test.mjs tests/igl-maps.test.mjs tests/controller.test.mjs
# tests 97 · pass 97 · fail 0 · skipped 0

python3 scripts/build.py     # 2 parts; data part gzip+base64-wrapped to fit ≤5 MiB
python3 scripts/validate.py  # descriptor+payload PASS; WARNING approval unsigned placeholder
```

NOT tested this pass: full 1153-test suite on this branch, desktop
import/install, signing, or provenance/rights review of patch data.

---

## Update 2026-12-29 (later) — playable guest surface + full suite

`src/guest/entry.js` now renders a playable manual-adjudication table in
the real extension runtime (map select from the 205 IGL maps with terrain,
add/select/move troopers, orders/HP/state toggles, dice, round/score,
scoped-storage persistence). Verified this pass:

```text
cd infinity-n5-mod && node --test
# tests 1153 · pass 1153 · fail 0 · skipped 0

python3 scripts/build.py && python3 scripts/validate.py
# 2 parts (guest script 35098 B + gzip-b64 data 3333196 B);
# descriptor+payload PASS, WARNING approval unsigned placeholder

node --check <assembled guest script>        # OK
simulated-host harness: init -> decode -> render -> dice3 -> store op  # OK
real data-part decode: rulesStatus=present, maps=205, weapons=117     # OK
python3 tools/validate.py game.json          # root community package PASS (43/62)
```

Still NOT tested: desktop import/install (Windows client unavailable in
sandbox) and signing — the extension remains unsigned (`64 zero bytes`
placeholder) until Ironfield release review. Rules adjudication from
`src/rules/` is now wired into the guest UI: `scripts/bundle_rules.mjs`
bundles the ESM engine to a classic `window.N5Rules` script at build
time, `src/guest/rules-adapter.js` maps the guest unit model onto the
engine (movement validates via `movement.validate`; shooting resolves
via `combat.attackSpec` + `combat.resolveOrder`), and
`tests/rules-bundle.test.mjs` guards the seam (1169 tests pass). ARO
declaration in the guest remains manual follow-up work. Official army
codes can now be imported in the guest (slim catalog bundle from
`scripts/build_catalogs.py` inside the data part; 56 armies), selected
units render a profile card, and `data/weapons.json` bands were
reconciled with the official catalog weapon table. The bundler strip
was hardened after a regression where a JSDoc comment containing
"import … from" swallowed two modules; a keys==files test now guards it.

## Ironfield-docs audit (2026-12-29)

Audited both packages against the official Ironfield developer docs
(https://playironfield.com/docs.html), the Creator Kit 1.0.0-alpha.25
README, `schema/1/capabilities.json` and `schema/1/manifest.schema.json`.
Confirmed: root `game.json` is `ironfield.community/1` with `engine`
minimumVersion 1.0.0-alpha.25 / apiVersion 1 (matches the kit), no
`$schema` extra field, no overlapping bases and no out-of-table bases,
`network.stun=false` (local discovery only — enable STUN in the editor
before remote play), and no `model` keys (so no Model-library module is
needed). The extension follows the reviewed-campaign descriptor the docs
describe (`ironfield.session/1`, 2..8 parts, isolate-view `start({mount,
storageKey, back})`, `saveVersion: 1`, unsigned until release review —
"An unsigned archive cannot be installed"). Two validator alignments
were made from the docs' diagnostics section: the root validator now
mirrors the official checker's SIZE (<=10% spare), PLACEMENT (base
outside table = error; overlapping bases = warning) and COPY_CAPACITY
warnings, and the extension validator warns when a part exceeds the
documented 4 MiB campaign-part limit (current parts: 744,082 B script /
1,580,632 B data — well under). The public Creator Kit `check.mjs`
could not be fetched into this sandbox (host unreachable directly; only
the binary zip is offered), so full official-checker parity still needs
a run on a machine with the extracted kit.
## Rules-faithful UX pass (2026-12-29, later)

Implemented only enhancements that do not add pre-declaration measuring:
the guest now logs post-move distance vs MOV budget, logs a
post-resolution shot breakdown (edge distance, range mod, LoF/partial,
front arc, cover, SV mods), persists resolved attack effects
(stunned/targeted/isolated/immA/immB/disconnected/NWI/Dogged) for manual
clearing when Reset/Dodge/States Phase applies, preserves imported
open-information engine traits (MSV/visor/survival/immunities/attribute,
etc.) through `rules-adapter.js`, includes stationary models as engine
LoF blockers at resolution, and synchronises HP with
Unconscious/Dead/survival states. No hover move preview and no pre-shot
LoF/range inspector were added: Infinity requires Order skills to be
declared before measurements, with movement measurement only immediately
after declaring a Movement-label skill (Distances and Measurements p.21;
Moving and Measuring p.27; Order Expenditure Sequence p.14). Full suite:
1169 pass / 0 fail. Extension rebuild: guest script 753,407 B + data
1,580,632 B; validator passes with only the unsigned-approval warning.

## Rules<->features cross-reference pass (2026-12-29, later)

Cross-referenced the guest surface feature-by-feature against the
engine (`combat`, `movement`, `states`, `engine`) and the official
timing rules (Order Expenditure Sequence p.14; Distances and
Measurements p.21; Moving and Measuring p.27). Verified fixes:

- **Weapon modes are now selectable at declaration time.**
  `rules-adapter.js` gained `weaponModesFor()` and an optional
  `modeId` on `attack()` (passed to `combat.weaponMode` /
  `resolveOrder`); the guest renders a mode picker for multi-mode
  weapons (e.g. Missile hit/blast, MULTI ammo modes, Pistol BS/CC,
  catalog modes) and persists the choice per unit. Previously every
  weapon silently resolved as mode 1.
- **Template/targetless modes no longer silently no-op.** Direct
  templates (flamethrowers), impact templates (Missile blast,
  grenades, guided) and long-attack modes need a placed
  shape/target point, which the guest has no UI for; `attack()`
  now returns `ok:false, unsupported:true` with diagnostics for
  manual adjudication instead of `ok:true` with empty
  losses/details (which also used to spend the order). Synthesized
  picker weapons now preserve their `template` flag, so non-ARMS
  template weapons (grenade launchers, E/Marat, mines...) take the
  same manual path instead of resolving as ordinary BS rolls.
- **`Shoot (rules)` follows order expenditure:** it now requires
  the active side and an available order (the adapter adjudicates
  active-turn shots only; `reactions:{}`). Board clicks remain
  generic placement (deployment/corrections use them), so they
  are intentionally not order-gated.
- Smaller consistency fixes: picking a weapon in the manual
  picker now clears a stale imported `weaponKey`/loadout (the
  adapter previously kept resolving the catalog weapon), the
  profile card shows the selected mode's bands, and saved
  HP<=0 states are normalised through the same health sync.
- `docs/rules-coverage.md` now distinguishes the root manual
  table from the guest extension and carries a feature-by-feature
  cross-reference (movement second segment/Jump/Climb, AROs,
  template placement, elevation, Reset/Dodge/States-Phase expiry
  and mission automation remain manual/absent in the guest).

Verification: targeted `tests/rules-bundle.test.mjs` 17 pass /
0 fail (new mode-selection/template-unsupported test); full suite
1170 pass / 0 fail / 0 skipped. Extension rebuild: guest script
757,360 B + data 1,580,632 B, container 2,339,268 B; extension
validator passes with only the unsigned-approval warning; root
validator PASS.

## Current state & next steps (2026-12-29)

Branch `arena/7beb0aaa-ironfield-n5`, HEAD `d1fda01` (pushed, clean tree).

**Current state**

- Root manual table (`game.json`, `ironfield.community/1`, engine
  alpha.25/api1): 51 pieces / 148 parts, `tools/validate.py` PASS.
  Manual play surface (lobby/camera/measure/sight/terrain/tokens/
  turns/score); `network.stun=false`, army budget unenforced.
- Guest extension (`infinity-n5-mod/`, `ironfield.extension/1`,
  2 parts: guest 757,360 B + data 1,580,632 B; container
  2,339,268 B): playable table over 205 IGL maps with scoped-storage
  persistence; official army-code import from slim catalogs (56
  armies); engine-adjudicated move (`movement.validate`) and shot
  (`combat.attackSpec` + `resolveOrder`) via `rules-adapter.js`;
  declaration-time weapon-mode picker; post-move/post-shot logs only
  (no hover/pre-declaration measuring, per Order Expenditure
  Sequence p.14 / Distances p.21 / Moving and Measuring p.27);
  template/long-attack modes explicitly unsupported for manual
  placement; persisted resolved effects + imported traits; HP/state
  synchronisation. `Shoot (rules)` requires the active side and an
  available order.
- Verification: full suite 1170 pass / 0 fail / 0 skipped (53 suites);
  targeted `tests/rules-bundle.test.mjs` 17 pass; extension validator
  passes with only the unsigned-approval WARNING; root validator PASS.
- Blockers unchanged: extension `approval` is 64 zero bytes
  (unsigned, not installable until Ironfield release review);
  desktop import/install and real-client rendering unverified;
  official `check.mjs` parity still needs a run with the extracted
  Creator Kit.

**Next steps (in priority order)**

1. Ironfield release review/signing, then desktop import/install and
   a real-client playtest of the guest handshake, map rendering and
   army import. Run the official `check.mjs` checker when the kit is
   available.
2. Build the full activation/ARO state machine (spend Order ->
   declare first skill -> measure/place movement -> ARO window ->
   declare second skill -> resolution) before adding any
   declaration-time measuring aids. Until then keep measuring
   post-placement/post-resolution only.
3. Wire the remaining engine surfaces the guest does not reach:
   Reset/Dodge/States-Phase expiry (`states.recover`/`statesPhase`),
   Long Move second segment (MOV+MOV2) and Jump/Climb paths,
   template placement (direct/impact/guided modes), engagement/ZoC
   surfacing, survival choices (`pendingChoice`), elevation (`z`)
   for rooftops, and per-unit itemisation of imported `unsupported`
   features.
4. Decide root-table remote-play settings (enable STUN) and keep
   README / `docs/rules-coverage.md` / this report in sync as
   features land.

**Unverified-package note (2026-12-29):** Ironfield reports the
extension as unverified on import. Diagnosed, not corruption:
descriptor part hashes match the asset files and the IFP1 container
embeds both parts verbatim (re-verified), but `approval` is the
64-byte zero placeholder — the client requires a 64-byte Ed25519
signature by Ironfield's release key over the manifest without
`approval` (part hashes included), so an unsigned archive stops
with "needs release review" / "Unverified extension" by design.
Only Ironfield release review (playironfield.com) can issue that
signature; it cannot be self-signed or forged locally. Preparation
made: `scripts/build.py` now accepts an issued signature via
`IRONFIELD_APPROVAL=<base64>` (shape-checked, parts untouched,
rebuilds deterministic so the same sources reproduce the signed
parts), and `scripts/validate.py` no longer claims "unsigned" when
a non-placeholder approval is present. Default builds remain
byte-identical to the unsigned artifact above. The alpha.42 client
verifies the signature both at import and before running parts, so
there is no unsigned playtest path inside the real client (the
docs' "playtest without installing" route is for community/design
JSON drafts). For local testing, `infinity-n5-mod/dev-harness.html`
+ `dev-guest.html` simulate the client host in a browser (init
handshake, data part, scoped-storage `store` op): serve
`infinity-n5-mod/` over http and open `dev-harness.html`.
Re-audited every alpha.42 import/run caller (`tt` import incl.
local/GitHub/source-folder/editor paths, `ha` asset verification,
`Zk` extension runner, `ko`/`pC` Ed25519 verify): all are
signature-gated with no dev-flag/access-level/query bypass, so the
harness/SDK-preview loop is the intended pre-review test path (the
current docs' preview-SDK `ironfield.session/1` flow tests locally
via its standalone library preview before compiling for review).
Porting the guest to that SDK format would adopt the same loop
officially; it needs preview-SDK access from Ironfield.

**Design-reply workflow clarified (verified vs inferred):** the
alpha.42 client's AI-assistant route uses `ironfield.design/1`
replies — new-game `{format,template,idea,patch,summary}` with
template in {trade,deck,battle,blank,bluff} (`GK`/`ZD`/`Ju`), or
draft-revision `{format,project,base,summary,patch}` with
`base` = sha256 of the EI-normalised draft (`UE`/`VD`). The
Open AI design modal (`RK`) also accepts a complete
`ironfield.community/1` game directly. Patch vocabulary is the
`Ju` allowlist (editPieces = existing IDs only; no table-size or
new-piece creation, no scripts). Inferred, not directly coded:
that a created draft's next step is editor playtest (the modal
only opens the project), and that no design path can produce a
reviewed JS extension (no code path applies a patch to an
extension descriptor; `tt`/`ha`/`Zk` remain signature-gated).

## 2026-12-29 — Local model import on the root table (v1.1.0)

- User request: import own-PC models "like Table40 does".
- Client audit (alpha.42 binary): community tables with `modules.models`
  get a built-in **Local collection** matcher (`qD` modal; file scan `cv`,
  OBJ parser `Qa`, appearance links `uu`/`_N` in IndexedDB
  `ironfield-appearances`, applied by the renderer by `localKey || label`).
  Accepted: `.obj`/`.obj.txt`/`.object.json` models (plain OBJ, ≤2 MB,
  ≤3,000 triangles, ≤12,000 vertices, positions/faces only, auto-fitted),
  `.txt`/`.md`/`.json` sheets and TTS-style saves (ObjectStates/CustomMesh
  aliases); ≤12 MB selected models total; matches stay on-device per game hash.
- Extension host audit: guests with `local-collections` can use host ops
  `pick`/`discover`/`read`/`rememberCollection`/`resumeCollection`/
  `forgetCollection` + `collectionMemory`/`linkedCollection` init flags
  (folder shape `Workshop/*.json`, `Models/*.obj`, `Images/*`). Our guest
  does not implement that UI yet — recorded as future work, not claimed.
- Change (generator + regenerated `game.json`, v1.1.0): added
  `modules.models {match:true, scale:1.6}`, pawn `localKey` "Blue 1"–"Blue 8"
  / "Red 1"–"Red 8", hub menu `collection` (+ "Local models matched" toggle).
- `tools/validate.py`: models-module schema check + hub `collection`
  requires `modules.models` (negative test: removing the module fails with
  that message, exit 1; restored file passes, exit 0; 61,883 bytes).

## 2026-12-29 — Real-client sighting of root table v1.1.0 (user screenshots)

- Review screen: "Ironfield N5 — Neutral Skirmish · v1.1.0", Update from
  v1.0.0 prompt; 48×48″ · 51 objects · 3D; compatibility "17 of 29 compatible
  modules enabled · 51/100 objects · 165/600 parts · 49 free slots"
  (client counts 148 `parts` + 17 `rigid` bodies).
- In-client top view renders the full table: deploy-zone labels, score and
  orders widgets, towers/crates/lamps, blue/red pawns (with new
  shoulders/backpacks), and the ghost-token tray along the bottom.
- First desktop real-client rendering evidence for the current root table
  (previously unverified locally). Local-collection matching itself remains
  user-side (files stay on the user's PC).

## 2026-12-29 — Battlefield visual rebuild towards Table40 look (v1.2.0)

- User shared Table40 repo/screenshot as the target look. Breakdown: painted
  miniatures are players' own local-collection models (textures, supplied
  separately); the dense desert terrain is themed scenery pieces. Neither
  ships inside either game download.
- Client audit (`wE` renderer): `parts` values are unit fractions of
  `diameterIn` (official example pieces confirm); the renderer multiplies
  part offsets/sizes by `diameterIn`. Our pre-v1.2 parts were authored in
  inches, so large-silhouette pawns/tokens rendered oversized. Fixed all
  parts-based pieces to unit fractions.
- Schema caps found by validator: part offset [-4,4], dimension [0.01,5] —
  tall buildings are now authored in inches and converted to fractions.
- New detail: buildings rebuilt as parts (plinth, lit/dark window rows, door,
  roof slab + parapet, rooftop box/antenna; 28 parts each); humanoid trooper
  stand-ins (legs/torso/helmet/visor/rifle/backpack/antenna); +12 scenery
  pieces: 2 containers, 2 ruined walls, 2 barriers, 2 planters, 2 holo signs,
  1 bunker, 1 crate stack. 63 pieces / 361 parts / 14 rigid / 108,465 bytes;
  no base overlaps; validator PASS. v1.1.0 appearance links reset on update
  (hash changed) — re-match once.
- Honest remaining gap vs Table40 screenshot: community-imported OBJ models
  render single-colour (no textures/materials in `Qa`); painted/textured
  miniatures require coloured-part `.object.json` models or the signed
  extension's textured collection path (not implemented in our guest).

## 2026-12-29 — TTS unofficial models route (helper script, no assets)

- Audited the supplied saves: `TS_Save_12525` (Models pack 2987737442) stores
  miniatures as `Custom_Model` with Steam-hosted mesh URLs (files named by
  URL token in the TTS cache; several nicknames may share one token/sculpt);
  `TS_Save_12528` (French community pack 3809626901) stores miniatures as
  `Custom_Assetbundle` (Unity assetbundles — export to OBJ first, e.g.
  AssetStudio). No meshes/URLs are reproduced or redistributed in this repo.
- Added `tools/tts_models.py` (stdlib only): `list` (bags + nicknames +
  tokens from a local TTS save), `check` (mirrors client `Qa` limits:
  ≤2 MB, ≤12,000 verts, ≤3,000 tris), `stage` (copy chosen OBJs to
  `Blue1.obj`…`Red8.obj` slot names for Local-collection auto-match).
  Tested on both real saves (listing) and synthetic OBJs (stage/check,
  oversized file correctly rejected). Test files lived in /tmp, not the repo.
- Workflow for the user (own PC only): load mod in TTS once → locate/export
  OBJs → stage 16 → Ironfield Local collection → Choose folder → Save choices.
  Rendering remains single-colour (no textures via community importer).

## 2026-12-29 — Local model collections on the extension platform (Table40 layout)

The user rejected the manual community-table rename workflow ("not the
right layout/platform"). Implemented the signed-extension collection
pipeline in the guest instead, mirroring Table40 1.3.10:

- Host ops over the init port: `pick` (choose folder), `discover`
  (scan usual library locations), `read(handle)` (transferred
  ArrayBuffer), `resumeCollection`, `forgetCollection`. Descriptor
  already declares `local-collections:1`.
- Library indexing: `<root>/Workshop/*.json`, `<root>/Models/*.obj`,
  `<root>/Images/*.{png,jpg,webp}` (flat folders classify by
  extension). Collection JSON / TTS-save enrichment names models from
  workshop samples + up to 6 small JSON files read whole.
- **Models & armies** screen: Review-models rows per imported unit
  (exact/stand-in/missing chips from `army-collection.js` scoring),
  suggestion dropdowns with percentages, search box, per-unit
  `modelBinding` persisted in table state.
- Textured rendering: OBJ parser (v/vt/vn, groups, MTL `Kd`/`map_Kd`),
  texture buffers via `read`, one-time unit normalisation with
  min-Y base; WebGL preview per sculpt + **3D table** (terrain blocks,
  orbit/zoom, tap-to-select, tap-to-move with rules move validation).
  Unbound units render as coloured counter pawns. 2D view retained.
- Dev harness (`dev-harness.html`) simulates the host collection
  service: **Choose models library folder (dev host)** serves the
  picked folder through the same listing format, so the full flow is
  testable today in a browser (still not the real client).

Verification: `tests/collections.test.mjs` 4/4 pass (OBJ parse, index
building with same-token textures, matching); `rules-bundle.test.mjs`
17/17 pass; extension build 802,809 B guest / 2,384,717 B container,
validator PASS (unsigned warning only — signature still pending).
Real-client click-through needs the signed build; nothing about the
signature requirement changed.

## 2026-12-29 — TTS-style HUD: turn/orders panel, Map Controls, reference tables

User supplied screenshots of their Tabletop Simulator Infinity setup
(city mat, RED TURN order tracker, Map Controls rail, reference-table
buttons, hex menus) as the target layout. Implemented in the guest:

- **Turn/orders HUD** — active side banner (BLUE/RED TURN), orders
  left, per-combat-group counts plus Total across Impetuous /
  TacAware / Regular / Irregular / LT columns, computed live from
  unit flags (lieutenant / irregularTroop / impetuous / Tactical
  Awareness ability). End turn flips side; crossing into Player 1's
  turn (or round-inc) refills orders from per-unit `maxOrders`
  (captured at army import; manual order-inc raises the cap).
- **Map Controls panel** — Deployment Zones Off/Normal/+4 in/+8 in
  (quarter-table base, P1 top/blue, P2 bottom/red), Grid (12″ lines),
  Midline, Quadrants, Terrain show/hide, Background Day/Night/Off,
  Turn 180° (3D camera), all persisted in `state.mapControls`.
  Overlays render in both the 2D board and the WebGL 3D board.
- **Hex quick-menu** — HELP / MAPS / MODELS / REFERENCE / TERRAIN.
- **Reference popups** — Booty Chart and MetaChemistry Chart with
  D20 roller, transcribed from the repo's N5 V5.3 Official Rules PDF
  (Booty p.87, MetaChemistry p.102; extracted via zlib stream text
  and cross-checked), plus a Speedball (Advanced Tool A18) summary.
  Charts cover D20 1–20 without gaps (verified by test).

Verification: `tests/collections.test.mjs` now 8 tests (order
breakdown buckets, both charts full coverage) + `rules-bundle` —
25/25 pass total. Extension build: guest 825,130 B, container
2,407,038 B, validator PASS (unsigned warning only). Root table
unchanged. Dev harness serves the new build (HTTP 200).

## 2026-12-29 — De-primitivised 3D display (procedural textures)

User feedback: the guest 3D view "still has the primitive display"
(flat coloured boxes for terrain, cylinder pawns). Upgraded the
WebGL renderer procedurally (no external assets shipped):

- Canvas-generated textures: asphalt ground, building facade (panel
  seams, window grid with lit windows, ground grime), rooftop
  (parapet edge), three corrugated shipping-container liveries,
  concrete barrier (seams + hazard stripe), ruined brick wall.
- UV-mapped box geometry (`genBoxUV`, side/top material groups,
  per-face UV repeat); terrain meshes cached by kind+size. Buildings
  get facades + roofs + rooftop hut boxes; large cover → containers;
  small cover → barriers; ground slab textured asphalt.
- Lighting: `uAmbient` uniform driven by the Day/Night/Off backdrop
  (day brighter ambient, night darker). 2D terrain uses gradients;
  2D board background follows the backdrop setting.
- Fallback pawn gains helmet cap, backpack and rifle so unbound
  units read as troopers; bound library OBJs unchanged.

Verification: geometry smoke tests (36-vert UV box, kind-based
texture picks, cache identity) — suite 27/27 pass. Build: guest
834,320 B, validator PASS (unsigned warning only). Note the build's
own syntax checker caught and we fixed a dropped quote in the 2D
background patch before committing.

## 2026-12-29 — Root table v1.3.0: street dressing (hover cars, shopfronts)

User: "i don't see an updated json" — correct: the previous three
commits were guest-only, so the importable root `game.json` was still
v1.2.0. Shipped v1.3.0 for the community table:

- Buildings: ground-floor shopfront glass, neon sign boards (cyan /
  amber / magenta accents), awning canopies on poles over the door,
  rooftop water tank, more lit windows. (Validator caught the client
  32-parts-per-piece cap at 42; trimmed to 30 by dropping secondary
  window rows on back/side faces and minor dressing.)
- New pieces: 2 hover cars (W at 10.5,22.5 axis z; E at 39.5,23 axis
  x — repositioned to clear the S7 trooper bases), 1 dumpster.
- Counts: 66 pieces / 402 parts / 14 rigid / 118,836 bytes.
  Validator PASS with zero placement warnings. `localKey` pawn
  matching (`modules.models`) unchanged — note any rebuild still
  requires re-picking local models in the client (links keyed by
  game.id + file hash).

## 2026-12-29 — Root table v1.4.0 city blocks (fundamental layout rebuild)

User screenshot of v1.3.0 in-client: "fails on a fundamental level" —
three small buildings lost in an empty 48" grid, blank roof slabs to
the top-down camera, washed-out walls at intensity 1.4, side-face
dressing invisible from above. Rebuilt the layout:

- 8 large blocks (Ø7.5) tiling the table in a 3x3 grid minus centre:
  streets 4.5-6.5" wide, open plaza at centre with crate stack.
- Roof-first detail (30 parts/building, under the 32 cap): two-tone
  slab/parapet, painted roof sign, skylight gem, hatch, water tank,
  varying wall/roof/accent palettes per block; windows thickened to
  0.12" to satisfy schema minimums at Ø7.5.
- Environment: intensity 1.4 -> 1.05, darker mat/tint; brighter pawn
  torsos for top-down readability; S7 pawns moved into deployment
  lanes clear of blocks.
- Generator now auto-resolves scenery/cars/lamps placement
  (`resolve_overlaps`) against all bases.
- Counts: 71 pieces / 552 parts / 14 rigid / 153,734 bytes.
  Validator PASS, zero warnings.

Honest limit (told to user): the community-table format is a
top-down parts diagram — it cannot be a TTS-style environment. The
guest WebGL view is the VTT surface; see next entry.

## 2026-12-29 — Guest as virtual tabletop environment (room, frame, fog)

User clarification: "The game is meant to be a virtual tabletop
environment like Tabletop Simulator." The root community table
cannot be that (flat-colour parts, top-down camera, no textures);
the signed guest's WebGL view is the VTT surface. Environment pass:

- Wooden table frame (procedural plank texture) around the play
  surface, echoing the TTS table border in the user's screenshots.
- Night skyline backdrop panels on four sides (procedural canvas:
  gradient sky, lit building silhouettes, ground haze), skipped in
  Day backdrop mode.
- Distance fog in the shader (world-pos based, density by
  Day/Night/Off backdrop) for depth; preview gets a light fog too.
- Three facade variants (grey, slate+cyan neon, brick+amber neon)
  picked per building; default 3D camera closer/lower
  (dist 58, pitch 0.95).

Verification: panel/texture-set smoke tests — suite 29/29 pass.
Build: guest 840,579 B, validator PASS (unsigned warning only).
Still honest limits vs TTS: no physics/object spawning, procedural
(not authored) textures, minis look right only when the user's
library OBJs are bound. Dev harness serves the new build (200).

## 2026-12-29 — Reframed from the user's actual TTS save zip

User uploaded a zip (did not arrive in sandbox; repo already held
`TabletopSimulator-Saves.zip` with 8 saves). Findings from the user's
own saves, used as ground truth:

- TS_Save_12524 "Infinity the Game" (menu/setup save): play mat is
  48x48 TTS units at origin and **1 unit = 1 inch** (IGL mats in
  TS_Save_12526: scaleX 24 on a 2-unit mesh = 48"). Menu hexes sit on
  a strip beyond the far edge (z=-49..-59; bags: Buildings, Scatter
  Terrain, Standard/Small Mats, Table SETs, Faction Dice), hand
  areas at x=+-52 and z=+59, Private Info Cards at the sides,
  room desk mesh (80x40) behind/below, Sky_Forest + custom wood
  Table, grid cells every 4 units.
- Guest maps already derive from TS_Save_12526 (205 IGL maps in
  `data/igl-maps.json`); verified their x/y are centre-based (62
  maps have 12-wide centrepieces at exactly 24,24; 96% corner-fit
  with centre semantics) and the rules adapter's corner conversion
  is consistent. No map fix needed.

Guest environment aligned to the measured frame: large dark desk
plane under the table, side hand trays (east/west), raised north
menu platform with five clickable 3D hex tiles (HELP/MAPS/MODELS/
REF/TERRAIN — tap raycasts to the same actions as the DOM hex row).
The wooden frame and skyline backdrop from the previous commit
remain. Tests 30/30 (hex-tile geometry + texture set). Build:
guest 844,545 B, validator PASS (unsigned warning only).

## 2026-12-29 — User's uploaded zip on main analysed (minified JSON.zip)

Found on main (commit 95d2b3b, uploaded via GitHub web):
`minified JSON.zip` (25.9 MB, 13 saves, 350 MB uncompressed) — the
user's full TTS Infinity library: main N5 game save, IGL Maps,
Coupe de la poissonnerie, WIP 12 Podcast collection, TheMachine
maps, Terrain Kit, Ktulhuist terrain, Lobo maps, and four model
libraries (N5 Models, French Community, 3D Miniatures Project,
N4 Models). The earlier attachment never reached the sandbox;
content was read from origin/main without committing it to the
branch (extracted under /tmp only).

Findings:
- `Infinity-The-Game-N5.json` frame is byte-identical in structure
  to TS_Save_12524 already measured: Terrain Table (0,-43.4,-58.8)
  scale 80x40, menu hexes z=-49..-59, HandTriggers x=+-52 / z=+59,
  Sky_Forest, custom wood Table, grid 4 units (1 unit = 1 inch).
  Guest environment from the previous commit already matches.
- Layout extraction attempts (bag-local transforms, no mesh bounds;
  Coupe/WIP saves store maps as spawnable kits, not deployed world
  transforms) confirm the shipped guest maps are the right source:
  all 205 IGL layouts in `data/igl-maps.json` were extracted from
  the same IGL Maps save included in this zip.
- Model-library saves are handled by the guest as-is: Workshop JSON
  enrichment parses TTS saves (CustomMesh.MeshURL -> nickname). One
  robustness fix shipped: enrichment now prioritises
  model/save/infinity-named JSONs before smallest-first when
  choosing which few files to read whole.

PR #5 remains OPEN (main game.json still v1.0.0); merging it brings
v1.4.0 + all guest work to main. The zip is already on main and
does not conflict with the PR.

## 2026-12-29 — TTS table-systems parity pass (user: mod lacks Infinity the Game features)

User pointed out the guest had a fraction of the features of their
TTS mod. Full inventory of `Infinity-The-Game-N5.json` (134 objects,
125 script-bearing, ~371 KB Lua): token bags (Positive States 21,
Wounds/Negative Effects 11, Orders 9, Scenario Markers, Deployables
20, HVTs 28), template/teardrop bags, mats/buildings/scatter bags,
Map Saver script object, Chess Clock (26 KB script), Multi-Purpose
Sheet counters, Private Info Cards, Stage spawn helper, 49 faction
dice, FogOfWarTriggers.

Guest additions mirroring those systems:
- State-token tray on the selected unit (32 token defs grouped
  Negative/Positive/Markers, notes from `data/states.json`), persisted
  per unit and normalised on load; States Phase button clears
  Stunned/Unloaded; tokens show on counters and in tooltips.
- Tools row: Move / Measure (click two points, inch readout) /
  Place (5 template sizes incl. both teardrops with covered-trooper
  listing, objectives/consoles/antennas/gates/datapacks, HVTs,
  mines/deployables, hidden/CAMO/decoy/holoecho markers with
  owner claim, reveal toggle and +1 OP scoring) / free terrain
  rectangles (building/cover/wall, editable height) merged into the
  terrain passed to the rules engine for movement and shooting.
  Pieces render in 2D and 3D; placement is 2D (3D shows them).
- Map Saver: named layout snapshots (map, units, markers, terrain,
  score, round, scenario) stored in scoped storage, load/delete.
- HUD: per-player 20-minute chess clocks (run follows the active
  side across End Turn, +5m buttons, expiry log), Command Token
  counters, D20 pools (1/3/5), ITS scenario picker from the bundled
  `data/scenarios.json` (19 Resilience Operations + Annihilation),
  and a States & Tokens reference tab.

Not ported (honest gaps): Fog of War triggers (needs per-player
views; the guest is one screen), the Stage drag-spawn helper and
Multi-Purpose Sheet (superseded by Models & armies + score/clock
counters), physical dice physics (pools substitute), and the TTS
mods' 3D asset libraries (bound local OBJs remain the model path).

Verification: `node --check` OK; build guest 885,192 B, data
unchanged 1,580,632 B; validator PASS (unsigned warning only);
tests 40/40 (new `tests/table-features.test.mjs`, 9 tests: token
catalogue/toggling, marker defs, circle/teardrop coverage geometry,
measure/clock helpers, scenario fallback, default tools state).
Harness HTTP 200. Still unsigned (Ironfield approval pending).

## 2026-12-29 — Fog of War (identity), Discover, Infiltration strips

User asked how practical fog of war is and how CAMO/Stealth/
Infiltration would work. Assessment grounded in the bundled
engine: `src/rules/skills.js` already implements full Discover
(discoverSpec/discoverResult: range bands, cover, mimetism, IMP-1,
Albedo, Sensor mode, MSV3 automatic), `pregame.js` models
infiltration deployment bounds, and Stealth already affects
engine ARO/ZoC eligibility. True per-device fog is impossible in
one hotseat guest screen, and spatial LoF fog would hide
information Infinity players are entitled to — so the shipped
model is identity fog, which is what the TTS FogOfWarTriggers and
CAMO markers actually enforce.

Shipped:
- Adapter: guest tokens now translate to engine marker states
  (hidden-deployment/holomask/impersonation/holoecho/decoy) in
  `toRulesUnit`, and `N5RulesAdapter.discover()` wraps
  discoverSpec/discoverResult with a Sensor-mode retry.
- Guest: Map Controls viewpoint (Referee/P1/P2). Enemy hidden
  units/markers render as grey `?` pieces with masked names,
  dropdown entries and cards; markers keep their public position.
- Reveal paths: Discover (rules) button (active side + order,
  one failed attempt per marker per turn tracked guest-side,
  IMP-1→IMP-2 downgrade without Biometric Visor), and automatic
  reveal when a hidden trooper declares a move or shot.
- Visual deployment aid: selected Infiltrator shows the extended
  strip to the midline (Impersonation: to the enemy edge) in 2D
  and 3D; Stealth/Camouflage/Infiltration/Impersonation/
  Forward Deployment now appear on the profile card.

Verification: node --check OK both guest files; build guest
897,050 B, data unchanged; validator PASS (unsigned warning);
tests 51/51 (11 new: fog matrix/viewpoints, reveal, infiltration
detection, and live adapter Discover integration incl. Sensor-only
Hidden Deployment and IMP-1 layer mapping). Harness HTTP 200.
Still unsigned.

## 2026-12-29 — True 1v1: room seats, relay state sync, locked fog viewpoint

User: spatial fog inappropriate, but the game is meant to be 1v1.
Reverse-engineered the alpha.42 extension room bridge (Ok/uR/Hk in
Zk): guest ops identity/online/invite/pollInvite/cancelInvite/
answerInvite/claimInvite/openRelay/relay/closeRelay; relay is a
ticket-authenticated WebSocket pub/sub on
`ironfield/duel/17/qa-<descriptor-hash>/` with packets
["sub"|"off"|"send", topic, payload], 48,000-char frame cap,
delivered to the guest port as {kind:'relay', packet:[...]};
identity + capabilities (rooms/rtc) arrive in ironfield:init;
joiners receive {id, info} as init.invitation. Invite flow: host
invite{info} -> {id, url playironfield.com/join.html#...}; joiner
answerInvite+claimInvite; host pollInvite returns the answer
payload; both openRelay (after online/presence).

Guest implementation:
- Seats: localSide (0 hotseat / 1 / 2) from invitation info, else
  per-tab session storage, else persisted scoped-store seat, else
  manual selector in the new 1v1 panel. Setting a seat locks
  fogView to that seat; fogview switches are refused while seated.
- Sync: every commit (via persist()) broadcasts a full-state
  snapshot over topic n5state, chunked at 30K chars/packet under
  the 48K frame cap, tagged {origin, rev:timestamp, part, parts};
  receiver reassembles and applies only newer revs from that
  origin, suppressing echo. Hello/need-state handshake on topic
  n5hello: host sends the opening state when the joiner appears;
  joiner retries hello until first snapshot. Clock seconds and
  Map Saver slots are excluded (per-device).
- UI: 1v1 panel (seat buttons, Host game + invite link display +
  2.5s poll, Open/Close relay, connection/peer/conflict status).

Harness: simulates the full bridge (all ops above) with the relay
over BroadcastChannel — open the invite link in a second tab and
it joins as P2 with live sync; init now carries rooms/rtc
capabilities + identity + invitation.

Verification: node --check OK; build guest 912,558 B, data
unchanged; validator PASS (unsigned warning); tests 58/58
(7 new: simulated ironfield:init, chunking, packet
clock/saves exclusion, seat viewpoint lock, remote snapshot
apply with local clock/saves preserved and no rebroadcast,
stale-rev and own-origin rejection). Harness HTTP 200.

Honest limits: sync is last-writer-wins full snapshots (fine for
turn-based play; simultaneous edits overwrite); fog remains
rendering-enforced (state contains truth — same trust model as
TTS); relay needs the real client's sign-in/room (openRelay)
which the unsigned build cannot exercise until Ironfield signs
this exact build; clocks tick per-device.


## Update 2026-12-29 (later) — Lobo Portal map library

Source: https://lobo-infinity-portal.vercel.app/maps (146 TTS map
bags, R27). Sandbox egress blocks direct downloads, so bags came from
the portal's own GitHub repo (split Lobo-R27-Map-Bags.zip reassembled
locally). New extractor tools/extract_lobo_bags.py:
- placements from each bag's embedded Lua header
  (--<guid>,x,y,z,rotX,rotY,rotZ lines) -- authoritative over
  contained-object transforms, which are sometimes staging-only
  (sentinel (70,100,70) / off-table parking excluded: 455 pieces);
- footprints + heights from each piece's CustomMesh .obj VERTEX
  bounds at the URL's pinned git revision (git cat-file from a clone
  that fetched all 179 pinned SHAs) x object scale, rotated by rotY;
- kinds classified by nickname/mesh name + measured size
  (building/cover/marker/terrain_zone), same schema as igl-maps.json
  (centre-based x/y inches on 48x48, plus w/h/height/facing/label).

Result: data/lobo-maps.json -- 146 maps, 12,661 terrain entries
(3,640 building / 7,443 cover / 1,054 marker / 524 zone). 31% of
meshes are Steam Workshop-hosted (not in the portal repo) and use
kind-based fallback sizes. Only measurements are kept -- no meshes,
textures or artwork copied. Desk pieces taller than 24" (Lobo sky
deck props) clamp to 24" in the renderer.

Guest: getMaps() merges IGL + Lobo (dedup by id; IGL first, so the
default map is unchanged), picker labels carry a [Lobo] tag, 2D
titles show piece labels, 3D uses stored heights
(terrainHeight(kind, stored), clamped 24).

Verification: node --check OK; build guest 913,221 B, data
1,927,348 B; validator PASS (unsigned warning); tests 61/61
(3 new: 146-map contract + kinds/labels, merged-payload decode,
source tag + stored-height behaviour). Harness HTTP 200 on the
current parts.

Honest limits: ~31% fallback piece sizes; coarse kind guessing for
platforms/stairs/bridges; rotation-frame flipped variants not
modelled (canonical unflipped layout used); the pre-existing igl
centre-vs-corner question is untouched (Lobo data is centre-based,
matching the adapter). Still unsigned -- the Lobo maps ship inside
the data part and need the same approval signature as everything
else.
