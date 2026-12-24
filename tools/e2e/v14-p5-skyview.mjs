// v14 P5 — sky-dome look-up captures: aurora (Ch5 night / dusk), star field, night Ch1, blizzard white-out.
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
  vehicleUpgrades: { snowplow: { engine: 4, tires: 3, blade: 4, winch: 3, antiSlip: 3, paintIndex: 0 } },
  ownedEquipment: [], equippedEquipment: [], baseUpgrades: { garageBay: 2, medicalStation: 1, suppliesDepot: 1 },
  unlockedLevel: 20, levelResults: {}, totalRescues: 6, totalSnowCleared: 0,
  settings: { sfxVolume: 0.85, musicVolume: 0.45, ambientVolume: 0.55, sfxMuted: true, musicMuted: true, ambientMuted: true, cameraMode: 'chase', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: true, language: 'zh', subtitles: 'on', skipBriefing: true },
};

const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
const errors = [];
for (const [label, weather, chapter] of [
  ['aurora-ch5-night', 'night_clear', 5],
  ['dusk-ch5', 'day_clear', 5],
  ['night-ch3', 'night_clear', 3],
  ['day-ch1', 'day_clear', 1],
  ['blizzard-ch4', 'blizzard', 4],
]) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle2' });
  await sleep(3300);
  const dbg = await page.evaluate((w, ch) => {
    const gm = window.__snowRescueDebug;
    gm.applyWeather(w, { settings: { graphicsQuality: 'high' } }, ch);
    // low camera near the ground looking up at the sky dome above the horizon
    gm.cameraOverride = { x: 0, y: 6, z: 30, lx: 0, ly: 34, lz: -42 };
    return gm.getV14Debug();
  }, weather, chapter);
  await sleep(1200);
  await page.screenshot({ path: path.join(OUT, `p5-sky-${label}.png`) });
  console.log(`[skyview] ${label}:`, JSON.stringify(dbg.sky), 'postFx=', dbg.postFx.enabled);
  await ctx.close();
}
await browser.disconnect();
console.log('SKYVIEW DONE errors=', errors.length, errors.slice(0, 3));