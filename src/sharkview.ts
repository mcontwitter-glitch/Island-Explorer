// Dev-only turnaround viewer for the procedural sharks: /shark-view.html?sp=0 (or ?all) — used for preview renders.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { loadSharkGeometry, previewShark } from './actors/sharks';
import { setGfx } from './core/quality';

setGfx('ultra');
const q = new URLSearchParams(location.search);
const W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H); renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 0.9;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#1b2328');
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(3, 2.5, 2); scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbcd8ff, 0x303030, 0.6));
await loadSharkGeometry('/');
const all = q.has('all');
const sps = all ? [0, 1, 2, 3, 4] : [+(q.get('sp') || 0)];
const sharks = sps.map(sp => previewShark(sp, +(q.get('jaw') || 0.4)));
for (const s of sharks) scene.add(s.group);
const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
renderer.setScissorTest(true);
const views: [number, number, number, number, THREE.Vector3, THREE.Vector3][] = [];
if (all) sps.forEach((_, i) => views.push([i % 3 * W / 3, (1 - Math.floor(i / 3)) * H / 2, W / 3, H / 2, new THREE.Vector3(1.6, 0.5, 3.8), new THREE.Vector3(-0.2, 0, 0)]));
else { const w = W / 2, h = H / 2;
  views.push([0, h, w, h, new THREE.Vector3(2.4, 0.35, 1.7), new THREE.Vector3(0.3, -0.03, 0)]); // 3/4 front
  views.push([w, h, w, h, new THREE.Vector3(-0.25, 0.1, 5.2), new THREE.Vector3(-0.25, 0, 0)]); // side
  views.push([0, 0, w, h, new THREE.Vector3(-0.25, 5.4, 0.001), new THREE.Vector3(-0.25, 0, 0)]); // top
  views.push([w, 0, w, h, new THREE.Vector3(-0.25, -5.4, 0.001), new THREE.Vector3(-0.25, 0, 0)]); } // bottom
views.forEach(([x, y, w, h, p, l], i) => {
  sharks.forEach((s, k) => { s.group.visible = !all || k === i; });
  cam.aspect = w / h; cam.position.copy(p); cam.up.set(0, Math.abs(p.y) > 5 ? 0 : 1, Math.abs(p.y) > 5 ? -1 : 0); cam.lookAt(l); cam.updateProjectionMatrix();
  renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.render(scene, cam);
});
(window as any).__done = true;
