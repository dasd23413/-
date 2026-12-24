import type { LevelDefinition } from './types';
import { ROUTE_BANDS, PLAY_RADIUS, MIN_SEG_M, type Pt, polylineLength, dist } from './LevelRouteDesigner';

/**
 * v14 P1 — 路线校验器（RouteValidation）
 * 测试与构建期都可调用：返回问题列表（空数组 = 通过），不抛异常。
 */

export interface RouteIssue {
  code: 'start' | 'length-min' | 'length-max' | 'radius' | 'spacing' | 'objective' | 'l1-straight' | 'self-intersect';
  detail: string;
}

export function pointToPolylineDistance(route: Pt[], x: number, z: number): number {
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

/** 关卡所有必须落在路线上的点（目标点 / 安全区 / 路障 / 雪堆） */
export function mandatoryPoints(level: LevelDefinition): Pt[] {
  const pts: Pt[] = [];
  level.strandedPeople?.forEach((p) => { pts.push([p.x, p.z]); pts.push([p.safeX, p.safeZ]); });
  level.strandedVehicles?.forEach((v) => { pts.push([v.x, v.z]); pts.push([v.safeX, v.safeZ]); });
  level.cargos?.forEach((c) => { pts.push([c.pickupX, c.pickupZ]); pts.push([c.dropoffX, c.dropoffZ]); });
  level.obstacles?.forEach((o) => pts.push([o.x, o.z]));
  level.mounds?.forEach((m) => pts.push([m.x, m.z]));
  return pts;
}

function segIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const cross = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** 统计路径自交段对数（只统计不相邻的线段；用于评估路线质量，不直接判失败） */
export function countSelfIntersections(route: Pt[]): number {
  let n = 0;
  for (let i = 1; i < route.length; i++) {
    for (let j = i + 2; j < route.length; j++) {
      if (i === 1 && j + 1 === route.length && route.length > 3) continue;
      if (segIntersect(route[i - 1], route[i], route[j - 1], route[j])) n++;
    }
  }
  return n;
}

export function validateLevelRoute(level: LevelDefinition, route: Pt[]): RouteIssue[] {
  const issues: RouteIssue[] = [];
  const band = ROUTE_BANDS[level.chapterId];
  const len = polylineLength(route);
  if (route.length < 2) { issues.push({ code: 'start', detail: 'route has < 2 points' }); return issues; }
  if (route[0][0] !== level.spawn.x || route[0][1] !== level.spawn.z) {
    issues.push({ code: 'start', detail: `route[0]=${route[0]} != spawn (${level.spawn.x},${level.spawn.z})` });
  }
  if (band) {
    if (len < band[0]) issues.push({ code: 'length-min', detail: `len ${len.toFixed(0)} < ${band[0]}` });
    if (len > band[1]) issues.push({ code: 'length-max', detail: `len ${len.toFixed(0)} > ${band[1]}` });
  }
  route.forEach(([x, z], i) => {
    if (Math.hypot(x, z) > PLAY_RADIUS + 1) issues.push({ code: 'radius', detail: `pt#${i} (${x.toFixed(1)},${z.toFixed(1)}) r=${Math.hypot(x, z).toFixed(1)}` });
  });
  for (let i = 1; i < route.length; i++) {
    const d = dist(route[i - 1], route[i]);
    if (d < MIN_SEG_M - 0.5) issues.push({ code: 'spacing', detail: `seg#${i} ${d.toFixed(2)}m` });
  }
  for (const [x, z] of mandatoryPoints(level)) {
    const d = pointToPolylineDistance(route, x, z);
    if (d > 0.6) issues.push({ code: 'objective', detail: `(${x},${z}) off route by ${d.toFixed(2)}m` });
  }
  if (level.id === 1) {
    const [p0, p1] = route;
    if (Math.abs(p1[1]) > 0.01 || p1[0] <= p0[0]) issues.push({ code: 'l1-straight', detail: `route[1]=${p1} not east along z=0` });
  }
  return issues;
}

/** 供统计输出：每关路线概况 */
export function routeSummary(level: LevelDefinition, route: Pt[]) {
  return {
    levelId: level.id,
    chapterId: level.chapterId,
    lengthM: Math.round(polylineLength(route)),
    points: route.length,
    maxRadius: +Math.max(...route.map(([x, z]) => Math.hypot(x, z))).toFixed(1),
    selfIntersections: countSelfIntersections(route),
  };
}