# v14 P4d — 待援车残骸 / 物资箱 / 雪堤 GLB 接线

日期：2026-12-24（P4 第四段，收尾）

## 修改内容

- **`VehicleModels.ts` `createStrandedVehicleMesh`**：`hasEnvAssets()` 时用 `env_wreck_<kind>` GLB 构建待援车（sedan/suv/van/truck；车漆重绑 bodyMat、轮胎 darkMat、玻璃 glassMat、镀铬 rimMat、积雪 snowMat、灯 amber/red 对应材质）；缩放 sedan/suv/van 0.92、truck 1.0；返回结构不变 `{group, hazardLights, body, wheels, snowBanks}`——4 个角灯 + 车顶 2 个爆闪灯共 6 个 `hazardLights` 按车身包围重新定位，`wheels=[]`（被拖时由救援物理驱动车身位移），无 GLB 时回退原程序化车体。
- **`RescueWorld.ts` 物资箱（cargo pickup）**：`env_crate` GLB（×1.8）替代原 BoxGeometry+色条；无资产回退。
- **`RescueWorld.ts` 路线雪堤（`snow_wall`）**：`env_snow_mound_a` GLB 实例化，绑定章节雪地材质 `layoutSnowMat`（albedo/rough 随章节同步）；无资产回退原雪堆实例化。

## 验证

- `npx tsc --noEmit` exit 0；`npx vite build` exit 0。
- 回归：smoke / rigs / rescue-check / chapter-env / p6-features / v11-p1-flows / v11-p2-narrative / v11-p3-layout(47 PASS) 全过。
- 实机五章（`docs/v14/p4d-env-perf.json`）：60 fps；calls 321–436；tris 353–401k。
- L18 待援车近景（`p4d/p4d-wreck-l18.png`，经 `window.__snowRescueDebug.cameraOverride` 定点拍摄）：truck GLB 15 个网格、6 个警示灯、橙色车漆/深色玻璃/车顶积雪/车头琥珀灯正常渲染。
- 待援车近景脚本：`tools/e2e/v14-p4d-closeup.mjs`。

## P4 尚未接入（场景中原本无对应程序化物体，或属后续阶段）

- `env_lookout_tower`、`env_bridge_wood`、`env_utility_pole`、`env_barrel`：已建模并通过 `tests/v14-assets.ts` 契约，等待 P6/P7 关卡场景布置时一并放置；当前未在运行时使用。
- 城镇街灯、喷泉、摊位、旗杆等小体量道具仍为程序化几何，属 P7 UI/美术收口范围。