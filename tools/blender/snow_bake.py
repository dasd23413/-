"""
v14 P3 — Blender 4.2.3 烘焙雪地 PBR 贴图（5 章 × albedo / normal / roughness，1024×1024）
Run: blender -b --factory-startup -P tools/blender/snow_bake.py
输出: tools/blender/snow_tex_src/snow_c{1..5}_{albedo,normal,rough}.png（源文件，不进 H5 包）
      运行时产物由 tools/snow_tex_to_webp.mjs 转成 public/models/terrain/tex/*.webp（v15 P10）
图案由整数倍频正弦波叠加（对 UV 周期 → 无缝平铺），Bump 节点高度场烘焙为切线空间法线。
"""
import bpy, math, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "tools", "blender", "snow_tex_src")
os.makedirs(OUT, exist_ok=True)
SIZE = 1024
TAU = math.pi * 2.0

CHAPTER_TINTS = {
    1: (1.00, 0.975, 0.935),   # Pine Valley — 暖白
    2: (0.90, 0.955, 1.00),    # Frozen Pass — 冷蓝
    3: (0.925, 0.975, 0.925),  # Deep Forest — 松绿
    4: (0.925, 0.945, 0.975),  # Blizzard Ridge — 风暴灰
    5: (0.94, 0.915, 1.00),    # Alpine Summit — 极光紫
}


def wave(nt, uv_sep, a, b, w=0.0, c=0, d=0):
    """sin(TAU * (a*u + b*v + w*sin(TAU*(c*u+d*v))))"""
    def lin(u_mul, v_mul):
        mu = nt.nodes.new("ShaderNodeMath"); mu.operation = "MULTIPLY"; mu.inputs[1].default_value = u_mul
        mv = nt.nodes.new("ShaderNodeMath"); mv.operation = "MULTIPLY"; mv.inputs[1].default_value = v_mul
        nt.links.new(uv_sep.outputs["X"], mu.inputs[0]); nt.links.new(uv_sep.outputs["Y"], mv.inputs[0])
        add = nt.nodes.new("ShaderNodeMath"); add.operation = "ADD"
        nt.links.new(mu.outputs[0], add.inputs[0]); nt.links.new(mv.outputs[0], add.inputs[1])
        return add
    base = lin(a, b)
    if w != 0.0:
        inner = lin(c, d)
        it = nt.nodes.new("ShaderNodeMath"); it.operation = "MULTIPLY"; it.inputs[1].default_value = TAU
        nt.links.new(inner.outputs[0], it.inputs[0])
        isin = nt.nodes.new("ShaderNodeMath"); isin.operation = "SINE"
        nt.links.new(it.outputs[0], isin.inputs[0])
        iw = nt.nodes.new("ShaderNodeMath"); iw.operation = "MULTIPLY"; iw.inputs[1].default_value = w
        nt.links.new(isin.outputs[0], iw.inputs[0])
        base2 = nt.nodes.new("ShaderNodeMath"); base2.operation = "ADD"
        nt.links.new(base.outputs[0], base2.inputs[0]); nt.links.new(iw.outputs[0], base2.inputs[1])
        base = base2
    t = nt.nodes.new("ShaderNodeMath"); t.operation = "MULTIPLY"; t.inputs[1].default_value = TAU
    nt.links.new(base.outputs[0], t.inputs[0])
    s = nt.nodes.new("ShaderNodeMath"); s.operation = "SINE"
    nt.links.new(t.outputs[0], s.inputs[0])
    return s


def scaled(nt, src, k, off=0.0):
    m = nt.nodes.new("ShaderNodeMath"); m.operation = "MULTIPLY"; m.inputs[1].default_value = k
    nt.links.new(src.outputs[0], m.inputs[0])
    if off != 0.0:
        a = nt.nodes.new("ShaderNodeMath"); a.operation = "ADD"; a.inputs[1].default_value = off
        nt.links.new(m.outputs[0], a.inputs[0]); return a
    return m


def build_material():
    mat = bpy.data.materials.new("bake_snow")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["UV"], sep.inputs[0])

    t1 = wave(nt, sep, 1, 2, 0.9, 2, -1)     # 大雪丘/风蚀带
    t2 = wave(nt, sep, 5, -3, 0.6, -4, 6)    # 风纹条带
    t3 = wave(nt, sep, 11, 7)                # 颗粒
    t4 = wave(nt, sep, 23, -17, 0.4, 19, 13) # 细闪
    h = scaled(nt, t1, 0.22, 0.5)
    for s, k in ((t2, 0.14), (t3, 0.08), (t4, 0.05)):
        a = nt.nodes.new("ShaderNodeMath"); a.operation = "ADD"
        nt.links.new(h.outputs[0], a.inputs[0]); nt.links.new(scaled(nt, s, k).outputs[0], a.inputs[1])
        h = a
    # height → bump → normal
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.55
    bump.inputs["Distance"].default_value = 0.09
    nt.links.new(h.outputs[0], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    # roughness 0.74–0.96
    r = scaled(nt, t1, 0.055, 0.855)
    ra = nt.nodes.new("ShaderNodeMath"); ra.operation = "ADD"
    nt.links.new(r.outputs[0], ra.inputs[0]); nt.links.new(scaled(nt, t2, 0.04).outputs[0], ra.inputs[1])
    nt.links.new(ra.outputs[0], bsdf.inputs["Roughness"])
    # albedo: height ramp → chapter tint
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.12
    ramp.color_ramp.elements[0].color = (0.82, 0.875, 0.96, 1.0)
    ramp.color_ramp.elements[1].position = 0.88
    ramp.color_ramp.elements[1].color = (0.985, 0.98, 0.965, 1.0)
    nt.links.new(h.outputs[0], ramp.inputs[0])
    mix = nt.nodes.new("ShaderNodeMixRGB"); mix.blend_type = "MULTIPLY"; mix.inputs[0].default_value = 1.0
    nt.links.new(ramp.outputs[0], mix.inputs[1])
    nt.links.new(mix.outputs[0], bsdf.inputs["Base Color"])
    # 目标贴图节点（每次烘焙前换 image 并设为 active）
    target = nt.nodes.new("ShaderNodeTexImage")
    nt.nodes.active = target
    return mat, target, mix


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    scene.render.bake.margin = 12
    scene.render.bake.use_clear = True
    scene.render.bake.normal_space = "TANGENT"

    bpy.ops.mesh.primitive_plane_add(size=2.0)
    plane = bpy.context.active_object
    mat, target, mix = build_material()
    plane.data.materials.append(mat)
    bpy.context.view_layer.objects.active = plane
    plane.select_set(True)

    for ch in range(1, 6):
        tint = CHAPTER_TINTS[ch]
        mix.inputs[2].default_value = (tint[0], tint[1], tint[2], 1.0)
        for kind in ("albedo", "rough", "normal"):
            img = bpy.data.images.new(f"snow_c{ch}_{kind}", SIZE, SIZE, alpha=False)
            if kind in ("rough", "normal"):
                img.colorspace_settings.name = "Non-Color"
            target.image = img
            if kind == "albedo":
                bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
            elif kind == "rough":
                bpy.ops.object.bake(type="ROUGHNESS")
            else:
                bpy.ops.object.bake(type="NORMAL")
            path = os.path.join(OUT, f"snow_c{ch}_{kind}.png")
            img.filepath_raw = path
            img.file_format = "PNG"
            img.save()
            print(f"[snow_bake] saved {path}")
    print("[snow_bake] DONE")


main()