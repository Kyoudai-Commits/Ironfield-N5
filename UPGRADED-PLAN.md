# Infinity N5 Ironfield Mod — Upgraded Implementation Plan

**Version:** 2 (upgraded 2026-12-29)
**Supersedes:** the 7-phase build_plan in `infinity-n5-mod-spec.json`

## Why this plan is upgraded

The original plan was written before the authoritative sources were in hand.
This version incorporates everything learned since:

1. **The real Ironfield engine schema** — extracted from the client binary
   (`Ironfield 1.0.0-alpha.42`), not the schema pages. The engine has **29
   modules** (including `combat`, which the published schema omits), exact
   field constraints, and a `Vw()` extension validator with a **2–8 part**
   cap and exact key-set requirements.
2. **The authoritative N5.3 rulebook** — 196 pages of core game mechanics
   (attributes, states, orders, combat, ammunition, fireteams, movement),
   now captured as 13 structured data files.
3. **The authoritative ITS Season 18 rulebook** — tournament scenarios,
   scoring, deployment tables, and extras.
4. **A working build pipeline** — archive-packing that respects the engine's
   2–8 part limit, validated end-to-end against the real `Vw()` logic.
5. **infi-sim — a tested N5 rules engine** — an MIT-licensed browser-based
   simulator (591/591 tests pass) that implements the actual N5 mechanics
   (geometry, LoF, movement, combat, fireteams, hacking, army import).
   See `docs/infi-sim-reference.md`. This is adopted as the **rules-engine
   reference implementation** for Phase B — port its pure-logic functions
   into the Ironfield extension controller rather than reconstructing the
   rules from text.

## What is already done

| Work | Status | Evidence |
|---|---|---|
| Platform / Table40 / Infinity N5 research | ✅ Complete | 4 agent-reference JSON files |
| Parity target (37 rows, P0/P1/P2) | ✅ Complete | `infinity-n5-parity-target.json` |
| Real engine schema extraction | ✅ Complete | `infinity-n5-mod/schema/community.schema.json` (120 KB, 29 modules) |
| Authoritative validator | ✅ Complete | `tools/validate.py` (community JSON Schema + `Vw()` extension) |
| Build / pack pipeline | ✅ Complete | `scripts/build.py` (archive-pack, 2–8 parts, validates PASS) |
| Extension manifest | ✅ Complete | `infinity-n5-mod/game.json` (validates PASS) |
| Authoritative data layer (13 files) | ✅ Complete | `infinity-n5-mod/data/*.json` |

**The data layer is the hard part and it's done.** The remaining work is
engineering: implementing the rules controller, widgets, and tools that
consume this data, plus the 3D assets.

## Remaining phases

Each phase maps to parity priorities (P0 = must, P1 = should, P2 = nice).
Every step names the specific Ironfield module or mechanism it uses, drawn
from the real engine schema.

### Phase A — 3D assets and table layout (P0 foundation)

The engine supports three piece shapes natively (`disc`, `pawn`, `tower`)
with parts made of `box`, `cylinder`, `cone`, `sphere`, `gem`. No external
mesh tooling is required for stand-ins.

- **A1. Stand-in piece set.** Model each trooper class as a `disc`/`pawn`/
  `tower` with faction-tinted parts. Use the `team` field (`red`, `blue`,
  `neutral`, `green`, `gold`, `violet`, `teal`) for faction identity.
  *Deliverable:* `datasheets/` piece definitions + `data/factions.json` tints.
- **A2. Token and marker set.** State tokens (Unconscious, Stunned, Dogged,
  Prone, Camouflage, Holoecho, Decoy) and objective markers. Use `ghost`
  physics body so tokens pass through pieces. *Deliverable:* token pieces.
- **A3. Terrain and scenery.** Anchored terrain pieces (buildings, cover)
  using the `terrain` module (`solid`, `blocks`, `tint`). *Deliverable:*
  anchored pieces matching `data/terrain.json`.
- **A4. Table layout.** A 48×48 in table (300 AP tier) with `slate` surface,
  `movement: move`, grid on, deployment zones per `data/deployment.json`.

### Phase B — Rules controller core (P0)

This is the heart of the mod. Implemented as the extension's custom
controller, consuming the data files. Maps to modules: `turns`, `score`,
`dice`, `health`, `objects`, `combat`, `movement`, `measure`, `sight`.

- **B1. Turn state machine.** 3-round loop (`turns.phases: "Move, Act"`,
  `rounds: 3`). Active Turn / Reactive Turn structure. Order Pool
  recalculation each turn (`data/orders.json`). *P0.*
- **B2. ARO resolution.** The Order Expenditure Sequence (declare → ARO →
  resolve → conclude) from `data/orders.json`. Burst reduced to 1 in ARO.
  *P0.*
- **B3. Combat resolution.** BS/CC/Hacking attack rolls using the `combat`
  module (`shots`, `damage`) and the `dice` tray. Normal vs Face-to-Face
  rolls, Criticals, PS/Saving Rolls, wounds from `data/combat.json` and
  `data/ammunition.json`. *P0.*
- **B4. Datasheet-driven checks.** BS attribute, rangebands, movement
  allowances (MOV), LoF, coherency — all driven by unit profile data.
  *P0.*
- **B5. State machine enforcement.** Apply/cancel states from
  `data/states.json` (Unconscious, Dead, Retreat, Stunned, etc.) via the
  `health` module and token placement. Null-state handling. *P0.*
- **B6. Scoring engine.** Objective Points and Victory Points via `score`
  and `objectives` modules. Triumph/Defeat End-Game. Tournament Points from
  `data/scoring.json`. *P0.*

### Rules engine: adopt infi-sim as the reference implementation

Phase B does **not** reconstruct the N5 rules from the rulebook text.
Instead, **infi-sim** (`docs/infi-sim-reference.md`) — an MIT-licensed,
591-test-passing N5 rules engine — is adopted as the rules-engine reference.
The approach:

1. **Port the pure-logic functions** from infi-sim's `engine.js`,
   `combat.js`, `movement.js`, `fireteams.js`, `hacking.js`, `states.js`,
   and `skills.js` into the extension's rules controller. These functions
   are coordinate- and RNG-parameterized, so they map cleanly to an
   Ironfield controller that feeds them piece positions and terrain.
2. **Adapt geometry to Ironfield's 3D engine.** infi-sim uses 2D x/y with
   explicit height (z). Ironfield provides 3D piece positions and the
   `measure`/`sight`/`terrain` modules. The ported logic consumes
   Ironfield's piece positions and terrain data; the LoF/visibility/cover
   math stays the same.
3. **Wire the authoritative data files.** The 13 `data/*.json` files feed
   the ported logic — they already encode the rules the code implements.
4. **Port the infi-sim test suite** (`tests/*.test.mjs`) as the validation
   harness so the controller is validated against the same rule cases.

This replaces reconstructing rules from text with porting validated code —
a major speedup and accuracy improvement for the critical path.


### Phase C — Table tools and widgets (P0/P1)

Widgets are constrained: `label`, `x`, `y`, `code` (maxLength 1400), 1–12
widgets, 32 instructions, 4 nested conditions. Build within these limits.

- **C1. Dice tray widget.** D20 rolling with adjustable count, hit value,
  reroll — mirroring the TTS dice pad. Uses the `dice` module
  (`sides: D20`, `count`, `hit`, `reroll`). *P0.*
- **C2. Measurement / rangeband tool.** Inch measurement using the
  `measure` module (`units: in`, `precision`). Rangeband presets. *P0.*
- **C3. LoF checking aid.** Sight + terrain module intersection. Camera
  cycling for LoF verification. *P0.*
- **C4. Movement tray.** b2b movement with `movement` module
  (`distance`, `rule: Clamp`, `once`). MovementTray token precedent. *P0.*
- **C5. Colour copier.** Faction tint copying via piece `colour` field.
  *P1.*
- **C6. Turn/order timers.** Timer widgets for Active Turn and order
  expenditure. *P1.*

### Phase D — Scenario and deployment tools (P0/P1)

- **D1. Deployment.** Snap points and deployment zones from
  `data/deployment.json`. Uses the `deployment` module
  (`axis`, `depth`, `hide`). *P0.*
- **D2. Scenario generator.** Mission selection from the 19 Resilience
  Operations + Direct Action scenarios in `data/scenarios.json`. Layout and
  objective placement. *P0.*
- **D3. Map save/load.** Save/load table layouts. NoSave tag handling for
  map pieces. *P1.*
- **D4. Premade maps.** Stage-style premade map bags. *P1.*

### Phase E — Army and model management (P0/P1)

- **E1. Army list import.** Import TXT/ROS/Army Builder JSON. Model matching
  and stand-in assignment. *P0.*
- **E2. Local model collections.** Per-loadout sculpt choices via
  `local-collections` capability. Table40 1.3.10 pattern. *P0.*
- **E3. Model sync.** Mid-game model sync for missing miniatures in private
  matches. *P1.*
- **E4. Faction decals and colour coding.** Faction tints and markings via
  `identity` (`felt`, `accent`, `markings`). *P1.*

### Phase F — Online play (P0/P1)

- **F1. Private rooms.** Room-network integration for private matches.
  Host holds full state. *P0.*
- **F2. Same-version enforcement.** Version check between players. *P1.*
- **F3. Replays.** Record and review matches via the `replay` module
  (`undo`, `branch`). *P1.*

### Phase G — Tutorials, updates, and release (P1/P2)

- **G1. Tutorial system.** In-mod tutorial using the `hub` (pages, menu,
  sidebar). *P1.*
- **G2. Rules search and update log.** Searchable rules index from the data
  files. Update log. *P1.*
- **G3. Distribution.** GitHub-release flow with matching tags. Same-version
  enforcement. *P0.*
- **G4. AI opponent.** Solo play AI. *P2.*
- **G5. Fog of war.** Hidden deployment and recon areas. *P2.*

## Execution order and dependencies

```
Phase A (assets) ──► Phase B (controller) ──► Phase C (tools)
                          │                        │
                          ▼                        ▼
                   Phase D (scenarios) ◄── Phase E (army)
                          │                        │
                          ▼                        ▼
                   Phase F (online) ──► Phase G (release)
```

- **A** must precede B (the controller needs pieces to act on).
- **B** is the critical path — everything depends on the rules engine.
- **C, D, E** can proceed in parallel once B's data interfaces are stable.
- **F** depends on B being complete (online needs the full state machine).
- **G** is last.

## Validation gates

Every phase ends with a validation gate using the authoritative validator:

```bash
.venv/bin/python tools/validate.py infinity-n5-mod/game.json
```

- Extension manifest must stay within 2–8 parts (archive-pack handles this).
- Each new data file must be valid JSON and bundled by `scripts/build.py`.
- Community-format game files (if any) validate against
  `schema/community.schema.json`.

## Data-to-engine mapping (reference)

| Data file | Feeds |
|---|---|
| `attributes.json` | Combat rolls, movement allowances, datasheet checks |
| `states.json` | Health module, token placement, null-state logic |
| `orders.json` | Turns module, ARO controller, order pool |
| `combat.json` | Combat module, dice tray, attack resolution |
| `ammunition.json` | Combat module, saving rolls, wound calculation |
| `fireteams.json` | Coherency, fireteam bonuses, ARO targeting |
| `movement.json` | Movement module, measure module |
| `factions.json` | Team assignment, colour tints, identity |
| `terrain.json` | Terrain module, sight module, anchored pieces |
| `deployment.json` | Deployment module, table layout |
| `scenarios.json` | Objectives module, score module, scenario generator |
| `scoring.json` | Score module, tournament points |
| `extras.json` | Cards module, scenario rules, battle conditions |
