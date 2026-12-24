/**
 * v9 P3 animation-state contract test (headless, no WebGL).
 * Run: npx tsx tests/anim-state.ts
 * Verifies: state→clip mapping, RescueAnimator runtime (play/seek/speed-sync/visibility),
 * and that RescueSimulation's REAL gameplay state drives the character every step:
 * exit → alight → idle → walk → treat → carry (stretcher) → auto-load, and A-plan winch hooking.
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

const THREE = await import('three');
const { RescueSimulation } = await import('../src/game/RescueSimulation');
const { LEVELS } = await import('../src/game/levels');
const { createDefaultSave } = await import('../src/game/SaveManager');
const { pickWorkerClip, pickStrandedClip, REQUIRED_CLIPS, RescueAnimator } = await import('../src/game/RescueAnimator');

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

// ---------------------------------------------------------------- 1. pure mapping table
console.log('\n[1] pickWorkerClip / pickStrandedClip mapping');
{
  check('driving hides the rig', pickWorkerClip('driving') === null);
  check('exited → Idle', pickWorkerClip('exited') === 'Idle');
  check('walking slow → Walk', pickWorkerClip('walking', { speed: 2.0 }) === 'Walk');
  check('walking fast (≥3.2 m/s) → Run', pickWorkerClip('walking', { speed: 3.5 }) === 'Run');
  check('interacting attach → AttachHook', pickWorkerClip('interacting', { sub: 'attach' }) === 'AttachHook');
  check('interacting repair → Repair', pickWorkerClip('interacting', { sub: 'repair' }) === 'Repair');
  check('interacting crouch/default → Crouch', pickWorkerClip('interacting', { sub: 'crouch' }) === 'Crouch' && pickWorkerClip('interacting', { sub: 'none' }) === 'Crouch');
  check('treating → Treat', pickWorkerClip('treating') === 'Treat');
  check('carrying → CarryWalk', pickWorkerClip('carrying') === 'CarryWalk');
  check('boarding → Board', pickWorkerClip('boarding') === 'Board');
  check('alighting → Alight', pickWorkerClip('alighting') === 'Alight');
  check('worker clips: 10/13 mapped to mechanic states (Wave/Shiver/SitGround belong to stranded)', (() => {
    const s = new Set<string>();
    for (const st of ['exited', 'walking', 'treating', 'carrying', 'boarding', 'alighting'] as const) { const c = pickWorkerClip(st, { speed: 1 }); if (c) s.add(c); }
    for (const sub of ['attach', 'repair', 'crouch'] as const) { const c = pickWorkerClip('interacting', { sub }); if (c) s.add(c); }
    s.add(pickWorkerClip('walking', { speed: 4 })!);
    return s.size === 10;
  })());
  check('stranded mild waiting → Wave / Shiver (cold phase)', pickStrandedClip('waiting_mild') === 'Wave' && pickStrandedClip('waiting_mild', { shiver: true }) === 'Shiver');
  check('stranded severe waiting → SitGround (collapsed)', pickStrandedClip('waiting_severe') === 'SitGround');
  check('stranded following → Walk', pickStrandedClip('following') === 'Walk');
  check('stranded carried → Idle (lies on stretcher)', pickStrandedClip('carried') === 'Idle');
  check('stranded rescued → hidden', pickStrandedClip('rescued') === null);
  check('REQUIRED_CLIPS lists 13', REQUIRED_CLIPS.length === 13);
}

// ---------------------------------------------------------------- 2. RescueAnimator runtime (synthetic clips)
console.log('\n[2] RescueAnimator runtime');
{
  const root = new THREE.Object3D();
  const mkClip = (name: string, dur: number) => new THREE.AnimationClip(name, dur, [
    new THREE.NumberKeyframeTrack('.position[x]', [0, dur], [0, 1]),
  ]);
  const clips = REQUIRED_CLIPS.map((n) => mkClip(n, n === 'Walk' ? 1.0 : 2.0));
  const anim = new RescueAnimator(root, clips);
  check('all 13 clips registered', anim.available.length === 13);
  anim.play(null);
  check('play(null) hides rig (driving)', root.visible === false && anim.current === null);
  anim.play('Walk', 0.1);
  check('play(Walk) shows rig and crossfades', root.visible === true && anim.current === 'Walk');
  anim.update(0.3);
  check('mixer advances the clip', (anim as any).mixer.time > 0.29);
  anim.syncLocomotion(1.0);
  const tsSlow = (anim as any).currentAction.getEffectiveTimeScale();
  anim.syncLocomotion(3.0);
  const tsFast = (anim as any).currentAction.getEffectiveTimeScale();
  check('syncLocomotion scales playback with real ground speed', tsFast > tsSlow * 1.8, `slow=${tsSlow.toFixed(2)} fast=${tsFast.toFixed(2)}`);
  anim.play('AttachHook', 0.05);
  anim.seekProgress(0.5);
  const tHalf = (anim as any).currentAction.time;
  check('seekProgress scrubs one-shot AttachHook to hold progress', Math.abs(tHalf - 1.0) < 0.05, `t=${tHalf.toFixed(2)}s`);
  anim.play('Idle', 0.05);
  const tBefore = (anim as any).currentAction.time;
  anim.seekProgress(0.8);
  check('seekProgress ignores looping clips', Math.abs((anim as any).currentAction.time - tBefore) < 1e-6);
}

// ---------------------------------------------------------------- 3. Real sim state: light rescue flow (L10 snowmobile)
console.log('\n[3] Real characterState — light rescue flow (L10)');
{
  const save = createDefaultSave();
  save.unlockedVehicles.push('snowmobile');
  const lvl = LEVELS.find((l) => l.id === 10)!;
  const sim: any = new RescueSimulation(lvl, save, 'snowmobile');
  const mk = (p: any): any => ({
    id: p.id, label: p.label,
    group: { visible: true, position: { set() {} }, rotation: { set() {}, x: 0, y: 0, z: 0 } },
    leftArm: { rotation: {} }, rightArm: { rotation: {} },
    beaconRing: { visible: true }, safeRing: { visible: false, rotation: { y: 0 } },
    x: p.x, z: p.z, safeX: p.safeX, safeZ: p.safeZ, safeRadius: p.safeRadius,
    state: 'waiting', severity: p.severity || 'light', treatment: 0,
  });
  const p0 = lvl.strandedPeople![0];
  const sp = mk(p0);
  const world = makeWorld({ strandedPeople: [sp], clearSnowAt: () => 0 });
  let s = sim.step(1 / 60, input(), world, particles);
  check('in cab → driving (rig hidden)', sim.characterState === 'driving' && pickWorkerClip(sim.characterState) === null);

  sim.position.set(p0.x + 10, 0, p0.z);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  check('exit starts Alight one-shot', sim.onFoot && sim.characterState === 'alighting' && pickWorkerClip(sim.characterState) === 'Alight');
  run(sim, world, 0.7, input());
  check('after alight timer → exited / Idle', sim.characterState === 'exited' && pickWorkerClip(sim.characterState) === 'Idle');

  // walk (real movement, not teleport): throttle moves the mechanic (stand clear of the vehicle first)
  sim.footX = p0.x + 6; sim.footZ = p0.z;
  const x0 = sim.footX, z0 = sim.footZ;
  sim.footYaw = Math.atan2(p0.x - x0, p0.z - z0);
  run(sim, world, 0.5, input({ throttle: 1 }));
  s = sim.step(1 / 60, input({ throttle: 1 }), world, particles);
  const walked = Math.hypot(sim.footX - x0, sim.footZ - z0);
  check('walking → Walk clip with speed-synced playback', walked > 0.5 && sim.characterState === 'walking' && pickWorkerClip(sim.characterState, { speed: Math.abs(sim.footSpeed) }) === 'Walk', `moved=${walked.toFixed(2)}m speed=${Math.abs(sim.footSpeed).toFixed(2)}`);

  sim.footX = p0.x + 1; sim.footZ = p0.z;
  s = sim.step(1 / 60, input(), world, particles);
  check('near patient prompt', s.contextAction.kind === 'treat_person', s.contextAction.label);
  sim.step(1 / 60, input({ actionHeld: true }), world, particles);
  check('holding treat → treating / Treat clip', sim.characterState === 'treating' && pickWorkerClip(sim.characterState) === 'Treat');
  run(sim, world, 2.4, input({ actionHeld: true }));
  check('light patient follows on foot (not carried)', sp.state === 'following' && !sp.carried && sim.carriedPersonId === null);

  sim.footX = sim.position.x + 1.5; sim.footZ = sim.position.z;
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  check('board cab → state returns to driving (rig hidden)', !sim.onFoot && sp.state === 'aboard' && sim.characterState === 'driving');
}

// ---------------------------------------------------------------- 4. Real sim state: severe casualty → stretcher carry → auto-load (L17 rover + medical kit)
console.log('\n[4] Severe casualty: Treat → CarryWalk → tail auto-load (L17)');
{
  const save = createDefaultSave();
  save.unlockedVehicles.push('tracked_rover');
  save.ownedEquipment.push('medical_kit');
  save.equippedEquipment.push('medical_kit');
  const lvl = LEVELS.find((l) => l.id === 17)!;
  const p0 = lvl.strandedPeople![0];
  const sp: any = {
    id: p0.id, label: p0.label,
    group: { visible: true, position: { set() {} }, rotation: { set() {}, x: 0, y: 0, z: 0 } },
    leftArm: null, rightArm: null,
    beaconRing: { visible: true }, safeRing: { visible: false, rotation: { y: 0 } },
    x: p0.x, z: p0.z, safeX: p0.safeX, safeZ: p0.safeZ, safeRadius: p0.safeRadius,
    state: 'waiting', severity: 'severe', treatment: 0,
  };
  const sim: any = new RescueSimulation(lvl, save, 'tracked_rover');
  const world = makeWorld({ strandedPeople: [sp], clearSnowAt: () => 0 });
  sim.position.set(p0.x - 6, 0, p0.z);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  run(sim, world, 0.7, input());
  sim.footX = p0.x + 1; sim.footZ = p0.z;
  const tTreat = 4.2 / 1.45;
  for (let i = 0; i < Math.round((tTreat + 0.4) * 60) && sp.state === 'waiting'; i++) {
    sim.step(1 / 60, input({ actionHeld: true }), world, particles);
  }
  check('severe casualty stabilised then put on stretcher', sp.state === 'following' && sp.carried === true && sim.carriedPersonId === sp.id, `treatment=${sp.treatment.toFixed(2)}`);
  sim.step(1 / 60, input(), world, particles);
  check('state is carrying → CarryWalk clip', sim.characterState === 'carrying' && pickWorkerClip(sim.characterState) === 'CarryWalk');
  const carrierX = sim.footX - Math.sin(sim.footYaw) * 0.95;
  const carrierZ = sim.footZ - Math.cos(sim.footYaw) * 0.95;
  check('stretcher casualty tracks behind mechanic (real position sync)', Math.hypot(sp.x - carrierX, sp.z - carrierZ) < 0.05, `sp=(${sp.x.toFixed(2)},${sp.z.toFixed(2)})`);
  // carry back to the vehicle tail: auto-loads the stretcher
  const rear = sim.getHookAnchor();
  sim.footX = rear.x; sim.footZ = rear.z;
  sim.step(1 / 60, input(), world, particles);
  check('at vehicle tail the casualty is auto-loaded', sp.state === 'aboard' && sp.carried === false && sim.passengers === 1 && sim.carriedPersonId === null, `passengers=${sim.passengers}`);
  check('after loading state is exited (no longer carrying)', sim.characterState === 'exited');
}

// ---------------------------------------------------------------- 5. A-plan on-foot winch hooking (L5 tow_truck)
console.log('\n[5] A-plan winch hooking driven by characterState (L5 tow_truck)');
{
  const save = createDefaultSave();
  save.unlockedVehicles.push('tow_truck');
  save.selectedVehicleId = 'tow_truck';
  const lvl = LEVELS.find((l) => l.id === 5)!;
  const sim: any = new RescueSimulation(lvl, save, 'tow_truck');
  const v0 = lvl.strandedVehicles![0];
  const sv: any = {
    id: v0.id, label: v0.label, kind: v0.kind,
    group: { position: { set() {}, copy() {} }, rotation: { y: 0, z: 0 }, visible: true },
    hazardLights: [], safeRing: { visible: false, rotation: { y: 0 } },
    x: v0.x, z: v0.z, vx: 0, vz: 0, yaw: v0.yaw, safeX: v0.safeX, safeZ: v0.safeZ, safeRadius: v0.safeRadius,
    weight: v0.weight, stuckDepth: v0.stuckDepth, rescued: false,
  };
  const world = makeWorld({ strandedVehicles: [sv], clearSnowAt: () => 0 });
  sim.position.set(sv.x - 8, 0, sv.z);
  sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
  run(sim, world, 0.7, input());
  const rear = sim.getHookAnchor();
  sim.footX = rear.x; sim.footZ = rear.z;
  let s = sim.step(1 / 60, input(), world, particles);
  check('tail context action = attach_winch (1.2 s hold)', s.contextAction.kind === 'attach_winch' && s.contextAction.active === true, s.contextAction.subLabel);
  run(sim, world, 0.6, input({ actionHeld: true }));
  check('half-way hold → interacting/AttachHook with progress ≈50%', sim.characterState === 'interacting' && sim.interactSub === 'attach' && pickWorkerClip(sim.characterState, { sub: sim.interactSub }) === 'AttachHook' && sim.hookProgress > 0.45 && sim.hookProgress < 0.6, `progress=${(sim.hookProgress * 100).toFixed(0)}%`);
  check('not attached before 1.2 s', sim.attachedVehicle === null);
  run(sim, world, 0.3, input());
  const decayed = sim.hookProgress;
  check('releasing action decays hook progress', decayed < 0.6, `progress=${(decayed * 100).toFixed(0)}%`);
  sim.footX = rear.x; sim.footZ = rear.z;
  run(sim, world, 1.35, input({ actionHeld: true }));
  check('holding 1.2 s connects winch to the stranded car', sim.attachedVehicle === sv);
  check('after hook completes, state returns to exited (Idle)', sim.characterState === 'exited' && sim.hookProgress === 0);
  // detach also requires the 1.2 s hold on foot
  sim.footX = rear.x; sim.footZ = rear.z;
  s = sim.step(1 / 60, input(), world, particles);
  check('tail context action = detach_winch while attached', s.contextAction.kind === 'detach_winch', s.contextAction.label);
  run(sim, world, 1.35, input({ actionHeld: true }));
  check('holding 1.2 s detaches the cable', sim.attachedVehicle === null);
}

// ---------------------------------------------------------------- 6. v9 P4: physics → animation drivers (slip, bog, reel speed, slack)
console.log('\n[6] P4 physics drivers — wheelSlip / bogDepth / winchReelSpeed / winchSlack (real sim)');
{
  const save = createDefaultSave();
  save.unlockedVehicles.push('tow_truck');
  save.selectedVehicleId = 'tow_truck';
  const lvl = LEVELS.find((l) => l.id === 5)!;

  // 6a. deep snow → tyres lose traction, truck bogs; asphalt → both drain away
  {
    const sim: any = new RescueSimulation(lvl, save, 'tow_truck');
    const deepWorld = makeWorld({ getSurfaceAt: () => 'deep_snow' });
    let maxSlip = 0, maxBog = 0;
    for (let i = 0; i < 180; i++) {
      sim.step(1 / 60, input({ throttle: 1 }), deepWorld, particles);
      maxSlip = Math.max(maxSlip, sim.wheelSlip);
      maxBog = Math.max(maxBog, sim.bogDepth);
    }
    check('deep snow + throttle → real wheelSlip rises (>0.25)', maxSlip > 0.25, `maxSlip=${maxSlip.toFixed(2)}`);
    check('deep snow → truck bogs down (bogDepth > 0.1)', maxBog > 0.1, `maxBog=${maxBog.toFixed(2)}`);
    const hardWorld = makeWorld({ getSurfaceAt: () => 'asphalt' });
    for (let i = 0; i < 180; i++) sim.step(1 / 60, input({ throttle: 1 }), hardWorld, particles);
    check('asphalt drains bog + slip back to ~0', sim.bogDepth < 0.05 && sim.wheelSlip < 0.15, `slip=${sim.wheelSlip.toFixed(2)} bog=${sim.bogDepth.toFixed(2)}`);
    // packed snow at steady cruise → no phantom slip
    const sim2: any = new RescueSimulation(lvl, save, 'tow_truck');
    const snowWorld = makeWorld({ getSurfaceAt: () => 'snow' });
    for (let i = 0; i < 180; i++) sim2.step(1 / 60, input({ throttle: 1 }), snowWorld, particles);
    check('packed snow cruise → no phantom wheel slip', sim2.wheelSlip < 0.08 && sim2.bogDepth < 0.01, `slip=${sim2.wheelSlip.toFixed(3)} bog=${sim2.bogDepth.toFixed(3)}`);
  }

  // 6b. A-plan attach → board → hold to reel: drum speed + cable slack come from real winch state
  {
    const sim: any = new RescueSimulation(lvl, save, 'tow_truck');
    const v0 = lvl.strandedVehicles![0];
    const sv: any = {
      id: v0.id, label: v0.label, kind: v0.kind,
      group: { position: { set() {}, copy() {} }, rotation: { y: 0, z: 0 }, visible: true },
      hazardLights: [], safeRing: { visible: false, rotation: { y: 0 } },
      x: v0.x, z: v0.z, vx: 0, vz: 0, yaw: v0.yaw, safeX: v0.safeX, safeZ: v0.safeZ, safeRadius: v0.safeRadius,
      weight: v0.weight, stuckDepth: v0.stuckDepth, rescued: false,
    };
    const world = makeWorld({ strandedVehicles: [sv], clearSnowAt: () => 0 });
    sim.position.set(sv.x - 8, 0, sv.z);
    sim.step(1 / 60, input({ exitJustPressed: true }), world, particles);
    run(sim, world, 0.7, input());
    const rear = sim.getHookAnchor();
    sim.footX = rear.x; sim.footZ = rear.z;
    run(sim, world, 1.35, input({ actionHeld: true }));
    check('winch attached on foot (setup)', sim.attachedVehicle === sv);
    check('idle attached cable: reel speed 0, cable has slack', sim.winchReelSpeed === 0 && sim.winchSlack >= 0);
    const slack0 = sim.winchSlack;
    sim.step(1 / 60, input({ exitJustPressed: true }), world, particles); // board the truck again
    let reelingSeen = 0, tensionSeen = 0;
    for (let i = 0; i < 60; i++) {
      sim.step(1 / 60, input({ actionHeld: true }), world, particles);
      reelingSeen = Math.max(reelingSeen, sim.winchReelSpeed);
      tensionSeen = Math.max(tensionSeen, sim.winchTension);
      if (sv.pullTension !== undefined) sv.pullTension = sim.winchTension;
    }
    check('holding action reels with real line speed (winchReelSpeed ≈ 1.1 + 0.55·winchForce)', Math.abs(reelingSeen - (1.1 + 0.55 * sim.stats.winchForce)) < 0.05 && reelingSeen > 1, `reelSpeed=${reelingSeen.toFixed(2)} m/s`);
    check('reeling develops real line tension and loads the towed car', tensionSeen > 0.05 && (sv.pullTension ?? 0) > 0.05, `tension=${tensionSeen.toFixed(2)} sv.pullTension=${(sv.pullTension ?? 0).toFixed(2)}`);
    check('towed car steers toward the pull (steerTow set from real yaw diff)', typeof sv.steerTow === 'number' && Math.abs(sv.steerTow) <= 0.5, `steerTow=${sv.steerTow}`);
    check('slack tracks real rest-length lag (grows while the stuck car trails the drum, clamped 0..1)', sim.winchSlack >= slack0 - 0.001 && sim.winchSlack <= 1 && sim.winchSlack > 0.05, `slack ${slack0.toFixed(2)} → ${sim.winchSlack.toFixed(2)}`);
    run(sim, world, 0.3, input());
    check('releasing action stops the drum (winchReelSpeed = 0)', sim.winchReelSpeed === 0);
    sim.detachWinch();
    check('detach clears reel speed, slack and towed load', sim.winchReelSpeed === 0 && sim.winchSlack === 0 && sv.pullTension === 0);
  }
}

// ---------------------------------------------------------------- 7. v9 P4: real world visuals — towed vehicle wheels/chassis/drift + cable
console.log('\n[7] P4 world visuals — towed wheels roll, chassis load/sink, drift shrinks, cable sag/whip');
{
  const { RescueWorld } = await import('../src/game/RescueWorld');
  const world: any = new RescueWorld(true);
  const lvl5 = LEVELS.find((l) => l.id === 5)!;
  world.loadMission(lvl5);
  const sv = world.strandedVehicles[0];
  check('stranded vehicle rig exposes body + 4 wheel pivots + 3 drift snowbanks', !!sv.body && sv.wheels?.length === 4 && sv.snowBanks?.length === 3, `wheels=${sv.wheels?.length} banks=${sv.snowBanks?.length}`);

  // wheels roll with the REAL towed velocity: spin = v / r · t
  sv.vx = Math.sin(sv.yaw) * 2.4;
  sv.vz = Math.cos(sv.yaw) * 2.4;
  for (let i = 0; i < 30; i++) world.updateAnimations(i / 60, 1 / 60);
  const expectSpin = (2.4 / 0.4) * 0.5;
  check('towed wheels roll with real velocity (spin = v/r·t)', Math.abs(sv.wheels[0].rotation.x - expectSpin) < 0.1 && Math.abs(sv.wheels[0].rotation.x) > 2.5, `spin=${sv.wheels[0].rotation.x.toFixed(2)} expect=${expectSpin.toFixed(2)}`);

  // winch load lifts the nose; stuckDepth sinks the chassis; front axle steers toward the pull
  sv.vx = 0; sv.vz = 0; sv.stuckDepth = 0.8; sv.pullTension = 0.9; sv.steerTow = 0.3;
  for (let i = 0; i < 90; i++) world.updateAnimations(0.5 + i / 60, 1 / 60);
  check('winch load lifts the towed chassis nose (pitch < −0.02)', sv.body.rotation.x < -0.02, `pitch=${sv.body.rotation.x.toFixed(3)} rad`);
  check('stuckDepth sinks the chassis into the drift', sv.body.position.y < -0.05, `bodyY=${sv.body.position.y.toFixed(3)}`);
  check('front wheels steer toward the pull, rear wheels stay straight', Math.abs(sv.wheels[0].rotation.y) > 0.1 && Array.isArray(sv.wheels.filter((w: any) => w.position.z < 0)) && sv.wheels.filter((w: any) => w.position.z < 0).every((w: any) => Math.abs(w.rotation.y) < 1e-3), `front=${sv.wheels[0].rotation.y.toFixed(2)}`);

  // packed snowbanks around the wheels shrink as the car is pulled free and vanish when free
  const deepBank = sv.snowBanks[0].scale.y;
  sv.pullTension = 0; sv.stuckDepth = 0.15;
  for (let i = 0; i < 20; i++) world.updateAnimations(2 + i / 60, 1 / 60);
  const freeBank = sv.snowBanks[0].scale.y;
  sv.stuckDepth = 0.05;
  world.updateAnimations(2.5, 1 / 60);
  check('drift snowbanks shrink with stuckDepth and hide when free', freeBank < deepBank * 0.55 && sv.snowBanks[0].visible === false, `scaleY ${deepBank.toFixed(2)} → ${freeBank.toFixed(2)}, visible=${sv.snowBanks[0].visible}`);

  // cable: tension-driven sag + rebound whip when tension collapses
  world.updateAnimations(3.0, 1 / 60);
  world.updateWinchVisual(true, 0, 1.5, 0, 0, 1.0, 10, 0);
  const ySlack = world.winchLine.geometry.attributes.position.getY(7);
  world.updateWinchVisual(true, 0, 1.5, 0, 0, 1.0, 10, 1);
  const yTaut = world.winchLine.geometry.attributes.position.getY(7);
  check('cable sag collapses as real tension rises (slack → taut)', yTaut - ySlack > 0.7, `midY slack=${ySlack.toFixed(2)} taut=${yTaut.toFixed(2)}`);
  world.updateWinchVisual(true, 0, 1.5, 0, 0, 1.0, 10, 0.95);
  world.updateWinchVisual(true, 0, 1.5, 0, 0, 1.0, 10, 0.15); // sudden tension collapse → whip
  let maxDx = 0;
  const pos = world.winchLine.geometry.attributes.position;
  for (let i = 0; i <= 14; i++) maxDx = Math.max(maxDx, Math.abs(pos.getX(i)));
  check('sudden tension collapse whips the cable (rebound wave)', (world.winchWhip ?? 0) > 0.3 && maxDx > 0.01, `whip=${(world.winchWhip ?? 0).toFixed(2)} maxDx=${maxDx.toFixed(3)}`);
  world.updateWinchVisual(false, 0, 0, 0, 0, 0, 0, 0);
  check('hiding the cable resets tension history', (world.prevWinchTension ?? 0) === 0 && world.winchLine.visible === false);
}

console.log(`\n${failures === 0 ? 'ALL ANIM-STATE CHECKS PASSED' : failures + ' CHECK(S) FAILED'}`);
process.exit(failures === 0 ? 0 : 1);