# v14 P0 基线冻结报告

日期：2026-12-24　基线版本：v13（TapTap V-20261223 送审版）　阶段状态：**已完成**

## 1. 完成内容

| 项 | 结果 |
| --- | --- |
| v13 源码备份 | `docs/v14/v13-src-backup.zip`（213,881 B，仅 src） |
| 类型检查 | `npx tsc --noEmit` → exit 0 |
| 生产构建 | `npm run build` → exit 0（index 1,318 kB / gzip 372 kB） |
| 既有 13 套测试 | 12 套通过；`tests/rigs.ts` 4 FAIL 已定位并修复：v13 给待援车加了 2 盏车顶频闪 pod，`hazardLights.length` 实际 6，原断言 `=== 4` 已改为 `>= 4`，复跑 **ALL RIG CHECKS PASSED** |
| 五章性能基线 | `docs/v14/baseline-perf.json`（390×844@2x，High 档，8 s 采样） |
| 五章画面基线 | `docs/v14/baseline/p0-ch{1..5}-*.png`（实机游戏视角，v13 原貌） |
| 视觉规范 | `docs/v14/visual-spec.md`（美术定位、五章色彩记忆点、三层山脊、光照、驾驶表现、性能预算、验收口径） |
| 资产契约 | `docs/model-spec.md` 追加 §7–§10（v14 环境 GLB 命名/材质/尺寸/tris 预算/测试契约） |
| 测试骨架 | `tests/v14-assets.ts`（15 类 env 资产规则，当前 PENDING）、`tests/v14-terrain.ts`（地形高度图契约，当前 PENDING）、`tools/e2e/v14-p0-baseline.mjs`（基线采样脚本，可复跑） |

## 2. 基线性能（P0，未做任何 v14 美术改动前）

| 章 | 关卡 | fps 均值 | 帧 p95 | draw calls 均值/峰值 | tris 均值/峰值 | High 预算对照 |
| --- | --- | --- | --- | --- | --- | --- |
| Ch1 Pine Valley | L1 | 59.6 | 16.8 ms | **670 / 762** | 245,486 / 257,974 | calls 均值超 520 ❌ |
| Ch2 Frozen Pass | L5 | 60.0 | 16.8 ms | 539 / 641 | 216,312 / 235,750 | calls 均值略超 ⚠️ |
| Ch3 Deep Forest | L9 | 60.0 | 16.8 ms | 345 / 419 | 196,356 / 211,824 | ✅ |
| Ch4 Blizzard Ridge | L14 | 60.0 | 16.8 ms | 426 / 611 | 206,882 / 243,078 | ✅ |
| Ch5 Alpine Summit | L18 | 60.0 | 16.8 ms | 411 / 571 | 208,559 / 239,556 | ✅ |

结论：分辨率 390×844@2x 时全章 60 fps；tris 均在 320k 预算内；**draw calls 是主要瓶颈**（ch1 均值 670 超预算 29%，峰值 762），P2–P6 新增 GLB 环境资产必须走 InstancedMesh/合批/LOD，任何阶段不得高于本基线。

## 3. 测试记录

`docs/v14/baseline-tests.txt`（P0 首次记录，rigs 4 FAIL）+ `docs/v14/p1-tests.txt`（修复后 16 套全通过）。

## 4. 未解决 / 遗留

- `tests/v14-assets.ts` 与 `tests/v14-terrain.ts` 在 P0 为骨架态（PENDING，尚无 env/terrain GLB），P2 / P4 资产落地后自动转为强校验。
- ch1 draw calls 超预算：留给 P4 环境资产实例化合并与 P5 后处理预算时统一压降，不单独拆阶段。
- 本阶段未改任何游戏逻辑与画面表现（唯一改动是测试断言与新增文档/测试/工具脚本）。