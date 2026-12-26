/* 存檔與全部會動到資源的規則。沒有 DOM、不自己看時鐘：需要時間的函式一律由呼叫端傳 now（毫秒）。
   失敗一律回傳 false 且存檔不變；成功才扣款。 */
import { vetOf, vetGift, shopCut, RUNS, boost, worth, isCol, COL_IDS, MECHS, WEAPONS, MODULES, PILOTS, WINGS, WINGMAX, wingCost, MAXLV, MAXMK, MODMAX, PILOTMAX, MOD_SLOTS, SPEC, SPEC_LV, BAY3_COST, BAYS, upCost, mkCost, upMins, rushCost, specCost, modCost, pilotCost, total, score, power, gunScore, reward, rankOf } from './data.js';
import { PAINTS, CRATES, PASS, PASS_REWARDS, LOGIN, FRAG_NEED, CARD_DAILY, kindOf, itemOf, priceOf, bulkPrice, roll, dupeOf, skuOf, dayOf, dayNo, tasksFor, taskOf, dealsFor, seasonOf, passTier, paintOf, paintKey } from './shop.js';
const KEY = 'kilnheart.save.v1', BAD = 'kilnheart.save.broken', DAY = 864e5;
export const QUEUES = 2;

/* 武器與模組按「件」存：同型可以有多件，各自升級、各自裝在不同掛點 */
const newMech = id => ({ lv: 1, mk: 1, sp: null, mods: Array(MOD_SLOTS[MECHS[id].cls]).fill(null), pilot: null, wing: null, paint: 'primer', w: MECHS[id].slots.map(() => null) });
const newGun = id => ({ id, lv: 1, mk: 1, sp: null });
/* 每位玩家都有一台免費巨像，附四把制式武器；舊存檔第一次讀進來時補發 */
const giveCol = s => { const id = COL_IDS[0]; if (s.mechs[id]) return s; s.mechs[id] = { ...newMech(id), w: MECHS[id].slots.map(([z]) => { const u = s.uid++; s.guns[u] = newGun(STD[z]); return u; }) }; return s; };
/* 維修伴機人人有一架，第一次發下來就掛在主力上 */
const giveWing = s => { if (s.wings.wren) return s; s.wings.wren = { lv: 1, on: null }; const m = s.bays.find(i => i && s.mechs[i]); if (m && !s.mechs[m].wing) { s.mechs[m].wing = 'wren'; s.wings.wren.on = m; } return s; };
const STD = Object.fromEntries(['L', 'M', 'H'].map(z => [z, Object.keys(WEAPONS).filter(i => WEAPONS[i].size === z && WEAPONS[i].t === 1).sort((a, b) => gunScore(newGun(b))-gunScore(newGun(a)))[0]]));
export const fresh = () => giveWing(giveCol({
  v: 2, name: '指揮官', g: 9000, k: 60, p: 60, r: 0, xp: 0, games: 0, wins: 0, run: 0, uid: 5, bay3: false, sens: 1, vol: .7, quality: 'auto',
  mechs: { finch: { ...newMech('finch'), w: [1, 2] }, lion: { ...newMech('lion'), w: [3, 4] } },
  guns: { 1: newGun('bamboo'), 2: newGun('bamboo'), 3: newGun('beads'), 4: newGun('beads') }, bays: ['lion', 'finch', null], col: 'daidara',
  mods: {}, pilots: { rook: { lv: 1, on: null } }, wings: {}, paints: ['primer'], frag: {}, jobs: [], pity: {}, freeDay: '', orders: [], topped: {}, starter: false,
  daily: { day: '', list: [], st: {}, got: [] }, login: { day: '', n: 0 }, deal: { day: '', list: [], got: [] }, pass: { season: -1, xp: 0, prem: false, free: [], paid: [] }, card: { until: 0, day: '' },
}));
const num = (v, d, lo = 0, hi = 1e12) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : [];
/* v1 升 v2 與日常修補是同一條路：缺的補預設，指到不存在或尺寸不合的裝備清空，擁有的物品全部留下 */
export function migrate(o) {
  const f = fresh(), s = { ...f, ...o, v: 2 }; if (o.v === 1) { s.p = f.p; if (o.name === '窯主') s.name = f.name; }
  if (o.xp === undefined) s.xp = num(o.games, 0)*140;      // 沒有等級欄位的舊檔，用場數換算，不從頭算起
  for (const k of ['g', 'k', 'p', 'r', 'xp', 'games', 'wins']) s[k] = Math.floor(num(s[k], f[k])); s.run = Math.round(num(s.run, 0, -99, 999));
  const top = Math.max(0, ...Object.keys(obj(s.guns)).map(Number).filter(Number.isFinite), ...Object.keys(obj(s.mods)).map(Number).filter(Number.isFinite)); s.uid = Math.max(num(s.uid, 1), top+1);
  const lv = (x, m) => Math.round(num(x, 1, 1, m)); s.guns = {}; s.mods = {}; s.mechs = {}; s.pilots = {};
  for (const [u, g] of Object.entries(obj(o.guns))) if (WEAPONS[g?.id]) s.guns[u] = { id: g.id, lv: lv(g.lv, MAXLV), mk: lv(g.mk, MAXMK), sp: SPEC.gun[g.sp] ? g.sp : null };
  for (const [u, m] of Object.entries(obj(o.mods))) if (MODULES[m?.id]) s.mods[u] = { id: m.id, lv: lv(m.lv, MODMAX) };
  for (const [id, p] of Object.entries(obj(o.v === 1 ? f.pilots : o.pilots))) if (PILOTS[id]) s.pilots[id] = { lv: lv(p?.lv, PILOTMAX), on: null };
  s.wings = {}; for (const [id, p] of Object.entries(obj(o.wings))) if (WINGS[id]) s.wings[id] = { lv: lv(p?.lv, WINGMAX), on: null };
  s.paints = [...new Set(['primer', ...arr(s.paints).filter(i => PAINTS[i])])]; const used = new Set();
  const once = (u, ok) => { u = +u; if (!u || used.has(u) || !ok(u)) return null; used.add(u); return u; };
  for (const [id, m] of Object.entries(obj(o.mechs))) if (MECHS[id]) {
    const n = newMech(id); s.mechs[id] = { lv: lv(m?.lv, MAXLV), mk: lv(m?.mk, MAXMK), sp: SPEC.mech[m?.sp] ? m.sp : null, paint: s.paints.includes(paintKey(m?.paint)) && paintOf(m.paint) ? m.paint : 'primer', pilot: null, mods: n.mods.map((_, i) => once(arr(m?.mods)[i], u => s.mods[u])), w: n.w.map((_, i) => once(arr(m?.w)[i], u => s.guns[u] && WEAPONS[s.guns[u].id].size === MECHS[id].slots[i][0])) };
    if (s.pilots[m?.pilot] && !s.pilots[m.pilot].on) { s.mechs[id].pilot = m.pilot; s.pilots[m.pilot].on = id; }
    s.mechs[id].wing = null; if (s.wings[m?.wing] && !s.wings[m.wing].on) { s.mechs[id].wing = m.wing; s.wings[m.wing].on = id; }
  }
  giveCol(s); s.col = isCol(s.col) && s.mechs[s.col] ? s.col : COL_IDS[0];
  if (!Object.keys(s.mechs).some(i => !isCol(i))) { const b = +s.uid; s.uid += 4; ['bamboo', 'bamboo', 'beads', 'beads'].forEach((g, i) => s.guns[b+i] = newGun(g)); s.mechs.finch = { ...newMech('finch'), w: [b, b+1] }; s.mechs.lion = { ...newMech('lion'), w: [b+2, b+3] }; }
  if (o.v === 1) for (const id in s.mechs) autoEquip(s, id);      // 舊檔因掛點改動而空掉的位子補回來；新檔的空位是玩家自己卸的，不碰
  s.bays = [0, 1, 2].map(i => s.mechs[arr(s.bays)[i]] && !isCol(s.bays[i]) ? s.bays[i] : null).map((x, i, a) => a.indexOf(x) === i ? x : null); if (!s.bays.some(Boolean)) s.bays[0] = Object.keys(s.mechs).find(i => !isCol(i));
  giveWing(s); s.jobs = arr(s.jobs).filter(j => j && Number.isFinite(j.end) && (j.kind === 'mech' ? s.mechs[j.ref] : s.guns[j.ref])).slice(0, QUEUES); s.orders = arr(s.orders);
  s.frag = Object.fromEntries(Object.entries(obj(s.frag)).filter(([i, n]) => kindOf(i) && n > 0).map(([i, n]) => [i, Math.floor(num(n, 0))]));
  for (const k of ['daily', 'login', 'deal', 'pass', 'card', 'pity', 'topped']) s[k] = { ...f[k], ...obj(s[k]) }; return s;
}
export function load(store = globalThis.localStorage) {
  let raw = null; try { raw = store.getItem(KEY); const s = JSON.parse(raw); if (s && (s.v === 1 || s.v === 2)) return migrate(s); } catch { /* 往下走備份 */ }
  if (raw) try { store.setItem(BAD, raw); } catch { /* 寫不進去就算了 */ } return fresh();       // 讀不懂的檔先備份再開新局
}
export const persist = (s, store = globalThis.localStorage) => { try { store.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; } };

/* ---------- 付款與入庫 ---------- */
export const afford = (s, p) => !!p && ['g', 'k', 'p'].every(c => (p[c] || 0) >= 0 && (p[c] || 0) <= s[c]);
const pay = (s, p) => { if (!afford(s, p)) return false; for (const c of ['g', 'k', 'p']) s[c] -= p[c] || 0; return true; };
export const gunPrice = id => priceOf(id);
export const owned = (s, id) => { const k = kindOf(id); return k === 'mech' ? !!s.mechs[id] : k === 'pilot' ? !!s.pilots[id] : k === 'wing' ? !!s.wings[id] : k === 'paint' ? s.paints.includes(id) : Object.values(k === 'gun' ? s.guns : s.mods).some(x => x.id === id); };
const once = (s, id) => /mech|pilot|paint|wing/.test(kindOf(id)) && owned(s, id);
function add(s, id) {
  const k = kindOf(id); if (k === 'gun') { const u = s.uid++; s.guns[u] = newGun(id); return u; } if (k === 'mod') { const u = s.uid++; s.mods[u] = { id, lv: 1 }; return u; }
  if (k === 'pilot') s.pilots[id] = { lv: 1, on: null }; else if (k === 'wing') s.wings[id] = { lv: 1, on: null }; else if (k === 'paint') s.paints.push(id);
  else if (k === 'mech') { s.mechs[id] = newMech(id); autoEquip(s, id); if (isCol(id)) { s.col = id; return id; } const b = s.bays.findIndex((x, i) => !x && i < (s.bay3 ? 3 : 2)); if (b >= 0) s.bays[b] = id; } return id;
}
/* 發獎唯一入口。回傳實際入庫的清單，重複品會帶 dupe（折成多少資源） */
export function grant(s, list, rnd = Math.random) {
  const out = []; for (const x of list) {
    if (x.give === 'crate') { for (let i = 0; i < x.n; i++) out.push({ give: 'crate', id: x.id, n: 1 }, ...one(s, x.id, rnd)); continue; }
    if (x.give === 'frag') { s.frag[x.id] = (s.frag[x.id] || 0)+x.n; out.push({ ...x }); continue; }
    if (x.give === 'item') { if (once(s, x.id)) { const d = dupeOf(x.id); for (const c in d) s[c] += d[c]; out.push({ give: 'item', id: x.id, dupe: d }); } else out.push({ give: 'item', id: x.id, ref: add(s, x.id) }); continue; }
    s[x.give] += x.n; out.push({ ...x });
  } return out;
}
export function buy(s, id, price = priceOf(id)) { if (!kindOf(id) || once(s, id) || !pay(s, price)) return false; return add(s, id); }
export const buyMech = (s, id) => kindOf(id) === 'mech' && !!buy(s, id), buyGun = (s, id) => kindOf(id) === 'gun' ? buy(s, id) || 0 : 0, buyMod = (s, id) => kindOf(id) === 'mod' ? buy(s, id) || 0 : 0, buyPilot = (s, id) => kindOf(id) === 'pilot' && !!buy(s, id), buyPaint = (s, id) => kindOf(id) === 'paint' && !!buy(s, id);
export function craft(s, id) { if (!kindOf(id) || once(s, id) || (s.frag[id] || 0) < FRAG_NEED) return false; s.frag[id] -= FRAG_NEED; if (!s.frag[id]) delete s.frag[id]; return add(s, id); }

/* ---------- 升級與工坊 ---------- */
const at = (s, kind, ref) => kind === 'mech' ? s.mechs[ref] : kind === 'gun' ? s.guns[ref] : null, idOf = (s, kind, ref) => kind === 'mech' ? ref : s.guns[ref].id;
export const jobOf = (s, kind, ref) => s.jobs.find(j => j.kind === kind && String(j.ref) === String(ref)) || null;
/* 升級按鈕要的一切：價格、工時、是不是改型、為什麼不能按 */
export function upInfo(s, kind, ref) {
  const o = at(s, kind, ref); if (!o) return { ok: false, why: 'none' }; const id = idOf(s, kind, ref), mkUp = o.lv >= MAXLV; if (mkUp && o.mk >= MAXMK) return { ok: false, why: 'max' };
  const price = mkUp ? mkCost(kind, id, o.mk) : { g: upCost(kind, id, o.lv, o.mk) }, mins = upMins(o.lv, o.mk), to = mkUp ? { lv: 1, mk: o.mk+1 } : { lv: o.lv+1, mk: o.mk }, why = jobOf(s, kind, ref) ? 'busy' : mins && s.jobs.length >= QUEUES ? 'queue' : !afford(s, price) ? 'poor' : null;
  return { ok: !why, why, price, mins, mkUp, to };
}
/* 回傳 'done'（即時）或 'job'（進工坊）；失敗 false */
export function upgrade(s, kind, ref, now) {
  const i = upInfo(s, kind, ref); if (!i.ok || (i.mins && !Number.isFinite(now)) || !pay(s, i.price)) return false; s.daily.st.ups = (s.daily.st.ups || 0)+1;
  if (!i.mins) { Object.assign(at(s, kind, ref), i.to); return 'done'; } s.jobs.push({ kind, ref: kind === 'mech' ? ref : +ref, id: idOf(s, kind, ref), to: i.to, start: now, end: now+i.mins*6e4 }); return 'job';
}
const finish = (s, j) => { const o = at(s, j.kind, j.ref); if (o) Object.assign(o, j.to); s.jobs.splice(s.jobs.indexOf(j), 1); return j; };
export const rushPrice = (s, i, now) => s.jobs[i] ? { k: rushCost(s.jobs[i].end-now) } : null;
export const rush = (s, i, now) => { const p = rushPrice(s, i, now); return p && pay(s, p) ? finish(s, s.jobs[i]) : false; };
/* 每秒叫一次即可：完工入庫、換日、換季。回傳這次發生的事 */
export function tick(s, now, rnd = Math.random) { const done = s.jobs.filter(j => j.end <= now).map(j => finish(s, j)); return { done, season: today(s, now, rnd) }; }
export const specPrice = (s, kind, ref) => { const o = at(s, kind, ref); return o ? specCost(kind, idOf(s, kind, ref), !!o.sp) : null; };
export function setSpec(s, kind, ref, k) { const o = at(s, kind, ref); if (!o || !SPEC[kind][k] || o.sp === k || (o.lv < SPEC_LV && o.mk < 2) || !pay(s, specPrice(s, kind, ref))) return false; o.sp = k; return true; }

/* ---------- 裝備 ---------- */
const find = (s, key, u) => { if (u) for (const m in s.mechs) { const i = s.mechs[m][key].indexOf(+u); if (i >= 0) return [m, i]; } return null; };
export const holder = (s, uid) => find(s, 'w', uid), modHolder = (s, uid) => find(s, 'mods', uid);
export function equip(s, mech, slot, uid) {
  const m = s.mechs[mech], z = MECHS[mech]?.slots[slot]; if (!m || !z || (uid && WEAPONS[s.guns[uid]?.id]?.size !== z[0])) return false;
  if (uid) { const h = holder(s, uid); if (h) s.mechs[h[0]].w[h[1]] = h[0] === mech ? m.w[slot] : null; } m.w[slot] = uid ? +uid : null; return true;
}
export function autoEquip(s, mech) { MECHS[mech].slots.forEach(([z], i) => { if (s.mechs[mech].w[i]) return; const u = Object.keys(s.guns).filter(u => WEAPONS[s.guns[u].id].size === z && !holder(s, u)).sort((a, b) => gunScore(s.guns[b])-gunScore(s.guns[a]))[0]; if (u) s.mechs[mech].w[i] = +u; }); }
/* 同一台不能裝兩件同款模組，避免一路堆同一種加成 */
export function equipMod(s, mech, slot, uid) {
  const m = s.mechs[mech]; if (!m || slot < 0 || slot >= m.mods.length || (uid && !s.mods[uid])) return false; if (uid && m.mods.some((u, i) => u && i !== slot && u !== +uid && s.mods[u].id === s.mods[uid].id)) return false;
  if (uid) { const h = modHolder(s, uid); if (h) s.mechs[h[0]].mods[h[1]] = h[0] === mech ? m.mods[slot] : null; } m.mods[slot] = uid ? +uid : null; return true;
}
export const upMod = (s, uid) => { const m = s.mods[uid]; if (!m || m.lv >= MODMAX || !pay(s, modCost(m.lv))) return false; m.lv++; return true; };
const SCRAP = [0, 15, 40, 90, 200]; export const scrapValue = (s, uid) => { const m = s.mods[uid]; let p = m ? SCRAP[MODULES[m.id].t] : 0; if (m) for (let i = 1; i < m.lv; i++) p += modCost(i).p*.6; return Math.round(p); };
export const scrapMod = (s, uid) => { if (!s.mods[uid] || modHolder(s, uid)) return false; const p = scrapValue(s, uid); delete s.mods[uid]; s.p += p; return p; };
export function assignPilot(s, mech, id) { const m = s.mechs[mech], p = id && s.pilots[id]; if (!m || (id && !p)) return false; if (m.pilot) s.pilots[m.pilot].on = null; if (p) { if (p.on) s.mechs[p.on].pilot = null; p.on = mech; } m.pilot = id || null; return true; }
export const upPilot = (s, id) => { const p = s.pilots[id]; if (!p || p.lv >= PILOTMAX || !pay(s, pilotCost(p.lv))) return false; p.lv++; return true; };
/* 伴機：每種一架，掛到哪台就從原本那台移過來 */
export function assignWing(s, mech, id) { const m = s.mechs[mech], p = id && s.wings[id]; if (!m || (id && !p)) return false; if (m.wing) s.wings[m.wing].on = null; if (p) { if (p.on) s.mechs[p.on].wing = null; p.on = mech; } m.wing = id || null; return true; }
export const upWing = (s, id) => { const p = s.wings[id]; if (!p || p.lv >= WINGMAX || !pay(s, wingCost(p.lv))) return false; p.lv++; return true; };
export const setPaint = (s, mech, id) => { if (!s.mechs[mech] || !paintOf(id) || !s.paints.includes(paintKey(id))) return false; s.mechs[mech].paint = id; return true; };
/* 巨像有自己的機位，不佔三個出戰位 */
export const setCol = (s, id) => { if (!isCol(id) || !s.mechs[id]) return false; s.col = id; return true; };
export function setBay(s, i, id) { if (!s.mechs[id] || isCol(id) || i < 0 || i >= BAYS || (i > 1 && !s.bay3)) return false; const j = s.bays.indexOf(id); if (j >= 0) s.bays[j] = s.bays[i]; s.bays[i] = id; return true; }
export const openBay = s => { if (s.bay3 || !pay(s, { g: BAY3_COST })) return false; s.bay3 = true; return true; };

/* 戰鬥與評分用的整備單。沒裝武器的機甲不能上場，避免進場才發現打不了 */
export const entry = (s, id) => { const m = s.mechs[id]; return m && { id, lv: m.lv, mk: m.mk, sp: m.sp, paint: m.paint, mods: m.mods.map(u => u ? { ...s.mods[u] } : null), pilot: m.pilot ? { id: m.pilot, lv: s.pilots[m.pilot].lv } : null, wing: m.wing ? { id: m.wing, lv: s.wings[m.wing].lv } : null, w: m.w.map(u => u ? { ...s.guns[u] } : null) }; };
export const squad = s => s.bays.slice(0, s.bay3 ? BAYS : BAYS-1).filter(id => id && s.mechs[id]).map(id => entry(s, id)).filter(m => m.w.some(Boolean));
/* 這一場帶的巨像；沒裝武器就不帶 */
export const titan = s => { const e = s.mechs[s.col] && entry(s, s.col); return e && e.w.some(Boolean) ? e : null; };
export const stats = e => { if (!e) return { score: 0, dps: 0, hp: 0 }; const t = total(e); return { score: score(e), dps: Math.round(e.w.reduce((a, g) => a+(g ? gunScore(g, t) : 0), 0)*(MECHS[e.id].out || 1)), hp: Math.round(MECHS[e.id].hp*power(e.lv, e.mk)*(1+(t.hp||0))) }; };

/* ---------- 試裝與一鍵購買 ----------
   build = { w: [武器 id | null | undefined], paint, wing }。undefined 維持原樣，null 卸下。伴機每種只有一架，掛在別台身上的會移過來。
   已裝著的沿用；倉庫有閒置的拿最強那把；裝在別台身上的不搶，另買一把並標出 other */
export function tryBuild(s, mech, build = {}) {
  const D = MECHS[mech]; if (!D) return { ok: false, why: 'none' }; const own = s.mechs[mech], price = { g: 0, k: 0 }, items = [], w = [], used = new Set(), base = own || newMech(mech);
  const need = (id, x) => { const p = priceOf(id); price.g += p.g || 0; price.k += p.k || 0; items.push({ kind: kindOf(id), id, price: p, ...x }); };
  if (!own) need(mech, {}); const want = D.slots.map((_, i) => { const x = build.w?.[i]; return x === undefined ? (base.w[i] ? s.guns[base.w[i]].id : null) : x; });
  for (const [i, id] of want.entries()) if (id && WEAPONS[id]?.size !== D.slots[i][0]) return { ok: false, why: 'size', slot: i };
  want.forEach((id, i) => { if (id && base.w[i] && s.guns[base.w[i]].id === id) { w[i] = { uid: base.w[i] }; used.add(base.w[i]); } });
  const free = id => Object.keys(s.guns).map(Number).filter(u => { const h = holder(s, u); return s.guns[u].id === id && !used.has(u) && (!h || h[0] === mech); }).sort((a, b) => gunScore(s.guns[b])-gunScore(s.guns[a]))[0];
  want.forEach((id, i) => { if (w[i]) return; if (!id) { w[i] = null; return; } const u = free(id); if (u) { used.add(u); w[i] = { uid: u }; } else { const o = Object.keys(s.guns).find(u => s.guns[u].id === id && holder(s, u) && holder(s, u)[0] !== mech); w[i] = { buy: id }; need(id, { slot: i, ...(o ? { other: holder(s, o)[0] } : {}) }); } });
  const paint = build.paint || base.paint; const pk = paintKey(paint); if (!paintOf(paint)) return { ok: false, why: 'paint' }; if (!s.paints.includes(pk)) need(pk, {}); const wing = build.wing === undefined ? base.wing : build.wing; if (wing && !WINGS[wing]) return { ok: false, why: 'wing' }; if (wing && !s.wings[wing]) need(wing, {});
  const e = { id: mech, lv: base.lv, mk: base.mk, sp: base.sp, paint, mods: base.mods.map(u => u ? { ...s.mods[u] } : null), pilot: base.pilot ? { id: base.pilot, lv: s.pilots[base.pilot].lv } : null, wing: wing ? { id: wing, lv: s.wings[wing]?.lv || 1 } : null, w: w.map(x => !x ? null : x.uid ? { ...s.guns[x.uid] } : newGun(x.buy)) };
  return { ok: true, price, items, w, paint, wing, afford: afford(s, price), entry: e, before: stats(own ? entry(s, mech) : null), after: stats(e) };
}
/* 還沒買的機甲也要看得到完整樣貌：先拿倉庫閒置的武器，不夠就挑同階最合適的一把來搭 */
export function suggest(s, mech) {
  const D = MECHS[mech], used = new Set(); return { w: D.slots.map(([z]) => {
    const u = Object.keys(s.guns).filter(u => WEAPONS[s.guns[u].id].size === z && !used.has(u) && !holder(s, +u)).sort((a, b) => gunScore(s.guns[b])-gunScore(s.guns[a]))[0]; if (u) { used.add(u); return s.guns[u].id; }
    return Object.keys(WEAPONS).filter(i => WEAPONS[i].size === z && WEAPONS[i].t <= D.t).sort((a, b) => WEAPONS[b].t-WEAPONS[a].t || ((mech.length+a.length) % 3)-((mech.length+b.length) % 3) || worth({ id: b, lv: 1, mk: 1 }, {})-worth({ id: a, lv: 1, mk: 1 }, {}))[0]; }) };
}
/* 整套一次結帳：錢不夠就什麼都不動 */
export function buyBuild(s, mech, build) {
  const t = tryBuild(s, mech, build); if (!t.ok || !pay(s, t.price)) return false; if (!s.mechs[mech]) add(s, mech); if (!s.paints.includes(paintKey(t.paint))) s.paints.push(paintKey(t.paint));
  const m = s.mechs[mech], ids = t.w.map(x => !x ? null : x.uid || add(s, x.buy)); m.w = m.w.map(() => null); ids.forEach((u, i) => { if (u) { const h = holder(s, u); if (h) s.mechs[h[0]].w[h[1]] = null; m.w[i] = u; } }); m.paint = t.paint; if (t.wing && !s.wings[t.wing]) add(s, t.wing); if ((t.wing || null) !== (m.wing || null)) assignWing(s, mech, t.wing || null); return t;
}

/* ---------- 補給箱 ---------- */
function one(s, id, rnd) { const x = roll(id, s.pity[id] || 0, rnd); s.pity[id] = x.top ? 0 : (s.pity[id] || 0)+1; const [r] = grant(s, [x.give === 'item' ? { give: 'item', id: x.id } : x.give === 'frag' ? { give: 'frag', id: x.id, n: x.n } : { give: x.give, n: x.n }], rnd); return [{ ...r, row: x.row, top: x.top, forced: x.forced }]; }
export const freeReady = (s, now) => dayOf(now) > s.freeDay;
/* n 為 1 或 10（十箱九折）。free 只限有標 free 的箱，每天一次 */
export function openCrate(s, id, { n = 1, free = false, now = 0, rnd = Math.random } = {}) {
  const c = CRATES[id]; if (!c || (n !== 1 && n !== 10)) return false; if (free) { if (!c.free || n !== 1 || !freeReady(s, now)) return false; s.freeDay = dayOf(now); } else if (!pay(s, bulkPrice(id, n))) return false;
  const out = []; for (let i = 0; i < n; i++) out.push(...one(s, id, rnd)); return out;
}

/* ---------- 每日、登入、賽季 ---------- */
/* 只往前換日：把時鐘調回去不會重抽任務 */
export function today(s, now, rnd = Math.random) {
  const d = dayOf(now); if (d > s.daily.day) s.daily = { day: d, list: tasksFor(d), st: {}, got: [] }; if (d > s.deal.day) s.deal = { day: d, list: dealsFor(d, [...Object.keys(s.mechs), ...Object.keys(s.pilots), ...Object.keys(s.wings), ...s.paints]), got: [] };
  const n = seasonOf(d); if (n <= s.pass.season) return null; let got = null;
  if (s.pass.season >= 0) got = [...claimable(s)].flatMap(([t, k]) => claimPass(s, t, k, rnd) || []);      // 換季時把沒領的自動補發
  s.pass = { season: n, xp: 0, prem: false, free: [], paid: [] }; return got && got.length ? got : null;
}
export const taskState = s => s.daily.list.map((id, i) => { const o = taskOf(id), t = { ...o, give: boost(o.give, vetOf(s.xp).bonus) }, v = Math.min(t.n, Math.floor(s.daily.st[t.stat] || 0)); return { ...t, i, v, done: v >= t.n, got: s.daily.got.includes(i) }; });
export function claimTask(s, i, rnd) { const t = taskState(s)[i]; if (!t || !t.done || t.got) return false; s.daily.got.push(i); s.pass.xp += t.xp; return grant(s, t.give, rnd); }
/* 連續登入七天一輪，斷一天從頭 */
export const loginState = (s, now) => { const d = dayOf(now), ready = d > s.login.day, next = s.login.day && dayNo(d)-dayNo(s.login.day) === 1 ? s.login.n % 7+1 : 1; return { ready, day: ready ? next : s.login.n }; };
export function claimLogin(s, now, rnd) { const l = loginState(s, now); if (!l.ready) return false; s.login = { day: dayOf(now), n: l.day }; return grant(s, LOGIN[l.day-1], rnd); }
export const buyDeal = (s, i) => { const d = s.deal.list[i]; if (!d || s.deal.got.includes(i)) return false; const r = buy(s, d.id, d.price); if (!r) return false; s.deal.got.push(i); return r; };
export const claimable = s => { const o = []; for (let t = 1; t <= passTier(s.pass.xp); t++) { if (!s.pass.free.includes(t)) o.push([t, 'free']); if (s.pass.prem && !s.pass.paid.includes(t)) o.push([t, 'prem']); } return o; };
export function claimPass(s, tier, track, rnd) { const L = track === 'prem' ? s.pass.paid : track === 'free' ? s.pass.free : null; if (!L || !(tier >= 1 && tier <= passTier(s.pass.xp)) || !PASS_REWARDS[tier-1] || L.includes(tier) || (track === 'prem' && !s.pass.prem)) return false; L.push(tier); return grant(s, PASS_REWARDS[tier-1][track], rnd); }
export const buyPass = s => { if (s.pass.prem || !pay(s, PASS.price)) return false; s.pass.prem = true; return true; };
export const cardOn = (s, now) => s.card.until > now;
export const claimCard = (s, now) => { if (!cardOn(s, now) || dayOf(now) <= s.card.day) return false; s.card.day = dayOf(now); s.k += CARD_DAILY; return [{ give: 'k', n: CARD_DAILY }]; };

/* ---------- 儲值入帳 ----------
   只收伺服器回來且狀態為 paid 的訂單；同一個訂單編號永遠只生效一次 */
export const skuOpen = (s, id) => !!skuOf(id) && !(skuOf(id).once && s.starter);
export function applyOrder(s, o, now, rnd) {
  const k = o && skuOf(o.sku); if (!k || o.status !== 'paid' || typeof o.id !== 'string' || o.id.length < 8 || s.orders.some(x => x.id === o.id)) return false;
  s.orders.push({ id: o.id, sku: k.id, at: now }); if (k.once) { s.starter = true; return grant(s, k.give, rnd); }
  if (k.days) { s.card.until = Math.max(now, s.card.until)+k.days*DAY; return grant(s, [{ give: 'k', n: k.k }]); }
  const dbl = !s.topped[k.id]; s.topped[k.id] = true; return grant(s, [{ give: 'k', n: k.k*(dbl ? 2 : 1), dbl }]);
}

/* ---------- 戰後結算 ---------- */
export function settle(s, st, { win = false, draw = false, gain } = {}, now, rnd = Math.random) {
  today(s, now); if (gain === undefined) gain = Math.max(0, ...squad(s).map(e => total(e).gain || 0)); const r = reward(st, win, draw, gain, cardOn(s, now)), v0 = vetOf(s.xp), was = { rank: rankOf(s.r), tier: passTier(s.pass.xp), vet: v0 }; for (const c of ['g', 'p']) r[c] = Math.round(r[c]*(1+v0.bonus));
  s.g += r.g; s.k += r.k; s.p += r.p; s.r = Math.max(0, s.r+r.r); s.games++; if (win) s.wins++; s.run = win ? Math.max(0, s.run)+1 : draw ? 0 : Math.min(0, s.run)-1; s.pass.xp += r.xp; s.xp += r.xp;
  const T = s.daily.st; for (const [k, v] of [['games', 1], ['wins', win ? 1 : 0], ['kills', st.kills], ['caps', st.caps], ['dmg', st.dmg], ['heal', st.heal]]) T[k] = (T[k] || 0)+(v || 0);
  const vet = vetOf(s.xp), ups = [], runs = RUNS.find(([n]) => n === T.games); for (let l = v0.lv+1; l <= vet.lv; l++) ups.push(...vetGift(l));
  const cut = s.jobs.length ? shopCut(vet.lv) : 0; for (const j of s.jobs) j.end -= cut*6e4;
  return { ...r, gain, was, vet, cut, ups: ups.length ? grant(s, ups, rnd) : [], runs: runs ? grant(s, boost(runs[1], vet.bonus), rnd) : [], today: T.games, rank: rankOf(s.r), tier: passTier(s.pass.xp), tasks: taskState(s) };
}
