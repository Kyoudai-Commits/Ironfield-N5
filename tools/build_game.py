#!/usr/bin/env python3
"""Generator for game.json (Ironfield N5 - Neutral Skirmish).
Original fan-made content; no official assets. Schemas read from
https://playironfield.com/schema/1/manifest.schema.json (manifest.schema.json +
object.schema.json). Pawns/ghosts use the Sky Harvest `parts` pattern; big
buildings and low cover use `rigid` geometry (docs example pattern).
"""
import json
import math

PHYS = {"mass": 1, "friction": 0.5, "bounce": 0.35, "drag": 3}

def physics(body, hull):
    return {"body": body, "hull": hull, **PHYS}

def building(pid, label, x, y, d, height, wall="#6d7681", accent="#2e86ab",
             roof_c="#2b333e", para_c="#55606e"):
    # Parts-built city block. The client camera lives top-down, so detail is
    # roof-first: two-tone slab/parapet, painted roof sign, skylight, hatch,
    # water tank, rooftop box + antenna; faces keep windows/shopfront/sign
    # for oblique views. Parts are inches here, divided by d on return.
    w = d * 0.82
    dark_c, lit_c = "#141c26", "#ffd36d"
    parts = [
        {"kind": "box", "x": 0, "y": 0.15, "z": 0, "width": w + 0.3, "height": 0.3,
         "depth": w + 0.3, "colour": "#3a4149"},
        {"kind": "box", "x": 0, "y": height / 2 + 0.15, "z": 0, "width": w, "height": height,
         "depth": w, "colour": wall},
        {"kind": "box", "x": 0, "y": height + 0.27, "z": 0, "width": w + 0.24, "height": 0.24,
         "depth": w + 0.24, "colour": roof_c},
        {"kind": "box", "x": 0, "y": height + 0.56, "z": w / 2 + 0.06, "width": w + 0.24,
         "height": 0.35, "depth": 0.12, "colour": para_c},
        {"kind": "box", "x": 0, "y": height + 0.56, "z": -w / 2 - 0.06, "width": w + 0.24,
         "height": 0.35, "depth": 0.12, "colour": para_c},
        {"kind": "box", "x": w / 2 + 0.06, "y": height + 0.56, "z": 0, "width": 0.12,
         "height": 0.35, "depth": w + 0.24, "colour": para_c},
        {"kind": "box", "x": -w / 2 - 0.06, "y": height + 0.56, "z": 0, "width": 0.12,
         "height": 0.35, "depth": w + 0.24, "colour": para_c},
        {"kind": "box", "x": 0, "y": 0.8, "z": w / 2 + 0.10, "width": 0.7, "height": 1.3,
         "depth": 0.08, "colour": "#232a33"},
        # shopfront: dark glass segments either side of the door, framed rails
        {"kind": "box", "x": -w * 0.27, "y": 0.72, "z": w / 2 + 0.05, "width": w * 0.4,
         "height": 1.05, "depth": 0.1, "colour": "#1d2733"},
        {"kind": "box", "x": w * 0.27, "y": 0.72, "z": w / 2 + 0.05, "width": w * 0.4,
         "height": 1.05, "depth": 0.1, "colour": "#27384a"},
        {"kind": "box", "x": 0, "y": 1.32, "z": w / 2 + 0.06, "width": w * 0.92,
         "height": 0.12, "depth": 0.12, "colour": "#39424e"},
        # neon sign board + bright face, above the awning
        {"kind": "box", "x": 0, "y": 1.78, "z": w / 2 + 0.09, "width": w * 0.66,
         "height": 0.42, "depth": 0.1, "colour": accent},
        # roof detail pack: painted roof sign, skylight, hatch (top-down reads)
        {"kind": "box", "x": 0, "y": height + 0.44, "z": -w * 0.12, "width": w * 0.55,
         "height": 0.1, "depth": w * 0.34, "colour": accent},
        {"kind": "gem", "x": w * 0.25, "y": height + 0.47, "z": w * 0.28, "width": 0.9,
         "height": 0.12, "depth": 0.9, "colour": "#bfe9ff"},
        {"kind": "box", "x": -w * 0.3, "y": height + 0.5, "z": w * 0.25, "width": 0.8,
         "height": 0.22, "depth": 0.8, "colour": "#39424e"},
        # rooftop water tank + cap, second vent box, side drainpipe
        {"kind": "cylinder", "x": -w * 0.28, "y": height + 1.05, "z": -w * 0.22,
         "width": 0.85, "height": 0.9, "depth": 0.85, "colour": "#6b7683"},
        {"kind": "box", "x": w * 0.22, "y": height + 0.69, "z": -w * 0.2, "width": 0.9,
         "height": 0.6, "depth": 0.9, "colour": "#454e59"},
        {"kind": "cylinder", "x": -w * 0.25, "y": height + 1.05, "z": w * 0.15, "width": 0.08,
         "height": 1.4, "depth": 0.08, "colour": "#cbd5e1"},
    ]
    for row, wy in enumerate((height * 0.38, height * 0.72)):
        for ci, cx in enumerate((-w / 4, 0, w / 4)):
            parts.append({"kind": "box", "x": cx, "y": wy + 0.15, "z": w / 2 + 0.03,
                          "width": 0.55, "height": 0.8, "depth": 0.12,
                          "colour": lit_c if (row + ci) % 2 == 0 else dark_c})
        if row == 0:
            for cx in (-w / 4, w / 4):
                parts.append({"kind": "box", "x": cx, "y": wy + 0.15, "z": -w / 2 - 0.03,
                              "width": 0.55, "height": 0.8, "depth": 0.12,
                              "colour": dark_c})
            for sx in (w / 2 + 0.03, -w / 2 - 0.03):
                for cz in (-w / 4, w / 4):
                    parts.append({"kind": "box", "x": sx, "y": wy + 0.15, "z": cz,
                                  "width": 0.12, "height": 0.8, "depth": 0.55,
                                  "colour": dark_c})
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "tower",
        "diameterIn": d, "xIn": x, "yIn": y,
        "physics": physics("anchored", "box"),
        "parts": [{**pt, "x": round(pt["x"] / d, 4), "y": round(pt["y"] / d, 4),
                   "z": round(pt["z"] / d, 4), "width": round(pt["width"] / d, 4),
                   "height": round(pt["height"] / d, 4), "depth": round(pt["depth"] / d, 4)}
                  for pt in parts],
    }

def cover(pid, label, x, y, d, shape="box", depth=None, height=1.15):
    # Low cover: original rigid geometry. "box" = square wall, "oval" = elongated
    # low mound (width x depth; rounded silhouette, not a copied mod shape).
    depth = depth or d
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "tower",
        "diameterIn": d, "xIn": x, "yIn": y,
        "physics": physics("anchored", "box"),
        "rigid": {"shape": shape, "width": d, "height": height, "depth": depth,
                  "material": "stone"},
        "colour": "#8a6f4d"
    }

def pawn(pid, label, team, x, y, diameter, gem_c):
    # Parts are unit fractions of diameterIn (client renderer multiplies by
    # diameterIn; see official example pieces). Same fractions = same
    # proportions at every silhouette class.
    base_c = "#2b3a46" if team == "blue" else "#3a2e2a"
    torso_c = "#3b82c4" if team == "blue" else "#c2543a"
    return {
        "id": pid, "label": label, "team": team, "shape": "pawn",
        "localKey": label.split(" · ")[0],
        "diameterIn": diameter, "xIn": x, "yIn": y,
        "physics": physics("dynamic", "circle"),
        "parts": [
            {"kind": "cylinder", "x": 0, "y": 0.06, "z": 0, "width": 0.92, "height": 0.12, "depth": 0.92, "colour": base_c},
            {"kind": "cylinder", "x": -0.16, "y": 0.30, "z": 0, "width": 0.20, "height": 0.44, "depth": 0.20, "colour": "#39424e"},
            {"kind": "cylinder", "x": 0.16, "y": 0.30, "z": 0, "width": 0.20, "height": 0.44, "depth": 0.20, "colour": "#39424e"},
            {"kind": "box", "x": 0, "y": 0.68, "z": 0, "width": 0.52, "height": 0.44, "depth": 0.34, "colour": torso_c},
            {"kind": "gem", "x": 0, "y": 0.74, "z": 0.19, "width": 0.22, "height": 0.20, "depth": 0.10, "colour": gem_c},
            {"kind": "sphere", "x": 0, "y": 1.02, "z": 0, "width": 0.34, "height": 0.34, "depth": 0.34, "colour": "#39424e"},
            {"kind": "box", "x": 0, "y": 1.02, "z": 0.16, "width": 0.24, "height": 0.10, "depth": 0.05, "colour": "#10151c"},
            {"kind": "sphere", "x": -0.34, "y": 0.84, "z": 0, "width": 0.24, "height": 0.24, "depth": 0.24, "colour": "#465569"},
            {"kind": "sphere", "x": 0.34, "y": 0.84, "z": 0, "width": 0.24, "height": 0.24, "depth": 0.24, "colour": "#465569"},
            {"kind": "box", "x": 0, "y": 0.68, "z": -0.25, "width": 0.34, "height": 0.40, "depth": 0.16, "colour": base_c},
            {"kind": "box", "x": 0.30, "y": 0.60, "z": 0.28, "width": 0.09, "height": 0.12, "depth": 0.62, "colour": "#22262b"},
            {"kind": "cylinder", "x": 0.18, "y": 1.32, "z": -0.10, "width": 0.05, "height": 0.42, "depth": 0.05, "colour": "#cbd5e1"},
        ],
    }
def ghost(pid, label, x, y, diameter, colour):
    # Unit fractions of diameterIn (see pawn note).
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "disc",
        "diameterIn": diameter, "xIn": x, "yIn": y,
        "physics": physics("ghost", "circle"),
        "parts": [
            {"kind": "cylinder", "x": 0, "y": round(0.07 / diameter, 4), "z": 0,
             "width": 0.9, "height": round(0.14 / diameter, 4), "depth": 0.9,
             "colour": colour},
            {"kind": "gem", "x": 0, "y": round(0.30 / diameter, 4), "z": 0,
             "width": 0.45, "height": round(0.32 / diameter, 4), "depth": 0.45,
             "colour": colour},
        ],
    }
def lamp(pid, label, x, y):
    # Unit fractions of diameterIn=0.6 (pole ~2in tall, head at ~2.35in).
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "tower",
        "diameterIn": 0.6, "xIn": x, "yIn": y,
        "physics": physics("anchored", "box"),
        "parts": [
            {"kind": "cylinder", "x": 0, "y": 1.667, "z": 0, "width": 0.2, "height": 3.333, "depth": 0.2, "colour": "#2b3a46"},
            {"kind": "gem", "x": 0, "y": 3.917, "z": 0, "width": 0.7, "height": 0.667, "depth": 0.7, "colour": "#ffd36d"},
        ],
    }
def _scenic(pid, label, x, y, diameter, parts):
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "tower",
        "diameterIn": diameter, "xIn": x, "yIn": y,
        "physics": physics("anchored", "box"),
        "parts": [{**pt, "x": round(pt["x"] / diameter, 4), "y": round(pt["y"] / diameter, 4),
                   "z": round(pt["z"] / diameter, 4), "width": round(pt["width"] / diameter, 4),
                   "height": round(pt["height"] / diameter, 4), "depth": round(pt["depth"] / diameter, 4)}
                  for pt in parts],
    }

def container(pid, label, x, y, colour):
    parts = [{"kind": "box", "x": 0, "y": 0.85, "z": 0, "width": 4.2, "height": 1.7,
              "depth": 1.8, "colour": colour}]
    for i, rx in enumerate((-1.6, -0.8, 0.0, 0.8, 1.6)):
        parts.append({"kind": "box", "x": rx, "y": 0.85, "z": 0.94, "width": 0.18,
                      "height": 1.5, "depth": 0.08, "colour": "#2c333c"})
    parts.append({"kind": "box", "x": 0, "y": 1.78, "z": 0, "width": 4.3, "height": 0.16,
                  "depth": 1.9, "colour": "#39424e"})
    return _scenic(pid, label, x, y, 4.6, parts)

def ruin(pid, label, x, y):
    parts = [
        {"kind": "box", "x": -0.7, "y": 0.8, "z": 0, "width": 2.6, "height": 1.6,
         "depth": 0.35, "colour": "#8a8378"},
        {"kind": "box", "x": 0.45, "y": 1.85, "z": 0, "width": 1.1, "height": 0.5,
         "depth": 0.35, "colour": "#7a7468"},
        {"kind": "box", "x": -1.85, "y": 0.55, "z": 0.7, "width": 0.35, "height": 1.1,
         "depth": 1.8, "colour": "#948c7e"},
    ]
    return _scenic(pid, label, x, y, 3.4, parts)

def barrier(pid, label, x, y):
    parts = [
        {"kind": "box", "x": 0, "y": 0.25, "z": 0, "width": 2.2, "height": 0.5,
         "depth": 0.9, "colour": "#9aa0a3"},
        {"kind": "box", "x": 0, "y": 0.7, "z": -0.15, "width": 2.2, "height": 0.4,
         "depth": 0.55, "colour": "#aab0b3"},
        {"kind": "box", "x": 0, "y": 0.55, "z": 0.47, "width": 2.2, "height": 0.14,
         "depth": 0.05, "colour": "#d9a441"},
    ]
    return _scenic(pid, label, x, y, 2.4, parts)

def planter(pid, label, x, y):
    parts = [
        {"kind": "box", "x": 0, "y": 0.25, "z": 0, "width": 1.5, "height": 0.5,
         "depth": 1.5, "colour": "#5c564c"},
        {"kind": "cylinder", "x": 0, "y": 1.05, "z": 0, "width": 0.22, "height": 1.2,
         "depth": 0.22, "colour": "#6b4f35"},
        {"kind": "sphere", "x": 0, "y": 2.0, "z": 0, "width": 1.5, "height": 1.3,
         "depth": 1.5, "colour": "#4f7a4a"},
        {"kind": "sphere", "x": 0.45, "y": 1.6, "z": 0.3, "width": 0.9, "height": 0.8,
         "depth": 0.9, "colour": "#5f8c57"},
    ]
    return _scenic(pid, label, x, y, 1.8, parts)

def holosign(pid, label, x, y, colour):
    parts = [
        {"kind": "cylinder", "x": -0.7, "y": 1.0, "z": 0, "width": 0.12, "height": 2.0,
         "depth": 0.12, "colour": "#2b3a46"},
        {"kind": "cylinder", "x": 0.7, "y": 1.0, "z": 0, "width": 0.12, "height": 2.0,
         "depth": 0.12, "colour": "#2b3a46"},
        {"kind": "box", "x": 0, "y": 2.1, "z": 0, "width": 2.0, "height": 0.9,
         "depth": 0.1, "colour": colour},
        {"kind": "box", "x": 0, "y": 2.1, "z": 0, "width": 1.6, "height": 0.55,
         "depth": 0.12, "colour": "#eaf6ff"},
    ]
    return _scenic(pid, label, x, y, 2.2, parts)

def bunker(pid, label, x, y):
    parts = [
        {"kind": "box", "x": 0, "y": 0.6, "z": 0, "width": 3.2, "height": 1.2,
         "depth": 2.2, "colour": "#6e7276"},
        {"kind": "box", "x": 0, "y": 1.32, "z": 0, "width": 3.4, "height": 0.24,
         "depth": 2.4, "colour": "#4a5058"},
        {"kind": "box", "x": -0.7, "y": 0.75, "z": 1.13, "width": 0.9, "height": 0.25,
         "depth": 0.06, "colour": "#141a21"},
        {"kind": "box", "x": 0.7, "y": 0.75, "z": 1.13, "width": 0.9, "height": 0.25,
         "depth": 0.06, "colour": "#141a21"},
    ]
    return _scenic(pid, label, x, y, 3.6, parts)

def crate_stack(pid, label, x, y):
    parts = [
        {"kind": "box", "x": 0, "y": 0.45, "z": 0, "width": 1.7, "height": 0.9,
         "depth": 1.7, "colour": "#9a7b4f"},
        {"kind": "box", "x": 0.15, "y": 1.3, "z": -0.1, "width": 1.3, "height": 0.8,
         "depth": 1.3, "colour": "#6d7a52"},
        {"kind": "box", "x": -0.1, "y": 1.74, "z": 0.05, "width": 1.4, "height": 0.08,
         "depth": 1.4, "colour": "#7c6540"},
    ]
    return _scenic(pid, label, x, y, 2.0, parts)

def hovercar(pid, label, x, y, colour, axis="z"):
    # Parked hover car: hull, nose, cockpit, side pods, glow thrusters,
    # tail lights, rear fin. Length along z (or x with axis="x").
    parts = [
        {"kind": "box", "x": 0, "y": 0.18, "z": 0, "width": 1.5, "height": 0.12, "depth": 3.4, "colour": "#14181e"},
        {"kind": "box", "x": 0, "y": 0.52, "z": 0, "width": 1.7, "height": 0.5, "depth": 3.6, "colour": colour},
        {"kind": "box", "x": 0, "y": 0.45, "z": 1.9, "width": 1.3, "height": 0.34, "depth": 0.7, "colour": colour},
        {"kind": "box", "x": 0, "y": 0.85, "z": 0.5, "width": 1.1, "height": 0.35, "depth": 1.3, "colour": "#16202b"},
        {"kind": "box", "x": 0, "y": 0.82, "z": 1.16, "width": 1.15, "height": 0.3, "depth": 0.08, "colour": "#bfe9ff"},
        {"kind": "box", "x": -1.0, "y": 0.5, "z": 0, "width": 0.35, "height": 0.35, "depth": 2.2, "colour": "#39424e"},
        {"kind": "box", "x": 1.0, "y": 0.5, "z": 0, "width": 0.35, "height": 0.35, "depth": 2.2, "colour": "#39424e"},
        {"kind": "box", "x": 0, "y": 0.85, "z": -1.5, "width": 0.08, "height": 0.4, "depth": 0.8, "colour": "#39424e"},
        {"kind": "gem", "x": -0.5, "y": 0.55, "z": -1.82, "width": 0.25, "height": 0.14, "depth": 0.06, "colour": "#ff5a5a"},
        {"kind": "gem", "x": 0.5, "y": 0.55, "z": -1.82, "width": 0.25, "height": 0.14, "depth": 0.06, "colour": "#ff5a5a"},
        {"kind": "gem", "x": -0.7, "y": 0.1, "z": 1.4, "width": 0.3, "height": 0.12, "depth": 0.3, "colour": "#67e8f9"},
        {"kind": "gem", "x": 0.7, "y": 0.1, "z": 1.4, "width": 0.3, "height": 0.12, "depth": 0.3, "colour": "#67e8f9"},
        {"kind": "gem", "x": -0.7, "y": 0.1, "z": -1.4, "width": 0.3, "height": 0.12, "depth": 0.3, "colour": "#67e8f9"},
        {"kind": "gem", "x": 0.7, "y": 0.1, "z": -1.4, "width": 0.3, "height": 0.12, "depth": 0.3, "colour": "#67e8f9"},
    ]
    if axis == "x":
        for pt in parts:
            pt["x"], pt["z"] = pt["z"], pt["x"]
            pt["width"], pt["depth"] = pt["depth"], pt["width"]
    return _scenic(pid, label, x, y, 5.0, parts)

def dumpster(pid, label, x, y):
    parts = [
        {"kind": "box", "x": 0, "y": 0.65, "z": 0, "width": 1.9, "height": 1.3, "depth": 1.1, "colour": "#3f5a43"},
        {"kind": "box", "x": 0, "y": 1.38, "z": 0, "width": 1.95, "height": 0.12, "depth": 1.15, "colour": "#33473a"},
        {"kind": "box", "x": -0.6, "y": 0.7, "z": 0.57, "width": 0.08, "height": 1.1, "depth": 0.04, "colour": "#2b3a2f"},
        {"kind": "box", "x": 0, "y": 0.7, "z": 0.57, "width": 0.08, "height": 1.1, "depth": 0.04, "colour": "#2b3a2f"},
        {"kind": "box", "x": 0.6, "y": 0.7, "z": 0.57, "width": 0.08, "height": 1.1, "depth": 0.04, "colour": "#2b3a2f"},
        {"kind": "box", "x": -0.7, "y": 0.08, "z": 0.3, "width": 0.22, "height": 0.16, "depth": 0.22, "colour": "#14181e"},
        {"kind": "box", "x": 0.7, "y": 0.08, "z": 0.3, "width": 0.22, "height": 0.16, "depth": 0.22, "colour": "#14181e"},
    ]
    return _scenic(pid, label, x, y, 2.2, parts)

pieces = []

# --- Big centre buildings (broken line across the middle; gaps between them) ---
pieces.append(building("block-nw", "Block NW", 12, 10, 7.5, 4.6, wall="#5b6b82", accent="#2e86ab", roof_c="#232b36", para_c="#55606e"))
pieces.append(building("block-n", "Block N", 24, 10, 7.5, 5.2, wall="#4e5f73", accent="#d9a441", roof_c="#2c3542", para_c="#5d6a7a"))
pieces.append(building("block-ne", "Block NE", 36, 10, 7.5, 4.2, wall="#71604e", accent="#2ea88a", roof_c="#33291f", para_c="#6e6252"))
pieces.append(building("block-w", "Block W", 13, 24, 7.5, 3.8, wall="#54626e", accent="#c24d8f", roof_c="#232b36", para_c="#55606e"))
pieces.append(building("block-e", "Block E", 35, 24, 7.5, 4.8, wall="#5e5468", accent="#2e86ab", roof_c="#2c3542", para_c="#5d6a7a"))
pieces.append(building("block-sw", "Block SW", 12, 38, 7.5, 4.4, wall="#6b5f4e", accent="#d9a441", roof_c="#33291f", para_c="#6e6252"))
pieces.append(building("block-s", "Block S", 24, 38, 7.5, 3.6, wall="#4c5a6e", accent="#c24d8f", roof_c="#232b36", para_c="#55606e"))
pieces.append(building("block-se", "Block SE", 36, 38, 7.5, 5.0, wall="#5b6b82", accent="#2ea88a", roof_c="#2c3542", para_c="#5d6a7a"))

# --- Low cover, centre band (fire lanes between the buildings) ---
pieces.append(cover("cover-1", "Cover 1", 16, 18, 3))
pieces.append(cover("cover-2", "Cover 2", 32, 19, 3))
pieces.append(cover("cover-3", "Cover 3", 17, 30, 3, shape="oval", depth=1.9, height=1.0))
pieces.append(cover("cover-4", "Cover 4", 31, 30, 3, shape="oval", depth=1.5, height=1.3))

# --- Low cover, blue deploy zone (more cover for the blue side) ---
pieces.append(cover("cover-5", "Zone cover B1", 6, 8, 1.8, shape="oval", depth=1.3, height=1.0))
pieces.append(cover("cover-6", "Zone cover B2", 9, 18, 1.8))
pieces.append(cover("cover-7", "Zone cover B3", 5.5, 34, 1.8, shape="oval", depth=1.3, height=1.0))
pieces.append(cover("cover-8", "Zone cover B4", 10, 41, 1.8))
# --- Low cover, red deploy zone (fewer cover pieces) ---
pieces.append(cover("cover-9", "Zone cover R1", 42, 9, 1.8))
pieces.append(cover("cover-10", "Zone cover R2", 41.5, 34, 1.8))

# --- Scenery props: lamps at the lane corners + crates between buildings ---
pieces.append(lamp("lamp-nw", "Lamp NW", 18, 17))
pieces.append(lamp("lamp-ne", "Lamp NE", 30, 17))
pieces.append(lamp("lamp-sw", "Lamp SW", 18, 31))
pieces.append(lamp("lamp-se", "Lamp SE", 30, 31))
pieces.append(cover("crate-w", "Crate W", 19, 24, 1.8, height=2.0))
pieces.append(cover("crate-e", "Crate E", 29, 24, 1.8, height=2.0))
pieces.append(cover("crate-n", "Crate N", 24, 18.5, 1.6, height=2.0))
pieces.append(cover("crate-s", "Crate S", 24, 29.5, 1.6, height=2.0))

# --- Battlefield dressing: containers, ruins, barriers, trees, signs, bunker ---
pieces.append(container("container-w", "Container W", 14, 27.5, "#a8543c"))
pieces.append(container("container-e", "Container E", 36, 16.5, "#3f7d8c"))
pieces.append(ruin("ruin-w", "Ruin W", 15.5, 37))
pieces.append(ruin("ruin-e", "Ruin E", 32.5, 10.5))
pieces.append(barrier("barrier-w", "Barrier W", 21, 20.5))
pieces.append(barrier("barrier-e", "Barrier E", 27, 27.5))
pieces.append(planter("tree-w", "Planter W", 12, 16))
pieces.append(planter("tree-e", "Planter E", 36, 32))
pieces.append(holosign("sign-nw", "Holo Sign NW", 18.5, 8, "#2e86ab"))
pieces.append(holosign("sign-se", "Holo Sign SE", 29.5, 40, "#d9a441"))
pieces.append(bunker("bunker-sw", "Bunker SW", 15, 42))
pieces.append(crate_stack("crates-sw", "Crates Plaza", 24, 24))
pieces.append(hovercar("hover-w", "Hover Car W", 18, 24, "#9aa7b4", axis="z"))
pieces.append(hovercar("hover-e", "Hover Car E", 30, 24, "#a8543c", axis="z"))
pieces.append(dumpster("dumpster-sw", "Dumpster SW", 18.6, 42.5))

# --- Pawns (model stand-ins) ---
BLUE_GEM = "#93dbff"
RED_GEM = "#ffb08c"
# blue side, S1/S2/S3/S4/S7
pieces.append(pawn("blue-s1a", "Blue 1 · S1", "blue", 5.5, 14, 1.0, BLUE_GEM))
pieces.append(pawn("blue-s1b", "Blue 2 · S2", "blue", 5.5, 22, 1.0, BLUE_GEM))
pieces.append(pawn("blue-s3", "Blue 3 · S3", "blue", 7.5, 21, 1.57, BLUE_GEM))
pieces.append(pawn("blue-s4", "Blue 4 · S4", "blue", 6, 40, 2.17, BLUE_GEM))
pieces.append(pawn("blue-s7", "Blue 5 · S7", "blue", 6.5, 28, 2.17, BLUE_GEM))
# red side
pieces.append(pawn("red-s1a", "Red 1 · S1", "red", 42.5, 14, 1.0, RED_GEM))
pieces.append(pawn("red-s1b", "Red 2 · S2", "red", 42.5, 22, 1.0, RED_GEM))
pieces.append(pawn("red-s3", "Red 3 · S3", "red", 39, 19, 1.57, RED_GEM))
pieces.append(pawn("red-s4", "Red 4 · S4", "red", 43, 40, 2.17, RED_GEM))
pieces.append(pawn("red-s7", "Red 5 · S7", "red", 41.5, 28, 2.17, RED_GEM))

# --- Fuller silhouette coverage: S5/S6 (40mm base) and S8 (70mm base) ---
pieces.append(pawn("blue-s5", "Blue 6 · S5", "blue", 4.5, 26, 1.57, BLUE_GEM))
pieces.append(pawn("blue-s6", "Blue 7 · S6", "blue", 7.5, 32, 1.57, BLUE_GEM))
pieces.append(pawn("blue-s8", "Blue 8 · S8", "blue", 3.5, 15, 2.76, BLUE_GEM))
pieces.append(pawn("red-s5", "Red 6 · S5", "red", 43.5, 26, 1.57, RED_GEM))
pieces.append(pawn("red-s6", "Red 7 · S6", "red", 40.5, 32, 1.57, RED_GEM))
pieces.append(pawn("red-s8", "Red 8 · S8", "red", 44.5, 15, 2.76, RED_GEM))

# --- Ghost tokens (bottom tray; generic mission-neutral state markers) ---
pieces.append(ghost("ghost-objective-a", "Objective A", 5, 45.5, 2.0, "#ffd36d"))
pieces.append(ghost("ghost-objective-b", "Objective B", 9.5, 45.5, 2.0, "#ffd36d"))
pieces.append(ghost("ghost-reserve-blue", "Reserve — Blue", 13, 45.5, 1.3, "#3fa9e0"))
pieces.append(ghost("ghost-reserve-red", "Reserve — Red", 16.5, 45.5, 1.3, "#e0573f"))
pieces.append(ghost("ghost-order", "Order", 19.5, 45.5, 1.1, "#9aa6b2"))
pieces.append(ghost("ghost-wound", "Wound", 22.5, 45.5, 1.1, "#e06565"))
pieces.append(ghost("ghost-prone", "Prone", 25.5, 45.5, 1.1, "#5fae8d"))
pieces.append(ghost("ghost-impetuous", "Impetuous", 28.5, 45.5, 1.1, "#e0a04d"))
pieces.append(ghost("ghost-lt", "Lt Order", 31.5, 45.5, 1.1, "#e8e3c4"))
pieces.append(ghost("ghost-tactical", "Tactical", 34.5, 45.5, 1.1, "#b08ad4"))
pieces.append(ghost("ghost-power", "Power-Up", 38, 45.5, 1.1, "#7ac2e0"))
pieces.append(ghost("ghost-camo", "Camo", 41, 45.5, 1.1, "#5fae8d"))
pieces.append(ghost("ghost-stun", "Stun", 44, 45.5, 1.1, "#f4e04d"))
pieces.append(ghost("ghost-retreat", "Retreat!", 46.5, 45.5, 1.1, "#e05f5f"))

def _clear_of(x, y, d, others):
    for o in others:
        if (x - o["xIn"]) ** 2 + (y - o["yIn"]) ** 2 < ((d + o["diameterIn"]) / 2) ** 2:
            return False
    return True

def resolve_overlaps():
    fixed_ids = None
    def is_fixed(p):
        return p["id"].startswith(("block-", "blue-", "red-", "ghost-"))
    placed = [p for p in pieces if is_fixed(p)]
    for p in pieces:
        if is_fixed(p):
            continue
        d, x0, y0 = p["diameterIn"], p["xIn"], p["yIn"]
        spot = None
        for ring_i in range(0, 25):
            ring = ring_i * 0.5
            cands = [(x0, y0)] if ring == 0 else [
                (x0 + ring * math.cos(a), y0 + ring * math.sin(a))
                for a in [i * math.pi / 8 for i in range(16)]]
            for cx, cy in cands:
                if cx < d / 2 or cx > 48 - d / 2 or cy < d / 2 or cy > 48 - d / 2:
                    continue
                if _clear_of(cx, cy, d, placed):
                    spot = (round(cx, 1), round(cy, 1))
                    break
            if spot:
                break
        if spot:
            p["xIn"], p["yIn"] = spot
        placed.append(p)

resolve_overlaps()

game = {
    "format": "ironfield.community/1",
    "id": "ironfield-n5-neutral",
    "title": "Ironfield N5 — Neutral Skirmish",
    "version": "1.4.0",
    "author": "Fan project — unaffiliated with Ironfield",
    "licence": "MIT",
    "objective": (
        "Faction- and mission-neutral Infinity N5 table. Players bring their own armies "
        "and the official mission they choose. Ghost markers pass through pieces — they are generic state markers for the table (objective A/B, reserves, orders, wound, prone, impetuous, power-up, camo, stun, retreat) — not official token art. Buildings and low cover are fixed; the blue deploy zone has more cover than the red (per official N5 layout advice). Automated: camera, lobby, turns, score, tokens, measurement, sight, deployment, object copies. Manual: initiative, orders, states, dice and all combat."
    ),
    "table": {"widthIn": 48, "depthIn": 48, "surface": "slate", "movement": "move"},
    "pieces": pieces,
    "modules": {
        "lobby": {"title": "Ironfield N5 — Neutral Skirmish", "blue": "Azure", "red": "Ember"},
        "network": {"watch": True, "stun": False},
        "chat": {"seconds": 5, "chat": True},
        "replay": {"undo": True, "branch": True},
        "controls": {"roll": "R", "end": "N", "view": "V", "ping": "P"},
        "score": {"x": 50, "y": 3, "label": "Mission score", "target": 0, "start": 0},
        "turns": {"phases": "Deploy · Tactical · Impetuous · Orders · States", "movePhase": 0, "drawPhase": 0, "rounds": 3, "enforce": False},
        "tokens": {"x": 90, "y": 90, "label": "Orders", "start": 0, "cap": 99, "cardCost": 0},
        "camera": {"top": False, "zoom": 1},
        "environment": {"grid": True, "mat": "#39445a", "intensity": 1.05},
        "deployment": {"axis": "Left / right", "depth": 8, "hide": True},
        "measure": {"units": "in", "precision": 1},
        "sight": {"pieces": False},
        "terrain": {"solid": True, "blocks": True, "tint": "#4c586a"},
        "objects": {"copies": 10},
        "army": {"budget": 300, "enforce": False},
        "models": {"match": True, "scale": 1.6}
    },
    "design": {"players": 2, "privateHands": False},
    "simulation": {"mode": "tabletop", "floor": "felt", "quality": "high"},
    "hub": {
        "heading": "Skirmish hub",
        "menu": ["play", "collection", "page-table-check", "rules"],
        "sidebar": ["measure", "score", "page-table-check", "rules", "home"],
        "pages": [
            {
                "id": "table-check",
                "title": "Table check",
                "body": "Confirm the sides, the armies and the ghost tokens before the mission goes live. Nothing is auto-enforced: rounds, orders, states and scoring advance by agreement.",
                "controls": [
                    {"kind": "toggle", "label": "Armies loaded"},
                    {"kind": "toggle", "label": "Mission chosen"},
                    {"kind": "toggle", "label": "Sides picked"},
                    {"kind": "toggle", "label": "Local models matched"},
                    {"kind": "choice", "label": "Mission size", "options": ["Beginner", "Standard", "Large"]},
                    {"kind": "counter", "label": "Rounds", "start": 1, "max": 3}
                ]
            }
        ]
    },
    "engine": {"apiVersion": 1, "minimumVersion": "1.0.0-alpha.25"},
    "identity": {
        "accent": "#5fa8c9",
        "description": "Neutral two-player Infinity N5 table. No factions, no mission. Players bring their own armies and mission. Original board and assets.",
        "players": "2 players"
    },
    "tableDisplays": [
        {"kind": "label", "title": "BLUE — deploy zone", "xIn": 6, "yIn": 2.5, "widthIn": 11},
        {"kind": "label", "title": "RED — deploy zone", "xIn": 42, "yIn": 2.5, "widthIn": 11},
        {"kind": "label", "title": "Blank mission — objectives at table", "xIn": 24, "yIn": 44.5, "widthIn": 16}
    ]
}

with open("/home/user/Ironfield-N5/game.json", "w") as fh:
    json.dump(game, fh, indent=2)

print("pieces:", len(game["pieces"]))
print("parts total:", sum(len(p.get("parts", [])) for p in game["pieces"]))
print("rigid bodies:", sum(1 for p in game["pieces"] if p.get("rigid")))
print("bytes:", len(open("/home/user/Ironfield-N5/game.json","rb").read()))
