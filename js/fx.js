/* 粒子、曳光、光束、電弧、貼花、動態光。每幀把存活的粒子由遠到近寫進渲染器的單一實例緩衝。
   型別碼見 r3.js particles()；圖集由 tools/puff.py 產生。 */
import { add, norm, sub, len, dot, cross, clamp, trs, mul, yawOf } from './math.js';
const R = Math.random, rr = (a, b) => a+(b-a)*R(), rv = s => [(R()-.5)*2*s, (R()-.5)*2*s, (R()-.5)*2*s], pick = a => a[R()*a.length|0], TAU = 6.2832;
const ADD = 20, LIT = 40, DEC = 60, GLO = 80, JET = 100, JLT = 120, BAR = 116;      // 116 = 長條發光的程序光棒
const WISP = 3, STAR = 6, SIDE = 7, RING = 8, ARC = 9, CHUNK = 10, FLAKE = 11, SCORCH = 12, HOLE = 13, HEXA = 14, BEAM = 15, puffs = [0, 1, 2], tongue = () => 4+(R()*2|0);
const SMOKE = [.075, .068, .062], GREY = [.30, .28, .26], CONC = [.50, .46, .41], WHITE = [1, .9, .75], MOLT = [1, .52, .16];
const HOTC = [1, .55, .18], ICE = [.45, .85, 1], ARCC = [.55, .65, 1], VIO = [.8, .5, 1], GREEN = [.62, 1, .18];
export { ADD, LIT, DEC, GLO, JET, JLT, BAR, WISP, STAR, SIDE, RING, ARC, CHUNK, FLAKE, SCORCH, HOLE, HEXA, BEAM, puffs, tongue, SMOKE, GREY, CONC, MOLT, rr, rv, pick };

/* 每把武器的外觀。f 槍焰款式、s 尺寸、smk 煙量、cas 拋殼口徑、tr 曳光 [寬, 長, 色]、shot 彈體款式、cal 命中口徑、beam 光束款式 */
const T = (f, s, o = {}) => ({ f, s, smk: 1, cas: 0, cal: s, ...o });
export const LOOK = {
  bamboo: T('mg', .5, { cas: .13, tr: [.09, 5.5, [1, .58, .18]], cal: .52 }), trio: T('mg', .62, { cas: .15, tr: [.095, 9, [1, .78, .42]], cal: .66 }), beads: T('mg', .72, { cas: .15, tr: [.10, 6, [1, .54, .16]], cal: .58 }), tempest: T('mg', 1.15, { cas: .17, tr: [.12, 7, [1, .48, .14]], cal: .75, smk: 1.4 }),
  buck: T('shot', .7, { cas: .14, tr: [.05, 2.6, [1, .58, .22]], cal: .42, smk: 1.3 }), shard: T('shot', 1.05, { cas: .18, tr: [.045, 2.6, [1, .62, .30]], cal: .45, smk: 1.7 }), maw: T('shot', 1.8, { cas: .26, tr: [.055, 3.0, [1, .5, .2]], cal: .62, smk: 2.6 }),
  hammer: T('gun', .95, { cas: .20, tr: [.13, 6, [1, .74, .36]], cal: 1.05, smk: 1.4 }), pike: T('gun', 1.5, { cas: .30, tr: [.15, 13, [1, .93, .78]], cal: 1.5, smk: 2 }), bolas: T('coil', .5, { shot: 'dart', tr: [.05, 3, ICE], cal: .7 }), gaff: T('coil', .85, { shot: 'harpoon', tr: [.06, 4, ICE], cal: 1.3, smk: 1.4 }),
  cracker: T('rocket', .55, { shot: 'missile', ms: .6, tail: .5 }), volley: T('rocket', .75, { shot: 'missile', ms: .8, tail: .65 }), swarm: T('rocket', .5, { shot: 'missile', ms: .5, tail: .4 }), kite: T('rocket', .85, { shot: 'missile', ms: 1, tail: .8 }), hive: T('rocket', .95, { shot: 'missile', ms: 1.05, tail: .8 }), salvo: T('rocket', .7, { shot: 'missile', ms: .7, tail: .6 }), bell: T('gun', 2.5, { shot: 'shell', ms: 1.7, tail: 1.3, cas: .42, smk: 3.4 }),
  lob: T('mortar', .9, { shot: 'shell', ms: .8, tail: .5, smk: 1.5 }), rain: T('mortar', 1.4, { shot: 'shell', ms: 1.3, tail: .9, smk: 2.4 }), blight: T('spew', 1, { shot: 'acid', ms: .9 }), spit: T('spew', .72, { shot: 'acid', ms: .34 }), plague: T('spew', 1.7, { shot: 'acid', ms: 1.35 }),
  quasar: T('plasma', .85, { shot: 'plasma', ms: .62 }), dragon: T('plasma', 1.7, { shot: 'plasma', ms: 1.35 }),
  needle: T('laser', .5, { beam: 'pulse', bw: .07 }), static: T('laser', .6, { beam: 'arc', bw: .10 }), tesla: T('laser', 1, { beam: 'arc', bw: .17 }), jade: T('laser', .7, { beam: 'cont', bw: .12 }), drill: T('laser', .8, { beam: 'cont', bw: .15, twist: 1 }), sunlance: T('laser', 1.3, { beam: 'cont', bw: .30, twist: .5 }),
  stitch: T('coil', 1, { beam: 'rail', bw: .16, smk: 1.4 }), rail: T('coil', 2, { beam: 'rail', bw: .30, smk: 2.6 }), null: T('coil', 1.8, { beam: 'null', bw: .42, smk: 1 }),
  glaze: T('flame', .65), torch: T('flame', 1), inferno: T('flame', 1.55),
  caltrop: T('mortar', .75, { shot: 'mine', ms: .62, smk: 1.3 }), anvil: T('mortar', 1.25, { shot: 'shell', ms: 1.3, tail: .85, smk: 2.2 }), kiku: T('mortar', 1.9, { shot: 'mother', ms: 1.9, tail: 1.2, smk: 3 }),
  wisp: T('rocket', .65, { shot: 'cruise', ms: .85, tail: .6 }), cruise: T('rocket', 1.15, { shot: 'cruise', ms: 1.35, tail: 1 }), hound: T('rocket', 2, { shot: 'cruise', ms: 2.2, tail: 1.7, smk: 2.4 }), judge: T('silo', 2.6, { shot: 'icbm', ms: 1.15, tail: 2.6 }),
  ripsaw: T('saw', 1, { shot: 'saw', ms: 1.2, cal: 1.7 }), vortex: T('well', 1.2, { shot: 'well', ms: .9 }), nova: T('nova', 2.4, { shot: 'star', ms: 2 }), leech: T('laser', .7, { beam: 'cont', bw: .13, siphon: 1 }), frost: T('flame', 1.5, { cold: 1 }), drone: T('laser', .35, { beam: 'pulse', bw: .055 }),
};
/* 曳光與光束的粗細以「三十公尺外手機上看得清楚」為準 */
for (const L of Object.values(LOOK)) { if (L.tr) L.tr = [L.tr[0]*1.9, L.tr[1]*1.25, L.tr[2]]; if (L.bw) L.bw *= 1.7; }
/* 菊的子彈：母彈炸開後換成帶金色火星尾巴的小彈 */
const BOMBLET = T('mortar', .6, { shot: 'bomblet', ms: .75, tail: .55 });
export const lookOf = d => LOOK[d?.id] || T('mg', { L: .5, M: .8, H: 1.3 }[d?.size] || .6, { tr: [.09, 5, d?.col || HOTC] });
const refl = (d, n, k = 1) => add(d, n, -(1+k)*dot(d, n));

const isSmoke = y => (y >= LIT && y < LIT+4) || y >= JLT || y === 1;

export class FX {
  constructor() { this.ps = []; this.beams = []; this.li = []; this.em = []; this.dec = []; this.di = 0; this.shake = 0; this.max = 3600; this.q = 1; this.eye = [0, 0, 0]; this.H = () => -1e3; this.time = 0; this.lk = this.ak = this.dim = 1; this.back = [0, 0, 0]; this.sm = 0; this.smMax = 1500; }
  /* q 是畫質倍率：低畫質檔數量減半、貼花變少 */
  setup({ hi = true, H } = {}) { this.q = hi ? 1 : .5; this.max = hi ? 3600 : 1400; this.decMax = hi ? 220 : 70; this.smMax = hi ? 1500 : 560; if (H) this.H = H; this.lk = .3; this.ak = .72; }
  add(o) { const P = { v: [0, 0, 0], l: .5, s: 1, e: 0, c: WHITE, a: 1, g: 0, d: 1, t: 0, y: 0, r: R()*TAU, w: 0, ...o }; if (this.dim < 1) { P.a *= this.dim; if (P.v[1] > 0 && !P.fl) P.v = [P.v[0]+this.back[0], P.v[1]*.3-.4, P.v[2]+this.back[2]]; }
    /* 煙塵有自己的額度：超過就不再加；總量滿了，火花與閃光可以頂掉煙 */
    const sm = isSmoke(P.y); if (sm && this.sm >= this.smMax && !o.pri) return P; if (this.ps.length < this.max) { this.ps.push(P); if (sm) this.sm++; return P; }
    if (sm && !o.pri) return P; for (let i = 0; i < 6; i++) { const j = R()*this.ps.length|0; if (isSmoke(this.ps[j].y) || (o.pri && i === 5)) { this.ps[j] = P; break; } } return P; }
  /* 依距離與畫質決定要出幾顆，餘數用機率補 */
  n(c, p) { const l = p ? len(sub(p, this.eye)) : 0; c *= this.q*clamp(1.25-l/130, .22, 1); return (c|0)+(R() < c%1 ? 1 : 0); }
  far(p) { return len(sub(p, this.eye)); }
  /* 遠處的火光放大一點，螢幕上才有份量：二十公尺內照實，之後補到最多 2.4 倍 */
  rz(p) { return clamp(this.far(p)/22, 1, 2.4); }
  light(p, c, r, i, l = .12) { if (this.li.length < 24) this.li.push({ p, c, r, i, l, m: l }); }
  after(t, f) { this.em.push({ t: -t, l: 0, f, one: 1 }); }
  /* 持續發射器：每秒 rate 次呼叫 f，l 秒後消失 */
  emit(l, rate, f) { if (this.em.length < 90) this.em.push({ t: 0, l, rate: rate*this.q, f, ac: 0 }); }
  decal(p, n, s, cell, c, a, l = 40, glow = 0) { const nn = n[1] < 0 ? [n[0], 0, n[2]] : n, o = { p: add(p, nn, .02), n: norm(nn), s, k: (glow ? GLO : DEC)+cell, c, a, l, t: 0, r: R()*TAU }; if (glow) { this.add({ p: o.p, y: o.k, s, c, a, l, nx: o.n[0], nz: o.n[2], pri: 1 }); return; } this.dec[this.di++ % (this.decMax || 220)] = o; }

  /* ---------- 基本元件 ---------- */
  sparks(p, n, c, s, dir, o = {}) { for (let i = this.n(n, p); i > 0; i--) { const v = rv(s*(o.jit ?? .75)); if (dir) for (let k = 0; k < 3; k++) v[k] += dir[k]*s*rr(.35, 1.15); this.add({ p: [...p], v, l: rr(.16, .62)*(o.l || 1), s: rr(.022, .05)*(o.s || 1), c, a: 5, g: 20, d: .965, y: 3, fl: o.fl ?? 1, sv: .030 }); } }
  /* 舊介面的煙，腳步與損傷用 */
  smoke(p, n, s, c = GREY, a = .5, l = 1.4, up = 2.5) { for (let i = this.n(n, p); i > 0; i--) this.puff(add(p, rv(s*.35)), [rr(-1, 1)*s*.6, rr(.4, 1)*up, rr(-1, 1)*s*.6], s*rr(.5, .9), s*1.5, c, a, rr(.6, 1)*l); }
  puff(p, v, s, e, c, a, l, o) { const k = this.sm/this.smMax; if (k > .4 && !o?.pri) { if (R() < (k-.4)*.9) return null; l *= 1.25-k*.6; } return this.add({ p, v, s, e, c, a, l, d: .965, y: LIT+(o?.wisp ? WISP : pick(puffs)), w: rr(-.5, .5), er: 0, er1: .55, fi: .08, eo: 2, ...o }); }
  dust(p, s, c) { for (let i = this.n(3+s*2, p); i > 0; i--) { const a = R()*TAU, k = s*rr(1.2, 3); this.puff(add(p, [Math.cos(a)*s*.4, .15, Math.sin(a)*s*.4]), [Math.cos(a)*k, rr(.3, 1.1), Math.sin(a)*k], s*rr(.5, .9), s*rr(1.3, 2.2), c, .42, rr(.8, 1.7), { wisp: R() < .4, d: .93 }); } if (s > .6) for (let i = this.n(3, p); i > 0; i--) this.chunk(p, [rr(-3, 3), rr(2, 5), rr(-3, 3)], rr(.05, .13), c, 1); }
  chunk(p, v, s, c = CONC, l = 1.8, o) { return this.add({ p: [...p], v, s, c, a: 1, l: l*rr(.7, 1.2), g: 20, d: .992, y: LIT+(R() < .5 ? CHUNK : FLAKE), w: rr(-14, 14), fl: 1, fo: .12, ...o }); }
  /* 溫度煙：出生時是火，冷掉後成黑煙 */
  fire(p, v, s, e, l, o) { return this.puff(p, v, s, e, SMOKE, .95, l, { h: rr(1.05, 1.4), hl: rr(.42, .62), er: .02, er1: .62, d: .90, fi: .02, ...o }); }
  bolt(a, b, c, w, l = .09, o) { if (this.beams.length > (this.q < 1 ? 50 : 130)) return; this.beams.push({ k: 'bolt', a, b, c, w, l, m: l, amp: .16, j: 0, ...o }); }
  beam(a, b, c, w, l = .1, o) { this.beams.push({ k: 'bar', a, b, c, w, l, m: l, ...o }); }
  /* 在一個球殼上亂跳的小電弧 */
  arcs(p, r, c, n = 3, w = .035) { for (let i = this.n(n, p); i > 0; i--) { const a = add(p, norm(rv(1)), r*rr(.6, 1)), b = add(a, rv(r*.9)); this.bolt(a, b, c, w, rr(.05, .12), { amp: .28 }); } }
  shock(p, n, s, c, a = .8, l = .28) { this.add({ p, y: ADD+RING, s: s*.12, e: s, eo: 2.4, c, a: a*.13, l: l*.75, r: R()*TAU }); if (n && n[1] > .5) this.add({ p: add(p, n, .12), y: GLO+RING, s: s*.2, e: s*1.25, eo: 2.2, c, a, l: l*1.25, nx: n[0], nz: n[2] }); }
  hex(p, n, s, c, a = 1.1) { const H = this.hx = (this.hx || []).filter(h => this.time-h.t < .11 && this.time >= h.t); if (H.some(h => len(sub(h.p, p)) < 2.2)) { this.sparks(p, 2, c, 7, n); return; } H.push({ p, t: this.time }); this.add({ p: add(p, n, .15), y: GLO+HEXA, s: s*.5, e: s, eo: 3, c, a, l: .34, nx: n[0], nz: n[2], r: rr(-.1, .1), pri: 1 }); this.add({ p: add(p, n, .15), y: GLO+RING, s: s*.12, e: s*1.1, eo: 2, c, a: a*.6, l: .3, nx: n[0], nz: n[2] }); this.add({ p, y: 0, s: s*.8, c, a: .8, l: .1 }); }

  /* ---------- 槍口 ---------- */
  muzzle(p, dir, c, s, L) {
    const K = L?.f || 'mg', hot = [1, .74, .38], smk = (L?.smk || 1)*s, jet = (k, w, a, col = hot, l = .05, q = 0) => this.add({ p: add(p, dir, -.05), y: JET+SIDE, dx: dir.map(v => v*k), s: w, c: col, a, l, fx: 1, off: q, pri: 1 }), star = (k, a, col = hot, l = .045) => this.add({ p: add(p, dir, s*.18), y: ADD+STAR, s: k, c: col, a, l, r: R()*TAU, pri: 1 });
    const side = (k, a) => { const u = norm(cross(dir, [0, 1, .01])); for (const q of [1, -1]) this.add({ p: add(p, dir, -.25*s), y: JET+SIDE, dx: add(u.map(v => v*q*k), dir, k*.28), s: k*.32, c: hot, a, l: .05, fx: 1 }); };
    const back = (n, sp, sz, col, l) => { for (let i = this.n(n, p); i > 0; i--) this.puff(add(p, dir, rr(0, .8)*s), add(dir.map(v => v*sp*rr(.2, 1)), rv(sp*.12)), sz*rr(.6, 1.1), sz*rr(1.6, 2.8), col, .34, l*rr(.7, 1.2), { wisp: R() < .5, d: .88 }); };
    switch (K) {
      case 'mg': {      /* 小口徑放大口焰：橘色外焰包白熱內焰，隔發帶制退器側焰與未燃火藥 */
        const z = s*.62+.42, o = [1, .46, .12]; this.light(p, hot, 10+s*7, 2.6+2.6*s, .06); jet(rr(2.2, 3.4)*z, .74*z, 2.6, o, .06); jet(rr(1.3, 2)*z, .36*z, 4.4); star(rr(.9, 1.35)*z, 2.8, o, .055); if (R() < .5) side(1.05*z, 2.2); if (R() < .6) back(1.6*smk, 6, .28*z, GREY, .7); if (R() < .45) this.sparks(p, 3, MOLT, 17, dir, { jit: .22, l: .45 }); break;
      }
      case 'gun': this.light(add(p, dir, 1), hot, 14+s*8, 5+s*2.4, .09); jet(3.4*s, .85*s, 4.2, hot, .07); star(1.5*s, 3.4, hot, .06); side(1.9*s, 3); this.shock(add(p, dir, s*.4), null, 1.9*s, [1, .8, .6], .7, .16); for (let i = this.n(2+s*2, p); i > 0; i--) this.fire(add(p, dir, rr(.2, 1.2)*s), add(dir.map(v => v*rr(5, 14)), rv(1.6)), .28*s, .8*s, rr(.3, .7), { a: .7 }); back(4*smk, 9, .42*s, GREY, 1.6); this.sparks(p, 5*s, MOLT, 14, dir, { jit: .22, l: .5 }); break;
      case 'shot': this.light(p, hot, 14+s*7, 5+s*2, .09); for (let i = 0; i < 4; i++) this.add({ p, y: JET+SIDE, dx: add(dir, rv(.26)).map(v => v*(2.6*s+1.1)*rr(.8, 1.2)), s: .62*s+.24, c: i ? [1, .50, .15] : hot, a: 3, l: .075, fx: 1, pri: 1 }); star(1.2*s+.7, 3.2, hot, .06); for (let i = this.n(2+s*2, p); i > 0; i--) this.fire(add(p, dir, rr(.2, 1)), add(dir.map(v => v*rr(5, 13)), rv(2)), .22*s+.08, .7*s+.3, rr(.22, .5), { a: .7 }); this.shock(add(p, dir, .3), null, 1.3*s+.6, [1, .8, .6], .6, .15); this.sparks(p, 12*s, MOLT, 22, dir, { jit: .28, l: .42 }); back(5*smk, 13, .40*s, GREY, 1.1); break;
      case 'rocket': this.light(p, hot, 13+s*7, 4.5+s*1.6, .12); star(1.2*s+.5, 3, [1, .56, .2], .08); jet(1.8*s+.9, .7*s+.25, 3.2, [1, .52, .16], .09); this.shock(p, null, 1.6*s+.5, [1, .8, .6], .6, .18); this.add({ p: add(p, dir, -1.5*s-.8), y: JET+SIDE, dx: dir.map(v => -v*(2.2*s+1)), s: .7*s+.2, c: [1, .55, .2], a: 2.4, l: .10, fx: 1 }); this.sparks(p, 7*s+3, MOLT, 13, dir, { jit: .5, l: .7 }); for (let i = this.n(4*s+2, p); i > 0; i--) this.fire(add(p, dir, -rr(.4, 1.6)*s), add(dir.map(v => -v*rr(4, 11)), rv(1.4)), .24*s, .9*s, rr(.4, .9), { c: GREY, h: .95, hl: .25, a: .55 }); back(2*smk, 5, .4*s, [.42, .40, .37], 1.4); break;
      case 'mortar': this.light(add(p, dir, 1), hot, 13+s*7, 4+s*2, .09); jet(2.6*s, 1.0*s, 3.6, hot, .07); star(1.4*s, 3); this.shock(p, null, 2.2*s, [1, .8, .6], .55, .18); back(7*smk, 7, .55*s, GREY, 1.9); this.sparks(p, 4*s, MOLT, 9, dir, { jit: .4 }); break;
      case 'plasma': this.light(p, c, 14+s*6, 4+s*2, .14); star(1.5*s, 3, c, .09); this.shock(p, null, 1.6*s, c, 1.1, .18); jet(2.2*s, .7*s, 3, c, .08); for (let i = this.n(6*s, p); i > 0; i--) this.add({ p: [...p], v: add(dir.map(v => v*rr(3, 10)), rv(3)), l: rr(.15, .35), s: rr(.10, .22)*s, c, a: 2.4, d: .92 }); this.arcs(p, .8*s, c, 2, .03); break;
      case 'laser': this.light(p, c, 9+s*5, 2.4+s*1.4, .09); this.add({ p, y: ADD+STAR, s: rr(.8, 1.15)*s+.35, c, a: 2.8, l: .07, pri: 1 }); jet(1.5*s+.5, .42*s+.12, 2.4, c, .06); if (R() < .4) this.arcs(p, .5*s+.2, c, 1, .022); this.add({ p, s: .38*s, c: [.9, .95, 1], a: 3, l: .05 }); break;
      case 'coil': this.light(p, c, 14+s*9, 5+s*3, .14); star(1.7*s, 3.6, c, .09); jet(3*s, .6*s, 3, c, .08); this.shock(p, null, 2.4*s, c, 1, .2); this.arcs(p, 1.0*s, c, 5, .035*s+.02); back(4*smk, 6, .34*s, [.46, .47, .50], 1.7); this.sparks(p, 6*s, c, 12, dir, { jit: .6 }); break;
      case 'saw': this.light(p, hot, 13, 4, .1); star(1.3*s, 3, hot, .06); this.shock(p, null, 1.9*s, [1, .8, .5], .8, .16); this.sparks(p, 26*s, MOLT, 20, dir, { jit: .45, l: .8 }); side(1.7*s, 2.6); back(3*smk, 8, .3*s, GREY, 1); break;
      case 'well': this.light(p, c, 24, 7, .22); star(2*s, 3.6, c, .1); for (let i = 0; i < 3; i++) this.add({ p: add(p, dir, i*.7), y: ADD+RING, s: (2.6-i*.5)*s, e: -(2.1-i*.4)*s, c, a: .5, l: .22+i*.05 }); this.arcs(p, 1.5*s, c, 6, .05); this.sparks(p, 9*s, c, 11, dir, { jit: .7 }); break;
      case 'nova': this.light(p, c, 34, 5, .3); star(3, 1.8, c, .12); star(1.4, 2, [.85, .94, 1], .07); jet(6.5, 2, 4, c, .12); this.shock(p, null, 6, c, 1.6, .32); this.shock(add(p, dir, 1.4), null, 3.6, [.8, .9, 1], 1.4, .24); this.arcs(p, 3, c, 11, .07); this.sparks(p, 26, c, 18, dir, { jit: .8, s: 1.3 }); back(6, 9, .8, [.40, .44, .54], 1.6); break;
      case 'silo': {      /* 井口噴焰：火先衝出來，煙柱往上，溢出的煙沿井壁往下翻 */
        this.light(p, hot, 34, 11, .5); star(3.4, 4, hot, .1); this.shock(p, null, 5, [1, .8, .6], .8, .3); for (let i = this.n(12, p); i > 0; i--) this.fire(add(p, rv(.4)), [rr(-3, 3), rr(3, 12), rr(-3, 3)], .7, rr(1.4, 2.4), rr(.4, .8), { pri: 1 }); this.sparks(p, 30, MOLT, 14, dir, { jit: .9 });
        this.emit(1.0, 46, u => { const a = R()*TAU, k = rr(2.5, 6); this.puff(add(p, [Math.cos(a)*.7, rr(-.3, .4), Math.sin(a)*.7]), [Math.cos(a)*k, rr(-1.5, 2.2), Math.sin(a)*k], .55, rr(1.5, 2.6), [.50, .48, .45], .44*(1-u*.5), rr(1.1, 2.2), { d: .93, h: u < .5 ? .75 : 0, hl: .14 }); if (R() < .5) this.puff(add(p, rv(.5)), [rr(-.7, .7), rr(6, 15), rr(-.7, .7)], .7, rr(1.8, 3.2), [.46, .44, .42], .5, rr(1.6, 3), { d: .955, h: .9, hl: .16 }); }); break;
      }
      case 'spew': this.light(p, c, 8+s*3, 1.8, .1); this.add({ p, y: ADD+STAR, s: .8*s, c, a: 1.4, l: .07 }); for (let i = this.n(5*s+2, p); i > 0; i--) this.drop(p, add(dir.map(v => v*rr(5, 13)), rv(2)), c, rr(.04, .10)*(.6+s*.5)); this.vapour(p, 2*s, .4*s, c); break;
    }
  }
  casing(p, right, s) { if (this.far(p) > 60) return; this.add({ p: [...p], v: add(add(right.map(v => v*rr(3, 5)), [0, rr(2.5, 4.5), 0]), rv(.7)), s, c: [.62, .40, .16], a: 1, l: rr(1.6, 2.6), g: 20, y: LIT+FLAKE, w: rr(-24, 24), fl: 1, fo: .1 }); }
  drop(p, v, c, s = .07, o) { return this.add({ p: [...p], v, s, c: [c[0]*.7, c[1]*.8, c[2]*.4], a: 2.2, l: rr(.4, .9), g: 19, d: .985, y: 3, sv: .022, fl: 2, ...o }); }
  vapour(p, n, s, c = GREEN) { const k = [c[0]*.13+.12, c[1]*.10+.15, c[2]*.05+.08]; for (let i = this.n(n, p); i > 0; i--) this.puff(add(p, rv(s*.5)), [rr(-.8, .8), rr(.6, 1.8), rr(-.8, .8)], s*rr(.5, .9), s*rr(1.3, 2.3), k, .24, rr(.9, 2), { wisp: R() < .4, er1: .18 }); }

  /* ---------- 命中：傷害種類 × 表面 ---------- */
  /* 四種表面要一眼分得出來：裝甲噴橘火星與碎甲、護盾亮六角格、牆面掉灰塊、地面掀土柱 */
  hitKin(p, n, dir, surf, k = .5, dust = CONC, col = MOLT) {
    if (surf === 'shield') return this.hex(p, n, 1.6+k*1.7, ICE, 1.5);
    k = k*1.55+.25;
    if (surf === 'mech') {
      const r = norm(add(refl(dir, n, .7), n, .35)), o = add(p, n, .15); this.add({ p: o, y: ADD+STAR, s: rr(.8, 1.15)*(k+.5), c: [1, .62, .22], a: 3.4, l: .07, pri: 1 }); this.add({ p: o, s: .55+k*.6, c: [1, .5, .14], a: 2, l: .08, pri: 1 });
      this.fire(add(p, n, .2), add(r.map(v => v*rr(2, 5)), [0, 1, 0]), .16+k*.26, .3+k*.5, rr(.16, .32), { a: .95 }); this.sparks(o, 7+k*13, col, 12+k*8, r, { jit: .6, s: 1.5+k*.4 }); if (R() < .5) this.light(p, [1, .6, .25], 8+k*5, 2+k, .07);
      if (R() < .25+k*.12) this.add({ p: [...p], v: norm(add(r, rv(.35))).map(v => v*rr(60, 95)), l: rr(.12, .3), s: .05+k*.02, c: [1, .6, .22], a: 5, y: 3, sv: .045, g: 6 });      // 跳彈
      for (let i = this.n(1.4+k*3.4, p); i > 0; i--) this.chunk(p, add(r.map(v => v*rr(2, 8)), rv(2.4)), rr(.05, .11)*(1+k*.6), pick([GREY, [.42, .40, .36], [.12, .12, .13]]), 1); this.puff(add(p, n, .25), add(n.map(v => v*1.5), [0, .8, 0]), .24+k*.3, .7+k*.8, [.13, .12, .115], .5, rr(.4, .9), { wisp: 1 });
      if (k > .9) this.shock(p, n, 1.3+k, [1, .7, .4], .9, .16); return;
    }
    const wall = surf === 'wall', c = wall ? CONC : dust, up = norm(add(n, dir, wall ? -.25 : -.12)); this.decal(p, n, rr(.30, .42)*(.7+k), HOLE, wall ? [.075, .068, .06] : [.10, .080, .058], .9, 45);
    for (let i = this.n(2.6+k*4, p); i > 0; i--) this.puff(add(p, n, .1), add(up.map(v => v*rr(2.5, 7.5)*(.8+k*.7)), rv(1.2)), .2+k*.22, rr(.9, 1.9)*(.5+k*.8), c.map(v => v*(wall ? .85 : .6)), .55, rr(.5, 1.25), { wisp: R() < .25, d: .90, g: 1.6 });
    if (wall) { this.sparks(add(p, n, .06), 4+k*6, MOLT, 9+k*5, up, { jit: .6, l: .7, s: 1.4 }); this.add({ p: add(p, n, .1), y: ADD+STAR, s: .5+k*.5, c: [1, .6, .22], a: 2.4, l: .05 }); }
    else for (let i = this.n(2+k*2.4, p); i > 0; i--) this.puff(add(p, [0, .1, 0]), [rr(-1, 1)*(.5+k), rr(5, 9)*(.7+k*.5), rr(-1, 1)*(.5+k)], .14+k*.12, .45+k*.5, dust.map(v => v*.45), .8, rr(.45, .8), { d: .95, g: 13, wisp: 1 });      // 土柱
    for (let i = this.n(1.8+k*4, p); i > 0; i--) this.chunk(p, add(up.map(v => v*rr(3, 10)), rv(2.4)), rr(.05, .12)*(.8+k*.7), c.map(v => v*.8), 1.3); if (k > .9) this.puff(add(p, n, .3), n.map(v => v*2), .5*k, 1.7*k, c, .42, rr(1.4, 2.4));
  }
  hitEng(p, n, dir, surf, c, k = .5, dust = CONC) {
    if (surf === 'shield') return this.hex(p, n, 1.4+k*1.8, c, 2);
    const o = add(p, n, .08); this.light(o, c, 9+k*9, 2.2+k*2.4, .13); this.add({ p: o, y: ADD+STAR, s: rr(.9, 1.3)*(.5+k*1.2), c, a: 3.4, l: .1, pri: 1 }); this.add({ p: o, s: .8+k*1.1, c, a: 2, l: .16 }); this.sparks(o, 6+k*12, surf === 'mech' ? MOLT : c, 7+k*7, n, { jit: .85, s: 1.6 });
    for (let i = this.n(1.5+k*3, p); i > 0; i--) this.add({ p: add(o, rv(.12)), v: add(n.map(v => v*rr(1, 4)), rv(1.5)), y: ADD+pick(puffs), s: .22+k*.3, e: .3+k*.5, c, a: rr(1, 1.7), l: rr(.12, .28), d: .9, w: rr(-3, 3) });      // 帶色電漿霧
    for (let i = this.n(1.6+k*4, p); i > 0; i--) this.add({ p: [...o], v: add(n.map(v => v*rr(1.5, 5)), rv(2)), l: rr(.5, 1.1), s: rr(.05, .10), c: MOLT, a: 3.8, g: 15, y: 3, sv: .028, fl: 1 });      // 熔滴
    this.puff(o, add(n.map(v => v*1.2), [0, 1, 0]), .26+k*.28, .9+k*.9, surf === 'mech' ? [.11, .10, .10] : dust, .44, rr(.5, 1.1), { wisp: 1 }); if (surf !== 'mech') { this.decal(p, n, .4+k*.8, SCORCH, [.022, .020, .019], .85, 40); this.decal(p, n, .36+k*.6, pick(puffs), [1, .30, .06], 2.2, rr(.8, 1.7), 1); }
  }
  hitAcid(p, n, surf, c, k = .5) {
    if (surf === 'shield') return this.hex(p, n, 1+k*1.4, c); const o = add(p, n, .1); this.light(o, c, 8+k*5, 1.4+k, .22);
    for (let i = this.n(6+k*13, p); i > 0; i--) this.drop(o, add(n.map(v => v*rr(2, 6)), rv(3.4+k*2.4)), c, rr(.035, .085)*(1+k*.5)); this.add({ p: o, y: ADD+STAR, s: .6+k*.8, c, a: 1.3, l: .1 }); this.vapour(o, 3+k*4, .45+k*.65, c);
    if (surf !== 'mech' && n[1] <= .4) this.decal(p, n, .5+k, SCORCH, [.05, .065, .015], .85, 40); if (surf !== 'mech' && n[1] > .4) { const s = .7+k*2.2; this.decal(p, n, s, SCORCH, [.045, .060, .012], .92, 45); this.decal(p, n, s*.9, SCORCH, [c[0]*.6, c[1]*.7, c[2]*.4], .5, 3.4+k*2, 1); this.emit(2.4+k*2, 7+k*9, () => { const q = add(p, [rr(-1, 1)*s*.7, .05, rr(-1, 1)*s*.7]); if (R() < .3) this.vapour(q, 1, .35+k*.35, c); else this.add({ p: q, v: [0, rr(.4, 1.3), 0], l: rr(.2, .45), s: rr(.04, .11), c, a: 1.3 }); }); }
  }
  /* 通用爆炸。舊呼叫 boom(p, s, c, dust) 仍可用；s 約等於火球半徑 */
  boom(p, s, c = HOTC, dust = CONC, o = {}) {
    const n = o.n || [0, 1, 0], air = o.air, mech = o.surf === 'mech', gnd = !air && !mech && n[1] > .5, f = clamp(s/2, .35, 2.2), m = add(p, n, air ? 0 : s*.22); this.light(add(m, [0, .6, 0]), [1, .62, .28], 10+s*6, 6+s*1.1, .32); this.li.at(-1) && (this.li.at(-1).pri = 1);
    this.add({ p: m, y: ADD+STAR, s: s*1.5, c: [1, .82, .55], a: 4.5, l: .07, pri: 1 }); this.add({ p: m, s: s*2.3, c: [1, .62, .28], a: 1.5, l: .13, pri: 1 }); this.shock(m, n, s*2.3, [1, .84, .66], .24, .22+s*.03);
    for (let i = this.n(7+s*3.4, p); i > 0; i--) { const u = norm(add(rv(1), n, air ? 0 : .75)); this.fire(add(m, u, s*rr(.05, .3)), u.map(v => v*s*rr(1.4, 4.6)), s*rr(.26, .46), s*rr(.5, .95), rr(.5, 1.05)*(.75+f*.3), { pri: 1 }); }
    for (let i = this.n(4+s*2.2, p); i > 0; i--) this.puff(add(m, rv(s*.35)), [rr(-1, 1)*s*.5, rr(1.4, 3.6)*(.6+f*.4), rr(-1, 1)*s*.5], s*rr(.35, .6), s*rr(.9, 1.7), SMOKE, .60, rr(1.4, 3.1)*(.6+f*.45), { h: .55, hl: .22, er1: .7, d: .975, fi: .14 });
    if (gnd) { const N = this.n(8+s*4, p); for (let i = 0; i < N; i++) { const a = i/N*TAU+rr(-.2, .2), k = s*rr(2.6, 4.8); this.puff(add(p, [Math.cos(a)*s*.4, .2, Math.sin(a)*s*.4]), [Math.cos(a)*k, rr(.4, 1.6), Math.sin(a)*k], s*rr(.22, .38), s*rr(.7, 1.3), dust, .46, rr(1, 2.3)*(.7+f*.3), { d: .90, wisp: R() < .35 }); }
      for (let i = this.n(4+s*2.4, p); i > 0; i--) this.puff(add(p, [0, .2, 0]), [rr(-1, 1)*s*1.7, s*rr(3, 6.5), rr(-1, 1)*s*1.7], s*rr(.16, .28), s*rr(.5, .9), dust.map(v => v*.62), .72, rr(.6, 1.3), { d: .945, g: 9, wisp: 1 }); }
    if (!air && !mech) { this.decal(p, n, s*rr(1.05, 1.35), SCORCH, [.016, .014, .013], .95, 60); this.decal(p, n, s*.62, SCORCH, [1, .34, .08], 2, rr(1, 2), 1); }
    for (let i = this.n(5+s*3.4, p); i > 0; i--) { const u = norm(add(rv(1), n, .9)); this.chunk(m, u.map(v => v*rr(5, 11)*(.7+f*.5)), rr(.05, .15)*(.6+f*.6), mech ? pick([GREY, [.09, .09, .10]]) : dust.map(v => v*.7), 2, R() < .3 ? { tr: 1 } : 0); }
    this.sparks(m, 9+s*7, MOLT, 9+s*3.6, n, { jit: .95, l: 1.2, s: 1.2 });
  }
  plasmaBoom(p, s, c, o = {}) {
    const n = o.n || [0, 1, 0], m = add(p, n, .3*s), deep = c.map(v => v*.7); this.light(m, c, 12+s*6, 6+s, .3); this.add({ p: m, y: ADD+STAR, s: s*1.5, c, a: 4, l: .1, pri: 1 }); this.add({ p: m, s: s*2.2, c, a: 1.8, l: .2, pri: 1 }); this.shock(m, n, s*2.4, c, 1.2, .3); if (o.surf === 'shield') this.hex(p, n, s*1.3, c, 2);
    for (let i = this.n(8+s*5, p); i > 0; i--) { const u = norm(add(rv(1), n, .5)); this.add({ p: add(m, u, s*.2), v: u.map(v => v*s*rr(2, 6)), y: ADD+pick(puffs), s: s*rr(.22, .4), e: s*rr(.3, .6), c: R() < .4 ? c : deep, a: rr(1.1, 2), l: rr(.2, .48), d: .88, w: rr(-2, 2) }); } this.sparks(m, 10+s*7, c, 9+s*3, n, { jit: 1 }); this.arcs(m, s*1.3, c, 5, .05);
    for (let i = this.n(3+s, p); i > 0; i--) this.puff(add(m, rv(s*.3)), [rr(-1, 1), rr(1, 2.4), rr(-1, 1)], s*.35, s*1.1, [.20, .21, .24], .36, rr(.9, 1.9), { wisp: R() < .5 }); if (!o.air && o.surf !== 'mech' && o.surf !== 'shield') { this.decal(p, n, s*1.05, SCORCH, [.018, .018, .020], .9, 50); this.decal(p, n, s*.85, SCORCH, c, 2.2, rr(1.2, 2), 1); }
  }
  /* 重彈頭：火球之外再加火柱、蕈狀雲、外推的塵牆、連環小爆與久燒的煙。s 約等於火球半徑 */
  nuke(p, s, dust = CONC, o = {}) {
    const c = o.c || HOTC, m = add(p, [0, s*.5, 0]); this.boom(p, s, HOTC, dust, { n: [0, 1, 0], surf: o.surf }); this.light(add(p, [0, s*.8, 0]), c, 30+s*9, 16, .8); this.add({ p: m, y: ADD+STAR, s: s*3.4, c, a: 5, l: .12, pri: 1 }); this.add({ p: m, s: s*4.6, c, a: 1.6, l: .28, pri: 1 });
    for (const [d, k, a] of [[0, 3.4, 2.4], [.10, 2.7, 1.4]]) this.after(d, () => this.add({ p: add(p, [0, .35, 0]), y: GLO+RING, s: s*.4, e: s*k, eo: 2, c, a, l: .75, pri: 1 }));
    for (let i = this.n(9+s*2.2, p); i > 0; i--) this.after(R()*.22, () => { const u = R(); this.fire(add(p, [rr(-.3, .3)*s, u*s*.7, rr(-.3, .3)*s]), [rr(-.5, .5)*s*.5, s*rr(1.9, 3.7), rr(-.5, .5)*s*.5], s*.32, s*rr(.6, 1), rr(1, 1.9), { d: .965, pri: 1, hl: rr(.5, .8) }); });
    this.after(.34, () => { for (let i = this.n(9+s*2, p); i > 0; i--) { const a = R()*TAU, k = s*rr(.7, 1.5); this.fire(add(p, [Math.cos(a)*s*.35, s*rr(1.7, 2.2), Math.sin(a)*s*.35]), [Math.cos(a)*k, rr(.6, 2.2), Math.sin(a)*k], s*.45, s*rr(.7, 1.1), rr(1.6, 2.8), { d: .97, pri: 1, hl: rr(.25, .5) }); } });
    for (let i = 0, N = this.n(18+s*3, p); i < N; i++) { const a = i/N*TAU+rr(-.12, .12), k = s*rr(4.2, 6.6); this.puff(add(p, [Math.cos(a)*s*.7, .4, Math.sin(a)*s*.7]), [Math.cos(a)*k, rr(.5, 2.4), Math.sin(a)*k], s*.24, s*rr(.7, 1.2), dust, .5, rr(1.6, 3), { d: .93 }); }
    for (let i = this.n(6+s*2, p); i > 0; i--) { const a = R()*TAU, k = rr(4, 13); this.chunk(m, [Math.cos(a)*k, rr(9, 20), Math.sin(a)*k], rr(.14, .36), dust.map(v => v*.5), 2.8, { tr: 2, pri: 1 }); }
    for (let i = 0; i < 3; i++) this.after(.16+i*.13+R()*.05, () => this.boom(add(p, [rr(-1, 1)*s*.9, s*rr(.2, .7), rr(-1, 1)*s*.9]), s*rr(.28, .42), HOTC, dust, { air: 1 })); this.emit(5, 5, u => this.puff(add(p, [rr(-.4, .4)*s, s*.3, rr(-.4, .4)*s]), [rr(.2, 1), rr(2.4, 4.4), rr(-.4, .4)], s*.3, s*rr(.6, 1), SMOKE, .55*(1-u*.6), rr(2, 3.6), { d: .99, h: .4, hl: .12 }));
  }
  /* 恆星塌縮：先向內抽一口氣，再整顆炸開，地上留下還在燒的電漿 */
  starBurst(p, s, c, o = {}) {
    const g = add(p, [0, .35, 0]), m = add(p, [0, s*.45, 0]); this.plasmaBoom(p, s*.7, c, o); this.light(m, c, 28+s*8, 9, .7); this.add({ p: m, y: ADD+STAR, s: s*3.2, c, a: 2.4, l: .16, pri: 1 }); this.add({ p: m, s: s*1.2, c: [.85, .94, 1], a: 2.2, l: .16, pri: 1 }); this.add({ p: m, s: s*3.4, c, a: .7, l: .45, pri: 1 });
    for (let i = this.n(26, p); i > 0; i--) { const u = norm(rv(1)), k = s*rr(1.8, 4.2); this.puff(add(m, u, s*.3), u.map(v => v*k), s*.35, s*rr(.5, .85), pick([[.04, .12, .42], [.07, .20, .55], [.10, .12, .20]]), .62, rr(.7, 1.5), { d: .93, pri: 1 }); this.add({ p: add(m, u, s*.35), v: u.map(v => v*k*1.1), y: ADD+pick(puffs), s: s*.3, e: s*rr(.4, .7), c, a: rr(.55, 1), l: rr(.35, .8), d: .93, w: rr(-2, 2), pri: 1 }); }
    for (let i = 0; i < 3; i++) this.after(i*.09, () => { this.add({ p: g, y: GLO+RING, s: 1, e: s*(2.9-i*.6), eo: 2.1, c, a: 1.5-i*.35, l: .7, pri: 1 }); this.add({ p: m, y: ADD+RING, s: s*.3, e: s*(2.2-i*.4), eo: 2.2, c, a: .2, l: .4, pri: 1 }); }); this.decal(this.H ? [p[0], this.H(p[0], p[2]), p[2]] : p, [0, 1, 0], s*.9, SCORCH, [.02, .025, .05], .9, 45);
    for (let i = this.n(11, p); i > 0; i--) { const a = R()*TAU, k = s*rr(1.1, 2), q = [p[0]+Math.cos(a)*k, 0, p[2]+Math.sin(a)*k]; q[1] = Math.max(this.H(q[0], q[2]), p[1]-6)+.1; this.bolt(m, q, c, rr(.05, .10), rr(.18, .45), { amp: .2 }); }
    for (let i = this.n(20, p); i > 0; i--) { const u = norm(add(rv(1), [0, .45, 0])); this.add({ p: add(m, u, s*.4), v: u.map(v => v*s*rr(4, 8)), y: 3, sv: .05, s: rr(.05, .11), c, a: 5, l: rr(.4, .9), d: .95, g: 5, pri: 1 }); }
    this.emit(2.4, 26, u => { const a = R()*TAU, k = Math.sqrt(R())*s*1.1, q = add(p, [Math.cos(a)*k, .25, Math.sin(a)*k]); this.add({ p: q, v: [0, rr(.8, 2.6), 0], y: ADD+tongue(), s: rr(.4, .8)*(1-u*.6), asp: rr(1.3, 1.9), r: rr(-.2, .2), c, a: rr(.9, 1.6)*(1-u*.5), l: rr(.3, .55), fi: .2 }); if (R() < .12) this.arcs(q, 1, c, 1, .03); });
  }
  acidBoom(p, s, c, o = {}) { const n = o.n || [0, 1, 0]; if (o.surf === 'shield') this.hex(p, n, s*1.2, c); this.hitAcid(p, n, o.surf === 'shield' ? 'mech' : o.surf || 'ground', c, s*.85); const m = add(p, n, s*.25); this.shock(m, n, s*2, c, .3, .3); for (let i = this.n(6+s*3, p); i > 0; i--) { const u = norm(add(rv(1), n, .8)); this.puff(add(m, u, s*.2), u.map(v => v*s*rr(1, 3)), s*.3, s*rr(.7, 1.3), [c[0]*.13+.10, c[1]*.10+.13, c[2]*.05+.06], .36, rr(1.1, 2.6), { d: .92, er1: .2 }); } }
  death(p, h, dust) { this.boom(p, h*.62, HOTC, dust, { air: 1 }); for (let i = 0; i < 5; i++) this.after(.12+i*.17+R()*.06, () => this.boom(add(p, rv(h*.32)), rr(1.3, 2.4), HOTC, dust, { air: 1 })); for (let i = this.n(12, p); i > 0; i--) { const v = rv(13); v[1] = Math.abs(v[1])+6; this.chunk(p, v, rr(.12, .34), [.10, .10, .11], 2.4, { tr: 2, pri: 1 }); } }

  /* ---------- 每幀 ---------- */
  update(dt, G) {
    const C = G.cam?.position; if (C) this.eye = [C.x, C.y, C.z]; const E = this.eye, D = G.pd, put = (x, y, z, s, c, a, sx, sy, sz, t) => { const i = G.pn; if ((i+1)*12 > D.length) return; G.pn++; const o = i*12; D[o] = x; D[o+1] = y; D[o+2] = z; D[o+3] = s; D[o+4] = c[0]; D[o+5] = c[1]; D[o+6] = c[2]; D[o+7] = a; D[o+8] = sx; D[o+9] = sy; D[o+10] = sz; D[o+11] = t; }; this.time += dt;
    for (let i = this.em.length; i--;) { const e = this.em[i]; e.t += dt; if (e.one) { if (e.t >= 0) { this.em.splice(i, 1); e.f(); } continue; } if (e.t > e.l) { this.em.splice(i, 1); continue; } e.ac += dt*e.rate; while (e.ac > 1) { e.ac--; e.f(e.t/e.l); } }
    for (const d of this.dec) { if (!d) continue; d.t += dt; if (d.t > d.l) continue; const x = d.p[0]-E[0], z = d.p[2]-E[2]; if (x*x+z*z > 14400) continue; put(...d.p, d.s, d.c, d.a*Math.min(1, (d.l-d.t)/4), d.r, d.n[0], d.n[2], d.k); }
    const ps = this.ps, keep = []; for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p.t += dt; if (p.t >= p.l) continue; const v = p.v, q = p.p; if (p.d < 1) { const k = Math.pow(p.d, dt*60); v[0] *= k; v[1] *= k; v[2] *= k; } v[1] -= p.g*dt; q[0] += v[0]*dt; q[1] += v[1]*dt; q[2] += v[2]*dt; p.r += p.w*dt;
      if (p.fl && v[1] < 0) { const h = this.H(q[0], q[2])+(p.y > 19 ? p.s*.6 : .03); if (q[1] < h) { if (p.fl === 2) { if (R() < .12 && p.y === 3) this.decal([q[0], h, q[2]], [0, 1, 0], p.s*rr(2, 5), SCORCH, p.c, 1.2, 1.4, 1); continue; } q[1] = h; if (v[1] < -2.5) { v[1] *= -.32; v[0] *= .55; v[2] *= .55; p.w *= .5; } else { v[1] = 0; v[0] *= .8; v[2] *= .8; p.w = 0; if (p.y === 3) p.l = Math.min(p.l, p.t+.12); } } }
      if (p.tr && dt && p.t < p.l*.7 && v[0]*v[0]+v[1]*v[1]+v[2]*v[2] > 7 && R() < dt*38*this.q) this.puff([...q], [0, .8, 0], .08+p.s*.8, .3+p.s*2, SMOKE, .34, rr(.4, .9), { h: p.tr > 1 ? 1.1 : .7, hl: .3 }); p.z = (q[0]-E[0])**2+(q[1]-E[1])**2+(q[2]-E[2])**2; keep.push(p);
    }
    this.sm = 0; for (const p of keep) if (isSmoke(p.y)) this.sm++; keep.sort((a, b) => (b.z || 0)-(a.z || 0)); this.ps = keep;
    for (const p of keep) {
      const u = p.t/p.l, q = p.p, y = p.y, z = clamp(Math.sqrt(p.z)/22, 1, 2.4), s = (p.s+p.e*(p.eo ? 1-Math.pow(1-u, p.eo) : u))*(y < DEC ? y >= LIT ? 1+(z-1)*.45 : z : y >= JET ? z : 1); if (y === 3) { const k = p.sv || .035; const L = k*(1+(z-1)*.6); put(q[0], q[1], q[2], s, p.c, p.a*(1-u*u), p.v[0]*L, p.v[1]*L, p.v[2]*L, 3); continue; } if (y < 3) { put(q[0], q[1], q[2], s, p.c, p.a*(y === 1 ? Math.min(1, u*8)*(1-u) : (1-u)*(1-u)), p.r, 0, 0, y); continue; }
      if (y >= JET) { put(q[0], q[1], q[2], s, p.c, p.a*(1-u*.6)*(y < JLT ? this.ak : 1), p.dx[0], p.dx[1], p.dx[2], y); continue; } if (y >= DEC) { put(q[0], q[1], q[2], s, p.c, p.a*(1-u)*(1-u*.3), p.r, p.nx || 0, p.nz || 0, y); continue; }
      if (y >= LIT) { const ch = y >= LIT+CHUNK, a = ch ? p.a*Math.min(1, (1-u)/(p.fo || .15)) : p.a*Math.min(1, u/(p.fi || .05))*Math.pow(1-u, .85), h = p.h ? p.h*Math.max(0, 1-u/p.hl)**.8 : 0; put(q[0], q[1], q[2], s, p.c, a, p.r, h, ch ? 0 : p.er+(p.er1-p.er)*u, y); continue; }
      const tg = y === ADD+4 || y === ADD+5;      // 火舌只佔格子中間一條，放大補回來
      put(q[0], q[1]+(tg ? s*.3 : 0), q[2], tg ? s*1.75 : s, p.c, p.a*this.ak*(p.fi ? Math.min(1, u/p.fi) : 1)*(1-u), p.r, p.asp || 0, 0, y);
    }
    /* 光束與電弧：疊在最上面 */
    let bn = 0; for (const b of this.beams) { b.l -= dt; if (b.l <= 0 && b.m > 0) continue; if (b.m) this.beams[bn++] = b; const k = b.m ? b.l/b.m : 1, d = sub(b.b, b.a); if (b.k === 'bar') { const f = b.fl ? rr(1-b.fl, 1) : 1; put(...b.a, b.w*(b.thin ? .35+.65*k : 1), b.c, (b.al ?? 3)*k*f, ...d, b.cell ?? BAR); continue; }
      b.j -= dt; if (!b.q || b.j <= 0) { b.j = .045; const L = len(d), n = clamp(Math.round(L/.8), 5, 20), m = L*b.amp/Math.sqrt(Math.max(1, L/3)); b.q = [b.a]; let o = [0, 0, 0]; for (let i = 1; i < n; i++) { const t = i/n, e = Math.sin(t*3.14); o = o.map(v => v*.72+(R()-.5)*m*1.15); b.q.push(add(add(b.a, d, t), o, e)); } b.q.push(b.b); if (!b.sub && L > 2) b.fork = [1, 2].map(() => { const i = 1+(R()*(n-1)|0), s = b.q[i]; const e = add(add(s, norm(d), L*rr(.08, .2)), rv(L*.13)), mid = add(add(s, sub(e, s), .5), rv(L*.03)); return [s, mid, e]; }); }
      const seg = (Q, w, a) => { for (let i = 0; i < Q.length-1; i++) put(...Q[i], w, b.c, a, Q[i+1][0]-Q[i][0], Q[i+1][1]-Q[i][1], Q[i+1][2]-Q[i][2], BAR); }, fl = rr(.6, 1.2); seg(b.q, b.w*1.15, 3*fl*(.4+.6*k)); if (b.w > .05) seg(b.q, b.w*4, .32*fl*k); if (b.fork) for (const f of b.fork) seg(f, b.w*.6, 1.7*fl*k); }
    this.beams.length = bn;
    this.li = this.li.filter(l => (l.l -= dt) > 0); for (const l of this.li) G.lights.push({ p: l.p, c: l.c, r: l.r, i: l.i*l.l/l.m*this.lk }); this.shake = Math.max(0, this.shake-dt*2.2);
  }
  /* 單幀的光棒：持續照射與彈體尾焰用，不進壽命系統 */
  bar(a, b, c, w, al = 3, cell = BAR) { this.beams.push({ k: 'bar', a, b, c, w, l: 1e-6, m: 0, al, cell }); }
}

/* 每幀直接畫的飛行彈體。items 給了就連實體彈體一起推進場景 */
export function drawShots(B, G, fx, dt, items, body) {
  for (const s of B.shots) {
    const d = s.d, L = (d.id || s.w?.id) === 'kiku' && d.split === 0 ? BOMBLET : lookOf(d.id ? d : { ...d, id: s.w?.id }), n = norm(s.v), c = d.col || HOTC, p = s.p, ms = L.ms || .6; if (fx.far(p) > 260) { s.sm = 0; continue; } s.sm = (s.sm || 0)+len(s.v)*dt; if (SHOT[L.shot]) { SHOT[L.shot]({ s, d, L, n, c, p, ms, B, G, fx, dt, items, body }); continue; }
    if (L.shot === 'plasma') {
      G.lights.push({ p, c, r: 9+ms*8, i: 1.4+ms*1.2 }); const f = rr(.85, 1.1); G.p(...p, ms*2.1*f, ...c, .9); G.p(...p, ms*.95*f, ...c, 2.4, R()*6, 0, 0, ADD+pick(puffs)); G.p(...p, ms*.42, .85, .93, 1, 5); fx.bar(add(p, n, -ms*5), add(p, n, ms*.3), c, ms*.95, 1.6, JET+BEAM); if (R() < .35) fx.arcs(p, ms*.8, c, 1, .03);
      while (s.sm > .8) { s.sm -= .8; if (fx.n(1, p)) fx.add({ p: add(p, rv(ms*.4)), v: rv(1.6), l: rr(.2, .42), s: ms*rr(.25, .5), e: -ms*.2, c, a: 1.4, y: ADD+pick(puffs) }); }
    } else if (L.shot === 'acid') {
      G.lights.push({ p, c, r: 6+ms*7, i: .9+ms }); const g = [c[0]*.6, c[1]*.7, c[2]*.3]; G.p(...p, ms*1.9, ...c, .55); G.p(...p, ms*.95, ...g, 2.2, G_rot(s), 0, 0, ADD+(s.id % 3)); G.p(...p, ms*.72, .12, .17, .03, .6, -G_rot(s), 0, .05, LIT+((s.id+1) % 3)); fx.bar(add(p, n, -ms*3.4), p, c, ms*.5, .9, JET+BEAM);
      while (s.sm > 1.3) { s.sm -= 1.3; if (fx.n(1, p)) { if (R() < .6) fx.drop(add(p, rv(ms*.4)), add(s.v.map(v => v*.25), rv(1.5)), c, .03+ms*.04); else fx.vapour(p, 1, .22+ms*.35, c); } }
    } else if (L.shot === 'dart' || L.shot === 'harpoon') {
      const k = L.shot === 'harpoon' ? 1.5 : .8; body && items?.push({ mesh: body.spike, m: body.aim(p, n, k), team: c }); fx.bar(add(p, n, -k*3), p, c, .09*k, 2.6); const o = B.mount(s.m, s.w.slot, 2.2); if (len(sub(o, p)) < 70 && s.m.hp > 0) { const mid = add(add(o, sub(p, o), .5), [0, -Math.min(2, len(sub(o, p))*.03), 0]); fx.bar(o, mid, [.30, .42, .5], .028*k, 1.1); fx.bar(mid, p, [.30, .42, .5], .028*k, 1.1); } while (s.sm > 3) { s.sm -= 3; if (fx.n(.6, p)) fx.add({ p: [...p], l: .3, s: .12*k, c, a: 1.4 }); }
    } else if (L.shot) {
      const shell = L.shot === 'shell', tail = add(p, n, -ms*.62), f = rr(.8, 1.15), sz = L.tail; body && items?.push({ mesh: shell ? body.shell : body.missile, m: body.aim(p, n, ms), team: c });
      if (!shell || !s.g) { fx.bar(tail, add(tail, n, -sz*2.6*f), [1, .62, .25], sz*.42, 4, JET+SIDE); G.p(...tail, sz*.9*f, 1, .6, .25, 1.6); G.lights.push({ p: tail, c: [1, .6, .25], r: 6+sz*7, i: .8+sz }); } else G.p(...tail, sz*.5, 1, .45, .15, 1.2);
      const st = shell ? 1.7 : 1.05; let g = 0; while (s.sm > st && g++ < 6) { s.sm -= st; const q = add(tail, n, -s.sm); if (fx.n(1, q)) fx.puff(q, add(rv(.5), n, -2), sz*rr(.22, .34), sz*rr(.8, 1.3), shell ? [.26, .25, .24] : [.40, .38, .36], .42, rr(.7, 1.35)*(.7+sz*.5), { h: shell ? 0 : .8, hl: .10, d: .9 }); }
    } else { const [w0, l, col] = L.tr || [.17, 6, c], w = w0*(1+.18*((s.w?.mk || 1)-1)), a = add(p, n, -l); G.p(...a, w*2.2, ...col, 2.4, ...n.map(v => v*l), 3); G.p(...add(p, n, -l*.55), w*.8, 1, .92, .78, 5, ...n.map(v => v*l*.55), 3); }
  }
}
const G_rot = s => (s.age || 0)*7+s.id;

/* 第二批武器的彈體。每個函式自己畫彈體、尾焰、拖尾與光 */
const UPV = [0, 1, 0], mesh = (o, m, e) => o.items && m && o.items.push({ ...m, team: o.c, ...e }), trail = (o, st, f, max = 7) => { const { s } = o; let g = 0; while (s.sm > st && g++ < max) { s.sm -= st; f(add(o.p, o.n, -s.sm)); } if (s.sm > st) s.sm = 0; };
const SHOT = {
  /* 巡航彈：青白噴流、翼尖凝結尾、低飛時地面揚塵 */
  cruise(o) {
    const { n, p, ms, L, G, fx, dt, c, body, B } = o, z = L.tail, f = rr(.85, 1.15), t = add(p, n, -ms*1.02), u = norm(cross(n, UPV)); mesh(o, body && { mesh: body.cruise, m: body.aim(p, n, ms) });
    fx.bar(t, add(t, n, -z*4.2*f), c, z*.62, 3.2, JET+SIDE); fx.bar(t, add(t, n, -z*2.1*f), [.92, .97, 1], z*.30, 5, JET+SIDE); G.p(...t, z*1.25*f, ...c, 1.9); G.p(...t, z*.42, 1, 1, 1, 4); G.lights.push({ p: t, c, r: 9+z*8, i: 1.4+z*1.3 }); for (const q of [-1, 1]) { const w = add(p, u, q*ms*.72); fx.bar(add(w, n, -ms*2.6), w, [.6, .75, .85], .035*ms, .55); }
    trail(o, .95, q => { if (fx.n(1, q)) fx.puff(add(q, n, -ms), add(rv(.4), n, -2.5), z*rr(.22, .32), z*rr(.75, 1.25), [.50, .52, .54], .40, rr(.8, 1.5)*(.7+z*.45), { h: .5, hl: .06, d: .91 }); });
    const h = fx.H(p[0], p[2]), al = p[1]-h; if (dt && al < 5.5 && R() < dt*34*fx.q) { const q = [p[0]-n[0]*ms*2, h+.15, p[2]-n[2]*ms*2], k = R() < .5 ? -1 : 1; fx.puff(q, [u[0]*k*rr(2, 5)*z-n[0]*3, rr(.5, 1.6), u[2]*k*rr(2, 5)*z-n[2]*3], .3*z, rr(1, 1.8)*Math.sqrt(z), CONC, .34*(1-al/6), rr(.6, 1.3), { d: .92, wisp: R() < .4 }); }
  },
  /* 鋸片：高速自轉的實體片、燒紅的外緣、切線方向甩火星 */
  saw(o) {
    const { s, n, p, ms, G, fx, dt, body, c } = o, a = (s.age || 0)*46, u = norm(cross(n, UPV)), hot = [1, .56, .18]; mesh(o, body && { mesh: body.saw, m: mul(trs(p[0], p[1], p[2], yawOf(n[0], n[2]), 0, s.id % 2 ? .62 : -.62, ms), trs(0, 0, 0, a)) }, { heat: .06 }); G.p(...p, ms*2.2, ...c, .4); G.lights.push({ p, c: hot, r: 10, i: 1.8 });
    for (const q of [-1, 1]) { const w = add(p, u, q*ms*.9); fx.bar(add(w, n, -4.2), w, hot, .07, 1.5); } fx.bar(add(p, n, -3), p, [1, .8, .5], ms*.8, .22);
    trail(o, .55, q => { if (fx.n(1, q)) { const k = R() < .5 ? -1 : 1; fx.add({ p: add(q, u, k*ms*.9), v: add(add(n.map(v => -v*rr(3, 13)), u, k*rr(2, 8)), [0, rr(-1, 4), 0]), l: rr(.18, .5), s: rr(.022, .045), c: MOLT, a: 5, g: 18, d: .97, y: 3, fl: 1, sv: .03 }); } }); if (s.bn && dt && R() < dt*30) fx.sparks(p, 2, MOLT, 8, null);
  },
  /* 彈道飛彈：升空段粗尾焰與連續煙柱；落下段是一道從天頂拉下來的亮痕 */
  icbm(o) {
    const { s, p, ms, L, G, fx, body, c } = o, D = s.drop, up = !(D && !(s.rise > 0)), f = rr(.85, 1.15), z = L.tail, hot = [1, .62, .25]; if (!up && D.t > .92) { s.sm = 0; return; } const n = o.n = up ? norm(s.v) : [0, -1, 0], t = add(p, n, -ms*2.3); mesh(o, body && { mesh: body.icbm, m: body.aim(p, n, ms) });
    if (up) {
      fx.bar(t, add(t, n, -z*4.6*f), hot, z*.62, 4.2, JET+SIDE); fx.bar(t, add(t, n, -z*2.2*f), [1, .93, .78], z*.30, 6, JET+SIDE); G.p(...t, z*1.5*f, ...hot, 2.2); G.p(...t, z*.5, 1, .96, .86, 5); G.lights.push({ p: t, c: hot, r: 38, i: 7*f });
      trail(o, 1.25, q => { const g = add(q, n, -ms*2.6); if (fx.n(1.4, g)) { fx.puff(add(g, rv(.35)), add(rv(1), n, -rr(2, 6)), z*.34, z*rr(.9, 1.4), [.52, .50, .47], .56, rr(2, 3.6), { h: 1, hl: .10, d: .93, pri: 1 }); if (R() < .4) fx.sparks(g, 1, MOLT, 6, [0, -1, 0], { l: 1.6 }); } }, 9);
    } else {
      const top = add(p, UPV, 62); fx.bar(top, p, [1, .55, .2], 1.5, 1.7, JET+BEAM); fx.bar(add(p, UPV, 26), p, [1, .9, .72], .55, 5); G.p(...add(p, n, 1.5), 4.2*f, ...hot, 2.6); G.p(...add(p, n, 1.5), 1.4, 1, .97, .9, 6); G.lights.push({ p: add(p, UPV, -4), c: hot, r: 55, i: 9 });
      trail(o, 5, q => { if (fx.n(1, q)) { fx.puff(add(q, rv(.5)), rv(.8), .7, rr(1.8, 2.8), [.40, .38, .36], .5, rr(1.2, 2.2), { h: 1.1, hl: .22, pri: 1 }); if (R() < .3) fx.add({ p: [...q], y: GLO+RING, s: 1, e: 4.5, eo: 2, c: [1, .8, .6], a: .8, l: .35 }); } }, 9);
    }
  },
  /* 恆星：白熱核心、翻滾日冕、電弧打到兩側地面，經過的路留下焦痕 */
  star(o) {
    const { s, p, n, ms, G, fx, dt, c } = o, f = rr(.94, 1.06), T = s.age || 0, g = fx.H(p[0], p[2]), al = p[1]-g, deep = [.03, .10, .42]; G.lights.push({ p, c, r: 26, i: 2.6*f });
    for (let i = 0; i < 2; i++) G.p(...p, ms*1.5, ...deep, .85, T*(1.5-i*3), 0, 0, LIT+i); G.p(...p, ms*2.6*f, ...c, .30); for (let i = 0; i < 3; i++) G.p(...p, ms*(.95+i*.20)*f, ...c, .62-i*.14, T*(2.2-i*1.7)+i*2, 0, 0, ADD+i); G.p(...p, ms*.62*f, .8, .92, 1, 1.3); G.p(...p, ms*1.25, ...c, .55, T*.8, 0, 0, ADD+RING); G.p(...p, ms*2.1*f, ...c, .45, -T*1.3, 0, 0, ADD+STAR); fx.bar(add(p, n, -ms*4.5), p, c, ms*.8, .5, JET+BEAM);
    if (!dt) return; if (R() < dt*34) fx.arcs(p, ms*1.25, [.7, .86, 1], 2, .05); if (R() < dt*22) { const a = R()*TAU, k = rr(2.5, 7), q = [p[0]+Math.cos(a)*k, 0, p[2]+Math.sin(a)*k]; q[1] = Math.max(fx.H(q[0], q[2]), g-3)+.1; fx.bolt(p, q, c, rr(.04, .08), rr(.08, .16), { amp: .2 }); fx.sparks(q, 3, c, 6, UPV); }
    trail(o, .9, q => { if (fx.n(1, q)) { fx.puff(add(q, rv(ms*.4)), add(rv(1.4), n, -2), ms*.5, ms*rr(.5, .9), [.05, .12, .36], .42, rr(.4, .8), { d: .94, wisp: R() < .4 }); fx.add({ p: add(q, rv(ms*.5)), v: add(rv(2.4), n, -3), y: ADD+pick(puffs), s: ms*rr(.25, .5), e: -ms*.2, c, a: rr(.35, .6), l: rr(.3, .7), w: rr(-3, 3), d: .94 }); } if (al < 8 && R() < .22) fx.decal([q[0], fx.H(q[0], q[2]), q[2]], UPV, rr(1.6, 2.8), SCORCH, c, .8, rr(.7, 1.3), 1); });
  },
  /* 重力井彈頭：黑核、兩道對轉吸積環、螺旋拖尾 */
  well(o) {
    const { s, p, n, ms, G, fx, dt, c } = o, T = s.age || 0, u = norm(cross(n, UPV)), w = cross(u, n); G.lights.push({ p, c, r: 18, i: 3 }); G.p(...p, ms*3, ...c, .8); for (let i = 0; i < 2; i++) { const a = T*(i ? -7 : 9), v = norm(add(add(UPV, u, Math.cos(a)*.8), n, Math.sin(a)*.8)); G.p(...p, ms*(1.5-i*.35), ...(i ? [.95, .82, 1] : c), 2.2, a, v[0], v[2], GLO+RING); }
    G.p(...p, ms*.85, 0, 0, 0, 1, T*3, 0, 0, LIT); G.p(...p, ms*.85, 0, 0, 0, 1, -T*2, 0, 0, LIT+2); for (let i = 0; i < 3; i++) { let q0 = null; for (let j = 0; j < 9; j++) { const a = T*16+i*2.09-j*.55, k = ms*(1.25-j*.08), q = add(add(add(p, n, -j*.62), u, Math.cos(a)*k), w, Math.sin(a)*k); if (q0) fx.bar(q0, q, c, .07*(1-j/11), 2.2*(1-j/9)); q0 = q; } }
    if (dt && R() < dt*14) fx.arcs(p, ms*1.3, c, 1, .035); trail(o, 1.3, q => { if (fx.n(1, q)) fx.add({ p: add(q, rv(ms)), v: rv(.6), s: rr(.05, .12), c, a: 2.4, l: rr(.3, .7) }); });
  },
  mine(o) { const { s, p, ms, G, fx, body, c } = o, T = s.age || 0, on = (T*5) % 1 < .5; mesh(o, body && { mesh: body.mine, m: trs(p[0], p[1], p[2], T*6+s.id, T*8, 0, ms) }); G.p(...p, on ? .75 : .35, ...c, on ? 2.4 : .8); G.lights.push({ p, c, r: 7, i: on ? 1.6 : .4 }); trail(o, 1.5, q => { if (fx.n(.8, q)) fx.puff(q, rv(.4), .10, rr(.35, .55), [.30, .29, .28], .34, rr(.5, .9)); }); },
  mother(o) { const { s, p, n, ms, L, G, fx, body } = o, f = rr(.85, 1.15), g = [1, .66, .24]; mesh(o, body && { mesh: body.shell, m: body.aim(p, n, ms) }); G.p(...add(p, n, -ms*.5), 1.8*f, ...g, 1.7); G.p(...add(p, n, -ms*.5), .6, 1, .95, .8, 4); fx.bar(add(p, n, -9), p, g, .55, 1.8, JET+BEAM); G.lights.push({ p, c: g, r: 16, i: 2.4*f }); trail(o, 1.1, q => { if (fx.n(1.2, q)) { fx.puff(add(q, n, -ms*.5), add(rv(.5), n, -1), .3*L.tail, rr(1.1, 1.8), [.46, .43, .40], .5, rr(1.4, 2.6), { h: .7, hl: .08 }); if (R() < .6) fx.add({ p: add(q, rv(.2)), v: rv(1.2), s: rr(.04, .08), c: g, a: 4.5, l: rr(.5, 1.2), g: 5, d: .96 }); } }); },
  bomblet(o) { const { p, n, ms, G, fx, body } = o, f = rr(.8, 1.2), g = [1, .70, .26]; mesh(o, body && { mesh: body.shell, m: body.aim(p, n, ms) }); G.p(...p, 1.15*f, ...g, 1.9); G.p(...p, .4, 1, .95, .8, 4); G.lights.push({ p, c: g, r: 11, i: 1.8*f }); fx.bar(add(p, n, -4.5), p, g, .26, 2.2); trail(o, .6, q => { if (fx.n(1, q)) fx.add({ p: add(q, rv(.12)), v: add(rv(.9), n, 2), s: rr(.03, .06), c: g, a: 4.5, l: rr(.35, .95), g: 6, d: .96 }); if (R() < .22) fx.puff(q, rv(.4), .16, rr(.6, .9), SMOKE, .34, rr(.7, 1.2), { h: .6, hl: .1 }); }); },
};
