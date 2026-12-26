/* 戰場特效導演：把 battle 的事件與狀態翻成畫面與聲音。數值一律不碰，只讀。
   用法：for (const e of B.ev) warfx.event(e); 每幀 warfx.frame(dt, items)（暫停時 dt 傳 0）。 */
import { Geo } from './geo.js';
import { LOOK, lookOf, drawShots, rr, rv, pick, puffs, tongue, ADD, LIT, DEC, GLO, JET, JLT, BAR, STAR, SIDE, RING, HEXA, SCORCH, BEAM, WISP, SMOKE, GREY, CONC, MOLT } from './fx.js';
import { add, sub, norm, len, cross, dot, clamp, yawDir, yawOf, aimMat, trs, mul, hyp, xform } from './math.js';
import { WEAPONS } from './data.js';
import { DROP } from './battle.js';
import { perilAt } from './maps.js';
import { tide } from './world_dam.js';
import { GUNRIG } from './gunrig.js';
import { GUN_SCALE } from './mechview.js';
const R = Math.random, TAU = 6.2832, SZ = { L: .5, M: .8, H: 1.3 }, HOT = [1, .5, .15], ICE = [.45, .85, 1], ARCC = [.55, .65, 1], ACID = [.62, 1, .18], MEND = [.35, 1, .55], GOLD = [1, .76, .28], VIO = [.62, .32, 1], WARN = [1, .10, .05], SKYC = [.55, .82, 1], CHROME = [.86, .94, 1], FLM = [1, .36, .07], RED = [1, .16, .07], BLUE = [.10, .42, 1], teamC = t => t ? RED : BLUE;
const UP = [0, 1, 0], sc = (v, k) => [v[0]*k, v[1]*k, v[2]*k], mix = (a, b, t) => a.map((v, i) => v+(b[i]-v)*t);

const KIT = [[.22, 1, .42], [.20, .62, 1], [1, .42, .06]];      // 空投三種：維修、核心、超載
const OWN = { cast: 1, status: 1, burnaura: 1, land: 1 };

/* Geo.lathe 的三角形繞向與法線相反，雙面材質會把法線翻面，圓筒就全黑。上傳前逐面對齊 */
const wind = g => { const P = g.pos, N = g.nor, I = g.idx; for (let k = 0; k < I.length; k += 3) { const [a, b, c] = [I[k]*3, I[k+1]*3, I[k+2]*3], u = [P[b]-P[a], P[b+1]-P[a+1], P[b+2]-P[a+2]], v = [P[c]-P[a], P[c+1]-P[a+1], P[c+2]-P[a+2]]; if (dot(cross(u, v), [N[a]+N[b]+N[c], N[a+1]+N[b+1]+N[c+1], N[a+2]+N[b+2]+N[c+2]]) < 0) [I[k+1], I[k+2]] = [I[k+2], I[k+1]]; } return g; };

const BREATH = { col: [1, .42, .12], range: 46 };      // 龍息：借噴火槍的畫法放大
export class WarFX {
  constructor(app) { this.app = app; this.st = new Map(); this.wreck = []; this.t = 0; this.body = null; }
  get fx() { return this.app.fx; }
  get dust() { return this.app.map?.env?.dust || CONC; }
  H(x, z) { return this.app.map?.H ? this.app.map.H(x, z) : 0; }
  /* 彈體、穹頂的小模型，第一次用到才建 */
  models() {
    if (this.body) return this.body; const Q = this.app.R, m = new Geo(), s = new Geo(), k = new Geo(), d = new Geo();
    m.set({ c: [.26, .27, .25], r: .55, k: .5 }).lathe([[0, -.62], [.075, -.62], [.095, -.5], [.095, .22]], 12); m.set({ c: [.62, .16, .08], r: .5, k: .2 }).lathe([[.097, .22], [.097, .30]], 12); m.set({ c: [.10, .10, .10], r: .4, k: .6 }).lathe([[.095, .30], [.07, .48], [0, .62]], 12); m.set({ c: [.14, .14, .14], r: .6, k: .4 }).box(0, -.5, 0, .22, .11, .012); m.box(0, -.5, 0, .012, .11, .22);
    s.set({ c: [.20, .19, .16], r: .5, k: .6 }).lathe([[0, -.42], [.13, -.42], [.17, -.25], [.17, .12], [.10, .38], [0, .5]], 14); s.set({ c: [.55, .36, .14], r: .4, k: .8 }).lathe([[.176, -.16], [.176, -.06]], 14);
    k.set({ c: [.34, .36, .38], r: .35, k: .95 }).lathe([[0, -.9], [.03, -.9], [.03, .3], [.09, .32], [0, .9]], 8);
    d.set({ c: [1, 1, 1], t: 1, r: .2 }).lathe(Array.from({ length: 13 }, (_, i) => [Math.cos(i*Math.PI/24), Math.sin(i*Math.PI/24)]), 40); const X = trs(0, 0, 0, 0, -Math.PI/2);
    const c = new Geo(), w = new Geo(), b = new Geo(), o = new Geo(), n = new Geo(), f = new Geo(), g = new Geo(), dark = { c: [.10, .10, .11], r: .45, k: .6 }, st = { c: [.52, .54, .56], r: .30, k: .95 };
    /* 巡航彈：圓鈍鼻錐、平直短翼、X 尾翼、腹部進氣口 */
    c.set({ c: [.62, .67, .70], r: .6, k: 0 }).lathe([[0, -1], [.16, -1], [.21, -.8], [.235, -.3], [.235, .40]], 18); c.set({ c: [.86, .30, .12], r: .55, k: 0 }).lathe([[.238, .30], [.238, .46]], 18); c.set({ c: [.88, .89, .87], r: .5, k: 0 }).lathe([[.235, .40], [.21, .72], [.13, .96], [0, 1.06]], 18); c.set({ c: [.55, .85, 1], e: .9, r: .3 }).ball(0, .99, 0, .09, 10); c.set(dark).box(0, -.35, -.24, .20, .46, .12, .02); c.set({ c: [.78, .81, .82], r: .6, k: 0 }).box(0, -.05, 0, 1.44, .28, .04, .01); c.set({ c: [.82, .32, .14], r: .6, k: 0 }); for (const a of [.785, -.785]) c.at(0, -.84, 0, q => q.box(0, 0, 0, .92, .26, .035, .01, .8), a);
    /* 鋸片：平放，y 是轉軸 */
    w.set(st).lathe([[0, -.05], [.80, -.035], [.80, .035], [0, .05]], 28); w.set(dark).lathe([[0, .052], [.26, .075], [.30, .05]], 14); w.set({ c: [1, .62, .25], e: .8, r: .4 }).lathe([[.60, .046], [.68, .043]], 28); w.set(st); for (let i = 0; i < 16; i++) w.at(0, 0, 0, q => q.box(.88, 0, 0, .24, .05, .20, .01, .7), i*TAU/16);
    /* 彈道飛彈 */
    b.set({ c: [.86, .85, .80], r: .55, k: 0 }).lathe([[0, -2.2], [.30, -2.2], [.36, -2.0], [.36, .9]], 18); b.set(dark).lathe([[.365, -.9], [.365, -.7]], 18); b.lathe([[.365, .35], [.365, .45]], 18); b.set({ c: [.85, .16, .10], r: .5, k: 0 }).lathe([[.36, .9], [.33, 1.35], [.20, 1.95], [.06, 2.25]], 18); b.set(st).lathe([[.06, 2.25], [.03, 2.5], [0, 2.52]], 8); b.set({ c: [.78, .18, .11], r: .55, k: 0 }); for (const a of [0, TAU/4]) b.at(0, -1.8, 0, q => q.box(0, 0, 0, 1.5, .62, .05, .015, .55), a);
    o.set({ c: [1, 1, 1], t: 1, r: .2 }).lathe(Array.from({ length: 25 }, (_, i) => [Math.cos(-Math.PI/2+Math.PI*i/24), Math.sin(-Math.PI/2+Math.PI*i/24)]), 48);
    /* 地雷：扁盤加六根觸角，頂上一盞燈 */
    n.set({ c: [.30, .27, .22], r: .55, k: .6 }).lathe([[0, -.26], [.62, -.26], [.80, -.10], [.80, .08], [.55, .26], [0, .30]], 12); n.set({ c: [.55, .34, .10], r: .5, k: .3 }).lathe([[.805, -.05], [.805, .03]], 12); n.set(st); for (let i = 0; i < 6; i++) n.at(0, 0, 0, q => q.box(.88, .06, 0, .34, .07, .07, .02, .3), i*TAU/6); n.set({ c: [1, 1, 1], e: 1, t: 1 }).lathe([[.20, .29], [.17, .38], [0, .42]], 10);
    /* 浮游砲：機首朝 -Z，砲管、眼燈、兩側上反翼與噴口 */
    f.set({ c: [.62, .65, .68], r: .4, k: .5 }).box(0, .02, .02, .34, .24, .62, .06, .7, .8); f.set({ c: [.16, .18, .21], r: .45, k: .6 }).box(0, -.13, -.18, .13, .12, .72, .03); f.box(0, -.13, -.62, .08, .08, .30, .02); f.set({ c: [1, 1, 1], e: 1, t: 1 }).box(0, .04, -.30, .18, .055, .05, .01); f.box(0, -.13, -.78, .05, .05, .03, .01); for (const k of [-1, 1]) { f.set({ c: [.55, .58, .62], r: .4, k: .5 }).at(k*.18, .02, .08, q => q.box(k*.24, 0, 0, .48, .045, .30, .015, .8), 0, 0, k*.42); f.set({ c: [.15, .16, .18], r: .5, k: .6 }).box(k*.62, .22, .10, .12, .12, .40, .03); f.set({ c: [1, 1, 1], e: 1, t: 1 }).box(k*.62, .22, .31, .07, .07, .03, .01); }
    g.set({ c: [1, 1, 1], t: 1, r: .1 }).box(0, .5, 0, 1, 1, 1, .001);
    const l = new Geo(), e = new Geo(); l.set({ c: [.30, .33, .37], r: .4, k: .2 }); for (const k of [-1, 1]) { l.box(k*.30, 0, 0, .17, .17, 1.2, .05); l.box(0, 0, k*.52, .6, .17, .17, .05); }
    e.set({ c: [1, 1, 1], e: 1, t: 1, r: .3 }).lathe([[0, -1.5], [.62, 0], [0, 1.5]], 4);
    /* 補給艙：六角筒身、四隻緩衝腳、頂部降落架；發光帶吃隊色通道，用來分種類 */
    const p = new Geo(), hex = [[0, .30], [1.05, .30], [1.22, .55], [1.22, 2.30], [.98, 2.62], [0, 2.66]]; p.set({ c: [.40, .42, .38], r: .5, k: .45 }).lathe(hex, 6); p.set(dark).lathe([[1.245, .78], [1.245, .90]], 6); p.lathe([[1.245, 1.95], [1.245, 2.07]], 6); p.set({ c: [1, 1, 1], e: 1, t: 1, r: .3 }).lathe([[1.255, 1.25], [1.255, 1.60]], 6); p.lathe([[.30, 2.66], [.24, 2.96], [0, 3.0]], 10);
    for (let i = 0; i < 4; i++) p.at(0, 0, 0, q => { q.set(dark).box(1.35, .55, 0, .20, 1.05, .20, .03); q.set(st).box(1.52, .08, 0, .62, .14, .50, .03); q.set({ c: [.75, .45, .08], r: .5, k: .4 }).box(1.36, 1.55, 0, .14, 1.1, .34, .03); }, i*TAU/4+TAU/8);
    return this.body = { pod: Q.mesh(wind(p)), link: Q.mesh(l), gem: Q.mesh(wind(e)), cruise: Q.mesh(wind(c)), saw: Q.mesh(wind(w)), icbm: Q.mesh(wind(b)), orb: Q.mesh(wind(o)), mine: Q.mesh(wind(n)), drone: Q.mesh(wind(f)), panel: Q.mesh(wind(g)), missile: Q.mesh(wind(m)), shell: Q.mesh(wind(s)), spike: Q.mesh(wind(k)), dome: Q.mesh(d), aim: (p, n, z) => mul(aimMat(p, n, z), X) };
  }
  snd(k, p, o) { this.app.snd?.play?.(k, p, o); }
  hitSnd(surf, kind, p, size, splash) { const s = this.app.snd; if (s?.hit) s.hit(surf, kind, p, size, splash); else s?.play?.(splash ? 'boom' : 'pop', p); }
  shake(v, p, r = 60) { const fx = this.fx, k = p ? Math.max(0, 1-fx.far(p)/r) : 1; if (k > 0) fx.shake = Math.min(1, fx.shake+v*k); }
  view(m) { return m && this.app.vs?.get(m.uid); }
  center(m) { return [m.x, m.y+m.def.h*.55, m.z]; }
  muz(m, w, o) { try { const p = this.view(m)?.muzzle(w.slot); if (p && p.every(Number.isFinite)) return p; } catch { /* 骨架還沒載入 */ } return o || this.mount(m, w.slot); }
  mount(m, i) { const s = m.def.slots[i]; if (!s) return [m.x, m.y+m.def.h*.8, m.z]; const c = Math.cos(m.tyaw), n = Math.sin(m.tyaw), [, x, y, z] = s; return [m.x+x*c+z*n, m.y+m.def.hip+y, m.z-x*n+z*c]; }
  state(m) { let s = this.st.get(m.uid); if (!s) this.st.set(m.uid, s = { m, beam: {}, ac: {}, foot: [m.x, m.z] }); return s; }
  /* 自己的機體就在鏡頭正前方：身上的火與煙減到三分之一、變淡、往後下方散，不擋視線 */
  thin(m, me) { const fx = this.fx; if (m !== me || fx.far(this.center(m)) > 26) return; fx.q *= .34; fx.dim = .4; fx.back = sc(yawDir(m.tyaw), -2.5); }
  /* 每秒 rate 次的機率取樣 */
  tick(rate, dt, p) { const n = this.fx.n(1, p)*rate*dt; return (n|0)+(R() < n%1 ? 1 : 0); }
  /* 機體表面上的隨機一點 */
  skin(m, k = 1) { const a = R()*TAU, h = rr(.15, .84), r = m.def.r*k*(h < .45 ? .75 : rr(.95, 1.12)); return [m.x+Math.cos(a)*r, m.y+m.def.h*h, m.z+Math.sin(a)*r]; }

  event(e) {
    const fx = this.fx; if (!fx) return; const f = this['on_'+e.k]; if (!f) return; const me = this.app.me?.mech, q = fx.q, mine = e.m && e.m === me; if (mine && OWN[e.k]) this.thin(e.m, me);
    try { f.call(this, e, mine); } finally { fx.q = q; fx.dim = 1; }
  }
  /* ---------- 開火 ---------- */
  on_fire({ m, w, o, dir }, mine) {
    const fx = this.fx, d = w.d, v = this.view(m), L = lookOf(d.id ? d : { ...d, id: w.id }), p = this.muz(m, w, o), mk = w.mk || 1, s = L.s*(1+.14*(mk-1)); if (L.f === 'silo') dir = UP; if (v?.kick && w.slot >= 0) v.kick[w.slot] = Math.min(.7, (v.kick[w.slot] || 0)+{ L: .17, M: .21, H: .7 }[d.size]*(d.rate > 8 ? .5 : 1.4)*(d.beam ? 0 : 1)); this.snd(w.id, o, { own: mine });
    if (mine) fx.shake = Math.min(1, fx.shake+(d.beam || d.mode === 'flame' ? .012 : { L: .02, M: .05, H: d.rate > 8 ? .045 : .42 }[d.size]));
    if (d.mode === 'flame') return L.cold ? this.frost(m, p, dir, L.s, d) : this.flame(m, p, dir, L.s, d); if (d.beam) return; fx.muzzle(p, dir, d.col, s, L); if (mk > 1 && fx.n(d.rate > 6 ? .4 : 1, p)) { const g = mk > 2 ? GOLD : ICE; fx.add({ p: add(p, dir, .3*s), y: ADD+RING, s: .2, e: Math.min(1.5, (.5+.25*mk)*s), eo: 2, c: g, a: .4+.15*mk, l: .13, pri: 1 }); fx.sparks(p, (mk > 2 ? 7 : 3)*s, g, 15, dir, { jit: .35, l: .6, s: 1.3 }); }      // MK II 藍環、MK III 金環
    if (L.f === 'mg' || L.f === 'gun') fx.light(p, [1, .7, .35], 7+s*5, 1.5+s, .05);
    if (L.cas && fx.n(d.rate > 12 ? .5 : 1, p)) { const side = (m.def.slots[w.slot]?.[1] || 0) < -.1 ? -1 : 1; fx.casing(add(p, dir, -1.3*s-.6), sc(yawDir(m.tyaw-Math.PI/2), side), L.cas); }
    if (s > 1.2 && p[1]-this.H(p[0], p[2]) < 7 && L.f !== 'laser') { const g = add(p, dir, 2); g[1] = this.H(g[0], g[2])+.1; fx.dust(g, s*.55, this.dust); }       // 重砲口壓揚塵
    if (L.f === 'rocket' || L.f === 'mortar') for (let i = fx.n(2*s, p); i > 0; i--) fx.puff(add(this.mount(m, w.slot), dir, -1.2), sc(dir, -rr(3, 8)), .25*s, 1.0*s, [.40, .38, .35], .35, rr(.6, 1.3), { d: .90 });
  }
  /* 噴火：近端藍白噴流、中段明亮火舌、末端捲成黑煙 */
  flame(m, p, dir, s, d) {
    const fx = this.fx, V = d.range*2.15, u = norm(cross(dir, UP)); fx.light(add(p, dir, 5), d.col, 20+s*8, 3+s*2, .14); fx.light(add(p, dir, d.range*.55), d.col, 22+s*6, 2.4+s*1.4, .14);
    fx.add({ p, y: JET+SIDE, dx: sc(dir, rr(3, 4.5)*s), s: .42*s, c: [.65, .75, 1], a: 2.2, l: .09, pri: 1 }); fx.add({ p: add(p, dir, .5), y: JET+SIDE, dx: sc(dir, rr(9, 13)*Math.sqrt(s)), s: 1.05*s, c: [1, .55, .2], a: 1.5, l: .11, pri: 1 });
    for (let i = fx.n(13+s*6, p); i > 0; i--) { const t0 = R()*.1, sp = V*rr(.75, 1.05), v = add(add(sc(dir, sp), u, rr(-.075, .075)*sp), UP, rr(-.05, .06)*sp); fx.puff(add(p, v, t0*.8), v, rr(.3, .5)*s, rr(1.4, 2.6)*Math.sqrt(s), SMOKE, .62, rr(.5, .82), { h: rr(1.15, 1.5), hl: rr(.72, .92), er1: .6, d: .963, g: -3.5, w: rr(-3, 3), eo: 1.2, fi: .03 }); }
    for (let i = fx.n(4+s*2, p); i > 0; i--) { const sp = V*rr(.7, 1), v = add(add(sc(dir, sp), u, rr(-.05, .05)*sp), UP, rr(-.03, .04)*sp); fx.add({ p: add(p, v, R()*.08), v, y: ADD+pick(puffs), s: .22*s, e: rr(1, 1.7)*Math.sqrt(s), c: d.col, a: rr(.55, .9), l: rr(.3, .5), d: .965, w: rr(-4, 4) }); }
    for (let i = fx.n(3*s, p); i > 0; i--) fx.add({ p: [...p], v: add(sc(dir, V*rr(.4, .9)), rv(3)), s: rr(.03, .05), c: MOLT, a: 4, l: rr(.5, 1), g: 12, d: .97, y: 3, sv: .02, fl: 1 });
    const h = this.app.map?.ray?.(p, add(p, dir, d.range)), e = add(p, dir, d.range*(h ?? .8)); if (R() < .5) { const g = [e[0], this.H(e[0], e[2]), e[2]]; if (e[1]-g[1] < 3) { fx.decal(g, UP, rr(1.2, 2.2)*s, SCORCH, [.018, .016, .015], .5, 18); this.fire(g, .8*s, 1.4, 9); } if (h != null) for (let i = fx.n(3, e); i > 0; i--) fx.fire(add(e, dir, -.6), add(rv(5), UP, 2), .5*s, 1.6*s, rr(.4, .8)); }
  }
  /* 極低溫噴流：白霧貼著射線往前滾，夾著冰晶，末端往下沉，地上留霜 */
  frost(m, p, dir, s, d) {
    const fx = this.fx, V = d.range*2.1, u = norm(cross(dir, UP)), W = [.42, .66, .88]; fx.light(add(p, dir, 4), d.col, 18+s*6, 3, .14); fx.light(add(p, dir, d.range*.5), d.col, 20, 1.8, .14);
    fx.add({ p, y: JET+SIDE, dx: sc(dir, rr(5, 7)*s), s: .55*s, c: [.85, .96, 1], a: 2.2, l: .10, pri: 1 }); fx.add({ p: add(p, dir, .5), y: JET+SIDE, dx: sc(dir, rr(13, 18)), s: 1.3*s, c: d.col, a: .9, l: .12, pri: 1 });
    for (let i = fx.n(11+s*5, p); i > 0; i--) { const t0 = R()*.1, sp = V*rr(.7, 1.05), v = add(add(sc(dir, sp), u, rr(-.075, .075)*sp), UP, rr(-.05, .06)*sp); fx.puff(add(p, v, t0*.8), v, rr(.28, .5)*s, rr(1.6, 2.8)*Math.sqrt(s), R() < .3 ? [.32, .56, .84] : R() < .5 ? [.78, .90, 1] : W, rr(.45, .66), rr(.55, 1), { d: .960, g: 4.5, w: rr(-3, 3), eo: 1.2, wisp: R() < .45 }); }
    for (let i = fx.n(5+s*2, p); i > 0; i--) { const sp = V*rr(.7, 1), v = add(add(sc(dir, sp), u, rr(-.05, .05)*sp), UP, rr(-.04, .04)*sp); fx.add({ p: add(p, v, R()*.08), v, y: ADD+WISP, s: .3*s, e: rr(1, 1.8), c: d.col, a: rr(.35, .6), l: rr(.3, .5), d: .965, w: rr(-4, 4) }); }
    for (let i = fx.n(8*s, p); i > 0; i--) fx.add({ p: [...p], v: add(sc(dir, V*rr(.4, 1)), rv(4)), s: rr(.03, .075), c: [.8, .95, 1], a: rr(2, 4.5), l: rr(.4, .9), g: 7, d: .97, y: 3, sv: .012, fl: 1 });
    const h = this.app.map?.ray?.(p, add(p, dir, d.range)), e = add(p, dir, d.range*(h ?? .8)), g = [e[0], this.H(e[0], e[2]), e[2]]; if (R() < .55 && e[1]-g[1] < 3.5) { fx.decal(g, UP, rr(1.4, 2.6)*s, SCORCH, [.40, .66, .90], .7, 14); for (let i = fx.n(4, g); i > 0; i--) { const a = R()*TAU; fx.puff(add(g, UP, .3), [Math.cos(a)*3, rr(.1, .6), Math.sin(a)*3], .5, rr(1.6, 2.6), W, .34, rr(1, 2), { d: .93, wisp: 1 }); } }
    if (h != null) for (let i = fx.n(3, e); i > 0; i--) fx.chunk(add(e, dir, -.4), add(rv(5), UP, 3), rr(.05, .14), [.7, .85, .95], 1);
  }
  /* 地面餘火 */
  fire(p, r, l, rate, c = FLM) {
    const fx = this.fx; fx.emit(l, rate, u => { const a = R()*TAU, k = Math.sqrt(R())*r, z = (1-u*.65)*Math.sqrt(r); fx.add({ p: add(p, [Math.cos(a)*k, .35*z, Math.sin(a)*k]), v: [rr(-.3, .3), rr(1, 2.4), rr(-.3, .3)], y: ADD+tongue(), s: rr(.4, .8)*z, e: .25*z, asp: rr(1.3, 1.8), r: rr(-.18, .18), c, a: rr(1.2, 2.2), l: rr(.28, .5), fi: .2 }); if (R() < .22) fx.puff(add(p, [Math.cos(a)*k, z*1.3, Math.sin(a)*k]), [rr(-.3, .5), rr(1.8, 3.4), rr(-.3, .3)], .5*z, 1.9*z, SMOKE, .5, rr(1.5, 3), { h: .5, hl: .15, d: .99 }); if (R() < .12) fx.light(add(p, UP, .8), c, 9+r*3, 1.6*z, .2); });
  }

  /* ---------- 光束 ---------- */
  on_ray(e, mine) {
    const { m, w } = e, fx = this.fx, d = w.d, L = lookOf(d.id ? d : { ...d, id: w.id }), a = e.chain ? e.o : this.muz(m, w, e.o), b = e.p, u = norm(sub(b, a)), D = len(sub(b, a)), c = d.col, bw = (L.bw || .1)*(1+.16*((w.mk || 1)-1)), n = e.n || sc(u, -1), hit = e.hit || e.wall || e.surf, surf = e.surf || (e.hit ? 'mech' : 'wall');
    if (L.beam === 'cont') { this.state(m).beam[w.slot] = { w, b: [...b], n, surf: hit ? surf : null, L, c, t: .16 }; if (hit) { if (d.id === 'sunlance' || L.bw > .2) fx.hitEng(b, n, u, surf, c, .55, this.dust); else if (R() < .6) fx.hitEng(b, n, u, surf, c, .28+(w.heat || 0)*.3, this.dust); if (R() < .35) this.hitSnd(surf, d.kind, b, d.size); this.brand(m, w, d, b, n, c, surf); } return; }
    if (L.beam === 'pulse') { fx.beam(a, b, c, bw*1.6, .13); fx.beam(a, b, c, bw*4.6, .09, { al: .6 }); if (hit) fx.hitEng(b, n, u, surf, c, .62, this.dust); }
    else if (L.beam === 'arc') { const k = e.chain ? .7 : 1; fx.bolt(a, b, c, bw*k, .16); fx.bolt(a, b, c, bw*.6*k, .12, { amp: .3 }); if (bw > .15) fx.bolt(a, b, [.75, .8, 1], bw*.45, .2, { amp: .42 }); fx.light(mix(a, b, .5), c, 16, 2.5, .1); if (hit) { fx.hitEng(b, n, u, surf, c, .62+bw, this.dust); fx.arcs(b, 2+bw*6, c, 6, .05); if (surf !== 'mech' && surf !== 'shield') for (let i = 0; i < 2; i++) fx.bolt(add(b, n, .1), add(add(b, n, .15), cross(n, norm(rv(1))), rr(1.2, 2.6)), c, .03, .12); } }
    else {
      const big = bw > .2, nul = L.beam === 'null', cc = nul ? [.42, .5, 1] : c; fx.beam(a, b, [.92, .95, 1], bw*.7, .2, { al: 7 }); fx.beam(a, b, cc, bw*2, big ? .75 : .5, { thin: 1, al: 3.6 }); fx.beam(a, b, cc, bw*6, big ? .4 : .26, { al: 1 }); if (big) for (let i = 0; i < 3; i++) fx.after(.03+i*.05, () => fx.bolt(a, b, cc, .07, .16, { amp: .07 })); fx.light(mix(a, b, .15), cc, 26, 6, .2); fx.light(mix(a, b, .6), cc, 26, 4, .2);
      const N = Math.min(fx.n(big ? 60 : 36), D*1.2|0), r0 = norm(cross(u, UP)), r1 = cross(u, r0); for (let i = 0; i < N; i++) { const t = (i+R())/N, g = t*D*.55, q = add(add(add(a, u, t*D), r0, Math.cos(g)*bw*1.5), r1, Math.sin(g)*bw*1.5), o = add(sc(r0, Math.cos(g)), r1, Math.sin(g)); if (nul) { if (i % 3 === 0) fx.bolt(q, add(add(q, u, rr(1, 3)), rv(1.3)), cc, .035, rr(.12, .3)); } else fx.add({ p: q, v: add(sc(o, rr(.5, 1.6)), u, rr(0, 3)), s: rr(.04, .09)*(big ? 1.4 : 1), c: cc, a: 2.6, l: rr(.3, .8), d: .96 }); if (i % 2 === 0) fx.add({ p: add(a, u, t*D), v: add(rv(.35), UP, .3), y: JLT+WISP, dx: sc(u, D/N*2.6), s: .10+bw*.5, e: bw*2, c: [.52, .52, .58], a: .30, l: rr(.7, 1.5) }); }
      if (big) this.shake(.35, a, 40); if (hit) { const k = big ? 2.4 : 1.4; if (nul) this.collapse(b, cc); if (nul || surf === 'shield') fx.plasmaBoom(b, big ? 1.9 : 1.1, cc, { n, surf }); else { fx.hitKin(b, n, u, surf, k, this.dust, [1, .72, .5]); fx.boom(b, big ? 1.35 : .7, HOT, this.dust, { n, surf }); fx.shock(b, n, big ? 3.4 : 2, cc, 1.4, .3); fx.arcs(b, 1.4, cc, 4, .04); if (surf !== 'mech') { fx.decal(b, n, big ? 1.1 : .6, SCORCH, cc, 2.4, 1.6, 1); } } if (big) this.shake(.4, b, 50); }
    }
    if (hit) this.hitSnd(surf, d.kind, b, d.size, L.beam === 'rail' && bw > .2);
  }

  /* 持續光束燒穩之後的招牌效果。每把槍各記一個冷卻，不會每幀都放 */
  brand(m, w, d, b, n, c, surf) {
    if ((w.heat || 0) < .5) return; const T = this.brands ||= new Map(), k = m.uid+':'+w.slot; if (this.t-(T.get(k) ?? -9) < (d.id === 'sunlance' ? .55 : .7)) return; T.set(k, this.t); const fx = this.fx, g = this.gp(b);
    if (d.id === 'sunlance') {      /* 陽炎：天頂落下一道光柱，地面燒出日輪 */
      fx.add({ p: g, y: JET+BEAM, dx: [0, 46, 0], s: 1.9, c: GOLD, a: 2.2, l: .5, pri: 1 }); fx.add({ p: g, y: JET+BEAM, dx: [0, 46, 0], s: .55, c: [1, .96, .82], a: 4, l: .34, pri: 1 }); fx.add({ p: add(g, UP, .2), y: GLO+RING, s: 1, e: 7, eo: 2, c: GOLD, a: 2, l: .6, pri: 1 }); fx.light(add(g, UP, 3), GOLD, 26, 9, .4);
      for (let i = fx.n(9, g); i > 0; i--) { const a = R()*TAU; fx.fire(add(g, [Math.cos(a)*1.6, .3, Math.sin(a)*1.6]), [Math.cos(a)*3, rr(4, 9), Math.sin(a)*3], .4, rr(.8, 1.4), rr(.5, .9), { pri: 1 }); } this.shake(.14, g, 45);
    } else if (d.id === 'drill') {      /* 鑽束：灌滿就噴一圈熔環 */
      fx.shock(b, n, 3.2, c, 1.6, .26); fx.sparks(b, 30, MOLT, 18, n, { jit: .9, l: 1.2, s: 1.7 }); fx.add({ p: [...b], y: ADD+STAR, s: 3, c, a: 3.4, l: .12, pri: 1 }); fx.light(b, c, 18, 7, .2);
    } else if (d.id === 'leech') for (let i = 0; i < 3; i++) fx.after(i*.05, () => fx.bolt(b, this.center(m), c, .07, .2, { amp: .12 }));
  }
  /* 虛無：黑核向內吸，再反彈成一圈白藍激波 */
  collapse(p, c) {
    const fx = this.fx; for (const k of [0, 1, 2]) fx.add({ p: [...p], y: LIT+k, s: 1.5, e: -1.1, c: [0, 0, 0], a: 1, l: .34, fi: .05, er: 0, er1: .1, w: k*4-4, pri: 1 }); for (let i = 0; i < 3; i++) fx.add({ p: [...p], y: ADD+RING, s: 4.6-i, e: -4+i, eo: 1.4, c, a: .9, l: .24+i*.05, pri: 1 });
    for (let i = fx.n(26, p); i > 0; i--) { const u = norm(rv(1)), k = rr(3, 5.5), l = rr(.2, .34); fx.add({ p: add(p, u, k), v: sc(u, -k/l), s: rr(.05, .1), c, a: 4, l, y: 3, sv: .05, pri: 1 }); }
    fx.after(.3, () => { fx.shock(p, null, 7, [.8, .9, 1], 2.4, .32); fx.add({ p: [...p], y: ADD+STAR, s: 5, c, a: 4, l: .14, pri: 1 }); fx.arcs(p, 2.6, c, 10, .06); fx.light(p, c, 28, 9, .3); this.shake(.25, p, 55); });
  }

  /* ---------- 命中 ---------- */
  on_boom(e) {
    const { p, d } = e, fx = this.fx, id = e.id || d.id, L = LOOK[id] || lookOf(d), c = d.col, u = e.dir || [0, -1, 0], n = e.n || sc(u, -1), surf = e.surf || (e.hit ? 'mech' : 'ground'), o = { n, surf: e.air ? null : surf, air: e.air }, sz = d.size || 'M';
    if (d.pellets) fx.q *= .5; else if (d.rate > 12) fx.q *= .75;
    if (L.shot === 'star') { fx.starBurst(p, 4.3, c, o); this.shake(.8, p, 85); this.pulses?.push({ o: [p[0], this.H(p[0], p[2])+.2, p[2]], r: 9, t: 0, l: .45, c }); }
    else if (L.shot === 'well') { fx.plasmaBoom(p, 1.5, c, o); fx.add({ p: [...p], y: ADD+RING, s: 6, e: -5.4, c, a: .5, l: .3, pri: 1 }); this.shake(.2, p, 45); }
    else if (id === 'judge') { fx.nuke(p, 5.2, this.dust, o); this.shake(1, p, 120); }
    else if (id === 'hound' && surf !== 'shield') { fx.nuke(p, 3.4, this.dust, o); this.shake(.8, p, 90); }
    else if (L.shot === 'saw') { if (!e.air) { fx.hitKin(p, n, u, surf, 1.5, this.dust); fx.sparks(p, 34, MOLT, 20, n, { jit: .9, l: 1.2 }); fx.light(p, [1, .7, .35], 12, 5, .12); fx.shock(p, n, 1.8, [1, .8, .5], .8, .18); for (let i = fx.n(4, p); i > 0; i--) fx.chunk(p, add(sc(n, rr(3, 9)), rv(5)), rr(.05, .12), [.5, .5, .52], 1.6, { tr: 1 }); this.shake(.12, p, 30); } }
    else if (L.shot === 'plasma') { fx.plasmaBoom(p, id === 'dragon' ? 2.5 : 1.35, c, o); this.shake(id === 'dragon' ? .3 : .1, p, 45); }
    else if (L.shot === 'acid') { if (d.splash) { fx.acidBoom(p, id === 'plague' ? 2.7 : 1.9, c, o); this.shake(.12, p, 40); } else if (!e.air) { fx.hitAcid(p, n, surf, c, .8); if (R() < .5) fx.puff(add(p, n, .3), add(sc(n, 1.6), [0, 1, 0]), .5, rr(1.3, 2), [.10, .30, .04], .62, rr(.6, 1.1), { d: .94 }); } }
    else if (d.splash) {
      const s = { bell: 3.1, rain: 2.9, hive: 1.55, salvo: 1.3, kite: 1.6, volley: 1.5, lob: 1.75, cracker: 1.3, swarm: .85, caltrop: 1.7, wisp: 1.3, anvil: 2.2, cruise: 2.2, hound: 3, kiku: d.split === 0 ? 2.1 : 2.9 }[id] || { L: 1.2, M: 1.6, H: 2.6 }[sz]; if (surf === 'shield' && !e.air) { fx.hex(p, n, s*1.4, ICE, 1.4); fx.boom(add(p, n, .5), s*.75, HOT, this.dust, { n, air: 1 }); } else fx.boom(p, s, c, this.dust, o); if (id === 'cruise' || id === 'wisp') { const z = id === 'cruise' ? 1 : .55; for (let i = 0; i < 3; i++) fx.after(.07+i*.08, () => fx.boom(add(p, [rr(-2.4, 2.4)*z, rr(.4, 2.2)*z, rr(-2.4, 2.4)*z]), rr(.9, 1.4)*z, HOT, this.dust, { air: 1 })); fx.shock(p, n, 7*z, c, 1.6, .34); } this.shake(s > 2.4 ? .6 : s*.12, p, 25+s*16);
    } else if (!e.air) { fx.hitKin(p, n, u, surf, L.cal || .5, this.dust); if (L.shot) { fx.arcs(p, .9*L.cal, c, 3, .03); fx.add({ p: add(p, n, .1), y: ADD+STAR, s: 1.2*L.cal, c, a: 2, l: .1 }); } }
    if (e.air && !d.splash) return; if (!d.pellets || R() < .3) this.hitSnd(e.air ? 'ground' : surf, d.kind || 'kin', p, sz, !!d.splash);
  }
  on_hurt(e, mine) {
    const { m, by, v, at } = e, app = this.app, fx = this.fx, me = app.me?.mech; if (by && by === me && by !== m) this.snd(e.back || e.part != null && e.kind === 'kin' && v > m.max*.02 ? 'crit' : 'ding');
    if (mine) { const k = v/m.max; if (!e.dot || R() < .3) this.snd('hitme'); if (app.R) app.R.dmg = Math.min(.8, (app.R.dmg || 0)+k*(e.dot ? 1.5 : 4)+(e.dot ? .01 : .04)); fx.shake = Math.min(1, fx.shake+k*(e.dot ? .3 : 3)); }
    if (e.dome && e.src && at) { const g = this.app.B?.mechs.find(q => q.dome && q.team === m.team && hyp(q.x-m.x, q.z-m.z) <= q.dome.r); if (g) { const o = [g.x, g.y, g.z], q = this.sphere(e.src, at, o, g.dome.r); if (q) fx.hex(q, norm(sub(q, o)), 2.2, ICE, 1.4); } }
    if (by?.ab?.id === 'drain' && by.ab.on > 0 && at) { const T = this.center(by), l = len(sub(T, at)), t = clamp(l/55, .25, .8); for (let i = fx.n(Math.min(8, 2+v/90), at); i > 0; i--) fx.add({ p: [...at], v: add(sc(sub(T, at), 1/t), rv(4)), y: ADD+WISP, s: rr(.25, .5), c: [1, .10, .08], a: 1.8, l: t }); }
    if (e.back && !e.dot && at) fx.sparks(at, 10, [1, .8, .55], 14, null, { jit: 1 });
  }
  /* 線段與球的第一個交點 */
  sphere(a, b, o, r) { const d = sub(b, a), f = sub(a, o), A = dot(d, d), B = 2*dot(f, d), C = dot(f, f)-r*r, D = B*B-4*A*C; if (D < 0 || A < 1e-6) return null; const t = (-B-Math.sqrt(D))/(2*A); return t >= 0 && t <= 1 ? add(a, d, t) : null; }

  /* ---------- 部位、狀態、死亡 ---------- */
  on_part({ m, w, p }) { const fx = this.fx, q = p && len(sub(p, this.center(m))) < 12 ? p : this.mount(m, w.slot); fx.boom(q, 1.15, HOT, this.dust, { air: 1, surf: 'mech' }); fx.sparks(q, 30, MOLT, 13, UP, { jit: 1 }); for (let i = fx.n(7, q); i > 0; i--) fx.chunk(q, add(rv(7), UP, 6), rr(.09, .22), [.11, .11, .12], 2.4, { tr: 1 }); fx.arcs(q, 1.3, ARCC, 6, .035); this.snd('part', q); if (m === this.app.me?.mech) fx.shake = Math.min(1, fx.shake+.5); }
  on_fixed({ m, w }) { const fx = this.fx, p = this.mount(m, w.slot); fx.light(p, MEND, 9, 3, .4); fx.add({ p, y: ADD+RING, s: .3, e: 1.7, eo: 2, c: MEND, a: 1.2, l: .4 }); for (let i = fx.n(10, p); i > 0; i--) fx.add({ p: add(p, rv(.7)), v: [0, rr(1, 2.6), 0], s: rr(.04, .08), c: MEND, a: 2.4, l: rr(.4, .9) }); this.snd('fixed', p); }
  on_status({ m, s, on }) {
    if (!on || s === 'slow') return; const fx = this.fx, c = this.center(m), h = m.def.h; const S = this.app.snd; if (S?.status) S.status(s, c); if (s === 'emp') { fx.shock(c, null, h*.8, ARCC, 1.6, .35); fx.light(c, ARCC, 18, 6, .3); fx.arcs(c, h*.5, ARCC, 12, .05); }
    if (s === 'burn') { for (let i = fx.n(8, c); i > 0; i--) fx.fire(this.skin(m), add(rv(1.5), UP, 3), .4, 1.2, rr(.4, .9)); fx.light(c, HOT, 14, 4, .3); } if (s === 'acid') { fx.vapour(c, 7, 1, ACID); for (let i = fx.n(14, c); i > 0; i--) fx.drop(this.skin(m), rv(3), ACID, rr(.05, .09)); }
    if (s === 'root') { const a0 = R()*TAU, st = this.state(m); st.anc = [0, 1, 2, 3, 4].map(i => { const a = a0+i*TAU/5+rr(-.2, .2), r = m.def.r*rr(1.35, 1.8), x = m.x+Math.cos(a)*r, z = m.z+Math.sin(a)*r; return [x, this.H(x, z), z]; }); for (const p of st.anc) { fx.sparks(p, 7, ICE, 7, UP); fx.dust(p, .4, this.dust); } fx.shock([m.x, m.y+.2, m.z], UP, m.def.r*1.9, ICE, 1.2, .4); }
  }
  on_kill({ m, id }) {
    const own = this.finish(m, WEAPONS[id] && { ...WEAPONS[id], id });
    const fx = this.fx, h = m.def.h, c = this.center(m), g = [m.x, this.H(m.x, m.z), m.z], v = this.view(m), lib = this.app.lib; this.snd('death', c); this.shake(1, c, 75); this.st.delete(m.uid); if (!own) fx.death(c, h, this.dust); fx.shock(g, UP, h*1.7, [1, .8, .6], .32, .4);
    const low = c[1]-g[1] < h; if (low && !own) { fx.decal(g, UP, h*.75, SCORCH, [.014, .013, .012], .95, 60); fx.dust(g, h*.38, this.dust); this.fire(g, m.def.r*.95, 8, 24); fx.emit(9, 5, u => fx.puff(add(g, [rr(-1, 1), h*.25, rr(-1, 1)]), [rr(.2, 1), rr(2.6, 4.4), rr(-.4, .4)], h*.14, h*rr(.35, .55), SMOKE, .62*(1-u*.5), rr(2.4, 4), { h: .4, hl: .12, d: .995 })); for (let i = 0; i < 4; i++) fx.after(rr(1.2, 5), () => { const p = add(g, [rr(-1.5, 1.5), rr(.6, 1.6), rr(-1.5, 1.5)]); fx.boom(p, rr(.5, .9), HOT, this.dust, { air: 1 }); this.snd('pop', p); }); }
    /* 殘骸用真的機體零件：軀幹塌下來，武器炸飛 */
    const parts = [], A = lib?.mech?.(m.id, v?.lo), T = [m.vx || 0, 0, m.vz || 0]; if (A?.torso) parts.push([A.torso, add(g, UP, m.def.hip), add(T, [rr(-1, 1), 3, rr(-1, 1)]), 1, m.def.r*.62, .35]); if (A?.hips) parts.push([A.hips, add(g, UP, m.def.hip*.7), add(T, rv(1.5)), 1, m.def.r*.35, .5]); for (const w of m.w) { const G = w && lib?.gun?.(w.id); if (G?.mesh) { const p = this.mount(m, w.slot), u = norm(sub(p, c)); parts.push([G.mesh, p, [u[0]*rr(4, 9), rr(8, 14), u[2]*rr(4, 9)], .85, .35, 4]); } } const foot = A?.foot || A?.shin; if (foot) for (const s of [-1, 1]) parts.push([foot, add(g, [s*m.def.r*.6, .6, 0]), [s*rr(2, 6), rr(5, 9), rr(-5, 5)], 1, .5, 3]);
    for (const [mesh, p, vel, k, r, w] of parts) this.wreck.push({ mesh, p: [...p], v: vel, k, r, a: [m.tyaw, 0, 0], w: [rr(-.5, .5)*w, rr(-1, 1)*w, rr(-1, 1)*w], t: 0, l: rr(7.5, 9), team: teamC(m.team) }); if (this.wreck.length > 40) this.wreck.splice(0, this.wreck.length-40);
  }

  /* 取代火球的彩色爆霧 */
  cloud(c, h, L, k) {
    const fx = this.fx; fx.light(c, k, 26, 9, .5); fx.add({ p: [...c], y: ADD+STAR, s: h*.8, c: k, a: 4, l: .12, pri: 1 }); fx.add({ p: [...c], s: h*1.3, c: k, a: 1.6, l: .3, pri: 1 });
    for (let i = fx.n(30, c); i > 0; i--) { const u = norm(rv(1)); fx.puff(add(c, u, h*rr(.05, .3)), sc(u, h*rr(.5, 1.5)), h*rr(.12, .2), h*rr(.24, .42), pick(L), .8, rr(1, 2.4), { d: .92, pri: 1 }); } fx.sparks(c, 36, k, 15, UP, { jit: 1, l: 1.2, s: 1.6 });
  }
  /* 最後一擊的武器決定死法：能量殛死爬滿電弧、酸液融化、低溫凍碎 */
  finish(m, d) {
    if (!d) return; const fx = this.fx, c = this.center(m), h = m.def.h, k = d.col || HOT;
    if (lookOf(d).f === 'spew') { fx.acidBoom(c, h*.6, k, { surf: 'mech' }); this.cloud(c, h, [[.10, .34, .03], [.20, .46, .05], [.05, .16, .03]], k); fx.acidBoom(this.gp(c), h*.4, k, { surf: 'ground' }); return true; }
    if (lookOf(d).cold) { for (let i = fx.n(34, c); i > 0; i--) fx.chunk(add(c, rv(h*.3)), add(rv(9), UP, 4), rr(.12, .34), pick([[.7, .86, .96], [.45, .68, .88], [.9, .97, 1]]), 2.2, { pri: 1 }); fx.shock(c, null, h*1.5, ICE, 1.6, .4); this.cloud(c, h, [[.62, .84, 1], [.36, .62, .92], [.85, .95, 1]], ICE); fx.decal(this.gp(c), UP, h*.9, SCORCH, [.5, .74, .95], .85, 40); return true; }
    if (d.kind === 'eng') { fx.plasmaBoom(c, h*.4, k, { air: 1 }); for (let i = 0; i < 6; i++) fx.after(i*.11, () => { fx.arcs(c, h*.55, k, 7, .06); const a = R()*TAU, q = [c[0]+Math.cos(a)*h*.9, 0, c[2]+Math.sin(a)*h*.9]; q[1] = this.H(q[0], q[2]); fx.bolt(c, q, k, .08, .16, { amp: .2 }); }); fx.add({ p: this.gp(c), y: JET+BEAM, dx: [0, 40, 0], s: 1.4, c: k, a: 1.8, l: .6, pri: 1 }); }
  }

  /* ---------- 技能 ---------- */
  on_cast({ m, id }) {
    const fx = this.fx, c = this.center(m), g = [m.x, m.y+.1, m.z], h = m.def.h, d = this.dust, F = yawDir(m.tyaw); this.snd({ shield: 'shieldUp', dome: 'shieldUp', dash: 'jet', leap: 'jet', hover: 'jet', blitz: 'jet' }[id] || 'cast', c);
    const ring = (r, k, a = 1.6, l = .5) => fx.add({ p: add(g, UP, .25), y: GLO+RING, s: 1, e: r, eo: 2.2, c: k, a, l, pri: 1 }), vent = (k, n = 10, sp = 5) => { for (let i = fx.n(n, c); i > 0; i--) { const a = R()*TAU; fx.puff(add(c, [Math.cos(a)*m.def.r*.6, h*.12, Math.sin(a)*m.def.r*.6]), [Math.cos(a)*sp, rr(0, 2), Math.sin(a)*sp], .25, 1.3, k, .5, rr(.5, 1.1), { d: .91, wisp: 1 }); } };
    switch (id) {
      case 'dash': fx.dust(g, 1.4, d); fx.shock(g, UP, 4, [.6, .85, 1], .8, .3); fx.light(c, [.5, .8, 1], 16, 5, .3); break;
      case 'leap': fx.dust(g, 2.2, d); fx.shock(g, UP, 5, [1, .8, .55], .9, .35); for (let i = fx.n(10, g); i > 0; i--) fx.fire(add(g, rv(m.def.r*.5)), [rr(-3, 3), -rr(0, 2), rr(-3, 3)], .4, 1.4, rr(.4, .8)); fx.decal(g, UP, 1.8, SCORCH, [.02, .018, .017], .8, 30); break;
      case 'phase': case 'cloak': { const k = id === 'phase' ? [.55, .45, 1] : [.45, .75, .85]; fx.shock(c, null, h*.75, k, 1.2, .4); for (let i = fx.n(46, c); i > 0; i--) { const p = this.skin(m, 1.1); fx.add({ p, v: add(sc(norm(sub(p, c)), rr(.5, 2.5)), UP, rr(-.5, 1.5)), s: rr(.05, .12), c: k, a: 2.4, l: rr(.3, .9), d: .95 }); } fx.arcs(c, h*.4, k, 5, .03); break; }
      case 'hover': fx.dust(g, 2, d); fx.light(g, [.5, .75, 1], 14, 5, .4); break;
      case 'shield': { const p = add(c, F, m.def.r+1.6); fx.hex(p, F, 5, teamC(m.team).map(v => v*.7+.3), 1.6); fx.light(p, ICE, 14, 4, .3); break; }
      case 'shock': fx.sparks(g, 24, MOLT, 14, UP); break;                                                    // 主體在 slam
      case 'burn': fx.boom(add(c, UP, h*.2), 2, HOT, d, { air: 1 }); ring(18, HOT, 2.2, .7); break;
      case 'drain': ring(9, [1, .08, .06], 1.8); fx.arcs(c, h*.45, [1, .15, .12], 8, .045); vent([.22, .05, .05]); break;
      case 'drive': vent([.55, .54, .52], 18, 9); ring(6, HOT, 1.4); fx.light(c, HOT, 14, 4, .4); break;
      case 'siege': case 'overwatch': for (let i = 0; i < 4; i++) { const a = m.tyaw+.785+i*1.571, x = m.x+Math.cos(a)*m.def.r*1.15, z = m.z+Math.sin(a)*m.def.r*1.15, p = [x, this.H(x, z)+.1, z]; fx.sparks(p, 9, MOLT, 8, UP); fx.dust(p, .9, d); fx.decal(p, UP, .7, 13, [.09, .08, .06], .9, 25); } this.shake(.3, c, 40); if (id === 'overwatch') vent([.5, .48, .45], 9, 4); break;
      case 'ward': ring(26, MEND, 1.8, .9); fx.light(c, MEND, 20, 5, .5); break;
      case 'overload': fx.shock(c, null, h*.8, [1, .2, .06], 1.6, .4); fx.boom(add(c, UP, h*.25), 1.1, HOT, d, { air: 1 }); fx.arcs(c, h*.5, [1, .3, .1], 9, .05); this.snd('charge', c); break;
      case 'rally': for (let i = 0; i < 3; i++) fx.after(i*.16, () => ring(16+i*9, GOLD, 1.7-i*.35, .9)); fx.add({ p: c, y: JET+BEAM, dx: [0, 26, 0], s: 1.5, c: GOLD, a: 1.3, l: .8 }); for (const q of this.app.B?.mechs || []) if (q.team === m.team && q !== m && q.hp > 0) { const p = this.center(q); fx.light(p, GOLD, 12, 3, .6); fx.add({ p: [q.x, q.y+.3, q.z], y: GLO+RING, s: q.def.r, e: q.def.r*2, c: GOLD, a: 1.6, l: .7 }); } break;
      case 'quake': vent([.55, .5, .42], 22, 8); ring(36, HOT, 2, .8); fx.light(c, HOT, 24, 7, .5); this.snd('charge', c, { rate: .7 }); break;
      case 'breath': { const p = this.app.B.maw(m); this.snd('charge', p, { rate: .75 }); for (let i = fx.n(40, p); i > 0; i--) { const u = norm(rv(1)), l = rr(.15, .35), q = rr(3, 7); fx.add({ p: add(p, u, q), v: sc(u, -q/l), l, s: rr(.06, .13), c: HOT, a: 4, y: 3, sv: .05, pri: 1 }); } fx.light(p, HOT, 30, 10, .4); this.shake(.3, c, 50); break; }
      case 'sunfall': for (let i = 0; i < 3; i++) fx.after(i*.12, () => ring(14+i*8, GOLD, 2.2-i*.4, .8)); fx.add({ p: add(c, UP, h*.35), y: JET+BEAM, dx: [0, 110, 0], s: 2.6, c: GOLD, a: 2.4, l: .9, pri: 1 }); fx.add({ p: add(c, UP, h*.35), y: ADD+STAR, s: h*1.3, c: GOLD, a: 3, l: .3, pri: 1 }); fx.light(add(c, UP, h*.4), GOLD, 46, 12, .7); this.snd('siren', c, { rate: 1.2 }); break;
      case 'blitz': fx.dust(g, 2, d); fx.light(c, HOT, 14, 4, .3); break;
    }
  }
  /* 震地：環形掀土，外緣一圈塵牆往外推 */
  on_slam({ p, r, team, big }) {
    if (big) {      /* 巨像砸地：碎石柱一圈圈往外爆，外圈再補一道塵牆 */
      const fx = this.fx, g = this.gp(p), d = this.dust; this.shake(1, g, r*5); this.snd('boom_H', g, { rate: .72, vol: 1.3 }); this.snd('land', g, { rate: .6, vol: 1.4 }); fx.light(add(g, UP, 5), HOT, r*2, 14, .5);
      for (let k = 1; k <= 4; k++) fx.after(k*.07, () => { const q = r*k/4.2; for (let i = 0, N = fx.n(5+k*3, g); i < N; i++) { const a = i/N*TAU+rr(-.2, .2), o = this.gp(add(g, [Math.cos(a)*q, 0, Math.sin(a)*q])); fx.puff(add(o, UP, .3), [Math.cos(a)*5, rr(9, 17)-k, Math.sin(a)*5], .8, rr(2, 3.4), sc(d, .65), .75, rr(.9, 1.7), { d: .94, g: 13, pri: 1 }); for (let j = 0; j < 2; j++) fx.chunk(o, [Math.cos(a)*rr(3, 9), rr(9, 17), Math.sin(a)*rr(3, 9)], rr(.25, .75), sc(d, .5), 3.2, { tr: j === 0 }); } });
      for (const k of [0, .12, .26]) fx.after(k, () => fx.add({ p: add(g, UP, .4), y: GLO+RING, s: 2, e: r*(1.15-k), eo: 1.8, c: [1, .66, .34], a: 1.8, l: .7, pri: 1 })); fx.decal(g, UP, 9, 13, [.06, .05, .04], .95, 90); fx.decal(g, UP, r*.5, SCORCH, [.03, .026, .022], .8, 90);
    }
    const fx = this.fx, g = [p[0], this.H(p[0], p[2]), p[2]], d = this.dust; this.shake(.75, g, r*2.6); this.snd('boom_H', g); fx.light(add(g, UP, 2), HOT, r+8, 6, .3); fx.add({ p: add(g, UP, .3), y: GLO+RING, s: 1, e: r*1.12, eo: 1.7, c: [1, .72, .45], a: 1.6, l: .55, pri: 1 }); fx.add({ p: add(g, UP, .35), y: 2.2, s: 1, e: r, c: teamC(team), a: 2.4, l: .5 }); fx.decal(g, UP, Math.min(5, r*.24), 13, [.075, .062, .05], .95, 60); fx.decal(g, UP, Math.min(8, r*.42), SCORCH, [.03, .026, .022], .7, 50);
    for (let i = 0, N = fx.n(18+r*1.5, g); i < N; i++) { const a = i/N*TAU+rr(-.1, .1), u = [Math.cos(a), 0, Math.sin(a)], V = r*rr(2.4, 3.6); fx.puff(add(add(g, u, 1.2), UP, .3), add(sc(u, V), UP, rr(.8, 2.6)), rr(.5, .9), r*rr(.10, .17), d, .5, rr(1, 2), { d: .935 }); }
    for (let i = fx.n(10+r*.7, g); i > 0; i--) { const a = R()*TAU, q = add(g, [Math.cos(a)*r*rr(.05, .5), .2, Math.sin(a)*r*rr(.05, .5)]); fx.puff(q, [Math.cos(a)*2, rr(7, 14), Math.sin(a)*2], .4, rr(1, 1.7), sc(d, .6), .7, rr(.7, 1.3), { d: .94, g: 12, wisp: 1 }); fx.chunk(q, [Math.cos(a)*rr(2, 8), rr(6, 13), Math.sin(a)*rr(2, 8)], rr(.10, .32), sc(d, .55), 2.6); }
  }
  on_land({ m, v }, mine) { if (v < 7) return; const g = [m.x, m.y+.05, m.z], k = clamp(v/16, .4, 1.3); this.fx.dust(g, 2.2*k*m.def.r/2.5, this.dust); this.snd('land', g); if (mine) this.shake(.3*k); else this.shake(.2*k, g, 35); const w = this.view(m); if (w) w.sq = Math.min(1.2, v*.05); }
  /* 撒網：一束纜線射出去，打中的拉成繃緊的電纜 */
  on_snare({ m, dir, r = 30, hits = [] }) {
    const fx = this.fx, a = add(this.center(m), dir, m.def.r); fx.muzzle(a, dir, ICE, 1.2, { f: 'coil', smk: 1 }); this.snd('bolas', a); const y0 = Math.atan2(-dir[0], -dir[2]); let last = null;
    for (let i = 0; i <= 10; i++) { const u = yawDir(y0+(i/10-.5)*1.9), q = add(a, u, r*rr(.86, 1)); q[1] = this.H(q[0], q[2])+.25; fx.beam(a, q, ICE, .045, rr(.35, .55), { al: 2 }); if (last) { fx.bolt(last, q, ICE, .05, .5, { amp: .1 }); fx.bolt(mix(a, last, .6), mix(a, q, .6), ICE, .04, .4, { amp: .1 }); } last = q; fx.sparks(q, 4, ICE, 6, UP); fx.dust(q, .35, this.dust); }
    for (const h of hits) { const c = this.center(h); fx.beam(a, c, ICE, .09, .6, { al: 3 }); fx.arcs(c, h.def.h*.45, ICE, 8, .045); }
  }
  on_emp({ m, r = 30, hits = [] }) { const fx = this.fx, c = this.center(m), g = [m.x, this.H(m.x, m.z)+.3, m.z]; this.shake(.4, c, 50); this.snd('null', c); fx.light(c, ARCC, r, 12, .4); fx.add({ p: c, y: ADD+STAR, s: 6, c: ARCC, a: 4, l: .14, pri: 1 }); this.pulses ||= []; this.pulses.push({ o: g, r, t: 0, l: .55, c: ARCC }); for (let i = 0; i < 3; i++) fx.add({ p: add(g, UP, i*.6), y: GLO+RING, s: 1, e: r*(1-i*.1), eo: 1.6, c: ARCC, a: 2-i*.5, l: .6+i*.1, pri: 1 }); for (let i = fx.n(9, c); i > 0; i--) { const a = R()*TAU, k = r*rr(.3, .9), q = [m.x+Math.cos(a)*k, 0, m.z+Math.sin(a)*k]; q[1] = this.H(q[0], q[2])+.1; fx.bolt(c, q, ARCC, .06, rr(.15, .4), { amp: .22 }); } for (const h of hits) fx.bolt(c, this.center(h), [.8, .85, 1], .14, .4); }
  on_dome({ m, on, broken }) { const fx = this.fx, o = [m.x, m.y, m.z], r = m.dome?.r || 12, s = this.state(m); if (on) { s.dome = 0; fx.add({ p: add(o, UP, .2), y: GLO+RING, s: 1, e: r, eo: 2.4, c: ICE, a: 2, l: .5 }); fx.light(add(o, UP, 4), ICE, 22, 5, .4); return; } if (!broken) { fx.add({ p: add(o, UP, .2), y: GLO+RING, s: r, e: -r*.8, c: ICE, a: 1.4, l: .4 }); return; } this.shake(.35, o, 45); this.snd('hit_shield_exp', o); for (let i = fx.n(60, o); i > 0; i--) { const a = R()*TAU, b = R()*1.5, u = [Math.cos(a)*Math.cos(b), Math.sin(b), Math.sin(a)*Math.cos(b)]; fx.add({ p: add(o, u, r), v: add(sc(u, rr(1, 5)), UP, 1), y: ADD+HEXA, s: rr(.25, .8), c: ICE, a: 1.8, l: rr(.4, 1), g: 7, w: rr(-3, 3) }); } }
  on_burnaura({ m, on }) { if (on) this.fx.light(this.center(m), HOT, 24, 6, .5); }
  on_salvo({ m, o, n }, mine) { const u = add(yawDir(m.tyaw, .45), [0, 0, 0]); this.fx.muzzle(o, u, HOT, .75, LOOK.salvo); this.snd('volley', o, { own: mine }); if (mine) this.shake(.05); }
  on_charge({ m, w }) { this.snd('charge', this.mount(m, w.slot)); }
  on_reloaded(e, mine) { if (mine) this.snd('reload'); }
  /* 換機：原機被光柱收走，留下淡出的外殼 */
  on_recall({ m }) { const fx = this.fx, g = [m.x, this.H(m.x, m.z), m.z], h = m.def.h, c = teamC(m.team).map(v => v*.7+.3), at = [m.x, m.y, m.z]; for (let i = 0; i < 4; i++) this.ghost(m, add(at, UP, i*h*.55), c, .35+i*.18, .5-i*.1); fx.add({ p: g, y: JET+BEAM, dx: [0, 90, 0], s: m.def.r*1.1, c, a: 1.8, l: .7, pri: 1 }); fx.light(add(g, UP, h*.6), c, 26, 9, .5); for (let i = 0; i < 4; i++) fx.after(i*.07, () => fx.add({ p: add(g, UP, .3+i*h*.4), y: GLO+RING, s: m.def.r*2, e: -m.def.r*1.2, eo: 1.6, c, a: 1.8, l: .45, pri: 1 })); for (let i = fx.n(40, g); i > 0; i--) fx.add({ p: this.skin(m, 1.1), v: [rr(-1, 1), rr(12, 40), rr(-1, 1)], y: 3, sv: .05, s: rr(.05, .11), c, a: 3.4, l: rr(.3, .8) }); this.snd('blink', g, { rate: .8 }); }
  on_ready({ p }) { if (p !== this.app.me) return; this.snd('charge'); const m = p.mech, fx = this.fx; if (!m) return; fx.shock(this.center(m), null, m.def.h, GOLD, 1.4, .5); fx.add({ p: [m.x, m.y+.3, m.z], y: GLO+RING, s: 1, e: m.def.r*3, eo: 2, c: GOLD, a: 2, l: .7, pri: 1 }); }
  /* 巨像降臨：落點先亮一道隊色光柱，機體拖著火尾砸下來（火尾在 mech()） */
  herald(m) { const fx = this.fx, g = [m.x, this.H(m.x, m.z), m.z], c = teamC(m.team).map(v => v*.8+.12); fx.add({ p: g, y: JET+BEAM, dx: [0, 130, 0], s: 3.6, c, a: 1.6, l: 1.5, pri: 1 }); fx.add({ p: g, y: JET+BEAM, dx: [0, 130, 0], s: .9, c: [1, .95, .86], a: 3, l: 1.2, pri: 1 }); fx.light(add(g, UP, 5), c, 42, 9, 1.4); for (let i = 0; i < 5; i++) fx.after(i*.22, () => fx.add({ p: add(g, UP, .4), y: GLO+RING, s: 24-i*3.4, e: -20+i*3, eo: 1.5, c, a: 1.9, l: .55, pri: 1 })); this.snd('siren', g); this.snd('orbital', g, { rate: 1.25, vol: .5 }); }
  /* ---------- 伴機 ----------
     a=0 出手、a=1 護罩消失。座標取畫面上那架伴機，還沒載到就用機甲頭頂 */
  wat(m, i) { return this.view(m)?.wmuz?.(i) || add(this.center(m), UP, m.def.h*.6); }
  on_wing({ m, a, hits }) {
    const W = m.wing, fx = this.fx, v = this.view(m); if (!W || !fx) return; const c = W.d.col, p = this.wat(m), b = this.center(m), h = m.def.h, own = m === this.app.me?.mech;
    if (a) { if (W.id !== 'eider') return; for (let i = fx.n(16, b); i > 0; i--) { const u = norm(rv(1)); fx.add({ p: add(b, u, h*.62), v: sc(u, rr(3, 9)), y: GLO+HEXA, s: rr(.3, .8), c, a: 2, l: rr(.25, .6), nx: u[0], nz: u[2] }); } fx.shock(b, null, h*1.5, c, 1, .3); this.snd('reflect', b, { vol: .8 }); return; }
    if (v) v.wk = 1; fx.light(p, c, 9, 4, .16);
    switch (W.id) {
      case 'wren': for (let i = 0; i < 3; i++) fx.after(i*.13, () => { const q = this.skin(m, .9), s = this.wat(m); fx.beam(s, q, c, .035, .12, { al: 3 }); fx.sparks(q, 7, c, 5, UP); fx.light(q, c, 6, 3, .1); }); for (let i = fx.n(12, b); i > 0; i--) fx.add({ p: this.skin(m, 1.1), v: [0, rr(1.5, 3.5), 0], y: 3, sv: .05, s: rr(.04, .09), c, a: 3, l: rr(.4, .9) }); this.snd('fixed', p, { vol: .55, rate: 1.3 }); break;
      case 'tern': for (let i = 0; i < 3; i++) fx.after(i*.07, () => { const T = hits[0]; if (!T || T.hp <= 0) return; const s = this.wat(m, i), e = add(this.center(T), rv(T.def.r*.5)), u = norm(sub(e, s)); fx.beam(s, e, c, .05, .07, { al: 3.4 }); fx.add({ p: s, y: ADD+STAR, s: .9, c, a: 3, l: .06 }); fx.sparks(e, 5, MOLT, 9, sc(u, -1)); fx.light(s, c, 6, 3, .05); if (i === 0) this.snd('bamboo', s, { own, vol: .55, rate: 1.35 }); }); break;
      case 'halcyon': { const w = m.w.filter(w => w && w.rl > 0)[0] || m.w.find(Boolean), q = w ? this.mount(m, w.slot) : b; fx.beam(p, q, c, .07, .28, { al: 3 }); fx.shock(q, null, 2.6, c, 1.3, .3); for (let i = fx.n(9, p); i > 0; i--) fx.chunk(add(p, rv(.3)), add(sc(sub(q, p), 1.4), [rr(-1, 1), rr(2, 4), rr(-1, 1)]), rr(.05, .10), [.72, .5, .2], .8, { g: 9 }); fx.sparks(q, 12, c, 6, UP); this.snd('reload', q, { own, vol: 1.4, rate: 1.15 }); break; }
      case 'argus': { const T = hits[0]; if (T) for (let i = 0; i < 4; i++) fx.after(i*.05, () => fx.beam(this.wat(m), add(this.center(T), UP, (i/3-.5)*T.def.h*.8), c, .04, .14, { al: 3 })); break; }
      case 'eider': fx.shock(b, null, h*1.7, c, 1.4, .4); fx.beam(p, b, c, .10, .25, { al: 3 }); fx.light(b, c, 18, 6, .3); for (let i = fx.n(14, b); i > 0; i--) { const u = norm(rv(1)); fx.add({ p: add(b, u, h*.62), y: GLO+HEXA, s: rr(.5, 1.2), c, a: 2.4, l: rr(.2, .5), nx: u[0], nz: u[2] }); } this.snd('shieldUp', b, { own }); break;
      case 'shrike': { const T = hits[0]; if (T) for (let i = 0; i < W.d.n; i++) (this.darts ||= []).push({ m, T, i, t: -i*.09, l: W.d.fly, o: null, u: rv(1) }); this.snd('cracker', p, { own, vol: .8, rate: 1.12 }); break; }
      case 'petrel': for (const T of hits) { const e = this.center(T); for (let i = 0; i < 3; i++) fx.after(i*.05, () => { fx.bolt(this.wat(m), add(this.center(T), rv(T.def.r*.5)), i ? c : [.9, .92, 1], i ? .07 : .12, .13, { amp: .2 }); }); fx.arcs(e, T.def.h*.42, c, 7, .05); fx.shock(e, null, T.def.h*.7, c, 1, .22); fx.light(e, c, 14, 6, .16); } fx.arcs(p, 1.1, c, 6, .04); this.snd('tesla', p, { own, rate: .86 }); break;
      case 'seraph': { const g = [m.x, this.H(m.x, m.z)+.2, m.z]; fx.add({ p: g, y: JET+BEAM, dx: [0, 70, 0], s: m.def.r*.9, c, a: 1.8, l: 1, pri: 1 }); for (let i = 0; i < 5; i++) fx.after(i*.10, () => fx.add({ p: [m.x, m.y+.3+i*h*.24, m.z], y: GLO+RING, s: m.def.r*1.1, e: m.def.r*1.3, eo: 2, c, a: 2, l: .6, pri: 1 })); for (let i = fx.n(46, b); i > 0; i--) fx.add({ p: this.skin(m, 1.25), v: [rr(-.6, .6), rr(3, 9), rr(-.6, .6)], y: 3, sv: .05, s: rr(.05, .12), c, a: 3.4, l: rr(.6, 1.3) }); fx.beam(p, b, c, .16, .5, { al: 3 }); fx.light(b, c, 26, 9, .7); this.snd('shieldUp', b, { own, rate: .8, vol: 1.3 }); this.snd('rewind', b, { vol: .6, rate: 1.2 }); break; }
    }
  }
  /* 伴機的追蹤飛彈只是畫面：傷害由規則層在同樣的飛行時間後結算 */
  flyDarts(dt, items, body) {
    const fx = this.fx; if (!this.darts?.length) return; this.darts = this.darts.filter(q => {
      q.t += dt; if (q.t < 0) return true; q.o ||= this.wat(q.m, q.i*2+q.i%2); const k = q.t/q.l, e = this.center(q.T), at = t => { const s = Math.min(1, t), a = mix(q.o, e, s), w = Math.sin(s*Math.PI)*(3+q.i*.5); return [a[0]+q.u[0]*w, a[1]+Math.abs(q.u[1])*w+w*.5, a[2]+q.u[2]*w]; }; if (k >= 1) { fx.boom(add(e, rv(q.T.def.r*.5)), .8, HOT, this.dust, { air: 1, surf: 'mech' }); this.hitSnd('mech', 'exp', e, 'L', 2); return false; }
      const p = at(k), n = norm(sub(at(k+.04), p)); items?.push({ mesh: body.missile, m: body.aim(p, n, .95), team: HOT, alpha: 1, hit: 0 }); fx.bar(p, add(p, n, -1.5), HOT, .16, 2.6, JET+SIDE); if (dt) fx.puff(add(p, n, -.6), rv(.3), .10, .55, GREY, .38, rr(.35, .7), { wisp: 1 }); this.app.R.lights.push({ p, c: HOT, r: 5, i: 1 }); return true;
    });
  }
  on_deploy({ m }) { if (!this.fx) return; if (m.big && m.drop) this.herald(m); const g = [m.x, this.H(m.x, m.z)+.1, m.z]; this.fx.dust(g, 1.6, this.dust); }
  on_cap({ c, t }) { this.snd(t ? 'lost' : 'cap'); const g = [c.x, (c.y ?? 0)+.5, c.z]; this.fx.add({ p: g, y: GLO+RING, s: 1, e: 16, eo: 2, c: teamC(t), a: 1.8, l: 1 }); this.fx.add({ p: g, y: JET+BEAM, dx: [0, 44, 0], s: 1.3, c: teamC(t), a: 1.4, l: 1.1 }); }
  on_lost({ t }) { if (t) this.snd('lost'); }

  /* ---------- 新武器與新技能的事件。欄位一律容錯 ---------- */
  gp(p) { return [p[0], this.H(p[0], p[2]), p[2]]; }
  /* 落點警示：只登記，畫在 field() */
  on_warn({ p, r = 10, t = 1.5, team, id }) { if (!p) return; (this.warns ||= []).push({ p: this.gp(p), r, t, T: t, team, id }); this.snd('siren', p); }
  on_bounce({ p, n = UP }) { if (!p) return; const fx = this.fx; fx.light(p, [1, .7, .35], 10, 5, .1); fx.add({ p: add(p, n, .1), y: ADD+STAR, s: 2.4, c: [1, .7, .35], a: 4, l: .09 }); fx.sparks(p, 34, [1, .5, .12], 17, n, { jit: .95, l: 1.3, s: 1.9 }); for (let i = fx.n(4, p); i > 0; i--) fx.puff(add(p, n, .2), add(sc(n, rr(1, 4)), rv(1.5)), .2, rr(.7, 1.1), sc(this.dust, .7), .5, rr(.5, 1)); fx.shock(p, n, 1.3, [1, .8, .5], .6, .16); fx.decal(p, n, .5, SCORCH, [1, .45, .14], 2, 1.4, 1); fx.decal(p, n, .55, 13, [.10, .09, .08], .9, 25); for (let i = fx.n(3, p); i > 0; i--) fx.chunk(p, add(sc(n, rr(2, 7)), rv(4)), rr(.05, .11), sc(this.dust, .7)); this.snd('bounce', p); }
  /* 母彈空爆：一圈金色火星往外開，像菊花 */
  on_split({ p }) {
    if (!p) return; const fx = this.fx, g = [1, .72, .28]; fx.boom(p, 1.5, HOT, this.dust, { air: 1 }); fx.light(p, g, 42, 11, .35); fx.add({ p: [...p], y: ADD+STAR, s: 9, c: g, a: 4, l: .12, pri: 1 }); fx.shock(p, null, 7, [1, .85, .6], 1.8, .35);
    for (let k = 0; k < 3; k++) for (let i = 0, N = fx.n(26-k*6, p); i < N; i++) { const a = i/N*TAU+k*.3, V = 25-k*7, b = (k-1)*.42+rr(-.1, .1); fx.add({ p: [...p], v: [Math.cos(a)*V*Math.cos(b), V*Math.sin(b)+2, Math.sin(a)*V*Math.cos(b)], y: 3, sv: .07, s: rr(.10, .17), c: k === 1 ? [1, .82, .5] : [1, .52, .12], a: 6, l: rr(.8, 1.4), d: .95, g: 9, pri: 1 }); } for (let i = 0, N = fx.n(16, p); i < N; i++) { const a = i/N*TAU, V = rr(15, 21); for (let j = 1; j < 7; j++) fx.after(j*.035, () => fx.puff(add(p, [Math.cos(a)*V*j*.04, rr(-.2, .2)-j*j*.02, Math.sin(a)*V*j*.04]), [Math.cos(a)*3, 0, Math.sin(a)*3], .35, rr(.8, 1.3), [.30, .26, .22], .6, rr(.6, 1.2), { h: 1.2-j*.13, hl: .22 })); } this.snd('split', p); this.shake(.12, p, 60);
  }
  on_mine({ p }) { if (!p) return; const fx = this.fx, g = this.gp(p); fx.dust(g, .6, this.dust); fx.sparks(add(g, UP, .2), 7, MOLT, 6, UP); this.snd('mine', g); }
  on_zone({ kind, p, r = 11, t = 2.4 }) {
    if (kind !== 'pull' || !p) return; const fx = this.fx; (this.wells ||= []).push({ p: [p[0], Math.max(p[1], this.H(p[0], p[2])+.2), p[2]], r, t, T: t }); this.snd('well', p); fx.light(add(p, UP, 1.5), VIO, r*2, 9, .4); for (let i = 0; i < 3; i++) fx.add({ p: add(this.gp(p), UP, .3+i*.1), y: GLO+RING, s: r*(1.1-i*.2), e: -r*(1-i*.2), eo: 1.6, c: VIO, a: 2, l: .4+i*.12, pri: 1 });
  }
  on_orbital({ p, r = 10 }) {
    if (!p) return; const fx = this.fx, g = this.gp(p), top = add(g, UP, 130), c = SKYC; fx.beam(top, g, c, 6.5, .55, { al: .9 }); fx.beam(top, g, c, 2.6, .8, { thin: 1, al: 3 }); fx.beam(top, g, [1, 1, 1], 1.1, .45, { thin: 1, al: 6 }); fx.light(add(g, UP, 4), c, 60, 18, .7); this.shake(1, g, 130); this.snd('orbital', g);
    for (let i = 0; i < 5; i++) fx.after(i*.05, () => fx.add({ p: add(g, UP, 4+i*9), y: GLO+RING, s: 1.5, e: 7-i*.7, eo: 2, c, a: 1.6, l: .5, pri: 1 })); fx.nuke(g, r*.42, this.dust, { c }); for (let i = fx.n(12, g); i > 0; i--) { const a = R()*TAU, k = r*rr(.4, 1.1), q = this.gp([g[0]+Math.cos(a)*k, 0, g[2]+Math.sin(a)*k]); fx.bolt(add(g, UP, rr(2, 12)), add(q, UP, .1), c, rr(.05, .1), rr(.15, .45), { amp: .2 }); }
    fx.decal(g, UP, r*.55, SCORCH, c, 2.6, 2.2, 1);
  }
  /* 殘影：把機體零件的當下姿態複製一份淡出。o 是相對現在位置的位移 */
  ghost(m, at, c, l = .5, a = .34) {
    for (const [mesh, M] of this.shell(m, at)) (this.ghosts ||= []).push({ mesh, m: M, c, t: l, l, a });
    if (this.ghosts?.length > 60) this.ghosts.splice(0, this.ghosts.length-60);
  }
  shell(m, at, k = 1) { const v = this.view(m), A = this.app.lib?.mech?.(m.id, v?.lo); if (!A) return []; const h = m.def.hip+(v?.bob || 0), L = [[A.hips, trs(at[0], at[1]+h, at[2], m.yaw || 0, 0, 0, k)], [A.torso, trs(at[0], at[1]+h+.05, at[2], m.tyaw || 0, 0, 0, k)]]; for (const w of m.w) { const G = w && this.app.lib.gun?.(w.id), S = w && m.def.slots[w.slot]; if (G?.mesh && S) L.push([G.mesh, mul(trs(at[0], at[1]+h, at[2], m.tyaw || 0), trs(S[1], S[2], S[3], 0, m.pitch || 0, 0, GUN_SCALE[S[0]]*(m.def.k || 1)*k))]); } return L.filter(q => q[0]); }
  streak(m, a, b, c) { const fx = this.fx, h = m.def.h, r = m.def.r, u = sub(b, a), D = len(u); for (const k of [.2, .5, .8]) fx.beam(add(a, UP, h*k), add(b, UP, h*k), c, .16, .3, { al: 2, thin: 1 }); fx.beam(add(a, UP, h*.5), add(b, UP, h*.5), c, h*.45, .22, { al: .35 }); for (let i = fx.n(Math.min(70, 16+D*1.6), a); i > 0; i--) fx.add({ p: add(add(add(a, u, R()), rv(r*.8)), UP, h*rr(.1, .9)), v: sc(norm(u), rr(2, 12)), s: rr(.03, .08), c, a: 3, l: rr(.25, .7), y: 3, sv: .05, d: .94 }); }
  on_blink({ m, a, b }, mine) {
    if (!m || !a || !b) return; const fx = this.fx, c = [.50, .58, 1], h = m.def.h; this.streak(m, a, b, c); this.ghost(m, a, c, .7, .5); for (const k of [.35, .7]) this.ghost(m, mix(a, b, k), c, .35+k*.2, .22);
    for (const [q, o] of [[a, 0], [b, 1]]) { const p = add(q, UP, h*.5); fx.light(p, c, 24, 9, .28); fx.add({ p, y: ADD+STAR, s: h*1.1, c, a: 3, l: .12, pri: 1 }); fx.add({ p, y: ADD+RING, s: o ? h*.1 : h*.9, e: o ? h*.9 : -h*.8, eo: 2, c, a: .55, l: .28, pri: 1 }); fx.arcs(p, h*.45, c, 8, .045); fx.add({ p: add(q, UP, .25), y: GLO+RING, s: 1, e: m.def.r*2.6, eo: 2, c, a: 1.8, l: .4 }); } this.snd('blink', mine ? null : b);
  }
  on_rewind({ m, a, b }, mine) {
    if (!m || !a || !b) return; const fx = this.fx, c = [.25, 1, .86], h = m.def.h; this.streak(m, a, b, c); for (let i = 0; i <= 4; i++) this.ghost(m, mix(a, b, i/4), i === 4 ? [.8, 1, .95] : c, .35+i*.13, .30);
    const p = add(b, UP, h*.5); fx.light(p, c, 22, 7, .5); for (let i = 0; i < 4; i++) fx.after(i*.07, () => fx.add({ p: add(b, UP, .3+i*h*.24), y: GLO+RING, s: m.def.r*2.4, e: -m.def.r*1.5, eo: 1.6, c, a: 1.8, l: .45, pri: 1 })); for (let i = fx.n(34, p); i > 0; i--) { const g = R()*TAU, k = m.def.r*rr(1.6, 2.6), q = add(b, [Math.cos(g)*k, h*R(), Math.sin(g)*k]), l = rr(.3, .6); fx.add({ p: q, v: sc(sub(add(b, UP, q[1]-b[1]), q), .8/l), s: rr(.04, .09), c, a: 3, l }); } this.snd('rewind', mine ? null : b);
  }
  on_mark({ m, by, t }) { if (!m) return; const fx = this.fx, c = this.center(m), h = m.def.h; if (by) fx.beam(add(this.center(by), UP, by.def.h*.3), c, WARN, .05, .45, { al: 2.4 }); for (let i = 0; i < 3; i++) fx.after(i*.1, () => fx.add({ p: this.center(m), y: ADD+RING, s: h*1.3, e: -h*.8, eo: 2, c: WARN, a: .55, l: .32, pri: 1 })); fx.light(c, WARN, 16, 5, .4); this.snd('mark', c); }
  on_grapple({ m, f, a, b }) { if (!a || !b) return; const fx = this.fx, u = norm(sub(b, a)); (this.chains ||= []).push({ m, f, a, b, t: 0, l: .75 }); fx.muzzle(a, u, ICE, 1.3, { f: 'coil', smk: 1 }); fx.sparks(b, 28, MOLT, 14, sc(u, -1), { jit: .9 }); fx.light(b, ICE, 14, 5, .2); fx.arcs(b, 1.6, ICE, 5, .04); fx.shock(b, null, 3, ICE, 1, .25); this.snd('grapple', b); this.shake(.15, b, 30); }
  on_reflect({ m, by, at }) { const p = at || (m && this.center(m)); if (!p) return; const fx = this.fx; if (fx.n(1, p)) { const T = by && this.center(by), u = T ? norm(sub(T, p)) : UP; fx.add({ p: add(p, u, .2), y: ADD+STAR, s: 1.5, c: CHROME, a: 3, l: .08 }); fx.hex(p, u, 1.1, CHROME, 1.2); fx.sparks(p, 7, CHROME, 15, u, { jit: .4 }); if (T) fx.beam(p, T, CHROME, .045, .09, { al: 2.4 }); fx.light(p, CHROME, 8, 2.5, .07); } if (R() < .4) this.snd('reflect', p); }

  /* 場上持續物：警示圈、地雷、重力井、能量牆、浮游砲、錨鍊、殘影 */
  field(dt, items, body) {
    const fx = this.fx, B = this.app.B, G = this.app.R, T = this.t, me = this.app.me, mt = me?.team ?? 0;
    for (const w of this.warns || []) {
      w.t -= dt; const k = clamp(w.t/w.T, 0, 1), [x, y, z] = w.p, Y = y+.35, bl = .75+.25*Math.sin(T*(8+(1-k)*22)), far = fx.far(w.p) > 260; if (far) continue;
      G.p(x, Y, z, w.r, ...WARN, 2.6*bl, 0, 0, 0, 2.2); G.p(x, y+.12, z, w.r*1.02, .75, .03, .02, .95, 0, 0, 0, DEC+RING); G.p(x, y+.10, z, w.r*.98, .42, .02, .01, .30+.22*(1-k)*bl, 0, 0, 0, DEC); G.p(x, y+.14, z, Math.max(.4, w.r*k), .9, .10, .04, .9, 0, 0, 0, DEC+RING); G.p(x, Y+.05, z, Math.max(.4, w.r*k), 1, .5, .3, 2.6, 0, 0, 0, 2.2); for (let i = 0; i < 4; i++) { const a = i*TAU/4+T*.9, c = Math.cos(a), n = Math.sin(a), q = w.r*1.02, e = w.r*.72; fx.bar([x+c*q, Y+.1, z+n*q], [x+c*e, Y+.1, z+n*e], WARN, .22, 2.4*bl); } for (const a of [T*.45, T*.45+TAU/4]) fx.bar([x-Math.cos(a)*1.4, Y+.1, z-Math.sin(a)*1.4], [x+Math.cos(a)*1.4, Y+.1, z+Math.sin(a)*1.4], WARN, .14, 2);
      fx.bar([x, y, z], [x, y+34, z], WARN, .16+.3*(1-k), .9*bl); G.lights.push({ p: [x, y+2, z], c: WARN, r: w.r*1.3, i: 1.6*bl }); if (w.id === 'orbital') fx.bar([x, y, z], [x, y+130, z], SKYC, .06+(1-k)*.35, .5+1.5*(1-k)); if (dt && R() < dt*10*(1.3-k)) { const a = R()*TAU; fx.add({ p: [x+Math.cos(a)*w.r, Y, z+Math.sin(a)*w.r], v: [0, rr(1, 3), 0], s: rr(.04, .08), c: WARN, a: 3, l: rr(.4, .8) }); }
    }
    if (this.warns) this.warns = this.warns.filter(w => w.t > 0);
    for (const z of B.zones || []) if (z.k === 'mine' && z.p) {
      const p = z.p, d = fx.far(p); if (d > 200) continue; const fr = z.team === mt, c = fr ? BLUE : RED, hot = z.arm > 0, on = (T*(hot ? 7 : 1.6)+(z.p[0]*.37 % 1)) % 1 < (hot ? .5 : .22); items?.push({ mesh: body.mine, m: trs(p[0], p[1]+.12, p[2], p[0]*7, 0, 0, .85), team: on ? c.map(v => v*3+.2) : sc(c, .25), hit: 0, alpha: 1 }); if (on) { G.p(p[0], p[1]+.55, p[2], .9, ...c, 2.6); G.lights.push({ p: [p[0], p[1]+.7, p[2]], c, r: 6, i: 1.5 }); }
      if (d < 70) G.p(p[0], p[1]+.1, p[2], z.r || 5, ...sc(c, .5), on ? .55 : .3, 0, 0, 0, DEC+RING); if (d < 70) G.p(p[0], p[1]+.2, p[2], z.r || 5, ...c, on ? .9 : .35, 0, 0, 0, 2.2);
    }
    this.supply(dt, items, body); this.hazard(dt);
    for (const w of this.wells || []) {
      w.t -= dt; const k = clamp(w.t/w.T, 0, 1), f = Math.min(1, (w.T-w.t)*5)*Math.min(1, w.t*4), p = add(w.p, UP, 2.2), r = w.r, g = this.gp(w.p); if (fx.far(p) > 220 || w.t <= 0) { if (w.t <= 0 && dt) { fx.shock(p, null, 5, VIO, 1.6, .3); fx.light(p, VIO, 20, 7, .25); fx.sparks(p, 24, VIO, 16, null); } continue; }
      for (let i = 0; i < 3; i++) { const a = T*(i-1 || 2)*2.2+i*2, n = norm([Math.cos(a)*.7, .55+i*.3, Math.sin(a)*.7]); G.p(...p, (2.9-i*.6)*f, ...(i === 1 ? [.95, .85, 1] : VIO), 2.4, a, n[0], n[2], GLO+RING); } G.p(...p, 6.5*f, ...VIO, .8); for (let i = 0; i < 3; i++) G.p(...p, 1.15*f, 0, 0, 0, 1, T*(2-i*1.6), 0, 0, LIT+i); G.p(...p, 1.9*f, ...VIO, 2.2, 0, 0, 0, ADD+RING);
      G.p(g[0], g[1]+.12, g[2], r*.95, .05, .02, .12, .55*f, T*.7, 0, 0, DEC+SCORCH); G.p(g[0], g[1]+.14, g[2], r, .22, .07, .5, .8*f, 0, 0, 0, DEC+RING);
      for (let i = 0; i < 4; i++) { const q = 1-(T*.9+i/4) % 1; G.p(g[0], g[1]+.3, g[2], r*q, ...VIO, 1.5*(1-q*.6)*f, 0, 0, 0, 2.2); } G.p(g[0], g[1]+.3, g[2], r, ...VIO, 1.2*f, 0, 0, 0, 2.2); G.lights.push({ p, c: VIO, r: r*1.8, i: 5*f*rr(.85, 1.1) });
      for (let i = this.tick(110*f, dt, p); i > 0; i--) { const a = R()*TAU, q = r*rr(.55, 1), o = add(g, [Math.cos(a)*q, rr(.2, 1.4), Math.sin(a)*q]), l = rr(.35, .6), v = add(sc(sub(p, o), 1/l), [-Math.sin(a), 0, Math.cos(a)], q*.9), x = R(); if (x < .55) fx.add({ p: o, v, y: 3, sv: .05, s: rr(.03, .07), c: VIO, a: 3, l }); else if (x < .8) fx.puff(o, sc(v, .8), .5, .25, this.dust, .4, l*1.1, { d: 1, wisp: 1 }); else fx.chunk(o, v, rr(.06, .18), sc(this.dust, .6), l, { g: 0, d: 1 }); } if (dt && R() < dt*12) fx.arcs(p, 2.2, VIO, 2, .045); if (dt) this.app.snd?.loop?.('pull', 'w'+(w.p[0]|0)+(w.p[2]|0), p, 1);
    }
    if (this.wells) this.wells = this.wells.filter(w => w.t > 0);
    for (const w of B.walls || []) {
      const y = w.y ?? this.H(w.x, w.z), F = yawDir(w.a || 0), S = yawDir((w.a || 0)-Math.PI/2), c = teamC(w.team).map(v => v*.7+.2), W = w.w || 14, H = w.h || 10, P = (u, v) => [w.x+S[0]*u, y+v, w.z+S[2]*u], d = fx.far(P(0, H/2)), s = w._k = Math.min(1, (w._k || 0)+dt*3), h = H*(1-(1-s)**3), end = w.t < 1.5 ? .5+.5*Math.sin(T*26) : 1; if (d > 230) continue;
      items?.push({ mesh: body.panel, m: trs(w.x, y-.3, w.z, w.a || 0, 0, 0, W, h+.3, .16), team: c, alpha: .15*end, hit: 0, noShadow: true }); for (const [a, b, k] of [[P(-W/2, 0), P(-W/2, h), .16], [P(W/2, 0), P(W/2, h), .16], [P(-W/2, h), P(W/2, h), .12], [P(-W/2, .15), P(W/2, .15), .2]]) { fx.bar(a, b, c, k*2.6, .7*end); fx.bar(a, b, [.9, .96, 1], k*.5, 1.8*end); } for (const u of [-W/2, W/2]) G.p(...P(u, .4), 1.2, ...c, 1.6*end);
      const st = d > 90 ? 3 : 2.05, hc = w.team ? [.62, .03, .02] : [.02, .14, .62]; for (let i = 0, u = -W/2+1; u < W/2; u += st*.87, i++) for (let v = 1+(i % 2)*st*.5; v < h-.4; v += st) { const g = Math.max(0, Math.sin(v*.7-T*3+u*.25)); G.p(...P(u, v), st*.56, ...hc, (.42+g*g*.4)*end, 0, F[0], F[2], DEC+HEXA); G.p(...P(u, v), st*.56, ...c, (.25+g*g*.8)*end, 0, F[0], F[2], GLO+HEXA); } G.lights.push({ p: P(0, 3), c, r: 15, i: 1.8*end });
    }
    for (const q of B.drones || []) {
      if (!q.p) continue; const d = fx.far(q.p); if (d > 200) continue; const c = teamC(q.team).map(v => v*.8+.15), D = q.dir || [0, 0, -1], ry = yawOf(D[0], D[2]), F = norm(D), S = yawDir(ry-Math.PI/2); items?.push({ mesh: body.drone, m: trs(...q.p, ry, Math.asin(clamp(F[1], -1, 1)), Math.sin(T*2+(q.s || 0))*.12, 1.25), team: c.map(v => v*2), alpha: 1, hit: 0 });
      for (const k of [-1, 1]) { const a = add(add(q.p, S, k*.78), [0, .28, 0]), e = add(a, F, -.42); fx.bar(e, add(e, F, -rr(.7, 1.1)), c, .16, 2.6, JET+SIDE); } G.p(...add(q.p, F, -.5), .7, ...c, .6); G.p(...add(q.p, F, .42), .28, ...c, 2.4); G.lights.push({ p: q.p, c, r: 6, i: .9 }); if (dt) this.app.snd?.loop?.('rotor', 'd'+(q.m?.uid ?? 0)+(q.s || 0), q.p, .7);
    }
    for (const h of this.chains || []) {
      h.t += dt; const a = h.m ? this.center(h.m) : h.a, b = h.f ? this.center(h.f) : h.b, k = Math.min(1, h.t/.07), al = clamp((h.l-h.t)*5, 0, 1), e = mix(a, b, k), D = sub(e, a), l = len(D), n = norm(D), r0 = norm(cross(n, UP)), r1 = cross(n, r0), N = clamp(l/.95|0, 2, 34), sag = (1-Math.min(1, h.t/.12))*.8; let q0 = null;
      for (let i = 0; i < N; i++) { const t = (i+.5)/N, q = add(add(a, D, t), r1, Math.sin(t*9-h.t*40)*sag), z = l/N; items?.push({ mesh: body.link, m: mul(aimMat(q, n, .8), trs(0, 0, 0, 0, 0, i % 2 ? Math.PI/2 : 0, 1, 1, z/.8)), team: ICE, alpha: 1, hit: .1 }); if (q0 && i % 2 === 0) fx.bar(q0, q, ICE, .42, .8*al); q0 = q; } for (const s of [0, 1, 2]) { const g = s*2.09, o = add(sc(r0, Math.cos(g)), r1, Math.sin(g)); fx.bar(add(e, n, .5), add(add(e, n, -.35), o, .75), [.8, .88, .95], .16, 2*al); } G.p(...e, 1.1, ...ICE, 1.8*al); if (dt && R() < dt*16) fx.bolt(a, e, ICE, .05, .08, { amp: .06 });
    }
    if (this.chains) this.chains = this.chains.filter(h => h.t < h.l);
    for (const g of this.ghosts || []) { g.t -= dt; const k = clamp(g.t/g.l, 0, 1); if (k > 0) items?.push({ mesh: g.mesh, m: g.m, team: g.c, alpha: Math.max(.02, g.a*k), hit: 1.2*k, heat: 0, pal: null, tint: [...g.c, 1], noShadow: true }); } if (this.ghosts) this.ghosts = this.ghosts.filter(g => g.t > 0);
  }
  on_drop() { this.snd('gate'); }
  on_pick({ m, c, p }, mine) {
    const fx = this.fx, k = KIT[c], h = m.def.h, o = this.center(m); this.snd(c === 0 ? 'fixed' : c === 1 ? 'charge' : 'shieldUp', mine ? null : p); this.snd('equip', mine ? null : p); fx.light(o, k, 26, 9, .5); fx.shock(add(p, UP, .3), UP, 6.5, k, 1, .45); fx.sparks(add(p, UP, 1.4), 26, k, 13, UP); for (let i = 0; i < 4; i++) fx.after(i*.08, () => fx.add({ p: [m.x, m.y+.3+i*h*.3, m.z], y: GLO+RING, s: m.def.r*2.6, e: -m.def.r*1.2, eo: 1.6, c: k, a: 1.7, l: .5, pri: 1 }));
    for (let i = fx.n(22, o); i > 0; i--) { const a = R()*TAU, q = m.def.r*rr(.9, 1.5); fx.add({ p: [m.x+Math.cos(a)*q, m.y+rr(0, h*.5), m.z+Math.sin(a)*q], v: [0, rr(4, 11), 0], s: rr(.05, .11), c: k, a: 3.2, l: rr(.4, .9), y: 3, sv: .03 }); }
  }
  /* 空投：先給落點與光柱，艙體減速落地，等人來拿 */
  supply(dt, items, body) {
    const fx = this.fx, G = this.app.R, T = this.t; for (const z of this.app.B.zones || []) if (z.k === 'supply') {
      const p = z.p, c = KIT[z.c], f = z.t-DROP.stay, d = fx.far(p), y = f > 0 ? 150*(f/DROP.fall)**1.7 : 0, end = z.t < 6 ? .45+.55*Math.sin(T*14)**2 : 1, bob = .75+.25*Math.sin(T*3); items?.push({ mesh: body.pod, m: trs(p[0], p[1]+y, p[2], p[0]+(f > 0 ? f*.8 : 0), 0, 0, 1.15), team: c.map(v => v*1.5*end), hit: 0, alpha: 1 });
      G.p(p[0], p[1]+.15, p[2], z.r, ...c, (f > 0 ? 1.1 : 1.7*bob)*end, 0, 0, 0, 2.2); fx.bar([p[0], p[1]+(f > 0 ? 0 : 3.2), p[2]], [p[0], p[1]+(f > 0 ? Math.max(4, y) : 60), p[2]], c, f > 0 ? .5 : .34, (d > 60 ? .85 : .5)*end); if (d < 200) G.lights.push({ p: [p[0], p[1]+y+2.4, p[2]], c, r: 15, i: 2.6*bob*end });
      if (f > 0) { const k = 1-f/DROP.fall, r = Math.max(.3, z.r*(1-k)); G.p(p[0], p[1]+.2, p[2], r+.4, ...c, 2, 0, 0, 0, 2.2); if (k > .35) { const o = [p[0], p[1]+y+.3, p[2]]; fx.add({ p: o, y: JET+SIDE, dx: [0, -rr(4, 6.5), 0], s: 1.1, c: [1, .62, .28], a: 2.2, l: .08, pri: 1 }); for (let i = this.tick(46, dt, o); i > 0; i--) fx.puff(o, [rr(-1.5, 1.5), -rr(9, 15), rr(-1.5, 1.5)], .5, rr(1.6, 2.8), GREY, .34, rr(.6, 1.3), { h: .8, hl: .15 }); if (y < 14 && dt) fx.dust(p, 1.6*(1-y/14), this.dust); if (dt) this.app.snd?.loop?.('jet', 'sp'+(p[0]|0), o, .8); } }
      else if (!z.hitG) { z.hitG = 1; this.snd('crateLand', p); fx.dust(p, 2.6, this.dust); fx.shock(add(p, UP, .2), UP, 9, c, .9, .35); this.shake(.25, p, 40); }
      else if (dt && R() < dt*7) { const a = R()*TAU; fx.add({ p: [p[0]+Math.cos(a)*z.r*.8, p[1]+.3, p[2]+Math.sin(a)*z.r*.8], v: [0, rr(1.5, 3.5), 0], s: rr(.04, .08), c, a: 2.6, l: rr(.6, 1.2) }); }
    }
  }
  /* 戰場機關：預告時沿路亮警示燈；發動時導焰溝整條噴火、河道漲水沖下來 */
  hazard(dt) {
    const B = this.app.B, P = B.map?.peril, ph = P ? perilAt(P, B.t) : null, up = ph?.s && P.id === 'flood' ? clamp((P.dur-ph.left)/2.2, 0, 1)*clamp(ph.left/2.2, 0, 1) : 0; if (P?.id === 'flood' || tide.u.value) tide.set(P?.id === 'flood' ? up : 0, dt); if (!ph) { this.hzn = -1; return; }
    const fx = this.fx, G = this.app.R, T = this.t, L = (x, z, y = 0) => [x, this.H(x, z)+y, z], burn = P.id === 'burn', fresh = this.hzn !== ph.n*2+ph.s; this.hzn = ph.n*2+ph.s;
    if (!ph.s) {
      if (fresh || (this.sir = (this.sir || 0)-dt) <= 0) { this.sir = 2.6; for (const s of [1, -1]) this.snd('siren', L(P.mid(s*52), s*52, 4), { vol: 1.5 }); }
      const w = P.w-.4; for (let s = -1; s <= 1; s += 2) for (let a = 28; a < (burn ? 102 : 130); a += 7) for (const e of [1, -1]) { const z = a*s, x = P.mid(z)+e*w, q = L(x, z, .5); if (fx.far(q) > 210) continue; const k = Math.max(0, Math.sin(T*7-a*.16))**3; G.p(...q, .55+k*.7, 1, .20, .04, .5+k*3.2); if (k > .6 && (a|0) % 2) G.p(q[0], q[1]-.3, q[2], 2.4, 1, .16, .03, k*.8, 0, 0, 0, GLO); }
      if (burn && dt) for (const s of [1, -1]) { const o = L(P.mid(s*25), s*25, 1.5); for (let i = this.tick(12+30*(1-ph.left/P.warn), dt, o); i > 0; i--) fx.puff(add(o, rv(1.5)), [s*.35*rr(4, 9), rr(.5, 2), s*rr(8, 20)], 1, rr(3, 5), [.62, .60, .56], .28, rr(1.2, 2.2), { wisp: R() < .5 }); }
      return;
    }
    if (burn) this.exhaust(dt, P, ph, fresh, L); else this.surge(dt, P, ph, up, fresh, L);
  }
  exhaust(dt, P, ph, fresh, L) {
    const fx = this.fx, G = this.app.R, k = ph.k; for (const s of [1, -1]) {
      const o = L(P.mid(s*24), s*24, 1.6), l = Math.hypot(1, .35), u = [s*.35/l, 0, s/l], S0 = [u[2], 0, -u[0]]; if (fresh) { this.snd('orbital', o, { vol: 1.3 }); this.shake(.8, o, 170); fx.nuke?.(o, 5, this.dust, { c: HOT }); }
      if (dt) { this.shake(.10*k, o, 110); this.app.snd?.loop?.('jet', 'ex'+s, add(o, u, 22), 2.2*k); this.app.snd?.loop?.('burn', 'eb'+s, add(o, u, 50), 1.6*k); }
      if (dt) { fx.add({ p: o, y: JET+SIDE, dx: sc(u, rr(26, 34)*k), s: 5.2*k, c: [1, .62, .26], a: 2.2, l: .09, pri: 1 }); fx.add({ p: o, y: JET+SIDE, dx: sc(u, rr(12, 16)*k), s: 2.6*k, c: [.75, .82, 1], a: 2.6, l: .07, pri: 1 }); }
      for (let a = 8; a < 76; a += 17) { const q = add(o, u, a), g = L(q[0], q[2], 2.6); if (fx.far(g) < 170) G.lights.push({ p: g, c: FLM, r: 34, i: 9*k*rr(.8, 1.15) }); }
      /* 主焰貼著溝底往外沖，越遠越慢、翻滾成濃煙 */
      for (let i = this.tick(95*k, dt, add(o, u, 30)); i > 0; i--) { const v = rr(44, 74), t0 = R()*.12, q = add(add(add(o, u, v*t0), S0, rr(-2.5, 2.5)), UP, rr(-1, 1)); fx.puff(q, add(add(sc(u, v), S0, rr(-5, 5)), UP, rr(-1, 3.5)), rr(1.4, 2.4), rr(5, 8.5), SMOKE, .62, rr(.9, 1.7), { h: rr(1.2, 1.7), hl: rr(.55, .8), er1: .6, d: .975, g: -4, w: rr(-2.5, 2.5), eo: 1.2, fi: .04, pri: R() < .4 ? 1 : 0 }); }
      for (let i = this.tick(46*k, dt, add(o, u, 45)); i > 0; i--) { const a = rr(4, 80), e = rr(-P.w*.75, P.w*.75), q = add(add(o, u, a), S0, e), g = L(q[0], q[2], .4); fx.add({ p: g, v: add(sc(u, rr(6, 16)), UP, rr(2, 6)), y: ADD+tongue(), s: rr(1.2, 2.4), e: .5, asp: rr(1.4, 2), r: rr(-.3, .3), c: FLM, a: rr(1.2, 2), l: rr(.3, .6), fi: .2 }); }
      for (let i = this.tick(16*k, dt, add(o, u, 60)); i > 0; i--) { const q = add(add(o, u, rr(48, 84)), S0, rr(-6, 6)); fx.puff(L(q[0], q[2], rr(2, 5)), add(sc(u, rr(3, 9)), UP, rr(5, 11)), rr(2.5, 4), rr(8, 14), SMOKE, .46, rr(2.4, 4.2), { h: .5, hl: .15, d: .985 }); }
      for (let i = this.tick(40*k, dt, add(o, u, 30)); i > 0; i--) fx.add({ p: add(add(o, u, rr(0, 30)), S0, rr(-4, 4)), v: add(add(sc(u, rr(25, 60)), S0, rr(-9, 9)), UP, rr(2, 14)), s: rr(.05, .10), c: MOLT, a: 4, l: rr(.6, 1.5), g: 14, d: .98, y: 3, sv: .03, fl: 1 });
    }
  }
  surge(dt, P, ph, up, fresh, L) {
    const fx = this.fx, D = this.app.B.map.D/2, me = this.app.me?.mech, W = [.60, .68, .68], e = P.dur-ph.left, eye = fx.eye || [0, 0, 0], sy = -1.05+up*.92; if (fresh) { this.snd('gate', L(P.mid(-D), -D, 6), { vol: 2 }); this.shake(.4, me ? [me.x, me.y, me.z] : null); }
    if (dt) for (const z of [-90, -30, 30, 90]) this.app.snd?.loop?.('dam', 'fl'+z, L(P.mid(z), z, 1), 2.6*up);
    /* 水頭：一道浪從壩腳往下游沖 */
    const zf = -D+e*78; if (zf < D && dt) for (let i = this.tick(170, dt, L(P.mid(zf), zf)); i > 0; i--) { const z = zf+rr(-6, 2), x = P.mid(z)+rr(-P.w, P.w); fx.puff([x, sy+rr(0, 1.4), z], [rr(-3, 3), rr(3, 10), rr(14, 26)], rr(.9, 1.7), rr(3, 5.5), W, .5, rr(.7, 1.4), { g: 11, wisp: R() < .35, d: .97 }); }
    /* 鏡頭附近的浪花與兩岸濺沫 */
    for (let i = this.tick(80*up, dt); i > 0; i--) { const z = clamp(eye[2]+rr(-70, 70), -D, D), edge = R() < .5, x = P.mid(z)+(edge ? (R() < .5 ? -1 : 1)*rr(P.w-1, P.w+3) : rr(-P.w, P.w)); fx.puff([x, sy+.1, z], [rr(-1, 1), rr(1, edge ? 4.5 : 2.5), rr(7, 13)], rr(.4, .9), rr(1.4, 3), W, .36, rr(.6, 1.2), { g: 8, wisp: R() < .5 }); }
    for (const m of this.app.B.mechs) if (P.at(m.x, m.z) > .15 && !m.air) for (let i = this.tick(26*up, dt, [m.x, m.y, m.z]); i > 0; i--) { const a = rr(2.2, 4.1), r = m.def.r*rr(.8, 1.2); fx.puff([m.x+Math.sin(a)*r, sy+.2, m.z+Math.cos(a)*r], [Math.sin(a)*3, rr(3, 7), Math.cos(a)*2+3], rr(.4, .8), rr(1.4, 2.6), W, .5, rr(.5, .9), { g: 13, d: .97 }); }
  }
  /* 槍上某個本地座標的世界位置 */
  gunAt(m, v, i, p) { const [sz, X, Y, Z] = v.seat ? v.seat(i) : m.def.slots[i], M = mul(mul(trs(m.x, m.y+m.def.hip+(v.bob || 0), m.z, m.tyaw), trs(X, Y, Z, 0, m.pitch || 0)), trs(0, 0, v.kick?.[i] || 0, 0, 0, 0, GUN_SCALE[sz]*(m.def.k || 1))); return xform(M, p); }
  /* 被標記、鏡面裝甲 */
  aura(m, dt, own, items, body) {
    const fx = this.fx, G = this.app.R, T = this.t, c = this.center(m), h = m.def.h, r = m.def.r;
    if (m.boost > 0) { const k = KIT[2], e = m.boost < 2 ? .5+.5*Math.sin(T*18) : 1; G.p(m.x, m.y+.3, m.z, r*1.5, ...k, 1.7*e, 0, 0, 0, 2.2); G.lights.push({ p: c, c: k, r: 12, i: 1.5*e }); for (let i = this.tick(own ? 12 : 24, dt, c); i > 0; i--) fx.add({ p: this.skin(m, 1.08), v: [rr(-.6, .6), rr(2, 5), rr(-.6, .6)], y: R() < .35 ? ADD+tongue() : 3, sv: .03, s: rr(.10, .26), e: .02, c: k, a: rr(1.6, 3), l: rr(.3, .7) }); }
    if (dt && this.app.B.map?.peril?.id === 'burn' && this.app.B.peril?.(m) > 0) { for (let i = this.tick(own ? 16 : 34, dt, c); i > 0; i--) fx.add({ p: this.skin(m, 1.05), v: [rr(-1, 1), rr(1.5, 4), rr(-1, 1)], y: ADD+tongue(), s: rr(.5, 1.1), e: .2, asp: rr(1.3, 1.9), c: FLM, a: rr(1, 1.8), l: rr(.25, .5), fi: .2 }); if (own) this.app.R.dmg = Math.max(this.app.R.dmg || 0, .45); }
    if (m.markT > 0) { const e = m.markT < 1.5 ? .5+.5*Math.sin(T*20) : 1, y = m.y+h*1.25+.8+Math.sin(T*3)*.15, bl = .8+.2*Math.sin(T*9), q = [m.x, y, m.z]; G.p(...c, h*.62, ...WARN, .30*e); G.p(m.x, m.y+.3, m.z, r*1.7, ...WARN, 1.7*bl*e, 0, 0, 0, 2.2); G.p(m.x, m.y+.12, m.z, r*1.75, .7, .03, .02, .8*e, 0, 0, 0, DEC+RING);
      items?.push({ mesh: body.gem, m: trs(...q, T*2.2, 0, 0, .62), team: [2.2, .10, .06], alpha: 1, hit: .3*bl*e, noShadow: true }); const s = .55, V = yawDir(T*2.2), P = [add(q, UP, s*1.5), add(q, V, s), add(q, UP, -s*1.5), add(q, V, -s)]; for (let i = 0; i < 4; i++) { fx.bar(P[i], P[(i+1)%4], WARN, .20, 2.2*e); fx.bar(P[i], P[(i+1)%4], [1, .75, .6], .05, 2.4*e); } G.p(...q, 1.3, ...WARN, 1.2*bl*e);
      for (let i = 0; i < 4; i++) { const a = T*1.4+i*TAU/4, k = r*1.55, f = b => [m.x+Math.cos(b)*k, m.y+h*.5, m.z+Math.sin(b)*k]; fx.bar(f(a), f(a+.45), WARN, .10, 2*e); } G.lights.push({ p: c, c: WARN, r: 12, i: 1.6*bl*e }); }
    if (m.ab?.id === 'mirror' && m.ab.on > 0) { const sw = (T*.8) % 1, gl = Math.max(0, Math.sin(T*5))**8; for (const [mesh, M] of this.shell(m, [m.x, m.y, m.z], 1.03)) items?.push({ mesh, m: M, team: CHROME, tint: [1.6, 1.8, 2, 1], pal: null, alpha: (own ? .16 : .30)+gl*.30, hit: .45+gl*1.4, heat: 0, noShadow: true }); for (let i = this.tick(own ? 12 : 26, dt, c); i > 0; i--) { const p = this.skin(m, 1.12), n = norm([p[0]-c[0], 0, p[2]-c[2]]); fx.add({ p, y: GLO+HEXA, s: rr(.6, 1.3), c: SKYC, a: rr(1.4, 2.6), l: rr(.2, .45), nx: n[0], nz: n[2] }); } for (let i = this.tick(own ? 5 : 10, dt, c); i > 0; i--) fx.add({ p: this.skin(m, 1.15), y: ADD+STAR, s: rr(1, 2.2), c: SKYC, a: rr(3, 5), l: rr(.08, .16) }); G.p(m.x, m.y+h*sw, m.z, r*1.25, ...CHROME, 1.5*(1-sw), 0, 0, 0, 2.2); G.p(...c, h*.6, ...CHROME, .20); G.lights.push({ p: add(c, UP, h*.4), c: CHROME, r: 11, i: 1.6 }); }
  }
  /* ---------- 每幀 ---------- */
  frame(dt, items) {
    const { app } = this, fx = this.fx, B = app.B, G = app.R; if (!fx || !B) return; if (fx.src !== this) { fx.src = this; fx.setup({ hi: G.hi !== false, H: (x, z) => this.H(x, z) }); this.st.clear(); this.wreck.length = 0; this.pulses = []; this.warns = []; this.wells = []; this.chains = []; this.ghosts = []; this.darts = []; } this.t += dt; const body = this.models(), me = app.me?.mech, S = app.snd;
    if (G.cam?.position) fx.eye = [G.cam.position.x, G.cam.position.y, G.cam.position.z];
    for (const m of B.mechs) if (m.hp > 0) { const q = fx.q; this.thin(m, me); this.mech(m, dt, items, body, me, dt > 0 ? S : null); fx.q = q; fx.dim = 1; }
    if (dt > 0) for (const p of this.pulses || []) { p.t += dt; const k = 1-(1-Math.min(1, p.t/p.l))**1.7; for (let i = fx.n(5, p.o); i > 0; i--) { const a = R()*TAU, b = a+rr(.15, .4), f = q => { const x = p.o[0]+Math.cos(q)*p.r*k, z = p.o[2]+Math.sin(q)*p.r*k; return [x, this.H(x, z)+rr(.2, 1.8), z]; }; fx.bolt(f(a), f(b), p.c, .06, .1); } } if (this.pulses) this.pulses = this.pulses.filter(p => p.t < p.l);
    this.wrecks(dt, items); this.flyDarts(dt, items, body); this.field(dt, items, body); drawShots(B, G, fx, dt, items, body); fx.update(dt, G);
  }
  wrecks(dt, items) {
    const fx = this.fx; this.wreck = this.wreck.filter(w => (w.t += dt) < w.l); for (const w of this.wreck) {
      w.v[1] -= 18*dt; for (let i = 0; i < 3; i++) { w.p[i] += w.v[i]*dt; w.a[i] += w.w[i]*dt; } const h = this.H(w.p[0], w.p[2])+w.r; if (w.p[1] < h) { w.p[1] = h; if (w.v[1] < -3) { fx.dust([w.p[0], h-w.r, w.p[2]], .6, this.dust); fx.sparks([w.p[0], h-w.r+.1, w.p[2]], 6, MOLT, 6, UP); } w.v[1] = w.v[1] < -4 ? -w.v[1]*.22 : 0; const k = Math.exp(-7*dt); w.v[0] *= k; w.v[2] *= k; w.w = w.w.map(v => v*k); }
      if (dt && R() < dt*7*(1-w.t/w.l) && fx.n(1, w.p)) fx.puff([...w.p], [0, rr(1, 2), 0], .2, .9, SMOKE, .45, rr(.8, 1.7), { h: w.t < 2 ? 1 : .3, hl: .25 }); const sink = Math.max(0, w.t-w.l+1.2)*1.4; items?.push({ mesh: w.mesh, m: trs(w.p[0], w.p[1]-sink, w.p[2], ...w.a, w.k), team: [.02, .02, .02], alpha: 1, hit: 0, heat: Math.max(0, .5-w.t*.16), pal: null, tint: [.16, .15, .15, 1] });
    }
  }
  /* 單台機甲的持續效果 */
  mech(m, dt, items, body, me, S) {
    if (m.ws) { const c = this.center(m), R0 = m.def.h*.64, C = m.wing.d.col, f = m.ws.t < 1 ? .5+.5*Math.sin(this.t*24) : 1, own = m === me; items?.push({ mesh: body.orb, m: trs(...c, 0, 0, 0, R0), team: C, alpha: (own ? .045 : .10)*f, hit: 0, noShadow: true }); if (dt && this.fx.far(c) < 120) for (let i = this.tick(own ? 9 : 20, dt, c); i > 0; i--) { const u = norm(rv(1)); this.fx.add({ p: add(c, u, R0), y: GLO+HEXA, s: rr(.5, 1.1), c: C, a: rr(1, 2), l: rr(.25, .5), nx: u[0], nz: u[2] }); } this.app.R.p(m.x, m.y+.3, m.z, m.def.r*1.5, ...C, 1.2*f, 0, 0, 0, 2.2); }
    const fx = this.fx, G = this.app.R, s = this.state(m), c = this.center(m), h = m.def.h, r = m.def.r, d = this.dust, own = m === me, far = fx.far(c), hid = this.app.B.hidden?.(m) && !own && m.team !== 0, A = m.ab || {}, on = k => A.id === k && A.on > 0, T = (n, f) => { for (let i = this.tick(n, dt, c); i > 0; i--) f(); }, v = this.view(m);
    for (const p of dt > 0 && v?.steps || []) { if (r > 2.4 && !own) this.shake(.05*r, p, 28); if (r > 2.8 && fx.far(p) < 60) fx.decal(p, UP, r*.28, 13, [.12, .10, .08], .5, 12); }
    if (v?.ang && dt > 0) for (const w of m.w) if (w && !w.broken && (w.id === 'nova' || w.id === 'vortex')) v.ang[w.slot] = (v.ang[w.slot] || 0)+dt*(w.id === 'nova' ? 1.1+(w.chg || 0)*9 : 1.8);
    if (hid || far > 220) return; this.aura(m, dt, own, items, body);
    if (m.big) {
      if (m.drop) { const cc = teamC(m.team).map(v => v*.6+.3); G.lights.push({ p: c, c: HOT, r: 46, i: 7 }); T(150, () => { const p = this.skin(m, 1); fx.fire(p, [rr(-3, 3), rr(6, 22), rr(-3, 3)], rr(.8, 1.4), rr(2, 3.6), rr(.35, .8), { pri: 1 }); }); T(60, () => fx.puff(add(c, rv(r*.8)), [rr(-2, 2), rr(4, 12), rr(-2, 2)], 1.6, rr(4, 6), SMOKE, .6, rr(1, 2.2), { h: .8, hl: .3 })); for (let i = 0; i < 3; i++) fx.bar(add(c, [Math.cos(i*2.1)*r*.6, h*.3, Math.sin(i*2.1)*r*.6]), add(c, [Math.cos(i*2.1)*r*.7, h*.3+26, Math.sin(i*2.1)*r*.7]), cc, .7, 1.2); }
      if (on('breath') && dt > 0) { const p = this.app.B.maw(m), F = yawDir(m.tyaw, m.pitch*.3); G.lights.push({ p: add(p, F, 14), c: HOT, r: 44, i: 6 }); if ((s.br = (s.br || 0)-dt) <= 0) { s.br = .07; this.flame(m, p, F, 3.4, BREATH); this.snd('inferno', p, { own, vol: 1.3, rate: .72 }); if (own) fx.shake = Math.max(fx.shake, .22); } }
    }
    /* 蓄力與光束 */
    for (const w of m.w) {
      if (!w) continue; const D = w.d, L = lookOf(D.id ? D : { ...D, id: w.id });
      if (D.charge && w.chg > 0) { const k = clamp(w.chg/D.charge, 0, 1), p = this.muz(m, w), q = L.s, cc = D.col; G.lights.push({ p, c: cc, r: 8+k*12, i: k*(3+q*2) }); G.p(...p, (.3+k*.9)*q, ...cc, .8+k*1.8); G.p(...p, (.10+k*.22)*q, 1, 1, 1, 2+k*4); T(70, () => { const u = norm(rv(1)), l = rr(.9, 2.2)*q, t = rr(.14, .26); fx.add({ p: add(p, u, l), v: sc(u, -l/t), l: t, s: rr(.025, .05)*q, c: cc, a: 4, y: 3, sv: .05 }); }); if (R() < dt*(8+k*26)) fx.arcs(p, (.4+k*.7)*q, cc, 1, .03); }
      const K = far < 70 && !w.broken && v?.lib?.gun?.(w.id) && GUNRIG[w.id]?.core; if (K) { const p = this.gunAt(m, v, w.slot, K), nv = w.id === 'nova', q = (nv ? .75 : .5)*(own ? .6 : 1), k = 1+(w.chg || 0)*1.2, e = w.rl > 0 ? .3 : 1; G.p(...p, q*2.1*rr(.95, 1.05)*k, ...D.col, .55*e); G.lights.push({ p, c: D.col, r: 7, i: (nv ? 1.6 : 1)*k*e }); if (R() < dt*(nv ? 5 : 2)*e) fx.arcs(p, q*1.2, D.col, 1, .022); }
      if (w.id === 'frost' && far < 60) T(own ? 2 : 5, () => fx.puff(this.muz(m, w), [rr(-.2, .2), -rr(.3, .9), rr(-.2, .2)], .10, rr(.4, .7), [.74, .86, .96], .26, rr(.7, 1.3), { wisp: 1 }));
      if (w.broken) { const p = this.mount(m, w.slot); T(9, () => fx.puff(add(p, rv(.3)), [rr(-.3, .5), rr(1.6, 3), rr(-.3, .3)], .22, rr(.8, 1.3), SMOKE, .6, rr(.9, 1.9), { h: .7, hl: .2 })); T(12, () => fx.add({ p: add(p, [rr(-.3, .3), .25, rr(-.3, .3)]), v: [0, rr(1, 2), 0], y: ADD+tongue(), s: rr(.25, .42), asp: 1.5, r: rr(-.2, .2), c: FLM, a: 1.5, l: rr(.2, .35), fi: .2 })); if (R() < dt*2.2) { fx.sparks(p, 12, MOLT, 6, UP); fx.arcs(p, .6, ARCC, 2, .025); fx.light(p, [1, .7, .4], 7, 2.5, .08); } }
      if (D.spin && w.spin <= 0 && w.rl > 0) T(5, () => fx.puff(this.muz(m, w), [0, rr(.6, 1.4), 0], .08, .5, GREY, .3, rr(.6, 1.2), { wisp: 1 }));      // 打完彈鏈，槍管冒煙
    }
    for (const k in s.beam) {
      const b = s.beam[k]; b.t -= dt; if (b.t <= 0 || b.w.broken) { delete s.beam[k]; continue; } const a = this.muz(m, b.w), L = b.L, ht = b.w.heat || 0, bw = L.bw*(1+ht*.7), u = sub(b.b, a), l = len(u), n = norm(u), f = rr(.82, 1.12), c2 = mix(b.c, [1, .9, .75], ht*.35), al = (1+ht*.6)*f; fx.bar(a, b.b, c2, bw*3.6, .55*al); fx.bar(a, b.b, c2, bw*1.15, 2.6*al); fx.bar(a, b.b, [1, .97, .92], bw*.32, 3.4);
      G.lights.push({ p: add(a, n, 1), c: b.c, r: 12, i: 2.2*f }, { p: add(b.b, n, -.6), c: b.c, r: 13+ht*7, i: (2.6+ht*3)*f }); G.p(...a, .55*L.s*f, ...b.c, 1.8); if (L.twist) { const r0 = norm(cross(n, UP)), r1 = cross(n, r0), N = Math.min(26, l/1.4|0), q = i => { const g = i*.85-this.t*26, z = bw*(1.7+ht); return add(add(add(a, u, i/N), r0, Math.cos(g)*z), r1, Math.sin(g)*z); }; for (let i = 0; i < N; i++) fx.bar(q(i), q(i+1), b.c, .03+ht*.03, 1.6*(.6+ht)); }
      if (L.siphon) { const r0 = norm(cross(n, UP)), r1 = cross(n, r0), N = Math.min(24, l/1.6|0), eat = b.surf === 'mech', q = (i, o) => { const g = i*.6+this.t*14+o, z = bw*(eat ? 2.6 : 1.5)*Math.sin(Math.PI*clamp(i/N, .04, .96))**.5; return add(add(add(a, u, i/N), r0, Math.cos(g)*z), r1, Math.sin(g)*z); }; for (const o of [0, 3.14]) for (let i = 0; i < N; i++) fx.bar(q(i, o), q(i+1, o), b.c, .035, eat ? 1.8 : .9); if (eat) { for (let i = 0; i < 5; i++) { const t = 1-(this.t*1.7+i/5)%1; G.p(...add(a, u, t), .55*(1.15-t*.5), ...b.c, 2.2); G.p(...add(a, u, t), .20, .9, 1, .9, 3.5); } G.p(...a, 1.1*f, ...b.c, 1.6); T(14, () => fx.add({ p: this.skin(m, 1.1), v: [0, rr(.8, 2), 0], s: rr(.04, .08), c: b.c, a: 2.6, l: rr(.4, .8) })); } }
      T(16, () => fx.add({ p: add(a, u, R()), v: add(rv(.8), UP, .5), s: rr(.04, .07), c: b.c, a: 2, l: rr(.2, .5) })); if (b.surf) { G.p(...add(b.b, b.n, .15), (.7+ht*.8)*L.s*f, ...b.c, 2.4); G.p(...add(b.b, b.n, .15), .28*L.s, 1, .95, .85, 4); T(40+ht*30, () => fx.sparks(add(b.b, b.n, .1), 1, b.surf === 'mech' ? MOLT : b.c, 8+ht*5, b.n, { jit: .8 })); if (b.surf !== 'mech' && b.surf !== 'shield' && R() < dt*9) fx.decal(b.b, b.n, .45*L.s+ht*.3, SCORCH, [1, .42, .12], 2.4, 1.6, 1); }
    }
    /* 狀態 */
    const F = m.fx || {}; if (F.burn > 0) {
      T(64, () => { const p = this.skin(m); fx.add({ p, v: [(m.vx || 0)*.4+rr(-.4, .4), rr(1.6, 3.6), (m.vz || 0)*.4+rr(-.4, .4)], y: ADD+tongue(), s: rr(.5, 1), e: .35, asp: rr(1.3, 1.9), r: rr(-.25, .25), c: FLM, a: rr(1.3, 2.2), l: rr(.28, .5), fi: .2 }); }); T(12, () => fx.fire(this.skin(m), [0, rr(2, 4), 0], .3, 1, rr(.5, 1), { a: .6 })); T(5, () => fx.puff(add(c, [rr(-1, 1), h*.4, rr(-1, 1)]), [.4, rr(2.4, 4), 0], .5, 1.8, SMOKE, .5, rr(1.3, 2.3))); T(10, () => fx.add({ p: this.skin(m), v: [rr(-1, 1), rr(2, 5), rr(-1, 1)], s: rr(.03, .05), c: MOLT, a: 4, l: rr(.5, 1.1) })); G.lights.push({ p: c, c: HOT, r: 14, i: 2.2*rr(.7, 1.2) }); S?.loop?.('burn', m.uid, c, own ? 1 : .8);
    }
    if (F.acid > 0) { T(38, () => fx.drop(this.skin(m), [rr(-.6, .6), -.5, rr(-.6, .6)], ACID, rr(.035, .07))); T(15, () => fx.vapour(this.skin(m), 1, rr(.4, .75), ACID)); T(16, () => fx.add({ p: this.skin(m), s: rr(.12, .3), c: ACID, a: 1.6, l: rr(.2, .5) })); G.lights.push({ p: c, c: ACID, r: 9, i: .8 }); S?.loop?.('acid', m.uid, c, .8); }
    if (m.empT > 0) { T(46, () => { const a = this.skin(m, 1.08), b = this.skin(m, 1.08); if (len(sub(a, b)) < h*.65) fx.bolt(a, b, ARCC, rr(.035, .065), rr(.06, .16), { amp: .28 }); }); if (R() < dt*7) { fx.light(c, ARCC, 13, 4, .07); fx.sparks(this.skin(m), 5, ARCC, 5, null); } T(3, () => fx.puff(this.skin(m), [0, 1.2, 0], .3, 1, [.18, .18, .21], .35, 1.2, { wisp: 1 })); S?.loop?.('emp', m.uid, c, .9); }
    if (m.rootT > 0 && s.anc) { for (const p of s.anc) { const t = add(c, [(p[0]-m.x)*.28, -h*.18, (p[2]-m.z)*.28]); fx.bar(p, t, [.55, .62, .70], .035, 1.1); fx.bar(p, t, ICE, .10, .5*rr(.6, 1.2)); G.p(...add(p, UP, .12), .35, ...ICE, 1.6); if (R() < dt*3) fx.bolt(p, t, ICE, .035, .1, { amp: .12 }); } G.p(m.x, m.y+.25, m.z, r*1.7, ...ICE, .8, 0, 0, 0, 2.2); S?.loop?.('root', m.uid, c, .7); } else if (!(m.rootT > 0)) s.anc = null;
    if (m.slow > 0) T(6, () => fx.puff([m.x+rr(-r, r), m.y+.2, m.z+rr(-r, r)], [0, .4, 0], .3, .9, d, .28, .9, { wisp: 1 }));
    /* 殘血 */
    const hp = m.hp/m.max; if (hp < .45) { T(4+(.45-hp)*22, () => fx.puff(add(c, [rr(-.6, .6)*r, h*rr(.05, .3), rr(-.6, .6)*r]), [rr(0, .7), rr(2, 4), rr(-.3, .3)], .35, rr(1, 1.8), hp < .22 ? SMOKE : [.17, .16, .155], .55, rr(1.2, 2.4), { h: hp < .22 ? .6 : 0, hl: .15 })); if (R() < dt*(hp < .22 ? 3 : 1.2)) { const p = this.skin(m); fx.sparks(p, 9, MOLT, 6, null); fx.light(p, MOLT, 7, 2, .07); } } if (hp < .22) T(12, () => fx.add({ p: add(c, [rr(-.4, .4)*r, h*rr(.1, .3), rr(-.4, .4)*r]), v: [0, rr(1.4, 2.6), 0], y: ADD+tongue(), s: rr(.35, .65), asp: 1.6, r: rr(-.2, .2), c: FLM, a: 1.6, l: rr(.25, .45), fi: .2 }));
    if (m.prot > 0) { G.p(...c, h*.72, .5, .7, 1, .22); T(8, () => fx.add({ p: this.skin(m, 1.3), v: [0, 1, 0], s: .05, c: [.5, .7, 1], a: 2, l: .6 })); }
    /* 持續型技能 */
    if (!(A.on > 0)) return; const back = add(c, yawDir(m.tyaw), -r*.8), foot = [m.x, m.y+.15, m.z], sp = [m.vx || 0, 0, m.vz || 0], jet = (p, u, l, w, k = [.55, .75, 1]) => { fx.bar(p, add(p, u, l*rr(.8, 1.15)), k, w, 3, JET+SIDE); G.p(...p, w*1.5, ...k, 1.6); };
    if (on('dash') || on('blitz')) { const u = norm(sp), bl = on('blitz'), k = bl ? [1, .6, .3] : [.5, .8, 1]; if (len(sp) > 1) { for (const z of [-.5, .5]) jet(add(back, yawDir(m.tyaw-Math.PI/2), z*r), sc(u, -1), bl ? 4.5 : 3.6, .55, k); T(60, () => fx.puff(add(foot, rv(r*.5)), add(sc(u, -rr(1, 4)), UP, rr(.4, 1.6)), .5, rr(1.3, 2.2), d, .45, rr(.7, 1.5), { d: .94 })); T(30, () => fx.add({ p: add(c, rv(r*.9)), v: sc(sp, .2), s: rr(.03, .06), c: k, a: 3, l: .3, y: 3, dx: u, sv: .1 })); if (bl) { fx.bar(add(add(c, u, r+1.4), cross(u, UP), -r*1.3), add(add(c, u, r+1.4), cross(u, UP), r*1.3), [1, .7, .4], .5, 1.1); T(16, () => fx.add({ p: add(c, u, r+1), y: ADD+RING, s: r*.8, e: r*.7, c: [1, .75, .5], a: .45, l: .16 })); this.shake(own ? dt*1.6 : 0); } } G.lights.push({ p: back, c: k, r: 13, i: 3 }); S?.loop?.('jet', m.uid, c, 1); }
    if (on('phase')) { T(46, () => fx.add({ p: this.skin(m, 1.1), v: add(sc(sp, -.15), UP, rr(.2, 1)), y: ADD+WISP, s: rr(.25, .6), c: [.5, .42, 1], a: .7, l: rr(.3, .7) })); if (R() < dt*8) fx.arcs(c, h*.4, [.6, .5, 1], 1, .03); G.lights.push({ p: c, c: [.55, .45, 1], r: 12, i: 1.6 }); }
    if (on('hover')) { const g = this.H(m.x, m.z), R0 = yawDir(m.tyaw-Math.PI/2), al = m.y-g; for (const z of [-.55, .55]) { const p = add([m.x, m.y+m.def.hip*.75, m.z], R0, z*r); jet(p, [0, -1, 0], 3.4, .5); } G.lights.push({ p: foot, c: [.55, .75, 1], r: 14, i: 3 }); if (al < 14) T(30, () => { const a = R()*TAU; fx.puff([m.x+Math.cos(a)*r*.6, g+.2, m.z+Math.sin(a)*r*.6], [Math.cos(a)*8, .6, Math.sin(a)*8], .4, 1.6, d, .4*(1-al/16), rr(.6, 1.2), { d: .92 }); }); S?.loop?.('jet', m.uid, c, .9); }
    if (on('shield')) { const f = yawDir(m.tyaw), p = add(c, f, r+1.7); if (R() < dt*5) fx.add({ p: add(p, [rr(-1, 1), rr(-1.5, 1.5), rr(-1, 1)]), y: GLO+HEXA, s: 2.2, c: teamC(m.team).map(v => v*.6+.25), a: .55, l: .6, nx: f[0], nz: f[2] }); G.lights.push({ p, c: teamC(m.team), r: 9, i: 1 }); }
    if (on('burn')) { const p2 = this.t*1.1; T(80, () => { const a = R()*TAU, k = R() < .7 ? 18*rr(.92, 1) : 18*Math.sqrt(R()), x = m.x+Math.cos(a)*k, z = m.z+Math.sin(a)*k; fx.add({ p: [x, this.H(x, z)+.4, z], v: [Math.cos(a+1.6)*2, rr(1, 3), Math.sin(a+1.6)*2], y: ADD+tongue(), s: rr(.5, 1.05), e: .3, asp: rr(1.4, 2), r: rr(-.2, .2), c: FLM, a: rr(1.1, 2), l: rr(.35, .6), fi: .2 }); }); T(26, () => { const a = p2+R()*TAU, k = rr(2, 17); fx.add({ p: [m.x+Math.cos(a)*k, m.y+rr(.2, 2), m.z+Math.sin(a)*k], v: [-Math.sin(a)*3, rr(1.5, 4), Math.cos(a)*3], s: rr(.03, .06), c: MOLT, a: 4, l: rr(.8, 1.6) }); }); T(14, () => fx.fire(add(c, [rr(-.6, .6), h*.2, rr(-.6, .6)]), [0, rr(3, 6), 0], .4, 1.4, rr(.5, .9), { a: .6 })); G.p(m.x, m.y+.3, m.z, 18, 1, .42, .12, .9, 0, 0, 0, 2.2); G.lights.push({ p: add(c, UP, 1), c: HOT, r: 24, i: 4*rr(.8, 1.1) }); S?.loop?.('burn', 'a'+m.uid, c, 1.2); }
    if (on('dome') && m.dome) { s.dome = Math.min(1, (s.dome ?? 0)+dt*3.5); const k = 1-(1-s.dome)**3, R0 = m.dome.r*k, q = m.dome.hp/m.dome.max, cc = mix([1, .35, .2], ICE, clamp(q*1.4, 0, 1)); items?.push({ mesh: body.dome, m: trs(m.x, m.y-.6, m.z, this.t*.05, 0, 0, R0), team: cc, alpha: .10+.05*(1-q)+.02*Math.sin(this.t*5), hit: 0, noShadow: true }); G.p(m.x, m.y+.25, m.z, R0, ...cc, 1.1, 0, 0, 0, 2.2); T(q < .35 ? 9 : 3, () => { const a = R()*TAU, b = rr(.1, 1.3), u = [Math.cos(a)*Math.cos(b), Math.sin(b), Math.sin(a)*Math.cos(b)]; fx.add({ p: add([m.x, m.y-.6, m.z], u, R0), y: GLO+HEXA, s: rr(1, 2.2), c: cc, a: .8, l: .7, nx: u[0], nz: u[2] }); }); S?.loop?.('dome', m.uid, c, .8); }
    if (on('drain')) { T(44, () => fx.add({ p: this.skin(m, 1.15), v: [0, rr(.5, 1.5), 0], y: ADD+WISP, s: rr(.25, .5), c: [1, .08, .06], a: .9, l: rr(.3, .6) })); G.lights.push({ p: c, c: [1, .1, .08], r: 11, i: 1.6 }); }
    if (on('drive')) { T(20, () => { const a = R()*TAU; fx.puff(add(c, [Math.cos(a)*r*.6, h*.1, Math.sin(a)*r*.6]), [Math.cos(a)*4, rr(1, 3), Math.sin(a)*4], .15, .9, [.55, .54, .52], .3, rr(.4, .8), { d: .92, wisp: 1 }); }); T(14, () => fx.add({ p: this.skin(m), v: [0, rr(2, 4), 0], s: .04, c: MOLT, a: 4, l: .6 })); G.lights.push({ p: c, c: HOT, r: 11, i: 1.8 }); }
    if (on('siege') || on('ward')) { const w = on('ward'), k = w ? 26 : r*1.8, pl = .7+.3*Math.sin(this.t*4); G.p(m.x, m.y+.3, m.z, k, ...MEND, pl, 0, 0, 0, 2.2); if (w && R() < dt*1.4) fx.add({ p: add(foot, UP, .2), y: GLO+RING, s: 1, e: k, c: MEND, a: .8, l: 1.3 }); for (const q of w ? this.app.B.mechs : [m]) if (q.team === m.team && q.hp > 0 && hyp(q.x-m.x, q.z-m.z) < k+1) { const o = this.center(q); for (let i = this.tick(q.hp < q.max || q.w.some(g => g?.broken) ? 18 : 4, dt, o); i > 0; i--) fx.add({ p: this.skin(q), v: [0, rr(.8, 2), 0], s: rr(.04, .08), c: MEND, a: 2.6, l: rr(.4, .9) }); if (q.hp < q.max && R() < dt*3) { const p = this.skin(q); fx.sparks(p, 6, [.8, 1, .85], 4, null); fx.light(p, MEND, 6, 1.6, .08); } } S?.loop?.('repair', m.uid, c, .7); }
    if (on('overwatch')) { const f = yawDir(m.tyaw, m.pitch || 0), a = add(add(c, UP, h*.3), f, r), k = this.app.map?.ray?.(a, add(a, f, 160)) ?? 1; if (own || far < 80) fx.bar(a, add(a, f, 160*k), [1, .12, .08], .02, .7); T(4, () => fx.puff(back, [0, 1.5, 0], .2, .9, GREY, .3, 1, { wisp: 1 })); }
    if (on('overload')) { T(44, () => fx.add({ p: this.skin(m), v: [0, rr(1.6, 3), 0], y: ADD+tongue(), s: rr(.3, .6), asp: 1.6, r: rr(-.2, .2), c: [1, .28, .08], a: 1.7, l: rr(.25, .45), fi: .2 })); if (R() < dt*6) fx.arcs(c, h*.45, [1, .3, .1], 1, .04); T(6, () => fx.puff(add(c, UP, h*.3), [0, 3, 0], .4, 1.4, SMOKE, .45, 1.3, { h: .8, hl: .3 })); G.lights.push({ p: c, c: [1, .25, .08], r: 14, i: 2.6*rr(.8, 1.2) }); }
    if (on('rally')) for (const q of this.app.B.mechs) if (q.team === m.team && q.hp > 0) { G.p(q.x, q.y+.3, q.z, q.def.r*1.35, ...GOLD, .8+.3*Math.sin(this.t*5), 0, 0, 0, 2.2); if (R() < dt*6) fx.add({ p: this.skin(q), v: [0, 2, 0], s: .05, c: GOLD, a: 2.6, l: .7 }); }
  }
}
