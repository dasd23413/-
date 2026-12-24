/**
 * v14 P0 skeleton — terrain GLB / heightmap contract checker.
 * Once `public/models/terrain/*.glb` + `docs/v14/terrain-contract.json` exist, validates:
 *   1. each terrain GLB parses, single root, tri budget ≤ 30k;
 *   2. recorded height range matches GLB POSITION bounds (±0.05m);
 *   3. sampled heightmap points match `terrain-contract.json` samples (±0.05m);
 *   4. no terrain vertex pokes > 0.3m above the route corridor surface (route points are ground-level).
 * Run: npx tsx tests/v14-terrain.ts
 * Status at P0: no terrain assets yet -> prints PENDING and exits 0.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const TERR_DIR = resolve('public/models/terrain');
const CONTRACT = resolve('docs/v14/terrain-contract.json');

let fail = 0;
const ok = (cond: boolean, name: string, extra = '') => {
  if (!cond) fail++;
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

const files = existsSync(TERR_DIR) ? readdirSync(TERR_DIR).filter((f) => f.toLowerCase().endsWith('.glb')) : [];
if (!files.length || !existsSync(CONTRACT)) {
  console.log(`[v14-terrain] PENDING — terrain GLB=${files.length}, contract=${existsSync(CONTRACT)} (P2 target)`);
  process.exit(0);
}

type Contract = {
  hMax: number;
  chunks: Array<{
    file: string; chapter: number; skeleton: string;
    minY: number; maxY: number;
    samples: Array<{ x: number; z: number; y: number }>;
    corridor: Array<{ x: number; z: number; y: number }>;
  }>;
  ridges?: Array<{ file: string; minY: number; maxY: number; tris: number }>;
};
const contract: Contract = JSON.parse(readFileSync(CONTRACT, 'utf8'));

function parseGlb(file: string) {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const jsonLen = buf.readUInt32LE(12);
  const g = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  let bin: Buffer | null = null;
  const binOff = 20 + jsonLen;
  if (buf.length > binOff + 8 && buf.readUInt32LE(binOff + 4) === 0x004e4942) {
    bin = buf.slice(binOff + 8, binOff + 8 + buf.readUInt32LE(binOff));
  }
  return { g, bin };
}

for (const c of contract.chunks) {
  const f = resolve(TERR_DIR, c.file);
  ok(existsSync(f), `chunk exists: ${c.file}`);
  if (!existsSync(f)) continue;
  const { g, bin } = parseGlb(f);
  let tris = 0;
  let minY = Infinity, maxY = -Infinity;
  let pos: Float32Array | null = null;
  for (const m of g.meshes ?? []) for (const p of m.primitives ?? []) {
    const acc = g.accessors?.[p.attributes?.POSITION];
    if (!acc) continue;
    minY = Math.min(minY, acc.min[1]); maxY = Math.max(maxY, acc.max[1]);
    const idxAcc = p.indices != null ? g.accessors[p.indices] : null;
    tris += (idxAcc ? idxAcc.count : acc.count) / 3;
    if (!pos && bin && acc.componentType === 5126) {
      const bv = g.bufferViews[acc.bufferView];
      const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
      pos = new Float32Array(bin.buffer, bin.byteOffset + off, acc.count * 3);
    }
  }
  ok(tris <= 30000, `${c.file}: tris ≤ 30k`, `tris=${Math.round(tris)}`);
  ok(Math.abs(minY - c.minY) <= 0.05 && Math.abs(maxY - c.maxY) <= 0.05, `${c.file}: height range matches contract`, `[${minY.toFixed(2)},${maxY.toFixed(2)}] vs [${c.minY.toFixed(2)},${c.maxY.toFixed(2)}]`);
  const root = g.nodes?.[g.scenes?.[g.scene ?? 0]?.nodes?.[0] ?? 0];
  ok(!!root && root.mesh == null, `${c.file}: single Empty root node`);
  ok(c.chapter >= 1 && c.chapter <= 5 && !!c.skeleton, `${c.file}: chapter/skeleton metadata`);

  if (pos && c.samples?.length) {
    // nearest-vertex height lookup (grid is regular, 180m across)
    let worst = 0;
    for (const s of c.samples) {
      let best = Infinity, by = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const dx = pos[i] - s.x, dz = pos[i + 2] - s.z;
        const d = dx * dx + dz * dz;
        if (d < best) { best = d; by = pos[i + 1]; }
      }
      if (best <= 4) worst = Math.max(worst, Math.abs(by - s.y));
    }
    ok(worst <= 0.05, `${c.file}: heightmap samples match groundHeightAt`, `worst=${worst.toFixed(3)}m`);
  }
  if (pos && c.corridor?.length) {
    let poke = 0;
    for (const r of c.corridor) {
      for (let i = 0; i < pos.length; i += 3) {
        const dx = pos[i] - r.x, dz = pos[i + 2] - r.z;
        if (dx * dx + dz * dz <= 4 && pos[i + 1] > r.y + 0.3) poke = Math.max(poke, pos[i + 1] - r.y);
      }
    }
    ok(poke === 0, `${c.file}: route corridor clear of terrain pokes`, `maxPoke=${poke.toFixed(2)}m`);
  }
}
// v14 P2: 山脊层级（ridge_mid / ridge_far）—— 必须是 GLB、单 Empty 根、材质名 mat_*、包围盒与契约一致
for (const r of contract.ridges ?? []) {
  const f = resolve(TERR_DIR, r.file);
  ok(existsSync(f), `ridge exists: ${r.file}`);
  if (!existsSync(f)) continue;
  const { g } = parseGlb(f);
  let tris = 0, minY = Infinity, maxY = -Infinity;
  const matNames = new Set<string>();
  for (const m of g.materials ?? []) matNames.add(m.name || '');
  for (const m of g.meshes ?? []) for (const p of m.primitives ?? []) {
    const acc = g.accessors?.[p.attributes?.POSITION];
    if (!acc) continue;
    minY = Math.min(minY, acc.min[1]); maxY = Math.max(maxY, acc.max[1]);
    const idxAcc = p.indices != null ? g.accessors[p.indices] : null;
    tris += (idxAcc ? idxAcc.count : acc.count) / 3;
  }
  ok(tris <= 6000, `${r.file}: tris budget`, `tris=${Math.round(tris)}`);
  ok(Math.abs(minY - r.minY) <= 0.05 && Math.abs(maxY - r.maxY) <= 0.05, `${r.file}: bounds match contract`, `[${minY.toFixed(2)},${maxY.toFixed(2)}] vs [${r.minY},${r.maxY}]`);
  const root = g.nodes?.[g.scenes?.[g.scene ?? 0]?.nodes?.[0] ?? 0];
  ok(!!root && root.mesh == null, `${r.file}: single Empty root node`);
  ok(!!matNames.has('mat_rock') && !!matNames.has('mat_rock_snowcap'), `${r.file}: mat_rock / mat_rock_snowcap materials`, [...matNames].join(','));
}
console.log(fail ? `\n[v14-terrain] ${fail} CHECK(S) FAILED` : '\n[v14-terrain] ALL TERRAIN CHECKS PASSED');
process.exit(fail ? 1 : 0);