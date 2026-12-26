/* CASCADE 洪瀑水壩：巨壩腳下的叢林電廠，河水從壩底瀉進戰場。碰撞以 maps.js 為準，這裡只管畫面。北側（-z）是壩。 */
import * as THREE from 'three/webgpu';
import { uv, vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, pow, exp, texture, sin, step, fract, floor, dot, length, normalize, positionWorld, normalWorldGeometry, cameraPosition, cameraViewMatrix, attribute, time, uniform } from 'three/tsl';
import { tex } from './look.js';
import { ENV, T, relief, retain } from './world3.js';
import { grain, SIDE, NEUTRAL, clean, yard, local, wall, corners, decal, ridge, fbm, crag, twin, halos, rng } from './world_parts.js';
import { zones, frames } from './world_hook.js';
import { smooth } from './math.js';

/* 洩洪：warfx 每幀寫入。h 0..1 是漲潮程度，run 是比平時多流的距離（累加才不會跳格） */
export const tide = { mesh: null, u: uniform(0), run: uniform(0), set(k, dt) { this.u.value = k; this.run.value += dt*k*13; if (this.mesh) this.mesh.position.y = k*.92; } };
const sun = [.56, .62, .52], U = .60, WET = -1.05, wig = z => 24*Math.sin(Math.max(-138, Math.min(138, z))/44), wigN = z => sin(clamp(z, -138, 138).div(44)).mul(24);
ENV.dam = { sun, sunCol: [7.4, 6.6, 5.0], sky: 'sky_day', skyRot: U-(Math.atan2(sun[2], sun[0])/(Math.PI*2)+.5), skyGain: [.98, 1.04, 1.02], sat: 1.05, ibl: .70, fog: [.30, .44, .48], fogSun: [.80, .80, .62], fogD: .00105, fogH: .045, fogLow: .0010, amb: [.30, .37, .36], exp: .74, bloom: .18, satur: 1.20, contrast: 1.30 };

/* 岸地：潮濕的紅土與短草、廠區混凝土、車道；河床卵石 */
function bank(map, ink) {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, xz = p.xz, G = normalWorldGeometry, w1 = grain(xz, .034).r, w2 = grain(xz, .15, 3).g, w3 = grain(xz, .7, 5).b, w4 = grain(xz, 3.1, 7).r, w5 = grain(xz, 9, 2).g, o = max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2)), inb = smoothstep(2, -1, o);
  const pad = smoothstep(.30, .62, ink.ink.b.add(w3.mul(.22)).add(w4.mul(.10))).mul(inb), bed = smoothstep(-.35, -1.0, p.y.add(w3.mul(.25)).add(w2.mul(.2))).mul(inb), damp = smoothstep(.9, -.4, p.y.add(w2.mul(.4))).mul(smoothstep(34, 18, abs(p.x.sub(wigN(p.z))))).mul(inb);
  const cell = xz.div(5), f = fract(cell), slab = fract(sin(dot(floor(cell), vec2(41.3, 17.9))).mul(43758.5)), joint = smoothstep(.04, .075, min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus())).mul(5)).oneMinus();
  const ca = twin('t_conc2_c', .16, true, w2).rgb.mul(vec3(1.22, 1.26, 1.20)).mul(slab.mul(.2).add(.86)), mud = twin('t_mud_c', .16, true, w2).rgb.mul(vec3(.47, .37, .26)), mn = twin('t_mud_n', .16, false, w2).xyz, cn = twin('t_conc2_n', .16, false, w2).xyz;
  /* 草：高頻雜訊做出葉叢明暗，遠處收掉細節 */
  const D = length(p.sub(cameraPosition)), nearK = smoothstep(90, 20, D), tuft = w4.mul(.55).add(w5.mul(.5).mul(nearK)), grassC = mix(vec3(.050, .098, .020), vec3(.155, .215, .050), smoothstep(-.35, .55, w3.mul(.6).add(w2.mul(.5)).add(tuft.mul(.5)))).mul(tuft.mul(.75).add(1)), lush = smoothstep(-.18, .16, w1.mul(.65).add(w2.mul(.7)).add(w3.mul(.3)).add(o.max(0).mul(.05)).add(.10)).mul(damp.mul(.8).oneMinus());
  let c = mix(mud.mul(w1.mul(.3).add(1)), grassC, lush), n = mix(mn, vec3(.5, .5, 1), lush.mul(.4)); const moss = smoothstep(.10, .42, w2.mul(.8).add(w3.mul(.55)).sub(w1.mul(.2))).mul(.72); c = mix(c, mix(mix(ca, vec3(.03, .04, .02), joint.mul(.8)), grassC.mul(.85), moss), pad); n = mix(n, cn, pad);
  const wear = smoothstep(-.62, -.25, w4.mul(.55).add(w3.mul(.5))), k = ink.ink.mul(wear.mul(.6).add(.4)), team = min(k.r, k.g), wh = k.r.sub(team), ye = k.g.sub(team); c = mix(c, vec3(.72, .73, .70), smoothstep(.1, .9, wh)); c = mix(c, vec3(.72, .42, .02), smoothstep(.1, .9, ye)); c = mix(c, mix(vec3(...SIDE[0]), vec3(...SIDE[1]), step(0, p.x)).mul(.78).add(.02), smoothstep(.1, .9, team));
  const peb = smoothstep(.05, .30, grain(xz, 1.4, 4).a), gravel = mix(vec3(.045, .042, .034), mix(vec3(.17, .155, .125), vec3(.26, .24, .20), w3.add(.5)), peb); c = mix(c, gravel, max(bed, damp.mul(pad.oneMinus()).mul(.55))); c = c.mul(mix(1, .62, damp.mul(pad.mul(.6).oneMinus())));
  const steep = smoothstep(.84, .66, G.y.add(w3.mul(.10))).mul(inb.oneMinus()); c = mix(c, mix(vec3(.14, .115, .085), vec3(.27, .235, .18), smoothstep(-.4, .5, w2.add(w3.mul(.6)))), steep); c = c.mul(ink.occ.mul(.45).oneMinus());
  m.colorNode = c; m.roughnessNode = mix(mix(float(.95), .86, pad), .34, damp.mul(.8)); m.metalness = 0; m.aoNode = ink.occ.mul(.65).oneMinus(); const t = n.xy.mul(2).sub(1).mul(.8).mul(nearK.mul(.7).add(.3)).add(vec2(w5, w4).mul(lush).mul(.34).mul(nearK)); m.normalNode = normalize(vec3(G.x.add(t.x), G.y, G.z.sub(t.y))).transformDirection(cameraViewMatrix); return m;
}
/* 河面：順著河道往 +z 流，靠岸與礁石起白沫 */
function river(map) {
  const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, D = length(p.sub(cameraPosition)), k = exp(D.mul(-.008)), dx = p.x.sub(wigN(p.z)), q = vec2(dx, p.z.sub(time.mul(3.4)).sub(tide.run)), q2 = vec2(dx.mul(1.05).add(time.mul(.3)), p.z.sub(time.mul(2.3)).sub(tide.run.mul(.8))), a = grain(q, [.16, .07]), b = grain(q2, [.55, .26], 4), c = grain(q, [1.9, .9], 8), nx = a.r.mul(.10).add(b.g.mul(.14)).add(c.r.mul(.14).mul(k)), nz = a.g.mul(.08).add(b.r.mul(.10)).add(c.g.mul(.12).mul(k));
  let foam = smoothstep(14.6, 18.6, abs(dx).add(b.b.mul(4))).mul(smoothstep(.0, .42, c.b.add(b.r.mul(.8)))); for (const o of map.props) if (o.k === 'rock' || (o.k === 'pillar' && !o.x)) if (Math.abs(o.x-wig(o.z)) < 22) { const e = p.xz.sub(vec2(o.x, o.z)), l = length(e.mul(vec2(1, e.y.greaterThan(0).select(.42, 1)))); foam = max(foam, smoothstep((o.r || o.w/2)+2.3, (o.r || o.w/2)-.4, l.add(c.b.mul(2.4)).add(b.r.mul(1.4)))); }
  foam = max(foam, smoothstep(-map.D/2+34, -map.D/2+2, p.z.add(b.r.mul(16)).add(c.b.mul(6))).mul(.9)); const streak = smoothstep(.34, .60, a.b.add(b.b.mul(.45))).mul(.22); foam = clamp(foam.add(streak.mul(k.add(.3)).mul(tide.u.mul(2.4).add(1))).add(smoothstep(-.10, .55, a.r.add(b.b.mul(.5)).add(c.b.mul(.45))).mul(tide.u).mul(.62)), 0, 1);
  m.colorNode = mix(mix(vec3(.006, .046, .044), vec3(.030, .105, .080), smoothstep(8, 17, abs(dx))), vec3(.56, .64, .62), foam.mul(.82)); m.roughnessNode = mix(float(.07).add(k.oneMinus().mul(.16)), .75, foam); m.metalness = 0; m.normalNode = normalize(vec3(nx, 1, nz)).transformDirection(cameraViewMatrix); return m;
}
/* 落水：沿面往下捲的白練，邊緣破碎透空 */
function fall(len, wide, sp = 1) {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: false, alphaTest: .5 }), u = uv(), x = u.x.mul(wide), y = u.y.oneMinus().mul(len), v = time.mul(17*sp).sub(y), a = grain(vec2(x, v), [.95, .10], 2), b = grain(vec2(x, v.mul(1.25)), [2.7, .24], 6), k = a.r.mul(.6).add(b.g.mul(.5)), edge = min(u.x, u.x.oneMinus()).mul(wide), tone = smoothstep(-.42, .38, k.add(y.div(len).mul(.22)));
  m.colorNode = mix(vec3(.12, .27, .28), vec3(.70, .76, .76), tone); m.roughness = .6; m.opacityNode = smoothstep(.0, 1.3, edge.add(b.r.mul(1.6)).add(.25)); return m;
}
const leafMat = (S, dark = 1) => m => { const p = positionWorld, N = normalWorldGeometry, ao = attribute('color', 'vec4').r, n = grain(p.xz, .06, 3).r, n2 = grain(p.xz.add(p.y), .9, 5).g, V = normalize(cameraPosition.sub(p)), back = pow(clamp(dot(V, vec3(...S).normalize().negate()), 0, 1), 2), c = mix(vec3(.034, .080, .016), vec3(.120, .190, .034), clamp(n.mul(.9).add(n2.mul(.7)).add(.42), 0, 1)).mul(dark); m.colorNode = c.mul(ao.mul(.75).add(.25)); m.roughness = .62; m.metalness = 0; m.side = THREE.DoubleSide; m.aoNode = ao; m.emissiveNode = c.mul(vec3(1.5, 1.35, .5)).mul(back.mul(1.6).add(.16)).mul(ao).mul(clamp(N.y.mul(.5).add(.6), 0, 1)); };
const rockMat = m => { const p = positionWorld, N = normalWorldGeometry, ao = attribute('color', 'vec4').r, W3 = pow(abs(N), vec3(4)), wS = W3.x.add(W3.y).add(W3.z), tri = (k, o) => grain(p.zy, k, o).mul(W3.x).add(grain(p.xz, k, o).mul(W3.y)).add(grain(p.xy, k, o).mul(W3.z)).div(wS), ph = (n, k, srgb) => texture(tex(n, srgb), p.zy.mul(k)).mul(W3.x).add(texture(tex(n, srgb), p.xz.mul(k)).mul(W3.y)).add(texture(tex(n, srgb), p.xy.mul(k)).mul(W3.z)).div(wS).rgb, stone = ph('t_cliff_c', .19, true), sn = ph('t_cliff_n', .19, false).mul(2).sub(1), a = tri(.35, 1), b = tri(1.5, 6), cr = smoothstep(.10, .0, a.a).mul(.5), lay = clamp(tri([.10, .9], 3).g.add(.5), 0, 1), moss = smoothstep(.22, .62, N.y.add(a.g.mul(.7)).add(b.r.mul(.35))); const lum = dot(stone, vec3(.3, .55, .15)); let c = mix(vec3(lum), stone, .28).mul(mix(vec3(1.0, 1.04, .98), vec3(1.95, 1.90, 1.68), lay)).mul(cr.mul(.6).oneMinus()); c = mix(c, vec3(.065, .110, .024).mul(b.g.mul(.8).add(1)), moss); m.colorNode = c.mul(ao.mul(.7).add(.3)); const wet = smoothstep(.6, -.6, p.y); m.roughnessNode = mix(float(.92), .35, wet); m.metalness = 0; m.aoNode = ao; m.normalNode = normalize(vec3(N.x.add(sn.x.mul(.9)).add(a.g.mul(.25)), N.y.add(sn.y.mul(.7)), N.z.add(sn.y.mul(.5)).add(a.r.mul(.25)))).transformDirection(cameraViewMatrix); };
const hills = S => { const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, N = normalWorldGeometry, n = grain(p.xz, .03).r, n2 = grain(p.xz, .13, 4).g, n3 = grain(p.xz, .4, 2).b; m.colorNode = mix(vec3(.045, .088, .028), vec3(.105, .155, .045), clamp(n2.add(n3.mul(.8)).add(.5), 0, 1)).mul(n.mul(.4).add(1)); m.colorNode = mix(m.colorNode, vec3(.20, .18, .14), smoothstep(.60, .44, N.y.add(n2.mul(.2)))); m.roughness = .95; const t = vec2(n3.mul(.9).add(n2.mul(.5)), grain(p.xz, .4, 9).r.mul(.9)); m.normalNode = normalize(vec3(N.x.add(t.x), N.y, N.z.add(t.y))).transformDirection(cameraViewMatrix); return m; };

const marks = map => g => {
  const { WHITE, LANE } = g, G = g.g; G.globalCompositeOperation = 'lighten'; G.lineCap = G.lineJoin = 'round';
  /* 廠區鋪面：每棟建築一塊，中間用車道連起來。河道自己會蓋掉 */
  for (const p of map.props) if (p.k !== 'rock' && (p.x || p.z)) { G.save(); G.translate(p.x, p.z); G.rotate(-p.a); const w = p.w || p.r*2, d = p.d || p.r*2, e = p.k === 'block' ? 6 : 2.6; G.fillStyle = LANE; G.fillRect(-w/2-e, -d/2-e, w+e*2, d+e*2); G.restore(); }
  for (const s of [1, -1]) for (const [L, w] of [[[[-176, 0], [-124, 2], [-90, 5], [-60, 4], [-28, 0]], 12], [[[-168, -20], [-128, -24], [-104, -24], [-62, -30], [-30, -46]], 9], [[[-128, -24], [-118, -62], [-108, -98], [-60, -102], [-34, -104]], 9], [[[-168, 20], [-134, 40], [-104, 62], [-66, 84], [-20, 88], [6, 90]], 10], [[[-60, 4], [-58, 34], [-66, 84]], 8]]) g.line(L.map(([x, z]) => [x*s, z*s]), w, LANE);
  for (const p of map.points) { G.fillStyle = LANE; G.beginPath(); G.arc(p.x, p.z, 13.4, 0, 7); G.fill(); } for (const L of map.spawns) g.rect(L[0][0], 0, 15, 60, LANE);
  G.lineCap = 'butt'; G.globalCompositeOperation = 'lighter'; for (const s of [1, -1]) { g.text('CASCADE', s*-128, s*-2, 3.6, WHITE, s > 0 ? -Math.PI/2 : Math.PI/2); for (let x = -160; x < -34; x += 8) g.line([[x*s, 2*s], [(x+3.6)*s, 2.2*s]], .2, WHITE); }
  frames(map, g); zones(map, g);
};

export async function buildDam(R, map) {
  const v = R.view('dam', ENV.dam), root = v.root, W = map.W/2, D = map.D/2; if (v.built) return v; v.built = true; const r = rng(58), rr = (a, b) => a+(b-a)*r(), halo = [];
  /* 潮濕地區的青苔：朝上的面與牆腳 */
  const damp = o => { const N = normalWorldGeometry, p = positionWorld, n = grain(p.xz.add(p.y.mul(.7)), .8, 11).b.mul(.6).add(grain(p.xz.add(p.y), 3.3, 5).r.mul(.4)), k = max(smoothstep(.62, .95, N.y.add(n.mul(.7)).sub(.18)), smoothstep(1.0, .0, uv().y.oneMinus().add(n.mul(1.4))).mul(.7).mul(abs(N.y).oneMinus())).mul(.62); o.c = mix(o.c, vec3(.070, .105, .030), k); o.ro = mix(o.ro, float(.92), k); };
  const base = clean({ after: damp, panel: [.52, .56, .52], trim: [.045, .085, .080], conc: [.36, .37, .335], hiv: [[.84, .42, .015], [.02, .02, .022]], win: [[.70, .88, 1], .35], lamp: [1, .90, .70], lampK: 5, stripK: 5 });
  const { put, ghost, flush } = await yard(R, ['pt_cover', 'pt_quay', 'sn_field', 'dm_cover', 'dm_blocks', 'dm_wall', 'dm_jungle'], { ...base, rock: rockMat, leaf: leafMat(sun), bark: m => { m.colorNode = vec3(.105, .080, .055).mul(attribute('color', 'vec4').r.mul(.7).add(.3)); m.roughness = .95; m.metalness = 0; } });
  const put2 = (n, M, part) => put(part === 'wall' ? 'sn_ret' : 'sn_rail', M, SIDE[M.elements[12] < 0 ? 0 : 1]), DZ = -D-44;

  /* 地形：四周是河谷，兩側一路爬升；南口打開讓河出去；壩腳留一塊平台 */
  const F = relief(map, (h, o, x, z, f) => {
    const ax = Math.max(0, Math.abs(x)-W), south = z > D, k = smooth(12, 30, o), gap = smooth(34, 14, Math.abs(x-wig(z))); let y = h*(1-k)+k*(11+f(x*.02, z*.02)*9)+smooth(2, 12, o)*(f(x*.07, z*.07)-.45)*5;
    y += smooth(14, 210, ax)*(118+f(x*.009, z*.009)*70)+(south ? smooth(40, 300, z-D)*f(x*.008+3, z*.008)*46*smooth(20, 120, Math.abs(x-wig(z))) : 0);
    if (z < -D) y = Math.min(y, 13+smooth(6, 60, ax)*200); if (gap > 0) y = y*(1-gap)+gap*(south ? Math.max(-2.5, h-smooth(0, 2, o)*16) : Math.min(y, h)); return y;
  }), { HV } = F; retain(F, put2, r);

  /* 掩體 */
  const CT = [[.50, .24, .03], [.045, .17, .15], [.46, .48, .44]]; let sg = 0;
  for (const p of map.props) {
    const M = local(p), col = SIDE[p.i], w = p.w || p.r*2, d = p.d || p.r*2, at = (dx, dz) => { const c = Math.cos(p.a), s = Math.sin(p.a); return [p.x+dx*c+dz*s, p.z-dx*s+dz*c]; };
    let lo = 9; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) lo = Math.min(lo, map.H(...at(a*w/2, b*d/2))); if (lo < p.y-.12 && !p.r && p.k !== 'rock') put('skirt', M(0, 0, 0, lo-p.y-.3, [w-.06, p.y-lo+.42, d-.06]), NEUTRAL);
    if (p.k === 'crate') { for (let k = 0; k < p.n; k++) { const a = r() < .5 ? Math.PI : 0; put('cont', M(0, 0, a, k*2.99), CT[(p.c+k) % 3], { sh: false }); ghost(M(0, 0, a, k*2.99), 7.2, 2.95, 3.1); } corners(put, p, 7.2, 3.1, p.h, col); }
    else if (p.k === 'tall') { wall(put, p, 'tallbay', 'tallend', 4, .6, col); if (p.w > 9) put('sign'+(sg++ % 6), M(0, 0), col, { sh: false }); }
    else if (p.k === 'mid') wall(put, p, 'midbay', 'midend', 3, .5, col);
    else if (p.k === 'pipe') put('pipe', M(0, 0), col);
    else if (p.k === 'rock') { put('rock'+p.s, M(0, 0, r() < .5 ? 0 : Math.PI, 0, [p.w/7, p.h/11, p.d/5.95])); }
    else if (p.k === 'pillar') put('valve', M(0, 0), NEUTRAL);
    else if (p.k === 'block') put(['switch', 'turbine', 'intake'][p.v], M(0, 0), col);
  }

  /* 壩體：中央五節溢洪道，兩側牆面，最外接進山壁 */
  for (let i = -8; i <= 8; i++) put(Math.abs(i) <= 2 ? 'gate' : 'bay', T(i*26, 6, DZ-10), NEUTRAL); for (const x of [-68, 68]) put('dtower', T(x, 6, DZ-20, 0), NEUTRAL); for (const x of [-234, 234]) put('dtower', T(x, 20, DZ-14, 0), NEUTRAL);
  const prof = [[26, -2.6], [24.6, 1.0], [21, 9.4], [15.5, 22.8], [10, 36.3], [6.7, 44.3], [3.2, 50.6], [1.4, 52.2]];      /* [壩頂線往外, 高]：dam.py 溢洪道剖面往外推約 0.7 m */
  const sheet = (x, w, P, len, sp) => { const G = new THREE.PlaneGeometry(1, 1, 6, P.length-1), A = G.attributes.position, U = G.attributes.uv; for (let j = 0; j < P.length; j++) for (let i = 0; i <= 6; i++) { const k = j*7+i, q = P[P.length-1-j]; A.setXYZ(k, x(q)+(i/6-.5)*w(q), q[1], q[0]); U.setXY(k, i/6, 1-j/(P.length-1)); } G.computeVertexNormals(); const m = new THREE.Mesh(G, fall(len, w(P[0]), sp)); m.frustumCulled = false; m.receiveShadow = true; root.add(m); };
  for (let i = -2; i <= 2; i++) for (const q of [-6.5, 6.5]) sheet(() => i*26+q, () => 10.2, prof.map(([a, y]) => [DZ-10+a, y+6]), 62, 1);
  /* 壩腳的消力池溢過岸坡，瀉進戰場 */
  { const X = wig(-D), P = []; for (let o = 26; o >= -4; o -= 1.2) { const z = -D-o; P.push([z, Math.max(WET+.02, HV(X, z)+.45)]); } P.reverse(); sheet(() => X, q => 30+(q[0] < -D-8 ? 6 : 0), P.map(q => [q[0], q[1]]), 34, .75); }
  /* 水霧 */
  for (let i = 0; i < 46; i++) halo.push([rr(-66, 66), rr(9, 26), DZ+rr(14, 26), rr(14, 26), .085, .10, .10]); for (let i = 0; i < 16; i++) halo.push([wig(-D)+rr(-16, 16), rr(-1, 6), -D+rr(-6, 12), rr(5, 11), .12, .14, .14]);
  for (let i = -8; i <= 8; i++) for (const q of [-6.5, 6.5]) if (Math.abs(i) > 2) halo.push([i*26+q, 83, DZ-6, 5, .5, .42, .28]);

  /* 河面 */
  { const G = new THREE.PlaneGeometry(80, 460, 8, 60).rotateX(-Math.PI/2), A = G.attributes.position; for (let i = 0; i < A.count; i++) { const z = A.getZ(i)+230-D-2; A.setXYZ(i, A.getX(i)*.62+wig(z), WET, z); } const m = new THREE.Mesh(G, river(map)); m.receiveShadow = true; m.frustumCulled = false; tide.mesh = m; root.add(m); }

  /* 植被：場外一圈叢林，越近場越矮；場內只種擋不住視線的蕨類與蘆葦 */
  for (let i = 0, k = 0, n = R.hi ? 640 : 220; i < n && k < 8000; k++) { const x = rr(-W-215, W+215), z = rr(-D-10, D+235), o = Math.max(Math.abs(x)-W, Math.abs(z)-D); if (o < 40 || Math.abs(x-wig(z)) < 34 || (z < -D-8 && Math.abs(x) < W+60)) continue; const s = rr(.8, 1.5); put('clump', T(x, HV(x, z)-1.8, z, r()*6.28, [s, s*rr(.8, 1.3), s]), NEUTRAL, { sh: false }); i++; }
  const trees = R.hi ? 460 : 170; for (let i = 0, k = 0; i < trees && k < 6000; k++) { const x = rr(-W-150, W+150), z = rr(-D-20, D+190), o = Math.max(Math.abs(x)-W, Math.abs(z)-D); if (o < 11 || Math.abs(x-wig(z)) < 24 || (z < -D-14 && Math.abs(x) < W+40)) continue; if (r() < smooth(45, 150, o)*.80) continue; const s = rr(.75, 1.35)*(o < 26 ? .8 : 1.1); put(r() < .16 ? 'palm' : 'tree'+(r()*3|0), T(x, HV(x, z)-.6, z, r()*6.28, [s, s*rr(.85, 1.2), s]), NEUTRAL, { sh: o < 46 }); i++; }
  for (let i = 0, n = R.hi ? 460 : 130; i < n; i++) { const ax = r() < .42, s = r() < .5 ? 1 : -1, o = rr(1.5, 13), x = ax ? (W+o)*s : rr(-1, 1)*(W+12), z = ax ? rr(-1, 1)*(D+12) : (D+o)*s; if (Math.abs(x-wig(z)) < 20) continue; put(r() < .5 ? 'bush' : 'fern', T(x, HV(x, z)-.1, z, r()*6, rr(1, 2.1)), NEUTRAL, { sh: false }); }
  const pave = (x, z) => map.obs.some(o => Math.hypot(o.x-x, o.z-z) < o.rad+1.2) || map.points.some(p => Math.hypot(p.x-x, p.z-z) < 14) || map.spawns.flat().some(p => Math.hypot(p[0]-x, p[1]-z) < 10) || map.H(x, z) > .3; for (let i = 0, k = 0, n = R.hi ? 520 : 150; i < n && k < 5000; k++) { const z = rr(-D+3, D-3), sd = r() < .5 ? 1 : -1, edge = r() < .45, x = edge ? wig(z)+sd*rr(17.5, 21.5) : rr(-W+4, W-4); if (Math.abs(x) > W-3 || pave(x, z) || (!edge && Math.abs(x-wig(z)) < 22) || (!edge && fbm(x*.045+3, z*.045, 3) < .50)) continue; put(edge ? 'reed' : r() < .7 ? 'fern' : 'bush', T(x, map.H(x, z)-.05, z, r()*6, edge ? rr(.8, 1.25) : rr(.45, .85)), NEUTRAL, { sh: false }); i++; }
  /* 岸邊亂石與山壁 */
  for (let i = 0; i < (R.hi ? 420 : 140); i++) { const z = rr(-D-10, D+30), x = wig(z)+(r() < .5 ? 1 : -1)*rr(12, 20); if (HV(x, z) > .8 || map.obs.some(o => Math.hypot(o.x-x, o.z-z) < o.rad+.6)) continue; put('peb', T(x, HV(x, z)-.15, z, r()*6, rr(.6, 1.5)), NEUTRAL, { sh: false }); }
  for (const s of [1, -1]) { for (let i = 0; i < 9; i++) { const z = -D+10+i*32+rr(-6, 6), x = s*(W+rr(18, 30)); put(i % 2 ? 'crag0' : 'crag1', T(x, HV(x, z)-3, z, r()*6, rr(.8, 1.3))); } for (let i = 0; i < 8; i++) { const x = s*(34+i*20), z = D+rr(17, 28); if (i % 2) put('crag0', T(x, HV(x, z)-3, z, r()*6, rr(.7, 1.1))); } } for (const s of [1, -1]) for (const [dx, z, k] of [[23.5, -D-6, 1.12], [22, D+8, .8], [25, D+20, .95]]) put('crag0', T(wig(z)+s*dx, -2, z, s, k));
  /* 場邊護欄、燈柱、輸電塔 */
  for (const s of [1, -1]) { for (let i = 0; i < Math.round(W*2/6); i++) { const x = -W+3+i*6, z = s*(D+1.6); if (Math.abs(x-wig(z)) > 19) put('bulwark', T(x, HV(x, z)-.4, z)); } for (let i = 0; i < Math.round(D*2/6); i++) { const z = -D+3+i*6, x = s*(W+1.6); put('bulwark', T(x, HV(x, z)-.4, z, Math.PI/2)); } }
  for (const s of [1, -1]) { for (const x of [-150, -100, -50, 50, 100, 150]) { const z = s*(D+3.6); put('lampost', T(x, HV(x, z), z, s > 0 ? Math.PI : 0)); } for (const z of [-90, -40, 40, 90]) { const x = s*(W+3.6); put('lampost', T(x, HV(x, z), z, s > 0 ? -Math.PI/2 : Math.PI/2)); } }
  for (const [x, z] of [[-W-56, -60], [-W-62, 30], [-W-50, 120], [W+60, -90], [W+54, 10], [W+64, 104]]) put('pylon', T(x, HV(x, z)-1, z, .2, 1.25), NEUTRAL, { sh: false });

  const ink = decal(map, R.hi, 8, marks(map)); root.add(F.mesh(bank(map, ink)));
  root.add(ridge(430, 1150, 40, R.hi ? 420 : 150, (x, z, t) => { const c = smooth(60, 300, Math.abs(x-wig(z)*.4)), n = crag(x*.0032+2, z*.0032+6, 5); return -4+c*smooth(0, .35, t)*(60+n**2*190)*(z < 0 ? 1.25 : 1); }, hills(sun)));
  v.tris = flush(root); v.late = depth => halos(v.fx, halo, depth); await v.ready; return v;
}
