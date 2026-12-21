import React, { useRef, useState } from 'react';
import {
  Pause,
  Camera,
  RotateCcw,
  Fuel,
  HeartPulse,
  CheckCircle2,
  Circle,
  Anchor,
  Scissors,
  Users,
  Package,
  Snowflake,
  XCircle,
  Compass,
} from 'lucide-react';
import { CameraMode, HudSnapshot, LevelDefinition } from '../game/types';
import { TouchInputState } from '../game/GameManager';

interface PlayingHUDProps {
  level: LevelDefinition;
  hud: HudSnapshot | null;
  cameraMode: CameraMode;
  showMinimap: boolean;
  largeControls: boolean;
  floatingCoins: number | null;
  onTouchChange: (partial: Partial<TouchInputState>) => void;
  onActionTap: () => void;
  onDetachWinch: () => void;
  onCycleCamera: () => void;
  onResetVehicle: () => void;
  onPause: () => void;
}

export const PlayingHUD: React.FC<PlayingHUDProps> = ({
  level,
  hud,
  cameraMode,
  showMinimap,
  largeControls,
  floatingCoins,
  onTouchChange,
  onActionTap,
  onDetachWinch,
  onCycleCamera,
  onResetVehicle,
  onPause,
}) => {
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyPointerId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const [gasPressed, setGasPressed] = useState(false);
  const [brakePressed, setBrakePressed] = useState(false);
  const [hbPressed, setHbPressed] = useState(false);
  const [actPressed, setActPressed] = useState(false);

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onTouchChange({ steer: 0 });
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setJoyKnob({ x: kx, y: ky });

    // Right-handed yaw frame: left on screen => +steer, right => -steer
    const normX = Math.max(-1, Math.min(1, dx / maxR));
    onTouchChange({ steer: -normX });
  };

  const actionIcon = () => {
    const k = hud?.contextAction.kind;
    if (k === 'attach_winch' || k === 'reel_winch') return <Anchor className="w-6 h-6" />;
    if (k === 'clear_obstacle') return <Scissors className="w-6 h-6" />;
    if (k === 'rescue_person' || k === 'dropoff_person') return <Users className="w-6 h-6" />;
    if (k === 'pickup_cargo' || k === 'dropoff_cargo') return <Package className="w-6 h-6" />;
    return <Snowflake className="w-6 h-6" />;
  };

  const surfaceText =
    hud?.surface === 'ice'
      ? '冰面'
      : hud?.surface === 'deep_snow'
      ? '深雪'
      : hud?.surface === 'asphalt'
      ? '清理路面'
      : '雪地';

  const hasAction = hud && hud.contextAction.kind !== 'none';
  const actionHighlight =
    hasAction &&
    hud.contextAction.kind !== 'plow_boost';

  const camLabel = cameraMode === 'iso_high' ? '等距' : cameraMode === 'iso_close' ? '追尾' : '俯视';
  const btnScale = largeControls ? 'w-16 h-16' : 'w-14 h-14';
  const joySize = largeControls ? 'w-32 h-32' : 'w-28 h-28';

  return (
    <div className="absolute inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-3 sm:p-4 overflow-hidden">
      {/* === TOP BAR: Mission Objectives + Minimap + Pause === */}
      <div className="flex items-start justify-between gap-2 w-full">
        {/* Left: Compact Objective Card */}
        <div className="pointer-events-auto bg-slate-900/90 border border-slate-700/80 rounded-2xl p-2.5 shadow-xl max-w-[215px] sm:max-w-[260px]">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-xs font-black text-white truncate">
              #{level.id} {level.name}
            </span>
            {hud?.timeRemainingSec !== null && hud?.timeRemainingSec !== undefined && (
              <span
                className={`text-[11px] font-black tabular-nums px-1.5 py-0.5 rounded-md ${
                  hud.timeRemainingSec < 30
                    ? 'bg-rose-500/25 text-rose-300'
                    : 'bg-slate-800 text-sky-300'
                }`}
              >
                {hud.timeRemainingSec}s
              </span>
            )}
          </div>

          <div className="space-y-1">
            {(hud?.objectives || []).map((obj) => (
              <div key={obj.id} className="flex items-center justify-between gap-2 text-[11px]">
                <span className={`flex items-center gap-1 truncate ${obj.done ? 'text-emerald-300 line-through opacity-80' : 'text-slate-200'}`}>
                  {obj.done ? (
                    <CheckCircle2 className="w-3 h-3 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="w-3 h-3 shrink-0 text-amber-400" />
                  )}
                  <span className="truncate">{obj.label}</span>
                </span>
                <span className="font-bold tabular-nums text-sky-300 shrink-0">
                  {obj.current}/{obj.target}
                  {obj.unit}
                </span>
              </div>
            ))}
          </div>

          {/* Nearest Target Distance */}
          {hud?.distanceToTargetM !== null && hud?.distanceToTargetM !== undefined && (
            <div className="mt-1.5 pt-1 border-t border-slate-800 flex items-center justify-between text-[10px] text-amber-300 font-bold">
              <span className="flex items-center gap-1 truncate">
                <Compass className="w-3 h-3 shrink-0" /> {hud.activeTargetLabel}
              </span>
              <span className="tabular-nums shrink-0">{hud.distanceToTargetM}m</span>
            </div>
          )}
        </div>

        {/* Right: Mini Radar + Utility Buttons */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={onCycleCamera}
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 text-[11px] font-bold flex items-center gap-1 active:scale-95"
              title="切换视角 (C)"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">{camLabel}</span>
            </button>
            <button
              onClick={onResetVehicle}
              className="p-2 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-200 active:scale-95"
              title="复位车辆 (R)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onPause}
              className="p-2 rounded-xl bg-slate-900/90 border border-slate-700/80 text-white active:scale-95"
              title="暂停 (Esc)"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Mini Radar */}
          {showMinimap && hud && (
            <div className="w-[74px] h-[74px] sm:w-[90px] sm:h-[90px] rounded-2xl bg-slate-950/90 border border-slate-700/80 relative overflow-hidden shadow-xl">
              <div className="absolute inset-0 opacity-20">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-sky-400" />
                <div className="absolute top-1/2 left-0 right-0 h-px bg-sky-400" />
              </div>
              {hud.blips.map((b, i) => {
                // Map -72..+72 -> 8..92%
                const xPct = 50 + (b.x / 72) * 42;
                const zPct = 50 + (b.z / 72) * 42;
                return (
                  <div
                    key={i}
                    style={{
                      left: `${Math.max(5, Math.min(95, xPct))}%`,
                      top: `${Math.max(5, Math.min(95, zPct))}%`,
                      backgroundColor: b.color,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full ${
                      b.kind === 'player'
                        ? 'w-2.5 h-2.5 border border-slate-950 z-10'
                        : b.kind === 'safe'
                        ? 'w-2.5 h-2.5'
                        : b.kind === 'objective'
                        ? 'w-2 h-2'
                        : 'w-1.5 h-1.5 opacity-80'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* === CENTER BANNERS & FLOATING REWARDS === */}
      <div className="flex flex-col items-center gap-2 pointer-events-none">
        {hud?.statusBanner && (
          <div className="bg-slate-950/92 border border-amber-400/70 text-amber-200 px-4 py-1.5 rounded-full text-xs font-extrabold shadow-xl">
            {hud.statusBanner}
          </div>
        )}
        {floatingCoins !== null && (
          <div className="bg-amber-500 text-slate-950 px-3 py-1 rounded-full text-xs font-black shadow-lg">
            +{floatingCoins} 金币
          </div>
        )}
        {hud?.serviceHint === 'gas' && (
          <div className="bg-amber-500/25 border border-amber-400 text-amber-200 px-3 py-1 rounded-full text-[11px] font-bold">
            加油站自动加油中...
          </div>
        )}
        {hud?.serviceHint === 'repair' && (
          <div className="bg-emerald-500/25 border border-emerald-400 text-emerald-200 px-3 py-1 rounded-full text-[11px] font-bold">
            维修站自动修复中...
          </div>
        )}
        {hud?.winchConnected && (
          <div className="bg-slate-900/92 border border-sky-400/70 px-3.5 py-1.5 rounded-xl flex items-center gap-2 text-[11px] font-bold text-white shadow-lg">
            <Anchor className="w-3.5 h-3.5 text-sky-400" />
            <span>缆长 {hud.winchLength}m</span>
            <div className="w-16 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-700">
              <div
                className={`h-full ${hud.winchTension > 0.78 ? 'bg-rose-500' : hud.winchTension > 0.45 ? 'bg-amber-400' : 'bg-sky-400'}`}
                style={{ width: `${Math.round(hud.winchTension * 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* === BOTTOM CONTROLS: Left Joystick · Center Vitals · Right Pedals & Tool === */}
      <div className="w-full flex flex-col gap-2">
        {/* Compact Vitals Strip above controls */}
        <div className="mx-auto flex items-center gap-2.5 bg-slate-900/90 border border-slate-700/80 rounded-full px-3.5 py-1.5 text-[11px] font-bold shadow-lg">
          <span className="text-white tabular-nums">
            {hud?.speedKmh ?? 0} <span className="text-slate-400 text-[10px]">km/h</span>
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] font-black">
            {hud?.gear ?? 'P'}
          </span>
          <span className="text-sky-300 text-[10px]">{surfaceText}</span>
          <span className={`flex items-center gap-1 tabular-nums ${(hud?.fuelPct ?? 100) < 25 ? 'text-rose-400' : 'text-amber-300'}`}>
            <Fuel className="w-3.5 h-3.5" /> {hud?.fuelPct ?? 100}%
          </span>
          <span className={`flex items-center gap-1 tabular-nums ${(hud?.healthPct ?? 100) < 35 ? 'text-rose-400' : 'text-emerald-300'}`}>
            <HeartPulse className="w-3.5 h-3.5" /> {hud?.healthPct ?? 100}%
          </span>
        </div>

        {/* Multi-Touch Control Row */}
        <div className="w-full flex items-end justify-between gap-2 pb-1">
          {/* Left: Virtual Steering Joystick */}
          <div
            ref={joyBaseRef}
            onPointerDown={handleJoyStart}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyEnd}
            onPointerCancel={handleJoyEnd}
            className={`pointer-events-auto touch-none relative ${joySize} rounded-full bg-slate-900/72 border-2 border-slate-500/70 flex items-center justify-center shadow-2xl`}
          >
            <span className="absolute left-2 text-[10px] font-black text-slate-400">◀</span>
            <span className="absolute right-2 text-[10px] font-black text-slate-400">▶</span>
            <div
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
              className="w-12 h-12 rounded-full bg-gradient-to-br from-slate-200 to-slate-400 border-2 border-white shadow-lg flex items-center justify-center text-slate-900 text-[10px] font-black"
            >
              转向
            </div>
          </div>

          {/* Right: Tool Action + Handbrake + Brake/Reverse + Gas */}
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            {/* Upper row: Tool Action + Winch Detach */}
            <div className="flex items-center gap-2">
              {hud?.winchConnected && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    onDetachWinch();
                  }}
                  className="touch-none px-3 py-2.5 rounded-2xl bg-rose-600/90 border border-rose-300 text-white text-xs font-black flex items-center gap-1 shadow-xl active:scale-95"
                >
                  <XCircle className="w-4 h-4" /> 断开
                </button>
              )}

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setActPressed(true);
                  onActionTap();
                  onTouchChange({ actionHeld: true });
                }}
                onPointerUp={() => {
                  setActPressed(false);
                  onTouchChange({ actionHeld: false });
                }}
                onPointerCancel={() => {
                  setActPressed(false);
                  onTouchChange({ actionHeld: false });
                }}
                className={`touch-none px-4 py-2.5 rounded-2xl border-2 font-black text-xs flex items-center gap-2 shadow-xl transition-transform ${
                  actPressed ? 'scale-95' : ''
                } ${
                  actionHighlight
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 border-amber-200 text-slate-950'
                    : 'bg-slate-900/88 border-slate-600 text-slate-100'
                }`}
              >
                {actionIcon()}
                <div className="text-left leading-tight">
                  <div>{hud?.contextAction.label || '工具'}</div>
                  {hud?.contextAction.subLabel && (
                    <div className="text-[10px] font-semibold opacity-80">{hud.contextAction.subLabel}</div>
                  )}
                </div>
              </button>
            </div>

            {/* Lower row: Handbrake · Brake/Rev · Gas */}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setHbPressed(true);
                  onTouchChange({ handbrake: true });
                }}
                onPointerUp={() => {
                  setHbPressed(false);
                  onTouchChange({ handbrake: false });
                }}
                onPointerCancel={() => {
                  setHbPressed(false);
                  onTouchChange({ handbrake: false });
                }}
                className={`touch-none w-12 h-12 rounded-2xl border-2 text-[11px] font-black shadow-xl ${
                  hbPressed
                    ? 'bg-amber-500 border-amber-200 text-slate-950 scale-95'
                    : 'bg-slate-900/82 border-slate-600 text-slate-200'
                }`}
              >
                手刹
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setBrakePressed(true);
                  onTouchChange({ brake: 1 });
                }}
                onPointerUp={() => {
                  setBrakePressed(false);
                  onTouchChange({ brake: 0 });
                }}
                onPointerCancel={() => {
                  setBrakePressed(false);
                  onTouchChange({ brake: 0 });
                }}
                className={`touch-none ${btnScale} rounded-2xl border-2 text-xs font-black shadow-xl flex flex-col items-center justify-center ${
                  brakePressed
                    ? 'bg-rose-500 border-rose-200 text-white scale-95'
                    : 'bg-rose-950/85 border-rose-500/70 text-rose-100'
                }`}
              >
                <span>倒车</span>
                <span className="text-[10px] opacity-75">刹车</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setGasPressed(true);
                  onTouchChange({ throttle: 1 });
                }}
                onPointerUp={() => {
                  setGasPressed(false);
                  onTouchChange({ throttle: 0 });
                }}
                onPointerCancel={() => {
                  setGasPressed(false);
                  onTouchChange({ throttle: 0 });
                }}
                className={`touch-none ${largeControls ? 'w-20 h-20' : 'w-16 h-16'} rounded-2xl border-2 text-sm font-black shadow-xl flex flex-col items-center justify-center ${
                  gasPressed
                    ? 'bg-emerald-400 border-white text-slate-950 scale-95'
                    : 'bg-emerald-600/90 border-emerald-300/80 text-white'
                }`}
              >
                <span>油门</span>
                <span className="text-[10px] opacity-85">前进</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
