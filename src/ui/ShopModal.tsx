import React, { useState } from 'react';
import { X, Wrench, Palette, Check, Zap, ShieldCheck } from 'lucide-react';
import { VehicleUpgrades } from '../game/types';
import { PAINT_OPTIONS } from '../game/GameManager';

interface ShopModalProps {
  money: number;
  upgrades: VehicleUpgrades;
  onBuyUpgrade: (upgradeKey: keyof VehicleUpgrades, cost: number) => boolean;
  onSelectPaint: (index: number, cost: number) => boolean;
  onClose: () => void;
}

interface UpgradeItemDef {
  key: keyof VehicleUpgrades;
  title: string;
  icon: string;
  maxLevel: number;
  levels: {
    level: number;
    name: string;
    cost: number;
    benefit: string;
  }[];
}

const UPGRADES_LIST: UpgradeItemDef[] = [
  {
    key: 'bladeLevel',
    title: 'Plow Blade Width',
    icon: '🚜',
    maxLevel: 5,
    levels: [
      { level: 1, name: 'Standard 2.4m Blade', cost: 0, benefit: 'Base snow clearance width' },
      { level: 2, name: 'Extended 2.8m Blade', cost: 180, benefit: '+17% wider snow clearing swath' },
      { level: 3, name: 'Hydraulic Wing Extensions', cost: 380, benefit: '3.3m swath + angled snow deflectors' },
      { level: 4, name: 'Highway V-Plow Scoop', cost: 650, benefit: '3.8m heavy swath + high snow spray' },
      { level: 5, name: 'Titan Avalanche Plow', cost: 1100, benefit: '4.3m giant swath clears full lanes in one pass' },
    ],
  },
  {
    key: 'engineLevel',
    title: 'Engine Power & Speed',
    icon: '⚡',
    maxLevel: 5,
    levels: [
      { level: 1, name: 'Stock 300 HP V8', cost: 0, benefit: 'Top speed ~47 km/h' },
      { level: 2, name: 'High-Torque Camshaft', cost: 150, benefit: 'Top speed ~58 km/h + faster launch' },
      { level: 3, name: 'Turbo Diesel Injectors', cost: 350, benefit: 'Top speed ~70 km/h + high torque' },
      { level: 4, name: 'Twin-Scroll Supercharger', cost: 600, benefit: 'Top speed ~82 km/h' },
      { level: 5, name: 'Snowstorm Beast V8', cost: 950, benefit: 'Top speed ~94 km/h with blazing acceleration' },
    ],
  },
  {
    key: 'tractionLevel',
    title: 'Studded Drift Tires',
    icon: '🛞',
    maxLevel: 5,
    levels: [
      { level: 1, name: 'All-Terrain Winter M+S', cost: 0, benefit: 'Base drift handling' },
      { level: 2, name: 'Steel Studded Grippers', cost: 120, benefit: 'Tighter drift control & quicker recovery' },
      { level: 3, name: 'Tungsten Carbide Spikes', cost: 280, benefit: 'Faster counter-steering & slide balance' },
      { level: 4, name: 'Pro Ice Drift Tread', cost: 520, benefit: '+25% drift combo points & slip angle' },
      { level: 5, name: 'Arctic Expedition Chains', cost: 850, benefit: 'Supreme drift mastery and instant snap recovery' },
    ],
  },
  {
    key: 'saltSpreaderLevel',
    title: 'Rear Salt Spreader',
    icon: '🧂',
    maxLevel: 4,
    levels: [
      { level: 0, name: 'Not Installed', cost: 0, benefit: 'No trailing de-icer' },
      { level: 1, name: 'Gravity Salt Chute', cost: 200, benefit: 'Automatically clears 1.5m snow path behind truck' },
      { level: 2, name: 'High-Speed Spinner Disk', cost: 420, benefit: 'Spreads 2.2m de-icing swath' },
      { level: 3, name: 'Dual Rotary Spreaders', cost: 700, benefit: 'Spreads 2.8m de-icing swath' },
      { level: 4, name: 'Thermal Brine Cannon', cost: 1050, benefit: 'Clears 3.4m trailing snow path continuously' },
    ],
  },
  {
    key: 'nitroBoostLevel',
    title: 'Nitro Turbo Boost',
    icon: '🔥',
    maxLevel: 3,
    levels: [
      { level: 0, name: 'Not Installed', cost: 0, benefit: 'No nitro boost' },
      { level: 1, name: 'Nitrous Tank (Shift key)', cost: 300, benefit: '+35% speed boost & snow blasting power' },
      { level: 2, name: 'Dual Stage Injection', cost: 550, benefit: '+45% speed boost + faster tank recharge' },
      { level: 3, name: 'Overdrive Cryo-Boost', cost: 900, benefit: '+55% blazing rocket charge through snowdrifts' },
    ],
  },
];

export const ShopModal: React.FC<ShopModalProps> = ({
  money,
  upgrades,
  onBuyUpgrade,
  onSelectPaint,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'upgrades' | 'paint'>('upgrades');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-none">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Wrench className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-white font-heading tracking-wide flex items-center gap-2">
                Klaus&apos;s Snow & Garage
              </h2>
              <p className="text-xs text-slate-400">Tweak your rig for supreme drift control and rapid snow clearing</p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="bg-slate-950 px-3.5 py-1.5 rounded-xl border border-slate-800 flex items-center gap-1.5 font-heading">
              <span className="text-amber-400">🪙</span>
              <span className="font-extrabold text-amber-300 text-sm tabular-nums">
                ${money.toLocaleString()}
              </span>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Selector */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-6">
          <button
            onClick={() => setActiveTab('upgrades')}
            className={`py-3 px-4 font-bold text-xs uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all font-heading ${
              activeTab === 'upgrades'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="w-4 h-4" />
            Vehicle Upgrades
          </button>
          <button
            onClick={() => setActiveTab('paint')}
            className={`py-3 px-4 font-bold text-xs uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all font-heading ${
              activeTab === 'paint'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="w-4 h-4" />
            Custom Paint Shop
          </button>
        </div>

        {/* Modal Content Scrollable */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {activeTab === 'upgrades' ? (
            UPGRADES_LIST.map((item) => {
              const currentLevel = upgrades[item.key] as number;
              const isMaxed = currentLevel >= item.maxLevel;
              const nextTier = item.levels.find((l) => l.level === currentLevel + 1);
              const currentTier = item.levels.find((l) => l.level === currentLevel) || item.levels[0];

              return (
                <div
                  key={item.key}
                  className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <span className="text-2xl p-2 rounded-xl bg-slate-900 border border-slate-800">
                      {item.icon}
                    </span>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-white text-sm font-heading">{item.title}</span>
                        {/* Level pip indicators */}
                        <div className="flex gap-1 ml-1">
                          {Array.from({ length: item.maxLevel }).map((_, i) => (
                            <div
                              key={i}
                              className={`w-2.5 h-1.5 rounded-full ${
                                i < currentLevel ? 'bg-amber-400' : 'bg-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <div className="text-xs text-slate-300 font-medium">
                        Current:{' '}
                        <span className="text-amber-300 font-semibold">{currentTier.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {isMaxed
                          ? 'Fully upgraded to maximum performance!'
                          : `Next: ${nextTier?.benefit}`}
                      </div>
                    </div>
                  </div>

                  {/* Buy / Maxed Button */}
                  <div className="sm:self-center shrink-0">
                    {isMaxed ? (
                      <span className="px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" /> MAX LEVEL
                      </span>
                    ) : (
                      <button
                        onClick={() => {
                          if (nextTier) {
                            onBuyUpgrade(item.key, nextTier.cost);
                          }
                        }}
                        disabled={!nextTier || money < nextTier.cost}
                        className={`px-5 py-2.5 rounded-xl font-heading font-extrabold text-xs flex items-center gap-2 transition-all shadow-md ${
                          nextTier && money >= nextTier.cost
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 active:scale-95'
                            : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
                        }`}
                      >
                        UPGRADE
                        <span className="font-mono text-xs">
                          ${nextTier?.cost.toLocaleString()}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {PAINT_OPTIONS.map((paint, idx) => {
                const isSelected = upgrades.paintIndex === idx;
                const canAfford = money >= paint.cost;

                return (
                  <div
                    key={paint.name}
                    className={`p-4 rounded-2xl border transition-all ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400/40'
                        : 'bg-slate-950/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <div
                        className="w-8 h-8 rounded-xl shadow-md border border-white/20"
                        style={{ backgroundColor: paint.bodyColor }}
                      />
                      <div>
                        <div className="font-heading font-bold text-white text-sm">{paint.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {paint.cost === 0 ? 'Stock Color' : `$${paint.cost}`}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => onSelectPaint(idx, paint.cost)}
                      disabled={isSelected || (!isSelected && paint.cost > 0 && !canAfford)}
                      className={`w-full py-2 px-3 rounded-xl font-heading font-bold text-xs flex items-center justify-center gap-1.5 transition-all ${
                        isSelected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : canAfford || paint.cost === 0
                          ? 'bg-slate-800 hover:bg-slate-700 text-white'
                          : 'bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed'
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <Check className="w-3.5 h-3.5" /> APPLIED
                        </>
                      ) : paint.cost === 0 ? (
                        'SELECT'
                      ) : (
                        `BUY & APPLY ($${paint.cost})`
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex justify-between items-center text-xs text-slate-400">
          <span>Snowplow performance updates immediately in game.</span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold font-heading"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
};
