#!/usr/bin/env python3
"""Extract guest map rects from Lobo Portal R27 TTS map bags.

Source: https://lobo-infinity-portal.vercel.app/maps (146 bags).
Each bag JSON embeds its deployment in the bag LuaScript header:
lines ``--<guid>,x,y,z,rotX,rotY,rotZ`` (TTS units = inches, table
centred at origin). Contained-object Transforms are sometimes only
staging positions, so the Lua lines are authoritative; staged lines
at (70,100,70) and similar off-table parking are excluded.

Footprints/heights come from the real ``.obj`` vertex bounds of each
piece's CustomMesh in the LoboInfinityPortal GitHub repo (meshes are
referenced by raw.githubusercontent URLs). Only derived measurements
(positions/sizes) are written out -- no meshes or artwork are copied.

Output shape matches data/igl-maps.json (centre-based x/y in inches
on a 48x48 table, plus w/h/height/facing) so the guest can merge the
two map libraries directly.

Usage:
  python3 tools/extract_lobo_bags.py --bags /path/to/unzipped-bags \
      --repo /path/to/LoboInfinityPortal-clone \
      --index /path/to/r27-index.json \
      --out infinity-n5-mod/data/lobo-maps.json
"""
import argparse
import json
import math
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit, unquote

LUA_LINE = re.compile(
    r'--([0-9a-fA-F]{6}),([-\d.eE+]+),([-\d.eE+]+),([-\d.eE]+),'
    r'([-\d.eE+]+),([-\d.eE+]+),([-\d.eE+]+)')
GUID_IN_NAME = re.compile(r'\[([0-9a-fA-F]{6})\]')

BUILDING_WORDS = ('building', 'tower', 'warehouse', 'block', 'house', 'hall',
                  'factory', 'bunker', 'silo', 'hangar', 'market', 'quarters',
                  'habitat', 'facility', 'complex', 'spire', 'structure',
                  'workshop', 'depot', 'station', 'temple', 'dock')
COVER_WORDS = ('container', 'crate', 'barrier', 'wall', 'truck', 'cart',
               'vehicle', 'car ', 'rock', 'debris', 'generator', 'tank',
               'pump', 'radiator', 'pipe', 'equipment', 'sandbag', 'fence',
               'toolbox', 'machinery', 'stellar', 'crane')
MARKER_WORDS = ('objective', 'console', 'datapack', 'hvt', 'supply',
                'lifesign', 'beacon', 'terminal', 'uplink')
ZONE_WORDS = ('mat', 'deployment zone', 'zone plane', 'overlay')

FALLBACK = {  # kind -> (w, h, height) when the mesh cannot be resolved
    'building': (6.0, 6.0, 4.0),
    'cover': (3.0, 1.5, 2.0),
    'marker': (1.2, 1.2, 0.5),
    'terrain_zone': (24.0, 24.0, 0.1),
}


def bounds_from_lines(lines):
    """(dx, dy, dz) axis-aligned size from OBJ 'v' lines."""
    mn = [float('inf')] * 3
    mx = [float('-inf')] * 3
    seen = False
    for line in lines:
        if not line.startswith('v '):
            continue
        parts = line.split()
        if len(parts) < 4:
            continue
        seen = True
        for i in range(3):
            v = float(parts[1 + i])
            if v < mn[i]:
                mn[i] = v
            if v > mx[i]:
                mx[i] = v
    if not seen:
        return None
    return tuple(mx[i] - mn[i] for i in range(3))


def read_obj_bounds(path):
    with open(path, encoding='utf-8', errors='replace') as fh:
        return bounds_from_lines(fh)


class MeshResolver:
    """Resolve raw.githubusercontent mesh URLs to vertex bounds.

    Primary source: prior git objects in a clone of the portal repo
    (each URL pins ``/<owner>/<repo>/<sha>/<relpath>``), so meshes are
    measured at exactly the pinned revision the bag references.
    Fallback: files present in the working tree of the clone.
    """

    def __init__(self, repo_root):
        self.repo = Path(repo_root) if repo_root else None
        self.cache = {}
        self.rev_cache = {}
        self.by_basename = None  # lazy index: basename -> [paths]

    def _basename_index(self):
        if self.by_basename is None:
            self.by_basename = {}
            if self.repo and self.repo.is_dir():
                for p in self.repo.rglob('*.obj'):
                    self.by_basename.setdefault(p.name, []).append(p)
        return self.by_basename

    def _rev_tree(self, sha):
        """path -> blob-sha map for one pinned revision (cached)."""
        if sha not in self.rev_cache:
            tree = {}
            if self.repo:
                out = subprocess.run(
                    ['git', '-C', str(self.repo), 'ls-tree', '-r',
                     '--full-tree', sha],
                    capture_output=True, text=True, timeout=120)
                if out.returncode == 0:
                    for line in out.stdout.splitlines():
                        meta, _, path = line.partition('\t')
                        parts = meta.split()
                        if len(parts) >= 3:
                            tree[path] = parts[2]
            self.rev_cache[sha] = tree
        return self.rev_cache[sha]

    def _git_bounds(self, sha, rel):
        blob = self._rev_tree(sha).get(rel)
        if not blob:
            return None
        out = subprocess.run(['git', '-C', str(self.repo), 'cat-file',
                              '-p', blob], capture_output=True, timeout=60)
        if out.returncode != 0:
            return None
        text = out.stdout.decode('utf-8', errors='replace')
        return bounds_from_lines(text.splitlines())

    def resolve(self, url):
        """Return (dx, dy, dz) native mesh size or None."""
        if not url or not self.repo:
            return None
        if url in self.cache:
            return self.cache[url]
        result = None
        parsed = urlsplit(url)
        segs = [unquote(s) for s in parsed.path.split('/') if s]
        # raw.githubusercontent.com/<owner>/<repo>/<sha>/<rel...>
        if len(segs) > 3 and parsed.hostname == 'raw.githubusercontent.com':
            sha, rel = segs[2], '/'.join(segs[3:])
            result = self._git_bounds(sha, rel)
        candidates = []
        rel = '/'.join(segs[3:]) if len(segs) > 3 else ''
        if rel:
            candidates.append(self.repo / rel)
            candidates.append(self.repo / 'lobo-infinity-portal' / 'public' / rel)
        base = segs[-1] if segs else ''
        if base:
            candidates.extend(self._basename_index().get(base, [])[:2])
        for cand in candidates:
            if cand.is_file():
                try:
                    result = read_obj_bounds(cand)
                except OSError:
                    result = None
                if result:
                    break
        self.cache[url] = result
        return result


def classify(nickname, mesh_url, w, h, height):
    text = (nickname + ' ' + (mesh_url or '').rsplit('/', 1)[-1]).lower()
    name = (nickname or '').lower()
    if max(w, h) >= 20 or any(x in name for x in ZONE_WORDS):
        return 'terrain_zone'
    if any(x in text for x in BUILDING_WORDS) and height >= 2.0:
        return 'building'
    if any(x in text for x in MARKER_WORDS) and height < 2.5:
        return 'marker'
    if any(x in text for x in COVER_WORDS):
        return 'cover'
    if height >= 3.0:
        return 'building'
    if height >= 0.8:
        return 'cover'
    if height > 0.05:
        return 'marker'
    return 'cover'


def parse_bag(path):
    doc = json.loads(Path(path).read_text(encoding='utf-8'))
    bags = []
    for obj in doc.get('ObjectStates') or []:
        if obj.get('ContainedObjects'):
            bags.append(obj)
    return bags


def lua_placements(bag):
    out = {}
    for line in (bag.get('LuaScript') or '').splitlines():
        m = LUA_LINE.match(line.strip())
        if m:
            vals = tuple(float(m.group(i)) for i in range(2, 8))
            out[m.group(1).lower()] = vals  # x,y,z,rx,ry,rz
    return out


def deployed(x, z):
    return abs(x) <= 26 and abs(z) <= 26


def extract_bag(path, resolver, index_names):
    bags = parse_bag(path)
    if not bags:
        return None
    m = GUID_IN_NAME.search(Path(path).stem)
    file_guid = m.group(1).lower() if m else None
    stats = {'staged': 0, 'unresolvedMesh': 0, 'fallbackSize': 0}
    terrain = []
    bag_name = ''
    bag_guid = file_guid or ''
    for bag in bags:
        bag_name = (bag.get('Nickname') or '').strip()
        if not bag_guid:
            bag_guid = str(bag.get('GUID') or '').lower()
        placements = lua_placements(bag)
        for c in bag.get('ContainedObjects') or []:
            guid = str(c.get('GUID') or '').lower()
            t = c.get('Transform') or {}
            if guid in placements:
                x, y, z, _rx, ry, _rz = placements[guid]
            else:
                x = float(t.get('posX', 999))
                y = float(t.get('posY', 0))
                z = float(t.get('posZ', 999))
                ry = float(t.get('rotY', 0))
            if not deployed(x, z):
                stats['staged'] += 1
                continue
            nickname = (c.get('Nickname') or '').strip()
            mesh_url = ((c.get('CustomMesh') or {}).get('MeshURL') or '')
            sx = abs(float(t.get('scaleX', 1) or 1))
            sy = abs(float(t.get('scaleY', 1) or 1))
            sz = abs(float(t.get('scaleZ', 1) or 1))
            bounds = resolver.resolve(mesh_url)
            if bounds:
                dx, dy, dz = bounds[0] * sx, bounds[1] * sy, bounds[2] * sz
                rad = math.radians(ry)
                cosr, sinr = abs(math.cos(rad)), abs(math.sin(rad))
                w = dx * cosr + dz * sinr
                h = dx * sinr + dz * cosr
                height = dy
            else:
                stats['unresolvedMesh'] += 1
                kind_guess = classify(nickname, mesh_url, 6, 6, 0)
                w, h, height = FALLBACK.get(kind_guess, FALLBACK['cover'])
                stats['fallbackSize'] += 1
            w = max(0.05, round(w, 2))
            h = max(0.01, round(h, 2))
            height = max(0.01, round(height, 2))
            kind = classify(nickname, mesh_url, w, h, height)
            terrain.append({
                'id': guid or f'p{len(terrain)}',
                'kind': kind,
                'x': round(x + 24, 2),
                'y': round(z + 24, 2),
                'w': w,
                'h': h,
                'height': height,
                'facing': round(ry % 360),
                'label': nickname[:60],
            })
    if not terrain:
        return None
    guid = bag_guid or 'unknown'
    display = index_names.get(guid) or bag_name
    display = re.sub(r'^ITS18\s+', '', display)
    display = re.sub(r'^SET[_ ]+', '', display).strip()
    terrain.sort(key=lambda e: (e['kind'], e['x'], e['y']))
    return {
        'id': f'lobo_{guid}',
        'guid': guid,
        'name': display or bag_name or guid,
        'source': 'Lobo Portal R27 map bags',
        'category': 'Lobo Portal',
        'tableWidth': 48,
        'tableHeight': 48,
        'terrainCount': len(terrain),
        'terrain': terrain,
        '_stats': stats,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--bags', required=True, help='dir with unzipped bag JSONs')
    ap.add_argument('--repo', default='', help='LoboInfinityPortal clone root (mesh bounds)')
    ap.add_argument('--index', default='', help='r27-index.json (guid -> display name)')
    ap.add_argument('--out', required=True)
    args = ap.parse_args()

    index_names = {}
    if args.index and Path(args.index).is_file():
        for entry in json.loads(Path(args.index).read_text(encoding='utf-8')):
            if entry.get('guid') and entry.get('name'):
                index_names[entry['guid'].lower()] = entry['name']

    resolver = MeshResolver(args.repo or None)
    files = sorted(Path(args.bags).glob('*.json'))
    maps = []
    skipped = []
    tot_staged = tot_unres = tot_fb = tot_entries = 0
    for f in files:
        try:
            m = extract_bag(f, resolver, index_names)
        except Exception as exc:  # keep going; report at the end
            skipped.append(f'{f.name}: {exc}')
            continue
        if not m:
            skipped.append(f'{f.name}: no deployed terrain')
            continue
        st = m.pop('_stats')
        tot_staged += st['staged']
        tot_unres += st['unresolvedMesh']
        tot_fb += st['fallbackSize']
        tot_entries += len(m['terrain'])
        maps.append(m)
    maps.sort(key=lambda m: m['name'])
    payload = {
        '_note': ('Layout rects derived from Lobo Portal R27 map bags '
                  '(https://lobo-infinity-portal.vercel.app/maps) and '
                  'mesh vertex bounds from the LoboInfinityPortal repo. '
                  'Measurements only (positions/sizes); no meshes, '
                  'textures or artwork copied. Centre-based x/y in '
                  'inches on a 48x48 table, matching igl-maps.json.'),
        'source': 'Lobo Portal R27 (lobo-infinity-portal.vercel.app/maps)',
        'total_maps': len(maps),
        'maps': maps,
    }
    Path(args.out).write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
    print(f'maps: {len(maps)} | terrain entries: {tot_entries} | '
          f'staged excluded: {tot_staged} | unresolved meshes: {tot_unres} '
          f'(fallback sizes: {tot_fb}) | skipped bags: {len(skipped)}')
    for line in skipped[:10]:
        print('  skipped:', line)
    return 0


if __name__ == '__main__':
    sys.exit(main())
