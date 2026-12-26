"""機甲產生器：尺寸與掛點讀 tools/src/spec.json（來自 js/data.js），每台一個機身函式，腿有四套。
用法：mechs.py -- preview DIR id…   只出預覽圖
      mechs.py -- bake id…          烘焙 + 匯出 + 縮圖"""
import sys, pathlib, json
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *

SPEC = json.loads((ROOT / "tools/src/spec.json").read_text())["mechs"]
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
rx, ry, rz = (lambda a: M.Rotation(a, 4, "X")), (lambda a: M.Rotation(a, 4, "Y")), (lambda a: M.Rotation(a, 4, "Z"))
at = lambda x, y, z: M.Translation((x, y, z))


def paints(a, b, acc, floor=None, gloss=.42, wear=.55, rust=.22):
    """a 主色 b 副色 acc 點綴色。漆面、裸鋼、橡膠、銅件各有明確反光差異"""
    material("skin", a, rough=gloss, wear=wear, rust=rust, dust=.16, bevel=.03); material("trim", b, rough=gloss + .05, wear=wear, rust=rust, dust=.18, bevel=.03); material("acc", acc, rough=gloss - .02, wear=wear * 1.15, rust=rust * .8, dust=.14, bevel=.03)
    material("frame", "#25282c", rough=.46, metal=.55, wear=.5, rust=.18, dust=.16); material("dark", "#101113", kind="metal", rough=.5, metal=.5, rust=.15, dust=.12); material("steel", "#a5a39e", kind="metal", rough=.24, metal=1, rust=.10, dust=.08)
    material("rubber", "#0f0f10", kind="rubber", rough=.86, rust=0, dust=.35); material("hazard", "#c98a12", rough=.45, wear=.9, rust=.25, dust=.2); material("mark", "#d8d4c6", rough=.6, wear=.9, rust=.1, dust=.15); material("copper", "#a8633a", kind="metal", rough=.3, metal=1, rust=.2, dust=.1)
    material("legskin", a, rough=gloss + .04, wear=wear * 1.3, rust=rust + .1, dust=.45, floor=(-2.4, -.8), bevel=.03); material("legtrim", b, rough=gloss + .08, wear=wear * 1.3, rust=rust + .1, dust=.45, floor=(-2.4, -.8), bevel=.03); material("legframe", "#24272a", rough=.5, metal=.5, wear=.7, rust=.3, dust=.4, floor=(-2.6, -1.0)); material("foot", "#303235", rough=.52, metal=.4, wear=1.1, rust=.35, dust=.8, floor=(-.1, .5))
    plain("team", "#2f6bff", rough=.45); plain("glow", "#ffb060", emit=6); plain("glass", "#0b1214", rough=.08, metal=.2); plain("heat", "#ff5a1e", emit=5)


# ================= 通用組件 =================
class Mech(Part):
    seed = 1

    def hull(s, secs, mat="skin", size=.62, skip=.05, b=.03, bolt="steel", area=.05):
        s.seed += 7
        s.loft(secs, mat, b=b, plates=dict(mat=mat, seed=s.seed, size=size, bolt=bolt, skip=skip, min_area=area, gap=.018, th=.026))

    def armor(s, secs, mat="skin", size=1.25, th=.075, gap=.020, core="frame", seed=None, detail=1.0, b=.03):
        """懸掛裝甲：深色骨架外面隔縫掛厚板，切縫少而長；板上再疊次級細節"""
        s.seed += 7; bm = bmesh.new(); R = []
        for y, zb, zl, zh, zt, wb, wm, wt in secs: R.append([bm.verts.new(p) for p in ((wb, y, zb), (wm, y, zl), (wm, y, zh), (wt, y, zt), (-wt, y, zt), (-wm, y, zh), (-wm, y, zl), (-wb, y, zb))])
        for a, c in zip(R, R[1:]):
            for k in range(8): bm.faces.new((a[k], a[(k + 1) % 8], c[(k + 1) % 8], c[k]))
        bm.faces.new(R[0]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        quads = [([v.co.copy() for v in f.verts], f.normal.copy()) for f in bm.faces if len(f.verts) == 4]; ends = [([v.co.copy() for v in f.verts], f.normal.copy()) for f in bm.faces if len(f.verts) == 8]
        s.bevel(bm, .015); s.add(bm, core); rnd = random.Random(seed or s.seed)
        # 八邊形端面拆成上中下三片
        for q, n in ends:
            up = [p for p in q]; zs = sorted(up, key=lambda p: p.z); xs = lambda L: sorted(L, key=lambda p: p.x)
            lo, l2, h2, hi = xs(zs[0:2]), xs(zs[2:4]), xs(zs[4:6]), xs(zs[6:8])
            for a, c in ((lo, l2), (l2, h2), (h2, hi)): quads.append(([a[0], a[1], c[1], c[0]], n))
        for q, n in quads: s.facet(q, n, mat, size, th, gap, rnd, detail)

    def facet(s, q, n, mat, size, th, gap, rnd, detail=1.0):
        n = n.normalized(); P = lambda u, v: q[0].lerp(q[1], u).lerp(q[3].lerp(q[2], u), v); LU, LV = ((q[1] - q[0]).length + (q[2] - q[3]).length) / 2, ((q[3] - q[0]).length + (q[2] - q[1]).length) / 2
        if min(LU, LV) < .09 or LU * LV < .02: return
        cells = [(0, 0, 1, 1)]; done = []
        while cells:
            u0, v0, u1, v1 = cells.pop(); lu, lv = (u1 - u0) * LU, (v1 - v0) * LV
            if max(lu, lv) > size * 1.35:
                c = rnd.choice((.38, .5, .62))
                if lu > lv: m = u0 + (u1 - u0) * c; cells += [(u0, v0, m, v1), (m, v0, u1, v1)]
                else: m = v0 + (v1 - v0) * c; cells += [(u0, v0, u1, m), (u0, m, u1, v1)]
            else: done.append((u0, v0, u1, v1))
        for u0, v0, u1, v1 in done:
            gu, gv = gap / 2 / LU, gap / 2 / LV; lu, lv = (u1 - u0) * LU - gap, (v1 - v0) * LV - gap
            if min(lu, lv) < .06: continue
            h = th * rnd.choice((.8, 1, 1, 1.25)); c = min(h * .45, .026, min(lu, lv) * .2)
            s.tile(P, n, u0 + gu, v0 + gv, u1 - gu, v1 - gv, LU, LV, -.004, h, c, mat)
            if min(lu, lv) < .30 or rnd.random() > .72 * detail: continue
            k = rnd.random(); mu, mv = .11 / LU, .11 / LV; U, W = (P(u1, v0) - P(u0, v0)).normalized(), (P(u0, v1) - P(u0, v0)).normalized(); C = P((u0 + u1) / 2, (v0 + v1) / 2) + n * h
            if k < .34:      # 次級檢修板
                a, b_ = rnd.uniform(.45, .7), rnd.uniform(.4, .7); w, z = (u1 - u0) * a / 2, (v1 - v0) * b_ / 2; uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
                s.tile(P, n, uc - w, vc - z, uc + w, vc + z, LU, LV, h - .01, h + .022, .010, mat); [s.bolt(P(uc + a_ * (w - .04 / LU), vc + b2 * (z - .04 / LV)) + n * (h + .022), n, .015, "steel") for a_ in (-1, 1) for b2 in (-1, 1)]
            elif k < .48 and min(lu, lv) > .4: s.vent(C + n * .012, min(.6, lu * .55), min(.3, lv * .5), 5, n, W if abs(W.z) >= abs(U.z) else U)
            elif k < .80: [s.bolt(P(u, v) + n * h, n, .020, "steel") for u in (u0 + mu * .8, u1 - mu * .8) for v in (v0 + mv * .8, v1 - mv * .8)]
            elif k < .90: d = U if lu > lv else W; s.rod(C - d * .16 + n * .05, C + d * .16 + n * .05, .016, "steel", seg=8); [s.rod(C + d * q_ * .16, C + d * q_ * .16 + n * .055, .016, "steel", seg=8) for q_ in (-1, 1)]
            else: s.lathe([(0, 0), (.075, 0), (.075, .02), (.05, .03), (0, .03)], "steel", M.Translation(C) @ n.to_track_quat("Z", "Y").to_matrix().to_4x4(), 16)

    def tile(s, P, n, u0, v0, u1, v1, LU, LV, z0, z1, c, mat):
        bm = bmesh.new(); r = []; cu, cv = c / LU, c / LV
        for e, a, b in ((z0, 0, 0), (z1 - c, 0, 0), (z1, cu, cv)): r.append([bm.verts.new(P(u, v) + n * e) for u, v in ((u0 + a, v0 + b), (u1 - a, v0 + b), (u1 - a, v1 - b), (u0 + a, v1 - b))])
        for a_, b_ in zip(r, r[1:]):
            for k in range(4): bm.faces.new((a_[k], a_[(k + 1) % 4], b_[(k + 1) % 4], b_[k]))
        t = bm.faces.new(r[2]); bm.normal_update()
        if t.normal.dot(n) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        es = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > .4]; bmesh.ops.bevel(bm, geom=es, offset=min(.008, c * .3), segments=1, affect="EDGES", clamp_overlap=True); s.add(bm, mat, 25)

    def vert(s): s.push(M(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))))      # armor 的長軸改成 Z、截面高度改成 +Y

    def drum(s, x0, x1, y, z, r, cap=True):
        """關節鼓：外環、內盤、螺栓圈"""
        s.rod((x0, y, z), (x1, y, z), r, "frame", seg=32, bev=.03); q = 1 if x1 > x0 else -1
        if cap: s.lathe([(r * .55, 0), (r * .80, 0), (r * .84, .02), (r * .84, .05), (r * .55, .06), (r * .5, .03), (0, .03)], "steel", at(x1 - .005 * q, y, z) @ ry(PI / 2 * q), 32); s.bolts((x1 + .055 * q, y, z), (q, 0, 0), r * .69, 10, r * .07, "steel")

    def ram(s, a, b, r, t=.55):
        """油壓缸：缸筒、亮面活塞桿、兩端耳環"""
        a, b = V(a), V(b); m = a.lerp(b, t); d = (b - a).normalized(); s.rod(a, m, r, "frame", seg=20, bev=.02); s.rod(m - d * r * .8, m, r * 1.14, "trim", seg=20, bev=.01); s.rod(m, b, r * .56, "steel", seg=18); s.rod(a - V(X) * r * 1.3, a + V(X) * r * 1.3, r * .8, "steel", seg=16); s.rod(b - V(X) * r * 1.3, b + V(X) * r * 1.3, r * .8, "frame", seg=16)
        p = V((0, -r * 1.25, 0)); s.rod(a + d * r + p, m - d * r + p, r * .16, "copper", seg=8)

    def ring(s, r, z0=-.42, z1=-.04):
        s.lathe([(0, z0), (r * .88, z0), (r * .94, z0 + .05), (r * .94, z0 + .18), (r, z0 + .2), (r, z1 - .05), (r * .95, z1), (0, z1)], "frame", seg=40)
        s.bolts((0, 0, z1 - .03), Z, r * .97, 24, .022, "steel")

    def panel(s, pts, o, u, v, mat="skin", th=.07, b=.02, bolt=.022):
        """外掛裝甲板 + 四角螺栓"""
        s.slab(pts, th, mat, o=o, u=u, v=v, b=b)
        if bolt:
            U, W = V(u).normalized(), V(v).normalized(); n = U.cross(W).normalized(); c = sum((V((*p, 0)) for p in pts), V()) / len(pts)
            for p in pts:
                q = V((*p, 0)).lerp(c, .16); s.bolt(V(o) + U * q.x + W * q.y + n * th / 2, n, bolt, "steel")

    def window(s, c, w, h, tilt=0, n=1, frame=.07, mat="glass"):
        """前向裝甲窗：框 + n 片玻璃；tilt 往後仰"""
        s.push(at(*c) @ rx(tilt))
        s.box((0, 0, 0), (w + frame * 2, .10, h + frame * 2), "frame", b=.02)
        q = w / n
        for i in range(n): s.box((-w / 2 + q * (i + .5), .045, 0), (q - .035, .03, h), mat, b=.006)
        s.box((0, .10, h / 2 + frame), (w + frame * 2.6, .22, .045), "trim", b=.012); s.pop()

    def eye(s, c, r, n=Y, mat="glow"):
        c, n = V(c), V(n).normalized(); s.tube(c - n * r * .9, c + n * r * .5, r * 1.25, r, "frame", 20, depth=r * .7); s.rod(c - n * r * .3, c - n * r * .12, r * .82, mat, seg=18, bev=.004); s.bolts(c + n * r * .5, n, r * 1.12, 8, r * .08, "steel")

    def lamp(s, c, r=.10):
        c = V(c); s.tube(c - V(Y) * r, c + V(Y) * r * .9, r * 1.3, r, "dark", 16, depth=r * .8); s.rod(c + V(Y) * r * .05, c + V(Y) * r * .2, r * .9, "glow", seg=14, bev=.003)

    def vent(s, c, w, h, n=6, nrm=(0, -1, 0), up=Z, hot=False):
        s.grille(c, w, h, n, "steel", "frame", nrm=nrm, up=up)
        if hot:
            k = V(nrm).normalized(); x = V(up).cross(k).normalized(); s.slab([(-w * .46, -h * .46), (w * .46, -h * .46), (w * .46, h * .46), (-w * .46, h * .46)], .006, "heat", o=V(c) - k * .012, u=x, v=k.cross(x), b=0)

    def flue(s, a, b, r, hot=True):
        """排氣管：隔熱環 + 焦黑管口"""
        a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length
        s.tube(a, b, r, r * .78, "dark", 22, depth=min(L * .5, r * 3)); s.rod(a - d * .04, a + d * .10, r * 1.35, "frame", seg=22)
        for t in (.35, .62): s.rod(a + d * L * t, a + d * (L * t + .06), r * 1.16, "steel", seg=22, bev=.01)
        q = d.to_track_quat("Z", "Y")
        for i in range(6): v = q @ V((math.cos(i * PI / 3), math.sin(i * PI / 3), 0)) * r * 1.13; s.box(a + d * L * .5 + v, (.03, .03, L * .28) if abs(d.z) > .7 else (.03, L * .28, .03), "copper", b=.004)
        if hot: s.rod(b - d * r * 1.6, b - d * r * 1.5, r * .74, "heat", seg=16, bev=.002)

    def tank(s, a, b, r, mat="trim"):
        a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length; s.rod(a, b, r, mat, seg=22, bev=r * .4)
        for t in (.2, .8): s.rod(a + d * (L * t - .03), a + d * (L * t + .03), r * 1.07, "steel", seg=22, bev=.008)
        s.rod(b - d * .02, b + d * .08, r * .3, "copper", seg=12)

    def hatch(s, x, y, z, r=.28):
        s.lathe([(0, 0), (r, 0), (r * 1.08, .02), (r * 1.08, .06), (r * .9, .10), (0, .115)], "skin", at(x, y, z), 28); s.bolts((x, y, z + .062), Z, r * .99, 10, .015, "steel")
        s.pipe([(x - r * .4, y, z + .09), (x - r * .35, y, z + .16), (x + r * .35, y, z + .16), (x + r * .4, y, z + .09)], .013, "steel")

    def crate(s, c, d, mat="trim"):
        s.box(c, d, mat, b=.025); s.box((c[0], c[1], c[2] + d[2] / 2 + .012), (d[0] + .03, d[1] + .03, .03), mat, b=.008); [s.box((c[0] + q * d[0] * .28, c[1] - d[1] / 2 - .012, c[2] + d[2] * .28), (.05, .02, .09), "steel", b=.004) for q in (-1, 1)]

    def mast(s, x, y, z, h, lean=-.2):
        s.rod((x, y, z - .05), (x, y, z + .10), .045, "frame", seg=12); s.rod((x, y, z + .1), (x + lean * .1, y + lean * .3, z + h), .012, "dark", r1=.005, seg=6, bev=.001)

    def beacon(s, x, y, z): s.rod((x, y, z - .03), (x, y, z + .06), .05, "frame", seg=12); s.rod((x, y, z + .06), (x, y, z + .13), .036, "heat", seg=12, bev=.01)

    def smoke(s, x, y, z, n=3, side=1):
        s.box((x, y + (n - 1) * .065, z), (.24, n * .13 + .08, .06), "frame", b=.01)
        for i in range(n): s.tube((x + side * .02, y + i * .13, z), (x + side * .18, y + .10 + i * .13, z + .2), .052, .038, "dark", 12)

    def hose(s, *p, r=.028): s.pipe(p, r, "rubber")

    def tubes(s, c, nx, nz, r, L, pitch, mat="skin", tip="heat"):
        """火箭艙：蜂巢排列的發射管，朝 +Y"""
        x, y, z = c; w, h = nx * pitch, nz * pitch
        s.box((x, y - L / 2, z), (w + .10, L, h + .10), mat, b=.03); s.box((x, y - .03, z), (w + .14, .10, h + .14), "trim", b=.015)
        for i in range(nx):
            for j in range(nz):
                q = (x - w / 2 + (i + .5) * pitch, z - h / 2 + (j + .5) * pitch); s.tube((q[0], y - .05, q[1]), (q[0], y + .05, q[1]), r, r * .8, "dark", 12, depth=.09); s.rod((q[0], y - .04, q[1]), (q[0], y + .012, q[1]), r * .6, tip, r1=r * .2, seg=10, bev=.004)

    def coil(s, a, b, r, n=6, core=.55):
        """線圈：銅環疊在絕緣芯上"""
        a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length; s.rod(a, b, r * core, "rubber", seg=20); q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        for i in range(n):
            t = L * (i + .5) / n; s.lathe([(r * core, -.035), (r * .92, -.045), (r, -.02), (r, .02), (r * .92, .045), (r * core, .035)], "copper", M.Translation(a + d * t) @ q, 28)

    def arms(s, sp, x0, stout=1.0):
        """側掛點：由機身 x0 伸到掛點，頂部掛點則是砲座"""
        for sz, gx, gy, gz in sp["slots"]:
            k = {"L": .82, "M": 1.0, "H": 1.25}[sz] * stout; y, z = -gz, gy; q = 1 if gx > 0 else -1
            if abs(gx) > .5 and abs(gx) > x0 * .8:
                e = abs(gx) - .28 * k; s.push(M.Diagonal((q, 1, 1, 1))); s.rod((x0 - .35, y, z), (e, y, z), .30 * k, "frame", seg=28, bev=.03); s.rod((e - .06, y, z), (e + .08, y, z), .23 * k, "steel", seg=28, bev=.02)
                s.lathe([(.31 * k, 0), (.38 * k, .02), (.38 * k, .11), (.31 * k, .13)], "trim", at((x0 + e) / 2 - .06, y, z) @ ry(PI / 2), 28); s.bolts((e + .082, y, z), X, .17 * k, 8, .025, "steel"); s.box((e - .10, y - .02, z - .36 * k), (.18, .56 * k, .22 * k), "frame", b=.03)
                s.rod((x0 - .05, y - .45 * k, z - .28 * k), (e - .1, y - .2 * k, z - .36 * k), .045 * k, "steel", seg=12); s.hose((x0 - .1, y - .62 * k, z + .42), (x0 + .15, y - .6 * k, z + .5), (e - .04, y - .4 * k, z + .32), (e, y - .24 * k, z + .05)); s.hose((x0 - .1, y - .7 * k, z + .36), (x0 + .2, y - .72 * k, z + .38), (e, y - .46 * k, z + .1), (e, y - .22 * k, z - .14), r=.02); s.pop()
            else:
                s.push(at(gx, y, 0)); s.lathe([(0, z - .75 * k), (.46 * k, z - .75 * k), (.50 * k, z - .7 * k), (.50 * k, z - .56 * k), (.40 * k, z - .52 * k), (.40 * k, z - .42 * k), (0, z - .42 * k)], "frame", seg=28); s.bolts((0, 0, z - .555 * k), Z, .45 * k, 12, .018, "steel")
                for t in (-1, 1): s.slab([(-.26 * k, -.46 * k), (.26 * k, -.46 * k), (.13 * k, .12 * k), (-.13 * k, .12 * k)], .07 * k, "trim", o=(t * .33 * k, 0, z), b=.012); s.rod((t * .28 * k, 0, z), (t * .40 * k, 0, z), .09 * k, "steel", seg=16)
                s.pop()

    def number(s, t, x, y, z, size=.24): [s.text(t, (q * x, y, z), size, "mark", n=(q, 0, 0)) for q in (-1, 1)]

    def cheek(s, x, pts, mat="skin", lean=.08, strip=True):
        """左右側甲，x 是離中線距離"""
        def f():
            s.panel(pts, (x, 0, 0), Y, (lean, 0, 1), mat, .085, .024)
            c = [sum(p[i] for p in pts) / len(pts) for i in (0, 1)]; q = [(c[0] + (p[0] - c[0]) * .62, c[1] + (p[1] - c[1]) * .55) for p in pts]; s.slab(q, .035, mat, o=(x + .055, 0, 0), u=Y, v=(lean, 0, 1), b=.012)
            for p in pts[::2]: s.rod((x - .28, c[0] + (p[0] - c[0]) * .6, c[1] + (p[1] - c[1]) * .6), (x, c[0] + (p[0] - c[0]) * .6, c[1] + (p[1] - c[1]) * .6), .055, "frame", seg=10)
            if strip: y0, y1 = min(p[0] for p in pts), max(p[0] for p in pts); s.slab([(c[0] - (y1 - y0) * .2, c[1] - .035), (c[0] + (y1 - y0) * .2, c[1] - .035), (c[0] + (y1 - y0) * .2, c[1] + .035), (c[0] - (y1 - y0) * .2, c[1] + .035)], .02, "team", o=(x + .08, 0, 0), u=Y, v=(lean, 0, 1), b=.004)
        s.mirror(f)



# ================= 腿：粗壯的骨架外掛厚甲 =================
RIG = {"biped": (.55, .57, .46, 1.26), "bird": (.56, .60, .44, 1.28), "quad": (.82, 1.02, .46, 2.15), "tri": (.66, .72, .46, 2.05)}


def legs(sp):
    r, h, kind = sp["r"], sp["hip"], sp["legs"]; L1, L2, xs, _ = RIG[kind]; L1 *= h; L2 *= h; multi = kind in ("quad", "tri")
    at_ = {"biped": [(-xs, 0), (xs, 0)], "bird": [(-xs, 0), (xs, 0)], "quad": [(-xs, xs), (xs, xs), (-xs, -xs), (xs, -xs)], "tri": [(0, xs), (-xs * .95, -xs * .67), (xs * .95, -xs * .67)]}[kind]; at_ = [(x * r, y * r) for x, y in at_]
    q = r / 2.9 * ({"輕型": 1.02, "中型": 1.06, "重型": 1.08, "巨像": 1.16}[sp["cls"]]) * (.92 if multi else 1); w = .56 * q; H, A, S, F = (Mech(n) for n in ("hips", "thigh", "shin", "foot"))
    # 骨盆
    H.lathe([(0, -.45 * q), (.9 * q, -.45 * q), (1.02 * q, -.34 * q), (1.10 * q, -.06), (1.20 * q, -.02), (1.20 * q, .04), (0, .04)], "frame", seg=40); H.bolts((0, 0, .04), Z, 1.12 * q, 28, .026, "steel")
    if not multi:
        x = at_[1][0]; H.box((0, 0, -.42 * q), (x * 1.5, 1.1 * q, .66 * q), "frame", b=.06, tx=.95, ty=.9)
        for f in (1, -1): H.push(rz(0 if f > 0 else PI)); H.vert(); H.armor([(-1.02 * q, .44 * q, .46 * q, .66 * q, .70 * q, .18 * q, .26 * q, .18 * q), (-.62 * q, .48 * q, .52 * q, .86 * q, .92 * q, .36 * q, .46 * q, .34 * q), (.0, .44 * q, .5 * q, .80 * q, .86 * q, .42 * q, .52 * q, .40 * q)], "trim", size=.9, th=.06); H.pop(); H.pop()
        H.slab([(-.22 * q, -.10 * q), (.22 * q, -.10 * q), (.22 * q, .02), (-.22 * q, .02)], .03, "team", o=(0, .99 * q, -.42 * q), u=(-1, 0, 0), v=(0, .08, 1), b=.006)
        H.mirror(lambda: (H.rod((x * .35, 0, -.10), (x - w * .2, 0, -.10), .50 * q, "frame", seg=32, bev=.04), H.hose((x * .4, -.55 * q, -.1), (x * .7, -.78 * q, -.2), (x, -.66 * q, -.5), (x, -.4 * q, -.8), r=.045 * q), H.hose((x * .5, -.5 * q, -.0), (x * .8, -.7 * q, -.05), (x * 1.05, -.6 * q, -.4), (x * 1.05, -.4 * q, -.7), r=.035 * q)))
    else:
        for x, y in at_: H.push(at(x, y, -.1) @ rz(math.atan2(y, x) - PI / 2)); H.box((0, -.55 * q, 0), (1.15 * q, 1.2 * q, .85 * q), "frame", b=.07); H.mirror(lambda: (H.slab([(-.30 * q, -.42 * q), (.42 * q, -.34 * q), (.55 * q, 0), (.42 * q, .34 * q), (-.30 * q, .42 * q)], .16 * q, "frame", o=(.70 * q, 0, 0), b=.03), H.drum(.72 * q, .86 * q, 0, 0, .34 * q))); H.pop()
    # 大腿
    A.drum(-w * .4, w * 1.02, 0, 0, .50 * q); A.drum(w * .4, -w * 1.02, 0, 0, .50 * q); A.drum(-w * .4, w * .92, 0, -L1, .40 * q); A.drum(w * .4, -w * .92, 0, -L1, .40 * q)
    A.box((0, 0, -L1 * .5), (w * 1.15, .56 * q, L1 * .86), "frame", b=.05)
    A.vert(); f = 1.0; A.armor([(-L1 * .74, .10 * q, .20 * q, .50 * q, .58 * q, w * .62, w * .88, w * .62), (-L1 * .60, -.06 * q, .08 * q, .62 * q, .74 * q, w * .80, w * 1.10, w * .74), (-L1 * .16, -.10 * q, .06 * q, .72 * q, .86 * q, w * .86, w * 1.22, w * .80), (L1 * .10, .02 * q, .12 * q, .60 * q, .72 * q, w * .7, w * 1.02, w * .64)], "legskin", size=1.0 * q, th=.08 * q); A.pop()
    A.mirror(lambda: (A.ram((w * .42, -.40 * q, -L1 * .06), (w * .42, -.34 * q, -L1 * .92), .115 * q), A.hose((w * .8, -.30 * q, -.05), (w * 1.0, -.56 * q, -L1 * .3), (w * .9, -.52 * q, -L1 * .7), (w * .7, -.24 * q, -L1 * .98), r=.035 * q), A.slab([(-.20 * q, -L1 * .22), (.34 * q, -L1 * .22), (.26 * q, -L1 * .52), (-.14 * q, -L1 * .52)], .05 * q, "legtrim", o=(w * 1.24 + .05 * q, .28 * q, 0), b=.014)))
    A.slab([(-w * .34, -.05 * q), (w * .34, -.05 * q), (w * .34, .05 * q), (-w * .34, .05 * q)], .03, "team", o=(0, .87 * q, -L1 * .26), u=(-1, 0, 0), v=(0, .1, 1), b=.006)
    # 小腿：膝甲 + 外擴脛甲 + 小腿肚推進器
    S.box((0, -.02, -L2 * .48), (w * .95, .50 * q, L2 * .88), "legframe", b=.05); S.drum(-w * .3, w * .72, 0, -L2, .30 * q); S.drum(w * .3, -w * .72, 0, -L2, .30 * q)
    S.vert(); S.armor([(-L2 * .15, .30 * q, .34 * q, .56 * q, .62 * q, w * .45, w * .64, w * .42), (.02, .34 * q, .40 * q, .74 * q, .82 * q, w * .56, w * .78, w * .5), (.36 * q, .30 * q, .36 * q, .56 * q, .62 * q, w * .40, w * .58, w * .36)], "legtrim", size=.8 * q, th=.07 * q)
    st = STYLE[sp["id"]][1]
    if st == "tank": S.armor([(-L2 * .86, -.38 * q, -.22 * q, .46 * q, .58 * q, w * .78, w * 1.10, w * .72), (-L2 * .66, -.56 * q, -.34 * q, .62 * q, .78 * q, w * .90, w * 1.30, w * .84), (-L2 * .34, -.52 * q, -.30 * q, .52 * q, .68 * q, w * .78, w * 1.10, w * .72), (-L2 * .17, -.36 * q, -.22 * q, .36 * q, .46 * q, w * .58, w * .80, w * .54)], "legskin", size=1.0 * q, th=.08 * q); S.pop()
    elif st == "slab":      # 平直厚板脛甲：前板一體、側板外掛、下緣外擴
        S.armor([(-L2 * .90, .02, .10 * q, .50 * q, .62 * q, w * .92, w * 1.12, w * .80), (-L2 * .80, .02, .10 * q, .62 * q, .76 * q, w * .96, w * 1.18, w * .84), (-L2 * .22, .02, .10 * q, .40 * q, .54 * q, w * .66, w * .84, w * .54), (-L2 * .15, .04, .10 * q, .30 * q, .40 * q, w * .54, w * .70, w * .44)], "legskin", size=1.6 * q, th=.09 * q); S.pop()
        S.mirror(lambda: (S.panel([(-.56 * q, -L2 * .80), (.10 * q, -L2 * .86), (.22 * q, -L2 * .30), (-.10 * q, -L2 * .18), (-.46 * q, -L2 * .34)], (w * 1.02, 0, 0), Y, (-.05, 0, 1), "legskin", .12 * q, .03, .03), S.rod((w * .3, -.36 * q, -L2 * .40), (w * 1.0, -.36 * q, -L2 * .44), .07 * q, "steel", seg=12))); S.box((0, -.34 * q, -L2 * .52), (w * 1.5, .34 * q, L2 * .46), "legframe", b=.05); S.slab([(-w * .16, -L2 * .30), (w * .16, -L2 * .30), (w * .24, -L2 * .76), (-w * .24, -L2 * .76)], .07 * q, "acc", o=(0, .74 * q, 0), u=(-1, 0, 0), v=(0, -.12, 1), b=.02)
    else:                   # blade：後掠鰭、收腰
        S.armor([(-L2 * .90, -.10 * q, -.02, .34 * q, .44 * q, w * .62, w * .84, w * .52), (-L2 * .55, -.30 * q, -.16 * q, .50 * q, .66 * q, w * .72, w * 1.02, w * .56), (-L2 * .15, -.24 * q, -.12 * q, .34 * q, .44 * q, w * .50, w * .70, w * .40)], "legskin", size=1.5 * q, th=.08 * q); S.pop()
        S.mirror(lambda: S.slab([(.30 * q, -L2 * .16), (.36 * q, -L2 * .72), (-.30 * q, -L2 * .66), (-1.02 * q, -L2 * .04), (-.72 * q, L2 * .05), (-.20 * q, -L2 * .10)], .13 * q, "legtrim", o=(w * .98, 0, 0), b=.035)); S.slab([(-w * .14, -L2 * .18), (w * .14, -L2 * .18), (w * .10, -L2 * .84), (-w * .10, -L2 * .84)], .06 * q, "acc", o=(0, .66 * q, 0), u=(-1, 0, 0), v=(0, .06, 1), b=.018)
    S.vent((0, -(.66 if st == 'tank' else .54) * q, -L2 * .52), w * .95, L2 * .26, 6, (0, -1, .06), hot=True); S.mirror(lambda: (S.ram((w * .52, -.20 * q, -L2 * .74), (w * .52, -.18 * q, -L2 * 1.02), .085 * q, .5), S.ram((w * .52, .30 * q, -L2 * .74), (w * .52, .26 * q, -L2 * 1.02), .085 * q, .5), S.slab([(-.22 * q, -L2 * .40), (.26 * q, -L2 * .40), (.34 * q, -L2 * .66), (-.26 * q, -L2 * .66)], .05 * q, "acc", o=(w * 1.10 + .05 * q, .08 * q, 0), v=(-.18, 0, 1), b=.014) if st == "tank" else None))
    S.slab([(-w * .30, -.05 * q), (w * .30, -.05 * q), (w * .30, .05 * q), (-w * .30, .05 * q)], .03, "team", o=(0, .80 * q, -L2 * .52), u=(-1, 0, 0), v=(0, -.1, 1), b=.006)
    # 腳：寬大承重腳掌
    j = .3 * r / 2.4; F.drum(-w * .5, w * .95, 0, j + .02, .27 * q); F.drum(w * .5, -w * .95, 0, j + .02, .27 * q)
    def toe(x, y, a, L, tw, hz):
        L *= q; tw *= q; F.push(at(x * q, y * q, 0) @ rz(a)); F.armor([(-.10, .03, .08, .34 * q * hz, .42 * q * hz, tw * .46, tw * .54, tw * .40), (L * .55, .02, .07, .28 * q * hz, .36 * q * hz, tw * .46, tw * .54, tw * .40), (L, .02, .05, .12 * q, .16 * q, tw * .30, tw * .36, tw * .26)], "legtrim", size=.8 * q, th=.05 * q, core="foot", detail=.6)
        for d in (-.3, .3): F.slab([(L * .92, .0), (L * 1.20, 0), (L * 1.08, .14 * q), (L * .94, .18 * q)], tw * .32, "steel", o=(d * tw, 0, 0), b=.02)
        [F.box((0, L * (.15 + i * .26), .0), (tw * 1.12, .12 * q, .07), "rubber", b=.012) for i in range(3)]; F.pop()
    if multi: F.lathe([(0, 0), (.92 * q, 0), (1.0 * q, .05), (.94 * q, .20 * q), (.56 * q, .36 * q), (.42 * q, .42 * q), (0, .42 * q)], "foot", seg=10, smooth=20); [toe(math.cos(a) * .5, math.sin(a) * .5, a - PI / 2, .62, .56, .75) for a in (PI / 2 + i * PI / 2 + (0 if kind == "tri" else PI / 4) for i in range(4))]
    else: F.box((0, -.02, .22 * q), (1.10 * q, 1.15 * q, .40 * q), "foot", b=.06, tx=.72, ty=.7); toe(-.34, .42, .10, 1.0, .62, 1.0); toe(.34, .42, -.10, 1.0, .62, 1.0); toe(0, -.42, PI, .62, .80, .9)
    return (H, A, S, F), dict(L1=L1, L2=L2, at=at_, k=r / 2.4, kind=kind)


# ================= 軀幹組件 =================
# 肩甲、腿甲款式：同一套骨架，外形各自不同
STYLE = dict(finch=("blade", "blade"), spider=("cage", "slab"), jackal=("blade", "blade"), wraith=("blade", "slab"), wasp=("round", "blade"), lion=("block", "slab"), drum=("round", "tank"), heron=("cage", "blade"), harrier=("sode", "blade"), forge=("round", "tank"), volt=("slope", "slab"), aegis=("cage", "slab"), raptor=("sode", "blade"),
             candle=("block", "tank"), turtle=("slope", "tank"), bison=("slope", "tank"), hydra=("sode", "slab"), ding=("sode", "slab"), reaver=("spike", "slab"), monolith=("block", "tank"))


def pauldron(T, st, cx, y, z, W, k, th, mat):
    """外側為 +X。每式都露出底下的支架，厚度看得見"""
    team = lambda x, zz, u=Y, v=Z, w=.34: T.slab([(-w * k, -.035), (w * k, -.035), (w * k, .05), (-w * k, .05)], .035, "team", o=(x, 0, zz), u=u, v=v, b=.006)
    T.push(at(cx, y, z))
    T.box((0, 0, .05), (W * 1.2, 1.1 * k * th, .16), "frame", b=.04); [T.ram((q, -.30 * k, -.25 * k), (q * 1.1 + .1, -.1 * k, .25 * k), .06 * k) for q in (-W * .4, W * .4)]
    if st == "block":
        T.push(ry(.10)); T.armor([(-1.05 * k * th, .02, .16 * k, .52 * k, .70 * k, W * .72, W * .94, W * .66), (-.55 * k * th, -.06, .10 * k, .74 * k, .98 * k, W * .85, W * 1.12, W * .76), (.50 * k * th, -.06, .10 * k, .74 * k, .98 * k, W * .85, W * 1.12, W * .76), (1.05 * k * th, .04, .16 * k, .48 * k, .62 * k, W * .68, W * .90, W * .60)], mat, size=1.05 * k, th=.09 * k)
        T.panel([(-.66 * k * th, .16 * k), (.66 * k * th, .16 * k), (.50 * k * th, -.50 * k), (-.50 * k * th, -.50 * k)], (W * 1.14 + .06, 0, 0), Y, (-.10, 0, 1), "acc", .11 * k, .03, .028); team(W * 1.12 + .10 * k, .46 * k); T.lamp((W * .2, 1.10 * k * th, .34 * k), .085 * k); T.pop()
    elif st == "sode":      # 大袖：四片疊甲往外下方展開
        T.armor([(-.80 * k * th, .06, .12 * k, .40 * k, .50 * k, W * .60, W * .82, W * .52), (.80 * k * th, .06, .12 * k, .40 * k, .50 * k, W * .60, W * .82, W * .52)], "trim", size=1.0 * k, th=.06 * k)
        for i in range(4):
            w = (.92 + i * .07) * k * th; x = W * .42 + i * .20 * k; zz = .56 * k - i * .36 * k; v = (.62 - i * .12, 0, -.70); T.panel([(-w, 0), (w, 0), (w * 1.04, .52 * k), (w * .5, .60 * k), (-w * .5, .60 * k), (-w * 1.04, .52 * k)][::-1], (x, 0, zz), Y, v, "acc" if i == 0 else mat, .11 * k, .028, .024)
            [T.rod((x + .02, q * w * .55, zz - .02), (x + .14 * k, q * w * .55, zz - .24 * k), .04 * k, "steel", seg=10) for q in (-1, 1)]
        T.slab([(-.34 * k, -.05), (.34 * k, -.05), (.34 * k, .03), (-.34 * k, .03)], .04, "team", o=(W * .42 + .36 * k, 0, .30 * k), u=Y, v=(.55, 0, -.72), b=.006)
    elif st == "blade":     # 後掠刀翼
        T.push(rx(.12)); T.armor([(1.10 * k * th, .02, .08 * k, .22 * k, .28 * k, W * .40, W * .56, W * .34), (.35 * k * th, -.04, .08 * k, .50 * k, .64 * k, W * .72, W * .98, W * .58), (-.75 * k * th, .06, .20 * k, .72 * k, .92 * k, W * .60, W * .86, W * .42), (-1.75 * k * th, .55 * k, .62 * k, .86 * k, .98 * k, W * .22, W * .34, W * .14)], mat, size=1.2 * k, th=.075 * k)
        T.slab([(1.15 * k * th, .16 * k), (.30 * k * th, .02), (-1.25 * k * th, .40 * k), (-1.30 * k * th, .62 * k), (.25 * k * th, .30 * k)], .09 * k, "acc", o=(W * 1.02 + .06, 0, 0), b=.025); team(W * 1.02, .52 * k, (0, 1, -.12)); T.pop()
    elif st == "round":     # 鑄造圓肩：厚邊圈、輻射肋
        R = W * 1.10; T.push(M.Diagonal((1, 1.12 * th, 1, 1))); T.lathe([(R * .98, -.10 * k), (R * 1.10, -.08 * k), (R * 1.12, .12 * k), (R * 1.02, .16 * k)], "acc", seg=40); T.lathe([(0, .02), (R * .98, .02), (R * 1.02, .20 * k), (R * .94, .52 * k), (R * .70, .78 * k), (R * .36, .90 * k), (0, .92 * k)], mat, seg=40, smooth=40); T.bolts((0, 0, .02 * k), Z, R * 1.11, 26, .026, "steel")
        for i in range(8): T.push(rz((i + .5) * PI / 4)); T.slab([(R * .42, .84 * k), (R * .72, .74 * k), (R * .96, .50 * k), (R * 1.04, .18 * k), (R * 1.10, .18 * k), (R * 1.04, .58 * k), (R * .78, .86 * k), (R * .42, .97 * k)], .10 * k, "trim", u=X, b=.02); T.pop()
        T.lathe([(0, 0), (R * .32, 0), (R * .32, .05), (R * .24, .08), (0, .08)], "steel", at(0, 0, .90 * k), 28); T.pop(); team(R * 1.13, .02)
    elif st == "slope":     # 傾斜厚板：前後兩片大斜板夾一道脊
        for q in (1, -1): T.panel([(-W * .92, 0), (W * 1.02, 0), (W * .78, .98 * k), (-W * .72, .98 * k)] if q < 0 else [(-W * 1.02, 0), (W * .92, 0), (W * .72, .98 * k), (-W * .78, .98 * k)], (0, q * 1.02 * k * th, -.05), (-q, 0, 0), (0, -q * .72, .72), mat, .17 * k, .04, .04)
        T.panel([(-.98 * k * th, -.10 * k), (.98 * k * th, -.10 * k), (.40 * k, .72 * k), (-.40 * k, .72 * k)], (W * 1.02, 0, -.02), Y, (-.22, 0, 1), "acc", .17 * k, .04, .04); T.box((0, 0, .66 * k), (W * 1.7, .62 * k, .22 * k), "trim", b=.05); T.vent((0, 0, .78 * k), W * 1.0, .36 * k, 5, Z, Y); team(W * .90 + .06 * k, .46 * k, Y, (-.22, 0, 1)); T.box((0, 0, .25 * k), (W * 1.5, 1.3 * k, .5 * k), "frame", b=.06)
    elif st == "spike":     # 鬼角肩
        T.armor([(-.95 * k * th, -.02, .10 * k, .46 * k, .60 * k, W * .66, W * .92, W * .56), (0, -.10 * k, .04 * k, .74 * k, .96 * k, W * .84, W * 1.12, W * .66), (.95 * k * th, -.02, .10 * k, .46 * k, .60 * k, W * .66, W * .92, W * .56)], mat, size=.9 * k, th=.085 * k)
        for i, q in enumerate((-.62, 0, .62)): L = (.85 if i == 1 else .62) * k; T.lathe([(0, 0), (.24 * k, 0), (.24 * k, .07 * k), (.16 * k, .11 * k), (.13 * k, .12 * k), (.02, L), (0, L)], "steel", at(W * .95, q * k * th, .52 * k) @ ry(.95), 16)
        T.panel([(-.80 * k * th, .10 * k), (.80 * k * th, .10 * k), (.30 * k, -.70 * k), (-.30 * k, -.70 * k)], (W * 1.12 + .05, 0, .05), Y, (-.12, 0, 1), "acc", .11 * k, .03, .03); team(W * 1.12 + .10 * k, .02)
    else:                   # cage：外露支架＋平板護盾
        [T.rod((-W * .7, q * .62 * k * th, .10 * k), (W * .95, q * .62 * k * th, .40 * k), .085 * k, "frame", seg=16) for q in (-1, 1)]; [T.box((x, 0, .34 * k), (.12 * k, 1.5 * k * th, .14 * k), "frame", b=.02) for x in (-W * .4, W * .5)]
        T.panel([(-1.05 * k * th, -.40 * k), (.75 * k * th, -.40 * k), (1.05 * k * th, 0), (.80 * k * th, .72 * k), (-.75 * k * th, .72 * k), (-1.10 * k * th, .20 * k)], (W * 1.06, 0, .16 * k), Y, (-.08, 0, 1), mat, .13 * k, .035, .03); T.panel([(-.62 * k * th, -.20 * k), (.45 * k * th, -.20 * k), (.62 * k * th, .06 * k), (.45 * k * th, .48 * k), (-.50 * k * th, .48 * k)], (W * 1.06 + .11 * k, 0, .16 * k), Y, (-.08, 0, 1), "acc", .08 * k, .02, .022); team(W * 1.06 + .17 * k, .30 * k)
        T.armor([(-.50 * k * th, .36 * k, .42 * k, .62 * k, .72 * k, W * .56, W * .76, W * .50), (.55 * k * th, .36 * k, .42 * k, .56 * k, .64 * k, W * .50, W * .68, W * .44)], "trim", size=.8 * k, th=.05 * k); T.tank((-W * .1, -.62 * k * th, .62 * k), (-W * .1, .30 * k * th, .62 * k), .13 * k, "hazard")
    T.pop()

def shoulders(T, sp, x0, th=1.0, paul=True, mat="skin", zt=None):
    """寬肩：粗懸臂 + 武器軸承 + 多片肩甲罩。頂掛點用旋轉砲座"""
    for sz, gx, gy, gz in sp["slots"]:
        k = {"L": .95, "M": 1.12, "H": 1.35}[sz] * (sp["r"] / 2.9) ** .35; y, z, s = -gz, gy, (1 if gx > 0 else -1)
        if abs(gx) > .55 * sp["r"]:
            e = abs(gx) - .10; T.push(M.Diagonal((s, 1, 1, 1))); T.box(((x0 + e) / 2 - .15, y - .05, z + .02), (e - x0 + .5, .95 * k, .62 * k), "frame", b=.06); T.drum(x0 - .2, e - .12, y, z, .44 * k, False); T.drum(e - .30, e, y, z, .36 * k)
            T.ram((x0 + .05, y - .52 * k, z - .30 * k), (e - .15, y - .40 * k, z - .28 * k), .08 * k); T.hose((x0 - .1, y - .62 * k, z + .5), (x0 + .25, y - .8 * k, z + .55), (e - .1, y - .62 * k, z + .3), (e - .02, y - .3 * k, z)); T.hose((x0 - .1, y - .55 * k, z + .4), (x0 + .3, y - .7 * k, z + .42), (e - .15, y - .55 * k, z + .1), (e - .02, y - .3 * k, z - .15), r=.036)
            if paul:
                W = (e - x0) * .5 + .34 * k; cx = (x0 + e) / 2 + .12; zz = zt or z + .52 * k; pauldron(T, STYLE[T.id][0], cx, y, zz, W, k, th, mat)
            T.pop()
        else:
            T.push(at(gx, y, 0)); T.lathe([(0, z - .95 * k), (.62 * k, z - .95 * k), (.68 * k, z - .88 * k), (.68 * k, z - .70 * k), (.52 * k, z - .64 * k), (.52 * k, z - .5 * k), (0, z - .5 * k)], "frame", seg=36); T.bolts((0, 0, z - .695 * k), Z, .60 * k, 16, .024, "steel")
            for t in (-1, 1): T.push(at(t * .44 * k, 0, z)); T.slab([(-.42 * k, -.56 * k), (.42 * k, -.56 * k), (.24 * k, .20 * k), (-.24 * k, .20 * k)], .14 * k, "trim", b=.03); T.drum(0, t * .16 * k, 0, 0, .18 * k); T.pop()
            T.pop()


def engine(T, y, z0, z1, w, flues=2, r=.24, up=.9, tanks=True):
    """背後動力包：散熱排、排氣管、油罐、管線"""
    H = z1 - z0; T.armor([(y - .62, z0 + .16, z0 + .28, z1 - .30, z1 - .16, w * .70, w * .88, w * .66), (y - .30, z0, z0 + .16, z1 - .14, z1, w * .86, w * 1.04, w * .80), (y + .10, z0, z0 + .16, z1 - .14, z1, w * .86, w * 1.04, w * .80)], "trim", size=1.1, th=.07)
    T.mirror(lambda: T.vent((w * .40, y - .72, z0 + H * .56), w * .60, H * .52, 8, (0, -1, 0), hot=True)); T.vent((0, y - .72, z0 + H * .18), w * .8, H * .2, 4, (0, -1, 0))
    def side():
        for i in range(flues // 2): x = w * (.62 - .42 * i); T.flue((x, y - .22, z1 - .05), (x + .06, y - .50 - i * .1, z1 + up - i * .2), r * (1 - i * .15))
        if tanks: T.tank((w * 1.12, y - .28, z0 + .1), (w * 1.12, y - .28, z0 + H * .78), .20, "hazard")
        T.hose((w * 1.1, y - .28, z0 + H * .82), (w * .95, y - .1, z1 + .12), (w * .5, y + .1, z1 + .08), r=.045); T.hose((w * .3, y - .60, z1 - .1), (w * .35, y - .4, z1 + .2), (w * .2, y + .2, z1 + .10), r=.035)
    T.mirror(side)


def cockpit(T, c, w, h=.16, tilt=-.3, n=4):
    """小而深的觀察窗，機體才顯得巨大"""
    T.push(at(*c) @ rx(tilt)); T.box((0, -.10, 0), (w + .34, .34, h + .30), "frame", b=.05); [T.box((-w / 2 + w * (i + .5) / n, .055, 0), (w / n - .05, .05, h), "glass", b=.01) for i in range(n)]; T.box((0, .16, h / 2 + .12), (w + .44, .34, .09), "acc", b=.025); T.box((0, .10, -h / 2 - .10), (w + .36, .20, .08), "trim", b=.02); T.mirror(lambda: T.lamp((w / 2 + .34, .10, -.02), .075)); T.pop()


def deck(T, y0, y1, z, w):
    """頂板細節：艙口、天線、煙幕、導軌"""
    T.hatch(-w * .35, (y0 + y1) / 2, z, .30); T.mast(w * .55, y0 + .15, z, 1.5); T.beacon(-w * .6, y0 + .1, z); T.mirror(lambda: T.smoke(w * .72, y1 - .5, z + .02, 3)); T.crate((w * .35, y0 + .3, z + .12), (.55, .34, .22)); T.pipe([(w * .1, y0 + .1, z + .05), (w * .12, (y0 + y1) / 2, z + .07), (0, y1 - .1, z + .04)], .03, "copper")


# ================= 機身 =================
def candle(T, sp):
    T.ring(1.35); T.armor([(-1.25, .10, .42, 2.0, 2.45, 1.15, 1.55, 1.10), (.35, -.04, .34, 2.05, 2.60, 1.25, 1.72, 1.15), (1.05, .06, .44, 1.80, 2.20, 1.10, 1.50, .95)], "skin")          # 主艙
    T.armor([(1.08, .20, .42, 1.02, 1.20, .92, 1.28, 1.00), (1.62, .34, .50, .92, 1.06, .62, .92, .70), (1.86, .44, .54, .80, .90, .40, .58, .44)], "trim", size=.9)                      # 下顎
    T.armor([(1.02, 1.56, 1.66, 2.02, 2.16, .80, 1.10, .74), (1.46, 1.58, 1.66, 1.88, 1.98, .60, .84, .54)], "acc", size=.9); cockpit(T, (0, 1.32, 1.36), 1.15, .17, -.08, 5)
    T.mirror(lambda: (T.vent((.66, 1.68, .72), .34, .26, 4, (.55, 1, .2), hot=True), T.panel([(0, 0), (.62, 0), (.52, .74), (.05, .84)], (1.34, 1.14, .56), (.30, -.95, 0), Z, "acc", .08, .025, .026)))
    engine(T, -1.36, .25, 2.35, 1.35, 2, .36, 1.75); T.box((0, -.10, 2.60), (1.7, 1.5, .24), "frame", b=.06); shoulders(T, sp, 1.72); deck(T, -1.1, .9, 2.55, 1.5); T.number("16", 2.30, -.0, 1.58, .30)



def finch(T, sp):
    """鳥足偵察機：楔形機首、背推、大耳天線"""
    T.ring(.95); T.armor([(-1.05, .25, .45, 1.15, 1.45, .62, .92, .60), (.10, -.02, .24, 1.20, 1.55, .72, 1.08, .66), (.95, .08, .30, .92, 1.16, .60, .92, .48), (1.85, .30, .42, .66, .76, .28, .44, .22)], "skin", size=1.0)
    T.armor([(.20, 1.42, 1.50, 1.72, 1.82, .40, .56, .36), (1.10, 1.02, 1.12, 1.32, 1.42, .34, .48, .28)], "acc", size=.8, th=.05); cockpit(T, (0, 1.22, 1.06), .62, .13, -.55, 3)
    T.mirror(lambda: (T.slab([(-.95, .0), (.35, .0), (.10, .36), (-1.15, .62)], .10, "trim", o=(.98, 0, 1.12), v=(.35, 0, 1), b=.025), T.flue((.42, -.95, .82), (.48, -1.62, .74), .24), T.eye((.26, 1.72, .56), .10), T.mast(.50, -.7, 1.35, 1.6, .8), T.vent((.98, .62, .72), .30, .36, 5, (1, .5, .2))))
    shoulders(T, sp, 1.05, .8); T.box((0, 1.05, .02), (.42, .7, .24), "frame", b=.04); [T.tube((q * .11, 1.3, .0), (q * .11, 1.78, .0), .075, .05, "dark", 14) for q in (-1, 1)]; T.number("01", 1.72, 0, 1.0, .20); T.beacon(0, -.85, 1.42)


def spider(T, sp):
    """土蜘蛛：低扁背甲、八眼感測、尾部動力囊"""
    T.ring(1.15); T.armor([(-1.05, .02, .22, .72, 1.06, .85, 1.25, .75), (.25, -.04, .18, .78, 1.18, 1.0, 1.50, .85), (1.15, .02, .20, .62, .86, .80, 1.18, .62), (1.65, .12, .24, .48, .58, .48, .72, .40)], "skin", size=1.1)
    T.armor([(-2.45, .55, .70, 1.10, 1.30, .35, .55, .30), (-1.95, .25, .50, 1.35, 1.70, .72, 1.08, .62), (-1.25, .28, .50, 1.25, 1.55, .72, 1.02, .60)], "acc", size=.85); T.vent((0, -2.48, .90), .5, .34, 5, hot=True)
    for x, z, r in ((-.17, .40, .13), (.17, .40, .13), (-.45, .44, .10), (.45, .44, .10)): T.eye((x, 1.74 - abs(x) * .35, z), r)
    for x in (-.62, .62, -.30, .30): T.eye((x, 1.30, .80 if abs(x) < .5 else .66), .06, (0, 1, .5))
    T.mirror(lambda: (T.armor([(.95, .18, .26, .50, .60, .10, .16, .08), (1.9, .02, .08, .26, .32, .08, .14, .06)], "trim") if False else None, T.push(at(.42, 1.55, .08) @ rx(-.35)), T.slab([(-.1, -.14), (.55, -.18), (.92, -.30), (.62, .02), (-.1, .16)], .16, "steel", b=.03), T.pop(), T.hose((.5, -.9, .9), (.8, -1.2, 1.35), (.6, -1.7, 1.45), r=.05), T.slab([(-.9, 0), (.8, 0), (.55, .32), (-.65, .32)], .10, "trim", o=(1.48, .0, .56), v=(-.5, 0, 1), b=.025)))
    shoulders(T, sp, 1.15, .7); T.number("02", 1.62, -.0, .30, .18); T.mast(-.55, -.7, 1.0, 1.2)


def jackal(T, sp):
    """圍獵機：前伸獸首、頸部裝甲、網砲下巴"""
    T.ring(1.0); T.armor([(-1.35, .30, .50, 1.35, 1.70, .60, .92, .55), (-.25, -.02, .28, 1.50, 1.95, .78, 1.20, .70), (.75, .06, .32, 1.15, 1.50, .66, 1.02, .55)], "skin", size=1.05)
    T.armor([(.80, .50, .62, 1.10, 1.34, .44, .66, .40), (1.55, .46, .58, .98, 1.18, .42, .64, .36), (2.50, .50, .56, .74, .82, .20, .32, .16)], "trim", size=.8, th=.06); T.armor([(1.0, .16, .24, .42, .46, .26, .40, .30), (2.2, .28, .32, .44, .47, .12, .20, .14)], "acc", size=.8, th=.05)
    cockpit(T, (0, 1.62, 1.14), .56, .11, -.35, 2); T.mirror(lambda: (T.eye((.36, 2.05, .74), .07, (.7, 1, .1)), T.slab([(0, 0), (.95, .52), (.72, .86), (-.10, .42)], .10, "acc", o=(.62, -.9, 1.62), u=(0, -1, 0), v=(.3, 0, 1), b=.025), T.flue((.5, -1.2, .95), (.58, -1.9, 1.10), .20), T.vent((1.10, .30, .85), .4, .42, 5, (1, .2, .1)), T.smoke(.72, -.4, 1.72)))
    T.lathe([(0, -.36), (.26, -.36), (.32, -.28), (.32, .28), (.26, .36), (0, .36)], "frame", at(0, .95, .08) @ ry(PI / 2), 28); [T.tube((x, 1.1, .02), (x, 1.62, -.04), .10, .07, "dark", 14) for x in (-.22, 0, .22)]; shoulders(T, sp, 1.12, .85); T.number("03", 1.78, 0, 1.05, .2)


def wraith(T, sp):
    """陽炎：斜削隱形面、V 形感測帶、相位線圈翼"""
    T.ring(.95); T.armor([(-1.15, .40, .70, 1.30, 1.95, .35, .85, .20), (-.20, -.02, .42, 1.30, 2.10, .60, 1.22, .28), (.65, -.02, .36, 1.02, 1.62, .56, 1.08, .24), (1.45, .30, .48, .74, .94, .20, .46, .10)], "skin", size=1.6, th=.06, detail=.6)
    T.slab([(-.70, .04), (0, -.16), (.70, .04), (.58, .17), (0, .0), (-.58, .17)], .10, "dark", o=(0, 1.12, 1.02), u=X, v=(0, -.6, .8), b=.02); T.slab([(-.58, .055), (0, -.10), (.58, .055), (.52, .115), (0, -.03), (-.52, .115)], .06, "glow", o=(0, 1.17, 1.05), u=X, v=(0, -.6, .8), b=.006)
    def wing():
        T.push(at(.62, -.95, 1.35) @ ry(.42) @ rx(-.30)); T.slab([(-.62, 0), (.30, .0), (.12, 1.1), (-.32, 1.85), (-.52, 1.75)], .12, "trim", b=.03); T.coil((.0, -.12, .15), (.0, -.20, 1.10), .16, 7); T.pop(); T.vent((.50, -1.16, .85), .42, .55, 7, (.15, -1, 0), hot=True); T.panel([(-.9, 0), (.6, .06), (.95, .30), (-.2, .62), (-1.2, .52)], (1.18, .0, .42), Y, (-.12, 0, 1), "acc", .08, .02, .02)
    T.mirror(wing); shoulders(T, sp, .95, .85); T.number("04", 1.70, 0, 1.0, .2)


def wasp(T, sp):
    """ヴェスパ：兩具大涵道升力引擎"""
    T.ring(1.0); T.armor([(-1.10, .20, .42, 1.18, 1.50, .62, .95, .58), (.25, -.02, .25, 1.22, 1.60, .74, 1.14, .66), (1.05, .10, .32, .96, 1.18, .58, .90, .46), (1.75, .34, .46, .72, .80, .30, .46, .24)], "skin", size=1.0); cockpit(T, (0, 1.32, 1.04), .66, .20, -.62, 2); T.mirror(lambda: T.eye((.24, 1.66, .56), .09))
    def jet():
        T.push(at(1.05, -1.20, 1.55) @ rx(-.42)); T.lathe([(.44, -1.05), (.56, -1.0), (.66, -.5), (.74, .1), (.74, .55), (.62, .92), (.52, .92), (.52, .6), (0, .5)], "skin", seg=36); T.lathe([(.46, -1.42), (.60, -1.02), (.52, -1.02), (.36, -1.40)], "dark", seg=36); T.rod((0, 0, -1.10), (0, 0, -1.03), .42, "heat", seg=24, bev=.004); T.lathe([(.34, -1.2), (.40, -1.2), (.40, -1.05), (.34, -1.05)], "steel", seg=28)
        for i in range(14): T.push(rz(i * PI / 7)); T.box((.29, 0, .76), (.46, .025, .18), "steel", b=.004, rot=(.6, 0, 0)); T.pop()
        T.rod((0, 0, .6), (0, 0, .98), .16, "frame", r1=.05, seg=18)
        for z, m in ((-.60, "frame"), (.30, "acc"), (.62, "frame")): T.lathe([(.60, -.06), (.79, -.05), (.79, .05), (.60, .06)], m, at(0, 0, z), 36); T.bolts((0, 0, z + .052), Z, .76, 18, .02, "steel")
        for i in range(6): T.push(rz(i * PI / 3 + .2)); T.box((.73, 0, -.15), (.07, .34, .62), "trim", b=.02); T.pop()
        T.pop(); T.box((.62, -.95, 1.15), (.85, .55, .42), "frame", b=.06); T.ram((.5, -.55, .8), (1.0, -1.1, 1.05), .08); T.hose((.4, -.8, 1.45), (.6, -.7, 1.95), (1.0, -.75, 1.9), r=.045)
        T.slab([(0, 0), (.85, -.35), (.95, -.75), (.05, -.7)], .08, "acc", o=(1.70, -1.05, 1.6), u=(1, 0, .12), v=Y, b=.02)
    T.mirror(jet); shoulders(T, sp, 1.02, .85, True, "skin"); T.number("05", 1.82, 0, 1.05, .2); T.mirror(lambda: T.vent((1.10, .35, .72), .36, .40, 5, (1, .2, .1)))


def lion(T, sp):
    """ウォーデン：方正步兵機，雙側厚盾甲、低矮頭塔"""
    T.ring(1.15); T.armor([(-1.05, .10, .40, 1.75, 2.15, .92, 1.25, .85), (.35, -.04, .34, 1.80, 2.25, 1.02, 1.42, .92), (.98, .10, .44, 1.52, 1.86, .84, 1.20, .70)], "skin", size=1.2)
    T.armor([(.98, .30, .46, 1.20, 1.38, .60, .92, .62), (1.42, .46, .58, 1.06, 1.20, .42, .66, .44)], "acc", size=1.0); T.armor([(-.55, 2.18, 2.26, 2.66, 2.84, .42, .60, .38), (.45, 2.18, 2.26, 2.62, 2.80, .46, .66, .40), (.80, 2.22, 2.28, 2.46, 2.58, .34, .50, .28)], "trim", size=.7, th=.06); cockpit(T, (0, .80, 2.40), .66, .13, -.1, 3); cockpit(T, (0, 1.20, 1.52), .8, .10, -.35, 4)
    T.mirror(lambda: (T.lamp((.86, 1.16, 1.42), .10), T.vent((.80, 1.10, .62), .34, .46, 5, (.45, 1, 0)), T.rod((1.0, .55, 1.95), (1.6, .75, 2.05), .10, "steel", seg=14))); engine(T, -1.10, .30, 2.05, 1.05, 2, .22, .85); shoulders(T, sp, 1.42, 1.1)
    T.mirror(lambda: T.panel([(-.95, -.85), (.95, -.85), (1.12, -.1), (.90, .95), (-.90, .95), (-1.12, -.1)], (2.10, .30, 1.62), (.20, .98, 0), (-.08, 0, 1), "skin", .16, .04, .045) if False else None); deck(T, -.95, .3, 2.22, .9); T.number("11", 2.28, 0, 1.55, .26)


def drum(T, sp):
    """スレッジ：橫置蓄能滾筒軀幹，胸前雙撞錘"""
    T.ring(1.25); T.push(at(0, -.05, 1.30) @ ry(PI / 2)); T.lathe([(0, -1.42), (.98, -1.42), (1.12, -1.32), (1.12, 1.32), (.98, 1.42), (0, 1.42)], "frame", seg=28, smooth=20)
    for i in range(12):
        a = (i + .5) * PI / 6; T.push(rz(a))
        for x, w in ((-.98, .30), (0, .56), (.98, .30)): T.slab([(-.27, -w), (.27, -w), (.27, w), (-.27, w)], .13, "acc" if (abs(x) < .1 and i % 3 == 0) else "skin", o=(1.16, 0, x), u=Y, v=Z, b=.03); [T.bolt((1.23, q * .20, x + r_ * (w - .08)), X, .024, "steel") for q in (-1, 1) for r_ in (-1, 1)]
        T.pop()
    for x in (-.62, .62, -1.34, 1.34): T.lathe([(1.0, -.07), (1.30, -.055), (1.30, .055), (1.0, .07)], "frame", at(0, 0, x), 44); T.bolts((0, 0, x + .06), Z, 1.25, 30, .022, "steel")
    T.pop(); T.armor([(.75, .10, .24, .96, 1.12, .95, 1.22, .92), (1.35, .20, .30, .88, 1.0, .82, 1.08, .78)], "trim", size=.9)
    for x in (-.55, .55): T.rod((x, 1.2, .60), (x, 1.72, .60), .20, "steel", seg=24); T.armor([(1.62, .22, .30, .90, .98, abs(x) + .36, abs(x) + .44, abs(x) + .34), (1.92, .28, .34, .86, .92, abs(x) + .30, abs(x) + .38, abs(x) + .28)], "hazard", size=.7, th=.05) if x > 0 else None
    cockpit(T, (0, 1.16, 1.70), .95, .13, -.35, 4); T.box((0, -.0, 2.52), (1.2, 1.2, .24), "frame", b=.05); engine(T, -1.25, .35, 1.95, 1.05, 2, .24, 1.0); shoulders(T, sp, 1.42, .95); T.number("12", 2.42, 0, 1.45, .28); T.mast(-.7, -.7, 2.35, 1.4)


def heron(T, sp):
    """ロングボウ：高長腿、窄而厚的軀幹、大型光學頭"""
    T.ring(1.0); T.armor([(-1.05, .12, .40, 1.55, 1.92, .60, .92, .55), (.20, -.04, .30, 1.65, 2.10, .72, 1.12, .62), (.90, .10, .42, 1.30, 1.58, .56, .88, .44)], "skin", size=1.05); T.rod((0, -.15, 2.0), (0, -.15, 2.36), .34, "frame", seg=28)
    T.armor([(-1.05, 2.40, 2.50, 2.92, 3.06, .34, .50, .30), (.45, 2.34, 2.46, 2.98, 3.14, .40, .60, .34), (.95, 2.44, 2.54, 2.84, 2.94, .30, .44, .24)], "acc", size=.8, th=.06); T.eye((0, 1.12, 2.68), .22); T.eye((-.34, .98, 2.90), .07); T.eye((.34, .98, 2.90), .07); T.tube((.62, -.5, 2.88), (.62, .85, 2.88), .13, .10, "dark", 22); T.rod((.62, .62, 2.88), (.62, .66, 2.88), .098, "glass", seg=18); [T.lathe([(.12, -.03), (.17, -.03), (.17, .03), (.12, .03)], "steel", at(.62, y, 2.88) @ rx(PI / 2), 22) for y in (-.3, .1, .5)]
    T.armor([(.88, .34, .46, 1.12, 1.28, .38, .60, .36), (1.30, .50, .58, .96, 1.06, .26, .42, .24)], "trim", size=.8); cockpit(T, (0, 1.06, 1.46), .5, .11, -.4, 2); engine(T, -1.10, .35, 1.85, .82, 2, .16, .7); shoulders(T, sp, 1.12, .9); T.mast(-.3, -.8, 3.0, 2.2); T.number("13", 1.75, -.0, 1.1, .22)
    T.mirror(lambda: T.slab([(0, 0), (.42, .05), (.72, 1.35), (.36, 1.5)], .12, "trim", o=(.62, -1.35, 1.75), u=(0, -1, 0), v=(.12, 0, 1), b=.03))


def harrier(T, sp):
    """疾風：後掠機體、肩上雙六管火箭艙"""
    T.ring(1.08); T.armor([(-1.15, .28, .50, 1.35, 1.65, .72, 1.05, .66), (.15, -.04, .30, 1.42, 1.85, .86, 1.28, .74), (1.05, .10, .36, 1.05, 1.32, .66, 1.0, .50), (2.05, .40, .50, .74, .82, .26, .40, .20)], "skin", size=1.1); cockpit(T, (0, 1.38, 1.20), .70, .16, -.55, 3); T.eye((0, 2.12, .60), .09)
    def side():
        T.box((.80, -.55, 1.78), (.6, 1.1, .34), "frame", b=.05); T.push(at(.86, .42, 2.28) @ rx(.06)); T.armor([(-1.45, -.36, -.28, .28, .36, .40, .50, .40), (-.02, -.40, -.32, .32, .40, .44, .54, .44)], "acc", size=1.0, th=.05); T.tubes((0, .10, 0), 3, 2, .115, .30, .30, "frame"); T.pop()
        T.flue((.52, -1.05, .85), (.58, -1.85, .95), .30); T.slab([(0, 0), (.85, .10), (1.25, .62), (.95, .78), (.1, .42)], .11, "trim", o=(1.20, -.75, 1.05), u=(0, -1, 0), v=(.3, 0, 1), b=.03); T.vent((1.12, .72, .75), .34, .46, 5, (1, .6, .1)); T.panel([(0, 0), (.9, .10), (.75, .40), (0, .46)], (1.08, 1.02, .42), (-.55, .83, 0), Z, "acc", .07, .02, .022)
    T.mirror(side); T.box((0, 0, 1.92), (.8, .9, .2), "frame", b=.04); shoulders(T, sp, 1.28, .9); T.number("14", 1.92, 0, 1.1, .22)


def forge(T, sp):
    """火具土：胸口整扇爐門、鍋爐筒身、雙大煙囪"""
    T.ring(1.3); T.lathe([(0, 0), (1.10, 0), (1.22, .10), (1.22, 2.0), (1.05, 2.24), (0, 2.28)], "frame", seg=32, smooth=20)
    for i in range(12):
        a = (i + .5) * PI / 6
        if math.sin(a) > .72: continue
        for z, k in ((.55, .40), (1.45, .40)): T.push(rz(a)); T.slab([(-.29, -k), (.29, -k), (.29, k), (-.29, k)], .14, "acc" if (i + (z > 1)) % 5 == 0 else "skin", o=(1.27, 0, z), u=Y, v=Z, b=.032); [T.bolt((1.345, q * .22, z + r_ * (k - .08)), X, .024, "steel") for q in (-1, 1) for r_ in (-1, 1)]; T.pop()
    for z in (.10, 1.0, 1.92): T.lathe([(1.1, -.07), (1.40, -.055), (1.40, .055), (1.1, .07)], "frame", at(0, 0, z), 44); T.bolts((0, 0, z + .06), Z, 1.35, 30, .022, "steel")
    T.armor([(.85, .20, .36, 1.42, 1.60, .92, 1.14, .92), (1.28, .24, .38, 1.38, 1.52, .86, 1.06, .86)], "trim", size=1.0); T.box((0, 1.36, .88), (1.36, .16, .96), "dark", b=.03); T.box((0, 1.44, .88), (1.20, .03, .82), "heat", b=0); [T.box((-.52 + i * .148, 1.49, .88), (.07, .10, .86), "frame", b=.015) for i in range(8)]; [T.box((0, 1.51, z), (1.36, .12, .10), "steel", b=.02) for z in (.46, .88, 1.30)]
    T.mirror(lambda: (T.panel([(-.62, 0), (.05, 0), (.05, 1.06), (-.62, 1.06)], (1.02, 1.78, .36), (.45, .90, 0), Z, "acc", .16, .035, .04), T.rod((.78, 1.48, .34), (.78, 1.48, 1.44), .07, "steel", seg=14), T.flue((.68, -.72, 1.95), (.76, -1.0, 3.55), .32), T.tank((1.30, -1.12, .25), (1.30, -1.12, 1.75), .28, "hazard"), T.hose((1.30, -1.12, 1.85), (1.15, -1.0, 2.35), (.6, -.6, 2.3), r=.06)))
    cockpit(T, (0, 1.02, 1.98), .85, .13, -.25, 4); T.box((0, .1, 2.40), (1.3, 1.2, .30), "frame", b=.06); shoulders(T, sp, 1.38, 1.0); T.vent((0, -1.36, 1.0), 1.1, 1.1, 9, hot=True); T.number("15", 2.45, 0, 1.45, .26)


def volt(T, sp):
    """雷電：背負雙特斯拉塔、胸口電容環"""
    T.ring(1.15); T.armor([(-1.0, .10, .38, 1.65, 2.02, .80, 1.15, .74), (.35, -.04, .32, 1.75, 2.18, .92, 1.32, .82), (1.0, .12, .42, 1.40, 1.72, .74, 1.08, .58)], "skin", size=1.15)
    T.push(at(0, 1.08, .86)); T.lathe([(0, 0), (.52, 0), (.62, .06), (.62, .20), (.48, .30), (0, .30)], "acc", rx(-PI / 2), 36); T.rod((0, .30, 0), (0, .34, 0), .36, "glow", seg=28, bev=.005); [(T.push(ry(i * PI / 3)), T.box((.27, .36, 0), (.40, .07, .08), "frame", b=.012), T.pop()) for i in range(6)]; T.bolts((0, .21, 0), Y, .56, 12, .028, "steel"); T.pop(); cockpit(T, (0, 1.18, 1.56), .78, .12, -.4, 4)
    def coil():
        T.lathe([(0, 0), (.50, 0), (.50, .20), (.40, .30), (0, .30)], "frame", at(.72, -1.05, 1.80), 32); T.coil((.72, -1.05, 2.05), (.80, -1.22, 3.45), .36, 10, .6); T.lathe([(.14, 0), (.40, .02), (.50, .16), (.40, .30), (.14, .32)], "steel", at(.80, -1.22, 3.45), 32); T.eye((.80, -1.22, 3.80), .12, Z); T.coil((1.22, -.85, .35), (1.22, -.85, 1.30), .24, 7); T.hose((1.2, -.85, 1.4), (1.25, -.9, 1.85), (.95, -1.0, 1.95), r=.06); T.lamp((.86, 1.06, 1.34), .09); T.vent((.92, 1.02, .55), .32, .40, 5, (.5, 1, 0))
    T.mirror(coil); T.armor([(-1.62, .28, .42, 1.42, 1.60, .60, .80, .56), (-1.0, .22, .40, 1.55, 1.75, .74, .94, .70)], "trim", size=1.0); T.vent((0, -1.72, .95), .8, .7, 8, hot=True); T.box((0, .1, 2.24), (1.9, .9, .22), "frame", b=.05); shoulders(T, sp, 1.32, .95); T.number("16", 2.28, 0, 1.45, .24)


def aegis(T, sp):
    """キューポラ：四足平台，頂部力場環與八支發射柱"""
    T.ring(1.45); T.armor([(-1.75, .15, .36, .90, 1.12, .95, 1.35, .90), (-.80, -.04, .26, 1.02, 1.36, 1.25, 1.80, 1.15), (.80, -.04, .26, 1.02, 1.36, 1.25, 1.80, 1.15), (1.75, .15, .36, .84, 1.02, .85, 1.25, .75)], "skin", size=1.2)
    T.lathe([(1.20, 1.30), (1.62, 1.30), (1.70, 1.38), (1.70, 1.56), (1.55, 1.66), (1.20, 1.66), (1.12, 1.50)], "frame", seg=56); T.lathe([(1.44, 1.655), (1.44, 1.70), (1.32, 1.70), (1.32, 1.655)], "glow", seg=56); T.bolts((0, 0, 1.56), Z, 1.63, 40, .024, "steel")
    for i in range(8): T.push(rz((i + .5) * PI / 4)); T.box((1.64, 0, 1.62), (.36, .44, .52), "acc", b=.05); T.box((1.86, 0, 1.55), (.12, .30, .36), "trim", b=.03); T.coil((1.62, 0, 1.85), (1.70, 0, 2.42), .16, 5); T.rod((1.70, 0, 2.42), (1.71, 0, 2.52), .10, "glow", seg=14); T.pop()
    cockpit(T, (0, 1.80, .72), 1.0, .14, -.1, 5); engine(T, -1.72, .20, 1.05, .95, 2, .20, .6, False); T.box((0, -.2, 1.40), (1.2, 1.2, .36), "frame", b=.06); shoulders(T, sp, 1.70, .7, False); T.mirror(lambda: (T.lamp((.88, 1.70, .50), .10), T.panel([(-.8, 0), (.8, 0), (.62, .42), (-.62, .42)], (1.84, .0, .42), Y, (-.45, 0, 1), "acc", .10, .028, .03))); T.number("17", 1.86, -1.0, .52, .2)


def raptor(T, sp):
    """ラプター：掠食者頭顱、背棘板、咬合鉗"""
    T.ring(1.08); T.armor([(-1.25, .50, .72, 1.55, 1.92, .55, .88, .50), (-.20, .02, .36, 1.65, 2.10, .80, 1.24, .70), (.72, -.02, .32, 1.30, 1.66, .74, 1.12, .58)], "skin", size=1.1)
    T.armor([(.70, .72, .84, 1.42, 1.66, .50, .74, .46), (1.45, .68, .80, 1.30, 1.52, .52, .78, .44), (2.45, .70, .78, 1.02, 1.12, .24, .38, .20)], "acc", size=.8, th=.07); T.armor([(1.0, .30, .38, .58, .64, .34, .52, .40), (2.25, .38, .44, .58, .62, .16, .28, .20)], "trim", size=.8, th=.05)
    T.mirror(lambda: ([T.rod((.42 - i * .055, 1.62 + i * .20, .72), (.42 - i * .055, 1.65 + i * .20, .55), .05, "steel", r1=.012, seg=8, bev=.003) for i in range(4)], T.slab([(0, 0), (.52, .05), (.44, .17), (.0, .15)], .08, "dark", o=(.70, 1.55, 1.10), u=(-.42, .9, 0), v=(-.3, 0, .95), b=.02), T.slab([(.05, .04), (.44, .075), (.40, .13), (.06, .12)], .10, "glow", o=(.705, 1.55, 1.10), u=(-.42, .9, 0), v=(-.3, 0, .95), b=.006),
        [T.slab([(0, 0), (.62, .16), (.98, 1.05 - i * .1), (.30, .60)], .13, "trim" if i % 2 else "skin", o=(.34 + i * .24, -.25 - i * .30, 1.88 - i * .16), u=(0, -1, 0), v=(.22 + i * .16, 0, 1), b=.03) for i in range(3)], T.flue((.42, -1.15, 1.10), (.50, -1.95, 1.25), .26), T.vent((1.14, .55, .85), .34, .46, 5, (1, .3, .1)), T.pipe([(.8, .75, .22), (1.0, 1.3, .1), (.72, 1.95, -.05), (.46, 2.2, .12)], .10, "steel", 10)))
    T.box((0, -.1, 2.12), (.9, .9, .24), "frame", b=.05); shoulders(T, sp, 1.24, .9); T.number("18", 1.95, 0, 1.12, .22)


def turtle(T, sp):
    """玄武：低伏要塞，層疊背甲"""
    T.ring(1.7); T.armor([(-2.15, .05, .34, .95, 1.22, 1.30, 1.75, 1.15), (-1.05, -.06, .28, 1.35, 1.92, 1.70, 2.30, 1.40), (.75, -.06, .28, 1.35, 1.98, 1.70, 2.30, 1.40), (1.95, .05, .34, .85, 1.12, 1.15, 1.65, .85)], "skin", size=1.3, th=.10)
    for i, (y, w, z, t) in enumerate(((1.12, 1.12, 1.78, .62), (.30, 1.35, 2.12, .10), (-.62, 1.32, 2.08, -.14), (-1.48, 1.08, 1.72, -.60))): T.push(at(0, y, z) @ rx(-t)); T.armor([(-.46, -.10, -.02, .10, .18, w * .92, w * 1.06, w * .90), (.46, -.10, -.02, .10, .18, w * .92, w * 1.06, w * .90)], "acc" if i == 1 else "trim", size=1.2, th=.07); T.pop()
    T.mirror(lambda: ([T.panel([(-.58, 0), (.58, 0), (.48, .92), (-.48, .92)], (2.34, y, .60), Y, (-.55, 0, .83), "skin", .15, .04, .045) for y in (-1.28, .02, 1.28)], T.lamp((1.05, 1.98, .66), .11), T.flue((.95, -1.95, 1.05), (1.05, -2.45, 1.85), .28), T.smoke(1.15, .6, 1.98, 4), T.tank((1.55, -2.15, .5), (.70, -2.42, .5), .22, "hazard")))
    cockpit(T, (0, 1.98, .84), 1.3, .13, -.25, 6); T.vent((0, -2.25, .82), 1.2, .5, 6, hot=True); shoulders(T, sp, 2.2, .85, True, "trim", 1.62); T.hatch(-.4, -.2, 2.30, .34); T.mast(.8, -1.2, 1.9, 1.8); T.number("22", 2.30, .02, .98, .28)


def bison(T, sp):
    """ミノタウロス：前傾巨肩、撞角犁、雙角"""
    T.ring(1.45); T.armor([(-1.30, .30, .62, 1.75, 2.15, 1.0, 1.38, .90), (-.10, -.04, .40, 2.10, 2.72, 1.32, 1.86, 1.20), (.90, .06, .46, 1.75, 2.20, 1.15, 1.62, .90), (1.45, .28, .54, 1.42, 1.66, .80, 1.15, .62)], "skin", size=1.25, th=.09)
    T.push(at(0, 1.95, .72)); [T.panel(p, (0, .06, 0), (1, -.34 * q, 0), Z, "hazard", .20, .04, .05) for q, p in ((1, [(.08, -.70), (1.45, -.46), (1.58, .36), (.08, .66)]), (-1, [(-1.58, .36), (-1.45, -.46), (-.08, -.70), (-.08, .66)][::-1][::-1]))]; T.box((0, .14, 0), (.34, .34, 1.50), "steel", b=.07); [T.ram((x, -.75, z), (x, -.05, z * .6), .11) for x in (-.7, .7) for z in (-.28, .32)]; T.pop()
    T.mirror(lambda: (T.pipe([(.85, .95, 2.25), (1.35, 1.35, 2.55), (1.45, 2.05, 2.75), (1.15, 2.55, 2.95)], .24, "frame", 14), T.rod((1.17, 2.50, 2.92), (.95, 3.05, 3.25), .24, "steel", r1=.03, seg=18), [T.lathe([(.22, 0), (.30, .03), (.30, .15), (.22, .18)], "acc", at(*p) @ rx(-1.2), 24) for p in ((1.40, 1.55, 2.60),)], T.lamp((.62, 1.52, 1.40), .11), T.vent((1.05, 1.40, .80), .34, .4, 5, (.6, 1, 0))))
    cockpit(T, (0, 1.42, 1.62), .9, .13, -.35, 4); T.box((0, -.4, 2.66), (1.5, 1.3, .26), "frame", b=.06); engine(T, -1.45, .40, 2.05, 1.20, 2, .32, 1.4); shoulders(T, sp, 1.86, 1.05); T.number("23", 2.52, 0, 1.72, .30)


def hydra(T, sp):
    """大蛇：三足砲座，後掛巨型彈鼓"""
    T.ring(1.6); T.lathe([(0, 0), (1.55, 0), (1.75, .16), (1.75, .74), (1.5, .92), (0, .96)], "frame", seg=36, smooth=20)
    for i in range(12): T.push(rz((i + .5) * PI / 6)); T.slab([(-.41, -.32), (.41, -.32), (.41, .32), (-.41, .32)], .15, "acc" if i % 4 == 0 else "skin", o=(1.80, 0, .46), u=Y, v=Z, b=.035); [T.bolt((1.88, q * .32, .46 + r_ * .23), X, .026, "steel") for q in (-1, 1) for r_ in (-1, 1)]; T.pop()
    T.armor([(-1.10, .92, 1.10, 2.05, 2.42, .95, 1.32, .86), (.35, .92, 1.10, 2.15, 2.58, 1.12, 1.56, .98), (1.12, 1.0, 1.18, 1.82, 2.10, .88, 1.25, .66), (1.55, 1.12, 1.24, 1.60, 1.72, .56, .84, .46)], "skin", size=1.2); cockpit(T, (0, 1.40, 1.86), .95, .13, -.35, 4)
    T.push(at(0, -1.10, 1.62) @ rx(PI / 2)); T.lathe([(0, 0), (.98, 0), (1.08, .08), (1.08, .78), (.95, .90), (0, .90)], "trim", seg=36); [(T.push(rz(i * PI / 6)), T.tube((.72, 0, .80), (.72, 0, .98), .15, .11, "dark", 16), T.rod((.72, 0, .88), (.72, 0, .95), .09, "copper", r1=.05, seg=12), T.pop()) for i in range(12)]; T.rod((0, 0, .85), (0, 0, 1.08), .38, "acc", seg=28); T.bolts((0, 0, 1.08), Z, .28, 8, .035, "steel"); T.pop()
    T.mirror(lambda: (T.flue((1.05, -.85, 2.1), (1.18, -1.25, 3.05), .24), T.eye((.44, 1.62, 1.42), .10), T.ram((.7, -.6, 2.3), (.45, -.3, 2.95), .12), T.pipe([(1.05, -1.5, 1.6), (1.6, -1.2, 1.5), (1.7, -.4, 1.35), (1.55, .0, 1.3)], .13, "frame", 12), T.box((1.20, 1.18, 1.18), (.5, .5, .42), "hazard", b=.05)))
    T.box((0, -.2, 2.55), (1.4, 1.2, .26), "frame", b=.06); shoulders(T, sp, 1.58, .95); T.mast(-.8, -.8, 2.35, 1.8); T.number("24", 2.55, 0, 1.5, .28)


def ding(T, sp):
    """八咫烏：三足六角聖堂，頂部懸浮反應核"""
    T.ring(1.7); T.lathe([(0, 0), (1.42, 0), (1.72, .25), (1.72, 1.75), (1.42, 2.05), (0, 2.1)], "frame", seg=6, smooth=15, m=rz(PI / 6))
    for i in range(6):
        T.push(rz(i * PI / 3)); T.push(at(0, 1.50, 0)); T.vert(); T.armor([(.18, .02, .06, .18, .24, .58, .74, .54), (.55, .0, .06, .34, .42, .70, .90, .66), (1.45, .0, .06, .34, .42, .70, .90, .66), (1.86, .02, .06, .12, .18, .56, .72, .52)], "skin" if i % 2 == 0 else "trim", size=1.1, th=.07); T.pop(); T.pop(); T.pop(); T.push(rz((i + .5) * PI / 3)); T.box((0, 1.84, 1.0), (.34, .30, 1.90), "acc", b=.05); T.box((0, 1.98, 1.0), (.14, .06, 1.2), "glow" if i % 2 else "frame", b=.01); T.pop()
    cockpit(T, (0, 1.98, 1.28), .95, .13, 0, 4); T.lathe([(1.15, 2.05), (1.50, 2.08), (1.56, 2.18), (1.50, 2.34), (1.10, 2.38), (1.02, 2.2)], "frame", seg=48); T.lathe([(1.30, 2.375), (1.30, 2.41), (1.20, 2.41), (1.20, 2.375)], "glow", seg=48)
    for i in range(3): T.push(rz(i * 2 * PI / 3 + PI)); T.box((0, 1.15, 2.95), (.46, .46, 1.35), "skin", b=.06); T.box((0, .82, 3.58), (.40, 1.05, .32), "acc", b=.06); T.coil((0, 1.15, 3.62), (0, 1.15, 4.10), .22, 4); T.rod((0, 1.15, 4.10), (0, 1.15, 4.22), .14, "glow", seg=18); T.hose((.2, 1.4, 2.3), (.4, 1.6, 2.9), (.2, 1.3, 3.5), r=.05); T.pop()
    T.coil((0, 0, 2.2), (0, 0, 3.05), .55, 7); T.lathe([(0, 0), (.36, .05), (.46, .30), (.36, .55), (0, .6)], "glow", at(0, 0, 3.05), 28); shoulders(T, sp, 1.85, .95); T.mirror(lambda: (T.flue((.75, -1.72, 1.6), (.85, -2.15, 2.6), .22), T.lamp((.86, 1.95, .62), .11))); T.number("25", 2.72, 0, 1.45, .28)


def reaver(T, sp):
    """阿修羅：鬼面頭、暴露的反應爐心、肩刺"""
    T.ring(1.4); T.armor([(-1.20, .22, .52, 1.90, 2.35, .85, 1.25, .78), (.15, -.04, .40, 2.05, 2.65, 1.12, 1.66, .98), (.95, .08, .50, 1.70, 2.10, .92, 1.36, .66)], "skin", size=1.15, th=.09)
    T.push(at(0, 1.02, .92)); T.lathe([(.40, 0), (.68, .02), (.74, .12), (.74, .34), (.60, .46), (.44, .44), (.40, .3)], "acc", rx(-PI / 2), 40); T.lathe([(0, .06), (.40, .10), (.30, .24), (0, .30)], "heat", rx(-PI / 2), 28); T.bolts((0, .36, 0), Y, .67, 14, .03, "steel"); [(T.push(ry(i * PI / 3)), T.box((.38, .42, 0), (.44, .10, .10), "dark", b=.015), T.pop()) for i in range(6)]; T.pop()
    T.armor([(.70, 1.72, 1.84, 2.42, 2.66, .44, .62, .38), (1.42, 1.62, 1.74, 2.18, 2.34, .42, .60, .34), (1.80, 1.60, 1.68, 1.94, 2.02, .26, .38, .22)], "trim", size=.7, th=.06)      # 鬼面
    T.mirror(lambda: (T.slab([(0, 0), (.42, -.05), (.40, .07), (.0, .12)], .09, "heat", o=(.52, 1.42, 1.98), u=(-.45, .9, 0), v=Z, b=.008), T.rod((.26, 1.72, 1.66), (.36, 1.98, 2.0), .07, "steel", r1=.01, seg=10), T.pipe([(.42, 1.0, 2.52), (.72, 1.05, 2.9), (.82, .8, 3.35)], .10, "steel", 10),
        [T.rod((2.0 - i * .04, -.55 + i * .55, 1.95), (2.55 - i * .05, -.75 + i * .60, 2.75 - i * .12), .15, "steel", r1=.02, seg=12) for i in range(3)], T.flue((.62, -1.0, 2.1), (1.0, -1.65, 3.25), .28), T.flue((1.05, -.85, 1.9), (1.62, -1.4, 2.8), .21), T.vent((1.05, 1.05, .82), .32, .5, 6, (.6, 1, 0), hot=True)))
    T.armor([(-1.75, .35, .50, 1.75, 1.95, .70, .92, .66), (-1.15, .30, .46, 1.90, 2.12, .86, 1.10, .82)], "trim", size=1.0); T.vent((0, -1.85, 1.15), 1.1, 1.0, 9, hot=True); T.box((0, -.35, 2.66), (1.4, 1.2, .26), "frame", b=.06); shoulders(T, sp, 1.68, 1.0); T.number("26", 2.52, 0, 1.6, .26)


def monolith(T, sp):
    """モノリス：四足移動要塞，厚牆、砲塔艦橋、煙囪群"""
    T.ring(1.95); T.armor([(-1.85, .05, .40, 2.20, 2.62, 1.50, 1.95, 1.42), (.75, -.06, .36, 2.35, 2.82, 1.72, 2.28, 1.60), (1.70, .08, .48, 1.95, 2.32, 1.40, 1.92, 1.15)], "skin", size=1.5, th=.11)
    T.armor([(1.70, .30, .52, 1.62, 1.86, 1.05, 1.42, 1.0), (2.15, .46, .62, 1.46, 1.64, .82, 1.12, .78)], "acc", size=1.2, th=.09); cockpit(T, (0, 1.90, 2.06), 1.4, .13, -.15, 7)
    T.armor([(-1.10, 2.78, 2.90, 3.45, 3.68, .56, .76, .50), (.45, 2.78, 2.90, 3.55, 3.82, .60, .82, .52), (.95, 2.82, 2.94, 3.32, 3.48, .46, .64, .36)], "trim", size=.9, th=.07); cockpit(T, (0, .98, 3.16), .8, .13, -.1, 4)
    T.mirror(lambda: ([T.panel([(-.68, 0), (.68, 0), (.68, 1.0), (-.68, 1.0)], (2.34, y, z), Y, (-.10, 0, 1), "trim" if (y > 0) == (z > 1) else "skin", .18, .04, .05) for y in (-1.15, .32) for z in (.22, 1.34)], T.flue((.80, -1.55, 2.4), (.90, -1.95, 4.0), .34), T.flue((1.42, -1.45, 2.3), (1.55, -1.80, 3.45), .27), T.lamp((1.30, 1.98, 1.90), .13), T.box((1.62, -1.98, .85), (.8, .6, .95), "hazard", b=.06), T.smoke(1.35, .9, 2.74, 4)))
    T.vent((0, -1.98, 1.35), 1.7, 1.4, 11, hot=True); shoulders(T, sp, 2.30, .8, True, "trim", 1.95); T.hatch(0, -1.45, 2.66, .32); T.mast(-.35, -.9, 3.62, 1.9); T.mast(.35, -1.0, 3.60, 1.2); T.beacon(0, -.5, 3.76); T.number("27", 2.48, -.42, 1.1, .5)


HULL = {f.__name__: f for f in (finch, spider, jackal, wraith, wasp, lion, drum, heron, harrier, forge, volt, aegis, raptor, candle, turtle, bison, hydra, ding, reaver, monolith)}
# 主色、副色、點綴色：每台都要能一眼分得出來
PAINT = dict(finch=("#7f8a86", "#343b3c", "#d08a1e"), spider=("#3a3f48", "#23262c", "#a83a24"), jackal=("#a08a5c", "#45413a", "#7a2f1e"), wraith=("#2a2f3a", "#1b1e26", "#5a4a86"), wasp=("#c79420", "#2c2c2c", "#e8e2d0"), lion=("#5d7486", "#2f3943", "#d9d2bf"), drum=("#9a4a2c", "#3a3532", "#d6a02a"), heron=("#b9b4a2", "#4a5052", "#2f6a5c"), harrier=("#dcdcd6", "#3b434c", "#2f5f9a"),
             forge=("#4d4a48", "#2a2828", "#b8431a"), volt=("#3d5a72", "#262d35", "#e0b026"), aegis=("#d2cfc2", "#47545a", "#2f7f86"), raptor=("#7e2420", "#2b2a2c", "#d8cdb4"), candle=("#8c9196", "#3d4349", "#c4531c"), turtle=("#5c6640", "#363c2a", "#b79a4c"), bison=("#7a5a34", "#36302a", "#c9bda0"), hydra=("#3f6152", "#262f2b", "#cfc4a4"), ding=("#e0ddd2", "#33383c", "#b98a2c"), reaver=("#2b2a2d", "#5a1c1a", "#a8a296"), monolith=("#6d7276", "#3a3e42", "#a83e22"))


def pose(parts, leg, sp):
    T, H, A, S, F = (p.ob for p in parts); hip = sp["hip"]; T.location = (0, 0, hip + .05); H.location = (0, 0, hip); L1, L2 = leg["L1"], leg["L2"]; first = True; r = sp["r"]
    rest = RIG[leg["kind"]][3]
    for x, y in leg["at"]:
        o = [q if first else q.copy() for q in (A, S, F)]
        if not first: [bpy.context.collection.objects.link(q) for q in o]
        first = False; hp = V((x, y, hip - .1)); d2 = leg["kind"] in ("quad", "tri"); out = V((x, y, 0)).normalized() if d2 else V((0, 1, 0)); an = V((x * rest, y * rest, .3 * leg["k"])) if d2 else V((x * rest, .0, .3 * leg["k"]))
        d = an - hp; l = min(d.length, (L1 + L2) * .995); u = d.normalized(); pole = (out + V((0, 0, .9))) if d2 else V((0, 1 if leg["kind"] == "biped" else -1, 0)); p = (pole - u * pole.dot(u)).normalized(); t = (L1 * L1 - L2 * L2 + l * l) / (2 * l); kn = hp + u * t + p * math.sqrt(max(0, L1 * L1 - t * t))
        for q, a, b in ((o[0], hp, kn), (o[1], kn, an)):
            z = (a - b).normalized(); f = (out - z * out.dot(z)).normalized(); m = M((f.cross(z), f, z)).transposed().to_4x4(); m.translation = a; q.matrix_world = m
        o[2].matrix_world = at(an.x, an.y, 0) @ (rz(math.atan2(out.y, out.x) - PI / 2) if d2 else M.Identity(4))


CAM = dict(hyperion=1.22, daidara=1.06, tiamat=1.24)     # 日輪、吊臂、翼高過機身，取景要多留


def shot(path, sp, res, samples, hero=False):
    """縮圖與預覽：透明底、三點光"""
    sc = bpy.context.scene; h = sp["h"] * CAM.get(sp.get("id"), 1); w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; e = w.node_tree.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(str(ROOT / "tools/src/cc0/sky/belfast_sunset_puresky.hdr")); w.node_tree.links.new(e.outputs[0], w.node_tree.nodes["Background"].inputs[0]); w.node_tree.nodes["Background"].inputs[1].default_value = .7
    for rot, en, col in (((.9, .15, .55), 4.2, (1, .88, .72)), ((1.25, 0, -2.4), 3.0, (.62, .78, 1))):
        l = bpy.data.lights.new("s", "SUN"); l.energy = en; l.angle = .05; l.color = col; o = bpy.data.objects.new("s", l); o.rotation_euler = rot; sc.collection.objects.link(o)
    c = bpy.data.cameras.new("c"); c.lens = 62; co = bpy.data.objects.new("c", c); ctr = V((0, 0, h * .50)); d = max(h * 1.12, sp["r"] * (3.6 if sp["legs"] in ("quad", "tri") else 2.6)) * 2.42; co.location = ctr + V((.62, .80, .22)).normalized() * d; co.rotation_euler = (ctr - co.location).to_track_quat("-Z", "Y").to_euler(); sc.collection.objects.link(co); sc.camera = co
    sc.render.film_transparent = True; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.render.resolution_x, sc.render.resolution_y = res; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.render.filepath = str(path); bpy.ops.render.render(write_still=True)


# ================= 次世代 V2：平滑曲面裝甲、懸浮甲片、能量導管 =================
# 主色、副色、點綴色、發光色
V2 = dict(mirage=("#a9b7cf", "#1c2236", "#5a34d8", "#9a6bff"), kitsune=("#ece6da", "#2a2528", "#d23a1c", "#2fb4ff"), ouro=("#154a44", "#1a1e22", "#c9973a", "#3dffa8"), manti=("#4b2a6e", "#1d1b26", "#d9c9a6", "#b8ff2a"),
          pali=("#2150a4", "#232a34", "#e6ebf0", "#38dcff"), kraken=("#16323f", "#15181d", "#d8552c", "#ff7a2a"), obsid=("#3c414d", "#15171c", "#9aa0ae", "#ff2440"), zenith=("#e9ebed", "#2f3947", "#d79a2a", "#ffc62e"))
PAINT.update({k: v[:3] for k, v in V2.items()})
STYLE.update({k: ("block", "slab") for k in V2})


def paints2(i):
    a, b, acc, ion = V2[i]; ob = i == "obsid"; k = dict(rough=.10, metal=1.0, wear=.10, tone=.30, grime=.30) if ob else dict(rough=.23, metal=.85, tone=.16) if i == "hyperion" else dict(rough=.27, metal=.32, sheen=.5 if i == "mirage" else 0); q = dict(k, grime=.5)
    coat("skin", a, **k); coat("legskin", a, **q, dust=.35, floor=(-2.6, -1.6)); coat("trim", b, rough=.34, metal=.45, tone=.12); coat("legtrim", b, rough=.36, metal=.45, tone=.12, dust=.35, floor=(-2.6, -1.6)); coat("acc", acc, rough=.24, metal=.75 if i in ("ouro", "zenith") else .30, wear=.2)
    coat("frame", "#1d2025", rough=.42, metal=.7, wear=.3, tone=.05); coat("legframe", "#1d2025", rough=.44, metal=.7, wear=.3, tone=.05); coat("dark", "#0d0e10", rough=.5, metal=.5, wear=0, tone=.04); coat("steel", "#b4b6ba", rough=.20, metal=1, wear=0, tone=.05, grime=.6); coat("foot", "#2a2d32", rough=.45, metal=.6, dust=.5, floor=(-.05, .4))
    coat("rubber", "#101012", rough=.8, metal=0, wear=0); coat("mark", "#e4e2da", rough=.5, metal=0, wear=.1); coat("copper", "#b06a3c", rough=.25, metal=1, wear=0)
    plain("team", "#2f6bff", rough=.45); plain("glow", "#ffb060", emit=6); plain("glass", "#0b1214", rough=.08, metal=.2); plain("heat", "#ff5a1e", emit=5); plain("ion", ion, emit=2.4)


class Neo(Mech):
    """V2 共用組件"""
    def joint(s, w, y, z, r, ion=True):
        s.rod((-w, y, z), (w, y, z), r, "frame", seg=28, bev=.03)
        for q in (-1, 1):
            s.push(at(q * w, y, z) @ ry(q * PI / 2)); s.lathe([(r * .98, -.03), (r * .98, .03), (r * .80, .07), (r * .70, .07), (r * .68, .03), (r * .50, .03), (r * .46, .08), (r * .18, .09), (0, .07)], "steel", seg=28); s.lathe([(r * .67, .03), (r * .67, .055), (r * .53, .055), (r * .53, .03)], "ion", seg=28) if ion else None; s.bolts((0, 0, .066), Z, r * .75, 8, r * .045, "steel"); s.pop()

    def mount(s, sz):
        """武器掛架：+Z 朝武器、Y 朝前。H 雙重軌、M 方座環扣、L 單軌快拆。空著也看得出尺寸"""
        if sz == "H":
            s.box((0, 0, -.07), (1.02, 1.36, .14), "frame", b=.03); s.box((0, 0, .01), (.80, 1.20, .06), "trim", b=.015)
            for q in (-1, 1):
                s.box((q * .31, 0, .09), (.12, 1.66, .16), "steel", b=.01); s.box((q * .31, 0, .19), (.22, 1.74, .08), "steel", b=.015)
                for y in (-.60, 0, .60): s.box((q * .47, y, .08), (.14, .22, .20), "acc", b=.02); s.bolt((q * .47, y, .18), Z, .035, "steel")
                s.box((q * .31, -.92, .13), (.28, .12, .26), "acc", b=.02)
            s.lathe([(0, .02), (.15, .02), (.17, .05), (.17, .10), (.12, .13), (.10, .06), (0, .06)], "frame", seg=20); s.lathe([(.09, .06), (.09, .08), (0, .085)], "ion", seg=16); [s.box((0, y, .05), (.20, .06, .03), "ion", b=.005) for y in (-.44, -.32, .32, .44)]
        elif sz == "M":
            s.lathe([(0, -.12), (.46, -.12), (.50, -.08), (.50, 0), (.46, .03), (0, .03)], "frame", rz(PI / 8), 8, smooth=20); s.lathe([(.20, .02), (.36, .02), (.38, .05), (.38, .13), (.34, .16), (.26, .16), (.22, .12)], "steel", seg=28); s.lathe([(.21, .05), (.21, .075), (.13, .075), (.13, .05)], "ion", seg=24); s.lathe([(.12, .02), (.12, .11), (0, .12)], "frame", seg=16)
            for a in range(4): s.push(rz(a * PI / 2 + PI / 4)); s.box((.42, 0, .09), (.15, .16, .17), "acc", b=.02); s.box((.35, 0, .165), (.12, .10, .04), "steel", b=.008); s.pop()
        else:
            s.box((0, 0, -.05), (.34, .74, .10), "frame", b=.025); s.box((0, 0, .04), (.10, .70, .09), "steel", b=.01); s.box((0, 0, .10), (.17, .72, .05), "steel", b=.01); s.box((.13, -.24, .05), (.06, .22, .10), "acc", b=.012); s.box((0, .40, .05), (.22, .07, .13), "acc", b=.012); s.box((-.12, .20, .015), (.05, .14, .03), "ion", b=.005)

    def side(s, sz, gx, gz, x0, z0=None, y0=0.0, y=0.0, r0=.42, mat="trim", ion=True):
        """掛臂：從機身 (x0, y0, z0) 收束到掛點內側，末端是掛架；只畫 +X，外面自己鏡射"""
        k = {"L": .62, "M": .82, "H": 1.12}[sz]; e = abs(gx) - {"L": .20, "M": .30, "H": .42}[sz]; z0 = gz if z0 is None else z0; a, b = V((x0 - .25, y0, z0)), V((e - .16, y, gz)); d = (b - a).normalized(); L = (b - a).length
        s.push(M.Translation(a) @ d.to_track_quat("Y", "Z").to_matrix().to_4x4()); S = s.pod([(0, 0, r0 * 1.15 * k, r0 * k, r0 * k, 3), (L * .5, 0, r0 * .95 * k, r0 * .82 * k, r0 * .82 * k, 3), (L, 0, r0 * .85 * k, r0 * .74 * k, r0 * .74 * k, 3)], [(.10, .56, [-50, 45]), (.60, .97, [-50, 45])], mat, th=.05, nv=4, nu=28); s.pop()
        s.rod((e - .24, y, gz), (e - .06, y, gz), .40 * k, "frame", seg=28, bev=.03); s.arc(.40 * k, [(-.03, -.03), (.04, -.03), (.04, .03), (-.03, .03)], "ion" if ion else "steel", at(e - .17, y, gz) @ ry(PI / 2), seg=32); s.push(at(e, y, gz) @ ry(PI / 2)); s.mount(sz); s.pop()
        s.vein([(x0 - .1, y0 - r0 * k * .8, z0 + .1), ((x0 + e) / 2, min(y0, y) - r0 * k * 1.25, (z0 + gz) / 2 + .05), (e - .12, y - .36 * k, gz)], .026)

    def top(s, sz, gx, gy, gz, zb):
        """頂掛點：砲座 + 掛架。zb 是下方機身高度"""
        zt = gz - {"L": .50, "M": .72, "H": 1.02}[sz]; k = {"L": .30, "M": .46, "H": .62}[sz]; s.push(at(gx, gy, 0)); s.lathe([(0, min(zb, zt - .12) - .12), (k * 1.15, min(zb, zt - .12) - .12), (k * 1.2, zb - .02), (k * .92, zt - .10), (0, zt - .10)], "trim", seg=28, smooth=30); s.push(at(0, 0, zt)); s.mount(sz); s.pop(); s.pop()

    def tag(s, S, u, v, w=.34, h=.05): s.line(S, [(u, v - .03), (u, v + .03)], h, "team", .02, .07, mir=True)


# 腿的個性：w 大腿寬、s 小腿寬、fin 後鰭、foot 腳型、knee 膝甲、jet 小腿推進器、flat 切面
LEG2 = dict(mirage=dict(w=.86, s=.80, fin=2, foot="toe", knee="blade", jet=1), kitsune=dict(w=.94, s=.88, fin=1, foot="paw", knee="round"), ouro=dict(w=1.0, s=1.02, fin=0, foot="toe", knee="ring", jet=1), manti=dict(w=.92, s=.90, fin=1, foot="talon", knee="spike"),
            pali=dict(w=1.06, s=1.20, fin=0, foot="slab", knee="plate", jet=1), kraken=dict(w=.98, s=.96, fin=0, foot="anchor", knee="ring", seg=1), obsid=dict(w=1.04, s=1.10, fin=1, foot="slab", knee="crystal", flat=True), zenith=dict(w=.84, s=.86, fin=1, foot="toe", knee="blade", jet=1))


def legs2(sp):
    r, h, kind, c = sp["r"], sp["hip"], sp["legs"], LEG2[sp["id"]]; L1, L2, xs, _ = RIG[kind]; L1 *= h; L2 *= h; multi = kind in ("quad", "tri"); fl = c.get("flat", False); ob = fl
    at_ = {"biped": [(-xs, 0), (xs, 0)], "bird": [(-xs, 0), (xs, 0)], "quad": [(-xs, xs), (xs, xs), (-xs, -xs), (xs, -xs)], "tri": [(0, xs), (-xs * .95, -xs * .67), (xs * .95, -xs * .67)]}[kind]; at_ = [(x * r, y * r) for x, y in at_]
    q = r / 2.9 * ({"輕型": 1.10, "中型": 1.06, "重型": 1.06, "巨像": 1.14}[sp["cls"]]) * (.92 if multi else 1); H, A, S, F = (Neo(n) for n in ("hips", "thigh", "shin", "foot")); nu = 8 if fl else 32; kw = dict(flat=fl, r=0 if fl else .07 * q, c=.03 * q)
    # 骨盆：平滑核心 + 懸浮腰甲
    H.lathe([(0, -.30 * q), (.60 * q, -.30 * q), (.86 * q, -.16 * q), (.98 * q, -.02), (.98 * q, .04), (0, .04)], "frame", seg=40); H.arc(.90 * q, [(-.03, -.11), (.05, -.11), (.05, -.05), (-.03, -.05)], "ion", seg=48)
    if not multi:
        x = at_[1][0]; H.pod([(-.62 * q, -.40 * q, .34 * q, .22 * q, .22 * q, 2.6), (-.25 * q, -.42 * q, .52 * q, .34 * q, .48 * q, 2.6), (.30 * q, -.42 * q, .50 * q, .34 * q, .50 * q, 2.6), (.70 * q, -.42 * q, .26 * q, .20 * q, .34 * q, 2.6)], [(.05, .45, [-40, 20]), (.48, .97, [-35, 25])], "trim", .15, th=.05 * q, **{k: v for k, v in kw.items() if k != "r"})
        H.mirror(lambda: H.rod((0, 0, -.10), (x - .30 * q, 0, -.10), .36 * q, "frame", seg=28, bev=.03)); H.vert(); K = Surf([(-1.16 * q, .0, x + .30 * q, .70 * q, .66 * q, 2.6), (-.55 * q, .0, x + .34 * q, .92 * q, .84 * q, 2.8), (-.04, .0, x + .02 * q, .90 * q, .80 * q, 2.8)])
        for pts, m_ in (([(74, .98), (50, .98), (46, .38), (62, .10), (74, .30)], "skin"), ([(104, .98), (76.5, .98), (76.5, .25), (90, .02), (103.5, .25)], "acc"), ([(280, .98), (312, .98), (308, .32), (286, .18)], "skin")):
            H.plate(K, pts, m_, .07 * q, 0, .03, .05 * q, .025 * q, flat=fl); H.plate(K, [(180 - a, b) for a, b in pts], m_, .07 * q, 0, .03, .05 * q, .025 * q, flat=fl) if m_ == "skin" else None
        H.line(K, [(60, .86), (58, .45)], .035 * q, "ion", .02, .07 * q, mir=True); H.pop()
        for y in (.62 * q, -.60 * q): H.mirror(lambda: H.rod((.25 * q, y * .4, -.12 * q), (.42 * q, y * 1.32, -.16 * q), .05 * q, "steel", seg=10))
    else:
        for x, y in at_:
            H.push(at(x, y, -.1) @ rz(math.atan2(y, x) - PI / 2)); R = math.hypot(x, y); H.pod([(-R * .62, .02, .46 * q, .36 * q, .38 * q, 3), (-.55 * q, 0, .50 * q, .40 * q, .42 * q, 3), (-.10 * q, 0, .40 * q, .30 * q, .32 * q, 3)], [(.12, .60, [-30, 40]), (.63, .99, [-30, 40])], "trim", th=.06 * q, nu=nu, **kw)
            H.mirror(lambda: (H.slab([(-.55 * q, -.26 * q), (.28 * q, -.26 * q), (.42 * q, 0), (.28 * q, .26 * q), (-.55 * q, .30 * q)], .13 * q, "frame", o=(.66 * q, 0, 0), b=.03))); H.pop()
    # 大腿
    w = .50 * q * c["w"]; A.joint(w * 1.22, 0, 0, .40 * q); A.joint(w * .98, 0, -L1, .33 * q); A.pod([(-L1 * .97, .0, w * .42, .22 * q, .22 * q, 2.6), (-L1 * .5, .02, w * .60, .28 * q, .28 * q, 2.6), (.1 * q, 0, w * .5, .26 * q, .26 * q, 2.6)], [], core=None); A.box((0, 0, -L1 * .5), (w * 1.1, .46 * q, L1 * .84), "legframe", b=.06)
    A.push(rz(PI if kind == "quad" else 0)); A.vert(); T1 = Surf([(-L1 * .84, .05 * q, w * .80, .28 * q, .20 * q, 3.6), (-L1 * .62, .10 * q, w * 1.04, .42 * q, .28 * q, 3.8), (-L1 * .54, .12 * q, w * 1.22, .52 * q, .34 * q, 4.0), (-L1 * .10, .14 * q, w * 1.34, .60 * q, .36 * q, 4.0), (.14 * q, .12 * q, w * 1.22, .54 * q, .32 * q, 3.8), (.44 * q, .04 * q, w * .84, .30 * q, .20 * q, 3.2)]); A.core(T1, "legframe", off=-.035, nu=nu, nv=10)
    A.clad(T1, [(.02, .30, [-38, 18, 58]), (.33, .97, [-30, 36, 62])], lambda i, j, k: None if k == "b" else ("legtrim" if (i, k) == (0, "t") or j == 0 else "legskin"), -.16, .08 * q, **kw); A.clad(T1, [(.08 + i * .15, .21 + i * .15, [-58]) for i in range(4)], "legtrim", 0, .06 * q, r=0 if fl else .03 * q, c=.02 * q, detail=0); A.line(T1, [(33, .40), (33, .84)], .04 * q, "ion", .02, .035 * q, mir=True); A.line(T1, [(90, .52), (90, .66)], .07 * q, "team", .02, .08 * q); A.pop()
    A.mirror(lambda: (A.ram((w * .42, -.34 * q, -L1 * .10), (w * .42, -.30 * q, -L1 * .90), .085 * q), A.vein([(w * .85, -.26 * q, -.10 * q), (w * .98, -.42 * q, -L1 * .35), (w * .80, -.38 * q, -L1 * .72), (w * .6, -.18 * q, -L1 * .96)], .026 * q))); A.pop()
    # 小腿
    w = .46 * q * c["s"]; S.box((0, 0, -L2 * .5), (w * .95, .40 * q, L2 * .86), "legframe", b=.06); S.joint(w * .74, 0, -L2, .24 * q)
    S.vert()
    if c.get("seg"):       # 節肢：三段套筒往下收
        for i, (a, b, k) in enumerate(((-.10, -.40, 1.18), (-.42, -.68, 1.0), (-.70, -.92, .84))):
            Q = Surf([(L2 * b, 0, w * k * .74, w * k * .74, w * k * .78, 2.2), (L2 * (a + b) / 2, 0, w * k * 1.06, w * k * 1.10, w * k * 1.05, 2.2), (L2 * a, 0, w * k * 1.0, w * k * 1.0, w * k * 1.0, 2.2)]); S.core(Q, "legframe", nu=28, nv=6); S.clad(Q, [(.06, .96, [-62, -8, 48])], lambda i_, j, k_: "acc" if (k_ == "t" and i == 0) else "legskin", 0, .08 * q, **kw); S.arc(w * k * .72, [(-.03, -.035), (.03, -.035), (.03, .035), (-.03, .035)], "ion", M(((1, 0, 0, 0), (0, 0, 1, L2 * b - .02), (0, 1, 0, 0), (0, 0, 0, 1))), seg=28)
        S.pop()
    else:
        T2 = Surf([(-L2 * .93, .02, w * .74, .24 * q, .24 * q, 3.4), (-L2 * .84, .02, w * .92, .36 * q, .36 * q, 3.8), (-L2 * .72, .02, w * .86, .32 * q, .36 * q, 3.8), (-L2 * .42, .0, w * 1.30, .44 * q, .60 * q, 4.0), (-L2 * .16, .02 * q, w * 1.22, .46 * q, .50 * q, 3.8), (.10 * q, .06 * q, w * .72, .30 * q, .22 * q, 3.2)]); S.core(T2, "legframe", off=-.035, nu=nu, nv=12)
        S.clad(T2, [(.02, .30, [-60, 10, 62]), (.33, .80, [-52, 4, 58])], lambda i, j, k: None if (k == "b") else ("acc" if (i, k, c["knee"]) in ((1, "t", "round"), (1, "t", "plate")) else "legtrim" if (i, j) in ((0, 0), (1, 0)) or i == 0 else "legskin"), .18, .08 * q, **kw); S.clad(T2, [(.10 + i * .165, .245 + i * .165, [-62]) for i in range(5)], "legtrim", 0, .07 * q, r=0 if fl else .03 * q, c=.02 * q, detail=0); [S.line(T2, [(292, .20 + i * .165), (292, .24 + i * .165)], .05 * q, "ion", .02, .05 * q, mir=True) for i in range(1, 4)]; S.line(T2, [(7, .40), (3, .72)], .04 * q, "ion", .02, .035 * q, mir=True); S.line(T2, [(90, .15), (90, .25)], .06 * q, "team", .02, .08 * q); S.pop()
        if c.get("jet"): S.mirror(lambda: S.jet((w * .42, -.44 * q, -L2 * .50), (.05, -.55, -.83), .15 * q, .30 * q))
        for i in range(c["fin"]): S.mirror(lambda: S.fin([(w * .95, -.28 * q, -L2 * (.62 - i * .22)), (w * 1.25, -.52 * q, -L2 * (.40 - i * .20)), (w * 1.35, -1.05 * q + i * .2 * q, -L2 * (.10 - i * .12))], [.24 * q, .19 * q, .02], [.05 * q, .04 * q, .012], "acc" if i else "legtrim", (0, .8, .6), 8, "ion"))
    # 膝甲：浮在關節前面
    k = c["knee"]; S.vert()
    if k == "crystal": S.pop(); S.crystal([(0, .78 * q, .10 * q), (-.30 * q, .42 * q, .34 * q), (.30 * q, .42 * q, .34 * q), (-.36 * q, .44 * q, -.22 * q), (.36 * q, .44 * q, -.22 * q), (0, .52 * q, -.62 * q), (0, .34 * q, .56 * q), (0, .3 * q, -.3 * q)], "legskin", .04 * q, .02)
    else:
        up = dict(blade=.72, spike=.60, round=.42, ring=.40, plate=.46)[k]; KN = Surf([(-.46 * q, .30 * q, w * .34, .18 * q, .1 * q, 2.4), (-.16 * q, .32 * q, w * .84, .30 * q, .16 * q, 2.4), (.16 * q, .30 * q, w * .80, .30 * q, .16 * q, 2.4), (up * q, .24 * q, w * .20, .14 * q, .08 * q, 2.4)]); S.core(KN, "legframe", nu=24, nv=8); S.clad(KN, [(.03, .97, [-5, 52])], lambda i, j, k_: "acc" if k_ == "t" and k in ("blade", "ring", "spike") else "legskin", 0, .06 * q, r=.05 * q, c=.022 * q); S.pop()
        if k == "ring": S.arc(.17 * q, [(-.035, 0), (.035, 0), (.035, .06), (-.035, .06)], "ion", at(0, .66 * q, .02) @ rx(-PI / 2), seg=28)
        if k == "spike": S.fin([(0, .52 * q, .1 * q), (0, .72 * q, .42 * q), (0, .70 * q, .92 * q)], [.18 * q, .12 * q, .01], [.07 * q, .05 * q, .01], "acc", (0, 1, 0), 8)
    # 腳
    j = .3 * r / 2.4; f = c["foot"]; F.joint(w * .92, 0, j + .02, .20 * q, False)
    def toe(x, y, a, L, tw, th=1.0, m_="legskin", claw=True):
        L *= q; tw *= q; F.push(at(x * q, y * q, 0) @ rz(a)); Q = F.pod([(-.12 * q, .19 * q, tw * .90, .22 * q * th, .15 * q, 4), (L * .40, .16 * q, tw * 1.05, .20 * q * th, .13 * q, 4), (L * .84, .11 * q, tw * .86, .10 * q * th, .09 * q, 4), (L, .08 * q, tw * .66, .05 * q, .06 * q, 3.4)], [(.02, .52, [2, 62]), (.55, .97, [2, 62])], lambda i, j_, k_: None if k_ == "b" else ("legtrim" if i == 1 else m_), .10, core="foot", th=.05 * q, nu=20, nv=8, r=0 if fl else .04 * q, c=.02 * q, flat=fl)
        if claw: F.fin([(0, L * .90, .09 * q), (0, L * 1.04, .09 * q), (0, L * 1.20, .03 * q)], [tw * .62, tw * .55, tw * .34], [.08 * q, .07 * q, .02 * q], "steel", (1, 0, 0), 5)
        F.box((0, L * .42, .025), (tw * 1.5, L * .80, .05), "rubber", b=.012); F.pop()
    if f == "anchor":
        F.lathe([(0, 0), (.50 * q, 0), (.62 * q, .06 * q), (.58 * q, .20 * q), (.34 * q, .34 * q), (0, .36 * q)], "foot", seg=32); F.arc(.60 * q, [(-.03, .09 * q), (.035, .09 * q), (.035, .15 * q), (-.03, .15 * q)], "ion", seg=40)
        for i in range(4): a = i * PI / 2 + PI / 4; F.push(rz(a)); F.fin([(0, .42 * q, .20 * q), (0, .86 * q, .42 * q), (0, 1.22 * q, .30 * q), (0, 1.40 * q, .015)], [.24 * q, .21 * q, .15 * q, .02], [.11 * q, .10 * q, .07 * q, .012], "legskin", X, 9); F.fin([(0, .50 * q, .33 * q), (0, .86 * q, .54 * q), (0, 1.16 * q, .43 * q)], [.10 * q, .10 * q, .02], [.05 * q, .05 * q, .012], "acc", X, 7); F.pop()
    elif f == "talon": [toe(math.cos(a) * .12, math.sin(a) * .12, a - PI / 2, L, .20, 1.1) for a, L in ((PI / 2, .95), (PI / 2 + .75, .82), (PI / 2 - .75, .82), (-PI / 2, .60))]
    elif f == "paw": [toe(x, .10, -x * .5, L, .17, 1.15) for x, L in ((-.32, .86), (0, .98), (.32, .86))]; toe(0, -.05, PI, .62, .24, 1.0, "legtrim", False)
    elif f == "slab": toe(-.26, .02, .06, 1.05, .27, 1.25); toe(.26, .02, -.06, 1.05, .27, 1.25); toe(0, -.05, PI, .70, .36, 1.1, "legtrim", False)
    else: toe(-.22, .05, .12, 1.05, .21); toe(.22, .05, -.12, 1.05, .21); toe(0, -.05, PI, .72, .18, .9, "legtrim")
    return (H, A, S, F), dict(L1=L1, L2=L2, at=at_, k=r / 2.4, kind=kind)


def waist(T, r):
    """腰部：軸承環 + 一圈發光"""
    T.lathe([(0, -.05), (r * .92, -.05), (r, .0), (r, .10), (r * .86, .20), (r * .70, .34), (0, .36)], "frame", seg=44); T.arc(r * .90, [(-.02, .13), (.05, .10), (.05, .15), (-.02, .19)], "ion", seg=48)


def mirage(T, sp):
    """閃現機：流線紡錘機身，左右各三道碎裂相位翼，披甲碎片懸浮在肩背外"""
    waist(T, .82); B = T.pod([(-1.35, 1.02, .20, .18, .16, 2.6), (-.75, .94, .66, .60, .50, 3.0), (.20, .88, .86, .76, .62, 3.0), (1.10, .76, .60, .52, .42, 2.8), (1.90, .58, .30, .20, .18, 2.6), (2.55, .44, .05, .04, .04, 2.2)],
        [(.03, .24, [-50, 5, 50]), (.26, .52, [-60, -12, 34, 66]), (.54, .74, [-55, 0, 46]), (.76, .985, [-40, 28])], lambda i, j, k: {(1, 3): "acc", (3, 0): "trim"}.get((i, j), "trim" if k == "b" or j == 0 else "skin"), .26, th=.07)
    T.line(B, [(60, .40), (56, .60), (40, .74)], .05, "ion", .03, .05, mir=True); T.tag(B, 20, .62); T.louver(B, 60, .16, .22, .20, 4)
    T.mirror(lambda: (T.plate(B, [(24, .765), (58, .745), (52, .80), (22, .90)], "glass", .03, .07, 0, .02, .008), T.line(B, [(27, .885), (46, .795), (57, .765)], .04, "ion", .02, .10)))      # 斜切複眼
    def nac():                                               # 兩側相位進氣艙
        N = T.pod([(-1.10, .74, .16, .20, .18, 3), (-.55, .76, .32, .38, .34, 3.6), (.55, .76, .34, .40, .36, 3.8), (1.12, .74, .30, .34, .32, 3.8), (1.34, .72, .27, .30, .28, 3.8)], [(.03, .40, [-60, -20, 38]), (.43, .97, [-60, -20, 38])], lambda i, j, k: "acc" if (i, j) == (1, 1) else "trim" if j == 0 or k == "b" else "skin", .10, xc=[.80, .98, 1.02, 1.0, .98], nu=28, nv=12, th=.055); T.grille((.98, 1.36, .72), .40, .44, 5, "steel", "trim", nrm=Y); T.box((.98, 1.33, .72), (.36, .02, .40), "ion", b=0); T.line(N, [(8, .46), (8, .80)], .05, "ion", .02, .05)
        T.fin([(1.20, .95, .50), (1.55, .70, .30), (1.72, .20, .22)], [.24, .20, .01], [.04, .035, .01], "skin", Y, 7, "ion", ew=.035)
    T.mirror(nac)
    def wing():
        T.push(at(.62, -.92, 1.22)); T.lathe([(0, -.22), (.26, -.22), (.32, -.14), (.32, .14), (.26, .22), (0, .22)], "frame", rx(PI / 2), 24); T.lens((0, -.24, 0), (0, -1, 0), .17)
        for el, L, w in ((74, 2.55, .34), (42, 2.35, .36), (9, 1.85, .32)):
            a = math.radians(el); d = V((math.cos(a) * .92, -.42 - .12 * math.cos(a), math.sin(a))).normalized(); cd = V((math.sin(a), .25, -math.cos(a))); P = [d * .30, d * (L * .45) + V((0, -.10, 0)), d * (L * .78) + V((0, -.32, .06)), d * L + V((0, -.62, .10))]
            for (t0, t1), m_ in zip(((.02, .36), (.40, .68), (.72, 1.0)), ("trim", "skin", "skin")): T.fin(P, [w * .62, w, w * .80, .015], [.05, .055, .04, .01], m_, cd, 6, "ion", ew=.045, eg=.035, side=1, t0=t0, t1=t1)
            T.pipe([P[0] * .6, P[1], P[2]], .022, "ion", 6, 5)
        T.pop()
    T.mirror(wing)
    def shards():                                            # 剝離中的披甲：離機身越遠越小
        rnd = random.Random(5)
        for i, (x, y, z, s) in enumerate(((1.18, .62, 1.62, .46), (1.62, .10, 1.72, .50), (1.98, -.45, 1.66, .40), (1.52, -.72, 1.98, .34), (2.28, .30, 1.50, .26), (2.42, -.62, 1.44, .22), (1.95, -1.05, 1.95, .20), (1.05, -.25, 1.78, .30))):
            o = V((x, y, z)); n = V((.55 + rnd.uniform(-.15, .15), rnd.uniform(-.1, .25), .80)).normalized(); u = V((.25, 1, -.12)).normalized(); u = (u - n * u.dot(n)).normalized(); v = n.cross(u); pts = [o + u * s * a + v * s * b for a, b in (((1.7, .06), (-.35, .50), (-.95, .10), (-.30, -.46)) if i % 2 else ((1.5, -.10), (.10, .52), (-1.05, .30), (-.55, -.44)))]
            T.face(pts, "acc" if i in (2, 5) else "skin", .055, 0, 0, .02, .02, n); T.face([o - n * .05 + (p - o) * .80 for p in pts], "ion", .02, 0, 0, 0, .004, n)
    T.mirror(shards); T.mirror(lambda: (T.jet((.36, -1.18, .72), (.10, -1, -.10), .20), T.side("M", 1.95, .6, 1.22, .70))); T.top("L", 0, -.2, 2.2, 1.52)


def kitsune(T, sp):
    """獵標機：狐面感測頭、雙耳天線、背後九片尾翼感測器"""
    waist(T, .84); B = T.pod([(-1.20, .80, .34, .28, .26, 2.4), (-.70, .84, .92, .62, .58, 2.6), (.25, .88, 1.24, .74, .72, 2.7), (.95, .84, .92, .60, .62, 2.5), (1.30, .80, .40, .30, .34, 2.3)],
        [(.03, .30, [-45, 10, 55]), (.33, .66, [-55, -14, 30, 64]), (.69, .97, [-45, 12, 58])], lambda i, j, k: "acc" if (i, j) == (1, 3) else "trim" if k == "b" or j == 0 else "skin", .20); T.louver(B, 12, .84, .30, .34, 5); T.lens((0, 1.36, .74), Y, .22); T.arc(.34, [(-.03, 0), (.03, 0), (.03, .05), (-.03, .05)], "ion", at(0, 1.29, .74) @ rx(-PI / 2), seg=36); T.louver(B, 20, .16, .34, .26, 4)
    T.line(B, [(33, .36), (36, .62)], .04, "ion", .02, .04, mir=True); T.tag(B, 6, .50); T.segs([(0, .80, 1.12), (0, 1.15, 1.32), (0, 1.45, 1.34)], [.34, .32, .30], 4, "trim")
    # 狐面：長吻、上挑眼縫、下顎分件
    HD = T.pod([(.98, 1.44, .40, .28, .24, 3), (1.30, 1.46, .60, .36, .32, 3.2), (1.66, 1.42, .58, .33, .30, 3), (1.98, 1.30, .30, .20, .20, 2.8), (2.40, 1.20, .19, .13, .15, 2.8), (2.52, 1.18, .12, .08, .10, 2.6)], [(.02, .36, [-30, 18, 62]), (.39, .985, [-28, 6, 40])], lambda i, j, k: "trim" if j == 0 or k == "b" else "acc" if (i, k) == (1, "t") else "skin", -.10, th=.05)
    T.mirror(lambda: (T.line(HD, [(18, .66), (30, .53), (46, .44)], .085, "ion", .035, .035), T.fin([(.34, 1.22, 1.66), (.40, 1.10, 2.10), (.50, .84, 2.72)], [.30, .25, .012], [.075, .06, .012], "skin", (.55, 1, .25), 8), T.fin([(.36, 1.24, 1.74), (.415, 1.13, 2.10), (.48, .95, 2.48)], [.16, .13, .01], [.088, .072, .012], "ion", (.55, 1, .25), 7), T.fin([(.50, 1.35, 1.30), (.78, 1.05, 1.14), (.98, .62, 1.12)], [.18, .15, .01], [.045, .035, .01], "acc", (0, .3, 1), 7, "ion", ew=.03)))
    T.box((0, 2.52, 1.17), (.16, .08, .10), "dark", b=.02)
    # 九尾：扇形展開，尖端是感測器
    T.push(at(0, -1.28, .92)); T.lathe([(0, -.20), (.44, -.20), (.52, -.10), (.52, .10), (.40, .24), (0, .26)], "frame", rx(PI / 2), 28); T.arc(.36, [(-.03, .24), (.04, .24), (.04, .28), (-.03, .28)], "ion", rx(PI / 2), seg=32); T.lens((0, -.26, 0), (0, -1, 0), .16)
    for i in range(9):
        a = math.radians(90 + (i - 4) * 23.5); s_ = 1 - abs(i - 4) * .045; d = V((math.cos(a), 0, math.sin(a))); k = -.10 - .10 * (i % 2); P = [d * .42 + V((0, k, 0)), d * 1.25 * s_ + V((0, -.62 + k, 0)), d * 2.05 * s_ + V((0, -.72 + k, .0)), d * 2.72 * s_ + V((0, -.36 + k, 0))]; cd = V((-math.sin(a), 0, math.cos(a)))
        T.fin(P, [.07, .19, .25, .19], [.05, .055, .055, .04], "skin", cd, 9, t0=0, t1=.80); T.fin(P, [.05, .18, .235, .015], [.05, .05, .05, .012], "acc", cd, 5, t0=.825, t1=1.0); T.pipe([p + V((0, .062, 0)) for p in P[:3]], .020, "ion", 6, 5); T.pipe([p + V((0, -.062, 0)) for p in P[:3]], .020, "ion", 6, 5); q = d * 2.16 * s_ + V((0, -.70 + k, 0)); T.orb(q + V((0, .03, 0)), .085, "ion", 14); T.orb(q - V((0, .03, 0)), .085, "ion", 14)
    T.pop()
    T.mirror(lambda: (T.side("L", 1.9, .6, 1.12, .80), T.jet((.62, -1.02, .55), (.1, -1, -.25), .17), T.pod([(-.62, 1.66, .20, .10, .10, 2.4), (-.10, 1.72, .46, .20, .14, 2.6), (.42, 1.62, .34, .14, .12, 2.4), (.70, 1.52, .10, .06, .06, 2.2)], [(.04, .50, [5, 60]), (.53, .97, [5, 60])], "skin", .1, xc=[1.34, 1.42, 1.40, 1.30], th=.05, nu=24, nv=10), T.top("M", .95, -.2, 2.3, 1.42)))


def ouro(T, sp):
    """回溯機：胸口雙環時間爐心，背後銜尾蛇巨環"""
    waist(T, .98); B = T.pod([(-1.20, 1.25, .62, .60, .60, 2.8), (-.70, 1.28, 1.10, 1.00, 1.05, 2.9), (.35, 1.32, 1.24, 1.08, 1.12, 2.9), (.90, 1.36, 1.02, .90, .92, 2.8), (1.18, 1.38, .80, .74, .76, 2.6)], [(.03, .30, [-55, -5, 48]), (.33, .70, [-60, -18, 22, 62]), (.73, .90, [-40, 8, 50])], lambda i, j, k: "acc" if i == 2 and j == 1 else "trim" if j == 0 or k == "b" else "skin", .14, th=.08)
    T.line(B, [(26, .37), (18, .52), (24, .66)], .045, "ion", .02, .04, mir=True); T.tag(B, -4, .50); T.louver(B, 52, .17, .40, .34, 5); T.louver(B, 0, .19, .42, .40, 6)
    # 爐心：外環分段、內環傾斜、中央沙漏核
    T.push(at(0, 1.16, 1.40) @ rx(-PI / 2)); T.lathe([(0, 0), (.86, 0), (.90, .06), (.82, .10), (.30, .03), (0, .03)], "dark", seg=44); T.arc(.80, [(-.10, .04), (.10, .04), (.12, .12), (.07, .22), (-.07, .22), (-.12, .12)], "acc", seg=64)
    for i in range(12): T.push(rz(i * PI / 6)); T.box((.80, 0, .235), (.10, .035 if i % 3 else .09, .03), "ion", b=.004, seg=1); T.box((.93, .0, .12), (.07, .16, .16), "frame", b=.015) if i % 2 else None; T.pop()
    T.push(at(0, 0, .22) @ rx(.42) @ ry(.30)); T.arc(.52, [(-.05, -.05), (.05, -.05), (.07, 0), (.05, .05), (-.05, .05), (-.07, 0)], "skin", seg=48); T.arc(.52, [(.065, -.02), (.085, -.02), (.085, .02), (.065, .02)], "ion", seg=48); [T.rod((q * .60, 0, 0), (q * .74, 0, 0), .035, "steel", seg=10) for q in (-1, 1)]; T.pop()
    T.lathe([(0, .02), (.24, .05), (.05, .24), (.24, .43), (0, .46)], "ion", seg=24, smooth=20); [(T.push(rz(PI / 4 + i * PI / 2)), T.fin([(.30, 0, .02), (.40, 0, .22), (.26, 0, .40)], [.05, .045, .01], [.03, .025, .01], "acc", Y, 6), T.pop()) for i in range(4)]; T.pop()
    # 巨環：鱗甲由尾到頭漸粗，頭咬住尾
    T.push(at(0, -1.62, 1.95) @ rx(PI / 2)); n = 24; R = 1.86
    T.arc(R, [(-.07, -.07), (.07, -.07), (.07, .07), (-.07, .07)], "frame", seg=72); T.arc(R, [(-.105, -.03), (-.075, -.03), (-.075, .03), (-.105, .03)], "ion", seg=72)
    for i in range(n):
        a = math.radians(112 + i * 340 / n); k = .10 + .15 * (i / n) ** .8; T.push(rz(a)); c = (i % 6 == 3)
        T.slab([(R - k * .95, -.24), (R + k * .85, -.24), (R + k * 1.25, .19), (R + k * .3, .27), (R - k * .95, .21)], k * 1.45, "acc" if c else "skin", o=(0, 0, 0), u=X, v=Y, b=.03); T.box((R, .0, k * .76), (k * .5, .16, .02), "ion" if c else "trim", b=.005, seg=1); T.box((R, .0, -k * .76), (k * .5, .16, .02), "ion" if c else "trim", b=.005, seg=1); T.pop()
    a = math.radians(112 + 340 - 2); T.push(rz(a) @ at(R, 0, 0)); T.pod([(-.20, 0, .26, .22, .22, 2.6), (.10, 0, .36, .25, .25, 2.4), (.46, 0, .26, .17, .17, 2.3), (.80, 0, .09, .08, .08, 2.1)], [(.03, .50, [-25, 25]), (.53, .97, [-25, 25])], "acc", 0, th=.04, nu=24, nv=10); [T.box((x, .34, z), (.10, .20, .05), "ion", b=.01) for x in (.20, -.20) for z in (.19, -.19)]; T.pop(); T.pop()
    [T.mirror(lambda: T.rod((x, -.95, z), (x * 1.9, -1.60, z + dz), .085, "frame", seg=14)) for x, z, dz in ((.80, 2.0, .55), (.72, .60, -.25))]; T.grille((0, -1.25, 1.66), .84, .30, 5, "steel", "trim", nrm=(0, -1, .15)); T.grille((0, -1.24, .80), .60, .22, 3, "steel", "trim", nrm=(0, -1, -.1)); T.box((0, -1.22, 1.22), (.12, .10, .62), "ion", b=.02); T.mirror(lambda: (T.box((.74, -1.10, 1.26), (.10, .20, .90), "acc", b=.03), T.jet((.42, -1.24, 1.20), (.12, -1, -.2), .26), T.vein([(.5, -1.1, 1.7), (.9, -1.45, 1.9), (1.45, -1.6, 2.2)], .035)))
    # 頭：低伏蛇冠
    HD = T.pod([(-.35, 2.62, .30, .22, .28, 2.4), (.10, 2.68, .44, .28, .30, 2.4), (.62, 2.60, .34, .22, .22, 2.3), (1.05, 2.46, .10, .08, .08, 2.1)], [(.03, .46, [-20, 30]), (.49, .97, [-20, 24])], lambda i, j, k: "trim" if k == "b" else "acc" if (i, k) == (1, "t") else "skin", .12, th=.05, nu=28, nv=12); T.rod((0, .1, 2.0), (0, .1, 2.6), .26, "frame", seg=20)
    T.mirror(lambda: (T.line(HD, [(14, .62), (22, .82)], .07, "ion", .03, .04), T.fin([(.40, .15, 2.52), (.78, -.10, 2.66), (.92, -.42, 3.02)], [.30, .26, .02], [.045, .04, .01], "skin", (0, .35, 1), 8, "ion"), T.side("H", 2.35, .7, 1.12, 1.05)))
    def sh(): T.pod([(-.95, 2.02, .34, .20, .12, 2.6), (-.35, 2.10, .74, .34, .16, 2.8), (.45, 2.06, .72, .32, .16, 2.8), (1.02, 1.94, .28, .16, .10, 2.5)], [(.03, .48, [-4, 34, 66]), (.51, .97, [-4, 34, 66])], lambda i, j, k: "acc" if j == 0 else "skin", .12, xc=[1.60, 1.78, 1.80, 1.66], th=.08, nu=28, nv=12); T.ram((1.0, 0, 1.55), (1.55, 0, 1.95), .10)
    T.mirror(sh)


def manti(T, sp):
    """浮游砲母機：獸首鬃甲、背上兩架子機、尾刺砲架從後上方彎過頭頂"""
    waist(T, 1.10); B = T.pod([(-2.05, .62, .46, .34, .30, 2.4), (-1.35, .58, 1.18, .60, .56, 2.6), (.10, .56, 1.52, .62, .58, 2.7), (1.05, .58, 1.12, .54, .50, 2.6), (1.55, .60, .70, .40, .38, 2.4)], [(.03, .28, [-40, 14, 58]), (.31, .60, [-50, -8, 34, 66]), (.63, .95, [-45, 6, 50])], lambda i, j, k: "acc" if (i, j) == (1, 3) else "trim" if j == 0 or k == "b" else "skin", .18, th=.08)
    T.line(B, [(12, .34), (18, .56), (10, .82)], .045, "ion", .02, .04, mir=True); T.tag(B, 2, .48)
    # 獸首與鬃甲
    HD = T.pod([(1.35, .70, .50, .40, .34, 2.5), (1.80, .72, .62, .42, .34, 2.4), (2.30, .60, .42, .28, .24, 2.3), (2.80, .48, .16, .12, .12, 2.1)], [(.03, .44, [-15, 34]), (.47, .97, [-10, 28])], lambda i, j, k: "trim" if k == "b" else "acc" if (i, k) == (1, "t") else "skin", -.10, th=.06); T.mirror(lambda: ([T.line(HD, [(a, v), (a + 9, v - .11)], .07, "ion", .03, .04) for a, v in ((26, .62), (12, .54))], T.fin([(.30, 2.25, .30), (.44, 2.75, .10), (.22, 3.10, .06)], [.12, .09, .01], [.06, .05, .01], "acc", (0, .3, 1), 8)))
    for i in range(9):
        a = math.radians(-34 + i * 31); d = V((math.cos(a), 0, math.sin(a)))
        if 62 < (-34 + i * 31) < 118: d = d * .72
        T.fin([V((0, 1.40, .66)) + d * .62, V((0, 1.36, .66)) + d * 1.02, V((0, 1.04, .66)) + d * 1.46], [.20, .24, .02], [.05, .05, .012], "acc" if i % 2 else "skin", V((-d.z, 0, d.x)), 7, "ion", ew=.035)
    # 尾：節肢 + 刺砲
    P = [(0, -1.75, .85), (0, -2.55, 1.15), (0, -3.10, 2.05), (0, -3.05, 3.05), (0, -2.50, 3.80), (0, -1.80, 3.98)]; T.segs(P, [.42, .40, .34, .30, .27, .25], 11, "skin", ion="ion", flat=1.15); T.vein([(p[0], p[1] - .12, p[2] + .12) for p in P[:5]], .03)
    T.push(at(0, -1.72, 3.98) @ rx(-.16)); T.pod([(-.30, 0, .24, .24, .22, 2.4), (.05, 0, .36, .32, .28, 2.4), (.50, 0, .22, .20, .18, 2.3)], [(.05, .95, [-30, 30])], "acc", th=.05, nu=24, nv=8); T.tube((0, .40, 0), (0, 1.25, 0), .11, .065, "steel", 18); [T.arc(.13, [(-.02, y - .03), (.04, y - .03), (.04, y + .03), (-.02, y + .03)], "ion", rx(-PI / 2), seg=20) for y in (.66, .84, 1.02)]; T.mirror(lambda: T.fin([(.24, .15, 0), (.44, .60, -.04), (.16, 1.18, -.10)], [.12, .10, .01], [.05, .045, .01], "skin", (0, .2, 1), 8, "ion", ew=.03)); T.pop()
    def drone():
        T.push(at(1.62, -1.98, 1.78) @ rz(-.10) @ ry(.14) @ M.Scale(1.36, 4)); T.box((-.16, .05, -.46), (.34, .66, .16), "frame", b=.03); T.rod((-.34, .10, -.95), (-.14, .05, -.44), .11, "steel", seg=16); [T.box((x - .12, .05, -.32), (.06, .50, .16), "steel", b=.01) for x in (-.18, .18)]; T.box((-.12, .05, -.375), (.22, .42, .03), "ion", b=.005)
        D = T.pod([(-.66, 0, .16, .13, .12, 2.3), (-.25, .02, .36, .24, .20, 2.5), (.25, .02, .38, .24, .20, 2.5), (.62, 0, .22, .15, .14, 2.3)], [(.04, .47, [-20, 32]), (.50, .96, [-20, 32])], lambda i, j, k: "trim" if k == "b" else "skin" if k == "t" else "acc", .1, th=.045, nu=24, nv=10); T.lens((0, .66, 0), Y, .14); T.jet((0, -.62, 0), (0, -1, 0), .12); [T.tube((q * .20, .30, -.18), (q * .20, .98, -.18), .055, .032, "steel", 12) for q in (-1, 1)]
        for a in (28, 152, 208, 332): d = V((math.cos(math.radians(a)), 0, math.sin(math.radians(a)) * .9)); T.fin([d * .32, d * .58 + V((0, -.12, 0)), d * .84 + V((0, -.42, 0))], [.18, .14, .01], [.035, .03, .01], "trim", Y, 6, "ion", ew=.03)
        T.pop()
    T.mirror(lambda: (drone(), T.side("M", 2.3, .7, 1.36, .62), T.jet((.55, -1.95, .52), (.15, -1, -.1), .20), T.louver(B, 30, .16, .34, .26, 4, mir=False))); T.top("H", 0, -.3, 2.3, 1.08)


def pali(T, sp):
    """能量牆機：方肩重衛，兩臂外掛大型投射盾架，背後雙電容塔"""
    waist(T, 1.10); B = T.pod([(-1.25, .86, .90, .62, .60, 3.2), (-.70, .84, 1.50, .80, .74, 3.4), (.45, .84, 1.62, .82, .74, 3.4), (1.05, .82, 1.22, .66, .62, 3.0), (1.42, .78, .80, .44, .44, 2.7)], [(.03, .30, [-45, 0, 50]), (.33, .64, [-55, -20, 22, 64]), (.67, .95, [-45, -4, 40])], lambda i, j, k: "acc" if (i, j) in ((2, 1), (1, 3)) else "trim" if j == 0 or k == "b" else "skin", .10, th=.09)
    T.line(B, [(-10, .37), (0, .50), (-10, .62)], .05, "ion", .02, .04, mir=True); T.tag(B, 34, .48); T.louver(B, 38, .17, .42, .32, 5); T.louver(B, 6, .16, .36, .34, 5)
    HD = T.pod([(.75, 1.46, .44, .26, .20, 3), (1.15, 1.48, .54, .28, .22, 3), (1.62, 1.38, .36, .18, .18, 2.7)], [(.04, .95, [0, 44])], lambda i, j, k: "trim" if k == "b" else "acc", th=.05, nu=28, nv=8); T.box((0, 1.60, 1.42), (.62, .10, .09), "ion", b=.02); T.box((0, 1.60, 1.54), (.74, .22, .06), "trim", b=.015)
    T.push(at(0, 1.40, .72) @ rx(-PI / 2)); T.lathe([(0, 0), (.40, 0), (.44, .05), (.38, .12), (.28, .10), (.26, .04), (0, .04)], "frame", rz(PI / 6), 6, smooth=20); T.lathe([(.25, .05), (.25, .07), (0, .09)], "ion", rz(PI / 6), 6, smooth=20); T.pop()
    def rack():
        T.side("L", 2.4, .7, 1.42, .82); T.segs([(1.25, -.35, 1.50), (1.95, -.45, 1.78), (2.66, -.42, 1.70), (3.14, -.14, 1.38)], [.34, .30, .28, .26], 6, "skin", ion="ion"); T.push(at(3.34, .02, 1.12) @ rz(.55)); T.joint(.16, 0, .20, .30)      # 盾架座標：+X 法線、Y 寬、Z 高
        S = Surf([(-1.95, 0, .30, .10, .10, 2), (-1.2, 0, 1, .10, .1, 2)]); C = 1.9; sx = lambda y, z: .22 + .10 - (y * y) * .16 - (z * z) * .045                # 外凸的盾面
        def pan(pts, m_, th=.075, r=.05, lift=0):
            a, b = [min(p[i] for p in pts) for i in (0, 1)], [max(p[i] for p in pts) for i in (0, 1)]; cu = [a[0] + (b[0] - a[0]) * i / 5 for i in range(1, 5)]; cv = [a[1] + (b[1] - a[1]) * i / 6 for i in range(1, 6)]
            T._tile(pts, lambda y, z, h: V((sx(y, z) + h + lift, y, z)), m_, th, .03, r, .025, .04, cu, cv)
        for q in (1, -1):                                    # 前後兩道立柱
            pan([(q * .56, -1.35), (q * .86, -1.05), (q * .98, .10), (q * .92, 1.15), (q * .60, 1.70), (q * .56, .5)], "skin"); T.pipe([(sx(q * .50, z) + .02, q * .50, z) for z in (-1.32, -.6, .2, 1.0, 1.62)], .040, "ion", 8, 5)
            [T.box((sx(q * .72, z) + .09, q * .74, z), (.05, .16, .07), "trim", b=.01) for z in (-.55, -.30, .55, .80)]
        pan([(-.52, 1.16), (.52, 1.16), (.54, 1.74), (.30, 2.16), (-.30, 2.16), (-.54, 1.74)], "acc"); pan([(-.52, -.86), (.52, -.86), (.52, -1.34), (.26, -1.78), (-.26, -1.78), (-.52, -1.34)], "acc")      # 上下帽
        for i in range(3): z = -.52 + i * .56; pan([(-.44, z - .25), (.44, z - .25), (.44, z + .25), (-.44, z + .25)], "glass", .03, .04); T.box((sx(0, z + .28) + .03, 0, z + .28), (.05, .92, .035), "ion", b=.005); T.lens((sx(0, z) + .05, 0, z), X, .085)
        T.box((.12, 0, .15), (.08, 1.05, 2.5), "frame", b=.03); [T.box((.05, y, z), (.05, .44, .50), "trim", b=.02) for y in (-.25, .25) for z in (-.75, -.2, .9)]; [T.box((.04, 0, z), (.03, .90, .035), "ion", b=.004) for z in (-.48, .62, 1.22)]; [T.ram((.0, y, -.95), (.0, y * .55, -.05), .05) for y in (-.52, .52)]; [T.box((.13, y, .15), (.10, .10, 3.0), "frame", b=.02) for y in (-.62, .62)]; [T.fin([(.30, 0, s_ * 1.7), (.34, 0, s_ * 2.15), (.26, 0, s_ * 2.55)], [.16, .13, .01], [.04, .035, .01], "skin", Y, 5, "ion", ew=.035) for s_ in (1, -.92)]; T.pop()
    T.mirror(rack)
    def tower(): T.rod((1.28, -1.30, .55), (1.28, -1.36, 2.70), .24, "frame", seg=24); [T.lathe([(.22, -.09), (.36, -.09), (.40, -.05), (.40, .05), (.36, .09), (.22, .09)], "skin" if i % 2 else "acc", at(1.28, -1.32, .80 + i * .34), 28) for i in range(6)]; [T.lathe([(.23, -.04), (.30, -.04), (.30, .04), (.23, .04)], "ion", at(1.28, -1.32, .97 + i * .34), 28) for i in range(5)]; T.lathe([(.38, 0), (.40, .06), (.26, .24), (0, .28)], "acc", at(1.28, -1.36, 2.66), 28); T.jet((.45, -1.30, .72), (0, -1, -.15), .26); T.vein([(1.1, -1.4, 1.1), (.6, -1.45, 1.35), (0, -1.42, 1.25)], .035)
    T.grille((0, -1.30, 1.12), 1.05, .26, 4, "steel", "trim", nrm=(0, -1, .1)); T.box((0, -1.28, .72), (.12, .10, .40), "ion", b=.02); T.mirror(tower); T.top("H", 0, -.3, 2.7, 1.56)


def kraken(T, sp):
    """磁力錨機：頭足類外套膜、下巴錨爪發射器、背後大纜盤、四條節肢觸手"""
    waist(T, 1.30); B = T.pod([(-1.55, 1.10, .62, .56, .50, 2.3), (-.95, 1.18, 1.42, 1.00, .92, 2.4), (.10, 1.12, 1.70, 1.06, .92, 2.4), (1.10, 1.00, 1.36, .82, .76, 2.3), (1.75, .92, .74, .46, .44, 2.2)], [(.03, .27, [-50, 0, 46]), (.30, .56, [-60, -16, 26, 62]), (.59, .80, [-55, -10, 40]), (.83, .98, [-40, 20])], lambda i, j, k: "acc" if (i, j) == (2, 2) else "trim" if j == 0 or k == "b" else "skin", .26, th=.09)
    for a, v in ((4, .36), (15, .42), (4, .50), (32, .66), (18, .70)): T.mirror(lambda: T.orb(B.p(a, v) + B.n(a, v) * .05, .075, "ion", 14))      # 深海發光點
    T.line(B, [(46, .34), (40, .55), (46, .76)], .045, "ion", .03, .05, mir=True); T.tag(B, 8, .58); T.louver(B, 44, .15, .44, .34, 5)
    T.mirror(lambda: (T.lens((.80, 1.42, 1.62), (.35, 1, .30), .17), T.lens((1.12, 1.18, 1.42), (.6, 1, .2), .10), T.lens((.52, 1.44, 1.80), (.2, 1, .5), .08), T.side("H", 2.8, .8, 1.52, 1.0)))
    # 錨爪發射器
    T.push(at(0, 1.40, .98) @ rx(.04) @ M.Scale(1.22, 4)); T.tube((0, -.3, 0), (0, 1.05, 0), .42, .30, "trim", 28); [T.arc(.42, [(-.02, y - .05), (.06, y - .05), (.06, y + .05), (-.02, y + .05)], m_, rx(-PI / 2), seg=36) for y, m_ in ((.15, "acc"), (.42, "ion"), (.68, "ion"), (.94, "acc"))]; T.rod((0, .6, 0), (0, 1.35, 0), .19, "steel", seg=20); T.lathe([(0, 1.25), (.27, 1.25), (.34, 1.34), (.30, 1.55), (.12, 1.72), (0, 1.74)], "acc", rx(-PI / 2), 28); T.orb((0, 1.70, 0), .12, "ion", 16)
    for i in range(4): T.push(ry(i * PI / 2 + PI / 4)); T.fin([(.24, 1.42, 0), (.66, 1.58, 0), (.80, 2.02, 0), (.46, 2.42, 0)], [.17, .16, .12, .01], [.085, .08, .06, .012], "skin", Z, 9); T.fin([(.60, 1.60, 0), (.69, 1.95, 0), (.46, 2.25, 0)], [.05, .05, .01], [.05, .05, .01], "ion", Z, 7); T.pop()
    T.pop()
    # 纜盤
    T.push(at(0, -1.95, 1.05) @ ry(PI / 2)); T.lathe([(0, -.62), (.52, -.62), (.52, .62), (0, .62)], "frame", seg=32); [T.arc(.60, [(-.10, z - .055), (.0, z - .06), (.055, z), (0, z + .06), (-.10, z + .055)], "copper", seg=36) for z in [-.48 + .12 * i for i in range(9)]]
    for q in (-1, 1): T.arc(.70, [(-.70, q * .64 - .05), (.16, q * .64 - .05), (.20, q * .64), (.16, q * .64 + .05), (-.70, q * .64 + .05)], "skin", seg=48); T.arc(.70, [(-.05, q * .70 - .02), (.04, q * .70 - .02), (.04, q * .70 + .02), (-.05, q * .70 + .02)], "ion", seg=48); T.lathe([(0, 0), (.30, 0), (.30, .08), (.22, .13), (0, .13)], "acc", at(0, 0, q * .68) @ rx(0 if q > 0 else PI), 24); [(T.push(rz(i * PI / 3)), T.box((.46, 0, q * .705), (.26, .10, .05), "trim", b=.012), T.pop()) for i in range(6)]
    T.pop(); T.mirror(lambda: (T.slab([(-1.2, .50), (-2.05, .78), (-2.12, 1.30), (-1.2, 1.62)], .12, "trim", o=(.80, 0, 0), u=Y, v=Z, b=.03), T.pipe([(.42, -1.7, .50), (.95, -.9, .22), (1.15, .3, .16), (.90, 1.2, .30), (.46, 1.70, .72)], .055, "copper", 10, 6)))
    # 觸手
    def tent():
        for P, r, n in (([(.95, -1.15, 1.75), (1.45, -1.75, 2.35), (1.75, -1.90, 3.20), (1.45, -1.55, 3.90), (1.05, -1.05, 3.95)], [.27, .24, .20, .15, .07], 11), ([(1.25, -1.20, .95), (1.95, -1.95, 1.05), (2.45, -2.45, 1.75), (2.55, -2.35, 2.55), (2.25, -1.95, 2.90)], [.25, .22, .18, .14, .06], 11)):
            T.segs(P, r, n, "skin", ion="ion", fill=.78); C = T.path(P, 40); d = (C[40] - C[37]).normalized(); T.fin([C[40], C[40] + d * .20 + V((0, .06, -.10)), C[40] + d * .22 + V((0, .20, -.34))], [.09, .07, .01], [.05, .04, .01], "acc", X, 6)
    T.mirror(tent); T.top("M", 0, -.3, 2.9, 2.12)


def obsid(T, sp):
    """鏡面機：黑曜石切面鏡甲，巨肩晶簇，胸前切割寶石爐心"""
    waist(T, 1.30)
    def cracks(F, ok):                                       # 熔縫：挑幾條稜線嵌發光芯
        E = {}
        for q, n in F:
            for a, b in zip(q, q[1:] + q[:1]): E.setdefault(tuple(sorted((tuple(round(v, 3) for v in a), tuple(round(v, 3) for v in b)))), []).append(n)
        for (a, b), ns in E.items():
            a, b = V(a), V(b); n = sum(ns, V()).normalized()
            if ok((a + b) / 2, (b - a).length): T.strip([a.lerp(b, t) for t in (.03, .3, .7, .97)], [n] * 4, .040, .045, "ion")
    F = T.crystal([(q * x, y, z) for q in (-1, 1) for x, y, z in ((.62, -1.30, .30), (1.18, -1.05, 1.05), (1.72, -.35, 1.75), (1.70, .35, 1.70), (1.30, .95, 1.30), (.70, 1.25, .35), (1.25, .1, .20), (1.10, -.75, 2.55), (1.05, .55, 2.50), (.45, 1.52, 1.45), (.50, -1.45, 1.80), (.36, 1.12, 2.30))], "skin", .06, .030, "frame", .02); cracks(F, lambda m, L: m.y > .55 and m.z > .5 and L > .35)
    T.crystal([(q * x, y, z) for q in (-1, 1) for x, y, z in ((.26, 1.98, 1.28), (.52, 1.62, 1.50), (.44, 1.58, 1.02), (.20, 1.62, 1.86), (.16, 1.60, .74), (.55, 1.25, 1.35))] + [(0, 2.08, 1.36), (0, 1.2, 1.3)], "ion", .03, .045, "dark", .008)
    T.mirror(lambda: ([T.face(p, "acc", .07, 0, .02, 0, .02, (.4, 1, z)) for p, z in (([(.34, 1.86, 1.86), (.80, 1.52, 2.02), (.92, 1.46, 1.58), (.62, 1.72, 1.46)], .3), ([(.62, 1.72, 1.36), (.92, 1.46, 1.30), (.74, 1.50, .72), (.30, 1.80, .82)], -.3))]))
    # 頭
    T.crystal([(q * x, y, z) for q in (-1, 1) for x, y, z in ((.30, .10, 2.40), (.42, .30, 2.85), (.24, .98, 2.72), (.20, .92, 2.42), (.18, .25, 3.22), (.30, -.40, 2.80))] + [(0, 1.18, 2.70), (0, .0, 3.42)], "skin", .035, .022, "frame", .012); T.mirror(lambda: T.face([(.03, 1.20, 2.72), (.36, .74, 2.86), (.38, .72, 2.77), (.04, 1.19, 2.62)], "ion", .05, 0, 0, 0, .008, (.5, 1, 0)))
    def shard(o, d, L, w, m_="skin", ion=True):
        """晶簇：六稜尖柱"""
        o, d = V(o), V(d).normalized(); q = d.to_track_quat("Z", "Y"); ring = lambda k, z, n=5: [o + d * z + q @ V((math.cos(i * 2 * PI / n + .3) * w * k, math.sin(i * 2 * PI / n + .3) * w * k * .75, 0)) for i in range(n)]
        T.crystal(ring(.70, 0) + ring(1.0, L * .26) + ring(.62, L * .66), m_, .03, .010, "frame", .016, 1.0); T.crystal(ring(.50, L * .64) + ring(.46, L * .74), "ion", .01, 0, "ion", .003); T.crystal(ring(.56, L * .72) + [o + d * L + q @ V((w * .15, 0, 0))], m_, .025, .010, "frame", .014, 1.0)
    def sh():
        T.side("H", 2.9, .8, 1.52, 1.25); T.ram((1.25, .1, 1.75), (2.0, .1, 2.05), .14)
        G = T.crystal([(1.55, -1.10, 2.05), (1.62, .95, 2.02), (1.75, -.80, 2.75), (1.85, .62, 2.70), (2.75, -1.05, 2.02), (2.85, .92, 1.98), (2.55, -.55, 2.72), (2.62, .40, 2.62), (3.38, -.55, 2.00), (3.42, .42, 1.98), (2.3, 1.25, 2.12), (2.2, -1.35, 2.18), (2.3, 0, 1.98)], "skin", .065, .030, "frame", .022); cracks(G, lambda m, L: m.z > 2.2 and L > .4 and m.y > -.4)
        for o, d, L, w in (((2.20, -.55, 2.55), (.22, -.30, 1), 1.55, .30), ((2.72, -.30, 2.45), (.55, -.15, 1), 1.10, .24), ((1.72, -.80, 2.50), (-.05, -.42, 1), 1.10, .22), ((2.90, .15, 2.35), (.85, .05, .9), .75, .18)): shard(o, d, L, w)
        shard((.95, -1.15, 1.70), (.20, -.95, .80), 1.35, .30); shard((.55, -1.30, 1.05), (.25, -1, .25), .95, .26); T.jet((.45, -1.38, .62), (0, -1, -.35), .24)
    T.mirror(sh); shard((0, -1.15, 2.20), (0, -.50, 1), 1.75, .32); T.mirror(lambda: T.box((1.44, 1.06, .88), (.05, .05, .40), "team", b=.01))


def zenith(T, sp):
    """軌道砲機：高瘦長腿、盔形頭、背後日冕天線陣與中央導引長矛"""
    waist(T, .92); T.vert(); B = T.pod([(.18, .02, .92, .60, .56, 3.4), (.70, .06, .96, .66, .60, 3.4), (1.30, .12, 1.16, .84, .72, 3.4), (2.05, .08, 1.26, .82, .72, 3.4), (2.45, .0, .80, .50, .48, 2.8)], [(.02, .30, [-50, 8, 50]), (.33, .66, [-55, -14, 26, 62]), (.69, .97, [-50, 4, 46])], lambda i, j, k: "acc" if (i, j, k) == (2, 1, "r") else "trim" if (i == 0 and j != 1) or k == "b" or (i, k) == (1, "t") else "skin", -.12, th=.07); T.line(B, [(43, .38), (47, .62)], .04, "ion", .02, .04, mir=True); T.line(B, [(8, .06), (8, .28)], .035, "ion", .02, .04, mir=True); T.tag(B, 0, .55); T.pop()
    T.push(at(0, 1.06, 1.62) @ rx(-PI / 2 + .10)); T.lathe([(0, 0), (.24, 0), (.28, .04), (.24, .10), (.17, .08), (0, .06)], "frame", seg=28); T.lathe([(.16, .08), (.10, .12), (0, .13)], "ion", seg=24); T.pop()
    # 盔形頭 + 高冠
    T.rod((0, .05, 2.3), (0, .10, 2.85), .17, "frame", seg=18); HD = T.pod([(-.30, 3.02, .20, .24, .20, 2.4), (.05, 3.05, .32, .32, .26, 2.4), (.42, 2.96, .26, .24, .24, 2.3), (.72, 2.84, .09, .10, .14, 2.1)], [(.03, .50, [-20, 34]), (.53, .97, [-10, 30])], lambda i, j, k: "trim" if k == "b" else "skin", .1, th=.045, nu=26, nv=12); T.mirror(lambda: T.line(HD, [(12, .62), (4, .88)], .06, "ion", .03, .035)); T.fin([(0, .42, 3.24), (0, .10, 3.62), (0, -.42, 4.12)], [.13, .11, .012], [.035, .03, .01], "acc", (0, 1, .4), 8, "ion")
    # 天線陣：八瓣相位陣列，面朝前上
    T.push(at(0, -1.25, 2.75) @ rx(-.86)); T.lathe([(0, -.40), (.36, -.40), (.46, -.25), (.46, .06), (.38, .14), (0, .14)], "frame", seg=32); T.lathe([(0, -.46), (.26, -.46), (.30, -.40), (.30, -.34), (0, -.34)], "skin", seg=32); T.arc(.38, [(-.03, -.36), (.03, -.36), (.03, -.30), (-.03, -.30)], "ion", seg=32); [(T.push(rz(i * PI / 4)), T.box((.50, 0, -.10), (.14, .20, .26), "trim", b=.02), T.pop()) for i in range(8)]; T.arc(.42, [(-.03, .10), (.05, .10), (.05, .16), (-.03, .16)], "ion", seg=40); bow = lambda R: .16 * (R - .5) ** 2 + .06
    for i in range(8):
        a = i * PI / 4 + PI / 8; T.push(rz(a)); Rm = 2.0 if i in (1, 2) else 1.85; T.rod((.35, 0, -.05), (1.55, 0, bow(1.55) - .10), .05, "steel", seg=10)
        def pan(x0, x1, w0, w1, m_, h=0): k = 3; T._tile([(x0, -w0), (x1, -w1), (x1 + .10, 0), (x1, w1), (x0, w0)], lambda x, y, z: V((x, y, bow(x) + z + h)), m_, .055, .02, .03, .015, .03, [x0 + (x1 - x0) * j / k for j in range(1, k)], [])
        pan(.56, 1.02, .16, .32, "trim"); pan(1.06, 1.52, .34, .50, "skin"); pan(1.56, Rm, .51, .40, "acc" if i % 2 else "skin")
        for x in (.72, .88): T.box((x, 0, bow(x) + .06), (.05, x * .36, .02), "ion", b=.004, seg=1)
        for x in (1.18, 1.36): [T.box((x, y, bow(x) + .06), (.09, .09, .02), "ion" if (n + (x > 1.2)) % 2 else "dark", b=.008, seg=1) for n, y in enumerate((-.24, -.08, .08, .24))]
        T.rod((Rm + .05, 0, bow(Rm)), (Rm + .32, 0, bow(Rm) + .16), .022, "ion", r1=.008, seg=8); T.pop()
    T.lathe([(.20, .10), (.24, .16), (.15, .55), (.10, .58), (0, .58)], "acc", seg=24); [T.arc(r_, [(-.02, z), (.03, z), (.03, z + .05), (-.02, z + .05)], "ion", seg=28) for r_, z in ((.24, .30), (.20, .50))]; [(T.push(rz(i * 2 * PI / 3)), T.fin([(.16, 0, .40), (.13, 0, 1.0), (.03, 0, 1.75)], [.055, .05, .01], [.03, .025, .008], "skin", Y, 8), T.pop()) for i in range(3)]; T.rod((0, 0, .55), (0, 0, 1.55), .035, "ion", r1=.012, seg=10); T.pop()
    T.slab([(-1.2, 2.3), (-.35, 2.15), (-.45, 1.3), (-1.0, 1.7)], .34, "frame", u=Y, v=Z, b=.05)
    def side():
        T.side("M", 2.8, .8, .95, 1.80, r0=.40); T.pod([(-.55, 2.26, .16, .12, .10, 2.5), (-.10, 2.20, .40, .16, .16, 2.6), (.42, 2.14, .30, .14, .14, 2.5), (.75, 2.05, .10, .06, .06, 2.2)], [(.04, .96, [-20, 40])], "trim", xc=[.98, 1.12, 1.10, 1.0], th=.05, nu=24, nv=10); T.top("M", 1.2, -.2, 3.0, 2.26); T.rod((.7, -.1, 2.0), (1.2, -.2, 2.18), .16, "frame", seg=16)
        T.pod([(-.85, 1.98, .12, .10, .08, 2.3), (-.35, 1.92, .40, .22, .14, 2.5), (.40, 1.86, .36, .20, .14, 2.5), (.98, 1.72, .08, .06, .06, 2.1)], [(.03, .48, [-5, 34, 68]), (.51, .97, [-5, 34, 68])], lambda i, j, k: "acc" if j == 0 else "skin", .12, xc=[1.72, 2.02, 2.02, 1.85], th=.06, nu=26, nv=12); T.jet((.42, -.66, 1.35), (.1, -1, -.45), .19); T.fin([(.55, -.55, .95), (.95, -1.05, .60), (1.15, -1.75, -.35)], [.22, .20, .01], [.045, .04, .01], "skin", (.4, .3, 1), 9, "ion")
    T.mirror(side)


HULL.update({f.__name__: f for f in (mirage, kitsune, ouro, manti, pali, kraken, obsid, zenith)})


# ================= 巨像：先用一般重型的尺寸建模，完成後整組放大 k 倍 =================
# 板件切得更碎、加上欄杆梯子與小窗，放大後才看得出是十幾公尺的東西
V2.update(tiamat=("#8e1220", "#17181c", "#d8a63c", "#ff6a1e"), hyperion=("#8f4a26", "#17151a", "#e9dcc0", "#4fe0ff"))
PAINT.update(daidara=("#c08a22", "#2c2e31", "#8f3420"), **{k: V2[k][:3] for k in ("tiamat", "hyperion")})
STYLE.update(daidara=("block", "tank"), tiamat=("block", "slab"), hyperion=("block", "slab"))
LEG2.update(tiamat=dict(w=1.08, s=1.06, fin=1, foot="talon", knee="spike"), hyperion=dict(w=1.08, s=1.18, fin=1, foot="slab", knee="plate", jet=1))


def authored(sp):
    """遊戲尺寸 → 建模尺寸"""
    k = sp.get("k", 1); return sp if k == 1 else dict(sp, r=sp["r"] / k, h=sp["h"] / k, hip=sp["hip"] / k, slots=[[z, x / k, y / k, d / k] for z, x, y, d in sp["slots"]])


def enlarge(obs, leg, k):
    if k == 1: return
    for o in obs: o.data.transform(M.Scale(k, 4))
    if leg: leg.update(L1=leg["L1"] * k, L2=leg["L2"] * k, k=leg["k"] * k, at=[(x * k, y * k) for x, y in leg["at"]])


def rail(T, pts, h=.24, step=.34, r=.012):
    """維修走道的欄杆"""
    for a, b in zip(pts, pts[1:]):
        a, b = V(a), V(b); n = max(1, round((b - a).length / step)); [T.rod(a.lerp(b, i / n), a.lerp(b, i / n) + V((0, 0, h)), r, "steel", seg=6, bev=.001) for i in range(n + 1)]
        for q in (1, .52): T.rod(a + V((0, 0, h * q)), b + V((0, 0, h * q)), r, "steel", seg=6, bev=.001)


def ladder(T, a, b, w=.17, side=X, step=.11):
    a, b, s = V(a), V(b), V(side) * w / 2; n = max(2, round((b - a).length / step)); [T.rod(a + s * q, b + s * q, .013, "steel", seg=6, bev=.001) for q in (-1, 1)]; [T.rod(a.lerp(b, i / n) - s, a.lerp(b, i / n) + s, .009, "steel", seg=6, bev=.001) for i in range(1, n)]


def daidara(T, sp):
    """ダイダラ：開山機。胸口是熔爐門，肩上是吊臂機房與走道，頭小得像駕駛艙"""
    T.ring(1.70); T.box((0, -.05, .38), (2.0, 1.7, .95), "frame", b=.08); T.mirror(lambda: (T.ram((.95, .85, -.10), (1.35, 1.05, 1.20), .17), T.ram((.95, -.85, -.10), (1.30, -1.0, 1.20), .17), T.hose((.45, .95, -.05), (.62, 1.25, .35), (.6, 1.2, .9), (.7, .95, 1.2), r=.07), T.hose((.25, -.95, 0), (.4, -1.3, .4), (.5, -1.2, .9), (.5, -1.0, 1.2), r=.07)))
    T.armor([(-1.50, .95, 1.22, 2.62, 3.02, 1.20, 1.72, 1.25), (-.25, .72, 1.05, 2.95, 3.42, 1.55, 2.28, 1.60), (.90, .80, 1.12, 2.80, 3.22, 1.45, 2.15, 1.40), (1.42, 1.02, 1.28, 2.42, 2.74, 1.05, 1.62, .95)], "skin", size=.80, th=.10)
    # 熔爐門：厚框、橫向爐條、兩側鉸鏈
    T.push(at(0, 1.40, 1.86)); T.lathe([(.62, -.20), (.98, -.20), (1.04, -.10), (1.04, .16), (.92, .26), (.70, .24), (.62, .12)], "acc", rx(-PI / 2) @ rz(PI / 8), 8, smooth=15); T.lathe([(0, -.05), (.66, -.02), (.50, .04), (0, .07)], "heat", rx(-PI / 2), 32); [T.box((0, .15, z), (2 * math.sqrt(max(.02, .62 ** 2 - z * z)), .11, .085), "dark", b=.018) for z in (-.42, -.21, 0, .21, .42)]; [T.box((x, .20, 0), (.10, .07, 1.0), "frame", b=.015) for x in (-.24, .24)]
    [(T.push(ry(i * PI / 4 + PI / 8)), T.bolt((0, .27, .84), Y, .045, "steel"), T.pop()) for i in range(8)]; T.mirror(lambda: [T.box((1.08, .02, z), (.24, .26, .20), "frame", b=.03) for z in (-.40, .40)]); T.pop()
    # 下顎護甲與腹部警示板
    T.armor([(1.02, .58, .70, 1.02, 1.12, .62, .92, .70), (1.45, .66, .74, .96, 1.04, .46, .70, .52)], "trim", size=.7, th=.07); T.panel([(-.62, 0), (.62, 0), (.50, -.52), (-.50, -.52)][::-1], (0, 1.18, .55), (-1, 0, 0), Z, "hazard", .10, .025, .03)
    # 頭：低矮艦橋
    T.box((0, .25, 3.45), (1.3, 1.35, .30), "frame", b=.06); T.armor([(-.55, 3.50, 3.60, 3.98, 4.16, .42, .58, .38), (.55, 3.50, 3.60, 4.02, 4.20, .46, .64, .40), (1.10, 3.54, 3.62, 3.86, 3.98, .36, .50, .30)], "acc", size=.55, th=.055); cockpit(T, (0, 1.14, 3.76), .74, .10, -.10, 5); T.mast(.30, -.35, 4.16, 1.5); T.mast(-.34, -.42, 4.14, 1.0); T.beacon(.02, -.30, 4.18); T.mirror(lambda: (T.lamp((.60, .86, 3.70), .075), T.lamp((.60, .86, 3.54), .055), T.rod((.52, -.3, 3.85), (.95, -.55, 4.35), .05, "steel", r1=.02, seg=10)))
    # 走道、梯子
    rail(T, [(-1.45, 1.08, 3.10), (-.72, 1.26, 3.02)]); rail(T, [(.72, 1.26, 3.02), (1.45, 1.08, 3.10)]); T.mirror(lambda: (rail(T, [(1.50, 1.0, 3.12), (1.52, -.9, 3.12)]), ladder(T, (1.56, 1.34, 1.30), (1.50, 1.18, 3.05)), T.box((1.02, .1, 3.36), (.62, 1.9, .05), "dark", b=.008)))
    # 背後動力塔：四支煙囪、兩顆油罐、散熱牆
    engine(T, -1.62, .85, 2.95, 1.35, 2, .40, 1.55); T.mirror(lambda: (T.flue((.34, -1.95, 2.85), (.38, -2.35, 4.35), .30), T.tank((1.72, -1.55, .95), (1.72, -1.55, 2.45), .30, "acc"), T.tank((.95, -2.35, .90), (.95, -2.35, 2.0), .22, "hazard"), T.pipe([(1.72, -1.55, 2.5), (1.72, -1.5, 2.85), (1.3, -1.3, 3.05), (.95, -.8, 3.1)], .085, "copper", 10)))
    shoulders(T, sp, 2.10, 1.12, True, "skin", 1.62)
    # 肩頂吊臂：桁架與鋼索
    def crane():
        a, b = V((2.95, -.75, 2.62)), V((3.35, -1.95, 4.35)); [T.rod(a + V((x, y, 0)), b + V((x * .5, y * .5, 0)), .035, "hazard", seg=8) for x in (-.16, .16) for y in (-.14, .14)]
        for i in range(8): t0, t1 = i / 8, (i + 1) / 8; q = 1 if i % 2 else -1; T.rod(a.lerp(b, t0) + V((q * .16 * (1 - t0 * .5), .14 * (1 - t0 * .5), 0)), a.lerp(b, t1) + V((-q * .16 * (1 - t1 * .5), .14 * (1 - t1 * .5), 0)), .018, "hazard", seg=6); T.rod(a.lerp(b, t0) + V((q * .16 * (1 - t0 * .5), -.14 * (1 - t0 * .5), 0)), a.lerp(b, t1) + V((-q * .16 * (1 - t1 * .5), -.14 * (1 - t1 * .5), 0)), .018, "hazard", seg=6)
        T.rod(b - V((.16, 0, 0)), b + V((.16, 0, 0)), .15, "steel", seg=20); T.rod(b, V((3.0, -.35, 2.95)), .012, "rubber", seg=6); T.box((2.95, -.70, 2.58), (.62, .55, .30), "frame", b=.04)
    T.mirror(crane); T.number("01", 2.36, -.35, 2.05, .46); T.mirror(lambda: (T.lamp((1.28, 1.42, 2.62), .11), T.smoke(1.35, .55, 3.36, 4)))


def tiamat(T, sp):
    """ティアマト：四足龍。低頸前探、口中噴焰砲，背上摺翼與棘板，尾刃上揚"""
    waist(T, 1.45); B = T.pod([(-2.15, .95, .70, .55, .50, 2.6), (-1.35, .98, 1.55, .92, .80, 2.8), (-.10, 1.02, 1.95, 1.08, .92, 2.9), (1.05, 1.0, 1.62, .95, .82, 2.8), (1.75, 1.05, .95, .62, .58, 2.5)], [(.02, .20, [-48, 6, 52]), (.22, .42, [-55, -18, 20, 58]), (.44, .66, [-58, -20, 18, 54]), (.68, .97, [-48, -4, 40])], lambda i, j, k: "acc" if (i, j) in ((1, 3), (3, 2)) else "trim" if j == 0 or k == "b" else "skin", .22, th=.10)
    for v0, v1 in ((.23, .41), (.45, .65), (.70, .90)): T.line(B, [(8, v0), (18, (v0 + v1) / 2), (8, v1)], .045, "ion", .02, .05, mir=True)
    T.tag(B, 34, .55); T.louver(B, -8, .30, .44, .34, 6); T.louver(B, -8, .54, .44, .34, 6)
    # 頸與龍首
    N = [(0, 1.55, 1.20), (0, 2.15, 1.62), (0, 2.75, 1.82), (0, 3.25, 1.74)]; T.segs(N, [.74, .64, .56, .52], 6, "skin", ion="ion", flat=1.05); T.mirror(lambda: T.vein([(.45, 1.5, 1.7), (.52, 2.1, 2.02), (.42, 2.8, 2.18), (.34, 3.2, 2.05)], .035))
    HD = T.pod([(3.05, 1.92, .46, .36, .22, 2.6), (3.50, 1.98, .60, .40, .20, 2.6), (4.10, 1.90, .44, .27, .16, 2.5), (4.72, 1.80, .26, .16, .12, 2.4), (4.98, 1.74, .10, .09, .08, 2.2)], [(.03, .36, [-10, 38]), (.39, .68, [-10, 34]), (.71, .97, [-10, 32])], lambda i, j, k: "trim" if k == "b" else "acc" if (i, k) == (1, "t") else "skin", -.12, th=.06, nu=30, nv=14)
    T.pod([(3.15, 1.42, .36, .16, .18, 2.6), (3.70, 1.32, .44, .13, .17, 2.6), (4.35, 1.22, .30, .10, .13, 2.5), (4.74, 1.18, .12, .07, .08, 2.2)], [(.04, .50, [-30]), (.53, .97, [-30])], lambda i, j, k: "trim" if k == "t" else "skin", 0, th=.05, nu=26, nv=10)
    T.tube((0, 3.1, 1.60), (0, 4.05, 1.58), .19, .13, "dark", 24, depth=.5); T.orb((0, 3.72, 1.58), .12, "ion", 18); T.arc(.21, [(-.03, -.05), (.035, -.05), (.035, .05), (-.03, .05)], "ion", at(0, 3.98, 1.58) @ rx(-PI / 2), seg=28)
    T.mirror(lambda: ([T.lathe([(.055, 0), (.045, .06), (.006, .24), (0, .24)], "steel", at(x, y, z) @ rx(PI + .12), 10) for x, y, z in ((.34, 3.95, 1.76), (.30, 4.22, 1.74), (.24, 4.48, 1.71), (.17, 4.74, 1.68))], [T.lathe([(.05, 0), (.04, .05), (.006, .19), (0, .19)], "steel", at(x, y, z) @ rx(-.12), 10) for x, y, z in ((.30, 4.08, 1.32), (.23, 4.36, 1.28), (.15, 4.60, 1.25))],
        T.line(HD, [(24, .30), (12, .46)], .10, "ion", .03, .05), T.drum(.40, .56, 3.30, 1.56, .20),
        T.fin([(.40, 3.25, 2.24), (.72, 2.80, 2.62), (.86, 2.15, 2.78)], [.17, .13, .012], [.075, .06, .012], "acc", (0, .5, 1), 10, "ion"), T.fin([(.55, 3.35, 1.95), (.92, 3.05, 2.05), (1.12, 2.55, 2.02)], [.14, .10, .01], [.055, .045, .01], "trim", (0, .4, 1), 8, "ion")))
    # 背棘
    for y, z, h in ((1.15, 1.92, .50), (-1.05, 2.02, .72), (-1.62, 1.72, .62)): T.fin([(0, y, z), (0, y - .20, z + h * .6), (0, y - .55, z + h)], [.30, .22, .012], [.075, .055, .012], "acc", (0, 1, .25), 8, "ion")
    # 摺翼：每側三片長刃，外加翼根液壓
    def wing():
        T.rod((.95, -.75, 1.75), (1.62, -1.05, 2.30), .24, "frame", seg=24, bev=.03); T.lathe([(0, -.14), (.36, -.14), (.42, -.08), (.42, .08), (.36, .14), (0, .14)], "acc", at(1.66, -1.06, 2.34) @ ry(PI / 2 - .3), 28); T.ram((1.0, -1.25, 1.40), (1.62, -1.45, 2.15), .09)
        for i, (dx, dy, dz, c) in enumerate(((.55, -1.15, 2.35, .42), (1.00, -1.55, 1.75, .38), (1.30, -1.75, 1.05, .32))): p = V((1.70, -1.10, 2.36)); q = p + V((dx, dy, dz)); m_ = p.lerp(q, .45) + V((.22, .28, .06)); T.fin([p, m_, q], [c * .62, c, .02], [.075, .06, .012], "skin" if i != 1 else "trim", (.10, 1, .45), 12, "ion", ew=.05)
    T.mirror(wing)
    # 尾
    P = [(0, -2.05, .95), (0, -2.75, .80), (0, -3.40, 1.05), (0, -3.80, 1.70), (0, -3.85, 2.45)]; T.segs(P, [.50, .42, .34, .27, .20], 10, "skin", ion="ion", flat=1.08); T.fin([(0, -3.84, 2.40), (0, -3.98, 2.95), (0, -3.60, 3.75)], [.34, .30, .015], [.07, .055, .012], "acc", (0, 1, .2), 10, "ion"); T.mirror(lambda: T.fin([(.10, -3.84, 2.42), (.42, -3.95, 2.75), (.60, -3.80, 3.20)], [.16, .13, .01], [.05, .04, .01], "trim", (0, 1, .2), 8, "ion"))
    T.mirror(lambda: (T.side("H", 3.4, .9, 1.72, 1.02, r0=.52), T.jet((.62, -2.02, 1.20), (.2, -1, -.05), .26), T.lens((.62, 1.86, 1.10), (.4, 1, 0), .12))); T.top("H", 0, -.6, 3.4, 2.02); ladder(T, (1.30, 1.42, .50), (1.18, 1.30, 1.55))


def hyperion(T, sp):
    """ヒュペリオン：日輪巨神。胸口恆星爐心，背後十六芒日輪，盔形頭"""
    waist(T, 1.22); T.vert(); B = T.pod([(.16, .0, 1.12, .78, .74, 3.4), (.72, .04, 1.22, .86, .78, 3.4), (1.30, .10, 1.55, 1.05, .92, 3.4), (2.10, .10, 1.95, 1.20, 1.02, 3.3), (2.75, .02, 1.60, .92, .84, 3.0), (3.10, -.02, .95, .56, .54, 2.6)], [(.02, .22, [-52, 6, 48]), (.24, .44, [-55, -14, 24, 60]), (.46, .74, [-55, -18, 22, 58]), (.76, .97, [-48, 0, 44])], lambda i, j, k: "acc" if (i, j) in ((3, 2), (1, 3)) else "trim" if i == 0 or k == "b" else "skin", -.14, th=.09)
    T.line(B, [(38, .26), (44, .42)], .045, "ion", .02, .05, mir=True); T.line(B, [(20, .50), (30, .70)], .045, "ion", .02, .05, mir=True); T.tag(B, 4, .60); T.louver(B, 60, .11, .30, .26, 5); T.pop()
    # 恆星爐心
    T.push(at(0, 1.22, 2.02) @ rx(-PI / 2 + .06)); T.lathe([(0, 0), (.80, 0), (.86, .06), (.76, .12), (.30, .03), (0, .03)], "dark", seg=48); T.arc(.74, [(-.12, .04), (.12, .04), (.14, .14), (.08, .25), (-.08, .25), (-.14, .14)], "acc", seg=64); T.arc(.56, [(-.03, .06), (.03, .06), (.03, .16), (-.03, .16)], "ion", seg=56); T.orb((0, 0, .16), .30, "ion", 28)
    for i in range(8): T.push(rz(i * PI / 4)); T.fin([(.34, 0, .20), (.50, 0, .24), (.66, 0, .22)], [.07, .05, .015], [.03, .025, .01], "steel", Y, 5); T.box((.76, 0, .27), (.12, .07, .04), "ion", b=.006, seg=1); T.pop()
    T.pop()
    # 日輪
    T.push(at(0, -1.72, 3.05) @ rx(PI / 2)); R = 1.95; T.arc(R, [(-.16, -.12), (.10, -.12), (.18, 0), (.10, .12), (-.16, .12)], "trim", seg=96); T.arc(R - .20, [(-.035, -.06), (.03, -.06), (.03, .06), (-.035, .06)], "ion", seg=96); T.arc(1.35, [(-.06, -.05), (.06, -.05), (.06, .05), (-.06, .05)], "acc", seg=72)
    for i in range(16):
        a = i * PI / 8 + PI / 16; T.push(rz(a)); big = i % 2 == 0; T.slab([(R - .10, -.27), (R + .22, -.31), (R + .30, 0), (R + .22, .31), (R - .10, .27)], .34, "acc" if big else "skin", o=(0, 0, 0), u=X, v=Y, b=.035); T.box((R + .05, 0, -.185), (.16, .30, .03), "ion", b=.006, seg=1); L = 1.10 if big else .66; T.fin([(R + .28, 0, 0), (R + .28 + L * .5, 0, 0), (R + .28 + L, 0, 0)], [.18, .13, .010], [.06, .045, .010], "skin" if big else "acc", Y, 8, "ion", ew=.035)
        if big: T.rod((1.36, 0, 0), (R - .14, 0, 0), .035, "steel", seg=10)
        T.pop()
    T.pop(); T.mirror(lambda: (T.rod((.55, -.85, 2.50), (.85, -1.62, 2.55), .11, "frame", seg=18), T.rod((.45, -.80, 1.60), (.62, -1.62, 1.92), .09, "frame", seg=16), T.jet((.55, -.98, 1.35), (.12, -1, -.35), .28), T.vein([(.4, -.9, 2.1), (.75, -1.3, 2.2), (1.15, -1.66, 2.45)], .035))); T.grille((0, -1.02, 2.05), .72, .40, 6, "steel", "trim", nrm=(0, -1, .05))
    # 頭：盔、面甲、高冠
    T.rod((0, .02, 3.0), (0, .06, 3.45), .24, "frame", seg=22); HD = T.pod([(-.36, 3.72, .24, .28, .26, 2.5), (.04, 3.76, .39, .39, .32, 2.5), (.46, 3.66, .33, .30, .30, 2.4), (.80, 3.50, .13, .14, .18, 2.2)], [(.03, .50, [-20, 34]), (.53, .97, [-10, 30])], lambda i, j, k: "trim" if k == "b" else "acc" if (i, k) == (1, "t") else "skin", .1, th=.05, nu=28, nv=12); T.mirror(lambda: (T.line(HD, [(14, .60), (4, .88)], .075, "ion", .03, .04), T.fin([(.36, .10, 3.80), (.56, -.10, 4.18), (.50, -.45, 4.62)], [.15, .12, .01], [.04, .035, .01], "acc", (0, 1, .3), 8, "ion"))); T.fin([(0, .46, 4.00), (0, .10, 4.42), (0, -.50, 4.92)], [.17, .15, .012], [.045, .04, .01], "acc", (0, 1, .4), 9, "ion")
    # 肩：三層疊甲
    def side():
        T.side("H", 3.6, 1.0, 1.72, 2.10, r0=.54)
        for i, (z, x, w, m_) in enumerate(((3.02, 2.42, .74, "skin"), (2.70, 2.86, .62, "acc"), (2.36, 3.20, .50, "trim"))): T.pod([(-1.02 + i * .10, z - .12, w * .42, .16, .10, 2.6), (-.40, z, w, .27, .15, 2.7), (.45, z - .02, w * .96, .25, .15, 2.7), (1.05 - i * .10, z - .16, w * .38, .13, .09, 2.4)], [(.03, .48, [-4, 34, 66]), (.51, .97, [-4, 34, 66])], m_, .12, xc=[x - .10, x, x, x - .08], th=.075, nu=28, nv=12)
        T.ram((1.5, -.35, 2.05), (2.35, -.30, 2.62), .11); T.ram((1.5, .35, 2.05), (2.35, .30, 2.62), .11); T.top("M", 1.4, -.2, 3.93, 3.02); T.fin([(2.70, -.70, 2.95), (3.10, -1.10, 3.45), (3.25, -1.70, 4.25)], [.26, .22, .012], [.055, .045, .01], "skin", (0, 1, .4), 9, "ion")
    T.mirror(side); ladder(T, (.98, 1.02, .30), (1.12, 1.16, 1.25))


HULL.update({f.__name__: f for f in (daidara, tiamat, hyperion)})


def turn(dirp, i, sp, res, samples):
    """看造型用：前、背、側、仰角各一張"""
    sc = bpy.context.scene; shot(dirp / f"{i}_0.png", sp, res, samples); co = sc.camera; h = sp["h"]; sc.camera.data.lens = 78; c = V((0, 0, h * .52)); d = co.location.length * 1.02
    for n, e in ((1, (-.62, -.80, .28)), (2, (.05, 1, .04)), (3, (1, .02, .05))): co.location = c + V(e).normalized() * d; co.rotation_euler = (c - co.location).to_track_quat("-Z", "Y").to_euler(); sc.render.filepath = str(dirp / f"{i}_{n}.png"); bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; mode = a[0]; out = pathlib.Path(a[1]) if mode in ("preview", "turn") else ROOT / "tools/src/thumb"; out.mkdir(parents=True, exist_ok=True); ids = a[2:] if mode in ("preview", "turn") else a[1:]      # mode=thumb 只重拍縮圖
    for i in ids or HULL:
        try:
            reset(); MATS.clear(); sp = dict(SPEC[i], id=i); (paints2(i) if i in V2 else paints(*PAINT[i])); T = (Neo if i in V2 else Mech)("torso"); T.id = i; T.seed = sum(map(ord, i)); au = authored(sp); HULL[i](T, au); L, leg = (legs2 if i in V2 else legs)(au); parts = (T, *L); obs = [p.finish() for p in parts]; enlarge(obs, leg, sp.get("k", 1))
            if i in V2: bpy.data.materials["ion"].name = "ion_" + i
            if mode == "bake":
                unwrap(obs); bake(obs, i, 2048, 16, dict(skin=0, legskin=0, trim=1, legtrim=1, acc=2)); export(obs, i)
                mods = [o.modifiers.new("lo", "DECIMATE") for o in obs]
                for q in mods: q.ratio = .22 if i in V2 else .30
                export(obs, i + "_lo"); [o.modifiers.clear() for o in obs]
                n = -1 if leg["kind"] == "biped" else 1 if leg["kind"] == "bird" else 0; rest = RIG[leg["kind"]][3]; f = ROOT / "tools/src/rig.json"; J = json.loads(f.read_text()) if f.exists() else {}
                J[i] = dict(leg=dict(L1=leg["L1"], L2=leg["L2"], bend=n, at=[[x, -y] for x, y in leg["at"]], rest=[[x * rest, -y * rest] for x, y in leg["at"]]), pal=[list(rgb(c)[:3]) for c in PAINT[i]], hex=PAINT[i]); f.write_text(json.dumps(J))
            if mode == "turn": pose(parts, leg, sp); turn(out, i, sp, (520, 480), 10); print("EXPORT-DONE", i, *(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs), flush=True); continue
            pose(parts, leg, sp); shot(out / f"{i}.png", sp, (520, 420) if mode == "preview" else (560, 420), 14 if mode == "preview" else 40); print("EXPORT-DONE", i, sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons), flush=True)
        except Exception as e:
            import traceback; traceback.print_exc(); print("EXPORT-FAIL", i, repr(e), flush=True)
