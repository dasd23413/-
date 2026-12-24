# Snow Rescue v11 — P0 基线冻结与测试底座

日期：2026-12-23　状态：**已完成并验证**（0 玩法改动）
基线对象：v10 收尾状态（`docs/progress-v10-drive-physics.md` 之后）

## 1. 做了什么

1. 源码快照：`docs/v11-p0-baseline/alpine-plow-v10-baseline.zip`（873,672 字节，内容 src / tests / public / index.html / package.json / vite.config.ts / metadata.json / tsconfig.json；无 git，用 zip 做回滚点）。
2. 回归基线全跑一遍并存档：
   - `npx tsc --noEmit` → exit 0
   - `npm run build` → 成功（dist 生成）
   - `npx tsx tests/drive-metrics.ts --assert --out=docs/v11-p0-baseline/drive-baseline.json` → 36 PASS / 0 FAIL
   - `tests/p6-features.ts` → 100 PASS / 0 FAIL
   - `tests/smoke.ts` → ALL TESTS PASSED
   - `tests/anim-state.ts` → ALL ANIM-STATE CHECKS PASSED
   - `tests/rigs.ts` → ALL RIG CHECKS PASSED
   - `tests/rescue-check.ts` → RESCUE CHECK PASSED
   - `tests/map-check.ts` → 通过（20 关路线候选点检查）
   - `tests/chapter-env.ts` → ALL CHAPTER-ENV CHECKS PASSED
3. 基线量记录（写进本文件与桌面归档）：
   - src 26 文件 562,489 字节；UI 8 个 tsx：GarageModal / LevelSelectScreen / MissionMapScreen / PauseModal / PlayingHUD / ResultModal / SettingsModal / TitleScreen / VehicleShowcase（9 个文件）
   - 旧样式基数（`src/ui/*.tsx`）：`rounded-full` 15、`rounded-2xl` 32、`rounded-3xl` 3、`rounded-xl` 41、`rounded-lg` 8、`bg-slate-800` 46、`bg-slate-900` 42、`shadow-` 27、`backdrop-blur` 0、`border-white/` 1 → P4 验收对照
   - 性能基线沿用 `docs/baseline-perf.json`（v9 五章：fps ≈56.7，draw calls 315–344，tris 76k–82k）
4. 约束记录（后续阶段不得破坏）：
   - L1 出生点前 ≥ 60 m 直线空地（v10 E2E 直线加速脚本依赖）
   - 调试入口 `window.__snowRescueDebug`（GameManager）
   - 存档 key `snow_rescue_sim_save_v2`（schema v4）
   - 已完成只做回归：v10 驾驶物理（浮动摇杆 / 转向随速 / 四车差异 / 升级→物理）、绞盘 A 方案挂缆、L14 通关、三星结算、20 关解锁
5. P1 需要的 6 段新 GLB 动画 clip（`Shovel, Pry, BackCarry, StretcherCarry, RadioTalk, PushVehicle`）在 P0 只记录需求；当前角色 GLB 仅 13 clip（Alight, AttachHook, Board, CarryWalk, Crouch, Idle, Repair, Run, Shiver, SitGround, Treat, Walk, Wave）。P1 先按「缺 clip 回退现有 clip」实现并在 P1 文档标降级。

## 2. 修改文件清单

- 新增：`docs/v11-p0-baseline/alpine-plow-v10-baseline.zip`、`docs/v11-p0-baseline/drive-baseline.json`、`docs/progress-v11-p0.md`、桌面 `P8_体验升级_v11/阶段P0_基线冻结/` 全套
- 未改任何 `src/` 源码

## 3. 新增功能

无（基线冻结阶段）。

## 4. 测试结果

见上 §1.2：全部 PASS。

## 5. 已解决 / 尚未解决

- 已解决：有可回滚快照；8 套测试基线值落盘。
- 尚未解决：无（桌面 P0 截图沿用 v10 实机截图作基线对照；真机性能未建档，留 P6）。

## 6. 性能影响

无（未改代码）。基线：draw calls ≤ 420 / tris ≤ 120k / 桌面 headless ≥ 50 fps 为 v11 全程预算。

## 7. 下一阶段计划

P1 救援体验全盘：`RescueSimulation` 目标 steps 状态机、角色状态机扩展与 clip 映射、五类流程改造、20 关目标全改、翻车自救回填 28% 耐久 + 180 s 超时失败。