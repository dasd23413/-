# v14 P5 — 天空穹顶 / 大气 / 三层雪粒 / 极光 / 后处理

日期：2026-12-24

## 修改内容

- **新增 `src/game/SkyDome.ts`**：程序化天空穹顶（半径 280 球体、`BackSide`、`depthTest/depthWrite` 关闭、`renderOrder=-1000`、每帧跟随相机）。
  - 章节渐变：天顶色（夜晚压暗 42% 并提蓝；白天向 `#2a66b8` 混合 42%）→ 地平线色（雾色混合），地平线以下下沉避免硬接缝。
  - 太阳/月亮：圆盘 + 紧光晕 + 宽前向散射，方向由章节 `sunAzimuth/sunElevation` 计算，夜晚取 `nightSunColor`，暴风雪中压到 12%。
  - 星场：300 格方向哈希、阈值 0.9965、`smoothstep(0.99988, 0.999985)` 亚像素圆点 + 每星独立闪烁，夜晚且非暴风雪可见。
  - 极光：双层帘幕（主带 `0.22±0.09`、副带 `0.40±0.06`）+ 74/110 频竖向射线纹 + 绿 `(0.18,1.0,0.56)`↔紫 `(0.56,0.36,1.0)` 渐变 + 慢速扫动；强度按章节 `{ch1:0.12, ch2:0.22, ch3:0.28, ch4:0.42, ch5:1.0}`，白天 ×0.55。
  - 暴风雪白化：向地平线色混合 86%，压平天空与极光。
- **新增 `src/game/PostFx.ts`**：`EffectComposer → RenderPass → UnrealBloomPass(0.34 / 0.55 / 0.84) → 暗角 ShaderPass(0.3) → OutputPass`；仅 High 档且非软件 GL 启用（`applyQuality` 切换）；启用时 `renderer.info.autoReset=false` 并在渲染前 `info.reset()`，draw call 统计仍为整帧口径；`setSize` 同步 DPR；`dispose` 关闭并恢复 autoReset。
- **`GameManager.ts`**：新增 `sky`、`postFx` 字段；构造时创建并加入场景；`applyWeather` 调 `sky.applyEnv(env, chapter, weather)`；`tick` 中 `sky.update(dt, cam)`，渲染改走 `postFx.render()`；`handleResize` 同步后处理尺寸；`dispose` 释放；新增 `getV14Debug()`（sky/postFx/snowLayers/skyColor/fogDensity）。
- **`SnowParticleSystem.ts`**：新增远层雪粒（420 颗、半径 95 m、y 0–42、慢速下落 −1.0~−2.3、风耦合 0.6、尺寸 0.34–0.56），与中层 700、近层 190 组成三层；全部环境雪粒纹理加 `alphaTest` 修掉夜间小方块感；新增 `getLayerDebug()`。

## 实机结果（`docs/v14/p5-sky-perf.json`）

| 关卡 | postFx | fps | calls avg/max | tris avg/max | sky（night/aurora/blizzard） |
| --- | --- | --- | --- | --- | --- |
| ch1 L1 | on | 60 | 453/498 | 390,670/395,589 | 0 / 0.066 / 0 |
| ch2 L5 | on | 60 | 367/401 | 363,460/370,545 | 0 / 0.121 / 0 |
| ch3 L9 | on | 59.9 | 393/419 | 395,680/402,951 | 0 / 0.154 / 0 |
| ch4 L14 | on | 60 | 338/402 | 354,441/367,079 | 0 / 0.231 / 1 |
| ch5 L18 | on | 60 | 347/420 | 363,565/386,617 | 0 / 0.55 / 1 |

- 额外调色板检查（L13 任务内 `applyWeather`）：`night_clear` ch4 → night=1、aurora=0.42；`night_clear` ch5 → night=1、aurora=1.0、zenith `#110f5d`；三层雪粒 `420 / 700 / 190`；`postFx=true`。
- 截图证据（`docs/v14/p5/`）：
  - 五章实机：`p5-ch1..ch5-*.png`
  - 极光（Ch5 夜间调色板、L13 实机仰拍）：`p5-sky-aurora-ch5-palette.png`
  - 晴夜星空 + 极光（Ch4 L13 原生天气）：`p5-sky-night-ch4-L13.png`
  - 暮色（Ch5 day_clear）：`p5-sky-dusk-ch5.png`
  - 暴风雪白化（Ch4）：`p5-sky-blizzard-ch4.png`、`p5-sky-blizzard-ch5-L18.png`
- 已知限制：标题界面相机始终俯视城镇，看不到天空；极光/星空展示需在关卡内（L13）通过 `cameraOverride` 仰拍。极光为风格化帘幕条纹，不是真实物理模拟。

## 测试

- `npx tsc --noEmit` exit 0；`npx vite build` exit 0。
- 16 套测试全部 exit 0（`docs/v14/p5-tests.txt`）。
- 新增/更新 E2E 脚本：`tools/e2e/v14-p5-sky.mjs`（五章性能 + 天空参数）、`tools/e2e/v14-p5-skyshot.mjs`（关卡内仰拍）、`tools/e2e/v14-p5-skyview.mjs`（标题页仰拍，受标题相机限制仅作调试用；资产名 `docs/v14/p5`）。