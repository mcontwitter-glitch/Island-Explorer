// Procedural, vertex-coloured prop geometry: trees, rocks, crystals, reef life...
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Noise, mulberry32 } from '../core/noise';

const N = new Noise(909);
const ni = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
export type RGB = [number, number, number];
export const srgb = (h: string): RGB => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const lerp3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** normalise any geometry to non-indexed-free attributes: position, normal, color, sway */
export function prep(g: THREE.BufferGeometry, col: (p: THREE.Vector3, n: THREE.Vector3, i: number) => RGB, sway: (p: THREE.Vector3) => number = () => 0) {
  if (g.index) g = ni(g);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const P = g.attributes.position, Nn = g.attributes.normal, n = P.count;
  const C = new Float32Array(n * 3), S = new Float32Array(n);
  const p = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(P, i); nn.fromBufferAttribute(Nn, i);
    const c = col(p, nn, i); C[i * 3] = c[0]; C[i * 3 + 1] = c[1]; C[i * 3 + 2] = c[2];
    S[i] = sway(p);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('sway', new THREE.BufferAttribute(S, 1));
  return g;
}
export function merge(parts: THREE.BufferGeometry[]) { const g = mergeGeometries(parts, false)!; g.computeBoundingSphere(); return g; }

/** noise-displaced blob (sphere) */
export function blob(r: number, detail: number, amp: number, freq: number, seed: number, squash = 1) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const D = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const d = N.fbm3(v.x * freq + seed, v.y * freq, v.z * freq - seed, 4);
    D[i] = d;
    v.multiplyScalar(1 + d * amp); v.y *= squash;
    P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.setAttribute('disp', new THREE.BufferAttribute(D, 1));
  return g;
}
export function withDisp(g: THREE.BufferGeometry) { const d = g.attributes.disp; const ng = ni(g); return { g: ng, d: ng.attributes.disp as THREE.BufferAttribute }; }

function trunk(h: number, r0: number, r1: number, bend: number, seg = 8, hs = 6, seed = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, hs, true);
  g.translate(0, h / 2, 0);
  const P = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), t = y / h;
    const bark = 1 + N.n3(x * 6 + seed, y * 1.5, z * 6) * 0.12;
    P.setXYZ(i, x * bark + Math.sin(t * 2.4 + seed) * bend * t, y, z * bark + Math.cos(t * 1.9 + seed) * bend * 0.6 * t);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- trees
export function pineGeo(snow: boolean, lod = 0) {
  const bark = srgb('#5a3d28'), dark = srgb(snow ? '#24432f' : '#1d4526'), light = srgb(snow ? '#3d6a4a' : '#3f7a3c'), white = srgb('#f4f8fb');
  const parts: THREE.BufferGeometry[] = [];
  parts.push(prep(trunk(4.2, 0.3, 0.14, 0.1, lod ? 5 : 8, 3, 2), () => bark, p => p.y / 9));
  const tiers = lod ? 4 : 7;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = 2.3 - t * 1.85, y = 1.5 + t * 6.2, h = 2.6 - t * 0.9;
    const g = new THREE.ConeGeometry(r, h, lod ? 7 : 14, lod ? 1 : 3, true);
    const P = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < P.count; k++) {
      const x = P.getX(k), yy = P.getY(k), z = P.getZ(k);
      const a = Math.atan2(z, x), rr = Math.hypot(x, z);
      const jag = 1 + (lod ? 0 : 0.18 * Math.sin(a * 9 + i * 1.7) + 0.1 * N.n2(a * 3 + i, yy));
      const droop = rr / r * rr / r * 0.45;
      P.setXYZ(k, Math.cos(a) * rr * jag, yy + y + h / 2 - droop, Math.sin(a) * rr * jag);
    }
    g.computeVertexNormals();
    parts.push(prep(g, (p, n) => {
      const rr = Math.hypot(p.x, p.z) / (r + 0.01);
      let c = lerp3(dark, light, Math.min(1, rr * 0.9 + N.n3(p.x * 2, p.y * 2, p.z * 2) * 0.25));
      c = lerp3(c, srgb('#0e2414'), Math.max(0, 0.35 - rr * 0.5));
      if (snow && n.y > 0.25 && N.n3(p.x * 1.5, p.y, p.z * 1.5) > -0.35) c = lerp3(c, white, 0.85);
      return c;
    }, p => p.y / 9));
  }
  return merge(parts);
}

export function oakGeo(lod = 0, palette: 'green' | 'slime' | 'pastel' = 'green') {
  const bark = srgb(palette === 'pastel' ? '#e8e2dc' : palette === 'slime' ? '#4a3626' : '#5b4330');
  const parts: THREE.BufferGeometry[] = [];
  parts.push(prep(trunk(3.6, 0.42, 0.24, 0.35, lod ? 6 : 10, 4, 5), () => bark, p => p.y / 8));
  if (!lod) for (let b = 0; b < 3; b++) {
    const g = trunk(2.2, 0.16, 0.06, 0.1, 6, 2, b);
    g.rotateZ(0.9); g.rotateY(b * 2.1); g.translate(0, 2.8 + b * 0.25, 0);
    parts.push(prep(g, () => bark, p => p.y / 8));
  }
  const rnd = mulberry32(palette.length * 7 + 3);
  const leaf: Record<string, [RGB, RGB]> = { green: [srgb('#2e6a28'), srgb('#6aa63c')], slime: [srgb('#58b01a'), srgb('#b8f03a')], pastel: [srgb('#e3a6cf'), srgb('#fbe1f1')] };
  const [l0, l1] = leaf[palette];
  const blobs = lod ? 3 : 8;
  for (let i = 0; i < blobs; i++) {
    const a = rnd() * Math.PI * 2, rr = i === 0 ? 0 : 1.1 + rnd() * 1.1;
    const cy = 4.6 + rnd() * 1.4 + (i === 0 ? 0.6 : 0);
    const r = (i === 0 ? 2.1 : 1.25 + rnd() * 0.7) * (lod ? 1.15 : 1);
    const raw = blob(r, lod ? 1 : 2, 0.32, 1.2, i * 3.1);
    const { g, d } = withDisp(raw);
    g.translate(Math.cos(a) * rr, cy, Math.sin(a) * rr);
    let k = 0;
    parts.push(prep(g, (p, n) => {
      const dd = d.getX(k++);
      const top = n.y * 0.5 + 0.5;
      let c = lerp3(l0, l1, Math.min(1, top * 0.8 + dd * 0.9 + 0.1));
      c = lerp3(c, lerp3(l0, [0, 0, 0], 0.5), Math.max(0, -dd * 1.5));
      return c;
    }, p => Math.min(1, p.y / 7)));
    if (palette === 'slime' && !lod) {
      // dripping slime
      for (let q = 0; q < 4; q++) {
        const dg = new THREE.CapsuleGeometry(0.1 + rnd() * 0.08, 0.5 + rnd() * 0.9, 3, 6);
        const da = rnd() * Math.PI * 2, dr = r * (0.5 + rnd() * 0.4);
        dg.translate(Math.cos(a) * rr + Math.cos(da) * dr, cy - r * 0.75 - 0.3, Math.sin(a) * rr + Math.sin(da) * dr);
        parts.push(prep(dg, () => srgb('#a6f52a'), p => Math.min(1, p.y / 7)));
      }
    }
  }
  return merge(parts);
}

export function palmGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const segs = lod ? 4 : 10, H = 7.5, lean = 1.8;
  const curve = (t: number) => new THREE.Vector3(Math.sin(t * 1.4) * lean * t, t * H, 0);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const a = curve(t0), b = curve(t1);
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(0.2 - t1 * 0.06, 0.26 - t0 * 0.06, len * 1.04, lod ? 6 : 9, 2, true);
    g.translate(0, len / 2, 0);
    const dir = b.clone().sub(a).normalize();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(a.x, a.y, a.z);
    parts.push(prep(g, (p) => { const ring = Math.abs(((p.y / H) * segs * 2.4) % 1 - 0.5) * 2; return lerp3(srgb('#7a5a3a'), srgb('#a88a62'), ring); }, p => p.y / H * 0.6));
  }
  const top = curve(1);
  const frond = lod ? 6 : 9;
  for (let f = 0; f < frond; f++) {
    const ang = (f / frond) * Math.PI * 2 + 0.3;
    const L = 4.2, steps = lod ? 4 : 10;
    const pos: number[] = [], idx: number[] = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const w = Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.85 + 0.05;
      const x = t * L, y = Math.sin(t * Math.PI * 0.6) * 0.9 - t * t * 2.2;
      // folded leaf (V cross-section)
      pos.push(x, y + 0.0, 0, x, y - w * 0.25, w, x, y - w * 0.25, -w);
      if (s > 0) { const b0 = (s - 1) * 3, b1 = s * 3; idx.push(b0, b1, b0 + 1, b0 + 1, b1, b1 + 1, b0, b0 + 2, b1, b0 + 2, b1 + 2, b1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.rotateY(ang); g.translate(top.x, top.y, top.z);
    parts.push(prep(g, (p) => lerp3(srgb('#2f6e22'), srgb('#7cb340'), Math.min(1, Math.hypot(p.x - top.x, p.z - top.z) / 4.5)), p => 0.8 + Math.hypot(p.x - top.x, p.z - top.z) / 4));
  }
  if (!lod) for (let c = 0; c < 3; c++) { const g = new THREE.SphereGeometry(0.22, 8, 6); g.translate(top.x + Math.cos(c * 2.1) * 0.3, top.y - 0.35, Math.sin(c * 2.1) * 0.3); parts.push(prep(g, () => srgb('#5a3f1e'), () => 0.6)); }
  return merge(parts);
}

export function cactusGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const rib = (g: THREE.BufferGeometry) => { const P = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), a = Math.atan2(z, x), k = 1 + Math.cos(a * 12) * 0.06; P.setX(i, x * k); P.setZ(i, z * k); } g.computeVertexNormals(); return g; };
  const col = (p: THREE.Vector3, n: THREE.Vector3) => { const a = Math.atan2(n.z, n.x); return lerp3(srgb('#3f6b33'), srgb('#6f9a4a'), 0.5 + 0.5 * Math.cos(a * 12)); };
  const body = rib(new THREE.CapsuleGeometry(0.38, 3.6, 4, lod ? 8 : 16)); body.translate(0, 2.2, 0); parts.push(prep(body, col, p => p.y / 10));
  if (!lod) for (const [s, h] of [[1, 1.8], [-1, 2.5]]) {
    const arm1 = rib(new THREE.CapsuleGeometry(0.24, 0.7, 3, 12)); arm1.rotateZ(Math.PI / 2); arm1.translate(s * 0.65, h, 0); parts.push(prep(arm1, col));
    const arm2 = rib(new THREE.CapsuleGeometry(0.24, 1.3, 3, 12)); arm2.translate(s * 1.05, h + 0.75, 0); parts.push(prep(arm2, col));
  }
  return merge(parts);
}

export function deadTreeGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const c = srgb('#2a2320');
  const rnd = mulberry32(44);
  const branch = (base: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const g = new THREE.CylinderGeometry(r * 0.6, r, len, lod ? 4 : 6, 1, true);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(base.x, base.y, base.z);
    parts.push(prep(g, (p) => lerp3(c, srgb('#4a3c34'), N.n3(p.x * 3, p.y * 3, p.z * 3) * 0.5 + 0.3), p => p.y / 8));
    if (depth <= 0) return;
    const end = base.clone().add(dir.clone().multiplyScalar(len));
    const n = depth > 2 ? 2 : 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const nd = dir.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.4, rnd() - 0.5).multiplyScalar(1.4)).normalize();
      branch(end, nd, len * (0.55 + rnd() * 0.2), r * 0.6, depth - 1);
    }
  };
  branch(new THREE.Vector3(), new THREE.Vector3(0.1, 1, 0).normalize(), 3.2, 0.32, lod ? 2 : 4);
  return merge(parts);
}

// ---------------------------------------------------------------- rocks, crystals, ice
export function rockGeo(seed = 1, lod = 0, flat = 0.62) {
  const raw = blob(1, lod ? 1 : 3, 0.38, 0.9, seed, flat);
  const { g, d } = withDisp(raw);
  let k = 0;
  return prep(g, (p, n) => {
    const dd = d.getX(k++);
    let c = lerp3(srgb('#8a8680'), srgb('#5a5652'), 0.5 - dd * 1.6);
    c = lerp3(c, srgb('#3a3835'), Math.max(0, -dd * 2.5));
    if (n.y > 0.65) c = lerp3(c, srgb('#a8a49c'), 0.3);
    return c;
  });
}

export function crystalGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(17);
  const n = lod ? 3 : 7;
  for (let i = 0; i < n; i++) {
    const h = i === 0 ? 2.2 : 0.8 + rnd() * 1.2, r = i === 0 ? 0.32 : 0.12 + rnd() * 0.16;
    const body = new THREE.CylinderGeometry(r, r * 0.9, h, 6, 1);
    body.translate(0, h / 2, 0);
    const tip = new THREE.ConeGeometry(r, r * 2.2, 6); tip.translate(0, h + r * 1.1, 0);
    let g = mergeGeometries([ni(body), ni(tip)])!;
    g.computeVertexNormals();
    const tilt = i === 0 ? 0.05 : 0.35 + rnd() * 0.45, a = rnd() * Math.PI * 2;
    g.rotateZ(tilt); g.rotateY(a);
    if (i) g.translate(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25);
    parts.push(prep(g, (p) => { const t = p.y / 2.8; return lerp3([0.55, 0.55, 0.6], [1, 1, 1], Math.min(1, t)); }));
  }
  return merge(parts);
}

export function iceSpikeGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(23);
  for (let i = 0; i < (lod ? 2 : 5); i++) {
    const h = 1.6 + rnd() * 2.4, r = 0.3 + rnd() * 0.35;
    const g = new THREE.ConeGeometry(r, h, 5, 1); g.translate(0, h / 2, 0);
    g.rotateZ((rnd() - 0.5) * 0.6); g.rotateX((rnd() - 0.5) * 0.6);
    g.translate((rnd() - 0.5) * 1.2, 0, (rnd() - 0.5) * 1.2);
    parts.push(prep(ni(g), (p) => lerp3(srgb('#7fbfe0'), srgb('#e8f8ff'), Math.min(1, p.y / 3))));
  }
  return merge(parts);
}

export function obsidianGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(31);
  for (let i = 0; i < (lod ? 2 : 5); i++) {
    const g = new THREE.OctahedronGeometry(0.5 + rnd() * 0.5, 0);
    g.scale(0.7, 1.6 + rnd(), 0.6); g.rotateZ((rnd() - 0.5) * 0.9); g.rotateY(rnd() * 3);
    g.translate((rnd() - 0.5) * 1.3, 0.5, (rnd() - 0.5) * 1.3);
    parts.push(prep(ni(g), (p, n) => lerp3(srgb('#0d0a12'), srgb('#3a2850'), Math.max(0, n.x * 0.5 + n.y * 0.5))));
  }
  return merge(parts);
}

export function slimePodGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(51);
  for (let i = 0; i < 4; i++) {
    const r = i === 0 ? 0.7 : 0.25 + rnd() * 0.3;
    const raw = blob(r, 6, 0.12, 2, i, 0.8);
    const { g } = withDisp(raw);
    g.translate(i ? (rnd() - 0.5) * 1.4 : 0, r * 0.7, i ? (rnd() - 0.5) * 1.4 : 0);
    parts.push(prep(g, (p, n) => lerp3(srgb('#4fbf10'), srgb('#d4ff5a'), n.y * 0.5 + 0.5)));
  }
  return merge(parts);
}

export function mushroomGeo() {
  const stem = new THREE.CylinderGeometry(0.12, 0.18, 0.9, 20, 4); stem.translate(0, 0.45, 0);
  const cap = new THREE.SphereGeometry(0.55, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2); cap.scale(1, 0.6, 1); cap.translate(0, 0.85, 0);
  return merge([prep(ni(stem), () => srgb('#efe8d8')), prep(ni(cap), (p) => {
    const s = N.n3(p.x * 6, p.y * 6, p.z * 6);
    return lerp3(srgb('#9a24d0'), srgb('#fff4e0'), Math.min(1, Math.max(0, (s - 0.3) * 2.5)));
  })]);
}

// ---------------------------------------------------------------- small ground cover
export function bushGeo(lod = 0) {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(61);
  for (let i = 0; i < (lod ? 2 : 5); i++) {
    const r = 0.5 + rnd() * 0.4;
    const { g, d } = withDisp(blob(r, 1, 0.3, 2.2, i * 7, 0.8));
    g.translate((rnd() - 0.5) * 1.1, r * 0.6, (rnd() - 0.5) * 1.1);
    let k = 0;
    parts.push(prep(g, (p, n) => lerp3([0.55, 0.55, 0.55], [1, 1, 1], Math.min(1, 0.5 + n.y * 0.4 + d.getX(k++) * 1.2)), p => p.y));
  }
  return merge(parts);
}

export function grassGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(71);
  for (let b = 0; b < 11; b++) {
    const a = rnd() * Math.PI * 2, h = 0.35 + rnd() * 0.45, w = 0.045 + rnd() * 0.03;
    const ox = Math.cos(a) * rnd() * 0.3, oz = Math.sin(a) * rnd() * 0.3, bend = 0.1 + rnd() * 0.25;
    const pos: number[] = [], idx: number[] = [];
    const S = 3;
    for (let s = 0; s <= S; s++) {
      const t = s / S, ww = w * (1 - t * 0.92);
      const x = ox + Math.cos(a) * bend * t * t, z = oz + Math.sin(a) * bend * t * t;
      const px = -Math.sin(a) * ww, pz = Math.cos(a) * ww;
      pos.push(x - px, t * h, z - pz, x + px, t * h, z + pz);
      if (s) { const q = (s - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.computeVertexNormals();
    // point normals mostly up for soft lighting
    const Nn = g.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < Nn.count; i++) Nn.setXYZ(i, Nn.getX(i) * 0.3, 1, Nn.getZ(i) * 0.3);
    parts.push(prep(g, (p) => lerp3([0.35, 0.35, 0.35], [1.05, 1.05, 1.0], p.y / 0.8), p => p.y / 0.6));
  }
  const g = merge(parts); g.normalizeNormals(); return g;
}

export function flowerGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const stem = new THREE.CylinderGeometry(0.015, 0.02, 0.45, 4); stem.translate(0, 0.22, 0);
  parts.push(prep(ni(stem), () => srgb('#3a6a2a'), p => p.y));
  for (let i = 0; i < 6; i++) {
    const pet = new THREE.CircleGeometry(0.07, 6); pet.scale(1, 0.55, 1); pet.rotateX(-Math.PI / 2 + 0.35); pet.translate(0, 0, 0.075); pet.rotateY(i / 6 * Math.PI * 2); pet.translate(0, 0.46, 0);
    parts.push(prep(ni(pet), () => [1, 1, 1], () => 0.5));
  }
  const c = new THREE.SphereGeometry(0.035, 6, 4); c.translate(0, 0.47, 0); parts.push(prep(ni(c), () => srgb('#f5c518'), () => 0.5));
  return merge(parts);
}

export function shellGeo() {
  // scallop: ribbed fan
  const pos: number[] = [], idx: number[] = [];
  const R = 0.22, S = 14;
  pos.push(0, 0.02, 0);
  for (let s = 0; s <= S; s++) {
    const a = -1.2 + (s / S) * 2.4;
    const rib = 1 + 0.08 * Math.cos(s * Math.PI);
    pos.push(Math.sin(a) * R * rib, 0.06 + 0.03 * Math.cos(s * Math.PI), Math.cos(a) * R * rib);
    if (s) idx.push(0, s, s + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const conch = new THREE.ConeGeometry(0.09, 0.32, 8, 4); conch.rotateZ(Math.PI / 2); conch.translate(0.3, 0.08, 0.1);
  const P = conch.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const x = P.getX(i); P.setY(i, P.getY(i) * (1 + 0.15 * Math.sin(x * 60))); }
  conch.computeVertexNormals();
  return merge([prep(g, (p) => lerp3(srgb('#f2c6b0'), srgb('#fff3e6'), Math.abs(Math.sin(Math.atan2(p.x, p.z) * 7)))), prep(ni(conch), (p) => lerp3(srgb('#e8b48a'), srgb('#fbe8d6'), Math.abs(Math.sin(p.x * 50))))]);
}

// ---------------------------------------------------------------- reef life (unit height, scaled per instance)
export function kelpGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const H = 10, S = 16;
  const stipe = new THREE.CylinderGeometry(0.03, 0.05, H, 4, S, true); stipe.translate(0, H / 2, 0);
  parts.push(prep(stipe, () => srgb('#5c5a1e'), p => p.y / H));
  const rnd = mulberry32(81);
  for (let i = 0; i < 14; i++) {
    const y = 0.8 + (i / 14) * (H - 1.2), L = 1.0 + rnd() * 0.6, W = 0.16;
    const pos: number[] = [], idx: number[] = [];
    for (let s = 0; s <= 4; s++) {
      const t = s / 4, w = Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)) * W, wav = Math.sin(t * 9) * 0.05;
      pos.push(t * L, y + t * 0.5 + wav, -w, t * L, y + t * 0.5 - wav, w);
      if (s) { const q = (s - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.rotateY(i * 2.39);
    parts.push(prep(g, (p) => lerp3(srgb('#6b6a1c'), srgb('#a8962e'), Math.min(1, Math.hypot(p.x, p.z) / 1.4)), p => p.y / H));
  }
  // float bulbs at the top
  const bulb = new THREE.SphereGeometry(0.1, 6, 4); bulb.translate(0, H, 0); parts.push(prep(ni(bulb), () => srgb('#8a7a28'), () => 1));
  return merge(parts);
}

export function seagrassGeo() {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(91);
  for (let b = 0; b < 9; b++) {
    const a = rnd() * Math.PI * 2, h = 0.6 + rnd() * 0.7, w = 0.04;
    const ox = Math.cos(a) * rnd() * 0.25, oz = Math.sin(a) * rnd() * 0.25;
    const pos: number[] = [], idx: number[] = [];
    for (let s = 0; s <= 4; s++) {
      const t = s / 4, px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      pos.push(ox - px, t * h, oz - pz, ox + px, t * h, oz + pz);
      if (s) { const q = (s - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push(prep(g, (p) => lerp3(srgb('#1f5a2a'), srgb('#5aa34a'), p.y / 1.3), p => p.y / 1.3));
  }
  return merge(parts);
}

export function coralGeo(levels = 3) {
  const parts: THREE.BufferGeometry[] = [];
  const rnd = mulberry32(101);
  const branch = (base: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const g = new THREE.CylinderGeometry(r * 0.75, r, len, levels > 1 ? 6 : 4, 1, false);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(base.x, base.y, base.z);
    parts.push(prep(ni(g), (p) => lerp3([0.7, 0.7, 0.7], [1, 1, 1], Math.min(1, p.y / 1.2)), p => p.y));
    if (depth <= 0) { const tip = new THREE.SphereGeometry(r * 0.9, levels > 1 ? 6 : 4, levels > 1 ? 4 : 2); const e = base.clone().add(dir.clone().multiplyScalar(len)); tip.translate(e.x, e.y, e.z); parts.push(prep(ni(tip), () => [1.1, 1.1, 1.1], () => 1)); return; }
    const end = base.clone().add(dir.clone().multiplyScalar(len));
    for (let i = 0; i < 2 + (rnd() < 0.4 ? 1 : 0); i++) {
      const nd = dir.clone().add(new THREE.Vector3(rnd() - 0.5, 0.25, rnd() - 0.5).multiplyScalar(1.3)).normalize();
      branch(end, nd, len * 0.75, r * 0.72, depth - 1);
    }
  };
  for (let i = 0; i < 3; i++) branch(new THREE.Vector3((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3), new THREE.Vector3(rnd() - 0.5, 1.6, rnd() - 0.5).normalize(), 0.42 * (levels > 1 ? 1 : 1.6), 0.07 * (levels > 1 ? 1 : 1.3), levels);
  return merge(parts);
}

export function coralFanGeo() {
  const g = new THREE.CircleGeometry(0.9, 24, 0, Math.PI);
  const P = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i); P.setZ(i, Math.sin(x * 4 + y * 3) * 0.06 + N.n2(x * 3, y * 3) * 0.05); }
  g.computeVertexNormals();
  return prep(ni(g), (p) => { const lace = Math.abs(Math.sin(p.x * 22) * Math.sin(p.y * 22)); return lerp3([0.55, 0.55, 0.55], [1.1, 1.1, 1.1], lace); }, p => p.y);
}

export function brainCoralGeo() {
  let g: THREE.BufferGeometry = new THREE.SphereGeometry(0.6, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.55);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), D = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const w = N.n3(v.x * 3, v.y * 3, v.z * 3) * 2.5;
    const groove = Math.abs(Math.sin((v.x + w * 0.3) * 18 + Math.sin(v.z * 9 + w) * 2));
    D[i] = groove;
    v.multiplyScalar(1 + groove * 0.05); P.setXYZ(i, v.x, v.y * 0.8, v.z);
  }
  g.computeVertexNormals();
  g.setAttribute('disp', new THREE.BufferAttribute(D, 1));
  const { g: ng, d } = withDisp(g);
  let k = 0;
  return prep(ng, () => lerp3([0.55, 0.55, 0.5], [1.05, 1.05, 1.0], d.getX(k++)));
}

export function floatRockGeo() {
  // a chunk of floating island: grassy cap over an inverted rocky cone
  let g: THREE.BufferGeometry = new THREE.ConeGeometry(1.2, 2.6, 14, 5);
  g.rotateX(Math.PI); g.translate(0, -1.3, 0);
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); const k = 1 + N.n3(x * 1.5, y * 1.5, z * 1.5) * 0.35; P.setXYZ(i, x * k, y, z * k); }
  g.computeVertexNormals();
  const cap = blob(1.25, 2, 0.15, 1.5, 3, 0.25); cap.translate(0, 0.05, 0);
  return merge([prep(ni(g), (p) => lerp3(srgb('#4a3f36'), srgb('#7a6a5a'), N.n3(p.x * 2, p.y * 2, p.z * 2) * 0.5 + 0.5)), prep(ni(cap), (p, n) => n.y > 0.2 ? lerp3(srgb('#4f8a32'), srgb('#7ab04a'), n.y) : srgb('#5a4a3a'))]);
}
