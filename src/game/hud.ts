import { RES, RES_ORDER, Resource, RECIPES, Recipe } from './content';
import { IslandDef, PALETTES, WORLD_HALF } from '../world/islandgen';
import * as THREE from 'three';

const $ = (id: string) => document.getElementById(id)!;
const BIOME_COL: Record<string, string> = { Mountain: '#5f9a3e', Frozen: '#e8f0f8', Desert: '#e0bc7a', Slime: '#7fd02a', Lava: '#4a3a34', Diamond: '#9ee0c0' };

export class HUD {
  private invEls = new Map<Resource, HTMLElement>();
  private worldMap!: HTMLCanvasElement;
  private mini = $('minimap') as HTMLCanvasElement;
  private toastTimer = 0;
  base: string;
  constructor(private defs: IslandDef[], base: string) {
    this.base = base;
    const inv = $('inv');
    for (const r of RES_ORDER) {
      const el = document.createElement('div'); el.className = 'res'; el.hidden = true;
      el.innerHTML = `<span>${RES[r].icon}</span><span class="n">0</span>`;
      el.title = RES[r].name;
      inv.appendChild(el); this.invEls.set(r, el);
    }
    $('help').innerHTML = `<h3>How to play</h3>
      <b>Move</b> <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · <b>Run</b> <kbd>Shift</kbd> · <b>Jump / swim up / climb out</b> <kbd>Space</kbd> · <b>Dive</b> <kbd>C</kbd><br>
      <b>Look</b> click the game then move the mouse · <b>Zoom</b> mouse wheel<br>
      <b>Harvest / talk / board boat</b> hold <kbd>E</kbd><br>
      <b>Build</b> <kbd>B</kbd> then pick <kbd>1</kbd>–<kbd>5</kbd>, rotate <kbd>R</kbd>, place with <b>click</b> or <kbd>F</kbd>, cancel <kbd>Esc</kbd><br>
      <b>Boat</b> <kbd>W</kbd>/<kbd>S</kbd> throttle, <kbd>A</kbd>/<kbd>D</kbd> steer, <kbd>E</kbd> to get off<br>
      <b>Map</b> <kbd>M</kbd> · <b>Help</b> <kbd>H</kbd><br>
      Sharks patrol close to every island. Stay out of deep water, or travel by boat — they can't reach you aboard.<br>
      On phones: left thumb joystick, drag right side to look, ✋ = harvest/place.<br><br><i>Tap or press H to close</i>`;
    $('help').addEventListener('click', () => ($('help').hidden = true));
  }

  buildWorldMap(heightTex: THREE.DataTexture) {
    const S = 640, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d')!, img = x.createImageData(S, S);
    const T = heightTex.image.width, d = heightTex.image.data as Uint16Array;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const ti = Math.floor(i / S * T), tj = Math.floor(j / S * T);
      const h = THREE.DataUtils.fromHalfFloat(d[tj * T + ti]);
      const wx = -WORLD_HALF + (i / S) * 2 * WORLD_HALF, wz = -WORLD_HALF + (j / S) * 2 * WORLD_HALF;
      let col: number[];
      if (h > 0.3) {
        let best = this.defs[0], bd = 1e12;
        for (const df of this.defs) { const dd = (df.cx - wx) ** 2 + (df.cz - wz) ** 2; if (dd < bd) { bd = dd; best = df; } }
        const cc = new THREE.Color(BIOME_COL[best.biome]); const k = 0.8 + Math.min(0.35, h / 60);
        col = [cc.r * 255 * k, cc.g * 255 * k, cc.b * 255 * k];
      } else if (h > -1.2) col = [236, 222, 176];
      else { const t = Math.min(1, -h / 40); col = [20 + 30 * (1 - t), 90 + 90 * (1 - t), 120 + 70 * (1 - t)]; }
      const k = (j * S + i) * 4; img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    this.worldMap = c;
  }

  setInv(inv: Record<Resource, number>, bump?: Resource) {
    for (const r of RES_ORDER) {
      const el = this.invEls.get(r)!;
      el.hidden = !inv[r];
      (el.querySelector('.n') as HTMLElement).textContent = String(inv[r] || 0);
      if (r === bump) { el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 220); }
    }
  }
  setHP(hp: number) { ($('hp') as HTMLElement).style.width = Math.max(0, hp) + '%'; }
  setO2(o2: number, show: boolean) { $('o2row').hidden = !show; ($('o2') as HTMLElement).style.width = Math.max(0, o2 * 100) + '%'; }
  prompt(html: string | null) { const p = $('prompt'); if (!html) { p.hidden = true; return; } p.hidden = false; if (p.innerHTML !== html) p.innerHTML = html; }
  progress(f: number | null) { const p = $('progress'); if (f === null) { p.hidden = true; return; } p.hidden = false; (p.firstElementChild as HTMLElement).style.width = f * 100 + '%'; }
  toast(msg: string) { const t = document.createElement('div'); t.className = 't'; t.innerHTML = msg; $('toast').appendChild(t); setTimeout(() => t.remove(), 3300); }
  danger(on: boolean) { $('danger').hidden = !on; }
  hit() { const h = $('hit'); h.style.opacity = '1'; setTimeout(() => (h.style.opacity = '0'), 250); }
  where(s: string) { $('where').textContent = s; }
  card(d: IslandDef) {
    const c = $('card');
    c.hidden = false; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
    const r = d.resident;
    c.innerHTML = `<img src="${this.base}assets/nft/island-${d.nftId}.webp" alt="">
      <div><div class="nm">${d.name}</div>
      <div class="tr">${d.biome} biome · ${d.crystal} crystal · ${d.weather}${d.extra !== 'None' ? ' · ' + d.extra : ''}<br>Home of <b>Lil Foot #${r.id}</b> (${r.traits['Fur type']})</div></div>
      <img src="${this.base}assets/nft/lilfoot-${r.id}.webp" alt="">`;
  }
  buildMenu(show: boolean, sel: number, inv: Record<Resource, number>, onPick: (i: number) => void) {
    const m = $('buildmenu'); m.hidden = !show;
    if (!show) { $('buildhint').hidden = true; return; }
    m.innerHTML = '';
    RECIPES.forEach((r, i) => {
      const can = affordable(r, inv);
      const el = document.createElement('div'); el.className = 'it' + (i === sel ? ' sel' : '') + (can ? '' : ' no');
      el.innerHTML = `<div class="ic">${r.icon}</div><b>${i + 1}. ${r.name}</b><div>${r.desc}</div><div class="cost">${Object.entries(r.cost).map(([k, v]) => `${RES[k as Resource].icon}${v}`).join(' ')}</div>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); onPick(i); });
      el.addEventListener('touchstart', (e) => { e.stopPropagation(); e.preventDefault(); onPick(i); }, { passive: false });
      m.appendChild(el);
    });
  }
  buildHint(s: string | null) { const h = $('buildhint'); h.hidden = !s; if (s) h.innerHTML = s; }

  drawMinimap(px: number, pz: number, heading: number, extras: { x: number; z: number; c: string; r?: number }[]) {
    if (!this.worldMap) return;
    const x = this.mini.getContext('2d')!, S = this.mini.width;
    const span = 900, k = 640 / (2 * WORLD_HALF);
    x.save(); x.clearRect(0, 0, S, S);
    x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.clip();
    const sx = (px + WORLD_HALF) * k - span * k / 2, sz = (pz + WORLD_HALF) * k - span * k / 2;
    x.imageSmoothingEnabled = true;
    x.drawImage(this.worldMap, sx, sz, span * k, span * k, 0, 0, S, S);
    const toS = (wx: number, wz: number) => [(wx - px) / span * S + S / 2, (wz - pz) / span * S + S / 2];
    for (const e of extras) { const [a, b] = toS(e.x, e.z); x.fillStyle = e.c; x.beginPath(); x.arc(a, b, e.r || 3, 0, Math.PI * 2); x.fill(); }
    x.translate(S / 2, S / 2); x.rotate(heading);
    x.fillStyle = '#ffd23a'; x.strokeStyle = '#000'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke();
    x.restore();
    x.fillStyle = '#fff'; x.font = 'bold 12px system-ui'; x.textAlign = 'center'; x.fillText('N', S / 2, 13);
  }
  drawBigMap(px: number, pz: number, heading: number) {
    const c = $('bigmap').querySelector('canvas') as HTMLCanvasElement, x = c.getContext('2d')!;
    x.drawImage(this.worldMap, 0, 0);
    const k = 640 / (2 * WORLD_HALF);
    x.font = 'bold 12px system-ui'; x.textAlign = 'center';
    for (const d of this.defs) { x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillText(d.name, (d.cx + WORLD_HALF) * k + 1, (d.cz + WORLD_HALF) * k - d.R * k - 3); x.fillStyle = '#fff'; x.fillText(d.name, (d.cx + WORLD_HALF) * k, (d.cz + WORLD_HALF) * k - d.R * k - 4); }
    x.save(); x.translate((px + WORLD_HALF) * k, (pz + WORLD_HALF) * k); x.rotate(heading);
    x.fillStyle = '#ffd23a'; x.beginPath(); x.moveTo(0, -10); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath(); x.fill(); x.restore();
  }
  compass(heading: number, px: number, pz: number) {
    const strip = $('compassstrip'), W = (strip.parentElement as HTMLElement).clientWidth;
    const marks: string[] = [];
    const put = (ang: number, label: string, cls = '') => {
      let rel = ang - heading; while (rel > Math.PI) rel -= Math.PI * 2; while (rel < -Math.PI) rel += Math.PI * 2;
      if (Math.abs(rel) > Math.PI / 2) return;
      marks.push(`<span class="${cls}" style="left:${W / 2 + rel / (Math.PI / 2) * W / 2}px">${label}</span>`);
    };
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    dirs.forEach((d, i) => put(i * Math.PI / 4, d));
    const near = this.defs.map(d => ({ d, dist: Math.hypot(d.cx - px, d.cz - pz) })).sort((a, b) => a.dist - b.dist).slice(1, 6);
    for (const n of near) put(Math.atan2(n.d.cx - px, -(n.d.cz - pz)), '▼' + n.d.name.replace('Island ', '') + ' ' + (n.dist > 1000 ? (n.dist / 1000).toFixed(1) + 'km' : Math.round(n.dist) + 'm'), 'isl');
    strip.innerHTML = marks.join('');
  }
}

export function affordable(r: Recipe, inv: Record<Resource, number>) { return Object.entries(r.cost).every(([k, v]) => (inv[k as Resource] || 0) >= (v as number)); }
