import React from 'react';
import { Play, RotateCcw, Wrench, Home, Volume2, VolumeX, Music } from 'lucide-react';
import { LevelConfig } from '../game/types';

interface PauseModalProps {
  level: LevelConfig;
  onResume: () => void;
  onRestart: () => void;
  onOpenShop: () => void;
  onReturnTitle: () => void;
  isMuted: boolean;
  isMusicMuted: boolean;
  onToggleMute: () => void;
  onToggleMusicMute: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  level,
  onResume,
  onRestart,
  onOpenShop,
  onReturnTitle,
  isMuted,
  isMusicMuted,
  onToggleMute,
  onToggleMusicMute,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl p-6 text-center animate-in fade-in zoom-in-95 duration-150">
        <h2 className="text-xl font-extrabold text-white font-heading tracking-wide mb-1">
          GAME PAUSED
        </h2>
        <p className="text-xs text-slate-400 mb-5">
          {level.name} · Target: {level.targetClearPct}%
        </p>

        {/* Buttons List */}
        <div className="flex flex-col gap-2.5 mb-5">
          <button
            onClick={onResume}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all font-heading"
          >
            <Play className="w-4 h-4 fill-current" />
            RESUME
          </button>

          <button
            onClick={onOpenShop}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all font-heading"
          >
            <Wrench className="w-3.5 h-3.5 text-amber-400" />
            GARAGE UPGRADES
          </button>

          <button
            onClick={onRestart}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 active:scale-95 transition-all font-heading"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
            RESTART LEVEL
          </button>

          <button
            onClick={onReturnTitle}
            className="w-full py-2.5 rounded-xl bg-slate-850 hover:bg-slate-800 border border-slate-750 text-slate-400 hover:text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 active:scale-95 transition-all"
          >
            <Home className="w-3.5 h-3.5" />
            MAIN MENU
          </button>
        </div>

        {/* Quick Audio Toggles */}
        <div className="pt-4 border-t border-slate-800 flex justify-center gap-3">
          <button
            onClick={onToggleMusicMute}
            className="p-2.5 rounded-xl bg-slate-800/90 text-slate-300 hover:text-white transition-colors"
            title="Toggle Music"
          >
            {isMusicMuted ? <Music className="w-4 h-4 opacity-40" /> : <Music className="w-4 h-4 text-emerald-400" />}
          </button>
          <button
            onClick={onToggleMute}
            className="p-2.5 rounded-xl bg-slate-800/90 text-slate-300 hover:text-white transition-colors"
            title="Toggle Sound Effects"
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          </button>
        </div>
      </div>
    </div>
  );
};
