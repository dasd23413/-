import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Award, AlertTriangle, Star, CheckCircle2, ArrowRight, RotateCcw, Wrench, Map } from 'lucide-react';
import { MissionEndSummary } from '../game/types';
import { VEHICLE_MAP } from '../game/vehicles';

interface ResultModalProps {
  summary: MissionEndSummary;
  hasNextLevel: boolean;
  onNextLevel: () => void;
  onRetry: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
}

export const ResultModal: React.FC<ResultModalProps> = ({
  summary,
  hasNextLevel,
  onNextLevel,
  onRetry,
  onOpenGarage,
  onOpenMap,
}) => {
  const [shownCoins, setShownCoins] = useState(0);

  useEffect(() => {
    if (summary.success) {
      confetti({
        particleCount: 70,
        spread: 68,
        origin: { y: 0.55 },
        colors: ['#38bdf8', '#f59e0b', '#ffffff', '#22c55e'],
      });
    }
    const target = summary.coinsEarned;
    let cur = 0;
    const step = Math.max(1, Math.ceil(target / 18));
    const timer = window.setInterval(() => {
      cur = Math.min(target, cur + step);
      setShownCoins(cur);
      if (cur >= target) clearInterval(timer);
    }, 28);
    return () => clearInterval(timer);
  }, [summary]);

  const failText =
    summary.failReason === 'time_up'
      ? '救援超时，暴雪封锁加剧'
      : summary.failReason === 'out_of_fuel'
      ? '燃油耗尽，车辆抛锚在雪中'
      : '车身受损严重，需要返厂维修';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/88 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl p-5 text-center shadow-2xl">
        <div
          className={`w-16 h-16 rounded-2xl mx-auto mb-3 flex items-center justify-center shadow-lg ${
            summary.success
              ? 'bg-gradient-to-tr from-amber-500 to-orange-400 text-slate-950'
              : 'bg-rose-500/20 border border-rose-500/50 text-rose-400'
          }`}
        >
          {summary.success ? <Award className="w-9 h-9" /> : <AlertTriangle className="w-9 h-9" />}
        </div>

        <h2 className="font-heading font-black text-2xl text-white">
          {summary.success ? '救援成功！' : '任务失败'}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5 mb-4">
          第 {summary.levelId} 关 · {summary.levelName}
          {!summary.success && <span className="block text-rose-300 mt-1">{failText}</span>}
        </p>

        {/* Stars */}
        {summary.success && (
          <div className="flex items-center justify-center gap-2 mb-4">
            {[1, 2, 3].map((i) => (
              <Star
                key={i}
                className={`w-8 h-8 transition-transform ${
                  i <= summary.stars
                    ? 'fill-amber-400 text-amber-400 scale-110'
                    : 'text-slate-700'
                }`}
              />
            ))}
          </div>
        )}

        {/* Criteria breakdown */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 mb-4 space-y-1.5 text-left text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-300 flex items-center gap-1.5">
              <CheckCircle2 className={`w-3.5 h-3.5 ${summary.starChecks.mainComplete ? 'text-emerald-400' : 'text-slate-600'}`} />
              一星：完成主要救援目标
            </span>
            <span className="font-bold text-slate-400 tabular-nums">{summary.elapsedSec}s</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-300 flex items-center gap-1.5">
              <CheckCircle2 className={`w-3.5 h-3.5 ${summary.starChecks.timeOk ? 'text-emerald-400' : 'text-slate-600'}`} />
              二星：高效率准时完成
            </span>
            <span className={summary.starChecks.timeOk ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
              {summary.starChecks.timeOk ? '达成' : '未达成'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-300 flex items-center gap-1.5">
              <CheckCircle2 className={`w-3.5 h-3.5 ${summary.starChecks.damageOk ? 'text-emerald-400' : 'text-slate-600'}`} />
              三星：低损伤安全作业
            </span>
            <span className="font-bold text-slate-300 tabular-nums">损伤 {summary.damagePct}%</span>
          </div>
        </div>

        {/* Reward counters */}
        <div className="grid grid-cols-2 gap-2.5 mb-4">
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl py-2.5 px-3">
            <div className="text-[10px] text-slate-400 font-bold">获得金币</div>
            <div className="text-xl font-black text-amber-300 tabular-nums">+{shownCoins}</div>
          </div>
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl py-2.5 px-3">
            <div className="text-[10px] text-slate-400 font-bold">获得经验</div>
            <div className="text-xl font-black text-sky-300 tabular-nums">+{summary.xpEarned}</div>
          </div>
        </div>

        {summary.newVehicleUnlocked && (
          <div className="mb-4 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
            已解锁新车：{VEHICLE_MAP[summary.newVehicleUnlocked].name}
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col gap-2">
          {summary.success && hasNextLevel ? (
            <button
              onClick={onNextLevel}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 active:scale-95"
            >
              下一关 <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={onRetry}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 active:scale-95"
            >
              <RotateCcw className="w-4 h-4" /> 重新挑战
            </button>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={onRetry}
              className="py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold flex items-center justify-center gap-1 active:scale-95"
            >
              <RotateCcw className="w-3.5 h-3.5" /> 重玩
            </button>
            <button
              onClick={onOpenGarage}
              className="py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold flex items-center justify-center gap-1 active:scale-95"
            >
              <Wrench className="w-3.5 h-3.5 text-amber-400" /> 车库
            </button>
            <button
              onClick={onOpenMap}
              className="py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold flex items-center justify-center gap-1 active:scale-95"
            >
              <Map className="w-3.5 h-3.5 text-sky-400" /> 地图
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
