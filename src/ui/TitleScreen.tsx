import React from 'react';
import { Play, Map, ListChecks, Wrench, TrendingUp, Settings, Star, Package } from 'lucide-react';
import { SaveDataV2, ScreenId } from '../game/types';
import { getLevelById, levelTitle } from '../game/levels';
import { saveManager } from '../game/SaveManager';
import { t } from '../i18n';
import { tr } from '../i18n/gameText';
import { Kicker, PrimaryButton, UI, useLocale } from './scene';

interface TitleScreenProps {
  save: SaveDataV2;
  onStartQuickPlay: (levelId: number) => void;
  onNavigate: (screen: ScreenId) => void;
}

/** Skeleton A — scene-floating wordmark. No cards: data floats over the live 3D town. */
export const TitleScreen: React.FC<TitleScreenProps> = ({ save, onStartQuickPlay, onNavigate }) => {
  const loc = useLocale();
  const rank = saveManager.getDriverRank();
  const totalStars = Object.values(save.levelResults).reduce((sum, r) => sum + r.stars, 0);
  const currentLevel = getLevelById(Math.min(save.unlockedLevel, 20));

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between pointer-events-none">
      <div className="sr-fade-t absolute inset-x-0 top-0 h-32 pointer-events-none" />
      <div className="sr-fade-b absolute inset-x-0 bottom-0 h-[62%] pointer-events-none" />

      {/* Top data strip — bare text over scene */}
      <div className="relative flex items-start justify-between px-4 sr-safe-top pointer-events-auto">
        <div>
          <Kicker color={UI.orange}>LV.{rank.level} · {tr(rank.title)}</Kicker>
          <div className="flex items-center gap-3 mt-1 text-[13px] font-bold sr-num" style={{ color: UI.text }}>
            <span>{save.coins.toLocaleString()} {t('ui.coins')}</span>
            <span className="inline-flex items-center gap-1" style={{ color: UI.dim }}>
              <Star className="w-3.5 h-3.5" style={{ color: UI.amber, fill: UI.amber }} />
              {totalStars}/60
            </span>
          </div>
        </div>
        <button
          onClick={() => onNavigate('settings')}
          aria-label={t('ui.settings')}
          className="w-11 h-11 -mr-2 flex items-center justify-center active:opacity-60"
          style={{ color: UI.text }}
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>

      {/* Bottom wordmark + primary deploy + bare nav row */}
      <div className="relative px-4 sr-safe-bot flex flex-col gap-4 max-w-md w-full mx-auto pointer-events-auto">
        <svg className="w-[250px] h-auto -ml-0.5" viewBox="0 0 420 128" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M18 112 L120 26 L178 72 L256 12 L344 76 L402 112 Z" fill="#0B1420" fillOpacity="0.82" stroke="#EAF2FA" strokeOpacity="0.28" strokeWidth="1.5" />
          <path d="M120 26 L98 46 L118 42 L134 52 Z" fill="#EAF2FA" />
          <path d="M256 12 L232 34 L254 28 L272 40 L288 33 Z" fill="#ffffff" />
          <circle cx="210" cy="44" r="14" fill="#FF7A1A" fillOpacity="0.3" />
          <path d="M210 33 L210 55 M199 44 L221 44 M202 36 L218 52 M202 52 L218 36" stroke="#FF7A1A" strokeWidth="2.5" strokeLinecap="round" />
          {/* i18n-exempt:start — brand wordmark baked into the SVG logo (EN tagline sits right below) */}
          <text x="210" y="88" textAnchor="middle" fill="#EAF2FA" style={{ fontFamily: "'Outfit', sans-serif", fontSize: '30px', fontWeight: 900, letterSpacing: '0.06em' }}>
            雪地救援模拟器
          </text>
          {/* i18n-exempt:end */}
          <text x="210" y="108" textAnchor="middle" fill="#FF7A1A" style={{ fontFamily: "'Outfit', sans-serif", fontSize: '12px', fontWeight: 800, letterSpacing: '0.24em' }}>
            SNOW RESCUE SIMULATOR
          </text>
        </svg>

        <PrimaryButton onClick={() => onStartQuickPlay(currentLevel.id)}>
          <Play className="w-5 h-5 fill-current" />
          <span>{t('title.quick', { n: currentLevel.id, name: levelTitle(currentLevel, loc) })}</span>
        </PrimaryButton>

        <div>
          <div style={{ height: 1, background: 'rgba(255,255,255,.12)' }} />
          <div className="grid grid-cols-5 pt-1">
            {([
              ['map', <Map key="i" className="w-[18px] h-[18px]" />, t('title.map')],
              ['levels', <ListChecks key="i" className="w-[18px] h-[18px]" />, t('title.levels')],
              ['garage', <Wrench key="i" className="w-[18px] h-[18px]" />, t('title.garage')],
              ['equipment', <Package key="i" className="w-[18px] h-[18px]" />, t('title.equip')],
              ['upgrades', <TrendingUp key="i" className="w-[18px] h-[18px]" />, t('title.upgrades')],
            ] as [ScreenId, React.ReactNode, string][]).map(([id, icon, label]) => (
              <button
                key={id}
                onClick={() => onNavigate(id)}
                className="min-h-[52px] flex flex-col items-center justify-center gap-1 text-[10px] font-bold active:opacity-55"
                style={{ color: UI.text }}
              >
                <span style={{ color: UI.dim }}>{icon}</span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};