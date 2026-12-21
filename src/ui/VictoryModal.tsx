import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Award, ArrowRight, Play, Wrench, RotateCcw } from 'lucide-react';
import { LevelConfig } from '../game/types';

interface VictoryModalProps {
  level: LevelConfig;
  clearPct: number;
  cashEarned: number;
  hasNextLevel: boolean;
  onNextLevel: () => void;
  onContinueFreeRoam: () => void;
  onOpenShop: () => void;
  onRestartLevel: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  level,
  clearPct,
  cashEarned,
  hasNextLevel,
  onNextLevel,
  onContinueFreeRoam,
  onOpenShop,
  onRestartLevel,
}) => {
  useEffect(() => {
    // Festive winter confetti burst!
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#38bdf8', '#f59e0b', '#ffffff', '#60a5fa'],
    });
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85">
      <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl p-6 text-center animate-in fade-in zoom-in-95 duration-200">
        {/* Festive Icon */}
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-400 mx-auto flex items-center justify-center shadow-lg shadow-orange-950/50 mb-4">
          <Award className="w-9 h-9 text-slate-950" />
        </div>

        <h2 className="text-2xl font-black text-white font-heading tracking-wide mb-1">
          ROADS CLEARED!
        </h2>
        <p className="text-xs text-slate-400 mb-5">
          Outstanding job on <span className="text-sky-300 font-semibold">{level.name}</span>!
        </p>

        {/* Stats Card */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 mb-6 grid grid-cols-2 gap-3 text-left">
          <div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase">Clearance</div>
            <div className="text-xl font-black text-emerald-400 font-heading tabular-nums">
              {clearPct}%
            </div>
            <div className="text-[10px] text-slate-500">Goal: {level.targetClearPct}%</div>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-400 uppercase">Bonus Reward</div>
            <div className="text-xl font-black text-amber-300 font-heading tabular-nums">
              +${cashEarned}
            </div>
            <div className="text-[10px] text-slate-500">Town Patrol Bonus</div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-2.5">
          {hasNextLevel ? (
            <button
              onClick={onNextLevel}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-xl shadow-orange-950/40 active:scale-95 transition-all font-heading"
            >
              NEXT LEVEL <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <div className="text-xs text-amber-300 font-bold mb-1">
              🎉 Congratulations! You have mastered all town routes!
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onContinueFreeRoam}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all font-heading"
            >
              <Play className="w-3.5 h-3.5 text-sky-400" />
              KEEP PLOWING
            </button>

            <button
              onClick={onOpenShop}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition-all font-heading"
            >
              <Wrench className="w-3.5 h-3.5 text-amber-400" />
              GARAGE
            </button>
          </div>

          <button
            onClick={onRestartLevel}
            className="w-full py-2 rounded-xl text-slate-400 hover:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3 h-3" /> Replay This Level
          </button>
        </div>
      </div>
    </div>
  );
};
