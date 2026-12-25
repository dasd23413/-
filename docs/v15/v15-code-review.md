# 《雪地救援》v15 代码审查报告（2026-12-24）

审查对象：`alpine-plow` 当前工作树（v15 P9 整改后，dist 为最新生产构建）
方法：静态扫描（体积/依赖/类型/资源引用/硬编码文案/监听与定时器/资源释放）+ 现有实测基线（`docs/v14/release/g1-prod-smoke.json`）+ `tsc --strict` 实测

---

## 一、总体结论

工程卫生在同类个人项目里属于中上：无 TODO/FIXME、无 console 残留、无 `@ts-ignore`、无 `innerHTML/eval/Function`、无外链 http 资源；Three.js 侧材质/几何/监听/定时器基本都有 dispose 路径；存档有 try/catch + 备份 key + 旧档迁移；17 套 tsx 测试全绿。

真正值得动手的只有三件事：**首屏被 24MB 资源阻塞**、**包里多了 4.5MB 离线高度图 + 10.6MB PNG 贴图**、**英文模式 HUD/车库漏译**。其余属于工程化打磨。

---

## 二、P0：影响线上体验

### 1. 启动阻塞：首帧前加载全部 24MB 资源，期间纯黑屏

- `src/main.tsx`：`Promise.allSettled([preloadModels(), preloadTerrainLibrary(), preloadSnowMaterialLibrary(), preloadEnvAssets()]).finally(render)`，四路全量加载完才 mount React。
- 加载范围：全部车型/装备/升级/角色 GLB、16 个地形 GLB、5 章雪贴图、全部 env 资产 = `public/` 24.22MB。
- 生产构建实测 `loadUntilTitleInteractiveMs = 4871ms`（本机 localhost），期间 `#root` 为空、`body` 深色 → 手机 4G/弱网下用户看到 8–15 秒黑屏且无进度提示，容易直接退出。
- 建议：
  - **止血（半天）**：`index.html` 的 `#root` 里放静态 loading 占位（Logo + 进度条），或 `main.tsx` 先渲染 `<BootScreen/>`，再异步加载。
  - **根治（1–2 天）**：拆成两级——标题页只等字体 + 标题所需 GLB（约 1MB）；章节资源（该章地形 GLB + 雪贴图 + env）在进入关卡或任务简报时加载。加载器已按 key/章节索引，改造面不大。

### 2. 包体：24.22MB 里有约 13MB 是"白带"的

| 项目 | 现状 | 说明 |
|---|---|---|
| `public/models/terrain/*_height.png` × 14 | **4.52MB** | 全仓仅 `tools/blender/terrain_gen.py` 引用，`src/` 0 引用。纯离线生成输入，却随 H5 包下发。应移到 `tools/blender/heightmaps/` |
| `public/models/terrain/tex/snow_c{1..5}_{albedo,normal,rough}.png` × 15 | **10.59MB** | 1024² PNG：normal 5×1.2–1.3MB、albedo 5×0.5MB、rough 5×0.39MB。`SnowMaterialLibrary.ts` 硬编码 `.png` 文件名。建议：normal/albedo 转 WebP（normal q90、albedo q85）、rough 降 512² JPEG/WebP；或整体降 512²。预估 10.59MB → 1.5–2.5MB |
| 其它 GLB（车辆/装备/角色/env/升级） | 4.41MB | 体积合理，不动 |

只做以上两项：24.22MB → 约 11–12MB（-52%），H5 包下载与 TapTap 包体预检都受益。

### 3. i18n 漏译：英文模式界面中英混排

`tests/v14-i18n.ts` 只校验关卡/章节数据的 `en` 字段和字典 key 对齐，不覆盖组件内硬编码中文。实际源码中含中文的非注释代码行：

| 文件 | 行数 | 典型例子 |
|---|---|---|
| `src/ui/PlayingHUD.tsx` | 25（**未 import i18n**） | 路面类型 `雪地/深雪/冰面/清理路面/越野`、`+N 金币`、`步行`、`复位车辆`、`暂停`、`缆长`、`剩余维修次数`、按钮 title |
| `src/ui/SettingsModal.tsx` | 23 | 部分选项/说明仍写死 |
| `src/ui/GarageModal.tsx` | 21 | `涂装/双腰线/分色块/人字纹/棋盘格/纯色`、属性名 `速度/抓地/绞盘/耐久` |
| `src/ui/MissionBriefingScreen.tsx` | 11 | 任务简报局部文案 |
| `src/ui/TitleScreen.tsx` / `VehicleShowcase.tsx` | 1 / 2 | 零星 |

建议：只把**玩家看得到的**先接进 `t()`（HUD 路面名、+金币、按钮、车库属性/涂装名），并在 `tests/v14-i18n.ts` 加一条静态检查：扫 `src/ui/*.tsx` 中字符串字面量里的 CJK，白名单豁免，避免以后再漏。

---

## 三、P1：低成本高回报的工程项

1. **`tsconfig.json` 开启 `"strict": true`**：已实测 `npx tsc --noEmit --strict` 退出码 0、0 报错——零成本，直接写进配置（顺手 `noUnusedLocals` 可先不加，会有既有报错）。
2. **清理模板残留与死依赖**：`express`、`dotenv`、`@google/genai`、`@types/express` 在 src/tools/tests 中 0 引用；`.env.example`、`metadata.json`（AI Studio / Gemini 描述）也是模板遗留，删除并把 `metadata.json` 里的项目名改对（现名仍是 "Alpine Plow: Cozy Snow Drift"）。
3. **版本号**：`package.json` 仍 `14.0.0`，`name` 仍是 `snow-rescue-simulator`，与 v15 不符，建议 `15.0.0`。
4. **测试入口不完整**：`tests/` 有 17 套，`package.json` 只挂了 11 条，缺 `v11-p5-feel`、`l14-physics`、`v14-routes`、`v14-assets`、`v14-terrain`、`v14-i18n`；且无统一 runner、无 CI。建议加 `scripts/verify.mjs`（`tsc --noEmit` + 顺序跑 17 套，任一失败即非 0）+ `npm run verify`。
5. **`as any` × 3**：`AssetLibrary/ModelLibrary/TerrainLibrary` 的 `(import.meta as any).env?.BASE_URL`，改用 `import.meta.env.BASE_URL`（vite 自带类型）即可，同时可删掉手写 env 兜底。
6. **`unlockAllLevels` 兜底方向反了**：`src/game/progression.ts:234` 与 `src/ui/MissionMapScreen.tsx:82` 都是 `save.settings?.unlockAllLevels !== false ? 20 : save.unlockedLevel`。当前 `SaveManager.normalize` 保证 settings 为对象且字段为布尔，所以线上不会触发；但一旦存档 shape 漂移，缺字段会变成"20 关全开"。改成 `=== true ? 20 : ...` 更安全。
7. **`clean` 脚本**：`rm -rf dist` 在 Windows cmd 下不工作，换 `node -e "fs.rmSync(...)"` 或 `rimraf`。
8. **构建 base 写死根路径**：`vite.config.ts` 未设 `base`，`dist/index.html` 是 `/assets/...`、`/fonts/...` 绝对路径。TapTap 当前托管在域名根目录所以没事；若以后换子路径托管会被打挂，可考虑 `base: './'`（注意 public 里资源 fetch 要统一走 `BASE_URL`，三处 `as any` 正好一起改）。

---

## 四、P2：可维护性与后续优化

- **大文件**：`RescueWorld.ts` 3258 行、`VehicleModels.ts` 2436 行、`RescueSimulation.ts` 2208 行。现在能跑能测，不建议为拆而拆；下次要改这几块之前，按"地形/道具/粒子"、"每车型一个 builder"、"仿真子系统"切开，配现有 17 套测试兜底。
- **主 JS 单包 1.31MB（未压缩）**：three.js 占大头，gzip 后可接受；用 `manualChunks` 把 `three` 单独拆出可提升二次访问缓存命中，收益中等。
- **自适应画质**：目前是 High（Bloom + Vignette + PCFSoft 阴影 2048）与低档二选一，建议按运行期 FPS 滑动降级（低于阈值先降 pixelRatio，再关 Bloom），对中低端安卓更稳。
- **过关截图 `canvas.toDataURL('image/jpeg')`**（`App.tsx` onMissionEnd）：移动端一次约 50–150ms 卡顿，只发生在结算瞬间，可接受；如要抠，可改 `readRenderTargetPixels` 或直接用章节背景图。
- **React 无 ErrorBoundary**：任意弹窗渲染异常会整页白屏，可加一个最外层边界显示"重新加载"。
- **`index.html` 未做内联 loading**：见 P0-1。

---

## 五、做得好的地方（不需要动）

- 资源释放：`RescueWorld.dispose`、章节切换 `chapterGroup` 材质/几何去重 dispose、`GameManager.dispose` 清理 keydown/keyup/blur 与 setTimeout、`PostFx.dispose`、`VehicleShowcase` 卸载释放均到位。
- 渲染：`setPixelRatio` 封顶、软件 GL 关抗锯齿与 Bloom、`EffectComposer` 仅 High 档启用并有回退 `renderer.render`。
- 存档：`try/catch` 包裹 localStorage、双 key 备份、旧 key 迁移、`normalize` 字段兜底。
- 测试：17 套 tsx 覆盖冒烟/物理/关卡/资源/地形/i18n，全部 exit 0；生产构建实测 `window.__snowRescueDebug === undefined`、新档 220 金币且 L2–L4 上锁（`docs/v15/p9/g0-prod-check.json`）。
- 安全：无 `eval/new Function/innerHTML/dangerouslySetInnerHTML`，无外链资源，无密钥硬编码。

---

## 六、建议执行顺序（如果只做一天）

1. 移走 `*_height.png`（4.52MB，改一行脚本路径） → 立刻减重 19%
2. 雪贴图转 WebP + 加载代码改扩展名 → 再减约 8MB
3. 首屏 loading 占位 / 先渲染再加载 → 消除黑屏
4. `"strict": true` + 死依赖清理 + `verify` 脚本 → 10 分钟级改动
5. HUD / 车库 可见文案接入 `t()`