import React, { useState } from 'react';
import { ArrowLeft, Volume2, VolumeX, Music, Wind, Trash2 } from 'lucide-react';
import { GameSettings, GraphicsQuality } from '../game/types';
import { setLocale, t } from '../i18n';
import { Kicker, Rule, TextAction, UI, useLocale } from './scene';

interface SettingsModalProps {
  settings: GameSettings;
  coins: number;
  onChange: (next: GameSettings) => void;
  onAddTestCoins: () => void;
  onResetSave: () => void;
  onBack: () => void;
}

/** Skeleton J — plain scrolling settings rows (no cards, no boxes). */
export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, coins, onChange, onAddTestCoins, onResetSave, onBack }) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const loc = useLocale();
  const patch = (p: Partial<GameSettings>) => onChange({ ...settings, ...p });

  const Seg: React.FC<{ options: { v: string; label: string }[]; value: string; onPick: (v: string) => void }> = ({ options, value, onPick }) => (
    <div className="flex items-center gap-4">
      {options.map((o) => {
        const on = o.v === value;
        return (
          <button
            key={o.v}
            onClick={() => onPick(o.v)}
            className="min-h-[40px] text-[13px] font-bold relative active:opacity-60"
            style={{ color: on ? UI.text : UI.faint }}
          >
            {o.label}
            {on && <span className="absolute left-0 right-0 bottom-[6px] h-[2px]" style={{ background: UI.orange }} />}
          </button>
        );
      })}
    </div>
  );

  const SliderRow: React.FC<{
    label: string;
    icon: React.ReactNode;
    vol: number;
    muted: boolean;
    onVol: (v: number) => void;
    onMute: () => void;
  }> = ({ label, icon, vol, muted, onVol, onMute }) => (
    <div className="py-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[13px] font-bold">{icon}{label}</span>
        <button onClick={onMute} className="min-h-[36px] px-1 text-[12px] font-bold sr-num active:opacity-60" style={{ color: muted ? UI.red : UI.dim }}>
          {muted ? t('settings.muted', undefined, loc) : `${Math.round(vol * 100)}%`}
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : vol}
        onChange={(e) => onVol(parseFloat(e.target.value))}
        className="w-full mt-1 accent-[#FF7A1A]"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col sr-root">
      <div className="relative flex items-center justify-between px-4 pb-1 sr-safe-top shrink-0">
        <TextAction onClick={onBack}><ArrowLeft className="w-4 h-4" /> {t('ui.back', undefined, loc)}</TextAction>
        <div className="absolute left-1/2 -translate-x-1/2 text-[15px] font-extrabold tracking-wide">{t('settings.title', undefined, loc)}</div>
        <span className="w-10" />
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pb-6">
        <div className="max-w-md mx-auto">
          {/* Language & subtitles (v11 P2) */}
          <Kicker className="pt-3">LANGUAGE · {t('settings.language', undefined, loc)}</Kicker>
          <div className="flex items-center justify-between min-h-[52px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
            <span className="text-[13px] font-bold">{t('settings.language', undefined, loc)}</span>
            <Seg
              value={loc}
              onPick={(v) => {
                const language = v as GameSettings['language'];
                // Apply the locale immediately at the control, then persist it through App.
                // This keeps the selector and every subscribed screen in sync.
                setLocale(language);
                patch({ language });
              }}
              options={[{ v: 'en', label: 'English' }, { v: 'zh', label: '中文' }]} /* i18n-exempt: language names shown in their own language */
            />
          </div>
          <div className="flex items-center justify-between min-h-[52px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
            <span className="text-[13px] font-bold">{t('settings.subtitles', undefined, loc)}</span>
            <Seg
              value={settings.subtitles}
              onPick={(v) => patch({ subtitles: v as GameSettings['subtitles'] })}
              options={[
                { v: 'off', label: t('settings.subOff', undefined, loc) },
                { v: 'auto', label: t('settings.subAuto', undefined, loc) },
                { v: 'on', label: t('settings.subOn', undefined, loc) },
              ]}
            />
          </div>
          <div className="flex items-center justify-between min-h-[52px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
            <span className="text-[13px] font-bold">{t('briefing.skipNext', undefined, loc)}</span>
            <Seg
              value={settings.skipBriefing ? 'on' : 'off'}
              onPick={(v) => patch({ skipBriefing: v === 'on' })}
              options={[{ v: 'off', label: t('settings.off', undefined, loc) }, { v: 'on', label: t('settings.on', undefined, loc) }]}
            />
          </div>

          {/* Audio */}
          <Kicker className="pt-5">AUDIO</Kicker>
          <div style={{ borderTop: '1px solid rgba(255,255,255,.12)' }}>
            <SliderRow
              label={t('settings.sfxLong', undefined, loc)}
              icon={settings.sfxMuted ? <VolumeX className="w-4 h-4" style={{ color: UI.red }} /> : <Volume2 className="w-4 h-4" style={{ color: UI.dim }} />}
              vol={settings.sfxVolume}
              muted={settings.sfxMuted}
              onVol={(v) => patch({ sfxVolume: v, sfxMuted: v === 0 })}
              onMute={() => patch({ sfxMuted: !settings.sfxMuted })}
            />
            <div style={{ height: 1, background: 'rgba(255,255,255,.12)' }} />
            <SliderRow
              label={t('settings.musicLong', undefined, loc)}
              icon={<Music className="w-4 h-4" style={{ color: UI.dim }} />}
              vol={settings.musicVolume}
              muted={settings.musicMuted}
              onVol={(v) => patch({ musicVolume: v, musicMuted: v === 0 })}
              onMute={() => patch({ musicMuted: !settings.musicMuted })}
            />
            <div style={{ height: 1, background: 'rgba(255,255,255,.12)' }} />
            <SliderRow
              label={t('settings.ambientLong', undefined, loc)}
              icon={<Wind className="w-4 h-4" style={{ color: UI.dim }} />}
              vol={settings.ambientVolume}
              muted={settings.ambientMuted}
              onVol={(v) => patch({ ambientVolume: v, ambientMuted: v === 0 })}
              onMute={() => patch({ ambientMuted: !settings.ambientMuted })}
            />
          </div>

          {/* Graphics */}
          <Kicker className="pt-5">DISPLAY · {t('settings.display', undefined, loc)}</Kicker>
          <div style={{ borderTop: '1px solid rgba(255,255,255,.12)' }}>
            <div className="flex items-center justify-between min-h-[52px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <span className="text-[13px] font-bold">{t('settings.qualityLong', undefined, loc)}</span>
              <Seg
                value={settings.graphicsQuality}
                onPick={(v) => patch({ graphicsQuality: v as GraphicsQuality })}
                options={[
                  { v: 'high', label: t('settings.qHigh', undefined, loc) },
                  { v: 'medium', label: t('settings.qMedium', undefined, loc) },
                  { v: 'battery', label: t('settings.qBattery', undefined, loc) },
                ]}
              />
            </div>
            <div className="flex items-center justify-between min-h-[52px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <span className="text-[13px] font-bold">{t('settings.minimap', undefined, loc)}</span>
              <Seg value={settings.showMinimap ? 'on' : 'off'} onPick={(v) => patch({ showMinimap: v === 'on' })} options={[{ v: 'on', label: t('settings.on', undefined, loc) }, { v: 'off', label: t('settings.off', undefined, loc) }]} />
            </div>
            <div className="flex items-center justify-between min-h-[52px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <span className="text-[13px] font-bold">{t('settings.largeControlsLong', undefined, loc)}</span>
              <Seg value={settings.largeControls ? 'on' : 'off'} onPick={(v) => patch({ largeControls: v === 'on' })} options={[{ v: 'on', label: t('settings.on', undefined, loc) }, { v: 'off', label: t('settings.standard', undefined, loc) }]} />
            </div>
          </div>

          {/* Test (dev-only: stripped from production builds) */}
          {/* i18n-exempt:start — dev-only TEST panel, stripped from production builds */}
          {import.meta.env.DEV && (<><Kicker className="pt-5" color={UI.amber}>TEST</Kicker>
          <div style={{ borderTop: '1px solid rgba(255,255,255,.12)' }}>
            <div className="flex items-center justify-between min-h-[56px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <div>
                <div className="text-[13px] font-bold" style={{ color: UI.amber }}>解锁全部关卡（测试）</div>
                <div className="text-[11px]" style={{ color: UI.faint }}>不改动金币与升级，仅开放 20 关入口</div>
              </div>
              <Seg value={settings.unlockAllLevels ? 'on' : 'off'} onPick={(v) => patch({ unlockAllLevels: v === 'on' })} options={[{ v: 'on', label: '全部解锁' }, { v: 'off', label: '按进度' }]} />
            </div>
            <div className="flex items-center justify-between min-h-[56px]" style={{ borderBottom: '1px solid rgba(255,255,255,.12)' }}>
              <div>
                <div className="text-[13px] font-bold" style={{ color: UI.amber }}>测试金币</div>
                <div className="text-[11px] sr-num" style={{ color: UI.faint }}>当前 {coins.toLocaleString()} 金币，供升级/购车/涂装测试</div>
              </div>
              <button onClick={onAddTestCoins} className="min-h-[40px] px-2 text-[13px] font-extrabold active:opacity-60" style={{ color: UI.green }}>
                +10,000 金币
              </button>
            </div>
          </div></>)}
          {/* i18n-exempt:end */}

          {/* Reset */}
          <div className="pt-5">
            {!confirmReset ? (
              <button onClick={() => setConfirmReset(true)} className="w-full min-h-[48px] flex items-center justify-center gap-2 text-[13px] font-bold active:opacity-60" style={{ color: UI.red }}>
                <Trash2 className="w-4 h-4" /> {t('settings.resetAll', undefined, loc)}
              </button>
            ) : (
              <div>
                <div className="text-[13px] font-bold text-center" style={{ color: '#ffb1b3' }}>{t('settings.resetConfirm', undefined, loc)}</div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <button onClick={() => setConfirmReset(false)} className="min-h-[46px] text-[13px] font-bold" style={{ border: '1px solid rgba(255,255,255,.2)' }}>{t('settings.cancel', undefined, loc)}</button>
                  <button onClick={() => { onResetSave(); setConfirmReset(false); }} className="min-h-[46px] text-[13px] font-extrabold text-white" style={{ background: UI.red }}>{t('settings.confirmClear', undefined, loc)}</button>
                </div>
              </div>
            )}
          </div>
          <div className="mt-4"><Rule /></div>
        </div>
      </div>
    </div>
  );
};