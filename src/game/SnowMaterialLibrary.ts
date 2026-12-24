/**
 * v14 P3 — 雪地 PBR 贴图库（Blender snow_bake.py 烘焙，5 章 × albedo/normal/roughness）
 * 文件：public/models/terrain/tex/snow_c{1..5}_{albedo,normal,rough}.png（1024²，周期无缝）
 * 运行时：地面材质 normalMap/roughnessMap + 路线雪堤 layoutSnowMat.map（albedo）
 * 无头测试/未预加载时返回 null → 调用方回退到旧程序化法线（零崩溃）。
 */
import * as THREE from 'three';

export interface SnowChapterMaps {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
}

const CHAPTERS = [1, 2, 3, 4, 5];
const maps = new Map<number, SnowChapterMaps>();
let loaded = false;

const BASE = `${import.meta.env?.BASE_URL ?? '/'}models/terrain/tex/`;

function loadTex(loader: THREE.TextureLoader, url: string, srgb: boolean): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(url, (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      resolve(tex);
    }, undefined, () => reject(new Error(`snow texture missing: ${url}`)));
  });
}

export async function preloadSnowMaterialLibrary(): Promise<void> {
  if (loaded) return;
  const loader = new THREE.TextureLoader();
  const tasks: Promise<void>[] = [];
  for (const ch of CHAPTERS) {
    const dir = `${BASE}snow_c${ch}_`;
    tasks.push(Promise.all([
      loadTex(loader, `${dir}albedo.png`, true),
      loadTex(loader, `${dir}normal.png`, false),
      loadTex(loader, `${dir}rough.png`, false),
    ]).then(([albedo, normal, rough]) => {
      // 地形 UV 0..1 覆盖 180m；14 次平铺 ≈ 12.8 m/周期，近景可读、远景不糊
      albedo.repeat.set(14, 14);
      normal.repeat.set(14, 14);
      rough.repeat.set(14, 14);
      maps.set(ch, { albedo, normal, rough });
    }));
  }
  const res = await Promise.allSettled(tasks);
  const bad = res.filter((r) => r.status === 'rejected');
  if (bad.length) console.error('[snow] preload partial failure:', bad.map((b: any) => b.reason?.message).join('; '));
  loaded = true;
}

export function getSnowChapterMaps(chapterId: number): SnowChapterMaps | null {
  return maps.get(chapterId) ?? null;
}

export function getSnowMaterialStats(): { loaded: boolean; chapters: number[] } {
  return { loaded, chapters: [...maps.keys()].sort() };
}

export function clearSnowMaterialLibrary(): void {
  maps.clear();
  loaded = false;
}