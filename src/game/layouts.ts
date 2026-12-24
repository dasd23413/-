import { LevelDefinition, VehicleId } from './types';
import { LEVELS } from './levels';

/**
 * v11 P3 — 环境与关卡全盘：
 *  · 14 套地形骨架（每章 2–3 套）
 *  · 20 关各自的车辙路线（route）、事件区 / 终点区、地标、道具、天气参数
 *  · 路程目标区间：Ch1 200–300 / Ch2 260–380 / Ch3 300–440 / Ch4 350–500 / Ch5 400–520 m
 *  · 全确定性（无 Math.random），可被 tests/v11-p3-layout.ts 断言
 */

export type SkeletonId =
  | 'pine_wide' | 'pine_village' | 'pine_slope'
  | 'pass_cliff' | 'pass_valley' | 'pass_lake'
  | 'forest_narrow' | 'forest_deadfall' | 'forest_glade'
  | 'ridge_crest' | 'ridge_pass' | 'ridge_gondola'
  | 'summit_plateau' | 'summit_gondola';

export type LandmarkKind =
  | 'arch' | 'cabin' | 'gondola' | 'ice_rink' | 'signpost' | 'beacon'
  | 'ruin' | 'shrine' | 'cairn' | 'flag_gate' | 'radio_mast';

export type PropKind = 'pine' | 'snow_wall' | 'stake' | 'flag';

export interface TerrainSkeleton {
  id: SkeletonId;
  chapterId: number;
  label: string;
  /** 车辙压实雪道宽度（米） */
  roadWidth: number;
  /** 地形起伏幅度（米，0 = 完全平坦） */
  hillAmp: number;
  hillFreq: number;
  hillPhase: number;
  /** 骨架级候选锚点（道路/开阔地坐标，用于把路线拉长成环） */
  anchors: [number, number][];
  landmarks: LandmarkKind[];
  /** 沿路松树密度 0..1 */
  treeDensity: number;
  snowWallHeight: number;
}

export interface LayoutArea { kind: 'start' | 'event' | 'end'; name: string; x: number; z: number; radius: number }
export interface LayoutLandmark { kind: LandmarkKind; x: number; z: number; yaw: number; scale: number }
export interface LayoutProp { kind: PropKind; x: number; z: number; scale: number; yaw: number }
export interface LayoutWeather { fogDensityMul: number; snowDepthAdd: number; windMul: number }

export interface LevelLayout {
  levelId: number;
  chapterId: number;
  skeletonId: SkeletonId;
  route: [number, number][];
  routeLengthM: number;
  roadWidth: number;
  areas: LayoutArea[];
  landmarks: LayoutLandmark[];
  props: LayoutProp[];
  weather: LayoutWeather;
  snowDepth: number;
}

export const ROUTE_BANDS: Record<number, [number, number]> = {
  1: [200, 300],
  2: [260, 380],
  3: [300, 440],
  4: [350, 500],
  5: [400, 520],
};

export const SKELETONS: TerrainSkeleton[] = [
  // ---- Chapter 1 · Pine Valley 小镇初雪 ----
  {
    id: 'pine_wide', chapterId: 1, label: '宽谷雪原', roadWidth: 10, hillAmp: 0, hillFreq: 0.05, hillPhase: 0.4,
    anchors: [[-30, 34], [-10, 34], [16, 30], [26, 14], [4, -12], [-20, -18]],
    landmarks: ['arch', 'signpost', 'cabin'], treeDensity: 0.45, snowWallHeight: 0.55,
  },
  {
    id: 'pine_village', chapterId: 1, label: '小镇环路', roadWidth: 9, hillAmp: 0.28, hillFreq: 0.06, hillPhase: 1.1,
    anchors: [[-38, 26], [-10, 34], [18, 28], [28, 12], [10, -12], [-12, -16]],
    landmarks: ['signpost', 'cabin', 'shrine'], treeDensity: 0.55, snowWallHeight: 0.65,
  },
  {
    id: 'pine_slope', chapterId: 1, label: '缓坡林道', roadWidth: 8.5, hillAmp: 0.45, hillFreq: 0.055, hillPhase: 2.2,
    anchors: [[-42, 6], [-26, -16], [-6, -20], [14, -14], [28, 4], [20, 24]],
    landmarks: ['beacon', 'signpost', 'shrine'], treeDensity: 0.75, snowWallHeight: 0.8,
  },
  // ---- Chapter 2 · Frozen Pass 冰封山路 ----
  {
    id: 'pass_cliff', chapterId: 2, label: '悬崖挂壁', roadWidth: 8.5, hillAmp: 0.65, hillFreq: 0.052, hillPhase: 0.9,
    anchors: [[12, -12], [16, -26], [0, -28], [-18, -28], [-12, -38], [-22, -14]],
    landmarks: ['cairn', 'beacon', 'signpost'], treeDensity: 0.55, snowWallHeight: 1.05,
  },
  {
    id: 'pass_valley', chapterId: 2, label: '山谷冰溪', roadWidth: 9.5, hillAmp: 0.5, hillFreq: 0.048, hillPhase: 1.7,
    anchors: [[14, 12], [26, 16], [40, 20], [38, 32], [20, 34], [4, 22]],
    landmarks: ['arch', 'cabin', 'beacon'], treeDensity: 0.6, snowWallHeight: 0.85,
  },
  {
    id: 'pass_lake', chapterId: 2, label: '冰湖岸线', roadWidth: 9, hillAmp: 0.4, hillFreq: 0.05, hillPhase: 2.6,
    anchors: [[12, 20], [28, 18], [44, 18], [56, 30], [40, 34], [24, 8]],
    landmarks: ['ice_rink', 'beacon', 'signpost'], treeDensity: 0.4, snowWallHeight: 0.7,
  },
  // ---- Chapter 3 · Deep Forest 深雪森林 ----
  {
    id: 'forest_narrow', chapterId: 3, label: '窄林道', roadWidth: 7.5, hillAmp: 0.55, hillFreq: 0.06, hillPhase: 0.3,
    anchors: [[-2, -14], [-18, -22], [-32, -26], [-44, -34], [-54, -42], [-28, -40]],
    landmarks: ['cairn', 'signpost', 'shrine'], treeDensity: 1.0, snowWallHeight: 1.15,
  },
  {
    id: 'forest_deadfall', chapterId: 3, label: '倒木林间', roadWidth: 8, hillAmp: 0.6, hillFreq: 0.058, hillPhase: 1.4,
    anchors: [[-8, -14], [-24, -18], [-40, -26], [-54, -42], [-36, -42], [-18, -34]],
    landmarks: ['ruin', 'cairn', 'shrine'], treeDensity: 0.95, snowWallHeight: 1.05,
  },
  {
    id: 'forest_glade', chapterId: 3, label: '林间空地', roadWidth: 8.5, hillAmp: 0.42, hillFreq: 0.05, hillPhase: 2.5,
    anchors: [[-24, 8], [-38, -6], [-46, -22], [-34, -42], [-16, -34], [-28, 22]],
    landmarks: ['cabin', 'shrine', 'beacon'], treeDensity: 0.8, snowWallHeight: 0.95,
  },
  // ---- Chapter 4 · Blizzard Ridge 暴风雪山脊 ----
  {
    id: 'ridge_crest', chapterId: 4, label: '山脊风口', roadWidth: 8.5, hillAmp: 0.85, hillFreq: 0.055, hillPhase: 0.6,
    anchors: [[-22, -28], [0, -26], [16, -28], [28, -40], [44, -46], [54, -52]],
    landmarks: ['radio_mast', 'flag_gate', 'cairn'], treeDensity: 0.35, snowWallHeight: 1.2,
  },
  {
    id: 'ridge_pass', chapterId: 4, label: '雪脊隘口', roadWidth: 8, hillAmp: 1.0, hillFreq: 0.05, hillPhase: 1.6,
    anchors: [[-14, -30], [4, -30], [18, -36], [32, -42], [48, -48], [40, -28]],
    landmarks: ['flag_gate', 'beacon', 'radio_mast'], treeDensity: 0.3, snowWallHeight: 1.3,
  },
  {
    id: 'ridge_gondola', chapterId: 4, label: '缆车线', roadWidth: 9, hillAmp: 0.8, hillFreq: 0.048, hillPhase: 2.7,
    anchors: [[-4, -24], [12, -32], [28, -42], [44, -48], [54, -40], [26, -22]],
    landmarks: ['gondola', 'radio_mast', 'flag_gate'], treeDensity: 0.45, snowWallHeight: 1.1,
  },
  // ---- Chapter 5 · Alpine Summit 极限救援 ----
  {
    id: 'summit_plateau', chapterId: 5, label: '山顶平台', roadWidth: 8.5, hillAmp: 0.9, hillFreq: 0.05, hillPhase: 0.8,
    anchors: [[14, -32], [26, -38], [38, -44], [50, -50], [58, -40], [40, -32]],
    landmarks: ['shrine', 'gondola', 'beacon'], treeDensity: 0.3, snowWallHeight: 1.25,
  },
  {
    id: 'summit_gondola', chapterId: 5, label: '峰顶缆车站', roadWidth: 8, hillAmp: 1.1, hillFreq: 0.052, hillPhase: 1.9,
    anchors: [[6, -34], [22, -42], [38, -48], [52, -52], [60, -36], [30, -28]],
    landmarks: ['gondola', 'flag_gate', 'shrine'], treeDensity: 0.3, snowWallHeight: 1.35,
  },
];

const SKEL_MAP: Record<SkeletonId, TerrainSkeleton> = Object.fromEntries(
  SKELETONS.map((s) => [s.id, s])
) as Record<SkeletonId, TerrainSkeleton>;

export function getSkeleton(id: SkeletonId): TerrainSkeleton {
  return SKEL_MAP[id];
}

/** 关卡 → 骨架 + 独立参数（天气/雪深/地标权重/起步直道） */
interface LevelParam {
  skeletonId: SkeletonId;
  snowDepth: number;
  weather: LayoutWeather;
  landmarkBias?: LandmarkKind[];
  /** 选用的骨架锚点下标顺序（不填按骨架默认顺序） */
  anchorOrder?: number[];
}

const LEVEL_PARAMS: Record<number, LevelParam> = {
  1: { skeletonId: 'pine_wide', snowDepth: 0.65, weather: { fogDensityMul: 1.0, snowDepthAdd: 0, windMul: 0.8 } },
  2: { skeletonId: 'pine_village', snowDepth: 0.85, weather: { fogDensityMul: 1.02, snowDepthAdd: 0.05, windMul: 1.0 } },
  3: { skeletonId: 'pine_slope', snowDepth: 0.9, weather: { fogDensityMul: 0.98, snowDepthAdd: 0.05, windMul: 1.05 } },
  4: { skeletonId: 'pine_slope', snowDepth: 0.95, weather: { fogDensityMul: 1.04, snowDepthAdd: 0.1, windMul: 1.1 }, landmarkBias: ['ice_rink', 'signpost'] },
  5: { skeletonId: 'pass_cliff', snowDepth: 0.95, weather: { fogDensityMul: 1.0, snowDepthAdd: 0.05, windMul: 1.05 } },
  6: { skeletonId: 'pass_valley', snowDepth: 1.0, weather: { fogDensityMul: 1.02, snowDepthAdd: 0.08, windMul: 1.1 } },
  7: { skeletonId: 'pass_lake', snowDepth: 1.05, weather: { fogDensityMul: 1.03, snowDepthAdd: 0.1, windMul: 1.15 }, landmarkBias: ['ice_rink', 'beacon'] },
  8: { skeletonId: 'pass_cliff', snowDepth: 1.05, weather: { fogDensityMul: 1.05, snowDepthAdd: 0.1, windMul: 1.15 } },
  9: { skeletonId: 'forest_narrow', snowDepth: 1.2, weather: { fogDensityMul: 1.06, snowDepthAdd: 0.12, windMul: 1.0 } },
  10: { skeletonId: 'forest_glade', snowDepth: 1.15, weather: { fogDensityMul: 1.03, snowDepthAdd: 0.1, windMul: 1.05 } },
  11: { skeletonId: 'forest_deadfall', snowDepth: 1.2, weather: { fogDensityMul: 1.05, snowDepthAdd: 0.12, windMul: 1.05 } },
  12: { skeletonId: 'forest_narrow', snowDepth: 1.25, weather: { fogDensityMul: 1.07, snowDepthAdd: 0.14, windMul: 1.1 } },
  13: { skeletonId: 'ridge_crest', snowDepth: 1.3, weather: { fogDensityMul: 1.08, snowDepthAdd: 0.15, windMul: 1.3 } },
  14: { skeletonId: 'ridge_crest', snowDepth: 1.35, weather: { fogDensityMul: 1.04, snowDepthAdd: 0.14, windMul: 1.25 } },
  15: { skeletonId: 'ridge_gondola', snowDepth: 1.3, weather: { fogDensityMul: 1.06, snowDepthAdd: 0.12, windMul: 1.2 }, landmarkBias: ['gondola', 'flag_gate'] },
  16: { skeletonId: 'ridge_pass', snowDepth: 1.3, weather: { fogDensityMul: 1.07, snowDepthAdd: 0.14, windMul: 1.3 } },
  17: { skeletonId: 'summit_plateau', snowDepth: 1.25, weather: { fogDensityMul: 1.05, snowDepthAdd: 0.1, windMul: 1.15 } },
  18: { skeletonId: 'summit_gondola', snowDepth: 1.3, weather: { fogDensityMul: 1.06, snowDepthAdd: 0.12, windMul: 1.2 } },
  19: { skeletonId: 'summit_plateau', snowDepth: 1.3, weather: { fogDensityMul: 1.07, snowDepthAdd: 0.12, windMul: 1.25 } },
  20: { skeletonId: 'summit_gondola', snowDepth: 1.35, weather: { fogDensityMul: 1.08, snowDepthAdd: 0.14, windMul: 1.3 } },
};

/** 指定车辆挑战关（窄林道 / 深雪 / 重载，非指定车无法通过门槛） */
export const DESIGNATED_VEHICLE_LEVELS: Record<number, VehicleId> = {
  10: 'snowmobile',
  16: 'tracked_rover',
  18: 'tow_truck',
};

function dist(a: [number, number], b: [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function polylineLength(pts: [number, number][]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  return len;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function collectObjectives(level: LevelDefinition): { pts: [number, number][]; safe: [number, number][] } {
  const pts: [number, number][] = [];
  level.strandedPeople?.forEach((p) => pts.push([p.x, p.z]));
  level.strandedVehicles?.forEach((v) => pts.push([v.x, v.z]));
  level.cargos?.forEach((c) => { pts.push([c.pickupX, c.pickupZ]); pts.push([c.dropoffX, c.dropoffZ]); });
  level.obstacles?.forEach((o) => pts.push([o.x, o.z]));
  level.mounds?.forEach((m) => pts.push([m.x, m.z]));
  const safe: [number, number][] = [];
  level.strandedPeople?.forEach((p) => safe.push([p.safeX, p.safeZ]));
  level.strandedVehicles?.forEach((v) => safe.push([v.safeX, v.safeZ]));
  // 去重（1 m 网格）
  const dedupe = (arr: [number, number][]) => {
    const seen = new Set<string>();
    const out: [number, number][] = [];
    for (const p of arr) {
      const k = `${Math.round(p[0])},${Math.round(p[1])}`;
      if (!seen.has(k)) { seen.add(k); out.push(p); }
    }
    return out;
  };
  return { pts: dedupe(pts), safe: dedupe(safe) };
}

/** 从当前点出发贪心最近邻排序 */
function nearestOrder(start: [number, number], pts: [number, number][]): [number, number][] {
  const remaining = [...pts];
  const out: [number, number][] = [];
  let cur = start;
  while (remaining.length) {
    let bi = 0;
    let bd = Infinity;
    remaining.forEach((p, i) => {
      const d = dist(cur, p);
      if (d < bd) { bd = d; bi = i; }
    });
    const next = remaining.splice(bi, 1)[0];
    out.push(next);
    cur = next;
  }
  return out;
}

function buildRoute(level: LevelDefinition, param: LevelParam, skel: TerrainSkeleton): { route: [number, number][]; usedAnchors: [number, number][] } {
  const band = ROUTE_BANDS[level.chapterId];
  const minLen = band[0];
  const maxLen = band[1];
  const target = minLen + (maxLen - minLen) * 0.45;
  const spawn: [number, number] = [level.spawn.x, level.spawn.z];
  const { pts, safe } = collectObjectives(level);
  const ordered = nearestOrder(spawn, pts);
  let route: [number, number][] = [spawn];
  // L1：出生点前主路（z=0，x∈[-56,56]）为 ≥60 m 无障碍直道；路线首段沿主路向东不插入锚点，
  // 保证 v10 E2E 直线加速脚本与出勤教学直道不被绕断。
  route.push(...ordered);
  // 终点：安全区（去重、跳过与上一个点过近的）
  for (const s of safe) {
    if (dist(route[route.length - 1], s) > 6) route.push(s);
  }
  const usedAnchors: [number, number][] = [];
  const order = param.anchorOrder ?? skel.anchors.map((_, i) => i);
  const candidates: [number, number][] = [
    ...order.map((i) => skel.anchors[i % skel.anchors.length]).filter(Boolean),
  ];
  // 若骨架锚点不够，用同章其他骨架锚点补足（仍属同一区域道路网）
  const chapterPool: [number, number][] = SKELETONS.filter((s) => s.chapterId === skel.chapterId)
    .flatMap((s) => s.anchors);
  candidates.push(...chapterPool);
  const usedIdx = new Set<number>();
  for (let pass = 0; pass < 3; pass++) {
    for (let ci = 0; ci < candidates.length; ci++) {
      if (usedIdx.has(ci)) continue;
      if (polylineLength(route) >= target) break;
      const cand = candidates[ci];
      // 已作为路点存在则跳过
      if (route.some((p) => dist(p, cand) < 3)) { usedIdx.add(ci); continue; }
      let bestGain = 0;
      let bestPos = -1;
      const minK = level.id === 1 ? 2 : 1;
      for (let k = minK; k < route.length; k++) {
        const gain = dist(route[k - 1], cand) + dist(cand, route[k]) - dist(route[k - 1], route[k]);
        if (gain <= bestGain) continue;
        if (polylineLength(route) + gain > maxLen) continue;
        bestGain = gain;
        bestPos = k;
      }
      if (bestPos > 0 && bestGain > 4) {
        route.splice(bestPos, 0, cand);
        usedAnchors.push(cand);
        usedIdx.add(ci);
      } else {
        // 本轮插不进去（会超上限或增益太小）；等后续路线变长再试
        if (bestGain <= 4) usedIdx.add(ci);
      }
    }
  }
  return { route, usedAnchors };
}

function inLake(x: number, z: number, margin = 1.12): boolean {
  const lx = (x - 48) / 19;
  const lz = (z - 22) / 16;
  return lx * lx + lz * lz < margin;
}

function buildLayout(level: LevelDefinition): LevelLayout {
  const param = LEVEL_PARAMS[level.id];
  const skel = getSkeleton(param.skeletonId);
  const band = ROUTE_BANDS[level.chapterId];
  const { route, usedAnchors } = buildRoute(level, param, skel);
  const routeLengthM = Math.round(polylineLength(route));

  // 事件区：路线上最大绕行锚点；终点区：最后一个安全区/目标
  const areas: LayoutArea[] = [];
  const startPt = route[0];
  areas.push({ kind: 'start', name: '出发区', x: startPt[0], z: startPt[1], radius: 10 });
  const eventAnchor = usedAnchors[Math.min(1, Math.max(0, usedAnchors.length - 1))] || route[Math.floor(route.length / 2)];
  areas.push({ kind: 'event', name: skel.label + ' · 中段事件区', x: eventAnchor[0], z: eventAnchor[1], radius: 10 });
  const endPt = route[route.length - 1];
  areas.push({ kind: 'end', name: '终点交接区', x: endPt[0], z: endPt[1], radius: 11 });

  // 地标：按骨架地标表轮换放在事件锚点 / 中段 / 终点附近
  const landmarkKinds = [...(param.landmarkBias || []), ...skel.landmarks];
  const landmarkSpots: [number, number][] = [];
  if (usedAnchors.length >= 1) landmarkSpots.push(usedAnchors[0]);
  if (route.length >= 5) landmarkSpots.push(route[Math.floor(route.length * 0.62)]);
  landmarkSpots.push(endPt);
  const landmarks: LayoutLandmark[] = landmarkSpots.slice(0, 3).map((p, i) => ({
    kind: landmarkKinds[i % landmarkKinds.length],
    x: Math.round((p[0] + 4.5) * 10) / 10,
    z: Math.round((p[1] + 4.5) * 10) / 10,
    yaw: (i * 1.3) % (Math.PI * 2),
    scale: 1,
  }));

  // 道具：沿路线两侧程序化摆放（确定性种子）
  const rng = mulberry32(level.id * 7919 + 17);
  const props: LayoutProp[] = [];
  const samples = sampleRoute(route, 8);
  let pines = 0;
  let walls = 0;
  let stakes = 0;
  samples.forEach((s, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const px = -s.tz * side;
    const pz = s.tx * side;
    const halfW = skel.roadWidth * 0.5;
    const nearTown = Math.hypot(s.x, s.z) < 18 || Math.hypot(s.x + 38, s.z - 34) < 13;
    const onLake = inLake(s.x, s.z, 1.05);
    // 雪墙
    if (!nearTown && !onLake && walls < 46) {
      const off = halfW + 1.1 + rng() * 0.4;
      props.push({ kind: 'snow_wall', x: Math.round((s.x + px * off) * 10) / 10, z: Math.round((s.z + pz * off) * 10) / 10, scale: 0.9 + rng() * 0.5, yaw: Math.atan2(s.tz, s.tx) });
      walls++;
    }
    // 松树
    if (!nearTown && !onLake && rng() < skel.treeDensity * 0.85 && pines < 36) {
      const off = halfW + 3.2 + rng() * 5;
      const tx = s.x + px * off;
      const tz = s.z + pz * off;
      if (Math.hypot(tx, tz) > 20 && !inLake(tx, tz, 1.2) && Math.hypot(tx + 38, tz - 34) > 15) {
        props.push({ kind: 'pine', x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10, scale: 0.8 + rng() * 0.8, yaw: rng() * Math.PI * 2 });
        pines++;
      }
    }
    // 橙色路桩
    if (i % 3 === 0 && stakes < 24) {
      const off = halfW + 0.5;
      props.push({ kind: 'stake', x: Math.round((s.x + px * off) * 10) / 10, z: Math.round((s.z + pz * off) * 10) / 10, scale: 1, yaw: 0 });
      stakes++;
    }
  });
  // 事件区一圈路桩
  const ev = areas[1];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    props.push({ kind: 'stake', x: Math.round((ev.x + Math.cos(a) * ev.radius) * 10) / 10, z: Math.round((ev.z + Math.sin(a) * ev.radius) * 10) / 10, scale: 1.1, yaw: 0 });
  }

  return {
    levelId: level.id,
    chapterId: level.chapterId,
    skeletonId: skel.id,
    route,
    routeLengthM,
    roadWidth: skel.roadWidth,
    areas,
    landmarks,
    props,
    weather: param.weather,
    snowDepth: param.snowDepth,
  };
}

export const LEVEL_LAYOUTS: Record<number, LevelLayout> = Object.fromEntries(
  LEVELS.map((l) => [l.id, buildLayout(l)])
);

export function getLevelLayout(levelId: number): LevelLayout {
  return LEVEL_LAYOUTS[levelId];
}

export interface RouteSample { x: number; z: number; tx: number; tz: number; s: number }

/** 沿路线等距采样（spacing 米），返回位置 + 单位切向 */
export function sampleRoute(route: [number, number][], spacing: number): RouteSample[] {
  const out: RouteSample[] = [];
  if (route.length < 2) return out;
  let carry = 0;
  let walked = 0;
  for (let i = 1; i < route.length; i++) {
    const [x0, z0] = route[i - 1];
    const [x1, z1] = route[i];
    const seg = Math.hypot(x1 - x0, z1 - z0);
    if (seg < 1e-4) continue;
    const tx = (x1 - x0) / seg;
    const tz = (z1 - z0) / seg;
    let d = carry;
    while (d <= seg) {
      out.push({ x: x0 + tx * d, z: z0 + tz * d, tx, tz, s: walked + d });
      d += spacing;
    }
    carry = d - seg;
    walked += seg;
  }
  return out;
}

/**
 * v11 P3 路程 → 限时（保守估算）：有效越野速度 = 章节平均速度 × 0.8（含起步/会车/倒车修正）
 * + 固定救援操作时间 45 s（下车步行、铲雪、挂缆、搬运）。
 * timeLimitSec = theoreticalMin × 1.35（向上取整到 5 s）；twoStarTimeSec = theoreticalMin × 1.0（取整到 5 s）。
 * 实际写入 levels.ts 的值取 max(旧值, 计算值) 只放宽不收紧；测试断言 timeLimitSec ≥ theoreticalMin × 1.35。
 */
export const CHAPTER_AVG_SPEED: Record<number, number> = { 1: 4.6, 2: 4.4, 3: 4.0, 4: 3.8, 5: 3.6 };
export const EFFECTIVE_SPEED_FACTOR = 0.8;
export const RESCUE_OP_SEC = 45;

export function theoreticalMinSec(chapterId: number, routeLengthM: number): number {
  return routeLengthM / (CHAPTER_AVG_SPEED[chapterId] * EFFECTIVE_SPEED_FACTOR) + RESCUE_OP_SEC;
}
export function computeTimeLimitSec(chapterId: number, routeLengthM: number): number {
  return Math.ceil((theoreticalMinSec(chapterId, routeLengthM) * 1.35) / 5) * 5;
}
export function computeTwoStarTimeSec(chapterId: number, routeLengthM: number): number {
  return Math.ceil(theoreticalMinSec(chapterId, routeLengthM) / 5) * 5;
}

/** 离路线最近距离（米） */
export function distanceToRoute(route: [number, number][], x: number, z: number): number {
  let best = Infinity;
  for (let i = 1; i < route.length; i++) {
    const [x0, z0] = route[i - 1];
    const [x1, z1] = route[i];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2));
    best = Math.min(best, Math.hypot(x - (x0 + dx * t), z - (z0 + dz * t)));
  }
  return best;
}

export function skeletonCountByChapter(): Record<number, number> {
  const out: Record<number, number> = {};
  for (const s of SKELETONS) out[s.chapterId] = (out[s.chapterId] || 0) + 1;
  return out;
}

export function routeBandOk(levelId: number): boolean {
  const lay = LEVEL_LAYOUTS[levelId];
  const band = ROUTE_BANDS[lay.chapterId];
  return lay.routeLengthM >= band[0] && lay.routeLengthM <= band[1];
}