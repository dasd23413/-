/**
 * v11 P5 — 音频/相机/耐久分层/升级平衡 验收测试（无渲染）。
 * Run: npx tsx tests/v11-p5-feel.ts
 */
import fs from 'node:fs';
import path from 'node:path';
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

const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { SnowParticleSystem } = await import('../src/game/SnowParticleSystem');
const { LEVELS } = await import('../src/game/levels');
const { createDefaultSave } = await import('../src/game/SaveManager');
const { computeLoadoutStats } = await import('../src/game/progression');

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
  else { failures++; console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
}
const input = (p: Partial<DrivingInput> = {}): DrivingInput => ({
  steer: 0, throttle: 0, brake: 0, handbrake: false,
  actionHeld: false, actionJustPressed: false, detachJustPressed: false, exitJustPressed: false, ...p,
});
function makeParticles() {
  const rec: any = { sprays: 0, bursts: 0, sparks: 0, smoke: 0 };
  const p: any = {
    rec,
    emitSpray: () => { rec.sprays++; },
    emitBurst: () => { rec.bursts++; },
    emitSparks: (_x: number, _y: number, _z: number, count = 10) => { rec.sparks += Math.max(1, count); },
    emitEngineSmoke: () => { rec.smoke++; },
    emitSmoke: () => {},
    update: () => {},
  };
  return p;
}
function makeWorld(overrides: Record<string, unknown> = {}) {
  const world: any = {
    groundHeightAt: () => 0, getSurfaceAt: () => 'snow', clearSnowAt: () => 0, markTireTracks: () => {},
    mounds: [], obstacles: [], staticObstacles: [], strandedVehicles: [], strandedPeople: [], cargos: [], clearZones: [],
    winchLine: { visible: false }, updateWinchVisual(visible: boolean) { world.winchLine.visible = visible; },
    ...overrides,
  };
  return world;
}
function baseLevel(): any {
  return { ...LEVELS[0], timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], cargos: [], obstacles: [], strandedPeople: [] };
}
const DT = 1 / 60;

// ===================================================================== 1. 耐久分层：<25% 动力衰减 15%
console.log('\n[1] 耐久分层：<25% 动力衰减 15%');
{
  const runFor = (pctOfMax: number, seconds = 0.75) => {
    const save = createDefaultSave();
    const sim = new RescueSimulation(baseLevel(), save, 'snowplow');
    // 耐久阈值按 maxHealth 的百分比设置（满配基地 maxHealth=130）
    sim.health = (sim.maxHealth * pctOfMax) / 100;
    const world = makeWorld();
    const p = makeParticles();
    let d0 = 0;
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      if (i === 0) d0 = sim.distanceTraveled;
      sim.step(DT, { ...input(), throttle: 1 }, world, p);
    }
    return { speed: sim.forwardSpeed, dist: sim.distanceTraveled - d0, factor: sim.damagePowerFactor };
  };
  const full = runFor(100);
  const mid = runFor(60);
  const warn = runFor(30);
  const crit = runFor(20);
  const dead = runFor(8);
  check('1a 满血 damagePowerFactor = 1', full.factor === 1, `speed=${full.speed.toFixed(2)} dist=${full.dist.toFixed(2)}`);
  check('1b 耐久 30%（>25%）不衰减：factor = 1 且加速与满血一致', warn.factor === 1 && Math.abs(warn.speed - full.speed) < 0.02, `speed=${warn.speed.toFixed(2)} vs ${full.speed.toFixed(2)}`);
  check('1c 耐久 60%（50% 以上无任何衰减）factor = 1', mid.factor === 1, `speed=${mid.speed.toFixed(2)}`);
  check('1d 耐久 20%（<25%）factor = 0.85', crit.factor === 0.85, `factor=${crit.factor}`);
  const ratio = crit.speed / full.speed;
  check('1e 临界耐久加速明显变慢但车还能开（速度比 0.80–0.92）', ratio > 0.8 && ratio < 0.92, `${full.speed.toFixed(2)} → ${crit.speed.toFixed(2)} m/s (${(ratio * 100).toFixed(1)}%)`);
  check('1f 20% 已低于 30% 且 8% 仍能蠕行（统一 0.85 档，不叠罚）', crit.speed < warn.speed && dead.speed > 0.3 && Math.abs(dead.speed - crit.speed) < 0.02, `8%=${dead.speed.toFixed(2)} crit=${crit.speed.toFixed(2)} warn=${warn.speed.toFixed(2)} m/s`);
}

// ===================================================================== 2. 碰撞火花
console.log('\n[2] 碰撞火花（静态障碍 / 路面障碍）');
{
  const save = createDefaultSave();
  const sim = new RescueSimulation(baseLevel(), save, 'snowplow');
  sim.position.set(0, 0, 0);
  sim.yaw = 0;
  sim.forwardSpeed = 9;
  const maxHp = sim.maxHealth;
  const world = makeWorld({ staticObstacles: [{ x: 0, z: 3.4, radius: 1.4 }] });
  const p = makeParticles();
  for (let i = 0; i < Math.round(0.4 / DT); i++) sim.step(DT, { ...input(), throttle: 1 }, world, p);
  check('2a 高速撞静态障碍 → 产生火花粒子', p.rec.sparks >= 4, `sparks=${p.rec.sparks}`);
  check('2b 碰撞同时造成耐久损失', sim.health < maxHp, `hp=${sim.health.toFixed(1)}/${maxHp}`);

  // 低速刮蹭不喷火
  const sim2 = new RescueSimulation(baseLevel(), save, 'snowplow');
  sim2.position.set(0, 0, -1.5);
  sim2.yaw = 0;
  sim2.forwardSpeed = 1.6;
  const p2 = makeParticles();
  for (let i = 0; i < Math.round(0.5 / DT); i++) sim2.step(DT, { ...input() }, world, p2);
  check('2c 低速接触不喷火花（避免噪声）', p2.rec.sparks === 0, `sparks=${p2.rec.sparks}`);
}

// ===================================================================== 3. 粒子池：冒烟 / 火花生命周期
console.log('\n[3] 引擎冒烟 / 火花粒子池');
{
  const ps = new SnowParticleSystem(true);
  for (let i = 0; i < 80; i++) ps.emitEngineSmoke(1, 2, 3, 0.8);
  let dbg = ps.getEffectDebug();
  check('3a 受损冒烟：持续发射后池内有活跃烟粒子', dbg.dmgEmissions > 0 && dbg.dmgAlive > 0 && dbg.dmgVisible, `emits=${dbg.dmgEmissions} alive=${dbg.dmgAlive}`);
  for (let i = 0; i < 40; i++) ps.emitSparks(0, 1, 0, 8);
  dbg = ps.getEffectDebug();
  check('3b 火花：发射后池内活跃且可见', dbg.sparkEmissions >= 40 && dbg.sparkAlive > 0 && dbg.sparkVisible, `emits=${dbg.sparkEmissions} alive=${dbg.sparkAlive}`);
  for (let i = 0; i < 10; i++) ps.update(0.1, 0, 0); // 1.0 s：火花寿命 ≤0.56s 应全部熄灭
  dbg = ps.getEffectDebug();
  check('3c 火花 1 s 内熄灭并隐藏（不长期占绘制）', dbg.sparkAlive === 0 && dbg.sparkVisible === false, `alive=${dbg.sparkAlive}`);
  check('3d 烟雾 1 s 时仍在（持续可见的损伤提示）', dbg.dmgAlive > 0 && dbg.dmgVisible === true, `alive=${dbg.dmgAlive}`);
  for (let i = 0; i < 40; i++) ps.update(0.1, 0, 0); // 再 4 s
  dbg = ps.getEffectDebug();
  check('3e 烟雾寿命结束后自动隐藏', dbg.dmgAlive === 0 && dbg.dmgVisible === false, `alive=${dbg.dmgAlive}`);
}

// ===================================================================== 4. 升级平衡：tires / antiSlip
console.log('\n[4] 升级平衡：雪地轮胎 / 防滑电控');
{
  const save: any = createDefaultSave();
  for (const v of Object.keys(save.vehicleUpgrades)) save.vehicleUpgrades[v] = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
  const stock = computeLoadoutStats('tow_truck', save);
  save.vehicleUpgrades.tow_truck = { ...save.vehicleUpgrades.tow_truck, tires: 5 };
  const tires = computeLoadoutStats('tow_truck', save);
  save.vehicleUpgrades.tow_truck = { ...save.vehicleUpgrades.tow_truck, tires: 1, antiSlip: 5 };
  const anti = computeLoadoutStats('tow_truck', save);

  const pct = (a: number, b: number) => `${(((b - a) / a) * 100).toFixed(1)}%`;
  check('4a 轮胎 5 级：雪地抓地抬到上限 ≥0.98（净增 ≥0.10）', tires.gripSnow - stock.gripSnow >= 0.1 && tires.gripSnow >= 0.98, `${stock.gripSnow.toFixed(3)} → ${tires.gripSnow.toFixed(3)} (+${(tires.gripSnow - stock.gripSnow).toFixed(3)})`);
  check('4b 轮胎 5 级：深雪惩罚明显下降（≥0.2）', stock.deepSnowPenalty - tires.deepSnowPenalty >= 0.2, `${stock.deepSnowPenalty.toFixed(3)} → ${tires.deepSnowPenalty.toFixed(3)}`);
  check('4c 轮胎 5 级：制动力 +≥35%（此前轮胎对制动几乎无贡献）', tires.brakePower / stock.brakePower >= 1.35, `${stock.brakePower.toFixed(2)} → ${tires.brakePower.toFixed(2)} (+${pct(stock.brakePower, tires.brakePower)})`);
  check('4d 轮胎 5 级：侧倾刚度 +≥18%', tires.rollStiffness / stock.rollStiffness >= 1.18, `+${pct(stock.rollStiffness, tires.rollStiffness)}`);
  check('4e 防滑电控 5 级：冰面抓地 +≥0.24', anti.gripIce - stock.gripIce >= 0.24, `${stock.gripIce.toFixed(3)} → ${anti.gripIce.toFixed(3)}`);
  check('4f 防滑电控 5 级：侧倾阻尼 +≥22%', anti.rollZeta / stock.rollZeta >= 1.22, `${stock.rollZeta.toFixed(3)} → ${anti.rollZeta.toFixed(3)} (+${pct(stock.rollZeta, anti.rollZeta)})`);
  check('4g 防滑电控 5 级：侧倾稳定辅助系数 ≤0.68（原 0.70）', anti.rollStabilityAssist / stock.rollStabilityAssist <= 0.68, `${stock.rollStabilityAssist.toFixed(3)} → ${anti.rollStabilityAssist.toFixed(3)}`);
  check('4h 防滑电控 5 级：制动力 +≥35%', anti.brakePower / stock.brakePower >= 1.35, `+${pct(stock.brakePower, anti.brakePower)}`);
}

// ===================================================================== 5. 实车指标：升级效果可感知
console.log('\n[5] 实车指标：轮胎 / 防滑升级的制动与深雪收益');
{
  const runBrake = (lv: Partial<{ tires: number; antiSlip: number }>) => {
    const save: any = createDefaultSave();
    for (const v of Object.keys(save.vehicleUpgrades)) save.vehicleUpgrades[v] = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
    save.vehicleUpgrades.tow_truck = { ...save.vehicleUpgrades.tow_truck, ...lv };
    const sim = new RescueSimulation(baseLevel(), save, 'tow_truck');
    const world = makeWorld();
    const p = makeParticles();
    sim.forwardSpeed = 8;
    const d0 = sim.distanceTraveled;
    for (let i = 0; i < 600; i++) { sim.step(DT, { ...input(), brake: 1 }, world, p); if (sim.forwardSpeed <= 0.05) break; }
    return Math.abs(sim.distanceTraveled - d0);
  };
  const s0 = runBrake({});
  const st = runBrake({ tires: 5 });
  const sa = runBrake({ antiSlip: 5 });
  check('5a 轮胎 5 级：8 m/s 雪地制动距离缩短 ≥8%', st < s0 * 0.92, `${s0.toFixed(2)} m → ${st.toFixed(2)} m (-${((1 - st / s0) * 100).toFixed(1)}%)`);
  check('5b 防滑电控 5 级：8 m/s 雪地制动距离缩短 ≥8%', sa < s0 * 0.92, `${s0.toFixed(2)} m → ${sa.toFixed(2)} m (-${((1 - sa / s0) * 100).toFixed(1)}%)`);
  check('5c 两项升级都能被玩家直接感知（不是表格里的小数点）', Math.min(st, sa) < s0 * 0.92 && Math.abs(st - sa) < 0.35, `tires=${st.toFixed(2)} antiSlip=${sa.toFixed(2)}`);
}

// ===================================================================== 6. 接线契约：连续音频 / 相机 / 视觉分层已接入主循环
console.log('\n[6] 接线契约（源码级，防回归）');
{
  const root = path.resolve(import.meta.dirname, '..');
  const gm = fs.readFileSync(path.join(root, 'src/game/GameManager.ts'), 'utf8');
  const sm = fs.readFileSync(path.join(root, 'src/audio/SoundManager.ts'), 'utf8');
  const sim = fs.readFileSync(path.join(root, 'src/game/RescueSimulation.ts'), 'utf8');
  check('6a GameManager 每帧喂连续音 soundManager.updateContinuous', gm.includes('soundManager.updateContinuous({'));
  check('6b 连续音含 surface / healthRatio / wheelSpin / onFoot', gm.includes('surface: snap.surface') && gm.includes('healthRatio,') && gm.includes('wheelSpin: this.sim.wheelSlip') && gm.includes('onFoot,'));
  check('6c 连续音含 isPlowing / winchReeling / winchTension', gm.includes('isPlowing: this.sim.isPlowing') && gm.includes('winchReeling: this.sim.winchReeling') && gm.includes('winchTension: this.sim.winchTension'));
  check('6d SoundManager 表面预设齐全（snow/deep_snow/ice/asphalt/offroad）', ['snow:', 'deep_snow:', 'ice:', 'asphalt:', 'offroad:'].every((k) => sm.includes(k)) && sm.includes('SURFACE_PRESETS'));
  check('6e SoundManager 打滑尖音 skid 振荡器', sm.includes('setupSkid') && sm.includes('skidGain') && sm.includes('wheelSpin'));
  check('6f SoundManager 受损变哑 dull（<25% 引擎滤波/增益）', sm.includes('const dull = health < 0.25') && sm.includes('0.58 * dull'));
  check('6g 相机速度 FOV（最高 +9°）', gm.includes('targetFov = this.camBaseFov + 9 * Math.min(1, speedRatio)') && gm.includes('this.camera.updateProjectionMatrix()'));
  check('6h 相机遮挡回拉 computeCameraClearFraction + 平滑 blockFrac', gm.includes('computeCameraClearFraction(') && gm.includes('this.camBlockFrac'));
  check('6i 翻车/翻正镜头震动', gm.includes('this.cameraShake = Math.max(this.cameraShake, 0.62)') && gm.includes('this.cameraShake = Math.max(this.cameraShake, 0.18)'));
  check('6j 耐久 <50% 引擎盖冒烟（依 healthRatio 分档）', gm.includes('healthRatio < 0.5') && gm.includes('emitEngineSmoke(hoodX, hoodY, hoodZ, smokeIntensity)'));
  check('6k 碰撞火花接入模拟（静态障碍 + 路面障碍）', sim.includes('particles.emitSparks(') && (sim.match(/particles\.emitSparks\(/g) || []).length >= 3);
  check('6l 模拟层 <25% 动力衰减 0.85', sim.includes('this.damagePowerFactor = this.health > 0 && this.health < this.maxHealth * 0.25 ? 0.85 : 1'));
  check('6m 模拟层把 damagePowerFactor 乘进驱动与倒车', (sim.match(/damagePowerFactor/g) || []).length >= 4);
  check('6n 诊断接口 getP5Debug 暴露 fov/blockFrac/audio/particles', gm.includes('public getP5Debug()') && gm.includes('getContinuousDebug()') && gm.includes('getEffectDebug()'));
}

console.log(`\n${failures === 0 ? 'ALL PASS' : failures + ' FAIL'}`);
process.exit(failures === 0 ? 0 : 1);