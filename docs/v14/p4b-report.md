# v14 P4b — 云杉 LOD + 木屋/地标 GLB 接线

日期：2026-12-24（P4 续）

## 修改内容

1. **云杉 GLB 加 `__lod` 低模节点**（`tools/blender/env_pack.py`）：`env_tree_spruce_a/b/c` 主体减面到 80%（约 1126 tris），并追加 `<asset>__lod` 子节点（目标 240 tris），GLB 总 tris 约 1365，仍在 900–1600 契约区间内。
2. **`AssetLibrary.ts`**：`EnvPart` 增加 `nodeName`，新增 `getEnvLodParts(name)`（无 `__lod` 时回退主体）。
3. **`RescueWorld.ts`**：
   - `addEnvInstances()` 增加 `lod` 参数。
   - 外围林带（远景 64 棵）与路边云杉使用 `__lod` 低模；深林 20 棵使用完整模型。
   - 新增 `getEnvStdMat()`（`mat_*` → 标准材质缓存）与 `buildEnvStaticGroup()`（用 GLB 部件组装普通 Group）。
   - `createChalet()`：城镇 5 座木屋改用 `env_cabin_a` GLB（缩放 `sc×1.12`），保留原碰撞盒/烟囱坐标。
   - `buildLandmarkMesh()`：`cabin → env_cabin_a (×1.3)`、`gondola → env_cable_tower (×0.62)`、`signpost → env_signpost (×1.0)`。

## 实机结果对比（`docs/v14/p4b-env-perf.json` vs P4）

| 关卡 | fps | calls(P4 → P4b) | tris(P4 → P4b) |
| --- | --- | --- | --- |
| ch1 L1 | 60 | 685 → **435** | 751,755 → **341,412** |
| ch2 L5 | 60 | 551 → **368** | 722,492 → **320,008** |
| ch3 L9 | 60 | 367 → **348** | 691,380 → **320,877** |
| ch4 L14 | 60 | 435 → **356** | 698,054 → **315,783** |
| ch5 L18 | 59.6 | 408 → **338** | 692,220 → **312,149** |

- 三角面下降约 54%；draw calls 五章全部低于 520 预算（ch1 685→435，首次达标）。
- tsc / build exit 0；16 套测试全部 exit 0（`docs/v14/p4b-tests.txt`），v14-assets 含 LOD 节点后仍全 PASS。

## 仍未接线（P4 剩余）

- `env_lookout_tower`、`env_utility_pole`、`env_bridge_wood`、`env_wreck_*`（待援车）、`env_barricade`、`env_crate`、`env_barrel`、`env_tree_dead`、`env_bush_snow`、`env_snow_mound_*`：已建模并通过契约，但对应运行时逻辑（瞭望塔/电线杆/木桥/残骸车/路障/物资箱/油桶/枯树/灌木/雪堆）仍为旧程序化几何，下一轮继续接线。