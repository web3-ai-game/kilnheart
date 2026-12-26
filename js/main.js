/* 主程式：開機、機庫與對戰的切換、模擬迴圈、鏡頭。畫面細節在 stage / warfx / hud / mechview */
import { Renderer } from './r3.js';
import { buildSalt } from './world3.js';
import { buildHangar } from './world_hall.js';
import { buildKiln } from './world_kiln.js';
import { buildPort } from './world_port.js';
import { buildSnow } from './world_snow.js';
import { buildCity } from './world_city.js';
import { buildHook } from './world_hook.js';
import { buildDam } from './world_dam.js';
import { model } from './look.js';
import { Library, MechView, armsOf } from './mechview.js';
import { setLang, guess } from './i18n.js';
import { Net, NetBattle, errText } from './net.js';
import { Online } from './online.js';
import { Battle, RULES, MODES, COL_BAY, tcEase } from './battle.js';
import { getMap, MAP_IDS, perilAt } from './maps.js';
import { makeBot, fillBot, easeOf, think, applyBrain } from './ai.js';
import { FX } from './fx.js';
import { WarFX } from './warfx.js';
import { Sound } from './audio.js';
import { Voice } from './voice.js';
import { Input } from './input.js';
import { Stage } from './stage.js';
import { Hud } from './hud.js';
import { UI, $ } from './ui.js';
import * as S from './save.js';
import { WEAPONS } from './data.js';
import { rng, trs, add, sub, norm, len, dot, yawDir, clamp, lerp, damp, hyp, ident } from './math.js';

const ALLY = [.10, .42, 1], FOE = [1, .16, .07], Q = new URLSearchParams(location.search), AUTO = Q.has('auto'), LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(location.hostname),          /* 本機測試：每次開頁把三種資源補滿；正式網域不會觸發，?rich=0 可關 */ TRIAL_T = 150, army = p => p.col ? [...p.squad, p.col] : p.squad;

class App {
  async boot() {
    const step = (p, t) => { $('#lb').style.width = p+'%'; $('#lt').textContent = t; }; step(6, '啟動顯示卡'); this.s = S.load(); S.tick(this.s, Date.now()); if (LOCAL && Q.get('rich') !== '0') for (const c of ['g', 'k', 'p']) this.s[c] = Math.max(this.s[c], 999999999); S.persist(this.s); let lg = null; try { lg = localStorage.getItem('kiln_lang'); } catch { /* 無痕模式 */ } await setLang(Q.get('lang') || lg || (this.s.games ? 'zh' : guess())); this.net = new Net({ get: () => this.s, set: s => Object.assign(this.s, s) }); this.online = new Online(this); const goo = this.net.googleBack(location.hash); if (goo) history.replaceState(null, '', location.pathname+location.search); const back = this.net.resume(); this.R = new Renderer($('#cv')); await this.R.init(); this.lib = new Library(this.R); this.snd = new Sound(this.s.vol); this.brains = []; this.time = 0; this.maps = {};
    this.voice = new Voice(this.snd, (t, who) => { const e = $('#sub'); e.hidden = !t; if (t) { e.innerHTML = '<b></b><span></span>'; e.firstChild.textContent = who === 'ops' ? '戰情' : who === 'bay' ? '機庫' : ''; e.lastChild.textContent = t; } });
    this.inp = new Input($('#cv')); this.inp.sens = this.s.sens; this.inp.onpause = () => this.pause(); this.inp.onnolock = () => this.hud.hint('移動滑鼠轉視角，停在左右邊緣會持續轉動'); step(20, '打開機庫'); let n = 0; const tick = p => p.then(v => { step(20+(++n)*24, '打開機庫'); return v; });
    this.stage = new Stage(this); this.ui = new UI(this); this.hud = new Hud(this); await Promise.all([tick(buildHangar(this.R)), tick(this.stage.set(this.ui.trial.entry, true)), tick(model('beacon').then(b => { this.beacon = { prims: Object.values(b).flat() }; }).catch(e => console.error('信標模型缺失', e)))]);
    await back; if (this.net.in) this.ui.reset(); if (this.B || this.busy) {} else this.ui.screen('title'); if (goo) this.online.returned(goo); this.drag(); this.fetchBrains(); setInterval(() => !this.B && this.ui.tick(), 1000); if (AUTO) this.fight(Q.get('map') || 'rand'); else if (Q.has('hangar')) this.ui.screen('hangar');
    this.last = performance.now(); const loop = t => { requestAnimationFrame(loop); const dt = Math.min(.1, (t-this.last)/1000); this.last = t; try { this.frame(dt); } catch (e) { if (!this.err) { this.err = e; console.error(e); } } }; requestAnimationFrame(loop);
  }
  /* 機庫手勢：單指轉、雙指縮放、滾輪縮放 */
  drag() {
    const P = new Map(), cv = $('#cv'), st = this.stage; let gap = 0; const spread = () => { const [a, b] = [...P.values()]; return Math.hypot(a[0]-b[0], a[1]-b[1]); };
    cv.addEventListener('pointerdown', e => { if (this.B) return; this.snd.start(); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) gap = spread(); });
    addEventListener('pointermove', e => { const p = P.get(e.pointerId); if (!p || this.B) return; const dx = e.clientX-p[0]; p[0] = e.clientX; p[1] = e.clientY; if (P.size === 2) { const g = spread(); st.pinch(gap/g); gap = g; } else st.drag(dx); });
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => P.delete(e.pointerId)); cv.addEventListener('wheel', e => { if (this.B) return; e.preventDefault(); st.pinch(Math.exp(e.deltaY*.0012)); }, { passive: false });
  }
  /* 伺服器端 DeepSeek 產生的 AI 人設；沒接 key 或逾時就用本地人設 */
  async fetchBrains() { try { const r = await fetch('api/brain', { signal: AbortSignal.timeout(25000) }); if (r.ok) { const d = await r.json(); if (Array.isArray(d.players)) this.brains = d.players; } } catch { /* 離線可玩 */ } }

  /* ---------- 對戰 ---------- */
  /* 自己的機甲用全精度，其他人用低面數版。少一件素材不該毀掉整場，記錄後照樣開打 */
  lo(p) { return !(p.human && this.R.hi); }
  loadSquad(p, first = false) { const ok = q => q.catch(e => console.error('素材載入失敗', e)); return Promise.all((first ? p.squad.slice(0, 1) : p.squad).flatMap(m => [ok(this.lib.loadMech(m.id, this.lo(p))), ...armsOf(m).map(w => ok(this.lib.loadGun(w)))])); }
  /* 後面幾台在開打後慢慢載，一次只送一件給顯示卡，擠在一起會卡住畫面。自己的先載 */
  async trickle(P) {
    const B = this.B, idle = () => new Promise(r => setTimeout(r, 180));
    for (const p of [...P].sort((a, b) => !!b.human-!!a.human)) for (const m of army(p).slice(1)) for (const f of [() => this.lib.loadMech(m.id, this.lo(p)), ...armsOf(m).map(w => () => this.lib.loadGun(w))]) { if (this.B !== B) return; try { await f(); } catch (e) { console.error('素材載入失敗', e); } await idle(); await this.R.settled(3000); }
  }
  /* 載入戰區、機甲、武器與開火聲；單機與連線共用 */
  async stock(P, mid, map, step) {
    const K = new Set(P.flatMap(p => army(p).map(m => m.id+(this.lo(p) ? '_lo' : '')))), G = new Set(P.flatMap(p => army(p).flatMap(armsOf))); this.R.war = true; await this.lib.trim(K, G, 0, 0);
    if (!this.maps[mid]) { step(20, '展開戰區'); await ({ salt: buildSalt, kiln: buildKiln, port: buildPort, snow: buildSnow, city: buildCity, hook: buildHook, dam: buildDam }[mid] || buildKiln)(this.R, map); this.maps[mid] = []; } step(45, '載入機甲'); let n = 0; await Promise.all(P.map(p => this.loadSquad(p, !p.human).then(() => step(45+(++n)*4, '載入機甲'))));
    this.snd.primeBattle([...[...G].filter(g => WEAPONS[g]), ...(P.some(p => army(p).some(m => m.wing)) ? ['bamboo', 'cracker', 'tesla'] : [])]); step(72, '校準視野'); await this.prewarm(mid, step);
  }
  /* 著色器在第一次畫到時才編譯，會讓開場卡住；趁載入畫面還在，先把全場與所有機甲武器各畫一次 */
  async prewarm(mid, step) {
    const items = [], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    try {
      for (const j of Object.values(this.lib.jobs)) { const o = await j; if (o && typeof o === 'object') for (const v of Object.values(o)) if (v?.prims) { items.push({ mesh: v, m: I }); } }
      if (items[0]) items.push({ ...items[0], alpha: .5 }); this.R.autosize();
      await this.R.compile({ eye: [-120, 90, -120], at: [0, 0, 0], fov: 1.3 }, mid, items); step(92, '校準視野');
      for (const [x, z] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) { this.R.p(0, 5, 0, .1, 0, 0, 0, 0); this.R.render({ eye: [x*120, 60, z*120], at: [0, 0, 0], fov: 1.1 }, { view: mid }, items, 0); await new Promise(r => setTimeout(r, 0)); }
      await this.R.settled(9000);
    } catch (e) { console.error('預先編譯失敗', e); }
  }
  /* 戰場物件備妥後的開場，單機與連線共用 */
  begin(mid) {
    this.env3 = { view: mid }; this.mapId = mid; this.map = this.B.map; this.sd = 1; this.fx = new FX(); this.fx.setup({ hi: this.R.hi, H: (x, z) => this.map.H(x, z) }); this.vs = new Map(); this.wfx = new WarFX(this); this.acc = 0; this.paused = false; this.lock = null; this.heat = 0; this.end = 0; this.cam = null; this.ask = !this.trial; this.dead = null; this.cd = 0; this.dropT = 0; this.dropC = null; this.lead = 0; this.low = false; this.told = new Set();
    this.hud.reset(); document.body.dataset.s = 'war'; document.body.classList.toggle('touch', this.inp.touch); this.inp.clear(); this.inp.yaw = -Math.PI/2; this.inp.pitch = -.05;
    setTimeout(() => this.B && this.hud.say(this.B.pilots.filter(p => p.ai)[0], this.B.mode === 'kill' ? 'hunt' : 'start'), 2500); this.voice.say('start'); this.nem = null; this.tut = this.first() && !this.trial && !this.B.online && !AUTO ? { i: -1, d: 0, t: 0 } : null; if (!this.tut) this.hud.hint(this.inp.touch ? '左側拖曳移動，右側拖曳瞄準，按住武器開火，換肩鍵可從牆的另一邊探頭' : 'WASD 移動 · 左鍵全開火 · 1–4 單發 · 空白鍵技能 · Q 換肩探頭 · R 裝填 · M 戰術地圖 · Tab 戰績');
  }
  /* 連線對戰：模擬在伺服器，這裡只收狀態與預測自己的機甲 */
  async fightNet(d) {
    if (this.busy) { await new Promise(r => { const t = setInterval(() => { if (!this.busy) { clearInterval(t); r(); } }, 100); }); } if (this.B) this.quit(); this.busy = true;
    const step = (p, t) => { $('#lb').style.width = p+'%'; $('#lt').textContent = t; }; this.ui.modal(''); this.ui.hush(); document.body.dataset.s = 'load'; step(5, '整隊出擊'); this.voice.stop(); this.voice.prefetch('ops', ['c3', 'c2', 'c1', 'start']);
    try {
      const map = getMap(d.map), P = d.pilots.map((p, i) => ({ ...p, human: i === d.me })); this.ui.lineup(P, P[d.me]); await this.stock(P, d.map, map, step); this.trial = null; this.B = new NetBattle({ net: this.net, start: d, map, onmech: () => this.deployed() }); this.me = this.B.me; this.begin(d.map); if (!this.me.mech) this.ui.deployBox(this.me, 0);
      this.trickle(P);
    } catch (e) { console.error(e); this.quit(); this.ui.toast('戰區載入失敗，檢查網路後再試'); } finally { this.busy = false; }
  }
  /* 收掉連線並回機庫，不結算 */
  quit() { this.B?.close?.(); this.home(); }
  async fight(id, { trial = null, mode = Q.get('mode') } = {}) {
    if (this.busy) return; this.busy = true; const step = (p, t) => { $('#lb').style.width = p+'%'; $('#lt').textContent = t; }; document.body.dataset.s = 'load'; document.querySelector('#lu').innerHTML = ''; step(5, trial ? '布置試駕場' : '整隊出擊'); this.voice.stop(); await new Promise(r => setTimeout(r, 40));
    try {
      const mid = MAP_IDS.includes(id) ? id : MAP_IDS[Math.random()*MAP_IDS.length|0], map = getMap(mid), seed = Q.has('seed') ? +Q.get('seed') : (Math.random()*1e9)|0, r = rng(seed), nm = new Set([this.s.name]), sq = trial ? [trial] : S.squad(this.s), R = this.R;
      const avg = m => m.w.filter(Boolean).reduce((x, w, _, a) => x+(w.lv+(w.mk-1)*12)/a.length, 0), lvl = Math.max(1, sq.reduce((a, m) => a+m.lv+(m.mk-1)*12+avg(m), 0)/sq.length/2-(trial ? 3 : 0)), col = trial ? null : S.titan(this.s), me = { name: this.s.name, team: 0, human: true, ai: false, squad: sq, col, tcK: tcEase(this.s.games) };      /* 第一場敵方不出巨像 */ if (AUTO) me.brain = makeBot(r, 0, 1, 600, nm).brain;
      const ease = easeOf(this.s.games, this.s.run, lvl, this.s.r), P = [me, ...[0, 0, 1, 1, 1].map(t => fillBot(r, t, { squad: sq, rank: this.s.r, lvl, ease: t ? ease : 1, col: t && !this.s.games ? null : col }, nm))]; P.slice(1).forEach((p, i) => applyBrain(p, this.brains[i])); this.me = me; if (!trial) this.ui.lineup(P, me); const t0 = performance.now();
      await this.stock(P, mid, map, step); const pil = sq[0].pilot?.id; this.voice.prefetch(Voice.crew(pil || me.name)); this.voice.prefetch('ops', ['c3', 'c2', 'c1', 'start']); if (!trial && !AUTO) await new Promise(r => setTimeout(r, Math.max(0, 2200-performance.now()+t0)));      /* 載太快也留兩秒看清對手 */
      this.trial = trial; this.B = new Battle({ map, pilots: P, seed, mode: trial ? 'beacon' : MODES[mode] ? mode : Math.random() < .5 ? 'beacon' : 'kill' }); if (trial) { this.B.nextDrop = 1e9; this.B.map.peril = null; } if (trial) this.B.left = TRIAL_T; this.begin(mid);
      if (trial || this.tut) this.deploy(0); else if (!AUTO) this.ui.deployBox(me, 0); this.fetchBrains();
      this.trickle(P);
    } catch (e) { console.error(e); this.B = null; this.R.war = false; this.ui.screen('hangar'); this.ui.show(true); this.ui.toast('戰區載入失敗，檢查網路後再試'); } finally { this.busy = false; }
  }
  first() { return !this.s.games && !this.online.on; }
  /* 第一場的教練：做到才換下一句，打過一場就不再出現 */
  coach(dt) {
    const T = this.tut, m = this.me.mech, B = this.B; if (!T || !m || B.over) return; T.t += dt; T.d += Math.hypot(m.vx || 0, m.vz || 0)*dt; T.fired ||= this.me.st.dmg > 0; T.cast ||= T.saw;
    const ok = [() => T.d > 12, () => !!m.target, () => T.fired, () => T.cast, () => T.t > 9 || this.inp.side < 0, () => this.me.st.kills > 0][T.i];
    if (T.i >= 0 && !(ok() && T.t > 1.2)) return; if (T.i >= 0) this.snd.play('tick'); T.i++; T.t = 0; const S = COACH[T.i]; if (!S) { this.tut = null; this.hud.coach(null); this.hud.big('首次擊毀', '#ff9a3c', '接下來靠你自己'); return; } this.hud.coach(T.i, COACH.length, S[this.inp.touch ? 0 : 1]);
  }
  /* 降臨的地面機位：繞一圈找看得到落點、也看得到天空的位置，偏好正面；全被擋就升高 */
  dropCam(m) {
    const M = this.map, g = M.H(m.x, m.z), o = [m.x, g+m.def.h*.4, m.z], F = Math.atan2(...(d => [d[0], d[2]])(yawDir(m.tyaw))); let best = null, bs = -1;
    for (const up of [5, 13, 24]) { for (let i = 0; i < 16; i++) { const a = F+(i%2 ? -1 : 1)*Math.ceil(i/2)*.393+.35, L = m.def.h*2.1, x = clamp(m.x+Math.sin(a)*L, 4-M.W/2, M.W/2-4), z = clamp(m.z+Math.cos(a)*L, 4-M.D/2, M.D/2-4), y = Math.max(g+up, M.H(x, z)+3.5), e = [x, y, z], [px, pz] = M.push(x, y-1.5, z, 2); if (hyp(px-x, pz-z) > .05 || hyp(x-m.x, z-m.z) < L*.7 || M.ray(o, e) !== null || M.ray([m.x, g+34, m.z], e) !== null) continue; const v = 10-i*.4; if (v > bs) { bs = v; best = e; } } if (best) return best; }
    return [m.x+Math.sin(F)*18, g+30, m.z+Math.cos(F)*18];
  }
  crew(p) { return Voice.crew(p.mech?.e?.pilot?.id || p.name); }
  /* i = 3 是巨像：充滿後可以直接從場上換過去 */
  deploy(i) { const p = this.me; if (!this.B || p.wait > 0 || (i === COL_BAY ? !this.B.titan(p) || p.mech?.air || this.paused : p.mech)) return; if (this.B.deploy(p, i)) this.deployed(); }
  deployed() { const p = this.me; this.newCam = true; this.ui.modal(''); this.ask = false; this.low = false; this.inp.on = true; this.inp.clear(); this.inp.yaw = p.mech.tyaw; this.inp.pitch = -.05; this.inp.lock(); this.snd.play('gate'); this.voice.say('deploy', { who: this.crew(p) }); }
  pause() { if (!this.B || this.B.over || this.paused || !this.me.mech) return; this.paused = true; this.inp.on = false; this.inp.release(); this.resumeBox(); }
  resumeBox() { this.ui.modal(`<div class="dlg sm"><h3>${this.trial ? '試駕暫停' : this.B.online ? '戰鬥仍在進行' : '暫停'}</h3><p class="ds">${this.trial ? '試駕不計戰績，隨時可以回機庫。' : '離開會算戰敗，沒有獎勵。'}</p><div class="row"><button class="gh" data-a="leave">${this.trial ? '結束試駕' : '離開戰場'}</button><button class="gh" data-a="set">設定</button><button class="cta" data-a="resume">繼續</button></div></div>`); }
  resume() { this.paused = false; this.ui.modal(''); this.inp.on = !!this.me.mech; this.inp.lock(); }
  async leave() {
    if (this.B?.online) { this.ui.modal(''); try { await this.net.leave(); } catch (e) { this.ui.toast(errText(e)); } this.quit(); return; }
    if (!this.trial) { this.s.games++; this.s.run = Math.min(0, this.s.run)-1; this.s.r = Math.max(0, this.s.r-16); this.net.persist(this.s); } this.home(); }
  /* 回機庫：釋放戰場上的低面數模型，把試裝中的機甲放回轉盤 */
  home() { const t = this.trial; this.B = null; this.trial = null; this.inp.on = false; this.inp.release(); this.R.dmg = 0; this.R.war = false; this.R.scale = 1; this.voice.stop(); this.vs = null; this.wfx = null; this.stage.m = null; this.stage.focus('hero'); this.ui.modal(''); this.ui.screen('hangar'); this.lib.trim(new Set(), new Set(), 0, 0).then(() => this.ui.show(true)); if (t && this.ui.trying) this.voice.say('tryend', { who: 'bay' }); }
  finish() {
    const B = this.B; if (B.online) { const q = B.result; if (!q) return; this.quit(); this.ui.show(true); if (q.error) { this.ui.toast(errText(q.error)); return; } const r = q.r; this.ui.result(B, r.afk ? -1 : B.over.win < 0 ? 0 : B.over.win === 0 ? 1 : -1, r); return; }
    this.settle();
  }
  settle() { const B = this.B, w = B.over.win < 0 ? 0 : B.over.win === 0 ? 1 : -1; if (this.trial) return this.home(); const r = S.settle(this.s, this.me.st, { win: w > 0, draw: !w }, Date.now()); this.net.persist(this.s); this.home(); this.ui.result(B, w, r); if (r.rank.i !== r.was.rank.i) this.voice.say(r.r > 0 ? 'rankup' : 'rankdown', { who: 'bay' }); }

  control() {
    const B = this.B, m = this.me.mech, I = this.inp, C = this.cam; if (!m || !C) return; const f = yawDir(I.yaw, I.pitch), wall = this.map.ray(C.eye, add(C.eye, f, 240)), h = B.hitMech(add(C.eye, f, C.dist), add(C.eye, f, 240), 0, .3); let D = (wall ?? 1)*240; if (h) D = Math.min(D, C.dist+(240-C.dist)*h.t); m.aim = add(C.eye, f, Math.max(D, C.dist+6));
    // 準星附近最近的可見敵機自動鎖定；觸控的錐角放寬
    this.lt = (this.lt || 0)-1/60; if (this.lt <= 0) { this.lt = .1; let b = null, bs = I.touch ? .30 : .20; const R = Math.max(0, ...m.w.filter(w => w && !w.broken).map(w => B.range(m, w)))*1.1, arty = m.w.some(w => w && w.d.indirect); for (const e of B.foes(0)) { if (B.hidden(e)) continue; const v = sub(B.center(e), C.eye), l = len(v); if (hyp(e.x-m.x, e.z-m.z) > R) continue; const a = Math.acos(clamp(dot(norm(v), f), -1, 1))-Math.atan(e.def.r/l)-(e === m.target ? .06 : 0); if (a < bs && (B.sees(m, e) || arty)) { bs = a; b = e; } } if (b && b !== m.target) this.voice.say('lock', { who: this.crew(this.me), chance: .25 }); m.target = b; }
    // 觸控按住開火時鏡頭跟著鎖定的敵機：手指在轉視角（含按著開火鍵拖動）就讓開，速度有上限，快速橫移仍甩得掉
    if (I.touch && !I.aiming && m.target && (I.all || I.fire.size) && B.sees(m, m.target)) { const v = norm(sub(B.center(m.target), C.eye)), dy = Math.atan2(-v[0], -v[2])-I.yaw, w = Math.atan2(Math.sin(dy), Math.cos(dy)), s = this.fdt || 1/60, k = (x, c) => clamp(x*5*s, -c*s, c*s); I.yaw += k(w, 1.1); I.pitch = clamp(I.pitch+k(Math.asin(clamp(v[1], -1, 1))-I.pitch, .6), -.62, .5); }
    [m.in.x, m.in.z] = I.read(); if (I.abi) { m.in.abi = true; I.abi = false; } if (I.rel) { m.in.reload = true; I.rel = false; } if (I.col) { I.col = false; this.deploy(COL_BAY); } m.w.forEach((w, i) => m.in.fire[i] = I.all || I.fire.has(i));
  }
  /* 播報與駕駛員語音；聲音特效在 warfx */
  talk(e) {
    const V = this.voice, me = this.me, B = this.B, mine = me.mech, ops = k => V.say(k), L = c => 'ABCDE'[B.points.indexOf(c)], pil = (k, o) => mine && V.say(k, { who: this.crew(me), ...o });
    switch (e.k) {
      case 'ready': if (e.p === me) { V.say('colready'); if (!mine && this.ask && !AUTO) this.ui.deployBox(me, 1); } break; case 'deploy': if (e.m.big) V.say(e.m.team ? 'colfoe' : 'colally'); break;
      case 'kill': { if (!this.told.has('first')) { this.told.add('first'); ops('first'); } if (e.by.p === me && e.m.p !== me) { this.ks = [...(this.ks || []).filter(t => B.t-t < 12), B.t]; const n = this.ks.length; n > 1 ? ops(n === 2 ? 'double' : n === 3 ? 'triple' : 'multi') : pil('kill'); } else if (e.m.p === me) { this.nem = e.by?.p !== me && e.by?.def ? { name: e.by.p.name, mech: e.by.id, mk: e.by.e?.mk || 1, gun: WEAPONS[e.id] ? e.id : null } : this.nem; V.say('eject', { who: Voice.crew(e.m.e.pilot?.id || me.name), force: true }); this.dead = B.center(e.m); this.ask = !this.trial; this.inp.on = false; this.inp.clear(); this.inp.release(); this.R.dmg = .5; if (this.trial) this.end = .01; else if (B.alive(me)) { if (!AUTO) this.ui.deployBox(me, 1); } else if (B.pilots.some(p => p.team === 0 && B.alive(p))) ops('last'); } else if (!e.m.team) V.say('ally', { chance: .5 }); break; }
      case 'cap': ops((e.t ? 'lost' : 'cap')+L(e.c)); if (e.by === me || B.pilots.some(p => p === me && mine && hyp(mine.x-e.c.x, mine.z-e.c.z) < RULES.capR && !e.t)) pil('cap', { delay: 1.6 }); break;
      case 'drop': ops('drop'); break;
      case 'part': if (e.m === mine) pil('part'); break; case 'status': if (e.on && e.m === mine && (e.s === 'emp' || e.s === 'root')) pil(e.s); break; case 'cast': if (e.m === mine) { if (this.tut) this.tut.saw = true; pil('cast', { chance: .5 }); } break; case 'reloaded': if (e.m === mine) pil('reload', { chance: .12 }); break;
      case 'hurt': if (e.m === mine && !this.low && mine.hp < mine.max*.3 && mine.hp > 0) { this.low = true; pil('low'); } break;
    }
  }
  /* 比分語音：領先互換、一分鐘、十秒 */
  score() { const B = this.B, V = this.voice, d = B.tk[0]-B.tk[1], g = B.mode === 'kill' ? 2.5 : 18, l = d > g ? 1 : d < -g ? -1 : 0, once = (k, on) => { if (on && !this.told.has(k)) { this.told.add(k); V.say(k); } }; if (l && l !== this.lead) { if (this.lead) V.say(l > 0 ? 'lead' : 'behind'); this.lead = l; } { const P = B.map.peril, h = P ? perilAt(P, B.t) : null; if (h && !h.s && this.pz !== h.n) { this.pz = h.n; V.say(P.id); } else if (!h) this.pz = null; } once('minute', B.left < 60); once('ten', B.left < 10); }

  war(dt) {
    this.fdt = dt;
    const B = this.B, R = this.R, me = this.me, fx = this.fx, I = this.inp, items = [], env = this.map.env; R.lights = this.map.lights.map(l => ({ ...l, i: l.i*(1+.12*Math.sin(this.time*5+l.p[0])) }));
    if (this.cam) R.lights = R.lights.filter(l => len(sub(l.p, this.cam.eye)) < l.r+90).slice(0, 4);
    if (B.online) { if (this.paused) { if (me.mech) { me.mech.in = { x: 0, z: 0, fire: [], abi: false, reload: false }; } } else this.control(); B.tick(dt); }
    else if (!this.paused) { this.acc = Math.min(this.acc+dt, .1); while (this.acc >= 1/60) { this.acc -= 1/60; for (const p of B.pilots) if (!p.human || AUTO) think(B, p, 1/60); if (!AUTO) this.control(); B.step(1/60); } }
    for (const m of B.mechs) if (!this.vs.has(m.uid)) { const v = new MechView(this.lib, m, (x, z) => this.map.H(x, z), this.lo(m.p)); v.push = (...a) => this.map.push(...a); this.vs.set(m.uid, v); } if (me.mech) { const v = this.vs.get(me.mech.uid); if (v) { v.side = -I.side; v.tight = innerHeight > innerWidth; } }
    for (const e of B.ev) { if ((e.k === 'blink' || e.k === 'rewind') && e.m === me.mech) this.newCam = true; this.wfx.event(e); this.hud.event(e); this.talk(e); } B.ev.length = 0; this.score();
    for (const [id, v] of this.vs) { if (v.m.hp <= 0) { this.vs.delete(id); continue; } if (!this.paused) v.update(dt); v.items(items, v.m.team ? FOE : ALLY, { own: v.m === me.mech, near: this.cam?.dist && len(sub(add(B.center(v.m), [0, v.m.def.h*.1, 0]), this.cam.eye)) < v.m.def.r+(v.m === me.mech ? 2.6 : 6.5) }); for (const s of v.steps) { const w = v.m.def.r, own = v.m === me.mech; fx.dust(s, w*.28, env.dust); this.snd.play('step', s, { cls: v.m.def.cls, own, ...(v.m.big ? { rate: .74, vol: 1.7 } : null) }); if (own && w > 2.4) fx.shake = Math.min(1, fx.shake+.035*w); } }
    // 鏡頭：越肩第三人稱，碰牆拉近。巨像降臨時改成地面仰拍，落地才交還操控
    const m = me.mech; let eye, at, focus; if (AUTO && m) { I.yaw = m.tyaw; I.pitch = damp(I.pitch, -.08, 3, dt); }
    if (m?.big && (m.drop || this.dropT > 0)) { if (m.drop) { this.dropC ||= this.dropCam(m); this.dropT = .55; } else this.dropT -= this.paused ? 0 : dt; eye = this.dropC; at = [m.x, Math.max(m.y, this.map.H(m.x, m.z))+m.def.h*.45, m.z]; focus = at; this.newCam = true; this.cd = 30; this.dead = null; if (this.dropT <= 0) this.dropC = null; }
    else if (m) { const h = m.def.h, land = innerWidth > innerHeight, P = [m.x, m.y+h*(land ? innerHeight < 500 ? 1.14 : 1.3 : 1.26), m.z], r = yawDir(I.yaw-Math.PI/2), f = yawDir(I.yaw, I.pitch), off = (land ? h*.36 : h*.17)*(this.sd = damp(this.sd ?? 1, I.side, 9, dt)), back = h*1.45+5.5; this.piv = this.piv && !this.newCam && len(sub(this.piv, P)) < 14 ? P.map((v, i) => damp(this.piv[i], v, i === 1 ? 12 : 26, dt)) : P; const s0 = add(this.piv, r, off), t = this.map.ray(this.piv, s0), sh = t === null ? s0 : add(this.piv, r, off*Math.max(0, t-.12)), want = add(sh, f, -back), hit = this.map.ray(sh, want), L0 = hit === null ? back : Math.max(2.5, back*hit-.7), see = this.map.ray([m.x, m.y+h*.62, m.z], add(sh, f, -L0)), L = see === null ? L0 : Math.max(2.5, L0*see-.4); this.cd = damp(this.cd || back, L, L < (this.cd || back) ? 30 : 5, dt); eye = add(sh, f, -this.cd); eye[1] = Math.max(eye[1], this.map.H(eye[0], eye[2])+.8); at = add(eye, f, 10); focus = add(P, yawDir(I.yaw), 28); this.newCam = false; this.dead = null; }
    else { this.newCam = true; const pal = this.dead && !this.trial && !B.alive(me) && (B.pilots.find(p => p === this.watch && p.mech) || B.pilots.find(p => p.team === 0 && p.mech)); this.watch = pal || null; if (pal) this.dead = this.dead.map((v, i) => damp(v, B.center(pal.mech)[i], 2.5, dt)); const o = this.dead || [0, 10, 0], a = this.time*.13, q = this.dead ? 24 : Math.min(this.map.W, this.map.D)*.34; const X = this.map.W/2-4, Z = this.map.D/2-4; eye = [clamp(o[0]+Math.sin(a)*q, -X, X), 0, clamp(o[2]+Math.cos(a)*q, -Z, Z)]; eye[1] = Math.max(o[1]+(this.dead ? 13 : 34), this.map.H(eye[0], eye[2])+5); at = o; focus = o; this.cd = 0; this.piv = null; }
    this.cam = { eye, at, focus, fov: innerWidth > innerHeight ? .98 : 1.22, sh: m && innerWidth < innerHeight ? .2 : 0, dist: this.cd }; const k = fx.shake**2*.5, j = () => (Math.random()-.5)*k, cam = { ...this.cam, eye: add(eye, [j(), j(), j()]) }; if (this.spy) this.spy(cam);
    for (const g of this.maps[this.mapId]) items.push({ mesh: g, m: ident() });
    for (const c of B.points) { const hd = c.own < 0 ? c.claim : c.own, col = hd < 0 ? [.75, .7, .6] : hd ? FOE : ALLY; if (c.claim >= 0) { const k = 1-c.cd/RULES.hold; for (let i = 0; i < 30; i++) if (i/30 < k) { const a = i*.20944; R.p(c.x+Math.sin(a)*(RULES.capR-1.4), c.y+.6, c.z+Math.cos(a)*(RULES.capR-1.4), .34, ...col, 1.5, 0, 0, 0, 0); } } if (this.beacon) items.push({ mesh: this.beacon, m: trs(c.x, c.y-.05, c.z), team: col }); R.p(c.x, c.y+.45, c.z, RULES.capR, ...col, 1.6, 0, 0, 0, 2.2); R.p(c.x, c.y+5, c.z, .5, ...col, .4, 0, 46, 0, 3); }
    // 空氣：塵霾，偶爾飄過發綠的輻射塵
    if (Math.random() < dt*34) { const p = add(eye, [(Math.random()-.5)*70, Math.random()*16-4, (Math.random()-.5)*70]), g = Math.random() < .2, n = this.mapId === 'kiln'; fx.add({ p, v: [2.5, n ? 1.6 : .2, 1], l: 4, s: g ? .09 : .07, c: g ? [.5, 1, .2] : n ? [1, .5, .15] : env.dust, a: g || n ? 2 : .7 }); }
    if (!this.paused) this.coach(dt); this.wfx.frame(this.paused ? 0 : dt, items); R.dmg = damp(R.dmg, 0, 3, dt); R.render(cam, this.env3, items, this.time);
    this.snd.ear = eye; this.snd.right = yawDir(I.yaw-Math.PI/2); const near = m && B.foes(0).some(f => hyp(f.x-m.x, f.z-m.z) < 70); this.heat = damp(this.heat, near ? 1 : .2, .6, dt); this.snd.music('war', this.heat); this.snd.ambience(this.mapId); this.hud.frame(dt, m);
    if (AUTO && !m && B.alive(me) && me.wait <= 0) B.deploy(me, me.squad.findIndex((_, i) => !me.used.has(i)));
    if (this.trial && this.end && !B.over) { this.end += dt; if (this.end > 2.6) this.home(); return; }
    if (B.over) { if (!this.end) { const w = B.over.win; this.hud.big(this.trial ? '試駕結束' : w < 0 ? '平手' : w ? '戰敗' : '勝利', w > 0 ? '#ff4a36' : '#ff9a3c'); if (!this.trial) this.voice.say(w < 0 ? 'draw' : w ? 'lose' : 'win'); this.ui.modal(''); this.inp.on = false; this.hud.say(B.pilots.find(p => p.ai && p.team === w), 'win'); } this.end += dt; if (this.end > 3.4) this.finish(); }
  }
  frame(dt) {
    this.time += dt; const s = document.body.dataset.s; if (s === 'load') return; this.R.autosize(); if (this.B) this.war(dt); else { this.snd.music('hall'); this.snd.ambience('hangar'); this.stage.frame(dt); }
    // 動態解析度：連續掉幀就降，順了再慢慢升
    this.ft = lerp(this.ft || .016, dt, .05); this.qt = (this.qt || 0)+dt; if (this.qt > 1.5) { this.qt = 0; if (this.ft > .024 && this.R.scale > (this.R.hi ? .72 : .56)) this.R.scale -= .08; else if (this.ft < .0175 && this.R.scale < 1) this.R.scale = Math.min(1, this.R.scale+.05); }
  }
}
const COACH = [['推左側搖桿，走向戰場', '按 WASD 走向戰場'], ['右側拖曳，把準星移到敵人身上', '移動滑鼠，把準星移到敵人身上'], ['按住「全射」開火，手指拖動可轉視角', '按住滑鼠左鍵，朝敵人開火'], ['按技能鍵，頂住敵人火力', '按空白鍵放技能，頂住敵人火力'], ['躲到掩體後裝填，按換肩鍵從另一側探頭', '躲到掩體後裝填，按 Q 從另一側探頭'], ['擊毀一台敵機', '擊毀一台敵機']];
const app = globalThis.app = new App(); app.boot().catch(e => { document.body.dataset.s = 'load'; $('#lt').textContent = '啟動失敗：'+e.message; console.error(e); });
