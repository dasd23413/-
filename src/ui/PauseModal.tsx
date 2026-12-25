import React from 'react';
import { Play, RotateCcw, Settings, Home, Wrench } from 'lucide-react';
import { LevelDefinition } from '../game/types';
import { levelTitle } from '../game/levels';
import { t } from '../i18n';
import { Kicker, Rule, UI, useLocale } from './scene';

interface PauseModalProps {
  level: LevelDefinition;
  onResume: () => void;
  onRestart: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
}

/** Skeleton H — left-aligned bare text menu over the paused frame. */
export const PauseModal: React.FC<PauseModalProps> = ({ level, onResume, onRestart, onOpenGarage, onOpenSettings, onExit }) => {
  const loc = useLocale();
  const rows: { label: string; icon: React.ReactNode; onClick: () => void; hot?: boolean }[] = [
    { label: t('pause.resume'), icon: <Play className="w-4 h-4 fill-current" />, onClick: onResume, hot: true },
    { label: t('pause.restart'), icon: <RotateCcw className="w-4 h-4" />, onClick: onRestart },
    { label: t('pause.garage'), icon: <Wrench className="w-4 h-4" />, onClick: onOpenGarage },
    { label: t('pause.settings'), icon: <Settings className="w-4 h-4" />, onClick: onOpenSettings },
    { label: t('pause.exit'), icon: <Home className="w-4 h-4" />, onClick: onExit },
  ];

  return (
    <div className="fixed inset-0 z-50 flex" style={{ background: 'rgba(5,10,18,.82)' }}>
      <div className="absolute inset-0 sr-fade-all" />
      <div className="relative w-full h-full flex flex-col justify-center px-6 sr-safe-top sr-safe-bot">
        <Kicker color={UI.orange}>#{level.id} · {levelTitle(level, loc)}</Kicker>
        <h2 className="text-[34px] leading-none font-black tracking-wide mt-1.5">{t('pause.title')}</h2>
        <div className="mt-6 mb-2"><Rule /></div>
        <div className="flex flex-col">
          {rows.map((r, i) => (
            <button
              key={i}
              onClick={r.onClick}
              className="min-h-[56px] flex items-center gap-3 text-left active:opacity-55 transition-opacity"
              style={{
                color: r.hot ? UI.orange : UI.text,
                borderBottom: '1px solid rgba(255,255,255,.12)',
                fontSize: r.hot ? 19 : 16,
                fontWeight: r.hot ? 900 : 700,
              }}
            >
              {r.icon}
              <span className="tracking-wide">{r.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};