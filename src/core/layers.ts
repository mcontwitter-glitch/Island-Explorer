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
export const on = (n: number) => LAYER >= n;
