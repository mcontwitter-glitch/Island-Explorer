// Lil Foot = BIGFOOT#0077's King Lil Foot (rigged on the Otherside ODK_Base_Skeleton, baked PBR texture).
// The player is the King exactly as 0077 made him; island residents are fur-tinted variants of the same model.
// Animation is procedural on the ODK bones (idle, walk, run, swim, tread, jump, harvest, sit, wave).
import * as THREE from 'three';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { A } from '../world/assets';

export const FUR: Record<string, { base: string; spots?: string; sheen?: string }> = {
  'Snow Leopard': { base: '#f1efec', spots: '#4a4a52' }, Cold: { base: '#4a7fe0' }, Expelled: { base: '#f2a8d8' }, Suspended: { base: '#2f7a3a' },
  Lava: { base: '#d42a2a' }, Frozen: { base: '#3db8ea' }, Pink: { base: '#f28ccb' }, Yowie: { base: '#c8282e' }, Chosen: { base: '#e6be3e' },
  Black: { base: '#232329' }, 'Badged Up': { base: '#3fa452' }, Bambino: { base: '#8a5a3a' }, Yeti: { base: '#f3eff2' }, 'Skunk Ape': { base: '#3a9a3a' },
};

export type Anim = 'idle' | 'walk' | 'run' | 'swim' | 'tread' | 'jump' | 'harvest' | 'sit' | 'wave';

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
interface RigBone { b: THREE.Bone; rest: THREE.Quaternion; inv: THREE.Quaternion; restPos: THREE.Vector3 }

/** model height in metres (0077's avatar is 1.45 m; scaled to fit the game's character capsule) */
export const LILFOOT_SCALE = 1.08;

function furMaterial(src: THREE.MeshStandardMaterial, tint: THREE.Color | null, crownY: number) {
  const m = new THREE.MeshPhysicalMaterial({
    map: src.map, emissiveMap: src.emissiveMap, emissive: src.emissive.clone(), emissiveIntensity: 1.6,
    roughness: 0.78, metalness: 0, sheen: 0.55, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.9, 0.7, 0.4),
    envMapIntensity: 0.9,
  });
  m.name = 'KingLilFoot';
  if (tint) m.sheenColor.copy(tint).lerp(new THREE.Color(1, 1, 1), 0.3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTint = { value: tint || new THREE.Color(1, 1, 1) };
    sh.uniforms.uUseTint = { value: tint ? 1 : 0 };
    sh.uniforms.uCrownY = { value: crownY };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRestY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint; uniform float uUseTint; uniform float uCrownY; varying float vRestY;')
      .replace('#include <map_fragment>', `#include <map_fragment>
vec3 bc = diffuseColor.rgb;
float mx = max(bc.r, max(bc.g, bc.b)), mn = min(bc.r, min(bc.g, bc.b));
float sat = (mx - mn) / max(mx, 1e-4);
// golden fur: warm hue (r > g > b), saturated, below the crown
float warm = smoothstep(0.05, 0.25, bc.r - bc.b) * step(bc.g, bc.r) * smoothstep(0.25, 0.5, sat);
float isCrown = smoothstep(uCrownY - 0.03, uCrownY + 0.03, vRestY);
if (uUseTint > 0.5) {
  float furMask = warm * (1.0 - isCrown);
  float lum = dot(bc, vec3(0.2126, 0.7152, 0.0722));
  vec3 tinted = uTint * (lum / 0.42);
  diffuseColor.rgb = mix(bc, tinted, furMask);
}
`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
// metal crown / chain / watch: bright, saturated gold above the brow line, or near-white silver
float goldM = warm * isCrown * smoothstep(0.35, 0.6, mx);
roughnessFactor = mix(roughnessFactor, 0.28, goldM);
`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.9, goldM);
`);
  };
  m.customProgramCacheKey = () => 'kinglf' + (tint ? 't' : '');
  return m;
}

export class LilFoot {
  root = new THREE.Group();
  body = new THREE.Group();
  model: THREE.Object3D;
  private bones = new Map<string, RigBone>();
  private t = Math.random() * 10;
  anim: Anim = 'idle';
  private prevAnim: Anim = 'idle';
  private blend = 1;
  /** kept for API compatibility (no fur shells on the scanned model) */
  setDetail(_camDist: number) { /* LOD handled by the GPU; nothing to do */ }
  constructor(public traits: Record<string, string>, _quality = 1, isKing = false) {
    const g = A.lilfoot!;
    this.model = skClone(g.scene);
    this.model.scale.setScalar(LILFOOT_SCALE);
    // feet on the ground: rest-pose bounding box
    const box = new THREE.Box3().setFromObject(this.model);
    const crownY = (box.max.y / LILFOOT_SCALE) - 0.27;
    const fur = FUR[traits['Fur type']];
    const tint = isKing || !fur ? null : new THREE.Color(fur.base).convertSRGBToLinear().lerp(new THREE.Color(0.35, 0.3, 0.25), 0.25);
    this.model.traverse(o => {
      const me = o as THREE.SkinnedMesh;
      if (me.isMesh) {
        me.castShadow = true; me.receiveShadow = true; me.frustumCulled = false;
        me.material = furMaterial(me.material as THREE.MeshStandardMaterial, tint, crownY);
      }
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, { b: o as THREE.Bone, rest: o.quaternion.clone(), inv: new THREE.Quaternion(), restPos: o.position.clone() });
    });
    this.model.position.y = -box.min.y;
    this.body.add(this.model);
    this.root.add(this.body);
    // rest-pose world orientation of each bone relative to the character root
    this.root.updateMatrixWorld(true);
    const rq = new THREE.Quaternion(), tmp = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    this.root.matrixWorld.decompose(p, rq, s); rq.invert();
    for (const rb of this.bones.values()) { rb.b.matrixWorld.decompose(p, tmp, s); rb.inv.copy(rq).multiply(tmp).invert(); }
  }

  setAnim(a: Anim) { if (a !== this.anim) { this.prevAnim = this.anim; this.anim = a; this.blend = 0; } }

  /** rotate a bone about a character-space axis (applied on top of its rest pose, accumulated per frame) */
  private rot(name: string, axis: THREE.Vector3, angle: number) {
    const rb = this.bones.get(name); if (!rb || !angle) return;
    _v.copy(axis).applyQuaternion(rb.inv).normalize();
    rb.b.quaternion.multiply(_q.setFromAxisAngle(_v, angle));
  }
  private pose(a: Anim, t: number, w: number) {
    if (w <= 0.001) return;
    const r = (n: string, ax: THREE.Vector3, ang: number) => this.rot(n, ax, ang * w);
    switch (a) {
      case 'idle': {
        const br = Math.sin(t * 2.1);
        r('spine_03', X, br * 0.02); r('neck_01', Y, Math.sin(t * 0.45) * 0.3); r('head', X, Math.sin(t * 0.7) * 0.05);
        r('upperarm_l', Z, br * 0.03); r('upperarm_r', Z, -br * 0.03);
        r('lowerarm_l', X, -0.15); r('lowerarm_r', X, -0.15);
        this.body.position.y += br * 0.006 * w;
        break;
      }
      case 'walk': case 'run': {
        const run = a === 'run', k = run ? 1.25 : 0.85, ph = t * (run ? 10.5 : 7.2);
        const s = Math.sin(ph), c = Math.cos(ph);
        r('thigh_l', X, -s * 0.55 * k); r('thigh_r', X, s * 0.55 * k);
        r('calf_l', X, Math.max(0, c) * 0.9 * k); r('calf_r', X, Math.max(0, -c) * 0.9 * k);
        r('foot_l', X, -Math.max(0, -s) * 0.3 * k); r('foot_r', X, -Math.max(0, s) * 0.3 * k);
        r('upperarm_l', X, s * 0.5 * k); r('upperarm_r', X, -s * 0.5 * k);
        r('lowerarm_l', X, -0.35 - Math.max(0, s) * 0.4 * k); r('lowerarm_r', X, -0.35 - Math.max(0, -s) * 0.4 * k);
        r('pelvis', Y, s * 0.12 * k); r('spine_03', Y, -s * 0.14 * k); r('pelvis', Z, s * 0.05 * k);
        r('spine_01', X, (run ? 0.18 : 0.06));
        r('head', X, run ? -0.12 : -0.03);
        this.body.position.y += Math.abs(c) * (run ? 0.07 : 0.035) * w;
        break;
      }
      case 'swim': case 'tread': {
        const fast = a === 'swim', st = t * (fast ? 4.2 : 2.6);
        this.body.rotation.x += (fast ? 1.2 : 0.2) * w;
        this.body.position.y += (fast ? -0.15 : -0.35) * w;
        r('neck_01', X, (fast ? -0.6 : -0.1)); r('head', X, fast ? -0.45 : 0);
        // front crawl / doggy paddle
        r('upperarm_l', X, -1.6 - Math.sin(st) * 1.3); r('upperarm_r', X, -1.6 - Math.sin(st + Math.PI) * 1.3);
        r('upperarm_l', Z, -0.35); r('upperarm_r', Z, 0.35);
        r('lowerarm_l', X, -0.4 - Math.max(0, Math.cos(st)) * 0.6); r('lowerarm_r', X, -0.4 - Math.max(0, -Math.cos(st)) * 0.6);
        r('thigh_l', X, Math.sin(st * 1.7) * 0.4); r('thigh_r', X, -Math.sin(st * 1.7) * 0.4);
        r('calf_l', X, 0.3 + Math.sin(st * 1.7 + 0.8) * 0.25); r('calf_r', X, 0.3 - Math.sin(st * 1.7 + 0.8) * 0.25);
        break;
      }
      case 'jump': {
        r('thigh_l', X, -0.9); r('thigh_r', X, -0.4); r('calf_l', X, 1.2); r('calf_r', X, 0.7);
        r('upperarm_l', Z, 1.1); r('upperarm_r', Z, -1.1); r('upperarm_l', X, -0.4); r('upperarm_r', X, -0.4);
        r('spine_01', X, 0.1);
        break;
      }
      case 'harvest': {
        const c = (t * 5.5) % (Math.PI * 2), hit = Math.max(0, Math.sin(c));
        r('upperarm_r', X, -2.3 + hit * 2.1); r('upperarm_l', X, -1.9 + hit * 1.8);
        r('upperarm_r', Z, 0.35); r('upperarm_l', Z, -0.35);
        r('lowerarm_r', X, -0.6); r('lowerarm_l', X, -0.6);
        r('spine_01', X, 0.05 + hit * 0.28); r('head', X, 0.15);
        r('thigh_l', X, -0.2); r('thigh_r', X, 0.15); r('calf_l', X, 0.3);
        break;
      }
      case 'sit': {
        this.body.position.y -= 0.42 * w;
        r('thigh_l', X, -1.45); r('thigh_r', X, -1.45); r('calf_l', X, 1.35); r('calf_r', X, 1.35);
        r('upperarm_l', X, -0.6); r('upperarm_r', X, -0.6); r('lowerarm_l', X, -0.6); r('lowerarm_r', X, -0.6);
        r('neck_01', Y, Math.sin(t * 0.4) * 0.3);
        break;
      }
      case 'wave': {
        r('upperarm_r', Z, -2.4); r('upperarm_r', X, -0.3);
        r('lowerarm_r', Z, -0.3 - Math.sin(t * 9) * 0.45);
        r('neck_01', Z, Math.sin(t * 4.5) * 0.08); r('spine_03', Z, 0.05);
        this.body.position.y += Math.abs(Math.sin(t * 4.5)) * 0.02 * w;
        break;
      }
    }
  }

  update(dt: number, _speed = 0) {
    this.t += dt;
    this.blend = Math.min(1, this.blend + dt * 6);
    for (const rb of this.bones.values()) rb.b.quaternion.copy(rb.rest);
    this.body.position.set(0, 0, 0); this.body.rotation.set(0, 0, 0);
    const e = this.blend * this.blend * (3 - 2 * this.blend);
    if (e < 1) this.pose(this.prevAnim, this.t, 1 - e);
    this.pose(this.anim, this.t, e);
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
