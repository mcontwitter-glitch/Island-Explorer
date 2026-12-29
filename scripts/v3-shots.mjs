// v3 photoreal review shots (same views as v2, sharks picked in open water away from kelp)
// Visual review shots + scene stats: node scripts/v2-shots.mjs [prefix] [quality] [only]
// Needs the dev server on :5181. Writes preview/<prefix>-*.png and prints triangle counts / fps per view.
import { chromium } from 'playwright';
const [prefix = 'v3', Q = 'high', only = ''] = process.argv.slice(2);
const W = +(process.env.W || 1280), H = +(process.env.H || 720);
const URL_ = process.env.URL || 'http://127.0.0.1:5181/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
const t0 = Date.now();
await page.goto(URL_ + '?autostart&q=' + Q, { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
console.log('load', Date.now() - t0, 'ms');
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { document.getElementById('hud').hidden = true; });
const stats = () => ev(() => {
  const g = window.__game; let tris = 0, meshes = 0;
  const cam = g.camera; const fr = new (cam.constructor.prototype.constructor === undefined ? Object : Object)();
  g.scene.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry; const n = geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0); tris += n * (o.isInstancedMesh ? o.count : 1); meshes++; });
  const i = g.debug.info();
  return { sceneTris: Math.round(tris), meshes, rendererTris: i.tris, calls: i.calls, fps: +(window.__fps()).toFixed(2) };
});
const views = {
  aerial: async () => { await ev(() => { const g = window.__game, d = g.debug.defs()[0]; g.debug.freeCam([d.cx + d.R * 1.5, d.R * 0.55 + 40, d.cz + d.R * 1.7], [d.cx, 4, d.cz]); }); return 9000; },
  'island-closeup': async () => { await ev(() => { const g = window.__game; g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); }); await page.waitForTimeout(2500); await ev(() => { const g = window.__game, d = g.debug.defs()[0]; const [x, y, z] = g.debug.state().pos; const ax = d.cx - x, az = d.cz - z, l = Math.hypot(ax, az); const ux = ax / l, uz = az / l; g.debug.freeCam([x - ux * 4.5 + uz * 1.5, y + 1.8, z - uz * 4.5 - ux * 1.5], [x + ux * 2, y + 1.2, z + uz * 2]); g.facing = Math.atan2(-ux, -uz); }); return 9000; },
  shoreline: async () => { await ev(() => { const g = window.__game, d = g.debug.defs()[0]; const L = g.env.sun; const sp = L.position.clone().sub(L.target.position); const sh = Math.hypot(sp.x, sp.z) || 1; const sx0 = sp.x / sh, sz0 = sp.z / sh; const a0 = Math.atan2(sz0, sx0) + 0.6; const ux = Math.cos(a0), uz = Math.sin(a0); let r = 5; while (r < d.R * 3 && g.debug.ground(d.cx + ux * r, d.cz + uz * r) > -0.2) r += 0.5; const sx = d.cx + ux * r, sz = d.cz + uz * r; g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); g.debug.freeCam([sx + ux * 24 + uz * 8, 5.5, sz + uz * 24 - ux * 8], [sx - ux * 10, 0.8, sz - uz * 10]); }); return 9000; },
  structures: async () => {
    const r = await ev(() => {
      const g = window.__game, d = g.defs[0]; g.debug.give(400); const out = {};
      for (const type of ['home', 'treehouse', 'dock', 'boat']) {
        let ok = false;
        for (let k = 0; k < 40 && !ok; k++) {
          const a0 = Math.atan2(g.spawn.x - d.cx, g.spawn.z - d.cz) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.12;
          const dx = Math.sin(a0), dz = Math.cos(a0);
          let r = 0; while (r < 600 && g.debug.ground(d.cx + dx * r, d.cz + dz * r) > (type === 'dock' ? 0.5 : -0.35)) r += 0.5;
          const back = type === 'home' ? 8 + k % 3 * 3 : type === 'treehouse' ? 16 + k % 4 * 4 : type === 'dock' ? 0.6 : 0;
          const x = d.cx + dx * (r - back), z = d.cz + dz * (r - back);
          g.debug.teleport(x, Math.max(g.debug.ground(x, z), -0.3) + 0.3, z);
          g.debug.setFacing(type === 'home' || type === 'treehouse' ? Math.atan2(-dx, -dz) + Math.PI : Math.atan2(-dx, -dz));
          g.updatePlayerOnly?.();
          const e = g.debug.evalPlacement(type);
          if (e.ok) { g.commitBuild(type, e); ok = true; out[type] = [e.x, e.y, e.z]; }
        }
        if (!ok) out[type] = 'failed';
      }
      g.building = false; return out;
    });
    console.log('placed', JSON.stringify(r));
    await ev((r) => { const g = window.__game, d = g.defs[0]; const pts = Object.values(r).filter(v => Array.isArray(v)); const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length, a[2] + p[2] / pts.length], [0, 0, 0]); const ox = c[0] - d.cx, oz = c[2] - d.cz, l = Math.hypot(ox, oz); g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); const spread = Math.max(...pts.map(p => Math.hypot(p[0] - c[0], p[2] - c[2]))); const D = spread * 1.25 + 14; g.debug.freeCam([c[0] + ox / l * D - oz / l * D * 0.35, c[1] + D * 0.42, c[2] + oz / l * D + ox / l * D * 0.35], [c[0], c[1] + 1, c[2]]); }, r);
    return 10000;
  },
  'underwater-shark': async () => { const n = await ev(() => { const g = window.__game; const s = (() => { const all = g.debug.sharks().filter(s => s.island === 0 && /Great/.test(s.name)); const kelp = []; g.scene.traverse(o => { if (o.isInstancedMesh && /^kelp/.test(o.name)) kelp.push(o); }); const m = new g.camera.matrix.constructor(); const cnt = (p) => { let n = 0; for (const k of kelp) for (let i = 0; i < k.count; i++) { k.getMatrixAt(i, m); const e = m.elements; if (e[0] === 0 && e[1] === 0) continue; const dx = e[12] - p[0], dz = e[14] - p[2]; if (dx * dx + dz * dz < 196) n++; } return n; }; const c = all.length ? all : g.debug.sharks(); return c.map(s => [s, cnt(s.pos)]).sort((a, b) => a[1] - b[1])[0][0]; })(); g.debug.freeCam(null); g.debug.teleport(s.pos[0], s.pos[1] + 60, s.pos[2]); g.debug.followShark(s.name, 12, 5, 1.6); window.__lastShark = s.name; return s.name; }); console.log('shark', n); return 9000; },
  'shark-closeup': async () => { await ev(() => { const g = window.__game; const s = { name: window.__lastShark }; g.debug.followShark(s.name, 4.6, 2.4, 0.4); }); return 6000; },
};
for (const [name, fn] of Object.entries(views)) {
  if (only && !only.split(',').includes(name)) continue;
  const wait = await fn();
  await page.waitForTimeout(wait);
  await page.screenshot({ path: 'preview/' + prefix + '-' + name + '.png', timeout: 240000 });
  if (process.env.BREAK) console.log('BREAK', JSON.stringify(await ev(() => { const g = window.__game, m = {}; g.scene.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry; const n = (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3) * (o.isInstancedMesh ? o.count : 1); const k = o.name.replace(/[-0-9]+$/, '') || 'anon'; m[k] = (m[k] || 0) + n; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ':' + Math.round(v / 1000) + 'k'); })));
  console.log(name, JSON.stringify(await stats()));
}
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 10)));
await browser.close();
