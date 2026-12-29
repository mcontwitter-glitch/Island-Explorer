// Curved PN-triangle tessellation (Vlachos et al.): refines an indexed mesh with smooth normals
// into a much denser, rounder surface. Extra float attributes are interpolated linearly; the
// "part id" channel (component z of aU) is taken from the nearest corner so materials stay crisp.
import * as THREE from 'three';

export function pnTessellate(src: THREE.BufferGeometry, L: number): THREE.BufferGeometry {
  const P = src.attributes.position, Nn = src.attributes.normal, U = src.attributes.aU as THREE.BufferAttribute | undefined;
  const idx = src.index!.array;
  const triCount = idx.length / 3, perTri = L * L;
  const outP = new Float32Array(triCount * perTri * 9), outN = new Float32Array(triCount * perTri * 9), outU = U ? new Float32Array(triCount * perTri * 9) : null;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const u = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const b: THREE.Vector3[] = Array.from({ length: 10 }, () => new THREE.Vector3());
  const nb: THREE.Vector3[] = Array.from({ length: 6 }, () => new THREE.Vector3());
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const w = (i: number, j: number) => tmp.subVectors(p[j], p[i]).dot(n[i]);
  const ctrl = (i: number, j: number, out: THREE.Vector3) => out.copy(p[i]).multiplyScalar(2).add(p[j]).addScaledVector(n[i], -w(i, j)).multiplyScalar(1 / 3);
  const vij = (i: number, j: number) => { const d = tmp2.subVectors(p[j], p[i]); const l = d.lengthSq() || 1; return 2 * d.dot(tmp.addVectors(n[i], n[j])) / l; };
  const nctrl = (i: number, j: number, out: THREE.Vector3) => { const v = vij(i, j); const d = tmp2.subVectors(p[j], p[i]); out.addVectors(n[i], n[j]).addScaledVector(d, -v).normalize(); };
  let o = 0;
  const eval_ = (s: number, t: number, outPos: THREE.Vector3, outNor: THREE.Vector3) => {
    const r = 1 - s - t; // weights: r -> p0, s -> p1, t -> p2
    // cubic bezier triangle
    outPos.set(0, 0, 0)
      .addScaledVector(b[0], r * r * r).addScaledVector(b[1], s * s * s).addScaledVector(b[2], t * t * t)
      .addScaledVector(b[3], 3 * r * r * s).addScaledVector(b[4], 3 * r * s * s)
      .addScaledVector(b[5], 3 * s * s * t).addScaledVector(b[6], 3 * s * t * t)
      .addScaledVector(b[7], 3 * t * t * r).addScaledVector(b[8], 3 * t * r * r)
      .addScaledVector(b[9], 6 * r * s * t);
    outNor.set(0, 0, 0)
      .addScaledVector(n[0], r * r).addScaledVector(n[1], s * s).addScaledVector(n[2], t * t)
      .addScaledVector(nb[0], r * s).addScaledVector(nb[1], s * t).addScaledVector(nb[2], t * r).normalize();
  };
  const vp = new THREE.Vector3(), vn = new THREE.Vector3();
  const emit = (s: number, t: number) => {
    eval_(s, t, vp, vn);
    outP[o] = vp.x; outP[o + 1] = vp.y; outP[o + 2] = vp.z;
    outN[o] = vn.x; outN[o + 1] = vn.y; outN[o + 2] = vn.z;
    if (outU) {
      const r = 1 - s - t;
      outU[o] = u[0].x * r + u[1].x * s + u[2].x * t; outU[o + 1] = u[0].y * r + u[1].y * s + u[2].y * t;
      outU[o + 2] = r >= s && r >= t ? u[0].z : s >= t ? u[1].z : u[2].z;
    }
    o += 3;
  };
  for (let tri = 0; tri < triCount; tri++) {
    for (let k = 0; k < 3; k++) {
      const vi = idx[tri * 3 + k];
      p[k].fromBufferAttribute(P, vi); n[k].fromBufferAttribute(Nn, vi).normalize();
      if (U) u[k].fromBufferAttribute(U, vi);
    }
    b[0].copy(p[0]); b[1].copy(p[1]); b[2].copy(p[2]);
    ctrl(0, 1, b[8 - 5]); // b210 -> index 3
    ctrl(1, 0, b[4]);     // b120
    ctrl(1, 2, b[5]);     // b021
    ctrl(2, 1, b[6]);     // b012
    ctrl(2, 0, b[7]);     // b102
    ctrl(0, 2, b[8]);     // b201
    const E = new THREE.Vector3().add(b[3]).add(b[4]).add(b[5]).add(b[6]).add(b[7]).add(b[8]).multiplyScalar(1 / 6);
    const Vc = new THREE.Vector3().add(p[0]).add(p[1]).add(p[2]).multiplyScalar(1 / 3);
    b[9].copy(E).addScaledVector(tmp.subVectors(E, Vc), 0.5);
    nctrl(0, 1, nb[0]); nctrl(1, 2, nb[1]); nctrl(2, 0, nb[2]);
    // emit L*L sub-triangles over the barycentric grid
    for (let i = 0; i < L; i++) for (let j = 0; j < L - i; j++) {
      const s0 = i / L, t0 = j / L, d = 1 / L;
      emit(s0, t0); emit(s0 + d, t0); emit(s0, t0 + d);
      if (j < L - i - 1) { emit(s0 + d, t0); emit(s0 + d, t0 + d); emit(s0, t0 + d); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(outP.subarray(0, o), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(outN.subarray(0, o), 3));
  if (outU) g.setAttribute('aU', new THREE.BufferAttribute(outU.subarray(0, o), 3));
  g.computeBoundingSphere();
  return g;
}
