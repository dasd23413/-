# v14 P4c — 补充接线（小云杉 / 枯树 / 灌木 / 路障 / 索道塔）

日期：2026-12-24（P4 第三段）

## 修改内容

- **`RescueWorld.ts`**：
  - 深林小云杉（12 棵）→ `env_tree_spruce_a` `__lod` 实例化（缩放 `sc×0.24`），无资产时回退原圆锥。
  - 深林新增/替换装饰：枯树 4 棵 → `env_tree_dead`；雪压灌木 6 丛 → `env_bush_snow`（按材质名重绑 `logDark / sapMat / sapSnow`）。
  - 路障障碍（`ob.kind === 'roadblock'`）→ 按长度并排 2–3 块 `env_barricade` GLB（缩放 1.15，交替 ±0.04 rad 倾斜），无资产回退原橙白条纹栏杆。
  - Ch5 索道塔 3 座 → `env_cable_tower` GLB（按 `h/10.94` 等比缩放，重绑 `steel/steelDark/snow`；索道挂点坐标保持不变）。

## 实机结果（`docs/v14/p4c-env-perf.json`）

| 关卡 | envInstances | fps | calls avg/max | tris avg/max |
| --- | --- | --- | --- | --- |
| ch1 L1 | 4 | 60 | 435/481 | 341,418/346,334 |
| ch2 L5 | 4 | 60 | 368/403 | 320,007/327,080 |
| ch3 L9 | 20 | 59.9 | 375/401 | 346,462/353,696 |
| ch4 L14 | 4 | 60 | 357/443 | 315,987/335,984 |
| ch5 L18 | 4 | 60 | 345/418 | 320,223/343,188 |

- 说明：首次采样 ch1–ch3 出现 18–23 fps，排查为本机遗留 7 个无头 Edge 调试实例（9334–9344 端口）占用 GPU；清理后重测全部回到 59.9–60 fps，与 P4b 持平。
- tsc / build exit 0；16 套测试全部 exit 0（`docs/v14/p4c-tests.txt`）。

## P4 仍剩余（资产已通过契约，运行时仍为旧几何）

- `env_wreck_sedan/suv/van/truck`（待援车 `createStrandedVehicleMesh`，需同步 hazardLights/body/wheels/snowBanks 引用）
- `env_lookout_tower`（瞭望塔）、`env_utility_pole`（电线杆）、`env_bridge_wood`（木桥）
- `env_crate` / `env_barrel`（物资箱/油桶）、`env_snow_mound_*`（雪墙障碍）