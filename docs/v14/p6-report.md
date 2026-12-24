# v14 P6 — 车辆表现升级（车灯体积光 / 车体积雪 / 雪雾粒子 / 动态车辙）验收报告

日期：2026-12-24　基线：v13 → P5 完成态

## 改动清单

| 项 | 文件 | 说明 |
| --- | --- | --- |
| 车灯地面光池 + 竖向光柱 | `src/game/VehicleModels.ts` | `makeBeamTexture()` 逐像素生成 128×256 加法混合贴图（车头处窄亮、向前 11 m 渐隐并横向高斯扩散）；`buildVehicleFx()` 悬挂 1 张 5.6×11 m 地面光池 + 每盏头灯 1 片淡光柱（3 个材质，`lightConeMats`）；夜间/暴风雪/白天三档透明度：光池 0.55 / 0.62 / 0.22，晴天白天 0.03（几乎不可见） |
| 车体积雪帽 | `VehicleModels.ts` | 由 `Box3(this.shell)` 计算车顶/机盖位置，低矮扁平雪帽（Icosahedron 压扁，厚度 0.026–0.035，略沉入车顶），snowplow 不加机盖雪；`snowAccum` 默认 0.42，行驶速度 >1.5 m/s 时按 `dt*0.02*min(1,|v|/8)` 累积至 1.0，驱动雪帽厚度 0.22→1.0 倍 |
| 天气联动 | `VehicleModels.ts` / `GameManager.ts` | 新增 `setVehicleFxEnv(isNight, isBlizzard)`；`applyWeather` 在 `setLightingMode` 后调用（`blizzard` / `night_blizzard` 判定暴风雪）；`getV14Debug().vehicleFx` 输出 `{snowAccum, snowCaps, snowCapVisible, beamOpacity, beamCones, night, blizzard}` |
| 雪雾/雪尘粒子去方块 | `src/game/SnowParticleSystem.ts` | `sprayMat`（0.58→0.92, opacity 0.88）与 `smokeMat`（0.95→1.25, opacity 0.36）接入 `makeSoftDotTexture` + `alphaTest`，不再呈方形点 |
| 动态车辙 | `RescueWorld.markTireTracks`（P5 已有） | P6 未改逻辑，仅实机确认夜间/暴风雪下仍可见 |

## 实机验收（无头 Edge，390×844@2x，High 档，dev server）

采样脚本：`tools/e2e/v14-p6-vehicle.mjs`（按键 W 实际驾驶，读取 `getV14Debug().vehicleFx` 前后值）

| 关卡 | 天气 | fps | calls | tris | 驾驶前 → 后 snowAccum | beamOpacity |
| --- | --- | --- | --- | --- | --- | --- |
| L1 ch1 | day_clear | 56.6 | 460 | 391k | 0.420 → 0.477 | 0.03 |
| L5 ch2 | flurries | 56.8 | 375 | 364k | 0.420 → 0.479 | 0.03 |
| L13 ch4 | night_clear | — | — | — | 0.420 → 0.481 | 0.55 |
| L15 ch4 | night_blizzard | — | — | — | 0.420 → 0.489 | 0.62 |
| L18 ch5 | blizzard（白天） | 56.6 | 353 | 364k | 0.420 → 0.482 | 0.22 |

- 性能：与 P5 同机位采样持平（56.6–56.8 fps，calls 353–460，tris 364–391k），无回退。
- 截图（`docs/v14/p6/`）：
  - `p6-drive-night-L13-ch4.png`：夜间晴天，车头前方柔和暖色光池（74 km/h 行驶中），车顶积雪帽。
  - `p6-drive-night-blizzard-L15.png`：夜间暴风雪，光池更亮（0.62），中近景雪粒+光线，74 km/h。
  - `p6-drive-day-pine-L1.png`：白天晴天光池几乎不可见（0.03），不生硬。
  - `p6-drive-night-ch5.png` 等为 P5 同脚本顺带产出的同机位图。
- 迭代记录：初版 `ConeGeometry` 锥体在追尾视角下呈硬边三角纸片、车顶雪帽半径过大成"飞碟"，已改为贴地光池+淡光柱、雪帽缩小并压扁沉入车顶，复拍确认。

## 测试

`docs/v14/p6-tests.txt`：tsc exit 0；vite build exit 0；16 套测试全部 exit 0（p6-features 100 PASS、v14-routes 16 PASS、v11-p3-layout 47 PASS）。

## 未包含 / 转入 P7

- 救援事件 / 关卡挑战 / 结算成功反馈的 UI 强化：`NarrativeDirector` 已有 `evaluateChallenges` / `ending(stars)`，本轮未改动 HUD 与结算界面，连同 P7（20 关实机回归、主题与多语言键、UI token 收口）一起处理。
- 4 个已建模环境资产（瞭望塔/木桥/电线杆/油桶）仍未布置。