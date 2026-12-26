/* Three.js 渲染器：對外介面與舊 gl.js 相同（mesh / render / p / project / loadSky / lights）。
   管線：CSM 陰影 → 場景 MRT(色/法線/速度) → GTAO → TRAA → 粒子 → bloom → AgX 調色。低畫質檔關掉 AO 與 TRAA，改 MSAA。 */
import * as THREE from 'three/webgpu';
import { pass, mrt, output, velocity, normalView, packNormalToRGB, unpackRGBToNormal, sample, vec2, vec3, vec4, float, uniform, attribute, texture, uv, screenUV, mix, smoothstep, clamp, max, min, abs, pow, exp, length, normalize, cross, cos, sin, select, Fn, cameraProjectionMatrix, cameraViewMatrix, cameraPosition, cameraNear, cameraFar, perspectiveDepthToViewZ, positionWorld, normalWorld, dot, renderOutput, luminance, fract, floor, time, varying, positionView } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { legacy, sky, tex, setHalf } from './look.js';
import { xform } from './math.js';

const PMAX = 6144, NL = 5;
export const TOUCH = matchMedia('(pointer: coarse)').matches;

export class Renderer {
  constructor(cv) { this.cv = cv; this.scale = 1; this.lights = []; this.exposure = 1; this.dmg = 0; this.pd = new Float32Array(PMAX * 12); this.pn = 0; this.used = new Set(); this.VP = new Float32Array(16); const q = new URLSearchParams(location.search).get('q'); this.hi = q ? q === 'hi' : !TOUCH; this.maxDpr = this.hi ? 2 : 1.5; }
  async init() {
    const r = this.r = new THREE.WebGPURenderer({ canvas: this.cv, antialias: false, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).get('gl') === '1' }); await r.init(); r.setPixelRatio(1); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; this.api = r.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2'; if (this.api === 'WebGL2' && !new URLSearchParams(location.search).has('q')) { this.hi = false; this.maxDpr = 1.5; }
    setHalf(!this.hi); const C = this.cam = new THREE.PerspectiveCamera(55, 1, .3, 1400), upm = C.updateProjectionMatrix; C.sh = 0; C.updateProjectionMatrix = () => { upm.call(C); if (C.sh) { C.projectionMatrix.elements[9] -= C.sh; C.projectionMatrixInverse.copy(C.projectionMatrix).invert(); } };      // sh：把畫面中心往上移，直向時少看一點天空
    this.views = {}; this.resize(2, 2);
  }
  /* 每種環境（鹽澤、機庫…）一個獨立場景，各自的光、天空、後製管線 */
  view(key, E) {
    if (this.views[key]) return this.views[key];
    const s = new THREE.Scene(), v = this.views[key] = { s, E, pool: new Map(), pts: [] };
    const L = v.sun = new THREE.DirectionalLight(new THREE.Color(...E.sunCol), 1), d = new THREE.Vector3(...E.sun).normalize(); L.position.copy(d).multiplyScalar(200); L.castShadow = true; L.shadow.mapSize.set(this.hi ? 2048 : 1024, this.hi ? 2048 : 1024); L.shadow.bias = -.0006; L.shadow.normalBias = E.nbias ?? .05; L.shadow.camera.near = 1; L.shadow.camera.far = 620; s.add(L, L.target);
    if (E.shadowR) { const c = L.shadow.camera; c.left = c.bottom = -E.shadowR; c.right = c.top = E.shadowR; } else { v.csm = new CSMShadowNode(L, { cascades: this.hi ? 3 : 2, maxFar: this.hi ? 190 : 110, mode: 'practical', lightMargin: 160 }); v.csm.fade = true; L.shadow.shadowNode = v.csm; }
    for (let i = 0; i < NL; i++) { const p = new THREE.PointLight(0xffffff, 0, 20, 1.6); v.pts.push(p); s.add(p); }
    if (E.sky) v.ready = sky(s, E); else { s.backgroundNode = vec3(...(E.bg || [0, 0, 0])); v.ready = Promise.resolve(); }
    v.fx = new THREE.Scene(); v.root = new THREE.Group(); s.add(v.root); return v;
  }
  post(v) {
    const { s, E, fx } = v, cam = this.cam, P = v.pipe = new THREE.RenderPipeline(this.r), sp = pass(s, cam, { samples: this.hi ? 0 : 4 }); let col, depth;
    if (this.hi) {
      sp.setMRT(mrt({ output, normal: packNormalToRGB(normalView), velocity })); sp.getTexture('normal').type = THREE.UnsignedByteType; const vt = sp.getTexture('velocity'); vt.type = THREE.HalfFloatType; vt.format = THREE.RGFormat;
      col = sp.getTextureNode('output'); depth = sp.getTextureNode('depth'); const nt = sp.getTextureNode('normal'), A = ao(depth, sample(u => unpackRGBToNormal(nt.sample(u))), cam); A.resolutionScale = .5; A.useTemporalFiltering = true; A.radius.value = E.aoR ?? 1.6; A.scale.value = 1.25; A.samples.value = 12;
      const k = mix(1, A.getTextureNode().sample(screenUV).r, .88); const TA = traa(vec4(col.rgb.mul(k), 1), depth, sp.getTextureNode('velocity'), cam); col = TA;
      /* 遠景失焦：只糊焦點後面的東西，取樣點自己不失焦的就不算進來，主角邊緣才不會暈開 */
      if (E.dof) { const tn = TA.getTextureNode(), [r0, r1, R0] = E.dof, F = v.focus = uniform(12), coc = u => smoothstep(r0, r1, perspectiveDepthToViewZ(depth.sample(u).r, cameraNear, cameraFar).negate().sub(F)); col = Fn(() => { const c0 = coc(screenUV).toVar(), a = vec4(tn.sample(screenUV).rgb, 1).toVar(), j = fract(sin(dot(screenUV, vec2(913.7, 691.3))).mul(43758.5)).mul(6.283); for (let i = 1; i <= 22; i++) { const q = Math.sqrt(i/22), t = i*2.39996, th = j.mul(.12).add(t), o = vec2(cos(th), sin(th)).mul(q*R0).mul(c0).mul(vec2(1, cam.aspect)).mul(.5625), uu = screenUV.add(o), w = coc(uu).add(.02), s = tn.sample(uu).rgb; a.addAssign(vec4(min(s, vec3(6)).mul(w), w)); } return vec4(a.rgb.div(a.a), 1); })(); }
    } else { col = sp.getTextureNode('output'); depth = sp.getTextureNode('depth'); }
    this.particles(v, depth); v.late?.(depth); const fq = pass(fx, cam), fp = fq.getTextureNode('output'); v.passes = [sp, fq]; const hdr = col.rgb.mul(fp.a.oneMinus()).add(fp.rgb), bl = bloom(vec4(hdr, 1), E.bloom ?? .22, .65, 1.15);
    const u = v.u = { dmg: uniform(0), exp: uniform(1) }; const grade = Fn(() => {
      let c = clamp(hdr.add(bl.rgb), 0, 24).mul(u.exp).toVar(); c.assign(renderOutput(vec4(c, 1), THREE.AgXToneMapping, THREE.SRGBColorSpace).rgb); const l = luminance(c);
      c.assign(mix(vec3(l), c, E.satur ?? 1.28)); c.assign(clamp(c.sub(.5).mul(E.contrast ?? 1.38).add(.5).add(E.lift ?? -.02), 0, 1)); c.assign(mix(c.mul(vec3(.99, 1.0, 1.0)), c.mul(vec3(1.03, 1.0, .955)), smoothstep(.15, .75, l)));
      const q = length(screenUV.sub(.5).mul(vec2(1, .85))); c.mulAssign(smoothstep(.40, .98, q).mul(.42).oneMinus()); c.assign(mix(c, vec3(.55, .05, .015), smoothstep(.42, .85, q).mul(u.dmg).mul(.7)));
      const g = fract(sin(dot(screenUV.mul(vec2(1013.7, 791.3)).add(fract(time.mul(7.13))), vec2(12.9898, 78.233))).mul(43758.5453)).sub(.5); return vec4(c.add(g.mul(.026).mul(l.oneMinus().mul(.7).add(.3))), 1);
    }); P.outputColorTransform = false; P.outputNode = grade(); return P;
  }
  particles(v, depth) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); const ib = v.ib = new THREE.InstancedInterleavedBuffer(this.pd, 12); ib.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < 3; i++) g.setAttribute('a'+i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)); g.instanceCount = 0; v.pg = g;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }); m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    /* a2.w 是型別：0 光點 1 煙 2 貼地環 2.2 細環 3 曳光；20+ 發光圖 40+ 受光煙塵與碎塊 60+ 貼花 80+ 發光貼花 100+ 長條發光 120+ 長條煙，個位數是 fx_atlas 的格號（見 fx.js） */
    const a0 = attribute('a0', 'vec4'), a1 = attribute('a1', 'vec4'), a2 = attribute('a2', 'vec4'), Q = attribute('position', 'vec3').xy, T = a2.w, gt = (v, k) => v.greaterThan(k), camR = vec3(cameraViewMatrix[0].x, cameraViewMatrix[1].x, cameraViewMatrix[2].x), camU = vec3(cameraViewMatrix[0].y, cameraViewMatrix[1].y, cameraViewMatrix[2].y);
    const wp = Fn(() => {
      const p = a0.xyz.toVar(), d = a2.xyz, D = length(cameraPosition.sub(p)), side = normalize(cross(d.add(vec3(0, .0001, 0)), cameraPosition.sub(p))), st = p.add(d.mul(Q.x.mul(.5).add(.5))).add(side.mul(Q.y.mul(max(a0.w, D.mul(.0024))))), ring = p.add(vec3(Q.x, 0, Q.y).mul(a0.w)), c = cos(a2.x), sn = sin(a2.x), q = vec2(c.mul(Q.x).sub(sn.mul(Q.y)), sn.mul(Q.x).add(c.mul(Q.y)));
      const tall = select(gt(T, 19.5).and(gt(T, 39.5).not()).and(gt(a2.y, .01)), a2.y, 1), bb = p.add(camR.mul(q.x).add(camU.mul(q.y).mul(tall)).mul(a0.w));
      const n = normalize(vec3(a2.y, max(float(1).sub(a2.y.mul(a2.y)).sub(a2.z.mul(a2.z)), 0).sqrt(), a2.z)), tx = normalize(cross(select(gt(abs(n.z), .8), vec3(1, 0, 0), vec3(0, 0, 1)), n)), dc = p.add(tx.mul(q.x).add(cross(n, tx).mul(q.y)).mul(a0.w)).add(n.mul(.06));
      return select(gt(T, 99.5), st, select(gt(T, 59.5), dc, select(gt(T, 19.5), bb, select(gt(T, 2.5), st, select(gt(T, 1.5), ring, bb)))));
    })();
    const W = varying(wp), vq = varying(Q), vc = varying(a1), vt = varying(T), v2 = varying(a2.xyz), vs = varying(a0.w), vk = varying(select(gt(T, 19.5), T.add(.01).mod(20).floor(), floor(fract(a2.x.mul(7.31)).mul(3)))); m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(wp, 1));
    const sun = normalize(vec3(...v.E.sun)), sc = vec3(...v.E.sunCol), amb = vec3(...(v.E.amb || [.4, .4, .45]));
    m.fragmentNode = Fn(() => {
      const r = length(vq), k = vk.add(.01).floor(), vz = cameraViewMatrix.mul(vec4(W, 1)).z, sz = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar), dz = vz.sub(sz), line = gt(vt, 99.5).or(gt(vt, 1.5).and(gt(vt, 19.5).not())), soft = clamp(dz.div(select(line, float(.35), min(vs.mul(.5), 2.5).add(.12))).add(select(line, 1, 0)), 0, 1).mul(select(gt(vz, sz.sub(select(line, float(.25), float(0)))), 1, 0));
      const uvq = vec2(vq.x.mul(.5).add(.5), float(.5).sub(vq.y.mul(.5))).clamp(.012, .988), P = texture(tex('fx_atlas'), uvq.add(vec2(k.mod(4), floor(k.div(4)))).mul(.25)), pg = select(k.lessThan(3.5), 0, P.g), n2 = P.gb.mul(2).sub(1), c = cos(v2.x), s = sin(v2.x), nw = camR.mul(c.mul(n2.x).sub(s.mul(n2.y))).add(camU.mul(s.mul(n2.x).add(c.mul(n2.y)))), lit = amb.add(sc.mul(clamp(dot(nw, sun).mul(.75).add(.34), 0, 1).mul(.46)));
      const near = smoothstep(2.5, 9, vz.negate()), sa = clamp(P.r.mul(1.1).mul(vc.a), 0, 1).mul(near).mul(soft), smoke = vec4(vc.rgb.mul(lit).mul(sa), sa);
      const glow = pow(max(r.oneMinus(), 0), 2.2), hue = pow(vc.rgb, vec3(1.9)), light = vec4(mix(hue, vc.rgb, glow).mul(glow).mul(vc.a).mul(soft), glow.mul(min(vc.a, 1)).mul(soft).mul(.8)), beam = abs(vq.y).oneMinus(), tq = pow(beam, 1.6).mul(smoothstep(-1, .6, vq.x)).mul(soft), tr = vec4(mix(hue, mix(vc.rgb, vec3(1, .95, .85), .35), smoothstep(.55, .95, beam)).mul(tq).mul(vc.a), tq.mul(min(vc.a, 1)).mul(.85)), thin = gt(vt, 2.1), ra = smoothstep(select(thin, .955, .7), select(thin, .98, .93), r).mul(smoothstep(1, select(thin, .985, .95), r)), ring = vec4(vc.rgb.mul(ra).mul(vc.a).mul(soft), ra.mul(min(vc.a, 1)).mul(soft).mul(.45));
      /* 發光圖：G 通道往白熱推 */
      const E = mix(hue, vc.rgb, smoothstep(.35, .95, P.r)).mul(P.r.add(pg.mul(.8))).add(vec3(.9, .8, .62).mul(pg).mul(luminance(vc.rgb)).mul(.7)).mul(vc.a), tong = select(gt(k, 3.5).and(gt(k, 5.5).not()).and(gt(vt, 39.5).not()), 1, 0), fa = soft.mul(mix(select(k.lessThan(5.5), 0, .35), 1, near)), add = vec4(E.mul(fa), clamp(P.r.mul(1.3), 0, 1).mul(min(vc.a, 1)).mul(tong.mul(.85).add(tong.oneMinus().mul(.8))).mul(fa));
      /* 受光煙塵：v2.y 是溫度，密處熱、邊緣先冷；v2.z 是侵蝕門檻，越大越碎 */
      const chunk = gt(k, 9.5), dn = smoothstep(v2.z, v2.z.add(.38), P.r), th = clamp(v2.y.mul(P.r.mul(.86).add(n2.y.mul(.34)).add(n2.x.mul(.12)).add(.20)), 0, 1.5), heat = vec3(th.mul(1.5), pow(th, 2.3).mul(.52), pow(th, 4.4).mul(.10)).mul(smoothstep(.12, .6, th)).mul(1.9), la = clamp(select(chunk, P.r.mul(vc.a), dn.mul(vc.a)), 0, 1).mul(mix(near, 1, select(chunk, 1, 0))).mul(soft), litc = vec4(mix(vc.rgb.mul(lit), vc.rgb.mul(P.g).mul(amb.add(sc.mul(.3))), select(chunk, 1, 0)).add(heat).mul(la), la);
      /* 貼花：只貼在深度接近的表面上，懸空與被遮住的部分淡掉 */
      const tol = vz.negate().mul(.006).add(.30), fit = select(k.equal(8).or(k.equal(14)), select(gt(dz, -.3), 1, 0), smoothstep(tol.mul(-2), tol.negate(), dz).mul(smoothstep(tol.mul(2).add(.5), tol.add(.15), dz))), da = P.r.mul(vc.a).mul(fit), dec = vec4(mix(vc.rgb, vc.rgb.mul(2.6).add(.05), select(k.equal(13), P.g, 0)).mul(da), da), gdec = vec4(E.mul(fit), 0);
      const y2 = vq.y.mul(vq.y), bar = gt(k, 15.5), jet = vec4(select(bar, hue.mul(exp(y2.mul(-7)).mul(.7)).add(mix(vc.rgb, vec3(luminance(vc.rgb)), .55).mul(exp(y2.mul(-70)))).mul(vc.a), E).mul(soft), select(bar, exp(y2.mul(-9)).mul(.75), P.r.mul(.6)).mul(min(vc.a, 1)).mul(soft)), ja = clamp(dn.mul(vc.a), 0, 1).mul(near).mul(soft), jlt = vec4(vc.rgb.mul(amb.add(sc.mul(.22))).mul(ja), ja);
      return select(gt(vt, 119.5), jlt, select(gt(vt, 99.5), jet, select(gt(vt, 79.5), gdec, select(gt(vt, 59.5), dec, select(gt(vt, 39.5), litc, select(gt(vt, 19.5), add, select(gt(vt, 2.5), tr, select(gt(vt, 1.5), ring, select(gt(vt, .5), smoke, light)))))))));
    })();
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; v.fx.add(mesh);
    /* 隱形與護盾：只畫邊緣光 */
    const gm = v.ghost = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }); gm.blending = THREE.CustomBlending; gm.blendSrc = THREE.OneFactor; gm.blendDst = THREE.OneMinusSrcAlphaFactor; const team = uniform(new THREE.Color()).onObjectUpdate(({ object }) => object.userData.team || new THREE.Color(1, 1, 1)), al = uniform(.2).onObjectUpdate(({ object }) => object.userData.alpha ?? .2);
    gm.fragmentNode = Fn(() => { const e = pow(abs(dot(normalize(normalWorld), normalize(cameraPosition.sub(positionWorld)))).oneMinus(), 2), vis = select(positionView.z.greaterThan(perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar)), 1, 0); return vec4(team.mul(e.mul(1.1).add(.12)).mul(al.mul(2).add(.15)), al.mul(e.mul(.6).add(.2))).mul(vis); })();
  }
  mesh(geo) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(geo.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(geo.nor), 3)); g.setAttribute('acol', new THREE.BufferAttribute(new Uint8Array(geo.col), 4, true)); g.setAttribute('amat', new THREE.BufferAttribute(new Uint8Array(geo.mat), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(geo.idx), 1)); return { prims: [{ geo: g, mat: legacy() }] }; }
  loadSky() { return Promise.resolve(true); }
  resize(w, h) { if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.r.setSize(w, h, false); this.cam.aspect = w / h; }
  /* 桌機普通螢幕（dpr 1）也多畫三成再縮回來，邊緣才利；總像素有上限，4K 螢幕不會爆 */
  autosize() { const px = this.cv.clientWidth * this.cv.clientHeight || 1, d = Math.min(Math.max(devicePixelRatio || 1, this.hi ? 1.3 : 1), this.maxDpr, Math.sqrt((this.hi ? 6e6 : 2.2e6) / px)) * this.scale; this.resize(Math.max(2, Math.round(this.cv.clientWidth * d)), Math.max(2, Math.round(this.cv.clientHeight * d))); }
  p(x, y, z, size, r, g, b, a, sx = 0, sy = 0, sz = 0, type = 0) { if (this.pn >= PMAX) return; this.pd.set([x, y, z, size, r, g, b, a, sx, sy, sz, type], this.pn++ * 12); }
  /* items → 重複使用的 Mesh；同一物件跨幀對到同一個 Mesh，速度緩衝才準 */
  sync(v, items) {
    for (const q of v.pool.values()) q.n = q.g = 0;
    for (const it of items) for (const pr of it.mesh.prims) {
      let q = v.pool.get(pr); if (!q) v.pool.set(pr, q = { a: [], b: [], n: 0, g: 0 }); const gh = it.alpha < 1, L = gh ? q.b : q.a, i = gh ? q.g++ : q.n++; let o = L[i];
      if (!o) { o = L[i] = new THREE.Mesh(pr.geo, gh ? v.ghost : pr.mat); o.matrixAutoUpdate = false; o.frustumCulled = false; o.castShadow = o.receiveShadow = !gh; (gh ? v.fx : v.s).add(o); }
      o.visible = true; o.matrix.fromArray(it.m); o.matrixWorldNeedsUpdate = true; const u = o.userData; (u.team ||= new THREE.Color()).setRGB(...(it.team || [1, 1, 1])); u.hit = it.hit || 0; u.heat = it.heat || 0; u.tint = it.tint ? it.tint[0] : 1; u.alpha = it.alpha; const pl = it.pal; if (u.pl !== pl) { u.pl = pl; for (let k = 0; k < 3; k++) (u['p'+k] ||= new THREE.Color()).setRGB(...(pl ? pl.p[k] : [1, 1, 1])); (u.fin ||= new THREE.Vector2()).set(...(pl ? pl.fin : [1, 0])); } o.castShadow = !gh && !it.noShadow;
    }
    for (const q of v.pool.values()) { for (let i = q.n; i < q.a.length; i++) q.a[i].visible = false; for (let i = q.g; i < q.b.length; i++) q.b[i].visible = false; }
  }
  /* 模型釋放時，把各場景裡用到它的 Mesh 一起拿掉 */
  purge(prims) { const S = new Set(prims); for (const v of Object.values(this.views)) for (const [pr, q] of v.pool) if (S.has(pr)) { for (const o of q.a) v.s.remove(o); for (const o of q.b) v.fx.remove(o); v.pool.delete(pr); } }
  aim(C, cam) { C.position.set(...cam.eye); C.up.set(0, 1, 0); C.lookAt(...cam.at); C.sh = cam.sh || 0; C.fov = cam.fov * 180 / Math.PI; C.aspect = this.w / this.h; C.updateProjectionMatrix(); C.updateMatrixWorld(); }
  /* 把畫面上所有東西的著色器平行編譯好，不卡主執行緒。陰影與後製不在這裡，靠接著的實際繪製補齊 */
  async compile(cam, key, items) { const v = this.views[key]; this.sync(v, items); this.aim(this.cam, cam); if (!v.pipe) this.post(v); for (const q of v.passes) await q.compileAsync(this.r); }
  /* key 指定場景；raw 模式不走後製，拿來畫縮圖 */
  render(cam, env, items, t, raw) {
    const v = this.views[env.view], C = this.cam; if (!v) throw new Error('場景未建立：'+env.view); this.sync(v, items); this.aim(C, cam); this.VP = new THREE.Matrix4().multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse).toArray();
    this.lights.sort((a, b) => b.i * b.r - a.i * a.r); v.pts.forEach((p, i) => { const l = this.lights[i]; if (l) { p.position.set(...l.p); p.color.setRGB(...l.c); p.distance = l.r * 1.5; p.intensity = l.i * l.r * 1.1; } else p.intensity = 0; });
    if (E_shadow(v)) { v.sun.target.position.set(...(cam.focus || cam.at)); v.sun.position.set(...v.E.sun).normalize().multiplyScalar(200).add(v.sun.target.position); }
    if (raw) { this.pn = 0; this.r.toneMapping = THREE.AgXToneMapping; this.r.toneMappingExposure = v.E.exp; this.r.render(v.s, C); return; }
    if (!v.pipe) this.post(v); this.r.toneMapping = THREE.NoToneMapping; v.u.exp.value = v.E.exp * this.exposure; v.u.dmg.value = this.dmg; if (v.focus) v.focus.value = cam.sharp ?? 12;
    v.pg.instanceCount = this.pn; if (this.pn) { v.ib.clearUpdateRanges(); v.ib.addUpdateRange(0, this.pn * 12); v.ib.needsUpdate = true; } this.pn = 0; v.pipe.render();
  }
  /* 等顯示卡把送出的工作做完。著色器在驅動裡背景編譯，不等就進場會卡在開戰後；上限到了照樣往下走。WebGL2 沒有這個介面 */
  settled(ms) { const q = this.r.backend?.device?.queue; return q ? Promise.race([q.onSubmittedWorkDone(), new Promise(r => setTimeout(r, ms))]) : Promise.resolve(); }
  project(p) { const m = this.VP, w = m[3]*p[0] + m[7]*p[1] + m[11]*p[2] + m[15]; if (w < .1) return null; const q = xform(m, p); return [(q[0] / w * .5 + .5) * this.cv.clientWidth, (.5 - q[1] / w * .5) * this.cv.clientHeight, w]; }
}
const E_shadow = v => !!v.E.shadowR;
