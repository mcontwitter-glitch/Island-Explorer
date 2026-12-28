import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { waterUniforms } from './water';

export const SUN_ELEV = 24, SUN_AZ = 215;
export const ABOVE_FOG = new THREE.Color('#9fbfd4');
export const UNDER_FOG = new THREE.Color('#0a4757');

export const uwUniforms = { uCamAbove: { value: 1 } };

/** Props living underwater are drawn after the water surface and fade into the water colour themselves. */
export function underwaterMaterial<T extends THREE.Material>(m: T): T {
  m.transparent = true; (m as any).depthWrite = true;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uCamAbove = uwUniforms.uCamAbove;
    sh.uniforms.uDeep = waterUniforms.uDeep;
    sh.uniforms.uShallow = waterUniforms.uShallow;
    if (!sh.vertexShader.includes('varying vec3 vUwPos')) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUwPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 uwp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nuwp = instanceMatrix * uwp;\n#endif\nvUwPos = (modelMatrix * uwp).xyz; }');
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUwPos; uniform float uCamAbove; uniform vec3 uDeep; uniform vec3 uShallow;')
      .replace('#include <tonemapping_fragment>', `
if (uCamAbove > 0.5) {
  float below = max(-vUwPos.y, 0.0);
  vec3 Vv = normalize(cameraPosition - vUwPos);
  float path = below / max(Vv.y, 0.06);
  float k = 1.0 - exp(-path * 0.22);
  k = max(k, 0.22 * smoothstep(0.0, 0.3, below));
  vec3 body = mix(uShallow, uDeep, 0.6) * 0.8;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, body, k);
  // let the already-drawn water surface (reflections, glints) show through at grazing angles
  float Fr = 0.02 + 0.98 * pow(1.0 - clamp(Vv.y, 0.0, 1.0), 5.0);
  gl_FragColor.a *= (1.0 - clamp(Fr * 1.2 + k * 0.35, 0.0, 0.92)) * smoothstep(0.0, 0.25, below) + (1.0 - smoothstep(0.0, 0.25, below));
}
#include <tonemapping_fragment>`);
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (key ? key() : '') + '-uw';
  return m;
}

export class Environment {
  sky: Sky;
  sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  hemi = new THREE.HemisphereLight(0xbfdcff, 0x3a4a30, 0.55);
  sunDir = new THREE.Vector3();
  cubeRT: THREE.WebGLCubeRenderTarget;
  shafts: THREE.Mesh;
  snow: THREE.Points;
  underwater = false;
  fogAbove = new THREE.FogExp2(ABOVE_FOG.getHex(), 0.00032);
  fogUnder = new THREE.FogExp2(UNDER_FOG.getHex(), 0.028);
  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, shadowSize: number) {
    this.sky = new Sky();
    this.sky.scale.setScalar(20000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 4.2; u.rayleigh.value = 1.35; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    const phi = THREE.MathUtils.degToRad(90 - SUN_ELEV), theta = THREE.MathUtils.degToRad(SUN_AZ);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(this.sunDir);
    scene.add(this.sky);
    waterUniforms.uSunDir.value.copy(this.sunDir);

    this.sun.castShadow = shadowSize > 0;
    if (shadowSize > 0) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      const c = this.sun.shadow.camera; c.left = -70; c.right = 70; c.top = 70; c.bottom = -70; c.near = 1; c.far = 600;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    }
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = this.fogAbove;

    // sky cube for water reflections + PMREM environment for PBR materials
    this.cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const cubeCam = new THREE.CubeCamera(1, 30000, this.cubeRT);
    const skyScene = new THREE.Scene();
    const sky2 = new Sky(); sky2.scale.setScalar(20000);
    Object.assign(sky2.material.uniforms.turbidity, { value: u.turbidity.value });
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) sky2.material.uniforms[k].value = u[k].value;
    sky2.material.uniforms.sunPosition.value.copy(this.sunDir);
    skyScene.add(sky2);
    // a soft dark "sea" below horizon so reflections of the lower hemisphere are not black
    const lower = new THREE.Mesh(new THREE.SphereGeometry(15000, 32, 16, 0, Math.PI * 2, Math.PI / 2 + 0.02, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1c4458, side: THREE.BackSide }));
    skyScene.add(lower);
    cubeCam.update(renderer, skyScene);
    waterUniforms.uSky.value = this.cubeRT.texture;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(skyScene, 0.02).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();

    // underwater god rays: a ring of soft additive light sheets that follow the camera
    const shaftMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uTime: waterUniforms.uTime },
      vertexShader: 'varying vec2 vUv; varying float vSeed; attribute float aSeed; void main(){ vUv=uv; vSeed=aSeed; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float uTime; varying vec2 vUv; varying float vSeed; void main(){ float x=vUv.x; float band=smoothstep(0.0,0.5,x)*smoothstep(1.0,0.5,x); float flick=0.55+0.45*sin(uTime*0.6+vSeed*13.0+x*4.0); float fall=pow(vUv.y,1.6); gl_FragColor=vec4(vec3(0.45,0.85,0.9)*band*flick*fall*0.09,1.0); }',
    });
    const shaftGeo = new THREE.BufferGeometry();
    const P: number[] = [], UV: number[] = [], S: number[] = [], I: number[] = [];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 26, w = 1.5 + Math.random() * 3.5, h = 40;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, ta = a + Math.PI / 2;
      const ox = Math.cos(ta) * w, oz = Math.sin(ta) * w;
      const lean = 0.35; // rays slant along the sun direction
      const b = P.length / 3;
      P.push(cx - ox, 0, cz - oz, cx + ox, 0, cz + oz, cx + ox + this.sunDir.x * -h * lean, -h, cz + oz + this.sunDir.z * -h * lean, cx - ox + this.sunDir.x * -h * lean, -h, cz - oz + this.sunDir.z * -h * lean);
      UV.push(0, 1, 1, 1, 1, 0, 0, 0); const sd = Math.random(); S.push(sd, sd, sd, sd);
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    shaftGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    shaftGeo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    shaftGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(S, 1));
    shaftGeo.setIndex(I);
    this.shafts = new THREE.Mesh(shaftGeo, shaftMat);
    this.shafts.frustumCulled = false; this.shafts.visible = false; this.shafts.renderOrder = 5;
    scene.add(this.shafts);

    // marine snow / plankton particles around the camera underwater
    const n = 900, sp = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) sp[i] = (Math.random() - 0.5) * 40;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe8e0, size: 0.06, transparent: true, opacity: 0.6, depthWrite: false }));
    this.snow.frustumCulled = false; this.snow.visible = false;
    scene.add(this.snow);
  }

  update(cam: THREE.Camera, focus: THREE.Vector3, surfaceY: number, t: number) {
    // shadow camera follows the player, snapped to texels to avoid shimmering
    const s = 140 / (this.sun.shadow.mapSize.x || 1);
    const fx = Math.round(focus.x / s) * s, fz = Math.round(focus.z / s) * s;
    this.sun.position.set(fx + this.sunDir.x * 300, focus.y + this.sunDir.y * 300, fz + this.sunDir.z * 300);
    this.sun.target.position.set(fx, focus.y, fz);
    this.sky.position.copy(cam.position);
    const under = cam.position.y < surfaceY - 0.08;
    if (under !== this.underwater) {
      this.underwater = under;
      this.scene.fog = under ? this.fogUnder : this.fogAbove;
      this.shafts.visible = under; this.snow.visible = under;
      this.sky.visible = !under;
      this.scene.background = under ? UNDER_FOG.clone() : null;
      uwUniforms.uCamAbove.value = under ? 0 : 1;
    }
    if (under) {
      // deeper = darker fog
      const depth = Math.max(0, -cam.position.y);
      const k = Math.exp(-depth * 0.035);
      (this.fogUnder.color as THREE.Color).copy(UNDER_FOG).multiplyScalar(0.35 + 0.65 * k);
      (this.scene.background as THREE.Color).copy(this.fogUnder.color);
      this.shafts.position.set(cam.position.x, Math.min(0, surfaceY), cam.position.z);
      this.snow.position.set(Math.floor(cam.position.x / 40) * 40, Math.floor(cam.position.y / 40) * 40, Math.floor(cam.position.z / 40) * 40);
      const arr = this.snow.geometry.attributes.position.array as Float32Array;
      // wrap particles around the camera
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 0.004;
        for (let c = 0; c < 3; c++) {
          const rel = arr[i + c] + (this.snow.position as any)[['x', 'y', 'z'][c]] - (cam.position as any)[['x', 'y', 'z'][c]];
          if (rel > 20) arr[i + c] -= 40; else if (rel < -20) arr[i + c] += 40;
        }
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
  }
}
