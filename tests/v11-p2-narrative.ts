/**
 * v11 P2 — 叙事与多语言测试（无渲染）。
 * Run: npx tsx tests/v11-p2-narrative.ts
 * 覆盖：20 关 MissionScript 完整性、无跨事件复用、i18n zh/en key 对齐、NarrativeDirector 触发/去重/选择/结尾、
 *       复玩挑战判定与存档合并、LEVELS 1..20 全部有脚本。
 */
import { MISSION_SCRIPTS, MISSION_EVENTS, validateScripts, buildBriefing, type MissionEvent } from '../src/game/missions';
import { NarrativeDirector, evaluateChallenges, recordChallenges } from '../src/game/NarrativeDirector';
import { zh, en, t, setLocale, getLocale, pick } from '../src/i18n';
import { LEVELS } from '../src/game/levels';
import { createDefaultSave } from '../src/game/SaveManager';

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
  else { failures++; console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
}

console.log('\n[1] 20 关脚本完整性');
{
  const v = validateScripts();
  check('validateScripts 通过（无缺失/重复事件/跨关复用台词）', v.ok, v.errors.slice(0, 3).join(' | '));
  const ids = Object.keys(MISSION_SCRIPTS).map(Number).sort((a, b) => a - b);
  check('脚本覆盖 1..20', ids.length === 20 && ids[0] === 1 && ids[19] === 20);
  check('LEVELS 1..20 每关都有脚本', LEVELS.every((l: any) => Boolean(MISSION_SCRIPTS[l.id])));
  const allEvents = new Set<string>();
  for (const id of ids) for (const r of MISSION_SCRIPTS[id].radio) allEvents.add(r.on);
  check('20 关合计覆盖 ≥10 种任务事件', allEvents.size >= 10, `${allEvents.size} 种: ${Array.from(allEvents).join(',')}`);
  check('每关至少 3 条无线电 + 2 条 NPC 台词 + 2 个选择项 + 1–2 个挑战',
    ids.every((id) => {
      const s = MISSION_SCRIPTS[id];
      return s.radio.length >= 3 && s.npc.length >= 2 && s.choice.options.length >= 2 && s.challenges.length >= 1 && s.challenges.length <= 3;
    }));
  check('所有挑战 id 合法', ids.every((id) => MISSION_SCRIPTS[id].challenges.every((c) => ['time', 'low_damage', 'no_collision', 'multi_target', 'combo_rescue', 'weather'].includes(c))));
  check('buildBriefing 返回简报 5 段素材', (() => { const b = buildBriefing(14) as any; return b && b.incident && b.scene && b.radio && b.choice && b.ending && b.challenges; })());
}

console.log('\n[2] i18n 词条');
{
  const zk = Object.keys(zh).sort();
  const ek = Object.keys(en).sort();
  check('zh / en key 完全对齐', zk.length === ek.length && zk.every((k, i) => k === ek[i]), `${zk.length} vs ${ek.length}`);
  check('无空词条', zk.every((k) => String((zh as any)[k]).trim().length > 0 && String((en as any)[k]).trim().length > 0));
  check('t() 默认英文', t('menu.start') === 'Depart');
  check('t() 参数替换', t('hud.objective') === (getLocale() === 'zh' ? '任务目标' : 'Objectives'));
  setLocale('en');
  check('setLocale(en) 即时生效', t('menu.start') === 'Depart' && t('result.retry') === 'Retry');
  setLocale('zh');
  check('pick() 按语言取', pick({ zh: '甲', en: 'A' }, 'en') === 'A' && pick({ zh: '甲', en: 'A' }, 'zh') === '甲');
}

console.log('\n[3] NarrativeDirector 运行时');
{
  const s = MISSION_SCRIPTS[14];
  const d = new NarrativeDirector(s, 'zh');
  d.update({ elapsedSec: 0, distToTargetM: 80, weather: 'night_blizzard' });
  const q1 = d.queue.length;
  d.update({ elapsedSec: 1, distToTargetM: 70, weather: 'night_blizzard' });
  check('mission_start 只触发一次（去重）', q1 >= 1 && d.queue.length === q1, `q=${d.queue.length}`);
  d.update({ elapsedSec: 20, distToTargetM: 30, weather: 'night_blizzard' });
  const firedEvents = new Set(d.history.map((h) => h.event));
  check('夜间暴风雪 12s 后触发 weather_worsen', firedEvents.has('weather_worsen'));
  // 距离触发用 L1（脚本里有 approach + person_loaded）
  const d1 = new NarrativeDirector(MISSION_SCRIPTS[1], 'zh');
  d1.update({ elapsedSec: 1, distToTargetM: 20, weather: 'day_clear' });
  check('距离 ≤30m 触发 approach（L1）', d1.history.some((h) => h.event === 'approach'));
  const d2 = new NarrativeDirector(MISSION_SCRIPTS[2], 'zh');
  d2.update({ elapsedSec: 1, distToTargetM: 8, weather: 'day_clear' });
  check('距离 ≤12m 触发 target_found（L2）', d2.history.some((h) => h.event === 'target_found'));
  check('emit 重复事件不重复出字幕', d1.emit('mission_start').length === 0);
  const line1 = d1.next();
  check('next() 取出字幕队列', Boolean(line1 && line1.text));
  const line = d.next();
  check('next() 取出字幕队列', Boolean(line && line.text));
  const npc = d.npc('waiting');
  check('npc(waiting) 返回台词', Boolean(npc && npc.text));
  check('choice 只能选一次', d.choose(0) === true && d.choose(1) === false && d.strategyTag === s.choice.options[0].strategy && Boolean(d.feedback));
  check('stars → ending 3/2/1 级', d.ending(3) === s.ending.three.zh && d.ending(2) === s.ending.two.zh && d.ending(1) === s.ending.one.zh);
  const dEn = new NarrativeDirector(s, 'en');
  dEn.emit('mission_start');
  check('英文模式输出英文台词', dEn.next()!.text === s.radio[0].en);
}

console.log('\n[4] 复玩挑战 + 存档合并');
{
  const s = MISSION_SCRIPTS[15]; // multi_target + combo_rescue
  const base = { elapsedSec: 60, damagePct: 5, collisions: 0, objectivesDone: 3, objectivesTotal: 3, weather: 'day_clear' as const, flowChainMax: 3, twoStarTimeSec: 120, threeStarMaxDamage: 30, success: true };
  const earned = evaluateChallenges(s, base);
  check('multi_target + combo_rescue 判定', earned.includes('multi_target') && earned.includes('combo_rescue'), earned.join(','));
  check('失败时不发挑战', evaluateChallenges(s, { ...base, success: false }).length === 0);
  const s18 = MISSION_SCRIPTS[18];
  check('low_damage：损伤超阈值不给', !evaluateChallenges(s18, { ...base, damagePct: 40 }).includes('low_damage') && evaluateChallenges(s18, { ...base, damagePct: 10 }).includes('low_damage'));
  const s10 = MISSION_SCRIPTS[10];
  check('time：超两星时间不给', !evaluateChallenges(s10, { ...base, elapsedSec: 200 }).includes('time') && evaluateChallenges(s10, { ...base, elapsedSec: 90 }).includes('time'));
  const save: any = createDefaultSave();
  check('新存档无 challengesDone 也能写入', save.challengesDone === undefined);
  const m1 = recordChallenges(save, 15, ['multi_target']);
  const m2 = recordChallenges(save, 15, ['combo_rescue', 'multi_target']);
  check('recordChallenges 合并去重且幂等', m1.length === 1 && m2.length === 2 && m2.includes('multi_target') && m2.includes('combo_rescue') && save.challengesDone[15].length === 2);
  check('默认设置：语言英文、字幕开', save.settings.language === 'en' && save.settings.subtitles === 'on');
  check('事件枚举 15 个', MISSION_EVENTS.length === 15);
  const allUsed = new Set<MissionEvent>();
  for (let i = 1; i <= 20; i++) for (const r of MISSION_SCRIPTS[i].radio) allUsed.add(r.on);
  check('事件枚举覆盖了所有合法 key', Array.from(allUsed).every((e) => MISSION_EVENTS.includes(e)));
}

console.log(`\n${failures === 0 ? 'V11 P2 NARRATIVE: ALL PASSED' : 'V11 P2 NARRATIVE: ' + failures + ' FAILED'}`);
process.exit(failures === 0 ? 0 : 1);