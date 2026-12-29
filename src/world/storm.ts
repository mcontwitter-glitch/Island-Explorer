// Storm rebuild, layers 2-6 (see core/layers.ts). Everything here is visual only: no colliders, physics or save data.
import * as THREE from 'three';
import { on, PHONE_LITE } from '../core/layers';
import { A } from './assets';
import { waterUniforms } from './water';
import { GFX } from '../core/quality';

function hash(x: number, y: number) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x: number, y: number, wrap: number) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const w = (a: number) => ((a % wrap) + wrap) % wrap;
  const a = hash(w(ix), iy), b = hash(w(ix + 1), iy), c = hash(w(ix), iy + 1), d = hash(w(ix + 1), iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// ------------------------------------------------------------------ layer 3: storm sky
export const STORM_FOG = new THREE.Color('#5d6670');
/** procedural overcast storm sky (equirect, linear HDR); replaces the sunny HDRI so the IBL, the water's sky
 *  reflection cube and the background all come from the same storm */
export function makeStormSky(): THREE.DataTexture {
  const Wd = 512, Hd = 256, data = new Float32Array(Wd * Hd * 4);
  const zen = new THREE.Color('#2a3038'), hor = STORM_FOG, gnd = new THREE.Color('#3a3e40'), tmp = new THREE.Color();
  for (let y = 0; y < Hd; y++) {
    const v = y / (Hd - 1), el = (0.5 - v) * Math.PI;
    for (let x = 0; x < Wd; x++) {
      const u = x / Wd; let f = 0, a = 0.5, fr = 4;
      for (let o = 0; o < 5; o++) { f += a * vnoise(u * fr, v * fr * 0.5 + o * 7.3, fr); a *= 0.5; fr *= 2; }
      if (el > 0) {
        tmp.copy(hor).lerp(zen, Math.pow(Math.min(1, el / 1.2), 0.6));
        tmp.multiplyScalar(0.55 + 0.9 * f);
        // a brighter break low in the clouds
        const br = Math.exp(-Math.pow((u - 0.6) * 6, 2) - Math.pow((el - 0.25) * 5, 2));
        tmp.r += br * 0.5; tmp.g += br * 0.5; tmp.b += br * 0.48;
      } else tmp.copy(hor).lerp(gnd, Math.min(1, -el * 3));
      const i = (y * Wd + x) * 4; data[i] = tmp.r * 0.9; data[i + 1] = tmp.g * 0.9; data[i + 2] = tmp.b * 0.9; data[i + 3] = 1;
    }
  }
  const t = new THREE.DataTexture(data, Wd, Hd, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
  t.flipY = true; t.needsUpdate = true; t.colorSpace = THREE.LinearSRGBColorSpace;
  return t;
}

export const stormUniforms = { uTime: { value: 0 }, uFlash: { value: 0 } };
/** fast-moving low storm clouds over the sky, lit from inside by lightning */
function stormDome() {
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
    uniforms: stormUniforms,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `uniform float uTime; uniform float uFlash; varying vec3 vD;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.07+vec2(1.7,9.2); a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vD);
  if (d.y < -0.02) discard;
  vec2 uv = d.xz / (max(d.y, 0.0) + 0.1) * 1.2;
  vec2 w = vec2(uTime * 0.035, uTime * 0.012);
  float b = fbm(uv * 0.7 + w);
  float s = fbm(uv * 2.3 + w * 1.8 + b);
  float c = smoothstep(0.32, 0.72, b * 0.75 + s * 0.4);
  float under = smoothstep(0.35, 0.9, s);
  vec3 col = mix(vec3(0.16, 0.18, 0.21), vec3(0.42, 0.45, 0.5), under);
  col += vec3(0.75, 0.8, 1.0) * uFlash * (0.6 + 1.6 * under);
  float a = c * 0.88 * smoothstep(-0.02, 0.12, d.y);
  gl_FragColor = vec4(col, a);
}`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(8800, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m);
  mesh.frustumCulled = false; mesh.renderOrder = -1; mesh.name = 'storm-clouds';
  return mesh;
}

// ------------------------------------------------------------------ layer 2 / 6: material pass
/** world-space (triplanar) detail normal + roughness from a scanned set, injected into any standard material that
 *  has no normal map (procedural plants, vertex-coloured props, terrain); close-up ground also gets the scanned albedo */
const detail = { uDetN: { value: null as THREE.Texture | null }, uDetR: { value: null as THREE.Texture | null }, uDetC: { value: null as THREE.Texture | null }, uDetScale: { value: 0.3 }, uWet: { value: 0 } };
const patched = new WeakSet<THREE.Material>();
const TRI = '\nvec3 stTri(sampler2D t, vec3 p, vec3 w) { return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }\n';
export const stormStats = { detail: 0, wet: 0, skipped: 0 };
function patchMaterial(m: THREE.MeshStandardMaterial, ground: boolean) {
  if (patched.has(m)) return; patched.add(m);
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  const wantDetail = on(2) && !!detail.uDetN.value && (ground || !m.normalMap);
  if (on(6)) { m.roughness = Math.max(0.12, m.roughness * 0.6); m.color.multiplyScalar(ground ? 0.8 : 0.86); m.envMapIntensity = (m.envMapIntensity ?? 1) * 1.25; stormStats.wet++; }
  if (!wantDetail) { m.needsUpdate = true; return; }
  stormStats.detail++;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, detail);
    if (!sh.vertexShader.includes('#include <project_vertex>') || !sh.fragmentShader.includes('#include <emissivemap_fragment>')) { stormStats.skipped++; return; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 sw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nsw = instanceMatrix * sw;\n#endif\nvStW = (modelMatrix * sw).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStW; uniform sampler2D uDetN; uniform sampler2D uDetR; uniform sampler2D uDetC; uniform float uDetScale; uniform float uWet;' + TRI)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 bw = pow(abs(nW), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
  vec3 p = vStW * uDetScale;
  vec2 tX = texture2D(uDetN, p.zy, 1.0).xy * 2.0 - 1.0, tY = texture2D(uDetN, p.xz, 1.0).xy * 2.0 - 1.0, tZ = texture2D(uDetN, p.xy, 1.0).xy * 2.0 - 1.0; // +1 mip bias: softer, no sparkle
  vec3 pert = vec3(0.0, tX.y, tX.x) * bw.x + vec3(tY.x, 0.0, tY.y) * bw.y + vec3(tZ.x, tZ.y, 0.0) * bw.z;
  float camD = length(cameraPosition - vStW);
  float k = ${ground ? '0.42' : '0.35'} * (1.0 - smoothstep(6.0, 32.0, camD)); // gentle and close-up only: no grain at a distance
  normal = normalize(normal + (viewMatrix * vec4(pert, 0.0)).xyz * k);
  float dr = stTri(uDetR, p, bw).g;
  roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.55 + 0.9 * dr, k), 0.04, 1.0);
  ${ground ? 'vec3 dc = stTri(uDetC, p * 0.7, bw); float dl = dot(dc, vec3(0.333)); diffuseColor.rgb *= mix(vec3(1.0), clamp(dc / max(dl, 0.05), 0.85, 1.15) * (0.9 + 0.2 * dl), k * 0.35);' : ''}
  // rain-wet: water collects on up-facing surfaces
  roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.35, uWet * smoothstep(0.3, 0.9, nW.y));
}`);
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + (ground ? '-stG' : '-stD');
  m.needsUpdate = true;
}

export class Storm {
  dome: THREE.Mesh | null = null;
  hemi: THREE.HemisphereLight | null = null;
  fire: THREE.PointLight | null = null;
  flames: THREE.Sprite[] = [];
  rain: THREE.LineSegments | null = null;
  splash: THREE.Points | null = null;
  private splashPos: Float32Array | null = null; private splashPh: Float32Array | null = null; private splashRate: Float32Array | null = null;
  private nextFlash = 6; private flashT = -1; private scanT = 0;
  constructor(private scene: THREE.Scene, private groundAt: (x: number, z: number) => number, private terrainMats: Set<THREE.Material>) {
    const set = A.pbr.wetrock || A.pbr.stone, gset = A.pbr.mud || set;
    if (set) { detail.uDetN.value = set.normalMap; detail.uDetR.value = set.arm; detail.uDetC.value = (gset?.map || set.map) ?? null; }
    if (on(3)) {
      this.dome = stormDome(); scene.add(this.dome);
      this.hemi = new THREE.HemisphereLight(0x9aa8b8, 0x2e3028, 0.9); scene.add(this.hemi);
      waterUniforms.uSunColor.value.setRGB(0.32, 0.34, 0.38);
    }
    if (on(4)) {
      waterUniforms.uStorm.value = 1;
      waterUniforms.uDeep.value.set('#0b1d24'); waterUniforms.uShallow.value.set('#2b5552'); waterUniforms.uScatter.value.set('#1d4a44');
    }
    if (on(6)) { waterUniforms.uRain.value = 1; detail.uWet.value = 1; this.buildRain(); }
    this.scanMaterials();
  }

  /** layer 5: one warm light (the campfire) spilling onto the beach, the cabin side and Lil Foot */
  addCampfire(g: THREE.Object3D | null) {
    if (!on(5) || !g) return;
    const l = new THREE.PointLight(0xff8a3a, 38, 16, 2); l.position.set(0, 0.75, 0); l.castShadow = false;
    g.add(l); this.fire = l;
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!;
    const gr = x.createRadialGradient(32, 40, 0, 32, 36, 30); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.35, 'rgba(255,150,50,0.75)'); gr.addColorStop(1, 'rgba(255,60,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(3.2, 1.7, 0.7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      s.position.set((i - 1) * 0.12, 0.35 + i * 0.12, (i % 2) * 0.1 - 0.05); s.scale.set(0.7, 0.95, 1); g.add(s); this.flames.push(s);
    }
  }

  private buildRain() {
    const N = PHONE_LITE ? 900 : [1800, 5000, 8000][GFX.t];
    const P = new Float32Array(N * 2 * 3), E = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); for (let e = 0; e < 2; e++) { P.set([x, y, z], (i * 2 + e) * 3); E[i * 2 + e] = e; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(E, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uT: { value: 0 }, uCam: { value: new THREE.Vector3() } }]),
      vertexShader: `#include <common>
#include <fog_pars_vertex>
uniform float uT; uniform vec3 uCam; attribute float aEnd; varying float vA;
void main(){
  vec3 box = vec3(60.0, 34.0, 60.0);
  vec3 vel = vec3(2.2, -17.0, 0.9);
  vec3 p = mod(position * box + vel * uT - uCam + box * 0.5, box) - box * 0.5 + uCam;
  p -= vel * 0.045 * aEnd;
  vA = 1.0 - smoothstep(14.0, 30.0, length(p.xz - uCam.xz));
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`,
      fragmentShader: `#include <common>
#include <fog_pars_fragment>
varying float vA;
void main(){ gl_FragColor = vec4(vec3(0.72, 0.78, 0.86), 0.32 * vA);
#include <fog_fragment>
}`,
    });
    this.rain = new THREE.LineSegments(g, m); this.rain.frustumCulled = false; this.rain.name = 'rain'; this.rain.renderOrder = 6;
    this.scene.add(this.rain);
    // splashes: little crowns where drops hit the ground, the sea or a roof
    const S = [160, 420, 600][GFX.t];
    this.splashPos = new Float32Array(S * 3); this.splashPh = new Float32Array(S); this.splashRate = new Float32Array(S);
    for (let i = 0; i < S; i++) { this.splashPh[i] = Math.random(); this.splashRate[i] = 2.2 + Math.random() * 1.6; this.splashPos[i * 3 + 1] = -999; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(this.splashPos, 3)); sg.setAttribute('aPh', new THREE.BufferAttribute(this.splashPh, 1));
    const sm = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPx: { value: 300 } }]),
      vertexShader: `#include <common>
#include <fog_pars_vertex>
attribute float aPh; uniform float uPx; varying float vPh;
void main(){ vPh = aPh; vec4 mvPosition = viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition; gl_PointSize = uPx * (0.25 + 0.5 * aPh) / max(-mvPosition.z, 0.5);
#include <fog_vertex>
}`,
      fragmentShader: `#include <common>
#include <fog_pars_fragment>
varying float vPh;
void main(){
  vec2 q = gl_PointCoord * 2.0 - 1.0; q.y = (q.y - 0.35) * 2.6;
  float r = length(q);
  float ring = smoothstep(0.18, 0.0, abs(r - (0.35 + 0.6 * vPh))) * (1.0 - vPh);
  float drop = smoothstep(0.25, 0.0, length(vec2(q.x * 1.6, gl_PointCoord.y * 2.0 - 0.4 + vPh * 1.2 - 0.6))) * (1.0 - vPh) * step(vPh, 0.5);
  float a = max(ring, drop) * 0.55;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vec3(0.82, 0.86, 0.92), a);
#include <fog_fragment>
}`,
    });
    this.splash = new THREE.Points(sg, sm); this.splash.frustumCulled = false; this.splash.name = 'rain-splash'; this.splash.renderOrder = 6;
    this.scene.add(this.splash);
  }

  /** materials appear as tiles stream in, so the pass re-runs every couple of seconds (each material once) */
  scanMaterials() {
    if (!on(2) && !on(6)) return;
    this.scene.traverse(o => {
      const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
      const ms = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of ms) if (m && (m as THREE.MeshStandardMaterial).isMeshStandardMaterial) patchMaterial(m as THREE.MeshStandardMaterial, this.terrainMats.has(m));
    });
  }

  /** objects hidden in the planar reflection pass */
  get noReflect(): THREE.Object3D[] { return [this.rain, this.splash, this.dome].filter(Boolean) as THREE.Object3D[]; }

  private cullT = 0;
  update(dt: number, t: number, cam: THREE.Camera, focus: THREE.Vector3, underwater: boolean, env: { sun: THREE.DirectionalLight; fogAbove: THREE.FogExp2 }, scene: THREE.Scene, scans: THREE.Mesh[] = []) {
    stormUniforms.uTime.value = t;
    // layer 1 budget: scanned props only render close by and only cast shadows very close
    if (on(1) && (this.cullT -= dt) < 0) {
      this.cullT = 0.4; const v = new THREE.Vector3();
      for (const m of scans) { const d = m.getWorldPosition(v).distanceTo(cam.position); m.visible = d < 60; m.castShadow = d < 22; }
    }
    if ((this.scanT -= dt) < 0) { this.scanT = 2; this.scanMaterials(); }
    if (on(3)) {
      // drifting cloud gaps let more or less light through; now and then lightning lights everything
      const gap = 0.55 + 0.45 * (Math.sin(t * 0.13) * 0.5 + Math.sin(t * 0.31 + 1.3) * 0.3 + Math.sin(t * 0.07 + 4.0) * 0.2);
      this.nextFlash -= dt;
      if (this.nextFlash < 0) { this.flashT = 0; this.nextFlash = 9 + Math.random() * 14; }
      let flash = 0;
      if (this.flashT >= 0) { this.flashT += dt; const f = this.flashT; flash = f < 0.08 ? 1 : f < 0.16 ? 0.25 : f < 0.24 ? 0.8 : Math.max(0, 0.8 - (f - 0.24) * 4); if (f > 0.6) this.flashT = -1; }
      stormUniforms.uFlash.value = flash;
      env.sun.color.set(0xc4ccd6); env.sun.intensity = 1.1 + 1.2 * gap + flash * 5;
      this.hemi!.intensity = 0.75 + 0.35 * gap + flash * 3;
      scene.environmentIntensity = 0.55 + 0.25 * gap;
      if (!underwater) { env.fogAbove.color.copy(STORM_FOG).multiplyScalar(0.85 + 0.15 * gap + flash * 0.6); env.fogAbove.density = on(6) ? 0.0028 : 0.0012; }
      if (this.dome) this.dome.visible = !underwater;
    }
    if (this.fire) {
      const fl = 0.82 + 0.1 * Math.sin(t * 17.0) + 0.08 * Math.sin(t * 7.3 + 1.0) + 0.06 * Math.sin(t * 29.0);
      this.fire.intensity = 38 * fl;
      this.flames.forEach((s, i) => { const k = 0.85 + 0.2 * Math.sin(t * (9 + i * 3) + i); s.scale.set(0.55 * k + 0.1, 0.9 * k + 0.15 * Math.sin(t * 13 + i), 1); });
    }
    if (this.rain && this.splash) {
      const m = this.rain.material as THREE.ShaderMaterial; m.uniforms.uT.value = t; m.uniforms.uCam.value.copy(cam.position);
      this.rain.visible = this.splash.visible = !underwater;
      const P = this.splashPos!, Ph = this.splashPh!, R = this.splashRate!;
      for (let i = 0; i < Ph.length; i++) {
        Ph[i] += dt * R[i];
        if (Ph[i] >= 1 || P[i * 3 + 1] < -900) {
          Ph[i] -= Math.floor(Ph[i]);
          const a = Math.random() * Math.PI * 2, r = 1 + Math.sqrt(Math.random()) * 22;
          const x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r;
          P[i * 3] = x; P[i * 3 + 1] = Math.max(this.groundAt(x, z), 0.05) + 0.03; P[i * 3 + 2] = z;
        }
      }
      const g = this.splash.geometry; g.attributes.position.needsUpdate = true; g.attributes.aPh.needsUpdate = true;
      (this.splash.material as THREE.ShaderMaterial).uniforms.uPx.value = innerHeight * 0.09;
    }
  }
}
