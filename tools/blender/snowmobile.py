"""Snowmobile / rescue sled (雪地摩托) — Blender 4.2 scripted modeling → public/models/vehicles/snowmobile.glb

Run:
  D:\\tools\\blender\\blender-4.2.3-windows-x64\\blender.exe -b --factory-startup -P tools/blender/snowmobile.py

Blender space: front = -Y (→ three.js +Z), up = +Z (→ three.js +Y), metres.
Rig nodes: steer_fl / steer_fr (ski pivots at three (±0.68, 0.12, 0.98)), beacon, blade, blade_wings, winch_drum.
"""
import bpy, math, os, sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from lib_modeling import (mat, loft, loft_rings, revolve_x, box, cyl, arch, join, empty, export_glb, reset_scene, ball, torus_x)

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'vehicles', 'snowmobile.glb')

reset_scene()

M_body = mat('paint_body', (0.74, 0.13, 0.10), rough=0.30, metal=0.25)
M_accent = mat('paint_accent', (0.95, 0.95, 0.97), rough=0.30, metal=0.30)
M_dark = mat('dark', (0.055, 0.065, 0.09), rough=0.55, metal=0.65)
M_chrome = mat('chrome', (0.82, 0.86, 0.90), rough=0.18, metal=0.95)
M_glass = mat('glass', (0.55, 0.76, 0.95), rough=0.08, metal=0.4, alpha=0.55)
M_tire = mat('tire', (0.03, 0.035, 0.04), rough=0.92, metal=0.04)
M_rim = mat('rim', (0.72, 0.75, 0.79), rough=0.3, metal=0.9)
M_blade = mat('blade', (0.95, 0.62, 0.07), rough=0.38, metal=0.6)
M_lamp = mat('lamp', (1.0, 0.97, 0.86), rough=0.2, emit=(1.0, 0.94, 0.78), emit_strength=3.0)
M_tail = mat('tail', (1.0, 0.18, 0.14), rough=0.3, emit=(0.95, 0.15, 0.12), emit_strength=2.2)
M_amber = mat('amber', (1.0, 0.62, 0.10), rough=0.3, emit=(1.0, 0.55, 0.08), emit_strength=3.0)
M_snow = mat('snow', (0.93, 0.96, 1.0), rough=0.92, metal=0.0)
M_chain = mat('chain', (0.55, 0.60, 0.66), rough=0.4, metal=0.85)
M_beacon = mat('beacon', (1.0, 0.55, 0.12), rough=0.25, metal=0.1, emit=(1.0, 0.5, 0.1), emit_strength=4.0)
M_skin = mat('skin', (0.86, 0.68, 0.55), rough=0.65, metal=0.0)
M_suit = mat('suit', (0.16, 0.18, 0.24), rough=0.75, metal=0.0)

root = empty('snowmobile', (0, 0, 0), size=0.4)

parts = []
# tunnel chassis + belly pan
parts.append(loft('tunnel', [
    {'y': -1.10, 'hw': 0.27, 'zb': 0.34, 'zt': 0.66, 'n': 4.0},
    {'y': 0.85, 'hw': 0.34, 'zb': 0.34, 'zt': 0.70, 'n': 4.2},
    {'y': 1.25, 'hw': 0.30, 'zb': 0.30, 'zt': 0.62, 'n': 3.6},
], M_dark, seg=16))
parts.append(box('belly', (0.82, 1.48, 0.16), (0, -0.62, 0.36), M_dark, bevel=0.06, rot=(0.10, 0, 0)))

# sculpted cowl & side panels
parts.append(loft('cowl', [
    {'y': -1.22, 'hw': 0.30, 'zb': 0.66, 'zt': 0.94, 'n': 3.0},
    {'y': -0.92, 'hw': 0.44, 'zb': 0.62, 'zt': 1.06, 'n': 3.4},
    {'y': -0.30, 'hw': 0.46, 'zb': 0.62, 'zt': 1.12, 'n': 3.8},
    {'y': 0.22, 'hw': 0.40, 'zb': 0.66, 'zt': 1.02, 'n': 3.6},
], M_body, seg=18))
for sx in (-1, 1):
    parts.append(box('panel', (0.09, 1.05, 0.36), (sx * 0.44, -0.50, 0.74), M_accent, bevel=0.04, rot=(0, 0, sx * -0.16)))

# contoured seat + backrest
parts.append(loft('seat', [
    {'y': 0.18, 'hw': 0.27, 'zb': 0.86, 'zt': 1.02, 'n': 3.0},
    {'y': -0.42, 'hw': 0.29, 'zb': 0.88, 'zt': 1.06, 'n': 3.2},
    {'y': -0.98, 'hw': 0.28, 'zb': 0.92, 'zt': 1.10, 'n': 3.2},
], M_tire, seg=14))
parts.append(box('backrest', (0.54, 0.14, 0.36), (0, 1.00, 1.14), M_tire, bevel=0.05, rot=(-0.15, 0, 0)))

# rear rubber track with lugs and idlers
parts.append(loft('track', [
    {'y': -0.10, 'hw': 0.26, 'zb': 0.06, 'zt': 0.44, 'n': 3.2},
    {'y': 0.50, 'hw': 0.32, 'zb': 0.06, 'zt': 0.44, 'n': 3.4},
    {'y': 1.36, 'hw': 0.28, 'zb': 0.10, 'zt': 0.42, 'n': 3.2},
], M_tire, seg=14))
for i in range(6):
    parts.append(box('lug', (0.66, 0.07, 0.15), (0, 0.06, -1.20 + i * 0.30), M_dark, bevel=0.02))
for iz in (0.68, -0.50):
    parts.append(cyl('idler', 0.17, 0.70, (0, iz, 0.22), M_chrome, seg=12, rot=(0, math.pi / 2, 0)))
for sx in (-0.35, 0.35):
    parts.append(box('rail', (0.06, 1.62, 0.10), (sx, 0.32, 0.14), M_dark, bevel=0.02))

# windshield, handlebar, grips, riser
parts.append(box('windshield', (0.70, 0.05, 0.46), (0, -0.66, 1.24), M_glass, bevel=0.03, rot=(0.56, 0, 0)))
parts.append(cyl('riser', 0.05, 0.34, (0, -0.24, 1.10), M_dark, seg=10))
parts.append(cyl('handlebar', 0.032, 0.92, (0, -0.26, 1.28), M_chrome, seg=8, rot=(0, math.pi / 2, 0)))
for gx in (-0.42, 0.42):
    parts.append(cyl('grip', 0.052, 0.20, (gx, -0.26, 1.28), M_tire, seg=10, rot=(0, math.pi / 2, 0)))
for gx in (-0.44, 0.44):
    parts.append(box('grab_guard', (0.10, 0.30, 0.42), (gx, -0.66, 1.04), M_body, bevel=0.04))

# front nose & headlight / tail light
parts.append(box('nose', (0.62, 0.16, 0.26), (0, -1.24, 0.86), M_accent, bevel=0.05))
parts.append(box('headlight', (0.36, 0.09, 0.18), (0, -1.24, 0.92), M_lamp, bevel=0.04))
parts.append(box('tail', (0.40, 0.07, 0.10), (0, 1.36, 0.78), M_tail, bevel=0.03))
parts.append(box('rear_bumper', (0.72, 0.09, 0.14), (0, 1.38, 0.60), M_chrome, bevel=0.035))
parts.append(box('tunnel_snow', (0.50, 0.80, 0.05), (0, -0.62, 0.70), M_snow, bevel=0.02))

# seated rescue driver (helmet, goggles, jacket, arms)
driver_parts = []
driver_parts.append(loft('torso', [
    {'y': -0.02, 'hw': 0.20, 'zb': 1.00, 'zt': 1.56, 'n': 3.2},
    {'y': 0.30, 'hw': 0.22, 'zb': 1.00, 'zt': 1.60, 'n': 3.4},
], M_body, seg=12))
# (torso loft is along Y so rotate to lean forward)
torso = driver_parts[-1]
torso.rotation_euler = (0.0, 0.0, 0.0)
torso.location = (0, -0.08, 0.0)
d_head = ball('head', 0.19, (0, 0.10, 1.74), M_skin, seg=12)
d_helmet = ball('helmet', 0.225, (0, 0.10, 1.77), M_accent, seg=14)
d_helm_band = box('helm_band', (0.47, 0.10, 0.12), (0, 0.10, 1.74), M_body, bevel=0.03)
d_goggles = box('goggles', (0.30, 0.08, 0.10), (0, -0.10, 1.75), M_glass, bevel=0.03)
driver_parts += [d_head, d_helmet, d_helm_band, d_goggles]
for ax in (-0.26, 0.26):
    driver_parts.append(cyl('arm', 0.06, 0.52, (ax, -0.10, 1.42), M_body, seg=10, rot=(1.05, 0, ax * 1.2)))
for sx in (-0.14, 0.14):
    driver_parts.append(cyl('leg', 0.09, 0.48, (sx, -0.42, 0.86), M_suit, seg=10, rot=(0.9, 0, 0)))

driver = join('driver', driver_parts)
driver.parent = root
body = join('body', parts)
body.parent = root

# ----------------------------------------------------------------------------- steerable skis: pivot empties + ski meshes
def build_ski(side, sx):
    piv = empty('steer_' + side, (sx, -0.98, 0.12), parent=root, size=0.15)
    sp = []
    # ski blade (long, upturned tip via 3 lofted segments along Y)
    sp.append(box('ski_blade', (0.26, 1.30, 0.07), (0, 0, 0), M_accent, bevel=0.03))
    sp.append(box('ski_tip', (0.26, 0.34, 0.07), (0, -0.72, 0.11), M_accent, bevel=0.03, rot=(-0.68, 0, 0)))
    sp.append(box('ski_keel', (0.05, 0.90, 0.05), (0, 0.05, -0.05), M_dark, bevel=0.015))
    sp.append(cyl('strut', 0.046, 0.62, (0, 0.08, 0.36), M_chrome, seg=10, rot=(-0.22, 0, 0)))
    sp.append(torus_x('spring', 0.085, 0.026, 0.0, M_dark, seg=12, tseg=6))
    sp[-1].rotation_euler = (math.pi / 2, 0, 0)
    sp[-1].location = (0, 0.02, 0.42)
    sp.append(torus_x('spring', 0.085, 0.026, 0.0, M_dark, seg=12, tseg=6))
    sp[-1].rotation_euler = (math.pi / 2, 0, 0)
    sp[-1].location = (0, 0.02, 0.50)
    sp.append(box('ski_mount', (0.20, 0.24, 0.16), (0, 0.04, 0.10), M_dark, bevel=0.04))
    sk = join('ski_' + side, sp)
    sk.parent = piv
    sk.location = (0, 0, 0)

build_ski('fl', -0.68)
build_ski('fr', 0.68)

# ----------------------------------------------------------------------------- beacon / winch / optional blade / anchors
beacon = ball('beacon', 0.105, (0.36, 1.00, 1.22), M_beacon, seg=10)
p = cyl('beacon_pole', 0.03, 0.62, (0.36, 1.00, 0.90), M_dark, seg=8)
pole = join('beacon_pole', [p])
pole.parent = root
beacon.parent = root

wd = []
wd.append(cyl('winch_core', 0.06, 0.34, (0, 0, 0), M_chrome, seg=10, rot=(0, math.pi / 2, 0)))
for sx in (-0.18, 0.18):
    wd.append(cyl('winch_flange', 0.085, 0.03, (sx, 0, 0), M_dark, seg=10, rot=(0, math.pi / 2, 0)))
winch = join('winch_drum', wd)
winch.parent = root
winch.location = (0, -1.18, 0.66)     # three (0, 0.66, 1.18)

blade = empty('blade', (0, -1.20, 0.16), parent=root, size=0.15)
bp = []
bp.append(box('plow_skin', (1.30, 0.10, 0.52), (0, 0, 0.22), M_blade, bevel=0.04, rot=(0.20, 0, 0)))
bp.append(box('plow_edge', (1.32, 0.12, 0.08), (0, -0.07, -0.04), M_chrome, bevel=0.03))
bp.append(box('plow_rib', (1.24, 0.08, 0.08), (0, 0.04, 0.50), M_dark, bevel=0.025))
bm = join('blade_mesh', bp)
bm.parent = blade
bw = empty('blade_wings', (0, 0, 0), parent=blade, size=0.1)

# small shovel & jerry can strapped on the rear tunnel (always-on props)
props = [box('jerry', (0.22, 0.14, 0.30), (0.17, 0.46, 0.86), M_body, bevel=0.04),
         box('jerry_cap', (0.07, 0.07, 0.06), (0.17, 0.46, 1.03), M_dark, bevel=0.02),
         box('jerry_strap', (0.24, 0.04, 0.05), (0.17, 0.46, 0.90), M_accent, bevel=0.01),
         box('shovel_blade', (0.22, 0.26, 0.04), (-0.17, 0.68, 0.745), M_chrome, bevel=0.02, rot=(0.08, 0, 0.15)),
         cyl('shovel_handle', 0.024, 0.92, (-0.17, 0.34, 0.775), M_accent, seg=8, rot=(math.pi / 2, 0, 0.10))]
pr = join('tunnel_props', props)
pr.parent = root

empty('anchor_engine', (0, -0.85, 1.00), parent=root)
empty('anchor_winch', (0, -1.18, 0.66), parent=root)
empty('anchor_sensor', (0, 1.30, 0.72), parent=root)
empty('decal_door_l', (-0.47, 0.0, 0.86), parent=root)
empty('decal_door_r', (0.47, 0.0, 0.86), parent=root)
empty('decal_hood', (0, 1.02, 1.02), parent=root)
empty('decal_roof', (0, 0.10, 1.32), parent=root)
empty('hitch_rear', (0, 1.40, 0.62), parent=root)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
export_glb(OUT, 'snowmobile')
print('[snowmobile] done ->', OUT)