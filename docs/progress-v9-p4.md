# v9 P4 进度报告：车辆与救援动画 / 物理表现（GLB 节点驱动）

日期：2026-12-22 ｜ 计划口径：`docs/upgrade-plan-v9.md` §P4（第 117–120 行）
结论：**P4 完成**。`tsc` 0 错、`smoke / anim-state / rigs / rescue-check / map-check / l14-physics` 全绿、生产构建通过；L14 重拖过关与物理演示两段实机视频均以真实输入录制完成。

## 1. 交付清单

| 模块 | 文件 | 说明 |
| --- | --- | --- |
| `VehicleMotion` 扩字段 | `src/game/VehicleModels.ts` | 新增可选 `wheelSlip?`（0..1 空转强度）、`bogDepth?`（0..1 陷雪深度）、`towTension?`（0..1 绞盘张力）、`reelSpeed?`（m/s 收线速度），全部由 `RescueSimulation` 物理状态逐帧喂入（`GameManager.updateVisuals`） |
| 逐轮悬挂行程 | 同上 | `WheelUnit` 增 `baseY/baseZ/baseX/travel/travelVel/phase` + 统一注册 `registerWheel(pivot, roll, radius, steer, chain)`（4 轮 + 履带滚轮共 5 处）；`updateVisuals` 中每轮弹簧阻尼（k=150, c=14）解算 `target = pitch·1.35·zf − roll·1.1·xf + (payload + bogDepth·0.15) + 路面 + hop + bogPump`，写回 `pivot.position.y = baseY + travel`（测试：刹车点头前压缩 +0.118 / 后伸展 −0.095） |
| 陷雪下沉 + 挣扎 | 同上 | `bodyGroup.position.y = −bogDepth·0.17`；车架按 struggle 比例叠加 `rockPitch(0.03) / rockRoll(0.038) / bogBounce(0.022)` |
| 空转 / 深雪雪雾 | `src/game/RescueSimulation.ts` | 新增 public `wheelSlip / bogDepth / winchReelSpeed / winchSlack`。滑移由「请求加速 vs 实际加速差 × 路面系数（ice 0.4 / deep_snow 0.22 + deepSnowPenalty·1.4 / packed 0）」求得；`bogDepth` 由滑移 × 软雪路面 × 低速/负重积分；`wheelSlip > 0.15` 时按 `throwFactor` 每 0.055 s 在后两轮位置 `emitSpray`（bog>0.35 加倍），形成雪雾 |
| 拖拽受力下压 | `VehicleModels.ts` + `RescueSimulation.ts` | 绞盘 `sv.pullTension = winchTension`、`sv.steerTow`；整车 `pitch` 叠加 `−towTension·(pulling ? 0.06 : 0.032)`（载荷下蹲/抬头的轮上行程到 0.118），heave 扣除 payload/bog/tow |
| 钢缆收放 / 绷直 / 回弹 | `src/game/RescueWorld.ts` | `updateWinchVisual`：垂度 `sag = 0.05 + (1−t)^1.55·1.45`（测试 midY slack 0.15 / taut 1.20）；张力抖动 `sin(t·55+t·9)·tension·0.028·sin(tπ)`；`prevWinchTension` 骤降 >0.28 触发 `winchWhip`（衰减 2.6/s），产生横向 S 波（测试 whip 1.00、maxDx 0.104） |
| 卷筒 ↔ 收线速度同步 | `VehicleModels.ts` | 卷筒角速度 = `(reelSpeed>0.05 ? reelSpeed : 6.5·0.2) / 0.2`（drumR=0.2 m），测试 Δ5.00 rad ↔ reelSpeed 1.0、Δ2.50 ↔ 0.5；受张力时附加横向抖动 |
| 被拖车车轮 / 车身同步 | `RescueWorld.ts` | `createStrandedVehicleMesh` 返回 `{ group, hazardLights, body, wheels, snowBanks }`（车身为子组、每轮 pivot 子 mesh 保持 rotation.z=π/2）；`updateAnimations` 按 `vFwd = vx·sin(yaw)+vz·cos(yaw)` 积分 `wheelSpin += vFwd/0.4·dt` 写入各轮 `rotation.x`；前轮 `rotation.y` 追 `steerTow`；车身 `pitch = −tension·0.06 + rock`、`y = −0.10·stuckDepth + bob`；周围雪堆按 `stuckDepth` 缩放（k<0.12 隐藏）；`group.rotation.z = 0.1·stuckDepth` |
| 探照灯修整 | `VehicleModels.ts` | GLB 分支补回原 `PointLight` 辉光（避免 P3 之后丢灯） |
| 测试 | `tests/rigs.ts`、`tests/anim-state.ts` | `[v9 P4]` 10 条 rig 断言（`npm run test:rigs`）；`[6]`、`[7]` 两组状态断言（`npm run test:anim`） |

### 计划字段名 ↔ 实现字段名

计划写的 `VehicleMotion` 扩字段为 `wheelTravel / stuckDepth / towTension / reelSpeed / slipWheel`，实际落地为 `wheelSlip / bogDepth / towTension / reelSpeed`：`wheelTravel` 由逐轮 `WheelUnit.travel` 内部解算（不再作为单一整车字段）；`stuckDepth` 仍由 `RescueWorld.ActiveStrandedVehicle.stuckDepth` 驱动（受困车数据侧），整车侧用 `bogDepth` 表示「行驶中陷雪深度」。语义一一对应，无功能缺失。

## 2. 验证证据

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` | 0 错误 |
| `npx tsx tests/smoke.ts` | `ALL TESTS PASSED` |
| `npx tsx tests/anim-state.ts` | `ALL ANIM-STATE CHECKS PASSED`（新增 `[6] P4` 物理驱动断言：深雪 maxSlip≈1.00 / maxBog≈1.00；沥青 bog 归零；压实雪无虚滑；挂缆收线 `winchReelSpeed=1.95`、tension 1.00、`sv.pullTension=1.00`、`steerTow=−0.269`、slack 0.00→0.20；松手 reel=0；detach 清零；`[7] P4` 真 world：受拖车轮转角 v/r·t=3.00、绞盘载荷车头抬 pitch=−0.052、stuckDepth 下沉 bodyY=−0.080、前轮转向 0.30 后轮 0.00、雪堆 scaleY 0.38→0.18 且隐藏、钢缆 midY slack 0.15 / taut 1.20、骤降 whip=1.00 maxDx=0.104、隐藏重置） |
| `npx tsx tests/rigs.ts` | `ALL RIG CHECKS PASSED`（含 `[v9 P4]` 10 条：静止空转 Δ5.40 rad / 地面滚动 4.00、bog 下沉 −0.170→0、陷雪 rockRange 0.076、刹车点头 front +0.118 / rear −0.095、绞盘后蹲 pitch −0.060、卷筒角速度同步 5.00 / 2.50、受困车 bodyMeshes 9 / wheels 4 / banks 3 且轮子子 mesh rotation.z=π/2） |
| `npx tsx tests/rescue-check.ts` / `map-check.ts` | `RESCUE CHECK PASSED` / deterministic PASS（`candidate (-24,22) -> FREE`） |
| `npx tsx tests/l14-physics.ts` | `SUMMARY levelId 14 success true elapsedSec 24 stars 3 damagePct 0`；D3 面包车未穿建筑；overloadDetach=never |
| `npm run build` | ✓ built 1.09 s（~1.1 MB，chunk 体积警告为既有提示） |
| 实机 E2E · L14 重拖过关 | 存档：4 车 lvl5、装备 `heavy_winch / snow_chains / medical_kit`。流程：开到面包车旁 10.5 m → 下车走到车尾挂钩 → 按住动作键 0.65 s 未连 → 1.2 s 连上 `attached=true` → 回车 → 按住收缆：`tension=1`、`sv.stuck 0.75→0.05`、`wheelSpin 0→7.56`、`bodyPitch −0.061`、`reel 3.18` → 倒车拖回安全区：`RESULT: 救援成功！ elapsed=28 hp=170 sv.rescued=true sv.wheelSpin=115.81`，3 星、0 伤害。`SUMMARY {"maxSlip":0.1,"maxBog":0,"maxTension":1,"maxReel":3.18,"svSpin0":0,"svPitchMin":−0.063,"towMaxSpeed":105.22}` |
| 实机 E2E · 物理演示 | 存档：`tow_truck {engine 5, tires 3, blade 4, winch 5, antiSlip 5}`、装备 `heavy_winch / medical_kit` → `spawn penalty=0.13`（≤ 本关 0.16 门槛，合规出勤，无「强行出勤」弹窗）。A 开到深雪带边缘 → B 原地全油门 4.3 s：`maxSlip 0.25、maxBog 0`（好胎 + 5 级机头 3 s 内已加速到 11–19 m/s，高速穿带不触发滑移）→ D 下车挂缆 → E 收缆 4.2 s：`maxTension 1、maxReel 3.18、sv.stuck 0.45→0.05、bodyPitch −0.06` → F 倒车拖着面包车穿过深雪带 6.2 s：`bog 0→0.33→0.53→0.93→0.98→0.99`、`bodyY 0→−0.056→−0.090→−0.157→−0.166→−0.169`、`slip 0.46→1.0`、`roll −0.027 ~ +0.030` 摆动、`sv.wheelSpin −0.45→61.02`、`travel 0.135`。截图 `v9-p4-phys-02-bog.png` 抓在 `slip 0.72 / bog 0.64 / bodyY −0.109 / travel 0.135` |
| 录制视频 1 | `docs/videos/v9-p4-tow.mp4`：780×1688 竖屏 30 fps，34.6 s（1038 帧），7,951,293 B — L14 真实输入完整过关（挂缆 → 收缆 → 倒拖 → 救援成功） |
| 录制视频 2 | `docs/videos/v9-p4-physics.mp4`：780×1688 竖屏 30 fps，30.5 s（916 帧），7,236,836 B — 9 级合规配置下挂缆 / 收缆绷紧 / 倒拖深雪陷雪（bog→0.99）+ 被拖车车轮与车身同步 |
| 截图 | `docs/screenshots/v9-p4-tow-00-start / 03-at-van / 04-hooked / 05-reeling / 06-reeled / 07-towing / 08-result.png`（7 张）；`v9-p4-phys-01-slip / 02-bog / 03-reel-tension / 04-towing / 05-tow-close.png`（5 张） |

## 3. 偏差与遗留（直说）

1. **高速穿深雪不触发滑移 / 陷雪**：`wheelSlip` 只在「请求加速明显大于实际加速」且未到极速时计算。5 级机头的拖车 3 s 内就飙到 11–19 m/s，`v9-p4-tow.mp4` 穿深雪带时 `slip=0.18 / bog=0`（好胎 3 级 + 防滑链，惩罚仅 0.13）。陷雪/空转的证据放在 `v9-p4-physics.mp4` 的**倒拖段**（低速 3.75 m/s + 负重 1.5× 拖 6 s，bog 一路升到 0.99、车身下沉 0.169 m）。物理上合理，但「原地起步就陷雪」的画面目前只在负重低速时出现；若要让 B 段原地起步也有明显下沉，需另调低档加速或在深雪中增加起步阻力（属 P6 手感调优）。
2. **`v9-p4-phys-01-slip.png` 来自首轮（tires 2）**：首轮存档 `tow_truck tires 2` 实际惩罚 0.175（公式按 `(tireLv−1)·0.045` 计，lvl2 只减 0.045），超过门槛走了「强行出勤」，B 段 slip 峰值 0.30 触发截图；改为合规的 `tires 3` 重录后 B 段峰值 0.25 未达 0.28 阈值，该截图未重拍。画面仍是真实的 slip=0.30 状态，但存档档位与最终一轮不同，仅作参考，未纳入视频。
3. **钢缆在追尾视角里经常被车身挡住**：倒拖时面包车几乎正对车头，钢缆只在 `05-reeling` / `03-reel-tension` 等少数帧能看到细红绳（垂度/绷直/回弹的定量证据以 `tests/anim-state.ts [7]` 为准）。
4. **`VehicleMotion` 字段命名与计划有出入**：见 §1「计划字段名 ↔ 实现字段名」。
5. **雪雾**：用现有 `emitSpray` 粒子在后两轮位置喷出（bog>0.35 时 3 颗/次），不是专门的体积雪雾；`bog>0.35` 时在截图里可见车尾两侧的白色雾化团。
6. **遗留（P5 范围）**：五章环境差异、车灯阴影、HUD 文字改图标，按计划在 P5 做。

## 4. 下一步

P5：画面与五章差异化——`chapterEnv.ts` 五章环境档、章节道具、车灯 SpotLight 阴影、车辙加深、HUD 文字改图标+进度条；验收证据：五章同机位截图 + fps/draw calls 表 + 录第五章 L18 过关视频。