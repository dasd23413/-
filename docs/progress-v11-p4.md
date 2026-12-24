# v11 P4 — UI 全盘重做（Cinematic Snow Rescue UI）

日期：2026-12-23　状态：**已完成并验证**（主题 token / 反容器清零 / 10 种骨架 A–J / 新任务简报页 / 成功失败抓帧背景 / 三尺寸与中英截图 / 全流程点击走通 / 回归全绿）
范围：仅手机竖屏 390×844（主）并验证 412×915、430×932；桌面 16:9 与手柄未做（锁定决策）。

## 1. 改了什么

### 设计系统
- `src/index.css`：新增 v11 P4 token（`--sr-bg #0B1420`、`--sr-text #EAF2FA`、`--sr-dim`、`--sr-orange #FF7A1A`、`--sr-red #E5484D`、`--sr-green #3DD68C`、`--sr-amber #F5B544`、`--sr-line`、`--sr-img-radius 14px`）与 `.sr-root / .sr-num / .sr-safe-top / .sr-safe-bot / .sr-img / .sr-fade-*`。
- `src/ui/scene.tsx`（新）：共享 UI 套件 —— `UI` token 对象、`useLocale()`、`CHAPTER_PALETTE` 五章配色、`ChapterScene` 程序化全幅雪山场景（天空/山脊/松林/雪原/暴雪粒子/夜景月亮）、`Stars`、`TextAction`（44px 裸文本操作）、`PrimaryButton`（橙色主操作 52px）、`Kicker`（11px 大写 +0.08em）、`Rule`（1px 分隔线）。

### 10 种界面骨架（A–J）
| 骨架 | 界面 | 文件 | 做法 |
| --- | --- | --- | --- |
| A 场景浮标 | 主菜单 | `TitleScreen.tsx` 重写 | 3D 小镇全幅可见；等级/金币/星数裸文本浮于顶部渐隐；SVG 标题 + 橙色「立即出勤 · 第 N 关」+ 5 个无框图标导航；设置齿轮 aria-label 保留 |
| B 全幅图片带 | 任务地图 | `MissionMapScreen.tsx` 重写 | 5 章各 152px 全宽场景带（`ChapterScene`），标题/进度/星级压底渐变，未解锁压暗 + 锁 |
| C 路线点位 | 关卡选择 | `LevelSelectScreen.tsx` 重写 | 顶部章节大图 + 裸文本章节 tab（橙色下划线）；4 个路线节点（选中橙环、已通关打勾）；底部压底选中关档案（名称/介绍/天气/推荐车/限时/奖励/出勤状态）+ 橙色「出勤」；装备不足改为底部警告 sheet（先去准备 / 仍然强行出勤） |
| D 档案单栏 | 任务简报（新页） | `MissionBriefingScreen.tsx` 新增 | 单栏任务档案：事故简报/现场情况（走 `MISSION_SCRIPTS` 双语）、救援目标（由关卡数据推导）、复玩挑战、限时/推荐车；底部「收到，出发」+「下次跳过简报」开关 |
| E 角落浮层 | 驾驶 HUD | `PlayingHUD.tsx` 重写 | 左上目标/计时/连击裸浮层，右上复位/暂停图标 + 1px 线框雷达；状态横幅与绞盘张力居中；载具状态（速度/档位/地表图标/耐久条/装备）裸行；摇杆用 `borderRadius:50%` 细线圆圈，手刹/下车/动作键改直角 1px 边框 + 橙/琥珀/红强调；保留全部操作逻辑与 HUD 契约字符串 |
| F 上 55% 3D 车 | 车库/升级/装备/涂装/基地 | `GarageModal.tsx` 重写 | 上方 44vh 3D 展示（VehicleShowcase 不变）+ 左下车辆名/右上四项数值裸文本；裸文本 tab 下划线；下方行列表：选中行 3px 橙竖线 + 8% 白底，行间 1px 分隔；价格/操作改裸文本按钮；`VehicleShowcase` 复位按钮去圆底去边框 |
| H 左对齐纯文本 | 暂停 | `PauseModal.tsx` 重写 | 居中左对齐纯文字菜单，无卡片；继续救援为橙色大字，其余行 1px 分隔线 |
| I 全屏抓帧单栏 | 成功/失败 | `ResultModal.tsx` 重写 | App 在 `onMissionEnd` 用 `canvas.toDataURL` 抓最后一帧作为背景（失败暗化 0.72；抓帧失败回退 `ChapterScene`）；成功大字「救援成功」+ 大星级 + 三条标准裸行 + 奖励大数字 + 橙色主操作；失败红标题 + 原因/建议 + Retry 为主 |
| J 纯行表格 | 设置 | `SettingsModal.tsx` 重写 | 无卡片：语言/字幕/跳过简报/三条音量滑条/画质/小地图/大按钮/测试项/重置，全为分隔线行 + 裸文本分段选择（选中橙色下划线） |

### 流程与数据
- `src/game/types.ts`：`ScreenId` 加 `'briefing'`；`GameSettings.skipBriefing?`。
- `src/game/SaveManager.ts`：默认 `skipBriefing:false`，读档 `sanitize` 保留。
- `src/App.tsx`：新增简报屏状态 `briefingLevelId`；`startLevel()` 改为进简报（`skipBriefing` 为真或 Retry 时直进 `startLevelDirect()`）；`departBriefing(skipNext)`；`onMissionEnd` 抓帧存 `resultBg` 传给 `ResultModal`；订阅 `subscribeLocale` 保证切语言整树即时刷新。
- `src/i18n/index.ts`：词条 57 → **122 key**（zh/en 一一对应，新增 `ui.* / title.* / map.* / levels.* / briefing.* / pause.* / result.* / settings.* / garage.*` 共 65 条）。

### 反容器硬规则（grep）
`src/ui/*.tsx` 与 `src/*.tsx` 全量统计：
- `rounded-full` = 0（圆形一律用内联 `borderRadius:'50%'`）
- `bg-slate-800` / `bg-slate-900` = 0
- `shadow-` = 0
- `rounded-*` 类 = 0（图片圆角走 `--sr-img-radius`/`.sr-img` 内联）
- 边框仅两类：选中橙/琥珀 1px、分隔 `rgba(255,255,255,.12)`（或 1px 细线圆）
- 每屏一个视觉锚（主菜单 3D 小镇 / 关卡选择章节场景 / 成功失败抓帧 / 车库 3D 车）

## 2. 截图（32 张，`docs/screenshots/v11-p4-*.png`）
- 中文 12 界面：`title-zh`、`map-zh`、`levels-zh`、`levels-ch4-zh`、`briefing-zh`、`hud-zh`、`pause-zh`、`result-success-zh`、`result-fail-zh`、`garage-vehicles-zh`、`garage-upgrades-zh`、`garage-equipment-zh`、`garage-paint-zh`、`settings-zh`
- 英文：`title-en`、`map-en`、`levels-en`、`levels-ch4-en`、`briefing-en`、`hud-en`、`pause-en`、`result-success-en`、`garage-vehicles-en`、`settings-en`
- 尺寸适配：`vp412-{title,levels,briefing,hud}`、`vp430-{title,levels,briefing,hud}`
- 走通流程（无头 Edge + Puppeteer，脚本 `%TEMP%\sr-e2e\v11-p4-shots.mjs`，设置补拍 `v11-p4-settings.mjs`）：主菜单 → 任务地图 → 返回 → 关卡选择 → 切第 4 章 → 出勤 → 装备不足「仍然强行出勤」→ 简报 → 收到出发 → 驾驶 HUD → 暂停 → 继续 → 成功结算 → 重玩 → 失败结算 → 地图 → 主菜单 → 车库四页 → 设置；英文全流程同样走通。
- 成功/失败结算的触发在 E2E 中通过调试入口 `sim.finish(...)` 强制完成，仅用于验界面；数值（4s / 750 金币等）非真实通关成绩，不应当作游戏数据引用。

## 3. 性能（`docs/v11-p4-perf.json`）
- 第 13 关驾驶同机位：calls **288** / tris **101,180** / **291–323**（两次语言跑）——低于预算 calls≤420、tris≤120k。
- UI 全部为 DOM/CSS，不进 WebGL draw calls；新增的只有成功/失败的一张 JPEG 背景抓帧。

## 4. 回归结果
- `npx tsc --noEmit`：0 错
- `npm run build`：✓ built（1.1–1.2s）
- `chapter-env.ts`：ALL PASSED（含 HUD 图标/进度条/无油门文字/耐久条契约）
- `v11-p2-narrative.ts`：ALL PASSED（zh/en 122 key 对齐、无空词条、`result.retry` 等即时切换）
- `v11-p3-layout.ts`：47 PASS / 0 FAIL
- `v11-p1-flows.ts`：ALL PASSED
- `p6-features.ts`：100 PASS / 0 FAIL
- `rescue-check.ts` / `map-check.ts` / `smoke.ts` / `anim-state.ts` / `rigs.ts`：全部通过
- `drive-metrics.ts --assert`：39 PASS / 0 FAIL

## 5. 未完成 / 已知遗留（如实标注）
- **i18n 未 100% 覆盖**：P4 新增的界面框架/按钮/标题已双语（122 key 对齐）；但以下仍为中文硬编码：设置页音频与画质行标签（游戏音效/背景音乐/风雪环境声/画质/显示小地图雷达/加大手机触控按钮/已静音/开启/关闭 等）、车库「涂装」tab、车库数据（车辆名/角色/升级名与描述/装备名/涂装名/属性标签）、关卡名/副标题/描述/章节名、装备不足 blocker/advice 文案。属于数据层或 P4 前已存在的中文文本，P5/P6 可继续迁移。
- 关卡选择大图目前是程序化 `ChapterScene` 配色场景，不是实拍 16:9→竖屏裁切截图；20 张关卡 4:3 缩略图未单独产出（路线点位 + 选中关详情已能识读）；若需要真实截图裁切可后续补。
- 成功/失败结算的 E2E 是强制 `sim.finish`，未在 P4 内录真实通关 -> 结算的录屏；完整 20 关通关录像留 P6。
- 未做全界面横向对比度/字号自动化审计（人工看图确认主要界面可读）。
- 车库顶部四项数值叠在 3D 车画面右下角，部分车型尾部与数值有轻微重叠（可见但不挡关键信息）。

## 6. 下一步建议
- **P5**：驾驶持续音（纯 Web Audio 合成引擎/轮胎/绞盘/打滑）+ 追尾相机遮挡/速度 FOV/重撞抖动 + 耐久 50%/25% 视觉听觉分层 + 升级收益曲线校准（四车差异变通关策略）。
- **P6**：20 关全量回归 + 真实 20 关通关/结算录像 + i18n 剩余文案清理 + 最终交付文档。