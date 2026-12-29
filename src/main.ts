import * as THREE from 'three';
import './style.css';
import { readQuality, setGfx } from './core/quality';
import { installAtmosphere } from './core/fog';
import { sunDirection } from './world/env';
import { Post } from './core/post';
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
renderer.shadowMap.type = quality === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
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
let frames = 0, fpsT = performance.now(), fps = 0;
(window as any).__fps = () => fps;
async function boot() {
  await game.init((f, s) => { bar.style.width = (f * 100).toFixed(0) + '%'; label.textContent = s; });
  if (usePost) { post = new Post(renderer, game.scene, game.camera, quality); game.post = post; }
  resize();
  // warm up shaders before showing the world
  renderer.compile(game.scene, game.camera);
  const start = () => {
    document.getElementById('loading')!.remove();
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
    const b = document.getElementById('startbtn')!; b.hidden = false; label.textContent = 'Ready — click to play';
    b.addEventListener('click', start, { once: true });
  }
}
boot().catch((e) => { console.error(e); label.textContent = 'Failed to start: ' + (e?.message || e); });
