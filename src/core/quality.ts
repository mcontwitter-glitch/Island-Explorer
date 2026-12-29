// Graphics quality tiers. Low = phones / weak laptops, High = default, Ultra = desktop GPUs.
export type Quality = 'low' | 'high' | 'ultra';
export const QUALITIES: Quality[] = ['low', 'high', 'ultra'];
export const QUALITY_LABEL: Record<Quality, string> = { low: 'Low', high: 'High', ultra: 'Ultra' };
export function readQuality(params: URLSearchParams, touch: boolean): Quality {
  const q = (params.get('q') || localStorage.getItem('multisea-quality') || (touch ? 'low' : 'high')) as Quality;
  return QUALITIES.includes(q) ? q : 'high';
}
/** numeric tier: 0 low, 1 high, 2 ultra */
export const tier = (q: Quality) => QUALITIES.indexOf(q);
/** set once at boot so geometry builders can read it without plumbing */
export const GFX = { q: 'high' as Quality, t: 1 };
export function setGfx(q: Quality) { GFX.q = q; GFX.t = tier(q); }
