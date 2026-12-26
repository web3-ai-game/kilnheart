/* 連線客戶端。Net 管帳號、存檔動作與配對；NetBattle 是伺服器戰場的唯讀鏡像，對外長得跟 Battle 一樣，畫面層不用分辨。
   自己永遠是隊伍 0：伺服器分到隊伍 1 時，在這裡把兩隊對調，介面的敵我配色與比分不用改。 */
import { Battle, RULES, SALVO, DRONE, COL_BAY, DROP } from './battle.js';
import { ABILITIES, MECHS } from './data.js';
import { add, clamp, hyp, lerp, wrap, yawDir } from './math.js';
import { HZ, EVERY, UP, Writer, unseat, packInput, readFrame } from './wire.js';
import { dayOf } from './shop.js';
import { runAct } from './acts.js';
import * as S from './save.js';

const TOKEN = 'kilnheart.token', GOING = 'kilnheart.google', TK = 1000/HZ, GRAV = 24, clock = () => performance.now();
export const ERR = { bad_login: '帳號或密碼不對', bad_name: '帳號要 3 到 16 個字，可用中英文、數字、底線與連字號', bad_pass: '密碼至少 8 個字', taken: '這個帳號已經有人用了', slow: '嘗試太多次，稍後再試', busy: '伺服器忙碌中，稍後再試', bad_token: '登入已過期，請重新登入', no_squad: '出擊位的機甲還沒有武器', in_match: '上一場還沒結束', queued: '已經在配對中', bad_mode: '沒有這個模式', offline: '連不上伺服器', claimed: '這個帳號已經帶過存檔', bad_save: '本機存檔讀不懂，沒有帶上去', server: '伺服器出錯，稍後再試', kicked: '這個帳號在別處登入了', bad_google: 'Google 登入沒有成功，請再試一次', google_down: '暫時連不上 Google，稍後再試', google_off: 'Google 登入沒有開放', linked: '這個 Google 帳號已經綁在另一個帳號上', has_google: '這個帳號已經綁定 Google 了' };
export const errText = e => (ERR[e?.code || e] || ERR.server)+(e?.retry > 1 ? `（${e.retry} 秒後）` : '');
const fail = (code, retry) => Object.assign(new Error(code), { code, retry });
/* 本機開發連 8091；上線由反向代理把同網域的 /net 轉過去 */
export const defaultUrl = (l = globalThis.location) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(l.hostname) ? `ws://${l.hostname}:8091/` : `${l.protocol === 'https:' ? 'wss' : 'ws'}://${l.host}/net`;

/* 事件：save(存檔) done({done,season}) queue({n,left}) start(開戰資料) end(結算) drop up kick error(code) */
export class Net {
  constructor({ url, get, set, storage = globalThis.localStorage, WS = globalThis.WebSocket } = {}) { this.url = url; this.get = get; this.set = set; this.storage = storage; this.WS = WS; this.h = {}; this.wait = new Map(); this.id = 0; this.in = false; this.skew = 0; this.frames = []; this.match = null; this.ws = null; this.name = null; this.lastTick = 0;
    /* 同一瀏覽器的另一個分頁被踢下線時會清掉共用的憑證，還在線的這頁把自己的補回去 */
    globalThis.document && addEventListener('storage', e => { if (e.key === TOKEN && !e.newValue && this.in && this.mem) this.token = this.mem; });
  }
  on(k, f) { (this.h[k] ||= new Set()).add(f); return () => this.h[k].delete(f); }
  emit(k, v) { for (const f of this.h[k] || []) f(v); }
  now() { return Date.now()+(this.in ? this.skew : 0); }
  get token() { try { return this.storage?.getItem(TOKEN) || null; } catch { return null; } }
  set token(t) { try { if (t) this.storage?.setItem(TOKEN, t); else this.storage?.removeItem(TOKEN); } catch { /* 無痕模式存不了，這次登入仍有效 */ } this.mem = t; }

  /* ---------- 連線 ---------- */
  connect() {
    if (this.ws?.readyState === 1) return Promise.resolve(); return this.opening ||= new Promise((ok, no) => {
      let w; try { w = new this.WS(this.url || defaultUrl()); } catch { no(fail('offline')); return; } w.binaryType = 'arraybuffer'; this.ws = w; const t = setTimeout(() => w.close(), 8000); let up = false; w.onopen = () => { up = true; clearTimeout(t); ok(); }; w.onerror = () => {};
      w.onmessage = e => { if (this.ws !== w) return; if (typeof e.data === 'string') this.text(JSON.parse(e.data)); else this.frame(new Uint8Array(e.data)); };
      w.onclose = e => { clearTimeout(t); if (!up) no(fail('offline')); if (this.ws !== w) return; this.ws = null; for (const q of this.wait.values()) q.no(fail('offline')); this.wait.clear(); if (up) this.lost(e.code); };
    }).finally(() => { this.opening = null; });
  }
  async call(m, a) { await this.connect(); return new Promise((ok, no) => { const i = ++this.id, t = setTimeout(() => { this.wait.delete(i); no(fail('offline')); }, 15000), end = f => v => { clearTimeout(t); f(v); }; this.wait.set(i, { ok: end(ok), no: end(no) }); try { this.ws.send(JSON.stringify({ i, m, a })); } catch { this.wait.delete(i); end(no)(fail('offline')); } }); }
  raw(b) { if (this.ws?.readyState === 1) this.ws.send(b); }
  text(d) {
    if (d.i) { const q = this.wait.get(d.i); if (!q) return; this.wait.delete(d.i); if (d.err) q.no(fail(d.err, d.retry)); else q.ok(d.r); return; }
    if (d.ev === 'start') { this.frames = []; if (this.match?.room === d.room) { this.match.resync(d); this.call('ready').catch(() => {}); } else this.emit('start', d); return; }
    if (d.ev === 'end') { if (d.save) this.apply(d.save); if (this.match && (this.match.room === d.room || !d.room)) this.match.ended(d); this.emit('end', d); return; } this.emit(d.ev, d);
  }
  /* 戰場還在載入時先存著，NetBattle 一建立就補播 */
  frame(b) { if (this.match) this.match.feed(b); else if (this.frames.length < 4000) this.frames.push(b); }
  /* 掉線：登入中就自動重連，最多試 90 秒；被別處登入踢掉則不搶回來 */
  async lost(code) {
    if (code === 4001) { this.in = false; this.token = null; this.emit('kick'); return; } if (!this.in || this.retrying) return; this.retrying = true; this.emit('drop'); const end = clock()+90000;
    for (let d = 300; this.in && clock() < end; d = Math.min(5000, d*2)) { await new Promise(r => setTimeout(r, d)); try { const r = await this.call('resume', { token: this.token || this.mem }); this.retrying = false; this.enter(r); this.emit('up'); if (this.match && !r.match) setTimeout(() => this.match?.result || this.match?.ended({ error: 'gone' }), 800); return; } catch (e) { if (e.code === 'bad_token') break; } }
    this.retrying = false; this.in = false; this.match?.ended({ error: 'offline' }); this.emit('error', 'offline');
  }

  /* ---------- 帳號 ---------- */
  enter(r) { this.in = true; this.skew = r.now-Date.now(); this.name = r.name; if (r.token) this.token = r.token; this.canClaim = r.claim; this.google = r.google || 0; this.apply(r.save); return r; }
  apply(s) { this.set?.(s); this.emit('save', s); }
  async register(name, pass) { return this.enter(await this.call('register', { name, pass })); }
  async login(name, pass) { return this.enter(await this.call('login', { name, pass })); }
  /* ---------- Google ----------
     整頁跳去 Google 再跳回來，不載入 Google 的程式，只要 openid（拿不到 email）。state 存在這台裝置，回來要對得上，別人塞過來的網址不算數 */
  async googleUrl(link = false, back = globalThis.location.origin+'/') {
    const r = await this.call(link ? 'gbind' : 'gstart'), state = Array.from(crypto.getRandomValues(new Uint8Array(18)), x => x.toString(16).padStart(2, '0')).join(''); this.storage.setItem(GOING, JSON.stringify({ state, link, t: Date.now() }));
    return 'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({ client_id: r.id, redirect_uri: back, response_type: 'id_token', scope: 'openid', nonce: r.nonce, state, prompt: 'select_account' });
  }
  /* 開機時叫一次，hash 是網址 # 後面那段。不是從 Google 回來就回傳 null */
  googleBack(hash) {
    const q = new URLSearchParams(String(hash || '').replace(/^#/, '')); if (!q.has('state') || !q.has('id_token') && !q.has('error')) return null; let m = null; try { m = JSON.parse(this.storage.getItem(GOING)); this.storage.removeItem(GOING); } catch { /* 沒有出發紀錄，當成不符 */ }
    if (!m || m.state !== q.get('state') || !(Date.now()-m.t < 6e5)) return { error: 'bad_google' }; return q.has('id_token') ? { token: q.get('id_token'), link: !!m.link } : { error: q.get('error') === 'access_denied' ? 'cancel' : 'bad_google' };
  }
  /* 已綁過就登入；第一次回傳 { ticket }，取好名字再叫 googleName */
  async googleLogin(token) { const r = await this.call('google', { token }); return r.ticket ? r : this.enter(r); }
  async googleName(ticket, name) { return this.enter(await this.call('gname', { ticket, name })); }
  async googleLink(token) { await this.call('glink', { token }); this.google = 2; }
  /* 開機時叫一次：有記住的登入就接回去。回傳 null 表示沒登入 */
  async resume() { const token = this.token; if (!token) return null; this.mem = token; try { return this.enter(await this.call('resume', { token })); } catch (e) { if (e.code === 'bad_token') this.token = null; else this.emit('error', e.code); return null; } }
  async logout() { try { await this.call('logout'); } catch { /* 連不上也照樣登出本機 */ } this.in = false; this.token = null; this.match = null; this.ws?.close(); this.ws = null; this.apply(S.load(this.storage)); }
  async me() { return this.enter(await this.call('me')); }
  /* 第一次登入（canClaim 為 true）可把本機存檔帶上來；傳 null 表示不帶、從頭開始 */
  async claim(save) { const r = await this.call('claim', { save }); this.canClaim = false; this.apply(r.save); return r.save; }

  /* ---------- 存檔動作 ----------
     單機與登入共用：成功回傳 save.js 的回傳值，失敗回傳 false，不丟例外。存檔更新一律經過 set() */
  async act(n, ...a) {
    if (!this.in) { const s = structuredClone(this.get()), o = runAct(s, n, a, Date.now(), Math.random); if (o.error) return false; S.persist(s, this.storage); this.apply(s); if (o.tick) this.emit('done', o.tick); return o.r; }
    if (n === 'buyBuild') a = [a[0], { ...a[1], w: Array.from(a[1]?.w || [], x => x === undefined ? '' : x), wing: a[1]?.wing === undefined ? '' : a[1].wing }]; try { const o = await this.call('act', { n, a }); this.apply(o.save); if (o.tick) this.emit('done', o.tick); return o.r; } catch (e) { this.emit('error', e.code); return false; }
  }
  /* 每秒叫一次。登入時只有工坊到期或換日才會真的問伺服器 */
  async tick() { const s = this.get(), t = this.now(); if (this.in && !(s.jobs.some(j => j.end <= t) || dayOf(t) > s.daily.day)) return; if (this.in) { if (t-this.lastTick < 5000) return; this.lastTick = t; } await this.act('tick'); }
  /* 登入時存檔在伺服器，不寫回本機那份 */
  persist(s) { return this.in ? true : S.persist(s, this.storage); }

  /* mode：'beacon' | 'kill' | null（不拘） */
  queue(mode = null) { return this.call('queue', { mode }); } cancel() { return this.call('cancel'); } ready() { return this.call('ready'); }
  async leave() { const r = await this.call('leave'); this.match = null; if (r.save) this.apply(r.save); return r; }
}

/* 自己的機甲用的移動預測：直接跑 battle.js 的 stepMech，但拿掉武器與敵人，只剩走路、轉身與位移技能。
   會影響走位的技能（FEEL）按下當幀就在本機啟動，跟伺服器用同一個輸入序號，所以重播後對得上；其餘技能等伺服器 */
const GHOST = Object.assign(Object.create(Battle.prototype), { mechs: [], rally: [false, false], emit() {}, foes: () => [], rnd: () => .5, stepAbi() {}, endAbi(m, A) { A.on = 0; } }), FEEL = new Set(['dash', 'blitz', 'leap', 'hover', 'blink', 'phase', 'siege', 'overwatch']);
const VIRT = { 6: { id: 'drone', d: DRONE, slot: -1, n: 0 }, 7: { id: 'salvo', d: SALVO, slot: -1, n: 0 } }, FALL = 170;
const newer = (a, b) => ((a-b) & 65535) > 0 && ((a-b) & 65535) < 32768;

export class NetBattle extends Battle {
  /* start 是 Net 的 start 事件內容。onmech(m)：自己的機甲真正出場時呼叫 */
  constructor({ net, start, map, onmech, clock: now = clock }) {
    const flip = start.pilots[start.me].team; super({ map, mode: start.mode, pilots: start.pilots.map((p, i) => ({ name: p.name, team: p.team ^ flip, ai: p.ai, human: i === start.me, rank: p.rank, squad: p.squad, col: p.col, brain: p.ai ? { chat: {} } : null })) });
    this.online = true; this.clock = now; this.net = net; this.room = start.room; this.flip = flip; this.me = this.pilots[start.me]; this.onmech = onmech; this.total = start.left; this.left = start.left; this.byId = new Map(); this.q = []; this.A = null; this.rt = null; this.offs = []; this.delay = 6; this.newest = -1; this.P = null; this.pend = []; this.cs = 0; this.acc = 0; this.off = [0, 0, 0]; this.latch = { abi: false, rel: false }; this.w = new Writer(32); this.solid = new Map(); this.near = []; this.result = null; this.bytes = 0; this.ghost = Object.assign(Object.create(GHOST), { map: Object.create(map) }); this.plant(start.field, start.tick);
    start.pilots.forEach((p, i) => { for (const b of p.used) this.pilots[i].used.add(b); this.pilots[i].colUsed = !!p.colUsed; }); net.match = this; for (const b of net.frames) this.feed(b); net.frames = []; net.call('ready').catch(() => {});
  }
  close() { if (this.net.match === this) this.net.match = null; }
  ended(d) { if (this.result) return; this.result = d; if (d.error && !this.over) { this.over = { win: -1, why: 'time' }; this.aborted = d.error; } }
  /* 重連：錯過的事件不補，直接對齊到伺服器現在的樣子 */
  resync(d) { this.q = []; this.rt = null; this.A = null; this.offs = []; this.newest = -1; this.shots = []; this.pend = []; this.plant(d.field, d.tick); d.pilots.forEach((p, i) => { const u = this.pilots[i].used; u.clear(); for (const b of p.used) u.add(b); this.pilots[i].colUsed = !!p.colUsed; }); }

  /* ---------- 場上物件：地雷、重力井、能量牆 ---------- */
  plant(L, tick) { this.solid.clear(); this.fence(); for (const w of this.walls) this.map.obs.splice(this.map.obs.indexOf(w.o), 1); this.walls = []; this.zones = []; for (const z of L) { if (z.kind !== 'mine') this.solid.set(z.id, z); this.grow(z, tick); } this.fence(); }
  /* 畫面比伺服器晚約 100 毫秒，走位預測卻走在最前面，所以牆有兩份：這份一收到就生效，給預測用 */
  fence() { this.ghost.map.obs = [...Object.getPrototypeOf(this.ghost.map).obs, ...[...this.solid.values()].filter(z => z.kind === 'wall').map(z => this.slab(z))]; }
  slab(z) { const [x, y, q] = z.p; return { x, z: q, y0: y-3, y1: y+10, hw: 7, hd: .5, c: Math.cos(z.a), s: Math.sin(z.a), rad: 7.1 }; }
  grow(z, tick) {
    const base = { id: z.id, t: z.t, end: tick+z.t*HZ, team: z.team ^ this.flip }; this.wither(z.id); if (z.kind !== 'wall') { this.zones.push({ ...base, k: z.kind, p: z.p, r: z.r, c: z.c }); return; }
    const o = this.slab(z); this.map.obs.push(o); this.walls.push({ ...base, x: o.x, y: z.p[1], z: o.z, a: z.a, w: 14, h: 10, o });
  }
  wither(id) { this.zones = this.zones.filter(z => z.id !== id); this.walls = this.walls.filter(w => w.id !== id || (this.map.obs.splice(this.map.obs.indexOf(w.o), 1), false)); }
  /* 浮游砲只是裝飾：位置照 battle.js 的公式跟著機甲飄，開火方向由 ray 事件帶進來 */
  hover(dt) {
    const D = this.drones, L = []; for (const m of this.mechs) if (this.on(m, 'drone')) for (const s of [-1, 1]) { const q = D.find(d => d.m === m && d.s === s) || { p: [m.x, m.y+m.def.h+2, m.z], s, m, team: m.team, dir: yawDir(m.tyaw) }, c = Math.cos(m.tyaw), n = Math.sin(m.tyaw), w = [m.x+s*3.4*c, m.y+m.def.h+2.2+Math.sin(this.t*2+s)*.4, m.z-s*3.4*n], k = Math.min(1, dt*5); q.p = q.p.map((v, i) => v+(w[i]-v)*k); L.push(q); } this.drones = L;
  }

  /* ---------- 收封包 ---------- */
  guns(seat) { const [i, b] = unseat(seat); return this.bay(this.pilots[i], b).w.map((w, k) => w ? k : -1).filter(k => k >= 0); }
  feed(b) {
    this.bytes += b.length; const f = readFrame(b, n => this.guns(n)); if (!f || f.tick <= this.newest) return; this.newest = f.tick; f.i = 0; this.q.push(f); const t = this.clock(); this.offs.push([t, t-f.tick*TK]); while (this.offs[0][0] < t-3000) this.offs.shift(); let wall = false; for (const e of f.ev) if (e.k === 'field' && e.kind !== 'mine') { this.solid.set(e.id, e); wall = true; } else if (e.k === 'unfield' && this.solid.delete(e.id)) wall = true; if (wall) this.fence(); this.reconcile(f);
  }
  /* 以伺服器位置為準，重播還沒被確認的輸入；和畫面上的差距慢慢收，不瞬移 */
  reconcile(f) {
    const o = f.own; if (!o) { this.P = null; return; } let P = this.P; const old = P && P.nid === o.nid ? [P.x+this.off[0], P.y+this.off[1], P.z+this.off[2]] : null, r = f.mechs.get(o.nid);
    if (!old) { const [i, b] = unseat(o.seat), T = new Battle({ map: this.map, pilots: [0, 0, 0].map((_, k) => ({ team: 0, squad: [this.bay(this.pilots[i], b)], k })) }), m = T.deploy(T.pilots[0], 0); P = this.P = Object.assign(m, { nid: o.nid, w: [], hp: m.max, hist: null }); this.off = [0, 0, 0]; }
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'tyaw', 'pitch', 'air', 'leap']) P[k] = o[k]; P.ab.on = o.on; P.ab.cd = o.cd; P.rootT = r?.root || 0; P.slow = r?.slow || 0; P.empT = r?.emp || 0; P.prot = o.prot; this.near = [...f.mechs].filter(([n]) => n !== o.nid).map(([, q]) => { const [i, b] = unseat(q.seat); return { x: q.x, y: q.y, z: q.z, vx: q.vx/HZ, vz: q.vz/HZ, r: MECHS[this.bay(this.pilots[i], b).id].r }; }); P.yank = o.yank && { ...o.yank }; if (o.rush) [P.dx, P.dz] = o.rush;
    const ack = (f.seq+f.age-1) & 65535; this.ghost.t = f.tick/HZ; if (!f.age) this.pend = []; while (this.pend.length && !newer(this.pend[0].seq, ack)) this.pend.shift(); if (this.pend.length > 45) this.pend.splice(0, this.pend.length-45); for (const i of this.pend) this.walk(P, i);
    if (old) { const e = [old[0]-P.x, old[1]-P.y, old[2]-P.z]; this.off = hyp(...e) < 6 ? e : [0, 0, 0]; }
  }
  walk(P, i) { this.ghost.t += 1/HZ; P.in.x = i.x; P.in.z = i.z; P.in.abi = i.abi && FEEL.has(P.ab.id); P.in.reload = false; P.aim = i.aim; P.rootT = Math.max(0, P.rootT-1/HZ); P.slow = Math.max(0, P.slow-1/HZ); P.empT = Math.max(0, P.empT-1/HZ); this.ghost.stepMech(P, 1/HZ); this.shove(P); this.ghost.settle(P, 1/HZ); }
  /* 跟別台互推、被重力井拉：規則同 battle.js。別台用最近一張快照的位置與速度往前推算 */
  shove(P) {
    for (const q of this.near) { q.x += q.vx; q.z += q.vz; const dx = q.x-P.x, dz = q.z-P.z, l = hyp(dx, dz) || .01, r = P.def.r+q.r; if (l < r && Math.abs(P.y-q.y) < 5) { const k = Math.min((r-l)/2, P.air ? 26/HZ : 9)/l; P.x -= dx*k; P.z -= dz*k; q.x += dx*k; q.z += dz*k; } }
    if (P.prot > 0 || this.on(P, 'phase') || this.on(P, 'siege')) return; for (const z of this.solid.values()) if (z.kind === 'pull' && z.team ^ this.flip) { const dx = z.p[0]-P.x, dz = z.p[2]-P.z, l = hyp(dx, dz); if (l > z.r+P.def.r || l <= 1.5 || Math.abs(P.y-z.p[1]) > 9) continue; const v = Math.min(l, 9.5/HZ); [P.x, P.z] = this.ghost.map.push(P.x+dx/l*v, P.y, P.z+dz/l*v, P.def.r); }
  }

  /* ---------- 送輸入 ---------- */
  /* 沒傳 input 就直接讀 me.mech 的 in / aim / target，main.js 的 control() 不用改 */
  send(input) {
    const m = this.me.mech, I = input || (m && { x: m.in.x, z: m.in.z, fire: m.in.fire, abi: m.in.abi, reload: m.in.reload, aim: m.aim, target: m.target }) || {}; if (!input && m) m.in.abi = m.in.reload = false; this.latch.abi ||= !!I.abi; this.latch.rel ||= !!I.reload; this.cs = (this.cs+1) & 65535;
    let x = I.x || 0, z = I.z || 0; const l = hyp(x, z); if (l > 1) { x /= l; z /= l; } const due = this.cs % (m || this.P ? 2 : 12) === 0, i = { seq: this.cs, x, z, aim: I.aim ? [...I.aim] : null, abi: due && this.latch.abi };      // 技能算在「送出的那一步」，跟伺服器收到的序號一致
    if (this.P) { this.pend.push(i); if (this.pend.length > 120) this.pend.shift(); this.walk(this.P, i); }
    if (due) { this.net.raw(packInput(this.w, this.cs, { ...i, fire: I.fire, reload: this.latch.rel, target: I.target?.nid || 0 })); this.latch.abi = this.latch.rel = false; }
  }
  /* 選機甲出戰。真正出場以伺服器為準，所以這裡一律回傳 null，之後會呼叫 onmech */
  deploy(p, i) { if (p === this.me && (i === COL_BAY ? this.titan(p) : !p.mech && p.squad[i] && (this.mode === 'kill' || !p.used.has(i)))) this.net.raw(new Uint8Array([UP.deploy, i])); return null; }

  /* ---------- 每幀 ---------- */
  step(dt) { this.tick(dt); }
  tick(dt, input) {
    for (const p of this.pilots) if (p.mech && p.mech.hp <= 0) p.mech = null; if (!this.over) { this.acc += dt; while (this.acc >= 1/HZ-1e-6) { this.acc -= 1/HZ; this.send(input); if (input) input = { ...input, abi: false, reload: false }; } } const k = Math.exp(-10*dt); this.off = this.off.map(v => v*k);
    if (!this.advance(dt)) { this.pose(dt); return; } const rt = this.rt;
    while (this.q.length && this.q[0].tick <= rt) { const f = this.q[0]; this.play(f, rt); this.state(f); this.A = this.q.shift(); } if (this.q.length) this.play(this.q[0], rt);
    this.t = rt/HZ; this.left = this.total-this.t; for (const z of [...this.zones, ...this.walls]) z.t = Math.max(0, (z.end-rt)/HZ); for (const m of this.mechs) if (m.wing) { m.wing.cd = Math.max(0, m.wing.cd-dt); if (m.ws) m.ws.t -= dt; } for (const m of this.mechs) m.boost = Math.max(0, m.boost-dt); this.fly(rt); this.pose(dt); this.hover(dt);
  }
  /* 播放時鐘：落後伺服器約 100 毫秒，網路抖就多留一點；快慢微調，不倒退 */
  advance(dt) {
    if (this.newest < 0 || !this.offs.length) return false; let lo = Infinity, hi = -Infinity; for (const [, o] of this.offs) { lo = Math.min(lo, o); hi = Math.max(hi, o); } const want = clamp(EVERY+(hi-lo)/TK, 6, 18); this.delay += (want-this.delay)*Math.min(1, dt*2); const goal = (this.clock()-lo)/TK-this.delay;
    if (this.rt === null) { this.rt = Math.min(this.newest, Math.max(this.q[0]?.tick ?? 0, goal)); return true; } const e = goal-this.rt-dt*HZ; this.rt = Math.max(this.rt, Math.min(this.newest, Math.abs(e) > 30 ? goal : this.rt+dt*HZ+e*Math.min(1, dt*3))); return true;
  }
  make(nid, seat) {
    let m = this.byId.get(nid); if (m?.hp > 0) return m; const [i, b] = unseat(seat), p = this.pilots[i], n = this.ev.length, o = this.over; if (p.mech) { p.mech.hp = 0; this.mechs = this.mechs.filter(q => q !== p.mech); p.mech = null; } p.used.delete(b); this.over = null; if (b === COL_BAY) { p.colUsed = false; p.tc = 1; } m = super.deploy(p, b); this.over = o; this.ev.length = n; m.uid = m.nid = nid; this.byId.set(nid, m); return m;
  }
  /* 快照裡的離散狀態：血量、狀態倒數、武器、信標、比分 */
  state(f) {
    const own = f.own; for (const [nid, q] of f.mechs) {
      const isNew = !this.byId.has(nid), m = this.make(nid, q.seat); m.hp = Math.min(m.max, q.hp*m.max); m.air = q.air; m.leap = q.leap; if (!q.leap) m.drop = false; /* 落地由伺服器判定；不清掉的話鏡頭會卡在降臨仰拍 */ m.prot = q.prot ? Math.max(.1, own?.nid === nid ? own.prot : 0) : 0; m.fx.burn = q.burn; m.fx.acid = q.acid; m.slow = q.slow; m.empT = q.emp; m.rootT = q.root; m.markT = q.mark; m.ab.on = q.on;
      if (q.dome === null) m.dome = null; else { m.dome ||= { hp: 0, max: m.max*.5, r: 12 }; m.dome.hp = q.dome*m.dome.max; } for (const g of q.w) { const w = m.w[g.slot], d = w.d; w.broken = g.broken; w.rl = g.rl ? w.rl || .1 : 0; w.chg = d.charge ? g.g*d.charge : 0; w.spin = d.spin ? g.g*d.spin : 0; w.heat = d.ramp ? g.g : 0; }
      if (own?.nid === nid) { m.ab.cd = own.cd; m.gE = own.gE; m.gR = own.gR; for (const g of own.w) { const w = m.w[g.slot]; w.ammo = g.ammo; w.rl = g.rl; w.hp = g.hp*w.maxHp; w.fix = g.fix; w.cd = g.busy ? .05 : 0; w.idle = g.busy ? 0 : 1; } } if (isNew) { this.put(m, q); if (m.p === this.me) this.onmech?.(m); }
    }
    if (this.mechs.some(m => !f.mechs.has(m.nid))) this.mechs = this.mechs.filter(m => f.mechs.has(m.nid) || (m.hp = 0));
    const F = this.flip, turn = t => t < 0 ? -1 : 1-t; this.tk = F ? [f.tk[1], f.tk[0]] : f.tk; f.pts.forEach((c, i) => Object.assign(this.points[i], F ? { prog: -c.prog, own: turn(c.own), was: turn(c.was), claim: turn(c.claim), cd: c.cd, cnt: [c.cnt[1], c.cnt[0]] } : c)); this.pilots.forEach((p, i) => { p.wait = f.wait[i]; if (f.tc[i] === 255) p.colUsed = true; else { p.colUsed = false; p.tc = f.tc[i]/250; } if (f.st) Object.assign(p.st, f.st[i]); }); this.rally = [0, 1].map(t => this.mechs.some(m => m.team === t && this.on(m, 'rally')));
  }
  put(m, q) { m.x = q.x; m.y = q.y; m.z = q.z; m.vx = q.vx; m.vz = q.vz; m.yaw = q.yaw; m.tyaw = q.tyaw; m.pitch = q.pitch; }
  /* 位置：別人用兩張快照內插，自己用預測 */
  pose(dt) {
    const A = this.A, B = this.q[0], k = A && B ? clamp((this.rt-A.tick)/(B.tick-A.tick), 0, 1) : 0; for (const m of this.mechs) {
      m.hit = Math.max(0, m.hit-dt*4); const P = this.P; if (m.p === this.me && P?.nid === m.nid) { m.x = P.x+this.off[0]; m.y = P.y+this.off[1]; m.z = P.z+this.off[2]; m.vx = P.vx; m.vy = P.vy; m.vz = P.vz; m.yaw = P.yaw; m.tyaw = P.tyaw; m.pitch = P.pitch; m.air = P.air; continue; }
      const a = A?.mechs.get(m.nid), b = B?.mechs.get(m.nid); if (a && b && hyp(b.x-a.x, b.z-a.z) > 1.9*(B.tick-A.tick)) this.put(m, k < .5 ? a : b); /* 閃現、回溯：直接換位，不要滑過去 */ else if (a && b) { const L = c => lerp(a[c], b[c], k), R = c => wrap(a[c]+wrap(b[c]-a[c])*k); m.x = L('x'); m.y = L('y'); m.z = L('z'); m.vx = L('vx'); m.vz = L('vz'); m.yaw = R('yaw'); m.tyaw = R('tyaw'); m.pitch = L('pitch'); } else if (a || b) this.put(m, a || b);
    }
  }
  /* 彈體照同一條公式飛：整 tick 推進，剩下的零頭只用來畫。err 是伺服器校正造成的落差，很快收掉 */
  fly(rt) { const n = Math.floor(rt), d = 1/HZ; for (const s of this.shots) { this.run(s, n); const f = Math.max(0, rt-s.t)*d, k = Math.exp(-14*Math.max(0, rt-s.et)*d); s.p = add(s.q, s.v, f).map((x, i) => x+s.err[i]*k); } }
  run(s, n) {
    const d = 1/HZ; while (s.t < n) {
      s.t++; s.age += d; const D = s.drop; if (D) { D.t -= d; if (s.rise > 0) { s.rise -= d; s.v[1] += 70*d; s.q = add(s.q, s.v, d); } else { s.v = [0, -FALL, 0]; s.q = [D.x, D.y+FALL*Math.max(D.t, 0)+(D.t > .9 ? 400 : 0), D.z]; } continue; }
      if (s.g) s.v[1] -= s.g*d; if (s.home && !s.d.cruise && s.home.hp > 0 && !this.hidden(s.home) && s.age > .18) this.steer(s, d); s.q = add(s.q, s.v, d);
    }
  }
  steer(s, d) { const c = this.center(s.home), v = [c[0]-s.q[0], c[1]-s.q[1], c[2]-s.q[2]], l = hyp(...v) || 1, V = hyp(...s.v) || 1, k = Math.min(1, d*3.4), u = s.v.map((x, i) => x/V+(v[i]/l-x/V)*k), z = hyp(...u) || 1; s.v = u.map(x => x/z*s.d.spd); }

  /* ---------- 事件補播 ---------- */
  play(f, rt) { while (f.i < f.ev.length && f.ev[f.i].tick <= rt) this.event(f.ev[f.i++], f); }
  event(e, f) {
    const T = t => t ^ this.flip, m = e.m === undefined ? null : e.k === 'deploy' ? this.make(e.m, e.seat) : this.byId.get(e.m), by = e.by === undefined ? null : this.byId.get(e.by); if (e.m !== undefined && !m || e.by !== undefined && !by) return;      // 中途加入時，主人早已陣亡的事件沒有對象可播
    const w = e.slot === undefined ? null : VIRT[e.slot] || m.w[e.slot], out = o => this.ev.push({ k: e.k, ...o }), hits = () => e.hits.map(n => this.byId.get(n)).filter(Boolean);
    switch (e.k) {
      case 'deploy': { const q = f.mechs.get(e.m); if (q) this.put(m, q); m.prot = 3; out({ m }); if (m.p === this.me) this.onmech?.(m); break; }
      case 'recall': m.hp = 0; this.mechs = this.mechs.filter(q => q !== m); m.p.used.delete(m.bay); if (m.p.mech === m) m.p.mech = null; out({ m }); break; case 'ready': out({ p: this.pilots[e.i] }); break;
      case 'fire': w.n++; out({ m, w, o: this.mount(m, e.slot, 2.4), dir: e.dir }); break;
      case 'shot': this.shots.push({ id: e.id, w, d: w.d, m, team: m.team, p: e.p, q: e.p, v: e.v, g: w.d.mode === 'mortar' ? GRAV : 0, home: this.byId.get(e.home) || null, age: 1/HZ, t: e.tick, drop: e.drop || null, rise: e.rise || 0, err: [0, 0, 0], et: e.tick }); break;
      case 'fix': { const s = this.shots.find(q => q.id === e.id); if (!s) break; this.run(s, e.tick); const o = s.q.map((x, i) => x+s.err[i]*Math.exp(-14*Math.max(0, e.tick-s.et)/HZ)); s.err = o.map((x, i) => x-e.p[i]); s.et = s.t = e.tick; s.q = e.p; s.v = e.v; break; }
      case 'field': this.grow(e, e.tick); break; case 'unfield': this.wither(e.id); break;
      case 'gone': this.shots = this.shots.filter(s => s.id !== e.id); break;
      case 'boom': this.shots = this.shots.filter(s => s.id !== e.id); out({ p: e.p, d: w.d, id: w.id, hit: e.hit, air: e.air, surf: e.surf, n: e.n, dir: e.dir }); break;
      case 'ray': if (!e.chain && w.slot >= 0) { w.beam = true; w.end = e.p; } if (w.id === 'drone') { const q = this.drones.filter(d => d.m === m).sort((a, b) => hyp(...a.p.map((v, i) => v-e.o[i]))-hyp(...b.p.map((v, i) => v-e.o[i])))[0], v = e.p.map((x, i) => x-e.o[i]), l = hyp(...v) || 1; if (q) q.dir = v.map(x => x/l); } out({ m, w, o: e.o || this.mount(m, e.slot, 2.4), p: e.p, hit: e.hit, wall: e.wall, surf: e.surf, n: e.n, chain: e.chain }); break;
      case 'hurt': { m.hit = e.dot ? m.hit : 1; m.last = by; m.lastT = this.t; if (m.hp > 0) m.hp = Math.max(1, m.hp-e.v); out({ m, by, v: e.v, bl: e.bl, at: add(this.center(m), e.off), src: e.src || this.center(by), kind: e.kind, fx: e.fx, back: e.back, part: e.part, dome: e.dome, aoe: e.aoe, dot: e.dot, id: e.id }); break; }
      case 'status': out({ m, s: e.s, on: e.on }); break; case 'land': out({ m, v: e.v }); break;
      case 'cast': m.ab.on = ABILITIES[m.ab.id].dur; m.ab.cd = m.ab.max; out({ m, id: m.ab.id }); break;
      case 'slam': out({ p: e.p, r: e.r, team: T(e.team), big: e.big }); break; case 'snare': out({ m, dir: e.dir, r: e.r, hits: hits() }); break; case 'emp': out({ m, r: e.r, hits: hits() }); break;
      case 'dome': m.dome = e.on ? { hp: m.max*.5, max: m.max*.5, r: 12 } : null; out({ m, on: e.on, broken: e.broken }); break; case 'burnaura': out({ m, on: e.on, r: e.r }); break; case 'salvo': out({ m, o: e.o, n: e.n }); break;
      case 'part': w.broken = true; out({ m, by, w, p: this.mount(m, e.slot) }); break; case 'fixed': w.broken = false; out({ m, w }); break; case 'reloaded': out({ m, w }); break; case 'charge': out({ m, w }); break;
      case 'kill': m.hp = 0; this.mechs = this.mechs.filter(q => q !== m); by.p.st.kills++; m.p.st.deaths++; m.p.wait = 5; if (this.mode === 'kill') this.tk[by.team] += this.worth(m); out({ m, by, id: e.id }); break;
      case 'cap': case 'lost': case 'claim': { const c = this.points[e.i], t = T(e.t); if (e.k === 'claim') { c.claim = t; c.cd = RULES.hold; } else if (e.k === 'lost') { c.was = c.own; c.own = -1; } else { c.own = t; c.claim = c.was = -1; c.cd = 0; } out({ c, t, ...(e.back ? { back: true } : null) }); break; }
      case 'warn': out({ p: e.p, r: e.r, t: e.t, team: T(e.team), id: e.id }); break; case 'bounce': out({ p: e.p, n: e.n }); break; case 'split': out({ p: e.p, team: T(e.team) }); break; case 'mine': out({ p: e.p, id: e.id, team: T(e.team) }); break;
      case 'zone': out({ kind: e.kind, p: e.p, r: e.r, t: e.t, team: T(e.team) }); break; case 'orbital': out({ p: e.p, r: e.r, team: T(e.team) }); break;
      case 'drop': out({ p: e.p, c: e.c }); break; case 'pick': if (e.c === 2) m.boost = DROP.over; else if (e.c === 1) m.ab.cd = 0; out({ m, c: e.c, p: e.p }); break;
      case 'blink': case 'rewind': out({ m, a: e.a, b: e.b }); break; case 'mark': m.markT = e.t; out({ m, by, t: e.t }); break; case 'wing': if (m.wing?.id === 'eider') m.ws = e.a ? null : { t: m.wing.d.dur }; if (!e.a && m.wing) m.wing.cd = m.wing.max; out({ m, a: e.a, hits: hits() }); break; case 'reflect': out({ m, by, at: e.at }); break; case 'grapple': { const f = this.byId.get(e.f); if (f) out({ m, f, a: e.a, b: e.b }); break; }
      case 'over': this.over = { win: e.win < 0 ? -1 : T(e.win), why: e.why }; out(this.over); break;
    }
  }
}
