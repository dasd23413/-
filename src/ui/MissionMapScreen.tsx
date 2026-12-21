import React from 'react';
import { ArrowLeft, Lock, Star, Snowflake, CloudSnow, Moon } from 'lucide-react';
import { CHAPTERS, LEVELS } from '../game/levels';
import { SaveDataV2 } from '../game/types';

interface MissionMapScreenProps {
  save: SaveDataV2;
  onSelectChapter: (chapterId: number) => void;
  onBack: () => void;
}

export const MissionMapScreen: React.FC<MissionMapScreenProps> = ({
  save,
  onSelectChapter,
  onBack,
}) => {
  const getChapterStats = (levelIds: number[]) => {
    let stars = 0;
    let cleared = 0;
    let unlocked = false;
    levelIds.forEach((id) => {
      if (id <= save.unlockedLevel) unlocked = true;
      const rec = save.levelResults[id];
      if (rec?.completed) cleared++;
      if (rec) stars += rec.stars;
    });
    return { stars, maxStars: levelIds.length * 3, cleared, total: levelIds.length, unlocked };
  };

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/92 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-slate-900">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <h2 className="font-heading font-black text-base text-white tracking-wide">救援任务地图</h2>
        <div className="text-xs font-bold text-amber-300 tabular-nums">{save.coins.toLocaleString()} 金币</div>
      </div>

      {/* Interactive Stylized Alpine Route Map */}
      <div className="relative flex-1 overflow-hidden">
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="w-full h-full">
          {/* Sky/snow gradient */}
          <defs>
            <linearGradient id="mapBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e293b" />
              <stop offset="50%" stopColor="#0f2537" />
              <stop offset="100%" stopColor="#143045" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#mapBg)" />

          {/* Stylized Contour Peaks */}
          <polygon points="0,100 15,62 34,100" fill="#1e3a52" opacity="0.5" />
          <polygon points="22,100 44,44 68,100" fill="#173046" opacity="0.65" />
          <polygon points="52,100 76,10 100,100" fill="#23415c" opacity="0.6" />
          <polygon points="76,10 68,26 76,22 83,28" fill="#cbd5e1" opacity="0.6" />

          {/* Route Connections */}
          <path
            d={`M ${CHAPTERS.map((c) => `${c.mapX} ${c.mapY}`).join(' L ')}`}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="0.9"
            strokeDasharray="2.2 1.8"
            opacity="0.7"
          />
        </svg>

        {/* Chapter Nodes */}
        {CHAPTERS.map((ch) => {
          const st = getChapterStats(ch.levelIds);
          const firstLvl = LEVELS.find((l) => l.id === ch.levelIds[0]);
          return (
            <button
              key={ch.id}
              onClick={() => st.unlocked && onSelectChapter(ch.id)}
              disabled={!st.unlocked}
              style={{ left: `${ch.mapX}%`, top: `${ch.mapY}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-[158px] sm:w-[190px] p-2.5 rounded-2xl border text-left shadow-2xl transition-transform ${
                st.unlocked
                  ? 'bg-slate-900/95 border-slate-600 hover:border-amber-400 active:scale-95'
                  : 'bg-slate-950/90 border-slate-800 opacity-65 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span
                  className="text-[10px] font-black px-2 py-0.5 rounded-md text-slate-950"
                  style={{ backgroundColor: st.unlocked ? ch.themeColor : '#64748b' }}
                >
                  第 {ch.id} 章
                </span>
                {st.unlocked ? (
                  <span className="flex items-center gap-0.5 text-[11px] font-bold text-amber-300 tabular-nums">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {st.stars}/{st.maxStars}
                  </span>
                ) : (
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                )}
              </div>
              <div className="text-xs font-extrabold text-white truncate">{ch.name}</div>
              <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                <span>通关 {st.cleared}/{st.total}</span>
                <span className="flex items-center gap-1">
                  {firstLvl?.weather.includes('night') ? (
                    <Moon className="w-3 h-3 text-indigo-300" />
                  ) : firstLvl?.weather.includes('blizzard') ? (
                    <CloudSnow className="w-3 h-3 text-sky-300" />
                  ) : (
                    <Snowflake className="w-3 h-3 text-cyan-300" />
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Legend */}
      <div className="px-4 py-3 border-t border-slate-800 bg-slate-900 flex items-center justify-between text-[11px] text-slate-300">
        <span>点击已解锁章节进入 20 个救援关卡</span>
        <span className="text-sky-300 font-bold">已解锁至第 {save.unlockedLevel} 关</span>
      </div>
    </div>
  );
};
