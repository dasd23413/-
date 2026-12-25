import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { Star, ArrowRight, RotateCcw, Wrench, Map, Zap, Check } from 'lucide-react';
import { MissionEndSummary } from '../game/types';
import { VEHICLE_MAP } from '../game/vehicles';
import { LEVELS, levelTitle } from '../game/levels';
import { t } from '../i18n';
import { ChapterScene, Kicker, PrimaryButton, Rule, TextAction, UI, useLocale } from './scene';

interface ResultModalProps {
  summary: MissionEndSummary;
  hasNextLevel: boolean;
  bgImage?: string | null;
  chapterId?: number;
  onNextLevel: () => void;
  onRetry: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
}

/** Skeleton I — full-screen captured frame + centered single-column result. */
export const ResultModal: React.FC<ResultModalProps> = ({
  summary,
  hasNextLevel,
  bgImage,
  chapterId = 1,
  onNextLevel,
  onRetry,
  onOpenGarage,
  onOpenMap,
}) => {
  const loc = useLocale();
  const [shownCoins, setShownCoins] = useState(0);
  const lvlDef = LEVELS.find((l) => l.id === summary.levelId);
  const localizedName = lvlDef ? levelTitle(lvlDef, loc) : summary.levelName;

  useEffect(() => {
    if (summary.success) {
      confetti({
        particleCount: 46,
        spread: 62,
        origin: { y: 0.42 },
        colors: ['#FF7A1A', '#F5B544', '#ffffff', '#3DD68C'],
        disableForReducedMotion: true,
      });
    }
    const target = summary.coinsEarned;
    let cur = 0;
    const step = Math.max(1, Math.ceil(target / 16));
    const timer = window.setInterval(() => {
      cur = Math.min(target, cur + step);
      setShownCoins(cur);
      if (cur >= target) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [summary]);

  const failText =
    summary.failReason === 'time_up'
      ? t('result.failTime')
      : summary.rolledOver
        ? t('result.failFlip')
        : t('result.failDamage');

  const okColor = (on: boolean) => (on ? UI.green : UI.faint);

  return (
    <div className="fixed inset-0 z-50 sr-root overflow-hidden">
      {/* Live captured frame (fail darkens 0.72) */}
      <div className="absolute inset-0">
        {bgImage ? (
          <img src={bgImage} alt="" className="w-full h-full object-cover" />
        ) : (
          <ChapterScene chapterId={chapterId} seed={3} />
        )}
        <div className="absolute inset-0" style={{ background: `rgba(6,11,19,${summary.success ? 0.58 : 0.72})` }} />
        <div className="absolute inset-0 sr-fade-b" />
      </div>

      <div className="relative h-full flex flex-col justify-center px-6 sr-safe-top sr-safe-bot">
        {/* Verdict */}
        <Kicker color={summary.success ? UI.orange : UI.red}>#{summary.levelId} · {localizedName}</Kicker>
        <h1
          className="font-black tracking-wide leading-none mt-2"
          style={{ fontSize: summary.success ? 40 : 34, color: summary.success ? UI.text : UI.red }}
        >
          {summary.success ? t('result.success') : t('result.failed')}
        </h1>
        <div className="mt-1 text-[13px] font-semibold" style={{ color: UI.dim }}>
          {summary.success ? (
            <>
              {'★'.repeat(summary.stars)}
              <span style={{ color: 'rgba(255,255,255,.2)' }}>{'★'.repeat(3 - summary.stars)}</span>
              <span className="ml-2 sr-num">{summary.elapsedSec}s</span>
            </>
          ) : (
            <span style={{ color: '#ffb1b3' }}>{failText}</span>
          )}
        </div>

        {/* Big stars on success */}
        {summary.success && (
          <div className="flex items-center gap-2 mt-4">
            {[1, 2, 3].map((i) => (
              <Star
                key={i}
                style={{
                  width: i === 2 ? 40 : 32,
                  height: i === 2 ? 40 : 32,
                  color: i <= summary.stars ? UI.amber : 'rgba(234,242,250,.18)',
                  fill: i <= summary.stars ? UI.amber : 'transparent',
                }}
              />
            ))}
          </div>
        )}

        <div className="mt-5"><Rule /></div>

        {/* Criteria — bare rows */}
        <div className="mt-3 space-y-2 text-[13px]">
          {[
            [t('result.star1'), summary.starChecks.mainComplete, `${summary.elapsedSec}s`],
            [t('result.star2'), summary.starChecks.timeOk, summary.starChecks.timeOk ? '✓' : '—'],
            [t('result.star3'), summary.starChecks.damageOk, `${t('result.damage')} ${summary.damagePct}%`],
          ].map(([label, ok, val], i) => (
            <div key={i} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2" style={{ color: ok ? UI.text : UI.faint }}>
                <Check className="w-4 h-4 shrink-0" style={{ color: okColor(ok as boolean) }} />
                {label}
              </span>
              <span className="font-bold sr-num shrink-0" style={{ color: UI.dim }}>{val}</span>
            </div>
          ))}
          {(summary.flowChainMax ?? 0) >= 2 && (
            <div className="flex items-center justify-between pt-1">
              <span className="flex items-center gap-2 font-bold" style={{ color: UI.amber }}>
                <Zap className="w-4 h-4" /> {t('result.chain')}
              </span>
              <span className="font-black sr-num" style={{ color: UI.amber }}>×{summary.flowChainMax}</span>
            </div>
          )}
        </div>

        {/* Failure diagnostics */}
        {!summary.success && (
          <div className="mt-4 text-[12px] leading-snug">
            {summary.failDetail && <div style={{ color: '#ffb1b3' }}>{summary.failDetail}</div>}
            {summary.failAdvice && summary.failAdvice.length > 0 && (
              <div className="mt-2">
                <Kicker color={UI.amber}>{t('result.advice')}</Kicker>
                {summary.failAdvice.map((a, i) => (
                  <div key={i} className="mt-1" style={{ color: UI.dim }}>▸ {a}</div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Rewards — bare numbers */}
        <div className="mt-5 flex items-end gap-6">
          <div>
            <Kicker>{t('ui.reward')}</Kicker>
            <div className="text-[28px] leading-tight font-black sr-num" style={{ color: UI.amber }}>+{shownCoins}</div>
          </div>
          <div>
            <Kicker>{t('result.xp')}</Kicker>
            <div className="text-[28px] leading-tight font-black sr-num" style={{ color: UI.text }}>+{summary.xpEarned}</div>
          </div>
        </div>

        {summary.newVehicleUnlocked && (
          <div className="mt-3 text-[13px] font-extrabold" style={{ color: UI.green }}>
            {t('result.newVehicle', { name: loc === 'en' ? VEHICLE_MAP[summary.newVehicleUnlocked].enName : VEHICLE_MAP[summary.newVehicleUnlocked].name })}
          </div>
        )}

        <div className="mt-6">
          {summary.success && hasNextLevel ? (
            <PrimaryButton onClick={onNextLevel}>
              {t('result.next')} <ArrowRight className="w-5 h-5" />
            </PrimaryButton>
          ) : (
            <PrimaryButton onClick={onRetry}>
              <RotateCcw className="w-4 h-4" /> {t('result.retry')}
            </PrimaryButton>
          )}

          <div className="flex items-center justify-between mt-2">
            {!(summary.success && hasNextLevel) ? (
              <span />
            ) : (
              <TextAction muted onClick={onRetry}><RotateCcw className="w-4 h-4" /> {t('result.replay')}</TextAction>
            )}
            {summary.success && hasNextLevel && <TextAction muted onClick={onOpenGarage}><Wrench className="w-4 h-4" /> {t('result.garage')}</TextAction>}
            <TextAction muted onClick={onOpenMap}><Map className="w-4 h-4" /> {t('result.map')}</TextAction>
          </div>
        </div>
      </div>
    </div>
  );
};