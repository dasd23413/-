import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CameraMode,
  GameSettings,
  HudSnapshot,
  LevelDefinition,
  MissionEndSummary,
  SaveDataV2,
  VehicleId,
  WeatherMode,
} from './types';
import { RescueWorld } from './RescueWorld';
import { RescueVehicleRig } from './VehicleModels';
import { SnowParticleSystem } from './SnowParticleSystem';
import { DrivingInput, RescueSimulation } from './RescueSimulation';
import { soundManager } from '../audio/SoundManager';
import { saveManager } from './SaveManager';

export interface TouchInputState {
  steer: number;      // -1..+1 (left = +1, right = -1)
  throttle: number;   // 0..1
  brake: number;      // 0..1
  handbrake: boolean;
  actionHeld: boolean;
}

const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();

export class GameManager {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isSoftwareGl: boolean;

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly world: RescueWorld;
  private readonly particles: SnowParticleSystem;

  private vehicleRig: RescueVehicleRig;
  private sim: RescueSimulation | null = null;
  private currentWeather: WeatherMode = 'day_clear';
  private cameraMode: CameraMode = 'iso_high';

  private isPaused = false;
  private isTitlePan = true;
  private titleAngle = 0;
  private cameraShake = 0;
  private hitstopTimer = 0;
  private animTime = 0;
  private hudEmitAccum = 0;
  private disposed = false;
  private frameId = 0;
  private lastTs = 0;
  private camLookCurrent = new THREE.Vector3(0, 0, 0);

  // Inputs
  private keys = {
    fwd: false,
    back: false,
    left: false,
    right: false,
    handbrake: false,
    action: false,
  };
  private touch: TouchInputState = {
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    actionHeld: false,
  };
  private pendingActionPress = false;
  private pendingDetachPress = false;

  // Callbacks to React
  public onHudUpdate: ((snapshot: HudSnapshot) => void) | null = null;
  public onMissionEnd: ((summary: MissionEndSummary) => void) | null = null;
  public onFloatingReward: ((amount: number) => void) | null = null;

  constructor(container: HTMLElement) {
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const save = saveManager.getData();
    this.cameraMode = save.settings.cameraMode;
    soundManager.applySettings(save.settings);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.applyQuality(save.settings);
    this.renderer.setSize(container.clientWidth || 390, container.clientHeight || 844);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xc2d8ec);
    this.scene.fog = new THREE.FogExp2(0xc2d8ec, 0.0082);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x56657a, 1.25);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    this.dirLight.position.set(42, 62, 34);
    this.dirLight.castShadow = !this.isSoftwareGl;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    const d = 52;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 160;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.03;
    this.scene.add(this.dirLight);

    const aspect = (container.clientWidth || 390) / Math.max(1, container.clientHeight || 844);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.5, 320);
    this.camera.position.set(-34, 42, -34);
    this.camera.lookAt(0, 0, 0);

    // Build 3D World & Particles
    this.world = new RescueWorld(this.isSoftwareGl);
    this.scene.add(this.world.group);

    this.particles = new SnowParticleSystem(this.isSoftwareGl);
    this.scene.add(this.particles.group);

    // Build Player Vehicle Rig
    this.vehicleRig = new RescueVehicleRig(
      save.selectedVehicleId,
      save.vehicleUpgrades[save.selectedVehicleId],
      this.isSoftwareGl
    );
    this.scene.add(this.vehicleRig.group);
    this.applyWeather('day_clear', save);

    this.attachListeners();
    this.lastTs = performance.now();
    this.tick(this.lastTs);
  }

  public applyQuality(settings: GameSettings) {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const maxDpr = settings.graphicsQuality === 'high' ? 2 : settings.graphicsQuality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = settings.graphicsQuality !== 'battery';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.cameraMode = settings.cameraMode;
  }

  public refreshVehicle(save: SaveDataV2, overrideVehicleId?: VehicleId) {
    const vid = overrideVehicleId || save.selectedVehicleId;
    if (this.vehicleRig.id !== vid) {
      this.scene.remove(this.vehicleRig.group);
      this.vehicleRig.dispose();
      this.vehicleRig = new RescueVehicleRig(vid, save.vehicleUpgrades[vid], this.isSoftwareGl);
      this.scene.add(this.vehicleRig.group);
    } else {
      this.vehicleRig.applyUpgrades(save.vehicleUpgrades[vid]);
    }
    const isNight = this.currentWeather === 'night_clear' || this.currentWeather === 'night_blizzard';
    this.vehicleRig.setLightingMode(isNight, save.equippedEquipment.includes('beacon_pro'));
  }

  public applyWeather(weather: WeatherMode, save: SaveDataV2) {
    this.currentWeather = weather;
    const isNight = weather === 'night_clear' || weather === 'night_blizzard';
    const isBlizzard = weather === 'blizzard' || weather === 'night_blizzard';

    const skyColor = isNight
      ? isBlizzard ? 0x0f1a2d : 0x16243d
      : isBlizzard ? 0x99adc4 : weather === 'flurries' ? 0xb4cde4 : 0xc6ddf0;

    this.scene.background = new THREE.Color(skyColor);
    const fogDensity = isBlizzard ? 0.0175 : isNight ? 0.0115 : 0.0072;
    this.scene.fog = new THREE.FogExp2(skyColor, fogDensity);

    this.hemiLight.intensity = isNight ? 0.62 : isBlizzard ? 0.98 : 1.28;
    this.dirLight.intensity = isNight ? 0.45 : isBlizzard ? 1.15 : 2.25;
    this.dirLight.color.setHex(isNight ? 0x8bb4ff : 0xfff5e4);

    // Streetlamps shine stronger at night
    this.world.streetLights.forEach((l) => {
      l.intensity = isNight ? 2.8 : 0.9;
    });

    this.vehicleRig.setLightingMode(isNight, save.equippedEquipment.includes('beacon_pro'));
    this.particles.setWeather(weather);
    soundManager.setWeatherAmbience(weather);
  }

  public startMission(level: LevelDefinition, save: SaveDataV2, vehicleId?: VehicleId) {
    soundManager.resume();
    soundManager.setDrivingActive(true);
    this.isTitlePan = false;
    this.isPaused = false;
    this.hitstopTimer = 0;

    this.refreshVehicle(save, vehicleId);
    this.world.loadMission(level);
    this.applyWeather(level.weather, save);

    const sim = new RescueSimulation(level, save, vehicleId || save.selectedVehicleId);
    sim.onHitFeedback = (shake) => {
      this.cameraShake = Math.max(this.cameraShake, shake);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.035);
      this.vehicleRig.triggerHitFlash();
    };
    sim.onMissionEnd = (summary) => {
      soundManager.setDrivingActive(false);
      this.onMissionEnd?.(summary);
    };
    sim.onFloatingReward = (amount) => {
      this.onFloatingReward?.(amount);
    };

    this.sim = sim;
    this.vehicleRig.group.position.set(sim.position.x, this.world.groundHeightAt(sim.position.x, sim.position.z), sim.position.z);
    this.vehicleRig.group.rotation.y = sim.yaw;
    this.camLookCurrent.copy(this.vehicleRig.group.position);
    this.world.targetArrow.visible = true;

    // Snap camera immediately near start
    this.camera.position.set(sim.position.x - 22, 34, sim.position.z - 22);
    this.camera.lookAt(sim.position.x, 0, sim.position.z);
  }

  public returnToTitle() {
    this.isTitlePan = true;
    this.isPaused = false;
    this.sim = null;
    this.world.winchLine.visible = false;
    this.world.targetArrow.visible = false;
    soundManager.setDrivingActive(false);
    this.applyWeather('day_clear', saveManager.getData());
  }

  public setPaused(paused: boolean) {
    this.isPaused = paused;
    if (paused) {
      soundManager.setDrivingActive(false);
      this.clearAllInputs();
    } else if (this.sim) {
      soundManager.setDrivingActive(true);
    }
  }

  public setTouchInput(partial: Partial<TouchInputState>) {
    if (partial.actionHeld && !this.touch.actionHeld) {
      this.pendingActionPress = true;
    }
    this.touch = { ...this.touch, ...partial };
  }

  public triggerActionTap() {
    soundManager.resume();
    this.pendingActionPress = true;
  }

  public triggerDetachWinch() {
    soundManager.resume();
    this.pendingDetachPress = true;
  }

  public resetVehicle() {
    this.sim?.resetToSpawn(this.world);
  }

  public cycleCameraMode(): CameraMode {
    this.cameraMode =
      this.cameraMode === 'iso_high'
        ? 'iso_close'
        : this.cameraMode === 'iso_close'
        ? 'top_down'
        : 'iso_high';
    return this.cameraMode;
  }

  public handleResize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private clearAllInputs() {
    this.keys = { fwd: false, back: false, left: false, right: false, handbrake: false, action: false };
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: false, actionHeld: false };
  }

  private onKeyDown = (e: KeyboardEvent) => {
    soundManager.resume();
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.fwd = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.back = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = true;
        break;
      case 'Space':
        this.keys.handbrake = true;
        break;
      case 'KeyE':
      case 'KeyF':
        if (!this.keys.action) this.pendingActionPress = true;
        this.keys.action = true;
        break;
      case 'KeyQ':
        this.pendingDetachPress = true;
        break;
      case 'KeyR':
        this.resetVehicle();
        break;
      case 'KeyC':
        this.cycleCameraMode();
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.fwd = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.back = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keys.right = false;
        break;
      case 'Space':
        this.keys.handbrake = false;
        break;
      case 'KeyE':
      case 'KeyF':
        this.keys.action = false;
        break;
    }
  };

  private onBlur = () => this.clearAllInputs();

  private attachListeners() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNext() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    const rawDt = (now - this.lastTs) / 1000;
    this.lastTs = now;
    const dt = Math.max(0.001, Math.min(rawDt, 0.05));
    this.animTime += dt;

    if (this.isTitlePan) {
      this.titleAngle += dt * 0.14;
      const rad = 52;
      this.camera.position.set(Math.sin(this.titleAngle) * rad, 34, Math.cos(this.titleAngle) * rad);
      this.camera.lookAt(0, 1.5, 0);
      this.particles.update(dt, 0, 0);
      this.particles.emitSmoke(this.world.chimneys);
    } else if (this.sim && !this.isPaused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        const keySteer = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
        const input: DrivingInput = {
          steer: Math.abs(this.touch.steer) > 0.05 ? this.touch.steer : keySteer,
          throttle: Math.max(this.touch.throttle, this.keys.fwd ? 1 : 0),
          brake: Math.max(this.touch.brake, this.keys.back ? 1 : 0),
          handbrake: this.touch.handbrake || this.keys.handbrake,
          actionHeld: this.touch.actionHeld || this.keys.action,
          actionJustPressed: this.pendingActionPress,
          detachJustPressed: this.pendingDetachPress,
        };
        this.pendingActionPress = false;
        this.pendingDetachPress = false;

        const snap = this.sim.step(dt, input, this.world, this.particles);

        // Sync vehicle rig position & rotation
        this.vehicleRig.group.position.copy(this.sim.position);
        this.vehicleRig.group.rotation.y = this.sim.yaw;
        this.vehicleRig.updateVisuals(
          dt,
          this.sim.steerAngle,
          this.sim.distanceTraveled,
          this.sim.slipIntensity,
          this.sim.plowLoad,
          this.sim.passengers,
          this.sim.cargoLoaded > 0
        );

        // Diegetic ground target arrow
        if (snap.headingToTargetDeg !== null && snap.distanceToTargetM !== null && snap.distanceToTargetM > 6) {
          this.world.targetArrow.visible = true;
          this.world.targetArrow.position.set(this.sim.position.x, this.sim.position.y + 0.15, this.sim.position.z);
          this.world.targetArrow.rotation.y = (snap.headingToTargetDeg * Math.PI) / 180;
        } else {
          this.world.targetArrow.visible = false;
        }

        // Camera framing — automatically pull out slightly in portrait orientation!
        const isPortrait = this.camera.aspect < 0.85;
        const pScale = isPortrait ? 1.28 : 1.0;

        if (this.cameraMode === 'iso_high') {
          _camGoal.set(
            this.sim.position.x - 21 * pScale,
            32 * pScale,
            this.sim.position.z - 21 * pScale
          );
          _lookGoal.set(this.sim.position.x, this.sim.position.y + 1.0, this.sim.position.z);
        } else if (this.cameraMode === 'iso_close') {
          const d = 16.5 * pScale;
          _camGoal.set(
            this.sim.position.x - Math.sin(this.sim.yaw) * d,
            this.sim.position.y + 10.5 * pScale,
            this.sim.position.z - Math.cos(this.sim.yaw) * d
          );
          _lookGoal.set(
            this.sim.position.x + Math.sin(this.sim.yaw) * 4.5,
            this.sim.position.y + 1.2,
            this.sim.position.z + Math.cos(this.sim.yaw) * 4.5
          );
        } else {
          _camGoal.set(this.sim.position.x, 52 * pScale, this.sim.position.z + 0.5);
          _lookGoal.set(this.sim.position.x, this.sim.position.y, this.sim.position.z);
        }

        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camGoal.x, 6.5, dt);
        this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camGoal.y, 6.5, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camGoal.z, 6.5, dt);

        this.camLookCurrent.x = THREE.MathUtils.damp(this.camLookCurrent.x, _lookGoal.x, 8.0, dt);
        this.camLookCurrent.y = THREE.MathUtils.damp(this.camLookCurrent.y, _lookGoal.y, 8.0, dt);
        this.camLookCurrent.z = THREE.MathUtils.damp(this.camLookCurrent.z, _lookGoal.z, 8.0, dt);

        if (this.cameraShake > 0.01) {
          this.camera.position.x += (Math.random() - 0.5) * this.cameraShake;
          this.camera.position.y += (Math.random() - 0.5) * this.cameraShake;
          this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 10, dt);
        }
        this.camera.lookAt(this.camLookCurrent);

        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.065) {
          this.hudEmitAccum = 0;
          this.onHudUpdate?.(snap);
        }
      }

      this.world.flushTextureIfNeeded(dt);
      this.world.updateAnimations(this.animTime);
      this.particles.update(dt, this.sim.position.x, this.sim.position.z);
      this.particles.emitSmoke(this.world.chimneys);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNext();
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    soundManager.setDrivingActive(false);
    this.vehicleRig.dispose();
    this.world.dispose();
    this.particles.dispose();
    this.renderer.dispose();
  }
}
