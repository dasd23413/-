// v15 P11 E2E — (A) boot only loads chapter-1 terrain/snow, (B) entering chapter 2 shows the incremental
// chapter loading overlay and fetches only chapter-2 terrain/snow, (C) English mode has zero CJK across
// title/settings/stages/map/garage(5 tabs)/briefing/in-game HUD, and the boot overlay follows the saved language.
// Usage: SR_ROOT=<repo> node p11-e2e.mjs   (expects vite preview on :4173 and CDP Edge on :9361)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, 'docs/v15/p11');
fs.mkdirSync(OUT, { recursive: true });
const CDP_PORT = Number(process.env.CDP_PORT || 9361);
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CJK = /[\u4e00-\u9fff]/;

const report = { when: new Date().toISOString(), url: BASE, phases: {}, errors: [], failed: [], badStatus: [] };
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

const cjkOf = (s) => [...new Set(((s || '').match(/[\u4e00-\u9fff]+/g) || []))];
const lines = (page, n = 16) =>
  page.evaluate((k) => (document.body.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, k), n);
const resList = (page) =>
  page.evaluate(() =>
    performance.getEntriesByType('resource').map((r) => ({
      name: r.name,
      transfer: r.transferSize || 0,
      decoded: r.decodedBodySize || 0,
    })),
  );
const summarize = (list) => {
  const terrain = list.filter((r) => /\/models\/terrain\/(?!tex\/)[a-z_]+\.glb/.test(r.name)).map((r) => r.name.split('/').pop());
  const snow = [...new Set(list.filter((r) => /snow_c(\d+)/.test(r.name)).map((r) => 'c' + r.name.match(/snow_c(\d+)/)[1]))];
  const cats = ['js', 'css', 'html', 'terrainGlb', 'snowTex', 'envGlb', 'vehicles', 'upgrades', 'equipment', 'characters', 'other'];
  const byCat = Object.fromEntries(cats.map((c) => [c, 0]));
  let transfer = 0; let decoded = 0;
  for (const r of list) {
    const n = r.name;
    let cat = 'other';
    if (/\/assets\/.*\.js(\?|$)/.test(n)) cat = 'js';
    else if (/\.css(\?|$)/.test(n)) cat = 'css';
    else if (/\.html(\?|$)/.test(n) || n === BASE) cat = 'html';
    else if (/\/models\/terrain\/tex\//.test(n)) cat = 'snowTex';
    else if (/\/models\/terrain\//.test(n)) cat = 'terrainGlb';
    else if (/\/models\/env\//.test(n)) cat = 'envGlb';
    else if (/\/models\/vehicles\//.test(n)) cat = 'vehicles';
    else if (/\/models\/upgrades\//.test(n)) cat = 'upgrades';
    else if (/\/models\/equipment\//.test(n)) cat = 'equipment';
    else if (/\/models\/characters\//.test(n)) cat = 'characters';
    byCat[cat]++;
    transfer += r.transfer; decoded += r.decoded;
  }
  return {
    count: list.length,
    transferMB: +(transfer / 1048576).toFixed(2),
    decodedMB: +(decoded / 1048576).toFixed(2),
    byCat, terrain, snow,
  };
};

// Injected save: all 20 levels unlocked, every vehicle + upgrade + equipment owned (so the E2E can enter any chapter).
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

const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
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

const waitTitle = async () => {
  await page.waitForFunction(() => { const b = document.getElementById('boot'); return (!b || b.dataset.hidden === '1'); }, { timeout: 90000 });
  await page.waitForFunction(() => /立即出勤|DEPLOY · STAGE/.test(document.body.innerText || ''), { timeout: 30000 });
  await sleep(1200);
};

// ================================================================ A. boot (zh)
let bootFileSet = new Set();
try {
  const p = report.phases.boot = {};
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await waitTitle();
  await sleep(1800);
  const list = await resList(page);
  bootFileSet = new Set(list.map((r) => r.name));
  p.summary = summarize(list);
  p.transferFiles = list
    .map((r) => ({ n: r.name.replace(BASE.replace(/\/$/, ''), ''), kb: Math.round(r.transfer / 1024) }))
    .filter((x) => x.n && !/\.(woff2)$/.test(x.n))
    .sort((a, b) => b.kb - a.kb)
    .slice(0, 14);
  p.titleText = await lines(page, 10);
  await page.screenshot({ path: path.join(OUT, 'p11-01-title-boot-zh.png') });
} catch (e) { report.phases.boot = { ...(report.phases.boot || {}), error: String(e) }; }

// ================================================================ B. chapter 2 incremental load (zh, throttled)
try {
  const p = report.phases.ch2 = {};
  p.openLevels = await clickText(page, '关卡选择'); await sleep(1000);
  p.clickedCh2Tab = await clickText(page, '冰封山路'); await sleep(900);
  await page.screenshot({ path: path.join(OUT, 'p11-02-levels-ch2-zh.png') });
  p.depart = await clickText(page, '出勤'); await sleep(900);
  p.force = await clickText(page, '仍然强行出勤'); if (p.force) await sleep(500);
  await page.waitForFunction(() => /收到，出发/.test(document.body.innerText || ''), { timeout: 15000 });

  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 350 * 1024, uploadThroughput: 200 * 1024 });
  const overlay = { seen: false, samples: [], text: null, shot: false };
  await clickText(page, '收到，出发');
  const t0 = Date.now();
  while (Date.now() - t0 < 40000) {
    const s = await page.evaluate(() => {
      const el = document.querySelector('.sr-chapter-loading');
      return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
    });
    if (s) {
      overlay.seen = true;
      if (overlay.samples[overlay.samples.length - 1] !== s) overlay.samples.push(s);
      const pct = Number((s.match(/(\d+)%/) || [])[1] || 0);
      if (!overlay.shot && pct >= 5) {
        await page.screenshot({ path: path.join(OUT, 'p11-03-ch2-loading-zh.png') });
        overlay.shot = true; overlay.text = s; overlay.shotAtMs = Date.now() - t0;
      }
    } else if (overlay.seen) break;
    await sleep(70);
  }
  overlay.waitedMs = Date.now() - t0;
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await sleep(5000);
  p.overlay = overlay;
  p.playing = await page.evaluate(() => ({
    canvas: Boolean(document.querySelector('canvas')),
    overlayGone: !document.querySelector('.sr-chapter-loading'),
    text: (document.body.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 14),
  }));
  await page.screenshot({ path: path.join(OUT, 'p11-04-ch2-playing-zh.png') });
  const after = await resList(page);
  p.allAfter = summarize(after);
  p.newAssets = summarize(after.filter((r) => !bootFileSet.has(r.name)));
  p.duplicateEntries = after.length - new Set(after.map((r) => r.name)).size;
} catch (e) { report.phases.ch2 = { ...(report.phases.ch2 || {}), error: String(e) }; }

// ================================================================ C. English mode (zero CJK) + boot overlay language
try {
  const p = report.phases.en = {};
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitTitle();
  await page.evaluate(() => document.querySelector('button[aria-label="设置"]')?.click());
  await sleep(900);
  p.clickEnglish = await clickText(page, 'English'); await sleep(700);
  p.settingsCjk = cjkOf(await page.evaluate(() => document.body.innerText));
  await page.screenshot({ path: path.join(OUT, 'p11-en-01-settings.png') });
  p.backFromSettings = await clickText(page, 'Back'); await sleep(800);
  p.titleCjk = cjkOf(await page.evaluate(() => document.body.innerText));
  p.titleText = await lines(page, 8);
  await page.screenshot({ path: path.join(OUT, 'p11-en-02-title.png') });

  // reload under throttle to read the static #boot overlay in English (inline script uses snow_rescue_locale)
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 450 * 1024, uploadThroughput: 200 * 1024 });
  const nav = page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
  const bootTexts = [];
  const tr0 = Date.now();
  while (Date.now() - tr0 < 25000) {
    try {
      const s = await page.evaluate(() => {
        // Only sample once the document finished parsing: the inline script at the end of <body> swaps the
        // boot overlay to EN synchronously during parsing, so anything seen while readyState==='loading' is pre-swap.
        if (document.readyState === 'loading') return null;
        const b = document.getElementById('boot');
        if (!b || b.dataset.hidden === '1') return null;
        return {
          stage: (document.getElementById('boot-stage')?.textContent || '').trim(),
          tip: (document.querySelector('#boot .boot__tip')?.textContent || '').trim(),
          pct: (document.getElementById('boot-pct')?.textContent || '').trim(),
          bootEnFlag: window.__SR_BOOT_EN__ === true,
        };
      });
      if (s) {
        if (!bootTexts.some((x) => x.stage === s.stage && x.tip === s.tip)) {
          bootTexts.push(s);
          if (bootTexts.length === 1) await page.screenshot({ path: path.join(OUT, 'p11-en-00-boot-overlay.png') }).catch(() => {});
        }
        if (bootTexts.length >= 2) break;
      } else if (Date.now() - tr0 > 3000) break;
    } catch { /* navigation in flight */ }
    await sleep(150);
  }
  await nav;
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  p.bootEnTexts = bootTexts;
  p.bootEnCjk = cjkOf(bootTexts.map((x) => x.stage + ' ' + x.tip).join(' '));
  await waitTitle();
  await sleep(1200);

  // Stages / chapter select
  await clickText(page, 'Stages'); await sleep(1000);
  p.levels = { cjk: cjkOf(await page.evaluate(() => document.body.innerText)), text: await lines(page, 12) };
  await page.screenshot({ path: path.join(OUT, 'p11-en-03-stages.png') });
  await clickText(page, 'Frozen Pass'); await sleep(700);
  p.levelsCh2 = { cjk: cjkOf(await page.evaluate(() => document.body.innerText)), text: await lines(page, 10) };
  await page.screenshot({ path: path.join(OUT, 'p11-en-04-stages-ch2.png') });
  await clickText(page, 'Back'); await sleep(900);
  p.map = { cjk: cjkOf(await page.evaluate(() => document.body.innerText)), text: await lines(page, 10) };
  await page.screenshot({ path: path.join(OUT, 'p11-en-05-map.png') });
  await clickText(page, 'Back'); await sleep(900);

  // Garage — all 5 tabs
  p.garage = {};
  p.garageOpen = await clickText(page, 'Garage'); await sleep(1000);
  for (const tab of ['Vehicles', 'Upgrades', 'Equipment', 'Paint', 'Base']) {
    const clicked = await clickText(page, tab); await sleep(550);
    const txt = await page.evaluate(() => (document.querySelector('div.fixed.inset-0.z-40') || document.body).innerText || '');
    p.garage[tab] = {
      clicked,
      cjk: cjkOf(txt),
      sample: txt.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 16),
    };
    await page.screenshot({ path: path.join(OUT, `p11-en-06-garage-${tab.toLowerCase()}.png`) });
  }
  await clickText(page, 'Back'); await sleep(800);

  // Briefing (L1)
  await clickText(page, 'Stages'); await sleep(900);
  await clickText(page, 'Deploy'); await sleep(900);
  if (await clickText(page, 'Deploy anyway')) await sleep(500);
  await page.waitForFunction(() => /Copy that/.test(document.body.innerText || ''), { timeout: 15000 });
  p.briefing = { cjk: cjkOf(await page.evaluate(() => document.body.innerText)), text: await lines(page, 18) };
  await page.screenshot({ path: path.join(OUT, 'p11-en-07-briefing.png') });

  // In-game HUD
  await clickText(page, 'Copy that'); await sleep(6000);
  const hudProbe = await page.evaluate(() => {
    const txt = document.body.innerText || '';
    const titles = [...document.querySelectorAll('[title]')].map((e) => e.getAttribute('title') || '').filter(Boolean);
    const aria = [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label') || '').filter(Boolean);
    return { txt, titles, aria };
  });
  p.hud = {
    cjkText: cjkOf(hudProbe.txt),
    textSample: hudProbe.txt.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 18),
    cjkTitles: hudProbe.titles.filter((x) => CJK.test(x)),
    cjkAria: hudProbe.aria.filter((x) => CJK.test(x)),
    titleSample: hudProbe.titles.slice(0, 10),
  };
  p.hud.loadingOverlay = await page.evaluate(() => Boolean(document.querySelector('.sr-chapter-loading')));
  await page.screenshot({ path: path.join(OUT, 'p11-en-08-play-L1.png') });
} catch (e) { report.phases.en = { ...(report.phases.en || {}), error: String(e) }; }

// ---------------------------------------------------------------- verdicts
const bootTerrain = report.phases.boot?.summary?.terrain || [];
const bootSnow = report.phases.boot?.summary?.snow || [];
const ch2New = report.phases.ch2?.newAssets || {};
const en = report.phases.en || {};
const allEnCjk = {
  settings: en.settingsCjk || [],
  title: en.titleCjk || [],
  bootOverlay: en.bootEnCjk || [],
  levels: en.levels?.cjk || [],
  levelsCh2: en.levelsCh2?.cjk || [],
  map: en.map?.cjk || [],
  garage: Object.fromEntries(Object.entries(en.garage || {}).map(([k, v]) => [k, v.cjk || []])),
  briefing: en.briefing?.cjk || [],
  hudText: en.hud?.cjkText || [],
  hudTitles: en.hud?.cjkTitles || [],
  hudAria: en.hud?.cjkAria || [],
};
const ch2NewTerrain = ch2New.terrain || [];
const ch2NewSnow = ch2New.snow || [];
// By-design CJK in EN mode (P10 conventions, marked i18n-exempt in source):
//  · "中文" = the native name of the Chinese option inside the language picker
//  · "雪地救援模拟器" = brand wordmark baked into the title SVG logo (the EN tagline "SNOW RESCUE SIMULATOR" sits right below)
const EN_EXEMPT_CJK = ['中文', '雪地救援模拟器'];
const enCjkReal = Object.fromEntries(Object.entries(allEnCjk).map(([k, v]) => [k, Array.isArray(v) ? v.filter((x) => !EN_EXEMPT_CJK.includes(x)) : Object.fromEntries(Object.entries(v).map(([g, a]) => [g, a.filter((x) => !EN_EXEMPT_CJK.includes(x))]))]));
const checks = {
  'A1 boot does not fetch ch2-5 terrain': !bootTerrain.some((t) => /^(pass_|forest_|ridge_(crest|pass|gondola)|summit_)/.test(t)) && bootTerrain.includes('pine_wide.glb'),
  'A2 boot only fetches ch1 snow textures': bootSnow.length > 0 && bootSnow.every((s) => s === 'c1'),
  'A3 boot terrain set': JSON.stringify([...bootTerrain].sort()) === JSON.stringify(['pine_slope.glb', 'pine_village.glb', 'pine_wide.glb', 'ridge_far.glb', 'ridge_mid.glb']),
  'B1 chapter loading overlay shown': en !== undefined && Boolean(report.phases.ch2?.overlay?.seen),
  'B2 chapter loading overlay reached >= 5% with text': Boolean(report.phases.ch2?.overlay?.shot),
  'B3 chapter 2 fetched its own terrain (pass_*) only': ch2NewTerrain.length > 0 && ch2NewTerrain.every((t) => /^pass_/.test(t)),
  'B4 chapter 2 fetched c2 snow textures': ch2NewSnow.includes('c2'),
  'B5 level became playable after load': Boolean(report.phases.ch2?.playing?.overlayGone),
  'C1 English boot overlay text': (en.bootEnTexts || []).some((x) => /Preparing|Entering|Loading terrain/.test(x.stage + ' ' + x.tip)),
  'C2 zero CJK in EN mode (all screens, excluding by-design exemptions)': Object.values(enCjkReal).every((v) => (Array.isArray(v) ? v.length === 0 : Object.values(v).every((x) => x.length === 0))),
  'D1 no page/console errors': report.errors.length === 0,
  'D2 no failed requests / HTTP >= 400': report.failed.length === 0 && report.badStatus.length === 0,
};
report.enCjkRaw = allEnCjk;
report.enCjkExempt = EN_EXEMPT_CJK;
report.enCjk = enCjkReal;
report.checks = checks;
report.pass = Object.values(checks).every(Boolean);

fs.writeFileSync(path.join(OUT, 'e2e-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({ checks, boot: { count: report.phases.boot?.summary?.count, transferMB: report.phases.boot?.summary?.transferMB, terrain: bootTerrain, snow: bootSnow, byCat: report.phases.boot?.summary?.byCat }, ch2: { overlaySeen: report.phases.ch2?.overlay?.seen, samples: report.phases.ch2?.overlay?.samples?.slice(0, 6), newAssets: { terrain: ch2NewTerrain, snow: ch2NewSnow, count: ch2New.count } }, enCjk: allEnCjk, bootEn: en.bootEnTexts, errors: report.errors.slice(0, 5), failed: report.failed.slice(0, 5) }, null, 2));
await ctx.close();
await browser.disconnect();
process.exit(report.pass ? 0 : 1);