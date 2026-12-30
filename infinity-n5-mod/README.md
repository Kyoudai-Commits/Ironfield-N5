# Ironfield N5 — extension controller (`infinity-n5-mod/`)

Fan project. This directory is the **extension track**, separate from the
repo-root `game.json` (the `ironfield.community/1` manual table built by
PR #1, which is unchanged and still validator-PASS).

## Status (honest, 2026-12-29)

| Piece | State |
| --- | --- |
| Controller layer (`src/controller/`: index, state-bridge, action-handlers, widgets, rules-loader) | Present — merged in PR #3 (928a4ec) as 4 files; import-crash on missing rules fixed here by optional loading (`rules-loader.js`) |
| Rules modules (`src/rules/`) | **Present** — recovered from `N5-Ironfield-Project-Agent.patch` on `origin/main` (94bf415): 66 JS modules + `templates.json` + 58 asset JSONs |
| Data (`data/`) | **Present** — 17 JSON files recovered from the same patch, including `data/igl-maps.json` (205 IGL maps) and `data/lobo-maps.json` (146 Lobo Portal R27 maps, extracted by `../tools/extract_lobo_bags.py` from the portal's map bags + mesh bounds). Provenance/rights of official/TTS-derived entries remain a review item (see `../docs/prompt-audit.md`) |
| Tests | 87 test files present. Full suite on this branch: `node --test` → **1170 pass, 0 fail, 0 skipped**. Guest script additionally verified with a simulated host (init → data decode → render → dice/save) |
| Packaging (client format) | `scripts/build.py` → deterministic `game.json` (`ironfield.extension/1`, **2 parts**: guest script + data; full data set is gzip+base64-wrapped to fit the single ≤5 MiB data part), `assets/<sha256>.bin`, `Ironfield-N5.ironfield` (IFP1). Format reverse-engineered from the alpha.42 client + Table40; earlier 1-part zip payload was wrong (see `../docs/prompt-audit.md` addendum) |
| Playable guest surface | **Present (manual adjudication)** — `src/guest/entry.js` renders a playable table in the real client runtime: pick any of the 351 maps — 205 IGL + 146 Lobo Portal layouts (entries tagged `[Lobo]`; terrain rendered with real measured piece heights), add/select/move trooper tokens, track orders/HP/states, roll dice, track round/score, persist via scoped storage. Rules adjudication from `src/rules/` is wired into the guest UI (bundled classic engine + `src/guest/rules-adapter.js`; move/attack adjudicated, ARO declaration still manual). Paste an official army code (infinityuniverse.com Army builder) to spawn catalog-accurate troopers (`data/army-catalogs.json`, slimmed by `scripts/build_catalogs.py`); the selected unit shows a compact profile card (stats, weapon bands, abilities, imported engine traits). Resolved shots log a post-resolution breakdown (edge distance/range/LoF/cover/SV mods) and persist resolved effects; moves log distance vs MOV budget after placement. No hover/pre-declaration measuring or pre-shot LoF/range inspector is provided, per the rule that Order skills are declared before measurements (movement measurement only immediately after declaring a Movement skill). `Shoot (rules)` requires the active side and an available order; multi-mode weapons offer a declaration-time mode picker, and direct/impact-template or targetless modes are reported unsupported (manual placement) rather than silently resolving as no-ops |
| Approval / install in Ironfield | **Not verified / not installable yet** — `approval` is 64 zero bytes (shape-valid placeholder); client stops unsigned packages (`needs release review` / `Unverified extension`). Only Ironfield can sign (release review via playironfield.com). No desktop import run yet (Windows app unavailable in sandbox). Guest init/port handshake verified against a simulated host in Node |

PR #3's description claimed 205 IGL maps, 1153/1153 tests and a 7-part,
142-file build. Its actual diff was 6 files (controller + tests + prompt).
See `../docs/prompt-audit.md` for the full claim-by-claim correction,
including this file's predecessor audit error about `extension/1`.

## Commands

```bash
cd infinity-n5-mod
node --test                                # full suite: 1170 pass / 0 fail
python3 scripts/build.py                   # rebuild game.json + assets + .ironfield (deterministic)
python3 scripts/validate.py                # structural validation (warns: approval placeholder only)
```

Repo root (separate community package):
```bash
python3 tools/build_game.py && python3 tools/validate.py   # 71 pieces, PASS
```

## External sources used (where useful, 2026-12-29)

- **Official Infinity Army builder** (infinityuniverse.com/army/infinity,
  v7.3.0): army codes are the import format in the guest; catalog weapon
  tables/bands cross-checked against the bundled official Army API data.
- **InfinityDB** (infinitydb.tsudao.com): the website of the community
  database whose extraction already produced the 56 bundled faction
  catalogs in `src/rules/assets/` (see `scripts/extract-army-catalogs.py`).
  No new scraping; logos/art stripped in the shipped slim bundle.
- **Official Ironfield developer docs** (playironfield.com/docs.html,
  Creator Kit 1.0.0-alpha.25): audited 2026-12-29 — package format,
  schema constraints and checker diagnostics (SIZE/PLACEMENT/
  COPY_CAPACITY) mirrored in both validators; the extension remains a
  reviewed campaign (unsigned until Ironfield release review signs the
  exact parts).
- **Infinity-Data** (github.com/twonirwana/Infinity-Data, MIT): reference
  for army-code → unit-card UX; the guest's selected-unit card follows
  the same fields (profile stats, weapon, abilities). No code copied.
- **Table40** (github.com/RedDevilCommander/Table40, MIT): packaging
  pattern and import-review flow (already the basis of this track).
- **TTS save JSONs in the repo root**: behavior reference only (see
  `../docs/tts-mod-examination.md`); IGL terrain was already extracted
  to `data/igl-maps.json`. No Workshop assets are redistributed.
- `data/weapons.json` range bands were reconciled against the bundled
  official catalog weapon table (56 entries corrected; multi-mode
  weapons intentionally left as single-entry picker approximations).

## Asset handling (copied pattern from Table40, no assets copied)

Table40 v1.4.0 (github.com/RedDevilCommander/Table40, MIT) ships
`ironfield.extension/1`: a compact `game.json` whose `parts[]` list
content-addressed payload chunks (`assets/<sha256>.bin`, ≤5,242,880 bytes
each), with `.gitattributes` marking `/game.json -text` and
`/assets/*.bin binary` because "Ironfield verifies the exact bytes".
Models/armies are supplied separately (local collections), and its licence
line keeps external material with its owners. This directory follows that
packaging pattern only — no Table40 code or assets are included. Note: this
extension declares `local-collections`, and the guest now surfaces the
host collection ops (`pick`/`discover`/`read`/`resumeCollection`/
`forgetCollection`): **Models & armies** links a local library
(`Workshop/*.json`, `Models/*.obj`, `Images/*`), indexes every OBJ, and
the Review-models screen matches imported loadouts to sculpts with
percentages, manual overrides, and a 3D preview. The **3D table** view
renders bound units as textured OBJ meshes (MTL + same-token textures)
on a WebGL board with terrain blocks, orbit/zoom, and click-to-select /
click-to-move; the 2D top-down view remains for manual play. Terrain is
no longer flat-coloured primitives: buildings get procedurally
generated canvas facade/roof textures (lit windows, rooftop huts,
large cover becomes shipping containers, small cover concrete
barriers, and the ground is a textured asphalt slab, with Day/Night
ambient levels, a desk plane with side hand trays, and a north menu
station with clickable 3D hex tiles — all measured from the user's
own TTS save (`TabletopSimulator-Saves.zip`: 1 TTS unit = 1 inch,
48x48 mat at origin, menu strip beyond the far edge, hands at the
sides). Since the root community table is a top-down parts
diagram (no textures possible), the VTT *environment* lives here:
wooden table frame, night-skyline room backdrop, distance fog,
three facade variants (incl. neon-sign buildings), and a closer
default camera. The table
view also mirrors the reference TTS setup's HUD: a turn/orders panel
(RED/BLUE TURN, orders left, per-group Impetuous/TacAware/Regular/
Irregular/LT counts, refill on new round), Map Controls (deployment
zones Off/Normal/+4/+8 in, grid, midline, quadrants, terrain toggle,
Day/Night/Off backdrop, 180° turn — overlays drawn in both 2D and 3D),
a hex quick-menu (HELP/MAPS/MODELS/REFERENCE/TERRAIN), and popups for
the Booty and MetaChemistry D20 charts (transcribed from the N5 V5.3
PDF) plus a Speedball summary. A Tools row mirrors the rest of the
TTS table's physical systems, measured from the user's
`Infinity-The-Game-N5` save: a state-token tray (the Positive
States and Wounds & Negative Effects bags — Targeted, Stunned,
Suppression Fire, Nanoscreen, Holomask, Hidden Deployment, …) with a
States Phase button, a measure tool, placeable template/teardrop
pieces that list the troopers they cover, objective/console/HVT/
mine/hidden markers with claim and +1 OP scoring, free terrain
rectangles that feed the rules engine's LoF/movement checks, a Map
Saver for named layouts, per-player chess clocks and Command
Tokens in the HUD, D20 pools, and an ITS scenario picker (from the
bundled `data/scenarios.json`). Fog of War is identity-based, like
the real game: a Map Controls viewpoint (Referee / P1 view / P2
view) renders enemy CAMO, Hidden Deployment and Impersonation
markers as unidentified `?` pieces to the opponent; reveals happen
via the rules-engine **Discover** (WIP roll, Sensor retry for
Hidden Deployment, IMP-1→IMP-2 downgrade) or automatically when a
marker declares a move/shot, and Infiltrators show their extended
deployment strip when selected. The guest also speaks the
client's 1v1 room protocol (`room-network` was always declared):
**Host game** issues an invite link, the opponent joins as P2 from
the link, and full-state snapshots sync over the room relay
(`ironfield/duel/17/qa-<hash>/` pub/sub topics, chunked under the
48 KB frame cap) on every change. Your seat locks the fog
viewpoint to your own view — no referee peek in 1v1. Clocks and
Map Saver slots stay per-device. The dev harness simulates the
whole flow between two tabs (BroadcastChannel relay), so the
two-client game is testable locally today. Files
never leave the device — the host asks permission and transfers buffers
(`read`) only. The root community table's built-in Local collection
(see repo-root README) remains the works-today path until Ironfield
signs this exact build for review.
