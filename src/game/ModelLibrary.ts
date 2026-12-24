import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * GLB asset registry (v9 modeling pipeline).
 * Assets live in /public/models/** and are authored in Blender (tools/blender/*.py).
 * preloadModels() must resolve before the game creates rigs; rigs then clone the cached
 * prototype synchronously and re-bind materials by their GLB material name.
 */
export const MODEL_FILES: Record<string, string> = {
  'vehicles/snowplow': 'models/vehicles/snowplow.glb',
  'vehicles/tow_truck': 'models/vehicles/tow_truck.glb',
  'vehicles/tracked_rover': 'models/vehicles/tracked_rover.glb',
  'vehicles/snowmobile': 'models/vehicles/snowmobile.glb',
  'upgrades/winch': 'models/upgrades/winch.glb',
  'upgrades/engine': 'models/upgrades/engine.glb',
  'upgrades/sensor': 'models/upgrades/sensor.glb',
  'upgrades/blade_wings': 'models/upgrades/blade_wings.glb',
  'characters/rescue_worker': 'models/characters/rescue_worker.glb',
  'characters/stranded_person': 'models/characters/stranded_person.glb',
  'equipment/heavy_winch': 'models/equipment/equip_heavy_winch.glb',
  'equipment/snow_chains': 'models/equipment/equip_snow_chains.glb',
  'equipment/tow_strap': 'models/equipment/equip_tow_strap.glb',
  'equipment/search_light': 'models/equipment/equip_search_light.glb',
  'equipment/repair_kit': 'models/equipment/equip_repair_kit.glb',
  'equipment/medical_kit': 'models/equipment/equip_medical_kit.glb',
  'equipment/stretcher': 'models/equipment/equip_stretcher.glb',
};

export interface CachedModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const cache = new Map<string, CachedModel>();
const loader = new GLTFLoader();

function toUrl(rel: string): string {
  const base = (import.meta as any).env?.BASE_URL || '/';
  const clean = base.endsWith('/') ? base : base + '/';
  return clean + rel;
}

export function registerModelFromBuffer(key: string, buffer: ArrayBuffer): Promise<void> {
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', (gltf) => {
      cache.set(key, { scene: gltf.scene, animations: gltf.animations || [] });
      resolve();
    }, (err) => reject(err));
  });
}

export async function preloadModels(keys?: string[]): Promise<void> {
  const list = keys || Object.keys(MODEL_FILES);
  await Promise.all(list.map(async (key) => {
    if (cache.has(key)) return;
    const rel = MODEL_FILES[key];
    if (!rel) throw new Error(`Unknown model key: ${key}`);
    const res = await fetch(toUrl(rel));
    if (!res.ok) throw new Error(`Failed to load model ${key}: HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    await registerModelFromBuffer(key, buf);
  }));
}

export function hasModel(key: string): boolean {
  return cache.has(key);
}

/** Clone a cached static model prototype (geometry stays shared; materials are re-bound by the rig). */
export function cloneModel(key: string): THREE.Group | null {
  const src = cache.get(key);
  if (!src) return null;
  return src.scene.clone(true);
}

/** Clone a skinned model (skeleton-aware) — used for characters with an Armature. */
export function cloneSkinned(key: string): THREE.Group | null {
  const src = cache.get(key);
  if (!src) return null;
  return SkeletonUtils.clone(src.scene) as THREE.Group;
}

/** Animation clips bundled inside a cached GLB (e.g. Idle / Walk / AttachHook ...). */
export function getModelAnimations(key: string): THREE.AnimationClip[] {
  const src = cache.get(key);
  return src ? src.animations : [];
}

/** Clone a single named node out of a cached model prototype (e.g. `winch_lv4`, `engine_lv3`, `blade_wings_lv5`).
 *  Result is detached (identity local transform, visible) so it can be parented to a rig anchor group. */
export function cloneNode(key: string, nodeName: string): THREE.Object3D | null {
  const src = cache.get(key);
  if (!src) return null;
  const n = src.scene.getObjectByName(nodeName);
  if (!n) return null;
  const c = n.clone(true);
  c.position.set(0, 0, 0);
  c.rotation.set(0, 0, 0);
  c.scale.set(1, 1, 1);
  c.visible = true;
  return c;
}

/** Names of nodes inside a cached model (used by tests/tooling). */
export function listModelNodes(key: string): string[] {
  const src = cache.get(key);
  const out: string[] = [];
  if (src) src.scene.traverse((o) => { if (o.name) out.push(o.name); });
  return out;
}

export function clearModels(): void {
  cache.clear();
}