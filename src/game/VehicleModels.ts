import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EquipmentId, PaintOption, VehicleId, VehicleUpgrades } from './types';
import { PAINT_OPTIONS } from './vehicles';
import { cloneModel, cloneNode, hasModel } from './ModelLibrary';
import { getEnvParts, hasEnvAssets } from './AssetLibrary';

function rbox(w: number, h: number, d: number, r = 0.1, seg = 2): RoundedBoxGeometry {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) * 0.45));
}

/**
 * v14 P6 — headlight beam ground-pool texture (additive): a soft cone of light spilling forward on the snow.
 * uv.y=1 (canvas top) = far end (fades to 0); uv.y=0 (canvas bottom) = at the bumper (bright, narrow, softly rounded).
 */
function makeBeamTexture(): THREE.CanvasTexture | null {
  try {
    if (typeof document === 'undefined') return null;
    const W = 128;
    const H = 256;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const t = 1 - y / (H - 1); // 0 at bumper → 1 at far end
      const spread = 0.28 + 0.62 * t;
      const along = Math.pow(1 - t, 1.55) * Math.min(1, 0.35 + t * 14);
      for (let x = 0; x < W; x++) {
        const u = (x / (W - 1)) * 2 - 1;
        const lateral = Math.exp(-(u * u) / (spread * spread * 0.55));
        const a = Math.max(0, Math.min(1, along * lateral * 0.92));
        const i = (y * W + x) * 4;
        img.data[i] = 255;
        img.data[i + 1] = 242;
        img.data[i + 2] = 212;
        img.data[i + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

function createCautionStripeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  for (let x = -64; x < 320; x += 48) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 24, 0);
    ctx.lineTo(x + 56, 64);
    ctx.lineTo(x + 32, 64);
    ctx.closePath();
  }
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.72)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.35)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

const sharedShadowTex = createContactShadowTexture();
const sharedCautionTex = createCautionStripeTexture();

interface WheelUnit {
  pivot: THREE.Group;
  roll: THREE.Group;
  radius: number;
  steer: boolean;
  spin: number;
  chain: THREE.Group | null;
  /** rest position of the wheel pivot (suspension travel is added on top of this) */
  baseY: number;
  baseZ: number;
  baseX: number;
  travel: number;
  travelVel: number;
  phase: number;
}

export interface VehicleMotion {
  dt: number;
  steerAngle: number;
  speed: number;
  longAccel: number;
  yawRate: number;
  slip: number;
  plowLoad: number;
  throttle: number;
  braking: boolean;
  passengers: number;
  hasCargo: boolean;
  winchReeling: boolean;
  /** v9 P4: longitudinal wheel slip 0..1 (tyres spinning faster than the ground allows) */
  wheelSlip?: number;
  /** v9 P4: how deep the vehicle is bogged in deep snow 0..1 (sinks body + rocks chassis) */
  bogDepth?: number;
  /** v9 P4: winch line load 0..1 (rear squat + frame vibration while pulling) */
  towTension?: number;
  /** v9 P4: actual winch drum line speed m/s (drum rotation = reelSpeed / drumRadius) */
  reelSpeed?: number;
  /** v10: total chassis roll from the physics step (rad, + = lean left) — replaces the clamped cosmetic spring */
  bodyRoll?: number;
  /** v10: total chassis pitch from the physics step (rad, + = nose down) */
  bodyPitch?: number;
  /** v10: per-wheel suspension offsets in metres [FL, FR, RL, RR] (+ = compressed / wheel up), relative to rest sag */
  wheelTravel?: number[];
  /** v10: true once the simulation has rolled the vehicle over */
  rollover?: boolean;
}

type Anchor = [number, number, number];

export class RescueVehicleRig {
  public readonly id: VehicleId;
  public readonly group: THREE.Group;
  public readonly bodyGroup: THREE.Group;
  private shell: THREE.Group;
  private bodyMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private chromeMat!: THREE.MeshStandardMaterial;
  private darkMat!: THREE.MeshStandardMaterial;
  private glassMat!: THREE.MeshStandardMaterial;
  private bladeGroup: THREE.Group | null = null;
  private bladeBase = new THREE.Vector3();
  private bladeWingsGroup: THREE.Group | null = null;
  private plowSnowMound: THREE.Mesh | null = null;
  private wheels: WheelUnit[] = [];
  private trackRollers: { mesh: THREE.Object3D; radius: number; spin: number }[] = [];
  private beaconRotator: THREE.Group | null = null;
  private beaconLight: THREE.PointLight | null = null;
  private headlightSpot: THREE.SpotLight | null = null;
  private headlightGlow: THREE.PointLight | null = null;
  private cargoCrateMesh: THREE.Mesh;
  private passengerIndicatorGroup: THREE.Group;
  private tailMats: THREE.MeshStandardMaterial[] = [];
  private engineGroup = new THREE.Group();
  private winchGroup = new THREE.Group();
  private sensorGroup = new THREE.Group();
  private sensorLedMat: THREE.MeshStandardMaterial | null = null;
  private winchDrum: THREE.Mesh | null = null;
  private winchDrumBaseX: number | null = null;
  // Equipment attachments + live paint pattern/decal layers
  private equipGroup = new THREE.Group();
  private decalGroup = new THREE.Group();
  private lastUpgrades: VehicleUpgrades | null = null;
  private lastEquipment: EquipmentId[] = [];
  private extraLightMult = 1;
  private hitFlashTimer = 0;
  private originalBodyColor = new THREE.Color(0xea580c);
  private isSoftwareGl: boolean;
  // v9 GLB material bindings
  private tireMat!: THREE.MeshStandardMaterial;
  private rimMat!: THREE.MeshStandardMaterial;
  private bladeMat!: THREE.MeshStandardMaterial;
  private lampMat!: THREE.MeshStandardMaterial;
  private amberMat!: THREE.MeshStandardMaterial;
  private snowMat!: THREE.MeshStandardMaterial;
  private chainMat!: THREE.MeshStandardMaterial;
  private beaconMat!: THREE.MeshStandardMaterial;
  private modelRoot: THREE.Group | null = null;
  // GLB models: material remap table + wheel nodes whose `rim_up` alloy rim toggles at tires lv>=3
  private glbMats: Record<string, THREE.Material> = {};
  private rimUps: THREE.Object3D[] = [];
  // v14 P6 — volumetric headlight cones + accumulated snow caps on the body
  private lightConeMats: THREE.MeshBasicMaterial[] = [];
  private lightConeGroup: THREE.Group | null = null;
  private snowCapGroup: THREE.Group | null = null;
  private snowCapScaleBases: number[] = [];
  private snowAccum = 0.42;
  private isNightMode = false;
  private isBlizzardMode = false;

  // Physics-driven suspension & vibration state
  private time = 0;
  private pitch = 0;
  private pitchVel = 0;
  private roll = 0;
  private rollVel = 0;
  private heave = 0;
  private heaveVel = 0;

  // Upgrade part anchors (set per model)
  private anchorEngine: Anchor = [0, 1.5, 1.8];
  private anchorWinch: Anchor = [0, 0.85, 2.45];
  private anchorSensor: Anchor = [0, 2.45, 0.3];

  constructor(id: VehicleId, upgrades: VehicleUpgrades, isSoftwareGl: boolean) {
    this.id = id;
    this.isSoftwareGl = isSoftwareGl;
    this.group = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.shell = new THREE.Group();
    this.group.add(this.bodyGroup);
    this.bodyGroup.add(this.shell);

    const paint: PaintOption = PAINT_OPTIONS[upgrades.paintIndex] || PAINT_OPTIONS[0];
    this.originalBodyColor.set(paint.bodyColor);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: paint.bodyColor,
      roughness: 0.34,
      metalness: 0.3,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: paint.accentColor,
      roughness: 0.3,
      metalness: 0.55,
    });

    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.72 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.08,
      metalness: 0.85,
      transparent: true,
      opacity: 0.72,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.9, metalness: 0.06 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.85 });
    const bladeMat = new THREE.MeshStandardMaterial({
      map: sharedCautionTex,
      roughness: 0.35,
      metalness: 0.65,
    });
    const lampWhite = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff3c4,
      emissiveIntensity: 2.2,
    });
    const tailRed = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
    });
    const amberMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 2.6 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.88 });
    const chainMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffa500, emissive: 0xff9900, emissiveIntensity: 2.0, roughness: 0.25 });
    this.tireMat = tireMat;
    this.rimMat = rimMat;
    this.bladeMat = bladeMat;
    this.lampMat = lampWhite;
    this.amberMat = amberMat;
    this.snowMat = snowMat;
    this.chainMat = chainMat;
    this.beaconMat = beaconMat;
    this.darkMat = darkSteel;
    this.chromeMat = chrome;
    this.glassMat = glass;
    this.tailMats.push(tailRed);
    const ctx = { tireMat, rimMat, bladeMat, lampWhite, tailRed };

    if (id === 'snowplow') {
      if (!(hasModel('vehicles/snowplow') && this.buildSnowplowFromModel(ctx))) {
        this.buildSnowplow(ctx);
      }
    } else if (id === 'tow_truck') {
      if (!(hasModel('vehicles/tow_truck') && this.buildTowTruckFromModel())) {
        this.buildTowTruck(ctx);
      }
    } else if (id === 'tracked_rover') {
      if (!(hasModel('vehicles/tracked_rover') && this.buildTrackedRoverFromModel())) {
        this.buildTrackedRover(ctx);
      }
    } else {
      if (!(hasModel('vehicles/snowmobile') && this.buildSnowmobileFromModel())) {
        this.buildSnowmobile(ctx);
      }
    }

    // Upgrade hardware groups live on the suspended shell
    this.shell.add(this.engineGroup, this.winchGroup, this.sensorGroup, this.decalGroup, this.equipGroup);

    // Shared Cargo crate indicator on vehicle bed/rack (slatted wooden crate)
    const crateGroup = new THREE.Group();
    const crateGeo = rbox(0.95, 0.72, 0.95, 0.07);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75, metalness: 0.05 });
    const crate = new THREE.Mesh(crateGeo, crateMat);
    crate.castShadow = !isSoftwareGl;
    crateGroup.add(crate);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, emissive: 0x0284c7, emissiveIntensity: 0.5 });
    [-0.24, 0.24].forEach((dz) => {
      const band = new THREE.Mesh(rbox(0.99, 0.16, 0.14, 0.04), bandMat);
      band.position.set(0, 0, dz);
      crateGroup.add(band);
    });
    [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]].forEach(([cx, cz]) => {
      const post = new THREE.Mesh(rbox(0.12, 0.78, 0.12, 0.03), darkSteel);
      post.position.set(cx, 0, cz);
      crateGroup.add(post);
    });
    this.cargoCrateMesh = crateGroup as unknown as THREE.Mesh;
    this.cargoCrateMesh.visible = false;
    this.cargoCrateMesh.position.set(
      0,
      id === 'snowmobile' ? 0.95 : id === 'tracked_rover' ? 1.95 : 1.62,
      id === 'snowmobile' ? -1.0 : -1.05
    );
    this.shell.add(this.cargoCrateMesh);

    // Passenger helmet indicators shown when carrying rescued people
    this.passengerIndicatorGroup = new THREE.Group();
    this.passengerIndicatorGroup.position.set(0, id === 'snowmobile' ? 1.2 : 2.42, id === 'snowmobile' ? -0.25 : -0.4);
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 });
    const helmetGeo = new THREE.SphereGeometry(0.22, 14, 10);
    for (let i = 0; i < 3; i++) {
      const helmet = new THREE.Mesh(helmetGeo, helmetMat);
      helmet.position.set((i - 1) * 0.48, 0, 0);
      helmet.visible = false;
      this.passengerIndicatorGroup.add(helmet);
    }
    this.shell.add(this.passengerIndicatorGroup);

    // Headlight illumination
    this.headlightSpot = new THREE.SpotLight(0xfff5db, 3.0, 32, Math.PI / 4.8, 0.5, 1.1);
    this.headlightSpot.position.set(0, 1.35, id === 'snowmobile' ? 1.1 : 2.2);
    this.headlightSpot.target.position.set(0, 0, 16);
    this.bodyGroup.add(this.headlightSpot, this.headlightSpot.target);

    this.headlightGlow = new THREE.PointLight(0xfff1c9, 1.2, 12, 1.5);
    this.headlightGlow.position.set(0, 1.2, 2.8);
    this.bodyGroup.add(this.headlightGlow);

    // Contact shadow plane
    const sx = id === 'snowmobile' ? 2.1 : 3.9;
    const sz = id === 'snowmobile' ? 3.6 : 5.7;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, opacity: 0.65, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.03, 0.1);
    this.group.add(shadow);

    this.applyUpgrades(upgrades);

    // v14 P6 — vehicle presentation FX: beam cones + roof/hood snow accumulation
    this.buildVehicleFx();
  }

  /** v14 P6 — volumetric headlight beams (soft ground pool + faint vertical glow) + snow caps over roof / hood. */
  private buildVehicleFx() {
    const frontZ = this.id === 'snowmobile' ? 1.02 : 2.2;
    const lampY = this.id === 'snowmobile' ? 1.02 : 1.28;
    const lampX = this.id === 'snowmobile' ? 0.34 : 0.56;
    const beamTex = makeBeamTexture();
    this.lightConeGroup = new THREE.Group();
    // Soft light pool lying on the snow ahead of the bumper: uv.y=0 edge at the bumper, uv.y=1 11 m down the road.
    const poolLen = 11;
    const poolWide = 5.6;
    const poolGeo = new THREE.PlaneGeometry(poolWide, poolLen, 1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    poolGeo.translate(0, 0, frontZ + poolLen / 2 - 0.15);
    const poolMat = new THREE.MeshBasicMaterial({
      color: 0xfff1c9,
      map: beamTex,
      transparent: true,
      opacity: 0.1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      fog: false,
    });
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(0, 0.07, 0);
    pool.renderOrder = 6;
    pool.frustumCulled = false;
    this.lightConeGroup.add(pool);
    this.lightConeMats.push(poolMat);
    // Faint volumetric shafts rising from each lamp (very soft additive quads facing backward/upward).
    const shaftTex = makeBeamTexture();
    const shaftGeo = new THREE.PlaneGeometry(1.5, 6.2, 1, 1);
    shaftGeo.translate(0, 3.1, 0);
    for (const sx of [-lampX, lampX]) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfff1c9,
        map: shaftTex,
        transparent: true,
        opacity: 0.05,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      const shaft = new THREE.Mesh(shaftGeo, mat);
      shaft.position.set(sx, lampY, frontZ - 0.05);
      shaft.rotation.x = -Math.PI / 2 + 0.32; // lean forward over the hood
      shaft.renderOrder = 6;
      shaft.frustumCulled = false;
      this.lightConeGroup.add(shaft);
      this.lightConeMats.push(mat);
    }
    this.bodyGroup.add(this.lightConeGroup);

    // Snow caps sized from the current shell bounds (works for every GLB / fallback silhouette)
    const box = new THREE.Box3().setFromObject(this.shell);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const w = Math.min(1.15, Math.max(0.45, size.x * 0.23));
    const d = Math.max(1.2, size.z);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xe2ebf4, roughness: 0.98, metalness: 0.0 });
    const capGeo = new THREE.IcosahedronGeometry(1, 2);
    this.snowCapGroup = new THREE.Group();
    const caps: [number, number, number, number, number, number][] = [
      // x, y, z, sx, sy, sz — low roof blanket (sunk into the roof) + rear drift
      [center.x, box.max.y - 0.03, center.z - d * 0.02, w, 0.035, d * 0.16],
      [center.x + w * 0.1, box.max.y - 0.018, center.z - d * 0.18, w * 0.55, 0.028, d * 0.09],
    ];
    if (this.id !== 'snowplow') {
      // hood drift only on vehicles without a front blade
      caps.push([center.x, box.min.y + (box.max.y - box.min.y) * 0.68, center.z + d * 0.25, w * 0.68, 0.026, d * 0.1]);
    }
    for (const [x, y, z, sx, sy, sz] of caps) {
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(x, y, z);
      cap.scale.set(sx, sy, sz);
      cap.castShadow = !this.isSoftwareGl;
      cap.receiveShadow = false;
      this.snowCapGroup.add(cap);
      this.snowCapScaleBases.push(sy);
    }
    this.shell.add(this.snowCapGroup);
    this.refreshVehicleFx();
  }

  /** v14 P6 — chapter weather drives the beam brightness and snow-cap thickness. */
  public setVehicleFxEnv(isNight: boolean, isBlizzard: boolean) {
    this.isNightMode = isNight;
    this.isBlizzardMode = isBlizzard;
    this.refreshVehicleFx();
  }

  private refreshVehicleFx() {
    const poolOp = this.isNightMode ? (this.isBlizzardMode ? 0.62 : 0.55) : this.isBlizzardMode ? 0.22 : 0.03;
    const shaftOp = this.isNightMode ? (this.isBlizzardMode ? 0.16 : 0.11) : this.isBlizzardMode ? 0.07 : 0.0;
    this.lightConeMats.forEach((m, i) => { m.opacity = i === 0 ? poolOp : shaftOp; });
    if (this.snowCapGroup) {
      const k = 0.22 + 0.78 * this.snowAccum;
      this.snowCapGroup.children.forEach((c, i) => {
        const base = this.snowCapScaleBases[i] ?? 0.1;
        c.scale.y = base * k;
        c.visible = this.snowAccum > 0.03;
      });
    }
  }

  /** v14 P6 diagnostics for tests / E2E */
  public getVehicleFxDebug() {
    return {
      snowAccum: +this.snowAccum.toFixed(3),
      snowCaps: this.snowCapGroup ? this.snowCapGroup.children.length : 0,
      snowCapVisible: !!this.snowCapGroup?.visible,
      beamOpacity: +(this.lightConeMats[0]?.opacity ?? 0).toFixed(3),
      beamCones: this.lightConeMats.length,
      night: this.isNightMode,
      blizzard: this.isBlizzardMode,
    };
  }

  // ------------------------------------------------------------------ wheels
  /** Register a wheel pivot for spin + per-wheel suspension travel (travel is added on top of the rest position). */
  private registerWheel(pivot: THREE.Group, roll: THREE.Group, radius: number, steer: boolean, chain: THREE.Group | null) {
    const unit: WheelUnit = {
      pivot,
      roll,
      radius,
      steer,
      spin: 0,
      chain,
      baseY: pivot.position.y,
      baseZ: pivot.position.z,
      baseX: pivot.position.x,
      travel: 0,
      travelVel: 0,
      phase: this.wheels.length * 1.9,
    };
    this.wheels.push(unit);
  }

  private addWheel(
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    steer: boolean,
    tireMat: THREE.Material,
    rimMat: THREE.Material,
    chainMat: THREE.Material
  ) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const roll = new THREE.Group();
    const cast = !this.isSoftwareGl;

    // Rounded tire: cylindrical carcass + shoulder torus so it reads as rubber
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = cast;
    const shoulder = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.84, width * 0.26, 8, 22), tireMat);
    shoulder.rotation.y = Math.PI / 2;
    roll.add(tire, shoulder);

    // Chunky tread lugs around the circumference
    const lugCount = 9;
    for (let i = 0; i < lugCount; i++) {
      const a = (i / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(new THREE.BoxGeometry(width * 0.96, 0.07, radius * 0.2), tireMat);
      lug.position.set(0, Math.cos(a) * radius, Math.sin(a) * radius);
      lug.rotation.x = -a;
      roll.add(lug);
    }

    // Rim, hub and 5 spokes (makes rotation instantly readable)
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width + 0.04, 20), rimMat);
    rim.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.24, width + 0.1, 12), rimMat);
    hub.rotation.z = Math.PI / 2;
    roll.add(rim, hub);
    for (let i = 0; i < 5; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, radius * 1.02, 0.075), this.darkMat);
      spoke.rotation.x = (i / 5) * Math.PI;
      roll.add(spoke);
    }

    // Snow-chain upgrade hardware (toggled from applyUpgrades)
    const chain = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.02, 0.045, 6, 24), chainMat);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = (i === 0 ? -1 : 1) * width * 0.24;
      chain.add(ring);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const strap = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.06, 0.14), chainMat);
      strap.position.set(0, Math.cos(a) * radius * 1.02, Math.sin(a) * radius * 1.02);
      strap.rotation.x = -a;
      chain.add(strap);
    }
    chain.visible = false;
    roll.add(chain);

    // Fender flare above the wheel (kept on pivot so it follows steering)
    const arch = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.2, 0.095, 7, 16, Math.PI), this.darkMat);
    arch.rotation.y = Math.PI / 2;
    arch.position.y = 0.02;
    pivot.add(arch, roll);
    this.bodyGroup.add(pivot);

    this.registerWheel(pivot, roll, radius, steer, chain);
  }

  private addBeacon(y: number, z: number, color = 0xff9900) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.23, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.8 })
    );
    base.position.set(0, y, z);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.6,
        transparent: true,
        opacity: 0.9,
      })
    );
    dome.position.y = 0.12;
    base.add(dome);
    this.beaconRotator = new THREE.Group();
    dome.add(this.beaconRotator);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.26), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tip.position.y = 0.06;
    this.beaconRotator.add(tip);

    this.beaconLight = new THREE.PointLight(color, 1.8, 11, 1.6);
    this.beaconLight.position.set(0, y + 0.4, z);
    this.shell.add(base, this.beaconLight);
  }

  private addWinchDrum(x: number, y: number, z: number, radius = 0.2, width = 0.62) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), this.chromeMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(x, y, z);
    const flanges = [-1, 1].map((s) => {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.35, radius * 1.35, 0.05, 16), this.darkMat);
      f.rotation.z = Math.PI / 2;
      f.position.x = s * width * 0.5;
      drum.add(f);
      return f;
    });
    void flanges;
    this.shell.add(drum);
    this.winchDrum = drum;
  }

  // ------------------------------------------------------------------ GLB model rigging helpers (v9 modeling pipeline)
  private glbMaterialTable(ctx: { tireMat: THREE.Material; rimMat: THREE.Material; bladeMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }): Record<string, THREE.Material> {
    const ledMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.8 });
    this.sensorLedMat = ledMat;
    return {
      paint_body: this.bodyMat,
      paint_accent: this.accentMat,
      dark: this.darkMat,
      chrome: this.chromeMat,
      glass: this.glassMat,
      tire: ctx.tireMat,
      rim: ctx.rimMat,
      blade: ctx.bladeMat,
      lamp: ctx.lampWhite,
      tail: ctx.tailRed,
      amber: this.amberMat,
      snow: this.snowMat,
      chain: this.chainMat,
      beacon: this.beaconMat,
      led: ledMat,
    };
  }

  /** Re-bind GLB material names → rig materials (paint colors/emissives stay live) and mark geometry as shared. */
  private bindGlbModel(model: THREE.Object3D, ctx: { tireMat: THREE.Material; rimMat: THREE.Material; bladeMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }) {
    if (Object.keys(this.glbMats).length === 0) this.glbMats = this.glbMaterialTable(ctx);
    this.rebindTree(model, true);
  }

  private rebindTree(node: THREE.Object3D, markShared = false) {
    const cast = !this.isSoftwareGl;
    node.traverse((o) => {
      if (markShared) o.userData.sharedGeo = true;
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const matName = (mesh.material as THREE.Material)?.name || '';
      const mapped = this.glbMats[matName];
      if (mapped) mesh.material = mapped;
      mesh.castShadow = cast && matName !== 'glass';
    });
  }

  /** Child node by name, tolerating Blender's de-duplication suffixes (`chain`, `chain001`, `chain.001`, …). */
  private childByPrefix(parent: THREE.Object3D | null | undefined, base: string): THREE.Group | null {
    if (!parent) return null;
    for (const c of parent.children) {
      if (c.name === base || c.name.startsWith(base + '0') || c.name.startsWith(base + '.')) return c as THREE.Group;
    }
    return null;
  }

  /** Wire one GLB wheel group (`wheel` empty → roll node) into the rig, hiding chain + rim_up until upgrades enable them. */
  private addModelWheel(model: THREE.Object3D, pivotName: string, rollName: string, radius: number, steer: boolean, chainOverride?: THREE.Group | null) {
    const pivot = model.getObjectByName(pivotName) as THREE.Group | undefined;
    const roll = model.getObjectByName(rollName) as THREE.Group | undefined;
    if (!pivot || !roll) return;
    const chain = chainOverride !== undefined ? chainOverride : this.childByPrefix(roll, 'chain');
    if (chain) chain.visible = false;
    const rimUp = this.childByPrefix(roll, 'rim_up');
    if (rimUp) {
      rimUp.visible = false;
      this.rimUps.push(rimUp);
    }
    this.registerWheel(pivot, roll, radius, steer, chain);
  }

  /** Beacon rotator + light attached to the GLB `beacon` dome mesh. */
  private attachGlbBeacon(dome: THREE.Object3D, color = 0xff9900, lightColor = 0xff9900) {
    this.beaconRotator = new THREE.Group();
    dome.add(this.beaconRotator);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tip.position.y = 0.02;
    this.beaconRotator.add(tip);
    this.beaconLight = new THREE.PointLight(lightColor, 1.8, 11, 1.6);
    this.beaconLight.position.set(dome.position.x, dome.position.y + 0.35, dome.position.z);
    void color;
    this.shell.add(this.beaconLight);
  }

  private glbAnchor(model: THREE.Object3D | null, name: string, fallback: Anchor): Anchor {
    const e = model?.getObjectByName(name);
    return e ? [e.position.x, e.position.y, e.position.z] : fallback;
  }

  // ------------------------------------------------------------------ GLB-modeled snowplow (v9 modeling pipeline)
  private buildSnowplowFromModel(ctx: { tireMat: THREE.Material; rimMat: THREE.Material; bladeMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }): boolean {
    const model = cloneModel('vehicles/snowplow');
    if (!model) return false;
    this.bindGlbModel(model, ctx);
    this.modelRoot = model;
    this.shell.add(model);

    // wheels: steer_* pivots on the front axle, wheel_* pivots on the rear, chains / alloy rims toggled by upgrades
    this.addModelWheel(model, 'steer_fl', 'wheel_fl', 0.48, true);
    this.addModelWheel(model, 'steer_fr', 'wheel_fr', 0.48, true);
    this.addModelWheel(model, 'wheel_rl', 'wheel_rl', 0.48, false);
    this.addModelWheel(model, 'wheel_rr', 'wheel_rr', 0.48, false);

    const blade = model.getObjectByName('blade') as THREE.Group | null;
    if (blade) {
      this.bladeGroup = blade;
      this.bladeBase.copy(blade.position);
    }
    this.bladeWingsGroup = (model.getObjectByName('blade_wings') as THREE.Group | null) || null;

    const dome = model.getObjectByName('beacon');
    if (dome) this.attachGlbBeacon(dome);
    this.winchDrum = (model.getObjectByName('winch_drum') as THREE.Mesh | null) || null;

    this.anchorEngine = this.glbAnchor(model, 'anchor_engine', this.anchorEngine);
    this.anchorWinch = this.glbAnchor(model, 'anchor_winch', this.anchorWinch);
    this.anchorSensor = this.glbAnchor(model, 'anchor_sensor', this.anchorSensor);
    return true;
  }

  // ------------------------------------------------------------------ GLB-modeled tow truck (front steer pair + rear tandem)
  private buildTowTruckFromModel(): boolean {
    const model = cloneModel('vehicles/tow_truck');
    if (!model) return false;
    this.bindGlbModel(model, {
      tireMat: this.tireMat, rimMat: this.rimMat, bladeMat: this.bladeMat, lampWhite: this.lampMat, tailRed: this.tailMats[0],
    });
    this.modelRoot = model;
    this.shell.add(model);

    this.addModelWheel(model, 'steer_fl', 'wheel_fl', 0.50, true);
    this.addModelWheel(model, 'steer_fr', 'wheel_fr', 0.50, true);
    for (const side of ['l', 'r']) {
      const axle = model.getObjectByName('wheel_r' + side);
      const chain = this.childByPrefix(axle, 'chain');
      if (chain) chain.visible = false;
      for (const n of [1, 2]) {
        const rollName = `wheel_r${side}${n}`;
        const roll = model.getObjectByName(rollName) as THREE.Group | undefined;
        const pivot = axle as THREE.Group | undefined;
        if (!roll || !pivot) continue;
        const rimUp = this.childByPrefix(roll, 'rim_up');
        if (rimUp) { rimUp.visible = false; this.rimUps.push(rimUp); }
        this.registerWheel(pivot, roll, 0.50, false, chain);
      }
    }

    const blade = model.getObjectByName('blade') as THREE.Group | null;
    if (blade) {
      this.bladeGroup = blade;
      this.bladeBase.copy(blade.position);
    }
    this.bladeWingsGroup = (model.getObjectByName('blade_wings') as THREE.Group | null) || null;
    const dome = model.getObjectByName('beacon');
    if (dome) this.attachGlbBeacon(dome, 0xffaa00, 0xffaa00);
    this.winchDrum = (model.getObjectByName('winch_drum') as THREE.Mesh | null) || null;
    this.anchorEngine = this.glbAnchor(model, 'anchor_engine', this.anchorEngine);
    this.anchorWinch = this.glbAnchor(model, 'anchor_winch', this.anchorWinch);
    this.anchorSensor = this.glbAnchor(model, 'anchor_sensor', this.anchorSensor);
    return true;
  }

  // ------------------------------------------------------------------ GLB-modeled tracked rover (sprockets + road rollers)
  private buildTrackedRoverFromModel(): boolean {
    const model = cloneModel('vehicles/tracked_rover');
    if (!model) return false;
    this.bindGlbModel(model, {
      tireMat: this.tireMat, rimMat: this.rimMat, bladeMat: this.bladeMat, lampWhite: this.lampMat, tailRed: this.tailMats[0],
    });
    this.modelRoot = model;
    this.shell.add(model);

    for (const side of ['l', 'r']) {
      for (const [nm, rad] of [['sprocket_f' + side, 0.34], ['sprocket_r' + side, 0.34]] as [string, number][]) {
        const mesh = model.getObjectByName(nm);
        if (mesh) this.trackRollers.push({ mesh, radius: rad, spin: 0 });
      }
      for (let i = 1; i <= 4; i++) {
        const mesh = model.getObjectByName(`roller_${side}${i}`);
        if (mesh) this.trackRollers.push({ mesh, radius: 0.22, spin: 0 });
      }
    }

    const blade = model.getObjectByName('blade') as THREE.Group | null;
    if (blade) {
      this.bladeGroup = blade;
      this.bladeBase.copy(blade.position);
    }
    this.bladeWingsGroup = (model.getObjectByName('blade_wings') as THREE.Group | null) || null;
    const dome = model.getObjectByName('beacon');
    if (dome) this.attachGlbBeacon(dome, 0x38bdf8, 0x38bdf8);
    this.winchDrum = (model.getObjectByName('winch_drum') as THREE.Mesh | null) || null;
    this.anchorEngine = this.glbAnchor(model, 'anchor_engine', this.anchorEngine);
    this.anchorWinch = this.glbAnchor(model, 'anchor_winch', this.anchorWinch);
    this.anchorSensor = this.glbAnchor(model, 'anchor_sensor', this.anchorSensor);
    return true;
  }

  // ------------------------------------------------------------------ GLB-modeled snowmobile (steerable skis, no rolling wheels)
  private buildSnowmobileFromModel(): boolean {
    const model = cloneModel('vehicles/snowmobile');
    if (!model) return false;
    this.bindGlbModel(model, {
      tireMat: this.tireMat, rimMat: this.rimMat, bladeMat: this.bladeMat, lampWhite: this.lampMat, tailRed: this.tailMats[0],
    });
    this.modelRoot = model;
    this.shell.add(model);

    for (const side of ['fl', 'fr']) {
      const pivot = model.getObjectByName('steer_' + side) as THREE.Group | undefined;
      if (pivot) this.registerWheel(pivot, pivot, 0.001, true, null);
    }

    const blade = model.getObjectByName('blade') as THREE.Group | null;
    if (blade) {
      this.bladeGroup = blade;
      this.bladeBase.copy(blade.position);
    }
    this.bladeWingsGroup = (model.getObjectByName('blade_wings') as THREE.Group | null) || null;
    const dome = model.getObjectByName('beacon');
    if (dome) this.attachGlbBeacon(dome, 0xf97316, 0xf97316);
    this.winchDrum = (model.getObjectByName('winch_drum') as THREE.Mesh | null) || null;
    this.anchorEngine = this.glbAnchor(model, 'anchor_engine', this.anchorEngine);
    this.anchorWinch = this.glbAnchor(model, 'anchor_winch', this.anchorWinch);
    this.anchorSensor = this.glbAnchor(model, 'anchor_sensor', this.anchorSensor);
    return true;
  }

  // ------------------------------------------------------------------ snowplow
  private buildSnowplow(ctx: { tireMat: THREE.Material; rimMat: THREE.Material; bladeMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }) {
    const S = this.shell;
    const cast = !this.isSoftwareGl;
    const { tireMat, rimMat, bladeMat, lampWhite, tailRed } = ctx;

    // Heavy ladder frame + body sills
    const frame = new THREE.Mesh(rbox(1.5, 0.36, 3.75, 0.1), this.darkMat);
    frame.position.set(0, 0.56, 0.02);
    const sill = new THREE.Mesh(rbox(1.86, 0.34, 3.3, 0.14), this.bodyMat);
    sill.position.set(0, 0.8, 0.05);
    sill.castShadow = cast;
    S.add(frame, sill);

    // Cab: rounded lower tub, narrower upper cabin, roof with snow cap
    const lowerCab = new THREE.Mesh(rbox(2.0, 0.96, 2.05, 0.24, 3), this.bodyMat);
    lowerCab.position.set(0, 1.27, 0.48);
    lowerCab.castShadow = cast;
    const upperCab = new THREE.Mesh(rbox(1.8, 0.8, 1.42, 0.22, 3), this.bodyMat);
    upperCab.position.set(0, 2.02, 0.34);
    upperCab.castShadow = cast;
    const roof = new THREE.Mesh(rbox(1.92, 0.14, 1.56, 0.07), this.bodyMat);
    roof.position.set(0, 2.44, 0.34);
    const roofSnow = new THREE.Mesh(rbox(1.66, 0.09, 1.2, 0.05), new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.85 }));
    roofSnow.position.set(0, 2.53, 0.3);
    S.add(lowerCab, upperCab, roof, roofSnow);

    // Sloped hood + grille + chrome bumper
    const hood = new THREE.Mesh(rbox(1.78, 0.56, 1.24, 0.18, 3), this.bodyMat);
    hood.position.set(0, 1.22, 1.82);
    hood.rotation.x = 0.05;
    hood.castShadow = cast;
    const grille = new THREE.Mesh(rbox(1.2, 0.36, 0.1, 0.04), this.darkMat);
    grille.position.set(0, 1.16, 2.43);
    const grilleBars = new THREE.Mesh(rbox(1.1, 0.06, 0.06, 0.02), this.chromeMat);
    grilleBars.position.set(0, 1.16, 2.47);
    const bumper = new THREE.Mesh(rbox(2.0, 0.24, 0.24, 0.09), this.chromeMat);
    bumper.position.set(0, 0.82, 2.44);
    S.add(hood, grille, grilleBars, bumper);

    // Windshield, A-pillars & side glass
    const ws = new THREE.Mesh(rbox(1.54, 0.64, 0.08, 0.05), this.glassMat);
    ws.position.set(0, 2.0, 1.03);
    ws.rotation.x = -0.16;
    S.add(ws);
    [-0.8, 0.8].forEach((px) => {
      const pillar = new THREE.Mesh(rbox(0.1, 0.84, 0.14, 0.04), this.bodyMat);
      pillar.position.set(px, 2.02, 1.0);
      pillar.rotation.x = -0.16;
      const side = new THREE.Mesh(rbox(0.06, 0.54, 0.9, 0.04), this.glassMat);
      side.position.set(px * 1.125, 2.0, 0.34);
      S.add(pillar, side);
    });

    // Side mirrors on arms
    [-1, 1].forEach((sx) => {
      const arm = new THREE.Mesh(rbox(0.26, 0.05, 0.05, 0.02), this.darkMat);
      arm.position.set(sx * 1.0, 2.02, 0.98);
      const mirror = new THREE.Mesh(rbox(0.08, 0.3, 0.18, 0.04), this.darkMat);
      mirror.position.set(sx * 1.14, 2.02, 1.02);
      S.add(arm, mirror);
    });

    // Roof light bar + work lamps
    const bar = new THREE.Mesh(rbox(1.36, 0.1, 0.12, 0.04), this.darkMat);
    bar.position.set(0, 2.56, 1.02);
    S.add(bar);
    [-0.48, 0, 0.48].forEach((lx) => {
      const lamp = new THREE.Mesh(rbox(0.24, 0.14, 0.12, 0.05), lampWhite);
      lamp.position.set(lx, 2.62, 1.06);
      S.add(lamp);
    });

    // Rear salt hopper on a flatbed with spreader disc
    const bed = new THREE.Mesh(rbox(1.98, 0.5, 1.9, 0.12), this.darkMat);
    bed.position.set(0, 1.1, -1.16);
    bed.castShadow = cast;
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.5, 0.86, 8), this.accentMat);
    hopper.position.set(0, 1.66, -1.16);
    hopper.rotation.y = Math.PI / 8;
    hopper.castShadow = cast;
    const hopperLid = new THREE.Mesh(rbox(1.5, 0.1, 1.5, 0.05), this.darkMat);
    hopperLid.position.set(0, 2.12, -1.16);
    const hopperSnow = new THREE.Mesh(rbox(1.3, 0.09, 1.3, 0.05), new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.85 }));
    hopperSnow.position.set(0, 2.2, -1.16);
    const spreader = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 16), this.darkMat);
    spreader.position.set(0, 0.56, -2.02);
    S.add(bed, hopper, hopperLid, hopperSnow, spreader);

    // Twin chrome exhaust stacks with heat shields
    [-0.96, 0.96].forEach((sx) => {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.55, 12), this.chromeMat);
      stack.position.set(sx, 1.85, -0.22);
      stack.castShadow = cast;
      const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 12), this.darkMat);
      shield.position.set(sx, 1.65, -0.22);
      S.add(stack, shield);
    });

    // Lights
    const hlGeo = rbox(0.28, 0.16, 0.08, 0.04);
    [-0.62, 0.62].forEach((lx) => {
      const hl = new THREE.Mesh(hlGeo, lampWhite);
      hl.position.set(lx, 1.08, 2.47);
      const tl = new THREE.Mesh(hlGeo, tailRed);
      tl.position.set(lx * 1.15, 1.02, -2.12);
      S.add(hl, tl);
    });

    // Front hydraulic plow blade
    const bladeG = new THREE.Group();
    this.bladeGroup = bladeG;
    this.bladeBase.set(0, 0.3, 2.42);
    bladeG.position.copy(this.bladeBase);
    const ramGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.95, 10);
    [-0.55, 0.55].forEach((ax) => {
      const ram = new THREE.Mesh(ramGeo, this.chromeMat);
      ram.rotation.x = Math.PI / 2.7;
      ram.position.set(ax, 0.32, -0.3);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.45, 10), this.darkMat);
      sleeve.rotation.x = Math.PI / 2.7;
      sleeve.position.set(ax, 0.2, -0.5);
      bladeG.add(ram, sleeve);
    });
    const mainBlade = new THREE.Mesh(rbox(2.65, 0.8, 0.16, 0.09, 3), bladeMat);
    mainBlade.position.set(0, 0.44, 0.3);
    mainBlade.rotation.x = -0.26;
    mainBlade.castShadow = cast;
    const cuttingEdge = new THREE.Mesh(rbox(2.68, 0.13, 0.1, 0.04), this.chromeMat);
    cuttingEdge.position.set(0, 0.05, 0.42);
    const topFlap = new THREE.Mesh(rbox(2.7, 0.16, 0.1, 0.05), this.darkMat);
    topFlap.position.set(0, 0.85, 0.23);
    const flapSnow = new THREE.Mesh(rbox(2.6, 0.09, 0.16, 0.04), new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.85 }));
    flapSnow.position.set(0, 0.96, 0.2);
    bladeG.add(mainBlade, cuttingEdge, topFlap, flapSnow);
    // Vertical reinforcement ribs on the mouldboard back
    [-0.85, 0, 0.85].forEach((rx) => {
      const rib = new THREE.Mesh(rbox(0.12, 0.62, 0.12, 0.04), this.darkMat);
      rib.position.set(rx, 0.42, 0.17);
      rib.rotation.x = -0.26;
      bladeG.add(rib);
    });
    // Amber marker lamps on both blade ends
    [-1.36, 1.36].forEach((mx) => {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 2.4 })
      );
      marker.position.set(mx, 0.82, 0.22);
      bladeG.add(marker);
    });

    // Dynamic accumulated snow mound rolling in front of the blade
    this.plowSnowMound = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 2),
      new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.92, flatShading: false })
    );
    this.plowSnowMound.position.set(0, 0.22, 0.72);
    this.plowSnowMound.scale.set(1.25, 0.01, 0.45);
    this.plowSnowMound.visible = false;
    this.bladeWingsGroup = new THREE.Group();
    bladeG.add(this.plowSnowMound, this.bladeWingsGroup);
    S.add(this.bladeGroup);

    const chainMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });
    this.addWheel(-1.12, 0.48, 1.38, 0.48, 0.44, true, tireMat, rimMat, chainMat);
    this.addWheel(1.12, 0.48, 1.38, 0.48, 0.44, true, tireMat, rimMat, chainMat);
    this.addWheel(-1.12, 0.48, -1.18, 0.48, 0.44, false, tireMat, rimMat, chainMat);
    this.addWheel(1.12, 0.48, -1.18, 0.48, 0.44, false, tireMat, rimMat, chainMat);

    this.addBeacon(2.52, 0.34, 0xff9900);
    this.anchorEngine = [0, 1.54, 1.8];
    this.anchorWinch = [0, 1.3, 2.36];
    this.anchorSensor = [0, 2.56, 0.1];
  }

  // ------------------------------------------------------------------ tow truck
  private buildTowTruck(ctx: { tireMat: THREE.Material; rimMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }) {
    const S = this.shell;
    const cast = !this.isSoftwareGl;
    const { tireMat, rimMat, lampWhite, tailRed } = ctx;

    // Heavy ladder chassis
    const frame = new THREE.Mesh(rbox(1.62, 0.4, 4.6, 0.1), this.darkMat);
    frame.position.set(0, 0.58, -0.05);

    // Chrome bull-bar with tow hooks
    const bull = new THREE.Mesh(rbox(2.06, 0.46, 0.24, 0.1), this.chromeMat);
    bull.position.set(0, 0.76, 2.46);
    [-0.62, 0.62].forEach((hx) => {
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.04, 8, 12, Math.PI * 1.4), this.accentMat);
      hook.position.set(hx, 0.56, 2.55);
      hook.rotation.y = Math.PI / 2;
      S.add(hook);
    });
    S.add(frame, bull);

    // Cab
    const lowerCab = new THREE.Mesh(rbox(2.02, 0.98, 1.98, 0.24, 3), this.bodyMat);
    lowerCab.position.set(0, 1.3, 0.92);
    lowerCab.castShadow = cast;
    const upperCab = new THREE.Mesh(rbox(1.84, 0.82, 1.4, 0.22, 3), this.bodyMat);
    upperCab.position.set(0, 2.06, 0.78);
    upperCab.castShadow = cast;
    const roof = new THREE.Mesh(rbox(1.94, 0.14, 1.52, 0.07), this.bodyMat);
    roof.position.set(0, 2.5, 0.78);
    const roofSnow = new THREE.Mesh(rbox(1.7, 0.09, 1.2, 0.05), new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.85 }));
    roofSnow.position.set(0, 2.59, 0.78);
    S.add(lowerCab, upperCab, roof, roofSnow);

    // Long hood, grille & bumper
    const hood = new THREE.Mesh(rbox(1.84, 0.6, 1.24, 0.18, 3), this.bodyMat);
    hood.position.set(0, 1.26, 1.98);
    hood.rotation.x = 0.04;
    hood.castShadow = cast;
    const grille = new THREE.Mesh(rbox(1.24, 0.4, 0.1, 0.04), this.darkMat);
    grille.position.set(0, 1.2, 2.6);
    const grilleBar = new THREE.Mesh(rbox(1.12, 0.06, 0.06, 0.02), this.chromeMat);
    grilleBar.position.set(0, 1.2, 2.64);
    S.add(hood, grille, grilleBar);

    // Windshield & side glass
    const ws = new THREE.Mesh(rbox(1.58, 0.62, 0.08, 0.05), this.glassMat);
    ws.position.set(0, 2.06, 1.44);
    ws.rotation.x = -0.16;
    S.add(ws);
    [-0.82, 0.82].forEach((px) => {
      const side = new THREE.Mesh(rbox(0.06, 0.54, 0.9, 0.04), this.glassMat);
      side.position.set(px * 1.125, 2.04, 0.8);
      const mirror = new THREE.Mesh(rbox(0.08, 0.3, 0.18, 0.04), this.darkMat);
      mirror.position.set(px * 1.2, 2.06, 1.42);
      S.add(side, mirror);
    });

    // Wrecker flatbed with side rails
    const deck = new THREE.Mesh(rbox(2.12, 0.42, 2.6, 0.1), this.darkMat);
    deck.position.set(0, 1.02, -1.2);
    deck.castShadow = cast;
    S.add(deck);
    [-1, 1].forEach((sx) => {
      const rail = new THREE.Mesh(rbox(0.16, 0.5, 2.3, 0.07), this.bodyMat);
      rail.position.set(sx * 0.98, 1.38, -1.15);
      S.add(rail);
    });

    // Hydraulic tow boom, double-acting rams, sheave & rear hook
    const boomBase = new THREE.Mesh(rbox(0.8, 0.72, 0.78, 0.12), this.accentMat);
    boomBase.position.set(0, 1.55, -0.72);
    const boom = new THREE.Mesh(rbox(0.36, 0.38, 2.75, 0.1), this.accentMat);
    boom.position.set(0, 2.12, -1.7);
    boom.rotation.x = 0.36;
    boom.castShadow = cast;
    [-0.22, 0.22].forEach((rx) => {
      const ram = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 10), this.chromeMat);
      ram.position.set(rx * 1.8, 1.55, -1.18);
      ram.rotation.x = Math.PI / 2.5;
      S.add(ram);
    });
    const sheave = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 16), this.chromeMat);
    sheave.rotation.z = Math.PI / 2;
    sheave.position.set(0, 2.48, -2.95);
    const rearHook = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.055, 8, 14), this.accentMat);
    rearHook.position.set(0, 0.74, -2.58);
    S.add(boomBase, boom, sheave, rearHook);
    this.addWinchDrum(0, 1.66, -1.32, 0.22, 0.68);

    // Side tool lockers
    [-0.9, 0.9].forEach((sx) => {
      const locker = new THREE.Mesh(rbox(0.26, 0.46, 0.95, 0.06), this.darkMat);
      locker.position.set(sx, 0.78, 0.96);
      S.add(locker);
    });

    // Lights
    const hlGeo = rbox(0.3, 0.17, 0.08, 0.04);
    [-0.68, 0.68].forEach((lx) => {
      const hl = new THREE.Mesh(hlGeo, lampWhite);
      hl.position.set(lx, 1.1, 2.66);
      const tl = new THREE.Mesh(hlGeo, tailRed);
      tl.position.set(lx * 1.15, 1.02, -2.52);
      S.add(hl, tl);
    });

    const chainMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.85 });
    this.addWheel(-1.14, 0.5, 1.62, 0.5, 0.44, true, tireMat, rimMat, chainMat);
    this.addWheel(1.14, 0.5, 1.62, 0.5, 0.44, true, tireMat, rimMat, chainMat);
    this.addWheel(-1.14, 0.5, -0.78, 0.5, 0.48, false, tireMat, rimMat, chainMat);
    this.addWheel(1.14, 0.5, -0.78, 0.5, 0.48, false, tireMat, rimMat, chainMat);
    this.addWheel(-1.14, 0.5, -1.86, 0.5, 0.48, false, tireMat, rimMat, chainMat);
    this.addWheel(1.14, 0.5, -1.86, 0.5, 0.48, false, tireMat, rimMat, chainMat);

    this.addBeacon(2.58, 0.95, 0xffaa00);
    this.anchorEngine = [0, 1.58, 1.96];
    this.anchorWinch = [0, 0.86, 2.62];
    this.anchorSensor = [0, 2.6, 0.62];
  }

  // ------------------------------------------------------------------ tracked rover
  private buildTrackedRover(ctx: { tireMat: THREE.Material; bladeMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }) {
    const S = this.shell;
    const cast = !this.isSoftwareGl;
    const { tireMat, bladeMat, lampWhite, tailRed } = ctx;

    // Armored lower hull with sloped nose plate
    const hull = new THREE.Mesh(rbox(1.94, 0.74, 3.8, 0.22, 3), this.bodyMat);
    hull.position.set(0, 1.06, 0);
    hull.castShadow = cast;
    const nose = new THREE.Mesh(rbox(1.86, 0.5, 0.8, 0.2), this.bodyMat);
    nose.position.set(0, 1.14, 1.86);
    nose.rotation.x = 0.45;
    S.add(hull, nose);

    // Crew cabin with panoramic windshield and roof rack with LED bar
    const cabin = new THREE.Mesh(rbox(1.82, 0.9, 2.28, 0.24, 3), this.bodyMat);
    cabin.position.set(0, 1.8, 0.5);
    cabin.castShadow = cast;
    const ws = new THREE.Mesh(rbox(1.62, 0.68, 0.08, 0.05), this.glassMat);
    ws.position.set(0, 1.86, 1.64);
    ws.rotation.x = -0.26;
    S.add(cabin, ws);
    [-0.86, 0.86].forEach((px) => {
      const sideWin = new THREE.Mesh(rbox(0.06, 0.52, 1.3, 0.04), this.glassMat);
      sideWin.position.set(px * 1.12, 1.86, 0.55);
      S.add(sideWin);
    });
    const rack = new THREE.Mesh(rbox(1.6, 0.1, 1.6, 0.05), this.darkMat);
    rack.position.set(0, 2.31, 0.42);
    const ledBar = new THREE.Mesh(rbox(1.26, 0.13, 0.13, 0.05), lampWhite);
    ledBar.position.set(0, 2.34, 1.24);
    S.add(rack, ledBar);
    // Roof cargo tubes
    [-0.42, 0, 0.42].forEach((rx) => {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.25, 12), this.accentMat);
      tube.rotation.x = Math.PI / 2;
      tube.position.set(rx, 2.46, 0.1);
      S.add(tube);
    });

    // Passenger pod at rear with window
    const pod = new THREE.Mesh(rbox(1.78, 0.84, 1.5, 0.22, 3), this.accentMat);
    pod.position.set(0, 1.72, -1.3);
    pod.castShadow = cast;
    const podWin = new THREE.Mesh(rbox(1.2, 0.36, 0.06, 0.04), this.glassMat);
    podWin.position.set(0, 1.84, -2.04);
    S.add(pod, podWin);

    // Caterpillar tracks: belt + fender skirt + sprockets & road wheels
    const buildTrack = (sideX: number) => {
      const tg = new THREE.Group();
      tg.position.set(sideX, 0, 0);
      const belt = new THREE.Mesh(rbox(0.68, 0.86, 3.95, 0.3, 3), tireMat);
      belt.position.set(0, 0.5, 0);
      belt.castShadow = cast;
      const skirt = new THREE.Mesh(rbox(0.76, 0.12, 4.0, 0.05), this.bodyMat);
      skirt.position.set(0, 1.0, 0);
      tg.add(belt, skirt);
      // Sprockets (front & rear) — these spin
      [-1.72, 1.72].forEach((sz) => {
        const sprocket = new THREE.Group();
        sprocket.position.set(0, 0.5, sz);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.72, 16), this.darkMat);
        disc.rotation.z = Math.PI / 2;
        sprocket.add(disc);
        for (let i = 0; i < 4; i++) {
          const spoke = new THREE.Mesh(rbox(0.76, 0.09, 0.52, 0.03), this.chromeMat);
          spoke.rotation.x = (i / 4) * Math.PI;
          sprocket.add(spoke);
        }
        tg.add(sprocket);
        this.trackRollers.push({ mesh: sprocket, radius: 0.34, spin: 0 });
      });
      // Bottom road wheels
      [-1.2, -0.4, 0.4, 1.2].forEach((rz) => {
        const roller = new THREE.Group();
        roller.position.set(0, 0.24, rz);
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.74, 14), this.chromeMat);
        wheel.rotation.z = Math.PI / 2;
        roller.add(wheel);
        const bar = new THREE.Mesh(rbox(0.78, 0.06, 0.3, 0.02), this.darkMat);
        roller.add(bar);
        tg.add(roller);
        this.trackRollers.push({ mesh: roller, radius: 0.22, spin: 0 });
      });
      // Track tread blocks for motion readability
      for (let i = 0; i < 4; i++) {
        const grouser = new THREE.Mesh(rbox(0.76, 0.08, 0.18, 0.03), this.darkMat);
        grouser.position.set(0, 0.95, -1.5 + i * 1.0);
        tg.add(grouser);
      }
      this.bodyGroup.add(tg);
    };
    buildTrack(-1.16);
    buildTrack(1.16);

    // Front grader blade with amber tips
    const bladeG = new THREE.Group();
    this.bladeGroup = bladeG;
    this.bladeBase.set(0, 0.3, 2.12);
    bladeG.position.copy(this.bladeBase);
    const smallBlade = new THREE.Mesh(rbox(2.34, 0.58, 0.14, 0.08), bladeMat);
    smallBlade.position.set(0, 0.32, 0.24);
    smallBlade.rotation.x = -0.24;
    smallBlade.castShadow = cast;
    const edge = new THREE.Mesh(rbox(2.36, 0.1, 0.1, 0.04), this.chromeMat);
    edge.position.set(0, 0.05, 0.34);
    bladeG.add(smallBlade, edge);
    [-1.18, 1.18].forEach((mx) => {
      const marker = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 2.2 }));
      marker.position.set(mx, 0.62, 0.2);
      bladeG.add(marker);
    });
    this.bladeWingsGroup = new THREE.Group();
    bladeG.add(this.bladeWingsGroup);
    S.add(this.bladeGroup);

    // Lights & rescue roof beacon
    [-0.64, 0.64].forEach((lx) => {
      const hl = new THREE.Mesh(rbox(0.26, 0.15, 0.08, 0.04), lampWhite);
      hl.position.set(lx, 1.2, 2.08);
      S.add(hl);
    });
    const tl = new THREE.Mesh(rbox(0.62, 0.15, 0.08, 0.04), tailRed);
    tl.position.set(0, 1.22, -2.02);
    S.add(tl);

    this.addBeacon(2.38, 0.46, 0x38bdf8);
    this.anchorEngine = [0, 2.46, 1.12];
    this.anchorWinch = [0, 1.12, 2.12];
    this.anchorSensor = [0, 2.4, -0.05];
  }

  // ------------------------------------------------------------------ snowmobile
  private buildSnowmobile(ctx: { tireMat: THREE.Material; lampWhite: THREE.Material; tailRed: THREE.MeshStandardMaterial }) {
    const S = this.shell;
    const cast = !this.isSoftwareGl;
    const { tireMat, lampWhite, tailRed } = ctx;

    // Tunnel chassis & belly pan
    const tunnel = new THREE.Mesh(rbox(0.76, 0.36, 2.25, 0.12), this.darkMat);
    tunnel.position.set(0, 0.5, -0.25);
    const belly = new THREE.Mesh(rbox(0.82, 0.18, 1.5, 0.08), this.darkMat);
    belly.position.set(0, 0.36, 0.62);
    belly.rotation.x = 0.1;
    S.add(tunnel, belly);

    // Sculpted cowl & side panels
    const cowl = new THREE.Mesh(rbox(0.9, 0.52, 1.3, 0.22, 3), this.bodyMat);
    cowl.position.set(0, 0.86, 0.56);
    cowl.rotation.x = 0.16;
    cowl.castShadow = cast;
    [-1, 1].forEach((sx) => {
      const panel = new THREE.Mesh(rbox(0.1, 0.4, 1.05, 0.08), this.accentMat);
      panel.position.set(sx * 0.44, 0.74, 0.5);
      panel.rotation.z = sx * -0.18;
      S.add(panel);
    });
    S.add(cowl);

    // Contoured seat + backrest
    const seat = new THREE.Mesh(rbox(0.58, 0.26, 1.15, 0.11), tireMat);
    seat.position.set(0, 0.92, -0.42);
    const backrest = new THREE.Mesh(rbox(0.54, 0.34, 0.16, 0.07), tireMat);
    backrest.position.set(0, 1.12, -1.02);
    backrest.rotation.x = -0.15;
    S.add(seat, backrest);

    // Rear rubber track with lugs and idler wheels
    const track = new THREE.Mesh(rbox(0.64, 0.36, 1.75, 0.15), tireMat);
    track.position.set(0, 0.24, -0.48);
    track.castShadow = cast;
    S.add(track);
    for (let i = 0; i < 6; i++) {
      const lug = new THREE.Mesh(rbox(0.66, 0.07, 0.14, 0.03), this.darkMat);
      lug.position.set(0, 0.06, -1.2 + i * 0.3);
      S.add(lug);
    }
    [-0.68, 0.5].forEach((iz) => {
      const idler = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.7, 14), this.chromeMat);
      idler.rotation.z = Math.PI / 2;
      idler.position.set(0, 0.22, iz);
      S.add(idler);
    });

    // Tinted windshield, handlebar with grips & riser
    const ws = new THREE.Mesh(rbox(0.7, 0.46, 0.06, 0.04), this.glassMat);
    ws.position.set(0, 1.24, 0.66);
    ws.rotation.x = -0.56;
    const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.32, 10), this.darkMat);
    riser.position.set(0, 1.12, 0.24);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.9, 10), this.chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.28, 0.26);
    S.add(ws, riser, bar);
    [-0.4, 0.4].forEach((gx) => {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), tireMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(gx, 1.28, 0.26);
      S.add(grip);
    });

    // Steerable front skis with upturned tips & suspension struts
    const buildSki = (sx: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.12, 0.98);
      const ski = new THREE.Mesh(rbox(0.26, 0.07, 1.3, 0.03), this.accentMat);
      ski.castShadow = cast;
      const tip = new THREE.Mesh(rbox(0.26, 0.07, 0.34, 0.03), this.accentMat);
      tip.position.set(0, 0.11, 0.72);
      tip.rotation.x = -0.68;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10), this.chromeMat);
      strut.position.set(0, 0.36, -0.08);
      strut.rotation.x = 0.22;
      const spring = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 12), this.darkMat);
      spring.rotation.x = Math.PI / 2;
      spring.position.set(0, 0.42, -0.02);
      pivot.add(ski, tip, strut, spring);
      this.bodyGroup.add(pivot);
      this.registerWheel(pivot, new THREE.Group(), 0.001, true, null);
    };
    buildSki(-0.68);
    buildSki(0.68);

    // Seated rescue driver with helmet & goggles
    const driver = new THREE.Group();
    driver.position.set(0, 0, 0);
    const torso = new THREE.Mesh(rbox(0.42, 0.62, 0.32, 0.13), this.bodyMat);
    torso.position.set(0, 1.32, -0.2);
    torso.rotation.x = 0.22;
    torso.castShadow = cast;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), new THREE.MeshStandardMaterial({ color: 0xfde2c4, roughness: 0.6 }));
    head.position.set(0, 1.72, -0.1);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.225, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), this.accentMat);
    helmet.position.set(0, 1.74, -0.1);
    const goggles = new THREE.Mesh(rbox(0.3, 0.1, 0.08, 0.04), this.glassMat);
    goggles.position.set(0, 1.73, 0.09);
    [-0.26, 0.26].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.5, 10), this.bodyMat);
      arm.position.set(ax, 1.4, 0.02);
      arm.rotation.set(1.05, 0, ax > 0 ? 0.32 : -0.32);
      driver.add(arm);
    });
    driver.add(torso, head, helmet, goggles);
    S.add(driver);

    // Lights
    const hl = new THREE.Mesh(rbox(0.34, 0.17, 0.09, 0.05), lampWhite);
    hl.position.set(0, 0.9, 1.2);
    const tl = new THREE.Mesh(rbox(0.38, 0.1, 0.07, 0.04), tailRed);
    tl.position.set(0, 0.8, -1.36);
    S.add(hl, tl);

    this.addBeacon(1.46, -1.0, 0xf97316);
    this.anchorEngine = [0, 1.06, 0.9];
    this.anchorWinch = [0, 0.66, 1.18];
    this.anchorSensor = [0, 1.44, 0.02];
  }

  // ------------------------------------------------------------------ upgrades
  private clearGroup(g: THREE.Group) {
    while (g.children.length > 0) {
      const c = g.children[0];
      g.remove(c);
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry?.dispose();
      });
    }
  }

  public applyUpgrades(upgrades: VehicleUpgrades, equipment?: EquipmentId[]) {
    const paint = PAINT_OPTIONS[upgrades.paintIndex] || PAINT_OPTIONS[0];
    this.lastUpgrades = upgrades;
    if (equipment) this.lastEquipment = equipment;
    this.originalBodyColor.set(paint.bodyColor);
    this.bodyMat.color.set(paint.bodyColor);
    this.accentMat.color.set(paint.accentColor);
    this.applyPaint(paint);

    // --- Blade system: GLB-modeled wing extensions (upgrades/blade_wings lv2..lv5), procedural fallback
    if (this.bladeWingsGroup) {
      this.clearGroup(this.bladeWingsGroup);
      if (upgrades.blade > 1) {
        const glbWing = cloneNode('upgrades/blade_wings', `blade_wings_lv${upgrades.blade}`);
        if (glbWing) {
          this.rebindTree(glbWing, true);
          // wing GLB is authored for the snowplow blade (half width 1.30) → scale laterally to each vehicle's mouldboard
          const latScale = this.id === 'tracked_rover' ? 0.9 : this.id === 'tow_truck' ? 0.88 : this.id === 'snowmobile' ? 0.5 : 1;
          glbWing.scale.set(latScale, 1, 1);
          this.bladeWingsGroup.add(glbWing);
        } else if (this.id === 'snowplow' || this.id === 'tracked_rover') {
        const extra = (upgrades.blade - 1) * 0.36;
        const wingMat = new THREE.MeshStandardMaterial({ map: sharedCautionTex, roughness: 0.35, metalness: 0.65 });
        const baseHalf = this.id === 'snowplow' ? 1.32 : 1.17;
        const wGeo = rbox(extra, 0.74, 0.14, 0.06);
        [-1, 1].forEach((side) => {
          const wing = new THREE.Mesh(wGeo, wingMat);
          wing.position.set(side * (baseHalf + extra / 2), 0.42, 0.3);
          wing.rotation.set(-0.24, side * -0.32, 0);
          wing.castShadow = !this.isSoftwareGl;
          // Ski-shaped deflector tip on the wing end
          const tipMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 1.8 });
          const tip = new THREE.Mesh(rbox(0.12, 0.78, 0.22, 0.05), tipMat);
          tip.position.set(side * (extra / 2 + 0.02), 0, 0.06);
          wing.add(tip);
          this.bladeWingsGroup!.add(wing);
        });
        }
      }
    }

    // --- Engine: GLB intake/intercooler/turbo/scoop assembly (upgrades/engine lv2..lv5), procedural fallback
    this.clearGroup(this.engineGroup);
    if (upgrades.engine > 1) {
      const lv = upgrades.engine;
      const [ex, ey, ez] = this.anchorEngine;
      const glbEngine = cloneNode('upgrades/engine', `engine_lv${lv}`);
      if (glbEngine) {
        this.rebindTree(glbEngine, true);
        glbEngine.position.set(ex, ey, ez);
        this.engineGroup.add(glbEngine);
      } else {
      const scoop = new THREE.Mesh(rbox(0.5 + lv * 0.07, 0.16 + lv * 0.025, 0.62 + lv * 0.06, 0.08), this.accentMat);
      scoop.position.set(ex, ey + 0.06 * lv, ez);
      scoop.castShadow = !this.isSoftwareGl;
      const mouth = new THREE.Mesh(rbox(0.34 + lv * 0.04, 0.08 + lv * 0.01, 0.08, 0.03), this.chromeMat);
      mouth.position.set(ex, ey + 0.07 * lv, ez + (0.34 + lv * 0.03));
      this.engineGroup.add(scoop, mouth);
      // Chrome intake trumpet + glowing filter for higher levels
      if (lv >= 3) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.34, 12), this.chromeMat);
        pipe.position.set(ex + 0.36, ey + 0.16, ez - 0.12);
        const filter = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.13, 0.1, 14),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.3, roughness: 0.4 })
        );
        filter.position.set(ex + 0.36, ey + 0.35, ez - 0.12);
        this.engineGroup.add(pipe, filter);
      }
      if (lv >= 5) {
        const flame = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 12, 10),
          new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.85 })
        );
        flame.position.set(ex, ey + 0.62, ez + 0.05);
        flame.scale.set(1, 1.4, 1);
        this.engineGroup.add(flame);
      }
      }
    }

    // --- Winch: GLB drum/bracket/fairlead/heavy-frame assembly (upgrades/winch lv1..lv5), procedural fallback
    this.clearGroup(this.winchGroup);
    {
      const lv = upgrades.winch;
      const [wx, wy, wz] = this.anchorWinch;
      const glbWinch = cloneNode('upgrades/winch', `winch_lv${lv}`);
      if (glbWinch) {
        this.rebindTree(glbWinch, true);
        glbWinch.position.set(wx, wy, wz);
        this.winchGroup.add(glbWinch);
      } else {
      const plate = new THREE.Mesh(rbox(0.86 + lv * 0.1, 0.3, 0.3, 0.07), this.darkMat);
      plate.position.set(wx, wy, wz);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.1 + lv * 0.02, 0.1 + lv * 0.02, 0.5 + lv * 0.07, 16), lv >= 4 ? this.accentMat : this.chromeMat);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(wx, wy + 0.1, wz + 0.12);
      for (let i = 0; i < 3 + lv; i++) {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.105 + lv * 0.02, 0.022, 6, 16), this.chromeMat);
        wrap.rotation.y = Math.PI / 2;
        wrap.position.x = (i - (2 + lv) / 2) * 0.075;
        drum.add(wrap);
      }
      const fairlead = new THREE.Mesh(rbox(0.74 + lv * 0.07, 0.14, 0.12, 0.05), this.chromeMat);
      fairlead.position.set(wx, wy + 0.1, wz + 0.34);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.07 + lv * 0.012, 0.026, 6, 12, Math.PI * 1.45), this.accentMat);
      hook.position.set(wx, wy + 0.08, wz + 0.46);
      hook.rotation.y = Math.PI / 2;
      this.winchGroup.add(plate, drum, fairlead, hook);
      }
    }

    // --- Anti-slip electronics: GLB sensor mast/radar/comms array (upgrades/sensor lv2..lv5), procedural fallback
    this.clearGroup(this.sensorGroup);
    if (!this.modelRoot) this.sensorLedMat = null;
    if (upgrades.antiSlip >= 2) {
      const lv = upgrades.antiSlip;
      const [sx, sy, sz] = this.anchorSensor;
      const glbSensor = cloneNode('upgrades/sensor', `sensor_lv${lv}`);
      if (glbSensor) {
        this.rebindTree(glbSensor, true);
        glbSensor.position.set(sx, sy, sz);
        this.sensorGroup.add(glbSensor);
      } else {
      const pod = new THREE.Mesh(rbox(0.46 + lv * 0.05, 0.15, 0.24, 0.06), this.darkMat);
      pod.position.set(sx, sy, sz);
      const ledMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 1.8 });
      const led = new THREE.Mesh(rbox(0.3 + lv * 0.04, 0.055, 0.08, 0.025), ledMat);
      led.position.set(sx, sy + 0.02, sz + 0.14);
      this.sensorGroup.add(pod, led);
      this.sensorLedMat = ledMat;
      if (lv >= 4) {
        [-0.3, 0.3].forEach((dx) => {
          const wingPod = new THREE.Mesh(rbox(0.14, 0.1, 0.18, 0.04), this.darkMat);
          wingPod.position.set(sx + dx * 1.6, sy - 0.02, sz);
          const miniLed = new THREE.Mesh(rbox(0.08, 0.04, 0.08, 0.02), ledMat);
          miniLed.position.set(0, 0.02, 0.1);
          wingPod.add(miniLed);
          this.sensorGroup.add(wingPod);
        });
      }
      }
    }

    // --- Tires: snow chains fitted from level 3 (or earlier with the snow-chain kit); alloy rims (GLB rim_up) from level 3
    const hasChains = equipment ? equipment.includes('snow_chains') : this.lastEquipment.includes('snow_chains');
    this.wheels.forEach((w) => {
      if (w.chain) {
        w.chain.visible = upgrades.tires >= 3 || hasChains;
      }
    });
    this.rimUps.forEach((r) => {
      r.visible = upgrades.tires >= 3;
    });

    if (equipment) this.applyEquipment(equipment);
  }

  // ------------------------------------------------------------------ live paint (pattern + decal)
  public applyPaint(paint: PaintOption) {
    this.bodyMat.color.set(paint.bodyColor);
    this.accentMat.color.set(paint.accentColor);
    this.originalBodyColor.set(paint.bodyColor);
    this.clearGroup(this.decalGroup);
    const sm = this.id === 'snowmobile';
    const halfW = sm ? 0.62 : 1.02;
    const length = sm ? 3.1 : this.id === 'tow_truck' ? 4.9 : this.id === 'tracked_rover' ? 4.6 : 4.2;
    const bodyY = sm ? 0.68 : 1.0;
    // v9: decal / pattern anchors come from the GLB `decal_*` empty nodes (fallback = legacy hard-coded layout)
    const doorA: Anchor = this.glbAnchor(this.modelRoot, 'decal_door_r', [halfW, bodyY, -0.2]);
    const roofA: Anchor = this.glbAnchor(this.modelRoot, 'decal_roof', [0, sm ? 1.0 : 2.375, -0.42]);
    const hoodA: Anchor = this.glbAnchor(this.modelRoot, 'decal_hood', [0, sm ? 0.97 : 1.34, length * 0.28]);
    const sideX = Math.abs(doorA[0]);
    const sideY = doorA[1];
    void bodyY;

    const patMat = new THREE.MeshStandardMaterial({ color: paint.patternColor, roughness: 0.42, metalness: 0.3 });
    const pat = paint.pattern || 'clean';
    if (pat === 'stripe') {
      [-1, 1].forEach((side) => {
        const s = new THREE.Mesh(rbox(0.04, 0.2, length * 0.74, 0.015), patMat);
        s.position.set(side * (sideX + 0.015), sideY, doorA[2]);
        this.decalGroup.add(s);
      });
      const hood = new THREE.Mesh(rbox(Math.min(1.5, sideX * 1.5), 0.04, 1.1, 0.015), patMat);
      hood.position.set(hoodA[0], hoodA[1] + 0.02, hoodA[2]);
      this.decalGroup.add(hood);
    } else if (pat === 'split') {
      const front = new THREE.Mesh(rbox(sideX * 2.02, 0.4, length * 0.3, 0.06), patMat);
      front.position.set(0, sideY + 0.06, doorA[2] - length * 0.04);
      this.decalGroup.add(front);
      const roof = new THREE.Mesh(rbox(sideX * 1.6, 0.06, length * 0.3, 0.02), patMat);
      roof.position.set(roofA[0], roofA[1] - 0.02, roofA[2]);
      this.decalGroup.add(roof);
    } else if (pat === 'chevron' || pat === 'checker') {
      const tex = this.makePatternTexture(pat, paint.patternColor);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.3 });
      [-1, 1].forEach((side) => {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(length * 0.62, 0.42), mat);
        strip.position.set(side * (sideX + 0.03), sideY + 0.02, doorA[2]);
        strip.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.decalGroup.add(strip);
      });
      const hood = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1.3, sideX * 1.4), 1.2), mat.clone());
      hood.rotation.x = -Math.PI / 2;
      hood.position.set(hoodA[0], hoodA[1] + 0.02, hoodA[2]);
      this.decalGroup.add(hood);
    }

    // Decal badge on both doors + roof (anchored to GLB decal_door_l/r & decal_roof nodes)
    if (paint.decal && paint.decal !== 'none') {
      const dTex = this.makeDecalTexture(paint.decal, paint.decalColor);
      const dMat = new THREE.MeshBasicMaterial({ map: dTex, transparent: true, depthWrite: false });
      [-1, 1].forEach((side) => {
        const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.78), dMat);
        badge.position.set(side * (sideX + 0.045), sideY + 0.05, doorA[2]);
        badge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        this.decalGroup.add(badge);
      });
      const roofBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), dMat);
      roofBadge.rotation.x = -Math.PI / 2;
      roofBadge.position.set(roofA[0], roofA[1], roofA[2]);
      this.decalGroup.add(roofBadge);
    }
  }

  private makePatternTexture(kind: 'chevron' | 'checker', colorHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = colorHex;
    if (kind === 'checker') {
      for (let i = 0; i < 16; i++) {
        for (let j = 0; j < 4; j++) {
          if ((i + j) % 2 === 0) ctx.fillRect(i * 16, j * 16, 16, 16);
        }
      }
    } else {
      for (let i = -2; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 40, 64);
        ctx.lineTo(i * 40 + 20, 64);
        ctx.lineTo(i * 40 + 44, 0);
        ctx.lineTo(i * 40 + 24, 0);
        ctx.closePath();
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeDecalTexture(kind: string, colorHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = colorHex;
    ctx.strokeStyle = colorHex;
    if (kind === 'cross') {
      ctx.fillRect(44, 18, 40, 92);
      ctx.fillRect(18, 44, 92, 40);
    } else if (kind === 'rescue') {
      ctx.fillRect(44, 10, 40, 86);
      ctx.fillRect(14, 28, 100, 34);
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('RESCUE', 64, 100);
    } else if (kind === 'snow') {
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(64 - Math.cos(a) * 46, 64 - Math.sin(a) * 46);
        ctx.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46);
        ctx.stroke();
      }
    } else if (kind === 'number') {
      ctx.font = 'bold 92px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('04', 64, 70);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // ------------------------------------------------------------------ rescue equipment attachments
  public applyEquipment(equipped: EquipmentId[]) {
    this.lastEquipment = equipped;
    this.clearGroup(this.equipGroup);
    this.extraLightMult = equipped.includes('search_light') ? 1.6 : 1;
    const sm = this.id === 'snowmobile';
    const roofY = sm ? 1.08 : 2.36;
    const roofZ = sm ? -0.2 : -0.35;
    const rearZ = sm ? -1.55 : -2.4;
    const rearY = sm ? 0.75 : 1.1;
    const sideX = sm ? 0.56 : 1.02;
    const [wx, wy, wz] = this.anchorWinch;

    if (equipped.includes('heavy_winch')) {
      const housing = new THREE.Mesh(
        rbox(1.0, 0.38, 0.46, 0.08),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.5 })
      );
      housing.position.set(wx, wy + 0.02, wz - 0.06);
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.72, 16), this.chromeMat);
      roller.rotation.z = Math.PI / 2;
      roller.position.set(wx, wy + 0.2, wz + 0.12);
      const guard = new THREE.Mesh(rbox(0.86, 0.1, 0.2, 0.04), this.darkMat);
      guard.position.set(wx, wy + 0.36, wz + 0.14);
      this.equipGroup.add(housing, roller, guard);
    }

    if (equipped.includes('tow_strap')) {
      const strapMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8, emissive: 0x92400e, emissiveIntensity: 0.25 });
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 8, 18), strapMat);
      coil.position.set(-sideX * 0.62, rearY + 0.1, rearZ);
      coil.rotation.y = 0.25;
      const coil2 = coil.clone();
      coil2.position.x = -sideX * 0.62 - 0.08;
      coil2.rotation.y = 0.4;
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.03, 6, 12, Math.PI * 1.5), this.chromeMat);
      hook.position.set(sideX * 0.62, rearY + 0.05, rearZ);
      this.equipGroup.add(coil, coil2, hook);
    }

    if (equipped.includes('search_light')) {
      const bar = new THREE.Mesh(rbox(sideX * 1.6, 0.14, 0.16, 0.05), this.darkMat);
      bar.position.set(0, roofY + 0.1, roofZ + 0.3);
      const lensMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8d6, emissiveIntensity: 2.6 });
      const lensGeo = rbox(0.2, 0.1, 0.06, 0.03);
      [-0.52, -0.17, 0.17, 0.52].forEach((dx) => {
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(dx * (sm ? 0.75 : 1), 0.02, 0.09);
        bar.add(lens);
      });
      this.equipGroup.add(bar);
    }

    if (equipped.includes('repair_kit')) {
      const box = new THREE.Mesh(
        rbox(0.72, 0.42, 0.5, 0.05),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5, metalness: 0.4 })
      );
      box.position.set(sideX * 0.52, rearY + 0.12, rearZ + 0.06);
      const latch = new THREE.Mesh(rbox(0.3, 0.06, 0.06, 0.02), this.chromeMat);
      latch.position.set(0, 0.2, 0.25);
      box.add(latch);
      const wrench = new THREE.Mesh(rbox(0.06, 0.32, 0.05, 0.02), this.chromeMat);
      wrench.position.set(-0.2, 0.3, 0.12);
      wrench.rotation.z = 0.5;
      box.add(wrench);
      this.equipGroup.add(box);
    }

    if (equipped.includes('medical_kit')) {
      const box = new THREE.Mesh(
        rbox(0.66, 0.4, 0.46, 0.05),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.1 })
      );
      box.position.set(-sideX * 0.52, rearY + 0.12, rearZ + 0.06);
      const crossMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.4 });
      const c1 = new THREE.Mesh(rbox(0.12, 0.26, 0.05, 0.01), crossMat);
      c1.position.set(0, 0, 0.24);
      const c2 = new THREE.Mesh(rbox(0.26, 0.12, 0.05, 0.01), crossMat);
      c2.position.set(0, 0, 0.24);
      box.add(c1, c2);
      this.equipGroup.add(box);
    }
  }

  public setLightingMode(isNight: boolean, hasBeaconPro: boolean) {
    const boost = (hasBeaconPro ? 1.65 : 1.0) * this.extraLightMult;
    if (this.headlightSpot) {
      this.headlightSpot.intensity = (isNight ? 8.5 : 2.6) * boost;
      this.headlightSpot.distance = (isNight ? 48 : 26) * (hasBeaconPro ? 1.4 : 1.0);
    }
    if (this.headlightGlow) {
      this.headlightGlow.intensity = (isNight ? 2.8 : 0.8) * boost;
      this.headlightGlow.distance = isNight ? 18 : 10;
    }
    this.refreshVehicleFx();
  }

  /**
   * v9 P5: high-quality mode gives the headlight spot a real shadow map so the beam carves
   * through trees / vehicles / snowbanks at night. Off on medium / battery / software GL.
   */
  public setHeadlightShadow(on: boolean) {
    if (!this.headlightSpot) return;
    if (on) {
      if (!this.headlightSpot.castShadow) {
        this.headlightSpot.castShadow = true;
        this.headlightSpot.shadow.mapSize.set(512, 512);
        this.headlightSpot.shadow.bias = -0.0012;
        this.headlightSpot.shadow.normalBias = 0.05;
        this.headlightSpot.shadow.camera.near = 1.2;
        this.headlightSpot.shadow.camera.far = 46;
        this.headlightSpot.shadow.focus = 1;
      }
    } else {
      this.headlightSpot.castShadow = false;
    }
  }

  public isHeadlightShadowOn(): boolean {
    return !!this.headlightSpot?.castShadow;
  }

  /** v9 P6: effective headlight beam intensity (lets tests verify the search-light boost end-to-end). */
  public getHeadlightIntensity(): number {
    return this.headlightSpot?.intensity ?? 0;
  }

  /** v9 P6: effective headlight beam reach in metres. */
  public getHeadlightDistance(): number {
    return this.headlightSpot?.distance ?? 0;
  }

  public triggerHitFlash() {
    this.hitFlashTimer = 0.14;
    this.bodyMat.emissive.set(0xffffff);
    this.bodyMat.emissiveIntensity = 0.8;
  }

  // ------------------------------------------------------------------ per-frame animation
  public updateVisuals(m: VehicleMotion) {
    const dt = Math.min(0.05, Math.max(0.001, m.dt));
    this.time += dt;
    // v14 P6 — snow slowly packs onto the body while driving through the storm (thicker cap over distance)
    if (Math.abs(m.speed) > 1.5) {
      const prev = this.snowAccum;
      this.snowAccum = Math.min(1, this.snowAccum + dt * 0.02 * Math.min(1, Math.abs(m.speed) / 8));
      if (this.snowAccum - prev > 0.007) this.refreshVehicleFx();
    }
    // v9 P4 physical inputs (all optional, derived from the real simulation state)
    const wheelSlip = THREE.MathUtils.clamp(m.wheelSlip ?? 0, 0, 1);
    const bogDepth = THREE.MathUtils.clamp(m.bogDepth ?? 0, 0, 1);
    const towTension = THREE.MathUtils.clamp(m.towTension ?? 0, 0, 1);
    const reelSpeed = Math.max(0, m.reelSpeed ?? 0);
    const pulling = m.winchReeling || reelSpeed > 0.05;

    // 1. Steering pivots
    for (const w of this.wheels) {
      if (w.steer && w.roll !== undefined) w.pivot.rotation.y = m.steerAngle;
    }

    // 2. Wheel spin: ground-rolling speed + lateral slip wobble + real longitudinal traction loss (P4)
    const slipDir = Math.sign(m.throttle || m.speed || 1);
    for (const w of this.wheels) {
      if (w.radius <= 0.05) continue;
      let angVel = m.speed / w.radius;
      if (w.steer && m.slip > 0.18 && m.throttle > 0.15) angVel += m.slip * 9 * Math.sign(m.throttle);
      // spinning tyres overspeed the ground: faster spin the slower the vehicle actually moves
      if (wheelSlip > 0.04) angVel += slipDir * wheelSlip * (12 - 5 * Math.min(1, Math.abs(m.speed) / 9));
      w.spin += angVel * dt;
      w.roll.rotation.x = w.spin;
    }
    for (const r of this.trackRollers) {
      const slipExtra = wheelSlip > 0.04 ? slipDir * wheelSlip * 7 : 0;
      r.spin += (m.speed / r.radius + slipExtra) * dt;
      r.mesh.rotation.x = r.spin;
    }
    // Winch drum: rotation speed is the REAL drum line speed / drum radius (P4) — no made-up spin
    if (this.winchDrum) {
      const drumR = 0.2;
      const drumSpeed = pulling || reelSpeed > 0.05 ? (reelSpeed > 0.05 ? reelSpeed : 6.5 * drumR) / drumR : Math.abs(m.speed) * 0.25;
      if (this.winchDrumBaseX === null) this.winchDrumBaseX = this.winchDrum.position.x;
      this.winchDrum.rotation.x += drumSpeed * dt;
      this.winchDrum.position.x = this.winchDrumBaseX + Math.sin(this.time * 48) * 0.008 * towTension;
    }

    // 3. Suspension: damped springs driven by real vehicle dynamics
    const spring = (cur: number, vel: number, target: number, k: number, c: number): [number, number] => {
      const acc = (target - cur) * k - vel * c;
      const nv = vel + acc * dt;
      return [cur + nv * dt, nv];
    };
    const speedRatio = Math.min(1, Math.abs(m.speed) / 14);
    const payload = Math.min(0.085, m.passengers * 0.012 + (m.hasCargo ? 0.03 : 0));
    // Pitch: brake dive / acceleration squat − rear squat under winch line load (P4)
    // v10: when the simulation provides the real chassis attitude, the renderer uses it verbatim
    // (terrain lean + suspension roll/pitch + rollover all come from one physics state — no cosmetic clamp).
    const simAttitude = typeof m.bodyRoll === 'number' && typeof m.bodyPitch === 'number';
    if (simAttitude) {
      this.pitch = m.bodyPitch as number; this.pitchVel = 0;
      this.roll = m.bodyRoll as number; this.rollVel = 0;
    } else {
      const pitchTarget = THREE.MathUtils.clamp(-m.longAccel * 0.0085, -0.055, 0.085) - towTension * (pulling ? 0.06 : 0.032);
      [this.pitch, this.pitchVel] = spring(this.pitch, this.pitchVel, pitchTarget, 110, 13);
      // Roll: centrifugal lean in turns + slight slip wobble
      const rollTarget = THREE.MathUtils.clamp(m.speed * m.yawRate * 0.02 + m.steerAngle * m.speed * 0.006, -0.085, 0.085) + m.slip * 0.035 * Math.sin(this.time * 9);
      [this.roll, this.rollVel] = spring(this.roll, this.rollVel, rollTarget, 95, 12);
    }
    // Heave: engine idle tremor + snow rumble + payload sag + bog sink + tow squat + frame shudder (P4)
    const rumble = Math.sin(this.time * 17) * 0.009 * speedRatio + Math.sin(this.time * 29) * 0.004 * speedRatio;
    const idle = Math.sin(this.time * 48) * (0.0025 + Math.abs(m.throttle) * 0.0055);
    const shudder = Math.sin(this.time * 54) * 0.006 * towTension;
    const heaveTarget = rumble + idle - m.plowLoad * 0.018 - payload - bogDepth * 0.05 - towTension * 0.014 + shudder;
    [this.heave, this.heaveVel] = spring(this.heave, this.heaveVel, heaveTarget, 160, 15);

    // 3b. Per-wheel suspension travel: each wheel compresses with body dive/lean, payload and road buzz (P4)
    let halfTrack = 0.9;
    let halfBase = 1.2;
    for (const w of this.wheels) {
      halfTrack = Math.max(halfTrack, Math.abs(w.baseX));
      halfBase = Math.max(halfBase, Math.abs(w.baseZ));
    }
    const driveInput = Math.abs(m.throttle);
    for (const w of this.wheels) {
      const zf = THREE.MathUtils.clamp(w.baseZ / halfBase, -1, 1); // +1 = front axle
      const xf = THREE.MathUtils.clamp(w.baseX / halfTrack, -1, 1); // +1 = right side
      const road = (Math.sin(this.time * 15 + w.phase) * 0.014 + Math.sin(this.time * 27 + w.phase * 1.7) * 0.007) * speedRatio;
      const hop = wheelSlip * (0.5 + 0.5 * Math.sin(this.time * 33 + w.phase * 2.3)) * 0.045; // wheel hop while spinning
      const bogPump = bogDepth * driveInput * Math.sin(this.time * 8.2) * 0.022; // struggling pump in deep snow
      if (simAttitude && Array.isArray(m.wheelTravel) && m.wheelTravel.length === 4 && Math.abs(w.baseZ) > 0.05) {
        // v10: per-wheel travel from the simulation's 4-corner ground sampling (wheel index: FL, FR, RL, RR)
        const wi = (w.baseZ > 0 ? 0 : 2) + (w.baseX > 0 ? 1 : 0);
        const off = m.wheelTravel[wi] + hop * 0.6 + bogPump * 0.6;
        w.travel = THREE.MathUtils.damp(w.travel, off, 20, dt);
        w.travelVel = 0;
      } else if (simAttitude) {
        w.travel = THREE.MathUtils.damp(w.travel, hop * 0.5 + bogPump * 0.5, 16, dt);
        w.travelVel = 0;
      } else {
        const target = this.pitch * 1.35 * zf - this.roll * 1.1 * xf + (payload + bogDepth * 0.15) + road + hop + bogPump;
        [w.travel, w.travelVel] = spring(w.travel, w.travelVel, target, 150, 14);
      }
      w.pivot.position.y = w.baseY + w.travel;
    }

    // 3c. Deep-snow bog: whole body sinks into the drift and the chassis rocks while fighting for grip (P4)
    const struggle = bogDepth * (0.35 + 0.65 * Math.min(1, driveInput + Math.abs(m.speed) * 0.1));
    const rockPitch = Math.sin(this.time * 6.4) * 0.03 * struggle;
    const rockRoll = Math.sin(this.time * 9.1 + 0.8) * 0.038 * struggle;
    const bogBounce = Math.abs(Math.sin(this.time * 8.5)) * 0.022 * struggle;
    this.bodyGroup.position.y = -bogDepth * 0.17;

    // v10: when rolled over the simulation drives the roll to ±1.25 rad, so no bog-rocking is layered on top
    const rockScale = m.rollover ? 0 : 1;
    this.shell.rotation.x = this.pitch + (rockPitch + (this.bladeGroup ? Math.sin(this.time * 26) * 0.006 * m.plowLoad : 0)) * rockScale;
    this.shell.rotation.z = this.roll + rockRoll * rockScale;
    this.shell.position.y = this.heave + bogBounce;

    // 4. Beacon rotation & pulse
    if (this.beaconRotator && this.beaconLight) {
      this.beaconRotator.rotation.y += dt * 10.5;
      this.beaconLight.intensity = 1.4 + Math.sin(this.beaconRotator.rotation.y * 2) * 0.9;
    }

    // 5. Anti-slip sensor LED blinks faster at higher speeds
    if (this.sensorLedMat) {
      this.sensorLedMat.emissiveIntensity = 1.2 + Math.max(0, Math.sin(this.time * (4 + speedRatio * 12))) * 1.6;
    }

    // 6. Brake lights
    const tailTarget = m.braking || m.throttle < -0.15 ? 3.4 : 1.4;
    for (const tm of this.tailMats) {
      tm.emissiveIntensity = THREE.MathUtils.damp(tm.emissiveIntensity, tailTarget, 18, dt);
    }

    // 7. Plow blade load: shake under load, snow mound swells & jitters
    if (this.bladeGroup) {
      const load = m.plowLoad;
      this.bladeGroup.position.x = this.bladeBase.x + Math.sin(this.time * 43) * 0.016 * load;
      this.bladeGroup.position.y = this.bladeBase.y + Math.sin(this.time * 37) * 0.022 * load;
      this.bladeGroup.rotation.x = Math.sin(this.time * 31) * 0.012 * load;
      this.bladeGroup.rotation.y = Math.sin(this.time * 23) * 0.008 * load;
    }
    if (this.plowSnowMound) {
      if (m.plowLoad > 0.05) {
        this.plowSnowMound.visible = true;
        const swell = 1 + Math.sin(this.time * 19) * 0.05;
        const sc = 0.25 + m.plowLoad * 0.85;
        this.plowSnowMound.scale.set((1.1 + m.plowLoad * 0.7) * swell, 0.28 + m.plowLoad * 0.55, sc * 0.72 * swell);
        this.plowSnowMound.rotation.y = this.time * 0.6;
      } else {
        this.plowSnowMound.visible = false;
      }
    }

    // 8. Cargo & passenger indicators gently bob with the suspension
    this.cargoCrateMesh.visible = m.hasCargo;
    this.passengerIndicatorGroup.children.forEach((child, idx) => {
      child.visible = idx < m.passengers;
      const bob = 1 + Math.sin(this.time * 11 + idx * 1.3) * 0.07 * speedRatio;
      child.scale.setScalar(bob);
    });

    // 9. Collision hit flash decay
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.bodyMat.emissive.set(0x000000);
        this.bodyMat.emissiveIntensity = 0;
      }
    }
  }

  public dispose() {
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        // geometry/materials of cached GLB prototypes are shared across rigs → never dispose them here
        if (!o.userData.sharedGeo) {
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((mt) => mt?.dispose());
        }
      }
    });
  }
}

/**
 * Composite 3D stranded vehicle model with blinking hazard lamps
 */
export function createStrandedVehicleMesh(
  kind: 'sedan' | 'suv' | 'van' | 'truck',
  colorHex: string
): { group: THREE.Group; hazardLights: THREE.Mesh[]; body: THREE.Group; wheels: THREE.Group[]; snowBanks: THREE.Mesh[] } {
  const g = new THREE.Group();
  // v9 P4: the shell (chassis/cab/hazard lamps) sits in its own group so the suspension can pitch/roll
  // and sink in the drift while the wheels stay on the ground and spin with the real towed velocity.
  const body = new THREE.Group();
  g.add(body);
  // v13 art: deepen/saturate the body hue so stranded vehicles keep a readable silhouette inside grey blizzard fog
  const bodyCol = new THREE.Color(colorHex);
  bodyCol.offsetHSL(0, 0.14, -0.05);
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyCol, roughness: 0.34, metalness: 0.34 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x17324f, roughness: 0.1, metalness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.85 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.92 });
  const hazMat = new THREE.MeshStandardMaterial({ color: 0xffb020, emissive: 0xff8800, emissiveIntensity: 2.0 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff1c2, emissive: 0xffe08a, emissiveIntensity: 0.9, roughness: 0.25 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.8, roughness: 0.3 });

  // v14 P4d: 待援车辆改用 Blender env_wreck_<kind> GLB（车漆按 jacketColor 重绑），保留 4 角 + 车顶爆闪警示灯引用
  if (hasEnvAssets()) {
    const parts = getEnvParts(`env_wreck_${kind}`);
    if (parts && parts.length) {
      const wrap = new THREE.Group();
      wrap.scale.setScalar(kind === 'truck' ? 1.0 : 0.92);
      const rebind: Record<string, THREE.Material> = {
        mat_wreck_paint: bodyMat, mat_rubber: darkMat, mat_glass_cold: glassMat, mat_chrome: rimMat,
        mat_roof_snow: snowMat, mat_snow_ground: snowMat, mat_light_amber: hazMat, mat_light_red: tailMat,
      };
      for (const p of parts) {
        const mesh = new THREE.Mesh(p.geometry, rebind[p.materialName] ?? bodyMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        wrap.add(mesh);
      }
      body.add(wrap);
      const L = kind === 'truck' ? 6.8 : kind === 'van' ? 5.5 : kind === 'suv' ? 5.1 : 4.6;
      const hazardLights: THREE.Mesh[] = [];
      const hGeo = rbox(0.24, 0.15, 0.1, 0.04);
      const hz = L / 2 - 0.06;
      [[-0.66, 0.95, hz], [0.66, 0.95, hz], [-0.66, 0.95, -hz], [0.66, 0.95, -hz]].forEach(([x, y, z]) => {
        const hl = new THREE.Mesh(hGeo, hazMat.clone());
        hl.position.set(x, y, z);
        body.add(hl);
        hazardLights.push(hl);
      });
      const roofY = kind === 'truck' ? 2.9 : kind === 'van' ? 2.56 : kind === 'suv' ? 2.28 : 2.04;
      const strobeZ = kind === 'truck' ? 1.0 : -0.2;
      const strobeBar = new THREE.Mesh(rbox(0.78, 0.1, 0.22, 0.04), darkMat);
      strobeBar.position.set(0, roofY + 0.07, strobeZ);
      body.add(strobeBar);
      const podGeo = rbox(0.16, 0.11, 0.16, 0.04);
      for (const sx of [-0.22, 0.22]) {
        const pod = new THREE.Mesh(podGeo, hazMat.clone());
        pod.position.set(sx, roofY + 0.16, strobeZ);
        body.add(pod);
        hazardLights.push(pod);
      }
      return { group: g, hazardLights, body, wheels: [], snowBanks: [] };
    }
  }

  const scale = kind === 'truck' ? 1.3 : kind === 'van' ? 1.15 : kind === 'suv' ? 1.08 : 0.96;
  const chassisH = kind === 'truck' ? 0.95 : kind === 'van' ? 1.1 : kind === 'suv' ? 0.78 : 0.6;
  const length = kind === 'truck' ? 4.4 : kind === 'van' ? 4.1 : 3.6;
  const wx = 0.9 * scale;
  const wz = length * 0.32;
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    body.add(m);
    return m;
  };

  // Rounded lower body
  const base = new THREE.Mesh(rbox(1.78 * scale, chassisH, length, 0.22, 3), bodyMat);
  base.position.y = 0.42 + chassisH / 2;
  base.castShadow = true;
  base.receiveShadow = true;
  body.add(base);

  // --- v13 detail kit: bumpers, sills, wheel arches, door seams, mirrors, lamps, plates ---
  const bumperGeo = rbox(1.86 * scale, 0.24, 0.28, 0.09);
  part(bumperGeo, darkMat, 0, 0.42 + chassisH * 0.32, length / 2 + 0.05);
  part(bumperGeo, darkMat, 0, 0.42 + chassisH * 0.32, -length / 2 - 0.05);
  const sillGeo = rbox(0.14, 0.2, length * 0.6, 0.06);
  part(sillGeo, darkMat, wx, 0.48, 0);
  part(sillGeo, darkMat, -wx, 0.48, 0);
  const archGeo = rbox(0.16, 0.2, 1.02 * scale, 0.08);
  for (const sx of [-wx, wx]) for (const sz of [wz, -wz]) part(archGeo, darkMat, sx, 0.42 + chassisH - 0.06, sz);
  const seamGeo = rbox(0.03, chassisH * 0.66, 0.05, 0.01);
  for (const sx of [-0.895 * scale, 0.895 * scale]) for (const sz of [-0.05, 0.55]) part(seamGeo, darkMat, sx, 0.42 + chassisH * 0.56, sz);
  const mirrorGeo = rbox(0.16, 0.11, 0.13, 0.04);
  part(mirrorGeo, darkMat, 0.9 * scale + 0.06, 0.42 + chassisH + 0.26, length * 0.2);
  part(mirrorGeo, darkMat, -0.9 * scale - 0.06, 0.42 + chassisH + 0.26, length * 0.2);
  const headGeo = rbox(0.32, 0.16, 0.07, 0.04);
  part(headGeo, headMat, 0.52 * scale, 0.42 + chassisH * 0.62, length / 2 + 0.06);
  part(headGeo, headMat, -0.52 * scale, 0.42 + chassisH * 0.62, length / 2 + 0.06);
  const tailGeo = rbox(0.28, 0.14, 0.07, 0.04);
  part(tailGeo, tailMat, 0.56 * scale, 0.42 + chassisH * 0.62, -length / 2 - 0.06);
  part(tailGeo, tailMat, -0.56 * scale, 0.42 + chassisH * 0.62, -length / 2 - 0.06);
  const plateGeo = rbox(0.52, 0.14, 0.04, 0.03);
  part(plateGeo, snowMat, 0, 0.52, length / 2 + 0.15);
  part(plateGeo, snowMat, 0, 0.52, -length / 2 - 0.15);
  // snow dusting on the hood / front deck
  part(rbox(1.46 * scale, 0.1, 0.55, 0.05), snowMat, 0, 0.42 + chassisH + 0.02, length * 0.36);
  // whip antenna
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.8, 5), darkMat);
  antenna.position.set(0.58 * scale, 0.42 + chassisH + 0.6, length * 0.22);
  body.add(antenna);

  let roofY = 0.42 + chassisH + 0.68;
  if (kind === 'truck') {
    const cab = new THREE.Mesh(rbox(1.74 * scale, 0.95, 1.5, 0.22, 3), bodyMat);
    cab.position.set(0, 1.55, 1.3);
    cab.castShadow = true;
    const ws = new THREE.Mesh(rbox(1.5 * scale, 0.5, 0.08, 0.04), glassMat);
    ws.position.set(0, 1.7, 2.02);
    ws.rotation.x = -0.14;
    const cargoBox = new THREE.Mesh(
      rbox(1.88 * scale, 1.6, 2.75, 0.16, 3),
      new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.55, metalness: 0.1 })
    );
    cargoBox.position.set(0, 1.8, -0.8);
    cargoBox.castShadow = true;
    const boxSnow = new THREE.Mesh(rbox(1.84 * scale, 0.16, 2.7, 0.08), snowMat);
    boxSnow.position.set(0, 2.68, -0.8);
    const cargoRibGeo = rbox(1.9 * scale, 0.07, 0.09, 0.02);
    const ribA = part(cargoRibGeo, darkMat, 0, 1.75, -0.1);
    const ribB = part(cargoRibGeo, darkMat, 0, 1.75, -1.5);
    ribA.castShadow = ribB.castShadow = false;
    body.add(cab, ws, cargoBox, boxSnow);
    roofY = 2.06;
  } else {
    const cabinLen = length * 0.56;
    const top = new THREE.Mesh(rbox(1.56 * scale, 0.66, cabinLen, 0.24, 3), bodyMat);
    top.position.set(0, 0.42 + chassisH + 0.26, -0.15);
    top.castShadow = true;
    const ws = new THREE.Mesh(rbox(1.42 * scale, 0.5, 0.08, 0.04), glassMat);
    ws.position.set(0, 0.42 + chassisH + 0.24, length * 0.28 - 0.12);
    ws.rotation.x = -0.42;
    const rearWin = new THREE.Mesh(rbox(1.3 * scale, 0.42, 0.08, 0.04), glassMat);
    rearWin.position.set(0, 0.42 + chassisH + 0.24, -0.15 - cabinLen / 2 - 0.02);
    rearWin.rotation.x = 0.4;
    // side windows (dark glass panels) so the cabin reads as a real car rather than a solid block
    const sideWin = rbox(0.05, 0.4, cabinLen * 0.72, 0.03);
    part(sideWin, glassMat, 0.79 * scale, 0.42 + chassisH + 0.26, -0.15);
    part(sideWin, glassMat, -0.79 * scale, 0.42 + chassisH + 0.26, -0.15);
    const roofSnow = new THREE.Mesh(rbox(1.36 * scale, 0.12, cabinLen * 0.86, 0.06), snowMat);
    roofSnow.position.set(0, 0.42 + chassisH + 0.62, -0.15);
    body.add(top, ws, rearWin, roofSnow);
    if (kind === 'suv' || kind === 'van') {
      const railGeo = rbox(0.06, 0.06, cabinLen * 0.8, 0.02);
      part(railGeo, darkMat, 0.56 * scale, 0.42 + chassisH + 0.72, -0.15);
      part(railGeo, darkMat, -0.56 * scale, 0.42 + chassisH + 0.72, -0.15);
    }
  }

  // Wheels with rims — each wheel sits in a pivot group so it spins around the axle (P4)
  const wheels: THREE.Group[] = [];
  const wGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.34, 18);
  const rGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.36, 12);
  [
    [-wx, 0.4, wz],
    [wx, 0.4, wz],
    [-wx, 0.4, -wz],
    [wx, 0.4, -wz],
  ].forEach(([x, y, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const w = new THREE.Mesh(wGeo, darkMat);
    w.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(rGeo, rimMat);
    rim.position.x = x > 0 ? 0.02 : -0.02;
    w.add(rim);
    pivot.add(w);
    g.add(pivot);
    wheels.push(pivot);
  });

  // Hazard blinkers (4 corners) — v13: plus a roof strobe bar that sits higher and reads through fog
  const hazardLights: THREE.Mesh[] = [];
  const hGeo = rbox(0.24, 0.15, 0.1, 0.04);
  [
    [-0.62 * scale, 0.9, length / 2 + 0.02],
    [0.62 * scale, 0.9, length / 2 + 0.02],
    [-0.62 * scale, 0.9, -length / 2 - 0.02],
    [0.62 * scale, 0.9, -length / 2 - 0.02],
  ].forEach(([x, y, z]) => {
    const hl = new THREE.Mesh(hGeo, hazMat.clone());
    hl.position.set(x, y, z);
    body.add(hl);
    hazardLights.push(hl);
  });
  // roof strobe bar: dark housing + two amber pods pulsing with the hazard circuit
  const strobeZ = kind === 'truck' ? 1.3 : -0.15;
  const strobeBar = part(rbox(0.78, 0.1, 0.22, 0.04), darkMat, 0, roofY + 0.07, strobeZ);
  strobeBar.castShadow = false;
  const podGeo = rbox(0.16, 0.11, 0.16, 0.04);
  for (const sx of [-0.22, 0.22]) {
    const pod = new THREE.Mesh(podGeo, hazMat.clone());
    pod.position.set(sx, roofY + 0.16, strobeZ);
    body.add(pod);
    hazardLights.push(pod);
  }

  // Lumpy snowbank packed around the wheels
  const lumpGeo = new THREE.IcosahedronGeometry(1, 2);
  const snowBanks: THREE.Mesh[] = [];
  [
    [0, 0.16, 0.12, 1.7 * scale, 0.44, length * 0.62],
    [-0.7 * scale, 0.22, length * 0.3, 1.0 * scale, 0.4, 1.1 * scale],
    [0.75 * scale, 0.2, -length * 0.28, 1.05 * scale, 0.38, 1.15 * scale],
  ].forEach(([bx, by, bz, sx, sy, sz], i) => {
    const bank = new THREE.Mesh(lumpGeo, snowMat);
    bank.scale.set(sx, sy, sz);
    bank.position.set(bx, by, bz);
    bank.rotation.y = i * 1.9;
    bank.userData.baseScale = [sx, sy, sz];
    g.add(bank);
    snowBanks.push(bank);
  });

  return { group: g, hazardLights, body, wheels, snowBanks };
}

/**
 * Cute 3D hiker/villager model waving for rescue with flare light
 */
export function createStrandedPersonMesh(jacketColor: string): {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
} {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfde2c4, roughness: 0.6 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.75 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1a, roughness: 0.85 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.8 });

  // Legs + snow boots
  const legGeo = new THREE.CapsuleGeometry(0.105, 0.5, 4, 10);
  [-0.14, 0.14].forEach((lx) => {
    const leg = new THREE.Mesh(legGeo, pantsMat);
    leg.position.set(lx, 0.36, 0);
    const boot = new THREE.Mesh(rbox(0.2, 0.16, 0.32, 0.06), bootMat);
    boot.position.set(lx, 0.09, 0.05);
    g.add(leg, boot);
  });

  // Padded winter parka torso + scarf
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.52, 6, 12), coatMat);
  torso.position.y = 1.05;
  torso.castShadow = true;
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.075, 8, 16), scarfMat);
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 1.44;
  const pack = new THREE.Mesh(rbox(0.36, 0.46, 0.2, 0.08), pantsMat);
  pack.position.set(0, 1.1, -0.3);
  g.add(torso, scarf, pack);

  // Head, beanie with pom-pom, rosy cheeks
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), skinMat);
  head.position.y = 1.72;
  const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hatMat);
  beanie.position.y = 1.77;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
  pom.position.y = 2.03;
  [-0.1, 0.1].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), new THREE.MeshStandardMaterial({ color: 0x111827 }));
    eye.position.set(ex, 1.75, 0.215);
    g.add(eye);
  });
  g.add(head, beanie, pom);

  // Arms (animated waving) with mittens
  const armGeo = new THREE.CylinderGeometry(0.08, 0.075, 0.62, 10);
  armGeo.translate(0, 0.25, 0);
  const mittenMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.8 });
  const leftArm = new THREE.Mesh(armGeo, coatMat);
  leftArm.position.set(-0.32, 1.32, 0);
  const rightArm = new THREE.Mesh(armGeo, coatMat);
  rightArm.position.set(0.32, 1.32, 0);
  [-1, 1].forEach((side) => {
    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), mittenMat);
    mitten.position.y = 0.6;
    (side < 0 ? leftArm : rightArm).add(mitten);
  });
  g.add(leftArm, rightArm);

  // Rescue flare stick on the snow beside them
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 }));
  stick.position.set(0.7, 0.2, 0.3);
  stick.rotation.z = 0.3;
  const flareGlow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff6a00 }));
  flareGlow.position.set(0.76, 0.42, 0.3);
  g.add(stick, flareGlow);

  return { group: g, leftArm, rightArm };
}
/**
 * 3D rescue mechanic (the player character on foot): hi-vis parka, helmet, backpack.
 * Limbs are hip/shoulder-pivoted groups driven procedurally when walking.
 */
export function createRescueCharacterMesh(): {
  group: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
} {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.35, roughness: 0.5 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1a, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfde2c4, roughness: 0.6 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });

  // Torso: parka with hi-vis reflective bands + rescue backpack
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.5, 6, 12), coatMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  const bandLo = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.295, 0.08, 16), stripeMat);
  bandLo.position.y = 0.98;
  const bandHi = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.07, 16), stripeMat);
  bandHi.position.y = 1.26;
  const pack = new THREE.Mesh(rbox(0.42, 0.5, 0.24, 0.09), darkMat);
  pack.position.set(0, 1.16, -0.34);
  const packRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 10), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 }));
  packRoll.rotation.z = Math.PI / 2;
  packRoll.position.set(0, 1.46, -0.34);
  g.add(torso, bandLo, bandHi, pack, packRoll);

  // Head with rescue helmet + head lamp
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.235, 16, 12), skinMat);
  head.position.y = 1.78;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.265, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), helmetMat);
  helmet.position.y = 1.82;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.31, 0.045, 18), helmetMat);
  brim.position.set(0, 1.86, 0.06);
  brim.rotation.x = 0.12;
  const lamp = new THREE.Mesh(rbox(0.1, 0.08, 0.06, 0.02), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2b0, emissiveIntensity: 2.4 }));
  lamp.position.set(0, 1.92, 0.27);
  [-0.09, 0.09].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), darkMat);
    eye.position.set(ex, 1.79, 0.215);
    g.add(eye);
  });
  g.add(head, helmet, brim, lamp);

  // Hip-pivoted legs with snow boots
  const makeLeg = (side: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.145, 0.86, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.52, 4, 10), pantsMat);
    leg.position.y = -0.36;
    const boot = new THREE.Mesh(rbox(0.21, 0.17, 0.34, 0.06), bootMat);
    boot.position.set(0, -0.74, 0.06);
    pivot.add(leg, boot);
    g.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  // Shoulder-pivoted arms with reflective cuffs and gloves
  const makeArm = (side: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 1.42, 0);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.08, 0.6, 10), coatMat);
    arm.position.y = -0.28;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.07, 10), stripeMat);
    cuff.position.y = -0.5;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), darkMat);
    glove.position.y = -0.62;
    pivot.add(arm, cuff, glove);
    g.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  leftArm.rotation.z = -0.12;
  rightArm.rotation.z = 0.12;
  rightArm.rotation.x = -0.15;

  return { group: g, leftLeg, rightLeg, leftArm, rightArm };
}

/**
 * Standalone 3D equipment model for the garage / loadout pedestal.
 * `installed` adds an emissive status ring and brighter accent lighting so
 * installed vs. stored state is obvious at a glance.
 */
const EQUIP_MODEL_KEYS: Partial<Record<EquipmentId, string>> = {
  heavy_winch: 'equipment/heavy_winch',
  snow_chains: 'equipment/snow_chains',
  tow_strap: 'equipment/tow_strap',
  search_light: 'equipment/search_light',
  repair_kit: 'equipment/repair_kit',
  medical_kit: 'equipment/medical_kit',
};

export function createEquipmentPropMesh(id: EquipmentId, installed: boolean): THREE.Group {
  const g = new THREE.Group();
  // v9 P3: use the modelled Blender GLB when the library has it preloaded; status halo/ring still added below.
  const eqKey = EQUIP_MODEL_KEYS[id];
  if (eqKey && hasModel(eqKey)) {
    const glb = cloneModel(eqKey);
    if (glb) {
      glb.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; }
      });
      g.add(glb);
      // keep the roof light bar glow that the procedural branch used to add
      if (id === 'search_light') {
        const glow = new THREE.PointLight(0xfff3c4, installed ? 1.6 : 0.4, 4);
        glow.position.set(0, 0.45, 0.5);
        g.add(glow);
      }
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.6, 28),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.05;
      g.add(halo);
      return g;
    }
  }
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.7 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.92 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42, metalness: 0.35 });
  const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.4 });
  const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.2 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.1 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.9, metalness: 0.05 });

  if (id === 'heavy_winch') {
    const frame = new THREE.Mesh(rbox(1.25, 0.5, 0.62, 0.08), orange);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.78, 20), chrome);
    drum.rotation.z = Math.PI / 2;
    drum.position.y = 0.12;
    for (let i = 0; i < 5; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 6, 18), dark);
      wrap.rotation.y = Math.PI / 2;
      wrap.position.set((i - 2) * 0.13, 0.12, 0);
      frame.add(wrap);
    }
    const fairlead = new THREE.Mesh(rbox(0.9, 0.14, 0.14, 0.05), chrome);
    fairlead.position.set(0, 0.1, 0.4);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 6, 14, Math.PI * 1.5), yellow);
    hook.position.set(0.2, 0.1, 0.55);
    g.add(frame, drum, fairlead, hook);
  } else if (id === 'snow_chains') {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.19, 14, 26), rubber);
    tire.rotation.y = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.32, 18), chrome);
    rim.rotation.z = Math.PI / 2;
    tire.add(rim);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const link = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.1), chrome);
      link.position.set(0, Math.sin(a) * 0.57, Math.cos(a) * 0.57);
      link.rotation.x = -a;
      tire.add(link);
      if (i % 2 === 0) {
        const sideLink = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.028, 5, 20), yellow);
        sideLink.rotation.y = Math.PI / 2;
        sideLink.position.x = i % 4 === 0 ? 0.17 : -0.17;
        tire.add(sideLink);
      }
    }
    g.add(tire);
  } else if (id === 'tow_strap') {
    const strap = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.82, emissive: 0x92400e, emissiveIntensity: 0.2 });
    for (let i = 0; i < 4; i++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.4 - i * 0.03, 0.075, 8, 22), strap);
      coil.position.set(0, 0.1 + i * 0.09, 0);
      coil.rotation.x = Math.PI / 2 + i * 0.04;
      g.add(coil);
    }
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 7, 16, Math.PI * 1.5), chrome);
    hook.position.set(0.55, 0.08, 0.15);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.04, 7, 16), yellow);
    ring.position.set(-0.58, 0.08, 0.1);
    g.add(hook, ring);
  } else if (id === 'search_light') {
    const bar = new THREE.Mesh(rbox(1.45, 0.2, 0.24, 0.07), dark);
    bar.position.y = 0.3;
    const lensMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d0, emissiveIntensity: 2.8 });
    [-0.48, -0.16, 0.16, 0.48].forEach((dx) => {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.08, 16), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(dx, 0.3, 0.14);
      g.add(lens);
    });
    [-0.5, 0.5].forEach((dx) => {
      const leg = new THREE.Mesh(rbox(0.1, 0.34, 0.2, 0.03), dark);
      leg.position.set(dx, 0.12, 0);
      g.add(leg);
    });
    g.add(bar);
    const glow = new THREE.PointLight(0xfff3c4, installed ? 1.6 : 0.4, 4);
    glow.position.set(0, 0.45, 0.5);
    g.add(glow);
  } else if (id === 'repair_kit') {
    const box = new THREE.Mesh(rbox(1.05, 0.55, 0.6, 0.07), red);
    box.position.y = 0.3;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 16, Math.PI), dark);
    handle.position.set(0, 0.58, 0);
    const latch = new THREE.Mesh(rbox(0.34, 0.09, 0.08, 0.03), chrome);
    latch.position.set(0, 0.4, 0.31);
    const wrench = new THREE.Mesh(rbox(0.08, 0.5, 0.06, 0.02), chrome);
    wrench.position.set(-0.52, 0.42, 0.1);
    wrench.rotation.z = 0.18;
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 8), new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.7 }));
    screw.position.set(0.5, 0.42, 0.08);
    screw.rotation.z = -0.2;
    g.add(box, handle, latch, wrench, screw);
  } else if (id === 'medical_kit') {
    const box = new THREE.Mesh(rbox(0.95, 0.62, 0.52, 0.08), white);
    box.position.y = 0.33;
    const c1 = new THREE.Mesh(rbox(0.16, 0.38, 0.06, 0.02), red);
    c1.position.set(0, 0.33, 0.27);
    const c2 = new THREE.Mesh(rbox(0.38, 0.16, 0.06, 0.02), red);
    c2.position.set(0, 0.33, 0.27);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 8, 16, Math.PI), dark);
    handle.position.set(0, 0.65, 0);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: installed ? 2.2 : 0.4 }));
    beacon.position.set(0.36, 0.68, 0);
    g.add(box, c1, c2, handle, beacon);
  }

  // Status base ring: teal glow when installed, dim slate when stored
  const ringMat = new THREE.MeshBasicMaterial({
    color: installed ? 0x2dd4bf : 0x64748b,
    transparent: true,
    opacity: installed ? 0.9 : 0.35,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.86, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.02;
  g.add(ring);
  if (installed) {
    const halo = new THREE.PointLight(0x2dd4bf, 0.8, 4);
    halo.position.set(0, 0.6, 0);
    g.add(halo);
  }
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.castShadow = true;
  });
  return g;
}