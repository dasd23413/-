import type { LevelDefinition } from './types';

/**
 * v14 P1 — 关卡路线设计器（LevelRouteDesigner）
 *
 * 目标：5 章 20 关的电影式救援路线。
 *  · 路程区间：Ch1 600–900 / Ch2 800–1100 / Ch3 1000–1400 / Ch4 1200–1600 / Ch5 1400–1800 m
 *  · 每章 2–3 套地形骨架 × 每关独立参数（关卡序号决定目标路程在当前章区间内的位置）
 *  · 全确定性（无 Math.random），可被 tests/v14-routes.ts 与 tests/v11-p3-layout.ts 断言
 *
 * 做法：
 *  1. 必走点 = 出生点 + 最近邻排序后的任务目标点（人员/车辆/货物装卸/路障/雪堆）+ 安全区；
 *  2. 候选锚点 = 骨架自带 anchors + 多层同心环回路节点（外/中/内三环 × 4 层，旋转错开）；
 *  3. 顺序贪心插入：依次尝试每个候选点，插到增益最大且不超本章上限、且与相邻路点保持 ≥ MIN_SEG_M 的线段中，
 *     直到达到本关目标路程（band 内 16% / 40% / 62% / 84% 位置）；
 *  4. L1 保持首段直道：只允许在 k ≥ 2 的线段插入（v10 E2E 直线加速依赖 route[0]→route[1] 为沿 z=0 向东直道）。
 */

export type Pt = [number, number];

export const ROUTE_BANDS: Record<number, [number, number]> = {
  1: [600, 900],
  2: [800, 1100],
  3: [1000, 1400],
  4: [1200, 1600],
  5: [1400, 1800],
};

/** 可玩半径（worldSize 180 的圆内；测试断言 ≤ 80） */
export const PLAY_RADIUS = 79;
/** 相邻路点最小间距（米） */
export const MIN_SEG_M = 4.5;
/** 目标路程在章节区间中的相对位置（章内 4 关由易到难） */
export const CHAPTER_SLOT_FRACTIONS = [0.16, 0.40, 0.62, 0.84];

export interface SkeletonLike {
  id: string;
  chapterId: number;
  anchors: Pt[];
}

export interface RouteDesign {
  route: Pt[];
  usedAnchors: Pt[];
  targetM: number;
  passes: number;
}

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function polylineLength(pts: Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  return len;
}

/** 本关目标路程（章节区间内按关卡在章内序号插值） */
export function routeTargetFor(level: LevelDefinition): number {
  const band = ROUTE_BANDS[level.chapterId];
  if (!band) return 600;
  const slot = ((level.id - 1) % 4 + 4) % 4;
  const frac = CHAPTER_SLOT_FRACTIONS[slot] ?? 0.45;
  return band[0] + (band[1] - band[0]) * frac;
}

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** 冰湖椭圆（与 RescueWorld 的冰湖一致）：让环线节点避开湖心，除非骨架本身就是冰湖线 */
function insideLake(x: number, z: number, margin = 0.92): boolean {
  const lx = (x - 48) / 19;
  const lz = (z - 22) / 16;
  return lx * lx + lz * lz < margin;
}

interface RingDef { r: number; n: number; dir: 1 | -1; jitter: number }

/** 同心环回路：外环 63m×20 点（周长≈390m）、中环 45m×16 点（≈283m）、内环 28m×10 点（≈176m），单段 17–20m */
const RINGS: RingDef[] = [
  { r: 63, n: 20, dir: 1, jitter: 2.4 },
  { r: 45, n: 16, dir: -1, jitter: 2.0 },
  { r: 28, n: 10, dir: 1, jitter: 1.6 },
];
export const RING_RADII = RINGS.map((r) => r.r);

interface Lap { ring: number; layer: number; nodes: Pt[]; lengthM: number }

/** 一圈环线节点（按行进方向排好序，闭合）；layer 为第几次绕圈（换起始相位，避免与上一层重叠） */
function buildLap(skel: SkeletonLike, ringIdx: number, layer: number): Lap {
  const ring = RINGS[ringIdx];
  const seed = hashStr(skel.id);
  const rot = ((seed % 360) / 360) * Math.PI * 2 + layer * 0.29 + ringIdx * 0.41 + (layer % 2) * (Math.PI / ring.n);
  const nodes: Pt[] = [];
  for (let i = 0; i < ring.n; i++) {
    const a = rot + ring.dir * (i / ring.n) * Math.PI * 2;
    const rr = ring.r + ring.jitter * Math.sin(seed * 0.0001 + i * 1.9 + layer * 0.8);
    let x = Math.cos(a) * rr;
    let z = Math.sin(a) * rr * 0.94;
    // 严格限制在可玩半径内
    const rad = Math.hypot(x, z);
    if (rad > PLAY_RADIUS - 1) { x *= (PLAY_RADIUS - 1) / rad; z *= (PLAY_RADIUS - 1) / rad; }
    nodes.push([Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
  }
  let lengthM = 0;
  for (let i = 0; i < nodes.length; i++) lengthM += dist(nodes[i], nodes[(i + 1) % nodes.length]);
  return { ring: ringIdx, layer, nodes, lengthM };
}

/** 环线绕圈候选队列：外环优先（单圈最长），逐层换相位；共 4 层 × 3 环 = 12 圈（≈3400m 余量） */
export function buildLapQueue(skel: SkeletonLike): Lap[] {
  const out: Lap[] = [];
  for (let layer = 0; layer < 4; layer++) {
    for (let r = 0; r < RINGS.length; r++) out.push(buildLap(skel, r, layer));
  }
  return out;
}

/**
 * 把一圈环线插入「当前点 prev → 下一个必走点 next」之间：
 *  · 从环上离 prev 最近角度的节点切入，沿环走完整一圈，再从环上离 next 最近的节点切出（保证完整覆盖一圈）；
 *  · 与 prev / next 距离 < MIN_SEG_M+0.5 的切入/切出节点丢弃，保证相邻路点间距；
 *  · 返回接入该圈后的节点序列（不含 prev / next）。
 */
function orientLapNodes(lap: Lap, prev: Pt, next: Pt): Pt[] {
  const nodes = lap.nodes.slice();
  const ang = (p: Pt) => Math.atan2(p[1], p[0]);
  const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  // 起点：角度最接近 prev 的节点
  let i0 = 0;
  let best = Infinity;
  nodes.forEach((p, i) => {
    const d = angDiff(ang(p), ang(prev));
    if (d < best) { best = d; i0 = i; }
  });
  const seq = [...nodes.slice(i0), ...nodes.slice(0, i0)];
  // 走一整圈：绕回起点附近后再走一步？完整一圈 = n 个节点，从 seq[0] 到 seq[n-1]
  while (seq.length && dist(prev, seq[0]) < MIN_SEG_M + 0.5) seq.shift();
  while (seq.length && dist(next, seq[seq.length - 1]) < MIN_SEG_M + 0.5) seq.pop();
  return seq;
}

export interface DesignOptions {
  /** 首段保护：gap 0 不插入环线（L1 用，保证 v10 E2E 直道） */
  minGapIndex?: number;
}

/**
 * 完整设计入口：必走路线 mandatory + 若干圈环线回路 → 目标路程内的平滑长路线。
 *  · 环线按「当前点 → 最近环上节点 → 沿环一整圈 → 最近下一个必走点」拼入每个必走点间隙；
 *  · 按章内目标路程贪心挑圈（不超 band 上限），多圈轮流分配到不同间隙；
 *  · 相邻环圈分别落在不同半径/相位上，避免重叠同一条轨迹。
 */
export function designRoute(level: LevelDefinition, skel: SkeletonLike, mandatory: Pt[], _anchorOrder?: number[]): RouteDesign {
  const band = ROUTE_BANDS[level.chapterId] ?? [600, 900];
  const target = routeTargetFor(level);
  const maxLen = band[1];
  const minGap = level.id === 1 ? 1 : 0;
  const gaps = Math.max(1, mandatory.length - 1);
  const gapLaps: Lap[][] = Array.from({ length: gaps }, () => []);
  let total = polylineLength(mandatory);
  const queue = buildLapQueue(skel);
  let cursor = minGap;
  for (const lap of queue) {
    if (total >= target) break;
    // 选圈时留 6% 余量（首尾接入弦长会略微改变总长）
    const approx = lap.lengthM * 0.96 + 6;
    if (total + approx > maxLen) continue;
    const g = minGap + ((cursor - minGap) % (gaps - minGap));
    gapLaps[g].push(lap);
    total += approx;
    cursor++;
  }
  // 组装路线
  const route: Pt[] = [[mandatory[0][0], mandatory[0][1]]];
  const inserted: Pt[] = [];
  for (let g = 0; g < gaps; g++) {
    const a = mandatory[g];
    const b = mandatory[g + 1];
    for (const lap of gapLaps[g]) {
      const prev = route[route.length - 1];
      const seq = orientLapNodes(lap, prev, b);
      for (const p of seq) { route.push(p); inserted.push(p); }
    }
    route.push([b[0], b[1]]);
  }
  // 轻微超上限时回退：去掉最后一圈直到达标（保守处理）
  let guard = 0;
  while (polylineLength(route) > maxLen && guard++ < 12) {
    // 找到最后一圈所在间隙并移除其节点
    let removed = false;
    for (let g = gaps - 1; g >= minGap && !removed; g--) {
      if (gapLaps[g].length) {
        gapLaps[g].pop();
        removed = true;
      }
    }
    if (!removed) break;
    route.length = 1;
    inserted.length = 0;
    for (let g = 0; g < gaps; g++) {
      const a = mandatory[g];
      const b = mandatory[g + 1];
      void a;
      for (const lap of gapLaps[g]) {
        const prev = route[route.length - 1];
        const seq = orientLapNodes(lap, prev, b);
        for (const p of seq) { route.push(p); inserted.push(p); }
      }
      route.push([b[0], b[1]]);
    }
  }
  return { route, usedAnchors: inserted, targetM: target, passes: queue.length };
}