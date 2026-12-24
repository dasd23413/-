// v14 P0 baseline probe — five chapters: gameplay screenshot + perf sample (fps / draw calls / triangles).
// Run:  $env:NODE_PATH="$env:TEMP\sr-e2e\node_modules"; node tools/e2e/v14-p0-baseline.mjs
// Requires vite dev server on :3000 (or pass URL=...).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.SR_ROOT || path.resolve(HERE, '../..');
const OUT_DIR = path.join(ROOT, process.env.V14_SHOT_DIR || 'docs/v14/baseline');
fs.mkdirSync(OUT_DIR, { recursive: true });
const OUT = path.join(ROOT, process.env.V14_PERF_OUT || 'docs/v14/baseline-perf.json');
const PREFIX = process.env.V14_PREFIX || 'p5';
const LEVELS_FILTER = process.env.V14_LEVELS ? process.env.V14_LEVELS.split(',').map(Number) : null;
const URL = process.env.URL || 'http://127.0.0.1:3000/';
const KEY = 'snow_rescue_sim_save_v2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SAMPLE_MS = Number(process.env.SAMPLE_MS || 8000);

const save = {
  schemaVersion: 4, coins: 12480, xp: 5200,
  unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'], selectedVehicleId: 'snowplow',
  vehicleUpgrades: {
    snowplow: { engine: 4, tires: 3, blade: 4, winch: 3, antiSlip: 3, paintIndex: 0 },
    tow_truck: { engine: 5, tires: 5, blade: 4, winch: 5, antiSlip: 5, paintIndex: 0 },
    tracked_rover: { engine: 5, tires: 5, blade: 3, winch: 5, antiSlip: 5, paintIndex: 1 },
    snowmobile: { engine: 5, tires: 5, blade: 2, winch: 5, antiSlip: 5, paintIndex: 4 },
  },
  ownedEquipment: ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'],
  equippedEquipment: ['heavy_winch', 'snow_chains', 'search_light', 'medical_kit'],
  baseUpgrades: { garageBay: 2, medicalStation: 1, suppliesDepot: 1 },
  unlockedLevel: 20, levelResults: {}, totalRescues: 6, totalSnowCleared: 0,
  settings: { sfxVolume: 0.85, musicVolume: 0.45, ambientVolume: 0.55, sfxMuted: true, musicMuted: true, ambientMuted: true, cameraMode: 'chase', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: true, language: 'zh', subtitles: 'on', skipBriefing: true },
};

const CHAPTERS = [
  { ch: 1, tab: 'Pine Valley', lvl: 1, slug: 'ch1-pine-valley' },
  { ch: 2, tab: 'Frozen Pass', lvl: 5, slug: 'ch2-frozen-pass' },
  { ch: 3, tab: 'Deep Forest', lvl: 9, slug: 'ch3-deep-forest' },
  { ch: 4, tab: 'Blizzard Ridge', lvl: 14, slug: 'ch4-blizzard-ridge' },
  { ch: 5, tab: 'Alpine Summit', lvl: 18, slug: 'ch5-alpine-summit' },
].filter((c) => !LEVELS_FILTER || LEVELS_FILTER.includes(c.lvl));

const CDP_PORT = Number(process.env.CDP_PORT || 9334);
const profDir = path.join(process.env.TEMP || '.', `sr-e2e-edge-prof-${CDP_PORT}`);
fs.rmSync(profDir, { recursive: true, force: true });
let edgeProc = null;
try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(1200) }); if (!r.ok) throw 0; }
catch {
  edgeProc = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless', `--remote-debugging-port=${CDP_PORT}`, '--no-first-run', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--user-data-dir=${profDir}`, 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { await sleep(400); try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`, { signal: AbortSignal.timeout(1000) }); if (r.ok) break; } catch { /* retry */ } }
}
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${CDP_PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });

const clickText = async (page, txt) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('button')].find((x) => ((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')).includes(t));
  if (b) { b.click(); return (b.textContent || '').trim().slice(0, 20); } return false;
}, txt);

async function startLevel(page, cfg) {
  await clickText(page, '关卡选择'); await sleep(600);
  await clickText(page, cfg.tab); await sleep(500);
  await page.evaluate((id) => { const b = document.querySelector(`[aria-label="#${id} 节点"]`); if (b) b.click(); }, cfg.lvl);
  await sleep(450);
  let started = await clickText(page, '出勤');
  if (!started) started = await clickText(page, 'Deploy');
  await sleep(900);
  if (await clickText(page, '仍然强行出勤')) await sleep(400);
  await clickText(page, '收到，出发');
  await sleep(2400);
  return started;
}

const out = { when: new Date().toISOString(), viewport: '390x844@2x', levels: [], errors: [] };
for (const cfg of CHAPTERS) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { out.errors.push(e.message); console.log('PAGEERROR:', e.message); });
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(3200);
  const started = await startLevel(page, cfg);
  if (!started) { out.levels.push({ ...cfg, error: 'could not start' }); await ctx.close(); continue; }
  await page.evaluate(() => window.__snowRescueDebug.setTouchInput({ throttle: 0.85, steer: 0 }));
  await sleep(1500);
  await page.screenshot({ path: path.join(OUT_DIR, `${PREFIX}-${cfg.slug}-l${cfg.lvl}.png`) });
  const res = await page.evaluate(async (ms) => {
    const gm = window.__snowRescueDebug;
    const frames = [], calls = [], tris = [];
    const t0 = performance.now(); let last = t0;
    return await new Promise((resolve) => {
      const loop = (now) => {
        const dt = now - last; last = now;
        if (dt > 0 && dt < 1000) frames.push(dt);
        const info = gm?.renderer?.info?.render;
        if (info) { calls.push(info.calls); tris.push(info.triangles); }
        gm?.setTouchInput?.({ steer: Math.sin((now - t0) / 1000 * 0.9) * 0.25, throttle: 0.85, brake: 0 });
        if (now - t0 < ms) requestAnimationFrame(loop);
        else {
          gm?.setTouchInput?.({ steer: 0, throttle: 0, brake: 0 });
          frames.sort((a, b) => a - b);
          const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
          const pct = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
          resolve({
            fpsAvg: +(1000 / avg(frames)).toFixed(1),
            frameP50: +pct(frames, 0.5).toFixed(1), frameP95: +pct(frames, 0.95).toFixed(1), frameMax: +frames[frames.length - 1].toFixed(1),
            callsAvg: Math.round(avg(calls)), callsMax: Math.max(...calls),
            trisAvg: Math.round(avg(tris)), trisMax: Math.max(...tris),
            renderer: (() => { try { const gl = gm.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch { return ''; } })(),
            routeLength: gm.world?.getLayoutStats?.()?.routeLengthM ?? gm.world?.routeLength ?? null,
            layoutStats: gm.world?.getLayoutStats?.() ?? null, terrain: gm.world?.getTerrainAssetStats?.() ?? null, env: gm.world?.getEnvRuntimeStats?.() ?? null, v14: gm.getV14Debug?.() ?? null,
          });
        }
      };
      requestAnimationFrame(loop);
    });
  }, SAMPLE_MS);
  const row = { ...cfg, ...res };
  out.levels.push(row);
  console.log(`[perf] ch${cfg.ch} L${cfg.lvl}: fps=${res.fpsAvg} p50=${res.frameP50} p95=${res.frameP95} calls=${res.callsAvg}/${res.callsMax} tris=${res.trisAvg}/${res.trisMax} route=${res.routeLength} sky=${JSON.stringify(res.v14?.sky)}`);
  await ctx.close();
}

// --- v14 P5: extra title-screen captures for aurora (Ch5 night) + dusk (Ch5 day) + night Ch1 ---
for (const [label, weather, chapter] of [['night-ch5', 'night_clear', 5], ['dusk-ch5', 'day_clear', 5], ['night-ch1', 'night_clear', 1]]) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { out.errors.push(e.message); console.log('PAGEERROR:', e.message); });
  await page.evaluateOnNewDocument((k, s) => { localStorage.setItem(k, JSON.stringify(s)); }, KEY, save);
  await page.goto(URL, { waitUntil: 'networkidle2' });
  await sleep(3400);
  const dbg = await page.evaluate((w, ch) => {
    const gm = window.__snowRescueDebug;
    gm.applyWeather(w, { settings: { graphicsQuality: 'high' } }, ch);
    gm.cameraOverride = { x: 34, y: 26, z: 46, lx: 0, ly: 26, lz: -20 };
    return gm.getV14Debug();
  }, weather, chapter);
  await sleep(1400);
  await page.screenshot({ path: path.join(OUT_DIR, `${PREFIX}-${label}.png`) });
  console.log(`[sky] ${label}:`, JSON.stringify(dbg.sky), 'postFx=', dbg.postFx.enabled, 'layers=', JSON.stringify(dbg.snowLayers));
  await ctx.close();
}
out.errors = out.errors;
fs.writeFileSync(OUT, JSON.stringify(out, null, 2));
await browser.disconnect();
if (edgeProc) { try { edgeProc.kill(); } catch { /* ignore */ } }
console.log('P5 SKY DONE ->', OUT);
process.exit(0);



