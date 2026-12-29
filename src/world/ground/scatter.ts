// Small pebbles and shells strewn on beaches right around the player (instanced, re-dealt as the player walks).
import * as THREE from 'three';

function hash(x: number, z: number, k: number) { const s = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); }

function pebbleGeo() { const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = 1 + 0.18 * Math.sin(x * 5.1 + z * 3.7) * Math.cos(y * 4.3);
    p.setXYZ(i, x * k, y * k * 0.55, z * k * 0.85); }
  g.computeVertexNormals(); return g; }
function shellGeo() { // ribbed scallop: a shallow fan
  const g = new THREE.CircleGeometry(1, 18, 0.35, Math.PI * 1.3); g.rotateX(-Math.PI / 2); const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); const r = Math.hypot(x, z), a = Math.atan2(z, x);
    p.setY(i, (1 - r * r) * 0.35 + Math.abs(Math.sin(a * 9)) * 0.06 * r); }
  g.computeVertexNormals(); return g; }

export class Scatter {
  group = new THREE.Group();
  mesh: THREE.InstancedMesh; shells: THREE.InstancedMesh;
  private at = new THREE.Vector3(NaN, 0, 0);
  constructor(public count: number) {
    const pm = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
    const sm = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0, side: THREE.DoubleSide });
    this.mesh = new THREE.InstancedMesh(pebbleGeo(), pm, count);
    this.shells = new THREE.InstancedMesh(shellGeo(), sm, Math.floor(count / 4));
    for (const m of [this.mesh, this.shells]) { m.castShadow = false; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; (m as any).raycast = () => {}; m.name = 'ground-scatter'; this.group.add(m); }
    this.group.name = 'ground-scatter';
  }
  update(p: THREE.Vector3, groundAt: (x: number, z: number) => number) {
    if (!Number.isNaN(this.at.x) && Math.hypot(p.x - this.at.x, p.z - this.at.z) < 2.5) return;
    this.at.copy(p);
    const R = 11, cell = 0.55, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), col = new THREE.Color(), e = new THREE.Euler();
    let n = 0, ns = 0;
    const i0 = Math.floor((p.x - R) / cell), i1 = Math.floor((p.x + R) / cell), j0 = Math.floor((p.z - R) / cell), j1 = Math.floor((p.z + R) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const r0 = hash(i, j, 1); if (r0 > 0.16) continue;
      const x = (i + hash(i, j, 2)) * cell, z = (j + hash(i, j, 3)) * cell;
      if (Math.hypot(x - p.x, z - p.z) > R) continue;
      const h = groundAt(x, z); if (h < -0.6 || h > 3.2) continue; // beaches and shallows only
      const sl = Math.abs(groundAt(x + 0.5, z) - h) + Math.abs(groundAt(x, z + 0.5) - h); if (sl > 0.35) continue;
      const shell = hash(i, j, 4) < 0.22 && h < 1.6;
      e.set((hash(i, j, 5) - 0.5) * 0.5, hash(i, j, 6) * 6.28, (hash(i, j, 7) - 0.5) * 0.5); q.setFromEuler(e);
      if (shell && ns < this.shells.count + 999 && ns < Math.floor(this.count / 4)) {
        const k = 0.025 + hash(i, j, 8) * 0.03; s.set(k, k, k); v.set(x, h + 0.004, z); m4.compose(v, q, s); this.shells.setMatrixAt(ns, m4);
        col.setHSL(0.07 + hash(i, j, 9) * 0.05, 0.35 + hash(i, j, 10) * 0.3, 0.62 + hash(i, j, 11) * 0.25); this.shells.setColorAt(ns, col); ns++;
      } else if (n < this.count) {
        const k = 0.018 + Math.pow(hash(i, j, 8), 2.5) * 0.07; s.set(k * (0.8 + hash(i, j, 12) * 0.5), k, k * (0.8 + hash(i, j, 13) * 0.5)); v.set(x, h + k * 0.15, z); m4.compose(v, q, s); this.mesh.setMatrixAt(n, m4);
        const g = 0.22 + hash(i, j, 14) * 0.4; col.setRGB(g * (1.0 + hash(i, j, 15) * 0.25), g * 0.97, g * 0.9); this.mesh.setColorAt(n, col); n++;
      }
    }
    this.mesh.count = n; this.shells.count = ns;
    for (const m of [this.mesh, this.shells]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); this.shells.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); (this.shells.material as THREE.Material).dispose(); }
}
