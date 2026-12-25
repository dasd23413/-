import React, { useSyncExternalStore } from 'react';
import { getLocale, Locale, subscribeLocale } from '../i18n';

/** v11 P4 — shared UI kit: locale hook, chapter palettes, SVG scene backdrops, stars & rules. */

export const UI = {
  bg: '#0B1420',
  text: '#EAF2FA',
  dim: 'rgba(234,242,250,.62)',
  faint: 'rgba(234,242,250,.38)',
  orange: '#FF7A1A',
  red: '#E5484D',
  green: '#3DD68C',
  amber: '#F5B544',
  line: '1px solid rgba(255,255,255,.12)',
};

export function useLocale(): Locale {
  // useSyncExternalStore keeps every screen on the same authoritative locale
  // snapshot and avoids a render/effect subscription gap.
  return useSyncExternalStore(
    (notify) => subscribeLocale(() => notify()),
    getLocale,
    getLocale,
  );
}

export interface ChapterPalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  ridgeFar: string;
  ridgeNear: string;
  snow: string;
  accent: string;
  night?: boolean;
  storm?: boolean;
}

export const CHAPTER_PALETTE: Record<number, ChapterPalette> = {
  1: { skyTop: '#22344c', skyMid: '#5b6a80', skyBot: '#e0a878', ridgeFar: '#4c5e76', ridgeNear: '#2e3f55', snow: '#e9eef4', accent: '#FFB36B' },
  2: { skyTop: '#0e2036', skyMid: '#2e5a7e', skyBot: '#9cc3dc', ridgeFar: '#3c6386', ridgeNear: '#1d3a55', snow: '#dbe9f4', accent: '#8FD3FF' },
  3: { skyTop: '#0d1f1c', skyMid: '#1f4038', skyBot: '#6f9c8a', ridgeFar: '#2b4f45', ridgeNear: '#16302a', snow: '#d3e4db', accent: '#7FD6B0' },
  4: { skyTop: '#14181d', skyMid: '#39424c', skyBot: '#8c97a3', ridgeFar: '#4a545f', ridgeNear: '#242b33', snow: '#d6dde4', accent: '#C7D2DE', storm: true },
  5: { skyTop: '#120f2e', skyMid: '#3a2f72', skyBot: '#9d86d8', ridgeFar: '#4b3f86', ridgeNear: '#231c4d', snow: '#e4dcff', accent: '#C9B5FF', night: true },
};

/**
 * Full-bleed procedural alpine scene (sky, sun/moon, far & near ridges with snow caps, pine forest,
 * snowfield drifts, optional storm streaks). Authored on a portrait 100×180 canvas so phones never
 * crop it into stray shapes; still plays as a broad backdrop on wider screens.
 */
export const ChapterScene: React.FC<{
  chapterId: number;
  className?: string;
  seed?: number;
  dim?: number;
}> = ({ chapterId, className = '', seed = 1, dim = 0 }) => {
  const p = CHAPTER_PALETTE[chapterId] || CHAPTER_PALETTE[1];
  const gid = `csg-${chapterId}-${seed}`;
  const rnd = (i: number, k = 1) => Math.abs(Math.sin((i + 1) * 12.9898 * seed + chapterId * 4.1 + k * 7.3)) % 1;

  // Far ridge peaks (x,y) + snow cap triangles anchored on the peaks
  const farPeaks: [number, number][] = [[0, 86], [14, 66], [26, 78], [38, 54], [52, 74], [64, 62], [76, 76], [88, 58], [100, 72]];
  const farRidge = `${farPeaks.map(([x, y]) => `${x},${y}`).join(' ')} 100,124 0,124`;
  // mid ridge
  const midPeaks: [number, number][] = [[0, 104], [16, 88], [30, 96], [46, 82], [62, 96], [78, 86], [100, 98]];
  const midRidge = `${midPeaks.map(([x, y]) => `${x},${y}`).join(' ')} 100,134 0,134`;

  // pine positions along the snowfield horizon & foreground
  const pines: { x: number; base: number; h: number; o: number }[] = [];
  for (let i = 0; i < 12; i++) {
    pines.push({ x: 11 + i * 7.2 + rnd(i, 2) * 2.2, base: 118 + rnd(i, 3) * 5, h: 9 + rnd(i, 4) * 7, o: 0.9 });
  }
  const frontTrees: { x: number; base: number; h: number }[] = [
    { x: 10.5, base: 176, h: 46 },
    { x: 19, base: 170, h: 30 },
  ];

  const flakes: { x: number; y: number; r: number; o: number; s: number }[] = [];
  const n = p.storm ? 90 : p.night ? 30 : 36;
  for (let i = 0; i < n; i++) {
    const a = rnd(i, 5);
    const b = rnd(i, 6);
    flakes.push({ x: 4 + a * 92, y: 6 + b * 150, r: 0.14 + a * b * 0.42, o: 0.22 + (a + b) * 0.26, s: 0.6 + rnd(i, 7) * 1.6 });
  }

  return (
    <div className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 180" preserveAspectRatio="xMidYMid slice" className="w-full h-full block">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.skyTop} />
            <stop offset="46%" stopColor={p.skyMid} />
            <stop offset="100%" stopColor={p.skyBot} />
          </linearGradient>
          <linearGradient id={`${gid}-snow`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.snow} stopOpacity="0.42" />
            <stop offset="100%" stopColor={p.snow} stopOpacity="0.96" />
          </linearGradient>
          <radialGradient id={`${gid}-glow`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={p.accent} stopOpacity="0.55" />
            <stop offset="100%" stopColor={p.accent} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${gid}-shade`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={p.ridgeNear} stopOpacity="0.55" />
            <stop offset="100%" stopColor={p.ridgeNear} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* sky + sun / moon with soft halo — parked in the open sky gap between the chapter copy and the route strip */}
        <rect width="100" height="180" fill={`url(#${gid})`} />
        <circle cx="85" cy="53" r="11" fill={`url(#${gid}-glow)`} opacity="0.6" />
        <circle cx="85" cy="53" r={p.night ? 3.4 : 2.9} fill={p.night ? '#f4efe0' : '#fff3dc'} opacity="0.88" />

        {/* far ridge + snow caps */}
        <polygon points={farRidge} fill={p.ridgeFar} opacity="0.95" />
        {farPeaks.filter(([, y]) => y < 70).map(([x, y], i) => (
          <polygon
            key={`cap-${i}`}
            points={`${x},${y} ${x - 3.2},${y + 5.4} ${x - 1.1},${y + 4.3} ${x + 0.4},${y + 6.2} ${x + 1.8},${y + 4.1} ${x + 3.3},${y + 5.6}`}
            fill={p.snow}
            opacity="0.72"
          />
        ))}

        {/* mid ridge */}
        <polygon points={midRidge} fill={p.ridgeNear} />
        <polygon points="0,104 100,98 100,140 0,140" fill={`url(#${gid}-shade)`} />

        {/* distant pine line on the horizon */}
        {pines.map((t, i) => (
          <g key={`p-${i}`} opacity={t.o}>
            <polygon points={`${t.x},${t.base - t.h} ${t.x - t.h * 0.34},${t.base} ${t.x + t.h * 0.34},${t.base}`} fill={p.ridgeNear} />
            <polygon points={`${t.x},${t.base - t.h} ${t.x - t.h * 0.18},${t.base - t.h * 0.46} ${t.x + t.h * 0.18},${t.base - t.h * 0.46}`} fill={p.snow} opacity="0.42" />
          </g>
        ))}

        {/* snowfield: rolling horizon + foreground drifts */}
        <path d="M0 118 Q 24 110 50 117 T 100 113 L100 180 L0 180 Z" fill={`url(#${gid}-snow)`} />
        <path d="M0 140 Q 30 126 62 138 T 100 132 L100 180 L0 180 Z" fill={p.snow} opacity="0.5" />
        <path d="M0 156 Q 36 146 70 154 T 100 150 L100 180 L0 180 Z" fill={p.snow} opacity="0.72" />

        {/* foreground pines (left) with snow-laden tiers */}
        {frontTrees.map((t, i) => {
          const tiers = 4;
          return (
            <g key={`f-${i}`}>
              <rect x={t.x - 0.9} y={t.base - 6} width="1.8" height="6" fill="#2b241f" />
              {Array.from({ length: tiers }, (_, k) => {
                const top = t.base - 6 - (t.h - 6) * ((k + 1) / tiers);
                const bot = t.base - 6 - (t.h - 6) * (k / tiers) + 4;
                const w = 3.2 + k * 2.1;
                return (
                  <g key={k}>
                    <polygon points={`${t.x},${top} ${t.x - w},${bot} ${t.x + w},${bot}`} fill={p.ridgeNear} />
                    <polygon points={`${t.x},${top} ${t.x - w * 0.62},${top + (bot - top) * 0.5} ${t.x + w * 0.62},${top + (bot - top) * 0.5}`} fill={p.snow} opacity="0.5" />
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* weather: soft flakes or storm streaks */}
        {flakes.map((f, i) =>
          p.storm ? (
            <line key={i} x1={f.x} y1={f.y} x2={f.x - 5 - f.s * 3} y2={f.y + 1.6 + f.s * 0.8} stroke="#fff" strokeWidth={0.22 + f.r * 0.5} opacity={f.o} strokeLinecap="round" />
          ) : (
            <circle key={i} cx={f.x} cy={f.y} r={f.r} fill="#fff" opacity={f.o} />
          )
        )}
      </svg>
      {dim > 0 && <div className="absolute inset-0" style={{ background: `rgba(5,10,18,${dim})` }} />}
    </div>
  );
};

export const Stars: React.FC<{ value: number; size?: number; max?: number }> = ({ value, size = 14, max = 3 }) => (
  <span className="inline-flex items-center gap-[2px] align-middle">
    {Array.from({ length: max }, (_, i) => (
      <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill={i < value ? UI.amber : 'none'} stroke={i < value ? UI.amber : 'rgba(234,242,250,.28)'} strokeWidth="2">
        <path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9z" />
      </svg>
    ))}
  </span>
);

/** Bare-text secondary action (no box, no border; tap target 44px). */
export const TextAction: React.FC<{
  onClick?: () => void;
  children: React.ReactNode;
  muted?: boolean;
  className?: string;
  ariaLabel?: string;
  title?: string;
}> = ({ onClick, children, muted, className = '', ariaLabel, title }) => (
  <button
    onClick={onClick}
    aria-label={ariaLabel}
    title={title}
    className={`min-h-[44px] px-1 inline-flex items-center gap-1.5 text-[13px] font-semibold tracking-wide active:opacity-60 transition-opacity ${className}`}
    style={{ color: muted ? UI.dim : UI.text }}
  >
    {children}
  </button>
);

export const PrimaryButton: React.FC<{
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}> = ({ onClick, children, className = '' }) => (
  <button
    onClick={onClick}
    className={`w-full min-h-[52px] flex items-center justify-center gap-2 text-[15px] font-extrabold tracking-wide active:scale-[0.985] transition-transform ${className}`}
    style={{ background: UI.orange, color: '#0B1420', borderRadius: 2 }}
  >
    {children}
  </button>
);

export const Kicker: React.FC<{ children: React.ReactNode; color?: string; className?: string }> = ({ children, color, className = '' }) => (
  <div className={`text-[11px] font-bold uppercase ${className}`} style={{ letterSpacing: '0.08em', color: color || UI.dim }}>
    {children}
  </div>
);

export const Rule: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={className} style={{ height: 1, background: 'rgba(255,255,255,.12)' }} />
);