// Rebuild review shots (one page): node scripts/rebuild-shots.mjs <outDir> [views]  (needs vite preview on PORT)
import { chromium } from 'playwright';
import fs from 'fs';
const [dir = 'preview/rebuild', viewsArg = 'cabin,structA,structB,coast,isle2,isle3,isle5,isle6'] = process.argv.slice(2);
const W = +(process.env.W || 800), H = +(process.env.H || 450), PORT = process.env.PORT || 5191;
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
const t0 = Date.now();
await page.goto('http://127.0.0.1:' + PORT + '/?autostart&q=high&weather=' + (process.env.WEATHER || 'clear') + (process.env.EXTRA || ''), { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 600000 });
console.log('loaded', Date.now() - t0, 'ms');
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { document.getElementById('hud').hidden = true; window.__dtMax = 0.05; });
const frames = async (n) => { const f0 = await ev(() => window.__game.renderer.info.render.frame); const end = Date.now() + 240000; while (Date.now() < end) { await page.waitForTimeout(250); const f = await ev(() => window.__game.renderer.info.render.frame); if (f - f0 >= n) return; } };
// place the other rebuilt structures near spawn (not recorded in the save)
await frames(4);
const placed = process.env.NOPLACE ? {} : await ev(() => {
  const g = window.__game, d = g.debug.defs()[0], sx = g.spawn.x, sz = g.spawn.z;
  const ox = sx - d.cx, oz = sz - d.cz, l = Math.hypot(ox, oz), ux = ox / l, uz = oz / l;
  const gnd = (x, z) => g.physics.groundAt(x, z, 200, g.collider);
  // treehouse: inland, to the side of the path
  const tx = sx - ux * 14 + uz * 10, tz = sz - uz * 14 - ux * 10; const ty = gnd(tx, tz) ?? g.spawn.y;
  g.placeStructure('treehouse', tx, ty, tz, Math.atan2(ux, uz), false);
  // dock + boat: walk seaward to the waterline
  let k = 0, wx = sx, wz = sz; for (; k < 160; k += 1) { wx = sx + ux * k; wz = sz + uz * k; const h = gnd(wx, wz); if (h !== null && h < -0.1) break; }
  const dock = g.placeStructure('dock', wx, 0.35, wz, Math.atan2(ux, uz), false);
  const bx = wx + ux * 9 + uz * 3.5, bz = wz + uz * 9 - ux * 3.5; g.placeStructure('boat', bx, 0, bz, Math.atan2(ux, uz) + 0.4, false);
  g.placeStructure('lamp', tx + uz * 4, (gnd(tx + uz * 4, tz - ux * 4) ?? ty), tz - ux * 4, 0, false);
  return { tx, ty, tz, wx, wz, bx, bz, ux, uz };
});
console.log('placed', JSON.stringify(placed));
for (const v of viewsArg.split(',')) {
  await ev(([v, P, ANG]) => { const process = { env: { ANG } };
    const g = window.__game; g.debug.freeCam(null); const d = g.debug.defs();
    const home = () => g.debug.teleport(g.spawn.x, g.spawn.y + 0.2, g.spawn.z);
    g.props.group.visible = !(v.startsWith('cabin') || v.startsWith('struct')); // structure close-ups: scatter vegetation hidden so the model is visible
    if (v === 'cabin') { const c = g.homeCabin; const a = c.rot + 0.55; home(); g.debug.freeCam([c.x + Math.sin(a) * 10, c.y + 3.0, c.z + Math.cos(a) * 10], [c.x, c.y + 1.4, c.z]); }
    else if (v === 'cabin2') { const c = g.homeCabin; const a = c.rot + Math.PI - 0.7; home(); g.debug.freeCam([c.x + Math.sin(a) * 9, c.y + 2.2, c.z + Math.cos(a) * 9], [c.x, c.y + 1.6, c.z]); }
    else if (v === 'structA') { home(); g.debug.freeCam([P.tx + P.ux * 11 + P.uz * 5, P.ty + 6.5, P.tz + P.uz * 11 - P.ux * 5], [P.tx, P.ty + 4, P.tz]); }
    else if (v === 'structT') { home(); g.debug.freeCam([P.tx + P.ux * 17 + P.uz * 8, P.ty + 8, P.tz + P.uz * 17 - P.ux * 8], [P.tx, P.ty + 7, P.tz]); }
    else if (v === 'boat') { home(); g.debug.freeCam([P.bx - P.uz * 7 + P.ux * 2, 2.2, P.bz + P.ux * 7 + P.uz * 2], [P.bx, 0.4, P.bz]); }
    else if (v === 'structB') { home(); g.debug.freeCam([P.wx - P.ux * 4 + P.uz * 11, 4.2, P.wz - P.uz * 4 - P.ux * 11], [P.wx + P.ux * 6, 0.3, P.wz + P.uz * 6]); }
    else if (v === 'coast') { const h = d[0]; const sx = g.spawn.x, sz = g.spawn.z; const ox = sx - h.cx, oz = sz - h.cz, l = Math.hypot(ox, oz); const ux = ox / l, uz = oz / l; home(); g.debug.freeCam([sx + ux * 38 + uz * 14, 7, sz + uz * 38 - ux * 14], [sx - ux * 10, 2.5, sz - uz * 10]); }
    else if (v.startsWith('B') || v.startsWith('C')) { const h = d.find(dd => dd.biome === v.slice(1) && dd.idx !== 0) || d[1]; const close = v[0] === 'C'; const ang = v.endsWith('Lava') ? +(process.env.ANG || 0.8) : 0.8; const r = h.bound * (close ? 0.8 : 1.05); const p = [h.cx + Math.cos(ang) * r, close ? h.peak * 0.75 + 12 : Math.max(30, h.R * 0.35), h.cz + Math.sin(ang) * r]; g.debug.teleport(p[0] * 0.9 + h.cx * 0.1, 3, p[2] * 0.9 + h.cz * 0.1); g.debug.freeCam(p, [h.cx, close ? h.peak * 0.45 : 10, h.cz]); }
    else if (v.startsWith('M')) { const h = d.find(dd => dd.biome === v.slice(1) && dd.idx !== 0) || d[1]; const ang = +(process.env.ANG || 0.8); const r = h.bound * 0.62; const p = [h.cx + Math.cos(ang) * r, h.peak * 0.8 + 22, h.cz + Math.sin(ang) * r]; g.debug.teleport(p[0] * 0.9 + h.cx * 0.1, 3, p[2] * 0.9 + h.cz * 0.1); g.debug.freeCam(p, [h.cx, h.peak * 0.4, h.cz]); }
    else if (v.startsWith('isle')) { const k = +v.slice(4); const h = d[k]; const ang = 0.8; const r = h.bound * 1.05; const p = [h.cx + Math.cos(ang) * r, Math.max(30, h.R * 0.35), h.cz + Math.sin(ang) * r]; g.debug.teleport(p[0] * 0.9 + h.cx * 0.1, 3, p[2] * 0.9 + h.cz * 0.1); g.debug.freeCam(p, [h.cx, 10, h.cz]); }
  }, [v, placed, process.env.ANG || '0.8']);
  await frames(v.startsWith('isle') || v.startsWith('B') || v.startsWith('C') || v.startsWith('M') ? 14 : 8);
  const file = dir + '/' + (process.env.TAG || '') + v + '.png';
  await page.screenshot({ path: file, timeout: 300000 });
  const info = await ev(() => { const i = window.__game.debug.info(); const lv = []; window.__game.scene.traverse(o => { if (o.name && o.name.startsWith('lava-')) lv.push(o.name + ':' + o.children.map(c => c.geometry?.index ? c.geometry.index.count / 3 : (c.geometry?.attributes?.position?.count || 0)).join('/')); }); return { lava: lv.join(' '), tris: i.tris, calls: i.calls, biome: window.__game.debug.defs().find(dd => Math.hypot(dd.cx - window.__game.camera.position.x, dd.cz - window.__game.camera.position.z) < dd.bound * 1.5)?.biome }; });
  console.log(v, file, JSON.stringify(info), 'errors so far', errors.length);
}
console.log('errors', errors.length, errors.slice(0, 5).join(' | '));
await browser.close();
