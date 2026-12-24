/**
 * P0 baseline: per-asset mesh / triangle / material stats for every vehicle rig and prop.
 * Run:  npx tsx tests/model-stats.ts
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
const { EQUIPMENT_LIST } = await import('../src/game/vehicles');

function stats(obj: any) {
  let meshes = 0, tris = 0, verts = 0;
  const mats = new Set<any>();
  const geos = new Set<any>();
  obj.traverse((o: any) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    geos.add(g);
    const pos = g.getAttribute?.('position');
    if (pos) verts += pos.count;
    tris += g.index ? g.index.count / 3 : (pos ? pos.count / 3 : 0);
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m: any) => m && mats.add(m));
  });
  return { meshes, tris: Math.round(tris), verts, mats: mats.size, geos: geos.size };
}

const rows: string[] = [];
const ids = ['snowplow', 'tow_truck', 'tracked_rover', 'snowmobile'] as const;
for (const vid of ids) {
  for (const lv of [1, 5]) {
    const rig: any = new RescueVehicleRig(vid, { engine: lv, tires: lv, blade: lv, winch: lv, antiSlip: lv, paintIndex: 0 }, false);
    rig.applyUpgrades({ engine: lv, tires: lv, blade: lv, winch: lv, antiSlip: lv, paintIndex: 0 }, ['heavy_winch', 'snow_chains', 'search_light', 'tow_strap', 'repair_kit', 'medical_kit']);
    const s = stats(rig.group);
    rows.push(`| ${vid} | lv${lv} | ${s.meshes} | ${s.tris} | ${s.verts} | ${s.mats} |`);
    rig.dispose();
  }
}
console.log('### 车辆（含满装备挂载）\n');
console.log('| 车辆 | 等级 | mesh 数 | 三角面 | 顶点 | 材质数 |');
console.log('|---|---|---|---|---|---|');
rows.forEach((r) => console.log(r));

console.log('\n### 其它资产\n');
console.log('| 资产 | mesh 数 | 三角面 | 顶点 | 材质数 |');
console.log('|---|---|---|---|---|');
for (const kind of ['sedan', 'suv', 'van', 'truck'] as const) {
  const sv: any = createStrandedVehicleMesh(kind, '#b45309');
  const s = stats(sv.group);
  console.log(`| stranded_${kind} | ${s.meshes} | ${s.tris} | ${s.verts} | ${s.mats} |`);
}
{
  const p: any = createStrandedPersonMesh('#38bdf8');
  const s = stats(p.group);
  console.log(`| stranded_person | ${s.meshes} | ${s.tris} | ${s.verts} | ${s.mats} |`);
}
{
  const c: any = createRescueCharacterMesh();
  const s = stats(c.group);
  console.log(`| rescue_character | ${s.meshes} | ${s.tris} | ${s.verts} | ${s.mats} |`);
}
for (const e of EQUIPMENT_LIST) {
  for (const installed of [true, false]) {
    const prop: any = createEquipmentPropMesh(e.id, installed);
    const s = stats(prop);
    console.log(`| equip_${e.id}${installed ? '' : '_idle'} | ${s.meshes} | ${s.tris} | ${s.verts} | ${s.mats} |`);
  }
}