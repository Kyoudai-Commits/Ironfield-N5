# Research — Ironfield N5 table

Access date for everything below: 2026-12-28. All official N5 links are the official
sources; details are linked, not copied. The author is not affiliated with Corvus Belli
or Ironfield.

## 1. Ironfield — official docs / Creator Kit

| Source | Detail | What it told us |
| --- | --- | --- |
| `https://playironfield.com/docs.html` (docs.html, chunks 0–14) | Hub, Design, Project, Game Play, QA hub, Physics, Rules coverage, The Playtest, Controls | `playironfield.com` is the official Ironfield site; docs are the only "Creator Kit" available in the sandbox. No creator-kit zip was downloadable (shell network blocked; no local checker). |
| `https://playironfield.com/schema/1/README.md` (chunks 0–2) | "Manifest Schema" intro | The package is a JSON manifest `game.json` (community format `ironfield.community/1`) — the canonical export target. A sidecar `README.md` documents it; `docs.html` points at `https://playironfield.com/schema/1/README.md`. |
| `https://playironfield.com/schema/1/manifest.schema.json` (chunks 0–2, 8–10) | Manifest schema | Full field set: format, id, title, version, licence, objective, table, pieces, design, simulation, widgets, hub, tableDisplays, route, menu, flow, identity. |
| `https://playironfield.com/schema/1/modules.schema.json` (chunks 0–1) | 28 modules | Session, Flow, Table, Miniatures groups with settings and defaults. |
| `https://playironfield.com/schema/1/object.schema.json` (chunk 0) | Object format `ironfield.object/1` | Piece shape, parts, physics, beacon, transport, hp, cost, stats, widget def, rigid body. |
| `https://playironfield.com/schema/1/capabilities.json` (chunk 0) | Engine + source-of-truth | `engine.version 1.0.0-alpha.25`, `apiVersion 1`, manifest `ironfield.community/1`. Four project kinds: Encounter, Table, Flow, Route. |

### Capabilities (from `capabilities.json`, chunk 0)

- **Engine**: `1.0.0-alpha.25`; apiVersion 1; manifest format `ironfield.community/1`.
- **Table**: source-of-truth / reference; workspace-first; canvas + catalog + widget list;
  assembly from parts.
- **Encounter**: Movement/Measure/Health/Replay required; Camera/Environment optional;
  ≤6 modules; no decks/free-form widgets/network/migration.
- **Automated**: replay required; eligible models: lobby/network (watch+stun)/controls
  (roll, end, view, ping)/chat, score/turns/tokens/void/dice/cards/initiative/animation,
  camera/environment/deployment/measure/sight/terrain/objects, movement/ranks/transports/
  health/auras/objectives/ army/models. **Not** eligible: flow pages, decks, free-form
  widgets, network UI.
- **Manual**: every module eligible; used here for social table feel and mission-neutral UI.
- **Route**: 5 modules eligible (replay required) — example-only mode; not used.

### Permissions & budget

- Manifest budget: 262,144 bytes (~256 kB), ≤100 pieces, ≤600 total parts, max sideIn ≤ 240.
- Every rule of the target build: a free, auto-publishable "community" package — not a
  paid product. No official Corvus Belli assets permitted. No mission assets.

### Field rules verified from the schema (not invented)

- `format`: `ironfield.community/1` only.
- `id`: `^[a-z][a-z0-9-]*$`, ≤48; pieces share the same pattern, ≤64.
- `table.surface`: wood/granite/concrete/metal/glass/ice (with listed defaults).
  `movement`: both/move/flick. `impulse`: 0.25–12; `railBounce`: 0–1.
- `pieces[].team`: red/blue/neutral/green/gold/violet/teal. Shape: disc/pawn/tower.
  Physics requires one `physics` block supplying ALL 6 fields if supplied.
- `widgets[].code`: ≤1400 chars; 48 dice/stat changes max; names ≤18 lower-case;
  placeholders `{stat.ore}` / `{var.charge}`.
- `tableDisplays[].kind`: `score|turn|label`; `title` 1–42; `xIn/yIn` 0–500;
  `widthIn` 0.5–240. This package uses only `label`.
- `identity`: `accent` ≤180; `description` ≤ category ≤30; `players` ≤22;
  `logo`/`cover` webp ≤160000 each.
- `modules.score`: x,y 0–100; label ≤16; target 0–999; start 0–999.
- `modules.turns`: phases ≤100; rounds 0–100; enforce 0/1.
- `modules.tokens`: x,y 0–100; label ≤20; start 0–999; cap 1–999; cardCost 0–99.
- `modules.army`: budget 1–100000; enforce 0/1.
- `modules.camera`: zoom 0.75–3. `modules.environment`: intensity 0.25–2.
- `modules.deployment`: axis `Left / right`; depth 5–45 (current build supports an
  axis and depth, not "surface/side" text).
- `pieces[].physics.hull`: circle/box (defaults: circle for pawn, box for tower).
- `pieces[].parts[].kind`: `box | cylinder | cone | sphere | gem` — used by pawns (cylinder base + cone + gem, Sky Harvest pattern) and ghost tokens (cylinder). Parts x/y/z within `[-4, 4]`, dimensions within `[0.01, 5]`. Big buildings and low cover use `rigid` geometry instead (docs example pattern: box / material steel or stone), which bypasses the parts limits.

**Not verified (cannot be confirmed without running the browser checker):** exact
`tableDisplays` x/y coordinate semantics (physical inches vs percentage), `deployments`
rules for the current build, exact physics default values at runtime, and whether
`army.enforce` is enforced — see `docs/test-report.md`.

## 2. Infinity N5 — official rules

| Source | Version / date | Access date | Note |
| --- | --- | --- | --- |
| Infinity N5 Rulebook | v5.2 (PDF), re-read 2026-12-28 | 2026-12-28 | `https://downloads.corvusbelli.com/infinity/rules/infinity-rules-n5-en-v5.2.pdf`. Chunks 0–4 and 12–13 read. No N4/CodeOne content. |
| Infinity N5 Rulebook | v5.3 (blog announcement) | 2026-12-28 | `https://infinityuniverse.com/en/news/infinity-rules-update-5-3` — ITS18 + 20 scenarios + N5.3 rule changes (see `docs/rules-coverage.md`). |
| Experience page — N5.3 rules PDF | N5.3 | 2026-12-28 | `https://experience.corvusbelli.com/en/resources/b46cbed7-784a-5219-b7ec-eec633265323?...` (PDF on the Experience page; the direct URL `infinity-rules-n5-en-v5.3.pdf` 404s). |
| Quick Reference Sheet (QSR) | N5 | 2026-12-28 | `https://downloads.corvusbelli.com/infinity/rules/qsr-n5-en.pdf` — chunk 0 read (intro lore). |
| Token sheet (N5) | N5 | 2026-12-28 | `https://downloads.corvusbelli.com/infinity/tokens/infinity-tokens-n5.pdf` — chunk 0 read (token inventory; linked only). |
| ITS18 season FAQ | v0.1, Oct 2025 (updated Sep 2026) | 2026-12-28 | 20 scenarios, Direct Action simplified, Team-Ops extra, Tacball, Spec-Ops one per Sectorial. |
| Annihilation / Domination / Supplies / Basic rules / Silhouettes | Wiki (not official; secondary) | 2026-12-28 | `https://infinitythewiki.com/...` — secondary reference for scenario summaries; N5 rulebook remains authoritative. |

**Key verified N5 facts (from the v5.2 PDF, chunk 4 and Wikipedia — linked only, not copied here):**

- Modes and sizes (from the official table, v5.2): Beginner 24×32 / 8×24 / 150 / 3 rounds / 40min; Raid 32×48 / 8×32 / 200 / 4 / 50min; Intermediate 32×48 / 8×32 / 250 / 5 / 60min; Standard 48×48 / 12×48 / 300 / 6 / 90min; Magnum 48×48 / 12×48 / 350 / 7 / 100min; Large 48×48 / 12×48 / 400 / 8 / 120min. (The third column is labeled ARMY POINTS in the PDF; the SWC column meaning is not verified.)
- 3 stages: DEPLOY → COMBAT → END-GAME; 3 rounds default (mode-dependent).
- LoF 180° vision ± Cover. No 360° LoF (the official rulebook's vision direction stays
  180°; do not inherit pre-N5 or tournament-specific vision arcs).
- Troopers: types LI/MI/HI/REM/TAG/WB/SK/VH; two-value movement; BS/CC/PS; state tokens.
- Silhouette sizes (official): S1=25/25, S2=25/40, S3=40/32, S4=55/32, S5=40/45, S6=40/55, S7=55/67, S8=70/70 (base/height). S1/S2 = 25mm; S3/S4 = 40mm; S5/S6 = 55mm; S7/S8 = 67mm+.
- Scenario facts (secondary): Annihilation (kill ≥40–200 points tiers), Domination
  (quadrant/console scoring), Supplies (3 boxes, 3-round auto-finish).
- N5.3 key changes: Spec-Ops + Request Tacball (PH 15); Berserk out of Normal↔Prone;
  Climb/Partial Cover disallowed while climbing; full-cover Guts from exact fired-at
  spot; Firewall = Automatic Equipment; Kobra Pistol SHOCK BS / DA CC; Trench-Hammer
  no longer Disposable(3); Dodge ARM+3 clarification; PARA(-6) clarification; Speedball
  PH 15 (was 14); Aerial effect clarified; Impetuous restricted (no prone at end);
  Minelayer Perimeter exclusion; Cyberplug wording; Protheion modifier; Strategos L2
  aligned to L1; Super-Jump wording; Deployable Cover Disposable(2)+Perimeter; Hacking
  Devices automatic; Camouflaged restrict AROs to "Declared"; Null-state list;
  Breaker Sniper Rifle / AP Red Fury / AP Thunderbolt added.

### What is NOT asserted

- Phase/order-pool micro-mechanics (PDF chunks 5–11 not read; not verified).
- Mission specifics (20-mission details not fetched; Firefight not fetched; FAQ `v0.1`
  content not fetched).
- Exact v5.3 rule-text for each item (blog lists the changes; full blue-text diff not
  reachable offline).
- Whether the N5.3 rulebook is published in a downloadable PDF at 2026-12-28 (404 — referenced via the Experience page).

## 3. TTS Workshop references — what was checked (never downloaded)

### Infinity leads

| Title | Creator / page | ID | Size | Notes | Date | Rating |
| --- | --- | --- | --- | --- | --- | --- |
| "Infinity the Game — customized" | steamcommunity.com page | `3424573453` | 3.28MB | Anatomy, no model/rules assets — minimal comments — the most relevant main N5 table. **Lead only; not reused.** | Feb 2025 → Mar 2025 | — |
| "Infinity" main mod | steamcommunity.com page | `2986970635` | 3.28MB | 2D spin-off — Azrael style — 35 notes / 83 ratings / 9 comments — continuation of Azrael/TheWarof1812/Whyrocknodie | Jun 2023 → Apr 2026 | — |
| "Infinity" model pack | steamcommunity.com page | `2987737442` | 21.99MB | 2D additive — 62 notes / 46 ratings / 3 comments | Jun 11 2023 → Sep 26 2025 | — |
| "3D miniatures Project" | steamcommunity.com page | `2087805624` | 17.06MB | CodeOne-era — 315 notes / 39 comments | May 2020 → May 17 2024 | — |
| "Whyrocknodie maps" | steamcommunity.com page | `2131734205` | 23.86MB | 2D — 64 notes / 36 ratings / 10 comments | Jun 15 2020 → Aug 15 2022 | — |
| "Infinity N5 — 3D models by the French TTS community" | steamcommunity.com page | (not fetched) | — | Steam search listing — **UNVERIFIED; not fetch_page'd.** | — | — |

### Non-Infinity leads (reference only, not reused)

| Title | Creator / page | ID | Note |
| --- | --- | --- | --- |
| "LCT" | steamcommunity.com page | `3710681747` | space wargame base — NOT Infinity |
| "ForceOrg" | steamcommunity.com page | `3859562448` | 40k-style — NOT Infinity |

### Wiki/game-dev leads (not reused)

| Source | What it told us |
| --- | --- |
| `https://github.com/RedDevilCommander/Table40` | W40k Ironfield example — reference only. |
| `https://www.reddit.com/r/InfinityTheGame/comments/1kimi4q/` | N5 model-identifier sync lead (May 2025) — accuracy fixes and Google Drive listing for N5 model IDs — do NOT download/reuse |
| French TTS community Steam group | "InfTTSFR" — 12 members — France — founded Nov 12 2018 — language French — unverified |

## 4. What the package deliberately does NOT include

- No official Corvus Belli token art, rulebook PDFs, scenario PDFs, Army tool data.
- No TTS Workshop assets, models, maps, screenshots, save files.
- No faction name, logos, miniature stand-ins, rules text, or mission text.
- No "most popular" or "best" claims.
