import * as THREE from 'three';
import { PaintOption, VehicleId, VehicleUpgrades } from './types';
import { PAINT_OPTIONS } from './vehicles';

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

export class RescueVehicleRig {
  public readonly id: VehicleId;
  public readonly group: THREE.Group;
  public readonly bodyGroup: THREE.Group;
  private bodyMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private bladeGroup: THREE.Group | null = null;
  private bladeWingsGroup: THREE.Group | null = null;
  private plowSnowMound: THREE.Mesh | null = null;
  private steerPivots: THREE.Group[] = [];
  private spinMeshes: THREE.Object3D[] = [];
  private beaconRotator: THREE.Group | null = null;
  private beaconLight: THREE.PointLight | null = null;
  private headlightSpot: THREE.SpotLight | null = null;
  private headlightGlow: THREE.PointLight | null = null;
  private cargoCrateMesh: THREE.Mesh;
  private passengerIndicatorGroup: THREE.Group;
  private hitFlashTimer = 0;
  private originalBodyColor = new THREE.Color(0xea580c);

  constructor(id: VehicleId, upgrades: VehicleUpgrades, isSoftwareGl: boolean) {
    this.id = id;
    this.group = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.group.add(this.bodyGroup);

    const paint: PaintOption = PAINT_OPTIONS[upgrades.paintIndex] || PAINT_OPTIONS[0];
    this.originalBodyColor.set(paint.bodyColor);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: paint.bodyColor,
      roughness: 0.36,
      metalness: 0.32,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: paint.accentColor,
      roughness: 0.32,
      metalness: 0.55,
    });

    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.72 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 });
    const glass = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.08,
      metalness: 0.85,
      transparent: true,
      opacity: 0.76,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.9, metalness: 0.06 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.32, metalness: 0.85 });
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
      emissiveIntensity: 1.6,
    });

    if (id === 'snowplow') {
      this.buildSnowplow(darkSteel, chrome, glass, tireMat, rimMat, bladeMat, lampWhite, tailRed);
    } else if (id === 'tow_truck') {
      this.buildTowTruck(darkSteel, chrome, glass, tireMat, rimMat, lampWhite, tailRed);
    } else if (id === 'tracked_rover') {
      this.buildTrackedRover(darkSteel, chrome, glass, tireMat, bladeMat, lampWhite, tailRed);
    } else {
      this.buildSnowmobile(darkSteel, chrome, glass, tireMat, lampWhite, tailRed);
    }

    // Shared Cargo crate indicator on vehicle bed/rack
    const crateGeo = new THREE.BoxGeometry(0.95, 0.7, 0.95);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75, metalness: 0.05 });
    this.cargoCrateMesh = new THREE.Mesh(crateGeo, crateMat);
    this.cargoCrateMesh.castShadow = !isSoftwareGl;
    this.cargoCrateMesh.visible = false;
    const bandGeo = new THREE.BoxGeometry(0.98, 0.14, 0.98);
    const bandMesh = new THREE.Mesh(bandGeo, new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 }));
    this.cargoCrateMesh.add(bandMesh);
    this.cargoCrateMesh.position.set(
      0,
      id === 'snowmobile' ? 0.95 : id === 'tracked_rover' ? 1.9 : 1.55,
      id === 'snowmobile' ? -0.9 : -1.05
    );
    this.bodyGroup.add(this.cargoCrateMesh);

    // Passenger helmet dots shown when carrying rescued people
    this.passengerIndicatorGroup = new THREE.Group();
    this.passengerIndicatorGroup.position.set(0, id === 'snowmobile' ? 1.2 : 2.35, id === 'snowmobile' ? -0.25 : -0.4);
    for (let i = 0; i < 3; i++) {
      const helmet = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
      );
      helmet.position.set((i - 1) * 0.48, 0, 0);
      helmet.visible = false;
      this.passengerIndicatorGroup.add(helmet);
    }
    this.bodyGroup.add(this.passengerIndicatorGroup);

    // Headlight illumination
    this.headlightSpot = new THREE.SpotLight(0xfff5db, 3.0, 32, Math.PI / 4.8, 0.5, 1.1);
    this.headlightSpot.position.set(0, 1.35, id === 'snowmobile' ? 1.1 : 2.2);
    this.headlightSpot.target.position.set(0, 0, 16);
    this.bodyGroup.add(this.headlightSpot, this.headlightSpot.target);

    this.headlightGlow = new THREE.PointLight(0xfff1c9, 1.2, 12, 1.5);
    this.headlightGlow.position.set(0, 1.2, 2.8);
    this.bodyGroup.add(this.headlightGlow);

    // Contact shadow plane
    const sx = id === 'snowmobile' ? 2.1 : 3.8;
    const sz = id === 'snowmobile' ? 3.6 : 5.6;
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, opacity: 0.65, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.03, 0.15);
    this.group.add(shadow);

    this.applyUpgrades(upgrades);
  }

  private addWheel(
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    steer: boolean,
    tireMat: THREE.Material,
    rimMat: THREE.Material
  ) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const roll = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width + 0.03, 10), rimMat);
    rim.rotation.z = Math.PI / 2;
    roll.add(tire, rim);
    // Lug nut spoke bar so spinning is clearly visible
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, radius * 0.85, 0.08), rimMat);
    roll.add(spoke);

    pivot.add(roll);
    this.bodyGroup.add(pivot);
    this.spinMeshes.push(roll);
    if (steer) this.steerPivots.push(pivot);
  }

  private addBeacon(y: number, z: number, color = 0xff9900) {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.2, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.8 })
    );
    base.position.set(0, y, z);
    const dome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.15, 0.18, 12),
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.5,
        transparent: true,
        opacity: 0.88,
      })
    );
    dome.position.y = 0.12;
    base.add(dome);
    this.beaconRotator = new THREE.Group();
    dome.add(this.beaconRotator);
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.12, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    this.beaconRotator.add(tip);

    this.beaconLight = new THREE.PointLight(color, 1.8, 10, 1.6);
    this.beaconLight.position.set(0, y + 0.35, z);
    this.bodyGroup.add(base, this.beaconLight);
  }

  private buildSnowplow(
    darkSteel: THREE.Material,
    chrome: THREE.Material,
    glass: THREE.Material,
    tireMat: THREE.Material,
    rimMat: THREE.Material,
    bladeMat: THREE.Material,
    lampWhite: THREE.Material,
    tailRed: THREE.Material
  ) {
    // Frame
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.42, 3.9), darkSteel);
    frame.position.set(0, 0.58, 0.05);
    frame.castShadow = true;
    this.bodyGroup.add(frame);

    // Cab & hood
    const lowerCab = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.78, 2.05), this.bodyMat);
    lowerCab.position.set(0, 1.12, 0.55);
    lowerCab.castShadow = true;
    const upperCab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.74, 1.38), this.bodyMat);
    upperCab.position.set(0, 1.78, 0.35);
    upperCab.castShadow = true;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.58, 1.15), this.bodyMat);
    hood.position.set(0, 1.06, 1.85);
    hood.castShadow = true;
    this.bodyGroup.add(lowerCab, upperCab, hood);

    // Windshield & side windows
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.58, 0.08), glass);
    ws.position.set(0, 1.76, 1.04);
    ws.rotation.x = -0.14;
    const wl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.96), glass);
    wl.position.set(-0.88, 1.76, 0.35);
    const wr = wl.clone();
    wr.position.x = 0.88;
    this.bodyGroup.add(ws, wl, wr);

    // Rear bed & salt hopper
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.52, 1.75), darkSteel);
    bed.position.set(0, 1.0, -1.12);
    bed.castShadow = true;
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.42, 0.78, 6), this.accentMat);
    hopper.position.set(0, 1.5, -1.12);
    hopper.rotation.y = Math.PI / 6;
    hopper.castShadow = true;
    this.bodyGroup.add(bed, hopper);

    // Chrome exhaust stacks
    const stackGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.35, 10);
    const sL = new THREE.Mesh(stackGeo, chrome);
    sL.position.set(-0.98, 1.65, -0.35);
    const sR = sL.clone();
    sR.position.x = 0.98;
    this.bodyGroup.add(sL, sR);

    // Headlights & taillights
    const hlGeo = new THREE.BoxGeometry(0.24, 0.14, 0.06);
    const hlL = new THREE.Mesh(hlGeo, lampWhite);
    hlL.position.set(-0.62, 1.02, 2.44);
    const hlR = hlL.clone();
    hlR.position.x = 0.62;
    const tlL = new THREE.Mesh(hlGeo, tailRed);
    tlL.position.set(-0.7, 0.96, -2.01);
    const tlR = tlL.clone();
    tlR.position.x = 0.7;
    this.bodyGroup.add(hlL, hlR, tlL, tlR);

    // Front hydraulic plow blade
    this.bladeGroup = new THREE.Group();
    this.bladeGroup.position.set(0, 0.28, 2.45);
    const armGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.85, 8);
    const a1 = new THREE.Mesh(armGeo, chrome);
    a1.rotation.x = Math.PI / 3;
    a1.position.set(-0.55, 0.34, -0.28);
    const a2 = a1.clone();
    a2.position.x = 0.55;
    const mainBlade = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.76, 0.14), bladeMat);
    mainBlade.position.set(0, 0.38, 0.28);
    mainBlade.rotation.x = -0.24;
    mainBlade.castShadow = true;
    const flap = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.14, 0.07), tireMat);
    flap.position.set(0, 0.76, 0.22);

    // Dynamic accumulated snow mound in front of blade!
    this.plowSnowMound = new THREE.Mesh(
      new THREE.SphereGeometry(1, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.92 })
    );
    this.plowSnowMound.position.set(0, 0.24, 0.65);
    this.plowSnowMound.scale.set(1.25, 0.01, 0.45);
    this.plowSnowMound.visible = false;

    this.bladeWingsGroup = new THREE.Group();
    this.bladeGroup.add(a1, a2, mainBlade, flap, this.plowSnowMound, this.bladeWingsGroup);
    this.bodyGroup.add(this.bladeGroup);

    // Wheels
    this.addWheel(-1.12, 0.48, 1.38, 0.48, 0.44, true, tireMat, rimMat);
    this.addWheel(1.12, 0.48, 1.38, 0.48, 0.44, true, tireMat, rimMat);
    this.addWheel(-1.12, 0.48, -1.18, 0.48, 0.44, false, tireMat, rimMat);
    this.addWheel(1.12, 0.48, -1.18, 0.48, 0.44, false, tireMat, rimMat);

    this.addBeacon(2.18, 0.35, 0xff9900);
  }

  private buildTowTruck(
    darkSteel: THREE.Material,
    chrome: THREE.Material,
    glass: THREE.Material,
    tireMat: THREE.Material,
    rimMat: THREE.Material,
    lampWhite: THREE.Material,
    tailRed: THREE.Material
  ) {
    // Long heavy chassis
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.44, 4.7), darkSteel);
    frame.position.set(0, 0.58, -0.05);
    frame.castShadow = true;
    this.bodyGroup.add(frame);

    // Bullbar bumper
    const bull = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.5, 0.22), chrome);
    bull.position.set(0, 0.72, 2.42);
    this.bodyGroup.add(bull);

    // Cab
    const lowerCab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.8, 1.95), this.bodyMat);
    lowerCab.position.set(0, 1.15, 0.9);
    lowerCab.castShadow = true;
    const upperCab = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.78, 1.35), this.bodyMat);
    upperCab.position.set(0, 1.84, 0.75);
    upperCab.castShadow = true;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.62, 1.15), this.bodyMat);
    hood.position.set(0, 1.1, 1.95);
    hood.castShadow = true;
    this.bodyGroup.add(lowerCab, upperCab, hood);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.58, 0.08), glass);
    ws.position.set(0, 1.8, 1.44);
    ws.rotation.x = -0.14;
    this.bodyGroup.add(ws);

    // Wrecker flatbed & crane boom
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 2.55), darkSteel);
    deck.position.set(0, 0.96, -1.15);
    deck.castShadow = true;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 2.15), this.bodyMat);
    sideL.position.set(-0.96, 1.3, -1.1);
    const sideR = sideL.clone();
    sideR.position.x = 0.96;
    this.bodyGroup.add(deck, sideL, sideR);

    // Angled hydraulic tow boom
    const boomBase = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.7, 0.7), this.accentMat);
    boomBase.position.set(0, 1.45, -0.8);
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 2.65), this.accentMat);
    boom.position.set(0, 2.0, -1.7);
    boom.rotation.x = 0.38;
    boom.castShadow = true;
    const winchDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.65, 12), chrome);
    winchDrum.rotation.z = Math.PI / 2;
    winchDrum.position.set(0, 1.55, -1.35);
    const rearHook = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 12), this.accentMat);
    rearHook.position.set(0, 0.72, -2.55);
    this.bodyGroup.add(boomBase, boom, winchDrum, rearHook);

    // Lights
    const hlGeo = new THREE.BoxGeometry(0.26, 0.16, 0.06);
    const hlL = new THREE.Mesh(hlGeo, lampWhite);
    hlL.position.set(-0.68, 1.04, 2.54);
    const hlR = hlL.clone();
    hlR.position.x = 0.68;
    const tlL = new THREE.Mesh(hlGeo, tailRed);
    tlL.position.set(-0.78, 0.96, -2.44);
    const tlR = tlL.clone();
    tlR.position.x = 0.78;
    this.bodyGroup.add(hlL, hlR, tlL, tlR);

    // 6x6 Wheels
    this.addWheel(-1.14, 0.5, 1.62, 0.5, 0.44, true, tireMat, rimMat);
    this.addWheel(1.14, 0.5, 1.62, 0.5, 0.44, true, tireMat, rimMat);
    this.addWheel(-1.14, 0.5, -0.78, 0.5, 0.48, false, tireMat, rimMat);
    this.addWheel(1.14, 0.5, -0.78, 0.5, 0.48, false, tireMat, rimMat);
    this.addWheel(-1.14, 0.5, -1.86, 0.5, 0.48, false, tireMat, rimMat);
    this.addWheel(1.14, 0.5, -1.86, 0.5, 0.48, false, tireMat, rimMat);

    this.addBeacon(2.26, 0.75, 0xffaa00);
  }

  private buildTrackedRover(
    darkSteel: THREE.Material,
    chrome: THREE.Material,
    glass: THREE.Material,
    tireMat: THREE.Material,
    bladeMat: THREE.Material,
    lampWhite: THREE.Material,
    tailRed: THREE.Material
  ) {
    // Wide armored hull
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.68, 3.8), this.bodyMat);
    hull.position.set(0, 1.0, 0);
    hull.castShadow = true;
    const upperCabin = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.88, 2.25), this.bodyMat);
    upperCabin.position.set(0, 1.72, 0.52);
    upperCabin.castShadow = true;
    const passengerPod = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.78, 1.45), this.accentMat);
    passengerPod.position.set(0, 1.66, -1.25);
    passengerPod.castShadow = true;
    this.bodyGroup.add(hull, upperCabin, passengerPod);

    // Panoramic angled front windshield
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.62, 0.08), glass);
    ws.position.set(0, 1.74, 1.67);
    ws.rotation.x = -0.22;
    this.bodyGroup.add(ws);

    // Roof rack + LED bar
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.1, 1.55), darkSteel);
    rack.position.set(0, 2.2, 0.4);
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.12), lampWhite);
    ledBar.position.set(0, 2.22, 1.25);
    this.bodyGroup.add(rack, ledBar);

    // Dual wide rubber caterpillar tracks
    const buildTrack = (sideX: number) => {
      const trackGroup = new THREE.Group();
      trackGroup.position.set(sideX, 0.44, 0);
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 3.85), tireMat);
      belt.castShadow = true;
      trackGroup.add(belt);
      const rollerGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.66, 12);
      for (let i = -1; i <= 1; i++) {
        const r = new THREE.Mesh(rollerGeo, chrome);
        r.rotation.z = Math.PI / 2;
        r.position.set(0, -0.04, i * 1.25);
        trackGroup.add(r);
        this.spinMeshes.push(r);
      }
      this.bodyGroup.add(trackGroup);
    };
    buildTrack(-1.14);
    buildTrack(1.14);

    // Small angled brush blade on front
    this.bladeGroup = new THREE.Group();
    this.bladeGroup.position.set(0, 0.25, 2.05);
    const smallBlade = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.55, 0.12), bladeMat);
    smallBlade.position.set(0, 0.28, 0.22);
    smallBlade.rotation.x = -0.22;
    this.bladeGroup.add(smallBlade);
    this.bodyGroup.add(this.bladeGroup);

    // Lights
    const hlGeo = new THREE.BoxGeometry(0.24, 0.14, 0.06);
    const hlL = new THREE.Mesh(hlGeo, lampWhite);
    hlL.position.set(-0.62, 1.05, 1.93);
    const hlR = hlL.clone();
    hlR.position.x = 0.62;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.06), tailRed);
    tl.position.set(0, 1.05, -1.93);
    this.bodyGroup.add(hlL, hlR, tl);

    this.addBeacon(2.26, 0.45, 0x38bdf8);
  }

  private buildSnowmobile(
    darkSteel: THREE.Material,
    chrome: THREE.Material,
    glass: THREE.Material,
    tireMat: THREE.Material,
    lampWhite: THREE.Material,
    tailRed: THREE.Material
  ) {
    // Sleek tunnel chassis
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 2.25), darkSteel);
    tunnel.position.set(0, 0.48, -0.25);
    tunnel.castShadow = true;
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.46, 1.25), this.bodyMat);
    cowl.position.set(0, 0.84, 0.52);
    cowl.rotation.x = 0.18;
    cowl.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.28, 1.15), tireMat);
    seat.position.set(0, 0.88, -0.42);
    this.bodyGroup.add(tunnel, cowl, seat);

    // Rear rubber track
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 1.65), tireMat);
    track.position.set(0, 0.22, -0.45);
    track.castShadow = true;
    this.bodyGroup.add(track);

    // Windshield & handlebars
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.44, 0.06), glass);
    ws.position.set(0, 1.16, 0.62);
    ws.rotation.x = -0.5;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.82, 8), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.14, 0.28);
    this.bodyGroup.add(ws, bar);

    // Steerable front skis
    const buildSki = (sx: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.12, 0.95);
      const ski = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 1.35), this.accentMat);
      ski.castShadow = true;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.32), this.accentMat);
      tip.position.set(0, 0.1, 0.72);
      tip.rotation.x = -0.65;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 8), chrome);
      strut.position.set(0, 0.32, -0.1);
      pivot.add(ski, tip, strut);
      this.bodyGroup.add(pivot);
      this.steerPivots.push(pivot);
    };
    buildSki(-0.66);
    buildSki(0.66);

    // Cute rescue driver figure seated on snowmobile
    const driverBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.56, 8), this.bodyMat);
    driverBody.position.set(0, 1.24, -0.15);
    const driverHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    driverHead.position.set(0, 1.66, -0.12);
    this.bodyGroup.add(driverBody, driverHead);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), lampWhite);
    hl.position.set(0, 0.9, 1.15);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.06), tailRed);
    tl.position.set(0, 0.78, -1.36);
    this.bodyGroup.add(hl, tl);

    this.addBeacon(1.42, -0.95, 0xf97316);
  }

  public applyUpgrades(upgrades: VehicleUpgrades) {
    const paint = PAINT_OPTIONS[upgrades.paintIndex] || PAINT_OPTIONS[0];
    this.originalBodyColor.set(paint.bodyColor);
    this.bodyMat.color.set(paint.bodyColor);
    this.accentMat.color.set(paint.accentColor);

    if (this.bladeWingsGroup && this.id === 'snowplow') {
      while (this.bladeWingsGroup.children.length > 0) {
        this.bladeWingsGroup.remove(this.bladeWingsGroup.children[0]);
      }
      if (upgrades.blade > 1) {
        const extra = (upgrades.blade - 1) * 0.36;
        const wingMat = new THREE.MeshStandardMaterial({
          map: sharedCautionTex,
          roughness: 0.35,
          metalness: 0.65,
        });
        const wGeo = new THREE.BoxGeometry(extra, 0.7, 0.12);
        const wL = new THREE.Mesh(wGeo, wingMat);
        wL.position.set(-1.32 - extra / 2, 0.38, 0.36);
        wL.rotation.set(-0.24, 0.32, 0);
        const wR = new THREE.Mesh(wGeo, wingMat);
        wR.position.set(1.32 + extra / 2, 0.38, 0.36);
        wR.rotation.set(-0.24, -0.32, 0);
        this.bladeWingsGroup.add(wL, wR);
      }
    }
  }

  public setLightingMode(isNight: boolean, hasBeaconPro: boolean) {
    const boost = hasBeaconPro ? 1.65 : 1.0;
    if (this.headlightSpot) {
      this.headlightSpot.intensity = (isNight ? 8.5 : 2.6) * boost;
      this.headlightSpot.distance = (isNight ? 48 : 26) * (hasBeaconPro ? 1.4 : 1.0);
    }
    if (this.headlightGlow) {
      this.headlightGlow.intensity = (isNight ? 2.8 : 0.8) * boost;
      this.headlightGlow.distance = isNight ? 18 : 10;
    }
  }

  public triggerHitFlash() {
    this.hitFlashTimer = 0.14;
    this.bodyMat.emissive.set(0xffffff);
    this.bodyMat.emissiveIntensity = 0.8;
  }

  public updateVisuals(
    dt: number,
    steerAngle: number,
    distance: number,
    slip: number,
    plowLoad: number,
    passengers: number,
    hasCargo: boolean
  ) {
    for (const p of this.steerPivots) {
      p.rotation.y = steerAngle;
    }
    const roll = distance * 2.1;
    for (const s of this.spinMeshes) {
      s.rotation.x = roll;
    }
    if (this.beaconRotator && this.beaconLight) {
      this.beaconRotator.rotation.y += dt * 10;
      this.beaconLight.intensity = 1.4 + Math.sin(this.beaconRotator.rotation.y) * 0.9;
    }
    // Dynamic body roll
    const targetRoll = -steerAngle * 0.1 + slip * 0.04;
    this.bodyGroup.rotation.z = THREE.MathUtils.damp(this.bodyGroup.rotation.z, targetRoll, 9, dt);

    // Dynamic snow mound piled in front of plow blade
    if (this.plowSnowMound) {
      if (plowLoad > 0.05) {
        this.plowSnowMound.visible = true;
        const sc = 0.25 + plowLoad * 0.85;
        this.plowSnowMound.scale.set(1.1 + plowLoad * 0.65, 0.28 + plowLoad * 0.52, sc * 0.7);
      } else {
        this.plowSnowMound.visible = false;
      }
    }

    // Cargo & passenger indicators
    this.cargoCrateMesh.visible = hasCargo;
    this.passengerIndicatorGroup.children.forEach((child, idx) => {
      child.visible = idx < passengers;
    });

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      if (this.hitFlashTimer <= 0) {
        this.bodyMat.emissive.set(0x000000);
        this.bodyMat.emissiveIntensity = 0;
      }
    }
  }

  public dispose() {
    this.bodyMat.dispose();
    this.accentMat.dispose();
  }
}

/**
 * Composite 3D stranded vehicle model with blinking hazard lamps
 */
export function createStrandedVehicleMesh(
  kind: 'sedan' | 'suv' | 'van' | 'truck',
  colorHex: string
): { group: THREE.Group; hazardLights: THREE.Mesh[] } {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.28 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.12, metalness: 0.8 });
  const hazMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xff8800, emissiveIntensity: 2.0 });

  const scale = kind === 'truck' ? 1.3 : kind === 'van' ? 1.15 : kind === 'suv' ? 1.08 : 0.96;
  const chassisH = kind === 'truck' ? 0.95 : kind === 'van' ? 1.1 : kind === 'suv' ? 0.78 : 0.58;
  const length = kind === 'truck' ? 4.4 : kind === 'van' ? 4.1 : 3.6;

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.75 * scale, chassisH, length), bodyMat);
  base.position.y = 0.42 + chassisH / 2;
  base.castShadow = true;
  g.add(base);

  if (kind === 'truck') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7 * scale, 0.9, 1.5), bodyMat);
    cab.position.set(0, 1.5, 1.25);
    const cargoBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.85 * scale, 1.55, 2.7),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 })
    );
    cargoBox.position.set(0, 1.75, -0.8);
    g.add(cab, cargoBox);
  } else {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.52 * scale, 0.65, length * 0.56), bodyMat);
    top.position.set(0, 0.42 + chassisH + 0.3, -0.15);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.42 * scale, 0.46, 0.08), glassMat);
    ws.position.set(0, 0.42 + chassisH + 0.28, length * 0.28 - 0.14);
    g.add(top, ws);
  }

  // Wheels
  const wGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.34, 12);
  const wx = 0.88 * scale;
  const wz = length * 0.32;
  [
    [-wx, 0.4, wz],
    [wx, 0.4, wz],
    [-wx, 0.4, -wz],
    [wx, 0.4, -wz],
  ].forEach(([x, y, z]) => {
    const w = new THREE.Mesh(wGeo, darkMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, y, z);
    g.add(w);
  });

  // Hazard blinkers
  const hazardLights: THREE.Mesh[] = [];
  const hGeo = new THREE.BoxGeometry(0.22, 0.14, 0.1);
  [
    [-0.6 * scale, 0.85, length / 2 + 0.02],
    [0.6 * scale, 0.85, length / 2 + 0.02],
    [-0.6 * scale, 0.85, -length / 2 - 0.02],
    [0.6 * scale, 0.85, -length / 2 - 0.02],
  ].forEach(([x, y, z]) => {
    const hl = new THREE.Mesh(hGeo, hazMat.clone());
    hl.position.set(x, y, z);
    g.add(hl);
    hazardLights.push(hl);
  });

  // Soft snowbank around base indicating stuck vehicle
  const bank = new THREE.Mesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.92 })
  );
  bank.scale.set(1.65 * scale, 0.42, length * 0.62);
  bank.position.set(0, 0.18, 0);
  g.add(bank);

  return { group: g, hazardLights };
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

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.68, 8);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.14, 0.34, 0);
  const legR = legL.clone();
  legR.position.x = 0.14;
  g.add(legL, legR);

  // Coat torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.85, 10), coatMat);
  torso.position.y = 1.05;
  torso.castShadow = true;
  g.add(torso);

  // Head & beanie
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), skinMat);
  head.position.y = 1.72;
  const beanie = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), hatMat);
  beanie.position.y = 1.77;
  g.add(head, beanie);

  // Arms (animated waving)
  const armGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.62, 6);
  armGeo.translate(0, 0.25, 0);
  const leftArm = new THREE.Mesh(armGeo, coatMat);
  leftArm.position.set(-0.32, 1.32, 0);
  const rightArm = new THREE.Mesh(armGeo, coatMat);
  rightArm.position.set(0.32, 1.32, 0);
  g.add(leftArm, rightArm);

  // Small rescue flare stick beside them
  const flareGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5500 })
  );
  flareGlow.position.set(0.7, 0.22, 0.3);
  g.add(flareGlow);

  return { group: g, leftArm, rightArm };
}
