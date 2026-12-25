/**
 * v14 P3 — 雪地 PBR 贴图库（Blender snow_bake.py 烘焙，5 章 × albedo/normal/roughness）
 * 文件：public/models/terrain/tex/snow_c{1..5}_{albedo,normal,rough}.webp（1024²，周期无缝）
 *   v15 P10：运行时产物由 PNG 改为 WebP（normal 无损、albedo/rough q92），15 张共 10.59MB → 2.26MB；
 *   PNG 源在 tools/blender/snow_tex_src/，转换脚本 tools/snow_tex_to_webp.mjs。
 * 运行时：地面材质 normalMap/roughnessMap + 路线雪堤 layoutSnowMat.map（albedo）
 * 无头测试/未预加载时返回 null → 调用方回退到旧程序化法线（零崩溃）。
 */
import * as THREE from 'three';
import { registerBootTask, finishBootTask, setBootTaskProgress } from './BootProgress';

export interface SnowChapterMaps {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
}

const CHAPTERS = [1, 2, 3, 4, 5];
const TEX_KINDS = ['albedo', 'normal', 'rough'] as const;
/** 各贴图 WebP 产物的近似体积（MB），用于启动进度条权重 */
const TEX_WEIGHT_MB: Record<(typeof TEX_KINDS)[number], number> = { albedo: 0.025, normal: 0.4, rough: 0.033 };
const maps = new Map<number, SnowChapterMaps>();
let loaded = false;

const BASE = `${import.meta.env?.BASE_URL ?? '/'}models/terrain/tex/`;

function loadTex(loader: THREE.TextureLoader, url: string, srgb: boolean, taskId: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    loader.load(url, (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      resolve(tex);
    }, (ev) => {
      if (ev.lengthComputable && ev.total > 0) setBootTaskProgress(taskId, (ev.loaded / ev.total) * 0.95);
    }, () => reject(new Error(`snow texture missing: ${url}`)));
  });
}

/**
 * v15 P11 — 按章节加载（默认一次性加载 5 章，测试/全量模式用）。
 * 启动只加载当前章节的 3 张贴图，其余章节由 ensureChapterAssets() 在进关卡前增量补齐；已加载的章节跳过。
 */
export async function preloadSnowMaterialLibrary(chapters: readonly number[] = CHAPTERS): Promise<void> {
  const todo = chapters.filter((ch) => !maps.has(ch));
  if (!todo.length) {
    if (CHAPTERS.every((ch) => maps.has(ch))) loaded = true;
    return;
  }
  const loader = new THREE.TextureLoader();
  const tasks: Promise<void>[] = [];
  // 先同步注册本次要加载的全部任务，保证进度条分母从第一帧起就完整
  for (const ch of todo) {
    for (const kind of TEX_KINDS) registerBootTask(`snow:${ch}:${kind}`, TEX_WEIGHT_MB[kind]);
  }
  for (const ch of todo) {
    const dir = `${BASE}snow_c${ch}_`;
    const load = (kind: (typeof TEX_KINDS)[number], srgb: boolean) => {
      const taskId = `snow:${ch}:${kind}`;
      return loadTex(loader, `${dir}${kind}.webp`, srgb, taskId).finally(() => finishBootTask(taskId));
    };
    tasks.push(Promise.all([
      load('albedo', true),
      load('normal', false),
      load('rough', false),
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
  if (bad.length) console.error('[snow] preload partial failure:', bad.map((b) => (b.status === 'rejected' ? b.reason?.message : '')).join('; '));
  if (CHAPTERS.every((ch) => maps.has(ch))) loaded = true;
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