#!/usr/bin/env python3
"""Render a static SVG preview of the N5 board from game.json (original, text-only,
drawn from the piece data — not official art)."""
import json, math, sys

with open("game.json") as fh:
    g = json.load(fh)
tw = g["table"]["widthIn"]; td = g["table"]["depthIn"]
scale = 12  # px per inch
W = tw * scale + 40; H = td * scale + 70

def esc(s): return s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;")

blue_fill = "#42301c"; red_fill = "#3c2118"
parts = []
for p in g["pieces"]:
    x = 20 + p["xIn"] * scale; y = 20 + p["yIn"] * scale
    d = p["diameterIn"] * scale
    r = d / 2
    shape = p.get("shape")
    team = p.get("team", "neutral")
    if shape == "tower":
        if team == "neutral":
            rigid = p.get("rigid", {})
            material = rigid.get("material", "steel")
            colour = p.get("colour", "#3d4d61")
            h = rigid.get("height", 4) if rigid else 4
            if rigid.get("shape") == "oval":
                # elongated low cover mound (no roof — low cover, not a building)
                parts.append(f'<ellipse cx="{x}" cy="{y}" rx="{d/2}" ry="{d * 0.42}" fill="{colour}" stroke="#222" stroke-width="1"/>')
            elif material == "stone":
                # low cover wall — no roof cap
                parts.append(f'<rect x="{x-r}" y="{y - 0.55 * h * scale}" width="{d}" height="{0.62 * h * scale}" rx="3" fill="{colour}" stroke="#222" stroke-width="1"/>')
            else:
                roof_h = min(0.4 * scale, 30)
                parts.append(f'''<rect x="{x-r}" y="{y - 0.62 * h * scale}" width="{d}" height="{0.72 * h * scale}" rx="2" fill="{colour}" stroke="#222" stroke-width="1"/>''')
                parts.append(f'''<rect x="{x-r+2}" y="{y - 0.62 * h * scale - roof_h}" width="{d-4}" height="{roof_h}" rx="2" fill="#2e3a49" stroke="#222" stroke-width="1"/>''')
                parts.append(f'''<rect x="{x-r}" y="{y - 0.06*scale}" width="{d}" height="{0.18*scale}" rx="2" fill="#1f2733"/>''')
        parts.append(f'<text x="{x}" y="{y+2}" text-anchor="middle" font-size="9" fill="#e8e3c4" font-family="monospace">{esc(p["label"])}</text>')
    elif shape == "pawn":
        gem = "#93dbff" if team == "blue" else "#ffb08c"
        parts.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{"#2b3a46" if team=="blue" else "#3a2e2a"}" stroke="{"#93dbff" if team=="blue" else "#ffb08c"}" stroke-width="1.2"/>')
        parts.append(f'<circle cx="{x}" cy="{y - r*0.5}" r="{max(2.5, r*0.5)}" fill="{gem}" stroke="#222" stroke-width="0.8"/>')
        parts.append(f'<text x="{x}" y="{y+r+12}" text-anchor="middle" font-size="8" fill="#cfd8e0" font-family="monospace">{esc(p["label"])}</text>')
    else:  # disc/ghost
        colour = "#9aa6b2"
        for part in p.get("parts", []):
            if part["kind"] == "cylinder":
                colour = part["colour"]
        parts.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{colour}" opacity="0.75" stroke="#e8e3c4" stroke-width="1" stroke-dasharray="4 2"/>')
        parts.append(f'<text x="{x}" y="{y+2}" text-anchor="middle" font-size="8" fill="#111" font-family="monospace">{esc(p["label"])}</text>')

# deploy zones + centre marker (drawn BEFORE pieces so pieces sit on top)
parts.insert(0, f'<text x="20" y="14" font-size="11" fill="#e8e3c4" font-family="monospace">BLUE</text>')
parts.insert(1, f'<text x="{20+36*scale+6}" y="14" font-size="11" fill="#e8e3c4" font-family="monospace">RED</text>')
parts.insert(2, f'<rect x="20" y="20" width="{12*scale}" height="{td*scale}" fill="{blue_fill}" opacity="0.35"/>')
parts.insert(3, f'<rect x="{20+36*scale}" y="20" width="{12*scale}" height="{td*scale}" fill="{red_fill}" opacity="0.35"/>')
parts.insert(4, f'<rect x="{20+24*scale-0.6}" y="20" width="1.2" height="{td*scale}" fill="#8a7f6a" stroke="none"/>')
parts.insert(5, f'<text x="{20 + 24*scale}" y="{20 + td*scale + 16}" text-anchor="middle" font-size="9" fill="#9aa6b2" font-family="monospace">centre line</text>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect x="0" y="0" width="{W}" height="{H}" fill="#232a33"/>
<rect x="20" y="20" width="{tw*scale}" height="{td*scale}" fill="#39424f" stroke="#5e6b7a" stroke-width="2"/>
{''.join(parts)}
<text x="20" y="{H-8}" font-size="10" fill="#9aa6b2" font-family="monospace">{esc("Ironfield N5 — Neutral Skirmish · 48 × 48 in · official layout advice (broken line, gaps <10 in, asymmetric zones). Original fan project — not an official Corvus Belli asset.")}</text>
</svg>'''

with open("docs/preview.svg", "w") as fh:
    fh.write(svg)
print("preview written:", "docs/preview.svg")
