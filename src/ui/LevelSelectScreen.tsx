import React, { useState } from 'react';
import { ArrowLeft, Lock, Play, Star, Clock, Truck, CloudSnow, Moon, Snowflake } from 'lucide-react';
import { CHAPTERS, LEVELS } from '../game/levels';
import { VEHICLE_MAP } from '../game/vehicles';
import { SaveDataV2 } from '../game/types';

interface LevelSelectScreenProps {
  save: SaveDataV2;
  initialChapterId?: number;
  onStartLevel: (levelId: number) => void;
  onBack: () => void;
}

export const LevelSelectScreen: React.FC<LevelSelectScreenProps> = ({
  save,
  initialChapterId = 1,
  onStartLevel,
  onBack,
}) => {
  const [chapterId, setChapterId] = useState(initialChapterId);
  const chapter = CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0];
  const chapterLevels = LEVELS.filter((l) => l.chapterId === chapterId);

  const weatherBadge = (w: string) => {
    if (w === 'night_blizzard') return { label: '夜间暴雪', icon: <Moon className="w-3 h-3" />, cls: 'bg-indigo-500/20 text-indigo-300' };
    if (w === 'night_clear') return { label: '夜间晴冷', icon: <Moon className="w-3 h-3" />, cls: 'bg-indigo-500/20 text-indigo-200' };
    if (w === 'blizzard') return { label: '暴风雪', icon: <CloudSnow className="w-3 h-3" />, cls: 'bg-sky-500/20 text-sky-200' };
    if (w === 'flurries') return { label: '中雪', icon: <Snowflake className="w-3 h-3" />, cls: 'bg-cyan-500/20 text-cyan-200' };
    return { label: '晴朗初雪', icon: <Snowflake className="w-3 h-3" />, cls: 'bg-emerald-500/20 text-emerald-200' };
  };

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/95 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-slate-900">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <h2 className="font-heading font-black text-base text-white">关卡选择 (20 关)</h2>
        <div className="text-xs font-bold text-amber-300 tabular-nums">{save.coins.toLocaleString()} 金币</div>
      </div>

      {/* Chapter Tabs */}
      <div className="flex gap-2 overflow-x-auto px-4 py-2.5 bg-slate-900/70 border-b border-slate-800 shrink-0">
        {CHAPTERS.map((ch) => (
          <button
            key={ch.id}
            onClick={() => setChapterId(ch.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors ${
              ch.id === chapterId
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-750'
            }`}
          >
            {ch.id}. {ch.enName}
          </button>
        ))}
      </div>

      {/* Chapter Banner */}
      <div className="px-4 py-3 bg-slate-900/40 border-b border-slate-800/70">
        <div className="font-extrabold text-sm text-white">{chapter.name}</div>
        <div className="text-xs text-slate-400 mt-0.5">{chapter.description}</div>
      </div>

      {/* Level Cards */}
      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start max-w-4xl w-full mx-auto">
        {chapterLevels.map((lvl) => {
          const unlocked = lvl.id <= save.unlockedLevel;
          const rec = save.levelResults[lvl.id];
          const stars = rec?.stars || 0;
          const wb = weatherBadge(lvl.weather);
          const veh = VEHICLE_MAP[lvl.recommendedVehicle];

          return (
            <div
              key={lvl.id}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                unlocked
                  ? 'bg-slate-900 border-slate-700'
                  : 'bg-slate-950 border-slate-800/80 opacity-60'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-1.5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-slate-800 text-sky-300 tabular-nums">
                        #{lvl.id}
                      </span>
                      <span className="text-sm font-extrabold text-white">{lvl.name}</span>
                    </div>
                    <div className="text-[11px] text-amber-300/90 font-semibold mt-0.5">{lvl.subtitle}</div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {[1, 2, 3].map((i) => (
                      <Star
                        key={i}
                        className={`w-4 h-4 ${i <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}`}
                      />
                    ))}
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed mb-2.5">{lvl.description}</p>

                <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                  <span className={`px-2 py-1 rounded-lg flex items-center gap-1 ${wb.cls}`}>
                    {wb.icon} {wb.label}
                  </span>
                  <span className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 flex items-center gap-1">
                    <Truck className="w-3 h-3 text-amber-400" /> 推荐: {veh.name}
                  </span>
                  {lvl.timeLimitSec && (
                    <span className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3 text-sky-400" /> {lvl.timeLimitSec}s
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                <div className="text-[11px] text-slate-400">
                  奖励 <span className="text-amber-300 font-bold">{lvl.coinReward} 金币</span> · <span className="text-sky-300 font-bold">{lvl.xpReward} XP</span>
                </div>

                {unlocked ? (
                  <button
                    onClick={() => onStartLevel(lvl.id)}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 active:scale-95 transition-transform"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> 出勤
                  </button>
                ) : (
                  <span className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-500 text-xs font-bold flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> 待解锁
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
