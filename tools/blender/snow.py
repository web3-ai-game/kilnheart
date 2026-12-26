"""FROSTLINE 霜線基地的場景物件：極地艙牆、冰磚半牆、研究站建築、儲槽、平台擋土牆、遠景的充氣穹頂與天線。
做法與 port.py 相同（公尺 UV＋頂點 AO，材質由遊戲端接手），尺寸對齊 js/maps.js 的碰撞框。
用法：run.sh snow.py cover blocks field far（可只給其中幾個）"""
import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from port import *
from mathutils import noise


def drift(P, x0, x1, y0, y1, z, h, seed, cell=.45, edge=.35, mat="snow", shape=None):
    """積雪：邊緣圓滑、表面起伏的高度場。shape(u, v) 可改剖面（0–1）"""
    nx, ny = max(3, round((x1 - x0) / cell)), max(3, round((y1 - y0) / cell)); bm = bmesh.new(); G = []
    for j in range(ny + 1):
        row = []
        for i in range(nx + 1):
            x, y = x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny; d = min(x - x0, x1 - x, y - y0, y1 - y); k = min(1, d / edge); k = math.sqrt(max(0, 1 - (1 - k) ** 2)); n = noise.noise((x * .55 + seed * 7.3, y * .8, seed)) * .5 + noise.noise((x * 1.7, y * 1.7 + seed * 3.1, 4)) * .22
            row.append(bm.verts.new((x, y, z + (h * k * (.78 + n) if shape is None else h * shape(i / nx, j / ny) * (.8 + n * math.sin(PI * i / nx))))))
        G.append(row)
    for j in range(ny):
        for i in range(nx): bm.faces.new((G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f.normal.z for f in bm.faces) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return P.add(bm, mat, 60)


def berg(P, c, d, seed, mat="ice", cuts=16, seg=2):
    """冰塊：方塊被隨機平面切出解理面"""
    rnd = random.Random(seed); bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
    for _ in range(cuts):
        n = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(.15, .7))).normalized(); r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * rnd.uniform(.80, 1.12), plane_no=n, clear_outer=True)
        es = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]; es and bmesh.ops.holes_fill(bm, edges=es)
    bmesh.ops.transform(bm, matrix=at(*c) @ rz(rnd.uniform(0, 6)) @ M.Diagonal((d[0] / 2, d[1] / 2, d[2] / 2, 1)), verts=bm.verts); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s = P.bevel(bm, .05 * min(d), seg, 15) if seg else P.bevel(bm, .001, 1, 179)
    return P.add(bm, mat, 25)


# ---------- 掩體 ----------
def tall():
    """高牆 2.4 × 11：玻璃纖維艙板、鋼製底座、腰部一排觀察窗、頂端積雪。端柱半圓角帶燈"""
    A = K("tallbay"); A.box((0, 0, .45), (4, 2.36, 1.5), "trim", b=.04, seg=1); A.box((0, 0, 5.9), (4, 2.14, 9.6), "dark", b=0)
    def face(i):
        y = -1.2; A.rib(-2, 2, .02, 1.12, y, "trim", .5, .06); A.box((0, y + .02, 1.17), (4, .12, .10), "alu", b=.01, seg=1)
        A.cas(-2, 2, 1.26, 4.0, y, "panel", 1, 1, .05, .12, .07); A.cas(-2, 2, 4.06, 4.86, y + .012, "paint", 1, 1, .03, .10, .03)
        A.cas(-2, 2, 4.92, 5.35, y, "panel", 1, 1, .04, .12, .04); A.box((0, y + .10, 5.95), (3.5, .05, .95), "glass", b=0); [A.box((x, y + .05, 5.95), (.42, .12, 1.12), "panel", b=.05, seg=2) for x in (-1.78, -.6, .6, 1.78)]; [A.box((0, y + .05, z), (3.96, .12, .14), "panel", b=.03, seg=1) for z in (5.43, 6.47)]
        A.cas(-2, 2, 6.58, 10.4, y, "panel", 1, 2, .05, .12, .07); [A.box((x, y - .02, 3.62), (.34, .05, .10), "frame", b=.01, seg=1) for x in (-1, 1)]; A.box((0, y + .02, 10.46), (3.9, .08, .07), "lamp", b=0)
        for x in (-2, 2): A.box((x, y + .0, 5.8), (.12, .12, 9.2), "frame", b=.01, seg=1)
    sides(A, face); A.box((0, 0, 10.75), (4, 2.44, .5), "red", b=.10, seg=2); drift(A, -2, 2, -1.12, 1.12, 10.98, .34, 1, edge=.5, shape=lambda u, v: math.sqrt(max(0, 1 - (2 * v - 1) ** 2)))
    E = K("tallend"); E.box((.26, 0, .45), (.66, 2.36, 1.5), "trim", b=.05, seg=1); E.box((.2, 0, 5.9), (.5, 2.0, 9.6), "trim", b=0)
    for s in (-1, 1): E.post(.60, s * 1.2, 10.5, .5, "trim", z0=1.1, led=(1.2, .3), guard=1.1)
    E.push(rz(PI / 2)); E.cas(-.7, .7, 1.2, 10.4, -.57, "panel", 1, 3, .05, .12, .05); E.cas(-.7, .7, 4.06, 4.86, -.59, "paint", 1, 1, .03, .1, .03); E.pop(); E.box((.28, 0, 10.75), (.70, 2.44, .5), "red", b=.10, seg=2); drift(E, 0, .58, -1.1, 1.1, 10.98, .30, 3, edge=.3); return A, E


def mid():
    """半牆 1.8 × 3.9：鋼框裝冰磚，頂緣橘色警示蓋"""
    A = K("midbay"); rnd = random.Random(5); A.box((0, 0, .1), (3, 1.76, .5), "trim", b=.04, seg=1); A.box((0, 0, 1.9), (2.96, 1.3, 3.0), "ice", b=0)
    for s in (-1, 1):
        for j in range(3):
            z0 = .38 + j * 1.0; w = [.9, 1.05, .95] if j % 2 else [1.2, .75, .95]; x = -1.45
            for q in w: A.box((x + q / 2, s * (.66 + rnd.uniform(-.015, .015)), z0 + .49), (q - .035, .42, .955), "ice", b=.06, seg=2); x += q
        A.box((0, s * .84, 3.36), (3, .12, .16), "trim", b=.02, seg=1)
        for x in (-1.5, 1.5): A.box((x, s * .85, 1.85), (.15, .11, 3.1), "trim", b=.015, seg=1)
    A.box((0, 0, 3.64), (3, 1.84, .50), "cap", b=.10, seg=2); [A.box((0, s * .925, 3.62), (2.9, .02, .08), "dark", b=0) for s in (-1, 1)]; drift(A, -1.5, 1.5, -.66, .66, 3.87, .24, 6, edge=.4, shape=lambda u, v: math.sqrt(max(0, 1 - (2 * v - 1) ** 2)))
    E = K("midend"); E.box((.24, 0, 1.75), (.46, 1.6, 3.4), "trim", b=.04, seg=1); [E.post(.50, s * .90, 3.42, .42, "trim", z0=.0, led=(.55, .15), guard=.45) for s in (-1, 1)]; E.box((.24, 0, 3.64), (.54, 1.84, .50), "hivis", b=.10, seg=2)
    E.push(rz(PI / 2)); E.cas(-.48, .48, .5, 3.3, -.52, "paint", 1, 1, .03, .08); E.pop(); return A, E


def cover():
    begin(); C = K("capc"); drift(C, -3.5, 3.5, -1.48, 1.48, 2.93, .30, 11, edge=.7)       # 貨櫃頂的積雪
    F = K("foot"); drift(F, -3, 3, -1.9, 0, -.12, .95, 14, cell=.32, shape=lambda u, v: v ** 1.7 * math.sin(PI * min(1, max(0, u))) ** .55)     # 牆腳風積雪：靠牆（y=0）最高，往外 1.9 m 收平
    emit("sn_cover", [*[_r(p, "sn_" + p.name) for p in (*tall(), *mid())], C, F], 32, 4)


def _r(p, n): p.name = n; return p


# ---------- 研究站建築 ----------
def radome(P, x, y, z, r, mat="white"):
    P.lathe([(r * .75, z - .1), (r * .75, z + .5), (r * .6, z + .6)], "trim", at(x, y, 0), 24); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r); bm.verts.ensure_lookup_table()
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, -r * .62), plane_no=(0, 0, -1), clear_outer=True); bmesh.ops.translate(bm, vec=(x, y, z + r * .98), verts=bm.verts)
    es = [(e.verts[0].co.copy(), e.verts[1].co.copy()) for e in bm.edges]; P.add(bm, mat, 5); [P.bar(a, b, .035 * r / 3, "alu", 4) for a, b in es]


def blocks():
    begin(); W0 = "WWGGWW"
    A = K("sn_cmd"); building(A, 7, 18, 11, ("PSP", "WPWWPW", "PSP", "WPWWPW"), base="trim", plinth=1.0, crown="red", band=(4.0, 4.9), par=.5); drift(A, -3.1, 3.1, -8.6, 8.6, 10.95, .42, 21, edge=1); radome(A, 0, 5.2, 11, 2.2); hvac(A, 0, -1, 11.1, 2.6); [A.rod((-1.5 + i, -6.5, 11), (-1.5 + i, -6.5, 15 + i * .8), .05, "alu", seg=6) for i in range(4)]
    B = K("sn_lab"); building(B, 14, 10, 12, ("GWWG", "WSW", "GWWG", "WSW"), base="trim", plinth=1.0, crown="red", band=(4.6, 5.5), par=.5); drift(B, -6.6, 6.6, -4.6, 4.6, 11.95, .45, 22, edge=1); radome(B, -3.4, 0, 12, 3.0); hvac(B, 3.6, 1.6, 12.1, 2.6); hvac(B, 3.6, -1.8, 12.1, 2.6)
    C = K("sn_gen"); building(C, 14, 12, 12, ("LDL", "LRL", "LDL", "LRL"), base="trim", plinth=1.0, crown="red", band=(6.4, 7.4), par=.5); drift(C, -6.6, 6.6, -5.6, 5.6, 11.95, .45, 23, edge=1)
    for x in (-4, 0, 4): C.rod((x, 2.5, 11.9), (x, 2.5, 15.4), .62, "alu", seg=18); C.lathe([(.60, 15.4), (.80, 15.4), (.80, 15.7), (.56, 15.7), (.5, 14.8)], "trim", at(x, 2.5, 0), 18); hvac(C, x, -2.6, 12.1, 2.4)
    D = K("sn_bay"); building(D, 14, 12, 12, ("DD", "WPW", "DD", "WPW"), base="trim", plinth=1.0, crown="red", band=(6.7, 7.6), par=.5); drift(D, -6.6, 6.6, -5.6, 5.6, 11.95, .45, 24, edge=1); hvac(D, 0, 0, 12.1, 3.4, 2.2, 1.5)
    for P, t, h, z, s in ((A, "FROSTLINE", 1.15, 9.3, 0), (B, "LAB 2", 1.2, 10.6, 1), (C, "POWER", 1.2, 10.4, 1), (D, "BAY 4", 1.3, 10.6, 1)):
        for q in (-1, 1):
            if s: P.text(t, (0, q * (6.12 if P is not B else 5.12), z), h, "mark", n=(0, q, 0))
            else: P.text(t, (q * 3.62, 0, z), h, "mark", n=(q, 0, 0))
    # 中央鑽塔：7 × 7 × 8 機房，上面是 24 m 井架
    E = K("sn_drill"); building(E, 7, 7, 8, ("WSW", "LWL", "WSW", "LWL"), base="trim", plinth=1.0, crown="red", band=(3.4, 4.2), par=.45); drift(E, -3.2, 3.2, -3.2, 3.2, 7.95, .3, 25, edge=.8); zs = [8, 11.5, 15, 18.2, 21.2, 24, 26.5]; w = lambda z: 2.5 - (z - 8) * .085
    for i, z in enumerate(zs):
        a = w(z); c = ((1, 1), (1, -1), (-1, -1), (-1, 1))
        for j in range(4):
            p, q = c[j], c[(j + 1) % 4]; E.bar((p[0] * a, p[1] * a, z), (q[0] * a, q[1] * a, z), .09, "red", 6)
            if i + 1 < len(zs): b = w(zs[i + 1]); E.bar((p[0] * a, p[1] * a, z), (p[0] * b, p[1] * b, zs[i + 1]), .15, "red", 6); E.bar((p[0] * a, p[1] * a, z), (q[0] * b, q[1] * b, zs[i + 1]), .06, "white", 5); E.bar((q[0] * a, q[1] * a, z), (p[0] * b, p[1] * b, zs[i + 1]), .06, "white", 5)
        if i in (2, 4): E.box((0, 0, z), (a * 2 + 1.2, a * 2 + 1.2, .10), "frame", b=0); [E.push(rz(k * PI / 2)) or E.rail((-a - .6, -a - .6, z), (a + .6, -a - .6, z), 1.0, 1.4, .03, "cap") or E.pop() for k in range(4)]; [E.box((sx * a, sy * a, z - .2), (.4, .4, .18), "lamp", b=0) for sx in (-1, 1) for sy in (-1, 1)]
    E.box((0, 0, 26.8), (2.6, 2.6, .5), "trim", b=.05, seg=1); E.rod((0, 0, 27), (0, 0, 30), .06, "white", seg=6); E.box((0, 0, 30.1), (.28, .28, .4), "strip", b=0); E.rod((0, 0, 8), (0, 0, 24), .16, "alu", seg=10); E.box((0, 0, 19), (1.0, 1.0, 1.8), "cap", b=.08, seg=1); [E.bar((x, 0, 19.8), (x, 0, 26.6), .03, "rope", 5) for x in (-.3, .3)]
    # 圓筒儲槽，半徑 3、高 12（遊戲端把半徑縮成 2.6）
    S = K("sn_silo"); S.lathe([(0, -1), (3.0, -1), (3.0, .7), (2.92, .9)], "trim", seg=40); S.lathe([(2.92, .9), (2.92, 11.0), (2.75, 11.5), (2.0, 11.95), (0, 12.1)], "panel", seg=40); S.lathe([(2.93, 4.0), (2.965, 4.02), (2.965, 4.88), (2.93, 4.9)], "paint", seg=40)
    for z in (2.4, 5.6, 8.0, 10.6): S.lathe([(2.90, z), (3.03, z), (3.03, z + .16), (2.90, z + .16)], "frame", seg=40)
    for z in (3.55, 9.2): S.lathe([(2.92, z), (2.99, z), (2.99, z + .26), (2.92, z + .26)], "strip", seg=40)
    for a in (0, PI): S.push(rz(a + .8)); [S.bar((3.12, y, .6), (3.12, y, 12.4), .035, "alu", 5) for y in (-.25, .25)]; [S.bar((3.12, -.25, .8 + i * .4), (3.12, .25, .8 + i * .4), .02, "alu", 4) for i in range(29)]; S.pop()
    drift(S, -1.75, 1.75, -1.75, 1.75, 11.85, .55, 31, edge=1.4); S.lathe([(2.05, 11.93), (2.05, 12.9), (2.0, 12.9), (2.0, 11.93)], "cap", seg=32); emit("sn_blocks", [A, B, C, D, E, S], 32, 5)


# ---------- 平台與場內小件 ----------
def field():
    begin(); R = K("sn_ret")                                 # 平台擋土牆：頂在 z=0，4 m 模組，朝 +Y（同 wallkit）
    R.push(rz(PI)); R.box((0, .66, -4.05), (4, .9, 7.9), "dark", b=0); R.rib(-2, 2, -8, -1.25, .0, "trim", .8, .16); R.cas(-2, 2, -1.2, -.55, -.02, "paint", 1, 1, .02, .1); R.box((0, -.01, -.48), (4, .05, .08), "strip", b=0); [R.box((x, -.02, -4), (.22, .20, 8), "frame", b=.02, seg=1) for x in (-2, 2)]; R.pop(); R.box((0, -.42, -.10), (4, 1.16, .44), "conc2", b=.06, seg=2); drift(R, -2, 2, -.95, -.05, .08, .18, 41, cell=.35, shape=lambda u, v: math.sqrt(max(0, 1 - (2 * v - 1) ** 2)))
    G = K("sn_rail"); [G.box((x, 0, .55), (.09, .09, 1.1), "cap", b=.01, seg=1) for x in (-1.95, 0)]; [G.rod((-2, 0, z), (2, 0, z), .035, "alu", seg=6, bev=.002) for z in (.55, 1.1)]
    P = K("stake"); P.rod((0, 0, -.4), (0, 0, 1.7), .035, "cap", seg=6, bev=.004); P.box((0, 0, 1.42), (.10, .10, .42), "strip", b=.01, seg=1); P.lathe([(0, 0), (.32, .02), (.12, .16), (0, .2)], "snow", seg=10)
    L = K("glim"); L.box((0, 0, .03), (2.9, .20, .10), "trim", b=.02, seg=1); L.box((0, 0, .085), (2.7, .07, .02), "strip", b=0)       # 壕溝邊的導引燈條
    M_ = K("lampost"); M_.lathe([(0, -1), (.5, -1), (.5, .35), (0, .4)], "conc", seg=12); M_.rod((0, 0, .3), (0, 0, 9), .13, "trim", r1=.08, seg=10); M_.pipe([(0, 0, 8.8), (0, -.6, 9.25), (0, -1.7, 9.3)], .06, "trim", seg=6); M_.box((0, -2.0, 9.26), (.5, 1.0, .16), "trim", b=.04, seg=1); M_.box((0, -2.0, 9.17), (.38, .84, .03), "lamp", b=0)
    D = K("sn_drums"); [D.lathe([(0, 0), (.29, 0), (.29, .28), (.305, .30), (.29, .32), (.29, .58), (.305, .60), (.29, .62), (.29, .88), (0, .88)], m, at(x, y, 0), 14) for x, y, m in ((-.65, 0, "red"), (0, .06, "paint"), (.65, -.03, "red"))]; drift(D, -.95, .95, -.3, .3, .86, .10, 44, cell=.2, edge=.2)
    C = K("chunk"); berg(C, (0, 0, .28), (1.0, .8, .9), 51, cuts=11, seg=1); berg(C, (.8, .3, .12), (.5, .45, .4), 52, cuts=6, seg=0)
    B = K("skirt"); B.box((0, 0, .5), (1, 1, 1), "trim", b=0); emit("sn_field", [R, G, P, L, M_, D, C, B], 32, 3)


# ---------- 場外 ----------
def far():
    begin(); S = K("serac"); berg(S, (0, 0, 4.2), (11, 7, 12), 61, cuts=22); berg(S, (6, 1.5, 2.0), (7, 6, 7.5), 62, cuts=16); berg(S, (-6, -1, 1.6), (6, 5, 6), 63, cuts=16); T2 = K("serac2"); berg(T2, (0, 0, 2.4), (9, 6, 7.5), 64, cuts=18); berg(T2, (4.5, .5, 1), (5, 4, 4), 65, cuts=14)
    D = K("dome"); n = 20; prof = [(11.5, 0), (11.7, 2.2), (11.0, 4.8), (9.4, 7.2), (6.6, 9.2), (3.2, 10.3), (0, 10.6)]; bm = bmesh.new(); RR = []     # 充氣穹頂：每片布面鼓起
    for r, z in prof: RR.append([bm.verts.new((math.cos(a) * r * k, math.sin(a) * r * k, z)) for i in range(n * 4) for a in [i / (n * 4) * 2 * PI] for k in [1 + .035 * abs(math.sin(i / 4 * PI))]] if r else [bm.verts.new((0, 0, z))] * (n * 4))
    for a, b in zip(RR, RR[1:]):
        for i in range(n * 4):
            q = list(dict.fromkeys((a[i], a[(i + 1) % (n * 4)], b[(i + 1) % (n * 4)], b[i])))
            if len(q) > 2: bm.faces.new(q)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); D.add(bm, "fabric", 50); D.lathe([(12.3, -1.5), (12.3, .5), (11.6, .7)], "trim", seg=40); D.box((0, -12, 1.8), (4.4, 3.4, 4.2), "panel", b=.25, seg=2); D.box((0, -13.72, 1.6), (2.2, .1, 3.2), "red", b=.03, seg=1); D.box((0, -13.75, 3.5), (2.4, .1, .16), "lamp", b=0); [D.pipe([(math.cos(a) * 12.0, math.sin(a) * 12.0, .3), (math.cos(a) * 8.6, math.sin(a) * 8.6, 8.2), (0, 0, 10.8), (-math.cos(a) * 8.6, -math.sin(a) * 8.6, 8.2), (-math.cos(a) * 12.0, -math.sin(a) * 12.0, .3)], .07, "trim", seg=5, sub=6) for a in (0, PI / 3, 2 * PI / 3)]
    Rr = K("radome"); Rr.lathe([(5, -3), (4.4, 0), (4.4, 7), (5.2, 7.6), (5.2, 8.2), (0, 8.2)], "panel", seg=24); Rr.lathe([(4.43, 3.6), (4.46, 3.6), (4.46, 4.8), (4.43, 4.8)], "red", seg=24); radome(Rr, 0, 0, 8.2, 7)
    A = K("dish"); A.lathe([(3.4, -3), (3.0, 0), (2.2, 5), (0, 5)], "panel", seg=20); A.box((0, 0, 6.4), (3.4, 3.0, 3.4), "trim", b=.2, seg=1); A.push(at(0, 0, 8.4) @ rx(.95)); A.lathe([(0, 0), (3, .45), (6, 1.8), (8.4, 3.6), (8.45, 3.6), (6, 1.55), (3, .15), (0, -.3)], "white", seg=36); [A.bar((math.cos(a) * 6.4, math.sin(a) * 6.4, 2.1), (0, 0, 7.4), .09, "alu", 5) for a in (.5, 2.6, 4.7)]; A.lathe([(0, 7), (.7, 7), (.5, 8), (0, 8)], "trim", seg=12); A.pop()
    H = K("hab")                                              # 雪橇腳上的艙體列車
    for i, m in enumerate(("panel", "panel", "red", "panel")):
        x = -21 + i * 14; H.box((x, 0, 6.5), (12.6, 9, 6.0), m, b=1.1, seg=3); H.box((x + 7, 0, 6.3), (2.2, 3.6, 3.4), "trim", b=.3, seg=1) if i < 3 else None
        for s in (-1, 1): H.box((x, s * 4.5, 7.0), (7.5, .12, 1.7), "glass", b=.0); [H.rod((x + q * 4, s * 3, -.6), (x + q * 4, s * 3, 4), .28, "alu", seg=8) for q in (-1, 1)]; [H.box((x + q * 4, s * 3, -.4), (3.4, 1.1, .4), "trim", b=.08, seg=1) for q in (-1, 1)]
        drift(H, x - 5, x + 5, -3.4, 3.4, 9.45, .4, 70 + i, cell=1.2, edge=1.6)
    F = K("tanks")
    for i in range(3): F.push(at(0, i * 5.4, 0)); F.rod((-8, 0, 3), (8, 0, 3), 2.1, "white", seg=20, bev=.5); [F.box((x, 0, .8), (.6, 3.6, 2.6), "trim", b=.04, seg=1) for x in (-5, 0, 5)]; F.rod((-1, 0, 3), (1, 0, 3), 2.13, "red", seg=20); drift(F, -7.4, 7.4, -1.1, 1.1, 4.85, .35, 80 + i, cell=1, edge=.8); F.pop()
    emit("sn_far", [S, T2, D, Rr, A, H, F], 16, 8)


if __name__ == "__main__": run(dict(cover=cover, blocks=blocks, field=field, far=far))
