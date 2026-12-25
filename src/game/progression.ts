import {
  EquipmentId,
  LevelDefinition,
  SaveDataV2,
  UpgradeKey,
  VehicleDefinition,
  VehicleId,
  VehicleUpgrades,
} from './types';
import { VEHICLE_MAP, EQUIPMENT_MAP } from './vehicles';
import { getLocale } from '../i18n';
import { tr } from '../i18n/gameText';

export interface EffectiveVehicleStats {
  def: VehicleDefinition;
  maxSpeed: number;
  reverseSpeed: number;
  accel: number;
  turnRate: number;
  gripAsphalt: number;
  gripSnow: number;
  gripIce: number;
  deepSnowPenalty: number;
  plowWidth: number;
  plowPower: number;
  winchForce: number;
  winchMaxLen: number;
  maxHealth: number;
  damageMultiplier: number;
  rescueSpeedMult: number;     // how fast people are treated
  coinBonusMult: number;
  xpBonusMult: number;
  searchLightMult: number;     // headlight boost
  repairCharges: number;       // in-mission repairs available
  equipped: EquipmentId[];
  // === v10 effective driving-physics parameters (vehicle def + upgrades) ===
  maxSteerAngle: number;
  steerRate: number;
  steerReturnRate: number;
  steerMaxRate: number;
  highSpeedSteerFalloff: number;
  wheelbase: number;
  wheelTrack: number;
  comHeight: number;
  brakePower: number;
  lowSpeedTorque: number;
  rollOmega: number;
  rollZeta: number;
  rollStiffness: number;
  flipLimit: number;
  suspensionTravel: number;
  suspensionStiffness: number;
  pivotRate: number;
  throttleResponse: number;
  rollStabilityAssist: number; // antiSlip ESC: <1 scales lateral-load roll torque
  engineLevel: number;
  tiresLevel: number;
  antiSlipLevel: number;
}

export function getEquipSlots(save: SaveDataV2): number {
  return Math.max(1, Math.min(3, save.baseUpgrades?.garageBay ?? 1));
}

/** The single source of truth for "what can my vehicle actually do" */
export function computeLoadoutStats(vehicleId: VehicleId, save: SaveDataV2): EffectiveVehicleStats {
  const def = VEHICLE_MAP[vehicleId];
  const up: VehicleUpgrades = save.vehicleUpgrades[vehicleId] || {
    engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0,
  };
  const slots = getEquipSlots(save);
  const equipped = (save.equippedEquipment || []).filter((e) => (save.ownedEquipment || []).includes(e)).slice(0, slots);
  const eq = new Set<EquipmentId>(equipped);
  const base = save.baseUpgrades || { garageBay: 1, medicalStation: 1, suppliesDepot: 1 };

  const hasHeavyWinch = eq.has('heavy_winch');
  const hasChains = eq.has('snow_chains');
  const hasStrap = eq.has('tow_strap');
  const hasLight = eq.has('search_light');
  const hasRepair = eq.has('repair_kit');
  const hasMedical = eq.has('medical_kit');

  const winchLvBonus = 1 + (up.winch - 1) * 0.22;
  const winchForce = def.winchForce * winchLvBonus * (hasHeavyWinch ? 1.3 : 1.0) * (hasStrap ? 1.05 : 1.0);
  const winchMaxLen = def.winchMaxLen + (up.winch - 1) * 1.4 + (hasHeavyWinch ? 3.0 : 0) + (hasStrap ? 2.0 : 0);

  const tireLv = (key: UpgradeKey) => (up[key] - 1);
  const engLv = tireLv('engine');
  const tireUpLv = tireLv('tires');
  const antiLv = tireLv('antiSlip');

  return {
    def,
    maxSpeed: def.maxSpeed * (1 + engLv * 0.11),
    reverseSpeed: def.reverseSpeed * (1 + engLv * 0.08),
    accel: def.accel * (1 + engLv * 0.14),
    // v10: antiSlip no longer makes the steering twitchier (that was the wrong direction for a stability upgrade).
    turnRate: def.turnRate,
    gripAsphalt: Math.min(0.99, def.gripAsphalt + tireLv('tires') * 0.015 + (hasChains ? 0.02 : 0)),
    // v11 P5 balance: tyres give a stronger, readable snow-season gain (was +0.03 / -0.045 per level)
    gripSnow: Math.min(0.99, def.gripSnow + tireLv('tires') * 0.04 + (hasChains ? 0.05 : 0)),
    gripIce: Math.min(0.96, def.gripIce + tireLv('antiSlip') * 0.065 + (hasChains ? 0.18 : 0)),
    deepSnowPenalty: Math.max(0.02, def.deepSnowPenalty - tireLv('tires') * 0.06 - (hasChains ? 0.02 : 0)),
    plowWidth: def.plowWidth + tireLv('blade') * 0.42,
    plowPower: def.plowPower * (1 + tireLv('blade') * 0.22),
    winchForce,
    winchMaxLen,
    maxHealth: def.maxHealth + (base.garageBay - 1) * 10,
    damageMultiplier: hasRepair ? 0.85 : 1.0,
    rescueSpeedMult: (hasMedical ? 1.45 : 1.0) * (1 + (base.medicalStation - 1) * 0.3),
    coinBonusMult: 1 + (base.suppliesDepot - 1) * 0.1,
    xpBonusMult: 1.0,
    searchLightMult: hasLight ? 1.6 : 1.0,
    repairCharges: hasRepair ? 2 : 0,
    equipped,
    // === v10 real driving physics ===
    // steering: tyres upgrade slightly sharpens turn-in; engine doesn't change steering geometry
    maxSteerAngle: def.maxSteerAngle,
    steerRate: def.steerRate * (1 + tireUpLv * 0.035),
    steerReturnRate: def.steerReturnRate * (1 + tireUpLv * 0.03),
    steerMaxRate: def.steerMaxRate * (1 + tireUpLv * 0.03),
    highSpeedSteerFalloff: def.highSpeedSteerFalloff,
    wheelbase: def.wheelbase,
    wheelTrack: def.wheelTrack,
    comHeight: def.comHeight,
    // v11 P5 balance: tyres now also carry braking bite (tread contact); antiSlip carries ABS authority
    brakePower: def.brakePower * (1 + antiLv * 0.09 + tireUpLv * 0.09),
    // engine: low-end torque for towing / climbing out of deep snow
    lowSpeedTorque: def.lowSpeedTorque * (1 + engLv * 0.08),
    rollOmega: def.rollOmega,
    rollZeta: def.rollZeta * (1 + antiLv * 0.06),
    // tyres upgrade = wider/better rubber → more roll stiffness; antiSlip = ESC torque shaping
    rollStiffness: def.rollStiffness * (1 + tireUpLv * 0.05),
    flipLimit: def.flipLimit,
    suspensionTravel: def.suspensionTravel,
    suspensionStiffness: def.suspensionStiffness * (1 + tireUpLv * 0.05),
    pivotRate: def.pivotRate,
    throttleResponse: def.throttleResponse * (1 + engLv * 0.06),
    rollStabilityAssist: 1 / (1 + antiLv * 0.16),
    engineLevel: up.engine,
    tiresLevel: up.tires,
    antiSlipLevel: up.antiSlip,
  };
}

export interface ReadinessResult {
  verdict: 'ready' | 'risky' | 'underpowered' | 'none';
  /** Hard blockers: level cannot reasonably be cleared with the current loadout */
  blockers: string[];
  /** Soft warnings */
  warnings: string[];
  /** What to do about it */
  advice: string[];
}

/**
 * Compare the player's real loadout stats against a level's requirements.
 * Used both before entering a level (shows badge + advice) and after a failure.
 */
export function evaluateReadiness(level: LevelDefinition, save: SaveDataV2, vehicleId?: VehicleId): ReadinessResult {
  const vid = vehicleId || save.selectedVehicleId;
  const stats = computeLoadoutStats(vid, save);
  const req = level.requirements;
  if (!req) return { verdict: 'ready', blockers: [], warnings: [], advice: [] };

  // v15 P11 — 准备度文案按当前语言生成（中文默认；英文模式输出英文）
  const en = getLocale() === 'en';
  const vName = (id: VehicleId) => (en ? VEHICLE_MAP[id].enName || VEHICLE_MAP[id].name : VEHICLE_MAP[id].name);
  const blockers: string[] = [];
  const warnings: string[] = [];
  const advice: string[] = [];
  const eq = new Set(stats.equipped);

  if (req.requiredVehicle && req.requiredVehicle !== vid) {
    blockers.push(en ? `Required vehicle: ${vName(req.requiredVehicle)}` : `本关指定车辆：${vName(req.requiredVehicle)}`);
  }
  if (req.minWinchForce !== undefined && stats.winchForce + 0.01 < req.minWinchForce) {
    blockers.push(en
      ? `Not enough pull: ${stats.winchForce.toFixed(2)} t now, ${req.minWinchForce.toFixed(2)} t required`
      : `牵引力不足：当前 ${stats.winchForce.toFixed(2)}t，需要 ${req.minWinchForce.toFixed(2)}t`);
  }
  if (req.minGripIce !== undefined && stats.gripIce + 0.005 < req.minGripIce) {
    blockers.push(en
      ? `Not enough ice grip: ${(stats.gripIce * 100).toFixed(0)}% now, ${(req.minGripIce * 100).toFixed(0)}% required`
      : `冰面抓地不足：当前 ${(stats.gripIce * 100).toFixed(0)}%，需要 ${(req.minGripIce * 100).toFixed(0)}%`);
  }
  if (req.minDurability !== undefined && stats.maxHealth < req.minDurability) {
    blockers.push(en
      ? `Durability too low: ${stats.maxHealth} now, ${req.minDurability} required`
      : `车辆耐久不足：当前 ${stats.maxHealth}，需要 ${req.minDurability}`);
  }
  if (req.maxDeepSnowPenalty !== undefined && stats.deepSnowPenalty > req.maxDeepSnowPenalty + 0.005) {
    blockers.push(en
      ? `Deep-snow handling too low: ${(stats.deepSnowPenalty * 100).toFixed(0)}% drag now, need ≤ ${(req.maxDeepSnowPenalty * 100).toFixed(0)}%`
      : `深雪通过性不足：当前雪阻 ${(stats.deepSnowPenalty * 100).toFixed(0)}%，需要 ≤ ${(req.maxDeepSnowPenalty * 100).toFixed(0)}%`);
  }
  if (req.minPassengerCapacity !== undefined && stats.def.passengerCapacity < req.minPassengerCapacity) {
    blockers.push(en
      ? `Not enough seats: ${vName(vid)} carries ${stats.def.passengerCapacity}, needs ${req.minPassengerCapacity}`
      : `载员不足：${stats.def.name} 只能载 ${stats.def.passengerCapacity} 人，需要 ${req.minPassengerCapacity} 人`);
  }
  if (req.minCargoCapacity !== undefined && stats.def.cargoCapacity < req.minCargoCapacity) {
    blockers.push(en
      ? `Not enough cargo space: ${vName(vid)} holds ${stats.def.cargoCapacity} load(s), needs ${req.minCargoCapacity}`
      : `载货不足：${stats.def.name} 只能装 ${stats.def.cargoCapacity} 批，需要 ${req.minCargoCapacity} 批`);
  }
  for (const need of req.requiredEquipment || []) {
    if (!eq.has(need)) {
      const eqDef = EQUIPMENT_MAP[need];
      const name = eqDef ? (en ? eqDef.enName || eqDef.name : eqDef.name) : need;
      blockers.push(en ? `Missing equipment: ${name}` : `缺少装备：${name}`);
    }
  }
  if (level.recommendedVehicle !== vid && blockers.length === 0) {
    warnings.push(en ? `Recommended vehicle: ${vName(level.recommendedVehicle)}` : `推荐车辆：${vName(level.recommendedVehicle)}`);
  }

  // req.advice 是关卡数据里的中文原文，英文模式交给 gameText 词典翻译
  if (blockers.length > 0) advice.push(...(req.advice || []).map((a) => (en ? tr(a) : a)));
  if (advice.length === 0 && blockers.length > 0) advice.push(en ? 'Head back to the garage to upgrade or swap equipment first' : '返回车库升级车辆或更换装备后再来');

  return {
    verdict: blockers.length > 0 ? 'underpowered' : warnings.length > 0 ? 'risky' : 'ready',
    blockers,
    warnings,
    advice,
  };
}

/** Concrete upgrade hints for the result screen when a mission fails */
export function getFailureAdvice(level: LevelDefinition, save: SaveDataV2, vehicleId?: VehicleId): string[] {
  const r = evaluateReadiness(level, save, vehicleId);
  if (r.blockers.length > 0) return r.advice;
  const en = getLocale() === 'en';
  const stats = computeLoadoutStats(vehicleId || save.selectedVehicleId, save);
  const tips: string[] = [];
  if (level.strandedVehicles?.some((v) => v.weight > stats.winchForce * 1.55)) {
    tips.push(en
      ? 'A vehicle is heavier than your current pull: upgrade the Hydraulic Winch or equip the Heavy Winch'
      : '有车辆超过当前牵引能力：升级液压绞盘或装备重型绞盘');
  }
  if (stats.repairCharges === 0 && level.threeStarMaxDamage <= 25) {
    tips.push(en
      ? 'Little room for damage here: the Repair Kit lets you fix the vehicle mid-run'
      : '本关容错低：装备维修工具组可在途中修复车辆');
  }
  if (!stats.equipped.includes('snow_chains') && (level.weather.includes('blizzard') || level.snowDepthMultiplier >= 1.2)) {
    tips.push(en
      ? 'Blizzard / deep snow is slippery: equip Snow Chains or upgrade Snow Tires'
      : '暴雪/深雪路况滑：装备防滑链或升级雪地轮胎');
  }
  return tips;
}

/** Highest level currently selectable (explicit opt-in only; missing field must never unlock everything) */
export function getEffectiveUnlockedLevel(save: SaveDataV2): number {
  return save.settings?.unlockAllLevels === true ? 20 : save.unlockedLevel;
}

/** Whether a level can be entered right now */
export function isLevelUnlocked(save: SaveDataV2, levelId: number): boolean {
  return levelId <= getEffectiveUnlockedLevel(save);
}