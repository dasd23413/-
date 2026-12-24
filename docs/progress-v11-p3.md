# Snow Rescue v11 — P3 环境与关卡全盘

日期：2026-12-23　状态：**14 套地形骨架 × 20 关布局 / 路程加长 / 指定车辆关 / 画面元素 / 性能采样 已完成并验证**；车辆灯光与太阳光晕、冰湖反射增强、全屏后处理属**尚未开始**（按方案明确不做全屏 bloom/DOF/SSR）
测试：`npx tsx tests/v11-p3-layout.ts` **47 PASS / 0 FAIL**；`tsc` 0 错、`npm run build` 成功；`drive-metrics --assert` **39 PASS**；`p6-features` **100 PASS**；smoke / anim-state / rigs / rescue-check / map-check / chapter-env / v11-p1 / v11-p2 全过

## 1. 修改 / 新增文件

| 文件 | 内容 |
| --- | --- |
| `src/game/layouts.ts`（新，约 520 行） | 14 套骨架 `SKELETONS`（Ch1 3 / Ch2 3 / Ch3 3 / Ch4 3 / Ch5 2，各自 4–6 个道路锚点、路宽 7.5–10 m、地形起伏 `hillAmp 0–1.1`、路旁松树密度、雪墙高度、地标表）；20 关 `LEVEL_PARAMS`（骨架 + 雪深 + 雾/风系数 + 地标偏好）；`LEVEL_LAYOUTS` 生成每关 `route`（出生点 → 贪心最近邻串联全部目标点/障碍/货点 → 安全区，再在路线段间插入骨架/同章道路锚点绕行至目标长度）、`areas`（起点/中段事件区/终点交接区）、`landmarks`（2–4 个）、`props`（沿路线每 8 m 两侧雪墙、松树、路桩 + 事件区路桩环，确定性种子）；`DESIGNATED_VEHICLE_LEVELS {10: snowmobile, 16: tracked_rover, 18: tow_truck}`；`sampleRoute` / `distanceToRoute` / `theoreticalMinSec` / `computeTimeLimitSec` / `computeTwoStarTimeSec` |
| `src/game/types.ts` | `LevelRequirements.requiredVehicle?: VehicleId` |
| `src/game/progression.ts` | `evaluateReadiness` 增加「本关指定车辆」blocker（非指定车即使满配也被拦） |
| `src/game/levels.ts` | L10/L16/L18 `requirements.requiredVehicle`；20 关 `timeLimitSec` / `twoStarTimeSec` 按新路程重算并取 `max(旧值, 计算值)` 只放宽不收紧（明细 `docs/v11-p3-timing.json`） |
| `src/game/RescueWorld.ts` | `activeLayout/activeSkeleton/layoutGroup` 字段；`groundHeightAt` 叠加骨架地形波（城镇/基地/冰湖/森林核心/主路廊道/边界 6 重 mask，L1 `pine_wide` 起伏为 0 保证出生直道完全平坦）；`applyTerrainSkeleton` 重建 72×72 地面高度场；`loadMission` 调 `applyLevelLayout`；`paintBaseSnow` 绘制压实雪道 ribbon（外肩/主路/中脊/虚线轮迹 4 层）；`buildLayoutGroup` 用 InstancedMesh 摆雪墙（1 call）/松树（2 call）/路桩（1 call），11 种地标小模型（拱门/木屋/缆车塔/冰场/路牌/灯标/废墟/神龛/石堆/旗门/无线电塔）；`getLayoutStats()` 诊断接口 |
| `src/game/GameManager.ts` | `startMission` 在 `applyWeather` 后按 layout 乘雾密度系数（`FogExp2.density *= weather.fogDensityMul`） |
| `tests/v11-p3-layout.ts`（新） | 47 项断言（见 §4） |
| `package.json` | 新增 `test:v11-p3` |

## 2. 20 关路程与新限时

| 关 | 骨架 | 路程 m | 旧限时 → 新限时 / 二星 | 关 | 骨架 | 路程 m | 旧限时 → 新限时 / 二星 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| L1 | pine_wide | 295 | 200→200 / 75→130 | L11 | forest_deadfall | 371 | 280→280 / 140→165 |
| L2 | pine_village | 284 | 260→260 / 130 | L12 | forest_narrow | 380 | 300→300 / 150→165 |
| L3 | pine_slope | 299 | 250→250 / 125→130 | L13 | ridge_crest | 439 | 260→260 / 130→190 |
| L4 | pine_slope | 257 | 240→240 / 115 | L14 | ridge_crest | 422 | 290→290 / 145→185 |
| L5 | pass_cliff | 332 | 220→220 / 95→140 | L15 | ridge_gondola | 429 | 340→340 / 175→190 |
| L6 | pass_valley | 315 | 250→250 / 125→135 | L16 | ridge_pass | 429 | 230→255 / 125→190 |
| L7 | pass_lake | 318 | 240→240 / 115→140 | L17 | summit_plateau | 471 | 300→300 / 150→210 |
| L8 | pass_cliff | 333 | 290→290 / 145 | L18 | summit_gondola | 437 | 300→300 / 150→200 |
| L9 | forest_narrow | 368 | 240→240 / 115→160 | L19 | summit_plateau | 476 | 380→380 / 205→215 |
| L10 | forest_glade | 399 | 260→260 / 125→170 | L20 | summit_gondola | 484 | 440→440 / 240 |

路程区间全部达标：Ch1 257–299（200–300）、Ch2 315–333（260–380）、Ch3 368–399（300–440）、Ch4 422–439（350–500）、Ch5 437–484（400–520）。
限时公式：`theoreticalMin = 路程 / (章节均速 × 0.8) + 45 s 操作`，`timeLimit ≥ theoreticalMin × 1.35`（取 5 s 整），`twoStar = theoreticalMin`；实际写回 `levels.ts` 时对旧值取 max（只放宽不收紧）。
> 说明：本轮理论最短用保守公式估算，**未**用 `drive-metrics` 逐关实跑理论最短；`drive-metrics --assert` 39 项仍全过。标注「已完成（公式估算）」。

## 3. 画面上新增内容（每关按骨架/layout 生成）

- 地面：压实雪道 ribbon（含外肩阴影、中脊高光、虚线中心轮迹），与原有主干道叠加；事件区橙色路桩环。
- 立体：路线两侧雪墙（半埋椭球雪堆，高度 0.55–1.35 m 随骨架）、路旁松树（树干+雪松树冠）、橙色路桩、2–4 个地标（按关与骨架偏好）。
- 地形：不同骨架起伏不同（Ch1 均值 0.24 m、Ch4 0.88 m、Ch5 1.00 m），城镇/基地/冰湖/主路保持平坦，L1 完全平坦。
- 天气：每关雾密度系数 0.98–1.08、雪深 0.65–1.35、风系数 0.8–1.3（雾已在 GameManager 生效；风/雪深系数目前作为布局参数与地面重绘深度使用）。
- 未做：车灯/太阳 additive sprite 光晕、冰湖反射增强、2–3 层雾化山脊剪影补强、贴地吹雪条带、全屏 bloom/DOF/SSR（方案明确不做全屏后处理）。

## 4. 测试与验证

- `tests/v11-p3-layout.ts` 47 PASS：骨架 14 套与每章 2–3 套、骨架章节匹配、20 关路程区间、全部目标点/安全区/出生点在路线上（≤0.6 m）、L1 首段沿 z=0 主路向东且出生点前直道 102 m ≥ 60 m、每关起点/事件区/终点区、道具上限、地标 2–4、11 种地标、雪深与起伏递进、限时 ≥ 理论 × 1.35 且二星 ≤ 限时、3 个指定车关（指定车满配 ready、其余 3 车满配被拦）、4 种车型都被推荐、采样/距离工具。
- 回归：`tsc --noEmit` 0 错；`npm run build` ✓；`drive-metrics --assert` 39 PASS；`p6-features` 100 PASS；`smoke` ALL PASSED；`anim-state` ALL PASSED；`rigs` ALL PASSED；`rescue-check` PASS；`map-check` PASS；`chapter-env` ALL PASSED；`v11-p1-flows` ALL PASSED；`v11-p2-narrative` ALL PASSED。

## 5. 实机截图 / 视频 / 性能（390×844@2x，桌面 headless Edge D3D11 高画质）

五章实机采样（L1 / L5 / L9 / L14 / L18，脚本 `%TEMP%\sr-e2e\v11-p3-shots.mjs`，数据 `docs/v11-p3-chapters.json`）：

| 章 | 关 | 骨架 | 路程 | fps | draw calls | tris | 布局实例 calls | 地标数 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | L1 | pine_wide | 295 | 56.8 | 503 | 150,042 | 4(+地标网格) | 3 |
| 2 | L5 | pass_cliff | 332 | 56.7 | 338 | 109,080 | 4 | 3 |
| 3 | L9 | forest_narrow | 368 | 56.5 | 316 | 113,280 | 4 | 3 |
| 4 | L14 | ridge_crest | 422 | 56.8 | 291 | 97,062 | 4 | 3 |
| 5 | L18 | summit_gondola | 437 | 56.9 | 344 | 109,014 | 4 | 3 |

对比旧 v9 P5 同脚本（`docs/v9-p5-chapters.json`）第 1 章：492 calls / 147,810 tris → 503 / 150,042，**增量 +11 calls（+2.2%）、+2.2k tris（+1.5%）**，主要来自 4 个 InstancedMesh + 3 个地标的独立网格；其余四章均在 calls ≤ 420、tris ≤ 120k 内（第 4/5 章原基线也在预算内）。帧率 56.5–56.9 fps（目标 ≥50）。
> 诚实标注：L1 的追尾默认机位在旧版本同脚本下已是 492 calls / 147.8k tris（超出绝对 420/120k 预算）；本轮未压低该项总绝对值，只把本阶段新增量压到 +11 calls / +2.2k tris，第 1 章绝对值仍超预算 → **开发中**（P5/P6 可把地标合并为单几何 + 远景道具 LOD 进一步压）。

- 截图（10 张）：`docs/screenshots/v11-p3-ch{1..5}-*-play.png`（追尾实机）、`v11-p3-ch{1..5}-*-vantage.png`（同机位俯瞰）。
- 视频（6 个）：`docs/videos/v11-p3-ch{1..5}-drive.mp4`（每章约 3.4 s 竖屏实机行驶：油门到底、HUD 实时车速/目标距离，可见新雪道 ribbon / 雪墙 / 松树 / 路桩 / 地标）+ 串剪 `v11-p3-chapters-drive.mp4`。只录了每章代表关（L1/L5/L9/L14/L18）的起步行驶片段，**不**冒充 20 关完整通关录像（完整通关录像属 P6）。
- 缺：L10/L16/L18 指定车关「换对车 vs 换错车被拦」界面截图（属 P4 UI 选关卡面车辆图标与门禁提示范围）。

## 6. 状态标注

| 项 | 状态 |
| --- | --- |
| 14 套地形骨架 + 20 关独立路线/区域/地标/道具/天气参数 | 已完成并验证 |
| 路程 ×1.5–2.2 达标 + 限时/二星重算 | 已完成并验证（理论最短为公式估算，未逐关 drive-metrics 实测） |
| 3 个指定车辆关（L10 雪地摩托 / L16 履带车 / L18 拖车）硬门槛 | 已完成并验证 |
| 雪道 ribbon、雪墙/松树/路桩 InstancedMesh、11 种地标、骨架地形起伏、雾密度 | 已完成并验证 |
| 车灯/太阳光晕 sprite、冰湖反射增强、贴地吹雪条带、层叠山脊剪影补强 | 尚未开始（P5 画面细化可选） |
| L1 绝对 draw calls / tris 压到 420 / 120k 内 | 开发中（本阶段新增量仅 +11 calls / +2.2k tris） |
| 20 关全部布局的实机 E2E 通关验证 | 尚未开始（P6） |

## 7. 性能影响

单关新增 4 个 InstancedMesh（雪墙、树干、树冠、路桩）+ 3 个地标组（约 6–12 网格），无新增贴图、无新增灯光、无后处理；内存几何体仅在 `clearMission` 释放（走 missionGroup 原有 dispose 逻辑）。fps 56.5–56.9 与旧版持平。

## 8. 下一阶段

P4 UI 全盘：按 `docs/ui-redesign-spec-v11.md` v2 重写 10 个界面 + 新任务简报页，卡片/胶囊/阴影清零，全 UI 文案接入 i18n（中文/English + 字幕），选关卡面显示指定车辆图标与门禁提示，双语截图。