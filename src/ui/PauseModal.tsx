import React from 'react';
import { Play, RotateCcw, Settings, Home, Wrench } from 'lucide-react';
import { LevelDefinition } from '../game/types';

interface PauseModalProps {
  level: LevelDefinition;
  onResume: () => void;
  onRestart: () => void;
  onOpenGarage: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  level,
  onResume,
  onRestart,
  onOpenGarage,
  onOpenSettings,
  onExit,
}) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/86 flex items-center justify-center p-4">
      <div className="w-full max-w-xs bg-slate-900 border border-slate-700 rounded-3xl p-5 text-center shadow-2xl">
        <h2 className="font-heading font-black text-xl text-white mb-0.5">已暂停</h2>
        <p className="text-xs text-slate-400 mb-5">
          第 {level.id} 关 · {level.name}
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            onClick={onResume}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-sm flex items-center justify-center gap-2 active:scale-95"
          >
            <Play className="w-4 h-4 fill-current" /> 继续救援
          </button>

          <button
            onClick={onRestart}
            className="w-full py-3 rounded-xl bg-slate-800 text-slate-100 font-bold text-xs flex items-center justify-center gap-2 active:scale-95"
          >
            <RotateCcw className="w-4 h-4 text-sky-400" /> 重新开始本关
          </button>

          <button
            onClick={onOpenGarage}
            className="w-full py-3 rounded-xl bg-slate-800 text-slate-100 font-bold text-xs flex items-center justify-center gap-2 active:scale-95"
          >
            <Wrench className="w-4 h-4 text-amber-400" /> 车辆车库
          </button>

          <button
            onClick={onOpenSettings}
            className="w-full py-3 rounded-xl bg-slate-800 text-slate-100 font-bold text-xs flex items-center justify-center gap-2 active:scale-95"
          >
            <Settings className="w-4 h-4 text-slate-300" /> 游戏设置
          </button>

          <button
            onClick={onExit}
            className="w-full py-2.5 rounded-xl border border-slate-700 text-slate-400 hover:text-white font-bold text-xs flex items-center justify-center gap-2 active:scale-95"
          >
            <Home className="w-4 h-4" /> 返回主菜单
          </button>
        </div>
      </div>
    </div>
  );
};
