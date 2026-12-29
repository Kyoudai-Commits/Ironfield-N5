# Repo trace & validation — every file, where it came from, whether it checks out

Date: 2026-12-29. Method: full git history (all refs, unshallowed),
zip/PDF integrity checks, re-running every builder/validator/test in the
repo today, and spot-checking cited official links live
(`playironfield.com/schema/1/README.md`, `capabilities.json`, N5.3 blog,
official v5.2 rulebook PDF). Companion docs: `docs/prompt-audit.md`
(PR history + claims), `docs/tts-mod-examination.md` (save contents).

**User correction incorporated (2026-12-29):** the missing rules/data
were *not* a local-only previous-session deliverable. The previous agent
presented them as existing/committed repo contents (PR #3 body, commit
`928a4ec`, and `BUILD-CONTROLLER-PROMPT.md`). This report therefore does
**not** assume or request a local previous-session `infinity-n5-mod/`
copy. The only local-side items you identified are shared community
assets (3D models, textures, etc.), which are separate from the missing
code/data and must not be conflated with them.

History spine (16 commits): `e8de39e` initial README (arena bot,
2026-12-28) → PR #1 arena session commits `970ddab…9735fe2` (2026-12-28)
+ your upload `a042923` → merge `4519a66`; Resource-Uploads `880de72` +
`d67bf3f` → merge PR #2 `747abce`; your `599e4c5` on main; PR #3 arena
session `928a4ec` (parent: initial commit only) → merge `cf87fb0` (main).
All commits carry author Kyoudai-Commits (GitHub user).

## Track A — root community package (`ironfield.community/1`)

| File | Origin | Validation today (2026-12-29) | Verdict |
| --- | --- | --- | --- |
| `game.json` | `970ddab` (2026-12-28), last touched `9735fe2` | `tools/validate.py` **PASS**: 43 pieces, 62 parts, 36,859/262,144 bytes. `build_game.py` regenerates **byte-identical** | ✅ Valid as far as the in-repo validator checks; ⚠️ never run through Ironfield's official checker or desktop import (no `check.mjs` in repo) |
| `tools/build_game.py` | `970ddab` → `9735fe2` | Re-run: byte-identical output, counts 43/62/13 rigid | ✅ Deterministic generator |
| `tools/validate.py` | `b3f2c2a`, extended `e1402a7` | Runs PASS (above). Code audit findings below | ⚠️ Useful but **not** the official checker; two defects vs fetched schema (see Validator audit) |
| `tools/preview.py` + `docs/preview.svg` | `970ddab` → `9735fe2` | Re-run: **byte-identical** SVG | ✅ |
| `README.md` | initial `e8de39e`, rewritten `970ddab` → `9735fe2` | Claims rechecked: 43 pieces / 62 parts / 13 bodies / ~36.9 KB **exact**; engine pin alpha.25 matches `game.json`; "not browser-tested" still true | ✅ Accurate; ⚠️ "alpha.25" is stale relative to the alpha.42 app zip in-repo (minimum-version pin is still coherent, just old) |
| `AGENTS.md` | `970ddab` (single touch) | Text audit only | ⚠️ Binding-looking project rules whose provenance is one PR #1 commit; contradicts PR #3 track (see prompt-audit). Needs your amendment decision |
| `docs/test-report.md` | `970ddab` → `9735fe2`, + this session's dated appends | Header is stale (2026-12-28, branch `e8de39e`, "no commits yet") but body is honest; appends record today's runs | ✅ Honest, needs header refresh |
| `docs/research.md` | `970ddab` → `5fd7317` | Spot-checked live today: schema README **alive** (also confirms 100-object budget, `check.mjs` checker, official example files); N5.3 blog **alive** and its changelog matches the research summary item-for-item; official v5.2 PDF **alive** (index matches cited sections) | ✅ Core sources verified; ⚠️ ~20 Workshop/secondary links not re-fetched this pass (Steam pages), treat as unverified leads as the doc itself says |
| `docs/rules-coverage.md` | `970ddab` → `9735fe2` | Cross-read vs module matrix in fetched schema | ✅ Consistent with package; manual-automation claims match `game.json` modules |
| `docs/assets-and-licenses.md` | `970ddab` → `9735fe2` | Cross-read vs repo contents | ⚠️ Accurate for Track A originals; does not cover Track B binaries sitting in the same root (see below) |
| `LICENSE` | `970ddab` | Standard MIT text + fan-project disclaimer paragraph | ✅ |
| `.gitignore` | `970ddab` | Contents: `.cache/`, `.DS_Store`, `__pycache__/` | ⚠️ Does not exclude the large reference binaries or generated extension assets (intentional for the latter, Table40-style) |

### Validator audit (`tools/validate.py` vs official schema fetched today)

The validator is a hand-written subset re-implementation. For the shipped
package its PASS is meaningful but narrower than "officially valid":

1. **Piece cap conflict:** validator allows/schema-arrays 1–400 pieces and
   prints "limit 400"; the Creator Kit README fetched today says
   *"On a 100-object table reserve ten slots… Up to 600 parts allowed at
   setup"* and `capabilities.json` budgets **100 objects**. Package has 43
   — passes under either reading. Validator message is misleading.
2. **`modules.tokens.cardCost` range 0–999** in validator vs **0–99** in
   the fetched `manifest.schema.json`. Package value is 0 — unaffected,
   but the validator would pass an invalid file.
3. **Module checks cover only the 16 modules this package uses** (of the
   28-name allowlist) — fine here, incomplete as a general checker.
4. `table.surface` enum in validator is `{slate,moss,sand,glacier}`
   (matches docs examples); older research notes in-repo mention a
   different enum list — unresolved in-repo contradiction, package uses
   `slate` which is exercised in official examples.

## Track B — reference binaries in repo root (your uploads, 2026-12-29)

All integrity-tested today (`unzip -t`: **no errors** in any zip; PDFs
have valid `%PDF` headers). Provenance: `880de72` (5 files),
`d67bf3f` (TTS saves), `599e4c5` (WH40K zip, on main), `a042923`
(Ironfield zip again on the arena branch — **identical blob**
`3755de5…` in all three places, so git stores it once; no duplication
cost in `main`).

| File | Identity (metadata) | Verdict |
| --- | --- | --- |
| `Ironfield-1.0.0-alpha.42-Windows-x64.zip` (7.9 MB) | App release: `Ironfield.exe` (14 MB) + licences. Used this session to extract client format/protocol/output | ✅ Genuine; ⚠️ third-party binary redistributed in-repo — reference only per `AGENTS.md` spirit |
| `N5-V5.3-Official-Rules.pdf` (5.9 MB, ~207 pp.) | InDesign 21.3, **Producer: iLovePDF** (2026-08-10) — a processed copy, not a pristine download | ⚠️ Content presumably official v5.3; provenance is a re-compressed copy. Reference only, never redistributable |
| `infinity-tokens-n5-letter.pdf` (19.7 MB, ~14 pp.) | InDesign 20.0 (2024-12-18) | ⚠️ Official token sheet (reference only) |
| `its-tokens.pdf` (7.5 MB) | Title "Hojas de marcadores", Illustrator, **created 2021** | ⚠️ **Stale** — pre-N5 token sheet, despite sitting next to N5 files. Do not use as current source |
| `control-tables.pdf` (143 KB, ~3 pp.) | InDesign CC 2015, **created 2016** | ⚠️ **Stale** — pre-N5 control tables. Misleading if treated as current |
| `TabletopSimulator-Saves.zip` (19.9 MB) | 8 saves: main mod, models, IGL maps, Lobo maps, French models, Coupe maps, Terrain Kit, miniatures project — see `tts-mod-examination.md` | ✅ Integrity OK; ⚠️ Workshop-derived content, reference-only pending your extraction-rights decision |
| `WH40K-Examples.zip` (10.4 MB) | `Table40.ironfield` (**v1.3.8** sample — older than Table40 HEAD 1.4.0) + LCT & ForceOrg saves (**not Infinity**) | ⚠️ Mixed bag: Ironfield sample is a version behind the GitHub release; the two saves are unrelated WH40K mods |

## Track C — extension controller (`infinity-n5-mod/`, PR #3 + this session)

| File | Origin | Validation today | Verdict |
| --- | --- | --- | --- |
| `src/controller/state-bridge.js` | PR #3 `928a4ec` | `node --check` OK; its tests (Controller.1–5) pass | ✅ Real, self-contained |
| `src/controller/index.js`, `action-handlers.js` | PR #3 `928a4ec`; hardened this session (optional rules loading) | `node --check` OK; tests pass/skip (below); direct calls verified to return explicit missing-module errors | ⚠️ Real code, but its assumed `api.*` surface is **not** the client's protocol (see prompt-audit addendum); superseded by guest entry for runtime, kept as bridge logic |
| `src/controller/widgets.js` | PR #3 `928a4ec` | `node --check` OK; Controller.7 tests pass | ✅ Data definitions (hub/widgets) consistent with tests |
| `src/controller/rules-loader.js` | This session | `node --check` OK; exercised by all controller tests | ✅ |
| `src/guest/entry.js` | This session | `node --check` OK; simulated-host init + `store` op verified | ✅ Real client protocol (alpha.42 `Zk`/`Ok`); ⚠️ not yet run in the actual client |
| `tests/controller.test.mjs` | PR #3 `928a4ec`; map tests made explicitly-skippable this session | `node --test`: **57 tests, 55 pass, 2 skip (IGL data absent), 0 fail** — re-run today | ✅ |
| `scripts/build.py` / `scripts/validate.py` | This session (rewritten after client-format discovery) | Build deterministic (hash-identical rebuilds); validator mirrors client `Vw`/`Zk`/`ha`: descriptor+payload OK, approval WARNING (unsigned zeros) | ✅ Structurally client-shaped; ❌ unsigned — cannot install until Ironfield signs |
| `game.json`, `assets/*.bin`, `Ironfield-N5.ironfield` (generated) | This session's build | 2 parts (guest script + data), IFP1 container re-parsed OK by validator | ⚠️ Generated release artifacts, Table40-style; unsigned |
| `package.json`, `README.md`, `.gitattributes` | This session | — | ✅ |
| `docs/BUILD-CONTROLLER-PROMPT.md` | PR #3 `928a4ec` | Byte-identical to your upload this session | ⚠️ Claims audited in `prompt-audit.md` (format facts right; repo-state facts wrong) |
| *(missing)* `src/rules/**`, `data/**`, rules tests, original `scripts/build.py` | Claimed by PR #3/prompt as existing repo contents | Re-checked 2026-12-29 after user correction: GitHub has exactly 4 heads; PR #3 head `928a4ec` has parent `e8de39e` (initial README-only commit) and only 6 changed files; all 16 reachable commits were searched by path and definition-shaped content. **Absent everywhere** | ❌ Not committed to this repo despite the claim. Per user correction, do **not** treat as a local previous-session copy to supply; recover only if the previous agent can name an exact external repo/ref/commit, otherwise rebuild |

## Overall verdict

- **Track A (community table): trustworthy and reproducible** — generator
  and preview byte-identical, validator PASS with the caveats above,
  docs honest. Only missing proof is the official checker/desktop import.
- **Track B (binaries): intact but reference-only** — two files are
  stale for N5 (`its-tokens.pdf` 2021, `control-tables.pdf` 2016), one is
  a processed copy (N5.3 via iLovePDF), WH40K zip is a version behind and
  half unrelated. Nothing here should be treated as current/source-of-truth
  without the checks above.
- **Track C (extension): real but incomplete** — controller + guest +
  packaging verified in Node, unsigned, rules/data absent from git.
- **Unverifiable from here:** desktop import/install of both tracks,
  signature verification path, Workshop link liveness (not re-fetched),
  and whether the previous agent's claimed rules/data ever existed at an
  exact external ref (none was identified; they are absent from this
  repo and were not a local-only deliverable per your correction).
- **Separate asset question:** shared community 3D models/textures are
  local/shared assets, not the missing rules/data. The repo contains
  TTS save references to such assets, but no permission to copy/redistribute
  those third-party assets follows from their presence in a save.

## Links that would close the gaps — please drop them here

Most valuable first (any format — raw URLs fine):

1. **Ironfield Creator Kit** (`creator-kit.zip` from playironfield.com)
   or direct links to its example files (`table-harvest.json`,
   `beacon-patrol.json`, `starfall-watch.json`, `check.mjs`) — lets us
   run the *official* checker logic instead of the hand-written subset.
2. **Any Ironfield extension/release-review docs** beyond the public
   schema (submission process, unsigned-dev testing path, signing
   canonicalisation) — or a contact thread if you've opened one.
3. **Table40 1.4.0 release file** (`Table40.ironfield` from GitHub
   releases) — the in-repo sample is 1.3.8.
4. **Your own army-list export(s)** in whatever format you use
   (Army tool / `.ros` / text) — defines the unit-data shape for the mod
   without copying official data.
5. **IGL maps canonical source** if Perzan publishes the maps anywhere
   besides the Workshop save (repo/download) — cleaner provenance than
   extracting the TTS save.
6. **Exact external ref for the claimed rules/data**, only if the
   previous agent can identify one outside this repo (repo + branch/tag
   + commit SHA). No local previous-session upload is being assumed.

Send whichever you have; I'll fetch/validate each (GitHub and most
https links work from here) and fold them into this trace.
