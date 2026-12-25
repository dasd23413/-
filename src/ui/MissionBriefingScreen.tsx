import React, { useMemo, useState } from 'react';
import { ArrowLeft, MapPin, Truck, Clock, Check } from 'lucide-react';
import { CHAPTERS, LEVELS, chapterTitle, levelSubtitle, levelTitle } from '../game/levels';
import { VEHICLE_MAP } from '../game/vehicles';
import { LevelDefinition, SaveDataV2 } from '../game/types';
import { MISSION_SCRIPTS, ChallengeId, Bilingual } from '../game/missions';
import { pick, t } from '../i18n';
import { ChapterScene, Kicker, PrimaryButton, Rule, TextAction, UI, useLocale } from './scene';

interface MissionBriefingScreenProps {
  level: LevelDefinition;
  save: SaveDataV2;
  onDepart: (skipNext: boolean) => void;
  onBack: () => void;
}

const CHALLENGE_LABEL: Record<ChallengeId, Bilingual> = {
  time: { zh: '限时内完成', en: 'Finish within time' },
  low_damage: { zh: '低损伤完成', en: 'Low damage' },
  no_collision: { zh: '零碰撞', en: 'No collisions' },
  multi_target: { zh: '完成全部目标', en: 'Clear every target' },
  combo_rescue: { zh: '连续救援不中断', en: 'Keep the rescue chain' },
  weather: { zh: '恶劣天气下完成', en: 'Finish in rough weather' },
};

/** Skeleton D — single-column mission dossier sheet (new in P4). */
export const MissionBriefingScreen: React.FC<MissionBriefingScreenProps> = ({ level, save, onDepart, onBack }) => {
  const loc = useLocale();
  const [skipNext, setSkipNext] = useState(false);
  const script = MISSION_SCRIPTS[level.id];
  const chapter = CHAPTERS.find((c) => c.id === level.chapterId) || CHAPTERS[0];
  const veh = VEHICLE_MAP[level.recommendedVehicle];

  const objectives = useMemo(() => {
    const list: string[] = [];
    if (level.strandedPeople?.length) list.push(loc === 'en' ? `Rescue ${level.strandedPeople.length} stranded person(s)` : `救治并转移 ${level.strandedPeople.length} 名被困人员`);
    if (level.strandedVehicles?.length) list.push(loc === 'en' ? `Recover ${level.strandedVehicles.length} stranded vehicle(s)` : `拖救 ${level.strandedVehicles.length} 辆被困车辆`);
    if (level.cargos?.length) list.push(loc === 'en' ? `Deliver ${level.cargos.length} supply load(s)` : `运送 ${level.cargos.length} 批救援物资`);
    if (level.clearZones?.length || (level.moundTargetCount ?? 0) > 0) list.push(loc === 'en' ? 'Clear the blocked road sections' : '清理封路雪堆，打通通道');
    if (!list.length) list.push(loc === 'en' ? 'Reach the safe zone' : '抵达安全区完成救援');
    return list;
  }, [level, loc]);

  const weather = (() => {
    if (level.weather === 'night_blizzard') return t('levels.weatherNightBlizzard');
    if (level.weather === 'night_clear') return t('levels.weatherNightClear');
    if (level.weather === 'flurries') return t('levels.weatherFlurries');
    return t('levels.weatherClear');
  })();

  return (
    <div className="fixed inset-0 z-30 flex flex-col sr-root">
      <div className="absolute inset-0">
        <ChapterScene chapterId={level.chapterId} seed={level.id * 5 + 2} dim={0.48} />
        <div className="absolute inset-0 sr-fade-b" />
      </div>

      <div className="relative flex items-center justify-between px-4 pb-1 sr-safe-top shrink-0">
        <TextAction onClick={onBack}>
          <ArrowLeft className="w-4 h-4" /> {t('ui.back')}
        </TextAction>
        <Kicker color={UI.orange}>{t('ui.chapter', { n: chapter.id })} · {chapterTitle(chapter, loc)}</Kicker>
      </div>

      <div className="relative flex-1 overflow-y-auto no-scrollbar px-5 pt-4">
        <Kicker color={UI.orange}>{t('briefing.title')} · #{level.id}</Kicker>
        <h1 className="text-[30px] leading-[1.08] font-black tracking-wide mt-1">{levelTitle(level, loc)}</h1>
        <div className="text-[13px] font-semibold mt-1" style={{ color: UI.amber }}>{levelSubtitle(level, loc)}</div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-[11px] font-semibold" style={{ color: UI.dim }}>
          <span className="inline-flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" /> {weather}</span>
          <span className="inline-flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" /> {t('briefing.recommended')}: {loc === 'en' ? veh.enName : veh.name}</span>
          {level.timeLimitSec && <span className="inline-flex items-center gap-1.5 sr-num"><Clock className="w-3.5 h-3.5" /> {t('briefing.timeLimit')} {level.timeLimitSec}s</span>}
        </div>

        <div className="mt-5"><Rule /></div>

        {script && (
          <>
            <div className="mt-4">
              <Kicker>{t('briefing.incident')}</Kicker>
              <p className="text-[14px] leading-relaxed mt-1.5">{pick(script.incident, loc)}</p>
            </div>
            <div className="mt-4">
              <Kicker>{t('briefing.scene')}</Kicker>
              <p className="text-[13px] leading-relaxed mt-1.5" style={{ color: UI.dim }}>{pick(script.scene, loc)}</p>
            </div>
          </>
        )}

        <div className="mt-5"><Rule /></div>
        <div className="mt-4">
          <Kicker>{t('briefing.objectives')}</Kicker>
          <div className="mt-2 space-y-2">
            {objectives.map((o, i) => (
              <div key={i} className="flex items-start gap-2.5 text-[13px] leading-snug">
                <span className="mt-[3px] w-4 h-4 shrink-0 flex items-center justify-center" style={{ border: `1px solid ${UI.orange}` }}>
                  <span className="w-1.5 h-1.5" style={{ background: UI.orange }} />
                </span>
                <span>{o}</span>
              </div>
            ))}
          </div>
        </div>

        {script?.challenges?.length ? (
          <div className="mt-5">
            <Kicker>{t('briefing.challenges')}</Kicker>
            <div className="mt-1.5 text-[12px] leading-relaxed" style={{ color: UI.dim }}>
              {script.challenges.map((c) => pick(CHALLENGE_LABEL[c] ?? CHALLENGE_LABEL.time, loc)).join(' · ')}
            </div>
          </div>
        ) : null}

        <div className="h-6" />
      </div>

      <div className="relative px-5 pt-3 pb-2 sr-safe-bot shrink-0" style={{ background: 'linear-gradient(180deg, rgba(11,20,32,0), rgba(11,20,32,.94) 26%)' }}>
        <button
          onClick={() => setSkipNext((v) => !v)}
          className="min-h-[40px] flex items-center gap-2 text-[12px] font-semibold mb-1.5 active:opacity-70"
          style={{ color: skipNext ? UI.text : UI.dim }}
        >
          <span className="w-4 h-4 flex items-center justify-center" style={{ border: `1px solid ${skipNext ? UI.orange : 'rgba(255,255,255,.32)'}`, background: skipNext ? UI.orange : 'transparent' }}>
            {skipNext && <Check className="w-3 h-3" style={{ color: UI.bg }} />}
          </span>
          {t('briefing.skipNext')}
        </button>
        <PrimaryButton onClick={() => onDepart(skipNext)}>{t('briefing.depart')}</PrimaryButton>
      </div>
    </div>
  );
};