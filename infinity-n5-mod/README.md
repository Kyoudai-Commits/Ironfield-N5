# Ironfield N5 — extension controller (`infinity-n5-mod/`)

Fan project. This directory is the **extension track**, separate from the
repo-root `game.json` (the `ironfield.community/1` manual table built by
PR #1, which is unchanged and still validator-PASS).

## Status (honest, 2026-12-29)

| Piece | State |
| --- | --- |
| Controller layer (`src/controller/`: index, state-bridge, action-handlers, widgets, rules-loader) | Present — merged in PR #3 (928a4ec) as 4 files; import-crash on missing rules fixed here by optional loading (`rules-loader.js`) |
| Rules modules (`src/rules/`) | **Present** — recovered from `N5-Ironfield-Project-Agent.patch` on `origin/main` (94bf415): 66 JS modules + `templates.json` + 58 asset JSONs |
| Data (`data/`) | **Present** — 17 JSON files recovered from the same patch, including `data/igl-maps.json` (205 IGL maps). Provenance/rights of official/TTS-derived entries remain a review item (see `../docs/prompt-audit.md`) |
| Tests | 87 test files present. Full suite on this branch: `node --test` → **1153 pass, 0 fail, 0 skipped**. Guest script additionally verified with a simulated host (init → data decode → render → dice/save) |
| Packaging (client format) | `scripts/build.py` → deterministic `game.json` (`ironfield.extension/1`, **2 parts**: guest script + data; full data set is gzip+base64-wrapped to fit the single ≤5 MiB data part), `assets/<sha256>.bin`, `Ironfield-N5.ironfield` (IFP1). Format reverse-engineered from the alpha.42 client + Table40; earlier 1-part zip payload was wrong (see `../docs/prompt-audit.md` addendum) |
| Playable guest surface | **Present (manual adjudication)** — `src/guest/entry.js` renders a playable table in the real client runtime: pick any of the 205 IGL maps (terrain rendered), add/select/move trooper tokens, track orders/HP/states, roll dice, track round/score, persist via scoped storage. Rules adjudication from `src/rules/` is wired into the guest UI (bundled classic engine + `src/guest/rules-adapter.js`; move/attack adjudicated, ARO declaration still manual) |
| Approval / install in Ironfield | **Not verified / not installable yet** — `approval` is 64 zero bytes (shape-valid placeholder); client stops unsigned packages (`needs release review` / `Unverified extension`). Only Ironfield can sign (release review via playironfield.com). No desktop import run yet (Windows app unavailable in sandbox). Guest init/port handshake verified against a simulated host in Node |

PR #3's description claimed 205 IGL maps, 1153/1153 tests and a 7-part,
142-file build. Its actual diff was 6 files (controller + tests + prompt).
See `../docs/prompt-audit.md` for the full claim-by-claim correction,
including this file's predecessor audit error about `extension/1`.

## Commands

```bash
cd infinity-n5-mod
node --test                                # full suite: 1153 pass / 0 fail
python3 scripts/build.py                   # rebuild game.json + assets + .ironfield (deterministic)
python3 scripts/validate.py                # structural validation (warns: approval placeholder only)
```

Repo root (separate community package):
```bash
python3 tools/build_game.py && python3 tools/validate.py   # 43 pieces, PASS
```

## Asset handling (copied pattern from Table40, no assets copied)

Table40 v1.4.0 (github.com/RedDevilCommander/Table40, MIT) ships
`ironfield.extension/1`: a compact `game.json` whose `parts[]` list
content-addressed payload chunks (`assets/<sha256>.bin`, ≤5,242,880 bytes
each), with `.gitattributes` marking `/game.json -text` and
`/assets/*.bin binary` because "Ironfield verifies the exact bytes".
Models/armies are supplied separately (local collections), and its licence
line keeps external material with its owners. This directory follows that
packaging pattern only — no Table40 code or assets are included.
