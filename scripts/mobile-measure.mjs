// Mobile load measurement: phone viewport + touch + mobile UA + throttled network (CDP).
// node scripts/mobile-measure.mjs <url> <tag>   -> preview/mobile-<tag>-*.png + JSON on stdout
import { chromium } from 'playwright';
const [url, tag = 'x'] = process.argv.slice(2);
const NET = { offline: false, latency: 70, downloadThroughput: 12e6 / 8, uploadThroughput: 3e6 / 8 }; // ~12 Mbps 4G
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', NET); await cdp.send('Performance.enable');
let bytes = 0, reqs = 0; const big = {}; const urls = {};
cdp.on('Network.responseReceived', e => { urls[e.requestId] = e.response.url; });
cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; reqs++; const u = (urls[e.requestId] || '').split('/').slice(-2).join('/'); if (e.encodedDataLength > 300000) big[u] = +(e.encodedDataLength / 1e6).toFixed(2); });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await page.addInitScript(() => { window.__lt = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: true }); } catch {} localStorage.removeItem('multisea-islands-save-v1'); window.__noPointerLock = true; });
const t0 = Date.now();
await page.goto(url, { waitUntil: 'commit' });
let firstPaintShot = false, ready = false, label = '';
const labels = [];
while (Date.now() - t0 < 600000) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => ({ label: document.getElementById('loadlabel')?.textContent || '', bar: document.getElementById('loadbar')?.style.width || '', btn: !!document.getElementById('startbtn') && !document.getElementById('startbtn').hidden, gone: !document.getElementById('loading') })).catch(() => null);
  if (!s) continue;
  if (s.label !== label) { label = s.label; labels.push([((Date.now() - t0) / 1000).toFixed(1), s.label, s.bar]); }
  if (!firstPaintShot && Date.now() - t0 > 6000) { firstPaintShot = true; await page.screenshot({ path: 'preview/mobile-' + tag + '-loading.png' }); }
  if (s.btn || s.gone) { ready = true; break; }
}
const tReady = (Date.now() - t0) / 1000, bytesReady = bytes, reqsReady = reqs;
await page.screenshot({ path: 'preview/mobile-' + tag + '-ready.png' });
const lt = await page.evaluate(() => window.__lt);
const pm = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
// play
const tp = Date.now();
await page.tap('#startbtn').catch(() => page.click('#startbtn').catch(() => {}));
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 120000 }).catch(() => {});
const tPlay = (Date.now() - tp) / 1000;
await page.waitForTimeout(12000);
await page.screenshot({ path: 'preview/mobile-' + tag + '-hud.png', timeout: 300000 });
const fps = await page.evaluate(() => window.__fps?.() ?? null);
const pm2 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
await page.setViewportSize({ width: 844, height: 390 });
await page.waitForTimeout(6000);
await page.screenshot({ path: 'preview/mobile-' + tag + '-hud-landscape.png', timeout: 300000 });
const out = { tag, ready, tReadyS: +tReady.toFixed(1), MBbeforePlay: +(bytesReady / 1e6).toFixed(2), requestsBeforePlay: reqsReady, MBtotal: +(bytes / 1e6).toFixed(2),
  longTasks: { count: lt.length, totalS: +(lt.reduce((a, b) => a + b, 0) / 1000).toFixed(1), maxS: +(Math.max(0, ...lt) / 1000).toFixed(1) },
  heapMBready: +(pm.JSHeapUsedSize / 1e6).toFixed(0), heapMBplaying: +(pm2.JSHeapUsedSize / 1e6).toFixed(0), tapToPlayS: +tPlay.toFixed(1), fps, big, labels, errs: errs.slice(0, 5) };
console.log(JSON.stringify(out, null, 1));
await browser.close();
