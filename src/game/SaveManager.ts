import {
  BaseUpgrades,
  EquipmentId,
  GameSettings,
  LevelResultRecord,
  SaveDataV2,
  VehicleId,
  VehicleUpgrades,
} from './types';
import { EQUIPMENT_LIST, VEHICLE_LIST } from './vehicles';

const SAVE_KEY = 'snow_rescue_sim_save_v2';
const BACKUP_KEY = 'snow_rescue_sim_save_backup';

const DEFAULT_UPGRADES: VehicleUpgrades = {
  engine: 1,
  tires: 1,
  blade: 1,
  winch: 1,
  antiSlip: 1,
  paintIndex: 0,
};

const DEFAULT_SETTINGS: GameSettings = {
  sfxVolume: 0.85,
  musicVolume: 0.45,
  ambientVolume: 0.55,
  sfxMuted: false,
  musicMuted: false,
  ambientMuted: false,
  cameraMode: 'chase',
  showMinimap: true,
  graphicsQuality: 'high',
  largeControls: true,
  unlockAllLevels: false,
  language: 'en',
  subtitles: 'on',
  skipBriefing: false,
};

export function createDefaultSave(): SaveDataV2 {
  return {
    schemaVersion: 4,
    coins: 220,
    xp: 0,
    unlockedVehicles: ['snowplow'],
    selectedVehicleId: 'snowplow',
    vehicleUpgrades: {
      snowplow: { ...DEFAULT_UPGRADES },
      tow_truck: { ...DEFAULT_UPGRADES, paintIndex: 2 },
      tracked_rover: { ...DEFAULT_UPGRADES, paintIndex: 1 },
      snowmobile: { ...DEFAULT_UPGRADES, paintIndex: 4 },
    },
    ownedEquipment: [],
    equippedEquipment: [],
    baseUpgrades: { garageBay: 1, medicalStation: 1, suppliesDepot: 1 },
    unlockedLevel: 1,
    levelResults: {},
    totalRescues: 0,
    totalSnowCleared: 0,
    settings: { ...DEFAULT_SETTINGS },
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.floor(val) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeUpgrades(raw: unknown, fallbackPaint = 0): VehicleUpgrades {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<VehicleUpgrades>;
  return {
    engine: clampInt(obj.engine, 1, 5, 1),
    tires: clampInt(obj.tires, 1, 5, 1),
    blade: clampInt(obj.blade, 1, 5, 1),
    winch: clampInt(obj.winch, 1, 5, 1),
    antiSlip: clampInt(obj.antiSlip, 1, 5, 1),
    paintIndex: clampInt(obj.paintIndex, 0, 7, fallbackPaint),
  };
}

function sanitizeSave(raw: unknown): SaveDataV2 {
  const base = createDefaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  const validVehicles = new Set<VehicleId>(VEHICLE_LIST.map((v) => v.id));
  const unlockedVehiclesRaw = Array.isArray(obj.unlockedVehicles) ? obj.unlockedVehicles : [];
  const unlockedVehicles = unlockedVehiclesRaw.filter(
    (v): v is VehicleId => typeof v === 'string' && validVehicles.has(v as VehicleId)
  );
  if (!unlockedVehicles.includes('snowplow')) unlockedVehicles.unshift('snowplow');

  const selectedVehicleId =
    typeof obj.selectedVehicleId === 'string' &&
    unlockedVehicles.includes(obj.selectedVehicleId as VehicleId)
      ? (obj.selectedVehicleId as VehicleId)
      : unlockedVehicles[0];

  const vuRaw = (obj.vehicleUpgrades && typeof obj.vehicleUpgrades === 'object'
    ? obj.vehicleUpgrades
    : {}) as Record<string, unknown>;
  const vehicleUpgrades: Record<VehicleId, VehicleUpgrades> = {
    snowplow: sanitizeUpgrades(vuRaw.snowplow, 0),
    tow_truck: sanitizeUpgrades(vuRaw.tow_truck, 2),
    tracked_rover: sanitizeUpgrades(vuRaw.tracked_rover, 1),
    snowmobile: sanitizeUpgrades(vuRaw.snowmobile, 4),
  };

  const lrRaw = (obj.levelResults && typeof obj.levelResults === 'object'
    ? obj.levelResults
    : {}) as Record<string, unknown>;
  const levelResults: Record<number, LevelResultRecord> = {};
  for (const [k, v] of Object.entries(lrRaw)) {
    const id = parseInt(k, 10);
    if (!Number.isFinite(id) || id < 1 || id > 20 || !v || typeof v !== 'object') continue;
    const rec = v as Partial<LevelResultRecord>;
    levelResults[id] = {
      completed: Boolean(rec.completed),
      stars: clampInt(rec.stars, 0, 3, 0),
      bestTimeSec: clampFloat(rec.bestTimeSec, 0, 9999, 0),
      bestDamagePct: clampFloat(rec.bestDamagePct, 0, 100, 0),
    };
  }

  const sRaw = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Partial<GameSettings>;
  // v9: only the 3D chase camera remains 鈥?every legacy cameraMode value migrates to 'chase'
  const cam = 'chase' as const;
  const qual =
    sRaw.graphicsQuality === 'high' || sRaw.graphicsQuality === 'medium' || sRaw.graphicsQuality === 'battery'
      ? sRaw.graphicsQuality
      : 'high';

  const settings: GameSettings = {
    sfxVolume: clampFloat(sRaw.sfxVolume, 0, 1, DEFAULT_SETTINGS.sfxVolume),
    musicVolume: clampFloat(sRaw.musicVolume, 0, 1, DEFAULT_SETTINGS.musicVolume),
    ambientVolume: clampFloat(sRaw.ambientVolume, 0, 1, DEFAULT_SETTINGS.ambientVolume),
    sfxMuted: Boolean(sRaw.sfxMuted),
    musicMuted: Boolean(sRaw.musicMuted),
    ambientMuted: Boolean(sRaw.ambientMuted),
    cameraMode: cam,
    showMinimap: sRaw.showMinimap !== false,
    graphicsQuality: qual,
    largeControls: sRaw.largeControls !== false,
    unlockAllLevels: sRaw.unlockAllLevels === true,
    language: sRaw.language === 'zh' ? 'zh' : 'en',
    subtitles: sRaw.subtitles === 'off' || sRaw.subtitles === 'auto' ? sRaw.subtitles : 'on',
      skipBriefing: sRaw.skipBriefing === true,
  };

  const validEquip = new Set<string>(EQUIPMENT_LIST.map((e) => e.id));
  const ownedRaw = Array.isArray(obj.ownedEquipment) ? obj.ownedEquipment : [];
  const ownedEquipment = Array.from(
    new Set(ownedRaw.filter((e): e is EquipmentId => typeof e === 'string' && validEquip.has(e)))
  );
  const buRaw = (obj.baseUpgrades && typeof obj.baseUpgrades === 'object' ? obj.baseUpgrades : {}) as Record<string, unknown>;
  const baseUpgrades: BaseUpgrades = {
    garageBay: clampInt(buRaw.garageBay, 1, 3, 1),
    medicalStation: clampInt(buRaw.medicalStation, 1, 3, 1),
    suppliesDepot: clampInt(buRaw.suppliesDepot, 1, 3, 1),
  };
  const eqRaw = Array.isArray(obj.equippedEquipment) ? obj.equippedEquipment : [];
  const equippedEquipment = Array.from(
    new Set(eqRaw.filter((e): e is EquipmentId => typeof e === 'string' && ownedEquipment.includes(e as EquipmentId)))
  ).slice(0, baseUpgrades.garageBay);

  const chRaw = (obj.challengesDone && typeof obj.challengesDone === 'object' ? obj.challengesDone : {}) as Record<string, unknown>;
  const challengesDone: Record<number, string[]> = {};
  for (const [k, v] of Object.entries(chRaw)) {
    const id = parseInt(k, 10);
    if (!Number.isFinite(id) || id < 1 || id > 20 || !Array.isArray(v)) continue;
    const list = v.filter((x): x is string => typeof x === 'string');
    if (list.length) challengesDone[id] = Array.from(new Set(list));
  }

  return {
    schemaVersion: 4,    coins: clampInt(obj.coins, 0, 9_999_999, base.coins),
    xp: clampInt(obj.xp, 0, 9_999_999, 0),
    unlockedVehicles: Array.from(new Set(unlockedVehicles)),
    selectedVehicleId,
    vehicleUpgrades,
    ownedEquipment,
    equippedEquipment,
    baseUpgrades,
    unlockedLevel: clampInt(obj.unlockedLevel, 1, 20, 1),
    levelResults,
    challengesDone,
    totalRescues: clampInt(obj.totalRescues, 0, 999999, 0),
    totalSnowCleared: clampInt(obj.totalSnowCleared, 0, 99_999_999, 0),
    settings,
  };
}

class SaveManager {
  private data: SaveDataV2;

  constructor() {
    this.data = this.load();
    // Auto-save on first boot so a versioned save file exists. Never overwrite an existing (possibly
    // corrupted-then-recovered) save here, so the backup slot stays intact for data protection.
    try {
      if (!localStorage.getItem(SAVE_KEY)) this.save();
    } catch {
      // storage unavailable — ignore
    }
  }

  public getData(): SaveDataV2 {
    return this.data;
  }

  private load(): SaveDataV2 {
    try {
      const rawStr = localStorage.getItem(SAVE_KEY);
      if (rawStr) {
        const parsed = JSON.parse(rawStr);
        return sanitizeSave(parsed);
      }

      // Check backup
      const backupStr = localStorage.getItem(BACKUP_KEY);
      if (backupStr) {
        return sanitizeSave(JSON.parse(backupStr));
      }

      // Migrate gracefully from v1 Alpine Plow save if present
      const oldMoney = localStorage.getItem('alpine_money');
      const oldScore = localStorage.getItem('alpine_highscore');
      const oldUpgrades = localStorage.getItem('alpine_upgrades');
      if (oldMoney || oldScore || oldUpgrades) {
        const migrated = createDefaultSave();
        if (oldMoney) {
          migrated.coins = Math.max(migrated.coins, clampInt(parseInt(oldMoney, 10), 0, 500000, 220));
        }
        if (oldUpgrades) {
          try {
            const parsed = JSON.parse(oldUpgrades) as Record<string, unknown>;
            migrated.vehicleUpgrades.snowplow = sanitizeUpgrades({
              engine: parsed.engineLevel,
              tires: parsed.tractionLevel,
              blade: parsed.bladeLevel,
              winch: 1,
              antiSlip: parsed.tractionLevel,
              paintIndex: parsed.paintIndex,
            });
          } catch {
            // ignore corrupted legacy upgrades
          }
        }
        return migrated;
      }
    } catch {
      // Corrupt JSON or blocked storage
      try {
        const backupStr = localStorage.getItem(BACKUP_KEY);
        if (backupStr) return sanitizeSave(JSON.parse(backupStr));
      } catch {
        // fallback to default
      }
    }
    return createDefaultSave();
  }

  public save(next?: SaveDataV2): void {
    if (next) this.data = next;
    try {
      const prev = localStorage.getItem(SAVE_KEY);
      if (prev) {
        localStorage.setItem(BACKUP_KEY, prev);
      }
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // quota exceeded or privacy mode — ignore gracefully
    }
  }

  public update(mutator: (draft: SaveDataV2) => void): SaveDataV2 {
    mutator(this.data);
    this.data = sanitizeSave(this.data);
    this.save();
    return this.data;
  }

  public reset(): SaveDataV2 {
    this.data = createDefaultSave();
    this.save();
    return this.data;
  }

  public getDriverRank(): { level: number; title: string; progressPct: number; xpInLevel: number; xpNeeded: number } {
    const xp = this.data.xp;
    const perLevel = 350;
    const level = Math.floor(xp / perLevel) + 1;
    const titles = [
      '见习救援员',
      '小镇除雪手',
      '山路护航员',
      '冰原拖救师',
      '暴雪先锋',
      '极地队长',
      '雪山传奇指挥官',
    ];
    const title = titles[Math.min(titles.length - 1, Math.floor((level - 1) / 2))];
    const xpInLevel = xp % perLevel;
    return {
      level,
      title,
      progressPct: Math.round((xpInLevel / perLevel) * 100),
      xpInLevel,
      xpNeeded: perLevel,
    };
  }
}

export const saveManager = new SaveManager();
