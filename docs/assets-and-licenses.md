# Assets & licenses

All *art/visual* assets in this package are **original**, generated for this fan project with the
Ironfield/community build (`ironfield.community/1` schema) and saved inside the
`game.json` itself. No third-party assets are used, no official Corvus Belli assets are
used, and no TTS Workshop assets are used. (The extension bundle under `infinity-n5-mod/`
additionally embeds slimmed army-catalog *data* — see the exclusion note below.)

## Original assets in this package

| Asset | Origin | License |
| --- | --- | --- |
| Board layout (3 big buildings + 10 low cover + stand-ins) | Original — hand-placed from official N5 layout advice (broken-line 3 big blocks across the center, gaps <10", asymmetric cover count, Blue zone 4 vs Red 2). No official terrain image used. | MIT (repo) |
| Big building stand-ins (tower-north/mid/south) | Original — rigid steel box, 5.5–6.0 in diameter, heights 3.8–5.1 in (#3d4d61) | MIT (repo) |
| Low cover stand-ins (cover-1…10) | Original — rigid stone, #8a6f4d: 2× box + 2× oval centre-band (3.0 in) and 2× box + 2× oval blue zone-side (1.8 in) + 2× box red zone-side (1.8 in); box height 1.15 in, oval mounds 1.0–1.3 in | MIT (repo) |
| Model stand-in pieces (full S1–S8 coverage, blue & red) | Original — pawn/cone/gem stack (3 parts per pawn); cylinder base blue #2b3a46 / red #3a2e2a, cone #465569, gem #93dbff (blue) / #ffb08c (red); 8 blue + 8 red; diameter matches silhouette class (S1/S2 → 1.00 in / 25 mm; S3/S5/S6 → 1.57 in / 40 mm; S4/S7 → 2.17 in / 55 mm; S8 → 2.76 in / 70 mm) | MIT (repo) |
| Ghost tokens (objectives A/B, reserves, order, wound, prone, impetuous, Lt Order, Tactical, Power-Up, Camo, Stun, Retreat!) | Original — 1-part cylinder disks, 14 tokens: 2× objectives (#ffd36d, 2.0 in), 2× reserves (#3fa9e0 blue / #e0573f red, 1.3 in), 10× state tokens at 1.1 in (#9aa6b2 gray, #e06565 wound, #5fae8d prone/camo, #e0a04d impetuous, #e8e3c4 lt, #b08ad4 tactical, #7ac2e0 power, #f4e04d stun, #e05f5f retreat) | MIT (repo) |
| Hub / table-check UI | Original — text/data only (heading, menu, sidebar, page, 3 toggles + 1 size choice + 1 rounds counter) | MIT (repo) |
| Engine version pin | Original — data only (`apiVersion: 1`, `minimumVersion: 1.0.0-alpha.25`) | MIT (repo) |
| Roster / lobby / instructions / table displays / hub title | Original — text only | MIT (repo) |
| License notice / disclaimer | MIT + fan-project disclaimer | MIT (repo) |

## Excluded from the package (intentionally)

- Corvus Belli official artwork, rules text, rules PDFs, scenario text, mission text,
  token art, and terrain designations.
- The extension bundle (`infinity-n5-mod/`) embeds a slimmed copy of the army-catalog data
  (faction/unit names, profiles and weapon tables, from the official Army builder's data)
  solely so pasted official Army codes decode and import offline in the guest. Logos,
  artwork and localized strings are stripped by `scripts/build_catalogs.py` (56 catalogs,
  2 shared weapon tables). The root `game.json` community package contains no Army data —
  only the original stand-in pieces listed above.
- All TTS Workshop assets (search results informed the design — table felt, lobby,
  asymmetric cover layout — but no model, map, screenshot, save file, texture, or
  rule is redistributed).
- Icons, logos, faction names, and trademarks.

## Attribution requirements

None. Original fan work. The only external attribution is in the disclaimer (fans, not
official). See `docs/research.md` for the full source list.
