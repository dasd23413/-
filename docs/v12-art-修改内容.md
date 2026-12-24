# Snow Rescue v12 美术整改（TapTap 驳回第 3 条）

日期：2026-12-23　项目：`alpine-plow`（Three.js 0.188 + React + Vite，手机竖屏）

## 0. 起因：TapTap 首轮驳回第 3 条原文

> 3. 当前游戏美术表现仍有提升空间，请按以下方向优化：玩法框架与竖屏操控界面清晰统一，救援车主体辨识度不错，但场景中的雪地、树木、建筑与障碍物仍偏基础几何体且缺少地表纹理与光影层次，建议补齐正式低模细节、积雪材质与环境阴影以增强雪地氛围；不同天气章节目前主要依靠整体调色区分，在能见度较低或道具较多的场景下远近层级偏弱，建议强化前景主体与背景环境的明暗和色彩对比，并丰富风雪粒子与路面痕迹等细节；车库与关卡选择界面存在局部文字与背景线条重叠或边缘截断的情况，建议统一排版安全边距与字号层级，让数值、章节信息和操作按钮更加清爽易读。

本次只改游戏本体（不改 TapTap 素材、不提审），逐条对应如下。

---

## 1. 场景：雪地 / 树木 / 建筑 / 障碍物 / 地表纹理 / 光影

### 1.1 雪地：程序化法线贴图 + 五层地表绘制
`src/game/RescueWorld.ts`
- 新增 `createSnowNormalTexture(256)`：可平铺的雪面微起伏法线贴图（沿 X 方向的风成雪脊 + 软性横向摆动 + 大沙丘 + 细雪粒，全部用 2π 整数倍周期保证无缝），`repeat 22×22`，`normalScale 0.72`，只挂在地面 `groundMat.normalMap`（软件渲染 / 测试环境自动跳过）。雪面第一次在方向光下有了真实起伏。
- `groundMat.envMapIntensity = 0.45`，压低 IBL 泛白，避免雪面过曝把法线与阴影洗掉。
- `paintBaseSnow()` 地表绘制从「纯色 + 650 个 2×2 噪点」扩为：
  1. **光照方向大渐变**：按章节 `sunAzimuth` 在雪原上铺「迎光暖白 → 透明 → 背光冷灰（`snowShadeRgb`）」的线性渐变，整张雪原有了统一的受光/背光关系；
  2. **风吹积雪斑**：28 个确定性（LCG）椭圆径向渐变斑块，亮/暗交替，打破平涂；
  3. **风成雪纹**：沿章节风向量 `(windX, windZ)` 画 26–52 条带弧度的明/暗细纹（暴风雪章节更密更长），与法线贴图叠加后呈现吹雪地形；
  4. **雪晶闪点**：240 个 1–2.6 px、透明度 0.5–0.8 的亮点，颗粒感更强。

### 1.2 光影：真正的环境阴影（这是此前画面「平」的主因）
`src/game/GameManager.ts` / `src/game/chapterEnv.ts`
- **找到根因**：阴影贴图一直在渲染，但 `hemiLight`（1.0+）+ `scene.environment`（IBL ~0.6）+ 太阳 2.0 的补光总量过大，ACES 把受光与背光雪都压到白色肩部，投影完全看不出来。
- 重新配光（`resolveChapterEnv`）：`hemiBase` 日/暴雪/夜 = **0.18 / 0.19 / 0.20**，`sunBase` = **2.25 / 2.0 / 1.15**（day 2.25 与旧测试口径保持一致）；`scene.environmentIntensity = 0.14`。受光雪≈暖白，背光雪≈冷灰，松树、木屋、钟楼、车辆都投下清晰阴影（见 ch1 vantage / ch2 play / ch3 play）。
- **阴影级联跟随焦点**：新增 `updateShadowFocus()`，阴影正交框 `±34 → ±46 m`、贴图 `1024 → 2048`（质量 high；medium/battery 自动降级），并沿朝向前移 9 m（`SHADOW_LOOKAHEAD`），2 m 网格吸附防抖；演练/同机位截图（`cameraOverride`）时以 lookAt 为中心。此前阴影框固定在原点，车前方 30 m 的城镇建筑根本不在阴影范围内。
- `renderer.shadowMap.type = PCFSoftShadowMap`；`shadow.bias -0.0004 / normalBias 0.035 / near 4 / far 190`。
- 补全投影对象：场景布局（雪墙/路旁松树/路桩）、森林树全部层（树干+三层枝+三层积雪+雪裙）、木屋全部部件、地标 box/cyl、章节道具全部 `castShadow`，并给能接影的网格打开 `receiveShadow`（软件渲染自动关闭）。

### 1.3 植被 / 建筑 / 障碍物低模细节
- **路旁松树**（布局实例化）：由「圆柱 + 单个圆锥」升级为 **5 层实例化**：树干 + 下层枝 + 上层枝 + 两层积雪帽 + 每棵随机色调；颜色跟随章节 `treeLeaf / treeLeafDeep / treeCap`（此前写死深绿，与章节森林脱节）。`layoutInstanced` 仍只增加 3 个 draw call。
- **深林松树**：新增第 7 层「树干根部雪裙」（`ConeGeometry(2.35,0.72,9)`），树不再是插在雪面上的圆锥，而是被积雪堆住。
- **雪墙**：`SphereGeometry` 光球 → `createSnowLumpGeometry(1)` 不规则雪堆，带逐实例明暗色差与 `castShadow/receiveShadow`。
- **木屋 `createChalet`**：
  - 新增 3 道深色原木横缝（不再是光滑盒子）；
  - 前檐加厚积雪檐口 + 7 根垂挂冰凌（半透明冰材质）；
  - 门旁暖色门灯（emissive）；
  - 屋脚既有雪堆保持并整体参与投影/接影（`traverse` 统一设置）。
- **地标 / 章节道具**：`box()/cyl()/addProp()` 全部接收阴影；`applyChapterEnv` 同步更新布局雪堆/松树材质，章节切换不残留旧色。

### 1.4 章节差异：从「换色」到「换光 + 换层次 + 换粒子」
`src/game/chapterEnv.ts`、`src/game/SnowParticleSystem.ts`
- 暴风雪/夜间把更多光强压到主光：`sunBase` 暴雪 1.15→2.0、夜 0.5→1.15，`hemiBase` 0.98→0.19 / 0.66→0.2 —— 低能见度章节里车、雪墙、路桩保持清晰轮廓与投影，背景被雾吞掉，**前景主体与背景的明暗对比**明显拉开（ch4 play 可见：近景车+车辙清晰、远景松树/被困面包车沉入雾中）。
- 雪面绘制按章节参数分别变化：光照渐变按 `sunAzimuth`、雪纹按 `windX/windZ` 与风力强弱、色调按 `snowShadeRgb/snowBase/speckle`（初雪暖白、冰封冷蓝、深林墨绿、暴风雪灰白、山顶紫蓝）。
- **风雪粒子分远近两层**：
  - 环境雪改用**圆形柔边贴图**（`makeSoftDotTexture`），不再是方形像素点；
  - 新增 **近景雪幕层**（190 个/软件渲染 90 个）大号柔边雪片，围绕镜头 ±22 m 循环、风速耦合 ×1.55、下落更快 —— 与远景小雪形成视差；数量/尺寸/透明度随天气与章节密度缩放（晴朗 16% 透明、中雪 32%、暴风雪 50%）。
  - 粒子总量：ch1 350 → ch4 700（暴风雪）。
- **路面痕迹** `markTireTracks()` 加深：雪脊亮边（白色 0.26 圈）→ 车辙软肩 0.36 → 深色压实核 0.42 → 前后两个胎块压痕；配合吹雪纹理与投影，车辙在暴风雪章节也能读出。

---

## 2. 车库 / 关卡选择 UI 排版

`src/ui/GarageModal.tsx`、`src/ui/VehicleShowcase.tsx`、`src/ui/LevelSelectScreen.tsx`、`src/ui/scene.tsx`

### 2.1 车库（解决「文字与背景光环线条重叠 + 边缘截断」）
- **车辆名 / 定位 / 四维数值从 3D 展台画布中迁出**，放到画布正下方的独立信息条（`ACTIVE RIG` 橙 Kicker → 22 px 车名 → 右侧定位 + 4 列等宽数据：速度/抓地/绞盘/耐久，10 px 标签 + 15 px 等宽数字）。展台里只剩车与光环，不再有任何叠在黄色/蓝色圆环上的文字。
- 顶部「返回 / 金币」与展台内复位按钮错开：复位按钮移到展台**右下角**并加深色圆形底（此前与右上角金币重叠）。
- 统一 20 px 安全边距（`px-5`；返回按钮光学边距 `px-4 + TextAction`）、字号层级：Kicker 10 / 次级 12 / 正文 15 / 标题 22；底部行分隔线全部内收在同一 20 px 边距里。
- 装备页展示条改为「槽位 n / N + 状态（已安装/未安装/未拥有）」，不再用 4 格车辆数值；基地页只展示名称；涂装页色卡 40×40 对齐。
- 去掉所有无意义圆角卡片：列表为裸露行 + 左侧 3 px 橙色激活条。

### 2.2 关卡选择（解决「章节 tab 截断 / 描述截断 / 硬编码 05 / 背景白箭头」）
- **章节 tab**：横向滚动条（右边缘把「4. Blizzard Ridge」切掉）改为 **5 等分网格**，长英文名自动折行完整显示（`1. Pine Valley` / `2. Frozen Pass` / `3. Deep Forest` / `4. Blizzard Ridge` / `5. Alpine Summit`），激活项橙色下划线。
- **章节文案**：去掉 `truncate max-w-[52%]`，描述完整两行显示；Kicker 显示「第 N 章 · 0N / 05」。
- **进度数字**：去掉硬编码的「05 / 20」，改为「通关 a/b（本章）」+「全部进度 c/20」两列对齐。
- **路线节点条**：节点圆 32 px（完成打 ✓、未解锁锁形），下方只显示星级；节点行加粗 + 柔光，路线不再穿过文字。
- **底部关卡档案**：`#id · 天气` Kicker → 24 px 关卡名 + 副标题 → 描述 → **固定 2 列信息栅格**（推荐车辆 / 奖励 / 限时 / 出勤评估，10 px 标签 + 12.5 px 值），高度稳定不跳动；主按钮 `出勤 · #1` 醒目，未解锁为描边占位。
- **背景 ChapterScene SVGs 重画**：原 100×100 横版在竖屏 `slice` 缩放 4 倍，雪帽三角形被放大成「白色箭头」且固定悬浮在空中。改为 **100×180 竖版构图**：天空渐变 + 太阳/月亮柔光（放在章节文案与路线节点之间的空白天空区，不与任何文字重叠）→ 远山 + 雪帽 → 中景山脊 → 地平线松树林 → 起伏雪原 3 层渐变 → 前景积雪松 → 中雪圆点 / 暴风雪斜线（90 条）。

---

## 3. 验证

| 项目 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 0 错误 |
| `npm run build` | 成功（vite 4.9 s） |
| `tests/chapter-env.ts` | ALL CHAPTER-ENV CHECKS PASSED |
| `tests/map-check.ts` | 通过（exit 0） |
| `tests/v11-p3-layout.ts` | 47 PASS / 0 FAIL |
| `tests/anim-state.ts` | ALL ANIM-STATE CHECKS PASSED |
| `tests/smoke.ts` | ALL TESTS PASSED |
| `tests/p6-features.ts` | 100 PASS / 0 FAIL |
| `tests/v11-p1-flows.ts` | ALL PASSED |
| `tests/v11-p2-narrative.ts` | ALL PASSED |
| `tests/rescue-check.ts` | RESCUE CHECK PASSED |

### 3.1 五章实机运行数据（390×844 @2x，high 画质，`docs/v12-art-chapters.json`）

| 章节 | 关卡 / 天气 | 阴影贴图 | 地面法线 | 粒子可见数 | Draw calls | 三角形 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 初雪暖阳 | L1 day_clear | 2048 | ✓ | 350 | 735 | 229,766 |
| 2 冰封冷蓝 | L5 day_clear | 2048 | ✓ | 490 | 776 | 232,798 |
| 3 深林墨绿 | L9 flurries | 2048 | ✓ | 420 | 710 | 229,398 |
| 4 暴风雪 | L14 blizzard | 2048 | ✓ | 700 | 386 | 157,112 |
| 5 山顶紫蓝 | L18 blizzard | 2048 | ✓ | 595 | 504 | 184,180 |

- 帧率：无头 Edge 采集窗口同时受多实例抢核影响，同配置多次采集在 35–58 fps 区间波动（清理残留进程前一轮为 49–58 fps）；绘制调用与三角形数相比 v11 P5（calls 254 / tris 97.6k，裁剪包场景）增加来自完整关卡布局与 2048 阴影 pass。阴影分辨率在设置中随画质降级（medium 1024 / battery 关闭阴影）。
- 本章改动未改动任何碰撞、关卡布局、车辆参数、存档结构与 UI 交互契约（`aria-label="#N 节点"`、按钮文案保持，`v11-p1/p2/p3/p6` 回归全绿）。

### 3.2 UI 验证
- 中/英双语：车库 5 个 tab + 关卡选择 + 第四章切换。
- 视口：390×844（基准）、412×915、430×932，无横向滚动、无文字截断、无元素重叠。

---

## 4. 素材清单

- 截图（`docs/screenshots/`，24 张，780×1688 或 824×1830 / 860×1864）：`v12-art-ch{1..5}-*-play.png`、`v12-art-ch{1..5}-*-vantage.png`、`v12-art-levels-{zh,en}.png`、`v12-art-levels-ch4-{zh,en}.png`、`v12-art-garage-{vehicles,upgrades,equipment,paint,base}-zh.png`、`v12-art-garage-vehicles-en.png`、`v12-art-vp{412,430}-{levels,garage}.png`
- 视频：`docs/videos/v12-art-gameplay.mp4`（780×1688 @30 fps，30.8 s，13.4 MB；ch1 小镇 → ch3 深林 → ch4 暴风雪 实机驾驶，CDP screencast 逐帧录制 + ffmpeg 合成）
- 数据：`docs/v12-art-chapters.json`
- 复现脚本：`%TEMP%\sr-e2e\v12-art-shots.mjs`（截图）、`v12-art-video.mjs`（录屏）

## 5. 遗留与建议

1. **TapTap 商店 5 张截图仍是整改前画面**（v3 提审版本 V-20261223 在审中）。待本轮视觉确认后，建议用本目录新截图重新裁切 780×1688 替换 `screenshots` 字段并再提审，否则审核看到商店图与实机不一致。
2. 法线贴图目前是全局统一风纹（不随章节风向旋转）；若后续要更精细，可按章节把 `groundNormalTex.rotation` 设为风向量角度。
3. 阴影跟随焦点在快速转向时 2 m 步进，极少数情况下可见 1–2 帧硬边跳动，可进一步改为平滑插值。