# Rules coverage — N5 vs Ironfield automation

Source hierarchy: official Corvus Belli N5 rules (v5.2 blog / v5.3 announcement;
see `docs/research.md`) are the only N5 source of truth. Wiki pages are secondary.
Ironfield module capabilities come from the official schema.

**Rule:** We never claim full N5 automation. Only the explicit "automated" rows in
this matrix are Ironfield-automated; everything else is manual. The matrix below
describes the **root manual table** (`game.json` at the repo root); the separate
guest extension (`infinity-n5-mod/`) automates more of the recovered engine —
see "Guest extension cross-reference" below. "Not modeled" rows must not be read
as claims about the extension.

| Feature | Official source / version / section | Ironfield implementation | Automated / manual | Test / status |
| --- | --- | --- | --- | --- |
| Stack: playable table with 2 sides | N5 §Game Summary; Ironfield capabilities | 48×48 tile grid, 2 zone halves | Mixed: lobby/camera/network native, regions by ghost/token pieces | manual |
| Game modes (Beginner…Large) | Official v5.2 table | Not encoded — table is the Standard 48×48 reference; modes chosen by players | manual | manual |
| 3 stages: Deploy → Combat → End-game | N5 §Game Summary | `turns` module shows rounds=3, players advance manually | manual | manual |
| 3 rounds | N5 §Game Summary (mode-dependent) | `turns.rounds = 3` | manual | manual |
| Troopers | N5 §Troopers (v5.2) | Not modeled | manual | manual |
| MOV two-value movement | N5 §Troopers | Not automated; manual on table | manual | manual |
| BS/CC/PS + state tokens (wound/unconscious/disconnected/power-up/camo) | N5 §Troopers / Peripheral | Not modeled as state copies; ghost tokens used as generic activators | manual | manual |
| Combat resolution (face-to-face, normal roll, SV, crit cancel) | N5 §Combat | Not modeled | manual | manual |
| LoF 180° | N5 §Basics (Vision) | `sight` module enabled (requires `measure`+`terrain` in capabilities; non-minimal build) | manual (module is opt-in; sight does not do 180° vision) | manual |
| Silhouettes (S1–S8 base/height) | N5 §Silhouettes (Table) — official table (S1=25/25 … S8=70/70) | Pawn pieces use the official silhouette **base class** as diameter: S1/S2→25mm (1.00 in); S3/S5/S6→40mm (1.57 in); S4/S7→55mm (2.17 in); S8→70mm (2.76 in). Height/silhouette not encoded as piece geometry; labels mark the class | partial: label + diameter + pawn shape | manual |
| Movement (short skill, no LoF, end on Silhouette contact, prone at start/end, unreachable→Idle) | N5 §Movement | Not automated | manual | manual |
| Cover / terrain layout (broken line, gaps <10", 3 big blocks across center line, asymmetric zones) | N5 §Terrain / Wiki "Setting up the Gaming Table" | **Layout implemented**: 3 big buildings + 10 low-cover pieces across centre (4× box + 4× oval mixed); asymmetric cover count (Blue zone 4 vs Red 2) | static geometry | manual |
| Accessibility / rooftops — stairs/elevators | N5 §Terrain | Notmodeled (no stairs) | manual | manual |
| Deployment rules | N5 Deployment (per mission) | `deployment` module: `axis Left / right`, depth 25, hide invite — | manual | manual |
| Scenarios (Annihilation/Domination/Supplies/Firefight) | Wiki + v5.2 | None included; all objectives are blank (blank objective area) | manual | manual |
| Score | N5 §Outcomes — Objective Points + Victory Points | `score` module (mission score, target 0, start 0) + blank tableDisplays | manual | manual |
| Round / turn tracking | N5 §Game Summary | `turns` module `rounds=3`, `enforce=false` | **automated** (turn arrows; rounds advance manually) | manual |
| Generic initiative / order tracking | N5 §Phases (not verified) | `tokens` module (orders) — generic | **automated** (token count) | manual |
| Ghost / token pieces (wound, prone, impetuous, Lt Order, Tactical, objective A/B, reserves, power, camo, stun, retreat) | N5 §Game States + Glossary | Ghost physics + 14 ghost tokens (2× objectives A/B at d2.0 in, 2× reserves at d1.3 in, 10× state tokens at d1.1 in) | **automated** (physics/ghost state) | manual |
| Scoreboard targets | N5 §Outcomes | `score` module target 0 + blank tableDisplays | manual | manual |
| Army budget | N5 §Army (not verified) | `army.budget=300`, `enforce=false` | not enforced | manual |
| N5.3 changes: Spec-Ops/Tacball, CLIMB/partial-cover, Berserk, Firewall, Kobra Pistol, Trench-Hammer, Dodge, PARA, Speedball, Aerial, Impetuous, Minelayer, Cyberplug, Protheion, Strategos L2, Super-Jump, Deployable Cover, Hacking Devices, Camouflaged, Null-state, Breaker Sniper Rifle / AP Red Fury / AP Thunderbolt | N5.3 blog | Not modeled | manual | manual |
| ITS18 season (20 scenarios, Direct Action, Team-Ops extra, wildcards, Tacball, Spec-Ops) | ITS18/blog | Not modeled | manual | manual |
| `measurements` (silhouette-contact, LoF) | N5 §Basics (Cover/Vision) | `measure` module (inches, precision 1) | **automated** (module) | manual |
| Chat / lobby | — | lobby + chat modules | **automated** (in-game UI) | manual |
| Replay / undo | — | replay module (undo, branch) | **automated** (in-game replay) | manual |
| Camera / environment / grid | — | camera + environment modules (top view, zoom 1, grid, slate mat) | **automated** (in-game UI) | manual |
| Object copies | — | `objects.copies = 10` | **automated** (in-game) | manual |
| Roster / library / collection | — | Guest **Models & armies** screen: host library scan/pick/resume/forget + Review-models assignments persisted per unit (`modelBinding`) | **implemented** (unsigned); signed client pending | `tests/collections.test.mjs` |
| Turn & orders HUD | TTS mod RED TURN panel | Guest HUD: active side, orders left, per-group Impetuous/TacAware/Regular/Irregular/LT; refill on new round (`maxOrders` from import) | **implemented** (visual aid; orders still spent manually per unit) | `tests/collections.test.mjs` orderBreakdown |
| Map controls (DZ/grid/midline/quadrants/background) | TTS mod Map Controls rail | Guest Map Controls panel; overlays in 2D + WebGL 3D; Day/Night/Off backdrop; Turn 180° | **implemented** (visual aids only, no rules effect) | build+validate PASS 2026-12-29 |
| Reference tables: Booty / Metachemistry / Speedball | TTS mod Reference Tables | Guest popups with D20 roller; charts transcribed from N5 V5.3 PDF (pp.87/102); Speedball summary (engine has full A18 module) | **implemented** | chart coverage test (D20 1–20) |
| Roster / library / collection | — | Not used (manual faction-neutral table) | manual | manual |
| Hub / sidebar UI | Ironfield docs (not N5) | `hub` heading "Skirmish hub"; menu [play, table-check, rules]; sidebar [measure, score, table-check, rules, home]; page "table-check": 3 toggles (Armies loaded / Mission chosen / Sides picked) + choice Mission size (Beginner/Standard/Large) + counter Rounds (1–3) | **automated** (native hub) | validated structurally by `tools/validate.py` (heading ≤64, menu 1–30, pages ≤12 with unique ids, controls ≤20, options 2–20, action pattern); not browser-verified (no shell browser) |
| Engine version pin | Ironfield capabilities / docs | `engine` { apiVersion 1, minimumVersion 1.0.0-alpha.25 } | **automated** (native) | validated structurally by `tools/validate.py` (semver minimumVersion, apiVersion 1–65535); not browser-verified (browser checker not reachable) |
| Local model collections (extension guest) | Client host `pick`/`discover`/`read`/`resumeCollection` (local-collections capability) + `src/rules/army-collection.js` matcher | Guest links a library (`Workshop/Models/Images`), Review-models matches imported loadouts to OBJ sculpts (exact unit/group, name, weapon), 3D preview + textured WebGL table render; counter fallback when unbound | **implemented in guest**; needs signed build in real client; dev harness simulates host ops | `tests/collections.test.mjs` (OBJ parse, index, matching); build+validate PASS 2026-12-29 |
| Local model import (community table) | Ironfield client "Local collection" (Model library module) | `modules.models {match:true, scale:1.6}`; pawn `localKey` = Blue/Red 1–8; hub menu `collection`. User-side OBJ matching on device only | **automated** (validator checks module + hub dependency); file choice manual in client | `tools/validate.py` PASS (2026-12-29); client `qD/cv/Qa` paths read in alpha.42 binary; parts are unit fractions of `diameterIn` (renderer `wE` scales by it) |
| Game package size / limits | Ironfield budget (262144 B / ≤100 pieces / ≤600 parts / maxSideIn 240) | 71 pieces / 552 parts / 14 rigid bodies / 153,734 bytes · v1.4.0 city blocks; max table side 48 in | **automated** (validator checks all budgets) | `tools/validate.py` → PASS (2026-12-28); not browser-verified |

## Guest extension cross-reference (`infinity-n5-mod/`)

| Rule / feature | Official / engine source | Guest feature | Status / gap |
| --- | --- | --- | --- |
| Order expenditure; measurement timing | Order Expenditure Sequence p.14; Distances and Measurements p.21; Moving and Measuring p.27 | No hover or pre-shot measuring/inspector; post-move and post-shot logs only. `Shoot (rules)` requires the active side and an available order | partial: no full activation/ARO state machine. Board click is a placement+Move hybrid (also used for deployment/corrections), not a declared activation |
| BS Attack (incl. modes) | `combat.attackSpec` / `combat.resolveOrder`; `weaponMode(weapon, modeId)` | `Shoot (rules)` with declaration-time mode picker (MULTI ammo modes, Missile hit/blast, Pistol BS/CC, catalog modes); `reactions:{}` | partial: ARO declaration manual/absent. Direct/impact-template and long-attack (targetless) modes return an explicit unsupported result for manual placement (flamethrowers, grenades, blast/guided templates) instead of a silent no-op |
| CC Attack | `attackSpec` silhouette-contact check | Same Shoot path; contact enforced by the engine | partial: no engaged-state UI beyond engine checks; CC bonuses arrive via imported traits |
| Movement | `movement.validate` / `movement.budget` (incl. `secondMove`, jump/climb paths) | Single straight click-to-place Move; MOV (halved prone); distance vs budget logged after placement; facing = movement heading | partial: no waypoints/path drawing, no Long Move second segment (MOV+MOV2), Jump/Climb/Super-Jump/ZoC not surfaced; guest units have no elevation (`z` = 0) |
| LoF / front / cover | `engine.visibility` / `engine.front` / `engine.cover`; adapter `terrainFor` adds stationary models as blockers | Computed only inside attack resolution/diagnostics; breakdown logs clear/partial/no LoF, front arc, cover, SV mods | partial: IGL `terrain_zone`/`marker` pieces are excluded before the engine (the source data carries no visibility subtype — objective zones are not smoke); rooftop/elevation geometry unrepresented |
| States / effects | `states.js`, `state-catalog.js` | Prone/Camo/Unconscious/Dead toggles plus persisted stunned/targeted/isolated/immA/immB/disconnected/NWI/Dogged chips fed back into later engine checks | partial: Reset/Dodge/States-Phase expiry is manual clearing (engine `recover`/`statesPhase` not wired to buttons) |
| Health / wounds | `states.health`/`apply`; `resolveOrder` losses | HP ladder synchronised with Unconscious/Dead/survival (NWI/Dogged at 0 HP); wounds applied from resolution | partial: no survival-choice UI (engine `pendingChoice`), no save-by-save log beyond the breakdown |
| Army import / profiles | `army-importer` + slim catalogs; adapter `TRAIT_KEYS` round-trip | Official army-code import spawns catalog troopers; profile card shows stats/weapon/imported traits; catalog weapons registered and mode-selectable | partial: imported `unsupported` features are counted on the card, not itemised per unit in the UI |
| Rounds / score / missions | `orders`/`mission` modules; root `turns`/`score` | Round/active-side/score/order counters are manual bookkeeping | not automated: deployment, mission objectives and order-pool structure remain tabletop work |

## N5 reading status (explicit)

- Read in full: N5 rules v5.2 PDF chunks 0–4 and 12–13 (index, game summary, combat,
  movement; silhouettes section re-confirmed via wiki).
- Not read: N5 rules v5.2 PDF chunks 5–11 (phase/order-pool mechanics). The
  implementation deliberately does not encode these.
- Not verified: N5.3 detailed rule text; scenario details (Annihilation/Domination/
  Supplies/Firefight); Army profile specifics; N5 FAQ content.

## What a fully-manual play session looks like

1. Players bring their own armies and the official mission (not in this package).
2. Pick a side, drop their S1–S8 stand-ins on the ghost or static stand-in piece of
   their silhouette class (25/25, 40/32, 55/32, 55/67, 67/67 classes).
3. Place terrain (3 big buildings + 10 low cover) — asymmetric by design.
4. Use the lobby to seat two players; `score`, `turns`, `tokens` are live readouts.
5. Advance rounds manually (turns enforce = false); track Orders/Wounds/Prone/
   Impetuous/Lt Order/Tactical on the ghost tray.
6. Score on the blank objective area.

No N5 combat, orders, states, or mission rules are automated **on the root
table**. The "automated" column is only what Ironfield auto-pilots; see the guest
extension cross-reference above for the extension surface.
