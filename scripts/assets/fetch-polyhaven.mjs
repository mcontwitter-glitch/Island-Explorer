
// Downloads CC0 assets from Poly Haven into reference/ph/raw (not committed); processed outputs go to public/assets.
import fs from 'fs'; import path from 'path';
const RAW = new URL('../../reference/ph/raw/', import.meta.url).pathname;
const TEX = {"sand":"sand_01","wetsand":"damp_beach_sand","grass":"rocky_terrain_02","rock":"seaside_rock","moss":"mossy_rock","snow":"snow_02","volcanic":"dark_rock","sandstone":"cliff_side","forest":"forest_ground_04","planks":"weathered_planks","walls":"brown_planks_03","thatch":"thatch_roof_angled","bark":"bark_willow","palmbark":"palm_tree_bark","roughwood":"rough_wood","coral":"coral_ground_02"};
const MODELS = ['island_tree_01','island_tree_02','island_tree_03','coast_rocks_01','coast_rocks_02','namaqualand_boulder_02','namaqualand_boulder_05','rock_moss_set_01','grass_medium_01','grass_medium_02','fern_02','shrub_01','shrub_02','lambis_shell','dead_tree_trunk','ship_pinnace','modular_wooden_pier','pachira_aquatica_01','fir_tree_01','pine_tree_01'];
const HDRI = 'kloofendal_48d_partly_cloudy_puresky';
const get = async (u) => { for (let i=0;i<4;i++) { try { const r = await fetch(u); if (r.ok) return Buffer.from(await r.arrayBuffer()); console.log('HTTP', r.status, u); } catch(e) { console.log('ERR', u, e.message); } await new Promise(r=>setTimeout(r,1500)); } throw new Error('fail '+u); };
const save = async (u, p) => { if (fs.existsSync(p) && fs.statSync(p).size > 0) return; fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, await get(u)); };
const files = async (id) => JSON.parse((await get('https://api.polyhaven.com/files/' + id)).toString());
const info = {};
for (const [k, id] of Object.entries(TEX)) {
  const f = await files(id);
  const want = { diff: 'Diffuse', nor: 'nor_gl', rough: 'Rough', ao: 'AO', arm: 'arm', disp: 'Displacement' };
  for (const [s, key] of Object.entries(want)) { const e = f[key]?.['1k']?.jpg || f[key]?.['1k']?.png; if (e) await save(e.url, RAW + 'tex/' + k + '_' + s + '.' + (f[key]['1k'].jpg ? 'jpg' : 'png')); }
  console.log('tex', k, id);
}
for (const id of MODELS) {
  try {
    const f = await files(id); const g = f.gltf?.['1k']?.gltf; if (!g) { console.log('no gltf', id); continue; }
    const dir = RAW + 'models/' + id + '/';
    await save(g.url, dir + id + '.gltf');
    for (const [p, v] of Object.entries(g.include || {})) await save(v.url, dir + p);
    console.log('model', id);
  } catch (e) { console.log('model fail', id, e.message); }
}
const h = await files(HDRI); await save(h.hdri['2k'].hdr.url, RAW + 'hdri/' + HDRI + '_2k.hdr'); await save(h.hdri['1k'].hdr.url, RAW + 'hdri/' + HDRI + '_1k.hdr');
console.log('done');
