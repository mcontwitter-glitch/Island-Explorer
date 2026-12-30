// Three-free feature layout (summit, lava rivers, snow line): shared by the terrain shader, prop scatter (workers) and features.ts
import { IslandDef, islandHeight, trailW } from './islandgen';
import { mulberry32 } from '../core/noise';

export interface FeatureParams { px: number; pz: number; top: number; rimR: number; angles: number[]; snowH: number }
const cache = new Map<number, FeatureParams>();

/** Summit, crater radius, lava river headings (chosen between walking corridors) and snow line. Deterministic. */
export function featureParams(d: IslandDef): FeatureParams {
  const c = cache.get(d.idx); if (c) return c;
  const H = (x: number, z: number) => islandHeight(d, x, z);
  let px = d.cx, pz = d.cz, ph = -1e9;
  const st = Math.max(3, d.bound / 26);
  for (let z = d.cz - d.bound; z <= d.cz + d.bound; z += st) for (let x = d.cx - d.bound; x <= d.cx + d.bound; x += st) { const h = H(x, z); if (h > ph) { ph = h; px = x; pz = z; } }
  let rimR = 6;
  if (d.biome === 'Lava') { let best = -1e9; for (let r = 2; r < 40; r += 1) { let s = 0; for (let a = 0; a < 8; a++) s += H(px + Math.cos(a * 0.785) * r, pz + Math.sin(a * 0.785) * r); s /= 8; if (s > best) { best = s; rimR = r; } } }
  rimR = Math.max(4, Math.min(rimR, 18));
  const angles: number[] = [];
  if (d.biome === 'Lava') {
    const n = d.R > 140 ? 6 : d.R > 80 ? 5 : 4;
    const rnd = mulberry32(d.seed * 17 + 3);
    const cand: { a: number; w: number }[] = [];
    for (let j = 0; j < 72; j++) {
      const a = j / 72 * Math.PI * 2; let w = 0, land = 0;
      for (let r = rimR + 4; r < d.bound; r += 5) { const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r; if (H(x, z) < 1) break; land++; w += trailW(d, x - d.cx, z - d.cz); }
      cand.push({ a, w: w / Math.max(1, land) - land * 0.004 + rnd() * 0.05 });
    }
    cand.sort((p, q) => p.w - q.w);
    for (const c of cand) { if (angles.length >= n) break; if (angles.every(s => Math.abs(Math.atan2(Math.sin(s - c.a), Math.cos(s - c.a))) > Math.PI * 2 / (n + 2.2))) angles.push(c.a); }
  }
  const snowH = d.biome === 'Frozen' ? 1.5 : d.biome === 'Mountain' ? Math.max(2.5, ph * 0.38) : 1e4;
  const fp = { px, pz, top: ph, rimR, angles, snowH };
  cache.set(d.idx, fp); return fp;
}

/** GLSL-identical lava river mask (0..1), used to keep props out of the rivers. */
export function lavaMask(d: IslandDef, x: number, z: number): number {
  if (d.biome !== 'Lava') return 0;
  const p = featureParams(d);
  const dx = x - p.px, dz = z - p.pz, rr = Math.hypot(dx, dz), an = Math.atan2(dz, dx);
  let m = rr < p.rimR * 1.05 ? 1 : 0;
  for (let i = 0; i < p.angles.length; i++) {
    const wig = (Math.sin(rr * 0.045 + i * 2.3) * 0.16 + Math.sin(rr * 0.11 + i * 5.1) * 0.07) * Math.min(1, rr / 30);
    let da = an - p.angles[i] - wig; da = Math.atan2(Math.sin(da), Math.cos(da));
    const lat = Math.abs(da) * rr, w = 4.0 + rr * 0.085;
    m = Math.max(m, 1 - Math.min(1, Math.max(0, (lat - w * 0.55) / (w * 0.45))));
  }
  return m;
}

