/* 三語。原始碼一律寫繁中，畫面上出現的中文在繪製前換成目前語言；字典在 dict.js，沒收錄的句子照原文顯示並記在 miss。
   鍵的規則：數字寫成 #，會變動的片段寫成 *（片段自己再翻一次）。長句先整句找，找不到才拆開。 */
export const LANGS = { zh: '繁體中文', en: 'English', ja: '日本語' };
const HAN = /[\u3400-\u9fff]/, NUM = /\d[\d,.]*/g, SEP = / · |　|、|：/, COL = { en: 0, ja: 1 }, ATTR = ['title', 'aria-label', 'placeholder'];
export const miss = new Set(); let lang = 'zh', D = {}, P = [], cache = new Map(), unk = new Map(), fail = 0, mine = new Set(), done = new WeakMap(), ob = null;
export const cur = () => lang;
const nums = s => { const v = []; return [s.replace(NUM, m => { const t = /[.,]$/.test(m) ? m.at(-1) : ''; v.push(t ? m.slice(0, -1) : m); return '#'+t; }), v]; };
const esc = s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
function compile() {
  const c = COL[lang]; P = Object.keys(D).filter(k => k.includes('*')).map(k => ({ k, n: k.replace(/[*#\s]/g, '').length, sep: SEP.test(k), re: new RegExp('^'+esc(k).replace(/\*/g, '(.*?)').replace(/#/g, '(\\d[\\d,.]*?)')+'$', 's'), out: D[k][c] })).sort((a, b) => b.n-a.n);
}
/* 譯文裡的 * 與 # 依序對回原句；語序不同時用 *1 *2 #1 #2 指定 */
const fill = (t, st, nu) => { let i = 0, j = 0; return t.replace(/([*#])(\d)?/g, (m, c, d) => { const L = c === '*' ? st : nu, k = d ? d-1 : c === '*' ? i++ : j++; return L[k] ?? ''; }); };
/* 片段全都翻得出來的樣式優先；都不行才退回字面最長的那個 */
function pat(s, sep) {
  let first = null; for (const p of P) { if (p.sep !== sep) continue; const m = p.re.exec(s); if (!m) continue; const go = () => { const st = [], nu = []; let i = 1; for (const c of p.k.match(/[*#]/g)) (c === '*' ? st : nu).push(c === '*' ? tr(m[i++]) : m[i++]); return fill(p.out, st, nu); }, r = quiet(go); if (r !== null) return r; first ??= go; }
  return first?.() ?? null;
}
/* 拆開翻：每一段都要翻得出來才算數，否則回傳 null 並收回這次記下的漏字 */
const split = x => x.split(new RegExp(`(${SEP.source})`)).map((p, i) => i % 2 ? (p === '：' && lang === 'en' ? ': ' : p === '、' && lang === 'en' ? ', ' : p === '　' ? '  ' : p) : tr(p)).join('');
const quiet = f => { const keep = new Set(miss), n = fail, r = f(); if (fail === n) return r; fail = n; miss.clear(); keep.forEach(k => miss.add(k)); return null; };
export function tr(s) {
  if (lang === 'zh' || typeof s !== 'string' || !HAN.test(s)) return s; const hit = cache.get(s); if (hit !== undefined) { if (unk.has(s)) { fail++; miss.add(unk.get(s)); } return hit; }
  const a = /^\s*/.exec(s)[0], b = s.length > a.length ? /\s*$/.exec(s)[0] : '', x = s.slice(a.length, s.length-b.length).replace(/\s*\n\s*/g, ' '), c = COL[lang], f0 = fail;
  let r = Object.hasOwn(D, x) ? D[x][c] : null; if (r === null) { const [k, v] = nums(x); if (Object.hasOwn(D, k)) r = fill(D[k][c], [], v); }
  if (r === null && mine.has(x)) r = x;          // 已經是目標語言（日文配音字幕），原樣放行
  if (r === null) r = pat(x, true);
  if (r === null && SEP.test(x)) r = quiet(() => split(x)) ?? quiet(() => pat(x, false)) ?? split(x);
  else if (r === null) r = pat(x, false);
  if (r === null) { fail++; miss.add(nums(x)[0]); r = x; }
  if (cache.size > 6000) { cache.clear(); unk.clear(); } r = a+r+b; cache.set(s, r); if (fail > f0) unk.set(s, nums(x)[0]); return r;
}
/* 換語言但不碰畫面，測試直接用這個 */
export async function load(l) { lang = LANGS[l] ? l : 'zh'; cache.clear(); unk.clear(); miss.clear(); if (lang !== 'zh') { D = (await import('./dict.js')).D; mine = new Set(Object.values(D).map(v => v[COL[lang]])); compile(); } }
/* data-raw 裡是玩家自己取的名字，不翻 */
const text = n => { const s = n.data; if (done.get(n) === s || !HAN.test(s) || n.parentElement?.closest('[data-raw]')) return; const t = tr(s); done.set(n, t); if (t !== s) n.data = t; };
const node = e => { if (e.nodeType === 3) return text(e); if (e.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(e.tagName)) return; const w = document.createTreeWalker(e, 5); for (let q = e; q; q = w.nextNode()) if (q.nodeType === 3) text(q); else for (const a of ATTR) attr(q, a); };
const attr = (e, a) => { const v = e.getAttribute(a); if (!v || !HAN.test(v) || e['_'+a] === v) return; const t = tr(v); e['_'+a] = t; if (t !== v) e.setAttribute(a, t); };
export async function setLang(l) {
  await load(l); document.documentElement.lang = { zh: 'zh-Hant', en: 'en', ja: 'ja' }[lang]; done = new WeakMap(); ob?.disconnect(); ob = null; if (lang === 'zh') return;
  node(document.body); ob = new MutationObserver(L => { for (const m of L) if (m.type === 'childList') m.addedNodes.forEach(node); else if (m.type === 'characterData') text(m.target); else attr(m.target, m.attributeName); });
  ob.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}
/* 第一次開遊戲照瀏覽器語言；舊存檔沿用中文 */
export const guess = () => { const l = (navigator.language || '').toLowerCase(); return l.startsWith('zh') ? 'zh' : l.startsWith('ja') ? 'ja' : 'en'; };
