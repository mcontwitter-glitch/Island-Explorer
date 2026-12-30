// Visual rebuild layers, applied cumulatively (?L=n shows layers 1..n; default all). Used for before/after reviews.
// 1 detailed models + LOD/impostor budget, 2 PBR surfaces everywhere, 3 storm sky + sky lighting,
// 4 layered storm sea, 5 warm campfire light, 6 rain, splashes, wet surfaces, mist, bloom and grade.
export const MAX_LAYER = 6;
export const LAYER = (() => {
  const v = new URLSearchParams(location.search).get('L');
  if (v === null || v === '') return MAX_LAYER;
  const n = Math.round(+v);
  return Number.isFinite(n) ? Math.max(0, Math.min(MAX_LAYER, n)) : MAX_LAYER;
})();
/** weather: clear (default, per-island theme lighting) or storm (layers 3 storm sky, 4 storm sea, 6 rain/mist/grade).
 *  ?weather=storm|clear (or ?storm) overrides the saved choice; the on-screen ☀️/⛈️ button switches it. */
const WQ = new URLSearchParams(location.search);
let savedW: string | null = null; try { savedW = localStorage.getItem('multisea-weather'); } catch { /* private mode */ }
export const STORM = (WQ.get('weather') ?? (WQ.has('storm') ? 'storm' : null) ?? savedW ?? 'clear') === 'storm';
const STORM_ONLY = [3, 4, 6];
export function setWeather(storm: boolean) {
  try { localStorage.setItem('multisea-weather', storm ? 'storm' : 'clear'); } catch { /* ignore */ }
  const u = new URL(location.href);
  try { localStorage.removeItem('multisea-booting'); } catch { /* ignore */ }
  u.searchParams.set('weather', storm ? 'storm' : 'clear'); u.searchParams.delete('storm'); location.replace(u.toString());
}
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
/** WebGL context-loss fallback: each loss on this device steps down one level (saved), so the next load is lighter
 *  instead of looping. 1 = Low quality, no storm extras; 2 = also no post-processing/shadows and a lower pixel ratio.
 *  Tapping the GFX quality button clears it. */
export const SAFE_KEY = 'multisea-safe';
export const SAFE_LEVEL = Math.max(0, Math.min(2, Math.round(+(lsGet(SAFE_KEY) || 0)) || 0));
const QP = new URLSearchParams(location.search);
const TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const Q0 = SAFE_LEVEL > 0 ? 'low' : (QP.get('q') || lsGet('multisea-quality') || (TOUCH ? 'low' : 'high'));
/** phones / Low: only the cheap storm layers (3 sky, 4 sea uniforms, 6 rain at a low count). Layer 1 (13 extra scanned
 *  GLBs + textures), 2 (triplanar detail injected into every material: +3 samplers and 9 fetches per pixel, every program
 *  recompiled) and 5 (a point light added to every lit program) are what pushed phones over. ?L=n bypasses this for review. */
export const PHONE_LITE = Q0 === 'low' && !QP.has('L');
const LITE_OK = SAFE_LEVEL >= 1 ? [] : [3, 4, 6];
export const on = (n: number) => LAYER >= n && (STORM || !STORM_ONLY.includes(n)) && (!PHONE_LITE || LITE_OK.includes(n));
