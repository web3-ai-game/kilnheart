/* 程序化建模：倒角盒、旋成體、擠出板。全部輸出封閉外殼，法線朝外。 */
import { ident, mul, trs, xform, norm, sub, cross, dot, TAU } from './math.js';

export class Geo {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.idx = []; this.m = ident(); this.set({}); }
  /* c: 0-1 sRGB；e: 自發光；r: 粗糙；k: 金屬；p: 花紋；t: 陣營色權重 */
  set({ c = [.5, .5, .5], e = 0, r = .6, k = 0, p = 0, t = 0 }) {
    this.C = [...c.map(v => Math.round(v * 255)), Math.round(e * 255)];
    this.M = [Math.round(r * 255), Math.round(k * 255), p, Math.round(t * 255)]; return this;
  }
  at(x, y, z, fn, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const old = this.m; this.m = mul(old, trs(x, y, z, ry, rx, rz, sx, sy, sz)); fn(this); this.m = old; return this;
  }
  v(p, n) {
    const m = this.m, q = xform(m, p);
    // 非等比縮放只用於橢圓化，用反比近似修正法線
    const s = [0, 4, 8].map(i => m[i]**2 + m[i+1]**2 + m[i+2]**2), a = [n[0]/s[0], n[1]/s[1], n[2]/s[2]];
    const w = norm([m[0]*a[0]+m[4]*a[1]+m[8]*a[2], m[1]*a[0]+m[5]*a[1]+m[9]*a[2], m[2]*a[0]+m[6]*a[1]+m[10]*a[2]]);
    this.pos.push(...q); this.nor.push(...w); this.col.push(...this.C); this.mat.push(...this.M); return this.pos.length / 3 - 1;
  }
  poly(pts, ref) {
    let n = [0, 0, 0];
    for (let i = 1; i < pts.length - 1; i++) { const c = cross(sub(pts[i], pts[0]), sub(pts[i+1], pts[0])); n = [n[0]+c[0], n[1]+c[1], n[2]+c[2]]; }
    n = norm(n); const g = pts.reduce((a, p) => [a[0]+p[0]/pts.length, a[1]+p[1]/pts.length, a[2]+p[2]/pts.length], [0, 0, 0]);
    if (dot(n, sub(g, ref)) < 0) n = n.map(v => -v);
    const b = this.v(pts[0], n); for (let i = 1; i < pts.length; i++) this.v(pts[i], n);
    for (let i = 1; i < pts.length - 1; i++) this.idx.push(b, b + i, b + i + 1);
  }
  /* 倒角盒；tx/tz 是頂面縮放（做出斜裝甲），sk 是頂面前後平移 */
  box(x, y, z, w, h, d, b = .07, tx = 1, tz = tx, sk = 0) {
    const X = w / 2, Y = h / 2, Z = d / 2; b = Math.min(b, X * .8, Y * .8, Z * .8);
    const f = (px, py, pz) => { const t = (py + Y) / h; return [x + px * (1 + (tx-1)*t), y + py, z + pz * (1 + (tz-1)*t) + sk * t]; };
    const c = (i, j, k, a) => a === 0 ? f(i*X, j*(Y-b), k*(Z-b)) : a === 1 ? f(i*(X-b), j*Y, k*(Z-b)) : f(i*(X-b), j*(Y-b), k*Z);
    const R = f(0, 0, 0), s = [-1, 1];
    for (const i of s) {
      this.poly([c(i,-1,-1,0), c(i,1,-1,0), c(i,1,1,0), c(i,-1,1,0)], R);
      this.poly([c(-1,i,-1,1), c(1,i,-1,1), c(1,i,1,1), c(-1,i,1,1)], R);
      this.poly([c(-1,-1,i,2), c(1,-1,i,2), c(1,1,i,2), c(-1,1,i,2)], R);
      for (const j of s) {
        this.poly([c(i,j,-1,0), c(i,j,1,0), c(i,j,1,1), c(i,j,-1,1)], R);
        this.poly([c(i,-1,j,0), c(i,1,j,0), c(i,1,j,2), c(i,-1,j,2)], R);
        this.poly([c(-1,i,j,1), c(1,i,j,1), c(1,i,j,2), c(-1,i,j,2)], R);
        for (const k of s) this.poly([c(i,j,k,0), c(i,j,k,1), c(i,j,k,2)], R);
      }
    }
    return this;
  }
  /* 旋成體，profile = [[r,y]...] 由下往上。相鄰段夾角小於 ~45° 才共用平滑法線 */
  lathe(pr, seg = 20, a0 = 0, a1 = TAU) {
    const N = []; for (let i = 0; i < pr.length - 1; i++) { const dr = pr[i+1][0]-pr[i][0], dy = pr[i+1][1]-pr[i][1], l = Math.hypot(dr, dy) || 1; N.push([dy/l, -dr/l]); }
    const mix = (i, j) => { const a = N[i], b = N[j]; if (!b || a[0]*b[0]+a[1]*b[1] < .7) return a; const l = Math.hypot(a[0]+b[0], a[1]+b[1]); return [(a[0]+b[0])/l, (a[1]+b[1])/l]; };
    for (let i = 0; i < N.length; i++) {
      const n0 = mix(i, i-1), n1 = mix(i, i+1); let prev = -1;
      for (let s = 0; s <= seg; s++) {
        const a = a0 + (a1-a0) * s / seg, c = Math.sin(a), d = Math.cos(a);
        const A = this.v([pr[i][0]*c, pr[i][1], pr[i][0]*d], [n0[0]*c, n0[1], n0[0]*d]); this.v([pr[i+1][0]*c, pr[i+1][1], pr[i+1][0]*d], [n1[0]*c, n1[1], n1[0]*d]);
        if (prev >= 0) this.idx.push(prev, prev+1, A, prev+1, A+1, A); prev = A;
      }
    }
    return this;
  }
  /* 圓柱，軸向 Y，帶倒角 */
  cyl(x, y, z, r0, h, r1 = r0, seg = 16, b = .05) {
    b = Math.min(b, h * .3, r0 * .5 + .001, r1 * .5 + .001);
    return this.at(x, y, z, g => g.lathe([[0, 0], [r0 - b, 0], [r0, b], [r1, h - b], [r1 - b, h], [0, h]], seg));
  }
  /* 軸向 -Z 的砲管：z0 起往前 len；末端做中空砲口 */
  barrel(x, y, z, r, len, r1 = r, seg = 12, hole = .6) {
    return this.at(x, y, z, g => g.lathe([[0, 0], [r, 0], [r1, len], [r1*hole, len], [r1*hole*.9, len - r1*1.5], [0, len - r1*1.5]], seg), 0, -Math.PI / 2);
  }
  /* 軸向 X 的關節輪 */
  hub(x, y, z, r, w, seg = 16) { return this.at(x + w/2, y, z, g => g.lathe([[0, 0], [r*.55, 0], [r*.6, w*.06], [r*.92, w*.06], [r, w*.14], [r, w*.86], [r*.92, w*.94], [r*.6, w*.94], [r*.55, w], [0, w]], seg), 0, 0, Math.PI / 2); }
  ball(x, y, z, r, seg = 14, sy = 1) { const p = []; for (let i = 0; i <= 8; i++) { const a = -Math.PI/2 + Math.PI*i/8; p.push([Math.cos(a)*r, Math.sin(a)*r*sy]); } return this.at(x, y, z, g => g.lathe(p, seg)); }
  /* 兩點之間的桿件（液壓桿、支架） */
  rod(a, b, r, seg = 8) {
    const d = sub(b, a), l = Math.hypot(...d), yaw = Math.atan2(d[0], d[2]), pit = Math.acos(d[1] / (l || 1));
    return this.at(a[0], a[1], a[2], g => g.lathe([[0, 0], [r, 0], [r, l], [0, l]], seg), yaw, pit);
  }
  both(fn) { fn(1); fn(-1); return this; }
}
