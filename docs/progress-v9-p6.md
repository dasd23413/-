# v9 P6 进度报告：玩法深化 + 数值复验

## 1. 交付清单

### P6-1 物资装卸改为「下车搬运」（`src/game/RescueSimulation.ts`）
- 车内不再能瞬装瞬卸物资：驾驶座按动作键只给提示（「停车 → 下车走到货箱旁按住动作键装车」/「停车 → 下车走到绿圈内按住动作键卸货」）。
- 步行状态在货箱 3.2 m 内（且车辆停在货点 `radius + 3.5` m 内）按住动作键 1.1 s 装车；在卸货圈内（`max(2.8, radius)` m，车在同一圈内）按住 1.0 s 卸货；进度条显示在动作按钮上（`cargoProgress`），并伴随雪雾粒子。
- 动作优先级重排（E2E 暴露的真实体验问题）：
  - 步行 `computeContextAction`：2.7 m 内的待救人员 `treat_person` 提前到 `enter_vehicle` 之前——车旁 2 m 的伤员不会再被「上车」按钮挡住救不了；救完变 `following` 后自动回落到「上车」。
  - 驾驶座 `computeContextAction`：满货停在卸货圈时「卸货区」提示排在「发现受困人员」之前，先讲清货怎么办。

### P6-2 多目标连续救援节奏（`flowChain` / `registerFlowStep`）
- 每次完成一步（清障、装卸并送达物资、救治人员、送人、拖救车辆）调用 `registerFlowStep()`：45 s 内连续完成则连击 +1，节奏加成 `+11 × (连击-1)` 金币（×金币倍率），超时回到 ×1。
- banner 带「连续救援×N 节奏加成 +X」；HUD 顶栏新增连击 chip（`×N`）；结算面板新增「连续救援节奏 最高 ×N」一行。
- `RescueSimulation` 暴露 `flowChain / flowChainMax / flowChainTimer`；`RescueAnimator` 新增 `'cargo'` 交互态 → `Crouch` 片段；`types.ts` 增加 HUD/结算字段；`VehicleModels` 提供 `getHookAnchor()` 等 getter。

### P6-3 装备 7 项逐项验收 + 门槛矩阵（`tests/p6-features.ts`，`npm run test:p6`）
- 100 条断言全部 PASS（含）：
  - `heavy_winch`：牵引力 ×1.3、绳长 +3 m；L18 拖车绞盘 Lv4 无重型绞盘 → 牵引力不足被拦，装上后真实挂上、可拖。
  - `tow_strap`：牵引力 ×1.05、绳长 +2 m；L5 同一位（缆距 19.8–20.8 m）无拖车绳够不到挂钩、+拖车绳可挂。
  - `snow_chains`：冰面抓地 +0.18 / 雪地 +0.05 / 深雪阻力 −0.02 / 柏油 +0.02；冰湖实测侧滑明显变小；不装时门槛提示「冰面抓地」。
  - `search_light`：`searchLightMult` 1→1.6，夜间大灯真实模型强度 ×1.6、照射距离不缩短，装备挂到车模上。
  - `repair_kit`：维修次数 0→2、碰撞损伤 ×0.85（12 m/s 实撞掉血 ×0.85）；无包半血无「抢修车辆」；有包按住 2.4 s 回 40% 耐久、次数 2→1。
  - `medical_kit`：救治速度 ×1.45（轻伤实测 2.2 s→约 1.52 s）；重伤员无包被拦（提示需要急救医疗包），有包 4.2 s÷1.45≈2.90 s 完成并上担架（`carried=true`）。
  - 担架 `equip_stretcher.glb` 资产登记 + `carrying → CarryWalk` + 抬到车尾 3.3 m 自动装车。
  - L16–L20 初始配置（初始雪铲车 + 无装备 + 1 级车库）全部 `underpowered` 且带 blockers + advice；满配可用。
- 同时更新 `tests/smoke.ts`。

### P6-4 L16–L20「满配 vs 初始配置」真实输入 E2E（`docs/v9-p6-readiness.json`）
- 10 条记录（5 关 × stock/maxed）+ 10 张截图（`docs/screenshots/v9-p6-readiness-L{16..20}-{stock,maxed}.png`）：
  - stock：5/5 被出勤门槛弹窗拦下（L16 2 个 blocker / L17 2 / L18 1 / L19 3 / L20 5）+ 升级建议，无法进关。
  - maxed：5/5「可出勤」→ 不拦 → 真实进入关卡并读到正确的 vehicle / winchForce / equipped / chapter / env（L16 ch4 blizzard_ridge，其余 ch5 alpine_summit；rover 2.26t、tow_truck 3.79t）。
- 方法：每场景独立 browserContext + `evaluateOnNewDocument` 注入整份存档（规避 app 退出时回写旧存档）；Edge 必须带 `--disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling` + `bringToFront()`。

### P6-5 完整过关录像 E2E
- **L16「紧急物资」3 星过关录像 ✅ `docs/videos/v9-p6-l16.mp4`**（24.1 MB，780×1688@30，72.9 s/2681 帧，脚本 `p6-l16.mjs`）：
  车内提示 → 下车走到货箱按住装车（链 ×1）→ 夜雪驶向路障 → 清障（×2，+33）→ 进卸货圈车内提示 → 下车按住卸货（×3，+44）→ 走近研究员按住救治（×4，+55）→ 上车 → 夜路返程 → 安全区送达（×5，+66）→ 结算：**救援成功！66 s、hp 160/160（0 伤害）、连续救援最高 ×5、金币 +1398、经验 +595**，三星。
  18 张流程截图 `v9-p6-l16-00-start.png … 17-result.png`。
  - 调试中定位并修掉两个真实问题：① 截图导致窗口失焦 → `GameManager.onBlur → clearAllInputs()` 会松掉按住的动作键（脚本改为每 tick 重发按住，对应「手指一直按着」）；② 上面 P6-1 的两处动作优先级重排。
- **L15「连续救援」录像 ⚠️ 未完成**：脚本 `p6-l15.mjs` 前 5 段全部跑通（救滑雪者 B ×1 → 救滑雪者 A ×2 → 驶到轿车旁 → 下车到车尾按住挂缆 → 回车按住收缆把轿车从 (12,-40) 拖到车旁，张力 1.0），且截图 00–15 已产出；**最后「把轿车拖进安全区 + 送达 2 名滑雪者」的自动驾驶段没跑通**：夜间暴雪 + 被拖车在车头一侧时，脚本的倒车/前行动线反复把缆绳拉松、蹭车掉血（hp 160→144）卡住，几次重跑未能在本次会话内收敛。该录像留待下一轮补录（未覆盖产出，`v9-p6-l15.mp4` 不存在）。

## 2. 验证证据
- `npx tsc --noEmit` exit 0；`npm run test:p6` → **100 PASS / 0 FAIL**；`npx tsx tests/smoke.ts` → ALL TESTS PASSED；`npm run build` ok（P6-1/2 改完后的回归）。
- `docs/v9-p6-readiness.json`（10 条）+ 10 张截图。
- `docs/v9-p6-verify.json`（本阶段汇总）。
- 视频：`docs/videos/v9-p6-l16.mp4`；截图：`docs/screenshots/v9-p6-l16-*.png`（18 张）。

## 3. 偏差与遗留（直说）
1. **L15 完整过关录像没录出来**（原因见上）。P6 验收口径写的是「两条完整 E2E（人员救援、车辆拖拽）」，目前只有 L16 一条完整；车辆拖拽的真实输入过关录像在历史 P4 阶段已有 `v9-p4-tow.mp4`（L14 重拖）与 `v9-p5-level18.mp4`（L18），但 P6 这一版（含连击节奏）的 L15 录像缺失。
2. 连击节奏的具体数值（45 s 窗口、+11/级）是按手感自定的，方案里没写死。
3. 物资装卸从「车内瞬装」改成「下车按住搬运」是按「真实互动」的方向自定的玩法改动，卸货圈内允许车停在外圈边缘（`radius + 3.5` m）。
4. P6-4 的 stock 场景是「被门槛拦下」的证据，不是「初始配置硬闯通关失败」的完整实战录像。
5. 录像为桌面 Edge 模拟 390×844 手机视口全高画质，非真机。

## 4. 下一步
- 补录 L15（或选一条更顺的车辆拖拽关）带连击结算的完整过关录像，然后 P6 才算按验收口径闭环。