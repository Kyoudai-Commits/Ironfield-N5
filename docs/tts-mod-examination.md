# Examination — Infinity TTS saves you provided (2026-12-29)

**Scope.** Behavior-level examination of the save files in
`TabletopSimulator-Saves.zip` (and the two non-Infinity saves in
`WH40K-Examples.zip`) to understand *how the current TTS Infinity mods
handle everything*, as a design reference for the Ironfield mod.
Method: JSON structure counts (object types/nicknames/contained counts),
script inventories (function/button names only), notebook-tab topics.
**No Lua code, model/texture URLs, or assets are reproduced here**, and
nothing from these saves has been copied into the mod. Streaming counts
were used for the 190 MB IGL file instead of a full parse.

## File inventory

| Save | Identity | Size | Role in ecosystem |
| --- | --- | --- | --- |
| `TS_Save_12524.json` | *Infinity the Game* — id 2986970635, author Iskandar (continuation of Azrael / Whyrocknodie lineage) | 6.3 MB, **134 top-level objects** | **The main table mod** (examined in depth below) |
| `TS_Save_12525.json` | *Infinity the Game — Models* — id 2987737442 | 35 MB, 31 top-level objects | Separate models pack: 21 faction/sectorial model bags (labelled N5; one N4), miniature cases, faction dice, deployables/HVT bags |
| `TS_Save_12526.json` | *Infinity Global League Maps* — id 2298121968, author Perzan | 190 MB, **44 top-level objects** | Tournament map library: collection bags → per-map bags → terrain pieces |
| `TS_Save_12527.json` | *Lobo's Infinity Maps* — id 3719263238 | 1.2 MB, 177 top-level objects | Newer **scripted** map pack (catalogue UI, army-spawner loaders, auto-LoF tape measure) |
| `TS_Save_12528.json` | *Infinity N5 — 3D models by the French TTS community* — id 3809626901 | 2.8 MB, 31 objects | Faction model bags by contributor (393 contained models) |
| `TS_Save_12529.json` | *Infinity — Maps: Coupe de la poissonnerie* — id 2985092011 | 59 MB | Another map pack (identified only; not deep-parsed) |
| `TS_Save_12530.json` | *Infinity Terrain Kit* — id 3830393982 | 11.6 MB, 19 objects | 10 themed terrain bags, 473 contained pieces |
| `TS_Save_12531.json` | *3D infinity miniatures Project* — id 2087805624 (\"HAQQ models\") | 17 MB | Miniatures pack (identified only; not deep-parsed) |
| `TS_Save_12533/12534` (in `WH40K-Examples.zip`) | *LCT* (3710681747) and *ForceOrg* (3859562448) | 48 MB each | **Not Infinity** — WH40K ecosystem saves; excluded except as Table40-adjacent references |

## The main mod (`TS_Save_12524`): mostly physical, lightly scripted

Only **12 of 134 objects carry any Lua** (plus a 1.5 kB global script).
There is **no rules engine**: no unit stats, no order-pool logic, no
combat resolution, no scoring automation (the save's TTS Turns system is
disabled). Everything N5-specific is adjudicated by players using
physical tokens, templates, measuring, and physics. The scripted objects
are utilities:

| Object | Role (by its script's button/function names) |
| --- | --- |
| Die rollers (×2, blank custom tokens) | Place a die on the tray icon, ± adjusts count, roll → physics roll, watches dice settle, auto-places results, prints to chat, clear/reset, auto-clear timer |
| Map Saver 4'x4' (scripted tile) | Scripting zone: save objects inside the zone as a portable card/deck, load it back, clear map |
| Stage (custom token) | Map staging: drop a SET bag or table-art object on it to generate a premade map; stow-away/trash retrieved bags |
| Chess Clock (custom model + XML UI) | Two-clock turn timer with pause/resume/set-turn and digit display |
| Auto Player Promoter (block) | Promotes/demotes connecting TTS players (seating management) |
| Lighting saver (blank token) | Save/recall table lighting setups (buttons to save/load lighting states) |
| GRIDLOCK token, Ignore-Me / Toggle-Ignored tokens | Table utilities: grid-lock toggle; drop-on-object GUID ignore-list for the colour-copier tooling |
| Global script | Object-search/container hooks (supports the spawner/stage utilities) |

Notebook tabs shipped in the save document the manual workflows:
*Checking Line of Fire* (camera P-key cycles 3rd-person / 1st-person /
top-down for eyeballing LoF), *Die Rollers* (usage), *Tips* (enable
Semi-Lock physics; TAB for ranging; N-key push for base-to-base),
*Script-o-Tron* (a template+bag scripting ritual), *Stage & Premade
Maps* (clear table → drop SET bag on stage), *Color Copier* (hotkey
tint copy/paste), Discord links.

### Subsystem by subsystem

- **Table/mats.** One \"Terrain Table\" custom model at centre; mat
  choices as bags (Standard 48×48 ×35 variants, Small 24×32/32×48 ×36).
  Table *size* is chosen by swapping the mat bag, not by data.
- **Terrain & buildings.** Bags: Buildings (55 pieces), Scatter Terrain
  (21), Parts & Objectives (14). Pieces are custom models with external
  Steam-hosted mesh/texture URLs (Micro Art Studio-style pieces).
  Terrain semantics (cover, LoF blocking, density) live in **piece
  nicknames/descriptions**, adjudicated by players — see IGL below.
- **Premade maps.** \"Standard Table SETs\" (3 bags, 48×48) and \"Small
  Table SETs\" (4 bags) are SET bags dropped on the Stage, which spawns
  their contained pieces at saved transforms. External tournament map
  collections are **linker tiles**: objects whose descriptions carry the
  Workshop URL for that separate mod (IGL Maps, Vaulsc, Whyrocknodie,
  WIP12/Cabaray, Badlazzor's, Oneah's, Gyro88's, HeadChime's, Micro Art
  terrain, Kaldstrom). Players subscribe those mods and drop their bags
  on the same Stage. The main mod itself bundles only starter content.
- **Saving/sharing maps.** The Map Saver captures objects inside its
  scripting zone into a card ("faster than the Stage one… a card instead
  of a bag"), which can be saved/shared as a normal TTS object deck.
- **Models & armies.** The main mod deliberately contains **no army
  models** (a notecard says they moved to the Models workshop item).
  The Models pack (`12525`) is 21 bags by faction/sectorial (PanOceania,
  Yu Jing, Nomads, Ariadna, Haqqislam, Aleph, Combined Army, O-12, JSA,
  Dahshat, Druze, Ikari, Starco, White Company, Tohaa, HVTs,
  Deployables…) plus miniature cases. Each unit is a figurine whose
  **nickname is \"Unit — Loadout\"** (e.g. avatar names in the main mod's
  starter bags). No stats anywhere; army legality/points are external
  (players bring lists). The French pack (`12528`) follows the same
  pattern: per-faction bags credited to individual contributors.
- **Orders & states.** Physical tokens, two sets (one per player) at top
  level plus bag stock (1,674 contained objects recursively in the main
  save, mostly models/terrain): Regular Order, Irregular Orders,
  Lieutenant Order, Tactical Order(s), Command Token, Wounds,
  Unconscious, Prone, Stunned, Suppression Fire, Impetuous, Targeted,
  Shock Mines, Repeater, Drop Pod. Players place tokens on/near models
  and move them by hand. Private Info Cards (×2 decks) sit in player
  hands for secret/reserve information.
- **Deployment & hidden information.** No deployment logic: players
  measure 8\" (etc.) by eye/ruler. Six `FogOfWarTrigger` zones (red/blue/
  grey, transparent) cover table-edge areas and five `HandTrigger`
  zones define player hand areas — TTS fog-of-war hides objects inside
  them from the opposing player (hidden deployment / camouflage
  markers, private info). TTS Hands are enabled in the save.
- **Movement & measurement.** TTS-native: TAB ranging tape reads inches,
  models dragged (N-key slow push for base contact per the Tips tab),
  snap points on the table (9). No path/LoF computation in the main mod.
- **LoF & templates.** Manual camera work (P-key viewpoints above).
  Template weapons use physical template pieces: Small ×2 and Large
  ×2 teardrops, Circular Templates ×2, plus a \"Templates and
  Silhouettes\" bag. Silhouette = choosing the token/model of the right
  class by eye.
- **Combat & dice.** Physical `Die_20` ×2 plus a Faction Dice bag
  (47 dice), or the scripted die rollers (above) which spawn/place dice,
  wait for them to settle, and print totals to chat. Face-to-face rolls,
  saves, ARM/BTS — all read off the printed dice by players. No BS/CC
  profiles exist in the mod.
- **Scoring & missions.** Scenario Markers / Parts & Objectives bags
  (objective tokens, consoles, HVTs, panopoly, supply crates, etc.).
  Scoring is manual on paper/other tools; nothing in the save tracks
  OP/VP. An \"Infinity (N4) Rules\" bag (15 contained) is legacy content
  carried in the mod.

### The ecosystem packs

- **IGL Maps (`12526`, Perzan).** 44 top-level collection bags by season/
  event (\"IGL 25 Maps\", \"Mercenaries Season 16 2026\", \"Highlander
  32×48\", …), each nesting per-map bags of terrain pieces (tens of
  thousands of serialized piece entries file-wide; assetbundle/model/
  tile pieces with external mesh URLs). Usable semantics are carried in
  nicknames — e.g. pieces literally named for \"Blocks LoF\", \"Wall of
  infinite height\", \"Dense Forest — Low Visibility…\", \"Vaultable for
  S2+\", \"No LoF or Movement on Balconies\", \"Objective\", \"Console\",
  \"Inaccessible\" / \"Accessible\". Loading a map = dropping its bag on
  a table/stage. This is the source the previous agent claimed to have
  extracted 205 maps from (nested per-map bags plausibly number in the
  low hundreds; not verified here).
- **Lobo's Maps (`12527`) — the scripted exception.** 146 bags, most with
  their own small scripts; a global catalogue with search/category
  paging (round-based map categories); Stage + Map Saver carried over;
  \"Load Army Spawner\" buttons (blue/red) that fetch/show the army
  spawner from the models ecosystem; and a standalone **Auto-LoF tape
  measure**: pick firer and target (with silhouette-profile selection),
  it sample-scans the line (clear/blocked status labels, line/cylinder/
  marker/teardrop overlays) and restores the models' original states on
  clear. This is the only genuine LoF automation found in any save.
- **Terrain Kit (`12530`).** Ten themed bags (Building, City, Park City,
  Armory, Alcazaba, Xiguan, Scatter, Neon, Objective Rooms, Mission
  Objectives), 473 contained pieces, identical small helper scripts.
- **French community models (`12528`).** Faction bags credited per
  contributor; 393 contained models; one repeated bag script.
- **Coupe de la poissonnerie maps (`12529`)** and the **3D miniatures
  project (`12531`)**: identified, consistent with the same
  bag-of-pieces pattern; not deep-parsed in this pass.

## What the TTS ecosystem does *not* do

No order-pool computation, no ARO flow, no face-to-face resolution, no
weapon profiles or army validation, no mission scoring, no deployment
validation, no sync/state replication beyond TTS's own multiplayer.
Automation is limited to: dice settling/printing, map save/load and
staging, a chess clock, lighting presets, seating promotion — plus
Lobo's catalogue and tape measure in that pack. Everything else is
tokens, templates, measuring tape, fog-of-war zones, and agreement.

## Mapping to our Ironfield build (implications, not copies)

| TTS mechanism | Ironfield guest equivalent (our track) |
| --- | --- |
| Token bags (orders/states) | Guest token sprites + state stored via scoped-storage `store` op |
| FogOfWar / Hand triggers, Private Info Cards | Guest-side hidden zones; per-player info gated by identity/invite, never in shared `data` |
| Die rollers (settle → print) | Guest dice UI rolling in-page, results posted to room chat via `send`/session ops |
| Stage + SET bags; external map linker tiles | Guest map loader spawning terrain from the **data part** (or player-picked local files via `pick`/`read` collection ops) |
| Map Saver card | Guest save-slot export (`export`/`records` ops) — a saved layout object, TTS-card equivalent |
| Model bags by faction, nickname = unit+loadout | Local-collection models (Table40 pattern): players' own files via `pick`/`read`; package stays faction-neutral |
| Lobo catalogue + Auto-LoF tape | Guest catalogue UI over the maps index; LoF sampler over terrain data (needs terrain semantics as data — nicknames won't exist in our format, so extraction must map them to structured fields, your call) |
| Chess clock | Guest timer widget over the port (local state) |
| Manual everything else | Stays manual unless we deliberately build rules modules — the TTS mod is evidence a manual-first table is the proven play pattern |

**Boundary kept in this examination:** mechanisms, object/script roles,
and counts only. No Lua, meshes, textures, map layouts, or unit data were
copied into this repo or the mod; any future extraction (e.g. IGL
layouts) remains your explicit decision per `docs/prompt-audit.md`.

---

## Addendum 2026-12-29 — map priority + IGL extraction feasibility (verified locally)

Per project owner direction: **IGL Maps first** (most robust/highest-quality
tournament maps), then the other map packs (Lobo's, Coupe de la
poissonnerie, main-mod SETs, Terrain Kit pieces). Feasibility checked
against your local `TS_Save_12526.json` only; nothing derived was added
to the repo.

Verified structure of the IGL save (44 top-level objects):

- 33 top-level collection bags by season/event (e.g. IGL 25, Mercenaries,
  Highlander 32×48, ITS, Satellite, Archive) + hand triggers.
- Recursive totals: 531 bags (371 `SET_`-prefixed map bags; 368–391 with
  ≥40 pieces depending on mixed-bag counting), 60,286 non-bag objects,
  median ~150 pieces per SET map. The previous agent's "205 maps" claim
  presumably filtered a subset (they claimed 200× 48×48 + 5× 48×32);
  the raw save contains more (casual/WIP/20×20/archive sets included).
- **Layout encoding:** contained pieces all park at one staging transform
  (verified: a 253-piece SET bag has exactly 1 distinct contained
  position). Per-piece scale/rotation are on the pieces (114 distinct
  scales, 123 distinct rotY in the sample), and the bag's own script
  begins with one comment line per piece carrying
  `GUID-suffix, posX,posY,posZ, rotX,rotY,rotZ` (253 lines = 253 pieces
  in the sample). Extraction = join those lines to contained pieces by
  GUID, keep scale/rot from the piece, take nickname where present.
  Coordinates are TTS table units centred on the table (sample ranges
  within ±24); conversion to Ironfield corner-inches is a translate.
- **Terrain typing is the hard part:** 19,978 of 59,857 SET-map pieces
  have nicknames (the semantic labels like "Blocks LoF"); 39,879 (67%)
  are blank and identifiable only by their mesh identity. Any extractor
  must classify those by model identity locally and store only an
  inferred label (building/cover/terrain/marker…) — accuracy needs a
  sampling check, and the previous agent's type counts are unverified.
- **Size:** ~60k pieces × ~130 bytes compact JSON ≈ 8 MB (estimate);
  exceeds one 5 MiB extension data part uncompressed. Options: gzip in
  the data part (guest `DecompressionStream`), or embed the JSON in
  script parts (up to 7 × 5 MiB) with a small data-part index. Either is
  buildable; neither is done yet.

Priority order for the Ironfield map library, per owner direction and
observed content: **(1) IGL Maps** (tournament pedigree, season archive,
richest semantic annotations), **(2) Lobo's Maps** (scripted catalogue,
round categories, Auto-LoF tooling as a feature reference), **(3) Coupe
de la poissonnerie** and main-mod SETs, **(4) Terrain Kit** pieces for
scatter/objective dressing. Extraction into the repo remains subject to
the owner's explicit go-ahead on Workshop-derived layouts (see
`docs/prompt-audit.md`); this pass only proved it can be done and what
it would cost in size.
