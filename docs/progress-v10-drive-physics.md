# v10 进度报告：驾驶体验与车辆物理整改（阶段 0–6）

> 需求来源：用户上传的《Snow Rescue — Driving Experience & Vehicle Physics.md》+ 本轮拍板：
> 翻车 = 直接清空车辆健康，然后可开下一把；不做中低端降级（全高画质）；按推荐方案推进不逐项确认。

## 0. 结论

- 阶段 0–6 全部落地，未推翻现有架构（十个主要界面、五章二十关、四车、装备、升级、存档、结算均保留）。
- `npx tsc --noEmit` 0 错；`npm run build` 成功；`npm run test:drive`（`tests/drive-metrics.ts --assert`）**36 PASS / 0 FAIL**；`tests/p6-features.ts` **100 PASS / 0 FAIL**；`tests/smoke.ts` **ALL TESTS PASSED**。
- 实机 E2E（P1–P5）已用无头 Edge + CDP 重录：`docs/v10-e2e-verify.json`、`docs/videos/v10-*.mp4`（6 条竖屏 780×1688）、`docs/screenshots/v10-*.png`（22 张）。
- 数值基线：`docs/drive-physics-baseline.json`（改动前）→ `docs/drive-physics-after.json`（改动后，最终参数）。

## 1. 阶段与改动

| 阶段 | 内容 | 主要文件 | 验证 |
| --- | --- | --- | --- |
| 0 基线冻结 | 建立无渲染桩世界 + 指标脚本，冻结改动前四车数值 | `tests/drive-metrics.ts`、`package.json`(`test:drive`)、`docs/drive-physics-baseline.json` | 基线 JSON 落盘 |
| 1 摇杆与转向 | 摇杆改「落指为支点的浮动相对摇杆」（死区 0.12、转向指数 1.7、油门/刹车 1.35）；输入低通（转向松手回正 λ18 / 输入 λ11，油门·刹车 λ16）；转向随速衰减、转向速率/回正速率/限幅、自行车模型横摆 + 抓地系数、低速原地转向（pivot）、侧向滑移 | `src/ui/PlayingHUD.tsx`、`src/game/GameManager.ts`、`src/game/RescueSimulation.ts`、`src/game/types.ts`、`src/game/vehicles.ts` | A1–A7 断言；E2E P1 |
| 2 重心/悬挂/侧倾/翻车 | 四轮采样地形 → `groundRoll/groundPitch`；横坡侧滑；无量纲载荷 `tip`（1.0 = 重心越过轮边）二阶弹簧（ω=rollOmega, ζ=rollZeta）；逐轮 `wheelTravel/wheelContact`；动态俯仰；`|tip| > flipLimit` → 翻车：`health=0`、`rollover=true`、失败原因「车辆翻覆，耐久清零」、结算主按钮「重新挑战」满血重开；`VehicleModels.updateVisuals` 优先消费 `simAttitude`（跳过旧 ±0.085 夹紧弹簧） | `src/game/RescueSimulation.ts`、`src/game/VehicleModels.ts`、`src/game/GameManager.ts` | C1–C5 断言；E2E P2（翻车→结算→重开） |
| 3 四车真实差异 | 四车 21 项 v10 物理参数（最大转向角、转向速率、轴距、轮距、重心高、制动、低扭、侧倾 ω/ζ/刚度、`flipLimit`、悬挂行程/刚度、枢轴率、油门响应）；**最终 `flipLimit`：雪铲车 0.84 / 拖车 0.80 / 履带 1.10 / 摩托 0.86** | `src/game/vehicles.ts`、`src/game/types.ts` | B1–B8 断言；E2E P3（同输入四车对比） |
| 4 升级 → 物理 | `computeLoadoutStats` 透传物理字段并按等级接线：`tires`→转向速率/回正/限幅/侧倾刚度/悬挂刚度；`antiSlip`→制动建压/侧倾阻尼/侧倾稳定辅助；`engine`→低扭/油门响应；原 `grip*`、`deepSnowPenalty`、`maxSpeed`、`accel`、`reverseSpeed` 公式保持不变（防回归） | `src/game/progression.ts` | D1–D7 断言；E2E P4（拖车 L1 vs L5） |
| 5 地形与反馈 | 深雪阻力/爬坡/冰面低抓地/25° 横坡侧翻/单侧颠簸；冰面侧滑与横坡侧倾直接体现在 `tip/roll/lateralSpeed`；HUD 摇杆/按钮反馈沿用 | `src/game/RescueSimulation.ts`、`src/game/progression.ts` | B3/B5/B12、C3、C4 断言；E2E P5（L4 冰湖） |
| 6 测试/回归/视频/归档 | 全量回归 + E2E 重录 + 本文档 + 桌面归档 | `docs/`、桌面 `2026 12 21/P7_驾驶与物理整改_v10/` | 见下 |

## 2. 关键数值（`docs/drive-physics-after.json`，最终参数）

### A 转向/操纵（雪铲车）
| 项 | 数值 |
| --- | --- |
| 轻触 15% 高速 15.5 m/s | 航向变化 0.109 rad，最大横摆 0.157 rad/s，最大侧倾 0.094 |
| 直线 8 s | 航向漂移 0、侧向漂移 0，行驶 80.8 m |
| 阶跃转向 | 稳态横摆 0.659 rad/s，t10 0.067 s，t63 0.367 s，松手回正到 12% 0.383 s，最大前轮角速率 1.297 rad/s |
| 低速 40% 油门 + 满舵 | 航向变化 1.941 rad（低速 pivot 生效） |
| 高速 20% 微调 | 最大横摆 0.17 rad/s，最大侧向加速度 2.63 |
| 倒车打舵 | 航向 −0.683 rad（与前进反向） |
| 15.5 m/s 满舵 | 最大横摆 0.471 rad/s（限幅生效），最大侧向滑移 0.74，最大侧倾 0.364，**翻车（耐久清零）** |

### B 四车（同输入）
| 车 | 极速 m/s | 0→8 m/s s | 8 m/s 制动距离指标 | 5 m/s 横摆 rad/s | 5 m/s 转弯半径 m | 极限满舵 tip / 翻车 | 深雪 6 s 末速 | 冰面最大侧滑 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 雪铲车 snowplow | 15.5 | 0.817 | 4.822 | 0.367 | 14.62 | 0.866 / 翻 | 12.71 | 2.576 |
| 拖车 tow_truck | 14.5 | 0.883 | 4.631 | 0.306 | 17.55 | 0.813 / 翻 | 12.20 | 2.345 |
| 履带车 tracked_rover | 13.8 | 0.733 | 4.340 | 0.440 | 12.22 | 0.580 / **不翻** | 13.40 | **1.83** |
| 雪地摩托 snowmobile | 22.5 | 0.567 | 4.499 | 0.615 | 8.72 | 0.894 / 翻 | 21.20 | 2.301 |

### C 翻车边界（防误伤正常驾驶）
| 场景 | 雪铲车 | 拖车 | 履带 | 摩托 |
| --- | --- | --- | --- | --- |
| 低速 6.5 m/s 满舵绕圈 3.5 s | 不翻（maxTip 0.614） | 不翻（0.539） | 不翻（0.487） | 不翻（0.672） |
| 正常 40% 转向 @8 m/s | 不翻（maxRoll 0.201） | 不翻（0.164） | 不翻（0.161） | 不翻（0.259） |
| 平地极限速度满舵 | 翻（roll 0.364） | 翻（0.341） | **不翻**（0.244） | 翻（0.375） |
| 25° 横坡转弯 | 翻（0.641） | 翻（0.614） | **不翻**（0.628） | 翻（0.667） |
| 单侧轮越障 | roll 0.117 不翻 | 0.102 | 0.111 | 0.198 |
| 20° 横坡直行 | 不翻（roll 0.364） | 不翻 | 不翻 | 不翻 |
| 翻车后结算 | `success:false, failReason:'destroyed', failDetail:'车辆翻覆，耐久清零', stars:0` | | | |
| 翻车后「重新挑战」 | `hp 78/78`、`moved 17.33 m`、`flipped:false`（满血可继续开） | | | |

### D 升级 → 物理（拖车）
| 配置 | 0→8 m/s s | 8 m/s 制动距离指标 | 冰面最大侧滑 | 深雪 6 s 末速 | 爬坡 6 s 末速 | 极限侧倾 |
| --- | --- | --- | --- | --- | --- | --- |
| stock（全 L1） | 0.90 | 4.631 | 2.345 | 12.20 | 14.5 | 0.341 |
| engine 5 | **0.55** | 4.631 | 2.419 | **17.57** | **20.88** | 0.345 |
| tires 5 | 0.90 | **4.193** | 2.346 | **14.08** | 14.5 | 0.337 |
| antiSlip 5 | 0.90 | **4.279** | **1.532** | 12.20 | 14.5 | **0.300** |
| maxed（全 L5） | **0.55** | **3.845** | 1.583 | **20.28** | **20.88** | 0.345 |

## 3. 实机 E2E（`docs/v10-e2e-verify.json`，无头 Edge + 真实 GPU 渲染）

| 阶段 | 录制/截图 | 关键实测 |
| --- | --- | --- |
| P1 摇杆 | `v10-p1-joystick-touch.mp4`（9.3 s / 509 帧）+ 4 张 | 摇杆 rect {cx 96, cy 744, w 168}；落指 0.54 s 静止（v=0，支点飘移 dx≈22 / dy≈10）；上拖 55% 油门 1.6 s→ v 6.85 m/s；转向拖拽 maxYr 0.306 / maxRoll 0.142 / wheelTravel 极差 0.096，未翻车；松手 16 ms 内 steer / yawRate 归零 |
| P2 翻车→结算→重开 | `v10-p2-rollover-to-fail.mp4`（5.4 s / 291 帧）+ 5 张 | 加速到 15.08 m/s（x −36.5）；满舵：maxRoll 0.172 / maxTip 0.411 / 悬挂行程极差 0.101 / 轮轴枢轴行程 −0.04~0.045 / pitch 0.069；**0.72 s 翻车**（roll −0.366，tip −0.871，hp 0）；结算「任务失败 / 车辆翻覆，耐久清零；未完成：护送受困人员 0/1人」；点「重新挑战」→ hp 150/150、起步开出 13.5 m 到 15.5 m/s 未翻 |
| P3 四车 | `v10-p3-tow-truck.mp4`（3.0 s）、`v10-p3-snowmobile.mp4`（2.7 s）+ 8 张 | 同输入：0→8 m/s 雪铲车 0.92 / 拖车 0.97 / 履带 0.81 / 摩托 0.64；6.5 m/s 满舵横摆 0.748 / 0.531 / 0.832 / 0.855、半径 8.7 / 12.2 / 7.8 / 7.6 m；6.5 m/s 侧倾 0.285 / 0.251 / 0.218 / 0.279；高速满舵 tip 0.755 / 0.775 / 0.559 / 0.752（实机手感见 §4.6） |
| P4 升级→物理 | `v10-p4-upgrade-physics.mp4`（4.0 s）+ 2 张 | 拖车 stock 0→8 m/s 0.99 s → L5 满配 0.63 s（−36%）；加速/制动俯仰 0.087 → 0.094 |
| P5 冰湖地形 | `v10-p5-ice-terrain.mp4`（7.0 s）+ 3 张 | L4「冰湖边缘」开到湖面（x 32.5, z 18.13, surf=ice, v 18.91 m/s）；冰面满舵：最大侧滑 2.2 m/s、最大横摆 0.348、最大侧倾 0.346，出现甩尾姿态 |

> 录屏环境说明：本轮 Windows 会话中 GUI 版 Edge 无法被自动化拉起（puppeteer 启动即退出），改用 `msedge --headless --remote-debugging-port=9333 --use-angle=d3d11 --enable-gpu` + `puppeteer.connect`，WebGL 走真实 AMD D3D11 硬件渲染；无头模式 CDP 截屏帧为 390×844，成片用 lanczos 放大到 780×1688（与 v9 视频同规格）。真机触屏仍以 CDP 触摸事件仿真，未接实体手机。

## 4. 调参踩坑（可复用经验）

1. **翻车阈值必须高于「抓地极限稳态侧倾 + 超调」**：用载荷 `tip`（1.0 = 重心越过轮边）替代角度后，抓地极限稳态 tip 与速度无关（铲雪车≈0.66、摩托≈0.665、拖车≈0.69、履带≈0.53，含超调峰值 0.84–0.9）。`flipLimit` 低于峰值 → 场地低速掉头就翻（初版 0.76 在 0.69–0.77 s 必翻）。最终 0.84 / 0.80 / 1.10 / 0.86：25° 横坡 `slopeTip` 与高速满舵 `speedTrip` 触发翻车，履带车两种都不翻；低速满舵（0.49–0.67）和 40% 转向不翻。
2. **E2E 存档注入**：游戏页面卸载时把内存存档写回 localStorage，「setItem 再 reload」会被旧页面默认档覆盖（表现为升级无效、选车无效）。改为 `page.evaluateOnNewDocument` 注册写入后再 reload（最后注册生效）。修好后 P4 才测出真实差异（修前 stock 0.91 / maxed 0.93，修后 0.99 / 0.63）。
3. **E2E 脚本 `clickByText` 漏传参数**：`page.evaluate((t)=>{...})` 没传 `text`，`t===undefined` 导致永远 false，表现为「找不到关卡选择按钮」；补上 `, text` 即修复。
4. **P3 录像必须「先测高速满舵、再 reload 测绕圈」**：把绕圈（会拐弯）放在加速前，之后直行加速会撞进路边房子，满舵测试停在墙角（topSpeed 读数 −0.1）。改为 A 段从出生点直线全油门到极速→满舵 1.9 s；B 段 reload 重开测 0→8 与 6.5 m/s 绕圈。
5. **P5 冰面 18.9 m/s 直接满舵会滑出湖面撞树导致任务失败**：改为在冰上先收油/轻刹到 ~10.5 m/s 再满舵，录像只剩冰面甩尾，不再出现失败结算。
6. **实机手感与单测的差异**：游戏内转向输入经 `GameManager` 低通（λ11，约 0.2 s 到位），满舵瞬态峰值比单测「阶跃给满」低 15–20%，且无头帧率波动会让同一动作的 tip 峰值在 0.75–0.99 间浮动；因此实机平地高速满舵翻车是「临界」事件，P2 的 15 m/s 满舵翻车（tip 0.871）拍到；稳定可复现的翻车路径是 25° 横坡高速行驶（单测 C3）。后续若要「高速满舵必翻」需在版本迭代里把 `flipLimit` 再下调 ~0.06 并补一条实机断言，本轮未做以免误伤场地掉头。
7. PowerShell 链式 `String.replace` 数值替换会连环命中（0.60→0.72→0.86）——改参数按行号。

## 5. 文件清单

- 改动：`src/game/types.ts`、`src/game/vehicles.ts`、`src/game/progression.ts`、`src/game/RescueSimulation.ts`、`src/game/VehicleModels.ts`、`src/game/GameManager.ts`、`src/ui/PlayingHUD.tsx`
- 新增：`tests/drive-metrics.ts`、`docs/drive-physics-baseline.json`、`docs/drive-physics-after.json`、`docs/v10-e2e-verify.json`、`docs/videos/v10-*.mp4`、`docs/screenshots/v10-*.png`、`docs/progress-v10-drive-physics.md`
- `package.json`：新增 `test:drive`