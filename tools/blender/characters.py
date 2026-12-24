"""v9 P3 — Rescue worker & stranded person GLB characters with a shared skeleton + 13 clips.

Run:
  blender -b --factory-startup -P tools/blender/characters.py

Outputs:
  public/models/characters/rescue_worker.glb   (hi-vis parka, helmet, goggles, backpack)
  public/models/characters/stranded_person.glb (parka, beanie, scarf, mittens, small pack)

Skeleton (16 bones): Root, Hips, Spine, Chest, Head, UpperArm/Forearm/Hand _L/_R, Thigh/Shin/Foot _L/_R
Clips (13): Idle, Walk, Run, Crouch, AttachHook, Repair, Treat, CarryWalk, Board, Alight, Wave, Shiver, SitGround
All geometry is rigid-skinned (1 bone per part) — stylised low-poly, not placeholder boxes.
"""
import bpy, os, sys, math
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'characters')
sys.path.insert(0, HERE)
import lib_modeling as lm

FPS = 24


# --------------------------------------------------------------------------- skeleton
BONES = [
    # name, head, tail, parent
    ('Root', (0, 0, 0.0), (0, 0, 0.12), None),
    ('Hips', (0, 0, 0.95), (0, 0, 1.08), 'Root'),
    ('Spine', (0, 0, 1.08), (0, 0, 1.32), 'Hips'),
    ('Chest', (0, 0, 1.32), (0, 0, 1.52), 'Spine'),
    ('Head', (0, 0, 1.52), (0, 0, 1.80), 'Chest'),
    ('UpperArm_L', (-0.27, 0, 1.45), (-0.32, 0, 1.14), 'Chest'),
    ('Forearm_L', (-0.32, 0, 1.14), (-0.36, 0, 0.88), 'UpperArm_L'),
    ('Hand_L', (-0.36, 0, 0.88), (-0.37, 0, 0.74), 'Forearm_L'),
    ('UpperArm_R', (0.27, 0, 1.45), (0.32, 0, 1.14), 'Chest'),
    ('Forearm_R', (0.32, 0, 1.14), (0.36, 0, 0.88), 'UpperArm_R'),
    ('Hand_R', (0.36, 0, 0.88), (0.37, 0, 0.74), 'Forearm_R'),
    ('Thigh_L', (-0.12, 0, 0.93), (-0.13, 0, 0.50), 'Hips'),
    ('Shin_L', (-0.13, 0, 0.50), (-0.13, 0, 0.10), 'Thigh_L'),
    ('Foot_L', (-0.13, 0, 0.10), (-0.13, -0.20, 0.05), 'Shin_L'),
    ('Thigh_R', (0.12, 0, 0.93), (0.13, 0, 0.50), 'Hips'),
    ('Shin_R', (0.13, 0, 0.50), (0.13, 0, 0.10), 'Thigh_R'),
    ('Foot_R', (0.13, 0, 0.10), (0.13, -0.20, 0.05), 'Shin_R'),
]


def build_armature():
    arm_data = bpy.data.armatures.new('RigData')
    arm = bpy.data.objects.new('Armature', arm_data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, head, tail, parent in BONES:
        b = arm_data.edit_bones.new(name)
        b.head = head
        b.tail = tail
        b.roll = 0.0
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
        eb[name] = b
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return arm


# --------------------------------------------------------------------------- body parts (rigid per bone)
def _mk_parts(variant: str):
    """Returns list of (object, bone, material)."""
    worker = variant == 'worker'
    m_coat = lm.mat('coat', (1.0, 0.25, 0.03), rough=0.62)                      # hi-vis rescue orange (paintable by code)
    m_stripe = lm.mat('stripe', (0.97, 0.90, 0.35), rough=0.4, emit=(0.98, 0.86, 0.2), emit_strength=0.35)
    m_pants = lm.mat('pants', (0.06, 0.09, 0.15), rough=0.86)
    m_boots = lm.mat('boots', (0.12, 0.07, 0.04), rough=0.84)
    m_glove = lm.mat('glove', (0.95, 0.78, 0.10), rough=0.78) if not worker else lm.mat('glove', (0.05, 0.07, 0.11), rough=0.72)
    m_skin = lm.mat('skin', (0.99, 0.82, 0.66), rough=0.62)
    m_helmet = lm.mat('helmet', (0.97, 0.78, 0.10), rough=0.34, metal=0.22) if worker else lm.mat('beanie', (0.95, 0.74, 0.12), rough=0.86)
    m_dark = lm.mat('dark', (0.04, 0.06, 0.10), rough=0.5, metal=0.44)
    m_pack = lm.mat('pack', (0.07, 0.10, 0.15), rough=0.7)
    m_lens = lm.mat('lens', (0.30, 0.62, 0.85), rough=0.15, metal=0.3, emit=(0.3, 0.65, 0.95), emit_strength=0.45)
    m_scarf = lm.mat('scarf', (0.84, 0.15, 0.15), rough=0.82)
    m_white = lm.mat('white', (0.95, 0.96, 0.98), rough=0.85)

    parts = []
    def add(ob, bone):
        parts.append((ob, bone))
        return ob

    # pelvis + torso
    add(lm.box('pelvis', (0.36, 0.25, 0.20), (0, 0, 0.95), m_pants, bevel=0.06, seg=2, smooth=True), 'Hips')
    add(lm.box('belly', (0.40, 0.27, 0.26), (0, 0, 1.19), m_coat, bevel=0.08, seg=2, smooth=True), 'Spine')
    add(lm.box('belt', (0.415, 0.285, 0.065), (0, 0, 1.075), m_stripe, bevel=0.02, seg=1), 'Spine')
    add(lm.box('chest', (0.45, 0.29, 0.27), (0, 0, 1.42), m_coat, bevel=0.09, seg=2, smooth=True), 'Chest')
    add(lm.box('band_hi', (0.465, 0.305, 0.07), (0, 0, 1.375), m_stripe, bevel=0.02, seg=1), 'Chest')
    add(lm.box('band_sh', (0.20, 0.31, 0.07), (0, 0, 1.44), m_stripe, bevel=0.02, seg=1), 'Chest')

    # head + headgear
    add(lm.ball('head', 0.155, (0, 0, 1.665), m_skin, seg=14), 'Head')
    add(lm.ball('nose', 0.035, (0, -0.15, 1.65), m_skin, seg=8), 'Head')
    if worker:
        add(lm.ball('helmet', 0.178, (0, 0.01, 1.715), m_helmet, seg=14), 'Head')
        add(lm.cyl('helmet_brim', 0.20, 0.035, (0, -0.03, 1.71), m_helmet, seg=14, rot=(0.12, 0, 0)), 'Head')
        add(lm.box('goggles', (0.27, 0.07, 0.095), (0, -0.135, 1.675), m_dark, bevel=0.025, seg=1), 'Head')
        add(lm.box('goggle_lens', (0.22, 0.03, 0.065), (0, -0.172, 1.675), m_lens, bevel=0.012, seg=1), 'Head')
        add(lm.box('lamp', (0.09, 0.06, 0.06), (0, -0.155, 1.79), lm.mat('lamp', (1, 0.97, 0.8), emit=(1, 0.94, 0.66), emit_strength=2.6), bevel=0.015, seg=1), 'Head')
        # rescue backpack + rolled blanket
        add(lm.box('backpack', (0.36, 0.20, 0.42), (0, 0.245, 1.33), m_pack, bevel=0.06, seg=2, smooth=True), 'Chest')
        add(lm.cyl('pack_roll', 0.085, 0.40, (0, 0.26, 1.585), lm.mat('roll', (0.85, 0.16, 0.12), rough=0.75), seg=10, rot=(0, math.pi / 2, 0)), 'Chest')
        add(lm.box('pack_stripe', (0.375, 0.025, 0.06), (0, 0.35, 1.30), m_stripe, bevel=0.0, seg=1), 'Chest')
    else:
        add(lm.ball('beanie', 0.172, (0, 0.012, 1.72), m_helmet, seg=14), 'Head')
        add(lm.cyl('beanie_cuff', 0.174, 0.07, (0, 0.008, 1.70), m_white, seg=14), 'Head')
        add(lm.ball('pom', 0.06, (0, 0.01, 1.90), m_white, seg=8), 'Head')
        add(lm.cyl('scarf', 0.165, 0.10, (0, 0, 1.53), m_scarf, seg=14), 'Chest')
        add(lm.box('scarf_tail', (0.09, 0.05, 0.30), (0.10, -0.15, 1.40), m_scarf, bevel=0.02, seg=1), 'Chest')
        add(lm.box('small_pack', (0.30, 0.15, 0.32), (0, 0.22, 1.32), m_pack, bevel=0.05, seg=2, smooth=True), 'Chest')
        add(lm.box('pack_stripe', (0.31, 0.02, 0.05), (0, 0.30, 1.36), m_stripe, bevel=0.0, seg=1), 'Chest')

    # arms (hang down, slightly out) — coat, reflective cuff, glove
    for side, sx in (('L', -1.0), ('R', 1.0)):
        add(lm.box('upperarm_' + side, (0.135, 0.155, 0.33), (sx * 0.295, 0, 1.295), m_coat, bevel=0.05, seg=2, smooth=True), 'UpperArm_' + side)
        add(lm.box('armband_' + side, (0.147, 0.167, 0.055), (sx * 0.302, 0, 1.20), m_stripe, bevel=0.015, seg=1), 'UpperArm_' + side)
        add(lm.box('forearm_' + side, (0.115, 0.135, 0.27), (sx * 0.34, 0, 1.01), m_coat, bevel=0.04, seg=2, smooth=True), 'Forearm_' + side)
        add(lm.box('cuff_' + side, (0.127, 0.147, 0.05), (sx * 0.352, 0, 0.905), m_stripe, bevel=0.015, seg=1), 'Forearm_' + side)
        add(lm.box('hand_' + side, (0.105, 0.12, 0.135), (sx * 0.37, -0.005, 0.805), m_glove if worker else m_glove, bevel=0.04, seg=2, smooth=True), 'Hand_' + side)

    # legs — snow pants tucked into boots
    for side, sx in (('L', -1.0), ('R', 1.0)):
        add(lm.box('thigh_' + side, (0.165, 0.19, 0.44), (sx * 0.125, 0, 0.705), m_pants, bevel=0.06, seg=2, smooth=True), 'Thigh_' + side)
        add(lm.box('shin_' + side, (0.145, 0.17, 0.40), (sx * 0.13, 0, 0.30), m_pants, bevel=0.05, seg=2, smooth=True), 'Shin_' + side)
        add(lm.box('boot_' + side, (0.165, 0.33, 0.17), (sx * 0.13, -0.065, 0.085), m_boots, bevel=0.05, seg=2, smooth=True), 'Foot_' + side)
        add(lm.box('boot_cuff_' + side, (0.17, 0.185, 0.07), (sx * 0.13, 0, 0.185), m_white if not worker else m_dark, bevel=0.03, seg=1), 'Foot_' + side)

    return parts


def build_body(arm, variant):
    parts = _mk_parts(variant)
    objs = []
    for ob, bone in parts:
        # bake transform into vertices, then weight 100% to one bone
        ob.data.transform(ob.matrix_basis)
        ob.matrix_basis = Matrix.Identity(4)
        vg = ob.vertex_groups.new(name=bone)
        vg.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
        objs.append(ob)
    body = lm.join('body', objs)
    body.name = 'body'
    # merge duplicate materials by name (join keeps slots; dedupe harmless)
    mod = body.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm
    body.parent = arm
    return body


# --------------------------------------------------------------------------- animation helpers
def _bone_rest3(arm, name):
    return arm.data.bones[name].matrix_local.to_3x3()


def wrot(arm, bone, rots):
    """Set pose-bone rotation from a list of WORLD-space (axis, radians) rotations."""
    pb = arm.pose.bones[bone]
    M = _bone_rest3(arm, bone)
    R = Matrix.Identity(3)
    for axis, ang in rots:
        R = Matrix.Rotation(ang, 3, axis) @ R
    pb.rotation_quaternion = (M.inverted() @ R @ M).to_quaternion()


def wloc(arm, bone, vec):
    pb = arm.pose.bones[bone]
    M = _bone_rest3(arm, bone)
    pb.location = M.inverted() @ Vector(vec)


def _reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)


def K(arm, frame, rots=None, locs=None, frame_end=None, loop=True):
    """Keyframe a full pose. `rots`: bone -> [(axis, angle)...]; `locs`: bone -> (x,y,z) world offset.
    Bones not mentioned are reset to rest for this keyframe."""
    _reset_pose(arm)
    for bone, r in (rots or {}).items():
        wrot(arm, bone, r)
    for bone, v in (locs or {}).items():
        wloc(arm, bone, v)
    for pb in arm.pose.bones:
        pb.keyframe_insert('rotation_quaternion', frame=frame)
        pb.keyframe_insert('location', frame=frame)


X, Y, Z = 'X', 'Y', 'Z'


def make_actions(arm):
    bpy.context.view_layer.objects.active = arm
    if arm.animation_data is None:
        arm.animation_data_create()

    def new_action(name):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        return act

    # ---------------- Idle (48f loop, 2.0s): breathing + weight shift
    new_action('Idle')
    K(arm, 0, {'Chest': [(X, -0.02)], 'UpperArm_L': [(Y, -0.05)], 'UpperArm_R': [(Y, 0.05)]})
    K(arm, 24, {'Chest': [(X, 0.035)], 'Spine': [(X, 0.015)], 'Head': [(X, 0.02)], 'UpperArm_L': [(Y, -0.09), (X, 0.04)], 'UpperArm_R': [(Y, 0.09), (X, 0.04)]})
    K(arm, 48, {'Chest': [(X, -0.02)], 'UpperArm_L': [(Y, -0.05)], 'UpperArm_R': [(Y, 0.05)]})

    # ---------------- Walk (20f loop, 0.833s)
    def walk_pose(sign, amp=1.0, arms_forward=0.0):
        f, b = -0.55 * sign * amp, 0.5 * sign * amp
        return {
            'Thigh_L': [(X, f)], 'Shin_L': [(X, 0.35 * amp if sign < 0 else 0.12 * amp)],
            'Thigh_R': [(X, b)], 'Shin_R': [(X, 0.35 * amp if sign > 0 else 0.12 * amp)],
            'UpperArm_L': [(X, -f * 0.8 - arms_forward)], 'UpperArm_R': [(X, -b * 0.8 - arms_forward)],
            'Forearm_L': [(X, -0.28 - arms_forward * 0.2)], 'Forearm_R': [(X, -0.28 - arms_forward * 0.2)],
            'Chest': [(X, -0.06)], 'Head': [(X, 0.04)],
        }
    new_action('Walk')
    K(arm, 0, walk_pose(1), {'Hips': (0, 0, -0.02)})
    K(arm, 10, walk_pose(-1), {'Hips': (0, 0, 0.015)})
    K(arm, 20, walk_pose(1), {'Hips': (0, 0, -0.02)})

    # ---------------- Run (14f loop, 0.583s)
    new_action('Run')
    K(arm, 0, walk_pose(1, 1.45), {'Hips': (0, 0, 0.03)})
    K(arm, 7, walk_pose(-1, 1.45), {'Hips': (0, 0, 0.07)})
    K(arm, 14, walk_pose(1, 1.45), {'Hips': (0, 0, 0.03)})

    # ---------------- Crouch (24f loop): low ready stance
    crouch = {
        'Thigh_L': [(X, -1.15)], 'Shin_L': [(X, 1.9)], 'Foot_L': [(X, -0.6)],
        'Thigh_R': [(X, -1.15)], 'Shin_R': [(X, 1.9)], 'Foot_R': [(X, -0.6)],
        'Spine': [(X, -0.32)], 'Chest': [(X, -0.12)], 'Head': [(X, 0.35)],
        'UpperArm_L': [(X, -0.55)], 'UpperArm_R': [(X, -0.55)],
        'Forearm_L': [(X, -0.6)], 'Forearm_R': [(X, -0.6)],
    }
    new_action('Crouch')
    K(arm, 0, crouch, {'Hips': (0, 0.06, -0.40)})
    K(arm, 12, {**crouch, 'Chest': [(X, -0.17)]}, {'Hips': (0, 0.06, -0.415)})
    K(arm, 24, crouch, {'Hips': (0, 0.06, -0.40)})

    # ---------------- AttachHook (29f = 1.208s): kneel, grab cable, yank
    new_action('AttachHook')
    K(arm, 0, {'Spine': [(X, -0.1)], 'UpperArm_L': [(X, -0.2)], 'UpperArm_R': [(X, -0.2)]})
    reach = {
        'Thigh_L': [(X, -0.95)], 'Shin_L': [(X, 1.6)], 'Foot_L': [(X, -0.55)],
        'Thigh_R': [(X, -0.35)], 'Shin_R': [(X, 1.35)], 'Foot_R': [(X, -0.5)],
        'Spine': [(X, -0.48)], 'Chest': [(X, -0.2)], 'Head': [(X, 0.3)],
        'UpperArm_L': [(X, -1.35), (Y, -0.15)], 'UpperArm_R': [(X, -1.35), (Y, 0.15)],
        'Forearm_L': [(X, -0.35)], 'Forearm_R': [(X, -0.35)],
    }
    K(arm, 8, reach, {'Hips': (0, -0.02, -0.34)})
    yank = {
        'Thigh_L': [(X, -0.9)], 'Shin_L': [(X, 1.55)], 'Foot_L': [(X, -0.55)],
        'Thigh_R': [(X, -0.3)], 'Shin_R': [(X, 1.3)], 'Foot_R': [(X, -0.5)],
        'Spine': [(X, -0.2)], 'Chest': [(X, 0.08)], 'Head': [(X, 0.12)],
        'UpperArm_L': [(X, -0.55), (Y, -0.1)], 'UpperArm_R': [(X, -0.55), (Y, 0.1)],
        'Forearm_L': [(X, -1.25)], 'Forearm_R': [(X, -1.25)],
    }
    K(arm, 18, yank, {'Hips': (0, 0.10, -0.30)})
    K(arm, 24, reach, {'Hips': (0, -0.02, -0.34)})
    K(arm, 29, {'Spine': [(X, -0.1)], 'UpperArm_L': [(X, -0.2)], 'UpperArm_R': [(X, -0.2)]})

    # ---------------- Repair (24f loop): kneel + wrench crank with right arm
    kneel = {
        'Thigh_L': [(X, -1.25)], 'Shin_L': [(X, 1.95)], 'Foot_L': [(X, -0.65)],
        'Thigh_R': [(X, 0.15)], 'Shin_R': [(X, 1.7)], 'Foot_R': [(X, -0.4)],
        'Spine': [(X, -0.35)], 'Chest': [(X, -0.15)], 'Head': [(X, 0.3)],
        'UpperArm_L': [(X, -0.9)], 'Forearm_L': [(X, -0.7)], 'Hand_L': [(Z, 0.3)],
        'UpperArm_R': [(X, -1.15)], 'Forearm_R': [(X, -0.75)],
    }
    new_action('Repair')
    K(arm, 0, {**kneel, 'UpperArm_R': [(X, -1.15)], 'Forearm_R': [(X, -0.75)]}, {'Hips': (0, 0.05, -0.46)})
    K(arm, 8, {**kneel, 'Spine': [(X, -0.22)], 'UpperArm_R': [(X, -0.85)], 'Forearm_R': [(X, -1.25)]}, {'Hips': (0, 0.05, -0.43)})
    K(arm, 16, {**kneel, 'Spine': [(X, -0.38)], 'UpperArm_R': [(X, -1.2)], 'Forearm_R': [(X, -0.6)]}, {'Hips': (0, 0.05, -0.46)})
    K(arm, 24, {**kneel, 'UpperArm_R': [(X, -1.15)], 'Forearm_R': [(X, -0.75)]}, {'Hips': (0, 0.05, -0.46)})

    # ---------------- Treat (24f loop): kneeling first aid / chest compressions
    new_action('Treat')
    kneel2 = {
        'Thigh_L': [(X, -1.3), (Y, -0.12)], 'Shin_L': [(X, 2.0)], 'Foot_L': [(X, -0.65)],
        'Thigh_R': [(X, -1.3), (Y, 0.12)], 'Shin_R': [(X, 2.0)], 'Foot_R': [(X, -0.65)],
        'Head': [(X, 0.45)],
    }
    K(arm, 0, {**kneel2, 'Spine': [(X, -0.45)], 'Chest': [(X, -0.18)],
               'UpperArm_L': [(X, -1.15), (Y, -0.2)], 'UpperArm_R': [(X, -1.15), (Y, 0.2)],
               'Forearm_L': [(X, -0.35)], 'Forearm_R': [(X, -0.35)]}, {'Hips': (0, 0.04, -0.46)})
    K(arm, 12, {**kneel2, 'Spine': [(X, -0.3)], 'Chest': [(X, -0.05)],
                'UpperArm_L': [(X, -0.95), (Y, -0.2)], 'UpperArm_R': [(X, -0.95), (Y, 0.2)],
                'Forearm_L': [(X, -0.75)], 'Forearm_R': [(X, -0.75)]}, {'Hips': (0, 0.04, -0.42)})
    K(arm, 24, {**kneel2, 'Spine': [(X, -0.45)], 'Chest': [(X, -0.18)],
                'UpperArm_L': [(X, -1.15), (Y, -0.2)], 'UpperArm_R': [(X, -1.15), (Y, 0.2)],
                'Forearm_L': [(X, -0.35)], 'Forearm_R': [(X, -0.35)]}, {'Hips': (0, 0.04, -0.46)})

    # ---------------- CarryWalk (22f loop): walking with both arms forward holding stretcher
    new_action('CarryWalk')
    K(arm, 0, walk_pose(1, 0.8, arms_forward=1.05), {'Hips': (0, 0, -0.02)})
    K(arm, 11, walk_pose(-1, 0.8, arms_forward=1.05), {'Hips': (0, 0, 0.015)})
    K(arm, 22, walk_pose(1, 0.8, arms_forward=1.05), {'Hips': (0, 0, -0.02)})

    # ---------------- Board (15f, 0.625s): step up into the cab
    new_action('Board')
    K(arm, 0, {'Spine': [(X, -0.1)]})
    K(arm, 7, {'Thigh_R': [(X, -1.15)], 'Shin_R': [(X, 1.25)], 'Thigh_L': [(X, 0.15)],
               'Spine': [(X, -0.3)], 'UpperArm_L': [(X, -0.9)], 'UpperArm_R': [(X, -0.9)], 'Forearm_L': [(X, -0.4)], 'Forearm_R': [(X, -0.4)]},
      {'Hips': (0, 0, 0.22)})
    K(arm, 15, {'Spine': [(X, -0.05)]}, {'Hips': (0, 0, 0.30)})

    # ---------------- Alight (15f, 0.625s): step down out of the cab
    new_action('Alight')
    K(arm, 0, {'Spine': [(X, -0.15)]}, {'Hips': (0, 0, 0.30)})
    K(arm, 7, {'Thigh_L': [(X, -0.85)], 'Shin_L': [(X, 0.9)], 'Thigh_R': [(X, 0.1)],
               'Spine': [(X, -0.25)], 'UpperArm_L': [(X, -0.5)], 'UpperArm_R': [(X, -0.5)]},
      {'Hips': (0, 0, 0.12)})
    K(arm, 15, {'Spine': [(X, -0.05)]}, {'Hips': (0, 0, 0.0)})

    # ---------------- Wave (24f loop): right arm up waving for help
    new_action('Wave')
    base_wave = {'UpperArm_L': [(X, 0.1), (Y, -0.06)], 'Forearm_L': [(X, -0.15)], 'Chest': [(Z, -0.08)]}
    K(arm, 0, {**base_wave, 'UpperArm_R': [(Y, -2.35), (X, -0.2)], 'Forearm_R': [(Y, -0.45)], 'Hand_R': [(Y, -0.2)]})
    K(arm, 12, {**base_wave, 'UpperArm_R': [(Y, -2.35), (X, -0.2)], 'Forearm_R': [(Y, 0.45)], 'Hand_R': [(Y, 0.2)]})
    K(arm, 24, {**base_wave, 'UpperArm_R': [(Y, -2.35), (X, -0.2)], 'Forearm_R': [(Y, -0.45)], 'Hand_R': [(Y, -0.2)]})

    # ---------------- Shiver (16f loop): hugging arms, trembling
    shiver = {
        'Spine': [(X, -0.14)], 'Chest': [(X, -0.1)], 'Head': [(X, 0.22)],
        'UpperArm_L': [(X, -0.85), (Y, 0.35)], 'UpperArm_R': [(X, -0.85), (Y, -0.35)],
        'Forearm_L': [(X, -1.5), (Z, -0.5)], 'Forearm_R': [(X, -1.5), (Z, 0.5)],
        'Thigh_L': [(X, -0.12)], 'Thigh_R': [(X, -0.12)], 'Shin_L': [(X, 0.24)], 'Shin_R': [(X, 0.24)],
    }
    new_action('Shiver')
    K(arm, 0, shiver, {'Hips': (0, 0, -0.04)})
    K(arm, 4, {**shiver, 'Chest': [(X, -0.1), (Z, 0.07)], 'Head': [(X, 0.22), (Z, -0.06)]}, {'Hips': (0.015, 0, -0.05)})
    K(arm, 8, shiver, {'Hips': (0, 0, -0.04)})
    K(arm, 12, {**shiver, 'Chest': [(X, -0.1), (Z, -0.07)], 'Head': [(X, 0.22), (Z, 0.06)]}, {'Hips': (-0.015, 0, -0.05)})
    K(arm, 16, shiver, {'Hips': (0, 0, -0.04)})

    # ---------------- SitGround (48f loop): collapsed in the snow, legs out, trembling
    sit = {
        'Spine': [(X, -0.22)], 'Chest': [(X, -0.12)], 'Head': [(X, 0.15)],
        'Thigh_L': [(X, -1.48), (Y, -0.12)], 'Shin_L': [(X, 1.15)], 'Foot_L': [(X, -0.3)],
        'Thigh_R': [(X, -1.48), (Y, 0.12)], 'Shin_R': [(X, 1.1)], 'Foot_R': [(X, -0.3)],
        'UpperArm_L': [(X, 0.35), (Y, 0.25)], 'UpperArm_R': [(X, 0.35), (Y, -0.25)],
        'Forearm_L': [(X, -0.45)], 'Forearm_R': [(X, -0.45)],
    }
    new_action('SitGround')
    K(arm, 0, sit, {'Hips': (0, 0.02, -0.78)})
    K(arm, 24, {**sit, 'Chest': [(X, -0.12), (Z, 0.06)], 'Head': [(X, 0.2), (Z, -0.05)]}, {'Hips': (0.01, 0.02, -0.79)})
    K(arm, 48, sit, {'Hips': (0, 0.02, -0.78)})

    arm.animation_data.action = None
    _reset_pose(arm)


def build_variant(variant, out_path):
    lm.reset_scene()
    bpy.context.scene.render.fps = FPS
    arm = build_armature()
    body = build_body(arm, variant)
    make_actions(arm)
    # bake nothing; export skinned mesh + all actions as named clips
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_materials='EXPORT',
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_force_sampling=True,
        export_skins=True,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )
    tris = 0
    body.data.calc_loop_triangles()
    tris = len(body.data.loop_triangles)
    print(f"[export] {out_path} variant={variant} tris={tris} bones={len(arm.data.bones)} actions={len(bpy.data.actions)} clips={sorted(a.name for a in bpy.data.actions)}")


if __name__ == '__main__':
    os.makedirs(OUT_DIR, exist_ok=True)
    build_variant('worker', os.path.join(OUT_DIR, 'rescue_worker.glb'))
    build_variant('stranded', os.path.join(OUT_DIR, 'stranded_person.glb'))