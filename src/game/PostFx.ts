import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** Soft optical vignette applied after bloom (linear space, before tone-mapping OutputPass). */
const VignetteShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uDarkness: { value: 0.3 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uDarkness;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = vUv - 0.5;
      // slightly taller falloff in portrait so corners do not tunnel
      float r = length(q * vec2(1.0, 0.82)) * 1.55;
      float vig = 1.0 - uDarkness * smoothstep(0.55, 1.05, r);
      gl_FragColor = vec4(c.rgb * vig, c.a);
    }
  `,
};

/**
 * v14 P5 — lightweight post-processing stack for High quality only:
 * RenderPass → UnrealBloom (lamps, sun disc, aurora, hazard strobes) → vignette → OutputPass (ACES + sRGB).
 * Battery / Medium / software GL skip this entirely and fall back to renderer.render().
 */
export class PostFx {
  public enabled = false;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private vignette: ShaderPass;
  private output: OutputPass;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer = renderer;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(390, 844), 0.34, 0.55, 0.84);
    this.composer.addPass(this.bloom);
    this.vignette = new ShaderPass(VignetteShader);
    this.vignette.uniforms.uDarkness.value = 0.3;
    this.composer.addPass(this.vignette);
    this.output = new OutputPass();
    this.composer.addPass(this.output);
    this.enabled = false;
  }

  public setEnabled(on: boolean) {
    this.enabled = on;
    // When the composer runs, renderer.render is called several times per frame (scene + bloom mips + output);
    // keep info accumulation manual so draw-call telemetry reflects the whole frame.
    this.renderer.info.autoReset = !on;
    if (on) this.composer.setSize(this.renderer.domElement.width / this.renderer.getPixelRatio(), this.renderer.domElement.height / this.renderer.getPixelRatio());
  }

  public setSize(width: number, height: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
  }

  public setBloom(strength: number, radius: number, threshold: number) {
    this.bloom.strength = strength;
    this.bloom.radius = radius;
    this.bloom.threshold = threshold;
  }

  public render(scene: THREE.Scene, camera: THREE.Camera) {
    if (!this.enabled) {
      this.renderer.render(scene, camera);
      return;
    }
    this.renderer.info.reset();
    this.composer.render();
  }

  public getDebug() {
    return {
      enabled: this.enabled,
      bloomStrength: this.bloom.strength,
      bloomRadius: this.bloom.radius,
      bloomThreshold: this.bloom.threshold,
      vignette: this.vignette.uniforms.uDarkness.value as number,
    };
  }

  public dispose() {
    this.renderer.info.autoReset = true;
    this.bloom.dispose();
    this.composer.dispose();
  }
}