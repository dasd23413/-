import type { LevelDefinition } from './types';

/**
 * v14 P1 — 关卡难度（LevelDifficulty）
 * 统一产出：难度评分 / 档位 / 目标时间 / 两星时间 / 事件与挑战预算（后续 P6 的 RescueEventSystem、LevelChallengeSystem 读取）。
 * 时间公式延续 v11 P3 的口径（只放宽不收紧）：
 *   theoreticalMin = routeLength / (章节平均速度 × 0.8) + 固定救援操作 45 s
 *   timeLimitSec   = theoreticalMin × 1.35（向上取整到 5 s）
 *   twoStarTimeSec = theoreticalMin × 1.0（向上取整到 5 s）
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

export type DifficultyTier = 'easy' | 'normal' | 'hard' | 'expert' | 'extreme';

export interface ChallengeBudget {
  /** 沿途环境险段（冰面/深雪/风口/落石区）上限 */
  maxHazards: number;
  /** 主线救援事件上限（P6 RescueEventSystem） */
  maxEvents: number;
  /** 可选支线/高分挑战上限（P6 LevelChallengeSystem） */
  maxChallenges: number;
}

export interface LevelDifficultyProfile {
  levelId: number;
  chapterId: number;
  score: number;          // 0..100 综合难度
  tier: DifficultyTier;
  routeLengthM: number;
  parTimeSec: number;     // 两星时间（= 理论最短）
  timeLimitSec: number;   // 三星限时
  snowDepth: number;
  weatherMul: number;
  objectiveCount: number;
  budget: ChallengeBudget;
}

export function tierForScore(score: number): DifficultyTier {
  if (score < 28) return 'easy';
  if (score < 45) return 'normal';
  if (score < 62) return 'hard';
  if (score < 80) return 'expert';
  return 'extreme';
}

function objectiveCount(level: LevelDefinition): number {
  return (
    (level.strandedPeople?.length ?? 0) +
    (level.strandedVehicles?.length ?? 0) +
    (level.cargos?.length ?? 0) * 2 +
    (level.obstacles?.length ?? 0) +
    (level.mounds?.length ?? 0)
  );
}

/** 综合难度：章节基础 + 路程 + 雪深 + 天气风/雾 + 目标数量；纯函数，无随机 */
export function evaluateLevelDifficulty(
  level: LevelDefinition,
  routeLengthM: number,
  snowDepth: number,
  weather: { fogDensityMul: number; snowDepthAdd: number; windMul: number },
): LevelDifficultyProfile {
  const band = { 1: [600, 900], 2: [800, 1100], 3: [1000, 1400], 4: [1200, 1600], 5: [1400, 1800] }[level.chapterId] ?? [600, 900];
  const lenNorm = Math.max(0, Math.min(1, (routeLengthM - band[0]) / Math.max(1, band[1] - band[0])));
  const chapterBase = [0, 14, 26, 36, 48, 58][level.chapterId] ?? 20;
  const lenScore = lenNorm * 16;
  const snowScore = Math.max(0, Math.min(1, (snowDepth - 0.65) / 0.7)) * 10;
  const weatherScore = Math.max(0, Math.min(1, (weather.windMul - 0.8) / 0.5)) * 6 + Math.max(0, Math.min(1, (weather.fogDensityMul - 1) / 0.08)) * 4;
  const objScore = Math.min(6, objectiveCount(level) * 1.5);
  const score = Math.round(Math.max(0, Math.min(100, chapterBase + lenScore + snowScore + weatherScore + objScore)));
  const tier = tierForScore(score);
  const chapterIdx = Math.max(1, Math.min(4, ((level.id - 1) % 4) + 1));
  const budget: ChallengeBudget = {
    maxHazards: 1 + level.chapterId + (chapterIdx >= 3 ? 1 : 0),
    maxEvents: 1 + Math.floor(chapterIdx / 2) + (level.chapterId >= 3 ? 1 : 0),
    maxChallenges: 1 + level.chapterId + (chapterIdx >= 2 ? 1 : 0),
  };
  return {
    levelId: level.id,
    chapterId: level.chapterId,
    score,
    tier,
    routeLengthM: Math.round(routeLengthM),
    parTimeSec: computeTwoStarTimeSec(level.chapterId, routeLengthM),
    timeLimitSec: computeTimeLimitSec(level.chapterId, routeLengthM),
    snowDepth,
    weatherMul: weather.windMul,
    objectiveCount: objectiveCount(level),
    budget,
  };
}