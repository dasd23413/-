// v15 P12 — fresh-profile check: no localStorage => default English (boot overlay + title + settings),
// then switch to 中文 in Settings and reload to confirm the boot layer flips to Chinese.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, 'docs/v15/p12');
fs.mkdirSync(OUT, { recursive: true });
const CDP_PORT = Number(process.env.CDP_PORT || 9361);
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CJK = /[\u4e00-\u9fff]/;

const browser = await puppeteer.connect({
  browserURL: `http://127.0.0.1:${CDP_PORT}`,
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text().slice(0, 200)); });
const report = { when: new Date().toISOString(), fresh: {}, switchedZh: {}, errors };

// 1) fresh profile: capture the static boot overlay text before the app mounts (throttled so it stays visible)
const cdp = await page.createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 450 * 1024, uploadThroughput: 200 * 1024 });
const nav = page.goto(BASE, { waitUntil: 'domcontentloaded' }).catch(() => {});
const bootFresh = [];
const t0 = Date.now();
while (Date.now() - t0 < 20000) {
  try {
    const s = await page.evaluate(() => {
      if (document.readyState === 'loading') return null;
      const b = document.getElementById('boot');
      if (!b || b.dataset.hidden === '1') return null;
      return {
        lang: document.documentElement.lang,
        title: (b.querySelector('.boot__title')?.textContent || '').trim(),
        subtitle: (b.querySelector('.boot__subtitle')?.textContent || '').trim(),
        stage: (document.getElementById('boot-stage')?.textContent || '').trim(),
        tip: (b.querySelector('.boot__tip')?.textContent || '').trim(),
        bootEn: window.__SR_BOOT_EN__,
      };
    });
    if (s && !bootFresh.some((x) => x.stage === s.stage)) {
      bootFresh.push(s);
      if (bootFresh.length === 1) await page.screenshot({ path: path.join(OUT, 'p12-01-boot-fresh-en.png') }).catch(() => {});
    }
  } catch { /* navigating */ }
  await sleep(120);
  if (bootFresh.length >= 2) break;
}
await nav;
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await page.waitForFunction(() => { const b = document.getElementById('boot'); return (!b || b.dataset.hidden === '1'); }, { timeout: 90000 });
await page.waitForFunction(() => /deploy · stage|立即出勤/i.test(document.body.innerText || ''), { timeout: 30000 });
await sleep(1500);
report.fresh.boot = bootFresh;
report.fresh.bootCjk = CJK.test(bootFresh.map((x) => Object.values(x).join(' ')).join(' '));
report.fresh.title = (await page.evaluate(() => document.body.innerText)).split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 10);
report.fresh.titleCjk = [...new Set(report.fresh.title.join(' ').match(/[\u4e00-\u9fff]+/g) || [])];
report.fresh.localeStorage = await page.evaluate(() => localStorage.getItem('snow_rescue_locale'));
report.fresh.savedLanguage = await page.evaluate(() => {
  try { return JSON.parse(localStorage.getItem('snow_rescue_sim_save_v2') || '{}').settings?.language; } catch { return null; }
});
await page.screenshot({ path: path.join(OUT, 'p12-02-title-fresh-en.png') });

// 2) switch to 中文 in Settings -> title becomes Chinese -> reload shows Chinese boot layer
await page.evaluate(() => document.querySelector('button[aria-label="Settings"], button[aria-label="设置"]')?.click());
await sleep(900);
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '中文');
  if (b) b.click();
});
await sleep(700);
await page.screenshot({ path: path.join(OUT, 'p12-03-settings-zh.png') });
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /Back|返回/.test(x.textContent || '')); if (b) b.click(); });
await sleep(800);
report.switchedZh.title = (await page.evaluate(() => document.body.innerText)).split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 8);
report.switchedZh.localeStorage = await page.evaluate(() => localStorage.getItem('snow_rescue_locale'));
report.switchedZh.savedLanguage = await page.evaluate(() => {
  try { return JSON.parse(localStorage.getItem('snow_rescue_sim_save_v2') || '{}').settings?.language; } catch { return null; }
});
await page.screenshot({ path: path.join(OUT, 'p12-04-title-switched-zh.png') });
const cdp2 = await page.createCDPSession();
await cdp2.send('Network.enable');
await cdp2.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 450 * 1024, uploadThroughput: 200 * 1024 });
const nav2 = page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
const bootZh = [];
const t1 = Date.now();
while (Date.now() - t1 < 20000) {
  try {
    const s = await page.evaluate(() => {
      if (document.readyState === 'loading') return null;
      const b = document.getElementById('boot');
      if (!b || b.dataset.hidden === '1') return null;
      return {
        title: (b.querySelector('.boot__title')?.textContent || '').trim(),
        subtitle: (b.querySelector('.boot__subtitle')?.textContent || '').trim(),
        stage: (document.getElementById('boot-stage')?.textContent || '').trim(),
        tip: (b.querySelector('.boot__tip')?.textContent || '').trim(),
        bootEn: window.__SR_BOOT_EN__,
      };
    });
    if (s && !bootZh.some((x) => x.stage === s.stage)) {
      bootZh.push(s);
      if (bootZh.length === 1) await page.screenshot({ path: path.join(OUT, 'p12-05-boot-zh.png') }).catch(() => {});
    }
  } catch { /* navigating */ }
  await sleep(120);
  if (bootZh.length >= 2) break;
}
await nav2;
await cdp2.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
report.switchedZh.boot = bootZh;

// Brand wordmark 雪地救援模拟器 is baked into the title SVG logo (EN tagline sits right below) — by-design exemption.
report.fresh.titleCjkExempt = ['雪地救援模拟器'];
report.fresh.titleCjkReal = report.fresh.titleCjk.filter((x) => !report.fresh.titleCjkExempt.includes(x));
report.checks = {
  'fresh: html lang=en + boot overlay English (bootEn flag true)': bootFresh.length > 0 && bootFresh.every((x) => x.bootEn === true && x.lang === 'en' && /SNOW RESCUE/.test(x.title) && !CJK.test(x.title + x.subtitle + x.stage + x.tip)),
  'fresh: saved default language = en, locale storage not written yet': report.fresh.savedLanguage === 'en' && report.fresh.localeStorage === null,
  'fresh: title screen English (no CJK outside brand-wordmark exemption)': report.fresh.titleCjkReal.length === 0,
  'switch zh: save + locale storage become zh': report.switchedZh.savedLanguage === 'zh' && report.switchedZh.localeStorage === 'zh',
  'switch zh: boot overlay flips to Chinese (title 雪地救援 / stage 正在准备救援装备…)': bootZh.length > 0 && bootZh.every((x) => x.bootEn === false && /雪地救援/.test(x.title) && CJK.test(x.stage)),
  'no page/console errors': errors.length === 0,
};
report.pass = Object.values(report.checks).every(Boolean);
fs.writeFileSync(path.join(OUT, 'default-en-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify(report, null, 2));
await ctx.close();
await browser.disconnect();
process.exit(report.pass ? 0 : 1);