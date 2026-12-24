/**
 * Headless rig test: builds every vehicle model (stock + fully upgraded), runs the
 * animation loop for many frames and checks that transforms stay finite and dispose is clean.
 * Run:  npx tsx tests/rigs.ts
 */
function fakeCtx() {
  const grad = { addColorStop() {} };
  return new Proxy({} as any, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => grad;
      if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      if (prop === 'measureText') return () => ({ width: 8 });
      if (typeof prop === 'string') return () => {};
      return undefined;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  });
}
(globalThis as any).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx() }),
};

const {
  RescueVehicleRig,
  createStrandedVehicleMesh,
  createStrandedPersonMesh,
  createRescueCharacterMesh,
  createEquipmentPropMesh,
} = await import('../src/game/VehicleModels');
const { EQUIPMENT_LIST, PAINT_OPTIONS } = await import('../src/game/vehicles');
const { registerModelFromBuffer, MODEL_FILES, hasModel: hasModelCached, getModelAnimations, cloneSkinned } = await import('../src/game/ModelLibrary');
const { readFileSync } = await import('node:fs');
const { resolve } = await import('node:path');
// v9: load the exported GLB assets into the ModelLibrary (same registry the game uses)
for (const [key, rel] of Object.entries(MODEL_FILES)) {
  const file = resolve('public', rel as string);
  const buf = readFileSync(file);
  await registerModelFromBuffer(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

let failures = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`);
  else {
    failures++;
    console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`);
  }
}

const vehicleIds = ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'] as const;
for (const vid of vehicleIds) {
  for (const lv of [1, 5]) {
    const upgrades: any = {
      engine: lv,
      tires: lv,
      blade: lv,
      winch: lv,
      antiSlip: lv,
      paintIndex: lv === 5 ? 1 : 0,
    };
    let rig: any;
    try {
      rig = new RescueVehicleRig(vid, upgrades, false);
    } catch (e: any) {
      check(`${vid} lv${lv} constructs`, false, String(e?.message || e));
      continue;
    }
    let meshes = 0;
    rig.group.traverse((o: any) => { if (o.isMesh) meshes++; });
    check(`${vid} lv${lv} constructs`, true, `meshes=${meshes}`);

    // Simulate 240 frames: accelerate, turn, slip, push snow, then brake
    let ok = true;
    for (let i = 0; i < 240; i++) {
      const t = i / 60;
      const speed = t < 1.5 ? t * 9 : t < 3 ? 14 : 13 - (t - 3) * 12;
      rig.updateVisuals({
        dt: 1 / 60,
        steerAngle: Math.sin(t * 2.2) * 0.5,
        speed,
        longAccel: t < 1.5 ? 9 : t < 3 ? 0 : -14,
        yawRate: Math.cos(t * 2.2) * 0.9,
        slip: i > 90 && i < 150 ? 0.7 : 0,
        plowLoad: i > 40 && i < 160 ? 0.8 : 0,
        throttle: t < 3 ? 1 : -1,
        braking: t > 3,
        passengers: 2,
        hasCargo: i > 120,
        winchReeling: i % 90 < 30,
      });
    }
    rig.group.traverse((o: any) => {
      if (o.isMesh) {
        const p = o.getWorldPosition(new (o.position.constructor as any)());
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) ok = false;
      }
    });
    check(`${vid} lv${lv} animation stays finite`, ok);
    let disposedOk = true;
    try { rig.dispose(); } catch { disposedOk = false; }
    check(`${vid} lv${lv} dispose clean`, disposedOk);
  }
}

for (const kind of ['sedan', 'suv', 'van', 'truck'] as const) {
  const sv = createStrandedVehicleMesh(kind, '#b45309');
  let n = 0;
  sv.group.traverse((o: any) => { if (o.isMesh) n++; });
  // v13 起车顶加了 2 盏频闪 pod，车灯总数 6；只要不少于 4 盏常规双闪即可
  check(`stranded ${kind} built`, n > 8 && sv.hazardLights.length >= 4, `meshes=${n} lights=${sv.hazardLights.length}`);
}
const person = createStrandedPersonMesh('#38bdf8');
let pn = 0;
person.group.traverse((o: any) => { if (o.isMesh) pn++; });
check('stranded person built', pn > 15 && !!person.leftArm && !!person.rightArm, `meshes=${pn}`);

// ---- Round-3 assets: live paint / equipment re-application, rescue mechanic rig, equipment showcase props
console.log('\n[R3] Paint, equipment re-apply, mechanic rig & equipment props');
{
  const rig: any = new RescueVehicleRig('tow_truck', { engine: 2, tires: 2, blade: 1, winch: 2, antiSlip: 2, paintIndex: 0 }, false);
  let rigOk = true;
  try {
    let paintsApplied = 0;
    for (const p of PAINT_OPTIONS) {
      rig.applyPaint(p);
      paintsApplied++;
    }
    rig.group.updateMatrixWorld(true);
    rig.group.traverse((o: any) => {
      if (o.isMesh) {
        const pos = o.position;
        if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) rigOk = false;
      }
    });
    check('applyPaint works for every paint style', rigOk && paintsApplied === PAINT_OPTIONS.length, `styles=${paintsApplied}`);
  } catch (e: any) {
    check('applyPaint works for every paint style', false, String(e?.message || e));
  }
  try {
    const allEq = EQUIPMENT_LIST.map((e: any) => e.id);
    rig.applyEquipment(allEq);
    rig.applyEquipment([]);
    rig.applyEquipment(['heavy_winch', 'search_light', 'medical_kit']);
    check('applyEquipment handles install / remove / subsets', true);
  } catch (e: any) {
    check('applyEquipment handles install / remove / subsets', false, String(e?.message || e));
  }
  try {
    rig.dispose();
  } catch { /* noop */ }
}
{
  const ch: any = createRescueCharacterMesh();
  let n = 0;
  ch.group.traverse((o: any) => { if (o.isMesh) n++; });
  check('rescue mechanic rig built with limbs', n > 8 && !!ch.leftLeg && !!ch.rightLeg && !!ch.leftArm && !!ch.rightArm, `meshes=${n}`);
  let eqOk = true;
  let eqCount = 0;
  for (const e of EQUIPMENT_LIST) {
    for (const installed of [true, false]) {
      const prop: any = createEquipmentPropMesh(e.id, installed);
      let m = 0;
      prop.traverse((o: any) => { if (o.isMesh) m++; });
      // v9 P3: props are single-mesh GLBs + status halo (≥2 meshes); procedural fallback has ≥6
      if (m < 2 || !Number.isFinite(prop.position.x)) eqOk = false;
      eqCount++;
    }
  }
  check('all 6 equipment props (installed + idle) build', eqOk && eqCount === EQUIPMENT_LIST.length * 2, `variants=${eqCount}`);
  // v9 P3: modelled equipment GLBs are mounted instead of primitive art
  const eqMissing = EQUIPMENT_LIST.filter((e: any) => !hasModelCached('equipment/' + e.id)).map((e: any) => e.id);
  check('equipment GLB registered for all 6 props', eqMissing.length === 0, eqMissing.length ? `missing=${eqMissing.join(',')}` : 'heavy_winch/snow_chains/tow_strap/search_light/repair_kit/medical_kit');
  const hw = createEquipmentPropMesh('heavy_winch', true);
  let hwMeshes = 0;
  hw.traverse((o: any) => { if (o.isMesh) hwMeshes++; });
  const hwMatNames: string[] = [];
  hw.traverse((o: any) => { if (o.isMesh && o.material?.name && o.material.name !== '') hwMatNames.push(o.material.name); });
  const proceduralBuilt = (() => { const m = createEquipmentPropMesh('heavy_winch', true); let n = 0; m.traverse((o: any) => { if (o.isMesh) n++; }); return n; })();
  check('equipment prop uses GLB mesh (PBR materials, not procedural primitives)', hwMeshes >= 2 && hwMeshes < 9 && hwMatNames.includes('chrome') && hwMatNames.includes('orange'), `meshes=${hwMeshes} mats=${[...new Set(hwMatNames)].join('/')} procedural=${proceduralBuilt}`);
}

// ---- [v9 P1] GLB-modeled snowplow: node naming, budget, live upgrade wiring
console.log('\n[v9 P1] GLB snowplow model checks');
{
  const rig: any = new RescueVehicleRig('snowplow', { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 }, false);
  rig.applyUpgrades({ engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 }, ['heavy_winch', 'snow_chains', 'search_light']);
  const root = rig.modelRoot;
  check('snowplow is built from the GLB model (not procedural)', !!root);
  if (root) {
    const need = ['body', 'glass', 'blade', 'blade_wings', 'steer_fl', 'steer_fr', 'wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'beacon', 'winch_drum', 'anchor_engine', 'anchor_winch', 'anchor_sensor'];
    const missing = need.filter((n) => !root.getObjectByName(n));
    check('GLB node naming contract complete', missing.length === 0, missing.length ? `missing=${missing.join(',')}` : `nodes=${need.length}`);
    let tris = 0;
    let meshes = 0;
    const mats = new Set<any>();
    root.traverse((o: any) => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
      mats.add(o.material.name);
    });
    check('GLB snowplow triangle budget ≤ 25k', tris <= 25000, `tris=${Math.round(tris)}`);
    // draw-call budget: one three.Mesh per glTF material primitive (the legacy procedural rig used 203)
    check('GLB snowplow draw calls ≤ 46', meshes <= 46, `meshes=${meshes}`);
    check('all GLB mesh materials rebound to rig-owned materials', mats.size <= 1, `distinctRigMats=${mats.size} (bound instances=${tris > 0 ? 'ok' : 'none'})`);
    check('wheel nodes wired to physics rig', rig.wheels.length === 4, `wheels=${rig.wheels.length}`);
    check('blade node wired with blade_wings', !!rig.bladeGroup && !!rig.bladeWingsGroup);
    check('winch drum + beacon wired', !!rig.winchDrum && !!rig.beaconRotator && !!rig.beaconLight);
    check('anchors read from GLB empties', Array.isArray(rig.anchorWinch) && rig.anchorWinch[2] > 2.0, `anchorWinch=${JSON.stringify(rig.anchorWinch)}`);
    // chains visibility driven by upgrades.tires / snow_chains equipment
    rig.applyUpgrades({ engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 }, []);
    const chainOff = rig.wheels.every((w: any) => !w.chain || w.chain.visible === false);
    rig.applyUpgrades({ engine: 1, tires: 3, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 }, []);
    const chainOn = rig.wheels.every((w: any) => !w.chain || w.chain.visible === true);
    check('snow chains toggle via tire upgrade level', chainOff && chainOn);
    check('snowplow: chain + rim_up child nodes found on all 4 wheels (Blender name suffix tolerant)', rig.wheels.every((w: any) => !!w.chain) && rig.rimUps.length === 4, `chains=${rig.wheels.filter((w: any) => w.chain).length}/4 rimUps=${rig.rimUps.length}`);
    rig.applyUpgrades({ engine: 1, tires: 3, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 }, []);
    check('snowplow: rim_up alloy rims visible from tires lv3', rig.rimUps.length === 4 && rig.rimUps.every((r: any) => r.visible === true));
    // wheels actually spin & steer while driving (real nodes, not visuals)
    rig.updateVisuals({ dt: 1 / 60, steerAngle: 0.4, speed: 8, longAccel: 0, yawRate: 0.2, slip: 0, plowLoad: 0.3, throttle: 1, braking: false, passengers: 0, hasCargo: false, winchReeling: true });
    check('front wheels steer + roll nodes accumulate rotation', Math.abs(rig.wheels[0].roll.rotation.x) > 0.01 && Math.abs(rig.wheels[0].pivot.rotation.y - 0.4) < 1e-6);
  }
  try { rig.dispose(); } catch { /* noop */ }
}

// ---- [v9 P2] other three vehicles + 5-level upgrade part GLBs
console.log('\n[v9 P2] GLB tow_truck / tracked_rover / snowmobile + upgrade parts');
{
  const up5 = { engine: 5, tires: 5, blade: 5, winch: 5, antiSlip: 5, paintIndex: 0 };
  const contracts: Record<string, { need: string[]; wheels?: number; rollers?: number }> = {
    tow_truck: {
      need: ['body', 'steer_fl', 'steer_fr', 'wheel_fl', 'wheel_fr', 'wheel_rl1', 'wheel_rl2', 'wheel_rr1', 'wheel_rr2', 'beacon', 'winch_drum', 'blade', 'blade_wings', 'anchor_engine', 'anchor_winch', 'anchor_sensor', 'decal_door_l', 'decal_door_r', 'decal_roof', 'decal_hood', 'chain'],
      wheels: 6,
    },
    tracked_rover: {
      need: ['body', 'blade', 'blade_wings', 'sprocket_fl', 'sprocket_fr', 'sprocket_rl', 'sprocket_rr', 'roller_l1', 'roller_l4', 'roller_r1', 'roller_r4', 'beacon', 'winch_drum', 'anchor_engine', 'anchor_winch', 'anchor_sensor', 'decal_door_r', 'decal_roof', 'decal_hood'],
      rollers: 12,
    },
    snowmobile: {
      need: ['body', 'steer_fl', 'steer_fr', 'ski_fl', 'ski_fr', 'beacon', 'winch_drum', 'blade', 'blade_wings', 'anchor_engine', 'anchor_winch', 'anchor_sensor', 'decal_door_l', 'decal_door_r', 'decal_roof', 'decal_hood'],
      wheels: 2,
    },
  };
  const nodeNames = (grp: any): Set<string> => {
    const s = new Set<string>();
    if (grp) grp.traverse((o: any) => { if (o.name) s.add(o.name); });
    return s;
  };
  for (const id of ['tow_truck', 'tracked_rover', 'snowmobile'] as const) {
    const rig: any = new RescueVehicleRig(id, up5, false);
    const root = rig.modelRoot;
    check(`${id}: built from GLB model (not procedural)`, !!root);
    if (!root) { rig.dispose(); continue; }
    const missing = contracts[id].need.filter((n) => !root.getObjectByName(n));
    check(`${id}: GLB node naming contract`, missing.length === 0, missing.length ? `missing=${missing.join(',')}` : `nodes=${contracts[id].need.length}`);
    let tris = 0;
    let meshes = 0;
    root.traverse((o: any) => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
    });
    check(`${id}: GLB triangle budget ≤ 25k`, tris <= 25000, `tris=${Math.round(tris)}`);
    check(`${id}: GLB draw calls ≤ 56`, meshes <= 56, `meshes=${meshes}`);
    if (contracts[id].wheels) check(`${id}: wheel nodes wired to physics rig`, rig.wheels.length === contracts[id].wheels, `wheels=${rig.wheels.length}`);
    if (contracts[id].rollers) check(`${id}: track sprockets + road rollers wired`, rig.trackRollers.length === contracts[id].rollers, `rollers=${rig.trackRollers.length}`);
    check(`${id}: blade + wings + beacon + winch drum wired`, !!rig.bladeGroup && !!rig.bladeWingsGroup && !!rig.beaconRotator && !!rig.winchDrum);
    check(`${id}: anchors read from GLB empties`, rig.anchorWinch[2] > 0.9 && rig.anchorEngine[1] > 0.8 && rig.anchorSensor[1] > 0.6, `winch=${JSON.stringify(rig.anchorWinch)}`);

    // upgrade hardware: every level 2..5 mounts a GLB part node, and each level's node set differs
    const wingSets: string[] = [];
    let partsOk = true;
    for (let lv = 5; lv >= 2; lv--) {
      rig.applyUpgrades({ ...up5, blade: lv, engine: lv, winch: lv, antiSlip: lv, tires: lv }, []);
      const groups = [rig.engineGroup, rig.winchGroup, rig.sensorGroup, rig.bladeWingsGroup];
      for (const g of groups) if (!g || nodeNames(g).size === 0) partsOk = false;
      const sig = [...nodeNames(rig.bladeWingsGroup)].sort().join(',');
      wingSets.push(sig);
    }
    check(`${id}: engine/winch/sensor/blade_wings mount GLB part nodes for lv2..5`, partsOk);
    check(`${id}: blade_wings node set differs every level`, new Set(wingSets).size === wingSets.length, `distinct=${new Set(wingSets).size}/${wingSets.length}`);
    // winch level also changes its visible node set (lv1..5)
    const winchSets = new Set<string>();
    for (let lv = 1; lv <= 5; lv++) {
      rig.applyUpgrades({ ...up5, winch: lv }, []);
      winchSets.add([...nodeNames(rig.winchGroup)].filter((n) => n !== 'winch_lv' + lv).sort().join(',') + '|' + [...nodeNames(rig.winchGroup)].find((n) => n === 'winch_lv' + lv));
    }
    check(`${id}: winch lv1..5 are distinct GLB nodes`, winchSets.size === 5, `distinct=${winchSets.size}/5`);

    // alloy rim upgrade tier (rim_up) follows tires level
    rig.applyUpgrades({ ...up5, tires: 1 }, []);
    const rimOff = rig.rimUps.every((r: any) => r.visible === false);
    rig.applyUpgrades({ ...up5, tires: 3 }, []);
    const rimOn = rig.rimUps.length > 0 && rig.rimUps.every((r: any) => r.visible === true);
    if (id === 'snowmobile' || id === 'tracked_rover') check(`${id}: no wheel rims (skis / tracks)`, rig.rimUps.length === 0);
    else check(`${id}: rim_up alloy rim toggles with tires level`, rimOff && rimOn, `rimUps=${rig.rimUps.length}`);

    // real motion: wheels/rollers spin & steer, blade shakes with plow load
    rig.updateVisuals({ dt: 1 / 60, steerAngle: 0.35, speed: 7, longAccel: 0, yawRate: 0.2, slip: 0, plowLoad: 0.4, throttle: 1, braking: false, passengers: 0, hasCargo: false, winchReeling: true });
    let moving = false;
    if (id === 'tracked_rover') moving = Math.abs(rig.trackRollers[0].mesh.rotation.x) > 0.001 && Math.abs(rig.trackRollers[0].spin) > 0.001;
    else if (id === 'snowmobile') moving = Math.abs(rig.wheels[0].pivot.rotation.y - 0.35) < 1e-6;
    else moving = rig.wheels.every((w: any) => Math.abs(w.roll.rotation.x) > 0.001) && Math.abs(rig.wheels[0].pivot.rotation.y - 0.35) < 1e-6;
    check(`${id}: wheel/roller/steer animation driven by real motion`, moving);

    // paint decals anchored to GLB decal_* empties
    rig.applyPaint({ ...PAINT_OPTIONS.find((p: any) => p.decal && p.decal !== 'none')! });
    const doorAnchor = root.getObjectByName('decal_door_r');
    const badge = rig.decalGroup.children.find((c: any) => Math.abs(c.position.x - (Math.abs(doorAnchor.position.x) + 0.045)) < 1e-6 && Math.abs(c.position.z - doorAnchor.position.z) < 1e-6);
    check(`${id}: paint decal badge placed on GLB decal_door anchor`, !!badge, doorAnchor ? `doorZ=${doorAnchor.position.z.toFixed(2)}` : 'no anchor');
    try { rig.dispose(); } catch { /* noop */ }
  }
  const { listModelNodes } = await import('../src/game/ModelLibrary');
  const partFiles: [string, string[]][] = [
    ['upgrades/winch', ['winch_lv1', 'winch_lv2', 'winch_lv3', 'winch_lv4', 'winch_lv5']],
    ['upgrades/engine', ['engine_lv2', 'engine_lv3', 'engine_lv4', 'engine_lv5']],
    ['upgrades/sensor', ['sensor_lv2', 'sensor_lv3', 'sensor_lv4', 'sensor_lv5']],
    ['upgrades/blade_wings', ['blade_wings_lv2', 'blade_wings_lv3', 'blade_wings_lv4', 'blade_wings_lv5']],
  ];
  for (const [key, names] of partFiles) {
    const have = listModelNodes(key);
    const miss = names.filter((n) => !have.includes(n));
    check(`${key}.glb: all level nodes present`, miss.length === 0, miss.length ? `missing=${miss.join(',')}` : `levels=${names.length}`);
  }
}

// ---- [v9 P3] Character GLBs (skinned + 13 clips) and equipment GLBs
console.log('\n[v9 P3] Character & equipment GLB checks');
{
  const { REQUIRED_CLIPS } = await import('../src/game/RescueAnimator');
  for (const key of ['characters/rescue_worker', 'characters/stranded_person']) {
    const clips = getModelAnimations(key);
    const names = clips.map((c: any) => c.name);
    const missing = (REQUIRED_CLIPS as readonly string[]).filter((n) => !names.includes(n));
    check(`${key}: GLB has all 13 animation clips`, missing.length === 0 && clips.length === 13, missing.length ? `missing=${missing.join(',')}` : `clips=${names.length}`);
    const inst: any = cloneSkinned(key);
    let tris = 0, skinned = 0, bones = 0;
    const mats = new Set<string>();
    inst?.traverse((o: any) => {
      if (o.isSkinnedMesh) {
        skinned++;
        bones = o.skeleton.bones.length;
        const g = o.geometry;
        tris += g.index ? g.index.count / 3 : g.getAttribute('position').count / 3;
      }
      if (o.isMesh && o.material) mats.add(o.material.name);
    });
    check(`${key}: skinned mesh + 17 bones`, skinned >= 1 && bones === 17, `skinned=${skinned} bones=${bones}`);
    check(`${key}: triangle budget ≤ 6k`, tris > 500 && tris <= 6000, `tris=${Math.round(tris)}`);
    check(`${key}: winter clothing materials present`, mats.size >= 6, `materials=${[...mats].slice(0, 12).join('/')}`);
  }
  const eqKeys = ['heavy_winch', 'snow_chains', 'tow_strap', 'search_light', 'repair_kit', 'medical_kit', 'stretcher'];
  const eqMiss = eqKeys.filter((k) => !hasModelCached('equipment/' + k));
  check('equipment GLBs registered (incl. stretcher)', eqMiss.length === 0, eqMiss.length ? `missing=${eqMiss.join(',')}` : `files=${eqKeys.length}`);
}

// ---- [v9 P4] Physics-driven vehicle animation: slip spin, bog sink, tow squat, per-wheel travel, drum sync, towed mesh
console.log('\n[v9 P4] Vehicle & towed physics animation checks');
{
  const up: any = { engine: 3, tires: 3, blade: 2, winch: 4, antiSlip: 2, paintIndex: 0 };
  const mkRig = () => new RescueVehicleRig('tow_truck', up, false) as any;
  const rest = { dt: 1 / 60, steerAngle: 0, speed: 0, longAccel: 0, yawRate: 0, slip: 0, plowLoad: 0, throttle: 0, braking: false, passengers: 0, hasCargo: false, winchReeling: false };
  const frames = (rig: any, n: number, m: any) => { for (let i = 0; i < n; i++) rig.updateVisuals({ ...rest, ...m }); };

  // 1. longitudinal wheel slip: tyres spin while the truck stands still; no slip → no spin
  {
    const a = mkRig();
    frames(a, 60, {});
    const s0 = a.wheels[0].spin;
    frames(a, 30, { throttle: 1, wheelSlip: 0.9 });
    const dSlip = Math.abs(a.wheels[0].spin - s0);
    const b = mkRig();
    frames(b, 30, { throttle: 1 });
    const dPlain = Math.abs(b.wheels[0].spin);
    check('wheelSlip spins the tyres at standstill (ground speed 0)', dSlip > 3 && dPlain < 0.01, `slipSpinΔ=${dSlip.toFixed(2)} rad vs noSlip=${dPlain.toFixed(3)}`);
    // ground roll stays exact: speed 4 m/s for 0.5 s → spin advance = 4/r * 0.5
    const c = mkRig();
    frames(c, 30, { speed: 4 });
    const exp = 4 / c.wheels[0].radius * 0.5;
    check('trailing wheel spin still equals ground speed / radius', Math.abs(Math.abs(c.wheels[0].spin) - exp) < 0.05, `spin=${c.wheels[0].spin.toFixed(2)} expect=${exp.toFixed(2)}`);
  }

  // 2. bog sink: bodyGroup drops into the drift and rises back on packed snow
  {
    const rig = mkRig();
    frames(rig, 90, { bogDepth: 1, throttle: 0.8, wheelSlip: 0.7 });
    const sunk = rig.bodyGroup.position.y;
    frames(rig, 150, { bogDepth: 0 });
    const free = rig.bodyGroup.position.y;
    check('bogDepth sinks the truck body into the snow and it floats back', sunk < -0.12 && free > -0.03, `sunk=${sunk.toFixed(3)} free=${free.toFixed(3)}`);
    // bog rocks the chassis while throttle is on
    const rig2 = mkRig();
    let minR = 1, maxR = -1;
    for (let i = 0; i < 120; i++) { rig2.updateVisuals({ ...rest, dt: 1 / 60, bogDepth: 1, throttle: 1 }); minR = Math.min(minR, rig2.shell.rotation.z); maxR = Math.max(maxR, rig2.shell.rotation.z); }
    check('bogged chassis rocks sideways while struggling', maxR - minR > 0.03, `rollRange=${(maxR - minR).toFixed(3)} rad`);
  }

  // 3. per-wheel suspension travel: brake dive compresses the front axle relative to the rear
  {
    const rig = mkRig();
    frames(rig, 60, { speed: 10, longAccel: -14, braking: true });
    const ws = rig.wheels as any[];
    const front = ws.filter((w) => w.baseZ > 0);
    const rear = ws.filter((w) => w.baseZ < 0);
    const avg = (arr: any[]) => arr.reduce((s, w) => s + (w.pivot.position.y - w.baseY), 0) / Math.max(1, arr.length);
    const tf = avg(front), tr = avg(rear);
    check('brake dive → front wheels compress, rear extend (per-wheel travel)', tf > 0.04 && tr < -0.02 && tf - tr > 0.08, `front=${tf.toFixed(3)} rear=${tr.toFixed(3)}`);
  }

  // 4. winch line load: rear squat (nose up pitch) + frame shudder on the shell
  {
    const rig = mkRig();
    frames(rig, 90, { towTension: 1, winchReeling: true, reelSpeed: 2.0 });
    const pitch = rig.shell.rotation.x;
    check('winch load squats the rear (nose-up pitch)', pitch < -0.03, `pitch=${pitch.toFixed(3)} rad`);
  }

  // 5. winch drum rotation is synced to the REAL reel speed (line speed / drum radius)
  {
    const rig = mkRig();
    const drum = rig.winchDrum;
    if (!drum) check('tow_truck has a winch drum', false);
    else {
      const d0 = drum.rotation.x;
      frames(rig, 30, { winchReeling: true, reelSpeed: 2.0 });
      const d1 = drum.rotation.x - d0;
      const exp = (2.0 / 0.2) * (30 / 60);
      check('drum angle matches reelSpeed / drumRadius', Math.abs(d1 - exp) < 0.25, `Δ=${d1.toFixed(2)} rad expect=${exp.toFixed(2)}`);
      const d2 = drum.rotation.x;
      frames(rig, 30, { winchReeling: true, reelSpeed: 1.0 });
      const dHalf = drum.rotation.x - d2;
      check('halving reelSpeed halves drum rotation', Math.abs(dHalf - exp / 2) < 0.2, `Δ=${dHalf.toFixed(2)} vs ${(exp / 2).toFixed(2)}`);
    }
  }

  // 6. stranded vehicle mesh exposes chassis / wheel pivots / drift snowbanks for the towed dynamics
  {
    const sv: any = createStrandedVehicleMesh('van', '#b45309');
    const bodyMeshes: any[] = [];
    sv.body.traverse((o: any) => { if (o.isMesh) bodyMeshes.push(o); });
    const hazardInBody = sv.hazardLights.every((h: any) => h.parent === sv.body);
    check('stranded vehicle: body group holds chassis + hazard lamps, 4 wheel pivots, 3 snowbanks', sv.wheels.length === 4 && sv.snowBanks.length === 3 && hazardInBody && bodyMeshes.length >= 4, `bodyMeshes=${bodyMeshes.length} wheels=${sv.wheels.length} banks=${sv.snowBanks.length}`);
    const wheelChildRotated = sv.wheels[0].children.some((c: any) => Math.abs(c.rotation.z - Math.PI / 2) < 1e-3);
    check('stranded wheel pivot holds the axle-aligned wheel (spins around pivot.x)', wheelChildRotated && sv.wheels[0].rotation.x === 0);
  }
}

if (failures > 0) {
  console.error(`\n${failures} RIG CHECK(S) FAILED`);
  process.exit(1);
}
console.log('\nALL RIG CHECKS PASSED');
