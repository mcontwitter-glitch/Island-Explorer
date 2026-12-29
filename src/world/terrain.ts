import * as THREE from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { IslandDef, WORLD_HALF, Biome } from './islandgen';
import { WorkerPool } from './workers';
import { Physics } from '../core/physics';
import { CAUSTIC_GLSL } from '../core/textures';
import { GFX } from '../core/quality';

const BIOME_ID: Record<Biome, number> = { Mountain: 0, Frozen: 1, Desert: 2, Slime: 3, Lava: 4, Diamond: 5 };

export const terrainUniforms = {
  uTime: { value: 0 },
  uNoise: { value: null as THREE.Texture | null },
};

export function makeTerrainMaterial(biome: Biome, detail = true): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  const biomeId = BIOME_ID[biome];
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = terrainUniforms.uTime;
    sh.uniforms.uNoise = terrainUniforms.uNoise;
    sh.uniforms.uBiome = { value: biomeId };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMat;\nvarying vec4 vMat;\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat = aMat;\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uNoise; uniform float uTime; uniform float uBiome;
varying vec4 vMat; varying vec3 vWPos;
${CAUSTIC_GLSL}
vec4 tri(vec3 p, vec3 w, float s) { return texture2D(uNoise, p.zy * s) * w.x + texture2D(uNoise, p.xz * s) * w.y + texture2D(uNoise, p.xy * s) * w.z; }
`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 wp = vWPos;
float viewDist = length(vViewPosition);
float detailFade = 1.0 - smoothstep(35.0, 170.0, viewDist);
vec3 gN = normalize(cross(dFdx(wp), dFdy(wp)));
vec3 tw = pow(abs(gN), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
float rockW = vMat.x, grassW = vMat.y, sandW = vMat.z, spW = vMat.w;
vec4 nA = texture2D(uNoise, wp.xz * 0.021);
vec4 nB = texture2D(uNoise, wp.xz * 0.13);
vec4 nC = texture2D(uNoise, wp.xz * 0.71);
vec4 rT = tri(wp, tw, 0.09);
vec4 rF = tri(wp, tw, 0.47);
float strata = sin(wp.y * 3.1 + rT.r * 7.0 + rT.g * 3.0);
float crack = smoothstep(0.42, 0.36, rF.g) * smoothstep(0.30, 0.38, rF.g);
float dh = 0.0;
dh += rockW * (rT.g * 1.2 + rF.b * 0.6 + strata * 0.22 - crack * 0.6);
dh += grassW * (nB.r * 0.5 + nB.g * 0.3 + nC.b * 0.12 * detailFade);
float ripple = sin(dot(wp.xz, vec2(0.9, 0.45)) * 3.2 + nB.r * 7.0);
dh += sandW * (ripple * 0.1 + nB.g * 0.12);
// colour detail
vec3 c = diffuseColor.rgb;
c *= mix(1.0, 0.8 + 0.36 * rT.g + 0.1 * strata, rockW);
c *= mix(1.0, 1.0 - crack * 0.25, rockW * detailFade);
float tip = smoothstep(0.5, 0.8, nB.g * 0.7 + nC.g * 0.3);
c = mix(c, c * mix(vec3(1.0), vec3(1.18, 1.12, 0.78), tip), grassW * 0.7);
c *= mix(1.0, 0.86 + 0.24 * nB.r + 0.04 * nC.r * detailFade, grassW);
c *= mix(1.0, 0.9 + 0.12 * nB.b + 0.05 * ripple, sandW);
c *= 0.92 + 0.16 * nA.r;
// painterly macro variation: broad warm/cool hue drifts across meadows
vec4 nM = texture2D(uNoise, wp.xz * 0.0045 + 0.3);
c = mix(c, c * mix(vec3(0.84, 1.03, 1.0), vec3(1.14, 1.05, 0.74), smoothstep(0.25, 0.75, nM.g)), grassW * 0.6);
// soft moss caps on the tops of rocky ledges
float mossOK = (uBiome < 0.5 || (uBiome > 2.5 && uBiome < 3.5)) ? 1.0 : 0.0;
float moss = mossOK * rockW * smoothstep(0.55, 0.85, gN.y + (nB.g - 0.5) * 0.45) * (1.0 - spW) * step(0.6, wp.y);
c = mix(c, vec3(0.13, 0.27, 0.05) * (0.8 + 0.5 * nB.r), moss * 0.85);
float wet = smoothstep(0.9, 0.15, wp.y + nB.r * 0.3) * smoothstep(-0.3, 0.05, wp.y);
c *= mix(1.0, 0.68, wet * (1.0 - spW));
// biome specials
float glow = 0.0; vec3 glowCol = vec3(0.0); float rough = -1.0;
if (uBiome < 0.5 || (uBiome > 0.5 && uBiome < 1.5)) { // snow / ice
  float sparkle = step(0.93, texture2D(uNoise, wp.xz * 3.1 + vViewPosition.xy * 0.02).a) * spW * detailFade;
  glow = sparkle * 0.9; glowCol = vec3(0.9, 0.95, 1.0);
  if (uBiome > 0.5) { c = mix(c, c * vec3(0.78, 0.95, 1.12), rockW * 0.6); rough = mix(0.9, 0.3, rockW); }
}
if (uBiome > 2.5 && uBiome < 3.5) { // slime pools: glossy, slowly flowing
  float flow = texture2D(uNoise, wp.xz * 0.08 + vec2(uTime * 0.01, uTime * 0.007)).g;
  c = mix(c, c * (0.85 + 0.4 * flow), spW);
  rough = mix(0.92, 0.3, spW);
  glow = spW * (0.32 + 0.22 * flow); glowCol = vec3(0.45, 0.95, 0.08);
}
if (uBiome > 3.5 && uBiome < 4.5) { // lava: dark crust cells over glowing seams
  float crust = smoothstep(0.42, 0.62, texture2D(uNoise, wp.xz * 0.11 + vec2(uTime * 0.004, 0.0)).b + texture2D(uNoise, wp.xz * 0.5).g * 0.3);
  float pulse = 0.75 + 0.25 * sin(uTime * 1.3 + nA.r * 9.0);
  c = mix(c, vec3(0.05, 0.03, 0.02), spW * crust * 0.9);
  glow = spW * (1.0 - crust * 0.9) * 5.0 * pulse + rockW * crack * 0.25 * pulse * (1.0 - spW);
  glowCol = vec3(1.0, 0.32, 0.05);
}
if (uBiome > 4.5) { // diamond: crystal veins glint
  float vein = smoothstep(0.62, 0.7, rT.b) * max(spW, rockW * 0.5);
  c = mix(c, vec3(0.95, 0.85, 1.0), vein * 0.6);
  glow = vein * 0.35 * (0.6 + 0.4 * sin(uTime * 2.0 + wp.x)); glowCol = vec3(0.85, 0.7, 1.0);
  rough = mix(0.85, 0.3, vein);
}
// underwater: caustics + absorption
if (wp.y < 0.0) {
  float depth = -wp.y;
  float ca = causticPattern(wp.xz * 0.45, uTime * 1.2);
  c *= 1.0 + ca * 1.4 * exp(-depth * 0.09) * smoothstep(0.0, 0.6, depth);
}
diffuseColor.rgb = c;
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.32, wet);
if (rough >= 0.0) roughnessFactor = rough;
`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 vp = -vViewPosition;
  vec3 dpdx = dFdx(vp), dpdy = dFdy(vp);
  float dhx = dFdx(dh), dhy = dFdy(dh);
  vec3 r1 = cross(dpdy, normal), r2 = cross(normal, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
  normal = normalize(abs(det) * normal - grad * 0.26 * detailFade + normal * 1e-7);
}
`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glowCol * glow;');
  };
  m.customProgramCacheKey = () => 'terrain-v4' + (detail ? 'd' : '');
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

export function gridGeometry(r: { x0: number; z0: number; size: number; n: number; Y: Float32Array; N: Int8Array; C: Float32Array; M?: Uint8Array }) {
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
    this.islands = defs.map(def => ({ def, mat: makeTerrainMaterial(def.biome), land: [null, null, null], level: -1, pending: new Set(), skirt: null, collider: null, colliderLevel: 9, lastUsed0: 0 }));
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
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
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
