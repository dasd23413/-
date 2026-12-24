import * as THREE from 'three';
import { ResolvedChapterEnv } from './chapterEnv';
import { WeatherMode } from './types';

/**
 * v14 P5 — procedural sky dome: per-chapter zenith→horizon gradient, sun/moon disc + halo,
 * twinkling star field at night, animated aurora ribbons for the summit / polar chapters,
 * and a blizzard white-out blend that keeps the storm chapters reading flat and murky.
 * Render-first (depthTest off) and follows the camera so it never clips or parallaxes.
 */
export class SkyDome {
  public readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  public readonly group = new THREE.Group();
  private time = 0;

  constructor() {
    const geo = new THREE.SphereGeometry(280, 32, 20);
    this.mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x2f5b9a) },
        uHorizon: { value: new THREE.Color(0xc2d8ec) },
        uSunColor: { value: new THREE.Color(0xfff1d0) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.4).normalize() },
        uNight: { value: 0 },
        uAurora: { value: 0 },
        uBlizzard: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uNight;
        uniform float uAurora;
        uniform float uBlizzard;
        uniform float uTime;
        varying vec3 vDir;

        float hash13(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.12, 1.0);

          // --- vertical gradient: horizon haze -> zenith ---
          float t = pow(clamp((h + 0.04) / 0.62, 0.0, 1.0), 0.72);
          vec3 col = mix(uHorizon, uZenith, t);
          // below-horizon band sinks to a darker haze so the dome never shows a hard seam
          float below = smoothstep(0.0, -0.1, h);
          col = mix(col, uHorizon * 0.82, below);

          // --- sun / moon: disc + tight halo + broad forward-scatter ---
          float sd = max(dot(d, normalize(uSunDir)), 0.0);
          float disc = smoothstep(0.99925, 0.99965, sd);
          float halo = pow(sd, 220.0) * 0.85 + pow(sd, 22.0) * 0.28 + pow(sd, 4.0) * 0.07;
          float sunVis = (1.0 - 0.88 * uBlizzard) * smoothstep(-0.02, 0.06, d.y);
          col += uSunColor * (disc * 1.9 + halo) * sunVis;

          // --- stars: dense fine cells thresholded to small round points (kept tiny so cells never read as squares) ---
          if (uNight > 0.01 && d.y > 0.02) {
            vec3 cell = floor(d * 300.0);
            float rnd = hash13(cell);
            if (rnd > 0.9965) {
              vec3 c = normalize(cell + 0.5);
              float ang = max(dot(d, c), 0.0);
              float pt = smoothstep(0.99988, 0.999985, ang);
              float tw = 0.55 + 0.45 * sin(uTime * (1.4 + rnd * 9.0) + rnd * 61.0);
              col += vec3(0.82, 0.9, 1.0) * pt * tw * uNight * (1.0 - 0.8 * uBlizzard) * smoothstep(0.02, 0.2, d.y);
            }
          }

          // --- aurora curtains: layered ribbons with vertical ray striations ---
          if (uAurora > 0.01 && d.y > 0.03) {
            float az = atan(d.x, d.z);
            float el = d.y;
            float w1 = sin(az * 3.0 + sin(az * 1.7 + uTime * 0.16) * 1.25 + uTime * 0.07);
            float w2 = sin(az * 5.5 - uTime * 0.11 + sin(az * 2.3 + uTime * 0.09) * 0.9);
            float center1 = 0.22 + 0.09 * w1;
            float band1 = exp(-pow((el - center1) / 0.13, 2.0));
            float center2 = 0.40 + 0.06 * w2;
            float band2 = exp(-pow((el - center2) / 0.1, 2.0)) * 0.55;
            float rays = 0.55 + 0.45 * sin(az * 74.0 + sin(uTime * 0.5 + az * 9.0) * 2.2);
            float rays2 = 0.6 + 0.4 * sin(az * 110.0 - uTime * 0.8);
            float curtain = band1 * rays + band2 * rays2;
            float edgeFade = smoothstep(0.04, 0.16, el) * (1.0 - smoothstep(0.52, 0.7, el));
            float sweep = 0.72 + 0.28 * sin(az * 1.3 + uTime * 0.05);
            vec3 green = vec3(0.18, 1.0, 0.56);
            vec3 violet = vec3(0.56, 0.36, 1.0);
            vec3 tint = mix(green, violet, clamp(0.5 + 0.5 * sin(az * 2.1 + uTime * 0.08), 0.0, 1.0));
            col += tint * curtain * edgeFade * sweep * uAurora * (1.0 - 0.75 * uBlizzard);
          }

          // --- blizzard white-out: flatten everything into the fog colour ---
          col = mix(col, uHorizon, 0.86 * uBlizzard * smoothstep(-0.05, 0.35, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = true;
    this.group.add(this.mesh);
  }

  /** Palette + feature toggles derived from the resolved chapter environment. */
  public applyEnv(env: ResolvedChapterEnv, chapterId: number, weather: WeatherMode) {
    const sky = new THREE.Color(env.skyColor);
    const fog = new THREE.Color(env.fogColor);
    const u = this.mat.uniforms;
    if (env.isNight) {
      // deep polar night: darken and cool the sky colour for the zenith, keep the horizon = fog
      const zenith = sky.clone().multiplyScalar(0.42);
      zenith.b = Math.min(1, zenith.b + 0.08);
      (u.uZenith.value as THREE.Color).copy(zenith);
      (u.uHorizon.value as THREE.Color).copy(fog);
    } else {
      // daylight: push the sky colour toward saturated blue overhead, horizon stays the fog tint
      const zenith = sky.clone().lerp(new THREE.Color(0x2a66b8), 0.42).multiplyScalar(0.92);
      (u.uZenith.value as THREE.Color).copy(zenith);
      (u.uHorizon.value as THREE.Color).copy(sky.clone().lerp(fog, 0.55));
    }
    (u.uSunColor.value as THREE.Color).setHex(env.sunColor);
    const ce = Math.cos(env.sunElevation);
    (u.uSunDir.value as THREE.Vector3)
      .set(Math.sin(env.sunAzimuth) * ce, Math.max(0.08, Math.sin(env.sunElevation)), Math.cos(env.sunAzimuth) * ce)
      .normalize();
    u.uNight.value = env.isNight ? 1 : 0;
    // aurora: Ch5 summit (dusk + polar night), weaker on Ch4/Ch3 nights
    const auroraByChapter: Record<number, number> = { 1: 0.12, 2: 0.22, 3: 0.28, 4: 0.42, 5: 1.0 };
    let aurora = auroraByChapter[chapterId] ?? 0.15;
    if (!env.isNight) aurora *= 0.55;
    u.uAurora.value = aurora;
    u.uBlizzard.value = weather === 'blizzard' || weather === 'night_blizzard' ? 1 : 0;
    this.mesh.visible = true;
  }

  public update(dt: number, camX: number, camY: number, camZ: number) {
    this.time += dt;
    this.mat.uniforms.uTime.value = this.time;
    this.mesh.position.set(camX, camY - 2, camZ);
  }

  /** Diagnostics for tests / E2E */
  public getDebug() {
    const u = this.mat.uniforms;
    return {
      night: u.uNight.value as number,
      aurora: u.uAurora.value as number,
      blizzard: u.uBlizzard.value as number,
      zenith: (u.uZenith.value as THREE.Color).getHexString(),
      horizon: (u.uHorizon.value as THREE.Color).getHexString(),
      time: this.time,
    };
  }

  public dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}