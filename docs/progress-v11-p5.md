# v11 P5 — 驾驶手感与反馈（音频 / 相机 / 耐久分层 / 升级平衡）

日期：2026-12-23　状态：已完成并验证（连续音接入 + 路面分层 + 打滑尖音 + 受损变哑；速度 FOV + 建筑遮挡回拉 + 翻车震动；耐久 50%/25% 视觉听觉动力分层 + 碰撞火花；tires/antiSlip 升级曲线重调；`tests/v11-p5-feel.ts` 39 项、实机 E2E 16 项全过、回归 10 项全绿）

## 1. 对应需求（用户选中的 5 条优化建议）

| # | 问题 | P5 做法 |
| --- | --- | --- |
| 1 | 没有持续驾驶音（最多 demo 感） | `GameManager.tick` 每帧调用 `soundManager.updateContinuous`，喂入车型/速度比/油门/清雪/打滑/绞盘 + 新增 `surface/healthRatio/wheelSpin/bogDepth/onFoot`；`SoundManager` 增加 `SURFACE_PRESETS`（snow/deep_snow/ice/asphalt/offroad 五种滤波与电平）、`setupSkid()` 打滑尖音振荡器、`<25%` 引擎变哑（滤波 ×0.42、增益 ×0.65、音高 ×0.9） |
| 2 | 追尾相机不处理遮挡、无速度 FOV、翻车无反应 | 速度 FOV：46° → 最高 +9°（清雪时 +1.5°）；`computeCameraClearFraction()` 沿车→镜头 16 点采样，遇到建筑/大体积障碍按比例回拉并抬高镜头（只算 box 或 radius ≥1.8 的实体，路边细松树不拉，避免镜头抽动）；翻车瞬间 0.62、翻正成功 0.18 镜头震动 |
| 3 | 耐久下降没有过程反馈 | 耐久 <50%：引擎盖持续冒浅灰烟（`emitEngineSmoke` 概率发射、烟池 70 粒）；<25%：烟更浓密 + 引擎声变哑 + `damagePowerFactor = 0.85`（驱动/倒车动力 -15%）；碰撞 >2.2 m/s 阈值喷火花（`emitSparks` 池 70 粒，带重力弧线），静态障碍与路面障碍均接入；烟/火花均用径向渐变软贴图，不出现方块 |
| 4 | 四车差异没变成通关策略 | P3 已完成（`DESIGNATED_VEHICLE_LEVELS {10,16,18}` + `requiredVehicle` 硬门槛 + 卡面车辆图标），P5 只回归不重写 |
| 5 | tires / antiSlip 升级收益弱 | `progression.ts`：tires `gripSnow +0.04/级`（原 +0.03）、`deepSnowPenalty -0.06/级`（原 -0.045）、新增制动力共享 `+0.09/级`、`rollStiffness +5%/级`、`suspensionStiffness +5%/级`；antiSlip `gripIce +0.065/级`（原 0.055）、`rollZeta +6%/级`（原 3%）、`rollStabilityAssist 1/(1+0.16·Lv)`（原 0.11）、`brakePower +0.09/级`，`brakeBuild` 速率 `7+2.2·Lv`（原 1.5）；升级数值测算：tires5 制动力 +36%、雪地抓地 0.88→0.99、深雪惩罚 0.22→0.02、侧倾刚度 +20%；antiSlip5 冰面抓地 0.62→0.88、侧倾阻尼 +24%、稳定辅助系数 1.0→0.61 |

## 2. 改动文件

- `src/audio/SoundManager.ts`：`SURFACE_PRESETS`、`setupSkid/skidOsc/skidFilter/skidGain`、`updateContinuous` 新参数（surface/healthRatio/wheelSpin/bogDepth/onFoot）、受损 dull、`getContinuousDebug()` 诊断
- `src/game/GameManager.ts`：每帧 `soundManager.updateContinuous(...)` 接线；耐久 <50% 引擎盖冒烟；翻车/翻正镜头震动；速度 FOV；`computeCameraClearFraction` + `camBlockFrac` 平滑回拉；`startMission` 重置相机/FX 状态；`getP5Debug()` 诊断
- `src/game/RescueSimulation.ts`：`damagePowerFactor`（<25% → 0.85，乘进驱动与倒车）；`resolveStaticCollisions(world, particles)` 高速碰撞喷火花（盒体投影接触点 / 圆形沿法线）；路面障碍高速碰撞同样喷火花；`brakeBuild` 速率改为 `7 + antiSlipLevel*2.2`
- `src/game/SnowParticleSystem.ts`：新增损伤烟池（70）+ 火花池（70）、`emitEngineSmoke(x,y,z,intensity)`、`emitSparks(x,y,z,count,dirX,dirZ)`、`getEffectDebug()`；径向渐变 `makeSoftDotTexture` 软贴图；寿命结束自动归零并隐藏（不长期占 draw call）
- `src/game/progression.ts`：tires / antiSlip 升级曲线与 `brakePower` 公式（见上表）
- `tests/v11-p5-feel.ts`（新）：39 项验收（耐久分层 6 / 碰撞火花 3 / 粒子池 5 / 升级平衡 8 / 实车指标 3 / 接线契约 14）

## 3. 验证结果

### 3.1 单元/回归（`docs/v11-p5-regression.txt`）
- `tsc --noEmit` 0 错；`npm run build` ✓
- `tests/v11-p5-feel.ts`：39 PASS / 0 FAIL
  - 满血 factor=1；30% factor=1；20% factor=0.85，0.75 s 加速末速 7.03→5.98 m/s（85.0%）；8% 仍可蠕行
  - 高速撞静态障碍（9 m/s）：火花 14 粒 + 掉血；低速 1.6 m/s 接触 0 火花
  - 粒子池：发射 → 1 s 火花熄灭并隐藏、烟雾仍在 → ≥5 s 后烟雾隐藏
  - 实车制动 8 m/s 雪地：4.57 m → 轮胎 4.14 m（-9.6%）/ 防滑 4.18 m（-8.7%）
- `drive-metrics --assert` 39 PASS（D1–D7 全过，L14 翻车/翻正 28% 沿用：hp=22/78）
- `chapter-env` / `v11-p1-flows` / `v11-p2-narrative` / `v11-p3-layout` 47 / `p6-features` 100 / `rescue-check` / `map-check` / `smoke` / `anim-state` / `rigs` 全部 exit=0

### 3.2 实机 E2E（`docs/v11-p5-e2e.json`，Edge 无头 390×844 dsf2，真实 AudioContext running）
16 项检查全 true：

| 项 | 实测 |
| --- | --- |
| 连续音接入 | 3.5 s 内 `updateContinuous` 调用 +336 次；engineHz 48→154 随车速上升 |
| 速度 FOV | 46° → 55°（+9.0°），停车回落 46° |
| 路面音频分层 | deep_snow：lowpass 485 Hz；snow：bandpass 1050 Hz；ice：highpass 2132 Hz |
| 耐久 45% | 冒烟 10 次发射 / 10 粒活跃可见；dull=0、factor=1 |
| 耐久 18% | 冒烟 45 次发射 / 35 粒活跃；dull=0.42；factor=0.85；引擎滤波/增益变哑 |
| 碰撞火花 | 8.5 m/s 撞建筑：喷火花 18 粒、峰值 18 粒；耐久 140→105.9 |
| 相机遮挡 | 建筑在车后 2.6 m：blockFrac 1→0.25，镜头距车 5.0 m 并抬高俯视（无穿墙）；空旷行驶全程 blockFrac=1 |
| 翻车/翻正震动 | 0 → 0.228（翻覆）→ 0.117（翻正恢复） |
| 性能（P5 后驾驶 + 烟 + 火花对象常驻） | calls 254（预算 ≤420）、tris 97,640（预算 ≤125k） |

### 3.3 素材
- 截图 7 张（`docs/screenshots/v11-p5-*.png`）：drive-healthy、surface-deep-snow、damage-50、damage-critical、collision-sparks、camera-occlusion、camera-clear
- 竖屏视频 1 条（`docs/videos/v11-p5-feel.mp4`，390×844，80 帧 @9 fps ≈ 8.9 s）：健康驾驶 → 45% 冒烟 → 18% 浓烟/动力衰减 → 碰撞火花 → 建筑遮挡相机回拉

## 4. 未做 / 已知边界（如实记录）
- 音频为纯 Web Audio 程序化合成、无外部音频文件；无头环境 `--mute-audio` 只验证了 AudioContext running + 参数/滤波/频率实时切换，**主观听感（音量配比、音色是否刺耳）需真机扬声器验收**。
- 相机遮挡只针对 box 或 radius ≥1.8 的建筑/大体积障碍；细树、路灯不拉镜头（避免沿林道行驶时镜头抽动）。
- 耐久分段为 3 档（正常 / <50% 冒烟 / <25% 浓烟+哑音+0.85 动力），未做逐百分比线性渐变。
- 碰撞火花在 2.2 m/s 以上才喷；8.5 m/s 截图只抓到 1–2 粒在画面右侧，粒子峰值 18 粒（见 e2e json）。
- 升级平衡只改 tires/antiSlip 曲线（及它们的制动力共享项），未动 engine/blade/winch 与四车基础参数；L14 通关、20 关解锁只回归。
- P5 未新增 UI 文案、未改任何 P4 组件契约；i18n 遗留项（设置页部分标签、车库数据、关卡数据等）留 P6。