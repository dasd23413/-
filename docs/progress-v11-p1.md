# Snow Rescue v11 — P1 救援体验全盘（流程 + 动画状态 + 翻车翻正）

日期：2026-12-23　状态：**核心流程已完成并验证**；6 段新 GLB clip 与障碍/物资专属步骤为**开发中（已回退/沿用）**
测试：`npx tsx tests/v11-p1-flows.ts`（31 项全过）、`tests/drive-metrics.ts --assert` 39 PASS / 0 FAIL、`p6-features` 100 PASS、`smoke` ALL PASSED、`anim-state` ALL PASSED、`tsc` 0 错、`npm run build` 成功

## 1. 改动清单（源码）

| 文件 | 改动 |
| --- | --- |
| `src/game/types.ts` | `ContextAction.kind` 新增 `inspect_vehicle`、`shovel_snow`；`HudSnapshot` 新增 `rollover / rolloverTimeLeftSec / flipProgress / flipAbandoned` |
| `src/game/RescueWorld.ts` | `ActiveStrandedVehicle` 新增 `diagnosed? / prepared?`；`ActiveStrandedPerson` 新增 `assessed?` |
| `src/game/RescueAnimator.ts` | `CharacterState` 新增 `checking, shoveling, prying, carrying_person, stretcher_carry, radio_talk, pushing, kneeling` 8 状态并映射到现有 clip；新增 `FUTURE_CLIP_FALLBACK`（Shovel→Crouch、Pry→Crouch、BackCarry/StretcherCarry→CarryWalk、RadioTalk→Idle、PushVehicle→Repair）与 `resolveClip()` |
| `src/game/RescueSimulation.ts` | ①人员救援：按住救援条前 20% 为「检查伤情」阶段（`assessed` 翻转、banner 报告轻度/重伤），之后按评估结果给「搀扶随行」或「急救稳定（担架转运）」提示；重伤无急救包仍拦在评估前 ②车辆脱困：在步行状态靠近被困车 4.2 m → `inspect_vehicle`（轻点诊断、banner 报陷雪%）→ `shovel_snow`（按住 1.5 s，`stuckDepth ×0.75`、粒子+音效、banner 提示去车尾挂缆）；挂缆 A 方案原样保留 ③翻车翻正：翻车不再直接清零，进入 180 s 自救窗口（HUD `绞盘翻正` + 倒计时）；按住动作键 2.4 s（松手回落）→ 回填 28% 耐久并继续行驶；`abandonFlip()`（HUD 放弃）或 180 s 超时 → 结算 destroyed「车辆翻覆，耐久清零（放弃翻正 / 180 秒内未翻正）」④HUD 快照回填翻覆字段 |
| `tests/drive-metrics.ts` | C5 系列按 v11 规则重写：翻车不结算 → 翻正回填 28% → 可继续行驶；放弃 → destroyed；180 s 超时 → destroyed；新增 C5d/C5e |
| `tests/v11-p1-flows.ts`（新） | 31 项：人员轻度 7 步全链（检查→评估→搀扶→随行→车尾装车→回驾驶位→安全区送达 rescued）、重伤（急救包→担架）、无包拦截、车辆 检查→铲雪→−25% 阻力、翻车 翻正/放弃、20 关多步统计、动画回退表 |
| `package.json` | 新增脚本 `test:v11-p1` |

## 2. 新增功能清单

- 人员救援分步：检查伤情 → 按状态分流（搀扶 / 急救+担架）→ 随行或担架 → 车尾上车 → 安全区送达；`shoveling` 角色状态驱动动画（Crouch 回退）。
- 车辆脱困准备：检查被困车辆 → 清理驱动轮积雪（阻力 −25%）→ 挂缆。
- 翻车自救：180 s 倒计时、绞盘翻正读条、成功回填 28% 耐久（落明显损伤档）、放弃/超时清零结算。
- 新角色状态 8 个与 6 段未来 clip 的资源缺失回退表。

## 3. 状态标注

| 项 | 状态 |
| --- | --- |
| 人员检查/分流/搀扶/急救/担架/上车/送达 | 已完成并验证 |
| 车辆检查 → 铲雪 → 挂缆 | 已完成并验证 |
| 翻车 180 s 自救 + 28% 回填 + 放弃/超时 | 已完成并验证 |
| 6 段新 GLB clip（Shovel、Pry、BackCarry、StretcherCarry、RadioTalk、PushVehicle） | 开发中（当前走回退 clip，未出 Blender 资产） |
| 障碍「评估→清理」两段、物资「开尾门→搬运→对位→拆箱」专属步骤 | 开发中（沿用既有 hold 进度，未加前置阶段） |
| 20 关逐关专属步骤脚本 | 已完成但未逐关视频验证（已做 20 关多步统计与全量回归） |
| HUD「放弃」长按按钮与翻车横幅 UI 样式 | 尚未开始（P4 UI 全盘统一处理；当前用现有动作键 + banner 承载） |

## 4. 已解决 / 尚未解决

- 已解决：翻车不再一碰就清零；人员救援有「检查→按状态分流」；被困车有「检查→铲雪」准备；既有 9 套回归仍全绿（含 39 项驾驶指标）。
- 尚未解决：新 clip 资产、障碍/物资专属阶段、逐关 vide录屏（待 P6 统一录制）。

## 5. 性能影响

仅增加少量每帧标量判断与步行态距离循环（≤3 个对象）；无新增 draw call、无新增网格、无 WebGL 调用变化。

## 6. 下一阶段

P2 叙事与多语言：`MissionScript`、20 关简报/无线电/NPC 台词/选择、i18n zh/en + 设置切换 + 字幕。