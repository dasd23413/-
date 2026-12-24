// v14 P5 — in-mission look-up captures (cameraOverride only works while a mission is live):
// L13 (Ch4 night_clear → stars + aurora), same level with Ch5 night palette (aurora 1.0), L18 (Ch5 night blizzard white-out).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, process.env.V14_SHOT_DIR || 'docs/v14/p5');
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
async function shot(label, tab, lvl, fn) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle2' });
  await sleep(3200);
  await startLevel(page, tab, lvl);
  const dbg = await page.evaluate((fnSrc) => {
    const gm = window.__snowRescueDebug;
    // eslint-disable-next-line no-new-func
    if (fnSrc) new Function('gm', fnSrc)(gm);
    gm.cameraOverride = { x: 0, y: 8, z: 26, lx: 0, ly: 34, lz: -40 };
    return gm.getV14Debug();
  }, fn);
  await sleep(1300);
  await page.screenshot({ path: path.join(OUT, `p5-sky-${label}.png`) });
  console.log(`[sky2] ${label}:`, JSON.stringify(dbg.sky), 'postFx=', dbg.postFx.enabled, 'fog=', dbg.fogDensity?.toFixed?.(4));
  await ctx.close();
}
await shot('night-ch4-L13', 'Blizzard Ridge', 13, '');
await shot('aurora-ch5-palette', 'Blizzard Ridge', 13, "gm.applyWeather('night_clear', { settings: { graphicsQuality: 'high' } }, 5);");
await shot('blizzard-ch5-L18', 'Alpine Summit', 18, '');
await browser.disconnect();
console.log('SKY2 DONE errors=', errors.length, errors.slice(0, 3));