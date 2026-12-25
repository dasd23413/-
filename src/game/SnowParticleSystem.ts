import * as THREE from 'three';
import { WeatherMode } from './types';

/**
 * v11 P5: soft round sprite for smoke / sparks — without a map, WebGL PointsMaterial draws hard squares.
 * `core` = alpha at centre, `mid` = alpha at 45 % radius; fades to 0 at the rim.
 */
function makeSoftDotTexture(core: number, mid: number): THREE.Texture | null {
  try {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(255,255,255,${core})`);
    g.addColorStop(0.45, `rgba(255,255,255,${mid})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

/**
 * Pooled procedural particle system for weather snow, plow spray, tire roost, bursts & chimney smoke
 */
export class SnowParticleSystem {
  public readonly group = new THREE.Group();

  private ambientCount = 700;
  private ambientGeo: THREE.BufferGeometry;
  private ambientPos: Float32Array;
  private ambientVel: Float32Array;
  private ambientMat: THREE.PointsMaterial;
  // v11 art: near "veil" layer — large soft flakes racing across the lens → foreground / background depth
  private nearCount: number;
  private nearGeo: THREE.BufferGeometry;
  private nearPos: Float32Array;
  private nearVel: Float32Array;
  private nearMat: THREE.PointsMaterial;
  // v14 P5: far layer — tiny high-altitude flakes drifting over a 95 m radius for three-plane depth
  private farCount: number;
  private farGeo: THREE.BufferGeometry;
  private farPos: Float32Array;
  private farVel: Float32Array;
  private farMat: THREE.PointsMaterial;
  private windX = 0.8;
  private windZ = 0;
  private density = 1;

  private sprayCount = 220;
  private sprayGeo: THREE.BufferGeometry;
  private sprayPos: Float32Array;
  private sprayVel: Float32Array;
  private sprayLife: Float32Array;
  private sprayIdx = 0;

  private smokeCount = 90;
  private smokeGeo: THREE.BufferGeometry;
  private smokePos: Float32Array;
  private smokeLife: Float32Array;
  private smokeIdx = 0;

  // v11 P5: engine damage smoke (dark, driven by health tiers) + collision sparks
  private dmgCount = 70;
  private dmgGeo: THREE.BufferGeometry;
  private dmgPos: Float32Array;
  private dmgVel: Float32Array;
  private dmgLife: Float32Array;
  private dmgIdx = 0;
  private dmgMaxLife: Float32Array;
  private dmgPoints: THREE.Points;

  private sparkCount = 70;
  private sparkGeo: THREE.BufferGeometry;
  private sparkPos: Float32Array;
  private sparkVel: Float32Array;
  private sparkLife: Float32Array;
  private sparkIdx = 0;
  private sparkPoints: THREE.Points;
  private sparkEmissions = 0;
  private dmgEmissions = 0;

  constructor(isSoftwareGl: boolean) {
    if (isSoftwareGl) {
      this.ambientCount = 320;
    }

    // 1. Falling Snow
    this.ambientPos = new Float32Array(this.ambientCount * 3);
    this.ambientVel = new Float32Array(this.ambientCount * 3);
    for (let i = 0; i < this.ambientCount; i++) {
      this.ambientPos[i * 3] = (Math.random() - 0.5) * 120;
      this.ambientPos[i * 3 + 1] = Math.random() * 32;
      this.ambientPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
      this.ambientVel[i * 3] = (Math.random() - 0.5) * 1.4;
      this.ambientVel[i * 3 + 1] = -2.2 - Math.random() * 2.2;
      this.ambientVel[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
    }
    this.ambientGeo = new THREE.BufferGeometry();
    this.ambientGeo.setAttribute('position', new THREE.BufferAttribute(this.ambientPos, 3));
    this.ambientMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.58,
      map: makeSoftDotTexture(0.95, 0.45),
      transparent: true,
      opacity: 0.7,
      alphaTest: 0.06,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.ambientGeo, this.ambientMat));

    // 1b. v11 art — near veil: big soft flakes that streak past the lens in flurries / blizzard.
    // Gives the snowfall a near/far parallax so heavy-weather chapters read with real depth.
    this.nearCount = isSoftwareGl ? 90 : 190;
    this.nearPos = new Float32Array(this.nearCount * 3);
    this.nearVel = new Float32Array(this.nearCount * 3);
    for (let i = 0; i < this.nearCount; i++) {
      this.nearPos[i * 3] = (Math.random() - 0.5) * 44;
      this.nearPos[i * 3 + 1] = 0.4 + Math.random() * 14;
      this.nearPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
      this.nearVel[i * 3] = (Math.random() - 0.5) * 2.4;
      this.nearVel[i * 3 + 1] = -2.8 - Math.random() * 2.6;
      this.nearVel[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
    }
    this.nearGeo = new THREE.BufferGeometry();
    this.nearGeo.setAttribute('position', new THREE.BufferAttribute(this.nearPos, 3));
    this.nearMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.05,
      map: makeSoftDotTexture(0.55, 0.2),
      transparent: true,
      opacity: 0.3,
      alphaTest: 0.04,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.nearGeo, this.nearMat));

    // 1c. v14 P5 — far layer: tiny slow flakes over a wide radius (far / mid / near = 3 depth planes)
    this.farCount = isSoftwareGl ? 160 : 420;
    this.farPos = new Float32Array(this.farCount * 3);
    this.farVel = new Float32Array(this.farCount * 3);
    for (let i = 0; i < this.farCount; i++) {
      this.farPos[i * 3] = (Math.random() - 0.5) * 190;
      this.farPos[i * 3 + 1] = Math.random() * 42;
      this.farPos[i * 3 + 2] = (Math.random() - 0.5) * 190;
      this.farVel[i * 3] = (Math.random() - 0.5) * 1.0;
      this.farVel[i * 3 + 1] = -1.0 - Math.random() * 1.3;
      this.farVel[i * 3 + 2] = (Math.random() - 0.5) * 1.0;
    }
    this.farGeo = new THREE.BufferGeometry();
    this.farGeo.setAttribute('position', new THREE.BufferAttribute(this.farPos, 3));
    this.farMat = new THREE.PointsMaterial({
      color: 0xe6f0ff,
      size: 0.4,
      map: makeSoftDotTexture(0.85, 0.35),
      transparent: true,
      opacity: 0.38,
      alphaTest: 0.06,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const farPoints = new THREE.Points(this.farGeo, this.farMat);
    farPoints.frustumCulled = false;
    this.group.add(farPoints);

    // 2. Pooled Snow Spray / Burst
    this.sprayPos = new Float32Array(this.sprayCount * 3);
    this.sprayVel = new Float32Array(this.sprayCount * 3);
    this.sprayLife = new Float32Array(this.sprayCount);
    for (let i = 0; i < this.sprayCount; i++) this.sprayPos[i * 3 + 1] = -999;
    this.sprayGeo = new THREE.BufferGeometry();
    this.sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: 0xf8fbff,
      size: 0.92,
      map: makeSoftDotTexture(0.9, 0.42),
      transparent: true,
      opacity: 0.88,
      alphaTest: 0.05,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.sprayGeo, sprayMat));

    // 3. Chimney Smoke
    this.smokePos = new Float32Array(this.smokeCount * 3);
    this.smokeLife = new Float32Array(this.smokeCount);
    for (let i = 0; i < this.smokeCount; i++) this.smokePos[i * 3 + 1] = -999;
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.smokePos, 3));
    const smokeMat = new THREE.PointsMaterial({
      color: 0xdbe4ee,
      size: 1.25,
      map: makeSoftDotTexture(0.75, 0.35),
      transparent: true,
      opacity: 0.36,
      alphaTest: 0.03,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.smokeGeo, smokeMat));

    // 4. Engine damage smoke (dark grey plume from a wounded hood)
    this.dmgPos = new Float32Array(this.dmgCount * 3);
    this.dmgVel = new Float32Array(this.dmgCount * 3);
    this.dmgLife = new Float32Array(this.dmgCount);
    this.dmgMaxLife = new Float32Array(this.dmgCount);
    for (let i = 0; i < this.dmgCount; i++) this.dmgPos[i * 3 + 1] = -999;
    this.dmgGeo = new THREE.BufferGeometry();
    this.dmgGeo.setAttribute('position', new THREE.BufferAttribute(this.dmgPos, 3));
    const dmgMat = new THREE.PointsMaterial({
      color: 0x343b42,
      size: 1.7,
      map: makeSoftDotTexture(0.92, 0.5),
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.dmgPoints = new THREE.Points(this.dmgGeo, dmgMat);
    this.dmgPoints.visible = false;
    this.dmgPoints.frustumCulled = false;
    this.group.add(this.dmgPoints);

    // 5. Collision sparks (hot orange, short-lived, gravity-driven)
    this.sparkPos = new Float32Array(this.sparkCount * 3);
    this.sparkVel = new Float32Array(this.sparkCount * 3);
    this.sparkLife = new Float32Array(this.sparkCount);
    for (let i = 0; i < this.sparkCount; i++) this.sparkPos[i * 3 + 1] = -999;
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0xffb04a,
      size: 0.42,
      map: makeSoftDotTexture(1.0, 0.35),
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, sparkMat);
    this.sparkPoints.visible = false;
    this.sparkPoints.frustumCulled = false;
    this.group.add(this.sparkPoints);
  }

  /**
   * v9 P5: weather sets the base look; chapter env (density 0.3..1, wind vector) comes on top of it.
   */
  public setWeather(weather: WeatherMode, env?: { density?: number; windX?: number; windZ?: number }) {
    if (weather === 'blizzard' || weather === 'night_blizzard') {
      this.windX = 8.5;
      this.windZ = 0;
      // v15 P9: thinner near veil + smaller flakes — the blizzard no longer white-outs the frame,
      // so terrain, obstacles and the route stay readable while the storm still feels violent.
      this.ambientMat.size = 0.62;
      this.ambientMat.opacity = 0.86;
      this.nearMat.size = 1.1;
      this.nearMat.opacity = 0.3;
      this.nearMat.color.setHex(0xf2f7ff);
      this.farMat.size = 0.5;
      this.farMat.opacity = 0.62;
    } else if (weather === 'flurries') {
      this.windX = 2.4;
      this.windZ = 0;
      this.ambientMat.size = 0.56;
      this.ambientMat.opacity = 0.78;
      this.nearMat.size = 1.05;
      this.nearMat.opacity = 0.32;
      this.nearMat.color.setHex(0xffffff);
      this.farMat.size = 0.42;
      this.farMat.opacity = 0.44;
    } else {
      this.windX = 0.6;
      this.windZ = 0;
      this.ambientMat.size = 0.5;
      this.ambientMat.opacity = 0.48;
      this.nearMat.size = 0.82;
      this.nearMat.opacity = 0.16;
      this.nearMat.color.setHex(0xffffff);
      this.farMat.size = 0.34;
      this.farMat.opacity = 0.26;
    }
    if (env?.windX !== undefined) this.windX = env.windX;
    if (env?.windZ !== undefined) this.windZ = env.windZ;
    this.density = Math.max(0.2, Math.min(1, env?.density ?? 1));
    const visible = Math.max(60, Math.round(this.ambientCount * this.density));
    this.ambientGeo.setDrawRange(0, visible);
    this.ambientMat.opacity *= Math.min(1, 0.55 + this.density * 0.45);
    // near veil scales with the chapter storm density
    const nearVisible = Math.max(20, Math.round(this.nearCount * Math.min(1, 0.35 + this.density * 0.65)));
    this.nearGeo.setDrawRange(0, nearVisible);
    const farVisible = Math.max(40, Math.round(this.farCount * Math.min(1, 0.3 + this.density * 0.7)));
    this.farGeo.setDrawRange(0, farVisible);
  }

  /** v14 P5 diagnostics: three-plane snowfall counts */
  public getLayerDebug() {
    return {
      farTotal: this.farCount,
      farVisible: this.farGeo.drawRange.count,
      midTotal: this.ambientCount,
      midVisible: this.ambientGeo.drawRange.count,
      nearTotal: this.nearCount,
      nearVisible: this.nearGeo.drawRange.count,
      layers: 3,
    };
  }

  /** Diagnostics for tests / E2E */
  public getAmbientVisibleCount(): number {
    return this.ambientGeo.drawRange.count;
  }

  public getWind(): { x: number; z: number; density: number } {
    return { x: this.windX, z: this.windZ, density: this.density };
  }

  public emitSpray(x: number, y: number, z: number, dirX: number, dirZ: number, count = 2, speed = 4.5) {
    for (let c = 0; c < count; c++) {
      const i = this.sprayIdx;
      this.sprayPos[i * 3] = x + (Math.random() - 0.5) * 0.35;
      this.sprayPos[i * 3 + 1] = y + Math.random() * 0.2;
      this.sprayPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      this.sprayVel[i * 3] = dirX * speed + (Math.random() - 0.5) * 1.4;
      this.sprayVel[i * 3 + 1] = 2.0 + Math.random() * 2.8;
      this.sprayVel[i * 3 + 2] = dirZ * speed + (Math.random() - 0.5) * 1.4;
      this.sprayLife[i] = 0.42 + Math.random() * 0.35;
      this.sprayIdx = (this.sprayIdx + 1) % this.sprayCount;
    }
  }

  public emitBurst(x: number, y: number, z: number, count = 22) {
    for (let c = 0; c < count; c++) {
      const i = this.sprayIdx;
      const a = Math.random() * Math.PI * 2;
      const sp = 3.5 + Math.random() * 6.0;
      this.sprayPos[i * 3] = x + (Math.random() - 0.5) * 0.9;
      this.sprayPos[i * 3 + 1] = y + 0.35 + Math.random() * 0.6;
      this.sprayPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.9;
      this.sprayVel[i * 3] = Math.cos(a) * sp;
      this.sprayVel[i * 3 + 1] = 3.2 + Math.random() * 4.0;
      this.sprayVel[i * 3 + 2] = Math.sin(a) * sp;
      this.sprayLife[i] = 0.65 + Math.random() * 0.45;
      this.sprayIdx = (this.sprayIdx + 1) % this.sprayCount;
    }
  }

  public emitSmoke(chimneys: THREE.Vector3[]) {
    for (let c = 0; c < chimneys.length; c++) {
      if (Math.random() > 0.16) continue;
      const ch = chimneys[c];
      const i = this.smokeIdx;
      this.smokePos[i * 3] = ch.x + (Math.random() - 0.5) * 0.25;
      this.smokePos[i * 3 + 1] = ch.y;
      this.smokePos[i * 3 + 2] = ch.z + (Math.random() - 0.5) * 0.25;
      this.smokeLife[i] = 2.4 + Math.random() * 1.4;
      this.smokeIdx = (this.smokeIdx + 1) % this.smokeCount;
    }
  }

  /**
   * v11 P5: dark damage smoke. `intensity` 0..1 (0.5 = light grey damage tier, 1 = critical).
   * Emits probabilistically per call so GameManager can call it every frame.
   */
  public emitEngineSmoke(x: number, y: number, z: number, intensity = 0.5) {
    const chance = 0.08 + Math.max(0, Math.min(1, intensity)) * 0.22;
    if (Math.random() > chance) return;
    const n = intensity > 0.6 ? 2 : 1;
    for (let c = 0; c < n; c++) {
      const i = this.dmgIdx;
      this.dmgPos[i * 3] = x + (Math.random() - 0.5) * 0.35;
      this.dmgPos[i * 3 + 1] = y + Math.random() * 0.15;
      this.dmgPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.35;
      this.dmgVel[i * 3] = (Math.random() - 0.5) * 0.7 + this.windX * 0.08;
      this.dmgVel[i * 3 + 1] = 1.7 + Math.random() * 1.4 + intensity * 0.8;
      this.dmgVel[i * 3 + 2] = (Math.random() - 0.5) * 0.7;
      this.dmgMaxLife[i] = 1.1 + Math.random() * 0.9 + intensity * 0.5;
      this.dmgLife[i] = this.dmgMaxLife[i];
      this.dmgIdx = (this.dmgIdx + 1) % this.dmgCount;
      this.dmgEmissions++;
    }
    this.dmgPoints.visible = true;
  }

  /** v11 P5: collision sparks — hot metal against snow-plow blade / chassis */
  public emitSparks(x: number, y: number, z: number, count = 10, dirX = 0, dirZ = 0) {
    const n = Math.max(1, Math.min(count, this.sparkCount));
    for (let c = 0; c < n; c++) {
      const i = this.sparkIdx;
      const a = Math.random() * Math.PI * 2;
      const sp = 1.6 + Math.random() * 4.2;
      this.sparkPos[i * 3] = x + (Math.random() - 0.5) * 0.25;
      this.sparkPos[i * 3 + 1] = y + Math.random() * 0.25;
      this.sparkPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.25;
      this.sparkVel[i * 3] = Math.cos(a) * sp + dirX * 2.2;
      this.sparkVel[i * 3 + 1] = 1.4 + Math.random() * 3.2;
      this.sparkVel[i * 3 + 2] = Math.sin(a) * sp + dirZ * 2.2;
      this.sparkLife[i] = 0.22 + Math.random() * 0.34;
      this.sparkIdx = (this.sparkIdx + 1) % this.sparkCount;
      this.sparkEmissions++;
    }
    this.sparkPoints.visible = true;
  }

  /** Diagnostics for tests / E2E */
  public getEffectDebug() {
    let dmgAlive = 0;
    for (let i = 0; i < this.dmgCount; i++) if (this.dmgLife[i] > 0) dmgAlive++;
    let sparkAlive = 0;
    for (let i = 0; i < this.sparkCount; i++) if (this.sparkLife[i] > 0) sparkAlive++;
    return {
      dmgAlive,
      sparkAlive,
      dmgEmissions: this.dmgEmissions,
      sparkEmissions: this.sparkEmissions,
      dmgVisible: this.dmgPoints.visible,
      sparkVisible: this.sparkPoints.visible,
    };
  }

  public update(dt: number, px: number, pz: number) {
    const half = 60;
    for (let i = 0; i < this.ambientCount; i++) {
      let x = this.ambientPos[i * 3] + (this.ambientVel[i * 3] + this.windX) * dt;
      let y = this.ambientPos[i * 3 + 1] + this.ambientVel[i * 3 + 1] * dt;
      let z = this.ambientPos[i * 3 + 2] + (this.ambientVel[i * 3 + 2] + this.windZ) * dt;
      if (y < 0) {
        y = 28 + Math.random() * 6;
        x = px + (Math.random() - 0.5) * half * 2;
        z = pz + (Math.random() - 0.5) * half * 2;
      }
      if (x - px > half) x -= half * 2;
      else if (x - px < -half) x += half * 2;
      if (z - pz > half) z -= half * 2;
      else if (z - pz < -half) z += half * 2;
      this.ambientPos[i * 3] = x;
      this.ambientPos[i * 3 + 1] = y;
      this.ambientPos[i * 3 + 2] = z;
    }
    this.ambientGeo.attributes.position.needsUpdate = true;

    // v11 art — near veil: same wind field, larger radius, faster wind coupling so close flakes streak by
    {
      const halfNear = 22;
      for (let i = 0; i < this.nearCount; i++) {
        let x = this.nearPos[i * 3] + (this.nearVel[i * 3] + this.windX * 1.55) * dt;
        let y = this.nearPos[i * 3 + 1] + this.nearVel[i * 3 + 1] * dt;
        let z = this.nearPos[i * 3 + 2] + (this.nearVel[i * 3 + 2] + this.windZ * 1.55) * dt;
        if (y < 0.2) {
          y = 10 + Math.random() * 8;
          x = px + (Math.random() - 0.5) * halfNear * 2;
          z = pz + (Math.random() - 0.5) * halfNear * 2;
        }
        if (x - px > halfNear) x -= halfNear * 2;
        else if (x - px < -halfNear) x += halfNear * 2;
        if (z - pz > halfNear) z -= halfNear * 2;
        else if (z - pz < -halfNear) z += halfNear * 2;
        this.nearPos[i * 3] = x;
        this.nearPos[i * 3 + 1] = y;
        this.nearPos[i * 3 + 2] = z;
      }
      this.nearGeo.attributes.position.needsUpdate = true;
    }

    // v14 P5 — far layer: wide radius, slow fall, weak wind coupling so distant flakes read as drifting haze
    {
      const halfFar = 95;
      const wf = 0.6;
      for (let i = 0; i < this.farCount; i++) {
        let x = this.farPos[i * 3] + (this.farVel[i * 3] + this.windX * wf) * dt;
        let y = this.farPos[i * 3 + 1] + this.farVel[i * 3 + 1] * dt;
        let z = this.farPos[i * 3 + 2] + (this.farVel[i * 3 + 2] + this.windZ * wf) * dt;
        if (y < 0) {
          y = 34 + Math.random() * 8;
          x = px + (Math.random() - 0.5) * halfFar * 2;
          z = pz + (Math.random() - 0.5) * halfFar * 2;
        }
        if (x - px > halfFar) x -= halfFar * 2;
        else if (x - px < -halfFar) x += halfFar * 2;
        if (z - pz > halfFar) z -= halfFar * 2;
        else if (z - pz < -halfFar) z += halfFar * 2;
        this.farPos[i * 3] = x;
        this.farPos[i * 3 + 1] = y;
        this.farPos[i * 3 + 2] = z;
      }
      this.farGeo.attributes.position.needsUpdate = true;
    }

    for (let i = 0; i < this.sprayCount; i++) {
      if (this.sprayLife[i] <= 0) continue;
      this.sprayLife[i] -= dt;
      this.sprayVel[i * 3 + 1] -= 13.5 * dt;
      this.sprayPos[i * 3] += this.sprayVel[i * 3] * dt;
      this.sprayPos[i * 3 + 1] += this.sprayVel[i * 3 + 1] * dt;
      this.sprayPos[i * 3 + 2] += this.sprayVel[i * 3 + 2] * dt;
      if (this.sprayLife[i] <= 0) this.sprayPos[i * 3 + 1] = -999;
    }
    this.sprayGeo.attributes.position.needsUpdate = true;

    for (let i = 0; i < this.smokeCount; i++) {
      if (this.smokeLife[i] <= 0) continue;
      this.smokeLife[i] -= dt;
      this.smokePos[i * 3 + 1] += 1.25 * dt;
      this.smokePos[i * 3] += 0.45 * dt;
      if (this.smokeLife[i] <= 0) this.smokePos[i * 3 + 1] = -999;
    }
    this.smokeGeo.attributes.position.needsUpdate = true;

    // Damage smoke: rises, drifts with wind, fades
    let dmgAlive = false;
    for (let i = 0; i < this.dmgCount; i++) {
      if (this.dmgLife[i] <= 0) continue;
      this.dmgLife[i] -= dt;
      this.dmgPos[i * 3] += (this.dmgVel[i * 3] + this.windX * 0.25) * dt;
      this.dmgPos[i * 3 + 1] += this.dmgVel[i * 3 + 1] * dt;
      this.dmgPos[i * 3 + 2] += (this.dmgVel[i * 3 + 2] + this.windZ * 0.25) * dt;
      this.dmgVel[i * 3 + 1] = Math.max(0.5, this.dmgVel[i * 3 + 1] - 0.35 * dt);
      if (this.dmgLife[i] <= 0) this.dmgPos[i * 3 + 1] = -999;
      else dmgAlive = true;
    }
    if (dmgAlive) {
      this.dmgGeo.attributes.position.needsUpdate = true;
    } else if (this.dmgPoints.visible) {
      this.dmgGeo.attributes.position.needsUpdate = true;
      this.dmgPoints.visible = false;
    }

    // Collision sparks: ballistic arcs
    let sparkAlive = false;
    for (let i = 0; i < this.sparkCount; i++) {
      if (this.sparkLife[i] <= 0) continue;
      this.sparkLife[i] -= dt;
      this.sparkVel[i * 3 + 1] -= 15 * dt;
      this.sparkPos[i * 3] += this.sparkVel[i * 3] * dt;
      this.sparkPos[i * 3 + 1] += this.sparkVel[i * 3 + 1] * dt;
      this.sparkPos[i * 3 + 2] += this.sparkVel[i * 3 + 2] * dt;
      if (this.sparkLife[i] <= 0) this.sparkPos[i * 3 + 1] = -999;
      else sparkAlive = true;
    }
    if (sparkAlive) {
      this.sparkGeo.attributes.position.needsUpdate = true;
    } else if (this.sparkPoints.visible) {
      this.sparkGeo.attributes.position.needsUpdate = true;
      this.sparkPoints.visible = false;
    }
  }

  public dispose() {
    this.ambientGeo.dispose();
    this.nearGeo.dispose();
    this.sprayGeo.dispose();
    this.smokeGeo.dispose();
    this.dmgGeo.dispose();
    this.sparkGeo.dispose();
  }
}
