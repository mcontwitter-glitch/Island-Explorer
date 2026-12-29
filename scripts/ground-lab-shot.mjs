// node scripts/ground-lab-shot.mjs <port> <out.png> [query]
import { chromium } from 'playwright';
const [port, out, qs = 'view=sheet'] = process.argv.slice(2);
const W = +(process.env.W || 1280), H = +(process.env.H || 800);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 1500)); }); page.on('pageerror', e => errs.push('pageerror ' + e.message));
await page.goto('http://127.0.0.1:' + port + '/ground-lab.html?' + qs, { waitUntil: 'load' });
await page.waitForFunction(() => (window.__frames || 0) > 2, null, { timeout: 300000 }).catch(e => errs.push('timeout'));
await page.screenshot({ path: out, timeout: 300000 });
console.log(errs.slice(0, 6).join('\n'));
await browser.close();
