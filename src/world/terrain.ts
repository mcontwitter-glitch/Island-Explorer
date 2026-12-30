import * as THREE from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { IslandDef, WORLD_HALF, Biome } from './islandgen';
import { WorkerPool } from './workers';
import { Physics } from '../core/physics';
import { CAUSTIC_GLSL } from '../core/textures';
import { featureParams } from './featureparams';
import { GFX } from '../core/quality';
import { A, TL } from './assets';

const BIOME_ID: Record<Biome, number> = { Mountain: 0, Frozen: 1, Desert: 2, Slime: 3, Lava: 4, Diamond: 5 };

export const terrainUniforms = {
  uTime: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
};

// Photoreal terrain: height-blended PBR splatting from CC0 Poly Haven scans (texture arrays), triplanar cliffs,
// anti-tiling, wet-sand band at the waterline, biome specials (snow, slime pools, lava seams, crystal veins).
// layer slots per biome: rock, grass, sand, special  (indices into assets.TLAYERS)
const BIOME_LAYERS: Record<Biome, [number, number, number, number]> = {
  Mountain: [TL.rock, TL.grass, TL.sand, TL.snow],
  Frozen: [TL.rock, TL.snow, TL.sand, TL.snow],
  Desert: [TL.sandstone, TL.sand, TL.sand, TL.sand],
  Slime: [TL.rock, TL.grass, TL.sand, TL.moss],
  Lava: [TL.volcanic, TL.volcanic, TL.volcanic, TL.volcanic],
  Diamond: [TL.rock, TL.snow, TL.sand, TL.snow], // lavender-white crystalline ground (MultiSea #83)
};
// linear tints applied per slot (photo textures are neutral; biomes keep their identity subtly)
const BIOME_TINT: Record<Biome, [string, string, string, string]> = {
  Mountain: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'],
  Frozen: ['#b4c8e0', '#eef8ff', '#d4e4ea', '#eef8ff'],
  Desert: ['#e8a878', '#ffd89a', '#ffe8b8', '#ffe0a8'],
  Slime: ['#e0e4d8', '#f4fff0', '#ffffff', '#8fae66'],
  Lava: ['#ffffff', '#a8a2a0', '#5a5654', '#ffffff'],
  Diamond: ['#d8ccf4', '#e4d8ff', '#f4eeff', '#eadcff'],
};
const ROUGH = [0.92, 0.32, 0.88, 0.82, 0.9, 0.55, 0.72, 0.9, 0.95];

export function makeTerrainMaterial(biome: Biome, detail = true, home = false, def?: IslandDef): THREE.MeshStandardMaterial {
  const fp = def && (biome === 'Lava' || biome === 'Mountain' || biome === 'Frozen') ? featureParams(def) : null;
  const lavA = [0, 0, 0, 0, 0, 0]; fp?.angles.forEach((a, i) => { if (i < 6) lavA[i] = a; });
  const lav = new THREE.Vector4(fp?.px ?? 0, fp?.pz ?? 0, fp?.rimR ?? 0, fp ? Math.min(6, fp.angles.length) : 0);
  const snowH = fp ? fp.snowH : 1e4;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  if (home) m.defines = { HOME_ISLAND: 1 };
  const biomeId = BIOME_ID[biome];
  const L = BIOME_LAYERS[biome], T = BIOME_TINT[biome].map(c => new THREE.Color(c));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = terrainUniforms.uTime;
    sh.uniforms.uNoise = terrainUniforms.uNoise;
    sh.uniforms.uBiome = { value: biomeId };
    sh.uniforms.uCol = { value: A.terrainCol };
    sh.uniforms.uNrm = { value: A.terrainNrm };
    sh.uniforms.uLay = { value: new THREE.Vector4(...L) };
    sh.uniforms.uTint = { value: T };
    sh.uniforms.uRough = { value: ROUGH };
    sh.uniforms.uLav = { value: lav };
    sh.uniforms.uLavA = { value: lavA };
    sh.uniforms.uSnowH = { value: snowH };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nattribute vec2 aSh;\nvarying vec4 vMat;\nvarying vec2 vSh;\nvarying vec3 vWPos;\nvarying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;\nvSh = aSh;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
precision highp sampler2DArray;
uniform sampler2D uNoise; uniform float uTime; uniform float uBiome;
uniform sampler2DArray uCol; uniform sampler2DArray uNrm; uniform vec4 uLay; uniform vec3 uTint[4]; uniform float uRough[9];
varying vec4 vMat; varying vec2 vSh; varying vec3 vWPos; varying vec3 vWN;
uniform vec4 uLav; uniform float uLavA[6]; uniform float uSnowH;
${CAUSTIC_GLSL}
struct Smp { vec3 c; vec3 n; float h; };
// planar (top-down) sample with two rotated scales blended by a macro noise to kill tiling; returns world-space normal
Smp topS(float l, vec2 p, float sc, float anti) {
  vec2 uv1 = p * sc; vec2 uv2 = mat2(0.8, -0.6, 0.6, 0.8) * p * sc * 0.37 + 0.31;
  vec4 c1 = texture(uCol, vec3(uv1, l)), n1 = texture(uNrm, vec3(uv1, l));
  vec4 c2 = texture(uCol, vec3(uv2, l)), n2 = texture(uNrm, vec3(uv2, l));
  vec2 t1 = n1.xy * 2.0 - 1.0, t2 = n2.xy * 2.0 - 1.0;
  t2 = mat2(0.8, 0.6, -0.6, 0.8) * t2;
  Smp s; s.c = mix(c1.rgb, c2.rgb, anti); vec2 t = mix(t1, t2, anti); s.h = mix(n1.b, n2.b, anti);
  s.n = vec3(t.x, sqrt(max(1.0 - dot(t, t), 0.0)), -t.y);
  return s;
}
// triplanar sample for cliffs
Smp triS(float l, vec3 p, vec3 N, float sc) {
  vec3 w = pow(abs(N), vec3(6.0)); w /= (w.x + w.y + w.z);
  vec2 ux = vec2(p.z, -p.y) * sc, uy = p.xz * sc, uz = vec2(p.x, -p.y) * sc;
  vec4 cx = texture(uCol, vec3(ux, l)), cy = texture(uCol, vec3(uy, l)), cz = texture(uCol, vec3(uz, l));
  vec4 nx = texture(uNrm, vec3(ux, l)), ny = texture(uNrm, vec3(uy, l)), nz = texture(uNrm, vec3(uz, l));
  vec2 tx = nx.xy * 2.0 - 1.0, ty = ny.xy * 2.0 - 1.0, tz = nz.xy * 2.0 - 1.0;
  // whiteout blend into world space
  vec3 wx = vec3(0.0, tx.y, tx.x * sign(N.x));
  vec3 wy = vec3(ty.x, 0.0, -ty.y);
  vec3 wz = vec3(-tz.x * sign(N.z), tz.y, 0.0);
  Smp s; s.c = cx.rgb * w.x + cy.rgb * w.y + cz.rgb * w.z;
  s.n = normalize(N + wx * w.x + wy * w.y + wz * w.z);
  s.h = nx.b * w.x + ny.b * w.y + nz.b * w.z;
  return s;
}

vec2 artHash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
// Distance to the nearest irregular cell boundary.
float artCrack(vec2 p) {
  vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec2 r = g + artHash(i + g) - f; float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return sqrt(b) - sqrt(a);
}
vec3 artBump(vec3 p, vec3 N, float h) {
  vec3 dx = dFdx(p), dy = dFdy(p);
  vec3 r1 = cross(dy, N), r2 = cross(N, dx);
  float det = dot(dx, r1);
  vec3 b = abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return length(b) > 1e-12 ? normalize(b) : N;
}

`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 wp = vWPos;
vec3 gN = normalize(vWN);
float viewDist = length(vViewPosition);
vec4 nA = texture2D(uNoise, wp.xz * 0.011);
vec4 nB = texture2D(uNoise, wp.xz * 0.06);
float anti = smoothstep(0.3, 0.7, nA.g * 0.7 + nB.r * 0.3);
float rockW = vMat.x, grassW = vMat.y, sandW = vMat.z, spW = vMat.w;
// layers
Smp R = triS(uLay.x, wp, gN, 0.16);
{ // second, coarser rock projection + sedimentary strata so big cliffs don't read as smooth grey sheets
  Smp R2 = triS(uLay.x, wp * 0.31 + 11.0, gN, 0.16);
  R.c = mix(R.c, R2.c, 0.45); R.n = normalize(R.n + (R2.n - gN) * 0.8); R.h = max(R.h, R2.h * 0.9);
  float strata = sin(wp.y * 2.3 + nA.g * 6.0 + nB.r * 1.5) * 0.5 + 0.5;
  float streak = texture2D(uNoise, vec2(wp.x + wp.z, wp.y * 4.0) * 0.035).r;
  R.c *= (0.94 + 0.08 * strata) * (0.85 + 0.3 * streak) * (0.5 + 0.7 * R.h);
  R.c = mix(R.c, vec3(dot(R.c, vec3(0.3, 0.59, 0.11))) * vec3(0.92, 0.94, 0.98), 0.45); // grey granite / basalt, not brown
  R.n = normalize(gN + (R.n - gN) * 2.3);
  R.c *= 1.12;
  R.c = mix(R.c, R.c * vec3(0.72, 0.7, 0.62), smoothstep(0.55, 0.8, nB.g) * 0.6); // weathering / lichen stains
}
#ifdef HOME_ISLAND
if (rockW > 0.001 && wp.y > -1.0) {
  // Elongated vertical erosion and irregular ledges, continuous across the whole cliff.
  vec4 a1 = texture2D(uNoise, vec2(wp.x * 0.021 + wp.z * 0.009, wp.y * 0.0035));
  vec4 a2 = texture2D(uNoise, vec2(wp.z * 0.025 - wp.x * 0.008 + 0.37, wp.y * 0.0042 + 0.19));
  float wx = abs(gN.x) / (abs(gN.x) + abs(gN.z) + 0.001);
  float streak1 = mix(a1.g, a2.g, wx);
  vec4 f1 = texture2D(uNoise, vec2(wp.x + wp.z * 0.7, wp.y * 0.55) * 0.045 + 0.23);
  vec4 f2 = texture2D(uNoise, vec2(wp.z - wp.x * 0.6, wp.y * 0.7) * 0.12 + 0.61);
  float layer = wp.y * 0.105 + (a1.r - 0.5) * 2.8 + (a2.r - 0.5) * 2.0;
  float bed = abs(fract(layer) - 0.5);
  float seam = 1.0 - smoothstep(0.015, 0.10, bed);
  float crack = 1.0 - smoothstep(0.0, 0.045, abs(f1.g - 0.5));
  float relief = (streak1 * 1.25 + f1.r * 0.6 - seam * 0.12) / (1.0 + viewDist * 0.004);
  // Surface-gradient bump mapping without needing UVs or tangents.
  vec3 dpdx = dFdx(wp), dpdy = dFdy(wp);
  vec3 r1 = cross(dpdy, gN), r2 = cross(gN, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2);
  vec3 bump = abs(det) * gN - grad;
  vec3 baseN = length(bump) > 1e-12 ? normalize(bump) : gN;
  Smp fine = triS(uLay.x, wp, gN, 0.11);
  Smp broad = triS(uLay.x, wp + vec3(13.0, 7.0, 3.0), gN, 0.035);
  float lum = dot(mix(fine.c, broad.c, 0.45), vec3(0.3, 0.59, 0.11));
  vec3 stone = mix(vec3(0.115, 0.105, 0.088), vec3(0.30, 0.265, 0.215), smoothstep(0.22, 0.78, streak1 * 0.65 + f1.r * 0.35));
  stone *= clamp(0.55 + lum * 2.4, 0.55, 1.65);
  stone *= 1.0 - 0.10 * crack - 0.12 * seam;
  stone *= mix(0.72, 1.0, smoothstep(0.0, 2.5, wp.y));
  R.c = stone;
  R.n = normalize(baseN + (fine.n - gN) * 0.65 + (broad.n - gN) * 0.8);
  R.h = clamp(0.25 + f1.r * 0.35 + f2.g * 0.3, 0.0, 1.0);
}
#endif
Smp G = topS(uLay.y, wp.xz, 0.42, anti);
{ Smp G2 = topS(uLay.y, wp.xz, 1.6, anti); G.c = mix(G.c, G.c * (0.7 + 0.6 * G2.c / max(0.05, dot(G2.c, vec3(0.33)))), 0.35); G.n = normalize(G.n + (G2.n - vec3(0.0, 1.0, 0.0)) * 0.6); }
// natural (less saturated, slightly olive) meadow colour
G.c = mix(vec3(dot(G.c, vec3(0.3, 0.59, 0.11))), G.c, 1.15) * vec3(0.8, 0.9, 0.66);
Smp S = topS(uLay.z, wp.xz, 0.33, anti);
{ Smp S2 = topS(uLay.z, wp.xz, 1.3, anti); S.c = mix(S.c, S2.c, 0.35); S.n = normalize(S.n + (S2.n - vec3(0.0, 1.0, 0.0)) * 0.7); }
S.c = pow(S.c, vec3(0.85)) * vec3(1.48, 1.36, 1.1);
Smp X = topS(uLay.w, wp.xz, 0.3, anti);
// wet sand band: from the swash line up ~0.9m, plus everything just under water
float wetN = nB.b * 0.35 + sin(dot(wp.xz, vec2(0.13, 0.07)) + uTime * 0.2) * 0.05;
float wet = smoothstep(0.95 + wetN, 0.2, wp.y) * sandW;
Smp W = topS(1.0, wp.xz, 0.33, anti);
W.c = pow(W.c, vec3(0.9)) * vec3(1.15, 1.06, 0.9);
// forest-floor / moss breakup in meadows (Mountain/Slime/Diamond)
float meadow = (uBiome < 0.5 || (uBiome > 2.5 && uBiome < 3.5) || uBiome > 4.5) ? 1.0 : 0.0;
Smp F = topS(8.0, wp.xz, 0.37, anti);
F.c = mix(vec3(dot(F.c, vec3(0.3, 0.59, 0.11))), F.c, 0.95) * vec3(1.05, 1.04, 0.92);
float dirt = meadow * smoothstep(0.55, 0.8, nA.b * 0.8 + nB.g * 0.35);
// moss on top of rocky ledges
Smp M = topS(4.0, wp.xz, 0.28, anti);
M.c = mix(vec3(dot(M.c, vec3(0.3, 0.59, 0.11))), M.c, 0.8) * vec3(0.92, 1.0, 0.78);
float mossW = meadow * rockW * smoothstep(0.62, 0.9, gN.y + (nB.g - 0.5) * 0.3) * step(0.8, wp.y);
#ifdef HOME_ISLAND
  vec4 hang = texture2D(uNoise, vec2((wp.x - wp.z) * 0.035, wp.y * 0.006) + 0.43);
  float hangingMoss = smoothstep(0.49, 0.64, hang.g + (nB.r - 0.5) * 0.22) * smoothstep(0.12, 0.40, gN.y);
  mossW = max(smoothstep(0.43, 0.78, gN.y + (hang.r - 0.5) * 0.32), hangingMoss * 0.88) * rockW * step(0.8, wp.y);
  M.c = mix(M.c, G.c * vec3(0.65, 0.85, 0.52), 0.55) * 1.35;
  // natural meadow green (was neon lime): less yellow, a touch deeper, with cooler shade so it reads like real grass
  G.c = mix(vec3(dot(G.c, vec3(0.3, 0.59, 0.11))), G.c, 0.72) * vec3(0.60, 0.74, 0.47);
  // slopes: blend a triplanar grass sample in so the top-down projection doesn't smear down the hillsides
  if (gN.y < 0.9) { Smp Gt = triS(uLay.y, wp, gN, 0.42); vec3 gt = mix(vec3(dot(Gt.c, vec3(0.3, 0.59, 0.11))), Gt.c, 0.8) * vec3(0.8, 0.9, 0.66) * vec3(0.60, 0.74, 0.47);
    float sm = smoothstep(0.9, 0.62, gN.y); G.c = mix(G.c, gt, sm); G.n = normalize(mix(G.n, normalize(Gt.n - (gN - vec3(0.0, 1.0, 0.0))), sm)); G.h = mix(G.h, Gt.h, sm); }
  G.n = normalize(mix(vec3(0.0, 1.0, 0.0), G.n, 0.7)); // calmer grass normals: less glitter/speckle
  F.c *= vec3(0.58, 0.72, 0.42);
  dirt *= 0.25;
#endif
// height-based blend
float wr = rockW * (1.0 - mossW), wg = grassW * (1.0 - dirt), wf = grassW * dirt, ws = sandW * (1.0 - wet), ww = sandW * wet, wx = spW, wm = rockW * mossW;
float hr = wr + R.h, hg = wg + G.h, hf = wf + F.h, hs = ws + S.h, hw = ww + W.h, hx = wx + X.h, hm = wm + M.h;
float hm0 = max(max(max(hr, hg), max(hf, hs)), max(max(hw, hx), hm)) - 0.18;
wr = max(hr - hm0, 0.0) * step(0.001, wr); wg = max(hg - hm0, 0.0) * step(0.001, wg); wf = max(hf - hm0, 0.0) * step(0.001, wf);
ws = max(hs - hm0, 0.0) * step(0.001, ws); ww = max(hw - hm0, 0.0) * step(0.001, ww); wx = max(hx - hm0, 0.0) * step(0.001, wx); wm = max(hm - hm0, 0.0) * step(0.001, wm);
float wt = wr + wg + wf + ws + ww + wx + wm + 1e-4;
vec3 c = (R.c * uTint[0] * wr + G.c * uTint[1] * wg + F.c * uTint[1] * wf + S.c * uTint[2] * ws + W.c * uTint[2] * ww * 0.92 + X.c * uTint[3] * wx + M.c * wm) / wt;
vec3 nW = normalize((R.n * wr + G.n * wg + F.n * wf + S.n * ws + W.n * ww + X.n * wx + M.n * wm) / wt);
float tRough = (uRough[int(uLay.x)] * wr + (int(uLay.y) == 2 ? 0.95 : uRough[int(uLay.y)]) * (wg + wf) + uRough[int(uLay.z)] * ws + uRough[1] * ww + uRough[int(uLay.w)] * wx + uRough[4] * wm) / wt;
// re-orient the planar normals around the geometric normal (cheap reorientation)
nW = normalize(nW + (gN - vec3(0.0, 1.0, 0.0)) * (1.0 - wr / wt));
// macro brightness variation (aerial)
c *= 0.88 + 0.24 * nA.r;
{ // each island's own palette (vertex colour) blended in as a natural accent, mostly on vegetation / rock
  vec3 vc = max(vColor.rgb, vec3(0.0)); float vl = max(dot(vc, vec3(0.3, 0.59, 0.11)), 0.03);
  vec3 accent = clamp(vc / vl, 0.0, 2.2);
  float aw = wp.y > 0.0 ? 0.2 * (1.0 - (ws + ww) / wt) + 0.06 : 0.0;
  c *= mix(vec3(1.0), accent, aw);
  // height-texture cavity shading so relief reads (crevices darker, ridges brighter)
  float hh = (R.h * wr + G.h * wg + F.h * wf + S.h * ws + W.h * ww + X.h * wx + M.h * wm) / wt;
  c *= mix(0.72 + 0.5 * hh, 0.86 + 0.26 * hh, (wg + wf) / wt); // grass: gentler height speckle
  c *= 1.08;
}
// biome specials
float glow = 0.0; vec3 glowCol = vec3(0.0); float rough = -1.0;
if (uBiome > 2.5 && uBiome < 3.5) { // slime pools: glossy, slowly flowing
  float flow = texture2D(uNoise, wp.xz * 0.08 + vec2(uTime * 0.01, uTime * 0.007)).g;
  float pool = smoothstep(0.35, 0.7, spW);
  c = mix(c, vec3(0.16, 0.34, 0.02) * (0.8 + 0.4 * flow), pool);
  rough = mix(tRough, 0.12, pool);
  glow = pool * (0.06 + 0.05 * flow); glowCol = vec3(0.45, 0.95, 0.08);
  nW = normalize(mix(nW, gN, pool));
}
if (uBiome < 1.5) { // Mountain / Frozen: snow-covered peaks and ground
  float sn = smoothstep(uSnowH - 1.5, uSnowH + 2.5, wp.y + (nA.g - 0.5) * 7.0 + (nB.r - 0.5) * 2.0);
  float flatS = smoothstep(0.35, 0.7, gN.y + (nB.g - 0.5) * 0.25);
  float sw = sn * mix(0.45, 1.0, flatS);
  vec3 snowC = (uBiome < 0.5 ? vec3(0.86, 0.88, 0.92) : vec3(0.80, 0.90, 0.96)) * (0.92 + 0.14 * nB.g);
  // grey granite (Mountain) / blue ice (Frozen) instead of warm sandstone
  float rk = wr / wt; float lg = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, vec3(lg) * (uBiome < 0.5 ? vec3(0.95, 0.97, 1.0) : vec3(0.86, 0.94, 1.06)), rk * 0.85);
  float landIce = smoothstep(-0.4, 1.0, wp.y);
  if (uBiome < 0.5) {
    vec2 md = wp.xz - uLav.xy;
    vec4 q1 = texture2D(uNoise, wp.xz * 0.009 + vec2(0.17, 0.43));
    vec4 q2 = texture2D(uNoise, wp.xz * 0.032 + vec2(0.61, 0.12));
    float ridge1 = 1.0 - abs(q1.g * 2.0 - 1.0);
    float ridge2 = 1.0 - abs(q2.g * 2.0 - 1.0);
    float upper = smoothstep(uSnowH * 0.35, uSnowH + 6.0, wp.y);
    float attenuation = 1.0 - smoothstep(650.0, 1400.0, viewDist) * 0.6;
    float relief = (ridge1 * 1.8 + ridge2 * 0.75 + (q2.b - 0.5) * 0.5);
    nW = artBump(wp, nW, relief * upper * attenuation);
    // Snow stays in the broad hollows while exposed granite runs diagonally down the same peak.
    float exposed = smoothstep(0.58, 0.73, q1.r * 0.55 + q2.g * 0.45);
    sw *= 1.0 - exposed * 0.65 * upper;
    float detail = clamp(0.65 + lg * 1.7, 0.55, 1.35);
    vec3 granite = mix(vec3(0.075, 0.085, 0.10), vec3(0.25, 0.26, 0.28), clamp(ridge1 * 0.55 + q2.r * 0.45, 0.0, 1.0)) * detail;
    c = mix(c, granite, upper * 0.65);
    snowC *= 0.9 + 0.1 * ridge2;
  } else {
    vec4 iq = texture2D(uNoise, wp.xz * 0.018 + vec2(0.3, 0.7));
    float ice = 1.0 - smoothstep(0.49, 0.53, iq.g * 0.55 + nA.r * 0.25 + nB.g * 0.20);
    // Blue glacial ice shows through the snow on steeper faces and in irregular frozen pools.
    ice = max(ice, (1.0 - smoothstep(0.65, 0.90, gN.y)) * 0.9);
    ice *= landIce;
    float edge = artCrack(wp.xz * 0.055 + (nA.rg - 0.5) * 0.7);
    float fw = max(fwidth(edge), 0.018);
    float seam = (1.0 - smoothstep(0.025, 0.025 + fw, edge)) * (1.0 - smoothstep(0.25, 0.8, fw));
    vec3 iceC = mix(vec3(0.055, 0.25, 0.48), vec3(0.18, 0.49, 0.72), clamp(nA.g * 1.2 + nB.g * 0.25, 0.0, 1.0));
    iceC = mix(iceC, vec3(0.62, 0.82, 0.91), seam * 0.75);
    c = mix(c, iceC, ice);
    sw *= 1.0 - ice * 0.92;
    nW = artBump(wp, normalize(mix(nW, gN, ice * 0.7)), -seam * 0.08 * ice);
    rough = mix(tRough, 0.16, ice);
  }
  c = mix(c, snowC, sw);
  rough = mix(rough >= 0.0 ? rough : tRough, 0.6, sw);
  nW = normalize(mix(nW, gN, sw * (uBiome < 0.5 ? 0.18 : 0.5)));
}
if (uBiome > 3.5 && uBiome < 4.5) { // lava: charcoal rock, glowing cracks, wide animated rivers radiating from the crater
  float land = smoothstep(-0.6, 0.9, wp.y); // black volcanic sand down to the waterline
  float lumc = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, vec3(0.026, 0.024, 0.025) * (0.6 + lumc * 1.0), 0.97 * land);
  vec2 dd = wp.xz - uLav.xy; float rr = length(dd); float an = atan(dd.y, dd.x);
  float riv = 1.0 - smoothstep(uLav.z * 0.85, uLav.z * 1.05, rr);
  for (int i = 0; i < 6; i++) {
    if (float(i) >= uLav.w) break;
    float fi = float(i);
    float wig = (sin(rr * 0.045 + fi * 2.3) * 0.16 + sin(rr * 0.11 + fi * 5.1) * 0.07) * min(1.0, rr / 30.0);
    float da = an - uLavA[i] - wig; da = atan(sin(da), cos(da));
    float lat = abs(da) * rr, w = 4.0 + rr * 0.085;
    riv = max(riv, 1.0 - smoothstep(w * 0.55, w, lat));
  }
  riv *= land;
  vec2 q = vec2(an * max(rr, 8.0) * 0.07, rr * 0.05 - uTime * 0.09);
  float f = texture2D(uNoise, q).g * 0.6 + texture2D(uNoise, q * 2.3 + 0.37).b * 0.4;
  float crust = smoothstep(0.54, 0.67, f + (1.0 - riv) * 0.5);
  float hot = riv * (1.0 - crust * 0.85);
  // Broad, irregular glowing fissures that remain readable in the distant island view.
  vec2 lp = wp.xz * 0.026 + (nA.rg - 0.5) * 1.8;
  float edgeL = artCrack(lp);
  float aaL = max(fwidth(edgeL), 0.012);
  float crackCore = 1.0 - smoothstep(max(0.025 - aaL * 0.5, 0.0), 0.025 + aaL, edgeL);
  float crackRegion = smoothstep(0.48, 0.57, nA.r * 0.35 + texture2D(uNoise, wp.xz * 0.014 + 0.37).r * 0.65);
  // Break the cell boundaries into natural, discontinuous fissures.
  crackRegion *= smoothstep(0.40, 0.52, texture2D(uNoise, wp.xz * 0.045 + 0.19).g);
  float crack = crackCore * land * (1.0 - riv) * crackRegion * smoothstep(1.0, 3.0, wp.y);
  float halo = (1.0 - smoothstep(0.02, 0.12, edgeL)) * land * (1.0 - riv) * crackRegion * smoothstep(1.0, 3.0, wp.y);
  float pulse = 0.8 + 0.2 * sin(uTime * 1.6 + f * 9.0 + rr * 0.05);
  // MultiSea #51: deep orange-red molten rock (never yellow-white), darker red at the crusted edges
  vec3 lavaC = mix(vec3(0.6, 0.06, 0.01), vec3(1.0, 0.3, 0.03), smoothstep(0.3, 0.9, hot * (1.0 - f * 0.5)));
  c = mix(c, lavaC * 0.07, hot); // molten surface colour comes from emission; sunlit albedo/specular washed it to salmon
  c = mix(c, vec3(0.03, 0.02, 0.018), riv * crust * 0.6);
  glow = (hot * 1.25 + crack * 0.85 + halo * 0.06) * pulse; glowCol = mix(vec3(0.85, 0.055, 0.004), lavaC * vec3(1.0, 0.62, 0.6), hot); // kept low: tone mapping + bloom turn strong reds peach/white
  rough = mix(tRough, 0.9, riv);
  nW = normalize(mix(nW, gN, riv * 0.8));
}
if (uBiome > 4.5) { // Diamond: amethyst ground, violet rock and pale crystal facets across the shore
  float landD = smoothstep(-1.2, 0.5, wp.y);
  vec4 dq = texture2D(uNoise, wp.xz * 0.035 + wp.y * vec2(0.021, -0.017));
  float edgeD = artCrack(vec2(wp.x + wp.y * 0.43, wp.z - wp.y * 0.31) * 0.055 + (nA.rg - 0.5) * 1.3);
  float vein = 1.0 - smoothstep(0.018, 0.065 + fwidth(edgeD), edgeD);
  vein *= (1.0 - smoothstep(350.0, 1000.0, viewDist)) * smoothstep(0.48, 0.62, dq.r * 0.5 + nA.r * 0.5) * (0.35 + 0.65 * wr / wt);
  float dl = dot(c, vec3(0.3, 0.59, 0.11));
  float shade = clamp(0.60 + dl * 0.85, 0.55, 1.35) * (0.8 + 0.4 * dq.g);
  vec3 violet = mix(vec3(0.20, 0.075, 0.43), vec3(0.43, 0.25, 0.72), smoothstep(0.32, 0.68, nA.g * 0.5 + dq.r * 0.5));
  float beachD = (ws + ww) / wt;
  violet = mix(violet, vec3(0.49, 0.36, 0.72), beachD * 0.5);
  violet *= shade;
  violet = mix(violet, vec3(0.67, 0.50, 0.90), vein * 0.45);
  c = mix(c * vec3(0.85, 0.75, 1.0), violet, landD);
  glow = landD * (0.025 + vein * 0.08); glowCol = vec3(0.30, 0.10, 0.65);
  rough = mix(tRough, mix(0.78, 0.38, wr / wt + 0.2), landD * 0.55);
  rough = mix(rough, 0.2, vein * landD);
}
// underwater: caustics + absorption of the seabed colour
if (wp.y < 0.0) {
  float depth = -wp.y;
  { // wave ripples on bare sand: ridges along the shore-parallel direction, warped by noise
    float rp = dot(wp.xz, normalize(vec2(0.8, 0.6))) * 2.6 + nB.r * 6.0 + nA.g * 3.0;
    float rw = smoothstep(0.0, 1.0, depth) * (1.0 - smoothstep(6.0, 14.0, depth)) * (ws + ww) / wt;
    vec3 rn = normalize(vec3(cos(rp) * 0.35 * rw, 1.0, 0.0));
    nW = normalize(nW + vec3(rn.x * 0.8, 0.0, rn.x * 0.6));
    c *= 1.0 + sin(rp) * 0.06 * rw;
  }
  float ca = causticPattern(wp.xz * 0.45, uTime * 1.2);
  c *= vec3(0.82, 0.9, 0.92) * (1.0 + ca * 1.1 * exp(-depth * 0.09) * smoothstep(0.0, 0.6, depth));
}
diffuseColor.rgb = c;
float wetAll = wet + smoothstep(0.05, -0.4, wp.y) * (1.0 - smoothstep(-0.6, -2.0, wp.y)); // seabed below the swash zone stays matte
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = rough >= 0.0 ? rough : tRough;
roughnessFactor = mix(roughnessFactor, 0.25, clamp(wetAll, 0.0, 1.0) * 0.8);
roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.9), smoothstep(-0.8, -2.5, vWPos.y)); // matte seabed
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float nf = 1.0 - smoothstep(200.0, 900.0, viewDist) * 0.35;
  vec3 nmix = normalize(mix(gN, nW, nf));
  normal = normalize((viewMatrix * vec4(nmix, 0.0)).xyz);
}
`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glowCol * glow;')
      // baked heightfield sun shadows (cliffs / crags at any distance) + ambient occlusion in creases and under forest canopy
      .replace('#include <aomap_fragment>', `{
  float bs = smoothstep(0.0, 1.0, vSh.x);
  reflectedLight.directDiffuse *= bs; reflectedLight.directSpecular *= bs;
  float bao = vSh.y * vSh.y * (3.0 - 2.0 * vSh.y);
  reflectedLight.indirectDiffuse *= bao * mix(vec3(1.0), vec3(0.9, 0.95, 1.08), 1.0 - bs);
  reflectedLight.indirectSpecular *= mix(1.0, bao, 0.85);
  reflectedLight.directDiffuse *= mix(1.0, bao, 0.35);
}
#include <aomap_fragment>`);
  };
  m.customProgramCacheKey = () => 'terrain-v7' + (detail ? 'd' : '') + (home ? '-home' : '');
  return m;
}

const indexCache = new Map<number, THREE.BufferAttribute>();
function gridIndex(n: number) {
  let a = indexCache.get(n);
  if (a) return a;
  const v = n + 1, idx = new Uint32Array(n * n * 6);
  let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a0 = j * v + i, b = a0 + 1, c = a0 + v, d = c + 1;
    idx[k++] = a0; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  a = new THREE.BufferAttribute(idx, 1);
  indexCache.set(n, a);
  return a;
}

export function gridGeometry(r: { x0: number; z0: number; size: number; n: number; Y: Float32Array; N: Int8Array; C: Float32Array; M?: Uint8Array; L?: Uint8Array }) {
  const v = r.n + 1, sp = r.size / r.n;
  const P = new Float32Array(v * v * 3);
  for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
    const k = (j * v + i) * 3;
    P[k] = r.x0 + i * sp; P[k + 1] = r.Y[j * v + i]; P[k + 2] = r.z0 + j * sp;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(r.N, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(r.C, 3));
  g.setAttribute('aMat', r.M ? new THREE.BufferAttribute(r.M, 4, true) : new THREE.BufferAttribute(new Uint8Array(v * v * 4).fill(0).map((_, k) => (k % 4 === 2 ? 255 : 0)), 4, true));
  g.setAttribute('aSh', r.L ? new THREE.BufferAttribute(r.L, 2, true) : new THREE.BufferAttribute(new Uint8Array(v * v * 2).fill(255), 2, true));
  g.setIndex(gridIndex(r.n));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

interface IslandRT {
  def: IslandDef;
  mat: THREE.MeshStandardMaterial;
  land: (THREE.Mesh | null)[]; // per LOD level
  level: number;
  pending: Set<number>;
  skirt: THREE.Mesh | null;
  collider: Collider | null;
  colliderLevel: number;
  lastUsed0: number;
  skirtHi?: THREE.Mesh | null;
  skirtHiPending?: boolean;
}

export class Terrain {
  islands: IslandRT[];
  group = new THREE.Group();
  heightTex: THREE.DataTexture;
  readonly texSize = GFX.t >= 1 ? 4096 : 2048;
  levelsN: number[];
  constructor(public defs: IslandDef[], private pool: WorkerPool, private physics: Physics, mobile: boolean) {
    this.levelsN = mobile ? [256, 112, 40] : GFX.t >= 2 ? [832, 256, 72] : [640, 192, 64];
    this.islands = defs.map(def => ({ def, mat: makeTerrainMaterial(def.biome, true, def.idx === 0, def), land: [null, null, null], level: -1, pending: new Set(), skirt: null, collider: null, colliderLevel: 9, lastUsed0: 0 }));
    const T = this.texSize;
    const hd = new Uint16Array(T * T).fill(THREE.DataUtils.toHalfFloat(-80));
    this.heightTex = new THREE.DataTexture(hd, T, T, THREE.RedFormat, THREE.HalfFloatType);
    this.heightTex.magFilter = this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
    this.group.name = 'terrain';
  }

  async init(progress: (f: number, label: string) => void, startIdx = 0) {
    let done = 0;
    const jobs: Promise<any>[] = [];
    const total = this.islands.length * 3 + 2;
    const tick = (label: string) => progress(++done / total, label);
    // seabed
    jobs.push(this.pool.run({ job: 'seabed', n: 220 }, 5).then(r => {
      const g = gridGeometry(r);
      const m = new THREE.Mesh(g, makeTerrainMaterial('Mountain'));
      m.name = 'seabed'; m.receiveShadow = false;
      this.group.add(m); tick('Sea floor');
    }));
    // home island full detail first
    const home = this.islands[startIdx];
    jobs.push(this.buildLand(home, 0, 10).then(() => tick('Home island detail')));
    for (const rt of this.islands) {
      jobs.push(this.buildLand(rt, 2, 4).then(() => tick('Islands')));
      jobs.push(this.pool.run({ job: 'skirt', idx: rt.def.idx, n: 64 }, 3).then(r => {
        const g = gridGeometry(r);
        rt.skirt = new THREE.Mesh(g, rt.mat); rt.skirt.name = 'skirt-' + rt.def.idx;
        this.group.add(rt.skirt); tick('Reefs');
      }));
      jobs.push(this.pool.run({ job: 'heightRect', idx: rt.def.idx, texSize: this.texSize }, 2).then(r => { this.writeHeightRect(r); tick('Shorelines'); }));
    }
    await Promise.all(jobs);
    this.heightTex.needsUpdate = true;
    this.setLevel(home, 0);
    for (const rt of this.islands) if (rt.level < 0) this.setLevel(rt, 2);
  }

  private writeHeightRect(r: { i0: number; j0: number; w: number; h: number; data: Float32Array }) {
    const T = this.texSize, d = this.heightTex.image.data as Uint16Array;
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) d[(r.j0 + j) * T + r.i0 + i] = THREE.DataUtils.toHalfFloat(r.data[j * r.w + i]);
  }

  private async buildLand(rt: IslandRT, level: number, prio: number) {
    if (rt.land[level] || rt.pending.has(level)) return;
    rt.pending.add(level);
    const r = await this.pool.run({ job: 'land', idx: rt.def.idx, n: this.levelsN[level] }, prio);
    rt.pending.delete(level);
    const g = gridGeometry(r);
    const mesh = new THREE.Mesh(g, rt.mat);
    mesh.name = 'island-' + rt.def.idx + '-lod' + level;
    mesh.receiveShadow = level < 2;
    mesh.castShadow = level === 0;
    rt.land[level] = mesh;
    if (level <= 1 && level < rt.colliderLevel) {
      this.physics.remove(rt.collider);
      rt.collider = this.physics.heightfield(r.n, r.H, r.size, r.x0 + r.size / 2, r.z0 + r.size / 2);
      rt.colliderLevel = level;
    }
  }

  private setLevel(rt: IslandRT, level: number) {
    if (rt.level === level) return;
    const m = rt.land[level];
    if (!m) return;
    for (const l of rt.land) if (l && l.parent) this.group.remove(l);
    this.group.add(m);
    rt.level = level;
  }

  /** Stream LODs around the viewer. */
  update(cam: THREE.Vector3, now: number) {
    for (const rt of this.islands) {
      const d = Math.max(0, Math.hypot(cam.x - rt.def.cx, cam.z - rt.def.cz) - rt.def.bound);
      const want = d < 170 ? 0 : d < 950 ? 1 : 2;
      if (want === 0) rt.lastUsed0 = now;
      // high-resolution reef / sea-floor skirt around islands we are close to
      if (GFX.t >= 1 && want === 0 && !rt.skirtHi && !rt.skirtHiPending) {
        rt.skirtHiPending = true;
        this.pool.run({ job: 'skirt', idx: rt.def.idx, n: GFX.t >= 2 ? 288 : 208 }, 6).then(r => {
          rt.skirtHiPending = false;
          const m = new THREE.Mesh(gridGeometry(r), rt.mat); m.name = 'skirtHi-' + rt.def.idx; m.receiveShadow = true;
          rt.skirtHi = m; this.group.add(m); if (rt.skirt) rt.skirt.visible = false;
        });
      }
      if (rt.skirtHi && want !== 0 && now - rt.lastUsed0 > 30) {
        this.group.remove(rt.skirtHi); rt.skirtHi.geometry.dispose(); rt.skirtHi = null; if (rt.skirt) rt.skirt.visible = true;
      }
      if (rt.land[want]) this.setLevel(rt, want);
      else {
        this.buildLand(rt, want, want === 0 ? 8 : 6).then(() => {
          const d2 = Math.max(0, Math.hypot(cam.x - rt.def.cx, cam.z - rt.def.cz) - rt.def.bound);
          if (rt.land[want]) this.setLevel(rt, want);
        });
        // also make sure a coarser level is showing meanwhile
        if (rt.level < 0 || !rt.land[rt.level]) for (let l = want + 1; l < 3; l++) if (rt.land[l]) { this.setLevel(rt, l); break; }
      }
      // pre-warm LOD1 for islands we are approaching
      if (d < 1300 && !rt.land[1]) this.buildLand(rt, 1, 3);
      // free distant LOD0 meshes (keep the collider from LOD1)
      const l0 = rt.land[0];
      if (l0 && want !== 0 && now - rt.lastUsed0 > 30) {
        if (l0.parent) this.group.remove(l0);
        l0.geometry.dispose(); rt.land[0] = null;
        if (rt.level === 0) { rt.level = -1; for (let l = 1; l < 3; l++) if (rt.land[l]) { this.setLevel(rt, l); break; } }
      }
    }
  }

  heightTexInfo() { return { tex: this.heightTex, half: WORLD_HALF }; }
}
