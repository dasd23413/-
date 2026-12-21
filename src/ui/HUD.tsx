import React, { useState } from 'react';
import {
  Wrench,
  Camera,
  RotateCcw,
  Pause,
  Volume2,
  VolumeX,
  Music,
  Zap,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { CameraMode, LevelConfig } from '../game/types';
import { VehiclePhysics } from '../game/VehiclePhysics';

interface HUDProps {
  level: LevelConfig;
  speedKmh: number;
  clearPct: number;
  money: number;
  combo: VehiclePhysics['combo'];
  boostTank: number;
  isPlowing: boolean;
  gear: string;
  cameraMode: CameraMode;
  isMuted: boolean;
  isMusicMuted: boolean;
  hasNitro: boolean;
  onOpenShop: () => void;
  onCycleCamera: () => void;
  onResetVehicle: () => void;
  onToggleMute: () => void;
  onToggleMusicMute: () => void;
  onPause: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  level,
  speedKmh,
  clearPct,
  money,
  combo,
  boostTank,
  gear,
  cameraMode,
  isMuted,
  isMusicMuted,
  hasNitro,
  onOpenShop,
  onCycleCamera,
  onResetVehicle,
  onToggleMute,
  onToggleMusicMute,
  onPause,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const getCameraLabel = (mode: CameraMode) => {
    switch (mode) {
      case 'iso_high': return 'High Iso';
      case 'iso_close': return 'Close Chaser';
      case 'top_down': return 'Top Down';
    }
  };

  const isTargetReached = clearPct >= level.targetClearPct;

  return (
    <div className="absolute inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-4 md:p-6 overflow-hidden">
      {/* --- TOP CLUSTERS (World-Matched, Low-Occlusion) --- */}
      <div className="flex justify-between items-start w-full">
        {/* Top-Left: Level & Snow Clearance Progress */}
        <div className="pointer-events-auto bg-slate-900/90 border border-slate-700/80 rounded-2xl p-3.5 shadow-xl min-w-[240px] max-w-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-heading font-extrabold text-sm text-slate-100 truncate">
              {level.name}
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-slate-800 text-sky-400">
              Lvl {level.id}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 mb-1 font-medium">
            <span>Roads Cleared</span>
            <span className="tabular-nums font-bold text-slate-200">
              {clearPct}% <span className="text-slate-500">/ {level.targetClearPct}%</span>
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isTargetReached
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : 'bg-gradient-to-r from-sky-500 to-amber-400'
              }`}
              style={{ width: `${Math.min(100, (clearPct / level.targetClearPct) * 100)}%` }}
            />
          </div>
        </div>

        {/* Top-Right: Money, Speedometer & Nitro */}
        <div className="pointer-events-auto flex items-center gap-2">
          {/* Money Badge */}
          <div className="bg-slate-900/90 border border-slate-700/80 rounded-2xl px-3.5 py-2.5 shadow-xl flex items-center gap-2">
            <span className="text-amber-400 text-lg">🪙</span>
            <span className="font-heading font-extrabold text-amber-300 text-base tabular-nums">
              ${money.toLocaleString()}
            </span>
          </div>

          {/* Speed & Gear Badge */}
          <div className="bg-slate-900/90 border border-slate-700/80 rounded-2xl px-3.5 py-2.5 shadow-xl flex items-center gap-3">
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-400 leading-none mb-0.5">SPEED</div>
              <div className="font-heading font-extrabold text-lg text-slate-100 tabular-nums leading-none">
                {speedKmh} <span className="text-xs font-normal text-slate-400">km/h</span>
              </div>
            </div>

            <div
              className={`px-2 py-1 rounded-lg text-xs font-black font-heading ${
                gear === 'DRIFT'
                  ? 'bg-amber-500 text-slate-950 ring-2 ring-amber-300'
                  : gear === 'R'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {gear}
            </div>
          </div>

          {/* Nitro Gauge (if unlocked) */}
          {hasNitro && (
            <div className="bg-slate-900/90 border border-slate-700/80 rounded-2xl px-3 py-2.5 shadow-xl flex items-center gap-2">
              <Zap className="w-4 h-4 text-cyan-400 fill-cyan-400" />
              <div className="w-12 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-all duration-100"
                  style={{ width: `${boostTank}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* --- CENTER FLOATING DRIFT COMBO BANNER --- */}
      {combo.isActive && (
        <div className="mx-auto pointer-events-none transform -translate-y-6 transition-all duration-150">
          <div className="bg-gradient-to-r from-amber-600 via-orange-500 to-amber-600 text-slate-950 px-6 py-2.5 rounded-2xl shadow-2xl border-2 border-amber-300 flex items-center gap-3 font-heading font-black tracking-wide">
            <span className="text-lg animate-bounce">❄️</span>
            <div>
              <div className="text-base md:text-lg leading-tight uppercase font-extrabold flex items-center gap-2">
                <span>{combo.streakTitle}</span>
                <span className="text-xs bg-slate-950 text-amber-300 px-2 py-0.5 rounded-md font-bold">
                  +{Math.round(combo.currentPoints)} PTS
                </span>
              </div>
            </div>
            <span className="text-lg animate-bounce">❄️</span>
          </div>
        </div>
      )}

      {/* --- UNIFIED BOTTOM COLLAPSIBLE CONTROL DOCK --- */}
      <div className="w-full flex flex-col items-center pointer-events-auto">
        {/* Toggle Collapse Pill */}
        <button
          onClick={() => setDockCollapsed(!dockCollapsed)}
          className="mb-1.5 px-3 py-1 rounded-t-lg bg-slate-900/90 hover:bg-slate-800 border-t border-x border-slate-700/80 text-slate-400 hover:text-slate-200 text-xs font-semibold flex items-center gap-1 shadow-md transition-all active:scale-95"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" /> Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" /> Hide
            </>
          )}
        </button>

        {/* The Dock Bar */}
        {!dockCollapsed && (
          <div className="bg-slate-900/95 border border-slate-700/90 rounded-2xl px-4 py-2.5 shadow-2xl flex items-center gap-2 md:gap-3 flex-wrap justify-center max-w-[min(940px,94vw)]">
            {/* Garage / Shop Button */}
            <button
              onClick={onOpenShop}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all font-heading"
            >
              <Wrench className="w-3.5 h-3.5" />
              GARAGE UPGRADES
            </button>

            <div className="h-4 w-px bg-slate-700/80 hidden sm:block" />

            {/* Camera View Switcher */}
            <button
              onClick={onCycleCamera}
              className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 active:scale-95 transition-all"
              title="Change Camera Angle (Press C)"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span>{getCameraLabel(cameraMode)}</span>
              <span className="text-[10px] text-slate-400 ml-0.5">[C]</span>
            </button>

            {/* Reset Vehicle */}
            <button
              onClick={onResetVehicle}
              className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1.5 active:scale-95 transition-all"
              title="Reset Truck to Town Center (Press R)"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Reset</span>
              <span className="text-[10px] text-slate-400 ml-0.5">[R]</span>
            </button>

            <div className="h-4 w-px bg-slate-700/80 hidden sm:block" />

            {/* Cozy Music Toggle */}
            <button
              onClick={onToggleMusicMute}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700 text-slate-300 active:scale-95 transition-all"
              title="Toggle Cozy Alpine Music"
            >
              {isMusicMuted ? (
                <Music className="w-4 h-4 opacity-40" />
              ) : (
                <Music className="w-4 h-4 text-emerald-400" />
              )}
            </button>

            {/* Sound SFX Toggle */}
            <button
              onClick={onToggleMute}
              className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700 text-slate-300 active:scale-95 transition-all"
              title="Toggle Sound Effects"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-amber-400" />
              )}
            </button>

            {/* Pause Menu Button */}
            <button
              onClick={onPause}
              className="px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-750 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1 active:scale-95 transition-all"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
