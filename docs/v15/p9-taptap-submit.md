# TapTap v15 P9 素材替换与重新提审记录（2026-12-24 17:0x）

- App：雪地救援（app_id 1198342，developer_id 583810）
- 版本：V-20261224（version_id 1572156），提审前状态为草稿（上一轮审核被撤回 review_withdrawn）→ 本次提审后状态 **审核中（reviewing）**，审核单号 1572156
- 预检：内容预审 passed，阻塞项 0；唯一提示为「资质判断事实尚未确认」（未联网/内购/AI 内容/IP 授权四项，警告不阻断）

## 本次替换的素材（仅素材，未换游戏包）

| 字段 | 旧值 | 新值 |
|---|---|---|
| 实机截图 ×6 | v14 六张（地面被剔除、半透明 HUD） | v15 P9 六张 780×1688：L1 小镇初雪 / L5 冰封关口 / L9 深林 / L13 夜间雪道 / L15 夜暴风雪 / L18 山顶夜暴风雪 |
| 实机录屏 | videoId 6319580（v13 旧录屏） | videoId 6330362（`docs/videos/v15-p9-gameplay.mp4`，35.8s，780×1688，30fps，L1→L14→L13 三段实机行驶） |

未改动：横版宣传图 banner_4、1:1 方图、图标（仍为 v4 插画风）、游戏简介、小游戏广告（仍为关闭）。

## 新截图线上地址（按顺序）

1. L1 https://img-tc.tapimg.com/market/images/66f498f544d0a4392fefc440b5b67e89.png
2. L5 https://img-tc.tapimg.com/market/images/d5c96db57b4b0f4d9f76aefc34c7a27c.png
3. L9 https://img-tc.tapimg.com/market/images/57395eb352cc8da93aa29ebea45ae62b.png
4. L13 https://img-tc.tapimg.com/market/images/3b4d0da394f47ec1972486bb5bf6994e.png
5. L15 https://img-tc.tapimg.com/market/images/51eab735245a45dc0a35e8ff4c7241aa.png
6. L18 https://img-tc.tapimg.com/market/images/8f19fed477b78370cd9386dec42c8177.png

## 重要说明（风险）

- 按用户选择「不换包，只换素材提审」：草稿主包体仍是此前上传的 H5 包 957479（P9 整改前的构建）。审核方进入 H5 游戏时看到的仍是旧画面（地表未渲染 / 旧雾效 / 旧 HUD），与新截图、新录屏不一致，存在再次被判「素材与实机不一致 / 美术待优化」的风险。若需一致，需用本次 dist 重新打 H5 包并 select-package 后再次提审。
- 旧版 V-20261223 仍在线（状态：已上线素材待优化），本次审核通过后替代。
- Android / iOS 发布状态仍为预约，未改动。

## 使用的幂等键

- 截图上传：`p9-shot-l{1,5,9,13,15,18}-v1`；截图字段：`p9-screenshots-replace-v1`
- 录屏：`upload-video`（CLI 派生）；录屏字段：`p9-video-replace-v1`
- 提审：`p9-submit-review-v1`