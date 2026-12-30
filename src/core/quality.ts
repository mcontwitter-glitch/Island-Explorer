// Graphics quality tiers. Low = phones / weak laptops, High = default, Ultra = desktop GPUs.
export type Quality = 'low' | 'high' | 'ultra';
export const QUALITIES: Quality[] = ['low', 'high', 'ultra'];
export const QUALITY_LABEL: Record<Quality, string> = { low: 'Low', high: 'High', ultra: 'Ultra' };
export function readQuality(params: URLSearchParams, touch: boolean): Quality {
  let saved: string | null = null; try { saved = localStorage.getItem('multisea-quality'); } catch { /* ignore */ }
  const q = (params.get('q') || saved || (touch ? 'low' : 'high')) as Quality;
  return QUALITIES.includes(q) ? q : 'high';
}
/** pick a quality directly (an intentional reload must not be mistaken for a crashed load): saves it, clears the context-loss safe mode, and reloads WITHOUT any ?q= in the URL
 *  (a ?q= param must never trap later choices) */
export function chooseQuality(q: Quality) {
  try { localStorage.setItem('multisea-quality', q); localStorage.removeItem('multisea-safe'); localStorage.removeItem('multisea-booting'); } catch { /* ignore */ }
  const u = new URL(location.href); u.searchParams.delete('q'); location.replace(u.toString());
}
/** numeric tier: 0 low, 1 high, 2 ultra */
export const tier = (q: Quality) => QUALITIES.indexOf(q);
/** set once at boot so geometry builders can read it without plumbing */
export const GFX = { q: 'high' as Quality, t: 1 };
export function setGfx(q: Quality) { GFX.q = q; GFX.t = tier(q); }
