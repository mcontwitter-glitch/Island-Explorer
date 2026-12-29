// Persistent Playwright driver: node scripts/storm-driver.mjs ; write node-side async code to /tmp/drv/cmd.js
// (has page, ev, frames, shot, load); result JSON goes to /tmp/drv/out.txt
import { chromium } from 'playwright';
import fs from 'fs';
const D = '/tmp/drv'; fs.mkdirSync(D, { recursive: true });
const W = +(process.env.W || 800), H = +(process.env.H || 450);
const launch = () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
let browser = await launch();
let page; let errors = [];
const ev = (f, a) => page.evaluate(f, a);
async function load(url) {
  if (page) await page.close().catch(() => {});
  if (!browser.isConnected()) browser = await launch();
  page = await browser.newPage({ viewport: { width: W, height: H } }); errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 400)); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !document.getElementById('loading') || /Failed/.test(document.getElementById('loadlabel')?.textContent || ''), null, { timeout: 600000 });
  await ev(() => { const h = document.getElementById('hud'); if (h) h.hidden = true; window.__dtMax = 0.05; });
  return Date.now() - t0;
}
const frames = async (n) => { const f0 = await ev(() => window.__game.renderer.info.render.frame); const end = Date.now() + 300000; while (Date.now() < end) { await page.waitForTimeout(200); const f = await ev(() => window.__game.renderer.info.render.frame); if (f - f0 >= n) return f - f0; } return -1; };
const shot = (p) => page.screenshot({ path: p, timeout: 300000 });
fs.writeFileSync(D + '/ready', '1');
while (true) {
  if (fs.existsSync(D + '/cmd.js')) {
    const code = fs.readFileSync(D + '/cmd.js', 'utf8'); fs.unlinkSync(D + '/cmd.js');
    let out;
    try { const fn = new Function('page', 'ev', 'frames', 'shot', 'load', 'errors', 'return (async () => {' + code + '})()'); out = await fn(page, ev, frames, shot, load, errors); }
    catch (e) { out = { error: String(e && e.stack || e).slice(0, 2000) }; }
    const id = (code.match(/^\/\/ ID:(\S+)/) || [])[1] || '';
    fs.writeFileSync(D + '/out.tmp', id + '\n' + JSON.stringify(out, null, 1)); fs.renameSync(D + '/out.tmp', D + '/out.txt');
  }
  await new Promise(r => setTimeout(r, 300));
}
