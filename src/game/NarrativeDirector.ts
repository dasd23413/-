/**
 * v11 P2 — 叙事运行时：把 MissionScript 挂到任务事件 / 距离 / 天气上，输出字幕队列、玩家选择、评价与复玩挑战。
 * 纯逻辑、无渲染，可在测试与 GameManager 中复用。
 */
import type { WeatherMode, SaveDataV2 } from './types';
import type { ChallengeId, MissionEvent, MissionScript, NpcLine, RadioLine } from './missions';
import type { Locale } from '../i18n';

export interface SubtitleItem {
  speaker: RadioLine['speaker'];
  text: string;
  event: MissionEvent;
}

export interface DirectorState {
  elapsedSec: number;
  distToTargetM: number | null;
  weather: WeatherMode;
  /** targets reached so far (people loaded, vehicles freed, cargos delivered, obstacles cleared) */
  targetsDone?: number;
}

export class NarrativeDirector {
  public readonly script: MissionScript;
  public locale: Locale;
  public queue: SubtitleItem[] = [];
  public history: SubtitleItem[] = [];
  public strategyTag: string | null = null;
  public choiceResolved = false;
  public feedback: string | null = null;
  private fired = new Set<MissionEvent>();

  constructor(script: MissionScript, locale: Locale = 'zh') {
    this.script = script;
    this.locale = locale;
  }

  private pick(zh: string, en: string): string {
    return this.locale === 'en' ? en : zh;
  }

  /** Fire a mission event; each radio line is emitted at most once. */
  public emit(event: MissionEvent): SubtitleItem[] {
    if (this.fired.has(event)) return [];
    this.fired.add(event);
    const out: SubtitleItem[] = [];
    for (const r of this.script.radio) {
      if (r.on !== event) continue;
      const item: SubtitleItem = { speaker: r.speaker, text: this.pick(r.zh, r.en), event };
      this.queue.push(item);
      this.history.push(item);
      out.push(item);
    }
    return out;
  }

  /** Pop the next subtitle to show, or null. */
  public next(): SubtitleItem | null {
    return this.queue.shift() ?? null;
  }

  /** Automatic triggers driven by the live mission state. */
  public update(s: DirectorState): void {
    if (s.elapsedSec >= 0) this.emit('mission_start');
    if (s.distToTargetM != null) {
      if (s.distToTargetM <= 30) this.emit('approach');
      if (s.distToTargetM <= 12) this.emit('target_found');
    }
    if (s.weather === 'night_blizzard' && s.elapsedSec >= 12) this.emit('weather_worsen');
  }

  /** NPC line for the survivor state (may be empty). */
  public npc(when: NpcLine['when']): { speaker: NpcLine['speaker']; text: string } | null {
    const hit = this.script.npc.find((n) => n.when === when);
    if (!hit) return null;
    return { speaker: hit.speaker, text: this.pick(hit.zh, hit.en) };
  }

  /** Resolve the player's choice (index into script.choice.options). */
  public choose(index: number): boolean {
    if (this.choiceResolved) return false;
    const opt = this.script.choice.options[index];
    if (!opt) return false;
    this.choiceResolved = true;
    this.strategyTag = opt.strategy;
    this.feedback = this.pick(this.script.choice.feedback.zh, this.script.choice.feedback.en);
    return true;
  }

  /** Ending line for a star rating (1–3). */
  public ending(stars: number): string {
    const e = this.script.ending;
    const pair = stars >= 3 ? e.three : stars === 2 ? e.two : e.one;
    return this.pick(pair.zh, pair.en);
  }
}

export interface ChallengeContext {
  elapsedSec: number;
  damagePct: number;
  collisions: number;
  objectivesDone: number;
  objectivesTotal: number;
  weather: WeatherMode;
  flowChainMax: number;
  twoStarTimeSec: number;
  threeStarMaxDamage: number;
  success: boolean;
}

/** Evaluate which replay challenges the run satisfied (only on success). */
export function evaluateChallenges(script: MissionScript, ctx: ChallengeContext): ChallengeId[] {
  if (!ctx.success) return [];
  const out: ChallengeId[] = [];
  for (const c of script.challenges) {
    if (c === 'time' && ctx.elapsedSec <= ctx.twoStarTimeSec) out.push(c);
    else if (c === 'low_damage' && ctx.damagePct <= ctx.threeStarMaxDamage) out.push(c);
    else if (c === 'no_collision' && ctx.collisions === 0) out.push(c);
    else if (c === 'multi_target' && ctx.objectivesTotal >= 2 && ctx.objectivesDone >= ctx.objectivesTotal) out.push(c);
    else if (c === 'combo_rescue' && ctx.flowChainMax >= 2) out.push(c);
    else if (c === 'weather' && (ctx.weather === 'night_blizzard' || ctx.weather === 'night_clear')) out.push(c);
  }
  return out;
}

/** Merge newly earned challenges into the save (idempotent, creates the optional field on old saves). */
export function recordChallenges(save: SaveDataV2, levelId: number, earned: ChallengeId[]): ChallengeId[] {
  if (!save.challengesDone) save.challengesDone = {};
  const prev = save.challengesDone[levelId] ?? [];
  const merged = Array.from(new Set([...prev, ...earned])) as ChallengeId[];
  save.challengesDone[levelId] = merged;
  return merged;
}