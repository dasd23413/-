/** Checks every level spawn & key mission coordinates against real world static colliders. Run: npx tsx tests/map-check.ts */
function fakeCtx(): any {
  const grad = { addColorStop() {} };
  const c: any = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, filter: 'none', globalCompositeOperation: 'source-over',
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, ellipse() {}, rect() {}, fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, fillText() {}, strokeText() {}, drawImage() {}, setLineDash() {}, arcTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    createRadialGradient: () => grad, createLinearGradient: () => grad, createPattern: () => null,
    getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData() {}, measureText: () => ({ width: 10 }),
  };
  return c;
}
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => fakeCtx(), addEventListener() {}, removeEventListener() {} }) };
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = undefined;

const { RescueWorld } = await import('../src/game/RescueWorld');
const { LEVELS } = await import('../src/game/levels');
const { VEHICLE_LIST } = await import('../src/game/vehicles');

const world: any = new RescueWorld(true);
const cols = world.staticObstacles;
console.log('static colliders:', cols.length, JSON.stringify(cols.map((c: any) => ({ x: +c.x.toFixed(1), z: +c.z.toFixed(1), r: c.isBox ? `box ${c.halfW}x${c.halfD}` : `r${c.radius}` }))));

function overlap(x: number, z: number, vr: number) {
  const hits: string[] = [];
  for (const o of cols) {
    if (o.isBox && o.halfW && o.halfD) {
      if (Math.abs(x - o.x) < o.halfW + vr && Math.abs(z - o.z) < o.halfD + vr) hits.push(`box@(${o.x},${o.z})`);
    } else if (Math.hypot(x - o.x, z - o.z) < o.radius + vr) hits.push(`circle@(${o.x},${o.z}) r${o.radius}`);
  }
  return hits;
}

let bad = 0;
for (const l of LEVELS) {
  for (const v of VEHICLE_LIST) {
    const vr = v.halfWidth * 1.08;
    const hits = overlap(l.spawn.x, l.spawn.z, vr);
    if (hits.length) {
      bad++;
      console.log(`LEVEL ${l.id} spawn (${l.spawn.x},${l.spawn.z}) blocked for ${v.id} (vr=${vr.toFixed(2)}): ${hits.join(', ')}`);
    }
  }
}
console.log(bad === 0 ? 'ALL SPAWNS CLEAR' : `${bad} spawn/vehicle combos overlap static colliders`);

// Also sample nearby free spots for level 1 spawn
for (const [x, z] of [[-22, 20], [-20, 20], [-16, 20], [-20, 16], [-18, 22], [-22, 22], [-24, 22]]) {
  console.log(`candidate (${x},${z}) ->`, overlap(x, z, 1.3).join(', ') || 'FREE');
}