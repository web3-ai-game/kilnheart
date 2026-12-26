/* 掩體共用：零件命名、乾淨工業材質、鋪面地坪、鹵水池。SALT RIFT、CINDER WORKS、MERIDIAN PLAZA 共用。
   幾何由 tools/blender/cover.py 與 city.py 依同一份 maps.js 產生，尺寸永遠對得上碰撞盒。 */
import * as THREE from 'three/webgpu';
import { pow, texture, uv, attribute, vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, sin, step, fract, floor, length, normalize, luminance, dot, select, normalMap, positionWorld, positionGeometry, normalWorldGeometry, cameraViewMatrix, triplanarTexture, time, mx_noise_float } from 'three/tsl';
import { tex, u1, u3 } from './look.js';

const q10 = v => Math.round(v*10);
/* 與 cover.py 的 spec() 同一套規則；中線上的掩體用中性色，尾碼 n */
export const partKey = p => { const n = Math.abs(p.x) < 1 ? 'n' : ''; return p.k === 'pillar' ? `pillar_${q10(p.r)}_${q10(p.h)}${n}` : `${p.k}_${q10(p.w)}_${q10(p.d)}_${q10(p.h)}_${p.v ?? 0}${n}`; };
/* 西側藍、東側橘，跟 HUD 的友軍／敵軍同色 */
export const SIDE = (a = [.03, .26, 1], b = [1, .20, .02]) => select(positionWorld.x.lessThan(0), vec3(...a), vec3(...b));

/* 貼圖只借明暗與法線，顏色由 col 決定；MEAN 是各貼圖的平均亮度 */
const MEAN = { t_conc: .238, t_conc2: .197, t_paint: .066, 'stock/conc_slab': .373, 'stock/conc_hangar': .031, 'stock/plate_worn': .071, 'stock/asph_a': .084, 'stock/bitumen': .039, 'stock/shutter': .23 };
export function clean(m, { t = 't_paint', k = .5, col = [.5, .5, .5], ro = .5, me = 0, va = .3, nor = .8, streak = .25, base = .45, dirt = [.30, .27, .23] } = {}) {
  [k, ro, me, va, nor, streak, base] = [k, ro, me, va, nor, streak, base].map(u1); const mean = u1(MEAN[t]);
  const u = uv().mul(k), l = clamp(luminance(texture(tex(t+'_c', true), u).rgb).div(mean), .3, 1.8), o = texture(tex(t+'_m'), u), ao = attribute('color', 'vec4').r.max(.42).mul(.72).add(.28), p = positionWorld, N = normalWorldGeometry, C = Array.isArray(col) ? u3(col) : col;
  const st = mx_noise_float(p.mul(vec3(1.9, .07, 1.9))).add(mx_noise_float(p.mul(vec3(.35, .3, .35))).mul(.8)), wall = abs(N.y).oneMinus(), low = smoothstep(2.4, .1, positionGeometry.y.add(st.mul(.9))).mul(smoothstep(-.4, 0, positionGeometry.y));
  let c = C.mul(mix(1, l, va)).mul(st.mul(.07).add(1)); c = c.mul(smoothstep(.12, .75, st).mul(wall).mul(streak).oneMinus()); c = mix(c, u3(dirt).mul(l), low.mul(base).mul(.55));
  m.colorNode = c.mul(ao.mul(.62).add(.38)); m.aoNode = ao.mul(o.r); m.roughnessNode = clamp(ro.mul(o.g.mul(.7).add(.55)).add(low.mul(.2)).add(st.mul(.05)), .06, 1); m.metalnessNode = me; m.normalNode = normalMap(texture(tex(t+'_n'), u), vec2(nor, nor.negate())); return m;
}
export const glow = (m, e, b = [.02, .02, .02]) => { m.colorNode = vec3(...b); m.roughness = .4; m.metalness = 0; m.emissiveNode = e; return m; };
/* 警示斜紋：底漆與黑條，邊緣俐落 */
export const stripes = (m, a = [.62, .33, .02], b = [.025, .025, .028]) => { clean(m, { col: mix(vec3(...b), vec3(...a), smoothstep(.47, .53, abs(fract(uv().x.add(uv().y).mul(1.15)).sub(.5)).mul(2))), ro: .5, streak: .15 }); return m; };
/* 房間視差玻璃：牆後真的有一間間房。建築都是正交擺放，直接用世界座標求交。size = [開間, 樓高, 進深] */
export function rooms(m, { size = [4, 4, 5], y0 = 0, on = .55, warm = [1, .74, .44], cool = [.62, .80, 1], gain = 1.6, tint = [.05, .07, .08], ro = .07, cam } = {}) {
  const p = positionWorld, N = normalWorldGeometry, ax = step(.5, abs(N.x)), v = normalize(p.sub(cam)), S = vec3(...size), P = vec3(mix(p.x, p.z, ax), p.y.sub(y0), 0), D = vec3(mix(v.x, v.z, ax), v.y, abs(mix(v.z, v.x, ax)).max(.02));
  const cell = floor(P.xy.div(S.xy)), f = P.xy.sub(cell.mul(S.xy)), tx = select(D.x.greaterThan(0), S.x.sub(f.x), f.x).div(abs(D.x).max(1e-3)), ty = select(D.y.greaterThan(0), S.y.sub(f.y), f.y).div(abs(D.y).max(1e-3)), tz = S.z.div(D.z), t = min(tx, min(ty, tz));
  const h = fract(sin(dot(cell.add(vec2(ax.mul(7), floor(mix(p.z, p.x, ax).div(9)))), vec2(27.17, 61.7))).mul(43758.5)), h2 = fract(h.mul(57.3)), hit = vec3(f.add(D.xy.mul(t)), D.z.mul(t)), depth = hit.z.div(S.z), ceil = step(ty, min(tx, tz)).mul(step(0, D.y)), floorK = step(ty, min(tx, tz)).mul(step(D.y, 0)), back = step(tz, min(tx, ty));
  /* 後牆：櫃體剪影、少數亮著的螢幕；側牆與地板壓暗，房間才有深度 */
  const lamp = ceil.mul(smoothstep(.30, .26, abs(fract(hit.x.div(S.x).mul(2)).sub(.5)))).mul(smoothstep(.12, .16, depth)).mul(3.2), bx = hit.x.div(S.x).mul(4).add(h.mul(3)), bi = fract(sin(floor(bx).mul(91.7).add(h.mul(311))).mul(4375.5)), rack = back.mul(step(hit.y.div(S.y), bi.mul(.42).add(.12))).mul(step(.06, fract(bx))), scr = back.mul(step(.62, bi)).mul(step(.18, fract(bx))).mul(step(fract(bx), .82)).mul(step(.42, hit.y.div(S.y))).mul(step(hit.y.div(S.y), .60)), lit = step(h, on);
  const side = back.oneMinus().mul(ceil.oneMinus()).mul(floorK.oneMinus()), pool = pow(abs(fract(hit.x.div(S.x).mul(2)).sub(.5)).mul(2).oneMinus(), 2), wall = back.mul(mix(.10, .22, hit.y.div(S.y)).add(pool.mul(pow(hit.y.div(S.y), 2)).mul(.62))).mul(rack.mul(.86).oneMinus()).add(side.mul(mix(.17, .06, depth)).mul(hit.y.div(S.y).mul(.6).add(.5))).add(floorK.mul(.09)).add(ceil.mul(.16)), col = mix(vec3(...warm), vec3(...cool), step(.55, h2));
  m.colorNode = vec3(...tint); m.roughnessNode = float(ro); m.metalnessNode = float(.0); m.emissiveNode = col.mul(wall.add(lamp)).add(vec3(.10, .55, .75).mul(scr).mul(.8)).mul(lit.mul(.95).add(.05)).mul(gain); return m;
}

/* 鋪面資料圖：R = 到最近掩體牆面的距離（公尺）、G = 到平台與坡道邊緣的距離、B = 高度。半公尺一格，線性內插後線條仍然俐落 */
export function footprint(map, cell = .5, pad = 24) {
  const w = Math.ceil((map.W+pad*2)/cell), h = Math.ceil((map.D+pad*2)/cell), d = new Float32Array(w*h*4), X = i => (i+.5)*cell-map.W/2-pad, Z = j => (j+.5)*cell-map.D/2-pad;
  for (let k = 0; k < w*h; k++) { d[k*4] = 6; d[k*4+1] = 6; }
  for (const o of map.obs) { const R = o.rad+6.5, i0 = Math.max(0, (o.x-R+map.W/2+pad)/cell|0), i1 = Math.min(w-1, (o.x+R+map.W/2+pad)/cell|0), j0 = Math.max(0, (o.z-R+map.D/2+pad)/cell|0), j1 = Math.min(h-1, (o.z+R+map.D/2+pad)/cell|0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X(i)-o.x, z = Z(j)-o.z; let s; if (o.r) s = Math.hypot(x, z)-o.r; else { const a = Math.abs(x*o.c-z*o.s)-o.hw, b = Math.abs(x*o.s+z*o.c)-o.hd; s = Math.max(a, b) > 0 ? Math.max(a, b, 0) : Math.max(a, b); } const k = (j*w+i)*4; d[k] = Math.min(d[k], s); } }
  for (const a of map.lands) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = X(i), z = Z(j); let s; if (a.k === 0) { const p = x-a.cx, q = z-a.cz; s = Math.max(Math.abs(p*a.c+q*a.s)-a.hw-1.7, Math.abs(-p*a.s+q*a.c)-a.hd-1.7); } else { const p = x-a.x, q = z-a.z, t = p*a.dx+q*a.dz; s = Math.max(-t, t-a.l, Math.abs(-p*a.dz+q*a.dx)-a.w-1.2); } const k = (j*w+i)*4+1; d[k] = Math.min(d[k], s); }
  const o = new Uint16Array(d.length), H = THREE.DataUtils.toHalfFloat; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j*w+i)*4; o[k] = H(d[k]); o[k+1] = H(Math.min(6, d[k+1])); o[k+2] = H(map.H(X(i), Z(j))); o[k+3] = H(1); }
  const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; const S = vec2(map.W+pad*2, map.D+pad*2); return texture(t, positionWorld.xz.div(S).add(.5));
}
export const band = (d, a, b, e = .03) => smoothstep(a-e, a+e, d).mul(smoothstep(b+e, b-e, d));
/* 地面標線：掩體外框線、信標圈、兩側出生區的箭頭與分界線。回傳 { white, team } 兩張遮罩，磨損由呼叫端乘上 */
export function marks(map, F, { ring = 13, gap = [1.15, 1.35] } = {}) {
  const p = positionWorld, sx = map.W/2, X = abs(p.x); let white = band(F.r, gap[0], gap[1]).mul(step(.3, F.g)), team = float(0);
  for (const b of map.points) { const d = length(p.xz.sub(vec2(b.x, b.z))); white = max(white, band(d, ring-.55, ring-.35)); white = max(white, band(d, ring-1.5, ring-.75).mul(step(.5, fract(Math.abs(b.x) < 1 ? p.x.add(p.z).mul(.35) : p.x.sub(p.z).mul(.35)))).mul(.0)); }
  const S = Math.abs(map.spawns[0][0][0]), ln = S-13; team = max(team, band(X, ln-.25, ln+.25)); team = max(team, band(X, ln+.6, ln+.8));
  for (const z of map.spawns[0].map(s => s[1])) { const u = X.sub(S), w = p.z.sub(z), box = max(abs(u).sub(4.2), abs(w).sub(4.2)); team = max(team, band(box, -.22, 0).mul(step(1.6, min(abs(u), abs(w))))); const c = u.add(abs(w).mul(1)); team = max(team, band(c, -2.4, -1.2).mul(step(abs(w), 2.2))); }
  return { white, team };
}

/* 鹵水池：清澈的藍綠水面，岸邊一圈鹽沫 */
export const brine = (F, col = [.012, .085, .085]) => { const m = new THREE.MeshStandardNodeMaterial(), p = positionWorld, w = (s, v, o) => mx_noise_float(vec3(p.x.mul(s).add(o), p.z.mul(s), time.mul(v))), n = normalize(vec3(w(.7, .35, 0).mul(.05).add(w(2.9, .8, 3).mul(.045)).add(w(8, 1.3, 7).mul(.03)), 1, w(.7, .35, 31).mul(.05).add(w(2.9, .8, 43).mul(.045)).add(w(8, 1.3, 57).mul(.03))));
  const dep = p.y.sub(F.b), foam = smoothstep(.20, .02, dep.add(w(1.6, .12, 9).mul(.12))); m.colorNode = mix(mix(vec3(.10, .30, .27), vec3(...col), smoothstep(.0, .5, dep)), vec3(.80, .82, .80), foam); m.roughnessNode = mix(float(.05), float(.8), foam); m.metalness = 0; m.normalNode = n.transformDirection(cameraViewMatrix); m.emissiveNode = vec3(.0, .05, .045).mul(foam.oneMinus()); return m; };

/* 場外堤坡：混凝土格框護坡，跟碰撞地形同高 */
export const revet = (p, G, col) => { const u = vec2(p.x.add(p.z), p.y.mul(1.25)), e = min(abs(fract(u.x.div(4)).sub(.5)).mul(-1).add(.5).mul(4), abs(fract(u.y.div(3)).sub(.5)).mul(-1).add(.5).mul(3)); return mix(col.mul(.45), col, smoothstep(.10, .22, e)); };
export { triplanarTexture };
