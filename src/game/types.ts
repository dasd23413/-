/**
 * Game Types and Configurations for Alpine Plow
 */

export type GameState = 'title' | 'playing' | 'paused' | 'level_complete' | 'shop';

export type CameraMode = 'iso_high' | 'iso_close' | 'top_down';

export interface VehicleUpgrades {
  bladeLevel: number;      // 1 to 5 (Wider swath, higher clearing efficiency)
  engineLevel: number;     // 1 to 5 (Higher top speed and torque)
  tractionLevel: number;   // 1 to 5 (Better drift control and grip on packed ice)
  saltSpreaderLevel: number; // 0 to 4 (Automatic road treatment trailing behind)
  nitroBoostLevel: number; // 0 to 3 (Turbo boost capacity and recharge rate)
  paintIndex: number;      // 0: Classic Amber, 1: Glacier Cyan, 2: Mountain Red, 3: Pine Green, 4: Midnight Stealth
}

export interface PaintOption {
  name: string;
  bodyColor: string;
  bladeColor: string;
  accentColor: string;
  cost: number;
}

export interface LevelConfig {
  id: number;
  name: string;
  subtitle: string;
  description: string;
  targetClearPct: number;    // e.g. 70%
  targetCombo: number;       // min drift combo required or recommended
  bonusCash: number;
  timeLimitSec?: number;     // optional challenge timer
  weather: 'flurries' | 'sunny_snow' | 'blizzard';
}

export interface DriftComboState {
  isActive: boolean;
  comboCount: number;
  comboMultiplier: number;
  currentPoints: number;
  driftAngle: number;
  timer: number;
  streakTitle: string;
}

export interface GameStats {
  money: number;
  highScore: number;
  totalSnowClearedM2: number;
  maxDriftCombo: number;
  unlockedLevel: number;
}
