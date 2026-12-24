# Snow Rescue v9 — 建模资产规范（Model Spec）

> 适用：`tools/blender/*.py` 导出的 `public/models/**.glb`，以及 `src/game/ModelLibrary.ts` / `VehicleModels.ts` 的装配契约。
> 目标：让 Blender 产出的模型可以直接替换程序化几何，同时保持物理节点名、材质名、尺寸与性能预算不变。

## 1. 管线与命令

| 步骤 | 命令 / 位置 |
| --- | --- |
| Blender（本机） | `D:\tools\blender\blender-4.2.3-windows-x64\blender.exe`（4.2.3 LTS 便携版） |
| 建模通用库 | `tools/blender/lib_modeling.py`（`mat / loft / loft_rings / revolve_x / box / cyl / arch / join / empty / solidify / export_glb`） |
| 车辆建模脚本 | `tools/blender/<vehicle>.py`（如 `snowplow.py`） |
| 导出命令 | `blender.exe -b --factory-startup -P tools/blender/snowplow.py` |
| 输出 | `public/models/vehicles/<vehicle>.glb`（Vite `public/` 直接以 `/models/...` 访问） |
| 运行时加载 | `src/game/ModelLibrary.ts`：`preloadModels()` 在 `main.tsx` 首帧渲染前完成；`cloneModel(key)` 取克隆实例 |
| 兜底策略 | `hasModel(key) && build<Vehicle>FromModel(ctx)` 失败时自动回退到旧程序化 `build<Vehicle>(ctx)`，不会白屏 |

## 2. 坐标与比例约定

- Blender：Z 向上，车头朝 **-Y**。
- glTF / three：Y 向上，车头朝 **+Z**（Blender `-Y → three +Z`，Blender `+Z → three +Y`）。
- 1 Blender 单位 = 1 m，原点在车辆中心地面（y=0）。
- 雪铲车基准尺寸：轮距 x=±1.08，前轴 z=+1.38、后轴 z=-1.18，轮半径 0.48、轮宽 0.44，车长 4.9（-2.52..+2.38），车宽 ~2.0，车高 ~2.6。
- 所有 mesh 生成后经 `bmesh.ops.recalc_face_normals` 统一法线朝向。

## 3. 节点命名契约（GLB 内必须存在，Rig 用 `getObjectByName` 绑定）

| 节点 | 类型 | 用途 |
| --- | --- | --- |
| `<vehicle>`（如 `snowplow`） | Empty | 模型根节点，名称 = 车辆 id |
| `steer_fl` / `steer_fr` | Empty（前轮转向枢轴） | `wheels[].pivot`，`rotation.y = 转向角` |
| `wheel_fl` / `wheel_fr` | Group（steer_* 子级，滚动体） | `wheels[].roll`，`rotation.x` 累积滚动角 |
| `wheel_rl` / `wheel_rr` | Group（后轮滚动体） | 同上，不转向 |
| `chain`（每轮子级） | Group | 防滑链，`visible = tires>=3 \|\| 装备 snow_chains` |
| `blade` | Group | 雪铲总成：`bladeGroup` + `bladeBase`（基准位置），用于举升/俯仰/受压动画 |
| `blade_wings` | Empty（blade 子级） | 加宽翼板挂点（升级 lv≥3 时挂载） |
| `winch_drum` | Mesh/Group | 绞盘卷筒，`rotation.x` 随收放缆旋转 |
| `beacon` | Mesh | 警示灯球罩（材质 `beacon`），在其上挂旋转反光片 + `beaconLight` |
| `anchor_engine` | Empty | 发动机进气/增压升级件挂点 |
| `anchor_winch` | Empty | 绞盘升级件挂点（同时是绞盘缆出口基准） |
| `anchor_sensor` | Empty | 车顶防滑传感器升级件挂点 |
| `anchor_hitch` | Empty | 车尾拖车钩/挂缆点（P2 挂缆动画用） |
| `decal_door_l` / `decal_door_r` / `decal_roof` / `decal_hood` | Empty | 涂装贴花锚点（P2 贴花改用锚点定位） |

> 空节点位置直接作为 Rig 的 `anchorEngine / anchorWinch / anchorSensor` 元组（three 坐标）。

## 4. 材质命名契约（Blender 材质名 → Rig 共享材质实例）

`paint_body`（车身主漆，随涂装实时变色）、`paint_accent`（副色/饰条）、`dark`（深色钢结构）、`chrome`（镀铬/金属）、`glass`（玻璃，透明）、`tire`（轮胎橡胶）、`rim`（轮辋/辐条）、`blade`（铲刀钢板/警示漆）、`lamp`（前照灯/工作灯，自发光）、`tail`（尾灯，红色自发光）、`amber`（琥珀示廓灯）、`snow`（车顶/铲面积雪）、`chain`（防滑链金属）、`beacon`（警示灯罩，橙色自发光）。

- Rig 在装配时按材质名把 GLB 材质替换成自己的共享实例（`byName[matName]`），因此**涂装/灯光/闪烁全部作用于 GLB 模型**，不需要在 GLB 里写死颜色。
- 新增材质名必须同步 `VehicleModels.buildSnowplowFromModel` 的 `byName` 表，否则控制台会出现 `[snowplow] unmapped material ...`。

## 5. 性能预算（由 `npm run test:rigs` 断言）

| 指标 | 预算（单车型 three 侧 mesh 数） | 实测（v9 P2，见 `docs/v9-p2-model-stats.txt`） |
| --- | --- | --- |
| 三角面（GLB 本身） | ≤ 25,000 | snowplow 15,908 / tow_truck 17,000 / tracked_rover 7,056 / snowmobile 6,000（Blender tris）；满装备整车（含升级件/装备）22.4k–34.7k |
| draw call（three.Mesh 数） | snowplow ≤ 46，其余车型 ≤ 56 | 41 / 50 / 54 / 37（新增了可切换的 `rim_up`、`chain`、升级件节点后上调） |
| 材质槽（按名去重） | ≤ 14 种共享材质名 | 24–38（含 decal、led、玻璃分色） |
| 文件体积 | 尽量 ≤ 1.5 MB | 单车 ≤ 1.0 MB；升级件 GLB 4 个合计 ≤ 0.5 MB |
| 运行帧率（390×844@2x，全高画质） | ≥ 55 fps | 56–57 fps（P2 浏览器实测，`docs/v9-p2-verify.json`） |

- Blender 导出时一个 Blender mesh 含多个材质会被 glTF 拆成多个 primitive（three 里表现为多个 `Mesh`），统计时以 three 侧为准。
- 同一材质尽量合并到同一 mesh，避免每轮/每饰条单独占一个 draw call；轮子的 `rim_up`（lv3+ 合金轮辋）与 `chain`（防滑链）做成 `tire` 同级子节点，按等级/装备切换 `visible`，不额外常驻 draw call。
- 贴花统一挂在 GLB 的 `decal_door_l / decal_door_r / decal_roof / decal_hood` 空节点上（缺失时回退旧硬编码坐标）。

## 5.1 升级件 GLB（v9 P2）

- `public/models/upgrades/{winch,engine,sensor,blade_wings}.glb`，由 `tools/blender/upgrade_parts.py` 生成，节点命名 `<part>_lv<N>`（winch 为 lv1..5，其余 lv2..5），由 `ModelLibrary.cloneNode(key, nodeName)` 取到场景中挂到车辆锚点（`anchor_winch / anchor_engine / anchor_sensor` 或 `blade` 组），失败时回退程序化件。
- `part()` 会把每个部件的位移+旋转烘进顶点、节点原点严格对齐挂点（P2 修过一次：未烘焙 `parts[0]` 变换导致翼板整体偏移 0.9m）。
- `ModelLibrary.MODEL_FILES` 目前 8 个 key：4 车 + 4 升级件，`preloadModels()` 首帧前全部加载。

## 6. 新增车型的步骤（P2 起照此执行）

1. 复制 `tools/blender/snowplow.py` 为 `tools/blender/<vehicle>.py`，改车体 loft 剖面/比例，保留第 3、4 节的节点名与材质名。
2. 运行导出到 `public/models/vehicles/<vehicle>.glb`。
3. `src/game/ModelLibrary.ts` 的 `MODEL_FILES` 增加 `'vehicles/<vehicle>': 'models/vehicles/<vehicle>.glb'`。
4. `VehicleModels.ts` 对应 `build<Vehicle>(ctx)` 前加 `if (!(hasModel(...) && this.build<Vehicle>FromModel(ctx)))` 分支，并实现 `build<Vehicle>FromModel`（复用 `buildSnowplowFromModel` 结构）。
5. `tests/rigs.ts` 的 GLB 断言循环加入新车型。
6. 跑 `npm run test:rigs` + 车库/实机截图对比。
## 5.2 角色 GLB（v9 P3）

- `public/models/characters/rescue_worker.glb`（机械师）与 `stranded_person.glb`（受困人员），由 `tools/blender/characters.py` 生成，**脚本建模非手工雕刻**：装甲式冬装分件 + 骨骼蒙皮。
- 骨架：17 骨骼，节点 `Armature/body/Root/Hips/Spine/Chest/Head/UpperArm_L/_R/Forearm_L/_R/Hand_L/_R/Thigh_L/_R/Shin_L/_R/Foot_L/_R`；面向 Blender −Y（three +Z）。
- 材质名：worker — `coat`(橙，运行时可按涂装上色) / `stripe`(自发光) / `pants` / `boots` / `glove` / `skin` / `helmet` / `dark` / `lens` / `lamp` / `pack` / `roll`；stranded — `pants` / `coat`(按 `jacketColor` 染色) / `skin` / `beanie` / `white` / `scarf` / `pack` / `glove` / `boots`。
- 动画片段（13）：`Idle / Walk / Run / Crouch / AttachHook / Repair / Treat / CarryWalk / Board / Alight / Wave / Shiver / SitGround`。one-shot：`AttachHook / Board / Alight`；循环步频步幅：`Walk 1.45 m / Run 2.6 m / CarryWalk 1.1 m`。
- three 侧加载：`ModelLibrary.cloneSkinned(key)` 做 SkeletonUtils 式深拷贝并逐实例克隆材质；`getModelAnimations(key)` 取 clip。两者缺失时回退旧程序化角色（`createRescueCharacterMesh` / `createStrandedPersonMesh`）。
- 驱动：`RescueAnimator`（`pickWorkerClip` / `pickStrandedClip` → `play` crossfade → `syncLocomotion(speed)` / `seekProgress(p)`），输入只读 `RescueSimulation` 的真实状态，不做与状态无关的表演。

## 5.3 装备 GLB（v9 P3）

- `public/models/equipment/equip_{heavy_winch,snow_chains,tow_strap,search_light,repair_kit,medical_kit,stretcher}.glb`，由 `tools/blender/equipment.py` 生成（`MODEL_FILES` 含 7 件）。
- 车载装备（前 6 件）经 `VehicleModels.createEquipmentPropMesh` 走 GLB：`hasModel('equipment/<id>')` 时 clone 模型 + castShadow + 蓝色 halo ring；`search_light` 额外补回原 `PointLight` 辉光（P3 修过：GLB 早退分支曾丢灯）。
- `stretcher` 不进 `createEquipmentPropMesh`，由 `GameManager` 在 `sim.carriedPersonId` 存在时挂到机械师脚后方 0.95 m、抬高 0.30 m，随 `footYaw` 转向。
- 预算：单件装备 ≤ 6k tris / ≤ 6 mesh（`tests/rigs.ts` P3 块断言：含 chrome/orange PBR 材质、多 mesh 拆分）。

## 5.4 车辆 / 受困车运动学字段（v9 P4）

- `VehicleMotion` 新可选字段（均由 `RescueSimulation` 真实物理量逐帧喂入，`GameManager.updateVisuals` 透传）：
  - `wheelSlip?: number`（0..1）空转强度 → 额外轮速 `slipDir·(12−5·min(1,|speed|/9))` rad/s；履带滚轮同样叠加。
  - `bogDepth?: number`（0..1）陷雪深度 → 车身 `bodyGroup.position.y = −bogDepth·0.17`；逐轮目标行程 +`bogDepth·0.15`；车架叠加 `rockPitch(0.03)/rockRoll(0.038)/bogBounce(0.022)` 挣扎摆动。
  - `towTension?: number`（0..1）绞盘张力 → 车身 `pitch` 叠加 `−towTension·(pulling ? 0.06 : 0.032)`（后蹲/抬头）；heave 扣减；卷筒横向抖动。
  - `reelSpeed?: number`（m/s）收线速度 → 卷筒角速度 `(reelSpeed>0.05 ? reelSpeed : 6.5·0.2)/0.2`（drumR=0.2 m），与收线速度严格同步。
- 逐轮悬挂：`WheelUnit` 增 `baseY/baseZ/baseX/travel/travelVel/phase`，经 `registerWheel(pivot, roll, radius, steer, chain)` 统一注册；弹簧 k=150 / 阻尼 c=14 解算 `target = pitch·1.35·zf − roll·1.1·xf + (payload + bogDepth·0.15) + road + hop + bogPump`，写回 `pivot.position.y = baseY + travel`。
- 受困车：`createStrandedVehicleMesh` 返回 `{ group, hazardLights, body, wheels, snowBanks }`；`body` 为独立子组（pitch/rock 只转车身），每轮有 pivot（子 mesh 保持 `rotation.z=π/2`），`snowBanks` 记录 `userData.baseScale` 并按 `stuckDepth` 缩放（k<0.12 隐藏）。受拖时车轮 `rotation.x += vFwd/0.4·dt`、前轮 `rotation.y → steerTow`、车身 `pitch = −tension·0.06 + rock`、`y = −0.10·stuckDepth + bob`、`group.rotation.z = 0.1·stuckDepth`。
- 钢缆：`updateWinchVisual` 垂度 `sag = 0.05 + (1−t)^1.55·1.45`、张力抖动 `sin(t·55+t·9)·tension·0.028·sin(tπ)`、张力骤降（drop>0.28）触发 `winchWhip`（衰减 2.6/s）横向 S 波。
- 断言位置：`tests/rigs.ts [v9 P4]`（10 条）、`tests/anim-state.ts [6] P4 / [7] P4`。

---

# v14 环境资产与地形契约（Blender 4.2.3 → GLB，2026-12-24）

> 硬规则：v14 起所有**可见造型资产**（山体/岩石/树木/建筑/道具/事故残骸）一律由 `tools/blender/env_*.py` 脚本在 Blender 4.2.3 建模并导出 GLB，由 Three.js 加载。禁止在 `RescueWorld.ts` 等运行时代码里用 BoxGeometry/ConeGeometry/CylinderGeometry 拼装可见造型；程序化只允许用于天空、雾、天气、粒子、光照、材质着色、碰撞体。
> 每个脚本须可重复执行：`"D:\tools\blender\blender-4.2.3-windows-x64\blender.exe" -b --factory-startup -P tools/blender/<script>.py`。

## 7. 目录与命名

- 输出目录：`public/models/env/`（环境资产）、`public/models/terrain/`（地形分块 + 高度图）。
- 文件名：`env_<category>_<name>.glb` / `terrain/<skeleton>.glb`（P2 实际落地：14 套骨架各一文件，骨架 id 全局唯一，无需章节前缀；配套 `<skeleton>_height.png` 与 `ridge_mid.glb` / `ridge_far.glb`），全小写蛇形。
- 每个 GLB 根节点为单一 `Empty`（原点 = 地面接触点，单位米，面向 +Z），其下造型为 Mesh 节点；节点名全局唯一（`<asset>__<part>[_<index>]`）。
- 材质名直接作为运行时换色/换贴图的键，命名规则 `mat_<surface>`，同一材质在多个 GLB 中必须同名同义。

## 8. 材质名表（运行时按章节换色/换图）

| 材质名 | 用途 | 运行时处理 |
| --- | --- | --- |
| `mat_snow_ground` | 积雪表面 | 章节雪色 tint + 法线/粗糙度贴图 |
| `mat_rock` | 裸露岩体 | 章节色调（冷灰/青灰/玄武） |
| `mat_rock_snowcap` | 岩石顶部积雪 | 近白，可受雾影响 |
| `mat_bark` | 树干/枯木 | 按章节调明度 |
| `mat_needle` / `mat_needle_deep` | 云杉针叶（外/内层） | 章节树色 tint |
| `mat_needle_cap` | 枝头积雪 | 近白 |
| `mat_wood_plank` / `mat_wood_log` | 木屋/桥面木板、原木 | 固定 |
| `mat_roof_snow` | 屋顶积雪 | 近白 |
| `mat_metal_painted` / `mat_metal_rust` | 塔架/桥栏/缆车/路牌金属 | 固定 + 可选锈迹 |
| `mat_warning_stripe` | 警示条纹（橙/白） | 自发光可选 |
| `mat_glass_warm` / `mat_glass_cold` | 窗玻璃（暖光/冷反光） | 夜间自发光 |
| `mat_light_amber` / `mat_light_red` | 警示灯罩 | 自发光 + 光晕 |
| `mat_wreck_paint` | 残骸车漆（按实例换色） | 运行时按 `jacketColor` 式换色 |
| `mat_rubber` / `mat_chrome` | 轮胎、金属件 | 固定 |

## 9. 预算与尺寸契约

| 资产类别 | 文件 | 单实例 tris | 高度/尺寸（m） | 备注 |
| --- | --- | --- | --- | --- |
| 云杉（近/中） | `env_tree_spruce_a/b/c.glb` | 900–1600 | 6–11 | 3 种轮廓，共享 1 套材质；实例化用 InstancedMesh |
| 云杉（远景 LOD） | 同上内 `*_lod` 节点 | ≤ 260 | — | 距离 > 60m 或 Battery 档切 LOD |
| 枯树 | `env_tree_dead.glb` | 500–900 | 5–8 | 分叉、无针叶 |
| 灌木/雪压枝 | `env_bush_snow.glb` | 250–500 | 0.8–1.6 | |
| 岩石 | `env_rock_a/b/c.glb` | 300–900 | 0.8–3.2 | 三档大小，可非均匀缩放 ≤1.4 |
| 雪堆/雪堤 | `env_snow_mound_a/b.glb` | 250–600 | 0.6–2.2 | 路边/事故点 |
| 木屋 | `env_cabin_a.glb` | 1500–3000 | 6×5×4.5 | 含烟囱、窗（`mat_glass_warm`）、门廊 |
| 瞭望塔 | `env_lookout_tower.glb` | 1800–3200 | 9–11 | 桁架 + 梯 + 顶棚 |
| 缆车塔 | `env_cable_tower.glb` | 1400–2600 | 10–13 | 横担 + 滑轮 |
| 电线杆 | `env_utility_pole.glb` | 300–600 | 7–8 | 横担、绝缘子 |
| 木桥 | `env_bridge_wood.glb` | 1600–2800 | 长 12–16 | 桥板 + 栏杆 |
| 残骸车 | `env_wreck_sedan/suv/van/truck.glb` | 1200–2600 | 按车型 | 与 `createStrandedVehicleMesh` 二选一；保留 `hazardLights` 挂点 `anchor_hazard` |
| 路障/警示牌 | `env_barricade.glb` / `env_signpost.glb` | 200–500 | 1.0–1.8 | `mat_warning_stripe` |
| 物资箱/油桶 | `env_crate.glb` / `env_barrel.glb` | 150–350 | 0.6–0.9 | |
| 地形分块 | `terrain/<skeleton>.glb`（14 套） | ≤ 30k（实测 18,432，96×96 网格） | 180×180 覆雪地形 | 节点 `terrain__ground`；高度以 GLB 顶点为准，UV 在 JS 侧按 `u=(x+90)/180, v=1-(z+90)/180` 重算 |
| 近中景山脊 | `terrain/ridge_mid.glb` | ≤ 6k（实测 3,456，144×12） | 半径 106–174，maxY 76.9 | 材质 `mat_rock` / `mat_rock_snowcap` 运行时重绑章节色 |
| 远景山脊 | `terrain/ridge_far.glb` | ≤ 4k（实测 1,536，96×8） | 半径 176–305，maxY 119.4 | 同上；不投影不接收阴影 |

- 地形配套：`public/models/terrain/<skeleton>_height.png`（512×512，16-bit 灰度），像素值 `v → y = v/65535·36 + (-0.5)`（脚本常量 `H_MIN=-0.5, H_MAX=36`），与 `terrainHeightAt` 同公式（`tools/blender/terrain_gen.py` 导出；实测 GLB minY -1.04 ~ -0.04、maxY 31.43）。导出元数据写入 `docs/v14/terrain-blender-meta.json`，测试契约 `docs/v14/terrain-contract.json` 由 `tools/gen-terrain-contract.ts` 生成（采样点落在网格顶点上，误差 ≤ 0.05m）。
- Asset 名清单与 LOD 节点名写入 `src/game/env/AssetLibrary.ts` 的 `ENV_MODELS`；加载失败时允许临时回退到旧的程序化几何体并打印 `env asset missing`，但发布构建必须零 fallback。

## 10. 测试契约

- `tests/v14-assets.ts`：遍历 `public/models/env/*.glb`，校验 (1) GLB 可被 ModelLibrary 解析；(2) 根节点名、Meshes 均带 `mat_*` 合法材质名；(3) 单实例 tris 在预算内；(4) 包围盒高度/宽度在契约范围；(5) 前向 +Z、原点位于 AABB 底面中心 `|minY| ≤ 0.05`。
- `tests/v14-terrain.ts`：遍历 `public/models/terrain/*.glb`，校验与 `docs/v14/terrain-contract.json` 记录的高度范围、采样点 `groundHeightAt` 一致；检查三章山脊层级与路线通行走廊无穿模（采样路线点上方 0.3m 内无地形顶点高出）。
