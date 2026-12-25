# v15 P9 — TapTap 素材驳回整改报告（2026-12-24）

驳回意见（三条）→ 整改结果：

| # | 驳回意见 | 整改内容 | 结果 |
|---|---|---|---|
| 1 | 山体、建筑、树木、雪堆造型偏基础，**地表纹理与光影层次单薄** | 定位并修复关键渲染 bug：Blender 地形 GLB 三角形绕序/法线整体朝下，FrontSide 下整块地表被背面剔除，实机一直只看到天空穹顶灰底色；修复后真实雪地、道路、投影全部显现。重做 5 章雪地法线贴图（原 P3 烘焙图实为 ±1 强度“人字呢”织物纹，导致地面成毯子）；地表画布增加反照率叠层、风蚀短纹簇、漂移斑、雪粒与曝光校准；ch1/ch3 配色由土黄/墨绿改为冷白积雪 | ✅ 已达标（L1/L5/L9 截图：白净雪面 + 阴影/道路可读） |
| 2 | 界面风格未统一，部分截图仍是半透明方框、**亮雪地上文字对比弱** | PlayingHUD 全面改深色实底面板（`rgba(7,12,21,.90/.82)` + 38% 白描边 + 双层文字阴影）：顶栏等级/进度/计时、任务条、目标距离、复位/暂停、状态横幅、底部仪表、摇杆底；无线电横幅去掉 emoji；任务横幅字号 14px、左边框加厚 | ✅ 已达标（HUD 面板实底、文字在亮雪地上清晰） |
| 3 | 暴风雪雾气偏厚、地形障碍层次偏素，**主体轮廓区分不足** | 5 章暴风雪雾密度 0.0138–0.018 → 0.008–0.0104；光比调整（夜/暴风雪 hemi 0.165/0.15，sun 1.38/2.45；白天 2.25）；暴风雪粒子 size/opacity 下调；受困车辆信标光柱/光晕加强，受困人员光柱 `fog:false` + 粉色 additive 光晕；雪堤材质补法线/粗糙 | ✅ 已达标（L18 夜暴风雪：雾减薄、目标光柱/光晕突出、车灯清晰） |

## 改动文件

- `src/game/TerrainLibrary.ts` — `loadTerrain` 检测平均法线 Y<0 时翻转三角形绕序并反转法线
- `src/game/RescueWorld.ts` — `paintBaseSnow` 纹理多层（albedo 图案叠层/漂移斑/风蚀纹/雪粒/曝光 multiply 236,240,247）；`applyChapterEnv` 绑定章节 normal/rough（0.95 / 雪堤 1.15）；信标光柱/光晕增强
- `src/game/chapterEnv.ts` — 暴风雪雾密度/光比；ch1 冷白积雪配色；ch3 去绿雾色与雪色
- `src/game/SnowParticleSystem.ts` — 暴风雪粒子尺寸/不透明度
- `src/ui/PlayingHUD.tsx` — 深色实底 HUD 面板系统
- `src/game/GameManager.ts` — 无线电横幅去 emoji
- `tools/gen_snow_normal.mjs`（新增）— 周期噪声重生成 5 章 `snow_c{1..5}_normal.png`（1024² 无缝，最大坡度 0.65–0.86）
- `tools/e2e/v15-p9-visual.mjs`（新增）— 6 关实机截图脚本

## 验证

- `npx tsc --noEmit` exit 0；`npm run build` exit 0（~2–3 s）
- 17 套回归测试全部 exit 0（p6-features 100 PASS / v14-i18n 350 PASS / v14-routes 16 PASS / v11-p3-layout 47 PASS），详见 `p9-tests.txt`
- 实机截图 6 张（780×1688，AMD GPU 硬件渲染，0 报错）：`docs/v15/p9/p9-play-L{1,5,9,13,15,18}.png`，报告 `docs/v15/p9-visual.json`
- 备份：旧贴图备份在 `%TEMP%\snowtex_backup_v14`

## 未做 / 待确认

- TapTap 商店 6 张实机截图仍为 v14 旧画面；新版截图已就绪，等确认后替换（V-20261224 仍在 reviewing；先不上传新游戏包）
- 商店 banner_4 / 方图 / 图标仍为 v4 AI 插画风；`gameplay_demo_video` 仍为 v13 旧录屏
- 4 个已建模 GLB（瞭望塔、木桥、电线杆、油桶）仍未布置进场景
- 排行榜/成就桥接 `taptapBridge.ts` 未写；广告后台未开通（NOT_ENABLED）