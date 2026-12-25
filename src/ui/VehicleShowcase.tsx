import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EquipmentId, VehicleId, VehicleUpgrades } from '../game/types';
import { createEquipmentPropMesh, RescueVehicleRig } from '../game/VehicleModels';
import { PAINT_OPTIONS } from '../game/vehicles';
import { t } from '../i18n';

interface VehicleShowcaseProps {
  mode: 'vehicle' | 'equipment';
  vehicleId?: VehicleId;
  upgrades?: VehicleUpgrades;
  equipped?: EquipmentId[];
  equipmentId?: EquipmentId;
  installed?: boolean;
  /** When true the garage module only previews the vehicle without exiting-equipment */
  className?: string;
}

interface OrbitState {
  theta: number;   // yaw around Y
  phi: number;     // polar angle from +Y
  radius: number;  // camera distance to target
  targetY: number; // look-at height
  minR: number;
  maxR: number;
  thetaVel: number; // inertia (rad/s)
  lastTouch: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Standalone Three.js turntable used by the Garage.
 * Reuses the exact in-game RescueVehicleRig / equipment prop meshes so what
 * you see here is what you drive.
 * v9: drag to rotate, wheel / pinch to zoom, double-tap or ↺ button to reset, inertia + resume auto-spin.
 */
export const VehicleShowcase: React.FC<VehicleShowcaseProps> = ({
  mode,
  vehicleId = 'snowplow',
  upgrades,
  equipped = [],
  equipmentId = 'heavy_winch',
  installed = false,
  className = '',
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<RescueVehicleRig | null>(null);
  const propRef = useRef<THREE.Group | null>(null);
  const applyDefaultOrbitRef = useRef<() => void>(() => {});
  const orbitRef = useRef<OrbitState>({
    theta: 0.62, phi: 1.22, radius: 8.4, targetY: 1.05, minR: 4.2, maxR: 15, thetaVel: 0, lastTouch: 0,
  });

  // one-time scene bootstrap
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    turntable: THREE.Group;
    raf: number;
  } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.style.touchAction = 'none';

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
    camera.position.set(5.4, 3.6, 6.4);
    camera.lookAt(0, 1.05, 0);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.15);
    const dir = new THREE.DirectionalLight(0xfff4e0, 2.4);
    dir.position.set(6, 10, 5);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -6;
    dir.shadow.camera.right = 6;
    dir.shadow.camera.top = 6;
    dir.shadow.camera.bottom = -6;
    const rim = new THREE.PointLight(0x38bdf8, 18, 18, 1.6);
    rim.position.set(-5, 3.2, -4);
    const warm = new THREE.PointLight(0xf59e0b, 14, 16, 1.8);
    warm.position.set(4, 2.2, 4.5);
    scene.add(hemi, dir, rim, warm);

    // Showroom floor disc + glowing trim ring
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(4.6, 4.75, 0.22, 56),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.45 })
    );
    floor.position.y = -0.12;
    floor.receiveShadow = true;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.045, 8, 72),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(4.15, 0.025, 6, 72),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    ring2.rotation.x = Math.PI / 2;
    ring2.position.y = 0.005;
    scene.add(floor, ring, ring2);

    const turntable = new THREE.Group();
    scene.add(turntable);

    const state = { renderer, scene, camera, turntable, raf: 0 };
    sceneRef.current = state;

    const resize = () => {
      const w = host.clientWidth || 300;
      const h = host.clientHeight || 200;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    // ---------------- pointer orbit controls (mouse + touch, one finger rotates, pinch zooms)
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;
    let lastTapAt = 0;
    let lastMoveAt = 0;

    const resetOrbit = () => {
      const o = orbitRef.current;
      const def = defaultOrbitFor(mode, vehicleId);
      o.theta = def.theta;
      o.phi = def.phi;
      o.radius = def.radius;
      o.targetY = def.targetY;
      o.minR = def.minR;
      o.maxR = def.maxR;
      o.thetaVel = 0;
      o.lastTouch = performance.now();
    };

    const onPointerDown = (e: PointerEvent) => {
      const o = orbitRef.current;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      o.thetaVel = 0;
      o.lastTouch = performance.now();
      try { renderer.domElement.setPointerCapture(e.pointerId); } catch { /* noop */ }
      if (pointers.size === 1) {
        const now = performance.now();
        if (now - lastTapAt < 280) resetOrbit();
        lastTapAt = now;
      }
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const o = orbitRef.current;
      const now = performance.now();
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        const dTheta = -dx * 0.0085;
        o.theta += dTheta;
        o.phi = clamp(o.phi - dy * 0.006, 0.55, 1.45);
        const dt = Math.max(0.008, (now - lastMoveAt) / 1000);
        o.thetaVel = clamp(dTheta / dt, -6, 6) * 0.6;
      } else if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0 && d > 0) {
          o.radius = clamp(o.radius * (pinchDist / d), o.minR, o.maxR);
        }
        pinchDist = d;
      }
      lastMoveAt = now;
      o.lastTouch = now;
    };
    const onPointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinchDist = 0;
      orbitRef.current.lastTouch = performance.now();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const o = orbitRef.current;
      o.radius = clamp(o.radius * Math.exp(e.deltaY * 0.0012), o.minR, o.maxR);
      o.lastTouch = performance.now();
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });

    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const o = orbitRef.current;
      // inertia after release, then gentle auto-spin when idle
      if (pointers.size === 0) {
        if (Math.abs(o.thetaVel) > 0.01) {
          o.theta += o.thetaVel * dt;
          o.thetaVel *= Math.pow(0.04, dt);
          o.lastTouch = now;
        } else if (now - o.lastTouch > 4000) {
          o.theta += dt * 0.32;
        }
      }
      o.theta = ((o.theta + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      const sp = Math.sin(o.phi);
      camera.position.set(
        o.radius * sp * Math.sin(o.theta),
        o.targetY + o.radius * Math.cos(o.phi),
        o.radius * sp * Math.cos(o.theta)
      );
      camera.lookAt(0, o.targetY, 0);
      // expose orbit for E2E probes: "theta,phi,radius"
      host.dataset.cam = `${o.theta.toFixed(3)},${o.phi.toFixed(3)},${o.radius.toFixed(2)}`;
      renderer.render(scene, camera);
      state.raf = requestAnimationFrame(loop);
    };
    state.raf = requestAnimationFrame(loop);

    applyDefaultOrbitRef.current = resetOrbit;
    resetOrbit();

    return () => {
      cancelAnimationFrame(state.raf);
      ro.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      rigRef.current?.dispose();
      rigRef.current = null;
      propRef.current = null;
      turntable.clear();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, []);

  // rebuild turntable content when the shown object changes
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    const { turntable } = st;

    // clear previous
    if (rigRef.current) {
      turntable.remove(rigRef.current.group);
      rigRef.current.dispose();
      rigRef.current = null;
    }
    if (propRef.current) {
      turntable.remove(propRef.current);
      propRef.current.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mt) => mt?.dispose());
        }
      });
      propRef.current = null;
    }

    const o = orbitRef.current;
    const def = defaultOrbitFor(mode, vehicleId);
    o.targetY = def.targetY;
    o.radius = def.radius;
    o.minR = def.minR;
    o.maxR = def.maxR;

    if (mode === 'vehicle') {
      const paint = PAINT_OPTIONS[upgrades?.paintIndex ?? 0] || PAINT_OPTIONS[0];
      const up = upgrades || { engine: 1, tires: 1, blade: 1, winch: 1, antiSlip: 1, paintIndex: 0 };
      const rig = new RescueVehicleRig(vehicleId, { ...up, paintIndex: paint.cost >= 0 ? up.paintIndex : 0 }, false);
      rig.applyUpgrades(up, equipped);
      rig.applyEquipment(equipped);
      rig.group.position.y = 0.02;
      const small = vehicleId === 'snowmobile';
      const scale = small ? 1.12 : 0.92;
      rig.group.scale.setScalar(scale);
      turntable.add(rig.group);
      rigRef.current = rig;
      (window as unknown as { __showcaseRig?: RescueVehicleRig }).__showcaseRig = rig; // E2E / QA probe
    } else {
      const prop = createEquipmentPropMesh(equipmentId, installed);
      prop.position.y = 0.32;
      prop.scale.setScalar(1.25);
      turntable.add(prop);
      propRef.current = prop;
    }
    o.theta = def.theta;
    o.phi = def.phi;
    o.thetaVel = 0;
    o.lastTouch = performance.now();
  }, [mode, vehicleId, upgrades, equipped, equipmentId, installed]);

  const handleResetClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const o = orbitRef.current;
    const def = defaultOrbitFor(mode, vehicleId);
    o.theta = def.theta;
    o.phi = def.phi;
    o.radius = def.radius;
    o.targetY = def.targetY;
    o.thetaVel = 0;
    o.lastTouch = performance.now();
  };

  return (
    <div className={`relative w-full h-full ${className}`}>
      <div ref={hostRef} className="w-full h-full" style={{ touchAction: 'none' }} />
      <button
        type="button"
        aria-label={t('garage.resetView')}
        title={t('garage.resetViewHint')}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={handleResetClick}
        className="absolute bottom-2 right-3 z-10 w-10 h-10 rounded-full text-slate-200 flex items-center justify-center active:opacity-60"
        style={{ background: 'rgba(11,20,32,.55)', border: '1px solid rgba(255,255,255,.14)' }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4">
          <path d="M3 12a9 9 0 1 0 3-6.7" />
          <path d="M3 4v5h5" />
        </svg>
      </button>
    </div>
  );
};

function defaultOrbitFor(mode: 'vehicle' | 'equipment', vehicleId: VehicleId) {
  if (mode === 'equipment') {
    return { theta: 0.62, phi: 1.22, radius: 4.6, targetY: 0.5, minR: 2.4, maxR: 9 };
  }
  const small = vehicleId === 'snowmobile';
  return {
    theta: 0.62,
    phi: 1.22,
    radius: small ? 9.2 : 10.8,
    targetY: small ? 0.7 : 0.95,
    minR: 4.6,
    maxR: 16,
  };
}