// v14 P7 — final UI/localization capture + 20-level boot smoke + safe-area checks.
// Env: SR_ROOT, V14_SHOT_DIR (relative), V14_OUT (relative json), CDP_PORT
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, process.env.V14_SHOT_DIR || 'docs/v14/p7');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9361);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'snow_rescue_sim_save_v2';
const baseSave = (lang = 'zh') => ({
  schemaVersion: 4, coins: 12480, xp: 5200,
  unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'], selectedVehicleId: 'snowplow',
  vehicleUpgrades: { snowplow: { engine: 4, tires: 3, blade: 4, winch: 3, antiSlip: 3, paintIndex: 0 }, tow_truck: { engine: 5, tires: 5, blade: 4, winch: 5, antiSlip: 5, paintIndex: 0 }, tracked_rover: { engine: 5, tires: 5, blade: 3, winch: 5, antiSlip: 5, paintIndex: 1 }, snowmobile: { engine: 5, tires: 5, blade: 2, winch: 5, antiSlip: 5, paintIndex: 4 } },
  ownedEquipment: ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'],
  equippedEquipment: ['heavy_winch', 'snow_chains', 'search_light', 'medical_kit'],
  baseUpgrades: { garageBay: 2, medicalStation: 1, suppliesDepot: 1 },
  unlockedLevel: 20, levelResults: {}, totalRescues: 6, totalSnowCleared: 0,
  settings: { sfxVolume: 0.85, musicVolume: 0.45, ambientVolume: 0.55, sfxMuted: true, musicMuted: true, ambientMuted: true, cameraMode: 'chase', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: true, language: lang, subtitles: 'on', skipBriefing: true },
});
const CHAPTER_TABS = ['Pine Valley', 'Frozen Pass', 'Deep Forest', 'Blizzard Ridge', 'Alpine Summit'];
const CH_LEVELS = [[1, 5, 9, 13, 18], ['Pine Valley', 'Frozen Pass', 'Deep Forest', 'Blizzard Ridge', 'Alpine Summit']];
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
const clickText = async (page, txt) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => ((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')).includes(t)); if (b) { b.click(); return true; } return false; }, txt);
async function newPage(save, vp) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  if (vp) await page.setViewport(vp);
  const errors = []; const failed = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('requestfailed', (r) => failed.push(r.url()));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle2' });
  await sleep(3000);
  return { ctx, page, errors, failed };
}
async function startLevel(page, tab, lvl) {
  await clickText(page, '关卡选择'); await sleep(600);
  await clickText(page, tab); await sleep(500);
  await page.evaluate((id) => { const b = document.querySelector(`[aria-label="#${id} 节点"]`); if (b) b.click(); }, lvl);
  await sleep(450);
  let started = await clickText(page, '出勤'); if (!started) started = await clickText(page, 'Deploy');
  await sleep(900);
  if (await clickText(page, '仍然强行出勤')) await sleep(400);
  await clickText(page, '收到，出发'); if (!(await clickText(page, '收到，出发'))) await clickText(page, 'Copy that');
  await sleep(2600);
}
const report = { when: new Date().toISOString(), ui: [], fonts: {}, levels: [], safeArea: [], errors: [], failed: [] };

// ---------- 1) UI screens (zh) ----------
{
  const { ctx, page, errors, failed } = await newPage(baseSave('zh'));
  await page.screenshot({ path: path.join(OUT, 'p7-ui-title.png') });
  await clickText(page, '章节地图'); await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'p7-ui-map.png') });
  await clickText(page, '返回'); await sleep(700);
  await clickText(page, '关卡选择'); await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'p7-ui-levels.png') });
  await clickText(page, '返回'); await sleep(700);
  await clickText(page, '车辆车库'); await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'p7-ui-garage.png') });
  await clickText(page, '返回'); await sleep(700);
  await page.evaluate(() => document.querySelector('button[aria-label="设置"]')?.click()); await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'p7-ui-settings.png') });
  const fonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      outfit700: document.fonts.check('700 16px Outfit'),
      outfit900: document.fonts.check('900 16px Outfit'),
      jakarta600: document.fonts.check('600 16px "Plus Jakarta Sans"'),
      loaded: [...document.fonts].map((f) => `${f.family}:${f.weight}:${f.status}`),
    };
  });
  report.fonts = fonts;
  report.errors.push(...errors); report.failed.push(...failed);
  await ctx.close();
}

// ---------- 2) English UI screens ----------
{
  const { ctx, page, errors, failed } = await newPage(baseSave('en'));
  await page.screenshot({ path: path.join(OUT, 'p7-ui-title-en.png') });
  await clickText(page, 'Stages'); await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'p7-ui-levels-en.png') });
  await ctx.close();
  report.errors.push(...errors); report.failed.push(...failed);
}

// ---------- 3) 20-level boot smoke (zh) ----------
{
  const { ctx, page, errors, failed } = await newPage(baseSave('zh'));
  for (let id = 1; id <= 20; id++) {
    const ch = Math.floor((id - 1) / 4);
    await startLevel(page, CHAPTER_TABS[ch], id);
    const info = await page.evaluate(() => {
      const gm = window.__snowRescueDebug;
      const v = gm?.getV14Debug?.();
      return {
        levelId: gm?.sim?.level?.id ?? gm?.currentLevelId ?? null,
        chapter: gm?.currentChapter ?? null,
        fx: v?.vehicleFx ?? null,
      };
    });
    report.levels.push({ id, ...info, errors: errors.length });
    if (id === 1 || id === 5 || id === 9 || id === 13 || id === 18) {
      await page.screenshot({ path: path.join(OUT, `p7-play-L${id}.png`) });
    }
    // back to title via pause menu exit
    await page.evaluate(() => document.querySelector('button[title*="暂停"]')?.click()); await sleep(700);
    await clickText(page, '返回主菜单'); await sleep(1100);
  }
  report.errors.push(...errors); report.failed.push(...failed);
  await ctx.close();
}

// ---------- 4) safe-area widths 390 / 412 / 430 ----------
for (const w of [390, 412, 430]) {
  const { ctx, page, errors } = await newPage(baseSave('zh'), { width: w, height: Math.round(w * 2.164), deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await clickText(page, '关卡选择'); await sleep(800);
  const m = await page.evaluate(() => {
    const el = document.querySelector('.sr-safe-top');
    const btn = [...document.querySelectorAll('button')].filter((b) => b.textContent?.includes('出勤'))[0];
    const r = btn?.getBoundingClientRect();
    const over = [...document.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < -1 || b.right > window.innerWidth + 1); }).length;
    return { width: window.innerWidth, height: window.innerHeight, safeTopPad: el ? getComputedStyle(el).paddingTop : null, departBottom: r ? +(window.innerHeight - r.bottom).toFixed(1) : null, overflowEls: over };
  });
  report.safeArea.push(m);
  await page.screenshot({ path: path.join(OUT, `p7-safe-${w}.png`) });
  report.errors.push(...errors);
  await ctx.close();
}

await browser.disconnect();
fs.writeFileSync(path.join(ROOT, process.env.V14_OUT || 'docs/v14/p7-final.json'), JSON.stringify(report, null, 2));
console.log('P7 DONE', JSON.stringify({ fonts: report.fonts.outfit700 + '/' + report.fonts.jakarta600, levels: report.levels.length, badLevels: report.levels.filter((l) => l.levelId !== l.id).map((l) => l.id), safe: report.safeArea, errors: report.errors.length, failed: report.failed.slice(0, 5) }));