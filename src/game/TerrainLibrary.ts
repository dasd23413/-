import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * v14 P2 — 地形 / 山脊资产库（Blender terrain_gen.py 导出的 GLB）
 *  · 14 套骨架地形：models/terrain/<skeleton>.glb（节点 terrain__ground）
 *  · 双层山脊：models/terrain/ridge_mid.glb / ridge_far.glb
 * preloadTerrainLibrary() 在 main.tsx 首帧前 await，之后 RescueWorld 同步取用。
 */
export const TERRAIN_SKELETON_IDS = [
  'pine_wide', 'pine_village', 'pine_slope',
  'pass_cliff', 'pass_valley', 'pass_lake',
  'forest_narrow', 'forest_deadfall', 'forest_glade',
  'ridge_crest', 'ridge_pass', 'ridge_gondola',
  'summit_plateau', 'summit_gondola',
] as const;

export const RIDGE_MODELS = {
  mid: 'models/terrain/ridge_mid.glb',
  far: 'models/terrain/ridge_far.glb',
} as const;
export type RidgeKey = keyof typeof RIDGE_MODELS;

const WORLD_SIZE = 180;
const HALF = WORLD_SIZE / 2;

const terrainCache = new Map<string, THREE.BufferGeometry>();
const ridgeCache = new Map<RidgeKey, THREE.Group>();
const loader = new GLTFLoader();
let loadedCount = 0;
let failedCount = 0;

function toUrl(rel: string): string {
  const base = (import.meta as any).env?.BASE_URL || '/';
  const clean = base.endsWith('/') ? base : base + '/';
  return clean + rel;
}

function parseGlb(buffer: ArrayBuffer): Promise<any> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', (gltf) => resolve(gltf), (err) => reject(err));
  });
}

async function fetchBuffer(rel: string): Promise<ArrayBuffer> {
  const res = await fetch(toUrl(rel));
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${rel}`);
  return await res.arrayBuffer();
}

/** 把 Blender 导出的地形网格转成 three 几何：世界矩阵烘进顶点 + 重算 UV 映射到动态雪地 canvas */
async function loadTerrain(skelId: string): Promise<void> {
  const buf = await fetchBuffer(`models/terrain/${skelId}.glb`);
  const gltf = await parseGlb(buf);
  gltf.scene.updateMatrixWorld(true);
  let mesh: THREE.Mesh | null = null;
  gltf.scene.traverse((o: any) => {
    if (!mesh && o.isMesh) mesh = o as THREE.Mesh;
  });
  if (!mesh) throw new Error(`terrain GLB ${skelId} has no mesh`);
  const src = (mesh as THREE.Mesh).geometry as THREE.BufferGeometry;
  const geo = src.clone();
  geo.applyMatrix4((mesh as THREE.Mesh).matrixWorld);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv[i * 2] = (x + HALF) / WORLD_SIZE;
    // CanvasTexture flipY：canvas 顶部 (cy=0) 对应 v=1，而 cy 随 world z 增大
    uv[i * 2 + 1] = 1 - (z + HALF) / WORLD_SIZE;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  terrainCache.set(skelId, geo);
}

async function loadRidge(key: RidgeKey): Promise<void> {
  const buf = await fetchBuffer(RIDGE_MODELS[key]);
  const gltf = await parseGlb(buf);
  const g = new THREE.Group();
  g.name = `ridge_${key}`;
  g.add(gltf.scene);
  ridgeCache.set(key, g);
}

export async function preloadTerrainLibrary(): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const id of TERRAIN_SKELETON_IDS) {
    tasks.push(loadTerrain(id).then(() => { loadedCount++; }, (err) => { failedCount++; console.error(`[terrain] load failed ${id}`, err); }));
  }
  for (const key of Object.keys(RIDGE_MODELS) as RidgeKey[]) {
    tasks.push(loadRidge(key).then(() => { loadedCount++; }, (err) => { failedCount++; console.error(`[terrain] load failed ridge ${key}`, err); }));
  }
  await Promise.all(tasks);
}

export function getTerrainGeometry(skelId: string): THREE.BufferGeometry | null {
  return terrainCache.get(skelId) || null;
}

export function isCachedTerrainGeometry(geo: THREE.BufferGeometry): boolean {
  for (const g of terrainCache.values()) if (g === geo) return true;
  return false;
}

/** 返回山脊场景克隆（几何共享；材质由 RescueWorld 按 mat_rock / mat_rock_snowcap 重绑章节色） */
export function getRidgeScene(key: RidgeKey): THREE.Group | null {
  const src = ridgeCache.get(key);
  return src ? (src.clone(true) as THREE.Group) : null;
}

export function getTerrainLibraryStats(): { terrains: number; ridges: number; loaded: number; failed: number } {
  return { terrains: terrainCache.size, ridges: ridgeCache.size, loaded: loadedCount, failed: failedCount };
}

export function clearTerrainLibrary(): void {
  terrainCache.clear();
  ridgeCache.clear();
  loadedCount = 0;
  failedCount = 0;
}