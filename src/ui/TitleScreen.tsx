import React from 'react';
import { Play, Map, ListChecks, Wrench, Home, Settings, Star, Award } from 'lucide-react';
import { SaveDataV2, ScreenId } from '../game/types';
import { getLevelById } from '../game/levels';
import { saveManager } from '../game/SaveManager';

interface TitleScreenProps {
  save: SaveDataV2;
  onStartQuickPlay: (levelId: number) => void;
  onNavigate: (screen: ScreenId) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  save,
  onStartQuickPlay,
  onNavigate,
}) => {
  const rank = saveManager.getDriverRank();
  const totalStars = Object.values(save.levelResults).reduce((sum, r) => sum + r.stars, 0);
  const currentLevel = getLevelById(save.unlockedLevel);

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 pointer-events-none">
      {/* Top Status Bar */}
      <div className="flex items-center justify-between gap-2 pointer-events-auto">
        <div className="flex items-center gap-2.5 bg-slate-900/92 border border-slate-700/80 rounded-2xl px-3.5 py-2 shadow-xl">
          <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 font-black text-xs">
            Lv.{rank.level}
          </div>
          <div className="leading-tight">
            <div className="text-[11px] font-bold text-slate-200">{rank.title}</div>
            <div className="flex items-center gap-2 text-[11px] text-amber-300 font-bold tabular-nums">
              <span>{save.coins.toLocaleString()} 金币</span>
              <span className="text-slate-500">·</span>
              <span className="text-sky-300 flex items-center gap-0.5">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" /> {totalStars}/60
              </span>
            </div>
          </div>
        </div>

        <button
          onClick={() => onNavigate('settings')}
          className="p-3 rounded-2xl bg-slate-900/92 border border-slate-700/80 text-slate-200 hover:bg-slate-800 shadow-xl active:scale-95 transition-transform"
          aria-label="设置"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      {/* Center-Bottom Title & Actions (Leaves top/middle 3D town live!) */}
      <div className="w-full max-w-md mx-auto flex flex-col items-center gap-4 pointer-events-auto pb-2">
        {/* Bespoke SVG Title Lockup */}
        <div className="w-full flex justify-center">
          <svg
            className="w-[300px] sm:w-[370px] h-auto drop-shadow-2xl"
            viewBox="0 0 420 128"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="M18 112 L120 26 L178 72 L256 12 L344 76 L402 112 Z" fill="#0f172a" fillOpacity="0.88" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="1.5" />
            <path d="M120 26 L98 46 L118 42 L134 52 Z" fill="#e2e8f0" />
            <path d="M256 12 L232 34 L254 28 L272 40 L288 33 Z" fill="#ffffff" />
            <circle cx="210" cy="44" r="14" fill="#f97316" fillOpacity="0.22" />
            <path d="M210 33 L210 55 M199 44 L221 44 M202 36 L218 52 M202 52 L218 36" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
            <text
              x="210"
              y="88"
              textAnchor="middle"
              fill="#ffffff"
              style={{ fontFamily: "'Outfit', sans-serif", fontSize: '30px', fontWeight: 900, letterSpacing: '0.06em' }}
            >
              雪地救援模拟器
            </text>
            <text
              x="210"
              y="108"
              textAnchor="middle"
              fill="#fb923c"
              style={{ fontFamily: "'Outfit', sans-serif", fontSize: '12px', fontWeight: 800, letterSpacing: '0.24em' }}
            >
              SNOW RESCUE SIMULATOR
            </text>
          </svg>
        </div>

        {/* Primary Play CTA */}
        <button
          onClick={() => onStartQuickPlay(currentLevel.id)}
          className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 text-slate-950 font-black text-base tracking-wide flex items-center justify-center gap-2.5 shadow-2xl border border-amber-300/70 active:scale-[0.98] transition-transform"
        >
          <Play className="w-5 h-5 fill-current" />
          <span>立即出勤 · 第 {currentLevel.id} 关「{currentLevel.name}」</span>
        </button>

        {/* Main Navigation Grid (Mobile Friendly >= 48px targets) */}
        <div className="w-full grid grid-cols-4 gap-2">
          <button
            onClick={() => onNavigate('map')}
            className="flex flex-col items-center justify-center gap-1 py-3 px-1 rounded-2xl bg-slate-900/92 border border-slate-700/80 text-slate-100 hover:bg-slate-800 active:scale-95 transition-transform shadow-lg"
          >
            <Map className="w-5 h-5 text-sky-400" />
            <span className="text-[11px] font-bold">任务地图</span>
          </button>

          <button
            onClick={() => onNavigate('levels')}
            className="flex flex-col items-center justify-center gap-1 py-3 px-1 rounded-2xl bg-slate-900/92 border border-slate-700/80 text-slate-100 hover:bg-slate-800 active:scale-95 transition-transform shadow-lg"
          >
            <ListChecks className="w-5 h-5 text-emerald-400" />
            <span className="text-[11px] font-bold">关卡选择</span>
          </button>

          <button
            onClick={() => onNavigate('garage')}
            className="flex flex-col items-center justify-center gap-1 py-3 px-1 rounded-2xl bg-slate-900/92 border border-slate-700/80 text-slate-100 hover:bg-slate-800 active:scale-95 transition-transform shadow-lg"
          >
            <Wrench className="w-5 h-5 text-amber-400" />
            <span className="text-[11px] font-bold">车辆车库</span>
          </button>

          <button
            onClick={() => onNavigate('base')}
            className="flex flex-col items-center justify-center gap-1 py-3 px-1 rounded-2xl bg-slate-900/92 border border-slate-700/80 text-slate-100 hover:bg-slate-800 active:scale-95 transition-transform shadow-lg"
          >
            <Home className="w-5 h-5 text-violet-400" />
            <span className="text-[11px] font-bold">救援基地</span>
          </button>
        </div>

        {/* Subtle PC hint */}
        <div className="hidden sm:flex items-center gap-2 text-[11px] text-slate-300 bg-slate-950/75 px-4 py-1.5 rounded-full border border-slate-800">
          <Award className="w-3.5 h-3.5 text-amber-400" />
          <span>支持手机触控摇杆与键盘 · WASD 驾驶 · E 工具/绞盘 · Space 手刹 · Esc 暂停</span>
        </div>
      </div>
    </div>
  );
};
