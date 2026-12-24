# Snow Rescue v9 — P1 交付报告（GLB 建模管线 + 相机收敛 + 车库旋转/缩放）

日期：2026-12-22　阶段：P1（共 P0–P6）　状态：**已交付**

## 一、本阶段改了什么

### 1. 真正建模资产接入（Blender → GLB → three）
| 文件 | 变更 |
| --- | --- |
| `tools/blender/lib_modeling.py` | 新建：建模基础库（loft 车身、revolve 车轮、box/cyl 细节、空节点、材质、GLB 导出） |
| `tools/blender/snowplow.py` | 新建：重型铲雪车完整建模（4 段 loft 车身 + 货斗/车厢 + 保险杠/格栅/轮眉/踏板/后视镜/雨刷/双排气管/油箱/车顶灯排/大灯/尾灯/警灯/天线 + 弯曲铲刀 + 4 轮 + 雪链 + 15 个物理锚点） |
| `public/models/vehicles/snowplow.glb` | 新建：13 mesh / 23,124 三角面（three 侧 32 draw call、24,336 tris）/ 14 材质 / 997 KB |
| `src/game/ModelLibrary.ts` | 新建：GLB 预加载、缓存、克隆（`preloadModels / registerModelFromBuffer / hasModel / cloneModel`） |
| `src/main.tsx` | 首帧渲染前 `preloadModels()`；加载失败自动回退旧程序化模型 |
| `src/game/VehicleModels.ts` | 新增 `buildSnowplowFromModel(ctx)`：按材质名把 GLB 材质绑定到 Rig 共享材质（涂装/灯光实时生效）；把 `steer_*/wheel_*` 绑到真实物理车轮，`blade/blade_wings` 绑铲刀，`beacon` 绑警示灯，`winch_drum` 绑卷筒，`anchor_*` 空节点读为升级件挂点；失败回退 `buildSnowplow` |
| `tests/rigs.ts` | 新增 [v9 P1] GLB 断言：模型来自 GLB、15 个命名契约节点齐全、三角面 ≤25k、draw call ≤34、材质全部重绑、4 轮接线、铲刀/警示灯/绞盘接线、锚点来自空节点、雪链随升级开关、前轮转向+滚动节点真实旋转 |
| `docs/model-spec.md` | 新建：建模规范（坐标约定、节点命名契约、材质命名契约、性能预算、新增车型步骤） |

### 2. 只保留 3D 第三人称追尾视角
| 文件 | 变更 |
| --- | --- |
| `src/game/types.ts` | `CameraMode` 仅剩 `'chase'` |
| `src/game/SaveManager.ts` | 默认 `'chase'`；旧存档 `iso_high/iso_close/top_down` 读取时统一迁移为 `'chase'` |
| `src/game/GameManager.ts` | 删除 `cameraMode` / `onCameraModeChange` / `cycleCameraMode()` / 按键 C 切换；相机只保留追尾 |
| `src/App.tsx`、`src/ui/PlayingHUD.tsx` | 删除视角状态、props 与 HUD 视角切换按钮 |
| `src/ui/SettingsModal.tsx` | 删除"默认视角"三按钮区块 |

### 3. 车库 3D 车辆旋转 / 缩放
| 文件 | 变更 |
| --- | --- |
| `src/ui/VehicleShowcase.tsx` | 重写为轨道控制：单指拖拽旋转（θ 0.0085 rad/px、φ 0.55–1.45）、双指捏合 / 滚轮缩放（车辆 4.6–16，默认 10.8；雪地摩托 9.2；装备 2.4–9）、松手惯性、4 s 空闲恢复自转、双击或右上角 ↺ 复位；`data-cam="θ,φ,r"` 供自动化探测；竖屏默认机位拉远避免裁切 |

## 二、验收证据（全部为实测）

### 1. 静态与单测
| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 0 错误 |
| `npm run test:rigs` | **ALL RIG CHECKS PASSED**（含 [v9 P1] 11 条 GLB 断言全部 PASS） |
| `npm test` | ALL TESTS PASSED |
| `npm run test:rescue` | RESCUE CHECK PASSED（L19/L20 stock=underpowered 门槛保持） |
| `npm run test:map` | 全部候选点 FREE |
| `npm run build` | ✓ 1.24s，`dist/assets/index-*.js` 1,137.20 kB（gzip 311.23 kB），`dist/models/vehicles/snowplow.glb` 已随构建产出 |

### 2. 浏览器实测（Edge + puppeteer-core，390×844@2x，手机竖屏触控视口，全高画质）
脚本 `p1-verify.mjs`（`%TEMP%\sr-e2e`），结果落盘 `docs/v9-p1-verify.json`，0 页面报错。

| 验收点 | 实测值 |
| --- | --- |
| 车库拖拽旋转 | θ 0.620 → -0.869（110 px 拖拽 ≈ 0.935 rad）✓ |
| 滚轮/捏合缩放 | r 10.8 → 4.6（-900）→ 7.43（+400）✓ |
| ↺ 复位 | 回到 (0.620, 1.220, 10.80) ✓ |
| 车库存档迁移 | 旧值 `iso_high` → 写回 `chase` ✓ |
| 视角按钮移除 | 车库/局内均无"视角"按钮；设置中无"默认视角"区块 ✓ |
| 升级改变模型 | lv1：速度 56 / 抓地 84% / 绞盘 0.85t，素车、无翼板、无雪链、无增压件；lv5：速度 80 / 抓地 99% / 绞盘 2.08t，铲刀翼板展开 + 雪链 + 进气增压 + 绞盘加大 ✓ |
| 涂装实时变色 | lv5 使用 `paintIndex: 2`（红色），GLB `paint_body` 材质实时换色 ✓ |
| 局内相机 | 追尾偏移：前向投影 -21.12 m（车后）、水平距 21.1 m、高度 13.4 m ✓ |
| 局内性能（L1，lv3） | **57 fps**，366 draw calls，132,712 tris（P0 基线 56.7 fps / 315 calls / 76,158 tris；tris 上升来自 GLB 细节 + 装备挂件，帧率无回退） |

### 3. 实机过关录像（每版本一条，手机竖屏 780×1688@30fps）
- 文件：`docs/videos/v9-p1-level01.mp4`（32.17 s，9.16 MB）
- 关卡：第 1 关「首次出勤」（Pine Valley）
- 流程与结果（脚本 `play01.mjs` 真实输入驱动，非改坐标）：出勤 → 驾驶 20 m 至受困司机旁停稳 → 点「下车」→ 步行 7 m 靠近 → 按住动作键治疗 2.2 s（treatment 0 → 1，状态 waiting → following）→ 步行回车 → 上车（passengers=1，状态 aboard）→ 绕开小屋驾驶约 40 m 至安全区 → 按动作键「送达人员」→ **救援成功！** 用时 25 s，损伤 12%，**3 星**，+352 金币 +175 经验。
- 抽帧：`docs/screenshots/v9-p1-video-still-{onfoot,treating,driving2,result}.jpg`

### 4. 截图
`docs/screenshots/v9-p1-{title,garage,garage-rotated,garage-rear,garage-lv1,garage-lv5,settings,l1,l1-driving}.png`，以及过关流程 `v9-p1-play-*.png`。

## 三、已知限制 / 遗留（按计划进入 P2）
1. **升级件/装备挂件仍是轻量程序化挂件**（进气增压、绞盘加大盘、传感器盒、铲刀翼板、6 件装备道具）挂在 GLB 空节点上；P2 改为 GLB 独立部件（`winch_lv2..5 / engine_lv2..5 / sensor_lv2..5 / blade_wings_lv2..5 / rim_lv1..5 / chains`）。
2. **涂装贴花位置仍按旧车身半宽硬编码**（`applyPaint` 的 halfW/length/bodyY），GLB 贴花锚点 `decal_*` 已导出但尚未接入；P2 改用锚点定位。
3. **`plowSnowMound`（铲刀前雪堆）在 GLB 路径下未创建**，推雪时车头无雪堆网格（P4 车辆动画阶段补）。
4. 其余三辆车（`tow_truck / tracked_rover / snowmobile`）仍为程序化模型，P2 迁 GLB。
5. 车顶 `roof_snow` 积雪板与三灯灯排在近景略偏"块"，P2 会随灯组/车顶细化一起修。
6. `settingsOpened=false`：自动化里"设置"按钮文案与脚本匹配串不一致，未点开设置弹窗截图；已用源码断言 + 页面文案检查确认"默认视角"区块不存在。

## 四、下一步（P2）
- 其余三车 GLB（按 `docs/model-spec.md` 第 6 节步骤）。
- 升级件 GLB 化 + 涂装贴花锚点接入 + 车轮/铲刀/绞盘 PBR 细化。
- 验收仍按本阶段口径：tsc / 单测 / rigs 断言 / 浏览器实测 / 截图 / 录一条竖屏过关视频 `docs/videos/v9-p2-*.mp4`。