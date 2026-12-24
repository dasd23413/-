// P0 perf baseline probe: fps / draw calls / triangles for each chapter's opening level on a phone viewport.
// Run from a folder that has puppeteer-core installed (node_modules), e.g. %TEMP%\sr-e2e
//   node perf-probe.mjs
// Output: docs/baseline-perf.json + console table
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const SHOTS = 'C:/Users/14369/Doubao/chats/2026-12-21/new-chat-1/alpine-plow/docs/screenshots';
const OUT = 'C:/Users/14369/Doubao/chats/2026-12-21/new-chat-1/alpine-plow/docs/baseline-perf.json';
const URL = process.env.URL || 'http://localhost:3000/';
const KEY = 'snow_rescue_sim_save_v2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SAMPLE_MS = Number(process.env.SAMPLE_MS || 12000);

const save = {
  schemaVersion: 4, coins: 99999, xp: 5200,
  unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'],
  selectedVehicleId: 'snowplow',
  vehicleUpgrades: {
    snowplow: { engine: 3, tires: 3, blade: 3, winch: 3, antiSlip: 3, paintIndex: 0 },
    tow_truck: { engine: 5, tires: 5, blade: 4, winch: 5, antiSlip: 5, paintIndex: 0 },
    tracked_rover: { engine: 5, tires: 5, blade: 3, winch: 5, antiSlip: 5, paintIndex: 1 },
    snowmobile: { engine: 5, tires: 5, blade: 2, winch: 5, antiSlip: 5, paintIndex: 4 },
  },
  ownedEquipment: ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'],
  equippedEquipment: ['heavy_winch', 'snow_chains', 'search_light'],
  baseUpgrades: { garageBay: 3, medicalStation: 2, suppliesDepot: 2 },
  unlockedLevel: 20, levelResults: {}, totalRescues: 20, totalSnowCleared: 0,
  settings: {
    sfxVolume: 0.85, musicVolume: 0.45, ambientVolume: 0.55,
    sfxMuted: true, musicMuted: true, ambientMuted: true,
    cameraMode: 'iso_high', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: true,
  },
};

const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: false,
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  args: ['--window-size=420,900', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR:', e.message); });
await page.evaluateOnNewDocument((k, s) => {
  if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s));
}, KEY, save);

const clickByText = (text, contains = true) => page.evaluate((t, c) => {
  const el = Array.from(document.querySelectorAll('button')).find((b) => {
    const s = (b.innerText || '').replace(/\s+/g, ' ');
    return c ? s.includes(t) : s === t;
  });
  if (el) { el.click(); return true; }
  return false;
}, text, contains);

const out = { when: new Date().toISOString(), viewport: '390x844@2x', levels: [] };

await page.goto(URL, { waitUntil: 'networkidle2' });
await sleep(2200);
await page.screenshot({ path: `${SHOTS}/v9-baseline-title.png` });
await clickByText('车辆车库');
await sleep(2600);
await page.screenshot({ path: `${SHOTS}/v9-baseline-garage.png` });

const targets = [
  { chapter: 'Pine Valley', level: 1 },
  { chapter: 'Frozen Pass', level: 5 },
  { chapter: 'Deep Forest', level: 9 },
  { chapter: 'Blizzard Ridge', level: 13 },
  { chapter: 'Alpine Summit', level: 17 },
];

for (const t of targets) {
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(1800);
  await clickByText('关卡选择');
  await sleep(700);
  const tabOk = await clickByText(t.chapter);
  await sleep(900);
  const started = await page.evaluate((lv) => {
    const btns = Array.from(document.querySelectorAll('button')).filter((b) => (b.innerText || '').replace(/\s+/g, '').includes('出勤'));
    const probe = btns.map((b) => (b.parentElement?.parentElement?.innerText || '').includes('#' + lv));
    const idx = probe.indexOf(true);
    if (idx < 0) return false;
    btns[idx].click();
    return true;
  }, t.level);
  console.log(`[nav] chapter=${t.chapter} tab=${tabOk} level=#${t.level} started=${started}`);
  if (!started) { out.levels.push({ ...t, error: 'could not start' }); continue; }
  await sleep(2600);
  await page.screenshot({ path: `${SHOTS}/v9-baseline-l${t.level}.png` });

  // sample frames + renderer info while driving forward with gentle steering
  const res = await page.evaluate(async (ms) => {
    const gm = window.__snowRescueDebug;
    const frames = [];
    const calls = [];
    const tris = [];
    const t0 = performance.now();
    let last = t0;
    let steerT = 0;
    return await new Promise((resolve) => {
      const loop = (now) => {
        const dt = now - last;
        last = now;
        if (dt > 0 && dt < 1000) frames.push(dt);
        const info = gm?.renderer?.info?.render;
        if (info) { calls.push(info.calls); tris.push(info.triangles); }
        steerT = (now - t0) / 1000;
        if (gm?.setTouchInput) {
          gm.setTouchInput({ steer: Math.sin(steerT * 0.9) * 0.25, throttle: steerT < ms / 1000 - 600 ? 0.62 : 0, brake: 0 });
        }
        if (now - t0 < ms) requestAnimationFrame(loop);
        else {
          gm?.setTouchInput?.({ steer: 0, throttle: 0, brake: 0 });
          frames.sort((a, b) => a - b);
          const sum = frames.reduce((a, b) => a + b, 0);
          const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
          resolve({
            frames: frames.length,
            fpsAvg: +(1000 / (sum / Math.max(1, frames.length))).toFixed(1),
            frameP50: +frames[Math.floor(frames.length * 0.5)].toFixed(1),
            frameP95: +frames[Math.floor(frames.length * 0.95)].toFixed(1),
            frameMax: +frames[frames.length - 1].toFixed(1),
            callsAvg: Math.round(avg(calls)),
            callsMax: Math.max(...calls),
            trisAvg: Math.round(avg(tris)),
            trisMax: Math.max(...tris),
            renderer: gm?.renderer?.getContext?.()?.getParameter?.(gm.renderer.getContext().RENDERER) || '',
          });
        }
      };
      requestAnimationFrame(loop);
    });
  }, SAMPLE_MS);
  res.chapter = t.chapter; res.level = t.level;
  out.levels.push(res);
  console.log(`[perf] #${t.level} ${t.chapter}: fpsAvg=${res.fpsAvg} p50=${res.frameP50}ms p95=${res.frameP95}ms max=${res.frameMax}ms calls avg/max=${res.callsAvg}/${res.callsMax} tris avg/max=${res.trisAvg}/${res.trisMax} gpu=${res.renderer}`);
  await setInputZero(page);
}

async function setInputZero(p) {
  await p.evaluate(() => window.__snowRescueDebug?.setTouchInput?.({ steer: 0, throttle: 0, brake: 0 }));
}

out.errors = errors;
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
await browser.close();
console.log('PERF PROBE DONE ->', OUT, 'errors:', errors.length);