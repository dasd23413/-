import * as THREE from 'three';
import {
  ClearZoneSpec,
  LevelDefinition,
  MoundSpawnSpec,
  SurfaceType,
} from './types';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStrandedPersonMesh, createStrandedVehicleMesh } from './VehicleModels';
import { RescueAnimator, pickStrandedClip } from './RescueAnimator';
import { cloneSkinned, getModelAnimations, hasModel } from './ModelLibrary';
import { ResolvedChapterEnv, getChapterEnvProfile, resolveChapterEnv } from './chapterEnv';
import { LevelLayout, TerrainSkeleton, getLevelLayout, getSkeleton, sampleRoute } from './layouts';
import { terrainHeightAt } from './terrainField';
import { getRidgeScene, getTerrainGeometry, isCachedTerrainGeometry } from './TerrainLibrary';
import { getSnowChapterMaps } from './SnowMaterialLibrary';
import { getEnvLodParts, getEnvParts, hasEnvAssets } from './AssetLibrary';

const rbox = (w: number, h: number, d: number, r = 0.12, seg = 2) =>
  new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) * 0.45));

/** Organic lumpy snow geometry (displaced icosahedron) used for mounds & snow drifts */
function createSnowLumpGeometry(seed = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n =
      1 +
      0.17 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 1.7) +
      0.09 * Math.sin(y * 4.3 + seed * 0.6);
    p.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * v13 art — formal winter roadside snow pole: banded reflective stake
 * (dark steel base → orange / reflective-white bands) used for route stakes and clear-zone guides.
 * Vertex-coloured so one material + one instanced draw call renders the whole striped pole.
 */
function createStripedPoleGeometry(height = 1.5, radiusTop = 0.05, radiusBottom = 0.075, bands = 5): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 8, bands * 2, false);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const steel = new THREE.Color(0x2b3644);
  const orange = new THREE.Color(0xf97316);
  const white = new THREE.Color(0xeef4fa);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) + height / 2) / height, 0, 0.9999);
    const band = Math.floor(t * bands);
    if (band === 0) c.copy(steel);
    else c.copy(band % 2 === 1 ? orange : white);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** v13 art — shared materials for the banded snow poles (striped vertex-colour body + amber reflector head + snow collar) */
function makeSnowPoleParts() {
  return {
    poleGeo: createStripedPoleGeometry(1.5, 0.05, 0.075),
    poleMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.1 }),
    capGeo: new THREE.SphereGeometry(0.1, 10, 8),
    capMat: new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: 0xff8c1a, emissiveIntensity: 1.2, roughness: 0.32 }),
    baseGeo: createSnowLumpGeometry(7),
    baseMat: new THREE.MeshStandardMaterial({ color: 0xe8f0f8, roughness: 0.9 }),
  };
}

/** v13 — additive amber halo sprite texture (soft radial falloff), cached module-wide */
let beaconHaloTex: THREE.Texture | null = null;
function getBeaconHaloTexture(): THREE.Texture {
  if (beaconHaloTex) return beaconHaloTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,150,0.95)');
  grad.addColorStop(0.22, 'rgba(255,168,70,0.62)');
  grad.addColorStop(0.55, 'rgba(255,140,40,0.2)');
  grad.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  beaconHaloTex = tex;
  return tex;
}

/**
 * v11 art — tileable snow micro-relief (wind ripples + crust grain) baked into a normal map.
 * The 512 px gameplay canvas only carries macro colour; this tiling map gives the snowfield
 * real surface relief under the directional light at any distance.
 */
function createSnowNormalTexture(size = 256): THREE.CanvasTexture | null {
  try {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(size, size);
    if (!img || !img.data) return null;
    const TAU = Math.PI * 2;
    // v11 art — height field: long wind ripples running along X (varying along Z, with soft lateral
  // wander so no straight stripes), a broad dune swell, and fine crust grain. Integer 2π multiples
  // keep the tile seamless.
    const heightAt = (x: number, y: number) => {
      const u = (x / size) * TAU;
      const v = (y / size) * TAU;
      const wander = 0.9 * Math.sin(u + 0.7 * Math.sin(2 * u)) + 0.5 * Math.sin(2 * u + 1.1);
      return (
        0.72 * Math.sin(3 * v + wander) +
        0.34 * Math.sin(2 * u + 2 * v + 0.8) +
        0.16 * Math.sin(5 * u - 4 * v + 1.4) +
        0.10 * Math.sin(11 * u + 13 * v) +
        0.07 * Math.sin(23 * u - 19 * v)
      );
    };
    const H = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = heightAt(x, y);
    const strength = 1.6;
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const l = H[y * size + ((x - 1 + size) % size)];
        const r = H[y * size + ((x + 1) % size)];
        const up = H[((y - 1 + size) % size) * size + x];
        const dn = H[((y + 1) % size) * size + x];
        let nx = (l - r) * strength;
        let ny = (up - dn) * strength;
        let nz = 1;
        const len = Math.hypot(nx, ny, nz);
        nx /= len;
        ny /= len;
        nz /= len;
        const i = (y * size + x) * 4;
        d[i] = (nx * 0.5 + 0.5) * 255;
        d[i + 1] = (ny * 0.5 + 0.5) * 255;
        d[i + 2] = (nz * 0.5 + 0.5) * 255;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 22);
    tex.anisotropy = 4;
    return tex;
  } catch {
    return null;
  }
}

export interface StaticObstacle {
  x: number;
  z: number;
  radius: number;
  halfW?: number;
  halfD?: number;
  isBox?: boolean;
}

export interface ActiveMound {
  id: string;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  radius: number;
  initialRadius: number;
  hardness: number;
  health: number; // 0..1 shrinks as pushed/cleared
  cleared: boolean;
}

export interface ActiveObstacle {
  id: string;
  label: string;
  kind: 'fallen_tree' | 'roadblock' | 'snow_wall';
  group: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  radius: number;
  requiredClearTime: number;
  progress: number; // 0..1
  cleared: boolean;
}

export interface ActiveStrandedVehicle {
  id: string;
  label: string;
  kind: 'sedan' | 'suv' | 'van' | 'truck';
  group: THREE.Group;
  hazardLights: THREE.Mesh[];
  safeRing: THREE.Group;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  safeX: number;
  safeZ: number;
  safeRadius: number;
  weight: number;
  stuckDepth: number; // 0..1 decreases as pulled free
  rescued: boolean;
  /** v9 P4: chassis group (pitch/roll/sink), wheel pivots, drift snowbanks */
  body?: THREE.Group;
  wheels?: THREE.Group[];
  snowBanks?: THREE.Mesh[];
  wheelSpin?: number;
  /** v9 P4: winch line load written by RescueSimulation while hooked (0..1) */
  pullTension?: number;
  /** v9 P4: front-wheel steering toward the pull direction (rad, written by sim) */
  steerTow?: number;
  /** v11 P1 — recovery flow: inspected on foot (shows stuck depth), drive-wheel snow cleared (−25 % stuck depth) */
  diagnosed?: boolean;
  prepared?: boolean;
  /** v13 art — amber rescue beacon (fog-exempt halo sprite + light column + ground ring) for blizzard readability */
  beaconBeam?: THREE.Mesh;
  beaconHalo?: THREE.Sprite;
  beaconRing?: THREE.Mesh;
}

export interface ActiveStrandedPerson {
  id: string;
  label: string;
  group: THREE.Group;
  /** legacy procedural arms (null when the GLB character is used) */
  leftArm: THREE.Mesh | null;
  rightArm: THREE.Mesh | null;
  /** v9 P3 skeletal animator (GLB stranded_person) */
  animator?: RescueAnimator | null;
  /** Severe casualty carried on the stretcher by the mechanic */
  carried?: boolean;
  beaconRing: THREE.Mesh;
  safeRing: THREE.Group;
  x: number;
  z: number;
  safeX: number;
  safeZ: number;
  safeRadius: number;
  state: 'waiting' | 'following' | 'aboard' | 'rescued';
  /** Injury severity — severe requires the medical kit and takes longer to stabilise */
  severity: 'light' | 'severe';
  /** Treatment progress 0..1 (on-foot first aid before the person can follow) */
  treatment: number;
  /** v11 P1 — injury assessed (first check phase inside the rescue hold) → treated/assisted to follow or stretcher */
  assessed?: boolean;
}

export interface ActiveCargo {
  id: string;
  label: string;
  pickupGroup: THREE.Group;
  dropoffRing: THREE.Group;
  pickupX: number;
  pickupZ: number;
  dropoffX: number;
  dropoffZ: number;
  radius: number;
  state: 'waiting' | 'loaded' | 'delivered';
}

export interface ActiveClearZone {
  spec: ClearZoneSpec;
  totalPixels: number;
  clearedPixels: number;
  pct: number;
  guideGroup: THREE.Group;
  // pixel indices stored in a compact array for exact accounting
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
}

export const WORLD_LANDMARKS = {
  base: { x: -38, z: 34, radius: 10 },
  lake: { x: 48, z: 22, rx: 19, rz: 16 },
  forest: { x: -46, z: -32, radius: 24 },
  summit: { x: 52, z: -50 },
};

export class RescueWorld {
  public readonly worldSize = 180; // -90..+90 playable valley
  public readonly canvasRes = 512;
  public readonly group = new THREE.Group();
  public readonly missionGroup = new THREE.Group();
  public readonly staticObstacles: StaticObstacle[] = [];
  public readonly chimneys: THREE.Vector3[] = [];
  public readonly streetLights: THREE.PointLight[] = [];
  private clockHands: THREE.Group[] = [];

  // Active mission objects
  public mounds: ActiveMound[] = [];
  public obstacles: ActiveObstacle[] = [];
  public strandedVehicles: ActiveStrandedVehicle[] = [];
  public strandedPeople: ActiveStrandedPerson[] = [];
  public cargos: ActiveCargo[] = [];
  public clearZones: ActiveClearZone[] = [];
  /** Mission-specific deep-snow drifts (world XZ ellipses) — treated as `deep_snow` by getSurfaceAt */
  private missionDeepSnow: { x: number; z: number; rx: number; rz: number }[] = [];

  // Dynamic snow terrain canvas
  private groundCanvas: HTMLCanvasElement;
  private groundCtx: CanvasRenderingContext2D;
  private groundTexture: THREE.CanvasTexture;
  private groundGeo: THREE.BufferGeometry;
  private groundMesh!: THREE.Mesh;
  private ridgeGroup: THREE.Group | null = null;
  private snowTexDirty = false;
  /** v14 P4: 本 world 已生成的 GLB 环境资产实例化 mesh 数 */
  private envInstances = 0;
  private texFlushAccum = 0;

  // Dynamic 3D Winch Cable
  public winchLine: THREE.Line;
  private winchPoints: THREE.Vector3[] = [];
  private winchMat: THREE.LineBasicMaterial;
  private readonly winchSegments = 14;
  // v9 P4: cable whip/slack state driven by real tension history
  private prevWinchTension = 0;
  private winchWhip = 0;
  private animClock = 0;

  // Diegetic ground compass chevron around vehicle
  public targetArrow: THREE.Group;

  // Ambient glow rings at the rescue base
  private serviceRings: THREE.Mesh[] = [];

  // ---- v9 P5: chapter env (material refs + current resolved profile + chapter prop group) ----
  // ---- v11 P3: per-level layout (terrain skeleton + route ribbon + level props / landmarks) ----
  public activeLayout: LevelLayout | null = null;
  private activeSkeleton: TerrainSkeleton | null = null;
  private layoutGroup: THREE.Group | null = null;
  private layoutInstanced = 0;
  private layoutMeshes = 0;

  public chapterEnv: ResolvedChapterEnv = resolveChapterEnv(1, 'day_clear');
  public chapterPropsChapterId = 0;
  private readonly chapterGroup = new THREE.Group();
  private chapterFlags: { mesh: THREE.Mesh; phase: number; base: number }[] = [];
  private chapterFlames: THREE.Mesh[] = [];
  private groundMat!: THREE.MeshStandardMaterial;
  private groundNormalTex: THREE.Texture | null = null;
  /** v11 art: materials owned by the per-level layout that must follow the chapter palette */
  private layoutSnowMat: THREE.MeshStandardMaterial | null = null;
  private layoutPineMats: { leaf: THREE.MeshStandardMaterial; deep: THREE.MeshStandardMaterial; cap: THREE.MeshStandardMaterial } | null = null;
  private lakeMat!: THREE.MeshPhysicalMaterial;
  private lakeRimMat!: THREE.MeshStandardMaterial;
  private treeLeafMat!: THREE.MeshStandardMaterial;
  private treeLeafDeepMat!: THREE.MeshStandardMaterial;
  private treeCapMat!: THREE.MeshStandardMaterial;
  private mountainRockMat!: THREE.MeshStandardMaterial;
  private mountainSnowMat!: THREE.MeshStandardMaterial;

  constructor(private readonly isSoftwareGl: boolean) {
    this.groundCanvas = document.createElement('canvas');
    this.groundCanvas.width = this.canvasRes;
    this.groundCanvas.height = this.canvasRes;
    this.groundCtx = this.groundCanvas.getContext('2d')!;

    this.groundTexture = new THREE.CanvasTexture(this.groundCanvas);
    this.groundTexture.colorSpace = THREE.SRGBColorSpace;
    this.groundTexture.minFilter = THREE.LinearFilter;
    this.groundTexture.magFilter = THREE.LinearFilter;

    // Terrain Plane with real elevation heightfield
    this.groundGeo = new THREE.PlaneGeometry(this.worldSize, this.worldSize, 72, 72);
    this.groundGeo.rotateX(-Math.PI / 2);
    const pos = this.groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.groundHeightAt(x, z));
    }
    this.groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      map: this.groundTexture,
      roughness: 0.86,
      metalness: 0.04,
    });
    // v11 art: tiled snow micro-relief (wind ripples + crust grain) as a normal map → real surface shading
    const snowNormal = this.isSoftwareGl ? null : createSnowNormalTexture(256);
    if (snowNormal) {
      groundMat.normalMap = snowNormal;
      groundMat.normalScale.set(0.72, 0.72);
      this.groundNormalTex = snowNormal;
    }
    // keep the snowfield out of IBL over-exposure so normal-mapped ripples and cast shadows stay readable
    groundMat.envMapIntensity = 0.45;
    this.groundMat = groundMat;
    const groundMesh = new THREE.Mesh(this.groundGeo, groundMat);
    groundMesh.name = 'ground';
    this.groundMesh = groundMesh;
    groundMesh.receiveShadow = !this.isSoftwareGl;
    this.group.add(groundMesh);

    this.paintBaseSnow(1.0);

    // Static world architecture
    this.buildFrozenLake();
    this.buildRescueBase();
    this.buildTownBuildings();
    this.buildClockTower();
    this.buildPlazaFountain();
    this.buildStreetLamps();
    this.buildForestTrees();
    this.buildMountainRing();

    // v9 P5: per-chapter environment props live in their own group (rebuilt on chapter change)
    this.group.add(this.chapterGroup);

    // Mission dynamic group
    this.group.add(this.missionGroup);

    // Dynamic winch cable (sagging steel rope)
    for (let i = 0; i <= this.winchSegments; i++) {
      this.winchPoints.push(new THREE.Vector3());
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(this.winchPoints);
    this.winchMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, linewidth: 2 });
    this.winchLine = new THREE.Line(lineGeo, this.winchMat);
    this.winchLine.visible = false;
    this.winchLine.frustumCulled = false;
    this.group.add(this.winchLine);

    // 3D objective compass chevron hovering near player vehicle
    this.targetArrow = new THREE.Group();
    const arrowCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.35, 4),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    arrowCone.rotation.x = Math.PI / 2;
    arrowCone.position.set(0, 0.35, 4.4);
    this.targetArrow.add(arrowCone);
    this.targetArrow.visible = false;
    this.group.add(this.targetArrow);
  }

  /**
   * Smooth world heightfield (flat town, sunken ice lake, rising NE alpine summit)
   * v14 P2: 公式迁移到 terrainField.ts（与 Blender terrain_gen.py 同源）；此处仅委托。
   */
  public groundHeightAt(x: number, z: number): number {
    const sk = this.activeSkeleton;
    return terrainHeightAt(x, z, sk && sk.hillAmp > 0 ? sk : null);
  }

  /** v11 P3: rebuild ground heightfield for a terrain skeleton (smooth, cached by skeleton id)
   *  v14 P2: 优先切换到 Blender 导出的骨架地形 GLB（网格顶点高度 = terrainHeightAt）；
   *          仅在资产库未加载（无头测试/加载失败）时回退到占位平面的解析高度场。 */
  private applyTerrainSkeleton(skel: TerrainSkeleton) {
    if (this.activeSkeleton && this.activeSkeleton.id === skel.id) return;
    this.activeSkeleton = skel;
    const glbGeo = getTerrainGeometry(skel.id);
    if (glbGeo) {
      if (this.groundMesh.geometry !== glbGeo) this.groundMesh.geometry = glbGeo;
      this.groundGeo = glbGeo;
      return;
    }
    const pos = this.groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.groundHeightAt(x, z));
    }
    pos.needsUpdate = true;
    this.groundGeo.computeVertexNormals();
    this.groundGeo.computeBoundingSphere();
  }

  /** Diagnostics: 当前是否在用 Blender 地形 GLB / 山脊 GLB（实机验收用） */
  public getTerrainAssetStats(): { activeSkeleton: string | null; terrainFromGlb: boolean; ridgeFromGlb: boolean; mountainMeshes: number; snowPbr: boolean } {
    let mountainMeshes = 0;
    if (this.ridgeGroup) this.ridgeGroup.traverse((o) => { if (o instanceof THREE.Mesh) mountainMeshes++; });
    const geo = this.groundMesh?.geometry;
    const chapterSnow = getSnowChapterMaps(this.chapterEnv.chapterId);
    return {
      activeSkeleton: this.activeSkeleton?.id ?? null,
      terrainFromGlb: !!geo && isCachedTerrainGeometry(geo),
      ridgeFromGlb: !!this.ridgeGroup && mountainMeshes > 0,
      mountainMeshes,
      snowPbr: !!chapterSnow && this.groundMat?.normalMap === chapterSnow.normal,
    };
  }

  /** v14 P4 diagnostics: GLB 环境资产实例化数量（实机验收用） */
  public getEnvRuntimeStats(): { envInstances: number; assetsReady: boolean } {
    return { envInstances: this.envInstances, assetsReady: hasEnvAssets() };
  }

  /** v14 P4: 将某个环境 GLB 的各材质 primitive 以 InstancedMesh 加入场景，按材质名重绑章节材质 */
  private addEnvInstances(
    group: THREE.Group,
    assetName: string,
    matrices: THREE.Matrix4[],
    rebind: Record<string, THREE.Material>,
    cast: boolean,
    colors?: (THREE.Color | null)[],
    lod = false
  ): number {
    const list = (lod ? getEnvLodParts(assetName) : getEnvParts(assetName));
    if (!list || matrices.length === 0) return 0;
    const fallback = Object.values(rebind)[0];
    let added = 0;
    for (const part of list) {
      const mat = rebind[part.materialName] ?? fallback;
      if (!mat) continue;
      const inst = new THREE.InstancedMesh(part.geometry, mat, matrices.length);
      matrices.forEach((m, i) => {
        inst.setMatrixAt(i, m);
        if (colors && colors[i]) inst.setColorAt(i, colors[i] as THREE.Color);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = cast && !this.isSoftwareGl;
      inst.receiveShadow = cast && !this.isSoftwareGl;
      inst.frustumCulled = false;
      inst.computeBoundingSphere();
      group.add(inst);
      added++;
    }
    return added;
  }

  /** v14 P4b: 环境 GLB 静态实例（木屋/塔/路牌等单件资产），材质按 mat_* 名映射到标准材质缓存 */
  private envStdMats = new Map<string, THREE.Material>();
  private getEnvStdMat(name: string): THREE.Material {
    const hit = this.envStdMats.get(name);
    if (hit) return hit;
    const def: Record<string, [number, number, number, number?]> = {
      mat_snow_ground: [0xe8f0f8, 0.88, 0.0], mat_rock: [0x64748b, 0.9, 0.0], mat_rock_snowcap: [0xf1f5f9, 0.84, 0.0],
      mat_bark: [0x4a3220, 0.92, 0.0], mat_needle: [0x1f5c3a, 0.86, 0.0], mat_needle_deep: [0x143d2a, 0.88, 0.0],
      mat_needle_cap: [0xf4f9ff, 0.82, 0.0], mat_wood_plank: [0x8a552f, 0.78, 0.0], mat_wood_log: [0x5c3a21, 0.86, 0.0],
      mat_roof_snow: [0xf4f9ff, 0.8, 0.0], mat_metal_painted: [0x4b5563, 0.55, 0.55], mat_metal_rust: [0x6b3f26, 0.85, 0.3],
      mat_warning_stripe: [0xf97316, 0.55, 0.0], mat_glass_warm: [0xffd166, 0.3, 0.0], mat_glass_cold: [0x9fbfdc, 0.2, 0.1],
      mat_light_amber: [0xfbbf24, 0.3, 0.0], mat_light_red: [0xef4444, 0.3, 0.0], mat_wreck_paint: [0xcbd5e1, 0.45, 0.3],
      mat_rubber: [0x141416, 0.92, 0.0], mat_chrome: [0xcbd5e1, 0.25, 0.9],
    };
    const d = def[name] ?? [0x888888, 0.8, 0.0];
    const mat = new THREE.MeshStandardMaterial({ color: d[0], roughness: d[1], metalness: d[2] });
    if (name === 'mat_glass_warm' || name === 'mat_light_amber' || name === 'mat_light_red') {
      mat.emissive = new THREE.Color(d[0]);
      mat.emissiveIntensity = name === 'mat_glass_warm' ? 1.4 : 1.0;
    }
    this.envStdMats.set(name, mat);
    return mat;
  }

  /** 用环境 GLB 部件组装一个普通（非实例化）Group */
  private buildEnvStaticGroup(assetName: string, scale = 1, overrides?: Record<string, THREE.Material>): THREE.Group | null {
    const list = getEnvParts(assetName);
    if (!list || !list.length) return null;
    const g = new THREE.Group();
    g.name = assetName;
    for (const part of list) {
      const mesh = new THREE.Mesh(part.geometry, overrides?.[part.materialName] ?? this.getEnvStdMat(part.materialName));
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      g.add(mesh);
    }
    g.scale.setScalar(scale);
    return g;
  }

  public getSurfaceAt(x: number, z: number): SurfaceType {
    // Ice lake
    const lx = (x - WORLD_LANDMARKS.lake.x) / (WORLD_LANDMARKS.lake.rx - 1);
    const lz = (z - WORLD_LANDMARKS.lake.z) / (WORLD_LANDMARKS.lake.rz - 1);
    if (lx * lx + lz * lz <= 1.0) return 'ice';

    // Mission-defined deep-snow drifts (e.g. blizzard drifts across the rescue route)
    for (const zone of this.missionDeepSnow) {
      const zx = (x - zone.x) / zone.rx;
      const zz = (z - zone.z) / zone.rz;
      if (zx * zx + zz * zz <= 1.0) return 'deep_snow';
    }

    // Check if cleared to asphalt on canvas
    const { px, py } = this.worldToPixel(x, z);
    if (px >= 0 && px < this.canvasRes && py >= 0 && py < this.canvasRes) {
      const sample = this.groundCtx.getImageData(px, py, 1, 1).data;
      // Dark asphalt has low brightness (< 95)
      if (sample[0] < 95 && sample[1] < 105 && sample[2] < 115) {
        return 'asphalt';
      }
    }

    // Deep forest snow
    const fd = Math.hypot(x - WORLD_LANDMARKS.forest.x, z - WORLD_LANDMARKS.forest.z);
    if (fd < WORLD_LANDMARKS.forest.radius) return 'deep_snow';

    // High summit snow drifts
    if (z < -34 && x > 14) return 'deep_snow';

    // Town road network = packed snow
    if (Math.abs(z) < 8 || Math.abs(x) < 8 || Math.abs(z - 34) < 8) return 'snow';
    return 'snow';
  }

  private worldToPixel(x: number, z: number) {
    const px = Math.floor(((x + this.worldSize / 2) / this.worldSize) * this.canvasRes);
    const py = Math.floor(((z + this.worldSize / 2) / this.worldSize) * this.canvasRes);
    return { px, py };
  }

  private worldToCanvasF(x: number, z: number) {
    return {
      cx: ((x + this.worldSize / 2) / this.worldSize) * this.canvasRes,
      cy: ((z + this.worldSize / 2) / this.worldSize) * this.canvasRes,
    };
  }

  private paintBaseSnow(depthMult: number) {
    const ctx = this.groundCtx;
    const res = this.canvasRes;
    const env = this.chapterEnv;

    // Chapter-tinted crisp snow canvas (v9 P5: each chapter has its own snow palette)
    ctx.fillStyle = depthMult > 1.15 ? env.snowDeep : env.snowBase;
    ctx.fillRect(0, 0, res, res);

    // v15 P9 — 地表反照率细节：把 Blender 烘焙的章节雪面贴图（1024² 无缝、风纹+雪壳颗粒）按与法线贴图同频的
    // 14×14 平铺叠进地面画布（multiply），让雪地近景有真实纹理起伏而不是一块纯色；无贴图/无头测试自动跳过。
    {
      const snowMaps = getSnowChapterMaps(env.chapterId);
      const img = snowMaps?.albedo?.image as (CanvasImageSource & { width?: number }) | undefined;
      try {
        if (img && typeof ctx.createPattern === 'function') {
          const pat = ctx.createPattern(img, 'repeat');
          if (pat) {
            const size = res / 14 / Math.max(1, img.width || 1024);
            if (typeof (pat as unknown as { setTransform?: unknown }).setTransform === 'function' && typeof DOMMatrix !== 'undefined') {
              (pat as unknown as { setTransform: (m: DOMMatrix) => void }).setTransform(new DOMMatrix().scale(size, size));
            }
            ctx.save();
            ctx.globalCompositeOperation = 'multiply';
            ctx.globalAlpha = 0.72;
            ctx.fillStyle = pat as unknown as string;
            ctx.fillRect(0, 0, res, res);
            ctx.restore();
          }
        }
      } catch { /* pattern unsupported → keep the flat base */ }
    }

    // v11 art — large-scale light wash from the chapter's sun azimuth: warm lit flank vs cool settled shade.
    // Gives the flat snowfield a clear light/shade direction instead of one uniform fill.
    {
      const sx = Math.sin(env.sunAzimuth);
      const sz = Math.cos(env.sunAzimuth);
      const cx = res / 2;
      const cy = res / 2;
      const R = res * 0.74;
      const g = ctx.createLinearGradient(cx + sx * R, cy + sz * R, cx - sx * R, cy - sz * R);
      g.addColorStop(0, 'rgba(255, 251, 240, 0.22)');
      g.addColorStop(0.42, 'rgba(255, 255, 255, 0)');
      g.addColorStop(1, `rgba(${env.snowShadeRgb}, 0.24)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, res, res);
    }

    // v11 art — wind-packed drift patches (deterministic): soft lighter/darker ellipses break up the fill
    {
      let seed = 20261223;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 36; i++) {
        const px = rnd() * res;
        const py = rnd() * res;
        const r = (16 + rnd() * 34) * (res / 512);
        const a = 0.07 + rnd() * 0.09;
        const rg = ctx.createRadialGradient(px, py, r * 0.12, px, py, r);
        rg.addColorStop(0, i % 3 === 0 ? `rgba(255, 255, 255, ${a + 0.06})` : `rgba(${env.snowShadeRgb}, ${a})`);
        rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.ellipse(px, py, r, r * (0.42 + rnd() * 0.32), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // v11 art — wind-carved ripple strokes aligned with the chapter wind vector (dense in storm chapters)
    {
      const wl = Math.hypot(env.windX, env.windZ) || 1;
      const dx = env.windX / wl;
      const dz = env.windZ / wl;
      const nx = -dz;
      const nz = dx;
      const ripCount = Math.round(26 + 26 * Math.min(1, wl / 2.2));
      let rs = 77123;
      const rnd = () => {
        rs = (rs * 1103515245 + 12345) >>> 0;
        return rs / 4294967296;
      };
      ctx.lineCap = 'round';
      for (let i = 0; i < ripCount; i++) {
        const cx0 = rnd() * res;
        const cy0 = rnd() * res;
        const len = (18 + rnd() * 44) * (res / 512);
        const bend = (rnd() - 0.5) * len * 0.42;
        ctx.strokeStyle =
          i % 2 === 0
            ? `rgba(255, 255, 255, ${0.13 + rnd() * 0.1})`
            : `rgba(${env.snowShadeRgb}, ${0.11 + rnd() * 0.09})`;
        ctx.lineWidth = Math.max(0.8, (0.8 + rnd() * 1.1) * (res / 512));
        ctx.beginPath();
        ctx.moveTo(cx0 - dx * len, cy0 - dz * len);
        ctx.quadraticCurveTo(cx0 + nx * bend, cy0 + nz * bend, cx0 + dx * len, cy0 + dz * len);
        ctx.stroke();
      }
    }

    // v15 P9 — granular wind-crust detail: hundreds of short wind-aligned sastrugi strokes (dark trough + bright
    // crest) so the snowfield shows a readable grain at phone distance instead of a flat wash.
    {
      const wl = Math.hypot(env.windX, env.windZ) || 1;
      const dx = env.windX / wl;
      const dz = env.windZ / wl;
      const nx = -dz;
      const nz = dx;
      let gs = 424242;
      const rnd = () => {
        gs = (gs * 1664525 + 1013904223) >>> 0;
        return gs / 4294967296;
      };
      ctx.lineCap = 'round';
      const clusters = 20;
      for (let c = 0; c < clusters; c++) {
        const ox = rnd() * res;
        const oy = rnd() * res;
        const lines = 2 + Math.floor(rnd() * 2);
        const bandGap = 2 + rnd() * 2.4;
        for (let l = 0; l < lines; l++) {
          const off = (l - lines / 2) * bandGap;
          const len = 4 + rnd() * 9;
          const cx0 = ox + nx * off + dx * (rnd() - 0.5) * 6;
          const cy0 = oy + nz * off + dz * (rnd() - 0.5) * 6;
          const bend = (rnd() - 0.5) * len * 0.5;
          ctx.strokeStyle = `rgba(${env.snowShadeRgb}, ${0.09 + rnd() * 0.08})`;
          ctx.lineWidth = 0.7 + rnd() * 0.7;
          ctx.beginPath();
          ctx.moveTo(cx0 - dx * len, cy0 - dz * len);
          ctx.quadraticCurveTo(cx0 + nx * bend, cy0 + nz * bend, cx0 + dx * len, cy0 + dz * len);
          ctx.stroke();
          // sun-facing crest just beside the trough
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.14 + rnd() * 0.12})`;
          ctx.lineWidth = 0.6 + rnd() * 0.6;
          ctx.beginPath();
          ctx.moveTo(cx0 - dx * len + nx * 1.2, cy0 - dz * len + nz * 1.2);
          ctx.quadraticCurveTo(cx0 + nx * (bend + 1.2), cy0 + nz * (bend + 1.2), cx0 + dx * len + nx * 1.2, cy0 + dz * len + nz * 1.2);
          ctx.stroke();
        }
      }
    }

    // Subtle soft terrain snow tint for Deep Forest & Alpine Pass
    const forest = this.worldToCanvasF(WORLD_LANDMARKS.forest.x, WORLD_LANDMARKS.forest.z);
    const fGrad = ctx.createRadialGradient(forest.cx, forest.cy, 8, forest.cx, forest.cy, 72);
    fGrad.addColorStop(0, `rgba(${env.snowShadeRgb}, 0.72)`);
    fGrad.addColorStop(1, `rgba(${env.snowShadeRgb}, 0)`);
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, 0, res, res);

    // Mission-defined deep snow drifts (wind-packed snow banks, e.g. blizzard drifts across the L14 route)
    for (const zone of this.missionDeepSnow) {
      const c = this.worldToCanvasF(zone.x, zone.z);
      const rx = (zone.rx / this.worldSize) * res;
      const rz = (zone.rz / this.worldSize) * res;
      ctx.save();
      const zGrad = ctx.createRadialGradient(c.cx, c.cy, Math.min(rx, rz) * 0.3, c.cx, c.cy, Math.max(rx, rz));
      zGrad.addColorStop(0, `rgba(${env.snowShadeRgb}, 0.9)`);
      zGrad.addColorStop(0.78, `rgba(${env.snowShadeRgb}, 0.62)`);
      zGrad.addColorStop(1, `rgba(${env.snowShadeRgb}, 0)`);
      ctx.fillStyle = zGrad;
      ctx.beginPath();
      ctx.ellipse(c.cx, c.cy, rx, rz, 0, 0, Math.PI * 2);
      ctx.fill();
      // wind-blown drift ripples
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = Math.max(1.5, res / 260);
      for (let k = -2; k <= 2; k++) {
        const f = k / 3;
        const yy = c.cy + f * rz * 0.8;
        const half = rx * Math.sqrt(Math.max(0, 1 - f * f)) * 0.8;
        ctx.beginPath();
        ctx.moveTo(c.cx - half, yy);
        ctx.quadraticCurveTo(c.cx, yy - rz * 0.14, c.cx + half, yy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Subtle underlying road outlines so players see routes beneath snow
    const roadW = (11 / this.worldSize) * res;
    ctx.strokeStyle = `rgba(${env.roadTraceRgb}, 0.55)`;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = roadW;

    const drawRoad = (pts: [number, number][]) => {
      ctx.beginPath();
      pts.forEach(([x, z], i) => {
        const p = this.worldToCanvasF(x, z);
        if (i === 0) ctx.moveTo(p.cx, p.cy);
        else ctx.lineTo(p.cx, p.cy);
      });
      ctx.stroke();
    };

    // East-West boulevard
    drawRoad([[-56, 0], [56, 0]]);
    // North-South avenue
    drawRoad([[0, -44], [0, 34]]);
    // Base & stations road
    drawRoad([[-46, 34], [26, 34]]);
    // Northern mountain pass switchback
    drawRoad([[-22, -28], [16, -28], [26, -42], [52, -50]]);
    // Deep forest trail
    drawRoad([[0, -14], [-26, -22], [-52, -38]]);
    // Lake edge road
    drawRoad([[16, 20], [32, 20]]);

    // Town square roundabout
    const sq = this.worldToCanvasF(0, 0);
    ctx.beginPath();
    ctx.arc(sq.cx, sq.cy, (15 / this.worldSize) * res, 0, Math.PI * 2);
    ctx.stroke();

    // Rescue base concrete apron (pre-cleared)
    const drawPad = (x: number, z: number, r: number, color: string) => {
      const p = this.worldToCanvasF(x, z);
      const rp = (r / this.worldSize) * res;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rp, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPad(WORLD_LANDMARKS.base.x, WORLD_LANDMARKS.base.z, 9.5, '#3b4554');

    // v11 P3: per-level packed-snow route ribbon (route from layouts.ts) drawn over the base roads
    if (this.activeLayout) this.drawLayoutRoute(ctx, res, env.roadTraceRgb, this.activeLayout);

    // Subtle snow speckles for surface texture (v15 P9: denser grain + blue-grey pits so the snowfield reads granular)
    ctx.fillStyle = env.speckle;
    for (let i = 0; i < 900; i++) {
      ctx.fillRect((i * 73) % res, (i * 139) % res, 2, 2);
    }
    ctx.fillStyle = `rgba(${env.snowShadeRgb}, 0.26)`;
    for (let i = 0; i < 420; i++) {
      const dx = (i * 107 + 13) % res;
      const dy = (i * 211 + 7) % res;
      ctx.fillRect(dx, dy, 1 + (i % 2), 1 + ((i >> 1) % 2));
    }
    // v11 art — bright snow-crystal glints (varied size/alpha) so the field reads as a granular surface
    for (let i = 0; i < 260; i++) {
      const gx = ((i * 191) % res) + ((i * 17) % 3);
      const gy = ((i * 263) % res) + ((i * 29) % 3);
      const gs = 1 + (i % 3) * 0.8;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.55 + (i % 4) * 0.1})`;
      ctx.fillRect(gx, gy, gs, gs);
    }

    // v15 P9 — 曝光校准：整张雪地画布最后统一乘一层冷灰（≈0.76）。原先近白反照率在 ACES 色调映射下直接过曝成纯白，
      // 风纹/雪粒/道路/路线全被削平；压到 0.76 后亮雪仍接近白，但纹理阴影、车辙和道路重新露出层次（所有像素等比缩放，相对对比不变）。
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgb(236, 240, 247)';
      ctx.fillRect(0, 0, res, res);
      ctx.restore();

      this.groundTexture.needsUpdate = true;
  }

  // ===================== v11 P3: per-level layout (skeleton / route / props / landmarks) =====================

  private applyLevelLayout(level: LevelDefinition) {
    const layout = getLevelLayout(level.id);
    this.activeLayout = layout;
    this.applyTerrainSkeleton(getSkeleton(layout.skeletonId));
    this.buildLayoutGroup(layout);
  }

  /** Diagnostics for tests / E2E */
  public getLayoutStats(): { levelId: number; skeletonId: string; routeLengthM: number; instanced: number; meshes: number; landmarks: number; props: number } | null {
    if (!this.activeLayout) return null;
    return {
      levelId: this.activeLayout.levelId,
      skeletonId: this.activeLayout.skeletonId,
      routeLengthM: this.activeLayout.routeLengthM,
      instanced: this.layoutInstanced,
      meshes: this.layoutMeshes,
      landmarks: this.activeLayout.landmarks.length,
      props: this.activeLayout.props.length,
    };
  }

  private drawLayoutRoute(ctx: CanvasRenderingContext2D, res: number, roadRgb: string, layout: LevelLayout) {
    const w = (layout.roadWidth / this.worldSize) * res;
    const trace = () => {
      ctx.beginPath();
      layout.route.forEach(([x, z], i) => {
        const p = this.worldToCanvasF(x, z);
        if (i === 0) ctx.moveTo(p.cx, p.cy);
        else ctx.lineTo(p.cx, p.cy);
      });
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // outer compacted shoulder
    ctx.strokeStyle = `rgba(${roadRgb}, 0.28)`;
    ctx.lineWidth = w * 1.42;
    trace(); ctx.stroke();
    // main packed snow road
    ctx.strokeStyle = `rgba(${roadRgb}, 0.86)`;
    ctx.lineWidth = w;
    trace(); ctx.stroke();
    // lighter center crown
    ctx.strokeStyle = 'rgba(248, 252, 255, 0.16)';
    ctx.lineWidth = w * 0.58;
    trace(); ctx.stroke();
    // dashed center track
    ctx.strokeStyle = 'rgba(70, 92, 120, 0.30)';
    ctx.lineWidth = Math.max(1.2, w * 0.09);
    ctx.setLineDash([w * 0.7, w * 0.6]);
    trace(); ctx.stroke();
    ctx.restore();
  }

  private buildLayoutGroup(layout: LevelLayout) {
    const skel = getSkeleton(layout.skeletonId);
    const group = new THREE.Group();
    group.name = 'layout';
    this.layoutGroup = group;
    this.layoutInstanced = 0;
    this.layoutMeshes = 0;

    const dummy = new THREE.Object3D();
    const cast = !this.isSoftwareGl;
    this.layoutSnowMat = null;
    this.layoutPineMats = null;

    // --- Snow walls along the route (1 instanced draw call; lumpy wind-packed drifts, not plain spheres) ---
    const walls = layout.props.filter((p) => p.kind === 'snow_wall');
    if (walls.length > 0) {
      const geo = createSnowLumpGeometry(1);
      const mat = new THREE.MeshStandardMaterial({ color: this.chapterEnv.treeCap, roughness: 0.94, metalness: 0.0 });
      // v14 P3: 雪堤用 Blender 烘焙的章节雪地 albedo（UV 由 createSnowLumpGeometry 提供）
      const snowMaps = getSnowChapterMaps(this.chapterEnv.chapterId);
      if (snowMaps) {
        mat.map = snowMaps.albedo;
        mat.roughness = 1.0;
        mat.roughnessMap = snowMaps.rough;
        mat.color.setHex(0xffffff);
      }
      this.layoutSnowMat = mat;
      // v14 P4d: 雪堤改用 Blender env_snow_mound_a/b GLB（实例化，沿用章节雪地材质以便 tint/贴图同步）
      if (hasEnvAssets() && (getEnvParts('env_snow_mound_a')?.length || 0) > 0) {
        const mats: THREE.Matrix4[] = [];
        walls.forEach((p) => {
          const base = layout.roadWidth * 0.36 * 2;
          const e = new THREE.Object3D();
          e.position.set(p.x, this.groundHeightAt(p.x, p.z) + skel.snowWallHeight * 0.06, p.z);
          e.rotation.set(0, p.yaw, 0);
          e.scale.set(base / 4.9, (skel.snowWallHeight * 0.62 * p.scale) / 1.5 * 0.92, (3.0 * p.scale) / 3.7);
          e.updateMatrix();
          mats.push(e.matrix.clone());
        });
        const added = this.addEnvInstances(group, 'env_snow_mound_a', mats, { mat_snow_ground: mat }, cast, undefined, false);
        if (added > 0) {
          this.layoutInstanced += added;
          this.layoutMeshes += added;
          this.envInstances += walls.length;
        }
      } else {
      const inst = new THREE.InstancedMesh(geo, mat, walls.length);
      const cTmp = new THREE.Color();
      walls.forEach((p, i) => {
        dummy.position.set(p.x, this.groundHeightAt(p.x, p.z) + skel.snowWallHeight * 0.1, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(layout.roadWidth * 0.36, skel.snowWallHeight * 0.62 * p.scale, 1.5);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        // per-lump shade variation (sunlit crest vs packed flank)
        const t = 0.9 + ((i * 29) % 13) / 60;
        cTmp.setRGB(t, t, t);
        inst.setColorAt(i, cTmp);
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = cast;
      inst.receiveShadow = cast;
      inst.frustumCulled = false;
      group.add(inst);
      this.layoutInstanced++;
      this.layoutMeshes++;
      }
    }

    // --- Roadside pines: trunk + two foliage tiers + two snow-laden caps (5 instanced draw calls) ---
    // v11 art: the roadside pines now match the layered silhouette and chapter palette of the forest trees.
    const pines = layout.props.filter((p) => p.kind === 'pine');
    if (pines.length > 0) {
      const env = this.chapterEnv;
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.9 });
      const deepMat = new THREE.MeshStandardMaterial({ color: env.treeLeafDeep, roughness: 0.86 });
      const crownMat = new THREE.MeshStandardMaterial({ color: env.treeLeaf, roughness: 0.84 });
      const capMat = new THREE.MeshStandardMaterial({ color: env.treeCap, roughness: 0.82 });
      this.layoutPineMats = { leaf: crownMat, deep: deepMat, cap: capMat };
      // v14 P4: 路边云杉改用 Blender env_tree_spruce_a GLB（按材质名重绑章节色）
      let pineGlb = 0;
      if (hasEnvAssets()) {
        const mats = pines.map((p, i) => {
          const gy = this.groundHeightAt(p.x, p.z);
          dummy.rotation.set(0, p.yaw + i * 0.7, 0);
          dummy.position.set(p.x, gy - 0.05, p.z);
          dummy.scale.setScalar(p.scale * 0.58);
          dummy.updateMatrix();
          return dummy.matrix.clone();
        });
        pineGlb = this.addEnvInstances(group, 'env_tree_spruce_a', mats, {
          mat_needle: crownMat, mat_needle_deep: deepMat, mat_needle_cap: capMat, mat_bark: trunkMat,
        }, true, undefined, true);
        this.envInstances += pineGlb;
        this.layoutInstanced += pineGlb;
        this.layoutMeshes += pineGlb;
      }
      const tiers: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; y: number; sx: number; sy: number; tinted: boolean }[] = pineGlb > 0 ? [] : [
        { geo: new THREE.CylinderGeometry(0.15, 0.25, 1.9, 6), mat: trunkMat, y: 0.95, sx: 1, sy: 1, tinted: false },
        { geo: new THREE.ConeGeometry(1.62, 2.2, 8), mat: deepMat, y: 2.35, sx: 1, sy: 1, tinted: true },
        { geo: new THREE.ConeGeometry(1.12, 1.75, 8), mat: crownMat, y: 3.62, sx: 1, sy: 1, tinted: true },
        { geo: new THREE.ConeGeometry(1.42, 0.72, 8), mat: capMat, y: 3.02, sx: 1, sy: 1, tinted: false },
        { geo: new THREE.ConeGeometry(0.92, 0.66, 8), mat: capMat, y: 4.22, sx: 1, sy: 1, tinted: false },
      ];
      const cTmp = new THREE.Color();
      tiers.forEach((tier) => {
        const inst = new THREE.InstancedMesh(tier.geo, tier.mat, pines.length);
        pines.forEach((p, i) => {
          const gy = this.groundHeightAt(p.x, p.z);
          const s = p.scale;
          dummy.rotation.set(0, p.yaw + i * 0.7, 0);
          dummy.position.set(p.x, gy + tier.y * s, p.z);
          dummy.scale.set(tier.sx * s, tier.sy * s, tier.sx * s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          if (tier.tinted) {
            const t = 0.86 + ((i * 37) % 23) / 100;
            cTmp.setRGB(t * 0.84, t, t * 0.9);
            inst.setColorAt(i, cTmp);
          }
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.castShadow = cast;
        inst.receiveShadow = cast;
        inst.frustumCulled = false;
        group.add(inst);
        this.layoutInstanced++;
        this.layoutMeshes++;
      });
    }

    // --- v13: formal banded snow poles (reflective stake + amber reflector head + snow collar; 3 instanced draw calls) ---
    const stakes = layout.props.filter((p) => p.kind === 'stake');
    if (stakes.length > 0) {
      const parts = makeSnowPoleParts();
      const poleInst = new THREE.InstancedMesh(parts.poleGeo, parts.poleMat, stakes.length);
      const capInst = new THREE.InstancedMesh(parts.capGeo, parts.capMat, stakes.length);
      const baseInst = new THREE.InstancedMesh(parts.baseGeo, parts.baseMat, stakes.length);
      stakes.forEach((p, i) => {
        const gy = this.groundHeightAt(p.x, p.z);
        const s = p.scale;
        dummy.rotation.set(0, 0, 0);
        dummy.position.set(p.x, gy + 0.72 * s, p.z);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x, gy + 1.5 * s, p.z);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        capInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(p.x, gy + 0.06 * s, p.z);
        dummy.rotation.set(0, i * 1.3, 0);
        dummy.scale.set(0.4 * s, 0.2 * s, 0.4 * s);
        dummy.updateMatrix();
        baseInst.setMatrixAt(i, dummy.matrix);
      });
      dummy.rotation.set(0, 0, 0);
      for (const inst of [poleInst, capInst, baseInst]) {
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = cast;
        inst.receiveShadow = cast;
        inst.frustumCulled = false;
        group.add(inst);
        this.layoutInstanced++;
        this.layoutMeshes++;
      }
    }

    // --- Landmarks (small hand-built groups: arch / cabin / gondola / ...) ---
    layout.landmarks.forEach((lm) => {
      const g = this.buildLandmarkMesh(lm.kind);
      g.position.set(lm.x, this.groundHeightAt(lm.x, lm.z), lm.z);
      g.rotation.y = lm.yaw;
      g.scale.setScalar(lm.scale);
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) this.layoutMeshes++;
      });
      group.add(g);
    });

    this.missionGroup.add(group);
  }

  private buildLandmarkMesh(kind: string): THREE.Group {
    const g = new THREE.Group();
    // v14 P4b: 地标木屋 / 缆车塔 / 路牌改用 Blender 环境 GLB
    if (hasEnvAssets()) {
      const envMap: Record<string, [string, number]> = {
        cabin: ['env_cabin_a', 1.3],
        gondola: ['env_cable_tower', 0.62],
        signpost: ['env_signpost', 1.0],
      };
      const e = envMap[kind];
      if (e) {
        const envG = this.buildEnvStaticGroup(e[0], e[1]);
        if (envG) return envG;
      }
    }
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, emissive = 0) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: emissive ? 0.7 : 0, roughness: 0.72 })
      );
      m.position.set(x, y, z);
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = !this.isSoftwareGl;
      g.add(m);
      return m;
    };
    const cyl = (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, color: number, emissive = 0) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(rt, rb, h, seg),
        new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: emissive ? 0.8 : 0, roughness: 0.65 })
      );
      m.position.set(x, y, z);
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = !this.isSoftwareGl;
      g.add(m);
      return m;
    };
    switch (kind) {
      case 'arch': {
        // v13: reflective banded gate posts + snow-laden crossbar + amber marker lamps
        for (const sx of [-2.6, 2.6]) {
          box(0.52, 0.85, 0.52, sx, 0.42, 0, 0x2b3644);
          box(0.5, 0.7, 0.5, sx, 1.2, 0, 0xf97316, 0x7c2d12);
          box(0.48, 0.55, 0.48, sx, 1.82, 0, 0xeef4fa, 0x223444);
          box(0.46, 0.75, 0.46, sx, 2.48, 0, 0xf97316, 0x7c2d12);
          box(0.42, 0.55, 0.42, sx, 3.1, 0, 0x2b3644);
          cyl(0.12, 0.12, 0.18, 8, sx, 4.66, 0, 0xffb347, 0xff8c1a);
        }
        box(6.0, 0.55, 0.65, 0, 4.3, 0, 0xf59e0b, 0x7c2d12);
        box(6.05, 0.16, 0.7, 0, 4.64, 0, 0xf4f9ff);
        break;
      }
      case 'cabin':
        box(3.4, 2.4, 3.0, 0, 1.2, 0, 0x7c4a2d);
        cyl(0.05, 2.7, 1.7, 4, 0, 3.25, 0, 0xf1f5f9).rotation.y = Math.PI / 4;
        box(0.8, 1.5, 0.1, 0, 0.75, 1.52, 0x3b2416);
        break;
      case 'gondola':
        cyl(0.18, 0.24, 7.2, 6, 0, 3.6, 0, 0x334155);
        box(2.8, 0.24, 0.24, 0.4, 6.9, 0, 0x475569);
        box(1.25, 1.05, 1.25, 1.5, 6.2, 0, 0xef4444, 0x7f1d1d);
        break;
      case 'ice_rink':
        cyl(3.6, 3.6, 0.08, 22, 0, 0.05, 0, 0x7dd3fc, 0x0c4a6e);
        break;
      case 'signpost': {
        // v13: proper winter trail signpost — steel post with snow collar, arrow-shaped ice-blue board,
        // white legend bars, snow cap and an amber reflector
        cyl(0.06, 0.085, 2.25, 8, 0, 1.12, 0, 0x334155);
        const collar = new THREE.Mesh(createSnowLumpGeometry(3), new THREE.MeshStandardMaterial({ color: 0xe8f0f8, roughness: 0.9 }));
        collar.scale.set(0.46, 0.22, 0.46);
        collar.position.set(0, 0.08, 0);
        collar.castShadow = !this.isSoftwareGl;
        collar.receiveShadow = !this.isSoftwareGl;
        g.add(collar);
        const shape = new THREE.Shape();
        shape.moveTo(-0.92, -0.32);
        shape.lineTo(0.6, -0.32);
        shape.lineTo(0.98, 0);
        shape.lineTo(0.6, 0.32);
        shape.lineTo(-0.92, 0.32);
        shape.closePath();
        const board = new THREE.Mesh(
          new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1 }),
          new THREE.MeshStandardMaterial({ color: 0x1c4266, emissive: 0x0b2238, emissiveIntensity: 0.55, roughness: 0.48, metalness: 0.2 })
        );
        board.position.set(0.18, 2.02, -0.045);
        board.castShadow = !this.isSoftwareGl;
        board.receiveShadow = !this.isSoftwareGl;
        g.add(board);
        box(0.64, 0.1, 0.03, -0.18, 2.14, 0.075, 0xf1f5f9, 0x2a3a4a);
        box(0.48, 0.09, 0.03, -0.26, 1.96, 0.075, 0xf1f5f9, 0x2a3a4a);
        box(0.2, 0.16, 0.03, 0.5, 1.98, 0.075, 0xffb347, 0xff8c1a);
        box(1.34, 0.13, 0.22, 0.14, 2.36, 0.0, 0xf4f9ff);
        box(0.15, 0.15, 0.15, 0, 1.35, 0.02, 0xffb347, 0xff8c1a);
        break;
      }
      case 'beacon':
        cyl(0.1, 0.14, 3.2, 6, 0, 1.6, 0, 0x334155);
        cyl(0.34, 0.34, 0.5, 8, 0, 3.35, 0, 0xfbbf24, 0xf59e0b);
        break;
      case 'ruin':
        box(1.6, 1.1, 1.0, -0.9, 0.55, 0, 0x64748b);
        box(1.2, 0.85, 0.9, 0.9, 0.42, 0.3, 0x94a3b8);
        box(1.0, 1.5, 0.8, 0.1, 0.75, -1.1, 0x475569);
        break;
      case 'shrine':
        box(1.6, 0.45, 1.4, 0, 0.22, 0, 0x94a3b8);
        box(0.3, 2.4, 0.3, -1.0, 1.4, 0, 0xdc2626, 0x7f1d1d);
        box(0.3, 2.4, 0.3, 1.0, 1.4, 0, 0xdc2626, 0x7f1d1d);
        box(2.8, 0.32, 0.42, 0, 2.7, 0, 0xdc2626, 0x7f1d1d);
        break;
      case 'cairn':
        cyl(0.55, 0.72, 0.6, 7, 0, 0.3, 0, 0x94a3b8);
        cyl(0.4, 0.52, 0.5, 7, 0, 0.85, 0, 0x64748b);
        cyl(0.24, 0.34, 0.42, 7, 0, 1.3, 0, 0xcbd5e1);
        break;
      case 'radio_mast':
        cyl(0.08, 0.16, 9.0, 5, 0, 4.5, 0, 0x475569);
        box(1.8, 0.14, 0.14, 0, 7.2, 0, 0x94a3b8);
        cyl(0.26, 0.26, 0.36, 8, 0, 9.1, 0, 0xef4444, 0xdc2626);
        break;
      case 'flag_gate': {
        // v13: banded reflective posts + snow-capped crossbar + amber lamps + hanging pennant
        for (const sx of [-2.2, 2.2]) {
          box(0.36, 0.9, 0.36, sx, 0.45, 0, 0x2b3644);
          box(0.34, 0.75, 0.34, sx, 1.3, 0, 0xf97316, 0x7c2d12);
          box(0.32, 0.6, 0.32, sx, 2.0, 0, 0xeef4fa, 0x223444);
          box(0.32, 0.85, 0.32, sx, 2.75, 0, 0xf97316, 0x7c2d12);
          box(0.3, 0.6, 0.3, sx, 3.5, 0, 0x2b3644);
          cyl(0.11, 0.11, 0.17, 8, sx, 4.62, 0, 0xffb347, 0xff8c1a);
        }
        box(4.4, 0.32, 0.4, 0, 4.45, 0, 0xf59e0b, 0x7c2d12);
        box(4.46, 0.13, 0.46, 0, 4.68, 0, 0xf4f9ff);
        box(1.1, 0.65, 0.06, 1.55, 3.8, 0, 0xfbbf24, 0x92400e);
        break;
      }
      default:
        box(1.2, 1.2, 1.2, 0, 0.6, 0, 0x94a3b8);
    }
    return g;
  }

  /**
   * Leave dual tire/track impressions behind any driving vehicle.
   * v9 P5: deeper ruts — wider soft shoulder + darker compressed core (reads clearly on the bright snow).
   */
  public markTireTracks(x: number, z: number, yaw: number, halfTrack: number, width: number, isIce: boolean) {
    if (isIce) return;
    const perpX = Math.cos(yaw);
    const perpZ = -Math.sin(yaw);
    const res = this.canvasRes;
    const rw = Math.max(2.2, (width / this.worldSize) * res * 1.25);
    const ctx = this.groundCtx;
    const shade = this.chapterEnv.snowShadeRgb;

    [-1, 1].forEach((side) => {
      const wx = x + perpX * halfTrack * side;
      const wz = z + perpZ * halfTrack * side;
      const p = this.worldToCanvasF(wx, wz);
      // v11 art: ploughed-up snow ridge on the rut rim (bright pushed lip)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rw * 1.32, 0, Math.PI * 2);
      ctx.fill();
      // soft rut shoulder
      ctx.fillStyle = `rgba(${shade}, 0.36)`;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rw, 0, Math.PI * 2);
      ctx.fill();
      // dark compressed core
      ctx.fillStyle = 'rgba(84, 104, 134, 0.42)';
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rw * 0.55, 0, Math.PI * 2);
      ctx.fill();
      // tread lugs: two small dark notches fore & aft of the contact patch
      const fx = Math.sin(yaw) * width * 0.2;
      const fz = Math.cos(yaw) * width * 0.2;
      ctx.fillStyle = 'rgba(70, 88, 112, 0.30)';
      [-1, 1].forEach((d) => {
        const q = this.worldToCanvasF(wx + fx * d, wz + fz * d);
        ctx.beginPath();
        ctx.arc(q.cx, q.cy, rw * 0.34, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    this.snowTexDirty = true;
  }

  /**
   * Shave & clear snow from the ground texture and measure exact progress in active ClearZones
   */
  public clearSnowAt(x: number, z: number, radiusMeters: number, power = 1.0): number {
    const res = this.canvasRes;
    const p = this.worldToCanvasF(x, z);
    const rp = (radiusMeters / this.worldSize) * res;

    // Don't draw dark asphalt over the frozen lake
    const lx = (x - WORLD_LANDMARKS.lake.x) / WORLD_LANDMARKS.lake.rx;
    const lz = (z - WORLD_LANDMARKS.lake.z) / WORLD_LANDMARKS.lake.rz;
    if (lx * lx + lz * lz > 0.92) {
      const ctx = this.groundCtx;
      const grad = ctx.createRadialGradient(p.cx, p.cy, rp * 0.28, p.cx, p.cy, rp);
      const alpha = Math.min(0.95, 0.65 * power);
      grad.addColorStop(0, `rgba(46, 54, 66, ${alpha})`);
      grad.addColorStop(0.68, `rgba(68, 79, 95, ${alpha * 0.85})`);
      grad.addColorStop(0.88, `rgba(182, 204, 226, ${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(241, 246, 252, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rp, 0, Math.PI * 2);
      ctx.fill();
      this.snowTexDirty = true;
    }

    // Update exact clearance accounting in each ClearZone
    let totalNewlyCleared = 0;
    for (const cz of this.clearZones) {
      const minX = Math.max(0, Math.floor(p.cx - rp));
      const maxX = Math.min(res - 1, Math.ceil(p.cx + rp));
      const minY = Math.max(0, Math.floor(p.cy - rp));
      const maxY = Math.min(res - 1, Math.ceil(p.cy + rp));
      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      if (w <= 0 || h <= 0) continue;

      const img = cz.maskCtx.getImageData(minX, minY, w, h);
      const data = img.data;
      let newly = 0;
      const rSq = rp * rp;
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const dx = minX + px - p.cx;
          const dy = minY + py - p.cy;
          if (dx * dx + dy * dy <= rSq) {
            const idx = (py * w + px) * 4;
            if (data[idx] > 180) {
              data[idx] = 40;
              newly++;
            }
          }
        }
      }
      if (newly > 0) {
        cz.maskCtx.putImageData(img, minX, minY);
        cz.clearedPixels += newly;
        cz.pct = Math.min(100, Math.round((cz.clearedPixels / Math.max(1, cz.totalPixels)) * 100));
        totalNewlyCleared += newly;
      }
    }

    return totalNewlyCleared;
  }

  public flushTextureIfNeeded(dt: number) {
    if (!this.snowTexDirty) return;
    this.texFlushAccum += dt;
    if (this.texFlushAccum >= 0.05) {
      this.groundTexture.needsUpdate = true;
      this.snowTexDirty = false;
      this.texFlushAccum = 0;
    }
  }

  /**
   * Removes all mission-specific props and frees their GPU resources (prevents leaks across missions)
   */
  public clearMission() {
    const stack: THREE.Object3D[] = [...this.missionGroup.children];
    while (stack.length > 0) {
      const obj = stack.pop()!;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
      stack.push(...obj.children);
    }
    this.missionGroup.clear();
    this.activeLayout = null;
    this.layoutGroup = null;
    this.layoutInstanced = 0;
    this.layoutMeshes = 0;
    this.envInstances = 0;
    this.layoutSnowMat = null;
    this.layoutPineMats = null;
    this.mounds = [];
    this.obstacles = [];
    this.strandedVehicles = [];
    this.strandedPeople = [];
    this.cargos = [];
    this.clearZones = [];
    this.missionDeepSnow = [];
    this.winchLine.visible = false;
    this.targetArrow.visible = false;
  }

  /**
   * Loads mission-specific snow depth, mounds, obstacles, stranded vehicles, people, cargo & clear zones
   */
  public loadMission(level: LevelDefinition) {
    // Clear previous mission props (dispose geometries & materials to avoid leaks)
    this.clearMission();
    // v9 P5: resolve chapter env first so the ground repaint, static materials and chapter props all match
    this.applyChapterEnv(resolveChapterEnv(level.chapterId, level.weather));
    this.buildChapterProps(level.chapterId);
    // v11 P3: apply this level's terrain skeleton + route + props/landmarks before repainting the ground
    this.applyLevelLayout(level);
    this.missionDeepSnow = level.deepSnowZones ? level.deepSnowZones.map((z) => ({ ...z })) : [];

    this.paintBaseSnow(level.snowDepthMultiplier);

    // 1. Clear Zones
    (level.clearZones || []).forEach((spec) => {
      const mCanvas = document.createElement('canvas');
      mCanvas.width = this.canvasRes;
      mCanvas.height = this.canvasRes;
      const mCtx = mCanvas.getContext('2d')!;
      mCtx.fillStyle = '#000000';
      mCtx.fillRect(0, 0, this.canvasRes, this.canvasRes);

      const p1 = this.worldToCanvasF(spec.x1, spec.z1);
      const p2 = this.worldToCanvasF(spec.x2, spec.z2);
      mCtx.strokeStyle = '#ffffff';
      mCtx.lineCap = 'round';
      mCtx.lineWidth = (spec.width / this.worldSize) * this.canvasRes;
      mCtx.beginPath();
      mCtx.moveTo(p1.cx, p1.cy);
      mCtx.lineTo(p2.cx, p2.cy);
      mCtx.stroke();

      const data = mCtx.getImageData(0, 0, this.canvasRes, this.canvasRes).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 180) count++;
      }

      // Visual boundary markers along clear zone edges — v13: banded reflective snow poles with amber head + snow collar
      const guideGroup = new THREE.Group();
      const parts = makeSnowPoleParts();
      const steps = 4;
      const dx = spec.x2 - spec.x1;
      const dz = spec.z2 - spec.z1;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const bx = spec.x1 + dx * t;
        const bz = spec.z1 + dz * t;
        [-1, 1].forEach((side) => {
          const px = bx + nx * (spec.width * 0.55) * side;
          const pz = bz + nz * (spec.width * 0.55) * side;
          const gy = this.groundHeightAt(px, pz);
          const pole = new THREE.Mesh(parts.poleGeo, parts.poleMat);
          pole.position.set(px, gy + 0.72, pz);
          pole.castShadow = !this.isSoftwareGl;
          pole.receiveShadow = !this.isSoftwareGl;
          const cap = new THREE.Mesh(parts.capGeo, parts.capMat);
          cap.position.set(px, gy + 1.5, pz);
          const collar = new THREE.Mesh(parts.baseGeo, parts.baseMat);
          collar.scale.set(0.4, 0.2, 0.4);
          collar.position.set(px, gy + 0.06, pz);
          collar.rotation.y = s * 1.7 + side;
          guideGroup.add(pole, cap, collar);
        });
      }
      this.missionGroup.add(guideGroup);

      this.clearZones.push({
        spec,
        totalPixels: count,
        clearedPixels: 0,
        pct: 0,
        guideGroup,
        maskCanvas: mCanvas,
        maskCtx: mCtx,
      });
    });

    // 2. Pushable Snow Mounds
    const moundGeo = createSnowLumpGeometry(3.7);
    (level.mounds || []).forEach((m: MoundSpawnSpec, idx) => {
      const mat = new THREE.MeshStandardMaterial({
        color: m.hardness >= 3 ? 0xdbeafe : 0xf4f9ff,
        roughness: m.hardness >= 3 ? 0.55 : 0.9,
      });
      const mesh = new THREE.Mesh(moundGeo, mat);
      mesh.scale.set(m.radius * 1.2, m.radius * 0.65, m.radius * 1.2);
      mesh.position.set(m.x, this.groundHeightAt(m.x, m.z) + m.radius * 0.25, m.z);
      mesh.castShadow = !this.isSoftwareGl;
      this.missionGroup.add(mesh);

      this.mounds.push({
        id: `mound_${idx}`,
        mesh,
        x: m.x,
        z: m.z,
        radius: m.radius,
        initialRadius: m.radius,
        hardness: m.hardness,
        health: 1.0,
        cleared: false,
      });
    });

    // 3. Road Obstacles (fallen trees, roadblocks, snow walls)
    (level.obstacles || []).forEach((ob) => {
      const g = new THREE.Group();
      const gy = this.groundHeightAt(ob.x, ob.z);
      g.position.set(ob.x, gy, ob.z);
      g.rotation.y = ob.yaw;

      if (ob.kind === 'fallen_tree') {
        const barkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 });
        const cutMat = new THREE.MeshStandardMaterial({ color: 0xd9b382, roughness: 0.8 });
        const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.85 });
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.52, ob.length, 12), barkMat);
        trunk.rotation.z = Math.PI / 2;
        trunk.position.y = 0.55;
        trunk.castShadow = !this.isSoftwareGl;
        g.add(trunk);
        // Pale cut end + root flare
        const cutL = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.06, 12), cutMat);
        cutL.rotation.z = Math.PI / 2;
        cutL.position.set(ob.length / 2, 0.55, 0);
        const cutR = cutL.clone();
        cutR.position.x = -ob.length / 2;
        g.add(cutL, cutR);
        // Broken branch stubs
        [[-0.9, 0.75, 0.5], [0.4, 0.8, -0.55], [1.1, 0.7, 0.35]].forEach(([bx, by, rot]) => {
          const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 1.0, 8), barkMat);
          stub.position.set(bx, by, 0.1);
          stub.rotation.set(0.9, 0, rot);
          g.add(stub);
        });
        // Snow-dusted evergreen crown
        const foliage = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.9, 9), new THREE.MeshStandardMaterial({ color: 0x1e4d33, roughness: 0.85 }));
        foliage.rotation.z = Math.PI / 2;
        foliage.position.set(-ob.length * 0.36, 1.15, 0);
        foliage.castShadow = !this.isSoftwareGl;
        const crownSnow = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.9, 9), snowMat);
        crownSnow.rotation.z = Math.PI / 2;
        crownSnow.position.set(-ob.length * 0.36 - 0.25, 1.38, 0);
        g.add(foliage, crownSnow);
      } else if (ob.kind === 'roadblock') {
        // v14 P4c: 路障改用 Blender env_barricade GLB（按长度并排多块）
        let barGlb = false;
        if (hasEnvAssets() && getEnvParts('env_barricade')) {
          const n = Math.max(2, Math.round(ob.length / 2.1));
          for (let i = 0; i < n; i++) {
            const bg = this.buildEnvStaticGroup('env_barricade', 1.15);
            if (!bg) break;
            bg.position.set(-ob.length / 2 + (i + 0.5) * (ob.length / n), 0, 0);
            bg.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.04;
            g.add(bg);
            barGlb = true;
          }
        }
        if (!barGlb) {
        const barMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xc2410c, emissiveIntensity: 0.35, roughness: 0.5 });
        const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
        const legMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.4 });
        // Striped barrier board: alternating orange / white segments
        const segs = Math.max(4, Math.round(ob.length / 0.9));
        const segW = ob.length / segs;
        for (let i = 0; i < segs; i++) {
          const seg = new THREE.Mesh(rbox(segW * 0.96, 0.42, 0.22, 0.07), i % 2 === 0 ? barMat : whiteMat);
          seg.position.set(-ob.length / 2 + segW * (i + 0.5), 1.05, 0);
          seg.castShadow = !this.isSoftwareGl;
          g.add(seg);
        }
        const lowerBar = new THREE.Mesh(rbox(ob.length, 0.18, 0.16, 0.05), barMat);
        lowerBar.position.y = 0.55;
        g.add(lowerBar);
        [-1, 1].forEach((side) => {
          const leg = new THREE.Mesh(rbox(0.26, 1.25, 0.9, 0.08), legMat);
          leg.position.set(side * (ob.length * 0.38), 0.62, 0);
          g.add(leg);
          const lamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 10, 8),
            new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 2.2 })
          );
          lamp.position.set(side * (ob.length * 0.38), 1.38, 0);
          g.add(lamp);
        });
        }
      } else {
        // Wind-packed snow wall: cluster of lumpy snow blobs
        const snowMat = new THREE.MeshStandardMaterial({ color: 0xe8f2fd, roughness: 0.7 });
        const lumpGeo = createSnowLumpGeometry(5.1);
        const blobs = Math.max(3, Math.round(ob.length / 1.5));
        for (let i = 0; i < blobs; i++) {
          const t = blobs === 1 ? 0.5 : i / (blobs - 1);
          const bx = (t - 0.5) * (ob.length - 1.0);
          const lump = new THREE.Mesh(lumpGeo, snowMat);
          const s = 1.05 + ((i * 53) % 5) * 0.09;
          lump.scale.set(s * 1.05, 0.95 * s, 0.95 * s);
          lump.position.set(bx, 0.62 * s, ((i % 3) - 1) * 0.35);
          lump.rotation.y = i * 1.7;
          lump.castShadow = !this.isSoftwareGl;
          g.add(lump);
        }
        const topLump = new THREE.Mesh(lumpGeo, new THREE.MeshStandardMaterial({ color: 0xf6faff, roughness: 0.8 }));
        topLump.scale.set(ob.length * 0.32, 0.55, 0.9);
        topLump.position.y = 1.3;
        g.add(topLump);
      }

      // Amber warning ring on ground
      const warnRing = this.createGroundRing(ob.length * 0.58, 0xf97316);
      warnRing.position.y = 0.08;
      g.add(warnRing);

      this.missionGroup.add(g);
      this.obstacles.push({
        id: ob.id,
        label: ob.label,
        kind: ob.kind,
        group: g,
        x: ob.x,
        z: ob.z,
        yaw: ob.yaw,
        radius: ob.length * 0.42,
        requiredClearTime: ob.requiredClearTime,
        progress: 0,
        cleared: false,
      });
    });

    // 4. Stranded Vehicles
    (level.strandedVehicles || []).forEach((sv) => {
      const { group, hazardLights, body, wheels, snowBanks } = createStrandedVehicleMesh(sv.kind, sv.color);
      const gy = this.groundHeightAt(sv.x, sv.z);
      group.position.set(sv.x, gy, sv.z);
      group.rotation.y = sv.yaw;
      group.rotation.z = 0.1 * sv.stuckDepth; // tilted slightly in snowdrift
      this.missionGroup.add(group);

      const safeRing = this.createBeaconZone(sv.safeX, sv.safeZ, sv.safeRadius, 0x22c55e);
      safeRing.visible = false; // highlighted once winch attaches or near
      this.missionGroup.add(safeRing);

      // v13: blizzard/high-fog readability — amber rescue beacon column + additive halo (fog-exempt) + slim ground ring
      const beaconBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.34, 17, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      beaconBeam.position.y = 8.5;
      group.add(beaconBeam);
      const beaconHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getBeaconHaloTexture(),
          color: 0xffc46b,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          fog: false,
          blending: THREE.AdditiveBlending,
        })
      );
      beaconHalo.scale.set(4.6, 4.6, 1);
      beaconHalo.position.set(0, 2.5, 0);
      group.add(beaconHalo);
      const ringR = Math.max(2.1, sv.safeRadius * 0.5);
      const beaconRing = new THREE.Mesh(
        new THREE.RingGeometry(ringR * 0.94, ringR, 40),
        new THREE.MeshBasicMaterial({ color: 0xffb347, side: THREE.DoubleSide, transparent: true, opacity: 0.46, depthWrite: false })
      );
      beaconRing.rotation.x = -Math.PI / 2;
      beaconRing.position.y = 0.16;
      group.add(beaconRing);

      this.strandedVehicles.push({
        id: sv.id,
        label: sv.label,
        kind: sv.kind,
        group,
        hazardLights,
        safeRing,
        beaconBeam,
        beaconHalo,
        beaconRing,
        x: sv.x,
        z: sv.z,
        vx: 0,
        vz: 0,
        yaw: sv.yaw,
        safeX: sv.safeX,
        safeZ: sv.safeZ,
        safeRadius: sv.safeRadius,
        weight: sv.weight,
        stuckDepth: sv.stuckDepth,
        rescued: false,
        body,
        wheels,
        snowBanks,
        wheelSpin: 0,
        pullTension: 0,
        steerTow: 0,
      });
    });

    // 5. Stranded People (v9 P3: skinned GLB character when loaded, procedural fallback otherwise)
    (level.strandedPeople || []).forEach((sp) => {
      let group: THREE.Group;
      let leftArm: THREE.Mesh | null = null;
      let rightArm: THREE.Mesh | null = null;
      let animator: RescueAnimator | null = null;
      const glb = hasModel('characters/stranded_person') ? cloneSkinned('characters/stranded_person') : null;
      const clips = getModelAnimations('characters/stranded_person');
      if (glb && clips.length > 0) {
        group = new THREE.Group();
        glb.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const cloned = mats.map((m) => {
            const c = m.clone();
            if (c.name === 'coat' && c instanceof THREE.MeshStandardMaterial) c.color.set(sp.jacketColor);
            return c;
          });
          mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
        });
        group.add(glb);
        animator = new RescueAnimator(glb, clips);
      } else {
        const built = createStrandedPersonMesh(sp.jacketColor);
        group = built.group;
        leftArm = built.leftArm;
        rightArm = built.rightArm;
      }
      group.position.set(sp.x, this.groundHeightAt(sp.x, sp.z), sp.z);
      const beaconRing = this.createGroundRing(2.8, 0xf43f5e);
      beaconRing.position.y = 0.12;
      group.add(beaconRing);
      // Tall soft rescue flare beam (v15 P9: fog-exempt + additive halo so stranded people stay readable in a blizzard)
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.5, 14, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, fog: false })
      );
      beam.position.y = 7;
      group.add(beam);
      const flare = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: getBeaconHaloTexture(),
          color: 0xff8fa3,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          fog: false,
          blending: THREE.AdditiveBlending,
        })
      );
      flare.scale.set(3.2, 3.2, 1);
      flare.position.set(0, 2.2, 0);
      group.add(flare);

      this.missionGroup.add(group);

      const safeRing = this.createBeaconZone(sp.safeX, sp.safeZ, sp.safeRadius, 0x22c55e);
      safeRing.visible = false;
      this.missionGroup.add(safeRing);

      this.strandedPeople.push({
        id: sp.id,
        label: sp.label,
        group,
        leftArm,
        rightArm,
        animator,
        beaconRing,
        safeRing,
        x: sp.x,
        z: sp.z,
        safeX: sp.safeX,
        safeZ: sp.safeZ,
        safeRadius: sp.safeRadius,
        state: 'waiting',
        severity: sp.severity === 'severe' ? 'severe' : 'light',
        treatment: 0,
      });
    });

    // 6. Cargo Tasks
    (level.cargos || []).forEach((c) => {
      const pickupGroup = this.createBeaconZone(c.pickupX, c.pickupZ, c.radius, 0xf59e0b);
      // v14 P4d: 物资箱改用 Blender env_crate GLB
      const glbCrate = hasEnvAssets() ? this.buildEnvStaticGroup('env_crate', 1.8) : null;
      if (glbCrate) {
        pickupGroup.add(glbCrate);
      } else {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 1.2, 1.5),
          new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 })
        );
        crate.position.y = 0.7;
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(1.54, 0.22, 1.54),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 })
        );
        crate.add(stripe);
        pickupGroup.add(crate);
      }
      this.missionGroup.add(pickupGroup);

      const dropoffRing = this.createBeaconZone(c.dropoffX, c.dropoffZ, c.radius, 0x22c55e);
      dropoffRing.visible = false;
      this.missionGroup.add(dropoffRing);

      this.cargos.push({
        id: c.id,
        label: c.label,
        pickupGroup,
        dropoffRing,
        pickupX: c.pickupX,
        pickupZ: c.pickupZ,
        dropoffX: c.dropoffX,
        dropoffZ: c.dropoffZ,
        radius: c.radius,
        state: 'waiting',
      });
    });
  }

  private createGroundRing(radius: number, colorHex: number): THREE.Mesh {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.84, radius, 28),
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.82 })
    );
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  }

  private createBeaconZone(x: number, z: number, radius: number, colorHex: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, this.groundHeightAt(x, z), z);
    const ring = this.createGroundRing(radius, colorHex);
    ring.position.y = 0.14;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.3, radius * 0.65, 11, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    beam.position.y = 5.5;
    g.add(ring, beam);
    return g;
  }

  public updateWinchVisual(
    visible: boolean,
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toY: number,
    toZ: number,
    tension: number
  ) {
    this.winchLine.visible = visible;
    if (!visible) {
      this.prevWinchTension = 0;
      return;
    }
    // v9 P4: a sudden tension collapse (load breaks free / drum slackens) whips the cable — remember the drop
    const drop = this.prevWinchTension - tension;
    if (drop > 0.28) this.winchWhip = Math.min(1, this.winchWhip + drop * 1.25);
    this.prevWinchTension = tension;

    const attr = this.winchLine.geometry.attributes.position as THREE.BufferAttribute;
    // Taut under load → almost straight; slack → deep catenary. (P4: non-linear, tension-driven)
    const sag = 0.05 + Math.pow(1 - THREE.MathUtils.clamp(tension, 0, 1), 1.55) * 1.45;
    const whip = this.winchWhip;
    const shake = tension * 0.028;
    for (let i = 0; i <= this.winchSegments; i++) {
      const t = i / this.winchSegments;
      let x = fromX + (toX - fromX) * t;
      const z = fromZ + (toZ - fromZ) * t;
      let y = fromY + (toY - fromY) * t - Math.sin(t * Math.PI) * sag;
      if (shake > 0.001) y += Math.sin(this.animClock * 55 + t * 9) * shake * Math.sin(t * Math.PI);
      if (whip > 0.01) {
        // decaying transverse S-wave travelling along the rope after a release / slack event
        const wave = Math.sin(t * Math.PI * 2) * Math.sin(this.animClock * 34) * 0.55 * whip * Math.sin(t * Math.PI);
        y += wave * 0.6;
        x += wave * 0.25;
      }
      attr.setXYZ(i, x, Math.max(this.groundHeightAt(x, z) + 0.15, y), z);
    }
    attr.needsUpdate = true;

    if (tension > 0.78) this.winchMat.color.setHex(0xef4444);
    else if (tension > 0.45) this.winchMat.color.setHex(0xf59e0b);
    else this.winchMat.color.setHex(0x38bdf8);
  }

  public updateAnimations(timeSec: number, dt = 0.016) {
    this.animClock = timeSec;
    if (this.winchWhip > 0) this.winchWhip = Math.max(0, this.winchWhip - dt * 2.6);
    // v9 P5: chapter props — flags flap in the chapter wind, braziers flicker
    if (this.chapterFlags.length > 0 || this.chapterFlames.length > 0) this.animateChapterProps(timeSec);
    // Blink hazard lights on stranded vehicles + v9 P4 towed-vehicle dynamics (all from real physics state)
    const blinkOn = Math.floor(timeSec * 3.2) % 2 === 0;
    for (const sv of this.strandedVehicles) {
      if (sv.rescued) {
        if (sv.beaconBeam) sv.beaconBeam.visible = false;
        if (sv.beaconHalo) sv.beaconHalo.visible = false;
        if (sv.beaconRing) sv.beaconRing.visible = false;
        continue;
      }
      sv.hazardLights.forEach((hl) => {
        const mat = hl.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = blinkOn ? 2.5 : 0.15;
      });
      // v13: amber rescue beacon pulses in sync with the hazard strobe so the target reads through blizzard fog
      const haloPulse = blinkOn ? 1 : 0.6;
      if (sv.beaconHalo) {
        const hs = 3.4 * (0.92 + 0.12 * Math.sin(timeSec * 6.4 + sv.x));
        sv.beaconHalo.scale.set(hs, hs, 1);
        (sv.beaconHalo.material as THREE.SpriteMaterial).opacity = 0.92 * haloPulse;
      }
      if (sv.beaconBeam) (sv.beaconBeam.material as THREE.MeshBasicMaterial).opacity = 0.15 * haloPulse;
      if (sv.beaconRing) {
        sv.beaconRing.rotation.z = timeSec * 0.8;
        sv.beaconRing.scale.setScalar(1 + Math.sin(timeSec * 4 + sv.z) * 0.06);
      }
      sv.safeRing.rotation.y = timeSec * 0.6;

      // --- v9 P4 towed / stranded vehicle dynamics
      const vFwd = sv.vx * Math.sin(sv.yaw) + sv.vz * Math.cos(sv.yaw); // longitudinal speed along its own heading
      const spd = Math.hypot(sv.vx, sv.vz);
      const tension = sv.pullTension ?? 0;
      if (tension < 0.001) sv.pullTension = 0;
      // wheels roll with the real ground speed (wheel radius 0.4); front wheels steer toward the pull
      if (sv.wheels && sv.wheels.length) {
        sv.wheelSpin = (sv.wheelSpin ?? 0) + (vFwd / 0.4) * dt;
        for (let i = 0; i < sv.wheels.length; i++) {
          sv.wheels[i].rotation.x = sv.wheelSpin ?? 0;
          // only the front axle steers toward the pull direction
          const steerTarget = sv.wheels[i].position.z > 0 ? (sv.steerTow ?? 0) : 0;
          sv.wheels[i].rotation.y = THREE.MathUtils.damp(sv.wheels[i].rotation.y, steerTarget, 6, dt);
        }
      }
      // chassis: front lifts under line load, rocks as it fights the snowdrift, sinks with stuckDepth
      if (sv.body) {
        const k = sv.stuckDepth;
        const rock = Math.sin(timeSec * 7.3 + sv.x * 0.1) * 0.018 * k * (tension > 0.05 ? 1 : 0.35);
        const sink = 0.10 * k;
        const bob = (sv.wheelSpin !== undefined ? Math.abs(Math.sin(sv.wheelSpin * 2.1)) * 0.02 * Math.min(1, spd / 2) : 0);
        const targetPitch = -tension * 0.06 + rock; // nose-up lift while the winch pulls the front hook
        sv.body.rotation.x = THREE.MathUtils.damp(sv.body.rotation.x, targetPitch, 7, dt);
        sv.body.rotation.z = THREE.MathUtils.damp(sv.body.rotation.z, Math.sin(timeSec * 5.1) * 0.012 * k, 5, dt) + bob * 0.15;
        sv.body.position.y = THREE.MathUtils.damp(sv.body.position.y, -sink + bob, 6, dt);
      }
      // packed snowbank around the wheels shrinks as the vehicle is pulled free
      if (sv.snowBanks) {
        for (const bank of sv.snowBanks) {
          const bs = bank.userData.baseScale as [number, number, number] | undefined;
          if (!bs) continue;
          const k = sv.stuckDepth;
          bank.scale.set(bs[0] * (0.55 + 0.45 * k), bs[1] * (0.3 + 0.7 * k), bs[2] * (0.5 + 0.5 * k));
          bank.visible = k > 0.12;
        }
      }
      // drift tilt follows stuckDepth (sim also writes this while hooked; kept in sync for free-standing cars)
      sv.group.rotation.z = 0.1 * sv.stuckDepth;
    }

    // Stranded people: skeletal GLB clips driven by their REAL rescue state (or legacy arm wave fallback)
    this.strandedPeople.forEach((sp, idx) => {
      if (sp.animator) {
        if (sp.state === 'waiting') {
          const vstate = sp.severity === 'severe' ? 'waiting_severe' : 'waiting_mild';
          const phase = (timeSec + idx * 1.7) % 7;
          const clip = pickStrandedClip(vstate, { shiver: sp.severity !== 'severe' && phase >= 4.5 });
          sp.animator.play(clip, sp.severity === 'severe' ? 0.3 : 0.25);
        } else if (sp.state === 'following') {
          sp.animator.play(pickStrandedClip(sp.carried ? 'carried' : 'following'), 0.2);
          if (!sp.carried) sp.animator.syncLocomotion(3.6);
        } else if (sp.state === 'aboard' || sp.state === 'rescued') {
          sp.animator.play(null, 0);
        }
        sp.animator.update(dt);
      } else if (sp.state === 'waiting' && sp.leftArm && sp.rightArm) {
        sp.leftArm.rotation.z = 2.4 + Math.sin(timeSec * 7) * 0.35;
        sp.rightArm.rotation.z = -2.4 - Math.sin(timeSec * 7) * 0.35;
      }
      if (sp.state === 'waiting') sp.beaconRing.scale.setScalar(1 + Math.sin(timeSec * 4) * 0.08);
    });

    // Gently spin pickup rings
    for (const c of this.cargos) {
      if (c.state === 'waiting') c.pickupGroup.rotation.y = timeSec * 0.5;
      if (c.state === 'loaded') c.dropoffRing.rotation.y = timeSec * 0.6;
    }

    // Subtle rotation on base ring
    this.serviceRings.forEach((r, i) => {
      r.rotation.z = timeSec * (i % 2 === 0 ? 0.35 : -0.35);
    });

    // Live clock tower hands
    const minuteAngle = -timeSec * 0.35;
    const hourAngle = -timeSec * 0.03;
    this.clockHands.forEach((h) => {
      h.children[0].rotation.z = hourAngle;
      h.children[1].rotation.z = minuteAngle;
    });  }

  // ============ STATIC WORLD LANDMARKS ============

  private buildFrozenLake() {
    const lakeMat = new THREE.MeshPhysicalMaterial({
      color: this.chapterEnv.iceColor,
      roughness: this.chapterEnv.iceRoughness,
      metalness: 0.18,
      clearcoat: 1.0,
      transparent: true,
      opacity: this.chapterEnv.iceOpacity,
    });
    this.lakeMat = lakeMat;
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 40), lakeMat);
    lake.rotation.x = -Math.PI / 2;
    lake.scale.set(WORLD_LANDMARKS.lake.rx, WORLD_LANDMARKS.lake.rz, 1);
    lake.position.set(WORLD_LANDMARKS.lake.x, 0.02, WORLD_LANDMARKS.lake.z);
    this.group.add(lake);

    // Wind-scoured frost streaks on the ice (reads as frozen Lake texture)
    const streakMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2, depthWrite: false });
    for (let i = 0; i < 9; i++) {
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), streakMat);
      const a = (i / 9) * Math.PI * 2 + 0.4;
      const rr = 0.35 + (i % 3) * 0.2;
      streak.rotation.x = -Math.PI / 2;
      streak.rotation.z = a * 1.3;
      streak.scale.set(4.5 + (i % 4) * 2.2, 0.45 + (i % 2) * 0.3, 1);
      streak.position.set(
        WORLD_LANDMARKS.lake.x + Math.cos(a) * rr * WORLD_LANDMARKS.lake.rx,
        0.035,
        WORLD_LANDMARKS.lake.z + Math.sin(a) * rr * WORLD_LANDMARKS.lake.rz
      );
      this.group.add(streak);
    }

    // Subtle snowy edge rim
    const rimMat = new THREE.MeshStandardMaterial({ color: this.chapterEnv.lakeRim, roughness: 0.78 });
    this.lakeRimMat = rimMat;
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.06, 40), rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.scale.set(WORLD_LANDMARKS.lake.rx, WORLD_LANDMARKS.lake.rz, 1);
    rim.position.set(WORLD_LANDMARKS.lake.x, 0.04, WORLD_LANDMARKS.lake.z);
    this.group.add(rim);
  }

  private buildRescueBase() {
    const g = new THREE.Group();
    const { x, z } = WORLD_LANDMARKS.base;
    g.position.set(x, 0, z);
    const cast = !this.isSoftwareGl;

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.68 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c2a0d, roughness: 0.8 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.82 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.8 });
    const warmGlow = new THREE.MeshStandardMaterial({ color: 0xffe29a, emissive: 0xffb020, emissiveIntensity: 1.5 });

    // Main lodge hall
    const lodge = new THREE.Mesh(rbox(11.4, 5.0, 8.2, 0.35, 3), woodMat);
    lodge.position.set(-2, 2.5, 5.5);
    lodge.castShadow = cast;
    lodge.receiveShadow = cast;
    g.add(lodge);

    // Timber corner beams
    [[-7.55, 1.45], [3.55, 1.45], [-7.55, 9.55], [3.55, 9.55]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(rbox(0.42, 5.1, 0.42, 0.1), darkWoodMat);
      post.position.set(px, 2.55, pz);
      g.add(post);
    });

    // Gable roof: two sloped slabs each carrying a rounded snow blanket
    const roofSlabGeo = rbox(6.9, 0.36, 9.6, 0.14);
    [-1, 1].forEach((side) => {
      const slab = new THREE.Mesh(roofSlabGeo, new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.72 }));
      slab.position.set(-2 + side * 2.95, 5.95, 5.5);
      slab.rotation.z = side * -0.52;
      slab.castShadow = cast;
      const snowCap = new THREE.Mesh(rbox(7.05, 0.3, 9.8, 0.14), snowMat);
      snowCap.position.set(0, 0.3, 0);
      slab.add(snowCap);
      g.add(slab);
    });
    const ridge = new THREE.Mesh(rbox(0.85, 0.42, 9.95, 0.2), snowMat);
    ridge.position.set(-2, 7.68, 5.5);
    g.add(ridge);

    // Front gable triangle fill
    const tri = new THREE.Shape();
    tri.moveTo(-5.85, 0);
    tri.lineTo(5.85, 0);
    tri.lineTo(0, 2.95);
    tri.closePath();
    const gable = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false }), woodMat);
    gable.position.set(-2, 5.0, 1.35);
    g.add(gable);

    // Big slatted garage door + hazard strip
    const door = new THREE.Mesh(rbox(4.7, 3.7, 0.34, 0.1), steelMat);
    door.position.set(-2, 1.9, 1.32);
    g.add(door);
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(rbox(4.45, 0.12, 0.06, 0.04), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.6 }));
      slat.position.set(-2, 0.65 + i * 0.82, 1.15);
      g.add(slat);
    }
    const hazard = new THREE.Mesh(rbox(4.7, 0.24, 0.36, 0.06), new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.7 }));
    hazard.position.set(-2, 0.3, 1.3);
    g.add(hazard);

    // Glowing "RESCUE" sign board + snow hood
    const sign = new THREE.Mesh(rbox(7.4, 1.0, 0.34, 0.16), glowMat);
    sign.position.set(-2, 4.55, 1.22);
    g.add(sign);
    const signFrame = new THREE.Mesh(rbox(7.9, 1.35, 0.22, 0.16), steelMat);
    signFrame.position.set(-2, 4.55, 1.3);
    g.add(signFrame);
    const signSnow = new THREE.Mesh(rbox(8.0, 0.26, 0.6, 0.12), snowMat);
    signSnow.position.set(-2, 5.3, 1.25);
    g.add(signSnow);

    // Side windows
    [[5.75, 2.9], [5.75, 6.2], [-9.75, 2.9], [-9.75, 6.2]].forEach(([wx, wz]) => {
      const frame = new THREE.Mesh(rbox(0.22, 1.45, 1.55, 0.08), darkWoodMat);
      frame.position.set(wx, 3.1, wz);
      const glassM = new THREE.Mesh(rbox(0.1, 1.12, 1.2, 0.05), warmGlow);
      glassM.position.set(wx + (wx > 0 ? 0.07 : -0.07), 3.1, wz);
      g.add(frame, glassM);
    });

    // Roof antenna mast with red aviation beacon
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.2, 8), steelMat);
    mast.position.set(0.8, 9.1, 7.2);
    const mastBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2 })
    );
    mastBeacon.position.set(0.8, 10.8, 7.2);
    g.add(mast, mastBeacon);

    // Rescue dropoff pad ring with landing "H"
    const ring = this.createGroundRing(5.5, 0x38bdf8);
    ring.position.set(3.2, 0.08, -2.5);
    this.serviceRings.push(ring);
    g.add(ring);
    const padMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75, depthWrite: false });
    [-0.95, 0.95].forEach((dx) => {
      const leg = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 2.4), padMat);
      leg.rotation.x = -Math.PI / 2;
      leg.position.set(3.2 + dx, 0.07, -2.5);
      g.add(leg);
    });
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.42), padMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(3.2, 0.07, -2.5);
    g.add(bar);

    // Orange/white bollards around apron edge
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const bx = 3.2 + Math.cos(a) * 5.05;
      const bz = -2.5 + Math.sin(a) * 5.05;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.95, 10), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 }));
      post.position.set(bx, 0.48, bz);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), snowMat);
      cap.position.set(bx, 1.02, bz);
      g.add(post, cap);
    }

    this.group.add(g);
    this.staticObstacles.push({ x: x - 2, z: z + 5.5, radius: 6, halfW: 5.8, halfD: 4.3, isBox: true });
  }
  private buildTownBuildings() {
    const chalets = [
      { x: -24, z: -12, rot: 0.05, sc: 0.95 },
      { x: 24, z: -12, rot: -0.08, sc: 1.0 },
      { x: 34, z: -20, rot: -0.25, sc: 0.9 },
      { x: -26, z: 14, rot: 0.1, sc: 0.92 },
      { x: 26, z: 10, rot: -0.1, sc: 0.9 },
    ];
    chalets.forEach((c) => {
      const m = this.createChalet(c.sc);
      m.position.set(c.x, this.groundHeightAt(c.x, c.z), c.z);
      m.rotation.y = c.rot;
      this.group.add(m);
      this.staticObstacles.push({
        x: c.x,
        z: c.z,
        radius: 4.5 * c.sc,
        halfW: 3.9 * c.sc,
        halfD: 3.4 * c.sc,
        isBox: true,
      });
      this.chimneys.push(new THREE.Vector3(c.x + 1.5 * c.sc, 5.4 * c.sc, c.z + 1.0 * c.sc));
    });
  }

  private createChalet(sc: number): THREE.Group {
    const g = new THREE.Group();
    // v14 P4b: 城镇木屋改用 Blender env_cabin_a GLB
    if (hasEnvAssets()) {
      const envG = this.buildEnvStaticGroup('env_cabin_a', sc * 1.12);
      if (envG) return envG;
    }
    const cast = !this.isSoftwareGl;
    const stone = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a552f, roughness: 0.74 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 0.82 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.8 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xff9f1c, emissiveIntensity: 1.6 });
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 });

    // Stone plinth + rounded timber body
    const base = new THREE.Mesh(rbox(7.4 * sc, 1.05 * sc, 6.4 * sc, 0.2 * sc), stone);
    base.position.y = 0.52 * sc;
    const body = new THREE.Mesh(rbox(6.8 * sc, 3.0 * sc, 5.8 * sc, 0.28 * sc), wood);
    body.position.y = 2.5 * sc;
    body.castShadow = cast;
    body.receiveShadow = cast;
    g.add(base, body);

    // Corner log posts
    [[-3.3, 2.8], [3.3, 2.8], [-3.3, -2.8], [3.3, -2.8]].forEach(([px, pz]) => {
      const post = new THREE.Mesh(rbox(0.32 * sc, 3.15 * sc, 0.32 * sc, 0.08 * sc), darkWood);
      post.position.set(px * sc, 2.52 * sc, pz * sc);
      g.add(post);
    });

    // Gable wood infill front & back
    const tri = new THREE.Shape();
    tri.moveTo(-3.35 * sc, 0);
    tri.lineTo(3.35 * sc, 0);
    tri.lineTo(0, 1.95 * sc);
    tri.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(tri, { depth: 5.5 * sc, bevelEnabled: false });
    gableGeo.translate(0, 0, -2.75 * sc);
    const gable = new THREE.Mesh(gableGeo, wood);
    gable.position.y = 3.98 * sc;
    g.add(gable);

    // Sloped roof slabs, each topped with a thick pillowy snow blanket
    const slabGeo = rbox(4.45 * sc, 0.32 * sc, 6.9 * sc, 0.1 * sc);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x6b2f14, roughness: 0.76 });
    [-1, 1].forEach((side) => {
      const slab = new THREE.Mesh(slabGeo, roofMat);
      slab.position.set(side * 1.82 * sc, 4.66 * sc, 0);
      slab.rotation.z = side * -0.565;
      slab.castShadow = cast;
      const blanket = new THREE.Mesh(rbox(4.55 * sc, 0.3 * sc, 7.08 * sc, 0.14 * sc), snow);
      blanket.position.y = 0.27 * sc;
      slab.add(blanket);
      g.add(slab);
    });
    const ridge = new THREE.Mesh(rbox(0.72 * sc, 0.34 * sc, 7.2 * sc, 0.16 * sc), snow);
    ridge.position.y = 5.86 * sc;
    g.add(ridge);

    // Windows with frames, glowing panes & shutters
    const addWindow = (wx: number, wy: number, wz: number) => {
      const frame = new THREE.Mesh(rbox(1.22 * sc, 1.32 * sc, 0.16 * sc, 0.06 * sc), darkWood);
      frame.position.set(wx * sc, wy * sc, wz * sc);
      const pane = new THREE.Mesh(rbox(0.96 * sc, 1.06 * sc, 0.14 * sc, 0.05 * sc), glow);
      pane.position.set(wx * sc, wy * sc, wz * sc + (wz > 0 ? 0.05 : -0.05) * sc);
      const sill = new THREE.Mesh(rbox(1.45 * sc, 0.14 * sc, 0.3 * sc, 0.05 * sc), snow);
      sill.position.set(wx * sc, (wy - 0.72) * sc, wz * sc);
      g.add(frame, pane, sill);
    };
    [[-1.85, 2.6, 2.92], [1.85, 2.6, 2.92], [-1.85, 2.6, -2.92], [1.85, 2.6, -2.92]].forEach(([wx, wy, wz]) => addWindow(wx, wy, wz));
    // Attic round window
    const attic = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * sc, 0.42 * sc, 0.14 * sc, 16), glow);
    attic.rotation.x = Math.PI / 2;
    attic.position.set(0, 4.62 * sc, 2.78 * sc);
    g.add(attic);

    // Shutters on the front windows
    [-1.85, 1.85].forEach((wx) => {
      [-0.82, 0.82].forEach((dx) => {
        const sh = new THREE.Mesh(rbox(0.34 * sc, 1.2 * sc, 0.1 * sc, 0.04 * sc), shutterMat);
        sh.position.set((wx + dx) * sc, 2.6 * sc, 2.9 * sc);
        g.add(sh);
      });
    });

    // Door + brass knob + snow step
    const door = new THREE.Mesh(rbox(0.95 * sc, 1.75 * sc, 0.16 * sc, 0.07 * sc), darkWood);
    door.position.set(0, 1.6 * sc, 2.92 * sc);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.07 * sc, 8, 8), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.3 }));
    knob.position.set(0.3 * sc, 1.55 * sc, 3.02 * sc);
    g.add(door, knob);

    // Chimney with snow-capped crown
    const chim = new THREE.Mesh(rbox(0.95 * sc, 3.3 * sc, 0.95 * sc, 0.1 * sc), stone);
    chim.position.set(1.55 * sc, 4.4 * sc, 0.9 * sc);
    chim.castShadow = cast;
    const chimCap = new THREE.Mesh(rbox(1.2 * sc, 0.26 * sc, 1.2 * sc, 0.1 * sc), stone);
    chimCap.position.set(1.55 * sc, 6.1 * sc, 0.9 * sc);
    const chimSnow = new THREE.Mesh(new THREE.SphereGeometry(0.62 * sc, 10, 7), snow);
    chimSnow.scale.set(1, 0.42, 1);
    chimSnow.position.set(1.55 * sc, 6.32 * sc, 0.9 * sc);
    g.add(chim, chimCap, chimSnow);

    // Soft snow drifts tucked around the plinth
    const driftGeo = createSnowLumpGeometry(2.3);
    [[-3.4, 2.9, 1.15], [3.5, 2.6, 0.95], [3.1, -3.0, 1.05], [-3.0, -3.0, 0.85]].forEach(([dx, dz, ds], i) => {
      const drift = new THREE.Mesh(driftGeo, snow);
      drift.scale.set(ds * sc, 0.42 * sc * ds, ds * 0.8 * sc);
      drift.position.set(dx * sc, 0.16 * sc, dz * sc);
      drift.rotation.y = i * 1.3;
      g.add(drift);
    });

    // v11 art — horizontal log seams on the timber walls (reads as stacked logs, not a smooth box)
    [1.72, 2.38, 3.02].forEach((ly) => {
      const band = new THREE.Mesh(rbox(6.9 * sc, 0.09 * sc, 5.9 * sc, 0.03 * sc), darkWood);
      band.position.y = ly * sc;
      g.add(band);
    });

    // v11 art — thick snow lip along the front eave + hanging icicles
    const eaveSnow = new THREE.Mesh(rbox(7.6 * sc, 0.2 * sc, 0.42 * sc, 0.08 * sc), snow);
    eaveSnow.position.set(0, 3.86 * sc, 3.02 * sc);
    g.add(eaveSnow);
    const icicleGeo = new THREE.ConeGeometry(0.055 * sc, 0.46 * sc, 5);
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xd6f1ff, roughness: 0.22, metalness: 0.1, transparent: true, opacity: 0.86 });
    for (let i = 0; i < 7; i++) {
      const ic = new THREE.Mesh(icicleGeo, iceMat);
      ic.rotation.x = Math.PI;
      ic.position.set((-2.85 + i * 0.95) * sc, 3.64 * sc - (i % 2) * 0.07 * sc, 3.14 * sc);
      g.add(ic);
    }

    // v11 art — warm porch lantern beside the door
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.11 * sc, 8, 6), glow);
    lantern.position.set(-0.78 * sc, 2.28 * sc, 3.02 * sc);
    g.add(lantern);

    // v11 art — every part of the chalet now casts & receives sun shadow (base, roof slabs, gable, drifts…)
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = cast;
        m.receiveShadow = cast;
      }
    });

    return g;
  }
  private buildClockTower() {
    const g = new THREE.Group();
    g.position.set(0, this.groundHeightAt(0, -34), -34);
    const cast = !this.isSoftwareGl;
    const stone = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5c3826, roughness: 0.78 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x7c4a2e, roughness: 0.72 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.82 });
    const clockMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfcd34d, emissiveIntensity: 1.4 });
    const handMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });

    const base = new THREE.Mesh(rbox(6.0, 3.4, 6.0, 0.3), stone);
    base.position.y = 1.7;
    base.castShadow = cast;
    const shaft = new THREE.Mesh(rbox(4.5, 9.2, 4.5, 0.32), wood);
    shaft.position.y = 7.9;
    shaft.castShadow = cast;
    g.add(base, shaft);

    // Decorative timber bands
    [3.55, 7.2, 12.3].forEach((y) => {
      const band = new THREE.Mesh(rbox(4.95, 0.42, 4.95, 0.12), trim);
      band.position.y = y;
      g.add(band);
    });

    // Clock faces on all four sides with live spinning hands
    const faceGeo = new THREE.CylinderGeometry(1.12, 1.12, 0.22, 24);
    const rimGeo = new THREE.TorusGeometry(1.16, 0.09, 8, 24);
    for (let i = 0; i < 4; i++) {
      const faceGroup = new THREE.Group();
      faceGroup.rotation.y = (i * Math.PI) / 2;
      const face = new THREE.Mesh(faceGeo, clockMat);
      face.rotation.x = Math.PI / 2;
      face.position.set(0, 10.5, 2.3);
      const rim = new THREE.Mesh(rimGeo, trim);
      rim.position.set(0, 10.5, 2.4);
      faceGroup.add(face, rim);

      const hands = new THREE.Group();
      hands.position.set(0, 10.5, 2.46);
      const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.06), handMat);
      hourHand.position.y = 0.24;
      const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.9, 0.06), handMat);
      minuteHand.position.y = 0.38;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 10), trim);
      hub.rotation.x = Math.PI / 2;
      hands.add(hourHand, minuteHand, hub);
      faceGroup.add(hands);
      this.clockHands.push(hands);
      g.add(faceGroup);
    }

    // Glowing slit windows
    [[2.27, 5.4, 0], [-2.27, 5.4, Math.PI], [0, 5.4, Math.PI / 2], [0, 5.4, -Math.PI / 2]].forEach(([ox, y, ry]) => {
      const win = new THREE.Mesh(rbox(0.7, 1.5, 0.14, 0.06), clockMat);
      win.position.set(ox, y, 0);
      win.rotation.y = ry;
      win.translateZ(2.22);
      g.add(win);
    });

    // Belfry cornice, snow-laden slate spire & finial
    const cornice = new THREE.Mesh(rbox(5.6, 0.55, 5.6, 0.18), spireMat);
    cornice.position.y = 12.85;
    g.add(cornice);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.75, 5.6, 4), spireMat);
    spire.position.y = 15.9;
    spire.rotation.y = Math.PI / 4;
    spire.castShadow = cast;
    g.add(spire);
    const spireSnow = new THREE.Mesh(new THREE.ConeGeometry(2.72, 3.5, 4), snow);
    spireSnow.position.y = 16.85;
    spireSnow.rotation.y = Math.PI / 4;
    g.add(spireSnow);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.3 }));
    finial.position.y = 18.9;
    g.add(finial);

    this.group.add(g);
    this.staticObstacles.push({ x: 0, z: -34, radius: 3.8, halfW: 3.0, halfD: 3.0, isBox: true });
  }
  private buildPlazaFountain() {
    const g = new THREE.Group();
    const cast = !this.isSoftwareGl;
    const stone = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const ice = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.14, metalness: 0.25 });

    // Tiered basin filled with frozen ice
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.85, 0.9, 24), stone);
    basin.position.y = 0.45;
    basin.castShadow = cast;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.17, 10, 28), snow);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.93;
    const frozen = new THREE.Mesh(new THREE.CircleGeometry(3.32, 28), ice);
    frozen.rotation.x = -Math.PI / 2;
    frozen.position.y = 0.91;
    const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.75, 0.55, 18), stone);
    tier2.position.y = 1.2;
    const tier2Snow = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.12, 8, 20), snow);
    tier2Snow.rotation.x = Math.PI / 2;
    tier2Snow.position.y = 1.5;
    const tier3 = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 0.45, 14), stone);
    tier3.position.y = 1.72;
    g.add(basin, rim, frozen, tier2, tier2Snow, tier3);

    // Ice crystal cluster
    const crystal = new THREE.Mesh(new THREE.ConeGeometry(1.1, 3.3, 6), ice);
    crystal.position.y = 3.35;
    crystal.castShadow = cast;
    [[-0.85, 0.9, 0.35], [0.9, 1.05, -0.3], [0.2, 0.75, 0.95]].forEach(([cx, cz, tilt], i) => {
      const shard = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.7 + i * 0.15, 5), ice);
      shard.position.set(cx, 1.95 + i * 0.1, cz);
      shard.rotation.set(tilt * 0.6, i, -tilt);
      g.add(shard);
    });
    g.add(crystal);

    // Friendly snowman with scarf, carrot nose, coal buttons & bucket hat
    const sm = new THREE.Group();
    sm.position.set(4.6, 0, 2.6);
    sm.rotation.y = -0.5;
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.66, 16, 12), snow);
    b1.position.y = 0.58;
    b1.castShadow = cast;
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), snow);
    b2.position.y = 1.4;
    const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.31, 16, 12), snow);
    b3.position.y = 1.98;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 8, 16), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 }));
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.68;
    const coal = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });
    [-0.11, 0.11].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), coal);
      eye.position.set(ex, 2.05, 0.28);
      sm.add(eye);
    });
    [1.5, 1.27, 0.95, 0.72].forEach((by) => {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), coal);
      btn.position.set(0, by, 0.42 - Math.abs(by - 1.2) * 0.12);
      sm.add(btn);
    });
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 }));
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.99, 0.42);
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.34, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));
    hat.position.y = 2.35;
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }));
    hatBrim.position.y = 2.19;
    [-1, 1].forEach((s) => {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.95, 6), new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }));
      arm.position.set(s * 0.62, 1.55, 0);
      arm.rotation.z = s * 1.15;
      sm.add(arm);
    });
    sm.add(b1, b2, b3, scarf, nose, hat, hatBrim);
    g.add(sm);

    this.group.add(g);
    this.staticObstacles.push({ x: 0, z: 0, radius: 4.1 });
  }
  private buildStreetLamps() {
    const spots = [
      [-12, -7], [12, -7], [-12, 7], [12, 7],
      [-28, -7], [28, -7], [-7, -24], [7, -24],
      [-7, 22], [7, 22],
    ];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });
    const globeMat = new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffaa00, emissiveIntensity: 2.0 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
    const poleGeo = new THREE.CylinderGeometry(0.085, 0.15, 4.1, 10);
    const ringGeo = new THREE.TorusGeometry(0.15, 0.04, 6, 12);
    const armGeo = rbox(1.5, 0.1, 0.1, 0.04);
    const capGeo = new THREE.ConeGeometry(0.34, 0.24, 10);
    const globeGeo = new THREE.SphereGeometry(0.25, 12, 10);

    spots.forEach(([x, z]) => {
      const y = this.groundHeightAt(x, z);
      const lg = new THREE.Group();
      lg.position.set(x, y, z);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 2.05;
      const collar = new THREE.Mesh(ringGeo, poleMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 3.6;
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.y = 4.1;
      const snowTop = new THREE.Mesh(armGeo, snowMat);
      snowTop.scale.set(0.96, 0.45, 1.15);
      snowTop.position.y = 4.19;
      lg.add(pole, collar, arm, snowTop);
      [-0.62, 0.62].forEach((dx) => {
        const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 6), poleMat);
        drop.position.set(dx, 3.92, 0);
        const globe = new THREE.Mesh(globeGeo, globeMat);
        globe.position.set(dx, 3.68, 0);
        const cap = new THREE.Mesh(capGeo, snowMat);
        cap.position.set(dx, 3.98, 0);
        lg.add(drop, globe, cap);
      });
      this.group.add(lg);

      const pl = new THREE.PointLight(0xffbe5c, 1.1, 13, 1.8);
      pl.position.set(x, y + 3.55, z);
      this.streetLights.push(pl);
      this.group.add(pl);
    });
  }
  private buildForestTrees() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: this.chapterEnv.treeLeaf, roughness: 0.8 });
    const leafDeep = new THREE.MeshStandardMaterial({ color: this.chapterEnv.treeLeafDeep, roughness: 0.85 });
    const capMat = new THREE.MeshStandardMaterial({ color: this.chapterEnv.treeCap, roughness: 0.85 });
    this.treeLeafMat = leafMat;
    this.treeLeafDeepMat = leafDeep;
    this.treeCapMat = capMat;

    const treeCoords: { x: number; z: number; sc: number }[] = [];

    // Perimeter ring trees
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const dist = 67 + Math.sin(i * 4.3) * 8;
      treeCoords.push({ x: Math.cos(a) * dist, z: Math.sin(a) * dist, sc: 0.85 + (i % 5) * 0.11 });
    }

    // Deep forest cluster (safe gaps left for trails to -50,-34 & -54,-48)
    const forestSpots = [
      [-38, -42], [-56, -16], [-62, -26], [-62, -40], [-42, -52],
      [-30, -48], [-58, -54], [-34, -14], [-46, -12], [-22, -42],
      [-60, 8], [-58, 22], [58, -14], [62, -28], [32, 44], [54, 42],
      [66, 20], [18, -56], [4, -56], [-12, -54],
    ];
    forestSpots.forEach(([x, z], i) => {
      treeCoords.push({ x, z, sc: 0.9 + (i % 4) * 0.12 });
    });

    const count = treeCoords.length;
    // v14 P4: 森林云杉改用 Blender env_tree_spruce_a/b/c GLB（按材质名重绑章节针叶/积雪/树皮材质，实例化渲染）
    const treeRebind: Record<string, THREE.Material> = {
      mat_needle: leafMat, mat_needle_deep: leafDeep, mat_needle_cap: capMat, mat_bark: trunkMat,
    };
    let envTrees = 0;
    if (hasEnvAssets()) {
      const variants = ['env_tree_spruce_a', 'env_tree_spruce_b', 'env_tree_spruce_c'];
      const dummyT = new THREE.Object3D();
      // v14 P4b: 外围林带（远景，64 棵）用 `__lod` 低模，深林 20 棵用完整模型
      for (const [group, useLod] of [[treeCoords.slice(0, 64), true], [treeCoords.slice(64), false]] as [{ x: number; z: number; sc: number }[], boolean][]) {
        variants.forEach((name, vi) => {
          const subset = group.filter((_, i) => i % 3 === vi);
          if (!subset.length) return;
          const mats = subset.map((tc, k) => {
            const rot = ((vi * 3 + k) * 2.399) % (Math.PI * 2);
            dummyT.position.set(tc.x, this.groundHeightAt(tc.x, tc.z) - 0.05, tc.z);
            dummyT.rotation.set(0, rot, 0);
            dummyT.scale.setScalar(tc.sc * 0.68);
            dummyT.updateMatrix();
            return dummyT.matrix.clone();
          });
          envTrees += this.addEnvInstances(this.group, name, mats, treeRebind, true, undefined, useLod);
        });
      }
      this.envInstances += envTrees;
    }
    if (envTrees === 0) {
      const layers: { geo: THREE.BufferGeometry; mat: THREE.Material; y: number; cast: boolean }[] = [
        { geo: new THREE.CylinderGeometry(0.17, 0.32, 2.0, 7), mat: trunkMat, y: 1.0, cast: false },
        { geo: new THREE.ConeGeometry(2.05, 2.3, 9), mat: leafDeep, y: 2.45, cast: true },
        { geo: new THREE.ConeGeometry(1.58, 2.05, 9), mat: leafMat, y: 3.7, cast: false },
        { geo: new THREE.ConeGeometry(1.08, 1.65, 9), mat: leafDeep, y: 4.85, cast: false },
        // Pillowy snow resting on each bough tier
        { geo: new THREE.ConeGeometry(1.52, 0.78, 9), mat: capMat, y: 3.2, cast: false },
        { geo: new THREE.ConeGeometry(1.1, 0.68, 9), mat: capMat, y: 4.42, cast: false },
        { geo: new THREE.ConeGeometry(0.74, 0.72, 9), mat: capMat, y: 5.42, cast: false },
        // v11 art: snow skirt piled around the trunk — anchors the trees into the snowfield
        { geo: new THREE.ConeGeometry(2.35, 0.72, 9), mat: capMat, y: 0.52, cast: false },
      ];
      const dummy = new THREE.Object3D();
      const colorTmp = new THREE.Color();
      layers.forEach((layer) => {
        const inst = new THREE.InstancedMesh(layer.geo, layer.mat, count);
        // v11 art: every tier (incl. snow caps & trunk) casts onto the snow → layered tree shadows instead of one flat cone
        inst.castShadow = !this.isSoftwareGl;
        inst.receiveShadow = !this.isSoftwareGl;
        treeCoords.forEach((tc, i) => {
          const rot = (i * 2.399) % (Math.PI * 2);
          dummy.position.set(tc.x, this.groundHeightAt(tc.x, tc.z) + layer.y * tc.sc, tc.z);
          dummy.rotation.set(0, rot, 0);
          dummy.scale.set(tc.sc, tc.sc, tc.sc);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          if (layer.mat !== capMat && layer.mat !== trunkMat) {
            const tint = 0.86 + ((i * 37) % 23) / 100;
            colorTmp.setRGB(tint * 0.82, tint, tint * 0.9);
            inst.setColorAt(i, colorTmp);
          }
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        this.group.add(inst);
      });
    }

    treeCoords.forEach((tc) => {
      this.staticObstacles.push({ x: tc.x, z: tc.z, radius: 1.0 * tc.sc });
    });
  }
  /**
   * v14 P2：旧的 14 个平直着色 ConeGeometry 圆锥山体已移除。
   * 山体改为 Blender terrain_gen.py 导出的双层山脊 GLB：
   *   ridge_mid（半径 106–174，主峰 38–62m，脊线/沟槽/雪线）+ ridge_far（半径 176–305，远景剪影）
   * 材质按 GLB 材质名重绑章节色：mat_rock → mountainRockMat，mat_rock_snowcap → mountainSnowMat。
   */
  private buildMountainRing() {
    const rockMat = new THREE.MeshStandardMaterial({ color: this.chapterEnv.mountainRock, roughness: 0.95 });
    const snowMat = new THREE.MeshStandardMaterial({ color: this.chapterEnv.mountainSnow, roughness: 0.82 });
    this.mountainRockMat = rockMat;
    this.mountainSnowMat = snowMat;
    const ridgeGroup = new THREE.Group();
    ridgeGroup.name = 'mountain_ridges';
    for (const key of ['mid', 'far'] as const) {
      const scene = getRidgeScene(key);
      if (!scene) {
        console.error(`[env] ridge GLB missing: ridge_${key}`);
        continue;
      }
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mesh = o;
        const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.Material[];
        const names = mats.map((m) => m?.name || '');
        const rebind = (m: THREE.Material | undefined) => (m?.name === 'mat_rock_snowcap' ? snowMat : rockMat);
        mesh.material = Array.isArray(mesh.material) ? names.map((_: string, i: number) => rebind(mats[i])) : rebind(mats[0]);
        // 远景山脊不投影/不接收阴影（在可玩范围外，省 draw 成本）
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        if (mesh.geometry) {
          (mesh.geometry as THREE.BufferGeometry).computeBoundingSphere();
        }
      });
      ridgeGroup.add(scene);
    }
    this.ridgeGroup = ridgeGroup;
    this.group.add(ridgeGroup);
  }

  // ================================================================== v9 P5: chapter env + props
  /** Applies a resolved chapter env to the static world materials (chapter switch / weather change). */
  public applyChapterEnv(env: ResolvedChapterEnv) {
    this.chapterEnv = env;
    if (this.groundMat) this.groundMat.color.setHex(env.groundTint);
    if (this.lakeMat) {
      this.lakeMat.color.setHex(env.iceColor);
      this.lakeMat.opacity = env.iceOpacity;
      this.lakeMat.roughness = env.iceRoughness;
    }
    if (this.lakeRimMat) this.lakeRimMat.color.setHex(env.lakeRim);
    if (this.treeLeafMat) this.treeLeafMat.color.setHex(env.treeLeaf);
    if (this.treeLeafDeepMat) this.treeLeafDeepMat.color.setHex(env.treeLeafDeep);
    if (this.treeCapMat) this.treeCapMat.color.setHex(env.treeCap);
    if (this.mountainRockMat) this.mountainRockMat.color.setHex(env.mountainRock);
    if (this.mountainSnowMat) this.mountainSnowMat.color.setHex(env.mountainSnow);
    // v11 art: per-level layout materials (snow drifts / roadside pines) follow the chapter palette too
    if (this.layoutSnowMat) this.layoutSnowMat.color.setHex(env.treeCap);
    if (this.layoutPineMats) {
      this.layoutPineMats.leaf.color.setHex(env.treeLeaf);
      this.layoutPineMats.deep.color.setHex(env.treeLeafDeep);
      this.layoutPineMats.cap.color.setHex(env.treeCap);
    }
    // v14 P3: Blender 烘焙的章节雪地 PBR 贴图（无贴图时保留旧程序化法线）
    const snow = getSnowChapterMaps(env.chapterId);
    if (snow && this.groundMat) {
      this.groundMat.normalMap = snow.normal;
      this.groundMat.roughnessMap = snow.rough;
      this.groundMat.normalScale.set(0.95, 0.95);
      this.groundMat.roughness = 1.0;
      this.groundMat.needsUpdate = true;
    }
    if (snow && this.layoutSnowMat) {
      this.layoutSnowMat.map = snow.albedo;
      // v15 P9: snow banks share the same baked albedo + normal + roughness so drifts stop reading as flat polygons
      this.layoutSnowMat.normalMap = snow.normal;
      this.layoutSnowMat.roughnessMap = snow.rough;
      this.layoutSnowMat.normalScale.set(1.15, 1.15);
      this.layoutSnowMat.roughness = 1.0;
      this.layoutSnowMat.needsUpdate = true;
    }
  }

  private clearChapterGroup() {
    const stack: THREE.Object3D[] = [...this.chapterGroup.children];
    const seenMat = new Set<THREE.Material>();
    const seenGeo = new Set<THREE.BufferGeometry>();
    while (stack.length > 0) {
      const obj = stack.pop()!;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        if (mesh.geometry) seenGeo.add(mesh.geometry);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m && seenMat.add(m));
      }
      stack.push(...obj.children);
    }
    seenGeo.forEach((g) => g.dispose());
    seenMat.forEach((m) => m.dispose());
    this.chapterGroup.clear();
    this.chapterFlags = [];
    this.chapterFlames = [];
    this.chapterPropsChapterId = 0;
  }

  /** Diagnostics for tests / E2E */
  public getChapterPropStats(): { chapterId: number; objects: number; meshes: number; flags: number; flames: number } {
    let meshes = 0;
    this.chapterGroup.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes++;
    });
    return {
      chapterId: this.chapterPropsChapterId,
      objects: this.chapterGroup.children.length,
      meshes,
      flags: this.chapterFlags.length,
      flames: this.chapterFlames.length,
    };
  }

  /** Rebuilds chapter-specific scenery from scratch (called from loadMission). */
  public buildChapterProps(chapterId: number) {
    this.clearChapterGroup();
    const id = Math.max(1, Math.min(5, Math.round(chapterId || 1)));
    this.chapterPropsChapterId = id;
    if (id === 1) this.buildPineValleyProps();
    else if (id === 2) this.buildFrozenPassProps();
    else if (id === 3) this.buildDeepForestProps();
    else if (id === 4) this.buildBlizzardRidgeProps();
    else this.buildAlpineSummitProps();
  }

  private animateChapterProps(timeSec: number) {
    for (let i = 0; i < this.chapterFlags.length; i++) {
      const f = this.chapterFlags[i];
      const w = Math.sin(timeSec * 6.2 + f.phase) * 0.55 + Math.sin(timeSec * 11.7 + f.phase * 1.7) * 0.25;
      f.mesh.rotation.y = f.base + w * 0.42;
      f.mesh.rotation.z = Math.sin(timeSec * 7.3 + f.phase) * 0.12;
      f.mesh.scale.x = 1 - Math.abs(w) * 0.18;
      const mat = f.mesh.material as THREE.MeshStandardMaterial;
      if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = 0.35 + Math.abs(w) * 0.4;
    }
    for (let i = 0; i < this.chapterFlames.length; i++) {
      const fl = this.chapterFlames[i];
      const k = 1 + Math.sin(timeSec * 13 + i * 1.9) * 0.12 + Math.sin(timeSec * 23 + i) * 0.06;
      fl.scale.set(1 + (k - 1) * 0.6, k, 1 + (k - 1) * 0.6);
      fl.rotation.y = timeSec * 1.6 + i;
    }
  }

  private addProp(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = false): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast && !this.isSoftwareGl;
    m.receiveShadow = !this.isSoftwareGl;
    group.add(m);
    return m;
  }

  private addFlag(group: THREE.Group, poleX: number, poleZ: number, poleH: number, w: number, h: number, color: number, emissive: number, phase: number) {
    const y0 = this.groundHeightAt(poleX, poleZ);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 });
    this.addProp(group, new THREE.CylinderGeometry(0.06, 0.09, poleH, 6), poleMat, poleX, y0 + poleH / 2, poleZ, true);
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });
    this.addProp(group, new THREE.SphereGeometry(0.16, 8, 6), capMat, poleX, y0 + poleH + 0.06, poleZ);
    // Flag pivots at the pole top; origin of geometry at the hoist edge so rotation flaps naturally
    const flagGeo = new THREE.PlaneGeometry(w, h, 4, 2);
    flagGeo.translate(w / 2, -h / 2, 0);
    const flagMat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.7 });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(poleX + 0.04, y0 + poleH - 0.12, poleZ);
    flag.rotation.y = phase;
    group.add(flag);
    this.chapterFlags.push({ mesh: flag, phase, base: phase });
  }

  /** Ch1 初雪暖阳：小镇迎宾木拱门 + 暖色灯串 + 集市摊位 */
  private buildPineValleyProps() {
    const g = this.chapterGroup;
    const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.72 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x5b3718, roughness: 0.8 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xfff8ec, roughness: 0.85 });
    const banner = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.4, roughness: 0.65, side: THREE.DoubleSide });
    const awning = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.7 });
    const awningB = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.7 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffb020, emissiveIntensity: 2.4, roughness: 0.4 });

    // Welcome arch across the north-south avenue at the town's south gate (z = 20)
    const az = 20;
    [-6.4, 6.4].forEach((px) => {
      const y = this.groundHeightAt(px, az);
      this.addProp(g, rbox(0.7, 7.0, 0.7, 0.14), wood, px, y + 3.5, az, true);
      this.addProp(g, rbox(0.86, 0.4, 0.86, 0.14), snow, px, y + 7.12, az);
    });
    this.addProp(g, rbox(14.4, 0.72, 0.86, 0.16), darkWood, 0, 7.0, az, true);
    this.addProp(g, rbox(14.6, 0.26, 1.0, 0.1), snow, 0, 7.46, az);
    // Hanging banner
    const bGeo = new THREE.PlaneGeometry(7.2, 1.25);
    const bn = new THREE.Mesh(bGeo, banner);
    bn.position.set(0, 6.05, az + 0.02);
    g.add(bn);

    // Warm bulb garlands: arch → two roadside poles, plus one diagonal string over the plaza edge
    const bulbs: THREE.Vector3[] = [];
    const garland = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n: number) => {
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = new THREE.Vector3().lerpVectors(a, b, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        bulbs.push(p);
      }
    };
    const poleTops: [number, number][] = [[-6.4, 27], [6.4, 27]];
    poleTops.forEach(([px, pz]) => {
      const y = this.groundHeightAt(px, pz);
      this.addProp(g, new THREE.CylinderGeometry(0.09, 0.14, 6.2, 8), darkWood, px, y + 3.1, pz, true);
      this.addProp(g, new THREE.SphereGeometry(0.2, 8, 6), snow, px, y + 6.26, pz);
    });
    const archL = new THREE.Vector3(-6.4, 6.85, az);
    const archR = new THREE.Vector3(6.4, 6.85, az);
    garland(archL, new THREE.Vector3(-6.4, 6.2, 27), 0.9, 11);
    garland(archR, new THREE.Vector3(6.4, 6.2, 27), 0.9, 11);
    garland(archL, archR, 1.1, 13);
    // String across the plaza's south edge (between two timber posts by the fountain)
    const plazaPosts: [number, number][] = [[-11, 3], [11, 3]];
    plazaPosts.forEach(([px, pz]) => {
      const y = this.groundHeightAt(px, pz);
      this.addProp(g, new THREE.CylinderGeometry(0.08, 0.13, 5.4, 8), darkWood, px, y + 2.7, pz, true);
    });
    garland(new THREE.Vector3(-11, 5.3, 3), new THREE.Vector3(11, 5.3, 3), 1.0, 13);

    const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), bulbMat, bulbs.length);
    const dummy = new THREE.Object3D();
    bulbs.forEach((p, i) => {
      dummy.position.copy(p);
      dummy.scale.setScalar(i % 3 === 0 ? 1.25 : 1);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    });
    bulbInst.instanceMatrix.needsUpdate = true;
    bulbInst.computeBoundingSphere();
    g.add(bulbInst);

    // Two market stalls on the plaza corners (counter + posts + striped awning)
    [[9.5, 9.5, 0.5], [-9.5, 9.5, -0.5]].forEach(([sx, sz, ry]) => {
      const y = this.groundHeightAt(sx, sz);
      const stall = new THREE.Group();
      stall.position.set(sx, y, sz);
      stall.rotation.y = ry;
      this.addProp(stall, rbox(3.2, 1.0, 1.7, 0.08), wood, 0, 0.5, 0, true);
      this.addProp(stall, rbox(3.3, 0.2, 1.8, 0.06), snow, 0, 1.08, 0);
      [[-1.5, -0.75], [1.5, -0.75], [-1.5, 0.75], [1.5, 0.75]].forEach(([px, pz]) => {
        this.addProp(stall, new THREE.CylinderGeometry(0.07, 0.07, 2.5, 6), darkWood, px, 1.25, pz);
      });
      for (let k = 0; k < 4; k++) {
        const slab = this.addProp(stall, rbox(0.92, 0.12, 2.3, 0.04), k % 2 === 0 ? awning : awningB, -1.38 + k * 0.92, 2.62, 0);
        slab.rotation.x = 0.18;
      }
      g.add(stall);
    });
  }

  /** Ch2 冰封冷蓝：湖岸冰晶簇 + 冰钓小屋 + 冰川冰柱 */
  private buildFrozenPassProps() {
    const g = this.chapterGroup;
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0x9fe8ff,
      emissive: 0x2ea8e8,
      emissiveIntensity: 0.45,
      roughness: 0.06,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    const crystalDeep = new THREE.MeshPhysicalMaterial({
      color: 0x5cc9fa,
      emissive: 0x1d7fc4,
      emissiveIntensity: 0.4,
      roughness: 0.05,
      metalness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.9,
    });

    // Ice crystal clusters around the lake rim & pass
    const clusters: [number, number][] = [[29, 25], [34, 37], [63, 31], [61, 11], [44, 39], [18, 30]];
    const coneGeo = new THREE.ConeGeometry(0.55, 3.4, 6);
    coneGeo.translate(0, 1.7, 0);
    const perCluster = 6;
    const inst = new THREE.InstancedMesh(coneGeo, crystalMat, clusters.length * perCluster);
    const instDeep = new THREE.InstancedMesh(coneGeo, crystalDeep, clusters.length * 2);
    const dummy = new THREE.Object3D();
    let idx = 0;
    let idxD = 0;
    clusters.forEach(([cx, cz], ci) => {
      const y = this.groundHeightAt(cx, cz);
      for (let k = 0; k < perCluster; k++) {
        const a = (k / perCluster) * Math.PI * 2 + ci;
        const r = k === 0 ? 0 : 0.55 + (k % 2) * 0.3;
        const sc = k === 0 ? 1.5 : 0.55 + ((k * 7) % 5) * 0.12;
        dummy.position.set(cx + Math.cos(a) * r, y - 0.1, cz + Math.sin(a) * r);
        dummy.rotation.set(Math.cos(a) * 0.28, a, Math.sin(a) * 0.28);
        dummy.scale.set(sc * 0.85, sc, sc * 0.85);
        dummy.updateMatrix();
        inst.setMatrixAt(idx++, dummy.matrix);
      }
      for (let k = 0; k < 2; k++) {
        const a = ci * 1.3 + k * 2.4;
        dummy.position.set(cx + Math.cos(a) * 1.3, y - 0.1, cz + Math.sin(a) * 1.3);
        dummy.rotation.set(Math.cos(a) * 0.45, a, Math.sin(a) * 0.45);
        dummy.scale.set(0.55, 0.8 + k * 0.25, 0.55);
        dummy.updateMatrix();
        instDeep.setMatrixAt(idxD++, dummy.matrix);
      }
    });
    inst.instanceMatrix.needsUpdate = true;
    instDeep.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    instDeep.computeBoundingSphere();
    g.add(inst, instDeep);

    // Ice-fishing huts sitting on the lake ice
    const hutWood = new THREE.MeshStandardMaterial({ color: 0x7c3f2a, roughness: 0.8 });
    const hutRoof = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.7 });
    const hutSnow = new THREE.MeshStandardMaterial({ color: 0xe9f5ff, roughness: 0.85 });
    const hutGlow = new THREE.MeshStandardMaterial({ color: 0xfff1c2, emissive: 0xffb347, emissiveIntensity: 1.6 });
    [[43, 23, 0.3], [54, 29, -0.5], [40, 31, 0.9]].forEach(([hx, hz, ry]) => {
      const hut = new THREE.Group();
      hut.position.set(hx, 0.05, hz);
      hut.rotation.y = ry;
      this.addProp(hut, rbox(2.1, 1.7, 1.8, 0.08), hutWood, 0, 0.85, 0, true);
      const roof = this.addProp(hut, new THREE.ConeGeometry(1.75, 1.05, 4), hutRoof, 0, 2.2, 0, true);
      roof.rotation.y = Math.PI / 4;
      const cap = this.addProp(hut, new THREE.ConeGeometry(1.45, 0.55, 4), hutSnow, 0, 2.65, 0);
      cap.rotation.y = Math.PI / 4;
      this.addProp(hut, new THREE.PlaneGeometry(0.55, 0.55), hutGlow, 0.3, 1.0, 0.91);
      g.add(hut);
    });

    // Glacier ice pillars on the north shore
    const pillarMat = new THREE.MeshPhysicalMaterial({
      color: 0x7fd6ff, emissive: 0x1e6fa8, emissiveIntensity: 0.3, roughness: 0.08, clearcoat: 1, flatShading: true, transparent: true, opacity: 0.92,
    });
    [[64, 20, 1.0, 7.5], [67, 26, 0.8, 5.5], [60, 36, 0.7, 4.6]].forEach(([px, pz, sx, h]) => {
      const y = this.groundHeightAt(px, pz);
      const p = this.addProp(g, new THREE.ConeGeometry(1.5 * sx, h, 5), pillarMat, px, y + h * 0.45, pz, true);
      p.rotation.y = px * 0.7;
    });
  }

  /** Ch3 深林墨绿：护林木屋 + 原木堆 + 路牌 + 苔石 + 幼松 */
  private buildDeepForestProps() {
    const g = this.chapterGroup;
    const log = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.85 });
    const logDark = new THREE.MeshStandardMaterial({ color: 0x4a2c18, roughness: 0.88 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x1f3a2a, roughness: 0.78 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xedf6e8, roughness: 0.86 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xffe29a, emissive: 0xffa726, emissiveIntensity: 1.8 });
    const signMat = new THREE.MeshStandardMaterial({ color: 0xc2873f, roughness: 0.8 });
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f5f3a, roughness: 0.95, flatShading: true });
    const sapMat = new THREE.MeshStandardMaterial({ color: 0x1b4f33, roughness: 0.82 });
    const sapSnow = new THREE.MeshStandardMaterial({ color: 0xedf6e8, roughness: 0.85 });

    // Ranger cabin (off the forest trail, at -48,-23)
    const cx = -48;
    const cz = -23;
    const cy = this.groundHeightAt(cx, cz);
    const cabin = new THREE.Group();
    cabin.position.set(cx, cy, cz);
    cabin.rotation.y = 0.55;
    this.addProp(cabin, rbox(5.6, 2.9, 4.2, 0.14), log, 0, 1.45, 0, true);
    // stacked-log look: corner posts + horizontal log stripes
    [[-2.85, -2.15], [2.85, -2.15], [-2.85, 2.15], [2.85, 2.15]].forEach(([px, pz]) => {
      this.addProp(cabin, new THREE.CylinderGeometry(0.22, 0.22, 3.0, 7), logDark, px, 1.5, pz);
    });
    for (let k = 0; k < 4; k++) {
      this.addProp(cabin, rbox(0.14, 0.16, 4.3, 0.05), logDark, -2.82, 0.45 + k * 0.72, 0);
      this.addProp(cabin, rbox(0.14, 0.16, 4.3, 0.05), logDark, 2.82, 0.45 + k * 0.72, 0);
    }
    [-1, 1].forEach((side) => {
      const slab = this.addProp(cabin, rbox(3.5, 0.22, 5.0, 0.08), roof, side * 1.42, 3.45, 0, true);
      slab.rotation.z = side * -0.62;
      const cap = this.addProp(cabin, rbox(3.6, 0.2, 5.15, 0.08), snow, 0, 0.2, 0);
      slab.add(cap);
    });
    this.addProp(cabin, new THREE.PlaneGeometry(0.95, 1.75), logDark, 2.83, 0.9, 0.5).rotation.y = 0; // door
    const win = this.addProp(cabin, new THREE.PlaneGeometry(1.0, 0.9), glow, 2.84, 1.9, -1.3);
    win.rotation.y = Math.PI / 2;
    const win2 = this.addProp(cabin, new THREE.PlaneGeometry(1.0, 0.9), glow, -1.4, 1.8, 2.12);
    this.addProp(cabin, rbox(0.55, 1.5, 0.55, 0.08), logDark, 1.4, 4.15, -1.1, true);
    this.addProp(cabin, rbox(0.65, 0.2, 0.65, 0.08), snow, 1.4, 4.95, -1.1);
    g.add(cabin);

    // Log piles (instanced cylinders)
    const piles: [number, number, number][] = [[-28, -34, 0.4], [-57, -45, 1.1], [-19, -40, 2.2]];
    const logGeo = new THREE.CylinderGeometry(0.28, 0.28, 3.4, 8);
    logGeo.rotateZ(Math.PI / 2);
    const logs = new THREE.InstancedMesh(logGeo, log, piles.length * 7);
    const dummy = new THREE.Object3D();
    let li = 0;
    piles.forEach(([px, pz, ry]) => {
      const y = this.groundHeightAt(px, pz);
      for (let row = 0; row < 3; row++) {
        const n = 3 - row;
        for (let k = 0; k < n; k++) {
          dummy.position.set(px + (k - (n - 1) / 2) * 0.58, y + 0.3 + row * 0.5, pz);
          dummy.rotation.set(0, ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.position.x += Math.sin(ry) * (k - (n - 1) / 2) * 0.1;
          dummy.position.z += Math.cos(ry) * (k - (n - 1) / 2) * 0.1;
          dummy.updateMatrix();
          logs.setMatrixAt(li++, dummy.matrix);
        }
      }
    });
    // pad remaining instances with a buried log so none render at origin
    while (li < piles.length * 7) {
      dummy.position.set(0, -999, 0);
      dummy.updateMatrix();
      logs.setMatrixAt(li++, dummy.matrix);
    }
    logs.instanceMatrix.needsUpdate = true;
    logs.computeBoundingSphere();
    g.add(logs);

    // Trail signposts
    [[-12, -16.5, 0.5], [-33, -25, 0.7], [-45, -33, 0.3]].forEach(([sx, sz, ry]) => {
      const y = this.groundHeightAt(sx, sz);
      this.addProp(g, new THREE.CylinderGeometry(0.08, 0.1, 2.3, 6), logDark, sx, y + 1.15, sz, true);
      const board = this.addProp(g, rbox(1.3, 0.34, 0.08, 0.03), signMat, sx + Math.sin(ry) * 0.35, y + 2.05, sz + Math.cos(ry) * 0.35, true);
      board.rotation.y = ry;
      const board2 = this.addProp(g, rbox(1.05, 0.3, 0.08, 0.03), signMat, sx - Math.sin(ry) * 0.3, y + 1.62, sz - Math.cos(ry) * 0.3, true);
      board2.rotation.y = ry + 0.35;
      this.addProp(g, rbox(1.36, 0.12, 0.14, 0.04), snow, sx + Math.sin(ry) * 0.35, y + 2.27, sz + Math.cos(ry) * 0.35).rotation.y = ry;
    });

    const cTmp = new THREE.Color();
      // v14 P4: 林中巨石改用 Blender env_rock_b GLB（按材质名重绑苔岩风格材质）
      let rockGlb = 0;
      const boulders: [number, number, number][] = [[-52, -36, 1.5], [-40, -45, 1.1], [-27, -52, 1.3], [-61, -30, 1.0], [-14, -48, 1.2], [-64, -44, 1.4]];
      const rockMats: Record<string, THREE.Material> = { mat_rock: mossMat, mat_rock_snowcap: snow };
      for (const variant of ['env_rock_b', 'env_rock_a', 'env_rock_c']) {
        const subset = boulders.filter((_, i) => i % 3 === ['env_rock_b', 'env_rock_a', 'env_rock_c'].indexOf(variant));
        if (!subset.length) continue;
        const mats = subset.map(([rx, rz, sc], k) => {
          const y = this.groundHeightAt(rx, rz);
          dummy.position.set(rx, y - 0.08 * sc, rz);
          dummy.rotation.set(0.06 * k, (rx + rz) * 0.37, 0.05 * k);
          dummy.scale.set(sc * 0.78, sc * 0.74, sc * 0.78);
          dummy.updateMatrix();
          return dummy.matrix.clone();
        });
        rockGlb += this.addEnvInstances(g, variant, mats, rockMats, true);
      }
      this.envInstances += rockGlb;
      if (rockGlb === 0) {
        const rockGeo = new THREE.IcosahedronGeometry(1, 1);
        const rocks = new THREE.InstancedMesh(rockGeo, mossMat, boulders.length);
        boulders.forEach(([rx, rz, sc], i) => {
          const y = this.groundHeightAt(rx, rz);
          dummy.position.set(rx, y + sc * 0.35, rz);
          dummy.rotation.set(i * 0.7, i * 1.3, i * 0.4);
          dummy.scale.set(sc * 1.25, sc * 0.72, sc);
          dummy.updateMatrix();
          rocks.setMatrixAt(i, dummy.matrix);
        });
        rocks.instanceMatrix.needsUpdate = true;
        rocks.computeBoundingSphere();
        g.add(rocks);
      }

    // Saplings scattered through the deep forest block (smaller pines, 2 instanced draws)
    const spots: [number, number, number][] = [
      [-24, -36, 0.8], [-36, -42, 0.9], [-44, -52, 0.85], [-56, -38, 1.0], [-62, -22, 0.9], [-50, -54, 0.8],
      [-30, -58, 0.75], [-66, -40, 0.95], [-18, -47, 0.7], [-40, -20, 0.8], [-58, -12, 0.85], [-30, -30, 0.72],
    ];
    let sapGlb = 0;
    if (hasEnvAssets()) {
      const mats = spots.map(([sx, sz, sc], i) => {
        const y = this.groundHeightAt(sx, sz);
        dummy.position.set(sx, y - 0.04, sz);
        dummy.rotation.set(0, i * 1.1, 0);
        dummy.scale.setScalar(sc * 0.24);
        dummy.updateMatrix();
        return dummy.matrix.clone();
      });
      sapGlb = this.addEnvInstances(g, 'env_tree_spruce_a', mats, { mat_needle: sapMat, mat_needle_deep: sapMat, mat_needle_cap: sapSnow, mat_bark: logDark }, true, undefined, true);
      this.envInstances += sapGlb;
    }
    if (sapGlb === 0) {
      const conGeo = new THREE.ConeGeometry(1.15, 3.0, 7);
      const sap = new THREE.InstancedMesh(conGeo, sapMat, spots.length);
      const sapCap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 1.25, 7), sapSnow, spots.length);
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.14, 1.2, 6), logDark, spots.length);
      spots.forEach(([sx, sz, sc], i) => {
        const y = this.groundHeightAt(sx, sz);
        dummy.position.set(sx, y + 1.95 * sc, sz); dummy.rotation.set(0, i * 1.1, 0); dummy.scale.setScalar(sc); dummy.updateMatrix();
        sap.setMatrixAt(i, dummy.matrix);
        dummy.position.set(sx, y + 2.55 * sc, sz); dummy.scale.setScalar(sc); dummy.updateMatrix();
        sapCap.setMatrixAt(i, dummy.matrix);
        dummy.position.set(sx, y + 0.55 * sc, sz); dummy.updateMatrix();
        trunk.setMatrixAt(i, dummy.matrix);
      });
      sap.instanceMatrix.needsUpdate = true; sapCap.instanceMatrix.needsUpdate = true; trunk.instanceMatrix.needsUpdate = true;
      sap.computeBoundingSphere(); sapCap.computeBoundingSphere(); trunk.computeBoundingSphere();
      g.add(sap, sapCap, trunk);
    }
    // v14 P4c: 枯树 / 雪压灌木（Blender env_tree_dead / env_bush_snow GLB，按材质名重绑）
    if (hasEnvAssets()) {
      const deadMats: Record<string, THREE.Material> = { mat_bark: logDark, mat_roof_snow: sapSnow };
      const bushMats: Record<string, THREE.Material> = { mat_needle: sapMat, mat_needle_deep: sapMat, mat_needle_cap: sapSnow, mat_bark: logDark, mat_roof_snow: sapSnow };
      const deadSpots: [number, number, number, number][] = [[-33, -47, 0.9, 0.4], [-64, -36, 1.05, 2.1], [52, -24, 0.85, 1.2], [-20, -58, 0.95, 3.0]];
      const bushSpots: [number, number, number, number][] = [[-48, -22, 1.0, 0.2], [-28, -44, 1.1, 1.4], [-60, -16, 0.9, 2.6], [-40, -58, 1.05, 0.9], [60, -30, 0.95, 1.8], [-66, -50, 1.0, 0.5]];
      for (const [name, list, rebind] of [['env_tree_dead', deadSpots, deadMats], ['env_bush_snow', bushSpots, bushMats]] as [string, [number, number, number, number][], Record<string, THREE.Material>][]) {
        const mats = list.map(([sx, sz, sc, rot], k) => {
          const y = this.groundHeightAt(sx, sz);
          dummy.position.set(sx, y - 0.03, sz);
          dummy.rotation.set(0, rot, 0);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          return dummy.matrix.clone();
        });
        const added = this.addEnvInstances(g, name, mats, rebind, true);
        this.envInstances += added;
      }
    }
  }

  /** Ch4 暴风雪灰白：风暴旗杆 + 防雪栅栏 + 避难小屋 + 警示灯桩 */
  private buildBlizzardRidgeProps() {
    const g = this.chapterGroup;
    const slat = new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.86 });
    const rail = new THREE.MeshStandardMaterial({ color: 0x3f2a1a, roughness: 0.9 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xe3e9ee, roughness: 0.86 });
    const hutMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.72 });
    const hutDark = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 });
    const beaconMat = new THREE.MeshStandardMaterial({ color: 0xffc266, emissive: 0xff8a00, emissiveIntensity: 2.2 });
    const doorMat = new THREE.MeshStandardMaterial({ color: 0xffe1a8, emissive: 0xffab2e, emissiveIntensity: 1.4 });

    // Storm-warning flag poles along the ridge road (tattered orange flags flapping in the gale)
    const flags: [number, number, number][] = [[-14, -34.5, 0.2], [8, -34.5, 0.9], [26.5, -31, 1.4], [15, -38.5, 2.1], [41, -39.5, 0.5]];
    flags.forEach(([px, pz, ph]) => this.addFlag(g, px, pz, 7.2, 2.4, 0.85, 0xf97316, 0xea580c, ph));

    // Snow fences (3 segments of slatted barrier, instanced slats + rails)
    const fenceSpots: [number, number, number][] = [[-2, -38, 0.15], [-4, -45, 0.3], [-17, -36.5, 0.05]];
    const slatGeo = rbox(0.16, 1.35, 0.08, 0.03);
    const railGeo = rbox(5.4, 0.14, 0.14, 0.04);
    const slatInst = new THREE.InstancedMesh(slatGeo, slat, fenceSpots.length * 7);
    const railInst = new THREE.InstancedMesh(railGeo, rail, fenceSpots.length * 2);
    const dummy = new THREE.Object3D();
    let si = 0;
    let ri = 0;
    fenceSpots.forEach(([fx, fz, ry]) => {
      const y = this.groundHeightAt(fx, fz);
      for (let k = 0; k < 7; k++) {
        const lx = (k - 3) * 0.82;
        dummy.position.set(fx + Math.cos(ry) * lx, y + 0.78 + (k % 2) * 0.06, fz - Math.sin(ry) * lx);
        dummy.rotation.set(0.04 * (k % 2 === 0 ? 1 : -1), ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slatInst.setMatrixAt(si++, dummy.matrix);
      }
      [0.45, 1.22].forEach((hy) => {
        dummy.position.set(fx, y + hy, fz);
        dummy.rotation.set(0, ry, 0);
        dummy.updateMatrix();
        railInst.setMatrixAt(ri++, dummy.matrix);
      });
      const cap = this.addProp(g, rbox(5.6, 0.16, 0.34, 0.07), snow, fx, y + 1.55, fz);
      cap.rotation.y = ry;
    });
    slatInst.instanceMatrix.needsUpdate = true;
    railInst.instanceMatrix.needsUpdate = true;
    slatInst.computeBoundingSphere();
    railInst.computeBoundingSphere();
    g.add(slatInst, railInst);

    // Emergency shelter (half-dome hut, orange with steel ribs) at (-11,-46)
    const sx = -11;
    const sz = -46;
    const sy = this.groundHeightAt(sx, sz);
    const dome = this.addProp(g, new THREE.SphereGeometry(2.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hutMat, sx, sy, sz, true);
    dome.scale.set(1.15, 0.86, 1.0);
    const rib = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 });
    for (let k = 0; k < 3; k++) {
      const r = this.addProp(g, new THREE.TorusGeometry(2.5, 0.07, 6, 20, Math.PI), rib, sx, sy, sz);
      r.scale.set(1.15, 0.86, 1.0);
      r.rotation.y = (k * Math.PI) / 3;
    }
    const snowCap = this.addProp(g, new THREE.SphereGeometry(2.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), snow, sx, sy + 0.12, sz);
    snowCap.scale.set(1.1, 0.82, 0.98);
    const door = this.addProp(g, new THREE.PlaneGeometry(0.95, 1.55), doorMat, sx + 2.55, sy + 0.8, sz);
    door.rotation.y = Math.PI / 2;
    this.addProp(g, new THREE.CylinderGeometry(0.38, 0.42, 1.0, 8), hutDark, sx + 2.62, sy + 0.5, sz + 1.1, true);

    // Amber beacon poles either side of the ridge road
    [[-19, -36], [36, -36.5]].forEach(([bx, bz]) => {
      const y = this.groundHeightAt(bx, bz);
      this.addProp(g, new THREE.CylinderGeometry(0.09, 0.14, 5.0, 8), hutDark, bx, y + 2.5, bz, true);
      this.addProp(g, new THREE.CylinderGeometry(0.3, 0.36, 0.32, 10), hutDark, bx, y + 5.1, bz);
      this.addProp(g, new THREE.SphereGeometry(0.3, 10, 8), beaconMat, bx, y + 5.45, bz);
      this.addProp(g, new THREE.ConeGeometry(0.42, 0.3, 10), snow, bx, y + 5.8, bz);
    });
  }

  /** Ch5 山顶紫蓝逆光：索道塔与钢缆 + 峰顶旗门 + 火盆 + 玛尼堆/经幡旗 */
  private buildAlpineSummitProps() {
    const g = this.chapterGroup;
    const steel = new THREE.MeshStandardMaterial({ color: 0x4b4a78, roughness: 0.45, metalness: 0.7 });
    const steelDark = new THREE.MeshStandardMaterial({ color: 0x2b2a52, roughness: 0.5, metalness: 0.65 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xe7e1fb, roughness: 0.85 });
    const banner = new THREE.MeshStandardMaterial({ color: 0x7c3aed, emissive: 0x5b21b6, emissiveIntensity: 0.45, roughness: 0.6, side: THREE.DoubleSide });
    const bannerGold = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.6, roughness: 0.5, side: THREE.DoubleSide });
    const fireMat = new THREE.MeshStandardMaterial({ color: 0xff8a3a, emissive: 0xff3b00, emissiveIntensity: 3.0, roughness: 0.5 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x4a4478, roughness: 0.95, flatShading: true });

    // --- Cable-car towers along the slope, with two sagging cables running between the arms
    const towers: [number, number, number][] = [[30, -31, 13], [42, -35.5, 15], [55, -41, 17]];
    const armPts: THREE.Vector3[][] = [[], []];
    towers.forEach(([tx, tz, h], ti) => {
      const y = this.groundHeightAt(tx, tz);
      const tower = new THREE.Group();
      tower.position.set(tx, y, tz);
      // v14 P4c: 索道塔改用 Blender env_cable_tower GLB（按高度等比缩放，索道挂点不变）
      const towerGlb = hasEnvAssets() ? this.buildEnvStaticGroup('env_cable_tower', h / 10.94, { mat_metal_painted: steel, mat_metal_rust: steelDark, mat_roof_snow: snow }) : null;
      if (towerGlb) {
        tower.add(towerGlb);
      } else {
      // tapered lattice mast: 4 legs + cross braces simplified into a main column + base plinth
      this.addProp(tower, rbox(1.7, 0.8, 1.7, 0.12), steelDark, 0, 0.4, 0, true);
      this.addProp(tower, new THREE.CylinderGeometry(0.28, 0.6, h, 6), steel, 0, h / 2 + 0.6, 0, true);
      for (let b = 0; b < 3; b++) {
        const ring = this.addProp(tower, new THREE.TorusGeometry(0.55 - b * 0.11, 0.06, 5, 6), steelDark, 0, h * (0.3 + b * 0.22), 0);
        ring.rotation.x = Math.PI / 2;
      }
      this.addProp(tower, rbox(5.2, 0.34, 0.42, 0.08), steel, 0, h + 0.65, 0, true);
      this.addProp(tower, rbox(5.4, 0.14, 0.5, 0.05), snow, 0, h + 0.9, 0);
      [-2.1, 2.1].forEach((ax) => {
        const sheave = this.addProp(tower, new THREE.CylinderGeometry(0.42, 0.42, 0.16, 10), steelDark, ax, h + 0.42, 0);
        sheave.rotation.z = Math.PI / 2;
        const wheel = this.addProp(tower, new THREE.CylinderGeometry(0.3, 0.3, 0.2, 10), steel, ax, h + 0.42, 0);
        wheel.rotation.z = Math.PI / 2;
      });
      }
      g.add(tower);
      armPts[0].push(new THREE.Vector3(tx - 2.1, y + h + 0.36, tz));
      armPts[1].push(new THREE.Vector3(tx + 2.1, y + h + 0.36, tz));
    });
    const cableMat = new THREE.LineBasicMaterial({ color: 0x1e1b4b });
    armPts.forEach((pts) => {
      // extend both ends so the cables run out of frame (lower station / upper terminal)
      const first = pts[0].clone().add(new THREE.Vector3(-26, -7, 8));
      const last = pts[pts.length - 1].clone().add(new THREE.Vector3(12, 6, -4));
      const full = [first, ...pts, last];
      const N = 28;
      const curvePts: THREE.Vector3[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const f = t * (full.length - 1);
        const seg = Math.min(full.length - 2, Math.floor(f));
        const lt = f - seg;
        const p = new THREE.Vector3().lerpVectors(full[seg], full[seg + 1], lt);
        p.y -= Math.sin(lt * Math.PI) * 1.1;
        curvePts.push(p);
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curvePts), cableMat);
      g.add(line);
    });
    const car = this.addProp(g, rbox(1.5, 1.25, 1.9, 0.2), new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.5, metalness: 0.3 }), 36.5, this.groundHeightAt(36.5, -33.2) + 11.2, -33.2, true);
    this.addProp(g, rbox(1.6, 0.16, 2.0, 0.06), snow, 36.5, this.groundHeightAt(36.5, -33.2) + 11.9, -33.2);
    const carWin = this.addProp(g, new THREE.PlaneGeometry(1.1, 0.6), new THREE.MeshStandardMaterial({ color: 0xffe29a, emissive: 0xffb020, emissiveIntensity: 1.8 }), 36.5, car.position.y + 0.15, -32.24);

    // --- Summit gate (旗门) straddling the summit road at (40,-46.3)
    const gx = 40;
    const gz = -46.3;
    const perpX = 0.294;
    const perpZ = 0.956;
    const half = 6.6;
    const gyL = this.groundHeightAt(gx - perpX * half, gz - perpZ * half);
    const gyR = this.groundHeightAt(gx + perpX * half, gz + perpZ * half);
    [-1, 1].forEach((side) => {
      const px = gx + perpX * half * side;
      const pz = gz + perpZ * half * side;
      const y = this.groundHeightAt(px, pz);
      this.addProp(g, rbox(0.62, 8.6, 0.62, 0.12), steelDark, px, y + 4.3, pz, true);
      this.addProp(g, rbox(0.8, 0.36, 0.8, 0.12), snow, px, y + 8.76, pz);
      this.addProp(g, rbox(1.0, 0.5, 1.0, 0.12), steel, px, y + 0.25, pz);
    });
    const beamY = Math.max(gyL, gyR) + 8.2;
    const beam = this.addProp(g, rbox(half * 2 + 0.8, 0.55, 0.62, 0.12), steelDark, gx, beamY, gz, true);
    beam.rotation.y = Math.atan2(perpX, perpZ);
    const beamSnow = this.addProp(g, rbox(half * 2 + 0.8, 0.16, 0.74, 0.06), snow, gx, beamY + 0.34, gz);
    beamSnow.rotation.y = beam.rotation.y;
    // Hanging summit banner + two gold streamers
    const sb = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.5), banner);
    sb.position.set(gx, beamY - 1.25, gz);
    sb.rotation.y = beam.rotation.y;
    g.add(sb);
    [-1, 1].forEach((side) => {
      const st = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 2.6), bannerGold);
      st.position.set(gx + perpX * 3.9 * side, beamY - 1.9, gz + perpZ * 3.9 * side);
      st.rotation.y = beam.rotation.y;
      g.add(st);
    });

    // --- Braziers flanking the spawn clearing (lit flames flicker in animateChapterProps)
    [[4, -32], [12, -32], [10, -24.5], [5.5, -24.5]].forEach(([bx, bz], i) => {
      const y = this.groundHeightAt(bx, bz);
      this.addProp(g, new THREE.CylinderGeometry(0.16, 0.26, 1.1, 8), steelDark, bx, y + 0.55, bz, true);
      this.addProp(g, new THREE.CylinderGeometry(0.62, 0.34, 0.42, 10), steel, bx, y + 1.25, bz, true);
      const flame = this.addProp(g, new THREE.ConeGeometry(0.34, 0.95, 7), fireMat, bx, y + 1.86, bz);
      this.chapterFlames.push(flame);
      void i;
    });

    // --- Summit cairn (玛尼堆) + tall summit flag at (54,-54)
    const cx = 54;
    const cz = -54;
    const cy = this.groundHeightAt(cx, cz);
    const stoneGeo = new THREE.IcosahedronGeometry(1, 0);
    const cairn = new THREE.InstancedMesh(stoneGeo, stone, 7);
    const dummy = new THREE.Object3D();
    for (let k = 0; k < 7; k++) {
      const level = k < 4 ? 0 : k < 6 ? 1 : 2;
      const a = (k % 4) * 1.57 + level * 0.7;
      const r = level === 0 ? 0.85 : level === 1 ? 0.5 : 0;
      dummy.position.set(cx + Math.cos(a) * r, cy + 0.32 + level * 0.55, cz + Math.sin(a) * r);
      dummy.rotation.set(k * 0.9, k * 1.4, k * 0.5);
      dummy.scale.set(0.55, 0.42, 0.5);
      dummy.updateMatrix();
      cairn.setMatrixAt(k, dummy.matrix);
    }
    cairn.instanceMatrix.needsUpdate = true;
    cairn.computeBoundingSphere();
    g.add(cairn);
    this.addFlag(g, cx, cz, 9.5, 2.8, 1.1, 0x9333ea, 0x6d28d9, 0.4);

    // --- Wind-banner poles along the switchback down from the gate
    [[33, -44.5, 0.3], [24, -41, 1.2], [17, -35, 2.4], [12, -29.5, 0.8]].forEach(([px, pz, ph]) => {
      this.addFlag(g, px, pz, 5.6, 1.6, 0.72, 0x6d28d9, 0x4c1d95, ph);
    });
  }

  public dispose() {
    this.clearMission();
    this.clearChapterGroup();
    this.groundTexture.dispose();
    this.groundNormalTex?.dispose();
    // v14 P2: 地形几何是 TerrainLibrary 跨实例共享的缓存，不随单个 world 销毁
    if (!isCachedTerrainGeometry(this.groundGeo)) this.groundGeo.dispose();
    this.mountainRockMat?.dispose();
    this.mountainSnowMat?.dispose();
    this.winchMat.dispose();
  }
}
