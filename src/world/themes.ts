// Per-island lighting themes for clear weather: sun colour/strength, fog, sky/IBL level and colour grade,
// blended smoothly by distance as the player travels between islands. The sun direction stays fixed (terrain AO is baked to it).
import * as THREE from 'three';
import type { Environment } from './env';
import type { Post } from '../core/post';

interface Theme { sun: string; sunI: number; fog: string; fogD: number; env: number; bg: number; tint: [number, number, number]; sat: number; con: number }
export const THEMES: Record<string, Theme> = {
  // saturation kept modest: above ~1.2 sunlit grass turns neon on slopes
  // home / open sea: clear tropical noon, turquoise haze, punchy but clean (leans on the tropical reference shots)
  Home:     { sun: '#fff1da', sunI: 4.7, fog: '#a4d0ea', fogD: 0.00030, env: 0.80, bg: 1.00, tint: [0.99, 1.01, 1.01], sat: 1.14, con: 1.08 },
  // golden alpine afternoon, cool blue distance
  Mountain: { sun: '#ffdcae', sunI: 5.2, fog: '#9fbcd2', fogD: 0.00055, env: 0.82, bg: 0.96, tint: [1.03, 1.00, 0.95], sat: 1.12, con: 1.14 },
  // pale low-contrast winter light, icy fog
  Frozen:   { sun: '#e2ecff', sunI: 4.3, fog: '#d2e2f2', fogD: 0.00095, env: 1.05, bg: 1.06, tint: [0.93, 0.99, 1.09], sat: 0.98, con: 1.06 },
  // hot amber sun, dusty haze
  Desert:   { sun: '#ffcf94', sunI: 5.9, fog: '#e6c69c', fogD: 0.00075, env: 0.80, bg: 1.00, tint: [1.09, 1.00, 0.86], sat: 1.12, con: 1.20 },
  // humid toxic-green swamp light
  Slime:    { sun: '#e4ffb0', sunI: 4.3, fog: '#9cc48c', fogD: 0.00110, env: 0.78, bg: 0.90, tint: [0.95, 1.04, 0.93], sat: 1.10, con: 1.10 },
  // ember-red sun through ash, dark smoky haze
  Lava:     { sun: '#ff935a', sunI: 4.1, fog: '#6a463a', fogD: 0.00135, env: 0.55, bg: 0.68, tint: [1.13, 0.92, 0.83], sat: 1.18, con: 1.24 },
  // crisp lilac-white jewel light
  Diamond:  { sun: '#f4ecff', sunI: 5.0, fog: '#c8caf2', fogD: 0.00060, env: 1.08, bg: 1.05, tint: [0.98, 0.98, 1.08], sat: 1.14, con: 1.10 },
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
