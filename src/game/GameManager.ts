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
import { createRescueCharacterMesh, RescueVehicleRig } from './VehicleModels';
import { cloneModel, cloneSkinned, getModelAnimations, hasModel } from './ModelLibrary';
import { RescueAnimator, pickWorkerClip } from './RescueAnimator';
import { SnowParticleSystem } from './SnowParticleSystem';
import { SkyDome } from './SkyDome';
import { PostFx } from './PostFx';
import { DrivingInput, RescueSimulation } from './RescueSimulation';
import { soundManager } from '../audio/SoundManager';
import { saveManager } from './SaveManager';
import { ResolvedChapterEnv, resolveChapterEnv } from './chapterEnv';
import { MISSION_SCRIPTS } from './missions';
import { NarrativeDirector, evaluateChallenges } from './NarrativeDirector';
import { getLocale } from '../i18n';
import { getLevelLayout } from './layouts';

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
  public readonly world: RescueWorld;
  public readonly particles: SnowParticleSystem;
  /** v14 P5 — procedural sky dome (gradient/sun/stars/aurora) */
  public readonly sky: SkyDome;
  /** v14 P5 — High-only post-processing stack (bloom + vignette) */
  public readonly postFx: PostFx;

  private vehicleRig: RescueVehicleRig;
  private sim: RescueSimulation | null = null;
  private currentWeather: WeatherMode = 'day_clear';
  /** v9 P5: current chapter + its resolved environment profile (read by tests / E2E) */
  public currentChapter = 1;
  public currentEnv: ResolvedChapterEnv = resolveChapterEnv(1, 'day_clear');
  private qualityHigh = true;
  /** v11 art: unit vector towards the chapter sun; the shadow frustum follows the play focus along it */
  private readonly sunDir = new THREE.Vector3(0.5, 0.75, 0.42).normalize();
  private readonly shadowFocus = new THREE.Vector3(0, 0, 0);
  private static readonly SHADOW_HALF = 46;
  private static readonly SHADOW_DIST = 90;
  /** metres the shadow frustum looks ahead of the vehicle (the chase camera frames ~15-35 m in front) */
  private static readonly SHADOW_LOOKAHEAD = 9;
  /**
   * v9 P5: fixed-camera override used only by the same-vantage comparison screenshots (E2E).
   * Normal play leaves it null and the third-person chase camera has full control.
   */
  public cameraOverride: { x: number; y: number; z: number; lx: number; ly: number; lz: number } | null = null;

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
  // v11 P5: camera feel (speed FOV + obstacle-aware chase camera + rollover shake) & damage FX
  private camBaseFov = 46;
  private camBlockFrac = 1;
  private prevRollover = false;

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
  private pendingExitPress = false;
  // v10: input conditioning — low-pass on the stick/pedals (the joystick dead-zone + response curve lives in PlayingHUD)
  private steerSmoothed = 0;
  private throttleSmoothed = 0;
  private brakeSmoothed = 0;
  private footRig: ReturnType<typeof createRescueCharacterMesh>;
  private footWalkPhase = 0;
  // v9 P3: skeletal GLB character (+ animator) and the carry stretcher
  private footGlb: THREE.Group | null = null;
  private footAnimator: RescueAnimator | null = null;
  private footStretcher: THREE.Group | null = null;

  // Callbacks to React
  public onHudUpdate: ((snapshot: HudSnapshot) => void) | null = null;
  public onMissionEnd: ((summary: MissionEndSummary) => void) | null = null;
  public onFloatingReward: ((amount: number) => void) | null = null;
  /** v11 P2 — narrative runtime for the active mission */
  public director: NarrativeDirector | null = null;
  private subtitlesMode: 'off' | 'auto' | 'on' = 'on';
  public lastChallenges: string[] = [];
  public lastEnding = '';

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
    // v11 art: dial the flat studio fill back so the sun (key + cast shadow) actually models the snow
    this.scene.environmentIntensity = 0.14;
    pmrem.dispose();

    this.hemiLight = new THREE.HemisphereLight(0xf0f7ff, 0x56657a, 1.25);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff5e4, 2.2);
    this.dirLight.position.set(42, 62, 34);
    this.dirLight.castShadow = !this.isSoftwareGl;
    // v11 art: 2048 map over a 68 m frustum that follows the player → ~3 cm/texel crisp contact shadows
    this.dirLight.shadow.mapSize.set(2048, 2048);
    const d = GameManager.SHADOW_HALF;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.camera.near = 4;
    this.dirLight.shadow.camera.far = 190;
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.035;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    const aspect = (container.clientWidth || 390) / Math.max(1, container.clientHeight || 844);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.5, 320);
    this.camera.position.set(-34, 42, -34);
    this.camera.lookAt(0, 0, 0);

    // Build 3D World & Particles
    this.world = new RescueWorld(this.isSoftwareGl);
    this.scene.add(this.world.group);

    this.particles = new SnowParticleSystem(this.isSoftwareGl);
    this.scene.add(this.particles.group);

    // v14 P5 — procedural sky dome + lightweight High-only post-processing (bloom + vignette)
    this.sky = new SkyDome();
    this.scene.add(this.sky.group);
    this.postFx = new PostFx(this.renderer, this.scene, this.camera);
    this.postFx.setEnabled(this.qualityHigh && !this.isSoftwareGl);

    // Build Player Vehicle Rig
    this.vehicleRig = new RescueVehicleRig(
      save.selectedVehicleId,
      save.vehicleUpgrades[save.selectedVehicleId],
      this.isSoftwareGl
    );
    this.vehicleRig.applyEquipment(save.equippedEquipment || []);
    this.scene.add(this.vehicleRig.group);

    // On-foot rescue mechanic rig (hidden while driving). v9 P3: skinned GLB character with an
    // AnimationMixer driven by the simulation's real characterState; procedural rig kept as fallback.
    this.footRig = createRescueCharacterMesh();
    this.footRig.group.visible = false;
    const footGlb = hasModel('characters/rescue_worker') ? cloneSkinned('characters/rescue_worker') : null;
    const footClips = getModelAnimations('characters/rescue_worker');
    if (footGlb && footClips.length > 0) {
      footGlb.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.frustumCulled = false; m.castShadow = true; }
      });
      footGlb.visible = false;
      this.footGlb = footGlb;
      this.footAnimator = new RescueAnimator(footGlb, footClips);
      this.scene.add(footGlb);
    } else {
      this.scene.add(this.footRig.group);
    }
    const stretcher = hasModel('equipment/stretcher') ? cloneModel('equipment/stretcher') : null;
    if (stretcher) {
      stretcher.visible = false;
      this.footStretcher = stretcher;
      this.scene.add(stretcher);
    }
    this.applyWeather('day_clear', save);

    this.attachListeners();
    this.lastTs = performance.now();
    this.tick(this.lastTs);

    // Dev-only inspection handle for automated E2E scripts (stripped from production builds)
    if (import.meta.env.DEV) {
      (window as unknown as { __snowRescueDebug?: GameManager }).__snowRescueDebug = this;
    }
  }

  public applyQuality(settings: GameSettings) {
    this.qualityHigh = settings.graphicsQuality === 'high';
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const maxDpr = settings.graphicsQuality === 'high' ? 2 : settings.graphicsQuality === 'medium' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = settings.graphicsQuality !== 'battery';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // v11 art: shadow map resolution tracks quality (2048 high / 1024 medium)
    if (this.dirLight) {
      const size = this.qualityHigh ? 2048 : 1024;
      if (this.dirLight.shadow.mapSize.x !== size) {
        this.dirLight.shadow.mapSize.set(size, size);
        this.dirLight.shadow.map?.dispose();
        (this.dirLight.shadow as unknown as { map: THREE.WebGLRenderTarget | null }).map = null;
      }
    }
    // v9 P5: headlight spot shadow is a high-quality-only feature
    if (this.vehicleRig) this.vehicleRig.setHeadlightShadow(this.qualityHigh);
    // v14 P5: post-processing (bloom + vignette) is High-only; Battery/Medium/software GL render straight
    this.postFx?.setEnabled(this.qualityHigh && !this.isSoftwareGl);
  }

  /** v11 art — slide the sun shadow frustum with the play focus (2 m snap keeps the shadow edges stable). */
  private updateShadowFocus(x: number, z: number) {
    const sx = Math.round(x / 2) * 2;
    const sz = Math.round(z / 2) * 2;
    if (sx === this.shadowFocus.x && sz === this.shadowFocus.z) return;
    this.shadowFocus.set(sx, 0, sz);
    this.dirLight.target.position.set(sx, 0, sz);
    this.dirLight.position.set(sx, 0, sz).addScaledVector(this.sunDir, GameManager.SHADOW_DIST);
    this.dirLight.target.updateMatrixWorld();
    this.dirLight.updateMatrixWorld();
  }

  public refreshVehicle(save: SaveDataV2, overrideVehicleId?: VehicleId) {
    const vid = overrideVehicleId || save.selectedVehicleId;
    const equipped = save.equippedEquipment || [];
    if (this.vehicleRig.id !== vid) {
      this.scene.remove(this.vehicleRig.group);
      this.vehicleRig.dispose();
      this.vehicleRig = new RescueVehicleRig(vid, save.vehicleUpgrades[vid], this.isSoftwareGl);
      this.scene.add(this.vehicleRig.group);
    }
    this.vehicleRig.applyUpgrades(save.vehicleUpgrades[vid], equipped);
    const isNight = this.currentWeather === 'night_clear' || this.currentWeather === 'night_blizzard';
    this.vehicleRig.setLightingMode(isNight, false);
  }

  /**
   * v9 P5: weather sets the base mood; the chapter env profile (sky/fog/sun/particles/materials)
   * comes on top of it, so the five chapters read as five distinct places.
   */
  public applyWeather(weather: WeatherMode, save: SaveDataV2, chapterId: number = this.currentChapter) {
    this.currentWeather = weather;
    this.currentChapter = Math.max(1, Math.min(5, Math.round(chapterId || 1)));
    const env = resolveChapterEnv(this.currentChapter, weather);
    this.currentEnv = env;
    const isNight = env.isNight;

    this.scene.background = new THREE.Color(env.skyColor);
    this.scene.fog = new THREE.FogExp2(env.fogColor, env.fogDensity);
    if (!this.isSoftwareGl) this.renderer.toneMappingExposure = env.exposure;

    this.hemiLight.color.setHex(env.hemiSky);
    this.hemiLight.groundColor.setHex(env.hemiGround);
    this.hemiLight.intensity = env.hemiIntensity;
    this.dirLight.intensity = env.sunIntensity;
    this.dirLight.color.setHex(env.sunColor);
    // Sun direction from the chapter's azimuth/elevation (low backlight on the summit, warm side light in the valley)
    const ce = Math.cos(env.sunElevation);
    this.sunDir.set(
      Math.sin(env.sunAzimuth) * ce,
      Math.max(0.16, Math.sin(env.sunElevation)),
      Math.cos(env.sunAzimuth) * ce
    ).normalize();
    // shadow frustum stays centred on the play focus (see updateShadowFocus)
    this.dirLight.target.position.copy(this.shadowFocus);
    this.dirLight.position.copy(this.shadowFocus).addScaledVector(this.sunDir, GameManager.SHADOW_DIST);
    this.dirLight.target.updateMatrixWorld();
    this.dirLight.updateMatrixWorld();

    // Streetlamps shine stronger at night
    this.world.streetLights.forEach((l) => {
      l.intensity = (isNight ? 2.8 : 0.9) * env.streetLightScale;
    });

    this.world.applyChapterEnv(env);
    this.vehicleRig.setLightingMode(isNight, false);
    this.vehicleRig.setVehicleFxEnv(isNight, weather === 'blizzard' || weather === 'night_blizzard');
    this.vehicleRig.setHeadlightShadow(!!save.settings && save.settings.graphicsQuality === 'high' && !this.isSoftwareGl);
    this.particles.setWeather(weather, { density: env.particleScale, windX: env.windX, windZ: env.windZ });
    this.sky.applyEnv(env, this.currentChapter, weather);
    soundManager.setWeatherAmbience(weather);
  }

  public startMission(level: LevelDefinition, save: SaveDataV2, vehicleId?: VehicleId) {
    soundManager.resume();
    soundManager.setDrivingActive(true);
    this.isTitlePan = false;
    this.isPaused = false;
    this.hitstopTimer = 0;
    this.clearAllInputs();

    this.refreshVehicle(save, vehicleId);
    this.currentChapter = level.chapterId;
    this.world.loadMission(level);
    this.applyWeather(level.weather, save, level.chapterId);
    // v11 P3: per-level weather params from the level layout (fog density multiplier)
    {
      const lw = getLevelLayout(level.id).weather;
      if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density *= lw.fogDensityMul;
    }

    const sim = new RescueSimulation(level, save, vehicleId || save.selectedVehicleId);
    sim.onHitFeedback = (shake) => {
      this.cameraShake = Math.max(this.cameraShake, shake);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.035);
      this.vehicleRig.triggerHitFlash();
    };
    sim.onMissionEnd = (summary) => {
      // v11 P2: evaluate replay challenges + ending line, then hand the summary to the app
      if (this.director) {
        this.director.emit(summary.success ? 'mission_success' : 'mission_fail');
        const earned = evaluateChallenges(this.director.script, {
          elapsedSec: summary.elapsedSec,
          damagePct: summary.damagePct,
          collisions: (summary as unknown as { collisions?: number }).collisions ?? 0,
          objectivesDone: summary.stepsDone ?? 0,
          objectivesTotal: summary.stepsTotal ?? 0,
          weather: this.currentWeather,
          flowChainMax: summary.flowChainMax ?? 0,
          twoStarTimeSec: level.twoStarTimeSec,
          threeStarMaxDamage: level.threeStarMaxDamage,
          success: summary.success,
        });
        this.lastChallenges = earned;
        this.lastEnding = this.director.ending(summary.stars);
      }
      soundManager.setDrivingActive(false);
      this.onMissionEnd?.(summary);
    };
    sim.onFloatingReward = (amount) => {
      this.onFloatingReward?.(amount);
    };

    this.sim = sim;
    // v11 P5: reset camera feel + damage FX state per run
    this.camBlockFrac = 1;
    this.prevRollover = false;
    this.cameraShake = 0;
    this.camera.fov = this.camBaseFov;
    this.camera.updateProjectionMatrix();
    // v11 P2: attach the mission script (briefing/radio/NPC/choice/ending/challenges)
    this.subtitlesMode = save.settings.subtitles ?? 'on';
    this.lastChallenges = [];
    this.lastEnding = '';
    const script = MISSION_SCRIPTS[level.id];
    this.director = script ? new NarrativeDirector(script, save.settings.language ?? getLocale()) : null;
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
    this.clearAllInputs();
    this.sim = null;
    this.world.clearMission();
    this.world.winchLine.visible = false;
    this.world.targetArrow.visible = false;
    soundManager.setDrivingActive(false);
    this.currentChapter = 1;
    this.world.buildChapterProps(1);
    this.applyWeather('day_clear', saveManager.getData(), 1);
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

  /** HUD button: get out of / back into the vehicle */
  public triggerExitVehicle() {
    soundManager.resume();
    this.pendingExitPress = true;
  }

  public resetVehicle() {
    this.sim?.resetToSpawn(this.world);
  }


  public handleResize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.postFx?.setSize(width, height, this.renderer.getPixelRatio());
  }

  private clearAllInputs() {
    this.keys = { fwd: false, back: false, left: false, right: false, handbrake: false, action: false };
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: false, actionHeld: false };
    this.steerSmoothed = 0; this.throttleSmoothed = 0; this.brakeSmoothed = 0;
    // Stale edge-triggered presses (e.g. a finger still on a button when the HUD unmounted) must not
    // leak into the next mission — that would make the truck auto-drive / auto-attach on retry.
    this.pendingActionPress = false;
    this.pendingDetachPress = false;
    this.pendingExitPress = false;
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

      case 'KeyG':
        if (!e.repeat) this.pendingExitPress = true;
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

  /** v11 P5: how far along anchor→camera the line of sight stays clear (1 = fully clear, 0.3 = heavily occluded) */
  private computeCameraClearFraction(ax: number, ay: number, az: number, camGoal: THREE.Vector3): number {
    const steps = 16;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const x = ax + (camGoal.x - ax) * t;
      const y = ay + (camGoal.y - ay) * t;
      const z = az + (camGoal.z - az) * t;
      const aboveGround = y - this.world.groundHeightAt(x, z);
      // chase camera rides high (≈10 m); only volumes tall enough to reach the lens should occlude
      if (aboveGround > 6.6 || aboveGround < 0.2) continue;
      for (const o of this.world.staticObstacles) {
        if (o.isBox && o.halfW && o.halfD) {
          if (Math.abs(x - o.x) < o.halfW + 0.55 && Math.abs(z - o.z) < o.halfD + 0.55) {
            return Math.max(0.12, (k - 1) / steps);
          }
        } else if (o.radius >= 1.8) {
          // only large solid volumes (buildings, big rocks) pull the lens; thin roadside pines would make it pump
          const dx = x - o.x;
          const dz = z - o.z;
          const r = o.radius + 0.55;
          if (dx * dx + dz * dz < r * r) return Math.max(0.12, (k - 1) / steps);
        }
      }
    }
    return 1;
  }

  /** v11 P5 diagnostics for tests / E2E */
  public getP5Debug() {
    return {
      fov: Math.round(this.camera.fov * 10) / 10,
      baseFov: this.camBaseFov,
      blockFrac: Math.round(this.camBlockFrac * 100) / 100,
      shake: Math.round(this.cameraShake * 1000) / 1000,
      audio: soundManager.getContinuousDebug(),
      particles: this.particles.getEffectDebug(),
      health: this.sim?.health ?? null,
      maxHealth: this.sim?.maxHealth ?? null,
      damagePowerFactor: this.sim?.damagePowerFactor ?? null,
      speed: this.sim?.forwardSpeed ?? null,
      surface: this.sim?.currentSurface ?? null,
      rollover: this.sim?.rollover ?? null,
      camera: {
        x: Math.round(this.camera.position.x * 100) / 100,
        y: Math.round(this.camera.position.y * 100) / 100,
        z: Math.round(this.camera.position.z * 100) / 100,
      },
    };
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
      if (Math.abs(this.camera.fov - this.camBaseFov) > 0.02) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, this.camBaseFov, 4, dt);
        this.camera.updateProjectionMatrix();
      }
    } else if (this.sim && !this.isPaused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        const keySteer = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
        const rawSteer = Math.abs(this.touch.steer) > 0.01 ? this.touch.steer : keySteer;
        const rawThrottle = Math.max(this.touch.throttle, this.keys.fwd ? 1 : 0);
        const rawBrake = Math.max(this.touch.brake, this.keys.back ? 1 : 0);
        // v10 input conditioning: low-pass on the stick (kills finger jitter, keeps a direct feel); return-to-centre is faster
        const steerReturn = rawSteer === 0 || Math.sign(rawSteer) !== Math.sign(this.steerSmoothed);
        this.steerSmoothed = THREE.MathUtils.damp(this.steerSmoothed, rawSteer, steerReturn ? 18 : 11, dt);
        if (Math.abs(this.steerSmoothed) < 0.004 && rawSteer === 0) this.steerSmoothed = 0;
        this.throttleSmoothed = THREE.MathUtils.damp(this.throttleSmoothed, rawThrottle, 16, dt);
        this.brakeSmoothed = THREE.MathUtils.damp(this.brakeSmoothed, rawBrake, 16, dt);
        if (this.throttleSmoothed < 0.004 && rawThrottle === 0) this.throttleSmoothed = 0;
        if (this.brakeSmoothed < 0.004 && rawBrake === 0) this.brakeSmoothed = 0;
        const input: DrivingInput = {
          steer: this.steerSmoothed,
          throttle: this.throttleSmoothed,
          brake: this.brakeSmoothed,
          handbrake: this.touch.handbrake || this.keys.handbrake,
          actionHeld: this.touch.actionHeld || this.keys.action,
          actionJustPressed: this.pendingActionPress,
          detachJustPressed: this.pendingDetachPress,
          exitJustPressed: this.pendingExitPress,
        };
        this.pendingActionPress = false;
        this.pendingDetachPress = false;
        this.pendingExitPress = false;

        const snap = this.sim.step(dt, input, this.world, this.particles);
        // v11 P2: narrative director — radio / NPC subtitles driven by live mission state
        if (this.director) {
          this.director.update({ elapsedSec: snap.elapsedSec, distToTargetM: snap.distanceToTargetM, weather: this.currentWeather });
          const line = this.director.next();
          if (line && this.subtitlesMode !== 'off' && !this.sim.statusBanner) this.sim.showBanner(line.text, 4.4);
        }

        // Sync vehicle rig position & rotation
        this.vehicleRig.group.position.copy(this.sim.position);
        this.vehicleRig.group.rotation.y = this.sim.yaw;

        // Sync on-foot mechanic rig: GLB skeleton clips driven by real state, else procedural fallback
        const onFoot = this.sim.onFoot;
        if (this.footAnimator && this.footGlb) {
          const state = this.sim.characterState;
          const clip = pickWorkerClip(state, { speed: Math.abs(this.sim.footSpeed), sub: this.sim.interactSub });
          this.footAnimator.play(clip, state === 'alighting' ? 0.06 : 0.16);
          if (state === 'walking') this.footAnimator.syncLocomotion(this.sim.footSpeed);
          if (state === 'interacting' && this.sim.hookProgress > 0) this.footAnimator.seekProgress(this.sim.hookProgress);
          if (onFoot) {
            const fy = this.world.groundHeightAt(this.sim.footX, this.sim.footZ);
            this.footGlb.position.set(this.sim.footX, fy, this.sim.footZ);
            this.footGlb.rotation.y = this.sim.footYaw;
          }
          this.footGlb.visible = onFoot;
          this.footAnimator.update(dt);
          this.footRig.group.visible = false;
        } else {
          this.footRig.group.visible = onFoot;
          if (onFoot) {
            const fy = this.world.groundHeightAt(this.sim.footX, this.sim.footZ);
            this.footRig.group.position.set(this.sim.footX, fy, this.sim.footZ);
            this.footRig.group.rotation.y = this.sim.footYaw;
            const sp = Math.min(1, Math.abs(this.sim.footSpeed) / 3.2);
            if (this.sim.footMoving) this.footWalkPhase += dt * (5 + sp * 6);
            const swing = Math.sin(this.footWalkPhase) * 0.62 * sp;
            this.footRig.leftLeg.rotation.x = swing;
            this.footRig.rightLeg.rotation.x = -swing;
            this.footRig.leftArm.rotation.x = -swing * 0.8;
            this.footRig.rightArm.rotation.x = swing * 0.8 - 0.15;
            this.footRig.group.position.y = fy + (this.sim.footMoving ? Math.abs(Math.sin(this.footWalkPhase)) * 0.05 : 0);
          }
        }
        // Carry stretcher follows the mechanic while a severe casualty is on it
        if (this.footStretcher) {
          const carrying = onFoot && !!this.sim.carriedPersonId;
          this.footStretcher.visible = carrying;
          if (carrying) {
            const sx = this.sim.footX - Math.sin(this.sim.footYaw) * 0.95;
            const sz = this.sim.footZ - Math.cos(this.sim.footYaw) * 0.95;
            this.footStretcher.position.set(sx, this.world.groundHeightAt(sx, sz) + 0.30, sz);
            this.footStretcher.rotation.y = this.sim.footYaw;
          }
        }
        const focusX = onFoot ? this.sim.footX : this.sim.position.x;
        const focusZ = onFoot ? this.sim.footZ : this.sim.position.z;
        const focusY = onFoot ? this.world.groundHeightAt(this.sim.footX, this.sim.footZ) : this.sim.position.y;
        this.vehicleRig.updateVisuals({
          dt,
          steerAngle: this.sim.steerAngle,
          speed: this.sim.forwardSpeed,
          longAccel: this.sim.longAccel,
          yawRate: this.sim.yawRate,
          slip: this.sim.slipIntensity,
          plowLoad: this.sim.plowLoad,
          throttle: input.throttle - input.brake,
          braking: input.brake > 0.1 && this.sim.forwardSpeed > 0.3,
          passengers: this.sim.passengers,
          hasCargo: this.sim.cargoLoaded > 0,
          winchReeling: this.sim.winchReeling,
          // v9 P4: physical animation drivers straight from the simulation
          wheelSlip: this.sim.wheelSlip,
          bogDepth: this.sim.bogDepth,
          towTension: this.sim.winchTension,
          reelSpeed: this.sim.winchReelSpeed,
          // v10: real chassis attitude from the physics step — terrain lean + suspension body roll/pitch, per-wheel travel
          bodyRoll: this.sim.groundRoll + this.sim.roll,
          bodyPitch: this.sim.groundPitch + this.sim.pitch,
          wheelTravel: [
            this.sim.wheelTravel[0] - this.sim.stats.suspensionTravel * 0.36,
            this.sim.wheelTravel[1] - this.sim.stats.suspensionTravel * 0.36,
            this.sim.wheelTravel[2] - this.sim.stats.suspensionTravel * 0.36,
            this.sim.wheelTravel[3] - this.sim.stats.suspensionTravel * 0.36,
          ],
          rollover: this.sim.rollover,
        });

        // v11 P5 — continuous audio: engine / surface tyre noise / skid squeal / plow / winch.
        // Previously SoundManager had these nodes but GameManager never fed them, so driving was silent.
        const healthRatio = Math.max(0, Math.min(1, this.sim.health / Math.max(1, this.sim.maxHealth)));
        const speedRatio = Math.abs(this.sim.forwardSpeed) / Math.max(1, this.sim.stats.maxSpeed);
        soundManager.updateContinuous({
          vehicleId: this.sim.stats.def.id,
          speedRatio,
          throttle: input.throttle - input.brake,
          isPlowing: this.sim.isPlowing && this.sim.plowLoad > 0.04,
          slipIntensity: Math.max(this.sim.slipIntensity, this.sim.wheelSlip * 0.8),
          winchReeling: this.sim.winchReeling,
          winchTension: this.sim.winchTension,
          surface: snap.surface,
          healthRatio,
          wheelSpin: this.sim.wheelSlip,
          bogDepth: this.sim.bogDepth,
          onFoot,
        });

        // v11 P5 — durability tiers: <50 % hood smoke, <25 % darker/faster smoke (+15 % power loss in sim)
        if (!onFoot && !this.sim.rollover && this.sim.health > 0.5 && healthRatio < 0.5) {
          const hoodX = this.sim.position.x + Math.sin(this.sim.yaw) * 1.55;
          const hoodZ = this.sim.position.z + Math.cos(this.sim.yaw) * 1.55;
          const hoodY = this.sim.position.y + 1.15;
          const smokeIntensity =
            healthRatio < 0.25 ? 0.72 + ((0.25 - healthRatio) / 0.25) * 0.28 : 0.3 + ((0.5 - healthRatio) / 0.25) * 0.32;
          this.particles.emitEngineSmoke(hoodX, hoodY, hoodZ, smokeIntensity);
        }

        // v11 P5 — rollover impact + recovery camera reaction
        if (this.sim.rollover && !this.prevRollover) {
          this.cameraShake = Math.max(this.cameraShake, 0.62);
        } else if (!this.sim.rollover && this.prevRollover) {
          this.cameraShake = Math.max(this.cameraShake, 0.18);
        }
        this.prevRollover = this.sim.rollover;

        // Diegetic ground target arrow
        if (snap.headingToTargetDeg !== null && snap.distanceToTargetM !== null && snap.distanceToTargetM > 6) {
          this.world.targetArrow.visible = true;
          this.world.targetArrow.position.set(focusX, focusY + 0.15, focusZ);
          this.world.targetArrow.rotation.y = (snap.headingToTargetDeg * Math.PI) / 180;
        } else {
          this.world.targetArrow.visible = false;
        }

        // Camera framing — automatically pull out slightly in portrait orientation!
        const isPortrait = this.camera.aspect < 0.85;
        const pScale = (isPortrait ? 1.28 : 1.0) * (onFoot ? 0.82 : 1);
        const camYaw = onFoot ? this.sim.footYaw : this.sim.yaw;

        // v9: single 3D third-person chase camera (iso_high / top_down removed)
        {
          const d = 16.5 * pScale;
          _camGoal.set(
            focusX - Math.sin(camYaw) * d,
            focusY + 10.5 * pScale,
            focusZ - Math.cos(camYaw) * d
          );
          _lookGoal.set(
            focusX + Math.sin(camYaw) * 4.5,
            focusY + 1.2,
            focusZ + Math.cos(camYaw) * 4.5
          );
        }

        // v11 P5 — speed-reactive FOV (+9° at top speed, a touch more while the blade is loaded)
        const targetFov = this.camBaseFov + 9 * Math.min(1, speedRatio) + (this.sim.isPlowing && this.sim.plowLoad > 0.04 ? 1.5 : 0);
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 3.2, dt);
        this.camera.updateProjectionMatrix();

        // v11 P5 — obstacle-aware chase camera: pull in when a building / tree lies between the truck and the lens
        {
          const anchorY = focusY + 1.6;
          const clear = this.computeCameraClearFraction(focusX, anchorY, focusZ, _camGoal);
          this.camBlockFrac =
            clear < this.camBlockFrac
              ? THREE.MathUtils.damp(this.camBlockFrac, clear, 14, dt)
              : THREE.MathUtils.damp(this.camBlockFrac, clear, 3.2, dt);
          if (this.camBlockFrac < 0.995) {
            // pull in along the sight line AND lift over the roof — keeps the lens outside the wall
            const f = Math.max(0.12, this.camBlockFrac);
            _camGoal.x = focusX + (_camGoal.x - focusX) * f;
            _camGoal.z = focusZ + (_camGoal.z - focusZ) * f;
            _camGoal.y = anchorY + (_camGoal.y - anchorY) * (f * 0.86 + 0.14) + (1 - f) * 5.0;
          }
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
        if (this.cameraOverride) {
          const o = this.cameraOverride;
          this.camera.position.set(o.x, o.y, o.z);
          this.camera.lookAt(o.lx, o.ly, o.lz);
        } else {
          this.camera.lookAt(this.camLookCurrent);
        }

        // v15 P11 — HUD snapshot throttle 65 ms (≈15 Hz) → 100 ms (10 Hz): 33% fewer React commits, still smooth bars
        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.1) {
          this.hudEmitAccum = 0;
          this.onHudUpdate?.(snap);
        }
      }

      this.world.flushTextureIfNeeded(dt);
      this.world.updateAnimations(this.animTime, dt);
      this.particles.update(dt, this.sim.onFoot ? this.sim.footX : this.sim.position.x, this.sim.onFoot ? this.sim.footZ : this.sim.position.z);
      this.particles.emitSmoke(this.world.chimneys);
    }

    // v11 art: keep the sun shadow frustum centred on what the player is looking at
    if (this.cameraOverride) {
      this.updateShadowFocus(this.cameraOverride.lx, this.cameraOverride.lz);
    } else if (this.isTitlePan || !this.sim) {
      this.updateShadowFocus(0, 0);
    } else {
      const yaw = this.sim.onFoot ? this.sim.footYaw : this.sim.yaw;
      const bx = this.sim.onFoot ? this.sim.footX : this.sim.position.x;
      const bz = this.sim.onFoot ? this.sim.footZ : this.sim.position.z;
      this.updateShadowFocus(
        bx + Math.sin(yaw) * GameManager.SHADOW_LOOKAHEAD,
        bz + Math.cos(yaw) * GameManager.SHADOW_LOOKAHEAD
      );
    }

    this.sky.update(dt, this.camera.position.x, this.camera.position.y, this.camera.position.z);
    this.postFx.render(this.scene, this.camera);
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
    this.sky.dispose();
    this.postFx.dispose();
    this.renderer.dispose();
  }

  /** v14 P5 diagnostics for tests / E2E */
  public getV14Debug() {
    return {
      sky: this.sky.getDebug(),
      postFx: this.postFx.getDebug(),
      snowLayers: this.particles.getLayerDebug(),
      vehicleFx: this.vehicleRig.getVehicleFxDebug(),
      skyColor: '#' + new THREE.Color(this.currentEnv.skyColor).getHexString(),
      fogDensity: this.scene.fog instanceof THREE.FogExp2 ? this.scene.fog.density : 0,
    };
  }
}
