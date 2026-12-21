import * as THREE from 'three';

export interface CollisionObstacle {
  x: number;
  z: number;
  radius: number;
  width?: number;
  depth?: number;
  isBox?: boolean;
  type: 'building' | 'fence' | 'rock' | 'fountain' | 'tree' | 'boundary';
}

export interface SnowMound {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  radius: number;
  cleared: boolean;
  value: number;
}

/**
 * Procedural Cozy Mountain Town World
 * Features alpine chalets, clock tower, garage workshop, snowy pine forests,
 * street lamps with warm lighting, snow mounds, and majestic mountain peaks.
 */
export class TownWorld {
  public group: THREE.Group;
  public obstacles: CollisionObstacle[] = [];
  public snowMounds: SnowMound[] = [];
  public chimneys: THREE.Vector3[] = [];
  public streetLights: THREE.PointLight[] = [];

  // Instanced foliage and props
  private treeInstances: THREE.InstancedMesh | null = null;
  private treeCount = 160;

  // Ground canvas texture for snow clearance
  public groundCanvas: HTMLCanvasElement;
  public groundCtx: CanvasRenderingContext2D;
  public groundTexture: THREE.CanvasTexture;
  public groundMesh: THREE.Mesh;
  public readonly worldSize = 200; // 200m x 200m playfield
  public readonly canvasRes = 512; // 512x512 resolution for snow coverage

  // Snow coverage accounting
  private roadPixelCount = 0;
  private clearedRoadPixelCount = 0;
  private roadMaskCanvas: HTMLCanvasElement;
  private roadMaskCtx: CanvasRenderingContext2D;

  constructor() {
    this.group = new THREE.Group();

    // 1. Setup Ground Snow & Road Network Canvas
    this.groundCanvas = document.createElement('canvas');
    this.groundCanvas.width = this.canvasRes;
    this.groundCanvas.height = this.canvasRes;
    this.groundCtx = this.groundCanvas.getContext('2d')!;

    this.roadMaskCanvas = document.createElement('canvas');
    this.roadMaskCanvas.width = this.canvasRes;
    this.roadMaskCanvas.height = this.canvasRes;
    this.roadMaskCtx = this.roadMaskCanvas.getContext('2d')!;

    this.initRoadNetwork();

    this.groundTexture = new THREE.CanvasTexture(this.groundCanvas);
    this.groundTexture.colorSpace = THREE.SRGBColorSpace;
    this.groundTexture.minFilter = THREE.LinearFilter;
    this.groundTexture.magFilter = THREE.LinearFilter;

    // Ground plane
    const groundGeo = new THREE.PlaneGeometry(this.worldSize, this.worldSize, 64, 64);
    // Subtle undulation at terrain edges
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const distFromCenter = Math.sqrt(vx * vx + vy * vy);
      if (distFromCenter > 70) {
        // Hills rising at perimeter
        const hillElevation = Math.pow((distFromCenter - 70) / 30, 1.8) * 4.5;
        pos.setZ(i, hillElevation);
      }
    }
    groundGeo.computeVertexNormals();

    const groundMat = new THREE.MeshStandardMaterial({
      map: this.groundTexture,
      roughness: 0.85,
      metalness: 0.05,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.receiveShadow = true;
    this.group.add(this.groundMesh);

    // 2. Build Town Buildings & Props
    this.buildTownBuildings();
    this.buildClockTower();
    this.buildKlausGarage();
    this.buildTownSquarePlaza();
    this.buildStreetLamps();
    this.buildPineForests();
    this.buildSnowMounds();
    this.buildPerimeterMountainRing();
    this.buildFences();
  }

  /**
   * Draw the road layout and initialize the snow layer
   */
  private initRoadNetwork() {
    const res = this.canvasRes;
    const ctx = this.groundCtx;
    const maskCtx = this.roadMaskCtx;

    // A. Fill mask with 0 (non-road terrain)
    maskCtx.fillStyle = '#000000';
    maskCtx.fillRect(0, 0, res, res);

    // Draw road pathways onto roadMaskCanvas (White = Road that needs plowing)
    maskCtx.fillStyle = '#ffffff';
    maskCtx.strokeStyle = '#ffffff';
    maskCtx.lineCap = 'round';
    maskCtx.lineJoin = 'round';

    const toX = (worldX: number) => ((worldX + this.worldSize / 2) / this.worldSize) * res;
    const toY = (worldZ: number) => ((worldZ + this.worldSize / 2) / this.worldSize) * res;

    // Main East-West Boulevard (width 14m)
    const roadW = (13 / this.worldSize) * res;
    maskCtx.lineWidth = roadW;
    maskCtx.beginPath();
    maskCtx.moveTo(toX(-75), toY(0));
    maskCtx.lineTo(toX(75), toY(0));
    maskCtx.stroke();

    // North-South Avenue
    maskCtx.beginPath();
    maskCtx.moveTo(toX(0), toY(-70));
    maskCtx.lineTo(toX(0), toY(70));
    maskCtx.stroke();

    // Town Square Roundabout Ring
    maskCtx.beginPath();
    maskCtx.arc(toX(0), toY(0), (22 / this.worldSize) * res, 0, Math.PI * 2);
    maskCtx.stroke();

    // North-East Chalet Loop
    maskCtx.beginPath();
    maskCtx.moveTo(toX(0), toY(-35));
    maskCtx.lineTo(toX(38), toY(-35));
    maskCtx.lineTo(toX(38), toY(-60));
    maskCtx.lineTo(toX(-35), toY(-60));
    maskCtx.lineTo(toX(-35), toY(-35));
    maskCtx.lineTo(toX(0), toY(-35));
    maskCtx.stroke();

    // South-West Garage & School Hill Roads
    maskCtx.beginPath();
    maskCtx.moveTo(toX(-20), toY(25));
    maskCtx.lineTo(toX(-55), toY(25));
    maskCtx.lineTo(toX(-55), toY(55));
    maskCtx.lineTo(toX(-20), toY(55));
    maskCtx.stroke();

    // South-East Scenic Mountain Drive
    maskCtx.beginPath();
    maskCtx.moveTo(toX(25), toY(20));
    maskCtx.lineTo(toX(55), toY(35));
    maskCtx.lineTo(toX(60), toY(60));
    maskCtx.stroke();

    // Chalet private driveways
    const drivewayW = (7 / this.worldSize) * res;
    maskCtx.lineWidth = drivewayW;
    const driveways = [
      { x1: 38, z1: -45, x2: 50, z2: -45 },
      { x1: -35, z1: -45, x2: -48, z2: -45 },
      { x1: 20, z1: 0, x2: 20, z2: 15 },
      { x1: -20, z1: 0, x2: -20, z2: 15 },
      { x1: -40, z1: 25, x2: -40, z2: 12 },
    ];
    driveways.forEach(dw => {
      maskCtx.beginPath();
      maskCtx.moveTo(toX(dw.x1), toY(dw.z1));
      maskCtx.lineTo(toX(dw.x2), toY(dw.z2));
      maskCtx.stroke();
    });

    // Count total road pixels
    const maskData = maskCtx.getImageData(0, 0, res, res).data;
    let rCount = 0;
    for (let i = 0; i < maskData.length; i += 4) {
      if (maskData[i] > 128) {
        rCount++;
      }
    }
    this.roadPixelCount = rCount;
    this.clearedRoadPixelCount = 0;

    // B. Draw Initial Ground Visual: Fresh fluffy snow over everything!
    // Crisp winter snow with subtle shading
    ctx.fillStyle = '#f0f6fc';
    ctx.fillRect(0, 0, res, res);

    // Subtle pre-snow pavement indentation shadow so roads are faintly visible under fresh snow
    ctx.strokeStyle = 'rgba(210, 225, 240, 0.45)';
    ctx.lineWidth = roadW;
    ctx.beginPath();
    ctx.moveTo(toX(-75), toY(0));
    ctx.lineTo(toX(75), toY(0));
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(toX(0), toY(-70));
    ctx.lineTo(toX(0), toY(70));
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(toX(0), toY(0), (22 / this.worldSize) * res, 0, Math.PI * 2);
    ctx.stroke();
  }

  /**
   * Clears a circular or sweep path of snow around (worldX, worldZ)
   * Reveals dark tarmac / cobblestone with snow tire track markings.
   * Returns amount of newly cleared snow pixels.
   */
  public clearSnowAt(worldX: number, worldZ: number, radiusMeters: number): number {
    const res = this.canvasRes;
    const cx = ((worldX + this.worldSize / 2) / this.worldSize) * res;
    const cy = ((worldZ + this.worldSize / 2) / this.worldSize) * res;
    const rPixels = (radiusMeters / this.worldSize) * res;

    const ctx = this.groundCtx;

    // Draw cleared asphalt / cobblestone road patch
    const grad = ctx.createRadialGradient(cx, cy, rPixels * 0.4, cx, cy, rPixels);
    grad.addColorStop(0, '#2b3038'); // Deep dark plowed asphalt
    grad.addColorStop(0.7, '#38404a'); // Paved street texture
    grad.addColorStop(0.9, '#728194'); // Light snow slush edge
    grad.addColorStop(1, 'rgba(240, 246, 252, 0)'); // Soft fade to snow

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rPixels, 0, Math.PI * 2);
    ctx.fill();

    // Check newly cleared road pixels in sample bounding box
    const minX = Math.max(0, Math.floor(cx - rPixels));
    const maxX = Math.min(res - 1, Math.ceil(cx + rPixels));
    const minY = Math.max(0, Math.floor(cy - rPixels));
    const maxY = Math.min(res - 1, Math.ceil(cy + rPixels));

    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    if (w <= 0 || h <= 0) return 0;

    // Road mask check
    const maskData = this.roadMaskCtx.getImageData(minX, minY, w, h).data;
    let newlyCleared = 0;

    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const dx = (minX + px) - cx;
        const dy = (minY + py) - cy;
        if (dx * dx + dy * dy <= rPixels * rPixels) {
          const idx = (py * w + px) * 4;
          if (maskData[idx] > 128) {
            // It is road that has not been marked as cleared yet
            maskData[idx] = 50; // mark as cleared in local copy
            newlyCleared++;
          }
        }
      }
    }

    if (newlyCleared > 0) {
      // Burn cleared mask so we don't double count
      this.roadMaskCtx.putImageData(new ImageData(maskData, w, h), minX, minY);
      this.clearedRoadPixelCount += newlyCleared;
      this.groundTexture.needsUpdate = true;
    }

    return newlyCleared;
  }

  /**
   * Resets the snow coverage for a new level or replay
   */
  public resetSnow() {
    this.initRoadNetwork();
    this.groundTexture.needsUpdate = true;
    this.snowMounds.forEach(sm => {
      sm.cleared = false;
      sm.mesh.visible = true;
    });
  }

  public getSnowClearancePercentage(): number {
    if (this.roadPixelCount === 0) return 0;
    return Math.min(100, Math.round((this.clearedRoadPixelCount / (this.roadPixelCount * 0.92)) * 100));
  }

  /**
   * Procedural Alpine Chalets
   */
  private buildTownBuildings() {
    const chaletConfigs = [
      { x: -28, z: -25, rot: 0.1, scale: 1.1, name: 'Lodge Edelweiss' },
      { x: 28, z: -25, rot: -0.15, scale: 1.0, name: 'Chalet Matterhorn' },
      { x: 52, z: -50, rot: -0.3, scale: 1.15, name: 'Alpine Bakery' },
      { x: -50, z: -50, rot: 0.25, scale: 1.05, name: 'Mountain Ski Rental' },
      { x: 32, z: 22, rot: -0.2, scale: 0.95, name: 'Chalet Bellevue' },
      { x: -35, z: 42, rot: 0.1, scale: 1.0, name: 'Snowy Haven' },
      { x: 50, z: 45, rot: 0.4, scale: 1.2, name: 'Alpenrose Inn' },
    ];

    chaletConfigs.forEach(cfg => {
      const chalet = this.createChaletMesh(cfg.scale);
      chalet.position.set(cfg.x, 0, cfg.z);
      chalet.rotation.y = cfg.rot;
      this.group.add(chalet);

      // Register collision box
      const bw = 8.5 * cfg.scale;
      const bd = 7.5 * cfg.scale;
      this.obstacles.push({
        x: cfg.x,
        z: cfg.z,
        radius: Math.max(bw, bd) * 0.58,
        width: bw,
        depth: bd,
        isBox: true,
        type: 'building',
      });

      // Save chimney position for smoke particles
      this.chimneys.push(new THREE.Vector3(cfg.x + 1.8 * cfg.scale, 6.2 * cfg.scale, cfg.z + 1.2 * cfg.scale));
    });
  }

  /**
   * Builds an authentic multi-part alpine chalet:
   * Stone foundation, rich timber logs, snow-covered gabled roof with eaves,
   * warm glowing windows, wooden porch, and stone chimney.
   */
  private createChaletMesh(scale = 1.0): THREE.Group {
    const group = new THREE.Group();

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x5a626d,
      roughness: 0.9,
      metalness: 0.1,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x5c3826,
      roughness: 0.75,
      metalness: 0.1,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x4a2a1b,
      roughness: 0.8,
    });
    const snowRoofMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      roughness: 0.75,
      metalness: 0.05,
    });
    const windowGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffbb44,
      emissive: 0xff8811,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    // 1. Stone Foundation
    const fGeo = new THREE.BoxGeometry(8.2 * scale, 1.2 * scale, 7.2 * scale);
    const foundation = new THREE.Mesh(fGeo, stoneMat);
    foundation.position.set(0, (0.6 * scale), 0);
    foundation.castShadow = true;
    foundation.receiveShadow = true;
    group.add(foundation);

    // 2. Main Timber Cabin Body
    const bodyGeo = new THREE.BoxGeometry(7.8 * scale, 3.4 * scale, 6.8 * scale);
    const body = new THREE.Mesh(bodyGeo, woodMat);
    body.position.set(0, (2.9 * scale), 0);
    body.castShadow = true;
    group.add(body);

    // 3. Steep Alpine Gabled Roof with Thick Snow Layer
    const roofPitch = Math.PI / 4.8;
    const roofHalfW = 4.7 * scale;
    const roofLen = 7.6 * scale;
    const roofThick = 0.3 * scale;

    // Left roof slope
    const leftRoofGeo = new THREE.BoxGeometry(roofHalfW, roofThick, roofLen);
    const leftRoof = new THREE.Mesh(leftRoofGeo, roofMat);
    leftRoof.position.set(-2.0 * scale, 5.2 * scale, 0);
    leftRoof.rotation.z = roofPitch;
    leftRoof.castShadow = true;

    // Left snow blanket on roof
    const leftSnowGeo = new THREE.BoxGeometry(roofHalfW * 1.02, 0.25 * scale, roofLen * 1.02);
    const leftSnow = new THREE.Mesh(leftSnowGeo, snowRoofMat);
    leftSnow.position.set(0, 0.25 * scale, 0);
    leftRoof.add(leftSnow);

    // Right roof slope
    const rightRoof = new THREE.Mesh(leftRoofGeo, roofMat);
    rightRoof.position.set(2.0 * scale, 5.2 * scale, 0);
    rightRoof.rotation.z = -roofPitch;
    rightRoof.castShadow = true;

    const rightSnow = new THREE.Mesh(leftSnowGeo, snowRoofMat);
    rightSnow.position.set(0, 0.25 * scale, 0);
    rightRoof.add(rightSnow);

    group.add(leftRoof, rightRoof);

    // 4. Warm glowing amber windows
    const winGeo = new THREE.BoxGeometry(0.9 * scale, 1.1 * scale, 0.1 * scale);
    const winPositions = [
      { x: -2.2 * scale, y: 3.0 * scale, z: 3.45 * scale },
      { x: 2.2 * scale, y: 3.0 * scale, z: 3.45 * scale },
      { x: -2.2 * scale, y: 3.0 * scale, z: -3.45 * scale },
      { x: 2.2 * scale, y: 3.0 * scale, z: -3.45 * scale },
    ];
    winPositions.forEach(wp => {
      const win = new THREE.Mesh(winGeo, windowGlowMat);
      win.position.set(wp.x, wp.y, wp.z);
      group.add(win);
    });

    // 5. Front Timber Door & Porch
    const doorGeo = new THREE.BoxGeometry(1.2 * scale, 2.2 * scale, 0.15 * scale);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x3d2314, roughness: 0.8 });
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 2.3 * scale, 3.45 * scale);
    group.add(door);

    // 6. Stone Chimney
    const chimGeo = new THREE.BoxGeometry(1.1 * scale, 4.2 * scale, 1.1 * scale);
    const chimney = new THREE.Mesh(chimGeo, stoneMat);
    chimney.position.set(1.8 * scale, 4.8 * scale, 1.2 * scale);
    chimney.castShadow = true;

    // Snowcap on chimney rim
    const chimCapGeo = new THREE.BoxGeometry(1.3 * scale, 0.25 * scale, 1.3 * scale);
    const chimCap = new THREE.Mesh(chimCapGeo, snowRoofMat);
    chimCap.position.set(0, 2.1 * scale, 0);
    chimney.add(chimCap);

    group.add(chimney);

    return group;
  }

  /**
   * Town Hall Clock Tower
   */
  private buildClockTower() {
    const tower = new THREE.Group();
    tower.position.set(0, 0, -42);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x6e7682, roughness: 0.85 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a2c1d, roughness: 0.75 });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, roughness: 0.5, metalness: 0.6 });
    const clockMat = new THREE.MeshStandardMaterial({
      color: 0xfffbee,
      emissive: 0xffd277,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });

    // Base
    const baseGeo = new THREE.BoxGeometry(7, 4, 7);
    const base = new THREE.Mesh(baseGeo, stoneMat);
    base.position.y = 2;
    base.castShadow = true;
    tower.add(base);

    // Tower Shaft
    const shaftGeo = new THREE.BoxGeometry(5.2, 12, 5.2);
    const shaft = new THREE.Mesh(shaftGeo, woodMat);
    shaft.position.y = 10;
    shaft.castShadow = true;
    tower.add(shaft);

    // Clock faces (4 sides)
    const clockGeo = new THREE.CylinderGeometry(1.3, 1.3, 0.2, 16);
    const c1 = new THREE.Mesh(clockGeo, clockMat);
    c1.rotation.x = Math.PI / 2;
    c1.position.set(0, 13.5, 2.65);
    const c2 = new THREE.Mesh(clockGeo, clockMat);
    c2.rotation.x = Math.PI / 2;
    c2.position.set(0, 13.5, -2.65);
    tower.add(c1, c2);

    // Spire Roof
    const spireGeo = new THREE.ConeGeometry(3.6, 7, 4);
    const spire = new THREE.Mesh(spireGeo, spireMat);
    spire.position.y = 19.5;
    spire.rotation.y = Math.PI / 4;
    spire.castShadow = true;
    tower.add(spire);

    this.group.add(tower);

    this.obstacles.push({
      x: 0,
      z: -42,
      radius: 4.8,
      width: 7.2,
      depth: 7.2,
      isBox: true,
      type: 'building',
    });
  }

  /**
   * Klaus's Snow & Garage Workshop
   */
  private buildKlausGarage() {
    const garage = new THREE.Group();
    garage.position.set(-42, 0, 22);
    garage.rotation.y = Math.PI / 2;

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x823b2c, roughness: 0.65 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.8 });
    const neonMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 2.5,
    });

    // Main workshop bay
    const bayGeo = new THREE.BoxGeometry(12, 4.8, 9);
    const bay = new THREE.Mesh(bayGeo, wallMat);
    bay.position.y = 2.4;
    bay.castShadow = true;
    garage.add(bay);

    // Roll-up garage door
    const doorGeo = new THREE.BoxGeometry(4.5, 3.6, 0.2);
    const door = new THREE.Mesh(doorGeo, metalMat);
    door.position.set(0, 1.8, 4.55);
    garage.add(door);

    // Neon "KLAUS'S SNOW GARAGE" Sign
    const signBoxGeo = new THREE.BoxGeometry(8, 1.2, 0.3);
    const signBox = new THREE.Mesh(signBoxGeo, metalMat);
    signBox.position.set(0, 4.4, 4.65);
    const signTextGeo = new THREE.BoxGeometry(6.5, 0.5, 0.35);
    const signText = new THREE.Mesh(signTextGeo, neonMat);
    signText.position.set(0, 4.4, 4.75);
    garage.add(signBox, signText);

    // Fuel pump station out front
    const pumpGeo = new THREE.BoxGeometry(1.0, 1.8, 0.8);
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.6 });
    const pump = new THREE.Mesh(pumpGeo, pumpMat);
    pump.position.set(4.5, 0.9, 7.5);
    garage.add(pump);

    this.group.add(garage);

    this.obstacles.push({
      x: -42,
      z: 22,
      radius: 6.8,
      width: 10,
      depth: 13,
      isBox: true,
      type: 'building',
    });
  }

  /**
   * Town Square Central Fountain
   */
  private buildTownSquarePlaza() {
    const plaza = new THREE.Group();
    plaza.position.set(0, 0, 0);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.15,
      metalness: 0.1,
      transmission: 0.8,
      opacity: 0.95,
      transparent: true,
      ior: 1.31,
    });

    // Fountain basin
    const basinGeo = new THREE.CylinderGeometry(4.2, 4.5, 0.9, 16);
    const basin = new THREE.Mesh(basinGeo, stoneMat);
    basin.position.y = 0.45;
    basin.castShadow = true;
    plaza.add(basin);

    // Central ice sculpture / winter crystal
    const iceGeo = new THREE.ConeGeometry(1.6, 3.8, 6);
    const ice = new THREE.Mesh(iceGeo, iceMat);
    ice.position.y = 2.4;
    ice.castShadow = true;
    plaza.add(ice);

    // Cozy Snowman beside fountain
    const snowman = this.createSnowman();
    snowman.position.set(5.5, 0, 3.5);
    plaza.add(snowman);

    this.group.add(plaza);

    this.obstacles.push({
      x: 0,
      z: 0,
      radius: 4.8,
      type: 'fountain',
    });
  }

  /**
   * Cute procedural Snowman with top hat, scarf, and carrot nose
   */
  private createSnowman(): THREE.Group {
    const sm = new THREE.Group();
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    const coalMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.7 });
    const carrotMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 });
    const scarfMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 });

    // Body balls
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 12), snowMat);
    b1.position.y = 0.6;
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 12), snowMat);
    b2.position.y = 1.5;
    const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), snowMat);
    b3.position.y = 2.15;
    sm.add(b1, b2, b3);

    // Scarf
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.1, 8, 16), scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.88;
    sm.add(scarf);

    // Carrot nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.35, 8), carrotMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 2.15, 0.45);
    sm.add(nose);

    // Top hat
    const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 12), coalMat);
    hatBrim.position.y = 2.45;
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.4, 12), coalMat);
    hatTop.position.y = 2.65;
    sm.add(hatBrim, hatTop);

    return sm;
  }

  /**
   * Street Lamps with warm glowing amber light
   */
  private buildStreetLamps() {
    const lampPositions = [
      { x: -16, z: -8 }, { x: 16, z: -8 },
      { x: -16, z: 8 }, { x: 16, z: 8 },
      { x: -35, z: -8 }, { x: 35, z: -8 },
      { x: -8, z: -35 }, { x: 8, z: -35 },
      { x: -8, z: 35 }, { x: 8, z: 35 },
      { x: 32, z: -55 }, { x: -30, z: 28 },
    ];

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.8 });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffaa00,
      emissiveIntensity: 2.2,
      roughness: 0.1,
    });

    lampPositions.forEach(pos => {
      const lamp = new THREE.Group();
      lamp.position.set(pos.x, 0, pos.z);

      // Pole
      const poleGeo = new THREE.CylinderGeometry(0.1, 0.14, 3.8, 8);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 1.9;
      pole.castShadow = true;
      lamp.add(pole);

      // Lantern
      const lanternGeo = new THREE.CylinderGeometry(0.3, 0.22, 0.5, 6);
      const lantern = new THREE.Mesh(lanternGeo, lanternMat);
      lantern.position.y = 3.9;
      lamp.add(lantern);

      // Warm PointLight
      const pl = new THREE.PointLight(0xffb84d, 1.8, 14, 1.8);
      pl.position.set(pos.x, 4.0, pos.z);
      this.streetLights.push(pl);
      this.group.add(pl);

      this.group.add(lamp);

      this.obstacles.push({
        x: pos.x,
        z: pos.z,
        radius: 0.7,
        type: 'fence',
      });
    });
  }

  /**
   * Instanced Snowy Pine Forests
   */
  private buildPineForests() {
    // Pine Tree Geometry: Trunk + 3 conical layered snow boughs
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.35, 2.0, 8);
    const bough1Geo = new THREE.ConeGeometry(2.2, 2.5, 7);
    const bough2Geo = new THREE.ConeGeometry(1.7, 2.2, 7);
    const bough3Geo = new THREE.ConeGeometry(1.2, 1.8, 7);
    const snowCapGeo = new THREE.ConeGeometry(1.22, 0.7, 7);

    // Merge tree parts into one combined geometry for InstancedMesh
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x3d2314, roughness: 0.85 });
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e3a29, roughness: 0.8 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.8 });

    // Use a composite template group
    const templateTree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, woodMat);
    trunk.position.y = 1.0;
    const b1 = new THREE.Mesh(bough1Geo, foliageMat);
    b1.position.y = 2.6;
    const b2 = new THREE.Mesh(bough2Geo, foliageMat);
    b2.position.y = 3.9;
    const b3 = new THREE.Mesh(bough3Geo, foliageMat);
    b3.position.y = 5.0;
    const snowCap = new THREE.Mesh(snowCapGeo, snowMat);
    snowCap.position.y = 5.25;

    templateTree.add(trunk, b1, b2, b3, snowCap);

    // Generate trees scattered along roads, around chalets, and on perimeter hills
    const dummy = new THREE.Object3D();
    const treeCoords: { x: number; z: number; scale: number }[] = [];

    // Dense perimeter forests
    for (let i = 0; i < 90; i++) {
      const angle = (i / 90) * Math.PI * 2;
      const dist = 68 + (Math.sin(i * 3) * 14);
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const sc = 0.8 + Math.random() * 0.5;
      treeCoords.push({ x, z, scale: sc });
    }

    // Curated town trees (placed safely beside streets)
    const townTreeSpots = [
      { x: -14, z: -20 }, { x: 14, z: -20 },
      { x: -14, z: 20 }, { x: 14, z: 20 },
      { x: -45, z: -8 }, { x: 45, z: -8 },
      { x: -8, z: -55 }, { x: 8, z: -55 },
      { x: -28, z: 52 }, { x: 28, z: 52 },
      { x: 55, z: 12 }, { x: -62, z: 32 },
      { x: 18, z: 40 }, { x: -35, z: -70 },
      { x: 35, z: -70 }, { x: -65, z: -35 },
    ];
    townTreeSpots.forEach(s => {
      treeCoords.push({ x: s.x, z: s.z, scale: 0.9 + Math.random() * 0.3 });
    });

    this.treeCount = treeCoords.length;

    // Build actual trees as individual groups or instanced meshes
    treeCoords.forEach(tc => {
      const tree = templateTree.clone();
      tree.position.set(tc.x, 0, tc.z);
      tree.scale.setScalar(tc.scale);
      tree.rotation.y = Math.random() * Math.PI * 2;
      this.group.add(tree);

      this.obstacles.push({
        x: tc.x,
        z: tc.z,
        radius: 1.2 * tc.scale,
        type: 'tree',
      });
    });
  }

  /**
   * Interactive 3D Snow Mounds placed along roadsides
   * When plowed, these yield extra drift combo bonuses and explode in snow puffs!
   */
  private buildSnowMounds() {
    const moundSpots = [
      { x: -24, z: 2, r: 1.5, val: 50 },
      { x: 24, z: 2, r: 1.6, val: 50 },
      { x: -2, z: -25, r: 1.8, val: 60 },
      { x: -2, z: 25, r: 1.8, val: 60 },
      { x: 38, z: -30, r: 2.0, val: 75 },
      { x: -38, z: -30, r: 2.0, val: 75 },
      { x: -50, z: 35, r: 2.2, val: 80 },
      { x: 50, z: 35, r: 2.2, val: 80 },
      { x: 18, z: -55, r: 2.0, val: 70 },
      { x: -18, z: -55, r: 2.0, val: 70 },
    ];

    const moundGeo = new THREE.SphereGeometry(1, 10, 8);
    const moundMat = new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      roughness: 0.9,
      metalness: 0.05,
    });

    moundSpots.forEach(s => {
      const mesh = new THREE.Mesh(moundGeo, moundMat);
      mesh.scale.set(s.r * 1.3, s.r * 0.65, s.r * 1.3);
      mesh.position.set(s.x, s.r * 0.35, s.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);

      this.snowMounds.push({
        mesh,
        x: s.x,
        z: s.z,
        radius: s.r,
        cleared: false,
        value: s.val,
      });
    });
  }

  /**
   * Split-rail wooden fences alongside road curves
   */
  private buildFences() {
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.85 });
    const postGeo = new THREE.CylinderGeometry(0.08, 0.09, 1.1, 6);
    const railGeo = new THREE.BoxGeometry(3.0, 0.08, 0.08);

    const fenceSegments = [
      { x: 12, z: 12, rot: Math.PI / 4, len: 4 },
      { x: -12, z: 12, rot: -Math.PI / 4, len: 4 },
      { x: 12, z: -12, rot: -Math.PI / 4, len: 4 },
      { x: -12, z: -12, rot: Math.PI / 4, len: 4 },
    ];

    fenceSegments.forEach(seg => {
      const g = new THREE.Group();
      g.position.set(seg.x, 0, seg.z);
      g.rotation.y = seg.rot;

      for (let i = 0; i <= seg.len; i++) {
        const post = new THREE.Mesh(postGeo, fenceMat);
        post.position.set(i * 2.8 - (seg.len * 1.4), 0.55, 0);
        g.add(post);

        if (i < seg.len) {
          const rail1 = new THREE.Mesh(railGeo, fenceMat);
          rail1.position.set(i * 2.8 - (seg.len * 1.4) + 1.4, 0.8, 0);
          const rail2 = new THREE.Mesh(railGeo, fenceMat);
          rail2.position.set(i * 2.8 - (seg.len * 1.4) + 1.4, 0.4, 0);
          g.add(rail1, rail2);
        }
      }
      this.group.add(g);
    });
  }

  /**
   * Majestic mountain peak silhouettes encircling the valley
   */
  private buildPerimeterMountainRing() {
    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.95,
      metalness: 0.05,
      flatShading: true,
    });
    const snowCapMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.8,
      metalness: 0.02,
      flatShading: true,
    });

    const peakCount = 14;
    for (let i = 0; i < peakCount; i++) {
      const angle = (i / peakCount) * Math.PI * 2;
      const dist = 115 + (Math.sin(i * 2.5) * 15);
      const px = Math.cos(angle) * dist;
      const pz = Math.sin(angle) * dist;
      const height = 45 + (Math.cos(i * 1.8) * 18);
      const radius = 28 + (Math.sin(i) * 6);

      const peakGeo = new THREE.ConeGeometry(radius, height, 7);
      const peakMesh = new THREE.Mesh(peakGeo, mountainMat);
      peakMesh.position.set(px, height / 2 - 4, pz);
      peakMesh.rotation.y = i * 0.7;

      // Snow summit
      const capGeo = new THREE.ConeGeometry(radius * 0.48, height * 0.4, 7);
      const capMesh = new THREE.Mesh(capGeo, snowCapMat);
      capMesh.position.set(0, height * 0.3, 0);
      peakMesh.add(capMesh);

      this.group.add(peakMesh);

      // Boundary collision
      this.obstacles.push({
        x: px,
        z: pz,
        radius: radius * 0.75,
        type: 'boundary',
      });
    }
  }

  public dispose() {
    this.groundTexture.dispose();
  }
}
