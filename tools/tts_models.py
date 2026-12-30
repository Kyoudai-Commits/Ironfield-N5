#!/usr/bin/env python3
"""Prepare TTS (Tabletop Simulator) model files for Ironfield Local collection.

License-clean helper: it reads YOUR local TTS save JSON and YOUR local OBJ
files only. No assets are downloaded, copied into this repo, or redistributed.

Modes:
  list   --save TS_Save_12525.json [--bag Yu\\ Jing] [--csv out.csv]
           List model bags and contained miniatures (nickname, mesh-file token).
  check  <folder>
           Validate .obj files against the Ironfield client importer limits
           (plain OBJ, <=2 MB, <=12,000 vertices, <=3,000 triangles).
  stage  --save TS_Save_12525.json --objs <folder> --mapping map.json --out <folder>
           Copy chosen OBJs to slot-named files (Blue1.obj ... Red8.obj) so
           Ironfield's Local collection auto-matches them to table pieces.
           Mapping values may be a filename in --objs, a mesh token from
           `list`, or an exact miniature nickname from the save.

Notes: French-pack saves (Custom_Assetbundle) store meshes inside Unity
assetbundles; export those to OBJ first (e.g. AssetStudio), then stage.
Imported OBJ renders single-colour in Ironfield (no textures/materials).
"""
import argparse
import csv
import json
import os
import re
import shutil
import sys
from urllib.parse import urlparse

SIZE_LIMIT = 2_000_000
VERTEX_LIMIT = 12_000
TRIANGLE_LIMIT = 3_000


def clean_name(nick):
    if not nick:
        return ""
    nick = re.sub(r"\[[0-9A-Fa-f]{6}\]", "", nick)
    nick = nick.replace("[-]", "")
    return nick.strip()


def url_token(url):
    """Last path segment of a Steam/TTS asset URL (its cache-file token)."""
    if not url:
        return ""
    return urlparse(url).path.rstrip("/").split("/")[-1]


def load_models(save_path):
    """Return list of {bag, nickname, kind, token} for every contained model."""
    with open(save_path, encoding="utf-8", errors="ignore") as fh:
        data = json.load(fh)
    out = []

    def describe(obj, bag):
        cm = obj.get("CustomMesh") or {}
        bundle = obj.get("CustomAssetbundle") or {}
        if cm.get("MeshURL"):
            return "Custom_Model", url_token(cm["MeshURL"])
        if bundle.get("AssetbundleURL"):
            return "Custom_Assetbundle", url_token(bundle["AssetbundleURL"])
        return obj.get("Name") or "", ""

    def walk(obj, bag, is_bag_root=False):
        kind, token = describe(obj, bag)
        if kind in ("Custom_Model", "Custom_Assetbundle") and token and not is_bag_root:
            out.append({
                "bag": bag,
                "nickname": clean_name(obj.get("Nickname")),
                "kind": kind,
                "token": token,
            })
        for child in obj.get("ContainedObjects") or []:
            walk(child, bag)

    for top in data.get("ObjectStates") or []:
        bag = clean_name(top.get("Nickname")) or "(table)"
        if not top.get("ContainedObjects"):
            kind, token = describe(top, bag)
            if kind in ("Custom_Model", "Custom_Assetbundle") and token:
                out.append({"bag": bag, "nickname": clean_name(top.get("Nickname")),
                            "kind": kind, "token": token})
            continue
        walk(top, bag, is_bag_root=True)
    return out


def cmd_list(args):
    models = load_models(args.save)
    if args.bag:
        needle = args.bag.lower()
        models = [m for m in models if needle in m["bag"].lower()]
    if args.csv:
        with open(args.csv, "w", newline="", encoding="utf-8") as fh:
            writer = csv.writer(fh)
            writer.writerow(["bag", "nickname", "kind", "file_token"])
            for m in models:
                writer.writerow([m["bag"], m["nickname"], m["kind"], m["token"]])
        print(f"wrote {len(models)} rows to {args.csv}")
        return 0
    bags = {}
    for m in models:
        bags.setdefault(m["bag"], []).append(m)
    for bag, items in bags.items():
        kinds = {}
        for m in items:
            kinds[m["kind"]] = kinds.get(m["kind"], 0) + 1
        print(f"\n{bag} — {len(items)} models {kinds}")
        for m in items[: args.limit]:
            print(f"  {m['nickname']!r}  [{m['kind']}]  token={m['token'][:24]}…")
        if len(items) > args.limit:
            print(f"  … +{len(items) - args.limit} more (raise --limit or use --csv)")
    print(f"\ntotal: {len(models)} models in {len(bags)} bags")
    return 0


def check_obj(path):
    """Mirror client Qa() limits: returns (ok, detail)."""
    size = os.path.getsize(path)
    if size > SIZE_LIMIT:
        return False, f"{size} bytes > {SIZE_LIMIT}"
    verts = 0
    tris = 0
    with open(path, encoding="utf-8", errors="ignore") as fh:
        for line in fh:
            parts = line.split("#")[0].split()
            if not parts:
                continue
            if parts[0] == "v":
                verts += 1
                if verts > VERTEX_LIMIT:
                    return False, f">{VERTEX_LIMIT} vertices"
            elif parts[0] == "f":
                n = len(parts) - 1
                if n < 3:
                    return False, "face with <3 vertices"
                tris += n - 2
                if tris > TRIANGLE_LIMIT:
                    return False, f">{TRIANGLE_LIMIT} triangles"
    if verts == 0 or tris == 0:
        return False, "no vertices/faces"
    return True, f"{size} B, {verts} verts, {tris} tris"


def cmd_check(args):
    ok_all = True
    seen = 0
    for root, _dirs, files in os.walk(args.folder):
        for name in sorted(files):
            if not name.lower().endswith((".obj", ".obj.txt")):
                continue
            seen += 1
            path = os.path.join(root, name)
            ok, detail = check_obj(path)
            ok_all = ok_all and ok
            print(f"{'OK ' if ok else 'BAD'} {os.path.relpath(path, args.folder)} — {detail}")
    if seen == 0:
        print(f"no .obj files under {args.folder}")
        return 1
    print("all OK" if ok_all else "some files exceed Ironfield importer limits (simplify in Blender/MeshLab)")
    return 0 if ok_all else 1


def resolve_source(value, models, objs_dir):
    """Resolve a mapping value to an existing .obj path in objs_dir."""
    candidates = []
    if os.path.splitext(value)[1].lower() in (".obj", ".txt"):
        candidates.append(value)
    # exact nickname -> mesh token
    for m in models:
        if m["nickname"] == value:
            candidates.append(m["token"])
            break
    # raw token (hash) value
    candidates.append(value)
    files = {}
    for root, _dirs, names in os.walk(objs_dir):
        for name in names:
            files.setdefault(name.lower(), os.path.join(root, name))
            files.setdefault(os.path.splitext(name)[0].lower(), os.path.join(root, name))
    for cand in candidates:
        for key in (cand.lower(), os.path.splitext(cand)[0].lower(), f"{cand}.obj".lower()):
            if key in files:
                return files[key]
    return None


def cmd_stage(args):
    models = load_models(args.save) if args.save or os.path.exists(args.mapping) else []
    if args.save:
        models = load_models(args.save)
    with open(args.mapping, encoding="utf-8") as fh:
        mapping = json.load(fh)  # {"Blue1": "ZUYONG HMG...", ...}
    os.makedirs(args.out, exist_ok=True)
    failures = 0
    for slot, value in mapping.items():
        src = resolve_source(str(value), models, args.objs)
        if not src:
            print(f"MISS {slot}: not found for {value!r} under {args.objs}")
            failures += 1
            continue
        dst = os.path.join(args.out, f"{slot}.obj")
        shutil.copyfile(src, dst)
        ok, detail = check_obj(dst)
        print(f"{'OK ' if ok else 'BAD'} {slot}.obj <- {os.path.basename(src)} ({detail})")
        failures += (not ok)
    print(f"staged {len(mapping) - failures}/{len(mapping)} into {args.out}")
    print("In Ironfield: Local collection -> Choose folder -> pick this folder -> Save choices")
    return 1 if failures else 0


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_list = sub.add_parser("list", help="list models in a TTS save")
    p_list.add_argument("--save", required=True)
    p_list.add_argument("--bag", default="", help="only bags containing this text")
    p_list.add_argument("--limit", type=int, default=10)
    p_list.add_argument("--csv", default="")
    p_list.set_defaults(fn=cmd_list)

    p_check = sub.add_parser("check", help="validate OBJ files vs client limits")
    p_check.add_argument("folder")
    p_check.set_defaults(fn=cmd_check)

    p_stage = sub.add_parser("stage", help="copy OBJs to slot-named files")
    p_stage.add_argument("--save", default="", help="TTS save JSON (for nickname lookup)")
    p_stage.add_argument("--objs", required=True, help="folder containing source .obj files")
    p_stage.add_argument("--mapping", required=True, help='JSON {"Blue1": "nickname-or-file", ...}')
    p_stage.add_argument("--out", required=True)
    p_stage.set_defaults(fn=cmd_stage)

    args = parser.parse_args()
    sys.exit(args.fn(args))


if __name__ == "__main__":
    main()
