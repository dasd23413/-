import React, { memo, useEffect, useRef, useState } from 'react';
import {
  Pause, RotateCcw, HeartPulse, CheckCircle2, Circle, Anchor, Scissors, Users, Package, Snowflake,
  XCircle, Compass, DoorOpen, Footprints, Wrench, Stethoscope, Link2, Lightbulb, Timer, Mountain,
  Truck, Car, ChevronUp, ChevronDown, Hand, Route, Zap, Anchor as AnchorIcon, Snowflake as ChainIcon,
} from 'lucide-react';
import { EquipmentId, HudSnapshot, LevelDefinition, ObjectiveKind, SurfaceType } from '../game/types';
import { TouchInputState } from '../game/GameManager';
import { t } from '../i18n';
import type { I18nKey } from '../i18n';

const EQUIP_ICONS: Record<EquipmentId, React.ReactNode> = {
  heavy_winch: <AnchorIcon className="w-3 h-3" />,
  snow_chains: <ChainIcon className="w-3 h-3" />,
  tow_strap: <Link2 className="w-3 h-3" />,
  search_light: <Lightbulb className="w-3 h-3" />,
  repair_kit: <Wrench className="w-3 h-3" />,
  medical_kit: <Stethoscope className="w-3 h-3" />,
};

/** v9 P5: HUD objectives are icon-first — each objective kind gets a glyph so the bar reads at a glance */
const OBJECTIVE_ICONS: Record<ObjectiveKind, React.ReactNode> = {
  clear_snow: <Snowflake className="w-4 h-4" />,
  push_mounds: <Mountain className="w-4 h-4" />,
  clear_obstacle: <Scissors className="w-4 h-4" />,
  tow_vehicle: <Truck className="w-4 h-4" />,
  rescue_person: <Users className="w-4 h-4" />,
  deliver_cargo: <Package className="w-4 h-4" />,
  treat_person: <Stethoscope className="w-4 h-4" />,
};

/** v9 P5: surface is shown as an icon chip (color-coded) instead of a text label */
const SURFACE_ICON: Record<SurfaceType, { icon: React.ReactNode; cls: string; nameKey: I18nKey }> = {
  snow: { icon: <Snowflake className="w-3.5 h-3.5" />, cls: 'text-sky-200', nameKey: 'surface.snow' },
  deep_snow: { icon: <Mountain className="w-3.5 h-3.5" />, cls: 'text-indigo-200', nameKey: 'surface.deep_snow' },
  ice: { icon: <Snowflake className="w-3.5 h-3.5" />, cls: 'text-cyan-200', nameKey: 'surface.ice' },
  asphalt: { icon: <Route className="w-3.5 h-3.5" />, cls: 'text-amber-200', nameKey: 'surface.asphalt' },
  offroad: { icon: <Mountain className="w-3.5 h-3.5" />, cls: 'text-slate-200', nameKey: 'surface.offroad' },
};

/** Short haptic tick on mobile; silently ignored on desktop */
function haptic(ms = 12) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    /* unsupported */
  }
}

const ORANGE = '#FF7A1A';
const RED = '#E5484D';
const GREEN = '#3DD68C';
const AMBER = '#F5B544';
const TEXT = '#F4F8FD';
const DIM = 'rgba(244,248,253,.86)';
const HAIR = '1px solid rgba(255,255,255,.28)';
const SHADOW = '0 1px 2px rgba(3,8,15,.95), 0 1px 8px rgba(3,8,15,.8)';
// v13 UI-consistency tokens: one scrim + one stroke weight for every floating HUD surface,
// one type scale (Outfit for numerals, Jakarta for labels, 2.2px lucide strokes everywhere).
// v15 P9: panels are near-opaque dark navy so labels stay readable over bright snow / white fog.
const PANEL = 'rgba(7,12,21,.9)';
const PANEL_SOFT = 'rgba(7,12,21,.82)';
const STROKE = '1px solid rgba(255,255,255,.38)';
const NUM_FONT = "'Outfit', system-ui, sans-serif";
const LABEL_FONT = "'Plus Jakarta Sans', system-ui, sans-serif";

interface PlayingHUDProps {
  level: LevelDefinition;
  hud: HudSnapshot | null;
  showMinimap: boolean;
  largeControls: boolean;
  floatingCoins: number | null;
  onTouchChange: (partial: Partial<TouchInputState>) => void;
  onActionTap: () => void;
  onExitVehicle: () => void;
  onDetachWinch: () => void;
  onResetVehicle: () => void;
  onPause: () => void;
}

/** Skeleton E — corner HUD overlays: no cards, no capsules; bars & text float over the frame. */
/** v15 P11 — React.memo: the HUD only re-renders when its own props (hud snapshot at 10 Hz, coins, settings) change. */
export const PlayingHUD: React.FC<PlayingHUDProps> = memo(function PlayingHUDInner({
  level, hud, showMinimap, largeControls, floatingCoins, onTouchChange,
  onActionTap, onExitVehicle, onDetachWinch, onResetVehicle, onPause,
}: PlayingHUDProps) {
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyAnchor = useRef({ x: 0, y: 0 });
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const [hbPressed, setHbPressed] = useState(false);
  const [actPressed, setActPressed] = useState(false);

  useEffect(() => {
    return () => {
      onTouchChange({ steer: 0, throttle: 0, brake: 0, handbrake: false, actionHeld: false });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    joyPointerId.current = e.pointerId;
    haptic(8);
    const el = joyBaseRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const lim = rect.width * 0.16;
      joyAnchor.current = {
        x: Math.max(-lim, Math.min(lim, e.clientX - cx)),
        y: Math.max(-lim, Math.min(lim, e.clientY - cy)),
      };
      setJoyKnob({ ...joyAnchor.current });
    }
    onTouchChange({ steer: 0, throttle: 0, brake: 0 });
  };
  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  };
  const handleJoyEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    joyAnchor.current = { x: 0, y: 0 };
    setJoyKnob({ x: 0, y: 0 });
    onTouchChange({ steer: 0, throttle: 0, brake: 0 });
  };

  const JOY_DEADZONE = 0.12;
  const JOY_STEER_EXP = 1.7;
  const JOY_PEDAL_EXP = 1.35;
  const shapeStick = (n: number, exp: number): number => {
    const a = Math.abs(n);
    if (a <= JOY_DEADZONE) return 0;
    const t = Math.min(1, (a - JOY_DEADZONE) / (1 - JOY_DEADZONE));
    return Math.sign(n) * Math.pow(t, exp);
  };
  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.30;
    const dx = clientX - (cx + joyAnchor.current.x);
    const dy = clientY - (cy + joyAnchor.current.y);
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    setJoyKnob({ x: joyAnchor.current.x + Math.cos(angle) * clamped, y: joyAnchor.current.y + Math.sin(angle) * clamped });
    const normX = Math.max(-1, Math.min(1, dx / maxR));
    const steer = -shapeStick(normX, JOY_STEER_EXP);
    const normY = Math.max(-1, Math.min(1, -dy / maxR));
    const throttle = shapeStick(normY, JOY_PEDAL_EXP);
    const brake = shapeStick(-normY, JOY_PEDAL_EXP);
    onTouchChange({ steer, throttle: Math.max(0, throttle), brake: Math.max(0, brake) });
  };

  const actionIcon = () => {
    const k = hud?.contextAction.kind;
    if (k === 'attach_winch' || k === 'reel_winch') return <Anchor className="w-6 h-6" />;
    if (k === 'clear_obstacle') return <Scissors className="w-6 h-6" />;
    if (k === 'rescue_person' || k === 'dropoff_person') return <Users className="w-6 h-6" />;
    if (k === 'treat_person') return <Stethoscope className="w-6 h-6" />;
    if (k === 'use_repair') return <Wrench className="w-6 h-6" />;
    if (k === 'enter_vehicle' || k === 'exit_vehicle') return <DoorOpen className="w-6 h-6" />;
    if (k === 'pickup_cargo' || k === 'dropoff_cargo') return <Package className="w-6 h-6" />;
    return <Snowflake className="w-6 h-6" />;
  };

  const hasAction = Boolean(hud && hud.contextAction.kind !== 'none' && hud.contextAction.active !== false);
  const actionHighlight = hasAction && hud!.contextAction.kind !== 'plow_boost';
  const onFoot = Boolean(hud?.onFoot);
  const actionProgress =
    typeof hud?.contextAction.progress === 'number' ? Math.max(0, Math.min(1, hud.contextAction.progress)) : null;

  const joySize = largeControls ? 'w-[168px] h-[168px]' : 'w-[148px] h-[148px]';
  const joyKnobSize = largeControls ? 'w-[64px] h-[64px]' : 'w-[56px] h-[56px]';
  const hbSize = largeControls ? 'w-[64px] h-[64px]' : 'w-[56px] h-[56px]';
  const exitSize = largeControls ? 'w-[84px] h-[64px]' : 'w-[76px] h-[56px]';
  const actionSize = largeControls
    ? 'w-[calc(100vw-204px)] max-w-[200px] min-w-[136px] h-[78px]'
    : 'w-[calc(100vw-184px)] max-w-[180px] min-w-[124px] h-[68px]';
  const showAction = hasAction && !(onFoot && hud!.contextAction.kind === 'enter_vehicle');
  const showActionSlot = showAction || !onFoot;

  return (
    <div
      className="absolute inset-0 z-10 pointer-events-none select-none flex flex-col justify-between p-3 sm:p-4 overflow-hidden [&_svg]:stroke-[2.2]"
      style={{ color: TEXT, textShadow: SHADOW, fontFamily: LABEL_FONT }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* === TOP: objectives (left) + utility/radar (right) — text floats on frame === */}
      <div className="flex items-start justify-between gap-2 w-full">
        <div className="w-[188px] sm:w-[228px]">
          <div
            className="flex items-center gap-2 mb-1.5 px-1.5 py-1"
            style={{ background: PANEL, border: STROKE, boxShadow: '0 2px 10px rgba(3,8,15,.45)' }}
          >
            <span className="text-[11px] font-black sr-num shrink-0 tracking-wide" style={{ color: ORANGE, fontFamily: NUM_FONT }}>#{level.id}</span>
            {(hud?.stepsTotal ?? 0) > 0 && (
              <span
                title={t('hud.stepsTitle', { a: hud!.stepsDone, b: hud!.stepsTotal })}
                className="text-[10px] font-black sr-num px-1 shrink-0"
                style={{ color: hud!.stepsDone >= hud!.stepsTotal ? GREEN : TEXT, border: HAIR, fontFamily: NUM_FONT }}
              >
                {hud!.stepsDone}/{hud!.stepsTotal}
              </span>
            )}
            {(hud?.flowChain ?? 0) >= 2 && (
              <span
                title={t('hud.chainTitle', { n: hud!.flowChain, s: Math.round(hud!.flowChainPct * 45) })}
                className="relative overflow-hidden flex items-center gap-0.5 px-1 text-[10px] font-black shrink-0"
                style={{ background: AMBER, color: '#0B1420', textShadow: 'none', fontFamily: NUM_FONT }}
              >
                <Zap className="w-3 h-3" />
                <span className="sr-num">×{hud!.flowChain}</span>
                <span className="absolute left-0 bottom-0 h-[2px]" style={{ width: `${Math.round(hud!.flowChainPct * 100)}%`, background: '#0B1420' }} />
              </span>
            )}
            {hud?.timeRemainingSec !== null && hud?.timeRemainingSec !== undefined && (
              <span
                className="flex-1 flex items-center gap-1 sr-num text-[10px] font-black"
                style={{ color: hud.timeRemainingSec < 30 ? '#ff9a9d' : DIM, fontFamily: NUM_FONT }}
              >
                <Timer className="w-3.5 h-3.5 shrink-0" />
                <span className="relative flex-1 h-[3px] overflow-hidden" style={{ background: 'rgba(255,255,255,.36)' }}>
                  <span
                    className="absolute inset-y-0 left-0"
                    style={{
                      width: `${Math.max(4, Math.min(100, (hud.timeRemainingSec / Math.max(1, level.timeLimitSec || hud.timeRemainingSec)) * 100))}%`,
                      background: hud.timeRemainingSec < 30 ? RED : TEXT,
                    }}
                  />
                </span>
                <span className="shrink-0">{hud.timeRemainingSec}</span>
              </span>
            )}
          </div>

          <div className="space-y-1.5">
            {(hud?.objectives || []).map((obj) => {
              const pct = obj.target > 0 ? Math.max(0, Math.min(100, (obj.current / obj.target) * 100)) : obj.done ? 100 : 0;
              return (
                <div key={obj.id} className="flex items-center gap-1.5" title={`${obj.label} ${obj.current}/${obj.target}${obj.unit}`}>
                  <span className="shrink-0" style={{ color: obj.done ? GREEN : AMBER, textShadow: SHADOW }} aria-label={obj.label}>
                    {obj.done ? <CheckCircle2 className="w-4 h-4" /> : OBJECTIVE_ICONS[obj.kind] ?? <Circle className="w-4 h-4" />}
                  </span>
                  <div className="relative flex-1 h-[20px] overflow-hidden" style={{ background: PANEL_SOFT, border: STROKE }}>
                    <div
                      className={`absolute inset-y-0 left-0 transition-[width] duration-200 ${obj.done ? 'bg-emerald-400/60' : 'bg-white/34'}`}
                      style={{ width: `${pct}%` }}
                    />
                    <span className="absolute inset-0 flex items-center justify-between px-1.5 text-[11px] font-extrabold leading-none tracking-[0.02em]" style={{ textShadow: SHADOW }}>
                      <span className="truncate pr-1">{obj.label}</span>
                      <span className="sr-num font-black shrink-0" style={{ fontFamily: NUM_FONT }}>{obj.current}/{obj.target}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {hud?.distanceToTargetM !== null && hud?.distanceToTargetM !== undefined && (
            <div className="mt-1.5 flex items-center justify-between gap-1 px-1.5 py-1 text-[11px] font-bold tracking-[0.02em]" style={{ color: AMBER, background: PANEL, border: STROKE }}>
              <span className="flex items-center gap-1 truncate min-w-0" title={hud.activeTargetLabel || ''}>
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{hud.activeTargetLabel}</span>
              </span>
              <span className="sr-num shrink-0 font-black" style={{ fontFamily: NUM_FONT }}>{hud.distanceToTargetM}m</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1">
            <button onClick={onResetVehicle} className="w-10 h-10 flex items-center justify-center active:opacity-60" style={{ background: PANEL, border: STROKE }} title={t('hud.resetTitle')}>
              <RotateCcw className="w-4 h-4" />
            </button>
            <button onClick={onPause} className="w-10 h-10 flex items-center justify-center active:opacity-60" style={{ background: PANEL, border: STROKE }} title={t('hud.pauseTitle')}>
              <Pause className="w-5 h-5" />
            </button>
          </div>

          {showMinimap && hud && (
            <div className="w-[74px] h-[74px] sm:w-[90px] sm:h-[90px] relative overflow-hidden" style={{ background: PANEL, border: STROKE, textShadow: 'none' }}>
              <div className="absolute left-1/2 top-0 bottom-0 w-px" style={{ background: 'rgba(255,255,255,.14)' }} />
              <div className="absolute top-1/2 left-0 right-0 h-px" style={{ background: 'rgba(255,255,255,.14)' }} />
              {hud.blips.map((b, i) => {
                const xPct = 50 + (b.x / 72) * 42;
                const zPct = 50 + (b.z / 72) * 42;
                return (
                  <div
                    key={i}
                    style={{
                      left: `${Math.max(5, Math.min(95, xPct))}%`,
                      top: `${Math.max(5, Math.min(95, zPct))}%`,
                      backgroundColor: b.color,
                      borderRadius: '50%',
                      width: b.kind === 'player' || b.kind === 'safe' ? 9 : b.kind === 'objective' ? 7 : 5,
                      height: b.kind === 'player' || b.kind === 'safe' ? 9 : b.kind === 'objective' ? 7 : 5,
                      opacity: b.kind === 'base' ? 0.8 : 1,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* === CENTER: banners & winch tension — bare text, no capsules === */}
      <div className="flex flex-col items-center gap-1.5 pointer-events-none">
        {hud?.statusBanner && (
          <div
            role="status"
            aria-live="polite"
            className="px-3 py-1.5 text-[14px] font-black text-center tracking-[0.02em]"
            style={{ color: AMBER, background: PANEL, border: STROKE, borderLeft: `4px solid ${ORANGE}`, fontFamily: LABEL_FONT, boxShadow: '0 2px 12px rgba(3,8,15,.5)' }}
          >
            {hud.statusBanner}
          </div>
        )}
        {floatingCoins !== null && (
          <div className="px-2 text-[13px] font-black sr-num" style={{ color: AMBER, fontFamily: NUM_FONT }}>{t('hud.coinsFloat', { n: floatingCoins })}</div>
        )}
        {hud?.winchConnected && (
          <div className="flex items-center gap-2 text-[11px] font-bold" title={t('hud.winchTitle', { n: hud.winchLength })}>
            <Anchor className="w-4 h-4" style={{ color: TEXT }} />
            <div className="w-24 h-[4px] relative overflow-hidden" style={{ background: 'rgba(255,255,255,.36)' }}>
              <div
                className="h-full"
                style={{
                  width: `${Math.round(hud.winchTension * 100)}%`,
                  background: hud.winchTension > 0.78 ? RED : hud.winchTension > 0.45 ? AMBER : TEXT,
                }}
              />
            </div>
            <span className="sr-num text-[10px] font-black" style={{ color: DIM, fontFamily: NUM_FONT }}>{hud.winchLength}m</span>
          </div>
        )}
      </div>

      {/* === BOTTOM: vitals strip + controls === */}
      <div className="w-full flex flex-col gap-2">
        {/* Vitals — bare inline data over the frame */}
        <div className="self-center flex items-center gap-2.5 px-3 py-1.5 text-[12px] font-bold max-w-[96vw]" style={{ background: PANEL, border: STROKE, boxShadow: '0 2px 10px rgba(3,8,15,.45)' }}>
          {onFoot && (
            <span className="flex items-center gap-1 px-1 text-[10px] font-black shrink-0" style={{ background: AMBER, color: '#0B1420', textShadow: 'none' }}>
              <Footprints className="w-3 h-3" /> {t('hud.onFoot')}
            </span>
          )}
          <span className="sr-num shrink-0" style={{ fontSize: 15, fontFamily: NUM_FONT, fontWeight: 800, letterSpacing: '0.01em' }}>
            {hud?.speedKmh ?? 0} <span style={{ color: DIM, fontSize: 10, fontWeight: 700 }}>km/h</span>
          </span>
          <span className="sr-num text-[11px] font-black shrink-0 px-1" style={{ border: STROKE, color: AMBER, fontFamily: NUM_FONT }}>{hud?.gear ?? 'P'}</span>
          {(() => {
            const si = SURFACE_ICON[(hud?.surface ?? 'snow') as SurfaceType] ?? SURFACE_ICON.snow;
            const siName = t(si.nameKey);
            return (
              <span title={siName} aria-label={siName} className={`flex items-center justify-center shrink-0 ${si.cls}`}>
                {si.icon}
              </span>
            );
          })()}
          <span
            className="flex items-center gap-1 sr-num shrink-0"
            style={{ color: (hud?.healthPct ?? 100) < 35 ? '#ff9a9d' : GREEN }}
            title={t('hud.damageTitle', { n: hud?.healthPct ?? 100 })}
          >
            <HeartPulse className="w-3.5 h-3.5 shrink-0" />
            <span className="w-9 h-[3px] overflow-hidden" style={{ background: 'rgba(255,255,255,.36)' }}>
              <span
                className="block h-full"
                style={{
                  width: `${Math.max(4, Math.min(100, hud?.healthPct ?? 100))}%`,
                  background: (hud?.healthPct ?? 100) < 35 ? RED : GREEN,
                }}
              />
            </span>
          </span>
          {(hud?.repairsLeft ?? 0) > 0 && (
            <span className="flex items-center gap-0.5 text-[10px] font-black sr-num shrink-0" style={{ color: DIM, fontFamily: NUM_FONT }} title={t('hud.repairsTitle')}>
              <Wrench className="w-3 h-3" />×{hud?.repairsLeft}
            </span>
          )}
          {(hud?.equipped?.length ?? 0) > 0 && (
            <span className="flex items-center gap-1 shrink-0" style={{ color: GREEN }}>
              {hud!.equipped.map((e) => (
                <span key={e} className="p-0.5">{EQUIP_ICONS[e]}</span>
              ))}
            </span>
          )}
        </div>

        {/* Multi-touch control row (same input logic as v10) */}
        <div className="w-full flex items-end justify-between gap-2 pb-1">
          <div className="flex flex-col items-start">
            <div
              ref={joyBaseRef}
              onPointerDown={handleJoyStart}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyEnd}
              onPointerCancel={handleJoyEnd}
              className={`pointer-events-auto touch-none relative ${joySize} flex items-center justify-center`}
              style={{ borderRadius: '50%', background: 'rgba(9,16,27,.62)', border: '1px solid rgba(255,255,255,.5)', boxShadow: '0 2px 12px rgba(3,8,15,.45)' }}
            >
              <span className="absolute left-2.5 text-sm font-black" style={{ color: 'rgba(255,255,255,.45)' }}>◀</span>
              <span className="absolute right-2.5 text-sm font-black" style={{ color: 'rgba(255,255,255,.45)' }}>▶</span>
              <span className="absolute top-3" style={{ color: GREEN }} aria-label={onFoot ? t('hud.forward') : t('hud.throttle')}>
                <ChevronUp className="w-5 h-5" strokeWidth={3.2} />
              </span>
              <span className="absolute bottom-3" style={{ color: '#ff9a9d' }} aria-label={onFoot ? t('hud.backward') : t('hud.reverse')}>
                <ChevronDown className="w-5 h-5" strokeWidth={3.2} />
              </span>
              <div
                style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`, borderRadius: '50%', background: 'rgba(234,242,250,.92)', color: '#0B1420', textShadow: 'none' }}
                className={`${joyKnobSize} flex items-center justify-center`}
                aria-label={onFoot ? t('hud.walk') : t('hud.drive')}
              >
                {onFoot ? <Footprints className="w-6 h-6" strokeWidth={2.6} /> : <Car className="w-6 h-6" strokeWidth={2.6} />}
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2 pb-1">
            <div className="flex items-center gap-2">
              {!onFoot && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault(); e.stopPropagation();
                    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
                    haptic(10); setHbPressed(true); onTouchChange({ handbrake: true });
                  }}
                  onPointerUp={() => { setHbPressed(false); onTouchChange({ handbrake: false }); }}
                  onPointerCancel={() => { setHbPressed(false); onTouchChange({ handbrake: false }); }}
                  className={`touch-none ${hbSize} text-xs font-black flex flex-col items-center justify-center leading-none gap-0.5 ${hbPressed ? 'scale-95' : ''}`}
                  style={{
                    background: hbPressed ? AMBER : PANEL,
                    border: hbPressed ? `1px solid ${AMBER}` : STROKE,
                    color: hbPressed ? '#0B1420' : TEXT,
                    textShadow: hbPressed ? 'none' : SHADOW,
                  }}
                  aria-label={t('hud.handbrake')}
                  title={t('hud.handbrake')}
                >
                  <Hand className="w-5 h-5" />
                  <span className="text-[9px] font-black tracking-[0.04em]">{t('hud.handbrake')}</span>
                </button>
              )}
              <button
                type="button"
                onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); haptic(18); onExitVehicle(); }}
                className={`touch-none ${exitSize} text-xs font-black flex items-center justify-center gap-1.5 active:scale-95 tracking-[0.02em]`}
                style={
                  onFoot
                    ? { background: AMBER, border: `1px solid ${AMBER}`, color: '#0B1420', textShadow: 'none' }
                    : { background: PANEL, border: STROKE, color: TEXT, textShadow: SHADOW }
                }
                aria-label={onFoot ? t('hud.enter') : t('hud.exit')}
              >
                <DoorOpen className="w-4 h-4" />
                <span>{onFoot ? t('hud.enter') : t('hud.exit')}</span>
              </button>
            </div>

            {hud?.winchConnected && (
              <button
                type="button"
                onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); haptic(18); onDetachWinch(); }}
                className="touch-none h-10 px-3 text-xs font-black flex items-center gap-1.5 active:scale-95 text-white tracking-[0.02em]"
                style={{ background: RED, textShadow: 'none' }}
              >
                <XCircle className="w-4 h-4" />
                <span>{t('hud.detachWinch')}</span>
              </button>
            )}

            {showActionSlot && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault(); e.stopPropagation();
                  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
                  haptic(14); setActPressed(true); onActionTap(); onTouchChange({ actionHeld: true });
                }}
                onPointerUp={() => { setActPressed(false); onTouchChange({ actionHeld: false }); }}
                onPointerCancel={() => { setActPressed(false); onTouchChange({ actionHeld: false }); }}
                className={`touch-none relative overflow-hidden ${actionSize} font-black flex items-center gap-2 px-2.5 ${actPressed ? 'scale-95' : ''}`}
                style={
                  actionHighlight && showAction
                    ? { background: ORANGE, color: '#0B1420', textShadow: 'none' }
                    : showAction
                    ? { background: PANEL, border: STROKE, color: TEXT, textShadow: SHADOW }
                    : { background: 'rgba(9,16,27,.55)', border: '1px solid rgba(255,255,255,.36)', color: DIM, textShadow: SHADOW }
                }
              >
                <span className="shrink-0 flex items-center justify-center">{actionIcon()}</span>
                <div className="text-left leading-tight min-w-0 flex-1">
                  <div className="text-[13px] font-black truncate tracking-[0.02em]">{showAction ? hud!.contextAction.label : t('hud.tools')}</div>
                  <div className="text-[10px] font-bold opacity-80 truncate tracking-[0.03em]">
                    {showAction ? hud!.contextAction.subLabel || t('hud.holdAction') : t('hud.nearTarget')}
                  </div>
                </div>
                {actionProgress !== null && actionProgress > 0.01 && (
                  <div className="absolute left-0 right-0 bottom-0 h-[4px]" style={{ background: 'rgba(5,10,18,.45)' }}>
                    <div className="h-full transition-[width] duration-75" style={{ width: `${Math.round(actionProgress * 100)}%`, background: GREEN }} />
                  </div>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});