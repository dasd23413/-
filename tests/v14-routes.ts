/**
 * v14 P1 — 路线设计验收测试
 * 运行：npx tsx tests/v14-routes.ts
 * 覆盖：20 关新路程区间 / 环线回路点数与段长 / RouteValidation 零问题 / 难度档位递进 / L1 首段直道保护。
 */
import { LEVELS } from '../src/game/levels';
import { LEVEL_LAYOUTS, ROUTE_BANDS } from '../src/game/layouts';
import { routeSummary, validateLevelRoute } from '../src/game/RouteValidation';
import { evaluateLevelDifficulty, computeTimeLimitSec, computeTwoStarTimeSec } from '../src/game/LevelDifficulty';
import { MIN_SEG_M, PLAY_RADIUS } from '../src/game/LevelRouteDesigner';

let pass = 0, fail = 0;
function check(cond: boolean, label: string, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${label}${detail ? '  [' + detail + ']' : ''}`); }
  else { fail++; console.log(`  FAIL  ${label}${detail ? '  [' + detail + ']' : ''}`); }
}

const EXPECTED_BANDS: Record<number, [number, number]> = { 1: [600, 900], 2: [800, 1100], 3: [1000, 1400], 4: [1200, 1600], 5: [1400, 1800] };
console.log('\n== 1. 路线区间（v14 Final：单关 10–15 分钟规模） ==');
for (let ch = 1; ch <= 5; ch++) {
  check(ROUTE_BANDS[ch][0] === EXPECTED_BANDS[ch][0] && ROUTE_BANDS[ch][1] === EXPECTED_BANDS[ch][1], `Ch${ch} ROUTE_BANDS = [${EXPECTED_BANDS[ch]}]`, `${ROUTE_BANDS[ch]}`);
}
const summaries = LEVELS.map((l) => routeSummary(l, LEVEL_LAYOUTS[l.id].route));
let allBand = true;
for (const l of LEVELS) {
  const s = summaries[l.id - 1];
  const [lo, hi] = EXPECTED_BANDS[l.chapterId];
  if (s.lengthM < lo || s.lengthM > hi) { allBand = false; console.log(`   !! L${l.id} len=${s.lengthM} not in [${lo},${hi}]`); }
}
check(allBand, '20 关路程全部在章节区间内');
check(summaries.every((s) => s.points >= 30), '每关路线点数 ≥30（环线回路代替直线拉长）', 'min=' + Math.min(...summaries.map((s) => s.points)));
check(summaries.every((s) => s.lengthM / (s.points - 1) <= 32), '平均段长 ≤32 m（平滑可开，不是大跳弦）', 'max=' + Math.max(...summaries.map((s) => +(s.lengthM / (s.points - 1)).toFixed(1))));
check(summaries.every((s) => s.maxRadius <= PLAY_RADIUS + 1), '全部路点在可玩半径内', 'maxR=' + Math.max(...summaries.map((s) => s.maxRadius)));

console.log('\n== 2. RouteValidation 零问题 ==');
let issuesTotal = 0;
for (const l of LEVELS) {
  const issues = validateLevelRoute(l, LEVEL_LAYOUTS[l.id].route);
  if (issues.length) { issuesTotal += issues.length; console.log(`   !! L${l.id}: ` + issues.slice(0, 3).map((i) => `${i.code}:${i.detail}`).join(' | ')); }
}
check(issuesTotal === 0, '20 关 validateLevelRoute 全部通过（出生点/区间/半径/最小间距/目标点/ L1 直道）', `issues=${issuesTotal}`);

console.log('\n== 3. 限时与难度 ==');
let timeOk = true;
for (const l of LEVELS) {
  const len = LEVEL_LAYOUTS[l.id].routeLengthM;
  const need = computeTimeLimitSec(l.chapterId, len);
  const two = computeTwoStarTimeSec(l.chapterId, len);
  if ((l.timeLimitSec ?? 0) < need || (l.twoStarTimeSec ?? 0) < two) { timeOk = false; console.log(`   !! L${l.id} limit=${l.timeLimitSec}/${need} two=${l.twoStarTimeSec}/${two}`); }
}
check(timeOk, '20 关 levels.ts 限时/两星时间 ≥ v14 公式值（只放宽不收紧）');

const profiles = LEVELS.map((l) => {
  const lay = LEVEL_LAYOUTS[l.id];
  return evaluateLevelDifficulty(l, lay.routeLengthM, lay.snowDepth, lay.weather);
});
const avgScore = (ch: number) => profiles.filter((p) => p.chapterId === ch).reduce((s, p) => s + p.score, 0) / 4;
check(avgScore(1) < avgScore(2) && avgScore(2) < avgScore(3) && avgScore(3) < avgScore(4) && avgScore(4) < avgScore(5), '五章平均难度分逐章递增', [1, 2, 3, 4, 5].map((c) => `ch${c}=${avgScore(c).toFixed(0)}`).join(' '));
check(profiles.every((p) => p.budget.maxHazards >= 2 && p.budget.maxEvents >= 1 && p.budget.maxChallenges >= 2), '每关挑战预算已给出（maxHazards/maxEvents/maxChallenges）');
check(profiles.filter((p) => p.tier === 'extreme' || p.tier === 'expert').length >= 6, '高难关（expert/extreme）≥6 关', `n=${profiles.filter((p) => p.tier === 'expert' || p.tier === 'extreme').length}`);

console.log('\n== 4. L1 首段直道保护 ==');
{
  const r = LEVEL_LAYOUTS[1].route;
  check(Math.abs(r[1][1]) < 0.01 && r[1][0] > r[0][0], 'L1 route[0]→route[1] 沿 z=0 向东直道保留', `${r[0]} → ${r[1]}`);
  check(MIN_SEG_M >= 4, 'MIN_SEG_M ≥4 m');
}
console.log('\n   路程表：' + summaries.map((s) => `L${s.levelId}=${s.lengthM}(${s.points}pt)`).join(' '));
console.log(`\nV14 ROUTES: ${pass} PASS / ${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);