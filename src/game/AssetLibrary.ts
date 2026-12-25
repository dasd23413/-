/**
 * v14 P4 — 环境资产库（Blender env_pack.py 导出的 public/models/env/env_*.glb）
 * 每个 GLB：单 Empty 根 + 一个按材质分 primitive 的 Mesh；这里拆成 { geometry, materialName } 部件，
 * 供运行时按材质名重绑章节材质并做 InstancedMesh 实例化。
 * 未预加载（无头测试）时返回 null → 调用方回退到旧程序化几何。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { registerBootTask, finishBootTask, setBootTaskProgress } from './BootProgress';

export const ENV_ASSET_NAMES = [
  'env_tree_spruce_a', 'env_tree_spruce_b', 'env_tree_spruce_c', 'env_tree_dead', 'env_bush_snow',
  'env_rock_a', 'env_rock_b', 'env_rock_c', 'env_snow_mound_a', 'env_snow_mound_b',
  'env_cabin_a', 'env_lookout_tower', 'env_cable_tower', 'env_utility_pole', 'env_bridge_wood',
  'env_wreck_sedan', 'env_wreck_suv', 'env_wreck_van', 'env_wreck_truck',
  'env_barricade', 'env_signpost', 'env_crate', 'env_barrel',
] as const;

export interface EnvPart {
  geometry: THREE.BufferGeometry;
  materialName: string;
  nodeName: string;
}

const parts = new Map<string, EnvPart[]>();
let loaded = false;
/** 单个环境 GLB 的近似体积（MB），用于启动进度条权重 */
const ENV_WEIGHT_MB = 0.05;

export async function preloadEnvAssets(): Promise<void> {
  if (loaded) return;
  const loader = new GLTFLoader();
  // `?.` 兼容无 Vite 运行时（tsx 无头测试里 import.meta.env 为 undefined）
  const base = `${import.meta.env?.BASE_URL || '/'}models/env/`;
  // 先同步注册全部任务，保证进度条分母从第一帧起就完整
  for (const name of ENV_ASSET_NAMES) registerBootTask(`env:${name}`, ENV_WEIGHT_MB);
  const results = await Promise.allSettled(ENV_ASSET_NAMES.map(async (name) => {
    const taskId = `env:${name}`;
    try {
      const gltf = await loader.loadAsync(`${base}${name}.glb`, (ev: ProgressEvent<EventTarget>) => {
        if (ev.lengthComputable && ev.total > 0) setBootTaskProgress(taskId, (ev.loaded / ev.total) * 0.9);
      });
      const list: EnvPart[] = [];
      gltf.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mesh = o;
        // 多 primitive 的 Mesh 在 GLTFLoader 中会拆成多个 Mesh（材质名各自保留）
        const mat = mesh.material;
        const matName = (Array.isArray(mat) ? mat[0]?.name : mat?.name) || '';
        list.push({ geometry: mesh.geometry as THREE.BufferGeometry, materialName: matName, nodeName: mesh.name || '' });
      });
      if (list.length === 0) throw new Error(`no mesh in ${name}.glb`);
      parts.set(name, list);
    } finally {
      finishBootTask(taskId);
    }
  }));
  const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
  if (failed.length) console.error('[env] preload failures:', failed.map((f) => f.reason?.message).join('; '));
  loaded = true;
}

export function getEnvParts(name: string): EnvPart[] | null {
  return parts.get(name) ?? null;
}

/** v14 P4b: GLB 内的 `<asset>__lod` 低模节点（远景/路边大量实例用），没有 LOD 节点时回退主体 */
export function getEnvLodParts(name: string): EnvPart[] | null {
  const all = parts.get(name);
  if (!all) return null;
  const lod = all.filter((p) => p.nodeName.includes('__lod'));
  return lod.length ? lod : all;
}

export function hasEnvAssets(): boolean {
  return parts.size > 0;
}

export function getEnvAssetStats(): { loaded: boolean; count: number; names: string[] } {
  return { loaded, count: parts.size, names: [...parts.keys()].sort() };
}

export function clearEnvAssets(): void {
  parts.clear();
  loaded = false;
}