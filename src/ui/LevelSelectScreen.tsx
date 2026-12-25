import React, { useState } from 'react';
import { ArrowLeft, Lock, Play, Clock, Truck, AlertTriangle, Trophy, Check } from 'lucide-react';
import { CHAPTERS, LEVELS, chapterDescription, chapterTitle, levelDescription, levelSubtitle, levelTitle } from '../game/levels';
import { VEHICLE_MAP } from '../game/vehicles';
import { LevelDefinition, SaveDataV2 } from '../game/types';
import { evaluateReadiness, isLevelUnlocked, ReadinessResult } from '../game/progression';
import { t } from '../i18n';
import { ChapterScene, Kicker, PrimaryButton, Rule, Stars, TextAction, UI, useLocale } from './scene';

interface LevelSelectScreenProps {
  save: SaveDataV2;
  initialChapterId?: number;
  onStartLevel: (levelId: number) => void;
  onBack: () => void;
}

/**
 * Skeleton C — cinematic chapter visual + route nodes + bottom-anchored stage dossier.
 * v11 art pass: one 20 px safe margin everywhere, no horizontal scroller / edge-cut labels,
 * a 3-step type scale (kicker 11 / body 12.5 / title 24), and a fixed 2-column meta grid.
 */
export const LevelSelectScreen: React.FC<LevelSelectScreenProps> = ({ save, initialChapterId = 1, onStartLevel, onBack }) => {
  const loc = useLocale();
  const [chapterId, setChapterId] = useState(initialChapterId);
  const [selectedId, setSelectedId] = useState<number>(() => {
    const ch0 = CHAPTERS.find((c) => c.id === initialChapterId) || CHAPTERS[0];
    return LEVELS.find((l) => l.id === ch0.levelIds[0])?.id ?? 1;
  });
  const [pendingWarn, setPendingWarn] = useState<{ level: LevelDefinition; readiness: ReadinessResult } | null>(null);

  const chapter = CHAPTERS.find((c) => c.id === chapterId) || CHAPTERS[0];
  const chapterLevels = LEVELS.filter((l) => l.chapterId === chapterId);
  const selected = LEVELS.find((l) => l.id === selectedId) || chapterLevels[0];
  const unlocked = isLevelUnlocked(save, selected.id);
  const rec = save.levelResults[selected.id];
  const stars = rec?.stars || 0;
  const veh = VEHICLE_MAP[selected.recommendedVehicle];
  const readiness = unlocked ? evaluateReadiness(selected, save) : null;
  const chapterCleared = chapterLevels.filter((l) => save.levelResults[l.id]?.completed).length;
  const allCleared = LEVELS.filter((l) => save.levelResults[l.id]?.completed).length;

  const weatherLabel = (w: string) => {
    if (w === 'night_blizzard') return t('levels.weatherNightBlizzard');
    if (w === 'night_clear') return t('levels.weatherNightClear');
    if (w === 'flurries') return t('levels.weatherFlurries');
    return t('levels.weatherClear');
  };

  const pickChapter = (id: number) => {
    setChapterId(id);
    const ch = CHAPTERS.find((c) => c.id === id);
    if (ch) setSelectedId(ch.levelIds[0]);
  };

  const tryStart = () => {
    if (!unlocked) return;
    const r = evaluateReadiness(selected, save);
    if (r.verdict === 'underpowered') setPendingWarn({ level: selected, readiness: r });
    else onStartLevel(selected.id);
  };

  const readinessColor = readiness
    ? readiness.verdict === 'ready' ? UI.green : readiness.verdict === 'risky' ? UI.amber : UI.red
    : UI.dim;

  return (
    <div className="fixed inset-0 z-30 flex flex-col sr-root">
      {/* Full-bleed chapter visual */}
      <div className="absolute inset-0">
        <ChapterScene chapterId={chapterId} seed={chapterId * 7 + 1} />
        <div className="sr-fade-t absolute inset-x-0 top-0 h-28" />
        <div className="sr-fade-b absolute inset-x-0 bottom-0 h-[62%]" />
      </div>

      {/* Header — 20 px optical margin (px-4 + TextAction's own px-1) */}
      <div className="relative flex items-center justify-between px-4 pb-1 sr-safe-top shrink-0">
        <TextAction onClick={onBack}>
          <ArrowLeft className="w-4 h-4" /> {t('ui.back')}
        </TextAction>
        <div className="pr-1 text-[12px] font-bold sr-num" style={{ color: UI.amber }}>{save.coins.toLocaleString()} {t('ui.coins')}</div>
      </div>

      {/* Chapter tabs — fixed 5-column strip, long names wrap instead of getting cut at the screen edge */}
      <div className="relative grid grid-cols-5 gap-1 px-5 pt-1 shrink-0">
        {CHAPTERS.map((ch) => {
          const on = ch.id === chapterId;
          return (
            <button
              key={ch.id}
              onClick={() => pickChapter(ch.id)}
              className="relative min-h-[48px] pb-2 flex items-center justify-center text-center active:opacity-60 transition-opacity"
              style={{ color: on ? UI.text : UI.faint }}
            >
              <span className="text-[11px] leading-[1.25] font-bold break-words">{ch.id}. {loc === 'en' ? ch.enName : ch.name}</span>
              {on && <span className="absolute left-1 right-1 bottom-0 h-[2px]" style={{ background: UI.orange }} />}
            </button>
          );
        })}
      </div>

      {/* Chapter heading — full description, never truncated */}
      <div className="relative px-5 pt-3 shrink-0">
        <Kicker color={UI.orange}>{t('ui.chapter', { n: chapter.id })} · 0{chapter.id} / 05</Kicker>
        <div className="mt-1 text-[19px] leading-tight font-black tracking-wide">{chapterTitle(chapter, loc)}</div>
        <div className="mt-1 text-[12px] leading-snug" style={{ color: UI.dim }}>{chapterDescription(chapter, loc)}</div>
      </div>

      {/* Route node strip */}
      <div className="relative flex-1 min-h-[116px] flex flex-col justify-center px-5">
        <div className="relative flex items-center justify-between px-3">
          <div className="absolute left-8 right-8 top-[22px] h-[2px]" style={{ background: 'linear-gradient(90deg, rgba(255,255,255,.08), rgba(255,255,255,.24), rgba(255,255,255,.08))' }} />
          {chapterLevels.map((lvl) => {
            const ok = isLevelUnlocked(save, lvl.id);
            const on = lvl.id === selected.id;
            const st = save.levelResults[lvl.id]?.stars || 0;
            return (
              <button
                key={lvl.id}
                onClick={() => setSelectedId(lvl.id)}
                aria-label={t('levels.nodeAria', { n: lvl.id })}
                className="relative z-10 w-12 h-[62px] flex flex-col items-center active:scale-95 transition-transform"
              >
                <span
                  className="w-8 h-8 flex items-center justify-center text-[12px] font-black sr-num"
                  style={{
                    background: on ? UI.orange : ok ? UI.bg : 'rgba(11,20,32,.88)',
                    color: on ? UI.bg : ok ? UI.text : UI.faint,
                    border: on ? `2px solid ${UI.orange}` : `2px solid ${ok ? 'rgba(255,255,255,.45)' : 'rgba(255,255,255,.18)'}`,
                    borderRadius: 999,
                    boxShadow: on ? '0 0 0 4px rgba(255,122,26,.26)' : '0 2px 8px rgba(0,0,0,.35)',
                  }}
                >
                  {ok ? (st > 0 ? <Check className="w-4 h-4" /> : lvl.id) : <Lock className="w-3.5 h-3.5" />}
                </span>
                <span className="mt-1.5 text-[10px] leading-none font-bold sr-num" style={{ color: on ? UI.amber : UI.faint }}>
                  {ok && st > 0 ? '★'.repeat(st) : '\u00A0'}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex items-center justify-between text-[11px] font-semibold" style={{ color: UI.dim }}>
          <span className="sr-num">{t('ui.cleared', { a: chapterCleared, b: chapterLevels.length })}</span>
          <span className="sr-num">{loc === 'en' ? `${allCleared} / ${LEVELS.length} total` : `全部进度 ${allCleared} / ${LEVELS.length}`}</span>
        </div>
      </div>

      {/* Selected stage dossier */}
      <div className="relative px-5 shrink-0">
        <Rule />
        <div className="pt-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <Kicker color={UI.orange}>#{selected.id} · {weatherLabel(selected.weather)}</Kicker>
              <div className="mt-1 text-[24px] leading-tight font-black tracking-wide truncate">{levelTitle(selected, loc)}</div>
              <div className="mt-0.5 text-[12px] font-semibold truncate" style={{ color: UI.amber }}>{levelSubtitle(selected, loc)}</div>
            </div>
            <div className="pt-4 shrink-0"><Stars value={stars} size={15} /></div>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed" style={{ color: UI.dim }}>{levelDescription(selected, loc)}</p>

          {/* meta grid — fixed two columns, aligned labels over values */}
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{t('ui.recommended')}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-bold truncate">
                <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: UI.dim }} />
                <span className="truncate">{loc === 'en' ? veh.enName : veh.name}</span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{t('ui.reward')}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-bold sr-num" style={{ color: UI.amber }}>
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{selected.coinReward} · {selected.xpReward} XP</span>
              </div>
            </div>
            {selected.timeLimitSec && (
              <div className="min-w-0">
                <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{t('briefing.timeLimit')}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-bold sr-num">
                  <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: UI.dim }} />
                  <span>{selected.timeLimitSec}s</span>
                </div>
              </div>
            )}
            {readiness && readiness.verdict !== 'none' && (
              <div className="min-w-0">
                <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{loc === 'en' ? 'SHIP STATUS' : '出勤评估'}</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[12.5px] font-bold" style={{ color: readinessColor }}>
                  {readiness.verdict === 'ready' ? <Check className="w-3.5 h-3.5 shrink-0" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                  <span className="truncate">{readiness.verdict === 'ready' ? t('ui.ready') : readiness.verdict === 'risky' ? t('ui.risky') : t('ui.underpowered')}</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 sr-safe-bot">
            {unlocked ? (
              <PrimaryButton onClick={tryStart}>
                <Play className="w-5 h-5 fill-current" /> {t('levels.depart')}
                <span className="font-bold opacity-70 text-[12px]">· #{selected.id}</span>
              </PrimaryButton>
            ) : (
              <div className="w-full min-h-[52px] flex items-center justify-center gap-2 text-[13px] font-bold" style={{ border: '1px solid rgba(255,255,255,.12)', color: UI.faint }}>
                <Lock className="w-4 h-4" /> {t('ui.locked')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Under-equipped warning sheet (warn, never block) */}
      {pendingWarn && (
        <div className="fixed inset-0 z-50 flex items-end" style={{ background: 'rgba(5,10,18,.82)' }}>
          <div className="w-full px-5 pt-5 pb-6 sr-root sr-safe-bot" style={{ borderTop: `2px solid ${UI.red}`, background: UI.bg }}>
            <Kicker color={UI.red}>#{pendingWarn.level.id} · {t('levels.warnTitle')}</Kicker>
            <div className="text-[22px] font-black tracking-wide mt-0.5">「{levelTitle(pendingWarn.level, loc)}」</div>
            <div className="mt-3 space-y-1.5">
              {pendingWarn.readiness.blockers.map((b, i) => (
                <div key={i} className="text-[12px] font-bold flex gap-2" style={{ color: UI.red }}><span>✕</span><span>{b}</span></div>
              ))}
            </div>
            {pendingWarn.readiness.advice.length > 0 && (
              <div className="mt-3">
                <Kicker color={UI.amber}>{t('levels.suggest')}</Kicker>
                {pendingWarn.readiness.advice.map((a, i) => (
                  <div key={i} className="text-[12px] leading-snug mt-1" style={{ color: UI.dim }}>▸ {a}</div>
                ))}
              </div>
            )}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button onClick={() => setPendingWarn(null)} className="min-h-[48px] text-[13px] font-extrabold active:opacity-70" style={{ border: '1px solid rgba(255,255,255,.2)', color: UI.text }}>
                {t('levels.prepare')}
              </button>
              <button
                onClick={() => { const id = pendingWarn.level.id; setPendingWarn(null); onStartLevel(id); }}
                className="min-h-[48px] text-[13px] font-extrabold active:opacity-70 text-white"
                style={{ background: UI.red }}
              >
                {t('levels.force')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};