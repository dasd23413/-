import * as THREE from 'three';
import { CollisionObstacle, SnowMound, TownWorld } from './TownWorld';
import { DriftComboState, VehicleUpgrades } from './types';
import { soundManager } from '../audio/SoundManager';
import { SnowParticleSystem } from './SnowParticleSystem';

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
}

export class VehiclePhysics {
  // Position and Orientation
  public position = new THREE.Vector3(0, 0, 12);
  public yaw = 0; // heading angle in radians (0 = +Z)
  public steerAngle = 0; // current wheel turn angle
  public distanceTraveled = 0;

  // Velocity components
  public forwardSpeed = 0; // m/s along truck heading
  public lateralSpeed = 0; // m/s sideways drift slip
  public angularVelocity = 0;

  // State flags
  public isDrifting = false;
  public isPlowing = false;
  public isBoosting = false;
  public boostTank = 100; // 0 - 100%

  // Drift Combo Tracking
  public combo: DriftComboState = {
    isActive: false,
    comboCount: 1,
    comboMultiplier: 1,
    currentPoints: 0,
    driftAngle: 0,
    timer: 0,
    streakTitle: '',
  };
  private comboGraceTimer = 0;

  // Upgrades
  public upgrades: VehicleUpgrades;

  // Scratch math vectors to avoid GC
  private _bladePos = new THREE.Vector3();
  private _leftSprayPos = new THREE.Vector3();
  private _rightSprayPos = new THREE.Vector3();

  constructor(upgrades: VehicleUpgrades) {
    this.upgrades = upgrades;
  }

  public resetPosition(x = 0, z = 12, yaw = 0) {
    this.position.set(x, 0, z);
    this.yaw = yaw;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.angularVelocity = 0;
    this.steerAngle = 0;
    this.isDrifting = false;
    this.isBoosting = false;
    this.resetCombo();
  }

  public resetCombo() {
    this.combo = {
      isActive: false,
      comboCount: 1,
      comboMultiplier: 1,
      currentPoints: 0,
      driftAngle: 0,
      timer: 0,
      streakTitle: '',
    };
    this.comboGraceTimer = 0;
  }

  /**
   * Main physics step
   */
  public update(
    delta: number,
    input: InputState,
    townWorld: TownWorld,
    particles: SnowParticleSystem,
    onCashEarned: (amount: number, reason: string) => void,
    onDriftComboBanked: (points: number, multiplier: number) => void
  ) {
    const dt = Math.min(delta, 0.05);

    // 1. Upgrade-derived performance parameters
    const maxForwardSpeed = 13.0 + (this.upgrades.engineLevel - 1) * 3.2; // 13m/s (~47km/h) to 25.8m/s (~93km/h)
    const acceleration = 12.0 + (this.upgrades.engineLevel - 1) * 2.8;
    const maxReverseSpeed = -7.0;
    const brakeDecel = 24.0;
    const naturalDrag = 2.4;
    const bladeWidth = 2.4 + (this.upgrades.bladeLevel - 1) * 0.45;
    const traction = 0.88 + (this.upgrades.tractionLevel - 1) * 0.025; // grip retention

    // 2. Nitro Boost logic
    this.isBoosting = false;
    if (input.boost && this.upgrades.nitroBoostLevel > 0 && this.boostTank > 5 && input.forward) {
      this.isBoosting = true;
      this.boostTank = Math.max(0, this.boostTank - dt * 28);
      soundManager.playNitroBoost();
    } else {
      // Slow boost recharge
      this.boostTank = Math.min(100, this.boostTank + dt * 10 * (this.upgrades.nitroBoostLevel * 0.5));
    }

    const currentAccel = acceleration * (this.isBoosting ? 1.6 : 1.0);
    const currentMaxSpeed = maxForwardSpeed * (this.isBoosting ? 1.35 : 1.0);

    // 3. Throttle & Braking
    let throttle = 0;
    if (input.forward) throttle += 1;
    if (input.backward) throttle -= 1;

    if (throttle > 0) {
      if (this.forwardSpeed < 0) {
        // Braking in reverse
        this.forwardSpeed += brakeDecel * dt;
      } else {
        this.forwardSpeed += currentAccel * dt;
        if (this.forwardSpeed > currentMaxSpeed) {
          this.forwardSpeed = currentMaxSpeed;
        }
      }
    } else if (throttle < 0) {
      if (this.forwardSpeed > 0) {
        // Braking forward
        this.forwardSpeed -= brakeDecel * dt;
      } else {
        this.forwardSpeed -= currentAccel * 0.7 * dt;
        if (this.forwardSpeed < maxReverseSpeed) {
          this.forwardSpeed = maxReverseSpeed;
        }
      }
    } else {
      // Natural rolling drag
      const dragLoss = naturalDrag * dt * Math.sign(this.forwardSpeed);
      if (Math.abs(this.forwardSpeed) <= Math.abs(dragLoss)) {
        this.forwardSpeed = 0;
      } else {
        this.forwardSpeed -= dragLoss;
      }
    }

    // 4. Steering Dynamics with Speed-Sensitive Scaling
    const speedRatio = Math.abs(this.forwardSpeed) / maxForwardSpeed;
    const steerLimit = 0.58 - speedRatio * 0.18; // tighter max angle at higher speed
    let targetSteer = 0;
    if (input.left) targetSteer += steerLimit;
    if (input.right) targetSteer -= steerLimit;

    // Smooth steering wheel transition
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 14, dt);

    // 5. Drift Dynamics
    const absSpeed = Math.abs(this.forwardSpeed);
    const isHandbraking = input.handbrake;
    const isTurningHard = Math.abs(this.steerAngle) > 0.28 && absSpeed > 6.0;

    let lateralFriction = traction;
    if (isHandbraking) {
      lateralFriction = 0.65 - (this.upgrades.tractionLevel * 0.02);
      // Handbrake slows down forward speed slightly
      this.forwardSpeed *= (1 - dt * 1.2);
    } else if (isTurningHard) {
      lateralFriction = 0.78;
    }

    // Yaw rotation rate based on steering angle and forward movement
    const turnSensitivity = 2.4 + (this.upgrades.tractionLevel * 0.15);
    const yawDelta = (this.forwardSpeed / 3.2) * this.steerAngle * turnSensitivity * dt;
    this.yaw += yawDelta;

    // Lateral sliding velocity
    // When turning, centrifugal force causes lateral slip
    const centrifugal = this.forwardSpeed * yawDelta * 8.0;
    this.lateralSpeed += centrifugal;
    // Damp lateral speed by lateral friction
    this.lateralSpeed *= Math.pow(1 - lateralFriction, dt * 15);

    // Compute slip angle
    const totalSpeed = Math.sqrt(this.forwardSpeed * this.forwardSpeed + this.lateralSpeed * this.lateralSpeed);
    const slipAngle = Math.abs(Math.atan2(this.lateralSpeed, Math.max(1, Math.abs(this.forwardSpeed))));

    // Drift Detection
    const driftCondition = (slipAngle > 0.18 || isHandbraking) && totalSpeed > 4.5 && Math.abs(this.steerAngle) > 0.1;
    this.isDrifting = driftCondition;

    // 6. Drift Combo Accumulator & Multiplier
    if (this.isDrifting) {
      this.comboGraceTimer = 1.35; // 1.35s grace time to chain into next slide
      this.combo.isActive = true;
      this.combo.timer += dt;
      this.combo.driftAngle = slipAngle;

      // Combo stages
      const previousMultiplier = this.combo.comboMultiplier;
      if (this.combo.timer >= 5.5) {
        this.combo.comboCount = 5;
        this.combo.comboMultiplier = 5;
        this.combo.streakTitle = 'AVALANCHE KING x5';
      } else if (this.combo.timer >= 3.8) {
        this.combo.comboCount = 4;
        this.combo.comboMultiplier = 4;
        this.combo.streakTitle = 'BLIZZARD SLIDE x4';
      } else if (this.combo.timer >= 2.2) {
        this.combo.comboCount = 3;
        this.combo.comboMultiplier = 3;
        this.combo.streakTitle = 'FROST DRIFT x3';
      } else if (this.combo.timer >= 1.0) {
        this.combo.comboCount = 2;
        this.combo.comboMultiplier = 2;
        this.combo.streakTitle = 'SNOW SLIDE x2';
      } else {
        this.combo.comboCount = 1;
        this.combo.comboMultiplier = 1;
        this.combo.streakTitle = 'DRIFT x1';
      }

      if (this.combo.comboMultiplier > previousMultiplier) {
        soundManager.playDriftComboChime(this.combo.comboMultiplier);
      }

      // Add points continuously during drift
      const pointsPerSec = 120 * this.combo.comboMultiplier * (totalSpeed / 8.0);
      this.combo.currentPoints += pointsPerSec * dt;

      // Emit snow roost tail particles from rear tires
      const rearZ = this.position.z - Math.cos(this.yaw) * 1.5;
      const rearX = this.position.x - Math.sin(this.yaw) * 1.5;
      const driftDirX = -Math.sin(this.yaw) + (this.lateralSpeed > 0 ? 0.8 : -0.8);
      const driftDirZ = -Math.cos(this.yaw);
      particles.emitSnowSpray(rearX, 0.2, rearZ, driftDirX, driftDirZ, 3, totalSpeed * 0.7);
    } else {
      // Not drifting currently: count down grace timer
      if (this.combo.isActive) {
        this.comboGraceTimer -= dt;
        if (this.comboGraceTimer <= 0) {
          // Bank the combo!
          if (this.combo.currentPoints >= 50) {
            const bankedPoints = Math.round(this.combo.currentPoints);
            const cashEarned = Math.max(10, Math.round(bankedPoints * 0.08));
            onCashEarned(cashEarned, `${this.combo.streakTitle} Banked!`);
            onDriftComboBanked(bankedPoints, this.combo.comboMultiplier);
            soundManager.playCoinDing();
          }
          this.resetCombo();
        }
      }
    }

    // 7. World Movement Integration
    const forwardX = Math.sin(this.yaw) * this.forwardSpeed;
    const forwardZ = Math.cos(this.yaw) * this.forwardSpeed;
    const lateralX = Math.cos(this.yaw) * this.lateralSpeed;
    const lateralZ = -Math.sin(this.yaw) * this.lateralSpeed;

    const moveX = (forwardX + lateralX) * dt;
    const moveZ = (forwardZ + lateralZ) * dt;

    this.position.x += moveX;
    this.position.z += moveZ;
    this.distanceTraveled += Math.sqrt(moveX * moveX + moveZ * moveZ);

    // 8. Collision Detection & Resolution against Town Obstacles
    const vehicleRadius = 1.6;
    for (const obs of townWorld.obstacles) {
      if (obs.isBox && obs.width && obs.depth) {
        // AABB Box collision approximation
        const halfW = obs.width / 2 + vehicleRadius;
        const halfD = obs.depth / 2 + vehicleRadius;
        const dx = this.position.x - obs.x;
        const dz = this.position.z - obs.z;

        if (Math.abs(dx) < halfW && Math.abs(dz) < halfD) {
          // Collision! Determine push-out axis
          const overlapX = halfW - Math.abs(dx);
          const overlapZ = halfD - Math.abs(dz);

          if (overlapX < overlapZ) {
            this.position.x = obs.x + Math.sign(dx) * halfW;
            this.forwardSpeed *= -0.3;
            this.lateralSpeed *= -0.5;
          } else {
            this.position.z = obs.z + Math.sign(dz) * halfD;
            this.forwardSpeed *= -0.3;
            this.lateralSpeed *= -0.5;
          }

          // Trigger bonk sound & break combo
          soundManager.playCollisionBonk(Math.min(1.5, absSpeed / 8.0));
          if (this.combo.isActive && absSpeed > 4.5) {
            this.resetCombo(); // combo crashed!
          }
        }
      } else {
        // Circle collision
        const dx = this.position.x - obs.x;
        const dz = this.position.z - obs.z;
        const distSq = dx * dx + dz * dz;
        const minDist = obs.radius + vehicleRadius;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const nz = dz / dist;

          // Push vehicle out
          this.position.x = obs.x + nx * minDist;
          this.position.z = obs.z + nz * minDist;

          // Bounce velocity
          this.forwardSpeed *= -0.35;
          this.lateralSpeed *= -0.4;

          soundManager.playCollisionBonk(Math.min(1.5, absSpeed / 8.0));
          if (this.combo.isActive && absSpeed > 4.5) {
            this.resetCombo();
          }
        }
      }
    }

    // 9. Snow Plowing & Mound Clearance
    this._bladePos.set(
      this.position.x + Math.sin(this.yaw) * 2.6,
      0.3,
      this.position.z + Math.cos(this.yaw) * 2.6
    );

    // Only plow if moving forward
    this.isPlowing = this.forwardSpeed > 0.8;
    if (this.isPlowing) {
      const clearedCount = townWorld.clearSnowAt(
        this._bladePos.x,
        this._bladePos.z,
        bladeWidth / 2
      );

      if (clearedCount > 0) {
        // Snow cleared reward
        const cashValue = Math.max(1, Math.floor(clearedCount * 0.12 * this.combo.comboMultiplier));
        onCashEarned(cashValue, 'Plowed Road');

        // Emit snow spray from left and right edges of blade
        const halfBlade = bladeWidth * 0.48;
        const perpX = Math.cos(this.yaw);
        const perpZ = -Math.sin(this.yaw);

        // Left blade spray
        this._leftSprayPos.set(
          this._bladePos.x - perpX * halfBlade,
          0.3,
          this._bladePos.z - perpZ * halfBlade
        );
        particles.emitSnowSpray(
          this._leftSprayPos.x,
          0.3,
          this._leftSprayPos.z,
          -perpX * 0.8 + Math.sin(this.yaw) * 0.5,
          -perpZ * 0.8 + Math.cos(this.yaw) * 0.5,
          2,
          absSpeed * 0.85
        );

        // Right blade spray
        this._rightSprayPos.set(
          this._bladePos.x + perpX * halfBlade,
          0.3,
          this._bladePos.z + perpZ * halfBlade
        );
        particles.emitSnowSpray(
          this._rightSprayPos.x,
          0.3,
          this._rightSprayPos.z,
          perpX * 0.8 + Math.sin(this.yaw) * 0.5,
          perpZ * 0.8 + Math.cos(this.yaw) * 0.5,
          2,
          absSpeed * 0.85
        );
      }
    }

    // Salt Spreader bonus trailing behind vehicle
    if (this.upgrades.saltSpreaderLevel > 0 && Math.abs(this.forwardSpeed) > 1.0) {
      const rearX = this.position.x - Math.sin(this.yaw) * 1.8;
      const rearZ = this.position.z - Math.cos(this.yaw) * 1.8;
      const saltRadius = 1.0 + (this.upgrades.saltSpreaderLevel * 0.5);
      townWorld.clearSnowAt(rearX, rearZ, saltRadius);
    }

    // Snow Mounds Collision
    for (const mound of townWorld.snowMounds) {
      if (!mound.cleared) {
        const dx = this._bladePos.x - mound.x;
        const dz = this._bladePos.z - mound.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < mound.radius + bladeWidth * 0.5) {
          mound.cleared = true;
          mound.mesh.visible = false;

          // Explode snow mound!
          particles.emitMoundBurst(mound.x, mound.z, 32);
          const bonusReward = mound.value * this.combo.comboMultiplier;
          onCashEarned(bonusReward, 'Snowbank Cleared!');
          soundManager.playCoinDing();
          soundManager.playDriftComboChime(Math.min(5, this.combo.comboMultiplier + 1));
        }
      }
    }

    // 10. Update Audio
    soundManager.updateEngineSound(
      absSpeed / maxForwardSpeed,
      throttle,
      this.isPlowing,
      this.isDrifting,
      Math.min(1.0, this.lateralSpeed / 8.0)
    );
  }
}
