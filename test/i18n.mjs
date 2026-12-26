/* 三語驗證：字典收錄齊全、佔位符數量對得上、實際會組出來的句子與整份介面都翻得出來。
   node --expose-internals --no-warnings test/i18n.mjs */
import assert from 'node:assert/strict';
import { keys, norm } from '../tools/i18n_keys.mjs';
import { D } from '../js/dict.js';
import { load, tr, miss } from '../js/i18n.js';
import { MECHS, WEAPONS, ABILITIES, MODULES, PILOTS, SLOT, TIER, FAMS, SPEC, MKB, MKN, RANKS, MODMAX, PILOTMAX, MECH_IDS, WEAPON_IDS, MODULE_IDS, PILOT_IDS, WINGS, WING_IDS, bonusText, pctOf } from '../js/data.js';
import { CRATES, CRATE_IDS, PAINT_IDS, TASKS, SKUS, dupeOf } from '../js/shop.js';
import { MODES } from '../js/battle.js';
import { getMap, MAP_IDS } from '../js/maps.js';
const HAN = /[\u3400-\u9fff]/, KANA = /[\u3040-\u30ff]/;

/* ---------- 字典本身 ---------- */
{ const L = [...keys].filter(([k]) => !Object.hasOwn(D, k)).map(([k, f]) => `${f}\t${k}`); assert.equal(L.length, 0, '沒翻：\n'+L.join('\n')); }
for (const [k, v] of Object.entries(D)) {
  assert(Array.isArray(v) && v.length === 2 && v.every(x => typeof x === 'string' && x.trim()), `「${k}」要有英日兩句`); assert(!HAN.test(v[0]) && !KANA.test(v[0]), `「${k}」英文含漢字或假名：${v[0]}`);
  for (const [i, t] of v.entries()) for (const c of '*#') {
    const n = k.split(c).length-1, m = [...t.matchAll(c === '*' ? /\*(\d)?/g : /#(\d)?/g)], num = m.filter(x => x[1]).map(x => +x[1]).sort(); assert.equal(m.length, n, `「${k}」${i ? '日' : '英'}文的 ${c} 數量不同：${t}`);
    if (num.length) assert.deepEqual(num, Array.from({ length: n }, (_, j) => j+1), `「${k}」編號要從 1 連續且全部編號：${t}`);
  }
}

/* ---------- 會組出來的句子 ---------- */
const S1 = [], add = (...a) => S1.push(...a), types = ['機砲', '火箭', '導彈', '曲射砲', '噴火器', '持續光束', '霰彈砲', '蓄能砲', '能量砲', '轉管機砲'];
for (const w of Object.values(WEAPONS)) { const f = FAMS[w.fam][0]; add(w.desc, w.jp, `${f}系列`, `${f}共鳴 ×3　全傷害 +7%`, `購買 ${w.name}`, `${w.name} 損壞`, `${w.name} 碎片 ×15`, `被 Rivet_77 的 ${w.name} 擊毀`, `${w.name} 升到 5 級`, `${w.name} 改裝為 MK II`); for (const t of types) add(`${f} · ${t} · ${w.range} m`, `${SLOT[w.size]}型 · ${t}`); }
for (const m of Object.values(MECHS)) { const A = ABILITIES[m.abi]; add(m.desc, m.jp, `${m.code} · ${m.cls}`, `${m.code} · ${m.cls} · `, `${m.code} · 7 級`, `${m.code} · MK II 7 級`, A.name, A.desc, `${A.desc}。冷卻 ${A.cd} 秒`, `擊毀 ${m.name}`, `與主力 ${m.name} 比較`, `在 ${m.name} 上`); }
for (const t of TIER.slice(1)) for (const k of ['機甲', '武器', '模組', '駕駛員', '塗裝']) add(t+k, `${t}${k} · 保底`);
for (const M of Object.values(MODULES)) for (const lv of [1, MODMAX]) { const b = bonusText(pctOf(M.b, lv)); add(b, `${M.name} ${lv}`, `${lv} 級 ${b}`, `${b} · 在 KESTREL`); }
for (const P of Object.values(PILOTS)) for (const lv of [1, PILOTMAX]) add(`「${P.line}」`, P.role, bonusText(pctOf(P.b, lv)), `${lv}/${PILOTMAX} 級`, `${lv}/${PILOTMAX} 級 · 駕駛 LONGBOW`);
for (const k of ['mech', 'gun']) { for (const x of Object.values(SPEC[k])) { const b = bonusText(x.b); add(x.name, b, b.replace(/、/g, ' '), `專精「${x.name}」`, `${b}。之後可以用鈾晶更換路線。`, `${b}。更換路線不退還之前的費用。`); } for (const b of MKB[k].filter(Boolean)) add(bonusText(b), `換裝外觀，${bonusText(b)}`); }
for (const r of RANKS) for (const n of ['', ' I', ' II', ' III']) add(r+n, `晉升 ${r}${n}`, `降為 ${r}${n}`);
for (const c of Object.values(CRATES)) { add(c.desc, c.jp, `${c.name} 機率`); for (const r of c.table) add(r.label, `箱必出 ${r.label}`); }
const CUR = { g: '廢鋼', k: '鈾晶', p: '合金零件' }, give = x => x.give === 'item' ? 'KESTREL' : x.give === 'crate' ? `SCAV CASE ×${x.n}` : `${CUR[x.give]} ${x.n.toLocaleString('en-US')}`;
for (const t of TASKS) add(t.name, `1,200/${t.n.toLocaleString('en-US')} · ${t.give.map(give).join('、')} · 通行證 ${t.xp} 點`);
for (const s of SKUS) add(s.name, s.desc || '', (s.give || []).map(give).join('、')); for (const id of [...MECH_IDS, ...PILOT_IDS, ...PAINT_IDS, ...WING_IDS]) { const d = dupeOf(id); if (d) add(`已擁有，折 ${Object.entries(d).map(([c, n]) => CUR[c]+' '+n).join('、')}`); }
for (const m of Object.values(MODES)) add(m.name, m.desc); for (const id of MAP_IDS) { const m = getMap(id); add(m.jp, m.desc); }
for (const L of 'ABCDE') { for (const w of ['收復', '被奪回', '佔領完成', '失守']) add(`信標 ${L} ${w}`); add(`搶下信標 ${L}`, `敵方搶下信標 ${L}`); for (const w of ['爭奪中', '已佔領，緩慢修復', '守住 12 秒', '敵方倒數中，快搶回來', '搶下中']) add(`信標 ${L}　${w}`); }
add('電弧 · 蓄能砲 · 118 m', 'MK II · 5 級', '守住 12 秒', '守住 30 秒完成佔領', '30 秒內搶回來', '12 秒', '3.2 秒', '8 秒後可再出戰', '第 3 天', '領取第 3 天獎勵', '第 12 階', '開 1 箱', '10 箱 −10%', '全部領取 4', '1,240/800 點升下一階', '無限殺戮　比分 21 比 18', '搶信標　時間到', '搶信標　一方戰力耗盡', '搶信標　一方機甲全數擊毀',
  '鈾晶：買機甲、武器與升級', '廢鋼：買機甲、武器與升級', '合金零件：強化模組與伴機，訓練駕駛員', '搶信標　已有 2 人　8 秒後由 AI 補滿', '兩種模式都可以　已有 1 人', '嘗試太多次，稍後再試（12 秒後）', '80 + 首儲 80', '共 14 種，每種 0.79%', '剩 12 天', '本季剩 9 天', '輕型掛點 1', '重型掛點 3', '1,250 分', '碎片 ×25 · 保底', '2/2 工位使用中', '插槽 2', '6 級開放專精路線', '40 台重裝機甲，59 種武器。組出你的那一台，活著把它開回來。');

/* ---------- 整份介面：用替身文件把每個畫面真的組一次，逐個文字節點翻 ---------- */
const hole = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () { } : k === 'then' ? undefined : hole, apply: () => hole, set: () => true }), mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) }; globalThis.document = { querySelector: () => null, querySelectorAll: () => [], body: { dataset: { s: 'title' } }, addEventListener() { } };
const { UI } = await import('../js/ui.js'), S = await import('../js/save.js'), { MECHRIG } = await import('../js/mechrig.js'), html = [], now = Date.now();
const mk = s => { const u = Object.create(UI.prototype), app = new Proxy({ s, B: null, snd: hole, stage: hole, voice: { opt: { vol: 1 }, say() { } }, inp: hole, online: { on: false, badge: () => '', act: () => false }, net: new Proxy({ now: () => now, persist() { } }, { get: (t, k) => t[k] ?? hole }) }, { get: (t, k) => k in t ? t[k] : hole }); Object.assign(u, { app, page: 'bay', tab: 'load', slot: null, build: { w: [] }, sel: 'finch', map: 'rand', mode: 'rand', max: false, cc: 0, af: 'mech', sz: 'all', stage: hole, modal: h => html.push(h), toast: h => html.push(h) }); return u; };
const poorS = S.load(), rich = S.load(); S.tick(poorS, now); S.tick(rich, now); Object.assign(rich, { g: 9e8, k: 9e6, p: 9e6, bay3: true });
for (const id of MECH_IDS) S.buy?.(rich, id); for (const id of [...WEAPON_IDS, ...MODULE_IDS, ...PILOT_IDS, ...PAINT_IDS]) S.buy?.(rich, id); for (const id of [...MECH_IDS, ...WEAPON_IDS]) rich.frag[id] = 100;
for (const id of ['lion', 'hydra']) { rich.mechs[id].lv = 7; rich.mechs[id].sp = 'A'; }
for (const id of MECH_IDS) if (!MECHRIG[id]) MECHRIG[id] = { hex: ['#000', '#000', '#000'] };
for (const s of [poorS, rich]) for (const id of MECH_IDS) for (const max of [false, true]) {
  const u = mk(s); u.sel = id; u.build = u.plan(id); u.max = max; for (const tab of ['load', 'up', 'mod', 'wing', 'pilot', 'paint']) { u.tab = tab; html.push(u.bay()); } u.tab = 'load'; if (max) continue; for (let i = 0; i < MECHS[id].slots.length; i++) { u.slot = i; html.push(u.bay()); } u.slot = null; u.firing = true; html.push(u.bay());
  u.firing = false; if (s === rich) { u.tab = 'pilot'; for (const p of PILOT_IDS) { u.pv = p; html.push(u.bay()); } u.tab = 'wing'; for (const p of WING_IDS) { u.build = { w: [], wing: p }; html.push(u.bay()); } u.build = { w: [], wing: null }; html.push(u.bay()); u.build = { w: [] }; u.tab = 'paint'; for (const p of PAINT_IDS) { u.build.paint = p; html.push(u.bay()); } }
}
for (const s of [poorS, rich]) { const u = mk(s); for (const af of ['mech', 'gun', 'wing']) { u.af = af; html.push(u.arm()); } html.push(u.sup(), u.passPage(), u.store()); for (const g of WEAPON_IDS) u.gunBox(g); for (const c of CRATE_IDS) u.oddsBox(c); u.loginBox(); u.setBox(); u.opsBox(); for (const c of ['g', 'k', 'p']) u.poor({ [c]: 1e12 }); for (const m of MODULE_IDS) await u.act('modinfo', m); for (const a of ['me', 'wipe']) await u.act(a); }
const ent = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'), nodes = new Set();
for (const h of html) if (typeof h === 'string') { const x = h.replace(/<(\w+)[^>]*data-raw[^>]*>[^<]*<\/\1>/g, ''); for (const m of x.matchAll(/(?:title|aria-label|placeholder)="([^"]*)"/g)) nodes.add(ent(m[1])); for (const t of x.split(/<[^>]*>/)) nodes.add(ent(t)); }
const real = [...nodes].filter(t => HAN.test(t)); assert(real.length > 600, `介面只收到 ${real.length} 個文字節點`);

const bug = real.filter(t => /undefined|NaN/.test(t)); if (bug.length) console.warn('原句本身就壞了（不是翻譯問題）：'+bug.join('；'));
for (const l of ['en', 'ja']) {
  await load(l); for (const s of [...S1, ...real]) { const t = tr(s); assert(bug.includes(s) || !/undefined|null|\*|#/.test(t), `${s} → ${t}`); if (l === 'en') assert(!HAN.test(t) || miss.size, `英文殘留漢字：${s} → ${t}`); }
  assert.equal(miss.size, 0, `${l} 漏字：\n`+[...miss].join('\n'));
}
await load('en'); assert.equal(tr('電弧 · 蓄能砲 · 118 m'), 'Arc · Charge Cannon · 118 m'); assert.equal(tr('MK II · 5 級'), 'MK II · Lv 5'); assert.equal(tr('被 kuro 的 TRIAD 擊毀'), "Taken out by kuro's TRIAD"); assert.equal(tr('  守住 12 秒 '), '  Hold 12s '); assert.equal(tr('不在字典裡'), '不在字典裡'); assert(miss.has('不在字典裡')); tr('不在字典裡'); assert.equal(miss.size, 1);
await load('ja'); assert.equal(tr('立即 300 鈾晶，之後 30 天每天領 40 鈾晶，期間戰利 +50%'), '即時ウラナイト300、以後30日間毎日40、期間中の戦利品+50%'); await load('zh'); assert.equal(tr('裝甲'), '裝甲');
console.log(`i18n 通過：字典 ${Object.keys(D).length} 句（原始碼 ${keys.size}），組合句 ${S1.length}，介面文字節點 ${real.length}`);
if (process.argv.includes('--dump')) { for (const l of ['en', 'ja']) { await load(l); for (const s of real) console.log(`${s}\t${tr(s)}`); } } void norm;
