// Procedural coconut palm with realistic proportions: curved ringed trunk (Poly Haven palm bark PBR),
// drooping pinnate fronds made of individual folded leaflets, coconut cluster.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbrMaterial } from './assets';

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

export function palmGeometry(lod = 0, seed = 11): { geo: THREE.BufferGeometry; mats: THREE.Material[] } {
  const r = rng(seed);
  const H = 8.6, lean = 1.6;
  const spine = (t: number) => new THREE.Vector3(lean * t * t, H * t, lean * 0.3 * t * t);
  // ---- trunk
  const rad = lod ? 8 : 16, rings = lod ? 12 : 56;
  const P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, c = spine(t), c2 = spine(Math.min(1, t + 0.01)), d = c2.sub(c).normalize();
    const side = new THREE.Vector3(1, 0, 0).cross(d).normalize(), up = d.clone().cross(side).normalize();
    const ringBulge = lod ? 0 : Math.pow(Math.abs(Math.sin(t * 110)), 6) * 0.018;
    const R = 0.17 + 0.1 * Math.pow(1 - t, 3) + 0.16 * Math.pow(Math.max(0, 1 - t * 9), 2) + ringBulge;
    for (let i = 0; i <= rad; i++) {
      const a = (i / rad) * Math.PI * 2, n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      P.push(c.x + n.x * R, c.y + n.y * R, c.z + n.z * R); N.push(n.x, n.y, n.z); U.push(i / rad * 1.5, t * H / 0.9); C.push(1, 1, 1);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < rad; i++) { const a = j * (rad + 1) + i, b = a + rad + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); trunk.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  trunk.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); trunk.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); trunk.setIndex(I);
  // ---- fronds
  const top = spine(1);
  const fP: number[] = [], fC: number[] = [], fU: number[] = [], fI: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ca: THREE.Color, cb: THREE.Color) => {
    const k = fP.length / 3;
    for (const [v, col, u] of [[a, ca, [0, 0]], [b, ca, [1, 0]], [c, cb, [1, 1]], [d, cb, [0, 1]]] as [THREE.Vector3, THREE.Color, number[]][]) { fP.push(v.x, v.y, v.z); fC.push(col.r, col.g, col.b); fU.push(u[0], u[1]); }
    fI.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const nF = lod ? 9 : 17, nL = lod ? 14 : 44, segs = lod ? 1 : 3;
  const green = new THREE.Color('#3f5a1e'), green2 = new THREE.Color('#6d8a32'), yellow = new THREE.Color('#9a8a3a'), brown = new THREE.Color('#6a5230');
  for (let f = 0; f < nF; f++) {
    const yaw = (f / nF) * Math.PI * 2 + r() * 0.3;
    const lower = f % 3 === 0 && r() < 0.6; // older, drooping fronds
    const pitch = lower ? -0.15 - r() * 0.3 : 0.35 + r() * 0.55;
    const L = 3.4 + r() * 1.2;
    const dir = new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
    const droop = lower ? 2.0 : 1.1 + r() * 0.5;
    const rach = (t: number) => top.clone().addScaledVector(dir, L * t).add(new THREE.Vector3(0, -droop * t * t * L * 0.35, 0));
    const age = lower ? 0.6 + r() * 0.4 : r() * 0.25;
    const baseCol = green.clone().lerp(green2, r() * 0.4).lerp(yellow, age * 0.7);
    // rachis strip
    for (let i = 0; i < 10; i++) {
      const t0 = i / 10, t1 = (i + 1) / 10, a = rach(t0), b = rach(t1);
      const side = new THREE.Vector3().crossVectors(b.clone().sub(a), new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(0.035 * (1 - t0 * 0.7));
      quad(a.clone().sub(side), a.clone().add(side), b.clone().add(side), b.clone().sub(side), yellow, yellow);
    }
    for (let i = 0; i < nL; i++) {
      const t = 0.12 + (i / nL) * 0.86;
      const p = rach(t), p2 = rach(Math.min(1, t + 0.01));
      const tan = p2.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const up = new THREE.Vector3().crossVectors(side, tan).normalize();
      const len = (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.1))) * (0.85 + r() * 0.2) * 1.0;
      const w = 0.045 * (0.8 + r() * 0.4);
      for (const s of [-1, 1]) {
        if (r() < (lower ? 0.18 : 0.06)) continue; // torn / missing leaflets
        const out = side.clone().multiplyScalar(s).addScaledVector(tan, 0.45).normalize();
        const tipCol = baseCol.clone().lerp(r() < 0.15 ? brown : green2, 0.35 + r() * 0.3);
        let prev = p.clone(), prevW = w * 0.5;
        for (let k = 1; k <= segs; k++) {
          const u = k / segs;
          const q = p.clone().addScaledVector(out, len * u).addScaledVector(up, (0.12 - u * u * 0.45) * len);
          const wq = w * Math.sin(Math.PI * (0.15 + u * 0.8));
          const fold = up.clone().multiplyScalar(0.012);
          const ca = baseCol.clone().lerp(tipCol, (k - 1) / segs), cb = baseCol.clone().lerp(tipCol, u);
          quad(prev.clone().addScaledVector(tan, -prevW).add(fold), prev.clone().addScaledVector(tan, prevW).sub(fold), q.clone().addScaledVector(tan, wq).sub(fold), q.clone().addScaledVector(tan, -wq).add(fold), ca, cb);
          prev = q; prevW = wq;
        }
      }
    }
  }
  const fr = new THREE.BufferGeometry();
  fr.setAttribute('position', new THREE.Float32BufferAttribute(fP, 3)); fr.setAttribute('color', new THREE.Float32BufferAttribute(fC, 3));
  fr.setAttribute('uv', new THREE.Float32BufferAttribute(fU, 2)); fr.setIndex(fI); fr.computeVertexNormals();
  // coconuts
  const nuts: THREE.BufferGeometry[] = [];
  if (!lod) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.4;
    const g = new THREE.SphereGeometry(0.13, 12, 9); g.scale(1, 1.15, 1);
    g.translate(top.x + Math.cos(a) * 0.22, top.y - 0.25 - r() * 0.15, top.z + Math.sin(a) * 0.22);
    const col = new THREE.Color(r() < 0.5 ? '#4f5a22' : '#6a4a22'); const cc: number[] = [];
    for (let k = 0; k < g.attributes.position.count; k++) cc.push(col.r, col.g, col.b);
    g.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
    nuts.push(g.index ? g : g);
  }
  const crown = mergeGeometries([fr, ...nuts.map(g => { g.deleteAttribute('normal'); g.computeVertexNormals(); return g; })], false)!;
  const geo = mergeGeometries([trunk, crown], true)!;
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const trunkM = pbrMaterial('palmbark', { color: 0xd8d0c4 });
  const leafM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.9 });
  return { geo, mats: [trunkM, leafM] };
}
