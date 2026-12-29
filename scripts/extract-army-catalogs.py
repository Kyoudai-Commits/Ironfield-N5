#!/usr/bin/env python3
"""Extract full faction catalog JSONs from InfinityDB SQLite for all armies.

Generates one catalog JSON per playable army, matching the schema of the
official Corvus Belli API army/units endpoint.
"""
import sqlite3, json, os, sys

DB = '/tmp/infinitydb/data/generated/army.db'
OUT_DIR = '/home/user/Ironfield-N5/infinity-n5-mod/src/rules/assets'

conn = sqlite3.connect(DB)
conn.row_factory = sqlite3.Row
cur = conn.cursor()

# --- Lookup maps ---
skills_map = {}
cur.execute("SELECT id, name FROM skills")
for r in cur.fetchall():
    skills_map[r['id']] = r['name']

equip_map = {}
cur.execute("SELECT id, name FROM equipment")
for r in cur.fetchall():
    equip_map[r['id']] = r['name']

weapons_map = {}
cur.execute("SELECT id, name FROM metadata_weapons")
for r in cur.fetchall():
    weapons_map[r['id']] = r['name']

extras_map = {}
cur.execute("SELECT id, name, type FROM extras")
for r in cur.fetchall():
    extras_map[r['id']] = {'name': r['name'], 'type': r['type']}

chars_map = {}
cur.execute("SELECT id, name FROM characteristics")
for r in cur.fetchall():
    chars_map[r['id']] = r['name']

troop_types_map = {}
cur.execute("SELECT id, name FROM troop_types")
for r in cur.fetchall():
    troop_types_map[r['id']] = r['name']

ammunitions_map = {}
cur.execute("SELECT id, name FROM metadata_ammunitions")
for r in cur.fetchall():
    ammunitions_map[r['id']] = r['name']

# Build weapon list (from metadata_weapons) for catalog top-level
all_weapons = []
cur.execute("SELECT * FROM metadata_weapons ORDER BY position")
for r in cur.fetchall():
    all_weapons.append({
        'id': r['id'],
        'name': r['name'],
        'type': r['type'],
        'mode': r['mode'],
        'ammunition': r['ammunition'],
        'burst': r['burst'],
        'damage': r['damage'],
        'saving': r['saving'],
        'savingNum': r['savingNum'],
        'properties': json.loads(r['properties']) if r['properties'] else [],
        'distance': json.loads(r['distance']) if r['distance'] else {},
    })

all_ammunitions = []
cur.execute("SELECT id, name FROM metadata_ammunitions ORDER BY id")
for r in cur.fetchall():
    all_ammunitions.append({'id': r['id'], 'name': r['name']})

all_types = []
cur.execute("SELECT id, name FROM troop_types ORDER BY id")
for r in cur.fetchall():
    all_types.append({'id': r['id'], 'name': r['name']})

# --- Get playable armies (exclude grouping "Non-Aligned Armies" 901 which has playable=0) ---
armies = []
cur.execute("SELECT * FROM application_armies WHERE playable = 1 ORDER BY id")
for r in cur.fetchall():
    armies.append(dict(r))

print(f"Playable armies: {len(armies)}")

# --- Get army metadata (name, version, reinforcement_id) ---
army_meta = {}
cur.execute("SELECT id, name, kind, version, reinforcement_id, source_file FROM army_lists")
for r in cur.fetchall():
    army_meta[r['id']] = dict(r)

# --- Pre-fetch all profile payloads by logical_unit_id ---
profile_by_lu = {}
cur.execute("SELECT * FROM profile_payloads")
for r in cur.fetchall():
    profile_by_lu.setdefault(r['logical_unit_id'], []).append(dict(r))

# --- Pre-fetch chars by profile_payload_id ---
chars_by_pp = {}
cur.execute("SELECT profile_payload_id, characteristic_id, position FROM profile_payload_characteristics ORDER BY position")
for r in cur.fetchall():
    chars_by_pp.setdefault(r['profile_payload_id'], []).append(r['characteristic_id'])

# --- Pre-fetch loadout payloads by id ---
loadout_by_id = {}
cur.execute("SELECT * FROM loadout_payloads")
for r in cur.fetchall():
    loadout_by_id[r['id']] = dict(r)

# --- Pre-fetch loadout skills/equip/weapons/orders by loadout_payload_id ---
loadout_skills = {}
cur.execute("SELECT loadout_payload_id, item_id, position, quantity, raw FROM loadout_payload_skills ORDER BY position")
for r in cur.fetchall():
    loadout_skills.setdefault(r['loadout_payload_id'], []).append(dict(r))

loadout_skill_extras = {}
cur.execute("SELECT loadout_payload_id, occurrence_position, extra_id, position FROM loadout_payload_skill_extras")
for r in cur.fetchall():
    loadout_skill_extras.setdefault((r['loadout_payload_id'], r['occurrence_position']), []).append(r['extra_id'])

loadout_equip = {}
cur.execute("SELECT loadout_payload_id, item_id, position, quantity, raw FROM loadout_payload_equipment ORDER BY position")
for r in cur.fetchall():
    loadout_equip.setdefault(r['loadout_payload_id'], []).append(dict(r))

loadout_weapons = {}
cur.execute("SELECT loadout_payload_id, item_id, position, quantity, raw FROM loadout_payload_weapons ORDER BY position")
for r in cur.fetchall():
    loadout_weapons.setdefault(r['loadout_payload_id'], []).append(dict(r))

loadout_weapon_extras = {}
cur.execute("SELECT loadout_payload_id, occurrence_position, extra_id, position FROM loadout_payload_weapon_extras")
for r in cur.fetchall():
    loadout_weapon_extras.setdefault((r['loadout_payload_id'], r['occurrence_position']), []).append(r['extra_id'])

loadout_orders = {}
cur.execute("SELECT loadout_payload_id, order_type, list_count, total_count, raw FROM loadout_payload_orders ORDER BY position")
for r in cur.fetchall():
    loadout_orders.setdefault(r['loadout_payload_id'], []).append(dict(r))

# --- Pre-fetch units by id ---
units_map = {}
cur.execute("SELECT * FROM units")
for r in cur.fetchall():
    units_map[r['id']] = dict(r)

# --- Get all occurrences grouped by army_id ---
occurrences_by_army = {}
cur.execute("SELECT army_id, unit_id, group_id, option_id, loadout_payload_id, points, swc FROM loadout_payload_occurrences ORDER BY army_id, unit_id, group_id, option_id")
for r in cur.fetchall():
    occurrences_by_army.setdefault(r['army_id'], []).append(dict(r))


def build_entry(army_id, occ, units_map, profile_by_lu, chars_by_pp, loadout_by_id,
                loadout_skills, loadout_skill_extras, loadout_equip, loadout_weapons,
                loadout_weapon_extras, loadout_orders,
                skills_map, equip_map, weapons_map, extras_map, chars_map, troop_types_map):
    """Build a single catalog entry from a loadout_payload_occurrence."""
    unit_id = occ['unit_id']
    group_id = occ['group_id']
    option_id = occ['option_id']
    payload_id = occ['loadout_payload_id']
    points = occ['points']
    swc = occ['swc']

    unit = units_map.get(unit_id, {})
    unit_name = unit.get('name', '')
    unit_isc = unit.get('isc', '')
    slug = unit.get('slug', '')

    # Get loadout payload
    lp = loadout_by_id.get(payload_id, {})
    lp_name = lp.get('name', '')
    minis = lp.get('minis', 1)

    # Get profile payload (stats) for this logical_unit
    profiles = profile_by_lu.get(lp.get('logical_unit_id', unit_id), [])
    # Pick the first profile (base stats)
    profile = profiles[0] if profiles else {}

    # Stats
    stats = {
        'bs': profile.get('bs', 0),
        'cc': profile.get('cc', 0),
        'ph': profile.get('ph', 0),
        'wip': profile.get('wip', 0),
        'arm': profile.get('arm', 0),
        'bts': profile.get('bts', 0),
        's': profile.get('silhouette', 0),
        'w': profile.get('vitality', 1),
        'move': [profile.get('move_1', 0), profile.get('move_2', 0)],
        'str': bool(profile.get('is_structure', 0)),
        'type': profile.get('type_id', 1),
        'ava': 1,
    }

    # Orders
    orders = []
    for o in loadout_orders.get(payload_id, []):
        orders.append({
            'type': o['order_type'],
            'list': o.get('list_count', 0),
            'total': o.get('total_count', 0),
        })

    # Skills
    skills = []
    for i, s in enumerate(loadout_skills.get(payload_id, [])):
        skill_id = s['item_id']
        skill_name = skills_map.get(skill_id, 'Unknown')
        extra_ids = loadout_skill_extras.get((payload_id, i + 1), [])
        extras = []
        for eid in extra_ids:
            if eid in extras_map:
                extras.append({'id': eid, 'name': extras_map[eid]['name'], 'type': extras_map[eid]['type']})
        skills.append({'id': skill_id, 'name': skill_name, 'extras': extras, 'q': 1})

    # Equipment
    equip = []
    for e in loadout_equip.get(payload_id, []):
        equip_id = e['item_id']
        equip_name = equip_map.get(equip_id, 'Unknown')
        extras = []
        skills.append if False else None
        equip.append({'id': equip_id, 'name': equip_name, 'extras': extras, 'q': 1})

    # Weapons
    weapons = []
    for i, w in enumerate(loadout_weapons.get(payload_id, [])):
        weapon_id = w['item_id']
        weapon_name = weapons_map.get(weapon_id, 'Unknown')
        extra_ids = loadout_weapon_extras.get((payload_id, i + 1), [])
        extras = []
        for eid in extra_ids:
            if eid in extras_map:
                extras.append({'id': eid, 'name': extras_map[eid]['name'], 'type': extras_map[eid]['type']})
        weapons.append({'id': weapon_id, 'name': weapon_name, 'extras': extras, 'q': 1})

    # Characteristics
    chars = []
    # Get chars from the first profile payload
    if profiles:
        pp_id = profiles[0]['id']
        for cid in chars_by_pp.get(pp_id, []):
            name = chars_map.get(cid)
            if name and name not in chars:
                chars.append(name)

    # Build entry
    entry = {
        'unitId': unit_id,
        'groupId': group_id,
        'optionId': option_id,
        'avaKey': f"{unit_id}:{unit_isc}",
        'slug': slug,
        'name': lp_name if lp_name else unit_name,
        'zh': None,
        'unitName': unit_name,
        'points': points,
        'swc': str(swc),
        'orders': orders,
        'minis': minis,
        'ambiguousProfiles': False,
        'stats': stats,
        'logo': f"assets/vendor/army/img/logo/units/{slug}-1-1.svg",
        'skills': skills,
        'equip': equip,
        'weapons': weapons,
        'chars': chars,
        'includes': [],
        'peripheral': [],
    }
    return entry


# --- Generate catalogs for each army ---
os.makedirs(OUT_DIR, exist_ok=True)
generated = []
# Armies already sourced from the official API (keep the richer API versions)
API_SOURCED = {201, 103}  # army-yujing.json (201), army-103.json (103)

for army in armies:
    army_id = army['id']
    meta = army_meta.get(army_id, {})
    army_name = army['name']
    role = army['role']

    # Skip armies already sourced from the official API
    if army_id in API_SOURCED:
        # Map 201 → army-yujing.json, 103 → army-103.json
        existing_files = {201: 'army-yujing.json', 103: 'army-103.json'}
        ef = os.path.join(OUT_DIR, existing_files[army_id])
        if os.path.exists(ef):
            existing = json.load(open(ef, encoding='utf-8'))
            generated.append({
                'id': army_id, 'name': army_name, 'role': role,
                'entries': len(existing.get('entries', [])),
                'units': len(set(e['unitId'] for e in existing.get('entries', []))),
                'file': existing_files[army_id], 'source': 'api'
            })
            print(f"  {army_id} {army_name} ({role}): KEPT existing API catalog ({existing_files[army_id]})")
            continue

    # Get occurrences for this army
    occs = occurrences_by_army.get(army_id, [])
    if not occs:
        print(f"  SKIP {army_id} ({army_name}): no loadouts")
        continue

    entries = []
    for occ in occs:
        entry = build_entry(
            army_id, occ, units_map, profile_by_lu, chars_by_pp, loadout_by_id,
            loadout_skills, loadout_skill_extras, loadout_equip, loadout_weapons,
            loadout_weapon_extras, loadout_orders,
            skills_map, equip_map, weapons_map, extras_map, chars_map, troop_types_map
        )
        entries.append(entry)

    # Determine reinforcement ID
    reinf_id = meta.get('reinforcement_id')

    catalog = {
        'factionId': army_id,
        'faction': army_name,
        'role': role,
        'version': meta.get('version', '7.26329.478'),
        'accessed': '2026-12-28',
        'source': f'https://api.corvusbelli.com/army/units/en/{army_id}',
        'metadataSource': 'https://api.corvusbelli.com/army/infinity/en/metadata',
        'reinforcementId': reinf_id,
        'entries': entries,
        'weapons': all_weapons,
        'ammunitions': all_ammunitions,
        'types': all_types,
    }

    # Filename: army-{id}.json
    fname = f"army-{army_id}.json"
    fpath = os.path.join(OUT_DIR, fname)
    with open(fpath, 'w', encoding='utf-8') as f:
        json.dump(catalog, f, ensure_ascii=False, separators=(',', ':'))

    entry_count = len(entries)
    unit_count = len(set(e['unitId'] for e in entries))
    print(f"  {army_id} {army_name} ({role}): {entry_count} entries, {unit_count} units → {fname}")
    generated.append({'id': army_id, 'name': army_name, 'role': role, 'entries': entry_count, 'units': unit_count, 'file': fname})

print(f"\nGenerated {len(generated)} catalogs")
total_entries = sum(g['entries'] for g in generated)
total_units = sum(g['units'] for g in generated)
print(f"Total entries: {total_entries}")
print(f"Total unit instances: {total_units}")

# Save a summary
with open(os.path.join(OUT_DIR, 'army-catalogs-summary.json'), 'w') as f:
    json.dump(generated, f, indent=2)
print("Summary saved to army-catalogs-summary.json")
