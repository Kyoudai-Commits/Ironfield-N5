# Build Prompt: Ironfield Controller Integration for Infinity N5

## Mission

Build the missing **Ironfield extension controller layer** that wires the 68
existing pure-JS rules modules in `infinity-n5-mod/src/rules/` to Ironfield's
native engine modules. The rules logic is complete and tested (1096 tests
passing). It is **not connected to the platform** — no Ironfield API calls,
no widget registration, no controller entry point exist. This work turns the
rules library into a playable mod.

## Current State

- **68 controller modules** in `infinity-n5-mod/src/rules/` — pure-JS N5
  rules logic ported from infi-sim. All take plain JS objects (`{x,y,z,states,
  hp,...}`) and return plain JS results (`{valid,reason}`, `{hits,saves}`).
- **17 data JSON files** in `infinity-n5-mod/data/` — authoritative N5.3
  rules data (attributes, orders, combat, movement, terrain, scenarios, etc.)
- **205 IGL map layouts** in `infinity-n5-mod/data/igl-maps.json`
- **86 test files** — 1096 tests passing via `node --test`
- **Build pipeline** — `scripts/build.py` bundles to 7 archive parts
- **game.json** — declares `ironfield.extension/1` with `requires: {
  isolated-view, local-collections, scoped-storage, room-network }`
- **Zero Ironfield API integration** — no `api.pieces`, `api.measure`,
  `api.sight`, `api.dice`, `api.turns`, `api.health`, `api.score`,
  `api.terrain`, `api.objects`, `api.movement` calls exist anywhere

## What Ironfield Provides

The Ironfield engine ships 28 modules. The controller must use these:

### Session Modules
- **lobby** — player names, room title, seat selection
- **network** — WebRTC multiplayer, invite/reply exchange
- **chat** — messages and table pings
- **replay** — step-through review, undo/branch
- **controls** — input handling

### Game Flow Modules
- **score** — scoreboard, round tracking, victory conditions
- **turns** — turn order, phase management (Active Turn / Reactive Turn)
- **initiative** — initiative rolls, ordering
- **dice** — dice tray, roll results, reroll
- **void** — void/fog of war areas
- **cards** — card decks, hidden hands
- **tokens** — state markers, status tokens
- **animation** — visual effects

### Table Modules
- **camera** — view management
- **environment** — table surface, lighting
- **deployment** — deployment zones
- **measure** — distance/range measurement (inches)
- **sight** — line of fire, visibility checks
- **terrain** — solid/blocks terrain pieces
- **objects** — piece management (position, team, physics)

### Miniatures Modules
- **movement** — piece movement, path validation
- **ranks** — formation/rank management
- **transports** — embark/unload piece grouping
- **health** — wound tracking, state changes
- **auras** — range rings, ability zones
- **objectives** — objective beacons, control
- **army** — army list management
- **models** — model matching, stand-ins

## Architecture

### The Controller Layer

Create a new module `src/controller/` that serves as the **single entry
point** Ironfield calls when the extension loads. This controller:

1. **Initializes** — registers with Ironfield's extension API, declares
   required modules, sets up state
2. **Reads table state** — pulls piece positions, teams, states from
   Ironfield's `objects`/`health` modules, converts to the `{x,y,z}`
   format the rules functions expect
3. **Routes actions** — receives user actions (move, attack, declare
   order, etc.), calls the appropriate rules function, writes results
   back to Ironfield
4. **Manages game flow** — turn state, order pools, ARO declarations,
   scoring — via the `turns`/`score`/`dice` modules
5. **Renders widgets** — creates sidebar/dock widgets for dice, orders,
   objectives, turn tracker, model management

### Adapter Pattern

Each rules module needs an **adapter** that:
- Converts Ironfield piece data → rules function input
- Calls the rules function
- Converts rules function output → Ironfield API calls

Example for combat:
```
Ironfield piece (objects module)
  → adapter converts to {x,y,z,states,weapon,bs,...}
  → combat.js attackSpec() validates
  → adapter converts result to Ironfield dice/health calls
  → dice module rolls, health module applies wounds
```

### State Bridge

The controller maintains a **state bridge** that maps:
- Ironfield piece IDs ↔ rules unit IDs
- Ironfield team colours ↔ rules team indices (0=blue, 1=red)
- Ironfield turn state ↔ rules turn/order-pool state
- Ironfield health/wound state ↔ rules states[] array

### Widget Layer

Create Ironfield widgets for:
- **Dice tray** — uses `dice` module, shows rolls, reroll, print to chat
- **Order pool** — shows available orders, current turn's active unit
- **Turn tracker** — uses `turns` module, shows round/turn/phase
- **Objective tracker** — uses `objectives`/`score` modules, shows OP/VP
- **Model panel** — shows unit profile, states, wounds (uses `health`)
- **Movement validator** — uses `measure`/`movement` modules, shows
  valid move range
- **LoF checker** — uses `sight` module, shows LoF lines
- **Terrain manager** — uses `terrain` module, places/removes terrain
- **Map loader** — loads IGL maps from `data/igl-maps.json`, places
  terrain via `terrain` module

## Build Order

### Phase 1: Controller Core (P0 — must have)

1. **Extension entry point** — `src/controller/index.js`
   - Registers with Ironfield extension API
   - Declares required modules
   - Initializes state bridge
   - Exposes action handlers (move, attack, order, deploy)

2. **State bridge** — `src/controller/state-bridge.js`
   - Maps Ironfield piece state ↔ rules unit state
   - Converts coordinates (Ironfield xIn/yIn → rules x/y)
   - Tracks turn state, order pools, ARO declarations
   - Handles hidden deployment / camouflaged state tracking

3. **Piece adapter** — `src/controller/piece-adapter.js`
   - Reads Ironfield `objects` module piece data
   - Converts to rules unit format
   - Writes rules unit state back to Ironfield `health`/`objects` modules

4. **Basic widget registration** — `src/controller/widgets.js`
   - Registers sidebar widgets in Ironfield's hub
   - Wire up turn tracker and order pool display

### Phase 2: Core Gameplay (P0)

5. **Turn controller** — `src/controller/turn-controller.js`
   - Uses Ironfield `turns` module for turn management
   - Manages Active Turn / Reactive Turn flow
   - Order pool calculation via `orders.js`
   - ARO declaration flow

6. **Movement controller** — `src/controller/movement-controller.js`
   - Uses Ironfield `measure`/`movement` modules
   - Validates movement paths via `movement.js`
   - Writes final positions to `objects` module

7. **Combat controller** — `src/controller/combat-controller.js`
   - Uses Ironfield `dice` module for rolls
   - Validates attacks via `combat.js`
   - Writes wounds/states to `health` module
   - Handles ARO declarations

8. **Deployment controller** — `src/controller/deployment-controller.js`
   - Uses Ironfield `deployment` module
   - Validates deployment positions via `mission.js`
   - Handles hidden deployment, infiltration, combat jump entry

### Phase 3: Maps and Terrain (P1)

9. **Map controller** — `src/controller/map-controller.js`
   - Loads IGL maps from `data/igl-maps.json`
   - Places terrain via Ironfield `terrain` module
   - Validates map layouts via `mission-maps.js`

10. **Terrain controller** — `src/controller/terrain-controller.js`
    - Uses Ironfield `terrain` module for solid/blocks pieces
    - Integrates `terrain.js`/`terrain-rules.js` for terrain effects
    - Handles visibility zones (smoke, eclipse, zero, poor, low)

### Phase 4: Tournament and Tools (P1)

11. **ITC tournament controller** — `src/controller/tournament-controller.js`
    - Uses Ironfield `score` module for scoresheet
    - Objective deck management via `cards` module
    - Tiebreak, round management via `turns` module

12. **Model management** — `src/controller/model-controller.js`
    - Uses Ironfield `models`/`army` modules
    - Stand-in assignment, model matching
    - Flip models, base-only view via `objects` module

13. **Advanced tools** — `src/controller/tools-controller.js`
    - Transports via `transports` module
    - Auras via `auras` module
    - Snap points, grid via `deployment`/`measure` modules
    - Card decks via `cards` module
    - Replays via `replay` module

### Phase 5: Online Play (P0)

14. **Room controller** — `src/controller/room-controller.js`
    - Uses Ironfield `lobby`/`network` modules
    - Host/join flow, same-version enforcement
    - Sync game state between players

15. **State sync** — `src/controller/sync.js`
    - Serializes game state for network transmission
    - Applies remote state changes
    - Handles conflict resolution

## Key Constraints

1. **Coordinate systems**: Ironfield uses `xIn`/`yIn` (top-left origin,
   inches). Rules functions use `x`/`y` (Ironfield-compatible, 0-48).
   The state bridge must handle conversion.

2. **Piece limits**: Ironfield allows 1-400 pieces on a manual table,
   max 600 parts total, max 32 parts per piece. IGL maps with 250+
   terrain pieces are within limits but must be loaded efficiently.

3. **Extension format**: Must remain `ironfield.extension/1`. The
   `game.json` manifest must list all archive parts with correct
   sha256 hashes.

4. **No UI code in rules modules**: Rules modules stay pure-logic. All
   Ironfield API calls live in `src/controller/`. This keeps the rules
   testable without Ironfield.

5. **Build validation**: After each phase, run:
   ```bash
   cd infinity-n5-mod && node --test   # all tests must pass
   python3 scripts/build.py            # build must succeed
   python3 tools/validate.py infinity-n5-mod/game.json  # must PASS
   ```

6. **Approval signature**: `game.json` has a placeholder `approval`
   field. This must be a valid signature for the extension to install.
   The current value is a base64 placeholder that needs to be
   replaced with a real signature when the extension is ready for
   distribution.

## Deliverables

- `src/controller/index.js` — extension entry point
- `src/controller/state-bridge.js` — state mapping layer
- `src/controller/piece-adapter.js` — Ironfield ↔ rules conversion
- `src/controller/widgets.js` — widget registration
- `src/controller/turn-controller.js` — turn/order management
- `src/controller/movement-controller.js` — movement validation
- `src/controller/combat-controller.js` — combat resolution
- `src/controller/deployment-controller.js` — deployment flow
- `src/controller/map-controller.js` — IGL map loading
- `src/controller/terrain-controller.js` — terrain management
- `src/controller/tournament-controller.js` — ITC tournament
- `src/controller/model-controller.js` — model management
- `src/controller/tools-controller.js` — advanced tools
- `src/controller/room-controller.js` — online play
- `src/controller/sync.js` — state synchronization
- Tests for each controller module
- Updated `game.json` with new parts list
- Updated `UPGRADED-PLAN.md` with progress

## Definition of Done

The mod is "built" when:
1. Loading the extension in Ironfield shows the Infinity N5 hub with
   menu, sidebar, and pages
2. A player can deploy units, take turns, move, attack, and score
3. Dice rolls work through the Ironfield dice module
4. Turn management works through the Ironfield turns module
5. IGL maps can be loaded and terrain placed
6. Online play works through the lobby/network modules
7. All 1096 existing tests still pass
8. Build succeeds and validator passes
