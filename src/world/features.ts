// Bold per-biome landmarks that must read from the normal distant view (MultiSea island art):
//  - Lava: river/crater layout (painted by the terrain shader itself, so terrain LODs / gullies can't hide it)
//  - Mountain / Frozen: snow line for the terrain shader
//  - Diamond: big faceted violet crystal clusters with a dominant central cluster (art #83)
//  - Mountain / Frozen: a few red crystal clusters (art #33)
//  - Lava / Desert: large branching dead trees
// Purely visual (no colliders, no damage); kept off the walking corridors, spawn and NPC homes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { IslandDef, islandHeight, trailW } from './islandgen';
import { mulberry32 } from '../core/noise';

export { featureParams, lavaMask } from './featureparams';
import { featureParams, lavaMask } from './featureparams';

// ---- geometry -----------------------------------------------------------------------------------------------
function shard(r: number, h: number, tip: number): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(r, r * 0.8, h, 6, 1, true); body.translate(0, h / 2, 0);
  const cap = new THREE.ConeGeometry(r, tip, 6, 1, true); cap.translate(0, h + tip / 2, 0);
  const g = mergeGeometries([body.toNonIndexed(), cap.toNonIndexed()])!;
  // vertex colour gradient: deep base -> bright tip
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3), H = h + tip;
  for (let i = 0; i < pos.count; i++) { const t = pos.getY(i) / H; col[i * 3] = 0.55 + 0.45 * t; col[i * 3 + 1] = 0.2 + 0.5 * t * t; col[i * 3 + 2] = 0.7 + 0.3 * t; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
let clusterG: THREE.BufferGeometry | null = null;
function crystalCluster(): THREE.BufferGeometry {
  if (clusterG) return clusterG;
  const rnd = mulberry32(83), parts: THREE.BufferGeometry[] = [];
  const add = (r: number, h: number, tilt: number, a: number, off: number) => {
    const g = shard(r, h, r * 2.2); g.rotateZ(tilt); g.rotateY(a); g.translate(Math.cos(a) * off, -0.3, -Math.sin(a) * off); parts.push(g);
  };
  add(0.55, 3.2, 0, 0, 0);
  for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + rnd() * 0.5; add(0.28 + rnd() * 0.22, 1.0 + rnd() * 1.8, 0.35 + rnd() * 0.4, a, 0.35 + rnd() * 0.3); }
  clusterG = mergeGeometries(parts)!; clusterG.computeVertexNormals();
  return clusterG;
}
let deadG: THREE.BufferGeometry | null = null;
function deadTree(): THREE.BufferGeometry {
  if (deadG) return deadG;
  const rnd = mulberry32(404), parts: THREE.BufferGeometry[] = [];
  const limb = (p: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const g = new THREE.CylinderGeometry(r * 0.62, r, len, 5, 1, true); g.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    g.applyQuaternion(q); g.translate(p.x, p.y, p.z); parts.push(g.toNonIndexed());
    if (depth >= 3) return;
    const end = p.clone().addScaledVector(dir.clone().normalize(), len);
    const kids = depth === 0 ? 4 : 2 + (rnd() > 0.5 ? 1 : 0);
    for (let k = 0; k < kids; k++) {
      const t = depth === 0 ? 0.45 + 0.5 * (k / kids) : 0.6 + rnd() * 0.4;
      const at = p.clone().addScaledVector(dir.clone().normalize(), len * t);
      const a = k / kids * Math.PI * 2 + rnd() * 1.2 + depth;
      const up = depth === 0 ? 0.55 + rnd() * 0.5 : 0.35 + rnd() * 0.7;
      const nd = new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize().lerp(dir.clone().normalize(), 0.25).normalize();
      limb(depth === 0 ? at : end.clone().lerp(at, 0.3), nd, len * (0.55 + rnd() * 0.15), r * 0.55, depth + 1);
    }
  };
  limb(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0.05, 1, 0.02), 4.6, 0.32, 0);
  deadG = mergeGeometries(parts)!; deadG.computeVertexNormals();
  return deadG;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: number[][], name: string): THREE.InstancedMesh | null {
  if (!items.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, items.length); m.name = name;
  const o = new THREE.Object3D();
  items.forEach(([x, y, z, rot, s, sy = 1, tilt = 0], i) => { o.position.set(x, y, z); o.rotation.set(tilt, rot, tilt * 0.6); o.scale.set(s, s * sy, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.castShadow = false; m.receiveShadow = false;
  return m;
}
let mats: Record<string, THREE.Material> | null = null;
function M() {
  return mats ||= {
    violet: new THREE.MeshStandardMaterial({ color: '#7a1cff', emissive: '#6410e8', emissiveIntensity: 1.3, roughness: 0.3, metalness: 0.0, envMapIntensity: 0.5, flatShading: true, vertexColors: true }),
    ice: new THREE.MeshStandardMaterial({ color: '#36a8ec', emissive: '#12618e', emissiveIntensity: 0.65, roughness: 0.16, metalness: 0.05, envMapIntensity: 1.2, flatShading: true }),
    red: new THREE.MeshStandardMaterial({ color: '#ff3a4a', emissive: '#c0101e', emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1, flatShading: true, vertexColors: true }),
    charred: new THREE.MeshStandardMaterial({ color: '#2b2420', roughness: 0.95, flatShading: true }),
    bleached: new THREE.MeshStandardMaterial({ color: '#5e4c3c', roughness: 0.9, flatShading: true }),
  };
}

export function makeIslandFeatures(d: IslandDef, avoid: { x: number; z: number }[], mobile: boolean): THREE.Group | null {
  const kind = d.biome === 'Diamond' ? 'crys' : d.biome === 'Lava' || d.biome === 'Desert' ? 'dead' : d.biome === 'Mountain' || d.biome === 'Frozen' ? 'red' : null;
  if (!kind) return null;
  const p = featureParams(d), rnd = mulberry32(d.seed * 7 + 91);
  const grp = new THREE.Group(); grp.name = 'features-' + d.idx;
  const H = (x: number, z: number) => islandHeight(d, x, z);
  const ok = (x: number, z: number, clear: number) => trailW(d, x - d.cx, z - d.cz) < 0.35 && avoid.every(q => Math.hypot(q.x - x, q.z - z) > clear) && lavaMask(d, x, z) < 0.05;
  const slopeOk = (x: number, z: number, h: number, lim: number) => Math.hypot(H(x + 1.5, z) - h, H(x, z + 1.5) - h) / 1.5 < lim;
  const scatterPts = (n: number, hMin: number, clear: number, lim: number, minGap: number) => {
    const out: number[][] = [];
    for (let t = 0; t < n * 40 && out.length < n; t++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * d.bound;
      const x = d.cx + Math.cos(a) * r, z = d.cz + Math.sin(a) * r, h = H(x, z);
      if (h < hMin || !ok(x, z, clear) || !slopeOk(x, z, h, lim)) continue;
      if (out.some(o => Math.hypot(o[0] - x, o[2] - z) < minGap)) continue;
      out.push([x, h, z]);
    }
    return out;
  };
  const size = Math.min(1.6, Math.max(0.7, d.R / 110));
  if (kind === 'crys') {
    const items: number[][] = [];
    // dominant central cluster on the summit (pushed off a corridor core if needed) + a ring of big ones around it
    let cx = p.px, cz = p.pz;
    for (let k = 0; k < 30 && trailW(d, cx - d.cx, cz - d.cz) > 0.5; k++) { cx += (rnd() - 0.5) * 8; cz += (rnd() - 0.5) * 8; }
    items.push([cx, H(cx, cz) - 0.5, cz, rnd() * 6.28, 6.5 * size, 1.25, 0]);
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28 + rnd(); const x = cx + Math.cos(a) * 9 * size, z = cz + Math.sin(a) * 9 * size; if (trailW(d, x - d.cx, z - d.cz) < 0.6) items.push([x, H(x, z) - 0.4, z, rnd() * 6.28, (2.2 + rnd() * 1.2) * size, 1, (rnd() - 0.5) * 0.5]); }
    for (const [x, h, z] of scatterPts(mobile ? 14 : Math.round(18 + d.R / 8), 1.4, 10, 0.9, 9)) items.push([x, h - 0.3, z, rnd() * 6.28, (1.2 + rnd() * 1.6) * size, 0.9 + rnd() * 0.4, (rnd() - 0.5) * 0.4]);
    const m = instanced(crystalCluster(), M().violet, items, 'violet-crystals'); if (m) grp.add(m);
    // soft violet glow light on the big cluster (one per Diamond island, desktop only)
    if (!mobile) { const L = new THREE.PointLight('#b070ff', 60, 40 * size, 2); L.position.set(cx, H(cx, cz) + 10 * size, cz); grp.add(L); }
  } else if (kind === 'red') {
    const items = scatterPts(mobile ? 5 : 9, 2, 10, 0.7, 14).map(([x, h, z]) => [x, h - 0.3, z, rnd() * 6.28, 0.7 + rnd() * 0.6, 1, (rnd() - 0.5) * 0.4]);
    const m = instanced(crystalCluster(), M().red, items, 'red-crystals'); if (m) grp.add(m);
    if (d.biome === 'Frozen') {
      const iceItems = scatterPts(mobile ? 12 : 20, 0.8, 10, 1.8, 8).map(([x, h, z]) => [x, h - 0.6, z, rnd() * 6.28, (1.8 + rnd() * 1.2) * size, 0.85 + rnd() * 0.35, (rnd() - 0.5) * 0.3]);
      const ice = instanced(crystalCluster(), M().ice, iceItems, 'blue-ice'); if (ice) grp.add(ice);
    }
  } else {
    const n = Math.round((d.biome === 'Lava' ? 22 : 16) + d.R / 9) * (mobile ? 0.6 : 1);
    const items = scatterPts(Math.round(n), 1.6, 9, 0.6, 7).map(([x, h, z]) => [x, h - 0.2, z, rnd() * 6.28, 1.7 + rnd() * 0.9, 1, (rnd() - 0.5) * 0.25]);
    const m = instanced(deadTree(), d.biome === 'Lava' ? M().charred : M().bleached, items, 'dead-trees'); if (m) { m.castShadow = !mobile; grp.add(m); }
  }
  return grp.children.length ? grp : null;
}
