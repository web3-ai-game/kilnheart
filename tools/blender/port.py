"""TIDEGATE 潮門港的場景物件：貨櫃、櫃格護角、防風牆、半牆、機房、橋吊、岸邊與遠景。
只輸出幾何（UV 以公尺計）＋頂點色 AO；材質由 js/world_parts.js 依名字接手，paint / strip 的顏色每個實例各自指定。
尺寸對齊 js/maps.js 的碰撞框，外凸不超過 0.12 m。snow.py 也從這裡拿牆與建築的組件。
用法：run.sh port.py cover blocks crane quay far（可只給其中幾個）"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from works import *

NAMES = "conc conc2 paint panel trim mark frame alu dark glass strip lamp hivis rubber white rope corr red cap snow ice fabric wood".split()


def begin():
    reset(); [plain(n, "#888888") for n in NAMES]


def run(jobs):
    for j in sys.argv[sys.argv.index("--") + 1:]:
        try: jobs[j](); print("EXPORT-DONE", j, flush=True)
        except Exception as e:
            import traceback; print("EXPORT-FAIL", j, repr(e), [(pathlib.Path(f.filename).name, f.lineno) for f in traceback.extract_tb(e.__traceback__)], flush=True)


class K(W):
    """加上這兩張圖共用的現代構件"""
    def cas(s, x0, x1, z0, z1, y, mat, nx=1, nz=1, gap=.035, dep=.07, b=.018):
        """金屬板片：朝 -Y，表面在 y，板縫露出底下的深色"""
        w, h = (x1 - x0) / nx, (z1 - z0) / nz
        for i in range(nx):
            for j in range(nz): s.box((x0 + w * (i + .5), y + dep / 2, z0 + h * (j + .5)), (w - gap, dep, h - gap), mat, b=b, seg=1)

    def rib(s, x0, x1, z0, z1, y, mat, pitch=.22, dep=.05):
        """直肋板，朝 -Y"""
        n = max(2, round((x1 - x0) / pitch)); q = (x1 - x0) / n; p = []
        for i in range(n): x = x0 + i * q; p += [(x, dep), (x + q * .22, dep), (x + q * .34, 0), (x + q * .88, 0)]
        p.append((x1, dep)); st = max(1, round((z1 - z0) / 1.6)); bm = bmesh.new(); R = [[bm.verts.new((u, y + v, z0 + (z1 - z0) * k / st)) for u, v in p] for k in range(st + 1)]
        for a, c in zip(R, R[1:]):
            for i in range(len(p) - 1): bm.faces.new((a[i], a[i + 1], c[i + 1], c[i]))
        return s.add(bm, mat, 20)

    def fins(s, x0, x1, z0, z1, y, n, mat="alu", dep=.12):
        """橫向百葉，朝 -Y"""
        s.box(((x0 + x1) / 2, y + dep, (z0 + z1) / 2), (x1 - x0, .03, z1 - z0), "dark", b=0); h = (z1 - z0) / n
        for i in range(n): s.box(((x0 + x1) / 2, y + dep * .5, z0 + h * (i + .5)), (x1 - x0, .02, h * .95), mat, b=0, rot=(-.72, 0, 0))

    def glaze(s, x0, x1, z0, z1, y, n=3, rows=1, mat="frame"):
        """帶窗框的玻璃，朝 -Y。玻璃退縮 7 cm"""
        s.box(((x0 + x1) / 2, y + .09, (z0 + z1) / 2), (x1 - x0, .04, z1 - z0), "glass", b=0)
        for i in range(n + 1): s.box((x0 + (x1 - x0) * i / n, y + .035, (z0 + z1) / 2), (.07 if 0 < i < n else .12, .09, z1 - z0), mat, b=.008, seg=1)
        for i in range(rows + 1): s.box(((x0 + x1) / 2, y + .035, z0 + (z1 - z0) * i / rows), (x1 - x0 + .1, .09, .06 if 0 < i < rows else .12), mat, b=.008, seg=1)

    def roller(s, x0, x1, z1, y, mat="panel"):
        """捲門，朝 -Y"""
        s.box(((x0 + x1) / 2, y + .13, z1 / 2), (x1 - x0, .04, z1), "dark", b=0); n = int(z1 / .26)
        for i in range(n): s.box(((x0 + x1) / 2, y + .09, .05 + z1 / n * (i + .5)), (x1 - x0 - .1, .06, z1 / n - .03), mat, b=.015, seg=1)
        for q in (x0, x1): s.box((q, y + .05, z1 / 2), (.22, .16, z1), "hivis", b=.012, seg=1)
        s.box(((x0 + x1) / 2, y + .05, z1 + .13), (x1 - x0 + .3, .18, .28), "frame", b=.015, seg=1); s.box(((x0 + x1) / 2, y + .06, z1 + .36), (x1 - x0, .06, .07), "lamp", b=0)

    def post(s, x, y, h, r=.42, mat="trim", z0=.0, led=(1.5, .5), guard=1.5):
        """牆角柱：45° 倒角面上一條直燈帶，下段警示色。(x,y) 是外角，r 是柱寬；朝 ±x ±y 兩面外露"""
        sx, sy = (1 if x > 0 else -1), (1 if y > 0 else -1); c = .20; ix, iy = x - sx * r, y - sy * r
        def pr(z0, z1, m, g=0): s.slab([(x + sx * g, iy), (x + sx * g, y - sy * c), (x - sx * c, y + sy * g), (ix, y + sy * g), (ix, iy)], z1 - z0, m, o=(0, 0, (z0 + z1) / 2), u=(1, 0, 0), v=(0, 1, 0), b=.012, seg=1)
        pr(z0, z0 + guard, "hivis", .02); pr(z0 + guard, h, mat); k = c / 2; n = V((sx, sy, 0)).normalized(); p = V((x - sx * k, y - sy * k, 0)) + n * .012
        s.box((p.x, p.y, (z0 + led[0] + h - led[1]) / 2 + .1), (.15, .035, h - led[1] - z0 - led[0] - .2), "strip", b=0, rot=(0, 0, math.atan2(n.y, n.x) + PI / 2)); 


def sides(P, fn, n=2):
    """同一面牆做正反兩側"""
    for i in range(n): P.push(rz(i * 2 * PI / n)); fn(i); P.pop()


# ---------- 貨櫃與掩體 ----------
def cont():
    """7.2 × 3.1 × 2.95 貨櫃，乾淨新漆；門在 +X"""
    C = K("cont"); L, Wd, H = 3.6, 1.55, 2.95
    for x in (-L + .08, L - .08):
        for y in (-Wd + .08, Wd - .08): C.box((x, y, H / 2), (.16, .16, H - .1), "paint", b=.02, seg=1)
        for z in (.10, H - .07): C.box((x, 0, z), (.15, Wd * 2 - .2, .16), "paint", b=.015, seg=1)
    for y in (-Wd + .07, Wd - .07):
        for z in (.10, H - .07): C.box((0, y, z), (L * 2 - .2, .13, .17), "paint", b=.015, seg=1)
        for x in (-.9, .9): C.box((x, y * 1.005, .10), (.42, .13, .12), "dark", b=0)
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (.09, H - .09): C.box((x * (L - .10), y * (Wd - .09), z), (.22, .20, .18), "frame", b=.02, seg=1); C.box((x * (L - .10), y * (Wd - .0), z), (.09, .03, .06), "dark", b=0)
    for s in (1, -1): C.push(rz(0 if s < 0 else PI)); C.rib(-L + .15, L - .15, .16, H - .14, -Wd + .06, "paint", .33, .05); C.pop()
    C.push(rz(-PI / 2)); C.rib(-Wd + .15, Wd - .15, .16, H - .14, -L + .06, "paint", .31, .05); C.pop()
    C.push(at(0, 0, H - .06) @ rx(-PI / 2)); C.rib(-L + .15, L - .15, -Wd + .1, Wd - .1, 0, "paint", .40, .03); C.pop(); C.box((0, 0, .12), (L * 2 - .2, Wd * 2 - .2, .05), "dark", b=0)
    for s in (-1, 1):
        C.box((L - .08, s * .71, H / 2), (.08, 1.34, H - .34), "paint", b=.015, seg=1)
        for z in (.62, 1.18, 1.76, 2.32): C.box((L - .035, s * .71, z), (.03, 1.20, .09), "paint", b=.01, seg=1); C.box((L - .02, s * 1.36, z), (.06, .10, .12), "frame", b=.01, seg=1)
        for y in (.24, 1.02): C.rod((L + .01, s * y, .14), (L + .01, s * y, H - .14), .026, "alu", seg=6, bev=.002); [C.box((L + .01, s * y, z), (.07, .12, .07), "alu", b=.01, seg=1) for z in (.24, 1.2, H - .24)]
        C.box((L + .03, s * .42, 1.2), (.03, .36, .04), "alu", b=.005, seg=1)
    C.box((L - .035, .72, 2.55), (.012, .5, .2), "white", b=0); C.box((L - .035, -.72, 2.0), (.012, .34, .34), "white", b=0)
    return C


def logos():
    """櫃身字樣：虛構船東。字貼在波板最外緣"""
    out = []
    for i, (t, z) in enumerate((("NORDVIK", .92), ("HALDEN LINE", .66), ("KESTREL", .96), ("VELMORE SEA", .62), ("TIDEGATE", .86))):
        P = K(f"logo{i}")
        for s in (1, -1): P.text(t, (0, s * 1.503, 1.66), z * 1.15, "white", n=(0, s, 0)); P.box((0, s * 1.503, .82), (5.4, .012, .07), "white", b=0); P.text("KHGU 4%d0 718%d" % (i, i), (-s * 2.45 if i % 2 else -s * 2.3, s * 1.503, 2.56), .19, "white", n=(0, s, 0))
        out.append(P)
    return out


def guide():
    """櫃格護角：角鋼導軌 9 m，抓住貨櫃堆的外角。原點在外角，凸緣朝 -x -y"""
    G = K("guide"); t = .09
    G.box((-.26, t / 2, 4.5), (.62, t, 9), "trim", b=.015, seg=1); G.box((t / 2, -.26, 4.5), (t, .62, 9), "trim", b=.015, seg=1); G.box((-.26, t / 2 + .012, .85), (.63, t, 1.7), "hivis", b=0); G.box((t / 2 + .012, -.26, .85), (t, .63, 1.7), "hivis", b=0)
    G.box((-.13, t + .008, 5.3), (.13, .03, 6.7), "strip", b=0); G.box((t + .008, -.13, 5.3), (.03, .13, 6.7), "strip", b=0)
    for z in (2.95, 5.9, 8.75): G.box((-.34, .06, z), (.80, .13, .16), "frame", b=.012, seg=1); G.box((.06, -.34, z), (.13, .80, .16), "frame", b=.012, seg=1)
    G.box((-.12, -.12, .04), (.6, .6, .10), "frame", b=.02, seg=1); return G


def tall():
    """高牆 2.4 厚 × 11 高。tallbay 寬 4 m，tallend 是 0.6 m 端柱（朝 +X）"""
    A = K("tallbay"); A.block((0, 0, .30), (4, 2.40, 1.5), "conc", b=.05, step=1); A.box((0, 0, 5.9), (4, 2.18, 9.7), "dark", b=0)
    def face(i):
        y = -1.20; A.cas(-2, 2, 1.10, 3.35, y, "conc2", 1, 1, .05, .10, .03); [A.lathe([(0, 0), (.05, 0), (.05, .02), (0, .02)], "dark", at(x, y - .003, z) @ rx(PI / 2), 8) for x in (-1.3, 1.3) for z in (1.6, 2.85)]
        A.cas(-2, 2, 3.42, 4.45, y + .015, "paint", 1, 1, .02, .09); A.box((0, y - .005, 3.40), (4, .05, .05), "alu", b=0); A.box((0, y - .005, 4.48), (4, .05, .05), "alu", b=0)
        A.cas(-2, 2, 4.55, 8.55, y, "panel", 2, 2, .045, .09); A.fins(-1.95, 1.95, 8.64, 9.95, y, 7, "alu"); A.cas(-2, 2, 10.0, 10.55, y, "trim", 1, 1, .03, .09)
        A.box((0, y + .06, 10.62), (3.9, .07, .06), "lamp", b=0)
        for x in (-2, 2): A.box((x, y - .01, 5.8), (.16, .12, 9.4), "frame", b=.01, seg=1); [A.box((x, y - .035, z), (.26, .10, .26), "frame", b=.02, seg=1) for z in (1.35, 4.0, 8.6)]
    sides(A, face); A.box((0, 0, 10.83), (4, 2.46, .34), "trim", b=.05, seg=1); A.box((0, 0, 11.01), (4, .5, .05), "alu", b=0)
    E = K("tallend"); E.block((.28, 0, .30), (.66, 2.40, 1.5), "conc", b=.05, step=1); E.box((.22, 0, 5.9), (.5, 2.0, 9.7), "trim", b=0)
    for s in (-1, 1): E.post(.60, s * 1.20, 10.7, .52, "trim", z0=1.04, led=(1.6, .3), guard=1.5)
    E.push(rz(PI / 2)); E.cas(-.68, .68, 1.1, 10.6, -.56, "panel", 1, 4, .04, .1); E.cas(-.68, .68, 3.42, 4.45, -.585, "paint", 1, 1, .02, .06); E.pop()
    E.box((.27, 0, 10.83), (.72, 2.46, .34), "trim", b=.05, seg=1); return A, E


def mid():
    """半牆 1.8 厚 × 3.9 高。頂緣警示色，一眼認得出是半擋"""
    A = K("midbay"); A.block((0, 0, .25), (3, 1.80, 1.3), "conc", b=.05, step=1); A.box((0, 0, 2.1), (3, 1.60, 2.9), "dark", b=0)
    def face(i):
        y = -.90; A.cas(-1.5, 1.5, .95, 2.75, y, "panel", 2, 1, .04, .10, .025); A.cas(-1.5, 1.5, 2.80, 3.36, y + .012, "paint", 1, 1, .02, .09); A.box((0, y - .005, 2.78), (3, .05, .045), "alu", b=0)
        for x in (-1.5, 1.5): A.box((x, y - .01, 2.1), (.14, .11, 2.4), "frame", b=.01, seg=1)
        for x in (-.75, .75): A.box((x, y - .015, 1.25), (.36, .06, .16), "dark", b=.01, seg=1); A.rod((x - .13, y - .05, 1.25), (x + .13, y - .05, 1.25), .022, "alu", seg=6, bev=.002)
    sides(A, face); A.box((0, 0, 3.64), (3, 1.84, .52), "cap", b=.09, seg=2); [A.box((0, s * .925, 3.64), (3, .02, .07), "dark", b=0) for s in (-1, 1)]
    E = K("midend"); E.block((.24, 0, .25), (.52, 1.80, 1.3), "conc", b=.05, step=1); E.box((.2, 0, 2.2), (.42, 1.5, 3.0), "trim", b=0)
    for s in (-1, 1): E.post(.50, s * .90, 3.42, .42, "trim", z0=.90, led=(.25, .1), guard=.2)
    E.push(rz(PI / 2)); E.cas(-.48, .48, .95, 2.75, -.47, "panel", 1, 1, .04, .1); E.cas(-.48, .48, 2.80, 3.36, -.485, "paint", 1, 1, .02, .08); E.pop(); E.box((.24, 0, 3.64), (.54, 1.84, .52), "hivis", b=.09, seg=2); return A, E


def cover():
    begin(); emit("pt_cover", [cont(), *logos(), guide(), *tall(), *mid(), *signs()], 32, 4)


def signs():
    """高牆上的編號：正反兩面，貼在上段板片（牆厚 2.4）"""
    out = []
    for i, t in enumerate(("N 01", "N 02", "S 03", "S 04", "E 05", "W 06")):
        P = K(f"sign{i}")
        for s in (1, -1): P.text(t, (0, s * 1.203, 7.0), 2.1, "trim", n=(0, s, 0)); P.box((0, s * 1.208, 5.72), (3.4, .012, .12), "paint", b=0)
        out.append(P)
    return out


# ---------- 機房：參數化立面 ----------
def building(P, w, d, h, faces, base="conc", plinth=1.15, crown="trim", body="panel", band=(3.5, 4.4), roof="trim", par=.45):
    """faces 依序是 -Y +X +Y -X 四面，每格一字：P 板片 R 直肋 W 帶窗 G 落地玻璃 D 捲門 L 百葉 C 混凝土 S 門。四角是帶燈的角柱"""
    P.block((0, 0, plinth / 2 - .3), (w, d, plinth + .6), base, b=.05, step=1.5); P.box((0, 0, h / 2 + .3), (w - .30, d - .30, h - .8), "dark", b=0)
    for x in (-1, 1):
        for y in (-1, 1): P.post(x * w / 2, y * d / 2, h - par, .55, "trim", z0=plinth - .1, led=(1.7, .3), guard=1.5)
    for k, spec in enumerate(faces):
        L, half = (w, d / 2) if k % 2 == 0 else (d, w / 2); P.push(rz(k * PI / 2)); y = -half; n = len(spec); a0 = -L / 2 + .55; b = (L - 1.1) / n; H = h - par
        for i, c in enumerate(spec):
            x0, x1 = a0 + i * b, a0 + (i + 1) * b
            if i: P.box((x0, y + .0, (H + plinth) / 2), (.15, .12, H - plinth), "frame", b=.01, seg=1)
            q0, q1 = x0 + .07, x1 - .07; z0 = plinth + .04
            if c == "D":
                zt = min(5.6, H - 1.6); P.roller(q0 + .1, q1 - .1, zt, y); P.cas(q0, q1, zt + .55, H, y, body, max(1, round((q1 - q0) / 2.2)), max(1, round((H - zt - .55) / 2)))
                P.box(((q0 + q1) / 2, y + .02, .08), (q1 - q0, .20, .5), "conc2", b=.02, seg=1); continue
            if c == "S":
                P.box(((q0 + q1) / 2, y + .05, 1.55), (1.3, .14, 2.9), "frame", b=.02, seg=1); P.box(((q0 + q1) / 2, y + .01, 1.5), (1.06, .10, 2.6), "paint", b=.02, seg=1); P.box(((q0 + q1) / 2, y - .03, 2.1), (.5, .05, .6), "glass", b=0); P.box(((q0 + q1) / 2, y + .0, 3.12), (1.2, .08, .08), "lamp", b=0)
                P.cas(q0, (q0 + q1) / 2 - .68, z0, band[0], y, body); P.cas((q0 + q1) / 2 + .68, q1, z0, band[0], y, body)
            elif c == "C": P.cas(q0, q1, z0, band[0], y, "conc2", 1, 1, .05, .1, .03)
            elif c == "L": P.fins(q0 + .1, q1 - .1, z0 + .1, band[0] - .1, y, max(4, int((band[0] - z0) / .24)))
            elif c == "R": P.rib(q0, q1, z0, band[0], y + .02, body, .26, .06)
            elif c == "G": P.glaze(q0, q1, z0, band[0], y, max(2, round((q1 - q0) / 1.3)))
            else: P.cas(q0, q1, z0, band[0], y, body, max(1, round((q1 - q0) / 2.4)), 1)
            if band[1] > band[0]: P.cas(q0, q1, band[0], band[1], y + .015, "paint", 1, 1, .03, .08)
            zc = band[1] + .05; up = H - zc
            if up < .5: continue
            if c in "WG": s0 = zc + min(.5, up * .15); s1 = min(H - .35, s0 + 2.3); P.cas(q0, q1, zc, s0 - .08, y, body); P.glaze(q0, q1, s0, s1, y, max(2, round((q1 - q0) / 1.3))); s1 < H - .5 and P.cas(q0, q1, s1 + .08, H, y, body, max(1, round((q1 - q0) / 2.4)), max(1, round((H - s1) / 2.2)))
            elif c in "LR": P.rib(q0, q1, zc, H, y + .02, body, .26, .06)
            else: P.cas(q0, q1, zc, H, y, body, max(1, round((q1 - q0) / 2.4)), max(1, round(up / 2.2)))
        P.pop()
    P.box((0, 0, h - par / 2), (w + .06, d + .06, par), crown, b=.05, seg=1); P.block((0, 0, h - .02), (w - .7, d - .7, .1), "conc2", b=0, step=2); [P.box((0, s * (d / 2 + .02), h - par - .05), (w - 1.3, .05, .06), "lamp", b=0) for s in (-1, 1)]; [P.box((s * (w / 2 + .02), 0, h - par - .05), (.05, d - 1.3, .06), "lamp", b=0) for s in (-1, 1)]


def hvac(P, x, y, z, w=2.2, d=1.6, h=1.2):
    """屋頂空調主機"""
    P.box((x, y, z + .12), (w * .9, d * .9, .24), "frame", b=.01, seg=1); P.box((x, y, z + .2 + h / 2), (w, d, h), "panel", b=.04, seg=1); n = max(1, round(w / 1.2))
    for i in range(n): q = x - w / 2 + w * (i + .5) / n; P.lathe([(.44, 0), (.48, 0), (.48, .16), (.44, .16)], "frame", at(q, y, z + .2 + h), 18); P.lathe([(0, .03), (.44, .03)], "dark", at(q, y, z + .2 + h), 18); [P.box((q, y, z + .30 + h), (.84, .10, .02), "frame", b=0, rot=(.35, 0, a)) for a in (0, PI / 2)]
    P.push(at(x, y, 0)); sides(P, lambda i: P.fins(-w * .42, w * .42, z + .4, z + h, -d / 2 - .02, 6, "alu", .06)); P.pop()


def blocks():
    begin(); A = K("bcore"); building(A, 5, 9, 6, ("GSG", "WWWWW", "GSG", "WWWWW")[:4], band=(3.2, 3.9), par=.4); hvac(A, 0, 2.2, 6); A.box((0, -2, 6.35), (3.0, 2.6, .6), "trim", b=.05, seg=1); A.rod((0, -2, 6.6), (0, -2, 9.0), .09, "frame", seg=8); A.lathe([(0, 0), (.55, 0), (.55, .5), (.3, .62), (0, .66)], "panel", at(0, -2, 9.0), 20); A.lathe([(.56, .12), (.58, .12), (.58, .3), (.56, .3)], "strip", at(0, -2, 9.0), 20)
    B = K("bgate"); building(B, 6, 12, 10, ("PS", "LWWWL", "SP", "LWWWL"), band=(3.6, 4.4)); hvac(B, 0, 3.4, 10, 2.6); hvac(B, 0, .8, 10, 2.6); [B.rod((-1.6 + i * .8, -4, 9.9), (-1.6 + i * .8, -4, 12.5 + i * .5), .03, "alu", seg=6) for i in range(4)]; B.lathe([(0, 0), (.9, .0), (.9, .15), (0, .5)], "white", at(1.2, -2.4, 11) @ ry(.9), 20); B.rod((1.2, -2.4, 10), (1.2, -2.4, 11), .07, "frame", seg=8)
    C = K("bsub"); building(C, 5, 18, 10, ("PP", "CLDDLC", "PP", "CLDDLC"), band=(6.3, 7.3)); [hvac(C, 0, y, 10, 2.8, 2.2, 1.3) for y in (-5.5, 0, 5.5)]
    for s in (-1, 1): C.text("SUBSTATION" if s > 0 else "TIDEGATE", (s * 2.55, 0, 8.5), 1.05, "white", n=(s, 0, 0)); B.text("GATE", (s * 3.05, 0, 8.35), 1.1, "white", n=(s, 0, 0))
    emit("pt_blocks", [A, B, C], 32, 4)


# ---------- 橋吊 ----------
def truss(P, a, b, w, h, n, mat="paint", r=.12):
    """方形桁架樑，沿 a→b"""
    a, b = V(a), V(b); d = b - a; L = d.length; P.push(M.Translation(a) @ d.to_track_quat("X", "Z").to_matrix().to_4x4()); c = [(s * w / 2, t * h / 2) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for y, z in c: P.box((L / 2, y, z), (L, r * 2, r * 2), mat, b=0)
    for i in range(n):
        x0, x1 = L * i / n, L * (i + 1) / n
        for j in range(4): p, q = c[j], c[(j + 1) % 4]; e = (p, q) if i % 2 else (q, p); P.bar((x0, *e[0]), (x1, *e[1]), r * .6, mat, 5); P.bar((x1, *p), (x1, *q), r * .6, mat, 5)
    P.pop()


def crane():
    begin(); L = K("leg")                                     # 四支圓柱腳：半徑 1.8，24 m
    L.lathe([(0, -1), (1.92, -1), (1.92, .75), (1.80, .95), (0, .95)], "conc", seg=32); L.lathe([(1.80, .95), (1.80, 2.6)], "hivis", seg=32); L.lathe([(1.76, 2.6), (1.76, 21.2), (2.3, 23.2), (2.3, 24), (0, 24)], "paint", seg=32)
    for z in (2.6, 6.8, 11.0, 15.2, 19.4): L.lathe([(1.70, z), (1.88, z), (1.90, z + .03), (1.90, z + .17), (1.88, z + .2), (1.70, z + .2)], "frame", seg=32)
    for z in (4.6, 9.0): L.lathe([(1.76, z), (1.83, z), (1.83, z + .30), (1.76, z + .30)], "strip", seg=32); [L.lathe([(1.76, z + q), (1.86, z + q), (1.86, z + q + .07), (1.76, z + q + .07)], "trim", seg=32) for q in (-.08, .31)]
    for a in (PI / 4, PI * 1.25): L.push(rz(a)); [L.bar((1.94, y, 2.9), (1.94, y, 23.5), .035, "alu", 5) for y in (-.25, .25)]; [L.bar((1.94, -.25, 3 + i * .4), (1.94, .25, 3 + i * .4), .018, "alu", 4) for i in range(51)]; L.box((1.78, .62, 11.4), (.16, .22, 19), "trim", b=.02, seg=1); L.box((1.70, -.62, 3.9), (.24, .6, 1.2), "panel", b=.03, seg=1); L.pop()
    G = K("gantry")                                           # 腳在 (±14, ±9)；最低構件 14 m
    for x in (-14, 14): G.block((x, 0, 24.9), (2.4, 22, 2.0), "paint", b=.10, step=2.5); [G.box((x, y, 23.75), (2.9, 2.9, .4), "frame", b=.05, seg=1) for y in (-9, 9)]; [G.box((x + s * 1.22, 0, 24.9), (.05, 14, .5), "white", b=0) for s in (-1, 1)]
    for y in (-4.2, 4.2):
        G.block((0, y, 27.1), (46, 1.5, 2.4), "paint", b=.08, step=2.5); G.box((0, y, 28.38), (46, .22, .16), "alu", b=0); s = 1 if y > 0 else -1; G.box((0, y + s * 1.2, 27.9), (46, .9, .08), "frame", b=0); G.rail((-23, y + s * 1.6, 27.9), (23, y + s * 1.6, 27.9), 1.1, 2.3, .03, "hivis"); [G.box((-20 + i * 8, y, 25.84), (1.2, .5, .12), "lamp", b=0) for i in range(6)]
        G.text("TIDEGATE  04", (0, y + s * .765, 27.0), 1.5, "white", n=(0, s, 0))
    for x in (-22.6, 22.6): G.block((x, 0, 27.1), (.8, 7.2, 1.6), "paint", b=.06, step=2.5); G.box((x, 0, 28.5), (.3, .3, 1.0), "frame", b=0); G.box((x, 0, 29.1), (.34, .34, .3), "red", b=.03)
    # 小車、機房、吊具、一只正在搬的貨櫃
    G.box((4, 0, 29.0), (7.5, 9.4, .7), "trim", b=.06, seg=1); G.box((4.6, .4, 30.7), (5.2, 6.4, 2.8), "panel", b=.08, seg=1); G.push(at(4.6, .4, 0)); sides(G, lambda i: G.fins(-2.0, 2.0, 30.0, 31.6, -3.25, 7, "alu", .1)); G.pop(); [G.lathe([(0, -.6), (.8, -.6), (.8, .6), (0, .6)], "frame", at(2.2, y, 29.6) @ rx(PI / 2), 20) for y in (-2.4, 2.4)]
    G.box((-1.4, -2.2, 24.6), (2.6, 2.4, 2.6), "panel", b=.10, seg=1); G.box((-1.4, -2.2, 24.4), (2.66, 2.46, 1.3), "glass", b=.08, seg=1); G.box((-1.4, -2.2, 23.2), (2.7, 2.5, .2), "trim", b=.03, seg=1); [G.bar((x, -2.2 + y, 25.8), (x, -2.2 + y, 28.8), .07, "frame", 6) for x in (-2.4, -.4) for y in (-1, 1)]
    for x in (1.2, 6.8):
        for y in (-1.1, 1.1): G.bar((x, y, 18.3), (x, y * 1.6, 28.8), .035, "rope", 5)
    G.box((4, 0, 18.1), (7.2, 1.1, .5), "hivis", b=.05, seg=1); [G.box((4 + s * 3.5, 0, 17.95), (.35, 3.1, .4), "hivis", b=.04, seg=1) for s in (-1, 1)]; G.box((4, 0, 18.6), (2.4, 1.4, .6), "trim", b=.06, seg=1)
    # 岸邊貨櫃起重機：軌距 24 m，前伸臂朝 +Y（船在那側）
    S = K("sts")
    for x in (-9, 9):
        for y in (0, 24): S.block((x, y, 21), (1.7, 1.9, 38), "paint", b=.08, step=6); S.box((x, y, 1.2), (6.4, 1.5, 1.2), "trim", b=.1, seg=1); [S.rod((x - 2.4 + i * 1.6, y - .35, .5), (x - 2.4 + i * 1.6, y + .35, .5), .48, "frame", seg=14) for i in range(4)]; S.box((x, y, 2.9), (1.76, 1.96, 1.8), "hivis", b=.05, seg=1)
        S.block((x, 12, 15), (1.2, 23, 1.6), "paint", b=.06, step=6); S.ib((x, 1, 16), (x, 23, 38), .7, .8, "paint", .1); S.block((x, 12, 39), (1.4, 25, 1.9), "paint", b=.06, step=6)
        S.ib((x * .75, 24, 40), (x * .35, 24, 66), .9, 1.0, "paint", .12); S.ib((x * .75, 0, 40), (x * .35, 23, 65), .7, .7, "paint", .1)
    for y in (0, 24): S.block((0, y, 38.4), (18, 1.5, 2.2), "paint", b=.06, step=6); y or S.block((0, y, 6.2), (18, 1.1, 1.4), "paint", b=.06, step=6)
    for x in (-3.3, 3.3):
        S.block((x, 34, 42.2), (1.1, 100, 2.0), "paint", b=.06, step=9); S.rail((x * 1.5, -15, 43.2), (x * 1.5, 84, 43.2), 1.1, 5, .05, "frame")
        for y1, r in ((62, .16), (82, .16)): S.bar((x * .9, 24, 65.5), (x, y1, 43), r, "paint", 6)
        S.bar((x * .9, 24, 65.5), (x, -13, 43), .16, "paint", 6)
    for y in range(-14, 84, 8): S.box((0, y, 41.9), (6.6, .5, .6), "paint", b=0)
    S.box((0, 24, 66), (8, 1.4, 1.2), "paint", b=.06, seg=1); S.box((0, 24, 67.4), (.5, .5, 1.6), "red", b=0); S.block((0, -4, 45.6), (9, 13, 5), "panel", b=.1, step=6); S.text("TIDEGATE", (0, -10.55, 45.6), 2.0, "trim", n=(0, -1, 0)); S.box((0, 40, 39.4), (3, 4, 2.6), "panel", b=.1, seg=1); S.box((0, 40, 39.1), (3.08, 4.08, 1.3), "glass", b=.05, seg=1); S.box((0, 48, 41), (6, 5, .8), "trim", b=.06, seg=1)
    for x in (-3, 3): S.bar((x, 47, 26), (x, 48, 41), .06, "rope", 5); S.bar((x, 49, 26), (x, 48, 41), .06, "rope", 5)
    S.box((0, 48, 25.6), (12, 2, .8), "hivis", b=.05, seg=1); [S.box((s * 6, y, 41), (1.2, .5, .2), "lamp", b=0) for s in (-.55, .55) for y in (0, 14, 28, 44, 60, 76)]
    emit("pt_crane", [L, G, S], 16, 8)


# ---------- 岸邊與場邊 ----------
def quay():
    begin(); B = K("bulwark"); B.prism([(-.45, -.3), (.45, -.3), (.45, .30), (.24, .55), (.20, 1.15), (-.20, 1.15), (-.24, .55), (-.45, .30)], -2.98, 2.98, "conc", b=.03); B.box((0, 0, 1.02), (5.96, .44, .10), "hivis", b=0); [B.rod((x, 0, 1.1), (x, 0, 1.75), .035, "alu", seg=6, bev=.002) for x in (-2.2, 0, 2.2)]; [B.rod((-3, 0, z), (3, 0, z), .035, "alu", seg=6, bev=.002) for z in (1.45, 1.75)]
    F = K("fence"); F.block((0, 0, .2), (5.98, .50, 1.0), "conc", b=.04, step=2); [F.box((x, 0, 1.9), (.10, .10, 2.8), "trim", b=0) for x in (-3, 0, 3)]; [F.box((0, 0, z), (6, .05, .06), "trim", b=0) for z in (.95, 2.1, 3.2)]; [F.box((-2.9 + i * .1657, 0, 2.05), (.022, .022, 2.3), "trim", b=0) for i in range(36)]; F.box((0, -.05, 2.5), (1.5, .03, .5), "white", b=0)
    R = K("fender"); R.box((0, -.12, -1.9), (2.4, .30, 3.2), "rubber", b=.05, seg=1); [R.rod((x, .55, -1.9 + z), (x, .0, -1.9 + z), .45, "rubber", seg=12) for x in (-.6, .6) for z in (-.8, .8)]; R.box((0, -.29, -1.9), (2.2, .04, 3.0), "trim", b=0); R.box((0, 1.4, .10), (24 / 4, 1.2, .2), "conc2", b=.03, seg=1); R.lathe([(0, 0), (.42, 0), (.42, .08), (.24, .16), (.22, .55), (.42, .75), (.40, .92), (0, .98)], "hivis", at(0, 1.4, .2), 16)
    T = K("mast"); T.lathe([(0, -.5), (.9, -.5), (.9, .7), (0, .7)], "conc", seg=16); T.rod((0, 0, .7), (0, 0, 28), .34, "alu", r1=.16, seg=12); T.lathe([(.16, 27.2), (1.5, 27.2), (1.5, 27.35), (.16, 27.35)], "trim", seg=16)
    for i in range(8): a = i * PI / 4; T.push(rz(a) @ at(1.5, 0, 27.0) @ ry(.75)); T.box((0, 0, 0), (.5, .75, .16), "trim", b=.02, seg=1); T.box((0, 0, -.09), (.42, .66, .02), "lamp", b=0); T.pop()
    A = K("agv")                                              # 無人搬運車
    A.box((0, 0, 1.15), (14.4, 2.9, .5), "white", b=.10, seg=1); A.box((0, 0, .85), (13.6, 2.5, .4), "trim", b=.05, seg=1); [A.rod((x, s * .95, .55), (x, s * 1.42, .55), .55, "rubber", seg=16) for x in (-5.6, -4.2, 4.2, 5.6) for s in (-1, 1)]; [A.box((s * 7.21, 0, 1.15), (.04, 2.3, .14), "strip", b=0) for s in (-1, 1)]; [A.box((s * 6.7, 0, 1.5), (.7, 2.6, .28), "hivis", b=.04, seg=1) for s in (-1, 1)]
    H = K("cabinet"); H.box((0, 0, .06), (1.3, .52, .14), "conc", b=.02, seg=1); H.box((0, 0, .82), (1.2, .42, 1.4), "panel", b=.03, seg=1); H.box((0, -.215, .82), (1.08, .02, 1.26), "paint", b=.01, seg=1); H.box((.42, -.235, .85), (.05, .03, .2), "frame", b=0); H.box((0, -.225, 1.38), (.3, .02, .08), "strip", b=0)
    N = K("cone"); N.box((0, 0, .03), (.46, .46, .06), "dark", b=.01, seg=1); N.lathe([(.17, .06), (.12, .32)], "red", seg=12); N.lathe([(.12, .32), (.085, .50)], "white", seg=12); N.lathe([(.085, .50), (.035, .78), (0, .79)], "red", seg=12)
    emit("pt_quay", [B, F, R, T, A, H, N], 32, 4)


# ---------- 遠景 ----------
def far():
    begin(); C = K("cfar"); C.box((0, 0, 1.475), (7.2, 3.1, 2.93), "corr", b=0)
    S = K("ship"); L, B, dk = 118, 17, 15                     # 船艏朝 +X，水線 z=0
    st = [(-L, .80, .72, 0), (-L * .9, 1, .95, 0), (-L * .5, 1, 1, 0), (L * .55, 1, 1, 0), (L * .78, .86, .62, 1.5), (L * .92, .5, .22, 3), (L * 1.02, .10, .015, 5)]; bm = bmesh.new(); R = []
    for x, a, w, up in st: R.append([bm.verts.new((x + e, y * B, z)) for y, z, e in ((-a, dk + up, 0), (-a * .99, 9, -x * .004), (-w, 1.6, -x * .02), (-w * .97, -3, -x * .03), (w * .97, -3, -x * .03), (w, 1.6, -x * .02), (a * .99, 9, -x * .004), (a, dk + up, 0))])
    for a, b in zip(R, R[1:]):
        for i in range(7): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bm.faces.new((a[7], a[0], b[0], b[7]))
    bm.faces.new(R[0]); bm.faces.new(R[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); S.add(bm, "paint", 40)
    for s in (-1, 1): S.slab([(-L * .5, 15.0), (L * .55, 15.0), (L * .55, 15.9), (-L * .5, 15.9)], .3, "white", o=(0, s * B, 0), u=(1, 0, 0), v=(0, 0, 1), b=0); e0, e1, e2 = V((L * .55, s * B, 15.4)), V((L * .78 - 1.4, s * B * .86, 16.9)), V((L * .92 - 1.7, s * B * .5, 18.4)); [S.bar(p, q, .5, "white", 5) for p, q in ((e0, e1), (e1, e2), (e2, V((L * 1.02 - 2.3, 0, 20.4))))]
    S.rod((L * .8, 0, 15), (L * .8, 0, 30), .5, "white", seg=8); S.box((L * .8, 0, 24), (.5, 6, .4), "white", b=0)
    [S.box((-2, s * (B + .02), 1.5), (L * 1.5, .1, .5), "white", b=0) for s in (-1, 1)]; [S.text("NORDVIK", (-10, s * (B + .12), 9), 7.5, "white", n=(0, s, 0)) for s in (-1, 1)]
    S.block((-78, 0, 32), (13, 32, 36), "panel", b=.3, step=9); S.box((-78, 0, 50), (15, 38, 3.4), "panel", b=.3, seg=1); S.box((-78, 0, 50.4), (15.2, 38.2, 1.3), "glass", b=.1, seg=1); [S.box((-78, 0, 18 + i * 3.6), (13.2, 27, 1.0), "glass", b=0) for i in range(8)]; S.box((-78, 0, 54), (4, 10, 4), "panel", b=.2, seg=1); S.rod((-78, 0, 56), (-78, 0, 66), .4, "white", seg=8); S.block((-98, 0, 28), (9, 13, 27), "paint", b=.3, step=9); [S.rod((-98, y, 41), (-98, y, 46), 1.1, "dark", seg=12) for y in (-3, 0, 3)]
    for x in range(-60, 92, 17): S.box((x, 0, dk + 5), (1.2, 32, 11), "frame", b=0)
    G = K("rmg")                                              # 堆場龍門吊，跨距 36
    for y in (-18, 18):
        for x in (-6, 6): G.block((x, y, 12), (1.1, 1.3, 23), "paint", b=.05, step=8); G.box((x, y, .8), (3, 1.2, 1.2), "trim", b=.05, seg=1)
        G.box((0, y, 3), (12, .8, 1.0), "paint", b=.03, seg=1); G.box((0, y, 23), (13, 1.2, 1.4), "paint", b=.04, seg=1)
    for x in (-3.4, 3.4): G.block((x, 0, 24.6), (1.2, 46, 1.9), "paint", b=.05, step=8); G.rail((x * 1.3, -23, 25.6), (x * 1.3, 23, 25.6), 1.1, 5, .05, "frame")
    G.box((0, 5, 26.6), (6, 7, 2.6), "panel", b=.08, seg=1); G.box((0, 5, 15), (7.2, 2.6, .6), "hivis", b=.05, seg=1); [G.bar((x, 5, 15), (x, 5, 24), .06, "rope", 5) for x in (-3, 3)]; [G.box((x, y, 23.5), (1, .5, .15), "lamp", b=0) for x in (-3.4, 3.4) for y in (-14, 0, 14)]
    T = K("tower"); T.lathe([(6, -1), (4.4, 6), (3.7, 24), (4.2, 36), (8, 41), (8, 42)], "conc", seg=24); T.lathe([(7.6, 42), (8.6, 47)], "glass", seg=24); T.lathe([(8.2, 42), (8.2, 42.6), (7.6, 42.6)], "frame", seg=24); T.lathe([(8.9, 47), (9.2, 47.4), (9.0, 48.6), (0, 49.4)], "panel", seg=24); [T.box((math.cos(a) * 8.15, math.sin(a) * 8.15, 44.5), (.2, .2, 5.2), "frame", b=0) for a in np.arange(0, 6.28, PI / 8)]; T.rod((0, 0, 49), (0, 0, 60), .3, "white", r1=.08, seg=8); T.lathe([(0, 51), (1.8, 51), (2, 52.6), (1.2, 54), (0, 54.4)], "white", seg=16)
    T.block((0, 22, 7), (54, 22, 15), "panel", b=.15, step=6); [T.box((0, 22, 3 + i * 4.2), (54.3, 22.3, 1.7), "glass", b=0) for i in range(3)]; T.box((0, 22, 14.8), (56, 24, .8), "trim", b=.1, seg=1)
    D = K("bridge"); H = 88                                   # 斜張橋
    D.box((0, 0, 30), (560, 13, 2.2), "panel", b=0); [D.box((x, 0, 13), (5, 9, 34), "conc", b=0) for x in (-250, -190, 190, 250)]
    for x in (-115, 115):
        for s in (-1, 1): D.slab([(-4, -4), (4, -4), (2.4, H), (-2.4, H)], 3.0, "conc", o=(x, s * 8, 0), u=(1, 0, 0), v=(0, -s * .062, 1), b=.2, seg=1)
        for z in (28, 60, 84): D.box((x, 0, z), (4, 13, 3), "conc", b=0)
        for i in range(1, 11):
            for q in (-1, 1): D.bar((x, 0, 48 + i * 3.7), (x + q * i * 10.6, 0, 31), .22, "white", 4)
    Q = K("city"); rnd = random.Random(8)
    for i in range(15):
        x = -130 + i * 18.5 + rnd.uniform(-4, 4); w, d, h = rnd.uniform(11, 17), rnd.uniform(11, 17), rnd.uniform(26, 62) * (1.5 if i in (5, 9) else 1); y = rnd.uniform(-22, 22); m = rnd.choice(("panel", "trim", "conc2")); Q.box((x, y, h / 2 - 2), (w, d, h), m, b=.2, seg=1); f = int(h / 4)
        for k in range(1, f): Q.box((x, y, k * 4), (w + .15, d + .15, 2.1), "glass", b=0)
        Q.box((x, y, h - .8), (w * .6, d * .6, 5), m, b=0)
    U = K("turb"); U.rod((0, 0, -6), (0, 0, 62), 1.7, "white", r1=1.0, seg=12); U.box((0, 1.4, 63), (2.4, 7, 2.6), "white", b=.4, seg=2); U.lathe([(0, 1.7), (1.0, 1.0), (1.3, 0), (0, 0)], "white", at(0, -2.1, 63) @ rx(PI / 2), 12)
    for a in (.3, .3 + 2.094, .3 + 4.189): U.push(at(0, -2.9, 63) @ ry(a)); U.slab([(-.7, 0), (.9, 0), (1.3, 6), (.25, 33), (-.1, 33)], .35, "white", u=(1, 0, 0), v=(0, 0, 1), b=.1, seg=1); U.pop()
    emit("pt_far", [C, S, G, T, D, Q, U], 8, 14)


if __name__ == "__main__": run(dict(cover=cover, blocks=blocks, crane=crane, quay=quay, far=far))
