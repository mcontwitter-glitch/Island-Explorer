// v3 close-ups: shark 3/4 front in open water (no kelp) + in-game King Lil Foot front view for the comparison sheet
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => { window.__noPointerLock = true; localStorage.removeItem('multisea-islands-save-v1'); });
await page.goto('http://127.0.0.1:5181/?autostart&q=high', { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
const ev = (f, a) => page.evaluate(f, a);
await ev(() => { document.getElementById('hud').hidden = true; });
const only = process.argv[2] || 'shark,lilfoot';
if (only.includes('lilfoot')) {
  await ev(() => { const g = window.__game; g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z); });
  await page.waitForTimeout(3000);
  await ev(() => { const g = window.__game; const [x, y, z] = g.debug.state().pos; const d = g.debug.defs()[0]; const ax = d.cx - x, az = d.cz - z, l = Math.hypot(ax, az); const ux = ax / l, uz = az / l; g.facing = Math.atan2(ux, uz); g.debug.setFacing?.(Math.atan2(ux, uz)); g.debug.freeCam([x - ux * 2.4 + uz * 0.6, y + 1.05, z - uz * 2.4 - ux * 0.6], [x, y + 0.75, z]); });
  await page.waitForTimeout(7000);
  await page.screenshot({ path: 'preview/v3-lilfoot-ingame.png', timeout: 240000 });
}
if (only.includes('shark')) {
  const info = await ev(() => {
    const g = window.__game, d = g.debug.defs()[0];
    const sh = g.sharks.sharks.find(s => s.home.idx === 0 && /Great/.test(s.name)) || g.sharks.sharks[0];
    let r = d.R; const ang = 2.2; let x = 0, z = 0;
    for (; r < d.R * 6; r += 4) { x = d.cx + Math.cos(ang) * r; z = d.cz + Math.sin(ang) * r; if (g.debug.ground(x, z) < -44) break; }
    g.debug.teleport(g.spawn.x, g.spawn.y + 0.3, g.spawn.z);
    sh.pos.set(x, -9, z); sh.speedK = 0.04; sh.state = 'patrol';
    window.__sh = sh; return { name: sh.name, ground: g.debug.ground(x, z) };
  });
  console.log('shark', JSON.stringify(info));
  for (let k = 0; k < 3; k++) {
    await page.waitForTimeout(1500);
    await ev(() => { const g = window.__game, s = window.__sh; const L = 4.8; const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw); const sx = -fz, sz = fx;
      g.debug.freeCam([s.pos.x + fx * L * 0.62 + sx * L * 0.55, s.pos.y + 0.55, s.pos.z + fz * L * 0.62 + sz * L * 0.55], [s.pos.x - fx * 0.2, s.pos.y + 0.05, s.pos.z - fz * 0.2]); });
  }
  await page.waitForTimeout(2500);
  await ev(() => { const g = window.__game, s = window.__sh; const L = 4.8; const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw); const sx = -fz, sz = fx;
      g.debug.freeCam([s.pos.x + fx * L * 0.62 + sx * L * 0.55, s.pos.y + 0.55, s.pos.z + fz * L * 0.62 + sz * L * 0.55], [s.pos.x - fx * 0.2, s.pos.y + 0.05, s.pos.z - fz * 0.2]); });
  await page.screenshot({ path: 'preview/v3-shark-closeup.png', timeout: 240000 });
}
console.log('ERRORS', errors.length, JSON.stringify(errors.slice(0, 5)));
await browser.close();
