/* SKYHOOK 天鉤發射場：黃昏前的沙漠太空港。碰撞以 maps.js 為準，這裡只管畫面。 */
import * as THREE from 'three/webgpu';
import { vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, step, texture, fract, floor, sin, dot, normalize, positionWorld, normalWorldGeometry, cameraViewMatrix } from 'three/tsl';
import { tex } from './look.js';
import { ENV, T, relief, retain, strew } from './world3.js';
import { grain, SIDE, NEUTRAL, clean, yard, local, wall, corners, decal, ridge, fbm, crag, twin, halos, flurry, rng } from './world_parts.js';
import { smooth } from './math.js';

const sun = [-.70, .43, .56], U = .655, SAND = vec3(.50, .315, .165);
ENV.hook = { sun, sunCol: [7.6, 4.9, 2.6], sky: 'sky_hook', skyRot: U-(Math.atan2(sun[2], sun[0])/(Math.PI*2)+.5), skyGain: [1.18, 1.02, .90], sat: 1.12, ibl: .72, fog: [.38, .36, .37], fogSun: [.98, .62, .36], fogD: .00085, fogH: .055, fogLow: .0010, amb: [.30, .30, .35], exp: .64, bloom: .20, satur: 1.18, contrast: 1.30 };

/* 五個信標與出生區的標線，兩張大圖共用 */
export const zones = (map, g, col = g.WHITE) => {
  map.points.forEach((p, i) => { g.ring(p.x, p.z, 11.6, .4, col); g.ring(p.x, p.z, 10.8, .14, col, [1.6, 1.1]); for (let k = 0; k < 4; k++) { const a = k*Math.PI/2+.785; g.text('ABCDE'[i], p.x+Math.cos(a)*8.9, p.z+Math.sin(a)*8.9, 2.6, col, -a-Math.PI/2); } });
  map.spawns.forEach((L, t) => L.forEach(([x, z], i) => { g.box(x, z, 10, 10, .3, g.TEAM); g.ring(x, z, 3.2, .3, g.TEAM); const s = t ? -1 : 1; g.text(`${t ? 'E' : 'W'}-0${i+1}`, x+s*3.9, z, 1.7, g.TEAM, t ? Math.PI/2 : -Math.PI/2); for (const q of [1, -1]) g.hatch(x, z+q*5.7, 10, 1, g.TEAM, 1.4); }));
};
/* 掩體腳邊的黃框 */
export const frames = (map, g) => { for (const p of map.props) { if (p.k === 'rock') continue; if (p.r) { g.ring(p.x, p.z, p.r+.9, .18, g.YEL); continue; } g.box(p.x, p.z, p.w+1.5, p.d+1.5, .16, g.YEL, p.a); if (p.k === 'mid') { const c = Math.cos(p.a), q = Math.sin(p.a); for (const s of [1, -1]) g.hatch(p.x+q*s*1.55, p.z+c*s*1.55, p.w, .7, g.YEL, .9, p.a); } } };

/* 鋪面：大塊耐熱混凝土、瀝青車道、風吹進來的沙；發射台一圈燻黑，溝底是焦黑的導焰混凝土 */
function apron(map, ink) {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, xz = p.xz, G = normalWorldGeometry, w1 = grain(xz, .034).r, w2 = grain(xz, .15, 3).g, w3 = grain(xz, .7, 5).b, w4 = grain(xz, 3.1, 7).r, o = max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2)), out = smoothstep(-1, 5, o.add(w2.mul(5)));
  const road = ink.ink.b, cell = xz.div(8), id = floor(cell), f = fract(cell), e = min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus())).mul(8), slab = fract(sin(dot(id, vec2(41.3, 17.9))).mul(43758.5)), joint = smoothstep(.035, .065, e).oneMinus().mul(road.oneMinus());
  const ca = twin('t_conc2_c', .15, true, w2).rgb.mul(vec3(1.62, 1.50, 1.33)).mul(slab.mul(.17).add(.90)), aa = twin('stock/asph_a_c', .30, true, w2).rgb.mul(vec3(1.05, .96, .88)), cn = twin('t_conc2_n', .15, false, w2).xyz, an = twin('stock/asph_a_n', .30, false, w2).xyz, sn = twin('t_sand_n', .30, false, w2).xyz;
  let c = mix(mix(ca, aa, road), vec3(.05, .042, .035), joint.mul(.75)), n = mix(cn, an, road);
  const wear = smoothstep(-.62, -.25, w4.mul(.55).add(w3.mul(.5))), k = ink.ink.mul(wear.mul(.6).add(.4)), team = min(k.r, k.g), wh = k.r.sub(team), ye = k.g.sub(team); c = mix(c, vec3(.74, .72, .67), smoothstep(.1, .9, wh)); c = mix(c, vec3(.72, .38, .02), smoothstep(.1, .9, ye)); c = mix(c, mix(vec3(...SIDE[0]), vec3(...SIDE[1]), step(0, p.x)).mul(.78).add(.02), smoothstep(.1, .9, team));
  const R = xz.length(), burn = smoothstep(30, 9, R.add(w2.mul(12)).add(w3.mul(4))).mul(.62), pit = smoothstep(-.5, -2.2, p.y.add(w3.mul(.4))); c = c.mul(burn.oneMinus()); c = mix(c, vec3(.075, .066, .060).mul(w3.mul(.8).add(1.1)), pit.mul(o.lessThan(0).select(1, 0)));
  const sand = SAND.mul(w1.mul(.25).add(w3.mul(.10)).add(w4.mul(.04)).add(1)), drift = smoothstep(.16, .50, w2.mul(.75).add(w1.mul(.45)).add(w3.mul(.22))).mul(.80).add(ink.occ.mul(.35).mul(smoothstep(-.1, .4, w3.add(w2)))), sk = clamp(max(out, drift.mul(pit.mul(.6).oneMinus())), 0, 1); c = mix(c, sand, sk); n = mix(n, sn, sk);
  /* 風紋 */
  const rip = sin(dot(xz, vec2(1.9, .8)).add(w2.mul(7)).add(w1.mul(14))).mul(.10).mul(out), rock = smoothstep(.86, .70, G.y).mul(out); c = mix(c, vec3(.36, .185, .095).mul(w3.mul(.5).add(1)), rock); c = c.mul(ink.occ.mul(.45).oneMinus());
  m.colorNode = c; m.roughnessNode = mix(mix(float(.86), .9, road), .97, sk); m.metalness = 0; m.aoNode = ink.occ.mul(.65).oneMinus(); const t = n.xy.mul(2).sub(1).mul(.75); m.normalNode = normalize(vec3(G.x.add(t.x).add(rip), G.y, G.z.sub(t.y).add(rip.mul(.4)))).transformDirection(cameraViewMatrix); return m;
}
/* 遠方的紅岩方山：水平岩層 */
const buttes = () => { const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, N = normalWorldGeometry, n = grain(p.xz, .02).r, n2 = grain(p.xz, .11, 3).g, y = p.y.add(n.mul(26)), l1 = grain(vec2(y.mul(.021), n.mul(.2)), 1, 5).r, l2 = grain(vec2(y.mul(.09), n2.mul(.05)), 1, 9).g, rock = mix(vec3(.25, .105, .052), vec3(.50, .275, .145), clamp(l1.mul(.9).add(l2.mul(.4)).add(n2.mul(.35)).add(.45), 0, 1)); const W3 = abs(N).mul(abs(N)), st = texture(tex('t_cliff_c', true), p.zy.mul(.022)).rgb.mul(W3.x).add(texture(tex('t_cliff_c', true), p.xy.mul(.022)).rgb.mul(W3.z)).add(vec3(.2).mul(W3.y)); m.colorNode = mix(rock.mul(st.mul(2.6).add(.45)), SAND.mul(.92), smoothstep(.72, .90, N.y.add(n2.mul(.12)))).mul(n2.mul(.35).add(1)); m.roughness = .95; return m; };

const marks = map => g => {
  const { WHITE, YEL, LANE } = g, G = g.g; G.globalCompositeOperation = 'lighten';
  for (const s of [1, -1]) { g.rect(0, s*46, map.W-24, 12, LANE); g.rect(s*-128, 0, 11, map.D-20, LANE); g.rect(s*-60, 0, 10, map.D-20, LANE); g.rect(0, s*104, map.W-24, 10, LANE); } g.rect(0, 0, 240, 13, LANE); G.globalCompositeOperation = 'lighter';
  const X = [-128, -60, 60, 128]; for (const z of [0, 46, -46, 104, -104]) for (let x = -170; x < 170; x += 7) if (Math.abs(x+2) > (z ? 0 : 32) && !X.some(c => Math.abs(c-x-1.7) < 9)) g.line([[x, z], [x+3.4, z]], .24, WHITE);
  for (const x of X) for (let z = -122; z < 122; z += 7) if (![0, 46, -46, 104, -104].some(c => Math.abs(c-z-1.7) < 9)) g.line([[x, z], [x, z+3.4]], .24, WHITE);
  /* 發射台同心圓與編號 */
  for (const [r, l, c, d] of [[31, .5, YEL, []], [29.6, .16, WHITE, [2.4, 1.6]], [38, .22, WHITE, []]]) g.ring(0, 0, r, l, c, d); for (let i = 0; i < 24; i++) { const a = i*Math.PI/12; g.line([[Math.cos(a)*32, Math.sin(a)*32], [Math.cos(a)*(i % 6 ? 34 : 37), Math.sin(a)*(i % 6 ? 34 : 37)]], i % 6 ? .18 : .5, WHITE); }
  for (const s of [1, -1]) { g.text('PAD 39', s*-24.5, s*-3, 3.2, YEL, s > 0 ? -Math.PI/2 : Math.PI/2); g.text('SKYHOOK', s*-95, s*54.5, 4.6, WHITE, s > 0 ? 0 : Math.PI); g.text('07', s*-128, s*26, 5, WHITE, s > 0 ? -Math.PI/2 : Math.PI/2); for (const x of [-150, -96, -30]) g.arrow(x*s, 42.6*s, s > 0 ? 0 : Math.PI, 1.3, WHITE); }
  for (const s of [1, -1]) for (const q of [1, -1]) g.line(Array.from({ length: 10 }, (_, i) => { const a = 27+i*8.4; return [s*((a-24)*.35)+q*13.4, a*s]; }), .55, YEL, [1.4, .9]);
  frames(map, g); zones(map, g);
};

export async function buildHook(R, map) {
  const v = R.view('hook', ENV.hook), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const r = rng(39), rr = (a, b) => a+(b-a)*r(), halo = [];
  const { put, ghost, flush } = await yard(R, ['pt_cover', 'pt_quay', 'sn_field', 'sn_far', 'hk_pad', 'hk_blocks', 'hk_field', 'hk_far'], clean({ panel: [.60, .56, .50], trim: [.070, .085, .11], conc: [.44, .40, .34], hiv: [[.86, .34, .015], [.60, .60, .58]], win: [[1, .72, .40], .7], lamp: [1, .86, .62], lampK: 6, stripK: 5, calm: true, }));
  const put2 = (n, M, part) => put(part === 'wall' ? 'sn_ret' : 'sn_rail', M, SIDE[M.elements[12] < 0 ? 0 : 1]);

  /* 場外：防爆土堤（與碰撞同高），堤外沙丘 */
  const F = relief(map, (h, o, x, z, f) => { const k = smooth(16, 44, o); return h*(1-k)+k*(1.5+f(x*.011, z*.011)*5)+smooth(40, 240, o)*(f(x*.0065+5, z*.0065)-.36)*46+smooth(1, 10, o)*(1-k)*(f(x*.06, z*.06)-.45)*4; }), { HV } = F; retain(F, put2, r);

  /* 掩體 */
  const CT = [[.52, .50, .46], [.56, .20, .03], [.05, .13, .24]]; let sg = 0;
  for (const p of map.props) {
    const M = local(p), col = SIDE[p.i];
    if (p.k === 'crate') { for (let k = 0; k < p.n; k++) { const a = r() < .5 ? Math.PI : 0; put('cont', M(0, 0, a, k*2.99), CT[(p.c+k) % 3], { sh: false }); ghost(M(0, 0, a, k*2.99), 7.2, 2.95, 3.1); } corners(put, p, 7.2, 3.1, p.h, col); }
    else if (p.k === 'tall') { wall(put, p, 'tallbay', 'tallend', 4, .6, col); if (p.w > 9) put('sign'+(sg++ % 6), M(0, 0), col, { sh: false }); }
    else if (p.k === 'mid') wall(put, p, 'midbay', 'midend', 3, .5, col);
    else if (p.k === 'stage') put('stage', M(0, 0), col);
    else if (p.k === 'pillar') put(p.r > 4 ? 'rocket' : 'tank', M(0, 0), p.r > 4 ? [.95, .42, .06] : col);
    else if (p.k === 'block') { if (p.v === 9) put('tower', T(p.x, p.y, p.z, p.z > 0 ? 0 : Math.PI), NEUTRAL); else put(['ops', 'hangar', 'pump'][p.v], M(0, 0), col); }
  }
  for (const [y, s, k] of [[62, 9, .5], [47, 6, .4], [28, 6, .35]]) for (const z of [20, -20]) halo.push([0, y, z*(y > 50 ? 1 : .55), s, 1*k, .35*k, .12*k]);

  /* 場邊：混凝土矮堤、低溫管廊、照明塔 */
  const nx = Math.round((W*2+7)/6), nz = Math.round((D*2+7)/6), sx = (W*2+7)/nx/6, sz = (D*2+7)/nz/6; for (const s of [1, -1]) { for (let i = 0; i < nx; i++) { const x = -W-3.5+(i+.5)*6*sx, z = s*(D+2.4); put('bulwark', T(x, HV(x, z)-.3, z, 0, [sx, 1, 1])); } for (let i = 0; i < nz; i++) { const z = -D-3.5+(i+.5)*6*sz, x = s*(W+2.4); put('bulwark', T(x, HV(x, z)-.3, z, Math.PI/2, [sz, 1, 1])); } }
  for (const s of [1, -1]) { for (let i = -16; i <= 16; i++) { const x = i*12, z = s*(D+16); put('pipes', T(x, HV(x, z)-.2, z)); } for (let i = -11; i <= 11; i++) { const z = i*12, x = s*(W+16); put('pipes', T(x, HV(x, z)-.2, z, Math.PI/2)); } }
  for (const s of [1, -1]) { for (const x of [-150, -90, -30, 30, 90, 150]) { const z = s*(D+7); put('light', T(x, HV(x, z)-.5, z, s > 0 ? 0 : Math.PI)); halo.push([x, HV(x, z)+20, z-s*1, 5, .55, .42, .26]); } for (const z of [-75, 0, 75]) { const x = s*(W+7); put('light', T(x, HV(x, z)-.5, z, s*Math.PI/2)); halo.push([x-s, HV(x, z)+20, z, 5, .55, .42, .26]); } }
  /* 四支避雷塔圍住發射台，場外一圈再六支 */
  for (const [x, z] of [[W+34, D+30], [-W-34, D+30], [W+34, -D-30], [-W-34, -D-30], [60, D+44], [-60, -D-44]]) { put('lps', T(x, HV(x, z)-.5, z, r()*2)); halo.push([x, HV(x, z)+62, z, 7, .9, .12, .04]); }

  /* 遠景：總裝大樓、第二發射台、球槽、履帶運輸車、碟形天線 */
  const far = (n, x, z, a, s = 1, dy = -.6) => put(n, T(x, HV(x, z)+dy, z, a, s), NEUTRAL, { sh: Math.hypot(x, z) < 330 });
  far('vab', -150, 340, Math.PI*.96, 1.05, -3); far('vab', 330, -270, .75, .9, -3); far('pad2', 260, 235, .4, 1.15, -2); far('pad2', -330, -210, 2.2, 1.1, -2); far('pad2', 60, -350, .2, 1.2, -2);
  for (const [x, z] of [[-110, -178], [-84, -186], [-136, -190], [226, 60], [234, 90], [120, 182]]) far('ball', x, z, r()*6, rr(.9, 1.1), -1.4); far('crawler', 60, 196, .25, 1.1); far('crawler', -236, 70, 1.3, 1.05); for (const [x, z, a] of [[-226, -40, 1.2], [-232, -84, 1.5], [10, 176, 3.1], [166, -182, -.4]]) far('dish', x, z, a, 1.4);
  for (const [x, z, a] of [[-60, 172, .1], [-80, 176, -.2], [214, -40, 1.5], [214, -20, 1.6], [-206, 120, 1.4], [40, -172, 0], [60, -174, .1]]) far('truck', x, z, a, 1.1, -.1);
  /* 場內散件 */
  for (const p of map.props) if (p.k === 'tall' && r() < .55) { const M = local(p), s = r() < .5 ? 1 : -1; put('cabinet', M(rr(-.3, .3)*p.w, s*(p.d/2+.28), s > 0 ? Math.PI : 0), SIDE[p.i]); }
  const { scatter } = strew(R, map, rr); for (let i = 0; i < 12; i++) scatter(1, (x, y, z) => { for (let k = 0; k < 3; k++) put('cone', T(x+k*1.4, map.H(x+k*1.4, z), z, 0, 1.25)); }, 5);

  const ink = decal(map, R.hi, 8, marks(map)); root.add(F.mesh(apron(map, ink)));
  root.add(ridge(440, 1250, 40, R.hi ? 420 : 150, (x, z, t) => { const n = crag(x*.0026+7, z*.0026+3, 4), top = smooth(.60, .74, n); return 3+smooth(0, .25, t)*(top*(80+fbm(x*.004, z*.004, 3)*75)+smooth(.35, .62, n)*30); }, buttes()));
  v.tris = flush(root); v.late = depth => { halos(v.fx, halo, depth); flurry(v.fx, R.hi ? 700 : 240, [60, 24, 60], [5.2, .25, -2.2], [.85, .58, .34], depth); }; await v.ready; return v;
}
