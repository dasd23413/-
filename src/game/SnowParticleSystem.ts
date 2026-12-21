import * as THREE from 'three';

/**
 * Procedural Snow Particle Systems
 * Handles ambient falling snow, snowplow blade spray, drift roost tails,
 * snow mound explosion bursts, and chimney smoke.
 */
export class SnowParticleSystem {
  public group: THREE.Group;

  // 1. Ambient Falling Snow
  private ambientCount = 900;
  private ambientGeometry: THREE.BufferGeometry;
  private ambientPoints: THREE.Points;
  private ambientPositions: Float32Array;
  private ambientVelocities: Float32Array;

  // 2. Pooled Snow Burst Particles (plowing spray & mound hits)
  private sprayCount = 200;
  private sprayGeometry: THREE.BufferGeometry;
  private sprayPoints: THREE.Points;
  private sprayPositions: Float32Array;
  private sprayVelocities: Float32Array;
  private sprayLifetimes: Float32Array;
  private sprayIndex = 0;

  // 3. Chimney Smoke Particles
  private smokeCount = 120;
  private smokeGeometry: THREE.BufferGeometry;
  private smokePoints: THREE.Points;
  private smokePositions: Float32Array;
  private smokeLifetimes: Float32Array;
  private smokeIndex = 0;

  constructor() {
    this.group = new THREE.Group();

    // --- 1. Ambient Falling Snow Flakes ---
    this.ambientPositions = new Float32Array(this.ambientCount * 3);
    this.ambientVelocities = new Float32Array(this.ambientCount * 3);

    for (let i = 0; i < this.ambientCount; i++) {
      this.ambientPositions[i * 3] = (Math.random() - 0.5) * 160;
      this.ambientPositions[i * 3 + 1] = Math.random() * 35;
      this.ambientPositions[i * 3 + 2] = (Math.random() - 0.5) * 160;

      this.ambientVelocities[i * 3] = (Math.random() - 0.5) * 1.5; // slight horizontal drift
      this.ambientVelocities[i * 3 + 1] = -2.5 - Math.random() * 2.5; // fall speed
      this.ambientVelocities[i * 3 + 2] = (Math.random() - 0.5) * 1.5;
    }

    this.ambientGeometry = new THREE.BufferGeometry();
    this.ambientGeometry.setAttribute('position', new THREE.BufferAttribute(this.ambientPositions, 3));

    const ambientMaterial = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.35,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.ambientPoints = new THREE.Points(this.ambientGeometry, ambientMaterial);
    this.group.add(this.ambientPoints);

    // --- 2. Pooled Snow Spray Particles ---
    this.sprayPositions = new Float32Array(this.sprayCount * 3);
    this.sprayVelocities = new Float32Array(this.sprayCount * 3);
    this.sprayLifetimes = new Float32Array(this.sprayCount);

    for (let i = 0; i < this.sprayCount; i++) {
      this.sprayPositions[i * 3 + 1] = -999; // hidden initially
      this.sprayLifetimes[i] = 0;
    }

    this.sprayGeometry = new THREE.BufferGeometry();
    this.sprayGeometry.setAttribute('position', new THREE.BufferAttribute(this.sprayPositions, 3));

    const sprayMaterial = new THREE.PointsMaterial({
      color: 0xf1f8ff,
      size: 0.55,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.sprayPoints = new THREE.Points(this.sprayGeometry, sprayMaterial);
    this.group.add(this.sprayPoints);

    // --- 3. Chimney Smoke ---
    this.smokePositions = new Float32Array(this.smokeCount * 3);
    this.smokeLifetimes = new Float32Array(this.smokeCount);
    for (let i = 0; i < this.smokeCount; i++) {
      this.smokePositions[i * 3 + 1] = -999;
      this.smokeLifetimes[i] = 0;
    }

    this.smokeGeometry = new THREE.BufferGeometry();
    this.smokeGeometry.setAttribute('position', new THREE.BufferAttribute(this.smokePositions, 3));

    const smokeMaterial = new THREE.PointsMaterial({
      color: 0xd8e2ed,
      size: 0.85,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.smokePoints = new THREE.Points(this.smokeGeometry, smokeMaterial);
    this.group.add(this.smokePoints);
  }

  /**
   * Spawns snow spray from plow blade or tires
   */
  public emitSnowSpray(
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirZ: number,
    count = 3,
    speed = 5.0
  ) {
    for (let c = 0; c < count; c++) {
      const idx = this.sprayIndex;
      this.sprayPositions[idx * 3] = originX + (Math.random() - 0.5) * 0.4;
      this.sprayPositions[idx * 3 + 1] = originY + Math.random() * 0.2;
      this.sprayPositions[idx * 3 + 2] = originZ + (Math.random() - 0.5) * 0.4;

      const spreadAngle = (Math.random() - 0.5) * 0.8;
      const cosA = Math.cos(spreadAngle);
      const sinA = Math.sin(spreadAngle);
      const rotatedDirX = dirX * cosA - dirZ * sinA;
      const rotatedDirZ = dirX * sinA + dirZ * cosA;

      this.sprayVelocities[idx * 3] = rotatedDirX * speed + (Math.random() - 0.5) * 1.5;
      this.sprayVelocities[idx * 3 + 1] = 2.0 + Math.random() * 3.5; // arc upward
      this.sprayVelocities[idx * 3 + 2] = rotatedDirZ * speed + (Math.random() - 0.5) * 1.5;

      this.sprayLifetimes[idx] = 0.5 + Math.random() * 0.4; // 0.5s - 0.9s life

      this.sprayIndex = (this.sprayIndex + 1) % this.sprayCount;
    }
  }

  /**
   * Spawns explosive radial snow burst when plowing through snow mound
   */
  public emitMoundBurst(originX: number, originZ: number, count = 28) {
    for (let c = 0; c < count; c++) {
      const idx = this.sprayIndex;
      this.sprayPositions[idx * 3] = originX + (Math.random() - 0.5) * 1.2;
      this.sprayPositions[idx * 3 + 1] = 0.4 + Math.random() * 0.8;
      this.sprayPositions[idx * 3 + 2] = originZ + (Math.random() - 0.5) * 1.2;

      const angle = Math.random() * Math.PI * 2;
      const speed = 4.0 + Math.random() * 6.5;

      this.sprayVelocities[idx * 3] = Math.cos(angle) * speed;
      this.sprayVelocities[idx * 3 + 1] = 3.5 + Math.random() * 4.5;
      this.sprayVelocities[idx * 3 + 2] = Math.sin(angle) * speed;

      this.sprayLifetimes[idx] = 0.7 + Math.random() * 0.5;

      this.sprayIndex = (this.sprayIndex + 1) % this.sprayCount;
    }
  }

  /**
   * Spawns gentle woodsmoke from chalet chimneys
   */
  public emitChimneySmoke(chimneys: THREE.Vector3[]) {
    chimneys.forEach(ch => {
      if (Math.random() < 0.25) {
        const idx = this.smokeIndex;
        this.smokePositions[idx * 3] = ch.x + (Math.random() - 0.5) * 0.2;
        this.smokePositions[idx * 3 + 1] = ch.y;
        this.smokePositions[idx * 3 + 2] = ch.z + (Math.random() - 0.5) * 0.2;
        this.smokeLifetimes[idx] = 2.5 + Math.random() * 1.5;
        this.smokeIndex = (this.smokeIndex + 1) % this.smokeCount;
      }
    });
  }

  /**
   * Update particle simulations per frame
   */
  public update(delta: number, playerX: number, playerZ: number) {
    // 1. Ambient Falling Snow
    const halfBox = 75;
    for (let i = 0; i < this.ambientCount; i++) {
      let px = this.ambientPositions[i * 3];
      let py = this.ambientPositions[i * 3 + 1];
      let pz = this.ambientPositions[i * 3 + 2];

      py += this.ambientVelocities[i * 3 + 1] * delta;
      px += this.ambientVelocities[i * 3] * delta;
      pz += this.ambientVelocities[i * 3 + 2] * delta;

      // Wrap around player position
      if (py < 0) {
        py = 30 + Math.random() * 5;
        px = playerX + (Math.random() - 0.5) * halfBox * 2;
        pz = playerZ + (Math.random() - 0.5) * halfBox * 2;
      }
      if (Math.abs(px - playerX) > halfBox) {
        px = playerX - Math.sign(px - playerX) * halfBox;
      }
      if (Math.abs(pz - playerZ) > halfBox) {
        pz = playerZ - Math.sign(pz - playerZ) * halfBox;
      }

      this.ambientPositions[i * 3] = px;
      this.ambientPositions[i * 3 + 1] = py;
      this.ambientPositions[i * 3 + 2] = pz;
    }
    this.ambientGeometry.attributes.position.needsUpdate = true;

    // 2. Snow Spray & Mound Burst Particles
    const gravity = -14.0;
    for (let i = 0; i < this.sprayCount; i++) {
      if (this.sprayLifetimes[i] > 0) {
        this.sprayLifetimes[i] -= delta;

        this.sprayVelocities[i * 3 + 1] += gravity * delta;
        this.sprayPositions[i * 3] += this.sprayVelocities[i * 3] * delta;
        this.sprayPositions[i * 3 + 1] += this.sprayVelocities[i * 3 + 1] * delta;
        this.sprayPositions[i * 3 + 2] += this.sprayVelocities[i * 3 + 2] * delta;

        // Ground hit
        if (this.sprayPositions[i * 3 + 1] < 0.05) {
          this.sprayPositions[i * 3 + 1] = 0.05;
          this.sprayVelocities[i * 3] *= 0.5;
          this.sprayVelocities[i * 3 + 2] *= 0.5;
        }

        if (this.sprayLifetimes[i] <= 0) {
          this.sprayPositions[i * 3 + 1] = -999;
        }
      }
    }
    this.sprayGeometry.attributes.position.needsUpdate = true;

    // 3. Chimney Smoke
    for (let i = 0; i < this.smokeCount; i++) {
      if (this.smokeLifetimes[i] > 0) {
        this.smokeLifetimes[i] -= delta;
        this.smokePositions[i * 3 + 1] += 1.2 * delta;
        this.smokePositions[i * 3] += (0.4 + Math.sin(this.smokePositions[i * 3 + 1] * 2) * 0.2) * delta;

        if (this.smokeLifetimes[i] <= 0) {
          this.smokePositions[i * 3 + 1] = -999;
        }
      }
    }
    this.smokeGeometry.attributes.position.needsUpdate = true;
  }

  public dispose() {
    this.ambientGeometry.dispose();
    this.sprayGeometry.dispose();
    this.smokeGeometry.dispose();
  }
}
