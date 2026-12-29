// node scripts/shark-turnaround.mjs <out.png> [query]  — renders shark-view.html (dev server on :5181)
import { chromium } from 'playwright';
const [out = 'preview/v4-shark-turnaround.png', qs = 'sp=0'] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 800 } });
const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
await page.goto('http://127.0.0.1:5181/shark-view.html?' + qs);
await page.waitForFunction(() => window.__done, null, { timeout: 180000 });
await page.screenshot({ path: out, timeout: 120000 });
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 3)).slice(0, 1500));
await browser.close();
