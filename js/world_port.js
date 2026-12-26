/* TIDEGATE 潮門港：陰天透光的全自動貨櫃碼頭。碰撞以 maps.js 為準，這裡只管畫面。北側（-z）是海。 */
import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, pow, exp, sin, step, fract, floor, dot, length, normalize, positionWorld, normalWorldGeometry, cameraPosition, cameraViewMatrix, time } from 'three/tsl';
import { ENV, T } from './world3.js';
import { grain, SIDE, NEUTRAL, clean, yard, local, wall, corners, decal, ridge, fbm, twin, rng } from './world_parts.js';

const sun = [-.52, .50, -.62], U = .58; 
ENV.port = { sun, sunCol: [5.0, 4.5, 3.8], sky: 'sky_port', skyRot: U-(Math.atan2(sun[2], sun[0])/(Math.PI*2)+.5), skyGain: [1.75, 1.85, 2.0], sat: 1.25, ibl: .74, fog: [.40, .50, .62], fogSun: [.92, .86, .76], fogD: .0013, fogH: .05, fogLow: .0006, amb: [.44, .47, .52], exp: .92, bloom: .16, satur: 1.22, contrast: 1.42 };
const HULL = [[.022, .085, .22], [.50, .52, .53], [.02, .19, .19], [.55, .13, .025], [.30, .035, .03], [.075, .095, .12]], QZ = -152, SEA = -3.4;

/* 鋪面：6 m 分倉混凝土、瀝青車道、漆線、雨後薄水 */
function deck(map, ink) {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, xz = p.xz, w1 = grain(xz, .034).r, w2 = grain(xz, .15, 3).g, w3 = grain(xz, .7, 5).b, w4 = grain(xz, 3.1, 7).r;
  const far = max(abs(p.x).sub(map.W/2+10), abs(p.z).sub(map.D/2+10)), road = clamp(max(ink.ink.b, smoothstep(0, 1, far).mul(step(map.Z(-90), p.z)).mul(step(.5, fract(p.z.div(44).add(.1))))), 0, 1);
  const cell = xz.div(6), id = floor(cell), f = fract(cell), e = min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus())).mul(6), slab = fract(sin(dot(id, vec2(41.3, 17.9))).mul(43758.5)), joint = smoothstep(.030, .055, e).oneMinus().mul(road.oneMinus());
  const ca = twin('t_conc2_c', .16, true, w2).rgb.mul(vec3(1.18, 1.17, 1.14)).mul(slab.mul(.20).add(.86)), aa = twin('stock/asph_a_c', .30, true, w2).rgb.mul(vec3(.78, .82, .88)), cn = twin('t_conc2_n', .16, false, w2).xyz, an = twin('stock/asph_a_n', .30, false, w2).xyz;
  let c = mix(ca, aa, road), n = mix(cn, an, road); c = mix(c, vec3(.03), joint.mul(.8));
  const wear = smoothstep(-.62, -.25, w4.mul(.55).add(w3.mul(.5))), k = ink.ink.mul(wear.mul(.55).add(.45)), team = min(k.r, k.g), wh = k.r.sub(team), ye = k.g.sub(team); c = mix(c, vec3(.60, .61, .60), smoothstep(.1, .9, wh)); c = mix(c, vec3(.62, .36, .025), smoothstep(.1, .9, ye)); c = mix(c, mix(vec3(...SIDE[0]), vec3(...SIDE[1]), step(0, p.x)).mul(.72).add(.02), smoothstep(.1, .9, team));
  /* 輪胎壓痕與掩體腳邊的灰 */
  c = c.mul(w1.mul(.22).add(w3.mul(.08)).add(1)).mul(ink.occ.mul(.55).oneMinus());
  const wet = smoothstep(.02, .30, w2.mul(-.75).add(w1.mul(-.55)).add(w3.mul(.12))), pool = smoothstep(.30, .36, w2.mul(-.75).add(w1.mul(-.55)).add(w3.mul(.12))); c = c.mul(mix(1, .56, wet)); c = mix(c, c.mul(.5), pool);
  m.colorNode = c; m.roughnessNode = mix(mix(mix(.92, .88, road), .62, wet), .05, pool); m.metalness = 0; m.aoNode = ink.occ.mul(.75).oneMinus();
  const t = n.xy.mul(2).sub(1).mul(mix(.9, .0, pool)).mul(mix(1, .55, wet)), rip = grain(xz.add(vec2(time.mul(.10), time.mul(.06))), 2.2).rg.mul(.010).mul(pool); m.normalNode = normalize(vec3(t.x.add(rip.x), 1, t.y.negate().add(rip.y))).transformDirection(cameraViewMatrix); return m;
}
/* 海面：三層波，遠處收掉法線細節改用粗糙度，免得閃爍 */
function sea() {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, D = length(p.sub(cameraPosition)), k = exp(D.mul(-.0065)), w = (s, v, o) => grain(vec2(p.x.add(time.mul(v)), p.z.mul(1.5).sub(time.mul(v*.45))), s, o), a = w(.09, 1.6, 0), a2 = w(.13, -1.1, 6), b = w(.31, 1.2, 9), c = w(1.3, .8, 3), nx = a.r.add(a2.g).mul(.10).add(b.r.mul(.12)).add(c.r.mul(.10).mul(k)), nz = a.g.add(a2.r).mul(.12).add(b.g.mul(.14)).add(c.g.mul(.10).mul(k));
  const foam = smoothstep(.34, .52, w(.22, .5, 80).b.add(c.b.mul(.4))).mul(.35).mul(k); m.colorNode = mix(vec3(.012, .040, .048), vec3(.55, .60, .60), foam); m.roughnessNode = mix(float(.10), float(.34), k.oneMinus()).add(foam.mul(.5)); m.metalness = 0; m.normalNode = normalize(vec3(nx, 1, nz)).transformDirection(cameraViewMatrix); return m;
}
const hills = () => { const m = new THREE.MeshStandardNodeMaterial(), N = normalWorldGeometry, n = grain(positionWorld.xz, .02).r, n2 = grain(positionWorld.xz, .11).g; m.colorNode = mix(vec3(.045, .070, .040), vec3(.17, .165, .15), smoothstep(.80, .62, N.y.add(n2.mul(.1)))).mul(n.mul(.4).add(n2.mul(.3)).add(1)); m.roughness = .95; return m; };

function paintMarks(map, r) {
  return g => {
    const { WHITE, YEL, TEAM, LANE } = g;
    /* 車道：三條東西向、四條南北向 */
    g.g.fillStyle = LANE; const K = map.K, X1 = 116*K, A = 17*K, C2 = 33*K, LN = [[0, A, X1*2, 7], [0, -A, X1*2, 7], [0, C2, X1*2, 7.4], [0, -C2, X1*2, 7.4], [0, 76.4*K, X1*2, 6], [0, -76.4*K, X1*2, 6]], CR = [-93, -55, -25, 25, 55, 93].map(v => v*K); for (const [x, z, w, d] of LN) g.rect(x, z, w, d, LANE); g.g.globalCompositeOperation = 'lighten'; for (const x of CR) g.rect(x, 0, 8, 172*K, LANE); 
    const cross = x => CR.some(c => Math.abs(c-x) < 5.2);
    for (const [, z, , d] of LN) { for (let x = -100*K; x < 100*K; x += 4) if (!cross(x+1)) g.line([[x, z], [x+2, z]], .16, WHITE); for (const s of [1, -1]) for (let i = 0; i < CR.length+1; i++) { const a = i ? CR[i-1]+4 : -104*K, b = i < CR.length ? CR[i]-4 : 104*K; g.line([[a, z+s*(d/2-.25)], [b, z+s*(d/2-.25)]], .15, WHITE); } }
    for (const x of CR) for (const [z, h] of [[0, 13], [25, 4.5], [-25, 4.5], [55, 17.5], [-55, 17.5]].map(q => q.map(v => v*K))) { for (const s of [1, -1]) g.line([[x+s*3.75, z-h], [x+s*3.75, z+h]], .15, WHITE); for (let q = -h+1; q < h-1; q += 4) g.line([[x, z+q], [x, z+q+2]], .16, WHITE); }
    for (const x of CR) for (const z of [A+4.6, -A-4.6, C2-4.6, 4.6-C2]) for (let i = 0; i < 7; i++) g.rect(x-3.1+i*1.03, z, .5, 1.3, WHITE);
    for (const s of [1, -1]) for (const x of [-78, -40, -10].map(v => v*K)) { g.arrow(x*s, (A-1.6)*s, s > 0 ? 0 : Math.PI, 1, WHITE); g.arrow(x*s, (-A-1.7)*s, s > 0 ? 0 : Math.PI, 1, WHITE); g.arrow(x*s, (C2+1.7)*s, s > 0 ? Math.PI : 0, 1, WHITE); }
    /* 掩體外框：黃線退 0.7 m，貨櫃堆附儲位編號 */
    let n = 0; for (const p of map.props) { const w = p.w || p.r*2, d = p.d || p.r*2; if (p.r) { g.ring(p.x, p.z, p.r+.9, .18, YEL); continue; } g.box(p.x, p.z, w+1.5, d+1.5, .16, YEL, p.a); if (p.k === 'stack' || p.k === 'block') { const s = p.z > 0 ? -1 : 1, a = p.a % Math.PI ? 0 : 1; if (a) g.text(`${'ABCDEFGH'[n++ % 8]}${10+n}`, p.x-w/2+1.6, p.z+s*(d/2+1.7), 1.7, YEL, s > 0 ? 0 : Math.PI); } if (p.k === 'mid') { const c = Math.cos(p.a), q = Math.sin(p.a); for (const s of [1, -1]) g.hatch(p.x+q*s*1.55, p.z+c*s*1.55, w, .7, YEL, .9, p.a); } }
    /* 信標圈、出生區 */
    map.points.forEach((p, i) => { g.ring(p.x, p.z, 11.6, .35, WHITE); g.ring(p.x, p.z, 10.9, .14, WHITE, [1.6, 1.1]); for (let k = 0; k < 4; k++) { const a = k*Math.PI/2+.785; g.text('ABC'[i], p.x+Math.cos(a)*8.9, p.z+Math.sin(a)*8.9, 2.6, WHITE, -a-Math.PI/2); } });
    map.spawns.forEach((L, t) => L.forEach(([x, z], i) => { g.box(x, z, 10, 10, .3, TEAM); g.ring(x, z, 3.2, .3, TEAM); const s = t ? -1 : 1; g.text(`${t ? 'E' : 'W'}-0${i+1}`, x+s*3.9, z, 1.7, TEAM, t ? Math.PI/2 : -Math.PI/2); for (const q of [1, -1]) g.hatch(x, z+q*5.7, 10, 1, TEAM, 1.4); }));
    for (const s of [1, -1]) { for (let i = 0; i < 3; i++) g.line([[s*(-89.6*K+i*1.1), -24*K*s], [s*(-89.6*K+i*1.1), 24*K*s]], .34, TEAM); g.text('TIDEGATE', 0, s*70.2*K, 4.2, WHITE, s > 0 ? Math.PI : 0); g.text('30', s*-55*K, s*44*K, 2.6, WHITE, s > 0 ? 0 : Math.PI); }
  };
}

export async function buildPort(R, map) {
  const v = R.view('port', ENV.port), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const r = rng(41), rr = (a, b) => a+(b-a)*r(), pick = L => L[r()*L.length|0];
  const { put, ghost, flush } = await yard(R, ['pt_cover', 'pt_blocks', 'pt_crane', 'pt_quay', 'pt_far'], clean());
  const plane = (x0, x1, z0, z1, y, mat, sh = true) => { const g = new THREE.PlaneGeometry(x1-x0, z1-z0, 1, 1).rotateX(-Math.PI/2); g.translate((x0+x1)/2, y, (z0+z1)/2); const m = new THREE.Mesh(g, mat); m.receiveShadow = sh; m.frustumCulled = false; root.add(m); return m; };

  /* 掩體 */
  const box = (M, x, y, z, a, c) => { put('cont', M(x, z, a, y), HULL[c], { sh: false }); ghost(M(x, z, a, y), 7.2, 2.95, 3.1); if (c !== 1 && r() < .7) put('logo'+c % 5, M(x, z, a, y), NEUTRAL, { sh: false }); };
  let sg = 0; for (const p of map.props) {
    const M = local(p), col = SIDE[p.i], flip = () => r() < .5 ? Math.PI : 0;
    if (p.k === 'stack') { const main = [0, 2, 3, 5][Math.abs(Math.round(p.x*7+p.z*3)) % 4]; for (let i = 0; i < p.n; i++) for (const j of [-1, 1]) for (let k = 0; k < 3; k++) box(M, (i-(p.n-1)/2)*7.2, k*2.99, j*1.62, flip(), r() < .6 ? main : pick([0, 1, 1, 2, 3, 4, 5])); corners(put, p, p.w, p.d, p.h, col); }
    else if (p.k === 'crate') { for (let k = 0; k < p.n; k++) box(M, 0, k*2.99, 0, flip(), [0, 3, 2][(p.c+k) % 3]); corners(put, p, 7.2, 3.1, p.h, col); }
    else if (p.k === 'tall') { wall(put, p, 'tallbay', 'tallend', 4, .6, col); put('sign'+(sg++ % 6), M(0, 0), col, { sh: false }); }
    else if (p.k === 'mid') wall(put, p, 'midbay', 'midend', 3, .5, col);
    else if (p.k === 'pillar') put('leg', M(0, 0), [.62, .30, .02]);
    else if (p.k === 'block') put(p.v === 3 ? 'bcore' : p.w > 5.5 ? 'bgate' : 'bsub', M(0, 0), p.v === 3 ? NEUTRAL : col);
  }
  put('gantry', T(0, 0, 0), [.62, .30, .02]);

  /* 場邊：北側矮堤看得到海，其餘三面是鋼柵 */
  const nx = Math.round((W*2+7)/6), nz = Math.round((D*2+7)/6), sx = (W*2+7)/nx/6, sz = (D*2+7)/nz/6; for (let i = 0; i < nx; i++) { const x = -W-3.5+(i+.5)*6*sx; put('bulwark', T(x, 0, -D-3.5, 0, [sx, 1, 1])); put('fence', T(x, 0, D+3.5, 0, [sx, 1, 1])); } for (const s of [1, -1]) for (let i = 0; i < nz; i++) put('fence', T(s*(W+3.5), 0, -D-3.5+(i+.5)*6*sz, Math.PI/2, [sz, 1, 1]));
  for (const [x, z] of [[-W-6, -D-6], [-60, -D-6], [0, -D-6], [60, -D-6], [W+6, -D-6], [W+6, -26], [W+6, 26], [W+6, D+6], [60, D+6], [0, D+6], [-60, D+6], [-W-6, D+6], [-W-6, 26], [-W-6, -26]].map(([x, z]) => [Math.abs(x) > W ? x : x*map.K, Math.abs(z) > D ? z : z*map.K])) put('mast', T(x, 0, z));
  if (R.hi) for (let i = -40; i < 40; i++) put('fender', T(i*6+3, 0, QZ, Math.PI), NEUTRAL, { sh: false });
  for (const z of [-90, -114].map(v => map.Z(v))) plane(-420, 420, z-.12, z+.12, .06, new THREE.MeshStandardNodeMaterial({ color: 0x55585c, metalness: .9, roughness: .3 }));
  for (const [x, c] of [[-86, 1], [8, 0], [52, 0], [98, 0]]) put('sts', T(map.X(x), 0, map.Z(-90), 0), c ? [.50, .52, .54] : [.03, .13, .34]);
  for (const [x, z, a, c] of [[-40, -98, 0, 0], [30, -104, 0, 3], [76, -99, 0, 2], [-110, -103, 0, 5], [-70, 91, 0, 3], [10, 95, Math.PI, 0], [64, 91, 0, 2], [128, -40, Math.PI/2, 0], [129, 30, Math.PI/2, 3], [-128, 44, Math.PI/2, 2], [-129, -30, Math.PI/2, 5]].map(([x, z, ...q]) => [map.X(x), map.Z(z), ...q])) { put('agv', T(x, 0, z, a), SIDE[0]); const M = local({ x, y: 1.66, z, a }); for (const s of [1, -1]) { put('cont', M(s*3.62, 0, 0, 0), HULL[r() < .5 ? c : 1], { sh: false }); ghost(M(s*3.62, 0), 7.2, 2.95, 3.1); } }

  /* 堆場：三面都是整齊的貨櫃區，龍門吊跨在上面。四鄰都比它高的箱子看不到，不擺 */
  const block = (cx, cz, a, len, hi) => { const M = local({ x: cx, y: 0, z: cz, a }); const tall = (i, j) => i < 0 || j < 0 || i >= len || j > 8 ? 0 : Math.max(1, Math.min(hi, Math.round(hi*(.55+.6*fbm(cx+i*.5, cz+j*.4, 2))))); for (let i = 0; i < len; i++) for (let j = 0; j < 9; j++) { const h = tall(i, j), low = Math.min(h-1, tall(i-1, j), tall(i+1, j), tall(i, j-1), tall(i, j+1)), c = pick([0, 0, 1, 1, 2, 3, 4, 5]); for (let k = low; k < h; k++) put('cfar', M((i-(len-1)/2)*7.5, (j-4)*3.4, 0, k*2.96), HULL[r() < .5 ? c : pick([0, 1, 2, 3, 4, 5])], { sh: cz*cz+cx*cx < 230**2 }); } for (let q = 0; q < 2; q++) put('rmg', M(rr(-.4, .4)*len*7.5, 0), [.62, .30, .02], { sh: false }); };
  /* 低畫質只留最近一排堆場 */ for (const x of [-210, -126, -42, 42, 126, 210]) for (const z of R.hi ? [122, 168] : [122]) block(x, map.Z(z), 0, 10, z > 140 ? 5 : 4); for (const s of [1, -1]) for (const z of [-86, -2, 82]) for (const o of R.hi ? [40, 86] : [40]) block(s*(W+o), z, Math.PI/2, 10, o > 60 ? 5 : 4);

  /* 船與海 */
  put('ship', T(92, SEA, QZ-21, Math.PI), [.018, .075, .17], { sh: false }); for (let i = 0; i < 9; i++) for (let j = 0; j < 10; j++) { const x0 = 92+53-i*17, h = Math.round(4+3*fbm(i*.7, 3, 2)+rr(-.7, .7)); for (let k = 0; k < h; k++) for (const s of [0, 1]) put('cfar', T(x0+(s ? 3.75 : -3.75), 11.8+k*2.96, QZ-21+(j-4.5)*3.2), HULL[pick([0, 0, 1, 2, 3, 4, 5])], NEUTRAL && { sh: false }); }
  put('ship', T(-330, SEA, -470, .35), [.26, .03, .025], { sh: false }); for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) { const M = local({ x: -330, y: SEA, z: -470, a: .35 }); for (const s of [0, 1]) put('cfar', M(-53+i*17+(s ? 3.75 : -3.75), (j-2)*6.4, 0, 15, [1, 5, 2]), HULL[pick([0, 1, 2, 3, 4, 5])], { sh: false }); }
  put('bridge', T(-300, SEA, -640, .28), NEUTRAL, { sh: false }); for (const [x, z, a, s] of [[170, -720, 0, 1.25], [470, -640, -.5, 1.2], [-640, -420, 1.0, 1.1], [-560, 330, 1.7, 1.2], [60, 640, 0, 1.3], [520, 380, .9, 1.2]]) put('city', T(x, -2, z, a, s), NEUTRAL, { sh: false }); put('tower', T(-62, 0, 282, Math.PI), NEUTRAL, { sh: false }); for (let i = 0; i < 7; i++) put('turb', T(-215-i*52, SEA, -250-i*26, .5), NEUTRAL, { sh: false });

  /* 場內散件：貼著牆的配電箱、三角錐。都在踢得過去的尺寸 */
  for (const p of map.props) if ((p.k === 'tall' || p.k === 'stack') && r() < .55) { const M = local(p), s = r() < .5 ? 1 : -1; put('cabinet', M(rr(-.3, .3)*p.w, s*(p.d/2+.28), s > 0 ? Math.PI : 0), SIDE[p.i]); }
  for (const [x, z] of [[-49, 13.6], [-51, -13.4], [-33, 13], [-20, 40], [-36, 52], [-66, -39], [-20, -58], [-74, 56]].map(([x, z]) => [x*map.K, z*map.K])) if (R.hi || Math.round(x) % 2) for (const s of [1, -1]) for (let i = 0; i < 3; i++) put('cone', T((x+i*1.5)*s, 0, (z+Math.sin(i*2)*.15)*s, 0, 1.25));

  const ink = decal(map, R.hi, 8, paintMarks(map, r)); const dk = deck(map, ink); plane(-760, 760, QZ, 760, 0, dk); plane(-900, 900, -900, QZ+.5, SEA, sea(), false);
  { const g = new THREE.PlaneGeometry(1520, 8).rotateY(Math.PI); g.translate(0, -4, QZ); const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ color: 0x4c4e4e, roughness: .9 })); root.add(m); }
  root.add(ridge(560, 1050, 14, R.hi ? 200 : 100, (x, z, t) => -8+Math.sin(Math.min(1, t*1.5)*Math.PI*.62)*(fbm(x*.0042+9, z*.0042, 5)-.22)*250, hills()));
  v.tris = flush(root); await v.ready; return v;
}
