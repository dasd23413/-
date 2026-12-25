# v15 P12 — 默认英文版（GitHub 版）

- 日期：2026-12-25
- 目标：把当前 v15 代码切成默认英文（GitHub 版默认英文；TapTap 上架版另起一版默认中文）。

## 改动

| 文件 | 改动 |
| --- | --- |
| `src/game/SaveManager.ts` | `DEFAULT_SETTINGS.language = 'en'`；`sanitizeSave` 改为 `language: sRaw.language === 'zh' ? 'zh' : 'en'`（旧存档显式存的 zh 保留，缺省/非法值回退 en） |
| `src/i18n/index.ts` | 初始 `currentLocale = 'en'` |
| `src/game/NarrativeDirector.ts` | 构造默认 locale `'en'` |
| `src/game/types.ts` | 注释更新（默认 en） |
| `src/ui/SettingsModal.tsx` | 语言选项顺序：English、中文 |
| `index.html` | `<html lang="en">`；启动层默认英文（`SNOW RESCUE / ALPINE RESCUE SIMULATOR` + EN stage/tip），`data-zh` 保留中文；内联脚本仅当 `localStorage.snow_rescue_locale === 'zh'` 时切中文 |
| `src/main.tsx` | 100% 阶段文案按 `__SR_BOOT_EN__`（默认 true） |
| `metadata.json` | 描述改英文（注明默认英文、可切中文） |
| `README.md`（新） | 英文项目说明 |
| 测试 | `tests/v11-p2-narrative.ts`、`tests/v14-i18n.ts`、`tests/v15-p11-engineering.ts` 的默认语言断言改为 en（并保留切 zh 路径校验）；`smoke / p6-features / drive-metrics / v11-p1-flows / v11-p3-layout` 显式 `setLocale('zh')`（这些套件断言中文 HUD/建议文案） |
| `tools/e2e/v15-p12-default-en.mjs`（新） | 全新 profile 默认英文验证脚本 |

## 验证

- `npm run verify`：**20/20 PASS**（25.5s）
- `npm run build`：成功，dist **12.74MB / 81 files**
- E2E `docs/v15/p12/default-en-report.json`：**6/6 PASS**
  - 全新 profile（无 localStorage）：`html lang=en`、启动层 `SNOW RESCUE / ALPINE RESCUE SIMULATOR / Preparing rescue gear… / Entering rescue base…`，`__SR_BOOT_EN__=true`
  - 新存档 `settings.language = 'en'`，`snow_rescue_locale` 未写入
  - 标题页英文：`LV.1 · ROOKIE RESCUER`、`DEPLOY · STAGE 1 “First Callout”`、`Map / Stages / Garage / Equipment`（仅品牌字标 `雪地救援模拟器` 豁免）
  - 设置切 `中文` 后：存档与 locale storage 均为 zh，标题页回中文，reload 启动层变 `雪地救援 / 正在准备救援装备…`
  - 0 pageerror / 0 console error
- 截图：`docs/v15/p12/p12-01-boot-fresh-en.png`、`p12-02-title-fresh-en.png`、`p12-03-settings-zh.png`、`p12-04-title-switched-zh.png`、`p12-05-boot-zh.png`

## 说明

- TapTap 上架版要求默认中文 + 监控/激励广告接入：另起分支实现，不混入本 GitHub 默认英文版。