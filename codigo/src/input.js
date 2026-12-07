// Teclado e mouse, com bloqueio de ponteiro (e modo alternativo se o navegador recusar).
import { settings } from './settings.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressed = new Set();
    this.mouse = [false, false, false];
    this.mousePressed = [false, false, false];
    this.dx = 0; this.dy = 0; this.wheel = 0;
    this.enabled = false;      // true enquanto o jogo está em primeira pessoa
    this.noLock = false;       // modo alternativo sem pointer lock
    this.onUnlock = null;
    this.onKey = null;
    this.capture = null;       // função usada para remapear teclas

    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; }
      if (this.enabled && (e.code === 'Tab' || e.code === 'Space' || e.ctrlKey || e.code.startsWith('Arrow'))) e.preventDefault();
      if (!this.down.has(e.code)) { this.pressed.add(e.code); if (this.onKey) this.onKey(e.code, e); }
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.mouse = [false, false, false]; });
    addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (!this.locked && !this.noLock) { this.lock(); return; }
      this.mouse[e.button] = true; this.mousePressed[e.button] = true;
      e.preventDefault();
    });
    addEventListener('mouseup', (e) => { this.mouse[e.button] = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.enabled || (!this.locked && !this.noLock)) return;
      // Descarta saltos absurdos que alguns navegadores geram ao travar o ponteiro.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (!this.locked) { this.mouse = [false, false, false]; this.down.clear(); if (this.enabled && this.onUnlock) this.onUnlock(); }
    });
    document.addEventListener('pointerlockerror', () => this.lockFailed());
  }

  get locked() { return document.pointerLockElement === this.canvas; }

  lock() {
    if (this.noLock || this.locked) return;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => {
        try { const q = this.canvas.requestPointerLock(); if (q && q.catch) q.catch(() => this.lockFailed()); } catch (_) { this.lockFailed(); }
      });
    } catch (_) { this.lockFailed(); }
  }

  lockFailed() {
    this.failCount = (this.failCount || 0) + 1;
    // Uma recusa isolada acontece logo após Esc; só desiste depois de várias.
    if (this.failCount >= 3) this.noLock = true;
  }

  unlock() { if (this.locked) document.exitPointerLock(); }

  held(action) {
    const code = settings.binds[action];
    if (this.down.has(code)) return true;
    if (action === 'crouch' && (this.down.has('ControlLeft'))) return true;
    return false;
  }

  hit(action) {
    const code = settings.binds[action];
    if (this.pressed.has(code)) return true;
    if (action === 'crouch' && this.pressed.has('ControlLeft')) return true;
    return false;
  }

  endFrame() {
    this.pressed.clear();
    this.mousePressed = [false, false, false];
    this.dx = 0; this.dy = 0; this.wheel = 0;
  }
}
