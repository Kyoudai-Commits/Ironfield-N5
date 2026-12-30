#!/usr/bin/env python3
"""Generator for game.json (Ironfield N5 - Neutral Skirmish).
Original fan-made content; no official assets. Schemas read from
https://playironfield.com/schema/1/manifest.schema.json (manifest.schema.json +
object.schema.json). Pawns/ghosts use the Sky Harvest `parts` pattern; big
buildings and low cover use `rigid` geometry (docs example pattern).
"""
import json

PHYS = {"mass": 1, "friction": 0.5, "bounce": 0.35, "drag": 3}

def physics(body, hull):
    return {"body": body, "hull": hull, **PHYS}

def building(pid, label, x, y, d, height, material="steel"):
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "tower",
        "diameterIn": d, "xIn": x, "yIn": y,
        "physics": physics("anchored", "box"),
        "rigid": {"shape": "box", "width": d * 0.82, "height": height, "depth": d * 0.82,
                  "material": material},
        "colour": "#3d4d61"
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
    # Sky Harvest parts pattern (cone + gem), scaled to silhouette class
    s = diameter / 1.6
    cone_colour = "#465569"
    base_c = "#2b3a46" if team == "blue" else "#3a2e2a"
    return {
        "id": pid, "label": label, "team": team, "shape": "pawn",
        "localKey": label.split(" · ")[0],
        "diameterIn": diameter, "xIn": x, "yIn": y,
        "physics": physics("dynamic", "circle"),
        "parts": [
            {"kind": "cylinder", "x": 0, "y": 0.075 * s, "z": 0,
             "width": 0.92 * diameter, "height": 0.15 * s, "depth": 0.92 * diameter,
             "colour": base_c},
            {"kind": "cone", "x": 0, "y": 0.36 * s, "z": 0,
             "width": 0.66 * diameter, "height": 0.72 * s, "depth": 0.66 * diameter,
             "colour": cone_colour},
            {"kind": "gem", "x": 0, "y": 0.78 * s, "z": 0,
             "width": 0.40 * diameter, "height": 0.52 * s, "depth": 0.40 * diameter,
             "colour": gem_c},
            {"kind": "sphere", "x": -0.34 * diameter, "y": 0.55 * s, "z": 0,
             "width": 0.24 * diameter, "height": 0.24 * s, "depth": 0.24 * diameter,
             "colour": cone_colour},
            {"kind": "sphere", "x": 0.34 * diameter, "y": 0.55 * s, "z": 0,
             "width": 0.24 * diameter, "height": 0.24 * s, "depth": 0.24 * diameter,
             "colour": cone_colour},
            {"kind": "box", "x": 0, "y": 0.45 * s, "z": -0.30 * diameter,
             "width": 0.36 * diameter, "height": 0.42 * s, "depth": 0.18 * diameter,
             "colour": base_c},
            {"kind": "cylinder", "x": 0.16 * diameter, "y": 1.18 * s, "z": -0.10 * diameter,
             "width": 0.05 * diameter, "height": 0.36 * s, "depth": 0.05 * diameter,
             "colour": "#cbd5e1"},
        ],
    }

def ghost(pid, label, x, y, diameter, colour):
    r = diameter * 0.9
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "disc",
        "diameterIn": diameter, "xIn": x, "yIn": y,
        "physics": physics("ghost", "circle"),
        "parts": [
            {"kind": "cylinder", "x": 0, "y": 0.07, "z": 0,
             "width": r, "height": 0.14, "depth": r,
             "colour": colour},
            {"kind": "gem", "x": 0, "y": 0.30, "z": 0,
             "width": 0.45 * diameter, "height": 0.32, "depth": 0.45 * diameter,
             "colour": colour},
        ],
    }

def lamp(pid, label, x, y):
    return {
        "id": pid, "label": label, "team": "neutral", "shape": "tower",
        "diameterIn": 0.6, "xIn": x, "yIn": y,
        "physics": physics("anchored", "box"),
        "parts": [
            {"kind": "cylinder", "x": 0, "y": 1.1, "z": 0,
             "width": 0.12, "height": 2.2, "depth": 0.12, "colour": "#2b3a46"},
            {"kind": "gem", "x": 0, "y": 2.45, "z": 0,
             "width": 0.42, "height": 0.4, "depth": 0.42, "colour": "#ffd36d"},
        ],
    }

pieces = []

# --- Big centre buildings (broken line across the middle; gaps between them) ---
pieces.append(building("tower-north", "Tower North", 24, 13, 5.5, 4.4))
pieces.append(building("tower-mid", "Tower Mid", 24, 24, 6, 5.1))
pieces.append(building("tower-south", "Tower South", 24, 35, 5.5, 3.8))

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
pieces.append(lamp("lamp-nw", "Lamp NW", 20.5, 10.5))
pieces.append(lamp("lamp-ne", "Lamp NE", 27.5, 10.5))
pieces.append(lamp("lamp-sw", "Lamp SW", 20.5, 37.5))
pieces.append(lamp("lamp-se", "Lamp SE", 27.5, 37.5))
pieces.append(cover("crate-w", "Crate W", 19, 24, 1.8, height=2.0))
pieces.append(cover("crate-e", "Crate E", 29, 24, 1.8, height=2.0))
pieces.append(cover("crate-n", "Crate N", 24, 18.5, 1.6, height=2.0))
pieces.append(cover("crate-s", "Crate S", 24, 29.5, 1.6, height=2.0))

# --- Pawns (model stand-ins) ---
BLUE_GEM = "#93dbff"
RED_GEM = "#ffb08c"
# blue side, S1/S2/S3/S4/S7
pieces.append(pawn("blue-s1a", "Blue 1 · S1", "blue", 5.5, 14, 1.0, BLUE_GEM))
pieces.append(pawn("blue-s1b", "Blue 2 · S2", "blue", 5.5, 22, 1.0, BLUE_GEM))
pieces.append(pawn("blue-s3", "Blue 3 · S3", "blue", 7.5, 21, 1.57, BLUE_GEM))
pieces.append(pawn("blue-s4", "Blue 4 · S4", "blue", 6, 40, 2.17, BLUE_GEM))
pieces.append(pawn("blue-s7", "Blue 5 · S7", "blue", 10, 26, 2.17, BLUE_GEM))
# red side
pieces.append(pawn("red-s1a", "Red 1 · S1", "red", 42.5, 14, 1.0, RED_GEM))
pieces.append(pawn("red-s1b", "Red 2 · S2", "red", 42.5, 22, 1.0, RED_GEM))
pieces.append(pawn("red-s3", "Red 3 · S3", "red", 39, 19, 1.57, RED_GEM))
pieces.append(pawn("red-s4", "Red 4 · S4", "red", 43, 40, 2.17, RED_GEM))
pieces.append(pawn("red-s7", "Red 5 · S7", "red", 38, 26, 2.17, RED_GEM))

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

game = {
    "format": "ironfield.community/1",
    "id": "ironfield-n5-neutral",
    "title": "Ironfield N5 — Neutral Skirmish",
    "version": "1.1.0",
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
        "environment": {"grid": True, "mat": "#46536a", "intensity": 1.4},
        "deployment": {"axis": "Left / right", "depth": 8, "hide": True},
        "measure": {"units": "in", "precision": 1},
        "sight": {"pieces": False},
        "terrain": {"solid": True, "blocks": True, "tint": "#5e6b7a"},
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
