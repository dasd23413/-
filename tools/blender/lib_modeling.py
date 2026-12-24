"""Reusable procedural *modeling* helpers for Snow Rescue vehicle assets (Blender 4.2 bpy).

Conventions (Blender space, exported with +Y up so glTF/three gets +Z forward):
  - vehicle FRONT faces -Y in Blender  (→ +Z in three.js)
  - vehicle UP is +Z in Blender        (→ +Y in three.js)
  - units: metres

All geometry goes through real modeling ops (lofted superellipse sections,
lathe/revolve, bevel (bmesh), solidify, boolean-free clean topology) so the
exported assets are proper meshes, not boxes glued together at runtime.
"""
import bpy, bmesh, math
from mathutils import Vector


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, alpha=1.0):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit is not None:
        b.inputs["Emission Color"].default_value = (emit[0], emit[1], emit[2], 1.0)
        b.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = 'BLEND'
    return m


def _finish_mesh(name, me, material, smooth=False):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if material is not None:
        me.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    me.update()
    return me


def _new_obj(name, me):
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


# --------------------------------------------------------------------------- loft along Y (superellipse sections)
def loft(name, stations, material, seg=24, smooth=True, cap=True):
    """stations: [{y, hw, zb, zt, n?, x?}] — superellipse cross-section in X-Z extruded along Y."""
    verts = []
    faces = []
    for st in stations:
        y = st['y']; hw = st['hw']; zb = st['zb']; zt = st['zt']
        n = st.get('n', 3.4); xo = st.get('x', 0.0)
        zc = (zb + zt) * 0.5; hz = (zt - zb) * 0.5
        for i in range(seg):
            t = 2.0 * math.pi * i / seg
            c = math.cos(t); s = math.sin(t)
            x = xo + math.copysign(abs(c) ** (2.0 / n), c) * hw
            z = zc + math.copysign(abs(s) ** (2.0 / n), s) * hz
            verts.append((x, y, z))
    nr = len(stations)
    for r in range(nr - 1):
        for i in range(seg):
            a = r * seg + i
            b = r * seg + (i + 1) % seg
            c = (r + 1) * seg + (i + 1) % seg
            d = (r + 1) * seg + i
            faces.append((a, b, c, d))
    if cap:
        faces.append(tuple(range(seg - 1, -1, -1)))
        faces.append(tuple((nr - 1) * seg + i for i in range(seg)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me = _finish_mesh(name, me, material, smooth)
    return _new_obj(name, me)


# --------------------------------------------------------------------------- loft along X (rings of arbitrary points)
def loft_rings(name, rings, material, closed_ring=True, cap=True, smooth=False):
    """rings: list of equal-length point lists [(x,y,z)...]; extruded in ring order."""
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = []
    for r in range(len(rings) - 1):
        for i in range(n if closed_ring else n - 1):
            a = r * n + i
            b = r * n + (i + 1) % n
            c = (r + 1) * n + (i + 1) % n
            d = (r + 1) * n + i
            faces.append((a, b, c, d))
    if cap and closed_ring:
        faces.append(tuple(range(n - 1, -1, -1)))
        faces.append(tuple((len(rings) - 1) * n + i for i in range(n)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me = _finish_mesh(name, me, material, smooth)
    return _new_obj(name, me)


# --------------------------------------------------------------------------- revolve around X axis (tire / rim / rings)
def revolve_x(name, profile, material, seg=24, closed_profile=True, smooth=True):
    """profile: [(a, r)] where a = position along X, r = radius. Revolved around X."""
    rings = []
    for (a, r) in profile:
        ring = []
        for i in range(seg):
            t = 2.0 * math.pi * i / seg
            ring.append((a, r * math.cos(t), r * math.sin(t)))
        rings.append(ring)
    n = seg
    verts = [p for ring in rings for p in ring]
    faces = []
    npf = len(profile)
    wrap = npf if closed_profile else npf - 1
    for r in range(wrap):
        r2 = (r + 1) % npf
        for i in range(n):
            a = r * n + i; b = r * n + (i + 1) % n
            c = r2 * n + (i + 1) % n; d = r2 * n + i
            faces.append((a, b, c, d))
    if not closed_profile:
        faces.append(tuple(range(n - 1, -1, -1)))
        faces.append(tuple((npf - 1) * n + i for i in range(n)))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me = _finish_mesh(name, me, material, smooth)
    return _new_obj(name, me)


# --------------------------------------------------------------------------- beveled box (bmesh)
def box(name, size, loc, material, bevel=0.025, seg=2, rot=None, smooth=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.42),
            offset_type='OFFSET', segments=seg, profile=0.5, affect='EDGES',
        )
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = _new_obj(name, me)
    ob.location = loc
    if rot is not None:
        ob.rotation_euler = rot
    return ob


# --------------------------------------------------------------------------- cylinder along Z (rotate to taste)
def cyl(name, r, depth, loc, material, seg=16, rot=None, r2=None, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=(r if r2 is None else r2), depth=depth)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = _new_obj(name, me)
    ob.location = loc
    if rot is not None:
        ob.rotation_euler = rot
    return ob


# --------------------------------------------------------------------------- wheel arch (arc strip with rectangular section)
def arch(name, xc, yc, zc, r_in, r_out, half_t, a0, a1, material, steps=10):
    rings = []
    for i in range(steps + 1):
        a = a0 + (a1 - a0) * i / steps
        c = math.cos(a); s = math.sin(a)
        ring = [
            (xc - half_t, yc + r_in * c, zc + r_in * s),
            (xc + half_t, yc + r_in * c, zc + r_in * s),
            (xc + half_t, yc + r_out * c, zc + r_out * s),
            (xc - half_t, yc + r_out * c, zc + r_out * s),
        ]
        rings.append(ring)
    return loft_rings(name, rings, material, closed_ring=True, cap=True, smooth=False)


# --------------------------------------------------------------------------- join / parent helpers
def join(name, objs):
    objs = [o for o in objs if o is not None]
    target = objs[0]
    target.name = name
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=target, object=target, selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
    return target


def empty(name, loc=(0.0, 0.0, 0.0), parent=None, size=0.15):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = size
    bpy.context.collection.objects.link(e)
    e.location = loc
    if parent is not None:
        e.parent = parent
    return e


def set_parent(child, parent, loc=None):
    child.parent = parent
    if loc is not None:
        child.location = loc
    return child


def solidify(ob, thickness, offset=-1.0):
    m = ob.modifiers.new("solid", 'SOLIDIFY')
    m.thickness = thickness
    m.offset = offset
    with bpy.context.temp_override(active_object=ob, object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


# --------------------------------------------------------------------------- sphere / torus helpers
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


def torus_x(name, R, r, x, material, seg=18, tseg=8):
    """Torus around the X axis (ring radius R, tube radius r), centred at (x, 0, 0)."""
    prof = []
    for i in range(tseg):
        a = 2.0 * math.pi * i / tseg
        prof.append((x + r * math.cos(a), R + r * math.sin(a)))
    return revolve_x(name, prof, material, seg=seg, closed_profile=True, smooth=True)


def torus_y(name, R, r, y, material, seg=16, tseg=8):
    """Torus around the Y axis (used for tow hooks). Built as a swapped-coordinate ring."""
    ob = torus_x(name, R, r, 0.0, material, seg=seg, tseg=tseg)
    ob.rotation_euler = (0.0, 0.0, math.pi / 2)
    ob.location = (0.0, y, 0.0)
    return ob


# --------------------------------------------------------------------------- generic wheel group (tire / rim / rim_up / chain)
def build_wheel(name, r, w, mats, loc=(0.0, 0.0, 0.0), seg=18, lugs=12, chain=True, rim_up=True, parent=None):
    """Wheel empty-group `name` at `loc` with real child nodes:
    tire (rubber + tread), rim (base steel), rim_up (sport alloy, toggled at lv>=3), chain (snow chains)."""
    root = empty(name, loc, parent=parent, size=0.2)

    tp = []
    profile = [
        (-w * 0.43, r * 0.60), (-w * 0.50, r * 0.80), (-w * 0.48, r * 0.94), (-w * 0.30, r * 1.0),
        (w * 0.30, r * 1.0), (w * 0.48, r * 0.94), (w * 0.50, r * 0.80), (w * 0.43, r * 0.60),
    ]
    tp.append(revolve_x('tire', profile, mats['tire'], seg=seg, closed_profile=True, smooth=True))
    for i in range(lugs):
        a = 2.0 * math.pi * i / lugs
        xo = (w * 0.22) if i % 2 == 0 else (-w * 0.22)
        tp.append(box('lug', (w * 0.40, 0.075, 0.125), (xo, math.cos(a) * r, math.sin(a) * r), mats['tire'], bevel=0, rot=(a, 0, 0)))
    tire = join(name + '_tire', tp)
    tire.name = 'tire'; tire.parent = root; tire.location = (0, 0, 0)

    rp = []
    rim_profile = [
        (-w * 0.46, r * 0.30), (-w * 0.46, r * 0.60), (-w * 0.38, r * 0.64),
        (w * 0.38, r * 0.64), (w * 0.46, r * 0.60), (w * 0.46, r * 0.30),
    ]
    rp.append(revolve_x('rim_shell', rim_profile, mats['rim'], seg=16, closed_profile=True, smooth=True))
    rp.append(cyl('hub', r * 0.17, w * 0.98, (0, 0, 0), mats['rim'], seg=10, rot=(0, math.pi / 2, 0)))
    for i in range(5):
        rp.append(box('spoke', (w * 0.90, r * 1.18, 0.085), (0, 0, 0), mats['rim'], bevel=0, rot=(i * math.pi / 5, 0, 0)))
    rim = join('rim', rp)
    rim.parent = root; rim.location = (0, 0, 0)

    if rim_up:
        up = []
        up.append(torus_x('beadlock', r * 0.64, 0.045, w * 0.44, mats['rim'], seg=14, tseg=6))
        up.append(torus_x('beadlock', r * 0.64, 0.045, -w * 0.44, mats['rim'], seg=14, tseg=6))
        up.append(cyl('hub_cap', r * 0.20, w * 1.02, (0, 0, 0), mats['dark'], seg=10, rot=(0, math.pi / 2, 0)))
        for i in range(8):
            a = 2.0 * math.pi * i / 8
            up.append(box('alloy_spoke', (w * 0.86, r * 0.62, 0.07), (0, math.cos(a) * r * 0.34, math.sin(a) * r * 0.34), mats['rim'], bevel=0, rot=(a, 0, 0)))
        rim_up_ob = join('rim_up', up)
        rim_up_ob.parent = root; rim_up_ob.location = (0, 0, 0)

    if chain:
        cp = []
        r0 = r * 1.035
        for cxo in (-w * 0.24, w * 0.24):
            tp_prof = [(-0.04, r0), (0.0, r0 + 0.042), (0.04, r0), (0.0, r0 - 0.042)]
            cp.append(revolve_x('chain_ring', [(a + cxo, rr) for (a, rr) in tp_prof], mats['chain'], seg=18, closed_profile=True, smooth=True))
        for i in range(8):
            a = 2.0 * math.pi * i / 8
            cp.append(box('chain_strap', (w * 0.92, 0.075, 0.12), (0, math.cos(a) * r0, math.sin(a) * r0), mats['chain'], bevel=0, rot=(a, 0, 0)))
        chain_ob = join('chain', cp)
        chain_ob.parent = root; chain_ob.location = (0, 0, 0)

    return root


def export_glb(path, root_name=None):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_normals=True,
        export_texcoords=True,
        use_selection=False,
    )
    total_tris = 0
    total_objs = 0
    for ob in bpy.data.objects:
        if ob.type == 'MESH':
            total_objs += 1
            me = ob.data
            me.calc_loop_triangles()
            total_tris += len(me.loop_triangles)
    print(f"[export] {path} meshes={total_objs} tris={total_tris} objects={len(bpy.data.objects)}")
    return total_objs, total_tris