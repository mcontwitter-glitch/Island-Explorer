// Dev-only ground lab: every close-up surface side by side, with a Lil Foot trail across the soft ones.
// Open /ground-lab.html on the dev server. ?view=sheet (default) | ?view=close&s=<id>
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GroundSystem, SURFACES } from './world/ground';
import { setGfx } from './core/quality';

const params = new URLSearchParams(location.search);
const q = (params.get('q') || 'high') as any; setGfx(q);
const tier = q === 'ultra' ? 2 : q === 'low' ? 0 : 1;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setSize(innerWidth, innerHeight, false); renderer.toneMapping = THREE.AgXToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb8cc);
const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35;
const sun = new THREE.DirectionalLight(0xfff0dd, 3.2); sun.position.set(-7, 3.2, 2); scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbcd4ff, 0x6b5a44, 0.5));
const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 200);

console.log('M before bake');
const ground = new GroundSystem(renderer, { tier });
console.log('M after bake');
ground.uniforms.uGRadius.value = 400; ground.uniforms.uGOwn.value = 1.0;
ground.prints.rect.z = 16; ground.prints.fadeTime = 1e9;

function labMat(sid: number, wet = 0) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 wp = vWPos; vec3 gN = vec3(0.0, 1.0, 0.0); float viewDist = length(vViewPosition);\n' +
        'float wr = 0.0, wg = 0.0, wf = 0.0, ws = 1.0, ww = 0.0, wx = 0.0, wm = 0.0, wt = 1.0; float wet = ' + wet.toFixed(2) + ';\n' +
        'vec3 c = vec3(0.5); vec3 nW = gN; float tRough = 0.9, rough = -1.0;\ndiffuseColor.rgb = c;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.9;\n// hook\n')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);');
  };
  m.customProgramCacheKey = () => 'lab' + sid + '-' + wet;
  // reuse the in-game patcher; it hooks the roughness line below
  const surf = [sid, sid, sid, sid, sid, sid, sid];
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { prev(sh, r); sh.fragmentShader = sh.fragmentShader.replace('// hook\n', 'roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.9), 0.0); // matte seabed\n'); };
  ground.patch(m, 'Mountain', surf);
  return m;
}

const view = params.get('view') || 'sheet';
const labels: { el: HTMLDivElement; p: THREE.Vector3 }[] = [];
const TS = 2.0, GAP = 0.12;
if (view === 'sheet') {
  const cols = 4;
  SURFACES.forEach((name, i) => {
    const x = (i % cols - (cols - 1) / 2) * (TS + GAP), z = (Math.floor(i / cols) - 1) * (TS + GAP);
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(TS, TS).rotateX(-Math.PI / 2), labMat(i)); tile.position.set(x, 0, z); scene.add(tile);
    const el = document.createElement('div'); el.className = 'lab'; el.textContent = name; document.body.appendChild(el);
    labels.push({ el, p: new THREE.Vector3(x, 0, z + TS / 2 - 0.12) });
    if ([0, 1, 3, 6, 7, 10].includes(i)) for (let k = 0; k < 4; k++) ground.stampAt(x - 0.15 + (k % 2 ? 0.05 : -0.05), z - 0.75 + k * 0.5, 0, k % 2 ? 1 : -1);
  });
  cam.position.set(0, 7.2, 5.6); cam.lookAt(0, 0, 0.35);
} else {
  const s = +(params.get('s') || 0);
  const tile = new THREE.Mesh(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), labMat(s)); scene.add(tile);
  for (let k = 0; k < 8; k++) ground.stampAt((k % 2 ? 0.05 : -0.05) + Math.sin(k * 0.4) * 0.2, -2.0 + k * 0.56, 0.15, k % 2 ? 1 : -1);
  cam.position.set(1.6, 1.3, 2.4); cam.lookAt(0, 0, -0.2);
  const el = document.createElement('div'); el.className = 'lab big'; el.textContent = SURFACES[s]; document.body.appendChild(el);
}
ground.prints.update(renderer, 0.016, 0, 0); ground.uniforms.uFp.value = ground.prints.texture;
ground.uniforms.uGPlayer.value.set(0, 0, 0);
console.log('M before frame');
function frame() {
  if (params.has('nodecay')) { ground.prints.update(renderer, 0, 0, 0); renderer.render(scene, cam); (window as any).__frames = ((window as any).__frames || 0) + 1; requestAnimationFrame(frame); return; }
  if (params.has('nofp')) { renderer.render(scene, cam); (window as any).__frames = ((window as any).__frames || 0) + 1; requestAnimationFrame(frame); return; }
  if (((window as any).__frames || 0) < 3) console.log('M frame', (window as any).__frames);
  ground.prints.update(renderer, 0.016, 0, 0); ground.uniforms.uFp.value = ground.prints.texture;
  if (params.has('reset')) { console.log('RT', !!renderer.getRenderTarget()); renderer.setRenderTarget(null); }
  renderer.render(scene, cam);
  for (const l of labels) { const v = l.p.clone().project(cam); l.el.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px'; l.el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px'; }
  (window as any).__frames = ((window as any).__frames || 0) + 1;
  requestAnimationFrame(frame);
}
frame();
