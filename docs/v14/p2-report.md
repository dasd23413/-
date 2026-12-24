# v14 P2 — Blender 地形 GLB + 高度图 + 三层山脊

日期：2026-12-24　基线：v13 / P1 之后

## 交付内容

1. **地形公式单一来源**：新增 `src/game/terrainField.ts`（`terrainHeightAt(x,z,hill)`、`WORLD_LAKE` 等），`RescueWorld.groundHeightAt` 改为委托；Blender 脚本用同一公式建模，保证 GLB 顶点高度与碰撞/贴地高度一致。
2. **Blender 导出**（`tools/blender/terrain_gen.py`，`blender -b --factory-startup -P` 可重复执行）：
   - `public/models/terrain/<skeleton>.glb` × 14：每关骨架一张 180×180 地形，96×96 网格 = 18,432 tris，单节点 `terrain__ground`，单 Empty 根；顶点 y 范围 -1.04 ~ -0.04（低谷/湖区）到 31.43（山脊）。
   - `<skeleton>_height.png` × 14：512×512 16-bit 高度图（H_MIN=-0.5, H_MAX=36）。
   - `ridge_mid.glb`（半径 106–174，144×12=3,456 tris，maxY 76.9）与 `ridge_far.glb`（半径 176–305，96×8=1,536 tris，maxY 119.4）：带脊线/沟槽/雪线分层，材质 `mat_rock` / `mat_rock_snowcap`。
   - 元数据写入 `docs/v14/terrain-blender-meta.json`。
3. **运行时**：
   - `src/game/TerrainLibrary.ts`：`preloadTerrainLibrary`、`getTerrainGeometry(skeletonId)`、`isCachedTerrainGeometry`、`getRidgeScene('mid'|'far')`；UV 在 JS 侧重算 `u=(x+90)/180, v=1-(z+90)/180`。
   - `src/main.tsx`：`Promise.allSettled([preloadModels(), preloadTerrainLibrary()])` 后才进入游戏渲染。
   - `RescueWorld.ts`：`applyTerrainSkeleton` 优先切换缓存 GLB 几何（无缓存才回退平面解析高度场，无头测试 `chapter-env` 仍走回退并保留 `mountainRockMat/mountainSnowMat`）；`buildMountainRing()` 移除旧 14 个 ConeGeometry 圆锥山，改为加载 ridge_mid / ridge_far 并按材质名重绑章节色；新增 `getTerrainAssetStats()` 诊断接口；`dispose()` 不再销毁共享缓存几何。
4. **测试契约**：`tools/gen-terrain-contract.ts` 生成 `docs/v14/terrain-contract.json`（14 chunks 的 minY/maxY + 每块 38 个顶点采样点 + 路线走廊点，另含 ridges）；采样点取在网格顶点上（间距 1.875 m），`tests/v14-terrain.ts` 实测误差 worst = 0.000 m，走廊无顶出（maxPoke 0.00 m），并校验 ridge GLB 的预算/包围盒/根节点/材质名。

## 实机验收（`docs/v14/p2-terrain-perf.json`，390×844@2x，Edge headless D3D11）

| 关卡 | 骨架 | terrainFromGlb | ridgeFromGlb | 山脊 mesh 数 | fps | calls avg/max | tris avg/max | 路程 m |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ch1 L1 | pine_wide | true | true | 4 | 60 | 678/749 | 293,570/305,338 | 756 |
| ch2 L5 | pass_cliff | true | true | 4 | 60 | 542/646 | 263,980/284,544 | 973 |
| ch3 L9 | forest_narrow | true | true | 4 | 60 | 341/414 | 222,185/237,824 | 1386 |
| ch4 L14 | ridge_crest | true | true | 4 | 60 | 429/611 | 240,116/275,922 | 1220 |
| ch5 L18 | summit_gondola | true | true | 4 | 60 | 401/584 | 234,106/269,688 | 1761 |

对比 P0 基线（tris 196–245k，calls ch1 670）：地形由 72×72 平面换成 96×96 GLB + 双层山脊后，tris 增加约 25–48k，五章仍稳定 60 fps（p95 16.8 ms）；ch1 calls 678 仍高于 520 预算，留待 P4/P5 实例化与合批压回。

## 测试

- `npx tsc --noEmit` exit 0；`vite build` exit 0。
- 16 套测试全部 exit 0（`docs/v14/p2-tests.txt`）：smoke / anim-state / map-check / rigs / rescue-check / chapter-env / p6-features / drive-metrics / v11-p1-flows / v11-p2-narrative / v11-p3-layout / v11-p5-feel / l14-physics / v14-routes / v14-terrain（含山脊，全部 PASS）/ v14-assets（PENDING，等 P4）。
- 实机脚本 `tools/e2e/v14-p2-terrain.mjs`（由 P0 脚本派生，增加 `world.getTerrainAssetStats()` 输出，起跑等待 3.2 s 供 16 个 GLB 预加载）。

## 截图（`docs/v14/p2/`）

- p2-ch1-pine-valley-l1.png / p2-ch2-frozen-pass-l5.png / p2-ch3-deep-forest-l9.png / p2-ch4-blizzard-l14.png / p2-ch5-alpine-summit-l18.png

## 已知问题 / 遗留

1. 画面中树木/木屋/岩石等仍是旧程序化几何（圆锥云杉、盒子木屋），P2 只替换了地形与山脊；P4 用 Blender 环境资产 GLB 全面替换。
2. ch1 draw calls 678 超 520 预算，P4/P5 处理。
3. 本阶段没有动态玩法变化，未录视频；录屏在 P6/P7 实机回归时统一产出。
4. `docs/model-spec.md` §7/§9/§10 已同步为实际文件名 `<skeleton>.glb`、ridge_mid/ridge_far 契约与高度图换算公式。