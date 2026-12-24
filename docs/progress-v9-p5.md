# v9 P5 进度报告：画面与五章差异化

日期：2026-12-22 ｜ 计划口径：`docs/upgrade-plan-v9.md` §P5（第 123–126 行）
结论：**P5 完成**。`tsc` 0 错、`test:env`（新增 60 条断言）与既有 `smoke / anim-state / rigs / rescue-check / map-check / l14-physics` 全绿、生产构建通过；五章同机位截图与 fps / draw calls 表完成；第五章 L18 真实输入过关视频录制完成（3 星、0 伤害、26 s）。

## 1. 交付清单

| 模块 | 文件 | 说明 |
| --- | --- | --- |
| 五章环境档 | `src/game/chapterEnv.ts`（新建） | `CHAPTER_ENVS[1..5]` 每章一套档案：天空（日/小雪/暴雪/夜/夜暴雪）、雾色与 5 档雾浓度、半球光色与倍率、太阳色温/倍率/方位角/高度角、曝光、路灯倍率、雪面 Canvas 绘制色（snowBase/snowDeep/snowShadeRgb/roadTraceRgb/speckle/groundTint）、树冠/山体/冰湖材质色（含冰面 roughness/opacity）、粒子密度、风向风速、章节强调色。`resolveChapterEnv(chapterId, weather)` 产出确定值（无随机）：夜间用 nightSunColor、`hemi = base × hemiScale`、`sun = base × sunScale`、风 = 章节风 ×（暴雪 3.2 / 小雪 1.5 / 其它 1）。`getChapterEnvProfile(id)` 钳制 0→1、99→5、NaN→1 |
| 雪粒子 | `src/game/SnowParticleSystem.ts` | 新增 `windZ`、`density`；`setWeather(weather, {density, windX, windZ})` 按章节密度 `setDrawRange(0, round(count×density))` 并缩 opacity；`update` 加入 Z 向漂移；诊断接口 `getAmbientVisibleCount()`、`getWind()` |
| 世界换色 | `src/game/RescueWorld.ts` | 保存地面/冰湖/湖沿/树冠/山顶材质引用；`applyChapterEnv(env)` 切换雪面贴图绘制色、冰面颜色/透明度/粗糙度、树冠三色、山体岩/雪色；`buildFrozenLake` 另加 9 条冰面霜纹；`paintBaseSnow` 读章节色；`markTireTracks` 加深车辙（轮距 `max(2.2, ×1.25)`，先画 `rgba(shade, 0.30)` 软路肩再画 `rgba(92,112,140,0.34)` 深色轮芯） |
| 章节道具组 | `src/game/RescueWorld.ts` | `buildChapterProps(id)` / `clearChapterGroup()` / `getChapterPropStats()` / `animateChapterProps(t)`；`loadMission` 依次 `applyChapterEnv → buildChapterProps → 重绘地面`；`dispose` 清场。旗面以 6.2 / 11.7 Hz 摆动、火焰以 13 / 23 Hz 闪烁缩放（真实几何体动画） |
| 章节道具内容 | 同上 | **Ch1 初雪暖阳**：南门迎宾木拱门（±6.4, z=20）+ 弧形暖灯串（InstancedMesh 灯泡）+ 广场灯串 + 2 个集市摊位（34 网格）。**Ch2 冰封冷蓝**：湖岸 6 处冰晶簇（Instanced cone）+ 3 个冰钓小屋 + 3 根冰川冰柱（17）。**Ch3 深林墨绿**：护林木屋 + 3 处原木堆 + 3 个路牌 + 6 块苔石 + 12 棵幼松（3 个 InstancedMesh，39）。**Ch4 暴风雪灰白**：5 根风暴旗杆（橙旗）+ 3 段防雪栅栏（Instanced 板条）+ 避难半球小屋 + 2 根琥珀警示灯桩（35，flags 5）。**Ch5 山顶紫蓝逆光**：3 座索道塔 + 钢缆 Line + 缆车轿厢、峰顶旗门（跨路双柱+横梁+紫横幅+金飘带）、4 个火盆（橙焰 `0xff8a3a / emissive 0xff3b00 ×3.0`，cone 0.34×0.95）、玛尼堆 + 9.5 m 峰顶旗、4 根经幡杆（75，flags 5，flames 4） |
| 天气接入 | `src/game/GameManager.ts` | `currentChapter / currentEnv / qualityHigh`；`applyWeather(weather, save, chapterId)` 改用 `resolveChapterEnv`：background / fog / exposure / hemi 色与强度 / dirLight 色、强度、按方位+高度角（R=80）布位 / 路灯 ×streetLightScale / world.applyChapterEnv / vehicleRig.setLightingMode / `setHeadlightShadow(high && 非软渲染)` / particles.setWeather(weather, {density, windX, windZ})；`startMission` 先设 `currentChapter`；`returnToTitle` 重置第 1 章并 `buildChapterProps(1)`；新增 `cameraOverride`（E2E 同机位截图用） |
| 车灯阴影 | `src/game/VehicleModels.ts` | `setHeadlightShadow(on)` / `isHeadlightShadowOn()`：castShadow、mapSize 512、bias −0.0012、normalBias 0.05、near 1.2、far 46、focus 1 |
| HUD 图标化 | `src/ui/PlayingHUD.tsx` | 目标卡 196 / 236 宽：`#id` + 计时进度条（Timer 图标 + 条 + 秒）；每条目标 = `OBJECTIVE_ICONS` 7 种图标（done 用 CheckCircle2）+ 带渐变填充进度条（条内文案 + 右侧 current/target）；距离行 = Compass + 目标名 + N m；底部生命条：速度、挡位、路面图标 chip（`SURFACE_ICON`：雪/深雪/冰面/清理路面/越野 用图标+配色+名称）、HeartPulse + 血条（不再露 % 数字）、Wrench×剩余维修、装备图标；摇杆提示 ChevronUp/Down、旋钮 Car/Footprints；手刹 = Hand 图标 + 9px「手刹」；绞盘 chip = Anchor + 张力条 + 米数；删除 `surfaceText` |
| 测试 | `tests/chapter-env.ts`（新建）、`package.json` | 6 组 60 条断言（`npm run test:env`）：两两章节 10 轴 diff ≥ 8；resolve 确定性/天气感知；粒子密度/windZ；L1→L5→L9→L14→L18→L1 切章道具统计与旧道具清理、材质随章切换、旗摆 0.400 rad、火焰闪烁；车灯阴影默认关/开/关、4 车可切；HUD 源码契约（图标全覆盖、进度条、无 surfaceText、计时条、血条无 %） |

### 五章数值摘要（`resolveChapterEnv(chapterId, 关卡默认天气)`）

| 章 | 主题 | 关卡天气 | 天空 | 雾色 / 浓度 | 太阳（色 / 强度 / 方位 / 高度） | 曝光 | 粒子 / 风 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 初雪暖阳 | day_clear | `#d7e3ee` | `#e3e2da` / 0.0058 | `#ffd9a0` / 2.02 / 0.95 / 0.52 | 1.08 | 350 / (0.9, 0.35) |
| 2 | 冰封冷蓝 | day_clear | `#9cc6ec` | `#aacfee` / 0.0064 | `#d4ecff` / 2.14 / 2.35 / 0.78 | 1.10 | 490 / (2.2, −0.7) |
| 3 | 深林墨绿 | flurries | `#a2c0aa` | `#a4bfa9` / 0.0105 | `#e4f5c2` / 1.84 / −2.10 / 0.92 | 1.06 | 420 / (0.75, 2.25) |
| 4 | 暴风雪灰白 | blizzard | `#a9b3be` | `#b4bcc5` / 0.0185 | `#dde5ee` / 0.78 / 0.30 / 0.62 | 0.98 | 700 / (20.8, 7.04) |
| 5 | 山顶紫蓝逆光 | blizzard | `#8684c2` | `#9e94cc` / 0.0138 | `#ffb3e2` / 1.24 / −0.55 / 0.26 | 1.14 | 595 / (13.44, −7.68) |

## 2. 验证证据

| 项 | 结果 |
| --- | --- |
| `npx tsc --noEmit -p tsconfig.json` | 0 错误 |
| `npx tsx tests/chapter-env.ts`（`npm run test:env`） | **ALL CHAPTER-ENV CHECKS PASSED**（60 PASS：10 轴 diff min=10；ch1 暖阳 R>B、ch2 冰最蓝最滑、ch3 墨绿最暗、ch4 雾最浓风最大、ch5 低角度紫调逆光 B>R；切章道具 ch1 34/ch2 17/ch3 39/ch4 35 flags5/ch5 75 flags5 flames4；旗摆 0.400 rad；火焰闪烁；车灯阴影默认关；HUD 无 surfaceText、7 类目标图标、血条无 %） |
| `npx tsx tests/smoke.ts` | `ALL TESTS PASSED` |
| `npx tsx tests/anim-state.ts` | `ALL ANIM-STATE CHECKS PASSED` |
| `npx tsx tests/rigs.ts` | `ALL RIG CHECKS PASSED` |
| `npx tsx tests/rescue-check.ts` | `RESCUE CHECK PASSED` |
| `npx tsx tests/map-check.ts` | `candidate (-24,22) -> FREE` |
| `npx tsx tests/l14-physics.ts` | `SUMMARY levelId 14 success true elapsedSec 24 stars 3 damagePct 0` |
| `npm run build` | ✓ built 1.49 s |

### 五章同机位截图 + 性能表（`docs/v9-p5-chapters.json`，E2E `p5-chapters.mjs`）

运行时：Edge headful 390×844 @DSF2（输出 780×1688）；存档 4 车 lvl5、装备 `heavy_winch / snow_chains / search_light / medical_kit`、`graphicsQuality: high`、`unlockAllLevels`；每章重新开页 → 关卡选择 → 章 tab → 最小卡片 → 出勤 → 追尾视角测 1.6 s rAF fps（先热身 700 ms，不计首帧编译抖动）→ 切固定航拍机位再截图。机位：ch1–ch3 `(62,44,48)→(2,0,-14)`；ch4 `(0,20,-4)→(-12,0,-38)`、ch5 `(44,26,4)→(22,2,-32)`（暴雪雾章机位靠近本章道具，避免 60 m 外被雾吞掉）。

| 章 | 天气 | FPS（追尾） | Draw calls（追尾 / 航拍） | Tris（追尾 / 航拍） | 车灯阴影 | 章节道具网格 |
| --- | --- | --- | --- | --- | --- | --- |
| Ch1 初雪暖阳 | day_clear | 60.0 | 492 / 406 | 147,810 / 119,708 | 开 | 34（拱门/灯串/摊位） |
| Ch2 冰封冷蓝 | day_clear | 60.0 | 324 / 376 | 106,850 / 108,344 | 开 | 17（冰晶/冰钓屋/冰柱） |
| Ch3 深林墨绿 | flurries | 59.1 | 303 / 484 | 108,984 / 141,364 | 开 | 39（护林木屋/原木/路牌/幼松） |
| Ch4 暴风雪灰白 | blizzard | 59.9 | 272 / 163 | 93,716 / 72,146 | 开 | 35（旗杆 5/防雪栅栏/避难屋/灯桩） |
| Ch5 山顶紫蓝逆光 | blizzard | 58.8 | 323 / 246 | 105,086 / 83,372 | 开 | 75（索道塔/钢缆/旗门/火盆 4/玛尼堆/经幡） |

截图（10 张，`docs/screenshots/`）：`v9-p5-ch{1..5}-{pine-valley,frozen-pass,deep-forest,blizzard-ridge,alpine-summit}-{play,vantage}.png`。逐张人工验看结论：
- ch1：暖奶白雪面 + 条纹集市摊位 + 暖灯柱 + 圣诞装饰与雪人（未过曝，降 exposure 1.20→1.08 后恢复层次）。
- ch2：冷蓝雪地、青色树冠与更亮的冰湖，与 ch1 同机位对比色温完全分开。
- ch3：墨绿雾色 + 苔绿雪 + 森林感，能见度明显压低。
- ch4：灰白去饱和 + 橙旗/半球避难屋/防雪栅栏/灯桩清晰可见。
- ch5：紫调雪地、索道塔 + 两条钢缆 + 紫旗门、火盆橙焰、紫色松林；追尾起步帧可见塔柱、紫横幅旗、两侧火盆。

### 实机 E2E · 第五章 L18「大型车辆脱困」过关（`p5-l18.mjs`）

存档：4 车 lvl5、选中 `tow_truck`、装备 `heavy_winch / snow_chains / medical_kit`、`graphicsQuality: high`。流程全部真实触控输入（`setTouchInput`），无传送/改坐标：
1. 进入 Alpine Summit →「大型车辆脱困」→ 出勤。开局确认 `chapter=5, env=alpine_summit, weather=blizzard, headlightShadow=true, props={objects:47, meshes:75, flags:5, flames:4}`，卡车 `(48,-48) stuck 0.9`，安全区 `(4,-20) r=9`。
2. 驾驶（7 s）经小镇沥青路 → 山顶深雪（`deep_snow`, slip 0.08）到卡车旁 9.5 m。
3. 下车 → 走到车尾挂钩 → 按住动作键 0.65 s 后连上 `attached=true` → 回车 `onFoot=false`。
4. 按住收缆：`tension=1`、`reel=3.18`、`sv.stuck 0.9→0.05`、`wheelSpin=26.93`，卡车被拉到 `(38.34,-42.28)`。
5. 倒车拖行 8.9 s：深雪段 `slip 0.25 / bog 0.18`，驶出深雪后 `slip 0.14`；`tension` 保持 1；`sv.rescued=true` → **RESULT: 救援成功！ elapsed=26 s，hp=170（损伤 0%），3 星，+1276 金币 / +685 经验**。

`SUMMARY: {"level":18,"chapter":5,"env":"alpine_summit","maxSlip":0.08,"maxTension":1,"maxReel":3.18,"endText":"救援成功！","elapsed":26,"hp":170}`

过程截图：`docs/screenshots/v9-p5-level18-00-start / 01-summit-towers / 02-deepsnow-slip / 03-at-truck / 04-hooked / 05-reeling / 06-reeled / 07-towing / 08-result.png`。

| 录制视频 | 规格 |
| --- | --- |
| `docs/videos/v9-p5-level18.mp4` | 780×1688 竖屏 30 fps，33.3 s（1000 帧），9,800,862 B — Ch5 山顶紫蓝暴雪环境 + 索道塔/火盆/旗门 + 挂缆 → 收缆 → 深雪倒拖 → 三星结算全流程 |

## 3. 偏差与遗留（直说）

1. **章节道具是 Three.js 程序化几何体，不是 GLB**：拱门、摊位、冰钓屋、木屋、防雪栅栏、索道塔、火盆、旗门、玛尼堆均由圆柱/盒/锥 + InstancedMesh 拼装（有倒角感、分件、材质分色），达到「每章一眼可辨」的差异化，但精细度低于 P1–P3 的 Blender GLB 车辆/角色。计划里「逐步换 GLB」尚未执行，属 P6 之后的建模增强候选。
2. **五章截图机位不统一为同一个坐标**：ch1–ch3 同机位 `(62,44,48)`；ch4/ch5 因暴雪雾（密度 0.0185 / 0.0138）在 60 m 外会把一切吞掉，机位分别改到各自道具群旁（ch4 `(0,20,-4)`、ch5 `(44,26,4)`）。同章内 play/vantage 一致；若必须五个完全相同坐标，ch4/ch5 画面只剩雾。
3. **ch1 画面偏亮**：暖阳主题下雪面接近奶白，已把 exposure 1.20→1.08、hemiScale 1.02→0.97、sunScale 0.92→0.90，层次恢复但仍是「高亮暖白」观感；若嫌白可再降雪面 snowBase。
4. **FPS 数据来自桌面 Edge 模拟 390×844 手机视口**，不是真机；五章 58.8–60.0 fps 为 60 Hz 帧率上限封顶的读数，draw calls 163–492、tris 72k–148k。真机（高画质）未测。
5. **车灯阴影开启条件**：`graphicsQuality=high && !softwareGL`；用户已定「全部高画质」，所以中低端设备如果落到 softwareGL 会被跳过（防崩），不是画质档位回退。
6. **HUD 图标化仍有文字**：目标卡保留关卡名/目标名文案（图标 + 进度条 + 数字并存），底部生命条保留 `km/h` 和挡位字母；改的是「文字进度提示/路面文字/百分比/摇杆文字提示/手刹文字按钮/绞盘文字」，不是彻底去文字。
7. **L18 视频时长偏短（33 s）**：关卡限时 300 s，实际 26 s 过关；因为 5 级拖车 + 重绞盘把收缆/拖拽压得很快，属于「满配碾压」，正好对应用户要的「难度较高的第五章关卡」演示，但不会出现长时间挣扎画面。
8. **P5 未改玩法数值、未改五个章节的关卡清单**；P6（玩法深化 + 数值复验）保持待做。

## 4. 下一步

P6：物资装卸动作、多目标连续救援节奏、装备 7 项真实功能逐项验收、L16–20 满配 vs 初始配置真实输入 E2E 对比（初始配置应被门槛拦下并给出升级建议）；验收证据：`npm test` / `test:rescue` 全绿 + 两条完整 E2E（人员救援、车辆拖拽）+ 录最终成品视频。