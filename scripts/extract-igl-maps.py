#!/usr/bin/env python3
"""
Extract Infinity Global League (IGL) map layouts from TS_Save_12526.json
(Infinity Global League Maps by Perzan, v20.0.8).

Each map bag contains:
  - A LuaScript with terrain piece placements: --GUID,x,y,z,rotX,rotY,rotZ
  - ContainedObjects with piece definitions (Custom_Model, Custom_Tile, etc.)
     containing Transform (scaleX/scaleY), Nickname, and mesh URLs

The converter:
  1. Walks all top-level Custom_Model_Bag category bags
  2. For each map bag, parses the LuaScript terrain placements
  3. Matches each placement GUID to its ContainedObject for type/scale info
  4. Converts TTS centered coordinates to Ironfield corner-based coordinates
  5. Infers terrain piece types (building, cover, terrain-feature, marker)
  6. Outputs a structured JSON file consumable by the mission-maps controller

TTS coordinate system:
  - Positions are in inches (Z range 48 = 48-inch table)
  - Origin is centered: x in [-24, 24], z in [-24, 24] for a 48x48 table
  - Y is height above ground
  - Rotations are in degrees (rotY is the primary facing rotation)

Ironfield coordinate system:
  - Origin is at the table corner (0, 0)
  - x increases right, y increases up the table
  - Table is tableWidth x tableHeight
"""

import json
import sys
import os
import re
from collections import defaultdict

def parse_lua_terrain(lua_script):
    """Parse LuaScript comment lines into terrain placements.

    Format: --GUID,x,y,z,rotX,rotY,rotZ
    Returns list of {guid, x, y, z, rotX, rotY, rotZ}
    """
    placements = []
    for line in lua_script.strip().split('\n'):
        line = line.strip()
        if not line.startswith('--'):
            continue
        parts = line[2:].split(',')
        if len(parts) < 7:
            continue
        try:
            guid = parts[0]
            x = float(parts[1])
            y = float(parts[2])
            z = float(parts[3])
            rot_x = float(parts[4])
            rot_y = float(parts[5])
            rot_z = float(parts[6])
            placements.append({
                'guid': guid,
                'x': x,
                'y': y,
                'z': z,
                'rotX': rot_x,
                'rotY': rot_y,
                'rotZ': rot_z,
            })
        except (ValueError, IndexError):
            continue
    return placements


def infer_terrain_type(obj, scale_x, scale_y):
    """Infer the Ironfield terrain type from a TTS object.

    Rules:
    - Custom_Tile with large scaleX (>10) = table mat/surface (skip)
    - Custom_Model with scaleY > 1.5 = building (vertical structure)
    - Custom_Model with scaleY <= 0.5 = terrain feature / ground decal
    - Custom_Model with scaleY between 0.5 and 1.5 = cover
    - Custom_Assetbundle = cover or terrain piece (depends on scale)
    - Objects with 'Jungle', 'Desert', 'Mountain', 'Aquatic', 'Zero-G' in nickname
      = terrain zone markers
    """
    name = obj.get('Name', '')
    nick = obj.get('Nickname', '').lower()

    # Skip table mats and UI elements
    if name == 'Custom_Tile' and scale_x > 10:
        return 'surface'
    if name == 'Custom_Tile':
        return 'marker'
    if 'notecard' in name.lower():
        return 'skip'

    # Terrain zone markers
    for zone in ['jungle', 'desert', 'mountain', 'aquatic', 'zero-g',
                 'zero_g', 'terrain', 'flooded', 'snow', 'ice']:
        if zone in nick:
            return 'terrain_zone'

    if name == 'Custom_Model':
        if scale_y > 1.5:
            return 'building'
        elif scale_y <= 0.5:
            return 'terrain_feature'
        else:
            return 'cover'

    if name == 'Custom_Assetbundle':
        if scale_y > 1.5:
            return 'building'
        elif scale_y <= 0.5:
            return 'terrain_feature'
        else:
            return 'cover'

    return 'cover'


def tts_to_ironfield_coords(x, z, table_width, table_height):
    """Convert TTS centered coordinates to Ironfield corner-based coordinates.

    TTS: origin at center, x in [-w/2, w/2], z in [-h/2, h/2]
    Ironfield: origin at corner, x in [0, w], y in [0, h]
    """
    # TTS z is depth (north-south), Ironfield y is depth
    ix = x + table_width / 2
    iy = z + table_height / 2
    return ix, iy


def normalize_rotation(rot_y):
    """Normalize TTS rotation to Ironfield facing (0-360, 0 = +x direction)."""
    # TTS rotY: 0 = facing +x, 90 = facing +z, etc.
    # Ironfield facing: 0 = +x, 90 = +y, etc.
    # The mapping is direct for rotY
    rot = rot_y % 360
    if rot < 0:
        rot += 360
    return round(rot, 1)


def extract_maps_from_save(save_path):
    """Extract all maps from a TTS save file."""
    print(f'Loading {save_path}...')
    with open(save_path, 'r', encoding='utf-8') as f:
        save = json.load(f)

    objs = save.get('ObjectStates', [])
    print(f'  {len(objs)} top-level objects')

    top_bags = [o for o in objs if o.get('Name') == 'Custom_Model_Bag']
    print(f'  {len(top_bags)} category bags')

    all_maps = []
    for cat_bag in top_bags:
        cat_name = cat_bag.get('Nickname', 'unknown')
        contained = cat_bag.get('ContainedObjects', [])

        # Get map bags (Bag type) and nested Custom_Model_Bag
        map_bags = [o for o in contained if o.get('Name') == 'Bag']
        nested_bags = [o for o in contained if o.get('Name') == 'Custom_Model_Bag']

        for map_bag in map_bags + nested_bags:
            nickname = map_bag.get('Nickname', 'unknown')
            # Clean up nickname (remove color tags)
            clean_name = re.sub(r'\[([0-9A-Fa-f]{6})\]([^[]*)\[-\]', r'\2', nickname)
            clean_name = re.sub(r'\[([0-9A-Fa-f]{6})\]', '', clean_name).strip()

            # Parse terrain placements from LuaScript
            lua = map_bag.get('LuaScript', '')
            placements = parse_lua_terrain(lua)
            if not placements:
                continue

            # Get contained objects for type/scale lookup
            contained_objs = {o.get('GUID'): o for o in map_bag.get('ContainedObjects', [])}

            # Determine table size from coordinate range
            xs = [p['x'] for p in placements]
            zs = [p['z'] for p in placements]
            table_width = max(xs) - min(xs)
            table_height = max(zs) - min(zs)

            # Round to nearest reasonable table size
            if table_width > 40:
                table_width = 48
            elif table_width > 30:
                table_width = 32
            else:
                table_width = 24

            if table_height > 40:
                table_height = 48
            elif table_height > 30:
                table_height = 32
            else:
                table_height = 24

            # Convert placements to Ironfield coordinates
            terrain_pieces = []
            for p in placements:
                obj = contained_objs.get(p['guid'], {})
                scale_x = obj.get('Transform', {}).get('scaleX', 1.0)
                scale_y = obj.get('Transform', {}).get('scaleY', 1.0)
                terrain_type = infer_terrain_type(obj, scale_x, scale_y)

                if terrain_type == 'skip' or terrain_type == 'surface':
                    continue

                ix, iy = tts_to_ironfield_coords(p['x'], p['z'], table_width, table_height)

                # Estimate piece dimensions from scale
                # TTS scaleX is roughly the piece width in inches
                piece_w = min(scale_x, 12)  # cap at 12 inches
                piece_h = min(scale_y, 12)

                piece = {
                    'id': p['guid'],
                    'kind': terrain_type,
                    'x': round(ix, 2),
                    'y': round(iy, 2),
                    'w': round(piece_w, 2),
                    'h': round(piece_h, 2),
                    'height': round(p['y'], 2),  # Y in TTS is height above ground
                    'facing': normalize_rotation(p['rotY']),
                }
                terrain_pieces.append(piece)

            if not terrain_pieces:
                continue

            map_guid = map_bag.get('GUID', 'unknown')
            # Ensure unique IDs — append a counter for duplicate GUIDs
            map_id = 'igl_' + map_guid
            map_counter = 1
            existing_ids = {m['id'] for m in all_maps}
            while map_id in existing_ids:
                map_counter += 1
                map_id = f'igl_{map_guid}_{map_counter}'

            all_maps.append({
                'id': map_id,
                'guid': map_bag.get('GUID'),
                'name': clean_name[:60],
                'source': 'IGL Maps (TS_Save_12526)',
                'category': cat_name,
                'tableWidth': table_width,
                'tableHeight': table_height,
                'terrainCount': len(terrain_pieces),
                'terrain': terrain_pieces,
            })

            print(f'  [{cat_name}] {clean_name[:50]} — {len(terrain_pieces)} pieces ({table_width}x{table_height})')

    return all_maps


def main():
    save_path = sys.argv[1] if len(sys.argv) > 1 else '/tmp/tts/saves/TS_Save_12526.json'
    output_path = sys.argv[2] if len(sys.argv) > 2 else \
        '/home/user/Ironfield-N5/infinity-n5-mod/data/igl-maps.json'

    maps = extract_maps_from_save(save_path)

    output = {
        '_note': 'Infinity Global League (IGL) map layouts extracted from TS_Save_12526.json (Infinity Global League Maps by Perzan, v20.0.8). Coordinates converted from TTS centered-inch space to Ironfield corner-based inch space. Terrain types inferred from TTS object scale and nickname.',
        'source': 'TabletopSimulator-Saves.zip → TS_Save_12526.json (Infinity Global League Maps by Perzan)',
        'total_maps': len(maps),
        'maps': maps,
    }

    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(output, f, indent=2, ensure_ascii=False)

    print(f'\nExtracted {len(maps)} maps to {output_path}')

    # Summary by category
    by_cat = defaultdict(int)
    for m in maps:
        by_cat[m['category']] += 1
    print('\nMaps by category:')
    for cat, count in sorted(by_cat.items(), key=lambda x: -x[1]):
        print(f'  {cat}: {count}')


if __name__ == '__main__':
    main()
