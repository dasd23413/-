"""Snowplow rescue truck — Blender 4.2 scripted modeling → public/models/vehicles/snowplow.glb

Run:
  D:\\tools\\blender\\blender-4.2.3-windows-x64\\blender.exe -b --factory-startup -P tools/blender/snowplow.py

Blender space: front = -Y (→ three.js +Z), up = +Z (→ three.js +Y), metres.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from lib_modeling import (mat, loft, loft_rings, revolve_x, box, cyl, arch, join, empty, export_glb, reset_scene)

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'models', 'vehicles', 'snowplow.glb')

reset_scene()

# ----------------------------------------------------------------------------- materials (names are the contract with ModelLibrary)
M_body = mat('paint_body', (0.95, 0.42, 0.10), rough=0.34, metal=0.3)
M_accent = mat('paint_accent', (0.16, 0.22, 0.33), rough=0.32, metal=0.5)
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
M_beacon = mat('beacon', (1.0, 0.55, 0.08), rough=0.25, metal=0.1, emit=(1.0, 0.5, 0.05), emit_strength=4.0)


def ball(name, r, loc, material, seg=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    return ob


WHEEL_R = 0.48
WHEEL_W = 0.44
FX, FY = 1.08, -1.38   # front axle
RX, RY = 1.08, 1.18    # rear axle

root = empty('snowplow', (0, 0, 0), size=0.4)

# ----------------------------------------------------------------------------- body shell
parts = []

# lower cab / tub
parts.append(loft('cab_lower', [
    {'y': -1.12, 'hw': 0.90, 'zb': 0.72, 'zt': 1.26, 'n': 3.2},
    {'y': -0.98, 'hw': 0.985, 'zb': 0.62, 'zt': 1.55, 'n': 3.5},
    {'y': -0.40, 'hw': 1.00, 'zb': 0.60, 'zt': 1.62, 'n': 3.8},
    {'y': 0.06, 'hw': 0.995, 'zb': 0.60, 'zt': 1.62, 'n': 3.8},
], M_body))

# upper cab (rounded roof)
parts.append(loft('cab_upper', [
    {'y': -0.90, 'hw': 0.86, 'zb': 1.52, 'zt': 2.16, 'n': 4.2},
    {'y': -0.70, 'hw': 0.90, 'zb': 1.50, 'zt': 2.35, 'n': 4.4},
    {'y': -0.15, 'hw': 0.92, 'zb': 1.50, 'zt': 2.40, 'n': 4.6},
    {'y': 0.04, 'hw': 0.88, 'zb': 1.50, 'zt': 2.33, 'n': 4.2},
], M_body))

# sloped hood
parts.append(loft('hood', [
    {'y': -2.32, 'hw': 0.84, 'zb': 0.74, 'zt': 1.20, 'n': 3.4},
    {'y': -2.05, 'hw': 0.92, 'zb': 0.70, 'zt': 1.33, 'n': 3.8},
    {'y': -1.50, 'hw': 0.95, 'zb': 0.68, 'zt': 1.44, 'n': 4.0},
    {'y': -0.96, 'hw': 0.93, 'zb': 0.70, 'zt': 1.54, 'n': 4.0},
], M_body))

# rear equipment body
parts.append(loft('rear_body', [
    {'y': 0.08, 'hw': 0.985, 'zb': 0.62, 'zt': 1.54, 'n': 4.0},
    {'y': 1.10, 'hw': 1.00, 'zb': 0.62, 'zt': 1.56, 'n': 4.0},
    {'y': 2.24, 'hw': 0.97, 'zb': 0.68, 'zt': 1.50, 'n': 3.6},
], M_body))

# salt / grit hopper (faceted)
parts.append(loft('hopper', [
    {'y': 0.42, 'hw': 0.80, 'zb': 1.50, 'zt': 1.98, 'n': 2.6},
    {'y': 1.20, 'hw': 0.86, 'zb': 1.50, 'zt': 2.12, 'n': 2.6},
    {'y': 1.98, 'hw': 0.80, 'zb': 1.50, 'zt': 1.98, 'n': 2.6},
], M_accent, seg=16, smooth=False))

# hopper lid + snow caps
parts.append(box('hopper_lid', (1.50, 1.42, 0.09), (0, 1.20, 2.14), M_dark, bevel=0.03))
parts.append(box('hopper_snow', (1.30, 1.22, 0.08), (0, 1.20, 2.22), M_snow, bevel=0.035))
parts.append(box('roof_snow', (1.62, 1.24, 0.075), (0, -0.42, 2.44), M_snow, bevel=0.03))

# front bumper + tow hooks + plate
parts.append(box('bumper_f', (1.98, 0.22, 0.24), (0, -2.40, 0.82), M_chrome, bevel=0.07))
parts.append(box('bumper_f_pad', (2.02, 0.10, 0.10), (0, -2.46, 0.70), M_dark, bevel=0.03))
for sx in (-0.62, 0.62):
    parts.append(box('hook_f', (0.12, 0.14, 0.13), (sx, -2.52, 0.76), M_dark, bevel=0.03))
parts.append(box('plate', (0.46, 0.03, 0.15), (0, -2.525, 0.84), M_chrome, bevel=0.01))

# rear bumper + step
parts.append(box('bumper_r', (1.96, 0.16, 0.20), (0, 2.30, 0.74), M_dark, bevel=0.05))
parts.append(box('rear_step', (1.40, 0.22, 0.05), (0, 2.38, 0.62), M_dark, bevel=0.02))

# grille + chrome slats
parts.append(box('grille', (1.26, 0.09, 0.34), (0, -2.325, 1.00), M_dark, bevel=0.03))
for k in range(3):
    parts.append(box('grille_slat', (1.14, 0.05, 0.045), (0, -2.375, 0.90 + k * 0.10), M_chrome, bevel=0.015))

# wheel arches (4)
for sx in (-1, 1):
    for wy in (FY, RY):
        parts.append(arch('arch', sx * 1.03, wy, WHEEL_R, 0.545, 0.645, 0.20, math.radians(14), math.radians(166), M_dark, steps=12))

# running boards
for sx in (-1, 1):
    parts.append(box('step', (0.24, 0.62, 0.06), (sx * 1.00, -0.28, 0.40), M_dark, bevel=0.02))

# mirrors
for sx in (-1, 1):
    parts.append(box('mirror_arm', (0.24, 0.05, 0.05), (sx * 1.00, -0.86, 1.96), M_dark, bevel=0.015))
    parts.append(box('mirror_head', (0.08, 0.20, 0.30), (sx * 1.15, -0.88, 1.96), M_dark, bevel=0.04))

# door handles + hinges
for sx in (-1, 1):
    parts.append(box('handle', (0.035, 0.18, 0.055), (sx * 1.005, -0.28, 1.34), M_chrome, bevel=0.015))
    parts.append(box('hinge', (0.03, 0.05, 0.16), (sx * 1.0, -0.82, 1.30), M_dark, bevel=0.01))

# wipers
for sx in (-0.36, 0.34):
    parts.append(box('wiper', (0.035, 0.035, 0.50), (sx, -0.955, 1.74), M_dark, bevel=0.01, rot=(0.24, 0, 0)))

# twin exhaust stacks + heat shields
for sx in (-1, 1):
    parts.append(cyl('stack', 0.062, 1.55, (sx * 0.99, 0.14, 2.18), M_chrome, seg=14))
    parts.append(cyl('shield', 0.10, 0.62, (sx * 0.99, 0.14, 2.02), M_dark, seg=14))
    parts.append(cyl('stack_tip', 0.075, 0.10, (sx * 0.99, 0.14, 2.97), M_dark, seg=14))

# fuel tank (right side under body)
parts.append(cyl('tank', 0.205, 0.82, (0.99, 0.52, 0.60), M_chrome, seg=16, rot=(math.pi / 2, 0, 0)))
for sx in (-0.28, 0.28):
    parts.append(box('tank_strap', (0.05, 0.08, 0.44), (0.90, 0.52 + sx, 0.60), M_dark, bevel=0.015))

# front fender flares (top of wheel arch, widens body)
for sx in (-1, 1):
    parts.append(box('flare', (0.10, 1.30, 0.08), (sx * 1.02, FY, 1.06), M_body, bevel=0.03))

# roof light bar + 3 work lamps
parts.append(box('lightbar', (1.46, 0.16, 0.09), (0, -0.56, 2.45), M_dark, bevel=0.03))
for lx in (-0.46, 0.0, 0.46):
    parts.append(box('worklamp', (0.26, 0.11, 0.13), (lx, -0.585, 2.49), M_lamp, bevel=0.035))

# headlights / tail lights
for sx in (-0.63, 0.63):
    parts.append(box('headlight', (0.29, 0.07, 0.17), (sx, -2.35, 1.045), M_lamp, bevel=0.045))
    parts.append(box('tail', (0.27, 0.07, 0.17), (sx * 1.12, 2.255, 1.02), M_tail, bevel=0.04))

# beacon base (dome is a separate node)
parts.append(cyl('beacon_base', 0.155, 0.09, (0, -0.06, 2.415), M_dark, seg=16))
# antenna
parts.append(cyl('antenna', 0.012, 0.85, (-0.78, 0.0, 2.72), M_dark, seg=6))

body = join('body', parts)
body.parent = root

# ----------------------------------------------------------------------------- glass
g = []
g.append(box('windshield', (1.50, 0.055, 0.64), (0, -0.885, 1.90), M_glass, bevel=0.02, rot=(0.235, 0, 0)))
for sx in (-0.912, 0.912):
    g.append(box('side_glass', (0.05, 0.80, 0.50), (sx, -0.42, 1.94), M_glass, bevel=0.02))
g.append(box('rear_glass', (1.26, 0.05, 0.40), (0, 0.075, 1.97), M_glass, bevel=0.02, rot=(-0.08, 0, 0)))
glass = join('glass', g)
glass.parent = root

# ----------------------------------------------------------------------------- plow blade assembly
blade = empty('blade', (0, -2.42, 0.30), parent=root, size=0.3)
bp = []
# curved mouldboard: bottom cutting edge furthest forward (-Y), top curls back toward the truck (+Y)
profile = [(-0.25, -0.25), (-0.12, -0.10), (0.0, 0.07), (0.09, 0.26), (0.11, 0.44), (0.07, 0.58)]
rings = []
for x in (-1.34, -0.70, 0.0, 0.70, 1.34):
    # gentle curvature across the width: centre pushed slightly forward (-Y)
    fwd = -0.055 * (1.0 - (x / 1.34) ** 2)
    rings.append([(x, py + fwd, pz) for (py, pz) in profile])
bp.append(loft_rings('mouldboard', rings, M_blade, closed_ring=True, cap=True, smooth=True))
bp.append(box('cut_edge', (2.70, 0.13, 0.11), (0, -0.255, -0.275), M_chrome, bevel=0.03))
bp.append(box('top_flap', (2.74, 0.15, 0.10), (0, 0.085, 0.625), M_dark, bevel=0.03))
bp.append(box('blade_spine', (2.60, 0.07, 0.07), (0, 0.055, 0.30), M_dark, bevel=0.02))
for rx in (-0.9, -0.3, 0.3, 0.9):
    bp.append(box('rib', (0.11, 0.09, 0.66), (rx, 0.075, 0.18), M_dark, bevel=0.02))
for sx in (-0.52, 0.52):
    bp.append(cyl('ram', 0.05, 0.95, (sx, 0.22, 0.14), M_chrome, seg=12, rot=(1.13, 0, 0)))
    bp.append(cyl('ram_sleeve', 0.085, 0.42, (sx, 0.15, 0.02), M_dark, seg=12, rot=(1.13, 0, 0)))
bp.append(box('blade_mount', (0.9, 0.36, 0.16), (0, 0.24, 0.0), M_dark, bevel=0.04))
for sx in (-1.37, 1.37):
    bp.append(ball('marker', 0.07, (sx, 0.06, 0.62), M_amber, seg=8))
blade_mesh = join('blade_mesh', bp)
blade_mesh.parent = blade
blade_wings = empty('blade_wings', (0, 0, 0), parent=blade, size=0.1)

# ----------------------------------------------------------------------------- wheels
def build_wheel(name, x, y, z):
    r = WHEEL_R
    w = WHEEL_W
    wp = []
    tire_profile = [
        (-w * 0.43, r * 0.60), (-w * 0.50, r * 0.80), (-w * 0.48, r * 0.94), (-w * 0.30, r * 1.0),
        (w * 0.30, r * 1.0), (w * 0.48, r * 0.94), (w * 0.50, r * 0.80), (w * 0.43, r * 0.60),
    ]
    wp.append(revolve_x('tire', tire_profile, M_tire, seg=20, closed_profile=True, smooth=True))
    for i in range(14):
        a = 2 * math.pi * i / 14
        xo = (w * 0.22) if i % 2 == 0 else (-w * 0.22)
        wp.append(box('lug', (w * 0.40, 0.075, 0.125), (xo, math.cos(a) * r * 1.0, math.sin(a) * r * 1.0), M_tire, bevel=0, rot=(a, 0, 0)))
    rim_profile = [
        (-w * 0.46, r * 0.30), (-w * 0.46, r * 0.60), (-w * 0.38, r * 0.64),
        (w * 0.38, r * 0.64), (w * 0.46, r * 0.60), (w * 0.46, r * 0.30),
    ]
    wp.append(revolve_x('rim', rim_profile, M_rim, seg=18, closed_profile=True, smooth=True))
    wp.append(cyl('hub', r * 0.17, w * 0.98, (0, 0, 0), M_rim, seg=12, rot=(0, math.pi / 2, 0)))
    for i in range(5):
        wp.append(box('spoke', (w * 0.90, r * 1.18, 0.075), (0, 0, 0), M_rim, bevel=0.015, rot=(i * math.pi / 5, 0, 0)))
    wheel = join(name, wp)
    # lv>=3 sport alloy rim as a separate (toggleable) child node `rim_up`
    up = []
    for bx in (-w * 0.44, w * 0.44):
        prof = [(bx + 0.035 * math.cos(2 * math.pi * i / 5), r * 0.64 + 0.045 * math.sin(2 * math.pi * i / 5)) for i in range(5)]
        up.append(revolve_x('beadlock', prof, M_rim, seg=12, closed_profile=True, smooth=True))
    up.append(cyl('hub_cap', r * 0.20, w * 1.02, (0, 0, 0), M_dark, seg=10, rot=(0, math.pi / 2, 0)))
    for i in range(8):
        a = 2 * math.pi * i / 8
        up.append(box('alloy_spoke', (w * 0.86, r * 0.62, 0.07), (0, math.cos(a) * r * 0.34, math.sin(a) * r * 0.34), M_rim, bevel=0, rot=(a, 0, 0)))
    rim_up_ob = join('rim_up', up)
    rim_up_ob.parent = wheel
    rim_up_ob.location = (0, 0, 0)
    # snow chains as a separate (toggleable) child node
    cp = []
    r0 = r * 1.035
    for cxo in (-w * 0.24, w * 0.24):
        torus_profile = [(-0.04, r0), (0.0, r0 + 0.042), (0.04, r0), (0.0, r0 - 0.042)]
        cp.append(revolve_x('chain_ring', [(a + cxo, rr) for (a, rr) in torus_profile], M_chain, seg=18, closed_profile=True, smooth=True))
    for i in range(8):
        a = 2 * math.pi * i / 8
        cp.append(box('chain_strap', (w * 0.92, 0.075, 0.12), (0, math.cos(a) * r0, math.sin(a) * r0), M_chain, bevel=0, rot=(a, 0, 0)))
    chain = join(name + '_chain', cp)
    chain.name = 'chain'
    chain.parent = wheel
    chain.location = (0, 0, 0)
    return wheel


for name, wx, wy, steer in (('wheel_fl', -FX, FY, True), ('wheel_fr', FX, FY, True), ('wheel_rl', -RX, RY, False), ('wheel_rr', RX, RY, False)):
    wh = build_wheel(name, wx, wy, WHEEL_R)
    if steer:
        pivot = empty('steer_fl' if 'fl' in name else 'steer_fr', (wx, wy, WHEEL_R), parent=root, size=0.25)
        wh.parent = pivot
        wh.location = (0, 0, 0)
    else:
        wh.parent = root
        wh.location = (wx, wy, WHEEL_R)

# ----------------------------------------------------------------------------- beacon dome (spins), winch drum (reels)
dome = ball('beacon', 0.135, (0, -0.06, 2.50), M_beacon, seg=12)
dome.parent = root

wd = []
wd.append(cyl('winch_core', 0.085, 0.56, (0, 0, 0), M_chrome, seg=14, rot=(0, math.pi / 2, 0)))
for sx in (-0.29, 0.29):
    wd.append(cyl('winch_flange', 0.12, 0.035, (sx, 0, 0), M_dark, seg=16, rot=(0, math.pi / 2, 0)))
winch = join('winch_drum', wd)
winch.parent = root
winch.location = (0, -2.43, 1.30)

# ----------------------------------------------------------------------------- anchors (three.js reads these empties)
empty('anchor_engine', (0, -1.78, 1.46), parent=root)
empty('anchor_winch', (0, -2.42, 1.30), parent=root)
empty('anchor_sensor', (0, -0.10, 2.47), parent=root)
empty('decal_door_l', (-1.03, 0.20, 1.05), parent=root)
empty('decal_door_r', (1.03, 0.20, 1.05), parent=root)
empty('decal_roof', (0, 0.42, 2.47), parent=root)
empty('decal_hood', (0, -1.55, 1.40), parent=root)
empty('hitch_rear', (0, 2.38, 0.72), parent=root)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
export_glb(OUT, 'snowplow')
print('[snowplow] done ->', OUT)