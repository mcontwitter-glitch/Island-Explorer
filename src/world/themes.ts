// Per-island lighting themes for clear weather: sun colour/strength, fog, sky/IBL level and colour grade,
// blended smoothly by distance as the player travels between islands. The sun direction stays fixed (terrain AO is baked to it).
import * as THREE from 'three';
import type { Environment } from './env';
import type { Post } from '../core/post';

interface Theme { sun: string; sunI: number; fog: string; fogD: number; env: number; bg: number; tint: [number, number, number]; sat: number; con: number }
export const THEMES: Record<string, Theme> = {
  // Mood comes from sun colour/strength, IBL level, fog density and the grade (whose tint also colours the sky).
  // Fog colours stay close to the sky's own horizon tone so distant sea never forms a hard coloured band;
  // saturation stays near neutral (above ~1.2 sunlit grass turns neon). The sun direction is fixed (terrain AO is baked to it).
  // home / open sea: clean tropical late morning, light turquoise haze
  Home:     { sun: '#fff0d8', sunI: 4.6, fog: '#a9d1e8', fogD: 0.00028, env: 0.82, bg: 1.00, tint: [1.00, 1.00, 1.00], sat: 1.06, con: 1.06 },
  // golden alpine afternoon: warm low-feeling sun, cool blue-grey distance, crisp contrast
  Mountain: { sun: '#fff0e0', sunI: 5.0, fog: '#b4c0cc', fogD: 0.00050, env: 0.78, bg: 0.94, tint: [1.00, 1.00, 1.03], sat: 1.00, con: 1.12 }, // MultiSea #33: grey granite, white snow, cool clear air
  // pale overcast winter: weak blue-white sun, soft bright fog, low contrast, desaturated
  Frozen:   { sun: '#e4f2ff', sunI: 3.6, fog: '#cfe4ee', fogD: 0.00115, env: 1.12, bg: 1.05, tint: [0.91, 0.98, 1.10], sat: 0.80, con: 0.96 },
  // hot amber afternoon, sandy haze
  Desert:   { sun: '#ffc888', sunI: 6.0, fog: '#d9c6a8', fogD: 0.00080, env: 0.78, bg: 1.00, tint: [1.12, 1.01, 0.84], sat: 1.00, con: 1.16 },
  // humid swamp: muted olive light, thick grey-green air
  Slime:    { sun: '#eaf2c4', sunI: 3.7, fog: '#a8b8a0', fogD: 0.00130, env: 0.70, bg: 0.86, tint: [0.96, 1.03, 0.90], sat: 0.90, con: 1.04 },
  // smoky dusk: ember sun through ash, warm grey haze (no brown band), dimmer sky
  Lava:     { sun: '#ffb898', sunI: 3.2, fog: '#8a7f7c', fogD: 0.00075, env: 0.50, bg: 0.66, tint: [1.07, 0.95, 0.92], sat: 1.02, con: 1.18 }, // MultiSea #51: charcoal rock + red-orange glow, ember-tinted ash haze
  // crisp cool jewel light: bright white sun, lilac-blue air, clean contrast
  Diamond:  { sun: '#f6f0ff', sunI: 5.2, fog: '#bcc6ea', fogD: 0.00050, env: 1.10, bg: 1.06, tint: [0.97, 0.97, 1.09], sat: 1.06, con: 1.10 },
};
interface Def { idx: number; biome: string; cx: number; cz: number; bound: number }
const cA = new THREE.Color(), cB = new THREE.Color(), cS = new THREE.Color(), cF = new THREE.Color();
/** blend weights: each island's theme fades in from ~350 m off its shore; island 0 is the tropical home */
export function themeMix(defs: Def[], x: number, z: number) {
  const out: [Theme, number][] = []; let sum = 0;
  for (const d of defs) {
    const dist = Math.hypot(x - d.cx, z - d.cz), r = d.bound * 1.05;
    const w = 1 - THREE.MathUtils.smoothstep(dist, r, r + 350);
    if (w > 0.001) { out.push([d.idx === 0 ? THEMES.Home : THEMES[d.biome] ?? THEMES.Home, w]); sum += w; }
  }
  if (sum < 1) { out.push([THEMES.Home, 1 - sum]); sum = 1; }
  return out.map(([t, w]) => [t, w / sum] as [Theme, number]);
}
export function applyTheme(env: Environment, post: Post | null | undefined, scene: THREE.Scene, defs: Def[], cam: THREE.Vector3, under: boolean) {
  const mix = themeMix(defs, cam.x, cam.z);
  let sunI = 0, fogD = 0, envI = 0, bg = 0, sat = 0, con = 0; const tint = [0, 0, 0]; cS.setRGB(0, 0, 0); cF.setRGB(0, 0, 0);
  for (const [t, w] of mix) {
    sunI += t.sunI * w; fogD += t.fogD * w; envI += t.env * w; bg += t.bg * w; sat += t.sat * w; con += t.con * w;
    for (let i = 0; i < 3; i++) tint[i] += t.tint[i] * w;
    cA.set(t.sun); cS.r += cA.r * w; cS.g += cA.g * w; cS.b += cA.b * w;
    cB.set(t.fog); cF.r += cB.r * w; cF.g += cB.g * w; cF.b += cB.b * w;
  }
  env.sun.color.copy(cS); env.sun.intensity = sunI;
  env.fogAbove.color.copy(cF); env.fogAbove.density = fogD;
  if (!under) { scene.environmentIntensity = envI; scene.backgroundIntensity = bg; }
  post?.setTheme(under ? [1, 1, 1] : tint as [number, number, number], under ? 1.28 : sat, under ? 1.16 : con);
}
