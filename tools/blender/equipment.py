"""v9 P3 — Equipment GLB models (garage pedestal / installed props).

Run:  blender -b --factory-startup -P tools/blender/equipment.py
Out:  public/models/equipment/equip_{heavy_winch,snow_chains,tow_strap,search_light,repair_kit,medical_kit}.glb

Conventions: Z up, front faces -Y (→ three +Z), metres, origin at the pedestal floor centre.
Material names are re-bound by code: orange / chrome / dark / yellow / red / white / rubber / led / amber / glass.
"""
import bpy, os, sys, math
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'equipment')
sys.path.insert(0, HERE)
import lib_modeling as lm
from mathutils import Matrix


def mats():
    return {
        'orange': lm.mat('orange', (1.0, 0.30, 0.04), rough=0.45, metal=0.3),
        'chrome': lm.mat('chrome', (0.82, 0.86, 0.92), rough=0.18, metal=0.92),
        'dark': lm.mat('dark', (0.07, 0.09, 0.13), rough=0.55, metal=0.6),
        'yellow': lm.mat('yellow', (1.0, 0.78, 0.08), rough=0.42, metal=0.35),
        'red': lm.mat('red', (0.86, 0.12, 0.1), rough=0.45, metal=0.2),
        'white': lm.mat('white', (0.96, 0.97, 0.99), rough=0.4, metal=0.1),
        'rubber': lm.mat('rubber', (0.05, 0.055, 0.065), rough=0.9),
        'led': lm.mat('led', (1, 0.97, 0.85), rough=0.2, emit=(1.0, 0.94, 0.72), emit_strength=2.6),
        'amber': lm.mat('amber', (1.0, 0.45, 0.05), rough=0.35, emit=(1.0, 0.42, 0.05), emit_strength=1.8),
        'strap': lm.mat('strap', (0.92, 0.55, 0.06), rough=0.82, emit=(0.5, 0.25, 0.02), emit_strength=0.2),
        'glass': lm.mat('glass', (0.55, 0.78, 0.92), rough=0.15, metal=0.3),
    }


def export(name, parts):
    lm.reset_scene()
    M = mats()
    objs = parts(M)
    ob = lm.join(name, objs)
    ob.name = name
    # bake the root to origin
    ob.data.transform(ob.matrix_basis)
    ob.matrix_basis = Matrix.Identity(4)
    out = os.path.join(OUT_DIR, f'{name}.glb')
    lm.export_glb(out)


def heavy_winch(M):
    o = []
    o.append(lm.box('frame', (1.25, 0.62, 0.44), (0, 0, 0.34), M['orange'], bevel=0.06, seg=2, smooth=True))
    o.append(lm.box('deck', (1.30, 0.68, 0.07), (0, 0, 0.58), M['dark'], bevel=0.02, seg=1))
    o.append(lm.cyl('drum', 0.20, 0.84, (-0.08, 0, 0.44), M['chrome'], seg=18, rot=(0, math.pi / 2, 0)))
    for i in range(5):
        o.append(lm.torus_x('wrap', 0.215, 0.032, -0.36 + i * 0.135, M['dark'], seg=16, tseg=6))
    o.append(lm.box('gear_side_l', (0.16, 0.56, 0.46), (-0.60, 0, 0.44), M['dark'], bevel=0.04, seg=1))
    o.append(lm.box('gear_side_r', (0.16, 0.56, 0.46), (0.52, 0, 0.44), M['orange'], bevel=0.04, seg=1))
    o.append(lm.cyl('motor', 0.15, 0.34, (-0.72, 0, 0.44), M['dark'], seg=14, rot=(0, math.pi / 2, 0)))
    o.append(lm.cyl('motor_cap', 0.10, 0.06, (-0.90, 0, 0.44), M['yellow'], seg=12, rot=(0, math.pi / 2, 0)))
    # fairlead rollers
    o.append(lm.box('fairlead', (0.86, 0.16, 0.20), (0.10, -0.40, 0.40), M['dark'], bevel=0.03, seg=1))
    o.append(lm.cyl('roller_top', 0.055, 0.72, (0.10, -0.44, 0.47), M['chrome'], seg=10, rot=(0, math.pi / 2, 0)))
    o.append(lm.cyl('roller_bot', 0.055, 0.72, (0.10, -0.44, 0.33), M['chrome'], seg=10, rot=(0, math.pi / 2, 0)))
    # hook + shackle
    o.append(lm.torus_y('hook', 0.11, 0.035, -0.62, M['yellow'], seg=14, tseg=7))
    o.append(lm.box('hook_shank', (0.07, 0.20, 0.07), (0.10, -0.54, 0.40), M['chrome'], bevel=0.02, seg=1))
    # warning beacon
    o.append(lm.cyl('warn_base', 0.07, 0.05, (0.50, -0.24, 0.64), M['dark'], seg=10))
    o.append(lm.ball('warn_lamp', 0.07, (0.50, -0.24, 0.71), M['amber'], seg=10))
    return o


def snow_chains(M):
    lm.reset_scene()
    Mm = mats()
    wm = {'tire': Mm['rubber'], 'rim': Mm['chrome'], 'dark': Mm['dark'], 'chain': Mm['chrome']}
    root = lm.build_wheel('snow_chain_wheel', 0.44, 0.34, wm, loc=(0, 0, 0.46), seg=20, lugs=10, chain=True, rim_up=False)
    root.name = 'wheel'
    # pull all children into one object for a clean single-mesh prop
    children = [c for c in root.children]
    for c in children:
        c.data.transform(c.matrix_basis)
        c.matrix_basis = Matrix.Identity(4)
    ob = lm.join('snow_chains', children)
    ob.name = 'snow_chains'
    bpy.data.objects.remove(root)
    out = os.path.join(OUT_DIR, 'equip_snow_chains.glb')
    lm.export_glb(out)
    return None


def tow_strap(M):
    o = []
    for i in range(4):
        t = lm.revolve_x('coil', [
            (0.0, 0.32 - i * 0.025), (0.075, 0.36 - i * 0.025), (0.0, 0.40 - i * 0.025), (-0.075, 0.36 - i * 0.025)
        ], M['strap'], seg=20, closed_profile=True, smooth=True)
        o.append(t)
    # coil rings lie flat on the pedestal: revolve_x revolves around X → rotate to horizontal
    for i, t in enumerate(o):
        t.rotation_euler = (0.0, math.radians(90 + i * 3), 0.0)
        t.location = (0.0, 0.0, 0.09 + i * 0.085)
    coil = lm.join('coils', o)
    coil.data.transform(coil.matrix_basis); coil.matrix_basis = Matrix.Identity(4)
    parts = [coil]
    parts.append(lm.torus_x('hook', 0.12, 0.045, 0.56, M['chrome'], seg=16, tseg=8))
    parts[-1].location = (0, 0, 0.10)
    parts.append(lm.torus_x('ring', 0.11, 0.04, -0.58, M['yellow'], seg=16, tseg=8))
    parts[-1].location = (0, 0, 0.10)
    parts.append(lm.box('label', (0.30, 0.12, 0.03), (0, 0, 0.42), M['white'], bevel=0.01, seg=1))
    return parts


def search_light(M):
    o = []
    o.append(lm.box('bar', (1.45, 0.22, 0.24), (0, 0, 0.48), M['dark'], bevel=0.07, seg=2, smooth=True))
    o.append(lm.box('bar_trim', (1.50, 0.25, 0.05), (0, 0, 0.60), M['orange'], bevel=0.015, seg=1))
    for dx in (-0.50, -0.17, 0.17, 0.50):
        o.append(lm.cyl('lens', 0.095, 0.10, (dx, -0.12, 0.48), M['led'], seg=16, rot=(math.pi / 2, 0, 0)))
        o.append(lm.cyl('bezel', 0.115, 0.07, (dx, -0.085, 0.48), M['chrome'], seg=16, rot=(math.pi / 2, 0, 0)))
    for dx in (-0.52, 0.52):
        o.append(lm.box('leg', (0.10, 0.22, 0.34), (dx, 0, 0.18), M['dark'], bevel=0.03, seg=1))
    return o


def repair_kit(M):
    o = []
    o.append(lm.box('box', (1.05, 0.60, 0.55), (0, 0, 0.30), M['red'], bevel=0.07, seg=2, smooth=True))
    o.append(lm.box('box_lid', (1.09, 0.64, 0.07), (0, 0, 0.56), M['dark'], bevel=0.02, seg=1))
    o.append(lm.torus_x('handle', 0.19, 0.038, 0.0, M['dark'], seg=16, tseg=8))
    o[-1].rotation_euler = (0, 0, 0); o[-1].location = (0, 0, 0.70); o[-1].scale = (1.0, 1.0, 1.0)
    o[-1].rotation_euler = (0.0, 0.0, math.radians(90))
    o.append(lm.box('latch', (0.32, 0.08, 0.09), (0, -0.32, 0.40), M['chrome'], bevel=0.02, seg=1))
    o.append(lm.box('wrench', (0.07, 0.06, 0.46), (-0.56, -0.12, 0.42), M['chrome'], bevel=0.02, seg=1, rot=(0.1, 0.18, 0)))
    o.append(lm.cyl('screwdriver', 0.04, 0.42, (0.55, -0.06, 0.42), M['glass'], seg=10, rot=(0.1, -0.2, 0)))
    for dx in (-0.36, 0.36):
        o.append(lm.box('corner', (0.12, 0.64, 0.10), (dx, 0, 0.08), M['dark'], bevel=0.03, seg=1))
    return o


def medical_kit(M):
    o = []
    o.append(lm.box('box', (0.95, 0.52, 0.60), (0, 0, 0.33), M['white'], bevel=0.08, seg=2, smooth=True))
    o.append(lm.box('cross_v', (0.16, 0.05, 0.38), (0, -0.27, 0.33), M['red'], bevel=0.02, seg=1))
    o.append(lm.box('cross_h', (0.38, 0.05, 0.16), (0, -0.27, 0.33), M['red'], bevel=0.02, seg=1))
    o.append(lm.torus_x('handle', 0.18, 0.038, 0.0, M['dark'], seg=16, tseg=8))
    o[-1].rotation_euler = (0.0, 0.0, math.radians(90)); o[-1].location = (0, 0, 0.72)
    o.append(lm.cyl('beacon_base', 0.06, 0.05, (0.34, 0, 0.66), M['dark'], seg=10))
    o.append(lm.ball('beacon', 0.075, (0.34, 0, 0.72), lm.mat('beacon', (0.95, 0.15, 0.12), rough=0.3, emit=(1.0, 0.2, 0.12), emit_strength=2.2), seg=10))
    for dx in (-0.34, 0.34):
        o.append(lm.box('latch', (0.10, 0.08, 0.14), (dx, -0.27, 0.52), M['dark'], bevel=0.02, seg=1))
    return o


def stretcher(M):
    o = []
    o.append(lm.box('canvas', (0.56, 1.80, 0.07), (0, 0, 0.36), M['orange'], bevel=0.03, seg=2, smooth=True))
    for sx in (-0.31, 0.31):
        o.append(lm.cyl('pole', 0.037, 2.10, (sx, 0, 0.36), M['chrome'], seg=10, rot=(math.pi / 2, 0, 0)))
        o.append(lm.cyl('grip', 0.05, 0.26, (sx, -0.98, 0.36), M['dark'], seg=10, rot=(math.pi / 2, 0, 0)))
        o.append(lm.cyl('grip', 0.05, 0.26, (sx, 0.98, 0.36), M['dark'], seg=10, rot=(math.pi / 2, 0, 0)))
    for sy in (-0.92, 0.0, 0.92):
        o.append(lm.box('brace', (0.68, 0.06, 0.05), (0, sy, 0.36), M['dark'], bevel=0.015, seg=1))
    for sy in (-0.55, 0.55):
        o.append(lm.box('strap', (0.60, 0.09, 0.03), (0, sy, 0.405), M['yellow'], bevel=0.01, seg=1))
    o.append(lm.box('headrest', (0.46, 0.34, 0.12), (0, 0.74, 0.42), M['white'], bevel=0.04, seg=2, smooth=True))
    return o


if __name__ == '__main__':
    os.makedirs(OUT_DIR, exist_ok=True)
    export('equip_heavy_winch', heavy_winch)
    snow_chains(mats())
    export('equip_tow_strap', tow_strap)
    export('equip_search_light', search_light)
    export('equip_repair_kit', repair_kit)
    export('equip_medical_kit', medical_kit)
    export('equip_stretcher', stretcher)
