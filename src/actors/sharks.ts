import { assetDir } from '../world/assets';
// MultiSea sharks: the real on-chain shark anatomy (5 species, male/female) exported from the
// MultiSea shark engine, animated with the same swim wave, coloured from gene-style palettes.
import * as THREE from 'three';
import { underwaterMaterial } from '../world/env';
import { IslandDef } from '../world/islandgen';
import { mulberry32 } from '../core/noise';
import { SHARK_NAMES } from '../game/content';
import { buildSharkGeometry, SHARK_PIVOT } from './sharkgen';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// CC0 photoreal great white (Grab3D, see public/assets/CREDITS.md): used for Great White and, re-tinted, Bull.
// Other species fall back to the procedural anatomy in sharkgen.ts.
const REAL_SP = new Set([0, 4]);
const realGeo: { hi: THREE.BufferGeometry | null; lo: THREE.BufferGeometry | null; src: THREE.MeshStandardMaterial | null } = { hi: null, lo: null, src: null };
function bakeGeo(mesh: THREE.Mesh) {
  mesh.updateWorldMatrix(true, false);
  const g = new THREE.BufferGeometry(), src = mesh.geometry;
  for (const k of ['position', 'normal', 'uv']) {
    const a = src.attributes[k]; if (!a) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize));
  }
  if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
  g.applyMatrix4(mesh.matrixWorld);
  // aU so the swim wave + LOD code work unchanged: along nose=1..tail=0, up from local height, part 0
  const p = g.attributes.position, U = new Float32Array(p.count * 3), J = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { U[i * 3] = (p.getX(i) + 1.7) / 2.85; U[i * 3 + 1] = 0.5 + p.getY(i) * 2.0; U[i * 3 + 2] = 0; }
  g.setAttribute('aU', new THREE.BufferAttribute(U, 3)); g.setAttribute('aJ', new THREE.BufferAttribute(J, 1));
  g.computeBoundingSphere();
  return g;
}
async function loadRealShark(base: string) {
  try {
    const ld = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const [hi, lo] = await Promise.all(['gw_hi', 'gw_lo'].map(n => ld.loadAsync(assetDir(base) + 'sharks/' + n + '.glb')));
    const first = (g: { scene: THREE.Object3D }) => { let m: THREE.Mesh | null = null; g.scene.traverse(o => { if (!m && (o as THREE.Mesh).isMesh) m = o as THREE.Mesh; }); return m! as THREE.Mesh; };
    const mh = first(hi), ml = first(lo);
    realGeo.hi = bakeGeo(mh); realGeo.lo = bakeGeo(ml); realGeo.src = mh.material as THREE.MeshStandardMaterial;
  } catch (e) { console.warn('real shark model unavailable, using procedural', e); }
}
/** textured material for the scanned-style model, with the same swim wave + uniforms as the procedural one */
function realSharkMaterial(sp: number) {
  const m = realGeo.src!.clone();
  m.metalness = 0; m.roughness = 0.62; m.envMapIntensity = 0.7;
  if (sp === 4) m.color.set('#c9bfae'); // bull shark: warmer, browner grey
  const u = { uT: { value: Math.random() * 10 }, uAmp: { value: 1 }, uFreq: { value: 6 }, uJaw: { value: 0 } };
  (m as any).userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uAmp, uFreq, uJaw;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
float s_ = clamp((1.15 - position.x) / 2.85, 0.0, 1.25);
float env_ = 0.012 + 0.34 * pow(s_, 1.9);
float ph_ = uT * uFreq + s_ * 4.4;
float dw_ = cos(ph_) * 4.4 * uAmp * env_ / 2.85;
objectNormal = normalize(vec3(objectNormal.x + dw_ * objectNormal.z, objectNormal.y, objectNormal.z));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed.z += sin(ph_) * uAmp * env_;
// bite: lower jaw region (ahead of the mouth corner, below the lip) swings down
float jw_ = uJaw * smoothstep(0.78, 0.9, position.x) * smoothstep(-0.06, -0.11, position.y);
float k_ = jw_ * 0.22; vec2 pv_ = vec2(0.8, -0.08); vec2 d_ = transformed.xy - pv_;
transformed.xy = pv_ + vec2(d_.x * cos(k_) + d_.y * sin(k_), -d_.x * sin(k_) + d_.y * cos(k_));`);
  };
  m.customProgramCacheKey = () => 'real-shark';
  return underwaterMaterial(m);
}

import { GFX } from '../core/quality';

// --- gene palettes (ported from the shark engine)
const hx = (h: string) => [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
const PAL = ['6d7f8c', '4f6d8c', '2f4f8f', '26356b', '3b3266', '7a2f45', '8a4a3a', '9a6a3c', 'b08a3e', '8c8442', '3f7a52', '2c7a72', '2a6f8f', '3d6f99', '5b7f9e', '6d7f8c'].map(hx);
const BPAL = ['e8e4da', 'e3e6e8', 'dde3ea', 'd8dbe6', 'e0dbe6', 'ecdcd6', 'efe0cf', 'f0e4c8', 'f2e8c4', 'e9e6cc', 'e0ead8', 'dcebe6', 'dce9ee', 'e0e8ee', 'e6eaec', 'e8e4da'].map(hx);
function pal(P: number[][], h: number, sat: number, lit: number, litBase: number, litSpan: number) {
  const x = (h % 256) / 256 * 15, i = Math.floor(x); let f = x - i; f = f * f * (3 - 2 * f);
  const a = P[i], b = P[Math.min(15, i + 1)], s = 0.7 + sat / 15 * 0.5, l = litBase + lit / 15 * litSpan;
  const g = (a[0] + a[1] + a[2]) / 3;
  return new THREE.Color().setRGB(...([0, 1, 2].map(k => { let v = a[k] + (b[k] - a[k]) * f; v = g + (v - g) * s; return Math.max(0.02, Math.min(1, v * l)); }) as [number, number, number]), THREE.SRGBColorSpace);
}
const SPECIES_HUE = [[0, 18], [215, 245], [110, 132], [34, 52], [236, 255]];
const SPECIES_LEN = [4.6, 4.2, 1.9, 9.0, 3.1];
const SPECIES_SPEED = [4.2, 4.6, 5.4, 1.6, 4.4];
const AGGRESSIVE = [true, true, true, false, true];
const DAMAGE = [34, 24, 12, 0, 28];

interface MeshInfo { sp: number; sex: number; vOff: number; vCount: number; iOff: number; iCount: number }
const geos = new Map<string, THREE.BufferGeometry>();
const geosHi = new Map<string, THREE.BufferGeometry>();
/** smooth, dense close-up version of a shark mesh (built lazily, shared per species+sex) */
function hiGeo(key: string) { let g = geosHi.get(key); if (!g) { const sp = +key.split('-')[0]; g = realGeo.hi && REAL_SP.has(sp) ? realGeo.hi : buildSharkGeometry(sp, true); geosHi.set(key, g); } return g; }
export async function loadSharkGeometry(_base: string) {
  // original procedural anatomy (src/actors/sharkgen.ts); low LOD shared per species, hi LOD built lazily
  await loadRealShark(_base);
  for (let sp = 0; sp < 5; sp++) { const g = realGeo.lo && REAL_SP.has(sp) ? realGeo.lo : buildSharkGeometry(sp, false); geos.set(sp + '-0', g); geos.set(sp + '-1', g); }
}

function sharkMaterial(sp: number, body: THREE.Color, belly: THREE.Color, fin: THREE.Color, pat: number) {
  // shark skin is satin, not glossy: denticles scatter the highlight
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.0, envMapIntensity: 0.65 });
  const u = {
    uT: { value: Math.random() * 10 }, uAmp: { value: 1 }, uFreq: { value: 6 }, uJaw: { value: 0 }, uPivot: { value: SHARK_PIVOT[sp] },
    uBody: { value: body }, uBelly: { value: belly }, uFin: { value: fin }, uPat: { value: pat }, uSp: { value: sp },
  };
  (m as any).userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aU; attribute float aJ; uniform float uT, uAmp, uFreq, uJaw; uniform vec2 uPivot; varying vec3 vSU; varying vec3 vSO; varying float vJ; varying float vNy;')
      .replace('#include <beginnormal_vertex>', `
vec3 p0 = position; vec3 objectNormal = normal; float part = aU.z;
float s = clamp((1.15 - p0.x) / 2.85, 0.0, 1.25);
float env = 0.012 + 0.34 * pow(s, 1.9);
if (part > 1.5 && part < 2.5) env *= 1.12;
float ph = uT * uFreq + s * 4.4;
float amp = uAmp * env;
float w = sin(ph) * amp;
float dw = cos(ph) * 4.4 * amp / 2.85 + uAmp * 0.34 * 1.9 * pow(s, 0.9) / 2.85 * sin(ph);
p0.z += w;
objectNormal = normalize(vec3(objectNormal.x + dw * objectNormal.z, objectNormal.y, objectNormal.z));
if (part > 3.5 && part < 4.5) { float sp2 = clamp((abs(p0.z) - 0.12) / 0.75, 0.0, 1.0);
  float fl = sin(uT * uFreq * 0.5 + 0.9 - sp2 * 1.1); float k = fl * 0.30 * uAmp;
  p0.y += -sin(k) * abs(p0.z) - fl * 0.10 * sp2 * sp2 * uAmp; p0.x += sin(k) * abs(p0.z) * 0.25; }
float jw = uJaw;
if (jw > 0.0 && aJ > 0.0) { float k = jw * 0.62 * aJ; float px = p0.x - uPivot.x, py = p0.y - uPivot.y;
  p0.x = uPivot.x + px * cos(k) + py * sin(k); p0.y = uPivot.y - px * sin(k) + py * cos(k);
  p0 -= normal * sin(3.14159 * aJ) * 0.07 * jw; }
vSU = aU; vSO = position; vJ = aJ; vNy = normal.y;
`)
      .replace('#include <begin_vertex>', 'vec3 transformed = p0;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uBody, uBelly, uFin; uniform float uPat, uSp, uT; varying vec3 vSU; varying vec3 vSO; varying float vJ; varying float vNy;
float shh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float snz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(shh(i),shh(i+vec2(1,0)),f.x),mix(shh(i+vec2(0,1)),shh(i+vec2(1,1)),f.x),f.y);}
float sfbm(vec2 p){return snz(p)*0.55+snz(p*2.1+5.2)*0.3+snz(p*4.3+1.7)*0.15;}
float spots(vec2 g,float r){vec2 id=floor(g);vec2 f=fract(g)-0.5;f+=vec2(shh(id)-0.5,shh(id+3.1)-0.5)*0.4;return smoothstep(r,r*0.6,length(f));}
`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float sharkDH = 0.0;
{
 float part = vSU.z, along = vSU.x, up = vSU.y;
 bool isTooth = part > 7.5 && part < 8.5;
 bool isFin = ((part > 0.5 && part < 2.5) || part > 3.5) && !isTooth && !(part > 5.5 && part < 6.5);
 bool isEye = part > 2.5 && part < 3.5; bool isCeph = part > 5.5 && part < 6.5; bool isMouth = part > 6.5 && part < 7.5;
 vec3 col = uBody; vec3 P = vSO;
 if (isEye) { col = vec3(0.01, 0.012, 0.014); float ir = length(vSO.yz - vec2(0.0)) ; col += vec3(0.05, 0.06, 0.05) * smoothstep(0.6, 1.0, abs(vSO.y * 0.0) + 0.0); }
 else if (isTooth) { col = mix(vec3(0.78, 0.72, 0.62), vec3(0.97, 0.95, 0.9), up); }
 else if (isMouth) {
   col = vec3(0.10, 0.05, 0.06);
   float tz = abs(fract(vSO.x * 42.0) - 0.5) * 2.0;
   float tri1 = smoothstep(0.25, 0.55, tz - (along - 0.62) * 1.6) * smoothstep(0.95, 0.7, along) * smoothstep(0.5, 0.62, along);
   float tri2 = smoothstep(0.25, 0.55, tz - (0.42 - along) * 1.6) * smoothstep(0.12, 0.3, along) * smoothstep(0.5, 0.4, along);
   col = mix(col, vec3(0.97, 0.97, 0.93), max(tri1, tri2));
 } else if (isFin) {
   float s = along, t = up;
   col = mix(uBody * 0.92, uFin, 0.12); col = mix(col, uBody * 1.05, smoothstep(0.5, 0.0, t) * 0.6);
   col *= 0.92 + 0.08 * sfbm(vec2(s * 20.0, t * 8.0));
   if (uSp > 1.5 && uSp < 2.5) { float bt = smoothstep(0.70, 0.80, t); float pale = smoothstep(0.56, 0.66, t) * (1.0 - smoothstep(0.68, 0.74, t));
     if (part > 1.5) bt = smoothstep(0.74, 0.84, t);
     col = mix(col, vec3(0.86, 0.86, 0.82), pale * 0.55); col = mix(col, vec3(0.012, 0.012, 0.016), bt); }
   if (uSp > 2.5 && uSp < 3.5) { float sp = spots(vec2(s * 9.0, t * 7.0 + P.x * 3.0), 0.2); col = mix(col, vec3(0.9, 0.92, 0.86), sp * smoothstep(0.1, 0.5, t) * 0.85); }
   col *= 0.8 + 0.2 * smoothstep(1.0, 0.85, s);
   float jag = 0.12 * sin(s * 23.0 + t * 9.0) + 0.08 * sfbm(vec2(s * 14.0, t * 11.0));
   if (part > 3.5 && part < 4.5) col = mix(col, uBelly * 0.96, smoothstep(0.05, -0.25, vNy + jag) * (1.0 - smoothstep(0.75, 0.95, t) * 0.7));
 } else {
   float u = along;
   float bnd = 0.42 + 0.035 * sin(u * 16.0) + 0.02 * sin(u * 37.0 + 1.0);
   if (uSp < 0.5) bnd = 0.40 + 0.06 * sin(u * 12.0 + 0.5) + 0.025 * sin(u * 29.0);
   if (uSp > 1.5 && uSp < 2.5) bnd = 0.46;
   if (uSp > 2.5 && uSp < 3.5) bnd = 0.36;
   float belly = smoothstep(bnd + 0.07, bnd - 0.05, up);
   if (isCeph) belly = smoothstep(0.45, 0.2, up);
   col = mix(uBody * 0.78, uBelly, belly); col = mix(col, uBody * 0.62, smoothstep(0.62, 0.98, up) * 0.7);
   col *= 0.95 + 0.09 * sfbm(vec2(u * 6.0, vSO.z * 3.0 + up * 2.5));
   float dorsal = smoothstep(0.25, 0.42, up);
   if (uSp > 2.5 && uSp < 3.5) {
     float yy2 = atan(vSO.y, vSO.z); float rowc = floor(yy2 * 5.0 + 0.5); float off = mod(rowc, 2.0) * 0.5;
     vec2 f = fract(vec2(vSO.x * 7.0 + off, yy2 * 3.2)) - 0.5; float sp = smoothstep(0.27, 0.20, length(f));
     col = mix(col, col * 0.55, 0.7);
     col = mix(col, vec3(0.86, 0.88, 0.80), sp * smoothstep(0.16, 0.30, up) * (1.0 - smoothstep(1.12, 1.30, vSO.x)));
   } else {
     if (uPat > 0.5 && uPat < 1.5) { float s = smoothstep(0.36, 0.47, abs(fract(u * 9.0 + sin(up * 7.0) * 0.18) - 0.5)); col = mix(col, col * 0.4, s * dorsal * 0.85); }
     else if (uPat > 1.5 && uPat < 2.5) { col = mix(col, vec3(0.93, 0.94, 0.88), spots(vec2(u * 17.0, up * 10.0), 0.22) * dorsal * 0.85); }
     else if (uPat > 2.5 && uPat < 3.5) { float s = smoothstep(0.34, 0.44, abs(fract(u * 8.0) - 0.5)); col = mix(col, col * 0.6 + uFin * 0.3, s * 0.6 * smoothstep(0.15, 0.35, up)); }
     else if (uPat > 3.5 && uPat < 4.5) { float gl = spots(vec2(u * 15.0, up * 9.0), 0.2) * (0.7 + 0.3 * sin(uT * 2.0 + u * 20.0)); col = mix(col * 0.7, vec3(0.3, 0.85, 0.9), gl * dorsal * 0.8); }
     else if (uPat > 4.5) { float n = sfbm(vec2(u * 8.0, up * 5.0)); col = mix(col, col * 0.55 + uFin * 0.2, smoothstep(0.5, 0.64, n) * dorsal); }
   }
   // gill slits
   if (uSp < 2.5 || uSp > 3.5) { float gx = (u - 0.74) * 60.0; float gill = (1.0 - smoothstep(0.0, 0.35, abs(fract(gx) - 0.5))) * step(0.0, gx) * step(gx, 5.0) * smoothstep(0.25, 0.35, up) * smoothstep(0.62, 0.5, up); col *= 1.0 - gill * 0.55; sharkDH -= gill * 0.9; }
   // dermal denticles: fine streaks running nose to tail + soft skin folds
   sharkDH += (sfbm(vec2(vSO.x * 70.0, (vSO.y * 0.7 + vSO.z) * 26.0)) - 0.5) * 0.22 + (sfbm(vec2(vSO.x * 9.0, vSO.y * 6.0)) - 0.5) * 0.25;
   // countershading edge: slightly darker lateral line
   col *= 1.0 - 0.08 * smoothstep(0.03, 0.0, abs(up - 0.5 - 0.03 * sin(u * 20.0)));
   // a few healed scars (pale, slightly pink rakes) on the flank
   for (int sc = 0; sc < 3; sc++) { float fs = float(sc); vec2 c0 = vec2(0.66 - fs * 0.09, 0.62 - fs * 0.05);
     vec2 d = vec2(u, up) - c0; float ln = abs(d.y + d.x * 1.6) ; float m = smoothstep(0.009, 0.002, ln) * smoothstep(0.05, 0.0, abs(d.x)) * step(0.5, fract(sin(fs * 17.0 + uSp) * 43.7) + 0.4);
     col = mix(col, vec3(0.78, 0.66, 0.66), m * 0.7); }
   // mouth lining: dark red gums and throat where the jaw seam opens
   float cav = sin(3.14159 * clamp(vJ, 0.0, 1.0));
   col = mix(col, mix(vec3(0.42, 0.1, 0.12), vec3(0.12, 0.02, 0.03), smoothstep(0.5, 1.0, cav)), smoothstep(0.08, 0.35, cav));
 }
 diffuseColor.rgb = col;
}`);
  };
  m.onBeforeCompile = ((prev) => (sh: any, r: any) => {
    prev(sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vSU.z > 2.5 && vSU.z < 3.5) roughnessFactor = 0.05;\nif (vSU.z > 6.5 && vSU.z < 7.5) roughnessFactor = 0.25;\nif (vSU.z > 7.5 && vSU.z < 8.5) roughnessFactor = 0.28;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(sharkDH), dhy = dFdy(sharkDH); vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2) * 0.02 + normal * 1e-7); }`);
  })(m.onBeforeCompile);
  m.customProgramCacheKey = () => 'shark-v3';
  return underwaterMaterial(m);
}

export interface SharkCtx { player: THREE.Vector3; playerInWater: boolean; playerSafe: boolean; groundAt: (x: number, z: number) => number; surfaceAt: (x: number, z: number) => number; onBite: (dmg: number, name: string) => void }

export class Shark {
  group = new THREE.Group();
  mesh: THREE.Mesh;
  meshHi: THREE.Mesh | null = null;
  u: any;
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0; pitch = 0; roll = 0;
  state: 'patrol' | 'chase' | 'retreat' = 'patrol';
  stateT = 0;
  biteCd = 0;
  orbitDir: number;
  orbitR: number;
  depth: number;
  jaw = 0;
  name: string;
  speedK: number;
  constructor(public sp: number, public sex: number, public home: IslandDef, seed: number) {
    const r = mulberry32(seed);
    const [h0, h1] = SPECIES_HUE[sp];
    // photoreal species colouring (field-guide references): dorsal / belly / fin, small natural variation
    const REAL: [string, string, string][] = [['#59646c', '#e6e4dc', '#4d575e'], ['#6b6f63', '#dcdad0', '#60645a'], ['#8a8174', '#e8e2d4', '#7a7266'], ['#3b4652', '#d8dcd8', '#36404a'], ['#666761', '#dedcd2', '#5a5b55']];
    const jit = (c: string, k: number) => new THREE.Color(c).offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.06, (r() - 0.5) * k);
    const body = jit(REAL[sp][0], 0.06), belly = jit(REAL[sp][1], 0.03), fin = jit(REAL[sp][2], 0.05);
    const pat = sp === 3 ? 2 : 0; void pal; void PAL; void BPAL; void h0; void h1;
    const mat = realGeo.src && REAL_SP.has(sp) ? realSharkMaterial(sp) : sharkMaterial(sp, body, belly, fin, pat);
    this.u = (mat as any).userData.u;
    this.mesh = new THREE.Mesh(geos.get(sp + '-' + sex)!, mat);
    this.mesh.castShadow = false;
    this.mesh.renderOrder = 2;
    const sc = SPECIES_LEN[sp] / 3.15 * (0.85 + r() * 0.3) * (sex ? 1.08 : 1);
    this.mesh.scale.setScalar(sc);
    this.group.add(this.mesh);
    this.group.rotation.order = 'YZX';
    this.orbitDir = r() < 0.5 ? 1 : -1;
    this.orbitR = home.R + 28 + r() * 45;
    this.depth = sp === 3 ? 2 + r() * 3 : 3 + r() * 9;
    const a = r() * Math.PI * 2;
    this.pos.set(home.cx + Math.cos(a) * this.orbitR, -this.depth, home.cz + Math.sin(a) * this.orbitR);
    this.yaw = a + Math.PI / 2 * this.orbitDir;
    this.name = (sex ? 'Female ' : 'Male ') + SHARK_NAMES[sp];
    this.speedK = 0.85 + r() * 0.3;
    this.u.uFreq.value = sp === 3 ? 2.2 : 5.5;
  }

  /** swap in the dense PN-tessellated mesh when the camera is close */
  setDetail(camDist: number) {
    if (GFX.t < 1) return;
    const want = camDist < 45;
    if (want && !this.meshHi) {
      this.meshHi = new THREE.Mesh(hiGeo(this.sp + '-' + this.sex), this.mesh.material);
      this.meshHi.scale.copy(this.mesh.scale); this.meshHi.renderOrder = 2; this.meshHi.frustumCulled = false;
      this.group.add(this.meshHi);
    }
    if (this.meshHi) { this.meshHi.visible = want; this.mesh.visible = !want; }
  }
  update(dt: number, t: number, ctx: SharkCtx) {
    const sp = this.sp;
    const toP = ctx.player.clone().sub(this.pos);
    const distP = toP.length();
    this.biteCd -= dt; this.stateT -= dt;
    const canHunt = AGGRESSIVE[sp] && ctx.playerInWater && !ctx.playerSafe && ctx.player.y < 0.6;
    if (this.state === 'patrol' && canHunt && distP < 40) { this.state = 'chase'; this.stateT = 18; }
    if (this.state === 'chase' && (!canHunt || distP > 70 || this.stateT < 0)) { this.state = 'retreat'; this.stateT = 6; }
    if (this.state === 'retreat' && this.stateT < 0) this.state = 'patrol';

    let target: THREE.Vector3;
    let speed = SPECIES_SPEED[sp] * this.speedK;
    if (this.state === 'chase') {
      target = ctx.player.clone(); target.y = Math.min(target.y - 0.3, -0.6);
      speed *= distP < 12 ? 2.0 : 1.55;
      if (distP < SPECIES_LEN[sp] * 0.45 + 1.0 && this.biteCd <= 0) {
        this.biteCd = 1.6; this.jaw = 1;
        ctx.onBite(DAMAGE[sp], this.name);
        this.state = 'retreat'; this.stateT = 2.5;
      }
    } else if (this.state === 'retreat') {
      target = this.pos.clone().sub(toP.clone().setY(0).normalize().multiplyScalar(30)); target.y = -this.depth;
      speed *= 1.3;
    } else {
      // orbit the home island, weaving in and out a little; linger near a player standing on shore
      const a = Math.atan2(this.pos.z - this.home.cz, this.pos.x - this.home.cx) + this.orbitDir * 0.25;
      const rr = this.orbitR + Math.sin(t * 0.07 + this.orbitR) * 14;
      target = new THREE.Vector3(this.home.cx + Math.cos(a) * rr, -this.depth - Math.sin(t * 0.2 + this.orbitR) * 2, this.home.cz + Math.sin(a) * rr);
      if (AGGRESSIVE[sp] && distP < 45 && !ctx.playerInWater) { target.lerp(ctx.player, 0.25); target.y = -this.depth; }
    }
    // keep off the reef / sea floor and below the surface
    const ahead = this.pos.clone().add(new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).multiplyScalar(8));
    const gAhead = ctx.groundAt(ahead.x, ahead.z);
    let desiredY = target.y;
    if (gAhead > desiredY - 1.5) {
      desiredY = gAhead + 1.6;
      if (gAhead > -2.2 && this.state !== 'chase') { // too shallow: turn back to deeper water
        target = new THREE.Vector3(this.home.cx, 0, this.home.cz).sub(this.pos).multiplyScalar(-1).add(this.pos);
      }
    }
    const surf = ctx.surfaceAt(this.pos.x, this.pos.z);
    desiredY = Math.min(desiredY, surf - (sp === 3 ? 0.9 : 0.6));
    const g0 = ctx.groundAt(this.pos.x, this.pos.z);
    desiredY = Math.max(desiredY, g0 + 0.8);
    // steering
    const wantYaw = Math.atan2(-(target.z - this.pos.z), target.x - this.pos.x);
    let dy = wantYaw - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    const turn = (sp === 3 ? 0.35 : this.state === 'chase' ? 2.2 : 0.9) * dt;
    const dYaw = Math.max(-turn, Math.min(turn, dy));
    this.yaw += dYaw;
    const climb = Math.max(-1.5, Math.min(1.5, (desiredY - this.pos.y)));
    this.pitch += (Math.atan2(climb, 6) - this.pitch) * Math.min(1, dt * 2);
    this.roll += (-dYaw / Math.max(dt, 1e-3) * 0.25 - this.roll) * Math.min(1, dt * 3);
    const fwd = new THREE.Vector3(Math.cos(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.sin(this.yaw) * Math.cos(this.pitch));
    this.pos.addScaledVector(fwd, speed * dt);
    this.pos.y += (desiredY - this.pos.y) * Math.min(1, dt * 0.8);
    // animate
    this.jaw = Math.max(0, this.jaw - dt * 2.2);
    this.u.uJaw.value = this.jaw * 0.9 + (this.state === 'chase' && distP < 10 ? 0.25 : 0) + (REAL_SP.has(sp) && realGeo.src ? 0 : sp === 3 ? 0.12 : 0.22);
    this.u.uAmp.value = this.state === 'chase' ? 1.35 : 1.0;
    this.u.uT.value += dt * (speed / SPECIES_SPEED[sp]) * (this.state === 'chase' ? 1.4 : 1);
    this.group.position.copy(this.pos);
    this.group.rotation.set(this.roll, this.yaw, this.pitch);
  }
}

export class SharkSchool {
  sharks: Shark[] = [];
  group = new THREE.Group();
  constructor(defs: IslandDef[], mobile: boolean) {
    this.group.name = 'sharks';
    let seed = 6551;
    for (const d of defs) {
      const r = mulberry32(d.seed * 3 + 11);
      // species mix by island: blacktip schools, hammerhead pairs, lone great whites / bulls, an occasional whale shark
      const plan: number[] = [];
      const roll = r();
      if (d.idx === 0) plan.push(0, 2, 2, 2, 3); // home island: one great white + a blacktip school + a gentle whale shark
      else if (roll < 0.25) plan.push(2, 2, 2, 2);
      else if (roll < 0.45) plan.push(1, 1);
      else if (roll < 0.65) plan.push(0, 4);
      else if (roll < 0.8) plan.push(4, 4, 2);
      else plan.push(3, 1);
      const n = mobile ? Math.ceil(plan.length / 2) : plan.length;
      for (let i = 0; i < n; i++) {
        const s = new Shark(plan[i], r() < 0.5 ? 0 : 1, d, seed++);
        this.sharks.push(s);
        this.group.add(s.group);
      }
    }
  }
  update(dt: number, t: number, ctx: SharkCtx, cam: THREE.Vector3) {
    for (const s of this.sharks) {
      const d = s.pos.distanceTo(cam);
      const near = d < 260;
      s.group.visible = near;
      if (near) s.setDetail(d);
      if (near || Math.random() < 0.08) s.update(near ? dt : dt * 12, t, ctx);
    }
  }
  nearestDistance(p: THREE.Vector3) { let b = 1e9, who: Shark | null = null; for (const s of this.sharks) { const d = s.pos.distanceTo(p); if (d < b) { b = d; who = s; } } return { d: b, shark: who }; }
}

/** standalone shark for the turnaround viewer (shark-view.html): hi LOD, mouth slightly open */
export function previewShark(sp: number, jaw = 0.35) {
  const sh = new Shark(sp, 1, { cx: 0, cz: 0, R: 10, idx: 0 } as unknown as IslandDef, 7 + sp);
  sh.setDetail(0); sh.mesh.visible = false;
  if (sh.meshHi) sh.meshHi.scale.setScalar(1);
  sh.u.uJaw.value = jaw; sh.u.uAmp.value = 0.0; (sh.mesh.material as THREE.Material).transparent = false;
  return sh;
}
