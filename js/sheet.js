/* 驗收用：在真引擎裡逐台拍近照並拼成一張。只在瀏覽器 console 手動載入：
   const S = await import('/js/sheet.js'); await S.mechs(['finch','lion']); / await S.guns(['rail','maw']); */
import { MECHS, MECH_IDS, WEAPONS, WEAPON_IDS } from './data.js';
import { MECHRIG } from './mechrig.js';
import { yawOf } from './math.js';
const W = ms => new Promise(r => setTimeout(r, ms));
/* 畫布內容只在畫完的同一個 task 裡讀得到，所以掛在 render 後面 */
function grab(app) { return new Promise(r => { const R = app.R, f = R.render; R.render = function (...a) { const o = f.apply(this, a); R.render = f; const c = document.createElement('canvas'), s = document.querySelector('canvas'); c.width = 960; c.height = 540; const g = c.getContext('2d'), k = Math.max(960/s.width, 540/s.height); g.drawImage(s, (960-s.width*k)/2, (540-s.height*k)/2, s.width*k, s.height*k); r(c); return o; }; }); }
function board(shots, cols) { document.querySelector('#sheet')?.remove(); const n = Math.ceil(shots.length/cols), c = document.createElement('canvas'), w = 1920/cols|0, h = w*9/16|0; c.id = 'sheet'; c.width = w*cols; c.height = h*n; const g = c.getContext('2d'); shots.forEach(([t, s], i) => { const x = i%cols*w, y = (i/cols|0)*h; g.drawImage(s, x, y, w, h); g.fillStyle = '#000a'; g.fillRect(x, y, 190, 24); g.fillStyle = '#fff'; g.font = '15px sans-serif'; g.fillText(t, x+7, y+17); }); c.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100dvh;object-fit:contain;background:#000;z-index:9999'; document.body.append(c); }
const guns = d => d.slots.map((s, i) => { const L = WEAPON_IDS.filter(w => WEAPONS[w].size === s[0]); return { id: L[(i*5+d.name.length)%L.length], lv: 1, mk: 1 }; });
async function area(app, zoom) { document.querySelector('#ui') && (document.querySelector('#ui').style.visibility = 'hidden'); app.stage.area = { x: 0, y: 0, w: innerWidth, h: innerHeight }; app.stage.zoom = zoom; app.stage.idle = 0; app.stage.vy = 0; }
export async function mechs(ids = MECH_IDS, yaws = [.55+Math.PI, .55], cols = 3, zoom = .8, paint = null) { const app = window.app, out = []; for (const id of ids) { if (!MECHRIG[id]) continue; await app.stage.set({ id, paint, mk: 1, lv: 1, w: guns(MECHS[id]) }, true); for (const y of yaws) { const t = Date.now(); while (Date.now()-t < 1300) { await area(app, zoom); app.stage.want = y; await W(100); } out.push([MECHS[id].name, await grab(app)]); } } board(out, cols); return out.length; }
export async function guns36(ids, cols = 3) { const app = window.app, out = []; for (const id of ids) { const sz = WEAPONS[id].size, h = MECH_IDS.find(m => MECHRIG[m] && MECHS[m].slots.some(s => s[0] === sz && Math.abs(s[1]) > 1.4)), D = MECHS[h], i = D.slots.findIndex(s => s[0] === sz && Math.abs(s[1]) > 1.4); await app.stage.set({ id: h, paint: null, mk: 1, lv: 1, w: D.slots.map((s, k) => k === i ? { id, lv: 1, mk: 1 } : null) }, true); app.stage.focus('slot', i); const t = Date.now(); while (Date.now()-t < 1500) { document.querySelector('#ui') && (document.querySelector('#ui').style.visibility = 'hidden'); app.stage.area = { x: 0, y: 0, w: innerWidth, h: innerHeight }; await W(100); } out.push([WEAPONS[id].name, await grab(app)]); } board(out, cols); return out.length; }
/* 材質庫樣板：每種材質一塊立板加一顆球，用機庫的光實拍 */
export async function stocks(names, cols = 6) {
  const THREE = await import('three'), { stock } = await import('./look.js'), man = await (await fetch('/assets/stock/index.json')).json(), app = window.app, out = [], R = app.R, v = R.views.hangar, G = new THREE.Group();
  const col = g => { g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*4).fill(1), 4)); return g; }, box = col(new THREE.BoxGeometry(4.6, 3.4, .5, 1, 1, 1)), ball = col(new THREE.SphereGeometry(1.15, 64, 40)); for (const [g, u, w] of [[box, 4.6, 3.4], [ball, 7.2, 3.6]]) { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i)*u, a.getY(i)*w); }
  const A = new THREE.Mesh(box), B = new THREE.Mesh(ball); A.position.set(-.5, 3.1, 2.2); A.rotation.y = .28; B.position.set(1.5, 2.5, 3.9); for (const o of [A, B]) { o.castShadow = o.receiveShadow = true; G.add(o); } v.s.add(G); app.stage.m = null; const f = R.render; R.render = function (c, ...a) { return f.call(this, { ...c, eye: [0, 3.3, 10.2], at: [0, 2.9, 2.6], fov: .62, sharp: 7 }, ...a); }; document.querySelector('#ui').style.visibility = 'hidden';
  for (const n of names || Object.keys(man)) { A.material = B.material = stock(n, man[n].m); await W(900); out.push([n, await grab(app)]); } R.render = f; v.s.remove(G); board(out, cols); return out.length;
}
/* 武器特效連拍：站在玩家鏡頭後方逐把開火，每把四格（出膛、飛行、命中瞬間、命中後）。先進任一場試駕再呼叫。敵機不動、不還手 */
export async function fire(ids, { mk = 1, host = null, cols = 6, far = 30, show = [0, 2, 3] } = {}) {
  const app = window.app, B = app.B, me = app.me, out = [], foe = B.pilots.find(p => p.team === 1), M = app.map, H = (x, z) => M.H(x, z);
  for (const p of B.pilots) if (p !== me) p.human = true; B.left = 1e9; app.trial = app.trial || {}; document.querySelector('#hud') && (document.querySelector('#hud').style.visibility = 'hidden');
  const lane = D => { for (let i = 0; i < 6000; i++) { const x = (Math.random()-.5)*(M.W-60), z = (Math.random()-.5)*(M.D-60), a = Math.random()*6.283, X = x+Math.sin(a)*D, Z = z+Math.cos(a)*D; if (Math.abs(X) > M.W/2-25 || Math.abs(Z) > M.D/2-25) continue; const y = H(x, z), Y = H(X, Z); if (Math.abs(y-Y) > 1.5 || M.obs.some(o => Math.hypot(o.x-x, o.z-z) < 14 || Math.hypot(o.x-X, o.z-Z) < 10)) continue; if ([-5, 0, 5].every(s => M.ray([x+Math.cos(a)*s, y+3, z-Math.sin(a)*s], [X+Math.cos(a)*s, Y+3, Z-Math.sin(a)*s]) === null)) return [x, z, X, Z]; } return null; };
  for (const id of ids) {
    const w = WEAPONS[id], h = host || { L: 'finch', M: 'lion', H: 'reaver' }[w.size], D = MECHS[h], s = D.slots.findIndex(q => q[0] === w.size), dist = Math.min(Math.max((w.min || 0)+8, Math.min(far, w.range*.6)), w.range*.9), L = lane(dist); if (!L) { console.warn('找不到空地', id); continue; }
    await Promise.all([app.lib.loadMech(h), app.lib.loadGun(id)]); for (const m of B.mechs) m.hp = 0; B.mechs = []; for (const p of B.pilots) p.mech = null; me.mech = foe.mech = null; B.shots.length = 0; me.used?.clear?.(); foe.used?.clear?.(); me.wait = foe.wait = 0;
    me.squad = [{ id: h, lv: 1, mk: 1, sp: null, mods: [], pilot: null, paint: 'primer', w: D.slots.map((_, i) => i === s ? { id, lv: 1, mk, sp: null } : null) }]; const m = B.deploy(me, 0), f = B.deploy(foe, 0); if (!m || !f) { console.warn('出擊失敗', id); continue; }
    [m.x, m.z, f.x, f.z] = L; m.y = H(m.x, m.z); f.y = H(f.x, f.z); m.yaw = m.tyaw = yawOf(f.x-m.x, f.z-m.z); f.yaw = f.tyaw = m.tyaw+Math.PI; f.hp = f.max = 1e7; f.prot = m.prot = 0; app.inp.yaw = m.tyaw; app.inp.pitch = -.06; app.newCam = true; app.inp.on = false; document.querySelector('#modal') && (document.querySelector('#modal').innerHTML = '');
    let on = false, t0 = 0, th = 0; const ctl = app.control, eve = app.wfx.event; app.control = () => { m.target = f; m.aim = B.center(f); m.in.x = m.in.z = 0; m.w.forEach((_, i) => m.in.fire[i] = on && i === s); };
    app.wfx.event = function (e) { if (e.k === 'fire' && e.m === m && !t0) t0 = B.t; if (t0 && !th && (e.k === 'hurt' && e.m === f || e.k === 'boom' || e.k === 'hit')) th = B.t; return eve.call(this, e); };
    await W(450); on = true; const lim = Date.now()+7000, wait = async c => { while (!c() && Date.now() < lim) await new Promise(requestAnimationFrame); }; const pics = [];
    await wait(() => t0 && B.t >= t0+.02); pics.push(await grab(app)); await wait(() => th || B.t > t0+.35); pics.push(await grab(app)); await wait(() => th && B.t >= th+.03); pics.push(await grab(app)); if (w.rate < 3) on = false; await wait(() => B.t >= (th || t0)+.4); pics.push(await grab(app)); on = false; app.control = ctl; delete app.wfx.event; if (app.wfx.event !== eve) app.wfx.event = eve;
    pics.forEach((p, i) => show.includes(i) && out.push([i ? ['', '飛行', '命中', '命中後'][i] : w.name+' T'+w.t, p])); await W(250);
  }
  board(out, cols); return out.length;
}
/* 位移技能連拍：對著最近的掩體放技能，拍八格。at 是各格離施放的秒數 */
export async function moves(ids, at = [0, .08, .2, .35, .6, .9, 1.3, 1.8]) {
  const app = window.app, B = app.B, me = app.me, M = app.map, out = [], foe = B.pilots.find(p => p.team === 1); for (const p of B.pilots) if (p !== me) p.human = true; B.left = 1e9; document.querySelector('#hud').style.visibility = 'hidden';
  for (const h of ids) {
    await app.lib.loadMech(h); for (const m of B.mechs) m.hp = 0; B.mechs = []; for (const p of B.pilots) p.mech = null; B.shots.length = 0; me.used.clear(); foe.used.clear(); me.wait = foe.wait = 0; me.squad = [{ id: h, lv: 1, mk: 1, sp: null, mods: [], pilot: null, paint: 'primer', w: MECHS[h].slots.map(() => null) }]; const m = B.deploy(me, 0), f = B.deploy(foe, 0); if (!m) continue;
    const L = M.obs.filter(o => { const t = o.y1-M.H(o.x, o.z); return t > 2.5 && t < 7 && (o.r || Math.max(o.hw, o.hd)) > 2 && Math.abs(o.x) < M.W/2-40 && Math.abs(o.z) < M.D/2-40; }); let ok = false;
    for (const o of L.sort(() => Math.random()-.5)) { for (let k = 0; k < 12 && !ok; k++) { const a = k/12*6.283, x = o.x+Math.sin(a)*15, z = o.z+Math.cos(a)*15; if (B.free(m, x, M.H(x, z), z) && Math.abs(M.H(x, z)-M.H(o.x, o.z)) < 1 && M.ray([x, M.H(x, z)+5, z], [o.x, M.H(o.x, o.z)+9, o.z]) === null) { m.x = x; m.z = z; m.y = M.H(x, z); m.yaw = m.tyaw = yawOf(o.x-x, o.z-z); f.x = o.x+(o.x-x)*.9; f.z = o.z+(o.z-z)*.9; f.y = M.H(f.x, f.z); ok = true; } } if (ok) break; }
    m.prot = f.prot = 0; f.hp = f.max = 1e7; app.inp.yaw = m.tyaw; app.inp.pitch = -.12; app.newCam = true; app.inp.on = false; document.querySelector('#modal').innerHTML = ''; const u = [-Math.sin(m.tyaw), -Math.cos(m.tyaw)], ctl = app.control; let go = false; app.control = () => { m.target = f; m.aim = B.center(f); m.in.x = go ? u[0] : 0; m.in.z = go ? u[1] : 0; if (go === 1) { m.in.abi = true; go = 2; } }; await W(900); const t0 = B.t; go = 1;
    for (const [i, t] of at.entries()) { while (B.t < t0+t) await new Promise(requestAnimationFrame); out.push([i ? t+'s' : MECHS[h].name+' '+MECHS[h].abi, await grab(app)]); } app.control = ctl; await W(200);
  }
  board(out, 8); return out.length;
}
/* 命中表面對照：同一把武器打在裝甲、護盾、牆、地上。要先在戰場裡 */
export async function hits(ids, cols = 4) {
  const app = window.app, B = app.B, M = app.map, out = [], name = { mech: '裝甲', shield: '護盾', wall: '牆', ground: '地面' }; document.querySelector('#hud').style.visibility = 'hidden';
  for (const id of ids) for (const surf of ['mech', 'shield', 'wall', 'ground']) {
    const m = app.me.mech, d = { ...WEAPONS[id], id }, c = app.cam, f = [Math.sin(app.inp.yaw)*-1, 0, -Math.cos(app.inp.yaw)], D = 22, x = m.x+f[0]*D, z = m.z+f[2]*D, p = [x, M.H(x, z)+(surf === 'ground' ? .1 : 4), z], n = surf === 'ground' ? [0, 1, 0] : [-f[0], 0, -f[2]];
    const e = { p, d, id, hit: surf === 'mech', surf, n, dir: f }; for (let i = 0; i < (d.rate > 3 ? 4 : 1); i++) { d.beam ? app.wfx.on_ray({ m, w: { ...m.w.find(Boolean), id, d, mk: 1, slot: m.w.findIndex(Boolean) }, o: B.center(m), p, hit: surf === 'mech', wall: surf === 'wall', surf, n }) : app.wfx.on_boom(e); await W(60); } await W(20); out.push([(surf === 'mech' ? WEAPONS[id].name+' ' : '')+name[surf], await grab(app)]); await W(1500);
  }
  board(out, cols); return out.length;
}
