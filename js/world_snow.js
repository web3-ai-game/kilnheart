/* FROSTLINE 霜線基地：極地暮光、冰下壕溝、暖燈研究站。碰撞以 maps.js 為準，這裡只管畫面。 */
import * as THREE from 'three/webgpu';
import { attribute, uv, vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, pow, sin, step, fract, floor, dot, length, normalize, positionWorld, normalWorldGeometry, cameraPosition, cameraViewMatrix, time, mx_noise_float } from 'three/tsl';
import { ENV, T, relief, retain, strew } from './world3.js';
import { grain, skin, high, SIDE, NEUTRAL, clean, yard, local, wall, corners, decal, ridge, fbm, crag, twin, pools, halos, flurry, rng } from './world_parts.js';
import { smooth } from './math.js';

const sun = [.42, .235, -.86], U = .66, SNOW = vec3(.74, .81, .90), WARM = [1, .52, .20], GLOW = [[.06, .34, 1], [1, .27, .04]], WIND = [.92, .39];
ENV.snow = { sun, sunCol: [4.3, 2.55, 1.55], sky: 'sky_polar', skyRot: U-(Math.atan2(sun[2], sun[0])/(Math.PI*2)+.5), skyGain: [.95, .98, 1.06], sat: 1.12, ibl: .66, fog: [.23, .30, .43], fogSun: [.72, .43, .31], fogD: .0022, fogH: .06, fogLow: .0022, amb: [.26, .31, .42], exp: .92, bloom: .26, satur: 1.25, contrast: 1.42 };

/* 積雪覆蓋層：朝上的面、牆腳、迎風面；再加上暖光圖 */
const cover = L => o => {
  const N = normalWorldGeometry, q = skin(), n = grain(q, 1.1, 11).b.mul(.55).add(grain(q, 4.3, 13).r.mul(.28)), wl = abs(N.y).oneMinus(), top = smoothstep(.52, .80, N.y.add(n.mul(.45))), foot = smoothstep(.75, .15, high().add(n.mul(1.1))).mul(wl), rime = smoothstep(.62, .95, dot(N.xz, vec2(...WIND).negate()).add(n.mul(.5))).mul(.20), k = clamp(max(max(top, foot.mul(.85)), rime), 0, 1);
  o.c = mix(o.c, SNOW.mul(o.ao.mul(.6).add(.4)), k); o.ro = mix(o.ro, float(.92), k); o.me = mix(o.me, float(0), k); const g = o.c.mul(L.node); o.em = o.em ? o.em.add(g) : g;
};
const snowMat = L => m => { const ao = attribute('color', 'vec4').r, n = grain(positionWorld.xz, 2.6).r.mul(.05); m.colorNode = mix(vec3(.30, .45, .72), SNOW, smoothstep(.1, 1, ao)).mul(n.add(1)); m.roughnessNode = float(.93); m.metalness = 0; m.aoNode = ao; m.emissiveNode = m.colorNode.mul(L.node); };
/* 冰：深藍本體、內部白色裂隙、霧面與亮面交錯；邊緣透出冷光當作散射 */
const iceCol = q => { const w = grain(q, .5, 3), n = w.g.mul(.5).add(.5), k = q.add(w.rb.mul(.7)), F = grain(k, .21, 2).a, F2 = grain(k, .62, 7).a, cr = min(F, F2.mul(1.5).add(n.oneMinus().mul(.12))); return [mix(vec3(.070, .180, .270), vec3(.23, .42, .53), n), smoothstep(.035, .0, cr).mul(.9).add(smoothstep(.22, .0, cr).mul(.18)), n]; };
const iceMat = (L, w = 1) => m => { const p = positionWorld, N = normalWorldGeometry, q = skin(), [c, cr, n] = iceCol(q), ao = attribute('color', 'vec4').r, top = smoothstep(.45, .8, N.y.add(grain(q, .9, 4).r.mul(.5))).mul(w), fr = pow(clamp(dot(N, normalize(cameraPosition.sub(p))), 0, 1).oneMinus(), 2.5), frost = smoothstep(.05, .5, grain(q, 1.9, 5).b).mul(.55); let k = mix(c, vec3(.62, .78, .88), clamp(cr.mul(.6).add(frost), 0, 1)); k = mix(k, SNOW, top); m.colorNode = k.mul(ao.mul(.6).add(.4)); m.roughnessNode = mix(mix(.10, .55, frost), .92, top); m.metalness = 0; m.aoNode = ao; m.emissiveNode = vec3(.02, .085, .13).mul(n.add(.35)).mul(top.oneMinus()).mul(fr.add(.5)).add(k.mul(L.node)); };

/* 雪地：風蝕雪稜、壓實的車道、清出來的鋪面、溝底藍冰 */
function field(map, ink, L) {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, xz = p.xz, G = normalWorldGeometry, u = vec2(xz.x.mul(WIND[0]).add(xz.y.mul(WIND[1])), xz.y.mul(WIND[0]).sub(xz.x.mul(WIND[1]))), w1 = grain(xz, .04).r, w2 = grain(xz, .16, 3).g, w3 = grain(xz, .75, 5).b, w4 = grain(xz, 3.1, 7).r, D = length(p.sub(cameraPosition)), nearK = smoothstep(70, 20, D);
  const inb = smoothstep(3, -1, max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2))), pad = smoothstep(.62, .82, ink.ink.b.add(w3.mul(.10)).add(w4.mul(.05))), way = smoothstep(.12, .42, ink.ink.b.add(w3.mul(.12))).mul(pad.oneMinus()), trench = smoothstep(-.35, -1.5, p.y.add(w3.mul(.35)).add(w2.mul(.3))).mul(inb), ice = trench.mul(smoothstep(.32, .10, w2.add(w3.mul(.4)).add(w4.mul(.14)))), rut = ink.ink.r.mul(way.mul(.8).add(.2));
  /* 雪稜的高度場：順風拉長，三點差分取法線 */
  const h = q => grain(q, [.16, .62]).r.mul(.62).add(grain(q, [.55, 1.9], 3).g.mul(.20)), e = .22, h0 = h(u), hx = h(u.add(vec2(e, 0))).sub(h0).div(e), hy = h(u.add(vec2(0, e))).sub(h0).div(e), sl = vec2(hx.mul(WIND[0]).sub(hy.mul(WIND[1])), hx.mul(WIND[1]).add(hy.mul(WIND[0]))).mul(mix(.42, .10, max(way, pad)));
  const cg = twin('t_conc2_c', .17, true, w2).rgb.mul(vec3(.74, .90, 1.10)), cn = twin('t_conc2_n', .17, false, w2).xyz.mul(2).sub(1), sn = twin('t_sand_n', .42, false, w2).xyz.mul(2).sub(1), cell = xz.div(5), f = fract(cell), joint = smoothstep(.05, .02, min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus())).mul(5));
  let c = SNOW.mul(w1.mul(.08).add(h0.mul(.14)).add(w4.mul(.02)).add(.98)); c = mix(c, vec3(.52, .60, .70).mul(w3.mul(.12).add(1)), way.mul(.75)); c = mix(c, vec3(.33, .41, .52), rut.mul(.65));
  const dust = smoothstep(-.05, .42, w2.mul(.7).add(w3.mul(.5)).add(w4.mul(.15))).mul(.85), padC = mix(cg.mul(joint.mul(-.6).add(1)), SNOW.mul(.94), dust); c = mix(c, padC, pad);
  const team = min(ink.ink.r, ink.ink.g), line = ink.ink.g.sub(team).mul(smoothstep(-.7, -.1, w4.add(w3.mul(.4))).mul(.6).add(.4)); c = mix(c, vec3(.80, .24, .015), smoothstep(.15, .85, line)); c = mix(c, mix(vec3(...SIDE[0]), vec3(...SIDE[1]), step(0, p.x)).mul(.8), smoothstep(.15, .85, team).mul(w4.mul(.3).add(.85)));
  const [ic, cr, n] = iceCol(xz), icy = mix(ic, vec3(.58, .76, .88), clamp(cr.mul(.7).add(smoothstep(.1, .6, w4.add(w3)).mul(.35)), 0, 1)); c = mix(c, icy, ice); c = c.mul(ink.occ.mul(.30).oneMinus());
  const steep = smoothstep(.80, .60, G.y).mul(inb.oneMinus()); c = mix(c, icy.mul(.9), steep.mul(.6));
  /* 近處的雪晶閃光 */
  const s = floor(xz.mul(26)), rnd = fract(sin(dot(s, vec2(12.99, 78.23))).mul(43758.5)), spark = step(.9972, rnd).mul(smoothstep(26, 6, D)).mul(max(ice, pad).oneMinus());
  m.colorNode = c; m.roughnessNode = mix(mix(mix(.90, .62, way.mul(.6)), .80, pad), .13, ice); m.metalness = 0; m.aoNode = ink.occ.mul(.6).oneMinus(); m.emissiveNode = c.mul(L.node).add(vec3(.02, .09, .14).mul(ice).mul(n.add(.3))).add(vec3(.9, .95, 1).mul(spark).mul(.55));
  const t = mix(sn.xy.mul(.55), cn.xy.mul(.8), pad).mul(nearK.mul(.8).add(.2)).mul(ice.oneMinus()).add(rut.mul(w4).mul(.4)); m.normalNode = normalize(vec3(G.x.sub(sl.x.mul(ice.mul(.8).oneMinus())).add(t.x), G.y, G.z.sub(sl.y.mul(ice.mul(.8).oneMinus())).sub(t.y))).transformDirection(cameraViewMatrix); return m;
}
const peaks = () => { const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, N = normalWorldGeometry, n = grain(p.xz, .03).r, n2 = grain(p.xz, .14, 3).g, rock = smoothstep(.74, .56, N.y.add(n.mul(.16)).add(n2.mul(.16))); m.colorNode = mix(SNOW, vec3(.085, .095, .125).mul(n2.mul(.8).add(1)), rock); m.roughness = .95; return m; };

/* 極光：沿著高空平面拉出的光幕，綠到紫 */
function aurora() {
  const d = normalize(normalWorldGeometry), q = d.xz.div(max(d.y, .02).add(.16)), warp = vec2(mx_noise_float(vec3(q.mul(.55), time.mul(.02))), mx_noise_float(vec3(q.mul(.55).add(9), time.mul(.02)))), a = q.add(warp.mul(.9)), band = (s, o) => pow(clamp(abs(mx_noise_float(vec3(a.x.mul(.35).add(o), a.y.mul(s), time.mul(.012)))).mul(5).oneMinus(), 0, 1), 1.6), ray = mx_noise_float(vec3(a.x.mul(7), a.y.mul(1.1), time.mul(.12))).mul(.35).add(.75), k = band(.75, 0).add(band(1.1, 17).mul(.55)).mul(ray), el = smoothstep(.10, .30, d.y).mul(smoothstep(.98, .55, d.y)), away = smoothstep(.75, -.5, dot(normalize(d.xz.add(.0001)), normalize(vec2(sun[0], sun[2]))));
  return mix(vec3(.05, .62, .36), vec3(.28, .16, .62), smoothstep(.28, .72, d.y.add(k.mul(-.1)))).mul(k).mul(el).mul(away).mul(.62);
}

/* 折線改成平滑曲線，車轍才不會有折角 */
const curve = L => { const P = [L[0], ...L, L[L.length-1]], o = []; for (let i = 1; i < P.length-2; i++) for (let k = 0; k < 10; k++) { const t = k/10, [a, b, c, d] = P.slice(i-1, i+3); o.push([0, 1].map(j => .5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t*t*t))); } return [...o, L[L.length-1]]; };
const marks = map => g => {
  const { WHITE, YEL, TEAM, LANE } = g, G = g.g, way = (pts, w) => { G.lineCap = G.lineJoin = 'round'; G.globalCompositeOperation = 'lighten'; pts = curve(pts); g.line(pts, w, '#000080'); for (const o of [-2.2, -1.1, 1.1, 2.2]) { const q = pts.map(([x, z], i) => { const [a, b] = [pts[Math.max(0, i-1)], pts[Math.min(pts.length-1, i+1)]], dx = b[0]-a[0], dz = b[1]-a[1], l = Math.hypot(dx, dz); return [x-dz/l*o, z+dx/l*o]; }); g.line(q, .62, WHITE, [.34, .20]); } G.lineCap = 'butt'; };
  for (const s of [1, -1]) { const P = L => L.map(([x, z]) => [x*s*map.K, z*s*map.K]); way(P([[-103, 0], [-94, 22], [-74, 30], [-44, 32], [-20, 30], [4, 34], [30, 27], [50, 30]]), 9); way(P([[-103, 0], [-94, -24], [-72, -34], [-50, -36], [-28, -28], [-4, -26], [24, -29]]), 8); way(P([[-94, -24], [-92, -50], [-74, -66], [-56, -74]]), 8); way(P([[-74, 30], [-78, 52], [-64, 72], [-30, 76], [-8, 74]]), 8); way(P([[-44, 32], [-30, 50], [-28, 72]]), 7); }
  G.globalCompositeOperation = 'lighten'; for (const p of map.props) if (p.k === 'block' && (p.x || p.z)) { G.save(); G.translate(p.x, p.z); G.rotate(-p.a); G.fillStyle = LANE; G.fillRect(-p.w/2-3.4, -p.d/2-3.4, p.w+6.8, p.d+6.8); G.restore(); }
  map.points.forEach((p, i) => { if (map.H(p.x, p.z) < -1) return; G.fillStyle = LANE; G.beginPath(); G.arc(p.x, p.z, 12.6, 0, 7); G.fill(); G.globalCompositeOperation = 'lighter'; g.ring(p.x, p.z, 11.4, .5, YEL); g.ring(p.x, p.z, 10.4, .16, YEL, [1.6, 1.1]); for (let k = 0; k < 4; k++) { const a = k*Math.PI/2+.785; g.text('ABC'[i], p.x+Math.cos(a)*8.5, p.z+Math.sin(a)*8.5, 2.6, YEL, -a-Math.PI/2); } G.globalCompositeOperation = 'lighten'; });
  map.spawns.forEach((L, t) => { g.rect(L[0][0], 0, 13, 42*map.K, LANE); G.globalCompositeOperation = 'lighter'; L.forEach(([x, z], i) => { g.box(x, z, 10, 10, .35, TEAM); g.ring(x, z, 3.2, .35, TEAM); g.text(`${t ? 'E' : 'W'}${i+1}`, x+(t ? -3.9 : 3.9), z, 1.8, TEAM, t ? Math.PI/2 : -Math.PI/2); }); G.globalCompositeOperation = 'lighten'; }); G.globalCompositeOperation = 'lighter';
  for (const p of map.props) if (p.k === 'block' && (p.v === 2 || p.v === 4)) for (const q of [1, -1]) { const c = Math.cos(p.a), s = Math.sin(p.a), o = q*(p.d/2+1.7); g.hatch(p.x+o*s, p.z+o*c, p.v === 2 ? 5 : 12.4, 2.2, YEL, 1.5, p.a); }
};

export async function buildSnow(R, map) {
  const v = R.view('snow', ENV.snow), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const r = rng(63), rr = (a, b) => a+(b-a)*r(), L = { node: null }, over = cover(L), src = [], halo = [];
  const base = clean({ after: over, calm: true, panel: [.66, .69, .72], trim: [.045, .070, .105], conc: [.26, .28, .31], hiv: [[.88, .25, .015], [.62, .66, .70]], win: [[1, .60, .24], 2.3], lamp: [1, .74, .44], lampK: 8, stripK: 6 });
  const { put, ghost, flush } = await yard(R, ['pt_cover', 'pt_quay', 'pt_far', 'sn_cover', 'sn_blocks', 'sn_field', 'sn_far'], { ...base, snow: snowMat(L), ice: iceMat(L), mark: m => { m.colorNode = vec3(.022, .045, .085); m.roughness = .5; m.metalness = 0; }, fabric: m => { base.panel(m); m.colorNode = mix(m.colorNode, vec3(.80, .40, .14), .35); m.emissiveNode = m.emissiveNode.add(vec3(1, .42, .13).mul(smoothstep(9, 0, high()).mul(.32).add(.10))); } });
  const light = (x, y, z, c, rad, i) => src.push({ p: [x, y, z], c, r: rad, i }), glare = (x, y, z, s, c, k) => halo.push([x, y, z, s, c[0]*k, c[1]*k, c[2]*k]), put2 = (n, M, part) => { const x = M.elements[12]; put(part === 'wall' ? 'sn_ret' : 'sn_rail', M, SIDE[x < 0 ? 0 : 1]); };

  /* 地形：場外雪坡與碰撞同高，坡頂是基地外圍的雪原，再往外是山 */
  const F = relief(map, (h, o, x, z, f) => { const k = smooth(11, 24, o); h = h*(1-k)+12*k; return h+smooth(1, 12, o)*(f(x*.055, z*.055)-.46)*6.5+smooth(1.5, 7, o)*(1-smooth(12, 24, o))*(f(x*.21+3, z*.21)-.45)*3.2+smooth(50, 260, o)*(f(x*.012, z*.012)-.4)*34; }), { HV } = F; retain(F, put2, r);

  /* 掩體。壕溝裡的牆整段平放，腳下用基座補到地面 */
  for (const p of map.props) {
    const M = local(p), col = SIDE[p.i], gl = GLOW[p.i], w = p.w || p.r*2, d = p.d || p.r*2, at = (dx, dz) => { const c = Math.cos(p.a), s = Math.sin(p.a); return [p.x+dx*c+dz*s, p.z-dx*s+dz*c]; };
    let lo = 9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) lo = Math.min(lo, map.H(...at(a*w/2, b*d/2))); if (lo < p.y-.12 && !p.r) put('skirt', M(0, 0, 0, lo-p.y-.3, [w-.06, p.y-lo+.42, d-.06]), NEUTRAL);
    if (p.k === 'tall') { wall(put, p, 'sn_tallbay', 'sn_tallend', 4, .6, col); for (const s of [1, -1]) { const [x, z] = at(s*(w/2+1), 0); light(x, p.y+3, z, gl, 10, 1.5); } }
    else if (p.k === 'mid') { wall(put, p, 'sn_midbay', 'sn_midend', 3, .5, col); for (const s of [1, -1]) { const [x, z] = at(s*(w/2+.9), 0); light(x, p.y+2.2, z, gl, 7, .9); } }
    else if (p.k === 'crate') { for (let k = 0; k < p.n; k++) { const a = r() < .5 ? Math.PI : 0; put('cont', M(0, 0, a, k*2.99), [[.42, .06, .02], [.03, .12, .26], [.46, .48, .50]][(p.c+k) % 3], { sh: false }); ghost(M(0, 0, a, k*2.99), 7.2, 2.95, 3.1); } put('capc', M(0, 0, 0, (p.n-1)*2.99)); corners(put, p, 7.2, 3.1, p.h, col); for (const s of [1, -1]) { const [x, z] = at(s*4.6, 0); light(x, p.y+2.6, z, gl, 7, .9); } }
    else if (p.k === 'pillar') { put('sn_silo', M(0, 0, r()*6, 0, [p.r/3, p.h/12, p.r/3]), col); for (let i = 0; i < 4; i++) { const a = i*Math.PI/2+.4; light(p.x+Math.cos(a)*(p.r+.8), p.y+3.4, p.z+Math.sin(a)*(p.r+.8), gl, 8, .8); } }
    else if (p.k === 'block') { put({ 0: 'sn_cmd', 1: 'sn_lab', 2: 'sn_gen', 3: 'sn_drill', 4: 'sn_bay' }[p.v], M(0, 0), p.v === 3 ? NEUTRAL : col); for (const [dx, dz] of [[0, d/2+1.4], [0, -d/2-1.4], [w/2+1.4, 0], [-w/2-1.4, 0]]) { const [x, z] = at(dx, dz), wide = dx ? d : w; light(x, p.y+4.6, z, WARM, 16, wide > 9 ? 2.6 : 1.8); if (wide > 11) for (const q of [-1, 1]) { const [X, Z] = at(dx || q*w*.32, dz || q*d*.32); light(X, p.y+5, Z, WARM, 12, 1.3); } } if (p.v === 3) { glare(p.x, p.y+30.1, p.z, 5, [1, .5, .1], .5); for (const [y, i] of [[21, 1], [15, 1]]) glare(p.x, p.y+y, p.z, 6, WARM, .16*i); } }
    /* 背風側的風積雪 */
    if (!p.r && lo > p.y-.15 && lo > -.3) for (const [nx, nz, len, off] of [[0, 1, w, d/2], [0, -1, w, d/2], [1, 0, d, w/2], [-1, 0, d, w/2]]) { if (len < 3) continue; const [x0, z0] = at(0, 0), [x, z] = at(nx*off, nz*off), l = Math.hypot(x-x0, z-z0), lee = ((x-x0)*WIND[0]+(z-z0)*WIND[1])/l; if (p.k === 'block' && p.v !== 1) continue; put('foot', T(x, p.y, z, Math.atan2((x-x0)/l, (z-z0)/l), [len*rr(.8, 1.02)/6, lee > .2 ? rr(.8, 1.05) : rr(.35, .55), lee > .2 ? 1.1 : .7])); }
  }

  /* 壕溝沿線的導引燈與標杆：靠哪一隊就是哪一隊的顏色 */
  for (const s of [1, -1]) for (let x = -86.8; x <= 87; x += 6.2) { const z = -.22*x+s*13.4*map.K, y = map.H(x, z), t = x < 0 ? 0 : 1; if (map.obs.some(o => Math.hypot(o.x-x, o.z-z) < o.rad+1)) continue; put('glim', T(x, y, z, Math.atan(.22)), SIDE[t]); if (Math.round((x+86.8)/6.2) % 2) put('stake', T(x+3.1, map.H(x+3.1, z-.68), z-.68), SIDE[t]); light(x, y+.9, z, GLOW[t], 6, .8); }
  /* 燈柱：平台四角與場邊，光朝場內 */
  const post = (x, z, a) => { const y = HV(x, z); put('lampost', T(x, y, z, a)); const X = x+Math.sin(a)*2, Z = z+Math.cos(a)*2; light(X, y+8.8, Z, WARM, 25, 3.4); glare(X, y+9.1, Z, 3.6, WARM, .42); };
  for (const a of F.mesas) for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) post(a.cx+i*(a.hw+.7), a.cz+j*(a.hd+.7), Math.atan2(-i, -j)); for (const x of [-90, -56, -20, 16, 52, 86].map(v => v*map.K)) for (const s of [1, -1]) post(x*s, (D+2)*s, s > 0 ? Math.PI : 0); for (const z of [-60, -28, 28, 60].map(v => v*map.K)) for (const s of [1, -1]) post((W+2)*s, z*s, s > 0 ? -Math.PI/2 : Math.PI/2);

  /* 場邊冰牆與碎冰 */
  for (let i = 0; i < 128; i++) { const q = i/128*Math.PI*2+rr(-.02, .02), o = rr(8, 26), k = Math.min((W+o)/Math.abs(Math.cos(q)+1e-6), (D+o)/Math.abs(Math.sin(q)+1e-6)), x = Math.cos(q)*k, z = Math.sin(q)*k, sc = rr(.55, 1.25); let lo = 99; for (let j = 0; j < 8; j++) lo = Math.min(lo, HV(x+Math.cos(j*.785)*4*sc, z+Math.sin(j*.785)*4*sc)); put(r() < .55 ? 'serac' : 'serac2', T(x, lo-1.2*sc, z, r()*6.28, [sc, sc*rr(.6, 1.05), sc])); }
  const { scatter } = strew(R, map, rr); scatter(70, (x, y, z) => put('chunk', T(x, y-.1, z, r()*6, rr(.35, .85)), NEUTRAL, { sh: false }), .5); for (let i = 0; i < (R.hi ? 260 : 90); i++) { const ax = r() < .45, s = r() < .5 ? 1 : -1, o = rr(1, 13), x = ax ? (W+o)*s : rr(-1, 1)*(W+12), z = ax ? rr(-1, 1)*(D+12) : (D+o)*s; put('chunk', T(x, HV(x, z)-.2, z, r()*6, rr(.6, 2.4)), NEUTRAL, { sh: false }); }
  for (const p of map.props) if (p.k === 'tall' && r() < .5 && p.y > -.2) { const M = local(p), s = r() < .5 ? 1 : -1; put('sn_drums', M(rr(-.3, .3)*p.w, s*(p.d/2+.45), 0), SIDE[p.i]); }

  /* 外圍設施：穹頂、雷達、天線、艙體列車、油槽、風機。亮著暖燈 */
  const far = (n, x, z, a, s = 1, dy = -.8) => put(n, T(x, HV(x, z)+dy, z, a, s), SIDE[x < 0 ? 0 : 1], { sh: false }), face = (x, z) => Math.atan2(-x, -z), O = L => L.map(([x, z, ...q]) => [map.X(x), map.Z(z), ...q]);
  for (const [x, z, s] of O([[-52, -122, 1.2], [-20, -132, 1.05], [70, 124, 1.25], [100, 132, 1], [160, -34, 1.1], [-158, 48, 1.15]])) { far('dome', x, z, face(x, z), s); const l = Math.hypot(x, z); glare(x-x/l*15*s, HV(x, z)+3*s, z-z/l*15*s, 9, WARM, .4); }
  for (const [x, z, s] of O([[26, -124, 1.1], [-150, -22, 1.2], [152, 34, 1.0], [-44, 126, 1.15]])) far('radome', x, z, r()*6, s); for (const [x, z, a] of O([[78, -122, .3], [106, -128, .3], [-102, 122, 2.9], [-160, -72, 1.6]])) far('dish', x, z, a, 1.1); for (const [x, z, a] of O([[6, 128, 0], [-168, 0, Math.PI/2], [-90, -130, .1]])) { far('hab', x, z, a, 1.1, .2); glare(x, HV(x, z)+8, z*(1-4/Math.hypot(x, z)), 12, WARM, .22); } for (const [x, z, a] of O([[150, -76, 1.4], [-120, -112, .7], [128, 104, -.8]])) far('tanks', x, z, a);
  for (let i = 0; i < 6; i++) { far('turb', -210+i*46, -250-i*14, .3, 1.1); far('turb', 250+i*18, 60+i*42, 1.9, 1.1); }

  const LM = pools(map, src, R.hi ? 1 : 2); L.node = LM; const ink = decal(map, R.hi, 8, marks(map)); root.add(F.mesh(field(map, ink, L)));
  root.add(ridge(400, 1180, 46, R.hi ? 460 : 150, (x, z, t) => 2+smooth(0, .42, t)*crag(x*.0034+4, z*.0034+2, 5)**2.1*330*(1-.25*t), peaks()));
  v.tris = flush(root); v.s.backgroundNode = v.s.backgroundNode.add(aurora()); v.late = depth => { flurry(v.fx, R.hi ? 1500 : 500, [44, 26, 44], [3.4, -1.3, 1.5], [.62, .72, .90], depth); halos(v.fx, halo, depth); };
  await v.ready; return v;
}
