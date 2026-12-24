// v14 P6 — chase-view captures of vehicle FX while actually driving:
// L13 (Ch4 night_clear → headlight beam cones), L15 (Ch4 night_blizzard → beams in blizzard, snow cap growth),
// L18 (Ch5 blizzard day → snow spray / tire tracks / volumetric beam faint).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, process.env.V14_SHOT_DIR || 'docs/v14/p6');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9361);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEY = 'snow_rescue_sim_save_v2';
const save = {
  schemaVersion: 4, coins: 12480, xp: 5200,
  unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'], selectedVehicleId: 'snowplow',
  vehicleUpgrades: { snowplow: { engine: 4, tires: 3, blade: 4, winch: 3, antiSlip: 3, paintIndex: 0 }, tow_truck: { engine: 5, tires: 5, blade: 4, winch: 5, antiSlip: 5, paintIndex: 0 }, tracked_rover: { engine: 5, tires: 5, blade: 3, winch: 5, antiSlip: 5, paintIndex: 1 }, snowmobile: { engine: 5, tires: 5, blade: 2, winch: 5, antiSlip: 5, paintIndex: 4 } },
  ownedEquipment: ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'],
  equippedEquipment: ['heavy_winch', 'snow_chains', 'search_light', 'medical_kit'],
  baseUpgrades: { garageBay: 2, medicalStation: 1, suppliesDepot: 1 },
  unlockedLevel: 20, levelResults: {}, totalRescues: 6, totalSnowCleared: 0,
  settings: { sfxVolume: 0.85, musicVolume: 0.45, ambientVolume: 0.55, sfxMuted: true, musicMuted: true, ambientMuted: true, cameraMode: 'chase', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: true, language: 'zh', subtitles: 'on', skipBriefing: true },
};
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
const clickText = async (page, txt) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => ((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')).includes(t)); if (b) { b.click(); return true; } return false; }, txt);
async function startLevel(page, tab, lvl) {
  await clickText(page, '关卡选择'); await sleep(600);
  await clickText(page, tab); await sleep(500);
  await page.evaluate((id) => { const b = document.querySelector(`[aria-label="#${id} 节点"]`); if (b) b.click(); }, lvl);
  await sleep(450);
  let started = await clickText(page, '出勤'); if (!started) started = await clickText(page, 'Deploy');
  await sleep(900);
  if (await clickText(page, '仍然强行出勤')) await sleep(400);
  await clickText(page, '收到，出发');
  await sleep(2600);
}
const errors = [];
const report = [];
async function run(label, tab, lvl, driveMs, palette) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle2' });
  await sleep(3200);
  await startLevel(page, tab, lvl);
  if (palette) { await page.evaluate((p) => { const gm = window.__snowRescueDebug; gm.applyWeather(p, { settings: { graphicsQuality: 'high' } }, 4); }, palette); await sleep(700); }
  const before = await page.evaluate(() => window.__snowRescueDebug.getV14Debug().vehicleFx);
  await page.keyboard.down('w');
  let mid = null;
  if (driveMs > 2500) { await sleep(Math.floor(driveMs / 2)); mid = await page.evaluate(() => window.__snowRescueDebug.getV14Debug().vehicleFx); await sleep(driveMs - Math.floor(driveMs / 2)); }
  else await sleep(driveMs);
  await page.screenshot({ path: path.join(OUT, `p6-drive-${label}.png`) });
  await page.keyboard.up('w');
  const after = await page.evaluate(() => window.__snowRescueDebug.getV14Debug().vehicleFx);
  report.push({ label, before, mid, after });
  console.log(`[p6] ${label}: before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
  await ctx.close();
}
await run('day-pine-L1', 'Pine Valley', 1, 5200, null);
await run('night-L13-ch4', 'Blizzard Ridge', 13, 3200, null);
await run('night-blizzard-L15', 'Blizzard Ridge', 15, 3600, null);
await run('day-blizzard-L18', 'Alpine Summit', 18, 3600, null);
await browser.disconnect();
fs.writeFileSync(path.join(ROOT, 'docs/v14/p6-vehicle-fx.json'), JSON.stringify({ when: new Date().toISOString(), report, errors }, null, 2));
console.log('P6 VEHICLE DONE errors=', errors.length, errors.slice(0, 3));