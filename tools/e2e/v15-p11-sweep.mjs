// v15 P11 sweep — enter all 20 levels (5 chapters × 4) in one zh session and verify each becomes playable
// with zero page/console errors, zero failed requests, and that chapters 2–5 each show the incremental
// chapter loading overlay the first time they are entered.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, 'docs/v15/p11');
const CDP_PORT = Number(process.env.CDP_PORT || 9361);
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHAPTERS = [
  { id: 1, tab: 'Pine Valley', levels: [1, 2, 3, 4] },
  { id: 2, tab: 'Frozen Pass', levels: [5, 6, 7, 8] },
  { id: 3, tab: 'Deep Forest', levels: [9, 10, 11, 12] },
  { id: 4, tab: 'Blizzard Ridge', levels: [13, 14, 15, 16] },
  { id: 5, tab: 'Alpine Summit', levels: [17, 18, 19, 20] },
];
const SAVE = {
  schemaVersion: 4, coins: 99999, xp: 0,
  unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'], selectedVehicleId: 'snowplow',
  vehicleUpgrades: {
    snowplow: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 },
    tow_truck: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 2 },
    tracked_rover: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 1 },
    snowmobile: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 4 },
  },
  ownedEquipment: ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'],
  equippedEquipment: ['heavy_winch', 'snow_chains', 'medical_kit'],
  baseUpgrades: { garageBay: 3, medicalStation: 3, suppliesDepot: 3 },
  unlockedLevel: 20, levelResults: {}, challengesDone: {}, totalRescues: 0, totalSnowCleared: 0,
  settings: {
    sfxVolume: 0.5, musicVolume: 0.3, ambientVolume: 0.4, sfxMuted: false, musicMuted: false, ambientMuted: false,
    cameraMode: 'chase', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: false,
    language: 'zh', subtitles: 'on', skipBriefing: false,
  },
};

const report = { when: new Date().toISOString(), levels: [], errors: [], failed: [], badStatus: [] };
const browser = await puppeteer.connect({
  browserURL: `http://127.0.0.1:${CDP_PORT}`,
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
});
const clickText = (page, txt) =>
  page.evaluate((t) => {
    const cands = [...document.querySelectorAll('button, [role="button"], a')];
    const b = cands.find((x) => !x.disabled && (((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')).includes(t)));
    if (b) { b.click(); return true; }
    return false;
  }, txt);
const clickAria = (page, txt) =>
  page.evaluate((t) => {
    const b = [...document.querySelectorAll('button[aria-label]')].find((x) => !x.disabled && (x.getAttribute('aria-label') || '').includes(t));
    if (b) { b.click(); return true; }
    return false;
  }, txt);
const clickByTitle = (page, txt) =>
  page.evaluate((t) => {
    const b = [...document.querySelectorAll('button[title]')].find((x) => !x.disabled && (x.getAttribute('title') || '').includes(t));
    if (b) { b.click(); return true; }
    return false;
  }, txt);

const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
let errMark = 0;
page.on('pageerror', (e) => report.errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') report.errors.push('[console] ' + m.text().slice(0, 240)); });
page.on('requestfailed', (r) => report.failed.push(r.url()));
page.on('response', (r) => { if (r.status() >= 400) report.badStatus.push(r.status() + ' ' + r.url()); });
await page.evaluateOnNewDocument((saveJson) => {
  try {
    if (!localStorage.getItem('snow_rescue_sim_save_v2')) {
      localStorage.setItem('snow_rescue_sim_save_v2', saveJson);
      localStorage.setItem('snow_rescue_locale', 'zh');
    }
  } catch { /* ignore */ }
}, JSON.stringify(SAVE));

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const b = document.getElementById('boot'); return (!b || b.dataset.hidden === '1'); }, { timeout: 90000 });
await page.waitForFunction(() => /立即出勤/.test(document.body.innerText || ''), { timeout: 30000 });
await sleep(800);

for (const ch of CHAPTERS) {
  let overlaySeenForChapter = false;
  for (const lvl of ch.levels) {
    const row = { level: lvl, chapter: ch.id, ok: false };
    errMark = report.errors.length;
    const t0 = Date.now();
    try {
      if (await clickText(page, '关卡选择')) await sleep(450);
      row.tab = await clickText(page, ch.tab); await sleep(350);
      row.node = await clickAria(page, `#${lvl} `); await sleep(300);
      row.deploy = await clickText(page, '出勤'); await sleep(450);
      if (await clickText(page, '仍然强行出勤')) await sleep(350);
      await page.waitForFunction(() => /收到，出发/.test(document.body.innerText || ''), { timeout: 8000 });
      if (lvl === 9) await page.screenshot({ path: path.join(OUT, 'p11-05-sweep-L9-briefing.png') });
      await clickText(page, '收到，出发');
      const tEnter = Date.now();
      let overlaySeen = false;
      while (Date.now() - tEnter < 30000) {
        const st = await page.evaluate(() => ({
          overlay: Boolean(document.querySelector('.sr-chapter-loading')),
          text: document.body.innerText || '',
          canvas: Boolean(document.querySelector('canvas')),
        }));
        if (st.overlay) overlaySeen = true;
        if (!st.overlay && st.canvas && st.text.includes('#' + lvl) && st.text.includes('手刹')) {
          row.ok = true;
          row.hud = st.text.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 5);
          break;
        }
        await sleep(150);
      }
      row.overlayOnEnter = overlaySeen;
      if (overlaySeen) overlaySeenForChapter = true;
      row.enterMs = Date.now() - tEnter;
      if (row.ok && (lvl === 9 || lvl === 13 || lvl === 20)) {
        await sleep(2500);
        await page.screenshot({ path: path.join(OUT, `p11-sweep-L${lvl}.png`) });
      }
      // exit: pause → back to title
      row.pause = await clickByTitle(page, '暂停'); await sleep(400);
      const exited = await clickText(page, '返回主菜单'); await sleep(500);
      if (!exited) row.exitError = 'no 返回主菜单 button';
      await page.waitForFunction(() => /立即出勤/.test(document.body.innerText || ''), { timeout: 8000 });
      await sleep(250);
    } catch (e) {
      row.error = String(e).slice(0, 200);
      try { await page.goto(BASE, { waitUntil: 'domcontentloaded' }); await sleep(1200); } catch { /* ignore */ }
    }
    row.totalMs = Date.now() - t0;
    row.newErrors = report.errors.length - errMark;
    report.levels.push(row);
    console.log(`L${lvl} ok=${row.ok} overlay=${row.overlayOnEnter} enter=${row.enterMs}ms err=${row.newErrors} ${row.error || ''}`);
  }
  report.levels.push({ chapterSummary: ch.id, overlaySeenForChapter });
}

const failedLevels = report.levels.filter((r) => r.level && !r.ok);
report.checks = {
  'all 20 levels playable': failedLevels.length === 0 && report.levels.filter((r) => r.level).length === 20,
  'chapters 2-5 showed first-entry loading overlay': [2, 3, 4, 5].every((id) => report.levels.some((r) => r.chapterSummary === id && r.overlaySeenForChapter)),
  'chapter 1 never shows loading overlay (preloaded)': report.levels.filter((r) => r.level && r.chapter === 1).every((r) => !r.overlayOnEnter),
  'zero page/console errors': report.errors.length === 0,
  'zero failed requests / HTTP >= 400': report.failed.length === 0 && report.badStatus.length === 0,
};
report.pass = Object.values(report.checks).every(Boolean);
fs.writeFileSync(path.join(OUT, 'sweep-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({ checks: report.checks, pass: report.pass, errors: report.errors.slice(0, 5), failed: report.failed.slice(0, 5), badStatus: report.badStatus.slice(0, 5), slowest: report.levels.filter((r) => r.level).sort((a, b) => b.totalMs - a.totalMs).slice(0, 4).map((r) => ({ level: r.level, totalMs: r.totalMs, enterMs: r.enterMs })) }, null, 2));
await ctx.close();
await browser.disconnect();
process.exit(report.pass ? 0 : 1);