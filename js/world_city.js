/* MERIDIAN PLAZA 子午廣場：入夜前一刻的未來市中心。掩體幾何由 tools/blender/city.py 依 maps.js 產生，這裡管配色、地坪、街廓與燈光。
   夜間照明沿用 world_kiln.js 的俯視光圖；玻璃後面的房間是視差算出來的，沒有貼圖 */
import * as THREE from 'three/webgpu';
import { texture, uniform, uv, attribute, vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, pow, exp, sqrt, dot, sin, step, fract, floor, length, normalize, atan, luminance, select, positionWorld, normalWorldGeometry, cameraPosition, cameraViewMatrix, time, varying, mx_noise_float } from 'three/tsl';
import { tex } from './look.js';
import { ENV, T, CAST, placer, relief, retain, caps, covers } from './world3.js';
import { clean, rooms, footprint, marks, band, SIDE } from './clean.js';
import { lightmap, warm, glows, air } from './world_kiln.js';
import { rng } from './math.js';

const key = [.52, .50, .44], U = .60;
ENV.city = { sun: key, sunCol: [1.05, .74, 1.05], sky: 'sky_salt', skyRot: U-(Math.atan2(key[2], key[0])/(Math.PI*2)+.5), skyGain: [.30, .27, .56], sat: 1.35, ibl: .72, fog: [.030, .034, .082], fogSun: [.20, .085, .12], fogD: .0022, fogH: .045, fogLow: .0014, amb: [.07, .08, .15], exp: .76, bloom: .30, satur: 1.25, contrast: 1.42 };

const PADX = 30, FILL = vec3(.055, .070, .135), LAMP = [1, .70, .42], COOL = [.50, .74, 1], CYAN = [.22, .72, 1], BLU = [.10, .36, 1], ORG = [1, .30, .06], lampC = vec3(1, .74, .48);
const plain = (m, col, e, ro = .5, me = 0) => { m.colorNode = Array.isArray(col) ? vec3(...col) : col; m.roughnessNode = float(ro); m.metalnessNode = float(me); if (e) m.emissiveNode = e; };
const uvm = vec2(uv().x, uv().y.oneMinus());   // glTF 匯出把 v 翻成 1-v，翻回來才會以看板中心為原點
const hash = v => fract(sin(v.mul(127.1)).mul(43758.5));
/* 看板所在平面的座標整面固定，拿來當亂數種子 */
const plane = () => { const N = normalWorldGeometry; return floor(mix(positionWorld.z, positionWorld.x, step(.5, abs(N.x))).add(.5)); };
const line = (d, w) => smoothstep(w, w*.45, abs(d));

/* 全息看板：經線球、流動等高線、箭號三種抽象圖形輪播；近看有 LED 點距 */
function holo(m) {
  const u = uvm, id = plane(), h = hash(id), phase = floor(time.mul(.11).add(h.mul(9))), kind = fract(phase.mul(.3334)), t = time.mul(.5).add(h.mul(20)), r = length(u), R = float(1.9);
  const lat = r.lessThan(R), k = sqrt(max(R.mul(R).sub(u.y.mul(u.y)), .01)), lon = u.x.div(k).clamp(-1, 1).asin().div(Math.PI).mul(6).add(t.mul(.8)), globe = select(lat, max(line(fract(lon).sub(.5), .07), line(fract(u.y.mul(1.35)).sub(.5), .07)), 0).add(line(r.sub(R), .06)).add(line(r.sub(2.35), .025)).add(line(r.sub(2.62), .05).mul(step(.35, fract(atan(u.y, u.x).mul(.955).add(t.mul(.2))))));
  const n = mx_noise_float(vec3(u.mul(.28), t.mul(.25))).mul(3.2), topo = line(fract(n.mul(2.4)).sub(.5), .10).mul(.8).add(smoothstep(-.4, 1.6, n).mul(.22)), chev = smoothstep(.40, .46, fract(abs(u.y).mul(.55).add(u.x.mul(.42)).sub(t.mul(.45)))).mul(smoothstep(3.0, 1.0, abs(u.y))).mul(.75), ink = select(kind.lessThan(.2), globe, select(kind.lessThan(.5), topo, chev));
  const a = mix(vec3(.02, .38, 1), vec3(1, .07, .42), step(.56, h)), b = mix(vec3(.20, .85, 1), vec3(1, .42, .16), step(.56, h)), bg = a.mul(smoothstep(-4, 5, u.y.add(u.x.mul(.3))).mul(.10).add(.015)), d = length(cameraPosition.sub(positionWorld)), px = fract(u.mul(9)).sub(.5), dots = mix(smoothstep(.62, .30, length(px)).mul(1.5), 1, smoothstep(8, 26, d)), scan = smoothstep(.10, 0, abs(fract(u.y.mul(.09).sub(time.mul(.10))).sub(.5))).mul(.25).add(1);
  plain(m, [.008, .010, .014], bg.add(mix(a, b, ink.clamp()).mul(ink).mul(1.35)).mul(dots).mul(scan).mul(1.25), .22);
}
/* 直立燈牌：一格一格往上跑的幾何字塊，不是任何文字 */
function holo2(m) {
  const u = uvm, h = hash(plane()), v = u.y.mul(.62).sub(time.mul(.22)), c = floor(v), f = fract(v), q = vec2(u.x.div(.75), f.mul(2).sub(1)), s = hash(c.add(h.mul(31))), box = max(abs(q.x), abs(q.y)), g = select(s.lessThan(.34), line(box.sub(.62), .16), select(s.lessThan(.67), line(abs(q.x).add(abs(q.y)).sub(.72), .18), smoothstep(.30, .22, abs(fract(q.y.mul(1.5)).sub(.5))).mul(step(abs(q.x), .62)))), a = mix(vec3(.10, .70, 1), vec3(1, .30, .55), step(.5, h));
  plain(m, [.01, .012, .016], a.mul(g.mul(2.0).add(.07)), .25);
}
/* 子午核心：視線對中軸的圓柱求交，四面看進去都是同一根能量柱 */
function coreMat(m) {
  const p = positionWorld, v = normalize(p.sub(cameraPosition)), a = max(dot(v.xz, v.xz), 1e-4), b = dot(p.xz, v.xz), c = dot(p.xz, p.xz), near = sqrt(max(c.sub(b.mul(b).div(a)), 0)), q = p.add(v.mul(b.negate().div(a))), ang = atan(q.z, q.x), y = q.y, n = mx_noise_float(vec3(ang.mul(1.2), y.mul(.75).sub(time.mul(2.2)), time.mul(.3))), core = smoothstep(.62, .05, near.add(n.mul(.12))), halo = exp(near.mul(-1.5)), helix = smoothstep(.22, .02, abs(near.sub(1.15).add(sin(y.mul(1.7).sub(time.mul(3)).add(ang)).mul(.35)))).mul(.35), ring = smoothstep(.16, .03, abs(fract(y.mul(.45).sub(time.mul(.55))).sub(.5))).mul(smoothstep(1.7, .6, near)).mul(.9);
  plain(m, [.006, .010, .014], vec3(.05, .42, 1).mul(halo.mul(.75).add(helix).add(ring)).add(vec3(.75, .95, 1).mul(core).mul(2.6)), .08);
}
/* 遠處樓面的窗：不做視差，只有逐窗明暗 */
const win = (size, gain) => m => { const p = positionWorld, N = normalWorldGeometry, x = mix(p.x, p.z, step(.5, abs(N.x))), g = vec2(x, p.y).div(vec2(...size)), id = floor(g), f = fract(g), h = fract(sin(dot(id.add(plane().mul(.37)), vec2(27.17, 61.7))).mul(43758.5)), pane = step(.14, f.x).mul(step(.30, f.y)).mul(abs(N.y).oneMinus()); plain(m, [.022, .026, .040], mix(vec3(1, .58, .26), vec3(.45, .70, 1), step(.6, fract(h.mul(37)))).mul(pane).mul(step(.62, h)).mul(h.mul(.9)).mul(gain), .22); };

const fin = (col, o = {}) => m => clean(m, { col, ro: .42, va: .30, streak: .12, dirt: [.10, .10, .115], base: .22, ...o });
const kit = {
  stone: fin([.29, .295, .315], { t: 't_conc2', k: .22, ro: .52, va: .28, nor: .45 }), shell: fin([.42, .435, .47]), panel: fin([.055, .064, .085], { me: .4, ro: .36 }), dark: fin([.010, .011, .014], { ro: .5 }), frame: fin([.028, .032, .042], { me: .6, ro: .32 }), steel: fin([.34, .36, .40], { me: .95, ro: .28 }), brass: fin([.60, .37, .17], { me: .95, ro: .28 }), accent: fin([.60, .37, .17], { me: .9, ro: .3 }), mark: fin([.70, .72, .76]), wood: fin([.085, .055, .035], { ro: .8 }),
  conc: fin([.115, .118, .128], { t: 't_conc2', k: .25, ro: .6 }), conc2: fin([.085, .088, .098], { t: 't_conc2', k: .25, ro: .6 }), team: fin(SIDE([.012, .085, .42], [.50, .085, .010]), { ro: .32 }), team0: fin([.30, .31, .34], { ro: .32 }),
  leaf: m => { const n = mx_noise_float(positionWorld.mul(2.6)).mul(.5).add(.55), n2 = mx_noise_float(positionWorld.mul(.4)).mul(.35).add(.9); plain(m, mix(vec3(.020, .062, .022), vec3(.095, .175, .045), n).mul(n2), null, .72); m.aoNode = attribute('color', 'vec4').r; },
  glass: m => rooms(m, { size: [2.7, 3.6, 5], y0: 5.6, on: .40, warm: [1, .60, .27], cool: [.42, .70, 1], gain: .80, tint: [.016, .023, .036], ro: .05, cam: cameraPosition }), shop: m => (m.aoNode = float(.3), rooms)(m, { size: [3.4, 4.4, 6], y0: .5, on: .96, warm: [1, .63, .30], cool: [1, .80, .56], gain: 1.55, tint: [.014, .018, .026], ro: .05, cam: cameraPosition }), win: win([1.1, 3.4], 1.5),
  holo, holo2, core: coreMat, strip: m => plain(m, [.02, .02, .02], SIDE([.03, .32, 2.4], [2.6, .42, .03]).mul(2.6)), strip0: m => plain(m, [.02, .02, .02], vec3(.62, .86, 1).mul(4.2)), lamp: m => plain(m, [.1, .1, .1], lampC.mul(6.5)), cool: m => plain(m, [.1, .1, .1], vec3(.55, .80, 1).mul(4.6)), heat: m => plain(m, [.05, .006, .004], vec3(1, .055, .03).mul(sin(time.mul(1.9)).mul(.45).add(.75)).mul(5)), band: m => plain(m, [.02, .02, .02], mix(vec3(.25, .72, 1), vec3(1, .45, .30), step(.66, hash(floor(positionWorld.x.add(positionWorld.z).div(40))))).mul(2.2)),
};
const GLOW = new Set(['glass', 'shop', 'win', 'holo', 'holo2', 'core', 'strip', 'strip0', 'lamp', 'cool', 'heat', 'band']);

/* 地坪：拋光深灰花崗石大板，掩體外框嵌地燈線。招牌與櫥窗的倒影由光圖往鏡頭方向拉長取樣而來 */
function plaza(map, LM, F) {
  const m = new THREE.MeshPhysicalNodeMaterial(), p = positionWorld, xz = p.xz, G = normalWorldGeometry, w1 = mx_noise_float(p.mul(vec3(.05, 0, .05))), w2 = mx_noise_float(p.mul(vec3(.35, 0, .35))), o = max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2)), inn = smoothstep(.3, 0, o), flat = smoothstep(.985, .998, G.y);
  const slabs = (sx, sz) => { const q = vec2(xz.x.div(sx).add(floor(xz.y.div(sz)).mul(.5)), xz.y.div(sz)), id = floor(q), f = fract(q), e = min(min(f.x, f.x.oneMinus()).mul(sx), min(f.y, f.y.oneMinus()).mul(sz)); return [fract(sin(dot(id, vec2(41.3, 17.9))).mul(43758.5)), smoothstep(.010, .032, e)]; }, [ha, ja] = slabs(2.4, 1.2), [hb, jb] = slabs(1.2, 1.2);
  const n = texture(tex('t_conc2_n'), xz.mul(.3)).xyz, l = luminance(texture(tex('t_conc2_c', true), xz.mul(.3)).rgb).div(.197), d0 = length(xz), near = smoothstep(4.0, 3.9, F.r), ringK = band(d0, 20.4, 23.2).add(band(d0, 0, 9.5)).min(1), lightS = max(near, ringK).mul(inn);
  let c = mix(vec3(.060, .064, .075).mul(ha.mul(.34).add(.82)).mul(mix(.35, 1, ja)), vec3(.105, .108, .120).mul(hb.mul(.20).add(.88)).mul(mix(.42, 1, jb)), lightS).mul(mix(1, l, .45)); const grid = max(band(abs(fract(p.x.div(24).add(.5)).sub(.5)).mul(24), -.1, .30), band(abs(fract(p.z.div(24).add(.5)).sub(.5)).mul(24), -.1, .30)).mul(lightS.oneMinus()).mul(inn); c = mix(c, vec3(.14, .145, .16), grid.mul(.8));
  const M = marks(map, F, { gap: [30, 31] }); c = mix(c, vec3(.45, .46, .48), M.white.mul(.7).mul(inn)); c = mix(c, SIDE([.014, .10, .46], [.56, .10, .014]), M.team.mul(.92).mul(inn)); c = c.mul(w1.mul(.16).add(1)).mul(mix(.5, 1, smoothstep(-.1, 1.1, F.r))); m.colorNode = c;
  const wet = smoothstep(-.10, .30, w1.add(w2.mul(.25))).mul(flat).mul(inn), ro = mix(.46, .27, wet).add(w2.mul(.03)).add(hb.mul(ha).mul(.06)); m.roughnessNode = clamp(ro, .06, 1); m.metalness = 0; m.specularIntensityNode = mix(.4, .6, wet); const t = n.xy.mul(2).sub(1).mul(mix(.22, .07, wet)); m.normalNode = normalize(vec3(G.x.add(t.x), G.y, G.z.sub(t.y))).transformDirection(cameraViewMatrix);
  const vd = normalize(cameraPosition.sub(p)), fr = pow(clamp(vd.y, 0, 1).oneMinus(), 3).mul(.85).add(.06), S = vec2(map.W+PADX*2, map.D+PADX*2), dir = normalize(vd.xz).negate(), far = [1.6, 3.6, 6.5, 10].map(k => texture(LM.map, xz.add(dir.mul(k)).add(t.mul(3)).div(S).add(.5)).rgb).reduce((x, y) => x.add(y)).div(4);
  const inlay = band(F.r, 1.02, 1.12, .02).mul(step(.9, F.g)).mul(inn), edge = band(F.g, .25, .37, .02).mul(step(1.2, F.r)).mul(inn), rim = band(d0, 20.55, 20.68, .02).add(band(d0, 9.2, 9.32, .02)).mul(inn).mul(step(1.2, F.r));
  m.emissiveNode = c.mul(LM.node.mul(LM.gain).add(FILL)).add(far.mul(fr).mul(mix(.30, 1.05, wet)).mul(LM.gain)).add(SIDE([.02, .26, 1.5], [1.7, .30, .02]).mul(max(inlay, edge)).mul(1.5)).add(vec3(.25, .70, 1).mul(rim).mul(2.2)); return m;
}

export async function buildCity(R, map) {
  const v = R.view('city', ENV.city), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const r = rng(77), rr = (a, b) => a+(b-a)*r(), src = [], halo = [], F = footprint(map), glare = (x, y, z, s, c, k) => halo.push([x, y, z, s, c[0]*k, c[1]*k, c[2]*k]);
  const LM = { map: null, node: null, gain: uniform(.62) }, dressed = new Map(), VC = attribute('color', 'vec4');
  const dress = mat => { const k = mat.name.slice(2); let m = dressed.get(k); if (m) return m; m = new THREE.MeshStandardNodeMaterial(); (kit[k] || kit.stone)(m); m.side = THREE.DoubleSide; dressed.set(k, m); if (!GLOW.has(k)) m.emissiveNode = m.colorNode.mul(LM.node.mul(LM.gain).add(FILL).add(lampC.mul(VC.g.mul(3.4))).add(SIDE([.05, .36, 2.2], [2.4, .46, .05]).mul(VC.b.mul(1.6)))); return m; };
  const { A, put, flush } = await placer(R, { ct_cover: 1, ct_far: 1 }, { batch: true, dress, cast: n => CAST(n) && n !== 'k_glass', small: /ct_far/ });
  const at = p => (dx, dz) => { const c = Math.cos(p.a || 0), s = Math.sin(p.a || 0); return [p.x+dx*c+dz*s, p.z-dx*s+dz*c]; };
  const L = relief(map, () => 0); covers(map, put, 'ct_cover'); retain(L, (n, M, part) => put('ct_cover', M, part), r, () => false); caps(L, put, 'ct_cover');

  for (const p of map.props) {
    const q = at(p), side = (dx, dz, y, c, R0, i) => { const [x, z] = q(dx, dz); src.push({ p: [x, p.y+y, z], c, r: R0, i }); };
    if (p.k === 'block') for (const s of [1, -1]) { for (const [len, off, ax] of [[p.w, p.d/2+1, 0], [p.d, p.w/2+1, 1]]) { const n = Math.max(1, Math.round(len/7)); for (let i = 0; i < n; i++) { const t = ((i+.5)/n-.5)*len; side(ax ? off*s : t, ax ? t : off*s, 3.2, LAMP, 15, 1.7); } } }
    else if (p.k === 'tall') { side(-2.5, -2.2, 5.2, CYAN, 18, 1.7); side(2.5, -2.2, 5.2, CYAN, 18, 1.7); side(0, 2.2, 4.4, LAMP, 15, 1.8); }
    else if (p.k === 'pillar') for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) side(dx*3, dz*3, 3.8, COOL, 14, 1.0);
    else if (p.k === 'mid') for (const s of [1, -1]) side(0, 1.7*s, 2.4, Math.abs(p.x) < 1 ? COOL : p.x < 0 ? BLU : ORG, 10, .9);
    else if (p.k === 'core') { for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) side(dx*3.8, dz*3.8, 4.6, CYAN, 30, 2.4); glare(p.x, 5, p.z, 7, CYAN, .16); }
  }

  /* 廣場邊界：矮石墩、路燈、行道樹，後面是連續的裙樓。人行道在場界外，樹與燈不佔走道 */
  const ring = (half, dep, step0, fn) => { const n = Math.round(half*2/step0), w = half*2/n; for (let i = 0; i < n; i++) fn(-half+w*(i+.5), dep, w/step0, i, n); }, O = 7.0;
  for (const [half, dep, ax] of [[W, D, 0], [D, W, 1]]) for (const s of [1, -1]) {
    const P = (t, o) => ax ? [(dep+o)*s, t] : [t, (dep+o)*s], face = Math.atan2(ax ? s : 0, ax ? 0 : s);
    ring(half+.8, 0, 6, (t, _, k) => { const [x, z] = P(t, .7); put('ct_far', T(x, 0, z, face, [k, 1, 1]), 'curb'); }); ring(half+O, 0, 12, (t, _, k, i) => { const [x, z] = P(t, O), kind = (i*2+(ax ? 1 : 0))%3; put('ct_far', T(x, 0, z, face, [k, 1, 1]), 'pod'+kind); const [a, b] = P(t, 3.6); src.push({ p: [a, 3.6, b], c: LAMP, r: 19, i: 2.2 }); });
    ring(half, 0, 12, (t, _, k, i) => { const [x, z] = P(t, 3.0); if (i%2) { put('ct_far', T(x, 0, z, face), 'post'); const [a, b] = P(t, 1.2); src.push({ p: [a, 7.8, b], c: COOL, r: 24, i: 2.0 }); glare(a, 8.4, b, 2.6, COOL, .20); } else put('ct_far', T(x, 0, z, rr(0, 6.3), rr(.95, 1.2)), 'tree'); });
    for (let i = 0; i < (ax ? 7 : 8); i++) { const t = -half-24+(half*2+48)*(i+.5)/(ax ? 7 : 8)+rr(-5, 5), o = 38+rr(0, 16), [x, z] = P(t, o); put('ct_far', T(x, -.5, z, face, [1, rr(.8, 1.15), 1]), 'tw'+((i*3+(ax ? 2 : 0)+(s > 0 ? 1 : 0))%4)); }
    for (let i = 0; i < 9; i++) { const t = -half-60+(half*2+120)*(i+.5)/9+rr(-8, 8), [x, z] = P(t, 92+rr(0, 30)); put('ct_far', T(x, -.5, z, face, [1.15, rr(1.0, 1.55), 1.15]), 'tw'+(r()*4|0), false); }
  }
  for (const sx of [1, -1]) for (const sz of [1, -1]) { for (const [a, b] of [[8, 8], [20, 8], [32, 8]]) put('ct_far', T((W+O+a-1)*sx, 0, (D+O-.0)*sz, sz > 0 ? 0 : Math.PI), 'pod'+(b+a)%3); put('ct_far', T((W+O+16)*sx, -.5, (D+O+24)*sz, sz > 0 ? 0 : Math.PI, [1, .9, 1]), 'tw1'); }
  for (let i = 0; i < 300; i++) { const a = i/300*Math.PI*2+rr(-.02, .02), d = 285+r()**.7*300, w = rr(16, 38), h = rr(40, 90)+rr(0, 1)**4*170; put('ct_far', T(Math.cos(a)*d*1.1, h/2-2, Math.sin(a)*d, 0, [w, h, rr(16, 38)]), 'slab', false); }

  /* 輕軌：高架在裙樓屋頂上，兩側各一班車對開 */
  const RY = 17.4, RZ = D+O+7; for (const s of [1, -1]) for (let i = -21; i <= 21; i++) put('ct_far', T(i*12, RY, RZ*s), 'rail', Math.abs(i) < 15);

  LM.map = lightmap(map, src, R.hi ? 1 : 2); LM.node = warm(LM.map, map, [.055, .06, .10]); v.gi = LM.gain; root.add(L.mesh(plaza(map, LM, F))); flush(root);
  for (const s of [1, -1]) for (const q of A.ct_far.train) { const m = new THREE.Mesh(q.geo, dress(q.mat)); m.frustumCulled = false; m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; m.onBeforeRender = () => { const t = performance.now()/1000; m.matrixWorld.makeTranslation((((t*24+(s > 0 ? 0 : 260))%520)-260)*s, RY+.35, RZ*s); }; root.add(m); }
  v.late = depth => {
    glows(v.fx, halo, depth);
    /* 核心上空的全息環：高於所有掩體射線會用到的高度，不擋視線 */
    for (const [R0, y, h, sp] of [[5.2, 13.2, 1.5, .25], [7.4, 15.6, .5, -.16]]) { const g = new THREE.CylinderGeometry(R0, R0, h, 96, 1, true), q = varying(attribute('position', 'vec3')), a = atan(q.z, q.x).div(Math.PI*2).add(time.mul(sp*.2)), e = q.y.div(h).add(.5), tick = step(.35, fract(a.mul(48))).mul(step(.25, e)).mul(step(e, .75)), blk = step(.45, hash(floor(a.mul(48)).mod(48))), rim = smoothstep(.10, .02, min(e, e.oneMinus())); air(v.fx, g, depth, attribute('position', 'vec3').add(vec3(0, y, 0)), vec3(.10, .55, 1).mul(tick.mul(blk).mul(.9).add(rim.mul(1.2)).add(.05)), float(0), float(.6)); }
  };
  await v.ready; return v;
}
