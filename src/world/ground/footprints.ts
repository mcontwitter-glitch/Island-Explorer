// Reactive footprints: a small top-down "imprint map" that follows the player.
// R = how far the ground is pressed down (0..1), G = the raised rim pushed up around each print.
// Prints are stamped with MAX blending (so overlapping prints don't stack into holes) and slowly relax back.
import * as THREE from 'three';

const VERT_FS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DECAY = String.raw`
uniform sampler2D uPrev; uniform vec2 uShift; uniform float uK; varying vec2 vUv;
void main() { vec2 p = vUv + uShift; vec4 v = texture2D(uPrev, p);
  float inside = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
  gl_FragColor = vec4(v.rg * uK * inside, 0.0, 1.0); }
`;
// stamp quad: positioned in imprint-map space; fragment draws a big Lil Foot sole with five round toes
const STAMP_V = String.raw`
uniform vec2 uPos; uniform float uYaw; uniform float uLen; uniform vec4 uRect; varying vec2 vQ;
void main() { vQ = position.xy * uLen * 0.8; // local metres (x = across, y = along the foot)
  float c = cos(uYaw), s = sin(uYaw);
  vec2 w = uPos + vec2(vQ.x * c + vQ.y * s, -vQ.x * s + vQ.y * c);
  vec2 uv = (w - uRect.xy) / uRect.z; gl_Position = vec4(uv * 2.0, 0.0, 1.0); }
`;
const STAMP_F = String.raw`
uniform float uLen; uniform float uSide; uniform float uPress; varying vec2 vQ;
float sdEll(vec2 p, vec2 r) { float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
void main() {
  vec2 p = vQ / uLen; p.x *= uSide; // normalised: foot length 1, heel at y=-0.5, toes at +0.5
  // sole: wide ball, narrower heel, slight inner arch
  float w = mix(0.15, 0.24, smoothstep(-0.45, 0.15, p.y)) - 0.035 * smoothstep(0.05, -0.12, p.x) * max(0.0, 1.0 - abs(p.y + 0.08) * 3.5);
  float sole = sdEll(vec2(p.x + 0.015, p.y + 0.1), vec2(w, 0.36));
  float d = sole;
  // five toes, big toe on the inside
  for (int i = 0; i < 5; i++) { float fi = float(i);
    vec2 c = vec2(-0.165 + fi * 0.088 - (i == 0 ? 0.012 : 0.0), 0.385 - fi * fi * 0.011 - fi * 0.006);
    float r = i == 0 ? 0.062 : mix(0.046, 0.034, (fi - 1.0) / 3.0);
    d = min(d, length(p - c) - r); }
  float depth = smoothstep(0.012, -0.03, d) * uPress;
  depth *= 0.75 + 0.25 * smoothstep(0.5, 0.1, p.y) ; // heel and ball press deepest
  depth = max(depth, smoothstep(0.012, -0.03, d) * 0.7 * uPress);
  float rim = smoothstep(0.0, 0.025, d) * smoothstep(0.13, 0.035, d) * uPress;
  gl_FragColor = vec4(depth, rim, 0.0, 1.0);
}
`;

export class Footprints {
  readonly rect = new THREE.Vector4(0, 0, 24, 1); // centre x/z, size (m), enabled
  private rts: THREE.WebGLRenderTarget[];
  private cur = 0;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fsq: THREE.Mesh; private stamp: THREE.Mesh;
  private decayMat: THREE.ShaderMaterial; private stampMat: THREE.ShaderMaterial;
  private queue: { x: number; z: number; yaw: number; side: number; len: number; press: number }[] = [];
  private acc = 0; private shift = new THREE.Vector2();
  /** seconds for a print to fade to ~5% */
  fadeTime = 45;
  get texture() { return this.rts[this.cur].texture; }
  constructor(public res = 512, size = 24) {
    this.rect.z = size;
    const mk = () => { const rt = new THREE.WebGLRenderTarget(res, res, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      rt.texture.wrapS = rt.texture.wrapT = THREE.ClampToEdgeWrapping; return rt; };
    this.rts = [mk(), mk()];
    this.decayMat = new THREE.ShaderMaterial({ vertexShader: VERT_FS, fragmentShader: DECAY, uniforms: { uPrev: { value: null }, uShift: { value: this.shift }, uK: { value: 1 } }, depthTest: false, depthWrite: false });
    this.stampMat = new THREE.ShaderMaterial({ vertexShader: STAMP_V, fragmentShader: STAMP_F, depthTest: false, depthWrite: false,
      uniforms: { uPos: { value: new THREE.Vector2() }, uYaw: { value: 0 }, uLen: { value: 0.34 }, uRect: { value: new THREE.Vector4() }, uSide: { value: 1 }, uPress: { value: 1 } },
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.decayMat); this.fsq.frustumCulled = false;
    this.stamp = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.stampMat); this.stamp.frustumCulled = false;
  }
  /** queue one print. yaw: character facing (0 = +z). side: +1 right foot, -1 left */
  add(x: number, z: number, yaw: number, side: number, len = 0.34, press = 1) { this.queue.push({ x, z, yaw, side, len, press }); }
  clear(renderer: THREE.WebGLRenderer) { const c = new THREE.Color(); const a = renderer.getClearAlpha(); renderer.getClearColor(c);
    const prev = renderer.getRenderTarget(); renderer.setClearColor(0x000000, 1); for (const rt of this.rts) { renderer.setRenderTarget(rt); renderer.clear(true, false, false); } renderer.setClearColor(c, a); renderer.setRenderTarget(prev); }
  update(renderer: THREE.WebGLRenderer, dt: number, cx: number, cz: number) {
    const R = this.rect, texel = R.z / this.res, snap = texel * 16;
    const nx = Math.round(cx / snap) * snap, nz = Math.round(cz / snap) * snap;
    const moved = Math.abs(nx - R.x) > R.z * 0.2 || Math.abs(nz - R.y) > R.z * 0.2;
    this.acc += dt;
    if (!moved && this.acc < 0.2 && !this.queue.length) return;
    const prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    if (moved || this.acc >= 0.2) { // relax + recentre in one pass
      this.shift.set(moved ? (nx - R.x) / R.z : 0, moved ? (nz - R.y) / R.z : 0);
      if (moved) { R.x = nx; R.y = nz; }
      this.decayMat.uniforms.uK.value = Math.exp(-3 * this.acc / this.fadeTime);
      this.decayMat.uniforms.uPrev.value = this.rts[this.cur].texture;
      this.cur ^= 1; this.acc = 0;
      this.scene.add(this.fsq); renderer.setRenderTarget(this.rts[this.cur]); renderer.render(this.scene, this.cam); this.scene.remove(this.fsq);
    }
    if (this.queue.length) {
      this.scene.add(this.stamp); renderer.setRenderTarget(this.rts[this.cur]);
      const u = this.stampMat.uniforms; u.uRect.value.copy(R);
      for (const q of this.queue) { u.uPos.value.set(q.x, q.z); u.uYaw.value = q.yaw; u.uSide.value = q.side; u.uLen.value = q.len; u.uPress.value = q.press; renderer.render(this.scene, this.cam); }
      this.scene.remove(this.stamp); this.queue.length = 0;
    }
    renderer.setRenderTarget(prevRT); renderer.autoClear = prevAuto;
  }
  dispose() { for (const rt of this.rts) rt.dispose(); }
}
