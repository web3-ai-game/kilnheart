/* 機庫試射：在展示台上跑一場真的小型戰鬥，彈道、傷害、裝填、技能都走同一套規則，量到的火力就是實戰數字。
   對面是同型標靶機，打爆會再立一台。這裡只算模擬與畫面，不碰存檔。 */
import { Battle } from './battle.js';
import { WarFX } from './warfx.js';
import { FX } from './fx.js';
import { MechView } from './mechview.js';
import { WEAPONS, WINGS } from './data.js';
import { yawDir, clamp, hyp } from './math.js';

/* 直向畫面窄，標靶站正一點才看得到彈著 */
const yaw0 = () => innerWidth < innerHeight ? .2 : .46, FLAT = { cellOf: () => -1, cellPos: () => [0, 0],
  id: 'range', W: 420, D: 420, obs: [], points: [], lights: [], props: [], env: { dust: [.30, .31, .33] }, spawns: [[[0, 0], [0, 0], [0, 0]], [[0, -40], [0, -40], [0, -40]]], H: () => 0, push: (x, y, z) => [x, z], touch: () => [], narrow: () => false, top: () => 0, path: () => null,
  ray: (p, q) => p[1] > 0 && q[1] < 0 ? p[1]/(p[1]-q[1]) : null,
};
export class Range {
  constructor(app, entry, slot = -1) {
    const dummy = { id: entry.id, lv: 1, mk: 1, sp: null, mods: [], pilot: null, wing: null, paint: 'primer', w: entry.w.map(() => null) }, P = [{ name: '', team: 0, squad: [entry], st: null }, { name: '', team: 1, squad: [dummy], st: null }];
    this.app = app; this.slot = slot; this.Y = yaw0(); this.B = new Battle({ map: FLAT, pilots: P, seed: 7, mode: 'kill' }); this.B.left = 1e9; this.P = P; this.t = 0; this.dmg = 0; this.acc = 0; this.hist = []; this.vs = new Map();
    this.sh = { R: app.R, lib: app.lib, snd: app.snd, fx: new FX(), B: this.B, vs: this.vs, me: P[0], map: FLAT }; this.fx = new WarFX(this.sh); this.B.deploy(P[0], 0); this.me.prot = 0; this.me.yaw = this.me.tyaw = this.Y; this.far = this.reach(entry, slot, entry.wing); this.stand();
  }
  get me() { return this.P[0].mech; }
  /* 標靶擺在所有要試的武器都打得到、又過得了最短射程的距離 */
  reach(e, s, wg) { const W = e.w.filter((g, i) => g && (s < 0 || i === s)).map(g => WEAPONS[g.id]), r = wg && WINGS[wg.id].range; if (r) W.push({ range: r }); return clamp(Math.max(34, ...W.map(w => (w.min || 0)+6)), 20, Math.max(20, Math.min(...W.map(w => w.range*.85)))); }
  stand() { const p = this.P[1]; p.mech = null; const m = this.B.deploy(p, 0), d = yawDir(this.Y); m.x = d[0]*this.far; m.z = d[2]*this.far; m.yaw = m.tyaw = this.Y+Math.PI; m.prot = 0; m.max = m.hp = Math.max(60000, m.max*3); this.home = [m.x, m.z]; this.T = m; this.hold = .5; }
  ability() { if (this.me) this.me.in.abi = true; }
  /* 最近十二秒的平均，裝填時間也算進去，數字會收斂到面板上的每秒傷害 */
  get dps() { const a = this.hist[0]; return a && this.t-a[0] > .8 ? (this.dmg-a[1])/(this.t-a[0]) : 0; }
  frame(dt, items) {
    const B = this.B, m = this.me, T = this.T; this.acc = Math.min(this.acc+dt, .1); while (this.acc >= 1/60) {
      this.acc -= 1/60; this.t += 1/60; if (T.hp <= 0 && (this.hold -= 1/60) < -1.2) { this.stand(); return this.draw(dt, items); }
      m.target = this.T.hp > 0 ? this.T : null; m.aim = m.target ? B.center(m.target) : null; this.care(m); m.w.forEach((w, i) => { m.in.fire[i] = !!w && this.t > .35 && (this.slot < 0 || i === this.slot); }); B.step(1/60);
      if (m.ab.on <= 0 && !m.air) { const k = Math.exp(-4/60); m.x *= k; m.z *= k; } if (this.T.hp > 0) { const k = 1-Math.exp(-2/60); this.T.x += (this.home[0]-this.T.x)*k; this.T.z += (this.home[1]-this.T.z)*k; }
    }
    this.draw(dt, items);
  }
  /* 標靶不還手，守護型伴機沒機會出手：冷卻一到就把自己的裝甲扣到它的觸發線，讓玩家看得到效果 */
  care(m) { const W = m.wing, k = W && { wren: .8, eider: .6, seraph: .25 }[W.id]; if (!k || W.cd > .05) return; if (m.hp > m.max*k) m.hp = m.max*k; m.hit = 1; }
  draw(dt, items) {
    const B = this.B; for (const q of B.mechs) if (!this.vs.has(q.uid)) this.vs.set(q.uid, new MechView(this.app.lib, q, () => 0)); for (const e of B.ev) { if (e.k === 'hurt' && e.m.team) this.dmg += e.v; this.fx.event(e); } B.ev.length = 0; this.hist.push([this.t, this.dmg]); while (this.hist.length > 2 && this.t-this.hist[0][0] > 12) this.hist.shift();
    for (const [id, v] of this.vs) { if (v.m.hp <= 0) { this.vs.delete(id); continue; } v.update(dt); v.items(items, v.m.team ? [1, .16, .07] : [1, .55, .2], { own: false }); } this.fx.frame(dt, items);
  }
}
