import * as THREE from 'three';
import { Noise } from './noise';

/** Tileable 4-channel noise texture (different frequencies per channel) used by terrain/prop shaders. */
export function makeNoiseTexture(size = 256): THREE.DataTexture {
  const n = new Noise(77);
  const data = new Uint8Array(size * size * 4);
  const TAU = Math.PI * 2;
  // tileable: sample 4D torus via two circles -> use 3D noise on (cos,sin) of x plus y blend
  const per = (u: number, v: number, f: number, ch: number) => {
    const a = u * TAU, b = v * TAU, r = f / TAU;
    // approximate 4D torus with two 3D lookups blended
    return (n.n3(Math.cos(a) * r + ch * 11, Math.sin(a) * r, Math.cos(b) * r + ch * 5) + n.n3(Math.sin(b) * r + ch * 7, Math.cos(b) * r - 3, Math.sin(a) * r)) * 0.5;
  };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size, k = (j * size + i) * 4;
    const oct = (f: number, ch: number, o: number) => { let s = 0, a = 1, t = 0; for (let q = 0; q < o; q++) { s += per(u, v, f * (1 << q), ch + q) * a; t += a; a *= 0.5; } return s / t; };
    data[k] = Math.max(0, Math.min(255, (oct(4, 0, 4) * 0.9 + 0.5) * 255));
    data[k + 1] = Math.max(0, Math.min(255, (oct(8, 1, 3) * 0.9 + 0.5) * 255));
    data[k + 2] = Math.max(0, Math.min(255, (oct(16, 2, 2) * 0.9 + 0.5) * 255));
    data[k + 3] = Math.max(0, Math.min(255, (per(u, v, 32, 9) * 0.9 + 0.5) * 255));
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Tileable ocean detail normal map built from a spectrum of directional waves (integer wave numbers => seamless). */
export function makeWaterNormals(size = 256, seed = 3): THREE.DataTexture {
  const rnd = (() => { let a = seed; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })();
  const waves: { kx: number; ky: number; a: number; p: number }[] = [];
  for (let i = 0; i < 48; i++) {
    const ang = (rnd() - 0.5) * 2.2; // mostly one wind direction
    const k = 1 + Math.floor(Math.pow(rnd(), 1.6) * 22);
    const kx = Math.round(Math.cos(ang) * k), ky = Math.round(Math.sin(ang) * k);
    if (kx === 0 && ky === 0) continue;
    waves.push({ kx, ky, a: 1 / Math.pow(Math.hypot(kx, ky), 1.25), p: rnd() * Math.PI * 2 });
  }
  const H = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let h = 0; const u = i / size * Math.PI * 2, v = j / size * Math.PI * 2;
    for (const w of waves) h += w.a * Math.sin(w.kx * u + w.ky * v + w.p);
    H[j * size + i] = h;
  }
  const data = new Uint8Array(size * size * 4);
  const s = 3.5;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = H[j * size + ((i + 1) % size)] - H[j * size + ((i - 1 + size) % size)];
    const dy = H[((j + 1) % size) * size + i] - H[((j - 1 + size) % size) * size + i];
    const nx = -dx * s, ny = -dy * s, nz = 1, l = Math.hypot(nx, ny, nz);
    const k = (j * size + i) * 4;
    data[k] = (nx / l * 0.5 + 0.5) * 255; data[k + 1] = (ny / l * 0.5 + 0.5) * 255; data[k + 2] = (nz / l * 0.5 + 0.5) * 255;
    data[k + 3] = Math.max(0, Math.min(255, (H[j * size + i] * 0.35 + 0.5) * 255));
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export const CAUSTIC_GLSL = /* glsl */ `
float causticPattern(vec2 p, float t) {
  vec2 q = p; float c = 0.0;
  for (int i = 0; i < 3; i++) { q += vec2(sin(q.y * 1.9 + t * 0.5 + float(i)), cos(q.x * 1.7 - t * 0.4 - float(i) * 0.7)) * 0.5; }
  c = pow(clamp(1.0 - abs(sin(q.x * 1.4 + q.y * 1.2)) * 1.05, 0.0, 1.0), 3.0);
  vec2 r = p * 1.35 + 3.0;
  for (int i = 0; i < 3; i++) { r += vec2(cos(r.y * 1.6 - t * 0.35), sin(r.x * 1.8 + t * 0.45)) * 0.5; }
  c += 0.7 * pow(clamp(1.0 - abs(sin(r.x * 1.2 - r.y * 1.5)) * 1.05, 0.0, 1.0), 3.0);
  return c;
}
`;
