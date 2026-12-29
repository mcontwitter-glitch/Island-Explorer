// node scripts/ground-shots.mjs <port> <out.png>   env: Q=high GROUND=1|0 W H
// Home-island beach close-up: Lil Foot at the end of a trail of prints walking up from the waterline.
import { chromium } from 'playwright';
const [port, out] = process.argv.slice(2);
const W = +(process.env.W || 1100), H = +(process.env.H || 680);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
await page.goto('http://127.0.0.1:' + port + '/?autostart&q=' + (process.env.Q || 'high') + (process.env.GROUND === '0' ? '&ground=0' : ''), { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 500000 });
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { document.getElementById('hud').hidden = true; });
const spot = await ev(() => { const g = window.__game, d = g.debug.defs()[0], G = g.debug.ground;
  const L = g.env.sun; const sp = L.position.clone().sub(L.target.position); const sa = Math.atan2(sp.z, sp.x);
  const coast = (a) => { let r = 4; while (r < d.bound && G(d.cx + Math.cos(a) * r, d.cz + Math.sin(a) * r) > -0.1) r += 0.5; return r; };
  let best = null;
  for (let k = -14; k <= 14; k++) { const a = sa + 0.3 + k * 0.07; const rc = coast(a); const x = d.cx + Math.cos(a) * (rc - 8), z = d.cz + Math.sin(a) * (rc - 8); const h = G(x, z);
    if (h < 0.9 || h > 2.4) continue; let sl = 0; for (let s = 1; s <= 9; s++) { const xx = d.cx + Math.cos(a) * (rc - s), zz = d.cz + Math.sin(a) * (rc - s); sl += Math.abs(G(xx + 1, zz) - G(xx - 1, zz)) + Math.abs(G(xx, zz + 1) - G(xx, zz - 1)); }
    const sc = sl + Math.abs(k) * 0.03; if (!best || sc < best[0]) best = [sc, x, z, h, a, rc]; }
  const [, x, z, h, a, rc] = best; g.debug.teleport(x, h + 0.3, z); return { x, z, h, a, rc }; });
await page.waitForTimeout(3000);
const info = await ev((s) => { const g = window.__game, pl = g.player.root;
  // trail: from the swash zone up the beach to Lil Foot (walking inland, i.e. toward the island centre)
  const ix = -Math.cos(s.a), iz = -Math.sin(s.a); const yaw = Math.atan2(ix, iz);
  const sx = s.x - ix * 6.4, sz = s.z - iz * 6.4; let side = 1, n = 0;
  if (g.ground) for (let d = 0; d < 6.0; d += 0.6) { const wob = Math.sin(d * 0.9) * 0.12; g.ground.stampAt(sx + ix * d + iz * wob, sz + iz * d - ix * wob, yaw, side, 1); side = -side; n++; }
  g.facing = yaw; const p = new pl.position.constructor(); pl.getWorldPosition(p);
  // camera: low, to the side and ahead, looking back down the trail toward the sea
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  const cx = sx + ix * 0.8 + rx * 1.7, cz = sz + iz * 0.8 + rz * 1.7; const cy = Math.max(g.debug.ground(cx, cz), 0.2) + 1.75;
  g.debug.freeCam([cx, cy, cz], [p.x - ix * 2.0, p.y - 0.1, p.z - iz * 2.0]);
  clearInterval(window.__h); window.__h = setInterval(() => { pl.rotation.y = yaw; }, 16);
  return { n, p: p.toArray().map(v => +v.toFixed(1)), ground: !!g.ground, stamps: g.ground ? g.ground.stamps : 0 }; }, spot);
console.log(JSON.stringify({ spot, info }));
await page.waitForTimeout(+(process.env.WAIT || 15000));
await page.screenshot({ path: out, timeout: 400000 });
console.log(errs.slice(0, 5).join('\n'));
await browser.close();
