# Ironfield N5 — Neutral Skirmish (fan project)

**Status:** playtest-ready reference package, statically validated. Not an official
Corvus Belli product. Not a full N5 rules engine.

This is an original, faction-neutral, mission-neutral two-player table for
**Infinity N5** on the [Ironfield](https://playironfield.com/) virtual tabletop
platform. Players bring their own armies, their own stand-ins, and the official
mission they choose. The board is an original sci-fi urban layout — 3 big buildings
in a broken line across the centre, 10 low-cover pieces, a full set of
silhouette-class stand-ins (S1–S8 per side), and a ghost-token tray. No Corvus Belli art, rules text, mission text,
or TTS Workshop assets are included.

## What's inside

| File / folder | What it is |
| --- | --- |
| `game.json` | The Ironfield package — canonical `ironfield.community/1` format (validated against the official manifest + object schema; see `docs/test-report.md`). |
| `tools/build_game.py` | Generator that produced `game.json` (edit + re-run to change the board). |
| `tools/validate.py` | Static validator that enforces every schema constraint (enums, ranges, patterns, required fields, caps). Fails hard on any violation. |
| `tools/preview.py` | Renders `docs/preview.svg` — a static, original SVG of the layout. |
| `docs/preview.svg` | Static layout preview (original; drawn from piece data). |
| Hub (in `game.json`) | Home screen: "Table check" page with toggles (Armies loaded / Mission chosen / Sides picked), a Mission-size choice (Beginner / Standard / Large) and a Rounds counter. |
| `docs/rules-coverage.md` | N5 feature → Ironfield implementation → automated vs manual → status. |
| `docs/research.md` | Full source log: Ironfield schema, official N5 rules, TTS Workshop leads. |
| `docs/assets-and-licenses.md` | Original asset inventory + licenses. Excludes official/Workshop material. |
| `docs/test-report.md` | Honest test status: what ran, what could not run, what is still pending. |
| `AGENTS.md` | Editorial / agent rules for this repo (source hierarchy, no copied assets, no official rules text). |

## Exact Ironfield target

- **Platform:** Ironfield virtual tabletop — `ironfield.community/1` manifest (the canonical exported package format).
- **Engine:** 1.0.0-alpha.25 (from official `capabilities.json`).
- **Manifest budget:** 262,144 bytes · 100 pieces · 600 parts · max sideIn 240.
- **This package:** 63 pieces · 361 parts · 14 rigid bodies · hub home screen · ~108 KB manifest — comfortably inside budget.

## Installation

1. In Ironfield (alpha.25 or later): **My Games → Create a game → Import game.json**.
2. Select `game.json` from this repo.
3. **Save** the package, then **Playtest**.

## Starting a match

1. Seat two players (Blue / Azure and Red / Ember) in the lobby.
2. Both players bring their own S1–S8 silhouette-class stand-ins (or the original
   pawn pieces shipped here) and the official mission they choose.
3. The 3 big buildings and the 10 low-cover pieces are fixed — deploy pieces in the
   deploy zones (blue left / red right, 8-inch depth).
4. Use the lobby screens, score tracker, turn tracker and token tray as your play
   aids. `turns.enforce=false` — rounds are advanced by agreement.
5. Ghost tokens (objectives, reserves, orders, wounds, prone, impetuous, Lt Order,
   Tactical) pass through pieces — leave them on the tray until you need them.

## Import your own models (Local collection)

Like Table40, models are supplied by you on your own PC — they are not
downloaded with the game. This table enables Ironfield's built-in **Model
library**, so:

1. Import the current root `game.json` (v1.2.0) as usual.
2. Open the game hub → **Local collection** (or Manage game → Local collection).
3. **Choose folder** or **Add files**, then match each miniature and press
   **Save choices**. Matched sculpts replace the pawn stand-ins on your device
   only — nothing is uploaded or added to `game.json`.

Accepted files: plain-text **OBJ** (`.obj` / `.obj.txt`), Ironfield
`.object.json` objects, and `.txt` / `.md` / `.json` reference sheets
(TTS-style JSON saves can also supply object names and mesh aliases).
Shortcut: the troop keys are **Blue 1–Blue 8** and **Red 1–Red 8**, so naming a
file e.g. `Blue 1.obj` auto-matches it; anything else can be picked manually
from each row's dropdown. Buildings, cover and tokens are listed too — leave
them on "Game model" unless you have sculpts for them.

Limits (client-enforced): OBJ geometry only (`v`/`f` lines — no textures or
materials; single-colour shading), ≤2 MB per file, ≤3,000 triangles, ≤12 MB
of selected models in total. STL files must be converted to OBJ first (e.g.
Blender/MeshLab). Models are auto-fitted to the piece's base size. Choices are
saved per exact game file, so if the table is updated you re-match once.
Only use/share model files you have the rights to.

### Using TTS models

Tabletop Simulator mods store miniatures two ways (audited in the saves in
this repo): the *Infinity the Game — Models* pack (Workshop 2987737442) uses
plain custom-model OBJ meshes, while the French community pack (3809626901)
uses Unity assetbundles. Either way:

1. Subscribe/load the mod once in TTS so the files download to your PC
   (search for `.obj` under `Documents\My Games\Tabletop Simulator\Mods\Workshop`
   and `Steam\steamapps\workshop\content\286884\<mod-id>`).
2. Assetbundle packs: export the meshes to OBJ first (AssetStudio, free) —
   keep the export filenames.
3. Pick your 16 and rename/stage them to `Blue1.obj` … `Red8.obj` with the
   helper in this repo (no assets included, works on your local files only):

   ```
   python3 tools/tts_models.py list --save TS_Save_12525.json --bag "Yu Jing"
   python3 tools/tts_models.py stage --save TS_Save_12525.json --objs <your-obj-folder> --mapping map.json --out staged-models
   python3 tools/tts_models.py check staged-models
   ```

   `map.json` looks like `{"Blue1": "<nickname or filename>", …}`. If a file
   exceeds 3,000 triangles, simplify it (Blender Decimate) until `check` passes.
4. In Ironfield: **Local collection → Choose folder** → your staged folder →
   **Save choices**. Models render single-colour (OBJ textures don't transfer
   in this importer). Unofficial models stay on your PC — don't redistribute them.

## Native vs manually adjudicated

**Automated by Ironfield (in-game):** camera/view, lobby seats, replay/undo, score
counter, token counter, turn tracker, terrain collision, measurement, object copies,
deployment ghosts. **Manual (by players / at the table):** initiative, orders, state
tokens, dice, combat, all mission scoring and rulings. See `docs/rules-coverage.md`.

## Adjusting for other missions

The table is the official Standard 48×48 reference. To adapt it:

- **Beginner (24×32)** — edit `table.widthIn`/`depthIn` to 24×32, trim pieces, and
  move the pawn stand-ins into the deploy zone (or add objectives for a 150-pt game).
- **Raid / Intermediate (32×48)** — set `table.widthIn`/`depthIn` to 32×48, move the
  buildings and cover toward the centre band.
- **Large (48×48, 400 pts)** — current default; increase the stand-in count and add a
  couple more low-cover pieces.

Every piece lives in `game.json → pieces[]`; edit `tools/build_game.py` and re-run
`python3 tools/build_game.py` to keep the file regenerable.

- No official N5 rules text, mission, Army profiles, or token art.
- No faction names, Corvus Belli logos, or official miniatures.
- No TTS Workshop assets or downloads.
- No full N5 automation — this is a dependable play-aid table, not a rules engine.

## License & disclaimer

Original content by this fan project is MIT-licensed. This is a **fan project** —
not affiliated with or endorsed by Ironfield (Corvus Belli) or Game Foundry. All
official trademarks, rules, and assets belong to their owners. See `LICENSE` inside
the package and `docs/assets-and-licenses.md`.
