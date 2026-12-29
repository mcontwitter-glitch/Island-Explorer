// Photoreal asset registry: CC0 Poly Haven models / PBR textures / HDRI sky (see public/assets/CREDITS.md)
// and BIGFOOT#0077's King Lil Foot. Everything is loaded once at boot, before the world is built.
import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GFX } from '../core/quality';
import { on } from '../core/layers';

export interface ModelLOD { geo: THREE.BufferGeometry; mats: THREE.Material[]; box: THREE.Box3 }
export interface Variant { geo: THREE.BufferGeometry; mats: THREE.Material[]; box: THREE.Box3 }

export const A = {
  ready: false,
  /** HDR sky, clamped (sun disc removed) for IBL + background */
  sky: null as THREE.DataTexture | null,
  /** direction of the sun in the HDRI (world space) */
  sunDir: new THREE.Vector3(0.55, 0.74, 0.38).normalize(),
  models: {} as Record<string, ModelLOD[]>,
  variants: {} as Record<string, Variant[]>,
  lilfoot: null as GLTF | null,
  renderer: null as THREE.WebGLRenderer | null,
  terrainCol: null as THREE.DataArrayTexture | null,
  terrainNrm: null as THREE.DataArrayTexture | null,
  pbr: {} as Record<string, { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture }>,
};

/** terrain texture-array layer order (matches scripts/assets/pack_textures.py) */
export const TLAYERS = ['sand', 'wetsand', 'grass', 'rock', 'moss', 'snow', 'volcanic', 'sandstone', 'forest'] as const;
export const TL = Object.fromEntries(TLAYERS.map((n, i) => [n, i])) as Record<(typeof TLAYERS)[number], number>;

const MODEL_FILES = ['rock', 'tree_a', 'tree_b', 'tree_c', 'fir', 'pine', 'pachira', 'boulder_a', 'boulder_b', 'driftwood', 'shell', 'pier', 'coast_rocks', 'palm_g', 'cliff_g', 'ccliff', 'shrub_c'];
const VARIANT_FILES = ['grass_a', 'grass_b', 'fern', 'shrub', 'rocks_moss'];
const PBR = ['planks', 'walls', 'thatch', 'bark', 'palmbark', 'roughwood', 'coral'];
/** storm rebuild (layer 1+): extra CC0 Poly Haven scans in assets/storm/ (see scripts/assets/fetch-storm.mjs) */
export const STORM_MODELS = ['stone_fire_pit', 'lantern_01', 'barrel_01', 'wooden_crate_01', 'tree_stump_01', 'hatchet', 'wooden_bucket_01', 'lifebuoy', 'root_cluster_01', 'quiver_tree_02', 'dead_quiver_trunk', 'flower_gazania', 'flower_ursinia', 'dry_branches_medium_01'];
/** storm rebuild (layer 2+): extra PBR sets (diff may be missing: then only normal + roughness are used) */
const STORM_PBR = ['stone', 'fabric', 'rope', 'metal', 'mud', 'wetrock'];

/** wind sway injected into imported foliage materials; amplitude grows with height above the base */
export const windUniforms = { uTime: { value: 0 } };
const WINDED = new WeakSet<THREE.Material>();
export function addWind(m: THREE.Material, amp: number, height: number) {
  if (WINDED.has(m)) return; WINDED.add(m);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uTime = windUniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 ip = vec3(0.0);
  #ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  #endif
  float ph = ip.x * 0.137 + ip.z * 0.171;
  float s = clamp(position.y / ${height.toFixed(3)}, 0.0, 1.5); s *= s;
  float gust = 0.65 + 0.35 * sin(uTime * 0.31 + ip.x * 0.013 + ip.z * 0.007);
  float flutter = sin(uTime * 6.3 + dot(position, vec3(9.1, 7.3, 8.7))) * 0.25;
  transformed.x += (sin(uTime * 1.3 + ph) * 0.7 + sin(uTime * 2.9 + ph * 2.0) * 0.2 + flutter * 0.3) * ${amp.toFixed(3)} * s * gust;
  transformed.z += (cos(uTime * 1.05 + ph * 1.3) * 0.5 + flutter * 0.3) * ${amp.toFixed(3)} * s * gust;
}`);
  };
  const pk = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (pk ? pk() : '') + 'wind' + amp + '-' + height;
}

function cleanGeo(src: THREE.BufferGeometry, m: THREE.Matrix4) {
  const g = new THREE.BufferGeometry();
  const p = src.attributes.position, nrm = src.attributes.normal, uv = src.attributes.uv;
  const P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3), U = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    P[i * 3] = p.getX(i); P[i * 3 + 1] = p.getY(i); P[i * 3 + 2] = p.getZ(i);
    if (nrm) { N[i * 3] = nrm.getX(i); N[i * 3 + 1] = nrm.getY(i); N[i * 3 + 2] = nrm.getZ(i); }
    if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
  g.applyMatrix4(m);
  if (!nrm) g.computeVertexNormals();
  return g;
}

function prepMaterial(m: THREE.Material) {
  const s = m as THREE.MeshStandardMaterial;
  if (s.map) { s.map.anisotropy = 8; }
  if (s.transparent || s.alphaTest > 0 || (s.map && /leaf|leaves|twig|grass|fern|shrub/i.test(s.name))) {
    s.transparent = false; s.alphaTest = 0.45; s.side = THREE.DoubleSide; s.depthWrite = true;
    (s as any).alphaToCoverage = false;
  }
  s.envMapIntensity = 1.0;
  return s;
}

/** merge a scene into one geometry with one group per source material */
function mergeScene(root: THREE.Object3D): ModelLOD {
  root.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse(o => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    const mats = Array.isArray(me.material) ? me.material : [me.material];
    const g = cleanGeo(me.geometry, me.matrixWorld);
    if (mats.length === 1) { const l = byMat.get(mats[0]) || []; l.push(g); byMat.set(mats[0], l); }
    else for (const gr of me.geometry.groups) { const sub = g.clone(); sub.setIndex(Array.from((g.index!.array as Uint32Array).slice(gr.start, gr.start + gr.count))); const mm = mats[gr.materialIndex!]; const l = byMat.get(mm) || []; l.push(sub); byMat.set(mm, l); }
  });
  const mats: THREE.Material[] = [], geos: THREE.BufferGeometry[] = [];
  for (const [m, gs] of byMat) { mats.push(prepMaterial(m)); geos.push(gs.length > 1 ? mergeGeometries(gs, false)! : gs[0]); }
  const geo = mergeGeometries(geos, true)!;
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return { geo, mats, box: geo.boundingBox!.clone() };
}

async function decodeImage(url: string, size: number): Promise<Uint8ClampedArray> {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
  const c = new OffscreenCanvas(size, size); const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0, size, size); bmp.close();
  return x.getImageData(0, 0, size, size).data;
}
async function texArray(base: string, suffix: string, size: number, srgb: boolean) {
  const data = new Uint8Array(size * size * 4 * TLAYERS.length);
  await Promise.all(TLAYERS.map(async (l, i) => data.set(await decodeImage(`${assetDir(base)}tex/${l}_${suffix}.webp`, size), i * size * size * 4)));
  const t = new THREE.DataArrayTexture(data, size, size, TLAYERS.length);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = GFX.t >= 1 ? 8 : 2;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Phones (Low) load the light asset set in assets/m/ (512 px textures, no full-res LOD0, small sky); see scripts/assets/make-mobile.mjs */
export function assetDir(base: string) { return base + (GFX.t === 0 ? 'assets/m/' : 'assets/'); }

export async function loadAssets(base: string, renderer: THREE.WebGLRenderer, progress: (f: number) => void) {
  A.renderer = renderer;
  const AD = assetDir(base);
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const tl = new THREE.TextureLoader();
  let done = 0; const total = MODEL_FILES.length + VARIANT_FILES.length + PBR.length + 4 + (on(1) ? STORM_MODELS.length : 0) + (on(2) ? STORM_PBR.length : 0);
  // real progress: finished files plus the downloaded fraction of the ones in flight
  const partial = new Map<string, number>();
  const emit = () => { let s = done; for (const v of partial.values()) s += v; progress(Math.min(1, s / total)); };
  const onp = (id: string) => (e: ProgressEvent) => { if (e.total) { partial.set(id, Math.min(0.95, e.loaded / e.total)); emit(); } };
  const tick = (id?: string) => { if (id) partial.delete(id); done++; emit(); };
  const jobs: Promise<unknown>[] = [];
  jobs.push(new HDRLoader().setDataType(THREE.HalfFloatType).loadAsync(AD + 'hdri/sky_2k.hdr', onp('sky')).then(tex => {
    // find the sun and clamp it out of the IBL (the directional light provides it)
    const d = tex.image.data as Uint16Array, W = tex.image.width, H = tex.image.height;
    let best = 0, bi = 0;
    const hf = THREE.DataUtils.fromHalfFloat, th = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < W * H; i++) { const l = hf(d[i * 4]) + hf(d[i * 4 + 1]) + hf(d[i * 4 + 2]); if (l > best) { best = l; bi = i; } }
    const u = ((bi % W) + 0.5) / W, v = (Math.floor(bi / W) + 0.5) / H;
    const el = (0.5 - v) * Math.PI, az = (u - 0.5) * Math.PI * 2;
    A.sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)).normalize();
    const CL = 22;
    for (let i = 0; i < W * H * 4; i++) if ((i & 3) !== 3) { const x = hf(d[i]); if (x > CL) d[i] = th(CL); }
    tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true;
    A.sky = tex; tick('sky');
  }));
  for (const name of MODEL_FILES) jobs.push(loader.loadAsync(`${AD}models/${name}.glb`, onp(name)).then(g => { A.models[name] = g.scenes.map(s => mergeScene(s)); tick(name); }, e => { console.warn('asset missing', name, e?.message); tick(name); }));
  for (const name of VARIANT_FILES) jobs.push(loader.loadAsync(`${AD}models/${name}.glb`, onp(name)).then(g => {
    const vs: Variant[] = [];
    g.scene.updateMatrixWorld(true);
    for (const c of [...g.scene.children]) { const v = mergeScene(c); vs.push(v); }
    A.variants[name] = vs; tick(name);
  }));
  jobs.push(loader.loadAsync(AD + 'lilfoot/king_lil_foot.glb', onp('lilfoot')).then(g => { A.lilfoot = g; tick('lilfoot'); }));
  for (const p of PBR) jobs.push(Promise.all(['diff', 'nor', 'arm'].map(s => tl.loadAsync(`${AD}tex/${p}_${s}.webp`))).then(([map, normalMap, arm]) => {
    map.colorSpace = THREE.SRGBColorSpace;
    for (const t of [map, normalMap, arm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    A.pbr[p] = { map, normalMap, arm }; tick();
  }));
  if (on(1)) for (const name of STORM_MODELS) jobs.push(loader.loadAsync(`${AD}storm/${name}.glb`, onp(name)).then(g => { A.models[name] = [mergeScene(g.scene)]; tick(name); }, e => { console.warn('storm asset missing', name, e?.message); tick(name); }));
  if (on(2)) for (const p of STORM_PBR) jobs.push(Promise.all(['diff', 'nor', 'arm'].map(s => tl.loadAsync(`${AD}storm/tex/${p}_${s}.webp`).catch(() => null))).then(([map, normalMap, arm]) => {
    if (map) map.colorSpace = THREE.SRGBColorSpace;
    for (const t of [map, normalMap, arm]) if (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    if (normalMap && arm) A.pbr[p] = { map: map!, normalMap, arm }; tick();
  }));
  const TS = GFX.t === 0 ? 512 : 1024;
  jobs.push(texArray(base, 'col', TS, true).then(t => { A.terrainCol = t; tick(); }));
  jobs.push(texArray(base, 'nrm', TS, false).then(t => { A.terrainNrm = t; tick(); }));
  await Promise.all(jobs);
  // foliage wind
  const windy: Record<string, [number, number]> = { tree_a: [0.08, 5], tree_b: [0.08, 4], tree_c: [0.08, 3], fir: [0.06, 10], pine: [0.06, 12], pachira: [0.05, 2] };
  for (const [k, [amp, h]] of Object.entries(windy)) for (const lod of A.models[k] || []) for (const m of lod.mats) if ((m as THREE.MeshStandardMaterial).alphaTest > 0) addWind(m, amp, h);
  for (const k of ['grass_a', 'grass_b', 'fern', 'shrub']) for (const v of A.variants[k] || []) for (const m of v.mats) addWind(m, k === 'shrub' ? 0.06 : 0.09, k === 'shrub' ? 1.5 : 0.5);
  void renderer;
  A.ready = true;
}

/** pbr material from a packed Poly Haven set; repeat in metres per tile handled by UV scale */
export function pbrMaterial(name: string, opts: THREE.MeshStandardMaterialParameters = {}, repeat = 1) {
  const t = A.pbr[name];
  if (!t) return new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.85, ...opts });
  const cl = (x: THREE.Texture) => { if (repeat === 1) return x; const c = x.clone(); c.repeat.set(repeat, repeat); c.needsUpdate = true; return c; };
  return new THREE.MeshStandardMaterial({ map: cl(t.map), normalMap: cl(t.normalMap), roughnessMap: cl(t.arm), aoMap: cl(t.arm), aoMapIntensity: 0.8, metalness: 0, roughness: 1, normalScale: new THREE.Vector2(1, 1), ...opts });
}

/** scale + recentre an asset geometry so its bounding box height = h (or footprint = w) */
export function fitted(lod: ModelLOD | Variant, h: number, byWidth = false): THREE.BufferGeometry {
  const g = lod.geo.clone();
  const b = lod.box, sz = new THREE.Vector3(); b.getSize(sz);
  const s = byWidth ? h / Math.max(sz.x, sz.z) : h / sz.y;
  g.scale(s, s, s);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

/** Baked billboard impostor for distant vegetation: the model's albedo rendered once (ambient-only, side view) into a
 *  mip-mapped target, shown on two crossed alpha cards (4 tris instead of 1.5-3k). */
export function makeImpostor(geo: THREE.BufferGeometry, mats: THREE.Material[], res = 256) {
  const r = A.renderer!;
  geo.computeBoundingBox(); const bb = geo.boundingBox!;
  const w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), h = bb.max.y - bb.min.y;
  const cx = (bb.max.x + bb.min.x) / 2, cz = (bb.max.z + bb.min.z) / 2;
  const scene = new THREE.Scene();
  const bakeMats = mats.map(m => { const s = m as THREE.MeshStandardMaterial; return new THREE.MeshBasicMaterial({ map: s.map || null, color: s.color ? s.color.clone() : new THREE.Color(1, 1, 1), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: !!(s as any).vertexColors }); });
  scene.add(new THREE.Mesh(geo, bakeMats));
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h, 0, 0.1, w * 4 + 10);
  cam.position.set(cx, bb.min.y, cz + w * 2 + 2); cam.lookAt(cx, bb.min.y, cz);
  const rt = new THREE.WebGLRenderTarget(res, Math.round(res * h / w), { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const prevT = r.getRenderTarget(), prevC = r.getClearColor(new THREE.Color()), prevA = r.getClearAlpha();
  r.setRenderTarget(rt); r.setClearColor(0x3a5a2a, 0); r.clear(); r.render(scene, cam);
  r.setRenderTarget(prevT); r.setClearColor(prevC, prevA);
  bakeMats.forEach(m => m.dispose());
  const cards: THREE.BufferGeometry[] = [];
  for (const a of [0, Math.PI / 2]) {
    const q = new THREE.PlaneGeometry(w, h); q.translate(0, h / 2 + bb.min.y, 0); q.rotateY(a); q.translate(cx, 0, cz);
    const n = q.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i) * 0.35, 0.85, n.getZ(i) * 0.35).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    cards.push(q);
  }
  const g = mergeGeometries(cards, false)!; g.computeBoundingSphere();
  const mat = new THREE.MeshLambertMaterial({ map: rt.texture, alphaTest: 0.45, side: THREE.DoubleSide });
  return { geo: g, mat };
}
