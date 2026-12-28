import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, SMAAEffect, VignetteEffect } from 'postprocessing';
import './style.css';
import { Game } from './game/game';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const params = new URLSearchParams(location.search);
const touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const quality = ((params.get('q') as 'high' | 'low') || (localStorage.getItem('multisea-quality') as 'high' | 'low') || (touch ? 'low' : 'high'));
const usePost = quality === 'high' && params.get('post') !== '0';

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !usePost, powerPreference: 'high-performance', stencil: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 1.5 : 1));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = usePost ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const game = new Game(renderer, quality, canvas);
(window as any).__game = game;

let composer: EffectComposer | null = null;
function setupPost() {
  if (!usePost) return;
  composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  composer.addPass(new RenderPass(game.scene, game.camera));
  const bloom = new BloomEffect({ luminanceThreshold: 1.0, luminanceSmoothing: 0.25, intensity: 0.65, mipmapBlur: true, radius: 0.7 });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
  composer.addPass(new EffectPass(game.camera, bloom, new VignetteEffect({ darkness: 0.35, offset: 0.35 }), tone));
  composer.addPass(new EffectPass(game.camera, new SMAAEffect()));
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  game.camera.aspect = innerWidth / innerHeight; game.camera.updateProjectionMatrix();
  composer?.setSize(innerWidth, innerHeight);
}
window.addEventListener('resize', resize);

const bar = document.getElementById('loadbar')!, label = document.getElementById('loadlabel')!;
let frames = 0, fpsT = performance.now(), fps = 0;
(window as any).__fps = () => fps;
async function boot() {
  await game.init((f, s) => { bar.style.width = (f * 100).toFixed(0) + '%'; label.textContent = s; });
  setupPost();
  resize();
  // warm up shaders before showing the world
  renderer.compile(game.scene, game.camera);
  const start = () => {
    document.getElementById('loading')!.remove();
    document.getElementById('hud')!.hidden = false;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
      game.update(dt);
      if (composer) composer.render(dt); else renderer.render(game.scene, game.camera);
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
