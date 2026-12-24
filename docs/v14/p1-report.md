# v14 P1 路线重设计报告（LevelRouteDesigner / RouteValidation / LevelDifficulty）

日期：2026-12-24　阶段状态：**已完成**（实机已启动验证 L1/L9/L18）

## 1. 完成内容

- **新增 `src/game/LevelRouteDesigner.ts`**：环线回路式路线设计器（确定性、无随机）
  - 新路程区间 `ROUTE_BANDS`：Ch1 600–900 / Ch2 800–1100 / Ch3 1000–1400 / Ch4 1200–1600 / Ch5 1400–1800 m
  - 每章 4 关按章内序号取区间 16% / 40% / 62% / 84% 位置作为目标路程
  - 必走点（出生点 → 最近邻任务目标点 → 安全区）原样保留，目标/安全区/路障坐标全部仍在路线上（任务判定逻辑零改动）
  - 三层同心环回路：外环 63 m×20 点（≈390 m）、中环 45 m×16 点（≈283 m）、内环 28 m×10 点（≈176 m），单段 17–20 m；共 4 层相位 = 12 圈候选
  - 每圈按「上一必走点 → 环上最近角度节点 → 沿环一整圈 → 下一必走点」拼入间隙，按目标路程贪心挑圈，不超章节上限；与端点 <5 m 的切点自动丢弃，相邻路点 ≥4.5 m
  - L1 保护：gap 0 不插环，`route[0] (-46,0) → route[1] (-18,0)` 沿 z=0 向东直道不变（v10 E2E 依赖）
- **新增 `src/game/RouteValidation.ts`**：`validateLevelRoute`（出生点/区间/半径 ≤79/最小间距/目标点 ≤0.6 m/L1 直道）+ `countSelfIntersections` + `routeSummary`
- **新增 `src/game/LevelDifficulty.ts`**：难度评分（章节基础 + 路程 + 雪深 + 天气 + 目标数）、档位 easy→extreme、时间公式（理论最短 / 三星限时 ×1.35 / 两星时间）、挑战预算 `maxHazards / maxEvents / maxChallenges`（供 P6 `RescueEventSystem` / `LevelChallengeSystem` 读取）
- **`src/game/layouts.ts`**：`buildRoute` 改为委托 `designRoute`；`ROUTE_BANDS` 与时间公式改为从新模块 re-export；事件区/地标改按路线弧长比例定位（55% 中段、30%/62%/终点）
- **`src/game/levels.ts`**：20 关 `timeLimitSec / twoStarTimeSec` 按新路长重算并写入（只放宽不收紧）
- **`tests/v11-p3-layout.ts`**：路程区间断言从 200–520 更新为 v14 区间（47 PASS / 0 FAIL）
- **新增 `tests/v14-routes.ts`**：16 项断言（区间/点数/平均段长/半径/校验器零问题/限时/难度递进/预算/L1 直道）

## 2. 20 关新路线数据（tsx 实测）

| 关 | 章节 | 路程 m | 路点 | 关 | 章节 | 路程 m | 路点 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | Ch1 | 756 | 39 | L11 | Ch3 | 1345 | 71 |
| L2 | Ch1 | 867 | 41 | L12 | Ch3 | 1369 | 71 |
| L3 | Ch1 | 852 | 41 | L13 | Ch4 | 1404 | 70 |
| L4 | Ch1 | 757 | 39 | L14 | Ch4 | 1220 | 64 |
| L5 | Ch2 | 973 | 49 | L15 | Ch4 | 1514 | 72 |
| L6 | Ch2 | 1045 | 52 | L16 | Ch4 | 1473 | 71 |
| L7 | Ch2 | 1063 | 59 | L17 | Ch5 | 1672 | 86 |
| L8 | Ch2 | 974 | 52 | L18 | Ch5 | 1761 | 95 |
| L9 | Ch3 | 1386 | 69 | L19 | Ch5 | 1758 | 84 |
| L10 | Ch3 | 1374 | 70 | L20 | Ch5 | 1558 | 72 |

- 调整前 v13：全部 ≤520 m、6 锚点大跳弦；调整后平均段长 ≤21.9 m，最大半径 72.2 m（≤79 可玩半径）
- 限时重算后：Ch1 340–380 s，Ch2 435–470 s，Ch3 630–650 s，Ch4 605–735 s，Ch5 795–890 s（Ch5 单关约 13–15 分钟，符合 10–15 分钟目标；Ch1 教学章偏短 ~6 分钟）
- 难度评分均值：Ch1 34 → Ch2 52 → Ch3 68 → Ch4 78 → Ch5 91，逐章递增；expert/extreme 高难关 12 个

## 3. 测试与实机验证

- `npx tsc --noEmit` exit 0；`npm run build` exit 0（1.73 s）
- 16 套测试全部 exit 0（见 `docs/v14/p1-tests.txt`）：smoke / anim-state / map-check / rigs / rescue-check / chapter-env / p6-features / drive-metrics / v11-p1-flows / v11-p2-narrative / v11-p3-layout(47 PASS) / v11-p5-feel / l14-physics / v14-routes(16 PASS) / v14-assets(PENDING) / v14-terrain(PENDING)
- 实机（Edge headless CDP，390×844@2x）：L1 / L9 / L18 启动成功，`world.getLayoutStats().routeLengthM` 返回 756 / 1386 / 1761，与新设计一致；截图 `docs/v14/p1/p1-route-*.png`，数据 `docs/v14/p1-route-perf.json`
  - L1: 60 fps，calls 673/749，tris 279,913/292,338（tris 比基线 +34k，来自更长路线的松树/雪墙实例与地面路网绘制）
  - L9: 59.6 fps，calls 339/411，tris 209,051/224,500
  - L18: 60 fps，calls 398/569，tris 220,698/252,576

## 4. 未解决问题 / 后续阶段接口

- 路线为环线+弦线拼接，存在 2–41 处几何自交（同一环多次绕圈时的连接弦穿过），不影响驾驶与任务判定，但会让地图上的路网出现交叉；P2 地形/雪道烘焙时若需要可按层错开或给交叉口加雪堤，不影响 P1 验收。
- Ch1 教学章限时 340–380 s（约 6 分钟）短于"10–15 分钟"整体目标：由 P6 救援互动（下车、挂缆、搬运、多阶段救援）补充操作时长，必要时再上调 Ch1 目标路程到区间上限。
- `LevelChallengeSystem.ts / RescueEventSystem.ts / RescueInteractionSystem.ts` 尚未创建（预算结构已由 `LevelDifficulty.budget` 定义），归 P6 实装。
- 20 关主题映射（Ch1 初次出发…Ch5 终极救援）尚未落到 `levels.ts` 名称/字幕与多语言键，归后续阶段统一处理。
- 路网更长的道路绘制使 L1 tris 均值升至 279,913（预算 320k 内，剩余余量 40k），P2–P4 新增 GLB 前需先做实例化/合批控制。