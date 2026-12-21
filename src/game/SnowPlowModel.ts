import * as THREE from 'three';
import { VehicleUpgrades } from './types';

/**
 * Procedural Snowplow Truck Model
 * 3-12+ part procedural composite model with articulated steering, spinning wheels,
 * hydraulic plow blade, chrome stacks, and rotating emergency beacon.
 */

export class SnowPlowModel {
  public group: THREE.Group;
  public chassisGroup: THREE.Group;
  public bladeGroup: THREE.Group;
  public bladeWingsGroup: THREE.Group;
  public frontLeftWheel: THREE.Group;
  public frontRightWheel: THREE.Group;
  public rearLeftWheel: THREE.Group;
  public rearRightWheel: THREE.Group;
  public beaconRotator: THREE.Group;
  public beaconLight: THREE.PointLight;
  public headlightLeft: THREE.SpotLight;
  public headlightRight: THREE.SpotLight;

  private bodyMaterial: THREE.MeshStandardMaterial;
  private bladeMaterial: THREE.MeshStandardMaterial;
  private wheelMeshes: THREE.Mesh[] = [];

  constructor(initialUpgrades: VehicleUpgrades) {
    this.group = new THREE.Group();
    this.chassisGroup = new THREE.Group();
    this.group.add(this.chassisGroup);

    // Dynamic materials
    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xef6c00, // Safety orange default
      roughness: 0.35,
      metalness: 0.45,
    });

    // Create caution stripe texture for plow blade
    const bladeTexture = this.createCautionStripeTexture();
    this.bladeMaterial = new THREE.MeshStandardMaterial({
      map: bladeTexture,
      roughness: 0.3,
      metalness: 0.65,
    });

    const darkSteelMaterial = new THREE.MeshStandardMaterial({
      color: 0x24272c,
      roughness: 0.6,
      metalness: 0.8,
    });

    const chromeMaterial = new THREE.MeshStandardMaterial({
      color: 0xe0e6ed,
      roughness: 0.15,
      metalness: 0.95,
    });

    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0x88ccff,
      roughness: 0.1,
      metalness: 0.9,
      transparent: true,
      opacity: 0.75,
    });

    const tireMaterial = new THREE.MeshStandardMaterial({
      color: 0x181a1d,
      roughness: 0.85,
      metalness: 0.1,
    });

    const rimMaterial = new THREE.MeshStandardMaterial({
      color: 0xcccccc,
      roughness: 0.3,
      metalness: 0.85,
    });

    // --- 1. CHASSIS & UNDERCARRIAGE ---
    const chassisFrameGeo = new THREE.BoxGeometry(1.6, 0.4, 3.8);
    const chassisMesh = new THREE.Mesh(chassisFrameGeo, darkSteelMaterial);
    chassisMesh.position.set(0, 0.55, 0);
    chassisMesh.castShadow = true;
    chassisMesh.receiveShadow = true;
    this.chassisGroup.add(chassisMesh);

    // --- 2. TRUCK CABIN (Primary Silhouette) ---
    // Lower cab body
    const lowerCabGeo = new THREE.BoxGeometry(1.9, 0.75, 2.1);
    const lowerCab = new THREE.Mesh(lowerCabGeo, this.bodyMaterial);
    lowerCab.position.set(0, 1.05, 0.6);
    lowerCab.castShadow = true;
    this.chassisGroup.add(lowerCab);

    // Upper cab / roof
    const upperCabGeo = new THREE.BoxGeometry(1.7, 0.75, 1.35);
    const upperCab = new THREE.Mesh(upperCabGeo, this.bodyMaterial);
    upperCab.position.set(0, 1.7, 0.4);
    upperCab.castShadow = true;
    this.chassisGroup.add(upperCab);

    // Hood / engine bay
    const hoodGeo = new THREE.BoxGeometry(1.75, 0.55, 1.25);
    const hood = new THREE.Mesh(hoodGeo, this.bodyMaterial);
    hood.position.set(0, 1.05, 1.95);
    hood.castShadow = true;
    this.chassisGroup.add(hood);

    // Windshield (front)
    const windshieldGeo = new THREE.BoxGeometry(1.55, 0.6, 0.08);
    const windshield = new THREE.Mesh(windshieldGeo, glassMaterial);
    windshield.position.set(0, 1.65, 1.08);
    windshield.rotation.x = -0.15;
    this.chassisGroup.add(windshield);

    // Side windows
    const sideWindowGeo = new THREE.BoxGeometry(0.08, 0.48, 0.95);
    const leftWindow = new THREE.Mesh(sideWindowGeo, glassMaterial);
    leftWindow.position.set(-0.86, 1.68, 0.4);
    const rightWindow = new THREE.Mesh(sideWindowGeo, glassMaterial);
    rightWindow.position.set(0.86, 1.68, 0.4);
    this.chassisGroup.add(leftWindow, rightWindow);

    // --- 3. REAR BED & SALT HOPPER (Secondary Read) ---
    const bedGeo = new THREE.BoxGeometry(1.85, 0.55, 1.7);
    const bed = new THREE.Mesh(bedGeo, darkSteelMaterial);
    bed.position.set(0, 0.95, -1.1);
    bed.castShadow = true;
    this.chassisGroup.add(bed);

    // Salt Hopper (V-shaped container)
    const hopperGeo = new THREE.CylinderGeometry(0.8, 0.45, 0.8, 6);
    const hopper = new THREE.Mesh(hopperGeo, this.bodyMaterial);
    hopper.position.set(0, 1.45, -1.1);
    hopper.rotation.y = Math.PI / 6;
    hopper.castShadow = true;
    this.chassisGroup.add(hopper);

    // Salt Spreader spinner disk at rear
    const spinnerGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.08, 12);
    const spinnerMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.6, roughness: 0.3 });
    const spinner = new THREE.Mesh(spinnerGeo, spinnerMat);
    spinner.position.set(0, 0.4, -2.05);
    this.chassisGroup.add(spinner);

    // --- 4. EXHAUST STACKS (Chrome Accents) ---
    const stackGeo = new THREE.CylinderGeometry(0.07, 0.07, 1.4, 12);
    const stackCapGeo = new THREE.CylinderGeometry(0.09, 0.07, 0.15, 12);

    const leftStack = new THREE.Mesh(stackGeo, chromeMaterial);
    leftStack.position.set(-0.95, 1.7, -0.3);
    const leftCap = new THREE.Mesh(stackCapGeo, chromeMaterial);
    leftCap.position.set(0, 0.72, 0);
    leftCap.rotation.x = -0.3;
    leftStack.add(leftCap);

    const rightStack = new THREE.Mesh(stackGeo, chromeMaterial);
    rightStack.position.set(0.95, 1.7, -0.3);
    const rightCap = new THREE.Mesh(stackCapGeo, chromeMaterial);
    rightCap.position.set(0, 0.72, 0);
    rightCap.rotation.x = -0.3;
    rightStack.add(rightCap);

    this.chassisGroup.add(leftStack, rightStack);

    // --- 5. CAB ROOF SAFETY BEACON (Active Light) ---
    const beaconBaseGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.08, 12);
    const beaconBase = new THREE.Mesh(beaconBaseGeo, darkSteelMaterial);
    beaconBase.position.set(0, 2.12, 0.4);
    this.chassisGroup.add(beaconBase);

    const beaconDomeGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12);
    const beaconDomeMat = new THREE.MeshStandardMaterial({
      color: 0xffaa00,
      emissive: 0xff8800,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.85,
    });
    const beaconDome = new THREE.Mesh(beaconDomeGeo, beaconDomeMat);
    beaconDome.position.set(0, 0.11, 0);
    beaconBase.add(beaconDome);

    this.beaconRotator = new THREE.Group();
    beaconDome.add(this.beaconRotator);

    this.beaconLight = new THREE.PointLight(0xff9900, 2.5, 9, 1.5);
    this.beaconLight.position.set(0, 2.4, 0.4);
    this.chassisGroup.add(this.beaconLight);

    // --- 6. HEADLIGHTS & ROOF FLOODS ---
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfffee0,
      emissiveIntensity: 2.5,
    });
    const headlightGeo = new THREE.BoxGeometry(0.22, 0.14, 0.05);

    const hlLeft = new THREE.Mesh(headlightGeo, headlightMat);
    hlLeft.position.set(-0.65, 0.95, 2.59);
    const hlRight = new THREE.Mesh(headlightGeo, headlightMat);
    hlRight.position.set(0.65, 0.95, 2.59);
    this.chassisGroup.add(hlLeft, hlRight);

    // Spotlights projected onto the snow
    this.headlightLeft = new THREE.SpotLight(0xfff7e6, 3.5, 28, Math.PI / 5, 0.4, 1.2);
    this.headlightLeft.position.set(-0.65, 1.1, 2.5);
    this.headlightLeft.target.position.set(-0.65, 0, 14);
    this.chassisGroup.add(this.headlightLeft);
    this.chassisGroup.add(this.headlightLeft.target);

    this.headlightRight = new THREE.SpotLight(0xfff7e6, 3.5, 28, Math.PI / 5, 0.4, 1.2);
    this.headlightRight.position.set(0.65, 1.1, 2.5);
    this.headlightRight.target.position.set(0.65, 0, 14);
    this.chassisGroup.add(this.headlightRight);
    this.chassisGroup.add(this.headlightRight.target);

    // --- 7. HEAVY-DUTY FRONT SNOWPLOW BLADE ---
    this.bladeGroup = new THREE.Group();
    this.bladeGroup.position.set(0, 0.28, 2.5); // mounted at front of truck
    this.chassisGroup.add(this.bladeGroup);

    // Hydraulic push arms
    const pistonGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8);
    const p1 = new THREE.Mesh(pistonGeo, chromeMaterial);
    p1.rotation.x = Math.PI / 3;
    p1.position.set(-0.55, 0.35, -0.35);
    const p2 = new THREE.Mesh(pistonGeo, chromeMaterial);
    p2.rotation.x = Math.PI / 3;
    p2.position.set(0.55, 0.35, -0.35);
    this.bladeGroup.add(p1, p2);

    // Main curved steel blade
    // We create a curved curved plow shape via Extrude or curved Box segments
    const mainBladeGeo = new THREE.BoxGeometry(2.4, 0.7, 0.12);
    const mainBlade = new THREE.Mesh(mainBladeGeo, this.bladeMaterial);
    mainBlade.position.set(0, 0.38, 0.3);
    mainBlade.rotation.x = -0.25; // angled slightly back to deflect snow
    mainBlade.castShadow = true;
    this.bladeGroup.add(mainBlade);

    // Blade rubber snow deflector flap on top
    const deflectorGeo = new THREE.BoxGeometry(2.44, 0.12, 0.06);
    const deflectorMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const deflector = new THREE.Mesh(deflectorGeo, deflectorMat);
    deflector.position.set(0, 0.72, 0.24);
    this.bladeGroup.add(deflector);

    // Blade edge marker flags (springy steel poles with amber balls)
    const markerPoleGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.8, 6);
    const markerTipGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const markerTipMat = new THREE.MeshStandardMaterial({ color: 0xff8800, emissive: 0xff6600, emissiveIntensity: 0.6 });

    const leftMarker = new THREE.Mesh(markerPoleGeo, chromeMaterial);
    leftMarker.position.set(-1.18, 0.6, 0.3);
    const leftTip = new THREE.Mesh(markerTipGeo, markerTipMat);
    leftTip.position.set(0, 0.42, 0);
    leftMarker.add(leftTip);

    const rightMarker = new THREE.Mesh(markerPoleGeo, chromeMaterial);
    rightMarker.position.set(1.18, 0.6, 0.3);
    const rightTip = new THREE.Mesh(markerTipGeo, markerTipMat);
    rightTip.position.set(0, 0.42, 0);
    rightMarker.add(rightTip);

    this.bladeGroup.add(leftMarker, rightMarker);

    // Blade expandable wings group (for upgrades)
    this.bladeWingsGroup = new THREE.Group();
    this.bladeGroup.add(this.bladeWingsGroup);
    this.updateBladeWings(initialUpgrades.bladeLevel);

    // --- 8. 4 CHUNKY STUDDED TIRES (Articulated Steering + Spin) ---
    this.frontLeftWheel = new THREE.Group();
    this.frontRightWheel = new THREE.Group();
    this.rearLeftWheel = new THREE.Group();
    this.rearRightWheel = new THREE.Group();

    this.frontLeftWheel.position.set(-1.08, 0.48, 1.45);
    this.frontRightWheel.position.set(1.08, 0.48, 1.45);
    this.rearLeftWheel.position.set(-1.08, 0.48, -1.15);
    this.rearRightWheel.position.set(1.08, 0.48, -1.15);

    this.chassisGroup.add(
      this.frontLeftWheel,
      this.frontRightWheel,
      this.rearLeftWheel,
      this.rearRightWheel
    );

    const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.42, 18);
    const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.43, 12);

    const createWheelMesh = () => {
      const g = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, tireMaterial);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMaterial);
      rim.rotation.z = Math.PI / 2;
      g.add(tire, rim);
      return g;
    };

    const wFL = createWheelMesh();
    this.frontLeftWheel.add(wFL);
    const wFR = createWheelMesh();
    this.frontRightWheel.add(wFR);
    const wRL = createWheelMesh();
    this.rearLeftWheel.add(wRL);
    const wRR = createWheelMesh();
    this.rearRightWheel.add(wRR);

    // Store references for spinning along X axis
    this.wheelMeshes = [wFL.children[0] as THREE.Mesh, wFR.children[0] as THREE.Mesh, wRL.children[0] as THREE.Mesh, wRR.children[0] as THREE.Mesh];

    // --- 9. CONTACT SHADOW DISK ---
    const shadowGeo = new THREE.PlaneGeometry(3.6, 5.2);
    const shadowTex = this.createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.02, 0.4);
    this.group.add(shadowMesh);
  }

  /**
   * Generates procedural caution stripes for plow blade
   */
  private createCautionStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    // Yellow background
    ctx.fillStyle = '#ffb300';
    ctx.fillRect(0, 0, 512, 128);

    // Bold black diagonal hazard stripes
    ctx.fillStyle = '#1e2024';
    ctx.beginPath();
    const stripeWidth = 32;
    for (let x = -128; x < 512 + 128; x += stripeWidth * 2) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + stripeWidth, 0);
      ctx.lineTo(x + stripeWidth + 64, 128);
      ctx.lineTo(x + 64, 128);
      ctx.closePath();
    }
    ctx.fill();

    // Subtle steel wear border
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(0, 0, 512, 8);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(0, 120, 512, 8);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.set(1, 1);
    return texture;
  }

  /**
   * Generates radial contact shadow texture
   */
  private createContactShadowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
    grad.addColorStop(0, 'rgba(10, 18, 30, 0.85)');
    grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.45)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const texture = new THREE.CanvasTexture(canvas);
    return texture;
  }

  /**
   * Visual updates when upgrades are purchased
   */
  public updateBladeWings(bladeLevel: number) {
    // Clear old wings
    while (this.bladeWingsGroup.children.length > 0) {
      this.bladeWingsGroup.remove(this.bladeWingsGroup.children[0]);
    }

    if (bladeLevel > 1) {
      const extraWidth = (bladeLevel - 1) * 0.38;
      const wingGeo = new THREE.BoxGeometry(extraWidth, 0.65, 0.1);

      // Left wing extension angled forward
      const leftWing = new THREE.Mesh(wingGeo, this.bladeMaterial);
      leftWing.position.set(-1.2 - extraWidth / 2, 0.38, 0.38);
      leftWing.rotation.set(-0.25, 0.35, 0);
      leftWing.castShadow = true;

      // Right wing extension angled forward
      const rightWing = new THREE.Mesh(wingGeo, this.bladeMaterial);
      rightWing.position.set(1.2 + extraWidth / 2, 0.38, 0.38);
      rightWing.rotation.set(-0.25, -0.35, 0);
      rightWing.castShadow = true;

      this.bladeWingsGroup.add(leftWing, rightWing);
    }
  }

  public setPaintColor(colorHex: string) {
    this.bodyMaterial.color.set(colorHex);
  }

  /**
   * Animate steering angle, wheel roll, and flashing emergency beacon
   */
  public updateVisuals(delta: number, steerAngle: number, distanceTraveled: number, isDrifting: boolean) {
    // Steer front wheels smoothly
    this.frontLeftWheel.rotation.y = steerAngle;
    this.frontRightWheel.rotation.y = steerAngle;

    // Roll wheels based on distance traveled
    const wheelCircumference = Math.PI * 0.96;
    const rollAngle = (distanceTraveled / wheelCircumference) * Math.PI * 2;
    this.frontLeftWheel.children[0].rotation.x = rollAngle;
    this.frontRightWheel.children[0].rotation.x = rollAngle;
    this.rearLeftWheel.children[0].rotation.x = rollAngle;
    this.rearRightWheel.children[0].rotation.x = rollAngle;

    // Rotate safety beacon
    const beaconSpeed = isDrifting ? 16.0 : 8.0;
    this.beaconRotator.rotation.y += delta * beaconSpeed;
    const lightPulse = 2.0 + Math.sin(this.beaconRotator.rotation.y * 2) * 1.5;
    this.beaconLight.intensity = lightPulse;

    // Subtle chassis suspension body roll on steering & drift
    const targetRoll = -steerAngle * 0.12 + (isDrifting ? (steerAngle > 0 ? 0.08 : -0.08) : 0);
    this.chassisGroup.rotation.z = THREE.MathUtils.damp(this.chassisGroup.rotation.z, targetRoll, 8, delta);
  }

  public dispose() {
    this.bladeMaterial.map?.dispose();
    this.bladeMaterial.dispose();
    this.bodyMaterial.dispose();
  }
}
