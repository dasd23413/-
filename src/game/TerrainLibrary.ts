import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { registerBootTask, finishBootTask, setBootTaskProgress } from './BootProgress';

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
/** 单个地形/山脊 GLB 的近似体积（MB），用于启动进度条权重 */
const TERRAIN_WEIGHT_MB = 0.29;

function toUrl(rel: string): string {
  // `?.` 兼容无 Vite 运行时（tsx 无头测试里 import.meta.env 为 undefined）
  const base = import.meta.env?.BASE_URL || '/';
  const clean = base.endsWith('/') ? base : base + '/';
  return clean + rel;
}

function parseGlb(buffer: ArrayBuffer): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', (gltf) => resolve(gltf), (err) => reject(err));
  });
}

/** 下载 GLB 并按 Content-Length 回调 0..1 进度（无长度信息时退化为整包读取）。 */
async function fetchBuffer(rel: string, onProgress?: (ratio: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(toUrl(rel));
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${rel}`);
  const totalBytes = Number(res.headers.get('content-length') || 0);
  if (!onProgress || !res.body || !totalBytes) {
    const buf = await res.arrayBuffer();
    onProgress?.(1);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      onProgress(Math.min(1, received / totalBytes));
    }
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}

/** 把 Blender 导出的地形网格转成 three 几何：世界矩阵烘进顶点 + 重算 UV 映射到动态雪地 canvas */
async function loadTerrain(skelId: string): Promise<void> {
  const taskId = `terrain:${skelId}`;
  const buf = await fetchBuffer(`models/terrain/${skelId}.glb`, (r) => setBootTaskProgress(taskId, r * 0.9));
  const gltf = await parseGlb(buf);
  gltf.scene.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  const mesh = meshes[0];
  if (!mesh) throw new Error(`terrain GLB ${skelId} has no mesh`);
  const src = mesh.geometry as THREE.BufferGeometry;
  const geo = src.clone();
  geo.applyMatrix4(mesh.matrixWorld);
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

  // v15 P9 修复 — Blender terrain_gen.py 导出的地形三角形绕序与法线整体朝下（实测平均 normal.y ≈ -0.96），
  // FrontSide 材质下整块地表被背面剔除：运行时只看到天空穹顶底色，雪地纹理/车辙/道路/投影全部不可见。
  // 这里检测法线朝向并翻转弯序 + 反转法线，使地表在正面可见且受光方向正确（幂等：已是正面则不动）。
  const nrm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (nrm) {
    let avgNy = 0;
    for (let i = 0; i < nrm.count; i++) avgNy += nrm.getY(i);
    avgNy /= Math.max(1, nrm.count);
    if (avgNy < 0) {
      if (geo.index) {
        const idx = geo.index as THREE.BufferAttribute;
        const arr = idx.array as Uint16Array | Uint32Array;
        for (let i = 0; i + 2 < arr.length; i += 3) {
          const t = arr[i + 1];
          arr[i + 1] = arr[i + 2];
          arr[i + 2] = t;
        }
        idx.needsUpdate = true;
      }
      for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, nrm.getX(i), -nrm.getY(i), nrm.getZ(i));
      nrm.needsUpdate = true;
    }
  } else {
    geo.computeVertexNormals();
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  terrainCache.set(skelId, geo);
}

async function loadRidge(key: RidgeKey): Promise<void> {
  const taskId = `ridge:${key}`;
  const buf = await fetchBuffer(RIDGE_MODELS[key], (r) => setBootTaskProgress(taskId, r * 0.9));
  const gltf = await parseGlb(buf);
  const g = new THREE.Group();
  g.name = `ridge_${key}`;
  g.add(gltf.scene);
  ridgeCache.set(key, g);
}

export interface TerrainPreloadOptions {
  /** 只加载这些地形骨架（默认全部 14 套）。用于按章节懒加载。 */
  skelIds?: readonly string[];
  /** 是否同时加载双层山脊（默认 true） */
  ridges?: boolean;
}

/**
 * v15 P11 — 按需加载：启动只加载第 1 章的 2–3 套骨架，其余章节进入关卡前由 ensureChapterAssets() 增量补齐。
 * 幂等：已缓存的骨架 / 山脊直接跳过，进度条任务 id 复用（已完成的 id 不会重复计入分母）。
 */
export async function preloadTerrainLibrary(opts: TerrainPreloadOptions = {}): Promise<void> {
  const skelIds = (opts.skelIds ?? TERRAIN_SKELETON_IDS).filter((id) => !terrainCache.has(id));
  const ridgeKeys = (opts.ridges === false ? [] : (Object.keys(RIDGE_MODELS) as RidgeKey[])).filter((k) => !ridgeCache.has(k));
  const tasks: Promise<void>[] = [];
  // 先同步注册本次要加载的全部任务，保证进度条分母从第一帧起就完整
  for (const id of skelIds) registerBootTask(`terrain:${id}`, TERRAIN_WEIGHT_MB);
  for (const key of ridgeKeys) registerBootTask(`ridge:${key}`, TERRAIN_WEIGHT_MB);
  for (const id of skelIds) {
    tasks.push(
      loadTerrain(id)
        .then(() => { loadedCount++; }, (err) => { failedCount++; console.error(`[terrain] load failed ${id}`, err); })
        .finally(() => finishBootTask(`terrain:${id}`)),
    );
  }
  for (const key of ridgeKeys) {
    tasks.push(
      loadRidge(key)
        .then(() => { loadedCount++; }, (err) => { failedCount++; console.error(`[terrain] load failed ridge ${key}`, err); })
        .finally(() => finishBootTask(`ridge:${key}`)),
    );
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