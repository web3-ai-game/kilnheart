#!/usr/bin/env node
/* KILNHEART 連線服務：帳號、伺服器端存檔、配對、權威對戰。零依賴，只用 Node 內建模組。

ARENA_NET_HOST / ARENA_NET_PORT   預設 127.0.0.1:8091
ARENA_NET_DATA                    帳號資料夾，預設 net/data（權限 700，檔案 600）
ARENA_NET_ORIGIN                  允許的網頁來源，逗號分隔，例如 https://example.com。沒設只收本機來源；綁對外位址時必填，否則拒絕啟動
ARENA_NET_PROXY=1                 前面有反向代理時才開：來源 IP 改讀 X-Forwarded-For 最後一段（只信 loopback 來的連線）
ARENA_GOOGLE_ID                   選填，Google 登入的 Client ID（公開值，不是 secret）。沒填或格式不對就沒有 Google 登入，帳密照常
TZ                                每日任務與特價的換日時區，預設 Asia/Taipei

不需要任何 secret：密碼用 scrypt 加鹽雜湊，工作階段 token 是亂數、只存雜湊。
密碼會經過這條連線，對外一律走 TLS（wss），由反向代理終結。 */
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { accept, refuse } from './ws.mjs';
import { Store, Limit, nameKey, rnd } from './store.mjs';
import { Google, Tickets, CLIENT_ID } from './google.mjs';
import { Hub } from './room.mjs';
import { importSave } from './import.mjs';
import { runAct } from '../js/acts.js';
import { readInput, UP } from '../js/wire.js';

const MIN = 60000, LIMITS = { pair: [5, 10*MIN], acct: [30, 10*MIN], ip: [30, 10*MIN], reg: [5, 60*MIN], regAll: [300, 60*MIN], goo: [30, 10*MIN] };
export const loopback = h => h === 'localhost' || h === '::1' || h === '[::1]' || net.isIPv4(h) && h.startsWith('127.');
/* 限速用的來源鍵。IPv6 取 /64，同一個人換尾碼不算新來源 */
export function ipKey(ip = '') { ip = ip.replace(/^::ffff:(?=\d+\.)/i, ''); if (net.isIPv4(ip)) return ip; if (!net.isIPv6(ip)) return null; const [a, b] = ip.split('%')[0].split('::'), A = a ? a.split(':') : [], B = b ? b.split(':') : []; return (b === undefined ? A : [...A, ...Array(Math.max(0, 8-A.length-B.length)).fill('0'), ...B]).slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':'); }

/* 權杖桶：平均每秒 rate 個，瞬間最多 cap 個 */
class Bucket { constructor(rate, cap) { this.rate = rate; this.cap = cap; this.n = cap; this.t = performance.now(); } take() { const t = performance.now(); this.n = Math.min(this.cap, this.n+(t-this.t)/1000*this.rate); this.t = t; if (this.n < 1) return false; this.n--; return true; } }

/* 測試用的縮時參數只能由程式呼叫端傳入 opt，命令列與環境變數都碰不到 */
export async function createServer({ host = '127.0.0.1', port = 8091, data, origins = null, proxy = false, match = {}, limits: { conns: perIpMax = 40, ...limits } = {}, ttl, now = Date.now, google = null } = {}) {
  /* google：{ id, load? }。nonce 記著這次是登入（null）還是替哪個帳號綁定，兩種不能互換 */
  const goo = google?.id ? new Google(google.id, { now, load: google.load }) : null, nonces = new Tickets(now), names = new Tickets(now), idle = goo ? 4096 : 1024;
  const store = await new Store(data, { ttl, now }).open(), hub = new Hub(store, match), conns = new Set(), perIp = new Map(), lim = Object.fromEntries(Object.entries({ ...LIMITS, ...limits }).map(([k, [n, ms]]) => [k, new Limit(n, ms, now)]));
  const okOrigin = o => { if (!o) return false; if (origins) return origins.includes(o); try { const u = new URL(o); return /^https?:$/.test(u.protocol) && loopback(u.hostname); } catch { return false; } };
  const hello = (acc, token) => ({ token, name: acc.d.name, save: acc.d.save, claim: !acc.d.claimed, now: now(), match: !!acc.room, google: goo ? acc.d.google ? 2 : 1 : 0 });

  /* 同帳號只留最新的一條連線 */
  function bind(c, acc, token) {
    if (!c.open) return { error: 'closed' }; const old = acc.conn; acc.conn = c; c.acc = acc; c.token = token; c.max = acc.d.claimed ? 4096 : 65536; clearTimeout(c.late); if (old && old !== c) { hub.cancel(acc); old.acc = null; old.close(4001, 'replaced'); }
    setImmediate(() => { if (acc.conn !== c) return; if (acc.room) acc.room.attach(acc, c); else if (acc.last) { if (now()-acc.last.t < 2*MIN) c.json(acc.last.e); acc.last = null; } }); return hello(acc, token);      // 先回登入結果，再推對戰狀態
  }
  const fresh = async acc => { await store.edit(acc, d => { const a = JSON.stringify(d.save); runAct(d.save, 'tick', [], now(), rnd); return JSON.stringify(d.save) === a ? false : true; }); };
  /* 先記一次再驗證，成功才退回；任何一把鑰匙滿了就連正確密碼也不收 */
  async function guarded(keys, f) { for (const [l, k] of keys) if (l.full(k)) return { error: 'slow', retry: l.retry(k) }; for (const [l, k] of keys) l.hit(k); const r = await f(); if (!r.error) for (const [l, k] of keys) l.refund(k); return r; }

  const start = (c, id) => { if (!goo) return { error: 'google_off' }; if (lim.goo.full(c.ip)) return { error: 'slow', retry: lim.goo.retry(c.ip) }; lim.goo.hit(c.ip); const nonce = nonces.put(id); return nonce ? { id: goo.id, nonce } : { error: 'busy' }; };
  /* 驗 token 並用掉它的 nonce；want 是這次該有的用途 */
  const proof = async (token, want) => { if (!goo) return { error: 'google_off' }; let p; try { p = await goo.verify(token); } catch (e) { if (e.down) return { error: 'google_down' }; throw e; } if (!p) return { error: 'bad_google' }; return nonces.take(p.nonce) === want ? p : { error: 'bad_google' }; };
  const newAcc = async (c, f) => { if (lim.reg.full(c.ip) || lim.regAll.full('*')) return { error: 'slow', retry: lim.reg.retry(c.ip) || lim.regAll.retry('*') }; lim.reg.hit(c.ip); lim.regAll.hit('*'); const r = await f(); if (r.error) { if (r.error !== 'taken') { lim.reg.refund(c.ip); lim.regAll.refund('*'); } return r; } return bind(c, r.acc, r.token); };

  const OPEN = {
    ginfo: () => ({ on: !!goo }), gstart: c => start(c, null),
    /* 綁過就登入；沒綁過先給一張憑條，取好名字才建帳號 */
    async google(c, { token }) { const r = await guarded([[lim.ip, c.ip]], () => proof(token, null)); if (r.error) return r; const a = await store.byGoogle(r.g); if (!a) { const ticket = names.put(r.g); return ticket ? { ticket } : { error: 'busy' }; } await fresh(a); const s = await store.session(a); return bind(c, s.acc, s.token); },
    async gname(c, { ticket, name }) { const g = names.peek(ticket); if (!g) return { error: 'bad_google' }; const r = await newAcc(c, () => store.registerGoogle(name, g)); if (!r.error) names.take(ticket); return r; },
    async register(c, { name, pass }) { return newAcc(c, () => store.register(name, pass)); },
    async login(c, { name, pass }) { const k = nameKey(name) || '?', r = await guarded([[lim.pair, k+'|'+c.ip], [lim.acct, k], [lim.ip, c.ip]], () => store.login(name, pass)); if (r.error) return r; await fresh(r.acc); return bind(c, r.acc, r.token); },
    async resume(c, { token }) { const r = await guarded([[lim.ip, c.ip]], () => store.resume(token)); if (r.error) return r; await fresh(r.acc); return bind(c, r.acc, r.token); },
  };
  const AUTH = {
    gbind: c => c.acc.d.google ? { error: 'has_google' } : start(c, c.acc.d.id),
    async glink(c, { token }) { const { acc } = c, r = await guarded([[lim.ip, c.ip]], () => proof(token, acc.d.id)); return r.error ? r : store.link(acc, r.g); },
    async me({ acc }) { await fresh(acc); return hello(acc, undefined); },
    async logout(c) { const { acc, token } = c; hub.cancel(acc); if (acc.room) await acc.room.abandon(acc.room.seat(acc)); await store.logout(acc, token); if (acc.conn === c) acc.conn = null; c.acc = null; c.max = idle; return {}; },
    /* 白名單動作：跑在副本上，成功才落盤；時間與亂數都用伺服器自己的 */
    async act({ acc }, { n, a = [] }) { let out; await store.edit(acc, d => { const was = JSON.stringify(d.save); out = runAct(d.save, n, a, now(), rnd); return !out.error && JSON.stringify(d.save) !== was; }); return out.error ? out : { ...out, save: acc.d.save }; },
    /* 本機存檔只能帶上來一次；傳 null 表示放棄 */
    async claim(c, { save = null }) { const { acc } = c; let err = null; await store.edit(acc, d => { if (d.claimed) { err = 'claimed'; return false; } if (save !== null) { let s = null; try { s = importSave(save, now(), rnd); } catch { /* 當成壞檔 */ } if (!s) { err = 'bad_save'; return false; } if (s.name === '指揮官') s.name = d.save.name; d.save = s; } d.claimed = true; }); if (err) return { error: err }; c.max = 4096; return { save: acc.d.save }; },
    queue: (c, { mode }) => hub.join(c.acc, c, mode), cancel: c => ({ was: hub.cancel(c.acc) }), ready: c => { c.acc.room?.ready(c.acc); return {}; },
    async leave({ acc }) { const r = acc.room, s = r?.seat(acc); if (s) await r.abandon(s); return { save: acc.d.save }; },
  };

  async function rpc(c, text) {
    let q; try { q = JSON.parse(text); } catch { return bad(c); } if (!q || typeof q !== 'object' || !Number.isInteger(q.i) || typeof q.m !== 'string' || q.a !== undefined && (q.a === null || typeof q.a !== 'object' || Array.isArray(q.a))) return bad(c);
    const reply = r => c.json(r.error ? { i: q.i, err: r.error, retry: r.retry } : { i: q.i, r }), open = Object.hasOwn(OPEN, q.m), f = open ? OPEN[q.m] : Object.hasOwn(AUTH, q.m) ? AUTH[q.m] : null; if (!f) return reply({ error: 'unknown' }); if (open ? c.acc || c.authing : !c.acc) return reply({ error: open ? 'already' : 'login_first' });
    if (c.pending >= 16) return reply({ error: 'busy' }); c.pending++; if (open) c.authing = true; try { reply(await f(c, q.a || {}) || {}); } catch (e) { if (e.message !== 'busy') console.error('請求失敗', q.m in AUTH || open ? q.m : '?', e.code || e.message); reply({ error: e.message === 'busy' ? 'busy' : 'server' }); } finally { c.pending--; if (open) c.authing = false; }
  }
  const bad = c => { if (++c.bad > 20) c.close(1008, 'bad data'); };
  function binary(c, b) { if (!c.acc) return bad(c); const r = c.acc.room; if (b[0] === UP.input) { const i = readInput(b); if (!i) return bad(c); r?.input(c.acc, i); } else if (b[0] === UP.deploy && b.length === 2 && b[1] < 4) r?.deploy(c.acc, b[1]); else bad(c); }

  const srv = http.createServer({ maxHeaderSize: 8192, headersTimeout: 8000, requestTimeout: 10000 }, (req, res) => { res.writeHead(req.url === '/health' ? 200 : 404, { 'content-type': 'text/plain', connection: 'close' }); res.end(req.url === '/health' ? 'ok' : ''); });
  srv.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {}); if (!okOrigin(req.headers.origin)) return refuse(socket, 403, 'Forbidden'); const peer = req.socket.remoteAddress, ip = ipKey(proxy && loopback((peer || '').replace(/^::ffff:/i, '')) ? String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() : peer); if (!ip) return refuse(socket, 400, 'Bad Request');
    if (conns.size >= 2000 || (perIp.get(ip) || 0) >= perIpMax) return refuse(socket, 429, 'Too Many Requests'); const c = accept(req, socket, head); if (!c) return; conns.add(c); perIp.set(ip, (perIp.get(ip) || 0)+1); Object.assign(c, { ip, max: idle, acc: null, bad: 0, over: false, pending: 0, drops: 0, rb: new Bucket(10, 40), ib: new Bucket(90, 180) });
    c.late = setTimeout(() => { if (!c.acc) c.close(4002, 'login timeout'); }, 60000); c.late.unref();
    c.on('message', (d, bin) => { if (!(bin ? c.ib : c.rb).take()) { if (++c.drops > 400) c.close(1008, 'too fast'); else if (!bin) try { const i = JSON.parse(d)?.i; if (Number.isInteger(i)) c.json({ i, err: 'slow', retry: 1 }); } catch { bad(c); } return; } if (bin) binary(c, d); else rpc(c, d); });
    c.on('close', () => { clearTimeout(c.late); conns.delete(c); const n = perIp.get(ip)-1; if (n > 0) perIp.set(ip, n); else perIp.delete(ip); const a = c.acc; if (a && a.conn === c) { a.conn = null; a.used = now(); hub.cancel(a); a.room?.detach(a); } });
  });
  const beat = setInterval(() => { const t = Date.now(); for (const c of conns) if (t-c.seen > 25000) c.drop(); else c.ping(); }, 10000), sweep = setInterval(() => { store.sweep(); for (const l of Object.values(lim)) l.sweep(); nonces.sweep(); names.sweep(); }, MIN); beat.unref(); sweep.unref();
  await new Promise((ok, no) => { srv.once('error', no); srv.listen(port, host, ok); });
  return { port: srv.address().port, hub, store, conns, async close() { clearInterval(beat); clearInterval(sweep); hub.stop(); for (const c of [...conns]) c.close(1001, 'restart'); srv.close(); srv.closeAllConnections?.(); await Promise.all([...store.live.values()].map(a => a.job)); } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.env.TZ ||= 'Asia/Taipei';           // ASSUMPTION: 玩家以台灣為主；要改就設 TZ
  const E = process.env, die = t => { console.error(t); process.exit(1); }, host = E.ARENA_NET_HOST || '127.0.0.1', port = Number(E.ARENA_NET_PORT || 8091), origins = E.ARENA_NET_ORIGIN ? E.ARENA_NET_ORIGIN.split(',').map(s => s.trim()).filter(Boolean) : null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) die('ARENA_NET_PORT 不是有效的埠號'); if (origins) for (const o of origins) { let u; try { u = new URL(o); } catch { die('ARENA_NET_ORIGIN 格式錯誤：'+o); } if (u.origin !== o) die('ARENA_NET_ORIGIN 只寫來源，不帶路徑與結尾斜線：'+o); }
  if (origins && !origins.length) die('ARENA_NET_ORIGIN 是空的'); if (!loopback(host) && !origins) die('綁對外位址必須設定 ARENA_NET_ORIGIN，拒絕啟動'); if (E.ARENA_NET_PROXY && E.ARENA_NET_PROXY !== '1') die('ARENA_NET_PROXY 只接受 1');
  const gid = (E.ARENA_GOOGLE_ID || '').trim(), gok = CLIENT_ID.test(gid); if (gid && !gok) console.error('ARENA_GOOGLE_ID 格式不對，Google 登入維持關閉');
  const s = await createServer({ host, port, origins, google: gok ? { id: gid } : null, proxy: E.ARENA_NET_PROXY === '1', data: E.ARENA_NET_DATA || path.join(path.dirname(fileURLToPath(import.meta.url)), 'data') }).catch(e => die('啟動失敗：'+(e.code || e.message)));
  console.log(`連線服務 ws://${host}:${s.port}  來源：${origins ? origins.join(' ') : '只收本機'}  換日時區：${E.TZ}  Google 登入：${gok ? '開' : '關'}`); let bye = false; for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => { if (bye) return; bye = true; s.close().finally(() => process.exit(0)); });
}
