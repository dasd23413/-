/**
 * v15 P11 — 按章节懒加载入口
 *
 * 启动（main.tsx）只预加载第 1 章：3 套地形骨架 + 1 套雪地贴图 + 双层山脊 + 公共车辆/环境资产。
 * 玩家第一次进入其他章节的关卡前，App 调 ensureChapterAssets(chapterId) 增量补齐该章的
 * 地形骨架 GLB 与雪地贴图（复用 BootProgress 任务权重，已加载的不会重复下载）。
 * 之后同一章节再进关卡走同步快路径（isChapterAssetsReady === true）。
 */
import { CHAPTERS, getLevelById } from './levels';
import { getLevelLayout } from './layouts';
import { getTerrainGeometry, preloadTerrainLibrary } from './TerrainLibrary';
import { getSnowChapterMaps, preloadSnowMaterialLibrary } from './SnowMaterialLibrary';

/** 启动预加载的章节（第 1 章，新存档默认所在章节） */
export const BOOT_CHAPTER_ID = 1;

const pending = new Map<number, Promise<void>>();

/** 章节 → 该章 20 关里用到的不重复地形骨架 id 列表 */
export function terrainIdsForChapter(chapterId: number): string[] {
  const ch = CHAPTERS.find((c) => c.id === chapterId);
  if (!ch) return [];
  const ids = new Set<string>();
  for (const levelId of ch.levelIds) {
    ids.add(getLevelLayout(getLevelById(levelId).id).skeletonId);
  }
  return [...ids];
}

/** 该章地形 + 雪地贴图是否已全部在内存缓存里（同步可判定） */
export function isChapterAssetsReady(chapterId: number): boolean {
  if (!getSnowChapterMaps(chapterId)) return false;
  return terrainIdsForChapter(chapterId).every((id) => !!getTerrainGeometry(id));
}

/** 启动预加载：只加载第 1 章的地形骨架 + 雪地贴图（山脊两层共用，一并加载） */
export function preloadBootChapterAssets(): Promise<void> {
  return Promise.all([
    preloadTerrainLibrary({ skelIds: terrainIdsForChapter(BOOT_CHAPTER_ID) }),
    preloadSnowMaterialLibrary([BOOT_CHAPTER_ID]),
  ]).then(() => undefined);
}

/** 进入某章节关卡前调用：确保该章地形 + 雪地贴图就绪；并发调用复用同一个 Promise，失败会清掉缓存以便重试 */
export function ensureChapterAssets(chapterId: number): Promise<void> {
  if (isChapterAssetsReady(chapterId)) return Promise.resolve();
  const inflight = pending.get(chapterId);
  if (inflight) return inflight;
  const p = Promise.all([
    preloadTerrainLibrary({ skelIds: terrainIdsForChapter(chapterId), ridges: false }),
    preloadSnowMaterialLibrary([chapterId]),
  ])
    .then(() => undefined)
    .finally(() => {
      pending.delete(chapterId);
    });
  pending.set(chapterId, p);
  return p;
}