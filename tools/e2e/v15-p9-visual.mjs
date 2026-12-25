// v15 P9 — 实机画面整改验收：6 个代表关卡（白天 / 冰湖 / 深林 / 夜雪道 / 暴风雪 / 山顶暴风雪）竖屏截图 + 控制台错误收集
// Env: SR_ROOT, P9_SHOT_DIR (relative), P9_OUT (relative json), CDP_PORT, P9_BASE
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, process.env.P9_SHOT_DIR || 'docs/v15/p9');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9361);
const BASE = process.env.P9_BASE || 'http://127.0.0.1:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'snow_rescue_sim_save_v2';
const save = {
  schemaVersion: 4, coins: 12480, xp: 5200,
  unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'], selectedVehicleId: 'snowplow',
  vehicleUpgrades: { snowplow: { engine: 4, tires: 3, blade: 4, winch: 3, antiSlip: 3, paintIndex: 0 }, tow_truck: { engine: 5, tires: 5, blade: 4, winch: 5, antiSlip: 4, paintIndex: 0 }, tracked_rover: { engine: 4, tires: 4, blade: 5, winch: 4, antiSlip: 5, paintIndex: 0 }, snowmobile: { engine: 4, tires: 4, blade: 3, winch: 3, antiSlip: 4, paintIndex: 0 } },
  ownedEquipment: ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'],
  equippedEquipment: ['heavy_winch', 'snow_chains', 'search_light', 'medical_kit'],
  baseUpgrades: { garageBay: 2, medicalStation: 1, suppliesDepot: 1 },
  unlockedLevel: 20, levelResults: {}, totalRescues: 6, totalSnowCleared: 0,
  settings: { sfxVolume: 0.85, musicVolume: 0.45, ambientVolume: 0.55, sfxMuted: true, musicMuted: true, ambientMuted: true, cameraMode: 'chase', showMinimap: true, subtitles: 'on', language: 'zh', graphicsQuality: 'high', unlockAllLevels: false, skipBriefing: false, largeControls: false, autoThrottle: false },
};
const CHAPTER_TABS = ['Pine Valley', 'Frozen Pass', 'Deep Forest', 'Blizzard Ridge', 'Alpine Summit'];
const SHOTS = [1, 5, 9, 13, 15, 18];
const clickText = async (page, txt) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('button')].find((x) => ((x.textContent || '') + (x.getAttribute('aria-label') || '')).includes(t));
  if (b) { b.click(); return true; } return false;
}, txt);

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
const report = { when: new Date().toISOString(), base: BASE, shots: [], errors: [], failed: [] };
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
const errors = []; const failed = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
page.on('requestfailed', (r) => failed.push(r.url()));
page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 30000 });
await sleep(3500);

for (const id of SHOTS) {
  const ch = Math.floor((id - 1) / 4);
  await clickText(page, '关卡选择'); await sleep(700);
  await clickText(page, CHAPTER_TABS[ch]); await sleep(550);
  await page.evaluate((n) => { const b = document.querySelector(`[aria-label="#${n} 节点"]`); if (b) b.click(); }, id);
  await sleep(500);
  let started = await clickText(page, '出勤'); if (!started) started = await clickText(page, 'Deploy');
  await sleep(1000);
  if (await clickText(page, '仍然强行出勤')) await sleep(450);
  await clickText(page, '收到，出发'); if (!(await clickText(page, '收到，出发'))) await clickText(page, 'Copy that');
  await sleep(3200);
  const name = `p9-play-L${id}.png`;
  await page.screenshot({ path: path.join(OUT, name) });
  report.shots.push({ id, file: name, errors: errors.length });
  await page.evaluate(() => document.querySelector('button[title*="暂停"]')?.click()); await sleep(800);
  await clickText(page, '返回主菜单'); await sleep(1300);
}
report.errors.push(...errors); report.failed.push(...failed);
await ctx.close();
await browser.disconnect();
fs.writeFileSync(path.join(ROOT, process.env.P9_OUT || 'docs/v15/p9-visual.json'), JSON.stringify(report, null, 2));
console.log('P9 DONE', JSON.stringify({ shots: report.shots.length, errors: errors.length, failed: failed.length }));
