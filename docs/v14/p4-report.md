# v14 P4 — 环境资产 GLB（Blender 4.2.3）+ AssetLibrary

日期：2026-12-24

## 交付内容

1. **`tools/blender/env_pack.py`**（`blender -b --factory-startup -P` 可重复执行）导出 23 个 `public/models/env/env_*.glb`，全部通过 `tests/v14-assets.ts` 契约校验（三角预算 / 高度区间 / 原点落地 minY=0 / 单 Empty 根 / 材质名白名单）：

| 资产 | tris | 高度 m | 主要材质 |
| --- | --- | --- | --- |
| env_tree_spruce_a/b/c | 1408 | 7.8 / 9.0 / 10.0 | mat_bark / mat_needle / mat_needle_deep / mat_needle_cap |
| env_tree_dead | 791 | 6.2 | mat_bark / mat_roof_snow |
| env_bush_snow | 440 | 1.4 | mat_needle / mat_needle_deep / mat_roof_snow / mat_bark |
| env_rock_a/b/c | 600 | 1.7 / 2.4 / 1.8 | mat_rock / mat_rock_snowcap |
| env_snow_mound_a/b | 528 | 1.5 / 1.8 | mat_snow_ground |
| env_cabin_a | 2640 | 5.2 | mat_wood_log / mat_wood_plank / mat_roof_snow / mat_glass_warm / mat_rock |
| env_lookout_tower | 2815 | 11.9 | mat_metal_painted / mat_metal_rust / mat_wood_plank / mat_glass_warm / mat_roof_snow / mat_snow_ground |
| env_cable_tower | 2287 | 10.9 | mat_metal_painted / mat_metal_rust / mat_roof_snow / mat_light_red / mat_snow_ground |
| env_utility_pole | 304 | 7.5 | mat_wood_log / mat_glass_cold / mat_metal_painted / mat_metal_rust / mat_roof_snow |
| env_bridge_wood | 2464 | 2.3 | mat_wood_plank / mat_wood_log / mat_roof_snow / mat_rock |
| env_wreck_sedan/suv/van/truck | 2288 | 2.2 / 2.5 / 2.8 / 2.9 | mat_wreck_paint / mat_glass_cold / mat_rubber / mat_chrome / mat_light_amber / mat_light_red / mat_roof_snow |
| env_barricade | 304 | 1.4 | mat_warning_stripe / mat_metal_rust / mat_light_amber / mat_roof_snow |
| env_signpost | 440 | 1.6 | mat_wood_log / mat_warning_stripe / mat_metal_painted / mat_roof_snow |
| env_crate | 308 | 0.7（缩放后） | mat_wood_plank / mat_wood_log / mat_warning_stripe / mat_roof_snow |
| env_barrel | 268 | 0.9 | mat_metal_painted / mat_metal_rust / mat_warning_stripe / mat_roof_snow |

   脚本内自动按预算做 SIMPLE 细分 / COLLAPSE 减面并落地到 minY=0；元数据写 `docs/v14/env-blender-meta.json`。

2. **`src/game/AssetLibrary.ts`**：`preloadEnvAssets()` 用 GLTFLoader 并行加载 23 个 GLB，拆成 `{geometry, materialName}` 部件缓存；`getEnvParts` / `hasEnvAssets` / `getEnvAssetStats` / `clearEnvAssets`。`src/main.tsx` 在首帧前并行预加载。
3. **`src/game/RescueWorld.ts`** 接入（按材质名重绑章节材质 + InstancedMesh 实例化，单材质 1 次 draw call）：
   - 城镇森林云杉（外围 64 棵 + 深林 20 棵）→ `env_tree_spruce_a/b/c` 轮换，针叶/积雪/树皮分别重绑到章节 `leafMat/deepMat/capMat/trunkMat`（章节换色继续生效）。
   - 路边云杉（layout `pine` 道具）→ `env_tree_spruce_a`。
   - 深林巨石 6 块 → `env_rock_a/b/c`。
   - 新增 `getEnvRuntimeStats()`；无预加载（无头测试）时自动回退到旧程序化几何。
4. **`tools/e2e/v14-p4-env.mjs`**：五章实机截图 + 性能采样。

## 实机验收（`docs/v14/p4-env-perf.json`）

| 关卡 | envInstances | assetsReady | fps | calls avg/max | tris avg/max |
| --- | --- | --- | --- | --- | --- |
| ch1 L1 | 4 | true | 60 | 685/758 | 751,755/763,906 |
| ch2 L5 | 4 | true | 59.9 | 551/654 | 722,492/742,812 |
| ch3 L9 | 10 | true | 59.4 | 367/439 | 691,380/706,882 |
| ch4 L14 | 4 | true | 59.9 | 435/620 | 698,054/734,480 |
| ch5 L18 | 4 | true | 60 | 408/577 | 692,220/723,844 |

（ch3 的 10 = 路边云杉 4 部件 + 森林 3 变体 + 巨石 3 变体；其余章仅路边云杉实例 + 森林实例合计 4 个 GLB 部件批次。）

## 测试

- tsc exit 0；vite build exit 0；16 套测试全部 exit 0（`docs/v14/p4-tests.txt`）；**`v14-assets` 由 PENDING 转为 ALL ASSET CHECKS PASSED**（23 GLB × 6 项 + 19 必需资产全在）。

## 已知问题 / 遗留（重要）

1. **三角面上升**：云杉 GLB 单棵 1408 tris，路边云杉数量多导致五章 tris 从 ~230k 升到 690–752k（fps 仍 59.4–60，但移动端风险高）。下一步必须：① 在 spruce GLB 内加 `*_lod` 低模节点（≤260 tris）并让 AssetLibrary 支持按距离/画质选 LOD；② 或降低单棵 tris。
2. **尚未接入运行时 GLB 的资产**：cabin_a / lookout_tower / cable_tower / utility_pole / bridge_wood / wreck_* / barricade / signpost / crate / barrel / tree_dead / bush_snow / snow_mound_* 已完成建模与契约测试，但游戏内仍用旧程序化几何（当前 P4 仅替换了云杉与巨石）。需在下一轮把 `buildTownBuildings / buildLandmarkMesh / createStrandedVehicleMesh / buildChapterProps` 等逐一接到 AssetLibrary。
3. ch1 draw calls 685 仍高于 520 预算。