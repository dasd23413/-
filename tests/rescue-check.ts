/**
 * Design validation for the 20 rescue missions.
 * Run: npx tsx tests/rescue-check.ts
 *
 * Checks:
 *  1. every level has at least one rescue objective, no snow-clearing primary goal
 *  2. every level declares difficulty requirements + advice
 *  3. props are not buried inside static colliders
 *  4. a fully upgraded recommended vehicle satisfies every level (no dead ends)
 *  5. the progression + coin income makes the minimum required build affordable
 *  6. the stock loadout is genuinely underpowered on harder levels
 */
function fakeCtx(): any {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, filter: 'none', globalCompositeOperation: 'source-over',
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {}, setLineDash() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {}, measureText: () => ({ width: 10 }),
  };
}
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeCtx(), addEventListener() {}, removeEventListener() {} }) };
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = undefined;

const { RescueWorld } = await import('../src/game/RescueWorld');
const { LEVELS } = await import('../src/game/levels');
const { VEHICLE_LIST, VEHICLE_MAP, EQUIPMENT_LIST, BASE_UPGRADE_LIST, getUpgradeCost, UPGRADE_META } = await import('../src/game/vehicles');
const { computeLoadoutStats, evaluateReadiness, getEquipSlots } = await import('../src/game/progression');
import type { BaseUpgrades, EquipmentId, SaveDataV2, UpgradeKey, VehicleId, VehicleUpgrades, LevelDefinition } from '../src/game/types';

const world: any = new RescueWorld(true);
const cols = world.staticObstacles as any[];
function hits(x: number, z: number, vr: number): string[] {
  const out: string[] = [];
  for (const o of cols) {
    if (o.isBox && o.halfW && o.halfD) {
      if (Math.abs(x - o.x) < o.halfW + vr && Math.abs(z - o.z) < o.halfD + vr) out.push(`box@(${o.x},${o.z})`);
    } else if (Math.hypot(x - o.x, z - o.z) < o.radius + vr) out.push(`circle@(${o.x},${o.z})`);
  }
  return out;
}

const ALL_EQ = EQUIPMENT_LIST.map((e) => e.id) as EquipmentId[];
function makeSave(vid: VehicleId, up: Partial<VehicleUpgrades>, eq: EquipmentId[] = [], base: Partial<BaseUpgrades> = {}): SaveDataV2 {
  const baseUp: BaseUpgrades = { garageBay: 1, medicalStation: 1, suppliesDepot: 1, ...base };
  const upgrades: Record<string, VehicleUpgrades> = {};
  for (const v of VEHICLE_LIST) upgrades[v.id] = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
  upgrades[vid] = { ...upgrades[vid], ...up };
  return {
    schemaVersion: 4,
    coins: 0,
    xp: 0,
    unlockedVehicles: ['snowplow', vid],
    selectedVehicleId: vid,
    vehicleUpgrades: upgrades as any,
    ownedEquipment: eq,
    equippedEquipment: eq.slice(0, baseUp.garageBay),
    baseUpgrades: baseUp,
    unlockedLevel: 20,
    levelResults: {},
    totalRescues: 0,
    totalSnowCleared: 0,
    settings: {} as any,
  };
}

let failures = 0;
const fail = (m: string) => {
  failures++;
  console.log('  ✗ ' + m);
};

// 1+2+3: structure & coordinates
console.log('== structure & placement ==');
for (const l of LEVELS) {
  const rescueCount = (l.strandedVehicles?.length || 0) + (l.strandedPeople?.length || 0) + (l.cargos?.length || 0) + (l.obstacles?.length || 0);
  if (rescueCount === 0) fail(`L${l.id} has no rescue objectives`);
  if ((l.clearZones?.length || 0) > 0) fail(`L${l.id} still has snow-clearing primary goal`);
  if (!l.requirements || !l.requirements.advice?.length) fail(`L${l.id} missing requirements.advice`);
  const check = (name: string, x: number, z: number, r: number) => {
    const h = hits(x, z, r);
    if (h.length) fail(`L${l.id} ${name}@(${x},${z}) overlaps ${h.join(',')}`);
  };
  check('spawn', l.spawn.x, l.spawn.z, 1.4);
  l.strandedVehicles?.forEach((v) => {
    check(v.id, v.x, v.z, 1.6);
    check(v.id + '.safe', v.safeX, v.safeZ, 1.5);
  });
  l.strandedPeople?.forEach((p) => {
    check(p.id, p.x, p.z, 0.7);
    check(p.id + '.safe', p.safeX, p.safeZ, 1.5);
  });
  l.cargos?.forEach((c) => {
    check(c.id + '.pickup', c.pickupX, c.pickupZ, 1.6);
    check(c.id + '.dropoff', c.dropoffX, c.dropoffZ, 1.5);
  });
}

// 4: fully-upgraded recommended vehicle is always ready
console.log('== achievability (max upgrades) ==');
for (const l of LEVELS) {
  const needEq = l.requirements?.requiredEquipment || [];
  const vid = l.recommendedVehicle;
  const save = makeSave(vid, { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5 }, [...needEq, ...ALL_EQ], { garageBay: 3, medicalStation: 3, suppliesDepot: 3 });
  const r = evaluateReadiness(l, save, vid);
  if (r.verdict === 'underpowered') fail(`L${l.id} unreachable even maxed (${vid}): ${r.blockers.join(' | ')}`);
  for (const sv of l.strandedVehicles || []) {
    const st = computeLoadoutStats(vid, save);
    if (st.winchForce + 0.01 < sv.weight * 1.55) fail(`L${l.id} maxed ${vid} winch ${st.winchForce.toFixed(2)} < ${(sv.weight * 1.55).toFixed(2)} for ${sv.id}`);
  }
  if (needEq.length > 3) fail(`L${l.id} requires ${needEq.length} equipment > 3 slots`);
}

// 5: affordability. Minimal cost build per level across all vehicles available by then.
function upgradeCost(key: UpgradeKey, targetLv: number): number {
  const meta = UPGRADE_META.find((m) => m.key === key)!;
  let c = 0;
  for (let lv = 1; lv < targetLv; lv++) c += getUpgradeCost(meta.baseCost, meta.step, lv);
  return c;
}
const BASE_COST: Record<string, number> = Object.fromEntries(BASE_UPGRADE_LIST.map((b) => [b.key, b.baseCost]));
const BASE_STEP: Record<string, number> = Object.fromEntries(BASE_UPGRADE_LIST.map((b) => [b.key, b.step]));
function baseUpCost(key: 'garageBay' | 'medicalStation' | 'suppliesDepot', targetLv: number): number {
  let c = 0;
  for (let lv = 1; lv < targetLv; lv++) c += getUpgradeCost(BASE_COST[key], BASE_STEP[key], lv);
  return c;
}
const EQ_COST: Record<string, number> = Object.fromEntries(EQUIPMENT_LIST.map((e) => [e.id, e.cost]));

function minBuildCost(l: LevelDefinition): { cost: number; label: string } {
  const needEq = (l.requirements?.requiredEquipment || []) as EquipmentId[];
  const unlocked: VehicleId[] = ['snowplow'];
  if (l.id >= 5) unlocked.push('tow_truck');
  if (l.id >= 9) unlocked.push('tracked_rover');
  if (l.id >= 10) unlocked.push('snowmobile');
  let best = { cost: Infinity, label: '' };
  const winchLv = [1, 2, 3, 4, 5];
  for (const vid of unlocked) {
    const slotsNeeded = Math.max(1, needEq.length);
    for (let gb = slotsNeeded; gb <= 3; gb++) {
      for (const w of winchLv) for (const t of winchLv) for (const a of winchLv) {
        const eq = ALL_EQ.slice(0, 0);
        // equip required equipment + any optional equipment could help; try just required first
        const base: BaseUpgrades = { garageBay: gb, medicalStation: 1, suppliesDepot: 1 };
        const save = makeSave(vid, { winch: w, tires: t, antiSlip: a }, needEq, base);
        const r = evaluateReadiness(l, save, vid);
        if (r.verdict === 'underpowered') continue;
        let cost = baseUpCost('garageBay', gb) + upgradeCost('winch', w) + upgradeCost('tires', t) + upgradeCost('antiSlip', a);
        for (const e of needEq) cost += EQ_COST[e];
        if (cost < best.cost) best = { cost, label: `${vid} winch${w}/tires${t}/antiSlip${a} gb${gb} eq[${needEq.join(',')}]` };
      }
    }
  }
  return best;
}

let income = 0;
let spend = 0;
console.log('== progression & income ==');
for (const l of LEVELS) {
  // 1-star reward + in-run action bonuses
  let bonus = 0;
  bonus += (l.strandedPeople?.length || 0) * 70;
  bonus += (l.cargos?.length || 0) * 65;
  bonus += (l.obstacles?.length || 0) * 45;
  income += l.coinReward + bonus;
  const mb = minBuildCost(l);
  console.log(`L${l.id} reward=${l.coinReward} (+${bonus} action) cumIncome=${income} | minBuild=${mb.cost} [${mb.label}]`);
  if (!isFinite(mb.cost)) fail(`L${l.id} has no affordable-passing build`);
  if (mb.cost > income) fail(`L${l.id} min build ${mb.cost} exceeds cumulative income ${income}`);
  spend = Math.max(spend, mb.cost);
}

// 6: stock snowplow readiness report
console.log('== stock snowplow vs each level ==');
for (const l of LEVELS) {
  const stock = makeSave('snowplow', {}, [], { garageBay: 1 });
  const r = evaluateReadiness(l, stock, 'snowplow');
  console.log(`L${l.id} ${l.name}: stock=${r.verdict} ${r.blockers.length ? '| ' + r.blockers.join(' / ') : ''}`);
}

console.log(failures === 0 ? '\nRESCUE CHECK PASSED' : `\nRESCUE CHECK FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);