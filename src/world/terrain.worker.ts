/// <reference lib="webworker" />
import { makeLayout, sampleIsland, surface, seabed, scatter, findFallSite, WORLD_HALF, Sample } from './islandgen';
const defs = makeLayout();
const sm: Sample = { h: 0, sd: 0, t: 0, special: 0, strata: 0 };

function grid(n: number, x0: number, z0: number, size: number, hf: (x: number, z: number) => number) {
  const v = n + 1, H = new Float32Array(v * v), sp = size / n;
  for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) H[j * v + i] = hf(x0 + i * sp, z0 + j * sp);
  const Nm = new Int8Array(v * v * 3);
  for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
    const hl = H[j * v + Math.max(0, i - 1)], hr = H[j * v + Math.min(n, i + 1)];
    const hd = H[Math.max(0, j - 1) * v + i], hu = H[Math.min(n, j + 1) * v + i];
    const dx = (hr - hl) / ((Math.min(n, i + 1) - Math.max(0, i - 1)) * sp), dz = (hu - hd) / ((Math.min(n, j + 1) - Math.max(0, j - 1)) * sp);
    const l = Math.hypot(dx, 1, dz);
    const k = (j * v + i) * 3;
    Nm[k] = Math.round(-dx / l * 127); Nm[k + 1] = Math.round(1 / l * 127); Nm[k + 2] = Math.round(-dz / l * 127);
  }
  return { H, Nm, sp };
}

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  const post = (data: any, tr: Transferable[]) => (self as any).postMessage({ id: m.id, ...data }, tr);
  if (m.job === 'land' || m.job === 'skirt') {
    const d = defs[m.idx];
    const isSkirt = m.job === 'skirt';
    const B = isSkirt ? d.bound + 170 : d.bound;
    const n = m.n, v = n + 1;
    const x0 = d.cx - B, z0 = d.cz - B;
    const g = grid(n, x0, z0, 2 * B, (x, z) => sampleIsland(d, x, z, sm).h);
    const C = new Float32Array(v * v * 3), M = new Uint8Array(v * v * 4);
    for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
      const x = x0 + i * g.sp, z = z0 + j * g.sp, k = j * v + i;
      const s = sampleIsland(d, x, z, sm);
      surface(d, x, z, s, g.Nm[k * 3 + 1] / 127, C, k * 3, M, k * 4);
    }
    const Y = new Float32Array(g.H);
    if (isSkirt) {
      const inner = d.bound - g.sp * 1.01;
      for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
        const x = x0 + i * g.sp - d.cx, z = z0 + j * g.sp - d.cz;
        if (Math.abs(x) < inner && Math.abs(z) < inner) Y[j * v + i] -= 40;
      }
    } else {
      for (let i = 0; i < v; i++) { Y[i] -= 3; Y[n * v + i] -= 3; Y[i * v] -= 3; Y[i * v + n] -= 3; }
    }
    post({ x0, z0, size: 2 * B, n, Y, H: g.H, N: g.Nm, C, M }, [Y.buffer, g.H.buffer, g.Nm.buffer, C.buffer, M.buffer]);
  } else if (m.job === 'seabed') {
    const n = m.n, v = n + 1, B = WORLD_HALF + 600;
    const g = grid(n, -B, -B, 2 * B, (x, z) => seabed(x, z));
    const C = new Float32Array(v * v * 3);
    for (let k = 0; k < v * v; k++) {
      const h = g.H[k], f = Math.exp((h + 60) * 0.02);
      C[k * 3] = 0.42 * f; C[k * 3 + 1] = 0.38 * f; C[k * 3 + 2] = 0.27 * f;
    }
    // sink the seabed under island skirts slightly to avoid z-fighting
    for (const d of defs) {
      const BB = d.bound + 170;
      for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) {
        const x = -B + i * g.sp, z = -B + j * g.sp;
        if (Math.abs(x - d.cx) < BB - g.sp && Math.abs(z - d.cz) < BB - g.sp) g.H[j * v + i] -= 6;
      }
    }
    post({ x0: -B, z0: -B, size: 2 * B, n, Y: g.H, N: g.Nm, C }, [g.H.buffer, g.Nm.buffer, C.buffer]);
  } else if (m.job === 'heightRect') {
    // depth texture rectangle for the water shader (shore foam + transparency)
    const d = defs[m.idx];
    const T = m.texSize, texel = (2 * WORLD_HALF) / T;
    const B = d.bound + 60;
    const i0 = Math.max(0, Math.floor((d.cx - B + WORLD_HALF) / texel)), i1 = Math.min(T - 1, Math.ceil((d.cx + B + WORLD_HALF) / texel));
    const j0 = Math.max(0, Math.floor((d.cz - B + WORLD_HALF) / texel)), j1 = Math.min(T - 1, Math.ceil((d.cz + B + WORLD_HALF) / texel));
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    const out = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = -WORLD_HALF + (i0 + i + 0.5) * texel, z = -WORLD_HALF + (j0 + j + 0.5) * texel;
      out[j * w + i] = sampleIsland(d, x, z, sm).h;
    }
    post({ i0, j0, w, h, data: out }, [out.buffer]);
  } else if (m.job === 'seabedTex') {
    const T = m.texSize, texel = (2 * WORLD_HALF) / T;
    const out = new Float32Array(T * T);
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) out[j * T + i] = seabed(-WORLD_HALF + (i + 0.5) * texel, -WORLD_HALF + (j + 0.5) * texel);
    post({ data: out }, [out.buffer]);
  } else if (m.job === 'scatter') {
    const d = defs[m.idx];
    const props = scatter(d);
    const fall = d.extra.endsWith('Fall') ? findFallSite(d) : null;
    post({ props, fall }, Object.values(props).map(a => (a as Float32Array).buffer));
  }
};
