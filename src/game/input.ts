export type Action = 'jump' | 'act' | 'build' | 'rotate' | 'cancel' | 'map' | 'help' | 'place' | 'sound' | 'n1' | 'n2' | 'n3' | 'n4' | 'n5';

export class Input {
  keys = new Set<string>();
  pressed = new Set<Action>();
  lookDX = 0; lookDY = 0; zoom = 0;
  joy = { x: 0, y: 0, active: false };
  touchHeld = new Set<string>();
  sprintToggle = false;
  touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
  locked = false;
  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      const map: Record<string, Action> = { Space: 'jump', KeyE: 'act', KeyB: 'build', KeyR: 'rotate', Escape: 'cancel', KeyM: 'map', KeyH: 'help', Digit1: 'n1', Digit2: 'n2', Digit3: 'n3', Digit4: 'n4', Digit5: 'n5', KeyF: 'place' };
      if (map[e.code] && !e.repeat) this.pressed.add(map[e.code]);
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousedown', (e) => {
      if (this.touch) return;
      if (e.button === 0) this.pressed.add('place');
      if (!this.locked && !(window as any).__noPointerLock) canvas.requestPointerLock?.();
    });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    window.addEventListener('mousemove', (e) => { if (this.locked) { this.lookDX += e.movementX; this.lookDY += e.movementY; } });
    canvas.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    if (this.touch) this.setupTouch();
  }
  private setupTouch() {
    document.body.classList.add('touch');
    const stick = document.getElementById('joystick')!, knob = document.getElementById('joyknob')!;
    let joyId: number | null = null, lookId: number | null = null, ox = 0, oy = 0, lx = 0, ly = 0;
    const R = 55;
    this.canvas.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.clientX < innerWidth * 0.45 && joyId === null) {
          joyId = t.identifier; ox = t.clientX; oy = t.clientY;
          stick.style.left = ox - 70 + 'px'; stick.style.top = oy - 70 + 'px'; stick.classList.add('on');
          this.joy.active = true;
        } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; this.pressed.add('place'); }
      }
      e.preventDefault();
    }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === joyId) {
          let dx = t.clientX - ox, dy = t.clientY - oy; const l = Math.hypot(dx, dy);
          if (l > R) { dx *= R / l; dy *= R / l; }
          this.joy.x = dx / R; this.joy.y = dy / R;
          knob.style.transform = `translate(${dx}px,${dy}px)`;
        } else if (t.identifier === lookId) { this.lookDX += (t.clientX - lx) * 1.6; this.lookDY += (t.clientY - ly) * 1.6; lx = t.clientX; ly = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === joyId) { joyId = null; this.joy = { x: 0, y: 0, active: false }; knob.style.transform = ''; stick.classList.remove('on'); }
        if (t.identifier === lookId) lookId = null;
      }
    };
    this.canvas.addEventListener('touchend', end); this.canvas.addEventListener('touchcancel', end);
    document.querySelectorAll<HTMLElement>('[data-touch]').forEach(b => {
      const key = b.dataset.touch!;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.touchHeld.add(key); if (key === 'sprint') { this.sprintToggle = !this.sprintToggle; b.classList.toggle('on', this.sprintToggle); } else this.pressed.add(key as Action); b.classList.add('down'); }, { passive: false });
      const up = (e: Event) => { e.preventDefault(); this.touchHeld.delete(key); b.classList.remove('down'); };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
  }
  axis() {
    let x = 0, y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.joy.active) { x += this.joy.x; y += this.joy.y; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  get sprint() { return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.sprintToggle; }
  get up() { return this.keys.has('Space') || this.touchHeld.has('jump'); }
  get down() { return this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.touchHeld.has('dive'); }
  get actHeld() { return this.keys.has('KeyE') || this.touchHeld.has('act'); }
  take(a: Action) { const h = this.pressed.has(a); this.pressed.delete(a); return h; }
  endFrame() { this.pressed.clear(); this.lookDX = 0; this.lookDY = 0; this.zoom = 0; }
}
