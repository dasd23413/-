"""v14 P2 — 地形 / 山脊 GLB 生成器（Blender 4.2.3，无头运行）

  & "D:\\tools\\blender\\blender-4.2.3-windows-x64\\blender.exe" -b --factory-startup -P tools/blender/terrain_gen.py

产出：
  public/models/terrain/<skeleton>.glb          14 套骨架 · 近景可行驶高度场（96×96 网格，18,432 tris）
  tools/blender/heightmaps/<skeleton>_height.png  512×512 16-bit 灰度高度图（0..H_MAX 线性映射，离线参考用，不进 H5 包）
  （v15 P10：高度图原先输出在 public/models/terrain/ 下随包下发 4.5MB，现移出 public 到 tools/blender/heightmaps/）
  public/models/terrain/ridge_mid.glb           中景山脊环（半径 106–174，144×12 网格，脊线/沟槽/雪线）
  public/models/terrain/ridge_far.glb           远景山脊剪影环（半径 176–305，96×8 网格）
  docs/v14/terrain-blender-meta.json            每个 GLB 的 minY/maxY/tris（供 TS 侧生成契约）

高度公式必须与 src/game/terrainField.ts 完全一致（同一组参数：summit / north ridge / bowl / lake / skeleton wave）。
坐标：Blender (bx, by, bz) → three (bx, bz, -by)；因此写顶点时 by = -worldZ，bz = height。
"""
import bpy
import math
import os
import sys
import json
import zlib
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.append(HERE)
import lib_modeling as L  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'terrain')
HEIGHTMAP_DIR = os.path.join(HERE, 'heightmaps')  # v15 P10：高度图仅离线参考，不随 H5 包下发
META_PATH = os.path.join(ROOT, 'docs', 'v14', 'terrain-blender-meta.json')
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(HEIGHTMAP_DIR, exist_ok=True)
os.makedirs(os.path.dirname(META_PATH), exist_ok=True)

WORLD_SIZE = 180.0
TERRAIN_CELLS = 96
H_MIN = -0.5
H_MAX = 36.0
HEIGHTMAP_RES = 512

# (id, chapter, hillAmp, hillFreq, hillPhase) —— 与 src/game/layouts.ts SKELETONS 一一对应
SKELETONS = [
    ('pine_wide', 1, 0.0, 0.05, 0.4),
    ('pine_village', 1, 0.28, 0.06, 1.1),
    ('pine_slope', 1, 0.45, 0.055, 2.2),
    ('pass_cliff', 2, 0.65, 0.052, 0.9),
    ('pass_valley', 2, 0.5, 0.048, 1.7),
    ('pass_lake', 2, 0.4, 0.05, 2.6),
    ('forest_narrow', 3, 0.55, 0.06, 0.3),
    ('forest_deadfall', 3, 0.6, 0.058, 1.4),
    ('forest_glade', 3, 0.42, 0.05, 2.5),
    ('ridge_crest', 4, 0.85, 0.055, 0.6),
    ('ridge_pass', 4, 1.0, 0.05, 1.6),
    ('ridge_gondola', 4, 0.8, 0.048, 2.7),
    ('summit_plateau', 5, 0.9, 0.05, 0.8),
    ('summit_gondola', 5, 1.1, 0.052, 1.9),
]


# --------------------------------------------------------------------------- heightfield (mirror of terrainField.ts)
def _ramp(d, r0, r1):
    return max(0.0, min(1.0, (d - r0) / (r1 - r0)))


def terrain_height(x, z, hill_amp, hill_freq, hill_phase):
    h = 0.0
    summit_dist = math.hypot(x - 54.0, z + 52.0)
    if summit_dist < 48.0:
        t = 1.0 - summit_dist / 48.0
        h += t * t * 5.2
    if z < -30.0:
        t = min(1.0, (-30.0 - z) / 55.0)
        h += t * t * 2.2
    r = math.hypot(x, z)
    if r > 72.0:
        t = (r - 72.0) / 28.0
        h += t * t * 7.5
    lx = (x - 48.0) / 19.0
    lz = (z - 22.0) / 16.0
    if lx * lx + lz * lz < 1.0:
        h = min(h, -0.04)
    if hill_amp > 0.0:
        mask = _ramp(r, 24.0, 38.0)
        mask *= _ramp(math.hypot(x + 38.0, z - 34.0), 16.0, 28.0)
        mask *= _ramp(math.hypot((x - 48.0) / 1.5, z - 22.0), 14.0, 24.0)
        mask *= _ramp(math.hypot(x + 46.0, z + 32.0), 8.0, 20.0)
        mask *= _ramp(min(abs(z), abs(x), abs(z - 34.0)), 6.0, 14.0)
        mask *= _ramp(74.0 - r, 0.0, 10.0)
        if mask > 0.0:
            wave = (
                math.sin(x * hill_freq + hill_phase) * math.cos(z * hill_freq * 0.85 + hill_phase * 1.7)
                + 0.35 * math.sin((x + z) * hill_freq * 1.9 + hill_phase)
            )
            h += hill_amp * mask * wave
    return h


# --------------------------------------------------------------------------- 16-bit grayscale PNG writer (pure stdlib)
def _png_chunk(tag, data):
    return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)


def write_png16_gray(path, w, h, rows):
    """rows: list of rows (top→bottom), each a list of 0..65535 ints. Row 0 maps to world z=-90."""
    raw = bytearray()
    for row in rows:
        raw.append(0)  # filter type 0
        raw.extend(struct.pack('>%dH' % w, *row))
    png = bytearray(b'\x89PNG\r\n\x1a\n')
    png += _png_chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 16, 0, 0, 0, 0))
    png += _png_chunk(b'IDAT', zlib.compress(bytes(raw), 6))
    png += _png_chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


# --------------------------------------------------------------------------- terrain GLB builder
def build_terrain(skel):
    sid, chapter, amp, freq, phase = skel
    L.reset_scene()
    n = TERRAIN_CELLS
    half = WORLD_SIZE * 0.5
    step = WORLD_SIZE / n
    mat = L.mat('mat_snow_ground', (0.86, 0.90, 0.96), rough=0.9, metal=0.0)

    verts = []
    for j in range(n + 1):
        z = -half + j * step
        for i in range(n + 1):
            x = -half + i * step
            verts.append((x, -z, terrain_height(x, z, amp, freq, phase)))
    faces = []
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            b = a + 1
            c = a + (n + 1) + 1
            d = a + (n + 1)
            faces.append((a, b, c, d))

    me = bpy.data.meshes.new('terrain__ground')
    me.from_pydata(verts, [], faces)
    me.update()
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    me.update()

    root = L.empty('terrain_' + sid)
    ground = bpy.data.objects.new('terrain__ground', me)
    bpy.context.collection.objects.link(ground)
    ground.parent = root

    ys = [v[2] for v in verts]
    meta = {'file': sid + '.glb', 'chapter': chapter, 'skeleton': sid,
            'minY': min(ys), 'maxY': max(ys), 'tris': len(faces) * 2}
    out = os.path.join(OUT_DIR, sid + '.glb')
    L.export_glb(out)
    return meta


def write_heightmap(skel):
    sid, _chapter, amp, freq, phase = skel
    res = HEIGHTMAP_RES
    rows = []
    for j in range(res):
        z = -WORLD_SIZE / 2 + (j + 0.5) / res * WORLD_SIZE
        row = []
        for i in range(res):
            x = -WORLD_SIZE / 2 + (i + 0.5) / res * WORLD_SIZE
            h = terrain_height(x, z, amp, freq, phase)
            v = int(max(0.0, min(1.0, (h - H_MIN) / (H_MAX - H_MIN))) * 65535.0 + 0.5)
            row.append(v)
        rows.append(row)
    write_png16_gray(os.path.join(HEIGHTMAP_DIR, sid + '_height.png'), res, res, rows)


# --------------------------------------------------------------------------- ridge ring builder
def _ridge_profile(theta, peaks, ridged_terms, base):
    """山脊高度场：高斯主峰 + 脊状倍频（1-|sin|）形成尖锐棱线"""
    h = base
    for (ang, height, width) in peaks:
        d = math.atan2(math.sin(theta - ang), math.cos(theta - ang))
        h += height * math.exp(-(d / width) ** 2)
    for (gain, k, ph) in ridged_terms:
        h += gain * (1.0 - abs(math.sin(0.5 * k * theta + ph)))
    return h


def build_ridge(name, na, nr, r_in, r_out, crest_rel, peaks, ridged_terms, base_h, snow_frac, foot_y, gully_amp):
    L.reset_scene()
    rock = L.mat('mat_rock', (0.42, 0.44, 0.48), rough=0.95)
    snow = L.mat('mat_rock_snowcap', (0.93, 0.95, 0.98), rough=0.82)

    verts = []
    H_by_ang = []
    tc_by_ang = []
    for j in range(na):
        theta = 2.0 * math.pi * j / na
        H = _ridge_profile(theta, peaks, ridged_terms, base_h)
        tc = crest_rel + 0.07 * math.sin(5.0 * theta + 0.4) + 0.04 * math.sin(9.0 * theta + 1.9)
        tc = max(0.22, min(0.72, tc))
        H_by_ang.append(H)
        tc_by_ang.append(tc)
        for i in range(nr + 1):
            t = i / nr
            r = r_in + (r_out - r_in) * t + 3.0 * math.sin(3.0 * theta + 1.1) * t
            if t < tc:
                u = t / tc
                s = math.sin(0.5 * math.pi * u) ** 1.25
            else:
                u = (t - tc) / (1.0 - tc)
                s = math.cos(0.5 * math.pi * u) ** 1.5
            # flank ribs / gullies：沿径向的沟槽与次级棱
            rib = 1.0 + gully_amp * math.sin(theta * 17.0 + t * 8.0 + 0.7) * s * (1.0 - s) * 4.0
            y = foot_y + max(0.0, H * s * rib)
            bx = r * math.cos(theta)
            by = -r * math.sin(theta)
            verts.append((bx, by, y))

    faces = []
    mat_idx = []
    stride = nr + 1
    for j in range(na):
        j2 = (j + 1) % na
        for i in range(nr):
            a = j * stride + i
            b = j2 * stride + i
            c = j2 * stride + i + 1
            d = j * stride + i + 1
            faces.append((a, b, c, d))
            avg_y = (verts[a][2] + verts[b][2] + verts[c][2] + verts[d][2]) * 0.25
            local_h = 0.5 * (H_by_ang[j] + H_by_ang[j2])
            snow_line = foot_y + local_h * snow_frac
            mat_idx.append(1 if avg_y > snow_line else 0)

    me = bpy.data.meshes.new(name + '__body')
    me.from_pydata(verts, [], faces)
    me.update()
    me.materials.append(rock)
    me.materials.append(snow)
    for p, mi in zip(me.polygons, mat_idx):
        p.material_index = mi
        p.use_smooth = True
    me.update()

    root = L.empty(name)
    body = bpy.data.objects.new(name + '__body', me)
    bpy.context.collection.objects.link(body)
    body.parent = root

    ys = [v[2] for v in verts]
    out = os.path.join(OUT_DIR, name + '.glb')
    L.export_glb(out)
    return {'file': name + '.glb', 'name': name, 'minY': min(ys), 'maxY': max(ys), 'tris': len(faces) * 2,
            'radius': [r_in, r_out]}


def build_ridges():
    # 中景山脊：9 座主峰（高 38–62 m）+ 脊状倍频；半径 106–174
    mid_peaks = []
    for k in range(9):
        ang = k * (2.0 * math.pi / 9.0) + 0.28 * math.sin(k * 2.3 + 0.4) + 0.15
        height = 40.0 + 13.0 * math.sin(k * 1.7 + 0.5) + 6.0 * math.sin(k * 3.1 + 1.2)
        width = 0.105 + 0.045 * (0.5 + 0.5 * math.sin(k * 2.7 + 0.8))
        mid_peaks.append((ang, height, width))
    mid_ridged = [(7.0, 4.0, 0.6), (4.5, 7.0, 2.2), (2.6, 13.0, 4.1)]
    mid = build_ridge('ridge_mid', 144, 12, 106.0, 174.0, 0.40, mid_peaks, mid_ridged, 13.0, 0.56, -1.5, 0.085)

    # 远景山脊剪影：8 座主峰（高 62–112 m），半径 176–305
    far_peaks = []
    for k in range(8):
        ang = k * (2.0 * math.pi / 8.0) + 0.30 * math.sin(k * 1.9 + 1.1) + 0.05
        height = 66.0 + 26.0 * math.sin(k * 1.5 + 0.9) + 12.0 * math.sin(k * 2.8 + 0.3)
        width = 0.14 + 0.05 * (0.5 + 0.5 * math.sin(k * 2.1 + 0.2))
        far_peaks.append((ang, height, width))
    far_ridged = [(9.0, 3.5, 1.4), (5.5, 6.0, 3.0), (3.0, 11.0, 0.8)]
    far = build_ridge('ridge_far', 96, 8, 176.0, 305.0, 0.36, far_peaks, far_ridged, 22.0, 0.62, -4.0, 0.06)
    return {'mid': mid, 'far': far}


def main():
    meta = {'terrain': {}, 'ridges': {}}
    for skel in SKELETONS:
        m = build_terrain(skel)
        meta['terrain'][m['skeleton']] = m
        print('[terrain] %s minY=%.2f maxY=%.2f tris=%d' % (m['skeleton'], m['minY'], m['maxY'], m['tris']))
    for skel in SKELETONS:
        write_heightmap(skel)
    print('[heightmap] wrote %d PNG (%dx%d, 16-bit)' % (len(SKELETONS), HEIGHTMAP_RES, HEIGHTMAP_RES))
    meta['ridges'] = build_ridges()
    for k, v in meta['ridges'].items():
        print('[ridge] %s minY=%.1f maxY=%.1f tris=%d' % (k, v['minY'], v['maxY'], v['tris']))
    meta['when'] = 'v14 P2'
    meta['terrainCells'] = TERRAIN_CELLS
    meta['heightmap'] = {'res': HEIGHTMAP_RES, 'hMin': H_MIN, 'hMax': H_MAX}
    with open(META_PATH, 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print('[terrain_gen] DONE ->', OUT_DIR)


main()