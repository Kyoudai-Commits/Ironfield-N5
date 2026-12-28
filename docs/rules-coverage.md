# Rules coverage — N5 vs Ironfield automation

Source hierarchy: official Corvus Belli N5 rules (v5.2 blog / v5.3 announcement;
see `docs/research.md`) are the only N5 source of truth. Wiki pages are secondary.
Ironfield module capabilities come from the official schema.

**Rule:** We never claim full N5 automation. Only the explicit "automated" rows in
this matrix are Ironfield-automated; everything else is manual.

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
| Roster / library / collection | — | Not used (manual faction-neutral table) | manual | manual |
| Hub / sidebar UI | Ironfield docs (not N5) | `hub` heading "Skirmish hub"; menu [play, table-check, rules]; sidebar [measure, score, table-check, rules, home]; page "table-check": 3 toggles (Armies loaded / Mission chosen / Sides picked) + choice Mission size (Beginner/Standard/Large) + counter Rounds (1–3) | **automated** (native hub) | validated structurally by `tools/validate.py` (heading ≤64, menu 1–30, pages ≤12 with unique ids, controls ≤20, options 2–20, action pattern); not browser-verified (no shell browser) |
| Engine version pin | Ironfield capabilities / docs | `engine` { apiVersion 1, minimumVersion 1.0.0-alpha.25 } | **automated** (native) | validated structurally by `tools/validate.py` (semver minimumVersion, apiVersion 1–65535); not browser-verified (browser checker not reachable) |
| Game package size / limits | Ironfield budget (262144 B / ≤100 pieces / ≤600 parts / maxSideIn 240) | 43 pieces / 62 parts / 13 rigid bodies / 36,859 bytes; max table side 48 in | **automated** (validator checks all budgets) | `tools/validate.py` → PASS (2026-12-28); not browser-verified |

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

No N5 combat, orders, states, or mission rules are automated. The "automated" column
is only what Ironfield auto-pilots.
