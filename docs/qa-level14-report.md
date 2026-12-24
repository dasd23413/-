# 《雪地救援》第 14 关「暴风雪救援」QA 检查与修复报告

- 日期：2026-12-22
- 对象：`alpine-plow`（Three.js + React + Vite），第 14 关「暴风雪救援」
- 方法：静态审读 → 新建 QA 探针（真实 `RescueSimulation` + `RescueWorld`，60Hz 定步长，逐帧量化）→ 修 P0 → 真实浏览器 E2E（390×844 触屏视口，Edge + puppeteer-core，经 `GameManager.setTouchInput` 真实输入通道，不使用传送/改状态）→ 回归项目自带 4 套测试 + 生产构建

---

## 一、检查过的文件

| 文件 | 检查内容 |
|---|---|
| `src/game/RescueSimulation.ts` | `step()` 执行顺序、驾驶积分/碰撞/地表修正、`updateWinchPhysics()`、`handleActionInput()`、`computeContextAction()`、`checkMissionCompletion()`、`finish()` 结算与金币 |
| `src/game/RescueWorld.ts` | `getSurfaceAt()`、`loadMission()`/`clearMission()`、`paintBaseSnow()`、`staticObstacles`、`updateWinchVisual()` |
| `src/game/GameManager.ts` | `startMission()`、`returnToTitle()`、`setPaused()`、`setTouchInput()`、`tick()`、`clearAllInputs()` |
| `src/game/types.ts` | `LevelDefinition`、`DrivingInput`、`SurfaceType` |
| `src/game/levels.ts` | L14 数据（要求、时间、星级、深雪倍率、受困车辆）；L5/7/12/15/18/19/20 的拖车关数据 |
| `src/game/vehicles.ts` / `progression.ts` | 满配 / 最小可行配置数值、深雪惩罚、绞盘需求判定 |
| `src/ui/PlayingHUD.tsx` / `src/App.tsx` | 触控输入、任务结束结算流、重玩/返回 |
| `tests/l14-physics.ts` | **本轮新建** QA 探针：A 数据审计 / B 驾驶 / C 完整流程 / C2 连接后静置 / C3 最小可行配置 / C4 结算只触发一次 / D1–D5 边界 |

---

## 二、问题清单、分级与处理（修复前基线 → 修复后实测）

### P0（核心物理失效，已修）

| # | 问题（修复前实测） | 根因 | 修复 | 修复后实测 |
|---|---|---|---|---|
| P0-1 | 按住卷扬 0.5 s 面包车冲到 **22.94 m/s（82 km/h）**，最大加速 79.5 m/s²，单帧位移 0.382 m；stuckDepth 0.75→0.05 仅 0.12 s；冲过拖车绕到车尾，与卡车锚点距离 0–0.2 m 穿模抖动 | 拉力 `min(34×force, …)` 无上限，弹簧项 14.5×force 过大；卷扬收线 3.6×force = 13.6 m/s | 受力模型改为：`needForce=weight×1.55`，`maxLineForce=5.0×needForce×min(1.35, powerRatio)`（满配 15.69，最小可行 build 12.85）；卷扬速度 `1.1+0.55×force` m/s；stuckDepth 衰减 0.35→0.22；阻尼 λ=2.526 | 卷扬时面包车峰值 **3.64 m/s**，单帧位移 ≤0.061 m；stuckDepth 1.33 s 脱困；停在卡车保险杠前（中心距 4.75 m），不再穿过卡车 |
| P0-2 | **只连接、不按任何键，2 s 内面包车自行被拖 3.31 m**（stuckDepth 0.75→0.08） | `winchRestLength` 用车辆中心距（14.92）而受力按"车尾锚点→面包车前钩"真实缆距（16.48），连接瞬间 stretch=1.56 | 连接时 `restLength = clamp(真实缆距, 4.0, winchMaxLen)`，并清零过载计时 | 连接后 stretch=0.00、tension=0.000、2 s 内面包车位移 **0.00 m**；朝向反过来连接同样为 0 位移 |
| P0-3 | 全油门驶离 8 s：钢缆未被拉断，面包车被拖到 **20.4 m/s（73 km/h）**；卡车拖着 1.5 t 车仍能跑到 12.9 m/s；无任何超载/断裂判定 | 无受力/超长上限；`if(dist>maxLen) rest=min(maxLen,dist)` 只是把缆绳变成橡皮筋 | ① 缆绳绷紧（stretch>0.02 或卷扬中）时卡车限速到 `min(负载终端速度, 面包车速度+0.55)`，超出部分按 ≤30 m/s² 刹回；② 过载保护：`拉力≥maxLineForce×0.98` 且"向卡车逼近速度<0.15 m/s"（被卡住/滑墙无进展）持续 2.4 s，或缆长 > winchMaxLen+1.5 → 自动脱开 + 提示条"绞盘过载！钢缆已自动脱开——避开障碍或调整车位后再连接"；③ 揭开保险杠贴近判定，防止卷扬到车头贴死时误判过载 | 全油门驶离 8 s：卡车带载速度 **≤3.8 m/s**，缆长最大 19.5 m（<27.6 m），面包车峰值 3.6 m/s、单帧 0.06 m；把面包车正面顶死在墙面卷扬（D6）：停在墙面外 1.65 m 处（侵入 0.000 m），**3.05 s 自动脱开**并弹出"绞盘过载！钢缆已自动脱开——避开障碍或调整车位后再连接"；斜角擦墙（D3）则沿墙滑移绕行，不误判过载 |
| P0-4 | 被拖面包车**无静态碰撞**：把卡车停在建筑 (26,10) 另一侧卷扬，面包车穿墙 31 帧、穿到对面 | `updateWinchPhysics` 只积分位置，不与 `staticObstacles` 求交 | 新增 `resolveVanStaticCollisions()`：与卡车同一套碰撞体（box: halfW/halfD+1.65；circle: r+1.65）推出并消去朝内速度；`hypot>70` 软边界拉回 | 6 s 卷扬：进入建筑占地 **0 帧**；最终停在墙面外 1.65 m 处（x=31.2，理论最小 31.16）；D6 正面顶墙：最大侵入 0.000 m；斜角拉的沿墙滑移绕行，不是穿模 |
| P0-5 | 断开绞盘后残余速度冻结（3.57 m/s 读数 1 s 后仍 3.57），再次连接会"弹射" | 面包车积分/阻尼只在连接态内执行，`detachWinch()` 未清 vx/vz | `detachWinch()` 与 `overloadDetach()` 清零面包车速度 | 断开 1 s 后速度 **0.00 m/s** |

### P1（影响体验/正确性，已修）

| # | 问题 | 修复 | 修复后 |
|---|---|---|---|
| P1-1 | `finish()` 金币双乘：`coinsEarnedInRun` 各奖励已乘过 `coinBonusMult`，结算又乘一次 → suppliesDepot=2 时录到 978（应 968） | `coinsEarned = round(baseCoins × coinBonusMult) + coinsEarnedInRun` | E2E 实测（suppliesDepot=2，mult 1.1）：790×1.1 + 90×1.1 = **+968** ✓ |
| P1-2 | 输入残留：任务结算→重玩时手指还按着动作/摇杆，`GameManager.touch` 不清 → 下一局自动卷扬/自动油门 | `clearAllInputs()` 增清 `pendingActionPress/pendingDetachPress/pendingExitPress`，`startMission()` / `returnToTitle()` 调用；`PlayingHUD` 增加卸载时释放全部触控输入的 `useEffect` 清理 | E2E：结算时 `touch.actionHeld=true` 点"重玩" → 1.5 s 后新任务 touch 全零、`attached=false`、`tension=0`、卡车停在出生点 −24,30、v=0；3.0 s 后位置不变 ✓ |
| P1-3 | 绞盘目标选择按数组顺序取第一个"中心距≤缆长"的车，非最近；判定距离用中心距而非真实缆距 | `computeContextAction` 遍历所有未救车辆：用"锚点→前钩"真实缆距 ≤ winchMaxLen+0.4 判定，取缆距最近的一辆 | 探针：最近目标正确；缆距超限时不出现连接提示 |
| P1-4 | L14 的难度要求 `maxDeepSnowPenalty ≤ 0.16` 形同虚设：出生点→面包车、面包车→安全区两条路线只经过 snow/ice，**完全没有 deep_snow**（深雪只在森林圆与山顶） | `LevelDefinition` 新增可选 `deepSnowZones`；`RescueWorld` 在 `getSurfaceAt` 判定、`paintBaseSnow` 绘制蓝白风雪雪堤；L14 加 `[{x:14,z:22,rx:14,rz:6.5}]`（出发/面包车/安全区都在带外，去程与回程都穿过）；同步更新 advice 文案 | 探针采样：spawn→van 直线 41 点中 **16 点 deep_snow**，van→safe 41 点中 **19 点 deep_snow**；实跑日志 `surf=deep_snow`（HUD 状态条显示"深雪"），截图为雪堤椭圆 |
| P1-5 | 深雪路面只削最大速度/加阻力，没有加速度修正 | 驾驶物理加 `accelMult`：深雪 `max(0.35, 1−deepSnowPenalty×1.9)`，冰面 0.85，雪/沥青 1.0；`brakePower=24×accelMult`，油门/倒车加速乘 `accelMult` | 满配（deepPenalty 0.02）深雪 accelMult≈0.96，基本不受影响；无雪胎车辆惩罚明显 |

### P2（已记录，未改）

1. **L14 `twoStarTimeSec=145 s` 余量过大**：修后满配 E2E 20 s、探针 23 s 通关，约 6–7× 余量，2 星门槛几乎无意义。未改原因：二星阈值属数值平衡，需真机手感（不同车辆配置/操作速度）再定；建议下调到 70–80 s。
2. **贴保险杠抖动**：卷扬把面包车拉到车头贴死后，接触求解每帧会把速度清零后又被缆绳拉回，产生 0.25–0.4 m/s 的轻微滑移（沿保险杠侧滑）；单帧 bumper 急停 maxAccel≈217 m/s²（3.6→0，属碰撞急停）。
3. **"钢缆断裂"没有独立表现**：目前为"过载自动脱开 + 提示条 + 脱开音效 + 失败音"，没有断裂动画/断线特效资产。
4. 斜角拉墙时面包车以约 1.2 m/s 沿墙面滑向墙角绕行（物理上合理，但慢）。

---

## 三、修改文件清单

| 文件 | 修改 |
|---|---|
| `src/game/RescueSimulation.ts` | `winchOverloadTimer` 字段、`WINCH_MIN_REST=4.0` / `WINCH_DAMP_LAMBDA=2.526` 常量；`detachWinch()` 清速度与过载计时；驾驶 `accelMult`；`updateWinchPhysics()` 重写（受力上限模型、卷扬速度、重拖限速、过载脱开、`resolveVanStaticCollisions`、`overloadDetach`、真实缆距 restLength）；`computeContextAction()` 缆距+最近目标；attach 时用真实缆距并清过载计时；`finish()` 金币公式 |
| `src/game/RescueWorld.ts` | `missionDeepSnow` 字段；`getSurfaceAt()` 识别深雪椭圆；`paintBaseSnow()` 绘制雪堤（径向渐变 + 风吹纹）；`loadMission()`/`clearMission()` 维护 |
| `src/game/types.ts` | `LevelDefinition.deepSnowZones?: {x,z,rx,rz}[]` |
| `src/game/levels.ts` | L14 新增 `deepSnowZones`，更新 advice 文案 |
| `src/game/GameManager.ts` | `clearAllInputs()` 清三个 pending 按键；`startMission()`/`returnToTitle()` 调用 |
| `src/ui/PlayingHUD.tsx` | 卸载时 `onTouchChange` 释放全部触控输入 |
| `tests/l14-physics.ts` | 新增 QA 探针（可复跑：`npx tsx tests/l14-physics.ts`） |
| `docs/videos/level14-blizzard-tow.mp4` | 用修复后的物理重录（780×1688，30 fps，28.4 s，3.09 MB） |

---

## 四、回归验证（全部在本机实测）

| 项 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| 单元/流程测试 | `npm test`（tests/smoke.ts） | ALL TESTS PASSED |
| 模型/装备检查 | `npm run test:rigs` | 34 PASS / 0 FAIL |
| 关卡可行性 | `npm run test:rescue` | RESCUE CHECK PASSED（最小可行配置逐关校验通过，L14 stock 车被判 underpowered） |
| 地图检查 | `npm run test:map` | ALL SPAWNS CLEAR |
| 生产构建 | `npm run build` | 成功（1.06 MB JS / 290 kB gzip） |
| QA 探针 | `npx tsx tests/l14-physics.ts` | **flags=0** |
| 浏览器 E2E | `qa14-flow.mjs`（390×844，Edge，与 HUD 同一输入通道） | 见下 |

### 第 14 关浏览器 E2E 通关结果（修复后）

- 流程：选关 #14 → 出勤 → 穿过新深雪带（`surf=deep_snow`）到面包车 11 m 处 → 连接绞盘 → 卷扬脱困 → 倒车拖行（全程 `tension=1`，卡车限速 −3.76 m/s，面包车 3.76 m/s 跟行）→ 面包车进入安全圈 → 结算
- 结算弹窗：**救援成功！第 14 关·暴风雪救援，★★★，20s，损伤 0%**，二星"达成"、三星"损伤 0%"
- 奖励：金币 **+968**（99999→100967）、经验 **+505**（5200→5705）；`levelResults[14] = {completed:true, stars:3, bestTimeSec:20, bestDamagePct:0}`
- 结算只触发一次（探针 C4：成功后继续 5 s 乱输入，回调仍 1 次、金币/计时冻结）；C4 另测"未成功后重放"不再发奖
- 重玩：点"重玩"前 `touch.actionHeld=true` → 新任务输入全零、无自动连接/自动油门、车停出生点；金币/XP 不重复发
- 页面报错：**0**
- 视频重录：`docs/videos/level14-blizzard-tow.mp4`（含新深雪带、卷扬"收紧绞盘 牵引中…"、拖行"深雪"、三星 +968/+505 结算）

### 与其他关卡/原有功能的关系

- 绞盘物理为 L5、L7、L12、L14、L15、L18、L19、L20 共 8 个拖车关共用：这些关卡现在同样具备受力上限、重拖限速、过载脱开与被拖车静态碰撞；关卡门槛判定（`progression.evaluateReadiness`）未改，`test:rescue` 逐关最小配置通关校验通过。
- `deepSnowZones` 为可选字段，仅 L14 配置；其余 19 关地面/物理与修改前一致（未配置时循环为空）。
- 金币公式修正影响所有关卡的 `suppliesDepot` 加成（此前多算 `(inRun 奖励 × (mult−1))`），存档结构与字段未变。
- 存档/金币/解锁/升级数据格式未改。

---

## 五、尚未完成 / 建议后续

1. `twoStarTimeSec` 145 s → 建议 70–80 s（需真机确认）。
2. 重拖时贴保险杠的轻微滑移抖动可加"接触时不再给拉伸力"的松弛处理。
3. 钢缆断裂的视觉/音效资产与"断裂后需重新连接"的独立反馈。
4. 过载脱开时 HUD 只走提示条，没有专门的红色警告动效。