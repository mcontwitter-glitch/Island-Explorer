// Logic probe: runs JS steps in the page and prints results. node scripts/probe.mjs file.js
import { chromium } from 'playwright';
import fs from 'node:fs';
const steps = (await import(process.argv[2].startsWith('/') ? process.argv[2] : process.cwd() + '/' + process.argv[2])).default;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const W = +(process.env.W || 640), H = +(process.env.H || 360);
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errors = [];
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); else if (m.text().startsWith('LOG')) console.log(m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.clear(); });
await page.goto((process.env.URL || 'http://127.0.0.1:5181/') + '?autostart&q=' + (process.env.Q || 'low'), { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 240000 });
const ctx = { page, log: (...a) => console.log(...a), shot: (n) => page.screenshot({ path: 'preview/' + n + '.png' }) };
try { await steps(ctx); } catch (e) { console.log('STEP ERROR', e.message); }
console.log('ERRORS', JSON.stringify(errors.slice(0, 20)));
await browser.close();
