# infi-sim Reference Analysis

**Source:** https://github.com/sz8265493-cecil/infi-sim (cloned 2026-12-29)
**License:** MIT (code); official icons/army data/rules/trademarks not covered.
**Validation:** **591/591 automated tests pass** (`npm test`, Node test runner).
**Live site:** https://sz8265493-cecil.github.io/infi-sim/

## What it is

An unofficial 2D Infinity N5 tactical simulator — a browser-based rules
engine that implements the actual N5 mechanics for non-commercial rules
testing, teaching, and promotion. It runs entirely in the browser with no
backend, no runtime npm dependencies, and no build step.

## Why it matters for the Ironfield mod

The infi-sim project is a **working, tested reference implementation of the
N5 rules engine** — the exact rules my Ironfield extension controller needs
to implement (Phase B of the upgraded plan). Rather than reconstructing the
rules from the rulebook text, I now have a validated codebase that already
implements:

- Geometry, LoF, visibility, cover, and terrain
- Movement validation (paths, contact, climbing, jumping, jet propulsion)
- Combat resolution (dice, criticals, saving rolls, odds)
- Template weapons
- Fireteams (creation, coherency, level bonuses, ARO grouping, Number 2)
- Hacking (programs, devices, repeaters, firewalls)
- Army import (official army code, skills, weapons)
- Sector scoring

## Architecture

The engine is plain ES modules in `dist/` (no build step). Module map:

| Module | Lines | Implements |
|---|---|---|
| `engine.js` | 143 | Core geometry: distance, height, terrain, LoF/visibility, cover, movement validation, contact, dice resolution, criticals, saving rolls, odds, template weapons, sector scoring |
| `combat.js` | 227 | Weapon catalogue (combi, spitfire, hmg, flamethrowers, missile, cc, pistol, hacking programs), attack eligibility, attack specs, ARO validation, burst splitting |
| `movement.js` | 106 | Move/climb/jump budgets, path validation, surface support, vaulting, jet-propulsion jump waypoints |
| `fireteams.js` | 35 | Fireteam creation, coherency, level calculation, ARO grouping, Number 2 succession, sync/cancel/leave |
| `hacking.js` | 159 | Hacking programs, devices (HD/HD+/KHD/EVO), declaration validation, repeater zones, firewalls |
| `states.js` | 53 | State catalogue and state predicates (active, prone, unconscious, etc.) |
| `army-import.js` | 145 | Official army code decoding, skill/weapon parsing, unit profile construction |
| `profiles.js` | 136 | Unit profile data model |
| `skills.js` | 48 | Skill predicates (sixth sense, marker, combat instinct, etc.) |
| `volley.js` | 66 | Volley/multi-target burst resolution |
| `impetuous.js` | 62 | Impetuous phase handling |
| `deployables.js` | 38 | Deployable weapons/equipment |
| `terrain.js` | 31 | Terrain rules |
| `app.js` | 530 | UI orchestration and game flow |
| `lessons.js` | 508 | Tutorial/lesson system |
| `state-catalog.js` | 315 | State token catalogue |

## Key engine functions (from `engine.js`)

These are the authoritative rule implementations, directly portable:

- **`visibility(a,b,terrain)`** — full 3D LoF check: samples base footprints
  at multiple heights, tests ray-vs-terrain and ray-vs-model intersection,
  handles engaged contact, visibility zones (smoke, eclipse, zero, poor,
  low), and MSV. Returns `{visible, partial, ray}`.
- **`cover(a,b,terrain)`** — cover determination from visibility + terrain.
- **`attackInfo(a,b,terrain,aro)`** — computes range MOD, attack/defense
  success values, return-fire eligibility, and failure reasons.
- **`resolveDice(aDice,aSV,bDice,bSV)`** — face-to-face dice resolution
  with criticals (criticals always win; both-critical = tie).
- **`rollAttack(a,b,info,rng)`** — full attack roll: attack dice, reactive
  die, resolution, saving rolls per hit, wound counts.
- **`odds(info,a,b)`** — exact probability enumeration over the reactive
  d20, computing win/lose/tie/wound/risk.
- **`validPath(u,path,units,terrain,max)`** — movement path validation:
  checks distance, boundary, terrain collision, narrow clearance, enemy
  contact, and full-base support.
- **`movementBudget(u,stance)`** — MOV budget with prone halving.
- **`sectorOf(u)` / `sectors(units)` / `score(units)`** — sector domination
  scoring using circle-area-below for "more than half the base".
- **`templateContains(shape,p)` / `templateHits(shape,u)`** — template
  weapon area-of-effect (circle and teardrop/revolved shapes).

## How to use it for the Ironfield mod

The infi-sim engine is **reference logic, not a drop-in**. It runs in a
browser with its own 2D geometry and UI. For the Ironfield extension, the
approach is:

1. **Port the pure-logic functions** from `engine.js`, `combat.js`,
   `movement.js`, `fireteams.js`, `hacking.js`, and `states.js` into the
   extension's rules controller. These functions are coordinate- and
   RNG-parameterized — they take unit/terrain data and return results, so
   they map cleanly to an Ironfield extension controller that feeds them
   piece positions and terrain from the Ironfield engine.

2. **Replace the 2D geometry with Ironfield's 3D engine.** infi-sim uses
   2D x/y coordinates with explicit height (z). Ironfield provides 3D
   piece positions, the `measure` module (inches), the `sight` module
   (LoF), and the `terrain` module (solid/blocks). The ported logic
   adapts the coordinate inputs to Ironfield's piece positions; the
   LoF/visibility/cover math stays the same but consumes Ironfield's
   terrain and piece data.

3. **Wire the data files.** The extension's authoritative data files
   (`attributes.json`, `states.json`, `orders.json`, `combat.json`,
   `ammunition.json`, `fireteams.json`, `movement.json`) feed the ported
   logic — they already encode the rules the code implements.

4. **Keep the test suite as the validation harness.** The 591 infi-sim
   tests are rule regressions. Port them alongside the logic so the
   Ironfield controller is validated against the same rule cases.

## Limitations and caveats

- infi-sim is **2D with explicit height**, not full 3D. Some cross-layer
  and complex-terrain cases use geometric approximations (noted in its
  coverage matrix). Ironfield's 3D engine may handle these natively.
- It supports **Yu Jing and Military Orders (PanO) catalogs** specifically;
  the other 8 factions need army data added.
- It does **not** implement online play, fog of war, or AI — those are
  Ironfield-extension features (Phases F and G).
- The code comments and UI are in Chinese; the logic is language-neutral.
- Coverage is **not 100% of official rules** — the project explicitly
  documents a coverage matrix (`docs/rules/EXAMPLE_EXECUTION_MATRIX.md`)
  with known gaps. Treat it as a strong, tested starting point, not a
  complete rulebook implementation.

## Recommendation

Adopt infi-sim as the **rules-engine reference implementation** for Phase B
of the upgraded plan. Port its pure-logic functions into the Ironfield
extension controller, adapt the geometry to Ironfield's 3D engine, wire
the authoritative data files, and port its test suite as the validation
harness. This replaces reconstructing the rules from text with porting
validated code — a significant speedup and accuracy improvement.
