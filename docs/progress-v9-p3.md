# v9 P3 进度报告：角色 + 装备 + 骨骼动画（含下车挂缆 A 方案）

日期：2026-12-22 ｜ 计划口径：`docs/upgrade-plan-v9.md` §P3（第 109–114 行）
结论：**P3 完成**。`tsc` 0 错、`smoke / anim-state / rigs / rescue / map` 全绿、生产构建通过；L11 与 L5 两条实机 E2E 用真实输入跑通；视频与截图已归档。

## 1. 交付清单

| 模块 | 文件 | 说明 |
| --- | --- | --- |
| 角色建模 | `tools/blender/characters.py` → `public/models/characters/rescue_worker.glb`、`stranded_person.glb` | 各 17 骨骼、13 个动画片段、约 2.8k tris；冬装：反光条大衣、护目镜/头盔、手套、雪地靴、背包 |
| 装备建模 | `tools/blender/equipment.py` → `public/models/equipment/equip_{heavy_winch,snow_chains,tow_strap,search_light,repair_kit,medical_kit,stretcher}.glb` | 7 件全部为脚本建模 GLB，PBR 材质（含 chrome / orange / 自发光） |
| 动画驱动 | `src/game/RescueAnimator.ts` | 读 `RescueSimulation.characterState` / `interactSub` → `pickWorkerClip` / `pickStrandedClip` 选片段，`AnimationMixer` 交叉淡化；`syncLocomotion` 按真实移动速度缩放步频（Walk 步幅 1.45 m、Run 2.6 m、CarryWalk 1.1 m）；`seekProgress` 仅用于 one-shot（AttachHook / Board / Alight） |
| 机械师 | `src/game/GameManager.ts` | `cloneSkinned('characters/rescue_worker')` + `RescueAnimator` 替换旧程序化角色（GLB 缺失回退旧模型）；按状态播 Alight / Idle / Walk / Run / AttachHook / Repair / Treat / CarryWalk / Board；背负担架 `cloneModel('equipment/stretcher')` 在 `carriedPersonId` 时显示在脚后方 0.95 m、抬高 0.30 m，随朝向摆动 |
| 受困人员 | `src/game/RescueWorld.ts` | 每人 `cloneSkinned('characters/stranded_person')` + 独立材质克隆（`coat` 按 `jacketColor` 上色）；waiting 时按伤情与相位在 Wave / Shiver / SitGround 间切换；following → Walk(3.6 m/s)；被抬 → CarryWalk；aboard/rescued → 隐藏 |
| 装备挂接 | `src/game/VehicleModels.ts` → `createEquipmentPropMesh` | 6 件车载装备（绞盘/防滑链/拖车绳/探照灯/维修包/急救箱）改 clone 装备 GLB + 阴影 + 蓝色光环保留；探照灯分支额外保留原 PointLight 辉光（本轮补回，避免 GLB 分支丢灯光） |
| 资源注册 | `src/game/ModelLibrary.ts` | 17 个 key（4 车 + 4 升级件 + 2 角色 + 7 装备）；新增 `cloneSkinned` / `getModelAnimations` |
| 玩法规格 A 方案 | `src/game/RescueSimulation.ts` | 车尾 `getHookAnchor()` 2.8 m 内按住动作键 1.2 s 挂缆（`interacting/attach/AttachHook`，进度 0→1），完成后仍需松手（`hookArmed`）才能开始解缆，防止按住不放直接从挂缆滑到解缆；重伤员 Treat（4.2 s / 装备缩短）→ CarryWalk → 车尾 3.3 m 自动装车；轻伤 Treat 后跟随；`enterVehicle` 会清零已装车伤员的 `carried` 与 `carriedPersonId` |
| 测试 | `tests/anim-state.ts`（新增，`npm run test:anim`）、`tests/smoke.ts`、`tests/l14-physics.ts`、`tests/rigs.ts` | 见 §2 |

## 2. 验证证据

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` | 0 错误 |
| `npx tsx tests/smoke.ts` | `ALL TESTS PASSED`（#3 挂缆改为 A 方案：0.8 s 未连 → 1.4 s 连上 → 松手后回车；#6 牵引力不足改为下车到车尾） |
| `npx tsx tests/anim-state.ts` | `ALL ANIM-STATE CHECKS PASSED`（5 组 40+ 断言：状态→片段映射、Animator 运行时、L10 轻伤、L17 重伤含担架装车、L5 挂缆/解缆） |
| `npx tsx tests/rigs.ts` | `ALL RIG CHECKS PASSED`（含 `[v9 P3]`：两角色 GLB 各 13 clips / skinned / 17 骨骼 / tris 500–6000；7 件装备 GLB 已注册；装备 prop 走 GLB 多 mesh 且 PBR 材质含 chrome/orange） |
| `npx tsx tests/rescue-check.ts` / `map-check.ts` | `RESCUE CHECK PASSED` / deterministic PASS |
| `npx tsx tests/l14-physics.ts` | 挂缆 helper 化后正常：`attached=true`，L14 SUMMARY 3 星 |
| `npm run build` | ✓ built（~1.1 MB） |
| 实机 E2E · L11 重伤游客 | 真实输入 56 s 过关、`救援成功！`、3 星、hp 170；日志关键行：`after dropoff: {"pax":0,"people":["rescued","rescued"],"resultText":"救援成功！"}`。流程：清倒树→开到重伤员旁→下车→走到人旁按住 Treat→CarryWalk 担架→车尾自动装车(pax=1, carried=null)→回车→轻伤伙伴 Treat→跟随 Walk→回车(pax=2)→4 个航点回安全区→两次动作键送达 |
| 实机 E2E · L5 下车挂缆 | 真实输入：停到距被困轿车 ~9.5 m→下车→走到车尾 0.69 m→按住动作键，0.6 s 时 `{"charState":"interacting","sub":"attach","clip":"AttachHook","hook":0.5,"attached":false}`→1.2 s 连上→回车→按住收缆 3.8 s：轿车距离 11.7→4.8 m、stuck 0.65→0.05、tension=1。注：该次自动驾驶把自车蹭到 hp 7%，作挂缆机制证据可接受 |
| 录制视频 | `docs/videos/v9-p3-rescue.mp4`（25,118,910 B，63.1 s，390×844 竖屏，L11 过关全过程）；`docs/videos/v9-p3-winch-hook.mp4`（9,856,763 B，36.4 s，L5 A 方案挂缆+收缆） |
| 截图 | `docs/screenshots/v9-p3-00-start … 15-result.png`（L11 16 张）；`docs/screenshots/v9-p3-hook-00-parked … 06-reeled.png`（L5 7 张，共 23 张） |

## 3. 本轮修掉的问题（都有触发条件记录）

1. **按住不放跨阶段**：挂缆完成瞬间仍按住会被判定为开始解缆 → 加 `hookArmed` 边沿锁，必须松手后才允许反向操作。
2. **担架直接上车导致状态卡死**：伤员在车尾 3.3 m 自动装车之外被直接带进车，`carriedPersonId` 残留 → `characterState` 永远 `carrying`，后续轻伤不播 Treat、担架残影。修在 `enterVehicle`：上车伤员清 `carried` 并归零 `carriedPersonId`。
3. **探照灯 GLB 分支丢辉光**：`createEquipmentPropMesh` 走 GLB 后提前 return，原 `PointLight` 未加 → GLB 分支补回（本轮发现并修复）。
4. **单测坐标钳制**：测试里把角色放到地图半径 72 m 之外会被钳回，`tests/anim-state.ts` 改为在钳制半径内取点（非游戏 bug）。

## 4. 偏差与遗留（直说）

- **手持态挂点未做**：任务书提到装备 GLB「手持态在角色手部挂点显示」，当前实现是安装态（`createEquipmentPropMesh` 走 GLB）与担架（跟随机械师背负），机械师手里没有单独拿绞盘/急救箱的模型；救治/挂缆动作由角色动画本身表现。列入 P4/P6 可选补强。
- **车库装备 GLB 展示未单独截图**：装备 GLB 生效由 `test:rigs` 断言 + 实机截图里的车尾绞盘/防滑链覆盖，没有做逐件车库对比拼图。
- **`v9-p3-08-carrywalk.png`**：直拍帧被前景松树遮挡，已用同一局录制视频 25.8 s 的实际画面帧替换（机械师+担架+伤员可见，但占屏偏小）。
- **L5 挂缆视频**：自车 hp 仅 7%（自动驾驶蹭车），不影响机制展示；如需美观版可重录。
- **画面遗留（P3 范围外）**：受困人/跟随者的粉色光柱过大贯穿画面（safeRing/beacon beam），归入 P5 画面整理。

## 5. 下一步

P4：车辆/救援动画与物理表现（GLB 节点驱动）——悬挂行程、陷雪下沉、深雪空转雪雾、拖拽受力下压、钢缆收放/绷直/回弹、卷筒与收线速度同步。