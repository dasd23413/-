/**
 * Snow Rescue Simulator — Core Types & Interfaces (save schema v4)
 */

export type ScreenId =
  | 'title'
  | 'map'
  | 'levels'
  | 'briefing'
  | 'playing'
  | 'paused'
  | 'result'
  | 'garage'
  | 'upgrades'
  | 'equipment'
  | 'settings';

export type VehicleId = 'snowplow' | 'tow_truck' | 'tracked_rover' | 'snowmobile';

export type UpgradeKey = 'engine' | 'tires' | 'blade' | 'winch' | 'antiSlip';

export type EquipmentId =
  | 'heavy_winch'
  | 'snow_chains'
  | 'tow_strap'
  | 'search_light'
  | 'repair_kit'
  | 'medical_kit';

export type BaseUpgradeKey = 'garageBay' | 'medicalStation' | 'suppliesDepot';

export interface BaseUpgrades {
  garageBay: number;      // 1..3 → equipment slots 1..3
  medicalStation: number; // 1..3 → treatment speed
  suppliesDepot: number;  // 1..3 → coin reward bonus
}

export type WeatherMode = 'day_clear' | 'flurries' | 'blizzard' | 'night_clear' | 'night_blizzard';

/** v9: single 3D third-person chase camera (iso_high / top_down removed) */
export type CameraMode = 'chase';

export type GraphicsQuality = 'high' | 'medium' | 'battery';

export type SurfaceType = 'asphalt' | 'snow' | 'deep_snow' | 'ice' | 'offroad';

export interface VehicleUpgrades {
  engine: number;    // 1..5
  tires: number;     // 1..5
  blade: number;     // 1..5
  winch: number;     // 1..5
  antiSlip: number;  // 1..5
  paintIndex: number;
}

export type PaintPattern = 'stripe' | 'split' | 'chevron' | 'checker' | 'clean';
export type PaintDecal = 'rescue' | 'cross' | 'snow' | 'number' | 'none';

export interface PaintOption {
  name: string;
  /** v15 P11 — English paint name (falls back to zh when absent) */
  enName?: string;
  bodyColor: string;
  trimColor: string;
  accentColor: string;
  pattern: PaintPattern;
  patternColor: string;
  decal: PaintDecal;
  decalColor: string;
  cost: number;
}

export interface EquipmentDefinition {
  id: EquipmentId;
  name: string;
  enName: string;
  /** v15 P11 — English role / effect lines (fall back to zh when absent) */
  enRole?: string;
  enEffectText?: string;
  role: string;          // short role line (icon subtitle)
  effectText: string;    // one-line numeric effect
  cost: number;
}

export interface BaseUpgradeDefinition {
  key: BaseUpgradeKey;
  name: string;
  /** v15 P11 — English name / role / effect template (fall back to zh when absent) */
  enName?: string;
  enRole?: string;
  enEffectText?: (lv: number) => string;
  role: string;
  effectText: (lv: number) => string;
  baseCost: number;
  step: number;
}

export interface VehicleDefinition {
  id: VehicleId;
  name: string;
  enName: string;
  /** v15 P11 — English role / description (fall back to zh when absent) */
  enRole?: string;
  enDescription?: string;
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
  winchForce: number;        // pulling power multiplier (≈ tons)
  winchMaxLen: number;       // meters
  passengerCapacity: number;
  cargoCapacity: number;
  maxHealth: number;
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
  winchAnchorZ: number;
  // === v10 real driving physics (per-vehicle chassis / steering / suspension parameters) ===
  maxSteerAngle: number;        // rad — low-speed steering lock
  steerRate: number;            // 1/s — how fast the front wheels turn toward the target
  steerReturnRate: number;      // 1/s — how fast they re-centre when the stick is released
  steerMaxRate: number;         // rad/s — hard cap on steering-angle velocity
  highSpeedSteerFalloff: number; // 0..1 — fraction of lock removed at top speed
  wheelbase: number;            // m
  wheelTrack: number;           // m (left-right wheel spacing)
  comHeight: number;            // m — centre of mass height above ground
  brakePower: number;           // m/s^2 — brake deceleration at full pedal (grip-limited)
  lowSpeedTorque: number;       // >1 = extra low-speed torque (towing / climbing)
  rollOmega: number;            // rad/s — body-roll natural frequency
  rollZeta: number;             // body-roll damping ratio
  rollStiffness: number;        // relative roll stiffness (higher = less body roll)
  flipLimit: number;            // overturning-load limit (fraction of static tipping load; 1.0 = CoM above the wheel edge)
  suspensionTravel: number;     // m — per-wheel suspension travel
  suspensionStiffness: number;  // relative per-wheel spring rate (visual travel + load transfer)
  pivotRate: number;            // rad/s — low-speed pivot assist (in place steering while throttling)
  throttleResponse: number;     // 1/s — engine response rate to throttle input
}

export interface ChapterDefinition {
  id: number;
  name: string;
  enName: string;
  themeColor: string;
  description: string;
  enDescription?: string;
  mapX: number;
  mapY: number;
  levelIds: number[];
}

export type ObjectiveKind =
  | 'clear_snow'
  | 'push_mounds'
  | 'tow_vehicle'
  | 'rescue_person'
  | 'treat_person'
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
  hardness: number;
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
  weight: number;      // 1.0..2.4 (tons-ish)
  stuckDepth: number;  // 0.3..1.0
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
  /** 'severe' requires the medical kit and takes longer to stabilise */
  severity?: 'light' | 'severe';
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
  requiredClearTime: number;
}

/** Capability thresholds checked against the player's *actual* loadout stats */
export interface LevelRequirements {
  /** v11 P3 — 指定车辆挑战关（如 L10 雪地摩托 / L16 履带车 / L18 拖车）：其他车型无法通过门槛 */
  requiredVehicle?: VehicleId;
  minWinchForce?: number;              // tons; 1 ton can pull weight≈1.0 in shallow snow
  minGripIce?: number;                 // 0..1
  minDurability?: number;              // maxHealth
  maxDeepSnowPenalty?: number;         // e.g. 0.12 → need tracks or good tyres
  minPassengerCapacity?: number;
  minCargoCapacity?: number;
  requiredEquipment?: EquipmentId[];
  /** Shown when the loadout is short of the requirement */
  advice: string[];
}

export interface LevelDefinition {
  id: number;
  chapterId: number;
  name: string;
  subtitle: string;
  /** v14 P7 — English title / subtitle (falls back to zh when absent) */
  enName?: string;
  enSubtitle?: string;
  enDescription?: string;
  description: string;
  recommendedVehicle: VehicleId;
  weather: WeatherMode;
  spawn: { x: number; z: number; yaw: number };
  timeLimitSec?: number;
  twoStarTimeSec: number;
  threeStarMaxDamage: number;
  coinReward: number;
  xpReward: number;
  unlockRequirement: number;
  snowDepthMultiplier: number;
  /** Optional per-level deep-snow drifts (ellipses in world XZ): counted as `deep_snow` by physics & painted on the ground */
  deepSnowZones?: { x: number; z: number; rx: number; rz: number }[];
  requirements?: LevelRequirements;
  // Mission props & goals
  clearZones?: ClearZoneSpec[];
  mounds?: MoundSpawnSpec[];
  moundTargetCount?: number;
  strandedVehicles?: StrandedVehicleSpec[];
  strandedPeople?: StrandedPersonSpec[];
  cargos?: CargoSpec[];
  obstacles?: ObstacleSpec[];
  extraGoalLabel: string;
}

export interface LevelResultRecord {
  completed: boolean;
  stars: number;
  bestTimeSec: number;
  bestDamagePct: number;
}

export interface GameSettings {
  sfxVolume: number;
  musicVolume: number;
  ambientVolume: number;
  sfxMuted: boolean;
  musicMuted: boolean;
  ambientMuted: boolean;
  cameraMode: CameraMode;
  showMinimap: boolean;
  graphicsQuality: GraphicsQuality;
  largeControls: boolean;
  /** Test toggle: unlock all 20 levels regardless of progress (default ON while in testing) */
  unlockAllLevels: boolean;
  /** v11 P2 — UI & narrative language (default en since v15 P12; 中文 switchable in Settings) */
  language: 'zh' | 'en';
  /** v11 P2 — subtitles for radio / NPC lines */
  subtitles: 'off' | 'auto' | 'on';
  /** v11 P4 — skip the mission briefing sheet on launch */
  skipBriefing?: boolean;
}

export interface SaveDataV2 {
  schemaVersion: 4;
  coins: number;
  xp: number;
  unlockedVehicles: VehicleId[];
  selectedVehicleId: VehicleId;
  vehicleUpgrades: Record<VehicleId, VehicleUpgrades>;
  ownedEquipment: EquipmentId[];
  equippedEquipment: EquipmentId[];
  baseUpgrades: BaseUpgrades;
  unlockedLevel: number; // 1..20
  levelResults: Record<number, LevelResultRecord>;
  /** v11 P2 — optional replay-challenge completion per level (missing on old saves) */
  challengesDone?: Record<number, string[]>;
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
    | 'treat_person'
    | 'dropoff_person'
    | 'pickup_cargo'
    | 'dropoff_cargo'
    | 'clear_obstacle'
    | 'plow_boost'
    | 'use_repair'
    | 'enter_vehicle'
    | 'exit_vehicle'
    // v11 P1 — multi-step rescue flows: inspect a stranded vehicle, clear snow around its drive wheels
    | 'inspect_vehicle'
    | 'shovel_snow';
  label: string;
  subLabel?: string;
  progress?: number;
  active?: boolean;
  targetId?: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  color: string;
  kind: 'player' | 'objective' | 'safe' | 'base';
  label?: string;
}

export interface HudSnapshot {
  speedKmh: number;
  gear: 'P' | 'D' | 'R' | 'DRIFT';
  surface: SurfaceType;
  healthPct: number;
  damagePct: number;
  elapsedSec: number;
  timeRemainingSec: number | null;
  passengers: number;
  passengerCapacity: number;
  cargoLoaded: number;
  cargoCapacity: number;
  winchConnected: boolean;
  winchTension: number;
  winchLength: number;
  winchReeling: boolean;
  plowLoad: number;
  objectives: ObjectiveProgress[];
  contextAction: ContextAction;
  statusBanner: string | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  onFoot: boolean;
  footX: number;
  footZ: number;
  repairsLeft: number;
  equipped: EquipmentId[];
  blips: MinimapBlip[];
  headingToTargetDeg: number | null;
  distanceToTargetM: number | null;
  activeTargetLabel: string | null;
  coinsEarnedInRun: number;
  /** v9 P6 — flow chain (multi-target rescue pacing) */
  flowChain: number;
  flowChainMax: number;
  flowChainPct: number;
  stepsDone: number;
  stepsTotal: number;
  /** v11 P1 — rollover self-rescue: flipped → reel-flip within 180 s, refill 28 % health, or abandon → fail */
  rollover?: boolean;
  rolloverTimeLeftSec?: number;
  flipProgress?: number;
  flipAbandoned?: boolean;
}

export interface MissionEndSummary {
  levelId: number;
  levelName: string;
  success: boolean;
  failReason?: 'time_up' | 'destroyed';
  /** v15 P10 — 明确的“翻覆结算”标记（替掉 UI 里对 failDetail 中文的字符串嗅探） */
  rolledOver?: boolean;
  failDetail?: string;
  failAdvice?: string[];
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
  /** v9 P6 — highest flow chain reached + objective steps completed / total */
  flowChainMax?: number;
  stepsDone?: number;
  stepsTotal?: number;
}