/**
 * v15 P10 — 启动预加载进度跟踪（首屏进度条数据源）
 *
 * 四个预加载器（models / terrain / snow / env）在函数开头**同步** registerBootTask(id, weight)，
 * 每个文件加载完成或失败时 setBootTaskProgress(id, 1)。weight 取近似文件体积（MB），
 * 这样首屏进度条按下载量推进，而不是按文件个数。
 *
 * main.tsx 在启动预加载前 subscribeBootProgress()，直接驱动 index.html 里 #boot 的进度条。
 */
export interface BootProgressState {
  /** 已完成权重（≈已下载 MB） */
  done: number;
  /** 总权重（≈需下载 MB） */
  total: number;
  /** 0..100 取整 */
  percent: number;
}

type Listener = (state: BootProgressState) => void;

const weights = new Map<string, number>();
const ratios = new Map<string, number>();
const listeners = new Set<Listener>();
let total = 0;
let done = 0;
let lastEmitAt = -Infinity;
const THROTTLE_MS = 60;

function now(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

export function getBootProgress(): BootProgressState {
  const percent = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
  return { done, total, percent };
}

function emit(force = false): void {
  const t = now();
  const finished = total > 0 && done >= total - 1e-6;
  if (!force && !finished && t - lastEmitAt < THROTTLE_MS) return;
  lastEmitAt = t;
  const state = getBootProgress();
  for (const fn of listeners) fn(state);
}

/** 注册一个待加载任务的权重（MB）。重复注册同一 id 会被忽略。 */
export function registerBootTask(id: string, weight: number): void {
  if (weights.has(id)) return;
  const w = Number.isFinite(weight) ? Math.max(0, weight) : 0;
  weights.set(id, w);
  total += w;
  emit();
}

/** 上报任务进度（0..1，单调递增）。文件下载到一半可用 xhr.onprogress 细粒度上报。 */
export function setBootTaskProgress(id: string, ratio: number): void {
  const w = weights.get(id);
  if (w === undefined) return;
  const prev = ratios.get(id) ?? 0;
  const next = Math.max(prev, Math.min(1, Number.isFinite(ratio) ? Math.max(0, ratio) : 0));
  if (next <= prev) return;
  ratios.set(id, next);
  done += (next - prev) * w;
  emit();
}

export function finishBootTask(id: string): void {
  setBootTaskProgress(id, 1);
}

export function subscribeBootProgress(fn: Listener): () => void {
  listeners.add(fn);
  fn(getBootProgress());
  return () => {
    listeners.delete(fn);
  };
}

/** 测试/热重载用：清空全部任务与进度 */
export function resetBootProgress(): void {
  weights.clear();
  ratios.clear();
  total = 0;
  done = 0;
  lastEmitAt = -Infinity;
}