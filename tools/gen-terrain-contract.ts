/**
 * v14 P2 — 生成 docs/v14/terrain-contract.json（测试契约：Blender GLB ↔ TS terrainField ↔ 20 关路线走廊）
 * Run: npx tsx tools/gen-terrain-contract.ts
 * 依赖：public/models/terrain/<skeleton>.glb 已由 tools/blender/terrain_gen.py 生成
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { SKELETONS } from '../src/game/layouts';
import { LEVEL_LAYOUTS } from '../src/game/layouts';
import { LEVELS } from '../src/game/levels';
import { terrainHeightAt } from '../src/game/terrainField';

const TERR_DIR = resolve('public/models/terrain');
const OUT = resolve('docs/v14/terrain-contract.json');

function glbBounds(file: string): { minY: number; maxY: number; tris: number } {
  const buf = readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const g = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  let minY = Infinity, maxY = -Infinity, tris = 0;
  for (const m of g.meshes ?? []) for (const p of m.primitives ?? []) {
    const acc = g.accessors?.[p.attributes?.POSITION];
    if (!acc) continue;
    minY = Math.min(minY, acc.min[1]); maxY = Math.max(maxY, acc.max[1]);
    const idx = p.indices != null ? g.accessors[p.indices] : null;
    tris += (idx ? idx.count : acc.count) / 3;
  }
  return { minY, maxY, tris: Math.round(tris) };
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 采样点必须落在 Blender 网格顶点上（96 格 → 间距 1.875 m，从 -90 起），
// 这样 GLB 最近顶点距离 = 0，可以直接对比 Python 公式与 TS terrainHeightAt 是否一致。
const GRID = 96;
const STEP = 180 / GRID;
const snap = (x: number, z: number): [number, number] => [
  Math.round((x + 90) / STEP) * STEP - 90,
  Math.round((z + 90) / STEP) * STEP - 90,
];
const fixedPts: [number, number][] = [
  [0, 0], [-30, 30], [-38, 34], [48, 22], [54, -52], [-46, -32], [14, -44],
  [-90, -90], [90, 90], [90, -90], [-90, 90], [0, -60], [60, 0], [-60, 0],
].map(([x, z]) => snap(x, z));

const chunks = SKELETONS.map((sk, idx) => {
  const file = `${sk.id}.glb`;
  const full = resolve(TERR_DIR, file);
  if (!existsSync(full)) throw new Error('missing terrain GLB: ' + file);
  const b = glbBounds(full);
  const hill = sk.hillAmp > 0 ? sk : null;
  const r = rng(9001 + idx * 131);
  const samples: { x: number; z: number; y: number }[] = [];
  for (const [x, z] of fixedPts) samples.push({ x: +x.toFixed(3), z: +z.toFixed(3), y: +terrainHeightAt(x, z, hill).toFixed(4) });
  for (let i = 0; i < 24; i++) {
    const gi = Math.floor(r() * (GRID + 1));
    const gj = Math.floor(r() * (GRID + 1));
    const x = -90 + gi * STEP;
    const z = -90 + gj * STEP;
    samples.push({ x: +x.toFixed(3), z: +z.toFixed(3), y: +terrainHeightAt(x, z, hill).toFixed(4) });
  }
  // 走廊：使用该骨架的关卡路线点（每 6 个路点取 1 个）
  const corridor: { x: number; z: number; y: number }[] = [];
  for (const l of LEVELS) {
    const lay = LEVEL_LAYOUTS[l.id];
    if (lay.skeletonId !== sk.id) continue;
    lay.route.forEach(([x, z], i) => {
      if (i % 6 === 0 || i === lay.route.length - 1) corridor.push({ x, z, y: +terrainHeightAt(x, z, hill).toFixed(4) });
    });
  }
  return { file, chapter: sk.chapterId, skeleton: sk.id, minY: +b.minY.toFixed(4), maxY: +b.maxY.toFixed(4), tris: b.tris, samples, corridor };
});

const ridges = ['ridge_mid', 'ridge_far'].map((n) => {
  const full = resolve(TERR_DIR, `${n}.glb`);
  const b = glbBounds(full);
  return { file: `${n}.glb`, minY: +b.minY.toFixed(3), maxY: +b.maxY.toFixed(3), tris: b.tris };
});

writeFileSync(OUT, JSON.stringify({
  when: new Date().toISOString(),
  hMax: 36,
  note: 'v14 P2 terrain contract: samples/corridor y computed by src/game/terrainField.ts; GLB built by tools/blender/terrain_gen.py (same formula)',
  chunks,
  ridges,
}, null, 2));
console.log(`contract written: ${OUT} chunks=${chunks.length} ridges=${ridges.length}`);
for (const c of chunks) console.log(`  ${c.skeleton}: y[${c.minY},${c.maxY}] tris=${c.tris} samples=${c.samples.length} corridor=${c.corridor.length}`);
for (const r of ridges) console.log(`  ${r.file}: y[${r.minY},${r.maxY}] tris=${r.tris}`);