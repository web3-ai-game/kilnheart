/* 桌機：WASD + 滑鼠鎖定；鎖不到（內嵌瀏覽器常見）就用游標位移轉視角，停在左右邊緣會持續轉。
   手機版面但用滑鼠操作時，滑鼠當手指用。觸控：左半搖桿、右側空白區拖曳轉視角。
   開火鍵按住後拖動也能轉視角，但要先滑超過 SLIP 才開始，手指滑偏不會甩鏡頭；技能鍵與按鍵外圈 GAP 不轉。 */
const GAP = 16, SLIP = 10;
import { clamp } from './math.js';
export class Input {
  constructor(cv) {
    this.cv = cv; this.on = false; this.keys = {}; this.yaw = 0; this.pitch = 0; this.sens = 1; this.mv = [0, 0]; this.fire = new Set(); this.all = false; this.abi = false; this.rel = false; this.col = false; this.touch = matchMedia('(pointer: coarse)').matches; this.joy = null; this.score = false; this.side = 1;
    addEventListener('keydown', e => { if (!this.on) return; if (['Tab', 'Space'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys[e.code] = 1; if (e.code === 'Space' || e.code === 'KeyE') this.abi = true; if (e.code === 'KeyR') this.rel = true; if (e.code === 'KeyF') this.col = true; if (e.code === 'KeyQ') this.side *= -1; if (/^Digit[1-4]$/.test(e.code)) this.fire.add(+e.code[5]-1); if (e.code === 'Tab') this.score = true; if (e.code === 'Escape' && !document.pointerLockElement) this.onpause?.(); });
    addEventListener('keyup', e => { this.keys[e.code] = 0; if (/^Digit[1-4]$/.test(e.code)) this.fire.delete(+e.code[5]-1); if (e.code === 'Tab') this.score = false; });
    addEventListener('blur', () => this.clear());
    cv.addEventListener('pointerdown', e => { if (!this.on) return; if (e.pointerType === 'mouse' && !this.touch) { if (document.pointerLockElement !== cv) { if (this.near(e)) return; this.held = true; this.lock(true); this.cur = [e.clientX, e.clientY]; } if (e.button === 0) this.all = true; if (e.button === 2) this.abi = true; return; } this.touch = true; this.ontouch?.(); try { cv.setPointerCapture(e.pointerId); } catch { /* 指標已放開 */ } this.down(e); });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && !this.touch) { this.held = false; if (e.button === 0) this.all = false; } else this.up(e); }); addEventListener('pointercancel', e => this.up(e));
    addEventListener('pointermove', e => { if (!this.on) return; if (e.pointerType !== 'mouse' || this.touch) { this.moveT(e); return; } if (document.pointerLockElement === cv) { this.look(e.movementX, e.movementY, .0023); this.cur = null; return; }
      const ok = this.held || e.target === cv && !this.near(e); if (this.cur && ok) this.look(e.clientX-this.cur[0], (e.clientY-this.cur[1])*.6, .0045); this.cur = [e.clientX, e.clientY, ok]; });
    document.addEventListener('mouseleave', () => { this.cur = null; });
    document.addEventListener('pointerlockchange', () => { if (this.on && !document.pointerLockElement && !this.touch && !this.free) { this.clear(); this.onpause?.(); } }); cv.addEventListener('contextmenu', e => e.preventDefault()); this.lk = new Map();
  }
  /* click：玩家親手點的才算數，連點兩次都鎖不到就不再試 */
  lock(click = false) { if (this.touch || this.nolock > 1) return; const no = () => { if (click) { this.nolock = (this.nolock || 0)+1; if (this.nolock === 1) this.onnolock?.(); } }; try { const p = this.cv.requestPointerLock(); p?.catch?.(no); } catch { no(); } }
  release() { this.free = true; if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => this.free = false, 200); }
  clear() { this.keys = {}; this.fire.clear(); this.all = false; this.col = false; this.joy = null; this.cur = null; this.mv = [0, 0]; this.lk.clear(); this.score = false; }
  look(dx, dy, k) { this.yaw -= dx*k*this.sens; this.pitch = clamp(this.pitch-dy*k*this.sens, -.62, .5); }
  /* 右下按鍵區：從按鍵群的左上角往外 GAP，一路到畫面右下角 */
  near(e) { const b = this.pad?.getBoundingClientRect(); return !!b?.width && e.clientX > b.left-GAP && e.clientY > b.top-GAP; }
  down(e) { if (e.clientX < innerWidth*.45 && !this.joy) this.joy = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; else if (!this.near(e)) this.lk.set(e.pointerId, [e.clientX, e.clientY]); }
  moveT(e) { if (this.joy && this.joy.id === e.pointerId) { let x = (e.clientX-this.joy.x)/52, y = (e.clientY-this.joy.y)/52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.joy.dx = x; this.joy.dy = y; return; } const p = this.lk.get(e.pointerId); if (p) { if (p.gun) { if (!p.go) { if (Math.hypot(e.clientX-p[0], e.clientY-p[1]) < SLIP) return; p.go = true; p[0] = e.clientX; p[1] = e.clientY; } p.t = performance.now(); } this.look(e.clientX-p[0], e.clientY-p[1], .0062); p[0] = e.clientX; p[1] = e.clientY; } }
  up(e) { if (this.joy && this.joy.id === e.pointerId) this.joy = null; this.lk.delete(e.pointerId); }
  /* 有手指正在轉視角。開火鍵上的手指停住半秒就不算，讓鏡頭輔助接手 */
  get aiming() { const t = performance.now(); return [...this.lk.values()].some(p => !p.gun || p.go && t-p.t < 500); }
  /* gun：開火鍵，按住時同一根手指可以轉視角 */
  button(el, on, off, gun = false) { el.addEventListener('pointerdown', e => { if (gun && this.on) this.lk.set(e.pointerId, Object.assign([e.clientX, e.clientY], { gun: true })); e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch { /* 指標已放開 */ } el.classList.add('dn'); on(); }); const f = () => { el.classList.remove('dn'); off?.(); }; el.addEventListener('pointerup', f); el.addEventListener('pointercancel', f); el.addEventListener('lostpointercapture', f); }
  read() { const t = performance.now(), dt = Math.min(.05, (t-(this.rt || t))/1000); this.rt = t; const u = this.cur; if (u?.[2] && !document.pointerLockElement) { const b = Math.min(90, innerWidth*.1), q = u[0] < b ? 1-u[0]/b : u[0] > innerWidth-b ? -(1-(innerWidth-u[0])/b) : 0; this.yaw += q*2.2*dt*this.sens; }
    const k = this.keys; let x = (k.KeyD || k.ArrowRight ? 1 : 0)-(k.KeyA || k.ArrowLeft ? 1 : 0), y = (k.KeyW || k.ArrowUp ? 1 : 0)-(k.KeyS || k.ArrowDown ? 1 : 0); if (this.joy) { x = this.joy.dx; y = -this.joy.dy; } const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return [x*c-y*s, -x*s-y*c]; }
}
