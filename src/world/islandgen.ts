// Procedural MultiSea island terrain: layout, height field, surface classification and prop scatter.
// Pure functions, used by both the terrain workers and the main thread (physics/gameplay queries).
import { Noise, mulberry32, clamp, smoothstep, mix, smax } from '../core/noise';
import roster from '../data/roster.json';
import { featureParams, lavaMask } from './featureparams';

export type Biome = 'Mountain' | 'Frozen' | 'Desert' | 'Slime' | 'Lava' | 'Diamond';
export interface LilFootNFT { id: number; traits: Record<string, string> }
export interface Lobe { x: number; z: number; r: number }
export interface IslandDef {
  idx: number; nftId: number; biome: Biome; crystal: string; weather: string; extra: string; background: string;
  cx: number; cz: number; R: number; seed: number; lobes: Lobe[]; bound: number; peak: number;
  resident: LilFootNFT; name: string;
}

export const WORLD_HALF = 3400;
/** sun position (degrees). Lower, warmer afternoon sun for long readable shadows; terrain shadows/AO are baked against it. */
export const SUN_ELEV = 36, SUN_AZ = 55.8;
export function sunVec(): [number, number, number] { const ph = (90 - SUN_ELEV) * Math.PI / 180, th = SUN_AZ * Math.PI / 180; return [Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th)]; }
/** large-scale forest density used by tree scatter and the baked canopy occlusion */
export function forestN(d: { cx: number; cz: number; seed: number }, x: number, z: number) { return N.fbm((x - d.cx) * 0.012 + d.seed, (z - d.cz) * 0.012, 3); }
/** submerged rock shelves in the shallows */
export function shelfN(d: { cx: number; cz: number; seed: number }, x: number, z: number) { const s = d.seed % 101; return N.n2((x - d.cx) * 0.03 + s, (z - d.cz) * 0.03 + 7) * 0.75 + N.n2((x - d.cx) * 0.09, (z - d.cz) * 0.09 - s) * 0.25; }
const N = new Noise(404);

export function seabed(x: number, z: number): number {
  return -78 + N.fbm(x * 0.0016, z * 0.0016, 4) * 34 - N.ridged(x * 0.0007 + 3, z * 0.0007, 3) * 30 + N.fbm(x * 0.02, z * 0.02, 2) * 1.5;
}

export function makeLayout(): IslandDef[] {
  const rnd = mulberry32(4044);
  const sizes = [118, 165, 150, 138, 126, 112, 104, 96, 90, 84, 78, 72, 66, 62, 56, 52, 47, 43, 40, 37, 34, 31, 28, 26];
  const isl = roster.islands as { id: number; traits: Record<string, string> }[];
  const defs: IslandDef[] = [];
  const order = isl.map((_, i) => i);
  // home island (#32) stays first and biggest-but-one; shuffle the rest of the sizes
  const rest = sizes.slice(1);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const sz = [sizes[0], ...rest];
  for (const i of order) {
    const it = isl[i];
    const R = sz[i];
    const seed = 1 + it.id * 13 + i;
    const r2 = mulberry32(seed * 977);
    const lobes: Lobe[] = [{ x: 0, z: 0, r: R * 0.78 }];
    const nl = R > 45 ? 1 + Math.floor(r2() * 3) : Math.floor(r2() * 2);
    for (let k = 0; k < nl; k++) {
      const a = r2() * Math.PI * 2, dd = R * (0.35 + r2() * 0.3);
      lobes.push({ x: Math.cos(a) * dd, z: Math.sin(a) * dd, r: R * (0.32 + r2() * 0.25) });
    }
    let ext = 0; for (const l of lobes) ext = Math.max(ext, Math.hypot(l.x, l.z) + l.r);
    const biome = it.traits.Biome as Biome;
    const peakK: Record<Biome, number> = { Mountain: 0.62, Frozen: 0.32, Desert: 0.3, Slime: 0.26, Lava: 0.6, Diamond: 0.3 };
    const peak = Math.min(R * peakK[biome], biome === 'Mountain' || biome === 'Lava' ? 80 : 44) + 4;
    // placement
    let cx = 0, cz = 0;
    if (i > 0) {
      for (let tries = 0; tries < 4000; tries++) {
        const near = i <= 3; // a few close neighbours so the first trip is short
        const ang = rnd() * Math.PI * 2;
        const rad = near ? 480 + rnd() * 280 : 700 + Math.sqrt(rnd()) * (WORLD_HALF - 700 - ext - 260);
        cx = Math.cos(ang) * rad; cz = Math.sin(ang) * rad;
        let ok = true;
        for (const o of defs) if (Math.hypot(o.cx - cx, o.cz - cz) < o.bound + ext * 1.25 + 300) { ok = false; break; }
        if (ok) break;
      }
    }
    const resident = (roster.residents as LilFootNFT[])[i % roster.residents.length];
    defs.push({
      idx: i, nftId: it.id, biome, crystal: it.traits.Crystal, weather: it.traits.Weather, extra: it.traits.Extra,
      background: it.traits.Background, cx, cz, R, seed, lobes, bound: Math.ceil(ext * 1.25 + 34), peak, resident,
      name: 'Island #' + it.id,
    });
  }
  return defs;
}

export interface Sample { h: number; sd: number; t: number; special: number; strata: number }
const S: Sample = { h: 0, sd: 0, t: 0, special: 0, strata: 0 };

function terrace(h: number, step: number, riser: number) {
  const k = h / step, f = k - Math.floor(k);
  return (Math.floor(k) + smoothstep(1 - riser, 1, f)) * step;
}

export function coastSD(d: IslandDef, lx: number, lz: number): number {
  const s = d.seed * 0.731 % 97;
  const wx = N.fbm(lx * 0.0065 + s, lz * 0.0065 - s, 3) * d.R * 0.3;
  const wz = N.fbm(lx * 0.0065 - s + 40, lz * 0.0065 + s + 13, 3) * d.R * 0.3;
  const qx = lx + wx, qz = lz + wz;
  let sd = -1e9;
  for (const l of d.lobes) sd = smax(sd, l.r - Math.hypot(qx - l.x, qz - l.z), d.R * 0.22);
  sd += N.fbm(lx * 0.035 + s, lz * 0.035 - s, 3) * 5.5;
  return sd;
}

/** Walking routes: 3-5 winding corridors per island from the beach up to the middle, where terraces, crags and
 *  coastal cliffs fade out so the slope stays easy. 1 in the corridor centre, 0 outside. */
export function trailW(d: IslandDef, lx: number, lz: number): number {
  const r = Math.hypot(lx, lz); if (r < 1) return 1;
  const k = 3 + (d.seed % 3), a = Math.atan2(lz, lx), s = d.seed % 101;
  const wob = N.n2(r * 0.018 + s, s * 0.37) * 0.55; // corridors bend as they climb
  const half = 5 + d.R * 0.05;
  let w = 0;
  for (let i = 0; i < k; i++) {
    let da = a - ((i + 0.37 * (s % 7) / 7) / k * Math.PI * 2 + wob); da = Math.atan2(Math.sin(da), Math.cos(da));
    const lat = Math.abs(Math.sin(da)) * r * (Math.cos(da) > 0 ? 1 : 1e3);
    w = Math.max(w, 1 - smoothstep(half * 0.5, half * 3.2, lat)); // wide shoulders, so the corridor isn't a trench with cliff walls
  }
  return w;
}

/** Full sample (height + masks) at world x,z for island d. */
export function sampleIsland(d: IslandDef, x: number, z: number, out: Sample = S): Sample {
  const lx = x - d.cx, lz = z - d.cz;
  const sd = coastSD(d, lx, lz);
  const s = d.seed % 101;
  out.sd = sd; out.special = 0; out.strata = 0;
  if (sd < 0) {
    const o = -sd;
    const reef = N.fbm(lx * 0.022 + s, lz * 0.022, 3);
    const reach = 7 + Math.pow(N.fbm(lx * 0.012 - s, lz * 0.012 + s, 2) * 0.5 + 0.5, 1.6) * 30; // irregular, tight shallow ring (wide only in a few coves)
    let h = -Math.min(o * 0.2, 1.8 + reef * 0.9) - smoothstep(3, reach, o) * (6 + reef * 3);
    h += N.fbm(lx * 0.09, lz * 0.09 + s, 2) * 0.35 * smoothstep(0, 5, o);
    // reef boulders
    h += Math.max(0, N.n2(lx * 0.05 + s, lz * 0.05) - 0.45) * 5 * smoothstep(8, 20, o) * (1 - smoothstep(40, 70, o));
    // flat-topped rock shelves / reef flats visible through the clear shallows (sand stays in between)
    const sh = smoothstep(0.32, 0.46, shelfN(d, x, z)) * smoothstep(3, 9, o) * (1 - smoothstep(30, 55, o));
    h = Math.max(h, mix(h, -2.3 - reef * 0.4 + N.fbm(lx * 0.2, lz * 0.2, 2) * 0.25, sh));
    const sb = seabed(x, z);
    h = mix(h, sb, smoothstep(reach + 6, reach + 95, o));
    out.h = h; out.t = 0;
    return out;
  }
  const R = d.R;
  const t = clamp(sd / (R * 0.8), 0, 1);
  out.t = t;
  const hills = N.fbm(lx * 0.011 + s, lz * 0.011 - s, 4) * 0.5 + 0.5;
  const tw = trailW(d, lx, lz), keep = 1 - tw; // walking corridors: no terrace walls / crags / cliffs
  let land = 0;
  const pk = d.peak;
  switch (d.biome) {
    case 'Mountain': {
      const ridge = N.ridged(lx * 0.0085 + s, lz * 0.0085 + s, 6);
      // one continuous granite massif: smooth cone from the shore, low-frequency ridges/gullies, no terrace steps
      land = 4 + hills * 6 + pk * Math.pow(t, 1.6) * (0.62 + 0.45 * ridge);
      out.strata = 0.6;
      break;
    }
    case 'Frozen': {
      const ridge = N.ridged(lx * 0.012 + s, lz * 0.012, 4);
      land = 5 + hills * 7 * (0.4 + t) + pk * Math.pow(t, 1.6) * (0.6 + ridge * 0.55);
      out.strata = 0.8;
      break;
    }
    case 'Desert': {
      const dn = 1 - Math.abs(N.n2(lx * 0.016 + s + N.n2(lx * 0.01, lz * 0.01) * 0.8, lz * 0.045));
      const dunes = dn * dn * 3.6;
      const mesa = (1 - 0.7 * tw) * smoothstep(0.12, 0.2, N.fbm(lx * 0.0105 + s + 5, lz * 0.0105, 3)) * smoothstep(0.12, 0.4, t);
      land = 1.8 + hills * 3 + dunes * smoothstep(0, 0.3, t) + mesa * pk * (0.75 + 0.25 * hills);
      land = mix(land, terrace(land, 3.1, 0.35), mesa * 0.7 * keep);
      out.strata = 1.0;
      out.special = 0;
      break;
    }
    case 'Slime': {
      const blob = Math.max(0, N.n2(lx * 0.028 + s, lz * 0.028)) ;
      land = 3 + Math.pow(hills, 1.6) * pk * (0.4 + t) + Math.sqrt(blob) * 5 * smoothstep(0, 0.3, t);
      const pn = N.n2(lx * 0.017 + s + 9, lz * 0.017 - 3);
      const pool = smoothstep(0.3, 0.62, pn) * smoothstep(0.15, 0.35, t);
      land -= pool * 1.1;
      out.special = smoothstep(0.25, 0.5, pn) * smoothstep(0.15, 0.35, t);
      out.strata = 0.35;
      break;
    }
    case 'Lava': {
      const ridge = N.ridged(lx * 0.02 + s, lz * 0.02, 4);
      const cone = pk * 0.85 * Math.pow(t, 1.9);
      const crater = smoothstep(0.8, 0.94, t);
      land = 4 + hills * 5 + cone + ridge * 3.5 * t - crater * pk * 0.3;
      const flow = smoothstep(0.9, 0.97, N.ridged(lx * 0.028 + s, lz * 0.028 + 4, 2)) * smoothstep(0.2, 0.5, t);
      out.special = Math.max(flow, crater * smoothstep(0.86, 0.95, t));
      out.strata = 0.7;
      break;
    }
    case 'Diamond': {
      const sp = Math.pow(Math.max(0, N.ridged(lx * 0.021 + s, lz * 0.021, 3) - 0.55) / 0.45, 2);
      land = 4 + hills * 8 * (0.5 + t) + sp * 16 * smoothstep(0.1, 0.4, t) + pk * 0.4 * Math.pow(t, 2);
      land = mix(land, terrace(land, 3.5, 0.5), 0.25 * keep);
      out.special = smoothstep(0.35, 0.8, sp);
      out.strata = 0.4;
      break;
    }
  }
  { // rocky core: steep faceted crags / granite domes rising out of the canopy (each theme its own rock)
    // peaked islands (Mountain / Frozen / Lava) get no crag masses: their single peak is the landform (no flat-topped ledge pillars)
    const CORE: Record<Biome, number> = { Mountain: 0, Frozen: 0, Desert: 0.4, Slime: 0.65, Lava: 0, Diamond: 0.75 };
    // a few broad rock masses per island (domes / blocky massifs), steep stepped flanks, vegetated ledges on top
    const b = N.fbm(lx * 0.0085 + s + 50, lz * 0.0085 - s, 3) + (t - 0.5) * 0.35;
    const cm = smoothstep(0.1, 0.5, b) * smoothstep(0.08, 0.4, t) * (1 - 0.8 * tw);
    const facets = N.ridged(lx * 0.05 + s, lz * 0.05, 3);
    const crag = cm * (Math.min(R * 0.24, 24) * (0.8 + 0.4 * hills) + facets * 3) * CORE[d.biome];
    if (d.idx === 0) {
      // Several broad, irregular limestone masses instead of repeated stacked cliff blocks.
      const wx = lx + N.fbm(lx * 0.025 + 3.1, lz * 0.025 - 7.4, 2) * 9;
      const wz = lz + N.fbm(lx * 0.025 - 9.2, lz * 0.025 + 1.7, 2) * 9;
      const mass = (x: number, z: number, rx: number, rz: number, ht: number) => {
        const q = Math.hypot((wx - x) / rx, (wz - z) / rz);
        return ht * (1 - smoothstep(0.3, 1.0, q));
      };
      const m1 = mass(-12, -14, 48, 39, 38);
      const m2 = mass(28, 10, 40, 34, 33);
      const m3 = mass(-61, 12, 32, 32, 28);
      let rock = smax(smax(m1, m2, 14), m3, 14) * (1 - 0.55 * tw);
      const ribs = N.ridged(wx * 0.075 + 4.0, wz * 0.075 - 2.0, 3);
      const folds = N.fbm(wx * 0.045 - 11, wz * 0.045 + 8, 3);
      const km = smoothstep(2, 15, rock);
      rock += km * ((ribs - 0.35) * 3.0 + folds * 4.0 + N.n2(wx * 0.23, wz * 0.23) * 0.4);
      land += Math.max(0, rock) * smoothstep(0.02, 0.20, t) + cm * 5;
    } else land += d.biome === 'Diamond' ? crag : mix(crag, terrace(crag, 4.2, 0.45), 0.45 * keep); // Diamond: smooth crystalline domes, no stepped ledges
  }
  // coastline: beaches with frequent rocky headlands / cliffs
  // coastline: mostly long gentle rises from the beach (the old 3..5+R/5 m ramp and frequent 5 m cliffs made a wall
  // around most islands); a few rocky headlands stay for looks, never across a walking corridor
  const peaked = d.idx !== 0 && (d.biome === 'Mountain' || d.biome === 'Frozen' || d.biome === 'Lava');
  const cliffM = peaked ? 0 : smoothstep(0.22, 0.4, N.fbm(lx * 0.009 + s + 21, lz * 0.009 - 7, 3)) * (d.R > 40 ? 1 : 0.5) * keep;
  const beach = Math.min(sd * 0.085, 1.5);
  const inl = smoothstep(2.5, 9 + R * 0.5, sd);
  const cliffRise = smoothstep(0.4, 7, sd);
  const ramp = mix(inl, cliffRise, cliffM);
  let h = beach * (1 - ramp) + Math.max(land, beach) * ramp;
  h += N.fbm(lx * 0.14 + s, lz * 0.14, 3) * 0.32 * smoothstep(0, 3, sd);
  h += N.fbm(lx * 0.5, lz * 0.5 + s, 2) * 0.07 * smoothstep(0, 2, sd);
  out.h = h;
  return out;
}

export function islandHeight(d: IslandDef, x: number, z: number) { return sampleIsland(d, x, z).h; }

/** Height at any world point: the nearest island whose bound covers it, else seabed. */
export function worldHeight(defs: IslandDef[], x: number, z: number): number {
  for (const d of defs) {
    const dx = x - d.cx, dz = z - d.cz, B = d.bound + 170;
    if (dx > -B && dx < B && dz > -B && dz < B) return sampleIsland(d, x, z).h;
  }
  return seabed(x, z);
}

// ---------------------------------------------------------------- surface colours
type RGB = [number, number, number];
const hex = (h: string): RGB => { const n = parseInt(h, 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return c as RGB; };
interface Pal { grass: RGB; grass2: RGB; dry: RGB; rock: RGB; rock2: RGB; sand: RGB; wet: RGB; special: RGB; under: RGB }
export const PALETTES: Record<Biome, Pal> = {
  Mountain: { grass: hex('3a7a20'), grass2: hex('6a9c2e'), dry: hex('a09a52'), rock: hex('7c7872'), rock2: hex('55524f'), sand: hex('d9c896'), wet: hex('a08c62'), special: hex('f2f5fa'), under: hex('b8a878') },
  Frozen: { grass: hex('e9eff6'), grass2: hex('d6e2ee'), dry: hex('c6d4e2'), rock: hex('6c7584'), rock2: hex('8fc4de'), sand: hex('cfd0c8'), wet: hex('9a9c96'), special: hex('ffffff'), under: hex('aeb4b0') },
  Desert: { grass: hex('a79a55'), grass2: hex('bca865'), dry: hex('d8b878'), rock: hex('c47a48'), rock2: hex('9e5534'), sand: hex('e6c486'), wet: hex('b8956a'), special: hex('e8c890'), under: hex('d2b888') },
  Slime: { grass: hex('3f8a22'), grass2: hex('62a82c'), dry: hex('7a8a38'), rock: hex('6b665e'), rock2: hex('48443f'), sand: hex('cfc495'), wet: hex('8a8460'), special: hex('9cf02a'), under: hex('a8a27a') },
  Lava: { grass: hex('4a4440'), grass2: hex('3a3532'), dry: hex('5c534c'), rock: hex('2e2a28'), rock2: hex('453c36'), sand: hex('3c3532'), wet: hex('2a2522'), special: hex('ff5a12'), under: hex('4a4440') },
  Diamond: { grass: hex('7ec79c'), grass2: hex('a5dcb4'), dry: hex('b8d8b0'), rock: hex('d6d2de'), rock2: hex('b3aec2'), sand: hex('ece4d4'), wet: hex('bdb3a2'), special: hex('f0d0ff'), under: hex('d8d0be') },
};

/** Fill per-vertex colour (linear RGB) + material weights (rock, grass, sand, special) */
export function surface(d: IslandDef, x: number, z: number, s: Sample, ny: number, col: Float32Array | number[], ci: number, mat: Uint8Array | number[], mi: number) {
  const P = PALETTES[d.biome];
  const lx = x - d.cx, lz = z - d.cz;
  const n1 = N.fbm(lx * 0.045, lz * 0.045, 3), n2 = N.n2(lx * 0.21 + 7, lz * 0.21);
  const slope = 1 - ny;
  const h = s.h;
  let rock = smoothstep(0.17, 0.33, slope + n1 * 0.06);
  let sand = h < 0 ? 1 : smoothstep(1.7 + n1 * 0.8, 0.9 + n1 * 0.5, h) * (1 - rock * 0.8);
  let special = 0;
  if (d.biome === 'Desert') sand = Math.max(sand, (1 - rock) * smoothstep(0.1, 0.5, n1 + 0.6));
  if (d.idx === 0 && h > 1.5) {
    // Moss and low tropical growth cover the gentler ledges; steep faces remain exposed rock.
    rock = smoothstep(0.30, 0.65, slope + n1 * 0.16 - 0.06 * smoothstep(0.0, 0.5, n2));
  }
  if (d.biome === 'Mountain') special = smoothstep(d.peak * 0.5, d.peak * 0.6, h + n1 * 7) * (1 - rock * 0.55);
  if (d.biome === 'Frozen') special = (1 - rock) * smoothstep(0.6, 1.8, h);
  if (d.biome === 'Slime' || d.biome === 'Lava' || d.biome === 'Diamond') special = s.special * (d.biome === 'Lava' ? 1 : 1 - rock); // slime / prism pools only on flat ground, never painted on cliffs
  let grass = clamp(1 - rock - sand, 0, 1) * (1 - special);
  let r = 0, g = 0, b = 0;
  const add = (c: RGB, w: number) => { r += c[0] * w; g += c[1] * w; b += c[2] * w; };
  const gmix = clamp(0.5 + n1 * 0.9 + n2 * 0.15, 0, 1);
  const gc: RGB = [mix(P.grass[0], P.grass2[0], gmix), mix(P.grass[1], P.grass2[1], gmix), mix(P.grass[2], P.grass2[2], gmix)];
  const dryW = smoothstep(0.2, 0.6, N.n2(lx * 0.02 + 3, lz * 0.02)) * 0.45;
  const g2: RGB = [mix(gc[0], P.dry[0], dryW), mix(gc[1], P.dry[1], dryW), mix(gc[2], P.dry[2], dryW)];
  // strata bands on rock
  const band = (0.5 + 0.5 * Math.sin(h * 1.7 + n1 * 3.0)) * 0.35;
  const rk: RGB = [mix(P.rock[0], P.rock2[0], band * s.strata), mix(P.rock[1], P.rock2[1], band * s.strata), mix(P.rock[2], P.rock2[2], band * s.strata)];
  const wetW = h < 0 ? 1 : smoothstep(0.7, 0.1, h);
  const rocky = Math.max(smoothstep(-0.05, 0.35, N.fbm(lx * 0.06 + 11, lz * 0.06, 3)) * smoothstep(-7, -11, h), h < 0 ? smoothstep(0.34, 0.44, shelfN(d, x, z)) * smoothstep(-1.2, -2.0, h) * 0.9 : 0);
  const ud: RGB = [mix(P.under[0], P.rock2[0] * 0.75, rocky), mix(P.under[1], P.rock2[1] * 0.8, rocky), mix(P.under[2], P.rock2[2] * 0.8, rocky)];
  const sc: RGB = h < 0 ? ud : [mix(P.sand[0], P.wet[0], wetW), mix(P.sand[1], P.wet[1], wetW), mix(P.sand[2], P.wet[2], wetW)];
  const tw = rock + sand + grass + special || 1;
  add(rk, rock / tw); add(sc, sand / tw); add(g2, grass / tw); add(P.special, special / tw);
  // underwater: darken with depth, seagrass patches in the shallows
  if (h < 0) {
    const sg = smoothstep(0.15, 0.4, N.n2(lx * 0.05, lz * 0.05 + 2)) * smoothstep(-6.5, -8, h) * smoothstep(-16, -12, h);
    r = mix(r, 0.05, sg * 0.35); g = mix(g, 0.12, sg * 0.35); b = mix(b, 0.04, sg * 0.35);
    const k = Math.exp(h * 0.035);
    r *= k; g *= k; b *= k;
  }
  const v = 0.9 + n2 * 0.08 + n1 * 0.06;
  col[ci] = r * v; col[ci + 1] = g * v; col[ci + 2] = b * v;
  mat[mi] = Math.round(rock / tw * 255); mat[mi + 1] = Math.round(grass / tw * 255); mat[mi + 2] = Math.round(sand / tw * 255); mat[mi + 3] = Math.round(special / tw * 255);
}

// ---------------------------------------------------------------- props
export type PropKind =
  | 'pine' | 'snowpine' | 'oak' | 'palm' | 'cactus' | 'slimetree' | 'deadtree' | 'crystaltree'
  | 'rock' | 'boulder' | 'obsidian' | 'icespike' | 'crystal' | 'slimepod' | 'bush' | 'grass' | 'flower' | 'shell'
  | 'kelp' | 'seagrass' | 'coral' | 'coralfan' | 'brain' | 'floatrock' | 'mushroom';
export const PROP_KINDS: PropKind[] = ['pine', 'snowpine', 'oak', 'palm', 'cactus', 'slimetree', 'deadtree', 'crystaltree', 'rock', 'boulder', 'obsidian', 'icespike', 'crystal', 'slimepod', 'bush', 'grass', 'flower', 'shell', 'kelp', 'seagrass', 'coral', 'coralfan', 'brain', 'floatrock', 'mushroom'];

interface Rule { kind: PropKind; cell: number; p: number; hMin: number; hMax: number; slopeMax: number; slopeMin?: number; forest?: number; s0: number; s1: number; tMin?: number; landOnly?: boolean }
function rules(d: IslandDef): Rule[] {
  const under: Rule[] = [
    // SHALLOWS ARE BARE SAND: all sea life starts at REEF_DEPTH (6 m); kelp deeper still so it never reaches the surface
    { kind: 'kelp', cell: 2.4, p: 0.8, hMin: -38, hMax: -10, slopeMax: 0.7, forest: -0.02, s0: 0.8, s1: 1.3 },
    { kind: 'seagrass', cell: 1.5, p: 0.6, hMin: -14, hMax: -6.5, slopeMax: 0.4, forest: -0.1, s0: 0.7, s1: 1.4 },
    { kind: 'coral', cell: 2.2, p: 0.6, hMin: -18, hMax: -6, slopeMax: 0.7, s0: 0.6, s1: 1.4 },
    { kind: 'coralfan', cell: 3.2, p: 0.55, hMin: -20, hMax: -7, slopeMax: 0.7, s0: 0.7, s1: 1.5 },
    { kind: 'brain', cell: 3.4, p: 0.5, hMin: -18, hMax: -6, slopeMax: 0.5, s0: 0.5, s1: 1.3 },
    { kind: 'rock', cell: 4.5, p: 0.45, hMin: -34, hMax: -8, slopeMax: 0.95, s0: 0.9, s1: 3.2 },
    // boulders and small rocky islets scattered in the water around the coast
    { kind: 'boulder', cell: 11, p: 0.5, hMin: -5.5, hMax: -0.4, slopeMax: 0.9, s0: 0.9, s1: 3.4 },
  ];
  const beach: Rule[] = [
    { kind: 'shell', cell: 4.5, p: 0.35, hMin: 0.15, hMax: 1.6, slopeMax: 0.25, s0: 0.8, s1: 1.3, landOnly: true },
    { kind: 'rock', cell: 9, p: 0.3, hMin: 0.2, hMax: 200, slopeMax: 0.8, s0: 0.6, s1: 1.6, landOnly: true },
    { kind: 'boulder', cell: 22, p: 0.4, hMin: 1, hMax: 200, slopeMax: 0.7, s0: 0.8, s1: 1.8, landOnly: true },
    // cliff dressing: big photoscanned boulders half-buried in steep faces break up the smooth heightfield walls
    { kind: 'boulder', cell: 9, p: 0.55, hMin: 2.5, hMax: 400, slopeMax: 3, slopeMin: 0.75, s0: 1.8, s1: 3.6, landOnly: true },
  ];
  const L = (k: PropKind, cell: number, p: number, o: Partial<Rule> = {}): Rule => ({ kind: k, cell, p, hMin: 1.6, hMax: 400, slopeMax: 0.32, s0: 0.8, s1: 1.25, landOnly: true, ...o });
  switch (d.biome) {
    case 'Mountain': return [...under, ...beach,
      L('pine', 3.4, 0.9, { hMin: 1.9, hMax: d.peak * 0.85, slopeMax: 0.8, s0: 0.65, s1: 1.45 }), L('snowpine', 3.6, 0.85, { hMin: featureParams(d).snowH - 1, slopeMax: 0.8, s0: 0.65, s1: 1.4 }), L('oak', 5.5, 0.75, { hMax: 22, slopeMax: 0.45, s0: 0.85, s1: 1.5 }), L('palm', 7, 0.6, { hMin: 0.9, hMax: 5, slopeMax: 0.4, s0: 0.95, s1: 1.4 }),
      L('bush', 2.8, 0.55, { forest: -0.3, slopeMax: 0.45 }), L('grass', 1.5, 0.85, { hMax: d.peak * 0.62 }), L('flower', 3, 0.3, { hMax: 25 }), L('crystal', 26, 0.55, { slopeMax: 0.6, s0: 0.8, s1: 1.6 })];
    case 'Frozen': return [...under, ...beach,
      L('snowpine', 3.6, 0.85, { slopeMax: 0.7, s0: 0.75, s1: 1.4 }), L('icespike', 11, 0.45, { slopeMax: 0.5, s0: 0.7, s1: 1.6 }),
      L('crystal', 24, 0.5, { slopeMax: 0.6 }), L('bush', 7, 0.3), L('boulder', 18, 0.4, { slopeMax: 0.7 })];
    case 'Desert': return [...under, ...beach,
      L('palm', 6, 0.7, { hMin: 0.6, hMax: 9, forest: 0.0, s0: 0.85, s1: 1.3 }), L('cactus', 7, 0.55, { hMin: 2, s0: 0.7, s1: 1.4 }),
      L('grass', 2.4, 0.4, { hMin: 1.2 }), L('bush', 11, 0.3), L('deadtree', 9, 0.6, { hMin: 2, slopeMax: 0.45, s0: 0.9, s1: 1.7 }), L('crystal', 30, 0.45, { slopeMax: 0.7 }), L('boulder', 20, 0.4, { slopeMax: 0.6 })];
    case 'Slime': return [...under, ...beach,
      L('slimetree', 4.2, 0.85, { forest: -0.4, slopeMax: 0.5, s0: 0.95, s1: 1.6 }), L('palm', 5.5, 0.7, { hMin: 0.7, hMax: 90, slopeMax: 0.5, s0: 1.0, s1: 1.45 }), L('slimepod', 9, 0.5), L('mushroom', 7, 0.35),
      L('bush', 3, 0.5), L('grass', 1.5, 0.8), L('flower', 4, 0.25), L('crystal', 22, 0.55, { slopeMax: 0.6 }),
      ...(d.idx === 0 ? [
        L('palm', 5.2, 0.72, { hMin: 1.2, hMax: 75, slopeMax: 0.85, s0: 0.95, s1: 1.5 }),
        L('oak', 4.8, 0.78, { hMin: 2.0, hMax: 75, slopeMax: 0.72, s0: 1.0, s1: 1.55 }),
        L('bush', 2.7, 0.60, { hMin: 1.7, hMax: 75, slopeMax: 1.05, s0: 1.2, s1: 2.0 }),
        L('grass', 2.0, 0.55, { hMin: 3, hMax: 75, slopeMax: 0.65 }),
      ] : [])];
    case 'Lava': return [...under, ...beach,
      L('deadtree', 5.5, 0.7, { slopeMax: 0.45, s0: 1.0, s1: 2.0 }), L('obsidian', 9, 0.5, { slopeMax: 0.6, s0: 0.6, s1: 1.6 }),
      L('crystal', 18, 0.55, { slopeMax: 0.6 }), L('grass', 3, 0.2), L('boulder', 15, 0.35, { slopeMax: 0.7 })];
    case 'Diamond': return [...under, ...beach,
      L('crystaltree', 4.8, 0.8, { forest: -0.35, slopeMax: 0.5, s0: 0.9, s1: 1.45 }), L('palm', 9, 0.35, { hMin: 0.7, hMax: 12, slopeMax: 0.5, s0: 1.0, s1: 1.4 }), L('crystal', 8, 0.55, { slopeMax: 0.6, s0: 0.7, s1: 1.8 }),
      L('grass', 1.6, 0.6), L('flower', 3, 0.45), L('bush', 4, 0.45)];
  }
}

const TREES = new Set<PropKind>(['pine', 'snowpine', 'oak', 'palm', 'slimetree', 'crystaltree', 'deadtree', 'cactus']);
/** Grove noise: patchy woodland with clearings (-1..1-ish). */
function groveN(d: IslandDef, x: number, z: number) { const lx = x - d.cx, lz = z - d.cz, s = d.seed % 97; return N.fbm(lx * 0.035 + s + 13, lz * 0.035 - s, 3) + 0.4 * N.n2(lx * 0.09 - s, lz * 0.09 + 5) * 0.5; }

/** Jittered-grid scatter. Returns per kind: Float32Array of [x,y,z,rotY,scale] */
export function scatter(d: IslandDef, toward?: { cx: number; cz: number }): Partial<Record<PropKind, Float32Array>> {
  const clearA = toward ? Math.atan2(toward.cz - d.cz, toward.cx - d.cx) : 0;
  const out: Partial<Record<PropKind, number[]>> = {};
  const rnd = mulberry32(d.seed * 31 + 7);
  const B = d.bound - 6;
  const sm: Sample = { h: 0, sd: 0, t: 0, special: 0, strata: 0 };
  const e = 0.9;
  for (const r of rules(d)) {
    const arr = (out[r.kind] ||= []);
    for (let gz = -B; gz < B; gz += r.cell) for (let gx = -B; gx < B; gx += r.cell) {
      if (rnd() > r.p) continue;
      const x = d.cx + gx + rnd() * r.cell, z = d.cz + gz + rnd() * r.cell;
      const s = sampleIsland(d, x, z, sm);
      if (r.landOnly && s.sd < 0) continue;
      if (toward && r.kind === 'boulder' && s.sd < 0) { let da = Math.abs(Math.atan2(z - d.cz, x - d.cx) - clearA); if (da > Math.PI) da = 2 * Math.PI - da; if (da < 0.75) continue; }
      const h = s.h;
      if (h < r.hMin || h > r.hMax) continue;
      if (d.biome === 'Slime' && s.special > 0.3 && r.landOnly) continue;
      if (d.biome === 'Lava' && (s.special > 0.2 || lavaMask(d, x, z) > 0.02) && r.landOnly) continue;
      if ((d.biome === 'Mountain' || d.biome === 'Frozen') && r.kind === 'pine' && s.h > featureParams(d).snowH - 1) continue;
      const isTree = TREES.has(r.kind), isUnder = r.kind === 'bush' && r.landOnly;
      if (r.forest !== undefined && !isTree) {
        if (forestN(d, x, z) < r.forest) continue;
      }
      const sd = s.sd;
      const hx = sampleIsland(d, x + e, z, sm).h, hz = sampleIsland(d, x, z + e, sm).h;
      const slope = Math.hypot(hx - h, hz - h) / e;
      if (slope > r.slopeMax * 2.2) continue;
      if (r.slopeMin !== undefined && slope < r.slopeMin) continue;
      let rot = rnd() * Math.PI * 2, sc = r.s0 + rnd() * (r.s1 - r.s0);
      if (isTree || isUnder) {
        // ecology: groves + clearings, denser in sheltered hollows / near water, sparse on ridges and steep ground,
        // none on corridors (walkable routes) or bare rock
        const lx = x - d.cx, lz = z - d.cz;
        if (trailW(d, lx, lz) > (isTree ? 0.8 : 0.9)) continue;
        const grove = groveN(d, x, z);
        const g = 4.5; // hollow test: mean of 4 neighbours above us = sheltered valley
        const nb = (sampleIsland(d, x + g, z, sm).h + sampleIsland(d, x - g, z, sm).h + sampleIsland(d, x, z + g, sm).h + sampleIsland(d, x, z - g, sm).h) * 0.25;
        const hollow = clamp((nb - h) / 2.5, -1, 1);
        const water = 1 - smoothstep(4, 28, sd);
        const high = smoothstep(0.45, 0.85, h / Math.max(8, d.peak));
        let dens: number;
        if (r.kind === 'palm') dens = Math.max((1 - smoothstep(12, 24, sd)) * (0.45 + 0.55 * smoothstep(-0.1, 0.3, grove)), d.biome === 'Diamond' ? 0 : 0.55 * smoothstep(-0.25, 0.15, grove + hollow * 0.3));
        else if (isUnder) dens = 0.25 + 0.75 * (smoothstep(-0.15, 0.1, grove) * (1 - smoothstep(0.3, 0.55, grove)) + smoothstep(0.1, 0.4, grove) * 0.5);
        else dens = (0.3 + 0.7 * smoothstep(-0.35, 0.05, grove + hollow * 0.3 + water * 0.15)) * (1 - 0.4 * high);
        dens *= 1 - smoothstep(0.55, 1.4, slope);
        if (rnd() > dens) continue;
        if (isTree) {
          // big trees at grove centres, saplings at the edges; palms lean seaward
          sc *= 0.72 + 0.45 * smoothstep(-0.05, 0.5, grove) + (rnd() - 0.5) * 0.25;
          if (r.kind === 'palm') rot = Math.atan2(lx, lz) + (rnd() - 0.5) * 0.9 + 100; // >50 = lean encoded (props)
        }
      }
      arr.push(x, h, z, rot, sc);
    }
  }
  if (d.extra === 'Floating Rocks') {
    const arr = (out.floatrock ||= []);
    const n = 2 + Math.floor(d.R / 60);
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, rr = d.R * (0.3 + rnd() * 0.9);
      const x = d.cx + Math.cos(a) * rr, z = d.cz + Math.sin(a) * rr;
      const h = Math.max(0, islandHeight(d, x, z));
      arr.push(x, h + 10 + rnd() * 14, z, rnd() * 6.28, 0.8 + rnd() * 1.2);
    }
  }
  const res: Partial<Record<PropKind, Float32Array>> = {};
  for (const k in out) res[k as PropKind] = new Float32Array(out[k as PropKind]!);
  return res;
}

/** Highest coastal cliff edge: used for waterfalls / slime falls / lava falls. */
export function findFallSite(d: IslandDef): { x: number; z: number; top: number; dirX: number; dirZ: number } | null {
  let best: any = null;
  const sm: Sample = { h: 0, sd: 0, t: 0, special: 0, strata: 0 };
  for (let a = 0; a < 360; a += 3) {
    const ax = Math.cos(a * Math.PI / 180), az = Math.sin(a * Math.PI / 180);
    // march inward from outside to find coast
    let prev = -1;
    for (let r = d.bound; r > 5; r -= 1.5) {
      const x = d.cx + ax * r, z = d.cz + az * r;
      const s = sampleIsland(d, x, z, sm);
      if (s.h > 0.5 && prev <= 0.5) {
        // height a few metres inland
        const xi = d.cx + ax * (r - 5), zi = d.cz + az * (r - 5);
        const hi = islandHeight(d, xi, zi);
        if (hi > 7 && (!best || hi > best.top)) best = { x: xi, z: zi, top: hi, dirX: ax, dirZ: az };
        break;
      }
      prev = s.h;
    }
  }
  return best;
}
