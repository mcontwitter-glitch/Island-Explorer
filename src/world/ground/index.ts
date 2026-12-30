// Close-up ground system: procedural surfaces + parallax relief + reactive footprints + pebble/shell scatter,
// all confined to a patch around the player and faded into the island terrain beyond it.
import * as THREE from 'three';
import { bakeSurfaces, AMP, SOFT, WETS, S, SurfaceTextures } from './surfaces';
import { Footprints } from './footprints';
import { GROUND_PARS, GROUND_APPLY } from './glsl';
import { Scatter } from './scatter';
import type { Biome } from '../islandgen';

export { SURFACES, S } from './surfaces';

// terrain classes: rock, grass, dirt, sand, wet sand, special, moss  ->  surface per biome
export const BIOME_SURF: Record<Biome, number[]> = {
  Mountain: [S.gravel, S.soil, S.mud, S.sand, S.wet, S.snow, S.moss],
  Frozen: [S.gravel, S.snow, S.snow, S.gravel, S.wet, S.snow, S.snow],
  Desert: [S.clay, S.desert, S.clay, S.desert, S.wet, S.desert, S.clay],
  Slime: [S.gravel, S.slime, S.mud, S.sand, S.wet, S.slime, S.moss],
  Lava: [S.volcanic, S.volcanic, S.volcanic, S.volcanic, S.volcanic, S.volcanic, S.volcanic],
  Diamond: [S.crystal, S.soil, S.mud, S.sand, S.wet, S.crystal, S.moss],
};

export interface GroundOpts { tier: number } // 0 low, 1 high, 2 ultra

export class GroundSystem {
  tex: SurfaceTextures;
  prints: Footprints;
  scatter: Scatter | null;
  steps: number; radius: number;
  uniforms: Record<string, THREE.IUniform>;
  private dist = 0; private side = 1; private last = new THREE.Vector3(NaN, 0, 0);
  constructor(public renderer: THREE.WebGLRenderer, opts: GroundOpts) {
    const t = opts.tier;
    this.steps = t >= 2 ? 20 : t >= 1 ? 12 : 0;
    this.radius = t >= 2 ? 30 : t >= 1 ? 22 : 12;
    this.tex = bakeSurfaces(renderer, t >= 1 ? 512 : 256);
    this.prints = new Footprints(t >= 1 ? 1024 : 512, t >= 2 ? 20 : t >= 1 ? 16 : 12);
    this.prints.clear(renderer);
    this.scatter = t >= 1 ? new Scatter(t >= 2 ? 520 : 300) : null;
    this.uniforms = {
      uGA: { value: this.tex.A }, uGB: { value: this.tex.B }, uFp: { value: this.prints.texture },
      uGPlayer: { value: new THREE.Vector3(0, -1e4, 0) }, uFpRect: { value: this.prints.rect },
      uGRadius: { value: this.radius }, uGTile: { value: 2.0 }, uGOwn: { value: 0.55 }, uGTime: { value: 0 },
      uGAmp: { value: AMP }, uGSoft: { value: SOFT }, uGWet: { value: WETS },
    };
  }

  /** Inject the close-up ground into a terrain-style material (one that defines c/nW/tRough/... in its shader). */
  patch(m: THREE.Material, biome: Biome, surfOverride?: number[]) {
    const prev = m.onBeforeCompile.bind(m);
    const surf = { value: surfOverride || BIOME_SURF[biome] };
    const steps = this.steps;
    m.onBeforeCompile = (sh, r) => {
      prev(sh, r);
      Object.assign(sh.uniforms, this.uniforms, { uGSurf: surf });
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n#define GROUND_STEPS ' + steps + '\n' + GROUND_PARS)
        .replace('diffuseColor.rgb = c;', GROUND_APPLY + (biome === 'Diamond' ? `
c = mix(c, vec3(0.85, 0.48, 1.55) * dot(c, vec3(0.3, 0.59, 0.11)), gFade * smoothstep(-1.2, 0.5, wp.y));
` : '') + '\ndiffuseColor.rgb = c;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>')
        .replace(/(roughnessFactor = mix\(roughnessFactor, max\(roughnessFactor, 0\.9\)[^\n]*\n)/, '$1roughnessFactor = mix(roughnessFactor, gRough, gFade);\n');
    };
    const key = m.customProgramCacheKey.bind(m);
    m.customProgramCacheKey = () => key() + '-ground' + steps + (biome === 'Diamond' ? '-diamond' : '');
    m.needsUpdate = true;
  }

  /** call once per frame before rendering */
  update(dt: number, o: { pos: THREE.Vector3; facing: number; walking: boolean; grounded: boolean; speed: number; groundAt: (x: number, z: number) => number; scene?: THREE.Scene }) {
    const P = this.uniforms.uGPlayer.value as THREE.Vector3;
    P.copy(o.pos);
    this.uniforms.uGTime.value += dt;
    if (o.walking && o.grounded) {
      if (Number.isNaN(this.last.x)) this.last.copy(o.pos);
      this.dist += Math.hypot(o.pos.x - this.last.x, o.pos.z - this.last.z);
      const stride = o.speed > 6 ? 0.78 : 0.56;
      if (this.dist >= stride) { this.dist = 0; this.side = -this.side; this.stampAt(o.pos.x, o.pos.z, o.facing, this.side, o.speed > 6 ? 1.0 : 0.9); }
    } else this.dist = Math.min(this.dist, 0.3);
    this.last.copy(o.pos);
    this.prints.update(this.renderer, dt, o.pos.x, o.pos.z);
    this.uniforms.uFp.value = this.prints.texture;
    if (this.scatter && o.scene) { if (!this.scatter.group.parent) o.scene.add(this.scatter.group); this.scatter.update(o.pos, o.groundAt); }
  }
  /** stamp one Lil Foot print; side +1 right / -1 left */
  stamps = 0;
  stampAt(x: number, z: number, facing: number, side: number, press = 1) {
    this.stamps++;
    const rx = Math.cos(facing), rz = -Math.sin(facing);
    this.prints.add(x + rx * side * 0.17, z + rz * side * 0.17, facing, side, 0.42, press);
  }
  dispose() { this.tex.dispose(); this.prints.dispose(); this.scatter?.dispose(); }
}
