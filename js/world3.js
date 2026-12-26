/* 把 maps.js 的邏輯地圖變成畫面：地形、擋土牆、場景物件、碎石散布、遠景。只影響視覺，碰撞一律以 maps.js 為準。 */
import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, float, mix, step, smoothstep, clamp as cl, max, min, abs, fract, floor, sin, dot, normalize, luminance, positionWorld, normalWorldGeometry, cameraViewMatrix, mx_noise_float } from 'three/tsl';
import { model, ground, shaft, tex } from './look.js';
import { rng, clamp, smooth } from './math.js';
import { clean, glow, stripes, footprint, marks, band, brine, revet, partKey, SIDE } from './clean.js';

/* 每張圖與機庫的光色。數值是線性光；skyRot 讓底圖的太陽對上平行光 */
const rotFor = (sun, u) => u - (Math.atan2(sun[2], sun[0]) / (Math.PI * 2) + .5);
const saltSun = [.62, .60, .70];
export const ENV = {
  salt: { sun: saltSun, sunCol: [8.6, 7.2, 5.4], sky: 'sky_day', skyRot: rotFor(saltSun, .60), skyGain: [1.0, 1.0, 1.02], sat: .95, ibl: .58, fog: [.40, .52, .64], fogSun: [1.05, .96, .80], fogD: .00145, fogH: .085, fogLow: .0012, amb: [.40, .44, .50], exp: .74, bloom: .16 },
};
const moon = [.45, .391, -.4];
ENV.kiln = { sun: moon, sunCol: [1.25, 1.45, 1.85], sky: 'sky_night', skyRot: rotFor(moon, .66), skyGain: [1.25, 1.25, 1.25], sat: 1, ibl: 3.0, fog: [.062, .036, .028], fogSun: [.075, .075, .095], fogD: .0042, fogH: .055, fogLow: .0050, amb: [.10, .085, .10], exp: 1.35, bloom: .34, contrast: 1.26, lift: .0 };
export const T = (x, y, z, ry = 0, s = [1, 1, 1], rx = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));

/* ---------- 各張地圖共用的搭建工具 ---------- */
/* 擺放器：載入模型、累積矩陣，flush 時每種零件出一個 InstancedMesh。dress 可以替換材質 */
export async function placer(R, names, { batch = false, dress = m => m, cast = () => true, small = /stones|rock_c|log|tyre|snag|barrel|skyline|cliff/ } = {}) {
  const A = {}, inst = new Map(); await Promise.all(Object.entries(names).map(async ([n, k]) => { A[n] = await model(n, k ? 'kit' : 'atlas'); }));
  const put = (n, M, part, sh = true) => { const key = n+'/'+(part || ''); let e = inst.get(key); if (!e) inst.set(key, e = { n, prims: part ? A[n][part] : Object.values(A[n]).flat(), m: [], sh, small: small.test(key) }); e.m.push(M); };
  /* batch：同材質的零件併成一個 BatchedMesh，逐件做視錐剔除，陰影三層級聯也各自剔除。繪製呼叫從兩百多降到二十幾 */
  const merge = root => {
    const G = new Map(); for (const e of inst.values()) for (const q of e.prims) { const mat = dress(q.mat, e.n), sh = e.sh && (R.hi || !e.small) && cast(q.mat.name), id = mat.uuid+sh+Object.keys(q.geo.attributes).sort(); let g = G.get(id); if (!g) G.set(id, g = { mat, sh, L: [], n: 0 }); g.L.push([q.geo, e.m]); g.n += e.m.length; }
    for (const g of G.values()) { const geos = new Set(g.L.map(l => l[0])); let v = 0, k = 0; for (const x of geos) { v += x.attributes.position.count; k += x.index.count; } const b = new THREE.BatchedMesh(g.n, v, k, g.mat), ids = new Map(); for (const x of geos) ids.set(x, b.addGeometry(x)); for (const [x, L] of g.L) for (const M of L) b.setMatrixAt(b.addInstance(ids.get(x)), M); b.sortObjects = false; b.frustumCulled = false; b.castShadow = g.sh; b.receiveShadow = true; b.matrixAutoUpdate = false; root.add(b); }
  };
  const flush = root => { if (batch) return merge(root); for (const e of inst.values()) for (const q of e.prims) { const m = new THREE.InstancedMesh(q.geo, dress(q.mat, e.n), e.m.length); e.m.forEach((M, i) => m.setMatrixAt(i, M)); m.instanceMatrix.needsUpdate = true; m.castShadow = e.sh && (R.hi || !e.small) && cast(q.mat.name); m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; root.add(m); } };
  return { A, put, flush };
}
/* 地形：比碰撞網格細一倍，平台頂面往外補到擋土牆；場外高度由 out(h, 出界距離, x, z, fbm) 決定 */
export function relief(map, out) {
  const W = map.W/2, D = map.D/2, mesas = map.lands.filter((a, i, L) => a.k === 0 && L.findIndex(b => b.k === 0 && b.cx === a.cx && b.cz === a.cz) === i), ramps = map.lands.filter(a => a.k === 1), loc = (a, x, z) => { const X = x-a.cx, Z = z-a.cz; return [Math.abs(X*a.c+Z*a.s), Math.abs(-X*a.s+Z*a.c)]; };
  const onRamp = (x, z, e = 0) => ramps.some(a => { const X = x-a.x, Z = z-a.z, t = X*a.dx+Z*a.dz, p = Math.abs(-X*a.dz+Z*a.dx); return t > -1-e && t < a.l+1.5 && p < a.w+e; });
  const hsh = (x, z) => { const s = Math.sin(x*127.1+z*311.7)*43758.5453; return s-Math.floor(s); }, vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = smooth(0, 1, x-i), b = smooth(0, 1, z-j); return (hsh(i, j)*(1-a)+hsh(i+1, j)*a)*(1-b)+(hsh(i, j+1)*(1-a)+hsh(i+1, j+1)*a)*b; }, fbm = (x, z) => vn(x, z)*.5+vn(x*2.1, z*2.1)*.27+vn(x*4.3, z*4.3)*.15+vn(x*8.9, z*8.9)*.08;
  const HV = (x, z) => {
    let h = map.H(x, z); for (const a of mesas) { const [u, q] = loc(a, x, z); if (u < a.hw+1.5 && q < a.hd+1.5 && !onRamp(x, z, 1)) h = Math.max(h, a.h); } for (const a of ramps) { const X = x-a.x, Z = z-a.z, t = X*a.dx+Z*a.dz, p = Math.abs(-X*a.dz+Z*a.dx); if (t > 0 && t < a.l && p < a.w+1.1) h = Math.max(h, a.h0+(a.h1-a.h0)*t/a.l); }
    const o = Math.max(Math.abs(x)-W, Math.abs(z)-D); return o > 0 ? out(h, o, x, z, fbm) : h;
  };
  const mesh = mat => {
    const axis = lim => { const a = []; let x = 0, d = .8; while (x < 640) { a.push(x); if (x > lim+8) d = Math.min(26, d*1.13); x += d; } return [...a.slice(1).reverse().map(v => -v), ...a]; }, X = axis(W), Z = axis(D), nx = X.length, nz = Z.length, P = new Float32Array(nx*nz*3), I = new Uint32Array((nx-1)*(nz-1)*6);
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++) { P[k++] = X[i]; P[k++] = HV(X[i], Z[j]) + ((hsh(X[i], Z[j])-.5)*.05); P[k++] = Z[j]; }
    for (let j = 0, k = 0; j < nz-1; j++) for (let i = 0; i < nx-1; i++) { const a = j*nx+i; I[k++] = a; I[k++] = a+nx; I[k++] = a+1; I[k++] = a+1; I[k++] = a+nx; I[k++] = a+nx+1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeVertexNormals(); const G = new THREE.Mesh(g, mat); G.receiveShadow = G.castShadow = true; G.frustumCulled = false; return G;
  };
  return { mesas, ramps, onRamp, HV, fbm, mesh };
}
/* 平台擋土牆：沿四邊鋪 4 m 模組，坡道口留空；坡道兩側跟著坡度斜放 */
export function retain({ mesas, ramps, onRamp }, put, r, rail = () => true) {
  const wallAt = (x, z, nX, nZ, h, w, tilt = 0) => { const a = Math.atan2(-nX, -nZ); put('wallkit', T(x, h, z, a, [w/4, 1, 1], 0, tilt), 'wall'); };
  for (const a of mesas) for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const ux = ax ? -a.s : a.c, uz = ax ? a.c : a.s, tx = ax ? a.c : -a.s, tz = ax ? a.s : a.c, half = ax ? a.hw : a.hd, dep = (ax ? a.hd : a.hw)+1.75, n = Math.max(1, Math.round((half*2+3.2)/4)), w = (half*2+3.2)/n;
    for (let i = 0; i < n; i++) { const t = -half-1.6+w*(i+.5), x = a.cx+ux*sg*dep+tx*t, z = a.cz+uz*sg*dep+tz*t; if (onRamp(x-ux*sg*1.2, z-uz*sg*1.2, 1.4)) continue; wallAt(x, z, ux*sg, uz*sg, a.h, w); if (r() < .72 && rail(a, x, z)) put('wallkit', T(x-ux*sg*.5, a.h+.16, z-uz*sg*.5, Math.atan2(-ux*sg, -uz*sg), [w/4, 1, 1]), 'rail'); }
  }
  for (const a of ramps) { const n = Math.round(a.l/4), w = a.l/n, sl = Math.atan2(a.h1-a.h0, a.l); for (const sg of [1, -1]) for (let i = 0; i < n; i++) { const t = w*(i+.5), h = a.h0+(a.h1-a.h0)*t/a.l, nX = -a.dz*sg, nZ = a.dx*sg, x = a.x+a.dx*t+nX*(a.w+1.15), z = a.z+a.dz*t+nZ*(a.w+1.15); const ang = Math.atan2(-nX, -nZ), lx = Math.cos(ang), lz = -Math.sin(ang); wallAt(x, z, nX, nZ, h-.02, w/Math.cos(sl), (lx*a.dx+lz*a.dz) > 0 ? sl : -sl); } }
}
/* 平台轉角與坡道頂端的收邊柱 */
export function caps({ mesas, ramps, onRamp }, put, file) {
  for (const a of mesas) for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const u = i*(a.hw+1.3), q = j*(a.hd+1.3), x = a.cx+u*a.c-q*a.s, z = a.cz+u*a.s+q*a.c; if (!onRamp(x, z, .2)) put(file, T(x, a.h, z), 'cap'); }
  for (const a of ramps) for (const sg of [1, -1]) for (const t of [a.l+.2]) put(file, T(a.x+a.dx*t-a.dz*sg*(a.w+.75), a.h0+(a.h1-a.h0)*Math.min(1, t/a.l), a.z+a.dz*t+a.dx*sg*(a.w+.75)), 'cap');
}
/* 無碰撞的小物只撒在空地上 */
export function strew(R, map, rr) {
  const W = map.W/2, D = map.D/2;
  const free = (x, z, m) => !map.obs.some(o => Math.hypot(o.x-x, o.z-z) < o.rad+m) && Math.abs(map.H(x, z)-map.H(x+1.2, z+1.2)) < .5 && map.H(x, z) > -.9;
  const scatter = (n, f, m = .4) => { if (!R.hi) n = n * .4 | 0; for (let i = 0, k = 0; i < n && k < n*6; k++) { const x = rr(-W-6, W+6), z = rr(-D-6, D+6); if (!free(x, z, m)) continue; f(x, map.H(x, z), z); i++; } };
  return { free, scatter };
}

/* 貨櫃、油桶堆、岩堆兩張圖都用；其餘交給 other(p, at) */
export function cover(map, put, r, rr, crates, other) {
  for (const p of map.props) {
    const at = (dx, dz) => { const c = Math.cos(p.a), s = Math.sin(p.a); return [p.x+dx*c+dz*s, p.z-dx*s+dz*c]; };
    if (p.k === 'crate') for (let i = 0; i < p.n; i++) put(crates[(p.c+i*2+p.i) % 3], T(p.x+rr(-.12, .12)*i, p.y+i*2.96, p.z, p.a+(r() < .5 ? Math.PI : 0)+rr(-.05, .05)*i), null);
    else if (p.k === 'barrels') { for (const [dx, dz, tip] of [[-.72, .1], [.55, .25], [-.05, -.9], [1.1, -.75], [.4, 1.55, 1]]) { const [x, z] = at(dx, dz), n = r() < .6 ? 'barrel_a' : 'barrel_b'; put(n, tip ? T(x, p.y+.5, z, r()*6, 1.65, Math.PI/2) : T(x, p.y, z, r()*6, 1.65)); } const [x, z] = at(-1.6, 1.0); put('tyre', T(x, p.y+.17, z, r()*6, 2, Math.PI/2)); }
    else if (p.k === 'rocks') { const s = p.s; put('rock_b', T(p.x, p.y-.25*s, p.z, r()*6, [1.45*s, 1.75*s, 1.25*s])); for (let i = 0; i < 4; i++) { const a = r()*6.28, [x, z] = at(Math.sin(a)*1.7*s, Math.cos(a)*1.7*s); put(i % 2 ? 'rock_a' : 'rock_c', T(x, map.H(x, z)-.2*s, z, r()*6, s*rr(.7, 1.3))); } }
    else other(p, at);
  }
}

/* 只有大塊材質投影：螺栓、燈帶、細條不進陰影圖，三層級聯省下近半的面數 */
export const CAST = n => /^k_(shell|panel|conc|conc2|frame|team|team0|c0|c1|c2|stone|glass)$/.test(n);
/* 新版掩體：每個 prop 對應 cover.py／city.py 產生的同名零件；貨櫃逐層疊 */
export function covers(map, put, file) { for (const p of map.props) if (p.k === 'crate') for (let i = 0; i < p.n; i++) put(file, T(p.x, p.y+i*3.0, p.z, p.a+(i % 2 ? Math.PI : 0)), 'crate'+(p.c+i*2+p.i) % 3); else if (p.k !== 'furnace') put(file, T(p.x, p.y, p.z, p.a), partKey(p)); }

/* SALT RIFT 配色：白漆鋼板、灰藍面板、黃色識別件；混凝土只在牆腳 */
const saltKit = {
  shell: m => clean(m, { col: [.42, .415, .39], ro: .40, va: .5, streak: .4 }), panel: m => clean(m, { col: [.105, .135, .155], ro: .42, va: .5, streak: .35 }), dark: m => clean(m, { col: [.030, .033, .037], ro: .6 }), frame: m => clean(m, { col: [.085, .094, .105], ro: .42, me: .35 }), steel: m => clean(m, { col: [.40, .41, .42], ro: .42, me: .9 }), accent: m => clean(m, { col: [.72, .41, .025], ro: .42 }), pipe: m => clean(m, { col: [.075, .20, .22], ro: .38 }),
  conc: m => clean(m, { t: 't_conc', k: .25, col: [.36, .355, .34], ro: .85, va: .8, nor: 1.2 }), conc2: m => clean(m, { t: 't_conc2', k: .3, col: [.29, .29, .285], ro: .85, va: .8 }), mark: m => clean(m, { col: [.80, .80, .78], ro: .55, streak: .1 }), grate: m => clean(m, { col: [.10, .105, .11], me: .6 }),
  c0: m => clean(m, { col: [.035, .21, .19], ro: .42 }), c1: m => clean(m, { col: [.50, .455, .36], ro: .45 }), c2: m => clean(m, { col: [.40, .055, .035], ro: .42 }), hazard: m => stripes(m),
  team: m => clean(m, { col: SIDE([.018, .115, .52], [.62, .115, .014]), ro: .40 }), strip: m => glow(m, SIDE([.03, .30, 2.4], [2.6, .42, .03]).mul(2.6)), team0: m => clean(m, { col: [.10, .11, .12], ro: .4 }), strip0: m => glow(m, vec3(1, .98, .92).mul(5)), lamp: m => glow(m, vec3(1, .93, .80).mul(4.5)), heat: m => glow(m, vec3(1, .06, .02).mul(6)),
  glass: m => { clean(m, { col: [.015, .035, .042], ro: .05, streak: .1, base: 0, va: 0, nor: .05 }); m.metalnessNode = float(.35); },
};
/* 鹽澤地坪：白色鹽殼上，每個掩體都有自己的方正混凝土基座，遠看就知道哪裡能躲 */
function saltFloor(map, F, pools) {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, xz = p.xz, G = normalWorldGeometry, W = map.W/2, D = map.D/2, w1 = mx_noise_float(p.mul(vec3(.030, 0, .030))), w2 = mx_noise_float(p.mul(vec3(.13, 0, .13))), w3 = mx_noise_float(p.mul(vec3(.6, 0, .6)));
  const two = (n, k, srgb) => mix(texture(tex(n, srgb), xz.mul(k)), texture(tex(n, srgb), vec2(xz.y.mul(-.83).add(xz.x.mul(.55)), xz.x.mul(.83).add(xz.y.mul(.55))).mul(k*.61)), smoothstep(-.18, .18, w2));
  const o = max(abs(p.x).sub(W), abs(p.z).sub(D)), out = smoothstep(.2, 1.2, o), bank = smoothstep(.2, 1.4, o).mul(smoothstep(24, 20, o)), road = smoothstep(3.2, 2.8, abs(abs(p.x).sub(W-13))).mul(step2(abs(p.z), D-6)), sl = smoothstep(.93, .985, G.y);
  /* 鹽殼：龜裂只剩淡淡的紋理，邊緣帶一點濕痕 */
  let c = two('t_mud_c', .115, true).rgb, a = two('t_mud_m', .115), n = two('t_mud_n', .115).xyz; const lum = luminance(c).div(.44); c = mix(vec3(.30, .285, .255), vec3(.53, .52, .495), cl(lum.sub(.45).mul(1.25), 0, 1)).mul(w1.mul(.22).add(w2.mul(.10)).add(1)); let ro = float(.86), nk = float(.75);
  let wet = float(0); for (const [x, z, r] of pools) wet = max(wet, smoothstep(r*.99, r*.80, xz.sub(vec2(x, z)).length().add(w2.mul(1.6)))); c = mix(c, c.mul(vec3(.50, .56, .52)), wet); ro = mix(ro, float(.35), wet.mul(.8));
  /* 基座：3 m 分倉、倒角邊、掃過的水泥面 */
  const near = max(max(smoothstep(4.25, 4.15, F.r), smoothstep(4.1, 4.0, F.g)), road).mul(out.oneMinus()), deck = step(3.0, F.b).mul(out.oneMinus()), pad = max(near, deck).mul(wet.oneMinus()), rim = max(band(F.r, 3.95, 4.15), band(F.g, 3.8, 4.0)).mul(step(3.9, min(F.r, F.g))).mul(out.oneMinus());
  const cell = xz.div(3), id = floor(cell), f = fract(cell), e = min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus())).mul(3), slab = fract(sin(dot(id, vec2(41.3, 17.9))).mul(43758.5)), joint = smoothstep(.015, .045, e), cc = two('t_conc2_c', .17, true).rgb, conc = vec3(luminance(cc)).div(.197).mul(vec3(.232, .234, .232)).mul(slab.mul(.16).add(.92)).mul(mix(.45, 1, joint)).mul(mix(1, .62, rim));
  c = mix(c, conc, pad); a = mix(a, two('t_conc2_m', .17), pad); n = mix(n, two('t_conc2_n', .17).xyz, pad); ro = mix(ro, a.g.mul(.95), pad); nk = mix(nk, float(.6), pad); c = mix(c, vec3(.62, .60, .56), pad.mul(smoothstep(.10, .55, w2.mul(.7).add(w3.mul(.5)))).mul(.35));   // 風吹進來的鹽粉
  /* 標線 */
  const M = marks(map, F), worn = smoothstep(-.62, -.25, w3.add(w2.mul(.5))).mul(out.oneMinus()).mul(sl); c = mix(c, vec3(.74, .47, .04), band(F.r, 1.05, 1.27).mul(step(1.0, F.g)).mul(pad).mul(worn).mul(.9)); c = mix(c, vec3(.88, .88, .85), M.white.mul(step(1.6, F.r)).mul(worn).mul(.0)); c = mix(c, SIDE([.02, .14, .60], [.72, .15, .02]), M.team.mul(worn).mul(.92)); c = mix(c, vec3(.80, .80, .77), band(abs(abs(p.x).sub(W-13)), 2.35, 2.55).mul(road).mul(worn).mul(.8));
  /* 牆腳接觸陰影 */
  c = c.mul(mix(.62, 1, smoothstep(-.1, 1.0, F.r)));
  /* 場外：堤坡護面、堤頂道路、鹽灘、遠山 */
  const berm = revet(p, G, vec3(luminance(cc)).div(.197).mul(vec3(.27, .27, .262))), rk = vec3(.20, .23, .27).mul(w1.mul(.3).add(1)), far = smoothstep(150, 330, o); let oc = mix(vec3(.60, .60, .585).mul(w1.mul(.25).add(1)), berm, bank); oc = mix(oc, rk, far.mul(smoothstep(.985, .94, G.y))); c = mix(c, oc, out); ro = mix(ro, float(.85), out); nk = mix(nk, float(.35), out);
  m.colorNode = c; m.roughnessNode = cl(ro, .08, 1); m.metalness = 0; m.aoNode = mix(a.r, float(1), .4); const t = n.mul(2).sub(1).mul(nk); m.normalNode = normalize(vec3(G.x.add(t.x), G.y, G.z.sub(t.y))).transformDirection(cameraViewMatrix); return m;
}
const step2 = (v, k) => smoothstep(k+.05, k-.05, v);

export async function buildSalt(R, map) {
  const v = R.view('salt', ENV.salt), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const mats = new Map(), r = rng(77), rr = (a, b) => a+(b-a)*r();
  const dress = mat => { const k = mat.name.slice(2); if (!mats.has(k)) { const m = new THREE.MeshStandardNodeMaterial(); (saltKit[k] || saltKit.conc)(m); m.side = THREE.DoubleSide; mats.set(k, m); } return mats.get(k); }, { put, flush } = await placer(R, { sl_cover: 1, sl_far: 1 }, { batch: true, dress, cast: CAST, small: /sl_far/ });
  const pools = [[0, 0, 25], [58, 34, 17], [-58, -34, 17]].map(p => p.map(v => v*map.K)), F = footprint(map);

  /* 地形：場邊是 13 m 高的鹽池堤（與碰撞一致），堤外落回鹽灘，最遠處一圈淡藍山脊 */
  const L = relief(map, (h, o, x, z, fbm) => { const dn = smooth(22, 44, o), far = smooth(170, 420, o); return h*(1-dn)-dn*.6+far*(5+Math.max(0, fbm(x*.008+3, z*.008)-.34)*95); }), { HV } = L; root.add(L.mesh(saltFloor(map, F, pools)));
  const water = brine(F); for (const [x, z, rad] of pools) { const m = new THREE.Mesh(new THREE.CircleGeometry(rad*.84, 64).rotateX(-Math.PI/2), water); m.position.set(x, -1.45, z); m.receiveShadow = true; root.add(m); }

  covers(map, put, 'sl_cover'); retain(L, (n, M, part) => put('sl_cover', M, part), r, () => false); caps(L, put, 'sl_cover');

  /* 場界牆、路燈、堤頂管廊 */
  for (const [half, dep, ax] of [[W+2.6, D+2.6, 0], [D+2.6, W+2.6, 1]]) for (const s of [1, -1]) { const n = Math.round(half*2/6), w = half*2/n; for (let i = 0; i < n; i++) { const t = -half+w*(i+.5), x = ax ? dep*s : t, z = ax ? t : dep*s; put('sl_cover', T(x, HV(x, z)-.55, z, Math.atan2(ax ? s : 0, ax ? 0 : s), [w/6, 1, 1]), 'perim'); } }
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const x = map.X(-100+i*25), z = (D+3.8)*s; put('sl_far', T(x, HV(x, z)-.3, z, s > 0 ? 0 : Math.PI), 'lampost'); if (i < 7) { const Z = map.Z(-78+i*26), X = (W+3.8)*s; put('sl_far', T(X, HV(X, Z)-.3, Z, s*Math.PI/2), 'lampost'); } }
  for (const s of [1, -1]) { for (let i = -15; i <= 15; i++) { const x = i*12, z = (D+18)*s; put('sl_far', T(x, HV(x, z)-.2, z), 'rack'); } for (let i = -11; i <= 11; i++) { const z = i*12, x = (W+18)*s; put('sl_far', T(x, HV(x, z)-.2, z, Math.PI/2), 'rack'); } }
  /* 遠景：鹽山、堆鹽機、精製廠、儲槽、風機 */
  const far = (n, x0, z0, a, s = 1, x = map.X(x0), z = map.Z(z0)) => put('sl_far', T(x, HV(x, z)-.5, z, a, s), n, false);
  for (const [x, z, a, s] of [[-40, 168, .2, 1.25], [8, 176, -.1, 1.5], [54, 170, .3, 1.15], [186, -30, 1.4, 1.35], [192, 22, 1.7, 1.1], [-40, -178, .1, 1.4], [30, -170, -.2, 1.2], [-196, 70, 1.5, 1.4], [-190, 20, 1.6, 1.1]]) far('pile', x, z, a, s);
  for (const [n, x, z, a, s] of [['stacker', -8, 150, .1, 1], ['stacker', 172, -8, -1.5, 1.05], ['stacker', 10, -150, 3.1, 1], ['plant', -190, -60, Math.PI/2, 1.15], ['plant', 120, 178, Math.PI, 1], ['plant', 196, 90, -Math.PI/2, 1.1], ['plant', -110, -186, 0, 1.1], ['tanks', -124, 160, Math.PI, 1.2], ['tanks', 100, -160, 0, 1.2], ['tanks', 176, -92, -Math.PI/2, 1.1], ['tanks', -176, 122, Math.PI/2, 1.1]]) far(n, x, z, a, s);
  for (let i = 0; i < 15; i++) { const q = i/15*6.283+.2, k = rr(300, 420); far('mast', Math.cos(q)*k*1.1, Math.sin(q)*k, .6, rr(1, 1.35)); }
  flush(root); await v.ready; return v;
}
