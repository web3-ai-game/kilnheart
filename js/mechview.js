/* 機甲的畫面層：程序化步態（腳掌釘地 + 二骨 IK）、後座力、受擊閃光。只讀 battle 狀態。 */
import { MECHS, WEAPONS, WINGS } from './data.js';
import { MECHRIG } from './mechrig.js';
import { GUNRIG } from './gunrig.js';
import { GUNFIT } from './gunfit.js';
import { paintOf } from './shop.js';
import { Geo } from './geo.js';
import { model, drop, uRim } from './look.js';
import { trs, mul, norm, sub, add, len, cross, dot, clamp, lerp, damp, smooth, hyp } from './math.js';

/* 一台機甲要載的武器模型，伴機跟武器走同一套載入與釋放（檔名 gun_w_*） */
export const armsOf = e => [...e.w.filter(Boolean).map(g => g.id), ...(e.wing ? ['w_'+e.wing.id] : [])];
export const GUN_SCALE = { L: .82, M: .9, H: .95 }, PARTS = ['torso', 'hips', 'thigh', 'shin', 'foot'];
const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i+2), 16)/255; return c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4; });
const pals = {};
/* 塗裝換成 shader 要的比值；沒塗裝就是出廠色。改造階級併進 fin.y（見 look.js），機身才會跟著亮邊 */
const tier = [0, 1, 2].map(t => ({ p: [[1, 1, 1], [1, 1, 1], [1, 1, 1]], fin: [1, t*2] }));
export function palette(id, paint, mk = 1) { const P = paint && paintOf(paint), t = clamp((mk|0)-1, 0, 2); if (!P || paint === 'primer') return t ? tier[t] : null; return pals[id+paint+t] ||= { p: [P.base, P.second, P.accent].map((h, i) => lin(h).map((v, k) => Math.min(24, v/Math.max(.004, MECHRIG[id].pal[i][k])))), fin: [P.rough ?? 1, (P.metal ?? 0)+t*2] }; }

/* MK 外掛件沒有自己的貼圖，直接給三色的絕對值 */
const mkPals = {}, mkPal = (id, paint) => mkPals[id+paint] ||= (P => P && paint !== 'primer' ? { p: [P.base, P.second, P.accent].map(lin), fin: [P.rough ?? 1, P.metal ?? 0] } : { p: MECHRIG[id].pal, fin: [1, 0] })(paint && paintOf(paint));

/* 掛點座標加上這把武器的外移量；大砲才不會陷進機身 */
const NOFIT = [0, 0, 0], seat = (m, i) => { const [sz, X, Y, Z] = m.def.slots[i], f = GUNFIT[m.id]?.[i]?.[m.w[i]?.id] || NOFIT; return [sz, X+f[0], Y+f[1], Z+f[2]]; };

/* 模型倉：機庫用全精度，戰場上別人的機甲用低面數版。沒載完的先不畫 */
export class Library {
  constructor(R) { this.R = R; this.m = {}; this.g = {}; this.x = {}; this.jobs = {}; const g = new Geo(); g.set({ c: [1, 1, 1], t: 1, r: .1 }).lathe([[4.6, -3.6], [5.1, -1], [5.1, 2], [4.5, 4.6]], 24, Math.PI-1.15, Math.PI+1.15); this.shield = R.mesh(g); }
  /* mkwarm：全部外掛件共用同一組著色器，開戰前載一份代表，讓 prewarm 一起編好，第一次照面不卡 */
  loadMech(id, lo = false) { const k = id+(lo ? '_lo' : ''); if (this.R.war) this.jobs.mkwarm ||= Promise.all([2, 3].map(n => model('finch_mk'+n, 'kit'))).then(L => ({ a: { prims: L[0].mk }, b: { prims: L[1].mk } })).catch(() => null); return this.jobs[k] ||= model(k, 'atlas', { base: id, small: lo, paint: true }).then(p => { const o = { leg: MECHRIG[id].leg }; for (const q of PARTS) o[q] = { prims: p[q] }; return this.warm(o, PARTS.map(q => o[q])).then(() => this.m[k] = o); }).catch(e => { delete this.jobs[k]; throw e; }); }
  loadGun(id) { return this.jobs['g_'+id] ||= model('gun_'+id, 'atlas', { small: this.R.war }).then(p => { const o = { small: !!this.R.war, ...GUNRIG[id], spinAt: GUNRIG[id].spin, mesh: { prims: p.gun }, spin: p.spin && { prims: p.spin } }; return this.warm(o, [o.mesh, o.spin]).then(() => this.g[id] = o); }).catch(e => { delete this.jobs['g_'+id]; throw e; }); }
  /* MK II / III 外掛件：第一次要畫才載，遠近共用一份；沒有檔案就當沒這回事 */
  mk(id, n) { const k = id+(n > 2 ? '_mk3' : '_mk2'); if (!(k in this.x)) { this.x[k] = null; model(k, 'kit').then(p => { this.x[k] = { prims: p.mk }; }).catch(() => {}); } return this.x[k]; }
  /* 等這台的貼圖都到齊才算載完，避免先出現一具灰模 */
  warm(o, meshes) { return Promise.all(meshes.filter(Boolean).flatMap(m => m.prims.map(p => p.mat.ready || 0))); }
  /* 只留最近看過的幾台，其餘釋放。keep 裡的一定不動 */
  async trim(keepM, keepG, nM = 5, nG = 14) {
    const old = (o, keep, n) => { const L = Object.keys(o).filter(k => !keep.has(k)); return L.slice(0, Math.max(0, Object.keys(o).length-n)); };
    for (const k of old(this.m, keepM, nM)) { delete this.m[k]; delete this.jobs[k]; const lo = k.endsWith('_lo'); this.R.purge(await drop(k, lo ? k.slice(0, -3) : k, lo)); }
    for (const k in this.x) { const id = k.slice(0, -4); if (this.x[k] && !this.m[id] && !this.m[id+'_lo']) { delete this.x[k]; this.R.purge(await drop(k)); } }
    for (const k of old(this.g, keepG, nG)) { const small = this.g[k].small; delete this.g[k]; delete this.jobs['g_'+k]; this.R.purge(await drop('gun_'+k, 'gun_'+k, small)); }
  }
  touch(id, o = this.m) { const v = o[id]; if (v) { delete o[id]; o[id] = v; } }
  mech(id, lo) { return this.m[id+(lo ? '_lo' : '')] || this.m[id] || this.m[id+'_lo']; }
  gun(id) { return this.g[id]; }
}
const basis = (o, y, f) => { const z = norm(add([-f[0], -f[1], -f[2]], y, dot(f, y))), x = cross(y, z); return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1]); };

export class MechView {
  constructor(lib, m, H, lo = false) { this.lib = lib; this.m = m; this.lo = lo; this.a = { leg: MECHRIG[m.id].leg }; this.off = m.w.map(() => 0); this.ang = m.w.map(() => 0); this.H = H; this.ph = 0; this.bob = 0; this.sq = 0; this.lean = [0, 0]; this.kick = m.w.map(() => 0); this.spin = 0; this.steps = []; this.side = -1; this.wp = null; this.wv = [0, 0, 0]; this.wa = 0; this.wk = 0; this.wy = 0; this.legs = this.a.leg.rest.map((_, i) => { const p = this.rest(i); return { p, from: p, t: 1, sw: false }; }); }
  rest(i, lead = 0) { const m = this.m, [x, z] = this.a.leg.rest[i], c = Math.cos(m.yaw), s = Math.sin(m.yaw), X = m.x + x*c + z*s + (m.vx||0)*lead, Z = m.z - x*s + z*c + (m.vz||0)*lead; return [X, this.H(X, Z), Z]; }
  update(dt) {
    const m = this.m, L = this.a.leg, n = L.at.length, sp = hyp(m.vx, m.vz), hip = m.def.hip, freq = clamp(sp/(hip*1.75), .55, 2.6), sf = .42; this.steps.length = 0;
    if (sp > .8 && !m.air) this.ph = (this.ph+dt*freq) % 1;
    const off = n === 4 ? [0, .5, .5, 0] : n === 3 ? [0, .333, .667] : [0, .5];
    this.legs.forEach((g, i) => {
      if (m.air) { const r = this.rest(i); g.p = [r[0], Math.max(r[1], m.y+.3), r[2]]; g.sw = false; g.t = 1; return; }
      if (sp > .8) {
        const u = (this.ph+off[i]) % 1; if (u < sf) { if (!g.sw) { g.sw = true; g.from = g.p; } const t = u/sf, to = this.rest(i, (sf-u)/freq+(1-sf)/freq*.5), e = smooth(0, 1, t); g.p = [lerp(g.from[0], to[0], e), lerp(g.from[1], to[1], e)+Math.sin(t*Math.PI)*hip*.24, lerp(g.from[2], to[2], e)]; g.t = 0; }
        else if (g.sw) { g.sw = false; g.t = 1; g.p[1] = this.H(g.p[0], g.p[2]); this.steps.push(g.p); }
      } else {
        const r = this.rest(i); if (g.sw) { g.sw = false; g.from = g.p; g.t = .4; }
        if (g.t >= 1 && len(sub(r, g.p)) > .55 && this.legs.every(q => q.t >= 1)) { g.t = 0; g.from = g.p; }
        if (g.t < 1) { g.t = Math.min(1, g.t+dt*3.6); const e = smooth(0, 1, g.t); g.p = [lerp(g.from[0], r[0], e), lerp(g.from[1], r[1], e)+Math.sin(g.t*Math.PI)*hip*.12, lerp(g.from[2], r[2], e)]; if (g.t >= 1) this.steps.push(g.p); }
      }
      if (len(sub(g.p, [m.x, m.y, m.z])) > hip*3) { g.p = this.rest(i); g.sw = false; g.t = 1; }
    });
    this.sq = damp(this.sq, 0, 7, dt); const run = clamp(sp/m.def.speed, 0, 1); this.bob = -hip*.05*run + (sp > .8 ? Math.abs(Math.sin(this.ph*Math.PI*2))*hip*.045 : Math.sin(performance.now()/900+m.uid)*.04) - this.sq;
    const c = Math.cos(m.tyaw), s = Math.sin(m.tyaw), fx = -(m.vx*s+m.vz*c)/m.def.speed, rx = (m.vx*c-m.vz*s)/m.def.speed; this.lean = [damp(this.lean[0], -fx*.07, 5, dt), damp(this.lean[1], -rx*.05, 5, dt)];
    this.kick = this.kick.map(k => damp(k, 0, 11, dt)); m.w.forEach((w, i) => { if (w?.d.spin) this.ang[i] += w.spin*dt*24; }); if (dt > 0) this.wstep(dt);
  }
  /* 伴機跟在肩後飛：慢半拍追上，靠牆時收到頭頂，不穿進建築。push 由戰場提供，機庫沒有牆 */
  /* tight：直式螢幕看不到機身側邊，自己的伴機改停在肩膀上方 */
  /* 離機身多遠：肩甲或最外側的武器，再加伴機自己的半寬 */
  wout() { const m = this.m, big = m.def.k > 1, key = m.wing.id+!!this.tight+m.w.map(w => w?.id || '-'); if (this.wo?.k === key) return this.wo.x; let x = m.def.r+(big ? 2.1 : m.id === 'pali' ? 1.4 : .65); m.w.forEach((w, i) => { if (!w) return; const [sz, X] = seat(m, i); x = Math.max(x, Math.abs(X)+(GUNRIG[w.id]?.w || 1)*.5*GUN_SCALE[sz]*(m.def.k || 1)); }); x += (GUNRIG['w_'+m.wing.id]?.w || 2.6)*.5*this.wsc()+.35; this.wo = { k: key, x }; return x; }
  wsc() { const d = this.m.def; return (d.k > 1 ? 1.35 : d.cls === '輕型' ? .86 : 1)*(this.tight ? .7 : 1); }
  wspot(f) { const m = this.m, k = m.def.k > 1 ? 1.5 : 1, c = Math.cos(m.tyaw), s = Math.sin(m.tyaw), u = this.tight ? Math.min(f, .48) : f, x = this.side*this.wout()*u, z = .5+.6*k*u; return [m.x+x*c+z*s, m.y+m.def.h*(.84+.30*(1-u))+(.5+1.5*(1-u))*k, m.z-x*s+z*c]; }
  wstep(dt) {
    const m = this.m; if (!m.wing) { this.wp = null; return; } const t = performance.now()/1000; let q = null; if (this.push) { for (const f of [1, .7, .4]) { const p = this.wspot(f), [a, b] = this.push(p[0], p[1]-.8, p[2], 1.7); if (hyp(a-p[0], b-p[2]) < .05) { q = p; break; } } q ||= this.wspot(0); } else q = this.wspot(1);
    q[1] += Math.sin(t*1.7+m.uid)*.16; const o = this.wp; if (!o || len(sub(q, o)) > 26 || this.wid !== m.wing.id) { this.wp = o && this.wid !== m.wing.id && !this.push ? [q[0], q[1]+3.4, q[2]] : q; this.wv = [0, 0, 0]; this.wid = m.wing.id; this.wy = m.tyaw; return; }
    const k = 1-Math.exp(-dt*6.5), d = sub(q, o); this.wp = add(o, d, k); this.wv = this.wv.map((v, i) => damp(v, d[i], 8, dt)); this.wy += Math.atan2(Math.sin(m.tyaw-this.wy), Math.cos(m.tyaw-this.wy))*(1-Math.exp(-dt*9)); this.wk = damp(this.wk, 0, 6, dt); this.wa += dt*(1.4+this.wk*16);
  }
  wmat() { const m = this.m, p = this.wp, c = Math.cos(this.wy), s = Math.sin(this.wy), v = this.wv, rx = v[0]*c-v[2]*s, fx = -(v[0]*s+v[2]*c), k = this.wsc(); return trs(p[0], p[1], p[2], this.wy, clamp(m.pitch*.7-fx*.05, -.5, .5)+this.wk*.10, clamp(-rx*.10, -.5, .5)+Math.sin(performance.now()/1300)*.03, k); }
  /* 伴機第 i 個發射口的世界座標；還沒載到模型就用機身中心 */
  wmuz(i = 0) { const g = this.m.wing && GUNRIG['w_'+this.m.wing.id]?.muz, p = g?.[i % g.length]; if (!this.wp) return null; if (!p) return [...this.wp]; const M = this.wmat(); return [0, 1, 2].map(a => M[a]*p[0]+M[4+a]*p[1]+M[8+a]*p[2]+M[12+a]); }
  items(out, team, opt = {}) {
    const m = this.m, a = this.lib.mech(m.id, this.lo); if (!a) return; uRim.value = this.lib.R.war ? .3 : 1; const L = a.leg, pal = palette(m.id, m.paint, m.mk), y = m.y+m.def.hip+this.bob, cl = m.ab?.id === 'cloak' && m.ab.on > 0, alpha = cl ? (opt.own ? .3 : .07) : opt.near ? .22 : 1,      /* 貼到鏡頭前的機體改畫輪廓，不擋視線 */
      heat = m.ab?.id === 'drive' && m.ab.on > 0 ? 1 : 0, dmg = 1-m.hp/m.max, q = 1-dmg*.45, B = { team, alpha, pal, hit: (m.hit||0)*.35, heat, tint: [q, q, q, 1] }, push = (mesh, M, e) => out.push({ mesh, m: M, ...B, ...e });
    const hipM = trs(m.x, y, m.z, m.yaw, 0, 0); push(a.hips, hipM);
    const T = trs(m.x, y+.05, m.z, m.tyaw, m.pitch*.3+this.lean[0], this.lean[1]); push(a.torso, T); const mk = m.mk >= 2 && this.lib.mk(m.id, m.mk); if (mk) push(mk, T, { pal: mkPal(m.id, m.paint) });
    const k = m.def.r/2.4, c = Math.cos(m.yaw), s = Math.sin(m.yaw), fw = [-s, 0, -c];
    this.legs.forEach((g, i) => {
      const [x, z] = L.at[i], H = [m.x+x*c+z*s, y-.1, m.z-x*s+z*c], A = [g.p[0], g.p[1]+.3*k, g.p[2]]; let d = sub(A, H), l = len(d); const mx = (L.L1+L.L2)*.995; if (l > mx) { d = d.map(v => v*mx/l); l = mx; }
      const u = norm(d), pole = L.bend ? fw.map(v => v*(L.bend < 0 ? 1 : -1)) : norm([A[0]-m.x, 2.2, A[2]-m.z]), p = norm(add(pole, u, -dot(pole, u))), t = clamp((L.L1**2-L.L2**2+l*l)/(2*l), -L.L1, L.L1), h = Math.sqrt(Math.max(0, L.L1**2-t*t)), K = add(add(H, u, t), p, h), E = add(H, d);
      const face = L.bend ? fw : norm([A[0]-m.x, 0, A[2]-m.z]); push(a.thigh, basis(H, norm(sub(H, K)), face)); push(a.shin, basis(K, norm(sub(K, E)), face)); push(a.foot, trs(E[0], E[1]-.3*k, E[2], L.bend ? m.yaw : Math.atan2(-face[0], -face[2])));
    });
    m.w.forEach((w, i) => {
      if (!w) return; const G = this.lib.gun(w.id); if (!G) return; const [sz, X, Y, Z] = seat(m, i), sc = GUN_SCALE[sz]*(m.def.k || 1), br = w.broken ? 1 : 0;
      const M = mul(mul(trs(m.x, y, m.z, m.tyaw, 0, this.lean[1]), trs(X, Y+this.off[i], Z, 0, br ? -.38 : m.pitch, br*.12)), trs(0, 0, this.kick[i], 0, 0, 0, sc)), e = { pal: null, team: w.d.col || team, heat: w.chg ? w.chg*1.2 : heat, tint: br ? [.35, .35, .35, 1] : B.tint };
      push(G.mesh, M, e); if (G.spin) push(G.spin, mul(M, trs(...(G.spinAt || [0, 0, 0]), 0, 0, this.ang[i])), e);
    });
    const wg = m.wing && this.wp && this.lib.gun('w_'+m.wing.id); if (wg) { const M = this.wmat(), col = WINGS[m.wing.id].col, e = { pal: null, team: col.map(v => v*(1+this.wk*2)), heat: this.wk*.8, alpha: cl ? alpha : 1, tint: m.empT > 0 ? [.4, .4, .4, 1] : [1, 1, 1, 1], hit: this.wk*.12 }; push(wg.mesh, M, e); if (wg.spin) push(wg.spin, mul(M, trs(...wg.spinAt, 0, 0, this.wa)), e); }
    if (m.ab?.id === 'shield' && m.ab.on > 0) out.push({ mesh: this.lib.shield, m: trs(m.x, m.y+m.def.h*.5, m.z, m.tyaw), team, alpha: .07+.03*Math.sin(performance.now()/120), hit: 0, noShadow: true });
  }
  muzzle(i) { const m = this.m, w = m.w[i], mz = GUNRIG[w.id].muz, [sz, X, Y, Z] = seat(m, i), p = mz[(w.n+mz.length-1) % mz.length], M = mul(mul(trs(m.x, m.y+m.def.hip+this.bob, m.z, m.tyaw), trs(X, Y, Z, 0, m.pitch)), trs(0, 0, 0, 0, 0, 0, GUN_SCALE[sz]*(m.def.k || 1))); return [M[0]*p[0]+M[4]*p[1]+M[8]*p[2]+M[12], M[1]*p[0]+M[5]*p[1]+M[9]*p[2]+M[13], M[2]*p[0]+M[6]*p[1]+M[10]*p[2]+M[14]]; }
  seat(i) { return seat(this.m, i); }
  /* 掛點的世界座標：殘骸噴火、機庫焊花都用這個 */
  mount(i) { const m = this.m, [, X, Y, Z] = m.def.slots[i], M = mul(trs(m.x, m.y+m.def.hip+this.bob, m.z, m.tyaw), trs(X, Y+this.off[i], Z)); return [M[12], M[13], M[14]]; }
}
