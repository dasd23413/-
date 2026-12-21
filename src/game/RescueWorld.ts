import * as THREE from 'three';
import {
  ClearZoneSpec,
  LevelDefinition,
  MoundSpawnSpec,
  SurfaceType,
} from './types';
import { createStrandedPersonMesh, createStrandedVehicleMesh } from './VehicleModels';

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
}

export interface ActiveStrandedPerson {
  id: string;
  label: string;
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  beaconRing: THREE.Mesh;
  safeRing: THREE.Group;
  x: number;
  z: number;
  safeX: number;
  safeZ: number;
  safeRadius: number;
  state: 'waiting' | 'aboard' | 'rescued';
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
  gas: { x: -14, z: 34, radius: 6.5 },
  repair: { x: 14, z: 34, radius: 6.5 },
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

  // Active mission objects
  public mounds: ActiveMound[] = [];
  public obstacles: ActiveObstacle[] = [];
  public strandedVehicles: ActiveStrandedVehicle[] = [];
  public strandedPeople: ActiveStrandedPerson[] = [];
  public cargos: ActiveCargo[] = [];
  public clearZones: ActiveClearZone[] = [];

  // Dynamic snow terrain canvas
  private groundCanvas: HTMLCanvasElement;
  private groundCtx: CanvasRenderingContext2D;
  private groundTexture: THREE.CanvasTexture;
  private groundGeo: THREE.PlaneGeometry;
  private snowTexDirty = false;
  private texFlushAccum = 0;

  // Dynamic 3D Winch Cable
  public winchLine: THREE.Line;
  private winchPoints: THREE.Vector3[] = [];
  private winchMat: THREE.LineBasicMaterial;
  private readonly winchSegments = 14;

  // Diegetic ground compass chevron around vehicle
  public targetArrow: THREE.Group;

  // Ambient glow rings at gas/repair/base
  private serviceRings: THREE.Mesh[] = [];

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
    const groundMesh = new THREE.Mesh(this.groundGeo, groundMat);
    groundMesh.receiveShadow = !this.isSoftwareGl;
    this.group.add(groundMesh);

    this.paintBaseSnow(1.0);

    // Static world architecture
    this.buildFrozenLake();
    this.buildRescueBase();
    this.buildGasStation();
    this.buildRepairStation();
    this.buildTownBuildings();
    this.buildClockTower();
    this.buildPlazaFountain();
    this.buildStreetLamps();
    this.buildForestTrees();
    this.buildMountainRing();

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
   */
  public groundHeightAt(x: number, z: number): number {
    // Rising mountain pass & summit in northeast (x > 10, z < -22)
    let h = 0;
    const summitDist = Math.hypot(x - 54, z + 52);
    if (summitDist < 48) {
      const t = 1 - summitDist / 48;
      h += t * t * 5.2;
    }

    // Gentle north ridge slope
    if (z < -30) {
      const t = Math.min(1, (-30 - z) / 55);
      h += t * t * 2.2;
    }

    // Outer perimeter valley bowl rise (beyond playable radius ~72m)
    const r = Math.hypot(x, z);
    if (r > 72) {
      const t = (r - 72) / 28;
      h += t * t * 7.5;
    }

    // Slight flat depression for frozen lake
    const lx = (x - WORLD_LANDMARKS.lake.x) / WORLD_LANDMARKS.lake.rx;
    const lz = (z - WORLD_LANDMARKS.lake.z) / WORLD_LANDMARKS.lake.rz;
    if (lx * lx + lz * lz < 1.0) {
      h = Math.min(h, -0.04);
    }
    return h;
  }

  public getSurfaceAt(x: number, z: number): SurfaceType {
    // Ice lake
    const lx = (x - WORLD_LANDMARKS.lake.x) / (WORLD_LANDMARKS.lake.rx - 1);
    const lz = (z - WORLD_LANDMARKS.lake.z) / (WORLD_LANDMARKS.lake.rz - 1);
    if (lx * lx + lz * lz <= 1.0) return 'ice';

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

    // Bright crisp snow canvas
    ctx.fillStyle = depthMult > 1.15 ? '#e4eef9' : '#f1f6fc';
    ctx.fillRect(0, 0, res, res);

    // Subtle soft terrain snow tint for Deep Forest & Alpine Pass
    const forest = this.worldToCanvasF(WORLD_LANDMARKS.forest.x, WORLD_LANDMARKS.forest.z);
    const fGrad = ctx.createRadialGradient(forest.cx, forest.cy, 8, forest.cx, forest.cy, 72);
    fGrad.addColorStop(0, 'rgba(195, 218, 238, 0.72)');
    fGrad.addColorStop(1, 'rgba(195, 218, 238, 0)');
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, 0, res, res);

    // Subtle underlying road outlines so players see routes beneath snow
    const roadW = (11 / this.worldSize) * res;
    ctx.strokeStyle = 'rgba(165, 185, 208, 0.55)';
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

    // Base / Gas / Repair concrete aprons (pre-cleared)
    const drawPad = (x: number, z: number, r: number, color: string) => {
      const p = this.worldToCanvasF(x, z);
      const rp = (r / this.worldSize) * res;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rp, 0, Math.PI * 2);
      ctx.fill();
    };
    drawPad(WORLD_LANDMARKS.base.x, WORLD_LANDMARKS.base.z, 9.5, '#3b4554');
    drawPad(WORLD_LANDMARKS.gas.x, WORLD_LANDMARKS.gas.z, 6.2, '#414b59');
    drawPad(WORLD_LANDMARKS.repair.x, WORLD_LANDMARKS.repair.z, 6.2, '#414b59');

    // Subtle snow speckles for surface texture
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (let i = 0; i < 650; i++) {
      ctx.fillRect((i * 73) % res, (i * 139) % res, 2, 2);
    }

    this.groundTexture.needsUpdate = true;
  }

  /**
   * Leave dual tire/track impressions behind any driving vehicle
   */
  public markTireTracks(x: number, z: number, yaw: number, halfTrack: number, width: number, isIce: boolean) {
    if (isIce) return;
    const perpX = Math.cos(yaw);
    const perpZ = -Math.sin(yaw);
    const res = this.canvasRes;
    const rw = Math.max(1.8, (width / this.worldSize) * res);
    const ctx = this.groundCtx;

    ctx.fillStyle = 'rgba(130, 152, 178, 0.24)';
    [-1, 1].forEach((side) => {
      const wx = x + perpX * halfTrack * side;
      const wz = z + perpZ * halfTrack * side;
      const p = this.worldToCanvasF(wx, wz);
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, rw, 0, Math.PI * 2);
      ctx.fill();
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
   * Loads mission-specific snow depth, mounds, obstacles, stranded vehicles, people, cargo & clear zones
   */
  public loadMission(level: LevelDefinition) {
    // Clear previous mission props
    while (this.missionGroup.children.length > 0) {
      this.missionGroup.remove(this.missionGroup.children[0]);
    }
    this.mounds = [];
    this.obstacles = [];
    this.strandedVehicles = [];
    this.strandedPeople = [];
    this.cargos = [];
    this.clearZones = [];
    this.winchLine.visible = false;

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

      // Visual boundary markers along clear zone edges (orange snow poles)
      const guideGroup = new THREE.Group();
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6);
      const poleMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.7 });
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
          const pole = new THREE.Mesh(poleGeo, poleMat);
          pole.position.set(px, this.groundHeightAt(px, pz) + 0.7, pz);
          guideGroup.add(pole);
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
    const moundGeo = new THREE.SphereGeometry(1, 10, 8);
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
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.42, 0.52, ob.length, 8),
          new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.88 })
        );
        trunk.rotation.z = Math.PI / 2;
        trunk.position.y = 0.5;
        trunk.castShadow = !this.isSoftwareGl;
        g.add(trunk);
        const foliage = new THREE.Mesh(
          new THREE.ConeGeometry(1.6, 3.0, 7),
          new THREE.MeshStandardMaterial({ color: 0x1e4620, roughness: 0.85 })
        );
        foliage.rotation.z = Math.PI / 2;
        foliage.position.set(-ob.length * 0.35, 1.05, 0);
        g.add(foliage);
      } else if (ob.kind === 'roadblock') {
        const barMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xc2410c, emissiveIntensity: 0.3, roughness: 0.5 });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(ob.length, 0.55, 0.35), barMat);
        bar.position.y = 0.95;
        g.add(bar);
        [-1, 1].forEach((side) => {
          const leg = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 1.2, 0.85),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
          );
          leg.position.set(side * (ob.length * 0.38), 0.6, 0);
          g.add(leg);
        });
      } else {
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(ob.length, 1.6, 2.2),
          new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.65 })
        );
        wall.position.y = 0.75;
        g.add(wall);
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
      const { group, hazardLights } = createStrandedVehicleMesh(sv.kind, sv.color);
      const gy = this.groundHeightAt(sv.x, sv.z);
      group.position.set(sv.x, gy, sv.z);
      group.rotation.y = sv.yaw;
      group.rotation.z = 0.1 * sv.stuckDepth; // tilted slightly in snowdrift
      this.missionGroup.add(group);

      const safeRing = this.createBeaconZone(sv.safeX, sv.safeZ, sv.safeRadius, 0x22c55e);
      safeRing.visible = false; // highlighted once winch attaches or near
      this.missionGroup.add(safeRing);

      this.strandedVehicles.push({
        id: sv.id,
        label: sv.label,
        kind: sv.kind,
        group,
        hazardLights,
        safeRing,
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
      });
    });

    // 5. Stranded People
    (level.strandedPeople || []).forEach((sp) => {
      const { group, leftArm, rightArm } = createStrandedPersonMesh(sp.jacketColor);
      group.position.set(sp.x, this.groundHeightAt(sp.x, sp.z), sp.z);
      const beaconRing = this.createGroundRing(2.8, 0xf43f5e);
      beaconRing.position.y = 0.12;
      group.add(beaconRing);
      // Tall soft rescue flare beam
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.5, 14, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.position.y = 7;
      group.add(beam);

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
        beaconRing,
        safeRing,
        x: sp.x,
        z: sp.z,
        safeX: sp.safeX,
        safeZ: sp.safeZ,
        safeRadius: sp.safeRadius,
        state: 'waiting',
      });
    });

    // 6. Cargo Tasks
    (level.cargos || []).forEach((c) => {
      const pickupGroup = this.createBeaconZone(c.pickupX, c.pickupZ, c.radius, 0xf59e0b);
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
    if (!visible) return;
    const attr = this.winchLine.geometry.attributes.position as THREE.BufferAttribute;
    const sag = Math.max(0.05, (1 - tension) * 1.1);
    for (let i = 0; i <= this.winchSegments; i++) {
      const t = i / this.winchSegments;
      const x = fromX + (toX - fromX) * t;
      const z = fromZ + (toZ - fromZ) * t;
      const y = fromY + (toY - fromY) * t - Math.sin(t * Math.PI) * sag;
      attr.setXYZ(i, x, Math.max(this.groundHeightAt(x, z) + 0.15, y), z);
    }
    attr.needsUpdate = true;

    if (tension > 0.78) this.winchMat.color.setHex(0xef4444);
    else if (tension > 0.45) this.winchMat.color.setHex(0xf59e0b);
    else this.winchMat.color.setHex(0x38bdf8);
  }

  public updateAnimations(timeSec: number) {
    // Blink hazard lights on stranded vehicles
    const blinkOn = Math.floor(timeSec * 3.2) % 2 === 0;
    for (const sv of this.strandedVehicles) {
      if (sv.rescued) continue;
      sv.hazardLights.forEach((hl) => {
        const mat = hl.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = blinkOn ? 2.5 : 0.15;
      });
      sv.safeRing.rotation.y = timeSec * 0.6;
    }

    // Animate waving arms on stranded people
    for (const sp of this.strandedPeople) {
      if (sp.state !== 'waiting') continue;
      sp.leftArm.rotation.z = 2.4 + Math.sin(timeSec * 7) * 0.35;
      sp.rightArm.rotation.z = -2.4 - Math.sin(timeSec * 7) * 0.35;
      sp.beaconRing.scale.setScalar(1 + Math.sin(timeSec * 4) * 0.08);
    }

    // Gently spin pickup rings
    for (const c of this.cargos) {
      if (c.state === 'waiting') c.pickupGroup.rotation.y = timeSec * 0.5;
      if (c.state === 'loaded') c.dropoffRing.rotation.y = timeSec * 0.6;
    }

    // Subtle rotation on station rings
    this.serviceRings.forEach((r, i) => {
      r.rotation.z = timeSec * (i % 2 === 0 ? 0.35 : -0.35);
    });
  }

  // ============ STATIC WORLD LANDMARKS ============

  private buildFrozenLake() {
    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        roughness: 0.12,
        metalness: 0.18,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.88,
      })
    );
    lake.rotation.x = -Math.PI / 2;
    lake.scale.set(WORLD_LANDMARKS.lake.rx, WORLD_LANDMARKS.lake.rz, 1);
    lake.position.set(WORLD_LANDMARKS.lake.x, 0.02, WORLD_LANDMARKS.lake.z);
    this.group.add(lake);

    // Subtle snowy edge rim
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.06, 32),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.78 })
    );
    rim.rotation.x = -Math.PI / 2;
    rim.scale.set(WORLD_LANDMARKS.lake.rx, WORLD_LANDMARKS.lake.rz, 1);
    rim.position.set(WORLD_LANDMARKS.lake.x, 0.04, WORLD_LANDMARKS.lake.z);
    this.group.add(rim);
  }

  private buildRescueBase() {
    const g = new THREE.Group();
    const { x, z } = WORLD_LANDMARKS.base;
    g.position.set(x, 0, z);

    const lodge = new THREE.Mesh(
      new THREE.BoxGeometry(11, 5.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.68 })
    );
    lodge.position.set(-2, 2.6, 5.5);
    lodge.castShadow = !this.isSoftwareGl;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 0.6, 9.2),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 })
    );
    roof.position.set(-2, 5.4, 5.5);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 3.4, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.7 })
    );
    door.position.set(-2, 1.7, 1.45);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.85, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 1.8 })
    );
    sign.position.set(-2, 4.45, 1.4);
    g.add(lodge, roof, door, sign);

    // Rescue dropoff/helipad ring
    const ring = this.createGroundRing(5.5, 0x38bdf8);
    ring.position.set(3.2, 0.08, -2.5);
    this.serviceRings.push(ring);
    g.add(ring);

    this.group.add(g);
    this.staticObstacles.push({ x: x - 2, z: z + 5.5, radius: 6, halfW: 5.8, halfD: 4.3, isBox: true });
  }

  private buildGasStation() {
    const { x, z } = WORLD_LANDMARKS.gas;
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(9.5, 0.5, 5.5),
      new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.42 })
    );
    canopy.position.set(0, 4.3, 3.0);
    const capSnow = new THREE.Mesh(
      new THREE.BoxGeometry(9.7, 0.28, 5.7),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.82 })
    );
    capSnow.position.set(0, 4.68, 3.0);
    g.add(canopy, capSnow);

    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.18, 4.3, 8);
    const pMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.35 });
    [[-3.8, 1.6], [3.8, 1.6], [-3.8, 4.4], [3.8, 4.4]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(pillarGeo, pMat);
      p.position.set(px, 2.15, pz);
      g.add(p);
    });

    const pump = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.8, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 })
    );
    pump.position.set(0, 0.9, 3.8);
    g.add(pump);

    const ring = this.createGroundRing(4.2, 0xf59e0b);
    ring.position.set(0, 0.08, -1.0);
    this.serviceRings.push(ring);
    g.add(ring);

    const light = new THREE.PointLight(0xffd080, 1.8, 16, 1.6);
    light.position.set(0, 3.6, 2.5);
    g.add(light);

    this.group.add(g);
    this.staticObstacles.push({ x, z: z + 3.8, radius: 1.5 });
  }

  private buildRepairStation() {
    const { x, z } = WORLD_LANDMARKS.repair;
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    const shed = new THREE.Mesh(
      new THREE.BoxGeometry(8.5, 4.4, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.6 })
    );
    shed.position.set(0, 2.2, 4.5);
    shed.castShadow = !this.isSoftwareGl;
    const snowRoof = new THREE.Mesh(
      new THREE.BoxGeometry(9.0, 0.45, 5.8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 })
    );
    snowRoof.position.set(0, 4.55, 4.5);
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.7, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 1.6 })
    );
    sign.position.set(0, 3.65, 1.85);
    g.add(shed, snowRoof, sign);

    const ring = this.createGroundRing(4.2, 0x10b981);
    ring.position.set(0, 0.08, -1.0);
    this.serviceRings.push(ring);
    g.add(ring);

    this.group.add(g);
    this.staticObstacles.push({ x, z: z + 4.5, radius: 4.5, halfW: 4.5, halfD: 2.9, isBox: true });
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
    const stone = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x7c4a2e, roughness: 0.78 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.8 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xff9f1c, emissiveIntensity: 1.5 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(7.2 * sc, 1.0 * sc, 6.2 * sc), stone);
    base.position.y = 0.5 * sc;
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.8 * sc, 3.0 * sc, 5.8 * sc), wood);
    body.position.y = 2.5 * sc;
    body.castShadow = !this.isSoftwareGl;
    g.add(base, body);

    const roofHalf = new THREE.Mesh(new THREE.BoxGeometry(4.4 * sc, 0.36 * sc, 6.8 * sc), snow);
    const rL = roofHalf.clone();
    rL.position.set(-1.8 * sc, 4.65 * sc, 0);
    rL.rotation.z = 0.55;
    const rR = roofHalf.clone();
    rR.position.set(1.8 * sc, 4.65 * sc, 0);
    rR.rotation.z = -0.55;
    g.add(rL, rR);

    const winGeo = new THREE.BoxGeometry(0.95 * sc, 1.05 * sc, 0.1 * sc);
    [[-1.8, 2.55, 2.95], [1.8, 2.55, 2.95], [-1.8, 2.55, -2.95], [1.8, 2.55, -2.95]].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(winGeo, glow);
      w.position.set(wx * sc, wy * sc, wz * sc);
      g.add(w);
    });

    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.9 * sc, 3.2 * sc, 0.9 * sc), stone);
    chim.position.set(1.5 * sc, 4.1 * sc, 1.0 * sc);
    g.add(chim);
    return g;
  }

  private buildClockTower() {
    const g = new THREE.Group();
    g.position.set(0, this.groundHeightAt(0, -34), -34);
    const stone = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5c3826, roughness: 0.78 });
    const clockMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfcd34d, emissiveIntensity: 1.4 });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.2, 5.8), stone);
    base.position.y = 1.6;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.4, 9.2, 4.4), wood);
    shaft.position.y = 7.8;
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.2, 16), clockMat);
    face.rotation.x = Math.PI / 2;
    face.position.set(0, 10.6, 2.25);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.2, 5.4, 4), spireMat);
    spire.position.y = 15.1;
    spire.rotation.y = Math.PI / 4;
    g.add(base, shaft, face, spire);
    this.group.add(g);
    this.staticObstacles.push({ x: 0, z: -34, radius: 3.8, halfW: 3.0, halfD: 3.0, isBox: true });
  }

  private buildPlazaFountain() {
    const g = new THREE.Group();
    const basin = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 3.8, 0.85, 16),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 })
    );
    basin.position.y = 0.42;
    const crystal = new THREE.Mesh(
      new THREE.ConeGeometry(1.3, 3.2, 6),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.16, metalness: 0.25 })
    );
    crystal.position.y = 2.0;
    g.add(basin, crystal);

    // Cute Snowman
    const sm = new THREE.Group();
    sm.position.set(4.5, 0, 2.5);
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 8), snowMat);
    b1.position.y = 0.55;
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), snowMat);
    b2.position.y = 1.32;
    const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), snowMat);
    b3.position.y = 1.86;
    const scarf = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.08, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 })
    );
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.6;
    sm.add(b1, b2, b3, scarf);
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

    spots.forEach(([x, z]) => {
      const y = this.groundHeightAt(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.6, 6), poleMat);
      pole.position.set(x, y + 1.8, z);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), globeMat);
      lantern.position.set(x, y + 3.7, z);
      this.group.add(pole, lantern);
      const pl = new THREE.PointLight(0xffbe5c, 1.1, 13, 1.8);
      pl.position.set(x, y + 3.6, z);
      this.streetLights.push(pl);
      this.group.add(pl);
    });
  }

  private buildForestTrees() {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2f1d, roughness: 0.88 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x1b4332, roughness: 0.82 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 });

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

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 1.8, 6);
    const b1Geo = new THREE.ConeGeometry(2.0, 2.3, 6);
    const b2Geo = new THREE.ConeGeometry(1.45, 2.0, 6);
    const capGeo = new THREE.ConeGeometry(1.05, 0.9, 6);

    treeCoords.forEach((tc) => {
      const tg = new THREE.Group();
      const t = new THREE.Mesh(trunkGeo, trunkMat);
      t.position.y = 0.9;
      const b1 = new THREE.Mesh(b1Geo, leafMat);
      b1.position.y = 2.4;
      const b2 = new THREE.Mesh(b2Geo, leafMat);
      b2.position.y = 3.6;
      const c = new THREE.Mesh(capGeo, capMat);
      c.position.y = 4.4;
      tg.add(t, b1, b2, c);
      tg.scale.setScalar(tc.sc);
      tg.position.set(tc.x, this.groundHeightAt(tc.x, tc.z), tc.z);
      this.group.add(tg);

      this.staticObstacles.push({ x: tc.x, z: tc.z, radius: 1.0 * tc.sc });
    });
  }

  private buildMountainRing() {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95, flatShading: true });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.82, flatShading: true });
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const dist = 104 + Math.sin(i * 2.1) * 10;
      const h = 38 + Math.cos(i * 1.7) * 14;
      const r = 24 + Math.sin(i * 1.3) * 5;
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), rockMat);
      peak.position.set(Math.cos(a) * dist, h * 0.4 - 4, Math.sin(a) * dist);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.48, h * 0.4, 7), snowMat);
      cap.position.y = h * 0.3;
      peak.add(cap);
      this.group.add(peak);
    }
  }

  public dispose() {
    this.groundTexture.dispose();
    this.groundGeo.dispose();
    this.winchMat.dispose();
  }
}
