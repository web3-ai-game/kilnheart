/* 連線驗收：真的開 port、真的走 WebSocket。帳密每次隨機產生，資料放系統暫存資料夾，跑完刪掉。
   協定逐則比對與全武器全技能在 net_mirror.mjs，20 房負載在 net_load.mjs，這支會一併叫起來。
   縮短時限的參數由 createServer 的呼叫端傳入，正式啟動（node net/server.mjs）沒有任何開關碰得到。
   用法 node test/net_test.mjs [--no-load] */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import netm from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer, ipKey } from '../net/server.mjs';
import { split, group, fill } from '../net/room.mjs';
import { Store } from '../net/store.mjs';
import { makeBot, squadScore } from '../js/ai.js';
import { MECHS, WEAPONS, ABILITIES } from '../js/data.js';
import { importSave, CAP } from '../net/import.mjs';
import { Net, NetBattle } from '../js/net.js';
import { getMap, MAP_IDS } from '../js/maps.js';
import { hyp, rng } from '../js/math.js';
import { ACT_NAMES, runAct } from '../js/acts.js';
import * as S from '../js/save.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), nap = ms => new Promise(r => setTimeout(r, ms)), word = n => crypto.randomBytes(n).toString('hex'), user = () => ['t_'+word(5), word(8)], tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'kilnnet-'));
class WS extends WebSocket { constructor(u, o = 'http://localhost') { super(u, { headers: { origin: o } }); } }
const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const client = (port, storage = store()) => { const n = new Net({ url: `ws://127.0.0.1:${port}/`, storage, WS, get: () => n.s, set: s => { n.s = s; } }); n.s = S.fresh(); return n; };
const code = async p => { try { await p; return 'ok'; } catch (e) { return e.code; } }, until = async (f, ms = 5000, what = '') => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now()-t > ms) throw new Error('等不到 '+(what || f)); await nap(10); } };
const quiet = { pair: [5, 6e5], acct: [30, 6e5], ip: [500, 6e5], reg: [500, 6e5], regAll: [500, 6e5], conns: 200 };

async function accounts() {
  const dir = await tmp(); let skew = 0; const now = () => Date.now()+skew, o = { port: 0, data: dir, now, limits: { ...quiet, reg: [4, 6e5] } }; let s = await createServer(o); const [u, p] = user(), a = client(s.port);
  assert.equal(await code(a.register('ab', p)), 'bad_name'); assert.equal(await code(a.register('a b c', p)), 'bad_name'); assert.equal(await code(a.register(u, '1234567')), 'bad_pass'); assert.equal(await code(a.act('tick') && a.call('act', { n: 'tick' })), 'login_first');
  await a.register(u, p); assert(a.in && a.token.length > 70 && a.s.name === u.slice(0, 14)); assert.equal(await code(client(s.port).register(u.toUpperCase(), p)), 'taken', '大小寫不同也算同名');
  const both = await Promise.all([client(s.port), client(s.port)].map(c => code(c.register('dup'+u.slice(2), p)))); assert.deepEqual(both.sort(), ['ok', 'taken'], '同時搶名只有一個成功'); assert.equal(await code(client(s.port).register('zz'+word(3), p)), 'slow', '註冊限速');
  const files = await fs.readdir(path.join(dir, 'accounts')), raw = await fs.readFile(path.join(dir, 'accounts', files[0]), 'utf8'); assert(files.length === 2 && !raw.includes(p) && !raw.includes(a.token.split('.')[1]), '檔案裡不得有明文密碼或 token'); assert.equal((await fs.stat(path.join(dir, 'accounts', files[0]))).mode & 0o777, 0o600); assert.equal((await fs.stat(path.join(dir, 'accounts'))).mode & 0o777, 0o700);
  // 重啟後仍可登入，也能用 token 接回
  const tok = a.token, st = store(); st.setItem('kilnheart.token', tok); a.in = false; await s.close(); s = await createServer(o); const b = client(s.port, st); assert(await b.resume(), '重啟後 token 仍有效'); const c = client(s.port); await c.login(u, p); await until(() => !b.in, 2000, '舊連線被踢'); assert.equal(b.token, null);
  // 竄改與過期
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', twin = [1, 2, 3].map(i => tok.slice(0, -1)+B64[B64.indexOf(tok.at(-1)) ^ i]);      // 末碼換成解碼後位元組相同的另外三種寫法，一樣要拒絕
  for (const t of [...twin, tok.slice(0, 50)+(tok[50] === 'A' ? 'B' : 'A')+tok.slice(51), tok.replace(/^./, x => x === 'a' ? 'b' : 'a'), 'x', '', null, { a: 1 }, '../../etc/passwd']) assert.equal(await code(client(s.port).call('resume', { token: t })), 'bad_token'); skew = 31*864e5; assert.equal(await code(client(s.port).call('resume', { token: tok })), 'bad_token', 'token 過期'); skew = 0;
  const d = client(s.port); await d.login(u, p); const t2 = d.token; await d.logout(); assert.equal(await code(client(s.port).call('resume', { token: t2 })), 'bad_token', '登出後失效');
  // 登入限速：連錯五次後，正確密碼也要等
  for (let i = 0; i < 5; i++) assert.equal(await code(client(s.port).login(u, p+'x')), 'bad_login'); assert.equal(await code(client(s.port).login(u, p)), 'slow'); assert.equal(await code(client(s.port).login('no'+word(4), p)), 'bad_login', '不存在的帳號回同一種錯'); skew = 11*6e4; assert.equal(await code(client(s.port).login(u, p)), 'ok', '時間過了就解除'); skew = 0;
  // 平行猜密碼不能繞過
  const [v, w] = ['dup'+u.slice(2), p]; const L = await Promise.all(Array.from({ length: 12 }, () => code(client(s.port).login(v, w+'y')))); assert.equal(L.filter(x => x === 'bad_login').length, 5); assert.equal(L.filter(x => x === 'slow').length, 7);
  // 帳號檔壞掉要拒絕，不能當成新帳號或放行
  await s.close(); for (const f of await fs.readdir(path.join(dir, 'accounts'))) await fs.writeFile(path.join(dir, 'accounts', f), '{"id":'); s = await createServer(o); const err = console.error; console.error = () => {}; assert.equal(await code(client(s.port).login(u, p)), 'server'); assert.equal(await code(client(s.port).register(u, p)), 'server'); console.error = err; await s.close(); await fs.rm(dir, { recursive: true });
  assert.equal(ipKey('::ffff:1.2.3.4'), '1.2.3.4'); assert.equal(ipKey('2001:db8:1:2:3:4:5:6'), ipKey('2001:db8:1:2::9')); assert.equal(ipKey('nope'), null); return '帳號';
}

/* token 只有一種合法寫法：每一格換成其他任何字元都必須被拒。43 碼 base64url 的末碼有 2 個沒用到的 bit，
   解碼器會把 4 種末碼當成同一把，所以要逐格逐字試，隨機抽驗會漏。密鑰固定，含結尾是 AA 的那種 */
async function tokens() {
  const dir = await tmp(), s = await new Store(dir).open(), { acc: a } = await s.register(...user()), AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', set = b => { a.d.sessions = [{ h: crypto.createHash('sha256').update(b).digest('base64'), exp: Date.now()+1e6 }]; return a.d.id+'.'+b.toString('base64url'); }; let n = 0; const pass = [];
  for (const b of [Buffer.alloc(32), Buffer.alloc(32, 255), Buffer.from(Array.from({ length: 32 }, (_, i) => i > 29 ? 0 : i*7+3)), crypto.randomBytes(32)]) {
    const t = set(b); assert(!(await s.resume(t)).error, '原 token 要能用'); for (let i = 0; i < t.length; i++) for (const c of AB) if (c !== t[i]) { n++; if (!(await s.resume(t.slice(0, i)+c+t.slice(i+1))).error) pass.push(`第 ${i+1} 碼 ${t[i]}→${c}`); }
    for (const x of [t+'A', t+'=', t+'\n', ' '+t, t.slice(0, -1), t.replace('.', ''), t.toUpperCase(), a.d.id+'.', [t], { toString: () => t }]) { n++; if (!(await s.resume(x)).error) pass.push(JSON.stringify(x)); }
  } assert.deepEqual(pass, [], '竄改過的 token 被放行'); await fs.rm(dir, { recursive: true }); return `token（${n} 種竄改全部拒絕）`;
}

async function saves() {
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, limits: quiet }), [u, p] = user(), a = client(s.port); await a.register(u, p); const raw = (n, ...x) => code(a.call('act', { n, a: x })), G = () => JSON.stringify(a.s);
  // 正常動作
  const g0 = a.s.g; assert.equal(await a.act('upgrade', 'mech', 'lion'), 'done'); assert(a.s.g < g0 && a.s.mechs.lion.lv === 2); const uid = await a.act('buy', 'bamboo'); assert(uid && a.s.guns[uid].id === 'bamboo'); assert.equal(await a.act('equip', 'finch', 0, uid), true); assert.equal(a.s.mechs.finch.w[0], uid);
  const t = await a.act('buyBuild', 'finch', { w: ['bamboo'] }); assert(t && a.s.mechs.finch.w[1], '沒指定的掛點維持原樣'); const free = await a.act('openCrate', 'scav', 1, true); assert(Array.isArray(free) && free.length === 1); assert.equal(await a.act('openCrate', 'scav', 1, true), false, '免費箱一天一次'); assert(await a.act('claimLogin')); assert.equal(await a.act('claimLogin'), false); assert(await a.act('prefs', { name: '測試機', vol: .5 })); assert.equal(a.s.name, '測試機');
  // 作弊：每一筆都必須被擋，而且存檔一個字都不能變
  const was = G(), bad = [['buy', 'constructor'], ['buy', 'nope'], ['buy', 'monolith', { g: -1e9 }], ['buy', null], ['buy', { toString: 1 }], ['equip', 'monolith', 0, uid], ['equip', 'lion', -1, uid], ['equip', 'lion', 0.5, uid], ['equip', 'lion', 0, 99999], ['equip', '__proto__', 0, uid], ['equip', 'lion', 0, '__proto__'], ['equipMod', 'lion', 0, 1], ['upgrade', 'mech', 'constructor'], ['upgrade', 'gun', -1], ['upgrade', '__proto__', 'x'], ['setSpec', 'mech', 'lion', 'constructor'], ['setSpec', 'gun', 1, 'toString'],
    ['openCrate', 'zero', -10, false], ['openCrate', 'zero', 1e9, false], ['openCrate', 'constructor', 1, false], ['openCrate', 'zero', 1, 1], ['claimTask', -1], ['claimPass', 0, 'free'], ['claimPass', 1, 'constructor'], ['rush', -1], ['setBay', 9, 'lion'], ['setBay', 0, 'monolith'], ['assignPilot', 'lion', 'hale'], ['setPaint', 'lion', 'constructor'], ['setPaint', 'lion', 'c:aabbcc:112233:445566:m'], ['setPaint', 'lion', 'c:AABBCC:112233:445566:m'], ['setPaint', 'lion', 'c:aabbcc:112233:445566:m\n'], ['setPaint', 'lion', 'c:aabbcc:112233:445566:x'], ['setPaint', 'lion', ['primer']], ['buyBuild', 'finch', { w: [], paint: 'c:<b>:112233:445566:m' }], ['buyBuild', 'finch', { w: ['constructor'] }], ['buyBuild', 'finch', { w: [], price: 0 }], ['buyBuild', 'constructor', {}], ['prefs', { g: 1e9 }], ['prefs', { name: '\u0000' }], ['prefs', { sens: 'x' }],
    ['applyOrder', { id: 'aaaaaaaaaa', sku: 'k5600', status: 'paid' }], ['settle', { dmg: 1e9 }, { win: true }], ['grant', [{ give: 'k', n: 1e9 }]], ['constructor'], ['__proto__'], ['fresh'], ['tick', Date.now()+1e12], ['buy']];
  for (const [n, ...x] of bad) { const r = await a.call('act', { n, a: x }).then(o => o.r === false ? 'false' : 'PASS', e => e.code); assert(r !== 'PASS' && r !== 'server', `${n} ${JSON.stringify(x)} 得到 ${r}`); await nap(90); } await a.me(); assert.equal(G(), was, '作弊嘗試後存檔不變');
  assert.equal(await raw('claimPass', 1, 'prem'), 'ok'); assert.equal(await a.act('claimPass', 1, 'prem'), false); assert.equal(await a.act('buy', 'monolith'), false, '買不起'); assert(!ACT_NAMES.includes('applyOrder') && !ACT_NAMES.includes('settle'));
  // 並發扣款：同時買十次，不能買超過餘額
  const one = a.s.g, N = Math.floor(one/2400), R = await Promise.all(Array.from({ length: 10 }, () => a.act('buy', 'bamboo'))); assert.equal(R.filter(Boolean).length, Math.min(10, N)); assert(a.s.g >= 0);
  // 帶存檔：灌水的截到上限，只能帶一次
  const hack = S.fresh(); Object.assign(hack, { g: 1e15, k: 1e15, p: -5, r: 99999, games: 5, wins: 900, deal: { day: '9999-12-31', list: [{ id: 'monolith', price: { g: 0 } }], got: [] }, card: { until: 1e15, day: '' }, frag: { monolith: 1e9, constructor: 5 }, login: { day: '9999-01-01', n: 99 }, jobs: [{ kind: 'mech', ref: 'lion', end: 0, to: { lv: 12, mk: 3, hp: 1e9 } }] }); hack.mechs.lion.mk = 3; hack.mechs.constructor = {}; hack.mechs.lion.sp = 'constructor'; hack.guns[5] = { id: 'constructor', lv: 1 }; hack.guns[1].lv = 1e9; hack.guns.x = { id: 'rail' };
  const l = await a.claim(hack); assert(l.g === CAP.g && l.k === CAP.k && l.p === 0 && l.r === CAP.r && l.wins === 5 && l.card.until === 0 && l.frag.monolith === CAP.frag && !Object.hasOwn(l.frag, 'constructor')); assert(l.mechs.lion.mk <= 3 && l.mechs.lion.lv <= 12 && l.mechs.lion.sp === null && !Object.hasOwn(l.mechs, 'constructor') && !l.guns[5] && l.guns[1].lv === 12); assert(!l.deal.list.some(d => d.price.g === 0) && l.deal.day < '9000' && l.login.day === ''); assert(S.stats(S.entry(l, 'lion')).score > 0);
  // 自訂塗裝：買了才能用，帶存檔時留得住；壞字串進房間會換回原廠色
  { const P = 'c:aabbcc:112233:445566:g', o = S.fresh(); o.paints.push('custom'); o.mechs.lion.paint = P; o.mechs.finch.paint = 'c:zz'; const s = importSave(o, Date.now(), Math.random); assert(s.mechs.lion.paint === P && s.mechs.finch.paint === 'primer'); o.paints = ['primer']; assert.equal(importSave(o, Date.now(), Math.random).mechs.lion.paint, 'primer', '沒買過的不給用'); assert(runAct(s, 'setPaint', ['finch', P], Date.now(), Math.random).r === true && s.mechs.finch.paint === P); }
  assert.equal(await code(a.claim(S.fresh())), 'claimed'); for (const junk of [null, 5, [], { v: 9 }, { v: 2, guns: 5, mechs: 'x', jobs: {}, pass: [] }]) importSave(junk, Date.now(), Math.random);
  const own = S.fresh(); S.tick(own, Date.now()); const same = importSave(JSON.parse(JSON.stringify(own)), Date.now(), Math.random); assert.deepEqual(same, S.migrate(own), '正常存檔原樣帶上來');
  // 本機模式不碰伺服器
  const o = client(1); o.s = S.fresh(); { const n0 = Object.keys(o.s.guns).length; assert(await o.act('buy', 'bamboo') && Object.keys(o.s.guns).length === n0+1); }; assert.equal(await o.act('buy', 'constructor'), false); assert(o.storage.getItem('kilnheart.save.v1')); await s.close(); await fs.rm(dir, { recursive: true }); return '存檔';
}

/* 假玩家：往信標走、看到人就打。走的是跟 main.js control() 一樣的欄位 */
function pilot(net, start, log) {
  const B = new NetBattle({ net, start, map: getMap(start.map), onmech: () => { P.spawned++; } }), P = { B, spawned: 0, log: [], off: [], n: 0, stop: () => clearInterval(id), hold: false }; let t0 = performance.now(), last = t0, k = 0; const id = setInterval(() => {
    const t = performance.now(), dt = Math.min(.1, (t-last)/1000); last = t; if (P.hold) return; const m = B.me.mech; if (!m && !B.over) { if (B.me.wait <= 0 && k++ % 20 === 0) B.deploy(B.me, B.mode === 'kill' ? 0 : B.me.squad.findIndex((_, i) => !B.me.used.has(i))); }
    else if (m) { const E = B.foes(0).sort((a, b) => hyp(a.x-m.x, a.z-m.z)-hyp(b.x-m.x, b.z-m.z))[0], c = B.points[P.n % B.points.length] || E || { x: 0, z: 0 }, l = hyp(c.x-m.x, c.z-m.z) || 1; m.in.x = l > 6 ? (c.x-m.x)/l : 0; m.in.z = l > 6 ? (c.z-m.z)/l : 0; m.aim = E ? B.center(E) : [c.x, 5, c.z]; m.target = E && B.sees(m, E) ? E : null; m.in.fire = m.w.map(() => !!m.target); if (m.target && Math.random() < .02) m.in.abi = true; }
    B.step(dt); if (B.me.mech) P.off.push(hyp(...B.off)); for (const e of B.ev) { P.log.push(e.k); log?.(e, B); } B.ev.length = 0; P.each?.();
  }, 16); return P;
}
async function battle(mode) {
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, limits: quiet, match: { wait: 300, time: 26, idle: 500, ready: 4000, grace: 6000 } }), N = [client(s.port), client(s.port)]; for (const n of N) await n.register(...user());
  const starts = N.map(n => new Promise(r => n.on('start', r))), ends = N.map(n => new Promise(r => n.on('end', r))); for (const m of ['nope', '__proto__', 5, {}, '']) assert.equal(await code(N[0].queue(m)), 'bad_mode'); await Promise.all([N[0].queue(mode), N[1].queue()]); assert.equal(await code(N[0].queue()), 'queued'); const st = await Promise.all(starts), room = [...s.hub.rooms][0], sb = room.B; assert(s.hub.rooms.size === 1 && st[0].pilots.filter(p => p.ai).length === 4 && st.every(x => x.mode === mode) && sb.mode === mode); assert.notEqual(st[0].pilots[st[0].me].team, st[1].pilots[st[1].me].team, '兩名真人分兩隊');
  const srv = [], pos = new Map(), emit = sb.emit; sb.emit = function (k, o) { srv.push(k); return emit.call(this, k, o); }; const step = room.collect; room.collect = function () { pos.set(this.tick, new Map(sb.mechs.map(m => [m.nid, [m.x, m.y, m.z, m.hp/m.max]]))); return step.call(this); };
  let gap = 0, cnt = 0, shotGap = []; const P = st.map((d, i) => pilot(N[i], d, (e, B) => { for (const v of [e.p, e.o, e.at, e.dir, e.src, e.a, e.b, e.n].filter(Array.isArray)) if (v) assert(v.every(Number.isFinite), e.k+' 座標'); if (e.k === 'hurt') assert(e.m.def && e.by.def && e.v >= 0 && e.id); if (e.k === 'part' || e.k === 'reloaded') assert(e.m.w.includes(e.w)); void B; }));
  P[0].each = () => { const B = P[0].B; if (B.rt === null) return; const A = pos.get(Math.floor(B.rt)), C = pos.get(Math.ceil(B.rt)); if (!A || !C) return; const k = B.rt-Math.floor(B.rt); for (const m of B.mechs) if (m !== B.me.mech) { const a = A.get(m.nid), c = C.get(m.nid); if (a && c) { const d = hyp(...[0, 1, 2].map(i => a[i]+(c[i]-a[i])*k-[m.x, m.y, m.z][i])); gap = Math.max(gap, d); shotGap.push(d); cnt++; } } };
  await until(() => P.every(p => p.B.me.mech), 6000, '兩人都出場'); const me1 = room.seats.find(x => x.acc.conn === [...s.conns].find(c => c.acc?.d.name === N[1].name)); await until(() => me1.on, 2000, '玩家接管');
  // 移動真的由輸入驅動，預測與伺服器收斂
  const x0 = P[0].B.me.mech.x; await nap(1500); assert(Math.abs(P[0].B.me.mech.x-x0) > 5, '有在走'); { const ok = () => P[0].B.pend.length > 0 && P[0].B.pend.length < 20; for (let i = 0; i < 40 && !ok(); i++) await nap(50); assert(ok(), '輸入有被確認'); }      // 同機忙碌時單一瞬間會積壓；真的沒被確認就只會越積越多，等再久也降不下來
  // 斷線：AI 接手；重連：拿回控制
  const t1 = room.tick; P[1].hold = true; N[1].in = false; N[1].ws.close(); await until(() => !me1.conn && !me1.on, 2000, 'AI 接手'); const play = me1.play, was = me1.p.mech && [me1.p.mech.x, me1.p.mech.z]; await nap(2000); assert.equal(me1.play, play, '斷線期間玩家輸入不計'); assert(room.tick > t1+100, '戰鬥繼續'); if (was && me1.p.mech) assert(hyp(me1.p.mech.x-was[0], me1.p.mech.z-was[1]) > 1 || me1.p.mech.target, 'AI 有在操作');
  N[1].in = true; N[1].lost(1006); await until(() => me1.conn, 4000, '重連'); P[1].hold = false; await until(() => me1.on && me1.play > play+30, 4000, '拿回控制權'); assert.equal(N[1].match, P[1].B); await until(() => !P[1].B.me.mech || P[1].B.me.mech.nid === me1.p.mech?.nid, 3000, '重連後機體對得上');
  // 分頁切走（連線還在、沒有輸入）也要由 AI 接手，回來就還
  P[1].hold = true; await until(() => !me1.on, 3000, '閒置接手'); P[1].hold = false; await until(() => me1.on, 3000, '閒置歸還');
  const E = await Promise.all(ends); await until(() => P.every(p => p.B.over && p.B.result), 3000, '結局'); await nap(300); P.forEach(p => p.stop());
  assert.deepEqual(P[0].log, srv, '沒斷線的玩家：事件種類、次數、順序與伺服器完全一致'); const o = P.map(p => p.B.over.win); assert(o[0] < 0 ? o[1] < 0 : o[0] !== o[1] && o.includes(0), '兩人看到的勝負互為相反');
  if (mode === 'kill') assert(sb.over.why === 'time' && st[0].left === 26 && P[0].B.tk[0]+P[0].B.tk[1] === 2*sb.pilots.reduce((a, p) => a+p.st.deaths, 0), '整場不到一分鐘，每次擊毀都算兩分');
  E.forEach((e, i) => { assert.equal(e.r.r, o[i] < 0 ? 4 : o[i] === 0 ? 28 : -16); assert(e.save.games === 1 && e.save.wins === (o[i] === 0 ? 1 : 0) && N[i].s.games === 1 && e.save.run === (o[i] < 0 ? 0 : o[i] === 0 ? 1 : -1)); }); P[0].B.pilots.forEach((p, i) => { const q = sb.pilots[i].st; assert(Math.abs(p.st.dmg-q.dmg) <= 1+q.dmg*1e-6 && p.st.kills === q.kills && p.st.caps === q.caps, '戰績一致'); }); assert.equal(s.hub.rooms.size, 0); await until(() => !s.hub.timer, 1000, '迴圈停下');
  shotGap.sort((a, b) => a-b); const off = P[0].off.sort((a, b) => a-b), q = (a, k) => a[Math.floor(a.length*k)]; assert(q(shotGap, .99) < .5, `內插誤差 p99 ${q(shotGap, .99)}`); assert(q(off, .95) < 1, `預測誤差 p95 ${q(off, .95)}`); const sec = sb.t; await s.close(); await fs.rm(dir, { recursive: true });
  return `${mode} 整場（${sec.toFixed(0)}s，事件 ${srv.length} 則逐一相符；別人位置誤差 p99 ${(q(shotGap, .99)*100).toFixed(0)} 公分；自己預測修正 p50 ${(q(off, .5)*100).toFixed(0)} / p95 ${(q(off, .95)*100).toFixed(0)} 公分；下行 ${P.map(p => (p.B.bytes/sec/1024).toFixed(1)).join(' / ')} KB/s）`;
}

async function rooms() {
  let info = '';
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, limits: quiet, match: { wait: 200, idle: 300, ready: 500, grace: 900 } }), a = client(s.port); await a.register(...user()); const T = L => { const [A, B] = split(L.map(r => ({ r }))); return [A.length, B.length, Math.abs(A.reduce((x, q) => x+q.r, 0)-B.reduce((x, q) => x+q.r, 0))]; };
  for (let n = 1; n <= 6; n++) { const [x, y] = T(Array.from({ length: n }, (_, i) => i*100)); assert(Math.abs(x-y) <= 1 && x+y === n, '人數平均'); } assert.equal(T([0, 0, 0, 900, 900, 900])[2], 900, '段位平均'); const q = [500, 0, 510, 2000, 490, 505, 495, 520].map((r, i) => ({ r, at: i })); assert.deepEqual(group(q, 10, 12000).men.map(e => e.r).sort((x, y) => x-y), [490, 495, 500, 505, 510, 520], '段位接近優先'); assert.equal(group(q.slice(0, 5), 11999, 12000), null); assert.deepEqual(group(q.slice(0, 5), 12000, 12000).men.map(e => e.r).sort((x, y) => x-y), [0, 490, 500, 510], '等到底先開，但段位差超過 700 的不收');
  /* 火力分組：剛排只收 1.2 倍以內，等到底 1.55 倍，再久也不混；不同火力的兩群各開各的 */
  { const Q = [1000, 1100, 1450, 1900, 5000, 5200].map((f, i) => ({ f, r: 300, at: 0, i })), men = t => group(Q, t, 12000)?.men.map(e => e.f).sort((x, y) => x-y); assert.equal(men(3000), undefined); assert.deepEqual(men(12000), [1000, 1100, 1450]); assert.deepEqual(men(1e7), [1000, 1100, 1450]); const two = [...Array(6)].flatMap((_, i) => [{ f: 1000+i*20, r: 300, at: i }, { f: 6000+i*50, r: 300, at: i }]), g = group(two, 100, 12000).men; assert(g.length === 6 && g.every(e => e.f < 2000), '高低火力不同桌'); }
  // 模式：指定的不混桌、不拘的補哪邊都行；排第一的人不會擋住後面已經湊滿的六人
  { const Q = (...m) => m.map((mode, i) => ({ mode, r: 0, at: i })), K = 'kill', B = 'beacon', g = (l, t) => { const x = group(l, t, 12000); return x && [x.mode, x.men.length, x.men.every(e => !e.mode || e.mode === x.mode)]; }; assert.deepEqual(g(Q(K, B, B, B, B, B, null), 10), [B, 6, true]); assert.equal(g(Q(K, K, K, B, B, B), 10), null); assert.deepEqual(g(Q(K, B, B, null), 12000), [K, 2, true]); assert.deepEqual(g(Q(null, K, B, B), 12000), [B, 3, true]); const any = new Set(); for (let i = 0; i < 60; i++) any.add(g(Q(null), 12000)[0]); assert.equal(any.size, 2, '不拘時兩種模式都抽得到'); }
  // 補位：單邊真人時敵隊放軟（新手、連敗最寬鬆），兩邊都有真人時戰力總和接近
  { const man = (x, rank, games, run) => ({ r: rank, games, run, squad: makeBot(rng(x*91+rank), 0, x, rank, new Set()).squad.slice(0, 2) }), sum = L => L.reduce((n, p) => n+squadScore(p.squad), 0), mean = a => a.reduce((x, y) => x+y, 0)/a.length, soft = [], hard = [], mix = [], gap = []; let ms = 0;
    for (let i = 0; i < 40; i++) {
      const r = rng(i+1), U = man(6, 300, 0, -3), V = man(6, 300, 50, 4), side = i % 2, foe = L => { const F = fill(r, side ? [[], L] : [L, []], new Set()); assert(F[side].length === 3-L.length && F[1-side].length === 3 && F.every((X, t) => X.every(p => p.team === t && p.ai && p.squad.length === 2))); assert.equal(new Set(F.flat().map(p => p.name)).size, 6-L.length, '名字不重複'); return sum(F[1-side])/3; };
      soft.push(foe([U])/squadScore(U.squad)); hard.push(foe([V])/squadScore(V.squad)); mix.push(foe([U, V])/squadScore(U.squad));
      const T = [[man(9, 400, 20, 0)], i % 2 ? [man(6, 330, 20, 0)] : [man(7, 380, 20, 0), man(6, 330, 20, 0)]], t0 = performance.now(), c = fill(r, T, new Set()); ms = Math.max(ms, performance.now()-t0); assert(c.every((L, t) => L.length === 3-T[t].length && L.every(p => p.team === t))); const A = sum([...T[0], ...c[0]]), B = sum([...T[1], ...c[1]]); gap.push(Math.abs(A-B)/Math.max(A, B));
    }
    assert(mean(soft) < mean(hard)*.8, `新手的對手要比較弱 ${mean(soft)} ${mean(hard)}`); assert(Math.abs(mean(mix)-mean(soft)) < .08, '新手和老手同隊，用最寬鬆的係數'); assert(mean(gap) < .03 && Math.max(...gap) < .12, `兩隊戰力差 平均 ${mean(gap)} 最大 ${Math.max(...gap)}`); info = `（敵隊戰力比 新手連敗 ${mean(soft).toFixed(2)}、老手連勝 ${mean(hard).toFixed(2)}；兩邊都有真人時總戰力差 平均 ${(mean(gap)*100).toFixed(1)}% 最大 ${(Math.max(...gap)*100).toFixed(1)}%；補位最久 ${ms.toFixed(0)} ms）`; }
  // 代號塞得進封包：武器、技能共用一個位元組，名稱不得相撞
  { const ids = [...Object.keys(WEAPONS), 'salvo#', ...Object.keys(ABILITIES)]; assert(ids.length < 256 && new Set(ids).size === ids.length && Object.values(MECHS).every(m => m.slots.length <= 4)); for (const id of MAP_IDS) { const m = getMap(id); assert(m.points.length < 256 && [m.W, m.D].every(v => v/2 < 327), id+' 座標超出封包範圍'); } }
  // 取消、離線退出隊列
  await a.queue(); await a.cancel(); await nap(350); assert.equal(s.hub.rooms.size, 0); assert.equal(s.hub.qt, null, '沒人排隊就停掉配對計時');
  // 沒人在線：立刻停模擬，超過寬限就記敗並收房
  let start = new Promise(r => a.on('start', r)); await a.queue(); await start; const room = [...s.hub.rooms][0], acc = room.seats[0].acc; await until(() => room.go, 2000, '逾時自動開打'); await until(() => room.tick > 20); a.in = false; a.ws.close(); await until(() => !room.online); await nap(60); const t = room.tick; await nap(400); assert.equal(room.tick, t, '沒人在線不推進'); assert.equal(s.hub.timer, null); await until(() => room.dead, 2000, '收房'); await acc.job; assert(acc.room === null && acc.d.save.games === 1 && acc.d.save.run === -1 && s.hub.rooms.size === 0);
  // 主動離開。順便驗：存檔裡的壞塗裝不會傳給別人
  a.in = true; await a.resume(); acc.d.save.mechs.lion.paint = '<img src=x>'; const seenBy = new Promise(r => a.on('start', r)); start = new Promise(r => a.on('start', r)); await a.queue(); await start; assert((await seenBy).pilots.every(p => p.squad.every(m => m.paint !== '<img src=x>'))); assert.equal(await code(a.queue()), 'in_match'); await a.leave(); assert(a.s.games === 2 && a.s.run === -2 && s.hub.rooms.size === 0); await s.close(); await fs.rm(dir, { recursive: true }); return '房間'+info;
}

async function garbage() {
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, limits: quiet, match: { wait: 100, ready: 300 } }), a = client(s.port); await a.register(...user()); const start = new Promise(r => a.on('start', r)); await a.queue(); const st = await start, B = new NetBattle({ net: a, start: st, map: getMap(st.map) }); await until(() => [...s.hub.rooms][0]?.go);
  // 原始 TCP：壞握手、沒遮罩、超長、假長度、斷在一半、RSV、破碎控制框
  const tcp = (data, origin = 'http://localhost') => new Promise(r => { let got = Buffer.alloc(0); const k = netm.connect(s.port, '127.0.0.1', () => { k.write(origin === 0 ? data : `GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\n${origin ? `Origin: ${origin}\r\n` : ''}\r\n`); if (origin !== 0) setTimeout(() => k.write(data), 30); }); k.on('data', d => { got = Buffer.concat([got, d]); }); k.on('error', () => {}); k.on('close', () => r(got)); setTimeout(() => k.destroy(), 900); });
  const R = await Promise.all([tcp(Buffer.from([0x81, 1, 65])), tcp(Buffer.from([0x82, 0xff, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0])), tcp(Buffer.from([0x82, 0xff, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), tcp(Buffer.from([0xf1, 0x80, 0, 0, 0, 0])), tcp(Buffer.from([0x09, 0x80, 0, 0, 0, 0])), tcp(Buffer.from([0x80, 0x80, 0, 0, 0, 0])), tcp(Buffer.from([0x81, 0x82, 0, 0, 0, 0, 0xff, 0xfe])), tcp(Buffer.from([0x81, 0xfe])), ...Array.from({ length: 10 }, () => tcp(crypto.randomBytes(300))), tcp('GET / HTTP/1.1\r\nUpgrade: websocket\r\n\r\n', 0), tcp(crypto.randomBytes(200), 0)]); assert(R.slice(0, 7).every(b => b.includes('101 ') && b.at(b.indexOf('\r\n\r\n')+4) === 0x88), '違規封包要收到關閉框');
  for (const o of ['https://evil.example', 'http://localhost.evil.example', 'null', '']) assert((await tcp('', o)).toString().startsWith('HTTP/1.1 403'), '來源 '+o);
  // 登入後亂送：文字、二進位、型別錯誤
  const g = client(s.port); await g.register(...user()); const say = x => g.ws?.readyState === 1 && g.ws.send(x); for (const x of ['{', '[]', '5', 'null', '{"i":"x","m":"act"}', '{"i":1,"m":5}', '{"i":1,"m":"act","a":[1]}', '"\\u0000"']) say(x); for (const m of ['constructor', '__proto__', 'toString', 'register', 'nope']) assert(['unknown', 'already'].includes(await code(g.call(m, {}))), m); for (let i = 0; i < 9; i++) say(crypto.randomBytes(1+i*3)); await nap(100); assert(s.conns.size > 0);
  for (let i = 0; i < 30; i++) say('{'); await until(() => g.ws?.readyState !== 1, 2000, '壞封包太多要斷線');
  // 在場玩家亂送輸入：值域外丟棄、灌爆頻率，都不能影響別人或把伺服器弄掛
  const seat = [...s.hub.rooms][0].seats[0], bin = b => a.raw(new Uint8Array(b)), good = [1, 0, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; bin(good); await until(() => seat.seq === 9); bin([1, 0, 10, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); bin([1, 0, 11, 0, 0, 0x80, 0, 0, 0, 0, 0, 0, 0, 0]); bin(good.slice(1)); bin([...good, 0]); bin([1, 0, 13]); bin([3, 7]); await nap(80); assert.equal(seat.seq, 9, '越界輸入整包丟掉');
  bin([3, 0]); await until(() => seat.p.mech, 2000, '出場'); for (let i = 0; i < 300; i++) { const b = crypto.randomBytes(14); b[0] = 1; b[5] &= 127; if (b[3] === 128) b[3] = 0; if (b[4] === 128) b[4] = 0; bin(b); if (i % 20 === 0) await nap(16); } await nap(300); const m = seat.p.mech; if (m) assert([m.x, m.y, m.z, m.tyaw, m.pitch, m.vx].every(Number.isFinite)); const n = [...s.hub.rooms][0]?.tick; await nap(200); assert([...s.hub.rooms][0].tick > n, '伺服器還活著'); B.close(); await s.close(); await fs.rm(dir, { recursive: true }); return '垃圾封包';
}

/* 正式入口：設定錯就不准啟動；縮時參數從環境變數帶不進去 */
async function entry() {
  const dir = await tmp(), run = env => { const c = spawn(process.execPath, [path.join(ROOT, 'net/server.mjs')], { env: { PATH: process.env.PATH, ARENA_NET_DATA: dir, ...env } }); let out = ''; c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; }); return { c, out: () => out, exit: new Promise(r => c.on('exit', r)) }; };
  for (const e of [{ ARENA_NET_HOST: '0.0.0.0' }, { ARENA_NET_ORIGIN: 'https://a.example/' }, { ARENA_NET_ORIGIN: ',' }, { ARENA_NET_PORT: 'x' }, { ARENA_NET_PROXY: 'yes' }]) assert.equal(await run(e).exit, 1, JSON.stringify(e)); const port = await new Promise(r => { const k = netm.createServer().listen(0, '127.0.0.1', () => { const p = k.address().port; k.close(() => r(p)); }); });
  const s = run({ ARENA_NET_PORT: String(port), ARENA_NET_ORIGIN: 'https://game.example', ARENA_NET_WAIT: '1', WAIT: '1' }); await until(() => s.out().includes('連線服務'), 6000, '啟動'); assert.equal(await (await fetch(`http://127.0.0.1:${port}/health`)).text(), 'ok'); assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 404); class W2 extends WS { constructor(u) { super(u, 'https://game.example'); } } const a = client(port); assert.equal(await code(a.register(...user())), 'offline', '不在名單的來源連不上'); a.WS = W2; await a.register(...user()); assert.equal((await a.queue()).wait, 12000, '正式環境等待上限 12 秒');
  s.c.kill('SIGTERM'); assert.equal(await s.exit, 0); await fs.rm(dir, { recursive: true }); return '正式入口';
}

const t0 = Date.now(); let badN = 0; const go = async f => { try { console.log('✓', await f(), `${((Date.now()-t0)/1000).toFixed(1)}s`); } catch (e) { badN++; console.log('✗', f.name, e.stack); } };
const side = (f, ...a) => new Promise(r => spawn(process.execPath, [path.join(HERE, f), ...a], { stdio: 'inherit' }).on('exit', c => r(c ? 1 : 0)));
const mirror = side('net_mirror.mjs'); await Promise.all([accounts, tokens, saves, () => battle('beacon'), () => battle('kill'), rooms, garbage, entry].map(go)); badN += await mirror;
if (!process.argv.includes('--no-load')) badN += await side('net_load.mjs');
console.log(badN ? `失敗 ${badN}` : `net 通過（${((Date.now()-t0)/1000).toFixed(0)}s）`); process.exit(badN ? 1 : 0);
