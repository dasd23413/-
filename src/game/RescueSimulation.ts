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
import { VEHICLE_MAP } from './vehicles';
import { ActiveStrandedVehicle, RescueWorld, WORLD_LANDMARKS } from './RescueWorld';
import { SnowParticleSystem } from './SnowParticleSystem';
import { soundManager } from '../audio/SoundManager';

export interface DrivingInput {
  steer: number;            // -1 (right) .. +1 (left) in right-handed yaw frame
  throttle: number;         // 0..1 forward
  brake: number;            // 0..1 brake / reverse
  handbrake: boolean;
  actionHeld: boolean;
  actionJustPressed: boolean;
  detachJustPressed: boolean;
}

interface EffectiveVehicleStats {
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
  fuelCapacity: number;
  fuelBurnRate: number;
  maxHealth: number;
  damageMultiplier: number;
  rescueSpeedMult: number;
  coinBonusMult: number;
  xpBonusMult: number;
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

  // Vehicle vitals
  public fuel = 100;
  public health = 100;
  public maxHealth = 100;
  public fuelCapacity = 100;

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

  // Internal timers
  private trackAccum = 0;
  private snowQueryAccum = 0;
  private surfaceTickAccum = 0;
  private serviceTickAccum = 0;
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
    this.stats = this.computeEffectiveStats(vehicleId, save);
    this.fuelCapacity = this.stats.fuelCapacity;
    this.maxHealth = this.stats.maxHealth;
    this.fuel = this.fuelCapacity;
    this.health = this.maxHealth;
    this.position.set(level.spawn.x, 0, level.spawn.z);
    this.yaw = level.spawn.yaw;
  }

  private computeEffectiveStats(vehicleId: VehicleId, save: SaveDataV2): EffectiveVehicleStats {
    const def = VEHICLE_MAP[vehicleId];
    const up: VehicleUpgrades = save.vehicleUpgrades[vehicleId];
    const eq = new Set<EquipmentId>(save.equippedEquipment);

    const hasHeavyWinch = eq.has('heavy_winch');
    const hasChains = eq.has('snow_chains');
    const hasThermal = eq.has('thermal_kit');
    const hasRepairKit = eq.has('repair_kit');
    const hasExtraFuel = eq.has('extra_fuel');

    const garageLv = save.baseUpgrades.garageBay;
    const fuelLv = save.baseUpgrades.fuelDepot;
    const repairLv = save.baseUpgrades.repairShop;
    const dispatchLv = save.baseUpgrades.dispatchCenter;

    return {
      def,
      maxSpeed: def.maxSpeed * (1 + (up.engine - 1) * 0.11),
      reverseSpeed: def.reverseSpeed * (1 + (up.engine - 1) * 0.08),
      accel: def.accel * (1 + (up.engine - 1) * 0.14),
      turnRate: def.turnRate * (1 + (up.antiSlip - 1) * 0.06),
      gripAsphalt: Math.min(0.99, def.gripAsphalt + (up.tires - 1) * 0.015),
      gripSnow: Math.min(0.99, def.gripSnow + (up.tires - 1) * 0.03),
      gripIce: Math.min(0.94, def.gripIce + (up.antiSlip - 1) * 0.055 + (hasChains ? 0.18 : 0)),
      deepSnowPenalty: Math.max(0, def.deepSnowPenalty - (up.tires - 1) * 0.045),
      plowWidth: def.plowWidth + (up.blade - 1) * 0.42,
      plowPower: def.plowPower * (1 + (up.blade - 1) * 0.22),
      winchForce: def.winchForce * (1 + (up.winch - 1) * 0.22) * (hasHeavyWinch ? 1.3 : 1.0),
      winchMaxLen: def.winchMaxLen + (up.winch - 1) * 1.4 + (hasHeavyWinch ? 3.0 : 0),
      fuelCapacity: def.fuelCapacity * (1 + (up.fuelTank - 1) * 0.18) * (hasExtraFuel ? 1.35 : 1.0),
      fuelBurnRate: def.fuelBurnRate * Math.max(0.55, 1 - (up.fuelTank - 1) * 0.05 - (fuelLv - 1) * 0.06),
      maxHealth: def.maxHealth + (repairLv - 1) * 10 + (hasRepairKit ? 20 : 0),
      damageMultiplier: hasRepairKit ? 0.7 : 1.0,
      rescueSpeedMult: hasThermal ? 1.45 : 1.0,
      coinBonusMult: 1 + (garageLv - 1) * 0.06 + (hasThermal ? 0.15 : 0),
      xpBonusMult: 1 + (dispatchLv - 1) * 0.1,
    };
  }

  public showBanner(msg: string, duration = 2.6) {
    this.statusBanner = msg;
    this.bannerTimer = duration;
  }

  public resetToSpawn(world: RescueWorld) {
    this.detachWinch();
    this.position.set(this.level.spawn.x, world.groundHeightAt(this.level.spawn.x, this.level.spawn.z), this.level.spawn.z);
    this.yaw = this.level.spawn.yaw;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.showBanner('车辆已复位至任务起点', 1.8);
  }

  public detachWinch() {
    if (this.attachedVehicle) {
      this.attachedVehicle = null;
      this.winchTension = 0;
      this.winchReeling = false;
      soundManager.playWinchDetach();
      this.showBanner('已断开绞盘钢缆', 1.6);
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

    if (!this.ended) {
      this.elapsedSec += dt;

      // 1. Sample ground surface
      this.surfaceTickAccum += dt;
      if (this.surfaceTickAccum >= 0.08) {
        this.currentSurface = world.getSurfaceAt(this.position.x, this.position.z);
        this.surfaceTickAccum = 0;
      }

      // 2. Fuel check & driving physics
      const hasFuel = this.fuel > 0.2;
      const throttleCmd = hasFuel ? input.throttle - input.brake : 0;

      // Terrain resistance multiplier
      let terrainDrag = 1.0;
      let maxSpd = this.stats.maxSpeed;
      let grip = this.stats.gripSnow;
      if (this.currentSurface === 'asphalt') {
        grip = this.stats.gripAsphalt;
        terrainDrag = 0.85;
      } else if (this.currentSurface === 'ice') {
        grip = this.stats.gripIce;
        terrainDrag = 0.55;
      } else if (this.currentSurface === 'deep_snow') {
        grip = this.stats.gripSnow * 0.92;
        terrainDrag = 1.35 + this.stats.deepSnowPenalty * 2.1;
        maxSpd = this.stats.maxSpeed * (1 - this.stats.deepSnowPenalty * 0.72);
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

      // Acceleration / braking / reversing
      const brakePower = 24.0;
      if (input.throttle > 0.05 && hasFuel) {
        if (this.forwardSpeed < -0.5) {
          this.forwardSpeed += brakePower * dt;
        } else {
          this.forwardSpeed += (this.stats.accel * input.throttle + slopeAccel) * dt;
        }
      } else if (input.brake > 0.05) {
        if (this.forwardSpeed > 0.6) {
          this.forwardSpeed -= brakePower * input.brake * dt;
        } else if (hasFuel) {
          this.forwardSpeed -= this.stats.accel * 0.72 * input.brake * dt;
        } else {
          this.forwardSpeed *= Math.max(0, 1 - 4 * dt);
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

      // Fuel burn
      if (hasFuel && (Math.abs(throttleCmd) > 0.05 || Math.abs(this.forwardSpeed) > 0.8)) {
        const deepMult = this.currentSurface === 'deep_snow' ? 1.45 : 1.0;
        this.fuel = Math.max(0, this.fuel - dt * (0.45 + Math.abs(throttleCmd) * 1.15) * this.stats.fuelBurnRate * deepMult);
      }

      // Steering
      const speedRatio = Math.abs(this.forwardSpeed) / Math.max(1, this.stats.maxSpeed);
      const steerLimit = 0.56 - speedRatio * 0.14;
      const targetSteer = input.steer * steerLimit;
      this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 13, dt);

      const moveSign = this.forwardSpeed >= -0.05 ? 1 : -1;
      const turnFactor = Math.min(1, Math.abs(this.forwardSpeed) / 2.2);
      const effectiveTurn = (this.forwardSpeed * 0.34) * this.steerAngle * this.stats.turnRate * (input.handbrake ? 1.45 : 1.0);
      this.yaw += effectiveTurn * dt * (turnFactor > 0.08 ? 1 : 0.0);
      // Allow slight slow pivoting when pressing brake/throttle gently
      if (Math.abs(this.forwardSpeed) < 1.2 && Math.abs(input.throttle - input.brake) > 0.1 && Math.abs(input.steer) > 0.1) {
        this.yaw += input.steer * moveSign * 0.35 * dt;
      }

      // Lateral slip (stronger on ice or handbrake)
      const centrifugal = this.forwardSpeed * effectiveTurn * (this.currentSurface === 'ice' ? 4.8 : 2.6);
      this.lateralSpeed += centrifugal * dt;
      const latGrip = input.handbrake ? grip * 0.38 : grip;
      this.lateralSpeed *= Math.pow(Math.max(0.02, 1 - latGrip), dt * 11.5);
      this.slipIntensity = THREE.MathUtils.clamp(Math.abs(this.lateralSpeed) / 6.5, 0, 1);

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

      // 3. Static Obstacle Collisions
      this.resolveStaticCollisions(world);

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
            this.showBanner('雪堆已推散！', 1.6);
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
          this.applyCollisionImpact(Math.abs(this.forwardSpeed) * 0.65);
          this.forwardSpeed *= -0.25;
        }
      }

      // 8. Winch / Stranded Vehicle Towing Physics
      this.updateWinchPhysics(dt, world, input, particles);

      // 9. Context-sensitive Tool Action handling
      const contextAction = this.computeContextAction(world);
      this.handleActionInput(dt, input, world, particles, contextAction);

      // 10. Gas & Repair Stations auto-service
      this.handleServiceStations(dt);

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

  private resolveStaticCollisions(world: RescueWorld) {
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
          if (impact > 2.2) this.applyCollisionImpact(impact);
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
          if (impact > 2.2) this.applyCollisionImpact(impact);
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

  private updateWinchPhysics(
    dt: number,
    world: RescueWorld,
    input: DrivingInput,
    particles: SnowParticleSystem
  ) {
    const sv = this.attachedVehicle;
    this.winchReeling = false;

    if (!sv || sv.rescued) {
      world.winchLine.visible = false;
      this.winchTension = 0;
      return;
    }

    if (input.detachJustPressed) {
      this.detachWinch();
      world.winchLine.visible = false;
      return;
    }

    // Highlight destination safe ring
    sv.safeRing.visible = true;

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

    // Reel in when holding action
    if (input.actionHeld) {
      this.winchReeling = true;
      this.winchRestLength = Math.max(4.0, this.winchRestLength - 3.6 * this.stats.winchForce * dt);
    }

    // Safety auto-stretch limit
    const maxLen = this.stats.winchMaxLen + 2.5;
    if (dist > maxLen) {
      this.winchRestLength = Math.min(this.stats.winchMaxLen, dist);
    }

    // Pull force (spring tension when stretched past rest length OR actively reeling)
    const stretch = Math.max(0, dist - this.winchRestLength);
    let pullForce = 0;
    if (stretch > 0 || this.winchReeling) {
      const k = 14.5 * this.stats.winchForce;
      pullForce = Math.min(34 * this.stats.winchForce, stretch * k + (this.winchReeling ? 13 * this.stats.winchForce : 0));
    }

    this.winchTension = THREE.MathUtils.clamp(pullForce / 28, 0, 1);

    // Resistance from snowdrift stuckDepth and vehicle weight
    const snowHold = 6.0 * sv.weight * (0.4 + sv.stuckDepth * 0.9);
    if (pullForce > snowHold * 0.45) {
      const netPull = Math.max(0, pullForce - snowHold * 0.45);
      const accel = netPull / sv.weight;
      sv.vx += nx * accel * dt;
      sv.vz += nz * accel * dt;
      // Gradually pull free from snowdrift
      sv.stuckDepth = Math.max(0.05, sv.stuckDepth - dt * 0.35 * (pullForce / Math.max(1, snowHold)));

      // Light reaction drag on towing truck
      this.forwardSpeed *= Math.max(0.86, 1 - 0.14 * this.winchTension * dt);

      if (Math.hypot(sv.vx, sv.vz) > 0.8 && Math.random() < 0.35) {
        particles.emitSpray(sv.x, svY - 0.3, sv.z, -nx, -nz, 1, 3.0);
      }
    }

    // Damping & integrate stranded vehicle
    sv.vx *= Math.pow(0.08, dt);
    sv.vz *= Math.pow(0.08, dt);
    sv.x += sv.vx * dt;
    sv.z += sv.vz * dt;

    // Gradually align yaw toward pull direction
    const svSpd = Math.hypot(sv.vx, sv.vz);
    if (svSpd > 0.45) {
      const targetYaw = Math.atan2(nx, nz);
      let diff = targetYaw - sv.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      sv.yaw += diff * Math.min(1, dt * 2.2);
    }

    // Keep vehicle from clipping straight through player
    const sep = Math.hypot(this.position.x - sv.x, this.position.z - sv.z);
    if (sep < 3.6 && sep > 0.01) {
      const push = 3.6 - sep;
      sv.x -= ((this.position.x - sv.x) / sep) * push;
      sv.z -= ((this.position.z - sv.z) / sep) * push;
    }

    // Update 3D mesh
    sv.group.position.set(sv.x, world.groundHeightAt(sv.x, sv.z), sv.z);
    sv.group.rotation.y = sv.yaw;
    sv.group.rotation.z = 0.1 * sv.stuckDepth;

    // Update sagging steel winch cable
    world.updateWinchVisual(true, anchorX, anchorY, anchorZ, svFrontX, svY, svFrontZ, this.winchTension);

    // Check if dragged into safe zone
    const safeDist = Math.hypot(sv.x - sv.safeX, sv.z - sv.safeZ);
    if (safeDist <= sv.safeRadius) {
      sv.rescued = true;
      sv.safeRing.visible = false;
      sv.group.rotation.z = 0;
      this.attachedVehicle = null;
      this.winchTension = 0;
      world.winchLine.visible = false;
      const bonus = Math.round(90 * this.stats.coinBonusMult);
      this.coinsEarnedInRun += bonus;
      this.onFloatingReward?.(bonus);
      particles.emitBurst(sv.x, world.groundHeightAt(sv.x, sv.z), sv.z, 30);
      soundManager.playRescueChime();
      this.showBanner(`成功拖救「${sv.label}」！`, 2.6);
    }
  }

  private computeContextAction(world: RescueWorld): ContextAction {
    // 1. Currently towing?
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

    // 2. Near stranded vehicle to attach winch?
    for (const sv of world.strandedVehicles) {
      if (sv.rescued) continue;
      const d = Math.hypot(this.position.x - sv.x, this.position.z - sv.z);
      if (d <= this.stats.winchMaxLen) {
        return {
          kind: 'attach_winch',
          label: '连接绞盘',
          subLabel: `${sv.label} (${Math.round(d)}m)`,
          targetId: sv.id,
        };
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

    // 4. Pick up stranded person?
    if (this.passengers < this.stats.def.passengerCapacity) {
      for (const sp of world.strandedPeople) {
        if (sp.state !== 'waiting') continue;
        const d = Math.hypot(this.position.x - sp.x, this.position.z - sp.z);
        if (d <= 6.2) {
          return {
            kind: 'rescue_person',
            label: '救援上车',
            subLabel: sp.label,
            targetId: sp.id,
          };
        }
      }
    }

    // 5. Drop off cargo?
    if (this.cargoLoaded > 0) {
      for (const c of world.cargos) {
        if (c.state !== 'loaded') continue;
        const d = Math.hypot(this.position.x - c.dropoffX, this.position.z - c.dropoffZ);
        if (d <= c.radius + 1.5) {
          return {
            kind: 'dropoff_cargo',
            label: '卸载物资',
            subLabel: c.label,
            targetId: c.id,
          };
        }
      }
    }

    // 6. Pick up cargo?
    if (this.cargoLoaded < this.stats.def.cargoCapacity) {
      for (const c of world.cargos) {
        if (c.state !== 'waiting') continue;
        const d = Math.hypot(this.position.x - c.pickupX, this.position.z - c.pickupZ);
        if (d <= c.radius + 1.5) {
          return {
            kind: 'pickup_cargo',
            label: '装载物资',
            subLabel: c.label,
            targetId: c.id,
          };
        }
      }
    }

    // 7. Clear road obstacle?
    for (const ob of world.obstacles) {
      if (ob.cleared) continue;
      const d = Math.hypot(this.position.x - ob.x, this.position.z - ob.z);
      if (d <= ob.radius + 5.8) {
        return {
          kind: 'clear_obstacle',
          label: '清理障碍',
          subLabel: `${ob.label} (${Math.round(ob.progress * 100)}%)`,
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

  private handleActionInput(
    dt: number,
    input: DrivingInput,
    world: RescueWorld,
    particles: SnowParticleSystem,
    action: ContextAction
  ) {
    if (action.kind === 'attach_winch' && input.actionJustPressed && action.targetId) {
      const sv = world.strandedVehicles.find((v) => v.id === action.targetId);
      if (sv) {
        this.attachedVehicle = sv;
        const d = Math.hypot(this.position.x - sv.x, this.position.z - sv.z);
        this.winchRestLength = Math.max(4.5, Math.min(this.stats.winchMaxLen, d));
        sv.safeRing.visible = true;
        soundManager.playWinchAttach();
        this.showBanner(`已连接「${sv.label}」，按住收紧绞盘并拖动至绿圈！`, 2.8);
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
        this.showBanner(`已安全送达「${sp.label}」！`, 2.4);
      }
      return;
    }

    if (action.kind === 'pickup_cargo' && (input.actionJustPressed || input.actionHeld) && action.targetId) {
      const c = world.cargos.find((x) => x.id === action.targetId);
      if (c && c.state === 'waiting') {
        c.state = 'loaded';
        c.pickupGroup.visible = false;
        c.dropoffRing.visible = true;
        this.cargoLoaded++;
        soundManager.playCargoThud();
        this.showBanner(`已装载「${c.label}」，前往绿色卸货点！`, 2.6);
      }
      return;
    }

    if (action.kind === 'dropoff_cargo' && (input.actionJustPressed || input.actionHeld) && action.targetId) {
      const c = world.cargos.find((x) => x.id === action.targetId);
      if (c && c.state === 'loaded') {
        c.state = 'delivered';
        c.dropoffRing.visible = false;
        this.cargoLoaded = Math.max(0, this.cargoLoaded - 1);
        const bonus = Math.round(65 * this.stats.coinBonusMult);
        this.coinsEarnedInRun += bonus;
        this.onFloatingReward?.(bonus);
        particles.emitBurst(c.dropoffX, world.groundHeightAt(c.dropoffX, c.dropoffZ), c.dropoffZ, 24);
        soundManager.playCargoThud();
        soundManager.playCoin();
        this.showBanner(`已送达「${c.label}」！`, 2.4);
      }
      return;
    }

    if (action.kind === 'clear_obstacle' && input.actionHeld && action.targetId) {
      const ob = world.obstacles.find((x) => x.id === action.targetId);
      if (ob && !ob.cleared) {
        const rate = (1 / Math.max(0.6, ob.requiredClearTime)) * this.stats.rescueSpeedMult * (this.stats.def.id === 'snowplow' ? 1.25 : 1.0);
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
          this.showBanner(`障碍「${ob.label}」已清除！`, 2.0);
        }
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

  private handleServiceStations(dt: number) {
    this.serviceTickAccum += dt;
    const dGas = Math.hypot(this.position.x - WORLD_LANDMARKS.gas.x, this.position.z - WORLD_LANDMARKS.gas.z);
    if (dGas < WORLD_LANDMARKS.gas.radius && this.fuel < this.fuelCapacity - 0.5) {
      this.fuel = Math.min(this.fuelCapacity, this.fuel + 38 * dt);
      if (this.serviceTickAccum >= 0.45) {
        soundManager.playServiceTick();
        this.serviceTickAccum = 0;
      }
    }

    const dRep = Math.hypot(this.position.x - WORLD_LANDMARKS.repair.x, this.position.z - WORLD_LANDMARKS.repair.z);
    if (dRep < WORLD_LANDMARKS.repair.radius && this.health < this.maxHealth - 0.5) {
      this.health = Math.min(this.maxHealth, this.health + 32 * dt);
      if (this.serviceTickAccum >= 0.45) {
        soundManager.playServiceTick();
        this.serviceTickAccum = 0;
      }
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
      this.finish(false, 'destroyed', damagePct);
      return;
    }
    if (this.level.timeLimitSec && this.elapsedSec >= this.level.timeLimitSec) {
      this.finish(false, 'time_up', damagePct);
      return;
    }

    // Out of fuel far from gas station
    const dGas = Math.hypot(this.position.x - WORLD_LANDMARKS.gas.x, this.position.z - WORLD_LANDMARKS.gas.z);
    if (this.fuel <= 0.1 && Math.abs(this.forwardSpeed) < 0.2 && dGas > WORLD_LANDMARKS.gas.radius + 1) {
      this.finish(false, 'out_of_fuel', damagePct);
      return;
    }

    // Victory condition: all objectives completed
    const objs = this.computeObjectives(world);
    if (objs.length > 0 && objs.every((o) => o.done)) {
      this.finish(true, undefined, damagePct);
    }
  }

  private finish(success: boolean, failReason: MissionEndSummary['failReason'], damagePct: number) {
    this.ended = true;
    const timeOk = success && this.elapsedSec <= this.level.twoStarTimeSec;
    const damageOk = success && damagePct <= this.level.threeStarMaxDamage;
    const stars = success ? 1 + (timeOk ? 1 : 0) + (damageOk ? 1 : 0) : 0;

    const baseCoins = success ? this.level.coinReward + (stars - 1) * 45 : 30;
    const coinsEarned = Math.round((baseCoins + this.coinsEarnedInRun) * this.stats.coinBonusMult);
    const xpEarned = Math.round((success ? this.level.xpReward + stars * 25 : 20) * this.stats.xpBonusMult);

    if (success) soundManager.playVictory();
    else soundManager.playFail();

    this.onMissionEnd?.({
      levelId: this.level.id,
      levelName: this.level.name,
      success,
      failReason,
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
      { x: WORLD_LANDMARKS.gas.x, z: WORLD_LANDMARKS.gas.z, color: '#f59e0b', kind: 'gas' },
      { x: WORLD_LANDMARKS.repair.x, z: WORLD_LANDMARKS.repair.z, color: '#10b981', kind: 'repair' },
      { x: this.position.x, z: this.position.z, color: '#ffffff', kind: 'player' },
    ];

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
      const dx = target.x - this.position.x;
      const dz = target.z - this.position.z;
      distM = Math.round(Math.hypot(dx, dz));
      headingDeg = (Math.atan2(dx, dz) * 180) / Math.PI;
    }

    // Service proximity hint
    let serviceHint: HudSnapshot['serviceHint'] = 'none';
    if (Math.hypot(this.position.x - WORLD_LANDMARKS.gas.x, this.position.z - WORLD_LANDMARKS.gas.z) < WORLD_LANDMARKS.gas.radius) {
      serviceHint = 'gas';
    } else if (Math.hypot(this.position.x - WORLD_LANDMARKS.repair.x, this.position.z - WORLD_LANDMARKS.repair.z) < WORLD_LANDMARKS.repair.radius) {
      serviceHint = 'repair';
    } else if (Math.hypot(this.position.x - WORLD_LANDMARKS.base.x, this.position.z - WORLD_LANDMARKS.base.z) < WORLD_LANDMARKS.base.radius) {
      serviceHint = 'base';
    }

    const damagePct = Math.round((1 - this.health / Math.max(1, this.maxHealth)) * 100);
    const speedKmh = Math.round(Math.abs(this.forwardSpeed) * 3.6);
    let gear: HudSnapshot['gear'] = 'P';
    if (this.forwardSpeed < -0.5) gear = 'R';
    else if (this.slipIntensity > 0.45 && speedKmh > 12) gear = 'DRIFT';
    else if (speedKmh > 0) gear = 'D';

    return {
      speedKmh,
      gear,
      surface: this.currentSurface,
      fuelPct: Math.round((this.fuel / Math.max(1, this.fuelCapacity)) * 100),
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
      objectives: this.computeObjectives(world),
      contextAction,
      statusBanner: this.statusBanner,
      serviceHint,
      playerX: this.position.x,
      playerZ: this.position.z,
      playerYaw: this.yaw,
      blips,
      headingToTargetDeg: headingDeg,
      distanceToTargetM: distM,
      activeTargetLabel: target?.label || null,
      coinsEarnedInRun: this.coinsEarnedInRun,
    };
  }
}
