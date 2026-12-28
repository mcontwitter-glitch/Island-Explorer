// Picks real MultiSea "Multi Islands" + "Lil Foots" NFTs (traits + thumbnails) from the
// MultiSea site data (read-only) and writes the game's world roster.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const MS = '/workspace/ms-6551-launch/public';
const load = p => JSON.parse(fs.readFileSync(path.join(MS, p), 'utf8'));
const isl = load('data/multi-islands/items.min.json');
const lf = load('data/lil-foots/items.min.json');
const tr = (col, it) => Object.fromEntries(col.types.map((t, k) => [t, it[4][k] < 0 ? 'None' : col.vals[k][it[4][k]]]));
const islands = isl.i.map(it => ({ id: it[0], rank: it[1], traits: tr(isl, it) }));
const BIOMES = ['Slime', 'Mountain', 'Frozen', 'Desert', 'Lava', 'Diamond'];
const pick = [];
pick.push(islands.find(i => i.id === 32));
for (let round = 0; pick.length < 24; round++) for (const b of BIOMES) {
  if (pick.length >= 24) break;
  const c = islands.filter(i => i.traits.Biome === b && !pick.includes(i));
  // spread over extras/weather for variety
  c.sort((a, b2) => ((a.id * 7919 + round * 31) % 101) - ((b2.id * 7919 + round * 31) % 101));
  if (c[0]) pick.push(c[0]);
}
const foots = lf.i.map(it => ({ id: it[0], traits: tr(lf, it) }));
const byFur = {};
for (const f of foots) (byFur[f.traits['Fur type']] ||= []).push(f);
const furs = Object.keys(byFur);
const residents = [];
// player: a red (Lava fur) Lil Foot
const player = byFur['Lava'].find(f => f.traits.Head !== 'None') || byFur['Lava'][0];
for (let k = 0; residents.length < 24; k++) {
  const fur = furs[k % furs.length];
  const f = byFur[fur][(Math.floor(k / furs.length) * 3 + 1) % byFur[fur].length];
  if (f && f !== player && !residents.includes(f)) residents.push(f); else if (k > 500) break;
}
const outImg = path.resolve('public/assets/nft');
fs.mkdirSync(outImg, { recursive: true });
for (const i of pick) fs.copyFileSync(path.join(MS, 'img/multi-islands/m', i.id + '.webp'), path.join(outImg, 'island-' + i.id + '.webp'));
for (const f of [player, ...residents]) fs.copyFileSync(path.join(MS, 'img/lil-foots/m', f.id + '.webp'), path.join(outImg, 'lilfoot-' + f.id + '.webp'));
// shrink thumbnails for the HUD cards (256px webp)
execFileSync('python3', ['-c', "import sys,glob\nfrom PIL import Image\nfor f in glob.glob(sys.argv[1]+'/*.webp'):\n im=Image.open(f).convert('RGB'); im.thumbnail((256,256)); im.save(f,'WEBP',quality=82)", outImg]);
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/roster.json', JSON.stringify({ islands: pick, player, residents }, null, 1));
console.log(pick.map(i => i.id + ':' + i.traits.Biome + '/' + i.traits.Extra + '/' + i.traits.Weather).join(' '));
console.log(player.id, player.traits['Fur type'], player.traits.Head, '|', residents.map(f => f.id + ':' + f.traits['Fur type'] + '/' + f.traits.Head).join(' '));
