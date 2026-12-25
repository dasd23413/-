/**
 * v15 P11 — engineering unit tests (no browser):
 *  - BootProgress: weight accounting, monotonic progress, throttled/final emit, unsubscribe, reset
 *  - SaveManager: default save, sanitize/clamp on update, equipment slot limit, persistence + backup,
 *    reset, driver rank thresholds
 * Run: npx tsx tests/v15-p11-engineering.ts
 */
import {
  registerBootTask, setBootTaskProgress, finishBootTask,
  subscribeBootProgress, getBootProgress, resetBootProgress,
} from '../src/game/BootProgress';

let pass = 0;
let fail = 0;
function ok(cond: boolean, msg: string): void {
  if (cond) pass++;
  else { fail++; console.error('  FAIL:', msg); }
}
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------------------------------------------------------------- BootProgress
resetBootProgress();
ok(getBootProgress().total === 0 && getBootProgress().percent === 0, 'empty boot progress is 0%');

registerBootTask('a', 0.6);
registerBootTask('b', 0.4);
registerBootTask('a', 99); // duplicate id ignored
registerBootTask('zero', Number.NaN); // sanitized to 0 weight
registerBootTask('neg', -5); // clamped to 0 weight
ok(near(getBootProgress().total, 1), `total weight should be 1, got ${getBootProgress().total}`);

const seen: number[] = [];
const unsub = subscribeBootProgress((s) => seen.push(s.percent));
ok(seen.length === 1 && seen[0] === 0, 'subscribe emits current state immediately');

setBootTaskProgress('a', 0.5);
ok(near(getBootProgress().done, 0.3), `done after 50% of a should be 0.3, got ${getBootProgress().done}`);
ok(getBootProgress().percent === 30, `percent should be 30, got ${getBootProgress().percent}`);

setBootTaskProgress('a', 0.2); // regressing ratio ignored (monotonic)
ok(near(getBootProgress().done, 0.3), 'progress must be monotonic (0.2 after 0.5 ignored)');

setBootTaskProgress('a', 5); // ratio clamped to 1
ok(near(getBootProgress().done, 0.6) && getBootProgress().percent === 60, `ratio should clamp to 1 → 60%, got ${getBootProgress().percent}%`);

setBootTaskProgress('unknown', 1); // unregistered id ignored
ok(near(getBootProgress().done, 0.6), 'unknown task id must not change done');

finishBootTask('zero');
finishBootTask('neg');
ok(getBootProgress().percent === 60, `zero-weight tasks must not move the bar, got ${getBootProgress().percent}%`);

finishBootTask('b');
ok(seen.includes(100), 'final 100% state must always be emitted (bypasses 60 ms throttle)');
ok(seen[seen.length - 1] === 100, `last emitted percent should be 100, got ${seen[seen.length - 1]}`);
const countBeforeUnsub = seen.length;
unsub();
finishBootTask('a');
ok(seen.length === countBeforeUnsub, 'unsubscribed listener must not receive further updates');

resetBootProgress();
ok(getBootProgress().done === 0 && getBootProgress().total === 0 && getBootProgress().percent === 0, 'resetBootProgress clears state');

// ---------------------------------------------------------------- SaveManager
const SAVE_KEY = 'snow_rescue_sim_save_v2';
const BACKUP_KEY = 'snow_rescue_sim_save_backup';
const store = new Map<string, string>();
const fakeStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => { store.clear(); },
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() { return store.size; },
};
(globalThis as unknown as { localStorage: Storage }).localStorage = fakeStorage as unknown as Storage;

const { saveManager, createDefaultSave } = await import('../src/game/SaveManager');

const def = createDefaultSave();
ok(def.schemaVersion === 4 && def.coins === 220 && def.unlockedLevel === 1, 'default save baseline (v4 / 220 coins / L1)');
ok(def.unlockedVehicles.length === 1 && def.unlockedVehicles[0] === 'snowplow', 'default save only owns snowplow');
ok(def.settings.language === 'en' && def.settings.graphicsQuality === 'high', 'default settings en / high');
ok(store.has(SAVE_KEY), 'SaveManager constructor writes a versioned save on first boot');

const updated = saveManager.update((d) => {
  d.coins = 5000;
  d.xp = 700;
  d.settings.sfxVolume = 9; // clamp → 1
  d.settings.language = 'zh';
  d.settings.graphicsQuality = 'battery';
  d.unlockedVehicles.push('tow_truck');
  d.ownedEquipment.push('heavy_winch', 'medical_kit', 'bogus' as never);
  d.equippedEquipment.push('heavy_winch', 'medical_kit', 'heavy_winch');
  d.baseUpgrades.garageBay = 9; // clamp → 3
  d.unlockedLevel = 99; // clamp → 20
  d.vehicleUpgrades.snowplow.engine = 99; // clamp → 5
  d.levelResults[3] = { completed: true, stars: 9, bestTimeSec: 120, bestDamagePct: 5 };
});

ok(updated.coins === 5000 && updated.xp === 700, 'update persists coins/xp');
ok(updated.settings.sfxVolume === 1, `sfxVolume should clamp to 1, got ${updated.settings.sfxVolume}`);
ok(updated.settings.language === 'zh' && updated.settings.graphicsQuality === 'battery', 'settings language/quality survive sanitize');
ok(updated.unlockedVehicles.includes('tow_truck'), 'unlocked vehicle kept');
ok(updated.ownedEquipment.includes('heavy_winch') && updated.ownedEquipment.includes('medical_kit'), 'valid equipment kept');
ok(!updated.ownedEquipment.includes('bogus' as never), 'invalid equipment id stripped');
ok(updated.baseUpgrades.garageBay === 3, `garageBay should clamp to 3, got ${updated.baseUpgrades.garageBay}`);
ok(updated.equippedEquipment.length === 2 && new Set(updated.equippedEquipment).size === 2, `equipped equipment deduped + slot-limited, got ${updated.equippedEquipment.join(',')}`);
ok(updated.unlockedLevel === 20, `unlockedLevel should clamp to 20, got ${updated.unlockedLevel}`);
ok(updated.vehicleUpgrades.snowplow.engine === 5, `engine level should clamp to 5, got ${updated.vehicleUpgrades.snowplow.engine}`);
ok(updated.levelResults[3].stars === 3 && updated.levelResults[3].completed === true, 'level results sanitized (stars clamp 3)');

const rawSaved = JSON.parse(store.get(SAVE_KEY) || '{}') as { coins?: number; settings?: { language?: string } };
ok(rawSaved.coins === 5000 && rawSaved.settings?.language === 'zh', 'saved JSON reflects the updated state');
ok(store.has(BACKUP_KEY), 'previous save rotated into backup slot on second write');

const rank1 = saveManager.getDriverRank();
ok(rank1.level === 3 && rank1.title === '小镇除雪手', `xp 700 → Lv.3 小镇除雪手, got Lv.${rank1.level} ${rank1.title}`);
ok(rank1.progressPct === 0 && rank1.xpInLevel === 0 && rank1.xpNeeded === 350, 'xp 700 is exactly on a level boundary');
saveManager.update((d) => { d.xp = 0; });
ok(saveManager.getDriverRank().title === '见习救援员' && saveManager.getDriverRank().level === 1, 'xp 0 → Lv.1 见习救援员');
saveManager.update((d) => { d.xp = 9_999_999; });
ok(saveManager.getDriverRank().title === '雪山传奇指挥官', 'top rank title is capped at 雪山传奇指挥官');
const pct = saveManager.getDriverRank().progressPct;
ok(pct >= 0 && pct <= 100, `progressPct stays within 0..100 (got ${pct})`);

const reset = saveManager.reset();
ok(reset.coins === 220 && reset.unlockedLevel === 1 && reset.settings.language === 'en' && saveManager.getData().coins === 220, 'reset restores defaults and persists');
ok(JSON.parse(store.get(SAVE_KEY) || '{}').coins === 220, 'reset writes defaults back to storage');

console.log(`V15 P11 ENGINEERING: ${pass} PASS / ${fail} FAIL`);
process.exit(fail ? 1 : 0);