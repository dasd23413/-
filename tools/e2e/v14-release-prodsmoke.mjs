// v14 release self-check — production build UI smoke (fresh save): all main screens + start L1, zero errors.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, process.env.V14_SHOT_DIR || 'docs/v14/release');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9361);
const URL = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
const clickText = async (page, txt) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => ((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')).includes(t)); if (b) { b.click(); return true; } return false; }, txt);

const report = { when: new Date().toISOString(), screens: [], l1: {}, perf: {}, errors: [], failed: [] };
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
page.on('pageerror', (e) => report.errors.push(e.message));
page.on('requestfailed', (r) => report.failed.push(r.url()));
page.on('response', (r) => { if (r.status() >= 400) report.failed.push(`${r.status()} ${r.url()}`); });
const t0 = Date.now();
await page.goto(URL, { waitUntil: 'networkidle2' });
await sleep(2500);
report.perf.domContentLoadedMs = await page.evaluate(() => Math.round(performance.getEntriesByType('navigation')[0]?.domContentLoadedEventEnd || 0));
report.perf.loadUntilTitleInteractiveMs = Date.now() - t0;
report.perf.jsHeapMB = await page.evaluate(() => Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576));

async function snap(name, label) {
  await page.screenshot({ path: path.join(OUT, name) });
  const ok = await page.evaluate(() => Boolean(document.querySelector('canvas') || document.body.innerText.length > 20));
  report.screens.push({ label, ok });
}
await snap('rel-prod-title.png', 'title');
for (const [btn, back, shot, label] of [['章节地图', '返回', 'rel-prod-map.png', 'map'], ['关卡选择', '返回', 'rel-prod-levels.png', 'levels'], ['车辆车库', '返回', 'rel-prod-garage.png', 'garage']]) {
  await clickText(page, btn); await sleep(900); await snap(shot, label);
  await clickText(page, back); await sleep(700);
}
await page.evaluate(() => document.querySelector('button[aria-label="设置"]')?.click()); await sleep(900); await snap('rel-prod-settings.png', 'settings');
await clickText(page, '返回'); await sleep(700);

// Start L1 on fresh save through real UI
await clickText(page, '关卡选择'); await sleep(900);
await clickText(page, '出勤'); await sleep(1200);
await snap('rel-prod-briefing.png', 'briefing');
let started = await clickText(page, '仍然强行出勤'); if (started) await sleep(400);
await clickText(page, '收到，出发'); if (!(await clickText(page, '收到，出发'))) await clickText(page, 'Copy that');
await sleep(4000);
await snap('rel-prod-play-L1.png', 'play-L1');
report.l1 = await page.evaluate(() => {
  const c = document.querySelector('canvas');
  const txt = document.body.innerText || '';
  return {
    canvas: Boolean(c),
    canvasSize: c ? [c.width, c.height] : null,
    hasHudHint: /出发|到达|任务|目标|剩余|D-?1|L1|#1/i.test(txt),
    textSample: txt.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 10),
  };
});
// rough fps over 2s via rAF
report.fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(f); else res(Math.round(n / 2)); }; requestAnimationFrame(f); }));
await page.screenshot({ path: path.join(OUT, 'rel-prod-play-L1.png') });
await ctx.close();
fs.writeFileSync(path.join(ROOT, 'docs/v14/release', 'g1-prod-smoke.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.disconnect();