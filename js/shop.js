/* 商城的全部定價與機率。介面公布的數字和開箱用的是同一張表，不存在第二份。
   這裡只有資料與純函式；真正改動存檔的動作都在 save.js。 */
import { MECHS, WEAPONS, MODULES, PILOTS, WINGS, MECH_IDS, WEAPON_IDS, MODULE_IDS, PILOT_IDS, WING_IDS } from './data.js';
import { rng } from './math.js';

/* ---------- 塗裝 ---------- */
const P = (name, jp, t, price, base, second, accent, rough, metal, desc) => ({ name, jp, t, tier: t, price, base, second, accent, rough, metal, desc });
export const PAINTS = {
  primer:   P('FACTORY', '出廠塗裝', 1, { g: 0 }, '#6f7478', '#3b4044', '#c8792c', .62, .55, '各機原廠配色。'),
  sandline: P('SANDLINE', 'サンドライン', 1, { g: 9000 }, '#a8926a', '#5d5240', '#e0d3b0', .78, .25, '沙塵帶制式塗裝，褪色也看不出來。'),
  nightops: P('NIGHT OPS', 'ナイトオプス', 1, { g: 14000 }, '#23282d', '#14171a', '#7fae3a', .7, .35, '夜間滲透用的消光黑，只留一條識別綠。'),
  oxide:    P('RED OXIDE', 'レッドオキサイド', 1, { g: 18000 }, '#7d3324', '#332421', '#d9b48a', .74, .4, '防鏽紅底漆直接上場，粗獷耐髒。'),
  glacier:  P('GLACIER', 'グレイシャー', 2, { g: 42000 }, '#c9d3d8', '#56646d', '#2f8fd0', .42, .5, '極地冷白配鋼藍，遠看像一塊會走的冰。'),
  hazard:   P('HAZARD LINE', 'ハザード', 2, { g: 56000 }, '#d59a1c', '#1f2022', '#f2efe6', .55, .4, '工地警示黃黑。讓對手知道該閃開。'),
  viper:    P('VIPER', 'ヴァイパー', 2, { k: 90 }, '#3f5a35', '#1e2a22', '#c6e04a', .5, .45, '毒蛇綠鱗片雙色，專給腐蝕配裝。'),
  crimson:  P('CRIMSON ACE', 'クリムゾンエース', 3, { k: 180 }, '#9c1420', '#26181b', '#f0c46a', .3, .6, '王牌駕駛專用紅。敵人會先打你。'),
  shiden:   P('SHIDEN', '紫電', 3, { k: 200 }, '#3d2f73', '#17162a', '#8fd8ff', .26, .7, '深紫金屬漆，邊緣帶一道電弧藍。'),
  yukikaze: P('YUKIKAZE', '雪風', 3, { k: 220 }, '#eef1f4', '#8d99a6', '#d4303a', .22, .55, '珍珠白配朱紅識別帶，試作機的配色。'),
  oni:      P('ONI', '鬼', 4, { k: 360 }, '#151316', '#5c0f14', '#ff5a1f', .18, .85, '黑鉻打底，接縫透出熔鐵般的橘紅。'),
  aurum:    P('AURUM', 'オーラム', 4, { k: 480 }, '#c79a3a', '#2a2118', '#fff1c4', .14, 1, '全機鍍金。擋不了子彈，擋得了質疑。'),
  custom:   P('CUSTOM WORKS', 'カスタム', 4, { k: 600 }, '#5a6f82', '#1c2126', '#ff7a2c', .32, .6, '三個色塊與漆面全部自己調，隨時能改，不限次數。'),
};
/* 自訂塗裝存成字串 c:主色:副色:識別色:漆面，任何要用顏色的地方都走 paintOf */
export const FINISH = { m: ['消光', .85, .1], s: ['緞面', .42, .55], g: ['亮光', .2, .25], c: ['鏡面金屬', .1, 1] };
let cus = {}, cn = 0; export const paintKey = id => typeof id === 'string' && id.startsWith('c:') ? 'custom' : id;
export const paintOf = id => { if (Object.hasOwn(PAINTS, id)) return PAINTS[id]; const m = /^c:([0-9a-f]{6}):([0-9a-f]{6}):([0-9a-f]{6}):([msgc])$/.exec(id); if (!m) return null; if (cus[id]) return cus[id]; if (++cn > 500) { cus = {}; cn = 1; } const f = FINISH[m[4]]; return cus[id] = { ...PAINTS.custom, base: '#'+m[1], second: '#'+m[2], accent: '#'+m[3], rough: f[1], metal: f[2] }; };
export const PAINT_IDS = Object.keys(PAINTS);

/* 全部道具 id 不重複，靠 id 就能判斷種類。碎片也用同一個 id 記帳 */
const CAT = { mech: MECHS, gun: WEAPONS, mod: MODULES, pilot: PILOTS, paint: PAINTS, wing: WINGS };
export const kindOf = id => Object.keys(CAT).find(k => Object.hasOwn(CAT[k], id)) || null;
export const itemOf = id => CAT[kindOf(id)]?.[id] || null;
export const FRAG_NEED = 100;

/* 模組與駕駛員也能直接買，補給箱只是另一條路 */
const MOD_P = [0, { g: 9000 }, { g: 26000 }, { k: 160 }, { k: 420 }], PILOT_P = [0, { g: 12000 }, { g: 38000 }, { k: 220 }, { k: 560 }];
export const priceOf = id => { const k = kindOf(id), o = itemOf(id); if (!k) return null; if (k === 'mod') return MOD_P[o.t]; if (k === 'pilot') return PILOT_P[o.t]; if (k === 'gun' && o.price.g === 0) return { g: { L: 2400, M: 4800, H: 9600 }[o.size] }; return o.price; };

/* ---------- 補給箱 ----------
   w 是萬分比，每箱加總必為 10000。top 是保底列：連續 pity-1 箱沒中，下一箱必出 */
const pool = (ids, ...t) => ids.filter(i => t.includes(itemOf(i).t));
const guns = (...t) => pool(WEAPON_IDS, ...t).filter(i => WEAPONS[i].price.g !== 0), mechs = (...t) => pool(MECH_IDS, ...t).filter(i => MECHS[i].price.g !== 0), mods = (...t) => pool(MODULE_IDS, ...t), pils = (...t) => pool(PILOT_IDS, ...t), wngs = (...t) => pool(WING_IDS, ...t), pnts = (...t) => pool(PAINT_IDS, ...t).filter(i => PAINTS[i].price.g !== 0);
export const CRATES = {
  scav: { name: 'SCAV CASE', jp: 'スカベンジ', price: { g: 6000 }, pity: 20, free: true, desc: '廢墟裡撿回來的標準箱。每天第一箱免費。', table: [
    { w: 3400, give: 'g', n: 3500, label: '廢鋼 3,500' }, { w: 2300, give: 'p', n: 25, label: '合金零件 25' }, { w: 2200, give: 'frag', n: 10, ids: [...guns(1, 2), ...mechs(1, 2)], label: '制式／精銳武器或機甲碎片 10' },
    { w: 1100, give: 'item', ids: mods(1), label: '制式模組' }, { w: 600, give: 'item', ids: guns(1), label: '制式武器' }, { w: 400, give: 'item', top: true, ids: [...guns(2), ...mods(2)], label: '精銳武器或模組' }] },
  strike: { name: 'STRIKE CRATE', jp: 'ストライク', price: { k: 60 }, pity: 20, desc: '前線戰團的補給，以武器與模組為主。', table: [
    { w: 2600, give: 'p', n: 80, label: '合金零件 80' }, { w: 2600, give: 'frag', n: 15, ids: guns(2, 3), label: '精銳／尖端武器碎片 15' }, { w: 1900, give: 'item', ids: mods(1, 2), label: '制式／精銳模組' },
    { w: 1300, give: 'item', ids: guns(2), label: '精銳武器' }, { w: 1000, give: 'item', ids: [...pils(1, 2), ...pnts(1, 2), ...wngs(1, 2)], label: '駕駛員、塗裝或伴機' }, { w: 600, give: 'item', top: true, ids: [...guns(3), ...mods(3)], label: '尖端武器或模組' }] },
  zero: { name: 'ZERO VAULT', jp: '零式保管庫', price: { k: 150 }, pity: 25, desc: '封存的原型機庫。尖端與原型裝備只在這裡集中出現。', table: [
    { w: 3000, give: 'frag', n: 25, ids: [...guns(3, 4, 5), ...mechs(3, 4, 5)], label: '尖端以上武器或機甲碎片 25' }, { w: 2200, give: 'item', ids: mods(2, 3), label: '精銳／尖端模組' }, { w: 1800, give: 'item', ids: guns(3), label: '尖端武器' },
    { w: 1300, give: 'item', ids: [...pils(2, 3), ...pnts(3), ...wngs(3)], label: '精銳／尖端駕駛員、塗裝或伴機' }, { w: 1200, give: 'item', ids: mechs(2, 3), label: '精銳／尖端機甲' }, { w: 500, give: 'item', top: true, ids: [...guns(4, 5), ...mechs(4, 5), ...mods(4), ...pils(4), ...pnts(4), ...wngs(4)], label: '原型或次世代裝備（任一種）' }] },
};
export const CRATE_IDS = Object.keys(CRATES);
export const bulkPrice = (id, n) => { const p = CRATES[id].price, m = n >= 10 ? n*.9 : n; return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.round(v*m)])); };
/* 抽一箱。since 是距離上次保底列的箱數；rnd 回傳 [0,1)。先決定列，再從該列名單均勻抽一件 */
export function roll(id, since, rnd) {
  const c = CRATES[id], topI = c.table.findIndex(r => r.top); let i = topI, forced = since >= c.pity-1;
  if (!forced) { let x = Math.floor(rnd()*10000); i = c.table.findIndex(r => (x -= r.w) < 0); }
  const r = c.table[i]; return { row: i, top: !!r.top, forced, give: r.give, n: r.n || 1, id: r.ids ? r.ids[Math.floor(rnd()*r.ids.length)] : null };
}
/* 給玩家看的機率：基礎機率、單件機率、含保底的長期平均。全部由 table 算出 */
export function odds(id) {
  const c = CRATES[id], p = c.table.find(r => r.top).w/10000, eff = p/(1-Math.pow(1-p, c.pity));
  return { pity: c.pity, topEff: eff*100, rows: c.table.map(r => ({ label: r.label, pct: r.w/100, eff: (r.top ? eff : r.w/10000*(1-eff)/(1-p))*100, top: !!r.top, ids: r.ids || null, each: r.ids ? r.w/100/r.ids.length : null })) };
}
/* 重複的機甲、駕駛員、塗裝折成鈾晶與合金零件；武器和模組可持有多件，不折 */
export const DUPE = { mech: [0, { p: 200 }, { p: 400 }, { k: 150 }, { k: 400 }, { k: 900 }], pilot: [0, { p: 60 }, { p: 120 }, { k: 70 }, { k: 180 }], paint: [0, { p: 40 }, { k: 30 }, { k: 60 }, { k: 130 }], wing: [0, { p: 60 }, { p: 140 }, { k: 90 }, { k: 210 }] };
export const dupeOf = id => DUPE[kindOf(id)]?.[itemOf(id).t] || null;

/* ---------- 儲值 ----------
   價格單位是美分。伺服器有自己的一份價目，測試會比對兩邊一致；實收以伺服器為準 */
export const CARD_DAYS = 30, CARD_DAILY = 40;
export const SKUS = [
  { id: 'k80', usd: 99, k: 80, name: '80 鈾晶' }, { id: 'k260', usd: 299, k: 260, name: '260 鈾晶' }, { id: 'k460', usd: 499, k: 460, name: '460 鈾晶' }, { id: 'k980', usd: 999, k: 980, name: '980 鈾晶' }, { id: 'k2100', usd: 1999, k: 2100, name: '2,100 鈾晶' }, { id: 'k5600', usd: 4999, k: 5600, name: '5,600 鈾晶' },
  { id: 'starter', usd: 199, once: true, name: 'ROOKIE LOADOUT', give: [{ give: 'k', n: 240 }, { give: 'g', n: 30000 }, { give: 'item', id: 'jackal' }, { give: 'item', id: 'trio' }, { give: 'item', id: 'plate' }, { give: 'item', id: 'sable' }] },
  { id: 'card', usd: 499, k: 300, days: CARD_DAYS, name: 'FRONTLINE CARD', desc: `立即 300 鈾晶，之後 ${CARD_DAYS} 天每天領 ${CARD_DAILY} 鈾晶，期間戰利 +50%` },
];
export const skuOf = id => SKUS.find(s => s.id === id) || null;

/* ---------- 每日與賽季 ---------- */
const DAY = 864e5, two = n => String(n).padStart(2, '0');
export const dayOf = now => { const d = new Date(now); return `${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`; };
export const dayNo = day => Math.round(Date.UTC(+day.slice(0, 4), +day.slice(5, 7)-1, +day.slice(8, 10))/DAY);
const seedOf = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };
const draw = (r, a, n) => { const b = [...a], o = []; while (o.length < n && b.length) o.push(b.splice(Math.floor(r()*b.length), 1)[0]); return o; };

export const TASKS = [
  { id: 'play3', stat: 'games', n: 3, name: '出擊 3 場', give: [{ give: 'g', n: 4000 }], xp: 150 }, { id: 'win1', stat: 'wins', n: 1, name: '贏下 1 場', give: [{ give: 'k', n: 8 }], xp: 150 }, { id: 'win3', stat: 'wins', n: 3, name: '贏下 3 場', give: [{ give: 'k', n: 20 }], xp: 250 },
  { id: 'kill5', stat: 'kills', n: 5, name: '擊毀 5 台機甲', give: [{ give: 'p', n: 30 }], xp: 150 }, { id: 'kill10', stat: 'kills', n: 10, name: '擊毀 10 台機甲', give: [{ give: 'k', n: 12 }], xp: 250 }, { id: 'cap4', stat: 'caps', n: 4, name: '佔領信標 4 次', give: [{ give: 'g', n: 5000 }], xp: 150 },
  { id: 'dmg100', stat: 'dmg', n: 100000, name: '造成 100,000 傷害', give: [{ give: 'g', n: 5000 }], xp: 150 }, { id: 'heal10', stat: 'heal', n: 10000, name: '修復 10,000 裝甲', give: [{ give: 'p', n: 40 }], xp: 200 }, { id: 'up2', stat: 'ups', n: 2, name: '進行 2 次升級', give: [{ give: 'p', n: 25 }], xp: 100 },
];
export const taskOf = id => TASKS.find(t => t.id === id);
export const tasksFor = day => draw(rng(seedOf('task'+day)), TASKS, 3).map(t => t.id);

export const LOGIN = [[{ give: 'g', n: 3000 }], [{ give: 'p', n: 40 }], [{ give: 'k', n: 20 }], [{ give: 'g', n: 8000 }], [{ give: 'item', id: 'loader' }], [{ give: 'k', n: 40 }], [{ give: 'crate', id: 'strike', n: 1 }, { give: 'k', n: 30 }]];

/* 今日特價：三件各自不同類，折扣 25–45%。own 是已擁有而不能重複的 id */
export function dealsFor(day, own = []) {
  const r = rng(seedOf('deal'+day)), has = new Set(own), off = p => { const o = 25+Math.floor(r()*5)*5; return { off: o, price: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Math.max(1, Math.round(v*(100-o)/100/(k === 'g' ? 100 : 1))*(k === 'g' ? 100 : 1))])) }; };
  const L = [guns(1, 2, 3, 4), [...mechs(1, 2, 3, 4), ...pils(1, 2, 3, 4), ...wngs(1, 2, 3, 4)].filter(i => !has.has(i)), [...mods(1, 2, 3, 4), ...pnts(1, 2, 3, 4)].filter(i => !has.has(i))];
  return L.map(a => draw(r, a, 1)[0]).filter(Boolean).map(id => ({ id, ...off(priceOf(id)) }));
}

/* 通行證 28 天一季，30 階；免費線人人可領，進階線用鈾晶開 */
export const PASS = { name: 'IRON DOCTRINE', jp: '鋼鉄教範', days: 28, tiers: 30, xp: 800, price: { k: 680 } };
export const seasonOf = day => Math.floor(dayNo(day)/PASS.days);
export const seasonLeft = day => PASS.days-dayNo(day)%PASS.days;
const free = i => i === 30 ? [{ give: 'crate', id: 'zero', n: 1 }] : i % 10 === 0 ? [{ give: 'crate', id: 'strike', n: 1 }] : i % 5 === 0 ? [{ give: 'k', n: 25 }] : i % 3 === 0 ? [{ give: 'p', n: 35+i*2 }] : [{ give: 'g', n: 1500+i*250 }];
const PREM = { 1: { give: 'item', id: 'hazard' }, 5: { give: 'item', id: 'brace' }, 10: { give: 'item', id: 'tesla' }, 15: { give: 'item', id: 'vesna' }, 20: { give: 'item', id: 'shiden' }, 25: { give: 'item', id: 'capac' }, 30: { give: 'item', id: 'volt' } };
const prem = i => PREM[i] ? [PREM[i], { give: 'k', n: 40 }] : i % 4 === 0 ? [{ give: 'k', n: 60 }] : i % 4 === 2 ? [{ give: 'p', n: 80+i*4 }] : [{ give: 'g', n: 5000+i*500 }];
export const PASS_REWARDS = Array.from({ length: PASS.tiers }, (_, i) => ({ tier: i+1, free: free(i+1), prem: prem(i+1) }));
export const passTier = xp => Math.min(PASS.tiers, Math.floor(xp/PASS.xp));
