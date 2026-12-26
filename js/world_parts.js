/* 潮門港與霜線基地共用：乾淨建材的材質、實例擺放、地面標線貼圖、環山遠景、掩體組裝。 */
import * as THREE from 'three/webgpu';
import { screenUV, perspectiveDepthToViewZ, cameraNear, cameraFar, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, varying, pow, exp, length, vec4, texture, uv, attribute, vec2, vec3, float, mix, smoothstep, clamp, max, min, abs, sin, step, fract, floor, dot, luminance, time, positionWorld, normalWorldGeometry, normalMap } from 'three/tsl';
import { tex, model, u1, u3 } from './look.js';
import { T } from './world3.js';
import { rng, smooth } from './math.js';

/* 兩隊的識別色：藍＝0 隊那側（出生點在 -x），橘＝1 隊那側 */
export const SIDE = [[.02, .20, .80], [.95, .20, .015]], NEUTRAL = [.80, .50, .04];
/* 雜訊貼圖：地面與牆面每個像素要好幾層雜訊，現算 3D Perlin 佔掉一半顯示卡時間，改成一張可平鋪的貼圖。
   rgb 是三組獨立的 Perlin（±0.6 左右），a 是 Worley 的 F2−F1，越接近 0 越靠近裂縫。一張圖蓋 16 個雜訊格 */
const N = 512, CELLS = 16; let NT = null;
function noiseMap() {
  const o = new Uint16Array(N*N*4), half = THREE.DataUtils.toHalfFloat, r = rng(7), G = [0, 1, 2].map(() => Array.from({ length: CELLS*CELLS }, () => { const a = r()*6.2832; return [Math.cos(a), Math.sin(a)]; })), P = Array.from({ length: CELLS*CELLS }, () => [r(), r()]), F = t => t*t*t*(t*(t*6-15)+10), id = (i, j) => (j & CELLS-1)*CELLS+(i & CELLS-1);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i/N*CELLS, y = j/N*CELLS, X = Math.floor(x), Y = Math.floor(y), u = x-X, v = y-Y, a = F(u), b = F(v), k = (j*N+i)*4;
    for (let c = 0; c < 3; c++) { const g = (p, q) => { const d = G[c][id(X+p, Y+q)]; return d[0]*(u-p)+d[1]*(v-q); }; o[k+c] = half(((g(0, 0)*(1-a)+g(1, 0)*a)*(1-b)+(g(0, 1)*(1-a)+g(1, 1)*a)*b)*1.05); }
    let f1 = 9, f2 = 9; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) { const w = P[id(X+p, Y+q)], d = Math.hypot(p+w[0]-u, q+w[1]-v); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; } o[k+3] = half(f2-f1);
  }
  const t = new THREE.DataTexture(o, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/* 在平面座標 q（公尺）以每公尺 f 格取樣 */
export const grain = (q, f, o = 0) => texture(NT ||= noiseMap(), q.mul(Array.isArray(f) ? vec2(...f) : f).add(o).div(CELLS));
/* 牆面的展開座標：沿牆水平方向與高度；朝上的面用 xz */
export const skin = () => { const p = positionWorld, n = abs(normalWorldGeometry); return mix(vec2(p.x.mul(n.z).add(p.z.mul(n.x)), p.y), p.xz, step(.7, n.y)); };
const AVG = { t_paint: .066, t_conc: .238, t_conc2: .197, 'stock/conc_dirty': .235, 'stock/conc_slab': .373, 'stock/asph_a': .084, 't_sand': .183 }, GLN = vec2(1, -1), tint = () => attribute('tint', 'vec3');

/* glTF 的 V 往下長，1-v 才是零件的離地高度（公尺） */
export const high = () => uv().y.oneMinus();
/* 新建材：指定顏色，只跟貼圖借明暗與凹凸。lo 是牆腳積灰，after 讓各地圖加上積雪之類的覆蓋層 */
export function coat(m, { col = [.5, .5, .5], map = 't_paint', k = .4, amt = .5, rough = .45, metal = 0, nrm = .6, stain = .22, lo = .35, dust = [.10, .095, .085], after = null } = {}) {
  [k, amt, rough, metal, nrm, stain, lo] = [k, amt, rough, metal, nrm, stain, lo].map(u1); const avg = u1(AVG[map]);
  const u = uv().mul(k), N = normalWorldGeometry, base = Array.isArray(col) ? u3(col) : col, d = clamp(luminance(texture(tex(map+'_c', true), u).rgb).div(avg), .3, 1.9), arm = texture(tex(map+'_m'), u), ao = attribute('color', 'vec4').r, q = skin(), g2 = grain(q, .55, 3), n = grain(q, .11).r.mul(.5).add(g2.g.mul(.28)).add(.5), wall = abs(N.y).oneMinus();
  const run = grain(q, [2.1, .07], 5).r.mul(.6).add(grain(q, [7.3, .16], 9).g.mul(.4)), s = smoothstep(.10, .55, run).mul(wall).mul(stain), foot = smoothstep(1.1, .0, high().add(run.mul(.8))).mul(wall).mul(lo);
  let c = base.mul(mix(1, d, amt)).mul(n.mul(.24).add(.88)); c = mix(c, c.mul(vec3(.50, .49, .47)), s); c = mix(c, u3(dust), foot); c = c.mul(ao.mul(.7).add(.3));
  let ro = clamp(rough.add(n.sub(.5).mul(.16)).add(s.mul(.25)).add(foot.mul(.3)), .06, 1); const o = { c, ro, me: metal, nm: normalMap(texture(tex(map+'_n'), u), GLN.mul(nrm)), ao }; if (after) after(o);
  m.colorNode = o.c; m.roughnessNode = o.ro; m.metalnessNode = o.me; m.normalNode = o.nm; m.aoNode = arm.r.mul(.4).add(.6).mul(o.ao); if (o.em) m.emissiveNode = o.em;
}
const flat = (m, c, e, ro = .6, me = 0) => { m.colorNode = u3(c); m.roughnessNode = u1(ro); m.metalnessNode = u1(me); if (e) m.emissiveNode = e; };

/* 預設材質表；各地圖用 {...clean(opt), 名稱: fn} 覆寫 */
export const clean = ({ after = null, panel = [.56, .58, .59], trim = [.055, .075, .10], conc = [.36, .36, .355], hiv = [[.70, .40, .015], [.018, .018, .02]], win = [[1, .82, .58], .35], lamp = [1, .95, .86], lampK = 5, stripK = 5, calm = false } = {}) => {
  const C = (o) => m => coat(m, { after, ...o }); return {
    conc: C({ col: conc, map: 't_conc2', k: .28, amt: .75, rough: .82, nrm: .9, stain: .5 }), conc2: C({ col: conc.map(v => v*1.18), map: 't_conc', k: .3, amt: .7, rough: .78, nrm: .8, stain: .45 }),
    paint: m => coat(m, { after, col: tint(), rough: .40 }), panel: C({ col: panel, rough: .42, stain: calm ? .12 : .28, amt: calm ? .22 : .5, nrm: calm ? .28 : .6 }), trim: C({ col: trim, rough: .48 }), frame: C({ col: [.30, .32, .34], rough: .42, metal: .75, amt: .6 }), alu: C({ col: [.62, .64, .66], rough: .34, metal: .85, amt: .4 }), white: C({ col: [.78, .79, .79], rough: .5 }), red: C({ col: [.62, .045, .02], rough: .5, stain: calm ? .06 : .22, amt: calm ? .2 : .5 }),
    cap: C({ col: hiv[0].map(v => v*.95), rough: .45, stain: calm ? .08 : .3, amt: calm ? .2 : .5 }),
    dark: m => flat(m, [.012, .013, .015], null, .8), rubber: m => flat(m, [.016, .016, .017], null, .88), rope: m => flat(m, [.03, .03, .032], null, .7, .4),
    lamp: m => flat(m, [.4, .4, .4], vec3(...lamp).mul(lampK), .4), strip: m => { flat(m, [.05, .05, .05], tint().add(tint().mul(luminance(tint())).mul(.6)).mul(stripK), .3); },
    hivis: m => { coat(m, { after, col: mix(vec3(...hiv[1]), vec3(...hiv[0]), step(.5, fract(uv().x.add(uv().y).mul(1.15)))), rough: .45, stain: .3 }); },
    /* 玻璃：深色反光面，後面有亮暗不一的室內與百葉 */
    glass: m => { const g = vec2(uv().x, high()).div(vec2(1.3, 1.1)), h = fract(sin(dot(floor(g), vec2(27.17, 61.7))).mul(43758.5)), f = fract(uv().y.mul(9)), blind = mix(1, smoothstep(.2, .45, f), step(.62, h)), up = fract(g.y); flat(m, [.012, .020, .026], vec3(...win[0]).mul(mix(.15, 1, h)).mul(blind).mul(up.mul(.7).add(.4)).mul(win[1]), .07); },
    /* 遠處的貨櫃：直肋、櫃門縫全部畫在面上 */
    corr: m => { const u = uv(), N = normalWorldGeometry, r = smoothstep(.18, .32, abs(fract(u.x.mul(3)).sub(.5))), e = max(smoothstep(2.72, 2.80, high()), smoothstep(.22, .14, high())); coat(m, { after, col: tint(), rough: .5, lo: 0 }); m.colorNode = m.colorNode.mul(mix(mix(.66, 1, r), .8, e)).mul(abs(N.y).mul(.1).add(.9)); },
  };
};

/* 擺放器：part 是零件名，tint 給 paint / strip 用。每種零件每種材質一個 InstancedMesh，tint 是實例屬性 */
export async function yard(R, files, mats) {
  const A = {}, inst = new Map(), made = new Map(); (await Promise.all(files.map(n => model(n, 'kit')))).forEach(g => Object.assign(A, g));
  const mat = src => { let m = made.get(src); if (!m) { m = new THREE.MeshStandardNodeMaterial(); m.name = src.name; (mats[src.name.slice(2)] || mats.conc)(m); made.set(src, m); } return m; };
  const put = (n, M, tint = NEUTRAL, { sh = true, part = n } = {}) => { if (!A[n]) throw new Error('場景零件缺失：'+n); const k = n+(sh ? '' : '-'); let e = inst.get(k); if (!e) inst.set(k, e = { n, sh, m: [], t: [] }); e.m.push(M); e.t.push(...tint); };
  /* 影子替身：大量重複的精細零件改由縮一圈的方盒投影，主畫面不寫入顏色 */
  const ghosts = [], ghost = (M, w, h, d) => ghosts.push(M.clone().multiply(new THREE.Matrix4().makeTranslation(0, h/2, 0)).multiply(new THREE.Matrix4().makeScale(w-.16, h-.12, d-.18)));
  const flush = root => { let tri = 0;
    if (ghosts.length) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardNodeMaterial({ colorWrite: false, depthWrite: false }), ghosts.length); ghosts.forEach((M, i) => m.setMatrixAt(i, M)); m.castShadow = true; m.frustumCulled = false; m.renderOrder = -1; root.add(m); }
    /* 同材質的零件併成一個 BatchedMesh：逐件視錐剔除，陰影各級聯也各自剔除。識別色只有幾種，直接烤進頂點，每種顏色一份幾何。
       數量多又不投影的小件（碎冰、角錐）留在 InstancedMesh，一次畫完比較省 */
    const G = new Map(); for (const e of inst.values()) for (const q of A[e.n]) {
      const n = e.m.length, cnt = (q.geo.index ? q.geo.index.count : q.geo.attributes.position.count)/3, m = mat(q.mat), sh = e.sh && !/lamp|strip|glass/.test(q.mat.name); tri += cnt*n;
      if (n > 60 && !sh) { const g = new THREE.BufferGeometry(); for (const a in q.geo.attributes) g.setAttribute(a, q.geo.attributes[a]); g.setIndex(q.geo.index); g.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(e.t), 3)); const o = new THREE.InstancedMesh(g, m, n); e.m.forEach((M, i) => o.setMatrixAt(i, M)); o.receiveShadow = true; o.frustumCulled = false; o.matrixAutoUpdate = false; root.add(o); continue; }
      const id = m.uuid+sh+Object.keys(q.geo.attributes).sort(); let g = G.get(id); if (!g) G.set(id, g = { m, sh, L: new Map(), n: 0 }); g.n += n;
      e.m.forEach((M, i) => { const t = e.t.slice(i*3, i*3+3), k = q.geo.uuid+t; let x = g.L.get(k); if (!x) g.L.set(k, x = { geo: q.geo, t, M: [] }); x.M.push(M); });
    }
    for (const g of G.values()) {
      let v = 0, k = 0; for (const x of g.L.values()) { const o = x.geo, n = o.attributes.position.count, c = x.g = new THREE.BufferGeometry(), t = new Float32Array(n*3); for (let i = 0; i < n; i++) t.set(x.t, i*3); for (const a in o.attributes) c.setAttribute(a, o.attributes[a]); c.setAttribute('tint', new THREE.BufferAttribute(t, 3)); c.setIndex(o.index || new THREE.BufferAttribute(Uint32Array.from({ length: n }, (_, i) => i), 1)); v += n; k += c.index.count; }
      const b = new THREE.BatchedMesh(g.n, v, k, g.m); for (const x of g.L.values()) { const id = b.addGeometry(x.g); for (const M of x.M) b.setMatrixAt(b.addInstance(id), M); } b.sortObjects = false; b.frustumCulled = false; b.castShadow = g.sh; b.receiveShadow = true; b.matrixAutoUpdate = false; root.add(b);
    } return tri; };
  return { A, put, ghost, flush, mat };
}

/* 區域座標 → 世界：dx 沿寬、dz 沿深，a 是額外轉角 */
export const local = p => { const c = Math.cos(p.a), s = Math.sin(p.a); return (dx, dz, a = 0, y = 0, sc = [1, 1, 1]) => T(p.x+dx*c+dz*s, p.y+y, p.z-dx*s+dz*c, p.a+a, sc); };

/* 直牆：中段模組等分補滿，兩端各一支帶燈的端柱。end 是端柱寬、mod 是模組寬 */
export function wall(put, p, bay, cap, mod, end, col) { const M = local(p), L = p.w-end*2, n = Math.max(1, Math.round(L/mod)), w = L/n; for (let i = 0; i < n; i++) put(bay, M(-L/2+w*(i+.5), 0, 0, 0, [w/mod, 1, 1]), col); for (const s of [1, -1]) put(cap, M(s*L/2, 0, s > 0 ? 0 : Math.PI), col); }
/* 四個外角各一支護角。零件的角在 (+x, -z)，轉 90° 就換到下一個角 */
export function corners(put, p, w, d, h, col, part = 'guide', H = 9) { const M = local(p); for (const [x, z, a] of [[1, -1, 0], [-1, -1, Math.PI/2], [-1, 1, Math.PI], [1, 1, -Math.PI/2]]) put(part, M(x*w/2, z*d/2, a, 0, [1, h/H, 1]), col); }

/* 地面標線：用畫布以公尺作畫。紅＝白漆、綠＝黃漆、紅加綠＝隊色、藍＝第二種鋪面；另一張小圖是掩體腳邊的陰影與髒污 */
export function decal(map, hi, pad, draw) {
  const W = map.W+pad*2, D = map.D+pad*2, px = hi ? 16 : 8, mk = (k) => { const c = document.createElement('canvas'); c.width = Math.round(W*k); c.height = Math.round(D*k); const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.scale(k, k); g.translate(W/2, D/2); return [c, g]; };
  const tx = (c, a) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = a; return t; };
  const [c, g] = mk(px), WHITE = '#f00', YEL = '#0f0', TEAM = '#ff0', LANE = '#00f'; g.globalCompositeOperation = 'lighter'; g.textAlign = 'center'; g.textBaseline = 'middle';
  /* 疊加混色：同色重畫不會變色，不同通道互不干擾 */
  const pen = { g, WHITE, YEL, TEAM, LANE, rect: (x, z, w, d, f) => { g.fillStyle = f; g.fillRect(x-w/2, z-d/2, w, d); }, box: (x, z, w, d, l, f, a = 0) => { g.save(); g.translate(x, z); g.rotate(-a); g.strokeStyle = f; g.lineWidth = l; g.strokeRect(-w/2, -d/2, w, d); g.restore(); }, line: (pts, l, f, dash = []) => { g.strokeStyle = f; g.lineWidth = l; g.setLineDash(dash); g.beginPath(); pts.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z)); g.stroke(); g.setLineDash([]); }, ring: (x, z, r, l, f, dash = []) => { g.strokeStyle = f; g.lineWidth = l; g.setLineDash(dash); g.beginPath(); g.arc(x, z, r, 0, 7); g.stroke(); g.setLineDash([]); }, text: (s, x, z, h, f, a = 0) => { g.save(); g.translate(x, z); g.rotate(-a); g.fillStyle = f; g.font = `700 ${h}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`; g.fillText(s, 0, 0); g.restore(); }, hatch: (x, z, w, d, f, gap = 1.6, a = 0) => { g.save(); g.translate(x, z); g.rotate(-a); g.beginPath(); g.rect(-w/2, -d/2, w, d); g.clip(); g.strokeStyle = f; g.lineWidth = gap*.42; for (let q = -w-d; q < w+d; q += gap) { g.beginPath(); g.moveTo(q, -d/2); g.lineTo(q+d, d/2); g.stroke(); } g.restore(); }, arrow: (x, z, a, k, f) => { g.save(); g.translate(x, z); g.rotate(-a); g.scale(k, k); g.fillStyle = f; g.beginPath(); for (const [u, v] of [[-2, -.18], [.4, -.18], [.4, -.62], [2, 0], [.4, .62], [.4, .18], [-2, .18]]) g.lineTo(u, v); g.fill(); g.restore(); } };
  draw(pen);
  const [e, o] = mk(px/4); o.fillStyle = '#fff'; o.shadowColor = '#fff'; const off = 4000; for (const b of map.obs) { o.save(); o.translate(b.x, b.z); o.rotate(-Math.atan2(b.s, b.c)); for (const [bl, al] of [[1.1, .9], [3.4, .55]]) { o.shadowBlur = bl*px/4*2; o.shadowOffsetX = off; o.globalAlpha = al; o.beginPath(); if (b.r) o.arc(-off/(px/4), 0, b.r+.1, 0, 7); else o.rect(-b.hw-.1-off/(px/4), -b.hd-.1, b.hw*2+.2, b.hd*2+.2); o.fill(); } o.restore(); }
  const S = vec2(W, D), at = positionWorld.xz.div(S).add(.5), ins = step(max(abs(positionWorld.x).sub(W/2), abs(positionWorld.z).sub(D/2)), 0); return { ink: texture(tx(c, 16), at).rgb.mul(ins), occ: texture(tx(e, 4), at).r.mul(ins) };
}

/* 環狀遠山：極座標網格，near 是起點半徑，peak(θ, t, fbm) 回傳高度 */
export function ridge(r0, r1, nr, na, height, mat) {
  const P = [], I = []; for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const t = j/nr, r = r0+(r1-r0)*t**1.25, a = i/na*Math.PI*2; P.push(Math.cos(a)*r, height(Math.cos(a)*r, Math.sin(a)*r, t, a), Math.sin(a)*r); if (j < nr && i < na) { const k = j*(na+1)+i; I.push(k, k+1, k+na+1, k+1, k+na+2, k+na+1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = false; return m;
}
const hsh = (x, z) => { const s = Math.sin(x*127.1+z*311.7)*43758.5453; return s-Math.floor(s); }, vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), a = smooth(0, 1, x-i), b = smooth(0, 1, z-j); return (hsh(i, j)*(1-a)+hsh(i+1, j)*a)*(1-b)+(hsh(i, j+1)*(1-a)+hsh(i+1, j+1)*a)*b; };
export const fbm = (x, z, n = 4) => { let s = 0, a = .5, f = 1; for (let i = 0; i < n; i++) { s += a*vn(x*f, z*f); f *= 2.07; a *= .5; } return s; }, crag = (x, z, n = 5) => { let s = 0, a = .55, f = 1; for (let i = 0; i < n; i++) { s += a*(1-Math.abs(vn(x*f, z*f)*2-1)); f *= 2.03; a *= .48; } return s; };
/* 兩組旋轉取樣，蓋掉平鋪的重複感 */
export const twin = (n, k, srgb, w) => { const xz = positionWorld.xz; return mix(texture(tex(n, srgb), xz.mul(k)), texture(tex(n, srgb), vec2(xz.y.mul(-.83).add(xz.x.mul(.55)), xz.x.mul(.83).add(xz.y.mul(.55))).mul(k*.61)), smoothstep(-.18, .18, w)); };

/* ---------- 暖光：俯視光圖（rgb 照度、a 地面高度），遮擋用邏輯地圖的射線算。做法同 world_kiln.js，這份給雪地用 ---------- */
export function pools(map, src, cell, pad = 24) {
  const W = map.W+pad*2, D = map.D+pad*2, w = Math.ceil(W/cell), h = Math.ceil(D/cell), d = new Float32Array(w*h*4), X = i => (i+.5)*cell-W/2, Z = j => (j+.5)*cell-D/2; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[(j*w+i)*4+3] = map.H(X(i), Z(j));
  for (const s of src) { const [x0, y0, z0] = s.p, I = v => Math.max(0, Math.min(w-1, Math.floor((v+W/2)/cell))), J = v => Math.max(0, Math.min(h-1, Math.floor((v+D/2)/cell))); for (let j = J(z0-s.r); j <= J(z0+s.r); j++) for (let i = I(x0-s.r); i <= I(x0+s.r); i++) { const k = (j*w+i)*4, x = X(i), z = Z(j), y = d[k+3], dy = y0-y, R = Math.hypot(x-x0, dy, z-z0); if (R > s.r) continue; const q = s.i*(1-(R/s.r)**2)**2/(1+(R/(s.r*.32))**2)*(.35+.65*Math.max(0, dy)/R); if (q < .004 || map.ray(s.p, [x, y+.7, z]) !== null) continue; for (let c = 0; c < 3; c++) d[k+c] += q*s.c[c]; } }
  const o = new Uint16Array(d.length), half = THREE.DataUtils.toHalfFloat; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 4; c++) { const k = (j*w+i)*4+c; if (c === 3) { o[k] = half(d[k]); continue; } let a = 0, n = 0; for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) if (i+p >= 0 && i+p < w && j+q >= 0 && j+q < h) { const g = (2-Math.abs(p))*(2-Math.abs(q)); a += d[k+(q*w+p)*4]*g; n += g; } o[k] = half(a/n); }
  const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const p = positionWorld, N = normalWorldGeometry, S = vec2(W, D), c = texture(t, p.xz.add(N.xz.mul(1.1)).div(S).add(.5)); return c.rgb.mul(exp(max(p.y.sub(c.a).sub(3.2), 0).mul(-.20))).mul(clamp(N.y, 0, 1).mul(.4).add(.6)).mul(smoothstep(pad, pad*.4, max(abs(p.x).sub(map.W/2), abs(p.z).sub(map.D/2))));
}
/* 半透明卡片一律畫在 fx 場景，遮擋自己跟深度圖比；預乘 alpha，alpha=0 就是純加光 */
const deckOf = (n, fill) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n; for (const [k, a] of Object.entries(fill)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), a.length/n)); return g; };
const camR = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), camU = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);
function card(fx, geo, depth, pos, rgb, a, soft) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }), P = varying(pos); m.blending = THREE.CustomBlending; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(pos, 1)); const vz = cameraViewMatrix.mul(vec4(P, 1)).z, sz = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar), k = clamp(vz.sub(sz).div(soft).add(.5), 0, 1); m.fragmentNode = vec4(rgb.mul(k), a.mul(k)); const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = 1; fx.add(o);
}
/* 燈暈：[x, y, z, 半徑, r, g, b] */
export function halos(fx, H, depth) {
  const g = deckOf(H.length, { a: H.flatMap(h => h.slice(0, 4)), b: H.flatMap(h => h.slice(4)) }), A = attribute('a', 'vec4'), Q = attribute('position', 'vec3').xy, q = varying(Q), D = length(cameraPosition.sub(A.xyz)), k = max(length(q).oneMinus(), 0);
  card(fx, g, depth, A.xyz.add(camR.mul(Q.x).add(camU.mul(Q.y)).mul(A.w)), varying(attribute('b', 'vec3')).mul(pow(k, 2.6).add(pow(k, 9).mul(1.6))).mul(varying(smoothstep(3, 14, D).mul(exp(D.mul(-.0045))))), float(0), varying(A.w).mul(.8));
}
/* 飄雪：一箱跟著鏡頭循環的雪片，風速 wind，越近越淡以免糊住畫面 */
export function flurry(fx, n, box, wind, col, depth) {
  const r = rng(9), g = deckOf(n, { a: Array.from({ length: n*4 }, () => r()) }), A = attribute('a', 'vec4'), Q = attribute('position', 'vec3').xy, B = vec3(...box), sway = vec3(sin(time.mul(1.3).add(A.w.mul(40))), 0, sin(time.mul(1.1).add(A.w.mul(70)))).mul(.35), p0 = A.xyz.mul(B).add(vec3(...wind).mul(time).mul(A.w.mul(.5).add(.75))).add(sway).sub(cameraPosition).add(B.mul(.5)), rel = p0.sub(floor(p0.div(B)).mul(B)).sub(B.mul(.5)), c = cameraPosition.add(rel), s = A.w.mul(.022).add(.016), D = length(rel);
  card(fx, g, depth, c.add(camR.mul(Q.x).add(camU.mul(Q.y)).mul(s)), vec3(...col).mul(varying(smoothstep(1.5, 5, D).mul(smoothstep(box[0]*.5, box[0]*.3, D)))).mul(smoothstep(1, .3, length(varying(Q)))).mul(.8), smoothstep(1, .3, length(varying(Q))).mul(varying(smoothstep(1.5, 5, D).mul(smoothstep(box[0]*.5, box[0]*.3, D)))).mul(.6), float(.1));
}
export { rng };
