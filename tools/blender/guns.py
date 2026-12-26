"""武器產生器：48 把，一把一個函式。尺寸依輕中重遞增，樞紐在尾端中段（原點），砲口朝 +Y。
用法（一律經 run.sh 排隊）：run.sh guns.py preview DIR id…   只出預覽圖
                          run.sh guns.py bake id…          烘焙 + 匯出 + 縮圖 + tools/src/gunrig/id.json"""
import sys, pathlib, json
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from kit import *
import bpy_extras

SPEC = json.loads((ROOT / "tools/src/spec.json").read_text())["guns"]
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
rx, ry, rz = (lambda a: M.Rotation(a, 4, "X")), (lambda a: M.Rotation(a, 4, "Y")), (lambda a: M.Rotation(a, 4, "Z"))
at = lambda x, y, z: M.Translation((x, y, z))
ring = lambda n, r, a0=0: [(math.cos(a0 + 2 * PI * i / n) * r, math.sin(a0 + 2 * PI * i / n) * r) for i in range(n)]
K = {"L": .62, "M": .84, "H": 1.15}


def paints(a, b, acc, col, gloss=.40, wear=.85, rust=.30):
    """a 主色 b 副色 acc 點綴色；col 是發光色（遊戲端依 WEAPONS[id].col 上色）"""
    material("skin", a, rough=gloss, wear=wear, rust=rust, dust=.14, bevel=.02); material("trim", b, rough=gloss + .06, wear=wear, rust=rust, dust=.16, bevel=.02); material("acc", acc, rough=gloss - .02, wear=wear * 1.2, rust=rust * .8, dust=.12, bevel=.02)
    material("frame", "#24272b", rough=.46, metal=.55, wear=.6, rust=.18, dust=.14, bevel=.02); material("dark", "#121316", kind="metal", rough=.48, metal=.6, rust=.14, dust=.1); material("steel", "#a5a39e", kind="metal", rough=.24, metal=1, rust=.10, dust=.06); material("gun", "#4b4d50", kind="metal", rough=.34, metal=1, rust=.16, dust=.08)
    material("rubber", "#0f0f10", kind="rubber", rough=.86, rust=0, dust=.3); material("hazard", "#d09212", rough=.45, wear=1.0, rust=.25, dust=.15); material("mark", "#dcd8ca", rough=.6, wear=.9, rust=.1, dust=.1); material("copper", "#b06a3c", kind="metal", rough=.28, metal=1, rust=.15, dust=.06); material("brass", "#b8903c", kind="metal", rough=.28, metal=1, rust=.12, dust=.06); material("ceramic", "#8d8a7e", rough=.5, wear=.5, rust=.10, dust=.12)
    plain("bolt", "#6f6a62", rough=.42, metal=1); plain("team", "#2f6bff", rough=.45); plain("glow", "#" + "".join(f"{int(255 * min(1, c) + .5):02x}" for c in col), emit=1.6); plain("glass", "#0b1214", rough=.08, metal=.2); plain("heat", "#ff5a1e", emit=2.5)


class Gun(Part):
    seed, k = 1, 1

    def __init__(s, name): super().__init__(name); s.muz, s.subs, s.off, s.dressed, s.tr = [], [], (0, 0, 0), False, 0

    def sub(s, name, off): p = Gun(name); p.k, p.off = s.k, off; s.subs.append(p); return p

    def armor(s, secs, mat="skin", size=1.25, th=.075, gap=.030, core="frame", seed=None, detail=1.0, b=.03):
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
        if min(LU, LV) < .06 or LU * LV < .008: return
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
            if min(lu, lv) < .04: continue
            h = th * rnd.choice((.8, 1, 1, 1.25)); c = min(h * .36, .014, min(lu, lv) * .2)
            s.tile(P, n, u0 + gu, v0 + gv, u1 - gu, v1 - gv, LU, LV, -.004, h, c, mat)
            if min(lu, lv) < .30 * s.k or rnd.random() > .72 * detail:
                if min(lu, lv) > .13 and rnd.random() < .7:
                    e = .030 / LV if lu > lv else .030 / LU; m_ = max(3, int(max(lu, lv) / .085))
                    for i_ in range(m_): t = (i_ + .5) / m_; s.lathe([(.0075, 0), (.0075, .004), (.004, .006)], "bolt", M.Translation((P(u0 + (u1 - u0) * t, v0 + gv + e) if lu > lv else P(u0 + gu + e, v0 + (v1 - v0) * t)) + n * h) @ n.to_track_quat("Z", "Y").to_matrix().to_4x4(), 5)
                continue
            k = rnd.random(); mu, mv = .085 / LU, .085 / LV; U, W = (P(u1, v0) - P(u0, v0)).normalized(), (P(u0, v1) - P(u0, v0)).normalized(); C = P((u0 + u1) / 2, (v0 + v1) / 2) + n * h
            if k < .34:      # 次級檢修板
                a, b_ = rnd.uniform(.45, .7), rnd.uniform(.4, .7); w, z = (u1 - u0) * a / 2, (v1 - v0) * b_ / 2; uc, vc = (u0 + u1) / 2, (v0 + v1) / 2
                s.tile(P, n, uc - w, vc - z, uc + w, vc + z, LU, LV, h - .01, h + .018, .008, mat); [s.bolt(P(uc + a_ * (w - .04 / LU), vc + b2 * (z - .04 / LV)) + n * (h + .018), n, .012, "steel") for a_ in (-1, 1) for b2 in (-1, 1)]
            elif k < .48 and min(lu, lv) > .34 * s.k: s.vent(C + n * .012, min(.6, lu * .55), min(.3, lv * .5), 5, n, W if abs(W.z) >= abs(U.z) else U)
            elif k < .80: [s.bolt(P(u, v) + n * h, n, .016, "steel") for u in (u0 + mu * .8, u1 - mu * .8) for v in (v0 + mv * .8, v1 - mv * .8)]
            elif k < .90: d = U if lu > lv else W; s.rod(C - d * .12 + n * .05, C + d * .12 + n * .05, .016, "steel", seg=8); [s.rod(C + d * q_ * .12, C + d * q_ * .12 + n * .055, .016, "steel", seg=8) for q_ in (-1, 1)]
            else: s.lathe([(0, 0), (.055, 0), (.055, .016), (.036, .024), (0, .03)], "steel", M.Translation(C) @ n.to_track_quat("Z", "Y").to_matrix().to_4x4(), 16)

    def tile(s, P, n, u0, v0, u1, v1, LU, LV, z0, z1, c, mat):
        bm = bmesh.new(); r = []; cu, cv = c / LU, c / LV
        for e, a, b in ((z0, 0, 0), (z1 - c, 0, 0), (z1, cu, cv)): r.append([bm.verts.new(P(u, v) + n * e) for u, v in ((u0 + a, v0 + b), (u1 - a, v0 + b), (u1 - a, v1 - b), (u0 + a, v1 - b))])
        for a_, b_ in zip(r, r[1:]):
            for k in range(4): bm.faces.new((a_[k], a_[(k + 1) % 4], b_[(k + 1) % 4], b_[k]))
        t = bm.faces.new(r[2]); bm.normal_update()
        if t.normal.dot(n) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        es = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > .4]; bmesh.ops.bevel(bm, geom=es, offset=min(.004, c * .3), segments=1, affect="EDGES", clamp_overlap=True); s.add(bm, mat, 25)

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

    def coil(s, a, b, r, n=6, core=.55):
        """線圈：銅環疊在絕緣芯上"""
        a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length; s.rod(a, b, r * core, "rubber", seg=20); q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
        for i in range(n):
            t = L * (i + .5) / n; s.lathe([(r * core, -.035), (r * .92, -.045), (r, -.02), (r, .02), (r * .92, .045), (r * core, .035)], "copper", M.Translation(a + d * t) @ q, 28)

    def hose(s, *p, r=.028): s.pipe(p, r, "rubber")

    def drum(s, x0, x1, y, z, r, cap=True):
        """關節鼓：外環、內盤、螺栓圈"""
        s.rod((x0, y, z), (x1, y, z), r, "frame", seg=32, bev=.03); q = 1 if x1 > x0 else -1
        if cap: s.lathe([(r * .55, 0), (r * .80, 0), (r * .84, .02), (r * .84, .05), (r * .55, .06), (r * .5, .03), (0, .03)], "steel", at(x1 - .005 * q, y, z) @ ry(PI / 2 * q), 32); s.bolts((x1 + .055 * q, y, z), (q, 0, 0), r * .69, 10, r * .07, "steel")

    def ram(s, a, b, r, t=.55):
        """油壓缸：缸筒、亮面活塞桿、兩端耳環"""
        a, b = V(a), V(b); m = a.lerp(b, t); d = (b - a).normalized(); s.rod(a, m, r, "frame", seg=20, bev=.02); s.rod(m - d * r * .8, m, r * 1.14, "trim", seg=20, bev=.01); s.rod(m, b, r * .56, "steel", seg=18); s.rod(a - V(X) * r * 1.3, a + V(X) * r * 1.3, r * .8, "steel", seg=16); s.rod(b - V(X) * r * 1.3, b + V(X) * r * 1.3, r * .8, "frame", seg=16)
        p = V((0, -r * 1.25, 0)); s.rod(a + d * r + p, m - d * r + p, r * .16, "copper", seg=8)

    # ---------- 武器專用組件 ----------
    def recv(s, y0, y1, w, zb, zt, mat="skin", fr=.90, rr=.90, ch=.20, size=.80, x=0, taper=1, detail=1.0, nose=.12):
        """機匣／護罩：八角截面、前後收口、隔縫掛甲"""
        h, L, m = zt - zb, y1 - y0, (zt + zb) / 2; c = h * ch
        def sec(y, f, g=1): a = h / 2 * f; return (y, m - a, m - a + c * f, m + a - c * f, m + a, w * g * .78, w * g, w * g * .78)
        s.push(at(x, 0, 0)); s.armor([sec(y0, rr, rr), sec(y0 + L * .07, 1), sec(y1 - L * nose, taper, taper), sec(y1, fr * taper, fr * taper)], mat, size=size * s.k, th=.050 * s.k, gap=.018 * s.k, b=.012, detail=detail); s.pop()
        if not s.dressed and x == 0: s.dressed = True; s.dress(w, zb, zt, y0, y1)

    def dress(s, w, zb, zt, y0, y1):
        """機匣共用的實用細節：側面導管與管夾、頂部導軌、尾端接頭與提把"""
        k = s.k; L = y1 - y0; rnd = random.Random(s.seed); z = zb + (zt - zb) * .20
        def side():
            for i, m in enumerate(("copper", "rubber")): s.rod((w + .045 * k + .02, y0 + L * .10, z - i * .065 * k), (w + .045 * k + .02, y1 - L * .14, z - i * .065 * k), .022 * k, m, seg=8, bev=.002)
            for i in range(4): s.box((w + .055 * k, y0 + L * (.14 + i * .21), z - .03 * k), (.09 * k, .05 * k, .17 * k), "gun", b=.008); s.bolt((w + .10 * k, y0 + L * (.14 + i * .21), z - .03 * k), X, .013, "steel")
            y, zj = y1 - L * .16, zb + (zt - zb) * .74; s.box((w + .06 * k, y, zj), (.10 * k, .20 * k, .16 * k), "frame", b=.014); [s.rod((w + .10 * k, y - .05 * k + i * .10 * k, zj), (w + .15 * k, y - .05 * k + i * .10 * k, zj), .030 * k, "copper" if i else "steel", seg=10, bev=.003) for i in range(2)]
        s.mirror(side); x = w * .50
        s.box((x, y0 + L * .45, zt + .055 * k), (.09 * k, L * .62, .05 * k), "frame", b=.006); n = int(L * .62 / (.085 * k)); [s.box((x, y0 + L * .14 + (i + .5) * L * .62 / n, zt + .088 * k), (.10 * k, .045 * k, .03 * k), "gun", b=.004, seg=1) for i in range(n)]
        for i in range(3): s.rod(((i - 1) * w * .5, y0 - .01, zb + (zt - zb) * .72), ((i - 1) * w * .5, y0 - .11 * k, zb + (zt - zb) * .72), .070 * k, "gun" if i != 1 else "copper", seg=14, bev=.01); s.rod(((i - 1) * w * .5, y0 - .10 * k, zb + (zt - zb) * .72), ((i - 1) * w * .5, y0 - .14 * k, zb + (zt - zb) * .72), .045 * k, "rubber", seg=10)

    def plate(s, x, pts, mat="skin", th=.07, inner="trim"):
        """側護板：底板、內嵌板、鉚釘、加強肋"""
        c = [sum(p[i] for p in pts) / len(pts) for i in (0, 1)]; sc = lambda f: [(c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f) for p in pts]
        s.slab(pts, th, "frame", o=(x - th * .3, 0, 0), b=.012); s.slab(sc(.95), th, mat, o=(x + th * .22, 0, 0), b=.010); s.slab(sc(.60), .035 * s.k, inner, o=(x + th * .72 + .01, 0, 0), b=.007)
        for q in sc(.86): s.bolt((x + th * .72, *q), X, .020 * s.k + .004, "steel")
        for q in sc(.52): s.bolt((x + th * .72 + .01 + .0175 * s.k, *q), X, .013 * s.k + .003, "steel")
        y0, y1 = min(p[0] for p in pts), max(p[0] for p in pts); h = max(p[1] for p in pts) - min(p[1] for p in pts)
        for t in (-.40, .40): s.box((x + th * .72, c[0] + (y1 - y0) * t, c[1]), (.03 * s.k + .01, .05 * s.k, h * .42), "gun", b=.006)

    def ball(s, c, r, mat="glow", seg=28): s.lathe([(math.sin(PI * i / 14) * r, -math.cos(PI * i / 14) * r) for i in range(15)], mat, at(*c), seg, smooth=60)

    def helix(s, y0, y1, r0, r1, turns, a0, w, th, mat, n=30):
        """錐形螺旋葉片：連續掃掠，截面沿徑向"""
        bm = bmesh.new(); R_ = []
        for i in range(n + 1):
            t = i / n; a = a0 + turns * 2 * PI * t; r = r0 + (r1 - r0) * t ** .85; y = y0 + (y1 - y0) * t; f = 1 - .55 * t; q = V((math.cos(a), 0, math.sin(a))); R_.append([bm.verts.new(q * (r - w * f * .5 * u) + V((0, y + v * th * f, 0))) for u, v in ((2.0, -.7), (0, -.5), (-.25, 0), (0, .5), (2.0, .7))])
        for a, b in zip(R_, R_[1:]):
            for k in range(5): bm.faces.new((a[k], a[(k + 1) % 5], b[(k + 1) % 5], b[k]))
        bm.faces.new(R_[0]); bm.faces.new(R_[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s.add(bm, mat, 40)

    def trun(s, w, r=None, z=0, y=0):
        """耳軸：左右大軸承鼓 + 下方托架，機甲的掛臂從這裡接"""
        r = r or .33 * s.k; s.tr = r; s.mirror(lambda: (s.drum(w * .5, w + .13 * s.k, y, z, r), s.slab([(y - r * 1.15, z - r * .9), (y + r * 1.15, z - r * .9), (y + r * .8, z + r * .55), (y - r * .8, z + r * .55)], .07 * s.k, "trim", o=(w + .015 * s.k, 0, 0), b=.014), s.lathe([(r * 1.0, 0), (r * 1.1, .008), (r * 1.1, .03 * s.k), (r, .04 * s.k)], "team", at(w + .05 * s.k, y, z) @ ry(PI / 2), 28)))

    def bore(s, x, z, y0, y1, r, brake="box", sleeve=.34, mat="gun", muz=True):
        """砲管：駐退套筒、臺階、管身、制退器。r 是管身外半徑"""
        L = y1 - y0; e = y0 + L * sleeve; P = lambda y: (x, y, z); s.rod(P(y0 - .06), P(e), r * 1.62, "frame", seg=24, bev=r * .2)
        for t in (.12, .55, .92): s.rod(P(y0 + (e - y0) * t), P(y0 + (e - y0) * t + r * .45), r * 1.82, "steel", seg=24, bev=r * .1)
        s.rod(P(e - .02), P(e + r * .9), r * 1.36, "steel", seg=24, bev=r * .15); s.rod(P(e), P(y1 - r * 1.5), r * 1.06, mat, r1=r * .98, seg=24, bev=.004)
        if brake == "box":
            b0 = y1 - r * 5.2; s.tube(P(b0), P(y1), r * 1.25, r * .78, "dark", 20, depth=r * 3)
            for i in range(4): s.box(P(b0 + r * (.45 + i * 1.32)), (r * 3.5, r * .62, r * 2.7), "gun", b=r * .16)
            s.mirror(lambda: s.box((x + r * 1.62, b0 + r * 2.45, z), (r * .3, r * 4.6, r * 1.1), "frame", b=r * .08)) if abs(x) < 1e-4 else [s.box((x + q * r * 1.62, b0 + r * 2.45, z), (r * .3, r * 4.6, r * 1.1), "frame", b=r * .08) for q in (-1, 1)]
        elif brake == "round":
            b0 = y1 - r * 4.4; s.tube(P(b0), P(y1), r * 1.62, r * .80, "dark", 24, depth=r * 3)
            for y in (0, 3.75): s.rod(P(b0 + r * y), P(b0 + r * (y + .5)), r * 1.8, "steel", seg=24, bev=r * .1) if y == 0 else s.tube(P(b0 + r * y), P(y1 + r * .02), r * 1.8, r * .84, "steel", 24, depth=r)
            for i in range(3):
                for a in range(8): q = a * PI / 4 + (i % 2) * PI / 8; c = V((math.cos(q), 0, math.sin(q))); p = V(P(b0 + r * (1.1 + i * 1.0))); s.rod(p + c * r * 1.5, p + c * r * 1.645, r * .30, "rubber", seg=8, bev=.002)
        elif brake == "plain": s.tube(P(y1 - r * 2.6), P(y1), r * 1.3, r * .80, "dark", 24, depth=r * 2.2); s.rod(P(y1 - r * 2.7), P(y1 - r * 2.2), r * 1.45, "steel", seg=24, bev=r * .1)
        elif brake == "flare": s.lathe([(0, 0), (r * 1.1, 0), (r * 1.2, r * .6), (r * 1.95, r * 2.6), (r * 1.95, r * 2.9), (r * 1.75, r * 2.9), (r * .85, r * .9), (0, r * .9)], "dark", at(x, y1 - r * 2.9, z) @ rx(-PI / 2), 24)
        if muz: s.muz.append((x, y1, z))

    def tray(s, y0, y1, w, z, h):
        """砲管下方托架，帶減重孔與導軌"""
        s.box((0, (y0 + y1) / 2, z), (w * 2, y1 - y0, h), "frame", b=.02 * s.k, tx=.86); s.mirror(lambda: (s.rod((w * 1.02, y0 + .05, z + h * .1), (w * 1.02, y1 - .06, z + h * .1), h * .20, "steel", seg=12), [s.box((w * .97, y0 + (y1 - y0) * (i + .5) / 4, z - h * .12), (.03, (y1 - y0) * .13, h * .34), "rubber", b=.006) for i in range(4)]))

    def recoil(s, x, z, y0, y1, r):
        """制退復進筒，左右成對"""
        def f(): s.rod((x, y0, z), (x, y0 + (y1 - y0) * .62, z), r, "trim", seg=18, bev=r * .3); s.rod((x, y0 + (y1 - y0) * .58, z), (x, y0 + (y1 - y0) * .64, z), r * 1.2, "steel", seg=18, bev=.006); s.rod((x, y0 + (y1 - y0) * .6, z), (x, y1, z), r * .55, "steel", seg=14); s.rod((x, y1 - r, z), (x, y1 + r * .3, z), r * .95, "frame", seg=16, bev=.006); s.rod((x, y0 - r * .5, z), (x, y0 + r * .2, z), r * .55, "copper", seg=10, bev=.004)
        s.mirror(f) if x else f()

    def magdrum(s, c, r, w, axis="x", mat="trim"):
        """鼓形彈匣：分段外殼、加強筋、中央蓋"""
        s.push(at(*c) @ (ry(PI / 2) if axis == "x" else rx(-PI / 2) if axis == "y" else M.Identity(4))); s.lathe([(0, -w / 2), (r * .82, -w / 2), (r, -w / 2 + r * .14), (r, w / 2 - r * .14), (r * .82, w / 2), (0, w / 2)], mat, seg=16, smooth=20)
        for q in (-1, 1): s.lathe([(r * .30, 0), (r * .62, 0), (r * .62, .025 * s.k), (r * .30, .045 * s.k), (0, .045 * s.k)], "steel", at(0, 0, q * w / 2) @ (rx(0) if q > 0 else rx(PI)), 24); s.bolts((0, 0, q * (w / 2 + .01)), (0, 0, q), r * .73, 8, .018, "steel")
        for a in range(8): s.push(rz(a * PI / 4 + PI / 16)); s.box((r * 1.0, 0, 0), (r * .10, r * .22, w * .82), "frame", b=.01); s.pop()
        for t in (-.28, .28): s.lathe([(r * .99, -.02 * s.k), (r * 1.05, -.016 * s.k), (r * 1.05, .016 * s.k), (r * .99, .02 * s.k)], "steel", at(0, 0, w * t), 32)
        s.pop()

    def belt(s, pts, n, r, L, axis=Y):
        """供彈鏈：沿曲線排列的彈藥與鏈節，彈軸朝 +Y"""
        P = [V(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
        for i in range(n):
            u = i / (n - 1) * (len(P) - 3.0001); j = int(u); t = u - j; a, b, c, d = P[j:j + 4]; p = .5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); s.rod(p - V((0, L * .5, 0)), p + V((0, L * .22, 0)), r, "brass", seg=10, bev=r * .2); s.rod(p + V((0, L * .2, 0)), p + V((0, L * .5, 0)), r * .8, "copper", r1=r * .25, seg=10, bev=.002); s.box(p, (r * 2.1, L * .16, r * 2.1), "gun", b=.005)

    def sight(s, x, y, z, k=1.0):
        """測距瞄具盒"""
        k *= s.k; s.box((x, y, z + .13 * k), (.26 * k, .56 * k, .24 * k), "trim", b=.03 * k); s.box((x, y - .05 * k, z + .02 * k), (.18 * k, .40 * k, .08 * k), "frame", b=.01); s.tube((x, y + .22 * k, z + .13 * k), (x, y + .36 * k, z + .13 * k), .10 * k, .075 * k, "dark", 16, depth=.05 * k); s.rod((x, y + .30 * k, z + .13 * k), (x, y + .32 * k, z + .13 * k), .074 * k, "heat", seg=14, bev=.002); s.box((x, y + .30 * k, z + .28 * k), (.28 * k, .26 * k, .03 * k), "frame", b=.008)

    def stripes(s, x, y, z, L, h, n=5):
        """兩側警示斜紋"""
        def f():
            s.box((x, y, z), (.02, L, h), "hazard", b=.004)
            for i in range(n): c = -L / 2 + L * (i + .5) / n; e = L / n * .26; s.slab([(c - e - h * .25, -h * .5), (c + e - h * .25, -h * .5), (c + e + h * .25, h * .5), (c - e + h * .25, h * .5)], .006, "rubber", o=(x + .012, y, z), b=0)
        s.mirror(f)

    def tag(s, t, x, y, z, size=.16):
        """編號牌：小板 + 字"""
        size *= s.k * 1.25; w = size * (.72 * len(t) + .4); y = (1 if y >= 0 else -1) * max(abs(y), s.tr * 1.2 + w / 2 + .03) if abs(z) < s.tr * 1.2 + size else y; s.mirror(lambda: s.box((x, y, z), (.03, w, size * 1.4), "trim", b=.008)); [s.text(t, (q * (x + .016), y, z), size, "mark", n=(q, 0, 0)) for q in (-1, 1)]

    def lens(s, x, z, y, r, mat="glow"):
        """發射鏡：多層鏡圈"""
        s.tube((x, y - r * 1.5, z), (x, y, z), r * 1.35, r * .98, "frame", 28, depth=r * .8); s.tube((x, y - r * .5, z), (x, y + r * .12, z), r * 1.5, r * 1.12, "steel", 28, depth=r * .4); s.lathe([(r * .98, 0), (r * .70, r * .18), (r * .40, r * .26), (0, r * .30)], mat, at(x, y - r * .62, z) @ rx(-PI / 2), 24); s.bolts((x, y + r * .12, z), Y, r * 1.30, 10, r * .08, "steel")

    def cage(s, a, b, r, mat="glow", n=6, bar="steel", core=.72):
        """能量芯：發光柱外包籠架"""
        a, b = V(a), V(b); d = (b - a).normalized(); L = (b - a).length; q = d.to_track_quat("Z", "Y"); s.rod(a + d * L * .06, b - d * L * .06, r * core, mat, seg=20, bev=r * .2)
        for t in (0, .86): s.rod(a + d * L * t, a + d * L * (t + .14), r * 1.08, "frame", seg=24, bev=r * .1)
        s.rod(a + d * L * .47, a + d * L * .53, r * 1.02, bar, seg=24, bev=.004); [s.rod(a + q @ V((math.cos(i * 2 * PI / n) * r * .92, math.sin(i * 2 * PI / n) * r * .92, 0)), b + q @ V((math.cos(i * 2 * PI / n) * r * .92, math.sin(i * 2 * PI / n) * r * .92, 0)), r * .11, bar, seg=8, bev=.002) for i in range(n)]

    def fins(s, c, d, n, axis=1, mat="steel"):
        """散熱鰭片組：沿 Y 排列"""
        s.box(c, (d[0] * .7, d[1], d[2] * .7), "dark", b=.01); [s.box((c[0], c[1] - d[1] / 2 + d[1] * (i + .5) / n, c[2]), (d[0], d[1] / n * .38, d[2]), mat, b=.006, seg=1) for i in range(n)]

    def missile(s, x, y, z, r, L=1.0, mat="ceramic", tip="acc"):
        """露出彈頭"""
        s.rod((x, y - L, z), (x, y, z), r, mat, seg=18, bev=.004); s.rod((x, y - r * .5, z), (x, y - r * .2, z), r * 1.02, "dark", seg=18, bev=.002); s.lathe([(r, 0), (r * .92, r * .7), (r * .66, r * 1.5), (r * .3, r * 2.05), (0, r * 2.2)], tip, at(x, y, z) @ rx(-PI / 2), 18)

    def cell(s, x, y, z, r, L=.5, mat="dark", tip="heat", load=True):
        """發射管口：外圈凸緣 + 內膛 + 彈頭"""
        s.tube((x, y - L, z), (x, y, z), r, r * .82, mat, 20, depth=min(L * .7, r * 2.2)); s.tube((x, y - r * .35, z), (x, y + r * .08, z), r * 1.12, r * .84, "steel", 20, depth=r * .4)
        if load: s.lathe([(r * .66, -r * 1.0), (r * .66, -r * .5), (r * .45, r * .05), (0, r * .3)], tip, at(x, y - r * .75, z) @ rx(-PI / 2), 14)
        s.muz.append((x, y, z))


# ================= 輕型 =================
def bamboo(g):      # 鉚釘機砲：方正機匣、開槽護筒、左側彈鼓
    g.recv(-.85, .62, .33, -.34, .38); g.recv(.60, 1.62, .23, -.20, .27, "trim", size=.8, nose=.12); g.bore(0, .03, .55, 2.55, .108); g.trun(.33); g.recoil(.17, -.24, .45, 1.55, .06)
    for i in range(4): g.mirror(lambda: g.box((.262, .80 + i * .19, .04), (.03, .09, .20), "rubber", b=.012))
    g.magdrum((0, -.08, -.60), .34, .56, "x", "acc"); g.belt([(-.34, -.02, -.52), (-.47, .02, -.36), (-.50, .05, -.12), (-.40, .08, .08), (-.28, .1, .14)], 13, .035, .30); g.sight(.13, .02, .40); g.stripes(.375, -.42, .10, .34, .13); g.tag("R22", .372, .30, -.02); g.hose((.2, -.8, .1), (.3, -1.02, -.1), (.22, -.86, -.42), (.12, -.5, -.5)); g.hose((-.1, -.84, .2), (-.14, -1.05, .05), (-.16, -.84, -.12), r=.022)


def cracker(g):     # 響尾火箭：六管發射箱，後膛外露
    g.recv(-.55, 1.45, .44, -.42, .44, size=.9, fr=.94, nose=.08); g.trun(.44); g.box((0, 1.46, .01), (.90, .10, .84), "frame", b=.03)
    for x in (-.27, 0, .27):
        for z in (-.20, .22): g.cell(x, 1.62, z, .132, .5); g.tube((x, -.50, z), (x, -.92, z), .115, .085, "gun", 16, r1=.135); g.rod((x, -.86, z), (x, -.845, z), .10, "heat", seg=12, bev=.001)
    g.box((0, -.62, .01), (.80, .12, .70), "frame", b=.03); g.mirror(lambda: (g.plate(.53, [(.55, -.30), (1.30, -.30), (1.62, -.18), (1.62, .20), (1.30, .32), (.55, .32)], "acc", .06, "skin"), g.pipe([(.36, -.5, .36), (.40, -.75, .40), (.30, -.72, .2)], .028, "copper"), g.pipe([(.40, -.5, -.36), (.42, -.78, -.38), (.30, -.72, -.2)], .028, "copper")))
    g.sight(0, .35, .47); g.stripes(.49, .12, .30, .5, .10); g.tag("06", .575, .95, 0, .2); g.box((0, .2, -.50), (.42, .9, .12), "frame", b=.02)


def buck(g):        # 鐵砂霰彈：上下雙管、側掛彈架
    g.recv(-.85, .55, .32, -.42, .42); g.trun(.32)
    for z in (.18, -.17): g.bore(0, z, .45, 2.05, .118, "plain", .22)
    g.recv(.95, 1.62, .25, -.40, .40, "acc", size=.7, fr=.95, rr=.95); g.mirror(lambda: [g.box((.285, 1.05 + i * .11, 0), (.04, .05, .56), "rubber", b=.01) for i in range(5)])
    g.recoil(.26, 0, .4, 1.9, .052); g.box((0, 1.72, 0), (.34, .10, .74), "frame", b=.03); g.box((0, 1.98, 0), (.36, .09, .72), "gun", b=.02)
    g.mirror(lambda: [(g.rod((.40, -.52 + i * .135, .02), (.40, -.52 + i * .135, .28), .052, "acc" if i % 2 else "hazard", seg=12), g.rod((.40, -.52 + i * .135, -.06), (.40, -.52 + i * .135, .03), .055, "brass", seg=12)) for i in range(6)]); g.mirror(lambda: g.box((.40, -.18, .10), (.03, .92, .05), "steel", b=.006))
    g.box((0, -.2, -.52), (.42, .72, .22), "trim", b=.03); g.sight(0, -.1, .44, .85); g.tag("B10", .37, .33, -.26); g.hose((.15, -.84, .2), (.2, -1.05, 0), (.15, -.84, -.25))


def needle(g):      # 針刺脈衝：長射管、銅圈與散熱鰭
    g.recv(-.95, .55, .29, -.32, .36); g.trun(.29); g.rod((0, .5, .03), (0, 2.5, .03), .105, "gun", seg=20); g.recv(.62, 1.30, .22, -.18, .24, "trim", size=.6)
    for i in range(5): y = 1.45 + i * .22; g.lathe([(.09, -.05), (.19, -.06), (.215, -.03), (.215, .03), (.19, .06), (.09, .05)], "copper" if i % 2 else "frame", at(0, y, .03) @ rx(PI / 2), 28)
    for a in range(4): x, z = ring(4, .185, PI / 4)[a]; g.rod((x, 1.3, .03 + z), (x, 2.62, .03 + z), .026, "steel", seg=8)
    g.lens(0, .03, 2.86, .13); g.muz.append((0, 2.88, .03)); g.mirror(lambda: g.fins((.36, -.30, .02), (.16, .74, .46), 9)); g.cage((0, -.70, .50), (0, .28, .50), .125); g.box((0, -.2, .38), (.24, .9, .08), "frame", b=.02); g.box((0, -.25, -.42), (.34, .8, .22), "trim", b=.03); g.pipe([(.12, .2, .46), (.18, .5, .42), (.12, .8, .26)], .026, "copper"); g.tag("N9", .345, .33, .0)


def glaze(g):       # 焊槍噴焰：雙燃料罐、隔熱噴嘴
    g.recv(-.75, .60, .30, -.36, .26); g.trun(.30); g.mirror(lambda: g.tank((.165, -.90, .46), (.165, .40, .46), .165, "acc")); g.box((0, -.25, .30), (.52, .9, .10), "frame", b=.02)
    g.rod((0, .55, -.03), (0, 1.35, -.03), .15, "frame", seg=24); g.tube((0, 1.0, -.03), (0, 1.95, -.03), .215, .17, "gun", 24, depth=.5)
    for i in range(5):
        for a in range(8): q = a * PI / 4 + (i % 2) * PI / 8; c = V((math.cos(q), 0, math.sin(q))); p = V((0, 1.12 + i * .15, -.03)); g.rod(p + c * .19, p + c * .219, .034, "rubber", seg=8, bev=.002)
    g.lathe([(.12, 0), (.17, 0), (.25, .34), (.25, .40), (.21, .40), (.11, .06)], "dark", at(0, 1.95, -.03) @ rx(-PI / 2), 24); g.rod((0, 1.96, -.03), (0, 1.99, -.03), .115, "heat", seg=16, bev=.002); g.muz.append((0, 2.34, -.03))
    g.tube((0, 1.7, -.30), (0, 2.25, -.22), .05, .03, "copper", 12); g.rod((0, .5, -.34), (0, 1.75, -.30), .035, "copper", seg=10); g.box((0, 1.70, -.18), (.08, .10, .22), "frame", b=.01); g.mirror(lambda: (g.hose((.16, .5, .46), (.20, .85, .40), (.14, 1.05, .12), r=.036), g.box((.165, .46, .46), (.12, .10, .12), "steel", b=.02))); g.vent((0, -.78, -.06), .34, .34, 5, hot=True); g.stripes(.345, -.42, -.05, .4, .14); g.tag("FUEL", .34, .36, .02, .11)


def trio(g):        # 三連點放：三管共用長護罩
    g.recv(-.90, .60, .33, -.38, .38); g.trun(.33)
    for x, z in ((0, .19), (-.155, -.08), (.155, -.08)): g.bore(x, z, .6, 2.75, .062, "round", .2)
    for y0, y1 in ((.66, 1.08), (1.20, 1.62), (1.74, 2.02)): g.recv(y0, y1, .33, -.24, .36, "trim", size=.8, fr=.95, rr=.95, ch=.34, detail=.35)
    g.box((0, 2.12, .02), (.52, .09, .48), "frame", b=.03); g.mirror(lambda: g.rod((.34, .6, .05), (.34, 2.1, .05), .036, "steel", seg=10)); g.box((0, -.12, -.62), (.32, .52, .52), "acc", b=.04, ty=.9); g.box((0, -.12, -.88), (.35, .56, .05), "frame", b=.01); g.sight(0, -.1, .41, 1.15); g.tag("T3", .38, .36, .1); g.hose((.2, -.86, .1), (.28, -1.1, -.1), (.2, -.8, -.45), (.12, -.4, -.6))


def lob(g):         # 跳砲：粗短砲管、轉輪彈倉
    g.recv(-.75, .10, .36, -.40, .40); g.trun(.36); g.push(at(0, .46, -.06)); g.lathe([(0, -.36), (.36, -.36), (.43, -.30), (.43, .30), (.36, .36), (0, .36)], "trim", rx(-PI / 2), 12, smooth=15)
    for x, z in ring(6, .27, PI / 6): g.rod((x, .30, z), (x, .385, z), .105, "brass", seg=16); g.rod((x, .38, z), (x, .40, z), .05, "copper", seg=10)
    for x, z in ring(6, .44): g.box((x, 0, z), (.07, .60, .07), "steel", b=.02)
    g.pop(); g.rod((0, .8, .20), (0, 1.05, .20), .27, "frame", seg=28); g.tube((0, 1.0, .20), (0, 1.95, .20), .225, .165, "gun", 28, depth=.7)
    for y in (1.12, 1.42, 1.78): g.rod((0, y, .20), (0, y + .10, .20), .265, "steel" if y > 1.7 else "acc", seg=28, bev=.02) if y < 1.7 else g.tube((0, y, .20), (0, 1.99, .20), .275, .17, "steel", 28, depth=.1)
    g.muz.append((0, 1.99, .20)); g.recoil(.30, -.02, .7, 1.75, .06); g.box((0, 1.70, .02), (.70, .12, .16), "frame", b=.02); g.box((0, 1.15, -.16), (.34, .8, .12), "frame", b=.03); g.sight(-.18, -.35, .43, .9); g.stripes(.41, -.38, .15, .36, .13); g.tag("165", .41, -.38, -.12, .15); g.vent((0, -.78, 0), .36, .3, 4)


def swarm(g):       # 馬蜂導彈：蜂巢圓艙
    g.push(at(0, .35, .08)); g.lathe([(0, -.95), (.36, -.95), (.50, -.78), (.55, -.6), (.55, .80), (.50, .88), (0, .88)], "skin", rx(-PI / 2), 12, smooth=15)
    for y in (-.62, .05, .70): g.lathe([(.52, -.05), (.60, -.04), (.60, .04), (.52, .05)], "frame", at(0, y, 0) @ rx(-PI / 2), 12, smooth=15)
    for i in range(6): g.push(ry(i * PI / 3)); g.box((0, .37, .555), (.30, .46, .05), "acc" if i % 3 == 0 else "trim", b=.014); g.box((0, -.30, .555), (.30, .44, .05), "skin", b=.014); [g.bolt((x, y, .58), Z, .014, "steel") for x in (-.11, .11) for y in (.2, .54, -.46, -.14)]; g.pop()
    g.cell(0, 1.02, 0, .15, .5); [g.cell(x, 1.0, z, .135, .5) for x, z in ring(7, .355, PI / 2)]; g.pop(); g.muz[:] = [(x, y + .35, z + .08) for x, y, z in g.muz]
    g.trun(.50, .24); g.box((0, .05, -.52), (.46, 1.2, .16), "frame", b=.03); g.push(at(0, .1, .68)); g.sight(0, 0, -.02, 1.0); g.pop(); g.tube((0, -.55, .08), (0, -.95, .08), .22, .17, "gun", 20, r1=.27); g.rod((0, -.86, .08), (0, -.84, .08), .2, "heat", seg=16, bev=.001); g.mirror(lambda: g.hose((.2, -.45, .3), (.35, -.72, .2), (.3, -.5, -.3), (.18, -.2, -.5))); g.tag("H8", .60, .72, .08, .15)


def spit(g):        # 蝕液噴嘴：發光酸槽、三爪噴頭
    g.recv(-.85, .60, .30, -.42, .16); g.trun(.30); g.cage((0, -.80, .42), (0, .50, .42), .25, n=8); g.mirror(lambda: g.box((.20, -.15, .20), (.10, 1.1, .14), "frame", b=.02))
    g.rod((0, .55, -.12), (0, 1.25, -.12), .17, "trim", seg=24); g.rod((0, 1.2, -.12), (0, 1.95, -.12), .105, "copper", seg=20); [g.rod((0, 1.30 + i * .15, -.12), (0, 1.36 + i * .15, -.12), .155, "steel", seg=24, bev=.01) for i in range(4)]
    g.lathe([(.05, 0), (.17, 0), (.21, .14), (.13, .42), (.09, .42), (.08, .1)], "dark", at(0, 1.92, -.12) @ rx(-PI / 2), 20); g.rod((0, 2.05, -.12), (0, 2.28, -.12), .07, "glow", seg=14)
    for i in range(3): g.push(at(0, 0, -.12) @ ry(i * 2 * PI / 3)); g.slab([(1.78, .16), (2.05, .32), (2.45, .30), (2.72, .12), (2.42, .20), (2.08, .20), (1.86, .12)], .09, "steel", b=.016); g.pop()
    g.muz.append((0, 2.5, -.12)); g.mirror(lambda: (g.hose((.12, .55, .42), (.26, .85, .32), (.24, 1.15, .06), (.10, 1.42, -.02), r=.042), g.hose((.2, -.8, .32), (.34, -1.02, .1), (.22, -.84, -.2)))); g.vent((0, .62, -.02), .3, .16, 3, (0, 1, 0)); g.stripes(.345, .30, -.12, .36, .16); g.tag("ACID", .345, -.42, -.12, .12)


def bolas(g):       # 絆索鏢：弩臂加速器
    g.recv(-.90, .75, .28, -.30, .30); g.trun(.28); g.box((0, 1.35, -.10), (.30, 1.5, .16), "frame", b=.03); g.mirror(lambda: g.box((.17, 1.35, .04), (.07, 1.6, .16), "gun", b=.015))
    def arm(): g.slab([(-.05, .0), (.18, .0), (.62, .42), (.58, .60), (.40, .56), (.0, .20)], .13, "skin", o=(0, 1.35, .02), u=(0, -1, 0), v=(1, 0, 0), b=.03); g.coil((.52, .72, .02), (.52, 1.05, .02), .13, 4); g.rod((.52, .62, .02), (.52, 1.12, .02), .055, "steel", seg=12); g.pipe([(.52, .70, .02), (.36, .50, .06), (.10, .42, .10)], .02, "steel"); g.rod((.52, .60, .02), (.52, .64, .02), .11, "glow", seg=16, bev=.004)
    g.mirror(arm); g.rod((0, .5, .09), (0, 2.2, .09), .052, "steel", seg=14); g.lathe([(.05, -.05), (.12, 0), (.12, .1), (.085, .14), (0, .55)], "steel", at(0, 2.12, .09) @ rx(-PI / 2), 6, smooth=10)
    for i in range(3): g.push(at(0, 0, .09) @ ry(i * 2 * PI / 3)); g.slab([(1.75, .04), (2.10, .04), (2.02, .10), (1.62, .24), (1.60, .19)], .03, "acc", b=.006); g.pop()
    g.muz.append((0, 2.65, .09)); g.magdrum((0, -.25, -.50), .30, .46, "x"); g.belt([(0, -.1, -.3), (0, .1, -.24)], 2, .03, .2); g.sight(0, -.35, .33, .95); g.tag("SNARE", .335, .42, .02, .10); g.hose((.18, -.86, .1), (.3, -1.0, -.1), (.18, -.6, -.4))


def static(g):      # 靜電釘：雙叉電極
    g.recv(-.90, .55, .31, -.36, .36); g.trun(.31); g.coil((0, .50, .0), (0, 1.20, .0), .25, 6); g.lathe([(0, 0), (.30, 0), (.33, .05), (.33, .16), (.25, .24), (0, .24)], "frame", at(0, 1.16, 0) @ rx(-PI / 2), 28)
    for q in (1, -1): g.push(at(0, 0, 0) @ (M.Identity(4) if q > 0 else ry(PI))); g.slab([(1.20, .06), (1.40, .10), (1.62, .26), (2.35, .24), (2.62, .10), (2.42, .34), (1.60, .44), (1.24, .28)], .20, "skin", b=.03); g.slab([(1.60, .20), (2.35, .18), (2.60, .08), (2.38, .24), (1.62, .28)], .10, "steel", b=.012); [g.rod((0, 1.62 + i * .22, .33), (0, 1.62 + i * .22, .50), .055, "copper", seg=12) for i in range(3)]; g.pop()
    g.rod((0, 1.35, 0), (0, 1.60, 0), .07, "steel", r1=.03, seg=14); g.ball((0, 1.92, 0), .15); g.muz.append((0, 2.62, 0)); g.mirror(lambda: (g.cage((.0 + .20, -.72, .46), (.20, .10, .46), .11), g.fins((.37, -.42, .0), (.13, .50, .40), 6))); g.box((0, -.3, .36), (.5, .8, .06), "frame", b=.015); g.pipe([(0, .1, .46), (0, .5, .5), (0, .95, .30)], .035, "rubber"); g.tag("STAT", .36, .34, .1, .10); g.box((0, -.25, -.46), (.36, .74, .20), "acc", b=.03)


def stitch(g):      # 縫針線圈砲：長細軌管、四組線圈、側掛電容
    g.recv(-1.05, .45, .30, -.32, .36); g.trun(.30); g.rod((0, .4, .05), (0, 3.25, .05), .068, "steel", seg=18)
    for i in range(5): y = .62 + i * .50; w = .24 - i * .014; g.recv(y, y + .30, w, .05 - w, .05 + w, "skin" if i % 2 else "trim", size=.5, fr=.9, rr=.9, ch=.32); g.lathe([(.07, -.03), (w * .86, -.03), (w * .86, .03), (.07, .03)], "copper", at(0, y + .37, .05) @ rx(PI / 2), 24); g.rod((0, y + .42, .05), (0, y + .47, .05), w * .62, "glow", seg=18, bev=.003)
    for x, z in ((.16, -.16), (-.16, -.16)): g.rod((x, .4, .05 + z), (x, 2.95, .05 + z * .8), .03, "gun", seg=10)
    g.tube((0, 2.98, .05), (0, 3.40, .05), .13, .06, "dark", 20, depth=.3); g.rod((0, 3.02, .05), (0, 3.08, .05), .16, "steel", seg=20); g.muz.append((0, 3.4, .05)); g.mirror(lambda: (g.cage((.42, -.88, .02), (.42, -.30, .02), .115), g.box((.33, -.6, .02), (.10, .5, .14), "frame", b=.02), g.pipe([(.42, -.28, .02), (.44, .1, .14), (.30, .5, .16)], .024, "copper"))); g.sight(0, -.35, .39, 1.35); g.tag("S640", .345, .30, .06, .10); g.box((0, -.3, -.42), (.32, .9, .20), "acc", b=.03)


# ================= 中型 =================
def beads(g):       # 磨盤轉管：六管轉軸、大彈鼓
    g.recv(-1.05, .85, .46, -.48, .50); g.trun(.46); z = .06; g.rod((0, .8, z), (0, 1.12, z), .40, "frame", seg=32, bev=.04); g.lathe([(.36, 0), (.45, .01), (.45, .10), (.36, .12)], "steel", at(0, .96, z) @ rx(-PI / 2), 32); g.bolts((0, 1.12, z), Y, .345, 12, .026, "steel")
    g.magdrum((0, -.15, -.88), .50, .92, "x", "trim"); g.belt([(-.42, -.1, -.62), (-.66, 0, -.42), (-.72, .1, -.1), (-.58, .16, .16), (-.40, .2, .22)], 15, .048, .42); g.sight(.2, -.1, .53); g.stripes(.525, -.62, .22, .5, .16); g.tag("G30", .525, .50, .10, .17); g.mirror(lambda: g.hose((.3, -1.0, .2), (.42, -1.28, 0), (.30, -1.1, -.5), (.2, -.6, -.8), r=.04)); g.vent((0, -1.08, .02), .5, .42, 6, hot=True)
    s = g.sub("spin", (0, 0, z)); s.rod((0, 1.05, 0), (0, 3.55, 0), .075, "gun", seg=16)
    for x, zz in ring(6, .235): s.rod((x, 1.08, zz), (x, 3.35, zz), .098, "gun", seg=16, bev=.004); s.tube((x, 3.28, zz), (x, 3.72, zz), .114, .070, "dark", 16, depth=.25)
    for y, w in ((1.2, .14), (2.0, .10), (2.75, .10), (3.38, .12)): s.lathe([(0, -w / 2), (.35, -w / 2), (.37, -w / 2 + .02), (.37, w / 2 - .02), (.35, w / 2), (0, w / 2)], "steel" if y < 3 else "acc", at(0, y, 0) @ rx(PI / 2), 24)
    g.muz.append((0, 3.72, z + .235))


def kite(g):        # 獵犬導彈：六枚大彈外露、側掛雷達
    g.box((0, .35, .10), (.30, 2.0, 1.02), "frame", b=.05); g.recv(-.95, .75, .56, -.40, .62, size=.9); g.trun(.56)
    for x in (-.36, 0, .36):
        for z in (-.16, .36): g.tube((x, .5, z), (x, 1.72, z), .172, .15, "trim", 24, depth=.12); g.missile(x, 2.05, z, .128, 1.2); g.tube((x, 1.60, z), (x, 1.76, z), .192, .15, "steel", 24, depth=.1); g.muz.append((x, 2.33, z))
    for y in (.95, 1.35): g.box((0, y, .10), (1.18, .12, 1.0), "acc" if y > 1 else "frame", b=.05)
    g.push(at(.0, -.2, .82)); g.box((0, 0, -.12), (.5, .8, .16), "frame", b=.03); g.lathe([(0, 0), (.10, .01), (.27, .08), (.36, .18), (.33, .18), (.24, .11), (0, .05)], "ceramic", at(0, .22, .10) @ rx(-PI / 2 + .25), 24); g.rod((0, .24, .10), (0, .52, .17), .024, "steel", seg=8); g.rod((0, .50, .165), (0, .55, .18), .05, "heat", seg=10); g.box((0, -.05, .06), (.24, .34, .26), "trim", b=.03); g.pop()
    g.vent((0, -.98, .1), .7, .6, 7, hot=True); g.stripes(.625, -.45, .32, .5, .14); g.tag("K6", .62, .42, .16, .2); g.mirror(lambda: g.pipe([(.4, -.9, .5), (.5, -1.12, .3), (.42, -1.0, -.2)], .035, "copper")); g.box((0, .2, -.50), (.6, 1.2, .16), "frame", b=.03)


def shard(g):       # 破片霰砲：橫列三管、扁寬喇叭口
    g.recv(-1.0, .70, .58, -.42, .44); g.trun(.58)
    for x in (-.34, 0, .34): g.bore(x, .04, .6, 2.45, .142, "flare", .26)
    g.recv(1.18, 1.78, .60, -.22, .30, "acc", size=.8, fr=.96, rr=.96); g.mirror(lambda: (g.plate(.66, [(1.75, -.30), (2.35, -.36), (2.52, -.26), (2.52, .34), (2.35, .44), (1.75, .38)], "skin", .08), g.recoil(.17, .30, .55, 2.0, .062))); g.box((0, 2.05, .37), (1.30, .30, .08), "skin", b=.02); g.box((0, 2.05, -.29), (1.30, .30, .08), "skin", b=.02)
    g.box((0, -.2, .52), (.80, .95, .16), "frame", b=.03); [(g.rod((-.30 + i * .15, -.52, .64), (-.30 + i * .15, -.05, .64), .066, "acc", seg=14), g.rod((-.30 + i * .15, -.62, .64), (-.30 + i * .15, -.5, .64), .070, "brass", seg=14)) for i in range(5)]; g.mirror(lambda: g.box((.42, -.3, .62), (.06, .7, .22), "trim", b=.02)); g.box((0, -.15, -.52), (.70, .9, .22), "trim", b=.04); g.stripes(.645, -.55, 0, .42, .2); g.tag("S12", .64, .38, .02, .18); g.vent((0, -1.03, 0), .7, .4, 5)


def volley(g):      # 排射火箭：左右雙七管圓艙
    g.recv(-.85, .80, .34, -.46, .50, "trim"); g.box((0, .55, .02), (.9, .8, .30), "frame", b=.05); g.trun(.36, .34)
    for q in (-1, 1):
        c = q * .47; g.lathe([(0, 0), (.30, 0), (.40, .12), (.43, .3), (.43, 1.72), (.40, 1.80), (0, 1.80)], "skin", at(c, .30, .05) @ rx(-PI / 2), 12, smooth=15)
        for y in (.62, 1.25, 1.90): g.lathe([(.41, -.05), (.47, -.04), (.47, .04), (.41, .05)], "frame" if y < 1.8 else "acc", at(c, y, .05) @ rx(-PI / 2), 12, smooth=15)
        g.cell(c, 2.18, .05, .115, .5); [g.cell(c + x, 2.16, .05 + z, .115, .5) for x, z in ring(6, .27)]; g.tube((c, .34, .05), (c, .02, .05), .24, .19, "gun", 20, r1=.29); g.rod((c, .12, .05), (c, .14, .05), .2, "heat", seg=14, bev=.001)
        for a in range(5): g.push(at(c, 0, .05) @ ry(q * (PI / 2) + (a - 2) * PI / 6)); g.box((0, .93, .425), (.20, .42, .035), "trim", b=.01); g.box((0, 1.57, .425), (.20, .42, .035), "trim" if a % 2 else "acc", b=.01); g.pop()
    g.sight(0, .0, .53, 1.1); g.vent((0, -.88, 0), .44, .5, 6); g.tag("V14", .39, -.52, .05, .15); g.box((0, 0, -.56), (.46, 1.1, .20), "frame", b=.03); g.mirror(lambda: g.hose((.2, -.8, .3), (.46, -.7, .4), (.55, -.2, .3), (.50, .25, .2), r=.036))


def jade(g):        # 弧光束：上下導軌夾晶體
    g.recv(-1.10, .60, .42, -.46, .46); g.trun(.42)
    for q in (1, -1): g.push(ry(0 if q > 0 else PI)); g.slab([(.50, .16), (.75, .30), (2.70, .26), (3.05, .20), (3.10, .30), (2.85, .52), (.9, .60), (.50, .46)], .50, "skin", b=.05); g.slab([(.9, .58), (2.3, .52), (2.2, .64), (1.0, .70)], .26, "trim", b=.03); g.slab([(.60, .17), (2.95, .15), (2.95, .24), (.60, .28)], .30, "gun", b=.02); [g.box((0, 1.05 + i * .32, .66 - i * .012), (.36, .12, .07), "steel", b=.02) for i in range(4)]; g.mirror(lambda: (g.plate(.25, [(.95, .30), (1.75, .29), (1.75, .50), (.95, .54)], "skin", .05), g.plate(.25, [(1.85, .29), (2.65, .27), (2.65, .45), (1.85, .49)], "skin", .05))); g.pop()
    for i in range(4): g.push(at(0, .92 + i * .52, 0)); g.lathe([(0, -.22), (.085, -.12), (.085, .12), (0, .22)], "glow", rx(PI / 2), 6, smooth=10); g.pop(); g.lathe([(.115, -.03), (.19, -.03), (.19, .03), (.115, .03)], "copper", at(0, 1.18 + i * .52, 0) @ rx(PI / 2), 24)
    g.lens(0, 0, 3.02, .15); g.muz.append((0, 3.05, 0)); g.mirror(lambda: (g.fins((.51, -.42, .0), (.18, .72, .56), 8), g.cage((.20, -.85, .60), (.20, .20, .60), .14), g.pipe([(.20, .22, .60), (.34, .5, .52), (.30, .85, .40)], .036, "copper"))); g.box((0, -.3, .47), (.66, 1.0, .08), "frame", b=.02); g.tag("ARC", .485, .30, .14, .15); g.box((0, -.25, -.58), (.5, 1.0, .24), "acc", b=.04)


def hammer(g):      # 鍛錘機砲：單管重砲、上置復進筒、方形制退器
    g.recv(-1.15, .85, .47, -.50, .50); g.trun(.47); g.bore(0, .0, .75, 3.75, .185, "box", .36); g.recoil(.27, .34, .7, 2.35, .092); g.box((0, 2.32, .20), (.76, .16, .46), "frame", b=.04); g.recv(.95, 1.55, .36, -.30, .24, "trim", size=.8, fr=.95, rr=.95)
    g.recv(-.68, .18, .24, .48, .80, "acc", size=.6); [g.rod((-.12 + i * .12, -.35, .81), (-.12 + i * .12, .10, .81), .05, "brass", seg=12) for i in range(3)]; g.box((0, 1.5, -.36), (.40, 1.4, .16), "frame", b=.03); g.mirror(lambda: (g.box((.54, .42, .05), (.12, .56, .5), "trim", b=.03), g.ram((.30, -.35, -.50), (.26, 1.0, -.42), .07))); g.stripes(.61, .42, .05, .44, .22); g.tag("118", .54, -.68, .08, .19); g.magdrum((0, -.38, -.72), .34, .62, "x"); g.vent((0, -1.18, .02), .5, .5, 6); g.sight(.31, .3, .5, .85)


def torch(g):       # 高爐噴焰：雙噴嘴、尾端大罐
    g.recv(-.80, .85, .44, -.42, .30); g.trun(.44); g.push(at(0, -.55, .62)); g.tank((-.62, 0, 0), (.58, 0, 0), .36, "acc"); g.pop(); g.mirror(lambda: g.slab([(-.85, .24), (-.25, .24), (-.35, .62), (-.75, .62)], .07, "frame", o=(.40, 0, 0), b=.015)); g.mirror(lambda: g.tank((.22, .02, .50), (.22, .78, .50), .17, "trim"))
    for x in (-.23, .23):
        g.rod((x, .8, -.05), (x, 1.5, -.05), .17, "frame", seg=24); g.tube((x, 1.35, -.05), (x, 2.55, -.05), .205, .165, "gun", 24, depth=.6)
        for i in range(6):
            for a in range(8): q = a * PI / 4 + (i % 2) * PI / 8; c = V((math.cos(q), 0, math.sin(q))); p = V((x, 1.5 + i * .16, -.05)); g.rod(p + c * .18, p + c * .209, .036, "rubber", seg=8, bev=.002)
        g.lathe([(.10, 0), (.165, 0), (.27, .42), (.27, .50), (.22, .50), (.10, .06)], "dark", at(x, 2.5, -.05) @ rx(-PI / 2), 24); g.rod((x, 2.54, -.05), (x, 2.58, -.05), .11, "heat", seg=14, bev=.002); g.muz.append((x, 3.0, -.05)); g.pipe([(x, .8, .5), (x * 1.3, 1.1, .46), (x * 1.2, 1.35, .22), (x, 1.5, .12)], .05, "copper")
    for y in (1.48, 2.36): g.box((0, y, -.05), (.94, .12, .50), "acc" if y < 2 else "frame", b=.05)
    g.tube((0, 2.2, -.28), (0, 2.85, -.22), .05, .03, "copper", 12); g.rod((0, .8, -.3), (0, 2.25, -.28), .045, "copper", seg=10); g.vent((0, -.83, -.05), .56, .4, 5, hot=True); g.stripes(.505, .45, .0, .5, .18); g.tag("F50", .50, -.60, -.10, .15)


def quasar(g):      # 鈷藍電漿：球形約束艙、三環粗膛
    g.recv(-1.10, .35, .45, -.48, .46); g.trun(.45); c = (0, .88, .02); g.ball(c, .43)
    for i in range(4): g.push(at(*c) @ ry(i * PI / 4)); g.lathe([(.44, -.045), (.56, -.045), (.56, .045), (.44, .045)], "skin" if i % 2 else "frame", ry(PI / 2), 32); g.pop()
    g.lathe([(.47, -.07), (.60, -.06), (.60, .06), (.47, .07)], "steel", at(*c) @ rx(PI / 2), 32); g.rod((0, 1.25, .02), (0, 1.55, .02), .36, "frame", seg=28); g.tube((0, 1.5, .02), (0, 2.85, .02), .29, .20, "gun", 28, depth=1.0); g.rod((0, 1.9, .02), (0, 1.94, .02), .195, "glow", seg=20, bev=.002)
    for y in (1.62, 2.04, 2.46): g.lathe([(.28, -.10), (.38, -.10), (.42, -.06), (.42, .06), (.38, .10), (.28, .10)], "skin", at(0, y, .02) @ rx(PI / 2), 12, smooth=15); g.lathe([(.28, -.03), (.35, -.03), (.35, .03), (.28, .03)], "copper", at(0, y + .2, .02) @ rx(PI / 2), 28)
    g.tube((0, 2.70, .02), (0, 2.98, .02), .38, .215, "dark", 28, depth=.2); g.muz.append((0, 2.98, .02)); g.mirror(lambda: (g.rod((.40, .2, .32), (.40, 2.5, .28), .05, "steel", seg=12), g.hose((.35, -.2, .4), (.62, .2, .5), (.60, .9, .55), (.36, 1.4, .30), r=.045), g.fins((.53, -.55, .02), (.16, .55, .5), 6))); g.cage((0, -.95, .60), (0, .1, .60), .16); g.box((0, -.4, .48), (.4, 1.0, .08), "frame", b=.02); g.box((0, -.35, -.60), (.56, .9, .26), "acc", b=.04); g.box((0, .9, -.60), (.4, 1.6, .16), "frame", b=.03); g.tag("Q3", .51, .1, -.18, .14)


def tesla(g):       # 跳弧線圈：環形線圈頭、三叉放電極
    g.recv(-1.10, .55, .45, -.48, .46); g.trun(.45); g.coil((0, .5, 0), (0, 1.75, 0), .30, 9); g.recv(.55, .85, .40, -.38, .38, "trim", size=.6)
    n = 28; R, r = .52, .15; prof = [(R + r * math.cos(a * PI / 6), r * math.sin(a * PI / 6)) for a in range(13)]; g.lathe(prof, "copper", at(0, 2.05, 0) @ rx(-PI / 2), 36, smooth=60)
    for i in range(12): g.push(at(0, 2.05, 0) @ ry(i * PI / 6)); g.box((0, 0, R), (.10, .36, .36), "frame" if i % 2 else "skin", b=.03); g.pop()
    for i in range(3): g.push(ry(i * 2 * PI / 3)); g.box((0, 1.85, .34), (.14, .5, .16), "gun", b=.03); g.slab([(2.05, .58), (2.35, .74), (2.95, .52), (3.35, .14), (2.90, .36), (2.40, .52), (2.15, .46)], .15, "steel", b=.03); g.box((0, 2.35, .72), (.24, .34, .10), "acc", b=.03); g.pop()
    g.ball((0, 2.35, 0), .23); g.rod((0, 1.7, 0), (0, 2.15, 0), .13, "steel", r1=.06, seg=16); g.muz.append((0, 3.3, 0)); g.mirror(lambda: (g.coil((.27, -.85, .50), (.27, -.85, 1.0), .16, 5), g.lathe([(0, 0), (.09, .02), (.13, .10), (.09, .18), (0, .20)], "steel", at(.27, -.85, 1.0), 16), g.hose((.27, -.7, .55), (.34, -.2, .72), (.30, .5, .46), r=.045), g.fins((.53, -.55, 0), (.16, .6, .5), 6))); g.box((0, -.3, -.60), (.56, 1.1, .26), "acc", b=.04); g.tag("ARC", .51, .28, .16, .14); g.stripes(.51, .28, -.10, .34, .16)


def blight(g):      # 腐雨曲射：三門粗膛臼砲、毒罐
    g.recv(-1.0, .45, .56, -.46, .36); g.trun(.56); g.push(at(0, .25, .05) @ rx(.16))
    for x in (-.37, 0, .37): g.rod((x, 0, .10), (x, .45, .10), .215, "frame", seg=24); g.tube((x, .4, .10), (x, 1.95, .10), .185, .142, "gun", 24, depth=.7); g.rod((x, .64, .10), (x, .88, .10), .205, "trim", seg=20, bev=.02), g.rod((x, .74, .10), (x, .78, .10), .212, "glow", seg=20, bev=.004); [g.rod((x, y, .10), (x, y + .07, .10), .215, "copper" if y < 1.2 else "steel", seg=24, bev=.01) for y in (.54, .88, 1.3)]; g.tube((x, 1.76, .10), (x, 2.02, .10), .222, .146, "steel", 24, depth=.15); g.muz.append(tuple(g.stack[-1] @ V((x, 2.02, .10))))
    for y in (1.08, 1.62): g.box((0, y, .10), (1.22, .14, .50), "skin", b=.05)
    g.box((0, .95, -.18), (.7, 1.6, .16), "frame", b=.03); g.pop(); g.mirror(lambda: g.ram((.30, .10, -.42), (.30, 1.25, -.08), .075)); [g.cage((x, -.80, .56), (x, -.80 + .78, .56), .175) for x in (-.36, 0, .36)]; g.box((0, -.42, .40), (1.0, .9, .1), "frame", b=.02); [g.hose((x, .0, .56), (x, .25, .62), (x, .42, .42), r=.045) for x in (-.36, 0, .36)]
    g.stripes(.625, -.55, .02, .5, .2); g.tag("BIO", .62, .25, -.28, .13); g.vent((0, -1.03, -.05), .7, .4, 5); g.box((0, -.3, -.54), (.7, .9, .2), "acc", b=.04)


def gaff(g):        # 魚叉砲：倒鉤大叉、纜繩絞盤
    g.recv(-1.15, .80, .44, -.44, .44); g.trun(.44); g.tube((0, .7, .04), (0, 2.15, .04), .27, .20, "gun", 28, depth=.5); [g.rod((0, y, .04), (0, y + .14, .04), .33, "skin" if i % 2 else "steel", seg=28, bev=.03) for i, y in enumerate((.82, 1.12, 1.42, 1.72))]; g.tube((0, 1.98, .04), (0, 2.2, .04), .35, .20, "frame", 28, depth=.12)
    g.rod((0, 1.7, .04), (0, 3.35, .04), .095, "steel", seg=18); g.lathe([(.095, 0), (.21, .02), (.23, .10), (.15, .22), (.12, .34), (0, .92)], "steel", at(0, 3.2, .04) @ rx(-PI / 2), 6, smooth=10)
    for i in range(4): g.push(at(0, 0, .04) @ ry(i * PI / 2 + PI / 4)); g.slab([(3.42, .12), (3.55, .14), (3.10, .44), (2.86, .50), (2.98, .38)], .07, "steel", b=.014); g.slab([(2.25, .09), (2.75, .09), (2.66, .17), (2.30, .20)], .05, "acc", b=.01); g.pop()
    g.muz.append((0, 4.1, .04)); g.push(at(0, -.35, .74)); g.lathe([(0, -.42), (.34, -.42), (.34, -.34), (.20, -.33), (.20, .33), (.34, .34), (.34, .42), (0, .42)], "trim", ry(PI / 2), 28); [g.lathe([(.18, -.035), (.27, -.03), (.29, 0), (.27, .03), (.18, .035)], "rubber" if i % 2 else "gun", at(-.27 + i * .077, 0, 0) @ ry(PI / 2), 24) for i in range(8)]; g.mirror(lambda: (g.slab([(-.2, -.36), (.2, -.36), (.1, .1), (-.1, .1)], .06, "frame", o=(.47, 0, 0), b=.014), g.rod((.42, 0, 0), (.54, 0, 0), .10, "steel", seg=16))); g.pop(); g.pipe([(0, -.1, .92), (0, .45, .80), (0, 1.1, .46), (0, 1.9, .42), (0, 2.6, .18)], .035, "gun")
    g.recoil(.36, -.22, .6, 1.95, .075); g.box((0, 1.90, -.12), (.86, .12, .34), "frame", b=.04); g.magdrum((0, -.3, -.68), .34, .60, "x", "acc"); g.stripes(.505, -.72, .12, .46, .18); g.tag("GAFF", .50, .48, .10, .13)


def drill(g):       # 鑽心光束：螺旋聚焦臂收成鑽頭
    g.recv(-1.15, .60, .44, -.48, .48); g.trun(.44); g.lathe([(0, 0), (.46, 0), (.54, .08), (.54, .30), (.44, .42), (0, .42)], "frame", at(0, .55, 0) @ rx(-PI / 2), 32); g.bolts((0, .85, 0), Y, .49, 14, .024, "steel"); g.rod((0, .9, 0), (0, 2.9, 0), .14, "glow", r1=.05, seg=18)
    for i in range(3): g.helix(1.0, 3.40, .60, .16, .95, i * 2 * PI / 3, .22, .20, "skin", 34); g.helix(1.08, 3.36, .625, .17, .95, i * 2 * PI / 3 + .16, .05, .10, "steel", 34)
    for i in range(3): a = i * 2 * PI / 3 + .3; g.rod((math.cos(a) * .42, .95, math.sin(a) * .42), (math.cos(a) * .16, 3.2, math.sin(a) * .16), .045, "copper", seg=10)
    for y, R in ((1.35, .40), (1.95, .30), (2.55, .20)): g.lathe([(R - .05, -.03), (R + .02, -.03), (R + .02, .03), (R - .05, .03)], "steel", at(0, y, 0) @ rx(PI / 2), 28)
    g.lathe([(.11, 0), (.15, .02), (.11, .30), (.06, .48), (.04, .48), (.05, .1)], "steel", at(0, 3.32, 0) @ rx(-PI / 2), 18); g.muz.append((0, 3.8, 0)); g.mirror(lambda: (g.cage((.24, -1.0, .60), (.24, .30, .60), .165), g.fins((.53, -.50, .0), (.18, .75, .6), 8), g.pipe([(.24, .32, .60), (.38, .55, .55), (.40, .72, .36)], .04, "copper"))); g.box((0, -.3, .48), (.80, 1.2, .08), "frame", b=.02); g.box((0, -.3, -.62), (.56, 1.1, .28), "trim", b=.05); g.tag("AUGER", .50, .28, .16, .11); g.stripes(.50, .28, -.14, .36, .16)


# ================= 重型 =================
def bell(g):        # 破城重砲：巨口徑榴彈
    g.recv(-1.60, 1.00, .72, -.74, .76); g.trun(.72); g.bore(0, 0, .9, 5.1, .40, "box", .40); g.recv(1.10, 2.05, .62, -.58, .58, "trim", size=.9, fr=.95, rr=.95); g.recoil(.44, .62, .8, 2.45, .13); g.box((0, 2.42, .42), (1.16, .20, .62), "frame", b=.06)
    g.lathe([(0, 0), (.50, 0), (.56, .08), (.56, .34), (.46, .44), (0, .44)], "gun", at(0, -1.55, 0) @ rx(PI / 2), 28); g.bolts((0, -1.99, 0), (0, -1, 0), .36, 10, .045, "steel"); g.box((0, -1.98, 0), (.7, .12, .14), "steel", b=.03); g.mirror(lambda: g.rod((.34, -2.0, 0), (.34, -2.22, 0), .045, "steel", seg=12))
    g.recv(-1.0, .3, .46, .74, 1.10, "acc", size=.7); [g.missile(x, .45, 1.02, .15, .9, "brass", "gun") for x in (-.24, .24)]; g.mirror(lambda: (g.ram((.42, -.5, -.76), (.40, 1.9, -.60), .11), g.hose((.5, -1.5, .3), (.82, -1.75, .1), (.74, -1.3, -.6), (.4, -.8, -.8), r=.06))); g.box((0, 1.0, -.72), (.7, 2.6, .24), "frame", b=.05); g.stripes(.80, -.95, .12, .8, .26); g.tag("1300", .80, .62, .12, .20); g.sight(.0, .72, .78, 1.0)


def rain(g):        # 天雨臼砲：六門仰角發射管
    g.recv(-1.55, .95, .84, -.72, .42); g.trun(.84); g.push(at(0, -.55, .28) @ rx(.24))
    for x in (-.50, 0, .50):
        for z in (.10, .60): g.tube((x, -.1, z), (x, 3.05, z), .225, .17, "gun", 24, depth=1.0); g.rod((x, -.42, z), (x, .1, z), .25, "frame", seg=24); g.tube((x, 2.78, z), (x, 3.12, z), .27, .175, "steel", 24, depth=.2); g.rod((x, 1.45, z), (x, 1.52, z), .25, "copper", seg=24, bev=.01); g.rod((x, 2.80, z), (x, 2.86, z), .12, "heat", r1=.05, seg=12); g.muz.append(tuple(g.stack[-1] @ V((x, 3.12, z))))
    g.recv(.35, 1.30, .84, -.24, .94, "skin", size=.9, fr=.96, rr=.96, ch=.2); g.recv(1.68, 2.45, .84, -.22, .92, "acc", size=.9, fr=.96, rr=.96, ch=.2); g.pop()
    g.mirror(lambda: (g.ram((.62, .55, -.55), (.62, 1.75, .30), .12), g.plate(.98, [(-1.2, .3), (.4, .3), (.9, .95), (.5, 1.10), (-.9, .75)], "skin", .12), g.tank((.55, -1.62, -.30), (.55, -.90, -.30), .22, "hazard"))); g.box((0, -1.55, .0), (1.1, .24, .7), "frame", b=.05); g.vent((0, -1.70, .02), .9, .5, 6, hot=True); g.tag("R6", 1.10, -.30, .60, .17); g.box((0, 0, -.82), (1.0, 1.9, .26), "frame", b=.05); g.stripes(.92, -.70, -.1, .8, .24)


def tempest(g):     # 暴風轉管：八管巨型轉砲
    g.recv(-1.55, .95, .74, -.76, .78); g.trun(.74); z = .06; g.rod((0, .9, z), (0, 1.45, z), .64, "frame", seg=36, bev=.06); g.lathe([(.58, 0), (.71, .02), (.71, .16), (.58, .18)], "steel", at(0, 1.10, z) @ rx(-PI / 2), 36); g.bolts((0, 1.45, z), Y, .56, 16, .034, "steel")
    g.mirror(lambda: g.magdrum((.52, -.45, -1.20), .60, .84, "x", "trim")); g.box((0, -.45, -1.2), (.3, .8, .8), "frame", b=.05); g.belt([(-.62, -.35, -.75), (-.98, -.2, -.6), (-1.04, 0, -.2), (-.86, .15, .16), (-.62, .2, .26)], 16, .066, .60); g.belt([(.62, -.35, -.75), (.98, -.2, -.6), (1.04, 0, -.2), (.86, .15, .16), (.62, .2, .26)], 16, .066, .60)
    g.recv(-1.0, .55, .42, .76, 1.10, "acc", size=.9); g.stripes(.82, -1.0, .32, .7, .22); g.tag("T160", .82, .62, .40, .15); g.vent((0, -1.60, 0), .85, .75, 8, hot=True); g.mirror(lambda: (g.flue((.40, -1.25, .70), (.46, -1.75, 1.15), .12), g.hose((.5, -1.5, .4), (.72, -1.85, .1), (.6, -1.5, -.7), (.5, -.9, -1.0), r=.06)))
    s = g.sub("spin", (0, 0, z)); s.rod((0, 1.3, 0), (0, 5.0, 0), .14, "gun", seg=18)
    for x, zz in ring(8, .39): s.rod((x, 1.4, zz), (x, 4.85, zz), .138, "gun", seg=16, bev=.004); s.tube((x, 4.75, zz), (x, 5.35, zz), .152, .098, "dark", 16, depth=.35)
    for y, w in ((1.62, .22), (2.5, .15), (3.4, .15), (4.55, .24)): s.lathe([(0, -w / 2), (.55, -w / 2), (.59, -w / 2 + .04), (.59, w / 2 - .04), (.55, w / 2), (0, w / 2)], "acc" if y > 4 else "steel", at(0, y, 0) @ rx(PI / 2), 32)
    s.bolts((0, 4.67, 0), Y, .27, 8, .03, "steel"); g.muz.append((0, 5.35, z + .39))


def dragon(g):      # 藍龍等離子：開口龍顎、發光喉膛
    g.recv(-1.60, .85, .72, -.72, .74); g.trun(.72); g.cage((0, .8, 0), (0, 2.3, 0), .50, n=8); g.tube((0, 2.2, 0), (0, 3.6, 0), .46, .33, "gun", 32, depth=1.1); g.rod((0, 2.75, 0), (0, 2.80, 0), .32, "glow", seg=24, bev=.003)
    for y in (2.5, 2.95, 3.4): g.lathe([(.44, -.07), (.55, -.06), (.55, .06), (.44, .07)], "copper", at(0, y, 0) @ rx(PI / 2), 32)
    for q in (1, -1):
        g.push(ry(0 if q > 0 else PI)); L = 5.1 if q > 0 else 4.7; g.slab([(.9, .56), (1.3, .78), (3.2, .86), (4.3, .78), (L, .42), (L - .15, .30), (4.1, .50), (3.2, .54), (1.4, .56)], .78, "skin", b=.07); g.slab([(1.4, .82), (3.1, .90), (4.0, .84), (3.6, 1.02), (1.8, .99)], .40, "trim", b=.05); g.slab([(L - .55, .52), (L - .02, .36), (L + .30, .14), (L - .30, .34)], .30, "steel", b=.04)
        for i in range(3): g.mirror(lambda: (g.rod((.27, 3.70 + i * .32, .56 - i * .04), (.27, 3.70 + i * .32, .42 - i * .05), .075, "copper", seg=12, bev=.01), g.rod((.27, 3.70 + i * .32, .44 - i * .05), (.27, 3.70 + i * .32, .30 - i * .05), .034, "steel", seg=10)))
        [g.box((0, 1.6 + i * .42, 1.0), (.5, .16, .10), "gun", b=.03) for i in range(4)]; g.mirror(lambda: (g.plate(.39, [(1.35, .58), (2.35, .58), (2.35, .80), (1.45, .77)], "skin", .06), g.plate(.39, [(2.45, .58), (3.45, .57), (3.6, .80), (2.45, .81)], "skin", .06))); g.pop()
    g.mirror(lambda: (g.plate(.62, [(1.0, -.40), (3.3, -.34), (3.6, 0), (3.3, .34), (1.0, .40), (.85, 0)], "trim", .10, "skin"), g.slab([(1.7, -.035), (2.7, -.035), (2.7, .035), (1.7, .035)], .02, "glow", o=(.74, 0, 0), b=.004), g.tank((.48, -1.5, .92), (.48, .10, .92), .24, "trim"), g.hose((.48, .2, .92), (.62, .6, .98), (.50, 1.1, .82), r=.07), g.fins((.84, -.85, .0), (.20, .9, .8), 8))); g.box((0, -.7, .74), (1.2, 1.3, .12), "frame", b=.03); g.muz.append((0, 5.0, 0)); g.vent((0, -1.65, 0), .8, .8, 8, hot=True); g.box((0, -.4, -.86), (.9, 1.6, .30), "acc", b=.06); g.tag("BD6", .80, .52, .30, .16)


def pike(g):        # 穿甲長砲：極長砲管、雙層套筒
    g.recv(-1.70, .90, .66, -.68, .70); g.trun(.66); g.bore(0, .02, .8, 6.55, .25, "box", .34); g.recv(1.05, 2.45, .46, -.42, .46, "skin", size=.9, fr=.92, rr=.95, nose=.12)
    for y in (3.05, 3.65, 4.25): g.lathe([(.25, 0), (.35, .02), (.35, .42), (.25, .44)], "trim", at(0, y, .02) @ rx(-PI / 2), 20); g.rod((0, y + .16, .02), (0, y + .24, .02), .37, "steel", seg=20, bev=.01)
    g.recoil(.36, .52, .7, 2.9, .115); g.recoil(.30, -.46, .8, 2.7, .10); g.box((0, 2.82, .06), (.98, .18, 1.16), "frame", b=.06); g.recv(-1.2, .3, .34, .68, 1.10, "acc", size=.8); g.mirror(lambda: g.box((.76, -1.0, .1), (.22, .8, .7), "trim", b=.05)); [g.missile(q * .47, .30, .82, .085, .9, "brass", "gun") for q in (-1, 1)]
    g.stripes(.88, -1.0, .1, .7, .3); g.tag("P160", .74, .34, .30, .16); g.magdrum((0, -.55, -.98), .50, .90, "x"); g.sight(0, .62, .72, 1.25); g.vent((0, -1.74, 0), .75, .75, 8); g.mirror(lambda: g.hose((.4, -1.6, .4), (.62, -1.95, .1), (.5, -1.6, -.6), (.35, -1.0, -.9), r=.055))


def maw(g):         # 巨口霰砲：四門方陣、鏟顎護罩
    g.recv(-1.60, .85, .86, -.78, .80); g.trun(.86)
    for x in (-.40, .40):
        for z in (-.36, .40): g.bore(x, z, .75, 3.75, .235, "plain", .30)
    g.recv(1.30, 2.30, .90, -.80, .84, "trim", size=1.0, fr=.96, rr=.96); g.box((0, 2.75, .02), (1.44, .2, 1.40), "frame", b=.08)
    for q in (1, -1): g.push(at(0, 0, .02) @ ry(0 if q > 0 else PI)); g.slab([(2.45, .74), (3.3, .84), (4.05, .98), (4.25, .92), (4.1, .74), (3.2, .70), (2.5, .66)], 1.62, "acc", b=.05); [g.slab([(4.0, .80), (4.52, .78), (4.14, .96)], .20, "steel", o=(x, 0, 0), b=.03) for x in (-.62, -.22, .22, .62)]; g.pop()
    g.mirror(lambda: (g.plate(.93, [(2.4, -.66), (3.3, -.72), (4.0, -.60), (4.0, .66), (3.3, .78), (2.4, .70)], "skin", .13), g.ram((.98, .5, 0), (.98, 2.7, 0), .10), g.box((.98, .35, 0), (.2, .3, .4), "frame", b=.04))); g.box((0, -.4, .92), (1.2, 1.4, .28), "frame", b=.05); [(g.rod((-.42 + i * .28, -.85, 1.08), (-.42 + i * .28, .05, 1.08), .125, "acc", seg=16), g.rod((-.42 + i * .28, -1.02, 1.08), (-.42 + i * .28, -.8, 1.08), .132, "brass", seg=16)) for i in range(4)]; g.mirror(lambda: g.box((.66, -.45, 1.02), (.10, 1.3, .36), "trim", b=.03))
    g.stripes(.94, -1.0, .1, .8, .3); g.tag("MAW", .94, .56, .32, .18); g.vent((0, -1.66, 0), 1.0, .8, 8); g.box((0, -.3, -.92), (1.1, 1.6, .30), "frame", b=.06)


def hive(g):        # 蜂巢導彈：十二格六角艙、掀蓋
    g.recv(-1.35, .55, .74, -.70, .74, "trim"); g.trun(.88, .42); g.recv(.30, 2.55, 1.02, -.86, 1.02, size=1.0, fr=.96, rr=.90, ch=.14, nose=.08); g.box((0, 2.62, .08), (1.92, .14, 1.76), "frame", b=.06)
    for z in (-.47, .08, .63):
        for i in range(4): x = (i - 1.5) * .47; g.lathe([(.155, -.5), (.155, -.02), (.175, .02), (.235, .02), (.235, -.10), (.215, -.5)], "gun", at(x, 2.80, z) @ rx(-PI / 2) @ rz(PI / 6), 6, smooth=10); g.rod((x, 2.25, z), (x, 2.40, z), .17, "dark", seg=6, bev=.002); g.missile(x, 2.52, z, .115, .3, "ceramic", "acc"); g.muz.append((x, 2.82, z))
    for q in (1, -1): g.push(at(0, 0, .08) @ ry(0 if q > 0 else PI)); g.push(at(0, 2.62, .96) @ rx(.95)); g.slab([(0, 0), (.80, .0), (.86, .06), (.80, .13), (0, .13)], 1.80, "skin", b=.03); g.box((0, .42, .15), (1.5, .58, .05), "trim", b=.012); [g.box((x, .42, .185), (.08, .62, .05), "gun", b=.01) for x in (-.5, 0, .5)]; [g.bolt((x, y, .17), Z, .026, "steel") for x in (-.68, -.25, .25, .68) for y in (.2, .64)]; g.box((0, .10, -.03), (1.7, .1, .08), "steel", b=.01); g.pop(); g.mirror(lambda: g.ram((.80, 2.1, 1.00), (.80, 2.86, 1.22), .05)); g.pop()
    g.mirror(lambda: (g.flue((.38, -1.2, .1), (.44, -1.80, .1), .24), g.hose((.5, -1.2, .5), (.85, -.9, .7), (.9, -.2, .7), (.85, .4, .6), r=.06), g.box((1.09, 1.4, .1), (.05, .8, .5), "trim", b=.02))); g.stripes(1.12, 1.4, .1, .7, .34); g.tag("HIVE", 1.08, .72, .52, .15); g.push(at(0, .25, 1.12)); g.box((0, 0, -.06), (.6, .8, .14), "frame", b=.03); g.lathe([(0, 0), (.32, 0), (.32, .16), (.22, .26), (0, .28)], "ceramic", at(0, 0, 0), 24); g.pop(); g.box((0, -.3, -.80), (1.0, 1.6, .26), "frame", b=.05)


def rail(g):        # 長弧磁軌：雙長軌、電容排
    g.recv(-1.75, .85, .68, -.70, .70); g.trun(.68)
    for q in (1, -1):
        g.push(ry(0 if q > 0 else PI)); g.slab([(.7, .13), (6.2, .13), (6.55, .17), (6.45, .34), (5.6, .44), (1.2, .60), (.7, .56)], .46, "skin", b=.05); g.slab([(.7, .11), (6.4, .11), (6.4, .19), (.7, .19)], .30, "copper", b=.01)
        for i in range(6): y = 1.35 + i * .82; h = .60 - (y - 1.2) * .036; g.box((0, y, h + .02), (.58 - i * .02, .34, .16), "trim" if i % 2 else "acc", b=.04); g.mirror(lambda: g.box((.27, y + .4, .30), (.05, .20, .20), "steel", b=.015))
        g.pop()
    g.box((0, 3.5, 0), (.10, 5.4, .15), "glow", b=.01); [g.mirror(lambda: g.slab([(y - .14, -.50 + i * .02), (y + .14, -.50 + i * .02), (y + .14, .50 - i * .02), (y - .14, .50 - i * .02)], .09, "frame", o=(.33 - i * .012, 0, 0), b=.02)) for i, y in enumerate((1.75, 2.57, 3.39, 4.21, 5.03, 5.85))]; g.muz.append((0, 6.55, 0))
    g.mirror(lambda: ([g.cage((.52, -1.45 + i * .52, .70), (.52, -1.45 + i * .52, 1.24), .20) for i in range(4)], g.fins((.80, -.95, .05), (.22, 1.0, .85), 9), g.pipe([(.52, .3, 1.0), (.56, .75, 1.0), (.36, 1.15, .74)], .06, "copper"), g.hose((.5, -1.7, .3), (.72, -2.0, 0), (.5, -1.6, -.7), r=.06))); g.box((0, -.65, .76), (1.44, 2.1, .14), "frame", b=.03); g.box((0, -.5, -.86), (.9, 1.8, .34), "trim", b=.06); g.vent((0, -1.80, 0), .8, .7, 8, hot=True); g.tag("195", .76, .46, .22, .20); g.stripes(.76, .46, -.18, .56, .22)


def plague(g):      # 黑潮蝕砲：四聯發射管夾毒槽
    g.recv(-1.55, .75, .78, -.74, .66); g.trun(.78); g.cage((0, .1, .92), (0, 2.6, .92), .34, n=8); g.box((0, .5, .66), (.6, 1.6, .16), "frame", b=.04)
    for x in (-.38, .38):
        for z in (-.38, .30): g.rod((x, .7, z), (x, 1.3, z), .31, "frame", seg=24); g.tube((x, 1.2, z), (x, 3.75, z), .255, .19, "gun", 24, depth=.9); [g.rod((x, y, z), (x, y + .10, z), .295, "copper", seg=24, bev=.02) for y in (1.5, 1.85, 2.2)]; g.tube((x, 3.45, z), (x, 3.95, z), .32, .20, "dark", 24, depth=.3); g.rod((x, 3.42, z), (x, 3.52, z), .345, "steel", seg=24); g.rod((x, 3.45, z), (x, 3.50, z), .185, "glow", seg=18, bev=.002); g.muz.append((x, 3.95, z)); g.hose((x * .3, 2.3, .85), (x * .8, 2.6, .8), (x * 1.0, 2.6, z + .45), (x, 2.45, z + .24), r=.055)
    g.recv(2.65, 3.25, .84, -.80, .72, "skin", size=1.0, fr=.96, rr=.96); g.mirror(lambda: (g.plate(.88, [(.8, -.72), (2.5, -.60), (2.5, .52), (.8, .64)], "skin", .10), g.tank((.50, -1.60, .90), (.50, -.20, .90), .28, "trim"), g.hose((.5, -.1, .9), (.5, .2, 1.05), (.25, .35, 1.0), r=.07))); g.box((0, 1.6, -.02), (.2, 2.4, 1.2), "frame", b=.04); g.vent((0, -1.60, -.05), .95, .8, 8); g.stripes(.86, -.95, .1, .8, .3); g.tag("X4", .98, 1.65, .0, .24); g.box((0, -.3, -.88), (1.0, 1.7, .3), "acc", b=.06)


def inferno(g):     # 煉獄噴焰：三噴嘴、爐心與大燃料罐
    g.recv(-1.10, .95, .74, -.72, .50); g.trun(.74); g.mirror(lambda: g.tank((.40, -1.75, .84), (.40, .55, .84), .37, "acc")); g.box((0, -.55, .56), (1.3, 1.5, .18), "frame", b=.04); g.push(at(0, 0, .84)); [g.box((0, y, 0), (1.66, .14, .86), "frame", b=.06) for y in (-1.2, -.1)]; g.pop()
    for i, (x, z) in enumerate(((0, .30), (-.44, -.30), (.44, -.30))):
        g.rod((x, .9, z), (x, 1.7, z), .30, "frame", seg=28); g.tube((x, 1.55, z), (x, 3.45, z), .325, .26, "gun", 28, depth=.8)
        for j in range(7):
            for a in range(8): q = a * PI / 4 + (j % 2) * PI / 8; c = V((math.cos(q), 0, math.sin(q))); p = V((x, 1.80 + j * .22, z)); g.rod(p + c * .29, p + c * .331, .052, "rubber", seg=8, bev=.002)
        g.lathe([(.16, 0), (.26, 0), (.43, .60), (.43, .74), (.36, .74), (.16, .08)], "dark", at(x, 3.38, z) @ rx(-PI / 2), 28); g.rod((x, 3.46, z), (x, 3.52, z), .19, "heat", seg=18, bev=.002); g.muz.append((x, 4.12, z)); g.pipe([(x, .8, z + .2), (x * 1.3, 1.3, z + .42), (x * 1.2, 1.75, z + .36)], .07, "copper"); g.tube((x + .16, 3.0, z + .36), (x + .10, 3.85, z + .40), .055, .032, "copper", 12)
    for y in (1.62, 2.55, 3.15): g.lathe([(.66, -.08), (.86, -.08), (.90, -.04), (.90, .04), (.86, .08), (.66, .08)], "skin" if y > 2 else "steel", at(0, y, -.06) @ rx(PI / 2) @ rz(PI / 6), 6, smooth=15)
    g.mirror(lambda: (g.hose((.40, .6, .84), (.62, 1.0, .80), (.60, 1.4, .4), r=.08), g.flue((.45, -.95, -.1), (.52, -1.75, .0), .20))); g.vent((0, -1.14, -.15), .5, .6, 6, hot=True); g.stripes(.82, -.60, .05, .7, .28); g.tag("HELL", .82, .62, .06, .16); g.box((0, 0, -.84), (.95, 1.7, .28), "trim", b=.05)


def null(g):        # 歸零電磁砲：收斂三環加速器
    g.recv(-1.70, .55, .74, -.74, .76); g.trun(.74); g.ball((0, 1.25, 0), .46); g.lathe([(0, 0), (.62, 0), (.70, .10), (.70, .30), (.48, .48), (.30, .50), (0, .30)], "frame", at(0, .45, 0) @ rx(-PI / 2), 32)
    for y, R in ((1.25, .98), (2.45, .80), (3.55, .62)):
        g.lathe([(R - .14, -.16), (R + .02, -.17), (R + .10, -.09), (R + .10, .09), (R + .02, .17), (R - .14, .16)], "skin", at(0, y, 0) @ rx(PI / 2), 40, smooth=30); g.lathe([(R - .17, -.09), (R - .12, -.09), (R - .12, .09), (R - .17, .09)], "glow", at(0, y, 0) @ rx(PI / 2), 40)
        for i in range(8): g.push(at(0, y, 0) @ ry(i * PI / 4)); g.box((0, 0, R + .09), (.26, .42, .12), "acc" if i % 4 == 0 else "trim", b=.03); g.bolt((0, .13, R + .15), Z, .026, "steel"); g.bolt((0, -.13, R + .15), Z, .026, "steel"); g.pop()
    for i in range(4): g.push(ry(i * PI / 2 + PI / 4)); g.slab([(.35, .55), (1.2, .92), (3.6, .56), (4.6, .24), (4.7, .34), (3.7, .76), (1.2, 1.14), (.35, .85)], .20, "gun", b=.04); g.coil((0, 1.62, .78), (0, 2.12, .72), .10, 4); g.slab([(4.2, .32), (4.95, .10), (4.75, .32), (4.3, .42)], .14, "steel", b=.03); g.pop()
    g.rod((0, 1.6, 0), (0, 4.1, 0), .09, "glow", r1=.04, seg=14); g.muz.append((0, 4.95, 0)); g.mirror(lambda: (g.cage((.38, -1.5, .98), (.38, .1, .98), .26), g.fins((.86, -.95, 0), (.22, 1.1, .95), 9), g.pipe([(.38, .12, .98), (.46, .5, 1.05), (.5, .95, .92)], .07, "copper"))); g.box((0, -.7, .80), (1.3, 1.8, .14), "frame", b=.03); g.box((0, -.6, -.90), (1.0, 1.7, .34), "acc", b=.06); g.vent((0, -1.75, 0), .85, .8, 8, hot=True); g.tag("NULL", .82, .22, .30, .15)


def sunlance(g):    # 日矛光束：花瓣聚光鏡、長鏡筒
    g.recv(-1.70, .75, .72, -.72, .74); g.trun(.72); g.rod((0, .7, 0), (0, 1.2, 0), .56, "frame", seg=32, bev=.05); g.cage((0, 1.15, 0), (0, 2.65, 0), .42, n=8); g.rod((0, 2.6, 0), (0, 4.7, 0), .29, "gun", r1=.24, seg=28)
    for y, R in ((2.75, .46), (3.35, .41), (3.95, .37)): g.lathe([(.26, 0), (R, .02), (R + .03, .08), (R + .03, .26), (R, .32), (.26, .34)], "skin", at(0, y, 0) @ rx(-PI / 2), 12, smooth=15); g.rod((0, y + .40, 0), (0, y + .47, 0), R * .88, "glow", seg=24, bev=.004)
    for i in range(6):
        g.push(ry(i * PI / 3 + PI / 6)); g.slab([(1.15, .52), (1.45, .60), (2.05, 1.12), (2.55, 1.30), (2.60, 1.20), (2.20, .92), (1.60, .46)], .34, "trim", b=.04); g.slab([(1.60, .66), (2.05, 1.03), (2.48, 1.20), (2.44, 1.10), (2.12, .90), (1.66, .56)], .52, "copper", b=.02); g.rod((0, 2.45, 1.18), (0, 3.35, .44), .035, "steel", seg=10); g.box((0, 2.56, 1.25), (.22, .10, .16), "acc", b=.03); g.pop()
    g.lens(0, 0, 5.15, .30); g.lathe([(.40, 0), (.50, .02), (.50, .30), (.40, .32)], "acc", at(0, 4.55, 0) @ rx(-PI / 2), 12, smooth=15)
    for i in range(4): g.push(ry(i * PI / 2 + PI / 4)); g.slab([(4.6, .44), (5.1, .46), (5.55, .30), (5.60, .38), (5.1, .60), (4.6, .56)], .16, "steel", b=.03); g.pop()
    g.muz.append((0, 5.5, 0)); g.mirror(lambda: (g.cage((.36, -1.5, .96), (.36, .2, .96), .25), g.fins((.84, -.95, 0), (.22, 1.1, .9), 9), g.hose((.36, .3, .96), (.5, .7, .92), (.45, 1.0, .5), r=.07))); g.box((0, -.65, .78), (1.2, 1.9, .14), "frame", b=.03); g.box((0, -.5, -.88), (1.0, 1.7, .34), "trim", b=.06); g.vent((0, -1.75, 0), .85, .8, 8, hot=True); g.tag("SOL", .80, .40, .26, .18); g.stripes(.80, .40, -.18, .5, .22)


# ================= 塗裝：主色、副色、點綴 =================
PAINT = dict(
    bamboo=("#4f5546", "#3c4238", "#865224"), cracker=("#773726", "#4a3a34", "#9a7b32"), buck=("#5f5c52", "#3e3c38", "#6d2c21"), needle=("#7a8386", "#3f4a50", "#2a5460"), glaze=("#41403e", "#333230", "#904922"), trio=("#5c634e", "#454b3c", "#8e6b2b"),
    lob=("#686150", "#4c4638", "#7c3b23"), swarm=("#907935", "#3a3834", "#824022"), spit=("#40493f", "#333a34", "#687634"), bolas=("#4c555f", "#363e47", "#94876d"), static=("#3f475b", "#2e3444", "#826935"), stitch=("#b3b1a8", "#4a4458", "#523d6c"),
    beads=("#525b48", "#3d4437", "#8e6026"), kite=("#6c7268", "#444a44", "#883525"), shard=("#775d3e", "#4a3f30", "#783423"), volley=("#5d4f40", "#443a30", "#945325"), jade=("#919997", "#3e5054", "#2b5f63"), hammer=("#494c4f", "#3a3d41", "#914924"),
    torch=("#4d342c", "#3a2e2a", "#945523"), quasar=("#394e67", "#2c3a4c", "#918e84"), tesla=("#424a59", "#303644", "#8e7133"), blight=("#505640", "#3c4230", "#7d8235"), gaff=("#384e51", "#2c3c40", "#945729"), drill=("#5b2a29", "#3a2828", "#94876d"),
    bell=("#515349", "#3e4038", "#884123"), rain=("#5b5f4a", "#44483a", "#685c32"), tempest=("#424548", "#343739", "#946c24"), dragon=("#2c425f", "#26323f", "#88867c"), pike=("#777265", "#4c4a44", "#763424"), maw=("#5b3529", "#40322c", "#8e6f30"),
    hive=("#676b61", "#46483f", "#8e4a25"), rail=("#9e9e99", "#45404f", "#483865"), plague=("#363c31", "#2c3028", "#6e7c35"), inferno=("#352f2d", "#2e2a29", "#8e4022"), null=("#a6a9ac", "#3c4458", "#3f4c7c"), sunlance=("#b5ad98", "#5a4a34", "#886a2d"))


def rig(d):
    """js/gunrig.js：由 tools/src/gunrig/*.json 重組，槍口座標已換成遊戲座標 (x, z, -y)"""
    L = [f"  {json.dumps(k)}: {(d / f'{k}.json').read_text()}," for k in SPEC if (d / f"{k}.json").exists()]
    (ROOT / "js/gunrig.js").write_text("/* 由 tools/blender/guns.py 產生，勿手改。單位是未乘 GUN_SCALE 的模型座標。spin 是轉管零件的軸心位移 */\nexport const GUNRIG = {\n" + "\n".join(L) + "\n};\n")


MAXL = {"L": 3.35, "M": 4.55, "H": 6.6}; LONG = dict(stitch=3.9, pike=7.3, rail=7.0, gaff=4.9)


def squeeze(size, i, g, obs):
    """總長超過級別上限時，只沿 Y 壓縮機匣之前的部分，側面圓件不變形"""
    ys = [v.co.y for o in obs for v in o.data.vertices]; a = {"L": .95, "M": 1.25, "H": 1.6}[size]; T = LONG.get(i, MAXL[size]); f = (T + min(ys) - a) / (max(ys) - a)
    if f >= 1: return
    S = lambda y: y if y < a else a + (y - a) * f
    for o in obs:
        for v in o.data.vertices: v.co.y = S(v.co.y)
        o.data.update()
    g.muz[:] = [(x, S(y), z) for x, y, z in g.muz]


def fit(obs, res, samples, path, col):
    """3/4 視角，依頂點自動取景，透明底"""
    sc = bpy.context.scene; w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; e = w.node_tree.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(str(ROOT / "tools/src/cc0/sky/belfast_sunset_puresky.hdr")); bg = w.node_tree.nodes["Background"]; w.node_tree.links.new(e.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .75
    for rot, en, c in (((.75, .35, .35), 4.4, (1, .90, .76)), ((1.2, 0, 1.6), 2.4, (.66, .80, 1)), ((1.25, 0, -2.4), 2.6, (.7, .82, 1))): l = bpy.data.lights.new("s", "SUN"); l.energy = en; l.angle = .06; l.color = c; o = bpy.data.objects.new("s", l); o.rotation_euler = rot; sc.collection.objects.link(o)
    pts = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]; c = bpy.data.cameras.new("c"); c.lens = 70; co = bpy.data.objects.new("c", c); sc.collection.objects.link(co); sc.camera = co; sc.render.resolution_x, sc.render.resolution_y = res; co.rotation_euler = (-V((.86, .62, .34))).to_track_quat("-Z", "Y").to_euler(); bpy.context.view_layer.update()
    loc, _ = co.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), [v for p in pts for v in p]); co.location = V(loc) + V((.86, .62, .34)).normalized() * .35
    sc.render.film_transparent = True; sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"; sc.render.filepath = str(path); bpy.ops.render.render(write_still=True)


# ================= 第二批：12 把（地雷、吸血、巡航、反彈、重力井、低溫、集束、彈道、恆星） =================
def saw(g, R, n=20, th=.05, mat="steel", hub=True):
    """圓鋸片：軸心沿局部 Z。齒前傾，盤面有減重槽與發光熱環"""
    st = 2 * PI / n; P = []
    for i in range(n):
        for r, a in ((.85, 0), (1.0, .16), (.985, .40), (.87, .72)): P.append((math.cos(i * st + a * st) * R * r, math.sin(i * st + a * st) * R * r))
    g.slab(P, th, mat, u=X, v=Y, b=th * .22, seg=1)
    for q in (1, -1):
        m = M.Identity(4) if q > 0 else rx(PI)
        g.lathe([(R * .70, th * .48), (R * .74, th * .48), (R * .74, th * .66), (R * .70, th * .66), (R * .70, th * .48)], "glow", m, 40)
        if hub: g.lathe([(R * .40, th * .4), (R * .40, th * .9), (R * .34, th * 1.2), (R * .16, th * 1.2), (R * .14, th * 1.8), (0, th * 1.8)], "gun", m, 28); g.bolts((0, 0, q * th * 1.1), (0, 0, q), R * .26, 6, R * .035, "steel")
        for i in range(6): g.push(m @ rz(i * PI / 3)); g.box((R * .55, 0, th * .5), (R * .20, R * .13, th * .12), "dark", b=.003); g.pop()


def cmis(g, r, L, body="mark", band="acc", nose="skin", wing=1.0, sweep=.55, fins=4, intake=True):
    """巡航彈：尾端在原點、彈頭朝 +Y。後掠翼、進氣道、導引頭玻璃、尾噴口"""
    A = rx(-PI / 2); y = lambda t: L * t
    g.lathe([(0, y(.03)), (r * .62, y(.03)), (r * .78, y(.06)), (r * .97, y(.15)), (r * .97, y(.20))], "frame", A, 24); g.lathe([(r, y(.20)), (r, y(.66))], body, A, 24); g.lathe([(r * 1.0, y(.66)), (r * 1.03, y(.665)), (r * 1.03, y(.705)), (r, y(.71))], band, A, 24)
    g.lathe([(r, y(.71)), (r, y(.80)), (r * .90, y(.875)), (r * .66, y(.94)), (r * .50, y(.965))], nose, A, 24); g.lathe([(r * .54, y(.960)), (r * .54, y(.972)), (r * .46, y(.975))], "glow", A, 24); g.lathe([(r * .48, y(.968)), (r * .36, y(.988)), (r * .18, y(.998)), (0, y(1))], "glass", A, 20)
    for t in (.235, .43, .60): g.lathe([(r * .99, y(t)), (r * 1.025, y(t) + r * .03), (r * 1.025, y(t) + r * .13), (r * .99, y(t) + r * .16)], "steel" if t < .5 else band, A, 24)
    g.tube((0, y(.05), 0), (0, -r * .28, 0), r * .56, r * .44, "dark", 20, r1=r * .66); g.rod((0, y(.035), 0), (0, y(.028), 0), r * .42, "glow", seg=18, bev=.002)
    for i in range(fins): g.push(ry(PI / 4 + i * 2 * PI / fins)); g.slab([(y(.02), r * .7), (y(.17), r * .9), (y(.12), r * 2.0), (y(.04), r * 2.05)], r * .10, band, b=r * .025); g.pop()
    if wing:
        def w(): g.slab([(y(.34), r * .92), (y(.52), r * .92), (y(.52) - L * .16 * sweep * 1.4, r * (1 + 2.1 * wing)), (y(.43) - L * .16 * sweep * 1.5, r * (1 + 2.1 * wing))], r * .11, nose, v=X, b=r * .03); g.box((r * (1 + 2.1 * wing), y(.45) - L * .16 * sweep * 1.4, 0), (r * .10, L * .10, r * .22), band, b=r * .02); g.slab([(y(.33), r * .85), (y(.54), r * .85), (y(.52), r * 1.12), (y(.35), r * 1.12)], r * .26, "frame", v=X, b=r * .05)
        g.mirror(w)
    if intake: g.box((0, y(.40), -r * 1.02), (r * .86, L * .24, r * .46), nose, b=r * .10, ty=.8); g.box((0, y(.525), -r * 1.06), (r * .66, r * .10, r * .28), "dark", b=.004)
    for t in (.29, .50): g.mirror(lambda: g.box((r * .72, y(t), r * .72), (r * .05, r * .8, r * .36), "trim", b=.004, rot=(0, PI / 4, 0)))


def caltrop(g):     # 撒菱：地雷轉鼓外露、寬口拋射筒
    def mine(r):
        g.lathe([(0, -r * .5), (r * .62, -r * .5), (r, -r * .18), (r, r * .18), (r * .62, r * .5), (0, r * .5)], "acc", seg=8, smooth=15); g.lathe([(r * .34, r * .48), (r * .34, r * .62), (0, r * .66)], "glow", seg=14); g.lathe([(r * .98, -r * .07), (r * 1.06, -r * .05), (r * 1.06, r * .05), (r * .98, r * .07)], "steel", seg=24)
        for i in range(8): a = i * PI / 4 + PI / 8; g.rod((math.cos(a) * r * .9, math.sin(a) * r * .9, 0), (math.cos(a) * r * 1.42, math.sin(a) * r * 1.42, 0), r * .13, "steel", r1=r * .02, seg=8, bev=.002)
    g.recv(-.85, .50, .36, -.44, .22); g.trun(.36); g.push(at(0, -.12, .52)); g.lathe([(0, -.40), (.16, -.40), (.16, .40), (0, .40)], "gun", ry(PI / 2), 20)
    for i in range(7): g.push(rx(i * 2 * PI / 7 + .3) @ at(0, 0, .29)); g.push(ry(PI / 2)); mine(.125); g.pop(); g.pop()
    for q in (-1, 1): g.lathe([(.12, 0), (.40, 0), (.43, .02), (.43, .06), (.36, .08), (.12, .08)], "skin" if q > 0 else "trim", at(q * .26, 0, 0) @ ry(PI / 2 * q), 14, smooth=15); g.bolts((q * .34, 0, 0), (q, 0, 0), .30, 7, .022, "steel"); g.lathe([(0, 0), (.13, 0), (.13, .05), (0, .06)], "steel", at(q * .34, 0, 0) @ ry(PI / 2 * q), 20)
    g.pop(); g.mirror(lambda: g.slab([(-.5, .16), (.26, .16), (.06, .58), (-.30, .58)], .06, "frame", o=(.375, 0, 0), b=.012))
    g.rod((0, .45, -.04), (0, .80, -.04), .27, "frame", seg=28); g.tube((0, .75, -.04), (0, 1.72, -.04), .29, .235, "gun", 28, depth=.62); [g.lathe([(.28, -.06), (.36, -.05), (.36, .05), (.28, .06)], "skin" if i % 2 else "acc", at(0, .92 + i * .24, -.04) @ rx(PI / 2), 8, smooth=15) for i in range(3)]
    g.tube((0, 1.62, -.04), (0, 1.90, -.04), .31, .25, "steel", 28, depth=.24, r1=.40); [(g.push(at(0, 0, -.04) @ ry(i * PI / 2 + PI / 4)), g.slab([(1.40, .30), (1.86, .40), (2.02, .46), (1.96, .33), (1.45, .24)], .09, "acc", b=.014), g.pop()) for i in range(4)]
    g.push(at(0, 1.66, -.04) @ rx(-PI / 2)); mine(.150); g.pop(); g.muz.append((0, 1.92, -.04)); g.pipe([(.12, .3, .30), (.16, .62, .38), (.10, .95, .28)], .03, "copper"); g.recoil(.25, -.32, .35, 1.42, .05); g.stripes(.415, -.56, -.20, .36, .13); g.tag("MINE", .405, -.56, .06, .11); g.vent((0, -.88, -.1), .36, .3, 4)


def leech(g):       # 虹吸：血清罐、脈動軟管、三顆獠牙吸口
    g.recv(-.90, .50, .30, -.38, .28); g.trun(.30); g.mirror(lambda: (g.cage((.19, -.86, .46), (.19, .10, .46), .165, n=6), g.box((.19, -.40, .28), (.18, .8, .08), "frame", b=.014)))
    g.rod((0, .45, -.02), (0, 1.00, -.02), .22, "frame", seg=28); g.cage((0, .95, -.02), (0, 1.70, -.02), .19, n=8, bar="copper")
    for i in range(7): g.lathe([(.12, -.025), (.255 - i * .008, -.02), (.255 - i * .008, .02), (.12, .025)], "trim" if i % 2 else "steel", at(0, .52 + i * .075, -.02) @ rx(PI / 2), 28)
    def hose(q):                                      # 波紋管：從罐頭彎到吸口
        P = [V((q * .19, .14, .46)), V((q * .30, .55, .50)), V((q * .40, 1.0, .30)), V((q * .32, 1.45, .10)), V((q * .20, 1.70, .02))]; g.pipe(P, .062, "rubber", 12, 8)
        for i in range(16): u = i / 15 * 3.999; j = int(u); t = u - j; a, b, c, d = [P[max(0, min(4, j + k))] for k in (-1, 0, 1, 2)]; p = .5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); g.lathe([(.055, -.014), (.082, -.010), (.082, .010), (.055, .014)], "copper" if i % 5 == 0 else "gun", M.Translation(p) @ (c - a).to_track_quat("Z", "Y").to_matrix().to_4x4(), 14)
    hose(1); hose(-1); g.lathe([(0, 0), (.24, 0), (.33, .08), (.33, .22), (.26, .30), (.20, .30), (.17, .16), (0, .16)], "skin", at(0, 1.66, -.02) @ rx(-PI / 2), 12, smooth=15); g.lens(0, -.02, 2.04, .13); g.muz.append((0, 2.42, -.02))
    for i in range(3):
        g.push(at(0, 0, -.02) @ ry(i * 2 * PI / 3)); g.slab([(1.68, .24), (1.90, .40), (2.20, .43), (2.52, .30), (2.74, .07), (2.46, .20), (2.20, .28), (1.96, .27)], .13, "skin", b=.024); g.slab([(2.12, .27), (2.44, .19), (2.80, .01), (2.50, .27), (2.20, .36)], .06, "steel", b=.010); g.slab([(1.90, .405), (2.20, .440), (2.18, .475), (1.92, .445)], .05, "glow", b=.006); g.rod((-.09, 1.88, .33), (.09, 1.88, .33), .05, "steel", seg=14); g.pop()
    for i in range(3): g.push(at(0, 0, -.02) @ ry(i * 2 * PI / 3 + PI / 3)); g.slab([(1.86, .24), (2.05, .28), (2.30, .17), (2.10, .20)], .05, "steel", b=.008); g.pop()
    g.box((0, -.2, -.48), (.34, .9, .20), "acc", b=.03); g.mirror(lambda: g.fins((.36, -.50, -.02), (.12, .44, .34), 6)); g.tag("VITA", .345, .30, .02, .10); g.hose((.1, -.86, .1), (.14, -1.06, -.1), (.1, -.8, -.42))


def wisp(g):        # 鬼火：三枚小型巡航彈掛在三叉導軌上
    g.recv(-.92, .30, .32, -.36, .34); g.trun(.32); g.lathe([(0, 0), (.34, 0), (.42, .06), (.42, .18), (.32, .28), (0, .28)], "frame", at(0, .24, .0) @ rx(-PI / 2), 6, smooth=15); g.rod((0, .4, 0), (0, 1.86, 0), .085, "gun", seg=18)
    g.lathe([(.08, 0), (.17, .02), (.17, .12), (.08, .16)], "steel", at(0, 1.72, 0) @ rx(-PI / 2), 18); g.rod((0, 1.86, 0), (0, 1.93, 0), .07, "glow", seg=16, bev=.01)
    for i in range(3):
        a = i * 2 * PI / 3; g.push(ry(a)); g.box((0, 1.10, .155), (.10, 1.44, .10), "trim", b=.014); g.box((0, 1.10, .215), (.05, 1.40, .04), "copper", b=.006); [g.box((0, y, .10), (.13, .12, .16), "frame", b=.014) for y in (.62, 1.10, 1.58)]
        g.push(at(0, .52, .375)); cmis(g, .118, 1.72, "mark", "acc", "skin", wing=.62, sweep=.8, fins=3, intake=False); g.pop(); g.muz.append(tuple(ry(a) @ V((0, 2.24, .375)))); [g.slab([(-.17, -.02), (-.17, .16), (-.12, .21), (-.12, .02), (.12, .02), (.12, .21), (.17, .16), (.17, -.02)], .08, "steel", o=(0, y, .235), u=X, v=Z, b=.010) for y in (.98, 1.42)]; g.pop()
    g.tube((0, .10, 0), (0, .48, 0), .58, .52, "skin", 12, depth=.30); [(g.push(ry(i * PI / 3 + PI / 6)), g.box((0, .28, .575), (.20, .26, .05), "acc" if i % 2 else "trim", b=.012), g.pop()) for i in range(6)]
    g.sight(0, -.45, .36, .95); g.cage((0, -.80, -.46), (0, .02, -.46), .11); g.box((0, -.4, -.36), (.26, .8, .08), "frame", b=.014); g.tag("WISP", .36, -.62, .06, .11); g.vent((0, -.95, .02), .36, .32, 5, hot=True); g.mirror(lambda: g.hose((.2, -.9, .15), (.34, -1.08, 0), (.22, -.8, -.3)))


def anvil(g):       # 鐵砧：三門方膛尾重迫擊砲、砧座橫樑、後排備彈
    g.recv(-1.05, .30, .60, -.50, .34); g.trun(.60); g.push(at(0, .10, .10) @ rx(.19))
    for i, x in enumerate((-.42, 0, .42)):
        d = .20 if x == 0 else 0; g.box((x, .02, .16), (.40, .56, .56), "skin", b=.05); g.box((x, -.22, .16), (.30, .16, .40), "steel", b=.03); g.box((x, .06, .46), (.22, .34, .08), "acc", b=.02); g.rod((x, .28, .16), (x, .62, .16), .205, "frame", seg=24, bev=.03); g.tube((x, .55, .16), (x, 1.92 + d, .16), .180, .140, "gun", 28, depth=.8); [g.rod((x, y, .16), (x, y + .06, .16), .205, "copper" if j == 1 else "steel", seg=24, bev=.01) for j, y in enumerate((.72, .86, 1.0))]
        b0 = 1.66 + d; g.tube((x, b0, .16), (x, b0 + .46, .16), .215, .146, "dark", 28, depth=.3); [g.box((x, b0 + .09 + j * .15, .16), (.47, .07, .47), "gun" if j < 2 else "steel", b=.03) for j in range(2)]; g.tube((x, b0 + .36, .16), (x, b0 + .48, .16), .25, .150, "steel", 28, depth=.12); g.rod((x, b0 + .10, .16), (x, b0 + .20, .16), .11, "heat", r1=.05, seg=14); g.muz.append(tuple(g.stack[-1] @ V((x, b0 + .48, .16))))
    g.slab([(-.80, -.26), (.80, -.26), (.92, .02), (.70, .10), (.66, .44), (-.66, .44), (-.70, .10), (-.92, .02)], .34, "skin", o=(0, 1.26, .12), u=X, v=Z, b=.04); g.slab([(-.70, -.20), (.70, -.20), (.60, .36), (-.60, .36)], .38, "trim", o=(0, 1.26, .12), u=X, v=Z, b=.02); g.mirror(lambda: (g.box((.80, 1.26, .10), (.10, .22, .14), "hazard", b=.02), [g.bolt((dx, 1.455, z), Y, .028, "steel") for dx, z in ((.60, -.06), (.56, .40), (.21, .42))]))
    g.box((0, .75, -.18), (.94, 1.30, .16), "frame", b=.03); g.pop(); g.mirror(lambda: (g.ram((.40, .02, -.40), (.40, 1.16, .02), .085), g.slab([(-.62, .10), (.52, .10), (.46, .62), (.10, .74), (-.44, .52)], .09, "trim", o=(.70, 0, 0), b=.02)))
    [(g.push(at(x, -.86, .52) @ rx(PI / 2 - .30)), g.missile(0, .34, 0, .105, .52, "brass", "acc"), g.pop()) for x in (-.36, -.12, .12, .36)]; g.box((0, -.80, .40), (1.0, .34, .16), "frame", b=.03); g.mirror(lambda: g.box((.53, -.84, .60), (.06, .30, .42), "trim", b=.02)); g.box((0, -.25, -.58), (.74, 1.0, .20), "acc", b=.04); g.stripes(.67, -.62, -.06, .46, .20); g.tag("A330", .66, .22, -.30, .13); g.vent((0, -1.08, -.12), .7, .42, 5)


def ripsaw(g):      # 裂鋸：外露鋸片彈鼓、水平夾軌上待發的大鋸片
    g.recv(-1.10, .55, .46, -.46, .30); g.trun(.46); g.push(at(0, -.18, .66)); g.rod((-.50, 0, 0), (.50, 0, 0), .11, "gun", seg=20)
    for i in range(5): g.push(at(-.32 + i * .16, 0, 0) @ ry(PI / 2) @ rz(i * .13)); saw(g, .56, 18, .05, "steel", hub=False); g.pop()
    for q in (-1, 1): g.push(at(q * .46, 0, 0)); g.slab([(-.62, -.42), (.52, -.42), (.30, -.04), (.17, .22), (-.17, .22), (-.34, -.04)], .08, "skin", b=.02); g.lathe([(0, 0), (.20, 0), (.20, .05), (.12, .08), (0, .08)], "steel", at(q * .04, 0, 0) @ ry(PI / 2 * q), 24); g.bolts((q * .10, 0, 0), (q, 0, 0), .145, 6, .022, "steel"); g.pop()
    g.box((0, -.52, .30), (.86, .10, .12), "acc", b=.02); g.pop(); g.slab([(.04, .30), (.44, .30), (1.02, .06), (.44, .06)], .80, "trim", b=.03)
    for q in (1, -1):                                 # 上下夾軌
        g.push(ry(0 if q > 0 else PI)); g.slab([(.50, .10), (2.10, .10), (2.42, .16), (2.30, .27), (.95, .36), (.50, .36)], .50, "skin", b=.035); g.slab([(.85, .355), (1.95, .295), (1.85, .37), (1.00, .42)], .26, "acc" if q > 0 else "trim", b=.02); g.box((0, 1.40, .095), (.36, 1.50, .03), "copper", b=.006); g.mirror(lambda: (g.rod((.26, 1.02, .15), (.26, 1.02, .32), .13, "gun", seg=20), g.rod((.26, 1.02, .30), (.26, 1.02, .37), .08, "steel", seg=16), g.box((.255, 1.62, .23), (.03, .62, .08), "glow", b=.006))); [g.bolt((x, y, .30 - (y - 1.2) * .05), Z, .026, "steel") for x in (-.19, .19) for y in (1.25, 2.02)]; g.pop()
    g.push(at(0, 1.86, 0)); saw(g, .74, 22, .075); g.pop(); g.mirror(lambda: (g.slab([(.55, -.13), (1.30, -.11), (1.30, .11), (.55, .13)], .16, "frame", o=(.40, 0, 0), b=.02), g.coil((.50, .62, 0), (.50, 1.10, 0), .125, 4), g.fins((.545, -.62, -.06), (.16, .56, .44), 7), g.slab([(.98, .46), (1.18, .60), (1.90, .92), (2.44, .72), (2.36, .64), (1.90, .80), (1.24, .50)], .10, "hazard", v=X, b=.018)))
    g.muz.append((0, 2.66, 0)); g.box((0, -.28, -.56), (.60, 1.1, .22), "acc", b=.04); g.tag("RIP", .51, .34, .14, .15); g.vent((0, -1.13, -.08), .56, .46, 6); g.mirror(lambda: g.hose((.3, -1.0, .1), (.44, -1.26, -.1), (.30, -.9, -.5), r=.04))


def vortex(g):      # 渦潮：三道扭轉的重力透鏡環，中心懸著黑核與吸積盤
    g.recv(-1.15, .40, .46, -.50, .48); g.trun(.46); g.lathe([(0, 0), (.50, 0), (.60, .10), (.60, .26), (.44, .42), (.20, .46), (0, .34)], "frame", at(0, .34, 0) @ rx(-PI / 2), 32); g.bolts((0, .60, 0), Y, .53, 14, .026, "steel"); g.rod((0, .7, 0), (0, 1.16, 0), .11, "glow", r1=.03, seg=18)
    def lens(y, R, tx_, tz_, k, mat):                  # 一道透鏡環：外殼分段、內圈發光、線圈骨
        g.push(at(0, y, 0) @ rx(tx_) @ rz(tz_)); g.lathe([(R - .10, -.10), (R + .03, -.11), (R + .09, -.05), (R + .09, .05), (R + .03, .11), (R - .10, .10)], mat, rx(PI / 2), 44, smooth=30); g.lathe([(R - .13, -.055), (R - .09, -.055), (R - .09, .055), (R - .13, .055), (R - .13, -.055)], "glow", rx(PI / 2), 44)
        for i in range(k): g.push(ry(i * 2 * PI / k)); g.box((0, 0, R + .07), (.20, .30, .12), "acc" if i % 3 == 0 else "trim", b=.025); g.box((0, 0, R - .12), (.09, .22, .07), "copper", b=.012); g.bolt((0, 0, R + .13), Z, .024, "steel"); g.pop()
        g.pop()
    lens(1.16, .72, .20, .16, 9, "skin"); lens(1.92, .66, -.10, -.26, 9, "trim"); lens(2.66, .52, .24, .10, 6, "skin")
    for i in range(3): g.helix(.62, 3.12, .82, .60, .42, i * 2 * PI / 3, .13, .12, "gun", 30); g.helix(.66, 3.08, .86, .64, .42, i * 2 * PI / 3 + .10, .035, .05, "copper", 30)
    for i in range(3): a = i * 2 * PI / 3 + .42 * 2 * PI; g.push(ry(-a + PI / 2)); g.slab([(2.86, .46), (3.16, .52), (3.58, .20), (3.50, .14), (3.14, .36)], .12, "steel", b=.022); g.pop()
    s = g.sub("spin", (0, 1.72, 0)); s.ball((0, 0, 0), .215, "glass", 32)
    s.push(rx(.42)); s.lathe([(.27, -.012), (.47, -.004), (.47, .004), (.27, .012), (.27, -.012)], "glow", rx(PI / 2) @ rx(.9), 48); s.lathe([(.495, -.016), (.525, -.016), (.525, .016), (.495, .016), (.495, -.016)], "steel", rx(PI / 2) @ rx(.9), 48); s.pop(); s.lathe([(.235, -.02), (.262, -.02), (.262, .02), (.235, .02), (.235, -.02)], "glow", rx(PI / 2), 40)
    g.heart = (0, 1.72, 0); g.muz.append((0, 3.58, 0)); g.mirror(lambda: (g.cage((.24, -1.02, .62), (.24, .16, .62), .165), g.fins((.545, -.60, 0), (.18, .66, .62), 7), g.pipe([(.24, .18, .62), (.36, .40, .66), (.44, .62, .44)], .042, "copper"))); g.box((0, -.42, .50), (.80, 1.1, .08), "frame", b=.02); g.box((0, -.35, -.62), (.60, 1.1, .26), "acc", b=.05); g.tag("MAEL", .52, .06, -.30, .12); g.vent((0, -1.18, 0), .56, .5, 6, hot=True)


def cruise(g):      # 尋路者：雙聯六角巡航艙、掀開的艙門、相控陣天線
    g.recv(-1.10, .60, .34, -.48, .46, "trim"); g.trun(.40, .33); g.box((0, .55, .02), (.60, 1.5, .34), "frame", b=.05)
    for q in (-1, 1):
        c = q * .60; g.push(at(c, 0, .02)); g.lathe([(0, -.78), (.30, -.78), (.46, -.64), (.50, -.5), (.50, 1.60), (.46, 1.70), (.385, 1.70), (.37, 1.62), (.37, .30), (0, .30)], "skin", rx(-PI / 2) @ rz(PI / 6), 6, smooth=15)
        for y in (-.42, .46, 1.42): g.lathe([(.47, -.07), (.555, -.055), (.555, .055), (.47, .07)], "frame" if y < 1 else "acc", at(0, y, 0) @ rx(-PI / 2) @ rz(PI / 6), 6, smooth=15)
        for a in (1, 2, 4, 5, 0, 3): g.push(ry(a * PI / 3 + PI / 6)); g.box((0, .02, .445), (.32, .62, .035), "trim" if a % 2 else "skin", b=.010); g.box((0, .94, .445), (.32, .58, .035), "skin" if a % 2 else "trim", b=.010); [g.bolt((x, y, .463), Z, .018, "steel") for x in (-.12, .12) for y in (-.22, .26, .72, 1.16)]; g.pop()
        g.push(at(0, .16, 0)); cmis(g, .235, 2.30, "mark", "acc", "skin", wing=0, fins=4, intake=False); g.pop(); g.lathe([(.265, 0), (.355, 0), (.355, .08), (.265, .08), (.265, 0)], "steel", at(0, 1.52, 0) @ rx(-PI / 2), 28); g.rod((0, 1.58, .345), (0, 1.64, .345), .03, "glow", seg=10); g.tube((0, -.70, 0), (0, -1.02, 0), .25, .20, "gun", 22, r1=.31); g.rod((0, -.90, 0), (0, -.88, 0), .21, "heat", seg=16, bev=.001); g.muz.append((c, 2.46, .02))
        for z in (1, -1):                             # 上下兩片艙門往外掀
            g.push(at(0, 1.68, .40 * z) @ (M.Identity(4) if z > 0 else ry(PI)) @ rx(.80)); g.slab([(0, -.27), (.10, -.30), (.46, -.17), (.50, 0), (.46, .17), (.10, .30), (0, .27)], .075, "skin", v=X, b=.016); g.slab([(.08, -.18), (.38, -.10), (.38, .10), (.08, .18)], .05, "acc", o=(0, 0, .03), v=X, b=.008); g.rod((-.22, 0, 0), (.22, 0, 0), .05, "steel", seg=14); g.pop()
        g.mirror(lambda: g.rod((.17, 1.36, .50), (.15, 1.90, .66), .024, "steel", seg=8)); g.pop()
    g.push(at(0, .12, .60) @ rx(-.30)); g.box((0, 0, 0), (.62, .14, .56), "frame", b=.03); g.box((0, .075, 0), (.52, .03, .46), "dark", b=.006); [g.box((-.18 + i * .12, .095, -.15 + j * .10), (.085, .02, .065), "glow", b=.003) for i in range(4) for j in range(4)]; g.rod((0, -.05, -.36), (0, -.05, -.1), .09, "steel", seg=16); g.pop()
    g.box((0, -.30, -.56), (.56, 1.1, .20), "acc", b=.04); g.vent((0, -1.13, 0), .44, .5, 6); g.tag("PATH", 1.155, .50, .02, .13); g.mirror(lambda: g.hose((.2, -1.0, .3), (.36, -1.15, .45), (.55, -.6, .50), r=.036))


def frost(g):       # 冰河：結霜冷媒罐、盤管換熱器、冰柱與極寒噴口
    material("rime", "#d3dfe6", rough=.80, wear=.25, rust=0, dust=0, bevel=.02); material("ice", "#a9d3e6", kind="rubber", rough=.10, rust=0, dust=0); rnd = random.Random(11)
    def lump(c, n, r, k=7):                            # 一片霜：扁的亂石狀結晶
        q = V(n).normalized().to_track_quat("Z", "Y")
        for i in range(k): a, d = rnd.uniform(0, 2 * PI), r * rnd.random() ** .6; w = r * rnd.uniform(.16, .38); g.lathe([(w, -.02), (w * .9, w * .30), (w * .45, w * .62), (0, w * .70)], "rime", M.Translation(V(c) + q @ V((math.cos(a) * d, math.sin(a) * d, 0))) @ q.to_matrix().to_4x4() @ rz(a), 6, smooth=50)
    def spike(p, d, L, r): g.rod(p, V(p) + V(d).normalized() * L, r, "ice", r1=r * .08, seg=6, bev=.002)
    g.recv(-1.45, .70, .72, -.74, .52); g.trun(.72)
    for x in (-.41, .41):                             # 罐體上半結霜
        g.tank((x, -1.55, .92), (x, .55, .92), .37, "ceramic"); g.lathe([(.386, -.62), (.392, -.55), (.392, .55), (.386, .62)], "rime", at(x, -.50, .92) @ rx(-PI / 2), 28, .25 * PI + PI, 1.75 * PI + PI); [lump((x, y, 1.30), (0, 0, 1), .22, 8) for y in (-1.15, -.55, .10)]; g.rod((x, -.52, .92), (x, -.44, .92), .405, "glow", seg=28, bev=.006); g.pipe([(x, .60, .92), (x * 1.1, .95, .96), (x * 1.1, 1.25, .78), (x, 1.50, .52)], .085, "rime", 12)
    g.box((0, -.5, .62), (1.34, 1.7, .16), "frame", b=.04); g.push(at(0, 0, .92)); [g.box((0, y, 0), (1.66, .13, .84), "frame", b=.06) for y in (-1.28, .22)]; g.pop()
    g.rod((0, .6, 0), (0, 1.30, 0), .56, "frame", seg=36, bev=.05); g.tube((0, 1.2, 0), (0, 3.45, 0), .34, .25, "gun", 32, depth=1.0); g.rod((0, 2.60, 0), (0, 2.66, 0), .245, "glow", seg=24, bev=.003)
    n = 96; g.pipe([(math.cos(i / n * 7 * 2 * PI) * .47, 1.38 + i / n * 1.55, math.sin(i / n * 7 * 2 * PI) * .47) for i in range(n + 1)], .062, "copper", 10, 1)      # 盤管
    for i in range(4): g.push(ry(i * PI / 2 + PI / 4)); g.box((0, 2.15, .56), (.15, 1.80, .10), "skin", b=.025); [g.box((0, y, .50), (.24, .12, .16), "frame", b=.02) for y in (1.38, 2.15, 2.92)]; lump((0, 1.80, .61), (0, 0, 1), .12, 5); g.pop()
    g.lathe([(.26, 0), (.44, 0), (.50, .10), (.46, .22), (.64, .86), (.68, 1.02), (.60, 1.02), (.55, .86), (.28, .16)], "skin", at(0, 3.05, 0) @ rx(-PI / 2), 16, smooth=20); g.lathe([(.655, 0), (.735, .02), (.735, .12), (.655, .14)], "steel", at(0, 3.92, 0) @ rx(-PI / 2), 32); g.lathe([(.44, 0), (.49, .10), (.49, .13), (.43, .03)], "glow", at(0, 3.60, 0) @ rx(-PI / 2), 32)
    for i in range(16): a = i * PI / 8; spike((math.cos(a) * .66, 4.02, math.sin(a) * .66), (math.cos(a) * .15, .55, -1), rnd.uniform(.10, .20) + .20 * max(0, -math.sin(a)), .045)
    for y in [1.30 + i * .155 for i in range(18)]: w = rnd.uniform(-.24, .24); spike((w, y, -.50 if y < 3.1 else -.52 - (y - 3.1) * .14), (w * .3, rnd.uniform(-.1, .1), -1), rnd.uniform(.16, .50), rnd.uniform(.035, .06))
    [spike((q * rnd.uniform(.60, .72), -1.2 + i * .26, -.70), (0, 0, -1), rnd.uniform(.10, .30), .035) for i in range(7) for q in (-1, 1)]; [lump((q * .20, 3.62, .52), (q * .3, -.5, 1), .20, 9) for q in (-1, 1)]; lump((0, 3.98, .72), (0, 0, 1), .16, 8); lump((0, 1.0, .56), (0, 0, 1), .24, 9); g.muz.append((0, 4.12, 0))
    g.mirror(lambda: (g.hose((.41, -1.6, .8), (.72, -1.85, .4), (.62, -1.5, -.4), r=.07), g.plate(.80, [(.55, -.42), (1.55, -.34), (1.75, 0), (1.55, .34), (.55, .42)], "skin", .10), g.slab([(.80, -.03), (1.42, -.03), (1.42, .03), (.80, .03)], .02, "glow", o=(.90, 0, 0), b=.004), g.fins((.82, -.95, -.05), (.20, .8, .7), 8))); g.box((0, -.3, -.88), (.96, 1.6, .28), "trim", b=.06); g.stripes(.80, .30, -.42, .5, .18); g.tag("-196", .80, .36, .30, .14); g.vent((0, -1.50, -.1), .85, .7, 7)


def kiku(g):        # 菊：雙管集束迫擊砲、砲口兩層花瓣、膛內七枚子彈
    g.recv(-1.50, .55, .92, -.74, .40); g.trun(.92); g.push(at(0, -.10, .22) @ rx(.23))
    for q in (-1, 1):
        x = q * .60; g.push(at(x, 0, .22)); g.lathe([(0, -.62), (.40, -.62), (.52, -.50), (.52, .32), (.44, .42), (0, .42)], "skin", rx(-PI / 2), 12, smooth=15); g.bolts((0, -.62, 0), (0, -1, 0), .32, 8, .04, "steel"); g.tube((0, .35, 0), (0, 2.72, 0), .405, .335, "gun", 32, depth=.75)
        for y, m, w in ((.62, "brass", .10), (.92, "trim", .34), (1.42, "brass", .10), (1.68, "acc", .10)): g.lathe([(.40, 0), (.475, .015), (.475, w - .015), (.40, w)], m, at(0, y, 0) @ rx(-PI / 2), 32)
        for i in range(8): g.push(ry(i * PI / 4)); g.box((0, 1.16, .475), (.14, .20, .05), "gun", b=.012); g.pop()
        for lay, (n, y0, r0, L, op, mt) in enumerate(((12, 2.10, .43, .86, .50, "acc"), (12, 2.30, .42, .66, .20, "brass"))):      # 花瓣：外層張開、內層收攏
            for i in range(n):
                a = 2 * PI * (i + lay * .5) / n; g.push(ry(a) @ at(0, y0, r0) @ rx(op)); g.slab([(0, -.075), (L * .30, -.118), (L * .72, -.108), (L * .94, -.055), (L, 0), (L * .94, .055), (L * .72, .108), (L * .30, .118), (0, .075)], .045, mt, v=X, b=.012); g.box((0, L * .45, .028), (.028, L * .66, .02), "steel" if lay else "brass", b=.004); g.rod((-.09, 0, 0), (.09, 0, 0), .035, "steel", seg=10); g.pop()
        g.lathe([(.32, 0), (.42, 0), (.42, .10), (.33, .10)], "steel", at(0, 2.66, 0) @ rx(-PI / 2), 32); g.rod((0, 2.05, 0), (0, 2.12, 0), .32, "dark", seg=24)
        for bx, bz in [(0, 0)] + ring(6, .205): g.rod((bx, 2.10, bz), (bx, 2.42, bz), .092, "brass", seg=14, bev=.01); g.lathe([(.092, 0), (.080, .06), (.045, .12), (0, .14)], "heat" if (bx, bz) == (0, 0) else "acc", at(bx, 2.42, bz) @ rx(-PI / 2), 14)
        g.pop(); g.muz.append(tuple(g.stack[-1] @ V((x, 2.80, .22))))
    for y in (.30, 1.95): g.box((0, y, .20), (.50, .22, .62), "frame", b=.05)
    g.box((0, 1.0, -.30), (1.3, 1.9, .20), "frame", b=.05); g.box((0, .9, .55), (.30, 1.2, .16), "skin", b=.04); g.lathe([(0, 0), (.13, 0), (.13, .06), (0, .08)], "glow", at(0, 1.1, .63), 24); g.pop()
    g.mirror(lambda: (g.ram((.66, .10, -.62), (.66, 1.25, .02), .12), g.plate(1.05, [(-1.0, .0), (.35, .0), (.70, .55), (.30, .78), (-.75, .62)], "skin", .12), g.hose((.6, -1.4, .2), (.95, -1.7, .0), (.8, -1.2, -.6), r=.06))); g.push(at(0, -1.12, .62)); [g.missile(x, .52, 0, .17, .9, "brass", "acc") for x in (-.40, 0, .40)]; g.box((0, 0, -.16), (1.3, .9, .12), "frame", b=.03); g.box((0, -.05, .06), (1.34, .14, .40), "trim", b=.04); g.pop()
    g.box((0, -.4, -.88), (1.1, 1.6, .28), "acc", b=.06); g.stripes(.96, -1.0, -.38, .7, .22); g.tag("KIKU", .97, .26, -.46, .14); g.vent((0, -1.55, -.15), 1.0, .6, 7, hot=True)


def judge(g):       # 審判：垂直發射井、向後掀開的井蓋、露出整節彈道飛彈
    g.recv(-1.70, .30, .74, -.74, .62); g.trun(.74); c, R, z0, z1 = 1.10, .92, -1.28, 1.30; g.push(at(0, c, 0))
    for i in range(8):                                # 井壁八片；兩側斜前方留檢修窗，看得到彈體
        g.push(rz(i * PI / 4)); w = 2 * R * math.tan(PI / 8)
        if i in (1, 7):
            for z in (z0 + .22, -.42, .34, z1 - .20): g.box((0, R - .06, z), (w * .98, .14, .22), "frame", b=.03)
            g.mirror(lambda: (g.box((w * .43, R - .05, 0), (.09, .16, z1 - z0 - .1), "trim", b=.02), g.box((w * .34, R - .05, -.04), (.035, .10, 1.9), "glow", b=.006)))
        else:
            g.box((0, R - .05, (z0 + z1) / 2), (w * .98, .15, z1 - z0), "frame", b=.02); [g.box((0, R + .035, z), (w * .84, .08, h), m, b=.022) for z, h, m in ((-.80, .74, "skin"), (.02, .74, "trim" if i % 2 else "skin"), (.82, .66, "skin"))]; [g.bolt((x, R + .075, z), Y, .026, "steel") for x in (-w * .33, w * .33) for z in (-1.08, -.52, -.26, .30, .58, 1.06)]
            if i == 0: g.box((0, R + .09, .02), (.30, .05, .50), "acc", b=.012); g.vent((0, R + .09, -.80), .46, .44, 5, (0, 1, 0), hot=True); g.box((0, R + .09, .84), (.46, .05, .16), "hazard", b=.008)
        g.box((w * .52, R * 1.0, (z0 + z1) / 2), (.11, .15, z1 - z0 + .06), "gun", b=.02, rot=(0, 0, PI / 8)); g.pop()
    O = lambda r, z, h, m, d=.16: g.lathe([(r - d, z), (r, z), (r + .05, z + h * .25), (r + .05, z + h * .75), (r, z + h), (r - d, z + h), (r - d, z)], m, rz(PI / 8), 8, smooth=15); q8 = R / math.cos(PI / 8)
    O(q8 + .04, z0 - .04, .20, "frame"); O(q8 + .05, z1 - .14, .18, "acc"); O(q8 + .0, z1 + .02, .10, "steel", .22); g.lathe([(R * .80, z1 + .125), (R * .86, z1 + .125), (R * .86, z1 + .15), (R * .80, z1 + .15), (R * .80, z1 + .125)], "glow", rz(PI / 8), 8, smooth=15)
    g.lathe([(0, z0 - .20), (.52, z0 - .20), (.80, z0 - .02), (0, z0 - .02)], "gun", rz(PI / 8), 8, smooth=15); [(g.push(rz(i * PI / 2)), g.flue((0, .42, z0 - .02), (0, .74, z0 - .42), .15), g.pop()) for i in range(4)]
    # 彈道飛彈：兩節彈體、彈翼、尖錐彈頭
    r = .52; g.lathe([(0, -1.15), (.34, -1.15), (.42, -1.0), (r, -.92), (r, -.10)], "mark", seg=32); g.lathe([(r, -.10), (r + .02, -.09), (r + .02, .05), (r, .06)], "acc", seg=32); g.lathe([(r, .06), (r, .74)], "mark", seg=32); g.lathe([(r, .74), (r + .018, .75), (r + .018, .84), (r, .85)], "brass", seg=32); g.lathe([(r, .85), (r * .98, 1.02), (r * .90, 1.30), (r * .74, 1.62), (r * .52, 1.92), (r * .30, 2.14)], "acc", seg=32); g.lathe([(r * .33, 2.11), (r * .33, 2.16), (r * .25, 2.17)], "glow", seg=24); g.lathe([(r * .27, 2.15), (r * .14, 2.32), (0, 2.42)], "steel", seg=20)
    for i in range(12): a = i * PI / 6; g.push(rz(a)); g.box((0, r * .945, 1.20), (.030, .03, .52), "brass", b=.004, rot=(.17, 0, 0)); g.box((0, r + .006, .40), (.02, .014, .60), "trim", b=.002); g.pop()
    for z in (-.55, .30): [(g.push(rz(i * PI / 2 + PI / 4)), g.box((0, (r + R) / 2, z), (.16, R - r - .02, .12), "steel", b=.02), g.box((0, r + .035, z), (.26, .07, .24), "rubber", b=.02), g.pop()) for i in range(4)]
    # 井蓋：後緣鉸鏈，向後掀 118 度
    g.mirror(lambda: g.rod((.16, -R - .06, z1 + .10), (.46, -R - .06, z1 + .10), .12, "steel", seg=20)); g.push(at(0, -R - .06, z1 + .10) @ rx(math.radians(118))); L8 = [(math.cos(PI / 8 + i * PI / 4) * q8 * .97, R + .08 + math.sin(PI / 8 + i * PI / 4) * q8 * .97) for i in range(8)]; S8 = lambda k: [(x * k, R + .08 + (y - R - .08) * k) for x, y in L8]
    g.slab(L8, .20, "skin", o=(0, 0, .10), u=X, v=Y, b=.045); g.slab(S8(.80), .12, "trim", o=(0, 0, .24), u=X, v=Y, b=.03); g.slab(S8(.42), .10, "acc", o=(0, 0, .32), u=X, v=Y, b=.02); g.slab(S8(.86), .10, "frame", o=(0, 0, -.03), u=X, v=Y, b=.02); g.slab(S8(.60), .06, "dark", o=(0, 0, -.09), u=X, v=Y, b=.01); g.lathe([(R * .64, -.10), (R * .70, -.10), (R * .70, -.075), (R * .64, -.075), (R * .64, -.10)], "glow", at(0, R + .08, 0) @ rz(PI / 8), 8, smooth=15); g.lathe([(0, -.17), (.16, -.17), (.24, -.11), (0, -.11)], "steel", at(0, R + .08, 0), 24)
    for i in range(8): a = i * PI / 4; g.push(at(0, R + .08, 0) @ rz(a)); g.box((0, R * .86, -.10), (.20, .16, .12), "steel", b=.02); g.box((0, R * .60, .24), (.10, .46, .12), "gun", b=.02); g.pop()
    g.mirror(lambda: g.box((.30, .02, .06), (.22, .34, .22), "gun", b=.03)); g.pop()
    ce, se = math.cos(math.radians(118)), math.sin(math.radians(118)); g.mirror(lambda: g.ram((.80, -.28, z1 - .30), (.80, -R - .06 + ce * .62, z1 + .10 + se * .62), .075))
    # 臍帶塔：側面桁架與接頭
    def mast(): g.box((1.16, -.36, .10), (.16, .20, 2.50), "trim", b=.03); [g.box((1.04, -.36, z), (.30, .14, .10), "frame", b=.02) for z in (-.9, -.2, .5, 1.1)]; g.rod((1.25, -.36, 1.24), (1.25, -.36, 1.40), .04, "glow", seg=12); g.hose((1.16, -.30, 1.0), (1.18, .05, 1.30), (.98, .20, 1.52), (.52, .10, 1.24), r=.045); g.hose((1.16, -.30, .75), (1.24, .10, .95), (1.08, .30, 1.30), (.50, .20, 1.12), r=.035)
    g.mirror(mast); g.muz.append((0, c, 1.70)); g.pop(); [(g.box((q * (R + .10), c + .16, -.80), (.03, .56, .20), "trim", b=.008), g.text("JUDGE", (q * (R + .116), c + .16, -.80), .16, "mark", n=(q, 0, 0))) for q in (-1, 1)]; g.muz[:] = [(0, c, 1.70)]
    g.recv(-1.45, -.35, .50, .62, 1.02, "acc", size=.8); g.mirror(lambda: (g.cage((.34, -1.40, 1.22), (.34, -.45, 1.22), .19), g.hose((.5, -1.6, .2), (.86, -1.85, 0), (.7, -1.4, -.7), r=.06), g.fins((.86, -1.05, -.05), (.20, .8, .8), 8))); g.box((0, -.6, -.90), (1.0, 1.6, .30), "trim", b=.06); g.vent((0, -1.75, -.05), .85, .75, 8, hot=True)


def hound(g):       # 遠狩：雙軌彈射架，整枚重型巡航飛彈騎在軌上
    g.recv(-1.55, .75, .70, -.78, .22); g.trun(.70); z = .84
    def rail():
        g.slab([(-1.70, .20), (3.30, .20), (3.86, .34), (3.86, .44), (-1.70, .44)], .16, "skin", o=(.46, 0, 0), b=.025); g.box((.46, .95, .47), (.26, 5.1, .06), "frame", b=.012); g.box((.46, .95, .515), (.09, 5.0, .05), "copper", b=.010); g.box((.565, 1.75, .32), (.03, 3.0, .05), "glow", b=.006)
        for i in range(9): g.box((.56, -1.2 + i * .55, .32), (.09, .12, .26), "gun", b=.015)
        g.slab([(.80, -.60), (1.25, -.60), (3.25, .10), (3.25, .22), (.80, .22)], .13, "trim", o=(.46, 0, 0), b=.02); [g.rod((.46, .95 + i * .55, .20), (.46, 1.28 + i * .55, -.42 + i * .19), .05, "steel", seg=10) for i in range(4)]
        g.ram((.62, .40, -.55), (.62, 2.35, .10), .10); g.box((.46, 3.86, .40), (.24, .16, .26), "hazard", b=.03)
    g.mirror(rail); [g.box((0, y, .30), (1.04, .18, .18), "frame", b=.03) for y in (-1.35, .10, 1.55, 2.95)]
    g.push(at(0, -1.30, z + .12)); cmis(g, .47, 6.10, "mark", "acc", "skin", wing=1.05, sweep=.95, fins=4); g.pop()
    # 飛彈細節：檢修線、排氣管、背脊
    zz = z + .12; g.slab([(-.20, .44), (2.90, .44), (2.60, .60), (.20, .60)], .20, "skin", o=(0, 0, zz), b=.03); g.slab([(.50, .60), (2.1, .60), (1.9, .66), (.7, .66)], .08, "glow", o=(0, 0, zz), b=.006); g.mirror(lambda: (g.box((.462, 2.10, zz + .06), (.03, .60, .24), "trim", b=.006), [g.box((.40, 2.75 + i * .12, zz + .27), (.05, .05, .20), "dark", b=.006) for i in range(4)]))
    for y in (.30, 2.02):                             # 抱爪
        g.mirror(lambda: (g.slab([(.46, -.34), (.66, -.30), (.72, .02), (.60, .26), (.50, .20), (.57, .0), (.50, -.20)], .22, "gun", o=(0, y, zz), u=X, v=Z, b=.03), g.box((.67, y, zz - .02), (.05, .14, .22), "acc", b=.012), g.rod((.58, y - .15, zz - .30), (.58, y + .15, zz - .30), .07, "steel", seg=14)))
    g.muz.append((0, 4.86, zz)); g.recv(-1.25, .10, .36, -1.08, -.76, "acc", size=.8); g.vent((0, -1.60, -.25), .8, .6, 7, hot=True); g.stripes(.78, -.95, -.30, .7, .24); g.tag("HOUND", .78, .60, -.42, .13); g.mirror(lambda: (g.cage((.44, -1.72, .02), (.44, -2.05, .02), .13), g.hose((.5, -1.5, -.4), (.74, -1.8, -.2), (.56, -1.62, .40), r=.05))); g.push(at(.95, -.55, .42)); g.box((0, 0, 0), (.22, .5, .36), "trim", b=.03); g.lens(0, .02, .42, .12); g.pop()


def nova(g):        # 超新星：磁約束環籠裡懸著一顆恆星
    g.recv(-1.70, .45, .78, -.78, .80); g.trun(.78); y = 2.20; g.lathe([(0, 0), (.66, 0), (.78, .10), (.78, .34), (.56, .56), (.30, .62), (0, .40)], "frame", at(0, .38, 0) @ rx(-PI / 2), 36); g.bolts((0, .73, 0), Y, .69, 16, .034, "steel"); g.lathe([(.32, 0), (.46, .02), (.46, .08), (.32, .10)], "copper", at(0, .96, 0) @ rx(-PI / 2), 32)
    def torus(P, R, r, m, k=44, sq=1.0): P.lathe([(R + math.cos(a * PI / 5) * r, math.sin(a * PI / 5) * r * sq) for a in range(11)], m, None, k, smooth=60)
    # 前後兩道重裝磁環，中間留空，恆星從側面整顆露出來
    for yr, RR, n in ((1.30, 1.10, 12), (3.18, 1.02, 10)):
        g.push(at(0, yr, 0) @ rx(-PI / 2)); g.lathe([(RR - .10, -.15), (RR + .08, -.17), (RR + .17, -.09), (RR + .17, .09), (RR + .08, .17), (RR - .10, .15), (RR - .10, -.15)], "skin", seg=48, smooth=30); g.lathe([(RR - .135, -.08), (RR - .095, -.08), (RR - .095, .08), (RR - .135, .08), (RR - .135, -.08)], "glow", seg=48)
        for i in range(n): g.push(rz(i * 2 * PI / n)); g.box((RR + .18, 0, 0), (.13, .28, .38), "acc" if i % 3 == 0 else "trim", b=.03); g.box((RR - .13, .15, 0), (.10, .12, .26), "copper", b=.012); g.bolt((RR + .245, 0, .10), X, .030, "steel"); g.bolt((RR + .245, 0, -.10), X, .030, "steel"); g.pop()
        g.pop()
    # 四根約束臂：從機匣外張、越過主環、向前收成爪
    for i in range(4):
        g.push(ry(i * PI / 2 + PI / 4)); g.slab([(.30, .62), (.62, .98), (1.30, 1.44), (3.10, 1.42), (3.80, 1.00), (4.34, .42), (4.22, .36), (3.62, .82), (3.00, 1.22), (1.40, 1.22), (.90, .78), (.55, .46)], .20, "skin", b=.045); g.slab([(1.62, 1.44), (2.80, 1.43), (2.66, 1.55), (1.76, 1.55)], .14, "acc", b=.025); g.slab([(3.22, 1.12), (3.70, .80), (4.10, .44), (3.66, .70), (3.20, .98)], .24, "copper", b=.02); g.slab([(4.02, .44), (4.58, .14), (4.40, .42), (4.14, .56)], .17, "steel", b=.03)
        g.rod((0, y, 1.20), (0, y, .92), .13, "gun", seg=20); g.rod((0, y, .94), (0, y, .74), .10, "copper", r1=.03, seg=18); g.rod((0, y, 1.02), (0, y, 1.06), .165, "glow", seg=20, bev=.004); g.coil((0, .98, .84), (0, 1.52, 1.14), .12, 4); g.mirror(lambda: g.box((.105, 2.20, 1.33), (.02, 1.1, .06), "glow", b=.004)); g.pop()
    g.lathe([(.44, -.09), (.56, -.10), (.62, -.04), (.62, .04), (.56, .10), (.44, .09), (.44, -.09)], "trim", at(0, 3.66, 0) @ rx(PI / 2), 40, smooth=30); g.lathe([(.405, -.05), (.445, -.05), (.445, .05), (.405, .05), (.405, -.05)], "glow", at(0, 3.66, 0) @ rx(PI / 2), 40)
    # 自轉件：恆星本體、日冕尖刺、兩道交叉陀螺環
    s = g.sub("spin", (0, y, 0)); s.ball((0, 0, 0), .54, "glow", 36); rnd = random.Random(5)
    for i in range(34): u = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized(); s.rod(u * .50, u * rnd.uniform(.58, .68), rnd.uniform(.030, .060), "glow", r1=.004, seg=7, bev=.001)
    for i in range(9):                                # 日珥：從表面拱起再落回去的電漿環
        u = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized(); v = u.orthogonal().normalized(); w = rnd.uniform(.12, .20); s.pipe([u * .52 + v * w * math.cos(t * PI / 6) + u * w * 1.1 * math.sin(t * PI / 6) - u * .03 for t in range(7)], .018, "glow", 7, 2)
    next(n for n in bpy.data.materials["glow"].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Strength"].default_value = 3.4
    s.push(rx(PI / 2 - .55)); torus(s, .86, .040, "steel"); [(s.push(rz(i * PI / 4)), s.box((.86, 0, 0), (.15, .20, .15), "gun", b=.02), s.pop()) for i in range(8)]; s.pop(); s.push(ry(.9) @ rx(.35)); torus(s, .74, .034, "copper"); [(s.push(rz(i * PI / 3)), s.box((.74, 0, 0), (.12, .15, .12), "acc", b=.016), s.pop()) for i in range(6)]; s.pop()
    g.heart = (0, y, 0); g.rod((0, .95, 0), (0, 1.52, 0), .13, "glow", r1=.03, seg=18); g.muz.append((0, 4.60, 0)); g.mirror(lambda: (g.cage((.40, -1.55, 1.04), (.40, .10, 1.04), .27, n=8), g.fins((.90, -1.00, 0), (.22, 1.1, 1.0), 9), g.pipe([(.40, .12, 1.04), (.50, .42, 1.14), (.55, .70, .84)], .075, "copper"), g.hose((.5, -1.65, .4), (.82, -1.95, .1), (.6, -1.6, -.7), r=.07))); g.box((0, -.72, .84), (1.36, 1.8, .16), "frame", b=.03); g.box((0, -.6, -.94), (1.05, 1.7, .36), "acc", b=.06); g.vent((0, -1.75, 0), .9, .85, 8, hot=True); g.tag("NOVA", .86, -.16, -.66, .13)


PAINT.update(
    caltrop=("#5a5546", "#3b3a33", "#93641f"), leech=("#39453f", "#2a322f", "#7f8a6a"), wisp=("#5f7480", "#38454d", "#a8542a"),
    anvil=("#59584e", "#3a3a37", "#93491f"), ripsaw=("#54504a", "#383532", "#a3761f"), vortex=("#4a4560", "#312e42", "#8d8a9c"), cruise=("#56707c", "#33424a", "#a65a28"),
    frost=("#71899a", "#3d4c58", "#c0c8c9"), kiku=("#5c2824", "#33292a", "#a83a26"), judge=("#a29e92", "#4a4744", "#8c221c"), hound=("#4b6470", "#2d3a42", "#ad4f22"), nova=("#b4b6b8", "#434c62", "#a5843a"))
LONG.update(hound=7.4, nova=7.2, vortex=5.3)


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; mode = a[0]; prev = mode == "preview"; out = pathlib.Path(a[1]) if prev else ROOT / "tools/src/thumb"; out.mkdir(parents=True, exist_ok=True)
    for i in (a[2:] if prev else a[1:]) or PAINT:
        try:
            reset(); MATS.clear(); sp = SPEC[i]; paints(*PAINT[i], sp["col"]); g = Gun("gun"); g.k = K[sp["size"]]; g.seed = sum(map(ord, i)); globals()[i](g); parts = [g, *g.subs]; obs = [p.finish() for p in parts]; squeeze(sp["size"], i, g, obs); place = lambda: [setattr(p.ob, "location", p.off) for p in g.subs]
            tri = sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
            if not prev: unwrap(obs); bake(obs, "gun_" + i, 1024 if sp["size"] == "L" else 1536, 22); export(obs, "gun_" + i)
            place(); bpy.context.view_layer.update(); ys = [(o.matrix_world @ v.co) for o in obs for v in o.data.vertices]; box = [max(p[k] for p in ys) - min(p[k] for p in ys) for k in range(3)]
            gm = lambda p: [round(p[0], 3), round(p[2], 3), round(-p[1], 3)]; R = dict(muz=[gm(m) for m in g.muz], len=round(max(p[1] for p in ys), 3), back=round(min(p[1] for p in ys), 3), w=round(box[0], 3), h=round(box[2], 3), tris=tri, **({"spin": gm(g.subs[0].off)} if g.subs else {}), **({"core": gm(g.heart)} if getattr(g, "heart", None) else {}))
            if not prev: d = ROOT / "tools/src/gunrig"; d.mkdir(exist_ok=True); (d / f"{i}.json").write_text(json.dumps(R)); rig(d)
            fit(obs, (520, 325) if prev else (960, 600), 12 if prev else 48, out / (f"{i}.png" if prev else f"gun_{i}.png"), sp["col"]); print("EXPORT-DONE", i, sp["size"], f"L{box[1]:.2f} W{box[0]:.2f} H{box[2]:.2f} tri {tri}", flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", i, repr(e), [f.lineno for f in traceback.extract_tb(e.__traceback__)], flush=True)
