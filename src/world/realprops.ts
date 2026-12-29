// Realistic procedural minerals & fungi: faceted quartz / amethyst clusters on a rock matrix (physically based
// transmission + refraction), irregular glacial ice shards, and wild mushroom clusters with gills.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Noise, mulberry32 } from '../core/noise';
import { prep, srgb, lerp3, RGB } from './propgeo';
import { A } from './assets';

const N = new Noise(4711);
const ni = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);

/** hexagonal quartz prism with an irregular 6-facet pyramidal termination (flat-shaded facets) */
function quartzPoint(r: number, h: number, rnd: () => number) {
  const pos: number[] = [];
  const k = 6, rs: number[] = [];
  for (let i = 0; i < k; i++) rs.push(r * (0.82 + rnd() * 0.36));
  const ring = (y: number, s: number) => rs.map((ri, i) => { const a = i / k * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * ri * s, y, Math.sin(a) * ri * s); });
  const b = ring(-0.15 * h, 0.96), m1 = ring(h * 0.5, 1.0), t = ring(h, 0.985);
  const apex = new THREE.Vector3((rnd() - 0.5) * r * 0.5, h + r * (1.5 + rnd() * 0.7), (rnd() - 0.5) * r * 0.5);
  const tri = (a: THREE.Vector3, bb: THREE.Vector3, c: THREE.Vector3) => pos.push(a.x, a.y, a.z, bb.x, bb.y, bb.z, c.x, c.y, c.z);
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    tri(b[i], m1[j], b[j]); tri(b[i], m1[i], m1[j]);
    tri(m1[i], t[j], m1[j]); tri(m1[i], t[i], t[j]);
    tri(t[i], apex, t[j]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals(); // non-indexed -> faceted
  return g;
}

/** rough rock matrix the crystals grow out of */
function matrixRock(rad: number, seed: number, detail = 5) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(rad, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const d = N.fbm3(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6 - seed, 5);
    const ridged = 1 - Math.abs(N.n3(v.x * 5 + seed, v.y * 5, v.z * 5));
    v.multiplyScalar(1 + d * 0.45 + ridged * 0.06); v.y = v.y * 0.5;
    P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return ni(g);
}

/** a druse: groups[0] = rock matrix (opaque), groups[1] = crystal points (transmissive) */
export function crystalClusterGeo(lod = 0) {
  const rnd = mulberry32(1337);
  const rock = prep(matrixRock(0.85, 3, lod ? 3 : 5), (p, n) => {
    const s = N.fbm3(p.x * 4, p.y * 4, p.z * 4, 3);
    const c = lerp3(srgb('#3b3733'), srgb('#7a7268'), Math.max(0, Math.min(1, 0.5 + s * 0.9 + n.y * 0.15)));
    return c;
  });
  const pts: THREE.BufferGeometry[] = [];
  const n = lod ? 8 : 22;
  for (let i = 0; i < n; i++) {
    const big = i < 3;
    const r = big ? 0.16 + rnd() * 0.08 : 0.05 + rnd() * 0.08;
    const h = big ? 1.1 + rnd() * 0.9 : 0.3 + rnd() * 0.6;
    const g = quartzPoint(r, h, rnd);
    const tilt = big ? rnd() * 0.35 : 0.3 + rnd() * 0.8, a = rnd() * Math.PI * 2;
    g.rotateZ(tilt); g.rotateY(a);
    const rr = big ? rnd() * 0.25 : 0.15 + rnd() * 0.55;
    g.translate(Math.cos(a + 1.57) * rr, 0.12, Math.sin(a + 1.57) * rr);
    // milky base -> clear tip (vertex colour drives absorption tint)
    pts.push(prep(g, (p) => lerp3([0.78, 0.76, 0.8], [1, 1, 1], Math.min(1, Math.max(0, p.y / 1.2)))));
  }
  const crystals = mergeGeometries(pts, false)!;
  const out = mergeGeometries([rock, crystals], true)!;
  out.computeBoundingSphere();
  return out;
}

/** shared material pair for crystal clusters: rock ignores the per-island instance tint */
export function crystalMaterials(): THREE.Material[] {
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  rock.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)\nvColor.xyz = vec3(1.0);\n#endif\n#ifdef USE_COLOR\nvColor.xyz *= color.xyz;\n#endif');
  };
  rock.customProgramCacheKey = () => 'crystal-rock';
  const gem = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: 0.04, metalness: 0, transmission: 0.92, ior: 1.544, thickness: 0.35,
    attenuationDistance: 0.6, attenuationColor: new THREE.Color('#ffffff'), specularIntensity: 1, clearcoat: 0.3, clearcoatRoughness: 0.05,
    envMapIntensity: 1.6, dispersion: 0.25,
  });
  return [rock, gem];
}

/** glacial ice: irregular shards, refractive, faintly blue */
export function iceShardGeo(lod = 0) {
  const rnd = mulberry32(99);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < (lod ? 3 : 7); i++) {
    const h = 1.2 + rnd() * 2.6, r = 0.25 + rnd() * 0.35;
    let g: THREE.BufferGeometry = new THREE.CylinderGeometry(0.02, r, h, 7, 6);
    g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
    const P = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
    for (let j = 0; j < P.count; j++) { v.fromBufferAttribute(P, j); const d = N.n3(v.x * 3 + i, v.y * 2, v.z * 3); v.x *= 1 + d * 0.35; v.z *= 1 + d * 0.35; P.setXYZ(j, v.x + d * 0.05, v.y, v.z); }
    g = ni(g); g.computeVertexNormals(); g.translate(0, h / 2 - 0.1, 0);
    g.rotateZ((rnd() - 0.5) * 0.7); g.rotateX((rnd() - 0.5) * 0.7);
    g.translate((rnd() - 0.5) * 1.3, 0, (rnd() - 0.5) * 1.3);
    parts.push(prep(g, (p) => lerp3(srgb('#bcd8e8'), [1, 1, 1], Math.min(1, p.y / 3))));
  }
  const out = mergeGeometries(parts, false)!; out.computeBoundingSphere(); return out;
}
export function iceMaterial() {
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, transmission: 0.85, ior: 1.31, thickness: 0.8, attenuationColor: new THREE.Color('#8fc6e6'), attenuationDistance: 1.4, envMapIntensity: 1.4 });
}

/** lathe helper (non-indexed, smooth normals computed before un-indexing) */
function lathe(pts: [number, number][], seg: number) {
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  g.computeVertexNormals();
  return g;
}

/** one wild mushroom (cap + gills + stem with bulbous base), height ~h */
function mushroom(h: number, capR: number, rnd: () => number, cols: { cap: RGB; capDark: RGB; rim: RGB; stem: RGB; gill: RGB }) {
  const parts: THREE.BufferGeometry[] = [];
  const lean = (rnd() - 0.5) * 0.35;
  // stem: tapered, slight bulb at the base
  const sp: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; sp.push([capR * (0.2 + 0.1 * Math.exp(-t * 6) * 1.6 - 0.04 * t), t * h]); }
  sp.unshift([0.0001, 0]); sp.push([0.0001, h]);
  const stem = lathe(sp, 18);
  { const P = stem.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const y = P.getY(i); P.setX(i, P.getX(i) + lean * y * y / h); } stem.computeVertexNormals(); }
  parts.push(prep(ni(stem), (p) => { const f = N.n3(p.x * 40, p.y * 6, p.z * 40) * 0.12; return lerp3(lerp3(cols.stem, [0.55, 0.48, 0.38], Math.max(0, 0.25 - p.y / h) * 2), [0, 0, 0], f); }));
  // cap: domed, rim curls in slightly
  const cp: [number, number][] = [];
  const dome = 0.42 + rnd() * 0.25;
  for (let i = 0; i <= 16; i++) { const t = i / 16, a = t * Math.PI / 2; cp.push([Math.sin(a) * capR * (1 - 0.06 * Math.pow(t, 6)), Math.cos(a) * capR * dome - Math.pow(t, 8) * capR * 0.12]); }
  cp.push([capR * 0.93, -capR * 0.1]);
  const cap = lathe(cp.map(([x, y]) => [Math.max(x, 0.0001), y]) as [number, number][], 40);
  { const P = cap.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const d = N.n3(v.x * 9, v.y * 9, v.z * 9) * capR * 0.05; P.setXYZ(i, v.x * (1 + d), v.y + d, v.z * (1 + d)); } cap.computeVertexNormals(); }
  cap.translate(lean * h, h, 0);
  parts.push(prep(ni(cap), (p) => {
    const rr = Math.hypot(p.x - lean * h, p.z) / capR;
    const mott = N.fbm3(p.x * 14, p.y * 14, p.z * 14, 3);
    let c = lerp3(cols.capDark, cols.cap, Math.min(1, rr * 1.2));
    c = lerp3(c, cols.rim, Math.max(0, rr - 0.82) * 4);
    return lerp3(c, [c[0] * 0.7, c[1] * 0.65, c[2] * 0.6], Math.max(0, Math.min(1, 0.5 + mott)));
  }));
  // gills: thin radial blades under the cap
  const gp: number[] = [];
  const ng = 56;
  for (let i = 0; i < ng; i++) {
    const a = i / ng * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const r0 = capR * 0.24, r1 = capR * (i % 2 ? 0.9 : 0.7 + 0.2 * ((i >> 1) % 2));
    const y0 = h - capR * 0.02, y1 = h - capR * 0.11, yb = h - capR * 0.02;
    const A = [lean * h + ca * r0, y0, sa * r0], B = [lean * h + ca * r1, yb - capR * 0.06, sa * r1], C = [lean * h + ca * (r0 + r1) * 0.5, y1, sa * (r0 + r1) * 0.5];
    gp.push(...A, ...B, ...C, ...A, ...C, ...B);
  }
  const gills = new THREE.BufferGeometry(); gills.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gills.computeVertexNormals();
  parts.push(prep(gills, () => cols.gill));
  return mergeGeometries(parts, false)!;
}

export function mushroomClusterGeo() {
  const rnd = mulberry32(2024);
  const cols = { cap: srgb('#9a6a3e'), capDark: srgb('#4a2e1a'), rim: srgb('#c9a57a'), stem: srgb('#e4dccb'), gill: srgb('#d8c9ae') };
  const parts: THREE.BufferGeometry[] = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const s = i === 0 ? 1 : 0.4 + rnd() * 0.5;
    const m = mushroom(0.42 * s, 0.26 * s, rnd, cols);
    m.rotateY(rnd() * 6.28);
    if (i) { const a = rnd() * 6.28, d = 0.18 + rnd() * 0.22; m.translate(Math.cos(a) * d, 0, Math.sin(a) * d); }
    parts.push(m);
  }
  const out = mergeGeometries(parts, false)!; out.computeBoundingSphere(); return out;
}

/** adds an object-space triplanar photo-texture detail layer (albedo modulation + bump from the texture's
 *  luminance) to any lit material. Used on reef life so procedural corals read as real porous skeletons. */
export function triDetail<T extends THREE.Material>(m: T, tex: string, scale: number, strength = 1): T {
  const t = A.pbr[tex]; if (!t) return m;
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uTriMap = { value: t.map };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTriP; varying vec3 vTriN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriP = position; vTriN = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uTriMap; varying vec3 vTriP; varying vec3 vTriN;\nvec3 triTex(vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-4); return texture2D(uTriMap, p.zy).rgb * w.x + texture2D(uTriMap, p.xz).rgb * w.y + texture2D(uTriMap, p.xy).rgb * w.z; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 tp = vTriP * ${scale.toFixed(3)};
  vec3 tc = triTex(tp, normalize(vTriN));
  float lum = dot(tc, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb *= mix(vec3(1.0), tc / max(0.18, lum) * lum * 2.1, ${strength.toFixed(2)});
}`);
  };
  const pk = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (pk ? pk() : '') + 'tri-' + tex + scale + strength;
  return m;
}
