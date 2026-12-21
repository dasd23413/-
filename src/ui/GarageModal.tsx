import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Lock,
  Truck,
  Wrench,
  Briefcase,
  Palette,
  Anchor,
  Snowflake,
  Heart,
  Fuel,
  Sun,
} from 'lucide-react';
import { EquipmentId, SaveDataV2, UpgradeKey, VehicleId } from '../game/types';
import {
  EQUIPMENT_LIST,
  getUpgradeCost,
  PAINT_OPTIONS,
  UPGRADE_META,
  VEHICLE_LIST,
} from '../game/vehicles';

export type GarageTab = 'vehicles' | 'upgrades' | 'equipment' | 'paint';

interface GarageModalProps {
  save: SaveDataV2;
  initialTab?: GarageTab;
  onSelectVehicle: (id: VehicleId) => void;
  onUnlockVehicle: (id: VehicleId) => void;
  onBuyUpgrade: (vid: VehicleId, key: UpgradeKey) => void;
  onBuyOrToggleEquipment: (id: EquipmentId) => void;
  onSelectPaint: (vid: VehicleId, paintIdx: number) => void;
  onBack: () => void;
}

export const GarageModal: React.FC<GarageModalProps> = ({
  save,
  initialTab = 'vehicles',
  onSelectVehicle,
  onUnlockVehicle,
  onBuyUpgrade,
  onBuyOrToggleEquipment,
  onSelectPaint,
  onBack,
}) => {
  const [tab, setTab] = useState<GarageTab>(initialTab);
  const currentId = save.selectedVehicleId;
  const currentUp = save.vehicleUpgrades[currentId];

  const eqIcon = (icon: string) => {
    switch (icon) {
      case 'anchor': return <Anchor className="w-5 h-5 text-sky-400" />;
      case 'snowflake': return <Snowflake className="w-5 h-5 text-cyan-300" />;
      case 'heart': return <Heart className="w-5 h-5 text-rose-400" />;
      case 'wrench': return <Wrench className="w-5 h-5 text-emerald-400" />;
      case 'fuel': return <Fuel className="w-5 h-5 text-amber-400" />;
      default: return <Sun className="w-5 h-5 text-yellow-300" />;
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/95 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-slate-900">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-bold active:scale-95"
        >
          <ArrowLeft className="w-4 h-4" /> 返回
        </button>
        <h2 className="font-heading font-black text-base text-white">车库 · 升级 · 装备</h2>
        <div className="text-xs font-black text-amber-300 tabular-nums">{save.coins.toLocaleString()} 金币</div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 gap-1 px-3 py-2 bg-slate-900/70 border-b border-slate-800 shrink-0">
        {[
          { id: 'vehicles' as const, label: '车辆', icon: <Truck className="w-3.5 h-3.5" /> },
          { id: 'upgrades' as const, label: '升级', icon: <Wrench className="w-3.5 h-3.5" /> },
          { id: 'equipment' as const, label: '装备', icon: <Briefcase className="w-3.5 h-3.5" /> },
          { id: 'paint' as const, label: '涂装', icon: <Palette className="w-3.5 h-3.5" /> },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`py-2 px-1 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors ${
              tab === t.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 max-w-3xl w-full mx-auto space-y-3">
        {tab === 'vehicles' &&
          VEHICLE_LIST.map((v) => {
            const unlocked = save.unlockedVehicles.includes(v.id);
            const selected = currentId === v.id;
            const canBuy = save.coins >= v.unlockCost;
            return (
              <div
                key={v.id}
                className={`rounded-2xl border p-4 ${
                  selected ? 'bg-slate-900 border-amber-400' : 'bg-slate-900/75 border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <div className="text-sm font-black text-white flex items-center gap-2">
                      {v.name}
                      {selected && (
                        <span className="text-[10px] bg-amber-500 text-slate-950 px-2 py-0.5 rounded-md font-black">
                          当前出勤
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-sky-300 font-semibold">{v.role}</div>
                  </div>
                  {unlocked ? (
                    <button
                      onClick={() => onSelectVehicle(v.id)}
                      disabled={selected}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black ${
                        selected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-sky-500 text-slate-950 active:scale-95'
                      }`}
                    >
                      {selected ? '已装备' : '切换驾驶'}
                    </button>
                  ) : (
                    <button
                      onClick={() => onUnlockVehicle(v.id)}
                      disabled={!canBuy}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1 ${
                        canBuy
                          ? 'bg-amber-500 text-slate-950 active:scale-95'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" /> {v.unlockCost} 金币
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-300 mb-3">{v.description}</p>

                <div className="grid grid-cols-3 gap-x-3 gap-y-2 text-[10px]">
                  {[
                    ['速度', v.displayStats.speed, 'bg-sky-400'],
                    ['动力', v.displayStats.power, 'bg-amber-400'],
                    ['清雪', v.displayStats.plow, 'bg-cyan-300'],
                    ['抓地', v.displayStats.grip, 'bg-emerald-400'],
                    ['绞盘', v.displayStats.winch, 'bg-orange-400'],
                    ['耐久', v.displayStats.durability, 'bg-violet-400'],
                  ].map(([lbl, val, cls]) => (
                    <div key={lbl as string}>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>{lbl as string}</span>
                        <span className="tabular-nums text-slate-200">{val as number}</span>
                      </div>
                      <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                        <div className={`h-full ${cls as string}`} style={{ width: `${val as number}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

        {tab === 'upgrades' && (
          <>
            <div className="text-xs text-slate-300 bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2 flex items-center justify-between">
              <span>
                正在强化：<strong className="text-amber-300">{VEHICLE_LIST.find((v) => v.id === currentId)?.name}</strong>
              </span>
              <span className="text-slate-400 text-[11px]">最高 5 级</span>
            </div>
            {UPGRADE_META.map((u) => {
              const lv = currentUp[u.key];
              const maxed = lv >= 5;
              const cost = getUpgradeCost(u.baseCost, u.step, lv);
              const canBuy = save.coins >= cost;
              return (
                <div
                  key={u.key}
                  className="bg-slate-900 border border-slate-700/90 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-black text-white">{u.name}</span>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((i) => (
                          <span
                            key={i}
                            className={`w-3 h-1.5 rounded-full ${i <= lv ? 'bg-amber-400' : 'bg-slate-700'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400">{u.desc}</div>
                  </div>
                  {maxed ? (
                    <span className="px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-black shrink-0">
                      满级
                    </span>
                  ) : (
                    <button
                      onClick={() => onBuyUpgrade(currentId, u.key)}
                      disabled={!canBuy}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 tabular-nums ${
                        canBuy
                          ? 'bg-amber-500 text-slate-950 active:scale-95'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      升级 {cost}
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}

        {tab === 'equipment' &&
          EQUIPMENT_LIST.map((eq) => {
            const owned = save.ownedEquipment.includes(eq.id);
            const equipped = save.equippedEquipment.includes(eq.id);
            const canBuy = save.coins >= eq.cost;
            return (
              <div
                key={eq.id}
                className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                  equipped ? 'bg-slate-900 border-emerald-500/70' : 'bg-slate-900/80 border-slate-700'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 shrink-0">
                    {eqIcon(eq.icon)}
                  </div>
                  <div>
                    <div className="text-sm font-black text-white">{eq.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{eq.description}</div>
                    <div className="text-[11px] text-emerald-300 font-bold mt-1">{eq.effectText}</div>
                  </div>
                </div>
                <button
                  onClick={() => onBuyOrToggleEquipment(eq.id)}
                  disabled={!owned && !canBuy}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black shrink-0 ${
                    equipped
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : owned
                      ? 'bg-sky-500 text-slate-950 active:scale-95'
                      : canBuy
                      ? 'bg-amber-500 text-slate-950 active:scale-95'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {equipped ? '已携带' : owned ? '装备' : `${eq.cost} 金币`}
                </button>
              </div>
            );
          })}

        {tab === 'paint' && (
          <div className="grid grid-cols-2 gap-3">
            {PAINT_OPTIONS.map((p, idx) => {
              const selected = currentUp.paintIndex === idx;
              const canBuy = p.cost === 0 || save.coins >= p.cost;
              return (
                <button
                  key={p.name}
                  onClick={() => onSelectPaint(currentId, idx)}
                  disabled={!selected && !canBuy}
                  className={`p-3.5 rounded-2xl border text-left transition-transform active:scale-95 ${
                    selected ? 'bg-slate-900 border-amber-400' : 'bg-slate-900/75 border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 mb-2">
                    <span
                      className="w-8 h-8 rounded-xl border border-white/25 shrink-0"
                      style={{ backgroundColor: p.bodyColor }}
                    />
                    <div>
                      <div className="text-xs font-black text-white">{p.name}</div>
                      <div className="text-[10px] text-slate-400">{p.cost === 0 ? '默认免费' : `${p.cost} 金币`}</div>
                    </div>
                  </div>
                  <div className={`text-[11px] font-bold flex items-center gap-1 ${selected ? 'text-emerald-300' : canBuy ? 'text-amber-300' : 'text-slate-500'}`}>
                    {selected ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> 使用中
                      </>
                    ) : p.cost === 0 ? (
                      '点击应用'
                    ) : (
                      '购买并喷涂'
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
