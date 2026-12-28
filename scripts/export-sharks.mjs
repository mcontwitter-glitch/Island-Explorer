// Exports the real MultiSea on-chain shark anatomy (5 species x male/female) from the
// on-chain shark engine (read-only source) into a compact binary the game loads.
import fs from 'node:fs';
import path from 'node:path';
const SRC = '/workspace/onchain-sharks/engine/shark-engine.js';
const OUT = path.resolve('public/assets/sharks');
const src = fs.readFileSync(SRC, 'utf8').split('\n');
const start = src.findIndex(l => l.startsWith("var G = window.G"));
const end = src.findIndex(l => l.startsWith('var FV = [], FI = []'));
if (start < 0 || end < 0) throw new Error('engine layout changed');
const body = src.slice(start, end).join('\n');
fs.mkdirSync(OUT, { recursive: true });
const index = [];
const chunks = [];
let offset = 0;
for (let sp = 0; sp < 5; sp++) for (let sex = 0; sex < 2; sex++) {
  const fn = new Function('window', body + '\nreturn {V:V,I:I};');
  const { V, I } = fn({ G: { sp, sex, id: 1 + sp * 2 + sex } });
  const n = V.length / 9;
  // quantized: pos f32x3 | normal i8x3 + part u8 | along,v u16x2  => 20 bytes / vertex
  const buf = new ArrayBuffer(n * 20), dv = new DataView(buf);
  for (let k = 0; k < n; k++) {
    const o = k * 20, b = k * 9;
    dv.setFloat32(o, V[b], true); dv.setFloat32(o + 4, V[b + 1], true); dv.setFloat32(o + 8, V[b + 2], true);
    const l = Math.hypot(V[b + 3], V[b + 4], V[b + 5]) || 1;
    for (let c = 0; c < 3; c++) dv.setInt8(o + 12 + c, Math.round(V[b + 3 + c] / l * 127));
    dv.setUint8(o + 15, Math.round(V[b + 8]));
    dv.setUint16(o + 16, Math.round(Math.min(1, Math.max(0, V[b + 6])) * 65535), true);
    dv.setUint16(o + 18, Math.round(Math.min(1, Math.max(0, V[b + 7])) * 65535), true);
  }
  if (n > 65535) throw new Error('too many verts');
  const i = new Uint16Array(I);
  index.push({ sp, sex, vOff: offset, vCount: n, iOff: offset + buf.byteLength, iCount: i.length });
  chunks.push(Buffer.from(buf), Buffer.from(i.buffer));
  offset += buf.byteLength + i.byteLength;
  if (offset % 4) { const pad = 4 - (offset % 4); chunks.push(Buffer.alloc(pad)); offset += pad; }
}
fs.writeFileSync(path.join(OUT, 'sharks.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(OUT, 'sharks.json'), JSON.stringify({ stride: 20, layout: 'pos f32x3, normal i8x3, part u8, along u16, v u16', meshes: index }));
console.log('sharks', index.map(m => m.vCount + '/' + m.iCount / 3).join(' '), (offset / 1024).toFixed(0) + 'KB');
