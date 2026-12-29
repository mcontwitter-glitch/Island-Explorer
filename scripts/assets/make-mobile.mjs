// Builds the phone asset set under public/assets/m/ (same layout, smaller textures, small sky).
// node scripts/assets/make-mobile.mjs     (needs sharp + @gltf-transform/cli from devDependencies)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import * as THREE from 'three';
const SRC = 'public/assets', DST = 'public/assets/m';
const mk = (p) => fs.mkdirSync(path.dirname(p), { recursive: true });
// 1) flat textures -> 512 px webp
for (const f of fs.readdirSync(SRC + '/tex')) { if (!f.endsWith('.webp')) continue; const o = DST + '/tex/' + f; mk(o);
  await sharp(SRC + '/tex/' + f).resize(512, 512, { fit: 'inside' }).webp({ quality: 82 }).toFile(o); }
// 2) glTF models -> textures capped (512 props, 1024 hero character)
const glbs = [...fs.readdirSync(SRC + '/models').filter(f => f.endsWith('.glb')).map(f => ['models/' + f, 512]), ['lilfoot/king_lil_foot.glb', 1024], ['sharks/gw_hi.glb', 512], ['sharks/gw_lo.glb', 512]];
for (const [rel, px] of glbs) { const o = DST + '/' + rel; mk(o);
  execFileSync('node', ['scripts/assets/mobile-glb.mjs', SRC + '/' + rel, o, String(px)], { stdio: 'inherit' }); }
// 3) sky: 2k HDR -> 512x256 RGBE (flat scanlines)
{ const buf = fs.readFileSync(SRC + '/hdri/sky_2k.hdr'); const ld = new HDRLoader(); ld.setDataType(THREE.FloatType);
  const t = ld.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)); const W = t.width, H = t.height, d = t.data;
  const w = 512, h = 256, sx = W / w, sy = H / h; const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, g = 0, b = 0, n = 0;
    for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) { const k = ((y * sy + j) * W + (x * sx + i)) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; }
    r /= n; g /= n; b /= n; const m = Math.max(r, g, b); const o = (y * w + x) * 4;
    if (m < 1e-32) { out.fill(0, o, o + 4); continue; } const e = Math.ceil(Math.log2(m) + 1e-9); const s = 256 / Math.pow(2, e);
    out[o] = Math.min(255, r * s); out[o + 1] = Math.min(255, g * s); out[o + 2] = Math.min(255, b * s); out[o + 3] = e + 128; }
  const head = Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ' + h + ' +X ' + w + '\n');
  const o = DST + '/hdri/sky_2k.hdr'; mk(o); fs.writeFileSync(o, Buffer.concat([head, out])); }
let tot = 0, totSrc = 0; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
for (const f of walk(DST)) { tot += fs.statSync(f).size; totSrc += fs.statSync(f.replace('/m/', '/')).size; }
console.log('mobile set', (tot / 1e6).toFixed(1), 'MB vs', (totSrc / 1e6).toFixed(1), 'MB');
