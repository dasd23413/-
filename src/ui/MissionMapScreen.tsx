import React from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { CHAPTERS } from '../game/levels';
import { SaveDataV2 } from '../game/types';
import { getEffectiveUnlockedLevel, isLevelUnlocked } from '../game/progression';
import { t } from '../i18n';
import { ChapterScene, Kicker, Stars, TextAction, UI, useLocale } from './scene';

interface MissionMapScreenProps {
  save: SaveDataV2;
  onSelectChapter: (chapterId: number) => void;
  onBack: () => void;
}

/** Skeleton B — full-bleed chapter image bands (no cards, no boxes). */
export const MissionMapScreen: React.FC<MissionMapScreenProps> = ({ save, onSelectChapter, onBack }) => {
  const loc = useLocale();
  const stats = (levelIds: number[]) => {
    let stars = 0;
    let cleared = 0;
    let unlocked = false;
    levelIds.forEach((id) => {
      if (isLevelUnlocked(save, id)) unlocked = true;
      const rec = save.levelResults[id];
      if (rec?.completed) cleared++;
      if (rec) stars += rec.stars;
    });
    return { stars, maxStars: levelIds.length * 3, cleared, total: levelIds.length, unlocked };
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col sr-root">
      <div className="relative flex items-center justify-between px-4 pb-2 sr-safe-top shrink-0">
        <TextAction onClick={onBack}>
          <ArrowLeft className="w-4 h-4" /> {t('ui.back')}
        </TextAction>
        <div className="absolute left-1/2 -translate-x-1/2 text-[15px] font-extrabold tracking-wide">{t('map.title')}</div>
        <div className="text-[12px] font-bold sr-num" style={{ color: UI.amber }}>{save.coins.toLocaleString()} {t('ui.coins')}</div>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar">
        {CHAPTERS.map((ch) => {
          const st = stats(ch.levelIds);
          return (
            <button
              key={ch.id}
              disabled={!st.unlocked}
              onClick={() => st.unlocked && onSelectChapter(ch.id)}
              className="relative block w-full h-[152px] text-left active:brightness-110 transition-[filter] disabled:opacity-70"
              style={{ borderTop: '1px solid rgba(255,255,255,.12)' }}
            >
              <ChapterScene chapterId={ch.id} seed={ch.id * 3} />
              <div className="absolute inset-0 sr-fade-b" />
              {!st.unlocked && <div className="absolute inset-0" style={{ background: 'rgba(5,10,18,.62)' }} />}
              <div className="absolute left-4 right-4 bottom-3 flex items-end justify-between">
                <div>
                  <Kicker color={ch.themeColor}>{t('ui.chapter', { n: ch.id })} · {loc === 'en' ? ch.enName : ch.name}</Kicker>
                  <div className="text-[24px] leading-tight font-black tracking-wide" style={{ color: UI.text }}>{loc === 'en' ? ch.enName : ch.name}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: UI.dim }}>
                    {t('ui.cleared', { a: st.cleared, b: st.total })} · {loc === 'en' ? ch.enDescription : ch.description}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0 pb-1">
                  {st.unlocked ? (
                    <>
                      <Stars value={Math.min(3, Math.round((st.stars / Math.max(1, st.maxStars)) * 3))} size={13} />
                      <span className="text-[11px] font-bold sr-num" style={{ color: UI.amber }}>{st.stars}/{st.maxStars}</span>
                    </>
                  ) : (
                    <Lock className="w-4 h-4" style={{ color: UI.faint }} />
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="px-4 py-3 flex items-center justify-between text-[11px] shrink-0 sr-safe-bot" style={{ borderTop: '1px solid rgba(255,255,255,.12)', color: UI.dim }}>
        <span>{t('map.hint')}</span>
        <span style={{ color: UI.dim }}>
          {save.settings?.unlockAllLevels === true ? t('ui.allUnlocked') : t('ui.unlockedTo', { n: getEffectiveUnlockedLevel(save) })}
        </span>
      </div>
    </div>
  );
};