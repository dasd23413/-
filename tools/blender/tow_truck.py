"""Heavy tow truck (重型救援拖车) — Blender 4.2 scripted modeling → public/models/vehicles/tow_truck.glb

Run:
  D:\\tools\\blender\\blender-4.2.3-windows-x64\\blender.exe -b --factory-startup -P tools/blender/tow_truck.py

Blender space: front = -Y (→ three.js +Z), up = +Z (→ three.js +Y), metres.
three.js reference dims (from legacy rig): front axle z=+1.62, rear axles z=-0.78/-1.86, wheel r=0.50 w=0.44,
cab z=+0.92, hood z=+1.98, deck z=-1.2, boom to z=-2.95, anchors engine (0,1.58,1.96) winch (0,0.86,2.62) sensor (0,2.6,0.62).
"""
import bpy, math, os, sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from lib_modeling import (mat, loft, loft_rings, revolve_x, box, cyl, arch, join, empty, export_glb, reset_scene, ball, torus_x, build_wheel)

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'vehicles', 'tow_truck.glb')

reset_scene()

M_body = mat('paint_body', (0.86, 0.22, 0.12), rough=0.34, metal=0.3)
M_accent = mat('paint_accent', (0.14, 0.20, 0.30), rough=0.32, metal=0.5)
M_dark = mat('dark', (0.055, 0.07, 0.10), rough=0.55, metal=0.7)
M_chrome = mat('chrome', (0.82, 0.86, 0.90), rough=0.18, metal=0.95)
M_glass = mat('glass', (0.58, 0.78, 0.95), rough=0.08, metal=0.4, alpha=0.62)
M_tire = mat('tire', (0.035, 0.04, 0.045), rough=0.92, metal=0.04)
M_rim = mat('rim', (0.72, 0.75, 0.79), rough=0.3, metal=0.9)
M_blade = mat('blade', (0.95, 0.62, 0.07), rough=0.38, metal=0.6)
M_lamp = mat('lamp', (1.0, 0.97, 0.86), rough=0.2, emit=(1.0, 0.94, 0.78), emit_strength=3.0)
M_tail = mat('tail', (1.0, 0.18, 0.14), rough=0.3, emit=(0.95, 0.15, 0.12), emit_strength=2.2)
M_amber = mat('amber', (1.0, 0.62, 0.10), rough=0.3, emit=(1.0, 0.55, 0.08), emit_strength=3.0)
M_snow = mat('snow', (0.93, 0.96, 1.0), rough=0.92, metal=0.0)
M_chain = mat('chain', (0.55, 0.60, 0.66), rough=0.4, metal=0.85)
M_beacon = mat('beacon', (1.0, 0.6, 0.05), rough=0.25, metal=0.1, emit=(1.0, 0.55, 0.05), emit_strength=4.0)
MATS = {'tire': M_tire, 'rim': M_rim, 'dark': M_dark, 'chain': M_chain}

root = empty('tow_truck', (0, 0, 0), size=0.4)

# ----------------------------------------------------------------------------- body shell
parts = []
# ladder chassis
parts.append(box('frame', (1.62, 4.7, 0.40), (0, -0.05, 0.58), M_dark, bevel=0.09))
# cab lower / upper (lofted superellipse sections)
parts.append(loft('cab_lower', [
    {'y': -1.48, 'hw': 0.90, 'zb': 0.80, 'zt': 1.46, 'n': 3.2},
    {'y': -1.30, 'hw': 0.99, 'zb': 0.74, 'zt': 1.74, 'n': 3.5},
    {'y': -0.70, 'hw': 1.01, 'zb': 0.74, 'zt': 1.80, 'n': 3.8},
    {'y': -0.06, 'hw': 0.99, 'zb': 0.76, 'zt': 1.80, 'n': 3.8},
], M_body))
parts.append(loft('cab_upper', [
    {'y': -1.36, 'hw': 0.86, 'zb': 1.76, 'zt': 2.22, 'n': 4.2},
    {'y': -1.16, 'hw': 0.92, 'zb': 1.74, 'zt': 2.42, 'n': 4.4},
    {'y': -0.62, 'hw': 0.94, 'zb': 1.74, 'zt': 2.48, 'n': 4.6},
    {'y': -0.02, 'hw': 0.90, 'zb': 1.74, 'zt': 2.42, 'n': 4.2},
], M_body))
# long hood
parts.append(loft('hood', [
    {'y': -2.62, 'hw': 0.86, 'zb': 0.86, 'zt': 1.22, 'n': 3.4},
    {'y': -2.30, 'hw': 0.94, 'zb': 0.82, 'zt': 1.40, 'n': 3.8},
    {'y': -1.80, 'hw': 0.97, 'zb': 0.80, 'zt': 1.56, 'n': 4.0},
    {'y': -1.36, 'hw': 0.95, 'zb': 0.80, 'zt': 1.68, 'n': 4.0},
], M_body))
# roof cap + snow
parts.append(box('roof', (1.86, 1.34, 0.12), (0, -0.66, 2.50), M_body, bevel=0.05))
parts.append(box('roof_snow', (1.66, 1.16, 0.085), (0, -0.66, 2.59), M_snow, bevel=0.035))

# chrome bull-bar with tow hooks + bumper
parts.append(box('bull', (2.06, 0.24, 0.46), (0, -2.58, 0.78), M_chrome, bevel=0.09))
parts.append(box('bull_guard', (1.70, 0.12, 0.12), (0, -2.62, 1.12), M_chrome, bevel=0.04))
for sx in (-0.62, 0.62):
    parts.append(box('bull_hook', (0.16, 0.18, 0.16), (sx, -2.66, 0.58), M_accent, bevel=0.04))
# grille + slats
parts.append(box('grille', (1.22, 0.09, 0.38), (0, -2.61, 1.22), M_dark, bevel=0.03))
for k in range(3):
    parts.append(box('grille_slat', (1.10, 0.05, 0.05), (0, -2.66, 1.10 + k * 0.12), M_chrome, bevel=0.015))

# mirrors + steps + handles
for sx in (-1, 1):
    parts.append(box('mirror_arm', (0.26, 0.05, 0.05), (sx * 1.02, -1.24, 2.06), M_dark, bevel=0.015))
    parts.append(box('mirror_head', (0.08, 0.20, 0.32), (sx * 1.18, -1.26, 2.06), M_dark, bevel=0.04))
    parts.append(box('step', (0.24, 0.70, 0.06), (sx * 1.00, -0.62, 0.44), M_dark, bevel=0.02))
    parts.append(box('handle', (0.035, 0.20, 0.055), (sx * 1.015, -0.62, 1.50), M_chrome, bevel=0.015))

# wheel arches: front + one long rear fender per side
for sx in (-1, 1):
    parts.append(arch('arch_f', sx * 1.07, -1.62, 0.50, 0.565, 0.665, 0.20, math.radians(14), math.radians(166), M_dark, steps=12))
    parts.append(box('fender_r', (0.42, 2.30, 0.10), (sx * 1.12, 1.32, 1.06), M_dark, bevel=0.04))

# wrecker flatbed with side rails
parts.append(box('deck', (2.12, 2.60, 0.42), (0, 1.20, 1.02), M_dark, bevel=0.09))
for sx in (-1, 1):
    parts.append(box('rail', (0.16, 2.30, 0.50), (sx * 0.98, 1.15, 1.38), M_body, bevel=0.05))
    parts.append(box('rail_cap', (0.20, 2.34, 0.07), (sx * 0.98, 1.15, 1.65), M_chrome, bevel=0.025))

# hydraulic boom, base, rams, sheave, rear hook
parts.append(box('boom_base', (0.80, 0.78, 0.74), (0, 0.72, 1.56), M_accent, bevel=0.10))
parts.append(box('boom', (0.36, 2.75, 0.38), (0, 1.70, 2.12), M_accent, bevel=0.09, rot=(0.36, 0, 0)))
parts.append(box('boom_tip', (0.46, 0.36, 0.36), (0, 2.92, 2.50), M_accent, bevel=0.07))
for rx in (-0.42, 0.42):
    parts.append(cyl('ram', 0.062, 1.55, (rx * 1.2, 1.20, 1.56), M_chrome, seg=12, rot=(math.radians(72), 0, 0)))
parts.append(cyl('sheave', 0.20, 0.13, (0, 2.98, 2.52), M_chrome, seg=18, rot=(0, math.pi / 2, 0)))
parts.append(box('rear_hook_mount', (0.5, 0.3, 0.28), (0, 2.56, 0.74), M_dark, bevel=0.05))
parts.append(box('rear_hook', (0.42, 0.10, 0.26), (0, 2.72, 0.74), M_chrome, bevel=0.05))

# side tool lockers
for sx in (-1, 1):
    parts.append(box('locker', (0.26, 0.95, 0.46), (sx * 0.90, -0.96, 0.78), M_dark, bevel=0.05))
    parts.append(box('locker_latch', (0.04, 0.18, 0.08), (sx * 1.04, -0.96, 0.84), M_chrome, bevel=0.015))

# lights
for sx in (-0.68, 0.68):
    parts.append(box('headlight', (0.30, 0.08, 0.17), (sx, -2.66, 1.10), M_lamp, bevel=0.04))
    parts.append(box('tail', (0.30, 0.08, 0.17), (sx * 1.15, 2.52, 1.02), M_tail, bevel=0.04))
    parts.append(ball('amber_marker', 0.06, (sx * 1.5, -2.50, 0.98), M_amber, seg=8))
# roof light bar + 3 work lamps
parts.append(box('lightbar', (1.50, 0.16, 0.09), (0, -1.12, 2.54), M_dark, bevel=0.03))
for lx in (-0.46, 0.0, 0.46):
    parts.append(box('worklamp', (0.26, 0.11, 0.13), (lx, -1.145, 2.58), M_lamp, bevel=0.035))
# exhaust stack (right side behind cab)
parts.append(cyl('stack', 0.06, 1.7, (0.96, -0.02, 2.2), M_chrome, seg=14))
parts.append(cyl('shield', 0.095, 0.6, (0.96, -0.02, 2.02), M_dark, seg=14))
# beacon base + antenna
parts.append(cyl('beacon_base', 0.155, 0.09, (0, -0.95, 2.50), M_dark, seg=16))
parts.append(cyl('antenna', 0.012, 0.85, (-0.74, -0.52, 2.92), M_dark, seg=6))

body = join('body', parts)
body.parent = root

# ----------------------------------------------------------------------------- glass
g = []
g.append(box('windshield', (1.52, 0.055, 0.62), (0, -1.345, 2.05), M_glass, bevel=0.02, rot=(0.235, 0, 0)))
for sx in (-0.925, 0.925):
    g.append(box('side_glass', (0.05, 0.82, 0.50), (sx, -0.70, 2.08), M_glass, bevel=0.02))
g.append(box('rear_glass', (1.24, 0.05, 0.40), (0, -0.05, 2.10), M_glass, bevel=0.02, rot=(-0.08, 0, 0)))
glass = join('glass', g)
glass.parent = root

# ----------------------------------------------------------------------------- wheels (front steer pair + rear tandem pair per side)
FR_Y, FR_X, R1_Y, R2_Y, RY, WR, WW = -1.62, 1.14, 0.78, 1.86, 1.32, 0.50, 0.44
for side, sx in (('l', -1), ('r', 1)):
    pname = 'steer_f' + side
    piv = empty(pname, (sx * FR_X, FR_Y, WR), parent=root, size=0.25)
    build_wheel('wheel_f' + side, WR, WW, MATS, loc=(0, 0, 0), parent=piv)
    # rear tandem: one roll group per side containing both axle wheels + one chain group toggling all
    roll = empty('wheel_r' + side, (sx * FR_X, RY, WR), parent=root, size=0.25)
    for wi, wy in enumerate((R1_Y - RY, R2_Y - RY)):   # local offsets -0.54 / +0.54
        build_wheel('wheel_r%s%d' % (side, wi + 1), WR, WW, MATS, loc=(0, wy, 0), parent=roll, chain=False)
    # build chains for both rear wheels as a single 'chain' group under the roll group
    cps = []
    r0 = WR * 1.035
    for wy in (R1_Y - RY, R2_Y - RY):
        for cxo in (-WW * 0.24, WW * 0.24):
            tp_prof = [(-0.04, r0), (0.0, r0 + 0.042), (0.04, r0), (0.0, r0 - 0.042)]
            o = revolve_x('chain_ring', [(a + cxo, rr) for (a, rr) in tp_prof], M_chain, seg=18, closed_profile=True, smooth=True)
            o.location = (0, wy, 0)
            cps.append(o)
        for i in range(8):
            a = 2.0 * math.pi * i / 8
            cps.append(box('chain_strap', (WW * 0.92, 0.075, 0.12), (0, wy + math.cos(a) * r0, math.sin(a) * r0), M_chain, bevel=0, rot=(a, 0, 0)))
    ch = join('chain', cps)
    ch.parent = roll
    ch.location = (0, 0, 0)

# ----------------------------------------------------------------------------- beacon dome + winch drum
dome = ball('beacon', 0.135, (0, -0.95, 2.59), M_beacon, seg=12)
dome.parent = root

wd = []
wd.append(cyl('winch_core', 0.09, 0.60, (0, 0, 0), M_chrome, seg=14, rot=(0, math.pi / 2, 0)))
for sx in (-0.31, 0.31):
    wd.append(cyl('winch_flange', 0.13, 0.035, (sx, 0, 0), M_dark, seg=16, rot=(0, math.pi / 2, 0)))
winch = join('winch_drum', wd)
winch.parent = root
winch.location = (0, 1.32, 1.66)     # three (0, 1.66, -1.32)

# ----------------------------------------------------------------------------- front utility blade (mouldboard + optional wing extensions)
blade = empty('blade', (0, -2.66, 0.30), parent=root, size=0.3)
bp = []
bprof = [(-0.22, -0.28), (-0.08, -0.10), (0.04, 0.10), (0.10, 0.30), (0.10, 0.50), (0.04, 0.60)]
brings = []
for x in (-1.15, -0.58, 0.0, 0.58, 1.15):
    fwd = -0.05 * (1.0 - (x / 1.15) ** 2)
    brings.append([(x, py + fwd, pz) for (py, pz) in bprof])
bp.append(loft_rings('mouldboard', brings, M_blade, closed_ring=True, cap=True, smooth=True))
bp.append(box('cut_edge', (2.30, 0.13, 0.10), (0, -0.23, -0.30), M_chrome, bevel=0.03))
bp.append(box('top_flap', (2.32, 0.14, 0.09), (0, 0.06, 0.62), M_dark, bevel=0.03))
for rx in (-0.72, 0.0, 0.72):
    bp.append(box('rib', (0.09, 0.08, 0.56), (rx, 0.06, 0.20), M_dark, bevel=0.02))
for sx in (-0.42, 0.42):
    bp.append(cyl('ram', 0.045, 0.82, (sx, 0.20, 0.12), M_chrome, seg=10, rot=(1.13, 0, 0)))
bp.append(box('blade_mount', (0.80, 0.30, 0.15), (0, 0.20, 0.0), M_dark, bevel=0.04))
for sx in (-1.18, 1.18):
    bp.append(ball('marker', 0.065, (sx, 0.05, 0.62), M_amber, seg=8))
bm = join('blade_mesh', bp)
bm.parent = blade
bw = empty('blade_wings', (0, 0, 0), parent=blade, size=0.1)

# ----------------------------------------------------------------------------- anchors (three.js reads these empties)
empty('anchor_engine', (0, -1.96, 1.58), parent=root)
empty('anchor_winch', (0, -2.62, 0.86), parent=root)
empty('anchor_sensor', (0, -0.62, 2.60), parent=root)
empty('decal_door_l', (-1.03, -0.62, 1.25), parent=root)
empty('decal_door_r', (1.03, -0.62, 1.25), parent=root)
empty('decal_roof', (0, -0.62, 2.61), parent=root)
empty('decal_hood', (0, -1.95, 1.56), parent=root)
empty('hitch_rear', (0, 2.72, 0.74), parent=root)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
export_glb(OUT, 'tow_truck')
print('[tow_truck] done ->', OUT)
