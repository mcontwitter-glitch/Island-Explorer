import * as THREE from 'three';

// Gerstner wave set shared by the GPU ocean and CPU queries (boats, swimmers, buoyancy).
export interface Wave { dx: number; dz: number; k: number; c: number; a: number; q: number }
const RAW = [
  { ang: 0.35, L: 64, Q: 0.11 },
  { ang: -0.25, L: 35, Q: 0.12 },
  { ang: 0.9, L: 21, Q: 0.13 },
  { ang: 0.05, L: 12.5, Q: 0.12 },
  { ang: -0.8, L: 7.3, Q: 0.1 },
  { ang: 1.4, L: 4.6, Q: 0.08 },
];
export const WAVE_SCALE = 0.85;
export const WAVES: Wave[] = RAW.map(w => {
  const k = (2 * Math.PI) / w.L;
  return { dx: Math.cos(w.ang), dz: Math.sin(w.ang), k, c: Math.sqrt(9.81 / k), a: (w.Q / k) * WAVE_SCALE, q: w.Q };
});
export const WAVE_AMP_SUM = WAVES.reduce((s, w) => s + w.a, 0);

function disp(x: number, z: number, t: number, out: THREE.Vector3) {
  let dx = 0, dy = 0, dz = 0;
  const q = Math.min(1, Math.max(0, (Math.hypot(x, z) - 230) / 290));
  const calm = 1 - 0.65 * (1 - q * q * (3 - 2 * q));
  for (const w of WAVES) {
    const f = w.k * (w.dx * x + w.dz * z - w.c * t);
    const cf = Math.cos(f), sf = Math.sin(f);
    dx += w.dx * w.a * calm * cf; dz += w.dz * w.a * calm * cf; dy += w.a * calm * sf;
  }
  return out.set(dx, dy, dz);
}
const _d = new THREE.Vector3();
/** Water surface height at world x,z (inverts horizontal Gerstner displacement). */
export function waterHeight(x: number, z: number, t: number): number {
  let px = x, pz = z;
  for (let i = 0; i < 3; i++) { disp(px, pz, t, _d); px = x - _d.x; pz = z - _d.z; }
  return disp(px, pz, t, _d).y;
}
/** approximate surface normal (finite differences) */
export function waterNormal(x: number, z: number, t: number, out: THREE.Vector3) {
  const e = 0.6, h = waterHeight(x, z, t);
  const hx = waterHeight(x + e, z, t), hz = waterHeight(x, z + e, t);
  return out.set(-(hx - h) / e, 1, -(hz - h) / e).normalize();
}

const glslWaves = () => WAVES.map((w, i) => `W[${i}] = vec4(${w.dx.toFixed(5)}, ${w.dz.toFixed(5)}, ${w.k.toFixed(5)}, ${w.c.toFixed(5)}); A[${i}] = ${w.a.toFixed(5)};`).join('\n');

export const waterUniforms = {
  uTime: { value: 0 },
  uCamXZ: { value: new THREE.Vector2() },
  uSky: { value: null as THREE.Texture | null },
  uNormalMap: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
  uHeightTex: { value: null as THREE.Texture | null },
  uWorldHalf: { value: 3400 },
  uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.3).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
  uDeep: { value: new THREE.Color('#032440') },
  uShallow: { value: new THREE.Color('#2a9a96') },
  uScatter: { value: new THREE.Color('#2aa898') },
  uUnderColor: { value: new THREE.Color('#0a4250') },
  uDetail: { value: 1.0 },
  /** storm rebuild: layer 4 storm sea (GPU-only chop, crest foam), layer 6 rain rings */
  uStorm: { value: 0 },
  uRain: { value: 0 },
  uRefl: { value: null as THREE.Texture | null },
  uReflMat: { value: new THREE.Matrix4() },
  uHasRefl: { value: 0 },
};

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime; uniform vec2 uCamXZ; uniform float uStorm;
varying vec3 vW; varying vec3 vN; varying float vCrest; varying float vDist;
void main() {
  vec4 W[${WAVES.length}]; float A[${WAVES.length}];
  ${glslWaves()}
  vec3 p = vec3(position.x + uCamXZ.x, 0.0, position.z + uCamXZ.y);
  float dist = length(position.xz);
  float fade = 1.0 - smoothstep(700.0, 2600.0, dist);
  vec3 d = vec3(0.0); vec3 tx = vec3(1.0, 0.0, 0.0); vec3 tz = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < ${WAVES.length}; i++) {
    float homeCalm = 1.0 - smoothstep(230.0, 520.0, length(p.xz));
    float k = W[i].z, a = A[i] * fade * (1.0 - 0.65 * homeCalm);
    // short waves fade out sooner to avoid aliasing
    a *= 1.0 - smoothstep(60.0 / k, 260.0 / k, dist);
    float f = k * (dot(W[i].xy, p.xz) - W[i].w * uTime);
    float cf = cos(f), sf = sin(f);
    d += vec3(W[i].x * a * cf, a * sf, W[i].y * a * cf);
    float wa = k * a;
    tx += vec3(-W[i].x * W[i].x * wa * sf, W[i].x * wa * cf, -W[i].x * W[i].y * wa * sf);
    tz += vec3(-W[i].x * W[i].y * wa * sf, W[i].y * wa * cf, -W[i].y * W[i].y * wa * sf);
  }
  if (uStorm > 0.0) {
    // storm chop: short steep waves layered on top, visual only (boat physics keeps reading the Gerstner set above)
    float cf = (1.0 - smoothstep(40.0, 320.0, dist)) * uStorm;
    for (int j = 0; j < 3; j++) {
      float fj = float(j); float an = 1.3 + fj * 2.1;
      vec2 dir = vec2(cos(an), sin(an));
      float k2 = 0.55 + fj * 0.45; float a2 = 0.16 / (1.0 + fj * 0.7) * cf;
      float f2 = k2 * dot(dir, p.xz) - sqrt(9.8 * k2) * uTime + fj * 1.7;
      d.y += a2 * sin(f2);
      tx.y += dir.x * k2 * a2 * cos(f2); tz.y += dir.y * k2 * a2 * cos(f2);
    }
  }
  vec3 wp = p + d;
  vN = normalize(cross(tz, tx));
  vCrest = d.y / ${WAVE_AMP_SUM.toFixed(4)};
  vW = wp; vDist = dist;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime; uniform samplerCube uSky; uniform sampler2D uNormalMap; uniform sampler2D uNoise; uniform sampler2D uHeightTex;
uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uHasRefl;
uniform float uWorldHalf; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uScatter; uniform vec3 uUnderColor; uniform float uDetail; uniform float uStorm; uniform float uRain;
varying vec3 vW; varying vec3 vN; varying float vCrest; varying float vDist;
vec3 skyLookup(vec3 r) { r.y = max(r.y, 0.02); return textureCube(uSky, r).rgb; }
void main() {
  vec3 V = normalize(cameraPosition - vW);
  bool below = cameraPosition.y < vW.y - 0.05;
  // detail normals (two scrolling layers + a slow large one)
  float fade = 1.0 - smoothstep(80.0, 900.0, vDist);
  vec2 uv = vW.xz;
  vec3 n1 = texture2D(uNormalMap, uv * 0.045 + vec2(uTime * 0.012, uTime * 0.007)).xyz * 2.0 - 1.0;
  vec3 n2 = texture2D(uNormalMap, uv * 0.11 + vec2(-uTime * 0.016, uTime * 0.019)).xyz * 2.0 - 1.0;
  vec3 n3 = texture2D(uNormalMap, uv * 0.012 + vec2(uTime * 0.003, -uTime * 0.002)).xyz * 2.0 - 1.0;
  vec2 dn = (n1.xy * 0.5 + n2.xy * 0.3) * fade * uDetail + n3.xy * 0.45;
  float homeW = 1.0 - smoothstep(230.0, 520.0, length(vW.xz));
  vec3 N = normalize(vN * vec3(0.7, 1.0, 0.7) + vec3(dn.x, 0.0, dn.y) * (0.24 + 0.08 * fade));
  if (homeW > 0.0) {
    vec2 fineR = texture2D(uNormalMap, mat2(0.8, -0.6, 0.6, 0.8) * uv * 0.19 + vec2(uTime * 0.021, -uTime * 0.013)).xy * 2.0 - 1.0;
    vec2 calmN = dn * 0.34 + fineR * 0.055 * (0.25 + 0.75 * fade);
    vec3 homeN = normalize(vec3(vN.x * 0.65 + calmN.x, vN.y, vN.z * 0.65 + calmN.y));
    N = normalize(mix(N, homeN, homeW));
  }
  if (uStorm > 0.0) {
    // layered storm ripples: a fast short chop over a slower cross swell
    vec2 n4 = texture2D(uNormalMap, uv * 0.31 + vec2(uTime * 0.05, -uTime * 0.04)).xy * 2.0 - 1.0;
    vec2 n5 = texture2D(uNormalMap, mat2(0.6, 0.8, -0.8, 0.6) * uv * 0.07 - vec2(uTime * 0.03, uTime * 0.022)).xy * 2.0 - 1.0;
    N = normalize(N + vec3(n4.x * 0.2 * fade + n5.x * 0.22, 0.0, n4.y * 0.2 * fade + n5.y * 0.22) * uStorm);
  }
  if (uRain > 0.0) {
    // raindrop rings near the camera
    float rf = (1.0 - smoothstep(8.0, 40.0, vDist)) * uRain;
    for (int j = 0; j < 2; j++) {
      vec2 rp = uv * (1.7 + float(j) * 0.9) + float(j) * 7.31; vec2 ci = floor(rp); vec2 cfr = fract(rp) - 0.5;
      float hs = fract(sin(dot(ci, vec2(12.9898, 78.233))) * 43758.5453);
      float ph = fract(uTime * (1.1 + 0.4 * float(j)) + hs);
      vec2 dd = cfr - (vec2(fract(hs * 17.0), fract(hs * 31.0)) - 0.5) * 0.5; float rr = length(dd);
      float ring = sin((rr - ph * 0.42) * 70.0) * smoothstep(0.07, 0.0, abs(rr - ph * 0.42)) * (1.0 - ph);
      N = normalize(N + vec3(dd.x, 0.0, dd.y) / max(rr, 0.001) * ring * 0.4 * rf);
    }
  }
  // depth from baked terrain height
  vec2 huv = (vW.xz + uWorldHalf) / (2.0 * uWorldHalf);
  float ground = texture2D(uHeightTex, huv).r;
  float depth = max(vW.y - ground, 0.0);
  if (below) {
    // looking up at the surface: Snell's window + total internal reflection
    vec3 Nd = -N;
    float cosT = dot(V, -Nd);
    vec3 refr = refract(-V, Nd, 1.33);
    float tir = 1.0 - step(0.001, dot(refr, refr));
    vec3 skyC = skyLookup(normalize(refr + vec3(0.0, 0.2, 0.0))) * 1.1;
    float edge = smoothstep(0.62, 0.72, abs(V.y));
    vec3 col = mix(uUnderColor * 0.85, skyC * vec3(0.75, 0.95, 1.0), (1.0 - tir) * edge);
    col += uSunColor * pow(max(dot(refr, uSunDir), 0.0), 60.0) * 3.0 * (1.0 - tir);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    return;
  }
  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N);
  vec3 refl = skyLookup(R);
  if (uHasRefl > 0.5) {
    vec4 rp = uReflMat * vec4(vW.x, 0.0, vW.z, 1.0);
    vec2 ruv = rp.xy / rp.w + N.xz * 0.03 * (0.4 + 0.6 * fade);
    vec3 rc = texture2D(uRefl, clamp(ruv, 0.001, 0.999)).rgb;
    float inside = step(0.0, rp.w);
    refl = mix(refl, rc, inside);
  }
  // path length through water to the sea floor
  float path = depth / max(V.y, 0.06);
  float absorb = 1.0 - exp(-path * 0.2);
  float dk = 1.0 - exp(-depth * 0.075);
  vec3 body = mix(uShallow * 1.15, uDeep, smoothstep(0.0, 1.0, dk));
  body = mix(body, uDeep * 0.7, smoothstep(0.6, 1.0, dk));
  // cyan glow where light bounces off the shallow sea floor
  body += uScatter * exp(-depth * 0.45) * smoothstep(0.0, 0.6, depth) * 0.85;
  // sub-surface scattering through wave crests facing away from the sun
  float sss = pow(max(dot(V, -uSunDir + vec3(0.0, 0.35, 0.0)), 0.0), 3.0) * max(vCrest + 0.35, 0.0) * 0.7;
  body += uScatter * sss * (0.6 + 0.4 * fade);
  body *= 0.6 + 0.4 * max(uSunDir.y, 0.0);
  refl *= vec3(0.86, 0.97, 1.04);
  if (homeW > 0.0) {
    float hd = 1.0 - exp(-depth * 0.055);
    vec3 tropical = mix(vec3(0.025, 0.31, 0.25), vec3(0.008, 0.075, 0.115), smoothstep(0.0, 1.0, hd));
    tropical *= 0.78 + 0.22 * max(uSunDir.y, 0.0);
    tropical += vec3(0.015, 0.055, 0.045) * sss;
    body = mix(body, tropical, homeW * 0.85 * (1.0 - 0.65 * uStorm)); // storm: churned-up grey-green instead of the clear lagoon
    F = mix(F, 0.045 + 0.94 * pow(1.0 - NdV, 4.0), homeW);
  }
  vec3 col = mix(body, refl, F * 0.92);
  // sun glint (sharp sparkles near, broad sheen far)
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 1200.0) * 9.0 * fade + pow(max(dot(N, H), 0.0), 160.0) * 0.5;
  col += uSunColor * spec;
  // foam: soft shoreline band rolling in + bright edge line + wave crests
  float fnA = texture2D(uNoise, uv * 0.06 + vec2(uTime * 0.008, 0.0)).b;
  float fnB = texture2D(uNoise, uv * 0.27 - vec2(0.0, uTime * 0.018)).a;
  float fnD = texture2D(uNoise, uv * 0.9 + vec2(uTime * 0.02, -uTime * 0.012)).r;
  float foamTex = smoothstep(0.3, 0.8, fnA * 0.5 + fnB * 0.45 + fnD * 0.12); // soft, low-frequency foam (no grain)
  float edge = smoothstep(0.55, 0.0, depth) * (0.55 + 0.45 * foamTex);
  float roll = depth * 1.35 - uTime * 0.55 + fnA * 2.5;
  float wavesIn = smoothstep(0.55, 1.0, sin(roll * 3.14159)) * smoothstep(2.2, 0.3, depth);
  float lace = smoothstep(0.4, 0.85, foamTex + fnD * 0.1) * smoothstep(2.4, 0.4, depth) * 0.55;
  float band = wavesIn * (0.35 + 0.65 * foamTex) + lace * (0.6 + 0.4 * sin(roll * 3.14159 + 1.2));
  float fnC = texture2D(uNoise, uv * 0.35 + vec2(uTime * 0.02, uTime * 0.007)).g;
  float crest = smoothstep(0.8, 1.1, vCrest + fnB * 0.2) * smoothstep(0.45, 0.85, fnC) * 0.3 * (1.0 - smoothstep(30.0, 160.0, vDist)) * smoothstep(9.0, 2.5, depth); // foam stays at the shoreline
  float foam = clamp(edge + band * 0.95 + crest, 0.0, 1.0);
  foam = mix(foam, clamp((edge * 0.65 + band * 0.45) * (0.35 + 0.65 * foamTex), 0.0, 1.0), homeW);
  if (uStorm > 0.0) {
    // whitecaps: foam on every steep crest out at sea, streaked by the wind; shallows keep their own shore foam
    float streak = texture2D(uNoise, mat2(0.94, 0.34, -0.34, 0.94) * uv * vec2(0.03, 0.22) + vec2(uTime * 0.01, 0.0)).g;
    float wc = smoothstep(0.0, 0.45, vCrest + fnB * 0.3 - 0.1) * smoothstep(0.3, 0.9, foamTex * 0.6 + fnC * 0.5 + streak * 0.25);
    wc *= (1.0 - smoothstep(60.0, 500.0, vDist)) * 0.8 * smoothstep(1.5, 4.0, depth);
    foam = max(foam, wc * 0.8 * uStorm);
  }
  vec3 foamCol = vec3(0.95, 0.98, 1.0) * (0.65 + 0.45 * max(uSunDir.y, 0.0)) * (1.0 - 0.35 * uStorm);
  col = mix(col, foamCol, foam * 0.9);
  // transparent at the waterline, opaque deep water
  // shallow turquoise: even thin water tints the sand below it
  float shallowTint = 0.66 * smoothstep(0.0, 0.4, depth);
  float alpha = clamp(max(max(absorb * 0.92 + 0.08, shallowTint), F * 0.85) + foam * 0.8, 0.0, 1.0);
  alpha = mix(alpha, max(alpha, 0.97), smoothstep(6.0, 18.0, depth));
  if (homeW > 0.0) {
    float clearA = 0.16 + 0.84 * (1.0 - exp(-path * 0.12));
    clearA = max(clearA, F * 0.97);
    clearA = clamp(clearA + foam * 0.8, 0.0, 1.0);
    clearA = mix(clearA, max(clearA, 0.97), smoothstep(10.0, 24.0, depth));
    alpha = mix(alpha, clearA, homeW * (1.0 - 0.5 * uStorm)); // storm water is murkier
  }
  alpha *= smoothstep(0.0, 0.18, depth + 0.03);
  if (any(isnan(col)) || any(isinf(col))) col = uDeep;
  gl_FragColor = vec4(min(col, vec3(48.0)), clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createOcean(tierN = 1): THREE.Mesh {
  const rings = [190, 300, 360][tierN], segs = [256, 512, 768][tierN];
  const r0 = [0.45, 0.22, 0.16][tierN], gr = [1.046, 1.029, 1.0245][tierN];
  const pos: number[] = [];
  const radii: number[] = [0];
  for (let i = 1; i <= rings; i++) radii.push(r0 * (Math.pow(gr, i) - 1) / (gr - 1));
  pos.push(0, 0, 0);
  for (let i = 1; i <= rings; i++) for (let s = 0; s < segs; s++) {
    const a = (s / segs) * Math.PI * 2 + (i % 2) * (Math.PI / segs);
    pos.push(Math.cos(a) * radii[i], 0, Math.sin(a) * radii[i]);
  }
  const idx: number[] = [];
  for (let s = 0; s < segs; s++) idx.push(0, 1 + ((s + 1) % segs), 1 + s);
  for (let i = 1; i < rings; i++) {
    const b0 = 1 + (i - 1) * segs, b1 = 1 + i * segs;
    for (let s = 0; s < segs; s++) {
      const a = b0 + s, b = b0 + ((s + 1) % segs), c = b1 + s, d = b1 + ((s + 1) % segs);
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
  });
  Object.assign(m.uniforms, waterUniforms);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ocean';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
