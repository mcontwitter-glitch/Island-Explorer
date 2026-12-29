// Original procedural shark anatomy (no external meshes): a muscular lofted body with a blunt snout, nostrils,
// inset eyes under a brow ridge, recessed gill slits, a mouth seam whose lower jaw hinges open into a dark-red
// cavity, rows of individual curved teeth, and thick airfoil fins with root fillets. Five MultiSea species are
// parameter sets of the same generator. Attributes match the shark shader: aU = (along nose=1..tail=0, up, part),
// aJ = lower-jaw weight (0 head, 1 jaw, in-between = mouth lining). Model space: +x nose (1.15) .. tail (-1.7), +y up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const XN = 1.15, XT = -1.7, LEN = XN - XT;
const along = (x: number) => (x - XT) / LEN;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

interface Spec {
  W: number; T: number; B: number; nose: number; noseExp: number; tailAt: number; n: number; flatHead: number; snoutUp: number;
  mouthC: number; mouthF: number; mouthW: number; teeth: number; toothH: number; eyeX: number; eyeY: number; eyeR: number;
  dorsal: [number, number, number, number]; pect: [number, number, number, number]; caudal: number; caudalLow: number; ceph: number; ridges: number; gillX: number; gillN: number; gillH: number;
}
// [rootFront x, rootBack x, tip dx, height]
const SPECS: Spec[] = [
  // Great White: thick, torpedo-muscular, conical blunt snout, big triangular dorsal, near-symmetric lunate tail
  { W: 0.275, T: 0.25, B: 0.25, nose: 0.4, noseExp: 0.72, tailAt: 0.36, n: 2.35, flatHead: 0, snoutUp: 0.035, mouthC: 0.74, mouthF: 1.03, mouthW: 0.9, teeth: 13, toothH: 0.046, eyeX: 0.9, eyeY: 0.075, eyeR: 0.02,
    dorsal: [0.27, -0.06, -0.12, 0.40], pect: [0.43, 0.24, -0.5, 0.62], caudal: 0.62, caudalLow: 0.85, ceph: 0, ridges: 0, gillX: 0.64, gillN: 5, gillH: 0.15 },
  // Hammerhead: slimmer body, cephalofoil, very tall falcate dorsal, small underslung mouth
  { W: 0.2, T: 0.2, B: 0.19, nose: 0.36, noseExp: 0.8, tailAt: 0.34, n: 2.2, flatHead: 0.5, snoutUp: 0.0, mouthC: 0.86, mouthF: 0.98, mouthW: 0.6, teeth: 10, toothH: 0.018, eyeX: 1.02, eyeY: 0.0, eyeR: 0.016,
    dorsal: [0.22, 0.0, -0.18, 0.56], pect: [0.42, 0.28, -0.38, 0.46], caudal: 0.66, caudalLow: 0.5, ceph: 0.48, ridges: 0, gillX: 0.68, gillN: 5, gillH: 0.12 },
  // Blacktip: slender, pointed snout, falcate fins
  { W: 0.19, T: 0.19, B: 0.18, nose: 0.42, noseExp: 0.92, tailAt: 0.33, n: 2.15, flatHead: 0, snoutUp: 0.02, mouthC: 0.78, mouthF: 1.0, mouthW: 0.85, teeth: 12, toothH: 0.02, eyeX: 0.94, eyeY: 0.05, eyeR: 0.019,
    dorsal: [0.24, 0.02, -0.16, 0.38], pect: [0.43, 0.27, -0.48, 0.55], caudal: 0.6, caudalLow: 0.55, ceph: 0, ridges: 0, gillX: 0.66, gillN: 5, gillH: 0.12 },
  // Whale shark: broad flat head, terminal wide mouth, dorsal ridges, tiny teeth
  { W: 0.27, T: 0.2, B: 0.22, nose: 0.22, noseExp: 0.42, tailAt: 0.36, n: 2.6, flatHead: 0.45, snoutUp: -0.02, mouthC: 0.98, mouthF: 1.16, mouthW: 1.0, teeth: 0, toothH: 0, eyeX: 1.02, eyeY: 0.0, eyeR: 0.013,
    dorsal: [0.05, -0.22, -0.12, 0.3], pect: [0.55, 0.36, -0.55, 0.62], caudal: 0.68, caudalLow: 0.45, ceph: 0, ridges: 3, gillX: 0.82, gillN: 5, gillH: 0.22 },
  // Bull: stocky, short very blunt snout, small eyes, broad pectorals
  { W: 0.29, T: 0.25, B: 0.26, nose: 0.32, noseExp: 0.6, tailAt: 0.36, n: 2.4, flatHead: 0.1, snoutUp: 0.01, mouthC: 0.77, mouthF: 1.05, mouthW: 0.92, teeth: 12, toothH: 0.036, eyeX: 0.97, eyeY: 0.05, eyeR: 0.014,
    dorsal: [0.3, 0.02, -0.12, 0.36], pect: [0.46, 0.26, -0.48, 0.6], caudal: 0.6, caudalLow: 0.6, ceph: 0, ridges: 0, gillX: 0.66, gillN: 5, gillH: 0.14 },
];
export const SHARK_PIVOT: THREE.Vector2[] = SPECS.map(s => new THREE.Vector2(s.mouthC - 0.04, -s.B * 0.35));

function profile(s: Spec, t: number) {
  const nose = Math.pow(Math.sin(Math.min(t / s.nose, 1) * Math.PI / 2), s.noseExp);
  const tail = 1 - Math.pow(sstep(s.tailAt, 1.0, t), 1.15) * 0.87;
  const girth = 1 + 0.06 * Math.sin(Math.min(1, t / 0.6) * Math.PI);
  const W = s.W * nose * tail * girth * (1 + s.flatHead * (1 - sstep(0.0, 0.3, t)) * 0.4);
  const flat = 1 - s.flatHead * (1 - sstep(0.05, 0.4, t)) * 0.45;
  const T = s.T * nose * tail * girth * flat;
  const B = s.B * nose * tail * girth * (1 - 0.22 * (1 - sstep(0.0, 0.25, t))) * flat;
  const yc = s.snoutUp * (1 - sstep(0.0, 0.3, t)) + 0.01 * Math.sin(t * Math.PI);
  return { W, T, B, yc };
}

class Builder {
  P: number[] = []; U: number[] = []; J: number[] = []; I: number[] = [];
  v(x: number, y: number, z: number, a: number, up: number, part: number, j = 0) { this.P.push(x, y, z); this.U.push(a, up, part); this.J.push(j); return this.P.length / 3 - 1; }
  grid(base: number, rows: number, cols: number, wrap: boolean, flip = false) {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < (wrap ? cols : cols - 1); c++) {
      const c1 = (c + 1) % cols, a = base + r * cols + c, b = base + r * cols + c1, d = base + (r + 1) * cols + c, e = base + (r + 1) * cols + c1;
      if (flip) this.I.push(a, b, d, b, e, d); else this.I.push(a, d, b, b, d, e);
    }
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(this.U, 3));
    g.setAttribute('aJ', new THREE.Float32BufferAttribute(this.J, 1));
    g.setIndex(this.I); g.computeVertexNormals();
    return g;
  }
}

/** lip height at x (side view): from the mouth corner (mid-low on the head) down to where it closes under the snout */
function lipY(s: Spec, x: number, pr: { yc: number; B: number }) { const f = 0.22 + 0.8 * sstep(s.mouthC, s.mouthF, x); return pr.yc - pr.B * f; }
/** mouth seam on the underside of the head: x of the lip line for a lateral offset z (U shape seen from below) */
function mouthX(s: Spec, z: number, Wc: number) { const q = Math.min(1, Math.abs(z) / Math.max(1e-3, Wc * s.mouthW)); return s.mouthC + (s.mouthF - s.mouthC) * Math.pow(Math.max(0, 1 - q * q), 0.7); }

function body(s: Spec, NI: number, NJ: number, b: Builder) {
  const base = b.P.length / 3;
  const xEnd = -1.3;
  const Wc = profile(s, (XN - s.mouthC) / (XN - xEnd)).W;
  const eyeT = (XN - s.eyeX) / (XN - xEnd);
  for (let i = 0; i < NI; i++) {
    const u = i / (NI - 1), t = 0.004 + Math.pow(u, 1.45) * 0.996;
    const x = XN - t * (XN - xEnd);
    const pr = profile(s, t);
    for (let j = 0; j < NJ; j++) {
      const th = j / NJ * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      const n = sn < 0 ? s.n + 0.35 : s.n;
      let z = pr.W * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
      let y = pr.yc + (sn > 0 ? pr.T : pr.B) * Math.sign(sn) * Math.pow(Math.abs(sn), 2 / n);
      let nz = c, ny = sn; const nl = Math.hypot(nz, ny); nz /= nl; ny /= nl;
      let off = 0;
      // eye socket + brow ridge
      const az = Math.abs(z), eyeZ = profile(s, eyeT).W * 0.93;
      const dE = Math.hypot(x - s.eyeX, y - s.eyeY, az - eyeZ);
      if (dE < s.eyeR * 2.6) off -= s.eyeR * 0.55 * Math.pow(1 - dE / (s.eyeR * 2.6), 2);
      const dB = Math.hypot((x - s.eyeX) * 0.6, y - (s.eyeY + s.eyeR * 1.6), az - eyeZ);
      if (dB < s.eyeR * 2.8) off += s.eyeR * 0.35 * Math.pow(1 - dB / (s.eyeR * 2.8), 2);
      // nostrils on the underside of the snout
      const dN = Math.hypot(x - (s.mouthF + (XN - s.mouthF) * 0.45), az - pr.W * 0.55);
      if (sn < 0 && dN < 0.02) off -= 0.008 * (1 - dN / 0.02);
      // recessed gill slits
      if (Math.abs(sn) < 0.75 && c !== 0) for (let k = 0; k < s.gillN; k++) {
        const gx = s.gillX - k * 0.045 - (y - pr.yc) * 0.12;
        const d = (x - gx) / 0.007;
        off -= 0.009 * Math.exp(-d * d) * sstep(s.gillH, s.gillH * 0.6, Math.abs(y - pr.yc + 0.01));
      }
      // whale shark longitudinal ridges
      if (s.ridges) for (let k = 1; k <= s.ridges; k++) { const ta = 0.32 + k * 0.17; const d = (Math.abs(sn) - ta) / 0.03; if (sn > 0) off += 0.008 * Math.exp(-d * d) * sstep(0.08, 0.2, t) * (1 - sstep(0.6, 0.9, t)); }
      // muscle definition: soft flank bulge behind the gills
      off += 0.006 * Math.exp(-Math.pow((t - 0.42) / 0.15, 2)) * Math.exp(-Math.pow(sn / 0.5, 2));
      z += nz * off; y += ny * off;
      // lower jaw weight: ahead of the U-shaped lip line, on the underside
      let jw = 0;
      if (sn < 0.3 && x > s.mouthC - 0.05) {
        const ly = lipY(s, x, pr);
        jw = sstep(0.008, -0.008, y - ly) * sstep(-0.01, 0.01, x - s.mouthC) * (1 - sstep(s.mouthF - 0.015, s.mouthF + 0.005, x));
      }
      const up = 0.5 + 0.5 * (y - pr.yc) / Math.max(1e-3, sn > 0 ? pr.T : pr.B) * (sn > 0 ? 1 : 1);
      b.v(x, y, z, along(x), Math.min(1, Math.max(0, up)), 0, jw);
    }
  }
  b.grid(base, NI, NJ, true, true);
  // caps
  const tip = b.v(XN + 0.003, profile(s, 0).yc, 0, 1, 0.5, 0, 0), tail = b.v(xEnd - 0.02, 0, 0, along(xEnd), 0.5, 0, 0);
  for (let j = 0; j < NJ; j++) { const j1 = (j + 1) % NJ; b.I.push(tip, base + j, base + j1); b.I.push(tail, base + (NI - 1) * NJ + j1, base + (NI - 1) * NJ + j); }
  return Wc;
}

/** thick airfoil fin between a root chord and a tip, thickness direction = nrm; part id for the shader */
function fin(b: Builder, r0: THREE.Vector3, r1: THREE.Vector3, tip: THREE.Vector3, nrm: THREE.Vector3, th: number, part: number, NC: number, NS: number, falcate = 0.25, sweep = 0.12) {
  const base = b.P.length / 3;
  const L = new THREE.Vector3(), T = new THREE.Vector3(), Pp = new THREE.Vector3();
  const span = tip.clone().sub(r0.clone().add(r1).multiplyScalar(0.5));
  for (let si = 0; si < NS; si++) {
    const v = si / (NS - 1);
    // leading edge bows forward, trailing edge curves in (falcate)
    L.copy(r0).lerp(tip, v).addScaledVector(span.clone().cross(nrm).normalize(), -Math.sin(v * Math.PI) * sweep * span.length() * 0.3);
    T.copy(r1).lerp(tip, Math.pow(v, 0.8)).addScaledVector(span.clone().cross(nrm).normalize(), Math.sin(Math.pow(v, 0.9) * Math.PI) * falcate * span.length() * 0.3);
    const fillet = 1 + 2.2 * Math.pow(Math.max(0, 1 - v / 0.18), 2);
    const tv = (th * Math.pow(1 - v, 0.7) + 0.0025) * fillet;
    for (let side = 0; side < 2; side++) for (let ci = 0; ci < NC; ci++) {
      const c = side === 0 ? ci / (NC - 1) : 1 - ci / (NC - 1);
      const yt = tv * 2.6 * Math.sqrt(Math.max(c, 0)) * (1 - c) * (1 - 0.3 * c);
      Pp.copy(L).lerp(T, c).addScaledVector(nrm, side === 0 ? yt : -yt);
      b.v(Pp.x, Pp.y, Pp.z, c, v, part, 0);
    }
  }
  b.grid(base, NS, NC * 2, true, nrm.y < -0.5 || (Math.abs(nrm.y) < 0.5 && nrm.z < 0));
}

function tooth(b: Builder, at: THREE.Vector3, dirUp: number, inward: THREE.Vector3, h: number, w: number, jaw: number) {
  // serrated triangular blade, slightly curved back toward the throat
  const base = b.P.length / 3;
  const side = new THREE.Vector3(-inward.z, 0, inward.x).normalize();
  const segs = 4;
  for (let k = 0; k <= segs; k++) {
    const v = k / segs, wv = w * (1 - v) * 0.5 + 0.0008, curve = v * v * h * 0.35;
    const cx = at.x + inward.x * curve, cy = at.y + dirUp * h * v, cz = at.z + inward.z * curve;
    for (const sx of [-1, 0, 1]) { const tt = sx === 0 ? w * 0.18 * (1 - v) : 0; b.v(cx + side.x * wv * sx - inward.x * tt, cy, cz + side.z * wv * sx - inward.z * tt, 0.5, v, 8, jaw); }
  }
  for (let k = 0; k < segs; k++) { const a = base + k * 3, n = a + 3; const q = (x: number, y: number, z: number) => b.I.push(...(dirUp > 0 ? [x, y, z] : [x, z, y]));
    q(a, n, a + 1); q(a + 1, n, n + 1); q(a + 1, n + 1, a + 2); q(a + 2, n + 1, n + 2); q(a, a + 2, n); q(a + 2, n + 2, n); }
}

export function buildSharkGeometry(sp: number, hi: boolean): THREE.BufferGeometry {
  const s = SPECS[sp], b = new Builder();
  const NI = hi ? 150 : 52, NJ = hi ? 72 : 26, NC = hi ? 12 : 5, NS = hi ? 12 : 5;
  const Wc = body(s, NI, NJ, b);
  const xEnd = -1.3, tOf = (x: number) => (XN - x) / (XN - xEnd);
  const top = (x: number) => { const p = profile(s, tOf(x)); return p.yc + p.T; };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // dorsal
  const [df, db, dtx, dh] = s.dorsal;
  fin(b, V(df, top(df) - 0.03, 0), V(db, top(db) - 0.03, 0), V(db + dtx, top(db) + dh, 0), V(0, 0, 1), 0.035, 1, NC, NS, 0.35, 0.1);
  // second dorsal + anal (small)
  fin(b, V(-0.95, top(-0.95) - 0.01, 0), V(-1.05, top(-1.05) - 0.01, 0), V(-1.07, top(-1.0) + 0.06, 0), V(0, 0, 1), 0.01, 1, NC, Math.max(4, NS >> 1));
  const bot = (x: number) => { const p = profile(s, tOf(x)); return p.yc - p.B; };
  fin(b, V(-0.97, bot(-0.97) + 0.01, 0), V(-1.07, bot(-1.07) + 0.01, 0), V(-1.09, bot(-1.0) - 0.06, 0), V(0, 0, 1), 0.01, 1, NC, Math.max(4, NS >> 1));
  // pectorals + pelvics (both sides)
  const [pf, pb, ptx, pl] = s.pect;
  for (const sd of [-1, 1]) {
    const pr = profile(s, tOf(pf)), zR = pr.W * 0.8 * sd, yR = pr.yc - pr.B * 0.55;
    const nrm = V(0.15, 1, -0.5 * sd).normalize();
    fin(b, V(pf, yR, zR), V(pb, yR + 0.01, zR * 0.95), V(pb + ptx, yR - pl * 0.45, sd * (pr.W + pl * 0.8)), nrm, 0.04, 4, NC, NS, 0.3, 0.15);
    const pp = profile(s, tOf(-0.55));
    fin(b, V(-0.5, pp.yc - pp.B * 0.7, sd * pp.W * 0.6), V(-0.62, pp.yc - pp.B * 0.6, sd * pp.W * 0.5), V(-0.72, pp.yc - pp.B - 0.1, sd * (pp.W + 0.1)), V(0, 1, -0.6 * sd).normalize(), 0.015, 1, NC, Math.max(4, NS >> 1));
  }
  // caudal fin: upper + lower lobe (part 2)
  const cy = profile(s, 1).yc;
  fin(b, V(-1.2, cy + 0.02, 0), V(-1.32, cy, 0), V(-1.7, cy + s.caudal * 0.7, 0), V(0, 0, 1), 0.03, 2, NC, NS, 0.45, 0.05);
  fin(b, V(-1.2, cy - 0.02, 0), V(-1.32, cy, 0), V(-1.6, cy - s.caudal * 0.7 * s.caudalLow, 0), V(0, 0, 1), 0.026, 2, NC, NS, 0.35, 0.05);
  // hammerhead cephalofoil (part 6): flat lateral wing with eyes at the tips
  if (s.ceph) for (const sd of [-1, 1]) fin(b, V(1.13, 0.0, 0.0), V(0.9, 0.0, 0.0), V(1.04, 0.0, sd * s.ceph), V(0, sd, 0).normalize().set(0, 1, 0), 0.06, 6, NC, NS, -0.25, -0.15);
  // eyes (part 3)
  const eyeZ = s.ceph ? s.ceph - 0.02 : profile(s, tOf(s.eyeX)).W * 0.9;
  for (const sd of [-1, 1]) {
    const e = new THREE.SphereGeometry(s.eyeR * 0.95, hi ? 20 : 8, hi ? 14 : 6);
    e.translate(s.ceph ? 1.03 : s.eyeX, s.eyeY, sd * eyeZ);
    const base = b.P.length / 3, pa = e.attributes.position;
    for (let i = 0; i < pa.count; i++) b.v(pa.getX(i), pa.getY(i), pa.getZ(i), 0.5, 0.5, 3, 0);
    const ix = e.index!; for (let i = 0; i < ix.count; i++) b.I.push(base + ix.getX(i));
  }
  // teeth rows along the lip line (upper fixed, lower on the jaw)
  if (s.teeth) {
    const n = hi ? s.teeth : Math.max(4, s.teeth >> 1);
    for (const sd of [-1, 1]) for (let row = 0; row < (hi ? 2 : 1); row++) for (let k = 0; k < n; k++) {
      const v = (k + 0.5) / n; // 0 = mouth corner .. 1 = front
      const x = s.mouthC + 0.015 + (s.mouthF - s.mouthC - 0.02) * Math.pow(v, 0.8) - row * 0.01;
      const pr = profile(s, tOf(x)), ly = lipY(s, x, pr);
      const q = Math.min(1, Math.abs(ly - pr.yc) / Math.max(1e-3, pr.B)), nn = s.n + 0.35;
      const zs = pr.W * Math.pow(Math.max(0, 1 - Math.pow(q, nn)), 1 / nn) * (0.9 - row * 0.08);
      const inward = V(0.25 - v * 0.9, 0, -sd).normalize();
      const sizeK = (0.55 + 0.45 * Math.sin(Math.min(1, v * 1.4) * Math.PI * 0.6)) * (row ? 0.65 : 1);
      tooth(b, V(x, ly + 0.012, sd * zs), -1, inward, s.toothH * sizeK, s.toothH * 0.75 * sizeK, 0);
      tooth(b, V(x - 0.004, ly - 0.008, sd * zs * 0.97), 1, inward, s.toothH * 0.85 * sizeK, s.toothH * 0.6 * sizeK, 1);
    }
  }
  const g = b.geo();
  g.computeBoundingSphere();
  return g;
}
void mergeGeometries;
