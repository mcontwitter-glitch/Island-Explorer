// Downloads the extra CC0 Poly Haven assets used by the storm rebuild into reference/storm/raw (not committed),
// then optimizes them into public/assets/storm/ (glb: meshopt + WebP, textures: 1k WebP).
// node scripts/assets/fetch-storm.mjs
import fs from 'fs'; import path from 'path'; import { execFileSync } from 'child_process';
import sharp from 'sharp';
const ROOT = new URL('../../', import.meta.url).pathname;
const RAW = ROOT + 'reference/storm/raw/', OUT = ROOT + 'public/assets/storm/';
// id -> [texture px, simplify ratio (1 = keep), max tris hint]
export const MODELS = {
  stone_fire_pit: [1024, 0.5], Lantern_01: [512, 0.3], Barrel_01: [512, 0.5], wooden_crate_01: [512, 1], tree_stump_01: [512, 0.25],
  hatchet: [512, 1], wooden_bucket_01: [512, 0.5], lifebuoy: [512, 0.5], root_cluster_01: [1024, 0.08], quiver_tree_02: [1024, 0.08],
  dead_quiver_trunk: [1024, 0.25], flower_gazania: [512, 0.12], flower_ursinia: [512, 0.07], dry_branches_medium_01: [512, 0.3],
};
// PBR texture sets: key -> Poly Haven id
export const TEX = { stone: 'stacked_stone_wall', fabric: 'fabric_pattern_07', rope: 'denim_fabric', metal: 'rusty_metal_02', mud: 'brown_mud_leaves_01', wetrock: 'rock_pitted_mossy' };
const get = async (u) => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u); if (r.ok) return Buffer.from(await r.arrayBuffer()); console.log('HTTP', r.status, u); } catch (e) { console.log('ERR', u, e.message); } await new Promise(r => setTimeout(r, 1500)); } throw new Error('fail ' + u); };
const save = async (u, p) => { if (fs.existsSync(p) && fs.statSync(p).size > 0) return; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, await get(u)); };
const files = async (id) => JSON.parse((await get('https://api.polyhaven.com/files/' + id)).toString());
fs.mkdirSync(OUT + 'tex', { recursive: true });
const only = process.argv[2];
for (const [id, [px, ratio]] of Object.entries(MODELS)) {
  if (only && only !== id) continue;
  const f = await files(id); const g = f.gltf?.['1k']?.gltf; if (!g) { console.log('no gltf', id); continue; }
  const dir = RAW + 'models/' + id + '/';
  await save(g.url, dir + id + '.gltf');
  for (const [p, v] of Object.entries(g.include || {})) await save(v.url, dir + p);
  const o = OUT + id.toLowerCase() + '.glb';
  const args = ['gltf-transform', 'optimize', dir + id + '.gltf', o, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', String(px)];
  if (ratio < 1) args.push('--simplify-ratio', String(ratio), '--simplify-error', '0.004'); else args.push('--simplify', 'false');
  execFileSync('npx', args, { stdio: 'ignore', cwd: ROOT });
  console.log('model', id, (fs.statSync(o).size / 1024).toFixed(0) + ' KB');
}
for (const [k, id] of Object.entries(TEX)) {
  if (only && only !== k) continue;
  const f = await files(id);
  for (const [s, key] of Object.entries({ diff: 'Diffuse', nor: 'nor_gl', arm: 'arm' })) {
    const e = f[key]?.['1k']?.jpg || f[key]?.['1k']?.png; if (!e) { console.log('missing', id, key); continue; }
    const raw = RAW + 'tex/' + k + '_' + s + '.' + (f[key]['1k'].jpg ? 'jpg' : 'png');
    await save(e.url, raw);
    await sharp(raw).resize(1024, 1024, { fit: 'inside' }).webp({ quality: s === 'nor' ? 90 : 84 }).toFile(OUT + 'tex/' + k + '_' + s + '.webp');
  }
  console.log('tex', k, id);
}
console.log('done');
