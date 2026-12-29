// v6 review shots (adds a character close-up; PORT env picks the dev server) framed like the island references + one zoomed-out view per island theme.
// node scripts/v5-shots.mjs [prefix] [quality] [only]   (dev server on :5181)
import { chromium } from 'playwright';
const [prefix = 'v6', Q = 'high', only = ''] = process.argv.slice(2);
const W = +(process.env.W || 960), H = +(process.env.H || 540);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || /context|WebGL|GL_/i.test(m.text())) errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
const t0 = Date.now();
await page.goto('http://127.0.0.1:' + (process.env.PORT || 5181) + '/?autostart&q=' + Q, { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 400000 });
console.log('load', Date.now() - t0, 'ms');
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { document.getElementById('hud').hidden = true; });
const stats = () => ev(() => { const g = window.__game, i = g.debug.info(); let tris = 0; g.scene.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry; const n = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3; tris += n * (o.isInstancedMesh ? o.count : 1); }); return { sceneTris: Math.round(tris), rendererTris: i.tris, calls: i.calls }; });
// helpers evaluated in page
await ev(() => {
  const g = window.__game;
  window.__sunA = () => { const L = g.env.sun; const sp = L.position.clone().sub(L.target.position); return Math.atan2(sp.z, sp.x); };
  window.__coast = (d, a) => { let r = 4; while (r < d.bound && g.debug.ground(d.cx + Math.cos(a) * r, d.cz + Math.sin(a) * r) > -0.1) r += 1; return r; };
  window.__visit = (d) => { let best = null; for (let a = 0; a < 6.28; a += 0.3) { const r = window.__coast(d, a) - 6; const x = d.cx + Math.cos(a) * r, z = d.cz + Math.sin(a) * r; const h = g.debug.ground(x, z); if (h > 0.6 && (!best || h < best[1])) best = [a, h, x, z]; } if (best) g.debug.teleport(best[2], best[1] + 0.4, best[3]); else g.debug.teleport(d.cx, g.debug.ground(d.cx, d.cz) + 0.4, d.cz); };
});
const views = {
  // like ref 1: low over the water, island + its reflection, sun from the side/behind
  lowwater: () => ev(() => { const g = window.__game, d = g.debug.defs()[0]; const a = window.__sunA() + 0.9; const r = window.__coast(d, a); const D = r + d.R * 0.9 + 60; g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); g.debug.freeCam([d.cx + Math.cos(a) * D, 4.5, d.cz + Math.sin(a) * D], [d.cx + Math.cos(a) * r * 0.2, (d.peak || d.R * 0.4) * 0.32, d.cz + Math.sin(a) * r * 0.2]); }),
  // like ref 2: elevated three-quarter view
  aerial: () => ev(() => { const g = window.__game, d = g.debug.defs()[0]; const a = window.__sunA() + 0.7; const D = d.R * 1.55 + 40; g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); g.debug.freeCam([d.cx + Math.cos(a) * D, d.R * 0.42 + 30, d.cz + Math.sin(a) * D], [d.cx, 6, d.cz]); }),
  // like ref 3: grassy hillside looking out over a cove
  hillside: () => ev(() => { const g = window.__game, d = g.debug.defs()[0]; let best = null; for (let a = 0; a < 6.28; a += 0.2) { const r = window.__coast(d, a); for (const back of [14, 20, 28, 36]) { const x = d.cx + Math.cos(a) * (r - back), z = d.cz + Math.sin(a) * (r - back); const h = g.debug.ground(x, z); if (h > 5 && h < 22) { const s = Math.abs(g.debug.ground(x + 2, z) - h) + Math.abs(g.debug.ground(x, z + 2) - h); if (!best || s < best[0]) best = [s, a, x, z, h, r]; } } } const [, a, x, z, h, r] = best; g.debug.teleport(x, h + 0.4, z); g.debug.freeCam([x - Math.cos(a) * 2, h + 3.2, z - Math.sin(a) * 2], [d.cx + Math.cos(a + 0.35) * (r + 40), 0, d.cz + Math.sin(a + 0.35) * (r + 40)]); }),
  // like ref 4: ground level inside the palm / broadleaf forest, looking along the slope
  forest: () => ev(() => { const g = window.__game, d = g.debug.defs()[0]; const a = Math.atan2(g.spawn.z - d.cz, g.spawn.x - d.cx); const r = Math.hypot(g.spawn.x - d.cx, g.spawn.z - d.cz); const x = d.cx + Math.cos(a) * (r - 16), z = d.cz + Math.sin(a) * (r - 16); const h = g.debug.ground(x, z); g.debug.teleport(x, h + 0.4, z); g.debug.freeCam([x + Math.cos(a) * 5, h + 1.7, z + Math.sin(a) * 5], [x - Math.cos(a + 0.4) * 30, h + 5, z - Math.sin(a + 0.4) * 30]); }),
  underwater: () => ev(() => { const g = window.__game, d = g.debug.defs()[0]; const a = window.__sunA() + 2.2; const r = window.__coast(d, a) + 30; const x = d.cx + Math.cos(a) * r, z = d.cz + Math.sin(a) * r; const h = g.debug.ground(x, z); g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); g.debug.freeCam([x, h + 3.5, z], [x + Math.cos(a + 1.2) * 30, h + 0.5, z + Math.sin(a + 1.2) * 30]); }),
};
views['tropic-hillside'] = () => ev(() => { const g = window.__game, defs = g.debug.defs(); const d = defs.filter(x => x.biome === 'Mountain' && x.idx > 0).sort((p, q) => q.R - p.R)[0]; window.__visit(d); let best = null; for (let a = 0; a < 6.28; a += 0.15) { const r = window.__coast(d, a); for (const back of [12, 18, 26, 34]) { const x = d.cx + Math.cos(a) * (r - back), z = d.cz + Math.sin(a) * (r - back); const h = g.debug.ground(x, z); if (h > 5 && h < 20) { const sl = Math.abs(g.debug.ground(x + 2, z) - h) + Math.abs(g.debug.ground(x, z + 2) - h); if (!best || sl < best[0]) best = [sl, a, x, z, h, r]; } } } const [, a, x, z, h, r] = best; g.debug.teleport(x, h + 0.4, z); g.debug.freeCam([x - Math.cos(a) * 2, h + 3.2, z - Math.sin(a) * 2], [d.cx + Math.cos(a + 0.35) * (r + 40), 0, d.cz + Math.sin(a + 0.35) * (r + 40)]); return d.name; });
views['tropic-forest'] = () => ev(() => { const g = window.__game, defs = g.debug.defs(); const d = defs.filter(x => x.biome === 'Mountain' && x.idx > 0).sort((p, q) => q.R - p.R)[0]; let best = null; for (let a = 0; a < 6.28; a += 0.2) { const r = window.__coast(d, a); const x = d.cx + Math.cos(a) * (r - 22), z = d.cz + Math.sin(a) * (r - 22); const h = g.debug.ground(x, z); if (h > 2 && h < 12 && (!best || h < best[4])) best = [0, a, x, z, h]; } const [, a, x, z, h] = best; g.debug.teleport(x, h + 0.4, z); g.debug.freeCam([x + Math.cos(a) * 4, h + 1.7, z + Math.sin(a) * 4], [x - Math.cos(a + 0.5) * 30, h + 6, z - Math.sin(a + 0.5) * 30]); return d.name; });
// ground level from the sunlit beach: forest edge, cliffs and the canopy (beach sand carries no trees, so the view stays clear)
const beach = (off, look) => ev(([off, look]) => { const g = window.__game, d = g.debug.defs()[0]; let best = null; for (let k = -6; k <= 6; k++) { const a = window.__sunA() + off + k * 0.08; const r = window.__coast(d, a); for (const back of [3, 5, 7]) { const x = d.cx + Math.cos(a) * (r - back), z = d.cz + Math.sin(a) * (r - back); const h = g.debug.ground(x, z); if (h > 0.3 && h < 1.5) { const sc = Math.abs(k) + back * 0.3; if (!best || sc < best[0]) best = [sc, a, x, z, h, r]; } } } const [, a, x, z, h] = best; g.debug.teleport(x + Math.cos(a) * 2, h + 0.4, z + Math.sin(a) * 2); const la = a + Math.PI + look; g.debug.freeCam([x, h + 1.7, z], [x + Math.cos(la) * 40, h + 9, z + Math.sin(la) * 40]); return [a.toFixed(2), h.toFixed(2)]; }, [off, look]);
// standing in the shallows just off the sunlit shore, looking up the beach into the forest and crags
const shore = (off, side) => ev(([off, side]) => { const g = window.__game, d = g.debug.defs()[0]; const a = window.__sunA() + off; const r = window.__coast(d, a); g.debug.teleport(d.cx + Math.cos(a) * (r - 4), Math.max(0.5, g.debug.ground(d.cx + Math.cos(a) * (r - 4), d.cz + Math.sin(a) * (r - 4))) + 0.4, d.cz + Math.sin(a) * (r - 4)); const x = d.cx + Math.cos(a) * (r + 9), z = d.cz + Math.sin(a) * (r + 9); const la = a + Math.PI + side; g.debug.freeCam([x, 2.1, z], [x + Math.cos(la) * 60, 11, z + Math.sin(la) * 60]); return a.toFixed(2); }, [off, side]);
views['beach-forest'] = () => shore(0.35, 0.1);
views['beach-cove'] = () => shore(1.0, 0.55);
views['character'] = async () => { await beach(0.45, 0); await page.waitForTimeout(2500); return ev(() => { const g = window.__game, pl = g.player.root, p = pl.position.clone(); let best = null; for (let k = 0; k < 24; k++) { const a = window.__sunA() + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.26; const cx = p.x + Math.cos(a) * 2.4, cz = p.z + Math.sin(a) * 2.4; let ok = true; for (let t = 0.2; t <= 1.05; t += 0.1) { const gx = p.x + Math.cos(a) * 2.4 * t, gz = p.z + Math.sin(a) * 2.4 * t; if (g.debug.ground(gx, gz) > p.y + 0.55) { ok = false; break; } } if (ok) { best = [a, cx, cz]; break; } } const [a, cx, cz] = best || [window.__sunA(), p.x + 2.4, p.z]; const yaw = Math.atan2(cx - p.x, cz - p.z); g.debug.freeCam([cx, p.y + 1.1, cz], [p.x, p.y + 0.75, p.z]); pl.rotation.y = yaw; clearInterval(window.__charHold); window.__charHold = setInterval(() => { pl.rotation.y = yaw; }, 16); return [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1), !!best]; }); };
const themes = ['Mountain', 'Frozen', 'Desert', 'Slime', 'Lava', 'Diamond'];
for (const b of themes) views['theme-' + b.toLowerCase()] = () => ev((b) => { const g = window.__game; const defs = g.debug.defs(); const d = defs.filter(x => x.biome === b).sort((p, q) => q.R - p.R)[b === 'Mountain' ? 1 : 0] || defs.find(x => x.biome === b); window.__visit(d); const a = window.__sunA() + 0.75; const D = d.R * 1.8 + 50; g.debug.freeCam([d.cx + Math.cos(a) * D, d.R * 0.55 + 30, d.cz + Math.sin(a) * D], [d.cx, (d.peak || d.R * 0.4) * 0.2, d.cz]); return d.name; }, b);
if (process.env.RAW) { await views.lowwater(); await page.waitForTimeout(15000);
  const bis = await ev(() => { const g = window.__game, r = g.renderer, gl = r.getContext(); r.setRenderTarget(null);
    const px = () => { r.render(g.scene, g.camera); const p = new Uint8Array(4); gl.readPixels(gl.drawingBufferWidth >> 1, Math.floor(gl.drawingBufferHeight * 0.8), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return Array.from(p).join(',') + ' e' + gl.getError(); };
    const out = { base: px(), cam: g.camera.matrixWorld.elements.map(v => +v.toFixed(2)).join(' ') };
    for (const o of g.scene.children) { const v = o.visible; o.visible = false; out['-' + (o.name || o.type)] = px(); o.visible = v; }
    return out; });
  console.log('bisect', JSON.stringify(bis));
  const info = await ev(() => { const g = window.__game; const THREE_ = g.camera.position.constructor; const r = g.renderer; r.setRenderTarget(null); r.render(g.scene, g.camera); const gl = r.getContext(); const px = new Uint8Array(4 * 9); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const out = []; for (const [fx, fy] of [[0.5, 0.9], [0.5, 0.5], [0.5, 0.2]]) { const p = new Uint8Array(4); gl.readPixels(Math.floor(w * fx), Math.floor(h * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); out.push(Array.from(p)); } return out; });
  console.log('raw pixels', JSON.stringify(info)); await page.screenshot({ path: 'preview/v5dbg-raw.png' }); await browser.close(); process.exit(0); }
for (const [name, fn] of Object.entries(views)) {
  if (only && !only.split(',').includes(name)) continue;
  const r = await fn(); if (r) console.log(name, r);
  await page.waitForTimeout(+(process.env.WAIT || 14000));
  if (process.env.DBG) console.log('dbg', JSON.stringify(await ev(() => { const g = window.__game; const c = g.camera; const gl = g.renderer.getContext(); return { lost: gl.isContextLost(), cam: c.position.toArray().map(v => +v.toFixed(1)), near: c.near, far: c.far, under: g.env.underwater, fps: window.__fps() }; })));
  // swiftshader occasionally hands back an empty (black) frame right after big scene changes: retry
  for (let k = 0; k < 4; k++) { const buf = await page.screenshot({ path: 'preview/' + prefix + '-' + name + '.png', timeout: 300000 }); if (buf.length > 40000) break; console.log(name, 'black frame, retry'); await page.waitForTimeout(25000); }
  if (process.env.BREAK) console.log('BREAK', JSON.stringify(await ev(() => { const g = window.__game, m = {}; g.scene.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; const geo = o.geometry; const n = (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3) * (o.isInstancedMesh ? o.count : 1); const k = o.name.replace(/[-0-9]+$/, '') || 'anon'; m[k] = (m[k] || 0) + n; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + ':' + Math.round(v / 1000) + 'k'); })));
  console.log(name, JSON.stringify(await stats()), Math.round((Date.now() - t0) / 1000) + 's');
}
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 10)));
await browser.close();
