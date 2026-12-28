// Dev helper: top-down shaded relief of islands to check shapes quickly (writes PPM files to preview/)
import fs from 'node:fs';
import { makeLayout, sampleIsland, surface, seabed } from '../src/world/islandgen';
const defs = makeLayout();
console.log(defs.map(d => d.name + ' ' + d.biome + ' R' + d.R + ' @' + Math.round(d.cx) + ',' + Math.round(d.cz) + ' b' + d.bound).join('\n'));
fs.mkdirSync('preview', { recursive: true });
const which = process.argv.slice(2).map(Number);
for (const i of which.length ? which : [0]) {
  const d = defs[i]; const W = 400; const B = d.bound;
  const buf = Buffer.alloc(W * W * 3); const col = new Float32Array(3); const mat = new Uint8Array(4);
  const t0 = Date.now(); const H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let k = 0; k < W; k++) H[j * W + k] = sampleIsland(d, d.cx - B + 2 * B * k / W, d.cz - B + 2 * B * j / W).h;
  const sp = 2 * B / W;
  for (let j = 1; j < W - 1; j++) for (let k = 1; k < W - 1; k++) {
    const x = d.cx - B + 2 * B * k / W, z = d.cz - B + 2 * B * j / W;
    const s = sampleIsland(d, x, z);
    const dx = (H[j * W + k + 1] - H[j * W + k - 1]) / (2 * sp), dz = (H[(j + 1) * W + k] - H[(j - 1) * W + k]) / (2 * sp);
    const ny = 1 / Math.hypot(dx, 1, dz);
    surface(d, x, z, s, ny, col, 0, mat, 0);
    const shade = Math.max(0.25, (-dx * 0.5 + 1 * 0.8 - dz * 0.3) * ny);
    for (let c = 0; c < 3; c++) {
      let v = col[c] * shade * 1.3; if (s.h < 0) v = v * 0.5 + [0.02, 0.15, 0.25][c] * 0.6;
      buf[(j * W + k) * 3 + c] = Math.min(255, Math.pow(Math.max(0, v), 1 / 2.2) * 255);
    }
  }
  fs.writeFileSync('preview/hm-' + i + '.ppm', Buffer.concat([Buffer.from('P6 ' + W + ' ' + W + ' 255\n'), buf]));
  let mx = -1e9; for (const v of H) mx = Math.max(mx, v);
  console.log('island', i, 'max h', mx.toFixed(1), 'ms', Date.now() - t0);
}
