// v14 release self-check G0 — production build (vite preview) : no test backdoor, fresh-save state, zero external hosts.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.SR_ROOT;
const OUT = path.join(ROOT, process.env.V14_SHOT_DIR || 'docs/v14/release');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.CDP_PORT || 9361);
const URL = process.env.BASE_URL || 'http://127.0.0.1:4173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
const clickText = async (page, txt) => page.evaluate((t) => { const b = [...document.querySelectorAll('button')].find((x) => ((x.textContent || '') + ' ' + (x.getAttribute('aria-label') || '')).includes(t)); if (b) { b.click(); return true; } return false; }, txt);

const report = { when: new Date().toISOString(), url: URL, fresh: {}, backdoor: {}, unlock: {}, hosts: [], errors: [], failed: [] };
const ctx = await browser.createBrowserContext();
const page = await ctx.newPage();
page.on('pageerror', (e) => report.errors.push(e.message));
page.on('requestfailed', (r) => report.failed.push(r.url()));
page.on('response', (r) => { if (r.status() >= 400) report.failed.push(`${r.status()} ${r.url()}`); });
page.on('request', (r) => { try { const h = new URL(r.url()).host; if (!report.hosts.includes(h)) report.hosts.push(h); } catch {} });

await page.goto(URL, { waitUntil: 'networkidle2' });
await sleep(3500);
await page.screenshot({ path: path.join(OUT, 'rel-title-fresh.png') });

report.fresh = await page.evaluate(() => {
  const raw = localStorage.getItem('snow_rescue_sim_save_v2');
  const s = raw ? JSON.parse(raw) : null;
  const txt = document.body.innerText;
  return {
    hasSave: Boolean(s),
    coins: s?.coins ?? null,
    unlockedVehicles: s?.unlockedVehicles ?? null,
    unlockedLevel: s?.unlockedLevel ?? null,
    unlockAllSetting: s?.settings?.unlockAllLevels ?? null,
    language: s?.settings?.language ?? null,
    savedCoins: s?.coins ?? null,
    debugHandle: typeof window.__snowRescueDebug,
    titleHasCoins: /220|12,480|12480/.test(txt),
  };
});

// Settings page — must NOT contain any test entry
await page.evaluate(() => document.querySelector('button[aria-label="设置"]')?.click());
await sleep(1000);
await page.screenshot({ path: path.join(OUT, 'rel-settings-prod.png') });
report.backdoor = await page.evaluate(() => {
  const t = document.body.innerText || '';
  const words = ['解锁全部关卡', '测试金币', 'TEST', '+10,000', '+10000', '解锁全部关卡（测试）'];
  const found = words.filter((w) => t.includes(w));
  const buttons = [...document.querySelectorAll('button')].map((b) => (b.innerText || '').trim()).filter(Boolean);
  return { found, settingsHasTestSection: found.length > 0, buttonsIncluding: buttons.filter((b) => /测试|解锁全部|金币/.test(b)) };
});
await clickText(page, '返回');
await sleep(800);

// Level select — fresh save must have only L1 open
await clickText(page, '关卡选择');
await sleep(1000);
await page.screenshot({ path: path.join(OUT, 'rel-levels-fresh.png') });
report.unlock = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('[aria-label$="节点"]')].map((n) => ({
    label: n.getAttribute('aria-label'),
    disabled: n.disabled === true || n.getAttribute('aria-disabled') === 'true' || n.hasAttribute('disabled'),
  }));
  const body = document.body.innerText || '';
  return {
    nodes,
    lockedVisible: /未解锁|锁定|Locked/.test(body),
    textSample: body.split('\n').filter((l) => /CLEARED|解锁|Locked|total/i.test(l)).slice(0, 6),
  };
});
// try clicking locked node #2 then deploy
await page.evaluate(() => document.querySelector('[aria-label="#2 节点"]')?.click());
await sleep(500);
const deploy2 = await clickText(page, '出勤');
await sleep(1000);
report.unlock.afterLockedNodeClick = await page.evaluate(() => {
  const body = document.body.innerText || '';
  return { deployClicked: false, stillOnLevelSelect: /关卡选择|关卡/.test(body), hasLockedHint: /未解锁|锁定|先完成|Locked/.test(body) };
});
report.unlock.afterLockedNodeClick.deployClicked = deploy2;
await page.screenshot({ path: path.join(OUT, 'rel-levels-locked.png') });

await ctx.close();
fs.writeFileSync(path.join(ROOT, 'docs/v14/release', 'g0-prod-check.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.disconnect();