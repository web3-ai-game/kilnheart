/* 對戰封包格式：伺服器（net/room.mjs）與瀏覽器（net.js）共用這一份，改欄位只改這裡。
   下行一個封包 = 自己的機甲（全精度，給移動預測用）+ 全場快照（量化）+ 這段時間的事件。
   彈體只送出生與消失，中間的飛行兩邊用同一條公式各自算；算不準的（巡航彈、剛彈跳的）另外送 fix 校正位置與速度。
   地雷、重力井、能量牆不會動，也只送出現（field）與消失（unfield）。 */
import { ABILITIES, WEAPON_IDS, WING_IDS } from './data.js';
import { clamp, wrap } from './math.js';

export const HZ = 60, EVERY = 3;                         // 模擬 60 Hz，每 3 tick 送一次快照（20 Hz）
export const UP = { input: 1, deploy: 3 }, DOWN = { frame: 2 };
const IDS = [...WEAPON_IDS, 'salvo', ...Object.keys(ABILITIES).filter(k => k !== 'salvo'), ...WING_IDS], KIND = ['kin', 'eng', 'exp'], FXK = [null, 'burn', 'acid', 'emp', 'root'], SURF = [null, 'mech', 'shield', 'ground', 'wall'], ST = ['burn', 'acid', 'emp', 'root', 'slow'], WHY = ['wipe', 'time', 'tickets'];
const EV = ['deploy', 'fire', 'shot', 'gone', 'boom', 'ray', 'hurt', 'status', 'land', 'cast', 'slam', 'snare', 'emp', 'dome', 'burnaura', 'salvo', 'part', 'fixed', 'reloaded', 'charge', 'kill', 'cap', 'lost', 'over',
  'claim', 'warn', 'bounce', 'split', 'mine', 'zone', 'orbital', 'blink', 'rewind', 'mark', 'grapple', 'reflect', 'fix', 'field', 'unfield', 'recall', 'ready', 'wing', 'drop', 'pick'], FIELD = ['mine', 'pull', 'wall', 'supply'], NONE = 255, DROP_R = 4.5;
const idNo = id => { const i = IDS.indexOf(id); return i < 0 ? NONE : i; }, idAt = n => IDS[n] ?? null;
const NO = Object.fromEntries(EV.map((k, i) => [k, i])), PI = Math.PI;

export class Writer {
  constructor(n = 2048) { this.b = new Uint8Array(n); this.v = new DataView(this.b.buffer); this.o = 0; }
  need(k) { if (this.o+k <= this.b.length) return; const b = new Uint8Array(Math.max(this.b.length*2, this.o+k)); b.set(this.b); this.b = b; this.v = new DataView(b.buffer); }
  u8(x) { this.need(1); this.v.setUint8(this.o, clamp(Math.round(x) || 0, 0, 255)); this.o++; }
  i8(x) { this.need(1); this.v.setInt8(this.o, clamp(Math.round(x) || 0, -127, 127)); this.o++; }
  u16(x) { this.need(2); this.v.setUint16(this.o, clamp(Math.round(x) || 0, 0, 65535)); this.o += 2; }
  i16(x) { this.need(2); this.v.setInt16(this.o, clamp(Math.round(x) || 0, -32767, 32767)); this.o += 2; }
  f32(x) { this.need(4); this.v.setFloat32(this.o, x || 0); this.o += 4; }
  pos(p) { this.i16(p[0]*100); this.i16(p[1]*100); this.i16(p[2]*100); }       // 1 公分解析度，±327 公尺
  dir(d) { this.i8(d[0]*127); this.i8(d[1]*127); this.i8(d[2]*127); }
  ang(a) { this.u16((wrap(a)+PI)/(2*PI)*65535); }
  raw(b) { this.need(b.length); this.b.set(b, this.o); this.o += b.length; }
  bytes() { return this.b.subarray(0, this.o); }
  reset() { this.o = 0; return this; }
}
export class Reader {
  constructor(b) { this.v = new DataView(b.buffer || b, b.byteOffset || 0, b.byteLength); this.o = 0; }
  get end() { return this.o >= this.v.byteLength; }
  u8() { return this.v.getUint8(this.o++); } i8() { return this.v.getInt8(this.o++); }
  u16() { const x = this.v.getUint16(this.o); this.o += 2; return x; } i16() { const x = this.v.getInt16(this.o); this.o += 2; return x; } f32() { const x = this.v.getFloat32(this.o); this.o += 4; return x; }
  pos() { return [this.i16()/100, this.i16()/100, this.i16()/100]; } dir() { return [this.i8()/127, this.i8()/127, this.i8()/127]; } ang() { return this.u16()/65535*2*PI-PI; }
}

/* 機甲代號 nid = Battle 給的 uid 取 16 位元，0 保留給「沒有」。無限殺戮同一台會重複上場，每次都是新代號，
   所以另外帶 seat（位子 ×4 + 出戰位），客戶端才知道這台是誰的哪一台。
   掛點 6 是浮游砲、7 是內建火箭，都不佔真的掛點 */
export const nidOf = uid => uid & 65535, seatOf = (idx, bay) => idx << 2 | bay, unseat = b => [b >> 2, b & 3], BIT = { drone: 6, salvo: 7 };
const ms = (w, m, g) => { w.u16(m.nid); w.u8(g.slot >= 0 ? g.slot : BIT[g.id] ?? 7); }, vel = (w, v) => { for (const c of v) w.i16(c*90); }, face = (w, d) => w.ang(Math.atan2(d[0], d[2]));

/* ---------- 上行 ---------- */
export function packInput(w, seq, i) {
  let f = 0; for (let k = 0; k < 4; k++) if (i.fire?.[k]) f |= 1 << k; if (i.abi) f |= 16; if (i.reload) f |= 32; const a = i.aim; if (a) f |= 64;
  w.reset(); w.u8(UP.input); w.u16(seq & 65535); w.i8(clamp(i.x || 0, -1, 1)*127); w.i8(clamp(i.z || 0, -1, 1)*127); w.u8(f); w.u16(i.target || 0); for (let k = 0; k < 3; k++) w.i16(a ? a[k]*50 : 0); return w.bytes().slice();
}
/* 長度不對、旗標越界一律回 null。座標是整數編碼，不可能出現 NaN */
export function readInput(b) {
  if (b.length !== 14 || b[0] !== UP.input) return null; const r = new Reader(b); r.u8(); const seq = r.u16(), x = r.i8()/127, z = r.i8()/127, f = r.u8(), target = r.u16(), aim = [r.i16()/50, r.i16()/50, r.i16()/50];
  if (f & 128 || Math.abs(x) > 1 || Math.abs(z) > 1) return null; return { seq, x, z, fire: [!!(f & 1), !!(f & 2), !!(f & 4), !!(f & 8)], abi: !!(f & 16), reload: !!(f & 32), aim: f & 64 ? aim : null, target };
}

/* ---------- 事件 ---------- */
const many = (w, L) => { w.u8(L.length); for (const q of L) w.u16(q.nid); }, hits = e => (e.hit ? 1 : 0) | Math.max(0, SURF.indexOf(e.surf || null)) << 2 | (e.n ? 32 : 0);
const PUT = {
  deploy: (w, e) => { w.u16(e.m.nid); w.u8(e.m.seat); }, recall: (w, e) => w.u16(e.m.nid), ready: (w, e) => w.u8(e.p.idx),
  fire: (w, e) => { ms(w, e.m, e.w); w.dir(e.dir); },
  shot: (w, { s }) => { w.u16(s.id & 65535); ms(w, s.m, s.w); w.u16(s.home?.nid || 0); w.u8(s.drop ? 1 : 0); w.pos(s.p); vel(w, s.v); if (s.drop) { w.pos([s.drop.x, s.drop.y, s.drop.z]); w.u16(s.drop.t*1000); w.u16(Math.max(0, s.rise)*1000); } },
  fix: (w, { s }) => { w.u16(s.id & 65535); w.pos(s.p); vel(w, s.v); }, gone: (w, { s }) => w.u16(s.id & 65535),
  field: (w, { z }) => { w.u16(z.fid); w.u8(FIELD.indexOf(z.k || 'wall') | z.team << 4); w.pos(z.p || [z.x, z.y, z.z]); w.u16(z.t*1000); if (z.k === 'supply') w.u8(z.c); else if (z.k) w.u8(z.r*10); else w.f32(z.a); }, unfield: (w, { z }) => w.u16(z.fid),
  boom: (w, e) => { w.u16(e.s.id & 65535); ms(w, e.s.m, e.s.w); w.u8(hits(e) | (e.air ? 2 : 0)); w.pos(e.p); w.dir(e.dir); if (e.n) w.dir(e.n); },
  ray: (w, e) => { const o = e.chain || e.w.slot < 0; ms(w, e.m, e.w); w.u8(hits(e) | (e.wall ? 2 : 0) | (e.chain ? 64 : 0) | (o ? 128 : 0)); w.pos(e.p); if (e.n) w.dir(e.n); if (o) w.pos(e.o); },
  hurt: (w, e) => {
    const src = e.dome || e.m.p.live, c = [e.m.x, e.m.y+e.m.def.h*.55, e.m.z];           // 來源方向只有被打的真人與穹頂特效用得到
    w.u16(e.m.nid); w.u16(e.by.nid); w.f32(e.v); w.u8(idNo(e.id)); w.u16((e.bl ? 1 : 0) | (e.back ? 2 : 0) | (e.dot ? 4 : 0) | (e.dome ? 8 : 0) | (e.aoe ? 16 : 0) | (e.part == null ? 0 : e.part+1) << 5 | Math.max(0, KIND.indexOf(e.kind)) << 8 | Math.max(0, FXK.indexOf(e.fx || null)) << 10 | (src ? 1 << 13 : 0));
    for (let i = 0; i < 3; i++) w.i8((e.at[i]-c[i])*10); if (src) w.pos(e.src);
  },
  status: (w, e) => { w.u16(e.m.nid); w.u8(Math.max(0, ST.indexOf(e.s)) | (e.on ? 128 : 0)); },
  land: (w, e) => { w.u16(e.m.nid); w.u8(e.v*4); }, cast: (w, e) => w.u16(e.m.nid),
  slam: (w, e) => { w.pos(e.p); w.u8(e.r); w.u8(e.team | (e.big ? 2 : 0)); },
  snare: (w, e) => { w.u16(e.m.nid); w.dir(e.dir); w.u8(e.r); many(w, e.hits); }, emp: (w, e) => { w.u16(e.m.nid); w.u8(e.r); many(w, e.hits); },
  dome: (w, e) => { w.u16(e.m.nid); w.u8((e.on ? 1 : 0) | (e.broken ? 2 : 0)); }, burnaura: (w, e) => { w.u16(e.m.nid); w.u8(e.on ? 1 : 0); w.u8(e.r); },
  salvo: (w, e) => { w.u16(e.m.nid); w.u8(e.n); w.pos(e.o); },
  part: (w, e) => { ms(w, e.m, e.w); w.u16(e.by.nid); }, fixed: (w, e) => ms(w, e.m, e.w), reloaded: (w, e) => ms(w, e.m, e.w), charge: (w, e) => ms(w, e.m, e.w),
  kill: (w, e) => { w.u16(e.m.nid); w.u16(e.by.nid); w.u8(idNo(e.id)); },
  cap: (w, e) => { w.u8(e.i); w.u8(e.t | (e.back ? 2 : 0)); }, lost: (w, e) => { w.u8(e.i); w.u8(e.t); }, claim: (w, e) => { w.u8(e.i); w.u8(e.t); },
  over: (w, e) => { w.u8(e.win+1); w.u8(WHY.indexOf(e.why)); },
  warn: (w, e) => { w.pos(e.p); w.u8(e.r*10); w.u8(e.t*50); w.u8(e.team); w.u8(idNo(e.id)); }, bounce: (w, e) => { w.pos(e.p); w.dir(e.n); }, split: (w, e) => { w.pos(e.p); w.u8(e.team); },
  mine: (w, e) => { w.pos(e.p); w.u8(idNo(e.id)); w.u8(e.team); }, zone: (w, e) => { w.u8(Math.max(0, FIELD.indexOf(e.kind))); w.pos(e.p); w.u8(e.r*10); w.u8(e.t*50); w.u8(e.team); }, orbital: (w, e) => { w.pos(e.p); w.u8(e.r*10); w.u8(e.team); },
  blink: (w, e) => { w.u16(e.m.nid); w.pos(e.a); w.pos(e.b); }, rewind: (w, e) => { w.u16(e.m.nid); w.pos(e.a); w.pos(e.b); }, grapple: (w, e) => { w.u16(e.m.nid); w.u16(e.f.nid); w.pos(e.a); w.pos(e.b); },
  mark: (w, e) => { w.u16(e.m.nid); w.u16(e.by.nid); w.u8(e.t*25); }, reflect: (w, e) => { w.u16(e.m.nid); w.u16(e.by.nid); w.pos(e.at); },
  wing: (w, e) => { w.u16(e.m.nid); w.u8(e.a); many(w, e.hits); },
  drop: (w, e) => { w.pos(e.p); w.u8(e.c); }, pick: (w, e) => { w.u16(e.m.nid); w.u8(e.c); w.pos(e.p); },
};
const list = r => Array.from({ length: r.u8() }, () => r.u16()), at = r => ({ m: r.u16(), slot: r.u8() }), rv = r => [r.i16()/90, r.i16()/90, r.i16()/90], spot = r => ({ i: r.u8(), t: r.u8() });
const surfs = (r, f) => ({ surf: SURF[f >> 2 & 7] ?? null });
const GET = {
  deploy: r => ({ m: r.u16(), seat: r.u8() }), recall: r => ({ m: r.u16() }), ready: r => ({ i: r.u8() }), fire: r => ({ ...at(r), dir: r.dir() }),
  shot: r => { const e = { id: r.u16(), ...at(r), home: r.u16() }, f = r.u8(); e.p = r.pos(); e.v = rv(r); if (f & 1) { const [x, y, z] = r.pos(); e.drop = { x, z, y, t: r.u16()/1000 }; e.rise = r.u16()/1000; } return e; },
  fix: r => ({ id: r.u16(), p: r.pos(), v: rv(r) }), gone: r => ({ id: r.u16() }),
  field: r => { const id = r.u16(), f = r.u8(), kind = FIELD[f & 15], p = r.pos(), t = r.u16()/1000; return { id, kind, team: f >> 4, p, t, ...(kind === 'wall' ? { a: r.f32() } : kind === 'supply' ? { c: r.u8(), r: DROP_R } : { r: r.u8()/10 }) }; }, unfield: r => ({ id: r.u16() }),
  boom: r => { const id = r.u16(), a = at(r), f = r.u8(); return { id, ...a, hit: !!(f & 1), air: !!(f & 2), ...surfs(r, f), p: r.pos(), dir: r.dir(), n: f & 32 ? r.dir() : null }; },
  ray: r => { const a = at(r), f = r.u8(); return { ...a, hit: !!(f & 1), wall: !!(f & 2), ...surfs(r, f), p: r.pos(), n: f & 32 ? r.dir() : null, chain: !!(f & 64), o: f & 128 ? r.pos() : null }; },
  hurt: r => { const m = r.u16(), by = r.u16(), v = r.f32(), id = idAt(r.u8()), f = r.u16(), off = [r.i8()/10, r.i8()/10, r.i8()/10]; return { m, by, v, id, bl: !!(f & 1), back: !!(f & 2), dot: !!(f & 4), dome: !!(f & 8), aoe: !!(f & 16), part: (f >> 5 & 7) ? (f >> 5 & 7)-1 : null, kind: KIND[f >> 8 & 3], fx: FXK[f >> 10 & 7], off, src: f >> 13 & 1 ? r.pos() : null }; },
  status: r => { const m = r.u16(), s = r.u8(); return { m, s: ST[s & 127], on: !!(s & 128) }; }, land: r => ({ m: r.u16(), v: r.u8()/4 }), cast: r => ({ m: r.u16() }), slam: r => { const p = r.pos(), R = r.u8(), f = r.u8(); return { p, r: R, team: f & 1, big: !!(f & 2) }; },
  snare: r => ({ m: r.u16(), dir: r.dir(), r: r.u8(), hits: list(r) }), emp: r => ({ m: r.u16(), r: r.u8(), hits: list(r) }), dome: r => { const m = r.u16(), f = r.u8(); return { m, on: !!(f & 1), broken: !!(f & 2) }; }, burnaura: r => ({ m: r.u16(), on: !!r.u8(), r: r.u8() }), salvo: r => ({ m: r.u16(), n: r.u8(), o: r.pos() }),
  part: r => ({ ...at(r), by: r.u16() }), fixed: at, reloaded: at, charge: at, kill: r => ({ m: r.u16(), by: r.u16(), id: idAt(r.u8()) }), cap: r => { const i = r.u8(), t = r.u8(); return { i, t: t & 1, back: !!(t & 2) }; }, lost: spot, claim: spot, over: r => ({ win: r.u8()-1, why: WHY[r.u8()] }),
  warn: r => ({ p: r.pos(), r: r.u8()/10, t: r.u8()/50, team: r.u8(), id: idAt(r.u8()) }), bounce: r => ({ p: r.pos(), n: r.dir() }), split: r => ({ p: r.pos(), team: r.u8() }), mine: r => ({ p: r.pos(), id: idAt(r.u8()), team: r.u8() }), zone: r => ({ kind: FIELD[r.u8()], p: r.pos(), r: r.u8()/10, t: r.u8()/50, team: r.u8() }), orbital: r => ({ p: r.pos(), r: r.u8()/10, team: r.u8() }),
  blink: r => ({ m: r.u16(), a: r.pos(), b: r.pos() }), rewind: r => ({ m: r.u16(), a: r.pos(), b: r.pos() }), grapple: r => ({ m: r.u16(), f: r.u16(), a: r.pos(), b: r.pos() }), mark: r => ({ m: r.u16(), by: r.u16(), t: r.u8()/25 }), reflect: r => ({ m: r.u16(), by: r.u16(), at: r.pos() }),
  wing: r => ({ m: r.u16(), a: r.u8(), hits: list(r) }),
  drop: r => ({ p: r.pos(), c: r.u8() }), pick: r => ({ m: r.u16(), c: r.u8(), p: r.pos() }),
};
/* 寫一則事件。不認得的種類、或內容缺欄位寫到一半出錯，都退回原位並回傳 false，封包其餘部分不受影響 */
export function putEvent(w, tick, e) { const o = w.o; if (!Object.hasOwn(PUT, e.k)) return false; try { w.u16(tick); w.u8(NO[e.k]); PUT[e.k](w, e); return true; } catch { w.o = o; return false; } }

/* ---------- 快照 ---------- */
const gauge = w => { const d = w.d; return d.charge ? w.chg/d.charge : d.spin ? w.spin/d.spin : d.ramp ? w.heat : 0; };
/* 全場共用的部分，每個快照只編一次。evs 是已經編好的事件位元組 */
export function putWorld(w, B, evs, n, stats) {
  w.u16(B.tk[0]*100); w.u16(B.tk[1]*100); w.u8(B.points.length); for (const c of B.points) { w.i8(c.prog*127); w.u8(c.own+1 | c.cnt[0] << 2 | c.cnt[1] << 4 | c.claim+1 << 6); w.u8(c.was+1); w.u8(c.cd*8); }
  for (const p of B.pilots) { w.u8(p.mech ? 0 : Math.max(0, p.wait)*50); w.u8(p.colUsed ? 255 : Math.floor(p.tc*250)); }          // 255：巨像已經用掉
  w.u8(B.mechs.length); for (const m of B.mechs) {
    const A = m.ab, on = A.on > 0; w.u16(m.nid); w.u8(m.seat); w.pos([m.x, m.y, m.z]); w.i8(m.vx*2.5); w.i8(m.vz*2.5); w.ang(m.yaw); w.ang(m.tyaw); w.i8(m.pitch*190); w.u16(Math.max(1, m.hp/m.max*65535));
    const T = [m.fx.burn, m.fx.acid, m.slow, m.empT, m.rootT]; w.u16((m.air ? 1 : 0) | (m.prot > 0 ? 2 : 0) | (on ? 4 : 0) | T.reduce((a, t, i) => a | (t > 0 ? 8 << i : 0), 0) | (m.dome ? 256 : 0) | (m.leap ? 512 : 0) | (m.markT > 0 ? 1024 : 0));
    if (on) w.u8(A.on*25); for (const t of T) if (t > 0) w.u8(Math.max(1, t*50)); if (m.dome) w.u8(m.dome.hp/m.dome.max*255); if (m.markT > 0) w.u8(Math.max(1, m.markT*25));
    for (const g of m.w) if (g) w.u8((g.broken ? 128 : 0) | (g.rl > 0 ? 64 : 0) | clamp(gauge(g), 0, 1)*63);
  }
  w.u8(stats ? 1 : 0); if (stats) for (const p of B.pilots) { w.f32(p.st.dmg); w.f32(p.st.heal); w.u8(p.st.kills); w.u8(p.st.deaths); w.u8(p.st.caps); }
  w.u16(n); w.raw(evs);
}
/* 只給本人的部分 */
export function putOwn(w, tick, seq, age, m) {
  w.reset(); w.u8(DOWN.frame); w.u16(tick); w.u16(seq); w.u8(age); w.u16(m ? m.nid : 0); if (!m) return; w.u8(m.seat); const rush = m.ab.on > 0 && (m.ab.id === 'dash' || m.ab.id === 'blitz');
  for (const v of [m.x, m.y, m.z, m.vx, m.vy, m.vz, m.yaw, m.tyaw, m.pitch, m.ab.on, m.ab.cd]) w.f32(v); w.u8((m.air ? 1 : 0) | (m.leap ? 2 : 0) | (m.yank ? 4 : 0) | (rush ? 8 : 0)); if (m.yank) { w.f32(m.yank.x); w.f32(m.yank.z); w.f32(m.yank.t); } if (rush) { w.f32(m.dx); w.f32(m.dz); } w.u8(m.prot*50); w.u8(m.gE); w.u8(m.gR);
  for (const g of m.w) if (g) { w.u16(g.ammo); w.u16(g.rl*1000); w.u8(g.hp/g.maxHp*255); w.u8(g.fix*15); w.u8(g.cd > 0 && g.idle === 0 ? 1 : 0); }
}
/* guns(seat) 回傳那台機甲有裝武器的掛點清單，解封包需要它才知道後面有幾格 */
export function readFrame(b, guns) {
  const r = new Reader(b); if (r.u8() !== DOWN.frame) return null; const f = { tick: r.u16(), seq: r.u16(), age: r.u8(), own: null, pts: [], wait: [], tc: [], mechs: new Map(), st: null, ev: [] }, me = r.u16();
  if (me) { const o = f.own = { nid: me, seat: r.u8() }; for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'tyaw', 'pitch', 'on', 'cd']) o[k] = r.f32(); const g = r.u8(); o.air = !!(g & 1); o.leap = !!(g & 2); o.yank = g & 4 ? { x: r.f32(), z: r.f32(), t: r.f32() } : null; o.rush = g & 8 ? [r.f32(), r.f32()] : null; o.prot = r.u8()/50; o.gE = r.u8(); o.gR = r.u8(); o.w = guns(o.seat).map(slot => ({ slot, ammo: r.u16(), rl: r.u16()/1000, hp: r.u8()/255, fix: r.u8()/15, busy: !!r.u8() })); }
  f.tk = [r.u16()/100, r.u16()/100]; for (let n = r.u8(); n > 0; n--) { const prog = r.i8()/127, o = r.u8(); f.pts.push({ prog, own: (o & 3)-1, cnt: [o >> 2 & 3, o >> 4 & 3], claim: (o >> 6)-1, was: r.u8()-1, cd: r.u8()/8 }); } for (let i = 0; i < 6; i++) { f.wait.push(r.u8()/50); f.tc.push(r.u8()); }
  for (let n = r.u8(); n > 0; n--) {
    const id = r.u16(), seat = r.u8(), [x, y, z] = r.pos(), q = { seat, x, y, z, vx: r.i8()/2.5, vz: r.i8()/2.5, yaw: r.ang(), tyaw: r.ang(), pitch: r.i8()/190, hp: r.u16()/65535 }, g = r.u16(); q.air = !!(g & 1); q.prot = !!(g & 2); q.on = g & 4 ? r.u8()/25 : 0; for (const [i, k] of ['burn', 'acid', 'slow', 'emp', 'root'].entries()) q[k] = g & 8 << i ? r.u8()/50 : 0; q.dome = g & 256 ? r.u8()/255 : null; q.mark = g & 1024 ? r.u8()/25 : 0; q.leap = !!(g & 512);
    q.w = guns(seat).map(slot => { const v = r.u8(); return { slot, broken: !!(v & 128), rl: !!(v & 64), g: (v & 63)/63 }; }); f.mechs.set(id, q);
  }
  if (r.u8()) f.st = Array.from({ length: 6 }, () => ({ dmg: r.f32(), heal: r.f32(), kills: r.u8(), deaths: r.u8(), caps: r.u8() }));
  for (let n = r.u16(); n > 0; n--) { const tick = r.u16(), k = EV[r.u8()]; f.ev.push({ k, tick, ...GET[k](r) }); } return f;
}
