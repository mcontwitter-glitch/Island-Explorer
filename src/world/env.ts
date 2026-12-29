import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { waterUniforms } from './water';
import { CAUSTIC_GLSL } from '../core/textures';

export const SUN_ELEV = 19, SUN_AZ = 215;
export const ABOVE_FOG = new THREE.Color('#b2cad8');
export const UNDER_FOG = new THREE.Color('#0f7591');
export function sunDirection() { return new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - SUN_ELEV), THREE.MathUtils.degToRad(SUN_AZ)); }

/** stylised cumulus cloud dome (also baked into the reflection cube) */
export function makeClouds(sunDir: THREE.Vector3) {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    uniforms: { uTime: waterUniforms.uTime, uSun: { value: sunDir.clone() } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `uniform float uTime; uniform vec3 uSun; varying vec3 vD;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vD);
  if (d.y < 0.0) discard;
  vec2 uv = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.004, uTime * 0.0015);
  float base = fbm(uv * 0.9);
  float detail = fbm(uv * 3.1 + 4.0);
  float c = smoothstep(0.5, 0.78, base * 0.8 + detail * 0.32);
  c *= smoothstep(0.02, 0.16, d.y);
  float sun = pow(max(dot(d, uSun), 0.0), 6.0);
  float shade = smoothstep(0.35, 0.95, detail);
  vec3 col = mix(vec3(0.70, 0.76, 0.86), vec3(1.05, 1.02, 0.98), shade);
  col += vec3(1.0, 0.72, 0.45) * sun * 0.9 * (1.0 - c * 0.5);
  gl_FragColor = vec4(col * 1.15, c * 0.92);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), m);
  mesh.frustumCulled = false; mesh.renderOrder = -1; mesh.name = 'clouds';
  return mesh;
}
function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!; const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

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
    sh.uniforms.uTime = waterUniforms.uTime;
    if (!sh.vertexShader.includes('varying vec3 vUwPos')) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vUwPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 uwp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nuwp = instanceMatrix * uwp;\n#endif\nvUwPos = (modelMatrix * uwp).xyz; }');
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vUwPos; uniform float uCamAbove; uniform vec3 uDeep; uniform vec3 uShallow; uniform float uTime;\n' + CAUSTIC_GLSL)
      .replace('#include <tonemapping_fragment>', `
if (vUwPos.y < 0.0) {
  // animated caustics dancing over up-facing surfaces
  float caD = -vUwPos.y;
  float ca = causticPattern(vUwPos.xz * 0.45, uTime * 1.2);
  float upF = clamp(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) * 0.8 + 0.2, 0.0, 1.0);
  gl_FragColor.rgb += gl_FragColor.rgb * ca * 1.3 * upF * exp(-caD * 0.07) * smoothstep(0.0, 0.5, caD);
}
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
  sun = new THREE.DirectionalLight(0xffe0b4, 3.6);
  hemi = new THREE.HemisphereLight(0xb4dcff, 0x56603c, 0.75);
  clouds: THREE.Mesh;
  sunDir = new THREE.Vector3();
  cubeRT: THREE.WebGLCubeRenderTarget;
  shafts: THREE.Mesh;
  snow: THREE.Points;
  underwater = false;
  fogAbove = new THREE.FogExp2(ABOVE_FOG.getHex(), 0.00042);
  fogUnder = new THREE.FogExp2(UNDER_FOG.getHex(), 0.028);
  constructor(private scene: THREE.Scene, private renderer: THREE.WebGLRenderer, shadowSize: number) {
    this.sky = new Sky();
    this.sky.scale.setScalar(20000);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 2.6; u.rayleigh.value = 1.9; u.mieCoefficient.value = 0.0022; u.mieDirectionalG.value = 0.86;
    const phi = THREE.MathUtils.degToRad(90 - SUN_ELEV), theta = THREE.MathUtils.degToRad(SUN_AZ);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    u.sunPosition.value.copy(this.sunDir);
    const tameSky = (s: Sky) => { s.material.fragmentShader = s.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * vec3(0.66, 0.7, 0.76), 1.0 );'); if (s.material.uniforms.cloudCoverage) s.material.uniforms.cloudCoverage.value = 0.0; };
    tameSky(this.sky);
    scene.add(this.sky);
    this.clouds = makeClouds(this.sunDir); scene.add(this.clouds);
    waterUniforms.uSunDir.value.copy(this.sunDir);

    this.sun.castShadow = shadowSize > 0;
    if (shadowSize > 0) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      const c = this.sun.shadow.camera; c.left = -90; c.right = 90; c.top = 90; c.bottom = -90; c.near = 1; c.far = 600;
      this.sun.shadow.bias = -0.0003; this.sun.shadow.normalBias = 0.45; this.sun.shadow.radius = 3; this.sun.shadow.blurSamples = 12;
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
    tameSky(sky2);
    skyScene.add(sky2);
    // a soft dark "sea" below horizon so reflections of the lower hemisphere are not black
    const lower = new THREE.Mesh(new THREE.SphereGeometry(15000, 32, 16, 0, Math.PI * 2, Math.PI / 2 + 0.02, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1c4458, side: THREE.BackSide }));
    skyScene.add(lower);
    skyScene.add(makeClouds(this.sunDir));
    cubeCam.update(renderer, skyScene);
    waterUniforms.uSky.value = this.cubeRT.texture;
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(skyScene, 0.02).texture;
    scene.environmentIntensity = 0.7;
    pm.dispose();

    // underwater god rays: soft additive light sheets hanging from the surface, slanted along the sun,
    // flickering with the waves above
    const shaftMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: waterUniforms.uTime },
      vertexShader: 'varying vec2 vUv; varying float vSeed; varying float vCamD; attribute float aSeed; void main(){ vUv=uv; vSeed=aSeed; vec4 mv = modelViewMatrix*vec4(position,1.0); vCamD = -mv.z; gl_Position=projectionMatrix*mv; }',
      fragmentShader: `uniform float uTime; varying vec2 vUv; varying float vSeed; varying float vCamD;
float h(float p){ return fract(sin(p * 127.1) * 43758.5453); }
float n(float p){ float i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(h(i), h(i+1.0), f); }
void main(){
  float x = vUv.x;
  float drift = uTime * 0.12 + vSeed * 20.0;
  float streaks = n(x * 7.0 + drift) * 0.6 + n(x * 17.0 - drift * 1.3) * 0.4;
  float band = smoothstep(0.0, 0.35, x) * smoothstep(1.0, 0.65, x);
  float flick = 0.55 + 0.45 * sin(uTime * 0.7 + vSeed * 13.0 + x * 5.0);
  float fall = pow(vUv.y, 1.35);
  float near = smoothstep(0.5, 5.0, vCamD) * (1.0 - smoothstep(60.0, 110.0, vCamD));
  float a = band * streaks * streaks * flick * fall * near * 0.16;
  gl_FragColor = vec4(vec3(0.55, 0.92, 1.0) * a, 1.0);
}`,
    });
    const shaftGeo = new THREE.BufferGeometry();
    const P: number[] = [], UV: number[] = [], S: number[] = [], I: number[] = [];
    const nShaft = 90;
    for (let i = 0; i < nShaft; i++) {
      const a = Math.random() * Math.PI * 2, r = 2 + Math.pow(Math.random(), 0.7) * 55, w = 1.2 + Math.random() * 5.5, h = 45 + Math.random() * 25;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r, ta = a + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
      const ox = Math.cos(ta) * w, oz = Math.sin(ta) * w;
      const lean = 0.42; // rays slant along the sun direction
      const b = P.length / 3;
      P.push(cx - ox, 0, cz - oz, cx + ox, 0, cz + oz, cx + ox * 1.6 + this.sunDir.x * -h * lean, -h, cz + oz * 1.6 + this.sunDir.z * -h * lean, cx - ox * 1.6 + this.sunDir.x * -h * lean, -h, cz - oz * 1.6 + this.sunDir.z * -h * lean);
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

    // marine snow / plankton drifting around the camera underwater
    const n = 3200, sp = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) sp[i] = (Math.random() - 0.5) * 40;
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd8f4ee, size: 0.09, map: softDot(), transparent: true, opacity: 0.75, depthWrite: false, sizeAttenuation: true }));
    this.snow.frustumCulled = false; this.snow.visible = false;
    scene.add(this.snow);
  }

  update(cam: THREE.Camera, focus: THREE.Vector3, surfaceY: number, t: number) {
    // shadow camera follows the player, snapped to texels to avoid shimmering
    const s = 180 / (this.sun.shadow.mapSize.x || 1);
    const fx = Math.round(focus.x / s) * s, fz = Math.round(focus.z / s) * s;
    this.sun.position.set(fx + this.sunDir.x * 300, focus.y + this.sunDir.y * 300, fz + this.sunDir.z * 300);
    this.sun.target.position.set(fx, focus.y, fz);
    this.sky.position.copy(cam.position); this.clouds.position.copy(cam.position);
    const under = cam.position.y < surfaceY - 0.08;
    if (under !== this.underwater) {
      this.underwater = under;
      this.scene.fog = under ? this.fogUnder : this.fogAbove;
      this.shafts.visible = under; this.snow.visible = under;
      this.sky.visible = !under; this.clouds.visible = !under;
      this.scene.background = under ? UNDER_FOG.clone() : null;
      uwUniforms.uCamAbove.value = under ? 0 : 1;
    }
    if (under) {
      // deeper = darker fog
      const depth = Math.max(0, -cam.position.y);
      const k = Math.exp(-depth * 0.028);
      (this.fogUnder.color as THREE.Color).copy(UNDER_FOG).multiplyScalar(0.3 + 0.7 * k);
      (this.scene.background as THREE.Color).copy(this.fogUnder.color);
      this.shafts.position.set(cam.position.x, Math.min(0, surfaceY), cam.position.z);
      this.snow.position.set(Math.floor(cam.position.x / 40) * 40, Math.floor(cam.position.y / 40) * 40, Math.floor(cam.position.z / 40) * 40);
      const arr = this.snow.geometry.attributes.position.array as Float32Array;
      // wrap particles around the camera
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= 0.003; arr[i] += Math.sin(t * 0.3 + i) * 0.002;
        for (let c = 0; c < 3; c++) {
          const rel = arr[i + c] + (this.snow.position as any)[['x', 'y', 'z'][c]] - (cam.position as any)[['x', 'y', 'z'][c]];
          if (rel > 20) arr[i + c] -= 40; else if (rel < -20) arr[i + c] += 40;
        }
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
  }
}
