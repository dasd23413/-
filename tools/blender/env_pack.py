"""
v14 P4 — Blender 4.2.3 环境资产包（GLB）生成脚本
Run: blender -b --factory-startup -P tools/blender/env_pack.py
输出: public/models/env/env_*.glb（docs/model-spec.md §7–§9 命名/材质/预算契约）
每个资产：单 Empty 根节点（原点=地面接触中心，+Z 前向），子 Mesh 按材质分 primitive。
三角面不足下限的资产自动加 SIMPLE 细分一级（×4）。
"""
import bpy, bmesh, math, os, json, random
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "public", "models", "env")
os.makedirs(OUT, exist_ok=True)
META = os.path.join(ROOT, "docs", "v14", "env-blender-meta.json")

MATS = {}

COLORS = {
    "mat_snow_ground": ((0.90, 0.93, 0.98, 1), 0.88, 0.0),
    "mat_rock": ((0.36, 0.39, 0.44, 1), 0.92, 0.0),
    "mat_rock_snowcap": ((0.94, 0.96, 0.99, 1), 0.84, 0.0),
    "mat_bark": ((0.24, 0.16, 0.10, 1), 0.95, 0.0),
    "mat_needle": ((0.13, 0.34, 0.22, 1), 0.86, 0.0),
    "mat_needle_deep": ((0.07, 0.22, 0.15, 1), 0.88, 0.0),
    "mat_needle_cap": ((0.93, 0.95, 0.98, 1), 0.82, 0.0),
    "mat_wood_plank": ((0.42, 0.27, 0.15, 1), 0.82, 0.0),
    "mat_wood_log": ((0.30, 0.19, 0.11, 1), 0.88, 0.0),
    "mat_roof_snow": ((0.93, 0.95, 0.98, 1), 0.80, 0.0),
    "mat_metal_painted": ((0.40, 0.44, 0.49, 1), 0.55, 0.6),
    "mat_metal_rust": ((0.44, 0.27, 0.18, 1), 0.82, 0.3),
    "mat_warning_stripe": ((0.95, 0.45, 0.08, 1), 0.55, 0.0),
    "mat_glass_warm": ((1.0, 0.80, 0.42, 1), 0.25, 0.0),
    "mat_glass_cold": ((0.62, 0.78, 0.92, 1), 0.18, 0.1),
    "mat_light_amber": ((1.0, 0.62, 0.10, 1), 0.30, 0.0),
    "mat_light_red": ((0.95, 0.12, 0.10, 1), 0.30, 0.0),
    "mat_wreck_paint": ((0.80, 0.82, 0.86, 1), 0.45, 0.3),
    "mat_rubber": ((0.06, 0.06, 0.07, 1), 0.92, 0.0),
    "mat_chrome": ((0.75, 0.78, 0.82, 1), 0.25, 0.9),
}
EMISSIVE = {"mat_glass_warm": (1.0, 0.62, 0.25), "mat_light_amber": (1.0, 0.55, 0.1), "mat_light_red": (1.0, 0.1, 0.08)}


def get_mat(name):
    if name in MATS:
        return MATS[name]
    col, rough, metal = COLORS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = col
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if name in EMISSIVE:
        e = EMISSIVE[name]
        b.inputs["Emission Color"].default_value = (e[0], e[1], e[2], 1)
        b.inputs["Emission Strength"].default_value = 0.6
    MATS[name] = m
    return m


PARTS = []  # (obj) current asset parts


def add_mesh(name, bm, mat_name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = rot
    ob.scale = scale
    me.materials.append(get_mat(mat_name))
    PARTS.append(ob)
    return ob


def box(mat, sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    return add_mesh("box", bm, mat, loc, rot)


def cyl(mat, r1, r2, h, seg=8, loc=(0, 0, 0), rot=(0, 0, 0), caps=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r2, radius2=r1, depth=h)
    return add_mesh("cyl", bm, mat, (loc[0], loc[1] + h * 0.5 if rot == (0, 0, 0) else loc[1], loc[2]), rot)


def ico(mat, r, sub=2, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), wobble=0.0, seed=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    rnd = random.Random(seed)
    if wobble > 0:
        for v in bm.verts:
            n = 1.0 + wobble * (math.sin(v.co.x * 3.7 + seed) * math.cos(v.co.z * 3.1 + seed * 1.3) + 0.5 * math.sin(v.co.y * 5.1 + seed))
            v.co *= n
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return add_mesh("ico", bm, mat, loc, rot)


def tiered(mat, profile, seg, wobble=0.0, phase=0.0, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), cap_top=False):
    """profile: [(t(0..1 height), radius)] 自下而上；wobble 让针叶/雪檐呈星形波浪。"""
    bm = bmesh.new()
    h = profile[-1][0] or 1.0
    rings = []
    for ri, (t, r) in enumerate(profile):
        ring = []
        n = max(3, seg)
        for i in range(n):
            a = (i / n) * math.tau + (phase if ri % 2 == 0 else phase + math.pi / n)
            rr = r * (1.0 + wobble * math.sin(i * 2.7 + ri * 1.3 + phase))
            ring.append(bm.verts.new((math.cos(a) * rr, t, math.sin(a) * rr)))
        rings.append(ring)
    for ri in range(len(rings) - 1):
        a, b = rings[ri], rings[ri + 1]
        n = len(a)
        for i in range(n):
            j = (i + 1) % n
            if profile[ri + 1][1] <= 1e-4:
                bm.faces.new((a[i], a[j], b[ri]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_top and profile[-1][1] > 1e-4:
        bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh("tiered", bm, mat, loc, rot, scale)


def tri_count(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def finish(asset, min_tris, max_tris, post_scale=1.0, lod_target=0):
    """合并为单 mesh（按材质分 primitive），三角化并按预算细分/减面，落地 minY=0，挂 Empty 根并导出。
    lod_target>0 时：主体减到 80%，并追加 `<asset>__lod` 低模节点（远景/路边实例用），总 tris 仍计入预算。"""
    global PARTS
    bpy.ops.object.select_all(action="DESELECT")
    for o in PARTS:
        o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = f"{asset}__body"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    def apply_mod(mod):
        bpy.ops.object.modifier_apply(modifier=mod.name)

    tm = body.modifiers.new("tri", "TRIANGULATE")
    apply_mod(tm)
    tris = tri_count([body])
    levels = 0
    while tris < min_tris and levels < 2:
        mod = body.modifiers.new("dense", "SUBSURF")
        mod.subdivision_type = "SIMPLE"
        mod.levels = 1
        mod.render_levels = 1
        apply_mod(mod)
        tm = body.modifiers.new("tri", "TRIANGULATE")
        apply_mod(tm)
        tris = tri_count([body])
        levels += 1
    if tris > max_tris:
        target = max(min_tris + 2, min(max_tris - 2, int(max_tris * 0.88)))
        dec = body.modifiers.new("dec", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = target / tris
        dec.use_collapse_triangulate = True
        apply_mod(dec)
        tris = tri_count([body])
    # 落地：整体平移使 minY = 0
    ys = [v.co.y for v in body.data.vertices]
    dy = min(ys)
    if abs(dy) > 1e-6:
        for v in body.data.vertices:
            v.co.y -= dy
        body.data.update()
    # 脚本内部以 +Y 作为高度轴，转成 Blender Z-up（y'=z, z'=-y），导出 glTF 后即为 Y-up 高度
    for v in body.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        v.co.x, v.co.y, v.co.z = x, -z, y
        if post_scale != 1.0:
            v.co.x *= post_scale; v.co.y *= post_scale; v.co.z *= post_scale
    body.data.update()
    lod_obj = None
    if lod_target > 0:
        db = body.modifiers.new("dec_body", "DECIMATE")
        db.decimate_type = "COLLAPSE"
        db.ratio = 0.8
        db.use_collapse_triangulate = True
        apply_mod(db)
        tris = tri_count([body])
        lod_obj = body.copy()
        lod_obj.data = body.data.copy()
        bpy.context.collection.objects.link(lod_obj)
        bpy.ops.object.select_all(action="DESELECT")
        lod_obj.select_set(True)
        bpy.context.view_layer.objects.active = lod_obj
        dl = lod_obj.modifiers.new("dec_lod", "DECIMATE")
        dl.decimate_type = "COLLAPSE"
        dl.ratio = max(0.02, lod_target / max(1, tris))
        dl.use_collapse_triangulate = True
        apply_mod(dl)
        lod_obj.name = f"{asset}__lod"
        lod_obj.data.name = f"{asset}__lod"
        tris += tri_count([lod_obj])
    xs = [v.co.x for v in body.data.vertices]; ys = [v.co.y for v in body.data.vertices]; zs = [v.co.z for v in body.data.vertices]
    miny = min(zs); maxy = max(zs); minx = min(xs); maxx = max(xs); minz = min(ys); maxz = max(ys)  # Blender Z-up: 高度 = Z
    root = bpy.data.objects.new(asset, None)
    bpy.context.collection.objects.link(root)
    body.parent = root
    if lod_obj:
        lod_obj.parent = root
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True); body.select_set(True)
    if lod_obj:
        lod_obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    path = os.path.join(OUT, f"{asset}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True)
    info = {
        "file": f"{asset}.glb", "tris": tris, "subdiv": levels,
        "minY": round(miny, 3), "maxY": round(maxy, 3), "height": round(maxy - miny, 3),
        "widthX": round(maxx - minx, 3), "depthZ": round(maxz - minz, 3),
        "inBudget": min_tris <= tris <= max_tris and abs(miny) <= 0.05,
    }
    print(f"[env_pack] {asset}: tris={tris} h={info['height']} minY={info['minY']} ok={info['inBudget']}")
    for o in list(bpy.context.collection.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    PARTS = []
    return info


# =============================================================== builders
def build_spruce(asset, height, radius, tiers, seed, deep_first=True):
    rnd = random.Random(seed)
    cyl("mat_bark", radius * 0.09, radius * 0.19, height * 0.62, seg=8, loc=(0, 0, 0))
    # snow skirt
    tiered("mat_needle_cap", [(0.0, radius * 0.78), (0.55, radius * 0.5), (1.0, radius * 0.12), (1.05, 0.0)], 10, wobble=0.10, phase=rnd.random() * 6, loc=(0, 0, 0), scale=(1, 1, 1))
    y = height * 0.10
    span = height * 0.78
    for k in range(tiers):
        t = k / max(1, tiers - 1)
        r = radius * (1.0 - 0.62 * t) * (0.94 + 0.1 * rnd.random())
        th = (span / tiers) * 1.55
        y0 = y + t * span * 0.92
        matname = "mat_needle_deep" if (k % 2 == 0) == deep_first else "mat_needle"
        ph = rnd.random() * 6.28
        slow = 0.13
        tiered(matname, [(0.0, r), (0.42, r * 0.66), (0.78, r * 0.34), (1.0, 0.0)], 10, wobble=slow, phase=ph,
               loc=(0, y0, 0), scale=(1, th, 1))
        # snow shelf perched on each tier
        sr = r * 0.72
        tiered("mat_needle_cap", [(0.0, sr), (0.35, sr * 0.86), (0.62, sr * 0.36), (0.72, 0.0)], 8, wobble=0.16, phase=ph + 0.7,
               loc=(0, y0 + th * 0.30, 0), scale=(1, th * 0.62, 1))
    # top spire snow cap
    tiered("mat_needle_cap", [(0.0, radius * 0.22), (0.5, radius * 0.14), (1.0, 0.0)], 6, wobble=0.05, loc=(0, y + span * 0.92 - 0.05, 0), scale=(1, height * 0.14, 1))


def build_tree_dead():
    rnd = random.Random(7)
    tiered("mat_bark", [(0.0, 0.34), (0.08, 0.24), (0.4, 0.19), (0.75, 0.14), (1.0, 0.08)], 8, wobble=0.08, loc=(0, 0, 0), scale=(1, 6.2, 1))
    for i in range(6):
        t = 0.35 + i * 0.1
        ang = i * 2.2 + rnd.random()
        ln = 1.3 - i * 0.12
        rot = (rnd.uniform(0.6, 1.05), 0, ang)
        tiered("mat_bark", [(0.0, 0.10), (0.5, 0.07), (1.0, 0.02)], 5, loc=(math.cos(ang) * 0.12, 6.2 * t, math.sin(ang) * 0.12), rot=rot, scale=(1, ln, 1))
        # twigs
        for j in range(2):
            a2 = ang + rnd.uniform(-0.9, 0.9)
            tiered("mat_bark", [(0.0, 0.045), (1.0, 0.012)], 4, loc=(math.cos(ang) * (0.12 + ln * 0.5 * math.sin(rot[0])), 6.2 * t + ln * 0.5 * math.cos(rot[0]), math.sin(ang) * (0.12 + ln * 0.5 * math.sin(rot[0]))), rot=(rot[0] + 0.5, 0, a2), scale=(1, ln * 0.6, 1))
    ico("mat_roof_snow", 0.34, sub=1, loc=(0, 0.12, 0), scale=(1.4, 0.5, 1.4), wobble=0.12, seed=3)


def build_bush():
    rnd = random.Random(11)
    ico("mat_needle_deep", 0.62, sub=1, loc=(0, 0.45, 0), scale=(1.25, 0.85, 1.15), wobble=0.18, seed=5)
    ico("mat_needle", 0.48, sub=1, loc=(0.42, 0.38, 0.18), scale=(1.1, 0.8, 1.0), wobble=0.2, seed=9)
    ico("mat_roof_snow", 0.52, sub=1, loc=(0.05, 0.72, 0.0), scale=(1.25, 0.55, 1.15), wobble=0.16, seed=13)
    for i in range(3):
        a = i * 2.1 + 0.4
        tiered("mat_bark", [(0.0, 0.05), (1.0, 0.012)], 4, loc=(math.cos(a) * 0.22, 0.05, math.sin(a) * 0.22), rot=(rnd.uniform(-0.4, 0.4), 0, a), scale=(1, 0.7, 1))


def build_rock(asset, sx, sy, sz, seed):
    ico("mat_rock", 1.0, sub=2, loc=(0, sy * 0.72, 0), scale=(sx, sy, sz), wobble=0.22, seed=seed)
    ico("mat_rock_snowcap", 1.0, sub=1, loc=(0.02 * sx, sy * 1.18, -0.02 * sz), scale=(sx * 0.78, sy * 0.34, sz * 0.78), wobble=0.15, seed=seed + 3)


def build_snow_mound(seed, w, h, d, lumps=2):
    rnd = random.Random(seed)
    ico("mat_snow_ground", 1.0, sub=2, loc=(0, h * 0.42, 0), scale=(w, h * 0.62, d), wobble=0.14, seed=seed)
    for i in range(lumps):
        a = rnd.random() * 6.28
        rr = 0.35 + rnd.random() * 0.2
        ico("mat_snow_ground", 1.0, sub=1, loc=(math.cos(a) * w * rr, h * 0.28, math.sin(a) * d * rr), scale=(w * 0.5, h * 0.5, d * 0.5), wobble=0.18, seed=seed + i)


def build_cabin():
    W, D, H = 5.0, 4.0, 3.0
    # log walls: horizontal logs on four sides
    for side, (lx, lz, ln, rot) in enumerate([(0, -D / 2, W, 0), (0, D / 2, W, 0), (-W / 2, 0, D, math.pi / 2), (W / 2, 0, D, math.pi / 2)]):
        for k in range(7):
            y = 0.28 + k * (H - 0.2) / 6
            cyl("mat_wood_log", 0.20, 0.20, ln, seg=6, loc=(lx, 0, lz), rot=(0, rot, math.pi / 2))
            # reposition: cylinder along X
            PARTS[-1].location = (lx - math.cos(rot) * ln / 2 if True else lx, y - 0.0, lz + math.sin(rot) * ln / 2)
            PARTS[-1].rotation_euler = (0, math.pi / 2, rot)
            PARTS[-1].location = (lx - math.cos(rot) * ln / 2, y, lz - math.sin(rot) * ln / 2)
    # floor / foundation
    box("mat_rock", W + 0.5, 0.5, D + 0.5, loc=(0, 0.2, 0))
    # gables (two triangles as thin boxes rotated 45°)
    for sz in (-1, 1):
        box("mat_wood_plank", W, 1.35, 0.14, loc=(0, H + 0.6, sz * (D / 2 - 0.12)))
    # roof: two slabs + snow layer
    ang = 0.62
    for sz in (-1, 1):
        box("mat_wood_plank", W + 0.9, 0.14, 2.9, loc=(0, H + 1.32, sz * 1.24), rot=(sz * ang, 0, 0))
        box("mat_roof_snow", W + 1.0, 0.30, 2.8, loc=(0, H + 1.56, sz * 1.20), rot=(sz * ang, 0, 0))
    # chimney
    box("mat_rock", 0.7, 1.7, 0.7, loc=(1.5, H + 1.2, 0.8))
    box("mat_roof_snow", 0.85, 0.24, 0.85, loc=(1.5, H + 2.15, 0.8))
    # door + porch
    box("mat_wood_plank", 0.95, 1.85, 0.12, loc=(-0.8, 1.2, -D / 2 - 0.20))
    box("mat_wood_plank", 2.4, 0.16, 1.2, loc=(-0.4, 0.12, -D / 2 - 0.7), rot=(0.12, 0, 0))
    for px in (-1.5, 0.7):
        cyl("mat_wood_log", 0.11, 0.13, 2.2, seg=6, loc=(px, 0, -D / 2 - 1.25))
    box("mat_roof_snow", 2.7, 0.2, 1.5, loc=(-0.4, 2.45, -D / 2 - 0.75), rot=(0.1, 0, 0))
    box("mat_wood_log", 0.12, 0.12, 1.6, loc=(-0.8, 0.3, -D / 2 - 0.9))
    # warm windows
    for wx, wz, ww, wh in [(1.2, -D / 2 - 0.10, 1.0, 0.9), (W / 2 + 0.10, 0.2, 0.9, 0.9), (-W / 2 - 0.10, 0.0, 0.9, 0.9)]:
        isx = abs(wx) > W / 2 - 0.01
        box("mat_glass_warm", 0.10 if isx else ww, wh, ww if isx else 0.10, loc=(wx, 1.75, wz))
        box("mat_wood_plank", 0.14 if isx else ww + 0.24, 0.12, ww + 0.24 if isx else 0.14, loc=(wx, 1.22, wz))
        box("mat_roof_snow", 0.3 if isx else ww + 0.3, 0.16, ww + 0.3 if isx else 0.3, loc=(wx, 2.25, wz))
    # logs pile beside cabin
    for i in range(4):
        for j in range(3 - (i // 2)):
            cyl("mat_wood_log", 0.14, 0.14, 0.9, seg=6, loc=(W / 2 + 0.9, 0.14 + j * 0.27, 1.0 + i * 0.28), rot=(0, 0, math.pi / 2))
            PARTS[-1].rotation_euler = (0, 0, math.pi / 2)
            PARTS[-1].location = (W / 2 + 0.55, 0.14 + j * 0.27, 0.9 + i * 0.3)


def build_lookout_tower():
    H = 8.2
    # four tapered legs
    for sx in (-1, 1):
        for sz in (-1, 1):
            tiered("mat_metal_painted", [(0.0, 0.14), (0.35, 0.12), (0.7, 0.10), (1.0, 0.085)], 5, loc=(sx * 1.15, 0, sz * 1.15), rot=(sz * 0.055, sx * 0.055, 0), scale=(1, H, 1))
    # cross braces & horizontal tie beams
    for level in range(5):
        y = 0.8 + level * (H - 1.2) / 4
        s = 1.15 - level * 0.055
        box("mat_metal_painted", s * 2.05, 0.10, 0.10, loc=(0, y, s))
        box("mat_metal_painted", s * 2.05, 0.10, 0.10, loc=(0, y, -s))
        box("mat_metal_painted", 0.10, 0.10, s * 2.05, loc=(s, y, 0))
        box("mat_metal_painted", 0.10, 0.10, s * 2.05, loc=(-s, y, 0))
        if level < 4:
            y2 = 0.8 + (level + 1) * (H - 1.2) / 4
            s2 = s - 0.055
            for sx in (-1, 1):
                box("mat_metal_rust", 0.08, 0.08, math.hypot(y2 - y, s - s2) * 1.6, loc=(sx * (s + s2) / 2, (y + y2) / 2, s), rot=(0, sx * 0.62, 0))
                box("mat_metal_rust", 0.08, 0.08, math.hypot(y2 - y, s - s2) * 1.6, loc=(sx * (s + s2) / 2, (y + y2) / 2, -s), rot=(0, -sx * 0.62, 0))
                box("mat_metal_rust", math.hypot(y2 - y, s - s2) * 1.6, 0.08, 0.08, loc=(s, (y + y2) / 2, sx * ((s + s2) / 2)), rot=(sx * 0.62, 0, 0))
    # platform + cabin
    box("mat_wood_plank", 3.4, 0.16, 3.4, loc=(0, H, 0))
    box("mat_wood_plank", 2.5, 1.9, 2.5, loc=(0, H + 1.05, 0))
    for k in range(4):
        side = k * math.pi / 2
        cx, cz = math.sin(side) * 1.27, math.cos(side) * 1.27
        box("mat_glass_warm", 1.5 if k % 2 == 0 else 0.10, 0.85, 0.10 if k % 2 == 0 else 1.5, loc=(cx, H + 1.2, cz))
        box("mat_wood_plank", 2.5 if k % 2 == 0 else 0.14, 0.14, 0.14 if k % 2 == 0 else 2.5, loc=(cx, H + 0.62, cz))
        box("mat_wood_plank", 2.5 if k % 2 == 0 else 0.14, 0.14, 0.14 if k % 2 == 0 else 2.5, loc=(cx, H + 1.92, cz))
    # roof pyramid (2 stacked cones) + snow
    r = 2.35
    tiered("mat_metal_painted", [(0.0, r), (0.5, r * 0.62), (1.0, 0.0)], 4, loc=(0, H + 2.65, 0), rot=(0, math.pi / 4, 0), scale=(1, 0.9, 1))
    tiered("mat_roof_snow", [(0.0, r * 1.02), (0.45, r * 0.64), (0.8, r * 0.22), (1.0, 0.0)], 4, loc=(0, H + 2.86, 0), rot=(0, math.pi / 4, 0), scale=(1, 0.62, 1))
    # railing posts around platform
    for sx in (-1, 1):
        for sz in (-1, 1):
            box("mat_metal_painted", 0.09, 0.95, 0.09, loc=(sx * 1.62, H + 0.5, sz * 1.62))
        for t in (-0.55, 0.55):
            box("mat_metal_painted", 0.08, 0.90, 0.08, loc=(sx * 1.62, H + 0.5, t))
            box("mat_metal_painted", 0.08, 0.90, 0.08, loc=(t, H + 0.5, sx * 1.62))
    # ladder
    for sx in (-0.28, 0.28):
        tiered("mat_metal_rust", [(0.0, 0.045), (1.0, 0.045)], 5, loc=(sx, 0, -1.75), rot=(0.10, 0, 0), scale=(1, H + 0.2, 1))
    for i in range(18):
        box("mat_metal_rust", 0.56, 0.05, 0.05, loc=(0, 0.5 + i * 0.44, -1.68 - i * 0.044))
    # snow berm at base
    ico("mat_snow_ground", 1.0, sub=1, loc=(0.4, 0.18, 0.5), scale=(1.9, 0.42, 1.7), wobble=0.14, seed=4)


def build_cable_tower():
    H = 10.4
    # A-frame legs
    for sx in (-1, 1):
        tiered("mat_metal_painted", [(0.0, 0.20), (0.4, 0.16), (0.75, 0.13), (1.0, 0.10)], 5, loc=(sx * 1.25, 0, 0), rot=(0, sx * -0.072, 0), scale=(1, H, 1))
    for sx in (-1, 1):
        tiered("mat_metal_painted", [(0.0, 0.12), (1.0, 0.08)], 5, loc=(0, 0, sx * 1.15), rot=(sx * -0.09, 0, 0), scale=(1, H * 0.86, 1))
    # cross bracing
    for lv in range(6):
        y = 1.1 + lv * (H - 2.2) / 5
        w = 1.25 - lv * 0.085
        box("mat_metal_painted", w * 2.05, 0.11, 0.11, loc=(0, y, 0))
        box("mat_metal_painted", 0.11, 0.11, w * 1.85, loc=(0, y, 0))
        if lv < 5:
            y2 = 1.1 + (lv + 1) * (H - 2.2) / 5
            w2 = w - 0.085
            for sx in (-1, 1):
                box("mat_metal_rust", 0.085, 0.085, math.hypot(y2 - y, w - w2) * 1.85, loc=(sx * (w + w2) / 2, (y + y2) / 2, 0), rot=(0, sx * 0.45, 0))
    # cross-arm with sheave wheels + snow
    box("mat_metal_painted", 4.8, 0.20, 0.34, loc=(0, H - 0.35, 0))
    for ax in (-1.9, -0.75, 0.75, 1.9):
        cyl("mat_metal_painted", 0.42, 0.42, 0.16, seg=10, loc=(ax - 0.08, H - 0.05, 0), rot=(0, math.pi / 2, 0))
        PARTS[-1].location = (ax - 0.08, H - 0.05, 0)
        box("mat_metal_rust", 0.10, 0.75, 0.10, loc=(ax, H - 0.55, 0))
    box("mat_roof_snow", 4.7, 0.22, 0.42, loc=(0, H - 0.12, 0))
    ico("mat_roof_snow", 1.0, sub=1, loc=(0.1, H + 0.06, 0), scale=(2.1, 0.18, 0.3), wobble=0.08, seed=2)
    # warning lights
    sphere = None
    for sx in (-2.35, 2.35):
        ico("mat_light_red", 0.14, sub=1, loc=(sx, H - 0.16, 0))
    # base snow
    ico("mat_snow_ground", 1.0, sub=1, loc=(0, 0.16, 0), scale=(1.9, 0.4, 1.7), wobble=0.12, seed=6)


def build_utility_pole():
    H = 7.4
    tiered("mat_wood_log", [(0.0, 0.17), (0.5, 0.15), (1.0, 0.11)], 8, loc=(0, 0, 0), scale=(1, H, 1))
    box("mat_wood_log", 2.1, 0.14, 0.14, loc=(0, H - 0.75, 0))
    box("mat_wood_log", 1.4, 0.12, 0.12, loc=(0, H - 1.25, 0))
    for ax in (-0.85, -0.3, 0.3, 0.85):
        cyl("mat_glass_cold", 0.075, 0.09, 0.26, seg=6, loc=(ax, H - 0.68, 0))
    cyl("mat_metal_painted", 0.28, 0.32, 0.30, seg=8, loc=(0.5, H - 1.9, 0))
    box("mat_metal_rust", 0.5, 0.55, 0.42, loc=(0.5, H - 1.72, 0))
    box("mat_roof_snow", 0.60, 0.10, 0.52, loc=(0.5, H - 1.42, 0))
    ico("mat_roof_snow", 1.0, sub=1, loc=(0, 0.16, 0), scale=(0.95, 0.32, 0.9), wobble=0.14, seed=5)
    # climbing pegs
    for i in range(8):
        box("mat_metal_painted", 0.30, 0.05, 0.05, loc=(0.20 if i % 2 == 0 else -0.20, 1.6 + i * 0.55, 0))


def build_bridge():
    L = 14.0
    W = 4.2
    # deck planks
    n = 20
    for i in range(n):
        box("mat_wood_plank", W, 0.14, L / n - 0.05, loc=(0, 0.86 + 0.03 * math.sin(i), -L / 2 + (i + 0.5) * L / n))
    # snow dusting on deck ends
    for z in (-L / 2 + 1.2, L / 2 - 1.2):
        box("mat_roof_snow", W * 0.92, 0.10, 1.6, loc=(0, 1.0, z))
    # side stringers
    for sx in (-1, 1):
        box("mat_wood_log", 0.28, 0.34, L, loc=(sx * (W / 2 - 0.2), 0.66, 0))
        # rail: posts + top rail + mid rail + diagonal braces
        for i in range(8):
            z = -L / 2 + 0.4 + i * (L - 0.8) / 7
            box("mat_wood_log", 0.16, 1.25, 0.16, loc=(sx * (W / 2 - 0.12), 1.58, z))
            box("mat_roof_snow", 0.24, 0.10, 0.24, loc=(sx * (W / 2 - 0.12), 2.24, z))
        box("mat_wood_plank", 0.14, 0.12, L, loc=(sx * (W / 2 - 0.12), 2.12, 0))
        box("mat_wood_plank", 0.10, 0.10, L, loc=(sx * (W / 2 - 0.12), 1.62, 0))
        box("mat_wood_plank", 0.10, 0.10, L, loc=(sx * (W / 2 - 0.12), 1.18, 0))
    # trestle piers + cross braces
    for z in (-4.2, 0.0, 4.2):
        for sx in (-1, 1):
            tiered("mat_wood_log", [(0.0, 0.24), (0.5, 0.20), (1.0, 0.18)], 6, loc=(sx * 1.45, 0, z), scale=(1, 0.82, 1))
        box("mat_wood_log", 3.2, 0.18, 0.18, loc=(0, 0.42, z))
        box("mat_wood_plank", 0.14, 0.14, 3.1, loc=(0, 0.44, z), rot=(0, 0, 0.0))
        box("mat_wood_plank", 3.3, 0.14, 0.14, loc=(0, 0.68, z + 0.6), rot=(0, 0.62, 0))
    # ice at abutments
    for z in (-L / 2 + 0.3, L / 2 - 0.3):
        box("mat_rock", W + 0.6, 0.9, 1.1, loc=(0, 0.4, z + (0.4 if z < 0 else -0.4)))


def build_wreck(kind):
    """sedan / suv / van / truck — mat_wreck_paint 车漆 + 车窗 + 轮胎 + 顶部积雪。"""
    dims = {
        "sedan": dict(L=4.4, W=1.9, bodyH=0.72, cabinL=2.2, cabinH=0.62, hood=1.1, wheelR=0.36, roofIdx=0.5),
        "suv": dict(L=4.8, W=2.0, bodyH=0.9, cabinL=2.7, cabinH=0.72, hood=1.0, wheelR=0.42, roofIdx=0.5),
        "van": dict(L=5.2, W=2.1, bodyH=1.25, cabinL=3.8, cabinH=0.82, hood=0.5, wheelR=0.40, roofIdx=0.58),
        "truck": dict(L=6.4, W=2.3, bodyH=1.0, cabinL=2.0, cabinH=0.95, hood=1.2, wheelR=0.52, roofIdx=0.45),
    }[kind]
    L, W, bH, cL, cH, hood, wr = dims["L"], dims["W"], dims["bodyH"], dims["cabinL"], dims["cabinH"], dims["hood"], dims["wheelR"]
    # wheels (4 or 6 for truck)
    zs = [-L / 2 + 1.0, L / 2 - 1.1] + ([L / 2 - 2.3] if kind == "truck" else [])
    for z in zs:
        for sx in (-1, 1):
            cyl("mat_rubber", wr, wr, 0.28, seg=12, loc=(sx * (W / 2 - 0.14), wr, z), rot=(0, math.pi / 2, 0))
            PARTS[-1].location = (sx * (W / 2 - 0.02) - 0.14, wr, z)
            PARTS[-1].rotation_euler = (0, math.pi / 2, 0)
            cyl("mat_chrome", wr * 0.55, wr * 0.55, 0.30, seg=10, loc=(sx * (W / 2 - 0.02) - 0.15, wr, z), rot=(0, math.pi / 2, 0))
            PARTS[-1].location = (sx * (W / 2 - 0.01) - 0.15, wr, z)
            PARTS[-1].rotation_euler = (0, math.pi / 2, 0)
    # lower body (slightly sunk into snow, tilted pose applied by runtime)
    baseY = wr * 1.35
    box("mat_wreck_paint", W, bH, L, loc=(0, baseY + bH * 0.32, 0))
    # hood / front
    box("mat_wreck_paint", W * 0.94, bH * 0.55, hood, loc=(0, baseY + bH * 0.44, L / 2 - hood / 2 - 0.05))
    box("mat_chrome", W * 0.96, 0.24, 0.22, loc=(0, baseY + bH * 0.12, L / 2 + 0.06))
    # cabin + roof
    cabZ = (L / 2 - hood) - cL / 2
    box("mat_wreck_paint", W * 0.90, cH, cL, loc=(0, baseY + bH * 0.68 + cH * 0.5, cabZ))
    box("mat_wreck_paint", W * 0.86, 0.16, cL * 0.92, loc=(0, baseY + bH * 0.68 + cH + 0.05, cabZ))
    # glass: windshield, rear, sides
    box("mat_glass_cold", W * 0.82, cH * 0.68, 0.10, loc=(0, baseY + bH * 0.68 + cH * 0.52, cabZ + cL / 2 + 0.01), rot=(-0.42, 0, 0))
    box("mat_glass_cold", W * 0.80, cH * 0.62, 0.10, loc=(0, baseY + bH * 0.68 + cH * 0.52, cabZ - cL / 2 - 0.01), rot=(0.35, 0, 0))
    for sx in (-1, 1):
        box("mat_glass_cold", 0.08, cH * 0.55, cL * 0.72, loc=(sx * (W * 0.45 + 0.01), baseY + bH * 0.68 + cH * 0.55, cabZ))
    # lights
    for sx in (-1, 1):
        box("mat_light_amber", 0.34, 0.20, 0.10, loc=(sx * W * 0.34, baseY + bH * 0.46, L / 2 + 0.06))
        box("mat_light_red", 0.30, 0.20, 0.10, loc=(sx * W * 0.36, baseY + bH * 0.50, -L / 2 - 0.03))
    # roof snow load + hood drift
    ico("mat_roof_snow", 1.0, sub=2, loc=(0, baseY + bH * 0.68 + cH + 0.26, cabZ), scale=(W * 0.46, 0.26, cL * 0.50), wobble=0.12, seed=8)
    ico("mat_roof_snow", 1.0, sub=1, loc=(0, baseY + bH * 0.66, L / 2 - hood * 0.5), scale=(W * 0.42, 0.16, hood * 0.42), wobble=0.16, seed=11)
    # snow skirt around chassis
    ico("mat_snow_ground", 1.0, sub=1, loc=(0, 0.20, 0), scale=(W * 0.62, 0.30, L * 0.56), wobble=0.12, seed=4)


def build_barricade():
    W = 2.1
    for sx in (-1, 1):
        box("mat_metal_rust", 0.10, 1.15, 0.10, loc=(sx * W * 0.42, 0.58, 0.0), rot=(0, 0, sx * 0.16))
        box("mat_metal_rust", 0.10, 0.10, 0.85, loc=(sx * W * 0.42, 0.06, 0.0), rot=(0, 0, 0))
    for i, y in enumerate((0.55, 0.80, 1.05)):
        for k in range(6):
            matname = "mat_warning_stripe" if (k + i) % 2 == 0 else "mat_roof_snow"
            box(matname, W / 6, 0.18, 0.09, loc=(-W / 2 + (k + 0.5) * W / 6, y, 0.0))
    ico("mat_light_amber", 0.10, sub=1, loc=(0, 1.28, 0))
    ico("mat_snow_ground", 1.0, sub=1, loc=(0, 0.10, 0), scale=(1.15, 0.16, 0.42), wobble=0.14, seed=3)


def build_signpost():
    cyl("mat_wood_log", 0.09, 0.12, 1.35, seg=8, loc=(0, 0, 0))
    box("mat_warning_stripe", 0.95, 0.50, 0.08, loc=(0.12, 1.16, 0.07), rot=(0, 0, 0.06))
    box("mat_metal_painted", 0.84, 0.40, 0.09, loc=(0.12, 1.16, 0.065), rot=(0, 0, 0.06))
    box("mat_roof_snow", 0.92, 0.12, 0.18, loc=(0.12, 1.40, 0.05), rot=(0, 0, 0.06))
    box("mat_metal_painted", 0.72, 0.22, 0.07, loc=(-0.05, 0.86, 0.02), rot=(0, 0, -0.08))
    ico("mat_snow_ground", 1.0, sub=1, loc=(0, 0.10, 0), scale=(0.42, 0.20, 0.42), wobble=0.14, seed=2)


def build_crate():
    s = 0.78
    box("mat_wood_plank", s, s, s, loc=(0, s / 2, 0))
    for sx in (-1, 1):
        box("mat_wood_log", 0.10, s, 0.10, loc=(sx * s * 0.42, s / 2, s * 0.46))
        box("mat_wood_log", 0.10, s, 0.10, loc=(sx * s * 0.42, s / 2, -s * 0.46))
    box("mat_wood_log", s, 0.10, 0.10, loc=(0, s * 0.86, s * 0.46))
    box("mat_wood_log", s, 0.10, 0.10, loc=(0, s * 0.14, s * 0.46))
    box("mat_wood_log", s, 0.10, 0.10, loc=(0, s * 0.86, -s * 0.46))
    box("mat_warning_stripe", 0.24, 0.20, 0.02, loc=(0, s * 0.6, s / 2 + 0.01))
    ico("mat_roof_snow", 1.0, sub=1, loc=(0, s + 0.05, 0), scale=(s * 0.44, 0.12, s * 0.44), wobble=0.10, seed=5)


def build_barrel():
    r = 0.30
    tiered("mat_metal_painted", [(0.0, r), (0.18, r), (0.22, r * 0.94), (0.5, r * 0.94), (0.54, r), (0.74, r), (0.78, r * 0.94), (1.0, r * 0.94)], 10, loc=(0, 0, 0), scale=(1, 0.86, 1), cap_top=True)
    tiered("mat_metal_rust", [(0.0, r * 1.02), (0.5, r * 1.02), (1.0, r * 1.02)], 10, loc=(0, 0.26, 0), scale=(1, 0.05, 1))
    tiered("mat_metal_rust", [(0.0, r * 1.02), (0.5, r * 1.02), (1.0, r * 1.02)], 10, loc=(0, 0.58, 0), scale=(1, 0.05, 1))
    tiered("mat_warning_stripe", [(0.0, r * 0.95), (1.0, r * 0.95)], 10, loc=(0, 0.40, 0), scale=(1, 0.10, 1))
    ico("mat_roof_snow", 1.0, sub=1, loc=(0, 0.90, 0), scale=(r * 0.86, 0.10, r * 0.86), wobble=0.10, seed=6)


# =============================================================== run
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    metas = {}

    def run(asset, fn, lo, hi, post_scale=1.0, lod_target=0):
        global PARTS
        PARTS = []
        fn()
        metas[asset] = finish(asset, lo, hi, post_scale, lod_target)

    run("env_tree_spruce_a", lambda: build_spruce("a", 7.4, 2.35, 5, 1), 900, 1600, lod_target=240)
    run("env_tree_spruce_b", lambda: build_spruce("b", 8.8, 2.75, 6, 2, deep_first=False), 900, 1600, lod_target=240)
    run("env_tree_spruce_c", lambda: build_spruce("c", 9.8, 2.15, 6, 3), 900, 1600, lod_target=240)
    run("env_tree_dead", build_tree_dead, 500, 900)
    run("env_bush_snow", build_bush, 250, 500)
    run("env_rock_a", lambda: build_rock("a", 1.05, 0.78, 0.92, 1), 300, 900)
    run("env_rock_b", lambda: build_rock("b", 1.35, 1.35, 1.15, 2), 300, 900)
    run("env_rock_c", lambda: build_rock("c", 1.85, 0.92, 1.45, 3), 300, 900)
    run("env_snow_mound_a", lambda: build_snow_mound(1, 2.4, 1.15, 1.8, 2), 250, 600)
    run("env_snow_mound_b", lambda: build_snow_mound(2, 3.1, 1.55, 2.2, 2), 250, 600)
    run("env_cabin_a", build_cabin, 1500, 3000, post_scale=0.76)
    run("env_lookout_tower", build_lookout_tower, 1800, 3200, post_scale=0.88)
    run("env_cable_tower", build_cable_tower, 1400, 2600)
    run("env_utility_pole", build_utility_pole, 300, 600)
    run("env_bridge_wood", build_bridge, 1600, 2800)
    for k in ("sedan", "suv", "van", "truck"):
        run(f"env_wreck_{k}", lambda k=k: build_wreck(k), 1200, 2600)
    run("env_barricade", build_barricade, 200, 500)
    run("env_signpost", build_signpost, 200, 500)
    run("env_crate", build_crate, 150, 350, post_scale=0.90)
    run("env_barrel", build_barrel, 150, 350, post_scale=0.88)

    with open(META, "w", encoding="utf-8") as f:
        json.dump({"when": "2026-12-24", "generator": "tools/blender/env_pack.py", "assets": metas}, f, indent=2)
    ok = sum(1 for m in metas.values() if m["inBudget"])
    print(f"[env_pack] DONE {len(metas)} assets, in-budget {ok}/{len(metas)}")


main()