/* 帳號、工作階段、伺服器端存檔。一個帳號一個檔，權限 600，先寫暫存檔再改名，斷電也不會留下半截檔案。
   密碼：scrypt + 每人一組鹽；工作階段：32 bytes 隨機 token，只存 sha256。任何讀寫或驗證出錯一律當成拒絕。 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import * as S from '../js/save.js';

const scrypt = promisify(crypto.scrypt), KDF = { N: 32768, r: 8, p: 1, maxmem: 64*1024*1024 }, KEYLEN = 32, SESSIONS = 5, sha = t => crypto.createHash('sha256').update(t).digest(), same = (a, b) => a.length === b.length && crypto.timingSafeEqual(a, b);
export const NAME = /^[\p{L}\p{N}_-]{3,16}$/u, PASS_MIN = 8, PASS_MAX = 128;
export const rnd = () => crypto.randomBytes(4).readUInt32LE()/2**32;
/* 名稱先做 NFKC 與小寫，避免用全形字或大小寫冒充別人 */
export const nameKey = n => typeof n === 'string' && n.length <= 64 && NAME.test(n = n.normalize('NFKC')) ? n.toLowerCase() : null;
const idOf = key => sha('acct:'+key).toString('hex').slice(0, 32), passOk = p => typeof p === 'string' && p.length >= PASS_MIN && p.length <= PASS_MAX;

export class Store {
  constructor(dir, { ttl = 30*864e5, now = Date.now, hashing = 3 } = {}) { this.dir = path.join(dir, 'accounts'); this.ttl = ttl; this.now = now; this.live = new Map(); this.busy = 0; this.wait = []; this.hashing = hashing; this.subs = new Map(); }
  async open() { await fs.mkdir(this.dir, { recursive: true, mode: 0o700 }); await fs.chmod(this.dir, 0o700); for (const f of await fs.readdir(this.dir)) if (f.endsWith('.tmp')) await fs.unlink(path.join(this.dir, f)).catch(() => {}); await this.index(); this.dummy = await this.hash(crypto.randomBytes(12).toString('hex')); return this; }

  /* Google 身分 → 帳號 id。以帳號檔為準，開機掃一次；只有一個程序在寫，之後都在記憶體裡先佔位再落盤，不會重複綁定 */
  async index() { for (const f of await fs.readdir(this.dir)) if (/^[0-9a-f]{32}\.json$/.test(f)) try { const d = JSON.parse(await fs.readFile(path.join(this.dir, f), 'utf8')); if (typeof d.google === 'string') { if (this.subs.has(d.google)) console.error('兩個帳號綁了同一個 Google', f); else this.subs.set(d.google, f.slice(0, 32)); } } catch { console.error('帳號檔讀不懂', f); } }

  /* scrypt 很吃 CPU 與記憶體：同時最多算幾個，排隊太長就直接拒絕 */
  async slot(f) { if (this.busy >= this.hashing) { if (this.wait.length >= 32) throw new Error('busy'); await new Promise(r => this.wait.push(r)); } else this.busy++; try { return await f(); } finally { const n = this.wait.shift(); if (n) n(); else this.busy--; } }
  async hash(pw, salt = crypto.randomBytes(16)) { const k = await this.slot(() => scrypt(pw.normalize('NFKC'), salt, KEYLEN, KDF)); return { salt: salt.toString('base64'), hash: k.toString('base64'), N: KDF.N }; }
  async verify(pw, h) { const k = await this.slot(() => scrypt(pw.normalize('NFKC'), Buffer.from(h.salt, 'base64'), KEYLEN, { ...KDF, N: h.N })); return same(k, Buffer.from(h.hash, 'base64')); }

  async load(id) {
    if (!/^[0-9a-f]{32}$/.test(id)) return null; let a = this.live.get(id); if (a) return a; let d; try { d = JSON.parse(await fs.readFile(path.join(this.dir, id+'.json'), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw new Error('store_read'); }
    a = this.live.get(id); if (a) return a; if (d.id !== id || !(d.pass?.hash && d.pass?.salt || d.pass === null && typeof d.google === 'string') || !d.save) throw new Error('store_read'); d.save = S.migrate(d.save); this.live.set(id, a = { d, job: Promise.resolve(), conn: null, room: null, used: this.now() }); return a;
  }
  async write(id, d, fresh) {
    const f = path.join(this.dir, id+'.json'), t = `${f}.${crypto.randomBytes(6).toString('hex')}.tmp`, h = await fs.open(t, 'wx', 0o600);
    try { await h.writeFile(JSON.stringify(d)); await h.sync(); } finally { await h.close(); }
    try { if (fresh) { await fs.link(t, f); await fs.unlink(t); } else await fs.rename(t, f); } catch (e) { await fs.unlink(t).catch(() => {}); throw e; }        // link 遇到同名檔會失敗：兩個人同時搶同一個帳號名，只有一個成功
  }
  /* 同一帳號的改動排隊執行。f 拿到副本，回傳 false 就不寫；寫檔成功才換成新資料 */
  edit(a, f) { const run = async () => { const d = structuredClone(a.d), r = await f(d); if (r !== false) { await this.write(d.id, d); a.d = d; } return r; }; const p = a.job.then(run, run); a.job = p.catch(() => {}); a.used = this.now(); return p; }

  async register(name, pw) {
    if (!nameKey(name)) return { error: 'bad_name' }; if (!passOk(pw)) return { error: 'bad_pass' }; return this.create(name, async () => ({ pass: await this.hash(pw) }));
  }
  async create(name, cred) {
    const id = idOf(nameKey(name)); if (await this.load(id)) return { error: 'taken' };
    const now = this.now(), save = S.fresh(); save.name = name.normalize('NFKC').slice(0, 14); S.tick(save, now, rnd); const d = { v: 1, id, name: name.normalize('NFKC'), at: now, ...await cred(), sessions: [], claimed: false, save };
    try { await this.write(id, d, true); } catch (e) { if (e.code === 'EEXIST') return { error: 'taken' }; throw e; } return this.session(await this.load(id));
  }
  /* 帳號不存在也照樣算一次雜湊，回應時間與錯誤碼都看不出差別 */
  async login(name, pw) {
    const key = nameKey(name), a = key && await this.load(idOf(key)), ok = await this.verify(passOk(pw) ? pw : 'x'.repeat(PASS_MIN), a?.d.pass || this.dummy); if (!a?.d.pass || !ok || !passOk(pw)) return { error: 'bad_login' }; return this.session(a);
  }
  /* ---------- Google ----------  g 是 sub 的雜湊，由 google.mjs 驗過才會進來 */
  async byGoogle(g) { const id = this.subs.get(g), a = id && await this.load(id); return a && a.d.google === g ? a : null; }
  /* 同名帳號不合併：一律回 taken，要玩家先登入舊帳號再綁定 */
  async registerGoogle(name, g) {
    const key = nameKey(name); if (!key) return { error: 'bad_name' }; if (this.subs.has(g)) return { error: 'linked' }; this.subs.set(g, idOf(key));
    let r; try { r = await this.create(name, () => ({ pass: null, google: g })); } catch (e) { if ((await this.load(idOf(key)).catch(() => null))?.d.google !== g) this.subs.delete(g); throw e; } if (r.error) this.subs.delete(g); return r;
  }
  async link(a, g) {
    if (a.d.google) return { error: 'has_google' }; if (this.subs.has(g)) return { error: 'linked' }; this.subs.set(g, a.d.id);
    try { if (await this.edit(a, d => d.google ? false : void (d.google = g)) === false) { this.subs.delete(g); return { error: 'has_google' }; } } catch (e) { this.subs.delete(g); throw e; } return {};
  }
  async session(a) {
    const s = crypto.randomBytes(32), now = this.now(); await this.edit(a, d => { d.sessions = d.sessions.filter(x => x.exp > now).slice(-(SESSIONS-1)); d.sessions.push({ h: sha(s).toString('base64'), exp: now+this.ttl }); }); return { acc: a, token: `${a.d.id}.${s.toString('base64url')}` };
  }
  async resume(token) {
    const m = typeof token === 'string' && /^([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/.exec(token), raw = m && Buffer.from(m[2], 'base64url'); if (!raw || raw.toString('base64url') !== m[2]) return { error: 'bad_token' };        // 末碼有 2 個沒用到的 bit，解碼器會收 4 種寫法；只認原本那一種
    const a = await this.load(m[1]); if (!a) return { error: 'bad_token' }; const h = sha(raw), now = this.now();
    const s = a.d.sessions.find(x => same(h, Buffer.from(x.h, 'base64'))); return s && s.exp > now ? { acc: a, token } : { error: 'bad_token' };
  }
  async logout(a, token) { const h = sha(Buffer.from(String(token).split('.')[1] || '', 'base64url')).toString('base64'); await this.edit(a, d => { d.sessions = d.sessions.filter(x => x.h !== h); }); }
  /* 離線一陣子的帳號從記憶體放掉 */
  sweep(idle = 6e5) { const t = this.now(); for (const [id, a] of this.live) if (!a.conn && !a.room && t-a.used > idle) this.live.delete(id); }
}

/* 滑動視窗計數：每把鑰匙在 ms 內最多 max 次。先記再驗，平行猜密碼也繞不過 */
export class Limit {
  constructor(max, ms, now = Date.now) { this.max = max; this.ms = ms; this.now = now; this.m = new Map(); }
  recent(k) { const t = this.now()-this.ms, l = (this.m.get(k) || []).filter(x => x > t); if (l.length) this.m.set(k, l); else this.m.delete(k); return l; }
  full(k) { return this.recent(k).length >= this.max; }
  hit(k) { const l = this.recent(k); l.push(this.now()); this.m.set(k, l); }
  refund(k) { const l = this.m.get(k); if (l) { l.pop(); if (!l.length) this.m.delete(k); } }
  retry(k) { const l = this.recent(k); return l.length >= this.max ? Math.max(1, Math.ceil((l[0]+this.ms-this.now())/1000)) : 0; }
  sweep() { for (const k of [...this.m.keys()]) this.recent(k); }
}
