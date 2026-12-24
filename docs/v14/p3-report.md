# v14 P3 — Blender 烘焙雪地 PBR 材质

日期：2026-12-24

## 交付内容

1. **`tools/blender/snow_bake.py`**（Blender 4.2.3 Cycles CPU 可重复执行）：用整数倍频正弦波叠加（对 UV 周期 → 无缝平铺）构造雪面高度场（大雪丘/风纹条带/颗粒/细闪四层），经 Bump 节点烘焙为切线空间法线，同时烘焙粗糙度与反照率；按 5 章配色（暖白/冷蓝/松绿/风暴灰/极光紫）输出 `public/models/terrain/tex/snow_c{1..5}_{albedo,normal,rough}.png`，各 1024×1024，共 15 张。
2. **`src/game/SnowMaterialLibrary.ts`**：`preloadSnowMaterialLibrary()` 并行加载 15 张贴图（RepeatWrapping、repeat 14×14 ≈ 12.8 m/周期，normal/rough 用 NoColor，albedo 用 sRGB），`getSnowChapterMaps(chapterId)` 供运行时取用；未预加载时返回 null，保留旧程序化法线回退。
3. **`src/main.tsx`**：`Promise.allSettled([preloadModels(), preloadTerrainLibrary(), preloadSnowMaterialLibrary()])` 首帧前完成。
4. **`src/game/RescueWorld.ts`**：
   - `applyChapterEnv`：按 `env.chapterId` 切换地面 `normalMap` / `roughnessMap`（normalScale 0.95、roughness 1.0 由贴图驱动），替换旧 `createSnowNormalTexture` 程序化法线；同步给 `layoutSnowMat` 换 albedo。
   - 路线雪堤 `layoutSnowMat`（InstancedMesh）改用章节雪地 albedo + roughness。
   - `getTerrainAssetStats()` 增加 `snowPbr` 字段。
5. **`tools/e2e/v14-p3-snow.mjs`**：五章实机截图 + 性能采样脚本。

## 实机验收（`docs/v14/p3-snow-perf.json`，390×844@2x）

| 关卡 | terrainFromGlb | ridgeFromGlb | snowPbr | fps | calls avg | tris avg |
| --- | --- | --- | --- | --- | --- | --- |
| ch1 L1 | true | true | true | 59.9 | 674 | 293,039 |
| ch2 L5 | true | true | true | 60 | 542 | 263,980 |
| ch3 L9 | true | true | true | 59.9 | 340 | 222,132 |
| ch4 L14 | true | true | true | 60 | 426 | 239,483 |
| ch5 L18 | true | true | true | 60 | 398 | 233,741 |

贴图替换后帧率与 draw calls 与 P2 基本一致（60 fps），说明 PBR 贴图未带来额外绘制开销。

## 测试

- `npx tsc --noEmit` exit 0；`vite build` exit 0（gzip 372.6 kB JS）。
- 16 套测试全部 exit 0（`docs/v14/p3-tests.txt`）；v14-assets 仍 PENDING 等 P4。

## 截图（`docs/v14/p3/`）

- p3-ch1…ch5 各一张游戏内视角。

## 遗留

1. 地面仍是「动态 canvas（车辙/铲雪）+ 烘焙 PBR」组合：albedo 贴图目前用于路线雪堤，未覆盖动态地面（动态雪层需要保留可写 canvas，后续如要烘焙 albedo 叠到地面需改为细节贴图混合）。
2. 树木/木屋/岩石/山体等造型资产仍为旧程序化几何，P4 用 Blender 环境 GLB 替换；ch1 draw calls 674 待 P4/P5 实例化合批压回。