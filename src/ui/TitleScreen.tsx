import React from 'react';
import { Play, Wrench, Volume2, VolumeX, Music, Award } from 'lucide-react';
import { LEVEL_CONFIGS } from '../game/GameManager';
import { soundManager } from '../audio/SoundManager';

interface TitleScreenProps {
  onStartGame: (levelIndex: number) => void;
  onOpenShop: () => void;
  selectedLevel: number;
  onSelectLevel: (lvl: number) => void;
  money: number;
  highScore: number;
  isMuted: boolean;
  isMusicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusicMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStartGame,
  onOpenShop,
  selectedLevel,
  onSelectLevel,
  money,
  highScore,
  isMuted,
  isMusicMuted,
  onToggleMute,
  onToggleMusicMute,
}) => {
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
      {/* Top Bar: Money & Sound Controls */}
      <div className="flex justify-between items-center w-full pointer-events-auto">
        <div className="flex items-center gap-3 bg-slate-900/90 border border-slate-700/80 rounded-2xl px-4 py-2 text-sm shadow-xl">
          <span className="text-amber-400 font-bold flex items-center gap-1.5 font-heading">
            🪙 ${money}
          </span>
          <span className="text-slate-400 text-xs">|</span>
          <span className="text-sky-300 font-medium text-xs flex items-center gap-1">
            <Award className="w-3.5 h-3.5" /> High Score: {highScore.toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onToggleMusicMute}
            className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800 transition-all shadow-lg active:scale-95"
            title="Toggle Cozy Music"
          >
            {isMusicMuted ? <Music className="w-4 h-4 opacity-40" /> : <Music className="w-4 h-4 text-emerald-400" />}
          </button>
          <button
            onClick={onToggleMute}
            className="p-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-800 transition-all shadow-lg active:scale-95"
            title="Toggle Sound Effects"
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          </button>
        </div>
      </div>

      {/* Hero Title & CTA (Calm Negative Space with bespoke SVG Title Lockup) */}
      <div className="max-w-xl mx-auto text-center pointer-events-auto my-auto py-6">
        {/* Bespoke Inline SVG Title Lockup */}
        <div className="flex justify-center mb-4">
          <svg
            className="w-full max-w-md h-auto drop-shadow-2xl"
            viewBox="0 0 460 125"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Mountain Crest Backing */}
            <path
              d="M30 115 L140 35 L190 75 L280 18 L360 82 L430 115 Z"
              fill="#1e293b"
              fillOpacity="0.85"
            />
            {/* Snow Caps */}
            <path
              d="M140 35 L120 52 L138 48 L152 56 Z"
              fill="#e2e8f0"
            />
            <path
              d="M280 18 L255 42 L275 36 L292 45 L310 39 Z"
              fill="#ffffff"
            />
            {/* Snowflake Emblem */}
            <circle cx="230" cy="52" r="16" fill="#0284c7" fillOpacity="0.2" />
            <path
              d="M230 40 L230 64 M218 52 L242 52 M222 44 L238 60 M222 60 L238 44"
              stroke="#38bdf8"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Text Title Lockup */}
            <text
              x="230"
              y="94"
              textAnchor="middle"
              className="font-extrabold tracking-wider"
              fill="#ffffff"
              style={{
                fontFamily: "'Outfit', sans-serif",
                fontSize: '34px',
                fontWeight: 900,
                letterSpacing: '0.08em',
              }}
            >
              ALPINE PLOW
            </text>
            <text
              x="230"
              y="114"
              textAnchor="middle"
              className="font-bold tracking-widest uppercase"
              fill="#fb923c"
              style={{
                fontFamily: "'Outfit', sans-serif",
                fontSize: '13px',
                fontWeight: 700,
                letterSpacing: '0.3em',
              }}
            >
              COZY SNOW DRIFT
            </text>
          </svg>
        </div>

        <p className="text-slate-200 text-sm md:text-base font-medium mb-6 drop-shadow-md">
          Clear the snowy streets of Pine Valley, drift sharp chalet corners, and upgrade your heavy-duty winter rig!
        </p>

        {/* Level Selector Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
          {LEVEL_CONFIGS.map((lvl, idx) => (
            <button
              key={lvl.id}
              onClick={() => {
                onSelectLevel(idx);
                soundManager.playCoinDing();
              }}
              className={`p-2.5 rounded-xl text-left border transition-all text-xs font-medium ${
                selectedLevel === idx
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-md ring-1 ring-amber-400/50'
                  : 'bg-slate-900/80 border-slate-700/60 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <div className="font-bold text-white text-xs truncate">Lvl {lvl.id}: {lvl.name}</div>
              <div className="text-[11px] text-slate-400">Target: {lvl.targetClearPct}%</div>
            </button>
          ))}
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            onClick={() => onStartGame(selectedLevel)}
            className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-base tracking-wide flex items-center justify-center gap-2.5 shadow-xl shadow-orange-950/40 hover:scale-[1.02] active:scale-[0.98] transition-all font-heading"
          >
            <Play className="w-5 h-5 fill-current" />
            START PLOWING
            <span className="text-xs bg-slate-950/20 px-2 py-0.5 rounded-md font-semibold text-slate-900">
              Space / Enter
            </span>
          </button>

          <button
            onClick={onOpenShop}
            className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-xl hover:scale-[1.02] active:scale-[0.98] transition-all font-heading"
          >
            <Wrench className="w-4 h-4 text-amber-400" />
            GARAGE SHOP
          </button>
        </div>
      </div>

      {/* Control Hint Line matched to genre */}
      <div className="w-full text-center pointer-events-auto">
        <div className="inline-block bg-slate-950/80 border border-slate-800 rounded-full px-5 py-2 text-xs text-slate-400 shadow-lg">
          <span className="text-amber-400 font-semibold">WASD / Arrows</span> Drive ·{' '}
          <span className="text-sky-300 font-semibold">Space</span> Handbrake & Drift ·{' '}
          <span className="text-orange-400 font-semibold">Shift</span> Nitro Boost ·{' '}
          <span className="text-slate-300 font-semibold">C</span> Camera Mode ·{' '}
          <span className="text-slate-300 font-semibold">R</span> Reset
        </div>
      </div>
    </div>
  );
};
