import type RAPIER from '@dimforge/rapier3d-compat';

export type R = typeof RAPIER;
export class Physics {
  R!: R;
  world!: RAPIER.World;
  async init() {
    // own chunk (the wasm is ~4 MB of base64), fetched in parallel with the assets instead of blocking the main bundle
    const mod = (await import('@dimforge/rapier3d-compat')).default;
    await mod.init();
    this.R = mod;
    this.world = new mod.World({ x: 0, y: -20, z: 0 });
    this.world.timestep = 1 / 60;
  }
  /** Heightfield from a row-major (z rows, x cols) grid of (n+1)^2 heights spanning size x size, centred at cx,cz */
  heightfield(n: number, H: Float32Array, size: number, cx: number, cz: number) {
    const v = n + 1, hf = new Float32Array(v * v);
    for (let j = 0; j < v; j++) for (let i = 0; i < v; i++) hf[j + i * v] = H[j * v + i];
    const desc = this.R.ColliderDesc.heightfield(n, n, hf, { x: size, y: 1, z: size }).setTranslation(cx, 0, cz).setFriction(0.8);
    return this.world.createCollider(desc);
  }
  fixedBox(x: number, y: number, z: number, hx: number, hy: number, hz: number, rotY = 0, rotX = 0) {
    const q = quat(rotX, rotY);
    return this.world.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(q));
  }
  fixedCylinder(x: number, y: number, z: number, halfH: number, r: number) {
    return this.world.createCollider(this.R.ColliderDesc.cylinder(halfH, r).setTranslation(x, y, z));
  }
  fixedBall(x: number, y: number, z: number, r: number) {
    return this.world.createCollider(this.R.ColliderDesc.ball(r).setTranslation(x, y, z));
  }
  remove(c: RAPIER.Collider | null | undefined) { if (c) this.world.removeCollider(c, false); }
  /** downward ray; returns hit height or null */
  groundAt(x: number, z: number, fromY = 400, exclude?: RAPIER.Collider): number | null {
    const ray = new this.R.Ray({ x, y: fromY, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, fromY + 300, true, undefined, undefined, exclude);
    return hit ? fromY - hit.timeOfImpact : null;
  }
}

export function quat(rx: number, ry: number) {
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2), cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
  // q = qy * qx
  return { w: cy * cx, x: cy * sx, y: sy * cx, z: -sy * sx };
}
