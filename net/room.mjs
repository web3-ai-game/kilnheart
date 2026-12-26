/* 配對與對戰房間。伺服器跑權威 Battle：客戶端只送「想做什麼」，傷害、命中、勝負、獎勵都在這裡算。
   斷線、分頁切到背景（超過 idle 秒沒有輸入）時由 AI 接手，輸入一恢復就還給玩家。 */
import crypto from 'node:crypto';
import { Battle, MODES, COL_BAY, tcEase } from '../js/battle.js';
import { makeBot, fillBot, easeOf, squadScore, think } from '../js/ai.js';
import { getMap, MAP_IDS } from '../js/maps.js';
import { MAXLV, total, rankOf, fireOf, leagueOf } from '../js/data.js';
import { passTier, paintOf } from '../js/shop.js';
import { rng, sub, dot, norm, hyp } from '../js/math.js';
import { HZ, EVERY, Writer, nidOf, seatOf, putEvent, putWorld, putOwn } from '../js/wire.js';
import * as S from '../js/save.js';
import { rnd } from './store.mjs';

const DT = 1/HZ, now = () => performance.now(), AFK = .25;
export const DEFAULTS = { wait: 12000, grace: 60000, ready: 20000, idle: 3000, pick: 20, time: null }, MODE_IDS = Object.keys(MODES);
/* 協定不認得的事件只記一次就略過，不拖垮房間；新事件要補進 wire.js 的 PUT / GET */
const odd = new Set(), skip = e => { if (odd.has(e.k)) return; odd.add(e.k); console.error('協定略過事件', e.k); };

class Sim extends Battle {
  deploy(p, i) { if (!nidOf(this.uid)) this.uid++; const m = super.deploy(p, i); if (m) { m.nid = nidOf(m.uid); m.seat = seatOf(p.idx, i); } return m; }
  boom(s, p, T, air) { super.boom(s, p, T, air); this.ev.at(-1).s = s; s.gone = true; }          // 事件補上是哪一發，客戶端才知道要收掉哪顆彈體
}

/* 一台的平均階數（機體與武器各半），AI 隊友與對手貼著真人的強度產生 */
const levelOf = sq => sq.reduce((a, m) => { const g = m.w.filter(Boolean); return a+(m.lv+(m.mk-1)*MAXLV+g.reduce((x, w) => x+(w.lv+(w.mk-1)*MAXLV)/g.length, 0))/2; }, 0)/sq.length;
/* 人數差不超過一，再挑兩邊平均火力與段位最接近的分法。f 是火力 */
export function split(L) {
  const n = L.length, a = n >> 1, avg = q => q.reduce((s, x) => s+x.r, 0)/q.length; let best = null, bd = Infinity;
  for (let k = 0; k < 1 << n; k++) { const A = L.filter((_, i) => k >> i & 1); if (A.length !== a) continue; const B = L.filter((_, i) => !(k >> i & 1)), lf = q => q.reduce((s, x) => s+Math.log(x.f || 1), 0)/q.length, d = (A.length ? Math.abs(avg(A)-avg(B))/RSPAN+Math.abs(lf(A)-lf(B))/FSPAN[1] : 0)+rnd()*.001; if (d < bd) { bd = d; best = [A, B]; } } return rnd() < .5 ? best : best.reverse();
}
/* 火力差的上限（取自然對數）：剛排隊只收 1.2 倍以內，等到底放寬到 1.55 倍，再久也不會更寬。段位差同步從 250 放寬到 700 */
export const FSPAN = [Math.log(1.2), Math.log(1.55)], RSPAN = 700;
export const apart = (a, b, k = 1) => { const f = Math.abs(Math.log((a.f || 1)/(b.f || 1)))/(FSPAN[0]+(FSPAN[1]-FSPAN[0])*k), r = Math.abs(a.r-b.r)/(250+(RSPAN-250)*k); return f > 1 || r > 1 ? Infinity : f+r*.6; };
/* 同一種模式（不拘的人哪邊都算）、火力與段位合得來的湊滿六人就開；沒湊滿的，最久的那位等到 wait 就帶著合得來的人先開，空位由同火力的 AI 補。
   回傳 { men, mode }，還不能開就回 null */
export function group(q, t, wait) {
  const wide = a => Math.min(1, Math.max(0, (t-a.at)/wait)), table = a => (a.mode ? [a.mode] : MODE_IDS).map(mode => ({ mode, L: q.filter(e => e !== a && (!e.mode || e.mode === mode) && apart(a, e, wide(a)) < Infinity), k: rnd() })).sort((x, y) => y.L.length-x.L.length || x.k-y.k)[0], sit = (a, { mode, L }) => ({ mode, men: [a, ...L.sort((x, y) => apart(a, x)-apart(a, y) || x.at-y.at).slice(0, 5)] });
  for (const a of q) { const T = table(a); if (T.L.length >= 5 || t-a.at >= wait) return sit(a, T); } return null;
}
/* 補位 AI。只有一邊有真人：隊友正常、敵隊照那邊真人的平均戰力與最寬鬆的係數放軟。
   兩邊都有真人：不放軟，兩邊各出幾位候選，挑出讓兩隊戰力總和最接近的組合 */
export function fill(r, T, names) {
  const ref = T.map(L => { if (!L.length) return null; const v = L.map(q => squadScore(q.squad)), m = v.reduce((a, b) => a+b, 0)/v.length, q = L[v.indexOf([...v].sort((a, b) => Math.abs(a-m)-Math.abs(b-m))[0])]; return { squad: q.squad, col: q.col, rank: q.r, lvl: Math.max(1, levelOf(q.squad)) }; }), need = T.map(L => 3-L.length), one = ref.findIndex(x => !x);
  if (one >= 0) { const o = ref[1-one], ease = Math.min(...T[1-one].map(q => easeOf(q.games, q.run, Math.max(1, levelOf(q.squad)), q.r))); return need.map((n, t) => Array.from({ length: n }, () => fillBot(r, t, { ...o, ease: t === one ? ease : 1 }, names))); }
  if (!need[0] && !need[1]) return [[], []]; const pool = [0, 1].flatMap(t => Array.from({ length: need[0]+need[1]+1 }, () => { const b = fillBot(r, t, { ...ref[t], ease: 1 }, names); return { b, v: squadScore(b.squad) }; })), sum = T.map(L => L.reduce((a, q) => a+squadScore(q.squad), 0));
  let best = null, bd = Infinity; const go = (i, A, B, a, b) => { if (A.length === need[0] && B.length === need[1]) { const d = Math.abs(a-b); if (d < bd) { bd = d; best = [A, B]; } return; } if (i >= pool.length) return; const p = pool[i]; if (A.length < need[0]) go(i+1, [...A, p.b], B, a+p.v, b); if (B.length < need[1]) go(i+1, A, [...B, p.b], a, b+p.v); go(i+1, A, B, a, b); }; go(0, [], [], ...sum);
  best.forEach((L, team) => L.forEach(b => { b.team = team; })); return best;
}
/* 中途離開或整場沒在操作：記一場戰敗，沒有獎勵。跟 main.js 的 leave() 同一套規則 */
const forfeit = s => { const was = { rank: rankOf(s.r), tier: passTier(s.pass.xp) }; s.games++; s.run = Math.min(0, s.run)-1; s.r = Math.max(0, s.r-16); return { g: 0, k: 0, p: 0, xp: 0, r: -16, gain: 0, was, rank: rankOf(s.r), tier: was.tier, tasks: S.taskState(s), afk: true }; };

export class Room {
  constructor(hub, L, mode = MODE_IDS[crypto.randomInt(MODE_IDS.length)]) {
    this.hub = hub; this.id = crypto.randomBytes(8).toString('hex'); this.tick = 0; this.go = false; this.dead = false; this.phase = hub.count++ % EVERY; this.ew = new Writer(4096); this.en = 0; this.ww = new Writer(4096); this.ow = new Writer(256); this.prev = new Map(); this.field = new Set(); this.fid = 0; this.mode = mode; this.mapId = MAP_IDS[crypto.randomInt(MAP_IDS.length)];
    const seed = crypto.randomInt(1e9), r = rng(seed), names = new Set(L.map(q => q.name)), rank = L.reduce((a, q) => a+q.r, 0)/L.length, lvl = Math.max(1, L.reduce((a, q) => a+levelOf(q.squad), 0)/L.length), T = split(L), bots = fill(r, T, names); this.seats = [];
    const P = [0, 1].flatMap(team => { const men = T[team].map(q => { const p = { name: q.name, team, ai: false, rank: q.r, squad: q.squad, col: q.col, tcK: tcEase(q.games), brain: makeBot(r, team, lvl, rank, new Set(), leagueOf(fireOf(q.squad))).brain, s: null }; this.seats.push(p.seat = { p, acc: q.acc, conn: null, ready: false, in: null, at: -1e9, seq: 0, age: 0, abi: false, rel: false, lock: 0, pick: 0, play: 0, on: false, out: false, timer: null, gain: Math.max(0, ...q.squad.map(e => total(e).gain || 0)) }); return p; }); return [...men, ...bots[team]]; });
    this.B = new Sim({ map: getMap(this.mapId), pilots: P, seed, mode }); if (hub.opt.time) this.B.left = hub.opt.time; for (const s of this.seats) { s.acc.room = this; this.attach(s.acc, s.acc.conn); } this.timer = setTimeout(() => this.begin(), hub.opt.ready); this.timer.unref();
  }
  seat(acc) { return this.seats.find(s => s.acc === acc && !s.out); }
  get online() { return !this.dead && this.seats.some(s => s.conn); }

  /* ---------- 進出 ---------- */
  attach(acc, conn) {
    const s = this.seat(acc); if (!s || !conn) return; clearTimeout(s.timer); s.conn = conn; s.p.live = true; s.seq = 0; s.age = 0; const B = this.B;
    conn.json({ ev: 'start', room: this.id, map: this.mapId, mode: this.mode, field: [...this.field].map(z => ({ id: z.fid, kind: z.k || 'wall', team: z.team, p: z.p || [z.x, z.y, z.z], t: z.t, r: z.r, a: z.a, c: z.c })), left: B.left+this.tick*DT, tick: this.tick, me: s.p.idx, resume: this.go, pilots: B.pilots.map(p => ({ name: p.name, team: p.team, ai: !!p.ai, rank: p.rank, squad: p.squad, col: p.col, colUsed: p.colUsed, used: [...p.used] })) }); this.hub.wake();
  }
  detach(acc) { const s = this.seat(acc); if (!s) return; s.conn = null; s.p.live = false; s.at = -1e9; clearTimeout(s.timer); s.timer = setTimeout(() => this.abandon(s), this.hub.opt.grace); s.timer.unref(); if (!this.go) this.check(); }
  ready(acc) { const s = this.seat(acc); if (s) { s.ready = true; this.check(); } }
  check() { if (!this.go && !this.dead && this.seats.every(s => s.ready || !s.conn)) this.begin(); }
  begin() { clearTimeout(this.timer); if (this.go || this.dead) return; this.go = true; this.hub.wake(); }
  /* 主動離開或斷線超過 grace：記一場戰敗，位子由 AI 打完 */
  abandon(s) {
    if (s.out || this.dead) return; clearTimeout(s.timer); s.out = true; s.conn = null; s.p.live = false; s.acc.room = null; if (this.seats.every(x => x.out)) this.close(); else if (!this.go) this.check();
    return this.hub.store.edit(s.acc, d => { forfeit(d.save); }).catch(e => console.error('存檔失敗', e.code || e.message));
  }
  close() { this.dead = true; clearTimeout(this.timer); for (const s of this.seats) { clearTimeout(s.timer); if (s.acc.room === this) s.acc.room = null; } this.hub.rooms.delete(this); }

  /* ---------- 輸入 ---------- */
  input(acc, i) { const s = this.seat(acc); if (!s) return; s.in = i; s.at = now(); s.seq = i.seq; s.age = 0; if (i.abi) s.abi = true; if (i.reload) s.rel = true; }
  deploy(acc, i) { const s = this.seat(acc), p = s?.p; if (!p || !this.go || p.wait > 0 || (i === COL_BAY ? !this.B.titan(p) || p.mech?.air : p.mech)) return; s.at = now(); this.B.deploy(p, i); }
  drive(s) {
    const B = this.B, p = s.p, m = p.mech, I = s.in; s.play++; if (!s.on) { s.on = true; if (m) { m.err = null; m.target = null; } }
    if (!m) { if (p.wait <= 0 && B.alive(p) && (s.pick += DT) > this.hub.opt.pick) B.deploy(p, B.mode === 'kill' ? [...p.used][0] ?? 0 : p.squad.some((_, i) => !p.used.has(i)) ? p.squad.findIndex((_, i) => !p.used.has(i)) : COL_BAY); return; } s.pick = 0;            // 一直不選機，替他派第一台，免得隊友少一個人
    m.lockAim = true; m.err = null; m.aim = I.aim; m.in.x = I.x; m.in.z = I.z; m.in.fire = I.fire; if (s.abi) m.in.abi = true; if (s.rel) m.in.reload = true; s.abi = s.rel = false; if (s.age < 255) s.age++;
    if (--s.lock <= 0 || (m.target?.nid || 0) !== I.target) { s.lock = 6; m.target = I.target ? this.lockable(m, I) : null; }
  }
  /* 鎖定由客戶端提出，這裡覆核：敵方、活著、沒隱形、在射程內、大致在瞄準方向上、看得到（曲射除外） */
  lockable(m, I) {
    const B = this.B, T = B.mechs.find(q => q.nid === I.target); if (!T || T.team === m.team || T.hp <= 0 || B.hidden(T) || !I.aim) return null; const W = m.w.filter(w => w && !w.broken), D = hyp(T.x-m.x, T.z-m.z); if (!W.length || D > Math.max(...W.map(w => B.range(m, w)))*1.15) return null;
    const c = B.center(m), a = Math.acos(Math.min(1, dot(norm(sub(I.aim, c)), norm(sub(B.center(T), c))))); if (a > .5+Math.atan((T.def.r+4)/Math.max(D, 1))) return null; return W.some(w => w.d.indirect) || B.sees(m, T) ? T : null;
  }

  /* ---------- 模擬 ---------- */
  step(t) {
    const B = this.B; if (!this.go || this.dead) return;
    for (const p of B.pilots) { const s = p.seat; if (s && s.conn && s.in && t-s.at < this.hub.opt.idle) this.drive(s); else { if (s?.on) { s.on = false; p.s = null; if (p.mech) p.mech.in = { x: 0, z: 0, fire: [], abi: false, reload: false }; } think(B, p, DT); } }
    B.step(DT); this.tick++; this.collect(); if (B.over) { this.frame(true); this.finish(); } else if (this.tick % EVERY === this.phase) this.frame(this.tick % 60 < EVERY);
  }
  collect() {
    const B = this.B, w = this.ew, put = e => { if (putEvent(w, this.tick, e)) this.en++; else skip(e); }, sync = this.tick % EVERY === this.phase; for (const e of B.ev) { if (e.c) e.i = B.points.indexOf(e.c); put(e); } B.ev.length = 0;
    // 用 id 認彈體：分裂彈的子彈是拿母彈複製的，記號會跟著被複製。巡航彈與剛彈跳的，客戶端算不出路徑，要送校正；追蹤彈會慢慢飄，每 0.4 秒校一次
    const live = new Map(); for (const s of B.shots) { live.set(s.id, s); const bn = s.bn || 0; if (!this.prev.has(s.id)) put({ k: 'shot', s }); else if (bn !== s.bs || s.home && (s.d.cruise ? sync : (this.tick+s.id) % 24 === 0)) put({ k: 'fix', s }); s.bs = bn; }
    for (const [id, s] of this.prev) if (!live.has(id) && !s.gone) put({ k: 'gone', s }); this.prev = live;       // 自然消失（射程用盡、分裂、變成地雷）的彈體沒有 boom，要另外通知
    const F = new Set([...B.zones, ...B.walls]); for (const z of F) if (!this.field.has(z)) { z.fid = this.fid = this.fid+1 & 65535; put({ k: 'field', z }); } for (const z of this.field) if (!F.has(z)) put({ k: 'unfield', z }); this.field = F;
  }
  frame(stats) {
    this.ww.reset(); putWorld(this.ww, this.B, this.ew.bytes(), this.en, stats); const all = this.ww.bytes(); this.ew.reset(); this.en = 0;
    for (const s of this.seats) if (s.conn) { putOwn(this.ow, this.tick, s.seq, s.age, s.p.mech?.hp > 0 ? s.p.mech : null); s.conn.send(Buffer.concat([this.ow.bytes(), all])); }
  }
  /* 結算在伺服器做；整場大多沒在操作的不發獎勵，擋掛機刷資源 */
  finish() {
    const { over } = this.B, t = Date.now(), L = this.seats.filter(s => !s.out); this.close(); for (const s of L) {
      const p = s.p, afk = s.play < this.tick*AFK; this.hub.store.edit(s.acc, d => afk ? forfeit(d.save) : S.settle(d.save, p.st, { win: over.win === p.team, draw: over.win < 0, gain: s.gain }, t))
        .then(r => { const e = { ev: 'end', room: this.id, over, r, save: s.acc.d.save }; if (s.acc.conn?.json(e)) return; s.acc.last = { t, e }; }).catch(e => { console.error('結算失敗', e.code || e.message); s.acc.conn?.json({ ev: 'end', room: this.id, over, error: 'store' }); });
    }
  }
}

export class Hub {
  constructor(store, opt = {}) { this.store = store; this.opt = { ...DEFAULTS, ...opt }; this.rooms = new Set(); this.q = []; this.count = 0; this.timer = null; this.qt = null; this.cost = []; this.steps = 0; for (const id of MAP_IDS) getMap(id); }
  /* ---------- 配對 ---------- */
  join(acc, conn, mode = null) {
    if (mode !== null && !MODE_IDS.includes(mode)) return { error: 'bad_mode' }; if (acc.room) return { error: 'in_match' }; if (this.q.some(e => e.acc === acc)) return { error: 'queued' }; const s = structuredClone(acc.d.save), squad = S.squad(s), col = S.titan(s); if (!squad.length) return { error: 'no_squad' }; for (const m of col ? [...squad, col] : squad) if (typeof m.paint !== 'string' || !paintOf(m.paint)) m.paint = 'primer';          // 塗裝字串會原樣傳給同場的人
    this.q.push({ acc, conn, name: s.name, r: s.r, games: s.games, run: s.run, mode, squad, col, f: fireOf(squad), at: now() }); this.qt ||= setInterval(() => this.match(), 250); this.tell(); return { wait: this.opt.wait };
  }
  cancel(acc) { const n = this.q.length; this.q = this.q.filter(e => e.acc !== acc); if (n !== this.q.length) this.tell(); return n !== this.q.length; }
  tell() { for (const e of this.q) e.conn.json({ ev: 'queue', mode: e.mode, fire: leagueOf(e.f), n: this.q.filter(x => x === e || (!x.mode || !e.mode || x.mode === e.mode) && apart(e, x) < Infinity).length, left: Math.max(0, Math.ceil((this.opt.wait-(now()-e.at))/1000)) }); }
  match() {
    for (let g; (g = group(this.q, now(), this.opt.wait));) { this.q = this.q.filter(e => !g.men.includes(e)); try { this.rooms.add(new Room(this, g.men, g.mode)); } catch (e) { console.error('開房失敗', e); for (const x of g.men) { x.acc.room = null; x.conn.json({ ev: 'end', error: 'room' }); } } }
    if (!this.q.length) { clearInterval(this.qt); this.qt = null; } else if ((this.beat = (this.beat || 0)+1) % 4 === 0) this.tell();
  }
  /* ---------- 迴圈：有人在線的房間才推進，全部沒人就整個停掉 ---------- */
  wake() { if (this.timer || !this.active().length) return; this.t0 = now(); this.done = 0; this.loop(); }
  active() { return [...this.rooms].filter(r => r.go && r.online); }
  loop() {
    const R = this.active(); if (!R.length) { this.timer = null; return; } const t = now(); let n = Math.floor((t-this.t0)*HZ/1000)-this.done; if (n > 6) { this.t0 += (n-6)*1000/HZ; n = 6; }      // 落後太多就放慢，不要越追越慢
    for (let i = 0; i < n; i++) { const a = now(); for (const r of R) try { r.step(a); } catch (e) { console.error('房間中止', e); for (const s of r.seats) if (!s.out) s.conn?.json({ ev: 'end', room: r.id, error: 'room' }); r.close(); } this.steps++; this.cost.push(now()-a); if (this.cost.length > 1800) this.cost.shift(); }
    this.done += n; this.timer = setTimeout(() => this.loop(), Math.max(1, this.t0+(this.done+1)*1000/HZ-now()));
  }
  stop() { clearTimeout(this.timer); clearInterval(this.qt); this.timer = this.qt = null; for (const r of [...this.rooms]) r.close(); this.q = []; }
}
