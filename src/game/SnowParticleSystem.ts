import * as THREE from 'three';
import { WeatherMode } from './types';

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
  private windX = 0.8;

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
      size: 0.42,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.ambientGeo, this.ambientMat));

    // 2. Pooled Snow Spray / Burst
    this.sprayPos = new Float32Array(this.sprayCount * 3);
    this.sprayVel = new Float32Array(this.sprayCount * 3);
    this.sprayLife = new Float32Array(this.sprayCount);
    for (let i = 0; i < this.sprayCount; i++) this.sprayPos[i * 3 + 1] = -999;
    this.sprayGeo = new THREE.BufferGeometry();
    this.sprayGeo.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3));
    const sprayMat = new THREE.PointsMaterial({
      color: 0xf8fbff,
      size: 0.58,
      transparent: true,
      opacity: 0.9,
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
      size: 0.95,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.group.add(new THREE.Points(this.smokeGeo, smokeMat));
  }

  public setWeather(weather: WeatherMode) {
    if (weather === 'blizzard' || weather === 'night_blizzard') {
      this.windX = 8.5;
      this.ambientMat.size = 0.55;
      this.ambientMat.opacity = 0.92;
    } else if (weather === 'flurries') {
      this.windX = 2.4;
      this.ambientMat.size = 0.42;
      this.ambientMat.opacity = 0.78;
    } else {
      this.windX = 0.6;
      this.ambientMat.size = 0.32;
      this.ambientMat.opacity = 0.48;
    }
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

  public update(dt: number, px: number, pz: number) {
    const half = 60;
    for (let i = 0; i < this.ambientCount; i++) {
      let x = this.ambientPos[i * 3] + (this.ambientVel[i * 3] + this.windX) * dt;
      let y = this.ambientPos[i * 3 + 1] + this.ambientVel[i * 3 + 1] * dt;
      let z = this.ambientPos[i * 3 + 2] + this.ambientVel[i * 3 + 2] * dt;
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
  }

  public dispose() {
    this.ambientGeo.dispose();
    this.sprayGeo.dispose();
    this.smokeGeo.dispose();
  }
}
