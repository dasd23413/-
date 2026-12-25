# v15 P11 报告 — 第二轮代码审查整改（按章懒加载 / 数据层双语 / 工程小项 / 回归验证）

- 日期：2026-12-25
- 项目：`C:\Users\14369\Doubao\chats\2026-12-21\new-chat-1\alpine-plow`（v15.0.0）
- 来源：`docs/v15/v15-code-review-r2.md`（第二轮审查，P0=0）→ 用户「都做」
- 结论：**P11-1 ~ P11-4 全部落地并实测**。首包请求 **78 → 55 个 / 11.73MB → 6.37MB（-45.7%）**；英文模式全流程 **0 处非豁免中文**；`npm run verify` **20/20 PASS**；E2E **12/12**、20 关逐关进入 **5/5** 全过，0 报错 0 失败请求。

---

## 1. P11-1 按章节懒加载（首包减半 + 进关加载层）

### 做法

| 文件 | 改动 |
| --- | --- |
| `src/game/TerrainLibrary.ts` | `preloadTerrainLibrary(opts)` 支持 `{ skelIds?, ridges? }` 幂等过滤，只拉需要的骨架与山脊 |
| `src/game/SnowMaterialLibrary.ts` | `preloadSnowMaterialLibrary(chapters)` 按章拉雪地贴图 `snow_c{n}_*` |
| `src/game/ChapterAssets.ts`（新） | `BOOT_CHAPTER_ID = 1`、`terrainIdsForChapter(id)`（第 1 章 = pine_wide / pine_village / pine_slope）、`isChapterAssetsReady`、`preloadBootChapterAssets`、`ensureChapterAssets`（并发去重 pending Map） |
| `src/main.tsx` | 启动只等待 `preloadModels` + `preloadBootChapterAssets` + `preloadEnvAssets`（`allSettled`），不再全量加载 5 章 |
| `src/App.tsx` | `enterLevel` / `startLevelDirect`：章节已就绪 → 直接开局；未就绪 → 全屏 `.sr-chapter-loading` 覆盖层（`sr-chapter-spinner` + `loading.chapter` 文案 + 百分比），订阅 `BootProgress` 显示真实字节进度，`ensureChapterAssets` 完成后 `finally` 进入 |
| `src/i18n/index.ts` | 新增 `loading.chapter`（zh `正在装载第 {n} 章场景…` / en `Loading chapter {n} scene…`） |

### 实测（生产构建 `vite preview` 4173 + 无头 Edge GPU，390×844 DPR2，脚本 `tools/e2e/v15-p11-e2e.mjs`）

| 场景 | P10 基线 | P11 实测 | 变化 |
| --- | --- | --- | --- |
| 启动请求数 | 78 | **55** | -23（-29.5%） |
| 启动传输量 | 11.73MB | **6.37MB**（解码 7.34MB） | **-5.36MB（-45.7%）** |
| 启动地形 GLB | 全部 5 章 | 5 个：`pine_wide / pine_village / pine_slope / ridge_mid / ridge_far` | 第 2–5 章地形 0 加载 |
| 启动雪地贴图 | c1–c5 共 15 张 | 仅 `snow_c1_*` 3 张 | 第 2–5 章贴图 0 加载 |
| 启动分类 | — | js×4、css×1、terrain×5、snowTex×3、env×23、vehicles×4、upgrades×4、equipment×7、characters×2、other×2 | — |

- **进入第 2 章（L5，限速 350KB/s）**：覆盖层 `正在装载第 2 章场景…` 从 0% 平滑推进（0→1→2→…→70% 后进关），**5.05s** 进入可玩状态，1.39s 时（10%）截图；新增资源 **6 个 1.42MB**：`pass_cliff.glb / pass_valley.glb / pass_lake.glb` + `snow_c2_{albedo,normal,rough}.webp`，其余全部复用启动缓存（进入后资源条目 61 = 55 + 6，无重复加载）。
- **20 关逐关进入（`tools/e2e/v15-p11-sweep.mjs`，单会话 zh）**：20/20 全部进入可玩（HUD `#n` + 手刹可见），**0 pageerror / 0 console error / 0 请求失败 / 0 HTTP≥400**；第 1 章 4 关无加载层（启动已预载），第 2–5 章首关（L5/L9/L13/L17）各出现一次章节加载层，同章后续关不再出现。
- 截图：`p11-01-title-boot-zh.png`、`p11-02-levels-ch2-zh.png`、`p11-03-ch2-loading-zh.png`（加载层）、`p11-04-ch2-playing-zh.png`、`p11-05-sweep-L9-briefing.png`、`p11-sweep-L9/L13/L20.png`。

> 偏差说明：启动传输 6.37MB，比审查验收线 ≤6MB 高 0.37MB（主要是 `snow_c1_normal.webp` 393KB 无损法线 + 4 辆车 1.75MB）。如需再压，可对 GLB 开 meshopt（本次按 P2-1 只出了服务端压缩配置，未改资源管线）。

## 2. P11-2 数据层双语（英文模式清零中文）

| 层 | 改动 |
| --- | --- |
| `src/i18n/gameText.ts`（新） | `EN_TEXT` 精确词典 + `PATTERNS` 动态模板 + `tr(s)`：非 `en` 原样返回；捕获组递归翻译；`fill` 模板。本轮补 `卸下物资 → Unload supplies` |
| `src/game/types.ts` | 可选英文字段：`PaintOption.enName?`、`EquipmentDefinition.enRole?/enEffectText?`、`BaseUpgradeDefinition.enName?/enRole?/enEffectText?(lv)`、`VehicleDefinition.enRole?/enDescription?` |
| `src/game/vehicles.ts` | 8 个涂装 `enName`（Rescue Orange … Police Checker）、4 辆车 `enRole/enDescription`、`UPGRADE_META` `enName/enDesc`、6 件装备 `enRole/enEffectText`、3 项基地 `enName/enRole/enEffectText` |
| `src/game/RescueSimulation.ts` | `buildHudSnapshot` 翻 objectives.label/unit、contextAction.label/subLabel、statusBanner、activeTargetLabel；`finish()` 的 pending/failDetail/failAdvice 走 `tr`（判定逻辑零改动） |
| `src/game/progression.ts` | `evaluateReadiness` / `getFailureAdvice` 按 `getLocale()==='en'` 返回英文 |
| UI 6 文件 | `GarageModal`（标题/车辆/升级/装备/涂装/基地 5 个 tab 全英文）、`TitleScreen`（rank.title → `tr`）、`MissionMapScreen`（章节 enName/enDescription）、`MissionBriefingScreen`（推荐车辆 enName）、`ResultModal`（新解锁车辆 enName）、`LevelSelectScreen`（章节 tab enName） |
| 启动层 | `index.html` 的 boot stage/tip 加 `data-en`，内联脚本读 `localStorage.snow_rescue_locale==='en'` 设 `window.__SR_BOOT_EN__` 并替换；`src/main.tsx` 100% 阶段切 `Entering rescue base…` |
| `tests/v14-i18n.ts` | 扩展到数据层：20 关 103 条文案抽样全覆盖、动态模板、清雪区 `清理 <label>`、车辆/涂装/升级/装备/基地 en 字段 ASCII、7 个称号、EN_TEXT 值无中文、en 翻译 / zh 恒等 → **510 PASS / 0 FAIL** |

### 英文模式实测（e2e-report.json，经设置页点 English 切换，之后 reload 走存档语言）

| 界面 | 中文残留 | 截图 |
| --- | --- | --- |
| 启动加载层（reload 限速截取） | 0（`Preparing rescue gear…` / `Entering rescue base…` + EN tip） | `p11-en-00-boot-overlay.png` |
| 设置 | 仅 `中文`（语言选项自称，设计豁免） | `p11-en-01-settings.png` |
| 标题 | 仅 `雪地救援模拟器`（SVG 品牌字标，下方英文副标 `SNOW RESCUE SIMULATOR`，设计豁免） | `p11-en-02-title.png` |
| 关卡选择（第 5 章 / 第 2 章 tab） | 0 | `p11-en-03/04-stages*.png` |
| 救援地图 | 0 | `p11-en-05-map.png` |
| 车库 5 tab（Vehicles / Upgrades / Equipment / Paint / Base） | 0 | `p11-en-06-garage-*.png` |
| 任务简报 | 0 | `p11-en-07-briefing.png` |
| 游戏内 HUD（含 `title` / `aria-label` 属性） | 0（如 `Clear road obstacles 0/1`、`Escort survivors 0/1`、`Mountain Hard Snow ...`、`Handbrake`、`Exit`、`Power plow / Push snow ahead`） | `p11-en-08-play-L17.png` |

> 豁免项仅 2 个：语言选项名 `中文` 与标题品牌字标 `雪地救援模拟器`（源码里标 `i18n-exempt`，与 P10 口径一致）。其余所有可见文本、`title`、`aria-label` 均为 0 中文。

## 3. P11-3 工程小项

| 项 | 结果 |
| --- | --- |
| 结算截图 `toDataURL` → `toBlob` | `App.tsx` 新增 `resultBgRef` / `replaceResultBg`，`gm.onMissionEnd` 改 async，`canvas.toBlob('image/jpeg', 0.72)` + `URL.createObjectURL`，替换/清空/卸载时 `revokeObjectURL` |
| `any` 清零 | 7 处全清：`AssetLibrary.ts`、`RescueWorld.ts`、`TerrainLibrary.ts` 改 `instanceof THREE.Mesh` / `Promise<GLTF>` 类型守卫；ESLint 规则 `no-restricted-syntax TSAnyKeyword` 锁定（0 error） |
| HUD 重渲染 | `PlayingHUD` 包 `memo`；`App.tsx` 回调 `useCallback` / 派生值 `useMemo`；`GameManager` HUD 推送 65ms → 100ms（10Hz） |
| ESLint | `eslint.config.js`：`@babel/eslint-parser` + preset-typescript/preset-react + `eslint-plugin-react-hooks`；`no-restricted-syntax(TSAnyKeyword)`/`no-var` error、`prefer-const`/`eqeqeq`/`no-console` warn、`rules-of-hooks` error、`exhaustive-deps` warn。基线 **0 error / 1 warning**（`VehicleShowcase.tsx:273`）；`npm run lint` 真实接入，并入 `verify` |
| 单测 | `tests/v15-p11-engineering.ts`（新）：BootProgress 权重/单调/节流/100% 必发/unsub/reset + SaveManager 默认存档/update 清洗夹紧/装备槽去重/持久化与备份/重置/称号阈值 → **37 PASS / 0 FAIL**，并入 `verify` |
| CI | `.github/workflows/verify.yml`：node 22、`npm ci --legacy-peer-deps`、`npm run verify` + `npm run build` |
| 本地 git | `git init -b main`，`.gitignore` 增 `docs/screenshots/ docs/videos/ docs/v14/ docs/v11-p0-baseline/ .taptap/ *.blend1`，首个提交 `15b2ed7`（290 files），无远程（未推送） |
| 压缩报告 | `tools/compression-report.mjs` + `docs/v15/p11/compression.json` + `docs/v15/p11-compression.md`：dist 12.74MB（81 files）→ gzip 6.62MB（-48.0%）/ brotli 5.17MB（-59.4%）；GLB 9.02MB → gzip 3.89（-56.8%）/ br 2.50（-72.3%）；webp/woff2 无收益；附 Nginx/Caddy/Cloudflare/Vercel 配置 |

## 4. P11-4 回归验证

| 项 | 结果 |
| --- | --- |
| `npm run verify` | **20/20 PASS**（tsc 0 错、eslint 0 error、smoke/anim/map/rigs/rescue/env/p6/drive/v11×4/l14/v14-routes/v14-terrain/v14-assets/v14-i18n 510 PASS/v15-p11-engineering 37 PASS），23.4s，日志 `docs/v15/p11/tests.txt` |
| `npm run build` | 成功，dist **12.74MB / 81 files**（glb 9.02MB/56、webp 2.26MB/15、js 1.34MB/4、woff2 0.09MB/4、css 0.03MB、html 0.01MB） |
| E2E `e2e-report.json` | **12/12 PASS**：A1–A3 启动只拉第 1 章地形/贴图（55 请求 / 6.37MB）；B1–B5 进第 2 章出现加载层并只增量拉 `pass_*` + `snow_c2`；C1–C2 英文启动层 + 全界面零中文（除 2 项豁免）；D1–D2 0 报错 / 0 失败请求 |
| 20 关 sweep `sweep-report.json` | **5/5 PASS**：all 20 levels playable、ch2–5 首进各出加载层、ch1 不出、0 报错、0 失败请求 |
| 截图 | 21 张（zh 6 + en 12 + sweep 3），全部在 `docs/v15/p11/` |

### 复现方式

```powershell
cd C:\Users\14369\Doubao\chats\2026-12-21\new-chat-1\alpine-plow
npm run verify
npm run build
node node_modules/vite/bin/vite.js preview --port 4173 --host 127.0.0.1
# 另一个终端：无头 Edge（GPU）
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless=new --remote-debugging-port=9361 `
  --user-data-dir="$env:TEMP\sr-e2e\edge-profile-p11" --use-angle=d3d11 --enable-gpu --window-size=390,844
# E2E 需要 puppeteer-core（当前放在 %TEMP%\sr-e2e\node_modules）
$env:SR_ROOT=(Get-Location).Path; $env:CDP_PORT='9361'
node tools/e2e/v15-p11-e2e.mjs
node tools/e2e/v15-p11-sweep.mjs
```

## 5. 未做 / 未验证（如实列出）

1. **结算 `toBlob` 截图路径仅通过 tsc/build/静态审查**：E2E 未让任务真正结算，`replaceResultBg` 运行期未截到画面；需一次真实通关或注入结算确认。
2. **20 关只做了"逐关进入并成为可玩"**，未做 20 关完整通关；结算/评级/挑战文案在英文下除 `ResultModal` 已接 `enName` 外未逐屏实测。
3. **启动传输 6.37MB 略高于 6MB 验收线**（见 P11-1 偏差说明）；GLB meshopt/Draco 未做（审查列为 P2 可选）。
4. **P2-4 大文件拆分未做**（审查建议"随动不单拆"）；**自适应画质自动降档 / PWA manifest** 为可选未做。
5. **真机移动端未测**（无头 Edge 390×844 DPR2 GPU 模拟）；TapTap H5 包未上传替换（按用户此前指示暂缓）。
6. git 仅本地 `main`，未配置远程/未推送。