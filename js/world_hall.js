/* 機庫攝影棚：純色漸層背景、無縫地面、三面柔光箱。沒有任何場景物件，畫面上只有機甲 */
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, mix, smoothstep, length, screenUV, positionWorld } from 'three/tsl';
import { smooth } from './math.js';

const E = { sun: [.42, .78, .46], sunCol: [2.9, 2.8, 2.65], studio: true, bg: [.05, .053, .058], ibl: .34, fog: [.05, .053, .058], fogSun: [0, 0, 0], fogD: 0, amb: [.4, .4, .42], exp: .9, bloom: .22, satur: 1.12, contrast: 1.22, lift: -.005, shadowR: 14, nbias: .03, aoR: 1.1 };
function softbox() {
  const W = 256, H = 128, D = new Float32Array(W*H*4), box = (u, v, u0, v0, w, h, k) => { let d = Math.abs(u-u0); d = Math.min(d, 1-d); return smooth(w*1.25, w*.8, d)*smooth(h*1.25, h*.8, Math.abs(v-v0))*k; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (i+.5)/W, v = (j+.5)/H, up = v, g = .10+.30*smooth(.35, 1, up), top = box(u, up, .5, .94, .5, .10, 4.2), key = box(u, up, .36, .66, .055, .17, 11), fill = box(u, up, .10, .60, .07, .16, 3.2), rimL = box(u, up, .66, .62, .02, .26, 13), rimR = box(u, up, .86, .62, .02, .26, 13), low = box(u, up, .3, .46, .2, .012, 2), o = (j*W+i)*4;
    D[o] = g+top+key+fill*.86+rimL*.90+rimR+low; D[o+1] = g+top+key*.985+fill*.94+rimL*.97+rimR*.97+low; D[o+2] = g*1.04+top+key*.95+fill*1.06+rimL*1.08+rimR*.92+low; D[o+3] = 1;
  }
  const t = new THREE.DataTexture(D, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
export async function buildHangar(R) {
  const v = R.view('hangar', E); if (v.built) return v; v.built = true; const s = v.s; s.environment = softbox(); s.environmentIntensity = E.ibl;
  /* 背景只有一道以畫面中央為亮點的灰階，地面邊緣化進同一個顏色，看不到地平線 */
  const back = Fn(() => { const q = screenUV.sub(vec2(.42, .44)).mul(vec2(1.25, 1)), g = smoothstep(.85, .0, length(q)); return mix(vec3(.028, .030, .034), vec3(.20, .21, .225), g.mul(g)); }); s.backgroundNode = back();
  const m = new THREE.MeshStandardNodeMaterial({ color: 0x8f9296, roughness: .42, metalness: 0, transparent: true }), r = length(positionWorld.xz); m.colorNode = vec3(.105, .108, .115).mul(mix(1, .55, smoothstep(2, 15, r))); m.opacityNode = smoothstep(17, 4.5, r); m.envMapIntensity = .1;
  const g = new THREE.Mesh(new THREE.CircleGeometry(18, 96).rotateX(-Math.PI/2), m); g.receiveShadow = true; g.renderOrder = -1; v.root.add(g); await v.ready; return v;
}
