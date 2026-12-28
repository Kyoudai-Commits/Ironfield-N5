# AGENTS.md — Ironfield N5 fan-project rules

This repo is an original, fan-made Ironfield package for Infinity N5. The package
must never carry Corvus Belli or TTS Workshop content. Follow the hierarchy below.

## Source hierarchy (in order of authority)

1. **Official Corvus Belli N5 rules** — `infinity-rules-n5-en-v5.2.pdf` (v5.2, 2026) and the N5.3 blog announcement (2026-09-01) — **read only, never copied**. No N4 / CodeOne / Workshop-mod rules.
2. **Official Ironfield docs + schema** — `https://playironfield.com/docs.html` and
   `https://playironfield.com/schema/1/` — the only source of truth for the package format.
3. **Official Ironfield reference files** — `table-harvest.json` (pieces pattern), `beacon-patrol.json` (hub), physics examples in docs — **read only, never redistributed**.
4. **Secondary user resources** (infinitythewiki.com, scenario previews, community blogs) — leads only; never used as authoritative or copied.
5. **TTS Workshop items** — research leads only (never downloaded, extracted, reused, or linked to). Not for reuse.

## Package rules (hard)

- **No copied rule text.** Link to the official PDF. Short original labels only (e.g. "Orders", "Prone") are fine and allowed.
- **No official assets.** No Corvus Belli logos, official miniature art, token art, rules PDFs, Army profiles or scenario text. No TTS Workshop models, maps, save-files, textures or screenshots.
- **No faction marks.** Players bring their own armies and their official mission; the package is faction-neutral.
- **Schema-first.** Every field in `game.json` must satisfy `manifest.schema.json` and `object.schema.json` as read on 2026-12-28. Do not invent fields.
- **Original assets only.** Every piece, colour, label and layout is original. Any third-party asset would require an explicit license entry in `docs/assets-and-licenses.md` — none is included here.
- **Manual where it varies.** Only Ironfield's documented automation is used (camera, lobby, replay, score, tokens, measurement, object copies, deployment). Everything N5-rules-specific stays manual and is marked as such.

## Status tracking

- Keep `docs/test-report.md` honest: paste real commands, real outcomes, and what was NOT tested.
- Do not claim a successful in-browser import until it has actually been run.
