// Reachable-land check: flood fill of walkable cells from the beach for sampled islands.
// usage: npx tsx scripts/reach.ts [maxSlopeDeg=52] [islands...]
import { makeLayout, sampleIsland } from '../src/world/islandgen';
const defs = makeLayout();
const deg = +(process.argv[2] || 52);
const pick = process.argv.slice(3).map(Number);
const G = 1.5, tanM = Math.tan(deg * Math.PI / 180);
const byBiome: Record<string, number[]> = {};
for (const d of defs) (byBiome[d.biome] ||= []).push(d.idx);
const list = pick.length ? pick : [0, ...Object.values(byBiome).map(a => a.filter(i => i).slice(0, 2)).flat()];
let tl = 0, tr = 0, tray = 0, trok = 0;
const rows: string[] = [];
for (const i of list) {
  const d = defs[i]; const B = Math.ceil(d.bound * 0.85); const W = Math.ceil(2 * B / G);
  const H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let k = 0; k < W; k++) H[j * W + k] = sampleIsland(d, d.cx - B + k * G, d.cz - B + j * G).h;
  // a cell is walkable when its surface slope (gradient magnitude, like the controller's normal test) is under the limit
  const ok = new Uint8Array(W * W);
  for (let j = 1; j < W - 1; j++) for (let k = 1; k < W - 1; k++) { const c = j * W + k; const gx = (H[c + 1] - H[c - 1]) / (2 * G), gz = (H[c + W] - H[c - W]) / (2 * G); ok[c] = Math.hypot(gx, gz) <= tanM ? 1 : 0; }
  const seen = new Uint8Array(W * W); const q: number[] = [];
  let land = 0, high = 0, maxH = -1e9;
  for (let c = 0; c < W * W; c++) { const h = H[c]; if (h > 0.05) { land++; if (h > 8) high++; maxH = Math.max(maxH, h); if (h < 1.2 && ok[c]) { seen[c] = 1; q.push(c); } } }
  let reach = 0, rHigh = 0, rMax = 0;
  while (q.length) {
    const c = q.pop()!; const h = H[c]; reach++; if (h > 8) rHigh++; rMax = Math.max(rMax, h);
    const j = (c / W) | 0, k = c % W;
    for (const [dj, dk] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
      const jj = j + dj, kk = k + dk; if (jj < 0 || kk < 0 || jj >= W || kk >= W) continue;
      const n = jj * W + kk; if (seen[n] || H[n] <= 0.05 || !ok[n]) continue;
      seen[n] = 1; q.push(n);
    }
  }
  // direct routes: rays from the beach straight toward the centre, walkable all the way to the interior (sd > 0.3 R)?
  let rays = 0, rok = 0;
  for (let a = 0; a < 72; a++) { const ang = a / 72 * Math.PI * 2; let r0 = -1;
    for (let r = d.bound; r > 0; r -= 0.5) { const s = sampleIsland(d, d.cx + Math.cos(ang) * r, d.cz + Math.sin(ang) * r); if (s.sd > 0.5) { r0 = r; break; } }
    if (r0 < 0) continue; rays++; let ok = true, ph = sampleIsland(d, d.cx + Math.cos(ang) * r0, d.cz + Math.sin(ang) * r0).h;
    for (let r = r0 - 1; r > 0; r -= 1) { const s = sampleIsland(d, d.cx + Math.cos(ang) * r, d.cz + Math.sin(ang) * r); if (Math.abs(s.h - ph) > tanM) { ok = false; break; } ph = s.h; if (s.sd > d.R * 0.3) break; }
    if (ok) rok++; }
  tray += rays; trok += rok;
  tl += land; tr += reach;
  rows.push(`#${i} ${d.biome.padEnd(8)} R${d.R} land ${Math.round(land*G*G)}m2 reach ${(100*reach/land).toFixed(1)}% high(>8m) ${high?(100*rHigh/high).toFixed(1):'-'}% maxH ${maxH.toFixed(0)} reachMaxH ${rMax.toFixed(0)} directCoast ${(100*rok/Math.max(1,rays)).toFixed(0)}%`);
}
console.log(rows.join('\n'));
console.log('slope limit', deg, 'deg; overall reach', (100 * tr / tl).toFixed(1) + '%', 'direct beach-to-interior routes', (100 * trok / tray).toFixed(0) + '%');
