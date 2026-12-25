# v15 P10 报告 — 代码审查整改 + 启动进度条 + 包体瘦身 + 工程卫生

- 日期：2026-12-24
- 项目：`C:\Users\14369\Doubao\chats\2026-12-21\new-chat-1\alpine-plow`（v15.0.0）
- 来源：`docs/v15/v15-code-review.md` 审查结论 → 用户要求「加载时加进度条，其余按建议全部修改」
- 结论：**P10-1 ~ P10-4 全部落地并实测**；`npm run verify` 18/18 PASS；`npm run build` 成功；生产预览 E2E 0 报错、0 失败请求，包体 **25.6MB → 12.71MB（-50.4%）**，首屏不再长时间黑屏。

---

## 1. 启动加载进度条（P10-1）

| 项 | 做法 |
| --- | --- |
| 静态壳 | `index.html` 内联 `#boot` 层：雪花徽章 + 「雪地救援 / SNOW RESCUE」+ 渐变进度条（带扫光动画）+ 阶段文案 + 百分比 + 提示语；纯内联 CSS，JS 未就绪即可见 |
| 进度模型 | 新增 `src/game/BootProgress.ts`：`registerBootTask / setBootTaskProgress / finishBootTask / subscribeBootProgress / resetBootProgress`；task 权重取近似 MB，60ms 节流、完成必发，失败也会 `finish` 不卡 100% |
| 真实上报 | `ModelLibrary` / `TerrainLibrary` 改为流式 `fetch` 读 `Content-Length` 按字节上报（×0.9，结束补 1）；`SnowMaterialLibrary` 用 `TextureLoader onProgress`；`AssetLibrary` 用 `GLTFLoader loadAsync onProgress`；四个预加载器开头同步注册全部任务，保证分母完整 |
| 收敛 | `src/main.tsx` 订阅驱动 `#boot-fill/#boot-pct/#boot-stage`；100% 时 stage 切「正在进入救援基地…」；`2×rAF + 120ms` 淡出、520ms 后移除，另有 1500ms 兜底移除 |
| 超时提示 | 20s 未完成显示弱网/刷新提示（纯静态脚本，不依赖主包） |
| 错误兜底 | 新增 `src/ui/ErrorBoundary.tsx`，`<ErrorBoundary><App/></ErrorBoundary>`，文案走 `error.*` i18n |

### 实测（生产构建 `vite preview` 4173 + 无头 Edge GPU，390×844 DPR2）

| 场景 | 数据 |
| --- | --- |
| 限速 1MB/s、RTT 70ms | 导航→DOMContentLoaded 758ms；进度条 763ms 出现（0%）→ 125ms 级平滑推进 → 45%(6353ms) → … → 标题可交互 **14107ms**；期间 4 张截图 `p10-boot-early/mid/late/almost.png`，进度条层消失后 `#boot` 已被移除 |
| 不限速 | 标题可用 **1812ms**（DOMContentLoaded 206ms、load 445ms） |
| 资源 | 78 个请求：js×4、css×1、glb×56、**webp×15、png×0**、woff2×2；总传输 11.73MB |
| 稳定性 | pageerror 0 / 请求失败 0 / 坏贴图 0 |

> 说明：P9 基线冒烟的首屏 4.87s 口径含 2.5s 固定等待，不能与本次 1.81s 直接对比；本次只证明进度条功能正常、无回退。

## 2. 包体瘦身（P10-2）

| 项 | 改前 | 改后 |
| --- | --- | --- |
| `dist` 总大小 / 文件数 | 25.6MB / 92 | **12.71MB / 81** |
| 高度图 14 张 PNG（4.52MB） | 在 `public/models/terrain/`，被整包带上线（运行时未加载） | 移出到 `tools/blender/heightmaps/`，`terrain_gen.py` 输出路径同步；dist 内 0 张 |
| 雪地贴图 15 张 PNG（10.59MB） | `public/models/terrain/tex/*.png` | 源图移入 `tools/blender/snow_tex_src/`；新增 `tools/snow_tex_to_webp.mjs`（ffmpeg：normal 无损、albedo/rough quality 92）产出 15 张 WebP 共 **2.26MB（-79%）**；`SnowMaterialLibrary.ts` 改读 `.webp` 并接进度 |
| JS 拆分 | 单包 | `manualChunks`：three 689KB / react-vendor 225KB / index 433KB / css 28KB |

## 3. 工程配置与卫生（P10-3）

- `tsconfig.json` 开 `"strict": true`（实测 0 错）；`(import.meta as any).env?.BASE_URL` → `import.meta.env?.BASE_URL`（保留 `?.` 兼容 tsx 无头测试）
- `package.json`：version → 15.0.0；`clean` 改 `node -e fs.rmSync` 跨平台；补齐 `test:v11-p5 / test:l14 / test:v14-routes / test:v14-assets / test:v14-terrain / test:v14-i18n`；新增 `verify`；移除死依赖 express、dotenv、@google/genai、@types/express（lock 已重算）
- 新增 `tools/verify.mjs`：`tsc --noEmit` + 17 套测试（drive-metrics 带 `--assert`），共 18 步，全过才 exit 0
- 删除 `.env.example`；`metadata.json` 改 Snow Rescue Simulator 并去掉 Gemini capability
- `vite.config.ts` 加 `build.rollupOptions.output.manualChunks`
- 兜底开关反向修正：`getEffectiveUnlockedLevel` 与 `MissionMapScreen` 由 `unlockAllLevels !== false` 改为 `=== true`（默认值未定义时不再解锁全 20 关）
- 新存档/生产构建仍保持 P8 自查结果：无 TEST 区、无调试句柄、默认 L1 起步

## 4. i18n 漏译修复（P10-4）

- `src/i18n/index.ts` zh/en 各新增约 75 个 key：`surface.* / hud.* / garage.* / settings.* / levels.nodeAria / error.*`
- 接入界面：`PlayingHUD`（道具名、步骤/连击、复位、暂停、金币浮动、缆长、步行、车损、维修次数、摇杆 aria、手刹、上下车、断开绞盘、工具、按住操作、靠近目标后可用）、`GarageModal`（涂装、属性条、槽位/状态/拥有、出勤中、升级、价格、卸下/安装、款式/免费/使用中）、`SettingsModal`（全部；DEV-only TEST 块与语言选项名标 `i18n-exempt`）、`VehicleShowcase`、`LevelSelectScreen` 节点 aria、`TitleScreen` SVG 字标、`ErrorBoundary`
- 翻覆判定解耦：`ResultModal` 不再用 `(failDetail||'').includes('翻覆')`，改为 `summary.rolledOver`（`types.ts` 新增可选字段，`RescueSimulation.finish` 写入 `failReason==='destroyed' && rollover`，`failReason` 仍为 `'destroyed'` 兼容既有测试）
- `tests/v14-i18n.ts` 新增静态检查：扫 `src/ui/*.tsx|ts` 中文字面量（注释 / `i18n-exempt` 块 / 双语同行 / `loc==='en'` 行豁免）→ **434 PASS / 0 FAIL**
- `tests/chapter-env.ts` 一处源码断言由 `title={\`车损` 更新为 `t('hud.damageTitle'`

### 英文模式实测（`p10-en-check.mjs`，经设置页点 English 切换）

- 标题页/关卡选择/关卡简报/HUD 静态文案与 `title`/`aria` 全英文（Map / Stages / Garage / Equipment / Upgrades；Handbrake / Exit；Rescue progress 0/1、Reset vehicle (R)、Pause (Esc)、Damage 100% 等）
- **仍为中文（已知遗留，见 §5）**：任务数据层动态文案 —— 目标名「护送受困人员 / 被困司机」、装备名「强力铲雪」及描述「推开前方积雪」

## 5. 未做 / 遗留（如实列出）

1. **数据层双语**：`RescueSimulation.ts`（statusBanner / contextAction / 目标 label 等动态文案）、`missions.ts` 目标名、`vehicles.ts` role/desc/effectText、`levels.ts` 的 role/effectText 仍只有中文；英文模式 HUD 静态层已英文化，但任务/装备动态文案仍中文。
2. `BootProgress` 无独立单测，仅由生产 E2E 验证；`rAF` 淡出仅走代码审查。
3. 审查报告中的 P2 项未动：`dataURL` 截图卡顿、大文件（RescueSimulation/GameManager/LevelRouteDesigner）拆分、按设备自适应画质、`base` 相对路径部署。
4. 既有测试口径：`tests/v14-i18n.ts` 静态检查为启发式，不能替代人工全量走查。
5. TapTap 审核状态未变（V-20261224 reviewing）；本轮未改包、未上传。

## 6. 验证记录

```
[verify] 18/18 passed in 19.3s
tsc --noEmit: 0 errors (strict:true)
npm run build: ok, dist 12.71MB / 81 files
E2E: throttled titleAt 14107ms（1MB/s，平滑 0→100%），plain titleAt 1812ms，errors 0 / failed 0 / badTex 0
```

完整输出：`docs/v15/p10/tests.txt`；E2E JSON：`docs/v15/p10/e2e-report.json`、`docs/v15/p10/en-report.json`。

## 7. 截图清单（`docs/v15/p10/`）

| 文件 | 内容 |
| --- | --- |
| p10-boot-early.png / p10-boot-mid.png / p10-boot-late.png / p10-boot-almost.png | 限速网络下加载层 4 个阶段（0%→…→接近 100%） |
| p10-title-after-boot.png | 加载层淡出后的标题页（中文） |
| p10-title-plain.png | 不限速直达标题页对照 |
| p10-settings-en.png | 设置页切换 English 后 |
| p10-levels-en.png | 英文关卡选择 |
| p10-play-L1-zh.png / p10-play-L1-en.png | L1 实机 HUD：中文 / 英文对照 |