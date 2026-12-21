/**
 * Snow Rescue Simulator — Core Types & Interfaces
 */

export type ScreenId =
  | 'title'
  | 'map'
  | 'levels'
  | 'playing'
  | 'paused'
  | 'result'
  | 'garage'
  | 'upgrades'
  | 'equipment'
  | 'base'
  | 'settings';

export type VehicleId = 'snowplow' | 'tow_truck' | 'tracked_rover' | 'snowmobile';

export type UpgradeKey = 'engine' | 'tires' | 'blade' | 'winch' | 'fuelTank' | 'antiSlip';

export type EquipmentId =
  | 'heavy_winch'
  | 'snow_chains'
  | 'thermal_kit'
  | 'repair_kit'
  | 'extra_fuel'
  | 'beacon_pro';

export type BaseFacilityId = 'garageBay' | 'fuelDepot' | 'repairShop' | 'dispatchCenter';

export type WeatherMode = 'day_clear' | 'flurries' | 'blizzard' | 'night_clear' | 'night_blizzard';

export type CameraMode = 'iso_high' | 'iso_close' | 'top_down';

export type GraphicsQuality = 'high' | 'medium' | 'battery';

export type SurfaceType = 'asphalt' | 'snow' | 'deep_snow' | 'ice' | 'offroad';

export interface VehicleUpgrades {
  engine: number;    // 1..5
  tires: number;     // 1..5
  blade: number;     // 1..5
  winch: number;     // 1..5
  fuelTank: number;  // 1..5
  antiSlip: number;  // 1..5
  paintIndex: number;
}

export interface PaintOption {
  name: string;
  bodyColor: string;
  trimColor: string;
  accentColor: string;
  cost: number;
}

export interface VehicleDefinition {
  id: VehicleId;
  name: string;
  enName: string;
  role: string;
  description: string;
  unlockCost: number;
  unlockChapter?: number;
  // Base handling & capability stats
  mass: number;
  maxSpeed: number;          // m/s
  reverseSpeed: number;      // m/s
  accel: number;             // m/s^2
  turnRate: number;          // rad/s scaling
  gripAsphalt: number;
  gripSnow: number;
  gripIce: number;
  deepSnowPenalty: number;   // 0 (no penalty) to 0.7 (heavy bog-down)
  plowWidth: number;         // meters
  plowPower: number;         // 0.3..1.5
  winchForce: number;        // pulling power multiplier
  winchMaxLen: number;       // meters
  passengerCapacity: number;
  cargoCapacity: number;
  fuelCapacity: number;
  fuelBurnRate: number;
  maxHealth: number;
  // Relative 0..100 display bars
  displayStats: {
    speed: number;
    power: number;
    plow: number;
    grip: number;
    winch: number;
    durability: number;
  };
  halfWidth: number;
  halfLength: number;
  winchAnchorZ: number; // local Z behind vehicle where cable attaches
}

export interface EquipmentDefinition {
  id: EquipmentId;
  name: string;
  description: string;
  effectText: string;
  cost: number;
  icon: string;
}

export interface BaseFacilityDefinition {
  id: BaseFacilityId;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  effectPerLevel: string;
}

export interface ChapterDefinition {
  id: number;
  name: string;
  enName: string;
  themeColor: string;
  description: string;
  mapX: number; // 0..100%
  mapY: number; // 0..100%
  levelIds: number[];
}

export type ObjectiveKind =
  | 'clear_snow'
  | 'push_mounds'
  | 'tow_vehicle'
  | 'rescue_person'
  | 'deliver_cargo'
  | 'clear_obstacle';

export interface Vec2 {
  x: number;
  z: number;
}

export interface ClearZoneSpec {
  id: string;
  label: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  width: number;
  targetPct: number;
}

export interface MoundSpawnSpec {
  x: number;
  z: number;
  radius: number;
  hardness: number; // 1 = soft, 2 = medium, 3 = packed ice drift
}

export interface StrandedVehicleSpec {
  id: string;
  label: string;
  kind: 'sedan' | 'suv' | 'van' | 'truck';
  x: number;
  z: number;
  yaw: number;
  safeX: number;
  safeZ: number;
  safeRadius: number;
  weight: number; // 1.0..2.2
  stuckDepth: number; // 0.3..1.0
  color: string;
}

export interface StrandedPersonSpec {
  id: string;
  label: string;
  x: number;
  z: number;
  safeX: number;
  safeZ: number;
  safeRadius: number;
  jacketColor: string;
}

export interface CargoSpec {
  id: string;
  label: string;
  pickupX: number;
  pickupZ: number;
  dropoffX: number;
  dropoffZ: number;
  radius: number;
}

export interface ObstacleSpec {
  id: string;
  label: string;
  kind: 'fallen_tree' | 'roadblock' | 'snow_wall';
  x: number;
  z: number;
  yaw: number;
  length: number;
  requiredClearTime: number; // seconds holding/pressing tool
}

export interface LevelDefinition {
  id: number;
  chapterId: number;
  name: string;
  subtitle: string;
  description: string;
  recommendedVehicle: VehicleId;
  weather: WeatherMode;
  spawn: { x: number; z: number; yaw: number };
  timeLimitSec?: number;       // optional fail timer
  twoStarTimeSec: number;      // finish under this for 2nd star
  threeStarMaxDamage: number;  // max damage % (0..100) for 3rd star
  coinReward: number;
  xpReward: number;
  unlockRequirement: number;   // previous level ID (0 = always unlocked)
  snowDepthMultiplier: number; // 0.7..1.4
  // Mission props & goals
  clearZones?: ClearZoneSpec[];
  mounds?: MoundSpawnSpec[];
  moundTargetCount?: number;
  strandedVehicles?: StrandedVehicleSpec[];
  strandedPeople?: StrandedPersonSpec[];
  cargos?: CargoSpec[];
  obstacles?: ObstacleSpec[];
  // Optional extra 3-star objective text
  extraGoalLabel: string;
}

export interface LevelResultRecord {
  completed: boolean;
  stars: number; // 0..3
  bestTimeSec: number;
  bestDamagePct: number;
}

export interface GameSettings {
  sfxVolume: number;      // 0..1
  musicVolume: number;    // 0..1
  ambientVolume: number;  // 0..1
  sfxMuted: boolean;
  musicMuted: boolean;
  ambientMuted: boolean;
  cameraMode: CameraMode;
  showMinimap: boolean;
  graphicsQuality: GraphicsQuality;
  largeControls: boolean;
}

export interface SaveDataV2 {
  schemaVersion: 2;
  coins: number;
  xp: number;
  unlockedVehicles: VehicleId[];
  selectedVehicleId: VehicleId;
  vehicleUpgrades: Record<VehicleId, VehicleUpgrades>;
  ownedEquipment: EquipmentId[];
  equippedEquipment: EquipmentId[];
  baseUpgrades: Record<BaseFacilityId, number>;
  unlockedLevel: number; // 1..20
  levelResults: Record<number, LevelResultRecord>;
  totalRescues: number;
  totalSnowCleared: number;
  settings: GameSettings;
}

export interface ObjectiveProgress {
  id: string;
  kind: ObjectiveKind;
  label: string;
  current: number;
  target: number;
  unit: string;
  done: boolean;
}

export interface ContextAction {
  kind:
    | 'none'
    | 'attach_winch'
    | 'reel_winch'
    | 'detach_winch'
    | 'rescue_person'
    | 'dropoff_person'
    | 'pickup_cargo'
    | 'dropoff_cargo'
    | 'clear_obstacle'
    | 'plow_boost'
    | 'refuel'
    | 'repair';
  label: string;
  subLabel?: string;
  progress?: number; // 0..1
  active?: boolean;
  targetId?: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  color: string;
  kind: 'player' | 'objective' | 'safe' | 'gas' | 'repair' | 'base';
  label?: string;
}

export interface HudSnapshot {
  speedKmh: number;
  gear: 'P' | 'D' | 'R' | 'DRIFT';
  surface: SurfaceType;
  fuelPct: number;
  healthPct: number;
  damagePct: number;
  elapsedSec: number;
  timeRemainingSec: number | null;
  passengers: number;
  passengerCapacity: number;
  cargoLoaded: number;
  cargoCapacity: number;
  winchConnected: boolean;
  winchTension: number; // 0..1
  winchLength: number;
  winchReeling: boolean;
  plowLoad: number;     // 0..1 accumulated snow on blade
  objectives: ObjectiveProgress[];
  contextAction: ContextAction;
  statusBanner: string | null;
  serviceHint: 'none' | 'gas' | 'repair' | 'base';
  playerX: number;
  playerZ: number;
  playerYaw: number;
  blips: MinimapBlip[];
  headingToTargetDeg: number | null;
  distanceToTargetM: number | null;
  activeTargetLabel: string | null;
  coinsEarnedInRun: number;
}

export interface MissionEndSummary {
  levelId: number;
  levelName: string;
  success: boolean;
  failReason?: 'time_up' | 'out_of_fuel' | 'destroyed';
  elapsedSec: number;
  damagePct: number;
  stars: number;
  starChecks: {
    mainComplete: boolean;
    timeOk: boolean;
    damageOk: boolean;
  };
  coinsEarned: number;
  xpEarned: number;
  isFirstClear: boolean;
  newVehicleUnlocked?: VehicleId;
  nextLevelUnlocked?: number;
}
