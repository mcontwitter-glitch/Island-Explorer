// Emulated-phone smoke test: node scripts/phone-check.mjs <url> <out-prefix>
import { chromium } from 'playwright';
import fs from 'fs';
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.__noPointerLock = true; window.__noAutoReload = true; });
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
const pick = await page.evaluate(() => document.getElementById('qpick')?.innerText || null);
await page.waitForFunction(() => {
  const start = document.getElementById('startbtn');
  return !document.getElementById('loading') || (start && !start.hidden) || document.getElementById('loadlabel')?.textContent.startsWith('Failed to start');
}, null, { timeout: 900000, polling: 500 });
const failure = await page.evaluate(() => {
  const label = document.getElementById('loadlabel')?.textContent || '';
  return label.startsWith('Failed to start') ? label : null;
});
if (failure) throw new Error(failure);
if (await page.locator('#startbtn').isVisible()) await page.locator('#startbtn').tap({ timeout: 120000, noWaitAfter: true });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 900000 });
const loadMs = Date.now() - t0;
await page.waitForTimeout(15000);
const stats = await page.evaluate(() => {
  const g = window.__game, r = g.renderer, gl = r.getContext();
  r.info.reset(); (window.__post || null);
  const tex = new Set(); let texPx = 0;
  g.scene.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const k in m) { const t = m[k]; if (t && t.isTexture && !tex.has(t)) { tex.add(t); const im = t.image; if (im && im.width) texPx += im.width * im.height * (im.depth || 1); } } });
  return { quality: g.quality, pixelRatio: r.getPixelRatio(), drawBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], memory: { ...r.info.memory }, programs: r.info.programs?.length, lights: (() => { let n = 0; g.scene.traverse(o => { if (o.isLight) n++; }); return n; })(), sceneTextures: tex.size, sceneTextureMPx: +(texPx / 1e6).toFixed(1), contextLost: gl.isContextLost(), ctxLostEvents: window.__ctxLost || 0, maxTexUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, storage: { q: localStorage.getItem('multisea-quality'), safe: localStorage.getItem('multisea-safe'), boot: localStorage.getItem('multisea-booting') } };
});
// one frame's draw stats
const frame = await page.evaluate(() => new Promise(res => { const r = window.__game.renderer; r.info.reset(); requestAnimationFrame(() => requestAnimationFrame(() => res({ calls: r.info.render.calls, triangles: r.info.render.triangles }))); }));
fs.writeFileSync(out + '.json', JSON.stringify({ url, loadMs, pick, stats, frame, errors }, null, 1));
await page.screenshot({ path: out + '.png', timeout: 240000 }).catch(e => console.log('screenshot failed', e.message.slice(0, 80)));
console.log(JSON.stringify({ loadMs, pick, stats, frame, errors: errors.slice(0, 5) }));
await browser.close();
