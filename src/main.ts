import * as THREE from 'three';
import './style.css';
import { readQuality, setGfx, chooseQuality, QUALITY_LABEL, Quality } from './core/quality';
import { installAtmosphere } from './core/fog';
import { sunDirection } from './world/env';
import { Post } from './core/post';
import { on, SAFE_LEVEL, SAFE_KEY } from './core/layers';
import { Game } from './game/game';

installAtmosphere(sunDirection());

const canvas = document.getElementById('game') as HTMLCanvasElement;
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const quality = SAFE_LEVEL > 0 ? 'low' : readQuality(params, touch);
setGfx(quality);
// crashed-load detection: a flag set while booting and cleared once the game has run for a few seconds; if it is
// still set on the next load (the tab died mid-load), treat it like a context loss and come up on Low
const BOOT_KEY = 'multisea-booting';
try { if (localStorage.getItem(BOOT_KEY) && SAFE_LEVEL === 0 && !params.has('q')) { localStorage.setItem(SAFE_KEY, '1'); localStorage.setItem('multisea-quality', 'low'); localStorage.removeItem(BOOT_KEY); location.reload(); } else localStorage.setItem(BOOT_KEY, '1'); } catch { /* ignore */ }
setTimeout(() => { try { localStorage.removeItem(BOOT_KEY); } catch { /* ignore */ } }, 120000); // fallback clear
// quality picker on the loading screen (Low / High, plus Ultra on desktop) so players can choose before anything heavy runs
{
  const pick = document.createElement('div'); pick.id = 'qpick';
  const opts: Quality[] = touch ? ['low', 'high'] : ['low', 'high', 'ultra'];
  pick.innerHTML = '<span>Graphics:</span>' + opts.map(o => `<button data-q="${o}" class="${o === quality ? 'on' : ''}">${QUALITY_LABEL[o]}${SAFE_LEVEL > 0 && o === 'low' ? ' (safe)' : ''}</button>`).join('');
  pick.addEventListener('click', (e) => { const q = (e.target as HTMLElement).dataset?.q as Quality | undefined; if (q && q !== quality) chooseQuality(q); });
  document.getElementById('loading')?.appendChild(pick);
}
const usePost = params.get('post') !== '0' && SAFE_LEVEL < 2;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !usePost, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, SAFE_LEVEL >= 2 ? 0.75 : quality === 'ultra' ? 2 : quality === 'high' ? 1.25 : 1));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = SAFE_LEVEL < 2;
// PCFSoftShadowMap was removed in three r18x: it is swapped for PCF on the first shadow render, after the async shader
// warm-up has already compiled every lit program for the old type, and the mismatched samplers then make those draws fail
// (GL_INVALID_OPERATION: terrain, trees and characters vanished at High/Ultra). Use PCF everywhere.
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = usePost ? THREE.NoToneMapping : THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;

const game = new Game(renderer, quality, canvas);
(window as any).__game = game;

let post: Post | null = null;
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  game.camera.aspect = innerWidth / innerHeight; game.camera.updateProjectionMatrix();
  post?.setSize(innerWidth, innerHeight);
  game.onResize();
}
window.addEventListener('resize', resize);

const bar = document.getElementById('loadbar')!, label = document.getElementById('loadlabel')!;
// progress only moves forward (no jumps back between phases)
let shown = 0;
const setProgress = (f: number, s: string) => { shown = Math.max(shown, f); bar.style.width = (shown * 100).toFixed(1) + '%'; label.textContent = s; };
// WebGL context loss (common on phones when backgrounded or low on memory): pause and offer a clean reload
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  // remember it so the next load comes up one step lighter (no reload loop), then reload on its own
  try { localStorage.setItem(SAFE_KEY, String(Math.min(2, SAFE_LEVEL + 1))); localStorage.setItem('multisea-quality', 'low'); } catch { /* ignore */ }
  (window as any).__ctxLost = ((window as any).__ctxLost || 0) + 1;
  let o = document.getElementById('ctxlost');
  if (!o) { o = document.createElement('div'); o.id = 'ctxlost'; o.innerHTML = '<div>Graphics paused by the device — reloading in a lighter mode…</div><button id="ctxlow">Switch to Low graphics</button><button id="ctxresume">↻ Resume</button>'; document.body.appendChild(o); o.querySelector('#ctxresume')!.addEventListener('click', () => location.reload()); o.querySelector('#ctxlow')!.addEventListener('click', () => chooseQuality('low')); }
  if (!(window as any).__noAutoReload) setTimeout(() => location.reload(), 2500);
}, false);
canvas.addEventListener('webglcontextrestored', () => location.reload(), false);
let frames = 0, fpsT = performance.now(), fps = 0;
(window as any).__fps = () => fps;
async function boot() {
  await game.init(setProgress);
  if (usePost) { post = new Post(renderer, game.scene, game.camera, quality); game.post = post; if (on(6)) post.setStorm(); }
  resize();
  // warm up shaders before showing the world; async (parallel compile where supported) so the page doesn't freeze
  setProgress(0.97, 'Preparing shaders…');
  await new Promise(r => setTimeout(r, 0));
  try { await renderer.compileAsync(game.scene, game.camera); } catch { renderer.compile(game.scene, game.camera); }
  setProgress(1, 'Ready');
  const start = () => {
    // render the first frame behind the loading screen, then fade it out (no flash of half-built scenery)
    game.update(0); game.renderReflections(); if (post) post.render(0); else renderer.render(game.scene, game.camera);
    const ld = document.getElementById('loading')!; ld.classList.add('fade'); setTimeout(() => ld.remove(), 450);
    setTimeout(() => { try { localStorage.removeItem(BOOT_KEY); } catch { /* ignore */ } }, 8000); // survived the load
    document.getElementById('hud')!.hidden = false;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
      renderer.info.reset();
      game.update(dt);
      game.renderReflections();
      if (post) post.render(dt); else renderer.render(game.scene, game.camera);
      frames++;
      if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  };
  if (params.has('autostart')) start();
  else {
    const b = document.getElementById('startbtn')!; b.hidden = false; label.textContent = touch ? 'Ready — tap to play' : 'Ready — click to play';
    b.addEventListener('click', start, { once: true });
  }
}
boot().catch((e) => { console.error(e); label.textContent = 'Failed to start: ' + (e?.message || e); });
