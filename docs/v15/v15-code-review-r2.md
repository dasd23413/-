# 《雪地救援》v15 第二轮代码审查（P10 之后）

- 日期：2026-12-24
- 范围：`src/`、`public/`、`tools/`、构建配置与测试；基于 P10 整改后的工作树（未提交，项目目录无 `.git`）
- 结论：**P10 的 4 项已收口，无阻断级问题（P0=0）**。剩余优化空间集中在两件事：**首包体积/首屏时间**（仍是 11.7MB 全量预加载）和**数据层双语**（英文模式下仍是中文）。其余为 P2 品质项。

---

## 一、现状量化（实测/构建产物）

| 指标 | 数值 | 来源 |
| --- | --- | --- |
| dist 总量 | 12.71MB / 81 files | `vite build` |
| 其中 GLB | **9.02MB / 56 files（71%）** | dist 统计 |
| 其中 WebP | 2.26MB / 15 | dist 统计 |
| JS | 1.32MB（three 689KB、react 225KB、index 433KB） | dist 统计 |
| 启动请求 | 78 个：glb 56、webp 15、js 4、css 1、woff2 2；**传输 11.73MB** | `docs/v15/p10/e2e-report.json` |
| 首屏（不限速本地） | 1.81s；限速 1MB/s → 14.1s | 同上 |
| 测试 | verify 18/18 PASS；`v14-i18n` 434 PASS | `docs/v15/p10/tests.txt` |
| 大文件 | RescueWorld 3463 行、VehicleModels 2606、RescueSimulation 2374、GameManager 961 | 源码统计 |

**核心事实：启动时就全量加载了 5 章 20 关的全部资源**——
- `preloadTerrainLibrary()` 一次拉 14 个地形骨架 GLB（每个 330KB）+ 2 个山脊；
- `preloadSnowMaterialLibrary()` 一次拉 5 章 × 3 张雪地贴图（2.26MB，其中 5 张 normal 各 ~400KB）；
- `preloadEnvAssets()` 一次拉 23 个环境 GLB（1.19MB）；`preloadModels()` 拉 4 辆车（1.71MB）+ 4 个升级件（0.70MB）+ 7 个装备（0.19MB）+ 2 个角色（0.62MB）；
- 实际一局只用到**当前章节**的 2–3 个地形骨架 + 1 套雪贴图。

---

## 二、发现与优先级

### P1-1　按章节懒加载资源（首包 11.7MB → 约 5MB，收益最大）
- **现状**：`main.tsx:36-39` 四个预加载器全部 `await` 完成后才进入标题页；78 个请求里有 51 个是 5 章共用之外的章节专属 GLB（14 地形里 11 个、14 张雪贴图、部分环境件）。
- **影响**：弱网/移动端首屏 14s（1MB/s 实测）；同时 14 个 GLB 在启动时同一帧内 `parse`，低端机主线程长任务明显。
- **方案**：启动只加载「当前解锁章节」（默认第 1 章，新存档）所需地形骨架 + 该章 3 张雪贴图 + 公共车辆/角色；进入关卡时按 `chapterId` 增量 `await ensureChapterLoaded(ch)`，进度条已有 `BootProgress` 可直接复用（把它做成"进入关卡加载层"）；章节数据补齐 `chapter → terrainIds` 映射（`chapterEnv.ts` 或 `levels.ts` 里已有 20 关 `terrainSkeleton` 字段，可直接派生）。
- **风险**：`RescueWorld` 现在假设 `getTerrainGeometry()` 同步命中，需在进入关卡前完成 await（`GameManager.startMission` 改 async 或 App 层先等再进 `playing`）；`tests/v14-terrain` 断言全量加载，需保留全量模式供测试。
- **工作量**：约 0.5–1 天；收益：首包 -55% 左右（粗估 11.7→5.0–5.5MB）。

### P1-2　数据层双语（英文模式剩余中文，共约 435 处）
- **现状**（`p10-en-check.mjs` 实测英文模式）：
  - 标题页：「LV.1 · **见习救援员**」——`SaveManager.getDriverRank()` 7 个称号只有中文；
  - HUD：「**护送受困人员** 0/1」「**被困司机** 28m」「**强力铲雪 / 推开前方积雪**」；
  - 中文硬编码分布：`RescueSimulation.ts` 67 行（`showBanner`、`contextAction.label`、目标 label）、`missions.ts` 180 行、`vehicles.ts` 34 行（`role` / 装备 `role`+`effectText`）、`levels.ts` 154 行（`role`、章节名等）、`SaveManager.ts` 7 个 driver rank。
- **影响**：英文模式只能算"半成品"，海外用户一眼看到中文；TapTap 国际版若开也一样。
- **方案**：给数据结构补 `en` 字段（`enLabel` / `enRole` / `enEffectText` 或 `label: {zh,en}`），`RescueSimulation` 里所有 `showBanner('…')`、`label:`、目标名统一走 `tr(zhKey)` 查表；`tests/v14-i18n.ts` 静态扫描范围从 `src/ui` 扩到 `src/game`（先统计、逐步清零）。预计新增 ~150–200 个 key。
- **注意**：`RescueSimulation` 改文案不得动任何判定逻辑；`failReason` 等枚举保持英文值。
- **工作量**：约 1 天；风险低但涉及面广，需回归全部 18 套测试 + 英文 E2E。

### P2-1　GLB 传输压缩（包体 9MB → 约 3–4MB，不改资源体积的"零成本"项）
- 开启服务端 Brotli/gzip（GLB/JSON/CSS/JS 都可压；GLB 内浮点缓冲通常可压 30–40%）——若托管平台支持，**零代码**。
- 进一步可对地形/车辆 GLB 做 meshopt 或 Draco 压缩 + 运行时解码器（meshhopt 解码器 ~25KB；Draco 需 wasm ~200KB+）。收益大但改 `gltf-transform` 管线、需回归 `v14-assets`/`v14-terrain` 契约测试，建议 P1-1 做完再看是否还需要。

### P2-2　`toDataURL` 结算截图卡顿（P10 报告已列）
- `App.tsx:126` 在 `onMissionEnd` 同步调用 `canvas.toDataURL('image/jpeg', 0.72)`：中低端机 200–400ms 卡顿。
- 方案：`canvas.toBlob`（异步）+ `URL.createObjectURL`，或直接复用当前 WebGL 帧做 CSS 背景（canvas 在结算层下面保持不 clear 一帧）。

### P2-3　HUD 15Hz 全量重渲染
- `GameManager.ts:901-905` 每 65ms 推一次 `snap` → `App.setHud` → 整个 `App` 子树重渲染。当前 390×844 上没问题，但可：`PlayingHUD` 包 `React.memo` + 把 `hud` 里变化慢的字段（金币、武器名）拆成独立小状态；或把 65ms 降到 100ms。
- 低优先级，纯微优化。

### P2-4　超大文件拆分
- `RescueWorld.ts` 3463 行（地形/环境/道具/贴图/动画/清理都在一个类）、`VehicleModels.ts` 2606、`RescueSimulation.ts` 2374、`GameManager.ts` 961。
- 建议在动 P1-1/P1-2 时**顺手**按职责拆（`world/terrain.ts`、`world/props.ts`、`sim/rescueFlow.ts` 等），不要单独为拆而拆，避免大 diff 带来回归风险。

### P2-5　工程质量项（小而明确）
| 项 | 现状 | 建议 |
| --- | --- | --- |
| `any` | 7 处（`AssetLibrary.ts:40,44`、`RescueWorld.ts:488,2726-2730`、`TerrainLibrary.ts:87`） | 改 `THREE.Object3D` / `Mesh` 类型守卫，可清零 |
| ESLint | 无配置文件，`npm run lint` 只是 `tsc --noEmit` 别名 | 加 `eslint` + `typescript-eslint` 最小规则集（no-unused-vars / no-floating-promises），并入 `verify` |
| 测试缺口 | `BootProgress`、`SaveManager`（迁移/损坏/配额）、`ErrorBoundary` 无单测；`model-stats.ts` 不在 verify | 给 `BootProgress` 和 `SaveManager` 补 2 个纯逻辑测试（node 端可跑） |
| CI | 无 | 若 GitHub 仓库继续用，加 `.github/workflows/verify.yml`（npm ci + build + verify） |
| 版本控制 | 项目目录无 `.git`（历次经 GitHub API 推送） | 建议本地 `git init` 保留历史，避免改坏无法回滚 |
| 自适应画质 | 已有 `graphicsQuality` 三档手动设置；`isSoftwareGl` 自动降级 | 可加"连续 2s FPS<40 自动降一档"提示；可选 |
| PWA/离线 | 无 manifest/SW | 可选：加 manifest 让手机"添加到主屏"全屏运行 |

### P3（不建议现在做）
- 把 three 换成更轻的渲染库、GLB 改程序化、资源做二进制打包（.pack）——投入产出比低。
- 广告 / API Key / 排行榜 / GameGrowth——按用户此前指示暂缓。

---

## 三、建议执行顺序（P11）

| 顺序 | 项 | 预估 | 验收 |
| --- | --- | --- | --- |
| 1 | P1-1 按章节懒加载 + 关卡加载层 | 0.5–1 天 | 首包请求数/字节对比（目标 ≤55 个请求、≤6MB）；20 关逐关进入 0 报错；18 套测试 + E2E |
| 2 | P1-2 数据层双语 | 1 天 | 英文模式全流程 0 个中文（含横幅、目标、装备、称号）；`v14-i18n` 扩展扫描 PASS |
| 3 | P2-1 服务端压缩/Brotli | 0（配置） | 传输体积与首屏时间对比 |
| 4 | P2-2 + P2-5 零散项 | 0.5 天 | toBlob 截图；any 清零；补 2 个单测；ESLint 进 verify |

需要确认：是否从 P1-1 开始做；以及「按章懒加载」会改变"进关先加载"的体验（进关卡时多一个短暂加载层），是否接受。