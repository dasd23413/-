import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { preloadModels } from './game/ModelLibrary';
import { preloadBootChapterAssets } from './game/ChapterAssets';
import { preloadEnvAssets } from './game/AssetLibrary';
import { subscribeBootProgress } from './game/BootProgress';
import { ErrorBoundary } from './ui/ErrorBoundary';

// v15 P10 — 启动加载层（index.html 里的 #boot 静态层）：JS 包下载与资源预加载期间立即可见，
// 进度条按四个预加载器上报的“已下载体积 / 总体积”推进。
const bootEl = document.getElementById('boot');
const bootFill = document.getElementById('boot-fill');
const bootPct = document.getElementById('boot-pct');
const bootStage = document.getElementById('boot-stage');

const unsubscribeBoot = subscribeBootProgress(({ percent }) => {
  if (bootFill) bootFill.style.width = `${Math.max(2, percent)}%`;
  if (bootPct) bootPct.textContent = `${percent}%`;
  if (bootStage && percent >= 100) {
    // v15 P12 — default English; inline script in index.html only flips to zh when snow_rescue_locale==='zh'
    const en = (window as unknown as { __SR_BOOT_EN__?: boolean }).__SR_BOOT_EN__ === true;
    bootStage.textContent = en ? 'Entering rescue base…' : '正在进入救援基地…';
  }
});

function dismissBoot(): void {
  if (!bootEl || bootEl.dataset.hidden) return;
  bootEl.dataset.hidden = '1';
  bootEl.style.opacity = '0';
  bootEl.style.pointerEvents = 'none';
  window.setTimeout(() => bootEl.remove(), 520);
}

// v9: GLB model assets are preloaded before the first render so rigs can build synchronously.
// v15 P11: 启动只预加载第 1 章的地形骨架 + 雪地贴图（山脊两层共用）；其余章节进入关卡前由
//          ChapterAssets.ensureChapterAssets(chapterId) 增量加载，首包从 11.7MB 降到 ~6MB。
Promise.allSettled([
  preloadModels().catch((err) => console.error('[models] preload failed — falling back to legacy procedural rigs', err)),
  preloadBootChapterAssets(),
  preloadEnvAssets(),
]).finally(() => {
  unsubscribeBoot();
  createRoot(document.getElementById('root')!).render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>,
  );
  // 等 App 首帧（含 GameManager / 标题页初始化）绘制后再淡出启动层；1.5s 兜底，任何异常都不会把加载层留在屏幕上
  requestAnimationFrame(() => requestAnimationFrame(() => window.setTimeout(dismissBoot, 120)));
  window.setTimeout(dismissBoot, 1500);
});