"""Upgrade parts (升级件) — 4 级可见部件的 Blender 建模脚本 → public/models/upgrades/*.glb

Run:
  D:\\tools\\blender\\blender-4.2.3-windows-x64\\blender.exe -b --factory-startup -P tools/blender/upgrade_parts.py

Each GLB holds one node per level, built in anchor-local space (three.js +Z forward, +Y up):
  winch.glb       -> winch_lv1 .. winch_lv5       (mounted on anchor_winch)
  engine.glb      -> engine_lv2 .. engine_lv5     (mounted on anchor_engine)
  sensor.glb      -> sensor_lv2 .. sensor_lv5     (mounted on anchor_sensor)
  blade_wings.glb -> blade_wings_lv2 .. blade_wings_lv5 (mounted on blade node, x = blade lateral)
"""
import bpy, math, os, sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
from lib_modeling import mat, box, cyl, empty, join, export_glb, reset_scene, ball, torus_x, loft

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUTDIR = os.path.join(ROOT, 'public', 'models', 'upgrades')


def M():
    return {
        'body': mat('paint_body', (0.82, 0.16, 0.12), rough=0.34, metal=0.3),
        'accent': mat('paint_accent', (0.92, 0.62, 0.10), rough=0.32, metal=0.5),
        'dark': mat('dark', (0.055, 0.065, 0.09), rough=0.5, metal=0.7),
        'chrome': mat('chrome', (0.82, 0.86, 0.90), rough=0.18, metal=0.95),
        'rim': mat('rim', (0.72, 0.75, 0.79), rough=0.3, metal=0.9),
        'chain': mat('chain', (0.62, 0.66, 0.72), rough=0.35, metal=0.9),
        'blade': mat('blade', (0.95, 0.62, 0.07), rough=0.38, metal=0.6),
        'lamp': mat('lamp', (1.0, 0.97, 0.86), rough=0.2, emit=(1.0, 0.94, 0.78), emit_strength=3.0),
        'amber': mat('amber', (1.0, 0.62, 0.10), rough=0.3, emit=(1.0, 0.55, 0.08), emit_strength=3.0),
        'beacon': mat('beacon', (0.25, 0.75, 1.0), rough=0.25, metal=0.1, emit=(0.2, 0.7, 1.0), emit_strength=4.0),
        'led': mat('led', (0.13, 0.83, 0.93), rough=0.3, metal=0.1, emit=(0.02, 0.71, 0.83), emit_strength=2.4),
    }


def part(name, level, parts):
    """Build node `{name}_lv{level}` (empty) holding one joined mesh `{name}_lv{level}_mesh`.
    Every part's transform is baked into its vertices first (relative to the node origin), so the
    joined mesh sits at identity and the GLB node origin is exactly the mount anchor."""
    from mathutils import Matrix
    for o in parts:
        m = Matrix.Translation(o.location) @ o.rotation_euler.to_matrix().to_4x4()
        o.data.transform(m)
        o.location = (0, 0, 0)
        o.rotation_euler = (0, 0, 0)
    e = empty('%s_lv%d' % (name, level), (0, 0, 0), size=0.15)
    m = join('%s_lv%d_mesh' % (name, level), parts)
    m.parent = e
    m.location = (0, 0, 0)
    return e


# ============================================================================ winch.glb
def build_winch(mats):
    for lv in range(1, 6):
        r = 0.085 + 0.012 * lv            # drum radius grows with grade
        half = 0.24 + 0.012 * lv
        depth = half * 2.0
        p = []
        # drum + flanges
        p.append(cyl('drum', r, depth, (0, 0, 0), mats['chain'], seg=14, rot=(0, math.pi / 2, 0)))
        for sx in (-half, half):
            p.append(cyl('flange', r + 0.055, 0.035, (sx, 0, 0), mats['dark'], seg=14, rot=(0, math.pi / 2, 0)))
        # cable wraps (rings around the drum)
        for i in range(3 + lv):
            cx = -half + 0.05 + (depth - 0.10) * i / max(1, (2 + lv))
            p.append(torus_x('wrap', r + 0.012, 0.014, cx, mats['chain'], seg=14, tseg=5))
        # base bracket
        p.append(box('bracket', (depth + 0.16, 0.22 + 0.02 * lv, 0.07), (0, 0, -r - 0.045), mats['dark'], bevel=0.025))
        if lv >= 2:
            # side plates + guard bar
            for sx in (-half - 0.07, half + 0.07):
                p.append(box('side_plate', (0.05, 0.22 + 0.02 * lv, 0.30 + 0.03 * lv), (sx, 0, 0.04), mats['dark'], bevel=0.025))
            p.append(cyl('guard', 0.026, depth + 0.2, (0, 0.08 + 0.02 * lv, r + 0.10 + 0.015 * lv), mats['chrome'], seg=8, rot=(0, math.pi / 2, 0)))
        if lv >= 3:
            # fairlead rollers (2 vertical + 1 horizontal) on the front (+Z)
            fz = r + 0.14
            for sx in (-0.10, 0.10):
                p.append(cyl('fairlead', 0.04, 0.16, (sx, 0, fz), mats['rim'], seg=8))
            p.append(cyl('fairlead_top', 0.04, 0.30, (0, 0.10, fz), mats['rim'], seg=8, rot=(0, math.pi / 2, 0)))
            p.append(box('fairlead_mount', (0.40, 0.10, 0.06), (0, -0.02, fz + 0.06), mats['dark'], bevel=0.02))
        if lv >= 4:
            # painted cover plate + amber status lamp
            p.append(box('cover', (depth * 0.62, 0.045, 0.12), (0, -r - 0.09, 0.02), mats['accent'], bevel=0.02))
            p.append(box('status', (0.07, 0.05, 0.05), (half - 0.06, -r - 0.09, 0.02), mats['amber'], bevel=0.015))
        if lv >= 5:
            # heavy frame: gussets + top brace + extra cable wrap
            for sx in (-half - 0.02, half + 0.02):
                p.append(box('gusset', (0.06, 0.30, 0.10), (sx, 0, -r - 0.02), mats['accent'], bevel=0.02, rot=(0, 0.0, 0)))
            p.append(cyl('brace', 0.03, depth + 0.3, (0, -0.14, r + 0.14), mats['accent'], seg=8, rot=(0, math.pi / 2, 0)))
            p.append(torus_x('wrap_extra', r + 0.03, 0.02, 0.0, mats['chain'], seg=14, tseg=5))
        part('winch', lv, p)
    export_glb(os.path.join(OUTDIR, 'winch.glb'), 'winch')


# ============================================================================ engine.glb
def build_engine(mats):
    for lv in range(2, 6):
        p = []
        # intake plenum (grows with grade)
        p.append(box('plenum', (0.52 + 0.04 * lv, 0.34 + 0.03 * lv, 0.16 + 0.02 * lv), (0, 0.04, 0.04), mats['dark'], bevel=0.04))
        p.append(box('plenum_top', (0.42 + 0.04 * lv, 0.26 + 0.03 * lv, 0.05), (0, 0.04, 0.15 + 0.02 * lv), mats['accent'], bevel=0.02))
        for i in range(4):
            px = -0.21 - 0.02 * lv + (0.14 + 0.013 * lv) * i
            p.append(cyl('runner', 0.035, 0.22, (px, 0.04, -0.10), mats['chrome'], seg=8))
        # intake snorkel pipe curving to the front
        p.append(cyl('snorkel', 0.062 + 0.004 * lv, 0.52, (0, 0.24, 0.10), mats['dark'], seg=10, rot=(0.9, 0, 0)))
        p.append(cyl('snorkel_cap', 0.085 + 0.004 * lv, 0.06, (0, 0.44, 0.26), mats['chrome'], seg=10, rot=(0.9, 0, 0)))
        if lv >= 3:
            # intercooler core with fins seen from the top
            p.append(box('intercooler', (0.62, 0.26, 0.09), (0, -0.22, 0.06), mats['rim'], bevel=0.02))
            for i in range(7):
                fx = -0.27 + i * 0.09
                p.append(box('fin', (0.025, 0.24, 0.11), (fx, -0.22, 0.06), mats['dark'], bevel=0))
        if lv >= 4:
            # turbo + twin boost pipes + blow-off valve
            p.append(cyl('turbo', 0.11, 0.16, (-0.30, -0.05, 0.16), mats['chrome'], seg=12, rot=(0, math.pi / 2, 0)))
            for sx in (-0.20, 0.20):
                p.append(cyl('boost_pipe', 0.045, 0.62, (sx, -0.08, 0.22), mats['accent'], seg=8, rot=(0, math.pi / 2, 0)))
            p.append(cyl('bov', 0.045, 0.12, (0.30, -0.05, 0.26), mats['amber'], seg=8))
        if lv >= 5:
            # cold-air hood scoop + heat shield + twin fans
            p.append(box('scoop', (0.46, 0.40, 0.10), (0, 0.06, 0.28), mats['accent'], bevel=0.03, rot=(0.18, 0, 0)))
            p.append(box('scoop_mouth', (0.40, 0.05, 0.07), (0, -0.14, 0.29), mats['dark'], bevel=0.02))
            for sx in (-0.16, 0.16):
                p.append(cyl('fan', 0.085, 0.04, (sx, -0.22, 0.13), mats['dark'], seg=10))
                p.append(box('fan_blade', (0.15, 0.02, 0.03), (sx, -0.22, 0.155), mats['rim'], bevel=0, rot=(0, 0, 0.6)))
            p.append(box('heat_shield', (0.70, 0.05, 0.16), (0, 0.30, 0.26), mats['rim'], bevel=0.02))
        part('engine', lv, p)
    export_glb(os.path.join(OUTDIR, 'engine.glb'), 'engine')


# ============================================================================ sensor.glb
def build_sensor(mats):
    for lv in range(2, 6):
        p = []
        h = 0.16 + 0.07 * lv
        # mast base + pole
        p.append(cyl('base', 0.085 + 0.01 * lv, 0.07, (0, 0, 0.035), mats['dark'], seg=12))
        p.append(cyl('mast', 0.032, h, (0, 0, h / 2 + 0.03), mats['dark'], seg=8))
        # radar/sensor head
        p.append(box('head', (0.26 + 0.03 * lv, 0.16 + 0.02 * lv, 0.09), (0, 0.0, h + 0.08), mats['rim'], bevel=0.025))
        p.append(box('lens', (0.18 + 0.03 * lv, 0.03, 0.05), (0, -0.10 - 0.01 * lv, h + 0.08), mats['led'], bevel=0.015))
        if lv >= 3:
            # side flood lamps + cables
            for sx in (-0.20, 0.20):
                p.append(box('flood', (0.09, 0.09, 0.09), (sx, -0.02, h + 0.10), mats['lamp'], bevel=0.025))
            p.append(cyl('cable', 0.018, h, (0.06, 0.06, h / 2 + 0.03), mats['chain'], seg=6))
        if lv >= 4:
            # rotating radar dome + second short mast
            p.append(ball('dome', 0.10, (0, 0.06, h + 0.20), mats['accent'], seg=12))
            p.append(cyl('dome_neck', 0.035, 0.10, (0, 0.06, h + 0.12), mats['dark'], seg=8))
            p.append(cyl('mast2', 0.022, 0.34, (-0.16, 0.04, 0.20), mats['dark'], seg=6))
            p.append(ball('tip2', 0.035, (-0.16, 0.04, 0.39), mats['amber'], seg=8))
        if lv >= 5:
            # full COMMS array: dish + 4 antenna + beacon bar
            p.append(cyl('dish', 0.20, 0.05, (0.20, 0.08, h + 0.24), mats['accent'], seg=14, rot=(1.1, 0, 0.3)))
            p.append(cyl('dish_feed', 0.018, 0.16, (0.20, 0.02, h + 0.26), mats['chrome'], seg=6, rot=(1.1, 0, 0.3)))
            for i, ax in enumerate((-0.24, -0.12, 0.0, 0.12, 0.24)):
                hh = 0.30 + 0.06 * ((i * 7) % 3)
                p.append(cyl('antenna', 0.012, hh, (ax, -0.12, h + 0.06 + hh / 2), mats['chrome'], seg=6))
            p.append(box('bar', (0.62, 0.07, 0.06), (0, -0.12, h + 0.05), mats['dark'], bevel=0.02))
            p.append(box('bar_lamp', (0.50, 0.03, 0.045), (0, -0.16, h + 0.05), mats['amber'], bevel=0.015))
        part('sensor', lv, p)
    export_glb(os.path.join(OUTDIR, 'sensor.glb'), 'sensor')


# ============================================================================ blade_wings.glb
def build_wings(mats):
    # blade-local space: origin at blade node, lateral = X, width half = 1.30 (snowplow)
    for lv in range(2, 6):
        p = []
        ext = 0.16 + 0.13 * (lv - 1)          # extension per side
        for sx in (-1, 1):
            x0 = sx * 1.30
            xc = sx * (1.30 + ext / 2 - 0.02)
            # angled extension plate (curved mouldboard continuation) + vertical edges
            p.append(box('wing', (ext, 0.07, 0.66 + 0.02 * lv), (xc, -0.02, 0.20), mats['blade'], bevel=0.025, rot=(0, 0, sx * 0.22)))
            p.append(box('wing_edge', (ext + 0.02, 0.10, 0.08), (xc, -0.10, -0.15), mats['chrome'], bevel=0.025))
            p.append(box('wing_rib', (0.05, 0.05, 0.56), (sx * (1.30 + ext * 0.45), 0.06, 0.22), mats['dark'], bevel=0.015))
            # hinge bracket
            p.append(box('hinge', (0.10, 0.12, 0.12), (x0, 0.04, 0.44), mats['dark'], bevel=0.03))
            if lv >= 3:
                # hydraulic ram from blade center to wing
                p.append(cyl('ram', 0.03, 0.34 + ext * 0.6, (sx * (1.14 + ext * 0.3), 0.10, 0.30), mats['chrome'], seg=8, rot=(0, sx * 1.25, 0)))
                p.append(box('ram_mount', (0.08, 0.08, 0.10), (sx * 1.30, 0.10, 0.30), mats['dark'], bevel=0.02))
            if lv >= 4:
                # amber guide marker post at the wing tip
                p.append(cyl('marker_post', 0.02, 0.56 + 0.03 * lv, (sx * (1.30 + ext - 0.04), 0.02, 0.42), mats['dark'], seg=6))
                p.append(ball('marker', 0.05, (sx * (1.30 + ext - 0.04), 0.02, 0.70 + 0.015 * lv), mats['amber'], seg=8))
            if lv >= 5:
                # heavy snow deflector hood + reinforcement ribs
                p.append(box('deflector', (ext * 0.9, 0.30, 0.05), (xc, -0.14, 0.56), mats['accent'], bevel=0.02, rot=(0.35, 0, sx * 0.22)))
                p.append(box('rib2', (0.04, 0.05, 0.60), (sx * (1.30 + ext * 0.8), -0.05, 0.22), mats['dark'], bevel=0.015))
        part('blade_wings', lv, p)
    export_glb(os.path.join(OUTDIR, 'blade_wings.glb'), 'blade_wings')


def main():
    os.makedirs(OUTDIR, exist_ok=True)
    for fn in (build_winch, build_engine, build_sensor, build_wings):
        reset_scene()
        fn(M())
    print('[upgrade_parts] done ->', OUTDIR)


main()