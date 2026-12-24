# 《雪地救援》v9 升级方案（建模资产管线 + 3D 第三人称单视角）

> 状态：**待确认**（确认后按阶段实施，每阶段测试 + 录制过关视频）
> 本版取代 v8 中"全部程序化几何 / 不引入外部模型 / 保留多视角"的部分；其余已确认事项保留。

## 0. 本轮已确认的决定

| 项 | 决定 |
|---|---|
| 挂缆 | **A**：连接/解开绞盘必须下车走到车尾 2.8 m 内做 1.2 s 挂缆动作，卷扬仍在车内 |
| 阶段顺序 | 按阶段顺序推进，每阶段改完 → 测试 → 证据 → 下一阶段 |
| 画质 | **不做中低端降级**，全机型统一高画质 |
| 素材 | **每个版本更新都录制一关完整过关视频**（手机竖屏分辨率） |
| 建模 | **优先使用真正的建模资产（GLB）**，不要程序化"程序员美术" |
| 相机 | **只保留 3D 第三人称追尾视角**，其余游戏内视角去掉 |

---

## 1. 现状核对（实读代码）

**相机（当前 3 种，要砍到 1 种）**
- `src/game/types.ts:39` `CameraMode = 'iso_high' | 'iso_close' | 'top_down'`
- `GameManager.ts:547-565`：`iso_high` 等距全景（-21,32,-21）、`iso_close` 追尾（车后 16.5·pScale，高 10.5·pScale，竖屏 ×1.28）、`top_down` 俯视（高 52）。
- 切换入口：`GameManager.cycleCameraMode()`（:320）与按键绑定（:382）；`PlayingHUD.tsx:177` 相机标签按钮；`SettingsModal.tsx:106` 视角设置行；`SaveManager.ts:132` 读取与默认值 `iso_high`。
- 结论：**保留 `iso_close` 追尾视角并改名 `chase`**，删掉 `iso_high` / `top_down` 及全部切换入口；旧存档里的 `cameraMode` 一律迁移为 `chase`。

**模型（全部程序化，即"程序员美术"的来源）**
- `src/game/VehicleModels.ts`：4 辆车 + 受困车 + 受困人 + 救援角色 + 6 件装备全部用基础几何实时拼出来，无任何外部模型/贴图资源文件；角色无骨骼，动画是 `GameManager.tick` 里 `sin` 摆臂。
- 结论：**引入 GLB 资产管线**，车辆/角色/装备/受困对象全部换成建模导出的 GLB，代码只负责挂接节点、驱动动画、换件、涂装。

**本机能力（已实测）**
- 网络可用；Blender 4.2.3 LTS 便携版（windows-x64，383 MB）在清华/阿里云/NLUUG 镜像均返回 200。
- Python 3.13 可用（做 GLB 校验/统计）；Node 22 + `three@0.188`（自带 `GLTFLoader` / `SkeletonUtils` / `AnimationMixer`）。
- CC0 资产库可达：KayKit（GitHub API 可列仓库，角色带骨骼动画）、Kenney、Quaternius。
- 基线已复跑：`tsc` 0 错误，`npm test` / `test:rigs` / `test:rescue` / `test:map` 全过（P0 的测试部分已完成）。

---

## 2. 建模资产管线（新增，替代程序化拼装）

```
tools/blender/<asset>.py  ──(blender -b --factory-startup -P)──▶  public/models/<asset>.glb
        ▲                                                              │
   建模脚本：bmesh 原语 + Bevel / Subdivision / Solidify / Boolean / Mirror   │
   材质槽（PBR）+ 命名节点 + 硬点/锚点空物体                                   ▼
                                              src/game/ModelLibrary.ts（GLTFLoader 缓存 + SkeletonUtils.clone）
                                                              │
                                    VehicleModels.ts 里的 Rig 只管：找节点 → 驱动 → 换件 → 上色
```

**资产目录**：`public/models/vehicles/*.glb`、`public/models/upgrades/*.glb`、`public/models/characters/*.glb`、`public/models/equipment/*.glb`、`public/models/world/*.glb`

**节点命名约定**（写进 `docs/model-spec.md`，代码按名字找节点）
- 车辆：`body`、`glass`、`wheel_fl/fr/rl/rr/mrl/mrr`（旋转）+ `steer_fl/fr`（转向父级）、`blade`（含 `blade_wing_l/r`）、`winch_drum`、`beacon`、`headlight_l/r`、`tail_l/r`、`hitch_rear`、`seat_driver`
- 锚点空物体：`anchor_engine`、`anchor_winch`、`anchor_sensor`、`anchor_roof`、`decal_door_l/r`、`decal_roof`、`decal_hood`
- 升级件：`engine_lv2..5.glb`、`winch_lv2..5.glb`、`sensor_lv2..5.glb`、`blade_wings_lv2..5.glb`、`rim_lv1..5.glb`、`chains.glb`（每级是完整模型件，不是加方块）
- 角色：`Armature` + 网格 `body`，动画片段命名 `Idle/Walk/Run/Crouch/AttachHook/Repair/Treat/CarryWalk/Board/Alight/Wave/Shiver/SitGround`（受困人员复用骨架，单独网格+材质）
- 装备：`winch_pro.glb`、`tow_strap.glb`、`shovel.glb`、`rescue_blade.glb`、`stretcher.glb`、`medical_kit.glb`、`repair_kit.glb`、`search_light.glb`（每个含 `installed` / `handheld` 两套挂点或姿态由代码按挂点摆放）

**规格与预算**（进 `tests/rigs.ts` 断言，超预算直接挂）
- 每车 ≤ 25,000 三角面、材质槽 ≤ 5、独立可动节点 ≤ 12（其余静态件合并进 `body`，靠材质槽控制 draw call）
- 角色 ≤ 12,000 三角面、骨骼 ≤ 30
- 所有 GLB 必须含 `body` 与 4 个以上 `wheel_*`（或履带 `track_*`）节点；**不允许出现无命名占位方块**（测试检查节点名清单）
- 贴图：512~1024 CanvasTexture 或 GLB 内嵌贴图；车漆主色/辅色走材质参数实时改色，不重新加载模型

**建模来源（三步走，都在同一管线里）**
1. **自建 Blender 脚本**（主）：四辆车、滑铲/绞盘/履带/警灯/拖钩、7 件装备、救援角色 + 受困人员。原因：现成 CC0 包里没有"雪地铲雪车/拖车/履带救援车/雪地摩托"这种专用车，必须自己建。
2. **CC0 现成资产**（辅，若需要更快出效果）：KayKit 角色骨骼包 / Kenney 车辆与道具包作为角色或世界道具起点，全部记录在 `docs/asset-credits.md`（CC0 授权说明）。
3. **禁止**：继续用 BoxGeometry/CylinderGeometry 在代码里拼车；禁止无贴图纯色块冒充成品件。

---

## 3. 相机收敛：只留 3D 第三人称追尾视角

| 改动 | 文件 |
|---|---|
| `CameraMode` 收敛为 `'chase'`；删除 `iso_high` / `top_down` 分支 | `src/game/types.ts`、`src/game/GameManager.ts`（:547-565 只保留 `iso_close` 逻辑，重命名 `chase`，保留竖屏 `pScale` 与上下车聚焦） |
| 删除 `cycleCameraMode()` 与按键绑定 | `src/game/GameManager.ts`（:320、:382） |
| 删除 HUD 视角切换按钮 | `src/ui/PlayingHUD.tsx`（:177 `camLabel` 及相关按钮） |
| 删除设置页"视角"选择行 | `src/ui/SettingsModal.tsx`（:106-115） |
| 存档兼容：旧 `cameraMode` 任意值读取时映射到 `'chase'`，写回新值 | `src/game/SaveManager.ts`（:31、:132） |
| 车库 3D 展示转台保留（非游戏内视角），并新增拖拽旋转 / 滚轮·双指缩放 / 复位 | `src/ui/VehicleShowcase.tsx` |

追尾视角参数沿用现有 `iso_close`：`距离 16.5×pScale、高度 10.5×pScale、前视 +4.5 m`，pScale 竖屏 1.28、步行 0.82。不新增其他机位。

---

## 4. 阶段计划（每阶段：改动 → 测试 → 截图/数值证据 → 过关视频）

### P0 基线（本轮已完成测试部分，补齐后进 P1）
- 已完成：`tsc` 0 错；`npm test` ALL PASSED；`test:rigs` PASS；`test:rescue` PASS；`test:map` CLEAR。
- 待补：每车当前 mesh/三角面数、fps/draw calls 基线、关键界面截图 → `docs/baseline-v9.md`。

### P1 管线落地 + 首车（snowplow）GLB + 相机收敛
1. 下载 Blender 4.2.3 便携版到 `D:\tools\blender`（项目外，约 383 MB）；写 `tools/blender/README.md` 与 `export_glb.py` 通用导出（坐标约定：车头 +Z、单位米、Y 向上）。
2. 新建 `src/game/ModelLibrary.ts`（GLTFLoader + 缓存 + clone + 缺失即报错）；`RescueVehicleRig` 改为从 GLB 节点组装，保持 `applyUpgrades / applyPaint / applyEquipment / setLightingMode / triggerHitFlash / updateVisuals / dispose` 对外接口不变（`GameManager` / `VehicleShowcase` 不感知内部换实现）。
3. 用 Blender 脚本建 **雪铲车 snowplow**：成型驾驶室（A/B/C 柱、车门窗框、后视镜、雨刷、门把手）、引擎盖、格栅、轮眉、曲面铲刀（弯曲 mouldboard + 加强筋 + 液压臂 + 油管 + 边灯）、箱体、排气管、警灯、大灯/尾灯、4 轮（轮毂+胎纹+胎肩）。导出 `public/models/vehicles/snowplow.glb`。
4. `VehicleShowcase.tsx`：拖拽旋转（yaw 自由 / pitch 限位）、滚轮与双指缩放、复位按钮、松手惯性、4 秒后恢复慢转。
5. 相机收敛（第 3 节）。
6. 验收证据：`tsc` / `npm test` / rigs 新预算断言（节点名、三角面、材质槽）/ build；车库旋转缩放 E2E 数值日志；雪铲车前后对比截图；**录 L1 过关视频** `docs/videos/v9-p1-level01.mp4`。
- 受影响文件：新增 `tools/blender/*`、`public/models/vehicles/snowplow.glb`、`src/game/ModelLibrary.ts`、`docs/model-spec.md`；修改 `src/game/VehicleModels.ts`、`src/ui/VehicleShowcase.tsx`、`src/game/GameManager.ts`、`src/game/types.ts`、`src/game/SaveManager.ts`、`src/ui/PlayingHUD.tsx`、`src/ui/SettingsModal.tsx`、`tests/rigs.ts`。

### P2 其余三车 + 5 级升级件 + 涂装槽位
- 建 `tow_truck.glb`、`tracked_rover.glb`、`snowmobile.glb`；同时产出 `winch_lv2..5`、`engine_lv2..5`、`sensor_lv2..5`、`blade_wings_lv2..5`、`rim_lv1..5`、`chains.glb`。
- 涂装改为：主色/辅色材质参数 + `decal_*` 空物体定位的贴花层（图案/徽标/号码），保留现有 8 套 `PAINT_OPTIONS` 与 `paintIndex` 存档字段。
- 升级可见差异：每级换件必须对应不同 GLB 节点（测试断言 lv1 与 lv5 的节点集合不同）。
- 验收证据：4 车 × 5 级 × 8 涂装拼图；rigs 预算断言；**录 L14 过关视频** `docs/videos/v9-p2-level14.mp4`。

### P3 角色 + 装备 + 骨骼动画（含下车挂缆 A 方案）
- 角色 GLB（Armature + 冬装：反光条大衣、护目镜、手套、雪地靴、救援背包）与 13 个动画片段；受困人员 GLB（复用骨架：发抖/挥手/坐地/被扶起/担架）。
- `RescueAnimator.ts`：读 `RescueSimulation.characterState`（driving / exited / walking / interacting / treating / carrying / boarding / alighting）→ 选片段 + `AnimationMixer` 交叉淡化；步频同步真实速度。
- 装备 GLB：绞盘、拖车绳、雪铲、担架、急救箱、维修包、探照灯；安装态挂到 `anchor_*`，手持态在角色手部挂点显示。
- 玩法接 A 方案：到车尾 2.8 m 内按动作键 → `AttachHook` 1.2 s → 绞盘连接；解缆同理。重伤员需担架：`Treat` → `CarryWalk` → 车尾装车。
- 验收证据：`tests/anim-state.ts`（状态→片段名断言）；E2E 截图：下车→走→挂缆→回车→救治→抬担架；**录人员救援关过关视频** `docs/videos/v9-p3-rescue.mp4`。
- **状态：✅ 已完成（2026-12-22）**。证据 `docs/progress-v9-p3.md`、`docs/v9-p3-verify.json`；视频 `docs/videos/v9-p3-rescue.mp4`（L11 重伤游客 56s 过关 3 星）+ `docs/videos/v9-p3-winch-hook.mp4`（L5 A 方案下车挂缆收缆）；与验收口径的偏差见 progress 文档「偏差与遗留」。

### P4 车辆/救援动画与物理表现（GLB 节点驱动）
- 逐轮悬挂行程、陷雪下沉+挣扎、深雪空转雪雾、拖拽受力下压、钢缆收放/绷直/回弹、卷筒与收线速度同步、被拖车车轮/车身同步。
- `VehicleMotion` 扩字段（`wheelTravel`、`stuckDepth`、`towTension`、`reelSpeed`、`slipWheel`），全部来自真实物理量。
- 验收证据：`tests/anim-state.ts` 断言 + 陷雪/打滑/拖拽 20 s 动态视频 + **录 L14 重拖过关视频** `docs/videos/v9-p4-tow.mp4`。
- **状态：✅ 已完成（2026-12-22）**。证据 `docs/progress-v9-p4.md`、`docs/v9-p4-verify.json`；视频 `docs/videos/v9-p4-tow.mp4`（L14 真实输入 28s 过关 3 星 0 伤害：下车挂缆→收缆→倒拖）+ `docs/videos/v9-p4-physics.mp4`（30.5s：挂缆/收缆绷紧/倒拖深雪陷雪 bog→0.99、被拖车轮与车身同步）；字段命名与偏差见 progress 文档。

### P5 画面与五章差异化
- `chapterEnv.ts` 五章环境档（初雪暖阳 / 冰封冷蓝 / 深林墨绿 / 暴风雪灰白 / 山顶紫蓝逆光）：天空、雾、太阳方位色温、雪面/冰面材质、章节道具组、粒子密度与风向。世界道具（树、木屋、路障、旗门、缆车塔、路灯）逐步换 GLB 或加细节。
- 车灯 SpotLight 开阴影（全高画质）、车辙加深、HUD 文字改图标+进度条。
- 验收证据：五章同机位截图 + fps/draw calls 表；**录第五章关卡的过关视频** `docs/videos/v9-p5-level18.mp4`。
- **状态：✅ 已完成（2026-12-22）**。证据 `docs/progress-v9-p5.md`、`docs/v9-p5-verify.json`、`docs/v9-p5-chapters.json`；`tests/chapter-env.ts` 60 条全 PASS；五章截图 10 张；视频 `docs/videos/v9-p5-level18.mp4`（L18 真实输入 26s 过关 3 星 0 伤害：开车→下车挂缆→收缆→深雪倒拖→救援成功）。ch4/ch5 航拍机位因暴雪雾靠近道具群，章节道具为程序化几何体（非 GLB），偏差见 progress 文档 §3。

### P6 玩法深化 + 数值复验
- 物资装卸动作、多目标连续救援节奏、装备 7 项真实功能逐项验收、L16–20 用"满配 vs 初始配置"真实输入 E2E 对比（初始配置应被门槛拦下并给出升级建议）。
- 验收证据：`npm test` / `test:rescue` 全绿 + 两条完整 E2E（人员救援、车辆拖拽）+ **录最终成品视频**。
- **状态：🟡 部分完成（2026-12-22）**。证据 `docs/progress-v9-p6.md`、`docs/v9-p6-verify.json`、`docs/v9-p6-readiness.json`。P6-1 物资下车搬运、P6-2 连续救援节奏、P6-3 装备 7 项逐项验收（`tests/p6-features.ts` 100 PASS）、P6-4 L16–20 门槛对比 10/10 已完成；P6-5 录像：L16 3 星过关 ✅ `docs/videos/v9-p6-l16.mp4`（66 s、0 伤害、最高 ×5），**L15 车辆拖拽+双人的完整录像未完成**（只跑通救 2 人 + 挂缆 + 收缆，拖进安全区自动动线未收敛），留待下一轮补录。

---

## 5. 风险与说明（直说）

- **Blender 是脚本建模，不是手工雕刻**：能做出倒角、曲面、分件、材质槽、命名节点的成品质感（比现在的圆管+球强一个档次），但写实度仍取决于脚本建模的细致程度；人物脸部不会达到手办级。若 P3 角色脚本效果不达标，改用 KayKit 的 CC0 骨骼角色换装（同一条 GLB 管线，不破坏接口）。
- **GLB 体积**：每车预计 300 KB~1.5 MB（不内嵌大贴图，贴图用 CanvasTexture 或内嵌 512 图）；首屏加载用 `Promise` 预加载 + 车库转台缓存。
- **文件不在项目里的东西**：Blender 便携版装在 `D:\tools\blender`，项目仓库只保存 `tools/blender/*.py` 脚本与导出的 GLB，克隆仓库的人重新跑脚本即可复现。
- **不改动**：存档结构（仅 cameraMode 迁移）、金币、解锁、结算字段、20 关任务目标定义（除 P6 验收发现门槛缺口）。
- **不伪造**：动画与物理全部读真实状态量，不做"播个样子"的静态动画；测试断言不通过不进下一阶段。

---

## 6. 需要你确认的（只差一句"开始"）

1. 相机命名与手感：追尾视角沿用当前"追尾"参数（距离 16.5 / 高 10.5，竖屏自动拉远 1.28），不改动，可以吗？
2. Blender 便携版安装在 `D:\tools\blender`（项目外、约 383 MB 下载 + 约 1 GB 解压），可以吗？还是要求放进项目目录？
3. 阶段顺序按 P0→P1→…→P6；确认后我从 P1（管线 + snowplow GLB + 相机收敛）开始，做完即录第一支过关视频。

---

## 7. v10 状态（2026-12-23 更新）

> **v10「驾驶体验与车辆物理」整改已全部完成（阶段 0–6）**，详细报告见 `docs/progress-v10-drive-physics.md`，数值见 `docs/drive-physics-after.json`，实机验证见 `docs/v10-e2e-verify.json`。
> - 摇杆改浮动相对摇杆 + 输入低通；转向随速衰减 / 速率限制 / 低速 pivot；tip 载荷模型 + 二阶侧倾弹簧 + 四轮悬挂行程；翻车 = 耐久清零 → 结算「车辆翻覆，耐久清零」→ 可立即「重新挑战」。
> - 四车 21 项物理参数差异化（`flipLimit` 铲雪车 0.84 / 拖车 0.80 / 履带 1.10 / 摩托 0.86）；升级（engine/tires/antiSlip）真实接入加速、制动、侧倾稳定、悬挂刚度。
> - 回归：tsc 0 错、build 成功、`test:drive` 36/36、`p6-features` 100/100、`smoke` 全过。
> - 素材：6 条竖屏视频（780×1688）+ 22 张截图，归档于桌面 `2026 12 21/P7_驾驶与物理整改_v10/`。
