/* AI 玩家。即時操作在本地算；性格、名字、配裝、聊天可由伺服器端 DeepSeek 覆寫（brain 欄位）。 */
import { MECHS, WEAPONS, MODULES, PILOTS, COL_IDS, MECH_IDS, WEAPON_IDS, MODULE_IDS, PILOT_IDS, WINGS, WING_IDS, WINGMAX, MAXLV, MAXMK, MODMAX, PILOTMAX, MOD_SLOTS, SPEC_LV, score, fireOf, leagueOf } from './data.js';
import { PAINTS, PAINT_IDS } from './shop.js';
import { hyp, clamp, wrap, yawOf, yawDir, len, sub } from './math.js';
import { perilAt } from './maps.js';

export const STYLES = {
  rusher: { cn: '突擊', aggr: .95, cap: .45, dist: .45, cover: .15 }, capper: { cn: '搶點', aggr: .5, cap: 1, dist: .7, cover: .6 }, sniper: { cn: '狙擊', aggr: .3, cap: .3, dist: .92, cover: 1 },
  brawler: { cn: '近戰', aggr: .85, cap: .7, dist: .35, cover: .25 }, support: { cn: '支援', aggr: .5, cap: .75, dist: .65, cover: .8 }, hunter: { cn: '獵殺', aggr: .8, cap: .25, dist: .6, cover: .7 },
};
const NAMES = ['Rivet_77', 'kuro_neko', 'Tessera', 'Halflight', 'mudlark', 'Hayabusa09', 'nullptr', 'Ostinato', 'Gravelpit', 'yoru', 'Sixpence', 'Ferrite', 'dustbowl', 'Akatsuki', 'LowAmmo', 'ghost_gait', 'Kaze-01', 'Overcast', 'ramen_ace', 'Vantablack', 'shinobu', 'Deadlift', 'Mizuki_7', 'coldstart', 'Brimstone', 'tanuki', 'Longshot', 'Zeroday', 'hoshi', 'Flatline', 'ironmoth', 'Senko', 'BadGyro', 'nightjar', 'Raiju', 'spareparts'];
const CHAT = {
  start: ['我走左邊', 'B 點我來', 'gl hf', '跟緊點', '先搶信標'], hunt: ['我走左邊', 'gl hf', '跟緊點', '集火同一台', '別走散'], kill: ['down', '收工', 'nice', '下一個', 'one less'], die: ['大意了', '被夾了', '換機', '等我回來'], cap: ['信標拿下', 'beacon up', '守一下'], win: ['gg', '漂亮', 'good fight'], lose: ['gg', '下把再來', '輸給配裝'],
};
const pick = (r, a) => a[Math.floor(r()*a.length)];

/* 36 階長曲線換算成等級與改型 */
const lvOf = x => { x = clamp(Math.round(x), 1, MAXLV*MAXMK); return { lv: (x-1)%MAXLV+1, mk: Math.ceil(x/MAXLV) }; };
/* 段位決定拿得到的品階：新手場不會撞見原型機 */
export const tierCap = rank => rank < 200 ? 1 : rank < 550 ? 2 : rank < 1050 ? 3 : rank < 1450 ? 4 : 5;
/* 每個火力級的 AI 分組：手感與最高品階。低級走位慢、瞄得歪、只開普通貨；高級反應快、帶原型機 */
export const AIG = [[.26, 1], [.34, 1], [.42, 2], [.50, 3], [.58, 3], [.67, 4], [.76, 5], [.85, 5]];
const SPM = { rusher: 'A', capper: 'C', sniper: 'A', brawler: 'B', support: 'B', hunter: 'C' }, SPG = { rusher: 'A', capper: 'A', sniper: 'C', brawler: 'B', support: 'B', hunter: 'A' };
/* 射程合不合這個打法 */
const fit = (style, w) => { const d = STYLES[style].dist; return Math.exp(-(((w.range-(20+d*115))/55)**2)); };
function pickGun(r, sz, cap, style) { const c = WEAPON_IDS.filter(w => WEAPONS[w].size === sz && WEAPONS[w].t <= cap), v = c.map(i => .25+fit(style, WEAPONS[i])); let x = r()*v.reduce((a, b) => a+b, 0); return c.find((_, i) => (x -= v[i]) <= 0) || c[0]; }
/* 一台機甲的完整整備：武器、模組、駕駛員、專精、塗裝都跟著階數長 */
export function outfit(r, id, x, cap, style, taken = new Set()) {
  const same = {}, a = lvOf(x), w = MECHS[id].slots.map(([sz]) => { const g = same[sz] && r() < .6 ? same[sz] : same[sz] = pickGun(r, sz, cap, style), l = lvOf(x+(r()-.5)*2.4); return { id: g, ...l, sp: l.mk > 1 || l.lv >= SPEC_LV ? SPG[style] : null }; });
  const n = Math.min(MOD_SLOTS[MECHS[id].cls], Math.floor(x/4)), ids = MODULE_IDS.filter(m => MODULES[m].t <= cap).sort(() => r()-.5).slice(0, n), pl = x >= 4 ? PILOT_IDS.filter(p => PILOTS[p].t <= cap && !taken.has(p)) : []; const p = pl.length ? pick(r, pl) : null; if (p) taken.add(p);
  const wl = x >= 3 ? WING_IDS.filter(q => WINGS[q].t <= cap && !taken.has(q)) : [], wg = wl.length && r() < .4+.15*cap ? pick(r, wl) : null; if (wg) taken.add(wg);
  const skins = PAINT_IDS.filter(q => PAINTS[q].t <= cap && q !== 'custom');
  return { id, ...a, sp: a.mk > 1 || a.lv >= SPEC_LV ? SPM[style] : null, mods: ids.map(m => ({ id: m, lv: clamp(Math.round(x/4.5), 1, MODMAX) })), pilot: p && { id: p, lv: clamp(Math.round(x/3.6), 1, PILOTMAX) }, wing: wg && { id: wg, lv: clamp(Math.round(x/3.6), 1, WINGMAX) }, paint: r() < .35 ? 'primer' : pick(r, skins), w };
}
/* 依戰力產生一位 AI 玩家。lvl 是 1–36 的階數，機庫強度貼著玩家走；段位越高手越穩 */
export function makeBot(r, team, lvl, rank, taken, lg = null) {
  let name; do name = pick(r, NAMES); while (taken.has(name) && taken.size < NAMES.length); taken.add(name);
  const style = pick(r, Object.keys(STYLES)), cap = Math.max(tierCap(rank), lg === null ? 1 : AIG[lg][1]), pool = MECH_IDS.filter(id => MECHS[id].t <= cap), crew = new Set(), w = pool.map(id => [id, r()*(MECHS[id].t >= cap-1 ? 1 : .55)]).sort((a, b) => b[1]-a[1]);
  const squad = w.slice(0, 3).map(([id]) => outfit(r, id, Math.max(1, lvl+(r()-.5)*2.4), cap, style, crew)), skill = clamp((lg === null ? .32+rank/2400 : AIG[lg][0]+clamp((rank/300-lg)*.03, -.06, .06))+(r()-.5)*.18, .15, .95);
  return { name, team, ai: true, squad, cap, rank: Math.max(0, Math.round(rank+(r()-.5)*160)), brain: { style, ...STYLES[style], skill, chat: CHAT }, s: null };
}
/* 配一台巨像：等級貼著真人自己那台，沒升級的人不會撞見練滿的。高段位或真人開高階巨像時，AI 才會帶高階的 */
export function botCol(r, ref, cap, style, ease = 1) {
  const g = ref.w.filter(Boolean), x = ((ref.lv+(ref.mk-1)*MAXLV)+(g.length ? g.reduce((a, w) => a+(w.lv+(w.mk-1)*MAXLV)/g.length, 0) : 1))/2, id = r() < (cap >= 4 || MECHS[ref.id].t > 2 ? .5 : 0) ? COL_IDS[1+Math.floor(r()*(COL_IDS.length-1))] : COL_IDS[0], c = Math.max(1, Math.min(cap, ...g.length ? [Math.max(...g.map(w => WEAPONS[w.id].t))] : [1]));
  return outfit(r, id, Math.max(1, x*ease), c, style);
}
/* 對手強度係數：新兵場與連敗時放軟，連勝時變硬。run 是連勝（正）或連敗（負）場數；
   裝備階數超前段位的人對手也放軟，花在升級上的資源才換得到優勢 */
export const easeOf = (games, run, lvl = 1, rank = 0) => clamp((1-.14*clamp(Math.log2(lvl/(1+rank/75)), -.4, 1.5))*([.60, .64, .70, .76, .81, .86, .90, .94][games] ?? 1)+(run < 0 ? Math.max(run, -3)*.07 : Math.min(run, 4)*.03), .5, 1.12);
export const squadScore = sq => sq.reduce((a, m) => a+score(m), 0)/sq.length;
/* 替真人湊一位 AI：出戰台數相同，從一批候選裡挑戰力最貼近目標的。
   目標八成看自己、兩成看段位行情，行情不會高過自己；手感與品階照火力分組 */
export function fillBot(r, team, { squad, rank, lvl, col = null, ease = 1 }, taken) {
  const lg = leagueOf(fireOf(squad)), mk = (x, n) => Array.from({ length: n }, () => { const b = makeBot(r, team, x, rank, new Set(taken), lg); b.squad.length = Math.min(b.squad.length, Math.max(2, squad.length)); return b; });
  const at = 1+rank/75, my = squadScore(squad), typ = mk(at, 4).reduce((a, b) => a+squadScore(b.squad), 0)/4, want = ease*(.8*my+.2*Math.min(typ, my)); let best = null, bd = Infinity;
  for (const k of [1, .7, .45, .25]) { for (const b of mk(Math.max(1, (.8*lvl+.2*Math.min(at, lvl))*k), 8)) { const d = Math.abs(squadScore(b.squad)/want-1)+r()*.05; if (d < bd) { bd = d; best = b; } } if (bd < .09) break; }
  best.brain.skill = clamp(best.brain.skill*ease, .12, .95); taken.add(best.name); if (col) { best.col = botCol(r, col, best.cap, best.brain.style, Math.min(1, ease)); best.tcK = clamp(ease*1.25, .9, 1.25); } return best;
}
/* 伺服器回來的設定逐欄驗證後才套用，模型輸出不可信 */
export function applyBrain(p, b) {
  if (!b || typeof b !== 'object') return; if (typeof b.name === 'string' && /^[\p{L}\p{N}_\- ]{2,12}$/u.test(b.name)) p.name = b.name;
  if (STYLES[b.style]) Object.assign(p.brain, STYLES[b.style], { style: b.style });
  // 只換機型與武器，等級、模組、駕駛員沿用；超過這位玩家段位品階的一律不收
  if (Array.isArray(b.mechs)) {
    const cap = p.cap || 5, own = (o, i) => typeof i === 'string' && Object.hasOwn(o, i) && o[i].t <= cap, ids = [...new Set(b.mechs)].filter(i => own(MECHS, i)).slice(0, p.squad.length), g = Array.isArray(b.guns) ? b.guns.filter(i => own(WEAPONS, i)) : [];
    if (ids.length) { const rest = p.squad.map(q => q.id).filter(i => !ids.includes(i)); p.squad = p.squad.map((q, k) => { const id = ids[k] || rest.shift(); if (!id || id === q.id) return q; const x = q.w.find(Boolean); return { ...q, id, mods: q.mods.slice(0, MOD_SLOTS[MECHS[id].cls]), w: MECHS[id].slots.map(([sz]) => ({ ...x, id: g.find(i => WEAPONS[i].size === sz) || q.w.find(w => WEAPONS[w.id].size === sz)?.id || WEAPON_IDS.find(i => WEAPONS[i].size === sz && WEAPONS[i].t <= cap) })) }; }); }
  }
  if (b.chat && typeof b.chat === 'object') { const c = { ...p.brain.chat }; for (const k in CHAT) if (Array.isArray(b.chat[k])) { const l = b.chat[k].filter(s => typeof s === 'string').map(s => s.slice(0, 24)); if (l.length) c[k] = l; } p.brain.chat = c; }
}

export function think(B, p, dt) {
  const b = p.brain, S = p.s ||= { t: 0, path: null, goal: null, re: 0, strafe: 1, st: 0, seen: 0, stuck: 0, ex: 0, ey: 0, ez: 0, say: 0 };
  /* 巨像充滿後頓一下就叫：有目標或受傷優先，最多等五秒 */
  if (p.mech && B.titan(p) && !p.mech.air) { S.tt = (S.tt || 0)+dt; const T = p.mech.target; if (S.tt > .6+(1-b.skill)*2.4 && (T || p.mech.hp < p.mech.max*.6) || S.tt > 5) { B.deploy(p, 3); S.path = S.cov = S.goal = null; S.t = 0; return; } }
  if (!p.mech) { if (p.wait <= 0 && B.alive(p)) { const o = p.squad.map((_, i) => i).filter(i => !p.used.has(i)); B.deploy(p, B.titan(p) ? 3 : o[Math.floor(B.rnd()*o.length)]); S.path = S.cov = null; S.t = B.rnd()*.3; S.goal = null; S.covT = 0; S.lane = laneOf(B, p); } return; }
  const m = p.mech, I = m.in, R = B.rnd; S.t -= dt; S.re -= dt; S.st -= dt;
  if (S.t <= 0) { S.t = .16+R()*.1; decide(B, p, m, b, S); }
  const T = m.target; m.lockAim = true;
  if (T && T.hp > 0) {
    // 瞄準誤差是緩慢漂移的，不是每發亂跳，看起來才像人在跟槍
    const D = hyp(T.x-m.x, T.z-m.z), e = (1-b.skill)*(1.1+D*.045)*(1+hyp(T.vx, T.vz)*.05), k = Math.min(1, dt*2.5); S.ex += ((R()-.5)*e*7-S.ex)*k; S.ey += ((R()-.5)*e*3-S.ey)*k; S.ez += ((R()-.5)*e*7-S.ez)*k;
    m.aim = B.center(T); m.err = [S.ex, S.ey, S.ez]; const face = Math.abs(wrap(yawOf(T.x-m.x, T.z-m.z)-m.tyaw)) < .3;
    S.seen = S.vis ? S.seen+dt : Math.max(0, S.seen-dt*2); const ready = S.seen > .55-b.skill*.4;
    for (const w of m.w) if (w) { const d = w.d, R = B.range(m, w); I.fire[w.slot] = !w.broken && face && (d.cruise ? D < R : d.indirect ? D > (d.min || 0) && D < R : S.vis && ready && D < R*(d.mode === 'homing' ? 1 : .98)); }
  } else { I.fire = []; m.err = null; m.aim = S.path?.length ? [S.path[0][0], m.y+m.def.hip+1, S.path[0][1]] : null; }
  move(B, m, S, I, dt);
}

function decide(B, p, m, b, S) {
  const foes = B.foes(m.team).filter(f => !B.hidden(f)), lead = B.pilots.find(q => !q.ai && q.team === m.team && q !== p)?.mech?.target;      /* 真人隊友在打誰，就幫忙打誰 */
  let best = null, bs = -1e9, vis = false;
  for (const f of foes) { const D = hyp(f.x-m.x, f.z-m.z), v = B.sees(m, f), s = (v ? 60 : 0)-D*.7+(1-f.hp/f.max)*35+(f === m.target ? 14 : 0)+(f === lead ? 22 : 0)+(f === m.last && B.t-m.lastT < 3 ? 20 : 0); if (s > bs) { bs = s; best = f; vis = v; } }
  const arty = m.w.some(w => w && !w.broken && (w.d.indirect || w.d.cruise)), T = best && (vis || arty || S.cov && best === m.target || hyp(best.x-m.x, best.z-m.z) < 45) ? best : null; if (T !== m.target) S.seen = 0; m.target = T; S.vis = vis;
  const D = T ? hyp(T.x-m.x, T.z-m.z) : 1e9, hp = m.hp/m.max, live = m.w.filter(w => w && !w.broken), ws = live.length ? live : m.w.filter(Boolean), rng = ws.reduce((a, w) => a+B.range(m, w), 0)/ws.length, want = Math.max(m.def.r+5, Math.min(rng, 120)*b.dist);
  // 目標：分數最高的信標；隊友已在顧的點扣分，避免三人擠一處
  if (S.re <= 0 || !S.goal) {
    S.re = 2.2+B.rnd()*1.5; let g = B.points.length ? null : hunt(B, m, S, foes), gs = -1e9;
    for (const c of B.points) { const d = hyp(c.x-m.x, c.z-m.z), pals = B.mechs.filter(q => q !== m && q.team === m.team && hyp(q.x-c.x, q.z-c.z) < 24).length, s = (1-Math.min(1.5, Math.abs(c.z/(B.map.D*.3)-(S.lane || 0))))*(B.t < 60 ? 30 : 14)+(need(c, m.team) ? c.claim >= 0 ? 62 : 40 : (c.own === m.team ? -35 : -8)+(c.cnt[1-m.team] ? 55 : 0))*(.5+b.cap)-d*.45-pals*26+B.rnd()*14; if (s > gs) { gs = s; g = c; } }
    S.goal = { x: g.x+(B.rnd()-.5)*12, z: g.z+(B.rnd()-.5)*12 }; S.fight = false;
    if (B.mode !== 'kill' && ((hp < .3 && b.aggr < .9 && B.t-(m.lastT ?? -9) < 8) || !live.length)) { const o = B.points.filter(c => !need(c, m.team)).sort((a, c) => hyp(a.x-m.x, a.z-m.z)-hyp(c.x-m.x, c.z-m.z))[0], s = B.map.spawns[m.team][1]; if (o && !o.cnt[1-m.team]) S.goal = { x: o.x, z: o.z }; else if (T || !live.length) S.goal = { x: (s[0]+m.x)/2, z: (s[1]+m.z)/2 }; }
    else if (T && (D > want*1.15 || !vis) && B.rnd() < b.aggr) { S.goal = { x: T.x, z: T.z }; S.fight = true; }
    S.path = B.map.path(m.x, m.z, S.goal.x, S.goal.z, m.big) || null;
  }
  /* 空投：算一下值不值得跑一趟。隊友比較近就讓給他 */
  S.grab = null; let gv = 0; for (const z of B.zones) if (z.k === 'supply') { const d = hyp(z.p[0]-m.x, z.p[2]-m.z), v = (z.c === 0 ? (1-hp)*130+m.w.filter(w => w?.broken).length*12-8 : z.c === 1 ? p.col && !p.colUsed ? 58 : 26 : 46)-d*.5-(T && vis && D < 40 ? 14 : 0)-(B.mechs.some(q => q !== m && q.team === m.team && hyp(q.x-z.p[0], q.z-z.p[2]) < d-6) ? 40 : 0); if (v > gv) { gv = v; S.grab = z; } }
  if (S.grab) { const z = S.grab; if (S.gz !== z || B.t > S.gt) { S.gz = z; S.gt = B.t+2.2; S.goal = { x: z.p[0], z: z.p[2] }; S.fight = false; S.re = 2; S.path = B.map.path(m.x, m.z, z.p[0], z.p[2], m.big) || null; } } else S.gz = null;
  /* 導焰溝要噴火了：聽到警報就離開溝底，沒進去的在溝邊等。反應快慢看手感 */
  const ph = B.map.peril?.id === 'burn' ? perilAt(B.map.peril, B.t) : null; S.haz = ph && (ph.s ? ph.left > .4 : ph.left < 2+b.skill*3);
  S.engage = T && vis && D < want*1.2; if (S.engage && S.st <= 0) { S.st = .9+B.rnd()*1.6; S.strafe = B.rnd() < .5 ? -1 : 1; }
  peek(B, m, b, S, T, D, hp, want, live);
  S.want = want; S.D = D; ability(B, m, T, D, hp, vis, b);
}
/* 分路對線：左中右三路，補隊友沒顧到的那路；真人在哪一路看他實際站的位置 */
export function laneOf(B, p) {
  const n = [0, 0, 0]; for (const q of B.pilots) if (q !== p && q.team === p.team && q.mech) { const k = q.s && q.ai ? q.s.lane || 0 : clamp(Math.round(q.mech.z/(B.map.D*.3)), -1, 1); n[k+1]++; }
  const lo = Math.min(...n), L = [-1, 0, 1].filter(k => n[k+1] === lo); return L[Math.floor(B.rnd()*L.length)];
}
/* 還需要去搶的信標 */
const need = (c, t) => c.claim >= 0 ? c.claim !== t : c.own !== t;
/* 殺戮模式的去處：近的直接追，遠的先走自己那條路線，三個人才不會擠成一團從正面撞 */
function hunt(B, m, S, foes) {
  const f = foes.sort((a, c) => hyp(a.x-m.x, a.z-m.z)-hyp(c.x-m.x, c.z-m.z))[0]; if (!f) return { x: 0, z: (S.lane || 0)*B.map.D*.3 };
  return hyp(f.x-m.x, f.z-m.z) < 62 || Math.abs(f.x-m.x) < 55 ? f : { x: (m.x+f.x)/2, z: (S.lane || 0)*B.map.D*.32 };
}
/* 卡牆角：在附近找一格「對方看不到」而隔壁「看得到」的位置。
   裝填或挨打就縮回去，彈匣滿了再探頭；連續三輪沒結果就放棄掩體改推進，避免兩邊乾等 */
function peek(B, m, b, S, T, D, hp, want, live) {
  const on = B.points.some(c => need(c, m.team) && hyp(c.x-m.x, c.z-m.z) < 14), use = T && !on && !S.grab && !m.air && !m.big && live.length && D < want*1.7+12 && (B.t-(m.lastT ?? -9) < 4 || S.vis || S.cov);
  if (!use || S.cov && (S.cov.T !== T || S.cy > 2)) { if (S.cov) S.covT = B.t+(S.cy > 2 ? 7 : 1.5); S.cov = null; if (!use) return; }
  if (!S.cov && B.t >= (S.covT || 0)) {
    S.covT = B.t+2.5; if (B.rnd() > (hp < .45 ? .95 : b.cover ?? .5)*(.55+b.skill*.5)) return;
    const M = B.map, k0 = M.cellOf(m.x, m.z), i0 = k0 % M.gx, j0 = k0/M.gx|0, c = B.center(T), eye = k => { const [x, z] = M.cellPos(k); return [x, M.H(x, z)+m.def.h*.72, z]; }, seen = {}, see = k => seen[k] ??= M.ray(eye(k), c) === null; let best = null, bs = -34;
    for (let j = Math.max(0, j0-5); j <= Math.min(M.gz-1, j0+5); j++) for (let i = Math.max(0, i0-5); i <= Math.min(M.gx-1, i0+5); i++) {
      const k = j*M.gx+i; if (!M.ok[k]) continue; const [x, z] = M.cellPos(k), v = -hyp(x-m.x, z-m.z)-Math.abs(hyp(x-T.x, z-T.z)-want)*.4+B.rnd()*5; if (v <= bs || see(k)) continue;
      for (const d of [0, 2, 4, 6]) { if (!(M.link[k] >> d & 1)) continue; const n = M.nb(k, d); if (see(n)) { bs = v; best = { T, h: [x, z], p: M.cellPos(n) }; break; } }
    }
    if (best) { const q = M.path(m.x, m.z, ...best.h); if (q && q.length < 12) { S.cov = best; S.path = q; S.pk = 'go'; S.cy = 0; S.pt = B.t; S.ph = m.hp; S.re = 6; } }
  }
  if (!S.cov) return;
  const load = live.filter(w => w.rl <= 0 && w.ammo > 0).length >= live.length*.6, dt = B.t-S.pt, turn = k => { S.pk = k; S.pt = B.t; S.ph = m.hp; };
  if (S.pk === 'go') { if (hyp(S.cov.h[0]-m.x, S.cov.h[1]-m.z) < 3.4) turn('in'); else if (dt > 5) S.cov = null; }
  else if (S.pk === 'in') { if (load && dt > .5+B.rnd()*.8 || dt > 4.5) { turn('out'); S.cy++; } }
  else if (dt > .9 && (!load || S.ph-m.hp > m.max*.14 || dt > 4.5)) turn('in');
}
function ability(B, m, T, D, hp, vis, b) {
  const A = m.ab; if (A.cd > 0 || A.on > 0 || m.empT > 0) return; const hot = m.lastT && B.t-m.lastT < 1.2, foes = B.foes(m.team), near = r => foes.filter(f => !B.hidden(f) && hyp(f.x-m.x, f.z-m.z) < r).length, pals = r => B.mechs.filter(q => q !== m && q.team === m.team && hyp(q.x-m.x, q.z-m.z) < r), face = T && Math.abs(wrap(yawOf(T.x-m.x, T.z-m.z)-m.tyaw)) < .5; let u = false;
  switch (A.id) {
    case 'dash': u = hot && B.rnd() < .35 || (!T && B.rnd() < .06); break; case 'leap': u = T && D < 26 && D > 5 || (!T && B.rnd() < .03); break; case 'shield': u = hot && vis; break; case 'shock': u = near(18) > 0; break;
    case 'snare': u = face && vis && D < 27; break; case 'phase': u = hot && (hp < .45 || T && D > 40 && b.aggr > .7); break; case 'hover': u = T && (vis ? hot : D < 70); break; case 'cloak': u = hot && hp < .8; break;
    case 'salvo': u = T && vis && face && D < 110; break; case 'burn': u = near(15) > 0; break; case 'emp': u = near(27) > 1 || T && vis && D < 25; break; case 'dome': u = hot && (hp < .85 || pals(12).length > 0); break;
    case 'drain': u = T && vis && hp < .8; break; case 'drive': u = T && vis && D < 80; break; case 'siege': u = hot && T && vis; break; case 'blitz': u = T && vis && D < 32 && D > 7; break;
    case 'blink': u = hot && hp < .5 || T && D < 48 && D > 18 && b.aggr > .6; break; case 'mark': u = T && D < 110; break; case 'rewind': u = m.hist.length && hp < m.hist[0][3]/m.max-.3; break; case 'drone': u = T && vis && D < 66; break;
    case 'wall': u = hot && vis && hp < .9; break; case 'grapple': u = T && D < 32 && D > 11; break; case 'mirror': u = hot && T && vis; break; case 'orbital': u = T && D < 140 && hyp(T.vx, T.vz) < 9; break;
    case 'quake': u = near(30) > 0; break; case 'breath': u = T && vis && face && D < 42; break; case 'sunfall': u = near(140) > 0 && T && D < 140; break;
    case 'overwatch': u = T && vis && D > 25; break; case 'ward': u = hp < .75 || m.w.some(w => w && w.broken) || pals(26).some(q => q.hp/q.max < .7); break; case 'overload': u = T && vis && hp > .35 && face; break; case 'rally': u = T && vis; break;
  }
  if (u && B.rnd() < .4+b.skill*.6) { m.in.abi = true; if (A.id === 'blitz') { m.in.x = (T.x-m.x)/D; m.in.z = (T.z-m.z)/D; m.s_blitz = true; } if (A.id === 'blink') { const s = hp < .5 ? -1 : 1; m.in.x = T ? (T.x-m.x)/D*s : 0; m.in.z = T ? (T.z-m.z)/D*s : 0; m.s_blitz = true; } }
}
function move(B, m, S, I, dt) {
  let x = 0, z = 0; const T = m.target, on = B.points.find(c => hyp(c.x-m.x, c.z-m.z) < 11);
  if (S.cov && S.pk !== 'go') { const [a, c] = S.pk === 'in' ? S.cov.h : S.cov.p, l = hyp(a-m.x, c-m.z); if (l > .9) { x = (a-m.x)/Math.max(l, 1.6); z = (c-m.z)/Math.max(l, 1.6); } }
  else if (S.engage && T && !S.cov && !(S.grab && S.path?.length)) {
    const f = yawDir(yawOf(T.x-m.x, T.z-m.z)), k = clamp((S.D-S.want)/12, -1, 1); x = f[0]*k-f[2]*S.strafe*.85; z = f[2]*k+f[0]*S.strafe*.85;
    if (on && need(on, m.team)) { const l = hyp(on.x-m.x, on.z-m.z); if (l > 7) { x += (on.x-m.x)/l*1.6; z += (on.z-m.z)/l*1.6; } }
  } else if (S.path && S.path.length) {
    while (S.path.length && hyp(S.path[0][0]-m.x, S.path[0][1]-m.z) < 3.2) S.path.shift();
    if (S.path.length) { x = S.path[0][0]-m.x; z = S.path[0][1]-m.z; } else if (!(on && need(on, m.team))) S.re = Math.min(S.re, .4);
  }
  const l = hyp(x, z); if (l > 1) { x /= l; z /= l; }
  if (S.haz && !m.air) { const P = B.map.peril; if (P.at(m.x, m.z) > 0) { [x, z] = P.out(m.x, m.z); S.hz = B.t; } else if (B.map.H(m.x, m.z) > -1 && (P.at(m.x+x*6, m.z+z*6) > 0 || B.t-(S.hz ?? -9) < .3)) x = z = 0; }
  // 看見地面紅圈就往外跑，反應快慢看手感
  for (const o of B.timed) flee(o.p[0], o.p[2], o.r, o.t, o.m.team); for (const s of B.shots) if (s.drop) flee(s.drop.x, s.drop.z, s.d.splash, s.drop.t, s.team);
  function flee(X, Z, r, t, team) { if (team === m.team || t > .5+m.p.brain.skill*1.8) return; const d = hyp(m.x-X, m.z-Z); if (d < r+m.def.r+1) { S.dodge = Math.max(S.dodge || 0, .25); S.dx = d > .5 ? m.x-X : 1; S.dz = d > .5 ? m.z-Z : 0; } }
  if (l > .3 && hyp(x, z) > .1 && hyp(m.vx, m.vz) < 1.2) S.stuck += dt; else S.stuck = Math.max(0, S.stuck-dt*2); if (S.stuck > .8) { S.stuck = 0; S.strafe *= -1; S.dodge = .7; S.re = 0; S.dx = B.rnd()-.5; S.dz = B.rnd()-.5; }
  if (S.dodge > 0) { S.dodge -= dt; const q = hyp(S.dx, S.dz) || 1; x = S.dx/q; z = S.dz/q; }
  // 不走下對局邊緣、也不往不可走的格子平移
  if (S.engage && !S.cov) { const c = m.big ? B.map.wide : B.map, nx = m.x+x*5, nz = m.z+z*5, i = clamp((nx+c.W/2)/4|0, 0, c.gx-1), j = clamp((nz+c.D/2)/4|0, 0, c.gz-1); if (!c.ok[j*c.gx+i]) { S.strafe *= -1; S.st = 1; x *= -.6; z *= -.6; } }
  if (m.s_blitz) { m.s_blitz = false; return; } I.x = x; I.z = z;
}
export const line = (r, p, k) => pick(r, p.brain.chat[k] || CHAT[k]);
