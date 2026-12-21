import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SnowPlowModel } from './SnowPlowModel';
import { TownWorld } from './TownWorld';
import { SnowParticleSystem } from './SnowParticleSystem';
import { VehiclePhysics, InputState } from './VehiclePhysics';
import { CameraMode, LevelConfig, VehicleUpgrades } from './types';
import { soundManager } from '../audio/SoundManager';

export const LEVEL_CONFIGS: LevelConfig[] = [
  {
    id: 1,
    name: 'Morning Patrol',
    subtitle: 'Town Square & Main Boulevard',
    description: 'A cozy morning snowfall covered Pine Valley. Clear the central town roads and rescue the icy fountain!',
    targetClearPct: 65,
    targetCombo: 2,
    bonusCash: 400,
    weather: 'sunny_snow',
  },
  {
    id: 2,
    name: 'Alpine Slopes & Lanes',
    subtitle: 'Chalet Driveways & High Pass',
    description: 'Steep residential roads and tight chalet turns. Practice drift lines to clear snowbanks efficiently!',
    targetClearPct: 75,
    targetCombo: 3,
    bonusCash: 650,
    weather: 'flurries',
  },
  {
    id: 3,
    name: 'Midnight Blizzard Overdrive',
    subtitle: 'Heavy Snowfall Emergency',
    description: 'A raging blizzard is burying the town. Chain massive drift combos to keep the valley open!',
    targetClearPct: 82,
    targetCombo: 4,
    bonusCash: 1000,
    weather: 'blizzard',
  },
  {
    id: 4,
    name: 'Endless Winter Roam',
    subtitle: 'Free Roam Snowplow Haven',
    description: 'Continuous gentle snowfall, endless drifting, all chalets and secret snowbanks unlocked!',
    targetClearPct: 95,
    targetCombo: 5,
    bonusCash: 1500,
    weather: 'sunny_snow',
  },
];

export const PAINT_OPTIONS = [
  { name: 'Alpine Orange', bodyColor: '#ef6c00', bladeColor: '#ffb300', accentColor: '#2b2d42', cost: 0 },
  { name: 'Glacier Blue', bodyColor: '#0284c7', bladeColor: '#38bdf8', accentColor: '#0f172a', cost: 150 },
  { name: 'Crimson Peak', bodyColor: '#dc2626', bladeColor: '#f87171', accentColor: '#18181b', cost: 250 },
  { name: 'Forest Ranger', bodyColor: '#15803d', bladeColor: '#4ade80', accentColor: '#1c1917', cost: 350 },
  { name: 'Midnight Gold', bodyColor: '#18181b', bladeColor: '#eab308', accentColor: '#ca8a04', cost: 500 },
];

export class GameManager {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public isSoftwareGl: boolean;

  // Scene entities
  public townWorld: TownWorld;
  public vehicleModel: SnowPlowModel;
  public vehiclePhysics: VehiclePhysics;
  public particles: SnowParticleSystem;

  // Camera settings
  public cameraMode: CameraMode = 'iso_high';
  private cameraTarget = new THREE.Vector3();
  private cameraOffset = new THREE.Vector3(-24, 34, -24);
  private cameraShakeIntensity = 0;

  // Upgrades & Player State
  public upgrades: VehicleUpgrades = {
    bladeLevel: 1,
    engineLevel: 1,
    tractionLevel: 1,
    saltSpreaderLevel: 0,
    nitroBoostLevel: 0,
    paintIndex: 0,
  };

  public currentLevelIndex = 0;
  public currentLevel: LevelConfig = LEVEL_CONFIGS[0];
  public money = 150;
  public highScore = 0;
  public totalSnowClearedM2 = 0;
  public maxComboAchieved = 1;

  // Input handling
  public input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
  };

  // Loop management
  private clock = new THREE.Clock();
  private animFrameId: number | null = null;
  private isRunning = false;
  private isTitlePannning = true;
  private titlePanAngle = 0;

  // Callbacks to React HUD
  public onHudUpdate: ((state: {
    speedKmh: number;
    clearPct: number;
    money: number;
    combo: VehiclePhysics['combo'];
    boostTank: number;
    isPlowing: boolean;
    gear: string;
  }) => void) | null = null;

  public onLevelWon: ((level: LevelConfig, stats: { clearPct: number; cashEarned: number }) => void) | null = null;
  public onFloatingText: ((text: string, x: number, y: number) => void) | null = null;

  constructor(container: HTMLElement) {
    // 1. Detect software WebGL per directives
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Setup Three.js Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth, container.clientHeight);

    container.appendChild(this.renderer.domElement);

    // 3. Scene and Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xb8d2e8); // Cozy alpine sky
    this.scene.fog = new THREE.FogExp2(0xb8d2e8, 0.0095);

    // 4. Studio Environment Reflection Map
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // 5. Lighting Setup (Key Light + Cool Hemisphere Fill)
    const hemiLight = new THREE.HemisphereLight(0xe8f2ff, 0x5a6878, 1.2);
    hemiLight.position.set(0, 50, 0);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff5e6, 2.2); // Warm sunlight
    dirLight.position.set(45, 60, 35);
    dirLight.castShadow = !this.isSoftwareGl;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 180;
    const shadowD = 55;
    dirLight.shadow.camera.left = -shadowD;
    dirLight.shadow.camera.right = shadowD;
    dirLight.shadow.camera.top = shadowD;
    dirLight.shadow.camera.bottom = -shadowD;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.02;
    this.scene.add(dirLight);

    // 6. Camera Setup
    const aspect = container.clientWidth / container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 400);
    this.camera.position.set(-35, 42, -35);
    this.camera.lookAt(0, 0, 0);

    // 7. Load saved progress from localStorage
    this.loadSavedState();

    // 8. Create World, Vehicle, and Particle Entities
    this.townWorld = new TownWorld();
    this.scene.add(this.townWorld.group);

    this.particles = new SnowParticleSystem();
    this.scene.add(this.particles.group);

    this.vehiclePhysics = new VehiclePhysics(this.upgrades);
    this.vehicleModel = new SnowPlowModel(this.upgrades);
    this.scene.add(this.vehicleModel.group);

    // Apply saved paint
    const paint = PAINT_OPTIONS[this.upgrades.paintIndex] || PAINT_OPTIONS[0];
    this.vehicleModel.setPaintColor(paint.bodyColor);

    // 9. Attach Key Listeners & Window Resize
    this.attachEventListeners();

    // 10. Start Animation Loop
    this.isRunning = true;
    this.tick();
  }

  private loadSavedState() {
    try {
      const savedMoney = localStorage.getItem('alpine_money');
      if (savedMoney) this.money = parseInt(savedMoney, 10);

      const savedScore = localStorage.getItem('alpine_highscore');
      if (savedScore) this.highScore = parseInt(savedScore, 10);

      const savedUpgrades = localStorage.getItem('alpine_upgrades');
      if (savedUpgrades) {
        this.upgrades = { ...this.upgrades, ...JSON.parse(savedUpgrades) };
      }
    } catch {
      // ignore JSON issues
    }
  }

  public saveState() {
    try {
      localStorage.setItem('alpine_money', String(this.money));
      localStorage.setItem('alpine_highscore', String(this.highScore));
      localStorage.setItem('alpine_upgrades', JSON.stringify(this.upgrades));
    } catch {
      // storage unavailable
    }
  }

  public startGame() {
    this.isTitlePannning = false;
    soundManager.resume();
  }

  public setLevel(levelIndex: number) {
    this.currentLevelIndex = Math.max(0, Math.min(LEVEL_CONFIGS.length - 1, levelIndex));
    this.currentLevel = LEVEL_CONFIGS[this.currentLevelIndex];
    this.townWorld.resetSnow();
    this.vehiclePhysics.resetPosition(0, 12, 0);
  }

  public resetVehicle() {
    this.vehiclePhysics.resetPosition(0, 12, 0);
  }

  public cycleCameraMode(): CameraMode {
    if (this.cameraMode === 'iso_high') {
      this.cameraMode = 'iso_close';
    } else if (this.cameraMode === 'iso_close') {
      this.cameraMode = 'top_down';
    } else {
      this.cameraMode = 'iso_high';
    }
    return this.cameraMode;
  }

  public buyUpgrade(upgradeKey: keyof VehicleUpgrades, cost: number): boolean {
    if (this.money < cost) return false;

    this.money -= cost;
    (this.upgrades[upgradeKey] as number) += 1;
    this.saveState();

    // Update vehicle components
    this.vehiclePhysics.upgrades = this.upgrades;
    if (upgradeKey === 'bladeLevel') {
      this.vehicleModel.updateBladeWings(this.upgrades.bladeLevel);
    }

    soundManager.playUpgradeSound();
    return true;
  }

  public selectPaint(index: number, cost: number): boolean {
    if (cost > 0 && this.money < cost) return false;
    if (cost > 0) {
      this.money -= cost;
    }
    this.upgrades.paintIndex = index;
    const paint = PAINT_OPTIONS[index];
    if (paint) {
      this.vehicleModel.setPaintColor(paint.bodyColor);
    }
    this.saveState();
    soundManager.playUpgradeSound();
    return true;
  }

  private attachEventListeners() {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Resume audio context on first key press
      soundManager.resume();

      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.input.forward = true;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.input.backward = true;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.input.left = true;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.input.right = true;
          break;
        case 'Space':
          this.input.handbrake = true;
          e.preventDefault();
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.input.boost = true;
          break;
        case 'KeyC':
          this.cycleCameraMode();
          break;
        case 'KeyR':
          this.resetVehicle();
          break;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      switch (e.code) {
        case 'KeyW':
        case 'ArrowUp':
          this.input.forward = false;
          break;
        case 'KeyS':
        case 'ArrowDown':
          this.input.backward = false;
          break;
        case 'KeyA':
        case 'ArrowLeft':
          this.input.left = false;
          break;
        case 'KeyD':
        case 'ArrowRight':
          this.input.right = false;
          break;
        case 'Space':
          this.input.handbrake = false;
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.input.boost = false;
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Clear inputs on blur
    window.addEventListener('blur', () => {
      this.input.forward = false;
      this.input.backward = false;
      this.input.left = false;
      this.input.right = false;
      this.input.handbrake = false;
      this.input.boost = false;
    });

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }

  private cleanupListeners: (() => void) | null = null;

  public handleResize(width: number, height: number) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public addCameraShake(intensity = 0.5) {
    this.cameraShakeIntensity = Math.max(this.cameraShakeIntensity, intensity);
  }

  /**
   * Main 60fps Game & Render Loop
   */
  private tick = () => {
    if (!this.isRunning) return;

    const rawDelta = this.clock.getDelta();
    const delta = Math.min(rawDelta, 0.05);

    // 1. Title Screen live camera pan vs Active Driving
    if (this.isTitlePannning) {
      this.titlePanAngle += delta * 0.15;
      const panRadius = 55;
      this.camera.position.x = Math.sin(this.titlePanAngle) * panRadius;
      this.camera.position.z = Math.cos(this.titlePanAngle) * panRadius;
      this.camera.position.y = 35 + Math.sin(this.titlePanAngle * 2) * 5;
      this.camera.lookAt(0, 2, 0);
    } else {
      // 2. Step Vehicle Physics & Collision Simulation
      this.vehiclePhysics.update(
        delta,
        this.input,
        this.townWorld,
        this.particles,
        (cashAmount, _reason) => {
          this.money += cashAmount;
          this.saveState();
        },
        (bankedPoints, multiplier) => {
          this.highScore += bankedPoints * multiplier;
          if (multiplier > this.maxComboAchieved) {
            this.maxComboAchieved = multiplier;
          }
          this.saveState();
        }
      );

      // 3. Sync 3D Vehicle Model Position & Visuals
      this.vehicleModel.group.position.copy(this.vehiclePhysics.position);
      this.vehicleModel.group.rotation.y = this.vehiclePhysics.yaw;
      this.vehicleModel.updateVisuals(
        delta,
        this.vehiclePhysics.steerAngle,
        this.vehiclePhysics.distanceTraveled,
        this.vehiclePhysics.isDrifting
      );

      // 4. Update Camera Following with Smooth Exponential Damping
      const pPos = this.vehiclePhysics.position;
      const pYaw = this.vehiclePhysics.yaw;

      if (this.cameraMode === 'iso_high') {
        // Classic Fixed Angle Isometric
        const targetCamX = pPos.x - 26;
        const targetCamY = 36;
        const targetCamZ = pPos.z - 26;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 6.5, delta);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 6.5, delta);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 6.5, delta);

        this.cameraTarget.x = THREE.MathUtils.damp(this.cameraTarget.x, pPos.x, 8.5, delta);
        this.cameraTarget.y = THREE.MathUtils.damp(this.cameraTarget.y, 1.2, 8.5, delta);
        this.cameraTarget.z = THREE.MathUtils.damp(this.cameraTarget.z, pPos.z, 8.5, delta);
      } else if (this.cameraMode === 'iso_close') {
        // Dynamic Chasing View (Behind Truck)
        const chaseDist = 18;
        const chaseHeight = 12;
        const targetCamX = pPos.x - Math.sin(pYaw) * chaseDist;
        const targetCamY = pPos.y + chaseHeight;
        const targetCamZ = pPos.z - Math.cos(pYaw) * chaseDist;

        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 7.5, delta);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 7.5, delta);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 7.5, delta);

        const lookLeadX = pPos.x + Math.sin(pYaw) * 6;
        const lookLeadZ = pPos.z + Math.cos(pYaw) * 6;
        this.cameraTarget.x = THREE.MathUtils.damp(this.cameraTarget.x, lookLeadX, 9.5, delta);
        this.cameraTarget.y = THREE.MathUtils.damp(this.cameraTarget.y, 1.5, 9.5, delta);
        this.cameraTarget.z = THREE.MathUtils.damp(this.cameraTarget.z, lookLeadZ, 9.5, delta);
      } else {
        // Top-down tactical overview
        const targetCamX = pPos.x;
        const targetCamY = 55;
        const targetCamZ = pPos.z + 0.1;

        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 6.0, delta);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 6.0, delta);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 6.0, delta);

        this.cameraTarget.x = THREE.MathUtils.damp(this.cameraTarget.x, pPos.x, 8.0, delta);
        this.cameraTarget.y = 0;
        this.cameraTarget.z = THREE.MathUtils.damp(this.cameraTarget.z, pPos.z, 8.0, delta);
      }

      // Camera shake on impacts
      if (this.cameraShakeIntensity > 0.01) {
        this.camera.position.x += (Math.random() - 0.5) * this.cameraShakeIntensity;
        this.camera.position.y += (Math.random() - 0.5) * this.cameraShakeIntensity;
        this.cameraShakeIntensity = THREE.MathUtils.damp(this.cameraShakeIntensity, 0, 10, delta);
      }

      this.camera.lookAt(this.cameraTarget);

      // 5. Update HUD state
      const clearPct = this.townWorld.getSnowClearancePercentage();
      const speedKmh = Math.round(Math.abs(this.vehiclePhysics.forwardSpeed) * 3.6);
      let gear = 'D';
      if (this.vehiclePhysics.forwardSpeed < -0.5) gear = 'R';
      else if (this.vehiclePhysics.isDrifting) gear = 'DRIFT';

      if (this.onHudUpdate) {
        this.onHudUpdate({
          speedKmh,
          clearPct,
          money: this.money,
          combo: this.vehiclePhysics.combo,
          boostTank: Math.round(this.vehiclePhysics.boostTank),
          isPlowing: this.vehiclePhysics.isPlowing,
          gear,
        });
      }

      // Check Level Victory Condition
      if (clearPct >= this.currentLevel.targetClearPct && this.onLevelWon) {
        const bonus = this.currentLevel.bonusCash;
        this.money += bonus;
        this.saveState();
        soundManager.playVictoryFanfare();
        this.onLevelWon(this.currentLevel, { clearPct, cashEarned: bonus });
        this.onLevelWon = null; // trigger once per level
      }
    }

    // 6. Update Particle Systems (Snow Flakes, Spray, Chimney Smoke)
    this.particles.update(delta, this.vehiclePhysics.position.x, this.vehiclePhysics.position.z);
    this.particles.emitChimneySmoke(this.townWorld.chimneys);

    // 7. Render Frame
    this.renderer.render(this.scene, this.camera);

    // Loop with requestAnimationFrame
    this.animFrameId = requestAnimationFrame(this.tick);
  };

  public dispose() {
    this.isRunning = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
    }
    if (this.cleanupListeners) {
      this.cleanupListeners();
    }
    soundManager.dispose();
    this.townWorld.dispose();
    this.vehicleModel.dispose();
    this.particles.dispose();
    this.renderer.dispose();
  }
}
