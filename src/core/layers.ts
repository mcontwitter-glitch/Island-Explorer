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
export const on = (n: number) => LAYER >= n && (STORM || !STORM_ONLY.includes(n));
export function setWeather(storm: boolean) {
  try { localStorage.setItem('multisea-weather', storm ? 'storm' : 'clear'); } catch { /* ignore */ }
  const u = new URL(location.href); u.searchParams.set('weather', storm ? 'storm' : 'clear'); u.searchParams.delete('storm'); location.replace(u.toString());
}
