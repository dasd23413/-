import React, { useState } from 'react';
import { ArrowLeft, Volume2, VolumeX, Music, Wind, Trash2 } from 'lucide-react';
import { CameraMode, GameSettings, GraphicsQuality } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onResetSave: () => void;
  onBack: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onResetSave,
  onBack,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const patch = (p: Partial<GameSettings>) => onChange({ ...settings, ...p });

  const renderSlider = (
    label: string,
    icon: React.ReactNode,
    vol: number,
    muted: boolean,
    onVol: (v: number) => void,
    onMute: () => void
  ) => (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-xs font-bold text-white">
          {icon} {label}
        </span>
        <button
          onClick={onMute}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
            muted ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
          }`}
        >
          {muted ? '已静音' : `${Math.round(vol * 100)}%`}
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={muted ? 0 : vol}
        onChange={(e) => onVol(parseFloat(e.target.value))}
        className="w-full accent-amber-400"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-slate-900">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <h2 className="font-heading font-black text-base text-white">游戏设置</h2>
        <div className="w-14" />
      </div>

      <div className="flex-1 overflow-y-auto p-4 max-w-xl w-full mx-auto space-y-3">
        {renderSlider(
          '游戏音效（引擎 / 铲雪 / 绞盘 / 碰撞）',
          settings.sfxMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />,
          settings.sfxVolume,
          settings.sfxMuted,
          (v) => patch({ sfxVolume: v, sfxMuted: v === 0 }),
          () => patch({ sfxMuted: !settings.sfxMuted })
        )}
        {renderSlider(
          '背景音乐（冬季旋律）',
          <Music className="w-4 h-4 text-emerald-400" />,
          settings.musicVolume,
          settings.musicMuted,
          (v) => patch({ musicVolume: v, musicMuted: v === 0 }),
          () => patch({ musicMuted: !settings.musicMuted })
        )}
        {renderSlider(
          '风雪环境声',
          <Wind className="w-4 h-4 text-sky-400" />,
          settings.ambientVolume,
          settings.ambientMuted,
          (v) => patch({ ambientVolume: v, ambientMuted: v === 0 }),
          () => patch({ ambientMuted: !settings.ambientMuted })
        )}

        {/* Camera & Graphics */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3">
          <div>
            <div className="text-xs font-bold text-white mb-2">默认视角</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['iso_high', '等距全景'],
                  ['iso_close', '动态追尾'],
                  ['top_down', '正俯视角'],
                ] as [CameraMode, string][]
              ).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => patch({ cameraMode: m })}
                  className={`py-2 rounded-xl text-xs font-bold ${
                    settings.cameraMode === m ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-white mb-2">画质与性能（手机端推荐）</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['high', '高画质'],
                  ['medium', '均衡'],
                  ['battery', '省电流畅'],
                ] as [GraphicsQuality, string][]
              ).map(([q, label]) => (
                <button
                  key={q}
                  onClick={() => patch({ graphicsQuality: q })}
                  className={`py-2 rounded-xl text-xs font-bold ${
                    settings.graphicsQuality === q ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-xs font-bold text-white">显示小地图雷达</span>
            <button
              onClick={() => patch({ showMinimap: !settings.showMinimap })}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                settings.showMinimap ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {settings.showMinimap ? '开启' : '关闭'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white">加大手机触控按钮</span>
            <button
              onClick={() => patch({ largeControls: !settings.largeControls })}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                settings.largeControls ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {settings.largeControls ? '开启' : '标准'}
            </button>
          </div>
        </div>

        {/* Save Reset */}
        <div className="bg-slate-900 border border-rose-900/50 rounded-2xl p-3.5">
          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              className="w-full py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" /> 重置全部存档进度
            </button>
          ) : (
            <div className="space-y-2">
              <div className="text-xs text-rose-300 font-bold text-center">确定清空所有关卡星级、车辆升级与金币吗？</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setConfirmReset(false)}
                  className="py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold"
                >
                  取消
                </button>
                <button
                  onClick={() => {
                    onResetSave();
                    setConfirmReset(false);
                  }}
                  className="py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
                >
                  确认清空
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
