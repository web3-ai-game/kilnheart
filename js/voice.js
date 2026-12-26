/* 語音：voice/manifest.json 記錄每句字幕與長度，用到才下載。一次只播一句，重要的插隊、過期的丟掉。
   語音跟著介面語言走：英日讀 voice/en、voice/ja，缺檔的句子退回中文並在 console 警告。
   say(key, {who})  who = ops（戰場播報）| bay（機庫）| mech（機甲呼號，key 用機甲 id）| 駕駛員 id */
import { cur } from './i18n.js';
const V = 2, ROOT = l => l === 'zh' ? '/voice/' : `/voice/${l}/`, getMan = l => fetch(`${ROOT(l)}manifest.json?v=${V}.1`).then(r => { if (!r.ok) throw r.status; return r.json(); });
const STORE = 'kilnheart.voice', NOW = () => performance.now()/1000;
export const CREW = ['rook', 'dara', 'piet', 'sable', 'oxley', 'ines', 'grom', 'vesna', 'tan', 'mirek', 'null0', 'hale'];
/* key → [優先度, 冷卻秒]。沒列的：ops 6/3、bay 5/1、駕駛員 2/12 */
const RULE = { burn: [8, 20], flood: [8, 20], drop: [6, 12], win: [10, 5], lose: [10, 5], draw: [10, 5], last: [9, 20], minute: [8, 60], ten: [8, 60], c3: [9, 1], c2: [9, 1], c1: [9, 1], start: [9, 5], first: [8, 60], colready: [8, 5], colally: [7, 6], colfoe: [9, 6], double: [8, 4], triple: [8, 4], multi: [8, 4], lead: [5, 25], behind: [5, 25], contest: [4, 25], rain: [5, 30], all: [7, 30], ally: [5, 8], low: [6, 20], part: [6, 6], eject: [7, 5], emp: [5, 10], root: [5, 10], kill: [5, 4], cap: [4, 12], deploy: [6, 3], cast: [3, 14], ready: [2, 25], lock: [1, 22], fire: [2, 25], reload: [1, 30], drop4: [9, 1], drop3: [7, 1], welcome: [4, 600], empty: [3, 20], tryon: [4, 40], tryend: [3, 40], equip: [3, 12], nog: [6, 4], nok: [6, 4], nop: [6, 4] };
export class Voice {
  constructor(snd, onSub = () => {}) { this.snd = snd; this.onSub = onSub; this.q = []; this.cd = {}; this.nth = {}; this.cache = new Map(); this.cur = null; this.opt = { vol: .95, mute: false, sub: true }; try { Object.assign(this.opt, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { } this.ready = this.boot(); }
  /* 語言在建構後才可能定案，所以先等字典那邊設好再讀；改語言會整頁重載，不必監聽 */
  async boot() {
    const l = this.lang = cur(); let m = null; try { m = await getMan(l); } catch (e) { console.warn(`語音清單 ${l} 讀不到（${e}）`); if (l === 'zh') return this.man = {}; }
    const zh = l === 'zh' ? m : await getMan('zh').catch(() => ({})); this.man = {}; const lack = [];
    for (const who in zh) { this.man[who] = {}; for (const k in zh[who]) { const own = m?.[who]?.[k]; if (!own) lack.push(`${who}/${k}`); this.man[who][k] = (own || zh[who][k]).map((x, i) => ({ text: x[0], dur: x[1], url: this.url(own ? l : 'zh', who, k, i+1), alt: own && l !== 'zh' && zh[who][k][i] ? this.url('zh', who, k, i+1) : null })); } }
    if (lack.length) console.warn(`語音 ${l} 缺 ${lack.length} 組，改播中文：${lack.slice(0, 8).join('、')}`); return this.man;
  }
  url(l, who, key, n) { return `${ROOT(l)}${who}/${key}_${n}.mp3?v=${V}`; }
  set(k, v) { this.opt[k] = v; try { localStorage.setItem(STORE, JSON.stringify(this.opt)); } catch { } if (k === 'mute' && v) this.stop(); if (this.cur?.G) this.cur.G.gain.value = this.opt.vol; }
  /* 沒有駕駛員 id 的 bot，用名字固定分到一種聲線 */
  static crew(x) { if (CREW.includes(x)) return x; let h = 7; for (const c of String(x)) h = (h*31+c.charCodeAt(0)) >>> 0; return CREW[h % CREW.length]; }
  /* opts: who、p 優先度、chance 機率、delay 秒、force 無視冷卻、vol。回傳是否排入 */
  say(key, { who = 'ops', p, chance = 1, delay = 0, force, vol = 1 } = {}) {
    if (this.opt.mute || !this.man || Math.random() > chance) return false; const L = this.man[who]?.[key]; if (!L) return false; const crew = CREW.includes(who), R = RULE[key], pr = p ?? (R && who !== 'mech' ? R[0] : who === 'ops' ? 6 : crew ? 2 : 5), cd = R && who !== 'mech' ? R[1] : who === 'ops' ? 3 : crew ? 12 : 1, t = NOW(), id = who+key;
    if (!force && t-(this.cd[id] ?? -999) < cd) return false; this.cd[id] = t; const n = this.nth[id] = ((this.nth[id] ?? Math.random()*L.length|0)+1) % L.length, it = { who, key, pr, vol, n: n+1, text: L[n].text, dur: L[n].dur, at: t+delay, die: t+delay+(pr >= 8 ? 8 : pr >= 5 ? 3.5 : 1.2), url: L[n].url, alt: L[n].alt };
    this.load(it.url, it.alt); if (this.cur && !delay && pr > this.cur.pr+2) this.stop(false); this.q.push(it); this.q.sort((a, b) => b.pr-a.pr || a.at-b.at); if (this.q.length > 4) this.q.length = 4; this.pump(); return true;
  }
  load(u, alt) { let b = this.cache.get(u); if (b) { this.cache.delete(u); this.cache.set(u, b); return b; } b = fetch(u).then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); }).then(a => this.snd.c ? this.snd.c.decodeAudioData(a) : null).catch(e => { if (!alt) return null; console.warn(`語音缺檔 ${u}（${e}），改播中文`); return this.load(alt); }).then(x => { if (!x) this.cache.delete(u); return x; }); this.cache.set(u, b); if (this.cache.size > 48) this.cache.delete(this.cache.keys().next().value); return b; }
  /* 出擊前預載自己駕駛員與播報的高頻句 */
  async prefetch(who, keys = ['deploy', 'kill', 'low', 'part', 'emp', 'root', 'eject']) { await this.ready; if (this.snd.c && !this.opt.mute) for (const k of keys) (this.man[who]?.[k] || []).forEach(x => this.load(x.url, x.alt)); }
  pump() {
    clearTimeout(this.tm); if (this.cur) return; const t = NOW(); this.q = this.q.filter(i => i.die > t); const i = this.q.findIndex(x => x.at <= t); if (i < 0) { if (this.q.length) this.tm = setTimeout(() => this.pump(), Math.max(20, (Math.min(...this.q.map(x => x.at))-t)*1000)); return; }
    const it = this.cur = this.q.splice(i, 1)[0]; this.load(it.url, it.alt).then(b => {
      if (this.cur !== it) return; const c = this.snd.c; if (!b || !c || c.state !== 'running' || NOW() > it.die) { this.cur = null; this.pump(); return; }
      const s = it.s = c.createBufferSource(), G = it.G = c.createGain(); s.buffer = b; G.gain.value = this.opt.vol*it.vol; s.connect(G).connect(this.snd.vox); if (it.who !== 'bay') { const S = c.createGain(); S.gain.value = .06; G.connect(S).connect(this.snd.send); } s.onended = () => { G.disconnect(); if (this.cur === it) this.end(); }; s.start(); this.snd.duck(true, it.pr >= 7 ? .25 : .45); if (this.opt.sub) this.onSub(it.text, it.who, b.duration);
    });
  }
  end() { this.cur = null; this.onSub(null); if (!this.q.length) this.snd.duck(false); this.tm = setTimeout(() => this.pump(), 140); }
  /* all=true 連排隊的也清掉（離開戰場、切頁時用） */
  stop(all = true) { if (all) this.q.length = 0; const it = this.cur; if (!it) return; this.cur = null; if (it.s) { const t = this.snd.c.currentTime; it.G.gain.setTargetAtTime(0, t, .03); it.s.stop(t+.15); } this.onSub(null); this.snd.duck(false); if (!all) this.pump(); }
}
