// Procedural close-up ground surfaces, generated on the GPU at startup (no image files).
// Each surface is a tileable 2 m patch: pass A writes albedo + height, pass B derives the height gradient,
// roughness and a cavity term. Results live in two texture arrays (one layer per surface) with mipmaps.
import * as THREE from 'three';

export const SURFACES = [
  'Dry rippled sand', 'Wet sand', 'Grassy soil', 'Mud', 'Mossy ground', 'Gravel',
  'Snow', 'Desert sand', 'Cracked clay', 'Volcanic rock & ash', 'Slime ground', 'Crystal gravel',
] as const;
export const S = { sand: 0, wet: 1, soil: 2, mud: 3, moss: 4, gravel: 5, snow: 6, desert: 7, clay: 8, volcanic: 9, slime: 10, crystal: 11 };
/** relief amplitude in metres */
export const AMP = [0.022, 0.014, 0.03, 0.026, 0.035, 0.04, 0.03, 0.02, 0.022, 0.045, 0.026, 0.045];
/** how deep a footprint sinks in (1 = full print depth) */
export const SOFT = [1.0, 1.0, 0.3, 1.0, 0.45, 0.2, 1.25, 1.0, 0.12, 0.45, 0.85, 0.18];
/** standing-water tendency: prints and troughs fill with water */
export const WETS = [0.0, 1.0, 0.0, 0.7, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.0];

const NOISE = String.raw`
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n + 17.13)); }
float vn(vec2 p, float F) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  float a = h21(mod(i, F)), b = h21(mod(i + vec2(1, 0), F)), c = h21(mod(i + vec2(0, 1), F)), d = h21(mod(i + vec2(1, 1), F));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y); }
float fbm(vec2 uv, float F, int oct) { float s = 0.0, a = 0.5, n = 0.0;
  for (int k = 0; k < 8; k++) { if (k >= oct) break; s += a * vn(uv * F, F); n += a; a *= 0.5; F *= 2.0; } return s / n; }
// periodic voronoi: x=F1 y=F2 z=cell hash, rel = offset to nearest feature point
vec3 vor(vec2 uv, float F, out vec2 rel) { vec2 p = uv * F, i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0, id = 0.0; rel = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), cell = mod(i + g, F);
    vec2 r = g + 0.1 + 0.8 * h22(cell) - f; float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(cell + 3.7); rel = r; } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2), id); }
float ripple(float ph, float skew) { float x = fract(ph); float h = x < skew ? x / skew : (1.0 - x) / (1.0 - skew); return h * h * (3.0 - 2.0 * h); }
`;

const GEN_A = NOISE + String.raw`
uniform float uS; varying vec2 vUv;
void main() {
  vec2 uv = vUv; vec3 col = vec3(0.5); float h = 0.5; vec2 rel;
  float grain = h21(floor(uv * 512.0)), grain2 = h21(floor(uv * 512.0) + 9.1);
  int s = int(uS + 0.5);
  if (s == 0 || s == 1 || s == 7) { // wind / wave ripples (tileable: integer wave vector, periodic warp)
    float w = fbm(uv, 4.0, 4), w2 = fbm(uv + 0.37, 2.0, 3);
    float ph = s == 7 ? dot(uv, vec2(11.0, 4.0)) + w * 2.2 + w2 : dot(uv, vec2(7.0, 2.0)) + w * 1.8 + w2 * 1.2;
    float rip = ripple(ph, s == 7 ? 0.72 : 0.66);
    float br = ripple(dot(uv, vec2(-3.0, 9.0)) + w2 * 2.0, 0.6) * smoothstep(0.45, 0.7, fbm(uv, 3.0, 3));
    float fine = fbm(uv, 64.0, 3);
    if (s == 1) { h = rip * 0.32 + br * 0.08 + fbm(uv, 6.0, 4) * 0.42 + fine * 0.12 + grain * 0.04; }
    else { h = rip * 0.55 + br * 0.12 + fbm(uv, 8.0, 4) * 0.18 + fine * 0.1 + grain * 0.06; }
    vec3 base = s == 7 ? vec3(0.78, 0.50, 0.28) : vec3(0.74, 0.62, 0.45);
    if (s == 1) base = vec3(0.40, 0.32, 0.23);
    col = base * (0.78 + 0.32 * h + 0.08 * (fine - 0.5));
    col = mix(col, col * vec3(0.92, 0.95, 1.0), (1.0 - rip) * 0.25); // finer, darker grains collect in troughs
    if (grain > 0.92) col = mix(col, vec3(0.22, 0.19, 0.16), 0.55); // dark mineral grains
    if (grain2 > 0.975) col = mix(col, vec3(0.96, 0.93, 0.86), 0.7); // shell / quartz bits
  } else if (s == 2) { // grassy soil: crumbly dirt, small stones, short grass tufts
    float soil = fbm(uv, 6.0, 5);
    vec3 v = vor(uv, 34.0, rel); float tuft = smoothstep(0.42, 0.0, v.x) * step(0.45, fbm(uv, 5.0, 3) + v.z * 0.25);
    vec3 st = vor(uv, 18.0, rel); float stone = smoothstep(0.28, 0.1, st.x) * step(0.82, st.z);
    float crumb = fbm(uv, 48.0, 3);
    h = soil * 0.45 + crumb * 0.2 + tuft * 0.45 + stone * 0.35;
    col = vec3(0.21, 0.15, 0.10) * (0.7 + 0.6 * crumb);
    vec3 grass = mix(vec3(0.17, 0.27, 0.07), vec3(0.42, 0.40, 0.17), step(0.7, v.z)) * (0.6 + 0.6 * smoothstep(0.42, 0.0, v.x));
    col = mix(col, grass, tuft);
    col = mix(col, vec3(0.42, 0.39, 0.34) * (0.7 + 0.5 * st.z), stone);
  } else if (s == 3) { // mud: soft lumps, shallow puddles, sheen
    float m = fbm(uv, 3.0, 5), f = fbm(uv, 24.0, 3);
    h = m * 0.78 + f * 0.16 + grain * 0.03;
    float pud = smoothstep(0.42, 0.36, h); h = max(h, 0.385);
    col = vec3(0.19, 0.13, 0.085) * (0.75 + 0.5 * f) * (1.0 - 0.35 * pud);
  } else if (s == 4) { // moss cushions
    vec3 v = vor(uv, 10.0, rel); vec3 v2 = vor(uv + 0.5, 23.0, rel);
    float dome = clamp(1.0 - v.x * 1.25, 0.0, 1.0); float dome2 = clamp(1.0 - v2.x * 1.3, 0.0, 1.0);
    float fuzz = fbm(uv, 96.0, 2);
    h = sqrt(dome) * 0.55 + sqrt(dome2) * 0.25 + fuzz * 0.2;
    col = mix(vec3(0.05, 0.09, 0.025), vec3(0.20, 0.33, 0.07), smoothstep(0.15, 0.7, h));
    col = mix(col, vec3(0.45, 0.50, 0.15), smoothstep(0.6, 0.85, fuzz) * smoothstep(0.5, 0.9, h)); // sunlit tips
    col *= 0.85 + 0.3 * v.z;
  } else if (s == 5) { // gravel: rounded pebbles with dark gaps
    vec3 v = vor(uv, 16.0, rel); vec3 v2 = vor(uv + 0.31, 37.0, rel);
    float peb = smoothstep(0.0, 0.42, v.y - v.x), peb2 = smoothstep(0.0, 0.4, v2.y - v2.x);
    h = max(pow(peb, 0.55) * (0.6 + 0.4 * v.z), pow(peb2, 0.6) * 0.55) + fbm(uv, 80.0, 2) * 0.06;
    vec3 a = mix(vec3(0.42, 0.40, 0.37), vec3(0.55, 0.47, 0.38), step(0.5, v.z));
    a = mix(a, vec3(0.25, 0.24, 0.24), step(0.8, v.z)); a = mix(a, vec3(0.68, 0.66, 0.62), step(0.93, v.z));
    col = a * (0.75 + 0.4 * fbm(uv, 40.0, 3)) * (0.35 + 0.65 * smoothstep(0.0, 0.35, h));
  } else if (s == 6) { // snow: soft drifts, sastrugi, crisp crust grains
    float d = fbm(uv, 3.0, 5); float sas = ripple(dot(uv, vec2(3.0, 5.0)) + d * 2.5, 0.8) * 0.15;
    h = d * 0.72 + sas + fbm(uv, 40.0, 3) * 0.1 + grain * 0.03;
    col = mix(vec3(0.70, 0.78, 0.90), vec3(0.93, 0.95, 0.98), smoothstep(0.25, 0.75, h));
  } else if (s == 8) { // cracked clay: curled plates
    vec3 v = vor(uv, 7.0, rel); float e = v.y - v.x;
    float crack = smoothstep(0.015, 0.07, e);
    float curl = 1.0 - smoothstep(0.07, 0.3, e);
    vec3 v2 = vor(uv + 0.17, 19.0, rel); float fine = smoothstep(0.0, 0.05, v2.y - v2.x);
    h = crack * (0.55 + 0.25 * curl + 0.1 * fine + 0.1 * v.z) + fbm(uv, 32.0, 3) * 0.08;
    col = vec3(0.66, 0.47, 0.31) * (0.8 + 0.3 * fbm(uv, 12.0, 3)) * (0.9 + 0.15 * v.z);
    col = mix(vec3(0.14, 0.09, 0.06), col, crack) * (0.92 + 0.12 * fine);
  } else if (s == 9) { // volcanic: ridged porous basalt with drifts of ash
    float n = fbm(uv, 5.0, 6); float rid = 1.0 - abs(2.0 * n - 1.0);
    vec3 p = vor(uv, 40.0, rel); float pore = smoothstep(0.22, 0.05, p.x) * step(0.55, p.z);
    float ash = smoothstep(0.5, 0.62, fbm(uv + 0.6, 2.0, 4));
    float rock = rid * 0.7 + fbm(uv, 30.0, 3) * 0.25 - pore * 0.3;
    h = mix(rock, 0.42 + fbm(uv, 50.0, 2) * 0.06, ash);
    vec3 rc = vec3(0.065, 0.058, 0.054) * (0.7 + 0.8 * rid) * (1.0 - 0.6 * pore);
    rc = mix(rc, vec3(0.20, 0.07, 0.04), smoothstep(0.75, 0.9, fbm(uv + 0.2, 6.0, 3)) * 0.6); // oxidised streaks
    col = mix(rc, vec3(0.24, 0.235, 0.23) * (0.85 + 0.3 * grain), ash);
  } else if (s == 10) { // slime ground: glossy goo, bubbles and stringy ridges
    float m = fbm(uv, 4.0, 4);
    vec3 b = vor(uv, 22.0, rel); float bub = sqrt(clamp(1.0 - b.x / (0.18 + 0.2 * b.z), 0.0, 1.0)) * step(0.55, b.z);
    float str = ripple(dot(uv, vec2(2.0, 5.0)) + m * 3.0, 0.5) * 0.15;
    h = m * 0.6 + bub * 0.35 + str;
    col = mix(vec3(0.03, 0.14, 0.01), vec3(0.22, 0.62, 0.05), smoothstep(0.25, 0.8, h));
    col = mix(col, vec3(0.55, 0.9, 0.2), bub * 0.35);
  } else { // crystal gravel: faceted shards on dark sand
    vec3 v = vor(uv, 13.0, rel);
    float a = v.z * 6.283; mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a)); vec2 q = R * rel;
    float facet = 1.0 - max(abs(q.x) * 1.15 + abs(q.y) * 0.45, abs(q.y) * 1.25) * 2.2;
    float shard = clamp(facet, 0.0, 1.0) * step(0.25, v.z);
    vec3 v2 = vor(uv + 0.4, 31.0, rel); float small = smoothstep(0.0, 0.3, v2.y - v2.x) * 0.35;
    h = max(shard * (0.6 + 0.4 * v.z), small) + fbm(uv, 64.0, 2) * 0.05;
    vec3 cc = mix(vec3(0.62, 0.45, 0.95), vec3(0.45, 0.85, 0.95), step(0.6, v.z)); cc = mix(cc, vec3(0.92, 0.9, 1.0), step(0.85, v.z));
    vec3 sand = vec3(0.20, 0.18, 0.22) * (0.8 + 0.4 * grain);
    col = mix(sand, cc * (0.55 + 0.55 * facet), step(0.02, shard));
  }
  gl_FragColor = vec4(col, clamp(h, 0.0, 1.0));
}
`;

// pass B: gradient (dh/du, dh/dv in tile units, /64), roughness, cavity
const GEN_B = String.raw`
precision highp sampler2DArray;
uniform sampler2DArray uA; uniform float uS; uniform float uN; varying vec2 vUv;
float H(vec2 o) { return texture(uA, vec3(vUv + o / uN, uS)).a; }
void main() {
  float c = H(vec2(0.0));
  float gx = (H(vec2(1.0, 0.0)) - H(vec2(-1.0, 0.0))) * uN * 0.5;
  float gy = (H(vec2(0.0, 1.0)) - H(vec2(0.0, -1.0))) * uN * 0.5;
  float avg = 0.0; for (int k = 0; k < 8; k++) { float a = float(k) * 0.785; avg += H(vec2(cos(a), sin(a)) * 4.0); } avg /= 8.0;
  float cav = clamp(0.5 + (c - avg) * 3.0, 0.0, 1.0);
  int s = int(uS + 0.5); float r = 0.9;
  if (s == 1) r = mix(0.12, 0.42, smoothstep(0.25, 0.45, c));
  else if (s == 2) r = 0.88; else if (s == 3) r = c < 0.39 ? 0.06 : 0.42; else if (s == 4) r = 0.95; else if (s == 5) r = 0.7;
  else if (s == 6) r = 0.62; else if (s == 8) r = 0.86; else if (s == 9) r = 0.82; else if (s == 10) r = 0.1; else if (s == 11) r = c > 0.3 ? 0.12 : 0.8;
  gl_FragColor = vec4(clamp(0.5 + gx / 128.0, 0.0, 1.0), clamp(0.5 + gy / 128.0, 0.0, 1.0), r, cav);
}
`;

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export interface SurfaceTextures { A: THREE.Texture; B: THREE.Texture; size: number; dispose(): void }

/** Bake all surfaces into two mip-mapped texture arrays. ~20 small draws; done once at load. */
export function bakeSurfaces(renderer: THREE.WebGLRenderer, size = 512): SurfaceTextures {
  const n = SURFACES.length;
  const mk = () => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, n, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false });
    const t = rt.texture; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.colorSpace = THREE.NoColorSpace;
    return rt;
  };
  const rtA = mk(), rtB = mk();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const scene = new THREE.Scene(); scene.add(quad); quad.frustumCulled = false;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const matA = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: GEN_A, uniforms: { uS: { value: 0 } }, depthTest: false, depthWrite: false });
  const matB = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: GEN_B, uniforms: { uS: { value: 0 }, uA: { value: rtA.texture }, uN: { value: size } }, depthTest: false, depthWrite: false });
  const prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear, tm = renderer.toneMapping;
  renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
  quad.material = matA;
  for (let i = 0; i < n; i++) { matA.uniforms.uS.value = i; renderer.setRenderTarget(rtA, i); renderer.render(scene, cam); }
  quad.material = matB;
  for (let i = 0; i < n; i++) { matB.uniforms.uS.value = i; renderer.setRenderTarget(rtB, i); renderer.render(scene, cam); }
  renderer.setRenderTarget(prev); renderer.autoClear = prevAuto; renderer.toneMapping = tm;
  matA.dispose(); matB.dispose(); quad.geometry.dispose();
  return { A: rtA.texture, B: rtB.texture, size, dispose() { rtA.dispose(); rtB.dispose(); } };
}
