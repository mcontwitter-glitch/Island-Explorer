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
    stone: new THREE.MeshStandardMaterial({ map: stone, roughness: 0.95 }),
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
const BOXUV: Record<string, number> = { plank: 1.1, log: 1.2, roof: 1.6, dark: 1.1 };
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

export function buildStructure(type: StructureType): StructureModel {
  const b = new B();
  const col: ColliderSpec[] = [];
  switch (type) {
    case 'home': {
      const W = 4.6, D = 4.2, H = 2.5, r = 0.16;
      b.box('stone', W + 0.6, 0.7, D + 0.6, 0, -0.1, 0);
      b.box('plank', W - 0.2, 0.06, D - 0.2, 0, 0.27, 0);
      const courses = Math.floor(H / (r * 2));
      for (let c = 0; c < courses; c++) {
        const y = 0.4 + r + c * r * 2;
        // back wall
        b.cyl('log', r, r, W + 0.5, 0, y, -D / 2, 0, 0, Math.PI / 2);
        // side walls (window gap on courses 3-5)
        for (const s of [-1, 1]) {
          if (c >= 3 && c <= 5) { b.cyl('log', r, r, 1.4, s * W / 2, y, -D / 2 + 0.7, Math.PI / 2, 0, 0); b.cyl('log', r, r, 1.4, s * W / 2, y, D / 2 - 0.7, Math.PI / 2, 0, 0); }
          else b.cyl('log', r, r, D + 0.5, s * W / 2, y + r, 0, Math.PI / 2, 0, 0);
        }
        // front wall with door gap
        if (c < 6) { b.cyl('log', r, r, (W - 1.2) / 2, -W / 4 - 0.3, y, D / 2, 0, 0, Math.PI / 2); b.cyl('log', r, r, (W - 1.2) / 2, W / 4 + 0.3, y, D / 2, 0, 0, Math.PI / 2); }
        else b.cyl('log', r, r, W + 0.5, 0, y, D / 2, 0, 0, Math.PI / 2);
      }
      const top = 0.4 + courses * r * 2;
      // windows
      for (const s of [-1, 1]) { b.box('glass', 0.05, 0.85, 1.2, s * W / 2, 0.4 + 4.5 * r * 2, 0); b.box('dark', 0.12, 0.1, 1.4, s * W / 2, 0.4 + 3 * r * 2 - 0.02, 0); b.box('dark', 0.12, 0.1, 1.4, s * W / 2, 0.4 + 6 * r * 2 - 0.05, 0); }
      // door (open)
      b.box('plank', 0.06, 1.95, 1.05, -0.55 + 0.03, 1.4, D / 2 + 0.5, 0.0);
      b.box('dark', 1.3, 0.12, 0.3, 0, 0.4 + 6 * r * 2 - 0.1, D / 2);
      // gable roof
      const rise = 1.5, half = W / 2 + 0.55, slope = Math.atan2(rise, half), len = Math.hypot(rise, half);
      // overlapping shingle courses on each roof slope
      const rows = 8;
      for (const s of [-1, 1]) for (let k = 0; k < rows; k++) {
        const f = (k + 0.5) / rows, cx = s * half * (1 - f), cy = top + rise * f + 0.1;
        b.box('roof', len / rows + 0.18, 0.09, D + 1.2, cx, cy, 0, 0, 0, -s * slope);
      }
      b.cyl('log', 0.14, 0.14, D + 1.3, 0, top + rise + 0.1, 0, Math.PI / 2, 0, 0);
      // gable fill
      const tri = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(0, rise)]);
      const tg = new THREE.ExtrudeGeometry(tri, { depth: 0.12, bevelEnabled: false });
      b.add('plank', tg, 0, top, D / 2 - 0.06); b.add('plank', tg, 0, top, -D / 2 - 0.06);
      // chimney
      b.box('stone', 0.8, top + rise + 0.6, 0.8, W / 2 - 0.9, (top + rise + 0.6) / 2, -D / 2 + 0.8);
      // porch + steps
      b.box('plank', 2.0, 0.12, 1.0, 0, 0.3, D / 2 + 0.8);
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
      for (let z = 0.3; z <= L; z += 2.2) for (const s of [-1, 1]) b.cyl('log', 0.13, 0.12, 14, s * (W / 2 + 0.05), -7, z);
      for (const s of [-1, 1]) { b.cyl('dark', 0.1, 0.12, 0.6, s * 0.8, 0.3, L - 0.3); }
      for (let z = 2.5; z < L; z += 2.2) b.cyl('rope', 0.03, 0.03, 2.2, W / 2 + 0.05, 0.75, z - 1.1, Math.PI / 2, 0, 0);
      for (let z = 0.3; z <= L; z += 2.2) b.cyl('log', 0.07, 0.07, 0.9, W / 2 + 0.05, 0.45, z);
      col.push({ x: 0, y: -0.1, z: L / 2, hx: W / 2, hy: 0.1, hz: L / 2 });
      col.push({ x: W / 2 + 0.05, y: 0.5, z: L / 2, hx: 0.06, hy: 0.5, hz: L / 2 });
      const dg = b.build();
      if (on(1)) { addScan(dg, 'lifebuoy', 0.8, W / 2 + 0.14, 0.62, 4.6, Math.PI / 2); addScan(dg, 'barrel_01', 0.9, -0.62, 0.03, L - 0.9, 0.6); addScan(dg, 'wooden_bucket_01', 0.4, -0.5, 0.03, L - 1.8, 0.2); }
      return { group: dg, colliders: col, footprint: 2 };
    }
    case 'treehouse': {
      const Hd = 4.6;
      b.cyl('log', 1.0, 0.75, 9, 0, 4.5, 0, 0, 0, 0, 14);
      if (!on(1)) for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.cyl('log', 0.45, 0.2, 2.2, Math.cos(a) * 1.1, 0.3, Math.sin(a) * 1.1, Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1); }
      // octagonal deck
      const deckR = 3.2;
      b.add('plank', new THREE.CylinderGeometry(deckR, deckR, 0.18, 8), 0, Hd, 0);
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2 + Math.PI / 8, a2 = a + Math.PI / 4;
        const x1 = Math.cos(a) * deckR * 0.97, z1 = Math.sin(a) * deckR * 0.97, x2 = Math.cos(a2) * deckR * 0.97, z2 = Math.sin(a2) * deckR * 0.97;
        b.cyl('log', 0.07, 0.07, 1.0, x1, Hd + 0.55, z1);
        if (i !== 2) b.cyl('log', 0.05, 0.05, Math.hypot(x2 - x1, z2 - z1), (x1 + x2) / 2, Hd + 1.0, (z1 + z2) / 2, 0, -Math.atan2(z2 - z1, x2 - x1), Math.PI / 2);
        b.cyl('log', 0.12, 0.1, Hd, Math.cos(a) * 2.4, Hd / 2, Math.sin(a) * 2.4);
      }
      // hut on deck
      b.box('plank', 2.4, 2.0, 2.0, -0.6, Hd + 1.1, -1.0);
      b.box('glass', 0.6, 0.6, 0.05, -0.6, Hd + 1.3, 0.01);
      const rise = 1.0;
      for (const s of [-1, 1]) b.box('roof', 1.65, 0.1, 2.5, -0.6 + s * 0.65, Hd + 2.1 + rise / 2, -1.0, 0, 0, -s * Math.atan2(rise, 1.3));
      // ramp from the ground up to the gap in the railing
      const gapA = 2 / 8 * Math.PI * 2 + Math.PI / 8 + Math.PI / 8;
      const rx = Math.cos(gapA), rz = Math.sin(gapA);
      const run = 7.5, rampLen = Math.hypot(run, Hd), ang = Math.atan2(Hd, run);
      const mx = rx * (deckR + run / 2 - 0.2), mz = rz * (deckR + run / 2 - 0.2);
      const yaw = -Math.atan2(rz, rx) + Math.PI / 2;
      b.add('plank', new THREE.BoxGeometry(1.3, 0.12, rampLen), mx, Hd / 2, mz, yaw, ang, 0);
      for (let k = 0; k < 9; k++) { const t = k / 8; b.box('dark', 1.35, 0.05, 0.06, rx * (deckR - 0.2 + run * (1 - t)), Hd * t + 0.08, rz * (deckR - 0.2 + run * (1 - t)), yaw); }
      // canopy above
      const tm = A.models.tree_a[0]; const can = fitted(tm, 10.5); can.translate(0, -0.2, 0);
      const g = b.build();
      const canMesh = new THREE.Mesh(can, tm.mats);
      canMesh.castShadow = true; g.add(canMesh);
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
