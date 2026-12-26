/* 機庫的 3D 舞台：轉盤、鏡頭調度、試裝演出、焊花、開箱。只管畫面，不碰存檔。
   鏡頭有四種：hero 全身、slot 飛到掛點、paint 近身繞拍、crate 補給箱。 */
import { MechView, armsOf } from './mechview.js';
import { FX } from './fx.js';
import { Range } from './range.js';
import { model } from './look.js';
import { MECHS, WEAPONS, WINGS } from './data.js';
import { trs, mul, damp, clamp, lerp, wrap } from './math.js';

const HENV = { view: 'hangar' }, AMB = [1, .55, .2], TC = [[.6, .64, .68], [.6, .64, .68], [.25, .6, 1], [.68, .4, 1], [1, .6, .14]];
export class Stage {
  constructor(app) { this.app = app; this.fx = new FX(); this.yaw = .55; this.vy = 0; this.zoom = 1; this.mode = { k: 'hero' }; this.cam = null; this.t = 0; this.dim = 1; this.flash = 0; this.weld = []; this.y = 0; this.vfall = 0; this.box = null; this.seq = 0; this.idle = 9; }
  fake(e) { const d = MECHS[e.id]; return { uid: 1, id: e.id, def: d, paint: e.paint, mk: e.mk, lv: e.lv, hp: 1, max: 1, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, tyaw: 0, pitch: 0, hit: 0, wing: e.wing ? { ...e.wing, d: WINGS[e.wing.id] } : null, w: e.w.map(g => g ? { id: g.id, mk: g.mk, d: WEAPONS[g.id], n: 0, spin: 0 } : null) }; }
  /* 試射：開始後展示台交給 Range 畫，停下來再回到原本的姿勢 */
  shoot(e, slot = -1) { if (!this.m || this.busy) return false; this.rg = new Range(this.app, e, slot); this.mode = { k: 'fire' }; this.want = null; return true; }
  hush() { if (!this.rg) return; this.rg = null; this.fx.src = null; this.fx.setup?.({ hi: this.app.R.hi !== false, H: () => 0 }); this.mode = { k: 'hero' }; this.yaw = .46; this.want = .55; }
  /* 換上一份整備單。換機甲：從天車落下；換武器：單把吊入鎖定；換塗裝：烤漆閃光 */
  async set(e, quiet = false) {
    const id = ++this.seq, old = this.m, lib = this.app.lib, mechNew = !old || old.id !== e.id; this.busy = true;
    try { await Promise.all([lib.loadMech(e.id), ...armsOf(e).map(g => lib.loadGun(g))]); } catch (x) { console.error('模型載入失敗', x); if (id === this.seq) { this.busy = false; this.app.ui?.toast('模型載入失敗，檢查網路後再點一次'); } return; }
    if (id !== this.seq) return; this.busy = false; const m = this.fake(e), snd = this.app.snd; lib.touch(e.id); for (const g of armsOf(e)) lib.touch(g, lib.g);
    if (mechNew) { this.m = m; this.v = new MechView(lib, m, () => 0); this.y = quiet || !old ? 0 : 2.2; this.vfall = 0; this.landed = this.y === 0; if (!quiet && old) { this.dim = .15; snd.play('lift'); } if (this.mode.k === 'slot') this.mode = { k: 'hero' }; }
    else {
      const was = old.w.map(w => w?.id), P = old.paint !== m.paint, N = m.wing && old.wing?.id !== m.wing.id; Object.assign(old, { w: m.w, paint: m.paint, mk: m.mk, wing: m.wing }); if (N && !quiet) { this.v.wk = 1.4; snd.play('drone'); this.fx.after(.32, () => { const p = this.v.wp, c = m.wing.d.col; if (p) { this.fx.shock(p, null, 3, c, 1.2, .35); this.fx.sparks(p, 16, c, 5); this.fx.light(p, c, 9, 4, .3); } }); } this.v.off.length = m.w.length;
      m.w.forEach((w, i) => { if (w && w.id !== was[i]) { this.v.off[i] = quiet ? 0 : 1.9; this.v.vo = this.v.vo || []; this.v.vo[i] = 0; } }); if (P && !quiet) { this.flash = 1; snd.play('spray'); }
    }
    lib.trim(...this.keep(), this.app.R.hi ? 7 : 4, this.app.R.hi ? 16 : 8);
  }
  /* 伴機強化：原地轉一圈亮起來 */
  wingUp() { const v = this.v, p = v?.wp, c = this.m?.wing?.d.col; if (!p || !c) return; v.wk = 1.6; this.fx.shock(p, null, 4, c, 1.6, .5); this.fx.sparks(p, 26, c, 6); this.fx.light(p, c, 12, 6, .5); }
  keep() { const M = new Set(), G = new Set(); if (this.m) { M.add(this.m.id); for (const w of armsOf(this.m)) G.add(w); } return [M, G]; }
  focus(k, i) { this.mode = { k, i }; this.idle = 9; this.zoom = 1; if (k === 'slot' && this.m) { const x = this.m.def.slots[i]?.[1] ?? 0; this.want = Math.abs(x) > 1.4 ? (x > 0 ? .95 : -.95)+Math.PI : Math.PI+.5; } else this.want = k === 'wing' ? Math.PI-.75 : null; }
  drag(dx) { this.vy = dx*.0085; this.yaw += dx*.0085; this.want = null; this.idle = 0; }
  pinch(k) { this.zoom = clamp(this.zoom*k, .55, 1.35); this.idle = 0; }
  /* 升級、購買時的焊花與能量環 */
  forge(i = -1) { const at = i >= 0 && this.v ? this.v.mount(i) : [0, this.m?.def.hip || 3, 0]; this.weld.push({ p: at, t: 0, n: i >= 0 ? 1 : 3 }); this.flash = .8; this.app.snd.play('weld'); }
  burst(t = 2) { const c = TC[t], h = this.m?.def.h || 6; this.fx.add({ p: [0, .15, 0], l: .8, s: 1, e: 9, c, a: 2.2, y: 2 }); for (let i = 0; i < 40; i++) { const a = i*.157; this.fx.add({ p: [Math.cos(a)*2.6, .3, Math.sin(a)*2.6], v: [Math.cos(a)*1.5, 5+Math.random()*h, Math.sin(a)*1.5], l: .8+Math.random()*.7, s: .05, c, a: 3, g: 5, d: .98, y: 3 }); } this.fx.light([0, 3, 3], c, 22, 6, .9); this.flash = 1; }

  /* ---------- 補給箱 ---------- */
  async crate(id, tier) {
    const g = await model('crate_'+id), prim = k => g[k] && { prims: g[k] }; this.box = { id, tier, t: 0, y: 7, v: 0, open: 0, shake: 0, g: { base: prim('base'), lid: prim('lid'), l: prim('left'), r: prim('right') } }; this.mode = { k: 'crate' }; this.app.snd.play('crateIn');
    return new Promise(r => { this.box.done = r; });
  }
  closeCrate() { this.box = null; this.mode = { k: 'hero' }; this.dim = .2; }
  boxStep(dt, it) {
    const b = this.box, fx = this.fx, c = TC[b.tier], snd = this.app.snd; b.t += dt;
    if (b.y > 0) { b.v += 26*dt; b.y -= b.v*dt; if (b.y <= 0) { b.y = 0; b.land = b.t; fx.shake = .55; fx.smoke([0, .2, 0], 16, 2.2, [.5, .44, .38], .3, 1.2, 1); fx.sparks([0, .2, 0], 24, [1, .6, .25], 7, [0, .6, 0]); snd.play('crateLand'); } }
    else { const u = b.t-b.land; b.shake = u > .55 && u < 1.55 ? (u-.55)*.035 : 0; if (b.shake && !b.rat) { b.rat = 1; snd.play('crateShake'); } if (b.shake && Math.random() < dt*30) { const a = Math.random()*6.28; fx.add({ p: [Math.cos(a)*1.4, 1.5, Math.sin(a)*1.1], v: [Math.cos(a)*2, 2+Math.random()*3, Math.sin(a)*2], l: .5, s: .06, c, a: 3, y: 3, g: 6 }); } this.fxl = u > .55 ? Math.min(1, u-.55) : 0;
      if (u > 1.55 && !b.pop) { b.pop = 1; snd.play('crateOpen', null, { rate: 1.08-b.tier*.05 }); fx.light([0, 2, 0], c, 26, 14, .9); fx.add({ p: [0, 1.4, 0], l: .55, s: 1, e: 8, c, a: 2.4, y: 2 }); fx.add({ p: [0, 1.8, 0], l: .25, s: 3.4, c, a: 3 }); for (let i = 0; i < 70; i++) { const a = Math.random()*6.28, s = 1+Math.random()*3; fx.add({ p: [0, 1.2, 0], v: [Math.cos(a)*s, 6+Math.random()*7, Math.sin(a)*s], l: .8+Math.random()*.8, s: .05+Math.random()*.05, c, a: 3.4, g: 9, d: .98, y: 3 }); } fx.shake = .5; }
      if (b.pop) { b.open = damp(b.open, 1, 7, dt); this.app.R.lights.push({ p: [0, 2.4, 0], c, r: 18, i: 4*b.open }); if (Math.random() < dt*26) fx.add({ p: [(Math.random()-.5)*1.6, 1.4, (Math.random()-.5)*1.1], v: [0, 2+Math.random()*2, 0], l: 1, s: .07, c, a: 2, y: 0 }); if (u > 2.15 && b.done) { b.done(); b.done = null; } } }
    const s = b.shake, j = () => (Math.random()-.5)*s, M = trs(j(), b.y+Math.abs(j()), j(), .45, 0, j()), h = b.open, q = (dx, dy, dz, rx, rz) => { const a = trs(dx, dy, dz, 0, rx, rz), o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) o[i*4+k] = M[k]*a[i*4]+M[4+k]*a[i*4+1]+M[8+k]*a[i*4+2]+M[12+k]*a[i*4+3]; return o; }, push = (g, m) => g && it.push({ mesh: g, m, team: c, heat: this.fxl || 0 });
    push(b.g.base, M); push(b.g.lid, q(0, h*.9, -h*1.5, -h*1.25, 0)); push(b.g.l, q(-h*1.15, 0, 0, 0, h*.5)); push(b.g.r, q(h*1.15, 0, 0, 0, -h*.5));
  }

  /* ---------- 每幀 ---------- */
  frame(dt) {
    const { R, snd } = this.app, fx = this.fx, m = this.m, k = this.mode.k; this.t += dt; this.idle += dt; const it = [], W = innerWidth, H = innerHeight, port = H > W;
    R.lights = [{ p: [-6, 7, 8], c: [1, .98, .95], r: 30, i: 1.8 }, { p: [8, 5, -6], c: [.80, .90, 1], r: 28, i: 2.5 }, { p: [-8, 5, -6], c: [1, .93, .84], r: 28, i: 2 }]; this.dim = damp(this.dim, 1, 3.2, dt); for (const l of R.lights) l.i *= this.dim;
    if (this.rg) this.rg.frame(dt, it);
    else if (m && k !== 'crate') {
      if (this.y > 0) { this.vfall += 24*dt; this.y -= this.vfall*dt; if (this.y <= 0) { this.y = 0; if (!this.landed) { this.landed = true; this.v.sq = .5; fx.shake = .4; for (const a of [-1, 1]) fx.smoke([a*1.4, .1, 0], 8, 1.4, [.5, .45, .4], .26, 1.2, .8); snd.play('clank', null, { rate: { 輕型: 1.18, 中型: 1, 重型: .82, 巨像: .62 }[this.m.def.cls] }); } } } m.y = this.y;
      if (this.want != null) this.yaw += wrap(this.want-this.yaw)*(1-Math.exp(-6*dt)); else { this.vy = damp(this.vy, 0, 4, dt); if (this.idle > .1) this.yaw += this.vy*.6; if (this.idle > 5 && k !== 'slot' && k !== 'wing') this.yaw += dt*.16; }
      m.yaw = m.tyaw = this.yaw; this.v.legs.forEach((g, i) => { g.p = this.v.rest(i); g.p[1] = this.y; g.t = 1; g.sw = false; }); this.v.update(0); this.v.wstep(dt); m.hit = this.flash*2.2; this.flash = damp(this.flash, 0, 4.5, dt);
      const vo = this.v.vo ||= []; this.v.off.forEach((o, i) => { if (o > 0) { vo[i] = (vo[i] || 0)+22*dt; this.v.off[i] = Math.max(0, o-vo[i]*dt); if (this.v.off[i] === 0) { const p = this.v.mount(i); this.v.kick[i] = .16; this.v.sq = .22; fx.sparks(p, 22, [1, .66, .3], 6); fx.light(p, [1, .6, .3], 12, 4, .2); fx.shake = .22; snd.play('equip', null, { rate: { L: 1.15, M: 1, H: .82 }[m.w[i]?.d.size] || 1 }); } } });
      this.v.items(it, AMB);
    }
    if (this.box) this.boxStep(dt, it);
    this.weld = this.weld.filter(w => { w.t += dt; if (Math.random() < dt*55) { const h = m?.def.h || 6, p = w.n > 1 ? [(Math.random()-.5)*4, 1+Math.random()*h*.8, 1.6+Math.random()] : [w.p[0]+(Math.random()-.5)*.5, w.p[1]+(Math.random()-.5)*.5, w.p[2]+.3]; fx.sparks(p, 7, [1, .72, .4], 5); fx.light(p, [.7, .85, 1], 14, 6, .07); } return w.t < 1.1; });
    /* 鏡頭：算出「可用畫面」的中心與大小，把機甲擺進去 */
    const A = this.area || { x: 0, y: 0, w: W, h: H }, fov = port ? .72 : .58, T = Math.tan(fov/2), asp = W/H; let at = [0, 2, 0], dist = 12, pit = .10;
    if (k === 'crate') { at = [0, 1.7, 0]; dist = Math.max(8.5/(2*T*A.h/H), 6.4/(2*T*asp*A.w/W)); pit = .22; }
    else if (m) { const d = m.def, h = d.h*1.06, wide = Math.max(...d.slots.map(s => Math.abs(s[1])), d.r*(d.legs === 'quad' || d.legs === 'tri' ? 1.05 : .8))*2+2.2; at = [0, h*.5, 0]; dist = Math.max(h*1.12/(2*T*A.h/H), wide*1.02/(2*T*asp*A.w/W)); if (k === 'slot') { const p = this.v.mount(this.mode.i); at = [p[0]*.8, p[1], p[2]*.8]; dist *= .64; pit = .14; } if (k === 'paint') { dist *= .86; pit = .06; } if (k === 'wing' && this.v.wp) { const p = this.v.wp; at = [p[0]*.72, p[1]-h*.04, p[2]*.72]; dist *= .72; pit = .05; } if (k === 'hero' && this.v.wp) { const p = this.v.wp; at[0] = p[0]*.12; at[2] = p[2]*.12; dist *= 1.07; } if (k === 'fire') { dist *= port ? 1.7 : 1.35; pit = port ? .26 : .2; at[0] = port ? -h*.16 : -h*.26; at[1] = h*(port ? .8 : .6); } dist *= this.zoom; }
    dist = Math.min(dist, 64); const sh = [(A.x+A.w/2)/W*2-1, 1-(A.y+A.h/2)/H*2], q = this.cam ||= { at: [...at], dist: dist*1.5, pit, sh: [...sh] }, z = 1-Math.exp(-5.5*dt); for (let i = 0; i < 3; i++) q.at[i] = lerp(q.at[i], at[i], z); q.dist = lerp(q.dist, dist, z); q.pit = lerp(q.pit, pit, z); q.sh = q.sh.map((v, i) => lerp(v, sh[i], z));
    const ox = -q.sh[0]*q.dist*T*asp, oy = -q.sh[1]*q.dist*T, bob = Math.sin(this.t*.4)*.03, k2 = fx.shake**2*.25, r = () => (Math.random()-.5)*k2, cy = Math.max(.7, q.at[1]+oy+Math.sin(q.pit)*q.dist+bob);
    fx.update(dt, R); R.exposure = .35+.65*this.dim; R.dmg = 0;
    R.render({ eye: [q.at[0]+ox+r(), cy+r(), q.at[2]+Math.cos(q.pit)*q.dist], at: [q.at[0]+ox, q.at[1]+oy, q.at[2]], fov, focus: [0, 3, 0], sharp: q.dist }, HENV, it, this.t);
    if (m && !this.rg && this.onpins) this.onpins(m.def.slots.map((_, i) => R.project(this.v.mount(i))));
  }
}
