// Flowing lava for Lava islands (MultiSea "Lava Fall" art): a glowing crater pool and 4-6 channels that run
// downhill from the rim, draped on the terrain with a dark cooling crust, plus a few embers / smoke puffs.
// Purely visual (no colliders, no damage). Channels stop before walking corridors, NPC homes and spawn.
import * as THREE from 'three';
import { IslandDef, islandHeight, trailW } from './islandgen';
import { mulberry32 } from '../core/noise';
import { propUniforms } from './props';

const LAVA_FRAG = `#include <common>
#include <fog_pars_fragment>
uniform float uTime; uniform float uPool; varying vec2 vUv; varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return n(p)*0.55 + n(p*2.1+3.1)*0.3 + n(p*4.3-1.7)*0.15; }
void main(){
  // channel: uv.x across (0..1), uv.y = metres downstream; pool: world xz swirl
  vec2 q = uPool > 0.5 ? vW.xz * 0.22 + vec2(sin(uTime*0.13), cos(uTime*0.11)) * 1.5 : vec2(vUv.x * 2.2, vUv.y * 0.16 - uTime * 0.22);
  float f = fb(q * 1.6);
  float cool = uPool > 0.5 ? 0.15 : clamp(vUv.y / 140.0, 0.0, 0.55); // crust thickens downstream
  float across = uPool > 0.5 ? 1.0 : 1.0 - abs(vUv.x - 0.5) * 2.0;
  float crust = smoothstep(0.46 - cool * 0.4, 0.6 - cool * 0.4, f + (1.0 - across) * 0.45);
  float hot = 1.0 - crust;
  float pulse = 0.85 + 0.15 * sin(uTime * 2.0 + f * 9.0);
  vec3 glow = mix(vec3(0.8, 0.1, 0.01), vec3(1.0, 0.36, 0.04), smoothstep(0.45, 0.95, hot * across)) * (0.75 + 0.55 * hot) * pulse;
  vec3 rock = vec3(0.05, 0.035, 0.03) * (0.7 + 0.6 * n(q * 7.0));
  vec3 c = mix(rock, glow, hot);
  float a = uPool > 0.5 ? 1.0 : smoothstep(0.0, 0.22, across);
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
const VERT = '#include <common>\n#include <fog_pars_vertex>\nvarying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; w.y += 0.1 + clamp(distance(w.xyz, cameraPosition) * 0.012, 0.0, 6.0); /* ride above the coarser distant terrain LODs */ vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}';

function lavaMat(pool: boolean) {
  const m = new THREE.ShaderMaterial({
    transparent: !pool, depthWrite: pool, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uPool: { value: pool ? 1 : 0 } }]),
    vertexShader: VERT, fragmentShader: LAVA_FRAG,
  });
  m.uniforms.uTime = propUniforms.uTime;
  return m;
}

export function makeLavaFlows(d: IslandDef, avoid: { x: number; z: number }[], mobile: boolean): THREE.Group | null {
  if (d.biome !== 'Lava') return null;
  const H = (x: number, z: number) => islandHeight(d, x, z);
  // find the summit on a coarse grid
  let px = d.cx, pz = d.cz, ph = -1e9;
  const st = Math.max(4, d.bound / 22);
  for (let z = d.cz - d.bound; z <= d.cz + d.bound; z += st) for (let x = d.cx - d.bound; x <= d.cx + d.bound; x += st) { const h = H(x, z); if (h > ph) { ph = h; px = x; pz = z; } }
  // refine to the crater: the summit ring's centre = lowest point inside the rim
  let rimR = 6;
  { let best = 0; for (let r = 2; r < 40; r += 1) { let s = 0; for (let a = 0; a < 8; a++) s += H(px + Math.cos(a * 0.785) * r, pz + Math.sin(a * 0.785) * r); s /= 8; if (s > best) { best = s; rimR = r; } } }
  const grp = new THREE.Group(); grp.name = 'lava-' + d.idx;
  const rnd = mulberry32(d.seed * 13 + 5);
  const TW = (x: number, z: number) => trailW(d, x - d.cx, z - d.cz);
  const blocked = (x: number, z: number) => TW(x, z) > 0.9 || avoid.some(p => Math.hypot(p.x - x, p.z - z) < 16);
  // crater pool
  const poolR = Math.max(3, rimR * 0.8), poolY = H(px, pz) + 0.6;
  const pool = new THREE.Mesh(new THREE.CircleGeometry(poolR, mobile ? 20 : 32), lavaMat(true));
  pool.rotation.x = -Math.PI / 2; pool.position.set(px, poolY, pz); grp.add(pool);
  // channels
  const n = 0; // rivers are now painted by the terrain shader itself (features.ts / terrain.ts) so LODs can't hide them
  const mat = lavaMat(false);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const e = 1.2;
  // start between the walking corridors: score 72 headings by corridor weight just below the rim
  const cand: { a: number; w: number }[] = [];
  for (let j = 0; j < 72; j++) { const a = j / 72 * Math.PI * 2; let w = 0; for (let r = rimR + 2; r < rimR + 40; r += 4) w += trailW(d, px + Math.cos(a) * r - d.cx, pz + Math.sin(a) * r - d.cz); cand.push({ a, w: w + rnd() * 0.3 }); }
  cand.sort((p, q) => p.w - q.w);
  const starts: number[] = [];
  for (const c of cand) { if (starts.length >= n) break; if (starts.every(s => Math.abs(Math.atan2(Math.sin(s - c.a), Math.cos(s - c.a))) > Math.PI * 2 / (n + 3))) starts.push(c.a); }
  for (let k = 0; k < starts.length; k++) {
    const a0 = starts[k];
    let x = px + Math.cos(a0) * rimR * 1.05, z = pz + Math.sin(a0) * rimR * 1.05;
    let dx = Math.cos(a0), dz = Math.sin(a0), acc = 0, prevX = x, prevZ = z;
    const W0 = 3.2 + rnd() * 2.0;
    const pts: [number, number][] = [];
    for (let i = 0; i < 260; i++) {
      if (Math.hypot(x - px, z - pz) > rimR + 14 && blocked(x, z)) break; // corridors converge at the summit: only enforce below it
      const h = H(x, z); if (h < 0.6) break;
      pts.push([x, z]);
      const gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
      const gl = Math.hypot(gx, gz) || 1;
      const wob = Math.sin(i * 0.23 + k * 3.1) * 0.35;
      // steer away from walking corridors (their shoulders are wide; only the core is a hard stop)
      const tw = TW(x, z);
      if (tw > 0.3 && Math.hypot(x - px, z - pz) > rimR + 6) { const tx = TW(x + 2, z) - TW(x - 2, z), tz = TW(x, z + 2) - TW(x, z - 2), tl = Math.hypot(tx, tz) || 1; dx -= tx / tl * tw * 0.6; dz -= tz / tl * tw * 0.6; }
      // follow steepest descent with momentum (outward bias keeps it off flat saddles), meander a bit
      dx = dx * 0.6 - gx / gl * 0.4 + Math.cos(a0) * 0.12 - dz * wob * 0.2; dz = dz * 0.6 - gz / gl * 0.4 + Math.sin(a0) * 0.12 + dx * wob * 0.2;
      const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      prevX = x; prevZ = z; x += dx * 1.4; z += dz * 1.4;
    }
    void prevX; void prevZ;
    if (pts.length < 8) continue;
    const base = pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[Math.min(pts.length - 1, i + 1)], [xa, za] = pts[Math.max(0, i - 1)];
      let tx = x1 - xa, tz = z1 - za; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      if (i) acc += Math.hypot(x0 - pts[i - 1][0], z0 - pts[i - 1][1]);
      const taper = Math.min(1, (pts.length - i) / 14) * (0.8 + 0.35 * Math.sin(i * 0.17 + k));
      const w = W0 * (0.7 + 0.5 * Math.min(1, i / 30)) * taper;
      for (const sgn of [-1, 1]) { const vx = x0 - tz * w * 0.5 * sgn, vz = z0 + tx * w * 0.5 * sgn; pos.push(vx, H(vx, vz) + 0.18, vz); uv.push(sgn < 0 ? 0 : 1, acc); }
      if (i) { const q = base + (i - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, mat); mesh.renderOrder = 2; mesh.frustumCulled = true; grp.add(mesh);
  }
  // embers + smoke: one Points draw each, animated in the vertex shader
  const pts = (count: number, size: number, col: THREE.Color, rise: number, spread: number, blend: THREE.Blending, op: number) => {
    const p = new Float32Array(count * 3), sd = new Float32Array(count);
    for (let i = 0; i < count; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * spread; p[i * 3] = px + Math.cos(a) * r; p[i * 3 + 1] = poolY; p[i * 3 + 2] = pz + Math.sin(a) * r; sd[i] = rnd(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('seed', new THREE.BufferAttribute(sd, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend, uniforms: { uTime: propUniforms.uTime, uCol: { value: col }, uSize: { value: size }, uRise: { value: rise }, uOp: { value: op } },
      vertexShader: 'uniform float uTime, uSize, uRise; attribute float seed; varying float vA; void main(){ float t = fract(uTime * (0.05 + 0.04 * seed) + seed); vec3 p = position + vec3(sin(seed * 40.0 + t * 6.0) * 2.0 + t * 6.0, t * uRise, cos(seed * 30.0 + t * 5.0) * 2.0); vA = sin(t * 3.14159); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uSize * (0.6 + t) * 300.0 / max(1.0, -mv.z); }',
      fragmentShader: 'uniform vec3 uCol; uniform float uOp; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = (1.0 - smoothstep(0.0, 0.5, r)) * vA * uOp; gl_FragColor = vec4(uCol, a); }' });
    const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 4; return o;
  };
  grp.add(pts(mobile ? 40 : 90, 0.35, new THREE.Color(2.0, 0.45, 0.06), 26, poolR * 1.4, THREE.AdditiveBlending, 1));
  grp.add(pts(mobile ? 8 : 16, 22, new THREE.Color(0.22, 0.2, 0.2), 55, poolR * 0.8, THREE.NormalBlending, 0.35));
  return grp;
}
