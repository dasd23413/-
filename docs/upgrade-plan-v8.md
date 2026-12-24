# 《雪地救援》视觉 · 动画 · 玩法深度升级方案（v8）

> 状态：**待确认**（确认后按阶段逐项实施，每阶段提交测试证据）
> 编写依据：对 `alpine-plow/src` 现有代码的实读盘点（不含推测）

---

## 0. 现状盘点（代码实读）

| 维度 | 现状 | 差距 |
|---|---|---|
| 车辆模型 | `VehicleModels.ts` 76 KB，4 辆车全部由基础几何拼装：Cylinder×41、Torus×20、Sphere×18、Box×5、Plane×5、Capsule×4、Icosahedron×2、Ring×1；**无任何自定义 BufferGeometry / Extrude / Lathe 曲面件** | 造型是"圆管+球"堆叠，缺少成型车身、真实轮毂胎纹、细节件；需要重做几何生成方式 |
| 升级/涂装外观 | `applyUpgrades()` 按等级重建部件；`applyPaint()` 用 CanvasTexture 做图案/贴花；`applyEquipment()` 挂 6 种装备 | 已能"变"，但贴花位置/材质层次粗；升级各档的可见差异不统一 |
| 车库展示 | `VehicleShowcase.tsx` 独立 Three.js 转台（自动慢转） | **没有拖拽旋转、双指/滚轮缩放、复位** |
| 车辆动画 | `updateVisuals(VehicleMotion)` 已有：转向枢轴、轮速滚动（打滑时加空转量）、卷筒旋转、俯仰/侧倾/升沉弹簧、警灯、LED、刹车灯、铲刀负载抖动 | 缺：逐轮悬挂行程、陷雪姿态（stuckDepth 未进动画）、拖拽受力姿态、深雪空转雪雾、受拖对象与车轮/车身同步细节 |
| 绞盘钢缆 | `RescueWorld.updateWinchVisual(active, ax,ay,az, hx,hy,hz, tension)` 已有悬链下垂 | 缺：收/放线速度与卷筒同步、受力绷直抖动、松线回弹 |
| 角色 | `createRescueCharacterMesh()` 分段 Capsule/Sphere；下车行走只是 `position.y` 起伏 + 四肢 `sin` 摆动（`GameManager.tick`） | 无骨架层级、无蹲下/连接/救治/抬担架/上下车动画；冬装不明显 |
| 受困人员 | `createStrandedPersonMesh()` 静态姿态 | 无"发抖/挥手/被扶起/上担架"状态动画 |
| 世界/章节 | **20 关共用一张图**（基地 −38,34 / 冰湖 48,22 / 森林 −46,32 / 山顶 52,−50 + 城镇建筑、钟楼、喷泉、路灯、树、山环）；`loadMission()` 只改雪深倍率、任务道具、深雪带；`applyWeather()` 只按 5 种天气设天空/雾/3 盏灯/粒子 | 五章没有环境差异 —— "20 关像同一张地图"属实 |
| 画面/粒子 | 雪地是 Canvas 纹理 + `markTireTracks` 车辙 + `clearSnowAt` 清雪；`SnowParticleSystem` 7 KB | 无车灯光照（前灯仅自发光材质）、无体积雾带、积雪/冰面层次单薄 |
| 玩法 | 车辆拖拽 8 关、人员救助（下车步行→接近→按住治疗）、清障、运输；绞盘为"车内靠近即连"；医疗包/维修包有真实消耗 | 挂缆/抬担架/装卸没有角色动作；重伤员无担架流程；操作深度还可加一层 |
| 资产约束 | **无任何外部 glb/贴图资源**，全部程序化 Three.js 几何 + CanvasTexture；无骨骼动画库 | 不能寄望"换一套美术模型"；升级=把程序化建模做到"成型曲面+细节件+预算受控" |

---

## 1. 分阶段总览

| 阶段 | 主题 | 核心产出 | 关卡/手感影响 |
|---|---|---|---|
| **P0** | 基线冻结 | 截图基线、性能基线（fps / draw calls / 三角面 / 每帧 JS 时间）、全测试绿灯记录 | 无 |
| **P1** | 车库交互 + 四车建模升级 | 旋转/缩放/复位；`VehicleGeometryKit`（Extrude/Lathe/Tube/自定义 BufferGeometry）；四车重建；升级/涂装可见差异规范化 | 无（纯表现层） |
| **P2** | 角色与装备 + 动作状态机 | 分件骨架 + 冬装；`RescueAnimator` 姿态库；6 类装备模型升级 + 挂载点/手持态；上下车/挂缆/治疗/抬担架动作**绑定真实状态** | **会新增操作步骤（见待确认 #1）** |
| **P3** | 车辆/救援动画与物理表现 | 逐轮悬挂、陷雪姿态、打滑空转、拖拽受力、钢缆受力/收放/回弹、受拖对象同步、雪雾粒子 | 仅表现（状态来自真实物理量） |
| **P4** | 画面与环境 | 章节环境档（5 章差异化）、雪/冰/路材质分层、车灯 SpotLight、雾带/暴风雪、HUD 减字、画质档位 | 天气/能见度会轻微影响驾驶观感与难度 |
| **P5** | 玩法深化与数值复验 | 担架转运、挂缆/解缆动作闭环、物资装卸动作、装备真实功能逐项验收、L16–20 配置门槛复验、全套 E2E | **有**（新玩法 + 关卡验收） |

---

## 2. 各阶段设计、受影响文件、步骤与验收

### P0 基线冻结（0.5 天）
- 步骤：跑 `tsc` / `npm test` / `test:rigs` / `test:rescue` / `test:map` / `npm run build` / `tests/l14-physics.ts`；浏览器采样 60 秒基线 fps、`renderer.info.render.calls`、`triangles`（高/中/低画质各一次）；存档 `docs/baseline-v8.md`。
- 受影响文件：仅新增 `docs/baseline-v8.md`、`tests/perf-probe.mjs`（E2E 采样脚本）。
- 验收：基线数字落盘，后续每阶段对比"不劣化 >10%"。

### P1 车库交互 + 四车建模升级
**1.1 车库旋转/缩放**（`src/ui/VehicleShowcase.tsx`）
- 单指拖拽旋转（yaw 自由、pitch 限 −10°~35°，松手带 0.25 s 惯性衰减）；双指捏合/滚轮缩放（相机距离 5.0↔10.0，带阻尼）；双击或"复位"按钮回默认视角；`touch-action:none` 只作用于画布，不劫持页面滚动；自动慢转在用户交互 4 s 后恢复。
- 验收：E2E 在 390×844 触屏视口用 CDP 触摸事件验证 yaw/pitch/zoom 数值变化（非截图目测）。

**1.2 `VehicleGeometryKit`**（新增 `src/game/vehicleGeometry.ts`）
- `extrudedBody(profile pts, depth, bevel)`：侧面轮廓拉伸成驾驶室/引擎盖/货斗/风挡斜面；`latheRim(segments, spokes)`：轮毂+胎体旋转体 + 胎纹凸块；`tubeRail(points, radius)`：防滚架/护栏/排气管/涉水喉；`bevelBox()` 带倒角箱体；`lensGeo()` 车灯透镜；统一 `flatShading=false` + `computeVertexNormals()`；所有几何带 `userData.partKey` 供涂装定位。
- 每车预算（移动端硬约束）：**≤ 24 mesh/车（按材质合并）、≤ 18k 三角面/车**；`isSoftwareGl` 时走低模分支（现有变量已存在）。

**1.3 四车重建**（`src/game/VehicleModels.ts` 内 `buildSnowplow / buildTowTruck / buildTrackedRover / buildSnowmobile`）
- snowplow：成型驾驶室（A/B/C 柱、玻璃、门缝、把手、后视镜、雨刷）、引擎盖+格栅、前铲（曲面铲面+液压臂+油管+警示灯条）、轮眉/挡泥板、油箱、排气管、车顶警灯。
- tow_truck：双排座驾驶室、货斗+工具箱、后置绞盘（卷筒/导缆器/控制器/钢缆）、吊臂/拖钩、防滚架、涉水喉、侧踏板、尾灯组。
- tracked_rover：履带（履带带+驱动轮+负重轮+张紧轮）、封闭舱体、探照灯、绞盘、货架、天线。
- snowmobile：雪橇板+减震连杆、后履带、风挡、车把+护手、尾灯、货架。
- **升级可见变化规范化**（`UPGRADE_META` 与模型阈值对齐）：
  - engine 1→5：空滤/涡轮/排气口径/引擎盖进气口逐级变化；
  - tires 1→5：轮毂样式 3 档 + 胎纹 2 档 + 防滑链（已有）；
  - blade：铲面材质/宽度/液压臂支数；
  - winch 1→5：卷筒直径/导缆器/钢缆股数/控制盒尺寸；
  - antiSlip：LED 传感器（已有）+ 链套。
- 涂装：`applyPaint` 贴花从"一张平面"改为按部件分布（车头/车门两侧/铲面/车顶），主色/辅色双色体系（保留 `paintIndex` 数值，存档不变）。

**受影响文件**：`src/game/VehicleModels.ts`、新增 `src/game/vehicleGeometry.ts`、`src/ui/VehicleShowcase.tsx`、`src/game/vehicles.ts`（仅 `UPGRADE_META` 文案/阈值同步）、`tests/rigs.ts`（新增：每车 mesh/三角面预算断言、升级前后部件差异断言、几何无 NaN 断言）。
**验收证据**：rigs 测试全绿；每车三角面/mesh 数表格；车库 4 车 × 5 升级档 × 8 涂装截图拼图；E2E 旋转/缩放数值日志。

### P2 角色与装备 + 动作状态机
**2.1 角色模型**（`VehicleModels.ts` 的 `createRescueCharacterMesh` 重写为分层骨架）
- 层级：`root → hips → spine → chest → head`；`chest → shoulder → upperArm → forearm → hand`×2；`hips → thigh → shin → foot`×2。每关节是一个空 Group，动画只写关节旋转。
- 冬装：带下摆的防风救援大衣（双色+反光条荧光黄/橙自发光）、连体帽兜+护目镜、厚手套、雪地靴（带冰爪）、背部救援背包（急救包/绳索）。
- 受困人员 `createStrandedPersonMesh` 同骨架：发抖（抱臂）、挥手求救、坐地、被扶起、躺担架 5 种姿态。

**2.2 `RescueAnimator`**（新增 `src/game/RescueAnimator.ts`）
- 姿态库（每姿态=16 个关节的 Euler 关键帧 + 髋高）：`idle / walk / run / crouch / attach_hook / crank / repair / treat_kneel / carry_walk / board / alight / wave / shiver / sit_ground / lift_carry / push`。
- 混合：状态切换 0.15–0.25 s 交叉淡入；walk 步频 = 实际移动速度 / 步长；`carry_walk` 时两手固定抬担架高度；`treat_kneel` 由治疗进度驱动手部动作。
- **数据源必须是真实状态**：`RescueSimulation` 暴露 `characterState`（`driving | exited_idle | walking | interacting(targetKind, progress) | treating | carrying | boarding | alighting`）与 `footPos/footYaw/footSpeed`，`GameManager` 只做"状态 → 姿态"映射，不自行编造。
- 上车/下车：`exitVehicle` 后在车门侧地面落位（已有 `tryExit` 位置逻辑）→ 步行回驾驶位 1.2 m 内按动作键 → `board` 0.6 s → 切回驾驶；车内时隐藏角色（或仅显示驾驶位头部剪影，按性能档）。

**2.3 装备模型**（`createEquipmentPropMesh` + 挂载点）
- 绞盘（卷筒/钢缆/导缆器/挂钩/控制盒，带安装态）、拖车绳（盘绕/展开）、雪铲（D 形握把+曲面铲头）、折叠担架（铝架+帆布+绑带）、急救箱（硬壳+十字灯+锁扣）、探照灯（灯体+支架）、维修工具组（工具箱+扳手）。
- 安装态：车里固定挂载点（`winchAnchor / rearHitch / roofLight / sideBox`）；使用态：角色手持/地面放置（与 P2.2 动作关键帧对齐：`attach_hook` 时手里出现挂钩、`treat_kneel` 时打开急救箱、`carry_walk` 时双手持担架）。

**受影响文件**：`src/game/VehicleModels.ts`、新增 `src/game/RescueAnimator.ts`、`src/game/RescueSimulation.ts`（暴露 `characterState`、`footSpeed`，新增挂缆/解缆/装担架动作计时与状态）、`src/game/GameManager.ts`（驱动 animator、车内隐藏/显示）、`src/game/RescueWorld.ts`（装备地面/挂载点对象生命周期）、`tests/rigs.ts`（关节数、姿态插值后无 NaN、姿态切换不跳变断言）。
**验收证据**：新 `tests/anim-state.ts`（给状态→断言姿态名/关节角度范围）；E2E 截图：下车→行走→挂缆→回车→治疗→抬担架 每步一帧；帧率不劣化。

### P3 车辆/救援动画与物理表现
- `VehicleMotion` 扩展：`wheelTravel[4]`（按 `longAccel`/`steerAngle*speed`/地形高度差算，弹簧阻尼）、`stuckDepth`、`towTension`、`reelSpeed`、`surface`、`slipWheel`。
- 车身：陷雪下沉（`stuckDepth` → 车身 −0.10~−0.22 m、俯仰/侧倾 ±0.06 rad 挣扎摆动、轮子被雪埋 1/3）；拖拽受力（钢缆张力 → 车尾下压 0.02 rad + 车身向受力方向微偏）；逐轮悬挂（4 个轮组独立上下行程 ≤ ±0.07 m，转弯外侧下沉）。
- 打滑/空转：深雪/冰面 `slip` 高 + 油门 → 轮速 ×2.2、车侧雪雾粒子（按表面分色：新雪白、冰屑蓝白、深雪厚白）、屏幕外轮胎空转音（SoundManager 已支持）。
- 钢缆：`updateWinchVisual` 增参数 `reelDelta`、`tension` → 收线时卷筒转速=真实收线速度、钢缆中段下垂 sag = f(tension)（张力 1 → 近似直线 + 1.5 cm 抖动；张力 0 → 0.6 m 悬链）；断开时 0.4 s 回弹卷回。
- 受拖对象：`stuckDepth` → 车身歪斜（已有 `rotation.z`）+ 轮子随地面速度滚动 + 破雪粒子；进安全区后手刹灯亮、警灯闪 2 下停。
- **受影响文件**：`src/game/VehicleModels.ts`（`updateVisuals`）、`src/game/GameManager.ts`（传参）、`src/game/RescueWorld.ts`（`updateWinchVisual`）、`src/game/SnowParticleSystem.ts`、`src/game/RescueSimulation.ts`（只读量暴露，不改物理）。
- **验收证据**：`tests/anim-state.ts` 断言（如 stuckDepth=0.75 → sink≥0.15；slip=0.5&throttle=1 → 轮速倍率≥2；tension 0 vs 1 → sag 差 ≥0.4 m）；动态录制：L14 陷雪脱困 + 深雪打滑 各 15 s 视频。

### P4 画面与环境（五章差异化）
- 新增 `src/game/chapterEnv.ts`：`CHAPTER_ENV[chapterId]` 环境档（不改 `ChapterDefinition` 存档字段，只按 `level.chapterId` 查表）：
  | 章 | 天空/雾 | 光照 | 地面/植被/道具 | 粒子 |
  |---|---|---|---|---|
  | 1 Pine Valley 初雪 | 暖白高空、薄雾 | 低角度暖阳 | 新雪亮白、村镇木屋+彩旗+路灯 | 稀雪 |
  | 2 Frozen Pass 冰封山路 | 冰蓝、冷雾 | 冷白高对比 | 大面积冰面（粗糙度 0.08+裂纹贴图）、护栏雪杆、冰柱 | 风雪砂 |
  | 3 Deep Forest 深雪森林 | 墨绿灰、低云 | 散射柔光 | 密林（树密度 ×1.6）、倒木、深雪带、蓝绿阴影 | 树挂落雪 |
  | 4 Blizzard Ridge 暴风雪 | 灰白、浓雾能见度↓ | 平光 | 风蚀雪脊、旗门、雪墙、路灯橙光 | 强风线+雪幕 |
  | 5 Alpine Summit 极限 | 紫蓝高空、日出橙边 | 强侧逆光+长阴影 | 裸岩+雪冠、缆车塔、峰顶信标 | 高空冰晶 |
- 材质升级：雪地 3 档（新雪/压实/深雪，`MeshStandardMaterial` + 细节 noise 法线 CanvasTexture）；冰面 `roughness 0.08` + 半透明裂纹层 + 简易环境反射；车辙从"画在雪 canvas"升级为加深+边缘堆积（限制历史长度，环形清理）。
- 灯光：车头 2 盏 `SpotLight`（夜间/暴风雪自动开；近光角 0.5、距离 26；阴影只给主光 1024，且只在 `graphicsQuality=high` 开启）；`applyWeather` 与 `CHAPTER_ENV` 合并为统一 `applyAtmosphere(weather, chapterId)`。
- HUD 减字：目标面板只留图标+进度条+距离；banner 改成"图标 + ≤8 字"；保留失败原因与升级建议（这两处文字是有信息量的）。
- 性能：`graphicsQuality low/medium/high` 映射到像素比（1/1.5/2）、阴影开关、粒子上限、树密度；目标：中端机 high ≥ 45 fps、low ≥ 55 fps。
- **受影响文件**：新增 `src/game/chapterEnv.ts`；`src/game/RescueWorld.ts`（`applyChapterEnv`、`buildForestTrees` 按密度、冰面/雪地材质、章节道具组、雾带）；`src/game/GameManager.ts`（`applyWeather` → `applyAtmosphere`、车灯 SpotLight、画质档位）；`src/game/SnowParticleSystem.ts`；`src/ui/PlayingHUD.tsx`（减字）；`tests/map-check.ts`（新增：每章环境档加载不报错、树数量 ≤ 上限）。
- **验收证据**：`tests/perf-probe.mjs` 5 章各 30 s 的 fps/calls/triangles 表（与 P0 基线对比）；5 章同机位截图拼图。

### P5 玩法深化与数值复验
- 新增/强化（均走真实物理输入，无传送/无直接改目标坐标）：
  1. **挂缆/解缆动作闭环**：到车前/车侧 2.8 m 内按动作键 → 角色播 `attach_hook` 1.2 s → 绞盘连接（替代"车内一键连接"）；解缆同理。
  2. **担架转运（需装备折叠担架）**：重伤员不能抱起，必须 `treat` 后 `lift_carry`（0.8 s）→ `carry_walk` 走到车尾 2.5 m 内 → 装车（`board`）；无担架时提示"需要担架"。
  3. **物资装卸动作**：到达装卸点多停 0.4 s，角色下车搬箱（0.9 s/件）装车，而非瞬移。
  4. **装备功能逐项验收**（对应测试脚本）：绞盘（牵引力门槛+卷扬）、防滑链（冰面抓地）、拖车绳（轻车 +35% 拉力）、探照灯（夜间/暴风雪视野加成：雾密度/−12%）、维修包（+40% 耐久，1 次）、医疗包（重伤治疗）、担架（重伤员转运）。
  5. **L16–L20 配置门槛复验**：`test:rescue` 的 min build 校验 + 真实输入通道 E2E 逐关跑 L14 / L18 / L20（满配 vs 初始配置对比：初始配置应测出"牵引力不足/深雪通过性不足"拦截）。
- **受影响文件**：`src/game/RescueSimulation.ts`（`handleActionInput`、`stepOnFoot`、`computeContextAction`、新状态字段）、`src/game/progression.ts`（`evaluateReadiness` 与装备需求）、`src/game/levels.ts`（补齐 L16–L20 的装备/属性门槛，仅在验收发现缺口时改）、`src/game/GameManager.ts`、`src/ui/PlayingHUD.tsx`（动作键图标随语境切换）、`tests/smoke.ts` / `tests/rescue-check.ts`。
- **验收证据**：`npm test` / `test:rescue` 全绿；E2E：①人员救援全流程（下车→蹲下救治→担架→装车→送达）②车辆拖拽全流程（挂缆→卷扬→拖行→入圈）③失败路径（超时/耐久归零给出升级建议）。

---

## 3. 受影响文件汇总

| 文件 | P1 | P2 | P3 | P4 | P5 |
|---|---|---|---|---|---|
| `src/game/VehicleModels.ts` | ● 重建四车 | ● 角色/装备 | ● updateVisuals | | |
| `src/game/vehicleGeometry.ts`（新） | ● | | | | |
| `src/game/RescueAnimator.ts`（新） | | ● | ● | | ● |
| `src/game/chapterEnv.ts`（新） | | | | ● | |
| `src/ui/VehicleShowcase.tsx` | ● 旋转/缩放 | | | | |
| `src/game/RescueSimulation.ts` | | ● 状态暴露 | ◐ 只读量 | | ● 交互流程 |
| `src/game/GameManager.ts` | | ● | ● | ● | ● |
| `src/game/RescueWorld.ts` | | ● | ● | ● | |
| `src/game/SnowParticleSystem.ts` | | | ● | ● | |
| `src/ui/PlayingHUD.tsx` | | | | ● | ● |
| `src/game/levels.ts` / `progression.ts` | ◐ 文案 | | | | ● 门槛复验 |
| `src/game/vehicles.ts` | ◐ 升级外观阈值 | | | | |
| `tests/*` | ● rigs | ● anim-state | ● anim-state | ● map-check | ● smoke/rescue |

● 主要改动　◐ 少量同步

---

## 4. 需要你拍板的三件事

1. **挂缆要不要变成"下车走过去挂"？**
   - A（推荐）：连接/解开绞盘必须下车走到车尾 2.8 m 内做 1.2 s 挂缆动作，卷扬仍在车内；医疗/担架/维修/装卸本来就在地面上做。
   - B：保留"车内靠近即连"，只把地面动作（治疗/维修/担架/装卸）做成动画。
2. **阶段顺序**：按 P0→P5 顺序（建模→角色→动画→画面→玩法），还是想先看到画面变化（把 P4 提前）或先加玩法（P5 提前）？
3. **画质降级**：中低端机默认 `graphicsQuality=medium`（关实时阴影、粒子减半、像素比 1.5），是否接受？还是默认全高、卡了再手动切？

---

## 5. 不做的事（边界）

- 不引入外部 glb/贴图/骨骼动画库；全部程序化生成，保持离线可构建。
- 不改存档结构、金币、解锁、结算字段；不改已有的 20 关任务目标定义（除非验收发现门槛缺口）。
- 不做传送/瞬时换位/伪造救援结果；所有新动画读真实物理量（`stuckDepth/slip/tension/speed/state`）。
- 不一次性合并所有阶段：每阶段改完 → 测试 → 截图/数值证据 → 再进下一阶段。