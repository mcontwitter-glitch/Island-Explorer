import * as THREE from 'three';
import './style.css';
import { readQuality, setGfx } from './core/quality';
import { installAtmosphere } from './core/fog';
import { sunDirection } from './world/env';
import { Post } from './core/post';
import { on } from './core/layers';
import { Game } from './game/game';

installAtmosphere(sunDirection());

const canvas = document.getElementById('game') as HTMLCanvasElement;
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const quality = readQuality(params, touch);
setGfx(quality);
const usePost = params.get('post') !== '0';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !usePost, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'ultra' ? 2 : quality === 'high' ? 1.25 : 1));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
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
  let o = document.getElementById('ctxlost');
  if (!o) { o = document.createElement('div'); o.id = 'ctxlost'; o.innerHTML = '<div>Graphics paused by the device</div><button>↻ Resume</button>'; document.body.appendChild(o); o.querySelector('button')!.addEventListener('click', () => location.reload()); }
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
