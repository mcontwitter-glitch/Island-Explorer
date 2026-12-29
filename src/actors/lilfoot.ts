// Stylised 3D Lil Foot built from the NFT traits (fur type, head wear, eyes).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Noise } from '../core/noise';

const N = new Noise(4404);
/** detail multiplier for fur blobs, set per quality tier */
let DET_MUL = 1;
const SHELL_GLSL = `float fh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float fn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
/** shell-textured fur: stacked offset copies of the body surface with alpha-tested strands */
function shellMaterial(color: string, spots: string | undefined, len: number) {
  const c = new THREE.Color(color);
  const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, envMapIntensity: 0.5 });
  const spotCol = spots ? new THREE.Color(spots) : null;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSpot = { value: spotCol || new THREE.Color(0, 0, 0) };
    sh.uniforms.uHasSpot = { value: spotCol ? 1 : 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShell; attribute float fur; varying float vShell; varying vec3 vOP; varying float vFur;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vShell = aShell; vOP = position; vFur = fur;
transformed += normalize(objectNormal) * aShell * ${len.toFixed(4)} * (1.0 + fur * 0.8);
transformed.y -= aShell * aShell * ${(len * 0.45).toFixed(4)};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShell; varying vec3 vOP; varying float vFur; uniform vec3 uSpot; uniform float uHasSpot;\n' + SHELL_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 q = vOP * vec3(150.0, 95.0, 150.0);
  float strand = fh(floor(q));
  float clump = fn(vOP * 22.0);
  float keep = strand * 0.75 + clump * 0.35;
  if (keep < vShell * 0.9 + 0.12) discard;
  diffuseColor.rgb *= 0.55 + 0.6 * vShell + 0.15 * clump;
  if (uHasSpot > 0.5) { float sp = smoothstep(0.62, 0.7, fn(vOP * 9.0 + 3.0)); diffuseColor.rgb = mix(diffuseColor.rgb, uSpot, sp * 0.85); }
}`);
  };
  m.customProgramCacheKey = () => 'furshell' + (spotCol ? 's' : '');
  return m;
}
export const FUR: Record<string, { base: string; spots?: string; sheen?: string }> = {
  'Snow Leopard': { base: '#f1efec', spots: '#4a4a52' }, Cold: { base: '#4a7fe0' }, Expelled: { base: '#f2a8d8' }, Suspended: { base: '#2f7a3a' },
  Lava: { base: '#d42a2a' }, Frozen: { base: '#3db8ea' }, Pink: { base: '#f28ccb' }, Yowie: { base: '#c8282e' }, Chosen: { base: '#e6be3e' },
  Black: { base: '#232329' }, 'Badged Up': { base: '#3fa452' }, Bambino: { base: '#8a5a3a' }, Yeti: { base: '#f3eff2' }, 'Skunk Ape': { base: '#3a9a3a' },
};

function furBlob(r: number, detail: number, sx: number, sy: number, sz: number, tuft: number, seed: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(r, Math.round(detail * DET_MUL));
  g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g);
  const P = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  const F = new Float32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const u = v.clone().normalize();
    const big = N.fbm3(u.x * 2 + seed, u.y * 2, u.z * 2, 3) * 0.05;
    const spike = Math.pow(Math.max(0, N.n3(u.x * 9 + seed, u.y * 9, u.z * 9)), 1.5) * tuft;
    F[i] = spike / (tuft || 1);
    v.multiplyScalar(1 + big + spike);
    P.setXYZ(i, v.x * sx, v.y * sy, v.z * sz);
  }
  g.computeVertexNormals();
  g.setAttribute('fur', new THREE.BufferAttribute(F, 1));
  return g;
}
function smooth(g: THREE.BufferGeometry, sx = 1, sy = 1, sz = 1) { g.scale(sx, sy, sz); return g; }

function furMaterial(color: string, spots?: string) {
  const c = new THREE.Color(color);
  const m = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.92, sheen: 1, sheenRoughness: 0.55, sheenColor: c.clone().lerp(new THREE.Color('#ffffff'), 0.45), envMapIntensity: 0.6 });
  const spotCol = spots ? new THREE.Color(spots) : null;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSpot = { value: spotCol || new THREE.Color(0, 0, 0) };
    sh.uniforms.uHasSpot = { value: spotCol ? 1 : 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float fur; varying float vFur; varying vec3 vOP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = fur; vOP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vFur; varying vec3 vOP; uniform vec3 uSpot; uniform float uHasSpot;
float fh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float fn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z); }
`).replace('#include <color_fragment>', `#include <color_fragment>
float strand = fn(vOP * vec3(90.0, 30.0, 90.0)) * 0.6 + fn(vOP * 40.0) * 0.4;
diffuseColor.rgb *= 0.72 + 0.4 * strand + vFur * 0.25;
if (uHasSpot > 0.5) { float sp = smoothstep(0.62, 0.7, fn(vOP * 9.0 + 3.0)); diffuseColor.rgb = mix(diffuseColor.rgb, uSpot, sp * 0.85); }
`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float hh = fn(vOP * vec3(120.0, 45.0, 120.0)); vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(hh), dhy = dFdy(hh); vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2) * 0.012 + normal * 1e-7); }
`);
  };
  m.customProgramCacheKey = () => 'fur' + (spotCol ? 's' : '');
  return m;
}

const skinMat = new THREE.MeshStandardMaterial({ color: '#b9ada2', roughness: 0.75 });
const handMat = new THREE.MeshStandardMaterial({ color: '#8e8782', roughness: 0.8 });
const eyeMat = new THREE.MeshPhysicalMaterial({ color: '#0a0a0c', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05 });
const whiteMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const mouthMat = new THREE.MeshStandardMaterial({ color: '#3a2226', roughness: 0.6 });

function headwear(trait: string): THREE.Object3D | null {
  const g = new THREE.Group();
  const M = (c: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; g.add(me); return me; };
  const beanie = (c: string) => {
    const cap = new THREE.SphereGeometry(0.37, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const P = cap.attributes.position as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) { const a = Math.atan2(P.getZ(i), P.getX(i)); const k = 1 + Math.cos(a * 24) * 0.015; P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k); } cap.computeVertexNormals();
    add(cap, M(c), 0, 0.08, 0); add(new THREE.TorusGeometry(0.36, 0.06, 8, 28).rotateX(Math.PI / 2), M(c), 0, 0.1, 0);
  };
  const cap = (c: string, c2: string) => { add(new THREE.SphereGeometry(0.37, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(c), 0, 0.1, 0); const b = add(new THREE.CylinderGeometry(0.3, 0.3, 0.025, 24, 1, false, -Math.PI / 2, Math.PI), M(c2), 0, 0.12, 0.2); b.scale.set(1, 1, 1.1); };
  const cowboy = (c: string) => {
    const pts: THREE.Vector2[] = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.2 + t * 0.42, 0.02 + Math.pow(t, 3) * 0.12)); }
    add(new THREE.LatheGeometry(pts, 32), M(c, { side: THREE.DoubleSide }), 0, 0.08, 0);
    const cr = add(new THREE.CylinderGeometry(0.22, 0.3, 0.3, 24), M(c), 0, 0.25, 0); cr.scale.z = 0.85;
    add(new THREE.TorusGeometry(0.29, 0.025, 6, 24).rotateX(Math.PI / 2), M('#3a2a1a'), 0, 0.13, 0);
  };
  switch (trait) {
    case 'Green Beanie': beanie('#3c9a3c'); break;
    case 'Orange Beanie': beanie('#f07a1a'); break;
    case 'Pink Beanie': beanie('#f07ac0'); break;
    case 'Top Hat': add(new THREE.CylinderGeometry(0.25, 0.25, 0.42, 24), M('#151515', { roughness: 0.4 }), 0, 0.33, 0); add(new THREE.CylinderGeometry(0.42, 0.42, 0.025, 28), M('#151515'), 0, 0.12, 0); add(new THREE.CylinderGeometry(0.255, 0.255, 0.07, 24), M('#b01818'), 0, 0.17, 0); break;
    case 'Cowboy': case 'Outlaw': cowboy('#1a1a1a'); break;
    case 'Cowgirl': cowboy('#c89a5a'); break;
    case 'Tradesman': add(new THREE.SphereGeometry(0.38, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M('#ffd21a', { roughness: 0.35 }), 0, 0.08, 0); add(new THREE.CylinderGeometry(0.47, 0.47, 0.03, 28), M('#ffd21a', { roughness: 0.35 }), 0, 0.09, 0.03); break;
    case 'HALO': { const h = add(new THREE.TorusGeometry(0.26, 0.03, 8, 32).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffe680', emissive: '#ffd84a', emissiveIntensity: 2.5 }), 0, 0.42, 0); h.castShadow = false; break; }
    case 'Royalty': case 'Princess': {
      const c = trait === 'Royalty' ? '#ffcc33' : '#dfe6f0';
      add(new THREE.CylinderGeometry(0.27, 0.25, 0.12, 24, 1, true), M(c, { metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }), 0, 0.2, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const s = add(new THREE.ConeGeometry(0.045, 0.14, 6), M(c, { metalness: 0.9, roughness: 0.25 }), Math.cos(a) * 0.26, 0.32, Math.sin(a) * 0.26); s.castShadow = false; }
      add(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: '#3aa0ff', emissive: '#1a60ff', emissiveIntensity: 1 }), 0, 0.22, 0.27);
      break;
    }
    case 'White Mage': case 'Healer': { const c = trait === 'White Mage' ? '#f4f4f4' : '#3aa060'; const cone = add(new THREE.ConeGeometry(0.33, 0.7, 24), M(c), 0, 0.42, 0); cone.rotation.z = 0.15; add(new THREE.CylinderGeometry(0.5, 0.5, 0.03, 28), M(c), 0, 0.1, 0); break; }
    case 'Pink Bow': case 'Blue Bow': case 'Orange Bow': {
      const c = trait.startsWith('Pink') ? '#ff7ac8' : trait.startsWith('Blue') ? '#4a9aff' : '#ff9a2a';
      const bow = new THREE.Group(); bow.position.set(0.16, 0.3, 0.05); bow.rotation.z = -0.4; g.add(bow);
      for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 12), M(c)); l.rotation.z = s * Math.PI / 2; l.position.x = s * 0.1; bow.add(l); }
      bow.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M(c)));
      break;
    }
    case 'ABS Bucket': case 'White Bucket': { const c = trait === 'White Bucket' ? '#f0f0f0' : '#5a6a8a'; add(new THREE.CylinderGeometry(0.26, 0.34, 0.26, 24), M(c), 0, 0.2, 0); add(new THREE.CylinderGeometry(0.48, 0.48, 0.02, 28), M(c), 0, 0.08, 0); break; }
    case 'None': return null;
    default: { const cols: Record<string, [string, string]> = { 'Abstract Snapback': ['#ffffff', '#2fbf4a'], EBK: ['#111111', '#d01a1a'], GD: ['#1a1a1a', '#ffd21a'], 'Elite Chad': ['#2a3a8a', '#ffffff'], BigCap: ['#e04a1a', '#e04a1a'], Vagos: ['#ffd21a', '#1a1a1a'], 'Larry Fish': ['#3aa0d0', '#ff9a2a'] }; const c = cols[trait] || ['#ffffff', '#2fbf4a']; cap(c[0], c[1]); }
  }
  return g;
}

function eyesFor(trait: string): { glow?: string; shades?: string } {
  if (['Demon Time', 'Bloodshot'].includes(trait)) return { glow: '#ff2a2a' };
  if (trait === 'Icy') return { glow: '#5ae8ff' };
  if (trait === 'Voltage') return { glow: '#ffe83a' };
  if (trait === 'Night Vision') return { shades: '#2a8a3a' };
  if (['XP Maxi', 'Pink Maxi', 'High AF RN', 'Snowboard', '_Merica', 'Fancy', 'XP Boost'].includes(trait)) return { shades: trait === 'Pink Maxi' ? '#ff6ac8' : trait === '_Merica' ? '#3a5aff' : '#ffb21a' };
  return {};
}

export type Anim = 'idle' | 'walk' | 'run' | 'swim' | 'tread' | 'jump' | 'harvest' | 'sit' | 'wave';

export class LilFoot {
  root = new THREE.Group();
  body = new THREE.Group();
  head = new THREE.Group();
  armL = new THREE.Group(); armR = new THREE.Group();
  legL = new THREE.Group(); legR = new THREE.Group();
  private t = Math.random() * 10;
  private blink = 0;
  private eyes: THREE.Object3D[] = [];
  anim: Anim = 'idle';
  shellMeshes: THREE.Object3D[] = [];
  /** fur shells only when the camera is close enough to see them */
  setDetail(camDist: number) { const v = camDist < 30; for (const s of this.shellMeshes) s.visible = v; }
  constructor(public traits: Record<string, string>, quality = 1) {
    const fur = FUR[traits['Fur type']] || FUR.Bambino;
    const furM = furMaterial(fur.base, fur.spots);
    DET_MUL = [1, 3.2, 4.4][quality] ?? 1;
    const det = quality > 0 ? 4 : 3;
    const shells = [0, 12, 18][quality] ?? 0;
    const shellM = shells ? shellMaterial(fur.base, fur.spots, 0.028) : null;
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; parent.add(me);
      if (m === furM && shellM && g.attributes.fur) {
        const sg = g.clone();
        const S = new Float32Array(shells); for (let i = 0; i < shells; i++) S[i] = (i + 1) / shells;
        sg.setAttribute('aShell', new THREE.InstancedBufferAttribute(S, 1));
        const im = new THREE.InstancedMesh(sg, shellM, shells);
        for (let i = 0; i < shells; i++) im.setMatrixAt(i, new THREE.Matrix4());
        im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false;
        me.add(im); this.shellMeshes.push(im);
      }
      return me;
    };
    this.root.add(this.body);
    this.body.position.y = 0.45;
    // torso: pear shape with pot belly
    mk(furBlob(0.42, det, 1.0, 1.08, 0.88, 0.06, 1), furM, this.body, 0, 0.3, 0);
    mk(furBlob(0.3, det - 1, 1.0, 0.95, 0.75, 0.04, 2), furM, this.body, 0, 0.24, 0.13);
    // head
    this.head.position.set(0, 0.86, 0.02);
    this.body.add(this.head);
    mk(furBlob(0.37, det, 1.0, 0.95, 0.94, 0.09, 3), furM, this.head, 0, 0.0, 0);
    // tuft on top
    mk(furBlob(0.12, 2, 1, 1.3, 1, 0.25, 9), furM, this.head, 0.02, 0.33, 0.04);
    // face mask + muzzle
    const face = mk(smooth(new THREE.SphereGeometry(0.27, 28, 20), 1.0, 0.9, 0.62), skinMat, this.head, 0, -0.05, 0.2);
    face.castShadow = false;
    mk(smooth(new THREE.SphereGeometry(0.17, 24, 16), 1.2, 0.75, 0.75), skinMat, this.head, 0, -0.15, 0.33);
    // nostrils + mouth
    for (const s of [-1, 1]) mk(new THREE.SphereGeometry(0.022, 8, 6), mouthMat, this.head, s * 0.04, -0.1, 0.45);
    const mouth = mk(new THREE.TorusGeometry(0.075, 0.012, 6, 16, Math.PI * 0.8), mouthMat, this.head, 0, -0.17, 0.44);
    mouth.rotation.z = Math.PI + Math.PI * 0.1; mouth.rotation.x = -0.25;
    // brow ridge of fur
    mk(furBlob(0.3, 2, 1.05, 0.28, 0.5, 0.08, 5), furM, this.head, 0, 0.1, 0.2);
    // eyes
    const ey = eyesFor(traits.Eyes || '');
    for (const s of [-1, 1]) {
      const eg = new THREE.Group(); eg.position.set(s * 0.1, 0.02, 0.32); this.head.add(eg);
      const eye = mk(new THREE.SphereGeometry(0.068, 18, 12), ey.glow ? new THREE.MeshStandardMaterial({ color: ey.glow, emissive: ey.glow, emissiveIntensity: 2.2 }) : eyeMat, eg);
      eye.scale.set(1, 1.1, 0.6);
      if (!ey.glow) { const hl = mk(new THREE.SphereGeometry(0.018, 8, 6), whiteMat, eg, 0.02, 0.03, 0.045); hl.castShadow = false; }
      this.eyes.push(eg);
    }
    if (ey.shades) {
      const sm = new THREE.MeshPhysicalMaterial({ color: ey.shades, metalness: 0.9, roughness: 0.1, clearcoat: 1, emissive: ey.shades, emissiveIntensity: 0.25 });
      const bar = mk(new THREE.BoxGeometry(0.42, 0.12, 0.05), sm, this.head, 0, 0.03, 0.36); bar.scale.z = 0.9;
      mk(new THREE.BoxGeometry(0.46, 0.025, 0.04), new THREE.MeshStandardMaterial({ color: '#222' }), this.head, 0, 0.09, 0.37);
    }
    // ears
    for (const s of [-1, 1]) {
      const ear = mk(smooth(new THREE.SphereGeometry(0.09, 14, 10), 0.5, 1, 1), skinMat, this.head, s * 0.37, -0.02, 0.02);
      ear.rotation.y = s * 0.3;
    }
    const hw = headwear(traits.Head || 'None');
    if (hw) { hw.position.set(0, 0.17, 0); this.head.add(hw); }
    // arms: long, hanging, with grey hands
    for (const [arm, s] of [[this.armL, -1], [this.armR, 1]] as [THREE.Group, number][]) {
      arm.position.set(s * 0.4, 0.55, 0);
      this.body.add(arm);
      const up = mk(furBlob(0.13, 3, 1, 2.6, 1, 0.08, 10 + s), furM, arm, s * 0.03, -0.26, 0);
      up.rotation.z = s * 0.12;
      const hand = mk(smooth(new THREE.SphereGeometry(0.1, 14, 10), 1, 1.1, 0.85), handMat, arm, s * 0.07, -0.6, 0.03);
      for (let f = 0; f < 3; f++) mk(new THREE.CapsuleGeometry(0.03, 0.05, 2, 6), handMat, hand, (f - 1) * 0.04, -0.08, 0.04);
    }
    // legs + big feet
    for (const [leg, s] of [[this.legL, -1], [this.legR, 1]] as [THREE.Group, number][]) {
      leg.position.set(s * 0.18, 0.08, 0);
      this.body.add(leg);
      mk(furBlob(0.15, 3, 1, 1.6, 1, 0.07, 20 + s), furM, leg, 0, -0.2, 0);
      const foot = mk(smooth(new THREE.SphereGeometry(0.15, 18, 12), 1, 0.5, 1.55), handMat, leg, s * 0.02, -0.43, 0.08);
      for (let t = 0; t < 3; t++) mk(new THREE.SphereGeometry(0.045, 8, 6), handMat, foot, (t - 1) * 0.07, 0.0, 0.2);
    }
  }

  setAnim(a: Anim) { this.anim = a; }

  update(dt: number, speed = 0) {
    this.t += dt;
    const t = this.t;
    const b = this.body, h = this.head;
    // reset
    b.position.y = 0.45; b.rotation.set(0, 0, 0); h.rotation.set(0, 0, 0);
    this.armL.rotation.set(0, 0, 0); this.armR.rotation.set(0, 0, 0); this.legL.rotation.set(0, 0, 0); this.legR.rotation.set(0, 0, 0);
    const ph = t * (this.anim === 'run' ? 11 : 7.5);
    switch (this.anim) {
      case 'idle': {
        b.position.y += Math.sin(t * 2) * 0.012; b.scale.set(1, 1 + Math.sin(t * 2) * 0.01, 1);
        h.rotation.y = Math.sin(t * 0.5) * 0.35; h.rotation.x = Math.sin(t * 0.7) * 0.05;
        this.armL.rotation.z = -0.08 - Math.sin(t * 2) * 0.03; this.armR.rotation.z = 0.08 + Math.sin(t * 2) * 0.03;
        break;
      }
      case 'walk': case 'run': {
        const k = this.anim === 'run' ? 1.4 : 1;
        this.legL.rotation.x = Math.sin(ph) * 0.65 * k; this.legR.rotation.x = -Math.sin(ph) * 0.65 * k;
        this.armL.rotation.x = -Math.sin(ph) * 0.7 * k; this.armR.rotation.x = Math.sin(ph) * 0.7 * k;
        this.armL.rotation.z = -0.15; this.armR.rotation.z = 0.15;
        b.position.y += Math.abs(Math.sin(ph)) * 0.06 * k;
        b.rotation.z = Math.sin(ph) * 0.06; b.rotation.x = 0.08 * k;
        h.rotation.x = -0.06 * k;
        break;
      }
      case 'swim': case 'tread': {
        const fast = this.anim === 'swim';
        b.rotation.x = fast ? 1.15 : 0.25; b.position.y = fast ? 0.3 : 0.25;
        h.rotation.x = fast ? -0.9 : -0.1;
        const s = t * (fast ? 5 : 3);
        this.armL.rotation.x = Math.sin(s) * 1.2 - (fast ? 1.4 : 0.2); this.armR.rotation.x = Math.sin(s + Math.PI) * 1.2 - (fast ? 1.4 : 0.2);
        this.armL.rotation.z = -0.6; this.armR.rotation.z = 0.6;
        this.legL.rotation.x = Math.sin(s * 1.6) * 0.5; this.legR.rotation.x = -Math.sin(s * 1.6) * 0.5;
        break;
      }
      case 'jump': {
        this.legL.rotation.x = 0.6; this.legR.rotation.x = -0.3; this.armL.rotation.z = -1.2; this.armR.rotation.z = 1.2; h.rotation.x = -0.1;
        break;
      }
      case 'harvest': {
        const c = (t * 6) % (Math.PI * 2);
        this.armR.rotation.x = -2.2 + Math.max(0, Math.sin(c)) * 2.4; this.armL.rotation.x = -1.6 + Math.max(0, Math.sin(c)) * 1.8;
        b.rotation.x = 0.1 + Math.max(0, Math.sin(c)) * 0.2; h.rotation.x = 0.2;
        break;
      }
      case 'sit': {
        b.position.y = 0.22; this.legL.rotation.x = -1.4; this.legR.rotation.x = -1.4;
        this.armL.rotation.x = -0.9; this.armR.rotation.x = -0.9; this.armL.rotation.z = 0.2; this.armR.rotation.z = -0.2;
        h.rotation.y = Math.sin(t * 0.4) * 0.3;
        break;
      }
      case 'wave': {
        this.armR.rotation.z = 2.6 + Math.sin(t * 9) * 0.35; this.armR.rotation.x = -0.2;
        h.rotation.z = Math.sin(t * 4.5) * 0.08; b.position.y += Math.abs(Math.sin(t * 4.5)) * 0.03;
        break;
      }
    }
    // blinking
    this.blink -= dt;
    if (this.blink < -3 - Math.random() * 3) this.blink = 0.12;
    const s = this.blink > 0 ? 0.1 : 1;
    for (const e of this.eyes) e.scale.y = s;
  }
}

export function nameTag(text: string, sub = ''): THREE.Sprite {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = 'rgba(10,20,30,0.55)'; x.beginPath(); (x as any).roundRect(8, 8, 496, 112, 40); x.fill();
  x.fillStyle = '#fff'; x.font = 'bold 46px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(text, 256, sub ? 62 : 80);
  if (sub) { x.fillStyle = '#9fe8ff'; x.font = '32px system-ui, sans-serif'; x.fillText(sub, 256, 104); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(1.8, 0.45, 1);
  return s;
}
