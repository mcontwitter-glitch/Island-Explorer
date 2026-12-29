// Post-processing stack: N8AO ambient occlusion, bloom, depth of field, tone mapping,
// teal/orange colour grading, vignette and SMAA. Built per quality tier.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, SMAAEffect, VignetteEffect, Effect, BlendFunction, DepthOfFieldEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { Quality } from './quality';

const GRADE_FRAG = /* glsl */ `
uniform vec3 uTint; uniform float uUnder; uniform float uSat; uniform float uContrast; uniform float uStorm;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb, 0.0);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // split toning: teal shadows, warm golden highlights
  vec3 shadowT = mix(vec3(0.99, 1.0, 1.01), vec3(0.9, 1.0, 1.06), uUnder);
  vec3 highT = mix(vec3(1.01, 1.0, 0.99), vec3(0.97, 1.02, 1.03), uUnder);
  c *= mix(shadowT, highT, smoothstep(0.04, 0.6, l));
  c *= uTint; // per-island theme tint (clear weather)
  // contrast around mid grey (in log-ish space) + saturation boost
  c = pow(c / 0.2, vec3(uContrast)) * 0.2;
  float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l2), c, uSat);
  if (uStorm > 0.0) {
    // storm grade: cool, slightly desaturated mids and shadows, warm light sources keep their colour, lifted blacks
    float l3 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 g = mix(vec3(l3), c, 0.72) * vec3(0.93, 0.99, 1.07);
    float warm = clamp((c.r - c.b) * 3.0, 0.0, 1.0);
    g = mix(g, c, warm * 0.75);
    g = g * 0.96 + 0.006;
    c = mix(c, g, uStorm);
  }
  outputColor = vec4(max(c, 0.0), inputColor.a);
}`;
export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', GRADE_FRAG, { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>([['uUnder', new THREE.Uniform(0)], ['uSat', new THREE.Uniform(1.28)], ['uContrast', new THREE.Uniform(1.16)], ['uStorm', new THREE.Uniform(0)], ['uTint', new THREE.Uniform(new THREE.Vector3(1, 1, 1))]]) });
  }
  set under(v: number) { this.uniforms.get('uUnder')!.value = v; }
}

export class Post {
  composer: EffectComposer;
  ao: N8AOPostPass | null = null;
  bloom: BloomEffect;
  dof: DepthOfFieldEffect | null = null;
  dofPass: EffectPass | null = null;
  grade = new GradeEffect();
  focus = new THREE.Vector3();
  private underwater = false;
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, public quality: Quality) {
    const ultra = quality === 'ultra';
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality !== 'low') {
      const ao = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
      ao.configuration.aoRadius = 1.6;
      ao.configuration.distanceFalloff = 1.2;
      ao.configuration.intensity = 2.0;
      ao.configuration.halfRes = !ultra;
      ao.configuration.depthAwareUpsampling = true;
      ao.configuration.gammaCorrection = false;
      ao.configuration.transparencyAware = false;
      ao.setQualityMode(ultra ? 'High' : 'Medium');
      this.ao = ao;
      this.composer.addPass(ao);
    }
    this.bloom = new BloomEffect({ luminanceThreshold: 1.1, luminanceSmoothing: 0.3, intensity: ultra ? 0.4 : 0.35, mipmapBlur: true, radius: 0.8 });
    const effects: Effect[] = [this.bloom];
    if (quality !== 'low') {
      this.dof = new DepthOfFieldEffect(camera, { focusDistance: 8, focusRange: 30, bokehScale: ultra ? 1.4 : 1.2, resolutionScale: 0.5 });
      (this.dof as any).target = this.focus;
      effects.push(this.dof);
    }
    effects.push(new ToneMappingEffect({ mode: ToneMappingMode.AGX }), this.grade, new VignetteEffect({ darkness: 0.28, offset: 0.35 }));
    // DOF must not share a pass with convolution effects that read neighbouring pixels
    if (this.dof) {
      this.composer.addPass(new EffectPass(camera, this.bloom));
      this.dofPass = new EffectPass(camera, this.dof);
      this.dofPass.enabled = ultra;
      this.composer.addPass(this.dofPass);
      this.composer.addPass(new EffectPass(camera, ...effects.slice(2)));
    } else this.composer.addPass(new EffectPass(camera, ...effects));
    this.composer.addPass(new EffectPass(camera, new SMAAEffect()));
  }
  /** clear-weather island theme grade */
  setTheme(tint: [number, number, number], sat: number, con: number) {
    this.grade.uniforms.get('uTint')!.value.set(tint[0], tint[1], tint[2]); this.grade.uniforms.get('uSat')!.value = sat; this.grade.uniforms.get('uContrast')!.value = con;
  }
  /** storm layer 6: soft bloom (lower threshold, wider) + storm colour grade */
  setStorm() {
    this.bloom.luminanceMaterial.threshold = 0.72; this.bloom.luminanceMaterial.smoothing = 0.45; this.bloom.intensity = 0.65;
    this.grade.uniforms.get('uStorm')!.value = 1; this.grade.uniforms.get('uSat')!.value = 1.08; this.grade.uniforms.get('uContrast')!.value = 1.1;
  }
  setUnderwater(u: boolean) {
    if (u === this.underwater) return;
    this.underwater = u;
    this.grade.under = u ? 1 : 0;
    if (this.dof) { this.dof.bokehScale = u ? (this.quality === 'ultra' ? 3.0 : 2.4) : 1.4; if (this.dofPass) this.dofPass.enabled = u || this.quality === 'ultra'; }
    if (this.ao) this.ao.configuration.intensity = u ? 1.4 : 2.4;
  }
  /** keep the in-focus band proportional to the focus distance so wide shots stay sharp */
  update(camPos: THREE.Vector3) {
    if (!this.dof) return;
    const d = camPos.distanceTo(this.focus);
    (this.dof as any).cocMaterial.focusRange = this.underwater ? Math.max(9, d * 0.9) : Math.max(25, d * 1.6);
  }
  setSize(w: number, h: number) { this.composer.setSize(w, h); }
  render(dt: number) { this.composer.render(dt); }
}
