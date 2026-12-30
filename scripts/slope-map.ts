// Top-down walkability map: sea blue, land shaded relief, slopes above the climb limit red, land reachable on foot from
// the beach tinted green. usage: npx tsx scripts/slope-map.ts <out.ppm> <deg> <island>
import fs from 'node:fs';
import { makeLayout, sampleIsland } from '../src/world/islandgen';
const [out, degS, iS] = process.argv.slice(2); const d = makeLayout()[+iS]; const tanM = Math.tan(+degS * Math.PI / 180);
const B = Math.ceil(d.bound * 0.8), W = 360, G = 2 * B / W;
const H = new Float32Array(W * W);
for (let j = 0; j < W; j++) for (let k = 0; k < W; k++) H[j * W + k] = sampleIsland(d, d.cx - B + k * G, d.cz - B + j * G).h;
const ok = new Uint8Array(W * W), gr = new Float32Array(W * W);
for (let j = 1; j < W - 1; j++) for (let k = 1; k < W - 1; k++) { const c = j * W + k; const gx = (H[c + 1] - H[c - 1]) / (2 * G), gz = (H[c + W] - H[c - W]) / (2 * G); gr[c] = Math.hypot(gx, gz); ok[c] = gr[c] <= tanM ? 1 : 0; }
const seen = new Uint8Array(W * W), q: number[] = [];
for (let c = 0; c < W * W; c++) if (H[c] > 0.05 && H[c] < 1.2 && ok[c]) { seen[c] = 1; q.push(c); }
while (q.length) { const c = q.pop()!; const j = (c / W) | 0, k = c % W; for (const [a, b] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) { const jj = j + a, kk = k + b; if (jj < 1 || kk < 1 || jj >= W - 1 || kk >= W - 1) continue; const n = jj * W + kk; if (seen[n] || H[n] <= 0.05 || !ok[n]) continue; seen[n] = 1; q.push(n); } }
const buf = Buffer.alloc(W * W * 3);
let mx = 1; for (const v of H) mx = Math.max(mx, v);
for (let j = 1; j < W - 1; j++) for (let k = 1; k < W - 1; k++) { const c = j * W + k, h = H[c];
  const gx = (H[c + 1] - H[c - 1]) / (2 * G), gz = (H[c + W] - H[c - W]) / (2 * G); const ny = 1 / Math.hypot(gx, 1, gz); const sh = Math.max(0.3, (-gx * 0.6 + 0.8 - gz * 0.4) * ny);
  let col: number[];
  if (h <= 0.05) col = [20 + Math.max(0, 40 + h * 3), 70 + Math.max(0, 60 + h * 4), 120 + Math.max(0, 60 + h * 3)];
  else { const e = h / mx; const base = [190 - e * 60, 175 - e * 50, 140 - e * 30]; col = base.map(v => v * sh);
    if (!ok[c]) col = [215 * sh + 30, 50 * sh, 40 * sh]; else if (seen[c]) col = [col[0] * 0.65, col[1] * 0.95 + 25, col[2] * 0.6]; }
  for (let z = 0; z < 3; z++) buf[c * 3 + z] = Math.max(0, Math.min(255, col[z])); }
fs.writeFileSync(out, Buffer.concat([Buffer.from('P6 ' + W + ' ' + W + ' 255\n'), buf]));
