/* Google 登入驗收：自己產生金鑰扮演 Google，真的開 port、走 WebSocket。不連外網，不碰正式資料。
   用法 node test/google.mjs */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../net/server.mjs';
import { Google, Tickets, CLIENT_ID, subHash } from '../net/google.mjs';
import { Net } from '../js/net.js';
import * as S from '../js/save.js';

const ID = '123456-abc.apps.googleusercontent.com', word = n => crypto.randomBytes(n).toString('hex'), tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'kilngoo-')), b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const pair = (bits = 2048) => crypto.generateKeyPairSync('rsa', { modulusLength: bits }), jwk = (k, kid) => ({ ...k.publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' }), K1 = pair(), K2 = pair(), EVIL = pair(), WEAK = pair(1024);
let skew = 0; const now = () => Date.now()+skew, sec = () => Math.floor(now()/1000);
const claims = (o = {}) => ({ iss: 'https://accounts.google.com', aud: ID, azp: ID, sub: '1001', iat: sec(), exp: sec()+3600, nonce: 'n', ...o });
const sign = (c, { key = K1, kid = 'k1', head = {} } = {}) => { const p = b64({ alg: 'RS256', kid, typ: 'JWT', ...head })+'.'+b64(c); return p+'.'+crypto.sign('RSA-SHA256', Buffer.from(p), key.privateKey).toString('base64url'); };
const jwks = { keys: [jwk(K1, 'k1'), jwk(WEAK, 'weak')], n: 0, down: false }, load = async () => { jwks.n++; if (jwks.down) throw new Error('offline'); return { keys: jwks.keys, age: 3600 }; };
const mute = async f => { const e = console.error; console.error = () => {}; try { return await f(); } finally { console.error = e; } };
class WS extends WebSocket { constructor(u) { super(u, { headers: { origin: 'http://localhost' } }); } }
const store = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const client = (s, storage = store()) => { const n = new Net({ url: `ws://127.0.0.1:${s.port}/`, storage, WS, get: () => n.s, set: x => { n.s = x; } }); n.s = S.fresh(); return n; };
const code = async p => { try { await p; return 'ok'; } catch (e) { return e.code; } };
const quiet = { pair: [5, 6e5], acct: [30, 6e5], ip: [900, 6e5], reg: [500, 6e5], regAll: [500, 6e5], goo: [900, 6e5], conns: 300 };

/* 一枚 token 該擋的全部走一遍，回傳攔下幾種 */
const FORGED = {
  '別人的金鑰簽的': n => sign(claims({ nonce: n }), { key: EVIL }), '簽章清空': n => sign(claims({ nonce: n })).replace(/[^.]+$/, ''), 'alg none': n => b64({ alg: 'none', kid: 'k1' })+'.'+b64(claims({ nonce: n }))+'.', 'alg none 帶假簽章': n => b64({ alg: 'none', kid: 'k1' })+'.'+b64(claims({ nonce: n }))+'.AAAA',
  'HS256 拿公鑰當密碼': n => { const p = b64({ alg: 'HS256', kid: 'k1' })+'.'+b64(claims({ nonce: n })); return p+'.'+crypto.createHmac('sha256', K1.publicKey.export({ type: 'spki', format: 'pem' })).update(p).digest('base64url'); },
  '簽完再改 sub': n => { const t = sign(claims({ nonce: n })).split('.'); t[1] = b64(claims({ nonce: n, sub: '9' })); return t.join('.'); }, '沒見過的 kid': n => sign(claims({ nonce: n }), { kid: 'zzz' }), '沒有 kid': n => sign(claims({ nonce: n }), { head: { kid: undefined } }), '自帶公鑰': n => sign(claims({ nonce: n }), { key: EVIL, kid: 'evil', head: { jwk: jwk(EVIL, 'evil') } }), 'crit 標頭': n => sign(claims({ nonce: n }), { head: { crit: ['x'] } }), '金鑰太短': n => sign(claims({ nonce: n }), { key: WEAK, kid: 'weak' }),
  '過期一小時': n => sign(claims({ nonce: n, exp: sec()-3600 })), '剛過期': n => sign(claims({ nonce: n, exp: sec()-1 })), '沒有 exp': n => sign(claims({ nonce: n, exp: undefined })), 'exp 是字串': n => sign(claims({ nonce: n, exp: String(sec()+3600) })), '未來簽發': n => sign(claims({ nonce: n, iat: sec()+3600, exp: sec()+7200 })), '沒有 iat': n => sign(claims({ nonce: n, iat: undefined })), '還沒生效': n => sign(claims({ nonce: n, nbf: sec()+3600 })),
  'aud 是別的網站': n => sign(claims({ nonce: n, aud: '999-x.apps.googleusercontent.com' })), 'aud 是陣列': n => sign(claims({ nonce: n, aud: [ID, 'other'] })), '沒有 aud': n => sign(claims({ nonce: n, aud: undefined })), 'azp 不符': n => sign(claims({ nonce: n, azp: 'other' })), 'iss 不符': n => sign(claims({ nonce: n, iss: 'https://evil.example' })), 'iss 尾巴多字': n => sign(claims({ nonce: n, iss: 'https://accounts.google.com.evil.example' })), '沒有 iss': n => sign(claims({ nonce: n, iss: undefined })),
  '沒有 nonce': () => sign(claims({ nonce: undefined })), 'nonce 不是我們發的': () => sign(claims({ nonce: 'made-up' })), '沒有 sub': n => sign(claims({ nonce: n, sub: undefined })), 'sub 是空的': n => sign(claims({ nonce: n, sub: '' })), 'sub 是數字': n => sign(claims({ nonce: n, sub: 1001 })), '不是 JSON': () => 'YQ.YQ.YQ', '兩段': n => sign(claims({ nonce: n })).split('.').slice(0, 2).join('.'), '四段': n => sign(claims({ nonce: n }))+'.x', '空字串': () => '', 'null': () => null, '物件': () => ({ a: 1 }), '太長': () => 'a'.repeat(3600),
};
async function forged() {
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, now, limits: quiet, google: { id: ID, load } }), pass = []; await mute(async () => { for (const [k, f] of Object.entries(FORGED)) { const c = client(s), { nonce } = await c.call('gstart'), r = await code(c.call('google', { token: f(nonce) })); if (r !== 'bad_google' || c.in) pass.push(`${k}：${r}`); c.ws?.close(); } });
  assert.deepEqual(pass, [], '有假 token 沒被擋下'); const c = client(s), { nonce, id } = await c.call('gstart'); assert.equal(id, ID); assert((await c.googleLogin(sign(claims({ nonce })))).ticket, '對照組：真的 token 要能過'); assert.deepEqual(await fs.readdir(path.join(dir, 'accounts')), [], '只驗 token 不該產生帳號'); await s.close(); await fs.rm(dir, { recursive: true }); return `偽造與過期（${Object.keys(FORGED).length} 種全部拒絕）`;
}

async function keys() {
  jwks.n = 0; const g = new Google(ID, { now, load }), ok = async t => !!await g.verify(t); await mute(async () => {
    jwks.down = true; assert.equal(await g.verify(sign(claims())).catch(e => e.message), 'google_down', '拿不到公鑰就拒絕，不放行'); jwks.down = false; assert(await ok(sign(claims()))); const n = jwks.n; assert(await ok(sign(claims({ iss: 'accounts.google.com', azp: undefined })))); assert.equal(jwks.n, n, '公鑰有快取');
    for (let i = 0; i < 20; i++) assert(!await ok(sign(claims(), { kid: 'x'+i }))); assert.equal(jwks.n, n, '亂送 kid 不能逼我們一直去抓'); const old = jwks.keys; jwks.keys = [jwk(K2, 'k2')]; skew += 61e3; assert(await ok(sign(claims(), { key: K2, kid: 'k2' })), 'Google 換公鑰後自動跟上'); assert(!await ok(sign(claims())), '被撤掉的公鑰不再有效');
    skew += 36e5; jwks.down = true; assert.equal(await g.verify(sign(claims(), { key: K2, kid: 'k2' })).catch(e => e.message), 'google_down', '公鑰過期又抓不到，不沿用舊的'); jwks.down = false; jwks.keys = old; skew = 0;
  });
  const t = new Tickets(now, 1000, 2), a = t.put(null); assert.equal(t.take(a), null); assert.equal(t.take(a), undefined, '用過就沒了'); const b = t.put(1); t.put(2); assert.equal(t.put(3), null, '滿了就不收'); skew = 1001; assert.equal(t.take(b), undefined, '過期'); assert(t.put(4)); skew = 0;
  assert(CLIENT_ID.test(ID) && !CLIENT_ID.test('GOCSPX-secret') && !CLIENT_ID.test(ID+'/')); return '公鑰輪替與一次性憑條';
}

async function flow() {
  const dir = await tmp(), o = { port: 0, data: dir, now, limits: quiet, google: { id: ID, load } }, acc = path.join(dir, 'accounts'); let s = await createServer(o); const SUB = '10'+word(8).replace(/\D/g, '7'), sub2 = SUB+'2', sub3 = SUB+'3', pw = word(8), old = 'old'+word(3), nu = 'new'+word(3);
  const login = async (sub, c = client(s)) => { const { nonce } = await c.call('gstart'), token = sign(claims({ sub, nonce, email: 'someone@example.com' })); return { c, token, r: await c.googleLogin(token) }; }, link = async (c, sub) => { const { nonce } = await c.call('gbind'); return code(c.googleLink(sign(claims({ sub, nonce })))); };
  const o1 = client(s); await o1.register(old, pw); assert.equal(o1.google, 1);
  // 第一次：先取名；同名帳號不會被接管，也不會合併
  const a = await login(SUB); assert(a.r.ticket && !a.c.in); assert.equal(await code(a.c.googleName(a.r.ticket, 'x')), 'bad_name'); assert.equal(await code(a.c.googleName(a.r.ticket, old.toUpperCase())), 'taken', '撞名要拒絕'); assert(!a.c.in && o1.in); assert.equal(await code(client(s).call('gname', { ticket: 'nope', name: nu })), 'bad_google');
  await a.c.googleName(a.r.ticket, nu); assert(a.c.in && a.c.name === nu && a.c.google === 2 && a.c.canClaim); assert.equal(await code(client(s).call('gname', { ticket: a.r.ticket, name: 'zz'+word(3) })), 'bad_google', '憑條用過就作廢');
  assert.equal(await code(client(s).call('google', { token: a.token })), 'bad_google', '同一枚 token 重送要拒絕');
  // 檔案不留 sub 與 email；沒有密碼的帳號不能用密碼進
  for (const f of await fs.readdir(acc)) { const raw = await fs.readFile(path.join(acc, f), 'utf8'); assert(!raw.includes(SUB) && !raw.includes('@example.com')); } for (const p of [pw, '', null, 'x'.repeat(8), 'null1234']) assert.equal(await code(client(s).login(nu, p)), 'bad_login', '沒設密碼不能用密碼登入');
  // 重啟後：Google 直接進，工作階段也還在
  const st = store(); st.setItem('kilnheart.token', a.c.token); a.c.in = false; o1.in = false; await s.close(); s = await createServer(o); assert((await client(s, st).resume()).name === nu); const b = await login(SUB); assert(b.c.in && b.r.name === nu, '第二次直接登入');
  // 綁定既有帳號
  const c = client(s); await c.login(old, pw); assert.equal(await link(c, SUB), 'linked', '已綁在別的帳號上'); assert.equal(c.google, 1); assert.equal(await link(c, sub2), 'ok'); assert.equal(await code(c.call('gbind')), 'has_google'); const d = await login(sub2); assert(d.c.name === old, '綁定後用 Google 進到同一個帳號'); assert.equal(await code(client(s).login(old, pw)), 'ok', '綁定後密碼照樣能用');
  // 用途不能互換：登入用的 nonce 拿去綁定、綁定用的拿去登入、甲的綁定拿給乙用
  const e = client(s), f = client(s), g = client(s); await e.register('ee'+word(3), pw); await f.register('ff'+word(3), pw); const n1 = (await g.call('gstart')).nonce, n2 = (await e.call('gbind')).nonce, n3 = (await e.call('gbind')).nonce;
  assert.equal(await code(e.googleLink(sign(claims({ sub: sub3, nonce: n1 })))), 'bad_google'); assert.equal(await code(g.googleLogin(sign(claims({ sub: sub3, nonce: n2 })))), 'bad_google'); assert.equal(await code(f.googleLink(sign(claims({ sub: sub3, nonce: n3 })))), 'bad_google', '別人的綁定流程不能套到我的帳號');
  // 同時搶綁同一個 Google、同一張憑條同時取兩個名字
  assert.deepEqual((await Promise.all([link(e, sub3), link(f, sub3)])).sort(), ['linked', 'ok'], '重複綁定只有一個成功'); const h = await login(SUB+'4'), two = await Promise.all(['pa', 'pb'].map(x => code(client(s).call('gname', { ticket: h.r.ticket, name: x+word(3) })))); assert.equal(two.filter(x => x === 'ok').length, 1, '一個 Google 只能有一個帳號：'+two);
  // 逾時：nonce 與憑條十分鐘後失效
  const i = client(s), n4 = (await i.call('gstart')).nonce, j = await login(SUB+'5'); skew = 601e3; assert.equal(await code(i.googleLogin(sign(claims({ nonce: n4 })))), 'bad_google'); assert.equal(await code(client(s).call('gname', { ticket: j.r.ticket, name: 'late'+word(2) })), 'bad_google'); skew = 0;
  const ids = (await Promise.all((await fs.readdir(acc)).map(async x => JSON.parse(await fs.readFile(path.join(acc, x), 'utf8')).google))).filter(Boolean); assert.equal(new Set(ids).size, ids.length); assert(ids.includes(subHash(SUB)));
  // 落盤失敗：不能留下「記憶體說綁了、檔案沒有」的狀態
  const k = client(s); await k.register('kk'+word(3), pw); const W = s.store.write; s.store.write = async () => { throw new Error('disk'); }; await mute(async () => assert.equal(await link(k, SUB+'6'), 'server')); s.store.write = W; assert.equal(await link(k, SUB+'6'), 'ok', '磁碟恢復後可以重試');
  await s.close(); await fs.rm(dir, { recursive: true }); return '登入、取名、綁定';
}

async function off() {
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, limits: quiet }), c = client(s); assert.deepEqual(await c.call('ginfo'), { on: false }); assert.equal(await code(c.call('gstart')), 'google_off'); assert.equal(await code(c.googleLogin(sign(claims()))), 'google_off'); await c.register('off'+word(3), word(8)); assert.equal(c.google, 0); assert.equal(await code(c.call('gbind')), 'google_off'); await s.close();
  const t = await createServer({ port: 0, data: dir, limits: { ...quiet, goo: [3, 6e5] }, google: { id: ID, load } }), d = client(t); for (let i = 0; i < 3; i++) await d.call('gstart'); assert.equal(await code(d.call('gstart')), 'slow'); await t.close(); await fs.rm(dir, { recursive: true }); return '沒設定就關閉、限速';
}

/* 前端：state 對不上的回跳一律不收 */
async function back() {
  const dir = await tmp(), s = await createServer({ port: 0, data: dir, now, limits: quiet, google: { id: ID, load } }), st = store(), c = client(s, st), go = async () => new URL(await c.googleUrl(false, 'https://game.example/')).searchParams, q = await go(); assert.deepEqual([q.get('scope'), q.get('response_type'), q.get('client_id'), q.get('redirect_uri')], ['openid', 'id_token', ID, 'https://game.example/']); assert(q.get('state').length >= 32 && q.get('nonce'));
  assert.equal(c.googleBack(''), null); assert.equal(c.googleBack('#x=1'), null); assert.deepEqual(c.googleBack('#state=bad&id_token=T'), { error: 'bad_google' }); assert.deepEqual(c.googleBack(`#state=${q.get('state')}&id_token=T`), { error: 'bad_google' }, '對錯一次就作廢'); const r = await go(), h = `#state=${r.get('state')}&id_token=T`; assert.deepEqual(c.googleBack(h), { token: 'T', link: false }); assert.deepEqual(c.googleBack(h), { error: 'bad_google' }, '同一個網址不能用兩次');
  const x = await go(); assert.deepEqual(c.googleBack(`#state=${x.get('state')}&error=access_denied`), { error: 'cancel' }); await s.close(); await fs.rm(dir, { recursive: true }); return '回跳的 state 檢查';
}

let bad = 0; for (const f of [forged, keys, flow, off, back]) try { console.log('✓', await f()); } catch (e) { bad++; skew = 0; console.log('✗', f.name, e.stack); } console.log(bad ? `失敗 ${bad}` : 'google 通過'); process.exit(bad ? 1 : 0);
