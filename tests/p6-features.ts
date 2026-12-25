/**
 * v9 P6 — gameplay depth + numeric re-verification.
 * Run: npx tsx tests/p6-features.ts
 *
 * Sections:
 *   A. 物资装卸动作：车厢内不再瞬装瞬卸 → 下车走到货箱/卸货圈按住动作键完成搬运（真实 RescueSimulation + RescueWorld）
 *      + 全流程打完 L3（装货 → 送达 → 救人 → 安全区送达 → 结算）
 *   B. 多目标连续救援节奏：45s 节奏窗口内连续完成里程碑 → flowChain 递增 + 节奏金币加成；超时窗口清零
 *   C. 装备 7 项逐项真实验收：heavy_winch / snow_chains / tow_strap / search_light / repair_kit / medical_kit / 担架
 *   D. L16–L20 门槛矩阵：初始配置 5 关全部 underpowered 且给出升级建议；满配全部 ready；并验证“只升车不配装备”仍被拦
 */
function fakeCtx(): any {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, filter: 'none', globalCompositeOperation: 'source-over',
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {}, setLineDash() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => null,
    getImageData: (_x?: number, _y?: number, w?: number, h?: number) => { const n = (w || 1) * (h || 1) * 4; const d = new Uint8ClampedArray(n); for (let i = 0; i < n; i += 4) { d[i] = 236; d[i + 1] = 241; d[i + 2] = 248; d[i + 3] = 255; } return { data: d }; },
    putImageData() {}, measureText: () => ({ width: 10 }), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
}
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeCtx(), addEventListener() {}, removeEventListener() {}, toDataURL: () => '' }) };
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = undefined;

const { RescueWorld } = await import('../src/game/RescueWorld');
const { setLocale } = await import('../src/i18n');
// This suite asserts Chinese HUD/fail copy; default locale is EN since v15 P12.
setLocale('zh');

const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { SnowParticleSystem } = await import('../src/game/SnowParticleSystem');
const { getLevelById, LEVELS } = await import('../src/game/levels');
const { VEHICLE_LIST, VEHICLE_MAP } = await import('../src/game/vehicles');
const { computeLoadoutStats, evaluateReadiness } = await import('../src/game/progression');
const { pickWorkerClip } = await import('../src/game/RescueAnimator');
const { MODEL_FILES } = await import('../src/game/ModelLibrary');
import type { BaseUpgrades, EquipmentId, LevelDefinition, SaveDataV2, VehicleId, VehicleUpgrades } from '../src/game/types';

const DT = 1 / 60;
const NEUTRAL: any = { steer: 0, throttle: 0, brake: 0, handbrake: false, actionHeld: false, actionJustPressed: false, detachJustPressed: false, exitJustPressed: false };

function makeSave(vid: VehicleId, up: Partial<VehicleUpgrades>, eq: EquipmentId[] = [], base: Partial<BaseUpgrades> = {}): SaveDataV2 {
  const baseUp: BaseUpgrades = { garageBay: 1, medicalStation: 1, suppliesDepot: 1, ...base };
  const upgrades: Record<string, VehicleUpgrades> = {};
  for (const v of VEHICLE_LIST) upgrades[v.id] = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
  upgrades[vid] = { ...upgrades[vid], ...up };
  return {
    schemaVersion: 4, coins: 0, xp: 0, unlockedVehicles: ['snowplow', vid], selectedVehicleId: vid,
    vehicleUpgrades: upgrades as any, ownedEquipment: eq, equippedEquipment: eq.slice(0, baseUp.garageBay),
    baseUpgrades: baseUp, unlockedLevel: 20, levelResults: {}, totalRescues: 0, totalSnowCleared: 0, settings: {} as any,
  };
}

function mkRig(level: LevelDefinition, save: SaveDataV2) {
  const world: any = new RescueWorld(true);
  world.loadMission(level);
  const particles: any = new SnowParticleSystem(true);
  const sim: any = new RescueSimulation(level, save, save.selectedVehicleId);
  let summary: any = null;
  let endCalls = 0;
  sim.onMissionEnd = (s: any) => { endCalls++; summary = s; };
  return { world, particles, sim, getSummary: () => summary, endCalls: () => endCalls };
}

let pass = 0, failN = 0;
function check(cond: boolean, label: string, detail = '') {
  if (cond) { pass++; console.log(`  ✓ ${label}${detail ? ' — ' + detail : ''}`); }
  else { failN++; console.log(`  ✗ ${label}${detail ? ' — ' + detail : ''}`); }
}
const f2 = (n: number) => n.toFixed(2);

// =====================================================================================
console.log('\n========== A. 物资装卸动作（下车搬运，车内不再瞬装瞬卸） ==========');
let stockLightTreatSec = -1;
let stockTreatSec = -1;
{
  const L3 = getLevelById(3);
  const stock = makeSave('snowplow', {});
  const ready = evaluateReadiness(L3, stock, 'snowplow');
  check(ready.verdict !== 'underpowered', 'L3 初始配置可出勤（不受其它门槛干扰）', `verdict=${ready.verdict}`);

  const rig = mkRig(L3, stock);
  const { sim, world, particles } = rig;
  const cargo = world.cargos[0];

  // park next to the crate (-36,28): truck at (-32.5,28) facing -x
  sim.position.set(-32.5, 0, 28); sim.yaw = -Math.PI / 2;
  let snap: any = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'pickup_cargo' && snap.contextAction.active === false, '车内靠货箱：只给提示（active=false），不再是可直接装载的动作',
    `ctx=${snap.contextAction.kind}/${snap.contextAction.label}/${snap.contextAction.subLabel}`);

  // hold action in the cab for 2 s — cargo must NOT load instantly
  for (let i = 0; i < 120; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true, actionJustPressed: i === 0 }, world, particles);
  check(cargo.state === 'waiting' && sim.cargoLoaded === 0, '车内按住动作键 2s：物资不会被瞬间装载', `state=${cargo.state} cargoLoaded=${sim.cargoLoaded}`);
  check(String(sim.statusBanner || '').includes('下车'), '车内按动作键：弹提示引导下车搬运', `banner="${sim.statusBanner}"`);

  // get out, walk to the crate, hold
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  check(sim.onFoot === true, '下车进入步行模式');
  sim.footX = -35.0; sim.footZ = 28; sim.footYaw = -Math.PI / 2;
  for (let i = 0; i < 43; i++) sim.step(DT, NEUTRAL, world, particles); // let alight timer finish (~0.7s)
  snap = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'pickup_cargo' && snap.contextAction.active === true && snap.contextAction.targetId === cargo.id,
    '步行走到货箱旁：出现「搬运物资」按住动作（active=true）', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
  check(sim.characterState === 'exited' && pickWorkerClip(sim.characterState) === 'Idle', '未按住时角色为站立 Idle', `state=${sim.characterState}`);

  // hold 0.5 s → partial progress + interacting/cargo → Crouch clip
  for (let i = 0; i < 30; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  const midProg = sim.cargoProgress;
  check(midProg > 0.3 && midProg < 0.75, '按住 0.5s：装货进度在推进（未完成）', `progress=${f2(midProg)}`);
  check(sim.characterState === 'interacting' && sim.interactSub === 'cargo', '按住期间角色状态 interacting / sub=cargo',
    `state=${sim.characterState} sub=${sim.interactSub}`);
  check(pickWorkerClip(sim.characterState, { speed: 0, sub: sim.interactSub }) === 'Crouch', '角色动画映射为 Crouch（弯腰搬箱）');
  check(snap.contextAction.progress > 0.3, 'HUD 动作按钮拿到真实进度 progress', `progress=${f2(snap.contextAction.progress)}`);

  // release → progress decays
  for (let i = 0; i < 14; i++) snap = sim.step(DT, NEUTRAL, world, particles);
  check(sim.cargoProgress < midProg * 0.5, '松开动作键：进度回落', `progress=${f2(sim.cargoProgress)}`);

  // hold until loaded
  let loadFrames = 0;
  for (; loadFrames < 180 && cargo.state === 'waiting'; loadFrames++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  const loadSec = loadFrames * DT;
  check(cargo.state === 'loaded' && sim.cargoLoaded === 1, '按住约 1.1s 完成装车：cargo=loaded，cargoLoaded=1', `hold=${f2(loadSec)}s state=${cargo.state}`);
  check(cargo.pickupGroup.visible === false && cargo.dropoffRing.visible === true, '装车后货箱隐藏、卸货绿圈显示');
  check(sim.flowChain === 1 && sim.flowChainMax === 1, '第一次里程碑 flowChain=1（无加成）', `chain=${sim.flowChain}`);
  check(String(sim.statusBanner || '').includes('搬上车'), '装车完成 banner 提示已搬上车', `banner="${sim.statusBanner}"`);
  check(snap.objectives.find((o: any) => o.kind === 'deliver_cargo')?.current === 0 && snap.stepsTotal === 2, '目标面板：货物 1/1 未送达前 stepsDone=0/2', `steps=${snap.stepsDone}/${snap.stepsTotal}`);

  // back into the cab
  sim.footX = sim.position.x + 1.6; sim.footZ = sim.position.z;
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  check(sim.onFoot === false, '走回车旁可重新上车');

  // teleport truck to the drop-off ring (38,-12) — cab must not unload
  sim.position.set(38, world.groundHeightAt(38, -12), -12); sim.yaw = 0;
  snap = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'dropoff_cargo' && snap.contextAction.active === false, '车内停在卸货区：只给提示（active=false）', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
  for (let i = 0; i < 120; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true, actionJustPressed: i === 0 }, world, particles);
  check(cargo.state === 'loaded' && sim.cargoLoaded === 1, '车内按住 2s：不会瞬间卸货', `state=${cargo.state}`);

  // exit, stand in the ring, hold 1.0 s
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.footX = 38; sim.footZ = -12;
  snap = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'dropoff_cargo' && snap.contextAction.active === true, '步行走进绿圈：出现「卸下物资」按住动作', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
  let unloadFrames = 0;
  for (; unloadFrames < 180 && cargo.state === 'loaded'; unloadFrames++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  const unloadSec = unloadFrames * DT;
  check(cargo.state === 'delivered' && sim.cargoLoaded === 0 && cargo.dropoffRing.visible === false, '按住约 1.0s 完成卸货：cargo=delivered', `hold=${f2(unloadSec)}s`);
  check(sim.flowChain === 2, '45s 内连续完成第二个里程碑：flowChain=2', `chain=${sim.flowChain}`);
  check(sim.coinsEarnedInRun === 65 + 30, '卸货 65 金币 + 连击 ×2 节奏加成 30 金币', `coins=${sim.coinsEarnedInRun}`);
  check(String(sim.statusBanner || '').includes('连续救援×2'), '连击 banner 显示「连续救援×2 节奏加成」', `banner="${sim.statusBanner}"`);
  check(snap.stepsDone === 1 && snap.stepsTotal === 2, 'HUD 步骤进度 1/2', `steps=${snap.stepsDone}/${snap.stepsTotal}`);

  // ---- continue: rescue the ranger (16,-8) and deliver to safe zone (-30,30) → full L3 clear
  sim.footX = sim.position.x + 1.6; sim.footZ = sim.position.z;
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.position.set(16, world.groundHeightAt(16, -13), -13); sim.yaw = 0;
  sim.step(DT, NEUTRAL, world, particles);
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.footX = 16; sim.footZ = -8.6;
  snap = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'treat_person' && snap.contextAction.active === true, '走到受困人员旁：出现「救助受困人员」', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
  const sp = world.strandedPeople[0];
  let treatFrames = 0;
  for (; treatFrames < 260 && sp.state === 'waiting'; treatFrames++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  stockLightTreatSec = treatFrames * DT;
  check(sp.state === 'following', '轻伤人员按住完成救治 → following', `hold=${f2(stockLightTreatSec)}s`);
  check(sim.flowChain === 3 && sim.coinsEarnedInRun === 65 + 30 + 40, '第三个里程碑：flowChain=3，节奏加成 +40', `chain=${sim.flowChain} coins=${sim.coinsEarnedInRun}`);
  // walk back to truck, board
  sim.footX = sim.position.x + 1.8; sim.footZ = sim.position.z;
  sim.step(DT, NEUTRAL, world, particles);
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  check(sim.onFoot === false && sim.passengers === 1 && sp.state === 'aboard', '带回车上：following 人员自动上车（passengers=1）', `passengers=${sim.passengers} state=${sp.state}`);
  // drive to safe zone by teleport (sim already validated driving in L14 tests)
  sim.position.set(-30, world.groundHeightAt(-30, 30), 30); sim.yaw = 0;
  snap = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'dropoff_person', '停在安全区：出现「送达人员」', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
  sim.step(DT, { ...NEUTRAL, actionJustPressed: true }, world, particles);
  const sum = rig.getSummary();
  check(sp.state === 'rescued' && sum?.success === true, '送达后 L3 全目标完成 → 结算成功', sum ? `elapsed=${sum.elapsedSec}s stars=${sum.stars} coins=${sum.coinsEarned}` : 'no summary');
  check(sum?.flowChainMax === 4, '结算记录最高连击 flowChainMax=4', `flowChainMax=${sum?.flowChainMax}`);
  check(sum?.stepsDone === 2 && sum?.stepsTotal === 2, '结算记录步骤 2/2', `${sum?.stepsDone}/${sum?.stepsTotal}`);
  check(sum?.stars === 3 && sum?.damagePct === 0, '0 伤害 + 快速完成 → 3 星', `stars=${sum?.stars} dmg=${sum?.damagePct}%`);
  check(rig.endCalls() === 1, '结算只触发一次', `calls=${rig.endCalls()}`);
  stockTreatSec = stockLightTreatSec;
}

// A2: vehicle parked far from the crate → cannot load on foot
{
  const L3 = getLevelById(3);
  const rig = mkRig(L3, makeSave('snowplow', {}));
  const { sim, world, particles } = rig;
  sim.position.set(-20, 0, 28); sim.yaw = -Math.PI / 2; // 16 m from crate (-36,28)
  sim.step(DT, NEUTRAL, world, particles);
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.footX = -35.6; sim.footZ = 28;
  let snap: any = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'pickup_cargo' && snap.contextAction.active === false && String(snap.contextAction.subLabel).includes('把车开到货箱旁'),
    '车没停在货箱旁：步行到货箱只提示「把车开到货箱旁」', `ctx=${snap.contextAction.kind} active=${snap.contextAction.active} sub="${snap.contextAction.subLabel}"`);
  for (let i = 0; i < 120; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true, actionJustPressed: i === 0 }, world, particles);
  check(world.cargos[0].state === 'waiting' && sim.cargoLoaded === 0, '车太远时按住动作键也不会装车', `state=${world.cargos[0].state}`);
}

// A3: cargo hold is cancelled again by the vehicle's own enter range only when crate is far — sanity on L16 data
{
  const L16 = getLevelById(16);
  check(L16.cargos?.length === 1 && L16.cargos[0].radius === 5.5, 'L16 携带 1 批应急药品（半径 5.5 卸货圈）');
}

// =====================================================================================
console.log('\n========== B. 多目标连续救援节奏（45s 节奏窗口） ==========');
{
  const L3 = getLevelById(3);
  const rig = mkRig(L3, makeSave('snowplow', {}));
  const { sim, world, particles } = rig;
  const cargo = world.cargos[0];
  sim.position.set(-32.5, 0, 28); sim.yaw = -Math.PI / 2;
  sim.step(DT, NEUTRAL, world, particles);
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.footX = -35; sim.footZ = 28;
  let snap: any = sim.step(DT, NEUTRAL, world, particles);
  for (let i = 0; i < 180 && cargo.state === 'waiting'; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  check(cargo.state === 'loaded' && sim.flowChain === 1 && sim.flowChainTimer > 44, '装载完成：flowChain=1，节奏窗口启动（45s）', `timer=${f2(sim.flowChainTimer)}`);
  // board again, park inside the drop-off ring (38,-12), get out, then WAIT 46 s before unloading
  sim.footX = sim.position.x + 1.6; sim.footZ = sim.position.z;
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.position.set(38, world.groundHeightAt(38, -12), -12); sim.yaw = 0;
  sim.step(DT, NEUTRAL, world, particles);
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  sim.footX = 38; sim.footZ = -12;
  for (let i = 0; i < 46 * 60 + 30; i++) snap = sim.step(DT, NEUTRAL, world, particles);
  check(sim.flowChain === 0 && sim.flowChainTimer === 0, '超过 45s 节奏窗口：连击归零', `chain=${sim.flowChain} timer=${f2(sim.flowChainTimer)}`);
  snap = sim.step(DT, NEUTRAL, world, particles);
  check(snap.contextAction.kind === 'dropoff_cargo' && snap.contextAction.active === true, '超时后仍可正常卸货');
  for (let i = 0; i < 180 && cargo.state === 'loaded'; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  check(cargo.state === 'delivered' && sim.flowChain === 1 && sim.flowChainMax === 1, '超时后完成：重新从 flowChain=1 计数', `chain=${sim.flowChain} max=${sim.flowChainMax}`);
  check(sim.coinsEarnedInRun === 65, '超时后无节奏加成（仅 65 卸货金币）', `coins=${sim.coinsEarnedInRun}`);
  check(!String(sim.statusBanner || '').includes('连续救援'), '超时后 banner 不带连击文案', `banner="${sim.statusBanner}"`);
}

// =====================================================================================
console.log('\n========== C. 装备 7 项逐项真实验收 ==========');

// --- C1 heavy_winch ---------------------------------------------------------------
{
  const L18 = getLevelById(18);
  const s0 = computeLoadoutStats('tow_truck', makeSave('tow_truck', { winch: 4 }));
  const s1 = computeLoadoutStats('tow_truck', makeSave('tow_truck', { winch: 4 }, ['heavy_winch']));
  check(Math.abs(s1.winchForce - s0.winchForce * 1.3) < 1e-6, 'heavy_winch：牵引力 ×1.3', `${f2(s0.winchForce)}t → ${f2(s1.winchForce)}t`);
  check(Math.abs(s1.winchMaxLen - (s0.winchMaxLen + 3)) < 1e-6, 'heavy_winch：绞盘绳长 +3m', `${s0.winchMaxLen}m → ${s1.winchMaxLen}m`);
  const run = (save: SaveDataV2) => {
    const rig = mkRig(L18, save);
    const { sim, world, particles } = rig;
    const sv = world.strandedVehicles[0];
    sim.position.set(sv.x - 9, 0, sv.z); sim.yaw = Math.PI / 2;
    sim.step(DT, NEUTRAL, world, particles);
    sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
    const rear = sim.getHookAnchor();
    sim.footX = rear.x; sim.footZ = rear.z;
    let snap: any = sim.step(DT, NEUTRAL, world, particles);
    const ctx = snap.contextAction;
    for (let i = 0; i < 100 && !sim.attachedVehicle; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: i > 0, actionJustPressed: i === 0 }, world, particles);
    return { ctx, attached: Boolean(sim.attachedVehicle), banner: sim.statusBanner, sim, sv };
  };
  const noH = run(makeSave('tow_truck', { winch: 4 }));
  check(noH.ctx.kind === 'attach_winch' && noH.ctx.active === false && !noH.attached, 'L18 拖车绞盘 Lv4 无重型绞盘：牵引力不足拦下（不挂缆）', `force=${f2(noH.sim.stats.winchForce)}t need=${f2(noH.sv.weight * 1.55)}t ctx=${noH.ctx.label}`);
  check(String(noH.banner || '').includes('牵引力不足'), '牵引不足时给出升级建议 banner', `banner="${noH.banner}"`);
  const withH = run(makeSave('tow_truck', { winch: 4 }, ['heavy_winch']));
  check(withH.ctx.kind === 'attach_winch' && withH.ctx.active === true && withH.attached, 'L18 拖车绞盘 Lv4 + 重型绞盘：可挂缆并真实挂上', `force=${f2(withH.sim.stats.winchForce)}t attached=${withH.attached}`);
  check(evaluateReadiness(L18, makeSave('tow_truck', { winch: 4 }), 'tow_truck').verdict === 'underpowered' && evaluateReadiness(L18, makeSave('tow_truck', { winch: 4 }, ['heavy_winch']), 'tow_truck').verdict === 'ready',
    'L18 门槛：Lv4 无装备 underpowered → Lv4+重型绞盘 ready');
}

// --- C2 tow_strap -----------------------------------------------------------------
{
  const L5 = getLevelById(5);
  const s0 = computeLoadoutStats('tow_truck', makeSave('tow_truck', {}));
  const s1 = computeLoadoutStats('tow_truck', makeSave('tow_truck', {}, ['tow_strap']));
  check(Math.abs(s1.winchForce - s0.winchForce * 1.05) < 1e-6, 'tow_strap：牵引力 ×1.05', `${f2(s0.winchForce)}t → ${f2(s1.winchForce)}t`);
  check(Math.abs(s1.winchMaxLen - (s0.winchMaxLen + 2)) < 1e-6, 'tow_strap：绞盘绳长 +2m', `${s0.winchMaxLen}m → ${s1.winchMaxLen}m`);
  const run = (save: SaveDataV2) => {
    const rig = mkRig(L5, save);
    const { sim, world, particles } = rig;
    const sv = world.strandedVehicles[0];
    // find a parking distance whose REAL cable span sits in the gap (19.4 m .. 21.4 m)
    let placed = false, cable = 0;
    for (let D = 13; D <= 20 && !placed; D += 0.2) {
      const dx = sv.x, dz = sv.z;
      const len = Math.hypot(dx, dz);
      const ux = dx / len, uz = dz / len;
      sim.position.set(sv.x - ux * D, 0, sv.z - uz * D);
      sim.yaw = Math.atan2(ux, uz);
      sim.forwardSpeed = 0;
      sim.step(DT, NEUTRAL, world, particles);
      const rear = sim.getHookAnchor();
      const hookX = sv.x + Math.sin(sv.yaw) * 1.6, hookZ = sv.z + Math.cos(sv.yaw) * 1.6;
      cable = Math.hypot(rear.x - hookX, rear.z - hookZ);
      if (cable >= 19.8 && cable <= 20.8) placed = true;
    }
    sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
    const rear = sim.getHookAnchor();
    sim.footX = rear.x; sim.footZ = rear.z;
    let snap: any = sim.step(DT, NEUTRAL, world, particles);
    const ctx = { ...snap.contextAction };
    for (let i = 0; i < 100 && !sim.attachedVehicle; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    return { placed, cable, ctx, attached: Boolean(sim.attachedVehicle), maxLen: sim.stats.winchMaxLen };
  };
  const noS = run(makeSave('tow_truck', {}));
  check(noS.placed, 'L5 找到缆距 19.8–20.8m 的停车位（真实锚点→挂钩距离）', `cable=${f2(noS.cable)}m maxLen=${noS.maxLen}m`);
  check(!noS.attached && noS.ctx.kind !== 'attach_winch', '无拖车绳（绳长 19m+0.4）：超出绳长够不到挂钩 → 无法挂缆', `ctx=${noS.ctx.kind}/${noS.ctx.label}`);
  const withS = run(makeSave('tow_truck', {}, ['tow_strap']));
  check(withS.attached && withS.ctx.kind === 'attach_winch' && withS.ctx.active === true, '+拖车绳（绳长 21m+0.4）：同一位置可挂缆并挂上', `cable=${f2(withS.cable)}m attached=${withS.attached}`);
}

// --- C3 snow_chains ---------------------------------------------------------------
{
  const base = computeLoadoutStats('tow_truck', makeSave('tow_truck', {}));
  const chain = computeLoadoutStats('tow_truck', makeSave('tow_truck', {}, ['snow_chains']));
  check(Math.abs(chain.gripIce - (base.gripIce + 0.18)) < 1e-6, 'snow_chains：冰面抓地 +0.18', `${f2(base.gripIce)} → ${f2(chain.gripIce)}`);
  check(Math.abs(chain.gripSnow - (base.gripSnow + 0.05)) < 1e-6, 'snow_chains：雪地抓地 +0.05', `${f2(base.gripSnow)} → ${f2(chain.gripSnow)}`);
  check(Math.abs(chain.deepSnowPenalty - (base.deepSnowPenalty - 0.02)) < 1e-6, 'snow_chains：深雪阻力 −0.02', `${f2(base.deepSnowPenalty)} → ${f2(chain.deepSnowPenalty)}`);
  check(Math.abs(chain.gripAsphalt - (base.gripAsphalt + 0.02)) < 1e-6, 'snow_chains：柏油抓地 +0.02', `${f2(base.gripAsphalt)} → ${f2(chain.gripAsphalt)}`);
  const iceRun = (save: SaveDataV2) => {
    const rig = mkRig(getLevelById(3), save);
    const { sim, world, particles } = rig;
    sim.position.set(38, 0, 22); sim.yaw = 0;
    let maxLat = 0; const surfaces = new Set<string>();
    for (let t = 0; t < 2.5; t += DT) {
      sim.position.x = Math.max(34, Math.min(44, sim.position.x));
      sim.step(DT, { ...NEUTRAL, throttle: 1, steer: 1 }, world, particles);
      surfaces.add(sim.currentSurface);
      maxLat = Math.max(maxLat, Math.abs(sim.lateralSpeed));
    }
    return { maxLat, surfaces: [...surfaces].join('/'), v: sim.forwardSpeed };
  };
  const a = iceRun(makeSave('tow_truck', {}));
  const b = iceRun(makeSave('tow_truck', {}, ['snow_chains']));
  check(a.surfaces.includes('ice') && b.surfaces.includes('ice'), '冰湖测试路面=ice', `${a.surfaces} | ${b.surfaces}`);
  check(b.maxLat < a.maxLat * 0.92, '冰面转向实测：装防滑链侧滑明显更小', `无链 maxLateral=${f2(a.maxLat)}m/s → 有链 ${f2(b.maxLat)}m/s`);
  const L6 = getLevelById(6);
  const rNo = evaluateReadiness(L6, makeSave('snowplow', {}), 'snowplow');
  const rYes = evaluateReadiness(L6, makeSave('snowplow', {}, ['snow_chains'], { garageBay: 1 }), 'snowplow');
  check(rNo.blockers.some((x: string) => x.includes('冰面抓地')) && !rYes.blockers.some((x: string) => x.includes('冰面抓地')),
    'L6（需冰面抓地 68%）：无链被拦 → 装防滑链后拦截消失', `no=[${rNo.blockers.join(' | ')}] yes=[${rYes.blockers.join(' | ')}]`);
}

// --- C4 search_light --------------------------------------------------------------
{
  const s0 = computeLoadoutStats('tow_truck', makeSave('tow_truck', {}));
  const s1 = computeLoadoutStats('tow_truck', makeSave('tow_truck', {}, ['search_light']));
  check(s0.searchLightMult === 1 && Math.abs(s1.searchLightMult - 1.6) < 1e-6, 'search_light：searchLightMult 1 → 1.6', `${s0.searchLightMult} → ${s1.searchLightMult}`);
  try {
    const { RescueVehicleRig } = await import('../src/game/VehicleModels');
    const up = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
    const m = new RescueVehicleRig('tow_truck', up as any, false);
    m.applyEquipment([]); m.setLightingMode(true, false);
    const i0 = m.getHeadlightIntensity(), d0 = m.getHeadlightDistance();
    m.applyEquipment(['search_light']); m.setLightingMode(true, false);
    const i1 = m.getHeadlightIntensity(), d1 = m.getHeadlightDistance();
    check(Math.abs(i1 / i0 - 1.6) < 0.02, '夜间车灯真实模型：装探照灯后大灯强度 ×1.6', `${f2(i0)} → ${f2(i1)}`);
    check(d1 >= d0, '夜间车灯照射距离不缩短', `${d0}m → ${d1}m`);
    check(m.group.children.length > 0, '探照灯装备挂载到车辆模型（applyEquipment 正常执行）');
  } catch (e: any) {
    check(false, 'VehicleModels 车灯真实模型测试', 'exception: ' + (e?.message || e));
  }
}

// --- C5 repair_kit ------------------------------------------------------------------
{
  const s0 = computeLoadoutStats('snowplow', makeSave('snowplow', {}));
  const s1 = computeLoadoutStats('snowplow', makeSave('snowplow', {}, ['repair_kit']));
  check(s0.repairCharges === 0 && s1.repairCharges === 2, 'repair_kit：维修次数 0 → 2', `${s0.repairCharges} → ${s1.repairCharges}`);
  check(s0.damageMultiplier === 1 && Math.abs(s1.damageMultiplier - 0.85) < 1e-6, 'repair_kit：碰撞损伤 ×0.85', `${s0.damageMultiplier} → ${s1.damageMultiplier}`);
  const hit = (save: SaveDataV2) => {
    const rig = mkRig(getLevelById(3), save);
    const { sim, world, particles } = rig;
    sim.step(DT, NEUTRAL, world, particles);
    const hp0 = sim.health;
    (sim as any).applyCollisionImpact(12);
    const dmg = hp0 - sim.health;
    return { rig, dmg, hp0 };
  };
  const noKit = hit(makeSave('snowplow', {}));
  const kit = hit(makeSave('snowplow', {}, ['repair_kit']));
  check(kit.dmg > 0 && Math.abs(kit.dmg / noKit.dmg - 0.85) < 1e-6, '同一次 12m/s 撞击：装维修包实际掉血 ×0.85', `${f2(noKit.dmg)} → ${f2(kit.dmg)}`);
  // field repair: no kit → no use_repair action; with kit → hold 2.4s restores 40%
  {
    const { sim, world, particles } = noKit.rig;
    sim.health = sim.maxHealth * 0.5;
    let seen = '';
    for (let i = 0; i < 30; i++) { const sn: any = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles); seen = sn.contextAction.kind; }
    check(seen !== 'use_repair' && sim.health <= sim.maxHealth * 0.5 + 0.001, '无维修包：半血状态不出现「抢修车辆」，按住也无效果', `ctx=${seen} hp=${f2(sim.health)}`);
  }
  {
    const { sim, world, particles } = kit.rig;
    sim.health = sim.maxHealth * 0.5;
    sim.forwardSpeed = 0;
    let snap: any = sim.step(DT, NEUTRAL, world, particles);
    check(snap.contextAction.kind === 'use_repair' && snap.contextAction.active === true, '有维修包 + 停车半血：出现「抢修车辆」', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
    const hpBefore = sim.health;
    let frames = 0;
    for (; frames < 200 && sim.repairsLeft === 2; frames++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    check(sim.repairsLeft === 1 && Math.abs(sim.health - Math.min(sim.maxHealth, hpBefore + sim.maxHealth * 0.4)) < 0.5, '按住 2.4s：修复 40% 耐久，次数 2→1', `hold=${f2(frames * DT)}s hp ${f2(hpBefore)}→${f2(sim.health)} left=${sim.repairsLeft}`);
  }
}

// --- C6 medical_kit + C7 担架（equip_stretcher）----------------------------------------
{
  const s0 = computeLoadoutStats('tracked_rover', makeSave('tracked_rover', { tires: 5 }));
  const s1 = computeLoadoutStats('tracked_rover', makeSave('tracked_rover', { tires: 5 }, ['medical_kit']));
  check(s0.rescueSpeedMult === 1 && Math.abs(s1.rescueSpeedMult - 1.45) < 1e-6, 'medical_kit：救治速度 ×1.45', `${s0.rescueSpeedMult} → ${s1.rescueSpeedMult}`);
  check(MODEL_FILES['equipment/stretcher'] === 'models/equipment/equip_stretcher.glb', '担架 GLB 资产登记在 ModelLibrary（equip_stretcher.glb）');

  const L17 = getLevelById(17);
  const goToPerson = (save: SaveDataV2) => {
    const rig = mkRig(L17, save);
    const { sim, world, particles } = rig;
    const sp = world.strandedPeople[0];
    sim.position.set(sp.x, 0, sp.z - 6); sim.yaw = 0;
    sim.step(DT, NEUTRAL, world, particles);
    sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
    sim.footX = sp.x; sim.footZ = sp.z - 1.2; sim.footYaw = 0;
    let snap: any = sim.step(DT, NEUTRAL, world, particles);
    return { rig, sim, world, particles, sp, snap };
  };
  // no kit → blocked
  {
    const { sim, world, particles, sp, snap } = goToPerson(makeSave('tracked_rover', { tires: 5 }, [], { garageBay: 1 }));
    check(snap.contextAction.kind === 'treat_person' && snap.contextAction.active === false && snap.contextAction.label === '需要急救包', '重伤员无急救包：动作被拦（需要急救包）', `ctx=${snap.contextAction.label}/${snap.contextAction.subLabel}`);
    let s: any = snap;
    let bannerOnPress = '';
    for (let i = 0; i < 180; i++) {
      s = sim.step(DT, { ...NEUTRAL, actionHeld: true, actionJustPressed: i === 0 }, world, particles);
      if (i === 0) bannerOnPress = String(sim.statusBanner || '');
    }
    check(sp.treatment === 0 && sp.state === 'waiting' && bannerOnPress.includes('急救医疗包'), '无急救包按住 3s：治疗进度保持 0 并提示需要急救医疗包', `treatment=${sp.treatment} banner="${bannerOnPress}"`);
  }
  // with kit → real treat timer → carried on stretcher → tail auto-board
  {
    const { sim, world, particles, sp, snap } = goToPerson(makeSave('tracked_rover', { tires: 5 }, ['medical_kit'], { garageBay: 1 }));
    check(snap.contextAction.kind === 'treat_person' && snap.contextAction.active === true, '有急救包：出现「急救重伤员」', `ctx=${snap.contextAction.kind}/${snap.contextAction.label}`);
    let frames = 0, s: any = snap;
    for (; frames < 300 && sp.state === 'waiting'; frames++) s = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    const sec = frames * DT;
    check(sp.state === 'following' && sp.carried === true && sim.carriedPersonId === sp.id, '重伤员救治完成：上担架（carried=true, carriedPersonId 绑定）', `treat=${f2(sec)}s（基准 4.2s / 1.45 ≈ 2.90s）`);
    check(Math.abs(sec - 4.2 / 1.45) < 0.25, '救治耗时 = 4.2s ÷ 1.45（真实速度生效）', `measured=${f2(sec)}s`);
    sim.step(DT, NEUTRAL, world, particles); // next frame releases treatActive
    check(sim.characterState === 'carrying' && pickWorkerClip('carrying') === 'CarryWalk', '角色状态 carrying → CarryWalk 动画', `state=${sim.characterState}`);
    // walk to the tail anchor → auto board
    const rear = sim.getHookAnchor();
    sim.footX = rear.x + 2.6; sim.footZ = rear.z + 0.4; sim.footYaw = 0; // 2.63 m from tail (≤3.3) but outside the 3.2 enter range? ensure >3.2 from center
    if (Math.hypot(sim.footX - sim.position.x, sim.footZ - sim.position.z) < 3.25) { sim.footX = rear.x + 2.9; sim.footZ = rear.z; }
    s = sim.step(DT, NEUTRAL, world, particles);
    check(sp.state === 'aboard' && sim.passengers === 1 && sim.carriedPersonId === null, '抬到车尾 3.3m 内：自动装车（aboard, passengers=1）', `state=${sp.state} passengers=${sim.passengers} banner="${sim.statusBanner}"`);
  }
  // light casualty treat speed with kit (L3 ranger) vs stock measured in section A
  {
    const rig = mkRig(getLevelById(3), makeSave('snowplow', {}, ['medical_kit'], { garageBay: 1 }));
    const { sim, world, particles } = rig;
    sim.position.set(16, 0, -13); sim.yaw = 0;
    sim.step(DT, NEUTRAL, world, particles);
    sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
    sim.footX = 16; sim.footZ = -8.6;
    sim.step(DT, NEUTRAL, world, particles);
    const sp = world.strandedPeople[0];
    let frames = 0;
    for (; frames < 260 && sp.state === 'waiting'; frames++) sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    const sec = frames * DT;
    check(Math.abs(sec - 2.2 / 1.45) < 0.2 && stockTreatSec > 2.0, '轻伤救治：无急救包 vs 有急救包实测提速 ×1.45', `无包 ${f2(stockTreatSec)}s → 有包 ${f2(sec)}s`);
  }
}

// =====================================================================================
console.log('\n========== D. L16–L20 门槛矩阵：初始配置 vs 满配 ==========');
const STOCK = makeSave('snowplow', {}, [], { garageBay: 1 });
const MAXED_ALL: EquipmentId[] = ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit'];
function maxedSave(vid: VehicleId, equipped: EquipmentId[]): SaveDataV2 {
  return makeSave(vid, { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5 }, MAXED_ALL, { garageBay: 3, medicalStation: 3, suppliesDepot: 3 });
}
// per-level best loadout: recommended vehicle lvl5 + required equipment (+ heavy_winch when winch matters)
const PLAN: { id: number; vid: VehicleId; eq: EquipmentId[] }[] = [
  { id: 16, vid: 'tracked_rover', eq: ['search_light'] },
  { id: 17, vid: 'tracked_rover', eq: ['medical_kit', 'snow_chains'] },
  { id: 18, vid: 'tow_truck', eq: ['heavy_winch', 'snow_chains'] },
  { id: 19, vid: 'tracked_rover', eq: ['search_light', 'snow_chains', 'medical_kit'] },
  { id: 20, vid: 'tow_truck', eq: ['medical_kit', 'search_light', 'heavy_winch'] },
];
for (const p of PLAN) {
  const lvl = getLevelById(p.id);
  const rStock = evaluateReadiness(lvl, STOCK, 'snowplow');
  check(rStock.verdict === 'underpowered' && rStock.blockers.length >= 1 && rStock.advice.length >= 1,
    `L${p.id} ${lvl.name}：初始配置被门槛拦下`, `blockers=[${rStock.blockers.join(' / ')}] advice=[${rStock.advice[0] || ''}]`);
  const save = maxedSave(p.vid, p.eq);
  save.equippedEquipment = p.eq;
  const rMax = evaluateReadiness(lvl, save, p.vid);
  check(rMax.verdict === 'ready', `L${p.id}：满配 ${p.vid} + [${p.eq.join(',')}] → ready`, `verdict=${rMax.verdict}`);
  // L18 只有牵引力门槛（满级绞盘即可过关）；带 requiredEquipment 的关卡：只升满车不配装备仍必须被拦
  if ((lvl.requirements?.requiredEquipment || []).length > 0) {
    const saveNoEq = maxedSave(p.vid, []);
    saveNoEq.equippedEquipment = [];
    const rNoEq = evaluateReadiness(lvl, saveNoEq, p.vid);
    check(rNoEq.verdict === 'underpowered', `L${p.id}：只满级车辆不配装备 → 仍被拦（必须配置装备）`, `blockers=[${rNoEq.blockers.join(' / ')}]`);
  } else {
    // and on L18 a cheaper build (winch Lv4 + heavy_winch) is required if you don't max the winch
    const rMid = evaluateReadiness(lvl, makeSave(p.vid, { winch: 4 }, []), p.vid);
    check(rMid.verdict === 'underpowered', `L${p.id}：绞盘只到 Lv4 且无重型绞盘 → 被拦`, `blockers=[${rMid.blockers.join(' / ')}]`);
  }
}
// The “wrong vehicle” case: snowmobile (cheap) cannot pass L20 even maxed + equipment
{
  const lvl = getLevelById(20);
  const save = maxedSave('snowmobile', ['medical_kit', 'search_light', 'heavy_winch']);
  save.equippedEquipment = ['medical_kit', 'search_light', 'heavy_winch'];
  const r = evaluateReadiness(lvl, save, 'snowmobile');
  check(r.verdict === 'underpowered', 'L20：满配雪地摩托（耐久 78 / 绞盘不足）仍被拦 → 后期必须选对车型', `blockers=[${r.blockers.join(' / ')}]`);
}
// Every level 16–20 exists and level count intact
check(LEVELS.length === 20, '关卡总数仍为 20 关', `levels=${LEVELS.length}`);

console.log(`\nP6 FEATURES: ${pass} PASS / ${failN} FAIL`);
process.exit(failN === 0 ? 0 : 1);