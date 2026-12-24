# P0 基线冻结（v9 起动前）

日期：2026-12-22　设备：本机 Windows / Edge（390×844@2x 移动视口）/ Vite dev server :3000

## 1. 测试与构建（全部通过）

| 项 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npx tsc --noEmit -p tsconfig.json` | 退出码 0，0 错误 |
| 冒烟测试 | `npm test` | ALL TESTS PASSED |
| 模型装配 | `npm run test:rigs` | ALL RIG CHECKS PASSED |
| 救援门槛 | `npm run test:rescue` | RESCUE CHECK PASSED（L18/L19/L20 初始配置均被拦截） |
| 地图校验 | `npm run test:map` | CLEAR |
| 生产构建 | `npm run build` | 成功（dist 1,063.95 kB / gzip 290.61 kB，657 ms） |

## 2. 模型现状（`npx tsx tests/model-stats.ts`，原始输出见 `docs/baseline-model-stats.txt`）

车辆（含全套装备挂载）：

| 车辆 | 等级 | mesh 数 | 三角面 | 顶点 | 材质数 |
|---|---|---|---|---|---|
| snowplow | lv1 | 203 | 29,982 | 68,778 | 32 |
| snowplow | lv5 | 222 | 34,670 | 80,361 | 38 |
| tow_truck | lv1 | 241 | 29,362 | 59,603 | 26 |
| tow_truck | lv5 | 256 | 32,850 | 67,586 | 29 |
| tracked_rover | lv1 | 113 | 28,226 | 76,238 | 26 |
| tracked_rover | lv5 | 132 | 32,914 | 87,821 | 32 |
| snowmobile | lv1 | 82 | 18,942 | 47,338 | 24 |
| snowmobile | lv5 | 97 | 22,430 | 55,321 | 27 |

其它资产：

| 资产 | mesh | 三角面 | 材质 |
|---|---|---|---|
| stranded sedan/suv/van | 20 | 4,296 | 9 |
| stranded truck | 20 | 4,584 | 10 |
| stranded person | 18 | 3,456 | 12 |
| rescue character | 21 | 3,478 | 9 |
| equip × 6（安装/待机） | 6~18 | 1,228~2,000 | 3~5 |

**要点**：每车 200+ 个独立 mesh、26~38 个材质 → 每帧仅主角车就贡献 100+ draw call；三角面 3 万/车本身不高，问题是**几何来源是基础图元拼装**且 draw call 过密。P1/P2 用 GLB 合并静态件后目标：mesh ≤ 25、材质 ≤ 6、三角面 ≤ 25k。

## 3. 运行时性能基线（`tests/perf-probe.mjs`，原始数据 `docs/baseline-perf.json`）

每关进入后驾驶采样 12 s（油门 0.62 + 正弦转向）：

| 关卡 / 章节 | fps 平均 | 帧时 p50 | 帧时 p95 | draw calls 平均/峰值 | 三角面 平均/峰值 |
|---|---|---|---|---|---|
| #1 Pine Valley | 56.7 | 17.7 ms | 18.2 ms | 315 / 315 | 76,158 / 76,158 |
| #5 Frozen Pass | 56.7 | 17.7 ms | 18.2 ms | 344 / 344 | 81,788 / 81,788 |
| #9 Deep Forest | 56.7 | 17.7 ms | 18.2 ms | 420 / 461 | 96,165 / 105,296 |
| #13 Blizzard Ridge | 56.7 | 17.6 ms | 18.3 ms | 419 / 460 | 96,156 / 105,294 |
| #17 Alpine Summit | 56.8 | 17.6 ms | 18.2 ms | 419 / 460 | 96,172 / 105,294 |

页面报错：0。视角为旧默认 `iso_high`。

**要点**：本机（桌面 Edge）帧率贴 60Hz 上限，但 **draw call 315~461 非常高**（移动端瓶颈就在这）；P1/P2 GLB 合并后对比此表，要求 calls 不高于基线、帧时 p95 不劣化。

## 4. 截图基线（`docs/screenshots/`）

- `v9-baseline-title.png` 标题页
- `v9-baseline-garage.png` 3D 车库（重型铲雪车，当前程序化模型外观）
- `v9-baseline-l1.png` / `l5` / `l9` / `l13` / `l17` 五章开局画面（可见五章天空/雾差异极小）

## 5. 本阶段发现（供后续阶段引用）

1. 相机三模式齐全（`iso_high` 默认、`iso_close` 追尾、`top_down` 俯视），P1 只保留追尾并改名 `chase`。
2. 车库转台只有自动慢转，没有旋转/缩放手势 —— P1 增加。
3. 五章开局天空/雾几乎一致 —— P5 环境档待做。
4. 旧 `save.settings.cameraMode` 默认值是 `iso_high`，P1 收敛相机时需迁移。