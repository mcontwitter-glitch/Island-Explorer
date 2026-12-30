import * as THREE from 'three';
import type { Collider } from '@dimforge/rapier3d-compat';
import { IslandDef, PropKind, Biome, sampleIsland, islandHeight } from './islandgen';
import * as G from './propgeo';
import * as HD from './hdgeo';
import { GFX } from '../core/quality';
import { LAYER_NO_REFLECT } from './reflection';
import { underwaterMaterial } from './env';
import { Physics } from '../core/physics';
import { RES, Resource } from '../game/content';
import { A, fitted, addWind, makeImpostor } from './assets';
import { palmGeometry } from './palm';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as RP from './realprops';
import { on, LAYER } from '../core/layers';

export const propUniforms = { uTime: { value: 0 } };

function swayMaterial(opts: THREE.MeshStandardMaterialParameters, swayAmp: number, mode: 'wind' | 'water' | 'bob' = 'wind', emissiveFromColor = 0) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = propUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 ip = vec3(0.0);
  #ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  #endif
  float ph = ip.x * 0.137 + ip.z * 0.171;
  float s = sway * sway;
  ${mode === 'wind' ? `
  float gust = 0.6 + 0.4 * sin(uTime * 0.35 + ip.x * 0.01);
  transformed.x += (sin(uTime * 1.8 + ph) * 0.6 + sin(uTime * 3.7 + ph * 2.0) * 0.25) * ${swayAmp.toFixed(3)} * s * gust;
  transformed.z += (cos(uTime * 1.4 + ph * 1.3) * 0.5) * ${swayAmp.toFixed(3)} * s * gust;` : mode === 'water' ? `
  transformed.x += sin(uTime * 0.7 + ph + position.y * 0.25) * ${swayAmp.toFixed(3)} * s;
  transformed.z += cos(uTime * 0.55 + ph * 1.7 + position.y * 0.2) * ${swayAmp.toFixed(3)} * 0.7 * s;` : `
  transformed.y += sin(uTime * 0.45 + ph) * 0.45; transformed.x += sin(uTime * 0.3 + ph) * 0.15;`}
}`);
    if (emissiveFromColor > 0) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ' + emissiveFromColor.toFixed(2) + ';');
  };
  m.customProgramCacheKey = () => 'sway-' + mode + swayAmp + '-' + emissiveFromColor;
  return m;
}

// natural mineral body colours (absorption tint of the transmissive gem material): aquamarine, amethyst, citrine, rose quartz, green fluorite
const CRYSTAL_COL: Record<string, string> = { Blue: '#a8cfe8', Purple: '#b493d8', Gold: '#ecd08c', Red: '#e6a6b0', Green: '#a8dcb4' };
const GRASS_TINT: Record<Biome, string> = { Mountain: '#4f8a32', Frozen: '#c8d8e0', Desert: '#b8a45a', Slime: '#6abf22', Lava: '#5a5048', Diamond: '#86d0a4' };
const ROCK_TINT: Record<Biome, string> = { Mountain: '#9a958e', Frozen: '#8a96a6', Desert: '#c8875a', Slime: '#7a8068', Lava: '#4a403a', Diamond: '#e4e0ee' };
const BUSH_TINT: Record<Biome, string> = { Mountain: '#3f7a30', Frozen: '#5a7a6a', Desert: '#7a8a3a', Slime: '#5ab020', Lava: '#4a3a30', Diamond: '#d49ad0' };
const CORALS = ['#ff7a5a', '#ff5aa8', '#ffb43a', '#b45aff', '#5ad0ff', '#ff3a5a', '#f0f060'];
const FLOWERS = ['#ff6fa8', '#ffd23a', '#ffffff', '#b78cff', '#ff8a3a'];

interface KindDef { geo: () => THREE.BufferGeometry; lowGeo?: () => THREE.BufferGeometry; lowMat?: () => THREE.Material | THREE.Material[]; farGeo?: () => THREE.BufferGeometry; farMat?: () => THREE.Material | THREE.Material[]; mid?: number; mat: () => THREE.Material | THREE.Material[]; far: number; near?: number; cards?: boolean; noReflect?: boolean; shadow?: boolean; under?: boolean; harvest?: { give: Partial<Record<Resource, number>>; time: number; verb: string; label: string }; collide?: { type: 'cyl' | 'ball'; r: number; h?: number }; tint?: (d: IslandDef, r: () => number) => string | null; scaleY?: 'kelp' }

const matCache = new Map<string, THREE.Material>();
const cm = (k: string, f: () => THREE.Material) => { let m = matCache.get(k); if (!m) { m = f(); matCache.set(k, m); } return m; };
const geoCache = new Map<string, THREE.BufferGeometry>();
const cg = (k: string, f: () => THREE.BufferGeometry) => { let g = geoCache.get(k); if (!g) { g = f(); geoCache.set(k, g); } return g; };

let LEAF_TEX: THREE.Texture | null = null;
const leafTex = () => (LEAF_TEX ||= HD.makeLeafTexture());
const foliage = () => cm('foliage', () => swayMaterial({ roughness: 0.85 }, 0.18, 'wind', 0.05));
const leaves = () => cm('leaves', () => swayMaterial({ roughness: 0.78, map: leafTex(), alphaTest: 0.42, side: THREE.DoubleSide }, 0.22, 'wind', 0.07));
const tree = (): THREE.Material[] => [foliage() as THREE.Material, leaves() as THREE.Material];
export const treeMaterials = (): THREE.Material[] => tree();
const leafDepth = () => cm('leafDepth', () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex(), alphaTest: 0.42 }));
const solid = () => cm('solid', () => swayMaterial({ roughness: 0.9 }, 0.0));
const crystalM = () => cm('crystal', () => swayMaterial({ roughness: 0.08, metalness: 0.0, envMapIntensity: 1.8, transparent: false }, 0, 'wind', 0.04));
const slimeM = () => cm('slime', () => swayMaterial({ roughness: 0.06, envMapIntensity: 1.4 }, 0.02, 'wind', 0.0));
const obsidianM = () => cm('obsid', () => swayMaterial({ roughness: 0.06, metalness: 0.4, envMapIntensity: 2.5 }, 0));
const grassM = () => cm('grass', () => swayMaterial({ roughness: 0.95, side: THREE.DoubleSide }, 0.22));
const reefM = () => cm('reef', () => RP.triDetail(underwaterMaterial(swayMaterial({ roughness: 0.8, side: THREE.DoubleSide, color: '#b8b890' }, 0.35, 'water')), 'coral', 2.4, 0.8));
const kelpM = () => cm('kelp', () => underwaterMaterial(swayMaterial({ roughness: 0.55, side: THREE.DoubleSide, color: '#b8964e' }, 0.9, 'water', 0.35)));
const coralM = () => cm('coral', () => RP.triDetail(underwaterMaterial(swayMaterial({ roughness: 0.85 }, 0.0, 'water', 0.0)), 'coral', 1.8, 1.0));
const floatM = () => cm('float', () => swayMaterial({ roughness: 0.9 }, 0, 'bob'));

const WOOD = (n: number, extra: Partial<Record<Resource, number>> = {}) => ({ give: { wood: n, ...extra }, time: 1.4, verb: 'Chop', label: 'tree' });
export const KINDS: Record<PropKind, KindDef> = {
  pine: { geo: () => cg('pine', () => HD.coniferGeo(0, false)), lowGeo: () => cg('pineL', () => HD.coniferGeo(1, false)), mat: tree, cards: true, near: 55, far: 2600, shadow: true, harvest: { ...WOOD(3), label: 'pine tree' }, collide: { type: 'cyl', r: 0.35, h: 3 } },
  snowpine: { geo: () => cg('spine', () => HD.coniferGeo(0, true)), lowGeo: () => cg('spineL', () => HD.coniferGeo(1, true)), mat: tree, cards: true, near: 55, far: 2600, shadow: true, harvest: { ...WOOD(3), label: 'snowy pine' }, collide: { type: 'cyl', r: 0.35, h: 3 } },
  oak: { geo: () => cg('oak', () => HD.broadleafGeo(0, 'green')), lowGeo: () => cg('oakL', () => HD.broadleafGeo(1, 'green')), mat: tree, cards: true, near: 55, far: 2600, shadow: true, harvest: { ...WOOD(4), label: 'oak tree' }, collide: { type: 'cyl', r: 0.45, h: 3 } },
  palm: { geo: () => cg('palm', () => HD.palmHDGeo(0)), lowGeo: () => cg('palmL', () => HD.palmHDGeo(1)), mat: tree, cards: true, near: 55, far: 2600, shadow: true, harvest: { ...WOOD(2, { fiber: 2 }), label: 'palm tree' }, collide: { type: 'cyl', r: 0.3, h: 3 } },
  cactus: { geo: () => cg('cactus', () => G.cactusGeo(0)), lowGeo: () => cg('cactusL', () => G.cactusGeo(1)), mat: solid, far: 1800, shadow: true, harvest: { give: { fiber: 3 }, time: 1.0, verb: 'Harvest', label: 'cactus' }, collide: { type: 'cyl', r: 0.45, h: 2 } },
  slimetree: { geo: () => cg('stree', () => HD.broadleafGeo(0, 'slime', 5)), lowGeo: () => cg('streeL', () => HD.broadleafGeo(1, 'slime', 5)), mat: () => [slimeM(), leaves()], cards: true, near: 55, far: 2600, shadow: true, harvest: { ...WOOD(2, { slime: 2 }), label: 'slime tree' }, collide: { type: 'cyl', r: 0.45, h: 3 } },
  deadtree: { geo: () => cg('dead', () => G.deadTreeGeo(0)), lowGeo: () => cg('deadL', () => G.deadTreeGeo(1)), mat: solid, far: 2000, shadow: true, harvest: { ...WOOD(3), label: 'charred tree' }, collide: { type: 'cyl', r: 0.35, h: 3 } },
  crystaltree: { geo: () => cg('ctree', () => HD.broadleafGeo(0, 'blossom', 7)), lowGeo: () => cg('ctreeL', () => HD.broadleafGeo(1, 'blossom', 7)), mat: tree, cards: true, near: 55, far: 2600, shadow: true, harvest: { ...WOOD(2, { crystal: 1 }), label: 'prism tree' }, collide: { type: 'cyl', r: 0.45, h: 3 } },
  rock: { geo: () => cg('rock', () => HD.rockHDGeo(1, 0, 0.62, false)), lowGeo: () => cg('rockL', () => HD.rockHDGeo(1, 1, 0.62, false)), mat: solid, far: 320, near: 50, shadow: true, harvest: { give: { stone: 2 }, time: 1.3, verb: 'Mine', label: 'rock' }, collide: { type: 'ball', r: 0.7 }, tint: d => ROCK_TINT[d.biome] },
  boulder: { geo: () => cg('boulder', () => HD.rockHDGeo(7, 0, 0.75)), lowGeo: () => cg('boulderL', () => HD.rockHDGeo(7, 1, 0.75)), mat: solid, far: 900, near: 80, shadow: true, harvest: { give: { stone: 5 }, time: 2.4, verb: 'Mine', label: 'boulder' }, collide: { type: 'ball', r: 1.8 }, tint: d => ROCK_TINT[d.biome] },
  obsidian: { geo: () => cg('obs', () => G.obsidianGeo()), mat: obsidianM, far: 900, shadow: true, harvest: { give: { obsidian: 2 }, time: 1.6, verb: 'Mine', label: 'obsidian' }, collide: { type: 'ball', r: 0.7 } },
  icespike: { geo: () => cg('ice', () => G.iceSpikeGeo()), mat: crystalM, far: 1200, shadow: true, harvest: { give: { ice: 2 }, time: 1.2, verb: 'Mine', label: 'ice spike' }, collide: { type: 'ball', r: 0.8 } },
  crystal: { geo: () => cg('crys', () => G.crystalGeo()), mat: crystalM, far: 1400, shadow: true, harvest: { give: { crystal: 2 }, time: 1.6, verb: 'Mine', label: 'crystal' }, collide: { type: 'ball', r: 0.5 }, tint: d => CRYSTAL_COL[d.crystal] || '#9ad' },
  slimepod: { geo: () => cg('pod', () => G.slimePodGeo()), mat: slimeM, far: 140, harvest: { give: { slime: 2 }, time: 0.8, verb: 'Scoop', label: 'slime pod' } },
  mushroom: { geo: () => cg('mush', () => G.mushroomGeo()), mat: () => cm('mush', () => swayMaterial({ roughness: 0.7 }, 0.0, 'wind', 0.0)), far: 120, harvest: { give: { slime: 1, fiber: 1 }, time: 0.6, verb: 'Pick', label: 'wild mushrooms' } },
  bush: { geo: () => cg('bush', () => HD.shrubGeo(0)), lowGeo: () => cg('bushL', () => HD.shrubGeo(1)), mat: tree, cards: true, shadow: true, near: 45, far: 260, harvest: { give: { fiber: 2 }, time: 0.8, verb: 'Gather', label: 'bush' }, tint: d => BUSH_TINT[d.biome] },
  grass: { geo: () => cg('grass', () => HD.grassClumpGeo()), mat: grassM, far: [45, 60, 80][GFX.t], noReflect: true, tint: d => GRASS_TINT[d.biome] },
  flower: { geo: () => cg('flower', () => G.flowerGeo()), mat: foliage, far: 60, noReflect: true, tint: (_, r) => FLOWERS[Math.floor(r() * FLOWERS.length)] },
  shell: { geo: () => cg('shell', () => G.shellGeo()), mat: solid, far: 60, harvest: { give: { shells: 1 }, time: 0.4, verb: 'Pick up', label: 'shell' } },
  kelp: { geo: () => cg('kelp', () => HD.kelpHDGeo()), lowGeo: () => cg('kelpL', () => G.kelpGeo()), near: 40, mat: kelpM, far: 120, noReflect: true, under: true, scaleY: 'kelp', harvest: { give: { fiber: 2 }, time: 0.9, verb: 'Cut', label: 'kelp' } },
  seagrass: { geo: () => cg('sgrass', () => G.seagrassGeo()), mat: reefM, far: 70, noReflect: true, under: true },
  coral: { geo: () => cg('coral', () => HD.coralHDGeo(0)), lowGeo: () => cg('coralL', () => G.coralGeo(1)), near: 16, mat: coralM, far: 80, noReflect: true, under: true, tint: (_, r) => CORALS[Math.floor(r() * CORALS.length)] },
  coralfan: { geo: () => cg('fan', () => G.coralFanGeo()), mat: reefM, far: 110, noReflect: true, under: true, tint: (_, r) => CORALS[Math.floor(r() * CORALS.length)] },
  brain: { geo: () => cg('brain', () => HD.brainHDGeo()), lowGeo: () => cg('brainL', () => G.brainCoralGeo()), near: 22, mat: coralM, far: 75, noReflect: true, under: true, tint: (_, r) => ['#d8b46a', '#9ac85a', '#e89a7a', '#c8a0e0'][Math.floor(r() * 4)] },
  floatrock: { geo: () => cg('frock', () => G.floatRockGeo()), mat: floatM, far: 3000, shadow: true },
};

// ---------------------------------------------------------------- photoreal asset overrides (CC0 Poly Haven scans)
let PHOTOREAL_DONE = false;
const IMPOSTORS: Record<string, { geo: THREE.BufferGeometry; mat: THREE.Material }> = {};
function applyPhotoreal() {
  if (PHOTOREAL_DONE || !A.ready) return;
  PHOTOREAL_DONE = true;
  const lodOf = (n: string, l: number) => { const m = A.models[n]; return m[Math.min(l, m.length - 1)]; };
  const mg = (n: string, l: number, h: number, byW = false) => () => cg(`pr-${n}-${l}-${h}`, () => fitted(lodOf(n, l), h, byW));
  const mm = (n: string, l: number) => () => lodOf(n, l).mats;
  // budget: LOD0 scans are 70-240k tris; the 12-60k LOD1 is plenty up close and the ~1.4-2.7k LOD2 everywhere else
  const imp = (key: string, geo: () => THREE.BufferGeometry, mats: () => THREE.Material[]) => { let r: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null; const get = () => (r ||= (IMPOSTORS[key] ||= makeImpostor(geo(), mats()))); return { farGeo: () => get().geo, farMat: () => get().mat }; };
  const tree = (n: string, h: number) => ({ geo: mg(n, 1, h), mat: mm(n, 1), lowGeo: mg(n, 2, h), lowMat: mm(n, 2), ...imp(n + h, mg(n, 2, h), mm(n, 2)), mid: 240, cards: false, near: 10, far: 2100 });
  const soft = (hexes: string[]) => (_: IslandDef, r: () => number) => hexes[Math.floor(r() * hexes.length)];
  const has = (n: string) => !!A.models[n];
  if (has('tree_a')) Object.assign(KINDS.oak, tree('tree_a', 8.5), { tint: soft(['#ffffff', '#f4f8ec', '#fffaf0']) });
  if (has('tree_b')) Object.assign(KINDS.slimetree, tree('tree_b', 7), { tint: soft(['#e8ffd0', '#f0ffd8']) });
  if (has('tree_c')) Object.assign(KINDS.crystaltree, tree('tree_c', 6), { tint: soft(['#ffe6f2', '#f6e8ff', '#fff0f6']) });
  if (has('pine')) Object.assign(KINDS.pine, tree('pine', 13), { near: 8, tint: soft(['#ffffff', '#f2f6ee']) });
  if (has('fir')) Object.assign(KINDS.snowpine, tree('fir', 11), { near: 8, tint: soft(['#e8f0f8', '#f4f8ff', '#dde8f0']) });
  // palms: procedural (no CC0 scan available) with bark PBR + leaflet fronds
  const palm0 = palmGeometry(0, 11), palm1 = palmGeometry(1, 11);
  for (const lod of [palm0, palm1]) for (const m of lod.mats) if ((m as THREE.MeshStandardMaterial).vertexColors) addWind(m, 0.12, 8.6);
  if (has('palm_g')) { for (const lod of A.models.palm_g) for (const m of lod.mats) addWind(m, 0.1, 8); Object.assign(KINDS.palm, tree('palm_g', 11.5), { near: 24, tint: soft(['#ffffff', '#f6f8ea', '#fff8e8']) }); }
  else Object.assign(KINDS.palm, { geo: () => palm0.geo, mat: () => palm0.mats, lowGeo: () => palm1.geo, lowMat: () => palm1.mats, ...imp('palm', () => palm1.geo, () => palm1.mats), mid: 240, cards: false, near: 24, tint: soft(['#ffffff', '#f6f8ea', '#fff8e8']) });
  // rocks / boulders: photoscans, biome tint kept subtle
  const ROCK_PR: Record<Biome, string> = { Mountain: '#c4c8d0', Frozen: '#d4dce8', Desert: '#ffd6b8', Slime: '#dfe8cf', Lava: '#6a6460', Diamond: '#f4f0ff' };
  const rv = A.variants.rocks_moss;
  const bigRock = rv.reduce((a, b) => (b.box.max.y - b.box.min.y > a.box.max.y - a.box.min.y ? b : a));
  if (has('rock')) Object.assign(KINDS.rock, { geo: mg('rock', 0, 1.5, true), mat: mm('rock', 0), lowGeo: mg('rock', 1, 1.5, true), lowMat: mm('rock', 1), near: 34, tint: (d: IslandDef) => ROCK_PR[d.biome] });
  else Object.assign(KINDS.rock, { geo: () => cg('pr-rock', () => fitted(bigRock, 1.5, true)), mat: () => bigRock.mats, lowGeo: undefined, tint: (d: IslandDef) => ROCK_PR[d.biome] });
  if (has('ccliff')) Object.assign(KINDS.boulder, { geo: mg('ccliff', 0, 4.6, true), mat: mm('ccliff', 0), lowGeo: mg('ccliff', 1, 4.6, true), lowMat: mm('ccliff', 1), near: 90, tint: (d: IslandDef) => ROCK_PR[d.biome] });
  else Object.assign(KINDS.boulder, { geo: mg('boulder_a', 0, 3.8, true), mat: mm('boulder_a', 0), lowGeo: mg('boulder_a', 1, 3.8, true), lowMat: mm('boulder_a', 1), near: 70, tint: (d: IslandDef) => ROCK_PR[d.biome] });
  // floating rocks (island trait): real boulders, hovering
  Object.assign(KINDS.floatrock, { geo: mg('boulder_b', 0, 3, true), mat: () => lodOf('boulder_b', 0).mats.map(m => { const c = m.clone(); return c; }) });
  // ground cover
  // cheapest scanned grass tufts only (some variants are >10k tris each)
  const triN = (v: { geo: THREE.BufferGeometry }) => (v.geo.index ? v.geo.index.count : v.geo.attributes.position.count) / 3;
  const gvAll = A.variants.grass_a.concat(A.variants.grass_b).sort((p, q) => triN(p) - triN(q));
  const gv = gvAll.slice(0, Math.max(2, Math.ceil(gvAll.length / 2)));
  const grassPatch = cg('pr-grass', () => {
    const parts: THREE.BufferGeometry[] = []; let sd = 5;
    const r = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < [4, 5, 6][GFX.t]; i++) {
      const v = gv[Math.floor(r() * gv.length)], g = v.geo.clone();
      g.clearGroups(); const s = 1.5 + r() * 1.0; g.scale(s, s * (0.85 + r() * 0.4), s); g.rotateY(r() * 6.28); g.translate((r() - 0.5) * 1.9, 0, (r() - 0.5) * 1.9); parts.push(g);
    }
    const out = mergeGeometries(parts, false)!; out.computeBoundingSphere(); return out;
  });
  for (const m of new Set(gv.flatMap(v => v.mats))) { const sm = m as THREE.MeshStandardMaterial; if (sm.color) sm.color.setRGB(1.3, 1.32, 1.12); }
  Object.assign(KINDS.grass, { geo: () => grassPatch, mat: () => gv[0].mats[0], far: [12, 18, 26][GFX.t], tint: (d: IslandDef, r: () => number) => ({ Mountain: '#ffffff', Frozen: '#e4ece8', Desert: '#f0e0b0', Slime: '#eaffc8', Lava: '#a09888', Diamond: '#f0fff4' } as Record<Biome, string>)[d.biome] ?? (r() > 2 ? '' : '#fff') });
  const shrubs = A.variants.shrub, ferns = A.variants.fern;
  const bushMain = A.models.shrub_c ? A.models.shrub_c[0] : shrubs[0];
  const bushGeo = cg('pr-bush', () => { const g = mergeGeometries([fitted(bushMain, 1.6), ...ferns.slice(0, 2).map((f, i) => { const x = fitted(f, 0.8); x.translate(i ? 0.6 : -0.5, 0, i ? -0.4 : 0.5); return x; })], true)!; g.computeBoundingSphere(); return g; });
  Object.assign(KINDS.bush, { geo: () => bushGeo, mat: () => [bushMain.mats[0], ferns[0].mats[0], ferns[1].mats[0]], lowGeo: undefined, cards: false, far: 36, tint: (d: IslandDef) => ({ Mountain: '#ffffff', Frozen: '#d8e4dc', Desert: '#e8e0b8', Slime: '#e8ffcc', Lava: '#8a8070', Diamond: '#f8e8ff' } as Record<Biome, string>)[d.biome] });
  if (has('rock')) {
    const slimeRock = lodOf('rock', 0).mats.map(m => { const c = (m as THREE.MeshStandardMaterial).clone(); c.color.set('#9ab868'); c.roughness = 0.12; c.roughnessMap = null; c.envMapIntensity = 1.4; return c; });
    Object.assign(KINDS.slimepod, { geo: mg('rock', 0, 1.4, true), mat: () => slimeRock });
  }
  Object.assign(KINDS.shell, { geo: mg('shell', 0, 0.28, true), mat: mm('shell', 0) });
  // minerals & fungi: physically based (refractive quartz druses, glacial ice, wild mushrooms)
  const crysMats = RP.crystalMaterials();
  Object.assign(KINDS.crystal, { geo: () => cg('rp-crys', () => RP.crystalClusterGeo(0)), lowGeo: () => cg('rp-crysL', () => RP.crystalClusterGeo(1)), mat: () => crysMats, lowMat: () => crysMats, near: 40 });
  const iceM = RP.iceMaterial();
  Object.assign(KINDS.icespike, { geo: () => cg('rp-ice', () => RP.iceShardGeo(0)), lowGeo: () => cg('rp-iceL', () => RP.iceShardGeo(1)), mat: () => iceM, lowMat: () => iceM, near: 50 });
  Object.assign(KINDS.mushroom, { geo: () => cg('rp-mush', () => RP.mushroomClusterGeo()), mat: () => cm('rp-mush', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide })) });
  if (on(1)) stormModels(imp, mg, mm, has, soft);
  // reef life: realistic, muted natural colours
  CORALS.splice(0, CORALS.length, '#c4a684', '#a88866', '#cbb592', '#8f7a5e', '#a39a6c', '#b8907c', '#857356', '#9a7f86', '#c99a6e');
}

/** layer 1: remaining procedural plants swapped for CC0 scans, plus a triangle budget per kind
 *  (per-instance LOD: detailed mesh only close by, the light LOD in the middle distance, baked impostor cards beyond). */
function stormModels(imp: (key: string, geo: () => THREE.BufferGeometry, mats: () => THREE.Material[]) => { farGeo: () => THREE.BufferGeometry; farMat: () => THREE.Material },
  mg: (n: string, l: number, h: number, byW?: boolean) => () => THREE.BufferGeometry, mm: (n: string, l: number) => () => THREE.Material[], has: (n: string) => boolean,
  soft: (hexes: string[]) => (d: IslandDef, r: () => number) => string) {
  const T = GFX.t;
  // flowers: scanned Ursinia / Gazania clumps instead of procedural stalks
  if (has('flower_ursinia')) Object.assign(KINDS.flower, { geo: mg('flower_ursinia', 0, 0.9, true), mat: mm('flower_ursinia', 0), far: [20, 30, 40][T], tint: soft(['#ffffff', '#fff6ee', '#f6fff0']) });
  // desert 'cactus' -> scanned quiver tree (Aloidendron, the Namib's tree aloe); same harvest + collider
  if (has('quiver_tree_02')) Object.assign(KINDS.cactus, { geo: mg('quiver_tree_02', 0, 3.2), mat: mm('quiver_tree_02', 0), lowGeo: undefined, lowMat: undefined, ...imp('quiver', mg('quiver_tree_02', 0, 3.2), mm('quiver_tree_02', 0)), near: 22, far: 1800, tint: soft(['#ffffff', '#fff4e8']) });
  // lava 'charred tree' -> scanned dead quiver trunk
  if (has('dead_quiver_trunk')) Object.assign(KINDS.deadtree, { geo: mg('dead_quiver_trunk', 0, 4.2), mat: mm('dead_quiver_trunk', 0), lowGeo: undefined, lowMat: undefined, ...imp('deadq', mg('dead_quiver_trunk', 0, 4.2), mm('dead_quiver_trunk', 0)), near: 30, far: 2000, tint: soft(['#8a7f78', '#6e6560']) });
  // budget: trees use their 12-60k LOD1 only within ~14 m, LOD2 to ~90 m, impostors beyond
  for (const k of ['oak', 'slimetree', 'crystaltree', 'pine', 'snowpine', 'palm'] as PropKind[]) Object.assign(KINDS[k], { near: 14, mid: 90 });
  // bushes: scanned shrub + ferns up close, impostor cards from 10 m
  const bush = KINDS.bush; Object.assign(bush, { ...imp('bush', bush.geo, () => bush.mat() as THREE.Material[]), near: 10, far: 70 });
  Object.assign(KINDS.boulder, { near: 28 });
  Object.assign(KINDS.rock, { near: 18 });
  Object.assign(KINDS.coral, { near: 9, far: 70 });
  Object.assign(KINDS.brain, { near: 10 });
  Object.assign(KINDS.kelp, { near: 24 });
  Object.assign(KINDS.mushroom, { far: 50 });
  Object.assign(KINDS.slimepod, { far: 90, lowGeo: mg('rock', 1, 1.4, true) });
  Object.assign(KINDS.floatrock, { lowGeo: mg('boulder_b', 1, 3, true), near: 60 });
}

export interface HarvestNode { island: number; kind: PropKind; meshes: THREE.InstancedMesh[]; index: number; pos: THREE.Vector3; scale: number; respawnAt: number; matrix: THREE.Matrix4; collider: Collider | null; rt?: KindRT }

interface KindRT { kind: PropKind; high: THREE.InstancedMesh; low?: THREE.InstancedMesh; lod2?: THREE.InstancedMesh; mid: number; far: number; near: number; cx: number; cz: number; r: number;
  /** layer 1+ per-instance LOD: source matrices / colours, removed flags, last band state */
  n?: number; mats?: Float32Array; cols?: Float32Array | null; gone?: Uint8Array; band?: number; lastX?: number; lastZ?: number; dirty?: boolean }
export interface IslandProps { def: IslandDef; group: THREE.Group; kinds: KindRT[]; nodes: HarvestNode[]; cliffs?: THREE.InstancedMesh }

// Recolour only the Diamond island's land props, preserving texture detail and every LOD.
const diamondMaterials = new WeakMap<THREE.Material, THREE.Material>();
const DIAMOND_KINDS = new Set<PropKind>(['crystaltree', 'palm', 'oak', 'pine', 'rock', 'boulder', 'bush', 'grass', 'flower', 'shell', 'crystal', 'mushroom']);
function diamondMaterial<T extends THREE.Material | THREE.Material[]>(input: T): T {
  if (Array.isArray(input)) return input.map(m => diamondMaterial(m)) as T;
  const cached = diamondMaterials.get(input);
  if (cached) return cached as T;
  const m = (input as THREE.Material).clone();
  const prev = (input as THREE.Material).onBeforeCompile.bind(input);
  const key = (input as THREE.Material).customProgramCacheKey();
  m.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  float diamondLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 diamondCol = mix(vec3(0.16, 0.055, 0.32), vec3(0.53, 0.24, 0.88), sqrt(clamp(diamondLum * 2.4, 0.0, 1.0)));
  diffuseColor.rgb = diamondCol;
}`);
  };
  m.customProgramCacheKey = () => key + '-diamond-violet';
  diamondMaterials.set(input as THREE.Material, m);
  return m as T;
}

const _e = new THREE.Euler();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/** spatial chunk size: instances are split into tiles so frustum + distance culling work per tile */
const TILE = 44;
/** distance (from tile edge) under which the detailed mesh is used instead of the low one */
const NEAR_HIGH = 110;
/** layer 1+: per-instance distance LOD with compacted instance lists (instead of whole 44 m tiles switching at once) */
/** the per-instance LOD/impostor triangle budget stays on for phones too (it cut ~25M to ~4M rendered triangles at Low);
 *  only the scanned storm props are skipped there */
const STORM_LOD = LAYER >= 1;
const _mv = new Float32Array(16);

export class Props {
  islands: IslandProps[] = [];
  group = new THREE.Group();
  constructor(private physics: Physics, private mobile: boolean) { this.group.name = 'props'; applyPhotoreal(); }


  /** steep faces of the rocky core dressed with a CC0 cliff-face mesh (Grab3D), sunk into the heightfield */
  private addCliffs(def: IslandDef, g: THREE.Group) {
    // Home island cliffs are continuous, eroded terrain, with matching heightfield collision.
    if (def.idx === 0) return undefined;
    if (def.biome !== 'Slime') return undefined; // themed islands: natural landforms, no mossy-topped cliff-face blocks (MultiSea art)
    const src = A.models.cliff_g; if (!src) return undefined;
    const lod = src[Math.min(def.idx === 0 ? 0 : 1, src.length - 1)];
    const geo = cg('cliff-' + (def.idx === 0 ? 0 : 1), () => fitted(lod, 1, false));
    const H = (x: number, z: number) => sampleIsland(def, x, z).h;
    const pts: number[][] = []; const step = 7; let sd = def.seed * 13 + 5;
    const r = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let x = def.cx - def.bound; x < def.cx + def.bound; x += step) for (let z = def.cz - def.bound; z < def.cz + def.bound; z += step) {
      const jx = x + (r() - 0.5) * step, jz = z + (r() - 0.5) * step; const h = H(jx, jz); if (h < 3) continue;
      const gx = (H(jx + 2, jz) - H(jx - 2, jz)) / 4, gz = (H(jx, jz + 2) - H(jx, jz - 2)) / 4; const gr = Math.hypot(gx, gz);
      if (gr < 0.85 || r() > 0.7) continue;
      pts.push([jx, h, jz, Math.atan2(-gx, -gz), gr]);
    }
    if (!pts.length) return undefined;
    const n = Math.min(pts.length, def.idx === 0 ? 160 : 70);
    pts.sort(() => r() - 0.5);
    const mesh = new THREE.InstancedMesh(geo, lod.mats, n); mesh.name = 'cliff';
    const tintC: Record<Biome, string> = { Mountain: '#d8d4cf', Frozen: '#c8d2e0', Desert: '#ffc8a0', Slime: '#c8d0bc', Lava: '#4a4440', Diamond: '#ece8f6' };
    for (let i = 0; i < n; i++) {
      const [x, h, z, yaw, gr] = pts[i]; const s = 7 + r() * 7 + Math.min(gr, 2) * 2;
      _q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.25, yaw + (r() - 0.5) * 0.6, (r() - 0.5) * 0.25));
      _m.compose(_p.set(x, h - s * 0.45, z), _q, _s.set(s * (0.9 + r() * 0.5), s, s * (0.9 + r() * 0.5)));
      mesh.setMatrixAt(i, _m); _c.set(tintC[def.biome]).offsetHSL(0, 0, (r() - 0.5) * 0.08); mesh.setColorAt(i, _c);
    }
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); g.add(mesh);
    return mesh;
  }

  build(def: IslandDef, data: Partial<Record<PropKind, Float32Array>>) {
    const g = new THREE.Group(); g.name = 'props-' + def.idx;
    const ip: IslandProps = { def, group: g, kinds: [], nodes: [] };
    let seed = def.seed * 7 + 1;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (const k in data) {
      const kind = k as PropKind, arr = data[kind]!, K = KINDS[kind];
      const total = arr.length / 5;
      if (!total) continue;
      const stride = this.mobile && (kind === 'grass' || kind === 'seagrass' || kind === 'flower' || kind === 'coral') ? 2 : 1;
      // bucket instance offsets into tiles
      const tiles = new Map<string, number[]>();
      for (let i = 0; i < total; i += stride) {
        const o = i * 5, key = Math.floor(arr[o] / TILE) + ',' + Math.floor(arr[o + 2] / TILE);
        let t = tiles.get(key); if (!t) tiles.set(key, t = []); t.push(o);
      }
      const geo = K.geo(), lowGeo = K.lowGeo ? K.lowGeo() : null;
      let mat = K.mat();
      let lowMat = K.lowMat ? K.lowMat() : mat;
      const farGeo = K.farGeo ? K.farGeo() : null;
      let farMat = K.farMat ? K.farMat() : lowMat;
      if (def.idx !== 0 && def.biome === 'Diamond' && DIAMOND_KINDS.has(kind)) {
        mat = diamondMaterial(mat); lowMat = diamondMaterial(lowMat); farMat = diamondMaterial(farMat);
      }
      for (const [key, offs] of tiles) {
        const count = offs.length;
        const high = new THREE.InstancedMesh(geo, mat, count);
        const low = lowGeo ? new THREE.InstancedMesh(lowGeo, lowMat, count) : undefined;
        const lod2 = farGeo ? new THREE.InstancedMesh(farGeo, farMat, count) : undefined;
        if (lod2) lod2.name = kind + '-far';
        high.name = kind; if (low) low.name = kind + '-low';
        const tint = K.tint;
        const [tx0, tz0] = key.split(',').map(Number);
        const krt: KindRT = { kind, high, low, lod2, mid: (K.mid ?? 1e9) * [0.7, 1, 1.4][GFX.t], far: this.mobile ? K.far * 0.7 : K.far, near: (K.near ?? NEAR_HIGH) * [0.7, 1, 1.5][GFX.t], cx: (tx0 + 0.5) * TILE, cz: (tz0 + 0.5) * TILE, r: TILE * 0.71 };
        for (let i = 0; i < count; i++) {
          const o = offs[i];
          const x = arr[o], y = arr[o + 1], z = arr[o + 2], ry0 = arr[o + 3], sc = arr[o + 4];
          const lean = ry0 > 50, ry = lean ? ry0 - 100 : ry0; // palms: lean seaward (encoded by scatter)
          if (lean) _q.setFromEuler(_e.set(0.1 + 0.08 * Math.abs(Math.sin(x * 1.7 + z)), ry, 0, 'YXZ')); else _q.setFromAxisAngle(_p.set(0, 1, 0), ry);
          if (K.scaleY === 'kelp') { const h = Math.max(2.5, Math.min(-y * 0.7, -y - 3.5 - rnd() * 2.5)); _s.set(sc, h / 10, sc); }
          else _s.set(sc, sc, sc);
          _m.compose(_p.set(x, kind === 'shell' ? y + 0.02 : y - (kind === 'rock' || kind === 'boulder' ? 0.25 * sc : 0.05), z), _q, _s);
          high.setMatrixAt(i, _m); low?.setMatrixAt(i, _m); lod2?.setMatrixAt(i, _m);
          if (tint) {
            const t = tint(def, rnd);
            if (t) { _c.set(t); if (def.idx === 0 && (kind === 'palm' || kind === 'oak' || kind === 'slimetree' || kind === 'bush')) {
                const v = 0.5 + 0.5 * Math.sin(x * 0.071 + z * 0.053 + ry);
                _c.setRGB(0.48 + 0.16 * v, 0.62 + 0.17 * v, 0.35 + 0.13 * v);
              } if (kind === 'grass' || kind === 'bush' || kind === 'rock' || kind === 'boulder') _c.offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08); high.setColorAt(i, _c); low?.setColorAt(i, _c); lod2?.setColorAt(i, _c); }
          }
          if (K.harvest) {
            const node: HarvestNode = { island: def.idx, kind, meshes: [high, low, lod2].filter(Boolean) as THREE.InstancedMesh[], index: i, pos: new THREE.Vector3(x, y, z), scale: sc, respawnAt: 0, matrix: _m.clone(), collider: null, rt: krt };
            if (K.collide) node.collider = this.makeCollider(K, x, y, z, sc);
            ip.nodes.push(node);
          } else if (K.collide) this.makeCollider(K, x, y, z, sc);
        }
        high.instanceMatrix.needsUpdate = true; if (low) low.instanceMatrix.needsUpdate = true;
        if (lod2) { lod2.instanceMatrix.needsUpdate = true; lod2.castShadow = false; lod2.receiveShadow = false; lod2.visible = false; if (K.noReflect) lod2.layers.set(LAYER_NO_REFLECT); g.add(lod2); }
        high.computeBoundingSphere(); if (low) low.boundingSphere = high.boundingSphere!.clone(); if (lod2) lod2.boundingSphere = high.boundingSphere!.clone();
        high.castShadow = !!K.shadow; high.receiveShadow = !K.under;
        if (K.cards && K.shadow) high.customDepthMaterial = leafDepth();
        if (K.noReflect) { high.layers.set(LAYER_NO_REFLECT); low?.layers.set(LAYER_NO_REFLECT); }
        if (low) { low.castShadow = false; low.receiveShadow = false; }
        if (K.under) { high.renderOrder = 2; if (low) low.renderOrder = 2; }
        high.visible = false; if (low) low.visible = false;
        g.add(high); if (low) g.add(low);
        if (STORM_LOD) {
          krt.n = count; krt.mats = (high.instanceMatrix.array as Float32Array).slice(0, count * 16);
          krt.cols = high.instanceColor ? (high.instanceColor.array as Float32Array).slice(0, count * 3) : null;
          krt.gone = new Uint8Array(count); krt.band = -2; krt.dirty = true;
          high.instanceMatrix.setUsage(THREE.DynamicDrawUsage); low?.instanceMatrix.setUsage(THREE.DynamicDrawUsage); lod2?.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        }
        ip.kinds.push(krt);
      }
    }
    ip.cliffs = this.addCliffs(def, g);
    this.group.add(g);
    this.islands[def.idx] = ip;
    return ip;
  }

  private makeCollider(K: KindDef, x: number, y: number, z: number, s: number) {
    const c = K.collide!;
    if (c.type === 'cyl') return this.physics.fixedCylinder(x, y + (c.h! * s) / 2, z, (c.h! * s) / 2, c.r * s);
    return this.physics.fixedBall(x, y + c.r * s * 0.3, z, c.r * s);
  }

  /** Open a small view around the starting point by moving nearby vegetation to its edge. */
  clearStartingView(start: THREE.Vector3, yaw: number, cabin: { x: number; z: number } | null) {
    const ip = this.islands[0];
    if (!ip) return 0;
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    const changed = new Set<THREE.InstancedMesh>();
    const ax = start.x - bx * 2, az = start.z - bz * 2;
    const ex = start.x + bx * 11, ez = start.z + bz * 11;
    const corridor = (x: number, z: number) => {
      const dx = ex - ax, dz = ez - az;
      const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      const width = 3.0 + 2.5 * t;
      return d < width || Math.hypot(x - start.x, z - start.z) < 2.4;
    };
    let moved = 0;
    for (let j = 0; j < ip.nodes.length; j++) {
      const n = ip.nodes[j];
      if (KINDS[n.kind].under || n.kind === 'shell' || n.kind === 'mushroom' || n.kind === 'slimepod') continue;
      if (Math.hypot(n.pos.x - start.x, n.pos.z - start.z) > 18) continue;
      const geo = n.meshes[0].geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const center = geo.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(n.matrix);
      // Check the canopy as well, since some models extend to one side of their trunk.
      const cx = center.x, cz = center.z;
      if (!corridor(n.pos.x, n.pos.z) && !corridor(cx, cz)) continue;

      const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
      n.matrix.decompose(pos, quat, scale);
      const baseAngle = Math.atan2(n.pos.z - start.z, n.pos.x - start.x);
      let destination: THREE.Vector3 | null = null;
      search: for (const radius of [10.5, 12, 13.5, 15, 17]) {
        for (let k = 0; k < 12; k++) {
          const a = baseAngle + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 6;
          const x = start.x + Math.cos(a) * radius, z = start.z + Math.sin(a) * radius;
          const h = islandHeight(ip.def, x, z);
          if (h < 0.6 || corridor(x, z)) continue;
          if (corridor(x + center.x - n.pos.x, z + center.z - n.pos.z)) continue;
          if (cabin && Math.hypot(x - cabin.x, z - cabin.z) < 5) continue;
          destination = new THREE.Vector3(x, h, z);
          break search;
        }
      }
      this.physics.remove(n.collider); n.collider = null;
      if (destination) {
        const oldH = islandHeight(ip.def, n.pos.x, n.pos.z);
        pos.set(destination.x, destination.y + (pos.y - oldH), destination.z);
        n.matrix.compose(pos, quat, scale);
        n.pos.copy(destination);
        for (const m of n.meshes) { m.setMatrixAt(n.index, n.matrix); m.instanceMatrix.needsUpdate = true; changed.add(m); }
        if (n.rt?.mats) { n.matrix.toArray(_mv); n.rt.mats.set(_mv, n.index * 16); n.rt.dirty = true; }
        if (KINDS[n.kind].collide) n.collider = this.makeCollider(KINDS[n.kind], n.pos.x, n.pos.y, n.pos.z, n.scale);
        for (const k of ip.kinds) if (n.meshes.includes(k.high)) k.r = Math.max(k.r, Math.hypot(destination.x - k.cx, destination.z - k.cz));
      } else {
        for (const m of n.meshes) { m.setMatrixAt(n.index, ZERO); m.instanceMatrix.needsUpdate = true; }
        if (n.rt?.gone) { n.rt.gone[n.index] = 1; n.rt.dirty = true; }
        n.respawnAt = Infinity;
      }
      moved++;
    }
    for (const m of changed) m.computeBoundingSphere();
    return moved;
  }

  /** distance-based visibility + LOD swap */
  update(cam: THREE.Vector3, now: number, underwater: boolean) {
    if (STORM_LOD) return this.updateStorm(cam, now);
    for (const ip of this.islands) {
      if (!ip) continue;
      const di = Math.max(0, Math.hypot(cam.x - ip.def.cx, cam.z - ip.def.cz) - ip.def.bound);
      if (di > 3200) { if (ip.group.visible) ip.group.visible = false; }
      else {
        ip.group.visible = true;
        for (const k of ip.kinds) {
          const d = Math.max(0, Math.hypot(cam.x - k.cx, cam.z - k.cz) - k.r);
          const vis = d < k.far && !(KINDS[k.kind].under && cam.y > 24);
          if (k.low) { const near = d < k.near, mid = d < k.mid; k.high.visible = vis && near; k.low.visible = vis && !near && (!k.lod2 || mid); if (k.lod2) k.lod2.visible = vis && !mid; }
          else k.high.visible = vis;
        }
      }
      // respawns
      for (const n of ip.nodes) if (n.respawnAt && now > n.respawnAt) this.respawn(n);
    }
  }

  /** layer 1+: bands per instance (0 high, 1 low, 2 impostor, 3 hidden); tiles fully inside one band are filled once */
  private updateStorm(cam: THREE.Vector3, now: number) {
    for (const ip of this.islands) {
      if (!ip) continue;
      const di = Math.max(0, Math.hypot(cam.x - ip.def.cx, cam.z - ip.def.cz) - ip.def.bound);
      if (di > 3200) { if (ip.group.visible) ip.group.visible = false; }
      else {
        ip.group.visible = true;
        if (ip.cliffs) ip.cliffs.visible = di < 1400;
        for (const k of ip.kinds) {
          const dc = Math.hypot(cam.x - k.cx, cam.z - k.cz);
          const dMin = Math.max(0, dc - k.r), dMax = dc + k.r;
          const hideAll = KINDS[k.kind].under && cam.y > 24;
          const bMin = hideAll ? 3 : this.bandOf(k, dMin), bMax = hideAll ? 3 : this.bandOf(k, dMax);
          if (bMin === bMax) { if (k.band !== bMin || k.dirty) this.fill(k, cam, bMin); }
          else if (k.dirty || k.band !== -1 || Math.hypot(cam.x - (k.lastX ?? 1e9), cam.z - (k.lastZ ?? 1e9)) > 1.5) this.fill(k, cam, -1);
        }
      }
      for (const n of ip.nodes) if (n.respawnAt && now > n.respawnAt) this.respawn(n);
    }
  }
  private bandOf(k: KindRT, d: number) {
    if (d >= k.far) return 3;
    if (d < k.near) return 0;
    if (k.low && d < k.mid) return 1;
    if (k.lod2) return 2;
    return k.low ? 1 : 0;
  }
  /** rebuild the compacted instance lists of one tile; band -1 = decide per instance */
  private fill(k: KindRT, cam: THREE.Vector3, band: number) {
    const meshes = [k.high, k.low ?? null, k.lod2 ?? null];
    const cnt = [0, 0, 0];
    const M = k.mats!, C = k.cols, G = k.gone!;
    for (let i = 0; i < k.n!; i++) {
      if (G[i]) continue;
      const b = band >= 0 ? band : this.bandOf(k, Math.hypot(cam.x - M[i * 16 + 12], cam.z - M[i * 16 + 14]));
      if (b > 2) continue;
      const m = meshes[b] ?? meshes[0]!; const slot = meshes[b] ? b : 0;
      const j = cnt[slot]++;
      (m.instanceMatrix.array as Float32Array).set(M.subarray(i * 16, i * 16 + 16), j * 16);
      if (C && m.instanceColor) (m.instanceColor.array as Float32Array).set(C.subarray(i * 3, i * 3 + 3), j * 3);
    }
    meshes.forEach((m, s) => { if (!m) return; m.count = cnt[s]; m.visible = cnt[s] > 0; if (cnt[s]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } });
    k.band = band; k.dirty = false; k.lastX = cam.x; k.lastZ = cam.z;
  }

  harvest(n: HarvestNode, now: number) {
    if (STORM_LOD && n.rt) { n.rt.gone![n.index] = 1; n.rt.dirty = true; this.physics.remove(n.collider); n.collider = null; n.respawnAt = now + 150 + Math.random() * 120; return; }
    for (const m of n.meshes) { m.setMatrixAt(n.index, ZERO); m.instanceMatrix.needsUpdate = true; }
    this.physics.remove(n.collider); n.collider = null;
    n.respawnAt = now + 150 + Math.random() * 120;
  }
  respawn(n: HarvestNode) {
    if (STORM_LOD && n.rt) { n.rt.gone![n.index] = 0; n.rt.dirty = true; } else
    for (const m of n.meshes) { m.setMatrixAt(n.index, n.matrix); m.instanceMatrix.needsUpdate = true; }
    const K = KINDS[n.kind];
    if (K.collide) n.collider = this.makeCollider(K, n.pos.x, n.pos.y, n.pos.z, n.scale);
    n.respawnAt = 0;
  }
  /** nearest harvestable node within range on any island */
  nearest(p: THREE.Vector3, range = 2.6): HarvestNode | null {
    let best: HarvestNode | null = null, bd = range;
    for (const ip of this.islands) {
      if (!ip) continue;
      if (Math.hypot(p.x - ip.def.cx, p.z - ip.def.cz) > ip.def.bound + 10) continue;
      for (const n of ip.nodes) {
        if (n.respawnAt) continue;
        const r = KINDS[n.kind].collide ? KINDS[n.kind].collide!.r * n.scale : 0.4;
        const dx = n.pos.x - p.x, dz = n.pos.z - p.z, dy = n.pos.y - p.y;
        if (Math.abs(dy) > 3.5) continue;
        const dist = Math.hypot(dx, dz) - r;
        if (dist < bd) { bd = dist; best = n; }
      }
    }
    return best;
  }
}

// ---------------------------------------------------------------- waterfalls / slime falls / lava falls
export function makeFall(def: IslandDef, site: { x: number; z: number; top: number; dirX: number; dirZ: number }, heightAt: (x: number, z: number) => number) {
  const kind = def.extra === 'Lava Fall' ? 'lava' : def.extra === 'Slime Fall' ? 'slime' : 'water';
  const W = 3 + def.R * 0.03;
  const pts: THREE.Vector3[] = [];
  let x = site.x, z = site.z, y = site.top + 0.25, vy = 0;
  let falling = false;
  for (let i = 0; i < 120 && y > -1.5; i++) {
    pts.push(new THREE.Vector3(x, y, z));
    if (!falling) {
      x += site.dirX * 0.6; z += site.dirZ * 0.6;
      const h = heightAt(x, z);
      if (h < y - 1.2) falling = true; else y = Math.max(h + 0.25, y - 0.15);
    } else {
      vy += 0.25; y -= vy; x += site.dirX * 0.18; z += site.dirZ * 0.18;
    }
  }
  pts.push(new THREE.Vector3(x, -1.5, z));
  const px = -site.dirZ, pz = site.dirX;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) acc += pts[i].distanceTo(pts[i - 1]);
    const p = pts[i];
    const w = W * (1 + (1 - p.y / site.top) * 0.25);
    pos.push(p.x - px * w / 2, p.y, p.z - pz * w / 2, p.x + px * w / 2, p.y, p.z + pz * w / 2);
    uv.push(0, acc, 1, acc);
    if (i) { const q = (i - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const col = kind === 'lava' ? new THREE.Color(1.0, 0.35, 0.05) : kind === 'slime' ? new THREE.Color(0.55, 1.0, 0.12) : new THREE.Color(0.8, 0.92, 1.0);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uCol: { value: col }, uGlow: { value: kind === 'lava' ? 3.5 : kind === 'slime' ? 0.6 : 0.0 } }]),
    vertexShader: '#include <common>\n#include <fog_pars_vertex>\nvarying vec2 vUv; void main(){ vUv=uv; vec4 mvPosition=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `#include <common>
#include <fog_pars_fragment>
uniform float uTime; uniform vec3 uCol; uniform float uGlow; varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec2 q = vec2(vUv.x * 9.0, vUv.y * 0.9 - uTime * 2.4);
  float streak = n(q) * 0.6 + n(q * 2.3 + 7.0) * 0.4;
  float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  float a = edge * (0.45 + 0.55 * smoothstep(0.35, 0.75, streak));
  vec3 c = uCol * (0.75 + 0.5 * streak) * (1.0 + uGlow * (0.6 + 0.4 * streak));
  gl_FragColor = vec4(c, a * 0.92);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`,
  });
  m.uniforms.uTime = propUniforms.uTime;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'fall-' + def.idx;
  mesh.renderOrder = 3;
  // splash / mist at the bottom
  const last = pts[pts.length - 1];
  const mist = new THREE.Mesh(new THREE.CircleGeometry(W * 1.3, 24), new THREE.MeshBasicMaterial({ color: kind === 'lava' ? 0xffaa66 : 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
  mist.rotation.x = -Math.PI / 2; mist.position.set(last.x, 0.15, last.z); mist.renderOrder = 3;
  const grp = new THREE.Group(); grp.add(mesh, mist);
  return grp;
}
