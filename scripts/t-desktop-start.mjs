// Desktop start check (no throttling): game loads on High, plays, no errors. node scripts/t-desktop-start.mjs <url>
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
const reqs = []; page.on('response', r => reqs.push(r.url()));
const t0 = Date.now();
await page.goto(process.argv[2] + '?autostart&q=high', { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 400000 });
await page.waitForTimeout(5000);
const st = await page.evaluate(() => ({ mode: window.__game.debug.state().mode, frames: window.__fps() }));
console.log(JSON.stringify({ secs: (Date.now() - t0) / 1000, st, mobileAssets: reqs.filter(u => u.includes('/assets/m/')).length, fullAssets: reqs.filter(u => /\/assets\/(models|lilfoot|hdri)\//.test(u)).length, errs }));
await browser.close();
