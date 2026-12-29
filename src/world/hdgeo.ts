// High-detail stylised vegetation, rocks and reef life (v2 graphics).
// Smooth high-triangle silhouettes: tube trunks with root flare, cohesive puffy foliage built from
// displaced spheres wrapped in alpha-tested leaf cards, dense grass clumps, tall kelp, branching corals.
// Every geometry carries position / normal / color / sway / uv and (for trees) two groups:
// group 0 = solid (bark, inner foliage volume), group 1 = leaf cards.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Noise, mulberry32 } from '../core/noise';
import { srgb, lerp3, RGB } from './propgeo';
import { GFX } from '../core/quality';

const N = new Noise(1717);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** finalise: non-indexed, attributes position/normal/color/sway/uv */
function fin(g: THREE.BufferGeometry, col: (p: THREE.Vector3, n: THREE.Vector3, i: number) => RGB, sway: (p: THREE.Vector3) => number = () => 0, uvFixed: [number, number] | null = [0.015, 0.015]) {
  if (!g.attributes.normal) g.computeVertexNormals();
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  const P = g.attributes.position, Nn = g.attributes.normal, n = P.count;
  const C = new Float32Array(n * 3), S = new Float32Array(n);
  const p = V(), nn = V();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i); nn.fromBufferAttribute(Nn, i);
    const c = col(p, nn, i); C[i * 3] = c[0]; C[i * 3 + 1] = c[1]; C[i * 3 + 2] = c[2];
    S[i] = sway(p);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('sway', new THREE.BufferAttribute(S, 1));
  if (uvFixed || !g.attributes.uv) { const U = new Float32Array(n * 2); for (let i = 0; i < n; i++) { U[i * 2] = uvFixed ? uvFixed[0] : 0.5; U[i * 2 + 1] = uvFixed ? uvFixed[1] : 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); }
  return g;
}
function mergeAll(parts: THREE.BufferGeometry[]) { const g = mergeGeometries(parts, false)!; return g; }
/** two-group geometry: solids then cards */
function twoGroups(solid: THREE.BufferGeometry[], cards: THREE.BufferGeometry[]) {
  const g = mergeGeometries([mergeAll(solid), mergeAll(cards)], true)!;
  g.computeBoundingSphere();
  return g;
}

/** smooth tube along a curve; rad(t, angle) gives the radius */
export function tube(pts: THREE.Vector3[], rad: (t: number, a: number) => number, radial: number, along: number) {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const fr = curve.computeFrenetFrames(along, false);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= along; i++) {
    const t = i / along, c = curve.getPointAt(t), nn = fr.normals[i], bb = fr.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2, r = rad(t, a);
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(c.x + (nn.x * ca + bb.x * sa) * r, c.y + (nn.y * ca + bb.y * sa) * r, c.z + (nn.z * ca + bb.z * sa) * r);
    }
  }
  for (let i = 0; i < along; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = a + radial, d = b + radial;
    idx.push(a, b, c, b, d, c);
  }
  // cap the tip
  const tip = curve.getPointAt(1), ti = pos.length / 3; pos.push(tip.x, tip.y, tip.z);
  for (let j = 0; j < radial; j++) idx.push(along * radial + j, along * radial + ((j + 1) % radial), ti);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** displaced smooth sphere, normals bent toward a centre for soft "puffy" shading */
function puff(r: number, det: number, seed: number, amp: number, center: THREE.Vector3 | null, bend: number, squash = 0.85) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, det);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = V();
  const f = 1.3 / r;
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const u = v.clone().normalize();
    const d = N.fbm3(u.x * 1.6 + seed, u.y * 1.6, u.z * 1.6 - seed, 3) * amp + N.n3(v.x * f * 2.2 + seed, v.y * f * 2.2, v.z * f * 2.2) * amp * 0.35;
    v.multiplyScalar(1 + d); if (v.y < 0) v.y *= squash;
    P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return { g, center, bend };
}
function bendNormals(g: THREE.BufferGeometry, c: THREE.Vector3, k: number) {
  const P = g.attributes.position, Nn = g.attributes.normal as THREE.BufferAttribute, p = V(), n = V(), d = V();
  for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); n.fromBufferAttribute(Nn, i); d.subVectors(p, c).normalize(); n.lerp(d, k).normalize(); Nn.setXYZ(i, n.x, n.y, n.z); }
}

/** leaf cards scattered over a sphere shell; normals = sphere normals for soft lighting */
function leafCards(c: THREE.Vector3, R: number, n: number, size: number, rnd: () => number, out: THREE.BufferGeometry[], col: (p: THREE.Vector3, top: number, ao: number) => RGB, sway: (p: THREE.Vector3) => number, droop = 0.25) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (let i = 0; i < n; i++) {
    // fibonacci-ish distribution with jitter, biased away from the bottom
    const y = 1 - 1.75 * ((i + rnd() * 0.8) / n);
    const rr = Math.sqrt(Math.max(0, 1 - y * y)), th = i * 2.399963 + rnd() * 0.6;
    const dir = V(Math.cos(th) * rr, y, Math.sin(th) * rr).normalize();
    const p = c.clone().addScaledVector(dir, R * (0.78 + rnd() * 0.3));
    const s = size * (0.75 + rnd() * 0.5);
    // card plane: roughly tangent to the sphere, tilted outward and drooping
    const up = V(0, 1, 0); let t1 = up.clone().cross(dir); if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0); t1.normalize();
    let t2 = dir.clone().cross(t1).normalize();
    const roll = rnd() * Math.PI * 2; const cr = Math.cos(roll), sr = Math.sin(roll);
    const a = t1.clone().multiplyScalar(cr).addScaledVector(t2, sr), b = t1.clone().multiplyScalar(-sr).addScaledVector(t2, cr);
    // lift the card off the tangent plane so it reads as a 3D tuft
    b.addScaledVector(dir, 0.55).normalize(); b.y -= droop * 0.3;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const q = corners.map(([u, w]) => p.clone().addScaledVector(a, u * s * 0.5).addScaledVector(b, w * s * 0.5));
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const qq = q[k]; pos.push(qq.x, qq.y, qq.z);
      const nn = qq.clone().sub(c).normalize(); nor.push(nn.x, nn.y, nn.z);
      uv.push(0.08 + 0.92 * (corners[k][0] + 1) / 2, 0.08 + 0.92 * (corners[k][1] + 1) / 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.push(fin(g, (p) => { const top = THREE.MathUtils.clamp((p.y - c.y) / R * 0.5 + 0.5, 0, 1); const ao = THREE.MathUtils.clamp(p.distanceTo(c) / (R * 1.05), 0, 1); return col(p, top, ao); }, sway, null));
}

export type TreePalette = 'green' | 'slime' | 'blossom' | 'autumn';
const LEAF: Record<TreePalette, [string, string, string]> = {
  green: ['#1f4a14', '#4f8f26', '#a8d24a'],
  slime: ['#2f6a0c', '#6cc21c', '#d8ff6a'],
  blossom: ['#a8507e', '#ec9cc6', '#ffe6f4'],
  autumn: ['#6a2a0c', '#d46a1c', '#ffc04a'],
};
const BARK: Record<TreePalette, [string, string]> = { green: ['#3e2a1c', '#7a5a3e'], slime: ['#33261a', '#6a5236'], blossom: ['#4a3a36', '#9a8a84'], autumn: ['#3a2618', '#76563a'] };

/** broad-leaf tree: thick twisting trunk with root flare, curving limbs, big cohesive canopy */
export function broadleafGeo(lod = 0, palette: TreePalette = 'green', seed = 3) {
  const rnd = mulberry32(seed * 977 + palette.length);
  const t = GFX.t, hi = lod === 0;
  const solid: THREE.BufferGeometry[] = [], cards: THREE.BufferGeometry[] = [];
  const [b0, b1] = BARK[palette].map(srgb) as [RGB, RGB];
  const [l0, l1, l2] = LEAF[palette].map(srgb) as [RGB, RGB, RGB];
  const sway = (p: THREE.Vector3) => Math.min(1, Math.max(0, p.y - 1.2) / 6.5);
  const barkCol = (p: THREE.Vector3) => { const s = N.n3(p.x * 5, p.y * 0.7, p.z * 5) * 0.5 + 0.5; const c = lerp3(b0, b1, s * 0.8 + 0.1); return lerp3(c, lerp3(b0, [0, 0, 0], 0.3), Math.max(0, 1 - p.y / 0.8) * 0.6); };
  // trunk
  const H = 4.2, tw = 0.6;
  const tp = [V(0, -0.4, 0), V(0.05, 0.8, 0.05), V(0.35 * tw, 2.0, -0.15), V(-0.1, 3.1, 0.25 * tw), V(0.2, H, 0)];
  const radial = hi ? [12, 18, 24][t] : 7, along = hi ? [14, 22, 30][t] : 6;
  solid.push(fin(tube(tp, (u, a) => {
    const flare = 1 + Math.pow(Math.max(0, 1 - u * 4.5), 2) * (1.1 + 0.5 * Math.sin(a * 5));
    const bark = hi ? 1 + 0.06 * Math.sin(a * 9 + u * 14) : 1;
    return (0.42 - u * 0.2) * flare * bark;
  }, radial, along), barkCol, sway));
  // limbs and foliage clumps at their ends
  const nLimb = hi ? 5 : 4;
  const ends: { p: THREE.Vector3; r: number }[] = [{ p: V(0.2, H + 1.3, 0), r: 2.0 }];
  for (let i = 0; i < nLimb; i++) {
    const a = (i / nLimb) * Math.PI * 2 + rnd() * 0.8, y0 = 2.4 + rnd() * 1.4, L = 1.8 + rnd() * 1.1;
    const dx = Math.cos(a), dz = Math.sin(a);
    const lp = [V(dx * 0.12, y0, dz * 0.12), V(dx * L * 0.45, y0 + 0.7, dz * L * 0.45), V(dx * L, y0 + 1.35 + rnd() * 0.5, dz * L)];
    if (hi || i < 3) solid.push(fin(tube(lp, (u) => 0.17 - u * 0.11, hi ? [8, 10, 12][t] : 5, hi ? [6, 9, 12][t] : 3), barkCol, sway));
    ends.push({ p: lp[2].clone().add(V(dx * 0.4, 0.6, dz * 0.4)), r: 1.25 + rnd() * 0.45 });
  }
  const det = hi ? [3, 4, 6][t] : 1;
  const nCard = hi ? [36, 64, 96][t] : 12;
  for (const e of ends) {
    const sub = hi ? 4 : 2;
    for (let k = 0; k <= sub; k++) {
      const c = k === 0 ? e.p.clone() : e.p.clone().add(V((rnd() - 0.5) * e.r * 1.2, (rnd() - 0.2) * e.r * 0.7, (rnd() - 0.5) * e.r * 1.2));
      const r = k === 0 ? e.r : e.r * (0.55 + rnd() * 0.25);
      const { g } = puff(r * 0.84, det, rnd() * 50, 0.16, null, 0);
      g.translate(c.x, c.y, c.z);
      bendNormals(g, e.p, 0.55);
      solid.push(fin(g, (p) => {
        const top = THREE.MathUtils.clamp((p.y - e.p.y) / e.r * 0.5 + 0.5, 0, 1), ao = THREE.MathUtils.clamp(p.distanceTo(e.p) / (e.r * 1.25), 0, 1);
        return lerp3(lerp3(lerp3(l0, [0, 0, 0], 0.25), l1, ao * 0.9), l2, top * top * ao * 0.55);
      }, sway));
    }
    leafCards(e.p, e.r * 1.0, nCard, e.r * 1.05, rnd, cards, (p, top, ao) => lerp3(lerp3(l0, l1, 0.35 + ao * 0.55), l2, top * top * 0.75), sway);
  }
  if (palette === 'slime' && hi) {
    // glossy slime drips hanging from the canopy (smooth teardrops)
    for (const e of ends) for (let q = 0; q < 2; q++) {
      const len = 0.35 + rnd() * 0.5, r = 0.08 + rnd() * 0.05;
      const prof: THREE.Vector2[] = [];
      for (let s = 0; s <= 12; s++) { const u = s / 12; prof.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(u, 0.7)) * r * (0.4 + u * 0.8), -u * (len + r))); }
      const dg = new THREE.LatheGeometry(prof, [8, 12, 16][t]);
      const da = rnd() * Math.PI * 2, dr = e.r * (0.3 + rnd() * 0.45);
      dg.translate(e.p.x + Math.cos(da) * dr, e.p.y - e.r * 0.62, e.p.z + Math.sin(da) * dr);
      solid.push(fin(dg, () => srgb('#b8ff3a'), sway));
    }
  }
  return twoGroups(solid, cards);
}

/** conifer: layered drooping skirts of needles around a straight trunk */
export function coniferGeo(lod = 0, snow = false) {
  const rnd = mulberry32(snow ? 71 : 37);
  const t = GFX.t, hi = lod === 0;
  const solid: THREE.BufferGeometry[] = [], cards: THREE.BufferGeometry[] = [];
  const bark = srgb('#4a3222'), dark = srgb(snow ? '#1d3a2a' : '#173a1e'), mid = srgb(snow ? '#2f5a40' : '#2e6a2c'), light = srgb(snow ? '#5a8a6a' : '#6aa040'), white = srgb('#f4f8fb');
  const sway = (p: THREE.Vector3) => p.y / 10;
  solid.push(fin(tube([V(0, -0.3, 0), V(0, 3, 0), V(0, 8.5, 0)], (u, a) => (0.34 - u * 0.28) * (1 + Math.max(0, 1 - u * 6) * 0.6 * (1 + 0.4 * Math.sin(a * 5))), hi ? [10, 14, 18][t] : 6, hi ? 10 : 3), () => bark, sway));
  const tiers = hi ? [6, 8, 10][t] : 4;
  const seg = hi ? [18, 28, 40][t] : 8, hs = hi ? [3, 5, 7][t] : 1;
  for (let i = 0; i < tiers; i++) {
    const f = i / (tiers - 1);
    const r = 2.5 - f * 2.05, y = 1.4 + f * 6.6, h = 2.5 - f * 0.9;
    const g = new THREE.ConeGeometry(r, h, seg, hs, true);
    const P = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k), yy = P.getY(k), z = P.getZ(k);
      const a = Math.atan2(z, x), rr = Math.hypot(x, z);
      const jag = 1 + (hi ? 0.14 * Math.sin(a * 11 + i * 1.7) + 0.08 * N.n2(a * 4 + i, yy * 2) : 0.05 * Math.sin(a * 5));
      const droop = (rr / r) ** 2 * 0.55;
      P.setXYZ(k, Math.cos(a) * rr * jag, yy + y + h / 2 - droop, Math.sin(a) * rr * jag);
    }
    g.computeVertexNormals();
    solid.push(fin(g, (p, n) => {
      const rr = Math.hypot(p.x, p.z) / (r + 0.01);
      let c = lerp3(dark, light, Math.min(1, rr * 0.7 + Math.max(0, n.y) * 0.3 + N.n3(p.x * 2, p.y * 2, p.z * 2) * 0.2));
      c = lerp3(c, srgb('#0a1c0e'), Math.max(0, 0.4 - rr * 0.6));
      if (snow && n.y > 0.2 && N.n3(p.x * 1.5, p.y, p.z * 1.5) > -0.3) c = lerp3(c, white, 0.85);
      return c;
    }, sway));
    // needle tufts along the skirt edge
    const nc = hi ? [10, 18, 26][t] : 4;
    const ring: THREE.BufferGeometry[] = [];
    leafCards(V(0, y + h * 0.05, 0), r * 0.8, nc, 0.9 + r * 0.25, rnd, ring, (p, top) => snow && top > 0.6 ? lerp3(mid, white, 0.6) : lerp3(dark, mid, 0.4 + top * 0.6), sway, 0.6);
    cards.push(...ring);
  }
  return twoGroups(solid, cards);
}

/** palm: segmented curved trunk, pinnate fronds of many leaflets, coconuts */
export function palmHDGeo(lod = 0) {
  const t = GFX.t, hi = lod === 0;
  const solid: THREE.BufferGeometry[] = [], cards: THREE.BufferGeometry[] = [];
  const H = 7.5, lean = 1.8;
  const curve = (u: number) => V(Math.sin(u * 1.4) * lean * u, u * H, 0);
  const pts = Array.from({ length: 8 }, (_, i) => curve(i / 7));
  solid.push(fin(tube(pts, (u, a) => (0.27 - u * 0.09) * (1 + (hi ? 0.07 * Math.pow(Math.abs(Math.sin(u * 46)), 6) : 0)) * (1 + Math.max(0, 1 - u * 8) * 0.5), hi ? [10, 16, 20][t] : 6, hi ? [40, 70, 90][t] : 6), (p) => {
    const ring = Math.abs(((p.y / H) * 23) % 1 - 0.5) * 2; return lerp3(srgb('#6a4a2e'), srgb('#b0946a'), ring * 0.8);
  }, p => p.y / H * 0.6));
  const top = curve(1);
  const fronds = hi ? 11 : 7;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * Math.PI * 2 + 0.3, L = 4.4 + (f % 3) * 0.3;
    const steps = hi ? [10, 16, 22][t] : 4;
    const pos: number[] = [], idx: number[] = [];
    const rachis = (u: number) => V(u * L, Math.sin(u * Math.PI * 0.55) * 0.9 - u * u * 2.3, 0);
    let vi = 0;
    for (let s = 0; s < steps; s++) {
      const u = (s + 0.5) / steps, c = rachis(u), w = Math.sin(Math.PI * Math.min(1, u * 1.1)) * 1.0 + 0.1;
      for (const side of [-1, 1]) {
        // a leaflet: thin tapered strip angled forward and down
        const tip = c.clone().add(V(0.35, -0.35 - w * 0.2, side * w));
        const base0 = c.clone().add(V(-0.06, 0, 0)), base1 = c.clone().add(V(0.12, 0, 0));
        const mid = c.clone().lerp(tip, 0.5).add(V(0, 0.08, 0));
        pos.push(base0.x, base0.y, base0.z, base1.x, base1.y, base1.z, mid.x - 0.05, mid.y, mid.z, mid.x + 0.1, mid.y, mid.z, tip.x, tip.y, tip.z);
        idx.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2, vi + 2, vi + 3, vi + 4);
        vi += 5;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const Nn = g.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < Nn.count; i++) { if (Nn.getY(i) < 0) Nn.setXYZ(i, -Nn.getX(i), -Nn.getY(i), -Nn.getZ(i)); }
    g.rotateZ(0.15 - (f % 2) * 0.25); g.rotateY(ang); g.translate(top.x, top.y, top.z);
    solid.push(fin(g, (p) => lerp3(srgb('#2a6a1e'), srgb('#8cc046'), Math.min(1, Math.hypot(p.x - top.x, p.z - top.z) / 4.8)), p => 0.8 + Math.hypot(p.x - top.x, p.z - top.z) / 4));
    // rachis
    if (hi) solid.push(fin(tube(Array.from({ length: 5 }, (_, i) => rachis(i / 4)), (u) => 0.05 * (1 - u * 0.8), 5, 8).rotateZ(0.15 - (f % 2) * 0.25).rotateY(ang).translate(top.x, top.y, top.z), () => srgb('#5a7a2a'), () => 0.9));
  }
  for (let c = 0; c < 4; c++) { const g = new THREE.SphereGeometry(0.22, hi ? 16 : 6, hi ? 12 : 4); g.translate(top.x + Math.cos(c * 1.6) * 0.32, top.y - 0.35, Math.sin(c * 1.6) * 0.32); solid.push(fin(g, () => srgb('#5a3f1e'), () => 0.6)); }
  leafCards(top.clone().add(V(0, -0.1, 0)), 0.5, 4, 0.4, mulberry32(5), cards, () => srgb('#5a7a2a'), () => 0.7);
  return twoGroups(solid, cards);
}

/** rounded, smooth boulder; near-white so per-biome tint colours it; moss on top for green biomes */
export function rockHDGeo(seed = 1, lod = 0, flat = 0.62, moss = true) {
  const t = GFX.t;
  const det = lod ? 3 : [8, 14, 20][t];
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, det);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = V(), D = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const d = N.fbm3(v.x * 0.9 + seed, v.y * 0.9, v.z * 0.9 - seed, 4) * 0.38 + (0.5 - Math.abs(N.n3(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2))) * 0.08;
    D[i] = d;
    v.multiplyScalar(1 + d);
    v.y *= flat; if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.35;
    P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const nI = g.toNonIndexed(); const DD = new Float32Array(nI.attributes.position.count); const ix = g.index!.array;
  for (let i = 0; i < ix.length; i++) DD[i] = D[ix[i]];
  return fin(nI, (p, n, i) => {
    const dd = DD[i];
    let c = lerp3([0.92, 0.92, 0.92], [0.62, 0.61, 0.6], THREE.MathUtils.clamp(0.5 - dd * 1.8, 0, 1));
    c = lerp3(c, [0.38, 0.37, 0.36], Math.max(0, -dd * 2.6));
    if (moss) { const m = THREE.MathUtils.smoothstep(n.y + N.n3(p.x * 2.4, p.y * 2.4, p.z * 2.4) * 0.35, 0.55, 0.85); c = lerp3(c, [0.36, 0.62, 0.2], m * 0.8); }
    return c;
  });
}

/** dense leafy shrub (grayscale: tinted per biome) */
export function shrubGeo(lod = 0) {
  const rnd = mulberry32(611);
  const t = GFX.t, hi = lod === 0;
  const solid: THREE.BufferGeometry[] = [], cards: THREE.BufferGeometry[] = [];
  const sway = (p: THREE.Vector3) => Math.min(1, p.y * 0.8);
  const n = hi ? 4 : 2;
  for (let i = 0; i < n; i++) {
    const r = 0.55 + rnd() * 0.35, c = V((rnd() - 0.5) * 1.1, r * 0.55, (rnd() - 0.5) * 1.1);
    const { g } = puff(r * 0.72, hi ? [3, 4, 6][t] : 1, rnd() * 40, 0.18, null, 0, 0.6);
    g.translate(c.x, c.y, c.z); bendNormals(g, c, 0.5);
    solid.push(fin(g, (p) => { const top = THREE.MathUtils.clamp((p.y - c.y) / r * 0.5 + 0.5, 0, 1); return lerp3([0.38, 0.38, 0.38], [1.05, 1.05, 1.0], top * 0.8 + 0.1); }, sway));
    leafCards(c, r * 0.95, hi ? [26, 40, 56][t] : 8, r * 1.0, rnd, cards, (p, top, ao) => lerp3([0.45, 0.45, 0.45], [1.15, 1.15, 1.1], top * 0.6 + ao * 0.4), sway);
  }
  return twoGroups(solid, cards);
}

/** thick clump of curved grass blades; normals point up so it blends with the terrain */
export function grassClumpGeo() {
  const rnd = mulberry32(713);
  const blades = [16, 26, 36][GFX.t], S = [3, 4, 5][GFX.t];
  const pos: number[] = [], nor: number[] = [], col: number[] = [], sw: number[] = [], idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = rnd() * Math.PI * 2, rr = Math.sqrt(rnd()) * 0.55, h = 0.35 + rnd() * 0.55, w = 0.05 + rnd() * 0.035;
    const ox = Math.cos(a) * rr, oz = Math.sin(a) * rr, face = rnd() * Math.PI * 2, bend = 0.15 + rnd() * 0.35;
    const bx = Math.cos(face), bz = Math.sin(face);
    const base = pos.length / 3;
    for (let s = 0; s <= S; s++) {
      const tt = s / S, ww = w * (1 - Math.pow(tt, 1.4) * 0.95);
      const x = ox + bx * bend * tt * tt, z = oz + bz * bend * tt * tt, y = tt * h - bend * tt * tt * 0.25;
      const px = -bz * ww, pz = bx * ww;
      pos.push(x - px, y, z - pz, x + px, y, z + pz);
      for (let k = 0; k < 2; k++) { nor.push(bx * 0.25, 1, bz * 0.25); const c = 0.32 + 0.75 * Math.pow(tt, 0.9); col.push(c, c, c * 0.95); sw.push(tt * tt * (0.8 + h)); }
      if (s) { const q = base + (s - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.normalizeNormals();
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('sway', new THREE.Float32BufferAttribute(sw, 1));
  g.setIndex(idx);
  const ng = g.toNonIndexed(); ng.computeBoundingSphere();
  return ng;
}

/** tall giant kelp: stipe with many golden ribbon blades + gas bladders (unit height 10, scaled per instance) */
export function kelpHDGeo() {
  const t = GFX.t;
  const rnd = mulberry32(881);
  const parts: THREE.BufferGeometry[] = [];
  const H = 10;
  const sway = (p: THREE.Vector3) => p.y / H;
  const sp = [V(0, 0, 0), V(0.15, 3, 0.1), V(-0.1, 6.5, -0.1), V(0.1, H, 0.05)];
  parts.push(fin(tube(sp, (u) => 0.05 - u * 0.025, [4, 6, 8][t], [10, 20, 30][t]), () => srgb('#5a5418'), sway));
  const nb = [16, 28, 40][t], segs = [6, 10, 14][t];
  const curve = new THREE.CatmullRomCurve3(sp);
  for (let i = 0; i < nb; i++) {
    const u = 0.06 + (i / nb) * 0.92, c = curve.getPointAt(u), L = 1.1 + rnd() * 0.9, W = 0.14 + rnd() * 0.08, ang = i * 2.39996;
    const pos: number[] = [], idx: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const tt = s / segs, w = Math.sin(Math.PI * Math.min(1, tt * 1.05 + 0.04)) * W, wav = Math.sin(tt * 11 + i) * 0.06;
      const ruf = 1 + 0.22 * Math.sin(tt * 31 + i * 1.7), twist = tt * 1.3;
      const ex = Math.sin(twist) * w * 0.4, ez = Math.cos(twist) * w * ruf;
      const bx = tt * L * 0.55, by = tt * L * 0.75 - tt * tt * 0.2;
      pos.push(bx - ex, by + wav, -ez, bx + ex, by - wav, ez);
      if (s) { const q = (s - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.rotateY(ang); g.translate(c.x, c.y, c.z);
    parts.push(fin(g, (p) => lerp3(srgb('#2c4612'), srgb('#7f8c2c'), Math.min(1, Math.hypot(p.x - c.x, p.z - c.z) / 1.4 + N.n3(p.x * 3, p.y * 3, p.z * 3) * 0.2)), sway));
    if (i % 2 === 0) { const b = new THREE.SphereGeometry(0.07, 8, 6); b.scale(1, 1.4, 1); b.translate(c.x, c.y + 0.02, c.z); parts.push(fin(b, () => srgb('#76782a'), sway)); }
  }
  const g = mergeAll(parts); g.computeBoundingSphere(); return g;
}

/** branching coral with rounded tips (grayscale -> tinted) */
export function coralHDGeo(lod = 0) {
  const t = GFX.t, hi = lod === 0;
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(1013);
  const rs = hi ? [6, 8, 10][t] : 4;
  const branch = (base: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const end = base.clone().addScaledVector(dir, len);
    const mid = base.clone().lerp(end, 0.5).add(V((rnd() - 0.5) * 0.08, 0.03, (rnd() - 0.5) * 0.08));
    parts.push(fin(tube([base, mid, end], (u) => r * (1 - u * 0.25), rs, hi ? 4 : 2), (p) => lerp3([0.62, 0.62, 0.62], [1, 1, 1], Math.min(1, p.y / 1.1)), p => p.y));
    if (depth <= 0) { const tip = new THREE.SphereGeometry(r * 1.05, rs, Math.max(3, rs / 2)); tip.translate(end.x, end.y, end.z); parts.push(fin(tip, () => [1.15, 1.15, 1.15], () => 1)); return; }
    for (let i = 0; i < 2 + (rnd() < 0.45 ? 1 : 0); i++) {
      const nd = dir.clone().add(V(rnd() - 0.5, 0.3, rnd() - 0.5).multiplyScalar(1.3)).normalize();
      branch(end, nd, len * 0.78, r * 0.74, depth - 1);
    }
  };
  const lv = hi ? 3 : 1;
  for (let i = 0; i < (hi ? 4 : 3); i++) branch(V((rnd() - 0.5) * 0.4, -0.05, (rnd() - 0.5) * 0.4), V(rnd() - 0.5, 1.5, rnd() - 0.5).normalize(), 0.42 * (hi ? 1 : 1.6), 0.075 * (hi ? 1 : 1.3), lv);
  if (hi) {
    // tube sponges and anemones at the base
    for (let k = 0; k < 4; k++) {
      const a = rnd() * 6.28, rr = 0.35 + rnd() * 0.35, h = 0.35 + rnd() * 0.55;
      const prof = [new THREE.Vector2(0.07, 0), new THREE.Vector2(0.1, h * 0.5), new THREE.Vector2(0.11, h), new THREE.Vector2(0.075, h), new THREE.Vector2(0.07, h * 0.4)];
      const g = new THREE.LatheGeometry(prof, [10, 14, 18][t]); g.translate(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      parts.push(fin(g, (p) => lerp3([0.5, 0.42, 0.5], [1.05, 0.95, 1.1], p.y / 0.9), () => 0.2));
    }
    const ac = V(-0.35, 0, 0.3);
    for (let k = 0; k < [10, 18, 26][t]; k++) {
      const a = (k / 18) * 6.28, d = V(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize();
      parts.push(fin(tube([ac.clone(), ac.clone().addScaledVector(d, 0.15), ac.clone().addScaledVector(d, 0.3).add(V(0, 0.05, 0))], (u) => 0.025 * (1 - u * 0.6), 5, 3), () => [1.2, 1.05, 1.1], p => p.y * 2));
    }
  }
  const g = mergeAll(parts); g.computeBoundingSphere(); return g;
}

/** soft brain coral dome with meandering grooves */
export function brainHDGeo() {
  const t = GFX.t;
  let g: THREE.BufferGeometry = new THREE.SphereGeometry(0.6, [32, 56, 80][t], [14, 24, 36][t], 0, Math.PI * 2, 0, Math.PI * 0.55);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = V(), D = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const w = N.n3(v.x * 3, v.y * 3, v.z * 3) * 2.5;
    const groove = Math.abs(Math.sin((v.x + w * 0.3) * 18 + Math.sin(v.z * 9 + w) * 2));
    D[i] = groove; v.multiplyScalar(1 + groove * 0.05); P.setXYZ(i, v.x, v.y * 0.8, v.z);
  }
  g.computeVertexNormals();
  const ix = g.index!.array, nI = g.toNonIndexed();
  return fin(nI, (_p, _n, i) => lerp3([0.5, 0.5, 0.46], [1.05, 1.05, 1.0], D[ix[i]]));
}

/** a leaf-cluster alpha texture (white leaves on transparent) */
export function makeLeafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d')!;
  const rnd = mulberry32(4242);
  x.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 88;
    const cx = 128 + Math.cos(a) * r, cy = 128 + Math.sin(a) * r;
    const L = 26 + rnd() * 22, W = L * (0.38 + rnd() * 0.12), rot = a + (rnd() - 0.5) * 0.9;
    const g = 205 + rnd() * 50;
    x.save(); x.translate(cx, cy); x.rotate(rot);
    x.fillStyle = `rgb(${g},${g},${g})`;
    x.beginPath(); x.moveTo(-L / 2, 0); x.quadraticCurveTo(0, -W, L / 2, 0); x.quadraticCurveTo(0, W, -L / 2, 0); x.fill();
    x.strokeStyle = 'rgba(120,120,120,0.55)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(-L / 2, 0); x.lineTo(L / 2, 0); x.stroke();
    x.restore();
  }
  // opaque texel block used by the solid (non-card) parts so one depth material serves both groups
  x.fillStyle = '#ffffff'; x.fillRect(0, 236, 20, 20);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true;
  return t;
}
