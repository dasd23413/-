/**
 * v14 P4 — 环境资产库（Blender env_pack.py 导出的 public/models/env/env_*.glb）
 * 每个 GLB：单 Empty 根 + 一个按材质分 primitive 的 Mesh；这里拆成 { geometry, materialName } 部件，
 * 供运行时按材质名重绑章节材质并做 InstancedMesh 实例化。
 * 未预加载（无头测试）时返回 null → 调用方回退到旧程序化几何。
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

export async function preloadEnvAssets(): Promise<void> {
  if (loaded) return;
  const loader = new GLTFLoader();
  const base = `${(import.meta as any).env?.BASE_URL || '/'}models/env/`;
  const results = await Promise.allSettled(ENV_ASSET_NAMES.map(async (name) => {
    const gltf: any = await loader.loadAsync(`${base}${name}.glb`);
    const list: EnvPart[] = [];
    gltf.scene.traverse((o: any) => {
      if (!o.isMesh || !o.geometry) return;
      // 多 primitive 的 Mesh 在 GLTFLoader 中会拆成多个 Mesh（材质名各自保留）
      const matName = (Array.isArray(o.material) ? o.material[0]?.name : o.material?.name) || '';
      list.push({ geometry: o.geometry as THREE.BufferGeometry, materialName: matName, nodeName: o.name || '' });
    });
    if (list.length === 0) throw new Error(`no mesh in ${name}.glb`);
    parts.set(name, list);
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