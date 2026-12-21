import React from 'react';
import { ArrowLeft, Home, Fuel, Wrench, Radio, Award, Star } from 'lucide-react';
import { BaseFacilityId, SaveDataV2 } from '../game/types';
import { BASE_FACILITIES } from '../game/vehicles';
import { saveManager } from '../game/SaveManager';

interface BaseModalProps {
  save: SaveDataV2;
  onUpgradeFacility: (id: BaseFacilityId) => void;
  onBack: () => void;
}

export const BaseModal: React.FC<BaseModalProps> = ({ save, onUpgradeFacility, onBack }) => {
  const rank = saveManager.getDriverRank();
  const clearedCount = Object.values(save.levelResults).filter((r) => r.completed).length;
  const totalStars = Object.values(save.levelResults).reduce((s, r) => s + r.stars, 0);

  const iconFor = (id: BaseFacilityId) => {
    switch (id) {
      case 'garageBay': return <Home className="w-5 h-5 text-amber-400" />;
      case 'fuelDepot': return <Fuel className="w-5 h-5 text-orange-400" />;
      case 'repairShop': return <Wrench className="w-5 h-5 text-emerald-400" />;
      case 'dispatchCenter': return <Radio className="w-5 h-5 text-sky-400" />;
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/95 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-slate-900">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <h2 className="font-heading font-black text-base text-white">雪地救援基地</h2>
        <div className="text-xs font-black text-amber-300 tabular-nums">{save.coins.toLocaleString()} 金币</div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 max-w-3xl w-full mx-auto space-y-4">
        {/* Driver Rank Card */}
        <div className="bg-gradient-to-br from-slate-900 to-slate-800 border border-slate-700 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300">
                <Award className="w-7 h-7" />
              </div>
              <div>
                <div className="text-sm font-black text-white">
                  Lv.{rank.level} {rank.title}
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  经验 {rank.xpInLevel} / {rank.xpNeeded}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold text-amber-300 flex items-center justify-end gap-1">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" /> {totalStars}/60
              </div>
              <div className="text-[11px] text-slate-400">通关 {clearedCount}/20</div>
            </div>
          </div>

          <div className="h-2 bg-slate-950 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-sky-400 to-amber-400" style={{ width: `${rank.progressPct}%` }} />
          </div>
        </div>

        {/* Facility Upgrades */}
        <div className="space-y-3">
          {BASE_FACILITIES.map((f) => {
            const lv = save.baseUpgrades[f.id] || 1;
            const maxed = lv >= f.maxLevel;
            const cost = f.baseCost + (lv - 1) * f.costStep;
            const canBuy = save.coins >= cost;
            return (
              <div
                key={f.id}
                className="bg-slate-900 border border-slate-700 rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 shrink-0">
                    {iconFor(f.id)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-white">{f.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 font-bold">
                        Lv.{lv}/{f.maxLevel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{f.description}</div>
                    <div className="text-[11px] text-emerald-300 font-bold mt-1">{f.effectPerLevel}</div>
                  </div>
                </div>
                {maxed ? (
                  <span className="px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-black shrink-0">
                    满级
                  </span>
                ) : (
                  <button
                    onClick={() => onUpgradeFacility(f.id)}
                    disabled={!canBuy}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 tabular-nums ${
                      canBuy
                        ? 'bg-amber-500 text-slate-950 active:scale-95'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    扩建 {cost}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
