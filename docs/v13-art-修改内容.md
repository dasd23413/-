# v13 美术整改（TapTap 第二轮驳回 · 第三轮送审）

日期：2026-12-23　版本：V-20261223（version_id 1562139）

## 驳回原文（三条）

1. 宣传图（16:9）：标题「雪地救援」仅常规粗体 + 简单渐变 / 黑描边 / 阴影；左侧倾斜橙色雪花方框贴纸与暗夜场景缺乏融合；标题下方有横贯文字区域的浅色细线伪影。
2. 宣传图（1:1）：同上，且标题上方有一条贯穿整幅、横跨雪路与前景木屋的浅色细线伪影。
3. 游戏美术：树木 / 雪堆 / 建筑 / 待援车辆多为基础低模，地面材质与光影单薄，部分路边标识带明显色块占位感；暴风雪等高雾度场景中待援车辆与灰白背景反差弱，雪粒与装饰元素零散；不同界面提示与状态横幅的字体和图标质感不统一。

## 一、宣传图 v4（16:9 + 1:1）

| 项 | 旧 v3 | 新 v4 |
| --- | --- | --- |
| 制作方式 | HTML/SVG 叠加粗黑体 + 渐变 + 描边 | 以场景主视觉为参考图做整体重绘，标题作为场景中的实体存在 |
| 标题 | 平面粗体 + 渐变 + 黑描边 + 投影 | 立体冰雕字「雪地救援」：厚实切面冰晶、字内透冰蓝微光、顶部自然积雪、字脚半埋雪地并有雪堆起伏与接触阴影；右侧字缘受村庄路灯暖橙轮廓光，左侧冷蓝，飘雪落在字前字后 |
| 橙色元素 | 左侧倾斜橙色雪花方框贴纸 | 半埋在雪中的橙色搪瓷救援信标圆环（实体、高光、顶雪、投影） |
| 细线伪影 | v3 下划线 path / 2px snowline 分割线 | 全部移除，画面零线条、零边框、零底色板 |
| 文字 | 仅「雪地救援」 | 仅「雪地救援」 |

- 16:9：`banner_4_v4.png` 2047×1152，3,288,137 B（≥1920×1080，≤4 MB）
- 1:1：`square_promo_image_v4.png` 1536×1536，3,183,574 B（≥1440×1440，≤4 MB）

## 二、游戏美术二轮（代码）

### 1. 路边标识去「色块占位感」

`src/game/RescueWorld.ts`

- 新增 `createStripedPoleGeometry()`：顶点色条带反光杆（钢色底 + 橙 / 白反光带），高 1.5 m。
- 新增 `makeSnowPoleParts()`：条带反光杆 + 琥珀高自发光顶球（emissive 1.2）+ 雪堆底座，共享几何与材质。
- `layout.props kind === 'stake'` 由单根橙色自发光圆柱 → 3 个 InstancedMesh（pole / cap / base）。
- ClearZone 边界引导柱改为同款条带反光杆 + 顶球 + 雪座。
- `buildLandmarkMesh`：
  - `arch` / `flag_gate`：多段条带柱（钢 / 橙 / 白 / 橙 / 钢）+ 横梁积雪 + 顶部琥珀灯。
  - `signpost`：钢柱 + 雪座 + `ExtrudeGeometry` 箭头形冰蓝指示牌（#1c4266 自发光）+ 白色图例条 + 琥珀反光块 + 牌顶积雪 + 柱身反光块。

### 2. 暴风雪待援车辆辨识度

- `RescueWorld.ts` 待援车辆生成处新增三件信标：
  - `beaconBeam`：Cylinder 0.05→0.34 × 17，opacity 0.13，脉冲 0.15×haloPulse，`fog:false`；
  - `beaconHalo`：Sprite additive #ffc46b，scale 3.4，`fog:false`；
  - `beaconRing`：RingGeometry 半径 max(2.1, safeRadius×0.5) 细环，opacity 0.46。
- `ActiveStrandedVehicle` 接口新增 `beaconBeam? / beaconHalo? / beaconRing?`；已救援时隐藏三件，否则按 hazard 节拍脉动与旋转。
- `src/game/VehicleModels.ts` `createStrandedVehicleMesh`：
  - 车身色 `offsetHSL(0, 0.14, -0.05)` 提饱和压暗；
  - 新增 `part()` 辅助；darkMat 0x0f172a / glassMat 0x17324f metalness 0.88 / 暖白头灯 / 红尾灯；
  - 前后保险杠、侧裙、轮拱、门缝线、后视镜、头灯 / 尾灯、车牌、引擎盖积雪、天线、SUV / van 车顶行李架；
  - 车顶深色灯条底座 + 两个琥珀频闪灯（加入 hazardLights）；truck 货箱两道加强筋。
- `src/game/chapterEnv.ts` ch4 `blizzard_ridge`：
  - 天空 `skyBlizzard` 0xa9b3be → 0x95a3b4（压暗）；
  - 远雾 `fogBlizzard` 0xb4bcc5 → 0xc6d0dd（提亮）；
  - `fogDensityBlizzard / fogDensityNightBlizzard` 0.0185 → 0.0165（仍 > ch1 0.015，满足测试）；
  - `hemiScale` 0.94 → 0.9，`sunScale` 0.68 → 0.8，`exposure` 0.98 → 1.0；
  - `snowShadeRgb` '128,138,150' → '114,126,142'。

## 三、HUD 字体 / 图标统一

`src/ui/PlayingHUD.tsx`

- 新增设计常量：`PANEL='rgba(8,14,24,.58)'`、`STROKE='1px solid rgba(255,255,255,.26)'`、`NUM_FONT='Outfit'`、`LABEL_FONT='Plus Jakarta Sans'`。
- 根容器 `[&_svg]:stroke-[2.2]`，全部 lucide 图标统一 2.2 描边。
- 关卡号 / 进度 / 计时 / 连击 / 目标计数 / 距离 / 绞盘长度 / 速度 / 挡位 / 维修次数等数字统一 Outfit + `sr-num`。
- 状态横幅：`font-black tracking-[0.02em]` + PANEL 底 + 左侧 3px 橙色竖条 + `role="status"`。
- 手刹 / 下车 / 断开绞盘 / 动作卡 / 小地图统一 PANEL + STROKE，13px font-black 主文 + 10px font-bold 副文。

## 四、验证

- `npx tsc --noEmit`：0 错误。
- `npm run build`：成功。
- 测试全绿：chapter-env / map-check / anim-state / smoke / v11-p3-layout（47 PASS）/ rescue-check / p6-features（100 PASS / 0 FAIL）/ v11-p1-flows / v11-p2-narrative。
- 五章实机截图（780×1688）：ch1~ch5 play + ch4 待援车近景 / 远景。
- ch4 实测：fogDensity 0.0165、strandedCount 1、beaconHalo / beaconBeam / beaconRing 均 true、calls 469、tris 213056。
- 竖屏视频：`v13-art-gameplay.mp4`（780×1688 @30fps，19.17 s，9.8 MB；ch1 HUD + 条带反光路桩 8.2 s → ch4 暴风雪信标 10.6 s）。

## 五、TapTap 送审

- 上传：`banner_4_v4`（asset 1640213）、`square_promo_v4`（1640215）、`shot-01..05-v13`（1640217 / 1640220 / 1640221 / 1640222 / 1640224）。
- save-changes key `snowrescue-promo-v4`：banner_4 / square_promo_image / screenshots 三项更新成功（revision 1562139）。
- 读回：banner_4 2047×1152 3,288,137 B；square 1536×1536 3,183,574 B；screenshots 5 张 780×1688 新画面。
- prepare-review-snapshot → precheck-review（preaudit_passed=true，blockers=[]）→ submit-review（key `snowrescue-submit-20261223c`，audit_id 1562139）。
- list-versions 读回：V-20261223 status=reviewing（审核中）。
- 未接三系统（云存档 / 排行榜 / 成就）；资质未改动（AI 声明 / 适龄审核中，隐私声明为草稿）。