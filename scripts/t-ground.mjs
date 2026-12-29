// Smoke test: walking on the home island leaves footprints (real keyboard input). node scripts/t-ground.mjs [url]
import { chromium } from 'playwright';
const URL_ = process.argv[2] || 'http://127.0.0.1:5191/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
await page.addInitScript(() => { window.__noPointerLock = true; window.__dtMax = 0.12; localStorage.removeItem('multisea-islands-save-v1'); });
await page.goto(URL_ + '?autostart&q=' + (process.env.Q || 'low'), { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
const s0 = await page.evaluate(() => ({ stamps: window.__game.ground?.stamps ?? -1, pos: window.__game.debug.state().pos }));
await page.keyboard.down('KeyW'); await page.waitForTimeout(+(process.env.MS || 60000)); await page.keyboard.up('KeyW');
const s1 = await page.evaluate(() => ({ stamps: window.__game.ground?.stamps ?? -1, pos: window.__game.debug.state().pos, mode: window.__game.debug.state().mode, fps: window.__fps() }));
const moved = Math.hypot(s1.pos[0] - s0.pos[0], s1.pos[2] - s0.pos[2]);
console.log(JSON.stringify({ s0, s1, moved: +moved.toFixed(2), ok: s1.stamps > s0.stamps && moved > 0.5, errors }));
await browser.close();
