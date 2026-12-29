// Storm rebuild review shots: node scripts/storm-shots.mjs <outPrefix> <layers list e.g. 0,1,2> [quality] [views]
// Loads the game once per layer setting (?L=n), captures fixed camera views + render stats.
import { chromium } from 'playwright';
import fs from 'fs';
const [prefix = 'preview/storm/x', layersArg = '0', Q = 'high', viewsArg = 'start,cabin,coast,isle2,isle4'] = process.argv.slice(2);
const W = +(process.env.W || 800), H = +(process.env.H || 450), PORT = process.env.PORT || 5191;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const out = {};
fs.mkdirSync(prefix.replace(/\/[^/]*$/, ''), { recursive: true });
for (const L of layersArg.split(',')) {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
  const t0 = Date.now();
  await page.goto('http://127.0.0.1:' + PORT + '/?autostart&q=' + Q + '&L=' + L + (process.env.EXTRA || ''), { waitUntil: 'load' });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 600000 });
  const loadMs = Date.now() - t0;
  const ev = (f, a) => page.evaluate(f, a);
  await ev(() => { document.getElementById('hud').hidden = true; window.__dtMax = 0.05; });
  const frames = async (n) => { const f0 = await ev(() => window.__game.renderer.info.render.frame); const end = Date.now() + 240000; while (Date.now() < end) { await page.waitForTimeout(250); const f = await ev(() => window.__game.renderer.info.render.frame); if (f - f0 >= n) return; } };
  const stats = () => ev(() => { const g = window.__game, i = g.debug.info(); let tris = 0; const by = {}, cnt = {}; g.scene.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry; const n = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3; const k = n * (o.isInstancedMesh ? o.count : 1); tris += k; const key = (o.name || o.parent?.name || o.type) + (o.castShadow ? '*' : ''); by[key] = (by[key] || 0) + k; cnt[key] = (cnt[key] || 0) + 1; }); const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ':' + Math.round(v / 1000) + 'k/' + cnt[k]); return { sceneTris: Math.round(tris), rendererTris: i.tris, calls: i.calls, meshes: Object.values(cnt).reduce((a, b) => a + b, 0), top }; });
  const res = { loadMs, views: {} };
  for (const v of viewsArg.split(',')) {
    await ev((v) => {
      const g = window.__game; g.debug.freeCam(null);
      const d = g.debug.defs();
      if (v === 'start') { g.debug.teleport(g.spawn.x, g.spawn.y + 0.2, g.spawn.z); g.camYaw = g.startingCamYaw; g.camPitch = 0.32; g.camDist = 6.5; g.camLookInit = false; g.facing = g.startingCamYaw - Math.PI; }
      else if (v === 'fire' || v === 'sea') {
        const h = d[0]; const sx = g.spawn.x, sz = g.spawn.z; const ox = sx - h.cx, oz = sz - h.cz, l = Math.hypot(ox, oz); const ux = ox / l, uz = oz / l;
        g.debug.teleport(sx, g.spawn.y + 0.2, sz); g.camYaw = g.startingCamYaw; g.facing = g.startingCamYaw - Math.PI;
        if (v === 'sea') g.debug.freeCam([sx + ux * 14, Math.max(g.spawn.y, 1) + 5, sz + uz * 14], [sx + ux * 120 + uz * 30, -6, sz + uz * 120 - ux * 30]);
        else { const f = g.campSpot || g.spawn; const c = g.homeCabin || { x: sx + 5, z: sz }; const dx = f.x - c.x, dz = f.z - c.z, dl = Math.hypot(dx, dz) || 1; g.debug.freeCam([f.x + dx / dl * 4.6 - dz / dl * 1.2, f.y + 2.0, f.z + dz / dl * 4.6 + dx / dl * 1.2], [f.x - dx / dl * 1.5, f.y + 0.5, f.z - dz / dl * 1.5]); }
      }
      else if (v === 'cabin') { const c = g.homeCabin; const a = c.rot + 0.55; const p = [c.x + Math.sin(a) * 11, c.y + 3.2, c.z + Math.cos(a) * 11]; g.debug.teleport(g.spawn.x, g.spawn.y + 0.2, g.spawn.z); g.debug.freeCam(p, [c.x, c.y + 1.4, c.z]); }
      else if (v === 'coast') { const h = d[0]; const sx = g.spawn.x, sz = g.spawn.z; const ox = sx - h.cx, oz = sz - h.cz, l = Math.hypot(ox, oz); const ux = ox / l, uz = oz / l; g.debug.teleport(sx, g.spawn.y + 0.2, sz); g.debug.freeCam([sx + ux * 38 + uz * 14, 7, sz + uz * 38 - ux * 14], [sx - ux * 10, 2.5, sz - uz * 10]); }
      else if (v.startsWith('isle')) { const k = +v.slice(4); const h = d[k]; const ang = 0.8; const r = h.bound * 1.05; g.debug.teleport(g.spawn.x, g.spawn.y + 0.2, g.spawn.z); const p = [h.cx + Math.cos(ang) * r, Math.max(30, h.R * 0.35), h.cz + Math.sin(ang) * r]; g.debug.teleport(p[0] * 0.9 + h.cx * 0.1, 3, p[2] * 0.9 + h.cz * 0.1); g.debug.freeCam(p, [h.cx, 10, h.cz]); }
    }, v);
    await frames(v === 'start' ? 6 : 10);
    const s = await stats();
    const file = prefix + '-L' + L + '-' + v + '.png';
    await page.screenshot({ path: file, timeout: 300000 });
    res.views[v] = s;
    console.log('L' + L, v, JSON.stringify(s));
  }
  res.errors = errors.slice(0, 8);
  res.fps = await ev(() => window.__fps ? window.__fps() : -1);
  out['L' + L] = res;
  console.log('L' + L, 'load', loadMs, 'ms', 'errors', errors.length, errors.slice(0, 3).join(' | '));
  await page.close();
}
fs.writeFileSync(prefix + '-stats.json', JSON.stringify(out, null, 1));
await browser.close();
