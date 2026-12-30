#!/usr/bin/env python3
"""Build the slim army-catalog bundle shipped inside the data part.

Source catalogs are the official Corvus Belli Army API profile databases
already bundled in this repo under src/rules/assets/army-{id}.json
(extracted from the InfinityDB community database, which normalizes the
same official data; see scripts/extract-army-catalogs.py). The guest
cannot fetch those files at runtime, so scripts/build.py embeds this
slimmed bundle in the data part and the guest registers the needed
faction catalog with the rules engine (army-catalog.loadCatalog) when a
player pastes an official army code from infinityuniverse.com.

Slimming vs. the source catalogs (~14 MB raw for 56 armies):
  * per-entry official logo paths / unitName / zh display names dropped
    (no official artwork is shipped; the English profile name is kept);
  * each catalog's weapon table is stored once in a shared pool
    (the 56 tables differ only trivially) and referenced by index.

Output: build/army-catalogs.json
  {format, weaponTables: [...], catalogs: {factionId: {...catalog,
   weaponsTable: <index>}}}  (no per-catalog `weapons` field)
"""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "src" / "rules" / "assets"
OUT_DIR = ROOT / "build"
OUT_FILE = OUT_DIR / "army-catalogs.json"

ENTRY_FIELDS = [
    "unitId", "groupId", "optionId", "avaKey", "slug", "name", "points",
    "swc", "orders", "minis", "ambiguousProfiles", "stats", "skills",
    "equip", "weapons", "chars", "includes", "peripheral",
]
TOP_FIELDS = ["factionId", "faction", "role", "version", "reinforcementId", "types", "ammunitions"]


def slim_entry(e):
    return {k: e.get(k) for k in ENTRY_FIELDS}


def main():
    weapon_tables = []
    table_index = {}
    catalogs = {}
    for path in sorted(ASSETS.glob("army-*.json")):
        if path.name in ("army-catalogs-summary.json", "army-loadouts.json"):
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        fid = data["factionId"]
        digest = hashlib.sha256(
            json.dumps(data["weapons"], sort_keys=True, ensure_ascii=False).encode()
        ).hexdigest()
        if digest not in table_index:
            table_index[digest] = len(weapon_tables)
            weapon_tables.append(data["weapons"])
        cat = {k: data.get(k) for k in TOP_FIELDS}
        cat["entries"] = [slim_entry(e) for e in data["entries"]]
        if data.get("auxiliaryEntries"):
            cat["auxiliaryEntries"] = [slim_entry(e) for e in data["auxiliaryEntries"]]
        cat["weaponsTable"] = table_index[digest]
        catalogs[str(fid)] = cat

    payload = {
        "format": "ironfield-n5-army-catalogs/1",
        "source": "Official Corvus Belli Army API catalogs bundled in src/rules/assets (InfinityDB extraction); slimmed by scripts/build_catalogs.py",
        "weaponTables": weapon_tables,
        "catalogs": catalogs,
    }
    OUT_DIR.mkdir(exist_ok=True)
    raw = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    OUT_FILE.write_bytes(raw)
    entries = sum(len(c["entries"]) for c in catalogs.values())
    print(f"army catalogs: {len(catalogs)} armies, {entries} entries, "
          f"{len(weapon_tables)} shared weapon table(s) -> {OUT_FILE} ({len(raw)} bytes)")


if __name__ == "__main__":
    main()
