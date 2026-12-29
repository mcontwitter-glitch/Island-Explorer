// Planar sea reflection (islands, trees, sky, boats) rendered from a mirrored camera with an
// oblique near plane so nothing below the sea surface leaks into the reflection.
import * as THREE from 'three';

export const LAYER_NO_REFLECT = 1;

export class PlanarReflection {
  rt: THREE.WebGLRenderTarget;
  cam = new THREE.PerspectiveCamera();
  matrix = new THREE.Matrix4();
  private plane = new THREE.Plane();
  private q = new THREE.Vector4();
  private cp = new THREE.Vector4();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  constructor(public scale: number) {
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 0, depthBuffer: true });
    this.rt.texture.generateMipmaps = false;
    this.cam.layers.set(0);
  }
  setSize(w: number, h: number) { this.rt.setSize(Math.max(16, Math.floor(w * this.scale)), Math.max(16, Math.floor(h * this.scale))); }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, hide: THREE.Object3D[], level = 0) {
    if (camera.position.y < level + 0.05) return false;
    const c = this.cam;
    c.near = camera.near; c.far = camera.far; c.fov = camera.fov; c.aspect = camera.aspect;
    c.updateProjectionMatrix();
    // mirror position and orientation across y = level
    camera.updateMatrixWorld();
    const m = new THREE.Matrix4().makeScale(1, -1, 1);
    const t1 = new THREE.Matrix4().makeTranslation(0, level, 0), t0 = new THREE.Matrix4().makeTranslation(0, -level, 0);
    const mw = t1.multiply(m).multiply(t0).multiply(camera.matrixWorld);
    // fix handedness: flip the camera's local x so it stays a proper rotation
    mw.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    mw.decompose(c.position, c.quaternion, c.scale);
    c.scale.set(1, 1, 1);
    c.updateMatrixWorld(true);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    // texture matrix: world -> reflection uv
    this.matrix.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique near plane = sea surface
    this.plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, level - 0.15, 0));
    this.plane.applyMatrix4(c.matrixWorldInverse);
    this.cp.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = c.projectionMatrix.elements, q = this.q;
    q.x = (Math.sign(this.cp.x) + p[8]) / p[0];
    q.y = (Math.sign(this.cp.y) + p[9]) / p[5];
    q.z = -1.0; q.w = (1.0 + p[10]) / p[14];
    this.cp.multiplyScalar(2.0 / this.cp.dot(q));
    p[2] = this.cp.x; p[6] = this.cp.y; p[10] = this.cp.z + 1.0 - 0.003; p[14] = this.cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    const vis = hide.map(o => o.visible);
    hide.forEach(o => (o.visible = false));
    const prevRT = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevShadow;
    hide.forEach((o, i) => (o.visible = vis[i]));
    return true;
  }
}
