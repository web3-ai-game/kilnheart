/* CINDER WORKS 熔煉廠夜景。碰撞以 maps.js 為準，這裡只管畫面。
   夜戰的暖光不靠點光源：把爐口、鈉燈、熔渣的照度連同遮擋算成一張俯視光圖，所有材質共用，單張貼圖就有上百盞燈。 */
import * as THREE from 'three/webgpu';
import { screenUV, perspectiveDepthToViewZ, cameraNear, cameraFar, texture, uniform, uv, attribute, vec2, vec3, vec4, float, mix, smoothstep, clamp, max, min, abs, pow, exp, dot, sin, step, fract, floor, length, normalize, luminance, positionWorld, normalWorldGeometry, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, triplanarTexture, time, varying, mx_noise_float } from 'three/tsl';
import { tex, kit, macro } from './look.js';
import { ENV, T, CAST, placer, relief, retain, caps, covers } from './world3.js';
import { clean, stripes, rooms, footprint, marks, band, revet, SIDE } from './clean.js';
import { rng, smooth } from './math.js';

const FIRE = [1, .36, .085], SODA = [1, .60, .25], FLOOD = [.62, .80, 1], BLU = [.10, .36, 1], ORG = [1, .30, .06], SOOT = [.045, .040, .036], PADX = 30, FILL = vec3(.20, .22, .29);   // FILL：背光面的底光，免得死黑

/* ---------- 俯視光圖：rgb = 照度、a = 地面高度 ---------- */
export function lightmap(map, src, cell) {
  const w = Math.ceil((map.W+PADX*2)/cell), h = Math.ceil((map.D+PADX*2)/cell), d = new Float32Array(w*h*4), X = i => (i+.5)*cell-map.W/2-PADX, Z = j => (j+.5)*cell-map.D/2-PADX;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[(j*w+i)*4+3] = map.H(X(i), Z(j));
  for (const s of src) {
    const i0 = Math.max(0, Math.floor((s.p[0]-s.r+map.W/2+PADX)/cell)), i1 = Math.min(w-1, Math.ceil((s.p[0]+s.r+map.W/2+PADX)/cell)), j0 = Math.max(0, Math.floor((s.p[2]-s.r+map.D/2+PADX)/cell)), j1 = Math.min(h-1, Math.ceil((s.p[2]+s.r+map.D/2+PADX)/cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = (j*w+i)*4, x = X(i), z = Z(j), dx = x-s.p[0], dz = z-s.p[2], y = d[k+3], dy = s.p[1]-y, D = Math.hypot(dx, dy, dz); if (D > s.r) continue;
      let q = s.i*(1-(D/s.r)**2)**2/(1+(D/(s.r*.32))**2)*(.35+.65*Math.max(0, dy)/D); if (s.n) q *= Math.max(0, (dx*s.n[0]+dz*s.n[1])/(Math.hypot(dx, dz)+.01)*.75+.25); if (q < .004 || map.ray(s.p, [x, y+.7, z]) !== null) continue;
      for (let c = 0; c < 3; c++) d[k+c] += q*s.c[c];
    }
  }
  /* 3×3 模糊把遮擋邊緣變成半影 */
  const o = new Uint16Array(d.length), H = THREE.DataUtils.toHalfFloat; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 4; c++) { const k = (j*w+i)*4+c; if (c === 3) { o[k] = H(d[k]); continue; } let a = 0, n = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) if (i+p >= 0 && i+p < w && j+q >= 0 && j+q < h) { const g = (2-Math.abs(p))*(2-Math.abs(q)); a += d[k+(q*w+p)*4]*g; n += g; } o[k] = H(a/n); }
  const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/* 在世界座標取暖光：牆面往外偏一點取樣，方向由光圖的梯度推回去；越高越暗。場外交給一層貼地煙塵光 */
export function warm(LM, map, hz = [.30, .115, .040]) {
  const p = positionWorld, n = normalWorldGeometry, S = vec2(map.W+PADX*2, map.D+PADX*2), at = o => texture(LM, p.xz.add(o).div(S).add(.5)), q = n.xz.mul(1.4), c = at(q), l = v => luminance(v.rgb), g = vec2(l(at(q.add(vec2(1.6, 0)))).sub(l(at(q.sub(vec2(1.6, 0))))), l(at(q.add(vec2(0, 1.6)))).sub(l(at(q.sub(vec2(0, 1.6))))));
  const side = dot(n.xz, g.div(length(g).add(.02))).mul(.55).add(.62), face = mix(side, float(1), smoothstep(.55, .95, n.y)).mul(mix(.55, 1, smoothstep(-.9, -.1, n.y))), up = exp(max(p.y.sub(c.a).sub(3.5), 0).mul(-.17)), inb = smoothstep(PADX, PADX*.5, max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2)));
  const haze = vec3(...hz).mul(exp(max(p.y.sub(9), 0).mul(-.055))).mul(n.y.mul(-.25).add(.75)).mul(inb.oneMinus()); return c.rgb.mul(face).mul(up).mul(inb).add(haze);
}

/* ---------- 材質 ---------- */
const plain = (m, col, e, ro = .6, me = 0) => { m.colorNode = vec3(...col); m.roughnessNode = float(ro); m.metalnessNode = float(me); if (e) m.emissiveNode = e; };
const flick = (s = 1) => mx_noise_float(vec3(positionWorld.xz.mul(.35), time.mul(1.7*s))).mul(.22).add(1);
const crust = (p, v) => { const a = mx_noise_float(vec3(p.x.mul(1.1), p.y.mul(1.1).sub(time.mul(v)), time.mul(.05))), b = mx_noise_float(vec3(p.x.mul(3.7), p.y.mul(3.1).sub(time.mul(v*1.6)), time.mul(.09))); return a.mul(.65).add(b.mul(.35)); };
const melt = k => mix(vec3(.55, .055, .006), vec3(6.2, 2.35, .50), smoothstep(-.12, .42, k)).add(vec3(4, 3, 1.4).mul(smoothstep(.40, .72, k)));
const VC = attribute('color', 'vec4'), lampC = vec3(1, .74, .44);
const steelK = (col, o = {}) => m => clean(m, { col, ro: .44, va: .55, streak: .35, dirt: [.05, .046, .044], base: .5, ...o });
/* 熔煉廠配色：石墨灰鋼板、深灰面板、琥珀色識別件。舊遠景模型的鏽色也一併換成乾淨鋼材 */
const lit = {
  shell: steelK([.215, .22, .23]), panel: steelK([.075, .085, .098]), dark: steelK([.016, .017, .019], { ro: .65 }), frame: steelK([.050, .055, .062], { me: .35, ro: .4 }), steel: steelK([.26, .265, .27], { me: .85, ro: .4 }), accent: steelK([.52, .235, .018]), pipe: steelK([.16, .20, .22], { ro: .34, me: .3 }), mark: steelK([.62, .62, .60], { streak: .1 }), grate: steelK([.06, .064, .07], { me: .6 }),
  conc: steelK([.20, .195, .19], { t: 't_conc', k: .25, ro: .82, va: .85, nor: 1.2 }), conc2: steelK([.15, .147, .145], { t: 't_conc2', k: .3, ro: .84, va: .85 }), c0: steelK([.030, .125, .12]), c1: steelK([.24, .22, .175]), c2: steelK([.21, .034, .022]), team: steelK(SIDE([.012, .075, .36], [.44, .075, .010])), hazard: m => stripes(m, [.44, .23, .015], [.015, .015, .017]),
  rust: steelK([.085, .090, .098], { me: .3 }), clad: steelK([.135, .145, .155]), skin: steelK([.085, .115, .13]), yellow: steelK([.42, .20, .02]),
  strip: m => plain(m, [.02, .02, .02], SIDE([.03, .30, 2.4], [2.6, .42, .03]).mul(2.4)), strip0: m => plain(m, [.02, .02, .02], vec3(1, .95, .85).mul(4)), glass: m => rooms(m, { size: [2.6, 2.6, 4], y0: 4.7, on: .7, warm: [1, .62, .30], cool: [1, .78, .5], gain: .8, tint: [.012, .014, .017], cam: cameraPosition }),
  /* 耐火磚：0.46 × 0.19 m 錯縫，逐塊明暗，磚縫往內凹 */
  brick: m => {
    kit(m, 't_conc2', .55, { stain: 1, tint: [.47, .325, .265], dirt: SOOT }); const u = uv().div(vec2(.46, .19)), row = floor(u.y), b = vec2(u.x.add(row.mul(.5)), u.y), id = floor(b), f = fract(b), h = fract(sin(dot(id, vec2(12.99, 78.23))).mul(43758.5)), d = min(f, f.oneMinus()).mul(vec2(.46, .19)), j = smoothstep(.004, .016, min(d.x, d.y));
    m.colorNode = m.colorNode.mul(h.mul(.75).add(.58)).mul(mix(.38, 1, j)); m.roughnessNode = mix(float(.95), m.roughnessNode, j); },
  /* 遠景廠房玻璃 */
  win: m => { const g = uv().div(vec2(.52, .62)), id = floor(g), f = fract(g), h = fract(sin(dot(id, vec2(27.17, 61.7))).mul(43758.5)), bay = mx_noise_float(positionWorld.mul(.31)).mul(.5).add(.55), e = min(min(f.x, f.x.oneMinus()).mul(.52), min(f.y, f.y.oneMinus()).mul(.62)), pane = smoothstep(.018, .030, e); plain(m, [.03, .034, .036], mix(vec3(1, .50, .17), vec3(1, .76, .46), h).mul(pane).mul(mix(.16, 1, step(.24, h))).mul(bay).mul(.85), .16); },
  furn: m => { const n = mx_noise_float(positionWorld.mul(1.3).add(vec3(0, time.mul(.5), 0))).mul(.5).add(.62); plain(m, [.02, .01, .005], mix(vec3(1.5, .20, .02), vec3(4.6, 1.75, .40), n).mul(flick())); },
  ember: m => { const n = macro(positionWorld.mul(3)); plain(m, [.03, .012, .006], mix(vec3(.55, .05, .005), vec3(3.0, .74, .10), smoothstep(.25, .85, n)).mul(flick(.6))); },
  /* 熔流：順著流道往下淌（uv.x 是流向），中央熾白、靠槽壁先結殼變暗，邊界是一條暗紅的過渡帶，不會有硬邊 */
  molten: m => { const u = /* glTF 的 v 是 1-v，翻回來中線才在 0 */ vec2(uv().x, uv().y.oneMinus()), e = smoothstep(1.38, .72, abs(u.y)), c = crust(vec2(u.y.mul(1.5), u.x.mul(-.8)), .55), k = c.add(e.mul(.42)).sub(.22); plain(m, [.022, .014, .010], melt(k).mul(mix(.10, 1, e)).mul(.95), .55); },
  heat: m => plain(m, [.05, .006, .004], vec3(1, .055, .02).mul(sin(time.mul(2.1)).mul(.45).add(.75)).mul(6)), lamp: m => plain(m, [.1, .1, .1], lampC.mul(8)), cool: m => plain(m, [.1, .1, .1], vec3(.66, .84, 1).mul(8)),
};
const GLOW = new Set(['furn', 'ember', 'molten', 'heat', 'lamp', 'cool', 'strip', 'strip0', 'glass', 'win']);

/* 地坪：拋光的深色工業混凝土，掩體外框一圈琥珀線；低處有薄薄一層水，映出爐火。場外是護坡與廠區道路 */
function floorMat(map, glow, F) {
  const m = new THREE.MeshPhysicalNodeMaterial(), p = positionWorld, xz = p.xz, G = normalWorldGeometry, w1 = mx_noise_float(p.mul(vec3(.034, 0, .034))), w2 = mx_noise_float(p.mul(vec3(.14, 0, .14))), w3 = mx_noise_float(p.mul(vec3(.62, 0, .62)));
  const two = (n, k, srgb) => mix(texture(tex(n, srgb), xz.mul(k)), texture(tex(n, srgb), vec2(xz.y.mul(-.83).add(xz.x.mul(.55)), xz.x.mul(.83).add(xz.y.mul(.55))).mul(k*.61)), smoothstep(-.18, .18, w2));
  const o = max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2)), out = smoothstep(.4, 1.4, o), bank = smoothstep(.4, 1.6, o).mul(smoothstep(21, 17, o)), deck = smoothstep(3.4, 4.2, p.y).mul(out.oneMinus()), flat = smoothstep(.985, .998, G.y);
  const cell = xz.div(5), id = floor(cell), f = fract(cell), e = min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus())).mul(5), slab = fract(sin(dot(id, vec2(41.3, 17.9))).mul(43758.5)), joint = smoothstep(.018, .05, e), near = smoothstep(4.2, 4.1, F.r);
  const cc = two('t_conc2_c', .16, true).rgb, l = luminance(cc).div(.197), a = two('t_conc2_m', .16), n = two('t_conc2_n', .16).xyz; let c = vec3(.088, .090, .095).mul(l).mul(slab.mul(.26).add(.86)).mul(mix(.34, 1, joint)); c = mix(c, vec3(.128, .128, .130).mul(l).mul(mix(.5, 1, joint)), near.mul(out.oneMinus())); c = c.mul(mix(1, .45, band(F.r, 4.0, 4.18)));
  c = mix(c, revet(p, G, vec3(.115, .115, .12).mul(l)), bank); c = mix(c, vec3(.045, .046, .05).mul(l), out.mul(bank.oneMinus()));
  const M = marks(map, F), worn = smoothstep(-.60, -.22, w3.add(w2.mul(.4))).mul(out.oneMinus()), hz = step(.5, fract(p.x.add(p.z).mul(.55))); c = mix(c, vec3(.46, .235, .02), band(F.r, 1.05, 1.27).mul(step(1.0, F.g)).mul(worn).mul(.92)); c = mix(c, mix(vec3(.02), vec3(.44, .23, .02), hz), band(F.g, .15, .75).mul(step(1.3, F.r)).mul(worn)); c = mix(c, SIDE([.014, .10, .46], [.56, .10, .014]), M.team.mul(worn).mul(.92));
  const oil = smoothstep(.22, .46, w2.mul(.7).add(w3.mul(.5))).mul(out.oneMinus()); c = c.mul(mix(vec3(1), vec3(.62, .61, .60), oil)); const damp = smoothstep(.10, .24, w2.mul(-.8).add(w1.mul(-.45)).add(w3.mul(.10))).mul(flat), puddle = smoothstep(.19, .30, w2.mul(-.8).add(w1.mul(-.45)).add(w3.mul(.10))).mul(flat).mul(out.oneMinus()).mul(mix(1, .5, deck)); c = mix(c, c.mul(.18), puddle);
  c = c.mul(w1.mul(.22).add(1)).mul(mix(.55, 1, smoothstep(-.1, 1.0, F.r))); m.colorNode = c; const wet = smoothstep(.70, .78, puddle);
  m.roughnessNode = clamp(mix(mix(a.g.mul(.78), .36, max(oil.mul(.5), damp.mul(.5))), .075, wet), .05, 1); m.specularIntensityNode = mix(max(damp.mul(.18), oil.mul(.20)).add(.24), .9, wet); m.metalness = 0; m.aoNode = mix(a.r, float(1), .4);
  const rip = vec2(mx_noise_float(vec3(xz.mul(1.6), time.mul(.5))), mx_noise_float(vec3(xz.mul(1.6).add(37), time.mul(.5)))).mul(.010), t = n.xy.mul(2).sub(1).mul(.8).mul(puddle.oneMinus()); m.normalNode = normalize(vec3(G.x.add(t.x).add(rip.x.mul(puddle)), G.y, G.z.sub(t.y).add(rip.y.mul(puddle)))).transformDirection(cameraViewMatrix);
  /* 水面沒有真的倒影：用掠射角把暖光圖往鏡頭方向拉長取樣，當成爐火在積水裡的反光 */
  const vd = normalize(cameraPosition.sub(p)), fr = pow(clamp(vd.y, 0, 1).oneMinus(), 3).mul(.85).add(.05), LM = glow.map, S = vec2(map.W+PADX*2, map.D+PADX*2), dir = normalize(vd.xz).negate(), far = [2.5, 5.5, 9.5].map(k => texture(LM, xz.add(dir.mul(k)).add(rip.mul(90)).div(S).add(.5)).rgb).reduce((x, y) => x.add(y)).div(3);
  m.emissiveNode = c.mul(glow.node.mul(glow.gain).add(FILL)).add(far.mul(fr).mul(max(puddle, damp.mul(.35)).add(.05)).mul(glow.gain).mul(.30)); return m;
}

export async function buildKiln(R, map) {
  const v = R.view('kiln', ENV.kiln), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const r = rng(131), src = [], halo = [], F = footprint(map);
  const at = p => (dx, dz) => { const c = Math.cos(p.a), s = Math.sin(p.a); return [p.x+dx*c+dz*s, p.z-dx*s+dz*c]; }, glare = (x, y, z, s, c, k = 1) => halo.push([x, y, z, s, c[0]*k, c[1]*k, c[2]*k]);
  /* 同名材質共用一份，並接上俯視光圖與頂點色裡的燈光照度 */
  const LM = { map: null, node: null, gain: uniform(1) }, dressed = new Map();
  /* wk_* 是舊模型，頂點色只有 AO，不含燈光照度 */
  const dress = (mat, n) => { const k = mat.name.slice(2), old = n.startsWith('wk_'), id = k+(old ? '@' : ''); let m = dressed.get(id); if (m) return m; m = new THREE.MeshStandardNodeMaterial(); (lit[k] || lit.conc)(m); m.side = THREE.DoubleSide; dressed.set(id, m); if (GLOW.has(k)) return m; let e = LM.node.mul(LM.gain).add(FILL); if (!old) e = e.add(lampC.mul(VC.g.mul(5.5))).add(SIDE([.05, .34, 2.2], [2.4, .46, .05]).mul(VC.b.mul(1.7))); m.emissiveNode = m.colorNode.mul(e); return m; };
  const { put, flush } = await placer(R, { kl_cover: 1, kl_over: 1, sl_far: 1, wk_props: 1, wk_sky: 1 }, { batch: true, dress, cast: CAST, small: /sl_far|wk_/ });

  /* 熔流從堤頂的出鐵口沿流道往下，收進場邊的集鐵池。流道底下的坡面先挖低，避免穿模 */
  const flows = [[W, -58*map.K], [W, 58*map.K], [18*map.K, D], [-46*map.K, D]].flatMap(([x, z]) => [[x, z], [-x, -z]]).map(([x, z]) => ({ x, z, nx: Math.abs(x) > 100 ? Math.sign(x) : 0, nz: Math.abs(x) > 100 ? 0 : Math.sign(z) })), O0 = 5.2, O1 = 19.5, Y0 = 3.0, Y1 = 13.2, line = o => Y0+(Y1-Y0)*(o-O0)/(O1-O0);
  const L = relief(map, (h, o, x, z, fbm) => { const k = smooth(9, 19, o); h = h*(1-k)+12.5*k; for (const f of flows) { const d = f.nx ? Math.abs(z-f.z) : Math.abs(x-f.x), side = f.nx ? x*f.nx > 0 : z*f.nz > 0; if (side && d < 4.2 && o < 22) h = Math.min(h, Math.max(0, line(Math.max(O0, o))-1.9)); } return h+smooth(50, 200, o)*(fbm(x*.02, z*.02)-.5)*14; }), { HV } = L;
  covers(map, put, 'kl_cover'); retain(L, (n, M, part) => put('kl_cover', M, part), r, () => false); caps(L, put, 'kl_cover');

  /* 掩體上的燈：高牆與建築頂端的洗牆燈，爐口的火光 */
  for (const p of map.props) {
    const q = at(p), M = (dx, dz, a = 0, y = 0) => { const [x, z] = q(dx, dz); return T(x, p.y+y, z, p.a+a); };
    if (p.k === 'furnace') {
      for (let i = 0; i < p.n; i++) { const X = (i-(p.n-1)/2)*5.2; put('kl_cover', M(X, 0), 'furn_mod'); for (const s of [1, -1]) { const [x, z] = q(X, s*4.3), nx = Math.sin(p.a)*s, nz = Math.cos(p.a)*s; src.push({ p: [x, p.y+2.4, z], c: FIRE, r: 17, i: 3.0, n: [nx, nz] }); const [hx, hz] = q(X, s*3.7); glare(hx, p.y+2.4, hz, 3.6, FIRE, .13); } }
      for (const s of [1, -1]) { put('kl_cover', M(s*p.n*2.6, 0, s > 0 ? 0 : Math.PI), 'furn_end'); const [x, z] = q(s*(p.n*2.6+.8), 0); src.push({ p: [x, p.y+6.4, z], c: SODA, r: 17, i: 1.6 }); }
    } else if (p.k === 'tall' || p.k === 'block') for (const s of [1, -1]) { const [x, z] = q(0, s*(p.d/2+.9)); src.push({ p: [x, p.y+Math.min(p.h-1, 6.5), z], c: p.k === 'block' ? SODA : [1, .72, .42], r: 17, i: 1.35 }); }
    else if (p.k === 'pillar') { const c = p.x < 0 ? BLU : ORG; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) src.push({ p: [p.x+dx*(p.r+.8), p.y+3.4, p.z+dz*(p.r+.8)], c, r: 11, i: .8 }); }
    else if (p.k === 'mid') for (const s of [1, -1]) { const [x, z] = q(0, s*1.7); src.push({ p: [x, p.y+3.1, z], c: p.x < 0 ? BLU : ORG, r: 9, i: .75 }); }
  }

  /* 天車：兩道軌道架在爐頂支柱上，橋跨過中央高台，吊著一包鐵水。地面上沒有多出任何柱子 */
  const top = 18.6; for (const [x, z] of [[-23, 34], [-23, -36], [23, -34], [23, 36]].map(([x, z]) => [x, z*map.K])) put('kl_over', T(x, 9, z), 'pyl'); for (const x of [-23, 23]) for (let i = 0; i < 9; i++) put('kl_over', T(x, top, -48+i*12, Math.PI/2), 'run');
  put('kl_over', T(0, top+.2, 0), 'crane'); src.push({ p: [3, 14.4, 0], c: FIRE, r: 26, i: 3.0 }); glare(3, 18, 0, 5.5, FIRE, .18); for (const x of [-16, -8, 0, 8, 16]) { src.push({ p: [x, 18.6, 2.1], c: SODA, r: 26, i: 1.3 }); glare(x, 19.3, 0, 2.8, SODA, .14); }

  /* 場邊：場界牆、路燈、堤頂管廊、投光燈塔 */
  const nearFlow = (x, z, d) => flows.some(f => Math.hypot(f.x-x, f.z-z) < d);
  for (const [half, dep, ax] of [[W+2.6, D+2.6, 0], [D+2.6, W+2.6, 1]]) for (const s of [1, -1]) { const n = Math.round(half*2/6), w = half*2/n; for (let i = 0; i < n; i++) { const t = -half+w*(i+.5), x = ax ? dep*s : t, z = ax ? t : dep*s; if (!nearFlow(x, z, 5.4)) put('kl_cover', T(x, Math.max(.4, HV(x, z)-.4), z, Math.atan2(ax ? s : 0, ax ? 0 : s), [w/6, 1, 1]), 'perim'); } }
  const post = (x, z, a) => { if (nearFlow(x, z, 7)) return; const y = HV(x, z)-.3; put('sl_far', T(x, y, z, a), 'lampost'); const nx = -Math.sin(a), nz = -Math.cos(a), X = x+nx*2.6, Z = z+nz*2.6; src.push({ p: [X, y+8.4, Z], c: SODA, r: 24, i: 2.3 }); glare(x+nx*1.9, y+8.8, z+nz*1.9, 3.2, SODA, .24); };
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) { post(map.X(-92+i*23), (D+3.8)*s, s > 0 ? 0 : Math.PI); if (i < 7) post((W+3.8)*s, map.Z(-72+i*24), s*Math.PI/2); }
  for (const s of [1, -1]) { for (let i = -13; i <= 13; i++) { const x = i*12, z = (D+27)*s; put('sl_far', T(x, HV(x, z)-.2, z), 'rack'); } for (let i = -10; i <= 10; i++) { const z = i*12, x = (W+27)*s; put('sl_far', T(x, HV(x, z)-.2, z, Math.PI/2), 'rack'); } }
  const cones = []; for (const [x, z] of [[124, -100], [124, 4], [124, 104], [0, 106], [62, 106]].map(([x, z]) => [map.X(x), map.Z(z)])) for (const s of [1, -1]) { const y = HV(x*s, z*s)-.3, l = Math.hypot(x, z), d = [-x*s/l, -z*s/l]; put('wk_props', T(x*s, y, z*s, Math.atan2(d[0], d[1])), 'flood'); src.push({ p: [(x-x/l*22)*s, y+15, (z-z/l*22)*s], c: FLOOD, r: 48, i: 1.5 }); glare(x*s+d[0]*1.3, y+17.3, z*s+d[1]*1.3, 8, FLOOD, .22); cones.push([x*s, y+17.2, z*s, ...d]); }
  const tilt = Math.atan2(Y1-Y0, O1-O0), len = Math.hypot(Y1-Y0, O1-O0); for (const f of flows) { const P = o => [f.x+f.nx*o, f.z+f.nz*o], a = Math.atan2(-f.nz, f.nx); for (let i = 0; i < 2; i++) { const t = (i+.5)/2, [x, z] = P(O0+(O1-O0)*t); put('kl_over', T(x, Y0+(Y1-Y0)*t-.4, z, a, [len/20, 1, 1], 0, tilt), 'runner'); } const [tx, tz] = P(O1+1.6), [bx, bz] = P(2.9); put('kl_over', T(tx, Y1-.6, tz, Math.atan2(f.nx, f.nz)), 'tap'); put('kl_over', T(bx, .2, bz, Math.atan2(f.nx, f.nz)), 'basin'); for (const o of [2.5, 8, 14]) { const [x, z] = P(o); src.push({ p: [x-f.nx*(o < 3 ? 3.2 : 0), line(Math.max(O0, o))+2.4, z-f.nz*(o < 3 ? 3.2 : 0)], c: FIRE, r: 22, i: 2.6 }); } const [gx, gz] = P(9); glare(gx, line(9)+1.2, gz, 9, FIRE, .10); }

  /* 遠景：四組廠區環繞，正面都朝場中央。煙從各自的煙囪口冒出來 */
  const smoke = [], vent = { bf: [[0, 49, 0, 3]], mill: [[-24, 43.5, -17, 2.6], [18, 46.5, -17, 2.6]], coke: [[-52, 57.5, -5, 3.2]], tanks: [] };
  for (const [n, x, z, s] of [['bf', 176, -22, 1], ['mill', 176, 74, .9], ['coke', 70, 160, .95], ['tanks', -36, 156, 1], ['bf', -44, -158, .95], ['mill', 52, -164, 1], ['coke', -178, -62, .9], ['bf', -172, 34, 1.05], ['tanks', 158, -138, 1.1], ['mill', -150, 140, 1], ['bf', 300, 40, 1.5], ['coke', 270, -190, 1.5], ['mill', -300, 60, 1.6], ['bf', 40, 300, 1.5], ['tanks', -230, -200, 1.4], ['bf', 120, -300, 1.6]].map(([n, x, z, s]) => [n, map.X(x), map.Z(z), s])) { const M = T(x, HV(x, z)-1.5, z, Math.atan2(-x, -z), s); put('wk_sky', M, n, false); if (Math.hypot(x, z) < 230) for (const [a, b, c, w] of vent[n]) smoke.push([...new THREE.Vector3(a, b, c).applyMatrix4(M).toArray(), w]); }

  /* 光圖要在材質編譯前備好 */
  LM.map = lightmap(map, src, R.hi ? 1 : 2); LM.node = warm(LM.map, map); v.gi = LM.gain; root.add(L.mesh(floorMat(map, LM, F))); flush(root);
  v.late = depth => { if (R.hi) plumes(v.fx, smoke, depth); beams(v.fx, cones, depth); glows(v.fx, halo, depth); };
  await v.ready; return v;
}

/* 半透明的空氣效果全部畫在 fx 場景（跟粒子同一層）：場景那層的法線與速度緩衝不能被半透明面蓋掉。
   輸出是預乘 alpha，alpha=0 就是純加光；遮擋自己跟深度圖比 */
export const card = (n, fill) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n; for (const [k, a] of Object.entries(fill)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), a.length/n)); return g; };
export const camR = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), camU = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);
export function air(fx, geo, depth, pos, rgb, a, soft) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }), P = varying(pos); m.blending = THREE.CustomBlending; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(pos, 1)); const vz = cameraViewMatrix.mul(vec4(P, 1)).z, sz = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar), k = clamp(vz.sub(sz).div(soft).add(.5), 0, 1);
  m.fragmentNode = vec4(rgb.mul(k), a.mul(k)); const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = 1; fx.add(o); return o;
}

/* 燈暈：煙塵裡的光點，貼近鏡頭就淡掉 */
export function glows(fx, H, depth) {
  const g = card(H.length, { a: H.flatMap(h => h.slice(0, 4)), b: H.flatMap(h => h.slice(4)) }), A = attribute('a', 'vec4'), Q = attribute('position', 'vec3').xy, q = varying(Q), D = length(cameraPosition.sub(A.xyz)), k = max(length(q).oneMinus(), 0);
  air(fx, g, depth, A.xyz.add(camR.mul(Q.x).add(camU.mul(Q.y)).mul(A.w)), varying(attribute('b', 'vec3')).mul(pow(k, 2.6).add(pow(k, 9).mul(1.6))).mul(varying(smoothstep(3, 14, D).mul(exp(D.mul(-.0045))))), float(0), varying(A.w).mul(.8));
}
/* 投光燈的光柱：長三角片，繞著光軸轉向鏡頭 */
export function beams(fx, C, depth) {
  const g = card(C.length, { a: C.flatMap(c => c.slice(0, 3)), b: C.flatMap(c => c.slice(3)) }), A = attribute('a', 'vec3'), B = attribute('b', 'vec2'), Q = attribute('position', 'vec3').xy, ax = normalize(vec3(B.x, -.36, B.y)), t = Q.x.mul(.5).add(.5), c = A.add(ax.mul(t.mul(52))), side = normalize(ax.cross(cameraPosition.sub(c))), pos = c.add(side.mul(Q.y.mul(t.mul(9).add(1.3))));
  const q = varying(Q), u = q.x.mul(.5).add(.5), n = mx_noise_float(varying(c).mul(.09).add(vec3(time.mul(.12), 0, 0))).mul(.4).add(.8); air(fx, g, depth, pos, vec3(.55, .74, 1).mul(pow(max(abs(q.y).oneMinus(), 0), 1.8)).mul(pow(max(u.oneMinus(), 0), 1.7)).mul(n).mul(.075), float(0), float(6));
}
/* 煙囪的煙：底部被爐火映紅，越高越冷越散 */
function plumes(fx, L, depth) {
  const g = card(L.length, { a: L.flat() }), A = attribute('a', 'vec4'), Q = attribute('position', 'vec3').xy, t = Q.y.mul(.5).add(.5), w = A.w, H = w.mul(22), ctr = A.xyz.add(vec3(t.pow(1.35).mul(H).mul(.55), t.mul(H), t.pow(1.5).mul(H).mul(.28)));
  const q = varying(Q), u = q.y.mul(.5).add(.5), sd = varying(A.x.mul(.37).add(A.z)), s = vec3(q.x.mul(u.mul(1.7).add(.5)), u.pow(.7).mul(6).sub(time.mul(.34)), sd), n = mx_noise_float(s.mul(1.15)).mul(.6).add(mx_noise_float(s.mul(3.3)).mul(.38)), rim = smoothstep(1, .55, abs(q.x)), body = smoothstep(.0, .55, n.mul(1.15).add(abs(q.x).oneMinus().mul(1.5)).sub(.34)).mul(rim), a = body.mul(smoothstep(0, .03, u)).mul(pow(max(u.oneMinus(), 0), 1.1)).mul(.80);
  air(fx, g, depth, ctr.add(camR.mul(Q.x.mul(w).mul(t.pow(.7).mul(7.5).add(1.05)))), mix(vec3(.13, .055, .028), vec3(.030, .028, .035), smoothstep(0, .16, u)).add(vec3(.035, .042, .058).mul(smoothstep(-.1, .5, n))).mul(a), a, float(3));
}
