/**
 * QA probe: Level 14 "暴风雪救援" — driving, winch physics, towing & settlement.
 * Run: npx tsx tests/l14-physics.ts
 *
 * This runs the REAL RescueSimulation against the REAL RescueWorld (same code the game uses)
 * at a fixed 60 Hz step, and prints objective measurements for the QA report.
 */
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

const THREE = await import('three');
const { RescueWorld, WORLD_LANDMARKS } = await import('../src/game/RescueWorld');
const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { SnowParticleSystem } = await import('../src/game/SnowParticleSystem');
const { getLevelById } = await import('../src/game/levels');
const { VEHICLE_LIST } = await import('../src/game/vehicles');
const { computeLoadoutStats } = await import('../src/game/progression');
import type { DrivingInput } from '../src/game/RescueSimulation';
import type { EquipmentId, SaveDataV2, VehicleId, VehicleUpgrades } from '../src/game/types';

const L14 = getLevelById(14);
const DT = 1 / 60;
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const NEUTRAL: DrivingInput = { steer: 0, throttle: 0, brake: 0, handbrake: false, actionHeld: false, actionJustPressed: false, detachJustPressed: false, exitJustPressed: false };

// v9 P3 A-plan: hook the winch on foot at the tail (exit → stand at hook anchor → hold 1.2 s → board again)
function attachOnFoot(sim: any, world: any, particles: any) {
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  const rear = sim.getHookAnchor();
  sim.footX = rear.x; sim.footZ = rear.z;
  let snap: any = null;
  for (let i = 0; i < 80 && !sim.attachedVehicle; i++) snap = sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  sim.step(DT, { ...NEUTRAL, exitJustPressed: true }, world, particles);
  return snap;
}

function makeSave(vid: VehicleId, up: Partial<VehicleUpgrades>, eq: EquipmentId[], base = 3): SaveDataV2 {
  const upgrades: Record<string, VehicleUpgrades> = {};
  for (const v of VEHICLE_LIST) upgrades[v.id] = { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
  upgrades[vid] = { ...upgrades[vid], ...up };
  return {
    schemaVersion: 4, coins: 0, xp: 0, unlockedVehicles: ['snowplow', vid], selectedVehicleId: vid,
    vehicleUpgrades: upgrades as any, ownedEquipment: eq, equippedEquipment: eq.slice(0, base),
    baseUpgrades: { garageBay: base, medicalStation: 1, suppliesDepot: 1 },
    unlockedLevel: 20, levelResults: {}, totalRescues: 0, totalSnowCleared: 0, settings: {} as any,
  };
}

const MAXED = makeSave('tow_truck', { engine: 5, tires: 5, blade: 4, winch: 5, antiSlip: 5, paintIndex: 0 },
  ['heavy_winch', 'snow_chains', 'search_light'], 3);

function mkRig(save = MAXED) {
  const world: any = new RescueWorld(true);
  world.loadMission(L14);
  const particles: any = new SnowParticleSystem(true);
  const sim = new RescueSimulation(L14, save, save.selectedVehicleId);
  let summary: any = null;
  sim.onMissionEnd = (s) => { summary = s; };
  return { world, particles, sim, getSummary: () => summary };
}

/** Drive the real vehicle from spawn to (tx,tz) with a simple proportional autopilot through sim.step */
function autopilot(rig: any, tx: number, tz: number, arrive = 3, reverse = false, maxT = 120, extra: Partial<DrivingInput> = {}, onTick?: (t: number) => void) {
  const { sim, world, particles } = rig;
  for (let t = 0; t < maxT; t += DT) {
    const dx = tx - sim.position.x, dz = tz - sim.position.z;
    const dist = Math.hypot(dx, dz);
    const errRaw = wrap(Math.atan2(dx, dz) - sim.yaw - (reverse ? Math.PI : 0));
    let steer = Math.max(-1, Math.min(1, errRaw * 1.6));
    if (reverse) steer = -steer;
    const vMotion = reverse ? -sim.forwardSpeed : sim.forwardSpeed;
    let throttle = 0, brake = 0;
    const stopDist = arrive + (vMotion * vMotion) / 26;
    if (dist <= stopDist) {
      if (vMotion > 0.35) { if (reverse) throttle = 0.85; else brake = 0.85; }
      else if (vMotion < -0.35) { if (reverse) brake = 0.35; else throttle = 0.35; }
    } else {
      const p = Math.min(0.85, 0.32 + ((dist - arrive) / 12) * 0.68);
      if (reverse) brake = p; else throttle = p;
    }
    sim.step(DT, { ...NEUTRAL, steer, throttle, brake, ...extra }, world, particles);
    onTick?.(t);
    if (rig.getSummary()) return true;
    if (!reverse && dist <= arrive && Math.abs(sim.forwardSpeed) < 0.45) return true;
  }
  return false;
}

let findings = 0;
const note = (s: string) => { findings++; console.log('  ⚑ ' + s); };

// =====================================================================================
console.log('\n========== A. L14 DATA / SURFACE AUDIT ==========');
const st = computeLoadoutStats('tow_truck', MAXED);
console.log(`maxed tow_truck: winchForce=${st.winchForce.toFixed(2)}t winchMaxLen=${st.winchMaxLen}m maxSpeed=${st.maxSpeed.toFixed(1)}m/s rev=${st.reverseSpeed.toFixed(1)}m/s accel=${st.accel.toFixed(1)} gripSnow=${st.gripSnow.toFixed(2)} gripIce=${st.gripIce.toFixed(2)} deepPenalty=${st.deepSnowPenalty.toFixed(2)}`);
console.log(`L14: timeLimit=${L14.timeLimitSec}s twoStar=${L14.twoStarTimeSec}s threeStarDmg<=${L14.threeStarMaxDamage}% snowDepthMult=${L14.snowDepthMultiplier} req=${JSON.stringify(L14.requirements)}`);
{
  const world: any = new RescueWorld(true);
  world.loadMission(L14);
  const sv = L14.strandedVehicles![0];
  const counts: Record<string, number> = {};
  let deepCells = 0, iceCells = 0, snowCells = 0, total = 0;
  for (let x = -60; x <= 60; x += 2) for (let z = -60; z <= 60; z += 2) {
    const s = world.getSurfaceAt(x, z);
    counts[s] = (counts[s] || 0) + 1;
    total++;
    if (s === 'deep_snow') deepCells++;
    if (s === 'ice') iceCells++;
    if (s === 'snow' || s === 'asphalt') snowCells++;
  }
  console.log('surface map sample (valley -60..60):', Object.entries(counts).map(([k, v]) => `${k}=${((v as number) / total * 100).toFixed(1)}%`).join(' '));
  console.log('van surface:', world.getSurfaceAt(sv.x, sv.z), '| safe surface:', world.getSurfaceAt(sv.safeX, sv.safeZ), '| spawn surface:', world.getSurfaceAt(L14.spawn.x, L14.spawn.z));
  // sample the straight line spawn -> van and van -> safe
  const sampleLine = (ax: number, az: number, bx: number, bz: number) => {
    const out: Record<string, number> = {};
    for (let i = 0; i <= 40; i++) {
      const s = world.getSurfaceAt(ax + (bx - ax) * i / 40, az + (bz - az) * i / 40);
      out[s] = (out[s] || 0) + 1;
    }
    return out;
  };
  console.log('spawn->van line surfaces:', JSON.stringify(sampleLine(L14.spawn.x, L14.spawn.z, sv.x, sv.z)));
  console.log('van->safe line surfaces:', JSON.stringify(sampleLine(sv.x, sv.z, sv.safeX, sv.safeZ)));
  if (!counts.deep_snow) note('surface map has NO deep_snow reachable in this scan');
}

// =====================================================================================
console.log('\n========== B. DRIVING (real vehicle from spawn) ==========');
{
  const rig = mkRig();
  const world = rig.world;
  // 0 -> 60 km/h... measure accel on snow (spawn), top speed; braking distance from top speed
  const accelRun = (_label: string, _start: [number, number], _yaw: number, _secs: number) => ({ t50: -1, vmax: 0 });
  void accelRun;
  // find free (collider-free) sample points for each surface and drive in 1-second bursts so we don't hit scenery
  const isFree = (x: number, z: number, r: number) => (world.staticObstacles as any[]).every((o: any) =>
    o.isBox && o.halfW && o.halfD ? (Math.abs(x - o.x) > o.halfW + r || Math.abs(z - o.z) > o.halfD + r) : Math.hypot(x - o.x, z - o.z) > o.radius + r);
  // open test strips: direction (yaw) chosen so the strip stays collider free & on the same surface
  const strips: { name: string; start: [number, number]; yaw: number }[] = [
    { name: 'snow     ', start: [0, 40], yaw: 0 },     // town road running north-south (|x|<8)
    { name: 'deep_snow', start: [20, -52], yaw: -Math.PI / 2 }, // summit deep snow strip (z<-34, x>14)
  ];
  for (const s of strips) {
    for (const [label, save] of [['maxed', MAXED], ['stock  ', makeSave('snowplow', {}, [], 1)]] as const) {
      if (s.name === 'deep_snow' && label === 'stock  ') continue;
      const r = mkRig(save);
      r.sim.position.set(s.start[0], 0, s.start[1]);
      r.sim.yaw = s.yaw;
      let t8 = -1, vmax = 0, t = 0;
      const dirX = Math.sin(s.yaw), dirZ = Math.cos(s.yaw);
      for (t = 0; t < 6; t += DT) {
        // keep sampling the same surface: re-anchor if we drift off the strip
        if (r.world.getSurfaceAt(r.sim.position.x + dirX * 4, r.sim.position.z + dirZ * 4) !== world.getSurfaceAt(s.start[0], s.start[1])) break;
        r.sim.step(DT, { ...NEUTRAL, throttle: 1 }, r.world, r.particles);
        if (t8 < 0 && r.sim.forwardSpeed >= 8) t8 = t;
        vmax = Math.max(vmax, r.sim.forwardSpeed);
      }
      console.log(`  ${s.name} [${label}] surface=${r.sim.currentSurface}: 0→8m/s=${t8 < 0 ? 'n/a' : t8.toFixed(2) + 's'} top=${vmax.toFixed(2)}m/s over ${t.toFixed(1)}s (start free=${isFree(s.start[0], s.start[1], 3)})`);
    }
  }
  // ice test: drive on the lake in a short burst, no chains vs chains (lateral slip comparison)
  for (const [label, save] of [['stock snowplow (no chains) ', makeSave('snowplow', {}, [], 1)], ['maxed tow truck + chains  ', MAXED]] as const) {
    const r = mkRig(save);
    r.sim.position.set(38, 0, 22); // lake centre area
    r.sim.yaw = 0;
    let maxLat = 0, surfaceLog = new Set<string>();
    for (let t = 0; t < 2.5; t += DT) {
      r.sim.position.x = Math.max(34, Math.min(44, r.sim.position.x));
      r.sim.step(DT, { ...NEUTRAL, throttle: 1, steer: 1 }, r.world, r.particles);
      surfaceLog.add(r.sim.currentSurface);
      maxLat = Math.max(maxLat, Math.abs(r.sim.lateralSpeed));
    }
    console.log(`  ice drive [${label}]: surfaces=${[...surfaceLog].join('/')} v=${r.sim.forwardSpeed.toFixed(1)}m/s maxLateralSlip=${maxLat.toFixed(2)}m/s slipIdx=${r.sim.slipIntensity.toFixed(2)} grip=${r.sim.stats.gripIce}`);
  }
}

// =====================================================================================
console.log('\n========== C. TRAVERSE L14 AS PLAYED (drive → attach → reel → tow) ==========');
let baselineStats: any = null;
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  let maxVanSpeed = 0, maxVanStep = 0, maxTension = 0, attachT = 0, attachRest = 0, attachDist = 0, attachStretch = 0, attachTension = 0, attachPull = 0;
  let prevSX = sv.x, prevSZ = sv.z, prevVX = 0, prevVZ = 0, maxVanAccel = 0;
  let reelStartT = 0, stuckGoneT = 0, minStuck = 1, peakTensionWhileReeld = 0;
  let rescueT = 0;
  const trace: string[] = [];

  // Phase 1: drive to 11 m short of van
  const ok1 = autopilot(rig, sv.x - 11, sv.z, 4, false, 60);
  console.log(`  phase1 arrive near van: ${ok1} t=${sim.elapsedSec.toFixed(1)}s truck=(${sim.position.x.toFixed(1)},${sim.position.z.toFixed(1)}) yaw=${sim.yaw.toFixed(2)} v=${sim.forwardSpeed.toFixed(2)}`);
  // brake to stop
  for (let i = 0; i < 40 && Math.abs(sim.forwardSpeed) > 0.2; i++) sim.step(DT, { ...NEUTRAL, brake: 0.8 }, world, particles);
  for (let i = 0; i < 30; i++) sim.step(DT, NEUTRAL, world, particles);

  // Phase 2: attach
  const before = { x: sv.x, z: sv.z };
  attachOnFoot(sim, world, particles);
  attachT = sim.elapsedSec;
  const anchorX = sim.position.x + Math.sin(sim.yaw) * sim.stats.def.winchAnchorZ;
  const anchorZ = sim.position.z + Math.cos(sim.yaw) * sim.stats.def.winchAnchorZ;
  const svFrontX = sv.x + Math.sin(sv.yaw) * 1.6, svFrontZ = sv.z + Math.cos(sv.yaw) * 1.6;
  attachDist = Math.hypot(anchorX - svFrontX, anchorZ - svFrontZ);
  attachRest = sim.winchRestLength;
  attachStretch = Math.max(0, attachDist - attachRest);
  attachTension = sim.winchTension;
  console.log(`  attach: attached=${Boolean(sim.attachedVehicle)} centerDist=${Math.hypot(sim.position.x - sv.x, sim.position.z - sv.z).toFixed(2)} cableDist=${attachDist.toFixed(2)} restLen=${attachRest.toFixed(2)} stretch=${attachStretch.toFixed(2)} tension=${attachTension.toFixed(3)} vanMovedOnAttach=${(Math.hypot(sv.x - before.x, sv.z - before.z)).toFixed(3)}`);

  // Phase 3: hold action (reel) for up to 8 s
  reelStartT = sim.elapsedSec;
  const vanPosTrace: string[] = [];
  for (let i = 0; i < 8 * 60; i++) {
    sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    const sp = Math.hypot(sv.vx, sv.vz);
    const stepD = Math.hypot(sv.x - prevSX, sv.z - prevSZ);
    const ax = (sv.vx - prevVX) / DT, az = (sv.vz - prevVZ) / DT;
    const acc = Math.hypot(ax, az);
    maxVanSpeed = Math.max(maxVanSpeed, sp); maxVanStep = Math.max(maxVanStep, stepD); maxVanAccel = Math.max(maxVanAccel, acc);
    maxTension = Math.max(maxTension, sim.winchTension); peakTensionWhileReeld = Math.max(peakTensionWhileReeld, sim.winchTension);
    prevSX = sv.x; prevSZ = sv.z; prevVX = sv.vx; prevVZ = sv.vz;
    minStuck = Math.min(minStuck, sv.stuckDepth);
    if (stuckGoneT === 0 && sv.stuckDepth <= 0.06) stuckGoneT = sim.elapsedSec - reelStartT;
    if (i % 30 === 0) vanPosTrace.push(`t+${(i / 60).toFixed(1)}s: van=(${sv.x.toFixed(1)},${sv.z.toFixed(1)}) v=${sp.toFixed(2)} stuck=${sv.stuckDepth.toFixed(2)} T=${sim.winchTension.toFixed(2)} dist=${Math.hypot((sim.position.x + Math.sin(sim.yaw) * sim.stats.def.winchAnchorZ) - (sv.x + Math.sin(sv.yaw) * 1.6), (sim.position.z + Math.cos(sim.yaw) * sim.stats.def.winchAnchorZ) - (sv.z + Math.cos(sv.yaw) * 1.6)).toFixed(1)}`);
    if (sim.attachedVehicle === null || rig.getSummary()) break;
  }
  console.log('  reel trace:\n    ' + vanPosTrace.join('\n    '));
  console.log(`  reel result: van maxSpeed=${maxVanSpeed.toFixed(2)}m/s maxStepPerFrame=${maxVanStep.toFixed(3)}m maxAccel=${maxVanAccel.toFixed(1)}m/s² maxTension=${maxTension.toFixed(2)} stuck: 1→${minStuck.toFixed(2)} (hit floor @+${stuckGoneT.toFixed(2)}s) cable=${Math.hypot((sim.position.x + Math.sin(sim.yaw) * sim.stats.def.winchAnchorZ) - (sv.x + Math.sin(sv.yaw) * 1.6), (sim.position.z + Math.cos(sim.yaw) * sim.stats.def.winchAnchorZ) - (sv.z + Math.cos(sv.yaw) * 1.6)).toFixed(2)}m`);

  // Phase 4: reverse-tow to safe zone centre
  const ok4 = autopilot(rig, sv.safeX - 3, sv.safeZ + 2, 5, true, 120, { actionHeld: true }, () => {
    const sp = Math.hypot(sv.vx, sv.vz);
    maxVanSpeed = Math.max(maxVanSpeed, sp);
    maxVanStep = Math.max(maxVanStep, Math.hypot(sv.x - prevSX, sv.z - prevSZ));
    prevSX = sv.x; prevSZ = sv.z;
  });
  rescueT = sim.elapsedSec;
  const sum = rig.getSummary();
  console.log(`  phase4 tow: ok=${ok4} t=${rescueT.toFixed(1)}s van=(${sv.x.toFixed(1)},${sv.z.toFixed(1)}) rescued=${sv.rescued} truck=(${sim.position.x.toFixed(1)},${sim.position.z.toFixed(1)})`);
  console.log(`  SUMMARY: ${sum ? JSON.stringify(sum) : 'null'}`);
  baselineStats = { maxVanSpeed, maxVanStep, maxVanAccel, attachDist, attachRest, attachStretch, attachTension, peakTensionWhileReeld, stuckGoneT, rescueT, elapsed: sim.elapsedSec, sum };
  if (attachStretch > 0.05) note(`attaching sets rest length from center distance (${attachRest.toFixed(2)}m) but physics measures anchor→van-front (${attachDist.toFixed(2)}m): instant stretch ${attachStretch.toFixed(2)}m, pull starts BEFORE holding reel (tension=${attachTension.toFixed(2)})`);
  if (maxVanStep > 0.6) note(`van frame displacement spike: ${maxVanStep.toFixed(2)}m in one 60Hz frame`);
  if (maxVanSpeed > 12) note(`van reached ${maxVanSpeed.toFixed(1)} m/s during winch tow`);
  console.log(`  elapsed to clear = ${sim.elapsedSec.toFixed(1)}s | twoStar=${L14.twoStarTimeSec}s → ${sim.elapsedSec <= L14.twoStarTimeSec ? '2★ time OK (huge slack ' + (L14.twoStarTimeSec / sim.elapsedSec).toFixed(1) + '×)' : 'time fail'}`);
}

// =====================================================================================
// =====================================================================================
console.log('\n========== C2. PASSIVE DRIFT AFTER ATTACH (no reel held) ==========');
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  sim.position.set(sv.x - 11, 0, sv.z); sim.yaw = Math.PI / 2;
  sim.step(DT, NEUTRAL, world, particles);
  attachOnFoot(sim, world, particles);
  const x0 = sv.x, z0 = sv.z, rest0 = sim.winchRestLength;
  sim.step(DT, NEUTRAL, world, particles);
  const tensionPassive = sim.winchTension;
  for (let i = 0; i < 120; i++) sim.step(DT, NEUTRAL, world, particles);
  const drift = Math.hypot(sv.x - x0, sv.z - z0);
  console.log(`  attach @11m facing van: restLen(center)=${rest0.toFixed(2)} → 1st physics frame tension=${tensionPassive.toFixed(2)}; van drifted ${drift.toFixed(2)}m in 2s with NO input; stuckDepth ${sv.stuckDepth.toFixed(2)}`);
  if (drift > 0.3) note(`C2: van is dragged ${drift.toFixed(2)}m (stuckDepth→${sv.stuckDepth.toFixed(2)}) with zero player input right after attach (rest length uses center distance, not real cable length)`);
}

console.log('\n========== C3. MINIMAL VIABLE BUILD (tow_truck winch Lv4, no equipment) ==========');
{
  const minSave = makeSave('tow_truck', { engine: 2, tires: 3, blade: 1, winch: 4, antiSlip: 2, paintIndex: 2 }, [], 1);
  const rig = mkRig(minSave);
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  console.log(`  stats: winchForce=${sim.stats.winchForce.toFixed(2)}t maxLen=${sim.stats.winchMaxLen}m`);
  autopilot(rig, sv.x - 11, sv.z, 4, false, 60);
  for (let i = 0; i < 40 && Math.abs(sim.forwardSpeed) > 0.2; i++) sim.step(DT, { ...NEUTRAL, brake: 0.8 }, world, particles);
  attachOnFoot(sim, world, particles);
  let maxSp = 0;
  for (let i = 0; i < 300; i++) {
    sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    maxSp = Math.max(maxSp, Math.hypot(sv.vx, sv.vz));
  }
  console.log(`  min build reel: van maxSpeed=${maxSp.toFixed(1)}m/s stuck→${sv.stuckDepth.toFixed(2)} dist(truck-van)=${Math.hypot(sim.position.x - sv.x, sim.position.z - sv.z).toFixed(1)}m`);
}

console.log('\n========== C4. SETTLEMENT FIRES EXACTLY ONCE ==========');
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  let calls = 0;
  let lastSum: any = null;
  sim.onMissionEnd = (s) => { calls++; lastSum = s; };
  const sv = world.strandedVehicles[0];
  sim.position.set(sv.x - 11, 0, sv.z); sim.yaw = Math.PI / 2;
  sim.step(DT, NEUTRAL, world, particles);
  attachOnFoot(sim, world, particles);
  autopilot(rig, sv.safeX - 3, sv.safeZ + 2, 5, true, 90, { actionHeld: true });
  const c1 = calls;
  const firstCoins = lastSum?.coinsEarned;
  for (let i = 0; i < 300; i++) sim.step(DT, { ...NEUTRAL, throttle: 1, actionHeld: true, actionJustPressed: true, exitJustPressed: true }, world, particles);
  console.log(`  settlement callbacks after success=${c1}, after 5 more seconds of chaotic input=${calls}, coinsEarned=${firstCoins}/${lastSum?.coinsEarned}, elapsed frozen=${sim.elapsedSec.toFixed(2)} coinsEarnedInRun=${sim.coinsEarnedInRun}`);
  if (calls !== 1) note(`C4: settlement fired ${calls} times for a single clear`);
}

console.log('\n========== D. EDGE CASES ==========');
// D1. attach facing AWAY from van (rear anchor points at van)
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  sim.position.set(sv.x - 12, 0, sv.z);
  sim.yaw = -Math.PI / 2; // facing west, rear (anchor) toward van
  sim.step(DT, NEUTRAL, world, particles);
  attachOnFoot(sim, world, particles);
  const tension0 = sim.winchTension;
  const rest = sim.winchRestLength;
  const x0 = sv.x;
  for (let i = 0; i < 120; i++) sim.step(DT, NEUTRAL, world, particles);
  console.log(`  D1 attach facing away: attached=${Boolean(sim.attachedVehicle)} rest=${rest.toFixed(2)} tensionRightAfterAttach=${tension0.toFixed(2)} vanMovedWithoutHoldingReel=${(sv.x - x0).toFixed(2)}m in 2s, stuckNow=${sv.stuckDepth.toFixed(2)}`);
  if (Math.abs(sv.x - x0) > 0.3) note(`D1: van is dragged ${(sv.x - x0).toFixed(2)}m by just attaching (no reel input held) when truck faces away`);
}
// D2. drive away past max cable length with van attached (over-extension / overload)
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  sim.position.set(sv.x - 11, 0, sv.z);
  sim.yaw = Math.PI / 2; // facing van
  sim.step(DT, NEUTRAL, world, particles);
  attachOnFoot(sim, world, particles);
  sim.yaw = -Math.PI / 2; // turn around, drive away from van (forward)
  let maxDist = 0, maxSpeed = 0, maxStep = 0, breaks = 0, tensionMax = 0, maxTruckV = 0, maxLoadedV = 0;
  let detachT = -1;
  let px = sv.x, pz = sv.z;
  for (let i = 0; i < 8 * 60; i++) {
    sim.step(DT, { ...NEUTRAL, throttle: 1 }, world, particles);
    maxTruckV = Math.max(maxTruckV, Math.abs(sim.forwardSpeed));
    if (sim.winchTension > 0.5 && i > 150) maxLoadedV = Math.max(maxLoadedV, Math.abs(sim.forwardSpeed));
    const anchorX = sim.position.x + Math.sin(sim.yaw) * sim.stats.def.winchAnchorZ;
    const anchorZ = sim.position.z + Math.cos(sim.yaw) * sim.stats.def.winchAnchorZ;
    const d = Math.hypot(anchorX - (sv.x + Math.sin(sv.yaw) * 1.6), anchorZ - (sv.z + Math.cos(sv.yaw) * 1.6));
    maxDist = Math.max(maxDist, d);
    maxSpeed = Math.max(maxSpeed, Math.hypot(sv.vx, sv.vz));
    maxStep = Math.max(maxStep, Math.hypot(sv.x - px, sv.z - pz)); px = sv.x; pz = sv.z;
    tensionMax = Math.max(tensionMax, sim.winchTension);
    if (!sim.attachedVehicle && detachT < 0) { detachT = (i + 1) * DT; breaks++; }
  }
  const anchorX = sim.position.x + Math.sin(sim.yaw) * sim.stats.def.winchAnchorZ;
  const anchorZ = sim.position.z + Math.cos(sim.yaw) * sim.stats.def.winchAnchorZ;
  const dEnd = Math.hypot(anchorX - (sv.x + Math.sin(sv.yaw) * 1.6), anchorZ - (sv.z + Math.cos(sv.yaw) * 1.6));
  console.log(`  D2 drive away 8s (full throttle): truck maxV=${maxTruckV.toFixed(1)}m/s (while line loaded: ${maxLoadedV.toFixed(1)}m/s) | truck=(${sim.position.x.toFixed(1)},${sim.position.z.toFixed(1)}) van=(${sv.x.toFixed(1)},${sv.z.toFixed(1)}) cable: max=${maxDist.toFixed(1)}m end=${dEnd.toFixed(1)}m (winchMaxLen=${sim.stats.winchMaxLen}) | van maxSpeed=${maxSpeed.toFixed(1)}m/s maxStep=${maxStep.toFixed(2)}m tensionMax=${tensionMax.toFixed(2)} autoDetach=${breaks > 0 ? 'YES @' + detachT.toFixed(2) + 's' : 'NO'} banner="${sim.statusBanner}"`);
  // PASS if the towed van is either released by overload OR safely kept within cable length / sane speed
  if (breaks === 0 && (maxDist > sim.stats.winchMaxLen + 1.5 || maxSpeed > 10 || maxStep > 0.5)) note(`D2: full-throttle drive-away drags the van out of spec (cable ${maxDist.toFixed(1)}m, van ${maxSpeed.toFixed(1)} m/s, step ${maxStep.toFixed(2)}m)`);
  if (breaks === 0 && maxLoadedV > 8) note(`D2: towing truck can still do ${maxLoadedV.toFixed(1)} m/s while the line is loaded with a 1.5t van (tow speed cap ineffective)`);
}
// D3. Is the towed van blocked by static obstacles? Park the truck on the far side of the box at (26,10) and reel:
// the cable (and the van) crosses the building footprint.
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  const boxes = (world.staticObstacles as any[]).filter((o: any) => o.isBox && o.halfW && o.halfD);
  const box = boxes.sort((a: any, b: any) => Math.hypot(a.x - sv.x, a.z - sv.z) - Math.hypot(b.x - sv.x, b.z - sv.z))[0];
  console.log(`  D3 nearest box to van: (${box.x.toFixed(1)},${box.z.toFixed(1)}) half=${box.halfW?.toFixed(1)}×${box.halfD?.toFixed(1)}`);
  const dvx = box.x - sv.x, dvz = box.z - sv.z, dl = Math.hypot(dvx, dvz);
  const nx = dvx / dl, nz = dvz / dl;
  // truck 5 m beyond the box, facing back toward the van (real cable span must stay inside winchMaxLen)
  const tx = box.x + nx * 5, tz = box.z + nz * 5;
  sim.position.set(tx, 0, tz);
  sim.yaw = Math.atan2(sv.x - tx, sv.z - tz);
  const snapD3 = sim.step(DT, NEUTRAL, world, particles);
  console.log(`  D3 truck=(${tx.toFixed(1)},${tz.toFixed(1)}) dist to van=${Math.hypot(sv.x - tx, sv.z - tz).toFixed(1)}m (maxLen=${sim.stats.winchMaxLen}) ctx=${snapD3.contextAction.kind}/${snapD3.contextAction.label}`);
  attachOnFoot(sim, world, particles);
  console.log(`  D3 attached=${Boolean(sim.attachedVehicle)}`);
  const hits: string[] = [];
  let entered = false, exited = false;
  let detachAt = -1;
  const d3x0 = sv.x, d3z0 = sv.z;
  for (let i = 0; i < 6 * 60; i++) {
    sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    const inBox = Math.abs(sv.x - box.x) < box.halfW && Math.abs(sv.z - box.z) < box.halfD;
    if (inBox) { entered = true; hits.push(`(${sv.x.toFixed(1)},${sv.z.toFixed(1)})`); }
    else if (entered) exited = true;
    if (!sim.attachedVehicle && detachAt < 0) detachAt = (i + 1) * DT;
  }
  const d3moved = Math.hypot(sv.x - d3x0, sv.z - d3z0);
  console.log(`  D3 van entered the building footprint=${entered} (${hits.length} frames, e.g. ${hits.slice(0, 3).join(' ')}), passed straight through to the far side=${exited}, end=(${sv.x.toFixed(1)},${sv.z.toFixed(1)}) moved=${d3moved.toFixed(1)}m from (${d3x0.toFixed(1)},${d3z0.toFixed(1)}) | nearest box face x=${(box.x + box.halfW).toFixed(2)} → min center x=${(box.x + box.halfW + 1.65).toFixed(2)} | overloadDetach=${detachAt > 0 ? '@' + detachAt.toFixed(2) + 's' : 'never'} attachedNow=${Boolean(sim.attachedVehicle)}`);
  if (entered) note(`D3: towed van has no collision with static obstacles — drove straight through box@(${box.x.toFixed(0)},${box.z.toFixed(0)}) (${hits.length} frames inside)`);
  if (detachAt < 0 && d3moved < 0.5) note(`D3: van pinned against the building (moved ${d3moved.toFixed(2)}m in 6s) never triggers winch overload release`);
}
// D4. low-spec vehicle trying to attach on L14
{
  const stock = makeSave('snowplow', {}, [], 1);
  const rig = mkRig(stock);
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  sim.position.set(sv.x - 9, 0, sv.z); sim.yaw = Math.PI / 2;
  sim.step(DT, NEUTRAL, world, particles);
  const snap = attachOnFoot(sim, world, particles);
  console.log(`  D4 stock snowplow near van: context="${snap.contextAction.kind}/${snap.contextAction.label}/${snap.contextAction.subLabel}" attached=${Boolean(sim.attachedVehicle)} banner="${sim.statusBanner}"`);
}
// D5. detach while towing, then re-attach
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  sim.position.set(sv.x - 11, 0, sv.z); sim.yaw = Math.PI / 2;
  sim.step(DT, NEUTRAL, world, particles);
  attachOnFoot(sim, world, particles);
  for (let i = 0; i < 120; i++) sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
  const vAtDetach = Math.hypot(sv.vx, sv.vz);
  sim.step(DT, { ...NEUTRAL, detachJustPressed: true }, world, particles);
  const vx0 = sv.vx, vz0 = sv.vz;
  for (let i = 0; i < 60; i++) sim.step(DT, NEUTRAL, world, particles);
  console.log(`  D5 detach mid-reel: attached=${Boolean(sim.attachedVehicle)} vanSpeedAtDetach=${vAtDetach.toFixed(2)} after1s vanSpeed=${Math.hypot(sv.vx, sv.vz).toFixed(2)} banner="${sim.statusBanner}"`);
  if (Math.hypot(sv.vx, sv.vz) > 0.05) note(`D5: van keeps frozen velocity ${Math.hypot(sv.vx, sv.vz).toFixed(2)} m/s after detach`);
  void vx0; void vz0;
}
// D6. True stall: van pulled dead-square into a building face (no tangential escape) → overload auto-release
{
  const rig = mkRig();
  const { sim, world, particles } = rig;
  const sv = world.strandedVehicles[0];
  const boxes = (world.staticObstacles as any[]).filter((o: any) => o.isBox && o.halfW && o.halfD);
  const box = boxes.sort((a: any, b: any) => Math.hypot(a.x - sv.x, a.z - sv.z) - Math.hypot(b.x - sv.x, b.z - sv.z))[0];
  // put the van straight in front of the +x face centre, truck far on the -x side of the box; pull is pure -x
  sv.x = box.x + box.halfW + 2.6; sv.z = box.z; sv.yaw = -Math.PI / 2; sv.vx = 0; sv.vz = 0;
  sim.position.set(box.x - box.halfW - 7, 0, box.z); sim.yaw = Math.PI / 2;
  sim.step(DT, NEUTRAL, world, particles);
  const snap = attachOnFoot(sim, world, particles);
  console.log(`  D6 dead-square pull into box@(${box.x.toFixed(0)},${box.z.toFixed(0)}): ctx=${snap.contextAction.kind}/${snap.contextAction.label} attached=${Boolean(sim.attachedVehicle)} cable=${Math.hypot((sim.position.x + Math.sin(sim.yaw) * sim.stats.def.winchAnchorZ) - (sv.x + Math.sin(sv.yaw) * 1.6), (sv.z + Math.cos(sv.yaw) * 1.6) - sim.position.z).toFixed(1)}m`);
  let detachAt = -1, bannerAtDetach = '', xStart = sv.x, xMaxPen = 0;
  for (let i = 0; i < 6 * 60; i++) {
    sim.step(DT, { ...NEUTRAL, actionHeld: true }, world, particles);
    xMaxPen = Math.max(xMaxPen, box.x + box.halfW + 1.65 - sv.x); // >0 means it penetrated the allowed band
    if (!sim.attachedVehicle && detachAt < 0) { detachAt = (i + 1) * DT; bannerAtDetach = sim.statusBanner || ''; }
  }
  console.log(`  D6 result: van x ${xStart.toFixed(2)} → ${sv.x.toFixed(2)} (wall band limit ${(box.x + box.halfW + 1.65).toFixed(2)}, max penetration ${xMaxPen.toFixed(3)}m) | overloadDetach=${detachAt > 0 ? '@' + detachAt.toFixed(2) + 's' : 'NEVER'} banner="${bannerAtDetach}"`);
  if (detachAt < 0) note(`D6: van pinned dead-square against a wall never triggers overload auto-release`);
  if (xMaxPen > 0.05) note(`D6: van penetrated the building collision band by ${xMaxPen.toFixed(2)}m while being winched`);
}

console.log(`\nQA probe done. flags=${findings}`);
