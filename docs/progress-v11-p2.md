# Snow Rescue v11 — P2 叙事与多语言

日期：2026-12-23　状态：**脚本 / 运行时 / i18n 核心 / 设置切换已完成并验证**；全部界面文案迁移到 i18n 属**开发中**（随 P4 UI 全盘一起完成）
测试：`npx tsx tests/v11-p2-narrative.ts` **ALL PASSED**（28 项）；`tsc` 0 错、`npm run build` 成功；回归 smoke / p6-features 100 / anim-state / v11-p1 全过

## 1. 修改 / 新增文件

| 文件 | 内容 |
| --- | --- |
| `src/game/missions.ts`（新） | 20 关 `MissionScript`：事故简报 + 现场情况（中英）、每关 3 条无线电（事件 key 各不相同）、每关 2 条 NPC 台词、1 个二选一策略选择（带反馈与 strategy 标签）、3 档星级评价语、1–3 个复玩挑战；`validateScripts()` 断言全覆盖/无重复事件/台词不跨事件跨关复用 |
| `src/game/NarrativeDirector.ts`（新） | 叙事运行时：`emit(event)` 去重、`update(state)` 按用时/距目标距离/夜间暴风雪自动触发字幕、`next()` 字幕队列、`npc(when)`、`choose(i)`、`ending(stars)`；`evaluateChallenges()` 六类挑战判定；`recordChallenges()` 幂等合并存档 |
| `src/i18n/index.ts`（新） | zh / en 双语词条表（57 key，一一对齐）+ `t()` / `pick()` / `setLocale()` / `subscribeLocale()`，默认中文 |
| `src/game/types.ts` | `GameSettings` 新增 `language: 'zh' \| 'en'`、`subtitles: 'off' \| 'auto' \| 'on'`；`SaveDataV2` 新增可选 `challengesDone?: Record<number, string[]>` |
| `src/game/SaveManager.ts` | 默认设置 language=zh、subtitles=on；旧存档迁移补默认值；`challengesDone` 清洗合并 |
| `src/game/GameManager.ts` | 开局按关卡 id 创建 `NarrativeDirector`；每帧 `update()` 并把下一个字幕条经 `sim.showBanner('📻 …')` 显示（subtitles=off 时不显示）；任务结束时结算 `lastChallenges` 与 `lastEnding` |
| `src/App.tsx` | 启动与设置变更时 `setLocale()` 即时生效；成功结算把 `lastChallenges` 写入 `save.challengesDone` |
| `src/ui/SettingsModal.tsx` | 新增「语言 中文 / English」「字幕 关 / 自动 / 开」两行，切换即时生效（English 下这两行同步变英文） |
| `tests/v11-p2-narrative.ts`（新） | 28 项：脚本完整性、i18n 对齐、Director 触发/去重/选择/结尾/英文输出、挑战判定与存档合并 |
| `package.json` | 新增 `test:v11-p2` |

## 2. 状态标注

| 项 | 状态 |
| --- | --- |
| 20 关脚本（简报/无线电/NPC/选择/评价/挑战） | 已完成并验证 |
| NarrativeDirector + 字幕队列 + 自动触发 + 挑战结算 | 已完成并验证 |
| i18n 模块 + 设置切换语言/字幕 + 即时生效 | 已完成并验证（截图 4 张） |
| 存档 `challengesDone` 持久化 | 已完成并验证（逻辑层） |
| 全部界面文案迁移到 i18n（HUD / 车库 / 关卡选择 / 结算等） | 开发中（P4 UI 全盘重写时逐屏接入） |
| 任务简报页面 UI、玩家选择弹层、结束评价语展示、字幕条专属样式 | 开发中（P4 界面） |

## 3. 素材

- `docs/screenshots/v11-p2-title-zh.png`、`v11-p2-title-en.png`（390×844@2x 标题页）
- `docs/screenshots/v11-p2-settings-zh.png`、`v11-p2-settings-en.png`（设置页：中文切换 English 后 Language/Subtitles/Off/Auto/On 即时变英文；其余卡片文案待 P4 迁移）
- 截图脚本：`%TEMP%\sr-e2e\v11-p2-shots.mjs`

## 4. 性能影响

每帧一次字幕队列检查与字符串比较；脚本为常量数据表；无新增 draw call。

## 5. 下一阶段

P3 环境与关卡全盘（12–14 套地形骨架 × 20 关布局、路程 ×1.5–2.2、限时重算、3 个指定车辆关、五章画面）。