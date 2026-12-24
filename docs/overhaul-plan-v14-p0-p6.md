# 《雪地救援》v14 全面 3D 场景与美术品质升级 · 技术方案（P0–P6）

日期：2026-12-24　基线：v13（V-20261223 送审版）　目标平台：手机竖屏浏览器优先（PC 兼容）
**美术管线原则：所有可见的造型资产一律走 3D 建模（Blender 4.2.3 无头建模 → 导出 GLB → 运行时加载），不在代码里用基础几何体拼「程序员美术」。**

---

## 0. 现状审计（读码结论）

| 维度 | 现状（v13） | 判定 |
| --- | --- | --- |
| 渲染架构 | three `^0.188.0` + React 19 + Vite 8；`WebGLRenderer` + ACESFilmic + `PCFSoftShadowMap`；`PMREMGenerator + RoomEnvironment` 作 IBL；`FogExp2`；**无 EffectComposer / 后处理**；`scene.background` 为**纯色** | 缺天空层次、缺泛光 |
| 地形 | `PlaneGeometry(180,180,72,72)`（**2.5 m 网格**）；`groundHeightAt()` 仅 4 项：东北山顶抬升（5.2 m）、北侧缓坡（2.2 m）、外圈碗形抬升、冰湖下凹 + `TerrainSkeleton` 波浪丘陵（14 套） | 起伏单调、无山脊/断崖；网格粗 |
| 地面材质 | `MeshStandardMaterial` + 512² 动态 Canvas + 256² 程序化法线；粗糙度常量 0.86 | 贴图拉伸；无粗糙度/闪点 |
| 山体 | `buildMountainRing()`：**14 个 `ConeGeometry(r,h,7)` 圆锥** + 雪帽圆锥（代码几何体） | 程序员美术，最大短板 |
| 植被 | `buildForestTrees()`：84 株 × 8 层 `ConeGeometry` 实例化圆锥（代码几何体） | 程序员美术，形态单一 |
| 建筑/道具 | 木屋、钟楼、喷泉、路灯、救援基地、雪堆、雪墙、松树、地标门架全部是代码 `Box/Cylinder/Cone/Extrude` 拼装 | 程序员美术 |
| 天气 | `chapterEnv.ts` 5 章 × 4 天气调色 + 雾密度；单层 `SnowParticleSystem` | 靠调色区分，缺天空/云/太阳/极光/吹雪 |
| 已有 3D 建模资产 | Blender 脚本 `tools/blender/*.py` + `lib_modeling.py`（Blender 4.2.3 位于 `D:\tools\blender\blender-4.2.3-windows-x64\blender.exe`）已产出 17 个 GLB：4 车、4 升级件、7 装备、2 角色（17 骨骼 + 13 动画），共 3.22 MB | 管线成熟，可直接扩展到环境资产 |
| 玩法/关卡 | 10 界面、5 章 20 关、14 套地形骨架、`LEVEL_LAYOUTS`（route/roadWidth/props/landmarks/areas）、绞盘/拖拽/下车步行/背负/担架/物资搬运 | 必须全部保留 |
| UI | v11/v13 设计系统；Outfit / Plus Jakarta Sans 外链加载 | 离线可能回退；部分界面纯渐变底 |
| 测试 | 13 套：smoke / anim-state / map-check / rigs / rescue-check / chapter-env / p6-features(100) / drive-metrics / v11-p1 / v11-p2 / v11-p3(47) / v11-p5-feel / l14-physics | 改造必须全绿 |

**一句话**：车、人、装备已经是 GLB 美术资产，拖后腿的是环境——山、树、岩石、建筑、道具全是代码拼的几何体。

---

## 1. 目标与美术基准

- 风格：**Stylized Realism（风格化写实）**——真实光照与材质逻辑 + 略夸张的比例与色彩。
- 色板：冷蓝雪（#dbe9fa / #9db8d6 / 阴影 #4a647f）+ 暖橙人工光（#ff9a3c / #ffc46b）+ 松绿（#1f4a3d / #2f6b55）+ 岩灰蓝（#3a4552 / #56606e）。
- **资产全部来自 Blender 建模**：低模到中模的雕刻/置换/倒角/烘焙管线，真实枝层云杉、带雪帽的岩块、带原木墙与冰凌的木屋、带细节的缆车塔/瞭望屋/残骸。
- 性能预算（手机竖屏）：
  - high 档：draw calls ≤ 520、三角形 ≤ 320k、DPR ≤ 1.5、阴影 2048（v13 ch4 实测 469 / 213k）；
  - battery 档：calls ≤ 300、无阴影、无后处理；软渲染 `isSoftwareGl` 走极简路径。

---

## 2. 资产管线：Blender 建模 → GLB → Three 加载

### 2.1 流程（沿用并扩展现有 `tools/blender`）

```
tools/blender/env/*.py  ──(blender -b --factory-startup -P)──▶  public/models/env/*.glb
                                                              public/textures/snow/*.png（Blender 烘焙）
        │
        ▼
tests/model-stats.ts（扩展） / tests/v14-assets.ts   ← 校验：文件存在、节点名、材质名、tris 预算
        │
        ▼
src/game/env/AssetLibrary.ts  ← GLTFLoader 一次性加载 + 材质名映射 + 章节调色 + InstancedMesh / LOD
```

- 建模脚本按类别拆分，每类产出独立 GLB；**节点命名、材质命名写进 `docs/model-spec.md` v14 章节**，导出打印 `[export] <path> meshes=<n> tris=<n>`。
- 材质：GLB 内嵌 `Principled BSDF`（baseColor / roughness / metallic / emission），运行时 `AssetLibrary` 按材质名映射到 three 材质并在章节切换时调色（保留章节色板）。
- 坐标约定同现有车辆：Blender (x, y, z) → three (x, z, −y)，正面朝 Blender −Y。
- 每个资产导出 **LOD0 / LOD1 两份网格**（同 GLB 内两个节点），运行时按相机距离切换；远景（>60 m）用 LOD1。

### 2.2 新增建模脚本与资产清单（预算：单资产 tris 上限）

| 脚本 | 产出 GLB | 造型内容 | 预算（tris） |
| --- | --- | --- | --- |
| `env/terrain.py` | `env/terrain_valley.glb` + `public/textures/terrain/height_256.png` | 180 m 可玩谷地：细分网格 + 山脊/断崖/雪檐置换，走廊区保持平坦；**同步烘焙 256² 高度图**供 `groundHeightAt` 采样，保证物理与视觉一致 | 40k |
| `env/mountains.py` | `env/mountains_near.glb` / `mountains_mid.glb` / `mountains_far.glb` | 3 层连绵山脊（雕刻 + ridged 置换 + decimate），顶点色/材质分区 rock/snow，替代 14 个圆锥 | 3×18k |
| `env/rocks.py` | `env/rock_a/b/c.glb`（各含 LOD0/LOD1） | 3 种带棱角岩块 + 顶点雪帽/雪裙 | 3×1.5k |
| `env/trees.py` | `env/spruce_a/b.glb`、`deadwood_a/b.glb`、`bush_a/b.glb` | 真实分层枝干云杉（树干 + 5–6 层不规则枝盘 + 积雪团）、枯树、雪压灌木 | 云杉 3.5k/株、其余 0.6–1.2k |
| `env/architecture.py` | `env/chalet_a/b.glb`、`watchtower.glb`、`cable_tower.glb`、`fence.glb`、`power_pole.glb` | 原木圆柱墙 + 石基 + 冰凌 + 烟囱的木屋 2 变体、瞭望屋、缆车塔、围栏段、电线杆 | 木屋 6k、其余 1.5–3k |
| `env/props.py` | `env/crate.glb`、`barrier.glb`、`cone.glb`、`wreck.glb`、`snow_pile_a/b.glb` | 事故残骸车体、货箱、路障、反光锥、雪堆 2 变体、警示牌 | 0.5–3k |
| `snow_bake.py`（材质烘焙） | `public/textures/snow/{albedo,normal,roughness}.png` 512² | Blender 里用噪声纹理节点 + Cycles/Eevee 烘焙可平铺雪地 PBR 贴图集 | — |
| `vehicles/` 追加 | 在 4 辆车 GLB 上追加 `snow_cap` 节点 | 车顶/引擎盖/铲刀顶的建模积雪层（可按速度做透明衰减） | +0.8k/车 |

**规模控制**：新增 GLB 总计 ≈ 2.8–3.5 MB（原始模型 3.22 MB），合计 ≤ 7 MB；gzip 后 ≤ 4 MB。
**兼容**：`public/models/vehicles|equipment|characters|upgrades` 原有 17 个 GLB 与节点契约不动。

### 2.3 运行时只做「引擎该做的事」

代码不生成任何造型几何体，只负责：
- `AssetLibrary`：加载 GLB、缓存模板、按需 `clone` / InstancedMesh / LOD 切换；
- 材质通道：材质名映射 + 章节调色 + 积雪闪点等 shader 注入；
- 天空/极光/雾/粒子/后处理（渲染域，非造型）；
- 物理：从 `terrain_valley` 烘焙的高度图采样（`groundHeightAt` 改为查表 + 双线性插值），走廊区与 v13 逐点一致。

---

## 3. 总体架构（不推翻现有模块）

`RescueWorld` 对外接口（`groundHeightAt / getSurfaceAt / applyLevelLayout / applyChapterEnv / loadMission / updateAnimations`）不变；物理、任务、关卡数据、存档零改动。

```
public/models/env/            ← Blender 导出的环境 GLB（新增）
public/textures/snow|terrain/ ← Blender 烘焙贴图（新增）
src/game/env/
  AssetLibrary.ts     GLTF 加载缓存 + 材质名映射 + 章节调色 + LOD
  TerrainLoader.ts    地形 GLB + 外裙环 + 高度图采样接 groundHeightAt
  ScatterField.ts     撒点（沿路线/区域规则 + 禁放区）+ InstancedMesh 管理 + 障碍登记
  SkyDome.ts          渐变穹顶 + 太阳/月盘 + 星空 + 极光 + 薄云（shader）
  Atmosphere.ts       低洼冷雾片、贴地吹雪、远景粒子层
  SnowMaterial.ts     注入烘焙 PBR 贴图 + 世界坐标双尺度 UV + 雪晶闪点 + 动态 macro（车辙/清雪）
  PostFX.ts           EffectComposer(RenderPass→UnrealBloomPass→OutputPass)，仅 high 档
  VehicleFx.ts        积雪层透明度、体积车灯锥、雪地光斑、轮胎雪雾、尾灯
tools/blender/env/*.py ← 新建模脚本（新增）
```

`RescueWorld` 内替换：`buildMountainRing()` → 加载 `mountains_*.glb`；`buildForestTrees()` → 撒点 `spruce_*.glb`；`buildTownBuildings()/buildClockTower()/buildRescueBase()/buildFrozenLake()` 内的代码几何 → `chalet/watchtower/cable_tower/pole...glb`；`groundGeo` → `terrain_valley.glb`；`buildChapterProps()/buildLayoutGroup()` 里的 `stake/signpost/arch/flag_gate/snow_wall/pine` 代码几何 → `props/*.glb`（保留布局坐标与朝向数据）。

---

## 4. 分阶段实施方案

### P0 基线冻结与资产规格（前置）
- 固化基线：`tsc --noEmit`、`npm run build`、13 套测试；五章同机位 play + 广角截图；`tests/perf-probe.mjs` → `docs/v14/perf-baseline.json`。
- 写 `docs/model-spec.md` v14 章节（每个 GLB 的节点名、材质名、尺寸、原点、LOD 命名、tris 预算）与 `docs/v14/visual-spec.md`。
- 扩展 `tests/model-stats.ts` 统计 `public/models/env/*.glb`；建 `tests/v14-assets.ts` 骨架（资产存在/预算/节点契约）。
- 交付：基线 JSON、基线截图、规格与模型契约文档。

### P1 地形 · 山体（Blender 建模）
- `env/terrain.py`：Blender 细分 144×144 网格（1.25 m），多频 ridged 置换 + 断崖台阶 + 雪檐（沿山脊的雪堆边缘）；可通行走廊（城镇/基地/冰湖/森林核心/道路两侧/skeleton mask）用遮罩压平；导出 `terrain_valley.glb` + 256² 高度图 PNG（走廊区与 v13 `groundHeightAt` 逐点对齐）。外裙环 90→520 m 低模同脚本生成。
- `env/mountains.py`：3 层山脊（r≈150 / 230 / 330）环状连续网格，置换出峰谷线，按坡度/高度分 rock/snow 材质；decimate 到预算；`castShadow=false`、接受雾。
- `TerrainLoader.ts`：加载地形 GLB；`groundHeightAt` 改查高度图（双线性）+ 原 skeleton 逻辑；`getSurfaceAt` 不变。
- **测试** `tests/v14-terrain.ts`：城镇/湖/基地/道路采样高度与 v13 基线差 <0.05 m；山脊峰值 ≥ 25 m；相邻顶点 |Δh| < 1.5 m；高度图与 GLB 顶点误差 < 0.1 m。
- 验收：五章同机位 + 山体广角截图；物理/关卡测试全绿；calls 增幅 ≤ 20。

### P2 雪地 PBR 材质（Blender 烘焙）
- `snow_bake.py`：在 Blender 里用程序纹理节点搭雪地材质，烘焙出 512² `albedo / normal / roughness` 可平铺贴图（albedo 含蓝白雪斑与风蚀波纹、normal 含 sastrugi 与颗粒、roughness 雪 0.80–0.88 / 压实 0.60）。
- `SnowMaterial.ts`：注入世界坐标双尺度 UV（24 m 大尺度 + 6 m 细节）+ 视角相关雪晶闪点 + 原动态 Canvas 作为 macro 乘性层（清雪露沥青、车辙、道路、深度雪）→ 玩法语义不变；冰湖 `MeshPhysicalMaterial`（clearcoat + 贴图法线）。
- 车辙 `markTireTracks` 双层绘制（深槽 + 两侧雪垄高光）。
- 验收：ch1/ch4 近景对比图；闪点连续 3 帧不闪烁；draw calls 不增。

### P3 3D 环境资产库与五章布置
- 按 §2.2 完成 `rocks.py / trees.py / architecture.py / props.py` 建模与导出；每个资产独立检查截图（Blender 视口渲染或 three 内资产检视图）。
- `ScatterField.ts` 撒点：沿 `layout.route` 外侧 3–10 m 与 `areas`（start/event/end）周边；`distanceToRoute < roadWidth/2 + 1` 禁放；`staticObstacles` 只登记大件；每章实例上限（云杉 ≤ 160、岩石 ≤ 140、道具 ≤ 120），`InstancedMesh` 按资产分组，LOD 切换。
- 章节调色：按材质名（`snow_cap / canopy / canopy_deep / rock / wood / metal / glass_glow`）套 `chapterEnv`。
- 替换：`buildForestTrees / buildMountainRing / 木屋 / 钟楼 / 救援基地 / 地标门架 / 雪墙 / 路牌 / 标杆` 全部改为加载 GLB；`LayoutProp` 坐标数据不动。保留轻量人工光源（路灯 PointLight、信标）与碰撞体。
- 验收：五章 play 截图；资产近景检视图；单章新增三角形 ≤ 60k。

### P4 天空 · 光照 · 雾 · 粒子 · 后处理（渲染域）
- `SkyDome`：天顶→地平三段渐变（由 `env.skyColor` 派生）+ 太阳/月 Mie 光晕 + 夜空星点 hash + ch4/夜景极光丝带 + 薄云 fbm；替换纯色 `scene.background`（软渲染兜底纯色）。
- 太阳/月亮盘 sprite + 光晕；`FogExp2` 主雾 + 谷底低洼冷雾片（4–6 张，随风漂移）；`SnowParticleSystem` 分近景大雪片 / 中景雪粒 / 远景风雪拉丝 + 贴地吹雪带 5 条。
- `PostFX`：`RenderPass → UnrealBloomPass(strength 0.32, radius 0.55, threshold 0.80) → OutputPass`，仅 high 档 & 非软渲；resize 同步。
- 验收：五章同机位截图（含夜/暴风雪）；路灯/车灯/信标自然泛光；ch4 信标仍清晰；high 档帧时回归 ≤ +15%。

### P5 车辆表现与驾驶/救援现场反馈
- **建模追加**（Blender）：4 辆车的 `snow_cap` 积雪节点（车顶/引擎盖/铲刀顶）；待援车残骸细节（`wreck.glb` 用于事故现场散落）。
- 运行时：车漆 `MeshPhysicalMaterial`（clearcoat 1.0 / roughness 0.42 / metalness 0.35）；积雪层按车速>8 m/s 衰减透明；车头体积光锥 + 雪地光斑贴花；轮胎雪雾（按 speed/slip/surface 发射）；刹车/倒车灯自发光切换；排气管白雾 sprite；人物呼救白气；铲雪雪流粒子与 `clearSnowAt` 联动。
- 验收：ch1 行驶视频（车灯 + 雪雾 + 胎痕）、ch4 拖拽 + 信标视频；车漆/积雪近景截图。

### P6 UI 收口 + 全量回归 + 归档
- 字体本地化：Outfit / Plus Jakarta Sans woff2 放 `public/fonts/`，`@font-face` 本地声明，杜绝真机回退。
- 设计 token 收口：字号阶梯 10/11/13/15/20/28、字重 700/800/900、4 pt 间距栅格、圆角 14/12、描边 `1px rgba(255,255,255,.26)`、PANEL 底；十界面逐一核对，清残留卡片/胶囊/边框。
- 界面背景：选关/章节/结算/失败用 v14 实机截图 + 暗化遮罩；安全区（顶 12 / 底 20 px）390/412/430 三视口验收。
- 回归：`tsc`、`build`、13 套旧测试 + `tests/v14-terrain.ts` + `tests/v14-assets.ts`；`perf-probe` 五章 high/battery 双档数据。
- E2E：五章 play、山体广角、地表近景、车灯雪雾、UI 全界面截图；2 段竖屏视频 `v14-scene-gameplay.mp4`。
- 归档：`docs/v14-修改内容.md` + `docs/v14-check.json`；桌面 `2026 12 24\V14全场景升级\`（修改内容.md / 截图 / 视频 / 文档）+ `2026 12 24\00_总览.md`。

---

## 5. 改动文件清单

| 阶段 | 新增 | 修改 |
| --- | --- | --- |
| P0 | `tests/v14-terrain.ts` `tests/v14-assets.ts` `docs/v14/visual-spec.md` | `tests/model-stats.ts`、`docs/model-spec.md` |
| P1 | `tools/blender/env/terrain.py` `mountains.py`；`public/models/env/terrain_valley.glb` `mountains_*.glb`；`public/textures/terrain/height_256.png`；`src/game/env/TerrainLoader.ts` | `RescueWorld.ts`（构造器 / `groundHeightAt` / 删 `buildMountainRing`） |
| P2 | `tools/blender/snow_bake.py`；`public/textures/snow/*.png`；`src/game/env/SnowMaterial.ts` | `RescueWorld.ts`（`groundMat`、`markTireTracks`） |
| P3 | `tools/blender/env/{rocks,trees,architecture,props}.py`；`public/models/env/*.glb`；`src/game/env/{AssetLibrary,ScatterField}.ts` | `RescueWorld.ts`（`buildForestTrees / buildTownBuildings / buildRescueBase / buildChapterProps / buildLayoutGroup` 改加载 GLB） |
| P4 | `src/game/env/{SkyDome,Atmosphere,PostFX}.ts` | `GameManager.ts`（render 循环 / resize / 质量档）、`SnowParticleSystem.ts` |
| P5 | `src/game/env/VehicleFx.ts`、`tools/blender/snow_caps.py` | `VehicleModels.ts`、`GameManager.ts`、4 辆车 GLB 追加 `snow_cap` 节点 |
| P6 | `public/fonts/*.woff2` | `index.html`、`src/ui/*`、`src/index.css` |

不改：`RescueSimulation.ts` 物理与任务判定、`levels.ts` / `missions.ts` / `layouts.ts` 数据、`SaveManager.ts` 存档键、原有 17 个 GLB 的既有节点契约。

---

## 6. 风险与对策

| 风险 | 对策 |
| --- | --- |
| 地形 GLB 与物理高度不一致 | 同一脚本导出 GLB + 256² 高度图；运行时 `groundHeightAt` 查高度图；`tests/v14-terrain.ts` 逐点对比 v13 基线（差 <0.05 m） |
| Blender 材质导出到 three 失真 | 材质统一走 `Principled BSDF` + 材质名映射表；导出后跑 `tests/model-stats.ts` 检查 unmapped material，three 内出资产检视图比对 |
| 模型面数/体积超预算 | `tests/v14-assets.ts` 硬断言每个 GLB tris 上限与总包体积 ≤ 7 MB；LOD1 兜底 |
| 移动端帧率下降 | InstancedMesh + 共享材质 + LOD2 档 + 后处理仅 high 档；`perf-probe` 每阶段守卫 |
| 建模脚本坑（重名后缀/坐标/join 变换） | 沿用 `tools/blender/README.md` 既有约定；环境资产不 join 跨材质对象，节点名按契约 |
| Bloom 导致雾天发糊 | 阈值 0.80 只让自发光/太阳/灯过曝；ch4 单独截图验收 |
| 软渲染 / battery 档 | 不加载 LOD0、无后处理、无新法线，天空用纯色兜底 |

---

## 7. 排期（按执行轮次）

| 阶段 | 内容 | 预估 |
| --- | --- | --- |
| P0 | 基线 + 规格 + 资产契约 + 测试骨架 | 0.5 轮 |
| P1 | Blender 地形 + 三层山脊 → GLB + 高度图 + 运行时接入 | 1–1.5 轮 |
| P2 | Blender 烘焙雪地 PBR + shader 注入 | 0.5 轮 |
| P3 | 岩石/树/建筑/道具建模 → GLB + 撒点替换 | 1.5–2 轮 |
| P4 | 天空/雾/粒子/后处理 | 1 轮 |
| P5 | 车辆积雪建模 + 车漆/灯光/雪雾 | 0.5–1 轮 |
| P6 | UI 收口 + 回归 + 截图视频 + 归档 | 0.5–1 轮 |

每阶段完成后：`tsc + build + 全部测试` → 同机位截图 → 竖屏视频 → `docs/v14-*` 文档 → 桌面当日归档。