/* 無畫面整場模擬。兩段：
   一、照真實配對跑每張地圖的兩種模式，驗證可達性、沒有卡死/NaN、兩邊勝率、技能與狀態事件都真的發生。
   二、同階、隨機配裝的平衡賽，統計每把武器與每台機甲；同級距中位數 1.8 倍以上算離群，直接判失敗。
   每場各有自己的亂數種子，互不相干，所以分給多條 worker 平行跑，結果與單線相同。
   用法 node test/sim.mjs [每圖場數] [平衡賽場數] */
import { cpus } from 'os';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { getMap, MAP_IDS } from '../js/maps.js';
import { Battle, RULES } from '../js/battle.js';
import { makeBot, botCol, outfit, think, tierCap, STYLES } from '../js/ai.js';
import { MECHS, WEAPONS, MECH_IDS, COL_IDS, WEAPON_IDS, ABILITIES, power } from '../js/data.js';
import { rng, hyp } from '../js/math.js';
const N = isMainThread ? +(process.argv[2] ?? 24) : workerData.N, Q = isMainThread ? +(process.argv[3] ?? 260) : workerData.Q, SH = Math.max(4, Math.min(10, cpus().length-2)), K = isMainThread ? -1 : workerData.K, dt = 1/30; let bad = 0; const fail = t => { bad++; console.log('✗', t); };
const pick = (r, a) => a[Math.floor(r()*a.length)], seen = {}, abi = {}, KN = ['kin', 'eng', 'exp'];
const finite = m => [m.x, m.y, m.z, m.hp, m.tyaw, m.vx, m.vz, m.gE, m.gR].every(Number.isFinite) && m.w.every(w => !w || [w.hp, w.ammo, w.cd].every(Number.isFinite));
/* 把各 worker 的統計加總 */
const merge = (a, b) => { for (const k in b) typeof b[k] === 'number' ? a[k] = (a[k]||0)+b[k] : merge(a[k] ||= Array.isArray(b[k]) ? [] : {}, b[k]); return a; };
const part = isMainThread ? merge({}, {}) : null; if (isMainThread) for (const o of await Promise.all(Array.from({ length: SH }, (_, k) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { N, Q, K: k } }); w.on('message', ok); w.on('error', no); })))) { bad += o.bad; merge(seen, o.seen); merge(abi, o.abi); merge(part, { maps: o.maps, G: o.G, H: o.H, side: o.side, C: o.C || {} }); }
const maps = {};
function run(map, pilots, seed, each, mode = 'beacon') {
  const B = new Battle({ map, pilots, seed, mode }), still = new Map(); let k = 0, idle = 0, samp = 0, stuck = 0;
  while (!B.over && k++ < 30*(RULES.time+5)) {
    for (const p of pilots) think(B, p, dt); B.step(dt);
    for (const e of B.ev) { seen[e.k] = (seen[e.k]||0)+1; if (e.k === 'cast') abi[e.id] = (abi[e.id]||0)+1; if (e.k === 'status' && e.on) seen['s:'+e.s] = (seen['s:'+e.s]||0)+1;
      if (e.k === 'boom' && !e.air && !(e.n && e.n.every(Number.isFinite) && /mech|shield|ground|wall/.test(e.surf))) fail('boom 缺表面資訊'); if (e.k === 'hurt' && !(e.v >= 0 && KN.includes(e.kind) && e.id)) fail('hurt 欄位不全 '+e.kind+e.id); if (each) each(e, B); } B.ev.length = 0;
    for (const m of B.mechs) { samp++; const mv = hyp(m.vx, m.vz) > .5, hold = m.ab.on > 0 || m.rootT > 0; if (!mv) idle++; const q = still.get(m) || [m.x, m.z, 0]; if (hyp(m.x-q[0], m.z-q[1]) > 2 || hold || (m.target && B.sees(m, m.target)) || B.points.some(c => hyp(c.x-m.x, c.z-m.z) < 14)) still.set(m, [m.x, m.z, 0]); else { q[2] += dt; if (q[2] > 12) { stuck++; q[2] = 0; } still.set(m, q); }
      if (!finite(m)) { fail('NaN '+m.id); m.hp = 0; } if (m.hp > m.max+1e-6 || m.gE > 101 || m.gR > 101) fail('數值越界 '+m.id); if (each) each({ k: 'alive', m }, B); }
  }
  if (!B.over) fail('打不完'); return { B, idle: idle/samp, stuck };
}
for (const id of MAP_IDS) for (const mode of ['beacon', 'kill']) {
  const map = getMap(id); let reach = 0, tot = 0, t0 = Date.now(); for (const t of [0, 1]) for (const s of map.spawns[t]) for (const p of map.points) if (isMainThread) { tot++; if (map.path(...s, p.x, p.z)) reach++; }
  const win = [0, 0, 0], why = {}; let time = 0, kills = 0, caps = 0, idle = 0, stuck = 0;
  for (let g = 0; g < N; g++) { if (g % SH !== K) continue; const r = rng(g*77+5+(MAP_IDS.indexOf(id)*2+(mode === 'kill'))*7919), nm = new Set(), P = [0, 0, 0, 1, 1, 1].map(t => { const b = makeBot(r, t, 1+g % 34, g*60 % 1500, nm); b.col = botCol(r, outfit(r, COL_IDS[g % 3], 1+g % 34, b.cap, b.brain.style), b.cap, b.brain.style); return b; }), o = run(map, P, g+1, null, mode), B = o.B; if (B.over) { win[B.over.win < 0 ? 2 : B.over.win]++; why[B.over.why] = (why[B.over.why]||0)+1; } time += B.t; idle += o.idle; stuck += o.stuck; for (const p of P) { kills += p.st.kills; caps += p.st.caps; for (const q of p.squad) if (MECHS[q.id].t > tierCap(g*60 % 1500)) fail('超出段位品階'); } }
  if (!isMainThread) { maps[id+mode] = { win, why, time, kills, caps, idle, stuck }; continue; }
  { const o = part.maps[id+mode]; o.win.forEach((v, i) => win[i] = v); Object.assign(why, o.why); ({ time, kills, caps, idle, stuck } = o); }
  console.log(`${map.name} ${mode} 可達 ${reach}/${tot} 勝場 ${win.join('/')} 平均 ${(time/N).toFixed(0)}s 擊毀 ${(kills/N).toFixed(1)} 佔點 ${(caps/N).toFixed(1)} 靜止 ${(idle/N*100).toFixed(0)}% 卡住 ${stuck} 次 結束 ${JSON.stringify(why)} ${((Date.now()-t0)/1000).toFixed(1)}s`);
  if (reach < tot) fail('有信標走不到'); if (N >= 30 && Math.abs(win[0]-win[1]) > 2.6*Math.sqrt(N)) fail('兩邊勝率失衡'); if (stuck > N*.5) fail('卡住太多次');
}
/* 平衡賽：每把武器被抽到的機會相同；輸出除以等級倍率與存活時間後才能互比 */
const G = isMainThread ? part.G || {} : {}, H = isMainThread ? part.H || {} : {}, side = isMainThread ? part.side : [0, 0, 0];
if (Q) {
  const C = isMainThread ? part.C : { d: {}, t: {}, at: {}, n: 0 }; if (!isMainThread) globalThis.CC = C;
  const g0 = id => G[id] ||= { d: 0, t: 0 }, h0 = id => H[id] ||= { d: 0, t: 0, n: 0, k: 0, x: 0 }, by = z => WEAPON_IDS.filter(i => WEAPONS[i].size === z);
  for (let g = 0; g < Q; g++) {
    if (g % SH !== K) continue;
    const r = rng(g*131+9), map = getMap(MAP_IDS[g % MAP_IDS.length]), P = [0, 0, 0, 1, 1, 1].map((team, i) => { const style = pick(r, Object.keys(STYLES)), ids = [...MECH_IDS].sort(() => r()-.5).slice(0, 3); return { name: 'b'+i, team, ai: true, rank: 900, brain: { style, ...STYLES[style], skill: .62, chat: {} }, s: null, squad: ids.map(id => { const e = outfit(r, id, 10, 5, style); e.w = e.w.map((w, k) => ({ id: pick(r, by(MECHS[id].slots[k][0])), lv: 10, mk: 1, sp: null })); e.lv = 10; e.sp = null; e.mods = []; e.pilot = null; e.wing = null; return e; }) }; }); P.forEach((p, i) => { const e = outfit(r, COL_IDS[(g+i) % 3], 10, 5, p.brain.style); e.w = e.w.map((w, k) => ({ id: pick(r, by(MECHS[e.id].slots[k][0])), lv: 10, mk: 1, sp: null })); e.lv = 10; e.sp = null; e.mods = []; e.pilot = null; e.wing = null; p.col = e; });
    const { B } = run(map, P, g+1, (e, B0) => { const c = power(10);
      if (e.k === 'alive') { h0(e.m.id).t += dt; for (const w of e.m.w) if (w) g0(w.id).t += dt; } else if (e.k === 'deploy') h0(e.m.id).n++;
      else if (e.k === 'hurt') { h0(e.by.id).d += e.v/c; h0(e.m.id).x += e.v/c; if (WEAPONS[e.id]) g0(e.id).d += e.v/c/(MECHS[e.by.id].out || 1); if (e.by.big) C.d[e.id] = (C.d[e.id]||0)+e.v/c; } else if (e.k === 'kill') h0(e.by.id).k++; 
      if (e.k === 'ready') { C.n++; C.at[Math.min(9, B0.t/45|0)] = (C.at[Math.min(9, B0.t/45|0)]||0)+1; } if (e.k === 'alive' && e.m.big) C.t[e.m.id] = (C.t[e.m.id]||0)+dt; }, g % 2 ? 'kill' : 'beacon');
    if (B.over) side[B.over.win < 0 ? 2 : B.over.win]++;
  }
  if (isMainThread) {
  const med = a => [...a].sort((x, y) => x-y)[a.length>>1], table = (title, ids, val, extra) => { const v = ids.map(val), m = med(v); console.log(`${title}（中位 ${m.toFixed(0)}）`, ids.map((i, k) => [i, v[k]/m]).sort((a, b) => b[1]-a[1]).map(([i, x]) => `${i} ${x.toFixed(2)}${extra ? extra(i) : ''}`).join('  ')); ids.forEach((i, k) => { if (v[k] > m*1.8) fail(`${i} 高於中位 ${(v[k]/m).toFixed(2)} 倍`); if (v[k] < m*.45) fail(`${i} 只有中位 ${(v[k]/m).toFixed(2)} 倍`); }); };
  console.log(`平衡賽 ${Q} 場 勝場 ${side.join('/')}`);
  for (const z of ['L', 'M', 'H']) table(`武器 ${z} 每秒輸出`, by(z), i => G[i].d/G[i].t);
  table('巨像 每命輸出', COL_IDS, i => H[i].d/H[i].n, i => `(K/D ${(H[i].k/H[i].n).toFixed(2)}，存活 ${(C.t[i]/H[i].n).toFixed(0)}s)`); console.log(`巨像充滿 每場 ${(C.n/Q).toFixed(1)}/6 時間分布(每 45 秒)`, JSON.stringify(C.at), '招式輸出', Object.entries(C.d).filter(([k]) => ABILITIES[k]).map(([k, v]) => `${k} ${(v/H[COL_IDS.find(i => MECHS[i].abi === k)]?.n || 0).toFixed(0)}`).join(' '));
  for (const c of ['輕型', '中型', '重型']) table(`機甲 ${c} 每命輸出`, MECH_IDS.filter(i => MECHS[i].cls === c), i => H[i].d/H[i].n, i => `(K/D ${(H[i].k/H[i].n).toFixed(2)})`);
  }
}
if (!isMainThread) { parentPort.postMessage({ bad, seen, abi, maps, G, H, side, C: globalThis.CC }); process.exit(0); }
if (N >= 20) { for (const a in ABILITIES) if (!abi[a]) fail('技能沒有被用過 '+a); for (const k of ['part', 'fixed', 'salvo', 'snare', 'emp', 'burnaura', 'dome', 's:burn', 's:acid', 's:emp', 's:root', 's:slow', 'warn', 'bounce', 'split', 'mine', 'zone', 'orbital', 'blink', 'mark', 'rewind', 'grapple', 'reflect', 'claim', 'cap', 'wing']) if (!seen[k]) fail('事件沒有發生過 '+k); }
console.log('事件', JSON.stringify(seen)); console.log(bad ? `失敗 ${bad}` : 'sim 通過'); process.exit(bad ? 1 : 0);
