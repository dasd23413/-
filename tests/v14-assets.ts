/**
 * v14 P0 skeleton — env GLB contract checker (see docs/model-spec.md §7–§10).
 * Pure Node GLB JSON-chunk parser (no three.js / no WebGL needed).
 * Run: npx tsx tests/v14-assets.ts
 *
 * Status at P0: asset list empty -> prints PENDING and exits 0.
 * Once `public/models/env/*.glb` exist, every file is validated against envRules and a missing
 * required asset is flagged (not a silent pass).
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, basename } from 'node:path';

const ENV_DIR = resolve('public/models/env');

const MATERIAL_WHITELIST = new Set([
  'mat_snow_ground', 'mat_rock', 'mat_rock_snowcap', 'mat_bark', 'mat_needle', 'mat_needle_deep',
  'mat_needle_cap', 'mat_wood_plank', 'mat_wood_log', 'mat_roof_snow', 'mat_metal_painted',
  'mat_metal_rust', 'mat_warning_stripe', 'mat_glass_warm', 'mat_glass_cold', 'mat_light_amber',
  'mat_light_red', 'mat_wreck_paint', 'mat_rubber', 'mat_chrome',
]);

type Rule = { prefix: string; minTris: number; maxTris: number; minH: number; maxH: number };
// [minTris, maxTris, minHeight, maxHeight] per docs/model-spec.md §9
const RULES: Rule[] = [
  { prefix: 'env_tree_spruce', minTris: 900, maxTris: 1600, minH: 6, maxH: 11 },
  { prefix: 'env_tree_dead', minTris: 500, maxTris: 900, minH: 5, maxH: 8 },
  { prefix: 'env_bush_snow', minTris: 250, maxTris: 500, minH: 0.8, maxH: 1.6 },
  { prefix: 'env_rock', minTris: 300, maxTris: 900, minH: 0.8, maxH: 3.2 },
  { prefix: 'env_snow_mound', minTris: 250, maxTris: 600, minH: 0.6, maxH: 2.2 },
  { prefix: 'env_cabin', minTris: 1500, maxTris: 3000, minH: 4, maxH: 6 },
  { prefix: 'env_lookout_tower', minTris: 1800, maxTris: 3200, minH: 9, maxH: 11 },
  { prefix: 'env_cable_tower', minTris: 1400, maxTris: 2600, minH: 10, maxH: 13 },
  { prefix: 'env_utility_pole', minTris: 300, maxTris: 600, minH: 7, maxH: 8 },
  { prefix: 'env_bridge_wood', minTris: 1600, maxTris: 2800, minH: 2, maxH: 6 },
  { prefix: 'env_wreck', minTris: 1200, maxTris: 2600, minH: 1.2, maxH: 3.6 },
  { prefix: 'env_barricade', minTris: 200, maxTris: 500, minH: 1.0, maxH: 1.8 },
  { prefix: 'env_signpost', minTris: 200, maxTris: 500, minH: 1.0, maxH: 1.8 },
  { prefix: 'env_crate', minTris: 150, maxTris: 350, minH: 0.6, maxH: 0.9 },
  { prefix: 'env_barrel', minTris: 150, maxTris: 350, minH: 0.6, maxH: 0.9 },
];

const REQUIRED = [
  'env_tree_spruce_a', 'env_tree_spruce_b', 'env_tree_spruce_c', 'env_tree_dead', 'env_bush_snow',
  'env_rock_a', 'env_rock_b', 'env_rock_c', 'env_snow_mound_a', 'env_snow_mound_b',
  'env_cabin_a', 'env_lookout_tower', 'env_cable_tower', 'env_utility_pole', 'env_bridge_wood',
  'env_barricade', 'env_signpost', 'env_crate', 'env_barrel',
];

type GlbJson = { scene?: number; nodes?: any[]; meshes?: any[]; materials?: any[]; accessors?: any[]; scenes?: any[] };

function parseGlb(file: string): GlbJson {
  const buf = readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB (bad magic)');
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error('first chunk is not JSON');
  return JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
}

function triangles(g: GlbJson): number {
  let n = 0;
  for (const m of g.meshes ?? []) for (const p of m.primitives ?? []) {
    const mode = p.mode ?? 4;
    if (mode !== 4) continue;
    if (p.indices != null) n += (g.accessors?.[p.indices]?.count ?? 0) / 3;
    else n += (g.accessors?.[p.attributes?.POSITION]?.count ?? 0) / 3;
  }
  return Math.round(n);
}

function bounds(g: GlbJson): { minY: number; maxY: number; minX: number; maxX: number; minZ: number; maxZ: number } {
  const b = { minY: Infinity, maxY: -Infinity, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const m of g.meshes ?? []) for (const p of m.primitives ?? []) {
    const a = g.accessors?.[p.attributes?.POSITION];
    if (!a?.min || !a?.max) continue;
    b.minX = Math.min(b.minX, a.min[0]); b.maxX = Math.max(b.maxX, a.max[0]);
    b.minY = Math.min(b.minY, a.min[1]); b.maxY = Math.max(b.maxY, a.max[1]);
    b.minZ = Math.min(b.minZ, a.min[2]); b.maxZ = Math.max(b.maxZ, a.max[2]);
  }
  return b;
}

let fail = 0;
const ok = (cond: boolean, name: string, extra = '') => {
  if (!cond) fail++;
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
};

const files = existsSync(ENV_DIR) ? readdirSync(ENV_DIR).filter((f) => f.toLowerCase().endsWith('.glb')) : [];
if (!files.length) {
  console.log('[v14-assets] PENDING — 0 GLB in public/models/env (P4 target). Contract rules loaded:', RULES.length);
  process.exit(0);
}

const present = new Set<string>();
for (const f of files) {
  const name = basename(f, '.glb');
  present.add(name);
  const g = parseGlb(resolve(ENV_DIR, f));
  const tris = triangles(g);
  const b = bounds(g);
  const h = b.maxY - b.minY;
  const rule = RULES.find((r) => name.startsWith(r.prefix));
  ok(!!rule, `${name}: has a contract rule`);
  if (!rule) continue;
  ok(tris >= rule.minTris && tris <= rule.maxTris, `${name}: tris in budget`, `tris=${tris} [${rule.minTris}..${rule.maxTris}]`);
  ok(h >= rule.minH && h <= rule.maxH, `${name}: height in range`, `h=${h.toFixed(2)}m [${rule.minH}..${rule.maxH}]`);
  ok(Math.abs(b.minY) <= 0.05, `${name}: origin at ground contact`, `minY=${b.minY.toFixed(3)}`);
  const root = g.nodes?.[g.scenes?.[g.scene ?? 0]?.nodes?.[0] ?? 0];
  ok(!!root && root.mesh == null, `${name}: single Empty root node`);
  const mats: string[] = (g.materials ?? []).map((m: any) => m.name).filter(Boolean);
  ok(mats.length > 0 && mats.every((m) => MATERIAL_WHITELIST.has(m)), `${name}: materials in whitelist`, mats.join(','));
}
for (const req of REQUIRED) ok(present.has(req), `required asset present: ${req}`);
console.log(fail ? `\n[v14-assets] ${fail} CHECK(S) FAILED` : '\n[v14-assets] ALL ASSET CHECKS PASSED');
process.exit(fail ? 1 : 0);