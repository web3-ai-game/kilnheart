/* 五張原創地圖的碰撞版面。一切物件以原點 180° 旋轉對稱，雙方地形完全公平。畫面由 world_*.js 依 props 搭。
   掩體只有固定幾種尺寸，玩家看一眼就知道能不能擋：
   tall 高牆：全擋，貼牆角探頭用；mid 半牆 3.9 m：擋腿和軀幹，肩部以上的武器可以越牆開火；
   block 建築：切斷長視線、分出三條路；pillar 圓柱：繞柱對槍；crate 貨櫃：一層半擋、兩層全擋。
   動線寬度至少 10 m，最寬的重型機甲也能側移。 */
import { clamp, smooth } from './math.js';

const CELL = 1.5, PAD = 45, NAV = 4;

class Map3 {
  /* W、D 是原稿尺寸，K 是放大倍率：場內座標等比拉開，掩體尺寸不變；fix() 裡的東西維持原距離 */
  constructor(id, W, D, base, K = 1) { this.id = id; this.K = K; this.k = K; this.W0 = W/2; this.D0 = D/2; this.W = W*K; this.D = D*K; this.base = K === 1 ? base : (x, z) => base(x/K, z/K); this.lands = []; this.obs = []; this.lights = []; this.props = []; }
  fix(f) { this.k = 1; f(); this.k = this.K; }
  /* 畫面用：原稿座標換成放大後的座標。場內等比，場外的設施整個往外挪、彼此距離不變 */
  X(x) { const a = Math.abs(x); return a > this.W0 ? Math.sign(x)*(a-this.W0+this.W/2) : x*this.K; }
  Z(z) { const a = Math.abs(z); return a > this.D0 ? Math.sign(z)*(a-this.D0+this.D/2) : z*this.K; }
  mesa(cx, cz, hw, hd, h, rot = 0) { const k = this.k; cx *= k; cz *= k; hw *= k; hd *= k; for (const s of [1, -1]) this.lands.push({ k: 0, cx: cx*s, cz: cz*s, hw, hd, h, c: Math.cos(rot), s: Math.sin(rot) }); }
  ramp(x0, z0, x1, z1, w, h0, h1) { const k = this.k; x0 *= k; z0 *= k; x1 *= k; z1 *= k; w *= 1+(k-1)*.5; for (const s of [1, -1]) { const l = Math.hypot(x1-x0, z1-z0); this.lands.push({ k: 1, x: x0*s, z: z0*s, dx: (x1-x0)/l*s, dz: (z1-z0)/l*s, l, w, h0, h1 }); } }
  raw(x, z) {
    let h = this.base(x, z);
    for (const a of this.lands) {
      if (a.k === 0) { const X = x-a.cx, Z = z-a.cz, u = Math.abs(X*a.c + Z*a.s), v = Math.abs(-X*a.s + Z*a.c); if (u < a.hw && v < a.hd) h = Math.max(h, a.h); }
      else { const X = x-a.x, Z = z-a.z, t = X*a.dx + Z*a.dz, p = Math.abs(-X*a.dz + Z*a.dx); if (t > -1 && t < a.l + 1.5 && p < a.w) h = Math.max(h, a.h0 + (a.h1-a.h0) * clamp(t/a.l, 0, 1)); }
    }
    const o = Math.max(Math.abs(x) - this.W/2, Math.abs(z) - this.D/2); if (o > 0) h = Math.max(h, 0) + smooth(0, 14, o) * 13 + Math.sin(x*.13) * Math.cos(z*.11) * Math.min(o, 12) * .35;
    return h;
  }
  bake() {
    this.nx = Math.ceil((this.W + PAD*2) / CELL) + 1; this.nz = Math.ceil((this.D + PAD*2) / CELL) + 1; this.x0 = -(this.nx-1)*CELL/2; this.z0 = -(this.nz-1)*CELL/2;
    this.hm = new Float32Array(this.nx * this.nz);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.hm[j*this.nx+i] = this.raw(this.x0 + i*CELL, this.z0 + j*CELL);
  }
  H(x, z) {
    const u = clamp((x-this.x0)/CELL, 0, this.nx-1.001), v = clamp((z-this.z0)/CELL, 0, this.nz-1.001), i = u|0, j = v|0, a = u-i, b = v-j, k = j*this.nx+i, h = this.hm;
    return (h[k]*(1-a) + h[k+1]*a)*(1-b) + (h[k+this.nx]*(1-a) + h[k+this.nx+1]*a)*b;
  }
  /* 對稱放置；y 省略則貼地 */
  put(x, z, yaw, cols, single, kind) {
    x *= this.k; z *= this.k;
    for (const s of single ? [1] : [1, -1]) {
      const X = x*s, Z = z*s, A = yaw + (s < 0 ? Math.PI : 0), y = this.H(X, Z), c = Math.cos(A), n = Math.sin(A);
      for (const q of cols) this.obs.push({ x: X + q.x*c + q.z*n, z: Z - q.x*n + q.z*c, y0: y + (q.y0 ?? -3), y1: y + q.y1, r: q.r, hw: q.hw, hd: q.hd, c: Math.cos(A + (q.a||0)), s: Math.sin(A + (q.a||0)), rad: q.r || Math.hypot(q.hw, q.hd) });
      if (kind) this.props.push({ ...kind, x: X, y, z: Z, a: A, i: s < 0 ? 1 : 0 });
    }
  }
  /* 進入點 P→Q 的最近命中，回 t∈[0,1] 或 null。地形步進後二分收斂 */
  ray(p, q, terrain = true) {
    const d = [q[0]-p[0], q[1]-p[1], q[2]-p[2]]; let best = 1.0001, hit = null; const L2 = d[0]*d[0] + d[2]*d[2];
    for (const o of this.obs) {
      const ex = o.x-p[0], ez = o.z-p[2], tt = L2 ? clamp((ex*d[0]+ez*d[2])/L2, 0, 1) : 0, mx = ex-d[0]*tt, mz = ez-d[2]*tt; if (mx*mx+mz*mz > o.rad*o.rad) continue;
      let t0 = 0, t1 = best;
      const slab = (a, b, lo, hi) => { if (Math.abs(b) < 1e-9) return a >= lo && a <= hi; let u = (lo-a)/b, v = (hi-a)/b; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); return t0 <= t1; };
      if (!slab(p[1], d[1], o.y0, o.y1)) continue;
      if (o.r) { const b = -(ex*d[0]+ez*d[2]), c = ex*ex+ez*ez-o.r*o.r; if (L2 < 1e-9) { if (c > 0) continue; } else { const D = b*b-L2*c; if (D < 0) continue; const s = Math.sqrt(D); t0 = Math.max(t0, (-b-s)/L2); t1 = Math.min(t1, (-b+s)/L2); if (t0 > t1) continue; } }
      else { const a = -ex*o.c+ez*o.s, b = -ex*o.s-ez*o.c, u = d[0]*o.c-d[2]*o.s, v = d[0]*o.s+d[2]*o.c; if (!slab(a, u, -o.hw, o.hw) || !slab(b, v, -o.hd, o.hd)) continue; }
      if (t0 < best) { best = t0; hit = o; }
    }
    if (terrain) {
      const n = Math.max(1, Math.ceil(Math.hypot(...d) * Math.min(best, 1) / 1.5)); let a = 0;
      for (let i = 1; i <= n; i++) { const t = i/n*Math.min(best, 1); if (p[1]+d[1]*t < this.H(p[0]+d[0]*t, p[2]+d[2]*t)) { let b = t; for (let k = 0; k < 5; k++) { const m = (a+b)/2; if (p[1]+d[1]*m < this.H(p[0]+d[0]*m, p[2]+d[2]*m)) b = m; else a = m; } return b; } a = t; }
    }
    return hit ? best : null;
  }
  /* 圓柱體推出障礙。兩個障礙靠在一起時，推出這個會卡進那個，所以重算到穩定為止 */
  push(x, y, z, r) {
    for (let n = 0; n < 5; n++) { const X = x, Z = z; [x, z] = this.shove(x, y, z, r); if (Math.abs(x-X)+Math.abs(z-Z) < 1e-3) break; } return [x, z];
  }
  shove(x, y, z, r) {
    for (const o of this.obs) {
      if (y > o.y1 - .8 || y + 5 < o.y0) continue; const dx = x-o.x, dz = z-o.z; if (dx*dx+dz*dz > (o.rad+r)**2) continue;
      if (o.r) { const l = Math.hypot(dx, dz) || 1e-3, k = o.r + r; if (l < k) { x = o.x+dx/l*k; z = o.z+dz/l*k; } continue; }
      const a = dx*o.c-dz*o.s, b = dx*o.s+dz*o.c, u = clamp(a, -o.hw, o.hw), v = clamp(b, -o.hd, o.hd); let ex = a-u, ez = b-v, l = Math.hypot(ex, ez), A, B;
      if (l >= r) continue;
      if (l > 1e-4) { A = u+ex/l*r; B = v+ez/l*r; } else if (o.hw-Math.abs(a) < o.hd-Math.abs(b)) { A = Math.sign(a||1)*(o.hw+r); B = b; } else { A = a; B = Math.sign(b||1)*(o.hd+r); }
      x = o.x + A*o.c + B*o.s; z = o.z - A*o.s + B*o.c;
    }
    return [x, z];
  }
  /* 圓柱體碰到的每個障礙給一個向外的單位法線 [x, z] */
  touch(x, y, z, r) {
    const L = []; for (const o of this.obs) {
      if (y > o.y1 - .8 || y + 5 < o.y0) continue; const dx = x-o.x, dz = z-o.z; if (dx*dx+dz*dz > (o.rad+r)**2) continue; if (o.r) { const l = Math.hypot(dx, dz) || 1e-3; if (l < o.r+r) L.push([dx/l, dz/l]); continue; }
      const a = dx*o.c-dz*o.s, b = dx*o.s+dz*o.c, ex = a-clamp(a, -o.hw, o.hw), ez = b-clamp(b, -o.hd, o.hd), l = Math.hypot(ex, ez); if (l < r && l > 1e-4) L.push([(ex*o.c+ez*o.s)/l, (-ex*o.s+ez*o.c)/l]);
    } return L;
  }
  /* 兩側有東西夾著、而且中間走得過去，才算窄道；牆角不算 */
  narrow(x, y, z, r, q) {
    const L = this.touch(x, y, z, r+1.3); let k = 1; for (let i = 0; i < L.length; i++) for (let j = i+1; j < L.length; j++) k = Math.min(k, L[i][0]*L[j][0]+L[i][1]*L[j][1]); if (k > .6) return false;
    const u = L.reduce((a, n) => [a[0]-n[0], a[1]-n[1]], [0, 0]), l = Math.hypot(...u); if (l < .35) return true; const X = x+u[0]/l*r, Z = z+u[1]/l*r, [a, b] = this.shove(X, y, Z, q); return Math.hypot(a-X, b-Z) < .9;
  }
  /* 圓柱體底下最高的障礙頂面；只算頂面低於 lim 的。沒有就回 -Infinity */
  top(x, z, r, lim = Infinity) {
    let t = -Infinity; for (const o of this.obs) { if (o.y1 <= t || o.y1 > lim) continue; const dx = x-o.x, dz = z-o.z, q = o.r ? o.r+r : 0; if (dx*dx+dz*dz >= (q || o.rad+r)**2) continue; if (!o.r && Math.hypot(Math.max(0, Math.abs(dx*o.c-dz*o.s)-o.hw), Math.max(0, Math.abs(dx*o.s+dz*o.c)-o.hd)) >= r) continue; t = o.y1; } return t;
  }
  /* 兩張導航圖：一般機甲用 2.7 公尺淨空；巨像另有一張寬的，不鑽窄巷 */
  nav() { this.grid(2.7); this.wide = Object.create(this); this.wide.grid(3.9); }
  grid(R) {
    const nx = this.gx = Math.ceil(this.W/NAV), nz = this.gz = Math.ceil(this.D/NAV); this.ok = new Uint8Array(nx*nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const [x, z] = this.cellPos(j*nx+i), y = this.H(x, z), [px, pz] = this.push(x+.01, y, z+.01, R);      // 偏一點點，正好落在障礙中心的格子才推得出來
      this.ok[j*nx+i] = Math.hypot(px-x, pz-z) < .35 && Math.abs(x) < this.W/2-3 && Math.abs(z) < this.D/2-3 ? 1 : 0;
    }
    this.link = new Uint8Array(nx*nz);
    for (let k = 0; k < nx*nz; k++) if (this.ok[k]) for (let d = 0; d < 8; d++) { const n = this.nb(k, d); if (n >= 0 && this.ok[n] && this.climb(k, n) && (!(d & 1) || (this.ok[this.nb(k, d-1)] && this.ok[this.nb(k, d+1 & 7)]))) this.link[k] |= 1 << d; }
  }
  cellPos(k) { return [(k % this.gx + .5) * NAV - this.W/2, ((k / this.gx | 0) + .5) * NAV - this.D/2]; }
  nb(k, d) { const x = k % this.gx + [1,1,0,-1,-1,-1,0,1][d], z = (k / this.gx | 0) + [0,1,1,1,0,-1,-1,-1][d]; return x < 0 || z < 0 || x >= this.gx || z >= this.gz ? -1 : z*this.gx+x; }
  /* 沿機身寬度走三條平行線，任一條爬不上去就不算通，機甲才不會卡在坡道側緣 */
  climb(a, b) { const [x0, z0] = this.cellPos(a), [X0, Z0] = this.cellPos(b), l = Math.hypot(X0-x0, Z0-z0), n = 6; for (const o of [0, 1.6, -1.6]) { const ox = -(Z0-z0)/l*o, oz = (X0-x0)/l*o, x = x0+ox, z = z0+oz; let y = this.H(x, z); for (let i = 1; i <= n; i++) { const h = this.H(x+(X0-x0)*i/n, z+(Z0-z0)*i/n); if (h - y > .62*l/n + .05) return false; y = h; } } return true; }
  cellOf(x, z) {
    const i = clamp((x+this.W/2)/NAV|0, 0, this.gx-1), j = clamp((z+this.D/2)/NAV|0, 0, this.gz-1), k = j*this.gx+i; if (this.ok[k]) return k;
    let b = -1, bd = 1e9; for (let q = -4; q <= 4; q++) for (let p = -4; p <= 4; p++) { const I = i+p, J = j+q; if (I < 0 || J < 0 || I >= this.gx || J >= this.gz || !this.ok[J*this.gx+I]) continue; const e = p*p+q*q; if (e < bd) { bd = e; b = J*this.gx+I; } } return b;
  }
  path(x, z, X, Z, big = false) {
    if (big && this !== this.wide) return this.wide.path(x, z, X, Z, true);
    const s = this.cellOf(x, z), g = this.cellOf(X, Z); if (s < 0 || g < 0) return null; if (s === g) return [[X, Z]];
    const n = this.gx*this.gz, G = new Float32Array(n).fill(1e9), from = new Int32Array(n).fill(-1), done = new Uint8Array(n), [tx, tz] = this.cellPos(g), heap = [];
    const h = k => { const [a, b] = this.cellPos(k); return Math.hypot(a-tx, b-tz); };
    const up = (f, k) => { heap.push([f, k]); let i = heap.length-1; while (i) { const p = i-1>>1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const r = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; for (const c of [2*i+1, 2*i+2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return r[1]; };
    G[s] = 0; up(h(s), s);
    while (heap.length) { const k = pop(); if (done[k]) continue; done[k] = 1; if (k === g) break; for (let d = 0; d < 8; d++) if (this.link[k] >> d & 1) { const m = this.nb(k, d), c = G[k] + (d & 1 ? 5.66 : 4); if (c < G[m]) { G[m] = c; from[m] = k; up(c+h(m), m); } } }
    /* 巨像進不去的地方：走到最近的寬處就好 */
    let e = g; if (from[g] < 0) { if (!big) return null; let b = 1e9; for (let k = 0; k < n; k++) if (done[k] && h(k) < b) { b = h(k); e = k; } if (e === s || e === g) return null; [X, Z] = this.cellPos(e); }
    const out = [[X, Z]]; for (let k = from[e]; k !== s && k >= 0; k = from[k]) out.push(this.cellPos(k)); return out.reverse();
  }
  /* ---------- 掩體 ---------- */
  box(k, x, z, w, d, h, a = 0, x2 = {}) { this.put(x, z, a, [{ x: 0, z: 0, hw: w/2, hd: d/2, y1: h }], !x && !z, { k, w, d, h, ...x2 }); return this; }
  tall(x, z, w, a = 0, h = 11) { return this.box('tall', x, z, w, 2.4, h, a); }
  mid(x, z, w, a = 0) { return this.box('mid', x, z, w, 1.8, 3.9, a); }
  block(x, z, w, d, h = 14, a = 0, v = 0) { return this.box('block', x, z, w, d, h, a, { v }); }
  pillar(x, z, r = 2.2, h = 13) { this.put(x, z, 0, [{ x: 0, z: 0, r, y1: h }], !x && !z, { k: 'pillar', r, h }); return this; }
  crate(x, z, a = 0, n = 1, c = 0) { return this.box('crate', x, z, 7.2, 3.1, 3*n, a, { n, c }); }
  /* L 形牆角：兩臂各長 w、d，轉角在 (x,z)。sx/sz 決定往哪邊長 */
  corner(x, z, w, d, sx = 1, sz = 1, h = 11) { const k = this.k; x *= k; z *= k; this.k = 1; this.tall(x+sx*w/2, z, w+2.4, 0, h); this.tall(x, z+sz*(d/2+1.2), d, Math.PI/2, h); this.k = k; return this; }
}

const BIG = 1.4;          // 場地等比放大，面積約兩倍
const P = (x, z, n) => ({ n, x, z });
/* 三個信標：左路、中央、右路，左右互為鏡像 */
const beacons = (m, x, z) => { const k = m.K; m.points = [P(-x*k, z*k, '甲'), P(0, 0, '乙'), P(x*k, -z*k, '丙')]; };
const spawns = (m, x, g = 14) => { x *= m.K; g *= m.K; m.spawns = [[[-x, -g], [-x, 0], [-x, g]], [[x, g], [x, 0], [x, -g]]]; };

/* 鹽澤：中央窪地搶點，兩側各一條貨櫃長廊 */
function salt() {
  const pool = (x, z) => { let d = 0; for (const [a, b, r] of [[0, 0, 25], [58, 34, 17], [-58, -34, 17]]) d = Math.min(d, -2.0 * smooth(r, r*.62, Math.hypot(x-a, z-b))); return d; };
  const m = new Map3('salt', 230, 170, pool, BIG);
  m.mesa(0, -58, 16, 9, 4.2); m.ramp(-33, -58, -15, -58, 5.5, 0, 4.2); m.ramp(33, -58, 15, -58, 5.5, 0, 4.2);
  m.bake(); beacons(m, 52, 52); spawns(m, 103);
  /* 窪地四周：兩道厚牆錯開，留四個缺口 */
  m.tall(-17, -9, 13, Math.PI/2); m.tall(-9, 19, 14, 0); m.mid(-10, -14, 8, .5); m.pillar(0, 0, 2.6, 12);
  /* 出生點前的掩護線，擋住開場對射 */
  m.block(-82, 0, 7, 16, 11, 0, 0); m.tall(-80, 27, 14, Math.PI/2); m.tall(-80, -27, 14, Math.PI/2);
  /* 左右長廊：貨櫃錯位，每 18 m 一個牆角 */
  m.crate(-60, 14, 0, 2, 0); m.crate(-44, 22, Math.PI/2, 2, 1); m.crate(-60, 34, 0, 2, 2); m.crate(-36, 40, 0, 2, 0); m.crate(-66, 60, Math.PI/2, 2, 1); m.crate(-40, 66, 0, 1, 2); m.crate(-52, 46, 0, 1, 1);
  m.corner(-46, -4, 10, 8, 1, -1); m.tall(-60, -24, 12, 0); m.mid(-34, 6, 9, Math.PI/2); m.tall(-30, -30, 12, Math.PI/2); m.mid(-44, -46, 9, 0); m.tall(-62, -58, 12, Math.PI/2); m.crate(-46, -68, 0, 2, 0); m.mid(-24, -44, 8, 0);
  m.pillar(-24, 48, 2.2); m.mid(-14, 38, 9, Math.PI/2); m.tall(-10, 62, 12, Math.PI/2); m.crate(-86, 52, Math.PI/2, 2, 2); m.crate(-86, -50, 0, 2, 1); m.mid(-10, -46, 8, 0);
  /* 放大後補的藏身處：貨櫃凹口、L 形牆角、路中段的單片高牆 */
  m.corner(-34, -14, 10, 8, -1, -1); m.corner(-72, 40, 10, 8, 1, 1); m.crate(-30, 24, 0, 2, 2); m.tall(-96, 34, 12, 0); m.tall(-94, -34, 12, 0); m.crate(-74, -44, Math.PI/2, 2, 0); m.block(-32, -72, 7, 16, 11, Math.PI/2, 0); m.tall(-22, 34, 12, 0); m.crate(-68, 6, Math.PI/2, 2, 1); m.mid(-68, -12, 9, Math.PI/2); m.tall(-52, 74, 12, 0); m.pillar(-98, 62, 2.2); m.crate(-16, 74, 0, 2, 1);
  m.name = 'SALT RIFT'; m.jp = 'ソルトリフト'; m.desc = '乾涸鹽湖上的轉運站。中央窪地是主戰場，貨櫃長廊適合繞側，兩座平台能壓制中路。';
  for (const [x, z] of [[0, 0], [58, 34], [-58, -34]]) m.lights.push({ p: [x*BIG, 1.5, z*BIG], c: [.45, 1, .25], r: 22, i: .9 });
  m.env = { dust: [.75, .60, .42] }; return m;
}

/* 熔煉廠：兩列爐體切成三條走道，中央高台要從坡道攻上去 */
function kiln() {
  const m = new Map3('kiln', 210, 170, () => 0, BIG);
  m.mesa(0, 0, 13, 17, 4.6); m.ramp(-33, -8, -12, -8, 6, 0, 4.6); m.ramp(33, 8, 12, 8, 6, 0, 4.6);
  m.bake(); beacons(m, 34, 58); spawns(m, 94);
  const furnace = (x, z, a, n) => m.put(x, z, a, [{ x: 0, z: 0, hw: n*2.6, hd: 3.6, y1: 9 }], false, { k: 'furnace', n, w: n*5.2, d: 7.2, h: 9 });
  furnace(-52, 34, 0, 5); furnace(-18, 34, 0, 3); furnace(-60, -34, 0, 4); furnace(-18, -36, 0, 3); m.tall(-40, -36, 12, 0);
  m.block(-74, 0, 7, 18, 12, 0, 1); m.pillar(-52, 8, 2.6, 17); m.pillar(-52, -8, 2.6, 17); m.tall(-40, 14, 12, Math.PI/2); m.mid(-40, -8, 8, Math.PI/2);
  m.mid(-4, 6, 8, 0); m.tall(-5, -12, 7, Math.PI/2, 7);
  /* 外側走道 */
  m.tall(-62, 60, 12, Math.PI/2); m.crate(-46, 52, 0, 2, 0); m.crate(-46, 70, 0, 2, 1); m.mid(-22, 60, 9, Math.PI/2); m.tall(-8, 54, 12, 0); m.crate(-10, 72, Math.PI/2, 2, 2); m.pillar(-26, 74, 2.2, 13); m.mid(-34, 46, 8, 0);
  m.block(-60, -60, 12, 8, 12, 0, 2); m.tall(-40, -56, 12, Math.PI/2); m.crate(-24, -58, 0, 2, 0); m.mid(-34, -72, 8, 0); m.tall(-14, -70, 10, Math.PI/2); m.crate(-80, -40, Math.PI/2, 2, 1); m.crate(-82, 44, Math.PI/2, 2, 2); m.mid(-72, 24, 8, Math.PI/2); m.mid(-14, -24, 8, Math.PI/2);
  for (const [x, z] of [[-52, 34], [-60, -34], [-18, -36]]) for (const s of [1, -1]) m.lights.push({ p: [x*s*BIG, 4, (z*BIG+5)*s], c: [1, .42, .12], r: 26, i: 1.8 });
  m.lights.push({ p: [0, 9, 0], c: [1, .42, .12], r: 26, i: 1.8 });
  m.corner(-66, 14, 9.6, 10, 1, 1); m.block(-30, 18, 12, 8, 12, Math.PI/2, 2); m.tall(-20, -26, 12, 0); m.crate(-40, -22, Math.PI/2, 2, 1); m.tall(-84, 24, 12, 0); m.tall(-84, -22, 12, 0); m.crate(-64, -16, 0, 2, 0); m.crate(-70, 74, 0, 2, 2); m.tall(-46, -76, 12, 0); m.crate(-70, -74, 0, 2, 0); m.tall(-2, 40, 12, 0); m.pillar(-88, 60, 2.2, 13); m.pillar(-90, -62, 2.2, 13); m.crate(-2, 62, Math.PI/2, 2, 1); m.mid(-52, -20, 8, 0);
  m.name = 'CINDER WORKS'; m.jp = '灰燼工廠'; m.desc = '夜裡還在運轉的熔煉廠。爐體切出三條走道，近戰機走外側，中央高台一次只容得下一邊。'; m.env = { dust: [.35, .24, .18] }; return m;
}

/* 潮門港：貨櫃棋盤，全圖最規整，走道筆直、路口密集 */
function port() {
  const m = new Map3('port', 220, 160, () => 0, BIG);
  m.bake(); beacons(m, 44, 50); spawns(m, 99);
  const row = (x, z, n, a = 0) => m.box('stack', x, z, n*7.2, 6.4, 9, a, { n });
  /* 兩道主貨櫃牆把場地分成三路，缺口就是換路點 */
  for (const x of [-70, -40]) for (const z of [25, -25]) row(x, z, 2); row(-10, 25, 2);
  row(-10, -25, 2);
  /* 中路：橋吊腳柱與半牆 */
  m.fix(() => { m.pillar(-14, 9, 1.8, 24); m.pillar(-14, -9, 1.8, 24); m.block(0, 0, 5, 9, 6, 0, 3); }); m.crate(-32, 6, Math.PI/2, 2, 0); m.mid(-32, -10, 9, Math.PI/2); m.block(-58, 0, 6, 12, 10, 0, 0); m.mid(-46, 10, 8, 0); m.mid(-46, -10, 8, 0); m.block(-82, 0, 5, 18, 10, 0, 0);
  m.tall(-24, 15, 9, Math.PI/2);                                 // 擋住兩邊出生點沿中路走道的直線
  /* 外路：路口交錯 */
  row(-64, 48, 1, Math.PI/2); m.tall(-54, 62, 12, 0); m.crate(-30, 40, Math.PI/2, 2, 1); m.tall(-30, 60, 12, Math.PI/2); m.mid(-44, 38, 8, 0); row(-10, 52, 1, Math.PI/2); m.crate(-20, 72, 0, 2, 2); m.crate(-78, 66, 0, 2, 0); m.mid(-80, 44, 8, Math.PI/2);
  row(-62, -50, 2, Math.PI/2); m.tall(-44, -44, 12, Math.PI/2); m.crate(-44, -66, 0, 2, 1); m.mid(-28, -52, 9, Math.PI/2); m.crate(-28, -70, Math.PI/2, 2, 0); m.tall(-12, -46, 12, 0); m.mid(-12, -64, 8, 0); m.crate(-82, -44, Math.PI/2, 2, 2); m.crate(-80, -66, 0, 2, 1);
  row(-55, 14, 1, Math.PI/2); row(-24, -14, 1, Math.PI/2); m.crate(-70, 12, 0, 2, 1); m.crate(-70, -12, 0, 2, 2); m.tall(-88, 28, 12, 0); m.tall(-88, -28, 12, 0); row(-40, 74, 2); m.crate(-62, 72, Math.PI/2, 2, 0); row(-60, -72, 1); m.tall(-54, -34, 12, 0); m.tall(-20, 38, 12, 0); m.crate(-44, 54, 0, 2, 2); m.crate(-24, -36, 0, 2, 1); m.tall(-94, 60, 12, Math.PI/2); m.tall(-94, -58, 12, Math.PI/2); m.crate(-2, 62, 0, 2, 0);
  m.name = 'TIDEGATE'; m.jp = '潮門港'; m.desc = '全自動貨櫃碼頭。兩道貨櫃牆分出三路，每個缺口都能換路夾擊，轉角決定勝負。'; m.env = { dust: [.42, .46, .50] }; return m;
}

/* 子午廣場：未來城市中心，對稱建築群與下沉式中庭 */
function city() {
  const m = new Map3('city', 220, 170, () => 0, BIG);
  m.mesa(-56, 34, 11, 10, 4); m.ramp(-56, 8, -56, 25, 6, 0, 4); m.ramp(-29, 34, -46, 34, 6, 0, 4);
  m.bake(); beacons(m, 56, 34); spawns(m, 99);
  /* 中庭：四根立柱圍一圈，外面兩道弧形矮牆 */
  m.fix(() => { m.pillar(-10, 10, 2.2, 14); m.pillar(-10, -10, 2.2, 14); m.mid(-22, 0, 11, Math.PI/2); m.mid(0, 25, 11, 0); m.box('core', 0, 0, 6, 6, 9); });
  m.block(-34, 14, 12, 12, 22, 0, 0); m.block(-34, -16, 12, 14, 18, 0, 1); m.block(-18, 44, 16, 14, 20, 0, 2); m.block(-16, -46, 14, 14, 24, 0, 3);
  m.block(-80, 0, 6, 18, 12, 0, 4); m.tall(-60, -4, 12, Math.PI/2); m.mid(-50, -10, 8, 0); m.tall(-78, 28, 12, Math.PI/2); m.mid(-58, 38, 8, 0); m.pillar(-82, 50, 2.2, 14);
  m.block(-60, -36, 16, 12, 16, 0, 5); m.tall(-80, -32, 12, Math.PI/2); m.tall(-38, -44, 12, Math.PI/2); m.mid(-50, -58, 9, 0); m.block(-70, -66, 14, 9, 14, 0, 1); m.tall(-30, -68, 12, 0); m.pillar(-46, -72, 2.2, 14); m.mid(-6, -66, 9, Math.PI/2);
  m.block(-48, 64, 16, 9, 16, 0, 4); m.tall(-28, 64, 12, Math.PI/2); m.mid(-12, 62, 8, 0); m.tall(-72, 62, 12, Math.PI/2); m.pillar(-14, 74, 2.2, 14); m.mid(-38, 48, 8, Math.PI/2);
  m.block(-70, -14, 12, 14, 18, 0, 1); m.tall(-20, 24, 12, Math.PI/2); m.tall(-20, -28, 12, 0); m.tall(-92, 24, 12, 0); m.tall(-92, -24, 12, 0); m.pillar(-66, 14, 2.2, 14); m.pillar(-46, -26, 2.2, 14); m.block(-90, -54, 14, 9, 14, Math.PI/2, 1); m.tall(-60, 78, 12, 0); m.tall(-88, 74, 12, 0); m.tall(-30, 76, 12, 0); m.tall(-14, -28, 12, Math.PI/2); m.mid(-36, -58, 8, 0); m.tall(-60, -50, 12, 0); m.mid(-4, 48, 9, Math.PI/2);
  m.name = 'MERIDIAN PLAZA'; m.jp = '子午廣場'; m.desc = '新城區的交通核心。高樓切斷遠射，中庭四根立柱適合繞柱對槍，兩側信標在高台上。'; m.env = { dust: [.55, .60, .68] }; return m;
}

/* 霜線站：極地研究基地，兩條主道加一條冰下壕溝 */
function snow() {
  const m = new Map3('snow', 230, 170, (x, z) => -2.6*smooth(13, 8, Math.abs(z+x*.22))*smooth(66, 48, Math.abs(x)), BIG);
  m.mesa(-20, -46, 12, 10, 4.4); m.ramp(-48, -46, -31, -46, 6, 0, 4.4); m.ramp(8, -46, -9, -46, 6, 0, 4.4);
  m.bake(); beacons(m, 54, 48); spawns(m, 103);
  /* 壕溝口與中央 */
  m.block(0, 0, 7, 7, 8, 0, 3); m.tall(-22, 16, 14, -.22); m.tall(-24, -14, 12, -.22); m.mid(-40, 2, 9, Math.PI/2); m.mid(-12, 9, 7, Math.PI/2);
  m.block(-84, 0, 7, 18, 11, 0, 0); m.block(-62, 16, 14, 10, 12, 0, 1); m.block(-62, -20, 14, 12, 12, 0, 2); m.pillar(-44, 24, 3, 12); m.pillar(-42, -24, 3, 12);
  /* 北側機棚區 */
  m.corner(-70, 40, 10, 8, 1, 1); m.tall(-40, 42, 12, Math.PI/2); m.crate(-54, 62, 0, 2, 1); m.crate(-36, 64, Math.PI/2, 2, 0); m.block(-18, 42, 14, 12, 12, 0, 4); m.mid(-22, 60, 9, Math.PI/2); m.tall(-6, 64, 12, 0); m.mid(-52, 38.5, 8, 0); m.pillar(-84, 62, 2.6, 12); m.mid(-4, 28, 8, 0);
  /* 南側平台 */
  m.mid(-20, -42, 9, 0); m.tall(-62, -46, 12, Math.PI/2); m.crate(-50, -62, 0, 2, 2); m.tall(-32, -66, 12, 0); m.mid(-76, -58, 8, 0); m.crate(-84, -36, Math.PI/2, 2, 0); m.pillar(-10, -66, 2.6, 12); m.tall(-66, -70, 10, 0);
  m.block(-44, 12, 14, 10, 12, 0, 1); m.tall(-46, -14, 12, 0); m.tall(-94, 32, 12, 0); m.tall(-96, -30, 12, 0); m.crate(-34, 30, 0, 2, 1); m.corner(-86, 48, 10, 8, 1, 1); m.block(-66, 74, 14, 12, 12, 0, 2); m.crate(-44, 76, 0, 2, 2); m.tall(-52, -76, 12, 0); m.crate(-72, -30, 0, 2, 0); m.block(-86, -74, 14, 10, 12, 0, 1); m.pillar(-28, 52, 2.6, 12); m.tall(-10, 76, 12, 0); m.crate(-18, -74, 0, 2, 1); m.crate(-36, -30, Math.PI/2, 2, 0);
  m.name = 'FROSTLINE'; m.jp = '霜線基地'; m.desc = '極地研究站。中央壕溝能避開兩側火線直插對方後場，平台上視野最好，也最容易被圍。'; m.env = { dust: [.80, .86, .94] }; return m;
}
/* 兩張大圖：五個信標、三條路線。版面直接用公尺寫，不放大 */
const five = (m, a, b) => { m.points = [P(-a[0], a[1], '甲'), P(-b[0], -b[1], '乙'), P(0, 0, '丙'), P(b[0], b[1], '丁'), P(a[0], -a[1], '戊')]; };

/* 天鉤發射場：中央是整備中的火箭與兩座勤務塔，火箭段、機棚、燃料槽切出三路 */
function hook() {
  /* 導焰溝：從發射台往南北各拉一條，走溝底可以避開兩側火線 */
  const m = new Map3('hook', 372, 268, (x, z) => { const a = Math.abs(z); return -2.8*smooth(12, 7, Math.abs(x-Math.sign(z)*(a-24)*.35))*smooth(25, 34, a)*smooth(104, 90, a); });
  m.mesa(-88, 34, 17, 12, 4.6); m.ramp(-122, 34, -104, 34, 7, 0, 4.6); m.ramp(-54, 34, -72, 34, 7, 0, 4.6);
  m.bake(); five(m, [118, 92], [70, 62]); spawns(m, 172, 20);
  const stage = (x, z, a = 0) => m.box('stage', x, z, 20, 6.4, 7.4, a), tank = (x, z) => m.pillar(x, z, 3.4, 13);
  m.pillar(0, 0, 5, 60); m.block(0, 20, 7, 7, 44, 0, 9); m.mid(-19, 9, 9, Math.PI/2); m.tall(-21, -13, 12, .5);
  /* 出生點前的掩護 */
  m.block(-146, 0, 8, 18, 11, 0, 2); m.tall(-148, 34, 16, Math.PI/2); m.tall(-148, -34, 16, Math.PI/2); m.block(-150, 66, 14, 10, 11, 0, 0); m.block(-150, -68, 14, 10, 11, 0, 0); m.crate(-134, 16, 0, 2, 0); m.crate(-134, -16, 0, 2, 1); m.tall(-168, 52, 12, 0); m.tall(-168, -52, 12, 0);
  /* 中路：火箭段錯位排開 */
  stage(-112, 4, .3); stage(-82, -8, -.35); stage(-50, 9, .25); m.tall(-64, -4, 12, Math.PI/2); m.crate(-97, -18, 0, 2, 2); m.crate(-36, -6, Math.PI/2, 2, 0); m.mid(-68, 12, 9, 0); m.tall(-36, 24, 12, 0); m.mid(-126, -8, 8, Math.PI/2); m.crate(-124, 12, Math.PI/2, 1, 2); tank(-40, -24);
  /* 北路（z 正）：平台、機棚、信標 A */
  m.mid(-88, 38, 10, 0); m.tall(-82, 29, 8, Math.PI/2, 7); m.block(-88, 72, 20, 13, 12, 0, 1); m.block(-126, 62, 20, 13, 12, Math.PI/2, 1); m.tall(-106, 84, 12, Math.PI/2); m.crate(-126, 96, Math.PI/2, 2, 1); m.mid(-114, 104, 9, 0); m.crate(-104, 60, 0, 2, 0); tank(-142, 90); tank(-142, 102); m.tall(-150, 114, 14, 0); m.corner(-92, 100, 12, 10, 1, 1);
  m.block(-50, 56, 14, 10, 11, 0, 0); m.tall(-66, 56, 12, Math.PI/2); stage(-54, 90, Math.PI/2); m.crate(-70, 92, 0, 2, 2); m.tall(-72, 116, 14, 0); m.crate(-38, 76, Math.PI/2, 2, 1); m.mid(-30, 58, 9, Math.PI/2); m.tall(-26, 92, 12, 0); tank(-34, 112); m.crate(-12, 116, 0, 2, 0); m.tall(-8, 72, 12, Math.PI/2); m.mid(-52, 38, 8, 0); m.crate(-36, 42, 0, 2, 2); m.crate(-104, 118, 0, 2, 2); m.mid(-16, 48, 8, 0);
  /* 南路（z 負）：燃料區、信標 B */
  m.block(-104, -44, 20, 13, 12, 0, 1); tank(-84, -50); tank(-84, -62); m.tall(-58, -44, 14, 0); m.crate(-70, -74, 0, 2, 0); m.mid(-60, -64, 9, Math.PI/2); m.tall(-86, -80, 12, 0); m.block(-48, -84, 14, 10, 11, Math.PI/2, 0); m.crate(-46, -58, Math.PI/2, 2, 1); m.corner(-30, -44, 10, 8, -1, 1); m.tall(-26, -70, 12, Math.PI/2); m.mid(-12, -58, 8, 0); m.crate(-20, -90, 0, 2, 2);
  m.block(-122, -78, 14, 10, 11, 0, 0); m.tall(-122, -56, 12, Math.PI/2); stage(-104, -98, .2); m.crate(-136, -94, 0, 2, 0); m.tall(-148, -100, 12, Math.PI/2); m.mid(-80, -100, 9, Math.PI/2); m.tall(-64, -110, 14, 0); m.crate(-124, -116, 0, 2, 1); tank(-36, -108); m.tall(-10, -112, 12, 0); m.crate(-92, -118, 0, 2, 2); m.crate(-140, -44, Math.PI/2, 2, 2); m.mid(-112, -26, 9, 0);
  m.peril = TRENCH; m.name = 'SKYHOOK'; m.jp = 'スカイフック'; m.desc = '沙漠發射場，全圖最大。火箭腳下是必爭之地，導焰溝能避開火線，五個信標逼你分頭行動。'; m.env = { dust: [.78, .58, .38] }; return m;
}

/* 洪瀑水壩：河道蛇行穿過中央，兩岸是發電設施與岩柱 */
function dam() {
  const wig = z => 24*Math.sin(z/44), m = new Map3('dam', 364, 272, (x, z) => -2.5*smooth(21, 13, Math.abs(x-wig(z))));
  m.mesa(-104, -40, 16, 13, 4.8); m.ramp(-138, -40, -119, -40, 7, 0, 4.8); m.ramp(-104, -4, -104, -28, 7, 0, 4.8);
  m.bake(); five(m, [104, 40], [66, 88]); m.points[0].z = -40; m.points[4].z = 40; m.points[1].z = 88; m.points[3].z = -88; spawns(m, 168, 20);
  const pipe = (x, z, a = 0, y = 0) => m.box('pipe', x, z, 18, 5.6, 6.6, a), rock = (x, z, r = 3.4, h = 11) => m.box('rock', x, z, r*2, r*1.7, h, (x*13+z*7) % 3, { s: (Math.abs(x*3+z) | 0) % 3 });
  /* 河心：水閥塔與礁石 */
  m.pillar(0, 0, 4, 16); m.tall(-13, 9, 11, .9); m.mid(-12, -12, 8, -.7); rock(10, 34, 3.6); rock(-24, -38, 3.6); rock(-16, -62, 4.2, 12); rock(8, 78, 3.8); rock(18, 108, 4); rock(-22, -88, 3.4);
  /* 出生點前 */
  m.block(-142, 0, 8, 18, 11, 0, 2); m.tall(-146, 36, 16, Math.PI/2); m.tall(-148, -40, 14, Math.PI/2); m.block(-148, 72, 16, 12, 12, 0, 1); m.block(-146, -78, 14, 10, 11, 0, 0); m.crate(-130, 16, 0, 2, 0); m.crate(-128, -16, 0, 2, 1); m.tall(-164, 56, 12, 0); m.tall(-164, -58, 12, 0);
  /* 中路：引水管 */
  pipe(-108, 12, .2); pipe(-78, -4, -.4); pipe(-52, 12, .35); m.tall(-64, 2, 12, Math.PI/2); m.crate(-92, 2, Math.PI/2, 2, 2); m.mid(-122, 4, 9, Math.PI/2); m.crate(-40, -8, 0, 2, 0); rock(-36, 18, 3.6); m.tall(-34, -24, 12, .3); m.mid(-84, 18, 8, 0); m.crate(-66, 22, 0, 2, 1); rock(-78, -22, 3.4);
  /* 北岸（z 負，靠壩）：平台 A、渦輪廠房 */
  m.mid(-104, -45, 10, 0); m.tall(-97, -37, 8, Math.PI/2, 7); m.block(-70, -48, 16, 12, 12, 0, 1); m.block(-46, -56, 16, 12, 12, Math.PI/2, 1); m.tall(-82, -66, 12, 0); m.crate(-60, -74, 0, 2, 0); pipe(-92, -88, 0); m.tall(-116, -78, 12, Math.PI/2); m.crate(-126, -62, Math.PI/2, 2, 1); m.mid(-64, -92, 9, Math.PI/2); m.block(-46, -92, 14, 10, 11, 0, 0); m.tall(-76, -110, 14, 0); m.crate(-104, -110, 0, 2, 2); rock(-128, -106, 4.2, 12); m.tall(-150, -108, 12, 0); m.crate(-40, -118, 0, 2, 1); m.mid(-32, -76, 8, 0); m.crate(-46, -34, Math.PI/2, 2, 2); rock(-130, -90, 3.4);
  /* 南岸：叢林與變電站、信標 B */
  m.block(-96, 46, 14, 10, 11, 0, 0); m.tall(-76, 40, 12, 0); m.crate(-114, 34, 0, 2, 2); m.corner(-124, 54, 12, 10, 1, 1); pipe(-46, 52, Math.PI/2); m.tall(-62, 62, 12, Math.PI/2); rock(-28, 44, 3.8); m.crate(-82, 66, 0, 2, 0); m.block(-96, 86, 16, 12, 12, Math.PI/2, 1); m.mid(-66, 102, 10, 0); m.crate(-52, 86, Math.PI/2, 2, 1); rock(-78, 92, 3.4); m.tall(-36, 78, 12, Math.PI/2); m.block(-40, 108, 14, 10, 11, 0, 0); m.tall(-72, 118, 12, 0); m.crate(-112, 108, 0, 2, 1); rock(-124, 92, 4, 12); m.tall(-140, 106, 14, Math.PI/2); m.mid(-18, 66, 8, Math.PI/2); m.crate(-10, 100, 0, 2, 2); m.crate(-160, 98, Math.PI/2, 2, 0); rock(-16, 122, 3.6);
  m.peril = RIVER; m.name = 'CASCADE'; m.jp = 'カスケード'; m.desc = '巨壩腳下的叢林電廠。河道蛇行切開戰場，涉水最快也最沒遮蔽，兩岸的管線與廠房才是藏身處。'; m.env = { dust: [.50, .52, .40] }; return m;
}
/* 戰場機關。只由地圖與時間決定，伺服器、畫面、走位預測各自算都一樣，不必同步。
   at(x,z)：身在其中的程度 0..1；out：最近出口的方向；flow：把機甲推走的速度（公尺/秒） */
export const PERIL = { burn: .085, big: .5, floor: .08, slow: .62 };
const TRENCH = {
  id: 'burn', first: 34, every: 48, warn: 6, dur: 7, z0: 26, z1: 102, w: 9.5, mid: z => (z < 0 ? -1 : 1)*(Math.abs(z)-24)*.35,
  at(x, z) { const a = Math.abs(z), d = Math.abs(x-this.mid(z)); return a > this.z0 && a < this.z1 && d < this.w ? 1-d/this.w*.5 : 0; },
  out(x, z) { const k = (x < this.mid(z) ? -1 : 1)/Math.hypot(1, .35); return [k, -k*.35]; }
};
const RIVER = {
  id: 'flood', first: 42, every: 56, warn: 7, dur: 10, w: 17, mid: z => 24*Math.sin(z/44),
  at(x, z) { const d = Math.abs(x-this.mid(z)); return d < this.w ? 1-(d/this.w)**4 : 0; },
  out(x, z) { return [x < this.mid(z) ? -1 : 1, 0]; },
  flow(x, z, k) { const v = 8.5*k*this.at(x, z), g = 24/44*Math.cos(z/44), l = Math.hypot(1, g); return [g/l*v, v/l]; }
};
/* 現在是哪個階段：s 0 預告、1 發動；left 剩幾秒；k 發動時的強弱，頭尾各一秒漸變 */
export function perilAt(P, t) { if (!P) return null; const u = t-P.first+P.warn; if (u < 0) return null; const q = u % P.every; if (q < P.warn) return { s: 0, left: P.warn-q, k: 0, n: Math.floor(u/P.every) }; const a = q-P.warn; return a < P.dur ? { s: 1, left: P.dur-a, k: Math.min(1, a, P.dur-a), n: Math.floor(u/P.every) } : null; }
const REG = { salt, kiln, port, city, snow, hook, dam }, cache = {};
export const MAP_IDS = Object.keys(REG);
export function getMap(id) { if (!cache[id]) { const m = cache[id] = REG[id](); m.nav(); } return cache[id]; }
