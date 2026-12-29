import { chromium } from 'playwright';
const [port, out] = process.argv.slice(2);
const W = +(process.env.W || 720), H = +(process.env.H || 540);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
await page.goto('http://127.0.0.1:' + port + '/?autostart&q=' + (process.env.Q || 'high'), { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 400000 });
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { document.getElementById('hud').hidden = true; });
// open sunlit beach on the home island (beach sand carries no trees), camera seaward on the sun side
const r = await ev(() => { const g = window.__game, d = g.debug.defs()[0], G = g.debug.ground;
  const L = g.env.sun; const sp = L.position.clone().sub(L.target.position); const sa = Math.atan2(sp.z, sp.x);
  const coast = (a) => { let r = 4; while (r < d.bound && G(d.cx + Math.cos(a) * r, d.cz + Math.sin(a) * r) > -0.1) r += 1; return r; };
  let best = null;
  for (let k = -12; k <= 12; k++) { const a = sa + 0.3 + k * 0.08; const rc = coast(a); for (const back of [4, 6, 8, 10]) { const x = d.cx + Math.cos(a) * (rc - back), z = d.cz + Math.sin(a) * (rc - back); const h = G(x, z); if (h < 0.5 || h > 1.8) continue;
    let sl = 0; for (const [dx, dz] of [[2,0],[-2,0],[0,2],[0,-2]]) sl += Math.abs(G(x + dx, z + dz) - h);
    const sc = sl + Math.abs(k) * 0.05; if (!best || sc < best[0]) best = [sc, x, z, h, a]; } }
  const [, x, z, h, a] = best; g.debug.teleport(x, h + 0.3, z); return [x, z, h, a]; });
await page.waitForTimeout(4000);
const info = await ev(([x, z, h, sa]) => { const g = window.__game, pl = g.player.root; const p = new pl.position.constructor(); pl.getWorldPosition(p);
  const a = sa + 0.35; const cx = p.x + Math.cos(a) * 2.6, cz = p.z + Math.sin(a) * 2.6;
  g.debug.freeCam([cx, p.y + 1.0, cz], [p.x, p.y + 0.74, p.z]); const yaw = Math.atan2(cx - p.x, cz - p.z); pl.rotation.y = yaw;
  clearInterval(window.__h); window.__h = setInterval(() => { pl.rotation.y = yaw; }, 16);
  return { p: p.toArray().map(v => +v.toFixed(1)), st: g.debug.state().mode, ground: +h.toFixed(1) }; }, r);
console.log(JSON.stringify(info));
await page.waitForTimeout(+(process.env.WAIT || 12000));
await page.screenshot({ path: out, timeout: 300000 });
await browser.close();
