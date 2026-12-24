# v9 P2 进度记录 — 其余三辆车 GLB + 升级件 GLB + 贴花锚点 + 轮辋分档

日期：2026-12-22　范围：`docs/upgrade-plan-v9.md` P2（第 103–107 行）

## 交付内容

| 项 | 结果 |
| --- | --- |
| 车辆 GLB | `public/models/vehicles/{snowplow,tow_truck,tracked_rover,snowmobile}.glb` 四车全部走 Blender 模型；三台新车 GLB 优先、加载失败自动回退程序化 |
| 模型体量（Blender） | snowplow 17 meshes / 15,908 tris；tow_truck 27 / 17,000；tracked_rover 18 / 7,056；snowmobile 9 / 6,000 |
| 升级件 GLB | `public/models/upgrades/{winch,engine,sensor,blade_wings}.glb`：winch 7,888 tris（lv1..5）、engine 2,852（lv2..5）、sensor 2,744（lv2..5，镜头 `led` 发光材质）、blade_wings 5,104（lv2..5，逐级加宽翼板） |
| 涂装 | `applyPaint` 改用 GLB `decal_door_l / decal_door_r / decal_roof / decal_hood` 空节点定位，缺失回退旧坐标 |
| 轮辋分档 | 轮子节点新增 `rim_up`（lv3+ 合金轮辋，替换钢圈 `rim`）与 `chain`（防滑链装备）；按 `tires` / 装备切换 visible |
| 动画接线 | 三车轮胎/滚轮转向与滚动沿用 `updateVisuals`；履带车 `trackRollers` 12 个（4 sprocket + 8 roller）；雪地摩托转向轴驱动雪橇 |
| 材质/多实例陷阱 | Blender 重名对象导出后带 `001/002` 后缀，统一用 `childByPrefix` 兜底查找 |

## 本轮修掉的问题

1. **轮子重名**：`getObjectByName('chain')` 只命中第一个轮子 → `childByPrefix` 容错，snowplow 4/4、tow_truck rim_up 6/6 全部接上。
2. **升级件 GLB 坐标偏移**：`upgrade_parts.part()` 直接 join 后把 mesh 归零，导致 `blade_wings_lv5` 整体右偏 ~0.9m（雪地摩托车库 lv5 特写里多出一个"漂浮黄块"）。改为先把每个部件的位移+旋转烘进顶点再 join。
3. **共享几何被 dispose 释放**：`dispose()` 跳过 `userData.sharedGeo` 的 geometry/material 释放，避免车库切车后模型空掉。
4. **雪地摩托挂件位置**：jerry 罐/雪铲移到后隧道上方，`anchor_sensor` 移到车尾 (0, 0.72, −1.30)，测试阈值同步为 >0.6。

## 验证证据（2026-12-22 复跑）

- `npx tsc --noEmit` → 0 错误
- `npm test` → ALL TESTS PASSED
- `npm run test:rigs` → ALL RIG CHECKS PASSED（含 [v9 P2] 断言块：三车节点契约 / tris ≤ 25k / draw call 预算（snowplow ≤ 46、其余 ≤ 56）/ 滚轮接线 / blade+wings+beacon+winchDrum / 锚点 / lv2..5 升级件节点逐级不同 / `rim_up` 随 tires 切换 / 贴花锚点 / 四个升级件 GLB 各 level 节点齐全）
- `npm run test:rescue` → RESCUE CHECK PASSED；`npm run test:map` → PASS
- `npm run build` → ✓ built（约 1.14 MB）
- `docs/v9-p2-verify.json`：三车 L1 实机 56–57 fps、draw calls 398–433、tris 106k–128k、errors=[]
- `docs/v9-p2-model-stats.txt`：满装备整车 snowplow lv5 34.7k / tow_truck 32.9k / rover 32.9k / snowmobile 22.4k tris

## 截图与视频

- 车库 lv1 / lv5：`docs/screenshots/v9-p2-garage-{tow_truck,tracked_rover,snowmobile}-lv{1,5}.png`
- 实机 L1：`docs/screenshots/v9-p2-l1-{tow_truck,tracked_rover,snowmobile}.png`
- 车库特写：`docs/screenshots/v9-p2-beauty-{tow_truck,tracked_rover,snowmobile}-lv{1,5}.png`
- 视频：`docs/videos/v9-p2-changes-in-game.mp4`（56 s，竖屏 780×1688：车库转台依次展示拖车/履带车/雪地摩托 lv5 旋转 → 三车各自 L1 实机雪地行驶）