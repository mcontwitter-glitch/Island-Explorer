// Buildable structures: log cabin home, dock, tree house, sail boat, crystal lamp.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StructureType } from './content';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { broadleafGeo } from '../world/hdgeo';
import { treeMaterials } from '../world/props';
import { GFX } from '../core/quality';
import { pbrMaterial, A, fitted } from '../world/assets';
import { on } from '../core/layers';

/** layer 1: place a CC0 scanned prop (Poly Haven) inside a structure group; purely visual, colliders unchanged */
/** every placed scan, so the storm budget can hide them with distance (they are 2-8k triangles each) */
export const SCANS: THREE.Mesh[] = [];
export function addScan(g: THREE.Object3D, name: string, size: number, x: number, y: number, z: number, ry = 0, byWidth = false, rx = 0, rz = 0) {
  const lod = A.models[name]?.[0]; if (!lod) return null;
  const geo = fitted(lod, size, byWidth);
  const m = new THREE.Mesh(geo, lod.mats); m.name = 'scan-' + name;
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.castShadow = true; m.receiveShadow = true;
  g.add(m); SCANS.push(m); return m;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
  return t;
}
const rand = (() => { let s = 99; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
let MATS: Record<string, THREE.MeshStandardMaterial> | null = null;
export function structureMaterials() {
  if (MATS) return MATS;
  const plank = canvasTex(256, 256, (x) => {
    x.fillStyle = '#9a6a3e'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(${60 + rand() * 40},${35 + rand() * 25},${15},${0.15 + rand() * 0.25})`; x.lineWidth = 1 + rand() * 2; x.beginPath(); const y = rand() * 256; x.moveTo(0, y); x.bezierCurveTo(80, y + (rand() - 0.5) * 12, 170, y + (rand() - 0.5) * 12, 256, y + (rand() - 0.5) * 6); x.stroke(); }
    for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(50,28,12,0.5)'; x.beginPath(); x.ellipse(rand() * 256, rand() * 256, 6 + rand() * 6, 3 + rand() * 3, 0, 0, Math.PI * 2); x.fill(); }
  });
  const log = canvasTex(256, 256, (x) => {
    x.fillStyle = '#7a5232'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) { x.strokeStyle = `rgba(${40 + rand() * 50},${25 + rand() * 25},12,${0.2 + rand() * 0.3})`; x.lineWidth = 1 + rand() * 3; x.beginPath(); const xx = rand() * 256; x.moveTo(xx, 0); x.lineTo(xx + (rand() - 0.5) * 10, 256); x.stroke(); }
  });
  const shingle = canvasTex(256, 256, (x) => {
    x.fillStyle = '#5a3a2a'; x.fillRect(0, 0, 256, 256);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 9; c++) {
      const w = 32, h = 32, off = (r % 2) * 16;
      const g = 70 + rand() * 40;
      x.fillStyle = `rgb(${g + 30},${g * 0.6},${g * 0.45})`; x.fillRect(c * w - off, r * h, w - 2, h - 3);
      x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(c * w - off, r * h + h - 5, w - 2, 3);
    }
  });
  const stone = canvasTex(256, 256, (x) => {
    x.fillStyle = '#6a6660'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 60; i++) { const g = 110 + rand() * 60; x.fillStyle = `rgb(${g},${g * 0.97},${g * 0.92})`; x.beginPath(); x.ellipse(rand() * 256, rand() * 256, 14 + rand() * 18, 10 + rand() * 12, rand() * 3, 0, Math.PI * 2); x.fill(); x.strokeStyle = 'rgba(40,40,40,0.6)'; x.lineWidth = 3; x.stroke(); }
  });
  const sail = canvasTex(256, 256, (x) => {
    x.fillStyle = '#f2ede2'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 32) { x.fillStyle = 'rgba(0,0,0,0.05)'; x.fillRect(0, i, 256, 2); }
    // MultiSea shark-fin emblem
    x.fillStyle = '#12a5b8'; x.beginPath(); x.moveTo(70, 190); x.quadraticCurveTo(120, 80, 170, 60); x.quadraticCurveTo(150, 130, 190, 190); x.closePath(); x.fill();
    x.strokeStyle = '#12a5b8'; x.lineWidth = 8; x.beginPath(); x.moveTo(40, 205); for (let i = 0; i <= 8; i++) x.quadraticCurveTo(40 + i * 22 + 11, 195 + (i % 2 ? 10 : -10), 40 + (i + 1) * 22, 205); x.stroke();
  });
  MATS = {
    // photoreal CC0 wood / thatch scans (Poly Haven); UVs are box-projected in metres per part (see B.add)
    plank: pbrMaterial('roughwood', { color: 0xe8ddd0 }),
    log: pbrMaterial('bark', { color: 0xd0c4b4 }),
    roof: pbrMaterial('thatch', { color: 0xf0e4d0 }),
    stone: A.pbr['stone'] ? pbrMaterial('stone', { color: 0xd8d2c8 }) : new THREE.MeshStandardMaterial({ map: stone, roughness: 0.95 }),
    endgrain: new THREE.MeshStandardMaterial({ color: '#b08458', roughness: 0.9 }),
    chink: new THREE.MeshStandardMaterial({ color: '#b9ad97', roughness: 1 }),
    metal: A.pbr['metal'] ? pbrMaterial('metal', { color: 0x4a4440, metalness: 0.6 }) : new THREE.MeshStandardMaterial({ color: '#3a3430', metalness: 0.7, roughness: 0.5 }),
    sail: new THREE.MeshStandardMaterial({ map: sail, roughness: 0.8, side: THREE.DoubleSide }),
    dark: pbrMaterial('roughwood', { color: 0x6a5240 }),
    glass: new THREE.MeshStandardMaterial({ color: '#ffd68a', emissive: '#ffb04a', emissiveIntensity: 0.9, roughness: 0.2 }),
    rope: new THREE.MeshStandardMaterial({ color: '#c8b07a', roughness: 1 }),
    crystal: new THREE.MeshStandardMaterial({ color: '#9fe8ff', emissive: '#5ad0ff', emissiveIntensity: 2.4, roughness: 0.1 }),
    hull: pbrMaterial('planks', { color: 0xe0d4c4 }),
    trim: new THREE.MeshStandardMaterial({ color: '#2f5a62', roughness: 0.62 }),
  };
  return MATS;
}

/** metres per texture tile for the PBR materials */
const BOXUV: Record<string, number> = { plank: 1.1, log: 1.2, roof: 1.6, dark: 1.1, stone: 0.9, metal: 0.5 };
/** box-project UVs in part-local space, grain running along the part's longest axis */
function boxUV(g: THREE.BufferGeometry, tile: number) {
  g.computeBoundingBox(); const sz = new THREE.Vector3(); g.boundingBox!.getSize(sz);
  const p = g.attributes.position, n = g.attributes.normal; const uv = new Float32Array(p.count * 2);
  const ax = [sz.x, sz.y, sz.z];
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    const c = [p.getX(i), p.getY(i), p.getZ(i)];
    const d = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    let [a, b] = [0, 1, 2].filter(k => k !== d);
    if (ax[b] > ax[a]) [a, b] = [b, a];
    uv[i * 2] = c[a] / tile; uv[i * 2 + 1] = c[b] / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
class B {
  parts = new Map<string, THREE.BufferGeometry[]>();
  add(mat: string, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
    let gg = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(gg.attributes)) if (!['position', 'normal', 'uv'].includes(k)) gg.deleteAttribute(k);
    const tile = BOXUV[mat]; if (tile && gg.attributes.normal) boxUV(gg, tile);
    gg.applyMatrix4(m);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(gg);
  }
  box(mat: string, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
    // bevelled, rounded-edge boards and blocks instead of hard cubes
    const g = GFX.t >= 1 && mat !== 'glass' ? new RoundedBoxGeometry(w, h, d, GFX.t >= 2 ? 3 : 2, Math.min(w, h, d) * 0.22) : new THREE.BoxGeometry(w, h, d);
    this.add(mat, g, x, y, z, ry, rx, rz);
  }
  cyl(mat: string, r0: number, r1: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 10) {
    const s = GFX.t >= 1 ? Math.max(seg * 2, 18) : seg;
    this.add(mat, new THREE.CylinderGeometry(r1, r0, h, s, GFX.t >= 1 ? Math.max(1, Math.round(h * 2)) : 1), x, y, z, ry, rx, rz);
  }
  build() {
    const g = new THREE.Group(), M = structureMaterials();
    for (const [mat, arr] of this.parts) {
      const geo = mergeGeometries(arr, false)!;
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, M[mat]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      g.add(mesh);
    }
    return g;
  }
}

export interface ColliderSpec { x: number; y: number; z: number; hx: number; hy: number; hz: number; ry?: number; rx?: number }
export interface StructureModel { group: THREE.Group; colliders: ColliderSpec[]; footprint: number }

/** lowest vertex of the leaf (alpha-tested / transparent / "leaf") material groups, so a crown can be lifted clear of a roof */
function leafMinY(g: THREE.BufferGeometry, mats: THREE.Material[], fallback: number) {
  const isLeaf = (m: THREE.Material | undefined) => !!m && (m.alphaTest > 0 || m.transparent || /leaf|leaves|foliage/i.test(m.name) || !!(m as THREE.MeshStandardMaterial).alphaMap);
  const pos = g.getAttribute('position'), idx = g.index; let mn = Infinity;
  for (const gr of g.groups) { if (!isLeaf(mats[gr.materialIndex ?? 0])) continue;
    for (let i = gr.start; i < gr.start + gr.count; i++) { const v = idx ? idx.getX(i) : i; mn = Math.min(mn, pos.getY(v)); } }
  return Number.isFinite(mn) ? mn : fallback;
}

export function buildStructure(type: StructureType): StructureModel {
  const b = new B();
  const col: ColliderSpec[] = [];
  switch (type) {
    case 'home': {
      // rebuilt log cabin: dry-stone plinth, saddle-notched round logs with chinking and end grain, framed and shuttered
      // windows, a braced plank door under a porch roof, shake roof with fascia/barge boards, rafter tails and ridge cap,
      // and a tapered fieldstone chimney. Same footprint and colliders as before.
      const W = 4.6, D = 4.2, H = 2.5, r = 0.16, lo = GFX.t >= 1;
      b.box('stone', W + 0.4, 0.5, D + 0.4, 0, -0.2, 0); // core of the plinth
      b.box('stone', W + 0.25, 1.5, D + 0.25, 0, -1.15, 0); // footing that runs into the slope, so the cabin never floats on uneven ground
      for (let ring = 0; ring < 2; ring++) {           // dressed stones around the plinth face
        const y = -0.28 + ring * 0.3, hgt = 0.28;
        for (const [len, fixed, alongX] of [[W + 0.6, D / 2 + 0.27, true], [W + 0.6, -D / 2 - 0.27, true], [D + 0.6, W / 2 + 0.27, false], [D + 0.6, -W / 2 - 0.27, false]] as [number, number, boolean][]) {
          let s = -len / 2 + (ring ? 0.25 : 0);
          while (s < len / 2 - 0.1) { const l = Math.min(0.42 + rand() * 0.38, len / 2 - s); const c = s + l / 2; const dep = 0.22 + rand() * 0.05;
            if (alongX) b.box('stone', l - 0.03, hgt - 0.02 + rand() * 0.02, dep, c, y, fixed, (rand() - 0.5) * 0.04); else b.box('stone', dep, hgt - 0.02 + rand() * 0.02, l - 0.03, fixed, y, c, (rand() - 0.5) * 0.04);
            s += l; }
        }
      }
      b.box('plank', W - 0.2, 0.06, D - 0.2, 0, 0.27, 0);
      const courses = Math.floor(H / (r * 2));
      const log = (len: number, x: number, y: number, z: number, alongX: boolean, rr: number) => {
        if (alongX) b.cyl('log', rr, rr * 0.97, len, x, y, z, 0, 0, Math.PI / 2); else b.cyl('log', rr, rr * 0.97, len, x, y, z, Math.PI / 2, 0, 0);
        if (lo) for (const e of [-1, 1]) { const g = new THREE.CircleGeometry(rr * 0.93, 14); // sawn end grain
          if (alongX) b.add('endgrain', g, x + e * (len / 2 + 0.003), y, z, e * Math.PI / 2); else b.add('endgrain', g, x, y, z + e * (len / 2 + 0.003), e > 0 ? 0 : Math.PI); }
      };
      const chink = (len: number, x: number, y: number, z: number, alongX: boolean) => { if (!lo) return; if (alongX) b.cyl('chink', 0.05, 0.05, len, x, y, z, 0, 0, Math.PI / 2, 6); else b.cyl('chink', 0.05, 0.05, len, x, y, z, Math.PI / 2, 0, 0, 6); };
      for (let c = 0; c < courses; c++) {
        const y = 0.4 + r + c * r * 2, rr = r * (0.94 + 0.1 * ((c * 7) % 3) / 2);
        log(W + 0.62, 0, y, -D / 2, true, rr); chink(W, 0, y + r, -D / 2, true);
        for (const s of [-1, 1]) {
          if (c >= 3 && c <= 5) { log(1.4, s * W / 2, y + r, -D / 2 + 0.7, false, rr); log(1.4, s * W / 2, y + r, D / 2 - 0.7, false, rr); }
          else { log(D + 0.62, s * W / 2, y + r, 0, false, rr); chink(D, s * W / 2, y + 2 * r, 0, false); }
        }
        if (c < 6) { for (const s of [-1, 1]) log((W - 1.2) / 2, s * (W / 4 + 0.3), y, D / 2, true, rr); }
        else { log(W + 0.62, 0, y, D / 2, true, rr); chink(W, 0, y + r, D / 2, true); }
      }
      const top = 0.4 + courses * r * 2;
      // windows: glass, frame, cross mullion, sill and a pair of board shutters swung open
      const wy = 0.4 + 4.5 * r * 2;
      for (const s of [-1, 1]) {
        const x = s * W / 2;
        b.box('glass', 0.04, 0.85, 1.2, x, wy, 0);
        b.box('dark', 0.16, 0.09, 1.36, x, wy + 0.47, 0); b.box('dark', 0.2, 0.08, 1.5, x + s * 0.03, wy - 0.47, 0);
        for (const e of [-1, 1]) b.box('dark', 0.16, 0.95, 0.09, x, wy, e * 0.645);
        b.box('dark', 0.08, 0.85, 0.05, x + s * 0.02, wy, 0); b.box('dark', 0.08, 0.05, 1.2, x + s * 0.02, wy, 0);
        for (const e of [-1, 1]) { const zc = e * (0.7 + 0.32);
          for (let k = 0; k < 3; k++) b.box('plank', 0.04, 0.92, 0.2, x + s * 0.26, wy, zc + (k - 1) * 0.205, 0);
          b.box('dark', 0.045, 0.08, 0.6, x + s * 0.29, wy + 0.3, zc); b.box('dark', 0.045, 0.08, 0.6, x + s * 0.29, wy - 0.3, zc); b.box('dark', 0.045, 0.07, 0.68, x + s * 0.29, wy, zc, 0, 0.82); }
      }
      // door: frame, lintel, vertical boards with ledges and a Z-brace, iron handle
      const dz = D / 2;
      for (const e of [-1, 1]) b.box('dark', 0.14, 2.05, 0.2, e * 0.6, 1.42, dz);
      b.box('dark', 1.36, 0.16, 0.26, 0, 0.4 + 6 * r * 2 - 0.1, dz);
      const dg2 = new B(); // build the open door leaf around its hinge
      for (let k = 0; k < 5; k++) b.box('plank', 0.06, 1.92, 0.205, -0.55 + 0.04, 1.4, dz + 0.1 + k * 0.21);
      for (const yy of [0.75, 2.05]) b.box('dark', 0.05, 0.12, 0.98, -0.55 - 0.01, yy, dz + 0.52);
      b.box('dark', 0.05, 0.1, 1.45, -0.55 - 0.01, 1.4, dz + 0.52, 0, 0.98);
      b.cyl('metal', 0.018, 0.018, 0.16, -0.55 - 0.06, 1.35, dz + 0.9, 0, 0, Math.PI / 2, 8);
      void dg2;
      // roof: shake courses on sheathing, fascia + barge boards, rafter tails, ridge cap
      const rise = 1.5, half = W / 2 + 0.55, slope = Math.atan2(rise, half), len = Math.hypot(rise, half);
      const rows = lo ? 10 : 6;
      for (const s of [-1, 1]) {
        b.box('dark', len + 0.05, 0.05, D + 1.15, s * half / 2, top + rise / 2 + 0.03, 0, 0, 0, -s * slope); // sheathing
        for (let k = 0; k < rows; k++) {
          const f = (k + 0.5) / rows, cx = s * half * (1 - f), cy = top + rise * f + 0.1;
          if (lo) { // individual shakes, staggered, slightly varied
            const n = 9, wsh = (D + 1.2) / n;
            for (let j = 0; j < n; j++) { const jo = (k % 2 ? 0.5 : 0) * wsh; const zc = -((D + 1.2) / 2) + wsh * (j + 0.5) + jo; if (zc > (D + 1.2) / 2) continue;
              b.box(rand() < 0.22 ? 'plank' : rand() < 0.15 ? 'dark' : 'roof', len / rows + 0.2, 0.07 + rand() * 0.03, wsh - 0.03, cx, cy + 0.008 * rand(), zc, 0, 0, -s * slope - 0.04 - rand() * 0.03); }
          } else b.box('roof', len / rows + 0.18, 0.09, D + 1.2, cx, cy, 0, 0, 0, -s * slope);
        }
        b.box('dark', 0.05, 0.2, D + 1.25, s * (half + 0.03), top + 0.03, 0); // fascia
        for (const e of [-1, 1]) b.box('dark', len + 0.1, 0.2, 0.05, s * half / 2, top + rise / 2 + 0.1, e * (D / 2 + 0.62), 0, 0, -s * slope); // barge boards
        if (lo) for (let k = 0; k < 6; k++) b.box('dark', 0.5, 0.1, 0.08, s * (W / 2 + 0.2), top - 0.02, -D / 2 + k * (D / 5), 0, 0, -s * slope); // rafter tails
      }
      for (const s of [-1, 1]) b.box('dark', 0.36, 0.05, D + 1.3, s * 0.13, top + rise + 0.13, 0, 0, 0, -s * slope); // ridge cap
      b.cyl('log', 0.14, 0.14, D + 1.3, 0, top + rise + 0.02, 0, Math.PI / 2, 0, 0);
      // gables: vertical board-and-batten
      const tri = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, rise)]);
      const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.12, bevelEnabled: false });
      b.add('plank', tg, 0, top, D / 2 - 0.06); b.add('plank', tg, 0, top, -D / 2 - 0.06);
      if (lo) for (const e of [-1, 1]) for (let k = -4; k <= 4; k++) { const x = k * 0.5, hh = rise * (1 - Math.abs(x) / (W / 2)) - 0.05; if (hh > 0.1) b.box('dark', 0.05, hh, 0.04, x, top + hh / 2, e * (D / 2 + 0.08)); }
      // tapered fieldstone chimney with a cap
      const chH = top + rise + 0.6, cxm = W / 2 - 0.9, czm = -D / 2 + 0.8;
      { const sh = top - 0.2; // wide firebox below the eave, a sloped shoulder, then a slimmer stack through the roof
        b.box('stone', 1.0, sh, 1.0, cxm, sh / 2, czm);
        b.add('stone', new THREE.CylinderGeometry(0.42 * Math.SQRT2, 0.5 * Math.SQRT2, 0.45, 4, 1).rotateY(Math.PI / 4), cxm, sh + 0.22, czm);
        b.box('stone', 0.76, chH - sh - 0.4, 0.76, cxm, sh + 0.4 + (chH - sh - 0.4) / 2, czm);
        if (lo) for (let k = 0; k < 14; k++) { const yy = 0.3 + rand() * (chH - 0.6), side = k % 4, ww = yy < sh ? 0.5 : 0.38, o = (rand() - 0.5) * ww * 1.4;
          const px = side === 0 ? ww + 0.01 : side === 1 ? -ww - 0.01 : o, pz = side === 2 ? ww + 0.01 : side === 3 ? -ww - 0.01 : o;
          b.box('stone', side < 2 ? 0.06 : 0.22 + rand() * 0.12, 0.13 + rand() * 0.06, side < 2 ? 0.22 + rand() * 0.12 : 0.06, cxm + px, yy, czm + pz); } }
      b.cyl('dark', 0.13, 0.11, 0.32, cxm, chH + 0.3, czm, 0, 0, 0, 10); // flue pot
      b.box('stone', 0.92, 0.1, 0.92, cxm, chH + 0.05, czm); b.box('dark', 0.36, 0.06, 0.36, cxm, chH + 0.11, czm);
      // porch: deck boards on joists, steps, two posts with knee braces carrying a shake lean-to over the door
      for (let k = 0; k < 6; k++) b.box('plank', 0.33, 0.08, 1.05, -0.84 + k * 0.335, 0.32, D / 2 + 0.75);
      b.box('dark', 2.1, 0.14, 0.1, 0, 0.22, D / 2 + 1.25);
      b.box('plank', 1.2, 0.07, 0.3, 0, 0.12, D / 2 + 1.45); b.box('plank', 1.2, 0.07, 0.3, 0, -0.06, D / 2 + 1.7);
      for (const e of [-1, 1]) { b.cyl('log', 0.07, 0.07, 1.95, e * 0.95, 1.33, D / 2 + 1.18); b.box('dark', 0.06, 0.06, 0.55, e * 0.95, 2.12, D / 2 + 0.95, 0, 0.75); }
      b.box('log', 2.2, 0.12, 0.12, 0, 2.33, D / 2 + 1.18);
      b.box('roof', 2.5, 0.07, 1.35, 0, 2.52, D / 2 + 0.72, 0, 0.32);
      // interior: table + bed
      b.box('plank', 1.0, 0.08, 0.7, -1.1, 1.0, -1.2); b.cyl('dark', 0.05, 0.05, 0.6, -1.1, 0.68, -1.2);
      b.box('plank', 0.9, 0.35, 1.9, 1.5, 0.55, -0.9); b.box('sail', 0.85, 0.1, 1.85, 1.5, 0.78, -0.9);
      col.push({ x: 0, y: -0.1, z: 0, hx: (W + 0.6) / 2, hy: 0.45, hz: (D + 0.6) / 2 });
      col.push({ x: 0, y: 1.6, z: -D / 2, hx: W / 2 + 0.2, hy: 1.4, hz: 0.18 });
      for (const s of [-1, 1]) col.push({ x: s * W / 2, y: 1.6, z: 0, hx: 0.18, hy: 1.4, hz: D / 2 + 0.2 });
      for (const s of [-1, 1]) col.push({ x: s * (W / 4 + 0.32), y: 1.6, z: D / 2, hx: (W - 1.2) / 4, hy: 1.4, hz: 0.18 });
      const hg = b.build();
      if (on(1)) {
        // lived-in dressing: scanned barrel, crate, bucket, chopping stump with hatchet, kindling and a porch lantern
        addScan(hg, 'barrel_01', 0.92, W / 2 + 0.5, 0, D / 2 + 0.15, 0.4);
        addScan(hg, 'wooden_bucket_01', 0.42, W / 2 + 0.55, 0, D / 2 + 0.85, 1.1);
        addScan(hg, 'wooden_crate_01', 0.85, W / 2 + 0.5, 0, D / 2 - 0.95, Math.PI / 2 + 0.15, true);
        addScan(hg, 'wooden_crate_01', 0.8, W / 2 + 0.5, 0.36, D / 2 - 0.9, Math.PI / 2 - 0.1, true);
        addScan(hg, 'tree_stump_01', 1.0, -W / 2 - 0.9, -0.12, D / 2 + 1.0, 0.7, true);
        addScan(hg, 'hatchet', 0.42, -W / 2 - 0.85, 0.42, D / 2 + 1.0, 0.3, false, 0.35, 0.0);
        addScan(hg, 'dry_branches_medium_01', 1.1, -W / 2 - 0.4, 0, D / 2 - 0.5, 1.9, true);
        addScan(hg, 'lantern_01', 0.34, 0.95, 1.86, D / 2 + 0.22, 0.2);
      }
      return { group: hg, colliders: col, footprint: 3.6 };
    }
    case 'dock': {
      const L = 12, W = 2.4;
      for (let z = 0; z < L; z += 0.34) b.box('plank', W * (0.97 + rand() * 0.06), 0.07, 0.3, (rand() - 0.5) * 0.06, (rand() - 0.5) * 0.015, z + 0.15, (rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.02);
      // rope lashings on the posts
      for (let z = 0.3; z <= L; z += 2.2) for (const s of [-1, 1]) for (const yy of [-0.05, 0.05]) b.add('rope', new THREE.TorusGeometry(0.135, 0.022, 8, 24), s * (W / 2 + 0.05), yy - 0.18, z, 0, Math.PI / 2, 0);
      // top rail along the walkway
      b.cyl('log', 0.05, 0.05, L, W / 2 + 0.05, 0.92, L / 2, Math.PI / 2, 0, 0);
      for (const s of [-1, 1]) b.box('plank', 0.12, 0.2, L, s * (W / 2 - 0.06), -0.12, L / 2);
      // solid round piles (thicker, ending in the seabed rather than 14 m stilts), a dark wet/weed band at the waterline and a cap on each
      for (let z = 0.3; z <= L; z += 2.2) for (const s of [-1, 1]) { const px = s * (W / 2 + 0.05);
        b.cyl('log', 0.2, 0.18, 3.0, px, -1.25, z); // ~2.7 m below the water: into the shallow seabed, not long stilts
        b.cyl('dark', 0.215, 0.215, 1.1, px, -0.75, z);
        b.cyl('dark', 0.2, 0.17, 0.08, px, 0.24, z); }
      if (GFX.t >= 1) for (let z = 1.4; z < L; z += 2.2) b.cyl('log', 0.17, 0.16, 2.6, 0, -1.4, z); // centre row under the walkway
      for (const s of [-1, 1]) { b.cyl('dark', 0.1, 0.12, 0.6, s * 0.8, 0.3, L - 0.3); }
      for (let z = 2.5; z < L; z += 2.2) b.cyl('rope', 0.03, 0.03, 2.2, W / 2 + 0.05, 0.75, z - 1.1, Math.PI / 2, 0, 0);
      for (let z = 0.3; z <= L; z += 2.2) b.cyl('log', 0.07, 0.07, 0.9, W / 2 + 0.05, 0.45, z);
      // rebuilt: stringers under the deck, cross bracing between the piles and cleats on the end
      for (const s of [-1, 0, 1]) b.box('dark', 0.1, 0.16, L, s * (W / 2 - 0.3), -0.2, L / 2);
      if (GFX.t >= 1) for (let z = 0.3; z + 2.2 <= L; z += 2.2) for (const s of [-1, 1]) b.box('dark', 0.08, 0.14, 2.5, s * (W / 2 + 0.12), -0.55, z + 1.1, 0, (z / 2.2) % 2 ? 0.4 : -0.4);
      for (const s of [-1, 1]) b.box('metal', 0.08, 0.06, 0.32, s * (W / 2 - 0.2), 0.07, L - 0.6);
      col.push({ x: 0, y: -0.1, z: L / 2, hx: W / 2, hy: 0.1, hz: L / 2 });
      col.push({ x: W / 2 + 0.05, y: 0.5, z: L / 2, hx: 0.06, hy: 0.5, hz: L / 2 });
      const dg = b.build();
      if (on(1)) { addScan(dg, 'lifebuoy', 0.8, W / 2 + 0.14, 0.62, 4.6, Math.PI / 2); addScan(dg, 'barrel_01', 0.9, -0.62, 0.03, L - 0.9, 0.6); addScan(dg, 'wooden_bucket_01', 0.4, -0.5, 0.03, L - 1.8, 0.2); }
      return { group: dg, colliders: col, footprint: 2 };
    }
    case 'treehouse': {
      const Hd = 4.6;
      b.cyl('log', 1.05, 0.8, Hd + 0.2, 0, (Hd + 0.2) / 2, 0, 0, 0, 0, 14); // lower trunk (flared base below)
      if (!on(1)) for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.cyl('log', 0.45, 0.2, 2.2, Math.cos(a) * 1.1, 0.3, Math.sin(a) * 1.1, Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1); }
      // octagonal deck: radial joists on knee braces, individual boards, a rail with balusters (fewer parts on phones)
      const deckR = 3.2, hi = GFX.t >= 1;
      const gapI = 2;
      b.add('plank', new THREE.CylinderGeometry(deckR, deckR, 0.08, 8), 0, Hd + 0.05, 0, Math.PI / 8); // sub-floor (also the collider's top)
      if (hi) for (let r = 0.9; r < deckR - 0.1; r += 0.26) { // ring boards with gaps, each ring a slightly different tone via tiny height jitter
        const seg = 8, rr = r * Math.cos(Math.PI / 8);
        for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2 + Math.PI / 8 + Math.PI / 8; const len = 2 * r * Math.tan(Math.PI / 8) * 1.02;
          b.box('plank', len, 0.05, 0.22, Math.cos(a) * rr, Hd + 0.115 + ((i * 7 + Math.round(r * 10)) % 3) * 0.004, Math.sin(a) * rr, -a + Math.PI / 2); } }
      for (let i = 0; i < 8; i++) { // joists + knee braces from the trunk
        const a = i / 8 * Math.PI * 2;
        b.box('dark', deckR * 0.92, 0.2, 0.14, Math.cos(a) * deckR * 0.5, Hd - 0.12, Math.sin(a) * deckR * 0.5, -a);
        if (hi || i % 2 === 0) { const r0 = 0.8, r1 = 2.2, y0 = Hd - 2.0, y1 = Hd - 0.2, len = Math.hypot(r1 - r0, y1 - y0);
          b.box('log', 0.16, len, 0.16, Math.cos(a) * (r0 + r1) / 2, (y0 + y1) / 2, Math.sin(a) * (r0 + r1) / 2, -a, 0, -Math.atan2(r1 - r0, y1 - y0)); }
      }
      b.cyl('dark', deckR * 1.0, deckR * 1.0, 0.16, 0, Hd - 0.02, 0, 0, 0, 0, 8); // rim beam
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + Math.PI / 8, a2 = a + Math.PI / 4;
        const x1 = Math.cos(a) * deckR * 0.97, z1 = Math.sin(a) * deckR * 0.97, x2 = Math.cos(a2) * deckR * 0.97, z2 = Math.sin(a2) * deckR * 0.97;
        b.cyl('log', 0.08, 0.08, 1.05, x1, Hd + 0.6, z1);
        if (i !== gapI) {
          const span = Math.hypot(x2 - x1, z2 - z1), yaw = -Math.atan2(z2 - z1, x2 - x1);
          b.cyl('log', 0.055, 0.055, span, (x1 + x2) / 2, Hd + 1.08, (z1 + z2) / 2, 0, yaw, Math.PI / 2); // hand rail
          b.box('dark', span, 0.08, 0.1, (x1 + x2) / 2, Hd + 0.24, (z1 + z2) / 2, yaw); // bottom rail
          const nb = hi ? 5 : 2;
          for (let k = 1; k <= nb; k++) { const t = k / (nb + 1); b.box('plank', 0.06, 0.8, 0.06, x1 + (x2 - x1) * t, Hd + 0.66, z1 + (z2 - z1) * t, yaw); }
        }
        b.cyl('log', 0.13, 0.11, Hd, Math.cos(a) * 2.4, Hd / 2, Math.sin(a) * 2.4);
      }
      // hut on deck: log walls with corner posts, a door facing the ramp side, framed window, gabled thatch roof
      { const hx = -0.6, hz = -1.0, W = 2.4, D = 2.0, H = 2.0, y0 = Hd + 0.1;
        const nLog = hi ? 8 : 4, lh = H / nLog;
        for (let k = 0; k < nLog; k++) { const y = y0 + lh * (k + 0.5);
          b.cyl('log', lh * 0.52, lh * 0.52, W + 0.2, hx, y, hz - D / 2, 0, 0, Math.PI / 2, 8); // back wall
          b.cyl('log', lh * 0.52, lh * 0.52, D + 0.2, hx - W / 2, y, hz, Math.PI / 2, 0, 0, 8); // left
          b.cyl('log', lh * 0.52, lh * 0.52, D + 0.2, hx + W / 2, y, hz, Math.PI / 2, 0, 0, 8); // right
          if (y > y0 + 1.55) b.cyl('log', lh * 0.52, lh * 0.52, W + 0.2, hx, y, hz + D / 2, 0, 0, Math.PI / 2, 8); // over the door
          else { b.cyl('log', lh * 0.52, lh * 0.52, 0.75, hx - W / 2 + 0.38, y, hz + D / 2, 0, 0, Math.PI / 2, 8); b.cyl('log', lh * 0.52, lh * 0.52, 0.75, hx + W / 2 - 0.38, y, hz + D / 2, 0, 0, Math.PI / 2, 8); }
        }
        b.box('dark', 0.9, 0.08, 0.14, hx, y0 + 1.55, hz + D / 2 + 0.02); // door lintel
        b.box('glass', 0.5, 0.45, 0.04, hx - W / 2 - 0.02, y0 + 1.15, hz, Math.PI / 2);
        b.box('dark', 0.62, 0.07, 0.07, hx - W / 2 - 0.08, y0 + 1.4, hz, Math.PI / 2); b.box('dark', 0.62, 0.07, 0.07, hx - W / 2 - 0.08, y0 + 0.9, hz, Math.PI / 2);
        const rise = 1.05, half = W / 2 + 0.35, sl = Math.atan2(rise, half), len = Math.hypot(rise, half);
        for (const s of [-1, 1]) { b.box('roof', len + 0.1, 0.16, D + 0.7, hx + s * half / 2, y0 + H + rise / 2 + 0.05, hz, 0, 0, -s * sl); b.box('dark', len + 0.1, 0.12, 0.06, hx + s * half / 2, y0 + H + rise / 2, hz + D / 2 + 0.36, 0, 0, -s * sl); }
        b.box('dark', 0.2, 0.12, D + 0.8, hx, y0 + H + rise + 0.08, hz); // ridge
        // gable triangles
        for (const e of [-1, 1]) { const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-W / 2, 0, 0, W / 2, 0, 0, 0, rise, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 0.5], 2)); tri.computeVertexNormals();
          const tg = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, rise)]), { depth: 0.08, bevelEnabled: false }); tg.translate(0, 0, -0.04);
          b.add('plank', tg, hx, y0 + H, hz + e * D / 2); tri.dispose(); }
      }
      // ramp from the ground up to the gap in the railing
      const gapA = 2 / 8 * Math.PI * 2 + Math.PI / 8 + Math.PI / 8;
      const rx = Math.cos(gapA), rz = Math.sin(gapA);
      const run = 7.5, rampLen = Math.hypot(run, Hd), ang = Math.atan2(Hd, run);
      const mx = rx * (deckR + run / 2 - 0.2), mz = rz * (deckR + run / 2 - 0.2);
      const yaw = -Math.atan2(rz, rx) + Math.PI / 2;
      b.add('plank', new THREE.BoxGeometry(1.3, 0.12, rampLen), mx, Hd / 2, mz, yaw, ang, 0);
      for (let k = 0; k < 9; k++) { const t = k / 8; b.box('dark', 1.35, 0.05, 0.06, rx * (deckR - 0.2 + run * (1 - t)), Hd * t + 0.08, rz * (deckR - 0.2 + run * (1 - t)), yaw); }
      // the tree carries on up through the hut roof into a full crown: upper trunk, spreading limbs, and leaf masses
      // whose lowest leaves start well above the hut's ridge so the hut stays in view
      const roofTop = Hd + 0.1 + 2.0 + 1.05 + 0.2, leafBase = roofTop + 1.1;
      const tm = A.models.tree_a[0];
      const crown = (h: number, x: number, z: number, base: number, ry: number) => {
        const c = fitted(tm, h); c.computeBoundingBox(); const bb = c.boundingBox!;
        c.translate(-(bb.min.x + bb.max.x) / 2, 0, -(bb.min.z + bb.max.z) / 2); c.rotateY(ry);
        const lm = leafMinY(c, tm.mats, bb.min.y + (bb.max.y - bb.min.y) * 0.35); c.translate(x, base - lm, z); return c;
      };
      const topY = leafBase + 2.6;
      b.cyl('log', 0.8, 0.5, topY - Hd, 0, Hd + (topY - Hd) / 2, 0, 0, 0, 0, 14); // upper trunk
      const limbs: [number, number, number, number][] = [[0.5, 0.75, 4.2, Hd + 3.4], [2.3, 0.85, 3.8, Hd + 3.9], [3.6, 0.7, 4.0, Hd + 3.2], [5.0, 0.9, 3.6, Hd + 4.3], [1.4, 0.35, 3.0, topY - 0.8]];
      for (const [a, t, len, y] of limbs) { const dx = Math.sin(t) * Math.cos(a), dy = Math.cos(t), dz = Math.sin(t) * Math.sin(a);
        b.cyl('log', 0.3, 0.1, len, dx * len / 2, y + dy * len / 2, dz * len / 2, 0, -a, -t, 10);
        if (hi) { const l2 = len * 0.55, a2 = a + 0.6, t2 = t + 0.25; const bx = dx * len * 0.6, by = y + dy * len * 0.6, bz = dz * len * 0.6;
          b.cyl('log', 0.12, 0.05, l2, bx + Math.sin(t2) * Math.cos(a2) * l2 / 2, by + Math.cos(t2) * l2 / 2, bz + Math.sin(t2) * Math.sin(a2) * l2 / 2, 0, -a2, -t2, 8); } }
      const g = b.build();
      const crowns = [crown(9.5, 0, 0, leafBase, 0)];
      if (hi) crowns.push(crown(7.0, 2.6, 1.8, leafBase - 0.2, 1.9), crown(6.5, -2.2, 2.0, leafBase + 0.4, 3.7), crown(6.0, 0.8, -2.8, leafBase + 0.8, 5.1));
      // side crowns are leaf masses only (their own trunk parts hidden) so no stray trunks float in the air
      const hidden = new THREE.MeshBasicMaterial({ visible: false });
      const leafOnly = tm.mats.map(m => (m.alphaTest > 0 || m.transparent || /leaf|leaves|foliage/i.test(m.name) || !!(m as THREE.MeshStandardMaterial).alphaMap) ? m : hidden);
      crowns.forEach((c, i) => { const m = new THREE.Mesh(c, i ? leafOnly : tm.mats); m.castShadow = true; g.add(m); });
      if (on(1)) { addScan(g, 'root_cluster_01', 4.6, 0, -0.15, 0, 0.4, true); addScan(g, 'barrel_01', 0.8, -1.4, Hd + 0.09, 0.6, 0.3); addScan(g, 'lantern_01', 0.3, 0.2, Hd + 0.09, 1.3, 0.8); }
      col.push({ x: 0, y: 3, z: 0, hx: 0.85, hy: 3, hz: 0.85 });
      col.push({ x: 0, y: Hd, z: 0, hx: deckR * 0.75, hy: 0.09, hz: deckR * 0.75, ry: Math.PI / 8 });
      col.push({ x: -0.6, y: Hd + 1.1, z: -1.0, hx: 1.2, hy: 1.0, hz: 1.0 });
      col.push({ x: mx, y: Hd / 2, z: mz, hx: 0.65, hy: 0.06, hz: rampLen / 2, ry: yaw, rx: ang });
      return { group: g, colliders: col, footprint: 4.5 };
    }
    case 'boat': {
      // hull from cross-sections
      const L = 4.6, Wd = 1.7, Hh = 0.8, NS = GFX.t >= 1 ? 48 : 18, NR = GFX.t >= 1 ? 24 : 10;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NS; i++) {
        const t = i / NS, z = (t - 0.5) * L;
        const bow = Math.pow(Math.max(0, t - 0.55) / 0.45, 1.7), stern = Math.pow(Math.max(0, 0.18 - t) / 0.18, 2);
        const w = Wd / 2 * (1 - bow * 0.97 - stern * 0.25);
        const keel = -Hh * (1 - bow * 0.35) + bow * 0.25;
        for (let j = 0; j <= NR; j++) {
          const a = (j / NR) * Math.PI;
          const x = -Math.cos(a) * w, y = keel * Math.pow(Math.sin(a), 0.7) + 0.12 * bow * (1 - Math.sin(a));
          pos.push(x, y, z); uv.push(t * 3, j / NR * 2);
        }
      }
      for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, c = a + NR + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
      const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); hg.setIndex(idx); hg.computeVertexNormals();
      const hull = new THREE.Mesh(hg, structureMaterials().hull.clone()); (hull.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; hull.castShadow = true;
      for (const s of [-1, 1]) b.box('trim', 0.08, 0.1, L * 0.82, s * Wd / 2 * 0.96, 0.05, -0.15, 0, 0, 0);
      b.box('plank', Wd * 0.9, 0.06, 0.32, 0, -0.15, -0.3); b.box('plank', Wd * 0.85, 0.06, 0.32, 0, -0.15, 0.9); b.box('plank', Wd * 0.6, 0.06, 0.5, 0, -0.15, -1.6);
      b.box('plank', Wd * 0.8, 0.05, L * 0.75, 0, -0.55, -0.1);
      b.cyl('log', 0.07, 0.06, 4.6, 0, 2.0, 0.6);
      b.cyl('log', 0.05, 0.05, 2.2, 0, 0.55, -0.4, 0, 0, Math.PI / 2 - 0.05);
      // oars
      for (const s of [-1, 1]) b.cyl('plank', 0.03, 0.03, 2.4, s * 1.0, 0.0, -0.4, 0.15, 0, s * 1.2);
      // gunwale rails, ribs, rudder, boom and rigging
      const gun = (s: number) => { const pts: THREE.Vector3[] = []; for (let i = 0; i <= 16; i++) { const t = i / 16, z = (t - 0.5) * L; const bow = Math.pow(Math.max(0, t - 0.55) / 0.45, 1.7), stern = Math.pow(Math.max(0, 0.18 - t) / 0.18, 2); pts.push(new THREE.Vector3(s * Wd / 2 * (1 - bow * 0.97 - stern * 0.25), 0.02 + bow * 0.12, z)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 10, false); };
      if (GFX.t >= 1) { b.add('trim', gun(-1)); b.add('trim', gun(1)); }
      for (let k = 0; k < 6; k++) { const z = -1.6 + k * 0.6; b.add('dark', new THREE.TorusGeometry(Wd * 0.42, 0.025, 6, 24, Math.PI), 0, -0.05, z, 0, 0, Math.PI); }
      b.box('dark', 0.06, 0.7, 0.45, 0, -0.35, -L / 2 - 0.1);
      // clinker strakes: thin dark battens following the hull lines, a stem post, transom, mast step, thwart knees, fenders (detail on High+)
      const hullAt = (t: number, f: number) => { const z = (t - 0.5) * L; const bow = Math.pow(Math.max(0, t - 0.55) / 0.45, 1.7), stern = Math.pow(Math.max(0, 0.18 - t) / 0.18, 2);
        const w = Wd / 2 * (1 - bow * 0.97 - stern * 0.25), keel = -Hh * (1 - bow * 0.35) + bow * 0.25; const a = f * Math.PI / 2;
        return [w * Math.cos(a) * 1.01, keel * Math.pow(Math.sin(a), 0.7) + 0.12 * bow * (1 - Math.sin(a)), z] as const; };
      if (GFX.t >= 1) for (const f of [0.28, 0.5, 0.72]) for (const s of [-1, 1]) {
        const pts: THREE.Vector3[] = []; for (let i = 0; i <= 14; i++) { const p = hullAt(0.02 + i / 14 * 0.96, f); pts.push(new THREE.Vector3(s * p[0], p[1], p[2])); }
        b.add('dark', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.018, 4, false)); }
      b.box('dark', 0.09, 1.0, 0.12, 0, -0.25, L / 2 - 0.02, 0, -0.35, 0); // stem
      b.box('plank', Wd * 0.72, 0.62, 0.06, 0, -0.28, -L / 2 + 0.08); // transom
      b.box('dark', 0.3, 0.12, 0.3, 0, -0.5, 0.6); // mast step
      for (const s of [-1, 1]) { b.box('dark', 0.06, 0.28, 0.2, s * Wd * 0.4, -0.05, 0.9); b.box('dark', 0.06, 0.28, 0.2, s * Wd * 0.42, -0.05, -0.3); }
      if (GFX.t >= 1) for (const s of [-1, 1]) for (const z of [-0.6, 0.5]) b.cyl('rope', 0.09, 0.09, 0.42, s * (Wd / 2 + 0.06), -0.2, z, 0, 0, 0, 8); // fenders
      b.cyl('log', 0.035, 0.035, 2.1, 0, 0.78, -0.42, Math.PI / 2, 0, 0);
      b.cyl('rope', 0.008, 0.008, 3.8, 0, 2.55, 1.55, -0.42, 0, 0);
      b.cyl('rope', 0.008, 0.008, 3.6, 0, 2.5, -0.35, 0.38, 0, 0);
      const g = b.build(); g.add(hull);
      // billowing sail: a subdivided triangle bellied out by the wind
      const sailGeo = new THREE.BufferGeometry();
      { const SN = GFX.t >= 1 ? 24 : 6; const A = new THREE.Vector3(0, 4.2, 0.62), Bv = new THREE.Vector3(0, 0.8, 0.62), C = new THREE.Vector3(0, 0.8, -1.45); const sp: number[] = [], su: number[] = [], si: number[] = [];
        const row = (i: number) => (i * (i + 1)) / 2;
        for (let i = 0; i <= SN; i++) for (let j = 0; j <= i; j++) { const u = i / SN, v = i ? j / i : 0; const p = A.clone().lerp(Bv, u).lerp(A.clone().lerp(C, u), v); const belly = Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.35 * u; p.x += belly; sp.push(p.x, p.y, p.z); su.push(0.5 - (v - 0.5) * u, 1 - u); }
        for (let i = 0; i < SN; i++) for (let j = 0; j <= i; j++) { const a = row(i) + j, b2 = row(i + 1) + j, c2 = row(i + 1) + j + 1; si.push(a, b2, c2); if (j < i) si.push(a, c2, a + 1); }
        sailGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sailGeo.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2)); sailGeo.setIndex(si); sailGeo.computeVertexNormals(); }
      const sailM = new THREE.Mesh(sailGeo, structureMaterials().sail); sailM.name = 'sail'; sailM.castShadow = true; g.add(sailM);
      if (on(1)) { addScan(g, 'wooden_bucket_01', 0.36, 0.35, -0.55, -1.0, 0.4); addScan(g, 'lantern_01', 0.28, -0.4, -0.12, 0.9, 1.2); }
      return { group: g, colliders: [], footprint: 2.5 };
    }
    case 'lamp': {
      b.cyl('stone', 0.32, 0.22, 1.6, 0, 0.8, 0, 0, 0, 0, 8);
      if (!on(1)) b.add('crystal', new THREE.OctahedronGeometry(0.28, 0), 0, 1.95, 0);
      else for (let k = 0; k < 6; k++) { // faceted quartz points instead of one octahedron
        const h = k ? 0.22 + 0.12 * ((k * 37) % 5) / 5 : 0.5, r = k ? 0.045 : 0.08, a = k * 1.13, tilt = k ? 0.45 : 0;
        const pr = new THREE.CylinderGeometry(r, r, h, 6); pr.translate(0, h / 2, 0); const tip = new THREE.ConeGeometry(r, r * 2.2, 6); tip.translate(0, h + r * 1.1, 0);
        for (const gg of [pr, tip]) b.add('crystal', gg, Math.cos(a) * (k ? 0.07 : 0), 1.64, Math.sin(a) * (k ? 0.07 : 0), a, tilt * Math.sin(a), tilt * Math.cos(a));
      }
      b.cyl('dark', 0.3, 0.3, 0.08, 0, 1.62, 0, 0, 0, 0, 8);
      col.push({ x: 0, y: 0.8, z: 0, hx: 0.3, hy: 0.8, hz: 0.3 });
      return { group: b.build(), colliders: col, footprint: 1 };
    }
  }
}

export function ghostify(g: THREE.Object3D) {
  const ok = new THREE.MeshBasicMaterial({ color: '#4dff9a', transparent: true, opacity: 0.38, depthWrite: false });
  const bad = new THREE.MeshBasicMaterial({ color: '#ff4d5a', transparent: true, opacity: 0.38, depthWrite: false });
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = ok; (o as THREE.Mesh).castShadow = false; } });
  return (valid: boolean) => { ok.visible = valid; bad.visible = !valid; g.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = valid ? ok : bad; }); };
}
