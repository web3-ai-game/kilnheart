/* 戰鬥模擬：純邏輯，不碰 DOM/WebGL，node 可直接跑。畫面層只讀狀態與 ev 事件。 */
import { MECHS, WEAPONS, WINGS, wingK, ABILITIES, isCol, power, total, gunBonus, dKey } from './data.js';
import { perilAt, PERIL } from './maps.js';
import { clamp, wrap, turnTo, yawOf, yawDir, norm, sub, add, len, dot, rng, hyp } from './math.js';

const G = 24, CAP_R = 13;
/* 兩種模式。beacon 搶信標：站 seize 秒搶下，再倒數 hold 秒才算佔領；倒數期間原主站回來就當場收復。
   kill 無限殺戮：陣亡可重複出擊任何一台，時間到比擊毀數。 */
export const RULES = { rush: 60, time: 480, tickets: 300, kill: 14, drain: .85, capR: CAP_R, seize: 3, hold: 30, killTime: 180 };
export const MODES = { beacon: { name: '搶信標', desc: '站上信標 3 秒搶下，守住 30 秒倒數才算佔領。佔得多的一方持續扣對手戰力。' }, kill: { name: '無限殺戮', desc: '機甲無限重新出擊，三分鐘內比分高的隊伍獲勝，最後一分鐘擊毀算兩分。' } };
const WMUL = { L: .82, M: .9, H: .95 };
/* 狀態與部位的規則值。計量條滿 100 觸發，觸發結束後 IMMUNE 秒內不再累積 */
export const FX = { dot: 3, empT: 4, rootT: 1.6, immune: 5, hold: 1.5, decay: 12, empOut: .65, back: 1.25, partHp: .28, partShare: .45, fixT: 14, fixHp: .5 };
/* 齊射用的內建火箭，不佔掛點，也不進武器庫 */
export const SALVO = { id: 'salvo', name: '內建火箭', size: 'M', kind: 'exp', mode: 'homing', dmg: 135, rate: 10, mag: 12, reload: 1, range: 125, spread: .22, splash: 3, spd: 70, col: [1, .45, .15] };
/* 浮游砲子機的槍，同樣不進武器庫 */
export const DRONE = { id: 'drone', name: '浮游砲', size: 'L', kind: 'eng', mode: 'ray', dmg: 74, rate: 4, mag: 1, reload: 1, range: 72, spread: 0, col: [.35, .9, 1] };
/* 對牆的碰撞半徑：要包住掛在兩側的武器，不然貼牆時槍會插進去。被打中的判定仍用 def.r */
export const wallR = d => clamp(Math.max(...d.slots.map(s => Math.abs(s[1])))+.9, d.r, d.r+.8);
/* 巨像：打出傷害、挨打、擊毀、佔點都會充能，滿了叫一次。每場一台，佔出戰位 3，不算在三台機甲裡 */
/* 充能倍率依模式：殺戮只有三分鐘，巨像要趕得上中盤 */
export const TC = { mode: { kill: 1.9, beacon: 1.3 }, base: 1/400, dmg: .2, hurt: .09, kill: .12, cap: .1, drop: 62 }, COL_BAY = 3;
/* 新手充能加速：前十場機體太弱，照原速整場叫不出巨像 */
export const tcEase = games => games < 1 ? 2 : games < 5 ? 1.6 : games < 10 ? 1.3 : 1;
const BREATH = { id: 'breath', kind: 'eng', fx: ['burn', .5] };
/* 走窄道時縮到的機身核心；巨像只縮一點，它本來就不該擠進巷子 */
const SLIM = 2.35, core = d => d.k > 1 ? 3.5 : Math.min(d.r, SLIM);
/* 空投：每隔一段時間落一箱在兩隊中線附近，踩到就拿走。MEND 修復、CORE 技能立即就緒並替巨像充能、OVER 火力提升 */
export const DROP = { first: 22, every: 34, fall: 7, stay: 40, r: 4.5, mend: .35, core: .25, over: 12, boost: 1.25 }, CRATES = [{ id: 'mend', name: '維修箱', desc: '修復 35% 裝甲與全部武器' }, { id: 'core', name: '核心箱', desc: '技能立即就緒，巨像充能 +25%' }, { id: 'over', name: '超載箱', desc: '12 秒內火力 +25%' }];
/* 前進據點離中線的比例 */
const FRONT = .68;
const MOVES = { dash: 1, leap: 1, blitz: 1, hover: 1, blink: 1, rewind: 1 };

export class Battle {
  constructor({ map, pilots, seed = 1, mode = 'beacon' }) {
    // 每場有自己的障礙清單：能量牆會臨時加進去，不能弄髒共用的地圖
    this.map = Object.create(map); this.map.obs = [...map.obs]; this.mode = mode; this.pilots = pilots; this.rnd = rng(seed); this.t = 0; this.left = mode === 'kill' ? RULES.killTime : RULES.time; this.tk = mode === 'kill' ? [0, 0] : [RULES.tickets, RULES.tickets]; this.zones = []; this.walls = []; this.drones = []; this.timed = []; this.nextDrop = DROP.first;
    this.rally = [false, false]; this.mechs = []; this.shots = []; this.ev = []; this.over = null; this.uid = 1;
    this.points = mode === 'kill' ? [] : map.points.map(p => ({ ...p, y: map.H(p.x, p.z), own: -1, was: -1, claim: -1, cd: 0, prog: 0, cnt: [0, 0] }));
    pilots.forEach((p, i) => { p.idx = i; p.used = new Set(); p.mech = null; p.wait = 0; p.col ||= null; p.colUsed = false; p.tc = 0; p.st = { dmg: 0, kills: 0, caps: 0, deaths: 0, heal: 0 }; });
  }
  emit(k, o) { this.ev.push({ k, ...o }); }
  gain(p, v) { if (!p.col || p.colUsed || p.tc >= 1 || this.over) return; p.tc = Math.min(1, p.tc+v*(p.tcK || 1)*TC.mode[this.mode]); if (p.tc >= 1) this.emit('ready', { p }); }
  /* 巨像可以叫了嗎 */
  titan(p) { return !!p.col && !p.colUsed && p.tc >= 1; }
  bay(p, i) { return i === COL_BAY ? p.col : p.squad[i]; }
  /* 原機退場整備：不算擊毀，之後還能再出擊 */
  recall(m) { const p = m.p; if (m.ab.on > 0) this.endAbi(m, m.ab); this.emit('recall', { m }); m.hp = 0; p.used.delete(m.bay); p.mech = null; this.mechs = this.mechs.filter(q => q !== m); }
  alive(p) { return this.mode === 'kill' || this.titan(p) || p.squad.some((_, i) => !p.used.has(i)); }
  deploy(p, i) {
    const col = i === COL_BAY, old = p.mech; if (this.over || (col ? !this.titan(p) : old || !p.squad[i] || (p.used.has(i) && this.mode !== 'kill'))) return null;
    if (col) { p.colUsed = true; if (old) this.recall(old); } else { if (this.mode === 'kill') p.used.clear(); p.used.add(i); }
    const s = this.bay(p, i), d = MECHS[s.id], tm = this.pilots.filter(q => q.team === p.team), [x, z] = old ? [old.x, old.z] : this.map.spawns[p.team][tm.indexOf(p) % 3], pw = power(s.lv, s.mk), yaw = old ? old.tyaw : p.team ? Math.PI/2 : -Math.PI/2, t = total(s), max = d.hp*pw*(1+(t.hp||0)), part = max*FX.partHp*(1+(t.part||0));
    const m = { wr: wallR(d), bay: i, big: isCol(s.id), uid: this.uid++, p, team: p.team, id: s.id, def: d, e: s, bon: t, paint: s.paint || null, lv: s.lv, mk: s.mk, pw, max, hp: max, x, z, y: this.map.H(x, z), vx: 0, vz: 0, vy: 0, air: false, yaw, tyaw: yaw, pitch: 0, target: null, aim: null, hit: 0, slow: 0, prot: 3, spd: d.speed*(1+(t.spd||0)),
      fx: { burn: 0, acid: 0 }, pool: { burn: 0, acid: 0 }, dotBy: {}, dotId: {}, dotAcc: { burn: 0, acid: 0 }, dotT: 0, gE: 0, gR: 0, gT: 0, empT: 0, rootT: 0, imE: 0, imR: 0, dome: null, markT: 0, yank: null, hist: d.abi === 'rewind' ? [] : null, histT: 0,
      boost: 0, ab: { id: d.abi, cd: 0, on: 0, max: ABILITIES[d.abi].cd*(1-(t.cd||0)) }, in: { x: 0, z: 0, fire: [], abi: false, reload: false }, w: s.w.map((g, k) => g && this.gun(g, k, t, part, d.out || 1)), wing: this.wing(s.wing), ws: null };
    // 巨像從天而降：落點要站得下，砸地時震開周圍敵機
    if (m.big) { const q = this.spot(m, x, z, 18) || this.spot(m, ...this.map.spawns[p.team][tm.indexOf(p) % 3], 40); if (q) [m.x, m.y, m.z] = q; m.y += TC.drop; m.vy = -30; m.air = m.leap = m.drop = true; }
    // 大地圖的殺戮模式：再出擊時改從前進據點上場，附近有敵人就退回後方
    else if (this.mode === 'kill' && this.map.W > 300 && this.t > 5) { const X = x*FRONT, near = this.foes(p.team).some(f => hyp(f.x-X, f.z-z) < 75), q = near ? null : this.spot(m, X, z*2, 14) || this.spot(m, X, z, 14); if (q) [m.x, m.y, m.z] = q; }
    p.mech = m; this.mechs.push(m); this.emit('deploy', { m }); return m;
  }
  /* 伴機的戰鬥狀態。開場先等三秒才開始動作；k 是等級倍率 */
  wing(g) { const D = g && WINGS[g.id]; if (!D) return null; const k = wingK(g.lv); return { id: g.id, lv: g.lv, d: D, k, cd: 3, max: g.id === 'halcyon' ? D.cd/k : D.cd, fly: [] }; }
  /* w.d 是套完專精與模組加成的武器表，HUD 直接讀它就會是實際彈匣與裝填 */
  gun(g, k, t, part, out = 1) {
    const D = WEAPONS[g.id], b = gunBonus(g), d = { ...D, id: g.id, rate: D.rate*(1+(b.rate||0)), mag: Math.max(1, Math.round(D.mag*(1+(b.mag||0)))), reload: D.reload*(1-Math.min(.6, (t.reload||0)+(b.reload||0))), range: D.range*(1+(b.range||0)+(t.range||0)), spread: D.spread*(1-Math.min(.7, (b.spread||0)+(t.spread||0))) };
    return { id: g.id, d, slot: k, dmg: D.dmg*out*power(g.lv, g.mk)*(1+(b.dmg||0))*(1+(t.dmg||0)+(t[dKey[D.kind]]||0)), lv: g.lv, mk: g.mk, ammo: d.mag, cd: 0, rl: 0, spin: 0, chg: 0, idle: 0, n: 0, bq: 0, heat: 0, hot: null, hp: part, maxHp: part, broken: false, fix: 0 };
  }
  /* 站得下嗎：不碰障礙、不出界、不疊到別台機甲 */
  free(m, x, y, z) { const M = this.map, [a, b] = M.push(x, y, z, m.wr); return hyp(a-x, b-z) < .02 && Math.abs(x) <= M.W/2-3 && Math.abs(z) <= M.D/2-3 && !this.mechs.some(q => q !== m && q.hp > 0 && Math.abs(q.y-y) < 8 && hyp(q.x-x, q.z-z) < q.def.r+m.def.r); }
  /* 離指定點最近、站得下的地面；找不到回 null */
  spot(m, x, z, R = 9) { const M = this.map; for (let r = 0; r <= R; r += .75) for (let k = 0, n = r ? 16 : 1; k < n; k++) { const X = x+Math.sin(k/n*6.2832)*r, Z = z+Math.cos(k/n*6.2832)*r, y = M.H(X, Z); if (this.free(m, X, y, Z)) return [X, y, Z]; } return null; }
  /* 每步收尾：留在場內、不插進障礙。平常連掛在兩側的武器一起擋（wr）；走進窄道才縮成機身核心 SLIM，不然重型機甲過不了巷口。
     核心寬度立刻推開，剩下的寬度限速推，出窄道時才不會彈一下 */
  settle(m, dt = 1/60) {
    const M = this.map, bx = M.W/2-3, bz = M.D/2-3, r = core(m.def); if (m.yank) return;
    const go = q => { let x = m.x, z = m.z; for (let i = 0; i < 4; i++) { const X = clamp(x, -bx, bx), Z = clamp(z, -bz, bz); [x, z] = M.push(X, m.y, Z, q); if (hyp(x-X, z-Z) < .02 && Math.abs(x) < bx+.02 && Math.abs(z) < bz+.02) return [x, z]; } return null; };
    for (const q of [1, .85, .7, .5]) { const p = go(r*q); if (p) { [m.x, m.z] = p; break; } } m.x = clamp(m.x, -bx, bx); m.z = clamp(m.z, -bz, bz);
    if (M.touch(m.x, m.y, m.z, m.wr).length && !M.narrow(m.x, m.y, m.z, m.wr, r)) { const p = go(m.wr); if (p) { const l = hyp(p[0]-m.x, p[1]-m.z), k = l > 1e-4 ? Math.min(1, Math.max(22, hyp(m.vx, m.vz)*1.3)*dt/l) : 0; m.x += (p[0]-m.x)*k; m.z += (p[1]-m.z)*k; } }
  }
  center(m) { return [m.x, m.y + m.def.h*.55, m.z]; }
  /* 掛點世界座標（含俯仰），畫面與彈道用同一條公式 */
  mount(m, k, fwd = 0) {
    const [, x, y, z] = m.def.slots[k], c = Math.cos(m.tyaw), s = Math.sin(m.tyaw), kk = WMUL[m.def.slots[k][0]]*(m.def.k || 1), Y = y + Math.sin(m.pitch)*fwd*kk, Z = z - Math.cos(m.pitch)*fwd*kk;
    return [m.x + x*c + Z*s, m.y + m.def.hip + Y, m.z - x*s + Z*c];
  }
  /* 殺戮模式一次擊毀值幾分：最後一分鐘加倍，落後的人還追得回來 */
  worth(f) { return (this.left < RULES.rush ? 2 : 1)*(f?.big ? 2 : 1); }
  sees(a, b) { const p = this.center(a); p[1] = a.y + a.def.h*.8; const q = this.center(b); return this.map.ray(p, q) === null || this.map.ray(p, [q[0], b.y + b.def.h*.9, q[2]]) === null; }
  on(m, id) { return m.ab.on > 0 && m.ab.id === id; }
  hidden(m) { return m.ab.on > 0 && (m.ab.id === 'cloak' || m.ab.id === 'phase'); }
  range(m, w) { return w.d.range*(this.on(m, 'overwatch') ? 1.25 : 1); }
  /* 出手當下的傷害倍率 */
  out(m) { return (m.empT > 0 ? FX.empOut : 1)*(this.on(m, 'overload') ? 1.5 : 1)*(this.on(m, 'overwatch') ? 1.3 : 1)*(this.rally[m.team] ? 1.2 : 1)*(m.boost > 0 ? DROP.boost : 1); }
  foes(t) { return this.mechs.filter(m => m.team !== t && m.hp > 0); }
  lead(m, w, T) { const c = this.center(T), d = w.d; if (d.mode === 'ray' || d.mode === 'flame' || d.cruise) return c; const t = hyp(c[0]-m.x, c[2]-m.z)/d.spd; return [c[0]+T.vx*t, c[1] - (d.splash && d.mode !== 'homing' ? T.def.h*.25 : 0), c[2]+T.vz*t]; }

  step(dt) {
    if (this.over) return; this.t += dt; this.left -= dt; for (const p of this.pilots) this.gain(p, TC.base*dt);
    for (const p of this.pilots) { if (p.mech && p.mech.hp <= 0) p.mech = null; if (!p.mech && p.wait > 0) p.wait -= dt; }
    this.rally = [0, 1].map(t => this.mechs.some(m => m.team === t && m.hp > 0 && this.on(m, 'rally')));
    for (const m of this.mechs) if (m.hp > 0) { this.stepFx(m, dt); if (m.hp > 0) this.stepMech(m, dt); if (m.wing && m.hp > 0) this.stepWing(m, dt); }
    for (let i = 0; i < this.mechs.length; i++) for (let j = i+1; j < this.mechs.length; j++) { const a = this.mechs[i], b = this.mechs[j], dx = b.x-a.x, dz = b.z-a.z, l = hyp(dx, dz) || .01, r = a.def.r+b.def.r; if (l < r && !a.yank && !b.yank && Math.abs(a.y-b.y) < (a.y < b.y ? a : b).def.h*.85) { const k = Math.min((r-l)/2, a.air || b.air ? 26*dt : 9)/l; a.x -= dx*k; a.z -= dz*k; b.x += dx*k; b.z += dz*k; for (const [u, v] of [[a, b], [b, a]]) if (u.air && u.y > v.y+2) u.vy = Math.max(u.vy, -3); } }
    for (const m of this.mechs) if (m.hp > 0) this.settle(m, dt);
    this.stepShots(dt); this.stepField(dt); this.stepPeril(dt); this.stepDrops(); this.stepPoints(dt);
    this.mechs = this.mechs.filter(m => m.hp > 0);
    if (this.mode === 'kill') { if (this.left <= 0) { const [a, b] = this.tk; this.over = { win: a === b ? -1 : a > b ? 0 : 1, why: 'time' }; this.emit('over', this.over); } return; }
    const out = [0, 1].map(t => this.pilots.filter(p => p.team === t).every(p => !p.mech && !this.alive(p)));
    if (this.tk[0] <= 0 || this.tk[1] <= 0 || this.left <= 0 || out[0] || out[1]) {
      const a = out[0] ? -1 : this.tk[0], b = out[1] ? -1 : this.tk[1]; this.over = { win: Math.abs(a-b) < .5 ? -1 : a > b ? 0 : 1, why: out[0] || out[1] ? 'wipe' : this.left <= 0 ? 'time' : 'tickets' }; this.emit('over', this.over);
    }
  }
  /* 機關發動時，這台機甲吃到多少。飛在上面、相位中、剛出場的不算 */
  peril(m, P = perilAt(this.map.peril, this.t)) { return P?.s && !m.yank && m.prot <= 0 && !this.on(m, 'phase') && m.y < this.map.H(m.x, m.z)+2 ? P.k*this.map.peril.at(m.x, m.z) : 0; }
  /* 火只把裝甲燒到剩一口氣，最後一擊留給對手 */
  stepPeril(dt) { const Q = this.map.peril; if (Q?.id !== 'burn') return; const P = perilAt(Q, this.t); if (P?.s) for (const m of this.mechs) { const k = this.peril(m, P), lo = m.max*PERIL.floor; if (k > 0 && m.hp > lo) m.hp = Math.max(lo, m.hp-m.max*PERIL.burn*k*dt*(m.big ? PERIL.big : 1)); } }
  stepDrops() {
    if (this.t < this.nextDrop) return; this.nextDrop += DROP.every; const M = this.map; if (this.left < DROP.fall+8 || !M.wide) return;
    for (let i = 0; i < 20; i++) { const k = M.cellOf((this.rnd()-.5)*M.W*.2, (this.rnd()-.5)*M.D*.74); if (k < 0 || !M.wide.ok[k]) continue; const [x, z] = M.cellPos(k); if (!M.path(...M.spawns[0][1], x, z)) continue;
      const p = [x, M.H(x, z), z], c = this.rnd()*CRATES.length | 0; this.zones.push({ k: 'supply', p, r: DROP.r, c, t: DROP.fall+DROP.stay, team: 2 }); this.emit('drop', { p, c }); return; }
  }
  grab(z) {
    if (z.t > DROP.stay) return false; let b = null, bd = 1e9; for (const m of this.mechs) { const l = hyp(m.x-z.p[0], m.z-z.p[2]); if (m.hp > 0 && l < z.r+m.def.r*.5 && l < bd && Math.abs(m.y-z.p[1]) < 4) { bd = l; b = m; } } if (!b) return false;
    const m = b, p = m.p; if (z.c === 0) { this.heal(m, null, m.max*DROP.mend); for (const w of m.w) if (w) { w.hp = w.maxHp; if (w.broken) { w.broken = false; w.fix = 0; this.emit('fixed', { m, w }); } } }
    else if (z.c === 1) { m.ab.cd = 0; if (p.col && !p.colUsed && p.tc < 1) { p.tc = Math.min(1, p.tc+DROP.core); if (p.tc >= 1) this.emit('ready', { p }); } } else m.boost = DROP.over;
    this.emit('pick', { m, c: z.c, p: z.p }); return true;
  }
  stepMech(m, dt) {
    const d = m.def, I = m.in, A = m.ab, M = this.map; if (m.hist && (m.histT -= dt) <= 0) { m.histT = .25; m.hist.push([m.x, m.y, m.z, m.hp]); if (m.hist.length > 20) m.hist.shift(); }
    // 被磁力錨拖行：前方有掩體就吊過頂面，不從牆裡穿過去；落點先挑站得下的位置
    if (m.yank) {
      const Y = m.yank, k = Math.min(1, dt/Y.t), vx = (Y.x-m.x)*k, vz = (Y.z-m.z)*k; let up = M.H(m.x+vx, m.z+vz); const cur = Math.max(up, M.top(m.x+vx, m.z+vz, m.wr)); for (let i = 0; i <= 5; i++) up = Math.max(up, M.top(m.x+vx*i*1.2, m.z+vz*i*1.2, m.wr)); m.x += vx; m.z += vz; m.vx = m.vz = 0; m.vy = 0; m.y = Math.max(cur, m.y+(up-m.y)*Math.min(1, dt*20)); m.air = m.y > M.H(m.x, m.z)+.6; Y.t -= dt; if (Y.t <= 0) m.yank = null;
    }
    m.hit = Math.max(0, m.hit-dt*4); m.prot = Math.max(0, m.prot-dt); m.boost = Math.max(0, m.boost-dt); const wash = this.map.peril?.flow ? this.peril(m) : 0;
    if (A.on > 0) { A.on -= dt; this.stepAbi(m, A, dt); if (A.on <= 0) this.endAbi(m, A); } else if (A.cd > 0) A.cd -= dt;
    let sp = m.spd * (m.slow > 0 ? .55 : 1) * (wash > .1 ? PERIL.slow : 1) * (this.on(m, 'phase') ? 2 : 1) * (this.on(m, 'overwatch') || this.on(m, 'quake') ? .3 : 1), l = hyp(I.x, I.z), ix = l > 1 ? I.x/l : I.x, iz = l > 1 ? I.z/l : I.z;
    if (m.rootT > 0 || this.on(m, 'siege')) ix = iz = l = 0;
    if (I.abi && A.cd <= 0 && A.on <= 0 && !m.air && m.empT <= 0 && !(m.rootT > 0 && MOVES[A.id])) this.cast(m, ix, iz); I.abi = false;
    if (this.on(m, 'dash') && m.rootT <= 0) { m.vx = m.dx*46; m.vz = m.dz*46; }
    else if (this.on(m, 'blitz') && m.rootT <= 0) { m.vx = m.dx*34; m.vz = m.dz*34; }
    else if (m.air && m.leap) { /* 躍起後保持水平速度 */ }
    else { const back = l > .1 && Math.cos(yawOf(ix, iz)-m.tyaw) < -.4 ? .8 : 1, k = 1-Math.exp(-dt*(l > .1 ? 4.5 : 7)); m.vx += (ix*sp*back-m.vx)*k; m.vz += (iz*sp*back-m.vz)*k; }
    if (l > .15) { let y = yawOf(ix, iz); if (Math.cos(y-m.tyaw) < -.2) y += Math.PI; m.yaw = turnTo(m.yaw, y, d.turn*1.3*dt); } else if (Math.abs(wrap(m.tyaw-m.yaw)) > 1.2) m.yaw = turnTo(m.yaw, m.tyaw, d.turn*dt);
    // 分軸移動，撞坡面時還能沿牆滑
    const go = (dx, dz) => { const s = hyp(dx, dz); if (s < 1e-6) return; const nx = m.x+dx, nz = m.z+dz, ux = dx/s, uz = dz/s, h0 = M.H(m.x, m.z), h1 = M.H(m.x+ux*1.6, m.z+uz*1.6); if (m.y < h1-1.2 && h1-Math.max(h0, m.y) > 1.35) return false; m.x = nx; m.z = nz; return true; };
    const ox = m.x, oz = m.z; if (go(m.vx*dt, m.vz*dt) === false) { if (go(m.vx*dt, 0) === false) m.vx *= .5; if (go(0, m.vz*dt) === false) m.vz *= .5; }
    this.settle(m, dt);
    // 被牆擋住時速度要跟著掉，否則腳在走、人沒動，AI 也不知道自己卡住了
    { const ax = (m.x-ox)/dt, az = (m.z-oz)/dt, v = hyp(m.vx, m.vz); if (v > 1 && hyp(ax, az) < v*.7) { m.vx = ax; m.vz = az; } }
    if (wash > 0 && !this.on(m, 'siege')) { const [u, v] = M.peril.flow(m.x, m.z, wash/Math.max(.01, M.peril.at(m.x, m.z))), k = dt*(m.big ? PERIL.big : 1); if (go(u*k, v*k) === false) go(0, v*k); this.settle(m, dt); }
    // 落在貨櫃或屋頂上：踩住頂面，滑到最近的空地再落下，不沉進模型
    if (m.air && !m.yank) {
      const t = M.top(m.x, m.z, m.wr, m.y+.8), g = M.H(m.x, m.z); if (t > g+.8 && (m.y <= t || m.y+m.vy*dt < t)) {
        const hov = this.on(m, 'hover'); if (m.leap) this.land(m, t); m.y = t; m.vy = Math.max(m.vy, 0); m.air = true;
        if (!hov && m.vy <= 0) { const s = this.spot(m, m.x, m.z, 16); if (s) { const X = s[0]-m.x, Z = s[2]-m.z, l = hyp(X, Z) || .01, v = Math.min(l, 15*dt); m.x += X/l*v; m.z += Z/l*v; m.vx = X/l*15; m.vz = Z/l*15; } if (M.top(m.x, m.z, m.wr, m.y+.8) >= t-.01) m.vy = G*dt; }
      }
    }
    const h = M.H(m.x, m.z); if (this.on(m, 'hover')) { m.vy = clamp((h+10-m.y)*2.4, -7, 9); m.y = Math.max(h, m.y+m.vy*dt); m.air = true; } else if (m.y > h+.05 || m.vy > 0) { m.vy -= G*dt; m.y += m.vy*dt; m.air = m.y > h+.6; if (m.y <= h) this.land(m, h); else if (!m.leap && m.y < h+.8 && m.vy <= 0) { m.y = h; m.vy = 0; m.air = false; } } else { m.y = h; m.vy = 0; m.air = false; }
    // 軀幹朝瞄準點
    const T = m.aim || add(this.center(m), yawDir(m.tyaw), 50), cy = m.y+d.hip+.8, dx = T[0]-m.x, dz = T[2]-m.z; m.tyaw = wrap(turnTo(m.tyaw, yawOf(dx, dz), d.turn*dt*1.5)); m.pitch = turnTo(m.pitch, clamp(Math.atan2(T[1]-cy, Math.max(hyp(dx, dz), 3)), -.55, .65), 2.4*dt);
    for (const w of m.w) if (w) this.stepGun(m, w, dt);
    I.reload = false;
  }
  land(m, h) {
    const v = -m.vy; m.y = h; m.vy = 0; m.air = false; this.emit('land', { m, v });
    if (m.drop) { m.drop = m.leap = false; for (const f of this.foes(m.team)) { const d = hyp(f.x-m.x, f.z-m.z); if (d < 24 && Math.abs(f.y-m.y) < 9) { this.hurt(f, 1500*m.pw*(1-d/36), m, { src: this.center(m), aoe: true, kind: 'kin' }); this.slow(f, 2); } } this.emit('slam', { p: [m.x, m.y, m.z], r: 24, team: m.team, big: true }); return; }
    if (m.leap) { m.leap = false; for (const f of this.foes(m.team)) { const d = hyp(f.x-m.x, f.z-m.z); if (d < 14 && Math.abs(f.y-m.y) < 6) { this.hurt(f, 620*m.pw*this.out(m)*(1-d/22), m, { src: this.center(m), aoe: true, kind: 'kin' }); this.slow(f, 1.2); } } this.emit('slam', { p: [m.x, m.y, m.z], r: 14, team: m.team }); }
  }
  cast(m, ix, iz) {
    const A = m.ab; A.cd = A.max; A.on = ABILITIES[A.id].dur; A.n = 0; this.emit('cast', { m, id: A.id });
    const f = hyp(ix, iz) > .1 ? norm([ix, 0, iz]) : yawDir(m.tyaw);
    if (A.id === 'dash' || A.id === 'blitz') { m.dx = f[0]; m.dz = f[2]; }
    if (A.id === 'leap') { m.vy = 17.5; m.y += .7; m.leap = true; m.air = true; const s = hyp(ix, iz) > .1 ? 25 : 0; m.vx = f[0]*s; m.vz = f[2]*s; }
    const near = r => this.foes(m.team).filter(q => !this.on(q, 'phase') && hyp(q.x-m.x, q.z-m.z) < r && Math.abs(q.y-m.y) < 9), k = m.pw*this.out(m);
    if (A.id === 'shock') { for (const q of near(24)) { this.hurt(q, 760*k*(1-hyp(q.x-m.x, q.z-m.z)/40), m, { src: this.center(m), aoe: true, kind: 'kin' }); this.slow(q, 2.6); } this.emit('slam', { p: [m.x, m.y, m.z], r: 24, team: m.team }); }
    if (A.id === 'snare') { const F = yawDir(m.tyaw), hits = near(30).filter(q => dot(norm([q.x-m.x, 0, q.z-m.z]), F) > .5); for (const q of hits) { this.hurt(q, 320*k, m, { src: this.center(m), aoe: true, kind: 'kin' }); this.trigger(q, 'root', 1.8); } this.emit('snare', { m, dir: F, r: 30, hits }); }
    if (A.id === 'emp') { const hits = near(30); for (const q of hits) { this.hurt(q, 420*k, m, { src: this.center(m), aoe: true, kind: 'eng' }); this.trigger(q, 'emp', 4); } this.emit('emp', { m, r: 30, hits }); }
    if (A.id === 'blink') {
      const a = [m.x, m.y, m.z], M = this.map; for (let L = 24; L >= 6; L -= 1.5) { const s = this.spot(m, m.x+f[0]*L, m.z+f[2]*L, 1.5); if (!s) continue; [m.x, m.y, m.z] = s; m.vy = 0; m.air = false; break; }
      this.emit('blink', { m, a, b: [m.x, m.y, m.z] });
    }
    if (A.id === 'rewind' && m.hist.length) { const a = [m.x, m.y, m.z], [x, y, z, hp] = m.hist[0]; m.x = x; m.y = y; m.z = z; if (!this.free(m, x, y, z)) { const s = this.spot(m, x, z, 12); if (s) [m.x, m.y, m.z] = s; } m.vx = m.vz = m.vy = 0; m.hp = Math.max(m.hp, hp); m.pool.burn = m.pool.acid = 0; m.hist.length = 0; this.emit('rewind', { m, a, b: [m.x, m.y, m.z] }); }
    const pickT = R => { const L = this.foes(m.team).filter(q => !this.hidden(q) && q.prot <= 0 && hyp(q.x-m.x, q.z-m.z) < R); return L.includes(m.target) ? m.target : L.sort((p, q) => hyp(p.x-m.x, p.z-m.z)-hyp(q.x-m.x, q.z-m.z))[0]; };
    if (A.id === 'mark') { const q = pickT(120); if (q) { q.markT = 8; this.emit('mark', { m: q, by: m, t: 8 }); } else A.cd = 2; }
    if (A.id === 'grapple') { const q = pickT(34); if (q) { const u = norm([q.x-m.x, 0, q.z-m.z]), R = m.def.r+q.def.r+2.5; { const s = this.spot(q, m.x+u[0]*R, m.z+u[2]*R, 8); q.yank = { x: s ? s[0] : q.x, z: s ? s[2] : q.z, t: .42 }; } this.emit('grapple', { m, f: q, a: this.center(m), b: this.center(q) }); this.hurt(q, 460*k, m, { src: this.center(m), aoe: true, kind: 'kin' }); this.trigger(q, 'root', 1.3); } else A.cd = 2; }
    if (A.id === 'orbital') { const q = pickT(150), F = yawDir(m.tyaw), T = q ? [q.x, q.z] : m.aim ? [m.aim[0], m.aim[2]] : [m.x+F[0]*50, m.z+F[2]*50], p = [T[0], this.map.H(...T), T[1]]; this.timed.push({ t: 1.5, p, r: 10, dmg: 2700*k, m }); this.emit('warn', { p, r: 10, t: 1.5, team: m.team, id: 'orbital' }); }
    if (A.id === 'sunfall') {      // 五道光柱輪流分給最近的敵機，瞄的是它走過去的位置
      const L = this.foes(m.team).filter(q => !this.hidden(q) && q.prot <= 0 && hyp(q.x-m.x, q.z-m.z) < 150).sort((p, q) => hyp(p.x-m.x, p.z-m.z)-hyp(q.x-m.x, q.z-m.z)), F = yawDir(m.tyaw), a = m.aim || [m.x+F[0]*50, 0, m.z+F[2]*50];
      for (let i = 0; i < 5; i++) { const q = L[i % Math.max(1, L.length)], t = 1+i*.35, s = i ? 4 : 0, X = (q ? q.x+q.vx*t*.7 : a[0])+(this.rnd()-.5)*s*2, Z = (q ? q.z+q.vz*t*.7 : a[2])+(this.rnd()-.5)*s*2, p = [X, this.map.H(X, Z), Z]; this.timed.push({ t, p, r: 9, dmg: 2100*k, m }); this.emit('warn', { p, r: 9, t, team: m.team, id: 'orbital' }); }
    }
    if (A.id === 'wall') {
      const F = yawDir(m.tyaw), a = m.tyaw, x = m.x+F[0]*(m.def.r+6), z = m.z+F[2]*(m.def.r+6), y = this.map.H(x, z), o = { x, z, y0: y-3, y1: y+10, hw: 7, hd: .5, c: Math.cos(a), s: Math.sin(a), rad: 7.1 };
      this.map.obs.push(o); this.walls.push({ x, y, z, a, w: 14, h: 10, t: ABILITIES.wall.dur, team: m.team, o });
    }
    if (A.id === 'overload') m.hp = Math.max(1, m.hp-m.max*.1);
    if (A.id === 'dome') { m.dome = { hp: m.max*.5, max: m.max*.5, r: 12 }; this.emit('dome', { m, on: true }); }
    if (A.id === 'burn') this.emit('burnaura', { m, on: true, r: 18 });
  }
  /* 持續型技能的逐幀效果 */
  stepAbi(m, A, dt) {
    if (A.id === 'siege') this.heal(m, m, m.max*.03*dt);
    if (A.id === 'quake') while (A.n < 3 && ABILITIES.quake.dur-A.on >= .35+A.n*.7) { A.n++; for (const f of this.foes(m.team)) { const l = hyp(f.x-m.x, f.z-m.z); if (l < 36 && !this.on(f, 'phase') && Math.abs(f.y-m.y) < 9) { this.hurt(f, 2400*m.pw*this.out(m)*(1-l/60), m, { src: this.center(m), aoe: true, kind: 'kin' }); this.slow(f, 1.8); } } this.emit('slam', { p: [m.x, m.y, m.z], r: 36, team: m.team, big: true }); }
    if (A.id === 'breath' && (A.bt = (A.bt || 0)-dt) <= 0) { A.bt = .2; const F = yawDir(m.tyaw), o = this.maw(m); for (const f of this.foes(m.team)) { if (this.on(f, 'phase')) continue; const c = this.center(f), u = [c[0]-m.x, 0, c[2]-m.z], l = hyp(u[0], u[2]); if (l < 46+f.def.r && dot(norm(u), F) > Math.cos(.3+f.def.r/Math.max(l, 6)) && this.map.ray(o, c) === null) this.hurt(f, 270*m.pw*this.out(m), m, { src: o, aoe: true, d: BREATH, at: c }); } }
    if (A.id === 'ward') for (const q of this.mechs) if (q.team === m.team && hyp(q.x-m.x, q.z-m.z) < 26) { this.heal(q, m, q.max*.03*dt); for (const w of q.w) if (w) { if (w.broken) w.fix -= dt*4; else w.hp = Math.min(w.maxHp, w.hp+w.maxHp*.1*dt); } }
    if (A.id === 'burn') for (const f of this.foes(m.team)) if (!this.on(f, 'phase') && f.prot <= 0 && hyp(f.x-m.x, f.z-m.z) < 18 && Math.abs(f.y-m.y) < 9) this.dot(f, 'burn', 250*m.pw*this.out(m)*dt*(1-(f.bon.eng||0)), m, 'burn');
    if (A.id === 'drone') {
      A.ds ||= [-1, 1].map(s => ({ p: [m.x, m.y+m.def.h+2, m.z], s, cd: .3, m, team: m.team, dir: yawDir(m.tyaw) })); if (!this.drones.includes(A.ds[0])) this.drones.push(...A.ds);
      for (const q of A.ds) { const c = Math.cos(m.tyaw), n = Math.sin(m.tyaw), w = [m.x+q.s*3.4*c, m.y+m.def.h+2.2+Math.sin(this.t*2+q.s)*.4, m.z-q.s*3.4*n]; q.p = q.p.map((v, i) => v+(w[i]-v)*Math.min(1, dt*5)); q.cd -= dt; if (q.cd > 0) continue; q.cd = 1/DRONE.rate; let T = null, bd = DRONE.range; for (const f of this.foes(m.team)) { const l = hyp(f.x-m.x, f.z-m.z); if (l < bd && !this.hidden(f) && f.prot <= 0 && this.map.ray(q.p, this.center(f)) === null) { bd = l; T = f; } } if (T) { q.dir = norm(sub(this.center(T), q.p)); this.beam(m, { id: 'drone', d: DRONE, slot: -1, n: 0 }, [...q.p], q.dir, DRONE.range, DRONE.dmg*m.pw*this.out(m)); } }
    }
    if (A.id === 'salvo') { while (A.n < 12 && 1.2-A.on >= A.n*.1) { const o = this.mount(m, 0, 0); o[0] = m.x+(A.n % 2 ? .8 : -.8)*Math.cos(m.tyaw); o[1] = m.y+m.def.h*.82; o[2] = m.z-(A.n % 2 ? .8 : -.8)*Math.sin(m.tyaw); this.launch(m, { id: 'salvo', d: SALVO, slot: -1, n: ++A.n }, SALVO, o, 135*m.pw*this.out(m)); this.emit('salvo', { m, o, n: A.n }); } }
    if (A.id === 'blitz') { const f = this.foes(m.team).find(q => !this.on(q, 'phase') && hyp(q.x-m.x, q.z-m.z) < q.def.r+m.def.r+1.4 && Math.abs(q.y-m.y) < 6); if (f) { this.hurt(f, 1700*m.pw*this.out(m), m, { src: this.center(m), at: this.center(f), kind: 'kin' }); this.trigger(f, 'root', 1.8); m.vx *= .2; m.vz *= .2; A.on = 0; this.emit('slam', { p: [f.x, f.y, f.z], r: 7, team: m.team }); } }
  }
  /* ---------- 伴機 ----------
     全部自動：冷卻到了且條件成立就動作，條件不成立每 0.25 秒再看一次。壓制中停擺。
     傷害不走彈道、不打部位；飛彈在發射當下鎖定，飛行時間到才結算 */
  stepWing(m, dt) {
    const W = m.wing, D = W.d; if (m.ws && (m.ws.t -= dt) <= 0) { m.ws = null; this.emit('wing', { m, a: 1, hits: [] }); }
    if (W.fly.length) W.fly = W.fly.filter(q => { if ((q.t -= dt) > 0) return true; if (q.f.hp > 0 && !this.on(q.f, 'phase')) this.whit(m, q.f, W); return false; });
    if ((W.cd -= dt) > 0) return; W.cd = .25; if (m.empT > 0 || m.drop) return; const hits = this.wact(m, W, D); if (!hits) return; W.cd = W.max; this.emit('wing', { m, a: 0, hits });
  }
  whit(m, f, W, n = 1) { this.hurt(f, W.d.v*W.k*n*m.pw*this.out(m), m, { src: this.center(m), aoe: true, at: this.center(f), kind: W.d.kind, d: { id: W.id, kind: W.d.kind } }); }
  /* 執行一次動作：成功回傳打到的敵機（可以是空的），條件不成立回 null */
  wact(m, W, D) {
    const T = m.target, ok = T && T.hp > 0 && !this.hidden(T) && T.prot <= 0 && hyp(T.x-m.x, T.z-m.z) < D.range && this.sees(m, T);
    switch (W.id) {
      case 'wren': if (m.hp > m.max*.985) return null; this.heal(m, m, m.max*D.v*W.k); return [];
      case 'tern': if (!ok || !m.w.some(w => w && w.idle < 1.2)) return null; this.whit(m, T, W, D.n); return [T];
      case 'halcyon': { const w = m.w.filter(w => w && !w.broken && w.rl > .8).sort((a, b) => b.rl-a.rl)[0]; if (!w) return null; w.rl = 1e-3; return []; }
      case 'argus': if (!ok || T.markT > 1) return null; T.markT = D.v*W.k; this.emit('mark', { m: T, by: m, t: T.markT }); return [T];
      case 'eider': if (m.hp > m.max*.75 || m.hit < .3) return null; m.ws = { hp: m.max*D.v*W.k, max: m.max*D.v*W.k, t: D.dur }; return [];
      case 'shrike': if (!ok) return null; for (let i = 0; i < D.n; i++) W.fly.push({ f: T, t: D.fly+i*.09 }); return [T];
      case 'petrel': { const L = this.foes(m.team).filter(f => !this.hidden(f) && f.prot <= 0 && hyp(f.x-m.x, f.z-m.z) < D.range && this.sees(m, f)).sort((a, b) => hyp(a.x-m.x, a.z-m.z)-hyp(b.x-m.x, b.z-m.z)).slice(0, D.n); if (!L.length) return null; for (const f of L) { this.whit(m, f, W); this.gauge(f, 'emp', D.emp); } return L; }
      case 'seraph': if (m.hp > m.max*.3) return null; this.heal(m, m, m.max*D.v*W.k); for (const k of ['burn', 'acid']) if (m.fx[k] > 0) { m.fx[k] = m.pool[k] = 0; this.emit('status', { m, s: k, on: false }); } m.slow = Math.min(m.slow, .01); m.markT = 0; m.prot = Math.max(m.prot, 1); return [];
    } return null;
  }
  /* 龍口的位置：火從這裡噴 */
  maw(m) { const F = yawDir(m.tyaw), k = m.def.k || 1; return [m.x+F[0]*4.6*k, m.y+m.def.hip+1.6*k, m.z+F[2]*4.6*k]; }
  endAbi(m, A) { A.on = 0; if (A.ds) { this.drones = this.drones.filter(q => !A.ds.includes(q)); A.ds = null; } if (A.id === 'dome' && m.dome) { m.dome = null; this.emit('dome', { m, on: false }); } if (A.id === 'burn') this.emit('burnaura', { m, on: false, r: 18 }); }

  /* ---------- 狀態效果 ---------- */
  slow(f, t) { if (f.hp <= 0) return; if (f.slow <= 0) this.emit('status', { m: f, s: 'slow', on: true }); f.slow = Math.max(f.slow, t); }
  /* 燃燒與腐蝕是一池待扣的傷害：重複命中往池裡加，三秒內扣完 */
  dot(f, k, v, by, id) { if (f.hp <= 0 || v <= 0) return; f.dotId[k] = id; if (f.fx[k] <= 0) this.emit('status', { m: f, s: k, on: true }); f.pool[k] += v; f.fx[k] = FX.dot; f.dotBy[k] = by; }
  gauge(f, k, v) {
    const g = k === 'emp' ? 'gE' : 'gR', im = k === 'emp' ? 'imE' : 'imR'; if (f.hp <= 0 || f[im] > 0) return; f[g] += v*(1-(f.bon.gauge||0)); f.gT = FX.hold; if (f[g] >= 100) this.trigger(f, k, k === 'emp' ? FX.empT : FX.rootT);
  }
  /* 技能造成的壓制與鎖足不看計量條，但抗性會縮短時間 */
  trigger(f, k, t) {
    if (f.hp <= 0 || f.prot > 0 || this.on(f, 'phase')) return; t *= 1-(f.bon.gauge||0)*.6; const T = k === 'emp' ? 'empT' : 'rootT'; if (f[T] <= 0) this.emit('status', { m: f, s: k, on: true });
    f[T] = Math.max(f[T], t); if (k === 'emp') { f.gE = 0; f.imE = f.empT+FX.immune; } else { f.gR = 0; f.imR = f.rootT+FX.immune; if (!f.air) f.vx = f.vz = 0; }
  }
  stepFx(m, dt) {
    const off = (k, s) => { if (m[k] > 0 && (m[k] -= dt) <= 0) { m[k] = 0; this.emit('status', { m, s, on: false }); } }; off('slow', 'slow'); off('empT', 'emp'); off('rootT', 'root'); m.markT = Math.max(0, m.markT-dt);
    m.imE = Math.max(0, m.imE-dt); m.imR = Math.max(0, m.imR-dt); if (m.gT > 0) m.gT -= dt; else { m.gE = Math.max(0, m.gE-FX.decay*dt); m.gR = Math.max(0, m.gR-FX.decay*dt); }
    if (m.bon.regen) this.heal(m, null, m.max*m.bon.regen*dt);
    for (const w of m.w) if (w && w.broken && (w.fix -= dt) <= 0) { w.broken = false; w.fix = 0; w.hp = w.maxHp*FX.fixHp; w.ammo = w.d.mag; w.rl = 0; this.emit('fixed', { m, w }); }
    // 持續傷害每幀扣血，但每半秒才發一次事件，免得畫面被數字淹沒
    m.dotT += dt; const say = m.dotT >= .5; if (say) m.dotT = 0;
    for (const k of ['burn', 'acid']) if (m.fx[k] > 0) {
      const v = Math.min(m.pool[k], m.pool[k]*dt/m.fx[k]), by = m.dotBy[k]; m.pool[k] -= v; m.fx[k] -= dt; const got = this.on(m, 'phase') ? 0 : this.take(m, v, by, m.dotId[k]); m.dotAcc[k] += got; if (m.hp <= 0) return;
      if (say || m.fx[k] <= 0) { if (m.dotAcc[k] > 0) this.emit('hurt', { m, by, v: m.dotAcc[k], bl: false, at: this.center(m), src: this.center(by), kind: 'eng', fx: k, dot: true, id: m.dotId[k], back: false, part: null }); m.dotAcc[k] = 0; }
      if (m.fx[k] <= 0) { m.fx[k] = 0; m.pool[k] = 0; this.emit('status', { m, s: k, on: false }); }
    }
  }
  heal(q, by, v) { if (q.hp <= 0) return; if (q.fx.acid > 0) v *= .5; const a = Math.min(v, q.max-q.hp); if (a > 0) { q.hp += a; if (by) by.p.st.heal += a; } }

  stepGun(m, w, dt) {
    const d = w.d, k = this.on(m, 'drive') ? 1.6 : 1, want = (!!m.in.fire[w.slot] || w.bq > 0) && !this.on(m, 'phase'); w.beam = false; if (w.broken) { w.spin = w.chg = w.bq = w.heat = 0; return; }
    w.cd -= dt*k; if (d.ramp && !want) w.heat = Math.max(0, w.heat-dt/1.5);
    if (w.rl > 0) { w.rl -= dt*k; w.bq = 0; if (w.rl <= 0) { w.rl = 0; w.ammo = d.mag; this.emit('reloaded', { m, w }); } w.spin = Math.max(0, w.spin-dt); w.chg = 0; return; }
    if (w.ammo <= 0 || (m.in.reload && w.ammo < d.mag)) { w.rl = d.reload; return; }
    w.idle = want ? 0 : w.idle+dt; if (w.idle > 2.5 && w.ammo < d.mag) { w.rl = d.reload; return; }
    if (d.spin) w.spin = clamp(w.spin + (want ? dt : -dt), 0, d.spin);
    if (d.charge) { if (this.on(m, 'phase')) { w.chg = 0; return; } if (w.chg > 0 || (want && w.cd <= 0)) { if (!w.chg) this.emit('charge', { m, w }); w.chg += dt*k; if (w.chg < d.charge) return; w.chg = 0; w.cd = 1/d.rate; this.fire(m, w); } return; }
    if (!want || (d.spin && w.spin < d.spin)) { if (w.cd < 0) w.cd = 0; return; }
    if (d.mode === 'homing' && !this.canLock(m, m.target, w)) return;
    let g = 0; while (w.cd <= 0 && w.ammo > 0 && g++ < 4) { w.cd += 1/d.rate; if (d.burst) { if (w.bq <= 0) w.bq = d.burst; if (--w.bq <= 0) w.cd += d.gap; } this.fire(m, w); }
  }
  canLock(m, T, w) { return T && T.hp > 0 && !this.hidden(T) && hyp(T.x-m.x, T.z-m.z) < this.range(m, w)*1.05; }
  fire(m, w) {
    const d = w.d, R = this.range(m, w), v = w.dmg*this.out(m), o = this.mount(m, w.slot, 2.4), locked = m.target && m.target.hp > 0 && !this.hidden(m.target), fwd = yawDir(m.tyaw, m.pitch); w.ammo--; w.n++;
    let T = locked && m.lockAim !== false ? this.lead(m, w, m.target) : m.aim || add(o, fwd, 80); if (m.err) T = add(T, m.err);
    let dir = norm(sub(T, o)); if (dot(dir, fwd) < .72) dir = fwd;
    this.emit('fire', { m, w, o, dir });
    if (d.mode === 'ballistic') {
      const q = locked ? m.target : null, X = q ? q.x+q.vx*1.2 : T[0], Z = q ? q.z+q.vz*1.2 : T[2], L = clamp(hyp(X-o[0], Z-o[2]), d.min, R), a = yawDir(yawOf(X-o[0], Z-o[2])), W = this.map.W/2-2, Q = this.map.D/2-2, x = clamp(o[0]+a[0]*L, -W, W), z = clamp(o[2]+a[2]*L, -Q, Q), y = this.map.H(x, z);
      this.shots.push({ id: this.uid++, w, d, m, team: m.team, p: o, v: [0, 30, 0], life: 99, dmg: v, rise: 1.3, drop: { x, z, y, t: d.fall } }); this.emit('warn', { p: [x, y, z], r: d.splash, t: d.fall, team: m.team, id: w.id }); return;
    }
    if (d.mode === 'ray') { this.beam(m, w, o, dir, R, v); return; }
    if (d.mode === 'flame') { const c = Math.cos(.24); for (const f of this.foes(m.team)) { if (this.on(f, 'phase')) continue; const u = sub(this.center(f), o), l = len(u); if (l < R+f.def.r && (dot(norm(u), dir) > c || l < 6) && this.map.ray(o, this.center(f)) === null) this.hurt(f, v, m, { src: o, pierce: .4, d, at: add(this.center(f), norm(u), -f.def.r) }); } return; }
    if (d.mode === 'mortar') {
      const D = hyp(T[0]-o[0], T[2]-o[2]), L = clamp(D, d.min, R), a = yawDir(yawOf(T[0]-o[0], T[2]-o[2])), t = Math.max(d.split ? 2.4 : 1.1, L/d.spd), y = (D > R || D < d.min ? this.map.H(o[0]+a[0]*L, o[2]+a[2]*L) : m.target ? m.target.y+1 : T[1])-o[1], s = d.spread*L;
      this.shots.push({ id: this.uid++, w, d, m, team: m.team, p: o, v: [a[0]*L/t + (this.rnd()-.5)*s*2/t, y/t+.5*G*t, a[2]*L/t + (this.rnd()-.5)*s*2/t], life: t*2, dmg: v, g: G }); return;
    }
    for (let i = 0; i < (d.pellets || 1); i++) this.launch(m, w, d, o, v, dir, R);
  }
  launch(m, w, d, o, dmg, dir, R = d.range) {
    if (!dir) { const T = m.target && m.target.hp > 0 && !this.hidden(m.target) ? this.center(m.target) : m.aim || add(o, yawDir(m.tyaw, m.pitch), 60); dir = norm(sub(T, o)); dir[1] += .35; }
    const s = d.spread, v = norm([dir[0]+(this.rnd()-.5)*2*s, dir[1]+(this.rnd()-.5)*2*s, dir[2]+(this.rnd()-.5)*2*s]).map(c => c*d.spd), home = d.mode === 'homing' && m.target && !this.hidden(m.target) ? m.target : null;
    this.shots.push({ id: this.uid++, w, d, m, team: m.team, p: [...o], v, life: R*(d.mode === 'homing' ? 1.8 : 1.08)/d.spd, dmg, home, age: 0 });
  }
  beam(m, w, o, dir, R, v) {
    const d = w.d, h = this.cast3(o, dir, R, m.team); let sf = null, n = null;
    if (d.ramp) { if (h.m && h.m === w.hot) w.heat = Math.min(1, w.heat+1/d.rate/4.5); else { w.heat = 0; w.hot = h.m || null; } v *= 1+(d.ramp-1)*w.heat; }
    if (h.m) { sf = this.hurt(h.m, v, m, { src: o, pierce: d.pierce, at: h.p, d }); n = this.skin(h.m, h.p); } else if (h.wall) ({ surf: sf, n } = this.surfAt(h.p, dir));
    w.beam = true; w.end = h.p; this.emit('ray', { m, w, o, p: h.p, hit: !!h.m, wall: h.wall, surf: sf, n });
    if (d.chain && h.m) { const c = this.center(h.m); let q = null, b = d.chain; for (const f of this.foes(m.team)) { const l = f === h.m ? 1e9 : len(sub(this.center(f), c)); if (l < b && !this.on(f, 'phase') && this.map.ray(c, this.center(f)) === null) { b = l; q = f; } } if (q) { const p = this.center(q), S = this.hurt(q, v*.6, m, { src: c, at: p, d }); this.emit('ray', { m, w, o: c, p, hit: true, wall: false, surf: S, n: this.skin(q, c), chain: true }); } }
  }
  skin(m, p) { const n = [p[0]-m.x, 0, p[2]-m.z], l = hyp(n[0], n[2]); return l > .05 ? [n[0]/l, .12, n[2]/l] : [0, 1, 0]; }
  /* 打到什麼、表面朝哪：給彈孔與火花方向用 */
  surfAt(p, dir) {
    const M = this.map, h = M.H(p[0], p[2]); if (p[1] < h+.4) return { surf: 'ground', n: norm([M.H(p[0]-.6, p[2])-M.H(p[0]+.6, p[2]), 1.2, M.H(p[0], p[2]-.6)-M.H(p[0], p[2]+.6)]) };
    let best = .7, n = null;
    for (const o of M.obs) {
      const x = p[0]-o.x, z = p[2]-o.z; if (p[1] < o.y0-.5 || p[1] > o.y1+.5 || x*x+z*z > (o.rad+.6)**2) continue; const top = Math.abs(o.y1-p[1]); if (top < best) { best = top; n = [0, 1, 0]; }
      if (o.r) { const l = hyp(x, z) || .01, e = Math.abs(l-o.r); if (e < best) { best = e; n = [x/l, 0, z/l]; } }
      else { const a = x*o.c-z*o.s, b = x*o.s+z*o.c, ea = Math.abs(Math.abs(a)-o.hw), eb = Math.abs(Math.abs(b)-o.hd); if (ea < best) { best = ea; const g = Math.sign(a) || 1; n = [g*o.c, 0, -g*o.s]; } if (eb < best) { best = eb; const g = Math.sign(b) || 1; n = [g*o.s, 0, g*o.c]; } }
    }
    return { surf: 'wall', n: n || norm([-dir[0], -dir[1], -dir[2]]) };
  }
  hitMech(p, q, team, pad = 0) {
    let best = null; const dx = q[0]-p[0], dz = q[2]-p[2], L = dx*dx+dz*dz;
    for (const f of this.mechs) { if (f.team === team || f.hp <= 0 || this.on(f, 'phase')) continue; const r = f.def.r+pad, ex = p[0]-f.x, ez = p[2]-f.z, b = ex*dx+ez*dz, c = ex*ex+ez*ez-r*r; let t; if (c < 0) t = 0; else { const D = b*b-L*c; if (D < 0 || b > 0 || !L) continue; t = (-b-Math.sqrt(D))/L; if (t > 1) continue; } const y = p[1]+(q[1]-p[1])*t; if (y < f.y-.3-pad || y > f.y+f.def.h+.3+pad) continue; if (!best || t < best.t) best = { t, m: f }; }
    return best;
  }
  cast3(o, dir, range, team) { const q = add(o, dir, range), w = this.map.ray(o, q), h = this.hitMech(o, q, team, .25); if (h && (w === null || h.t < w)) return { m: h.m, p: add(o, dir, range*h.t), wall: false }; return { p: add(o, dir, range*(w ?? 1)), wall: w !== null }; }
  stepShots(dt) {
    const keep = [];
    for (const s of this.shots) {
      s.life -= dt; s.age = (s.age || 0)+dt;
      if (s.drop) {                                              // 彈道飛彈：升空 → 看不見 → 最後 0.9 秒垂直落下
        const D = s.drop; D.t -= dt; if (s.rise > 0) { s.rise -= dt; s.v[1] += 70*dt; s.p = add(s.p, s.v, dt); } else { s.v = [0, -170, 0]; s.p = [D.x, D.y+170*Math.max(D.t, 0)+(D.t > .9 ? 400 : 0), D.z]; } if (D.t <= 0) { const p = [D.x, D.y+.2, D.z]; this.boom(s, p, null); } else keep.push(s); continue;
      }
      if (s.d.cruise && s.home) this.cruise(s, dt);
      if (s.d.split && s.v[1] < 0 && s.p[1]-this.map.H(s.p[0], s.p[2]) < 17) { this.emit('split', { p: s.p, team: s.team }); const d = { ...s.d, split: 0 }, h = s.p[1]-this.map.H(s.p[0], s.p[2]), fall = v => (-v+Math.sqrt(v*v+2*G*h))/G, k = fall(-s.v[1])/fall(3); for (let i = 0; i < s.d.split; i++) { const a = i*6.2832/s.d.split+this.rnd()*.6, q = i ? 5+this.rnd()*5 : 0; keep.push({ ...s, id: this.uid++, d, p: [...s.p], v: [s.v[0]*k+Math.cos(a)*q, -3, s.v[2]*k+Math.sin(a)*q], life: 4, age: 0 }); } continue; }
      if (s.d.aura && (s.au = (s.au || 0)-dt) <= 0) { s.au = .2; for (const f of this.foes(s.team)) if (len(sub(this.center(f), s.p)) < s.d.aura+f.def.r) this.hurt(f, s.dmg*.08, s.m, { src: s.p, aoe: true, d: s.d }); }
      if (s.g) s.v[1] -= s.g*dt;
      if (s.home && !s.d.cruise && s.home.hp > 0 && !this.hidden(s.home) && s.age > .18) { const c = this.center(s.home), v = norm(sub(c, s.p)), u = norm(s.v), k = Math.min(1, dt*3.4); s.v = norm([u[0]+(v[0]-u[0])*k, u[1]+(v[1]-u[1])*k, u[2]+(v[2]-u[2])*k]).map(x => x*s.d.spd); }
      const q = add(s.p, s.v, dt), w = this.map.ray(s.p, q), h = this.hitMech(s.p, q, s.team, s.d.splash ? .5 : .2), wt = w ?? 2;
      if (h && h.t < wt) { this.boom(s, add(s.p, s.v, dt*h.t), h.m); continue; } if (w !== null) {
        const at = add(s.p, s.v, dt*w); if (s.d.stick) { this.mine(s, at); continue; }
        if (s.d.bounce && (s.bn = (s.bn || 0)+1) <= s.d.bounce) { const { n } = this.surfAt(at, norm(s.v)), k = 2*dot(s.v, n); if (k < 0) { s.v = sub(s.v, n.map(x => x*k)); if (Math.abs(s.v[1]) < 25) s.v[1] = 0; s.p = add(at, n, .25); s.dmg *= 1.15; this.emit('bounce', { p: at, n }); keep.push(s); continue; } }
        this.boom(s, at, null); continue;
      }
      if (s.life <= 0) { if (s.d.splash) this.boom(s, q, null, true); continue; } s.p = q; keep.push(s);
    }
    this.shots = keep;
  }
  /* 巡航：看得到就直撲，看不到就沿導航格貼地繞過掩體 */
  cruise(s, dt) {
    const T = s.home; if (T.hp <= 0 || this.hidden(T)) return; const c = this.center(T), M = this.map; if ((s.re = (s.re || 0)-dt) <= 0) { s.re = .45; s.dir = len(sub(c, s.p)) < 60 && M.ray(s.p, c) === null; s.path = s.dir ? null : M.path(s.p[0], s.p[2], T.x, T.z); }
    let to = c; if (s.path?.length) { while (s.path.length > 1 && hyp(s.path[0][0]-s.p[0], s.path[0][1]-s.p[2]) < 4.5) s.path.shift(); const [x, z] = s.path[0]; to = [x, M.H(x, z)+3.4, z]; }
    const v = norm(sub(to, s.p)), u = norm(s.v), k = Math.min(1, dt*(s.age < .35 ? 2 : 7)); s.v = norm([u[0]+(v[0]-u[0])*k, u[1]+(v[1]-u[1])*k, u[2]+(v[2]-u[2])*k]).map(x => x*s.d.spd);
  }
  /* 地雷：同一把武器最多留八顆，再放就收掉最舊的 */
  mine(s, p) { const L = this.zones.filter(z => z.k === 'mine' && z.w === s.w); if (L.length >= 8) this.zones.splice(this.zones.indexOf(L[0]), 1); const z = { k: 'mine', p: [p[0], this.map.H(p[0], p[2])+.1, p[2]], r: 5, t: s.d.stick, arm: .5, team: s.team, w: s.w, s }; this.zones.push(z); this.emit('mine', { p: z.p, id: s.d.id, team: s.team }); }
  /* 場上持續物：地雷、重力井、能量牆、延遲打擊 */
  stepField(dt) {
    this.zones = this.zones.filter(z => {
      z.t -= dt; if (z.t <= 0) return false; if (z.k === 'supply') return !this.grab(z);
      if (z.k === 'mine') { if ((z.arm -= dt) > 0 || !this.foes(z.team).some(f => !this.on(f, 'phase') && hyp(f.x-z.p[0], f.z-z.p[2]) < z.r+f.def.r*.5 && Math.abs(f.y-z.p[1]) < 4)) return true; this.boom({ ...z.s, v: [0, -1, 0] }, [...z.p], null); return false; }
      z.tick -= dt; const hit = z.tick <= 0; if (hit) z.tick = .4; for (const f of this.foes(z.team)) { if (this.on(f, 'phase') || f.prot > 0) continue; const dx = z.p[0]-f.x, dz = z.p[2]-f.z, l = hyp(dx, dz); if (l > z.r+f.def.r || Math.abs(f.y-z.p[1]) > 9) continue; if (l > 1.5 && !this.on(f, 'siege')) { const v = Math.min(l, 9.5*dt); [f.x, f.z] = this.map.push(f.x+dx/l*v, f.y, f.z+dz/l*v, f.def.r); } if (hit) this.hurt(f, z.dmg, z.m, { src: z.p, aoe: true, d: z.d }); }
      return true;
    });
    this.walls = this.walls.filter(w => { w.t -= dt; if (w.t > 0) return true; this.map.obs.splice(this.map.obs.indexOf(w.o), 1); return false; });
    this.timed = this.timed.filter(o => { o.t -= dt; if (o.t > 0) return true; this.emit('orbital', { p: o.p, r: o.r, team: o.m.team }); for (const f of this.foes(o.m.team)) { const l = hyp(f.x-o.p[0], f.z-o.p[2]); if (l < o.r+f.def.r && !this.on(f, 'phase')) this.hurt(f, o.dmg*(1-.5*Math.min(1, l/o.r)), o.m, { src: [o.p[0], o.p[1]+40, o.p[2]], aoe: true, kind: 'eng' }); } return false; });
  }
  boom(s, p, T, air) {
    const d = s.d, u = norm(s.v); let sf = null, n = null; if (T) { sf = this.hurt(T, s.dmg, s.m, { src: add(p, s.v, -.05), at: p, d, pierce: d.pierce }); n = this.skin(T, p); } else if (!air) ({ surf: sf, n } = this.surfAt(p, u));
    if (d.splash) for (const f of this.foes(s.team)) { if (f === T || this.on(f, 'phase')) continue; const l = Math.max(0, len(sub(this.center(f), p))-f.def.r); if (l < d.splash) this.hurt(f, s.dmg*.7*(1-l/d.splash*.6), s.m, { src: p, aoe: true, d }); }
    if (d.pull) { this.zones.push({ k: 'pull', p, r: d.pull, t: 2.4, tick: .1, dmg: s.dmg*.16, d, m: s.m, team: s.team }); this.emit('zone', { kind: 'pull', p, r: d.pull, t: 2.4, team: s.team }); }
    this.emit('boom', { p, d, id: s.w.id, hit: !!T, air, surf: sf, n, dir: u });
  }
  /* 所有命中都走這裡。順序：抗性 → 背擊 → 減傷技能 → 穹頂 → 扣血 → 部位 → 狀態。回傳打到 'mech' 或 'shield' */
  hurt(f, v, by, { src, pierce = 0, aoe, at, d, kind, refl }) {
    if (f.hp <= 0 || this.over) return 'mech'; if (f.prot > 0) return 'shield'; if (this.on(f, 'phase')) return 'mech';
    const K = kind || d?.kind || 'kin'; let q = 1, bl = false, back = false; v *= (1-(f.bon[K]||0))*(f.markT > 0 ? 1.3 : 1);
    const a = yawDir(f.tyaw), b = norm([src[0]-f.x, 0, src[2]-f.z]), c = dot(a, b); if (!aoe && c < -.45) { v *= FX.back; back = true; }
    if (this.on(f, 'siege')) q *= .4; if (this.on(f, 'mirror')) { q *= .4; if (!refl && by.hp > 0 && by !== f) { this.hurt(by, v*.3, f, { src: this.center(f), aoe: true, kind: K, refl: true }); this.emit('reflect', { m: f, by, at: at || this.center(f) }); } } if (this.on(f, 'shield') && c > .3) { q *= .2+.8*pierce; bl = true; }
    // 穹頂只擋外面打進來的：貼進罩子裡就能直接打人
    let sh = bl; for (const g of this.mechs) if (g.team === f.team && g.dome && hyp(g.x-f.x, g.z-f.z) <= g.dome.r && hyp(by.x-g.x, by.z-g.z) > g.dome.r) { const s = Math.min(g.dome.hp, v*q*.75); g.dome.hp -= s; q -= s/Math.max(v, 1e-6); sh = true; if (g.dome.hp <= 0) { g.dome = null; g.ab.on = 0; this.emit('dome', { m: g, on: false, broken: true }); } break; }
    if (f.ws) { const s = Math.min(f.ws.hp, v*q); f.ws.hp -= s; q -= s/Math.max(v, 1e-6); sh = true; if (f.ws.hp <= 0) { f.ws = null; this.emit('wing', { m: f, a: 1, hits: [] }); } }
    const got = this.take(f, Math.max(0, v*q), by, d?.id || by.ab.id); let part = null;
    if (!aoe && at) { let w = null, bd = 1e9; for (const g of f.w) if (g && !g.broken) { const l = len(sub(this.mount(f, g.slot), at)); if (l < bd) { bd = l; w = g; } } if (w) { part = w.slot; w.hp -= v*q*FX.partShare*(d?.part || 1); if (w.hp <= 0 && f.hp > 0) { w.hp = 0; w.broken = true; w.fix = FX.fixT; this.emit('part', { m: f, by, w, p: this.mount(f, w.slot) }); } } }
    const fx = d?.fx && f.hp > 0 ? d.fx[0] : null; if (fx === 'burn' || fx === 'acid') this.dot(f, fx, got*d.fx[1], by, d.id); else if (fx && !aoe) this.gauge(f, fx, d.fx[1]*q);
    if (this.on(by, 'drain') && by.hp > 0) this.heal(by, by, got*.4); if (d?.leech && by.hp > 0) this.heal(by, by, got*d.leech); if (d?.chill) this.slow(f, d.chill);
    f.hit = 1; f.last = by; f.lastT = this.t; this.emit('hurt', { m: f, by, v: got, bl, at: at || this.center(f), src, kind: K, fx, back, part, dome: sh && !bl, aoe: !!aoe, id: d?.id || by.ab.id }); return sh ? 'shield' : 'mech';
  }
  take(f, v, by, id) {
    if (f.hp <= 0 || this.over) return 0; v = Math.min(v, f.hp); f.hp -= v; by.p.st.dmg += v; if (by.team !== f.team) { this.gain(by.p, v/f.max*TC.dmg); this.gain(f.p, v/f.max*TC.hurt); }
    if (f.hp <= 0) { f.hp = 0; by.p.st.kills++; f.p.st.deaths++; f.p.wait = 5; if (this.mode === 'kill') this.tk[by.team] += this.worth(f); else this.tk[f.team] = Math.max(0, this.tk[f.team]-RULES.kill*(f.big ? 1.5 : 1)); this.emit('kill', { m: f, by, id }); this.gain(by.p, TC.kill); } return v;
  }
  stepPoints(dt) {
    const own = [0, 0];
    for (const c of this.points) {
      const n = c.cnt = [0, 0]; for (const m of this.mechs) if (hyp(m.x-c.x, m.z-c.z) < CAP_R && Math.abs(m.y-c.y) < 6) { n[m.team]++; if (c.own === m.team) this.heal(m, null, m.max*.008*dt); }
      // 站滿 seize 秒搶下 → 倒數 hold 秒 → 佔領。原主在倒數期間搶回來，立刻復原
      const net = n[0]-n[1], t = net && !(n[0] && n[1]) ? (net > 0 ? 0 : 1) : -1, busy = t >= 0 && c.claim !== t && !(c.own === t && c.claim < 0);
      if (busy) {
        const g = t ? -1 : 1; if (c.prog*g < 0) c.prog = 0; c.prog += g*dt/RULES.seize*Math.min(1.6, 1+(Math.abs(net)-1)*.3);
        if (c.prog*g >= 1) { c.prog = 0; for (const m of this.mechs) if (m.team === t && hyp(m.x-c.x, m.z-c.z) < CAP_R) { m.p.st.caps++; this.gain(m.p, TC.cap); } if (c.was === t) { c.own = t; c.claim = c.was = -1; c.cd = 0; this.emit('cap', { c, t, back: true }); } else { if (c.own >= 0) { c.was = c.own; c.own = -1; this.emit('lost', { c, t }); } c.claim = t; c.cd = RULES.hold; this.emit('claim', { c, t }); } }
      } else c.prog -= Math.sign(c.prog)*Math.min(Math.abs(c.prog), dt/RULES.seize);
      if (c.claim >= 0 && (c.cd -= dt) <= 0) { c.own = c.claim; c.claim = c.was = -1; c.cd = 0; this.emit('cap', { c, t: c.own }); }
      if (c.own >= 0) own[c.own]++;
    }
    const df = own[0]-own[1]; if (df) { const l = df > 0 ? 1 : 0; this.tk[l] = Math.max(0, this.tk[l]-Math.abs(df)*RULES.drain*dt); }
  }
}
