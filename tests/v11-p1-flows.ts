/**
 * v11 P1 — 救援体验全盘测试（无渲染合成世界桩）。
 * Run: npx tsx tests/v11-p1-flows.ts
 * 覆盖：人员救援分步（检查伤情 → 搀扶/急救 → 担架/随行 → 上车 → 送达）、车辆脱困准备（检查 → 铲雪 → 挂缆）、
 *       翻车翻正（180 s 窗口、回填 28%、放弃/超时结算）、20 关目标多步检查、动画回退表。
 */
import type { DrivingInput } from '../src/game/RescueSimulation';

function fakeCtx(): any {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, filter: 'none', globalCompositeOperation: 'source-over',
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {}, setLineDash() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => null,
    getImageData: (_x?: number, _y?: number, w?: number, h?: number) => { const n = (w || 1) * (h || 1) * 4; const d = new Uint8ClampedArray(n); for (let i = 0; i < n; i += 4) { d[i] = 236; d[i + 1] = 241; d[i + 2] = 248; d[i + 3] = 255; } return { data: d }; }, putImageData() {}, measureText: () => ({ width: 10 }),
  };
}
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeCtx(), addEventListener() {}, removeEventListener() {} }) };
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = undefined;

const { setLocale } = await import('../src/i18n');
// This suite asserts Chinese HUD/fail copy; default locale is EN since v15 P12.
setLocale('zh');

const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { LEVELS } = await import('../src/game/levels');
const { createDefaultSave } = await import('../src/game/SaveManager');
const { pickWorkerClip, resolveClip, FUTURE_CLIP_FALLBACK, REQUIRED_CLIPS } = await import('../src/game/RescueAnimator');

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
  else { failures++; console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
}
const input = (p: Partial<DrivingInput> = {}): DrivingInput => ({
  steer: 0, throttle: 0, brake: 0, handbrake: false,
  actionHeld: false, actionJustPressed: false, detachJustPressed: false, exitJustPressed: false, ...p,
});
const particles: any = { emitSpray: () => {}, emitBurst: () => {}, update: () => {} };
function makeWorld(overrides: Record<string, unknown> = {}) {
  const world: any = {
    groundHeightAt: () => 0, getSurfaceAt: () => 'snow', clearSnowAt: () => 0, markTireTracks: () => {},
    mounds: [], obstacles: [], staticObstacles: [], strandedVehicles: [], strandedPeople: [], cargos: [], clearZones: [],
    winchLine: { visible: false }, updateWinchVisual(visible: boolean) { world.winchLine.visible = visible; },
    ...overrides,
  };
  return world;
}
function run(sim: any, world: any, seconds: number, inp: DrivingInput, dt = 1 / 60) {
  let snap: any = null;
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) snap = sim.step(dt, inp, world, particles);
  return snap;
}
function mkPerson(p: any) {
  return {
    id: 'p1', label: '受困人员', group: { position: { set() {} }, rotation: { x: 0, y: 0, z: 0, set() {} }, visible: true },
    leftArm: null, rightArm: null, animator: null, beaconRing: { visible: true }, safeRing: { visible: false },
    x: p.x, z: p.z, safeX: p.x + 6, safeZ: p.z + 2, safeRadius: 4.5,
    state: p.state || 'waiting', severity: p.severity || 'light', treatment: 0,
  } as any;
}
function mkVehicle(p: any) {
  return {
    id: 'sv1', label: '被困轿车', kind: 'sedan', group: { position: { set() {} }, rotation: { x: 0, y: 0, z: 0 } },
    hazardLights: [], safeRing: { visible: false }, x: p.x, z: p.z, vx: 0, vz: 0, yaw: 0,
    safeX: p.x + 8, safeZ: p.z, safeRadius: 5, weight: 1.0, stuckDepth: 0.8, rescued: false, pullTension: 0, steerTow: 0,
  } as any;
}

// ===================================================================================== 1. 人员救援：检查 → 搀扶 → 上车 → 送达
console.log('\n[1] 人员救援分步流程（轻度失温）');
{
  const save = createDefaultSave();
  const lvl: any = { ...LEVELS[0], timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], cargos: [], obstacles: [], strandedPeople: [] };
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const sp = mkPerson({ x: 10, z: 10 });
  const world = makeWorld({ strandedPeople: [sp] });
  sim.position.set(14, 0, 10);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  sim.footX = 10.9; sim.footZ = 10;
  let s: any = sim.step(1 / 60, input(), world, particles);
  check('靠近伤者第一步 = 检查伤情（treat_person 保持兼容）', s.contextAction.kind === 'treat_person' && s.contextAction.label === '检查伤情' && s.contextAction.active === true, s.contextAction.label);
  check('检查前 assessed=false', !sp.assessed);
  run(sim, world, 0.55, input({ actionHeld: true }));
  check('按住 0.55s → 完成伤情评估', sp.assessed === true && sp.state === 'waiting', `treatment=${sp.treatment.toFixed(2)}`);
  check('评估后提示改为「搀扶随行」文案', String(sim.statusBanner || '').includes('轻度'), sim.statusBanner || '');
  s = sim.step(1 / 60, input(), world, particles);
  check('第二步提示 = 救助受困人员（搀扶随行）', s.contextAction.kind === 'treat_person' && s.contextAction.label === '救助受困人员', `${s.contextAction.label} / ${s.contextAction.subLabel}`);
  run(sim, world, 2.4, input({ actionHeld: true }));
  check('持续按住 → 改为随行（following，不占担架）', sp.state === 'following' && !sp.carried && sim.carriedPersonId === null);
  // 带到车尾 → 自动上车
  const rear = sim.getHookAnchor();
  sim.footX = rear.x; sim.footZ = rear.z;
  run(sim, world, 0.2, input());
  // 随行人员走向车（1.7 m 内自动跟随；这里直接把随行拉到车尾旁模拟）
  sp.x = rear.x; sp.z = rear.z;
  run(sim, world, 0.3, input());
  // 走到驾驶室旁 → 回到车上 → 开进安全区触发送达
  sim.footX = sim.position.x + 1.4; sim.footZ = sim.position.z;
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  run(sim, world, 0.1, input());
  check('车尾上车：回到驾驶位', sim.onFoot === false);
  sim.position.set(sp.safeX, 0, sp.safeZ);
  const ds: any = sim.step(1 / 60, input(), world, particles);
  check('停在安全区 → 出现「送达人员」', ds.contextAction.kind === 'dropoff_person', `${ds.contextAction.kind}/${ds.contextAction.label}`);
  sim.step(1 / 60, input({ actionJustPressed: true }), world, particles);
  check('送达完成 → rescued，目标达成', sp.state === 'rescued' && sim.passengers === 0, `state=${sp.state}`);
}

// ===================================================================================== 2. 重伤员：检查 → 急救 → 担架
console.log('\n[2] 重伤员流程（急救 → 担架）');
{
  const save = createDefaultSave();
  save.ownedEquipment.push('medical_kit'); save.equippedEquipment.push('medical_kit');
  const lvl: any = { ...LEVELS[0], timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], cargos: [], obstacles: [], strandedPeople: [] };
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const sp = mkPerson({ x: 10, z: 11, severity: 'severe' });
  const world = makeWorld({ strandedPeople: [sp] });
  sim.position.set(15, 0, 11);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  sim.footX = 10.9; sim.footZ = 11;
  let s: any = sim.step(1 / 60, input(), world, particles);
  check('重伤员第一步同样是检查伤情', s.contextAction.kind === 'treat_person' && s.contextAction.label === '检查伤情', s.contextAction.label);
  run(sim, world, 0.95, input({ actionHeld: true }));
  check('0.95 s → assessed（重伤需担架提示）', sp.assessed === true && String(sim.statusBanner || '').includes('担架'), sim.statusBanner || '');
  s = sim.step(1 / 60, input(), world, particles);
  check('评估后提示 = 急救重伤员', s.contextAction.kind === 'treat_person' && s.contextAction.label === '急救重伤员', s.contextAction.label);
  run(sim, world, 4.6, input({ actionHeld: true }));
  check('急救完成 → 担架转运（carried；若已在车尾 3.3 m 内则自动装车）', (sp.state === 'following' && sp.carried === true && sim.carriedPersonId === sp.id) || (sp.state === 'aboard' && sim.passengers >= 1), `state=${sp.state} carried=${sp.carried} passengers=${sim.passengers}`);
}
// 无急救包：评估前仍被拦
{
  const save = createDefaultSave();
  const lvl: any = { ...LEVELS[0], timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], cargos: [], obstacles: [], strandedPeople: [] };
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const sp = mkPerson({ x: 10, z: 11, severity: 'severe' });
  const world = makeWorld({ strandedPeople: [sp] });
  sim.position.set(15, 0, 11);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  sim.footX = 10.9; sim.footZ = 11;
  const s: any = sim.step(1 / 60, input(), world, particles);
  check('无急救包重伤员仍被拦（需要急救包）', s.contextAction.label === '需要急救包' && s.contextAction.active === false);
}

// ===================================================================================== 3. 车辆脱困：检查 → 铲雪 → 挂缆
console.log('\n[3] 车辆脱困准备流程');
{
  const save = createDefaultSave();
  const lvl: any = { ...LEVELS[0], timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], cargos: [], obstacles: [], strandedPeople: [] };
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const sv = mkVehicle({ x: 14, z: 12 });
  const world = makeWorld({ strandedVehicles: [sv] });
  sim.position.set(4, 0, 12); sim.yaw = Math.PI / 2;
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  sim.footX = 13; sim.footZ = 12.5;
  let s: any = sim.step(1 / 60, input(), world, particles);
  check('靠近被困车 → 检查被困车辆', s.contextAction.kind === 'inspect_vehicle' && s.contextAction.active === true, s.contextAction.label);
  s = sim.step(1 / 60, input({ actionJustPressed: true }), world, particles);
  check('轻点 → 诊断完成（显示陷雪比例）', sv.diagnosed === true && String(sim.statusBanner || '').includes('陷雪'), sim.statusBanner || '');
  check('诊断后提示 → 清理车轮积雪', s.contextAction.kind === 'shovel_snow' && s.contextAction.active === true, s.contextAction.label);
  const depth0 = sv.stuckDepth;
  run(sim, world, 0.8, input({ actionHeld: true }));
  check('铲雪中：角色状态 shoveling → Crouch 回退 clip', sim.characterState === 'shoveling' && pickWorkerClip(sim.characterState) === 'Crouch', sim.characterState);
  run(sim, world, 1.0, input({ actionHeld: true }));
  check('铲雪完成：prepared + 陷雪阻力 −25%', sv.prepared === true && sv.stuckDepth <= depth0 * 0.75 + 1e-6, `stuckDepth ${depth0} → ${sv.stuckDepth}`);
  check('铲雪后不再显示铲雪提示（回到上车/挂缆）', sim.step(1 / 60, input(), world, particles).contextAction.kind !== 'shovel_snow');
}

// ===================================================================================== 4. 翻车 → 绞盘翻正（28%）/ 放弃
console.log('\n[4] 翻车翻正（占位：直接进入 rollover 状态走真实接口）');
{
  const save = createDefaultSave();
  const lvl: any = { ...LEVELS[0], timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], strandedPeople: [], cargos: [], obstacles: [] };
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const world = makeWorld();
  sim.rollover = true; sim.forwardSpeed = 0;
  let s: any = sim.step(1 / 60, input(), world, particles);
  check('翻车后：HUD 提供绞盘翻正 + 倒计时', s.contextAction.kind === 'reel_winch' && s.contextAction.label === '绞盘翻正' && typeof s.rolloverTimeLeftSec === 'number' && s.rolloverTimeLeftSec <= 180, `${s.contextAction.subLabel}`);
  check('翻车本身不结算', s.rollover === true && sim.health > 0);
  run(sim, world, 2.5, input({ actionHeld: true }));
  check('按住 2.4s → 翻正成功：回填 28% 耐久、解除翻覆', (sim as any).rollover === false && Math.abs(sim.health - Math.round(sim.maxHealth * 0.28)) <= 1, `health=${sim.health}/${sim.maxHealth}`);
  check('翻正后 banner 提示继续出发', String(sim.statusBanner || '').includes('翻正'), sim.statusBanner || '');
  // 放弃
  const sim2 = new RescueSimulation(lvl, save, 'snowplow');
  let sum: any = null; sim2.onMissionEnd = (x: any) => (sum = x);
  sim2.rollover = true;
  sim2.step(1 / 60, input(), world, particles);
  sim2.abandonFlip();
  sim2.step(1 / 60, input(), world, particles);
  check('放弃翻正 → 结算「车辆翻覆，耐久清零」', sum && sum.success === false && sum.failReason === 'destroyed' && String(sum.failDetail).includes('车辆翻覆'), JSON.stringify(sum && sum.failDetail));
}

// ===================================================================================== 5. 20 关：目标多步 + 动画回退
console.log('\n[5] 20 关目标与动画回退表');
{
  const stepsPerLevel = LEVELS.map((l: any) => {
    const people = (l.strandedPeople?.length || 0) * 5;   // 检查→搀扶/急救→随行/担架→上车→送达
    const veh = (l.strandedVehicles?.length || 0) * 6;    // 检查→铲雪→挂缆→收缆→脱困→摘缆
    const cargo = (l.cargos?.length || 0) * 4;            // 开尾门→搬运→对位→拆箱/卸货
    const obst = (l.obstacles?.length || 0) * 2;          // 评估→清理
    return { id: l.id, steps: people + veh + cargo + obst };
  });
  const minSteps = Math.min(...stepsPerLevel.map((x: any) => x.steps));
  check('20 关每关都是多步救援（≥4 步）', LEVELS.length === 20 && minSteps >= 4, `min=${minSteps} L${stepsPerLevel.find((x: any) => x.steps === minSteps)?.id}`);
  check('五类目标均分布在关卡中',
    LEVELS.some((l: any) => l.strandedPeople?.length) && LEVELS.some((l: any) => l.strandedVehicles?.length) &&
    LEVELS.some((l: any) => l.cargos?.length) && LEVELS.some((l: any) => l.obstacles?.length));
  check('6 段新 clip 全部有回退映射', Object.keys(FUTURE_CLIP_FALLBACK).length === 6 && Object.values(FUTURE_CLIP_FALLBACK).every((c) => (REQUIRED_CLIPS as readonly string[]).includes(c)));
  check('resolveClip：缺失 Shovel → 回退 Crouch；已有 Walk → 原样', resolveClip('Shovel', (n) => (REQUIRED_CLIPS as readonly string[]).includes(n)) === 'Crouch' && resolveClip('Walk', (n) => n === 'Walk') === 'Walk');
  check('新角色状态均有回退 clip', (['checking', 'shoveling', 'prying', 'carrying_person', 'stretcher_carry', 'radio_talk', 'pushing', 'kneeling'] as const).every((st) => pickWorkerClip(st) !== null));
}

console.log(`\n${failures === 0 ? 'V11 P1 FLOWS: ALL PASSED' : 'V11 P1 FLOWS: ' + failures + ' FAILED'}`);
process.exit(failures === 0 ? 0 : 1);