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

### Infinity leads (pre-existing; the user-provided batches are in the sections below)

| Title | Creator / page | ID | Size | Notes | Date | Rating |
| --- | --- | --- | --- | --- | --- | --- |
| "Infinity the Game — customized" | steamcommunity.com page | `3424573453` | 3.28MB | Geometry reference, no model/rules assets — minimal comments — the closest pre-existing lead to a main N5 table. **Lead only; not reused.** | Feb 2025 → Mar 2025 | — |
| "Infinity the Game" (main mod) | steamcommunity.com page | `2986970635` | 3.284 MB | Game (Miniature Games, Low Complexity, 2 players, Dice + Figurines, English) — 83 ratings (4★) / 9 comments / 35 notes — continuation of the original mod by Azrael/TheWarof1812/Whyrocknodie; comments reference N4/CodeOne-era rule references — **N5 evidence: title only; not N5-specific. Lead only, not reused.** | Jun 9 2023 → Apr 26 (as shown) | — |
| "Infinity the Game — Models" (model pack) | steamcommunity.com page | `2987737442` | 21.986 MB | Objects (Figurines, 2 players, English) — 46 ratings (4★) / 3 comments / 62 notes — 2D additive model pack for the main mod; comments ask about 2D — **N5 evidence: title only. Lead only, not reused.** | Jun 11 2023 → Sep 26 (as shown) | — |
| "Infinity N5 — 3D models by the French TTS community" | steamcommunity.com page | `3809626901` | 2.164 MB | Game (Low Complexity, English) — not enough ratings / 0 comments / 42 Change Notes — description: "Thanks to Alpharius and TeralFox" — **N5 evidence: title only; no details beyond it. Lead only, not reused.** | Sep 28 → Dec 8 (as shown) | — |

### Non-Infinity leads (reference only, not reused)

| Title | Creator / page | ID | Note |
| --- | --- | --- | --- |
| "LCT" | steamcommunity.com page | `3710681747` | space wargame base — NOT Infinity |
| "ForceOrg" | steamcommunity.com page | `3859562448` | 40k-style — NOT Infinity |


### Workshop leads — user-provided first batch (verified 2026-12-28; leads only)

| # | Title | Creator | ID | Type | N5 evidence | Ratings | Posted → Updated | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | "Infinity the Game, Corvus Belli (Old Version)" | Whyrocknodie (author) | `2030331870` | Old/legacy main mod | Reference to old N5-era mods (redirects to `2986970635`) | 266 ratings (5★) | Mar 21 2020 → Jun 9 2023 | 17.7 MB; 6 discussions / 77 comments / 286 notes; legacy — redirects to the modern main mod |
| 2 | "Infinity the Game, Whyrocknodie's Maps" | Whyrocknodie (author) | `2131734205` | Map collection | N5-era maps (maps only) | 36 ratings (4★) | Jun 15 2020 → Aug 15 2022 | 23.86 MB; 10 comments / 64 notes; comments flag missing assets — stale; do not reuse |
| 3 | "VAULSC competitive infinity maps collection" | vaulsc (author) | `2052742124` | Competitive map collection | N5-era competitive maps | 70 ratings (4★) | Apr 8 2020 → Dec 1 2023 | 18.58 MB; 14 comments / 75 notes; comments flag missing-file issues |
| 4 | "Infinity the game map collection — WIP 12 Podcast — By Cabaray" | Cabaray (author) | `2099597612` | Map collection (ITS mission maps, campaigns, multilevel) | N5-era maps (ITS + campaigns) | not enough ratings | May 17 2020 → Feb 28 2023 | 45.89 MB; 3 comments / 352 notes; ~3 recent comment threads mention broken assets |
| 5 | "3D infinity miniatures Project" | community (author not shown) | `2087805624` | 3D miniature model project | CodeOne-era (not N5) — no N5-specific evidence | 213 ratings (5★) | May 6 2020 → May 17 2024 | 17.06 MB; 39 comments / 315 notes; abandoned after May 2024 |
| 6 | "Micro Art Studio Infinity Terrain" | Perzan (author) + Zulu_Saurer | `2228374769` | Terrain / components | N5-era terrain (Infinity the Game / Kokkyo / District 5 tags) | not enough ratings | Sep 13 2020 → Jan 15 | 4.62 MB; 4 comments / 57 notes; Perzan comments suggest the assets should be mostly fixed |
| 7 | "Infinity the Game — objective markers" | author not shown | `2037844758` | Custom models / templates | not N5-specific | not enough ratings | Mar 27 2020 → Mar 27 2020 | 9.79 KB; 0 comments / 2 notes |

### Workshop leads — user-provided second batch (verified 2026-12-28; leads only)

The user re-provided two previously characterized leads (items 1–2, both already listed in the pre-existing table above) plus four new ones (items 3–6). Recorded for metadata reference only — no downloads, no extraction, no reuse of any asset.

| # | Title | Creator | ID | Type | N5 evidence | Ratings | Posted → Updated | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | "Infinity the Game" | Continuation of the Azrael / TheWarof1812 / Whyrocknodie mod lineage (per page description) | `2986970635` | Game | Comments reference N4/CodeOne-era rule references (e.g. N4 missing links; CodeOne working) — **not N5-specific** | 83 ratings (4★) | Jun 9 2023 → Apr 26 (as shown) | 3.284 MB; 9 comments / 35 notes; models live in `2987737442` — re-provided by the user; already characterized above |
| 2 | "Infinity the Game - Models" | Same lineage; not shown in fetched content | `2987737442` | Objects | **Title only** — no N5-specific evidence | 46 ratings (4★) | Jun 11 2023 → Sep 26 (as shown) | 21.986 MB; 3 comments / 62 notes; 2D-asks-for-2D comments; additive load into the main mod |
| 3 | "Infinity Maps by TheMachine" | The_Machine (per description) | `3639395517` | Map | **Title only** — description says maps are built from TTS Infinity mod assets; no N5-specific evidence | Not enough ratings | Jan 4 → Oct 31 (as shown) | 6.007 MB; 1 comment / 11 notes; maps grow over time; comment: "some of the maps look great :>" |
| 4 | "Infinity N5 - 3D models by the French TTS community" | French TTS community — description thanks Alpharius and TeralFox | `3809626901` | Game | **Title only** — N5-named; no N5 details in description beyond a thanks | Not enough ratings | Sep 28 → Dec 8 (as shown) | 2.164 MB; 0 comments / 42 Change Notes — the most N5-titled of this batch, but evidence is the title alone |
| 5 | "Infinity Terrain Kit" | Not shown in fetched content | `3830393982` | Terrain kit (tags: Terrain, Wargame, Infinity, Miniatures) | Infinity-tagged; 48"×48" scale — **no N5-specific evidence** | Not enough ratings | Oct 30 → Oct 31 (as shown) | 8.360 MB; 0 comments / 4 Change Notes; six sets (Building Kit, City, Park City, Armory, Alcazaba, Xiguan) + Scatter/Neon/Objective Rooms/Mission Objectives; fan-made, not affiliated with Corvus Belli (per its own description) — layout inspiration at most, not a copy |
| 6 | "Infinity the game terrain by Ktulhuist09" | Ktulhuist09 (per title/description) | `3091827783` | Map | Infinity-tagged; **no N5-specific evidence** — minimal description ("Terrain by ktulhuist09") | Not enough ratings | Nov 22 2023 → Dec 12 (as shown) | 6.341 MB; 1 comment / 151 Change Notes; comment: "I like container city :> and nice anime background" |

**Records only — no assets are downloaded, extracted, reused, or redistributed.**
The Workshop pages are cited as metadata references; the files themselves are not linked or used.
"Favorites / subscribers" are not shown on the Workshop pages (rating counts are).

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
