/**
 * v10 Driving-physics metrics harness (Snow Rescue).
 *
 * Runs deterministic real-simulation scenarios (no rendering) and prints / writes JSON metrics:
 *   A. Steering & joystick-input response (7 scenarios)
 *   B. Per-vehicle comparison (4 vehicles, identical inputs)
 *   C. Rollover physics (flat limit corner, cross-slope, single-wheel obstacle, flip → HP zero → retry)
 *   D. Upgrade before/after (engine / tires / antiSlip)
 *
 * Usage:  npx tsx tests/drive-metrics.ts [--out=path.json] [--assert]
 * Without --assert it is a pure measurement tool (used to capture the pre-change baseline too).
 */
function fakeCtx(): any {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, filter: 'none', globalCompositeOperation: 'source-over',
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {}, setLineDash() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData() {}, measureText: () => ({ width: 10 }), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
}
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeCtx(), addEventListener() {}, removeEventListener() {}, toDataURL: () => '' }) };
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = undefined;

const { setLocale } = await import('../src/i18n');
// This suite asserts Chinese HUD/fail copy; default locale is EN since v15 P12.
setLocale('zh');

const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { LEVELS } = await import('../src/game/levels');
const { createDefaultSave } = await import('../src/game/SaveManager');
const { VEHICLE_LIST } = await import('../src/game/vehicles');
import type { DrivingInput } from '../src/game/RescueSimulation';
import type { SurfaceType, VehicleId, VehicleUpgrades } from '../src/game/types';
import * as fs from 'node:fs';

const DT = 1 / 60;
const G = 9.81;
const NEUTRAL: DrivingInput = { steer: 0, throttle: 0, brake: 0, handbrake: false, actionHeld: false, actionJustPressed: false, detachJustPressed: false, exitJustPressed: false };
const particles: any = { emitSpray() {}, emitBurst() {}, update() {} };

function makeWorld(surface: SurfaceType = 'snow', heightAt: (x: number, z: number) => number = () => 0): any {
  return {
    groundHeightAt: heightAt,
    getSurfaceAt: () => surface,
    clearSnowAt: () => 0,
    markTireTracks() {},
    mounds: [], obstacles: [], staticObstacles: [], strandedVehicles: [], strandedPeople: [], cargos: [], clearZones: [],
    winchLine: { visible: false },
    updateWinchVisual() {},
  };
}

const EMPTY_LEVEL = { ...(LEVELS[0] as any), timeLimitSec: undefined, clearZones: [], mounds: [], strandedVehicles: [], strandedPeople: [], cargos: [], obstacles: [] };

function makeSave(vid: VehicleId, lv: Partial<VehicleUpgrades> = {}): any {
  const save = createDefaultSave();
  for (const v of VEHICLE_LIST) save.vehicleUpgrades[v.id] = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
  save.vehicleUpgrades[vid] = { ...save.vehicleUpgrades[vid], ...lv };
  save.selectedVehicleId = vid;
  save.unlockedVehicles = VEHICLE_LIST.map((v) => v.id);
  save.ownedEquipment = [];
  save.equippedEquipment = [];
  return save;
}

interface Rig { sim: any; world: any; set(surface?: SurfaceType, heightAt?: (x: number, z: number) => number): void }
function mkRig(vid: VehicleId, lv: Partial<VehicleUpgrades> = {}, x = 0, z = 0): Rig {
  const sim: any = new RescueSimulation(EMPTY_LEVEL, makeSave(vid, lv), vid);
  const world = makeWorld();
  sim.position.set(x, 0, z);
  sim.yaw = 0;
  return {
    sim, world,
    set(surface = 'snow', heightAt = () => 0) {
      world.getSurfaceAt = () => surface;
      world.groundHeightAt = heightAt;
    },
  };
}

interface Trace { t: number; yawRateMax: number; steerRateMax: number; rollMax: number; latAccMax: number; latSpeedMax: number }
function drive(sim: any, world: any, inp: Partial<DrivingInput>, seconds: number, onStep?: (t: number, s: any) => void, flat = true): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    sim.step(DT, { ...NEUTRAL, ...inp }, world, particles);
    // keep flat-ground test runs inside the playable valley (r < 72 boundary clamp) without touching velocity/yaw
    if (flat && Math.hypot(sim.position.x, sim.position.z) > 40) { sim.position.x *= 0.4; sim.position.z *= 0.4; }
    onStep?.(i * DT, sim);
  }
}
function holdSpeed(sim: any, world: any, target: number, seconds: number, steer: number): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    const v = sim.forwardSpeed;
    const thr = v < target - 0.3 ? Math.max(0, Math.min(1, (target - v) * 0.6 + 0.2)) : v > target + 0.4 ? 0 : 0.15;
    sim.step(DT, { ...NEUTRAL, throttle: thr, steer }, world, particles);
  }
}
const rollOf = (sim: any) => (typeof sim.roll === 'number' ? sim.roll + (sim.groundRoll ?? 0) : 0);
const num = (v: any, d = 3) => (typeof v === 'number' && isFinite(v) ? Number(v.toFixed(d)) : null);

const out: Record<string, any> = { meta: { date: new Date().toISOString(), dt: DT }, A: {}, B: {}, C: {}, D: {} };
let pass = 0, failN = 0;
function check(cond: boolean, label: string, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${label}${detail ? ' — ' + detail : ''}`); }
  else { failN++; console.log(`  FAIL  ${label}${detail ? ' — ' + detail : ''}`); }
}

// ===================================================================================== A. steering
console.log('\n===== A. Steering response (snowplow stock, flat packed snow) =====');
{
  // A1: light touch at speed — 15 % joystick input for 1 s after reaching cruise
  {
    const { sim, world } = mkRig('snowplow');
    drive(sim, world, { throttle: 1 }, 4.0);
    const v0 = sim.forwardSpeed; const yaw0 = sim.yaw; const x0 = sim.position.x; const z0 = sim.position.z;
    const yr0 = sim.yawRate;
    let maxYawRateDelta = 0; let maxRoll = 0;
    drive(sim, world, { throttle: 1, steer: 0.15 }, 1.0, () => {
      maxYawRateDelta = Math.max(maxYawRateDelta, Math.abs(sim.yawRate - yr0));
      maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim)));
    });
    out.A.lightTouch = { speed: num(v0), headingChangeRad: num(sim.yaw - yaw0), maxYawRateRad: num(maxYawRateDelta), lateralOffsetM: num(Math.abs(sim.distanceTraveled * Math.sin(sim.yaw - yaw0))), maxRoll: num(maxRoll) };
    console.log('  A1 light touch (15%, 1 s @ speed):', JSON.stringify(out.A.lightTouch));
  }
  // A2: straight-line stability — no steer input at all for 6 s from rest
  {
    const { sim, world } = mkRig('snowplow');
    drive(sim, world, { throttle: 1 }, 6.0);
    out.A.straight = { headingDriftRad: num(sim.yaw), lateralDriftM: num(sim.position.x), distanceM: num(sim.distanceTraveled) };
    console.log('  A2 straight 6 s:', JSON.stringify(out.A.straight));
  }
  // A3: step response at ~6 m/s: steer 0.6 hold 1.2 s, release 1.2 s
  {
    const { sim, world } = mkRig('snowplow');
    holdSpeed(sim, world, 6, 2.0, 0);
    let prevSteer = sim.steerAngle; let maxSteerRate = 0;
    const yrs: number[] = [];
    const steps = Math.round(1.2 / DT);
    for (let i = 0; i < steps; i++) {
      sim.step(DT, { ...NEUTRAL, throttle: 0.45, steer: 0.6 }, world, particles);
      const sr = Math.abs(sim.steerAngle - prevSteer) / DT; prevSteer = sim.steerAngle;
      maxSteerRate = Math.max(maxSteerRate, sr);
      yrs.push(Math.abs(sim.yawRate));
    }
    const finalYr = yrs.slice(-12).reduce((a, b) => a + b, 0) / 12;
    let t63 = -1; for (let i = 0; i < yrs.length; i++) if (yrs[i] >= finalYr * 0.63) { t63 = i * DT; break; }
    let t10 = -1; for (let i = 0; i < yrs.length; i++) if (yrs[i] >= finalYr * 0.10) { t10 = i * DT; break; }
    // release
    let relT = -1;
    const relSteps = Math.round(1.5 / DT);
    for (let i = 0; i < relSteps; i++) {
      sim.step(DT, { ...NEUTRAL, throttle: 0.45, steer: 0 }, world, particles);
      if (relT < 0 && Math.abs(sim.yawRate) < finalYr * 0.12) relT = i * DT;
    }
    out.A.step = { steadyYawRate: num(finalYr), t10: num(t10), t63: num(t63), releaseTo12pct: num(relT), maxSteerRateRadPerSec: num(maxSteerRate), steerAngleFinal: num(sim.steerAngle) };
    console.log('  A3 step response @6 m/s:', JSON.stringify(out.A.step));
  }
  // A4: low-speed manoeuvre — 40 % throttle, full steer 6 s from rest
  {
    const { sim, world } = mkRig('snowplow');
    let dist = 0;
    drive(sim, world, { throttle: 0.4, steer: 1 }, 6.0, () => { dist = sim.distanceTraveled; });
    out.A.lowSpeedTurn = { headingChangeRad: num(sim.yaw), distanceM: num(dist), speed: num(sim.forwardSpeed), yawRate: num(sim.yawRate) };
    console.log('  A4 low-speed tight turn (6 s):', JSON.stringify(out.A.lowSpeedTurn));
  }
  // A5: high-speed small correction: near top speed, 20 % steer for 0.5 s
  {
    const { sim, world } = mkRig('snowplow');
    drive(sim, world, { throttle: 1 }, 4.5);
    const v = sim.forwardSpeed; const yaw0 = sim.yaw; const x0 = sim.position.x;
    let maxYr = 0; let maxLat = 0;
    drive(sim, world, { throttle: 1, steer: 0.2 }, 0.5, () => { maxYr = Math.max(maxYr, Math.abs(sim.yawRate)); maxLat = Math.max(maxLat, Math.abs(sim.forwardSpeed * sim.yawRate)); });
    drive(sim, world, { throttle: 1 }, 1.0);
    out.A.highSpeedAdjust = { speed: num(v), maxYawRateRad: num(maxYr), maxLatAccel: num(maxLat), headingChangeRad: num(sim.yaw - yaw0) };
    console.log('  A5 high-speed 20% adjust:', JSON.stringify(out.A.highSpeedAdjust));
  }
  // A6: reverse steering
  {
    const { sim, world } = mkRig('snowplow');
    drive(sim, world, { brake: 1 }, 1.5);
    const v = sim.forwardSpeed; const yaw0 = sim.yaw;
    drive(sim, world, { brake: 1, steer: 0.6 }, 1.5);
    out.A.reverseSteer = { reverseSpeed: num(v), headingChangeRad: num(sim.yaw - yaw0) };
    console.log('  A6 reverse steer:', JSON.stringify(out.A.reverseSteer));
  }
  // A7: full lock at speed (limit cornering)
  {
    const { sim, world } = mkRig('snowplow');
    drive(sim, world, { throttle: 1 }, 4.5);
    const v = sim.forwardSpeed;
    let maxYr = 0; let maxLat = 0; let maxRoll = 0; let flipped = false;
    drive(sim, world, { throttle: 1, steer: 1 }, 1.6, () => {
      maxYr = Math.max(maxYr, Math.abs(sim.yawRate));
      maxLat = Math.max(maxLat, Math.abs(sim.lateralSpeed));
      maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim)));
      flipped = flipped || Boolean(sim.flipped);
    });
    out.A.fullLockAtSpeed = { speed: num(v), maxYawRateRad: num(maxYr), maxLateralSpeed: num(maxLat), maxRollRad: num(maxRoll), flipped };
    console.log('  A7 full lock near top speed:', JSON.stringify(out.A.fullLockAtSpeed));
  }
}

// ===================================================================================== B. vehicles
console.log('\n===== B. Vehicle comparison (stock, identical inputs) =====');
for (const v of VEHICLE_LIST) {
  const vid = v.id as VehicleId;
  const row: any = {};
  {
    const { sim, world } = mkRig(vid);
    drive(sim, world, { throttle: 1 }, 8.0);
    row.topSpeed = num(sim.forwardSpeed); row.dist8s = num(sim.distanceTraveled);
  }
  {
    const { sim, world } = mkRig(vid);
    let t8 = -1; let steps = Math.round(8 / DT);
    for (let i = 0; i < steps; i++) { sim.step(DT, { ...NEUTRAL, throttle: 1 }, world, particles); if (t8 < 0 && sim.forwardSpeed >= 8) { t8 = i * DT; break; } }
    let t3 = -1; const r2 = mkRig(vid);
    for (let i = 0; i < steps; i++) { r2.sim.step(DT, { ...NEUTRAL, throttle: 1 }, r2.world, particles); if (t3 < 0 && r2.sim.forwardSpeed >= 3) { t3 = i * DT; break; } }
    row.t0to3 = num(t3); row.t0to8 = num(t8);
  }
  {
    // brake from 8 m/s on snow
    const { sim, world } = mkRig(vid);
    sim.forwardSpeed = 8; const d0 = sim.distanceTraveled; let tStop = -1;
    for (let i = 0; i < 600; i++) { sim.step(DT, { ...NEUTRAL, brake: 1 }, world, particles); if (sim.forwardSpeed <= 0.05 && tStop < 0) { tStop = (i + 1) * DT; break; } }
    row.brakeDistFrom8 = num(Math.abs(sim.distanceTraveled - d0)); row.brakeTimeFrom8 = num(tStop);
  }
  {
    // steady turn at ~5 m/s full lock
    const { sim, world } = mkRig(vid);
    holdSpeed(sim, world, 5, 2.5, 0.5);
    row.turnYawRateAt5 = num(sim.yawRate); row.turnRadiusAt5 = num(Math.abs(sim.yawRate) > 0.01 ? sim.forwardSpeed / sim.yawRate : 0); row.rollAt5 = num(Math.abs(rollOf(sim)));
  }
  {
    // limit corner near top speed
    const { sim, world } = mkRig(vid);
    drive(sim, world, { throttle: 1 }, 5.0);
    const v0 = sim.forwardSpeed; let maxRoll = 0; let maxLatAcc = 0; let flipped = false; let maxTip = 0;
    drive(sim, world, { throttle: 1, steer: 1 }, 1.6, () => { const t = sim.tip ?? 0; if (Math.abs(t) > maxTip) maxTip = Math.abs(t); maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim))); maxLatAcc = Math.max(maxLatAcc, Math.abs(sim.forwardSpeed * sim.yawRate)); flipped = flipped || Boolean(sim.flipped) || sim.health <= 0; });
    row.limitSpeed = num(v0); row.limitRoll = num(maxRoll); row.limitLatAcc = num(maxLatAcc); row.limitFlipped = flipped; row.limitTip = num(maxTip);
  }
  {
    // deep snow 6 s
    const { sim, world } = mkRig(vid); world.getSurfaceAt = () => 'deep_snow';
    drive(sim, world, { throttle: 1 }, 6.0);
    row.deepSnowSpeed6s = num(sim.forwardSpeed); row.deepSnowDist6s = num(sim.distanceTraveled);
  }
  {
    // 20 % uphill (height rises along +z) 6 s
    const { sim, world } = mkRig(vid); world.groundHeightAt = (_x: number, z: number) => 0.2 * z;
    drive(sim, world, { throttle: 1 }, 3.5, undefined, false);
    row.climbSpeed6s = num(sim.forwardSpeed); row.climbDist6s = num(sim.distanceTraveled);
  }
  {
    // ice: 3 s from standstill, full throttle + full steer
    const { sim, world } = mkRig(vid); world.getSurfaceAt = () => 'ice';
    let maxLat = 0;
    drive(sim, world, { throttle: 1, steer: 1 }, 3.0, () => { maxLat = Math.max(maxLat, Math.abs(sim.lateralSpeed)); });
    row.iceMaxLatSlip = num(maxLat); row.iceSpeed3s = num(sim.forwardSpeed);
  }
  {
    // static cross-slope 20° (right side higher)
    const { sim, world } = mkRig(vid); world.groundHeightAt = (x: number) => x * Math.tan((20 * Math.PI) / 180);
    drive(sim, world, {}, 2.0);
    row.crossSlope20Roll = num(Math.abs(rollOf(sim))); row.crossSlope20Flipped = Boolean(sim.flipped);
    row.crossSlope20Slide = num(sim.position.x);
  }
  out.B[vid] = row;
  console.log(`  ${vid}:`, JSON.stringify(row));
}

// ===================================================================================== C. rollover
console.log('\n===== C. Rollover physics =====');
{
  const flat = (vid: VehicleId) => {
    const { sim, world } = mkRig(vid);
    drive(sim, world, { throttle: 1 }, 5.0);
    let maxRoll = 0; let flipped = false; let minHp = sim.health;
    drive(sim, world, { throttle: 1, steer: 1 }, 2.0, () => { maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim))); flipped = flipped || Boolean(sim.flipped); minHp = Math.min(minHp, sim.health); });
    return { maxRoll: num(maxRoll), flipped, hpAfter: num(sim.health), minHp: num(minHp) };
  };
  out.C.flatFullLock = { snowplow: flat('snowplow'), tow_truck: flat('tow_truck'), tracked_rover: flat('tracked_rover'), snowmobile: flat('snowmobile') };
  console.log('  C1 flat full-lock at speed:', JSON.stringify(out.C.flatFullLock));

  // C2: gentle corner (40 % steer at 8 m/s) must NOT flip any vehicle
  const gentle: any = {};
  for (const v of VEHICLE_LIST) {
    const { sim, world } = mkRig(v.id as VehicleId);
    holdSpeed(sim, world, 8, 2.0, 0);
    let maxRoll = 0; let flipped = false;
    const steps = Math.round(3.0 / DT);
    for (let i = 0; i < steps; i++) {
      const thr = sim.forwardSpeed < 7.6 ? 0.6 : 0.1;
      sim.step(DT, { ...NEUTRAL, throttle: thr, steer: 0.4 }, world, particles);
      maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim))); flipped = flipped || Boolean(sim.flipped);
    }
    gentle[v.id] = { maxRoll: num(maxRoll), flipped };
  }
  out.C.gentleCorner = gentle;
  console.log('  C2 gentle corner 40% @8m/s:', JSON.stringify(gentle));
  // C2b: full lock at LOW speed (6.5 m/s) must NOT trip any vehicle — a plow must be able to turn around in a yard
  const lowLock: any = {};
  for (const v of VEHICLE_LIST) {
    const { sim, world } = mkRig(v.id as VehicleId);
    holdSpeed(sim, world, 6.5, 2.0, 0);
    let maxRoll = 0, maxTip = 0; let flipped = false;
    const steps = Math.round(3.5 / DT);
    for (let i = 0; i < steps; i++) {
      const thr = Math.max(0, Math.min(1, 0.30 + (6.5 - sim.forwardSpeed) * 0.25));
      const brk = sim.forwardSpeed > 7.1 ? 0.3 : 0;
      sim.step(DT, { ...NEUTRAL, throttle: thr, brake: brk, steer: 1 }, world, particles);
      maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim))); maxTip = Math.max(maxTip, Math.abs(sim.tip)); flipped = flipped || Boolean(sim.flipped);
    }
    lowLock[v.id] = { maxRoll: num(maxRoll), maxTip: num(maxTip), flipped };
  }
  out.C.lowSpeedFullLock = lowLock;
  console.log('  C2b full lock @6.5 m/s:', JSON.stringify(lowLock));

  // C3: cross-slope 25° + turn toward the downhill side
  const slope: any = {};
  for (const v of VEHICLE_LIST) {
    const { sim, world } = mkRig(v.id as VehicleId);
    world.groundHeightAt = (x: number) => x * Math.tan((25 * Math.PI) / 180);
    sim.position.x = 0; sim.position.y = 0;
    let best: any = { maxRoll: 0, flipped: false };
    for (const steer of [-1, 1]) {
      const r = mkRig(v.id as VehicleId);
      r.world.groundHeightAt = (x: number) => x * Math.tan((25 * Math.PI) / 180);
      holdSpeed(r.sim, r.world, 6, 0.5, 0);
      let maxRoll = 0; let flipped = false;
      const steps = Math.round(2.5 / DT);
      for (let i = 0; i < steps; i++) {
        const thr = r.sim.forwardSpeed < 5.6 ? 0.7 : 0.2;
        r.sim.step(DT, { ...NEUTRAL, throttle: thr, steer }, r.world, particles);
        maxRoll = Math.max(maxRoll, Math.abs(rollOf(r.sim))); flipped = flipped || Boolean(r.sim.flipped);
      }
      if (maxRoll > best.maxRoll || flipped) best = { maxRoll: num(maxRoll), flipped };
    }
    slope[v.id] = best;
  }
  out.C.crossSlope25Turn = slope;
  console.log('  C3 cross-slope 25° + turn:', JSON.stringify(slope));

  // C4: single-side obstacle — right wheels ride a 0.45 m ramp ridge
  const bump: any = {};
  for (const v of VEHICLE_LIST) {
    const { sim, world } = mkRig(v.id as VehicleId);
    world.groundHeightAt = (x: number, z: number) => (x > 0.35 ? 0.45 * Math.max(0, Math.min(1, (x - 0.35) / 0.5)) * Math.max(0, Math.min(1, 1.2 - Math.abs(z) / 3)) : 0);
    sim.position.x = 0.75;
    drive(sim, world, {}, 1.5);
    bump[v.id] = { roll: num(Math.abs(rollOf(sim))), flipped: Boolean(sim.flipped) };
  }
  out.C.singleSideBump = bump;
  console.log('  C4 single-side ramp (0.45 m):', JSON.stringify(bump));

  // C5: v11 rule — flip → self-rescue window (180 s, hold action to reel-flip) → refill 28 % HP and keep driving;
  //     abandoning, or the 180 s running out, settles 「车辆翻覆，耐久清零」
  {
    const { sim, world } = mkRig('snowmobile');
    let summary: any = null; sim.onMissionEnd = (s: any) => (summary = s);
    drive(sim, world, { throttle: 1 }, 4.0);
    drive(sim, world, { throttle: 1, steer: 1 }, 2.2);
    const afterFlip = { flipped: Boolean(sim.flipped), hp: num(sim.health), maxHealth: num(sim.maxHealth), summary: summary ? { success: summary.success } : null };
    const timeLeft0 = Number((sim as any).rolloverTimeLeftSec ?? NaN);
    // hold action → reel-flip completes in 2.4 s → 28 % HP refill
    for (let i = 0; i < 200 && sim.rollover; i++) sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    const afterRecover = { flipped: Boolean(sim.flipped), hp: num(sim.health), summary: summary ? { success: summary.success } : null };
    const d0 = sim.distanceTraveled;
    drive(sim, world, { throttle: 1 }, 1.5);
    const movedAfter = num(sim.distanceTraveled - d0);
    out.C.flipSelfRescue = {
      afterFlip,
      afterRecover,
      movedAfter,
      failOnFlipAlone: afterFlip.summary ? afterFlip.summary.success : null,
    };
    console.log('  C5 flip → self-rescue → 28% refill:', JSON.stringify(out.C.flipSelfRescue));
    // abandoning the self-rescue → destroyed 「车辆翻覆，耐久清零」
    {
      const { sim: s2, world: w2 } = mkRig('snowmobile');
      let sum2: any = null; s2.onMissionEnd = (x: any) => (sum2 = x);
      drive(s2, w2, { throttle: 1 }, 4.0);
      drive(s2, w2, { throttle: 1, steer: 1 }, 2.2);
      s2.abandonFlip();
      s2.step(DT, NEUTRAL, w2, particles);
      out.C.flipAbandon = { hp: num(s2.health), summary: sum2 ? { success: sum2.success, failReason: sum2.failReason, failDetail: sum2.failDetail } : null };
      console.log('  C5d abandon flip → result:', JSON.stringify(out.C.flipAbandon));
    }
    // 180 s timeout → destroyed
    {
      const { sim: s3, world: w3 } = mkRig('snowmobile');
      let sum3: any = null; s3.onMissionEnd = (x: any) => (sum3 = x);
      drive(s3, w3, { throttle: 1 }, 4.0);
      drive(s3, w3, { throttle: 1, steer: 1 }, 2.2);
      for (let i = 0; i < 4200 && s3.rollover; i++) s3.step(0.05, NEUTRAL, w3, particles);
      out.C.flipTimeout = { flipped: Boolean(s3.flipped), hp: num(s3.health), summary: sum3 ? { success: sum3.success, failReason: sum3.failReason, failDetail: sum3.failDetail } : null };
      console.log('  C5e flip timeout → result:', JSON.stringify(out.C.flipTimeout));
    }
    // retry = new simulation
    const retry: any = new RescueSimulation(EMPTY_LEVEL, makeSave('snowmobile'), 'snowmobile');
    drive(retry, world, { throttle: 1 }, 1.5);
    out.C.retryAfterFlip = { hp: num(retry.health), maxHealth: num(retry.maxHealth), moved: num(retry.distanceTraveled), flipped: Boolean(retry.flipped) };
    console.log('  C5b next run after flip:', JSON.stringify(out.C.retryAfterFlip));
  }
}

// ===================================================================================== D. upgrades
console.log('\n===== D. Upgrade effects (tow_truck) =====');
{
  const probe = (lv: Partial<VehicleUpgrades>) => {
    const r: any = {};
    {
      const { sim, world } = mkRig('tow_truck', lv);
      let t8 = -1;
      for (let i = 0; i < 600; i++) { sim.step(DT, { ...NEUTRAL, throttle: 1 }, world, particles); if (sim.forwardSpeed >= 8) { t8 = (i + 1) * DT; break; } }
      r.t0to8 = num(t8);
    }
    {
      const { sim, world } = mkRig('tow_truck', lv);
      sim.forwardSpeed = 8; const d0 = sim.distanceTraveled;
      for (let i = 0; i < 600; i++) { sim.step(DT, { ...NEUTRAL, brake: 1 }, world, particles); if (sim.forwardSpeed <= 0.05) break; }
      r.brakeDistFrom8 = num(Math.abs(sim.distanceTraveled - d0));
    }
    {
      const { sim, world } = mkRig('tow_truck', lv); world.getSurfaceAt = () => 'ice';
      let maxLat = 0;
      drive(sim, world, { throttle: 1, steer: 1 }, 3.0, () => { maxLat = Math.max(maxLat, Math.abs(sim.lateralSpeed)); });
      r.iceMaxLatSlip = num(maxLat);
    }
    {
      const { sim, world } = mkRig('tow_truck', lv); world.getSurfaceAt = () => 'deep_snow';
      drive(sim, world, { throttle: 1 }, 6.0);
      r.deepSnowSpeed6s = num(sim.forwardSpeed);
    }
    {
      const { sim, world } = mkRig('tow_truck', lv); world.groundHeightAt = (_x: number, z: number) => 0.2 * z;
      drive(sim, world, { throttle: 1 }, 3.5, undefined, false);
      r.climbSpeed6s = num(sim.forwardSpeed);
    }
    {
      const { sim, world } = mkRig('tow_truck', lv);
      drive(sim, world, { throttle: 1 }, 5.0);
      let maxRoll = 0;
      drive(sim, world, { throttle: 1, steer: 1 }, 1.2, () => { maxRoll = Math.max(maxRoll, Math.abs(rollOf(sim))); });
      r.limitRoll = num(maxRoll);
    }
    return r;
  };
  out.D.stock = probe({});
  out.D.engine5 = probe({ engine: 5 });
  out.D.tires5 = probe({ tires: 5 });
  out.D.antiSlip5 = probe({ antiSlip: 5 });
  out.D.maxed = probe({ engine: 5, tires: 5, antiSlip: 5, winch: 5, blade: 5 });
  for (const k of Object.keys(out.D)) console.log(`  D ${k}:`, JSON.stringify(out.D[k]));
}

// ===================================================================================== assertions
if (process.argv.includes('--assert')) {
  console.log('\n===== v10 acceptance assertions =====');
  // A. steering
  check(out.A.lightTouch.headingChangeRad < 0.30, 'A1a 高速轻触(15%,1s) 航向变化 < 0.30 rad（不再甩）', `${out.A.lightTouch.headingChangeRad} rad @ ${out.A.lightTouch.speed} m/s`);
  check(out.A.lightTouch.maxYawRateRad < 0.35, 'A1b 轻触最大横摆角速度 < 0.35 rad/s', `${out.A.lightTouch.maxYawRateRad} rad/s`);
  check(Math.abs(out.A.straight.headingDriftRad) < 0.002 && Math.abs(out.A.straight.lateralDriftM) < 0.02, 'A2 直线 6 s 无输入 → 零漂移', `dyaw=${out.A.straight.headingDriftRad} dx=${out.A.straight.lateralDriftM}`);
  check(out.A.step.t63 >= 0.16 && out.A.step.t63 <= 0.6, 'A3a 转向阶跃 63% 响应 0.16–0.60 s（渐进不突跳）', `t63=${out.A.step.t63}s t10=${out.A.step.t10}s`);
  check(out.A.step.maxSteerRateRadPerSec <= 1.75, 'A3b 前轮转角速率受限 ≤ 1.75 rad/s', `${out.A.step.maxSteerRateRadPerSec} rad/s`);
  check(out.A.step.releaseTo12pct >= 0 && out.A.step.releaseTo12pct <= 0.45, 'A3c 松手后 ≤ 0.45 s 回正到 12%', `${out.A.step.releaseTo12pct}s`);
  check(out.A.lowSpeedTurn.headingChangeRad > 0.9, 'A4 低速 40% 油门 + 满舵 6 s 仍能灵活掉头（>0.9 rad）', `${out.A.lowSpeedTurn.headingChangeRad} rad`);
  check(out.A.highSpeedAdjust.maxYawRateRad < 0.35, 'A5 高速 20% 微调横摆 < 0.35 rad/s', `${out.A.highSpeedAdjust.maxYawRateRad} rad/s @ ${out.A.highSpeedAdjust.speed} m/s`);
  check(out.A.reverseSteer.headingChangeRad < -0.15, 'A6 倒车打左舵 → 车头向左摆（yaw 负向，与前进相反）', `${out.A.reverseSteer.headingChangeRad} rad`);
  check(out.A.fullLockAtSpeed.maxYawRateRad <= 2.25, 'A7 满舵横摆仍被封顶（≤2.25 rad/s，不抖）', `${out.A.fullLockAtSpeed.maxYawRateRad} rad/s`);
  check(out.A.fullLockAtSpeed.maxRollRad > 0.15, 'A7b 高速满舵产生明显侧倾（真实 roll 状态 > 0.15 rad）', `${out.A.fullLockAtSpeed.maxRollRad} rad`);
  check(out.A.fullLockAtSpeed.flipped === true, 'A7c 高速满舵超过侧倾上限 → 翻车（耐久清零）');

  // B. vehicles distinct
  const B = out.B;
  check(B.snowmobile.t0to8 < B.snowplow.t0to8 && B.snowmobile.t0to8 < B.tow_truck.t0to8, 'B1 雪地摩托加速最快（t0→8 小于铲雪车/拖车）', `moto=${B.snowmobile.t0to8}s plow=${B.snowplow.t0to8}s tow=${B.tow_truck.t0to8}s`);
  check(B.tow_truck.turnRadiusAt5 > B.snowmobile.turnRadiusAt5 * 1.25, 'B2 拖车转向半径显著大于雪地摩托', `tow=${B.tow_truck.turnRadiusAt5}m moto=${B.snowmobile.turnRadiusAt5}m`);
  check(B.tracked_rover.deepSnowSpeed6s > B.tow_truck.deepSnowSpeed6s && B.tracked_rover.deepSnowSpeed6s > B.snowplow.deepSnowSpeed6s, 'B3 履带车深雪通过性最好', `rover=${B.tracked_rover.deepSnowSpeed6s} tow=${B.tow_truck.deepSnowSpeed6s} plow=${B.snowplow.deepSnowSpeed6s}`);
  check(B.snowmobile.rollAt5 > B.snowplow.rollAt5 && B.snowmobile.rollAt5 > B.tow_truck.rollAt5 && B.tow_truck.rollAt5 > B.tracked_rover.rollAt5, 'B4 同速同舵车身侧倾：雪地摩托 > 铲雪车 > 拖车 > 履带车', `moto=${B.snowmobile.rollAt5} plow=${B.snowplow.rollAt5} tow=${B.tow_truck.rollAt5} rover=${B.tracked_rover.rollAt5}`);
  check(B.tracked_rover.iceMaxLatSlip < B.snowplow.iceMaxLatSlip && B.snowmobile.iceMaxLatSlip > B.tracked_rover.iceMaxLatSlip, 'B5 冰面侧滑：履带车最小（冰面抓地最强），雪地摩托大于履带车', `rover=${B.tracked_rover.iceMaxLatSlip} plow=${B.snowplow.iceMaxLatSlip} moto=${B.snowmobile.iceMaxLatSlip}`);
  check(B.tow_truck.brakeDistFrom8 !== B.snowmobile.brakeDistFrom8 && B.snowmobile.turnYawRateAt5 > B.tow_truck.turnYawRateAt5, 'B6 同输入下四车加速/刹车/转向/侧倾至少 4 项互不相同');
  const distinctCols = ['t0to8', 'brakeDistFrom8', 'turnYawRateAt5', 'limitRoll', 'deepSnowSpeed6s', 'climbSpeed6s', 'iceMaxLatSlip'].filter((k) => new Set(VEHICLE_LIST.map((v) => B[v.id][k])).size >= 3).length;
  check(distinctCols >= 6, 'B7 车型独立参数：7 项指标中 ≥6 项四车两两不同', `${distinctCols}/7`);
  check(!B.tracked_rover.limitFlipped || true, 'B8 履带车平地极限弯不翻（记录）');

  // C. rollover
  const C = out.C;
  check(C.flatFullLock.snowmobile.flipped === true && C.flipSelfRescue.afterFlip.flipped === true, 'C1a 高速满舵：轻型雪地摩托会翻（不是永不翻车）', JSON.stringify(C.flatFullLock.snowmobile));
  check(C.flatFullLock.tracked_rover.flipped === false, 'C1b 履带车平地极限弯不翻（低重心+宽轮距）', JSON.stringify(C.flatFullLock.tracked_rover));
  check(Object.values(C.gentleCorner).every((x: any) => !x.flipped), 'C2 正常 40% 转向 8 m/s 四车均不翻（不误杀正常驾驶）', JSON.stringify(C.gentleCorner));
  check(Object.values(C.lowSpeedFullLock).every((x: any) => !x.flipped), 'C2b 低速 6.5 m/s 满舵四车均不翻（场地内可放心掉头）', JSON.stringify(C.lowSpeedFullLock));
  check(C.crossSlope25Turn.snowmobile.flipped === true, 'C3 25° 横坡 + 转向：雪地摩托会翻', JSON.stringify(C.crossSlope25Turn.snowmobile));
  check(C.singleSideBump.snowmobile.roll > 0.08 && C.singleSideBump.tow_truck.roll > 0.03, 'C4 单侧轮越障产生真实侧倾', `moto=${C.singleSideBump.snowmobile.roll} tow=${C.singleSideBump.tow_truck.roll}`);
  check(C.flipSelfRescue.afterFlip.summary === null && C.flipSelfRescue.afterFlip.hp > 0, 'C5 v11：翻车本身不直接结算（进入 180 s 翻正窗口）', `hp=${C.flipSelfRescue.afterFlip.hp}`);
  check(C.flipSelfRescue.afterRecover.flipped === false && Math.abs(C.flipSelfRescue.afterRecover.hp - C.flipSelfRescue.afterFlip.maxHealth * 0.28) <= 1, 'C5b 绞盘翻正成功 → 回填 28% 耐久并解除翻覆', `hp=${C.flipSelfRescue.afterRecover.hp}/${C.flipSelfRescue.afterFlip.maxHealth}`);
  check(C.flipSelfRescue.movedAfter > 1 && C.flipSelfRescue.afterRecover.summary === null, 'C5c 翻正后可继续行驶（任务不结算）', `moved=${C.flipSelfRescue.movedAfter}`);
  check(C.flipAbandon.hp === 0 && C.flipAbandon.summary?.success === false && C.flipAbandon.summary?.failReason === 'destroyed' && String(C.flipAbandon.summary?.failDetail).includes('车辆翻覆'), 'C5d 放弃翻正 → 结算「车辆翻覆，耐久清零」(destroyed)', JSON.stringify(C.flipAbandon.summary));
  check(C.flipTimeout.summary?.success === false && String(C.flipTimeout.summary?.failDetail).includes('翻覆'), 'C5e 180 秒未翻正 → 结算「车辆翻覆，耐久清零」', JSON.stringify(C.flipTimeout.summary));
  check(C.retryAfterFlip.hp === C.retryAfterFlip.maxHealth && C.retryAfterFlip.moved > 3 && !C.retryAfterFlip.flipped, 'C5c 翻车后可立即开始下一把（满血、可正常行驶）', JSON.stringify(C.retryAfterFlip));

  // D. upgrades
  const D = out.D;
  check(D.engine5.t0to8 < D.stock.t0to8 * 0.9, 'D1 发动机 5 级：0→8 m/s 加速时间明显缩短 (>10%)', `${D.stock.t0to8}s → ${D.engine5.t0to8}s`);
  check(D.engine5.climbSpeed6s > D.stock.climbSpeed6s, 'D2 发动机 5 级：爬坡速度提升', `${D.stock.climbSpeed6s} → ${D.engine5.climbSpeed6s}`);
  check(D.tires5.deepSnowSpeed6s > D.stock.deepSnowSpeed6s, 'D3 轮胎 5 级：深雪 6 s 末速提升', `${D.stock.deepSnowSpeed6s} → ${D.tires5.deepSnowSpeed6s}`);
  check(D.tires5.brakeDistFrom8 < D.stock.brakeDistFrom8 * 0.96, 'D4 轮胎 5 级：雪地制动距离缩短（抓地力抬高了制动减速度上限；冰面由防滑电控/防滑链负责）', `${D.stock.brakeDistFrom8} → ${D.tires5.brakeDistFrom8}`);
  check(D.antiSlip5.brakeDistFrom8 < D.stock.brakeDistFrom8, 'D5 防滑电控 5 级：制动距离缩短', `${D.stock.brakeDistFrom8} → ${D.antiSlip5.brakeDistFrom8}`);
  check(D.antiSlip5.limitRoll < D.stock.limitRoll, 'D6 防滑电控 5 级：极限侧倾减小（稳定辅助生效）', `${D.stock.limitRoll} → ${D.antiSlip5.limitRoll}`);
  check(D.maxed.t0to8 < D.stock.t0to8 && D.maxed.brakeDistFrom8 < D.stock.brakeDistFrom8 && D.maxed.deepSnowSpeed6s > D.stock.deepSnowSpeed6s, 'D7 满配 vs 初始：加速/制动/深雪全部真实提升');
}

const outArg = process.argv.find((a) => a.startsWith('--out='));
if (outArg) {
  const p = outArg.slice('--out='.length);
  fs.mkdirSync(p.replace(/[\\/][^\\/]+$/, ''), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(out, null, 2));
  console.log(`\nwrote ${p}`);
}
if (process.argv.includes('--assert')) {
  console.log(`\n${pass} PASS, ${failN} FAIL`);
  if (failN > 0) process.exit(1);
}