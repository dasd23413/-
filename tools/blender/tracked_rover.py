"""Tracked snow rover (履带雪地车) — Blender 4.2 scripted modeling → public/models/vehicles/tracked_rover.glb

Run:
  D:\\tools\\blender\\blender-4.2.3-windows-x64\\blender.exe -b --factory-startup -P tools/blender/tracked_rover.py

Blender space: front = -Y (→ three.js +Z), up = +Z (→ three.js +Y), metres.
Spinning nodes (read by Rig): sprocket_fl/fr/rl/rr (r=0.34), roller_l1..l4 / roller_r1..l4 (r=0.22), blade, blade_wings, beacon, winch_drum.
"""
import bpy, math, os, sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from lib_modeling import (mat, loft, loft_rings, revolve_x, box, cyl, arch, join, empty, export_glb, reset_scene, ball, torus_x)

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'vehicles', 'tracked_rover.glb')

reset_scene()

M_body = mat('paint_body', (0.16, 0.42, 0.30), rough=0.36, metal=0.25)
M_accent = mat('paint_accent', (0.92, 0.55, 0.10), rough=0.34, metal=0.45)
M_dark = mat('dark', (0.055, 0.07, 0.10), rough=0.55, metal=0.7)
M_chrome = mat('chrome', (0.82, 0.86, 0.90), rough=0.18, metal=0.95)
M_glass = mat('glass', (0.58, 0.78, 0.95), rough=0.08, metal=0.4, alpha=0.62)
M_tire = mat('tire', (0.03, 0.035, 0.04), rough=0.92, metal=0.04)
M_rim = mat('rim', (0.72, 0.75, 0.79), rough=0.3, metal=0.9)
M_blade = mat('blade', (0.95, 0.62, 0.07), rough=0.38, metal=0.6)
M_lamp = mat('lamp', (1.0, 0.97, 0.86), rough=0.2, emit=(1.0, 0.94, 0.78), emit_strength=3.0)
M_tail = mat('tail', (1.0, 0.18, 0.14), rough=0.3, emit=(0.95, 0.15, 0.12), emit_strength=2.2)
M_amber = mat('amber', (1.0, 0.62, 0.10), rough=0.3, emit=(1.0, 0.55, 0.08), emit_strength=3.0)
M_snow = mat('snow', (0.93, 0.96, 1.0), rough=0.92, metal=0.0)
M_chain = mat('chain', (0.55, 0.60, 0.66), rough=0.4, metal=0.85)
M_beacon = mat('beacon', (0.25, 0.72, 1.0), rough=0.25, metal=0.1, emit=(0.2, 0.7, 1.0), emit_strength=4.0)

root = empty('tracked_rover', (0, 0, 0), size=0.4)

parts = []
# armored lower hull (lofted) + sloped nose plate
parts.append(loft('hull', [
    {'y': -1.95, 'hw': 0.80, 'zb': 0.74, 'zt': 1.22, 'n': 3.2},
    {'y': -1.55, 'hw': 0.95, 'zb': 0.70, 'zt': 1.42, 'n': 3.6},
    {'y': -0.20, 'hw': 0.98, 'zb': 0.68, 'zt': 1.44, 'n': 4.0},
    {'y': 1.20, 'hw': 0.97, 'zb': 0.70, 'zt': 1.40, 'n': 3.8},
    {'y': 1.92, 'hw': 0.86, 'zb': 0.76, 'zt': 1.28, 'n': 3.4},
], M_body))
# crew cabin with sloped panoramic glass
parts.append(loft('cabin', [
    {'y': -1.66, 'hw': 0.82, 'zb': 1.36, 'zt': 1.92, 'n': 3.6},
    {'y': -1.30, 'hw': 0.90, 'zb': 1.36, 'zt': 2.24, 'n': 4.0},
    {'y': -0.20, 'hw': 0.92, 'zb': 1.36, 'zt': 2.30, 'n': 4.2},
    {'y': 0.62, 'hw': 0.90, 'zb': 1.36, 'zt': 2.24, 'n': 4.0},
], M_body))
# passenger pod at rear
parts.append(loft('pod', [
    {'y': 0.66, 'hw': 0.90, 'zb': 1.30, 'zt': 2.14, 'n': 4.0},
    {'y': 1.40, 'hw': 0.91, 'zb': 1.30, 'zt': 2.18, 'n': 4.0},
    {'y': 2.04, 'hw': 0.84, 'zb': 1.32, 'zt': 2.02, 'n': 3.6},
], M_accent))

# roof rack + LED bar + cargo tubes
parts.append(box('rack', (1.62, 1.60, 0.10), (0, -0.42, 2.31), M_dark, bevel=0.04))
parts.append(box('led_bar', (1.28, 0.13, 0.13), (0, -1.24, 2.34), M_lamp, bevel=0.04))
for rx in (-0.42, 0.0, 0.42):
    parts.append(cyl('cargo_tube', 0.11, 1.25, (rx, -0.10, 2.46), M_accent, seg=12, rot=(math.pi / 2, 0, 0)))
parts.append(box('roof_snow', (1.50, 1.40, 0.07), (0, -0.42, 2.39), M_snow, bevel=0.03))

# windshield + side windows + pod window
parts.append(box('windshield', (1.50, 0.055, 0.66), (0, -1.58, 1.86), M_glass, bevel=0.02, rot=(0.42, 0, 0)))
for sx in (-0.905, 0.905):
    parts.append(box('side_window', (0.05, 1.24, 0.46), (sx, -0.52, 1.88), M_glass, bevel=0.02))
parts.append(box('pod_window', (1.16, 0.05, 0.36), (0, 2.06, 1.78), M_glass, bevel=0.02))

# bumpers / headlights / tail
parts.append(box('bumper_f', (1.92, 0.20, 0.22), (0, -2.10, 0.86), M_dark, bevel=0.06))
for sx in (-0.64, 0.64):
    parts.append(box('headlight', (0.28, 0.08, 0.16), (sx, -2.02, 1.18), M_lamp, bevel=0.04))
parts.append(box('tail', (0.64, 0.08, 0.16), (0, 2.06, 1.20), M_tail, bevel=0.04))
parts.append(box('bumper_r', (1.84, 0.16, 0.18), (0, 2.08, 0.86), M_dark, bevel=0.05))
# mirrors + handles
for sx in (-1, 1):
    parts.append(box('mirror_head', (0.08, 0.18, 0.28), (sx * 1.14, -1.42, 1.96), M_dark, bevel=0.04))
# roof beacon base + antenna
parts.append(cyl('beacon_base', 0.155, 0.09, (0, -0.46, 2.32), M_dark, seg=16))
parts.append(cyl('antenna', 0.012, 0.8, (-0.70, 0.30, 2.66), M_dark, seg=6))

body = join('body', parts)
body.parent = root

# ----------------------------------------------------------------------------- tracks: belt + skirt + grousers (static), sprockets & road wheels are separate spinning nodes
def build_track(side, sx):
    tp = []
    # belt (superellipse loft along Y to get a rounded track profile)
    tp.append(loft('belt', [
        {'y': -1.98, 'hw': 0.30, 'zb': 0.06, 'zt': 0.70, 'n': 3.0, 'x': sx * 1.16},
        {'y': -1.50, 'hw': 0.34, 'zb': 0.04, 'zt': 0.94, 'n': 3.2, 'x': sx * 1.16},
        {'y': 0.0, 'hw': 0.34, 'zb': 0.04, 'zt': 0.96, 'n': 3.4, 'x': sx * 1.16},
        {'y': 1.50, 'hw': 0.34, 'zb': 0.04, 'zt': 0.94, 'n': 3.2, 'x': sx * 1.16},
        {'y': 1.98, 'hw': 0.30, 'zb': 0.06, 'zt': 0.70, 'n': 3.0, 'x': sx * 1.16},
    ], M_tire, seg=14))
    # side skirt (painted body color) over the top run of the track
    tp.append(box('skirt', (0.60, 4.00, 0.10), (sx * 1.16, 0, 1.00), M_body, bevel=0.04))
    # grousers along the bottom run
    for i in range(7):
        tp.append(box('grouser', (0.68, 0.16, 0.08), (sx * 1.16, -1.50 + i * 0.5, 0.04), M_dark, bevel=0.02))
    # front & rear track guards
    tp.append(box('guard', (0.70, 0.36, 0.09), (sx * 1.16, -2.02, 0.94), M_dark, bevel=0.03))
    tp.append(box('guard', (0.70, 0.36, 0.09), (sx * 1.16, 2.02, 0.94), M_dark, bevel=0.03))
    t = join('track_' + side, tp)
    t.parent = root

build_track('l', -1)
build_track('r', 1)

# sprockets (front & rear per side) — separate nodes, rotate about X
def build_sprocket(name, sx, sy):
    sp = []
    sp.append(cyl('disc', 0.34, 0.72, (0, 0, 0), M_dark, seg=16, rot=(0, math.pi / 2, 0)))
    for i in range(4):
        sp.append(box('spoke', (0.78, 0.09, 0.52), (0, 0, 0), M_rim, bevel=0, rot=(i * math.pi / 4, 0, 0)))
    sp.append(cyl('hub', 0.12, 0.82, (0, 0, 0), M_chrome, seg=10, rot=(0, math.pi / 2, 0)))
    ob = join(name, sp)
    ob.parent = root
    ob.location = (sx, sy, 0.50)

for side, sx in (('l', -1), ('r', 1)):
    build_sprocket('sprocket_f' + side, sx * 1.16, -1.72)
    build_sprocket('sprocket_r' + side, sx * 1.16, 1.72)
    for i, ry in enumerate((-1.20, -0.40, 0.40, 1.20)):
        rp = []
        rp.append(cyl('roller', 0.22, 0.74, (0, 0, 0), M_dark, seg=12, rot=(0, math.pi / 2, 0)))
        rp.append(box('roller_bar', (0.80, 0.06, 0.30), (0, 0, 0), M_rim, bevel=0, rot=(0, 0, 0)))
        ob = join('roller_%s%d' % (side, i + 1), rp)
        ob.parent = root
        ob.location = (sx * 1.16, ry, 0.24)

# ----------------------------------------------------------------------------- front grader blade (curved mouldboard, named node)
blade = empty('blade', (0, -2.12, 0.30), parent=root, size=0.3)
bp = []
profile = [(-0.25, -0.24), (-0.10, -0.08), (0.03, 0.10), (0.10, 0.30), (0.10, 0.50), (0.05, 0.62)]
rings = []
for x in (-1.17, -0.60, 0.0, 0.60, 1.17):
    fwd = -0.05 * (1.0 - (x / 1.17) ** 2)
    rings.append([(x, py + fwd, pz) for (py, pz) in profile])
bp.append(loft_rings('mouldboard', rings, M_blade, closed_ring=True, cap=True, smooth=True))
bp.append(box('cut_edge', (2.36, 0.13, 0.11), (0, -0.25, -0.26), M_chrome, bevel=0.03))
bp.append(box('top_flap', (2.40, 0.15, 0.10), (0, 0.07, 0.66), M_dark, bevel=0.03))
for rx in (-0.78, -0.26, 0.26, 0.78):
    bp.append(box('rib', (0.10, 0.09, 0.64), (rx, 0.07, 0.20), M_dark, bevel=0.02))
for sx in (-0.46, 0.46):
    bp.append(cyl('ram', 0.048, 0.90, (sx, 0.20, 0.14), M_chrome, seg=10, rot=(1.13, 0, 0)))
bp.append(box('blade_mount', (0.84, 0.34, 0.16), (0, 0.22, 0.0), M_dark, bevel=0.04))
for sx in (-1.20, 1.20):
    bp.append(ball('marker', 0.07, (sx, 0.05, 0.66), M_amber, seg=8))
blade_mesh = join('blade_mesh', bp)
blade_mesh.parent = blade
blade_wings = empty('blade_wings', (0, 0, 0), parent=blade, size=0.1)

# ----------------------------------------------------------------------------- beacon dome + winch drum
dome = ball('beacon', 0.135, (0, -0.46, 2.40), M_beacon, seg=12)
dome.parent = root

wd = []
wd.append(cyl('winch_core', 0.085, 0.56, (0, 0, 0), M_chrome, seg=12, rot=(0, math.pi / 2, 0)))
for sx in (-0.29, 0.29):
    wd.append(cyl('winch_flange', 0.12, 0.035, (sx, 0, 0), M_dark, seg=14, rot=(0, math.pi / 2, 0)))
winch = join('winch_drum', wd)
winch.parent = root
winch.location = (0, -2.12, 1.12)     # three (0, 1.12, 2.12)

# ----------------------------------------------------------------------------- anchors
empty('anchor_engine', (0, -1.12, 2.46), parent=root)
empty('anchor_winch', (0, -2.12, 1.12), parent=root)
empty('anchor_sensor', (0, 0.05, 2.40), parent=root)
empty('decal_door_l', (-1.00, -0.42, 1.62), parent=root)
empty('decal_door_r', (1.00, -0.42, 1.62), parent=root)
empty('decal_roof', (0, -0.42, 2.43), parent=root)
empty('decal_hood', (0, -1.70, 1.44), parent=root)
empty('hitch_rear', (0, 2.10, 0.86), parent=root)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
export_glb(OUT, 'tracked_rover')
print('[tracked_rover] done ->', OUT)