import * as THREE from 'three';
import {
  ContextAction,
  EquipmentId,
  HudSnapshot,
  LevelDefinition,
  MinimapBlip,
  MissionEndSummary,
  ObjectiveProgress,
  SaveDataV2,
  SurfaceType,
  VehicleDefinition,
  VehicleId,
  VehicleUpgrades,
} from './types';
import { computeLoadoutStats, EffectiveVehicleStats, getFailureAdvice } from './progression';
import { ActiveStrandedPerson, ActiveStrandedVehicle, RescueWorld, WORLD_LANDMARKS } from './RescueWorld';
import { SnowParticleSystem } from './SnowParticleSystem';
import { soundManager } from '../audio/SoundManager';
import { tr } from '../i18n/gameText';
import type { CharacterState, InteractSub } from './RescueAnimator';

export interface DrivingInput {
  steer: number;            // -1 (right) .. +1 (left) in right-handed yaw frame
  throttle: number;         // 0..1 forward
  brake: number;            // 0..1 brake / reverse
  handbrake: boolean;
  actionHeld: boolean;
  actionJustPressed: boolean;
  detachJustPressed: boolean;
  /** Toggle on-foot mode (get out of / back into the vehicle) */
  exitJustPressed: boolean;
}

export class RescueSimulation {
  public position = new THREE.Vector3();
  public yaw = 0;
  public steerAngle = 0;
  public forwardSpeed = 0;
  public lateralSpeed = 0;
  public distanceTraveled = 0;
  public currentSurface: SurfaceType = 'snow';
  public plowLoad = 0; // 0..1 accumulated snow on blade
  public isPlowing = false;
  public slipIntensity = 0;
  // v9 P4 physical animation drivers (all derived from the real simulation state, read-only for visuals)
  public wheelSlip = 0; // 0..1 longitudinal traction loss (tyres spin faster than the ground rolls)
  public bogDepth = 0; // 0..1 how deep the truck is bogged in deep snow (sinks + rocks while struggling)
  public winchReelSpeed = 0; // m/s actual drum line speed while reeling (0 when idle)
  public winchSlack = 0; // 0..1 cable looseness (rest length slack vs distance to hook)
  private slipSprayAccum = 0;

  // On-foot rescue character
  public onFoot = false;
  public footX = 0;
  public footZ = 0;
  public footYaw = 0;
  public footSpeed = 0;
  public footMoving = false;
  public footDistance = 0;
  public repairProgress = 0;
  public repairsLeft = 0;
  private treatSoundT = -10;
  // v9 P3 — character animation state + A-plan winch hooking (walk to the rear anchor, hold action 1.2 s)
  public hookProgress = 0;
  public hookKind: 'attach' | 'detach' | null = null;
  /** After a hook/unhook completes the action key must be released before the opposite hold can start. */
  private hookArmed = true;
  // v9 P6 — cargo handling is a real on-foot action (stop → get out → walk to the crate / drop-off ring → hold action)
  public cargoProgress = 0;
  public cargoKind: 'load' | 'unload' | null = null;
  private cargoArmed = true;
  // v11 P1 — stranded-vehicle recovery flow (on foot near the stranded vehicle): inspect → shovel drive-wheel snow
  public shovelProgress = 0;
  public shovelKind: 'inspect' | 'shovel' | null = null;
  private shovelArmed = true;
  // v11 P1 — rollover self-rescue: flipped → hold action to reel-flip within 180 s; success refills 28 % health
  public static readonly FLIP_RECOVER_SEC = 180;
  public static readonly FLIP_REFILL_PCT = 0.28;
  public static readonly FLIP_HOLD_SEC = 2.4;
  public rolloverRecoverTimer = 0;
  public flipProgress = 0;
  public flipAbandoned = false;
  // v9 P6 — multi-target rescue pacing: quick follow-up completions build a flow chain and pay a rhythm bonus
  public flowChain = 0;
  public flowChainMax = 0;
  public flowChainTimer = 0;
  private lastFlowAt = -1;
  private static readonly FLOW_WINDOW = 45; // seconds allowed between milestones to keep the chain alive
  public treatActive = false;
  public alightTimer = 0;
  /** id of the severe casualty currently carried on the stretcher (null = none) */
  public carriedPersonId: string | null = null;
  private saveRef: SaveDataV2;
  private vehicleId: VehicleId;
  private worldRef: RescueWorld | null = null;

  // Smoothed motion derivatives (for body pitch/roll animation)
  public longAccel = 0;
  public yawRate = 0;
  // === v10 real chassis dynamics (all produced by the physics step, read-only for the renderer) ===
  /** Body roll relative to the ground plane (rad), + = lean left = shell.rotation.z */
  public roll = 0;
  public rollRate = 0;
  /** Body pitch relative to the ground plane (rad), + = nose down = shell.rotation.x */
  public pitch = 0;
  public pitchRate = 0;
  /** Terrain cross-slope lean under the chassis (rad, + = right side higher → lean left) */
  public groundRoll = 0;
  /** Terrain slope pitch under the chassis (rad, + = nose down) */
  public groundPitch = 0;
  /** Lateral acceleration demanded by the corner (m/s²), grip-capped */
  public lateralAccel = 0;
  /** Per-wheel suspension compression (m, 0..travel): [FL, FR, RL, RR] */
  public wheelTravel: [number, number, number, number] = [0, 0, 0, 0];
  /** Per-wheel ground contact: [FL, FR, RL, RR] */
  public wheelContact: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  /** True once the chassis has tipped past its flip angle — health is zeroed immediately */
  public rollover = false;
  /** Overturning load (fraction of static tipping load, + = toward the left side) */
  public tip = 0;
  public tipRate = 0;
  /** Alias used by the HUD/tests: true once the vehicle has rolled over (health already zeroed) */
  public get flipped(): boolean { return this.rollover; }
  private rolloverTimer = 0;
  private rolloverDir = 1;
  private surfaceGrip = 0.84;
  private throttleOut = 0;
  private brakeBuild = 0;
  private pivotYaw = 0;
  private steerIntent = 0;

  // Vehicle vitals
  public health = 100;
  public maxHealth = 100;
  /** v11 P5: engine output multiplier — drops to 0.85 once health falls below the 25 % critical tier */
  public damagePowerFactor = 1;

  // Mission state
  public level: LevelDefinition;
  public stats: EffectiveVehicleStats;
  public elapsedSec = 0;
  public coinsEarnedInRun = 0;
  public passengers = 0;
  public cargoLoaded = 0;
  public moundsCleared = 0;
  public statusBanner: string | null = null;
  private bannerTimer = 0;
  private ended = false;

  // Winch state
  public attachedVehicle: ActiveStrandedVehicle | null = null;
  public winchRestLength = 7;
  public winchTension = 0;
  public winchReeling = false;
  /** Seconds the line has been pinned at max load while the target refuses to move (overload protection) */
  private winchOverloadTimer = 0;

  /** Minimum drum length (m) — bumper-to-bumper gap when fully reeled in */
  private static readonly WINCH_MIN_REST = 4.0;
  /** Matches the pow(0.08, dt) damping below: lambda = -ln(0.08) ≈ 2.526 /s */
  private static readonly WINCH_DAMP_LAMBDA = 2.526;

  // Internal timers
  private trackAccum = 0;
  private snowQueryAccum = 0;
  private surfaceTickAccum = 0;
  private plowBoostCooldown = 0;

  public onHitFeedback: ((shake: number) => void) | null = null;
  public onMissionEnd: ((summary: MissionEndSummary) => void) | null = null;
  public onFloatingReward: ((amount: number) => void) | null = null;

  constructor(
    level: LevelDefinition,
    save: SaveDataV2,
    vehicleId: VehicleId = save.selectedVehicleId
  ) {
    this.level = level;
    this.saveRef = save;
    this.vehicleId = vehicleId;
    this.stats = computeLoadoutStats(vehicleId, save);
    this.maxHealth = this.stats.maxHealth;
    this.health = this.maxHealth;
    this.repairsLeft = this.stats.repairCharges;
    this.position.set(level.spawn.x, 0, level.spawn.z);
    this.yaw = level.spawn.yaw;
  }

  /** Real gameplay state consumed by RescueAnimator (never faked). */
  public get characterState(): CharacterState {
    if (!this.onFoot) return 'driving';
    if (this.alightTimer > 0) return 'alighting';
    if (this.hookProgress > 0) return 'interacting';
    if (this.treatActive) return 'treating';
    if (this.shovelProgress > 0) return 'shoveling';
    if (this.cargoProgress > 0) return 'interacting';
    if (this.repairProgress > 0) return 'interacting';
    if (this.carriedPersonId) return 'carrying';
    return this.footMoving ? 'walking' : 'exited';
  }

  public get interactSub(): InteractSub {
    if (this.hookProgress > 0) return this.hookKind === 'detach' ? 'crouch' : 'attach';
    if (this.repairProgress > 0) return 'repair';
    if (this.cargoProgress > 0) return 'cargo';
    return 'none';
  }

  /** Rear winch anchor in world XZ (winchAnchorZ is negative → behind the vehicle). */
  public getHookAnchor(): { x: number; z: number } {
    return {
      x: this.position.x + Math.sin(this.yaw) * this.stats.def.winchAnchorZ,
      z: this.position.z + Math.cos(this.yaw) * this.stats.def.winchAnchorZ,
    };
  }

  public getDamageAdvice(): string[] {
    return getFailureAdvice(this.level, this.saveRef, this.vehicleId);
  }

  public showBanner(msg: string, duration = 2.6) {
    this.statusBanner = msg;
    this.bannerTimer = duration;
  }

  /** v11 P1 — rollover self-rescue window: 180 s countdown, hold action to reel the truck back upright. */
  private updateRolloverRecovery(dt: number, input: DrivingInput) {
    if (!this.rollover) return;
    if (this.flipAbandoned) { this.health = 0; return; }
    this.rolloverRecoverTimer += dt;
    if (this.rolloverRecoverTimer >= RescueSimulation.FLIP_RECOVER_SEC) {
      this.flipAbandoned = true;
      this.health = 0;
      this.flipProgress = 0;
      this.showBanner('未能翻正 —— 车辆翻覆，耐久清零', 2.8);
      return;
    }
    // Releasing the action (detach key) gives up the rescue → immediate rollover settlement
    if (input.detachJustPressed) { this.abandonFlip(); return; }
    if (input.actionHeld && !this.onFoot) {
      this.flipProgress = Math.min(1, this.flipProgress + dt / RescueSimulation.FLIP_HOLD_SEC);
      if (this.flipProgress >= 1) this.completeFlipRecovery();
    } else if (this.flipProgress > 0) {
      this.flipProgress = Math.max(0, this.flipProgress - dt * 1.5);
    }
  }

  /** Give up the self-rescue: the rollover is settled as 「车辆翻覆，耐久清零」. */
  public abandonFlip() {
    if (!this.rollover || this.ended) return;
    this.flipAbandoned = true;
    this.health = 0;
    this.flipProgress = 0;
    this.showBanner('已放弃翻正 —— 车辆翻覆，耐久清零', 2.8);
    soundManager.playFail();
  }

  /** Reel-flip succeeded: back on the wheels with 28 % health (heavy-damage tier) and keep driving. */
  public completeFlipRecovery() {
    if (!this.rollover) return;
    this.rollover = false;
    this.rolloverTimer = 0;
    this.rolloverRecoverTimer = 0;
    this.flipProgress = 0;
    this.flipAbandoned = false;
    this.tip = 0; this.tipRate = 0;
    this.roll = 0; this.rollRate = 0;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.health = Math.round(this.maxHealth * RescueSimulation.FLIP_REFILL_PCT);
    this.showBanner('车辆已翻正！回填 28% 耐久，继续出发', 3.0);
    soundManager.playRescueChime();
  }

  public resetToSpawn(world: RescueWorld) {
    this.detachWinch();
    this.position.set(this.level.spawn.x, world.groundHeightAt(this.level.spawn.x, this.level.spawn.z), this.level.spawn.z);
    this.depenetrateFromStatic(world);
    this.position.y = world.groundHeightAt(this.position.x, this.position.z);
    this.yaw = this.level.spawn.yaw;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.roll = 0; this.rollRate = 0; this.pitch = 0; this.pitchRate = 0;
    this.groundRoll = 0; this.groundPitch = 0; this.lateralAccel = 0;
    this.wheelTravel = [0, 0, 0, 0]; this.wheelContact = [true, true, true, true];
    this.rollover = false; this.rolloverTimer = 0; this.rolloverDir = 1; this.tip = 0; this.tipRate = 0;
    this.rolloverRecoverTimer = 0; this.flipProgress = 0; this.flipAbandoned = false;
    this.shovelProgress = 0; this.shovelKind = null;
    this.throttleOut = 0; this.brakeBuild = 0; this.pivotYaw = 0; this.steerIntent = 0;
    this.wheelSlip = 0;
    this.bogDepth = 0;
    this.winchReelSpeed = 0;
    this.winchSlack = 0;
    this.onFoot = false;
    this.footSpeed = 0;
    this.footMoving = false;
    this.repairsLeft = this.stats.repairCharges;
    this.showBanner('车辆已复位至任务起点', 1.8);
  }

  public detachWinch() {
    if (this.attachedVehicle) {
      // Release stored velocity too: an un-attached vehicle is no longer simulated, so leftover
      // velocity would otherwise stay frozen and "kick" the van on the next re-attach.
      this.attachedVehicle.vx = 0;
      this.attachedVehicle.vz = 0;
      this.attachedVehicle.pullTension = 0;
      this.attachedVehicle.steerTow = 0;
      this.attachedVehicle = null;
      this.winchTension = 0;
      this.winchReeling = false;
      this.winchReelSpeed = 0;
      this.winchSlack = 0;
      this.winchOverloadTimer = 0;
      soundManager.playWinchDetach();
      this.showBanner('已断开绞盘钢缆', 1.6);
    }
  }

  /**
   * Safety net: pushes the vehicle out of any static collider it overlaps.
   * Runs during the first frames after spawn / reset so a bad spawn point can never pin the vehicle.
   */
  private depenetrateFromStatic(world: RescueWorld) {
    const vr = this.stats.def.halfWidth * 1.08 + 0.15;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const o of world.staticObstacles) {
        if (o.isBox && o.halfW && o.halfD) {
          const dx = this.position.x - o.x;
          const dz = this.position.z - o.z;
          const wx = o.halfW + vr;
          const wz = o.halfD + vr;
          if (Math.abs(dx) < wx && Math.abs(dz) < wz) {
            const ox = wx - Math.abs(dx);
            const oz = wz - Math.abs(dz);
            if (ox < oz) this.position.x = o.x + (dx >= 0 ? 1 : -1) * wx;
            else this.position.z = o.z + (dz >= 0 ? 1 : -1) * wz;
            moved = true;
          }
        } else {
          const dx = this.position.x - o.x;
          const dz = this.position.z - o.z;
          const d = Math.hypot(dx, dz);
          const minD = o.radius + vr;
          if (d < minD) {
            const nx = d > 0.001 ? dx / d : 1;
            const nz = d > 0.001 ? dz / d : 0;
            this.position.x = o.x + nx * minD;
            this.position.z = o.z + nz * minD;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
  }

  public step(
    rawDt: number,
    input: DrivingInput,
    world: RescueWorld,
    particles: SnowParticleSystem
  ): HudSnapshot {
    const dt = Math.min(rawDt, 0.05);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.statusBanner = null;
    }
    if (this.plowBoostCooldown > 0) this.plowBoostCooldown -= dt;
    if (this.alightTimer > 0) this.alightTimer = Math.max(0, this.alightTimer - dt);
    // v9 P6 flow chain: letting the rhythm window run out resets the chain
    if (this.flowChainTimer > 0) {
      this.flowChainTimer -= dt;
      if (this.flowChainTimer <= 0) { this.flowChainTimer = 0; this.flowChain = 0; }
    }

    if (!this.ended) {
      this.worldRef = world;

      // On-foot rescue mode: walk in the snow, treat people, get back in
      if (this.onFoot) {
        this.elapsedSec += dt;
        // parked truck: wheels stop slipping and the suspension settles while the mechanic is outside
        this.wheelSlip = THREE.MathUtils.damp(this.wheelSlip, 0, 9, dt);
        this.bogDepth = THREE.MathUtils.damp(this.bogDepth, 0, 2.2, dt);
        this.winchReelSpeed = 0;
        this.surfaceTickAccum += dt;
        if (this.surfaceTickAccum >= 0.12) {
          this.currentSurface = world.getSurfaceAt(this.footX, this.footZ);
          this.surfaceTickAccum = 0;
        }
        const footCtx = this.stepOnFoot(dt, input, world, particles);
        this.checkMissionCompletion(world);
        return this.buildHudSnapshot(world, footCtx);
      }

      // Step out of the cab when nearly stopped (allowed while hooked so the cable can be released on foot)
      if (input.exitJustPressed && Math.abs(this.forwardSpeed) < 1.6) {
        this.exitVehicle(world);
        return this.buildHudSnapshot(world, this.computeContextAction(world));
      }

      if (this.elapsedSec < 0.08) this.depenetrateFromStatic(world);
      this.elapsedSec += dt;
      this.updateRolloverRecovery(dt, input);

      // 1. Sample ground surface
      this.surfaceTickAccum += dt;
      if (this.surfaceTickAccum >= 0.08) {
        this.currentSurface = world.getSurfaceAt(this.position.x, this.position.z);
        this.surfaceTickAccum = 0;
      }

      // 2. Driving physics
      const throttleCmd = input.throttle - input.brake;
      const prevFwdSpeed = this.forwardSpeed;

      // Terrain resistance multiplier
      let terrainDrag = 1.0;
      let maxSpd = this.stats.maxSpeed;
      let grip = this.stats.gripSnow;
      // Traction multiplier: deep snow bogs the wheels down (tyre upgrades / snow chains reduce the penalty),
      // ice spins the wheels, packed snow / asphalt give full drive.
      let accelMult = 1.0;
      if (this.currentSurface === 'asphalt') {
        grip = this.stats.gripAsphalt;
        terrainDrag = 0.85;
      } else if (this.currentSurface === 'ice') {
        grip = this.stats.gripIce;
        terrainDrag = 0.55;
        accelMult = 0.85;
      } else if (this.currentSurface === 'deep_snow') {
        grip = this.stats.gripSnow * 0.92;
        terrainDrag = 1.35 + this.stats.deepSnowPenalty * 2.1;
        maxSpd = this.stats.maxSpeed * (1 - this.stats.deepSnowPenalty * 0.72);
        accelMult = Math.max(0.35, 1 - this.stats.deepSnowPenalty * 1.9);
      }

      // Towing drag slows top speed slightly when pulling heavy vehicle
      if (this.attachedVehicle) {
        maxSpd *= 0.72;
      }

      // Slope gravity along heading
      const gx = this.position.x + Math.sin(this.yaw) * 1.4;
      const gz = this.position.z + Math.cos(this.yaw) * 1.4;
      const slopeFwd = (world.groundHeightAt(gx, gz) - world.groundHeightAt(this.position.x, this.position.z)) / 1.4;
      const slopeAccel = -slopeFwd * 9.8 * 1.35;

      // v11 P5: critical damage (<25%) saps engine power by 15% — the player feels the truck dying
      this.damagePowerFactor = this.health > 0 && this.health < this.maxHealth * 0.25 ? 0.85 : 1;

      // Acceleration / braking / reversing — v10: engine response, low-speed torque, grip-limited brakes
      this.surfaceGrip = grip;
      const vAbs0 = Math.abs(this.forwardSpeed);
      const driveIn = Math.max(0, throttleCmd);
      this.throttleOut = THREE.MathUtils.damp(this.throttleOut, driveIn, this.stats.throttleResponse, dt);
      if (driveIn < 0.02) this.throttleOut = 0;
      // low-end torque (towing / climbing out of deep snow) fades out as speed builds
      const torqueBlend = 1 - THREE.MathUtils.smoothstep(vAbs0, 2.0, 7.0);
      const torqueFactor = 1 + (this.stats.lowSpeedTorque - 1) * torqueBlend;
      // brake pedal builds pressure over a short time (antiSlip = faster bite); deceleration is grip-limited
      const pedalBrake = input.brake > 0.05 ? input.brake : 0;
      this.brakeBuild = THREE.MathUtils.damp(this.brakeBuild, pedalBrake, 7 + this.stats.antiSlipLevel * 2.2, dt);
      if (pedalBrake < 0.02) this.brakeBuild = 0;
      const brakePower = Math.min(this.stats.brakePower, grip * 9.81 * 0.95) * accelMult;
      if (input.throttle > 0.05) {
        if (this.forwardSpeed < -0.5) {
          this.forwardSpeed += brakePower * input.throttle * dt;
        } else {
          this.forwardSpeed += (this.stats.accel * accelMult * torqueFactor * this.throttleOut * this.damagePowerFactor + slopeAccel) * dt;
        }
      } else if (input.brake > 0.05) {
        if (this.forwardSpeed > 0.6) {
          this.forwardSpeed -= brakePower * this.brakeBuild * dt;
          if (this.forwardSpeed < 0.6) this.forwardSpeed = 0;
        } else {
          this.forwardSpeed -= this.stats.accel * accelMult * 0.72 * torqueFactor * input.brake * this.damagePowerFactor * dt;
        }
      } else {
        this.forwardSpeed += slopeAccel * dt;
        const drag = 2.6 * terrainDrag * dt;
        if (Math.abs(this.forwardSpeed) <= drag) this.forwardSpeed = 0;
        else this.forwardSpeed -= Math.sign(this.forwardSpeed) * drag;
      }

      if (input.handbrake) {
        this.forwardSpeed *= Math.max(0, 1 - 3.2 * dt);
      }

      this.forwardSpeed = THREE.MathUtils.clamp(this.forwardSpeed, -this.stats.reverseSpeed, maxSpd);

      // === v10 Steering: progressive, speed-sensitive, bicycle-model yaw with a tyre-grip ceiling ===
      const vAbs = Math.abs(this.forwardSpeed);
      const steerRatio = Math.min(1, vAbs / Math.max(1, this.stats.maxSpeed));
      // lock shrinks with speed: full lock when slow, only a fraction at top speed (no high-speed twitch)
      const steerLimit = this.stats.maxSteerAngle * (1 - this.stats.highSpeedSteerFalloff * Math.pow(steerRatio, 1.35));
      const steerIn = THREE.MathUtils.clamp(input.steer, -1, 1);
      this.steerIntent = Math.abs(steerIn);
      const targetSteer = steerIn * steerLimit;
      const releasing = Math.abs(steerIn) < 0.06;
      const steerLambda = releasing ? this.stats.steerReturnRate : this.stats.steerRate * (1 - 0.32 * steerRatio);
      const prevSteerAngle = this.steerAngle;
      let nextSteer = THREE.MathUtils.damp(this.steerAngle, targetSteer, steerLambda, dt);
      // hard cap on steering-wheel angular velocity — no instantaneous snaps
      const maxSteerStep = this.stats.steerMaxRate * dt;
      nextSteer = THREE.MathUtils.clamp(nextSteer, prevSteerAngle - maxSteerStep, prevSteerAngle + maxSteerStep);
      this.steerAngle = nextSteer;

      const moveSign = this.forwardSpeed >= -0.05 ? 1 : -1;
      // tyre lateral-grip ceiling: |v * yawRate| <= grip * g * 0.9 — ice / deep snow turn wider (understeer)
      const aLatMax = Math.max(1.2, grip * 9.81 * 0.9);
      const gripSteerFactor = 0.70 + 0.30 * grip;
      let rawYawRate = (this.forwardSpeed / this.stats.wheelbase) * Math.tan(this.steerAngle) * gripSteerFactor * (input.handbrake ? 1.45 : 1.0);
      const yawCap = Math.min(2.15, Math.max(0.35, aLatMax / Math.max(vAbs, 1.2)));
      rawYawRate = THREE.MathUtils.clamp(rawYawRate, -yawCap, yawCap);
      // low-speed pivot assist (tracked vehicles can spin almost on the spot); fades out smoothly, no hard threshold
      const pivotBlend = 1 - THREE.MathUtils.smoothstep(vAbs, 0.25, 1.9);
      const driveIntent = THREE.MathUtils.clamp(Math.abs(input.throttle - input.brake), 0, 1);
      this.pivotYaw = driveIntent > 0.08 ? steerIn * moveSign * this.stats.pivotRate * pivotBlend * Math.min(1, driveIntent * 1.4) : 0;
      this.yawRate = THREE.MathUtils.damp(this.yawRate, rawYawRate + this.pivotYaw, 9.5, dt);
      this.yaw += this.yawRate * dt;
      this.longAccel = THREE.MathUtils.damp(this.longAccel, dt > 0.0001 ? (this.forwardSpeed - prevFwdSpeed) / dt : 0, 7, dt);

      // Lateral slip (stronger on ice or handbrake)
      const centrifugal = this.forwardSpeed * this.yawRate * (this.currentSurface === 'ice' ? 4.8 : 2.6);
      this.lateralSpeed += centrifugal * dt;
      const latGrip = input.handbrake ? grip * 0.38 : grip;
      this.lateralSpeed *= Math.pow(Math.max(0.02, 1 - latGrip), dt * 11.5);
      this.slipIntensity = THREE.MathUtils.clamp(Math.abs(this.lateralSpeed) / 6.5, 0, 1);

      // v9 P4: longitudinal wheel slip from real physics — requested drive (accel × traction) vs delivered Δv
      const driveMag = Math.abs(throttleCmd);
      let slipTarget = 0;
      if (driveMag > 0.08 && Math.abs(this.forwardSpeed) < maxSpd * 0.97) {
        // engine demand vs what the tyres actually delivered: on deep snow / ice accelMult < 1 (and hills cut Δv)
        const reqAccel = Math.max(0.5, this.stats.accel * driveMag);
        const delivered = Math.max(0, ((this.forwardSpeed - prevFwdSpeed) / Math.max(dt, 1e-4)) * Math.sign(throttleCmd));
        const loss = THREE.MathUtils.clamp(1 - delivered / reqAccel, 0, 1);
        const surfaceSpin =
          this.currentSurface === 'ice' ? 0.4 : this.currentSurface === 'deep_snow' ? 0.22 + this.stats.deepSnowPenalty * 1.4 : 0;
        slipTarget = THREE.MathUtils.clamp(loss * (0.5 + surfaceSpin * 1.25) + (delivered < 0.4 ? surfaceSpin : 0), 0, 1);
      }
      // once bogged the tyres keep spinning until the truck climbs out
      if (this.bogDepth > 0.2 && driveMag > 0.08) slipTarget = Math.max(slipTarget, Math.min(1, this.bogDepth * 1.25));
      this.wheelSlip = THREE.MathUtils.damp(this.wheelSlip, slipTarget, 10, dt);
      // deep-snow bog: sinks while the wheels spin with little ground speed, floats out as the truck keeps moving
      const softSnow = this.currentSurface === 'deep_snow';
      const bogTarget = softSnow
        ? THREE.MathUtils.clamp(
            (this.wheelSlip - 0.08) * 1.6 +
              (this.wheelSlip > 0.18 && Math.abs(this.forwardSpeed) < 4 ? 0.22 : 0) -
              Math.abs(this.forwardSpeed) * 0.025,
            0,
            1
          )
        : 0;
      this.bogDepth = THREE.MathUtils.damp(this.bogDepth, bogTarget, softSnow ? 2.2 : 2.4, dt);

      // Integrate position
      const fwdX = Math.sin(this.yaw);
      const fwdZ = Math.cos(this.yaw);
      const latX = Math.cos(this.yaw);
      const latZ = -Math.sin(this.yaw);
      const dx = (fwdX * this.forwardSpeed + latX * this.lateralSpeed) * dt;
      const dz = (fwdZ * this.forwardSpeed + latZ * this.lateralSpeed) * dt;

      this.position.x += dx;
      this.position.z += dz;
      const stepDist = Math.hypot(dx, dz);
      this.distanceTraveled += stepDist;

      // Soft valley boundary clamp
      const r = Math.hypot(this.position.x, this.position.z);
      if (r > 72) {
        const s = 72 / r;
        this.position.x *= s;
        this.position.z *= s;
        this.forwardSpeed *= 0.25;
      }

      // === v10 chassis attitude: 4-wheel ground sampling → suspension travel → body roll/pitch → rollover ===
      this.updateChassisDynamics(dt, world);

      // 3. Static Obstacle Collisions
      this.resolveStaticCollisions(world, particles);

      // 4. Tire Tracks
      this.trackAccum += stepDist;
      if (this.trackAccum >= 0.42) {
        world.markTireTracks(
          this.position.x,
          this.position.z,
          this.yaw,
          this.stats.def.halfWidth * 0.72,
          this.stats.def.id === 'tracked_rover' ? 0.65 : 0.42,
          this.currentSurface === 'ice'
        );
        this.trackAccum = 0;

        // Tire spray in snow
        if (Math.abs(this.forwardSpeed) > 3.5 && this.currentSurface !== 'asphalt') {
          particles.emitSpray(
            this.position.x - fwdX * 1.6,
            this.position.y + 0.25,
            this.position.z - fwdZ * 1.6,
            -fwdX,
            -fwdZ,
            2,
            Math.abs(this.forwardSpeed) * 0.5
          );
        }
      }

      // v9 P4: spinning tyres throw a snow rooster tail even while the truck barely moves (slip / bog)
      const throwFactor = Math.max(this.wheelSlip - 0.15, this.bogDepth * 0.9);
      if (throwFactor > 0.05 && this.currentSurface !== 'asphalt' && Math.abs(this.forwardSpeed) < 7) {
        this.slipSprayAccum += dt;
        if (this.slipSprayAccum >= 0.055) {
          this.slipSprayAccum = 0;
          const rX = this.position.x - fwdX * 1.55;
          const rZ = this.position.z - fwdZ * 1.55;
          const hw = this.stats.def.halfWidth * 0.72;
          for (const side of [-1, 1]) {
            particles.emitSpray(
              rX + latX * hw * side,
              this.position.y + 0.2,
              rZ + latZ * hw * side,
              -fwdX * 0.5 + latX * side * 0.45,
              -fwdZ * 0.5 + latZ * side * 0.45,
              this.bogDepth > 0.35 ? 3 : 2,
              2.2 + throwFactor * 4.5
            );
          }
        }
      } else {
        this.slipSprayAccum = 0;
      }

      // 5. Snow Plowing & Blade Snow Accumulation
      const bladeX = this.position.x + fwdX * (this.stats.def.halfLength + 0.35);
      const bladeZ = this.position.z + fwdZ * (this.stats.def.halfLength + 0.35);
      this.isPlowing = this.forwardSpeed > 0.7 && this.currentSurface !== 'ice';
      if (this.isPlowing) {
        this.snowQueryAccum += dt;
        const cleared = world.clearSnowAt(bladeX, bladeZ, this.stats.plowWidth * 0.52, this.stats.plowPower);
        if (cleared > 0) {
          this.plowLoad = Math.min(1, this.plowLoad + cleared * 0.0045);
          // Emit directional snow spray off blade edges
          if (this.snowQueryAccum >= 0.04) {
            this.snowQueryAccum = 0;
            const perpX = Math.cos(this.yaw);
            const perpZ = -Math.sin(this.yaw);
            const hw = this.stats.plowWidth * 0.45;
            particles.emitSpray(bladeX + perpX * hw, this.position.y + 0.3, bladeZ + perpZ * hw, perpX, perpZ, 2, 4.2);
            particles.emitSpray(bladeX - perpX * hw, this.position.y + 0.3, bladeZ - perpZ * hw, -perpX, -perpZ, 2, 4.2);
          }
        } else {
          this.plowLoad = Math.max(0, this.plowLoad - dt * 0.38);
        }
      } else {
        this.plowLoad = Math.max(0, this.plowLoad - dt * 0.5);
      }

      // 6. Pushable / Shrinkable Snow Mounds
      for (const m of world.mounds) {
        if (m.cleared) continue;
        const mdx = m.x - bladeX;
        const mdz = m.z - bladeZ;
        const dist = Math.hypot(mdx, mdz);
        const touchR = m.radius + this.stats.plowWidth * 0.48;
        if (dist < touchR) {
          const pushPower = Math.max(0.2, this.stats.plowPower * (0.45 + Math.abs(this.forwardSpeed) * 0.08));
          const nx = dist > 0.01 ? mdx / dist : fwdX;
          const nz = dist > 0.01 ? mdz / dist : fwdZ;

          // Physically push mound slightly forward!
          const slide = (pushPower * 3.0 / m.hardness) * dt;
          m.x += nx * slide;
          m.z += nz * slide;
          // Disperse mound health
          m.health -= (pushPower * 0.85 / m.hardness) * dt;
          // Slow player vehicle slightly for tactile snow weight
          this.forwardSpeed *= Math.max(0.65, 1 - 0.9 * m.hardness * dt);
          this.plowLoad = Math.min(1, this.plowLoad + dt * 0.9);
          particles.emitSpray(m.x, world.groundHeightAt(m.x, m.z) + 0.5, m.z, nx, nz, 3, 4.5);

          if (m.health <= 0.12) {
            m.cleared = true;
            m.mesh.visible = false;
            this.moundsCleared++;
            this.coinsEarnedInRun += Math.round(25 * this.stats.coinBonusMult);
            particles.emitBurst(m.x, world.groundHeightAt(m.x, m.z), m.z, 26);
            soundManager.playMoundPop();
            soundManager.playCoin();
            this.onFloatingReward?.(Math.round(25 * this.stats.coinBonusMult));
            this.showBanner(this.registerFlowStep('雪堆已推散！'), 1.8);
          } else {
            m.radius = Math.max(0.55, m.initialRadius * (0.38 + m.health * 0.62));
            m.mesh.scale.set(m.radius * 1.2, m.radius * 0.65 * Math.max(0.35, m.health), m.radius * 1.2);
            m.mesh.position.set(m.x, world.groundHeightAt(m.x, m.z) + m.radius * 0.25, m.z);
          }
        }
      }

      // 7. Collide gently with un-cleared road obstacles
      for (const ob of world.obstacles) {
        if (ob.cleared) continue;
        const odx = this.position.x - ob.x;
        const odz = this.position.z - ob.z;
        const d = Math.hypot(odx, odz);
        const minD = ob.radius * 0.72 + this.stats.def.halfWidth;
        if (d < minD && d > 0.001) {
          const nx = odx / d;
          const nz = odz / d;
          this.position.x = ob.x + nx * minD;
          this.position.z = ob.z + nz * minD;
          if (Math.abs(this.forwardSpeed) > 3.5) {
            particles.emitSparks(
              ob.x + nx * ob.radius * 0.72,
              world.groundHeightAt(this.position.x, this.position.z) + 0.8,
              ob.z + nz * ob.radius * 0.72,
              Math.min(16, Math.round(5 + Math.abs(this.forwardSpeed) * 0.8)),
              -nx,
              -nz
            );
          }
          this.applyCollisionImpact(Math.abs(this.forwardSpeed) * 0.65);
          this.forwardSpeed *= -0.25;
        }
      }

      // 8. Winch / Stranded Vehicle Towing Physics
      this.updateWinchPhysics(dt, world, input, particles);

      // 9. Context-sensitive Tool Action handling
      const contextAction = this.computeContextAction(world);
      this.handleActionInput(dt, input, world, particles, contextAction);

      // Sync Y position to terrain heightfield
      this.position.y = world.groundHeightAt(this.position.x, this.position.z);

      // 11. Continuous Audio Update
      soundManager.updateContinuous({
        vehicleId: this.stats.def.id,
        speedRatio: Math.abs(this.forwardSpeed) / Math.max(1, this.stats.maxSpeed),
        throttle: throttleCmd,
        isPlowing: this.isPlowing && this.plowLoad > 0.1,
        slipIntensity: this.slipIntensity,
        winchReeling: this.winchReeling,
        winchTension: this.winchTension,
      });

      // 12. Mission End Checks
      this.checkMissionCompletion(world);

      return this.buildHudSnapshot(world, contextAction);
    }

    return this.buildHudSnapshot(world, { kind: 'none', label: '任务结束' });
  }

  /**
   * v10: real chassis attitude.
   *  - samples the ground height at the four wheel corners (FL, FR, RL, RR)
   *  - derives terrain roll/pitch, per-wheel suspension compression and ground contact
   *  - integrates body roll/pitch as spring-damper DOFs excited by lateral/longitudinal load transfer,
   *    winch side-pull and the terrain slope
   *  - tips the vehicle over (rollover → health zeroed → mission fails) once the total roll passes the flip angle
   */
  private updateChassisDynamics(dt: number, world: RescueWorld) {
    const str = this.stats;
    const g = 9.81;
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const halfWb = str.wheelbase * 0.5;
    const halfTr = str.wheelTrack * 0.5;
    const px = this.position.x, pz = this.position.z;
    const hFL = world.groundHeightAt(px + sinY * halfWb - cosY * halfTr, pz + cosY * halfWb + sinY * halfTr);
    const hFR = world.groundHeightAt(px + sinY * halfWb + cosY * halfTr, pz + cosY * halfWb - sinY * halfTr);
    const hRL = world.groundHeightAt(px - sinY * halfWb - cosY * halfTr, pz - cosY * halfWb + sinY * halfTr);
    const hRR = world.groundHeightAt(px - sinY * halfWb + cosY * halfTr, pz - cosY * halfWb - sinY * halfTr);
    const hFront = (hFL + hFR) * 0.5, hRear = (hRL + hRR) * 0.5;
    const hRight = (hFR + hRR) * 0.5, hLeft = (hFL + hRL) * 0.5;
    // small-angle terrain attitude: + pitch = nose down, + roll = lean left (right side higher)
    this.groundPitch = THREE.MathUtils.clamp((hRear - hFront) / str.wheelbase, -0.6, 0.6);
    this.groundRoll = THREE.MathUtils.clamp((hRight - hLeft) / str.wheelTrack, -0.6, 0.6);

    // lateral acceleration demanded by the corner (m/s²) — already capped by tyre grip in the yaw model
    const aLat = this.forwardSpeed * this.yawRate;
    this.lateralAccel = aLat;

    // cross-slope: gravity pulls the car down the lateral gradient (tyres resist)
    this.lateralSpeed -= g * Math.sin(this.groundRoll) * 0.6 * Math.max(0.1, 1 - this.surfaceGrip * 0.75) * dt;

    if (this.rollover) {
      // already tipped: keep rolling over onto the side (same roll DOF, no fake keyframes)
      this.rolloverTimer += dt;
      this.roll = THREE.MathUtils.damp(this.roll, this.rolloverDir * 1.25, 5.5, dt);
      this.rollRate = 0;
      this.tipRate = 0;
      this.forwardSpeed = 0;
      this.lateralSpeed *= 0.8;
      return;
    }

    // v10 tip-load model: the chassis is loaded by lateral acceleration + cross-slope gravity.
    // tip = overturning load as a fraction of the static tipping load (1.0 = centre of mass above the wheel edge).
    // Sign: + = tipping toward the left side (matches shell.rotation.z, + = lean left).
    const slopeTip = this.groundRoll * (str.comHeight / halfTr);
    // v10.1: a quick input at SPEED unloads the inside wheels much harder than the same lateral g at low speed
    // (high yaw-rate = large lateral jerk). Low-speed tight turns / pivot must never trip the chassis.
    // Only a hard steering input at high speed loads the chassis past the grip-limited steady roll (v10.1).
    const speedTrip = THREE.MathUtils.smoothstep(Math.abs(this.forwardSpeed), 13, 17) * 0.9 * this.steerIntent * this.steerIntent;
    let tipEq = (-(aLat / g) * (str.comHeight / halfTr) * str.rollStabilityAssist * (1 + speedTrip) + slopeTip) / str.rollStiffness;
    // winch cable side-pull at the rear anchor tips the body toward the pull
    if (this.attachedVehicle && this.winchTension > 0.01) {
      const sv = this.attachedVehicle;
      const ax = px + sinY * str.def.winchAnchorZ, az = pz + cosY * str.def.winchAnchorZ;
      const ddx = sv.x - ax, ddz = sv.z - az;
      const dd = Math.hypot(ddx, ddz) || 1;
      const latPull = (ddx * cosY - ddz * sinY) / dd; // + = cable pulls toward the right side
      tipEq -= latPull * Math.min(1.2, this.winchTension) * 0.25;
    }
    tipEq = THREE.MathUtils.clamp(tipEq, -1.6, 1.6);
    const om = str.rollOmega, ze = str.rollZeta;
    const tipAcc = om * om * (tipEq - this.tip) - 2 * ze * om * this.tipRate;
    this.tipRate += tipAcc * dt;
    this.tip += this.tipRate * dt;
    // body roll shown to the renderer = suspension part of the tip load (terrain lean is added via groundRoll)
    this.roll = (this.tip - slopeTip / str.rollStiffness) * 0.42;
    this.rollRate = this.tipRate * 0.42;

    // pitch: acceleration squat / braking dive + winch pull (pulling from behind squats the rear → nose up)
    let pitchEq = THREE.MathUtils.clamp(-this.longAccel * 0.0085 * (str.comHeight / 1.1), -0.07, 0.10);
    if (this.attachedVehicle && this.winchTension > 0.01) pitchEq -= Math.min(1.2, this.winchTension) * 0.05;
    const omP = 6.5, zeP = 0.55;
    const pitchAcc = omP * omP * (pitchEq - this.pitch) - 2 * zeP * omP * this.pitchRate;
    this.pitchRate += pitchAcc * dt;
    this.pitch += this.pitchRate * dt;

    // ---- per-wheel suspension travel ----
    const hCenter = (hFL + hFR + hRL + hRR) * 0.25;
    const plane = (x: number, z: number) => hCenter + this.groundRoll * x - this.groundPitch * z;
    const travelMax = str.suspensionTravel;
    const soft = 1 / Math.max(0.4, str.suspensionStiffness);
    const roughAmp = this.currentSurface === 'deep_snow' ? 0.05 : this.currentSurface === 'snow' ? 0.026 : this.currentSurface === 'ice' ? 0.008 : 0;
    const corners: Array<[number, number, number]> = [[-halfTr, halfWb, hFL], [halfTr, halfWb, hFR], [-halfTr, -halfWb, hRL], [halfTr, -halfWb, hRR]];
    for (let i = 0; i < 4; i++) {
      const lx = corners[i][0], lz = corners[i][1], h = corners[i][2];
      const dev = h - plane(lx, lz); // ground pushes this wheel up (+) or the wheel droops (−)
      // deterministic micro-relief of snow surfaces — drives the suspension, not the vehicle position
      const micro = roughAmp * (Math.sin((px + lx) * 2.3 + (pz + lz) * 1.7 + i * 1.3) * 0.6 + Math.sin((px + lx) * 5.1 - (pz + lz) * 3.7 + i) * 0.4);
      // dynamic load transfer: leaning side compresses
      const transfer = -this.roll * (lx / halfTr) * travelMax + this.pitch * (lz / halfWb) * travelMax;
      const comp = travelMax * 0.36 + (dev + micro) * soft + transfer;
      this.wheelTravel[i] = THREE.MathUtils.clamp(comp, 0, travelMax);
      this.wheelContact[i] = dev + micro > -travelMax * 0.62;
    }

    // ---- rollover: the chassis tips once the tip load passes the vehicle's limit ----
    if (Math.abs(this.tip) > str.flipLimit) {
      this.rollover = true;
      this.rolloverDir = this.tip >= 0 ? 1 : -1;
      this.rolloverTimer = 0;
      // v11 P1 (user rule): a rollover no longer ends the run by itself — the player gets 180 s to reel-flip
      // the truck. Success refills 28 % health (heavy-damage tier) and the run continues; abandoning or
      // letting the 180 s run out zeroes the health → 「车辆翻覆，耐久清零」.
      this.rolloverRecoverTimer = 0;
      this.flipProgress = 0;
      this.flipAbandoned = false;
      this.forwardSpeed = 0;
      this.lateralSpeed = 0;
      this.winchReeling = false;
      this.showBanner('车辆翻覆！按住动作键收缆翻正（3:00 内），或放弃救援', 3.4);
      soundManager.playFail();
      this.onHitFeedback?.(0.9);
    }
  }

  private resolveStaticCollisions(world: RescueWorld, particles: SnowParticleSystem) {
    const vr = this.stats.def.halfWidth * 1.08;
    for (const o of world.staticObstacles) {
      if (o.isBox && o.halfW && o.halfD) {
        const dx = this.position.x - o.x;
        const dz = this.position.z - o.z;
        const wx = o.halfW + vr;
        const wz = o.halfD + vr;
        if (Math.abs(dx) < wx && Math.abs(dz) < wz) {
          const ox = wx - Math.abs(dx);
          const oz = wz - Math.abs(dz);
          const impact = Math.abs(this.forwardSpeed);
          if (ox < oz) {
            this.position.x = o.x + Math.sign(dx || 1) * wx;
          } else {
            this.position.z = o.z + Math.sign(dz || 1) * wz;
          }
          if (impact > 2.2) {
            // v11 P5: collision sparks at the contact point (stronger hit → more sparks)
            const cx = THREE.MathUtils.clamp(this.position.x, o.x - o.halfW, o.x + o.halfW);
            const cz = THREE.MathUtils.clamp(this.position.z, o.z - o.halfD, o.z + o.halfD);
            particles.emitSparks(
              cx,
              world.groundHeightAt(this.position.x, this.position.z) + 0.75,
              cz,
              Math.min(18, Math.round(4 + impact * 1.1)),
              Math.sign(dx || 1),
              Math.sign(dz || 1)
            );
            this.applyCollisionImpact(impact);
          }
          this.forwardSpeed *= -0.32;
          this.lateralSpeed *= 0.4;
        }
      } else {
        const dx = this.position.x - o.x;
        const dz = this.position.z - o.z;
        const d = Math.hypot(dx, dz);
        const minD = o.radius + vr;
        if (d < minD && d > 0.001) {
          this.position.x = o.x + (dx / d) * minD;
          this.position.z = o.z + (dz / d) * minD;
          const impact = Math.abs(this.forwardSpeed);
          if (impact > 2.2) {
            particles.emitSparks(
              o.x + (dx / d) * (o.radius + 0.3),
              world.groundHeightAt(this.position.x, this.position.z) + 0.75,
              o.z + (dz / d) * (o.radius + 0.3),
              Math.min(18, Math.round(4 + impact * 1.1)),
              dx / d,
              dz / d
            );
            this.applyCollisionImpact(impact);
          }
          this.forwardSpeed *= -0.3;
        }
      }
    }
  }

  private applyCollisionImpact(speed: number) {
    const rawDmg = Math.max(0, (speed - 2.6) * 2.4) * this.stats.damageMultiplier;
    if (rawDmg > 0.4) {
      this.health = Math.max(0, this.health - rawDmg);
      soundManager.playCollision(Math.min(1.5, speed / 8));
      this.onHitFeedback?.(Math.min(0.85, speed * 0.06));
    }
  }

  /**
   * Push the towed vehicle out of static colliders (same colliders the player truck respects)
   * so a dragged car can never clip through a building, and kill its inward velocity.
   */
  private resolveVanStaticCollisions(sv: ActiveStrandedVehicle, world: RescueWorld) {
    const vr = 1.65; // footprint radius of a stranded vehicle
    for (const o of world.staticObstacles || []) {
      let px = 0;
      let pz = 0;
      if (o.isBox && o.halfW && o.halfD) {
        const dx = sv.x - o.x;
        const dz = sv.z - o.z;
        const wx = o.halfW + vr;
        const wz = o.halfD + vr;
        if (Math.abs(dx) < wx && Math.abs(dz) < wz) {
          const ox = wx - Math.abs(dx);
          const oz = wz - Math.abs(dz);
          if (ox < oz) px = Math.sign(dx || 1) * ox;
          else pz = Math.sign(dz || 1) * oz;
        }
      } else {
        const dx = sv.x - o.x;
        const dz = sv.z - o.z;
        const d = Math.hypot(dx, dz);
        const minD = (o.radius || 0) + vr;
        if (d < minD && d > 0.001) {
          px = (dx / d) * (minD - d);
          pz = (dz / d) * (minD - d);
        }
      }
      if (px !== 0 || pz !== 0) {
        sv.x += px;
        sv.z += pz;
        const pl = Math.hypot(px, pz) || 1;
        const ux = px / pl;
        const uz = pz / pl;
        const vn = sv.vx * ux + sv.vz * uz;
        if (vn < 0) {
          sv.vx -= vn * ux;
          sv.vz -= vn * uz;
        }
      }
    }
    // Soft valley boundary (same 72 m limit as the player)
    const r = Math.hypot(sv.x, sv.z);
    if (r > 70) {
      const s = 70 / r;
      sv.x *= s;
      sv.z *= s;
      sv.vx *= 0.3;
      sv.vz *= 0.3;
    }
  }

  /** Release the winch under overload (cable strain / stalled load) with a clear reason on the HUD */
  private overloadDetach(sv: ActiveStrandedVehicle, world: RescueWorld) {
    sv.vx = 0;
    sv.vz = 0;
    sv.pullTension = 0;
    sv.steerTow = 0;
    this.attachedVehicle = null;
    this.winchTension = 0;
    this.winchReeling = false;
    this.winchReelSpeed = 0;
    this.winchSlack = 0;
    this.winchOverloadTimer = 0;
    sv.safeRing.visible = false;
    world.winchLine.visible = false;
    soundManager.playWinchDetach();
    soundManager.playFail();
    this.showBanner('绞盘过载！钢缆已自动脱开——避开障碍或调整车位后再连接', 3.4);
  }

  private updateWinchPhysics(
    dt: number,
    world: RescueWorld,
    input: DrivingInput,
    particles: SnowParticleSystem
  ) {
    const sv = this.attachedVehicle;
    this.winchReeling = false;
    this.winchReelSpeed = 0;

    if (!sv || sv.rescued) {
      world.winchLine.visible = false;
      this.winchTension = 0;
      this.winchSlack = 0;
      this.winchOverloadTimer = 0;
      return;
    }

    if (input.detachJustPressed) {
      this.detachWinch();
      world.winchLine.visible = false;
      return;
    }

    // Highlight destination safe ring
    sv.safeRing.visible = true;
    const strapBoost = this.stats.equipped.includes('tow_strap') && sv.weight <= 1.2 ? 1.35 : 1.0;

    const anchorX = this.position.x + Math.sin(this.yaw) * this.stats.def.winchAnchorZ;
    const anchorZ = this.position.z + Math.cos(this.yaw) * this.stats.def.winchAnchorZ;
    const anchorY = this.position.y + 0.9;

    const svFrontX = sv.x + Math.sin(sv.yaw) * 1.6;
    const svFrontZ = sv.z + Math.cos(sv.yaw) * 1.6;
    const svY = world.groundHeightAt(sv.x, sv.z) + 0.7;

    const dx = anchorX - svFrontX;
    const dz = anchorZ - svFrontZ;
    const dist = Math.hypot(dx, dz) || 0.001;
    const nx = dx / dist;
    const nz = dz / dist;

    // --- Line load model -------------------------------------------------------------
    // winchForce is rated in tonnes. needForce = minimum rating that can legally hook this vehicle
    // (attach is gated on it), so powerRatio >= 1. The pull is capped by what the winch + the load
    // can actually sustain, instead of a runaway spring force.
    const needForce = sv.weight * 1.55;
    const powerRatio = this.stats.winchForce / Math.max(0.01, needForce);
    const maxLineForce = 5.0 * needForce * Math.min(1.35, powerRatio);
    // Breakaway resistance: deep snowdrift (stuckDepth) + vehicle weight
    const snowHold = 6.0 * sv.weight * (0.35 + sv.stuckDepth * 0.95);
    const breakaway = snowHold * 0.45;

    // Reel in when holding action: realistic drum speed scales with winch rating
    if (input.actionHeld) {
      this.winchReeling = true;
      const reelSpeed = 1.1 + 0.55 * this.stats.winchForce;
      this.winchRestLength = Math.max(RescueSimulation.WINCH_MIN_REST, this.winchRestLength - reelSpeed * dt);
      this.winchReelSpeed = reelSpeed;
    }
    // v9 P4: cable looseness = how much rest-length slack hangs between the drum and the hook (0 taut … 1 fully slack)
    this.winchSlack = THREE.MathUtils.clamp((this.winchRestLength - dist) / Math.max(0.6, this.winchRestLength), 0, 1);

    // Pull force: spring tension when stretched past rest length OR actively reeling, capped by line capacity
    const stretch = Math.max(0, dist - this.winchRestLength);
    let pullForce = 0;
    if (stretch > 0 || this.winchReeling) {
      const k = 14.5 * this.stats.winchForce * strapBoost;
      pullForce = Math.min(maxLineForce, stretch * k + (this.winchReeling ? 13 * this.stats.winchForce : 0));
    }

    this.winchTension = THREE.MathUtils.clamp(pullForce / Math.max(0.01, maxLineForce), 0, 1);

    const vanSpeed = Math.hypot(sv.vx, sv.vz);
    const sepX = this.position.x - sv.x;
    const sepZ = this.position.z - sv.z;
    const sep = Math.hypot(sepX, sepZ);
    const bodyR = this.stats.def.halfLength + 2.1;
    // Target reeled all the way up to our own bumper: the winch is at full pull simply because the
    // load has nowhere left to go. That is NOT an overload — never auto-release there.
    const atBumper = sep <= bodyR + 0.25;

    // Overload protection: max line load held while the target refuses to close distance
    // (snagged on an obstacle / too heavy — it may slide sideways but makes no progress toward
    // the winch), or the drum runs out of cable → auto-release with feedback.
    const closingSpeed = sv.vx * nx + sv.vz * nz; // > 0 while the gap to the truck is shrinking (n points hook → anchor)
    const stalled = !atBumper && pullForce >= maxLineForce * 0.98 && closingSpeed < 0.15;
    if (stalled) this.winchOverloadTimer += dt;
    else this.winchOverloadTimer = Math.max(0, this.winchOverloadTimer - dt * 2.5);
    if (this.winchOverloadTimer > 2.4 || dist > this.stats.winchMaxLen + 1.5) {
      this.overloadDetach(sv, world);
      return;
    }

    // While the line is taut the truck cannot outrun what the winch / towed vehicle can follow:
    // starting a heavy tow feels heavy and the truck never slingshots the van.
    const taut = stretch > 0.02 || this.winchReeling;
    if (taut) {
      const vanTerminal = Math.max(0.4, (maxLineForce - breakaway) / sv.weight / RescueSimulation.WINCH_DAMP_LAMBDA);
      const towLimit = Math.min(vanTerminal, vanSpeed + 0.55) + 0.05;
      // The cable snapping taut brakes the truck hard (≤ 30 m/s²) down to what the load can follow —
      // never an instant teleport, but the throttle can no longer out-muscle the winch line.
      const brakeStep = 30 * dt;
      if (this.forwardSpeed > towLimit) this.forwardSpeed = Math.max(towLimit, this.forwardSpeed - brakeStep);
      else if (this.forwardSpeed < -towLimit) this.forwardSpeed = Math.min(-towLimit, this.forwardSpeed + brakeStep);
    }

    if (pullForce > breakaway) {
      const netPull = pullForce - breakaway;
      const accel = netPull / sv.weight;
      sv.vx += nx * accel * dt;
      sv.vz += nz * accel * dt;
      // Gradually pull free from snowdrift
      sv.stuckDepth = Math.max(0.05, sv.stuckDepth - dt * 0.22 * strapBoost * (pullForce / Math.max(1, snowHold)));

      // Light reaction drag on towing truck
      this.forwardSpeed *= Math.max(0.86, 1 - 0.14 * this.winchTension * dt);

      if (vanSpeed > 0.8 && Math.random() < 0.35) {
        particles.emitSpray(sv.x, svY - 0.3, sv.z, -nx, -nz, 1, 3.0);
      }
    }

    // Damping & integrate stranded vehicle
    sv.vx *= Math.pow(0.08, dt);
    sv.vz *= Math.pow(0.08, dt);
    sv.x += sv.vx * dt;
    sv.z += sv.vz * dt;

    // The towed vehicle collides with buildings/trees and the valley boundary just like the truck
    this.resolveVanStaticCollisions(sv, world);

    // Keep the towed vehicle from clipping through the truck body (bumper contact)
    if (sep < bodyR && sep > 0.01) {
      const push = bodyR - sep;
      const ux = sepX / sep;
      const uz = sepZ / sep;
      sv.x -= ux * push;
      sv.z -= uz * push;
      const approaching = sv.vx * ux + sv.vz * uz;
      if (approaching > 0) {
        sv.vx -= approaching * ux;
        sv.vz -= approaching * uz;
      }
    }

    // Gradually align yaw toward pull direction
    let pullYawDiff = Math.atan2(nx, nz) - sv.yaw;
    while (pullYawDiff > Math.PI) pullYawDiff -= Math.PI * 2;
    while (pullYawDiff < -Math.PI) pullYawDiff += Math.PI * 2;
    if (vanSpeed > 0.45) {
      sv.yaw += pullYawDiff * Math.min(1, dt * 2.2);
    }
    // v9 P4: front wheels steer toward the pull direction + chassis load for the visual rig
    sv.steerTow = THREE.MathUtils.clamp(pullYawDiff, -0.5, 0.5);
    sv.pullTension = this.winchTension;

    // Update 3D mesh
    sv.group.position.set(sv.x, world.groundHeightAt(sv.x, sv.z), sv.z);
    sv.group.rotation.y = sv.yaw;
    sv.group.rotation.z = 0.1 * sv.stuckDepth;

    // Update sagging steel winch cable (recompute hook point after collision resolution)
    const hookX = sv.x + Math.sin(sv.yaw) * 1.6;
    const hookZ = sv.z + Math.cos(sv.yaw) * 1.6;
    world.updateWinchVisual(true, anchorX, anchorY, anchorZ, hookX, svY, hookZ, this.winchTension);

    // Check if dragged into safe zone
    const safeDist = Math.hypot(sv.x - sv.safeX, sv.z - sv.safeZ);
    if (safeDist <= sv.safeRadius) {
      sv.rescued = true;
      sv.safeRing.visible = false;
      sv.group.rotation.z = 0;
      sv.pullTension = 0;
      sv.steerTow = 0;
      this.attachedVehicle = null;
      this.winchTension = 0;
      this.winchReeling = false;
      this.winchReelSpeed = 0;
      this.winchSlack = 0;
      this.winchOverloadTimer = 0;
      world.winchLine.visible = false;
      const bonus = Math.round(90 * this.stats.coinBonusMult);
      this.coinsEarnedInRun += bonus;
      this.onFloatingReward?.(bonus);
      particles.emitBurst(sv.x, world.groundHeightAt(sv.x, sv.z), sv.z, 30);
      soundManager.playRescueChime();
      this.showBanner(this.registerFlowStep(`成功拖救「${sv.label}」！`), 2.8);
    }
  }

  // ------------------------------------------------------------------ on-foot rescue
  private exitVehicle(world: RescueWorld) {
    this.onFoot = true;
    this.alightTimer = 0.62;
    this.hookProgress = 0;
    this.hookKind = null;
    this.cargoProgress = 0;
    this.cargoKind = null;
    this.treatActive = false;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.footX = this.position.x + Math.cos(this.yaw) * 2.1;
    this.footZ = this.position.z - Math.sin(this.yaw) * 2.1;
    this.footYaw = this.yaw;
    this.footSpeed = 0;
    this.footMoving = false;
    this.pushFootOutOfStatics(world);
    this.currentSurface = world.getSurfaceAt(this.footX, this.footZ);
    soundManager.playClick();
    this.showBanner('已下车：可步行救助人员 / 搬运物资 / 车尾挂缆', 2.6);
  }

  private pushFootOutOfStatics(world: RescueWorld) {
    const R = 0.42;
    for (const ob of world.staticObstacles) {
      let nx = 0;
      let nz = 0;
      let minD = 0;
      if (ob.isBox && ob.halfW && ob.halfD) {
        const dx = this.footX - ob.x;
        const dz = this.footZ - ob.z;
        const cx = THREE.MathUtils.clamp(dx, -ob.halfW, ob.halfW);
        const cz = THREE.MathUtils.clamp(dz, -ob.halfD, ob.halfD);
        const ex = dx - cx;
        const ez = dz - cz;
        const d = Math.hypot(ex, ez);
        if (d >= R) continue;
        if (d > 0.001) {
          nx = ex / d;
          nz = ez / d;
          minD = R - d;
        } else {
          const px = ob.halfW - Math.abs(dx);
          const pz = ob.halfD - Math.abs(dz);
          if (px < pz) {
            nx = Math.sign(dx) || 1;
            minD = px + R;
          } else {
            nz = Math.sign(dz) || 1;
            minD = pz + R;
          }
        }
      } else {
        const dx = this.footX - ob.x;
        const dz = this.footZ - ob.z;
        const d = Math.hypot(dx, dz);
        const rr = (ob.radius || 0) + R;
        if (d >= rr) continue;
        nx = d > 0.001 ? dx / d : 1;
        nz = d > 0.001 ? dz / d : 0;
        minD = rr - d;
      }
      this.footX += nx * minD;
      this.footZ += nz * minD;
    }
  }

  private enterVehicle(world: RescueWorld) {
    this.onFoot = false;
    this.alightTimer = 0;
    this.treatActive = false;
    this.cargoProgress = 0;
    this.cargoKind = null;
    this.footMoving = false;
    this.footSpeed = 0;
    let boarded = 0;
    for (const sp of world.strandedPeople) {
      if (sp.state === 'following' && this.passengers < this.stats.def.passengerCapacity) {
        const d = Math.hypot(sp.x - this.position.x, sp.z - this.position.z);
        if (d <= 18) {
          sp.state = 'aboard';
          sp.group.visible = false;
          // A carried casualty boarded straight from the stretcher: drop the carry state cleanly
          if (sp.carried) {
            sp.carried = false;
            const rot = sp.group.rotation as { set?: (x: number, y: number, z: number) => void; x?: number; y?: number; z?: number };
            if (typeof rot.set === 'function') rot.set(0, 0, 0);
            else { rot.x = 0; rot.y = 0; rot.z = 0; }
          }
          this.passengers++;
          boarded++;
        }
      } else if (sp.state === 'following') {
        // Not enough seats: wait next to the vehicle
        this.showBanner(`载员已满（${this.stats.def.passengerCapacity} 人），需要先送达一批`, 2.6);
      }
    }
    // Back in the cab the mechanic is never carrying a stretcher anymore
    this.carriedPersonId = null;
    if (boarded > 0) soundManager.playRescueChime();
    else soundManager.playClick();
    this.showBanner(boarded > 0 ? `已带上 ${boarded} 名获救人员，开车送往绿色安全区！` : '已上车，继续驾驶', 2.2);
  }

  private stepOnFoot(
    dt: number,
    input: DrivingInput,
    world: RescueWorld,
    particles: SnowParticleSystem
  ): ContextAction {
    // Pressing the exit button again gets back in when close enough
    if (input.exitJustPressed) {
      const dVeh = Math.hypot(this.footX - this.position.x, this.footZ - this.position.z);
      if (dVeh <= 3.4) {
        this.enterVehicle(world);
        return this.computeContextAction(world);
      }
    }

    this.treatActive = false;
    const surface = world.getSurfaceAt(this.footX, this.footZ);
    let walkMax = 3.7;
    if (surface === 'deep_snow') walkMax *= 0.42;
    else if (surface === 'snow') walkMax *= 0.84;
    else if (surface === 'ice') walkMax *= 0.72;

    this.footYaw += input.steer * 3.1 * dt;
    const moveCmd = input.throttle - input.brake;
    const targetSpeed = moveCmd > 0.05 ? walkMax * input.throttle : moveCmd < -0.05 ? -walkMax * 0.55 * input.brake : 0;
    this.footSpeed = THREE.MathUtils.damp(this.footSpeed, targetSpeed, 9, dt);

    const fx = Math.sin(this.footYaw);
    const fz = Math.cos(this.footYaw);
    const nx = this.footX + fx * this.footSpeed * dt;
    const nz = this.footZ + fz * this.footSpeed * dt;
    const moved = Math.hypot(nx - this.footX, nz - this.footZ);
    this.footX = nx;
    this.footZ = nz;

    // Crowd separation against the parked vehicle
    const dvx = this.footX - this.position.x;
    const dvz = this.footZ - this.position.z;
    const dv = Math.hypot(dvx, dvz);
    if (dv < 2.0 && dv > 0.001) {
      this.footX = this.position.x + (dvx / dv) * 2.0;
      this.footZ = this.position.z + (dvz / dv) * 2.0;
    }

    const r = Math.hypot(this.footX, this.footZ);
    if (r > 72) {
      this.footX *= 72 / r;
      this.footZ *= 72 / r;
    }
    this.pushFootOutOfStatics(world);
    this.footDistance += moved;
    this.footMoving = moved > 0.003;

    // Footprints in the snow
    if (this.footMoving) {
      this.trackAccum += moved;
      if (this.trackAccum >= 0.6) {
        this.trackAccum = 0;
        world.markTireTracks(this.footX, this.footZ, this.footYaw, 0.2, 0.14, surface === 'ice');
      }
    }

    // Rescued people follow the mechanic through the snow
    const rear = this.getHookAnchor();
    for (const sp of world.strandedPeople) {
      if (sp.state !== 'following') continue;
      if (sp.carried) {
        // Severe casualty rides on the stretcher right behind the mechanic
        sp.x = this.footX - Math.sin(this.footYaw) * 0.95;
        sp.z = this.footZ - Math.cos(this.footYaw) * 0.95;
        sp.group.position.set(sp.x, world.groundHeightAt(sp.x, sp.z) + 0.42, sp.z);
        const rot = sp.group.rotation as { x: number; y: number; z: number; order?: string; set?: (x: number, y: number, z: number, o: string) => void };
        if (typeof rot.set === 'function') rot.set(-Math.PI / 2 * 0.88, this.footYaw, 0, 'YXZ');
        else { rot.x = -Math.PI / 2 * 0.88; rot.y = this.footYaw; }
        // At the vehicle tail the stretcher is loaded automatically
        if (Math.hypot(this.footX - rear.x, this.footZ - rear.z) <= 3.3) {
          if (this.passengers < this.stats.def.passengerCapacity) {
            sp.state = 'aboard';
            sp.carried = false;
            sp.group.visible = false;
            this.passengers++;
            this.carriedPersonId = null;
            soundManager.playRescueChime();
            this.showBanner(`伤员「${sp.label}」已抬上车，开车送往安全区！`, 2.6);
          } else if (input.actionJustPressed) {
            this.showBanner(`载员已满（${this.stats.def.passengerCapacity} 人），需要先送达一批`, 2.4);
          }
        }
        continue;
      }
      const dx = this.footX - sp.x;
      const dz = this.footZ - sp.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.7) {
        const step = Math.min(d - 1.5, 4.6 * dt);
        sp.x += (dx / d) * step;
        sp.z += (dz / d) * step;
      }
      sp.group.position.set(sp.x, world.groundHeightAt(sp.x, sp.z), sp.z);
      const rot = sp.group.rotation as { x?: number; y: number; z?: number; set?: (x: number, y: number, z: number) => void };
      if (typeof rot.set === 'function') rot.set(0, Math.atan2(dx, dz), 0);
      else rot.y = Math.atan2(dx, dz);
    }

    const action = this.computeContextAction(world);

    // --- v9 P3 A-plan: hook / unhook the winch on foot at the vehicle tail (hold 1.2 s → AttachHook clip)
    if ((action.kind === 'attach_winch' || action.kind === 'detach_winch') && action.targetId) {
      if (!input.actionHeld) this.hookArmed = true;
      if (action.kind === 'attach_winch' && action.active === false) {
        this.hookProgress = 0;
        this.hookKind = null;
        if (input.actionJustPressed) {
          const sv = world.strandedVehicles.find((v) => v.id === action.targetId);
          const need = sv ? sv.weight * 1.55 : 0;
          this.showBanner('牵引力不足：需要 ' + need.toFixed(2) + 't，当前 ' + this.stats.winchForce.toFixed(2) + 't —— 升级液压绞盘或装备重型绞盘', 3.2);
          soundManager.playFail();
        }
      } else if (input.actionHeld && this.hookArmed) {
        const kind = action.kind === 'detach_winch' ? 'detach' : 'attach';
        if (this.hookKind !== kind) { this.hookKind = kind; this.hookProgress = 0; }
        this.hookProgress = Math.min(1, this.hookProgress + dt / 1.2);
        if (Math.random() < dt * 4) particles.emitSpray(rear.x, world.groundHeightAt(rear.x, rear.z) + 0.5, rear.z, 0, 0, 1, 1.2);
        if (this.hookProgress >= 1) {
          if (kind === 'attach') this.completeWinchAttach(action.targetId, world);
          else this.detachWinch();
          this.hookProgress = 0;
          this.hookKind = null;
          this.hookArmed = false;
        }
      } else if (this.hookProgress > 0) {
        this.hookProgress = Math.max(0, this.hookProgress - dt * 2.2);
        if (this.hookProgress === 0) this.hookKind = null;
      }
    } else if (this.hookProgress > 0) {
      this.hookProgress = Math.max(0, this.hookProgress - dt * 2.2);
      if (this.hookProgress === 0) this.hookKind = null;
    }

    // --- v9 P6: load / unload cargo ON FOOT at the crate or inside the drop-off ring (hold the action key)
    if ((action.kind === 'pickup_cargo' || action.kind === 'dropoff_cargo') && action.targetId) {
      if (!input.actionHeld) this.cargoArmed = true;
      if (action.active === false) {
        this.cargoProgress = 0;
        this.cargoKind = null;
        if (input.actionJustPressed) {
          soundManager.playFail();
          this.showBanner(action.subLabel || '先把车开到货点旁再搬运', 2.8);
        }
      } else if (input.actionHeld && this.cargoArmed) {
        const kind: 'load' | 'unload' = action.kind === 'pickup_cargo' ? 'load' : 'unload';
        if (this.cargoKind !== kind) { this.cargoKind = kind; this.cargoProgress = 0; }
        this.cargoProgress = Math.min(1, this.cargoProgress + dt / (kind === 'load' ? 1.1 : 1.0));
        if (Math.random() < dt * 4) {
          particles.emitSpray(this.footX, world.groundHeightAt(this.footX, this.footZ) + 0.4, this.footZ, 0, 0.4, 1, 1.4);
        }
        if (this.cargoProgress >= 1) {
          if (kind === 'load') this.completeCargoLoad(action.targetId, world, particles);
          else this.completeCargoUnload(action.targetId, world, particles);
          this.cargoProgress = 0;
          this.cargoKind = null;
          this.cargoArmed = false;
        }
      } else if (this.cargoProgress > 0) {
        this.cargoProgress = Math.max(0, this.cargoProgress - dt * 2.2);
        if (this.cargoProgress === 0) this.cargoKind = null;
      }
    } else if (this.cargoProgress > 0) {
      this.cargoProgress = Math.max(0, this.cargoProgress - dt * 2.2);
      if (this.cargoProgress === 0) this.cargoKind = null;
    }

    // --- v11 P1: stranded-vehicle recovery prep on foot — inspect (tap) then shovel drive-wheel snow (hold 1.5 s)
    if ((action.kind === 'inspect_vehicle' || action.kind === 'shovel_snow') && action.targetId) {
      const sv = world.strandedVehicles.find((v) => v.id === action.targetId);
      if (action.kind === 'inspect_vehicle') {
        this.shovelProgress = 0;
        this.shovelKind = null;
        if (input.actionJustPressed && sv) {
          sv.diagnosed = true;
          soundManager.playObjectivePing?.();
          this.showBanner(`检查结果：${sv.label} 陷雪 ${Math.round(sv.stuckDepth * 100)}% · 先清理驱动轮积雪再挂缆`, 2.8);
        }
      } else if (sv) {
        if (!input.actionHeld) this.shovelArmed = true;
        if (input.actionHeld && this.shovelArmed) {
          if (this.shovelKind !== 'shovel') { this.shovelKind = 'shovel'; this.shovelProgress = 0; }
          this.shovelProgress = Math.min(1, this.shovelProgress + dt / 1.5);
          if (Math.random() < dt * 5) {
            particles.emitSpray(sv.x, world.groundHeightAt(sv.x, sv.z) + 0.4, sv.z, 0, 0.8, 2, 1.6);
          }
          if (this.shovelProgress >= 1) {
            sv.prepared = true;
            sv.stuckDepth = Math.max(0.05, sv.stuckDepth * 0.75);
            this.shovelProgress = 0;
            this.shovelKind = null;
            this.shovelArmed = false;
            particles.emitBurst(sv.x, world.groundHeightAt(sv.x, sv.z) + 0.3, sv.z, 14);
            soundManager.playMoundPop();
            this.showBanner(`已清理「${sv.label}」驱动轮积雪：脱困阻力 −25%，去车尾挂缆`, 2.8);
          }
        } else if (this.shovelProgress > 0) {
          this.shovelProgress = Math.max(0, this.shovelProgress - dt * 2.2);
          if (this.shovelProgress === 0) this.shovelKind = null;
        }
      }
    } else if (this.shovelProgress > 0) {
      this.shovelProgress = Math.max(0, this.shovelProgress - dt * 2.2);
      if (this.shovelProgress === 0) this.shovelKind = null;
    }

    if (action.kind === 'treat_person' && action.targetId) {
      if (action.active === false) {
        if (input.actionJustPressed) {
          soundManager.playFail();
          this.showBanner('重伤员需要装备「急救医疗包」才能救治', 2.6);
        }
      } else if (input.actionHeld) {
        const sp = world.strandedPeople.find((p) => p.id === action.targetId);
        if (sp && sp.state === 'waiting') {
          this.treatActive = true;
          const baseTime = sp.severity === 'severe' ? 4.2 : 2.2;
          sp.treatment = Math.min(1, sp.treatment + (dt / baseTime) * this.stats.rescueSpeedMult);
          // v11 P1 — stage 1 of the hold: condition assessment (first 20 %) → reveals the right rescue method
          if (!sp.assessed && sp.treatment >= 0.2) {
            sp.assessed = true;
            soundManager.playObjectivePing?.();
            this.showBanner(
              sp.severity === 'severe'
                ? `检查结果：${sp.label} 重伤失温 —— 继续急救稳定，再用担架转运`
                : `检查结果：${sp.label} 轻度失温/扭伤 —— 可搀扶随行，带到车尾上车`,
              2.8
            );
          }
          if (Math.random() < dt * 6) {
            particles.emitSpray(sp.x, world.groundHeightAt(sp.x, sp.z) + 0.8, sp.z, 0, 0.6, 2, 1.8);
          }
          if (this.elapsedSec - this.treatSoundT > 0.85) {
            this.treatSoundT = this.elapsedSec;
            soundManager.playClick();
          }
          if (sp.treatment >= 1) {
            sp.state = 'following';
            sp.beaconRing.visible = false;
            sp.safeRing.visible = true;
            soundManager.playRescueChime();
            if (sp.severity === 'severe') {
              // Severe casualties cannot walk: they are carried on the stretcher to the vehicle tail
              sp.carried = true;
              this.carriedPersonId = sp.id;
              this.showBanner(this.registerFlowStep(`「${sp.label}」已完成急救：用担架抬到车尾自动装车！`), 3.0);
            } else {
              this.showBanner(this.registerFlowStep(`「${sp.label}」已获救，带回车上！`), 2.8);
            }
          }
        }
      }
    }

    soundManager.updateContinuous({
      vehicleId: this.stats.def.id,
      speedRatio: 0,
      throttle: 0,
      isPlowing: false,
      slipIntensity: 0,
      winchReeling: false,
      winchTension: 0,
    });

    return this.computeContextAction(world);
  }

  private computeContextAction(world: RescueWorld): ContextAction {
    if (this.onFoot) {
      // A-plan: winch hook / unhook only on foot within 2.8 m of the vehicle tail anchor (hold 1.2 s)
      const rear = this.getHookAnchor();
      const dRear = Math.hypot(this.footX - rear.x, this.footZ - rear.z);
      if (dRear <= 2.8) {
        if (this.attachedVehicle) {
          return {
            kind: 'detach_winch',
            label: '解开绞盘',
            subLabel: `按住动作键 1.2 秒解缆 (${Math.round(this.hookProgress * 100)}%)`,
            progress: this.hookProgress,
            active: true,
            targetId: this.attachedVehicle.id,
          };
        }
        let best: ActiveStrandedVehicle | null = null;
        let bestCable = Infinity;
        let bestCenter = 0;
        for (const sv of world.strandedVehicles) {
          if (sv.rescued) continue;
          const center = Math.hypot(this.footX - sv.x, this.footZ - sv.z);
          const hookX = sv.x + Math.sin(sv.yaw) * 1.6;
          const hookZ = sv.z + Math.cos(sv.yaw) * 1.6;
          const cable = Math.hypot(rear.x - hookX, rear.z - hookZ);
          if (cable <= this.stats.winchMaxLen + 0.4 && cable < bestCable) {
            best = sv; bestCable = cable; bestCenter = center;
          }
        }
        if (best) {
          const needForce = best.weight * 1.55;
          if (this.stats.winchForce + 0.01 < needForce) {
            return {
              kind: 'attach_winch',
              label: '牵引力不足',
              subLabel: `${best.label} 需 ${needForce.toFixed(2)}t / 当前 ${this.stats.winchForce.toFixed(2)}t`,
              active: false,
              targetId: best.id,
            };
          }
          return {
            kind: 'attach_winch',
            label: '挂上绞盘',
            subLabel: `${best.label} · 按住动作键 1.2 秒挂缆 (${Math.round(this.hookProgress * 100)}%)`,
            progress: this.hookProgress,
            active: true,
            targetId: best.id,
          };
        }
      }
      // v9 P6 — cargo handling on foot: drop off inside the green ring / load at the crate (hold action key)
      {
        for (const c of world.cargos) {
          if (c.state !== 'loaded') continue;
          const dZone = Math.hypot(this.footX - c.dropoffX, this.footZ - c.dropoffZ);
          if (dZone <= Math.max(2.8, c.radius)) {
            const dTruck = Math.hypot(this.position.x - c.dropoffX, this.position.z - c.dropoffZ);
            if (dTruck > c.radius + 3.5) {
              return { kind: 'dropoff_cargo', label: '搬运物资', subLabel: '把车开进卸货绿圈，再下车卸货', active: false, targetId: c.id };
            }
            return {
              kind: 'dropoff_cargo',
              label: '卸下物资',
              subLabel: `${c.label} · 按住动作键卸货 (${Math.round(this.cargoProgress * 100)}%)`,
              progress: this.cargoProgress,
              active: true,
              targetId: c.id,
            };
          }
        }
        for (const c of world.cargos) {
          if (c.state !== 'waiting') continue;
          const dCrate = Math.hypot(this.footX - c.pickupX, this.footZ - c.pickupZ);
          if (dCrate <= 3.2) {
            if (this.cargoLoaded >= this.stats.def.cargoCapacity) {
              return { kind: 'pickup_cargo', label: '货厢已满', subLabel: '先送达一批物资再回来装', active: false, targetId: c.id };
            }
            const dTruck = Math.hypot(this.position.x - c.pickupX, this.position.z - c.pickupZ);
            if (dTruck > c.radius + 3.5) {
              return { kind: 'pickup_cargo', label: '搬运物资', subLabel: '把车开到货箱旁，再搬上车', active: false, targetId: c.id };
            }
            return {
              kind: 'pickup_cargo',
              label: '搬运物资',
              subLabel: `${c.label} · 按住动作键装车 (${Math.round(this.cargoProgress * 100)}%)`,
              progress: this.cargoProgress,
              active: true,
              targetId: c.id,
            };
          }
        }
      }
      // v9 P6: a waiting casualty right next to the truck takes priority over the 上车 prompt —
      // otherwise a person stranded beside the park spot (e.g. L16 researcher 2 m from the drop-off ring)
      // could never be treated while the mechanic is closer than 3.2 m to the cab. After treatment the
      // person switches to 'following' and the prompt falls through to 上车 (board).
      let near: ActiveStrandedPerson | null = null;
      let nd = 2.7;
      for (const sp of world.strandedPeople) {
        if (sp.state !== 'waiting') continue;
        const d = Math.hypot(this.footX - sp.x, this.footZ - sp.z);
        if (d <= nd) { nd = d; near = sp; }
      }
      if (near) {
        const needsMed = near.severity === 'severe' && !this.stats.equipped.includes('medical_kit');
        const pct = Math.round(near.treatment * 100);
        if (needsMed) {
          return { kind: 'treat_person', label: '需要急救包', subLabel: '重伤员需要装备「急救医疗包」', progress: near.treatment, active: false, targetId: near.id };
        }
        // v11 P1 — step 1 of the person flow: 检查伤情 (first 20 % of the hold). Step 2 depends on the
        // assessed condition: mild → 搀扶随行, severe → 急救稳定后担架转运.
        if (!near.assessed) {
          return {
            kind: 'treat_person',
            label: '检查伤情',
            subLabel: `${near.label} · 按住动作键检查状态 (${pct}%)`,
            progress: near.treatment,
            active: true,
            targetId: near.id,
          };
        }
        return {
          kind: 'treat_person',
          label: near.severity === 'severe' ? '急救重伤员' : '救助受困人员',
          subLabel: `${near.label} · 按住动作键${near.severity === 'severe' ? '急救稳定（后担架转运）' : '搀扶随行'} (${pct}%)`,
          progress: near.treatment,
          active: true,
          targetId: near.id,
        };
      }
      // v11 P1 — stranded-vehicle recovery flow, on foot near the vehicle: 检查（轻点）→ 清理驱动轮积雪（按住）
      if (!this.attachedVehicle) {
        for (const sv of world.strandedVehicles) {
          if (sv.rescued) continue;
          const dS = Math.hypot(this.footX - sv.x, this.footZ - sv.z);
          if (dS <= 4.2) {
            if (!sv.diagnosed) {
              return { kind: 'inspect_vehicle', label: '检查被困车辆', subLabel: `${sv.label} · 轻点动作键查看陷雪情况`, active: true, targetId: sv.id };
            }
            if (!sv.prepared) {
              return {
                kind: 'shovel_snow',
                label: '清理车轮积雪',
                subLabel: `${sv.label} · 按住动作键铲开驱动轮积雪 (${Math.round(this.shovelProgress * 100)}%)`,
                progress: this.shovelProgress,
                active: true,
                targetId: sv.id,
              };
            }
          }
        }
      }
      const dVeh = Math.hypot(this.footX - this.position.x, this.footZ - this.position.z);
      if (dVeh <= 3.2) {
        return { kind: 'enter_vehicle', label: '上车', subLabel: '回到驾驶座' };
      }
      return { kind: 'none', label: '步行搜救中', subLabel: '靠近受困人员后按住动作键' };
    }
    // 1. Currently towing?
    if (this.rollover) {
      const left = Math.max(0, RescueSimulation.FLIP_RECOVER_SEC - this.rolloverRecoverTimer);
      const mm = Math.floor(left / 60);
      const ss = String(Math.floor(left % 60)).padStart(2, '0');
      return {
        kind: 'reel_winch',
        label: '绞盘翻正',
        subLabel: `按住动作键收缆翻正 · 剩余 ${mm}:${ss} (${Math.round(this.flipProgress * 100)}%)`,
        progress: this.flipProgress,
        active: true,
      };
    }
    if (this.attachedVehicle) {
      return {
        kind: 'reel_winch',
        label: '收紧绞盘',
        subLabel: this.winchReeling ? '牵引中...' : '按住拉近车辆',
        active: this.winchReeling,
        progress: 1 - this.attachedVehicle.stuckDepth,
        targetId: this.attachedVehicle.id,
      };
    }

    // 2. (v9 P3 A-plan) Winch hooking now happens ON FOOT at the tail — in the cab you only drive or reel.
    //    Hint when a stranded vehicle is within cable reach from the rear anchor.
    {
      const anchor = this.getHookAnchor();
      for (const sv of world.strandedVehicles) {
        if (sv.rescued) continue;
        const hookX = sv.x + Math.sin(sv.yaw) * 1.6;
        const hookZ = sv.z + Math.cos(sv.yaw) * 1.6;
        if (Math.hypot(anchor.x - hookX, anchor.z - hookZ) <= this.stats.winchMaxLen + 0.4) {
          return {
            kind: 'none',
            label: '可挂缆',
            subLabel: `停车后点「下车」，走到车尾按住动作键挂缆（${sv.label}）`,
            targetId: sv.id,
          };
        }
      }
    }

    // 3. Drop off passenger at safe zone?
    if (this.passengers > 0) {
      for (const sp of world.strandedPeople) {
        if (sp.state !== 'aboard') continue;
        const d = Math.hypot(this.position.x - sp.safeX, this.position.z - sp.safeZ);
        if (d <= sp.safeRadius) {
          return {
            kind: 'dropoff_person',
            label: '送达人员',
            subLabel: '点击安全下车',
            targetId: sp.id,
          };
        }
      }
    }

    // 4. (v9 P6) Cargo drop-off hint comes BEFORE the person-nearby hint: when the loaded truck is parked
    //    inside the drop-off ring right next to a casualty (L16), the cab should explain what to do with the cargo first.
    if (this.cargoLoaded > 0) {
      for (const c of world.cargos) {
        if (c.state !== 'loaded') continue;
        const d = Math.hypot(this.position.x - c.dropoffX, this.position.z - c.dropoffZ);
        if (d <= c.radius + 1.5) {
          return {
            kind: 'dropoff_cargo',
            label: '卸货区',
            subLabel: '停车 → 下车走到绿圈内按住动作键卸货',
            active: false,
            targetId: c.id,
          };
        }
      }
    }

    // 4b. Stranded person nearby? Stop, get out and rescue on foot
    for (const sp of world.strandedPeople) {
      if (sp.state !== 'waiting') continue;
      const d = Math.hypot(this.position.x - sp.x, this.position.z - sp.z);
      if (d <= 8.0) {
        return {
          kind: 'none',
          label: '发现受困人员',
          subLabel: '停车后点「下车」，步行靠近按住动作键救助',
          targetId: sp.id,
        };
      }
    }

    // 5. Cargo pick-up is an ON-FOOT job since v9 P6 (never an instant in-cab transfer).
    //    In the cab we only show a hint; stop, press 「下车」, walk up and hold the action key.

    // 6. Pick up cargo? (hint only — on foot at the crate)
    if (this.cargoLoaded < this.stats.def.cargoCapacity) {
      for (const c of world.cargos) {
        if (c.state !== 'waiting') continue;
        const d = Math.hypot(this.position.x - c.pickupX, this.position.z - c.pickupZ);
        if (d <= c.radius + 1.5) {
          return {
            kind: 'pickup_cargo',
            label: '物资装车点',
            subLabel: '停车 → 下车走到货箱旁按住动作键装车',
            active: false,
            targetId: c.id,
          };
        }
      }
    }

    // 6.5 Field repair (requires repair kit, stationary)
    if (this.repairsLeft > 0 && this.health < this.maxHealth * 0.94 && Math.abs(this.forwardSpeed) < 0.9 && !this.attachedVehicle) {
      return {
        kind: 'use_repair',
        label: '抢修车辆',
        subLabel: `按住维修 · 剩余 ${this.repairsLeft} 次 (${Math.round(this.repairProgress * 100)}%)`,
        progress: this.repairProgress,
        active: true,
      };
    }

    // 7. Clear road obstacle?
    for (const ob of world.obstacles) {
      if (ob.cleared) continue;
      const d = Math.hypot(this.position.x - ob.x, this.position.z - ob.z);
      if (d <= ob.radius + 5.8) {
        return {
          kind: 'clear_obstacle',
          label: '清理障碍',
          subLabel: `${ob.label} · ${ob.kind === 'snow_wall' ? '铲雪车高效' : ob.kind === 'fallen_tree' ? '拖车/履带车高效' : '按住清理'} (${Math.round(ob.progress * 100)}%)`,
          progress: ob.progress,
          targetId: ob.id,
        };
      }
    }

    // 8. Default snowplow push burst when snowplow
    if (this.stats.def.id === 'snowplow') {
      return {
        kind: 'plow_boost',
        label: '强力铲雪',
        subLabel: this.plowBoostCooldown > 0 ? '冷却中' : '推开前方积雪',
        active: this.plowBoostCooldown <= 0,
      };
    }

    return { kind: 'none', label: '工具待命', subLabel: '靠近目标触发' };
  }

  /**
   * v9 P6 — multi-target rescue pacing.
   * Every rescue milestone (cargo load/unload, treat, person delivered, vehicle towed, obstacle, mound)
   * registers here. Completing the next milestone within FLOW_WINDOW seconds extends the chain and pays
   * a rhythm bonus (+10 + 10×chain coins). Returns the banner text (with the chain suffix when chained).
   */
  private registerFlowStep(label: string): string {
    const quick = this.lastFlowAt >= 0 && this.elapsedSec - this.lastFlowAt <= RescueSimulation.FLOW_WINDOW;
    this.flowChain = quick ? this.flowChain + 1 : 1;
    this.lastFlowAt = this.elapsedSec;
    this.flowChainTimer = RescueSimulation.FLOW_WINDOW;
    if (this.flowChain > this.flowChainMax) this.flowChainMax = this.flowChain;
    if (this.flowChain >= 2) {
      const bonus = Math.round((10 + 10 * this.flowChain) * this.stats.coinBonusMult);
      this.coinsEarnedInRun += bonus;
      this.onFloatingReward?.(bonus);
      return `${label} 连续救援×${this.flowChain} 节奏加成+${bonus}`;
    }
    return label;
  }

  /** v9 P6 on-foot cargo load completed after the hold timer. */
  private completeCargoLoad(targetId: string, world: RescueWorld, particles: SnowParticleSystem) {
    const c = world.cargos.find((x) => x.id === targetId);
    if (!c || c.state !== 'waiting') return;
    if (this.cargoLoaded >= this.stats.def.cargoCapacity) {
      soundManager.playFail();
      this.showBanner(`货厢已满（${this.stats.def.cargoCapacity} 批），先送达一批再回来装`, 2.4);
      return;
    }
    c.state = 'loaded';
    c.pickupGroup.visible = false;
    c.dropoffRing.visible = true;
    this.cargoLoaded++;
    particles.emitSpray(c.pickupX, world.groundHeightAt(c.pickupX, c.pickupZ) + 1.0, c.pickupZ, 0, 0.8, 1.5, 2.2);
    soundManager.playCargoThud();
    this.showBanner(this.registerFlowStep(`已把「${c.label}」搬上车，前往绿色卸货点！`), 2.8);
  }

  /** v9 P6 on-foot cargo unload completed after the hold timer. */
  private completeCargoUnload(targetId: string, world: RescueWorld, particles: SnowParticleSystem) {
    const c = world.cargos.find((x) => x.id === targetId);
    if (!c || c.state !== 'loaded') return;
    c.state = 'delivered';
    c.dropoffRing.visible = false;
    this.cargoLoaded = Math.max(0, this.cargoLoaded - 1);
    const bonus = Math.round(65 * this.stats.coinBonusMult);
    this.coinsEarnedInRun += bonus;
    this.onFloatingReward?.(bonus);
    particles.emitBurst(c.dropoffX, world.groundHeightAt(c.dropoffX, c.dropoffZ), c.dropoffZ, 24);
    soundManager.playCargoThud();
    soundManager.playCoin();
    this.showBanner(this.registerFlowStep(`已送达「${c.label}」！`), 2.6);
  }

  /** A-plan winch hook completed (1.2 s hold at the tail): bind cable from the REAL anchor→hook span. */
  private completeWinchAttach(targetId: string, world: RescueWorld) {
    const sv = world.strandedVehicles.find((v) => v.id === targetId);
    if (!sv) return;
    this.attachedVehicle = sv;
    const anchor = this.getHookAnchor();
    const hookX = sv.x + Math.sin(sv.yaw) * 1.6;
    const hookZ = sv.z + Math.cos(sv.yaw) * 1.6;
    const cableDist = Math.hypot(anchor.x - hookX, anchor.z - hookZ);
    this.winchRestLength = Math.max(RescueSimulation.WINCH_MIN_REST, Math.min(this.stats.winchMaxLen, cableDist));
    this.winchOverloadTimer = 0;
    sv.safeRing.visible = true;
    soundManager.playWinchAttach();
    this.showBanner(`已挂钩「${sv.label}」！回到车上按住收紧绞盘并拖至绿圈`, 3.0);
  }

  private handleActionInput(
    dt: number,
    input: DrivingInput,
    world: RescueWorld,
    particles: SnowParticleSystem,
    action: ContextAction
  ) {
    if (action.kind !== 'use_repair') this.repairProgress = 0;

    if (action.kind === 'attach_winch' && action.active === false) {
      if (input.actionJustPressed) {
        const sv = world.strandedVehicles.find((v) => v.id === action.targetId);
        const need = sv ? sv.weight * 1.55 : 0;
        this.showBanner('牵引力不足：需要 ' + need.toFixed(2) + 't，当前 ' + this.stats.winchForce.toFixed(2) + 't —— 升级液压绞盘或装备重型绞盘', 3.4);
        soundManager.playFail();
      }
      return;
    }

    if (action.kind === 'rescue_person' && (input.actionJustPressed || input.actionHeld) && action.targetId) {
      const sp = world.strandedPeople.find((p) => p.id === action.targetId);
      if (sp && sp.state === 'waiting') {
        sp.state = 'aboard';
        sp.group.visible = false;
        sp.safeRing.visible = true;
        this.passengers++;
        soundManager.playRescueChime();
        this.showBanner(`已接上「${sp.label}」，送往绿色安全点！`, 2.6);
      }
      return;
    }

    if (action.kind === 'dropoff_person' && (input.actionJustPressed || input.actionHeld) && action.targetId) {
      const sp = world.strandedPeople.find((p) => p.id === action.targetId);
      if (sp && sp.state === 'aboard') {
        sp.state = 'rescued';
        sp.safeRing.visible = false;
        this.passengers = Math.max(0, this.passengers - 1);
        const bonus = Math.round(70 * this.stats.coinBonusMult);
        this.coinsEarnedInRun += bonus;
        this.onFloatingReward?.(bonus);
        particles.emitBurst(this.position.x, this.position.y, this.position.z, 24);
        soundManager.playRescueChime();
        this.showBanner(this.registerFlowStep(`已安全送达「${sp.label}」！`), 2.6);
      }
      return;
    }

    if (action.kind === 'pickup_cargo' || action.kind === 'dropoff_cargo') {
      // v9 P6: cargo is never transferred from the cab — explain the on-foot flow instead
      if (input.actionJustPressed || input.actionHeld) {
        this.showBanner(action.subLabel || '停车 → 下车走到物资点按住动作键搬运', 2.8);
        if (input.actionJustPressed) soundManager.playClick();
      }
      return;
    }

    if (action.kind === 'clear_obstacle' && input.actionHeld && action.targetId) {
      const ob = world.obstacles.find((x) => x.id === action.targetId);
      if (ob && !ob.cleared) {
        const vid = this.stats.def.id;
        const toolMult =
          ob.kind === 'snow_wall'
            ? vid === 'snowplow' ? 1.7 : vid === 'tracked_rover' ? 1.0 : 0.7
            : ob.kind === 'fallen_tree'
            ? vid === 'tow_truck' || vid === 'tracked_rover' ? 1.5 : 1.0
            : 1.2;
        const rate = (1 / Math.max(0.6, ob.requiredClearTime)) * this.stats.rescueSpeedMult * toolMult;
        ob.progress = Math.min(1, ob.progress + rate * dt);
        if (Math.random() < 0.35) {
          particles.emitSpray(ob.x, world.groundHeightAt(ob.x, ob.z) + 0.7, ob.z, 0, 0, 2, 3.5);
        }
        if (ob.progress >= 1) {
          ob.cleared = true;
          ob.group.visible = false;
          world.clearSnowAt(ob.x, ob.z, 3.8, 1.3);
          const bonus = Math.round(45 * this.stats.coinBonusMult);
          this.coinsEarnedInRun += bonus;
          this.onFloatingReward?.(bonus);
          particles.emitBurst(ob.x, world.groundHeightAt(ob.x, ob.z), ob.z, 26);
          soundManager.playObstacleClear();
          this.showBanner(this.registerFlowStep(`障碍「${ob.label}」已清除！`), 2.2);
        }
      }
      return;
    }

    if (action.kind === 'use_repair' && input.actionHeld) {
      this.repairProgress = Math.min(1, this.repairProgress + dt / 2.4);
      if (Math.random() < dt * 5) particles.emitSpray(this.position.x, this.position.y + 0.9, this.position.z, 0, 0.6, 2, 1.5);
      if (this.repairProgress >= 1) {
        this.repairProgress = 0;
        this.repairsLeft = Math.max(0, this.repairsLeft - 1);
        this.health = Math.min(this.maxHealth, this.health + this.maxHealth * 0.4);
        soundManager.playRescueChime();
        this.showBanner(`车辆已抢修！剩余维修次数：${this.repairsLeft}`, 2.2);
      }
      return;
    }

    if (action.kind === 'plow_boost' && input.actionJustPressed && this.plowBoostCooldown <= 0) {
      this.plowBoostCooldown = 2.4;
      const fx = this.position.x + Math.sin(this.yaw) * 3.8;
      const fz = this.position.z + Math.cos(this.yaw) * 3.8;
      world.clearSnowAt(fx, fz, this.stats.plowWidth * 0.95, 1.5);
      this.plowLoad = 0;
      this.forwardSpeed = Math.min(this.stats.maxSpeed * 1.15, this.forwardSpeed + 4.5);
      particles.emitBurst(fx, this.position.y + 0.4, fz, 26);
      soundManager.playMoundPop();
      this.onHitFeedback?.(0.25);
    }
  }

  private computeObjectives(world: RescueWorld): ObjectiveProgress[] {
    const list: ObjectiveProgress[] = [];

    for (const cz of world.clearZones) {
      list.push({
        id: cz.spec.id,
        kind: 'clear_snow',
        label: `清理 ${cz.spec.label}`,
        current: cz.pct,
        target: cz.spec.targetPct,
        unit: '%',
        done: cz.pct >= cz.spec.targetPct,
      });
    }

    if (this.level.moundTargetCount && world.mounds.length > 0) {
      const target = Math.min(this.level.moundTargetCount, world.mounds.length);
      list.push({
        id: 'mounds',
        kind: 'push_mounds',
        label: '推散积雪堆',
        current: this.moundsCleared,
        target,
        unit: '个',
        done: this.moundsCleared >= target,
      });
    }

    if (world.obstacles.length > 0) {
      const doneCount = world.obstacles.filter((o) => o.cleared).length;
      list.push({
        id: 'obstacles',
        kind: 'clear_obstacle',
        label: '清理道路障碍',
        current: doneCount,
        target: world.obstacles.length,
        unit: '处',
        done: doneCount >= world.obstacles.length,
      });
    }

    if (world.strandedVehicles.length > 0) {
      const doneCount = world.strandedVehicles.filter((v) => v.rescued).length;
      list.push({
        id: 'tow',
        kind: 'tow_vehicle',
        label: '拖救被困车辆',
        current: doneCount,
        target: world.strandedVehicles.length,
        unit: '辆',
        done: doneCount >= world.strandedVehicles.length,
      });
    }

    if (world.strandedPeople.length > 0) {
      const doneCount = world.strandedPeople.filter((p) => p.state === 'rescued').length;
      list.push({
        id: 'people',
        kind: 'rescue_person',
        label: '护送受困人员',
        current: doneCount,
        target: world.strandedPeople.length,
        unit: '人',
        done: doneCount >= world.strandedPeople.length,
      });
    }

    if (world.cargos.length > 0) {
      const doneCount = world.cargos.filter((c) => c.state === 'delivered').length;
      list.push({
        id: 'cargo',
        kind: 'deliver_cargo',
        label: '配送应急物资',
        current: doneCount,
        target: world.cargos.length,
        unit: '批',
        done: doneCount >= world.cargos.length,
      });
    }

    return list;
  }

  private checkMissionCompletion(world: RescueWorld) {
    if (this.ended) return;

    const damagePct = Math.round((1 - this.health / Math.max(1, this.maxHealth)) * 100);

    // Fail conditions
    if (this.health <= 0) {
      this.finish(false, 'destroyed', damagePct, world);
      return;
    }
    if (this.level.timeLimitSec && this.elapsedSec >= this.level.timeLimitSec) {
      this.finish(false, 'time_up', damagePct, world);
      return;
    }

    // Victory condition: all objectives completed
    const objs = this.computeObjectives(world);
    if (objs.length > 0 && objs.every((o) => o.done)) {
      this.finish(true, undefined, damagePct, world);
    }
  }

  private finish(success: boolean, failReason: MissionEndSummary['failReason'], damagePct: number, world?: RescueWorld) {
    this.ended = true;
    this.onFoot = false;
    let failDetail: string | undefined;
    let failAdvice: string[] | undefined;
    let rolledOver = false;
    if (!success) {
      const objs = world ? this.computeObjectives(world) : [];
      // v15 P11 — 失败诊断同样走 tr()（中文模式原样返回）；目标名/单位翻译后再拼接
      const pending = objs.filter((o) => !o.done).map((o) => tr(o.label) + ' ' + Math.round(o.current) + '/' + o.target + tr(o.unit || ''));
      rolledOver = failReason === 'destroyed' && this.rollover;
      if (failReason === 'destroyed') failDetail = tr(this.rollover ? (this.rolloverRecoverTimer >= RescueSimulation.FLIP_RECOVER_SEC ? '车辆翻覆，耐久清零（180 秒内未翻正）' : '车辆翻覆，耐久清零（放弃翻正）') : '车辆耐久耗尽') + (pending.length ? tr('；未完成：') + pending.join(tr('、')) : '');
      else if (failReason === 'time_up') failDetail = pending.length ? tr('超时未完成：') + pending.join(tr('、')) : tr('救援超时');
      else failDetail = pending.length ? tr('未完成：') + pending.join(tr('、')) : tr('任务失败');
      failAdvice = getFailureAdvice(this.level, this.saveRef, this.vehicleId).map((a) => tr(a));
    }
    const timeOk = success && this.elapsedSec <= this.level.twoStarTimeSec;
    const damageOk = success && damagePct <= this.level.threeStarMaxDamage;
    const stars = success ? 1 + (timeOk ? 1 : 0) + (damageOk ? 1 : 0) : 0;

    const baseCoins = success ? this.level.coinReward + (stars - 1) * 45 : 30;
    // in-run bonuses (coinsEarnedInRun) are already scaled by coinBonusMult when granted — don't scale them twice
    const coinsEarned = Math.round(baseCoins * this.stats.coinBonusMult) + this.coinsEarnedInRun;
    const xpEarned = Math.round((success ? this.level.xpReward + stars * 25 : 20) * this.stats.xpBonusMult);

    if (success) soundManager.playVictory();
    else soundManager.playFail();

    this.onMissionEnd?.({
      levelId: this.level.id,
      levelName: this.level.name,
      success,
      failReason,
      rolledOver,
      failDetail,
      failAdvice,
      elapsedSec: Math.round(this.elapsedSec),
      damagePct,
      stars,
      starChecks: {
        mainComplete: success,
        timeOk,
        damageOk,
      },
      coinsEarned,
      xpEarned,
      isFirstClear: false,
      flowChainMax: this.flowChainMax,
      stepsDone: world ? this.computeObjectives(world).filter((o) => o.done).length : 0,
      stepsTotal: world ? this.computeObjectives(world).length : 0,
    });
  }

  private findNearestActiveTarget(world: RescueWorld): { x: number; z: number; label: string } | null {
    // Priority: active drop-offs -> towing destination -> waiting people/vehicles/cargo -> obstacles -> mounds -> clear zone
    if (this.attachedVehicle && !this.attachedVehicle.rescued) {
      return { x: this.attachedVehicle.safeX, z: this.attachedVehicle.safeZ, label: '拖救安全区' };
    }
    for (const sp of world.strandedPeople) {
      if (sp.state === 'aboard') return { x: sp.safeX, z: sp.safeZ, label: '救援送达点' };
    }
    for (const c of world.cargos) {
      if (c.state === 'loaded') return { x: c.dropoffX, z: c.dropoffZ, label: '物资卸货点' };
    }

    const candidates: { x: number; z: number; label: string; d: number }[] = [];
    const push = (x: number, z: number, label: string) => {
      candidates.push({ x, z, label, d: Math.hypot(x - this.position.x, z - this.position.z) });
    };

    world.strandedVehicles.forEach((sv) => !sv.rescued && push(sv.x, sv.z, sv.label));
    world.strandedPeople.forEach((sp) => sp.state === 'waiting' && push(sp.x, sp.z, sp.label));
    world.cargos.forEach((c) => c.state === 'waiting' && push(c.pickupX, c.pickupZ, c.label));
    world.obstacles.forEach((ob) => !ob.cleared && push(ob.x, ob.z, ob.label));
    world.mounds.forEach((m) => !m.cleared && push(m.x, m.z, '积雪堆'));
    world.clearZones.forEach((cz) => {
      if (cz.pct < cz.spec.targetPct) {
        push((cz.spec.x1 + cz.spec.x2) / 2, (cz.spec.z1 + cz.spec.z2) / 2, cz.spec.label);
      }
    });

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.d - b.d);
    return { x: candidates[0].x, z: candidates[0].z, label: candidates[0].label };
  }

  private buildHudSnapshot(world: RescueWorld, contextAction: ContextAction): HudSnapshot {
    const blips: MinimapBlip[] = [
      { x: WORLD_LANDMARKS.base.x, z: WORLD_LANDMARKS.base.z, color: '#38bdf8', kind: 'base' },
      { x: this.position.x, z: this.position.z, color: '#ffffff', kind: 'player' },
    ];
    if (this.onFoot) blips.push({ x: this.footX, z: this.footZ, color: '#fde047', kind: 'player' });

    world.strandedVehicles.forEach((sv) => {
      if (!sv.rescued) {
        blips.push({ x: sv.x, z: sv.z, color: '#f97316', kind: 'objective' });
        if (this.attachedVehicle?.id === sv.id) {
          blips.push({ x: sv.safeX, z: sv.safeZ, color: '#22c55e', kind: 'safe' });
        }
      }
    });
    world.strandedPeople.forEach((sp) => {
      if (sp.state === 'waiting') blips.push({ x: sp.x, z: sp.z, color: '#f43f5e', kind: 'objective' });
      if (sp.state === 'aboard') blips.push({ x: sp.safeX, z: sp.safeZ, color: '#22c55e', kind: 'safe' });
    });
    world.cargos.forEach((c) => {
      if (c.state === 'waiting') blips.push({ x: c.pickupX, z: c.pickupZ, color: '#facc15', kind: 'objective' });
      if (c.state === 'loaded') blips.push({ x: c.dropoffX, z: c.dropoffZ, color: '#22c55e', kind: 'safe' });
    });
    world.obstacles.forEach((ob) => {
      if (!ob.cleared) blips.push({ x: ob.x, z: ob.z, color: '#fb923c', kind: 'objective' });
    });
    world.mounds.forEach((m) => {
      if (!m.cleared) blips.push({ x: m.x, z: m.z, color: '#93c5fd', kind: 'objective' });
    });

    const target = this.findNearestActiveTarget(world);
    let headingDeg: number | null = null;
    let distM: number | null = null;
    if (target) {
      const refX = this.onFoot ? this.footX : this.position.x;
      const refZ = this.onFoot ? this.footZ : this.position.z;
      const dx = target.x - refX;
      const dz = target.z - refZ;
      distM = Math.round(Math.hypot(dx, dz));
      headingDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
    }

    const damagePct = Math.round((1 - this.health / Math.max(1, this.maxHealth)) * 100);
    const speedKmh = Math.round(Math.abs(this.forwardSpeed) * 3.6);
    const objectives = this.computeObjectives(world);
    const stepsTotal = objectives.length;
    const stepsDone = objectives.filter((o) => o.done).length;
    // v15 P11 — 数据层双语：中文是唯一事实来源，HUD 快照在输出边界统一 tr() 成当前语言
    const locObjectives = objectives.map((o) => ({ ...o, label: tr(o.label), unit: tr(o.unit) }));
    const locAction: ContextAction = {
      ...contextAction,
      label: tr(contextAction.label),
      subLabel: contextAction.subLabel ? tr(contextAction.subLabel) : contextAction.subLabel,
    };
    let gear: HudSnapshot['gear'] = 'P';
    if (this.forwardSpeed < -0.5) gear = 'R';
    else if (this.slipIntensity > 0.45 && speedKmh > 12) gear = 'DRIFT';
    else if (speedKmh > 0) gear = 'D';

    return {
      speedKmh,
      gear,
      surface: this.currentSurface,
      healthPct: Math.round((this.health / Math.max(1, this.maxHealth)) * 100),
      damagePct,
      elapsedSec: Math.round(this.elapsedSec),
      timeRemainingSec: this.level.timeLimitSec
        ? Math.max(0, Math.round(this.level.timeLimitSec - this.elapsedSec))
        : null,
      passengers: this.passengers,
      passengerCapacity: this.stats.def.passengerCapacity,
      cargoLoaded: this.cargoLoaded,
      cargoCapacity: this.stats.def.cargoCapacity,
      winchConnected: Boolean(this.attachedVehicle),
      winchTension: this.winchTension,
      winchLength: this.attachedVehicle
        ? Math.round(Math.hypot(this.position.x - this.attachedVehicle.x, this.position.z - this.attachedVehicle.z) * 10) / 10
        : 0,
      winchReeling: this.winchReeling,
      plowLoad: this.plowLoad,
      objectives: locObjectives,
      contextAction: locAction,
      statusBanner: this.statusBanner ? tr(this.statusBanner) : this.statusBanner,
      playerX: this.position.x,
      playerZ: this.position.z,
      playerYaw: this.yaw,
      onFoot: this.onFoot,
      footX: this.footX,
      footZ: this.footZ,
      repairsLeft: this.repairsLeft,
      equipped: this.stats.equipped,
      blips,
      headingToTargetDeg: headingDeg,
      distanceToTargetM: distM,
      activeTargetLabel: target?.label ? tr(target.label) : null,
      coinsEarnedInRun: this.coinsEarnedInRun,
      flowChain: this.flowChain,
      flowChainMax: this.flowChainMax,
      flowChainPct: Math.max(0, Math.min(1, this.flowChainTimer / RescueSimulation.FLOW_WINDOW)),
      stepsDone,
      stepsTotal,
      rollover: this.rollover,
      rolloverTimeLeftSec: this.rollover ? Math.max(0, Math.ceil(RescueSimulation.FLIP_RECOVER_SEC - this.rolloverRecoverTimer)) : 0,
      flipProgress: this.flipProgress,
      flipAbandoned: this.flipAbandoned,
    };
  }
}
