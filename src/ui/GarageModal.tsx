import React, { useMemo, useState } from 'react';
import {
  ArrowLeft, Check, Lock, Truck, Wrench, Palette, Package, Building2,
  Anchor, Link2, Lightbulb, Stethoscope, Snowflake, ShieldCheck,
} from 'lucide-react';
import { BaseUpgradeKey, EquipmentId, SaveDataV2, UpgradeKey, VehicleId } from '../game/types';
import {
  BASE_UPGRADE_LIST, EQUIPMENT_LIST, EQUIPMENT_MAP, getUpgradeCost,
  PAINT_OPTIONS, UPGRADE_META, VEHICLE_LIST,
} from '../game/vehicles';
import { computeLoadoutStats, getEquipSlots } from '../game/progression';
import { VehicleShowcase } from './VehicleShowcase';
import { Kicker, Rule, TextAction, UI, useLocale } from './scene';
import { t } from '../i18n';
import type { I18nKey } from '../i18n';

export type GarageTab = 'vehicles' | 'upgrades' | 'equipment' | 'paint' | 'base';

interface GarageModalProps {
  save: SaveDataV2;
  initialTab?: GarageTab;
  onSelectVehicle: (id: VehicleId) => void;
  onUnlockVehicle: (id: VehicleId) => void;
  onBuyUpgrade: (vid: VehicleId, key: UpgradeKey) => void;
  onSelectPaint: (vid: VehicleId, paintIdx: number) => void;
  onBuyEquipment: (id: EquipmentId) => void;
  onToggleEquipment: (id: EquipmentId) => void;
  onBuyBase: (key: BaseUpgradeKey) => void;
  onBack: () => void;
}

const EQ_ICON: Record<EquipmentId, React.ReactNode> = {
  heavy_winch: <Anchor className="w-4 h-4" />,
  snow_chains: <Snowflake className="w-4 h-4" />,
  tow_strap: <Link2 className="w-4 h-4" />,
  search_light: <Lightbulb className="w-4 h-4" />,
  repair_kit: <Wrench className="w-4 h-4" />,
  medical_kit: <Stethoscope className="w-4 h-4" />,
};
const PATTERN_KEY: Record<string, I18nKey> = {
  stripe: 'garage.pattern.stripe',
  split: 'garage.pattern.split',
  chevron: 'garage.pattern.chevron',
  checker: 'garage.pattern.checker',
  clean: 'garage.pattern.clean',
};

/**
 * Skeleton F — 3D showcase on top, bare row list below.
 * v11 art pass: the vehicle name + 4-stat readout moved OUT of the turntable canvas into their own
 * strip (no more text sitting on the glow rings); 20 px safe margin shared by header / strip / tabs / list;
 * 3-step type scale (kicker 10 / secondary 12 / title 15 / display 22).
 */
export const GarageModal: React.FC<GarageModalProps> = ({
  save, initialTab = 'vehicles', onSelectVehicle, onUnlockVehicle, onBuyUpgrade, onSelectPaint,
  onBuyEquipment, onToggleEquipment, onBuyBase, onBack,
}) => {
  const [tab, setTab] = useState<GarageTab>(initialTab);
  const loc = useLocale(); // v15 P11 — subscribe so data-layer en* fields re-render on locale switch
  const en = loc === 'en';
  const [focusEq, setFocusEq] = useState<EquipmentId>(() => (save.equippedEquipment[0] || save.ownedEquipment[0] || 'heavy_winch') as EquipmentId);
  const currentId = save.selectedVehicleId;
  const currentUp = save.vehicleUpgrades[currentId];
  const slots = getEquipSlots(save);
  const stats = useMemo(() => computeLoadoutStats(currentId, save), [currentId, save]);
  const vdef = VEHICLE_LIST.find((v) => v.id === currentId)!;
  const focusEqDef = EQUIPMENT_MAP[focusEq];

  const tabs: { id: GarageTab; label: string; icon: React.ReactNode }[] = [
    { id: 'vehicles', label: t('garage.vehicles'), icon: <Truck className="w-3.5 h-3.5" /> },
    { id: 'upgrades', label: t('garage.upgrades'), icon: <Wrench className="w-3.5 h-3.5" /> },
    { id: 'equipment', label: t('garage.equipment'), icon: <Package className="w-3.5 h-3.5" /> },
    { id: 'paint', label: t('garage.paint'), icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'base', label: t('garage.base'), icon: <Building2 className="w-3.5 h-3.5" /> },
  ];

  const statsLine: [string, string][] = [
    [t('garage.speed'), `${Math.round(stats.maxSpeed * 3.6)}`],
    [t('garage.grip'), `${Math.round(stats.gripSnow * 100)}%`],
    [t('garage.winch'), `${stats.winchForce.toFixed(2)}t`],
    [t('garage.durability'), `${stats.maxHealth}`],
  ];

  const displayTitle = tab === 'equipment'
    ? (en ? focusEqDef?.enName ?? focusEqDef?.name : focusEqDef?.name)
    : (en ? vdef.enName : vdef.name);
  const displayRole = tab === 'equipment'
    ? (en ? focusEqDef?.enRole ?? focusEqDef?.role : focusEqDef?.role)
    : (en ? vdef.enRole ?? vdef.role : vdef.role);
  const displayKicker = tab === 'equipment' ? 'EQUIPMENT' : tab === 'base' ? 'RESCUE BASE' : 'ACTIVE RIG';
  const eqInstalled = save.equippedEquipment.includes(focusEq);
  const eqOwned = save.ownedEquipment.includes(focusEq);

  const Row: React.FC<{ on?: boolean; onClick?: () => void; children: React.ReactNode; className?: string; disabled?: boolean }> = ({ on, onClick, children, className = '', disabled }) => (
    <div
      onClick={disabled ? undefined : onClick}
      className={`relative flex items-center justify-between gap-3 min-h-[62px] pl-3 pr-0 ${onClick && !disabled ? 'cursor-pointer active:bg-white/10' : ''} ${className}`}
      style={{ borderBottom: '1px solid rgba(255,255,255,.10)', background: on ? 'rgba(255,255,255,.07)' : 'transparent' }}
    >
      {on && <span className="absolute left-0 top-2 bottom-2 w-[3px]" style={{ background: UI.orange }} />}
      {children}
    </div>
  );

  const Bar: React.FC<{ n: number; v: number; color?: string }> = ({ n, v, color }) => (
    <span className="inline-flex items-center gap-[3px]">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="w-3.5 h-[3px]" style={{ background: i < v ? color || UI.orange : 'rgba(255,255,255,.18)' }} />
      ))}
    </span>
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col sr-root">
      {/* Header over showcase */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-4 pb-1 sr-safe-top">
        <TextAction onClick={onBack} className="!text-white"><ArrowLeft className="w-4 h-4" /> {t('ui.back')}</TextAction>
        <span className="pr-1 text-[12px] font-black sr-num" style={{ color: UI.amber }}>{save.coins.toLocaleString()} {t('ui.coins')}</span>
      </div>

      {/* 3D Showcase — clean canvas: no text or numbers drawn over the turntable rings */}
      <div className="relative w-full h-[41vh] min-h-[236px] max-h-[370px] shrink-0" style={{ background: 'radial-gradient(120% 90% at 50% 38%, #14233a 0%, #0B1420 72%)' }}>
        {tab === 'equipment' ? (
          <VehicleShowcase mode="equipment" equipmentId={focusEq} installed={eqInstalled} />
        ) : (
          <VehicleShowcase mode="vehicle" vehicleId={currentId} upgrades={currentUp} equipped={save.equippedEquipment} />
        )}
      </div>

      {/* Identity + stat strip (own block under the canvas) */}
      <div className="shrink-0 px-5 pt-1 pb-3">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <Kicker color={UI.orange}>{displayKicker}</Kicker>
            <div className="mt-0.5 text-[22px] leading-tight font-black truncate">{displayTitle}</div>
          </div>
          <div className="shrink-0 pb-0.5 text-[12px] font-semibold truncate max-w-[46%] text-right" style={{ color: UI.dim }}>{displayRole}</div>
        </div>
        {tab === 'equipment' ? (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{t('garage.slots')}</div>
              <div className="mt-1 text-[15px] leading-none font-black sr-num">{save.equippedEquipment.length} / {slots}</div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{t('garage.status')}</div>
              <div className="mt-1 text-[15px] leading-none font-black" style={{ color: eqInstalled ? UI.green : eqOwned ? UI.text : UI.amber }}>
                {eqInstalled ? t('garage.installed') : eqOwned ? t('garage.notInstalled') : t('garage.notOwned')}
              </div>
            </div>
          </div>
        ) : tab === 'base' ? null : (
          <div className="mt-3 grid grid-cols-4 gap-2">
            {statsLine.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <div className="text-[10px] font-bold tracking-wider" style={{ color: UI.faint }}>{k}</div>
                <div className="mt-1 text-[15px] leading-none font-black sr-num">{v}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Tabs — bare underline strip */}
      <div className="flex gap-5 px-5 shrink-0 overflow-x-auto no-scrollbar">
        {tabs.map((tb) => {
          const on = tab === tb.id;
          return (
            <button key={tb.id} onClick={() => setTab(tb.id)} className="relative pb-2 min-h-[44px] shrink-0 inline-flex items-center gap-1.5 text-[12.5px] font-bold active:opacity-60" style={{ color: on ? UI.text : UI.faint }}>
              {tb.icon} {tb.label}
              {on && <span className="absolute left-0 right-0 bottom-0 h-[2px]" style={{ background: UI.orange }} />}
            </button>
          );
        })}
      </div>
      <div className="px-5 shrink-0"><Rule /></div>

      {/* List */}
      <div className="flex-1 overflow-y-auto no-scrollbar pb-6">
        <div className="max-w-md w-full mx-auto px-5">
          {tab === 'vehicles' && VEHICLE_LIST.map((v) => {
            const unlocked = save.unlockedVehicles.includes(v.id);
            const selected = currentId === v.id;
            const canBuy = save.coins >= v.unlockCost;
            const vs = computeLoadoutStats(v.id, save);
            return (
              <Row key={v.id} on={selected} onClick={() => unlocked && onSelectVehicle(v.id)} disabled={!unlocked}>
                <div className="min-w-0 py-2.5">
                  <div className="text-[15px] leading-tight font-black flex items-center gap-2">
                    <Truck className="w-4 h-4 shrink-0" style={{ color: UI.dim }} />
                    <span className="truncate">{en ? v.enName : v.name}</span>
                    {selected && <span className="text-[10px] font-black shrink-0" style={{ color: UI.orange }}>{t('garage.onDuty')}</span>}
                  </div>
                  <div className="mt-0.5 text-[12px] font-semibold truncate" style={{ color: UI.dim }}>{en ? v.enRole ?? v.role : v.role}</div>
                  <div className="mt-1 text-[11px] font-semibold sr-num truncate" style={{ color: UI.faint }}>
                    {t('garage.statLine', { speed: Math.round(vs.maxSpeed * 3.6), winch: vs.winchForce.toFixed(2), pass: v.passengerCapacity, cargo: v.cargoCapacity })}
                  </div>
                </div>
                {unlocked ? (
                  <span className="text-[13px] font-black shrink-0" style={{ color: selected ? UI.green : UI.text }}>{selected ? t('garage.current') : t('garage.drive')}</span>
                ) : (
                  <button
                    onClick={(e) => { e.stopPropagation(); onUnlockVehicle(v.id); }}
                    disabled={!canBuy}
                    className="min-h-[44px] px-2 inline-flex items-center gap-1 text-[13px] font-black shrink-0 active:opacity-60"
                    style={{ color: canBuy ? UI.orange : UI.faint }}
                  >
                    <Lock className="w-3.5 h-3.5" /> {v.unlockCost}
                  </button>
                )}
              </Row>
            );
          })}

          {tab === 'upgrades' && UPGRADE_META.map((u) => {
            const lv = currentUp[u.key];
            const maxed = lv >= 5;
            const cost = getUpgradeCost(u.baseCost, u.step, lv);
            const canBuy = save.coins >= cost;
            return (
              <Row key={u.key}>
                <div className="min-w-0 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-black">{en ? u.enName : u.name}</span>
                    <Bar n={5} v={lv} />
                  </div>
                  <div className="mt-0.5 text-[12px] leading-snug truncate" style={{ color: UI.dim }}>{en ? u.enDesc : u.desc}</div>
                </div>
                {maxed ? (
                  <span className="text-[13px] font-black shrink-0" style={{ color: UI.green }}>{t('garage.maxed')}</span>
                ) : (
                  <button onClick={() => onBuyUpgrade(currentId, u.key)} disabled={!canBuy} className="min-h-[44px] px-1 text-[13px] font-black shrink-0 sr-num active:opacity-60" style={{ color: canBuy ? UI.orange : UI.faint }}>
                    {t('garage.upgradeCost', { n: cost })}
                  </button>
                )}
              </Row>
            );
          })}

          {tab === 'equipment' && (
            <>
              {EQUIPMENT_LIST.map((eq) => {
                const owned = save.ownedEquipment.includes(eq.id);
                const on = save.equippedEquipment.includes(eq.id);
                const focused = focusEq === eq.id;
                return (
                  <Row key={eq.id} on={focused} onClick={() => setFocusEq(eq.id)}>
                    <div className="flex items-center gap-3 min-w-0 py-2.5">
                      <span style={{ color: on ? UI.green : owned ? UI.text : UI.faint }}>{EQ_ICON[eq.id]}</span>
                      <div className="min-w-0">
                        <div className="text-[15px] leading-tight font-black truncate">{en ? eq.enName : eq.name}</div>
                        <div className="mt-0.5 text-[12px] truncate" style={{ color: UI.dim }}>{en ? eq.enRole ?? eq.role : eq.role}</div>
                      </div>
                    </div>
                    <span className="text-[12px] font-black shrink-0 sr-num" style={{ color: on ? UI.green : owned ? UI.dim : UI.amber }}>
                      {on ? t('garage.equipped') : owned ? t('garage.owned') : eq.cost}
                    </span>
                  </Row>
                );
              })}
              {(() => {
                const eq = EQUIPMENT_MAP[focusEq];
                const owned = save.ownedEquipment.includes(focusEq);
                const on = save.equippedEquipment.includes(focusEq);
                const canBuy = save.coins >= eq.cost;
                const slotsFull = !on && save.equippedEquipment.length >= slots;
                return (
                  <div className="pt-3 pb-5">
                    <div className="text-[12.5px] leading-relaxed" style={{ color: UI.dim }}>{en ? eq.enEffectText ?? eq.effectText : eq.effectText}</div>
                    {!owned ? (
                      <button onClick={() => onBuyEquipment(focusEq)} disabled={!canBuy} className="mt-3 w-full min-h-[48px] text-[14px] font-extrabold active:opacity-70" style={{ background: canBuy ? UI.orange : 'rgba(255,255,255,.08)', color: canBuy ? UI.bg : UI.faint }}>
                        {t('garage.buy', { name: en ? eq.enName : eq.name, n: eq.cost })}
                      </button>
                    ) : (
                      <button onClick={() => onToggleEquipment(focusEq)} disabled={!on && slotsFull} className="mt-3 w-full min-h-[48px] text-[14px] font-extrabold active:opacity-70" style={{ border: on ? '1px solid rgba(255,255,255,.24)' : 'none', background: on || slotsFull ? 'transparent' : UI.green, color: on ? UI.text : slotsFull ? UI.faint : UI.bg }}>
                        {on ? t('garage.unequip') : slotsFull ? t('garage.slotsFull') : t('garage.equipToVehicle')}
                      </button>
                    )}
                  </div>
                );
              })()}
            </>
          )}

          {tab === 'paint' && PAINT_OPTIONS.map((p, idx) => {
            const selected = currentUp.paintIndex === idx;
            const canBuy = p.cost === 0 || save.coins >= p.cost;
            return (
              <Row key={p.name} on={selected} onClick={() => onSelectPaint(currentId, idx)} disabled={!selected && !canBuy}>
                <div className="flex items-center gap-3 min-w-0 py-2.5">
                  <span className="sr-img w-10 h-10 shrink-0 relative" style={{ backgroundColor: p.bodyColor, border: '1px solid rgba(255,255,255,.25)' }}>
                    <span className="absolute bottom-0 left-0 right-0 h-3" style={{ backgroundColor: p.patternColor }} />
                    <span className="absolute top-1 right-1 w-2.5 h-2.5" style={{ backgroundColor: p.accentColor }} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[15px] leading-tight font-black truncate">{en ? p.enName ?? p.name : p.name}</div>
                    <div className="mt-0.5 text-[12px] truncate" style={{ color: UI.dim }}>{t(PATTERN_KEY[p.pattern] ?? 'garage.pattern.clean')} · {p.cost === 0 ? t('garage.free') : t('garage.coins', { n: p.cost })}</div>
                  </div>
                </div>
                <span className="text-[12px] font-bold shrink-0 inline-flex items-center gap-1" style={{ color: selected ? UI.green : canBuy ? UI.amber : UI.faint }}>
                  {selected ? <><Check className="w-3.5 h-3.5" /> {t('garage.inUse')}</> : canBuy ? t('garage.tapToPaint') : t('garage.notEnoughCoins')}
                </span>
              </Row>
            );
          })}

          {tab === 'base' && BASE_UPGRADE_LIST.map((b) => {
            const lv = save.baseUpgrades[b.key];
            const maxed = lv >= 3;
            const cost = getUpgradeCost(b.baseCost, b.step, lv);
            const canBuy = save.coins >= cost;
            return (
              <Row key={b.key}>
                <div className="min-w-0 py-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: UI.dim }} />
                    <span className="text-[15px] font-black">{en ? b.enName ?? b.name : b.name}</span>
                    <Bar n={3} v={lv} color={UI.green} />
                  </div>
                  <div className="mt-0.5 text-[12px] leading-snug" style={{ color: UI.dim }}>
                    {en ? b.enRole ?? b.role : b.role} · <span style={{ color: UI.text, fontWeight: 700 }}>{en ? (b.enEffectText ?? b.effectText)(lv) : b.effectText(lv)}</span>
                    {!maxed && <span style={{ color: UI.faint }}> → {en ? (b.enEffectText ?? b.effectText)(lv + 1) : b.effectText(lv + 1)}</span>}
                  </div>
                </div>
                {maxed ? (
                  <span className="text-[13px] font-black shrink-0" style={{ color: UI.green }}>{t('garage.maxed')}</span>
                ) : (
                  <button onClick={() => onBuyBase(b.key)} disabled={!canBuy} className="min-h-[44px] px-1 text-[13px] font-black shrink-0 sr-num active:opacity-60" style={{ color: canBuy ? UI.orange : UI.faint }}>
                    {t('garage.upgradeCost', { n: cost })}
                  </button>
                )}
              </Row>
            );
          })}
        </div>
      </div>
    </div>
  );
};