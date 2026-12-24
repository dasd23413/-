import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, 'docs/v14/p4d');
const PORT = Number(process.env.CDP_PORT || 9351);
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
async function run(tab, lvl, slug, port) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto('http://127.0.0.1:3000/', { waitUntil: 'networkidle2' });
  await sleep(3200);
  await clickText(page, '关卡选择'); await sleep(600);
  await clickText(page, tab); await sleep(500);
  await page.evaluate((id) => { const b = document.querySelector(`[aria-label="#${id} 节点"]`); if (b) b.click(); }, lvl);
  await sleep(450);
  let started = await clickText(page, '出勤'); if (!started) started = await clickText(page, 'Deploy');
  await sleep(900);
  if (await clickText(page, '仍然强行出勤')) await sleep(400);
  await clickText(page, '收到，出发');
  await sleep(2600);
  const info = await page.evaluate(() => {
    const gm = window.__snowRescueDebug;
    const svs = gm?.world?.strandedVehicles || [];
    const sv = svs[0];
    if (!sv) return { n: 0 };
    const p = { x: sv.x, y: sv.group.position.y, z: sv.z };
    const dist = 10.5;
    gm.cameraOverride = { x: p.x + dist * 0.55, y: p.y + dist * 0.85, z: p.z + dist * 0.62, lx: p.x, ly: p.y + 1.3, lz: p.z };
    let meshes = 0, mats = new Set();
    sv.body.traverse((o) => { if (o.isMesh) { meshes++; const mm = Array.isArray(o.material) ? o.material : [o.material]; mm.forEach((m) => mats.add(m?.name || m?.type)); } });
    return { n: svs.length, kind: sv.kind, pos: [p.x, p.y, p.z], meshes, mats: [...mats], hz: sv.hazardLights.length };
  });
  console.log(slug, JSON.stringify(info));
  await sleep(500);
  await page.screenshot({ path: path.join(OUT, `p4d-wreck-${slug}.png`) });
  await ctx.close();
}
await run('Alpine Summit', 18, 'l18', PORT);
await run('Pine Valley', 1, 'l1', PORT);
await browser.disconnect();
console.log('DONE');