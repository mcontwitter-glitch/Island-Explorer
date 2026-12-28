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
  for (const w of WAVES) {
    const f = w.k * (w.dx * x + w.dz * z - w.c * t);
    const cf = Math.cos(f), sf = Math.sin(f);
    dx += w.dx * w.a * cf; dz += w.dz * w.a * cf; dy += w.a * sf;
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
  uDeep: { value: new THREE.Color('#06364a') },
  uShallow: { value: new THREE.Color('#1fa3a8') },
  uScatter: { value: new THREE.Color('#2fd0b8') },
  uUnderColor: { value: new THREE.Color('#0b4f5f') },
  uDetail: { value: 1.0 },
};

const VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
uniform float uTime; uniform vec2 uCamXZ;
varying vec3 vW; varying vec3 vN; varying float vCrest; varying float vDist;
void main() {
  vec4 W[${WAVES.length}]; float A[${WAVES.length}];
  ${glslWaves()}
  vec3 p = vec3(position.x + uCamXZ.x, 0.0, position.z + uCamXZ.y);
  float dist = length(position.xz);
  float fade = 1.0 - smoothstep(700.0, 2600.0, dist);
  vec3 d = vec3(0.0); vec3 tx = vec3(1.0, 0.0, 0.0); vec3 tz = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < ${WAVES.length}; i++) {
    float k = W[i].z, a = A[i] * fade;
    // short waves fade out sooner to avoid aliasing
    a *= 1.0 - smoothstep(60.0 / k, 260.0 / k, dist);
    float f = k * (dot(W[i].xy, p.xz) - W[i].w * uTime);
    float cf = cos(f), sf = sin(f);
    d += vec3(W[i].x * a * cf, a * sf, W[i].y * a * cf);
    float wa = k * a;
    tx += vec3(-W[i].x * W[i].x * wa * sf, W[i].x * wa * cf, -W[i].x * W[i].y * wa * sf);
    tz += vec3(-W[i].x * W[i].y * wa * sf, W[i].y * wa * cf, -W[i].y * W[i].y * wa * sf);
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
uniform float uWorldHalf; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uScatter; uniform vec3 uUnderColor; uniform float uDetail;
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
  vec2 dn = (n1.xy * 0.55 + n2.xy * 0.35) * fade * uDetail + n3.xy * 0.35;
  vec3 N = normalize(vN + vec3(dn.x, 0.0, dn.y) * 0.55);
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
  // path length through water to the sea floor
  float path = depth / max(V.y, 0.06);
  float absorb = 1.0 - exp(-path * 0.16);
  vec3 body = mix(uShallow, uDeep, smoothstep(0.0, 1.0, 1.0 - exp(-depth * 0.09)));
  // sub-surface scattering through wave crests facing away from the sun
  float sss = pow(max(dot(V, -uSunDir + vec3(0.0, 0.35, 0.0)), 0.0), 3.0) * max(vCrest + 0.35, 0.0) * 0.6;
  body += uScatter * sss * (0.6 + 0.4 * fade);
  body *= 0.55 + 0.45 * max(uSunDir.y, 0.0);
  vec3 col = mix(body, refl, F);
  // sun glint
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), 900.0) * 18.0 + pow(max(dot(N, H), 0.0), 120.0) * 0.6;
  col += uSunColor * spec;
  // foam: shoreline bands + crests
  float fnA = texture2D(uNoise, uv * 0.09 + vec2(uTime * 0.01, 0.0)).b;
  float fnB = texture2D(uNoise, uv * 0.37 - vec2(0.0, uTime * 0.02)).a;
  float foamTex = smoothstep(0.42, 0.62, fnA * 0.6 + fnB * 0.6);
  float shore = smoothstep(0.45, 0.0, depth);
  float bands = smoothstep(0.75, 1.0, sin(depth * 6.0 - uTime * 1.6 + fnA * 6.0)) * smoothstep(1.6, 0.2, depth) * 0.7;
  float fnC = texture2D(uNoise, uv * 0.8 + vec2(uTime * 0.03, uTime * 0.01)).g;
  float crest = smoothstep(0.78, 1.05, vCrest + fnB * 0.2) * smoothstep(0.45, 0.75, fnC) * 0.6 * (1.0 - smoothstep(30.0, 260.0, vDist));
  float foam = clamp(shore * (0.55 + 0.45 * foamTex) + bands * foamTex * 0.8 + crest, 0.0, 1.0);
  vec3 foamCol = vec3(0.92, 0.96, 0.98) * (0.55 + 0.45 * max(uSunDir.y, 0.0));
  col = mix(col, foamCol, foam);
  float alpha = clamp(max(absorb, F * 0.9) + foam, 0.0, 1.0);
  // soft fade-in right at the waterline so the edge is not hard
  alpha *= smoothstep(0.0, 0.12, depth + 0.02);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createOcean(): THREE.Mesh {
  const rings = 170, segs = 256;
  const pos: number[] = [];
  const radii: number[] = [0];
  for (let i = 1; i <= rings; i++) radii.push(0.45 * (Math.pow(1.046, i) - 1) / 0.046);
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
