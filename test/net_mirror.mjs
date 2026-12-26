/* 協定鏡像比對：真的 Room、真的封包、真的 NetBattle，只把網路換成固定延遲、時鐘換成虛擬時間，所以跑得快又可重現。
   28 台機甲與 48 把武器全部輪流上場，兩種模式都跑；事件要逐則相符，場上物件、比分、信標要一致。
   用法 node test/net_mirror.mjs [每種模式場數] */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Room, MODE_IDS } from '../net/room.mjs';
import { NetBattle } from '../js/net.js';
import { UP, HZ, readInput, putEvent, Writer } from '../js/wire.js';
import { outfit } from '../js/ai.js';
import { getMap, perilAt, MAP_IDS } from '../js/maps.js';
import { hyp, rng } from '../js/math.js';
import { COL_BAY } from '../js/battle.js';
import { MECHS, MECH_IDS, COL_IDS, WEAPONS, WINGS, WEAPON_IDS, ABILITIES } from '../js/data.js';

const GAMES = Math.max(5, +(process.argv[2] || 5)), LAG = 3, q = (a, k) => a.length ? a.sort((x, y) => x-y)[Math.min(a.length-1, Math.floor(a.length*k))] : 0, seen = new Set(), cast = new Set(), guns = new Set(), log = console.error; let mi = 0; const wi = { L: 0, M: 0, H: 0 }, bySize = { L: [], M: [], H: [] }; for (const w of WEAPON_IDS) bySize[WEAPONS[w].size].push(w);
const LAND = new Set(), WASH = [], WHY = {}, FAR = [], ERR = {}, SHOT = [], KB = []; let jumps = 0, cut = 0, held = 0;
/* 每一格都發不同的武器，機甲照順序輪。每種模式的第二場，受測玩家固定先開 ZENITH：軌道砲只有它放得出來，不能靠抽到。
   第三場其他五人先開 KRAKEN：地圖放大後很少貼到 34 m 內，磁力錨也要保證出現 */
const fit = (r, id) => { const m = outfit(r, id, 14, 4, 'brawler'); m.w = MECHS[id].slots.map(([z], k) => ({ ...m.w[k], id: bySize[z][wi[z]++ % bySize[z].length] })); return m; }, squad = r => [0, 1, 2].map(() => fit(r, MECH_IDS[mi++ % MECH_IDS.length]));

function game(mode, seed) {
  const r = rng(seed*977+5), R = rng(seed*31+1); crypto.randomInt = n => { const v = Math.floor(R()*n); return seed % 100 === 3 && n === MAP_IDS.length ? MAP_IDS.indexOf('dam') : v; }; crypto.randomBytes = n => Buffer.from(Array.from({ length: n }, () => R()*256|0));      // 只在這支測試裡：讓選圖與戰鬥種子可重現
  const hub = { opt: { ready: 1e9, grace: 1e9, idle: 1e9, pick: 1e9, time: 120 }, count: seed, rooms: new Set(), wake() {}, store: { edit: async () => ({}) } }, down = [], up = [], who = seed % 6; let start = null, now = 0, broke = seed % 5 === 4;
  const men = Array.from({ length: 6 }, (_, i) => ({ name: 'p'+i, r: 500, games: 50, run: 0, squad: i === who && seed % 100 === 1 ? [fit(r, 'zenith'), ...squad(r).slice(1)] : i !== who && seed % 100 === 2 ? [fit(r, 'kraken'), ...squad(r).slice(1)] : squad(r), col: { ...fit(r, COL_IDS[(i+seed) % 3]), lv: 10 }, acc: { room: null, d: { save: {} }, conn: i === who ? { json(d) { if (d.ev === 'start') start = structuredClone(d); }, send(b) { down.push([now+LAG, new Uint8Array(b)]); } } : null } })), room = new Room(hub, men, mode), B = room.B; for (const p of B.pilots) p.tcK = 9; room.begin();      // 一場只跑 75 秒，巨像充快一點才輪得到
 
  const srv = [], emit = B.emit, pos = new Map(); B.emit = function (k, o) { srv.push([k, room.tick+1]); seen.add(k); if (k === 'cast') cast.add(o.id); if (k === 'fire') guns.add(o.w.id); return emit.call(this, k, o); };
  const net = { frames: [], match: null, call: async () => {}, raw(b) { up.push([now+LAG, b.slice()]); } }, acc = men[who].acc, C = new NetBattle({ net, start, map: getMap(start.map), clock: () => now*1000/HZ }), me = C.me, F = t => t ^ C.flip, got = []; let bytes = 0;
  const turn = t => t < 0 ? -1 : F(t), snap = () => ({ tk: C.flip ? [B.tk[1], B.tk[0]] : [...B.tk], pts: B.points.map(c => [turn(c.own), turn(c.claim), turn(c.was), c.cd]), zones: B.zones.map(z => [z.k, F(z.team), ...z.p, z.t]), walls: B.walls.map(w => [w.x, w.z, F(w.team)]), obs: B.map.obs.length, drones: B.drones.length, mech: new Map(B.mechs.map(m => [m.nid, { p: [m.x, m.y, m.z], on: m.ab.on, mark: m.markT, drop: !!m.drop, id: m.id, idx: m.p.idx }])), shots: new Map(B.shots.map(s => [s.id & 65535, s.p])) });
  let last = [0, 0], gave = false, dip = -1, wet = 1e9;
  for (let guard = 0; !C.over && guard < 9000; guard++) {
    // 每五場有一場中途反覆斷線：在路上的封包全丟，靠 start 帶的場上物件重新對齊
    if (seed % 5 === 4 && guard > 600 && guard % 500 === 0 && !B.over) { const cn = room.seats.find(s => s.acc === acc).conn; down.length = up.length = 0; room.detach(acc); for (let i = 0; i < 90 && !B.over; i++) { now++; room.step(performance.now()); pos.set(room.tick, snap()); } if (!B.over) { room.attach(acc, cn); C.resync(start); cut++; held += start.field.length; } }
    now++; while (up.length && up[0][0] <= now) { const b = up.shift()[1]; if (b[0] === UP.input) { const i = readInput(b); assert(i, '自己送的輸入不能被擋'); room.input(acc, i); } else room.deploy(acc, b[1]); }
    // 失守要一方踩進另一方已佔的信標，75 秒內不一定抽得到：第二場讓第一個被踩的空信標算對方的
    if (mode === 'beacon' && seed === 1 && !gave) { const c = B.points.find(c => c.own < 0 && c.was < 0 && c.claim < 0 && Math.abs(c.prog) > .3); if (c) { c.own = c.prog > 0 ? 1 : 0; gave = true; } }
    // 第四場固定打水壩圖，洩洪時把受測玩家放進河裡，驗證被水沖走時的走位預測
    if (seed % 100 === 3 && !B.over) { const h = perilAt(B.map.peril, B.t), s = B.pilots[start.me].mech; if (h?.s && h.k >= 1 && s && !s.big && dip !== h.n && s.prot <= 0) { const p = B.spot(s, B.map.peril.mid(-60), -60, 8); if (p) { dip = h.n; [s.x, s.y, s.z] = p; s.vx = s.vz = 0; wet = B.t+.6; } } }
    if (!B.over) { room.step(performance.now()); pos.set(room.tick, snap()); }
    while (down.length && down[0][0] <= now) { const b = down.shift()[1]; bytes += b.length; C.feed(b); }
    // 玩家：繞圈走、一好就放技能、看得到就開火。走位方向常變，預測才有得錯
    const m = me.mech; if (!m && !C.over && me.wait <= 0 && guard % 20 === 0) { const L = me.squad.map((_, i) => i).filter(i => mode === 'kill' || !me.used.has(i)); if (L.length) C.deploy(me, L[guard/20 % L.length | 0]); }
    if (!C.over && C.titan(me) && guard % 40 === 0) C.deploy(me, COL_BAY);
    if (m) { const a = guard/70+seed, E = C.foes(0).sort((x, y) => hyp(x.x-m.x, x.z-m.z)-hyp(y.x-m.x, y.z-m.z))[0]; const g = E && guard % 400 > 150 ? hyp(E.x-m.x, E.z-m.z) || 1 : 0; m.in.x = g ? (E.x-m.x)/g : Math.sin(a); m.in.z = g ? (E.z-m.z)/g : Math.cos(a); m.aim = E ? C.center(E) : null; m.target = E && C.sees(m, E) ? E : null; m.in.fire = m.w.map(() => !!m.target); if (m.ab.cd <= 0 && guard % 30 === 0) m.in.abi = true; }
    C.tick(1/HZ); for (const e of C.ev) { got.push(e.k); for (const k of ['p', 'o', 'at', 'dir', 'src', 'a', 'b', 'n']) if (Array.isArray(e[k])) assert(e[k].every(Number.isFinite), `${e.k}.${k}`); if (e.k === 'warn' || e.k === 'mine') assert(e.id in WEAPONS || e.id === 'orbital'); if (e.k === 'hurt' || e.k === 'kill') assert(e.id in WEAPONS || e.id in ABILITIES || e.id in WINGS, e.k+' 來源 '+e.id); if (e.k === 'wing') assert(e.m.wing && e.hits.every(f => f.def)); if (e.k === 'mark' || e.k === 'reflect') assert(e.m.def && e.by.def); if (e.k === 'grapple') assert(e.m.def && e.f.def); } C.ev.length = 0;
    if (C.rt === null || !C.A) continue; const S0 = pos.get(Math.floor(C.rt)), S1 = pos.get(Math.ceil(C.rt)); if (!S0 || !S1) continue; const k = C.rt-Math.floor(C.rt), mix = (a, b) => a.map((v, i) => v+(b[i]-v)*k);
    // 場上物件與預測用障礙
    assert.deepEqual(C.zones.map(z => z.k+z.team).sort(), S0.zones.map(z => z[0]+z[1]).sort(), '地雷與重力井'); for (const z of C.zones) assert(S0.zones.some(s => s[0] === z.k && hyp(s[2]-z.p[0], s[3]-z.p[1], s[4]-z.p[2]) < .05 && Math.abs(s[5]-z.t) < .06), '物件位置與剩餘時間'); assert.equal(C.walls.length, S0.walls.length, '能量牆'); assert.equal(C.map.obs.length, S0.obs, '障礙數'); for (const w of C.walls) assert(S0.walls.some(s => hyp(s[0]-w.x, s[1]-w.z) < .05 && s[2] === w.team));
    const f = C.A, A = pos.get(f.tick); C.points.forEach((c, i) => { const [own, claim, was, cd] = S0.pts[i], [o2, c2, w2] = A.pts[i]; assert(c.own === own || c.own === o2, '信標歸屬'); assert(c.claim === claim || c.claim === c2, '倒數隊伍'); assert(c.was === was || c.was === w2); assert(Math.abs(c.cd-cd) < .25 || claim !== c2, '倒數秒數'); }); for (const t of [0, 1]) assert(Math.abs(C.tk[t]-S0.tk[t]) < .2 || Math.abs(C.tk[t]-A.tk[t]) < .02, `比分 ${C.tk} ${S0.tk}`);
    for (const x of C.mechs) { if (x.big && A.mech.has(x.nid)) { assert.equal(!!x.drop, A.mech.get(x.nid).drop, '巨像落地後要結束降臨狀態，否則鏡頭卡在仰拍'); if (!x.drop) LAND.add(x === me.mech ? 'own' : 'foe'); } const a = S0.mech.get(x.nid), b = S1.mech.get(x.nid); if (!a || !b) continue; assert(a.id === x.id && a.idx === x.p.idx && x.team === x.p.team, '代號對到同一台'); if (x === me.mech) continue; const d = hyp(...mix(a.p, b.p).map((v, i) => v-[x.x, x.y, x.z][i])); if (hyp(...a.p.map((v, i) => v-b.p[i])) > 2 || d > 3 && hyp(a.p[0]-x.x, a.p[2]-x.z) > 3) jumps++; else FAR.push(d); if (a.mark > .1) assert(Math.abs(a.mark-x.markT) < .2 || x.markT > 0, '獵標'); }
    for (const s of C.shots) { const a = S0.shots.get(s.id), b = S1.shots.get(s.id); if (a && b && !s.drop) SHOT.push([hyp(...a.map((v, i) => v-s.q[i])), s.w.id]); }
    if (me.mech && C.P) { const e = hyp(...C.off), P = me.mech; (ERR[P.ab.id] ||= []).push(e); if (C.t > wet && C.peril(me.mech) > .3) WASH.push(e); if (e > .5) { const T = C.mechs.some(x => x !== P && hyp(x.x-P.x, x.z-P.z) < x.def.r+P.def.r+2), Z = C.zones.some(z => z.k === 'pull' && z.team === 1 && hyp(z.p[0]-P.x, z.p[2]-P.z) < z.r+4), c = (T ? '碰撞 ' : '')+(Z ? '重力井 ' : '')+(P.rootT > 0 ? '鎖足 ' : '')+(P.slow > 0 ? '緩速 ' : '')+(P.ab.on > 0 ? P.ab.id : ''); WHY[c] = (WHY[c] || 0)+1; } }
  }
  assert(B.over && C.over, '兩邊都要結束'); if (!broke) assert.deepEqual(got, srv.map(e => e[0]), '事件逐則相符'); assert.equal(C.over.win, B.over.win < 0 ? -1 : F(B.over.win)); assert.equal(C.mode, mode); KB.push(bytes/1024/B.t); if (mode === 'kill') assert(C.over.why === 'time' && !C.points.length); return srv.length;
}

// 不認得、或內容殘缺的事件：退回原位，不影響前後
{ const w = new Writer(64); assert(putEvent(w, 1, { k: 'split', p: [1, 2, 3], team: 0 })); const o = w.o; assert.equal(putEvent(w, 1, { k: 'nope' }), false); assert.equal(putEvent(w, 1, { k: 'toString' }), false); assert.equal(putEvent(w, 1, { k: 'blink', m: { nid: 1 }, a: null }), false); assert.equal(w.o, o); }
let bad = 0; console.error = (...a) => { bad++; log(...a); }; let n = 0; for (const mode of MODE_IDS) for (let g = 0; g < GAMES; g++) { const k = game(mode, g+(mode === 'kill' ? 100 : 0)); if (g % 5 !== 4) n += k; } console.error = log;
const miss = (all, has) => [...all].filter(x => !has.has(x)), need = ['claim', 'cap', 'lost', 'warn', 'bounce', 'split', 'mine', 'zone', 'orbital', 'blink', 'rewind', 'mark', 'grapple', 'reflect', 'ready', 'recall', 'wing', 'drop', 'pick']; const by = {}; for (const [d, id] of SHOT) (by[id] ||= []).push(d);
const E = Object.entries(ERR).map(([k, v]) => [k, q(v, .95), q(v, .5)]).sort((a, b) => b[1]-a[1]), worst = Object.entries(by).map(([k, v]) => [k, q(v, .99)]).sort((a, b) => b[1]-a[1]);
console.log(`鏡像 ${GAMES*2} 場、事件 ${n} 則逐一相符；斷線重連 ${cut} 次、接回場上物件 ${held} 個；上場武器 ${guns.size}/${WEAPON_IDS.length}、技能 ${cast.size}/${Object.keys(ABILITIES).length}；別人位置誤差 p99 ${(q(FAR, .99)*100).toFixed(0)} 公分（瞬移 ${jumps} 幀另計）；彈體誤差最大三種 p99 ${worst.slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(2)}m`).join('、')}；自己預測修正 p95 最大三種 ${E.slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(2)}m`).join('、')}；下行 ${Math.max(...KB).toFixed(1)} KB/s`);
if (process.argv[3]) console.log(E.map(e => e[0]+' '+e[1].toFixed(2)).join('  '), '\n', worst.slice(0, 12).map(e => e[0]+' '+e[1].toFixed(2)).join('  '), '\n修正超過半公尺時的情況', WHY, '\n沒出現', miss(need, seen), '武器', miss(WEAPON_IDS, guns), '技能', miss(Object.keys(ABILITIES), cast));
console.log(`被洪水沖走時的預測修正 ${WASH.length} 幀，p95 ${(q(WASH, .95)*100).toFixed(0)} 公分`); assert(WASH.length > 100 && q(WASH, .95) < .6, '洪水中的走位預測誤差太大');
assert.equal(bad, 0, '有事件被略過'); assert(cut > 0); assert.equal(LAND.size, 2, '自己與別人的巨像都要落地過'); assert.deepEqual(miss(need, seen), [], '新事件都要出現過'); assert(q(FAR, .99) < .5 && worst[0][1] < 1.5 && E[0][1] < 1, '誤差超過門檻');
