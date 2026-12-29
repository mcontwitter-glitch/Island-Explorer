// node scripts/v2-probe.mjs <quality> "<js returning JSON>" [waitMs]
import { chromium } from 'playwright';
const [Q = 'high', js = '1', wait = '3000'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
await page.goto('http://127.0.0.1:5181/?autostart&q=' + Q, { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
await page.waitForTimeout(+wait);
console.log(JSON.stringify(await page.evaluate(js)));
console.log('ERRORS', JSON.stringify(errors.slice(0, 8)));
await browser.close();
