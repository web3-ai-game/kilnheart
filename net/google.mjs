/* 驗 Google 的 ID token。只用 node 內建 crypto；簽章、aud、iss、exp、nonce 任何一項不對，或公鑰拿不到，一律拒絕。
   只要求 openid 範圍，token 裡沒有 email；認人只用 sub，而且只留雜湊。 */
import crypto from 'node:crypto';

const JWKS = 'https://www.googleapis.com/oauth2/v3/certs', ISS = new Set(['https://accounts.google.com', 'accounts.google.com']), SKEW = 5*6e4, B64 = /^[A-Za-z0-9_-]+$/;
export const CLIENT_ID = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;
export const subHash = sub => crypto.createHash('sha256').update('google:'+sub).digest('hex');
const obj = s => { const o = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')); if (!o || typeof o !== 'object' || Array.isArray(o)) throw 0; return o; };
const down = () => { throw Object.assign(new Error('google_down'), { down: true }); };

/* load 只給測試換掉公鑰來源，正式啟動碰不到 */
async function certs() { const r = await fetch(JWKS, { signal: AbortSignal.timeout(6000), redirect: 'error' }); if (!r.ok) throw new Error('jwks '+r.status); return { keys: (await r.json()).keys, age: +(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600) }; }
export class Google {
  constructor(id, { now = Date.now, load = certs } = {}) { this.id = id; this.now = now; this.fetch = load; this.keys = new Map(); this.until = 0; this.tried = -1e12; }
  async refresh() {
    return this.job ||= (async () => {
      this.tried = this.now(); const { keys, age } = await this.fetch(), m = new Map(); for (const k of Array.isArray(keys) ? keys : []) if (k?.kty === 'RSA' && typeof k.kid === 'string' && (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256')) { const p = crypto.createPublicKey({ key: { kty: 'RSA', n: k.n, e: k.e }, format: 'jwk' }); if (p.asymmetricKeyDetails.modulusLength >= 2048) m.set(k.kid, p); }
      if (!m.size) throw new Error('jwks 是空的'); this.keys = m; this.until = this.now()+Math.min(864e5, Math.max(3e5, age*1000));
    })().finally(() => { this.job = null; });
  }
  /* Google 會輪替公鑰：過期或看到沒見過的 kid 就重抓。不認得的 kid 一分鐘最多讓我們抓一次 */
  async key(kid) {
    const old = this.now() >= this.until; if (old || !this.keys.has(kid) && this.now()-this.tried > 6e4) try { await this.refresh(); } catch (e) { console.error('Google 公鑰讀不到', e.code || e.message); if (old) down(); }
    return this.keys.get(kid) || null;
  }
  /* 回傳 { g: sub 的雜湊, nonce }；token 不合格回傳 null；公鑰拿不到丟出 google_down */
  async verify(token) {
    if (typeof token !== 'string' || token.length > 3500) return null; const p = token.split('.'); if (p.length !== 3 || !p.every(x => B64.test(x))) return null;
    let h, c; try { h = obj(p[0]); c = obj(p[1]); } catch { return null; } if (h.alg !== 'RS256' || typeof h.kid !== 'string' || h.crit !== undefined) return null;
    const k = await this.key(h.kid); if (!k) return null; let ok = false; try { ok = crypto.verify('RSA-SHA256', Buffer.from(p[0]+'.'+p[1]), { key: k, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(p[2], 'base64url')); } catch { /* 當成不符 */ } if (!ok) return null;
    const t = this.now(); if (c.aud !== this.id || c.azp !== undefined && c.azp !== this.id || !ISS.has(c.iss)) return null; if (!Number.isFinite(c.exp) || c.exp*1000 <= t || !Number.isFinite(c.iat) || c.iat*1000 > t+SKEW || c.nbf !== undefined && !(c.nbf*1000 <= t+SKEW)) return null;
    if (typeof c.sub !== 'string' || !/^[\x21-\x7e]{1,255}$/.test(c.sub) || typeof c.nonce !== 'string' || !c.nonce) return null; return { g: subHash(c.sub), nonce: c.nonce };
  }
}

/* 一次性憑條：亂數當鑰匙，十分鐘有效，用過就沒了 */
export class Tickets {
  constructor(now, ttl = 6e5, cap = 5000) { this.now = now; this.ttl = ttl; this.cap = cap; this.m = new Map(); }
  put(v) { this.sweep(); if (this.m.size >= this.cap) return null; const k = crypto.randomBytes(24).toString('base64url'); this.m.set(k, { v, t: this.now() }); return k; }
  peek(k) { const e = typeof k === 'string' ? this.m.get(k) : null; return e && this.now()-e.t < this.ttl ? e.v : undefined; }
  take(k) { const v = this.peek(k); if (typeof k === 'string') this.m.delete(k); return v; }
  sweep() { for (const [k, e] of this.m) { if (this.now()-e.t < this.ttl) break; this.m.delete(k); } }
}
