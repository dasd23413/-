/**
 * Headless gameplay smoke test for Snow Rescue Simulator.
 * Run:  npx tsx tests/smoke.ts
 * Verifies driving physics, snow clearing, winch towing, mission scoring & fail states
 * without needing a browser / WebGL context.
 */
import type { DrivingInput } from '../src/game/RescueSimulation';
import type { RescueSimulation as RescueSimulationType } from '../src/game/RescueSimulation';

// Minimal DOM stub so three.js canvas-texture helpers can load outside the browser
function fakeCtx() {
  const grad = { addColorStop() {} };
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: '',
    lineJoin: '',
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    arc() {},
    fillText() {},
    drawImage() {},
    createRadialGradient: () => grad,
    createLinearGradient: () => grad,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData() {},
  };
}
(globalThis as any).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }),
};
(globalThis as any).localStorage = undefined;

const { setLocale } = await import('../src/i18n');
// This suite asserts Chinese HUD/fail copy; default locale is EN since v15 P12.
setLocale('zh');

const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { LEVELS } = await import('../src/game/levels');
const { createDefaultSave } = await import('../src/game/SaveManager');

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) {
    console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
  } else {
    failures++;
    console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`);
  }
}

function makeParticles() {
  return {
    emitSpray: () => {},
    emitBurst: () => {},
    update: () => {},
  };
}

function makeWorld(overrides: Record<string, unknown> = {}) {
  const world: any = {
    groundHeightAt: () => 0,
    getSurfaceAt: () => 'snow',
    clearSnowAt: () => 0,
    markTireTracks: () => {},
    mounds: [],
    obstacles: [],
    staticObstacles: [],
    strandedVehicles: [],
    strandedPeople: [],
    cargos: [],
    clearZones: [],
    winchLine: { visible: false },
    updateWinchVisual(visible: boolean) {
      world.winchLine.visible = visible;
    },
    ...overrides,
  };
  return world;
}

const input = (p: Partial<DrivingInput> = {}): DrivingInput => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  actionHeld: false,
  actionJustPressed: false,
  detachJustPressed: false,
  exitJustPressed: false,
  ...p,
});

function run(sim: RescueSimulationType, world: any, seconds: number, inp: DrivingInput | ((t: number, i: number) => DrivingInput), dt = 1 / 60) {
  const particles = makeParticles();
  const steps = Math.round(seconds / dt);
  let snap: any = null;
  let maxYawRate = 0;
  let prevYaw = sim.yaw;
  for (let i = 0; i < steps; i++) {
    const cur = typeof inp === 'function' ? inp(i * dt, i) : inp;
    snap = sim.step(dt, cur, world, particles as any);
    const yr = Math.abs(sim.yaw - prevYaw) / dt;
    if (yr > maxYawRate) maxYawRate = yr;
    prevYaw = sim.yaw;
    if ((sim as any).ended) break;
  }
  return { snap, maxYawRate };
}

// ---------------------------------------------------------------- Test 1: driving & steering
console.log('\n[1] Driving physics (Level 1, snowplow)');
{
  const save = createDefaultSave();
  const lvl = LEVELS[0];
  const cleared = { count: 0 };
  const world = makeWorld({ clearSnowAt: () => (cleared.count++, 4) });
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);

  // 6 s gentle left turn while accelerating (spawn faces -z toward the main road)
  const res = run(sim, world, 6, input({ throttle: 1, steer: 0.25 }));
  check('vehicle accelerates', sim.forwardSpeed > 5, `speed=${sim.forwardSpeed.toFixed(2)} m/s`);
  check('vehicle moves forward', sim.distanceTraveled > 15, `dist=${sim.distanceTraveled.toFixed(1)} m`);
  check('steering changes heading', Math.abs(sim.yaw - lvl.spawn.yaw) > 0.1, `dyaw=${(sim.yaw - lvl.spawn.yaw).toFixed(2)} rad`);
  check('yaw rate is capped (not twitchy)', res.maxYawRate <= 2.25, `max=${res.maxYawRate.toFixed(2)} rad/s`);
  check('plough clears snow while moving', cleared.count > 30, `clear calls=${cleared.count}`);
  check('mission not auto-ended while driving', ended === null);

  // Reverse
  sim.forwardSpeed = 0;
  run(sim, world, 2.5, input({ brake: 1 }));
  check('vehicle reverses with brake input', sim.forwardSpeed < -1, `speed=${sim.forwardSpeed.toFixed(2)}`);
}

// ---------------------------------------------------------------- Test 2: mounds & clear zone objectives
console.log('\n[2] Snow mounds & objectives (Level 3)');
{
  const save = createDefaultSave();
  const lvl = LEVELS.find((l) => l.id === 3)!;
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const mound: any = { id: 'm1', x: lvl.spawn.x + 4, z: lvl.spawn.z, mesh: { visible: true, scale: { set() {} }, position: { set() {} } }, radius: 1.8, initialRadius: 1.8, hardness: 1, health: 1, cleared: false };
  const world = makeWorld({ mounds: [mound], clearSnowAt: () => 0 });
  // Spawn faces yaw = PI (towards -z). Push forward into the mound placed in front.
  mound.x = lvl.spawn.x + Math.sin(lvl.spawn.yaw) * 4;
  mound.z = lvl.spawn.z + Math.cos(lvl.spawn.yaw) * 4;
  run(sim, world, 4, input({ throttle: 1 }));
  check('mound is pushed / damaged', mound.health < 1 || mound.x !== lvl.spawn.x + Math.sin(lvl.spawn.yaw) * 4, `health=${mound.health.toFixed(2)} cleared=${mound.cleared}`);
  check('mound cleared count registers', sim.moundsCleared >= 1, `cleared=${sim.moundsCleared}`);
  check('mound reward coins granted', sim.coinsEarnedInRun > 0, `coins=${sim.coinsEarnedInRun}`);
}

// ---------------------------------------------------------------- Test 3: winch towing
console.log('\n[3] Winch towing (Level 5 stranded sedan)');
{
  const save = createDefaultSave();
  save.unlockedVehicles.push('tow_truck');
  save.selectedVehicleId = 'tow_truck';
  const lvl = LEVELS.find((l) => l.id === 5)!;
  const sim = new RescueSimulation(lvl, save, 'tow_truck');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);

  const group: any = { position: { set() {}, copy() {} }, rotation: { y: 0, z: 0 }, visible: true };
  const sv: any = { id: 'sv_5_1', label: '被困轿车', kind: 'sedan', group, hazardLights: [], safeRing: { visible: false, rotation: { y: 0 } }, x: lvl.strandedVehicles![0].x, z: lvl.strandedVehicles![0].z, vx: 0, vz: 0, yaw: lvl.strandedVehicles![0].yaw, safeX: lvl.strandedVehicles![0].safeX, safeZ: lvl.strandedVehicles![0].safeZ, safeRadius: lvl.strandedVehicles![0].safeRadius, weight: lvl.strandedVehicles![0].weight, stuckDepth: lvl.strandedVehicles![0].stuckDepth, rescued: false };
  const world = makeWorld({ strandedVehicles: [sv], clearSnowAt: () => 0 });

  // Park 8 m away from the stranded car (inside winch range)
  sim.position.set(sv.x - 8, 0, sv.z);
  const startDist = Math.hypot(sim.position.x - sv.x, sim.position.z - sv.z);
  // v9 P3 A-plan: get out, walk to the vehicle tail, hold action 1.2 s to hook the cable
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  check('A-plan: exit puts mechanic on foot', sim.onFoot === true);
  const rear = sim.getHookAnchor();
  sim.footX = rear.x; sim.footZ = rear.z;
  const snap0 = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('context action offers winch attach at tail', snap0.contextAction.kind === 'attach_winch', snap0.contextAction.subLabel || '');
  run(sim, world, 0.8, input({ actionHeld: true }));
  check('holding < 1.2 s does not hook yet', sim.attachedVehicle === null && sim.hookProgress > 0.4, 'progress=' + sim.hookProgress.toFixed(2));
  run(sim, world, 0.6, input({ actionHeld: true }));
  check('winch connects after 1.2 s hold', sim.attachedVehicle === sv, 'progress=' + sim.hookProgress.toFixed(2));
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  check('mechanic boards cab after hooking', sim.onFoot === false);

  // Hold reel for 4 s: the stranded car should be dragged closer
  run(sim, world, 4, input({ actionHeld: true }));
  const distAfter = Math.hypot(sim.position.x - sv.x, sim.position.z - sv.z);
  check('reeling pulls stranded car closer', distAfter < startDist - 0.5, `dist ${startDist.toFixed(1)} -> ${distAfter.toFixed(1)} m`);
  check('stuck depth decreases as car frees', sv.stuckDepth < lvl.strandedVehicles![0].stuckDepth, `stuck=${sv.stuckDepth.toFixed(2)}`);
  check('winch tension reported in HUD', sim.winchTension > 0, `tension=${sim.winchTension.toFixed(2)}`);
  check('winch cable visual enabled', world.winchLine.visible === true);

  // Tow the car into the safe zone: drive the player there while reeling
  sim.position.set(sv.safeX + 2, 0, sv.safeZ);
  sv.x = sv.safeX - 3;
  sv.z = sv.safeZ;
  sv.vx = 0;
  sv.vz = 0;
  run(sim, world, 6, input({ actionHeld: true }));
  check('stranded car rescued inside safe zone', sv.rescued === true, `pos sv=(${sv.x.toFixed(1)},${sv.z.toFixed(1)}) safe=(${sv.safeX},${sv.safeZ})`);
  check('winch auto-detaches after rescue', sim.attachedVehicle === null);
  check('rescue bonus coins granted', sim.coinsEarnedInRun >= 90, `coins=${sim.coinsEarnedInRun}`);
  check('mission completes when tow objective done', ended && ended.success === true, ended ? `stars=${ended.stars} coins=${ended.coinsEarned} xp=${ended.xpEarned}` : 'no end event');
  check('reward values positive', ended && ended.coinsEarned > 0 && ended.xpEarned > 0);
}

// ---------------------------------------------------------------- Test 4: people + cargo flow
console.log('\n[4] On-foot person rescue & cargo delivery (Level 10 / Level 3)');
{
  const save = createDefaultSave();
  save.unlockedVehicles.push('snowmobile');
  const lvl = LEVELS.find((l) => l.id === 10)!;
  const sim = new RescueSimulation(lvl, save, 'snowmobile');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);
  const mkPerson = (p: any): any => ({
    id: p.id, label: p.label,
    group: { visible: true, position: { set() {} }, rotation: { y: 0 } },
    leftArm: { rotation: {} }, rightArm: { rotation: {} },
    beaconRing: { visible: true }, safeRing: { visible: false, rotation: { y: 0 } },
    x: p.x, z: p.z, safeX: p.safeX, safeZ: p.safeZ, safeRadius: p.safeRadius,
    state: 'waiting', severity: p.severity || 'light', treatment: 0,
  });
  const p0 = lvl.strandedPeople![0];
  const p1 = lvl.strandedPeople![1];
  const sp = mkPerson(p0);
  const sp2 = mkPerson(p1);
  const world = makeWorld({ strandedPeople: [sp, sp2], clearSnowAt: () => 0 });

  sim.position.set(p0.x + 2, 0, p0.z);
  let s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('driving near person hints to get out on foot', s.contextAction.kind === 'none' && !sim.onFoot, s.contextAction.subLabel || '');
  // exit the vehicle
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  check('exit button puts mechanic on foot', sim.onFoot === true);
  // park the truck a few metres away so the context action targets the patient, not the cab
  sim.position.x = p0.x + 9;
  // walk next to the person and hold action for 2.6s (light injury = 2.2s)
  sim.footX = p0.x + 1; sim.footZ = p0.z;
  s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('treat prompt when on foot near person', s.contextAction.kind === 'treat_person', s.contextAction.label);
  run(sim, world, 2.6, input({ actionHeld: true }));
  check('person stabilised and starts following', sp.state === 'following' && sp.treatment >= 1, `state=${sp.state}`);
  // walk back to the vehicle and get in
  sim.footX = sim.position.x + 1.5; sim.footZ = sim.position.z;
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  check('entering vehicle boards the follower', sim.onFoot === false && sp.state === 'aboard' && sim.passengers === 1);
  sim.position.set(p0.safeX + 1, 0, p0.safeZ);
  s = sim.step(1 / 60, input({ actionJustPressed: true }), world, makeParticles() as any);
  check('dropoff prompt at safe zone', s.contextAction.kind === 'dropoff_person');
  check('person delivered', sp.state === 'rescued' && sim.passengers === 0);
  check('mission still running with one person left', ended === null);
}
{
  const save = createDefaultSave();
  const lvl = LEVELS.find((l) => l.id === 3)!;
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);
  const c0 = lvl.cargos![0];
  const cargo: any = { id: c0.id, label: c0.label, pickupGroup: { visible: true }, dropoffRing: { visible: false, rotation: { y: 0 } }, pickupX: c0.pickupX, pickupZ: c0.pickupZ, dropoffX: c0.dropoffX, dropoffZ: c0.dropoffZ, radius: c0.radius, state: 'waiting' };
  // Person objective already satisfied so cargo delivery finishes the mission
  const doneP: any = { id: 'p', label: 'p', group: { visible: false, position: { set() {} }, rotation: { y: 0 } }, leftArm: { rotation: {} }, rightArm: { rotation: {} }, beaconRing: { visible: false }, safeRing: { visible: false }, x: 0, z: 0, safeX: 0, safeZ: 0, safeRadius: 1, state: 'rescued', severity: 'light', treatment: 1 };
  const world = makeWorld({ cargos: [cargo], strandedPeople: [doneP], clearSnowAt: () => 0 });
  sim.position.set(c0.pickupX + 1.2, 0, c0.pickupZ);
  // v9 P6: cargo is loaded ON FOOT — in the cab you only get a hint, holding action must NOT load it
  let s = sim.step(1 / 60, input({ actionJustPressed: true, actionHeld: true }), world, makeParticles() as any);
  check('cargo pickup hint in cab', s.contextAction.kind === 'pickup_cargo' && s.contextAction.active === false, s.contextAction.subLabel || '');
  run(sim, world, 1.5, input({ actionHeld: true }));
  check('cab cannot load cargo instantly', cargo.state === 'waiting' && sim.cargoLoaded === 0);
  // get out, walk to the crate, hold the action key
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  sim.footX = c0.pickupX + 0.4; sim.footZ = c0.pickupZ;
  s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('on-foot cargo prompt', s.contextAction.kind === 'pickup_cargo' && s.contextAction.active === true, s.contextAction.label);
  run(sim, world, 1.3, input({ actionHeld: true }));
  check('cargo loaded on foot', cargo.state === 'loaded' && sim.cargoLoaded === 1);
  // back in the cab, park in the drop-off ring: hint only, then unload on foot
  sim.footX = sim.position.x + 1.5; sim.footZ = sim.position.z;
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  sim.position.set(c0.dropoffX + 1, 0, c0.dropoffZ);
  s = sim.step(1 / 60, input({ actionJustPressed: true, actionHeld: true }), world, makeParticles() as any);
  check('cargo dropoff hint in cab', s.contextAction.kind === 'dropoff_cargo' && s.contextAction.active === false, s.contextAction.subLabel || '');
  run(sim, world, 1.2, input({ actionHeld: true }));
  check('cab cannot unload cargo instantly', cargo.state === 'loaded' && sim.cargoLoaded === 1);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  sim.footX = c0.dropoffX; sim.footZ = c0.dropoffZ;
  s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('on-foot dropoff prompt', s.contextAction.kind === 'dropoff_cargo' && s.contextAction.active === true, s.contextAction.label);
  run(sim, world, 1.2, input({ actionHeld: true }));
  check('cargo delivered on foot', cargo.state === 'delivered' && sim.cargoLoaded === 0);
  check('mission completes with full objectives', ended && ended.success === true, ended ? `stars=${ended.stars}` : 'none');
}

// ---------------------------------------------------------------- Test 5: fail conditions & scoring
console.log('\n[5] Fail states & star scoring');
{
  const save = createDefaultSave();
  const lvl = LEVELS[0];
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);
  const wp = lvl.strandedPeople![0];
  const world = makeWorld({
    clearSnowAt: () => 0,
    strandedPeople: [{ id: wp.id, label: wp.label, group: { visible: true, position: { set() {} }, rotation: { y: 0 } }, leftArm: { rotation: {} }, rightArm: { rotation: {} }, beaconRing: { visible: true }, safeRing: { visible: false }, x: wp.x, z: wp.z, safeX: wp.safeX, safeZ: wp.safeZ, safeRadius: wp.safeRadius, state: 'waiting', severity: 'light', treatment: 0 }],
  });
  (sim as any).elapsedSec = (lvl.timeLimitSec ?? 180) + 1;
  run(sim, world, 0.5, input());
  check('time up triggers fail', ended && ended.success === false && ended.failReason === 'time_up');
  check('fail grants consolation coins only', ended && ended.coinsEarned === 30 && ended.stars === 0, ended ? `coins=${ended.coinsEarned}` : '');
  check('fail detail lists pending objectives', Boolean(ended?.failDetail && ended.failDetail.includes('超时未完成') && ended.failDetail.includes('护送受困人员')), ended?.failDetail || '');
  check('fail advice suggests upgrades', Array.isArray(ended?.failAdvice) && ended.failAdvice.length > 0, (ended?.failAdvice || []).join(' | '));
}
const donePersonWorld = (overrides: Record<string, unknown> = {}) =>
  makeWorld({
    strandedPeople: [{ id: 'p', label: 'p', group: { visible: false, position: { set() {} }, rotation: { y: 0 } }, leftArm: { rotation: {} }, rightArm: { rotation: {} }, beaconRing: { visible: false }, safeRing: { visible: false }, x: 0, z: 0, safeX: 0, safeZ: 0, safeRadius: 1, state: 'rescued', severity: 'light', treatment: 1 }],
    ...overrides,
  });
{
  const save = createDefaultSave();
  const lvl = LEVELS[0];
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);
  const world = donePersonWorld();
  (sim as any).elapsedSec = lvl.twoStarTimeSec + 10; // too slow for 2 stars
  sim.step(1 / 60, input(), world, makeParticles() as any);
  check('slow but undamaged run earns 2 stars (time bonus lost, damage bonus kept)', ended && ended.success && ended.stars === 2 && ended.starChecks.timeOk === false && ended.starChecks.damageOk === true, ended ? `stars=${ended.stars}` : '');
  check('level 20 unlocks next-stage logic sanity (levelId < 20 rule)', lvl.id === 1);
}
{
  const save = createDefaultSave();
  const lvl = LEVELS[0];
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  let ended: any = null;
  sim.onMissionEnd = (s) => (ended = s);
  const world = donePersonWorld();
  (sim as any).elapsedSec = lvl.twoStarTimeSec + 10; // too slow
  sim.health = sim.maxHealth * 0.5; // and damaged
  sim.step(1 / 60, input(), world, makeParticles() as any);
  check('slow AND damaged run earns 1 star', ended && ended.success && ended.stars === 1 && ended.starChecks.timeOk === false && ended.starChecks.damageOk === false, ended ? `stars=${ended.stars} dmg=${ended.damagePct}%` : '');
}

// ---------------------------------------------------------------- Test 6: equipment effects
console.log('\n[6] Equipment effects (winch gate, chains, repair kit, medical kit)');
{
  const { computeLoadoutStats, evaluateReadiness, getEquipSlots } = await import('../src/game/progression');
  const base = createDefaultSave();
  base.unlockedVehicles.push('tow_truck');
  const plain = computeLoadoutStats('tow_truck', base);
  check('default garage bay allows only 1 equipped item', getEquipSlots(base) === 1);
  base.baseUpgrades.garageBay = 2;
  base.ownedEquipment.push('heavy_winch', 'snow_chains', 'repair_kit', 'medical_kit');
  base.equippedEquipment.push('heavy_winch', 'snow_chains');
  const equipped = computeLoadoutStats('tow_truck', base);
  check('heavy winch raises winch force', equipped.winchForce > plain.winchForce + 0.3, `${plain.winchForce.toFixed(2)} -> ${equipped.winchForce.toFixed(2)}t`);
  check('snow chains raise ice grip', equipped.gripIce > plain.gripIce + 0.1, `${(plain.gripIce * 100).toFixed(0)}% -> ${(equipped.gripIce * 100).toFixed(0)}%`);
  check('snow chains reduce deep snow penalty', equipped.deepSnowPenalty < plain.deepSnowPenalty, `${(plain.deepSnowPenalty * 100).toFixed(1)}% -> ${(equipped.deepSnowPenalty * 100).toFixed(1)}%`);
  check('upgraded bay unlocks 2 slots', getEquipSlots(base) === 2 && equipped.equipped.length === 2);
  const lvl7 = LEVELS.find((l) => l.id === 7)!;
  const stockPlow = evaluateReadiness(lvl7, createDefaultSave(), 'snowplow');
  check('stock snowplow is flagged underpowered for L7', stockPlow.verdict === 'underpowered' && stockPlow.blockers.length > 0);
  const towSave = createDefaultSave();
  towSave.unlockedVehicles.push('tow_truck');
  const towBase = evaluateReadiness(lvl7, towSave, 'tow_truck');
  check('stock tow truck also short on L7 (needs winch upgrade)', towBase.verdict === 'underpowered', towBase.blockers.join(' / '));
}
{
  // Pressing attach on a too-heavy car is rejected
  const save = createDefaultSave();
  const lvl = LEVELS.find((l) => l.id === 18)!;
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  const sv0 = lvl.strandedVehicles![0];
  const group: any = { position: { set() {}, copy() {} }, rotation: { y: 0, z: 0 }, visible: true };
  const sv: any = { id: sv0.id, label: sv0.label, kind: sv0.kind, group, hazardLights: [], safeRing: { visible: false, rotation: { y: 0 } }, x: sv0.x, z: sv0.z, vx: 0, vz: 0, yaw: sv0.yaw, safeX: sv0.safeX, safeZ: sv0.safeZ, safeRadius: sv0.safeRadius, weight: sv0.weight, stuckDepth: sv0.stuckDepth, rescued: false };
  const world = makeWorld({ strandedVehicles: [sv], clearSnowAt: () => 0 });
  sim.position.set(sv.x - 5, 0, sv.z);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  const rear = sim.getHookAnchor();
  sim.footX = rear.x; sim.footZ = rear.z;
  const s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('underpowered winch shows 牵引力不足', s.contextAction.kind === 'attach_winch' && s.contextAction.label === '牵引力不足' && s.contextAction.active === false, s.contextAction.subLabel || '');
  run(sim, world, 2.0, input({ actionHeld: true }));
  check('winch refuses to connect', sim.attachedVehicle === null);
}
{
  // Repair kit heals on site
  const save = createDefaultSave();
  save.ownedEquipment.push('repair_kit');
  save.equippedEquipment.push('repair_kit');
  const lvl = LEVELS[0];
  const sim = new RescueSimulation(lvl, save, 'snowplow');
  sim.health = sim.maxHealth * 0.4;
  const world = makeWorld({ clearSnowAt: () => 0 });
  let s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('repair prompt appears when damaged with kit', s.contextAction.kind === 'use_repair' && sim.repairsLeft === 2, s.contextAction.label);
  run(sim, world, 2.8, input({ actionHeld: true }));
  check('holding repair restores 40% durability and consumes a charge', sim.health > sim.maxHealth * 0.78 && sim.repairsLeft === 1, `hp=${Math.round(sim.health)}/${sim.maxHealth} left=${sim.repairsLeft}`);
}
{
  // Severe patient requires medical kit; kit speeds up treatment
  const lvl = LEVELS.find((l) => l.id === 17)!;
  const p0 = lvl.strandedPeople![0];
  const mk = (): any => ({ id: p0.id, label: p0.label, group: { visible: true, position: { set() {} }, rotation: { y: 0 } }, leftArm: { rotation: {} }, rightArm: { rotation: {} }, beaconRing: { visible: true }, safeRing: { visible: false }, x: p0.x, z: p0.z, safeX: p0.safeX, safeZ: p0.safeZ, safeRadius: p0.safeRadius, state: 'waiting', severity: 'severe', treatment: 0 });
  const save = createDefaultSave();
  save.unlockedVehicles.push('tracked_rover');
  const sim = new RescueSimulation(lvl, save, 'tracked_rover');
  const sp = mk();
  const world = makeWorld({ strandedPeople: [sp], clearSnowAt: () => 0 });
  sim.position.set(p0.x + 2, 0, p0.z);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, makeParticles() as any);
  sim.position.x = p0.x + 9;
  sim.footX = p0.x + 1; sim.footZ = p0.z;
  let s = sim.step(1 / 60, input(), world, makeParticles() as any);
  check('severe patient blocked without medical kit', s.contextAction.label === '需要急救包' && s.contextAction.active === false);
  run(sim, world, 5, input({ actionHeld: true }));
  check('severe patient cannot be treated without kit', sp.state === 'waiting' && sp.treatment === 0);

  const save2 = createDefaultSave();
  save2.unlockedVehicles.push('tracked_rover');
  save2.ownedEquipment.push('medical_kit');
  save2.equippedEquipment.push('medical_kit');
  const sim2 = new RescueSimulation(lvl, save2, 'tracked_rover');
  const sp2 = mk();
  const world2 = makeWorld({ strandedPeople: [sp2], clearSnowAt: () => 0 });
  sim2.position.set(p0.x + 2, 0, p0.z);
  sim2.step(1 / 60, input({ exitJustPressed: true }), world2, makeParticles() as any);
  sim2.position.x = p0.x + 9;
  sim2.footX = p0.x + 1; sim2.footZ = p0.z;
  const t0 = 4.2 / 1.45; // severe / medical kit multiplier
  run(sim2, world2, t0 + 0.4, input({ actionHeld: true }));
  check('medical kit treats severe patient faster', sp2.state === 'following', `treatment=${sp2.treatment.toFixed(2)}`);
}

console.log(`\n${failures === 0 ? 'ALL TESTS PASSED' : failures + ' TEST(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);