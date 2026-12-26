/* 戰鬥介面：血條、鎖定、小地圖、武器鍵、飄字。只讀 sim 狀態，不改數值。
   結構建一次就不再重排：每幀只改 transform、opacity 與快取過的文字。 */
import { WEAPONS, ABILITIES, WINGS } from './data.js';
import { RULES, DROP, CRATES } from './battle.js';
import { perilAt } from './maps.js';
const hold = c => c.own >= 0 ? c.own : c.claim, prg = c => c.claim >= 0 && Math.abs(c.prog) < .01 ? [1-c.cd/RULES.hold, c.claim] : [Math.abs(c.prog), c.prog < 0 ? 1 : 0];
import { line } from './ai.js';
import { hyp, clamp, damp, wrap, yawOf } from './math.js';

export const thumbMech = id => `assets/thumb/${id}.webp`, thumbGun = id => `assets/thumb/gun_${id}.webp`;
export const LET = 'ABCDE';
const COL = { a: '#5aa9ff', f: '#ff4a36', n: '#b9b4a8', o: '#ff9a3c' }, side = t => t < 0 ? COL.n : t ? COL.f : COL.a;
const segOf = max => max > 1.2e5 ? 20000 : SEG, SEG = 5000, fmt = n => Math.round(n).toLocaleString('en-US'), TINT = { kin: '#ffe6c4', eng: '#8fdcff', exp: '#ffb066', burn: '#ff7a33', acid: '#b8ee4a' };
const svg = (d, x = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" ${x}>${d}</svg>`, P = (...a) => a.map(d => `<path d="${d}"/>`).join(''), F = d => `<path d="${d}" fill="currentColor" stroke="none"/>`;
/* 二十個技能圖示：24 格線稿，實心部分只留給重點 */
export const ABI_ICON = {
  quake: P('M3 20l4-5 3 3 3-6 3 5 5-4', 'M12 2v6', 'M8 5l4 4 4-4')+F('M2 21h20v1.5H2z'), breath: P('M3 8l6 1 3 3-3 3-6 1')+F('M13 12c2-5 5-6 9-7-2 2-2 4-1 5-2 0-3 1-3 2s1 2 3 2c-1 1-1 3 1 5-4-1-7-2-9-7z'), sunfall: P('M12 13v8M7 14l-2 6M17 14l2 6', 'M4 7H2M22 7h-2M6 2l1.5 1.5M18 2l-1.5 1.5')+F('M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z'),
  blink: P('M4 12h6', 'M14 12h6', 'M8 8l4 4-4 4')+F('M16 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1z'), mark: P('M12 3v4M12 17v4M3 12h4M17 12h4', 'M12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12z')+F('M12 10l2 2-2 2-2-2z'), rewind: P('M5 5v5h5', 'M5.500 10a7.500 7.500 0 1 1-1 5', 'M12 8v4l3 2'), drone: P('M9 10h6v4H9z', 'M9 10L5 7M15 10l4-3M9 14l-4 3M15 14l4 3')+F('M3 5h4v2H3zM17 5h4v2h-4zM3 17h4v2H3zM17 17h4v2h-4z'),
  wall: P('M3 4h18v16H3z', 'M3 12h18', 'M9 4v8', 'M15 12v8'), grapple: P('M12 2v9', 'M12 11c-6 0-7 5-5 9', 'M12 11c6 0 7 5 5 9')+F('M10 3h4v3h-4z'), mirror: P('M12 3l7 9-7 9-7-9z', 'M12 3v18')+F('M1 11h3v2H1zM20 11h3v2h-3z'), orbital: P('M12 2v12', 'M8 10l4 4 4-4', 'M4 19c3-3 13-3 16 0')+F('M9 17h6v3H9z'),
  dash: P('M4 5l6 7-6 7', 'M11 5l6 7-6 7')+F('M19 10h2v4h-2z'), leap: P('M3 19c2-10 13-13 15-3', 'M21 12l-3 5-5-3')+F('M2 20h6v2H2z'), snare: P('M12 3l9 9-9 9-9-9z', 'M7.5 7.5l9 9', 'M16.5 7.5l-9 9'), phase: P('M9 4l6 8-6 8-6-8z')+`<path d="M15 4l6 8-6 8" stroke-dasharray="2.4 2.4"/>`,
  hover: P('M12 12V3', 'M8 7l4-4 4 4', 'M5 14h14')+F('M6 16h3l-1.5 6zM15 16h3l-1.5 6z'), shield: P('M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', 'M12 7v10'), shock: P('M12 2v8', 'M9 7l3 3 3-3', 'M7 15c2-2 8-2 10 0', 'M3 20c4-5 14-5 18 0'), cloak: P('M2 12c5-7 15-7 20 0-5 7-15 7-20 0z', 'M4 20L20 4'),
  salvo: P('M6 21v-9', 'M12 18V6', 'M18 21v-9')+F('M4 12l2-5 2 5zM10 7l2-5 2 5zM16 12l2-5 2 5z'), burn: P('M12 2c1 5 6 7 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 4 4 1-3 0-6 0-9z'), emp: F('M13 2L6 13h5l-1 9 8-12h-5z')+P('M3 6v12', 'M21 6v12'), dome: P('M2 18a10 10 0 0 1 20 0z', 'M12 8v10', 'M7 10.5c-1.5 2-2 5-2 7.5', 'M17 10.5c1.5 2 2 5 2 7.5'),
  drain: P('M3 4l6 6', 'M9 5v5H4', 'M21 4l-6 6', 'M15 5v5h5')+F('M12 12c3 4 4 5 4 7a4 4 0 0 1-8 0c0-2 1-3 4-7z'), drive: P('M4 18a9 9 0 1 1 16 0', 'M12 14l5-6')+F('M10.5 12.5h3v3h-3z'), siege: P('M4 21V9h3v3h3V9h4v3h3V9h3v12z', 'M12 2v5')+F('M10 16h4v5h-4z'), blitz: P('M2 8h8', 'M2 12h6', 'M2 16h8', 'M20 4v16')+F('M10 5l8 7-8 7z'),
  overwatch: P('M12 2v5', 'M12 13v4', 'M4 10h5', 'M15 10h5', 'M6 22l6-5 6 5')+F('M11 9h2v2h-2z'), ward: P('M12 2l9 5v10l-9 5-9-5V7z')+F('M10.5 7h3v3.5H17v3h-3.5V17h-3v-3.5H7v-3h3.5z'), overload: P('M12 7l4.5 2.5v5L12 17l-4.5-2.5v-5z', 'M12 1v3', 'M12 20v3', 'M3 6l2.5 1.5', 'M18.5 16.5L21 18', 'M21 6l-2.5 1.5', 'M5.5 16.5L3 18'), rally: P('M5 22V3')+F('M7 3h13l-4 4.5 4 4.5H7z'),
};
const STAT = { burn: ['燃燒', ABI_ICON.burn], acid: ['腐蝕', P('M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', 'M9 14a3 3 0 0 0 3 3')], emp: ['壓制', F('M13 2L6 13h5l-1 9 8-12h-5z')], root: ['鎖足', P('M12 3v18', 'M5 13c0 5 4 8 7 8s7-3 7-8', 'M8 7h8')], slow: ['緩速', P('M5 5l7 6 7-6', 'M5 13l7 6 7-6')] }, SK = Object.keys(STAT);
const left = (m, k) => k === 'emp' ? m.empT || 0 : k === 'root' ? m.rootT || 0 : k === 'slow' ? m.slow || 0 : m.fx?.[k] || 0;
const el = (c, h = '', t = 'div') => { const e = document.createElement(t); e.className = c; e.innerHTML = h; return e; };
/* 值沒變就不碰 DOM */
const st = (e, k, v) => { const q = e._ ||= {}; if (q[k] === v) return; q[k] = v; if (k === 't') e.textContent = v; else e.style.setProperty(k, v); };
const cl = (e, k, v) => { const q = e._ ||= {}; v = !!v; if (q['.'+k] === v) return; q['.'+k] = v; e.classList.toggle(k, v); };
const cut = (w, h, c, i = 1.5) => `M${i} ${i}H${w-c}L${w-i} ${c}V${h-i}H${c}L${i} ${h-c}Z`, stats = () => `<div class="h-sx">${SK.map(k => `<i class="${k}" title="${STAT[k][0]}">${svg(STAT[k][1])}</i>`).join('')}</div>`;

/* 空投三種的顏色與圖示：維修、核心、超載 */
const KIT = ['#5df08a', '#6db4ff', '#ff9a3c'], GLYPH = ['M17 12h6v5h5v6h-5v5h-6v-5h-5v-6h5z', 'M22 10l-9 12h6l-2 8 10-12h-6z', 'M20 10l8 9h-5v4h-6v-4h-5zM14 25h12v4H14z'];
export class Hud {
  constructor(app) {
    this.a = app; this.root = document.querySelector('#hud'); this.on = false; this.open = false; this.nums = []; this.low = 0; this.reset0();
    this.key = e => { if (e.code === 'KeyM' && !e.repeat && document.body.dataset.s === 'war' && !/INPUT|TEXTAREA/.test(e.target?.tagName || '')) this.tactical(); }; this.rs = () => { this.dirty = true; };
    addEventListener('keydown', this.key); addEventListener('resize', this.rs); this.build();
  }
  reset0() { this.pl = new Map(); this.spot = new Map(); this.dn = new Map(); this.dirs = []; this.hit = 0; this.kt = []; this.mk = null; this.lockT = 0; this.tg = null; this.warned = false; this.hp = null; this.mt = 0; this.tt = 0; this.gone = {}; }

  build() {
    this.root.innerHTML = ''; const r = this.h = el('hud', `
      <div class="h-low"></div>
      <div class="h-dirs">${'<svg viewBox="-160 -160 320 320"><path d="M-52-134A144 144 0 0 1 52-134" fill="none" stroke="currentColor" stroke-width="7"/><path d="M-9-150L0-159 9-150" fill="currentColor"/></svg>'.repeat(6)}</div>
      <div class="h-wps"></div><div class="h-bars"></div>
      <div class="h-lock"><i></i><i></i><i></i><i></i></div>
      <div class="h-arc"><svg viewBox="-50 -50 100 100" fill="none" stroke="currentColor"><circle r="46" stroke-width="2" stroke-dasharray="12 6"/><path d="M0-12L12 0 0 12-12 0Z" stroke-width="2.5"/></svg><b></b></div>
      <div class="h-x"><i class="u"></i><i class="d"></i><i class="l"></i><i class="r"></i><u></u><svg class="hm" viewBox="-20 -20 40 40" stroke="currentColor" stroke-width="2.6" fill="none"><path d="M-14-14L-6-6M14-14L6-6M-14 14L-6 6M14 14L6 6"/></svg></div>
      <div class="h-nums"></div>
      <div class="h-top"><div class="h-side a"><div class="h-chips"></div><b class="h-tk"></b><div class="h-tb"><i></i></div></div><div class="h-mid"><div class="h-pts"></div><time></time><div class="h-pl"><span></span><b></b></div></div><div class="h-side f"><b class="h-tk"></b><div class="h-chips"></div><div class="h-tb"><i></i></div></div></div>
      <div class="h-cap"><span></span><div><i></i></div></div>
      <button class="h-map cut" aria-label="展開戰術地圖"><canvas></canvas></button><button class="h-pause cut" data-a="pause" aria-label="暫停"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
      <div class="h-feed"></div><div class="h-chat"></div><div class="h-big"><b></b><span></span></div><div class="h-hint cut" hidden></div>
      <div class="h-me cut"><div class="h-id"><b></b><span></span>${stats()}<small></small></div><div class="h-hp"><div class="bar"><u></u><i></i><em></em><s></s></div><strong></strong></div><div class="h-dome"><i></i></div><div class="h-gs"><div class="emp"><span>壓制</span><u><i></i></u></div><div class="root"><span>鎖足</span><u><i></i></u></div><div class="wing"><s></s><u><i></i></u></div></div><div class="h-parts"></div></div>
      <div class="h-guns"></div><button class="h-sw cut" aria-label="換肩">${svg('<path d="M8 7L3 12l5 5M16 7l5 5-5 5M3 12h18"/>')}</button><div class="h-joy"><i></i></div>
      <div class="h-tac" hidden><div class="cut"><header><b></b><span></span><button class="cut" aria-label="關閉地圖">${svg('<path d="M5 5l14 14M19 5L5 19"/>')}</button></header><canvas></canvas><footer><span class="a">友軍</span><span class="f">敵軍</span><span class="g">最後目擊</span><span class="n">信標</span><span class="s">空投</span></footer></div></div>`);
    this.root.append(r); const q = s => r.querySelector(s); this.$ = { low: q('.h-low'), dirs: [...r.querySelectorAll('.h-dirs svg')], wps: q('.h-wps'), bars: q('.h-bars'), lock: q('.h-lock'), arc: q('.h-arc'), x: q('.h-x'), hm: q('.hm'), nums: q('.h-nums'), top: q('.h-top'), sides: [...r.querySelectorAll('.h-side')], pts: q('.h-pts'), time: q('time'), pl: q('.h-pl'), cap: q('.h-cap'), map: q('.h-map'), feed: q('.h-feed'), chat: q('.h-chat'), big: q('.h-big'), hint: q('.h-hint'), me: q('.h-me'), guns: q('.h-guns'), sw: q('.h-sw'), joy: q('.h-joy'), tac: q('.h-tac') };
    this.nums = Array.from({ length: 22 }, () => { const e = el('h-n', '<b></b><small></small>'); this.$.nums.append(e); return e; }); this.ni = 0;
    this.$.sw.onclick = () => { this.a.inp.side *= -1; }; this.$.map.onclick = () => this.tactical(true); this.$.tac.onclick = e => { if (e.target === this.$.tac || e.target.closest('button') || e.target.tagName === 'CANVAS') this.tactical(false); };
    this.a.inp.ontouch = () => { if (document.body.classList.contains('touch')) return; document.body.classList.add('touch'); this.dirty = true; if (this.a.me?.mech) this.setGuns(); };
  }
  destroy() { removeEventListener('keydown', this.key); removeEventListener('resize', this.rs); clearTimeout(this.bt); clearTimeout(this.ht); this.root.innerHTML = ''; }

  /* 每場開打前叫一次：清掉上一場，重畫地圖底圖 */
  reset() {
    this.reset0(); this.gm = null; const { feed, chat, wps, bars, guns, tac } = this.$, B = this.a.B; for (const e of [feed, chat, wps, bars, guns]) e.innerHTML = ''; tac.hidden = true; this.open = false; this.low = 0; this.$.big.classList.remove('on'); this.$.hint.hidden = true;
    for (const t of [0, 1]) { const c = this.$.sides[t].querySelector('.h-chips'); c.innerHTML = ''; for (const p of B.pilots.filter(p => p.team === t)) { const e = el('h-chip'+(p.human ? ' me' : ''), '<span></span><u><i></i></u><s></s>'); e.title = p.name; e.p = p; c.append(e); } }
    this.chips = [...this.$.top.querySelectorAll('.h-chip')]; this.tkE = [...this.$.top.querySelectorAll('.h-tk')]; this.tbE = [...this.$.top.querySelectorAll('.h-tb i')];
    this.$.pts.innerHTML = B.points.map((_, i) => `<div class="h-pt"><svg viewBox="0 0 40 40" fill="none" stroke-width="4"><path d="M20 4L36 20 20 36 4 20Z" stroke="#ffffff2e"/><path class="p" d="M20 4L36 20 20 36 4 20Z" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg><b>${LET[i]}</b><s></s></div>`).join(''); this.ptE = [...this.$.pts.children];
    this.wpE = B.points.map((_, i) => { const e = el('h-wp', `<svg viewBox="0 0 40 40"><path d="M20 3L37 20 20 37 3 20Z"/></svg><b>${LET[i]}</b><small></small><i></i>`); wps.append(e); return e; }); this.te = el('h-te', '<i></i><small></small>'); wps.append(this.te); this.spE = [0, 1].map(() => { const e = el('h-wp h-sp', '<svg viewBox="0 0 40 40"><path d="M20 4L34 12V28L20 36 6 28V12Z"/><path class="g"/></svg><small></small><i></i>'); e.hidden = true; wps.append(e); return e; }); this.pz = -1;
    this.terrain(); this.dirty = true;
  }

  /* ---------- 武器鍵 ---------- */
  setGuns() {
    const m = this.a.me?.mech, g = this.$.guns, I = this.a.inp; if (!m) return; this.gm = m; I.pad = g; const A = ABILITIES[m.ab.id];
    g.innerHTML = `<div class="h-gr">${m.w.map((w, i) => w ? `<button class="h-g cut" data-i="${i}" aria-label="${w.d.name}"><span class="im" style="background-image:url(${thumbGun(w.id)})"></span><i class="ch"></i><i class="sw"></i><svg class="ol" fill="none"><path class="b"/><path class="p" pathLength="100" stroke-dasharray="100"/></svg><s>${i+1}</s><em>${w.d.name}</em><b></b><u></u></button>` : '').join('')}</div><div class="h-sk">${this.a.me.col && !this.a.me.colUsed ? `<button class="h-col cut" aria-label="呼叫巨像"><span class="im" style="background-image:url(${thumbMech(this.a.me.col.id)})"></span><svg class="ol" fill="none"><path class="b"/><path class="p" pathLength="100" stroke-dasharray="100"/></svg><em>巨像</em><b></b></button>` : ''}<button class="h-abi cut" aria-label="${A.name}"><i class="sw"></i><svg class="ol" fill="none"><path class="b"/><path class="p" pathLength="100" stroke-dasharray="100"/></svg>${svg(ABI_ICON[m.ab.id] || ABI_ICON.drive, 'class="ic"')}<em>${A.name}</em><b></b></button></div><button class="h-all cut">${svg(P('M12 2v5', 'M12 17v5', 'M2 12h5', 'M17 12h5')+F('M10 10h4v4h-4z'))}<em>全射</em></button>`;
    this.gE = [...g.querySelectorAll('.h-g')].map(e => ({ e, i: +e.dataset.i, w: m.w[+e.dataset.i], b: e.querySelector('b'), u: e.querySelector('u'), sw: e.querySelector('.sw'), ch: e.querySelector('.ch'), p: e.querySelector('.p') })); this.aE = { e: g.querySelector('.h-abi') }; for (const [k, s] of [['b', 'b'], ['sw', '.sw'], ['p', '.p']]) this.aE[k] = this.aE.e.querySelector(s);
    for (const { e, i } of this.gE) I.button(e, () => I.fire.add(i), () => I.fire.delete(i), true); I.button(g.querySelector('.h-all'), () => I.all = true, () => I.all = false, true); I.button(this.aE.e, () => I.abi = true); const ce = g.querySelector('.h-col'); this.cE = ce && { e: ce, p: ce.querySelector('.p'), b: ce.querySelector('b') }; if (ce) I.button(ce, () => I.col = true);
    const me = this.$.me; me.querySelector('.h-parts').innerHTML = m.w.map((w, i) => w ? `<div><s>${i+1}</s><u><i></i></u><b></b></div>` : '').join(''); this.pE = [...me.querySelectorAll('.h-parts>div')].map((e, k) => ({ e, w: m.w.filter(Boolean)[k], i: e.querySelector('i'), b: e.querySelector('b') }));
    me.querySelector('.h-id b').textContent = m.def.name; me.querySelector('.h-id span').textContent = `${m.def.code || ''} · ${m.lv} 級`; me.querySelector('.h-hp .bar').style.setProperty('--sg', (segOf(m.max)/m.max*100).toFixed(3)+'%'); this.dirty = true;
    this.mE = { bar: me.querySelector('.bar'), i: me.querySelector('.bar i'), u: me.querySelector('.bar u'), em: me.querySelector('.bar em'), s: me.querySelector('.bar s'), n: me.querySelector('strong'), d: me.querySelector('.h-id small'), sx: [...me.querySelectorAll('.h-sx i')], dome: me.querySelector('.h-dome'), di: me.querySelector('.h-dome i'), ge: me.querySelector('.h-gs .emp'), gr: me.querySelector('.h-gs .root'), gw: me.querySelector('.h-gs .wing') }; { const W = m.wing, e = this.mE.gw; cl(e, 'on', W); if (W) { e.firstChild.style.backgroundImage = `url(${thumbGun('w_'+W.id)})`; e.style.color = `rgb(${W.d.col.map(v => Math.round(120+135*v)).join()})`; } } this.hp = { v: m.hp, tr: m.hp, w: 0, up: 0, upT: 0, mx: {} };
  }
  /* 只在尺寸變動時量一次，外框路徑用實際像素畫，切角才不會被拉歪 */
  layout() {
    this.dirty = false; this.W = innerWidth; this.H = innerHeight; const M = this.a.map; if (!M) return; const { map } = this.$, dpr = Math.min(2, devicePixelRatio || 1)*(this.W >= 1600 ? 1.24 : 1), k = M.D/M.W, wd = parseFloat(getComputedStyle(map).getPropertyValue('--mw')) || 200; map.style.height = Math.round(wd*k)+'px'; this.mh = Math.round(wd*k); this.h.style.setProperty('--mh', Math.round(wd*k)+'px'); const c = map.firstElementChild; c.width = wd*dpr; c.height = Math.round(wd*k)*dpr;
    for (const s of this.$.guns.querySelectorAll('.ol')) { const w = s.parentNode.offsetWidth, h = s.parentNode.offsetHeight; if (!w) continue; s.setAttribute('viewBox', `0 0 ${w} ${h}`); for (const p of s.children) p.setAttribute('d', cut(w, h, 9)); }
    this.top = this.$.top.getBoundingClientRect().bottom+6; if (this.open) this.fitTac();
  }

  /* ---------- 訊息 ---------- */
  push(q, h, max, ms, fill) { const b = /feed/.test(q) ? this.$.feed : this.$.chat, d = el('', h); fill?.(d); b.append(d); while (b.children.length > max) b.firstChild.remove(); setTimeout(() => d.remove(), ms); return d; }
  big(t, c = '', sub = '') { const e = this.$.big; e.children[0].textContent = t; e.children[1].textContent = sub; e.style.setProperty('--c', c || '#f4efe4'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(this.bt); this.bt = setTimeout(() => e.classList.remove('on'), 2100); }
  coach(i, n, t) { const e = this.$.hint; clearTimeout(this.ht); e.hidden = i === null; e.classList.toggle('co', i !== null); if (i === null) return; e.innerHTML = `<i>${Array.from({ length: n }, (_, k) => `<u class="${k < i ? 'ok' : k === i ? 'on' : ''}"></u>`).join('')}</i><span>${t}</span>`; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; }
  hint(t) { const e = this.$.hint; e.classList.remove('co'); e.textContent = t; e.hidden = false; clearTimeout(this.ht); this.ht = setTimeout(() => e.hidden = true, 9000); }
  say(p, k) { if (!this.a.B || !p?.brain || p.human) return; this.push('#chat', `<b class="${p.team ? 'f' : 'a'}"></b><span></span>`, this.h.clientWidth < 900 ? 2 : 4, 6000, d => { d.children[0].textContent = p.name; d.children[1].textContent = line(Math.random, p, k); }); }

  /* 事件裡屬於介面的部分；鏡頭、粒子、聲音、出戰選單仍由 main 處理 */
  event(e) {
    const a = this.a, B = a.B, me = a.me, mine = me?.mech; if (!B) return;
    switch (e.k) {
      case 'hurt': {
        if (e.by?.p === me && e.m.p !== me) {
          const q = this.dn.get(e.m.uid) || { v: 0, t: 0 }; q.v += e.v; q.p = e.at; q.bl = e.bl || e.dome; q.back ||= e.back; q.kind = e.dot ? e.fx : e.kind; q.dot = e.dot; q.part ||= e.part != null && WEAPONS[e.id]?.part > 1; this.dn.set(e.m.uid, q);
          if (!e.dot) this.mark(e.bl ? 'bl' : e.back ? 'bk' : 'n');
        }
        if (e.m === mine && mine && e.by && !e.dot) { const s = e.src || [e.by.x, 0, e.by.z], o = this.dirs.find(d => hyp(d.x-s[0], d.z-s[2]) < 9); if (o) { o.t = 1; o.x = s[0]; o.z = s[2]; } else { this.dirs.push({ x: s[0], z: s[2], t: 1 }); if (this.dirs.length > 6) this.dirs.shift(); } }
        break;
      }
      case 'part': if (e.by?.p === me) { this.mark('pt'); this.num(e.p, WEAPONS[e.w.id]?.name || '', '武器癱瘓', COL.o); } if (e.m === mine) this.big(`${e.w.d.name} 損壞`, COL.o, '搶修中'); break;
      case 'kill': {
        const g = WEAPONS[e.id] ? thumbGun(e.id) : WINGS[e.id] ? thumbGun('w_'+e.id) : '', A = ABILITIES[e.id]; this.push('#feed', `<b class="${e.by.team ? 'f' : 'a'}"></b><i ${g ? `style="background-image:url(${g})"` : 'class="t"'}>${g ? '' : A ? svg(ABI_ICON[e.id]) : ''}</i><b class="${e.m.team ? 'f' : 'a'}"></b><span></span>`, this.h.clientWidth < 900 ? 3 : 5, 7000, d => { d.children[0].textContent = e.by.p.name; d.children[2].textContent = e.m.p.name; d.children[3].textContent = e.m.def.name; if (e.by.p === me || e.m.p === me) d.classList.add('me'); });
        if (Math.random() < .3) this.say(e.by.p, 'kill'); else if (Math.random() < .3) this.say(e.m.p, 'die');
        if (e.by.p === me && e.m.p !== me) { this.mark('kl'); this.kt = [...this.kt.filter(t => B.t-t < 12), B.t]; const n = this.kt.length; this.big(n > 1 ? ['', '', '雙殺', '三連殺', '四連殺', '五連殺'][Math.min(n, 5)] : `擊毀 ${e.m.def.name}`, COL.o, n > 1 ? `擊毀 ${e.m.def.name}` : e.m.p.name); }
        if (e.m.p === me) this.big('機體全毀', COL.f, `被 ${e.by.p.name} 的 ${e.by.def.name} 擊毀`); break;
      }
      case 'cap': { const i = B.points.indexOf(e.c), ok = e.t === me.team; this.big(`信標 ${LET[i]} ${e.back ? ok ? '收復' : '被奪回' : ok ? '佔領完成' : '失守'}`, side(e.t)); if (Math.random() < .5) this.say(B.pilots.find(p => p.ai && p.mech && p.team === e.t), 'cap'); break; }
      case 'claim': { const i = B.points.indexOf(e.c), ok = e.t === me.team; this.big(`${ok ? '搶下' : '敵方搶下'}信標 ${LET[i]}`, side(e.t), ok ? '守住 30 秒完成佔領' : '30 秒內搶回來'); break; }
      case 'ready': if (e.p === me) this.big('巨像就緒', '#ffcf5c', !mine ? '出擊選單可以直接呼叫' : a.inp.touch ? '按巨像鍵呼叫' : '按 F 呼叫'); break;
      case 'deploy': if (e.m.big) { const own = e.m.p === me; this.big(own ? e.m.def.name : e.m.team ? '敵方巨像降臨' : '我方巨像降臨', own ? '#ffcf5c' : side(e.m.team), own ? '巨像降臨' : `${e.m.def.name}　${e.m.p.name}`); } break;
      case 'mark': if (e.m === mine) this.big('已被標記', COL.f, '受到的傷害 +30%，敵人隔牆看得到你'); break;
      case 'warn': if (mine && e.team !== me.team && hyp(mine.x-e.p[0], mine.z-e.p[2]) < e.r+3) this.big('正上方來襲', COL.f, '離開紅圈'); break;
      case 'drop': this.big('空投補給', KIT[e.c], CRATES[e.c].name); break;
      case 'pick': if (e.m === mine) this.big(CRATES[e.c].name, KIT[e.c], CRATES[e.c].desc); break;
      case 'status': if (e.on && e.m === mine && (e.s === 'emp' || e.s === 'root')) this.big(e.s === 'emp' ? '系統壓制' : '行走機構鎖死', e.s === 'emp' ? '#9fb0ff' : '#8fdcff', e.s === 'emp' ? '火力下降，技能無法使用' : '無法移動'); break;
      case 'reloaded': if (e.m === mine) { const g = this.gE?.find(g => g.w === e.w); if (g) { g.e.classList.remove('rd'); void g.e.offsetWidth; g.e.classList.add('rd'); } } break;
    }
  }
  mark(k) { const p = { bl: 0, n: 1, bk: 2, pt: 3, kl: 4 }; if (this.hit > .08 && p[k] < p[this.hk]) return; this.hk = k; this.hit = k === 'kl' ? .5 : k === 'pt' ? .35 : .16; }
  num(p, t, tag, c) { const q = p && this.a.R.project(p); if (!q) return; const e = this.nums[this.ni++ % this.nums.length]; e.children[0].textContent = t; e.children[1].textContent = tag || ''; e.style.color = c; const x = clamp(q[0]+18+Math.random()*10, 8, innerWidth-90), y = clamp(q[1]-10-this.ni%4*24, 90, innerHeight-60); e.getAnimations().forEach(a => a.cancel()); e.animate([{ transform: `translate(${x}px,${y}px) scale(1.35)`, opacity: 1 }, { transform: `translate(${x}px,${y-8}px) scale(1)`, opacity: 1, offset: .15 }, { transform: `translate(${x+6}px,${y-42}px) scale(1)`, opacity: 0 }], { duration: tag ? 1050 : 800, easing: 'ease-out' }); }

  /* ---------- 每幀 ---------- */
  frame(dt, m) {
    const a = this.a, B = a.B; if (!B) return; if (m && this.gm !== m) this.setGuns(); if (!m) this.gm = null; if (this.dirty) this.layout(); cl(this.h, 'off', !m);
    this.score(B); this.look(B, m, dt); this.beacons(B, m); this.bars(B, m, dt); this.reticle(B, m, dt); if (m) { this.mine(B, m, dt); this.guns(B, m); this.capture(B, m); } else { cl(this.$.cap, 'on', false); this.low = 0; } st(this.$.low, 'opacity', this.low.toFixed(2));
    for (const [u, q] of this.dn) if ((q.t += dt) > .2) { if (q.v >= 1) this.num(q.p, fmt(q.v), q.bl ? '格擋' : q.back ? '背擊' : q.part ? '部位' : '', q.bl ? '#b9b4a8' : TINT[q.kind] || TINT.kin); this.dn.delete(u); }
    this.dirs = this.dirs.filter(d => (d.t -= dt*1.1) > 0); this.$.dirs.forEach((e, i) => { const d = m && this.dirs[i]; st(e, 'opacity', d ? Math.min(1, d.t*1.5).toFixed(2) : '0'); if (d) st(e, 'transform', `rotate(${(-wrap(yawOf(d.x-m.x, d.z-m.z)-a.inp.yaw)).toFixed(2)}rad)`); });
    const j = a.inp.joy, J = this.$.joy; st(J, 'transform', j ? `translate(${j.x}px,${j.y}px)` : ''); cl(J, 'on', j); st(J.firstChild, 'transform', j ? `translate(${(j.dx*40).toFixed(1)}px,${(j.dy*40).toFixed(1)}px)` : '');
    this.mt -= dt; if (this.mt <= 0) { this.mt = .05; if (this.open) this.chart(this.$.tac.querySelector('canvas'), B, m, 1); else this.chart(this.$.map.firstElementChild, B, m, 0); }
    const sc = a.inp.score && m; if (sc && !this.sb) { this.sb = 1; a.ui.modal(`<div class="dlg">${a.ui.table(B)}</div>`); } else if (!sc && this.sb) { this.sb = 0; if (!a.paused) a.ui.modal(''); }
    if (a.ask && !m && B.alive(a.me)) { const h = document.querySelector('#dh'); if (h) st(h, 't', a.me.wait > 0 ? `${Math.ceil(a.me.wait)} 秒後可再出戰` : '選擇出戰機甲'); }
  }
  score(B) {
    const T = Math.max(0, Math.ceil(B.left)); st(this.$.time, 't', `${T/60|0}:${String(T % 60).padStart(2, '0')}`); cl(this.$.time, 'w', T <= 60); if (T <= 60 && !this.warned && B.t > 5) { this.warned = true; if (!B.over) this.big('剩餘一分鐘', COL.o, B.mode === 'kill' ? '擊毀算兩分' : ''); }
    { const P = B.map.peril, h = P ? perilAt(P, B.t) : null, E = this.$.pl; cl(E, 'on', h); cl(this.h, 'pl', h); if (h) { const burn = P.id === 'burn', m = this.a.me?.mech, inn = !!m && P.at(m.x, m.z) > 0; cl(E, 'go', h.s); cl(E, 'in', inn); st(E.firstChild, 't', inn ? burn ? '離開溝底' : '離開河道' : burn ? h.s ? '導焰溝噴火' : '引擎試車' : h.s ? '河道洩洪' : '水閘開啟'); st(E.lastChild, 't', String(Math.ceil(h.left))); const id = h.n*2+h.s; if (!h.s && this.pz !== id) this.big(burn ? '引擎試車' : '水閘開啟', COL.o, burn ? '離開導焰溝' : '離開河道'); this.pz = id; } }
    for (const i of [0, 1]) { st(this.tkE[i], 't', String(Math.ceil(B.tk[i]))); st(this.tbE[i], 'transform', `scaleX(${(B.tk[i]/(B.mode === 'kill' ? Math.max(10, ...B.tk) : RULES.tickets)).toFixed(3)})`); }
    B.points.forEach((c, i) => { const e = this.ptE[i]; const [v, w] = prg(c); st(e, 'color', side(hold(c))); cl(e, 'o', c.own >= 0); const p = e.querySelector('.p'); st(p, 'stroke', w ? COL.f : COL.a); st(p, 'stroke-dashoffset', (100-v*100).toFixed(0)); st(e.lastElementChild, 't', c.claim >= 0 ? String(Math.ceil(c.cd)) : ''); cl(e, 'k', c.claim >= 0); cl(e, 'c', c.cnt[0] && c.cnt[1]); });
    for (const e of this.chips) { const p = e.p, q = p.mech; cl(e, 'big', q?.big); const n = p.squad.length-p.used.size+(q ? 1 : 0); if (e.mid !== q?.id) { e.mid = q?.id; e.firstChild.style.backgroundImage = q ? `url(${thumbMech(q.id)})` : ''; } st(e.children[1].firstChild, 'transform', `scaleX(${q ? (q.hp/q.max).toFixed(3) : 0})`); st(e.children[2], 't', !q && n && p.wait > 0 ? String(Math.ceil(p.wait)) : ''); cl(e, 'x', !q && !n); st(e, '--n', String(n)); }
  }
  /* 視線每 0.25 秒查一次：我看得到決定頭頂血條，隊伍看得到決定小地圖 */
  look(B, m, dt) {
    const us = B.mechs.filter(q => q.team === this.a.me.team); for (const q of B.mechs) {
      if (q.team === this.a.me.team) continue; let s = this.spot.get(q.uid); if (!s) this.spot.set(q.uid, s = { t: Math.random()*.25, me: false, tm: false, x: q.x, z: q.z, age: 99 }); s.t -= dt; s.age += dt;
      if (s.t <= 0) { s.t = .25; const h = B.hidden(q); s.me = !h && !!m && B.sees(m, q); s.tm = !h && (s.me || us.some(u => u !== m && hyp(u.x-q.x, u.z-q.z) < 170 && B.sees(u, q))); } if (B.hidden(q)) s.me = s.tm = false; if (s.tm) { s.x = q.x; s.z = q.z; s.age = 0; }
    }
    if (this.spot.size > B.mechs.length+6) for (const u of this.spot.keys()) if (!B.mechs.some(q => q.uid === u)) this.spot.delete(u);
  }
  /* 出了畫面就貼到左右邊緣，箭頭指向該轉的方向 */
  edge(e, x, z, slot, m) { const b = wrap(yawOf(x-m.x, z-m.z)-this.a.inp.yaw), L = b > 0; cl(e, 'el', L); cl(e, 'er', !L); return [L ? this.ex : this.W-this.ex, (this.W > this.H ? this.H*.44 : Math.max(this.H*.36, this.mh+158))+slot*(this.H < 521 ? 27 : this.W < 900 ? 34 : 42)]; }
  beacons(B, m) {
    const R = this.a.R, W = this.W, H = this.H; this.ex = W < 900 ? 26 : 42; const n = { 0: 0, 1: 0 };
    B.points.forEach((c, i) => {
      const e = this.wpE[i], q = R.project([c.x, c.y+8, c.z]), near = m && hyp(c.x-m.x, c.z-m.z) < RULES.capR, on = q && q[0] > 24 && q[0] < W-24 && q[1] > this.top && q[1] < H*.74; let p = q; e.hidden = near || !(on || m); if (e.hidden) return;
      if (on) { cl(e, 'el', false); cl(e, 'er', false); } else { const s = wrap(yawOf(c.x-m.x, c.z-m.z)-this.a.inp.yaw) > 0 ? 0 : 1; p = this.edge(e, c.x, c.z, n[s]++, m); } st(e, 'transform', `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`); cl(e, 'dim', on && this.tb && Math.abs(p[0]-this.tb[0]) < 86 && Math.abs(p[1]-this.tb[1]) < 46); st(e, 'color', side(hold(c))); st(e.children[2], 't', c.claim >= 0 ? `${Math.ceil(c.cd)} 秒` : m ? `${Math.round(hyp(c.x-m.x, c.z-m.z))} m` : '');
    });
    const S = (B.zones || []).filter(z => z.k === 'supply'); this.spE.forEach((e, i) => {
      const z = S[i]; if (!z || !m) { e.hidden = true; return; } const f = z.t-DROP.stay, D = hyp(z.p[0]-m.x, z.p[2]-m.z), q = R.project([z.p[0], z.p[1]+(f > 0 ? 7 : 6), z.p[2]]), on = q && q[0] > 24 && q[0] < W-24 && q[1] > this.top && q[1] < H*.74; e.hidden = D < 7; if (e.hidden) return; let p = q;
      if (on) { cl(e, 'el', false); cl(e, 'er', false); } else { const s = wrap(yawOf(z.p[0]-m.x, z.p[2]-m.z)-this.a.inp.yaw) > 0 ? 0 : 1; p = this.edge(e, z.p[0], z.p[2], n[s]++, m); } st(e, 'transform', `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`); st(e, 'color', KIT[z.c]); const g = e.querySelector('.g'); if (e._c !== z.c) { e._c = z.c; g.setAttribute('d', GLYPH[z.c]); } st(e.children[1], 't', f > 0 ? `${Math.ceil(f)} 秒` : `${Math.round(D)} m`); cl(e, 'soon', z.t < 8);
    });
    const T = m?.target, e = this.te, q = T && T.hp > 0 && R.project([T.x, T.y+T.def.h*.5, T.z]), off = T && T.hp > 0 && !(q && q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H); e.hidden = !off; if (off) { const s = wrap(yawOf(T.x-m.x, T.z-m.z)-this.a.inp.yaw) > 0 ? 0 : 1, p = this.edge(e, T.x, T.z, n[s]++, m); st(e, 'transform', `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`); st(e.children[1], 't', T.def.name); }
  }
  bars(B, m, dt) {
    const R = this.a.R, live = new Set(), my = this.a.me.team, b0 = this.tb, xm = this.W < 900 ? 56 : 90; this.tb = null; for (const q of B.mechs) {
      if (q === m || q.hp <= 0) continue; const foe = q.team !== my, T = q === m?.target; if (foe && !T && m && !this.spot.get(q.uid)?.me) continue; const p = R.project([q.x, q.y+q.def.h+2, q.z]); if (!p || p[0] < -40 || p[0] > this.W+40) continue; live.add(q.uid); let b = this.pl.get(q.uid);
      if (!b) { const e = el('h-b '+(foe ? 'f' : 'a'), `<div class="nm"><b></b><span></span></div><div class="bar"><u></u><i></i><em></em></div><small></small>${stats()}`); e.querySelector('b').textContent = q.p.name; e.querySelector('span').textContent = q.def.name; e.querySelector('.bar').style.setProperty('--sg', (segOf(q.max)/q.max*100).toFixed(3)+'%'); this.$.bars.append(e); this.pl.set(q.uid, b = { e, i: e.querySelector('.bar i'), u: e.querySelector('.bar u'), em: e.querySelector('.bar em'), d: e.querySelector('small'), sx: [...e.querySelectorAll('.h-sx i')], tr: q.hp, w: 0, v: q.hp, mx: {} }); }
      const D = m ? hyp(q.x-m.x, q.z-m.z) : 60, e = b.e; st(e, 'transform', `translate(${clamp(p[0], xm, this.W-xm-(T ? 36 : 0)).toFixed(1)}px,${Math.max(this.top+26, p[1]).toFixed(1)}px)`); cl(e, 't', T); cl(e, 'dim', !T && b0 && Math.abs(p[0]-b0[0]) < 96 && Math.abs(p[1]-b0[1]) < 40); cl(e, 'far', !T && D > 110); if (T) this.tb = p; st(b.d, 't', T ? `${Math.round(D)} m` : ''); st(b.i, 'transform', `scaleX(${(q.hp/q.max).toFixed(3)})`); this.trail(b, q.hp, q.max, dt); st(b.u, 'transform', `scaleX(${(b.tr/q.max).toFixed(3)})`); st(b.em, 'opacity', q.prot > 0 || B.on(q, 'shield') || q.dome || q.ws ? '1' : '0'); this.icons(b.sx, q, b.mx);
    }
    for (const [u, b] of this.pl) if (!live.has(u)) { b.e.remove(); this.pl.delete(u); }
  }
  /* 白色殘影：停止受傷 0.35 秒後才追上來 */
  trail(b, v, max, dt) { if (v < b.v-1) b.w = .35; b.v = v; if (v >= b.tr) b.tr = v; else if ((b.w -= dt) <= 0) b.tr = Math.max(v, damp(b.tr, v-max*.01, 6, dt)); }
  icons(L, m, mx) { SK.forEach((k, i) => { const v = left(m, k), e = L[i]; cl(e, 'on', v > 0); if (v > 0) { mx[k] = Math.max(mx[k] || 0, v); st(e, '--p', Math.ceil(v/mx[k]*20)*5+'%'); } else mx[k] = 0; }); }

  reticle(B, m, dt) {
    const { x, lock, arc, hm } = this.$, a = this.a, R = a.R, T = m?.target?.hp > 0 ? m.target : null; this.hit = Math.max(0, this.hit-dt); st(hm, 'opacity', this.hit > 0 ? '1' : '0'); if (this.hit > 0 && hm._k !== this.hk) { hm._k = this.hk; hm.setAttribute('class', 'hm '+this.hk); } if (T !== this.tg) { this.tg = T; this.lockT = 0; } this.lockT += dt;
    if (!m) { cl(lock, 'on', false); cl(arc, 'on', false); return; } const f = this.H/2/Math.tan((a.cam?.fov || 1)/2), G = m.w.filter(w => w && !w.broken), D = T ? hyp(T.x-m.x, T.z-m.z) : 0, ir = this.ir = new Set(T ? G.filter(w => D <= B.range(m, w) && D >= (w.d.min || 0)) : []);
    const sp = G.reduce((s, w) => Math.max(s, w.d.spread), 0), kick = G.some(w => w.cd > 0 && w.idle === 0) ? 5 : 0; this.gap = damp(this.gap ?? 9, clamp(5+sp*f*.55, 6, 46)+kick, 14, dt); st(x, '--g', this.gap.toFixed(1)+'px'); cl(x, 'r', ir.size > 0); cl(x, 't', T && !ir.size);
    /* 槍口被牆擋住：視線越過牆角，但武器還在牆後 */
    if ((this.bk = (this.bk || 0)-dt) <= 0) { this.bk = .12; const A = T ? B.center(T) : m.aim; for (const w of m.w) if (w) { const o = B.mount(m, w.slot, 2.4), k = A && !w.d.indirect && !w.d.cruise ? B.map.ray(o, A) : null; w.blk = k !== null && Math.hypot(A[0]-o[0], A[1]-o[1], A[2]-o[2])*(1-k) > 5; } this.bo = G.length > 0 && G.every(w => w.blk); } cl(x, 'bk', this.bo);
    const c = T && B.center(T), p = c && R.project(c), on = !!p && p[0] > -20 && p[0] < this.W+20; cl(lock, 'on', on); if (on) { const h = clamp(T.def.h*f/p[2]*.62, 24, this.H*.32), w = clamp(T.def.r*f/p[2]*1.35, 22, this.W*.36), k = 1+Math.max(0, .22-this.lockT)*4; st(lock, 'transform', `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`); st(lock, '--w', (w*k).toFixed(1)+'px'); st(lock, '--h', (h*k).toFixed(1)+'px'); cl(lock, 'acq', this.lockT < .22); cl(lock, 'far', !ir.size); cl(lock, 'blind', !this.spot.get(T.uid)?.me); }
    /* 曲射落點：太近、超出射程都直接寫在標記上 */
    const I = G.find(w => w.d.indirect), A = I && (T ? [T.x, T.y, T.z] : m.aim); if (!A) { cl(arc, 'on', false); return; } const d = hyp(A[0]-m.x, A[2]-m.z), Rg = B.range(m, I), L = clamp(d, I.d.min || 0, Rg), k = L/Math.max(d, .1), gx = m.x+(A[0]-m.x)*k, gz = m.z+(A[2]-m.z)*k, o = R.project([gx, a.map.H(gx, gz)+.4, gz]), vis = !!o && o[1] > this.top && o[1] < this.H*.86; cl(arc, 'on', vis); if (vis) { st(arc, 'transform', `translate(${o[0].toFixed(1)}px,${o[1].toFixed(1)}px)`); st(arc, '--s', clamp(I.d.splash*f/o[2]/46, .28, 2.4).toFixed(2)); const bad = d < (I.d.min || 0) ? '過近' : d > Rg ? '超出射程' : ''; st(arc.lastElementChild, 't', bad || '曲射'); cl(arc, 'bad', bad); }
  }

  mine(B, m, dt) {
    const E = this.mE, h = this.hp, k = m.hp/m.max; if (m.hp > h.v+.01) h.up += m.hp-h.v; this.trail(h, m.hp, m.max, dt); h.upT += dt; if (h.upT > .5) { h.upT = 0; st(E.d, 't', h.up >= 1 ? `+${fmt(h.up)}` : ''); h.up = 0; }
    st(E.i, 'transform', `scaleX(${k.toFixed(4)})`); st(E.u, 'transform', `scaleX(${(h.tr/m.max).toFixed(4)})`); st(E.n, 't', fmt(Math.ceil(m.hp))); cl(E.bar, 'm', k < .55 && k >= .3); cl(E.bar, 'l', k < .3); cl(E.n, 'l', k < .3);
    const D = m.dome || B.mechs.find(q => q.team === m.team && q.dome && hyp(q.x-m.x, q.z-m.z) <= q.dome.r)?.dome, sh = m.prot > 0 ? '出戰保護' : m.ws ? '伴機護罩' : B.on(m, 'shield') ? '正面護盾' : B.on(m, 'siege') ? '固守減傷' : B.on(m, 'phase') ? '相位' : ''; st(E.em, 'opacity', sh ? '1' : '0'); st(E.s, 't', sh); { const w = m.ws, v = D ? D.hp/D.max : w ? w.hp >= 0 ? w.hp/w.max : clamp(w.t/m.wing.d.dur, 0, 1) : 0; cl(E.dome, 'on', v > 0); if (v) st(E.di, 'transform', `scaleX(${v.toFixed(3)})`); } this.icons(E.sx, m, h.mx);
    for (const [e, g, t] of [[E.ge, m.gE, m.empT], [E.gr, m.gR, m.rootT]]) { cl(e, 'on', g > 1 || t > 0); st(e.querySelector('i'), 'transform', `scaleX(${(t > 0 ? 1 : clamp((g || 0)/100, 0, 1)).toFixed(2)})`); }
    if (m.wing) { const W = m.wing, r = W.cd <= .3; st(E.gw.querySelector('i'), 'transform', `scaleX(${clamp(1-W.cd/W.max, 0, 1).toFixed(2)})`); cl(E.gw, 'ok', r); }
    for (const p of this.pE) { const w = p.w, r = w.maxHp ? clamp(w.hp/w.maxHp, 0, 1) : 1; st(p.i, 'transform', `scaleX(${(w.broken ? 0 : r).toFixed(2)})`); cl(p.e, 'x', w.broken); cl(p.e, 'l', !w.broken && r < .4); st(p.b, 't', w.broken ? String(Math.ceil(w.fix || 0)) : ''); }
    this.low = k < .3 ? .35+.65*(1-k/.3)*(.75+.25*Math.sin(B.t*6)) : 0;
  }
  guns(B, m) {
    const I = this.a.inp; for (const g of this.gE) {
      const w = g.w, d = w.d, r = w.rl > 0, x = w.broken, e = g.e; cl(e, 'x', x); cl(e, 'bk', w.blk && !x); cl(e, 'r', r && !x); cl(e, 'in', this.ir?.has(w)); cl(e, 'out', m.target && !this.ir?.has(w) && !x); cl(e, 'fi', (I.all || I.fire.has(g.i)) && !r && !x); const v = x ? 0 : r ? 1-w.rl/d.reload : w.ammo/d.mag;
      st(g.p, 'stroke-dashoffset', (100-clamp(v, 0, 1)*100).toFixed(0)); st(g.sw, '--p', x ? '100%' : r ? ((1-v)*100).toFixed(0)+'%' : '0%'); st(g.b, 't', x ? `${Math.ceil(w.fix || 0)}` : r ? w.rl.toFixed(1) : String(w.ammo)); st(g.u, 't', x ? '搶修' : d.min && m.target && hyp(m.target.x-m.x, m.target.z-m.z) < d.min ? '過近' : `${Math.round(B.range(m, w))}${this.W < 900 ? '' : ' m'}`); const c = d.charge ? w.chg/d.charge : d.spin ? w.spin/d.spin : d.ramp ? w.heat : 0; st(g.ch, 'transform', `scaleY(${clamp(c || 0, 0, 1).toFixed(2)})`);
    }
    if (this.cE) { const c = this.cE, v = this.a.me.tc || 0, ok = B.titan(this.a.me); cl(c.e, 'ok', ok); st(c.p, 'stroke-dashoffset', (100-v*100).toFixed(0)); st(c.b, 't', ok ? I.touch ? '呼叫' : 'F' : `${Math.floor(v*100)}%`); if (this.a.me.colUsed) { c.e.remove(); this.cE = null; } }
    const A = m.ab, D = ABILITIES[A.id], q = this.aE, on = A.on > 0, cd = Math.max(0, A.cd), lk = m.empT > 0; cl(q.e, 'on', on); cl(q.e, 'ok', !on && cd <= 0 && !lk); cl(q.e, 'x', lk); const v = on ? A.on/(D.dur || 1) : 1-cd/(A.max || D.cd); st(q.p, 'stroke-dashoffset', (100-clamp(v, 0, 1)*100).toFixed(0)); st(q.sw, '--p', on || cd <= 0 ? '0%' : ((1-v)*100).toFixed(0)+'%'); st(q.b, 't', lk ? '鎖定' : on ? A.on.toFixed(1) : cd > 0 ? String(Math.ceil(cd)) : I.touch ? '' : '空白鍵');
  }
  capture(B, m) {
    const e = this.$.cap, i = B.points.findIndex(c => hyp(c.x-m.x, c.z-m.z) < RULES.capR && Math.abs(m.y-c.y) < 6), c = B.points[i]; cl(e, 'on', c); if (!c) return; const t = m.team, [v, w] = prg(c), fight = c.cnt[0] && c.cnt[1];
    st(e.firstChild, 't', `信標 ${LET[i]}　${fight ? '爭奪中' : c.own === t ? '已佔領，緩慢修復' : c.claim === t ? `守住 ${Math.ceil(c.cd)} 秒` : c.claim >= 0 ? '敵方倒數中，快搶回來' : '搶下中'}`); const b = e.lastElementChild.firstChild; const full = c.own === t && Math.abs(c.prog) < .01; st(b, 'transform', `scaleX(${(full ? 1 : v).toFixed(3)})`); st(b, 'background', !full && w !== t ? COL.f : COL.a); cl(e, 'c', fight);
  }

  /* ---------- 地圖 ---------- */
  terrain() {
    const M = this.a.map, k = 4, W = Math.round(M.W*k), H = Math.round(M.D*k), c = this.bg = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H), h = new Float32Array(W*H); let lo = 1e9, hi = -1e9; for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) { const v = h[n] = M.H((i+.5)/k-M.W/2, (j+.5)/k-M.D/2); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const step = 2; for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) { const v = h[n], r = h[i < W-1 ? n+1 : n], d = h[j < H-1 ? n+W : n], u = (v-lo)/(hi-lo || 1), sl = clamp((v-r+v-d)*k*.5, -1, 1), ln = Math.floor(v/step) !== Math.floor(r/step) || Math.floor(v/step) !== Math.floor(d/step) ? 1 : 0, b = 34+u*46+sl*20+ln*24, o = n*4; im.data[o] = b*1.02; im.data[o+1] = b*1.04; im.data[o+2] = b*1.08; im.data[o+3] = 255; } x.putImageData(im, 0, 0);
    x.lineWidth = 1.5; for (const o of M.obs) { if (o.y1-M.H(o.x, o.z) < 1.2) continue; x.save(); x.translate((o.x+M.W/2)*k, (o.z+M.D/2)*k); x.fillStyle = '#0d0f12'; x.strokeStyle = '#8f8b81'; x.beginPath(); if (o.r) x.arc(0, 0, o.r*k, 0, 7); else { x.rotate(-Math.atan2(o.s, o.c)); x.rect(-o.hw*k, -o.hd*k, o.hw*2*k, o.hd*2*k); } x.fill(); x.stroke(); x.restore(); }
    x.strokeStyle = '#ffffff0d'; x.lineWidth = 1; for (let i = -Math.floor(M.W/80); i <= M.W/80; i++) { x.beginPath(); x.moveTo((i*40+M.W/2)*k, 0); x.lineTo((i*40+M.W/2)*k, H); x.stroke(); } for (let i = -Math.floor(M.D/80); i <= M.D/80; i++) { x.beginPath(); x.moveTo(0, (i*40+M.D/2)*k); x.lineTo(W, (i*40+M.D/2)*k); x.stroke(); }
  }
  tactical(v = !this.open) { if (!this.a.B) return; this.open = v; this.$.tac.hidden = !v; if (v) { const h = this.$.tac.querySelector('header'); h.children[0].textContent = this.a.map.name; h.children[1].textContent = this.a.map.jp || ''; this.fitTac(); this.mt = 0; } }
  fitTac() { const M = this.a.map, c = this.$.tac.querySelector('canvas'), land = this.W > this.H, w = Math.min(this.W-(land ? 90 : 34), (this.H-(this.H < 500 ? 104 : 190))*M.W/M.D, 1100), d = Math.min(2, devicePixelRatio || 1); c.style.width = Math.round(w)+'px'; c.style.height = Math.round(w*M.D/M.W)+'px'; c.width = Math.round(w*d); c.height = Math.round(w*M.D/M.W*d); }
  chart(c, B, m, big) {
    const M = this.a.map, x = c.getContext('2d'), W = c.width, H = c.height, k = W/M.W, X = v => (v+M.W/2)*k, Z = v => (v+M.D/2)*k, u = big ? Math.min(2, devicePixelRatio || 1)*(this.W < 900 ? 1.3 : 1.7) : W/190, I = this.a.inp; x.drawImage(this.bg, 0, 0, W, H);
    if (m) { const f = Math.min(1.25, (this.a.cam?.fov || 1)*this.W/this.H)/2, y = I.yaw, r = 58*k, a0 = Math.atan2(-Math.cos(y), -Math.sin(y)); x.fillStyle = '#f4efe41c'; x.strokeStyle = '#f4efe466'; x.lineWidth = u*.8; x.beginPath(); x.moveTo(X(m.x), Z(m.z)); x.arc(X(m.x), Z(m.z), r, a0-f, a0+f); x.closePath(); x.fill(); x.stroke(); }
    { const P = B.map.peril, h = P ? perilAt(P, B.t) : null; if (h) { x.lineWidth = P.w*2*k; x.strokeStyle = P.id === 'burn' ? '#ff5a1c' : '#4fc3e8'; x.globalAlpha = h.s ? .55 : .18+.22*Math.abs(Math.sin(B.t*4)); const seg = (a, b) => { x.beginPath(); for (let z = a, i = 0; z <= b+.1; z += (b-a)/16, i++) x[i ? 'lineTo' : 'moveTo'](X(P.mid(z || .01)), Z(z)); x.stroke(); }; if (P.z0) { seg(P.z0, P.z1); seg(-P.z1, -P.z0); } else seg(-M.D/2, M.D/2); x.globalAlpha = 1; } }
    for (const z of B.zones || []) if (z.k === 'supply') { const a = X(z.p[0]), b = Z(z.p[2]), f = z.t > DROP.stay, s = 4.6*u; x.fillStyle = KIT[z.c]; x.strokeStyle = '#0b0c0e'; x.lineWidth = 1.3*u; x.globalAlpha = f ? .45+.45*Math.abs(Math.sin(B.t*5)) : 1; x.beginPath(); for (let i = 0; i < 6; i++) x[i ? 'lineTo' : 'moveTo'](a+Math.sin(i*1.0472)*s, b+Math.cos(i*1.0472)*s); x.closePath(); x.stroke(); x.fill(); x.globalAlpha = 1; }
    B.points.forEach((p, i) => { const a = X(p.x), b = Z(p.z), r = Math.max(RULES.capR*k, 9*u); x.lineWidth = 1.2*u; x.strokeStyle = side(hold(p)); x.fillStyle = side(hold(p))+'30'; const [pv, pw] = prg(p); x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); x.stroke(); if (pv > .01) { x.strokeStyle = pw ? COL.f : COL.a; x.lineWidth = 2.6*u; x.beginPath(); x.arc(a, b, r, -1.571, -1.571+pv*6.283); x.stroke(); } x.fillStyle = '#f7f2e8'; x.font = `700 ${11*u}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(LET[i], a, b+.5*u); });
    const tri = (q, col, s, line) => { x.save(); x.translate(clamp(X(q.x), 5*u, W-5*u), clamp(Z(q.z), 5*u, H-5*u)); x.rotate(-(q.a ?? 0)); x.beginPath(); x.moveTo(0, -7*s); x.lineTo(5*s, 5.5*s); x.lineTo(0, 2.6*s); x.lineTo(-5*s, 5.5*s); x.closePath(); x.fillStyle = col; x.strokeStyle = '#0b0c0e'; x.lineWidth = 1.4*u; if (line) { x.strokeStyle = col; x.stroke(); } else { x.stroke(); x.fill(); } x.restore(); };
    for (const q of B.mechs) { if (q === m) continue; const foe = q.team !== this.a.me.team, s = foe && this.spot.get(q.uid); if (foe && !s?.tm) { if (s && s.age < 7) { x.globalAlpha = 1-s.age/7; x.strokeStyle = COL.f; x.lineWidth = 1.3*u; const a = X(s.x), b = Z(s.z), r = (3+Math.min(5, s.age*2.4))*u; x.beginPath(); x.arc(a, b, r, 0, 7); x.stroke(); x.fillStyle = COL.f; x.fillRect(a-u, b-u, 2*u, 2*u); x.globalAlpha = 1; } continue; } tri({ x: q.x, z: q.z, a: q.tyaw }, foe ? COL.f : COL.a, u*(q === m?.target ? 1.15 : .92)); if (q === m?.target) { x.strokeStyle = COL.o; x.lineWidth = 1.4*u; const a = X(q.x), b = Z(q.z), r = 9*u; x.strokeRect(a-r, b-r, r*2, r*2); } if (big) { x.fillStyle = foe ? '#ffb3a8' : '#bcdcff'; x.font = `600 ${10.5*u}px ${FONT}`; x.textAlign = 'center'; x.fillText(q.p.name, X(q.x), Z(q.z)+15*u); } }
    if (m) tri({ x: m.x, z: m.z, a: I.yaw }, '#fffaf0', u*1.12);
  }
}
const FONT = '"Barlow Condensed","Roboto Condensed","Avenir Next Condensed",Bahnschrift,"PingFang TC","Noto Sans TC",sans-serif';
