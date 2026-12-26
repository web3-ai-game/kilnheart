/* 材質庫：烘焙貼圖、可平鋪大件、舊幾何相容、地形、天空、霧。全部是 TSL 節點，WebGPU 與 WebGL2 共用。 */
import * as THREE from 'three/webgpu';
import { texture, uniform, uv, attribute, vec2, vec3, vec4, float, mix, smoothstep, clamp, max, min, abs, pow, exp, dot, sin, step, fract, length, normalize, select, positionWorld, positionLocal, normalLocal, normalWorld, normalWorldGeometry, normalView, normalMap, positionViewDirection, cameraPosition, triplanarTexture, equirectUV, cameraViewMatrix, time, fog, saturation, luminance, reflect, Fn, mx_noise_float } from 'three/tsl';
import { SLIM } from './build.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GL = new GLTFLoader(), texs = {}, glbs = {}, mats = {};
export const pending = [];
/* 低畫質檔把貼圖長寬砍半，手機記憶體才撐得住 */
let half = false; export const setHalf = v => { half = v; };
export function tex(name, srgb = false, small = false) {
  const key = small ? name+'@' : name; if (texs[key]) return texs[key]; const t = texs[key] = new THREE.Texture(), keep = name.startsWith('sky') || name === 'puff' || name.startsWith('fx'), cut = keep ? 0 : (half ? 1 : 0)+(small ? 1 : 0);
  t.flipY = false; t.anisotropy = half ? 4 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.ready = fetch(`assets/${SLIM && cut ? 'hq'[cut-1]+'/' : ''}${name}.webp`).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(async b => { const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; let i = await createImageBitmap(b, o); const w = Math.max(512, i.width >> cut); if (cut && !SLIM && w < i.width) { const j = await createImageBitmap(i, { ...o, resizeWidth: w, resizeHeight: i.height*w/i.width | 0, resizeQuality: 'high' }); i.close(); i = j; } t.image = i; t.needsUpdate = true; }).catch(e => console.error('貼圖缺失', name, e)); pending.push(t.ready); return t;
}
/* 每個物件自己的狀態：陣營色、受擊、過熱、損傷壓暗 */
const obj = (init, key) => uniform(init).onObjectUpdate(({ object }) => object.userData[key] ?? init);
const uTeam = obj(new THREE.Color(1, 1, 1), 'team'), uHit = obj(0, 'hit'), uHeat = obj(0, 'heat'), uTint = obj(1, 'tint');
/* 塗裝：三通道遮罩乘上「新色／出廠色」，貼圖裡的髒污、掉漆、明暗都保留 */
const uP = ['p0', 'p1', 'p2'].map(k => obj(new THREE.Color(1, 1, 1), k)), uFin = obj(new THREE.Vector2(1, 0), 'fin');
/* fin.y 的整數位夾帶改造階級：金屬度 + 2×階（0、1、2）；階級光 MK II 冰藍配銀、MK III 紫配金 */
const uTier = uFin.y.mul(.5).add(.001).floor(), uMet = uFin.y.sub(uTier.mul(2)), TIER = { ion: [[.16, .62, 1], [.46, .10, 1]], trim: [[.62, .68, .74], [.86, .46, .085]] };
/* 階級亮邊的強度：機庫 1，戰場光線暗，壓低才不會蓋掉塗裝與敵我色 */
export const uRim = uniform(1);
const fres = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 3);
const state = vec3(1, .85, .7).mul(uHit).mul(fres.mul(1.6).add(.25)).add(vec3(1, .22, .04).mul(uHeat).mul(fres.mul(2.2).add(.12)));
const GLN = vec2(1, -1);                                   // glTF 的 UV 往下長，法線 Y 要翻

/* 材質參數一律走 uniform，不寫死成常數：著色器文字相同的材質才會共用同一份編譯結果，一張圖少編二十幾份 */
export const u1 = v => uniform(v), u3 = a => uniform(new THREE.Vector3(...a));
const make = (f, k) => { const m = new THREE.MeshStandardNodeMaterial(); m.name = k; f(m); return m; };
const memo = (k, f) => mats[k] ||= make(f, k);
export const atlas = (name, small = false, paint = false) => memo('a_'+name+(small ? '@' : ''), m => {
  const u = uv(), o = texture(tex(name+'_m', false, small), u); m.side = THREE.DoubleSide; let c = texture(tex(name+'_c', true, small), u).rgb, ro = o.g, me = o.b, rim = null;
  if (paint) { const k = texture(tex(name+'_p', false, small), u).rgb, sum = clamp(k.r.add(k.g).add(k.b), 0, 1); c = c.mul(uP[0].mul(k.r).add(uP[1].mul(k.g)).add(uP[2].mul(k.b)).add(sum.oneMinus())); const on = clamp(uTier, 0, 1), hi = step(1.5, uTier), ed = k.b.mul(on), lum = clamp(luminance(c).mul(1.6).add(.55), .4, 1.25); c = mix(c, mix(u3(TIER.trim[0]), u3(TIER.trim[1]), hi).mul(lum), ed.mul(.8)); rim = mix(u3(TIER.ion[0]), u3(TIER.ion[1]), hi).mul(fres).mul(on).mul(hi.mul(-.12).add(.75)).mul(uRim); ro = mix(ro, clamp(ro.mul(uFin.x), .08, 1), sum); me = mix(me, uMet, sum.mul(uMet.greaterThan(.01).select(1, 0))); ro = mix(ro, ro.mul(.6).add(.06), ed); me = mix(me, 1, ed.mul(.9)); }
  if (/cliff|rock/.test(name)) { const d = luminance(triplanarTexture(texture(tex('t_cliff_c', true)), null, null, float(.16), positionWorld, normalWorldGeometry).rgb).mul(4.2).add(.18); c = c.mul(clamp(d, .3, 1.7)).mul(vec3(.92, .84, .76)); }
  m.colorNode = c.mul(uTint); m.aoNode = o.r; m.roughnessNode = ro; m.metalnessNode = me; m.normalNode = normalMap(texture(tex(name+'_n', false, small), u), GLN); m.emissiveNode = rim ? state.add(rim) : state; m.ready = Promise.all(['_c', '_m', '_n', ...(paint ? ['_p'] : [])].map(q => tex(name+q, q === '_c', small).ready));
});

const plain = {
  team: m => { m.colorNode = uTeam.mul(.30); m.roughness = .5; m.emissiveNode = uTeam.mul(1.1).add(state); },
  glow: m => { m.color.set(0x111111); m.emissiveNode = vec3(1, .62, .26).mul(5); },
  core: m => { m.color.set(0x0b0b0c); m.emissiveNode = pow(uTeam, 1.5).mul(uHeat.mul(1.6).add(2.6)); },
  heat: m => { m.color.set(0x120603); m.emissiveNode = vec3(1, .20, .04).mul(uHeat.mul(6).add(3)); },
  glass: m => { m.color.set(0x07090a); m.roughness = .07; m.metalness = .3; m.emissiveNode = vec3(.9, .5, .2).mul(.03); },
  bolt: m => { m.colorNode = vec3(.17, .155, .14).mul(uTint); m.roughness = .5; m.metalness = .85; },
};
/* 大件平鋪材質：UV 是公尺，頂點色是烘好的 AO；世界座標雜訊打散重複，垂直水漬往下流 */
export const macro = Fn(([p]) => mx_noise_float(p.mul(.11)).mul(.5).add(mx_noise_float(p.mul(.55)).mul(.28)).add(.5));
export function kit(m, name, k, { dirt = [.36, .27, .18], mix2 = null, tint = [1, 1, 1], stain = .5, metal = null, rust = 0, rough = 1 } = {}) {
  const u = uv().mul(k), blend = mix2 ? smoothstep(-.12, .12, mx_noise_float(positionWorld.mul(vec3(.16, .3, .16)))) : float(0); const pick = (q, g) => mix2 ? mix(texture(tex(name+q, g), u), texture(tex(mix2+q, g), u.mul(1.13)), blend) : texture(tex(name+q, g), u); const c = pick('_c', true).rgb, o = pick('_m', false), ao = attribute('color', 'vec4').r, n = macro(positionWorld), sw = mx_noise_float(positionWorld.mul(.5)).mul(.35), st = mx_noise_float(positionWorld.mul(vec3(1.1, .05, 1.1)).add(sw.mul(.3))).mul(.42).add(mx_noise_float(positionWorld.mul(vec3(4.7, .10, 4.7))).mul(.40)).add(mx_noise_float(positionWorld.mul(2.6)).mul(.16)).add(.5);
  let col = c.mul(vec3(...tint)).mul(n.mul(.7).add(.62)); const wall = float(1).sub(abs(normalWorldGeometry.y)), s = smoothstep(.50, .92, st).mul(wall).mul(stain);
  col = mix(col, col.mul(vec3(.34, .27, .21)), s); if (rust) { const r = smoothstep(.50, .74, st.mul(.55).add(n.mul(.5))).mul(rust); col = mix(col, vec3(.16, .062, .022).mul(n.add(.5)), r); }
  const dust = smoothstep(.55, .95, normalWorldGeometry.y).mul(smoothstep(.3, .7, n)); col = mix(col, vec3(...dirt), dust.mul(.6)).mul(ao.mul(.75).add(.25));
  m.colorNode = col; m.aoNode = o.r.mul(ao); m.roughnessNode = clamp(o.g.mul(rough).add(dust.mul(.3)), .05, 1); m.metalnessNode = metal === null ? o.b : float(metal); m.normalNode = normalMap(pick('_n', false), GLN.mul(1.35));
}
const kits = {
  conc: m => kit(m, 't_conc', .22, { mix2: 't_conc2', stain: .9, rust: .35, tint: [.66, .60, .54] }), conc2: m => kit(m, 't_conc2', .3, { stain: .7, tint: [.62, .57, .52] }), rust: m => kit(m, 't_rust', .5, { stain: .4, metal: .35 }),
  steel: m => kit(m, 't_plate', .8, { stain: .3, rust: .7, tint: [1.3, 1.25, 1.2] }), skin: m => kit(m, 't_paint', .5, { rust: 1, stain: .6, tint: [1.15, 1, .85] }), frame: m => kit(m, 't_rust', .6, { metal: .4 }), wood: m => kit(m, 't_dirt', .7),
  dark: m => { m.color.set(0x0c0b0a); m.roughness = .9; }, glow: m => { m.color.set(0x0a0f06); m.emissiveNode = vec3(.55, 1, .22).mul(2.6); }, heat: plain.heat, cool: m => { m.color.set(0x1a1c20); m.emissiveNode = vec3(.62, .82, 1).mul(4.5); },
  /* 螢幕：掃描線、欄位、跳動的長條，座標是公尺所以任何尺寸都能貼 */
  screen: m => { const u = uv(), c = u.mul(vec2(9, 14)).floor(), h = fract(sin(dot(c, vec2(12.99, 78.23)).add(time.mul(.35).add(c.y.mul(.37)).floor())).mul(43758.5)), bar = step(fract(u.x.mul(1.4).add(c.y.mul(.31))), h.mul(.8)).mul(step(.28, fract(u.y.mul(14)))).mul(step(.45, fract(c.y.mul(.618)))), grid = step(.965, fract(u.x.mul(2.2))).add(step(.95, fract(u.y.mul(2.2)))).mul(.25), scan = sin(u.y.mul(420)).mul(.12).add(.88); m.color.set(0x05070a); m.roughness = .25; m.emissiveNode = mix(vec3(.10, .32, .62), vec3(1, .52, .16), step(.8, h)).mul(bar.add(grid).add(.10)).mul(scan).mul(1.9); },
  lamp: m => { m.color.set(0x222222); m.emissiveNode = vec3(1, .74, .42).mul(7); },
  hazard: m => { kit(m, 't_paint', .5, { rust: .9, stain: .7 }); const s = step(.5, fract(uv().x.add(uv().y).mul(1.1))); m.colorNode = m.colorNode.mul(0).add(mix(vec3(.025), vec3(.55, .27, .03), s).mul(macro(positionWorld.mul(3)).mul(.8).add(.35))); },
};

/* 次世代機體：每台一色的能量導管，光往上流動。舊機的外掛件用琥珀色 */
const IONS = { amber: 0xffa040, mirage: 0x9a6bff, kitsune: 0x2fb4ff, ouro: 0x3dffa8, manti: 0xb8ff2a, pali: 0x38dcff, kraken: 0xff7a2a, obsid: 0xff2440, zenith: 0xffc62e }, GAIN = { obsid: .42, kraken: .7, mirage: .8 };
const ion = (k, r, g, b) => { const w = r*.3+g*.59+b*.11; plain['ion_'+k] = kits['ion_'+k] = m => { const f = pow(sin(positionLocal.y.mul(2.6).sub(time.mul(2.2))).mul(.5).add(.5), 6); m.color.set(0x050506); m.roughness = .4; m.emissiveNode = u3([r+w*.06, g+w*.06, b+w*.06]).mul(f.mul(2.2).add(2.4)).add(state); }; };
for (const [k, h] of Object.entries(IONS)) { const c = new THREE.Color(h).multiplyScalar(GAIN[k] || 1); ion(k, c.r, c.g, c.b); }
TIER.ion.forEach((c, i) => ion('mk'+(i+2), ...c));
/* MK II / III 外掛件：吃機體塗裝的三色（絕對色，見 mechview 的 mkPal），頂點色是烘好的 AO */
const bolt = (i, tint, ro, me) => m => { const o = attribute('color', 'vec4').r, n = mx_noise_float(positionLocal.mul(2.3)).mul(.5).add(.5); m.side = THREE.DoubleSide; m.colorNode = (i < 0 ? u3(tint) : uP[i]).mul(n.mul(.24).add(.84)).mul(o.mul(.6).add(.4)).mul(uTint); m.aoNode = o; m.roughnessNode = i < 0 ? n.mul(.12).add(u1(ro)) : clamp(n.mul(.12).add(u1(ro)).mul(uFin.x), .08, 1); m.metalnessNode = i < 0 ? u1(me) : max(u1(me), uMet); m.emissiveNode = state; };
Object.assign(kits, { mkp0: bolt(0, 0, .46, .3), mkp1: bolt(1, 0, .50, .4), mkp2: bolt(2, 0, .46, .3), mkf: bolt(-1, [.022, .025, .030], .40, .7), mks: bolt(-1, [.46, .47, .49], .46, 1), mkt2: bolt(-1, TIER.trim[0].map(v => v*.6), .48, 1), mkt3: bolt(-1, TIER.trim[1].map(v => v*.7), .46, 1) });

/* 讀 glb：同一張貼圖的面合併成一次繪製。kind='atlas' 用烘焙貼圖，'kit' 用平鋪材質 */
export async function model(name, kind = 'atlas', { small = false, paint = false, base = name } = {}) {
  return glbs[name] ||= GL.loadAsync(`assets/${name}.glb`).then(g => {
    const out = {}; g.scene.updateMatrixWorld(true);
    g.scene.traverse(o => { if (!o.isMesh) return; let root = o; while (root.parent && root.parent !== g.scene) root = root.parent; const b = out[root.name] ||= {}, mn = o.material.name === 'glow' && name.startsWith('gun_') ? 'core' : o.material.name, key = kind === 'kit' ? 'k_'+mn : plain[mn] ? 'p_'+mn : 'a_'+name, geo = o.geometry; for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', ...(kind === 'kit' ? ['color'] : [])].includes(a)) geo.deleteAttribute(a); geo.applyMatrix4(o.matrixWorld); (b[key] ||= []).push(geo); });
    for (const k in out) out[k] = Object.entries(out[k]).map(([key, gs]) => ({ geo: gs.length > 1 ? mergeGeometries(gs) : gs[0], mat: key[0] === 'a' ? atlas(base, small, paint) : key[0] === 'p' ? memo(key, plain[key.slice(2)]) : memo(key, kits[key.slice(2)] || kits.conc) }));
    return out;
  });
}

/* 釋放一個模型：貼圖、材質、幾何都還給顯示卡。機庫一台一台換著看時要靠它 */
export async function drop(name, base = name, small = false) {
  const g = glbs[name]; if (!g) return []; delete glbs[name]; const out = Object.values(await g).flat(), k = 'a_'+base+(small ? '@' : '');
  if (!Object.keys(glbs).some(n => n !== name && (n === base || n === base+'_lo') && small === n.endsWith('_lo'))) { mats[k]?.dispose(); delete mats[k]; for (const q of ['_c', '_m', '_n', '_p']) { const t = base+q+(small ? '@' : ''); texs[t]?.dispose(); texs[t]?.image?.close?.(); delete texs[t]; } }
  for (const p of out) p.geo.dispose(); return out;
}

/* 還沒重製的機體與地圖：沿用程序幾何，但換成三向投影的真實鏽蝕與漆面貼圖 */
export const legacy = () => memo('legacy', m => {
  const c = attribute('acol', 'vec4'), a = attribute('amat', 'vec4'), pat = a.z.mul(255).round(), P = positionLocal, N = normalLocal; const base = mix(pow(c.rgb, vec3(2.2)), uTeam.mul(.5), a.w);
  const is = (...v) => v.map(x => abs(pat.sub(x)).lessThan(.5)).reduce((p, q) => p.or(q)); const big = is(3, 4, 5, 7, 10, 11, 12), sc = select(big, float(.18), float(.42));
  const t = triplanarTexture(texture(tex('t_rust_c', true)), null, null, sc, P, N).rgb, g = triplanarTexture(texture(tex('t_conc_c', true)), null, null, sc.mul(.8), P, N).rgb, n = mx_noise_float(P.mul(.7)).mul(.5).add(mx_noise_float(P.mul(3.1)).mul(.3)).add(.5);
  const paint = is(1, 2, 6, 8, 11, 12), chip = smoothstep(.60, .66, n.add(luminance(t).mul(.7))).mul(select(paint, 1, 0)); const stripe = step(.5, fract(P.x.add(P.y).add(P.z).mul(1.1)));
  let col = base.mul(select(paint, luminance(g).mul(2.2).add(.15), select(big, g.mul(2.6), vec3(1)))); col = select(is(9), mix(vec3(.02), vec3(.55, .27, .03), stripe), col); col = mix(col, t.mul(.8), chip); col = mix(col, col.mul(.45), smoothstep(.45, .2, n).mul(.7));
  const joint = vec2(fract(P.x.div(.92).add(.5)).sub(.5).abs(), fract(P.y.div(.74).add(.3)).sub(.5).abs()), seam = smoothstep(.478, .492, max(joint.x, joint.y)).mul(select(is(1, 2, 8), 1, 0)); col = col.mul(seam.mul(-.65).add(1));
  m.colorNode = col.mul(uTint); m.roughnessNode = clamp(mix(a.x.mul(.8).add(n.mul(.35)), .85, chip), .12, 1); m.metalnessNode = a.y.mul(.8).mul(chip.oneMinus()); m.emissiveNode = mix(pow(c.rgb, vec3(2.2)), uTeam, a.w).mul(c.a).mul(4).add(state);
});

/* 鹽澤地表：乾裂泥、碎石土、沙、岩壁，按坡度與雜訊混合；近池邊變濕 */
export const uPool = [[0, 0, 25], [58, 34, 17], [-58, -34, 17]];
export const ground = () => memo('ground', m => {
  const p = positionWorld, xz = p.xz, G = normalWorldGeometry, w1 = mx_noise_float(p.mul(vec3(.030, 0, .030))), w2 = mx_noise_float(p.mul(vec3(.13, 0, .13))), w3 = mx_noise_float(p.mul(vec3(.6, 0, .6)));
  const two = (n, k, srgb) => mix(texture(tex(n, srgb), xz.mul(k)), texture(tex(n, srgb), vec2(xz.y.mul(-.83).add(xz.x.mul(.55)), xz.x.mul(.83).add(xz.y.mul(.55))).mul(k*.61)), smoothstep(-.18, .18, w2));   // 兩組旋轉取樣，蓋掉重複感
  let wet = float(0); for (const [x, z, r] of uPool) wet = max(wet, smoothstep(r*1.0, r*.60, length(xz.sub(vec2(x, z))).add(w2.mul(5)))); const steep = smoothstep(.80, .62, G.y), out = smoothstep(4, 16, max(abs(p.x).sub(115), abs(p.z).sub(85)));
  const mudK = smoothstep(-.10, .16, w1.add(w2.mul(.45))).mul(out.oneMinus()), sandK = smoothstep(.02, .3, w1.mul(-1).add(w2.mul(.5)));
  let c = two('t_dirt_c', .20, true).rgb.mul(vec3(.92, .86, .78)), a = two('t_dirt_m', .20), n = two('t_dirt_n', .20).xyz;
  c = mix(c, two('t_sand_c', .24, true).rgb.mul(vec3(1.0, .93, .82)), sandK); a = mix(a, two('t_sand_m', .24), sandK); n = mix(n, two('t_sand_n', .24).xyz, sandK);
  c = mix(c, two('t_mud_c', .13, true).rgb.mul(vec3(.96, .95, .92)), mudK); a = mix(a, two('t_mud_m', .13), mudK); n = mix(n, two('t_mud_n', .13).xyz, mudK);
  const rk = triplanarTexture(texture(tex('t_cliff_c', true)), null, null, float(.10), p, G).rgb; c = mix(c, rk.mul(vec3(.82, .78, .74)), steep); a = mix(a, vec4(1, .92, 0, 1), steep); n = mix(n, vec3(.5, .5, 1), steep.mul(.8));
  c = c.mul(w1.mul(.45).add(w3.mul(.14)).add(.80)); const puddle = smoothstep(.55, .8, wet.add(w3.mul(.18))); c = mix(c, c.mul(vec3(.36, .34, .27)), wet); c = mix(c, vec3(.045, .05, .028), puddle.mul(.6));
  m.colorNode = c; m.roughnessNode = mix(mix(a.g, .45, wet.mul(.8)), .10, puddle); m.metalness = 0; m.aoNode = a.r;
  const t = n.mul(2).sub(1).mul(mix(1.25, .15, puddle)); m.normalNode = normalize(vec3(G.x.add(t.x), G.y, G.z.sub(t.y))).transformDirection(cameraViewMatrix);
});



/* 酸液池 */
export const acid = () => memo('acid', m => {
  const p = positionWorld, wave = (s, v, o) => mx_noise_float(vec3(p.x.mul(s).add(o), p.z.mul(s), time.mul(v))), n = normalize(vec3(wave(.9, .4, 0).mul(.05).add(wave(3.4, .8, 3).mul(.05)).add(wave(9, 1.3, 7).mul(.035)), 1, wave(.9, .4, 31).mul(.05).add(wave(3.4, .8, 43).mul(.05)).add(wave(9, 1.3, 57).mul(.035))));
  let rim = float(0); for (const [x, z, r] of uPool) rim = max(rim, smoothstep(r*.70, r*.44, length(p.xz.sub(vec2(x, z))).add(wave(.35, .01, 5).mul(4))));
  const f = wave(.33, .03, 11).add(wave(1.1, .05, 17).mul(.5)).add(wave(4.2, .06, 23).mul(.28)), scum = clamp(smoothstep(.30, .46, f).add(rim.oneMinus().mul(smoothstep(-.6, -.1, f))), 0, 1), mud = texture(tex('t_sand_c', true), p.xz.mul(.35)).rgb;
  m.normalNode = normalize(mix(n, vec3(0, 1, 0), scum.mul(.6))).transformDirection(cameraViewMatrix); m.colorNode = mix(vec3(.010, .016, .005), mud.mul(vec3(.42, .42, .16)), scum.mul(.85)); m.roughnessNode = mix(.035, .8, scum); m.emissiveNode = vec3(.10, .20, .02).mul(scum.oneMinus()).mul(.05);
});

/* 光柱：u 沿光的方向淡出，v 是橫向位置 */
export const shaft = () => { const u = uv(), n = mx_noise_float(vec3(positionWorld.x.mul(1.3), time.mul(.05), positionWorld.y.mul(.25))).mul(.5).add(.6), e = smoothstep(0, .25, u.y).mul(smoothstep(1.02, .7, u.y)); return vec3(1, .66, .34).mul(pow(u.x.oneMinus(), 1.6)).mul(e).mul(n).mul(.16); };

/* 天空 + 霧：霧色跟著太陽方向變暖，地平線與地面在同一個霧色收邊 */
export function sky(scene, E) {
  const rot = uniform(E.skyRot), sun = vec3(...new THREE.Vector3(...E.sun).normalize().toArray()), fc = vec3(...E.fog), sc = vec3(...E.fogSun);
  const inscat = d => mix(fc, sc, pow(clamp(dot(d, sun), 0, 1), 5).mul(.75).add(pow(clamp(dot(d, sun), 0, 1), 40).mul(.25)));
  const T = tex(E.sky, true); T.generateMipmaps = false; T.minFilter = THREE.LinearFilter;
  const d = normalize(normalWorldGeometry), e = equirectUV(d), s = texture(T, vec2(fract(e.x.add(rot)), clamp(e.y.oneMinus().div(.53), .002, .97))).rgb;
  scene.backgroundNode = mix(inscat(d), mix(vec3(luminance(s)), s, E.sat).mul(vec3(...E.skyGain)), smoothstep(-.005, .13, d.y)).add(vec3(...E.fogSun).mul(smoothstep(.99972, .99988, dot(d, sun))).mul(12));
  const v = positionWorld.sub(cameraPosition), D = length(v), hgt = exp(max(positionWorld.y, 0).mul(-E.fogH)); const f = float(1).sub(exp(pow(D.mul(E.fogD), 1.35).negate())), low = float(1).sub(exp(D.mul(-E.fogLow))).mul(hgt).mul(.6);
  scene.fogNode = fog(inscat(normalize(v)), clamp(max(f, low), 0, .985));
  return new HDRLoader().loadAsync(`assets/${E.sky}.hdr`).then(t => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = t; scene.environmentRotation.set(0, E.skyRot * Math.PI * 2, 0); scene.environmentIntensity = E.ibl; });
}
/* 材質庫（assets/stock，清單見 index.json）：任何平鋪大件都能直接用。m 是一張圖蓋幾公尺，opt 同 kit */
export const stock = (name, m = 2.5, opt = {}) => memo('s_'+name+JSON.stringify(opt), t => kit(t, 'stock/'+name, 1/m, { stain: .35, ...opt }));
