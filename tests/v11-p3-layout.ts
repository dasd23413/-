/**
 * v11 P3 — 环境与关卡全盘验收测试
 * 运行：npx tsx tests/v11-p3-layout.ts
 * 覆盖：14 套地形骨架 / 20 关布局 / 路程区间 / 目标点落在路线上 / L1 起步直道 / 事件区 / 地标道具 / 限时重算 / 指定车辆关
 */
import { LEVELS, getLevelById } from '../src/game/levels';
import { setLocale } from '../src/i18n';
// This suite asserts the Chinese readiness-warning copy; default locale is EN since v15 P12.
setLocale('zh');
import { computeLoadoutStats, evaluateReadiness } from '../src/game/progression';
import { VEHICLE_MAP, EQUIPMENT_LIST } from '../src/game/vehicles';
import { SaveDataV2, VehicleId } from '../src/game/types';
import {
  SKELETONS, LEVEL_LAYOUTS, ROUTE_BANDS, DESIGNATED_VEHICLE_LEVELS,
  getLevelLayout, getSkeleton, sampleRoute, distanceToRoute, polylineLength,
  theoreticalMinSec, computeTimeLimitSec, computeTwoStarTimeSec, skeletonCountByChapter,
} from '../src/game/layouts';

let pass = 0;
let failN = 0;
function check(cond: boolean, label: string, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${label}${detail ? '  [' + detail + ']' : ''}`); }
  else { failN++; console.log(`  FAIL  ${label}${detail ? '  [' + detail + ']' : ''}`); }
}

function maxedSave(vid: VehicleId): SaveDataV2 {
  return {
    schemaVersion: 4, coins: 999999, xp: 99999,
    unlockedVehicles: ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'],
    selectedVehicleId: vid,
    vehicleUpgrades: {
      snowplow: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 },
      tow_truck: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 },
      tracked_rover: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 },
      snowmobile: { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 },
    },
    ownedEquipment: EQUIPMENT_LIST.map((e) => e.id),
    equippedEquipment: ['heavy_winch', 'search_light', 'medical_kit'],
    baseUpgrades: { garageBay: 3, medicalStation: 3, suppliesDepot: 3 },
    unlockedLevel: 20, levelResults: {}, totalRescues: 0, totalSnowCleared: 0,
    settings: {
      sfxVolume: 0.8, musicVolume: 0.5, ambientVolume: 0.5, sfxMuted: false, musicMuted: false, ambientMuted: false,
      cameraMode: 'chase', showMinimap: true, graphicsQuality: 'high', largeControls: true, unlockAllLevels: true,
      language: 'zh', subtitles: 'on',
    },
  };
}

console.log('\n== 1. 地形骨架：14 套，每章 2–3 套 ==');
check(SKELETONS.length === 14, '骨架总数 = 14 套', `actual=${SKELETONS.length}`);
check(new Set(SKELETONS.map((s) => s.id)).size === SKELETONS.length, '骨架 id 全局唯一');
const byCh = skeletonCountByChapter();
for (let ch = 1; ch <= 5; ch++) {
  const n = byCh[ch] || 0;
  check(n >= 2 && n <= 3, `第 ${ch} 章骨架数 ${n} ∈ [2,3]`);
}
check(SKELETONS.every((s) => s.roadWidth >= 7 && s.roadWidth <= 11), '骨架道路宽度 7–11 m');
check(SKELETONS.every((s) => s.anchors.length >= 4), '每套骨架 ≥4 个道路锚点');

console.log('\n== 2. 20 关布局全覆盖 ==');
check(Object.keys(LEVEL_LAYOUTS).length === 20, 'LEVEL_LAYOUTS 覆盖 20 关');
let allSkelOk = true;
let allBandOk = true;
let allObjOk = true;
let allAreaOk = true;
let allBoundsOk = true;
let allSegOk = true;
for (const l of LEVELS) {
  const lay = getLevelLayout(l.id);
  if (!lay) { allSkelOk = false; continue; }
  const sk = getSkeleton(lay.skeletonId);
  if (sk.chapterId !== l.chapterId) { allSkelOk = false; console.log(`   !! L${l.id} skeleton ${lay.skeletonId} chapter ${sk.chapterId} != ${l.chapterId}`); }
  const [lo, hi] = ROUTE_BANDS[l.chapterId];
  if (lay.routeLengthM < lo || lay.routeLengthM > hi) { allBandOk = false; console.log(`   !! L${l.id} len ${lay.routeLengthM} not in [${lo},${hi}]`); }
  // 所有目标点都在路线上
  const pts: [number, number][] = [];
  l.strandedPeople?.forEach((p) => { pts.push([p.x, p.z]); pts.push([p.safeX, p.safeZ]); });
  l.strandedVehicles?.forEach((v) => { pts.push([v.x, v.z]); pts.push([v.safeX, v.safeZ]); });
  l.cargos?.forEach((c) => { pts.push([c.pickupX, c.pickupZ]); pts.push([c.dropoffX, c.dropoffZ]); });
  l.obstacles?.forEach((o) => pts.push([o.x, o.z]));
  for (const [x, z] of pts) {
    if (distanceToRoute(lay.route, x, z) > 0.6) { allObjOk = false; console.log(`   !! L${l.id} objective (${x},${z}) not on route (d=${distanceToRoute(lay.route, x, z).toFixed(1)})`); }
  }
  if (!(lay.areas.some((a) => a.kind === 'start') && lay.areas.some((a) => a.kind === 'event') && lay.areas.some((a) => a.kind === 'end'))) allAreaOk = false;
  for (const [x, z] of lay.route) {
    if (Math.hypot(x, z) > 80) { allBoundsOk = false; console.log(`   !! L${l.id} route point (${x},${z}) outside playable radius`); }
  }
  for (let i = 1; i < lay.route.length; i++) {
    if (Math.hypot(lay.route[i][0] - lay.route[i - 1][0], lay.route[i][1] - lay.route[i - 1][1]) < 4) { allSegOk = false; console.log(`   !! L${l.id} short seg ${i}`); }
  }
  if (lay.route[0][0] !== l.spawn.x || lay.route[0][1] !== l.spawn.z) { allObjOk = false; console.log(`   !! L${l.id} route start != spawn`); }
}
check(allSkelOk, '每关骨架章节与关卡章节一致');
check(allBandOk, 'v14 20 关路程全部落在目标区间（Ch1 600–900 / Ch2 800–1100 / Ch3 1000–1400 / Ch4 1200–1600 / Ch5 1400–1800）');
check(allObjOk, '20 关全部目标点/安全区/出生点都在路线上（≤0.6 m）');
check(allAreaOk, '每关都有 起点 / 中段事件区 / 终点区');
check(allBoundsOk, '路线全部在可玩范围 80 m 内（部分目标点本身位于 72 m 边缘）');
check(allSegOk, '路线相邻路点间距 ≥4 m（无重叠点）');
const lenList = LEVELS.map((l) => getLevelLayout(l.id).routeLengthM);
console.log('   路程表：' + lenList.map((v, i) => `L${i + 1}=${v}`).join(' '));
check(Math.min(...lenList) >= 600 && Math.max(...lenList) <= 1800, 'v14 路程总范围 600–1800 m');

console.log('\n== 3. L1 起步直道（v10 E2E 依赖） ==');
{
  const l1 = getLevelById(1);
  const lay = getLevelLayout(1);
  const p0 = lay.route[0];
  const p1 = lay.route[1];
  const dx = p1[0] - p0[0];
  check(Math.abs(p1[1] - p0[1]) < 0.01 && dx > 0, 'L1 路线首段沿 z=0 主路向东（不插入锚点，直道不被绕断）', `dx=${dx.toFixed(1)} dz=${(p1[1] - p0[1]).toFixed(2)}`);
  // 出生点 (-46,0) 沿 +x 到主路尽头 (56,0) 为 102 m 直道；剩余直道 ≥60 m 即满足 E2E 直线加速需求
  const straightRemain = 56 - p0[0];
  check(straightRemain >= 60 && Math.abs(p0[1]) < 0.01, 'L1 出生点前主路直道 ≥60 m（x: -46→+56，全长 102 m，z=0）', `remain=${straightRemain}m`);
  check(getSkeleton('pine_wide').hillAmp === 0, 'L1 骨架 pine_wide 地形起伏 = 0（直道平坦）');
  check(l1.spawn.x === p0[0] && l1.spawn.z === p0[1], 'L1 路线起点 = 出生点');
}

console.log('\n== 4. 地标 / 道具 / 天气参数 ==');
{
  let propOk = true;
  let lmOk = true;
  for (const l of LEVELS) {
    const lay = getLevelLayout(l.id);
    const pines = lay.props.filter((p) => p.kind === 'pine').length;
    const walls = lay.props.filter((p) => p.kind === 'snow_wall').length;
    const stakes = lay.props.filter((p) => p.kind === 'stake').length;
    if (pines > 36 || walls > 48 || stakes > 34) { propOk = false; console.log(`   !! L${l.id} props pine=${pines} wall=${walls} stake=${stakes}`); }
    if (lay.props.some((p) => Math.abs(p.x) > 89 || Math.abs(p.z) > 89)) { propOk = false; console.log(`   !! L${l.id} prop out of bounds`); }
    if (lay.landmarks.length < 2 || lay.landmarks.length > 4) { lmOk = false; console.log(`   !! L${l.id} landmarks=${lay.landmarks.length}`); }
    if (lay.weather.fogDensityMul < 0.9 || lay.weather.fogDensityMul > 1.2) { propOk = false; console.log(`   !! L${l.id} fog mul ${lay.weather.fogDensityMul}`); }
  }
  check(propOk, '道具数量在上限内且不越界（pine≤36 / wall≤48 / stake≤34），天气系数合理');
  check(lmOk, '每关 2–4 个地标');
  const usedKinds = new Set(LEVELS.flatMap((l) => getLevelLayout(l.id).landmarks.map((m) => m.kind)));
  check(usedKinds.size >= 6, '地标种类 ≥6 种', `used=${[...usedKinds].join(',')}`);
  const avgDepth = (ch: number) => {
    const ls = LEVELS.filter((l) => l.chapterId === ch);
    return ls.reduce((s, l) => s + getLevelLayout(l.id).snowDepth, 0) / ls.length;
  };
  check(avgDepth(5) > avgDepth(1), '第五章平均雪深 > 第一章（难度递进）', `${avgDepth(5).toFixed(2)} > ${avgDepth(1).toFixed(2)}`);
  const hillCh = (ch: number) => {
    const s = SKELETONS.filter((k) => k.chapterId === ch);
    return s.reduce((a, b) => a + b.hillAmp, 0) / s.length;
  };
  check(hillCh(4) > hillCh(1) && hillCh(5) > hillCh(1), '第四/五章地形起伏均值 > 第一章', `ch1=${hillCh(1).toFixed(2)} ch4=${hillCh(4).toFixed(2)} ch5=${hillCh(5).toFixed(2)}`);
  check(SKELETONS.filter((s) => s.hillAmp > 0).length >= 10, '≥10 套骨架有非零地形起伏');
}

console.log('\n== 5. 路程 → 限时重算 ==');
{
  let ok = true;
  for (const l of LEVELS) {
    const lay = getLevelLayout(l.id);
    const theo = theoreticalMinSec(l.chapterId, lay.routeLengthM);
    const need = computeTimeLimitSec(l.chapterId, lay.routeLengthM);
    const limit = l.timeLimitSec || 0;
    if (limit < need || limit < theo * 1.35) { ok = false; console.log(`   !! L${l.id} limit=${limit} need=${need} theo=${theo.toFixed(1)}`); }
    if ((l.timeLimitSec || 0) < l.twoStarTimeSec) { ok = false; console.log(`   !! L${l.id} twoStar > timeLimit`); }
    if (l.twoStarTimeSec < computeTwoStarTimeSec(l.chapterId, lay.routeLengthM)) { ok = false; console.log(`   !! L${l.id} twoStar=${l.twoStarTimeSec} < ${computeTwoStarTimeSec(l.chapterId, lay.routeLengthM)}`); }
  }
  check(ok, '20 关 timeLimitSec ≥ 理论最短 × 1.35 且 twoStarTimeSec ≤ timeLimitSec');
}

console.log('\n== 6. 指定车辆挑战关 ==');
{
  check(DESIGNATED_VEHICLE_LEVELS[10] === 'snowmobile' && DESIGinated(16) === 'tracked_rover' && DESIGinated(18) === 'tow_truck', '指定车表：L10 雪地摩托 / L16 履带车 / L18 拖车');
  for (const id of [10, 16, 18]) {
    const lvl = getLevelById(id);
    const vid = DESIGNATED_VEHICLE_LEVELS[id];
    check(lvl.recommendedVehicle === vid, `L${id} recommendedVehicle = ${vid}`);
    check(lvl.requirements?.requiredVehicle === vid, `L${id} requirements.requiredVehicle = ${vid}`);
    const good = evaluateReadiness(lvl, maxedSave(vid), vid);
    check(good.verdict === 'ready', `L${id} 指定车满配 → ready`, `verdict=${good.verdict} blockers=${good.blockers.join('/')}`);
    let blockedOthers = 0;
    for (const other of ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'] as VehicleId[]) {
      if (other === vid) continue;
      const s = maxedSave(other);
      const r = evaluateReadiness(lvl, s, other);
      if (r.verdict === 'underpowered' && r.blockers.some((b) => b.includes('指定车辆'))) blockedOthers++;
    }
    check(blockedOthers === 3, `L${id} 其余 3 种车型满配也被指定车辆门槛拦下`, `blocked=${blockedOthers}/3`);
  }
  const othersWithReq = LEVELS.filter((l) => l.requirements?.requiredVehicle && ![10, 16, 18].includes(l.id));
  check(othersWithReq.length === 0, '仅 L10/L16/L18 设指定车辆门槛（其他关自由选车）');
  const recCount: Record<string, number> = {};
  for (const l of LEVELS) recCount[l.recommendedVehicle] = (recCount[l.recommendedVehicle] || 0) + 1;
  check(Object.keys(recCount).length >= 4, '推荐车辆不再清一色铲雪车（4 种车型都被推荐）', JSON.stringify(recCount));
}

console.log('\n== 7. 采样与几何工具 ==');
{
  const lay = getLevelLayout(14);
  const samples = sampleRoute(lay.route, 8);
  check(samples.length >= Math.floor(lay.routeLengthM / 8) - 2, 'sampleRoute(8m) 采样点数正确', `samples=${samples.length} len=${lay.routeLengthM}`);
  check(samples.every((s) => Math.abs(Math.hypot(s.tx, s.tz) - 1) < 1e-6), '采样切向为单位向量');
  const r0 = lay.route[2];
  check(distanceToRoute(lay.route, r0[0], r0[1]) < 1e-6, 'distanceToRoute 对路线顶点 = 0');
  check(Math.abs(polylineLength(lay.route) - lay.routeLengthM) < 1.5, 'routeLengthM = 折线长度（四舍五入）');
}

function DESIGinated(id: number) { return DESIGNATED_VEHICLE_LEVELS[id]; }

console.log(`\nV11 P3 LAYOUT: ${pass} PASS / ${failN} FAIL`);
// silence unused import warnings
void computeLoadoutStats;
void VEHICLE_MAP;
process.exit(failN === 0 ? 0 : 1);